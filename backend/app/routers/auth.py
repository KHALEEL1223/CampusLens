from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from ..config import APP_NAME
from ..db import get_db
from ..models import ParentLink, Student, User
from ..security import current_user, hash_password, make_token, verify_password
from .common import audit, media_url

router = APIRouter(prefix="/api/auth", tags=["auth"])


class LoginIn(BaseModel):
    login: str
    password: str


def me_out(db: Session, u: User) -> dict:
    children = []
    if u.role == "parent":
        for s in db.scalars(select(Student).join(ParentLink, ParentLink.student_id == Student.id)
                            .where(ParentLink.parent_user_id == u.id)):
            children.append({"id": s.id, "name": s.name, "reg_no": s.reg_no, "photo": media_url(s.photo_path),
                             "class_name": s.school_class.name if s.school_class else None})
    return {"id": u.id, "name": u.name, "email": u.email, "role": u.role, "phone": u.phone,
            "student_id": u.student_id, "children": children, "app_name": APP_NAME}


@router.post("/login")
def login(body: LoginIn, db: Session = Depends(get_db)):
    key = body.login.strip()
    u = db.scalar(select(User).where(or_(User.email == key.lower(), User.email == key, User.phone == key)))
    if not u:
        # students can sign in with their register number
        st = db.scalar(select(Student).where(Student.reg_no == key.upper()))
        if st:
            u = db.scalar(select(User).where(User.student_id == st.id, User.role == "student"))
    if not u or not u.active or not verify_password(body.password, u.password_hash):
        raise HTTPException(401, "Wrong login or password")
    audit(db, u.id, "login", u.role)
    db.commit()
    return {"token": make_token(u), "user": me_out(db, u)}


@router.get("/me")
def me(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return me_out(db, user)


class PwIn(BaseModel):
    old: str
    new: str


@router.post("/password")
def change_password(body: PwIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if not verify_password(body.old, user.password_hash):
        raise HTTPException(400, "Current password is wrong")
    if len(body.new) < 6:
        raise HTTPException(400, "Use at least 6 characters")
    u = db.get(User, user.id)
    u.password_hash = hash_password(body.new)
    db.commit()
    return {"ok": True}
