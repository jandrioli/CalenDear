"""Reading photos: checksum, size, capture date, month from folder or file name, previews."""

from __future__ import annotations

import hashlib
import io
import os
import re
from datetime import date

from PIL import Image, ImageCms, ImageOps

PHOTO_EXT = {".jpg", ".jpeg", ".png", ".webp", ".tif", ".tiff", ".gif"}
# HEIC/HEIF (iPhone) with the optional extension pillow-heif: pip install "calendear[heic]"
try:
    from pillow_heif import register_heif_opener
    register_heif_opener()
    HEIF = True
    PHOTO_EXT |= {".heic", ".heif"}
except ImportError:
    HEIF = False
BROWSER_EXT = {".jpg", ".jpeg", ".png", ".webp", ".gif"}            # formats every browser displays by itself


def to_rgb(im: Image.Image, icc: bytes | None) -> tuple[Image.Image, bytes | None]:
    """RGB version and the color profile that still describes it. A CMYK (or gray) profile must not
    stay attached to RGB pixels: CMYK is converted to sRGB with it, otherwise it is dropped."""
    if im.mode == "CMYK" and icc:
        try:
            return ImageCms.profileToProfile(im, ImageCms.ImageCmsProfile(io.BytesIO(icc)), ImageCms.createProfile("sRGB"),
                                             outputMode="RGB"), None
        except (OSError, ImageCms.PyCMSError):
            return im.convert("RGB"), None
    if im.mode in ("CMYK", "L", "LA", "1"):
        icc = None
    return im.convert("RGB"), icc


def browser_copy(data: bytes) -> bytes:
    """For formats browsers can't read (HEIC, TIFF): full-size JPEG, rotated as displayed, with color profile."""
    with Image.open(io.BytesIO(data)) as im:
        icc = im.info.get("icc_profile")
        im, icc = to_rgb(ImageOps.exif_transpose(im), icc)
        out = io.BytesIO()
        im.save(out, "JPEG", quality=95, subsampling=0, **({"icc_profile": icc} if icc else {}))
        return out.getvalue()
_ORIENT_SWAP = {5, 6, 7, 8}
_MONTH_WORDS = [
    ["january", "jan"], ["february", "feb"], ["march", "mar"], ["april", "apr"], ["may"], ["june", "jun"],
    ["july", "jul"], ["august", "aug"], ["september", "sept", "sep"], ["october", "oct"], ["november", "nov"], ["december", "dec"],
]


def is_photo(name: str) -> bool:
    return os.path.splitext(name)[1].lower() in PHOTO_EXT


def sha256_stream(fh, chunk: int = 1 << 20) -> str:
    h = hashlib.sha256()
    for block in iter(lambda: fh.read(chunk), b""):
        h.update(block)
    return h.hexdigest()


def month_from_folder(folder: str) -> int | None:
    """Month from a folder name like "03 March", "2026-03" or "March trip"."""
    s = folder.lower()
    m = re.search(r"(?:^|\D)(?:19|20)\d{2}[-_ .](0[1-9]|1[0-2])(?:\D|$)", s)
    if m:
        return int(m.group(1)) - 1
    m = re.match(r"^(0?[1-9]|1[0-2])(?:[ _.\-]|$)", s)
    if m:
        return int(m.group(1)) - 1
    words = set(re.split(r"[^a-z]+", s))
    for i, names in enumerate(_MONTH_WORDS):
        if words.intersection(names):
            return i
    return None


def date_from_name(name: str) -> date | None:
    m = re.search(r"(?:^|\D)((?:19|20)\d{2})[-_.]?(0[1-9]|1[0-2])[-_.]?(0[1-9]|[12]\d|3[01])(?:\D|$)", name)
    if not m:
        return None
    try:
        return date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
    except ValueError:
        return None


def inspect(fh) -> dict:
    """Width and height (as displayed, i.e. after EXIF rotation) and capture date."""
    info: dict = {"widthPx": 0, "heightPx": 0, "captureDate": None}
    try:
        with Image.open(fh) as im:
            w, h = im.size
            exif = im.getexif()
            if exif.get(0x0112) in _ORIENT_SWAP:
                w, h = h, w
            info["widthPx"], info["heightPx"] = w, h
            raw = exif.get_ifd(0x8769).get(0x9003) or exif.get(0x0132)
            if isinstance(raw, str):
                m = re.match(r"(\d{4}):(\d{2}):(\d{2})", raw)
                if m and 1900 < int(m.group(1)) < 2200 and 1 <= int(m.group(2)) <= 12:
                    info["captureDate"] = f"{m.group(1)}-{m.group(2)}-{m.group(3)}"
    except Exception:  # damaged or unknown file: continue without metadata
        pass
    return info


def rgb_profile(im: Image.Image) -> tuple[bytes | None, str]:
    """Embedded RGB color profile and its name. ``None`` if there is none or it describes sRGB
    (then the photo counts as sRGB anyway). Otherwise typically: "Display P3" from the iPhone, "Adobe RGB" from cameras."""
    icc = im.info.get("icc_profile")
    if not icc or im.mode not in ("RGB", "RGBA", "RGBX", "P", "I;16", "I;16B"):
        return None, "sRGB"
    try:
        prof = ImageCms.ImageCmsProfile(io.BytesIO(icc))
        if prof.profile.xcolor_space.strip() != "RGB":
            return None, "sRGB"
        name = (ImageCms.getProfileDescription(prof) or "").strip() or "RGB"
    except (OSError, ImageCms.PyCMSError):
        return None, "sRGB"
    if "srgb" in name.lower().replace(" ", "") or "iec61966-2" in name.lower():
        return None, "sRGB"
    return icc, name


def make_thumbnail(src_fh, max_px: int, quality: int = 85) -> bytes:
    """JPEG preview with correct orientation; the original stays unchanged.
    A custom color profile (e.g. Display P3) is passed along: browsers then show the colors correctly and
    the print view calculates from the real color space."""
    with Image.open(src_fh) as im:
        im.draft("RGB", (max_px, max_px))         # shrink JPEG while decoding (fast)
        icc, _ = rgb_profile(im)
        im = ImageOps.exif_transpose(im)
        im = im.convert("RGB")
        im.thumbnail((max_px, max_px), Image.Resampling.LANCZOS)
        out = io.BytesIO()
        im.save(out, "JPEG", quality=quality, optimize=True, **({"icc_profile": icc} if icc else {}))
        return out.getvalue()
