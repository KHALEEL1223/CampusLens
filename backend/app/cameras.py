"""CCTV camera workers.

Each camera gets two threads:
  reader    keeps only the newest frame (RTSP lag never builds up), reconnects with back-off
  analyser  every `scan_interval` seconds: detect -> embed -> track -> vote -> emit events

Sources: rtsp://user:pass@ip:554/stream, http://phone-ip:8080/video (IP Webcam app),
a webcam index such as 0, or a video file path (loops; handy for demos).
"""
from __future__ import annotations

import logging
import os
import threading
import time
from dataclasses import dataclass, field

import cv2
import numpy as np

from . import runtime
from .vision.tracker import Decider, Tracker

log = logging.getLogger("campuslens.cameras")
os.environ.setdefault("OPENCV_FFMPEG_CAPTURE_OPTIONS", "rtsp_transport;tcp|stimeout;5000000")


@dataclass
class CamConfig:
    id: int
    name: str
    source: str
    location_id: int
    location_label: str
    location_kind: str
    direction: str = "none"
    long_range: bool = True
    scan_interval: float = 1.0
    min_face_px: int = 12


@dataclass
class CamStatus:
    online: bool = False
    fps: float = 0.0
    width: int = 0
    height: int = 0
    last_frame: float = 0.0
    first_frame: float = 0.0
    analysed: int = 0
    faces_last: int = 0
    proc_ms: float = 0.0
    error: str = ""
    known_now: list = field(default_factory=list)


def _open(source: str) -> cv2.VideoCapture:
    src: object = int(source) if source.strip().isdigit() else source
    if isinstance(src, int) and os.name == "nt":
        cap = cv2.VideoCapture(src, cv2.CAP_DSHOW)
    else:
        cap = cv2.VideoCapture(src)
    cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
    return cap


class CameraWorker:
    def __init__(self, cfg: CamConfig, emit):
        self.cfg = cfg
        self.emit = emit
        self.status = CamStatus()
        self._frame: np.ndarray | None = None
        self._frame_lock = threading.Lock()
        self._jpeg: bytes | None = None
        self._stop = threading.Event()
        self.tracker = Tracker(max_missed=3)
        self._threads: list[threading.Thread] = []
        self._is_file = os.path.isfile(cfg.source)

    # ------------------------------------------------------------ lifecycle
    def start(self):
        for target in (self._reader, self._analyser):
            t = threading.Thread(target=target, daemon=True, name=f"cam{self.cfg.id}-{target.__name__}")
            t.start()
            self._threads.append(t)

    def stop(self):
        self._stop.set()

    # ------------------------------------------------------------ reader
    def _reader(self):
        backoff = 1.0
        while not self._stop.is_set():
            cap = _open(self.cfg.source)
            if not cap.isOpened():
                self.status.online = False
                self.status.error = "Can't connect to camera"
                time.sleep(backoff)
                backoff = min(backoff * 2, 30)
                continue
            backoff = 1.0
            self.status.error = ""
            file_fps = (cap.get(cv2.CAP_PROP_FPS) or 25) if self._is_file else None
            t_count, n = time.time(), 0
            while not self._stop.is_set():
                ok, frame = cap.read()
                if not ok:
                    if self._is_file:
                        cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
                        continue
                    self.status.error = "Stream dropped, reconnecting"
                    break
                now = time.time()
                with self._frame_lock:
                    self._frame = frame
                st = self.status
                if not st.online:
                    st.first_frame = now
                st.online, st.last_frame = True, now
                st.height, st.width = frame.shape[:2]
                n += 1
                if now - t_count >= 2:
                    st.fps = n / (now - t_count)
                    t_count, n = now, 0
                if self._jpeg is None or n % 3 == 0:
                    self._jpeg = self._annotate(frame)
                if file_fps:
                    time.sleep(1.0 / file_fps)
            cap.release()
            self.status.online = False

    def latest(self) -> np.ndarray | None:
        with self._frame_lock:
            return None if self._frame is None else self._frame.copy()

    # ------------------------------------------------------------ analyser
    def _analyser(self):
        while not self._stop.is_set():
            t0 = time.time()
            frame = self.latest()
            if frame is None or not runtime.models_ready():
                time.sleep(0.5)
                continue
            try:
                self._process(frame)
            except Exception as e:                   # keep the worker alive
                log.exception("camera %s: %s", self.cfg.id, e)
                self.status.error = f"Analysis error: {e}"
            dt = time.time() - t0
            self.status.proc_ms = dt * 1000
            time.sleep(max(0.05, self.cfg.scan_interval - dt))

    def _process(self, frame: np.ndarray):
        eng = runtime.engine()
        faces = eng.analyze(frame, long_range=self.cfg.long_range, min_size=self.cfg.min_face_px)
        self.status.analysed += 1
        self.status.faces_last = len(faces)
        decider = Decider(runtime.setting("match_threshold", float), runtime.setting("small_face_threshold", float))
        use_spoof = runtime.setting("antispoof", bool) and runtime.antispoof().available
        now = time.time()
        known = []
        for track, face in self.tracker.update(faces):
            top = runtime.gallery.search(face.embedding, k=5) if len(runtime.gallery) else []
            crop = self._crop(frame, face.bbox)
            track.add(face, dict(top), crop)
            if use_spoof and face.size >= 80:
                rs = runtime.antispoof().real_score(frame, face.bbox)
                if rs is not None:
                    track.spoof_votes.append(rs)
                    track.spoof_votes = track.spoof_votes[-8:]
            sid, conf, state = decider.decide(track)
            spoofed = len(track.spoof_votes) >= 3 and float(np.mean(track.spoof_votes)) < 0.35
            if sid is not None:
                track.identity, track.confidence = sid, conf
                known.append({"student_id": sid, "name": runtime.student_names.get(sid, f"#{sid}"),
                              "confidence": round(conf, 2), "face_px": round(track.best_px)})
                if spoofed:
                    if now - track.reported_at > 60:
                        track.reported_at = now
                        self.emit({"type": "spoof", "camera": self.cfg, "student_id": sid, "crop": track.best_crop})
                    continue
                if now - track.reported_at > 30:     # re-report every 30 s while the person stays
                    track.reported_at = now
                    self.emit({"type": "match", "camera": self.cfg, "student_id": sid, "confidence": conf,
                               "face_px": track.best_px, "frames": track.hits, "crop": track.best_crop,
                               "embedding": track.mean_embedding, "quality": track.best_quality})
            elif state == "unknown" and not track.unknown_reported and track.best_px >= 40:
                track.unknown_reported = True
                self.emit({"type": "unknown", "camera": self.cfg, "crop": track.best_crop,
                           "face_px": track.best_px, "best": conf})
        self.status.known_now = known

    @staticmethod
    def _crop(frame, bbox, pad=0.35) -> np.ndarray:
        x1, y1, x2, y2 = bbox
        w, h = x2 - x1, y2 - y1
        x1, y1 = int(max(0, x1 - w * pad)), int(max(0, y1 - h * pad))
        x2, y2 = int(min(frame.shape[1], x2 + w * pad)), int(min(frame.shape[0], y2 + h * pad))
        c = frame[y1:y2, x1:x2]
        if c.size and c.shape[0] < 160:
            f = 160 / c.shape[0]
            c = cv2.resize(c, None, fx=f, fy=f, interpolation=cv2.INTER_CUBIC)
        return c

    # ------------------------------------------------------------ live view
    def _annotate(self, frame: np.ndarray) -> bytes:
        img = frame
        if img.shape[1] > 1280:
            s = 1280 / img.shape[1]
            img = cv2.resize(img, None, fx=s, fy=s)
        else:
            s = 1.0
        img = img.copy()
        for t in self.tracker.tracks:
            if self.tracker.frame - t.last_frame > 1:
                continue
            x1, y1, x2, y2 = (t.bbox * s).astype(int)
            known = t.identity is not None
            color = (122, 201, 45) if known else (61, 106, 255)
            cv2.rectangle(img, (x1, y1), (x2, y2), color, 2, cv2.LINE_AA)
            label = (f"{runtime.student_names.get(t.identity, t.identity)} {int(t.confidence * 100)}%"
                     if known else ("Unknown" if t.unknown_reported else "Identifying..."))
            (tw, th), _ = cv2.getTextSize(label, cv2.FONT_HERSHEY_SIMPLEX, 0.5, 1)
            cv2.rectangle(img, (x1, max(0, y1 - th - 8)), (x1 + tw + 8, y1), color, -1)
            cv2.putText(img, label, (x1 + 4, y1 - 5), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (20, 20, 20), 1, cv2.LINE_AA)
        bar = f"{self.cfg.name}  |  {self.cfg.location_label}  |  {time.strftime('%H:%M:%S')}"
        cv2.rectangle(img, (0, 0), (img.shape[1], 26), (15, 15, 15), -1)
        cv2.putText(img, bar, (8, 18), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (235, 235, 235), 1, cv2.LINE_AA)
        ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 75])
        return buf.tobytes() if ok else b""

    def jpeg(self) -> bytes | None:
        return self._jpeg


class CameraManager:
    def __init__(self):
        self.workers: dict[int, CameraWorker] = {}
        self.emit = lambda e: None
        self._lock = threading.Lock()

    def sync(self, configs: list[CamConfig]):
        """Start/stop/restart workers to match the database."""
        with self._lock:
            want = {c.id: c for c in configs}
            for cid in list(self.workers):
                if cid not in want or self.workers[cid].cfg != want[cid]:
                    self.workers.pop(cid).stop()
            for cid, cfg in want.items():
                if cid not in self.workers:
                    w = CameraWorker(cfg, self.emit)
                    self.workers[cid] = w
                    w.start()
                    log.info("camera %s started: %s", cid, cfg.name)

    def stop_all(self):
        with self._lock:
            for w in self.workers.values():
                w.stop()
            self.workers.clear()

    def status(self, cid: int) -> CamStatus | None:
        w = self.workers.get(cid)
        return w.status if w else None


manager = CameraManager()


def probe(source: str, timeout: float = 8.0) -> tuple[bool, bytes | None, str]:
    """Try to grab one frame from a source (used by 'Test connection')."""
    result: dict = {}

    def run():
        cap = _open(source)
        ok, frame = cap.read() if cap.isOpened() else (False, None)
        cap.release()
        result["frame"] = frame if ok else None

    t = threading.Thread(target=run, daemon=True)
    t.start()
    t.join(timeout)
    frame = result.get("frame")
    if frame is None:
        return False, None, "No video from this source. Check the URL, user/password and that the PC is on the camera network."
    ok, buf = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 80])
    return True, buf.tobytes(), f"Connected · {frame.shape[1]}x{frame.shape[0]}"
