"""Presentation-attack (photo / phone screen) detection with a MiniFASNet-style ONNX model.

Model: AntiSpoofing_bin_1.5_128.onnx from github.com/hairymax/Face-AntiSpoofing
(class 0 = real). Only reliable on faces >= ~80 px, so small CCTV faces skip it and
rely on the tracker's motion check instead.
"""
from __future__ import annotations

import os

import cv2
import numpy as np

from .face import _session


class AntiSpoof:
    def __init__(self, models_dir: str):
        path = os.path.join(models_dir, "AntiSpoofing_bin_1.5_128.onnx")
        self.session = _session(path) if os.path.exists(path) else None
        if self.session:
            self.input_name = self.session.get_inputs()[0].name

    @property
    def available(self) -> bool:
        return self.session is not None

    @staticmethod
    def _crop(img: np.ndarray, bbox, inc: float = 1.5) -> np.ndarray:
        h, w = img.shape[:2]
        x1, y1, x2, y2 = bbox
        bw, bh = x2 - x1, y2 - y1
        l = max(bw, bh) * inc
        xc, yc = x1 + bw / 2, y1 + bh / 2
        x, y = int(xc - l / 2), int(yc - l / 2)
        L = int(l)
        out = np.zeros((L, L, 3), np.uint8)
        sx1, sy1 = max(0, x), max(0, y)
        sx2, sy2 = min(w, x + L), min(h, y + L)
        if sx2 > sx1 and sy2 > sy1:
            out[sy1 - y:sy2 - y, sx1 - x:sx2 - x] = img[sy1:sy2, sx1:sx2]
        return out

    def real_score(self, img_bgr: np.ndarray, bbox) -> float | None:
        """Probability the face is live (0..1), or None if not applicable."""
        if not self.session:
            return None
        crop = cv2.cvtColor(self._crop(img_bgr, bbox), cv2.COLOR_BGR2RGB)
        crop = cv2.resize(crop, (128, 128))
        blob = crop.transpose(2, 0, 1)[None].astype(np.float32) / 255.0
        logits = self.session.run(None, {self.input_name: blob})[0][0]
        e = np.exp(logits - logits.max())
        return float((e / e.sum())[0])
