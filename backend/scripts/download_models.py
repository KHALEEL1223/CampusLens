"""Download the offline face models (one time, about 290 MB download, 190 MB kept).

  - SCRFD-10G face detector + ArcFace R50 recogniser from InsightFace's buffalo_l pack
  - MiniFASNet-style anti-spoofing model from github.com/hairymax/Face-AntiSpoofing

Run from the backend folder:  python scripts/download_models.py
"""
import io
import sys
import urllib.request
import zipfile
from pathlib import Path

MODELS = Path(__file__).resolve().parent.parent / "models"
BUFFALO = "https://github.com/deepinsight/insightface/releases/download/v0.7/buffalo_l.zip"
ANTISPOOF = "https://raw.githubusercontent.com/hairymax/Face-AntiSpoofing/main/saved_models/AntiSpoofing_bin_1.5_128.onnx"
NEED = ["det_10g.onnx", "w600k_r50.onnx"]


def fetch(url: str) -> bytes:
    print(f"Downloading {url}")
    with urllib.request.urlopen(url) as r:
        total = int(r.headers.get("Content-Length", 0))
        buf, done = io.BytesIO(), 0
        while chunk := r.read(1 << 20):
            buf.write(chunk)
            done += len(chunk)
            if total:
                sys.stdout.write(f"\r  {done / 1e6:6.1f} / {total / 1e6:.1f} MB")
                sys.stdout.flush()
        print()
        return buf.getvalue()


def main():
    MODELS.mkdir(exist_ok=True)
    if not all((MODELS / n).exists() for n in NEED):
        with zipfile.ZipFile(io.BytesIO(fetch(BUFFALO))) as z:
            for name in z.namelist():
                base = name.split("/")[-1]
                if base in NEED:
                    (MODELS / base).write_bytes(z.read(name))
                    print(f"  saved {base}")
    else:
        print("Face models already present")
    spoof = MODELS / "AntiSpoofing_bin_1.5_128.onnx"
    if not spoof.exists():
        spoof.write_bytes(fetch(ANTISPOOF))
        print(f"  saved {spoof.name}")
    print("All models ready in", MODELS)


if __name__ == "__main__":
    main()
