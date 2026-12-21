"""Offline face detection (SCRFD) + recognition (ArcFace) with long-range helpers.

Models come from InsightFace's buffalo_l pack (run scripts/download_models.py):
  - det_10g.onnx    SCRFD-10G detector with 5 landmarks
  - w600k_r50.onnx  ArcFace ResNet-50 trained on WebFace600K (512-d embeddings)

Long-range ("far / unclear face") strategy:
  1. Tiled detection at native resolution so 20-40 px faces are not lost by down-scaling.
  2. Small faces are super-sampled (Lanczos) and sharpened before alignment.
  3. Flip test-time augmentation for every embedding.
  4. A quality score (size, sharpness, frontal-ness) is attached so the tracker can
     weight evidence across many frames instead of trusting a single blurry frame.
"""
from __future__ import annotations

import os
from dataclasses import dataclass, field

import cv2
import numpy as np
import onnxruntime as ort

ARCFACE_DST = np.array(
    [[38.2946, 51.6963], [73.5318, 51.5014], [56.0252, 71.7366],
     [41.5493, 92.3655], [70.7299, 92.2041]], dtype=np.float32)


def _session(path: str) -> ort.InferenceSession:
    opts = ort.SessionOptions()
    opts.log_severity_level = 3
    opts.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
    opts.intra_op_num_threads = max(1, (os.cpu_count() or 2) // 2)
    providers = [p for p in ("CUDAExecutionProvider", "DmlExecutionProvider", "CPUExecutionProvider")
                 if p in ort.get_available_providers()]
    return ort.InferenceSession(path, sess_options=opts, providers=providers)


@dataclass
class Face:
    bbox: np.ndarray            # x1, y1, x2, y2 (float)
    kps: np.ndarray             # 5x2 landmarks
    det_score: float
    embedding: np.ndarray | None = None
    quality: float = 0.0
    size: float = 0.0           # min(w, h) in pixels
    sharpness: float = 0.0
    frontal: float = 0.0
    extra: dict = field(default_factory=dict)

    @property
    def wh(self):
        return float(self.bbox[2] - self.bbox[0]), float(self.bbox[3] - self.bbox[1])


def _nms(dets: np.ndarray, thresh: float) -> list[int]:
    x1, y1, x2, y2, scores = dets[:, 0], dets[:, 1], dets[:, 2], dets[:, 3], dets[:, 4]
    areas = (x2 - x1 + 1) * (y2 - y1 + 1)
    order = scores.argsort()[::-1]
    keep = []
    while order.size > 0:
        i = order[0]
        keep.append(int(i))
        xx1 = np.maximum(x1[i], x1[order[1:]])
        yy1 = np.maximum(y1[i], y1[order[1:]])
        xx2 = np.minimum(x2[i], x2[order[1:]])
        yy2 = np.minimum(y2[i], y2[order[1:]])
        w = np.maximum(0.0, xx2 - xx1 + 1)
        h = np.maximum(0.0, yy2 - yy1 + 1)
        ovr = (w * h) / (areas[i] + areas[order[1:]] - w * h)
        order = order[np.where(ovr <= thresh)[0] + 1]
    return keep


class SCRFD:
    def __init__(self, path: str):
        self.session = _session(path)
        self.input_name = self.session.get_inputs()[0].name
        self.output_names = [o.name for o in self.session.get_outputs()]
        self.strides = [8, 16, 32]
        self.num_anchors = 2
        self.tile_upscale = float(os.getenv("TILE_UPSCALE", "1.25"))
        self._anchor_cache: dict = {}

    def _detect_raw(self, img: np.ndarray, input_size: tuple[int, int], thresh: float):
        """Letterbox `img` into input_size, run, return dets (N,5) and kps (N,5,2) in img coords."""
        h, w = img.shape[:2]
        iw, ih = input_size
        scale = min(iw / w, ih / h)
        nw, nh = int(round(w * scale)), int(round(h * scale))
        canvas = np.zeros((ih, iw, 3), dtype=np.uint8)
        canvas[:nh, :nw] = cv2.resize(img, (nw, nh), interpolation=cv2.INTER_LINEAR if scale < 1 else cv2.INTER_CUBIC)
        blob = cv2.dnn.blobFromImage(canvas, 1.0 / 128, (iw, ih), (127.5, 127.5, 127.5), swapRB=True)
        outs = self.session.run(self.output_names, {self.input_name: blob})
        scores_l, boxes_l, kps_l = [], [], []
        fmc = len(self.strides)
        for idx, stride in enumerate(self.strides):
            scores = outs[idx].reshape(-1)
            bbox_preds = outs[idx + fmc].reshape(-1, 4) * stride
            kps_preds = outs[idx + fmc * 2].reshape(-1, 10) * stride
            fh, fw = ih // stride, iw // stride
            key = (fh, fw, stride)
            if key not in self._anchor_cache:
                ac = np.stack(np.mgrid[:fh, :fw][::-1], axis=-1).astype(np.float32)
                ac = (ac * stride).reshape(-1, 2)
                ac = np.stack([ac] * self.num_anchors, axis=1).reshape(-1, 2)
                self._anchor_cache[key] = ac
            centers = self._anchor_cache[key]
            pos = np.where(scores >= thresh)[0]
            if pos.size == 0:
                continue
            c = centers[pos]
            bp = bbox_preds[pos]
            boxes = np.stack([c[:, 0] - bp[:, 0], c[:, 1] - bp[:, 1], c[:, 0] + bp[:, 2], c[:, 1] + bp[:, 3]], axis=-1)
            kp = kps_preds[pos].reshape(-1, 5, 2) + c[:, None, :]
            scores_l.append(scores[pos])
            boxes_l.append(boxes / scale)
            kps_l.append(kp / scale)
        if not scores_l:
            return np.zeros((0, 5), np.float32), np.zeros((0, 5, 2), np.float32)
        scores = np.concatenate(scores_l)
        boxes = np.concatenate(boxes_l)
        kps = np.concatenate(kps_l)
        dets = np.hstack([boxes, scores[:, None]]).astype(np.float32)
        return dets, kps

    def detect(self, img: np.ndarray, thresh: float = 0.5, long_range: bool = False,
               base_size: int = 640, tile: int = 640, overlap: float = 0.2) -> tuple[np.ndarray, np.ndarray]:
        dets_all, kps_all = [], []
        d, k = self._detect_raw(img, (base_size, base_size), thresh)
        dets_all.append(d); kps_all.append(k)
        h, w = img.shape[:2]
        if long_range and max(h, w) > base_size * 1.25:
            step = int(tile * (1 - overlap))
            ys = list(range(0, max(1, h - tile) + 1, step)) or [0]
            xs = list(range(0, max(1, w - tile) + 1, step)) or [0]
            if ys[-1] + tile < h: ys.append(h - tile)
            if xs[-1] + tile < w: xs.append(w - tile)
            for y0 in ys:
                for x0 in xs:
                    y0c, x0c = max(0, y0), max(0, x0)
                    crop = img[y0c:y0c + tile, x0c:x0c + tile]
                    # tiles are up-sampled: SCRFD is weakest under ~16px
                    td, tk = self._detect_raw(crop, (int(tile * self.tile_upscale) // 32 * 32,) * 2, thresh * 0.9)
                    if len(td):
                        td[:, [0, 2]] += x0c; td[:, [1, 3]] += y0c
                        tk[:, :, 0] += x0c; tk[:, :, 1] += y0c
                        dets_all.append(td); kps_all.append(tk)
        dets = np.concatenate(dets_all)
        kps = np.concatenate(kps_all)
        if len(dets) == 0:
            return dets, kps
        keep = _nms(dets, 0.4)
        return dets[keep], kps[keep]


def estimate_norm(lmk: np.ndarray, image_size: int = 112) -> np.ndarray:
    ratio = image_size / 112.0
    dst = ARCFACE_DST * ratio
    M, _ = cv2.estimateAffinePartial2D(lmk.astype(np.float32), dst, method=cv2.LMEDS)
    if M is None:
        M = cv2.getAffineTransform(lmk[:3].astype(np.float32), dst[:3])
    return M


def enhance_small(img: np.ndarray) -> np.ndarray:
    """Mild denoise + local contrast + unsharp mask, for low-res CCTV faces."""
    lab = cv2.cvtColor(img, cv2.COLOR_BGR2LAB)
    l, a, b = cv2.split(lab)
    l = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(4, 4)).apply(l)
    img = cv2.cvtColor(cv2.merge([l, a, b]), cv2.COLOR_LAB2BGR)
    blur = cv2.GaussianBlur(img, (0, 0), 1.2)
    return cv2.addWeighted(img, 1.6, blur, -0.6, 0)


def align(img: np.ndarray, kps: np.ndarray, bbox: np.ndarray, size: int = 112) -> np.ndarray:
    fw = float(min(bbox[2] - bbox[0], bbox[3] - bbox[1]))
    if fw < 72:
        # super-sample a padded crop first, then align from the up-scaled patch
        pad = fw * 0.8
        x1 = int(max(0, bbox[0] - pad)); y1 = int(max(0, bbox[1] - pad))
        x2 = int(min(img.shape[1], bbox[2] + pad)); y2 = int(min(img.shape[0], bbox[3] + pad))
        patch = img[y1:y2, x1:x2]
        if patch.size:
            f = max(2.0, 112.0 / max(fw, 1.0))
            patch = cv2.resize(patch, None, fx=f, fy=f, interpolation=cv2.INTER_LANCZOS4)
            patch = enhance_small(patch)
            lk = (kps - np.array([x1, y1], np.float32)) * f
            return cv2.warpAffine(patch, estimate_norm(lk, size), (size, size), borderValue=0)
    return cv2.warpAffine(img, estimate_norm(kps, size), (size, size), borderValue=0)


def frontal_score(kps: np.ndarray) -> float:
    """1.0 = frontal, ->0 = profile, from landmark symmetry."""
    le, re, nose, lm, rm = kps
    eye_mid = (le + re) / 2
    eye_d = np.linalg.norm(re - le) + 1e-6
    off = abs(nose[0] - eye_mid[0]) / eye_d
    mouth_off = abs(nose[0] - (lm[0] + rm[0]) / 2) / eye_d
    return float(np.clip(1.0 - (off + mouth_off), 0.0, 1.0))


class ArcFace:
    def __init__(self, path: str):
        self.session = _session(path)
        self.input_name = self.session.get_inputs()[0].name

    def embed(self, aligned: list[np.ndarray]) -> np.ndarray:
        if not aligned:
            return np.zeros((0, 512), np.float32)
        batch = aligned + [cv2.flip(a, 1) for a in aligned]
        blob = cv2.dnn.blobFromImages(batch, 1.0 / 127.5, (112, 112), (127.5, 127.5, 127.5), swapRB=True)
        out = self.session.run(None, {self.input_name: blob})[0]
        n = len(aligned)
        emb = out[:n] + out[n:]
        return emb / (np.linalg.norm(emb, axis=1, keepdims=True) + 1e-9)


class FaceEngine:
    """Detector + embedder + quality, shared by enrolment and camera workers."""

    def __init__(self, models_dir: str):
        self.detector = SCRFD(os.path.join(models_dir, "det_10g.onnx"))
        self.recognizer = ArcFace(os.path.join(models_dir, "w600k_r50.onnx"))

    def analyze(self, img: np.ndarray, long_range: bool = False, min_size: int = 14,
                det_thresh: float = 0.5, max_faces: int = 64) -> list[Face]:
        dets, kps = self.detector.detect(img, thresh=det_thresh, long_range=long_range)
        faces: list[Face] = []
        order = np.argsort(-dets[:, 4])[:max_faces] if len(dets) else []
        aligned = []
        for i in order:
            b = dets[i, :4]
            size = float(min(b[2] - b[0], b[3] - b[1]))
            if size < min_size:
                continue
            f = Face(bbox=b, kps=kps[i], det_score=float(dets[i, 4]), size=size)
            al = align(img, kps[i], b)
            gray = cv2.cvtColor(al, cv2.COLOR_BGR2GRAY)
            f.sharpness = float(cv2.Laplacian(gray, cv2.CV_64F).var())
            f.frontal = frontal_score(kps[i])
            size_q = float(np.clip((size - 12) / 88.0, 0.05, 1.0))
            sharp_q = float(np.clip(f.sharpness / 300.0, 0.15, 1.0))
            f.quality = float(size_q * (0.4 + 0.6 * f.frontal) * (0.5 + 0.5 * sharp_q) * min(1.0, f.det_score + 0.2))
            faces.append(f)
            aligned.append(al)
        if faces:
            embs = self.recognizer.embed(aligned)
            for f, e in zip(faces, embs):
                f.embedding = e.astype(np.float32)
        return faces

    def best_face(self, img: np.ndarray) -> Face | None:
        faces = self.analyze(img, long_range=False, min_size=20)
        if not faces:
            # ID card photos are often tiny; try again with tiling + up-sampling
            big = cv2.resize(img, None, fx=2, fy=2, interpolation=cv2.INTER_CUBIC) if max(img.shape[:2]) < 1200 else img
            faces = self.analyze(big, long_range=True, min_size=16, det_thresh=0.4)
            if faces and big is not img:
                for f in faces:
                    f.bbox = f.bbox / 2; f.kps = f.kps / 2; f.size /= 2
        if not faces:
            return None
        return max(faces, key=lambda f: f.size * f.det_score)
