"""Turns camera events into database facts: sightings, location history, attendance, alerts.

All DB writes happen on one worker thread fed by a queue, so camera threads never block.
"""
from __future__ import annotations

import logging
import queue
import smtplib
import threading
import time
import uuid
from datetime import datetime, timedelta
from email.message import EmailMessage

import cv2
import numpy as np
from sqlalchemy import select

from . import runtime
from .config import APP_NAME, SMTP_FROM, SMTP_HOST, SMTP_PASS, SMTP_PORT, SMTP_USER, SNAPSHOT_DIR
from .db import session_scope
from .models import Alert, Attendance, FaceEmbedding, ParentLink, Period, Sighting, Student, User, Visit

log = logging.getLogger("campuslens.pipeline")
VISIT_GAP = timedelta(minutes=4)
_q: queue.Queue = queue.Queue(maxsize=2000)
_last_unknown: dict[int, float] = {}
_gallery_dirty = threading.Event()


def emit(event: dict):
    try:
        _q.put_nowait(event)
    except queue.Full:
        log.warning("event queue full, dropping %s", event.get("type"))


def save_snapshot(img: np.ndarray | None, prefix: str) -> str | None:
    if img is None or img.size == 0:
        return None
    day = datetime.now().strftime("%Y%m%d")
    d = SNAPSHOT_DIR / day
    d.mkdir(parents=True, exist_ok=True)
    name = f"{prefix}_{uuid.uuid4().hex[:10]}.jpg"
    cv2.imwrite(str(d / name), img, [cv2.IMWRITE_JPEG_QUALITY, 82])
    return f"{day}/{name}"


# ------------------------------------------------------------------ alerts
def raise_alert(db, kind: str, title: str, message: str = "", severity: str = "info",
                student_id: int | None = None, camera_id: int | None = None, location_id: int | None = None,
                snapshot: str | None = None, audience: str = "admin") -> Alert:
    a = Alert(kind=kind, title=title, message=message, severity=severity, student_id=student_id,
              camera_id=camera_id, location_id=location_id, snapshot=snapshot, audience=audience)
    db.add(a)
    db.flush()
    runtime.hub.publish({"type": "alert", "id": a.id, "kind": kind, "title": title, "message": message,
                         "severity": severity, "student_id": student_id, "audience": audience.split(","),
                         "snapshot": snapshot})
    if severity in ("warn", "critical") and SMTP_HOST:
        threading.Thread(target=_email_alert, args=(a.id,), daemon=True).start()
    return a


def _email_alert(alert_id: int):
    try:
        with session_scope() as db:
            a = db.get(Alert, alert_id)
            roles = a.audience.split(",")
            to = set()
            if "admin" in roles:
                to |= set(db.scalars(select(User.email).where(User.role == "admin", User.active.is_(True))))
            if a.student_id and "parent" in roles:
                to |= set(db.scalars(select(User.email).join(ParentLink, ParentLink.parent_user_id == User.id)
                                     .where(ParentLink.student_id == a.student_id)))
            to = [t for t in to if "@" in t and not t.endswith(".local")]
            if not to:
                return
            msg = EmailMessage()
            msg["Subject"] = f"[{APP_NAME}] {a.title}"
            msg["From"] = SMTP_FROM
            msg["To"] = ", ".join(to)
            msg.set_content(f"{a.title}\n\n{a.message}\n\nTime: {a.ts:%d %b %Y %H:%M}")
        with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=15) as s:
            s.starttls()
            if SMTP_USER:
                s.login(SMTP_USER, SMTP_PASS)
            s.send_message(msg)
    except Exception as e:
        log.warning("email alert failed: %s", e)


# ------------------------------------------------------------------ attendance
def _hm(t: str):
    h, m = t.split(":")
    return datetime.now().replace(hour=int(h), minute=int(m), second=0, microsecond=0).time()


def mark_seen(db, student: Student, location_id: int, ts: datetime) -> list[dict]:
    """Day + period attendance when a student is seen. Never overwrites a manual mark."""
    changes = []
    grace = timedelta(minutes=runtime.setting("late_grace_min", int))
    early = timedelta(minutes=runtime.setting("early_window_min", int))
    day = ts.date()

    def upsert(period: Period | None, status: str):
        pcond = (Attendance.period_id == period.id) if period else Attendance.period_id.is_(None)
        row = db.scalar(select(Attendance).where(Attendance.student_id == student.id, Attendance.day == day, pcond))
        if row is None:
            row = Attendance(student_id=student.id, day=day, period_id=period.id if period else None,
                             status=status, first_seen=ts, source="auto")
            db.add(row)
            changes.append({"period_id": period.id if period else None, "status": status,
                            "subject": period.subject if period else "Day"})
        elif row.source == "auto" and row.status == "absent":
            row.status, row.first_seen = "late", ts       # turned up after being marked absent
            changes.append({"period_id": row.period_id, "status": "late",
                            "subject": period.subject if period else "Day"})

    open_t = datetime.combine(day, _hm(runtime.setting("campus_open")))
    upsert(None, "present" if ts <= open_t + grace + timedelta(minutes=20) else "late")
    if student.class_id:
        periods = db.scalars(select(Period).where(Period.class_id == student.class_id,
                                                  Period.weekday == day.weekday())).all()
        for p in periods:
            start, end = datetime.combine(day, p.start), datetime.combine(day, p.end)
            if not (start - early <= ts <= end):
                continue
            if p.location_id and p.location_id != location_id:
                continue
            upsert(p, "present" if ts <= start + grace else "late")
    return changes


def finalize_periods(db, now: datetime | None = None, camera_ok=None) -> int:
    """Mark absent everyone not seen in a period that has ended (only if its room's camera was working)."""
    now = now or datetime.now()
    day = now.date()
    n = 0
    periods = db.scalars(select(Period).where(Period.weekday == day.weekday())).all()
    for p in periods:
        end = datetime.combine(day, p.end)
        if end > now or now - end > timedelta(hours=3):
            continue
        if camera_ok is not None and not camera_ok(p.location_id, datetime.combine(day, p.start), end):
            continue
        students = db.scalars(select(Student).where(Student.class_id == p.class_id, Student.active.is_(True))).all()
        marked = set(db.scalars(select(Attendance.student_id).where(Attendance.day == day, Attendance.period_id == p.id)))
        for s in students:
            if s.id in marked:
                continue
            db.add(Attendance(student_id=s.id, day=day, period_id=p.id, status="absent", source="auto"))
            raise_alert(db, "absent", f"{s.name} missed {p.subject}",
                        f"Not seen in class during {p.start:%H:%M}-{p.end:%H:%M}.", "warn",
                        student_id=s.id, location_id=p.location_id, audience="teacher,parent,student")
            n += 1
    return n


# ------------------------------------------------------------------ event handlers
def _on_match(db, e: dict):
    cam = e["camera"]
    sid = e["student_id"]
    st = db.get(Student, sid)
    if not st or not st.active:
        return
    ts = datetime.now()
    snap = None
    if st.consent:
        snap = save_snapshot(e.get("crop"), f"s{sid}")
        db.add(Sighting(student_id=sid, camera_id=cam.id, location_id=cam.location_id, ts=ts,
                        confidence=e["confidence"], face_px=e["face_px"], frames=e["frames"], snapshot=snap))
        v = db.scalar(select(Visit).where(Visit.student_id == sid).order_by(Visit.last_seen.desc()).limit(1))
        if v and v.location_id == cam.location_id and ts - v.last_seen <= VISIT_GAP:
            v.last_seen = ts
            v.sightings += 1
            if e["confidence"] > v.best_conf:
                v.best_conf, v.snapshot = e["confidence"], snap or v.snapshot
        else:
            db.add(Visit(student_id=sid, location_id=cam.location_id, camera_id=cam.id, first_seen=ts,
                         last_seen=ts, best_conf=e["confidence"], snapshot=snap))
    changes = mark_seen(db, st, cam.location_id, ts)

    # zone rules
    open_t, close_t = _hm(runtime.setting("campus_open")), _hm(runtime.setting("campus_close"))
    in_hours = open_t <= ts.time() <= close_t
    if cam.location_kind == "restricted":
        recent = db.scalar(select(Alert.id).where(Alert.kind == "restricted", Alert.student_id == sid,
                                                  Alert.ts >= ts - timedelta(minutes=15)))
        if not recent:
            raise_alert(db, "restricted", f"{st.name} entered a restricted area",
                        f"Seen at {cam.location_label} ({cam.name}).", "critical", student_id=sid,
                        camera_id=cam.id, location_id=cam.location_id, snapshot=snap, audience="admin,teacher")
    if cam.direction == "out" and in_hours:
        recent = db.scalar(select(Alert.id).where(Alert.kind == "left_campus", Alert.student_id == sid,
                                                  Alert.ts >= ts - timedelta(minutes=30)))
        if not recent:
            raise_alert(db, "left_campus", f"{st.name} left campus during class hours",
                        f"Seen exiting at {cam.location_label} at {ts:%H:%M}.", "warn", student_id=sid,
                        camera_id=cam.id, location_id=cam.location_id, snapshot=snap,
                        audience="admin,teacher,parent")

    # self-learning: keep a few confident CCTV-condition embeddings per student
    emb = e.get("embedding")
    if (runtime.setting("self_learning", bool) and emb is not None and e["confidence"] >= 0.82
            and e["face_px"] >= 36 and e["frames"] >= 3):
        rows = db.execute(select(FaceEmbedding.id, FaceEmbedding.vector).where(
            FaceEmbedding.student_id == sid, FaceEmbedding.source == "camera")).all()
        vecs = [np.frombuffer(r[1], np.float32) for r in rows]
        if all(float(v @ emb) < 0.92 for v in vecs):
            if len(rows) >= 8:
                db.delete(db.get(FaceEmbedding, rows[0][0]))      # rotate oldest
            db.add(FaceEmbedding(student_id=sid, vector=emb.astype(np.float32).tobytes(), source="camera",
                                 quality=float(e.get("quality", 0)), face_px=float(e["face_px"])))
            _gallery_dirty.set()

    runtime.hub.publish({"type": "sighting", "student_id": sid, "name": st.name, "camera_id": cam.id,
                         "location_id": cam.location_id, "location": cam.location_label,
                         "confidence": round(e["confidence"], 2), "face_px": round(e["face_px"]),
                         "snapshot": snap, "attendance": changes})


def _on_unknown(db, e: dict):
    cam = e["camera"]
    if not runtime.setting("unknown_alerts", bool):
        return
    if time.time() - _last_unknown.get(cam.id, 0) < 90:
        return
    _last_unknown[cam.id] = time.time()
    snap = save_snapshot(e.get("crop"), "unknown")
    raise_alert(db, "unknown_face", "Unknown person detected", f"An unregistered face at {cam.location_label} ({cam.name}).",
                "warn", camera_id=cam.id, location_id=cam.location_id, snapshot=snap, audience="admin")


def _on_spoof(db, e: dict):
    cam = e["camera"]
    st = db.get(Student, e["student_id"])
    snap = save_snapshot(e.get("crop"), "spoof")
    raise_alert(db, "spoof", "Possible photo / screen spoof",
                f"Someone showed a picture of {st.name if st else 'a student'} to {cam.name}. Attendance was not marked.",
                "critical", student_id=e["student_id"], camera_id=cam.id, location_id=cam.location_id,
                snapshot=snap, audience="admin,teacher")


HANDLERS = {"match": _on_match, "unknown": _on_unknown, "spoof": _on_spoof}


def _loop():
    while True:
        e = _q.get()
        try:
            with session_scope() as db:
                HANDLERS[e["type"]](db, e)
        except Exception:
            log.exception("pipeline failed for %s", e.get("type"))
        if _gallery_dirty.is_set() and _q.empty():
            _gallery_dirty.clear()
            try:
                runtime.reload_gallery()
            except Exception:
                log.exception("gallery reload failed")


def start():
    threading.Thread(target=_loop, daemon=True, name="pipeline").start()
