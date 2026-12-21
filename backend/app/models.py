"""Database tables. Works on MySQL 8 and SQLite."""
from __future__ import annotations

from datetime import date, datetime, time

from sqlalchemy import (Boolean, Date, DateTime, Float, ForeignKey, Index, Integer, LargeBinary,
                        String, Text, Time, UniqueConstraint)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


def now() -> datetime:
    return datetime.now()


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    email: Mapped[str] = mapped_column(String(120), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(200))
    name: Mapped[str] = mapped_column(String(120))
    role: Mapped[str] = mapped_column(String(16), index=True)  # admin | teacher | student | parent
    phone: Mapped[str | None] = mapped_column(String(30), nullable=True)
    student_id: Mapped[int | None] = mapped_column(ForeignKey("students.id", ondelete="SET NULL"), nullable=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)


class ParentLink(Base):
    __tablename__ = "parent_links"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    parent_user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("students.id", ondelete="CASCADE"), index=True)
    relation: Mapped[str] = mapped_column(String(30), default="Parent")
    __table_args__ = (UniqueConstraint("parent_user_id", "student_id"),)


class Location(Base):
    __tablename__ = "locations"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(80))                 # "Class 101"
    floor: Mapped[str] = mapped_column(String(40), default="Ground floor")
    building: Mapped[str] = mapped_column(String(80), default="Main block")
    kind: Mapped[str] = mapped_column(String(20), default="classroom")  # classroom|lab|corridor|gate|library|canteen|office|restricted|ground
    capacity: Mapped[int] = mapped_column(Integer, default=60)
    # rectangle on the campus map, in a 0-1000 x 0-600 coordinate space
    map_x: Mapped[float] = mapped_column(Float, default=0)
    map_y: Mapped[float] = mapped_column(Float, default=0)
    map_w: Mapped[float] = mapped_column(Float, default=100)
    map_h: Mapped[float] = mapped_column(Float, default=80)

    @property
    def label(self) -> str:
        return f"{self.floor} · {self.name}"


class Camera(Base):
    __tablename__ = "cameras"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(80))
    source: Mapped[str] = mapped_column(String(500))     # rtsp://..., http://.../video, 0 (webcam), or a video file path
    location_id: Mapped[int] = mapped_column(ForeignKey("locations.id", ondelete="RESTRICT"))
    direction: Mapped[str] = mapped_column(String(8), default="none")   # in | out | none (for gate cameras)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    long_range: Mapped[bool] = mapped_column(Boolean, default=True)     # tiled detection for far faces
    scan_interval: Mapped[float] = mapped_column(Float, default=1.0)    # seconds between analysed frames
    min_face_px: Mapped[int] = mapped_column(Integer, default=12)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)
    location: Mapped[Location] = relationship(lazy="joined")


class SchoolClass(Base):
    __tablename__ = "classes"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(80), unique=True)          # "B.Tech AI&DS - 1A"
    home_location_id: Mapped[int | None] = mapped_column(ForeignKey("locations.id", ondelete="SET NULL"), nullable=True)
    teacher_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)


class Student(Base):
    __tablename__ = "students"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    reg_no: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(120), index=True)
    dob: Mapped[date | None] = mapped_column(Date, nullable=True)
    age: Mapped[int | None] = mapped_column(Integer, nullable=True)
    gender: Mapped[str | None] = mapped_column(String(12), nullable=True)
    class_id: Mapped[int | None] = mapped_column(ForeignKey("classes.id", ondelete="SET NULL"), nullable=True, index=True)
    department: Mapped[str | None] = mapped_column(String(80), nullable=True)
    blood_group: Mapped[str | None] = mapped_column(String(6), nullable=True)
    phone: Mapped[str | None] = mapped_column(String(30), nullable=True)
    guardian_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    guardian_phone: Mapped[str | None] = mapped_column(String(30), nullable=True)
    address: Mapped[str | None] = mapped_column(Text, nullable=True)
    valid_till: Mapped[str | None] = mapped_column(String(30), nullable=True)
    photo_path: Mapped[str | None] = mapped_column(String(300), nullable=True)
    id_card_path: Mapped[str | None] = mapped_column(String(300), nullable=True)
    consent: Mapped[bool] = mapped_column(Boolean, default=True)        # location tracking consent
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)
    school_class: Mapped[SchoolClass | None] = relationship(lazy="joined")


class FaceEmbedding(Base):
    __tablename__ = "face_embeddings"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("students.id", ondelete="CASCADE"), index=True)
    vector: Mapped[bytes] = mapped_column(LargeBinary)                  # 512 x float32
    source: Mapped[str] = mapped_column(String(16))                     # id_card | photo | webcam | camera (self-learned)
    quality: Mapped[float] = mapped_column(Float, default=0)
    face_px: Mapped[float] = mapped_column(Float, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)


class Sighting(Base):
    """Every confirmed recognition from a camera (raw location trail)."""
    __tablename__ = "sightings"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    student_id: Mapped[int | None] = mapped_column(ForeignKey("students.id", ondelete="CASCADE"), nullable=True)
    camera_id: Mapped[int] = mapped_column(ForeignKey("cameras.id", ondelete="CASCADE"))
    location_id: Mapped[int] = mapped_column(ForeignKey("locations.id", ondelete="CASCADE"))
    ts: Mapped[datetime] = mapped_column(DateTime, default=now, index=True)
    confidence: Mapped[float] = mapped_column(Float)
    face_px: Mapped[float] = mapped_column(Float, default=0)
    frames: Mapped[int] = mapped_column(Integer, default=1)
    snapshot: Mapped[str | None] = mapped_column(String(300), nullable=True)
    __table_args__ = (Index("ix_sight_student_ts", "student_id", "ts"),)


class Visit(Base):
    """Sightings merged into stays: 'was in Class 101 from 09:02 to 09:51'."""
    __tablename__ = "visits"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("students.id", ondelete="CASCADE"))
    location_id: Mapped[int] = mapped_column(ForeignKey("locations.id", ondelete="CASCADE"))
    camera_id: Mapped[int | None] = mapped_column(ForeignKey("cameras.id", ondelete="SET NULL"), nullable=True)
    first_seen: Mapped[datetime] = mapped_column(DateTime, index=True)
    last_seen: Mapped[datetime] = mapped_column(DateTime)
    sightings: Mapped[int] = mapped_column(Integer, default=1)
    best_conf: Mapped[float] = mapped_column(Float, default=0)
    snapshot: Mapped[str | None] = mapped_column(String(300), nullable=True)
    __table_args__ = (Index("ix_visit_student_first", "student_id", "first_seen"),)


class Period(Base):
    """Timetable slot for a class."""
    __tablename__ = "periods"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    class_id: Mapped[int] = mapped_column(ForeignKey("classes.id", ondelete="CASCADE"), index=True)
    weekday: Mapped[int] = mapped_column(Integer)        # 0 = Monday
    start: Mapped[time] = mapped_column(Time)
    end: Mapped[time] = mapped_column(Time)
    subject: Mapped[str] = mapped_column(String(80))
    location_id: Mapped[int | None] = mapped_column(ForeignKey("locations.id", ondelete="SET NULL"), nullable=True)
    teacher_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)


class Attendance(Base):
    __tablename__ = "attendance"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("students.id", ondelete="CASCADE"), index=True)
    day: Mapped[date] = mapped_column(Date, index=True)
    period_id: Mapped[int | None] = mapped_column(ForeignKey("periods.id", ondelete="CASCADE"), nullable=True)
    status: Mapped[str] = mapped_column(String(10))      # present | late | absent | excused
    first_seen: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    source: Mapped[str] = mapped_column(String(10), default="auto")   # auto | manual
    marked_by: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    note: Mapped[str | None] = mapped_column(String(200), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=now, onupdate=now)
    __table_args__ = (UniqueConstraint("student_id", "day", "period_id", name="uq_att"),)


class Alert(Base):
    __tablename__ = "alerts"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    kind: Mapped[str] = mapped_column(String(24), index=True)   # unknown_face|restricted|left_campus|absent|late|spoof|low_attendance|camera_offline
    severity: Mapped[str] = mapped_column(String(8), default="info")   # info | warn | critical
    title: Mapped[str] = mapped_column(String(160))
    message: Mapped[str] = mapped_column(Text, default="")
    student_id: Mapped[int | None] = mapped_column(ForeignKey("students.id", ondelete="CASCADE"), nullable=True, index=True)
    camera_id: Mapped[int | None] = mapped_column(ForeignKey("cameras.id", ondelete="SET NULL"), nullable=True)
    location_id: Mapped[int | None] = mapped_column(ForeignKey("locations.id", ondelete="SET NULL"), nullable=True)
    snapshot: Mapped[str | None] = mapped_column(String(300), nullable=True)
    audience: Mapped[str] = mapped_column(String(60), default="admin")  # comma list of roles
    resolved: Mapped[bool] = mapped_column(Boolean, default=False)
    ts: Mapped[datetime] = mapped_column(DateTime, default=now, index=True)


class AlertRead(Base):
    __tablename__ = "alert_reads"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    alert_id: Mapped[int] = mapped_column(ForeignKey("alerts.id", ondelete="CASCADE"))
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    __table_args__ = (UniqueConstraint("alert_id", "user_id"),)


class Setting(Base):
    __tablename__ = "settings"
    key: Mapped[str] = mapped_column(String(60), primary_key=True)
    value: Mapped[str] = mapped_column(String(500))


class AuditLog(Base):
    __tablename__ = "audit_log"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    action: Mapped[str] = mapped_column(String(80))
    detail: Mapped[str] = mapped_column(Text, default="")
    ts: Mapped[datetime] = mapped_column(DateTime, default=now, index=True)


DEFAULT_SETTINGS = {
    "school_name": "Demo Institute of Technology",
    "match_threshold": "0.40",          # cosine similarity for a clear face
    "small_face_threshold": "0.30",     # used with multi-frame voting for far faces
    "late_grace_min": "10",
    "early_window_min": "10",
    "retention_days": "90",
    "self_learning": "1",               # add confident CCTV embeddings to the gallery
    "antispoof": "1",
    "campus_open": "08:00",
    "campus_close": "17:00",
    "low_attendance_pct": "75",
    "unknown_alerts": "1",
}
