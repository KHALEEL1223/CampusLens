from __future__ import annotations

import base64
from datetime import datetime, timedelta

import cv2
import numpy as np
from fastapi import HTTPException, UploadFile
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..models import AuditLog, FaceEmbedding, Location, Student, Visit

LIVE_WINDOW = timedelta(minutes=10)


def media_url(path: str | None) -> str | None:
    return f"/api/media/{path}" if path else None


def loc_label(loc: Location | None) -> str | None:
    return f"{loc.floor} · {loc.name}" if loc else None


def student_out(db: Session, s: Student, last: Visit | None = None, faces: int | None = None) -> dict:
    if faces is None:
        faces = db.scalar(select(func.count()).select_from(FaceEmbedding).where(FaceEmbedding.student_id == s.id)) or 0
    if last is None:
        last = db.scalar(select(Visit).where(Visit.student_id == s.id).order_by(Visit.last_seen.desc()).limit(1))
    loc = db.get(Location, last.location_id) if last else None
    return {
        "id": s.id, "reg_no": s.reg_no, "name": s.name, "dob": s.dob.isoformat() if s.dob else None,
        "age": s.age, "gender": s.gender, "class_id": s.class_id,
        "class_name": s.school_class.name if s.school_class else None, "department": s.department,
        "blood_group": s.blood_group, "phone": s.phone, "guardian_name": s.guardian_name,
        "guardian_phone": s.guardian_phone, "address": s.address, "valid_till": s.valid_till,
        "photo": media_url(s.photo_path), "id_card": media_url(s.id_card_path), "consent": s.consent,
        "active": s.active, "faces": faces,
        "last_seen": {"location_id": last.location_id, "location": loc_label(loc), "kind": loc.kind if loc else None,
                      "ts": last.last_seen.isoformat(timespec="seconds"),
                      "live": datetime.now() - last.last_seen <= LIVE_WINDOW} if last else None,
    }


async def read_image(file: UploadFile) -> np.ndarray:
    data = await file.read()
    img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        raise HTTPException(400, f"{file.filename}: not an image")
    return img


def decode_b64_image(s: str) -> np.ndarray:
    if "," in s[:80]:
        s = s.split(",", 1)[1]
    img = cv2.imdecode(np.frombuffer(base64.b64decode(s), np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        raise HTTPException(400, "Bad image data")
    return img


def to_b64_jpeg(img: np.ndarray, q: int = 85) -> str:
    ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, q])
    return "data:image/jpeg;base64," + base64.b64encode(buf.tobytes()).decode()


def audit(db: Session, user_id: int | None, action: str, detail: str = ""):
    db.add(AuditLog(user_id=user_id, action=action, detail=detail[:2000]))
