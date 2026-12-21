"""Multi-frame tracking + identity voting.

A face that is 15 px wide in one frame is unreliable. The same person tracked over
6-10 frames gives many weak, independent looks; we combine them weighted by quality
so recognition still works for far / blurry faces, while a single lucky frame can
never cause a wrong match.
"""
from __future__ import annotations

import itertools
import time
from dataclasses import dataclass, field

import numpy as np

_ids = itertools.count(1)


def iou(a, b) -> float:
    x1, y1 = max(a[0], b[0]), max(a[1], b[1])
    x2, y2 = min(a[2], b[2]), min(a[3], b[3])
    inter = max(0.0, x2 - x1) * max(0.0, y2 - y1)
    ua = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
    return inter / ua if ua > 0 else 0.0


@dataclass
class Track:
    bbox: np.ndarray
    id: int = field(default_factory=lambda: next(_ids))
    created: float = field(default_factory=time.time)
    last: float = field(default_factory=time.time)
    hits: int = 0
    last_frame: int = 0
    score_sum: dict = field(default_factory=dict)   # student_id -> weighted similarity sum
    weight_sum: float = 0.0
    emb_sum: np.ndarray | None = None
    best_quality: float = 0.0
    best_crop: np.ndarray | None = None
    best_px: float = 0.0
    identity: int | None = None
    confidence: float = 0.0
    reported_at: float = 0.0
    unknown_reported: bool = False
    spoof_votes: list = field(default_factory=list)
    centers: list = field(default_factory=list)

    def add(self, face, sims: dict[int, float], crop: np.ndarray | None):
        self.hits += 1
        self.last = time.time()
        self.bbox = face.bbox
        w = max(face.quality, 0.02)
        for sid, s in sims.items():
            self.score_sum[sid] = self.score_sum.get(sid, 0.0) + w * s
        # students missing from this frame's top list implicitly score 0 for it
        self.weight_sum += w
        e = face.embedding * w
        self.emb_sum = e if self.emb_sum is None else self.emb_sum + e
        self.best_px = max(self.best_px, face.size)
        if face.quality >= self.best_quality and crop is not None:
            self.best_quality = face.quality
            self.best_crop = crop
        cx, cy = (face.bbox[0] + face.bbox[2]) / 2, (face.bbox[1] + face.bbox[3]) / 2
        self.centers.append((cx, cy, face.size))
        self.centers = self.centers[-30:]

    def ranked(self) -> list[tuple[int, float]]:
        if self.weight_sum <= 0:
            return []
        return sorted(((sid, s / self.weight_sum) for sid, s in self.score_sum.items()), key=lambda x: -x[1])

    @property
    def mean_embedding(self) -> np.ndarray | None:
        if self.emb_sum is None:
            return None
        return self.emb_sum / (np.linalg.norm(self.emb_sum) + 1e-9)

    def motion(self) -> float:
        """Normalised head movement; a printed photo held still barely moves."""
        if len(self.centers) < 4:
            return 1.0
        c = np.array(self.centers)
        return float(np.std(c[:, 0]) + np.std(c[:, 1])) / max(np.mean(c[:, 2]), 1.0)


class Decider:
    """Turns accumulated track evidence into an identity decision."""

    def __init__(self, threshold: float = 0.40, small_threshold: float = 0.30, margin: float = 0.06):
        self.threshold = threshold
        self.small_threshold = small_threshold
        self.margin = margin

    def decide(self, t: Track) -> tuple[int | None, float, str]:
        r = t.ranked()
        if not r:
            return None, 0.0, "empty"
        best_id, best = r[0]
        second = r[1][1] if len(r) > 1 else 0.0
        gap = best - second
        if t.best_px >= 48:
            need_frames, thr = (1 if best >= self.threshold + 0.12 else 2), self.threshold
        elif t.best_px >= 28:
            need_frames, thr = 3, (self.threshold + self.small_threshold) / 2
        else:
            need_frames, thr = 5, self.small_threshold
        if t.hits < need_frames:
            return None, best, "collecting"
        if best >= thr and gap >= self.margin:
            # confidence: map similarity + margin + evidence to 0..1 for display
            conf = float(np.clip(0.5 + (best - thr) * 1.6 + gap * 1.2 + min(t.hits, 10) * 0.01, 0.5, 0.99))
            return best_id, conf, "match"
        if best < thr - 0.12 and t.hits >= need_frames + 2:
            return None, best, "unknown"
        return None, best, "uncertain"


class Tracker:
    def __init__(self, max_missed: int = 3, iou_thr: float = 0.25):
        self.tracks: list[Track] = []
        self.max_missed = max_missed      # analysed frames a track may go unseen (independent of CPU speed)
        self.iou_thr = iou_thr
        self.frame = 0

    def update(self, faces) -> list[tuple[Track, object]]:
        """Associate faces to tracks (greedy IoU, then centre distance for small fast faces)."""
        self.frame += 1
        self.tracks = [t for t in self.tracks if self.frame - t.last_frame <= self.max_missed]
        pairs, used_t, used_f = [], set(), set()
        cand = []
        for fi, f in enumerate(faces):
            for ti, t in enumerate(self.tracks):
                ov = iou(f.bbox, t.bbox)
                if ov < self.iou_thr:
                    fw = f.bbox[2] - f.bbox[0]
                    d = np.hypot((f.bbox[0] + f.bbox[2] - t.bbox[0] - t.bbox[2]) / 2,
                                 (f.bbox[1] + f.bbox[3] - t.bbox[1] - t.bbox[3]) / 2)
                    ov = 0.2 * max(0.0, 1 - d / (2.5 * fw)) if d < 2.5 * fw else 0.0
                if ov > 0:
                    cand.append((ov, ti, fi))
        for ov, ti, fi in sorted(cand, reverse=True):
            if ti in used_t or fi in used_f:
                continue
            used_t.add(ti); used_f.add(fi)
            pairs.append((self.tracks[ti], faces[fi]))
        for fi, f in enumerate(faces):
            if fi not in used_f:
                t = Track(bbox=f.bbox)
                self.tracks.append(t)
                pairs.append((t, f))
        for t, _ in pairs:
            t.last_frame = self.frame
        return pairs
