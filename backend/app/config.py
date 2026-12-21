"""Settings, read from environment variables or backend/.env (see env.example)."""
from __future__ import annotations

import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent          # backend/
ROOT_DIR = BASE_DIR.parent                                 # project root


def _load_env_file() -> None:
    for name in (".env", "env"):
        p = BASE_DIR / name
        if p.exists():
            for line in p.read_text(encoding="utf-8").splitlines():
                line = line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))
            break


_load_env_file()

APP_NAME = os.getenv("APP_NAME", "CampusLens")
DATA_DIR = Path(os.getenv("DATA_DIR", BASE_DIR / "data"))
MODELS_DIR = Path(os.getenv("MODELS_DIR", BASE_DIR / "models"))
SNAPSHOT_DIR = DATA_DIR / "snapshots"
UPLOAD_DIR = DATA_DIR / "uploads"
for _d in (DATA_DIR, SNAPSHOT_DIR, UPLOAD_DIR):
    _d.mkdir(parents=True, exist_ok=True)

# mysql+pymysql://user:pass@localhost:3306/campuslens   (falls back to SQLite file if empty)
DATABASE_URL = os.getenv("DATABASE_URL") or f"sqlite:///{(DATA_DIR / 'campuslens.db').as_posix()}"

SECRET_KEY = os.getenv("SECRET_KEY", "change-me-in-env-file")
TOKEN_HOURS = int(os.getenv("TOKEN_HOURS", "12"))

# Start camera workers on boot (set to 0 to run dashboards only)
ENABLE_CAMERAS = os.getenv("ENABLE_CAMERAS", "1") == "1"
# Seed demo school data on first run
SEED_DEMO = os.getenv("SEED_DEMO", "1") == "1"

# Optional e-mail alerts
SMTP_HOST = os.getenv("SMTP_HOST", "")
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
SMTP_USER = os.getenv("SMTP_USER", "")
SMTP_PASS = os.getenv("SMTP_PASS", "")
SMTP_FROM = os.getenv("SMTP_FROM", SMTP_USER)

FRONTEND_DIST = ROOT_DIR / "frontend" / "dist"
