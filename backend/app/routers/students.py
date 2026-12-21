from __future__ import annotations

import uuid
from datetime import date, datetime, timedelta

import cv2
import numpy as np
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from pydantic import BaseModel
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from .. import runtime
from ..cameras import manager
from ..config import UPLOAD_DIR
from ..db import get_db
from ..models import (Attendance, FaceEmbedding, Location, ParentLink, Period, Sighting, Student, User,
                      Visit)
from ..security import current_user, ensure_can_see, hash_password, require, visible_student_ids
from ..vision.idcard import age_from, read_id_card
from .common import (audit, decode_b64_image, loc_label, media_url, read_image, student_out,
                     to_b64_jpeg)

router = APIRouter(prefix="/api/students", tags=["students"])
TMP = UPLOAD_DIR / "tmp"
TMP.mkdir(parents=True, exist_ok=True)


# ----------------------------------------------------------------- list / get
@router.get("")
def list_students(q: str = "", class_id: int | None = None, status: str = "", limit: int = 500,
                  user: User = Depends(current_user), db: Session = Depends(get_db)):
    vis = visible_student_ids(db, user)
    stmt = select(Student).order_by(Student.name)
    if vis is not None:
        stmt = stmt.where(Student.id.in_(vis or {-1}))
    if q:
        like = f"%{q}%"
        stmt = stmt.where(or_(Student.name.ilike(like), Student.reg_no.ilike(like)))
    if class_id:
        stmt = stmt.where(Student.class_id == class_id)
    if status == "active":
        stmt = stmt.where(Student.active.is_(True))
    students = db.scalars(stmt.limit(limit)).all()
    ids = [s.id for s in students]
    faces = dict(db.execute(select(FaceEmbedding.student_id, func.count()).where(FaceEmbedding.student_id.in_(ids or [-1]))
                            .group_by(FaceEmbedding.student_id)).all())
    # latest visit per student in one query
    sub = (select(Visit.student_id, func.max(Visit.last_seen).label("m")).where(Visit.student_id.in_(ids or [-1]))
           .group_by(Visit.student_id).subquery())
    lasts = {v.student_id: v for v in db.scalars(select(Visit).join(sub, (Visit.student_id == sub.c.student_id) & (Visit.last_seen == sub.c.m)))}
    return [student_out(db, s, lasts.get(s.id) or _none(), faces.get(s.id, 0)) for s in students]


class _NoVisit:
    def __bool__(self):
        return False


def _none():
    return _NoVisit()


@router.get("/{sid}")
def get_student(sid: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    ensure_can_see(db, user, sid)
    s = db.get(Student, sid)
    if not s:
        raise HTTPException(404, "Student not found")
    out = student_out(db, s)
    out["face_samples"] = [{"id": f.id, "source": f.source, "quality": round(f.quality, 2), "face_px": round(f.face_px),
                            "created_at": f.created_at.isoformat(timespec="seconds")}
                           for f in db.scalars(select(FaceEmbedding).where(FaceEmbedding.student_id == sid)
                                               .order_by(FaceEmbedding.created_at))]
    out["parents"] = [{"id": u.id, "name": u.name, "phone": u.phone, "email": u.email}
                      for u in db.scalars(select(User).join(ParentLink, ParentLink.parent_user_id == User.id)
                                          .where(ParentLink.student_id == sid))]
    out["login"] = db.scalar(select(User.email).where(User.student_id == sid, User.role == "student"))
    # 30-day attendance summary
    since = date.today() - timedelta(days=30)
    rows = db.execute(select(Attendance.status, func.count()).where(
        Attendance.student_id == sid, Attendance.day >= since, Attendance.period_id.is_not(None))
        .group_by(Attendance.status)).all()
    c = dict(rows)
    total = sum(c.values())
    out["attendance_30d"] = {"total": total, **{k: c.get(k, 0) for k in ("present", "late", "absent", "excused")},
                             "pct": round((total - c.get("absent", 0)) * 100 / total, 1) if total else None}
    return out


# ----------------------------------------------------------------- ID card scan
@router.post("/scan-id")
async def scan_id(file: UploadFile = File(...), user: User = Depends(require("admin")), db: Session = Depends(get_db)):
    img = await read_image(file)
    temp_id = uuid.uuid4().hex
    cv2.imwrite(str(TMP / f"{temp_id}.jpg"), img, [cv2.IMWRITE_JPEG_QUALITY, 92])
    ocr = read_id_card(img)
    face = runtime.engine().best_face(img)
    out = {"temp_id": temp_id, **ocr, "face": None, "duplicate": None, "reg_exists": None}
    if face is not None:
        crop = _face_crop(img, face.bbox)
        out["face"] = {"preview": to_b64_jpeg(crop), "size": round(face.size), "quality": round(face.quality, 2)}
        hits = runtime.gallery.search(face.embedding, k=1)
        if hits and hits[0][1] >= 0.45:
            st = db.get(Student, hits[0][0])
            out["duplicate"] = {"student_id": hits[0][0], "name": st.name if st else "?", "similarity": round(hits[0][1], 2)}
    reg = ocr["fields"].get("reg_no")
    if reg:
        ex = db.scalar(select(Student).where(Student.reg_no == reg))
        if ex:
            out["reg_exists"] = {"student_id": ex.id, "name": ex.name}
    return out


def _face_crop(img: np.ndarray, bbox, pad: float = 0.45, size: int = 320) -> np.ndarray:
    x1, y1, x2, y2 = bbox
    w, h = x2 - x1, y2 - y1
    cx, cy = (x1 + x2) / 2, (y1 + y2) / 2
    side = max(w, h) * (1 + pad * 2)
    X1, Y1 = int(max(0, cx - side / 2)), int(max(0, cy - side / 2))
    X2, Y2 = int(min(img.shape[1], cx + side / 2)), int(min(img.shape[0], cy + side / 2))
    crop = img[Y1:Y2, X1:X2]
    return cv2.resize(crop, (size, size), interpolation=cv2.INTER_CUBIC) if crop.size else crop


# ----------------------------------------------------------------- create / update
class StudentIn(BaseModel):
    reg_no: str
    name: str
    dob: str | None = None
    age: int | None = None
    gender: str | None = None
    class_id: int | None = None
    department: str | None = None
    blood_group: str | None = None
    phone: str | None = None
    guardian_name: str | None = None
    guardian_phone: str | None = None
    address: str | None = None
    valid_till: str | None = None
    consent: bool = True
    active: bool = True
    temp_id: str | None = None          # from /scan-id
    photos: list[str] = []              # base64 webcam captures / uploads
    create_logins: bool = True


def _apply(s: Student, body: StudentIn):
    s.reg_no = body.reg_no.strip().upper()
    s.name = body.name.strip()
    s.dob = date.fromisoformat(body.dob) if body.dob else None
    s.age = age_from(s.dob) if s.dob else body.age
    for k in ("gender", "class_id", "department", "blood_group", "phone", "guardian_name", "guardian_phone",
              "address", "valid_till", "consent", "active"):
        setattr(s, k, getattr(body, k))


def _add_face(db: Session, s: Student, img: np.ndarray, source: str, min_px: int = 36) -> tuple[bool, str, object]:
    face = runtime.engine().best_face(img)
    if face is None:
        return False, "No face found", None
    if face.size < min_px:
        return False, f"Face too small ({face.size:.0f}px)", face
    if face.frontal < 0.3:
        return False, "Face is turned too far sideways", face
    # make sure this face isn't already someone else
    hits = [h for h in runtime.gallery.search(face.embedding, k=2) if h[0] != s.id]
    if hits and hits[0][1] >= 0.55:
        other = db.get(Student, hits[0][0])
        return False, f"Looks like {other.name if other else 'another student'} ({hits[0][1]:.2f})", face
    db.add(FaceEmbedding(student_id=s.id, vector=face.embedding.astype(np.float32).tobytes(), source=source,
                         quality=face.quality, face_px=face.size))
    return True, "Added", face


def _save_photo(s: Student, img: np.ndarray, face, name: str) -> str:
    d = UPLOAD_DIR / "students"
    d.mkdir(exist_ok=True)
    fn = f"{s.id}_{name}_{uuid.uuid4().hex[:6]}.jpg"
    out = _face_crop(img, face.bbox) if face is not None else img
    cv2.imwrite(str(d / fn), out, [cv2.IMWRITE_JPEG_QUALITY, 88])
    return f"uploads/students/{fn}"


def _ensure_logins(db: Session, s: Student) -> dict:
    created = {}
    if not db.scalar(select(User.id).where(User.student_id == s.id, User.role == "student")):
        login = f"{s.reg_no.lower()}@student.local"
        if not db.scalar(select(User.id).where(User.email == login)):
            db.add(User(email=login, password_hash=hash_password(s.reg_no), name=s.name, role="student", student_id=s.id))
            created["student"] = {"login": s.reg_no, "password": s.reg_no}
    if s.guardian_phone:
        parent = db.scalar(select(User).where(User.phone == s.guardian_phone, User.role == "parent"))
        if not parent:
            parent = User(email=f"{s.guardian_phone}@parent.local", phone=s.guardian_phone,
                          password_hash=hash_password(s.guardian_phone), name=s.guardian_name or f"Parent of {s.name}",
                          role="parent")
            db.add(parent)
            db.flush()
            created["parent"] = {"login": s.guardian_phone, "password": s.guardian_phone}
        if not db.scalar(select(ParentLink.id).where(ParentLink.parent_user_id == parent.id, ParentLink.student_id == s.id)):
            db.add(ParentLink(parent_user_id=parent.id, student_id=s.id))
    return created


@router.post("")
def create_student(body: StudentIn, user: User = Depends(require("admin")), db: Session = Depends(get_db)):
    if db.scalar(select(Student.id).where(Student.reg_no == body.reg_no.strip().upper())):
        raise HTTPException(409, f"Register number {body.reg_no} already exists")
    s = Student()
    _apply(s, body)
    db.add(s)
    db.flush()
    report = []
    if body.temp_id:
        p = TMP / f"{body.temp_id}.jpg"
        if p.exists():
            img = cv2.imread(str(p))
            d = UPLOAD_DIR / "idcards"
            d.mkdir(exist_ok=True)
            fn = f"{s.id}_{body.temp_id[:8]}.jpg"
            cv2.imwrite(str(d / fn), img)
            s.id_card_path = f"uploads/idcards/{fn}"
            ok, msg, face = _add_face(db, s, img, "id_card", min_px=24)
            report.append({"source": "ID card", "ok": ok, "message": msg})
            if face is not None:
                s.photo_path = _save_photo(s, img, face, "card")
            p.unlink(missing_ok=True)
    for i, b64 in enumerate(body.photos):
        img = decode_b64_image(b64)
        ok, msg, face = _add_face(db, s, img, "photo")
        report.append({"source": f"Photo {i + 1}", "ok": ok, "message": msg})
        if ok and face is not None and (not s.photo_path or i == 0 and face.size > 100):
            s.photo_path = _save_photo(s, img, face, "photo")
    logins = _ensure_logins(db, s) if body.create_logins else {}
    audit(db, user.id, "student.create", f"{s.reg_no} {s.name}")
    db.commit()
    runtime.reload_gallery()
    runtime.hub.publish({"type": "student", "action": "created", "student_id": s.id, "audience": ["admin"]})
    return {"student": student_out(db, s), "faces": report, "logins": logins}


@router.put("/{sid}")
def update_student(sid: int, body: StudentIn, user: User = Depends(require("admin")), db: Session = Depends(get_db)):
    s = db.get(Student, sid)
    if not s:
        raise HTTPException(404, "Student not found")
    dup = db.scalar(select(Student.id).where(Student.reg_no == body.reg_no.strip().upper(), Student.id != sid))
    if dup:
        raise HTTPException(409, "Another student has this register number")
    _apply(s, body)
    report = []
    for i, b64 in enumerate(body.photos):
        ok, msg, _ = _add_face(db, s, decode_b64_image(b64), "photo")
        report.append({"source": f"Photo {i + 1}", "ok": ok, "message": msg})
    if body.create_logins:
        _ensure_logins(db, s)
    audit(db, user.id, "student.update", s.reg_no)
    db.commit()
    runtime.reload_gallery()
    return {"student": student_out(db, s), "faces": report}


@router.delete("/{sid}")
def delete_student(sid: int, user: User = Depends(require("admin")), db: Session = Depends(get_db)):
    s = db.get(Student, sid)
    if not s:
        raise HTTPException(404, "Student not found")
    for u in db.scalars(select(User).where(User.student_id == sid, User.role == "student")):
        db.delete(u)
    audit(db, user.id, "student.delete", f"{s.reg_no} {s.name}")
    db.delete(s)
    db.commit()
    runtime.reload_gallery()
    return {"ok": True}


@router.post("/{sid}/restore")
def restore_student(sid: int, body: StudentIn, user: User = Depends(require("admin")), db: Session = Depends(get_db)):
    """Undo for delete: re-creates the record (faces must be re-added)."""
    body.temp_id, body.photos = None, []
    return create_student(body, user, db)


# ----------------------------------------------------------------- faces
class PhotosIn(BaseModel):
    photos: list[str]


@router.post("/{sid}/faces")
def add_faces(sid: int, body: PhotosIn, user: User = Depends(require("admin")), db: Session = Depends(get_db)):
    s = db.get(Student, sid)
    if not s:
        raise HTTPException(404, "Student not found")
    report = []
    for i, b64 in enumerate(body.photos):
        img = decode_b64_image(b64)
        ok, msg, face = _add_face(db, s, img, "photo")
        report.append({"source": f"Photo {i + 1}", "ok": ok, "message": msg})
        if ok and not s.photo_path:
            s.photo_path = _save_photo(s, img, face, "photo")
    db.commit()
    runtime.reload_gallery()
    return {"faces": report, "student": student_out(db, s)}


@router.post("/{sid}/faces/upload")
async def upload_faces(sid: int, files: list[UploadFile] = File(...), user: User = Depends(require("admin")),
                       db: Session = Depends(get_db)):
    s = db.get(Student, sid)
    if not s:
        raise HTTPException(404, "Student not found")
    report = []
    for f in files:
        img = await read_image(f)
        ok, msg, face = _add_face(db, s, img, "photo")
        report.append({"source": f.filename, "ok": ok, "message": msg})
        if ok and not s.photo_path:
            s.photo_path = _save_photo(s, img, face, "photo")
    db.commit()
    runtime.reload_gallery()
    return {"faces": report, "student": student_out(db, s)}


@router.post("/{sid}/faces/from-camera/{cid}")
def face_from_camera(sid: int, cid: int, user: User = Depends(require("admin")), db: Session = Depends(get_db)):
    """Register a student's face straight from a CCTV camera (they stand in front of it)."""
    s = db.get(Student, sid)
    w = manager.workers.get(cid)
    if not s or not w:
        raise HTTPException(404, "Student or running camera not found")
    frame = w.latest()
    if frame is None:
        raise HTTPException(409, "Camera has no picture yet")
    faces = runtime.engine().analyze(frame, long_range=True, min_size=24)
    if not faces:
        raise HTTPException(422, "No face visible on that camera right now")
    face = max(faces, key=lambda f: f.size)
    db.add(FaceEmbedding(student_id=sid, vector=face.embedding.astype(np.float32).tobytes(), source="camera",
                         quality=face.quality, face_px=face.size))
    db.commit()
    runtime.reload_gallery()
    return {"ok": True, "face_px": round(face.size), "preview": to_b64_jpeg(_face_crop(frame, face.bbox))}


@router.delete("/{sid}/faces/{fid}")
def delete_face(sid: int, fid: int, user: User = Depends(require("admin")), db: Session = Depends(get_db)):
    f = db.get(FaceEmbedding, fid)
    if not f or f.student_id != sid:
        raise HTTPException(404, "Face sample not found")
    db.delete(f)
    db.commit()
    runtime.reload_gallery()
    return {"ok": True}


# ----------------------------------------------------------------- bulk from ID cards
@router.post("/bulk-id")
async def bulk_from_id_cards(files: list[UploadFile] = File(...), class_id: int | None = Query(None),
                             user: User = Depends(require("admin")), db: Session = Depends(get_db)):
    results = []
    for f in files:
        try:
            img = await read_image(f)
            ocr = read_id_card(img)
            fl = ocr["fields"]
            if not fl.get("reg_no") or not fl.get("name"):
                results.append({"file": f.filename, "ok": False, "message": "Couldn't read name / register number", "fields": fl})
                continue
            if db.scalar(select(Student.id).where(Student.reg_no == fl["reg_no"])):
                results.append({"file": f.filename, "ok": False, "message": f"{fl['reg_no']} already enrolled", "fields": fl})
                continue
            body = StudentIn(reg_no=fl["reg_no"], name=fl["name"], dob=fl.get("dob"), age=fl.get("age"),
                             gender=fl.get("gender"), class_id=class_id, department=fl.get("department"),
                             blood_group=fl.get("blood_group"), phone=fl.get("phone"),
                             guardian_name=fl.get("guardian_name"), address=fl.get("address"),
                             valid_till=fl.get("valid_till"))
            s = Student()
            _apply(s, body)
            db.add(s)
            db.flush()
            d = UPLOAD_DIR / "idcards"
            d.mkdir(exist_ok=True)
            fn = f"{s.id}_bulk.jpg"
            cv2.imwrite(str(d / fn), img)
            s.id_card_path = f"uploads/idcards/{fn}"
            ok, msg, face = _add_face(db, s, img, "id_card", min_px=24)
            if face is not None:
                s.photo_path = _save_photo(s, img, face, "card")
            _ensure_logins(db, s)
            db.commit()
            runtime.reload_gallery()
            results.append({"file": f.filename, "ok": True, "student_id": s.id, "name": s.name, "reg_no": s.reg_no,
                            "face": msg, "message": "Enrolled" + ("" if ok else f" (face: {msg})")})
        except HTTPException as e:
            results.append({"file": f.filename, "ok": False, "message": e.detail})
    audit(db, user.id, "student.bulk", f"{sum(r['ok'] for r in results)} enrolled")
    db.commit()
    return {"results": results}


# ----------------------------------------------------------------- location history
def _visit_out(db: Session, v: Visit, locs: dict) -> dict:
    loc = locs.get(v.location_id) or db.get(Location, v.location_id)
    return {"id": v.id, "location_id": v.location_id, "location": loc_label(loc), "kind": loc.kind if loc else None,
            "floor": loc.floor if loc else None, "camera_id": v.camera_id,
            "from": v.first_seen.isoformat(timespec="seconds"), "to": v.last_seen.isoformat(timespec="seconds"),
            "minutes": max(1, round((v.last_seen - v.first_seen).total_seconds() / 60)),
            "sightings": v.sightings, "confidence": round(v.best_conf, 2), "snapshot": media_url(v.snapshot)}


@router.get("/{sid}/timeline")
def timeline(sid: int, day: str | None = None, user: User = Depends(current_user), db: Session = Depends(get_db)):
    ensure_can_see(db, user, sid)
    d = date.fromisoformat(day) if day else date.today()
    start, end = datetime.combine(d, datetime.min.time()), datetime.combine(d, datetime.max.time())
    locs = {l.id: l for l in db.scalars(select(Location))}
    visits = db.scalars(select(Visit).where(Visit.student_id == sid, Visit.first_seen.between(start, end))
                        .order_by(Visit.first_seen)).all()
    s = db.get(Student, sid)
    periods = db.scalars(select(Period).where(Period.class_id == (s.class_id or -1), Period.weekday == d.weekday())
                         .order_by(Period.start)).all() if s else []
    att = {a.period_id: a for a in db.scalars(select(Attendance).where(Attendance.student_id == sid, Attendance.day == d))}
    return {
        "day": d.isoformat(),
        "visits": [_visit_out(db, v, locs) for v in visits],
        "periods": [{"id": p.id, "subject": p.subject, "start": p.start.strftime("%H:%M"), "end": p.end.strftime("%H:%M"),
                     "location": loc_label(locs.get(p.location_id)),
                     "status": att[p.id].status if p.id in att else None,
                     "first_seen": att[p.id].first_seen.strftime("%H:%M") if p.id in att and att[p.id].first_seen else None,
                     "source": att[p.id].source if p.id in att else None} for p in periods],
        "day_status": att[None].status if None in att else None,
    }


@router.get("/{sid}/visits")
def visits(sid: int, start: str | None = None, end: str | None = None, location_id: int | None = None,
           page: int = 1, size: int = 50, user: User = Depends(current_user), db: Session = Depends(get_db)):
    ensure_can_see(db, user, sid)
    stmt = select(Visit).where(Visit.student_id == sid)
    if start:
        stmt = stmt.where(Visit.first_seen >= datetime.fromisoformat(start))
    if end:
        stmt = stmt.where(Visit.first_seen <= datetime.fromisoformat(end) + timedelta(days=1))
    if location_id:
        stmt = stmt.where(Visit.location_id == location_id)
    total = db.scalar(select(func.count()).select_from(stmt.subquery()))
    locs = {l.id: l for l in db.scalars(select(Location))}
    rows = db.scalars(stmt.order_by(Visit.first_seen.desc()).offset((page - 1) * size).limit(size)).all()
    # where they spend time (top places over the filter)
    agg: dict = {}
    for l, f, t in db.execute(select(Visit.location_id, Visit.first_seen, Visit.last_seen).where(Visit.student_id == sid)
                              .order_by(Visit.first_seen.desc()).limit(3000)):
        n, secs = agg.get(l, (0, 0.0))
        agg[l] = (n + 1, secs + (t - f).total_seconds())
    places = sorted([{"location": loc_label(locs.get(l)), "visits": n, "hours": round(secs / 3600, 1)} for l, (n, secs) in agg.items()],
                    key=lambda x: -x["hours"])[:6]
    return {"total": total, "page": page, "items": [_visit_out(db, v, locs) for v in rows], "places": places}


@router.get("/{sid}/sightings")
def sightings(sid: int, limit: int = 30, user: User = Depends(current_user), db: Session = Depends(get_db)):
    ensure_can_see(db, user, sid)
    locs = {l.id: l for l in db.scalars(select(Location))}
    rows = db.scalars(select(Sighting).where(Sighting.student_id == sid).order_by(Sighting.ts.desc()).limit(limit)).all()
    return [{"id": r.id, "ts": r.ts.isoformat(timespec="seconds"), "location": loc_label(locs.get(r.location_id)),
             "camera_id": r.camera_id, "confidence": round(r.confidence, 2), "face_px": round(r.face_px),
             "frames": r.frames, "snapshot": media_url(r.snapshot)} for r in rows]
