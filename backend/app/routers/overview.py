"""Dashboards for each role, live campus map, alerts and global search."""
from __future__ import annotations

from collections import Counter, defaultdict
from datetime import date, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from ..cameras import manager
from ..db import get_db
from ..models import (Alert, AlertRead, Attendance, Camera, FaceEmbedding, Location, Period, SchoolClass,
                      Sighting, Student, User, Visit)
from ..security import current_user, ensure_can_see, require, teacher_class_ids, visible_student_ids
from .campus import cam_online
from .common import LIVE_WINDOW, loc_label, media_url

router = APIRouter(prefix="/api", tags=["overview"])
OK = ("present", "late", "excused")


def _pct(ok: int, total: int):
    return round(ok * 100 / total, 1) if total else None


def _trend(db: Session, ids: set[int] | None, days: int = 14) -> list[dict]:
    since = date.today() - timedelta(days=days - 1)
    stmt = select(Attendance.day, Attendance.status, func.count()).where(
        Attendance.day >= since, Attendance.period_id.is_not(None)).group_by(Attendance.day, Attendance.status)
    if ids is not None:
        stmt = stmt.where(Attendance.student_id.in_(ids or {-1}))
    agg: dict = defaultdict(lambda: {"ok": 0, "late": 0, "total": 0})
    for d, st, n in db.execute(stmt):
        a = agg[d.isoformat() if hasattr(d, "isoformat") else str(d)]
        a["total"] += n
        a["ok"] += n if st in OK else 0
        a["late"] += n if st == "late" else 0
    out = []
    for i in range(days):
        d = (since + timedelta(days=i)).isoformat()
        a = agg.get(d)
        out.append({"day": d, "pct": _pct(a["ok"], a["total"]) if a else None, "late": a["late"] if a else 0})
    return out


def _live_visits(db: Session, ids: set[int] | None):
    stmt = select(Visit).where(Visit.last_seen >= datetime.now() - LIVE_WINDOW)
    if ids is not None:
        stmt = stmt.where(Visit.student_id.in_(ids or {-1}))
    latest: dict[int, Visit] = {}
    for v in db.scalars(stmt):
        if v.student_id not in latest or v.last_seen > latest[v.student_id].last_seen:
            latest[v.student_id] = v
    return latest


def _feed(db: Session, ids: set[int] | None, limit: int = 15) -> list[dict]:
    stmt = select(Sighting).where(Sighting.student_id.is_not(None)).order_by(Sighting.ts.desc()).limit(limit)
    if ids is not None:
        stmt = stmt.where(Sighting.student_id.in_(ids or {-1}))
    locs = {l.id: l for l in db.scalars(select(Location))}
    names = {}
    out = []
    for s in db.scalars(stmt):
        if s.student_id not in names:
            st = db.get(Student, s.student_id)
            names[s.student_id] = (st.name, media_url(st.photo_path)) if st else ("?", None)
        out.append({"id": s.id, "student_id": s.student_id, "name": names[s.student_id][0], "photo": names[s.student_id][1],
                    "location": loc_label(locs.get(s.location_id)), "ts": s.ts.isoformat(timespec="seconds"),
                    "confidence": round(s.confidence, 2), "face_px": round(s.face_px), "snapshot": media_url(s.snapshot)})
    return out


def _alerts_for(db: Session, user: User, limit: int = 30, unresolved_only: bool = False, kind: str | None = None):
    ids = visible_student_ids(db, user)
    stmt = select(Alert).order_by(Alert.ts.desc())
    if user.role != "admin":
        stmt = stmt.where(Alert.audience.contains(user.role), Alert.student_id.in_(ids or {-1}))
    if unresolved_only:
        stmt = stmt.where(Alert.resolved.is_(False))
    if kind:
        stmt = stmt.where(Alert.kind == kind)
    rows = db.scalars(stmt.limit(limit)).all()
    read = set(db.scalars(select(AlertRead.alert_id).where(AlertRead.user_id == user.id,
                                                          AlertRead.alert_id.in_([a.id for a in rows] or [-1]))))
    locs = {l.id: l for l in db.scalars(select(Location))}
    out = []
    for a in rows:
        st = db.get(Student, a.student_id) if a.student_id else None
        out.append({"id": a.id, "kind": a.kind, "severity": a.severity, "title": a.title, "message": a.message,
                    "student_id": a.student_id, "student": st.name if st else None,
                    "location": loc_label(locs.get(a.location_id)), "snapshot": media_url(a.snapshot),
                    "ts": a.ts.isoformat(timespec="seconds"), "resolved": a.resolved, "read": a.id in read})
    return out


# ------------------------------------------------------------------ admin
@router.get("/dashboard/admin")
def admin_dashboard(user: User = Depends(require("admin")), db: Session = Depends(get_db)):
    today = date.today()
    total = db.scalar(select(func.count()).select_from(Student).where(Student.active.is_(True))) or 0
    enrolled = db.scalar(select(func.count(func.distinct(FaceEmbedding.student_id)))) or 0
    day_rows = db.execute(select(Attendance.status, func.count()).where(Attendance.day == today, Attendance.period_id.is_(None))
                          .group_by(Attendance.status)).all()
    dc = dict(day_rows)
    present = dc.get("present", 0) + dc.get("late", 0)
    live = _live_visits(db, None)
    cams = db.scalars(select(Camera)).all()
    online = sum(1 for c in cams if cam_online(c))
    alerts_open = db.scalar(select(func.count()).select_from(Alert).where(Alert.resolved.is_(False),
                                                                          Alert.ts >= datetime.combine(today, datetime.min.time()))) or 0
    # arrivals by hour today
    arrivals = Counter()
    for (fs,) in db.execute(select(Attendance.first_seen).where(Attendance.day == today, Attendance.period_id.is_(None),
                                                               Attendance.first_seen.is_not(None))):
        arrivals[fs.hour] += 1
    # class-wise today
    classes = []
    for c in db.scalars(select(SchoolClass).order_by(SchoolClass.name)):
        sids = list(db.scalars(select(Student.id).where(Student.class_id == c.id, Student.active.is_(True))))
        if not sids:
            continue
        p = db.scalar(select(func.count()).select_from(Attendance).where(Attendance.day == today, Attendance.period_id.is_(None),
                                                                         Attendance.student_id.in_(sids),
                                                                         Attendance.status.in_(OK))) or 0
        classes.append({"id": c.id, "name": c.name, "present": p, "total": len(sids), "pct": _pct(p, len(sids))})
    # occupancy now
    locs = {l.id: l for l in db.scalars(select(Location))}
    occ = Counter(v.location_id for v in live.values())
    occupancy = sorted([{"location_id": lid, "location": loc_label(locs.get(lid)), "kind": locs[lid].kind if lid in locs else None,
                         "count": n, "capacity": locs[lid].capacity if lid in locs else None} for lid, n in occ.items()],
                       key=lambda x: -x["count"])
    return {
        "kpis": {"students": total, "enrolled": enrolled, "present_today": present, "late_today": dc.get("late", 0),
                 "pct_today": _pct(present, total), "on_campus": len(live), "cameras_online": online, "cameras": len(cams),
                 "alerts_open": alerts_open},
        "trend": _trend(db, None),
        "arrivals": [{"hour": h, "count": arrivals.get(h, 0)} for h in range(7, 19)],
        "classes": classes,
        "occupancy": occupancy,
        "feed": _feed(db, None),
        "alerts": _alerts_for(db, user, 6, unresolved_only=True),
    }


# ------------------------------------------------------------------ teacher
@router.get("/dashboard/teacher")
def teacher_dashboard(user: User = Depends(require("teacher", "admin")), db: Session = Depends(get_db)):
    today, now = date.today(), datetime.now()
    cids = teacher_class_ids(db, user)
    cls_stmt = select(SchoolClass).order_by(SchoolClass.name)
    if cids is not None:
        cls_stmt = cls_stmt.where(SchoolClass.id.in_(cids or {-1}))
    classes = db.scalars(cls_stmt).all()
    ids = visible_student_ids(db, user)
    locs = {l.id: l for l in db.scalars(select(Location))}
    my_periods = db.scalars(select(Period).where(Period.weekday == today.weekday(),
                                                 or_(Period.teacher_id == user.id, Period.class_id.in_([c.id for c in classes] or [-1])))
                            .order_by(Period.start)).all()
    cmap = {c.id: c for c in classes}
    schedule = []
    for p in my_periods:
        sids = list(db.scalars(select(Student.id).where(Student.class_id == p.class_id, Student.active.is_(True))))
        marked = dict(db.execute(select(Attendance.status, func.count()).where(Attendance.day == today, Attendance.period_id == p.id)
                                 .group_by(Attendance.status)).all())
        state = "done" if p.end < now.time() else "live" if p.start <= now.time() <= p.end else "upcoming"
        schedule.append({"id": p.id, "class_id": p.class_id, "class_name": cmap[p.class_id].name if p.class_id in cmap else "",
                         "subject": p.subject, "start": p.start.strftime("%H:%M"), "end": p.end.strftime("%H:%M"),
                         "location": loc_label(locs.get(p.location_id)), "state": state, "total": len(sids),
                         "present": marked.get("present", 0) + marked.get("late", 0) + marked.get("excused", 0),
                         "late": marked.get("late", 0), "absent": marked.get("absent", 0)})
    # at-risk students (30-day)
    since = today - timedelta(days=30)
    risk = []
    stmt = select(Attendance.student_id, Attendance.status, func.count()).where(
        Attendance.day >= since, Attendance.period_id.is_not(None)).group_by(Attendance.student_id, Attendance.status)
    if ids is not None:
        stmt = stmt.where(Attendance.student_id.in_(ids or {-1}))
    agg: dict = defaultdict(lambda: [0, 0])
    for sid, st, n in db.execute(stmt):
        agg[sid][1] += n
        agg[sid][0] += n if st in OK else 0
    for sid, (ok, tot) in agg.items():
        if tot >= 5 and ok * 100 / tot < 75:
            s = db.get(Student, sid)
            risk.append({"id": sid, "name": s.name, "reg_no": s.reg_no, "photo": media_url(s.photo_path), "pct": _pct(ok, tot)})
    risk.sort(key=lambda x: x["pct"])
    return {"classes": [{"id": c.id, "name": c.name} for c in classes], "schedule": schedule,
            "trend": _trend(db, ids), "at_risk": risk[:8], "feed": _feed(db, ids, 10),
            "alerts": _alerts_for(db, user, 6, unresolved_only=True), "on_campus": len(_live_visits(db, ids)),
            "students": len(ids) if ids is not None else None}


# ------------------------------------------------------------------ student / parent
@router.get("/dashboard/student/{sid}")
def student_dashboard(sid: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    ensure_can_see(db, user, sid)
    from .attendance import student_attendance
    from .students import get_student, timeline
    s = get_student(sid, user, db)
    tl = timeline(sid, None, user, db)
    att = student_attendance(sid, None, None, user, db)
    now = datetime.now()
    nxt = next((p for p in tl["periods"] if p["end"] >= now.strftime("%H:%M")), None)
    return {"student": s, "timeline": tl, "attendance": att, "next_period": nxt,
            "alerts": [a for a in _alerts_for(db, user, 20) if a["student_id"] == sid][:6]}


# ------------------------------------------------------------------ live map
@router.get("/live/map")
def live_map(user: User = Depends(current_user), db: Session = Depends(get_db)):
    ids = visible_student_ids(db, user)
    live = _live_visits(db, ids)
    locs = db.scalars(select(Location)).all()
    cams = db.scalars(select(Camera)).all()
    by_loc: dict = defaultdict(list)
    for v in live.values():
        s = db.get(Student, v.student_id)
        if s:
            by_loc[v.location_id].append({"id": s.id, "name": s.name, "photo": media_url(s.photo_path),
                                          "since": v.first_seen.strftime("%H:%M"), "last": v.last_seen.isoformat(timespec="seconds")})
    out = []
    for l in locs:
        lc = [c for c in cams if c.location_id == l.id]
        out.append({"id": l.id, "name": l.name, "floor": l.floor, "building": l.building, "kind": l.kind,
                    "label": loc_label(l), "capacity": l.capacity, "map": {"x": l.map_x, "y": l.map_y, "w": l.map_w, "h": l.map_h},
                    "people": by_loc.get(l.id, []) if user.role in ("admin", "teacher") or by_loc.get(l.id) else [],
                    "count": len(by_loc.get(l.id, [])),
                    "cameras": [{"id": c.id, "name": c.name, "online": cam_online(c)}
                                for c in lc] if user.role in ("admin", "teacher") else []})
    floors = sorted({l.floor for l in locs}, key=lambda f: (0 if f.lower().startswith("ground") else 1, f))
    return {"floors": floors, "locations": out, "total": len(live), "updated": datetime.now().isoformat(timespec="seconds")}


# ------------------------------------------------------------------ alerts
@router.get("/alerts")
def alerts(limit: int = 100, unresolved: bool = False, kind: str | None = None, user: User = Depends(current_user),
           db: Session = Depends(get_db)):
    items = _alerts_for(db, user, limit, unresolved, kind)
    return {"items": items, "unread": sum(1 for a in items if not a["read"])}


@router.post("/alerts/{aid}/read")
def alert_read(aid: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if not db.scalar(select(AlertRead.id).where(AlertRead.alert_id == aid, AlertRead.user_id == user.id)):
        db.add(AlertRead(alert_id=aid, user_id=user.id))
        db.commit()
    return {"ok": True}


@router.post("/alerts/read-all")
def alert_read_all(user: User = Depends(current_user), db: Session = Depends(get_db)):
    for a in _alerts_for(db, user, 500):
        if not a["read"]:
            db.add(AlertRead(alert_id=a["id"], user_id=user.id))
    db.commit()
    return {"ok": True}


@router.post("/alerts/{aid}/resolve")
def alert_resolve(aid: int, resolved: bool = True, user: User = Depends(require("admin", "teacher")),
                  db: Session = Depends(get_db)):
    a = db.get(Alert, aid)
    if not a:
        raise HTTPException(404, "Alert not found")
    a.resolved = resolved
    db.commit()
    return {"ok": True}


# ------------------------------------------------------------------ search (command palette)
@router.get("/search")
def search(q: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if len(q.strip()) < 1:
        return {"students": [], "locations": [], "cameras": []}
    like = f"%{q.strip()}%"
    ids = visible_student_ids(db, user)
    stmt = select(Student).where(or_(Student.name.ilike(like), Student.reg_no.ilike(like))).limit(8)
    if ids is not None:
        stmt = stmt.where(Student.id.in_(ids or {-1}))
    students = [{"id": s.id, "name": s.name, "reg_no": s.reg_no, "photo": media_url(s.photo_path),
                 "class_name": s.school_class.name if s.school_class else None} for s in db.scalars(stmt)]
    locations, cameras = [], []
    if user.role in ("admin", "teacher"):
        locations = [{"id": l.id, "label": loc_label(l), "kind": l.kind}
                     for l in db.scalars(select(Location).where(or_(Location.name.ilike(like), Location.floor.ilike(like))).limit(6))]
        cameras = [{"id": c.id, "name": c.name, "location": loc_label(c.location)}
                   for c in db.scalars(select(Camera).where(Camera.name.ilike(like)).limit(5))]
    return {"students": students, "locations": locations, "cameras": cameras}
