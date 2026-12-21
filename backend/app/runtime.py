"""Process-wide singletons: face engine, gallery, settings cache and the live WebSocket hub."""
from __future__ import annotations

import asyncio
import json
import logging
import threading
from datetime import datetime

from sqlalchemy import select

from .config import MODELS_DIR
from .db import session_scope
from .models import DEFAULT_SETTINGS, FaceEmbedding, Setting, Student
from .vision.gallery import Gallery

log = logging.getLogger("campuslens")

_engine = None
_antispoof = None
_engine_lock = threading.Lock()
gallery = Gallery()
student_names: dict[int, str] = {}


def models_ready() -> bool:
    return (MODELS_DIR / "det_10g.onnx").exists() and (MODELS_DIR / "w600k_r50.onnx").exists()


def engine():
    """Lazy-load the face models (about 2 s) the first time they're needed."""
    global _engine
    if _engine is None:
        with _engine_lock:
            if _engine is None:
                if not models_ready():
                    raise RuntimeError("Face models missing. Run: python scripts/download_models.py")
                from .vision.face import FaceEngine
                _engine = FaceEngine(str(MODELS_DIR))
    return _engine


def antispoof():
    global _antispoof
    if _antispoof is None:
        from .vision.antispoof import AntiSpoof
        _antispoof = AntiSpoof(str(MODELS_DIR))
    return _antispoof


def reload_gallery() -> int:
    with session_scope() as db:
        rows = db.execute(
            select(FaceEmbedding.student_id, FaceEmbedding.vector, FaceEmbedding.source)
            .join(Student, Student.id == FaceEmbedding.student_id).where(Student.active.is_(True))
        ).all()
        names = dict(db.execute(select(Student.id, Student.name)).all())
    gallery.load([(r[0], r[1], r[2]) for r in rows])
    student_names.clear()
    student_names.update(names)
    log.info("Gallery loaded: %d students, %d embeddings", len(gallery), len(rows))
    return len(gallery)


# ---------------------------------------------------------------- settings
_settings: dict[str, str] = {}


def load_settings():
    with session_scope() as db:
        rows = dict(db.execute(select(Setting.key, Setting.value)).all())
        for k, v in DEFAULT_SETTINGS.items():
            if k not in rows:
                db.add(Setting(key=k, value=v))
                rows[k] = v
    _settings.clear()
    _settings.update(rows)


def setting(key: str, cast=str):
    v = _settings.get(key, DEFAULT_SETTINGS.get(key, ""))
    if cast is bool:
        return v in ("1", "true", "True", "yes")
    try:
        return cast(v)
    except Exception:
        return cast(DEFAULT_SETTINGS.get(key, "0"))


def all_settings() -> dict[str, str]:
    return dict(_settings)


# ---------------------------------------------------------------- live hub
class Hub:
    """Fan-out of live events to connected dashboards (WebSocket)."""

    def __init__(self):
        self.loop: asyncio.AbstractEventLoop | None = None
        self.clients: dict = {}          # websocket -> (user_id, role, visible ids or None)

    def attach(self, ws, user_id: int, role: str, visible: set[int] | None):
        self.clients[ws] = (user_id, role, visible)

    def detach(self, ws):
        self.clients.pop(ws, None)

    def publish(self, event: dict):
        """Thread-safe: may be called from camera/pipeline threads."""
        if not self.loop or not self.clients:
            return
        event.setdefault("ts", datetime.now().isoformat(timespec="seconds"))
        self.loop.call_soon_threadsafe(asyncio.create_task, self._send(event))

    async def _send(self, event: dict):
        data = json.dumps(event, default=str)
        sid = event.get("student_id")
        audience = event.get("audience")
        for ws, (uid, role, visible) in list(self.clients.items()):
            if audience and role not in audience:
                if not (sid and visible is not None and sid in visible and role in ("parent", "student", "teacher")):
                    continue
            if sid is not None and visible is not None and sid not in visible:
                continue
            if sid is None and role in ("student", "parent") and event.get("type") != "camera":
                continue
            try:
                await ws.send_text(data)
            except Exception:
                self.detach(ws)


hub = Hub()
