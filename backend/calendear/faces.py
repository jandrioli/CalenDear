"""Detecting faces (not recognizing them): where in the photo are faces?

The user interface uses this for automatic cropping (faces stay in the crop), for placing the
calendar grid (it does not cover faces) and for the hint "face cut off". It runs the
YuNet detector (OpenCV Zoo, MIT license) on the preview image, entirely locally. Without OpenCV the feature is off and
everything else works as before.

Result per photo: list of rectangles in fractions of the photo as displayed (after EXIF rotation),
``{"x", "y", "w", "h", "score"}``, largest first.
"""

from __future__ import annotations

import importlib.util
import io
import os
import threading

from PIL import Image, ImageOps

from .i18n import _t

MODEL = os.path.join(os.path.dirname(os.path.abspath(__file__)), "models", "face_detection_yunet_2023mar.onnx")
VERSION = "yunet2023mar-1"              # part of the cache key: new version → recompute
SIZE = 1600                             # preview size searched on (also small faces in group photos)
SCORE = 0.8
MIN_FACE = 0.012                        # smaller than 1.2 % of the shorter side: background, not meant

_local = threading.local()


def available() -> bool:
    """Without loading OpenCV (that starts threads): only check whether it is installed."""
    return importlib.util.find_spec("cv2") is not None and os.path.exists(MODEL)


def _detector(size: tuple[int, int]):
    import cv2
    det = getattr(_local, "det", None)            # one detector per thread (not thread-safe)
    if det is None:
        det = _local.det = cv2.FaceDetectorYN.create(MODEL, "", size, SCORE, 0.3, 5000)
    det.setInputSize(size)
    return det


def _find(data: bytes):
    """Load the image (as displayed, at most SIZE) and search for faces: (BGR image, [(rectangle, raw row)]), largest first."""
    import numpy as np
    with Image.open(io.BytesIO(data)) as im:
        im = ImageOps.exif_transpose(im).convert("RGB")
    if max(im.size) > SIZE:
        im.thumbnail((SIZE, SIZE))
    w, h = im.size
    bgr = np.ascontiguousarray(np.asarray(im)[:, :, ::-1])
    _, found = _detector((w, h)).detect(bgr)
    out = []
    for f in [] if found is None else found:
        x, y, fw, fh, score = float(f[0]), float(f[1]), float(f[2]), float(f[3]), float(f[-1])
        x0, y0, x1, y1 = max(0.0, x), max(0.0, y), min(float(w), x + fw), min(float(h), y + fh)
        if x1 <= x0 or y1 <= y0 or min(x1 - x0, y1 - y0) < MIN_FACE * min(w, h):
            continue
        box = {"x": round(x0 / w, 4), "y": round(y0 / h, 4), "w": round((x1 - x0) / w, 4), "h": round((y1 - y0) / h, 4),
               "score": round(score, 3)}
        out.append((box, f, min(x1 - x0, y1 - y0)))
    out.sort(key=lambda r: r[0]["w"] * r[0]["h"], reverse=True)
    return bgr, out


def detect_rgb(rgb) -> list[dict]:
    """Faces in an RGB array (uint8, H×W×3), at most SIZE large; for detail editing."""
    import numpy as np
    if not available():
        return []
    h, w = rgb.shape[:2]
    bgr = np.ascontiguousarray(rgb[:, :, ::-1])
    _, found = _detector((w, h)).detect(bgr)
    out = []
    for f in [] if found is None else found:
        x, y, fw, fh, score = float(f[0]), float(f[1]), float(f[2]), float(f[3]), float(f[-1])
        x0, y0, x1, y1 = max(0.0, x), max(0.0, y), min(float(w), x + fw), min(float(h), y + fh)
        if x1 <= x0 or y1 <= y0 or min(x1 - x0, y1 - y0) < MIN_FACE * min(w, h) or score < SCORE:
            continue
        out.append({"x": x0 / w, "y": y0 / h, "w": (x1 - x0) / w, "h": (y1 - y0) / h, "score": score})
    return out


def detect(data: bytes) -> list[dict]:
    """Faces in an image (JPEG/PNG …); empty if none are found or OpenCV is missing."""
    if not available():
        return []
    return [box for box, _, _ in _find(data)[1]]


# -- Recognizing: who appears how often in the photos -----------------------------------------
# SFace (OpenCV Zoo, Apache-2.0) computes 128 features per face; similar features mean "the same person".
# The model (10 MB) is not in the repository but is downloaded and verified on first use. The features
# stay in the service's local cache and never go into the project folder.
REC_FILE = "face_recognition_sface_2021dec_int8.onnx"
REC_URL = "https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/face_recognition_sface/" + REC_FILE
REC_SHA256 = "2b0e941e6f16cc048c20aee0c8e31f569118f65d702914540f7bfdc14048d78a"
REC_SIZE = 9_896_933
REC_VERSION = "sface2021dec8-1"
MIN_REC_PX = 36                          # smaller faces give unreliable features


def recognizer_path(data_dir: str) -> str:
    return os.path.join(data_dir, "models", REC_FILE)


def recognizer_ready(data_dir: str) -> bool:
    path = recognizer_path(data_dir)
    return available() and os.path.exists(path) and os.path.getsize(path) == REC_SIZE


def download_recognizer(data_dir: str, url: str = REC_URL) -> None:
    """Load the model and verify it against the checksum; only a complete, matching file is kept."""
    import hashlib

    import httpx
    path = recognizer_path(data_dir)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = f"{path}.{os.getpid()}.{threading.get_ident()}.part"
    digest = hashlib.sha256()
    try:
        with httpx.stream("GET", url, follow_redirects=True, timeout=60) as r:
            r.raise_for_status()
            with open(tmp, "wb") as fh:
                for chunk in r.iter_bytes(1 << 20):
                    digest.update(chunk)
                    fh.write(chunk)
        if digest.hexdigest() != REC_SHA256:
            raise ValueError(_t("The downloaded model is damaged (checksum mismatch). Please try again."))
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)


def _recognizer(path: str):
    import cv2
    rec = getattr(_local, "rec", None)
    if rec is None:
        rec = _local.rec = cv2.FaceRecognizerSF.create(path, "")
    return rec


def embed(data: bytes, data_dir: str) -> list[dict]:
    """Like ``detect``, plus "emb" per face: 128 features (length 1) or ``None`` for faces that are too small."""
    if not recognizer_ready(data_dir):
        return []
    import numpy as np
    bgr, found = _find(data)
    rec = _recognizer(recognizer_path(data_dir))
    out = []
    for box, row, px in found:
        e = None
        if px >= MIN_REC_PX:
            v = rec.feature(rec.alignCrop(bgr, row)).flatten().astype(np.float64)
            n = float(np.linalg.norm(v))
            e = [round(float(x) / n, 4) for x in v] if n else None
        out.append({**box, "emb": e})
    return out
