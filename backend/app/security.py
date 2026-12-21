"""Password hashing, JWT tokens, role checks and per-role data scoping."""
from __future__ import annotations

import hashlib
import hmac
import os
from datetime import datetime, timedelta, timezone

import jwt
from fastapi import Depends, HTTPException, Query, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import SECRET_KEY, TOKEN_HOURS
from .db import get_db
from .models import ParentLink, Period, SchoolClass, Student, User

ROLES = ("admin", "teacher", "student", "parent")


def hash_password(pw: str) -> str:
    salt = os.urandom(16)
    dk = hashlib.pbkdf2_hmac("sha256", pw.encode(), salt, 200_000)
    return f"pbkdf2${salt.hex()}${dk.hex()}"


def verify_password(pw: str, stored: str) -> bool:
    try:
        _, salt, dk = stored.split("$")
        calc = hashlib.pbkdf2_hmac("sha256", pw.encode(), bytes.fromhex(salt), 200_000)
        return hmac.compare_digest(calc.hex(), dk)
    except Exception:
        return False


def make_token(user: User) -> str:
    payload = {"sub": str(user.id), "role": user.role,
               "exp": datetime.now(timezone.utc) + timedelta(hours=TOKEN_HOURS)}
    return jwt.encode(payload, SECRET_KEY, algorithm="HS256")


def _decode(token: str) -> int:
    try:
        return int(jwt.decode(token, SECRET_KEY, algorithms=["HS256"])["sub"])
    except Exception:
        raise HTTPException(401, "Session expired, please sign in again")


def user_from_token(db: Session, token: str) -> User:
    user = db.get(User, _decode(token))
    if not user or not user.active:
        raise HTTPException(401, "Account not found or disabled")
    return user


def current_user(request: Request, db: Session = Depends(get_db),
                 token: str | None = Query(None, include_in_schema=False)) -> User:
    auth = request.headers.get("authorization", "")
    tok = auth[7:] if auth.lower().startswith("bearer ") else token   # ?token= for <img> streams
    if not tok:
        raise HTTPException(401, "Not signed in")
    return user_from_token(db, tok)


def require(*roles: str):
    def dep(user: User = Depends(current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(403, "You don't have access to this")
        return user
    return dep


def visible_student_ids(db: Session, user: User) -> set[int] | None:
    """None = every student (admin). Otherwise the set this user may see."""
    if user.role == "admin":
        return None
    if user.role == "student":
        return {user.student_id} if user.student_id else set()
    if user.role == "parent":
        return set(db.scalars(select(ParentLink.student_id).where(ParentLink.parent_user_id == user.id)))
    # teacher: class teacher or teaches any period of the class
    class_ids = set(db.scalars(select(SchoolClass.id).where(SchoolClass.teacher_id == user.id)))
    class_ids |= set(db.scalars(select(Period.class_id).where(Period.teacher_id == user.id)))
    if not class_ids:
        return set()
    return set(db.scalars(select(Student.id).where(Student.class_id.in_(class_ids))))


def teacher_class_ids(db: Session, user: User) -> set[int] | None:
    if user.role == "admin":
        return None
    ids = set(db.scalars(select(SchoolClass.id).where(SchoolClass.teacher_id == user.id)))
    ids |= set(db.scalars(select(Period.class_id).where(Period.teacher_id == user.id)))
    return ids


def ensure_can_see(db: Session, user: User, student_id: int):
    ids = visible_student_ids(db, user)
    if ids is not None and student_id not in ids:
        raise HTTPException(403, "You can't view this student")
