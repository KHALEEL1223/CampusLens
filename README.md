# CampusLens

Smart campus attendance with face recognition. Register students straight from their ID cards, connect the school's CCTV cameras (each tagged with a place like "1st floor · Class 101"), and CampusLens marks attendance and keeps a location history for every student. It runs fully offline on a school PC: no cloud, no API keys.

## Features

**Recognition**
- SCRFD face detector + ArcFace (InsightFace) embeddings, running offline with ONNX Runtime
- Long-range mode: the frame is scanned in upscaled tiles, so faces down to about 12-25 px are found in 1080p/4MP footage
- Small or blurry faces are super-sampled and sharpened, then confirmed over several frames (tracking + voting) before a match is accepted
- Self-learning: confident camera sightings are added to the student's face gallery, so recognition improves over time
- Anti-spoofing (photo/screen attack detection) on close-up faces
- Unknown-face alerts with snapshots

**Registration**
- Scan an ID card: OCR (RapidOCR, offline) reads name, register number, DOB, age, blood group, phone, guardian, department and validity, and the card photo becomes the first face sample
- Bulk scan many ID cards at once, or add faces from webcam, uploads or a camera snapshot
- Duplicate-face and duplicate-register-number checks
- Consent flag and automatic deletion after a retention period

**Cameras and locations**
- IP / RTSP / HTTP / USB webcam / video file sources, each tied to a location
- Entry and exit cameras (to know who is on campus), restricted areas
- Live wall with annotated streams and a live campus map that shows who is where

**Attendance**
- Day attendance plus timetable-based period attendance (present / late / absent, by room camera)
- Teachers can correct marks (with undo); manual marks are never overwritten
- Absent marking only happens if that room's camera was actually working

**Dashboards**
- Admin: overview, analytics, cameras, students, users, settings, audit log
- Teacher: today's classes, live roster, register, class reports
- Student: attendance %, classes you can miss, streak, timeline of the day, visit history
- Parent: the same for each linked child, plus alerts
- Alerts: absence, low attendance, left campus, restricted area, unknown face, spoof attempt, camera offline (optional e-mail)
- CSV and PDF reports, command palette (Ctrl+K), keyboard shortcuts, dark mode, mobile layout

## Tech stack

| Part | Tech |
|---|---|
| Backend | Python, FastAPI, SQLAlchemy, WebSockets, MJPEG streaming |
| Vision | OpenCV, ONNX Runtime, InsightFace SCRFD + ArcFace, MiniFASNet anti-spoof, RapidOCR |
| Database | SQLite (default) or MySQL 8 |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS v4, Motion |

## Run it on Windows

Needs **Python 3.10-3.12** (from python.org, tick "Add to PATH"). Node.js is only needed if `frontend/dist` is missing (for example after downloading from GitHub): then run `cd frontend; npm install; npm run build` once.

```powershell
cd C:\path\to\campuslens
powershell -ExecutionPolicy Bypass -File .\setup.ps1     # one time: installs packages + downloads models (~190 MB)
powershell -ExecutionPolicy Bypass -File .\start.ps1     # every time
```

Then open http://localhost:8000. Other devices on the same Wi-Fi can open `http://<this-PC's-IP>:8000`.

Manual steps (same thing):

```powershell
cd C:\path\to\campuslens
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r backend\requirements.txt
cd backend
python scripts\download_models.py
copy env.example .env
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

### Logins

| Role | Login | Password |
|---|---|---|
| Admin | admin@school.local | admin123 |
| Teacher (demo) | teacher@demo.local | teacher123 |
| Student (demo) | student@demo.local | student123 |
| Parent (demo) | parent@demo.local | parent123 |

New students get a login automatically: register number as both login and password. Parents log in with the guardian phone number as both. Change passwords after the first login. Demo data can be removed from **Settings → Clear demo data**.

### Use MySQL instead of SQLite

```sql
CREATE DATABASE campuslens CHARACTER SET utf8mb4;
```

Then in `backend\.env`: `DATABASE_URL=mysql+pymysql://root:yourpassword@localhost:3306/campuslens`. Tables are created on first start.

### Adding cameras

Go to **Cameras → Add camera**, pick its location and paste the source:

- RTSP (most CCTV/NVRs): `rtsp://admin:password@192.168.1.64:554/Streams/Channels/101` (Hikvision) or `rtsp://admin:password@192.168.1.108:554/cam/realmonitor?channel=1&subtype=0` (Dahua/CP Plus)
- Phone as camera ("IP Webcam" app): `http://192.168.1.20:8080/video`
- USB webcam: `0`
- Video file (for testing): `C:\videos\corridor.mp4`

Use the camera's main stream (full resolution) and turn on **Long range** for corridors and classrooms.

## Accuracy and limits

- Works best with 1080p or 4MP cameras; faces should be at least about 20 px tall (around 12 px works but needs more frames). Very blurry, masked or back-facing faces cannot be recognised by any system.
- Enrol 3-5 photos per student (ID card + webcam) for best results; the self-learning gallery adds camera views over time.
- On a normal 4-core CPU, long-range mode analyses one 1080p frame in about 3-5 seconds per camera. For many cameras use a GPU: `pip install onnxruntime-directml` (Windows, any GPU) or `onnxruntime-gpu` (NVIDIA).
- ID card OCR works with common label layouts ("Name:", "Reg No", "DOB"...). Fields are always editable before saving.
- The InsightFace models are licensed for non-commercial research use. Get a commercial licence before selling this.
- Face data is personal data: get consent, and keep the retention setting short.

## Live demo on Vercel

The `frontend` folder also builds a demo version that runs in the browser with a simulated school and camera feed (no server needed). On Vercel: **Import project → Root Directory: `frontend`**. `vercel.json` already sets the build command (`npm run build:demo`).

## Uploading to GitHub (web upload)

Do not upload `node_modules`, `backend/models`, `backend/data`, `.venv` or `frontend/dist`. The web uploader skips files starting with a dot, so create `.gitignore` by hand with **Add file → Create new file** (copy their contents from this folder). Upload in batches of fewer than 100 files.

## Project structure

```
backend/
  app/            FastAPI app (routers, models, camera workers, pipeline, scheduler)
  app/vision/     face detection/recognition, tracker, anti-spoof, ID card OCR
  scripts/        model downloader
  tests/          pytest tests (python -m pytest -q)
frontend/
  src/pages/      dashboards and screens
  src/demo/       in-browser mock API for the Vercel demo
```
