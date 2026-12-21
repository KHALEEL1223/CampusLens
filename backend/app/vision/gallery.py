"""In-memory face gallery: every enrolled embedding, searchable with one matrix multiply."""
from __future__ import annotations

import threading

import numpy as np


class Gallery:
    def __init__(self):
        self._lock = threading.RLock()
        self.matrix = np.zeros((0, 512), np.float32)
        self.owner = np.zeros((0,), np.int64)       # student id per row
        self.source: list[str] = []
        self.student_ids = np.zeros((0,), np.int64)  # unique, sorted
        self.version = 0

    def load(self, rows: list[tuple[int, bytes, str]]):
        with self._lock:
            if rows:
                self.matrix = np.stack([np.frombuffer(v, dtype=np.float32) for _, v, _ in rows]).copy()
                self.matrix /= np.linalg.norm(self.matrix, axis=1, keepdims=True) + 1e-9
                self.owner = np.array([sid for sid, _, _ in rows], np.int64)
                self.source = [s for _, _, s in rows]
            else:
                self.matrix = np.zeros((0, 512), np.float32)
                self.owner = np.zeros((0,), np.int64)
                self.source = []
            self.student_ids = np.unique(self.owner)
            self.version += 1

    def __len__(self):
        return len(self.student_ids)

    def scores(self, emb: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        """Per-student similarity: mean of the best two embeddings (robust to one bad sample)."""
        with self._lock:
            if len(self.owner) == 0:
                return np.zeros((0,), np.int64), np.zeros((0,), np.float32)
            sims = self.matrix @ emb
            ids = self.student_ids
            out = np.empty(len(ids), np.float32)
            for i, sid in enumerate(ids):
                s = np.sort(sims[self.owner == sid])[::-1]
                out[i] = s[0] if len(s) == 1 else 0.7 * s[0] + 0.3 * s[1]
            return ids.copy(), out

    def search(self, emb: np.ndarray, k: int = 3) -> list[tuple[int, float]]:
        ids, sc = self.scores(emb)
        if len(ids) == 0:
            return []
        order = np.argsort(-sc)[:k]
        return [(int(ids[i]), float(sc[i])) for i in order]
