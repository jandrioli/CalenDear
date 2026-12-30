"""Fonts for the calendar: Google Fonts and custom files.

The user interface sets text itself (widths from the font) and embeds the font as TrueType with
WinAnsi encoding in the PDF. That's why the service brings every font into the same form before it goes into
the project:

* static: variable fonts are pinned to the desired weight,
* TrueType outlines: OpenType with CFF outlines is converted (cubic → quadratic),
* subset: only the characters the calendar prints (Latin-1 and the Windows special characters),
* embedding allowed: fonts with "Restricted License" (OS/2 fsType) are rejected.

Google Fonts are loaded by the service, not the browser: only when someone selects a font does it ask Google
for the directory or the font. The files end up in the project folder under ``.calendear/fonts``, so that
everyone working on the calendar has the same fonts – even without internet.
"""

from __future__ import annotations

import io
import json
import os
import re
import time

from .i18n import _t
from .schema import META_DIR

CATALOG_URL = "https://fonts.google.com/metadata/fonts"
CSS_URL = "https://fonts.googleapis.com/css2"
LEGACY_UA = "CalenDear (+https://github.com/jandrioli/CalenDear)"   # without a browser identifier Google delivers TrueType instead of WOFF2
CATALOG_MAX_AGE = 7 * 86400
REGULAR, BOLD = 400, 600                       # "bold" in the calendar is semibold, as with Jost
CP1252 = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ"
WINANSI = [*range(0x20, 0x7F), *range(0xA0, 0x100), *(ord(c) for c in CP1252)]
NEEDED = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.,:;-–()/"   # can't do without these
MAX_FONT_BYTES = 30 * 1024 * 1024


class FontError(Exception):
    pass


def slug(text: str) -> str:
    s = re.sub(r"[^A-Za-z0-9]+", "-", text).strip("-").lower()
    return s[:60] or "font"


# -- Google Fonts ------------------------------------------------------------------------------
def _client():
    import httpx
    return httpx.Client(timeout=30, follow_redirects=True)


def catalog(cache_dir: str, fetch=None) -> list[dict]:
    """Directory of Google Fonts with Latin characters and a regular style, most popular first.
    Cached for a week; without internet the last state applies."""
    path = os.path.join(cache_dir, "fonts", "google-catalog.json")
    try:
        if time.time() - os.path.getmtime(path) < CATALOG_MAX_AGE:
            with open(path, encoding="utf-8") as fh:
                return json.load(fh)
    except (OSError, ValueError):
        pass
    try:
        raw = fetch() if fetch else _get(CATALOG_URL).decode("utf-8")
        if raw.startswith(")]}'"):
            raw = raw.split("\n", 1)[1]
        families = json.loads(raw).get("familyMetadataList", [])     # e.g. a login page instead of JSON
    except Exception as e:
        try:
            with open(path, encoding="utf-8") as fh:
                return json.load(fh)
        except (OSError, ValueError):
            raise FontError(_t("The Google Fonts directory can’t be reached right now: {error}", error=e)) from e
    out = []
    for f in families:
        weights = sorted({int(k) for k in (f.get("fonts") or {}) if k.isdigit()})
        if "latin" not in (f.get("subsets") or []) or (REGULAR not in weights and not f.get("axes")):
            continue
        axes = {a["tag"]: (a["min"], a["max"]) for a in f.get("axes") or []}
        if "wght" in axes:
            weights = sorted(set(weights) | {w for w in range(100, 1000, 100) if axes["wght"][0] <= w <= axes["wght"][1]})
        out.append({"family": f["family"], "category": f.get("category") or "", "popularity": f.get("popularity") or 9999,
                    "weights": weights, "designers": f.get("designers") or []})
    out.sort(key=lambda x: x["popularity"])
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(out, fh)
    return out


def _get(url: str, **kw) -> bytes:
    with _client() as c:
        r = c.get(url, **kw)
        r.raise_for_status()
        return r.content


def bold_weight(weights: list[int]) -> int | None:
    """Semibold, otherwise bold, otherwise the next heavier style; None if there is only the regular one."""
    for w in (BOLD, 700, 500, 800, 900):
        if w in weights:
            return w
    return None


def google_files(family: str, cache_dir: str, weights: list[int] | None = None, get=_get) -> dict:
    """Load and prepare the regular and heavy style of a Google font (cached)."""
    folder = os.path.join(cache_dir, "fonts", "google", slug(family))
    meta_path = os.path.join(folder, "font.json")
    try:
        with open(meta_path, encoding="utf-8") as fh:
            return json.load(fh)
    except (OSError, ValueError):
        pass
    if weights is None:
        weights = [REGULAR, BOLD]
    bw = bold_weight(weights)
    want = [REGULAR] + ([bw] if bw else [])
    try:
        css = get(CSS_URL, params={"family": f"{family}:wght@{';'.join(map(str, want))}"}, headers={"User-Agent": LEGACY_UA}).decode("utf-8")
    except Exception as e:
        raise FontError(_t("Google Fonts can’t be reached right now: {error}", error=e)) from e
    urls = {}
    for block in re.findall(r"@font-face\s*{([^}]*)}", css):
        w = re.search(r"font-weight:\s*(\d+)", block)
        u = re.search(r"url\((https://[^)]+)\)\s*format\(['\"]truetype['\"]\)", block)
        if w and u and "font-style: italic" not in block:
            urls.setdefault(int(w.group(1)), u.group(1))
    if REGULAR not in urls:
        raise FontError(_t("“{family}” has no regular weight on Google Fonts.", family=family))
    os.makedirs(folder, exist_ok=True)
    info = {"family": family, "source": "google", "license": "Google Fonts (open source)", "files": {}, "missing": []}
    for cut, w in (("regular", REGULAR), ("bold", bw)):
        if w is None or w not in urls:
            continue
        try:
            raw = get(urls[w])
        except Exception as e:
            raise FontError(_t("Google Fonts can’t be reached right now: {error}", error=e)) from e
        data, meta = normalize(raw, w)
        with open(os.path.join(folder, f"{cut}.ttf"), "wb") as fh:
            fh.write(data)
        info["files"][cut] = f"{cut}.ttf"
        info["missing"] = sorted(set(info["missing"]) | set(meta["missing"]))
    with open(meta_path, "w", encoding="utf-8") as fh:
        json.dump(info, fh)
    return info


# -- Preparing ---------------------------------------------------------------------------------
def _to_truetype(font) -> None:
    """Convert CFF outlines (OpenType/PostScript) to TrueType outlines."""
    from fontTools.pens.cu2quPen import Cu2QuPen
    from fontTools.pens.ttGlyphPen import TTGlyphPen
    from fontTools.ttLib import newTable

    order = font.getGlyphOrder()
    gs = font.getGlyphSet()
    glyf = newTable("glyf")
    glyf.glyphOrder = order
    glyf.glyphs = {}
    for name in order:
        pen = TTGlyphPen(gs)
        gs[name].draw(Cu2QuPen(pen, max_err=1.0, reverse_direction=True))
        glyf[name] = pen.glyph()
    font["glyf"] = glyf
    font["loca"] = newTable("loca")
    maxp = font["maxp"]
    maxp.tableVersion = 0x00010000
    for k in ("maxZones", "maxTwilightPoints", "maxStorage", "maxFunctionDefs", "maxInstructionDefs",
              "maxStackElements", "maxSizeOfInstructions", "maxComponentElements"):
        setattr(maxp, k, 0)
    maxp.maxZones = 1
    maxp.maxComponentDepth = 1
    for tag in ("CFF ", "CFF2", "VORG"):
        if tag in font:
            del font[tag]
    font["head"].glyphDataFormat = 0
    font.sfntVersion = "\x00\x01\x00\x00"
    if "post" in font:
        font["post"].formatType = 3.0          # without glyph names; the PDF finds the characters via the cmap


def normalize(data: bytes, weight: int = REGULAR) -> tuple[bytes, dict]:
    """Any TTF/OTF/WOFF file → static TrueType font with the calendar's characters."""
    from fontTools import subset
    from fontTools.ttLib import TTFont

    if len(data) > MAX_FONT_BYTES:
        raise FontError(_t("The font file is too large."))
    try:
        font = TTFont(io.BytesIO(data), lazy=False)
    except Exception as e:                      # TTLibError, but also broken tables
        raise FontError(_t("Not a readable font file (TrueType, OpenType or WOFF expected).")) from e
    if "OS/2" in font and font["OS/2"].fsType & 0x000F == 0x0002:
        raise FontError(_t("The license of this font does not allow embedding it in a PDF."))
    if "fvar" in font:
        from fontTools.varLib import instancer
        loc = {}
        for a in font["fvar"].axes:
            loc[a.axisTag] = max(a.minValue, min(a.maxValue, weight)) if a.axisTag == "wght" else a.defaultValue
        font = instancer.instantiateVariableFont(font, loc)
    if "glyf" not in font:
        if "CFF " not in font and "CFF2" not in font:
            raise FontError(_t("Not a readable font file (TrueType, OpenType or WOFF expected)."))
        _to_truetype(font)
    cmap = font.getBestCmap() or {}
    missing = [c for c in NEEDED if ord(c) not in cmap]
    if sum(c.isalpha() for c in missing) > 10:
        raise FontError(_t("This font has no Latin letters."))
    opts = subset.Options()
    opts.layout_features = []                  # the calendar does not set kerning and ligatures
    opts.name_IDs = ["*"]
    opts.name_languages = ["*"]
    opts.notdef_outline = True
    opts.glyph_names = True
    opts.hinting = True
    sub = subset.Subsetter(opts)
    sub.populate(unicodes=[u for u in WINANSI if u in cmap])
    sub.subset(font)
    font.flavor = None                          # WOFF → TTF
    out = io.BytesIO()
    font.save(out)
    name = font["name"]
    family = (name.getDebugName(16) or name.getDebugName(1) or "").strip()
    return out.getvalue(), {"family": family, "ps": (name.getDebugName(6) or "").strip(), "missing": missing,
                            "weight": font["OS/2"].usWeightClass if "OS/2" in font else weight}


def from_uploads(regular: bytes, bold: bytes | None) -> tuple[dict, dict]:
    """Custom font: one or two files. A variable file provides both styles."""
    reg, meta = normalize(regular, REGULAR)
    files = {"regular": reg}
    if bold:
        files["bold"], mb = normalize(bold, BOLD)
        meta["missing"] = sorted(set(meta["missing"]) | set(mb["missing"]))
    else:
        from fontTools.ttLib import TTFont
        if "fvar" in TTFont(io.BytesIO(regular)):
            files["bold"], _ = normalize(regular, BOLD)
    return files, meta


# -- In the project ----------------------------------------------------------------------------
FONT_DIR = f"{META_DIR}/fonts"
INDEX = f"{FONT_DIR}/fonts.json"


def project_fonts(storage) -> list[dict]:
    from .storage import NotFound
    try:
        data, _ = storage.read(INDEX)
        items = json.loads(data)
        return items if isinstance(items, list) else []
    except (NotFound, ValueError):
        return []


def add_to_project(storage, family: str, files: dict[str, bytes], source: str, license: str, missing: list[str]) -> dict:
    """Store the styles and add them to the directory of project fonts (same family: replace)."""
    storage.makedirs(FONT_DIR)
    base = slug(f"{source}-{family}")
    entry = {"id": base, "family": family, "source": source, "license": license, "missing": missing, "files": {}}
    for cut, data in files.items():
        name = f"{base}-{cut}.ttf"
        storage.write(f"{FONT_DIR}/{name}", data)
        entry["files"][cut] = name
    items = [x for x in project_fonts(storage) if x.get("id") != base] + [entry]
    storage.write(INDEX, json.dumps(items, indent=2, ensure_ascii=False).encode("utf-8"))
    return entry


def font_file(storage, name: str) -> bytes:
    if not re.fullmatch(r"[a-z0-9-]+-(regular|bold)\.ttf", name):
        raise FontError(_t("Unknown font file."))
    data, _ = storage.read(f"{FONT_DIR}/{name}")
    return data
