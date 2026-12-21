from __future__ import annotations

import os
import platform

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from .. import runtime
from ..config import DATABASE_URL
from ..db import get_db
from ..models import (Alert, Attendance, AuditLog, Camera, FaceEmbedding, ParentLink, Setting, Sighting,
                      Student, User, Visit)
from ..security import hash_password, require
from .common import audit

router = APIRouter(prefix="/api/admin", tags=["admin"])


class UserIn(BaseModel):
    name: str
    email: str
    role: str
    phone: str | None = None
    password: str | None = None
    student_id: int | None = None
    children: list[int] = []
    active: bool = True


def user_out(db: Session, u: User) -> dict:
    kids = list(db.scalars(select(ParentLink.student_id).where(ParentLink.parent_user_id == u.id))) if u.role == "parent" else []
    return {"id": u.id, "name": u.name, "email": u.email, "role": u.role, "phone": u.phone, "student_id": u.student_id,
            "children": kids, "active": u.active, "created_at": u.created_at.isoformat(timespec="seconds")}


@router.get("/users")
def list_users(role: str | None = None, user: User = Depends(require("admin")), db: Session = Depends(get_db)):
    stmt = select(User).order_by(User.role, User.name)
    if role:
        stmt = stmt.where(User.role == role)
    return [user_out(db, u) for u in db.scalars(stmt)]


def _apply(db: Session, u: User, body: UserIn):
    if body.role not in ("admin", "teacher", "student", "parent"):
        raise HTTPException(400, "Bad role")
    u.name, u.email, u.role, u.phone, u.active = body.name, body.email.strip().lower(), body.role, body.phone, body.active
    u.student_id = body.student_id if body.role == "student" else None
    if body.password:
        u.password_hash = hash_password(body.password)


@router.post("/users")
def create_user(body: UserIn, user: User = Depends(require("admin")), db: Session = Depends(get_db)):
    if db.scalar(select(User.id).where(User.email == body.email.strip().lower())):
        raise HTTPException(409, "That login is already used")
    if not body.password:
        raise HTTPException(400, "Set a password")
    u = User(password_hash="")
    _apply(db, u, body)
    db.add(u)
    db.flush()
    for sid in body.children:
        db.add(ParentLink(parent_user_id=u.id, student_id=sid))
    audit(db, user.id, "user.create", f"{u.role} {u.email}")
    db.commit()
    return user_out(db, u)


@router.put("/users/{uid}")
def update_user(uid: int, body: UserIn, user: User = Depends(require("admin")), db: Session = Depends(get_db)):
    u = db.get(User, uid)
    if not u:
        raise HTTPException(404, "User not found")
    if u.id == user.id and (body.role != "admin" or not body.active):
        raise HTTPException(400, "You can't remove your own admin access")
    _apply(db, u, body)
    if u.role == "parent":
        db.execute(delete(ParentLink).where(ParentLink.parent_user_id == u.id))
        for sid in body.children:
            db.add(ParentLink(parent_user_id=u.id, student_id=sid))
    db.commit()
    return user_out(db, u)


@router.delete("/users/{uid}")
def delete_user(uid: int, user: User = Depends(require("admin")), db: Session = Depends(get_db)):
    if uid == user.id:
        raise HTTPException(400, "You can't delete yourself")
    u = db.get(User, uid)
    if u:
        db.delete(u)
        audit(db, user.id, "user.delete", u.email)
        db.commit()
    return {"ok": True}


# ------------------------------------------------------------------ settings
@router.get("/settings")
def get_settings(user: User = Depends(require("admin"))):
    return runtime.all_settings()


@router.put("/settings")
def put_settings(body: dict[str, str], user: User = Depends(require("admin")), db: Session = Depends(get_db)):
    for k, v in body.items():
        row = db.get(Setting, k)
        if row:
            row.value = str(v)
        else:
            db.add(Setting(key=k, value=str(v)))
    audit(db, user.id, "settings.update", ", ".join(f"{k}={v}" for k, v in body.items()))
    db.commit()
    runtime.load_settings()
    return runtime.all_settings()


@router.get("/system")
def system(user: User = Depends(require("admin")), db: Session = Depends(get_db)):
    import onnxruntime as ort
    return {
        "models_ready": runtime.models_ready(),
        "providers": ort.get_available_providers(),
        "gallery_students": len(runtime.gallery),
        "embeddings": db.scalar(select(func.count()).select_from(FaceEmbedding)),
        "database": "MySQL" if DATABASE_URL.startswith("mysql") else "SQLite",
        "cpu": os.cpu_count(), "platform": platform.platform(), "python": platform.python_version(),
        "demo_students": db.scalar(select(func.count()).select_from(Student).where(Student.reg_no.like("DEMO%"))),
    }


@router.get("/audit")
def audit_log(limit: int = 100, user: User = Depends(require("admin")), db: Session = Depends(get_db)):
    names = dict(db.execute(select(User.id, User.name)).all())
    return [{"id": a.id, "user": names.get(a.user_id, "System"), "action": a.action, "detail": a.detail,
             "ts": a.ts.isoformat(timespec="seconds")}
            for a in db.scalars(select(AuditLog).order_by(AuditLog.ts.desc()).limit(limit))]


@router.post("/clear-demo")
def clear_demo(user: User = Depends(require("admin")), db: Session = Depends(get_db)):
    """Remove the sample school data that was added on first run (keeps your own records)."""
    demo_ids = list(db.scalars(select(Student.id).where(Student.reg_no.like("DEMO%"))))
    if demo_ids:
        db.execute(delete(Sighting).where(Sighting.student_id.in_(demo_ids)))
        db.execute(delete(Visit).where(Visit.student_id.in_(demo_ids)))
        db.execute(delete(Attendance).where(Attendance.student_id.in_(demo_ids)))
        db.execute(delete(Alert).where(Alert.student_id.in_(demo_ids)))
        db.execute(delete(ParentLink).where(ParentLink.student_id.in_(demo_ids)))
        db.execute(delete(User).where(User.student_id.in_(demo_ids)))
        db.execute(delete(Student).where(Student.id.in_(demo_ids)))
    db.execute(delete(User).where(User.email.like("%@demo.local"), User.id != user.id))
    db.execute(delete(Camera).where(Camera.source.like("demo://%")))
    audit(db, user.id, "demo.clear", f"{len(demo_ids)} students")
    db.commit()
    runtime.reload_gallery()
    return {"removed": len(demo_ids)}
