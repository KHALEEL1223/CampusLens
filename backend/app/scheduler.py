"""Background jobs: close finished periods, camera health, retention clean-up, low-attendance warnings."""
from __future__ import annotations

import logging
import shutil
import threading
import time
from datetime import date, datetime, timedelta

from sqlalchemy import case, delete, func, select

from . import runtime
from .cameras import manager
from .config import SNAPSHOT_DIR
from .db import session_scope
from .models import Alert, Attendance, Camera, Sighting, Student, Visit
from .pipeline import finalize_periods, raise_alert

log = logging.getLogger("campuslens.scheduler")
_offline_since: dict[int, float] = {}
_last_daily: date | None = None


def camera_ok(location_id, start: datetime, end: datetime) -> bool:
    """True if a camera in this room was streaming for (most of) the period."""
    if location_id is None:
        return False
    with session_scope() as db:
        cams = db.scalars(select(Camera.id).where(Camera.location_id == location_id, Camera.enabled.is_(True))).all()
    for cid in cams:
        st = manager.status(cid)
        if st and st.first_frame and st.first_frame <= start.timestamp() + 600 and st.last_frame >= end.timestamp() - 300:
            return True
    return False


def _camera_health():
    now = time.time()
    with session_scope() as db:
        for cam in db.scalars(select(Camera).where(Camera.enabled.is_(True))).all():
            st = manager.status(cam.id)
            if st is None:
                continue
            if st.online:
                _offline_since.pop(cam.id, None)
                continue
            since = _offline_since.setdefault(cam.id, now)
            if now - since > 120 and since > 0:
                _offline_since[cam.id] = -1      # alert once per outage
                raise_alert(db, "camera_offline", f"{cam.name} is offline",
                            st.error or "No video for 2 minutes.", "warn", camera_id=cam.id,
                            location_id=cam.location_id, audience="admin")
            runtime.hub.publish({"type": "camera", "camera_id": cam.id, "online": st.online})


def _daily(today: date):
    keep = runtime.setting("retention_days", int)
    cutoff = datetime.combine(today - timedelta(days=keep), datetime.min.time())
    with session_scope() as db:
        n1 = db.execute(delete(Sighting).where(Sighting.ts < cutoff)).rowcount
        n2 = db.execute(delete(Visit).where(Visit.first_seen < cutoff)).rowcount
        db.execute(delete(Alert).where(Alert.ts < cutoff, Alert.resolved.is_(True)))
    for d in SNAPSHOT_DIR.iterdir():
        if d.is_dir() and d.name.isdigit() and d.name < cutoff.strftime("%Y%m%d"):
            shutil.rmtree(d, ignore_errors=True)
    log.info("retention: removed %s sightings, %s visits older than %s days", n1, n2, keep)

    # low attendance (last 30 days, period-level)
    pct = runtime.setting("low_attendance_pct", float)
    since = today - timedelta(days=30)
    with session_scope() as db:
        rows = db.execute(
            select(Attendance.student_id, func.count(),
                   func.sum(case((Attendance.status.in_(["present", "late", "excused"]), 1), else_=0)))
            .where(Attendance.day >= since, Attendance.period_id.is_not(None))
            .group_by(Attendance.student_id)).all()
        for sid, total, ok in rows:
            if total >= 10 and (ok or 0) * 100.0 / total < pct:
                st = db.get(Student, sid)
                already = db.scalar(select(Alert.id).where(Alert.kind == "low_attendance", Alert.student_id == sid,
                                                           Alert.ts >= datetime.now() - timedelta(days=7)))
                if st and not already:
                    raise_alert(db, "low_attendance", f"{st.name}'s attendance is {ok * 100 // total}%",
                                f"Below the {pct:.0f}% requirement over the last 30 days.", "warn",
                                student_id=sid, audience="teacher,parent,student")


def _loop():
    global _last_daily
    while True:
        try:
            with session_scope() as db:
                finalize_periods(db, camera_ok=camera_ok)
            _camera_health()
            today = date.today()
            if _last_daily != today:
                _last_daily = today
                _daily(today)
        except Exception:
            log.exception("scheduler tick failed")
        time.sleep(60)


def start():
    threading.Thread(target=_loop, daemon=True, name="scheduler").start()
