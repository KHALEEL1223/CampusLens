"""FastAPI entry point.  Run:  uvicorn app.main:app --host 0.0.0.0 --port 8000"""
from __future__ import annotations

import asyncio
import logging
import mimetypes
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import Depends, FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse

from . import pipeline, runtime, scheduler
from .cameras import manager
from .config import APP_NAME, DATA_DIR, ENABLE_CAMERAS, FRONTEND_DIST, SEED_DEMO
from .db import Base, SessionLocal, engine
from .models import User
from .routers import admin, attendance, auth, campus, overview, students
from .security import current_user, user_from_token, visible_student_ids
from .seed import ensure_admin, seed_demo

# Windows can map .js to text/plain in the registry, which makes browsers refuse the app's scripts.
for _ext, _type in {".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".json": "application/json"}.items():
    mimetypes.add_type(_type, _ext)

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("campuslens")


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(engine)
    ensure_admin()
    if SEED_DEMO and seed_demo():
        log.info("Seeded demo school data")
    runtime.load_settings()
    runtime.reload_gallery()
    runtime.hub.loop = asyncio.get_running_loop()
    manager.emit = pipeline.emit
    pipeline.start()
    scheduler.start()
    if ENABLE_CAMERAS:
        if not runtime.models_ready():
            log.warning("Face models missing - run: python scripts/download_models.py")
        campus.sync_cameras()
    log.info("%s ready", APP_NAME)
    yield
    manager.stop_all()


app = FastAPI(title=f"{APP_NAME} API", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
for r in (auth.router, students.router, campus.router, attendance.router, overview.router, admin.router):
    app.include_router(r)


@app.get("/api/health")
def health():
    return {"ok": True, "app": APP_NAME, "models": runtime.models_ready(), "gallery": len(runtime.gallery)}


@app.get("/api/media/{path:path}")
def media(path: str, user: User = Depends(current_user)):
    p = (DATA_DIR / path).resolve() if path.startswith("uploads/") else (DATA_DIR / "snapshots" / path).resolve()
    if DATA_DIR.resolve() not in p.parents or not p.is_file():
        raise HTTPException(404, "Not found")
    return FileResponse(p, headers={"Cache-Control": "private, max-age=86400"})


@app.websocket("/api/ws")
async def ws(websocket: WebSocket, token: str):
    db = SessionLocal()
    try:
        user = user_from_token(db, token)
        visible = visible_student_ids(db, user)
    except HTTPException:
        await websocket.close(code=4401)
        return
    finally:
        db.close()
    await websocket.accept()
    runtime.hub.attach(websocket, user.id, user.role, visible)
    try:
        while True:
            await websocket.receive_text()      # pings from the client
    except WebSocketDisconnect:
        pass
    finally:
        runtime.hub.detach(websocket)


# ---------------------------------------------------------------- dashboards (built React app)
if FRONTEND_DIST.exists():
    @app.get("/{full:path}", include_in_schema=False)
    def spa(full: str):
        if full.startswith("api/"):
            return JSONResponse({"detail": "Not found"}, 404)
        f = (FRONTEND_DIST / full).resolve()
        if full and f.is_file() and FRONTEND_DIST.resolve() in f.parents:
            return FileResponse(f)
        return FileResponse(FRONTEND_DIST / "index.html")
else:
    @app.get("/", include_in_schema=False)
    def no_ui():
        return JSONResponse({"message": f"{APP_NAME} API is running. Build the dashboard: cd frontend && npm install && npm run build",
                             "docs": "/docs"})
