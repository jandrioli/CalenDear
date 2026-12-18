"""Detail editing before the recipe: balancing backlight (exposure fusion) and reducing noise.

Unlike the recipe (color matrix and tone curve, the same for every pixel) both act locally and therefore run
in the service. They come before the recipe so that auto adjustments, looks and print compensation build on the
edited image. Same result in preview, print view and print PDF:

- **Backlight:** five exposures (−1 to +3 stops) are synthesized from the one photo. The
  Mertens fusion takes the well-exposed, high-contrast areas from each. The computation always runs on a
  version with 1600 pixels edge length; the result is a brightness map (gain per area) that is transferred
  edge-preserving (guided filter, guided by the image's brightness) to any size. That way a dark face in front
  of a bright sky gets brighter without the sky blowing out – and the preview shows what will be printed.
- **Noise:** strength according to the measured noise (Immerkær estimator, per brightness level). Color noise, which
  is most disturbing in phone photos, is reduced strongly, luminance noise gently (non-local means), so that
  skin and hair don't look painted. Where the photo is brightened afterwards (backlight, shadows), the noise
  becomes more visible by the same factor – there it is denoised correspondingly stronger, the rest stays fine.
- **Texture:** emphasize or smooth fine details (skin, fabric, foliage), at full resolution, with coring based on
  the measured noise and without halos at large edges.
- **Output sharpening (``sharpen``):** for the print PDF and the print magnifier, only on luminance, noise-dependent and
  with limited overshoot.

- **Highlights, shadows, clarity (local):** edge-preserving as in Lightroom instead of a global curve. Highlights and
  shadows act on a base layer that estimates the illumination (guided filter on the brightness in stops): shadows
  are brightened according to their illumination, surfaces keep their brightness – dark skin, hair and clothing
  are not washed out. Clarity boosts (or smooths) medium-sized details with a fast local
  Laplacian filter (Paris et al. 2011, Aubry et al. 2014), without halos at edges.

Everything local is created as one brightness map at 1600 pixels and transferred once, edge-preserving, to the
target size. Faces are never brightened more than the other shadow areas of the photo.

The setting travels along as a short text, e.g. ``f0.60n0.40h-0.30s0.50c0.20t0.30`` (fusion, noise reduction,
highlights, shadows, clarity, texture; only what is not 0).
"""

from __future__ import annotations

import math
import re

from PIL import Image

VERSION = "d4"                      # changes when the result changes (cache)
PROXY = 1600                        # edge length on which the brightness map is computed
ANALYZE = 800                       # edge length for the analysis (backlight yes or no)
GUIDE_MAX = 2400                    # transfer edge-preserving up to this size, above it upscale smoothly
EVS = (-1.0, 0.0, 1.0, 2.0, 3.0)    # synthetic exposure bracket in stops
COARSEST = 32                       # coarsest pyramid level in pixels: keeps the effect local
_FX = re.compile(r"([fnhsct])(-?\d*\.?\d+)")
KEYS = {"f": "fusion", "n": "denoise", "h": "highlights", "s": "shadows", "c": "clarity", "t": "texture"}
SIGNED = {"highlights", "shadows", "clarity", "texture"}       # −1 … +1, the others 0 … 1
TONE = ("fusion", "highlights", "shadows", "clarity")


def available() -> bool:
    from importlib.util import find_spec
    return find_spec("cv2") is not None


def parse_fx(text: str | None) -> dict | None:
    """``f0.6n0.4h-0.3`` → {"fusion": 0.6, "denoise": 0.4, "highlights": -0.3, …}; nothing effective → None."""
    out = {k: 0.0 for k in KEYS.values()}
    for key, val in _FX.findall(text or ""):
        name = KEYS[key]
        try:
            v = max(-1.0 if name in SIGNED else 0.0, min(1.0, float(val)))
        except ValueError:
            continue
        out[name] = round(v, 2)
    return out if any(abs(v) >= 0.01 for v in out.values()) else None


def fx_key(fx: dict | None) -> str:
    """Unique text for caches and requests; empty without editing."""
    if not fx:
        return ""
    return "".join(f"{k}{fx.get(name, 0):.2f}" for k, name in KEYS.items() if abs(fx.get(name, 0)) >= 0.01) or ""


# -- Building blocks -----------------------------------------------------------------------
def _luma(a):
    return a[..., 0] * 0.2126 + a[..., 1] * 0.7152 + a[..., 2] * 0.0722


def _guided(guide, src, r: int, eps: float):
    """Guided filter (He et al.): smooths ``src`` while following the edges of ``guide``."""
    import cv2
    k = (2 * r + 1, 2 * r + 1)
    box = lambda x: cv2.boxFilter(x, -1, k)            # noqa: E731
    mi, mp = box(guide), box(src)
    a = (box(guide * src) - mi * mp) / (box(guide * guide) - mi * mi + eps)
    b = mp - a * mi
    return box(a) * guide + box(b)


def _resize(a, w: int, h: int):
    import cv2
    shrink = w < a.shape[1]
    return cv2.resize(a, (w, h), interpolation=cv2.INTER_AREA if shrink else cv2.INTER_LINEAR)


def noise_sigma(y) -> float:
    """Noise (standard deviation, 0–255) of a grayscale image after Immerkær, excluding edges and texture."""
    import cv2
    import numpy as np
    y = np.asarray(y, dtype=np.float32)
    h, w = y.shape
    if max(h, w) > 1600:                                 # the center is enough and keeps it fast
        cy, cx, s = h // 2, w // 2, 800
        y = y[max(0, cy - s):cy + s, max(0, cx - s):cx + s]
    if min(y.shape) < 8:
        return 0.0
    lap = cv2.filter2D(y, -1, np.array([[1, -2, 1], [-2, 4, -2], [1, -2, 1]], np.float32))[1:-1, 1:-1]
    grad = np.hypot(cv2.Sobel(y, -1, 1, 0), cv2.Sobel(y, -1, 0, 1))[1:-1, 1:-1]
    flat = grad <= np.percentile(grad, 60)               # smooth areas: there it is noise, not image content
    if flat.sum() < 100:
        return 0.0
    return float(math.sqrt(math.pi / 2) * np.abs(lap[flat]).mean() / 6.0)


def mertens(exposures):
    """Exposure fusion after Mertens, Kautz and Van Reeth (2007): per area the well-exposed,
    high-contrast, colorful parts of all exposures, blended via Laplacian pyramids.
    Unlike ``cv2.MergeMertens`` the pyramid ends at about 32 pixels instead of one: otherwise the
    coarsest level blends across the whole image, and a large bright sky makes a dark subject even darker."""
    import cv2
    import numpy as np
    h, w = exposures[0].shape[:2]
    levels = max(1, int(math.log2(max(1, min(h, w)) / COARSEST)) + 1)
    weights = []
    for e in exposures:
        gray = _luma(e)
        contrast = np.abs(cv2.Laplacian(gray, cv2.CV_32F))
        saturation = e.std(axis=2)
        exposed = np.exp(-((e - 0.5) ** 2) / (2 * 0.2 ** 2)).prod(axis=2)
        weights.append(exposed * (contrast + 0.05) * (saturation + 0.05) + 1e-12)
    total = np.sum(weights, axis=0)
    out = None
    for e, wgt in zip(exposures, weights):
        gw = [(wgt / total).astype(np.float32)]
        gi = [e.astype(np.float32)]
        for _ in range(levels - 1):
            gw.append(cv2.pyrDown(gw[-1]))
            gi.append(cv2.pyrDown(gi[-1]))
        lap = [gi[i] - cv2.pyrUp(gi[i + 1], dstsize=(gi[i].shape[1], gi[i].shape[0])) for i in range(levels - 1)] + [gi[-1]]
        blended = [lp * g[..., None] for lp, g in zip(lap, gw)]
        out = blended if out is None else [o + b for o, b in zip(out, blended)]
    res = out[-1]
    for lp in reversed(out[:-1]):
        res = cv2.pyrUp(res, dstsize=(lp.shape[1], lp.shape[0])) + lp
    return np.clip(res, 0.0, 1.0)


def _log_gain(proxy):
    """Brightness map (log2 of the gain) from the fusion of a synthetic exposure bracket."""
    import cv2
    import numpy as np
    lin = np.power(proxy, 2.2)
    exposures = [np.power(np.clip(lin * 2.0 ** ev, 0.0, 1.0), 1 / 2.2).astype(np.float32) for ev in EVS]
    fused = mertens(exposures)
    y = _luma(proxy)
    gain = np.log2((_luma(fused) + 0.02) / (y + 0.02))
    # Mainly brighten: darken at most a little and not on almost white areas (a bright sky
    # would otherwise not stay white but turn gray – the flat "HDR look")
    bright = np.clip((y - 0.6) / 0.3, 0.0, 1.0)
    gain = np.where(gain < 0, np.maximum(gain, -0.2) * (1.0 - bright), gain)
    return cv2.GaussianBlur(np.minimum(gain, 2.5).astype(np.float32), (0, 0), 1.2)


def _proxy(a):
    h, w = a.shape[:2]
    long = max(h, w)
    if long <= PROXY:
        return a
    s = PROXY / long
    return _resize(a, max(1, round(w * s)), max(1, round(h * s)))


def transfer(a, lg):
    """Transfer the brightness map ``lg`` (log2, on the 1600 version) edge-preserving to the size of ``a``."""
    import numpy as np
    h, w = a.shape[:2]
    long = max(w, h)
    gw, gh = (w, h) if long <= GUIDE_MAX else (round(w * GUIDE_MAX / long), round(h * GUIDE_MAX / long))
    guide = _luma(_resize(a, gw, gh) if (gw, gh) != (w, h) else a).astype(np.float32)
    g = _resize(lg.astype(np.float32), gw, gh)
    g = _guided(guide, g, max(2, round(4 * max(gw, gh) / PROXY)), 1e-3)
    return g if (gw, gh) == (w, h) else _resize(g, w, h)


def gain_map(a, size: tuple[int, int] | None = None):
    """Brightness map of the fusion at size ``size`` (width, height) or that of ``a``."""
    lg = _log_gain(_proxy(a))
    return transfer(_resize(a, *size) if size and size != (a.shape[1], a.shape[0]) else a, lg)


# -- Local tones: highlights, shadows, clarity -----------------------------------------------
def _lin_log(p):
    """Brightness in stops (log2 of the linear luminance) from encoded RGB values."""
    import numpy as np
    return np.log2(_luma(np.power(np.clip(p, 0.0, 1.0), 2.2)) + 2.0 ** -12)


def _smooth(e0: float, e1: float, x):
    import numpy as np
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def base_layer(L):
    """Estimate the illumination: edge-preserving smoothed brightness in stops. Fine textures and surfaces
    drop out, large light-dark boundaries (sky, shadows) stay sharp."""
    r = max(3, round(max(L.shape) / 48))
    return _guided(L, L, r, 0.25)


def tone_delta(B, highlights: float, shadows: float):
    """Change in stops depending on illumination B: shadows lift dark areas (not the deepest black),
    highlights lower (or raise) bright ones; everything in between stays as it is."""
    import numpy as np
    d = np.zeros_like(B)
    if shadows:
        d += shadows * 1.6 * _smooth(-1.2, -4.5, B) * _smooth(-11.0, -8.0, B)
    if highlights:
        w = _smooth(-2.8, -0.4, B)
        if highlights < 0:                               # blown-out areas have no detail: leave them white, not gray
            w = w * (1.0 - _smooth(-0.6, -0.08, B))
        d += highlights * 1.2 * w
    return d


def _pyramid(x, levels: int):
    import cv2
    g = [x]
    for _ in range(levels - 1):
        g.append(cv2.pyrDown(g[-1]))
    return g


def _up(x, like):
    import cv2
    return cv2.pyrUp(x, dstsize=(like.shape[1], like.shape[0]))


def clarity(L, amount: float, sigma: float = 0.6, samples: int | None = None):
    """Clarity with the fast local Laplacian filter (Aubry et al. 2014) on the brightness in stops.
    Only the middle bands (details between about 1/200 and 1/20 of the long side) are changed: fine
    textures and noise stay, so does the overall tonal distribution. Small differences (below ``sigma`` stops)
    are boosted with α < 1 or smoothed with α > 1, large edges stay unchanged – hence no halos."""
    import numpy as np
    alpha = 1.0 - 0.75 * amount if amount > 0 else 1.0 - amount
    h, w = L.shape
    long = max(h, w)
    levels = max(2, int(math.log2(max(1, min(h, w)) / 16)) + 1)
    lo, hi = max(1, round(math.log2(long / 400))), min(levels - 2, round(math.log2(long / 20)))
    if hi < lo:
        return L
    G = _pyramid(L.astype(np.float32), levels)
    lap = [G[i] - _up(G[i + 1], G[i]) for i in range(levels - 1)] + [G[-1]]
    g0, g1 = (float(v) for v in np.percentile(L, [0.5, 99.5]))
    if g1 - g0 < 1e-3:
        return L
    # Sample values at most σ/2 apart (otherwise the boost falls between them, Aubry et al. 2014)
    samples = samples or int(min(32, max(8, math.ceil((g1 - g0) / (sigma * 0.5)) + 1)))
    gammas = np.linspace(g0, g1, samples)
    step = gammas[1] - gammas[0]
    acc = {lv: np.zeros_like(lap[lv]) for lv in range(lo, hi + 1)}
    for gam in gammas:
        d = L - gam
        ad = np.abs(d)
        detail = np.sign(d) * sigma * np.power(np.minimum(ad, sigma) / sigma, alpha)
        r = (gam + np.where(ad <= sigma, detail, d)).astype(np.float32)
        P = _pyramid(r, hi + 2)
        for lv in range(lo, hi + 1):
            wgt = np.clip(1.0 - np.abs(np.clip(G[lv], g0, g1) - gam) / step, 0.0, 1.0)
            acc[lv] += wgt * (P[lv] - _up(P[lv + 1], P[lv]))
    for lv in range(lo, hi + 1):
        lap[lv] = acc[lv]
    out = lap[-1]
    for lv in range(levels - 2, -1, -1):
        out = _up(out, lap[lv]) + lap[lv]
    return out


def _boxes(shape, f, grow: float):
    h, w = shape
    x0, y0 = (f["x"] - f["w"] * grow / 2) * w, (f["y"] - f["h"] * grow / 2) * h
    x1, y1 = (f["x"] + f["w"] * (1 + grow / 2)) * w, (f["y"] + f["h"] * (1 + grow / 2)) * h
    return max(0, int(y0)), min(h, int(y1)), max(0, int(x0)), min(w, int(x1))


def guard_faces(g, faces):
    """Never brighten a face more than its immediate surroundings (median brightening of what is itself
    brightened in a ring around the face: hair, neck, clothing, shady background). The fusion lifts dark areas more – without this limit
    dark skin would be treated like a shadow and washed out. What counts is the illumination, not the skin color."""
    import cv2
    import numpy as np
    if not faces or not (g > 0).any():
        return g
    h, w = g.shape
    for f in faces:
        a0, a1, b0, b1 = _boxes((h, w), f, 0.2)
        if a1 <= a0 or b1 <= b0:
            continue
        ring = np.zeros((h, w), bool)
        r0, r1, c0, c1 = _boxes((h, w), f, 1.2)
        ring[r0:r1, c0:c1] = True
        i0, i1, j0, j1 = _boxes((h, w), f, 0.35)
        ring[i0:i1, j0:j1] = False
        lifted = g[ring]
        lifted = lifted[lifted > 0.05]                   # only what is brightened itself (not the bright sky)
        if lifted.size < 30:
            continue
        cap = float(np.median(lifted))
        m = np.zeros((h, w), np.float32)
        m[a0:a1, b0:b1] = 1.0
        k = max(3, int(0.25 * max(a1 - a0, b1 - b0)) | 1)
        m = cv2.GaussianBlur(m, (k, k), 0)
        g = g * (1.0 - m) + np.minimum(g, cap) * m
    return g


def face_light(p, faces) -> list[float]:
    """Light ratio per face: brightest 5 % to the median of the inner face area, in linear light.
    The ratio depends on the illumination (sun, lamp: high; flat backlight: low), not on the
    skin color – both values are measured on the same skin."""
    import numpy as np
    out = []
    y = _luma(np.power(np.clip(p, 0.0, 1.0), 2.2))
    for f in faces:
        a0, a1, b0, b1 = _boxes(y.shape, {"x": f["x"] + f["w"] * .2, "y": f["y"] + f["h"] * .2, "w": f["w"] * .6, "h": f["h"] * .6}, 0.0)
        part = y[a0:a1, b0:b1]
        if part.size >= 50:
            med = float(np.median(part))
            out.append(float(np.percentile(part, 95)) / max(med, 1e-4))
    return out


def tone_log_gain(p, fx: dict, faces=None):
    """Brightness map (log2 of the gain of encoded values) on the preview ``p``: fusion, highlights, shadows,
    clarity together; faces protected."""
    import numpy as np
    g = np.zeros(p.shape[:2], np.float32)
    if fx.get("fusion", 0) >= 0.01:
        g += fx["fusion"] * _log_gain(p)
    h, s, c = fx.get("highlights", 0), fx.get("shadows", 0), fx.get("clarity", 0)
    L = _lin_log(p)
    if abs(h) >= 0.01 or abs(s) >= 0.01 or abs(c) >= 0.01:
        L2 = L + tone_delta(base_layer(L), h, s)
        if abs(c) >= 0.01:
            L2 = clarity(L2, c)
        g += ((L2 - L) / 2.2).astype(np.float32)        # stops → factor on encoded values
    if fx.get("fusion", 0) >= 0.01 or s > 0:
        g = guard_faces(g, _faces_of(p) if faces is None else faces)
    return g


def _shoulder(orig, out, knee: float = 0.85):
    """Soft shoulder for brightened values: what goes beyond ``knee`` (or the original value) is gently
    compressed instead of clipped; hue is kept (all channels equal), unchanged values stay unchanged."""
    import numpy as np
    out = out.astype(np.float32, copy=False)
    m0, m1 = orig.max(axis=2), out.max(axis=2)
    k0 = np.maximum(np.float32(knee), m0)
    over = m1 > k0
    if over.any():                                       # only compute the affected pixels (fast at 12 MP)
        k0o, m1o = k0[over], m1[over]
        room = np.maximum(1.0 - k0o, 1e-4)
        soft = k0o + room * (1.0 - np.exp(-(m1o - k0o) / room))
        out[over] *= (soft / np.maximum(m1o, 1e-6))[:, None]
    return np.clip(out, 0.0, 1.0, out=out)


def tone(a, fx: dict, faces=None):
    """Apply local tones (fusion, highlights, shadows, clarity) to an image of any size."""
    import numpy as np
    lg = tone_log_gain(_proxy(a), fx, faces)
    return _shoulder(a, a * np.power(2.0, transfer(a, lg))[..., None])


def noise_profile(y):
    """Noise per brightness (Immerkær per brightness level, smooth areas only): ``(levels, sigmas)`` for
    ``np.interp``. In photos the noise depends on the signal (photon noise, the camera's tone curve); where a
    level has too few smooth areas, the value for the whole image applies."""
    import cv2
    import numpy as np
    y = np.asarray(y, dtype=np.float32)
    h, w = y.shape
    if max(h, w) > 1600:
        cy, cx, s = h // 2, w // 2, 800
        y = y[max(0, cy - s):cy + s, max(0, cx - s):cx + s]
    every = noise_sigma(y)
    centers = np.array([24.0, 72.0, 120.0, 168.0, 216.0], np.float32)
    if min(y.shape) < 8:
        return centers, np.full(5, every, np.float32)
    lap = np.abs(cv2.filter2D(y, -1, np.array([[1, -2, 1], [-2, 4, -2], [1, -2, 1]], np.float32))[1:-1, 1:-1])
    grad = np.hypot(cv2.Sobel(y, -1, 1, 0), cv2.Sobel(y, -1, 0, 1))[1:-1, 1:-1]
    level = cv2.blur(y, (5, 5))[1:-1, 1:-1]
    flat = grad <= np.percentile(grad, 60)
    out = []
    for c in centers:
        m = flat & (np.abs(level - c) < 24)
        out.append(math.sqrt(math.pi / 2) * float(lap[m].mean()) / 6.0 if m.sum() >= 400 else every)
    return centers, np.asarray(out, np.float32)


def _blend_anchors(src, anchors, want):
    """Per pixel, blend linearly between results of different strengths ``anchors`` [(h, image), …] (ascending, the
    first is h = 0) according to the desired strength ``want``: noise reduction with locally varying strength."""
    import numpy as np
    hs = [h for h, _ in anchors]
    want = np.clip(want, 0.0, hs[-1])
    out = src.astype(np.float32)
    for (h0, a), (h1, b) in zip(anchors, anchors[1:]):
        t = np.clip((want - h0) / max(h1 - h0, 1e-6), 0.0, 1.0)
        seg = (want > h0) & ((want <= h1) | (h1 == hs[-1]))
        a, b = a.astype(np.float32), b.astype(np.float32)
        out[seg] = a[seg] + (b[seg] - a[seg]) * t[seg]
    return out


def denoise(a, strength: float, lift=None):
    """Color noise strongly, luminance noise gently (non-local means). The strength follows the measured
    noise – per brightness (dark areas are noisy differently than bright ones) and per area according to what is
    brightened afterwards (``lift``: log2 of the gain): brightened shadows are denoised more strongly so that they
    don't look grainy, the rest stays as fine as before."""
    import cv2
    import numpy as np
    a8 = (np.clip(a, 0.0, 1.0) * 255.0 + 0.5).astype(np.uint8)
    ycc = cv2.cvtColor(a8, cv2.COLOR_RGB2YCrCb)
    y, cr, cb = (np.ascontiguousarray(ycc[..., i]) for i in range(3))
    sy = noise_sigma(y)
    centers, sigmas = noise_profile(y)
    h0, w0 = y.shape
    qw, qh = max(1, w0 // 4), max(1, h0 // 4)            # strength changes only slowly: compute at a quarter
    level = cv2.GaussianBlur(_resize(y.astype(np.float32), qw, qh), (0, 0), 1.0)
    gain = np.ones((qh, qw), np.float32) if lift is None else \
        np.power(np.float32(2.0), np.clip(_resize(lift.astype(np.float32), qw, qh), 0.0, 2.5))
    rel_q = np.interp(level, centers, sigmas / max(sy, 0.3)).astype(np.float32) * gain   # desired strength per area
    rel = _resize(rel_q, w0, h0)
    h1 = strength * 1.3 * sy
    if h1 >= 0.5:
        anchors = [(0.0, y), (h1, cv2.fastNlMeansDenoising(y, None, h=h1, templateWindowSize=5, searchWindowSize=11))]
        top = float(min(3.0, np.percentile(rel, 99)))
        if top > 1.25:                                   # clearly more noise in parts (brightened): second level,
            strong = anchors[1][1].copy()                # computed only where it is needed
            rows, cols = np.nonzero(rel > 1.0)
            m = 16
            r0, r1, c0, c1 = max(0, rows.min() - m), rows.max() + m + 1, max(0, cols.min() - m), cols.max() + m + 1
            strong[r0:r1, c0:c1] = cv2.fastNlMeansDenoising(np.ascontiguousarray(y[r0:r1, c0:c1]), None, h=h1 * top,
                                                            templateWindowSize=5, searchWindowSize=11)
            anchors.append((h1 * top, strong))
        y = np.clip(_blend_anchors(y, anchors, rel * h1) + 0.5, 0, 255).astype(np.uint8)
    sw, sh = max(1, w0 // 2), max(1, h0 // 2)
    g_small = _resize(gain, sw, sh)
    top_c = float(min(2.5, np.percentile(g_small, 99)))
    out_c = []
    for c in (cr, cb):
        small = _resize(c, sw, sh)                       # color noise is coarse-grained: measure and reduce at half size
        hc = strength * 3.0 * max(noise_sigma(small), 1.0)
        anchors = [(0.0, small), (hc, cv2.fastNlMeansDenoising(small, None, h=hc, templateWindowSize=5, searchWindowSize=15))]
        if top_c > 1.25:
            anchors.append((hc * top_c, cv2.fastNlMeansDenoising(small, None, h=hc * top_c, templateWindowSize=5, searchWindowSize=15)))
            small = np.clip(_blend_anchors(small, anchors, g_small * hc) + 0.5, 0, 255).astype(np.uint8)
        else:
            small = anchors[1][1]
        out_c.append(_resize(small, w0, h0))
    ycc = np.dstack([y, *out_c])
    return cv2.cvtColor(ycc, cv2.COLOR_YCrCb2RGB).astype(np.float32) / 255.0


def _soft_core(d, tau):
    """Softly suppress small deviations (noise, below about ``tau``), let large ones pass."""
    d2 = d * d
    return d * d2 / (d2 + tau * tau + 1e-12)


def texture(a, amount: float, lift=None, faces=None):
    """Texture: emphasize or smooth fine details (skin, fabric, foliage, hair), large edges stay untouched.
    Fine detail is what a guided filter with a small radius (about 1/600 of the long side) and small ε
    subtracts from the brightness – strong edges stay in the base image, so no halos. What is barely larger
    than the measured noise (after brightening) is not boosted (soft coring). Faces get only half when
    emphasizing: nobody wants to see pores and wrinkles boosted."""
    import cv2
    import numpy as np
    y = _luma(a).astype(np.float32)
    h, w = y.shape
    r = max(1, round(max(h, w) / 600))
    d = y - _guided(y, y, r, 0.04 ** 2)
    if amount > 0:
        tau = 3.0 * noise_sigma(y * 255.0) / 255.0
        if lift is not None:
            tau = tau * np.power(2.0, np.clip(lift, 0.0, 2.5))
        d = _soft_core(d, np.maximum(tau, 0.75 / 255.0)) * (2.0 * amount)
        if faces:
            m = np.zeros((h, w), np.float32)
            for f in faces:
                a0, a1, b0, b1 = _boxes((h, w), f, 0.1)
                m[a0:a1, b0:b1] = 1.0
            k = max(3, int(0.05 * max(h, w)) | 1)
            d = d * (1.0 - 0.5 * cv2.GaussianBlur(m, (k, k), 0))
    else:
        d = d * amount                                   # −1: fine detail removed completely (softly), without coring
    return np.clip(a + d[..., None], 0.0, 1.0)


def sharpen(a, radius: float, amount: float, noise: float | None = None):
    """Output sharpening for print: unsharp masking only on luminance (no color fringes), with
    soft coring based on the measured noise (noise is not sharpened along) and limiting the
    overshoot to the neighborhood (no bright and dark halos at edges)."""
    import cv2
    import numpy as np
    y = _luma(a).astype(np.float32)
    d = y - cv2.GaussianBlur(y, (0, 0), radius)
    sigma = noise_sigma(y * 255.0) if noise is None else noise
    d = _soft_core(d, max(1.5, 3.0 * sigma) / 255.0)
    s = y + amount * d
    k = np.ones((3, 3), np.uint8)
    lo, hi = cv2.erode(y, k), cv2.dilate(y, k)
    room = 0.15 * (hi - lo) + 2.0 / 255.0               # a little overshoot is sharpness, more is halos
    s = np.clip(s, lo - room, hi + room)
    return np.clip(a + (s - y)[..., None], 0.0, 1.0)


def _faces_of(p):
    import numpy as np
    from . import faces as facedet
    return facedet.detect_rgb((np.clip(p, 0, 1) * 255 + 0.5).astype(np.uint8)) if facedet.available() else []


def process(a, fx: dict, faces=None):
    """Detail editing on an image (RGB 0–1) of any size: brightness map on the 1600 version,
    then noise (stronger where brightened), local tones, finally texture at full resolution."""
    import numpy as np
    tone_on = any(abs(fx.get(k, 0)) >= 0.01 for k in TONE)
    p = _proxy(a)
    if faces is None and (fx.get("fusion", 0) >= 0.01 or fx.get("shadows", 0) > 0 or fx.get("texture", 0) > 0):
        faces = _faces_of(p)
    lg = tone_log_gain(p, fx, faces or []) if tone_on else None
    rough = _resize(lg, a.shape[1], a.shape[0]) if lg is not None else None     # enough to steer the strength
    if fx.get("denoise", 0) >= 0.01:
        a = denoise(a, fx["denoise"], rough)
    if lg is not None:
        a = _shoulder(a, a * np.power(2.0, transfer(a, lg))[..., None])
    if abs(fx.get("texture", 0)) >= 0.01:
        a = texture(a, fx["texture"], rough, faces)
    return a


def apply(im: Image.Image, fx: dict | None) -> Image.Image:
    """Image with detail editing; the color profile is kept."""
    import numpy as np
    if not fx or not available():
        return im
    a = process(np.asarray(im.convert("RGB"), dtype=np.float32) / 255.0, fx)
    out = Image.fromarray((a * 255.0 + 0.5).astype(np.uint8), "RGB")
    if im.info.get("icc_profile"):
        out.info["icc_profile"] = im.info["icc_profile"]
    return out


# -- Analysis and suggestion ---------------------------------------------------------------
def _chroma_noise(a255) -> float:
    """Color noise (0–255) at half size, as ``denoise`` reduces it."""
    import cv2
    import numpy as np
    ycc = cv2.cvtColor(np.clip(a255, 0, 255).astype(np.uint8), cv2.COLOR_RGB2YCrCb)
    h, w = ycc.shape[:2]
    return max(noise_sigma(_resize(np.ascontiguousarray(ycc[..., i]), max(1, w // 2), max(1, h // 2))) for i in (1, 2))


def analyze(full: Image.Image, proxy: Image.Image, faces=None) -> dict:
    """Measure noise (on the original) and backlight (on the preview) and suggest from that how strongly
    to compensate. ``fusion``/``denoise`` 0 means: not needed.
    Backlight is only detected from image parts outside the faces (dark skin alone is not backlight),
    plus the light ratio in the faces: if all faces are clearly lit from the front or the side,
    it is not backlight."""
    import numpy as np
    w, h = full.size
    side = 1600                                          # noise per pixel of the original: the center is enough
    box = (max(0, (w - side) // 2), max(0, (h - side) // 2), min(w, (w + side) // 2), min(h, (h + side) // 2))
    full_a = np.asarray(full.crop(box).convert("RGB"), dtype=np.float32)
    y = _luma(full_a)
    ycc_noise = noise_sigma(y)
    chroma = _chroma_noise(full_a)
    p = np.asarray(proxy.convert("RGB"), dtype=np.float32) / 255.0
    long = max(p.shape[:2])
    if long > ANALYZE:                                   # a smaller version is enough for deciding (fast)
        k = ANALYZE / long
        p = _resize(p, max(1, round(p.shape[1] * k)), max(1, round(p.shape[0] * k)))
    faces = [f for f in (faces or []) if f.get("score", 1) >= 0.8]
    keep = np.ones(p.shape[:2], bool)
    for f in faces:
        a0, a1, b0, b1 = _boxes(p.shape[:2], f, 0.3)
        keep[a0:a1, b0:b1] = False
    if keep.mean() < 0.2:                                # almost only face: take the whole image
        keep[:] = True
    py = _luma(p)
    dark = (py < 0.22) & keep
    bright = (py > 0.85) & keep
    lg = _log_gain(p)
    n = max(1, int(keep.sum()))
    lift = float(lg[dark].mean()) if dark.sum() > 0.005 * n else 0.0
    dark_share, bright_share = float(dark.sum()) / n, float(bright.sum()) / n
    light = face_light(p, faces)
    lit = bool(light) and min(light) >= 2.0              # all faces clearly lit from the front/side
    # Backlight: significant dark areas that the fusion would lift clearly, next to bright areas
    # (deliberately strict: dark clothing next to a bit of sky is not yet backlight, false alarms cost trust)
    backlit = dark_share >= 0.08 and bright_share >= 0.05 and lift >= 0.75 and not lit
    fusion = round(min(0.8, 0.45 + 0.4 * (lift - 0.75)), 2) if backlit else 0.0
    # Noise: visible from about 2.5 (luminance) or 1.5 (color, half size) on 0–255, especially after brightening
    level = max(ycc_noise / 2.5, chroma / 1.5)
    if backlit:                                          # brightened shadows get noisier by the brightening factor
        level *= 2.0 ** (0.5 * fusion * lift)
    denoise_s = round(min(0.9, 0.3 + 0.25 * (level - 1.0)), 2) if level >= 1.0 else 0.0
    return {"version": VERSION, "noise": round(ycc_noise, 2), "chromaNoise": round(chroma, 2),
            "dark": round(dark_share, 3), "bright": round(bright_share, 3), "lift": round(lift, 2),
            "faceLight": [round(v, 2) for v in light], "backlit": backlit, "fusion": fusion, "denoise": denoise_s}
