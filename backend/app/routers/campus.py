from __future__ import annotations

import asyncio
import time
from datetime import time as dtime

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response, StreamingResponse
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..cameras import CamConfig, manager, probe
from ..db import get_db, session_scope
from ..models import Camera, Location, Period, SchoolClass, Student, User
from ..security import current_user, require, teacher_class_ids
from .common import audit, loc_label, to_b64_jpeg

router = APIRouter(prefix="/api", tags=["campus"])


# ============================================================ locations
class LocationIn(BaseModel):
    name: str
    floor: str = "Ground floor"
    building: str = "Main block"
    kind: str = "classroom"
    capacity: int = 60
    map_x: float = 0
    map_y: float = 0
    map_w: float = 100
    map_h: float = 80


def loc_out(l: Location) -> dict:
    return {"id": l.id, "name": l.name, "floor": l.floor, "building": l.building, "kind": l.kind,
            "capacity": l.capacity, "label": loc_label(l), "map": {"x": l.map_x, "y": l.map_y, "w": l.map_w, "h": l.map_h}}


@router.get("/locations")
def list_locations(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return [loc_out(l) for l in db.scalars(select(Location).order_by(Location.floor, Location.name))]


@router.post("/locations")
def create_location(body: LocationIn, user: User = Depends(require("admin")), db: Session = Depends(get_db)):
    l = Location(**body.model_dump())
    db.add(l)
    audit(db, user.id, "location.create", body.name)
    db.commit()
    return loc_out(l)


@router.put("/locations/{lid}")
def update_location(lid: int, body: LocationIn, user: User = Depends(require("admin")), db: Session = Depends(get_db)):
    l = db.get(Location, lid)
    if not l:
        raise HTTPException(404, "Location not found")
    for k, v in body.model_dump().items():
        setattr(l, k, v)
    db.commit()
    sync_cameras()
    return loc_out(l)


@router.delete("/locations/{lid}")
def delete_location(lid: int, user: User = Depends(require("admin")), db: Session = Depends(get_db)):
    if db.scalar(select(func.count()).select_from(Camera).where(Camera.location_id == lid)):
        raise HTTPException(409, "Move or delete the cameras in this location first")
    l = db.get(Location, lid)
    if l:
        db.delete(l)
        db.commit()
    return {"ok": True}


# ============================================================ cameras
class CameraIn(BaseModel):
    name: str
    source: str
    location_id: int
    direction: str = "none"
    enabled: bool = True
    long_range: bool = True
    scan_interval: float = 1.0
    min_face_px: int = 12


def cam_online(c: Camera) -> bool:
    """demo:// cameras are simulated in the dashboard, so they count as online."""
    st = manager.status(c.id)
    return c.enabled and (c.source.startswith("demo://") or bool(st and st.online))


def cam_out(c: Camera) -> dict:
    st = manager.status(c.id)
    if c.source.startswith("demo://"):
        st = None
    return {"id": c.id, "name": c.name, "source": _mask(c.source), "source_raw": c.source, "location_id": c.location_id,
            "location": loc_label(c.location), "location_kind": c.location.kind if c.location else None,
            "direction": c.direction, "enabled": c.enabled, "long_range": c.long_range,
            "scan_interval": c.scan_interval, "min_face_px": c.min_face_px,
            "status": {"online": st.online, "fps": round(st.fps, 1), "resolution": f"{st.width}x{st.height}" if st.width else None,
                       "faces": st.faces_last, "proc_ms": round(st.proc_ms), "error": st.error,
                       "known_now": st.known_now, "last_frame": st.last_frame} if st else
            {"online": cam_online(c), "demo": c.source.startswith("demo://"),
             "error": "" if cam_online(c) else ("Not running" if c.enabled else "Disabled")}}


def _mask(src: str) -> str:
    # hide rtsp passwords in lists
    if "://" in src and "@" in src:
        scheme, rest = src.split("://", 1)
        cred, host = rest.split("@", 1)
        return f"{scheme}://{cred.split(':')[0]}:•••@{host}"
    return src


def sync_cameras():
    from ..config import ENABLE_CAMERAS
    if not ENABLE_CAMERAS:
        return
    with session_scope() as db:
        cams = db.scalars(select(Camera).where(Camera.enabled.is_(True))).all()
        cfgs = [CamConfig(id=c.id, name=c.name, source=c.source, location_id=c.location_id,
                          location_label=loc_label(c.location), location_kind=c.location.kind, direction=c.direction,
                          long_range=c.long_range, scan_interval=c.scan_interval, min_face_px=c.min_face_px)
                for c in cams if not c.source.startswith("demo://")]
    manager.sync(cfgs)


@router.get("/cameras")
def list_cameras(user: User = Depends(require("admin", "teacher")), db: Session = Depends(get_db)):
    cams = db.scalars(select(Camera).order_by(Camera.name)).all()
    out = [cam_out(c) for c in cams]
    if user.role != "admin":
        for c in out:
            c.pop("source_raw", None)
            c["source"] = ""
    return out


@router.post("/cameras")
def create_camera(body: CameraIn, user: User = Depends(require("admin")), db: Session = Depends(get_db)):
    if not db.get(Location, body.location_id):
        raise HTTPException(400, "Pick a location")
    c = Camera(**body.model_dump())
    db.add(c)
    audit(db, user.id, "camera.create", body.name)
    db.commit()
    db.refresh(c)
    sync_cameras()
    return cam_out(c)


@router.put("/cameras/{cid}")
def update_camera(cid: int, body: CameraIn, user: User = Depends(require("admin")), db: Session = Depends(get_db)):
    c = db.get(Camera, cid)
    if not c:
        raise HTTPException(404, "Camera not found")
    for k, v in body.model_dump().items():
        setattr(c, k, v)
    db.commit()
    db.refresh(c)
    sync_cameras()
    return cam_out(c)


@router.delete("/cameras/{cid}")
def delete_camera(cid: int, user: User = Depends(require("admin")), db: Session = Depends(get_db)):
    c = db.get(Camera, cid)
    if c:
        db.delete(c)
        audit(db, user.id, "camera.delete", c.name)
        db.commit()
    sync_cameras()
    return {"ok": True}


class ProbeIn(BaseModel):
    source: str


@router.post("/cameras/test")
async def test_camera(body: ProbeIn, user: User = Depends(require("admin"))):
    ok, jpg, msg = await asyncio.to_thread(probe, body.source)
    import base64
    return {"ok": ok, "message": msg, "preview": ("data:image/jpeg;base64," + base64.b64encode(jpg).decode()) if jpg else None}


@router.get("/cameras/{cid}/snapshot.jpg")
def snapshot(cid: int, user: User = Depends(require("admin", "teacher"))):
    w = manager.workers.get(cid)
    jpg = w.jpeg() if w else None
    if not jpg:
        raise HTTPException(404, "No picture yet")
    return Response(jpg, media_type="image/jpeg", headers={"Cache-Control": "no-store"})


@router.get("/cameras/{cid}/stream")
async def stream(cid: int, user: User = Depends(require("admin", "teacher"))):
    """MJPEG live view with recognition boxes. Use as <img src=...?token=...>."""
    async def gen():
        last = None
        t_end = time.time() + 60 * 30
        while time.time() < t_end:
            w = manager.workers.get(cid)
            jpg = w.jpeg() if w else None
            if jpg and jpg is not last:
                last = jpg
                yield b"--frame\r\nContent-Type: image/jpeg\r\n\r\n" + jpg + b"\r\n"
            await asyncio.sleep(0.15)
    return StreamingResponse(gen(), media_type="multipart/x-mixed-replace; boundary=frame")


# ============================================================ classes + timetable
class ClassIn(BaseModel):
    name: str
    home_location_id: int | None = None
    teacher_id: int | None = None


def class_out(db: Session, c: SchoolClass) -> dict:
    t = db.get(User, c.teacher_id) if c.teacher_id else None
    l = db.get(Location, c.home_location_id) if c.home_location_id else None
    n = db.scalar(select(func.count()).select_from(Student).where(Student.class_id == c.id, Student.active.is_(True)))
    return {"id": c.id, "name": c.name, "home_location_id": c.home_location_id, "home_location": loc_label(l),
            "teacher_id": c.teacher_id, "teacher": t.name if t else None, "students": n}


@router.get("/classes")
def list_classes(user: User = Depends(current_user), db: Session = Depends(get_db)):
    ids = teacher_class_ids(db, user) if user.role == "teacher" else None
    stmt = select(SchoolClass).order_by(SchoolClass.name)
    if ids is not None:
        stmt = stmt.where(SchoolClass.id.in_(ids or {-1}))
    return [class_out(db, c) for c in db.scalars(stmt)]


@router.post("/classes")
def create_class(body: ClassIn, user: User = Depends(require("admin")), db: Session = Depends(get_db)):
    c = SchoolClass(**body.model_dump())
    db.add(c)
    db.commit()
    return class_out(db, c)


@router.put("/classes/{cid}")
def update_class(cid: int, body: ClassIn, user: User = Depends(require("admin")), db: Session = Depends(get_db)):
    c = db.get(SchoolClass, cid)
    if not c:
        raise HTTPException(404, "Class not found")
    for k, v in body.model_dump().items():
        setattr(c, k, v)
    db.commit()
    return class_out(db, c)


@router.delete("/classes/{cid}")
def delete_class(cid: int, user: User = Depends(require("admin")), db: Session = Depends(get_db)):
    c = db.get(SchoolClass, cid)
    if c:
        db.delete(c)
        db.commit()
    return {"ok": True}


class PeriodIn(BaseModel):
    class_id: int
    weekday: int
    start: str
    end: str
    subject: str
    location_id: int | None = None
    teacher_id: int | None = None


def period_out(db: Session, p: Period) -> dict:
    l = db.get(Location, p.location_id) if p.location_id else None
    t = db.get(User, p.teacher_id) if p.teacher_id else None
    return {"id": p.id, "class_id": p.class_id, "weekday": p.weekday, "start": p.start.strftime("%H:%M"),
            "end": p.end.strftime("%H:%M"), "subject": p.subject, "location_id": p.location_id,
            "location": loc_label(l), "teacher_id": p.teacher_id, "teacher": t.name if t else None}


def _t(s: str) -> dtime:
    h, m = s.split(":")[:2]
    return dtime(int(h), int(m))


@router.get("/periods")
def list_periods(class_id: int | None = None, weekday: int | None = None, user: User = Depends(current_user),
                 db: Session = Depends(get_db)):
    stmt = select(Period).order_by(Period.weekday, Period.start)
    if class_id:
        stmt = stmt.where(Period.class_id == class_id)
    if weekday is not None:
        stmt = stmt.where(Period.weekday == weekday)
    if user.role == "teacher" and not class_id:
        ids = teacher_class_ids(db, user)
        stmt = stmt.where(Period.class_id.in_(ids or {-1}))
    if user.role in ("student", "parent") and not class_id:
        raise HTTPException(400, "class_id required")
    return [period_out(db, p) for p in db.scalars(stmt)]


@router.post("/periods")
def create_period(body: PeriodIn, user: User = Depends(require("admin")), db: Session = Depends(get_db)):
    if _t(body.end) <= _t(body.start):
        raise HTTPException(400, "End time must be after start time")
    p = Period(class_id=body.class_id, weekday=body.weekday, start=_t(body.start), end=_t(body.end),
               subject=body.subject, location_id=body.location_id, teacher_id=body.teacher_id)
    db.add(p)
    db.commit()
    return period_out(db, p)


@router.put("/periods/{pid}")
def update_period(pid: int, body: PeriodIn, user: User = Depends(require("admin")), db: Session = Depends(get_db)):
    p = db.get(Period, pid)
    if not p:
        raise HTTPException(404, "Period not found")
    p.class_id, p.weekday, p.start, p.end = body.class_id, body.weekday, _t(body.start), _t(body.end)
    p.subject, p.location_id, p.teacher_id = body.subject, body.location_id, body.teacher_id
    db.commit()
    return period_out(db, p)


@router.delete("/periods/{pid}")
def delete_period(pid: int, user: User = Depends(require("admin")), db: Session = Depends(get_db)):
    p = db.get(Period, pid)
    if p:
        db.delete(p)
        db.commit()
    return {"ok": True}
