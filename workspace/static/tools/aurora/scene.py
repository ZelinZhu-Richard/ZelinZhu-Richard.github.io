"""The colour study for the aurora painting: an arctic night drawn flat-shaded in numpy.

A level pinhole camera stands on the sea ice (eye height `e` metres, focal length `f` px, horizon row `yh`), so
every feature on the ice gets its size and spacing from its distance. In the study:

- the sky: a deep indigo gradient, violet towards the horizon, with stars;
- the aurora: curtains of vertical rays hanging from a curved lower edge, splatted column by column, green at the
  hem and a little violet at the top; where a curtain folds back on itself it is brighter, as real ones are;
- low distant snow mountains on the horizon: soft massifs with eroded crests, lit on the slopes turned to the
  aurora, cut by gullies, softened by haze;
- the ice: a snow plain with wind-carved sastrugi and drifts, shaded by the aurora and the sky;
- a lead of open water (a screen-space band that narrows to the horizon), mirroring the sky and the aurora, with
  the reflection of its far ice wall and a few floating plates of ice;
- pressure ridges: piles of broken ice plates (ragged outlines, every size, tilted and up-ended, resting on the
  pile), projected and shaded, with snow banked at their foot;
- the polar bear (`bear.py`), with its soft shadow and a trail of prints behind it.

`build(name)` returns the study plus the maps the painter needs: a region label per pixel, where detail is
wanted, a preferred stroke angle and its weight, and the list of small light touches (stars, hems of light) that
are laid on last.
"""
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

import bear as bearmod

F32 = np.float32

# region labels
SKY, AUR, MOUNT, ICE, RIDGE, WATER, BEAR, FAR = range(8)
NAMES = ['sky', 'aurora', 'mountains', 'ice', 'ridge', 'water', 'bear', 'far ice']

# palette (display sRGB, 0..1)
SKY_TOP = (0.034, 0.031, 0.085)
SKY_MID = (0.062, 0.052, 0.140)
SKY_HOR = (0.150, 0.110, 0.250)
GREEN = (0.16, 0.92, 0.60)      # aurora hem, close to the site's #39f0a6
VIOLET = (0.40, 0.17, 0.72)     # aurora top fringe
SNOW_AMB = (0.120, 0.122, 0.255)
SNOW_KEY = (0.200, 0.380, 0.330)
WATER_DEEP = (0.008, 0.013, 0.034)

LAYOUTS = {
    'desktop': dict(
        W=2400, H=1500,
        cam=dict(f=3200.0, x0=1200.0, yh=960.0, e=1.75),
        # the words' box on a laptop (x < 46%, y < 88%): plain snow and sky behind it, every ridge right of it
        text=(0, 0, 1104, 1320),
        L=(0.50, 0.55, 0.67),
        # aurora curtains: lower-edge control points (screen px), ray length and brightness along them,
        # the lean of the rays, and how deeply the curtain folds
        curtains=[
            dict(pts=[(2580, 50), (2260, 165), (1990, 320), (1775, 510), (1655, 690), (1630, 830), (1690, 935)],
                 h=[250, 260, 240, 210, 170, 120, 55], I=[0.45, 0.85, 1.0, 1.0, 0.95, 0.70, 0.30],
                 tilt=-0.05, fold=34, seed=3),
            dict(pts=[(2540, 560), (2320, 650), (2110, 745), (1965, 845), (1915, 935)],
                 h=[150, 140, 115, 85, 45], I=[0.40, 0.55, 0.55, 0.42, 0.20], tilt=-0.03, fold=20, seed=5),
            dict(pts=[(2470, 872), (2240, 900), (2020, 925), (1850, 945)],
                 h=[60, 50, 40, 25], I=[0.22, 0.30, 0.25, 0.12], tilt=-0.02, fold=8, seed=7),
        ],
        glow_center=(1950, 620),
        mountains=[(-120, 30, 300), (240, 22, 170), (540, 36, 260), (880, 26, 190), (1160, 44, 280),
                   (1460, 66, 230), (1650, 92, 280), (1830, 64, 150), (2010, 116, 320), (2250, 90, 210),
                   (2440, 128, 280)],
        # lead of open water: far and near bank (screen polylines), meeting at the left tip
        lead_far=[(2460, 1024), (2200, 1028), (1950, 1022), (1700, 1017), (1450, 1004), (1200, 991),
                  (980, 980), (800, 971), (640, 965)],
        lead_near=[(2460, 1300), (2250, 1296), (2050, 1290), (1850, 1270), (1640, 1230), (1450, 1168),
                   (1250, 1100), (1050, 1037), (880, 995), (740, 975), (640, 965)],
        bear=dict(X=3.0, Z=14.0, yaw=0.35), bear_box=(1250, 990, 2360, 1500),
        ridges=[
            # low rubble along the foot of the picture, below the words
            dict(pts=[(-6.2, 12.6), (-3.8, 12.9), (-1.9, 14.2)], h=0.28, size=0.36, seed=21),
            # the far rubble beyond the lead, on the right
            dict(pts=[(8, 100), (16, 104), (26, 107), (42, 111), (62, 115)], h=1.6, size=1.2, seed=23),
            dict(pts=[(30, 175), (44, 178), (60, 182)], h=1.8, size=1.4, seed=24),
            # a small pile by the lead, between the words and the bear
            dict(pts=[(1.6, 30.0), (2.4, 30.4), (3.1, 31.2)], h=0.50, size=0.45, seed=26),
        ],
        floes=dict(n=14, seed=31),
        trail=dict(n=9, stride=0.62),
        stars=dict(n=900, seed=41),
    ),
    'phone': dict(
        W=1080, H=1920,
        cam=dict(f=3430.0, x0=540.0, yh=1205.0, e=2.24),
        text=(0, 0, 1080, 1056),
        L=(0.30, 0.55, 0.78),
        # one curtain sweeping up from the horizon on the left to high on the right, folding as it goes, and a
        # fainter one behind it (the column's night covers the sky above; the hush there is gentler than on a
        # laptop, so the arc keeps its height)
        curtains=[
            dict(pts=[(1190, 740), (1010, 850), (850, 950), (700, 1032), (540, 1092), (360, 1136), (180, 1164),
                      (-10, 1182)],
                 h=[250, 250, 235, 205, 165, 120, 80, 40], I=[0.45, 0.80, 1.0, 1.0, 0.90, 0.70, 0.45, 0.20],
                 tilt=-0.04, fold=22, seed=3),
            dict(pts=[(1190, 975), (960, 1048), (760, 1108), (560, 1148), (380, 1174)],
                 h=[140, 120, 100, 70, 40], I=[0.34, 0.44, 0.40, 0.28, 0.12], tilt=-0.03, fold=12, seed=5),
        ],
        hush=0.5,
        glow_center=(800, 1000),
        mountains=[(-60, 22, 160), (150, 30, 140), (330, 20, 110), (500, 36, 170), (700, 28, 130),
                   (860, 46, 170), (1060, 38, 160)],
        lead_far=[(1140, 1314), (900, 1318), (680, 1312), (460, 1294), (260, 1264), (120, 1238), (20, 1220),
                  (-60, 1212)],
        lead_near=[(1140, 1668), (900, 1660), (680, 1632), (480, 1574), (300, 1480), (160, 1366), (60, 1272),
                   (-60, 1212)],
        bear=dict(X=0.35, Z=16.5, yaw=0.35), bear_box=(0, 1360, 1080, 1920),
        ridges=[
            dict(pts=[(-2.7, 11.0), (-1.9, 11.2), (-1.4, 11.8)], h=0.5, size=0.45, seed=21),
            dict(pts=[(-3, 70), (2, 75), (8, 78), (16, 82)], h=1.6, size=1.2, seed=23),
            dict(pts=[(-2.9, 27.5), (-4.4, 36.0), (-6.4, 48.0), (-9.6, 66.0), (-14.5, 98.0)], h=0.42, size=0.42,
                 seed=28),
        ],
        floes=dict(n=9, seed=31),
        trail=dict(n=8, stride=0.62),
        stars=dict(n=500, seed=41),
    ),
}


# ---------------------------------------------------------------- noise
def _lattice(seed, n=256):
    rng = np.random.default_rng(seed)
    return rng.random((n, n)).astype(F32)


def vnoise(x, y, seed=0):
    """Smooth value noise on an arbitrary float grid (period 256)."""
    T = _lattice(seed)
    xi = np.floor(x).astype(np.int64)
    yi = np.floor(y).astype(np.int64)
    fx = (x - xi).astype(F32)
    fy = (y - yi).astype(F32)
    fx = fx * fx * (3 - 2 * fx)
    fy = fy * fy * (3 - 2 * fy)
    x0, x1 = xi & 255, (xi + 1) & 255
    y0, y1 = yi & 255, (yi + 1) & 255
    a = T[y0, x0] * (1 - fx) + T[y0, x1] * fx
    b = T[y1, x0] * (1 - fx) + T[y1, x1] * fx
    return a * (1 - fy) + b * fy


def fbm(x, y, seed=0, octaves=4, gain=0.5):
    s, a, norm = 0.0, 1.0, 0.0
    for o in range(octaves):
        s = s + a * vnoise(x * (2 ** o), y * (2 ** o), seed + 17 * o)
        norm += a
        a *= gain
    return s / norm


def noise1(t, seed=0):
    return vnoise(np.asarray(t, F32), np.zeros_like(np.asarray(t, F32)) + 0.37 * seed + 3.1, seed)


def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    a = np.asarray(a, F32)
    b = np.asarray(b, F32)
    t = np.asarray(t, F32)
    if t.ndim and t.shape[-1] != 3:
        t = t[..., None]
    return a * (1 - t) + b * t


def _spline(pts, n):
    """Catmull-Rom through the points, n samples."""
    P = np.asarray(pts, F32)
    P = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    segs = len(P) - 3
    t = np.linspace(0, segs, n, endpoint=False)
    i = np.minimum(t.astype(int), segs - 1)
    u = (t - i)[:, None]
    p0, p1, p2, p3 = P[i], P[i + 1], P[i + 2], P[i + 3]
    return 0.5 * ((2 * p1) + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u ** 2 +
                  (-p0 + 3 * p1 - 3 * p2 + p3) * u ** 3), t / segs


def _interp_ctrl(vals, tt):
    v = np.asarray(vals, F32)
    xs = np.linspace(0, 1, len(v))
    return np.interp(tt, xs, v).astype(F32)


# ---------------------------------------------------------------- sky and aurora
def sky_base(lay, ys, xs):
    yh = lay['cam']['yh']
    yn = np.clip(ys / yh, 0, 1.3)
    c = mix(SKY_TOP, SKY_MID, smooth(0.0, 0.70, yn))
    c = mix(c, SKY_HOR, smooth(0.55, 1.0, yn) ** 1.4)
    # a slow, broad unevenness: thin high haze
    n = fbm(xs / 420.0, ys / 160.0, seed=5, octaves=3) - 0.5
    c = c * (1 + 0.10 * n[..., None])
    return c


def aurora(lay, H, W, paths=None):
    """Emission of the curtains: returns (green, violet, hem) intensity maps, unbounded. If `paths` is a list, each
    curtain's folded hem (points, ray lengths, brightness) is appended to it (for the sketch and the shimmer)."""
    G = np.zeros((H, W), F32)
    V = np.zeros((H, W), F32)
    hem = np.zeros((H, W), F32)
    for cur in lay['curtains']:
        n = 9000
        P, tt = _spline(cur['pts'], n)
        seed = cur['seed']
        seg = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))].astype(F32)
        s = seg
        # folds: the hem wanders sideways, so in places it doubles back and is seen edge-on
        A = cur['fold']
        # (irregular: smooth noise, never a sine, so the edge-on folds are not evenly spaced)
        fold = A * (1.3 * (noise1(s / 85.0, seed + 11) - 0.5) + 0.6 * (noise1(s / 29.0, seed + 12) - 0.5)) * \
            (0.5 + noise1(s / 300.0, seed + 9)) * 2.0
        P[:, 0] = P[:, 0] + fold
        h = _interp_ctrl(cur['h'], tt)
        I = _interp_ctrl(cur['I'], tt)
        # where the hem doubles back, many rays stand in one column: keep such a fold bright, but not a pillar
        # (its rays no taller and its glow no stronger than about half again its neighbours')
        cnt = np.histogram(P[:, 0], bins=W, range=(0, W))[0].astype(F32)
        cnt = ndi.gaussian_filter1d(cnt, 4.0)
        med = float(np.median(cnt[cnt > 0.05])) if (cnt > 0.05).any() else 1.0
        dens = cnt[np.clip(P[:, 0].astype(int), 0, W - 1)] / max(med, 1e-3)
        crowd = np.maximum(dens - 1.0, 0)
        h = h / (1 + 0.35 * crowd)
        I = I / (1 + 0.20 * crowd)
        # rays: fine striations, a few bright bundles, slow surges of brightness along the curtain
        stri = 0.5 * noise1(s / 4.5, seed) + 0.3 * noise1(s / 12.0, seed + 1) + 0.2 * noise1(s / 37.0, seed + 2)
        stri = np.clip((stri - 0.28) / 0.5, 0, 1) ** 1.7
        surge = noise1(s / 150.0, seed + 3)
        I = I * (0.42 + 0.80 * stri) * (0.55 + 0.9 * surge)
        # ray length: ragged tops, the brightest rays reaching highest
        h = h * (0.60 + 0.32 * noise1(s / 9.0, seed + 4) + 0.22 * stri + 0.30 * noise1(s / 75.0, seed + 6) ** 2 +
                 0.12 * noise1(s / 3.0, seed + 8))
        ds = np.gradient(s).astype(F32)
        wdep = I * ds * 1.25
        P[:, 1] += 4 * (noise1(s / 70.0, seed + 5) - 0.5)
        if paths is not None:
            paths.append(dict(P=P.copy(), h=h.copy(), I=I.copy(), tilt=cur['tilt']))
        for k in range(n):
            x0, yl, hk, wk = P[k, 0], P[k, 1], h[k], wdep[k]
            if wk <= 1e-4 or hk < 3:
                continue
            top = int(max(0, yl - hk * 2.0))
            bot = int(min(H - 1, yl + 14))
            if bot <= top:
                continue
            ys = np.arange(top, bot + 1, dtype=F32)
            sv = (yl - ys) / hk
            below = np.exp(np.minimum(sv, 0) * hk / 9.0)
            rise = np.clip(sv * hk / 3.0, 0, 1)
            pg = np.where(sv >= 0, rise * (0.85 * np.exp(-sv * 2.3) + 0.15 * np.exp(-sv * 1.3)), below * 0.5)
            pv = np.where(sv >= 0, smooth(0.40, 1.05, sv) * np.exp(-np.maximum(sv - 1.05, 0) * 1.8), 0)
            ph = np.where(sv >= 0, rise * np.exp(-sv * 10.0), below)
            xs = x0 + (yl - ys) * cur['tilt']
            xi = np.floor(xs).astype(np.int64)
            fr = (xs - xi).astype(F32)
            ok = (xi >= 0) & (xi < W - 1)
            if not ok.any():
                continue
            yi = ys.astype(np.int64)[ok]
            xi, fr = xi[ok], fr[ok]
            for arr, prof, kk in ((G, pg[ok] + 0.45 * ph[ok], 1.0), (V, pv[ok], 0.15), (hem, ph[ok], 1.0)):
                arr[yi, xi] += prof * wk * kk * (1 - fr)
                arr[yi, xi + 1] += prof * wk * kk * fr
    G = ndi.gaussian_filter(G, (1.5, 1.3))
    V = ndi.gaussian_filter(V, (4.0, 2.2))
    hem = ndi.gaussian_filter(hem, (1.0, 1.0))
    return G, V, hem


def compose_sky(lay, ys, xs, G, V):
    base = sky_base(lay, ys, xs)
    H, W = G.shape
    glow = 0.8 * ndi.gaussian_filter(G, 28) + ndi.gaussian_filter(G, 90) + 0.6 * ndi.gaussian_filter(G, 220)
    glow_v = ndi.gaussian_filter(V, 90)
    # emission -> colour, soft-clipped
    g = 1 - np.exp(-0.95 * G)
    v = 1 - np.exp(-1.0 * V)
    em = (g[..., None] * np.asarray(GREEN, F32) * (1 - 0.35 * v[..., None]) + v[..., None] * np.asarray(VIOLET, F32) * 0.7)
    # the hottest hem goes paler and a touch cyan, never white
    em += (np.clip(G - 1.6, 0, None) * 0.06)[..., None] * np.asarray([0.6, 0.4, 0.5], F32)
    gl = (0.11 * glow)[..., None] * np.asarray([0.06, 0.32, 0.26], F32) + \
        (0.10 * glow_v)[..., None] * np.asarray([0.22, 0.10, 0.36], F32)
    c = base + gl
    c = 1 - (1 - c) * (1 - np.clip(em, 0, 1))
    return np.clip(c, 0, 1)


def mountains(lay, ys, xs, sky):
    """Low snow mountains on the horizon: soft massifs with eroded, ridged crests (no triangles), shaded by their
    slope towards the aurora and by gullies running down them. Returns their colour, coverage and top line."""
    W = lay['W']
    yh = lay['cam']['yh']
    x = np.arange(W, dtype=F32)
    pk = np.asarray(lay['mountains'], F32)
    rng = np.random.default_rng(7)
    hts = np.zeros((len(pk), W), F32)
    for i, (cx, ph, hw) in enumerate(pk):
        asym = rng.uniform(0.7, 1.3)
        hwx = np.where(x < cx, hw * asym, hw / asym)
        t = (x - cx) / hwx
        bell = np.exp(-2.4 * t * t) * (1 - 0.15 * np.abs(t))
        # an eroded crest: ridged noise along it, stronger near the summit
        rid = 1 - np.abs(fbm(x / (hw * 0.22), np.zeros_like(x) + i * 3.1, seed=13 + i, octaves=3) - 0.5) * 2
        hts[i] = ph * np.clip(bell, 0, None) * (0.72 + 0.40 * rid * np.clip(bell * 1.6, 0, 1))
    hmax = hts.max(0)
    jag = fbm(x / 5.0, np.zeros_like(x) + 2.0, seed=9, octaves=3) - 0.5
    hmax = hmax + 4.0 * jag * np.clip(hmax / 30, 0, 1)
    hmax = np.maximum(hmax, 3.0 + 3 * fbm(x / 80.0, np.zeros_like(x), seed=10))
    top = yh - hmax
    cov = np.clip(ys - top[None, :] + 0.5, 0, 1) * (ys <= yh + 1)
    depth = ys - top[None, :]
    # the slope of the crest seen from the side: faces where it falls to the right look at the aurora
    slope = np.gradient(ndi.gaussian_filter1d(hmax, 5.0))
    fall = np.clip(depth / np.maximum(hmax[None, :], 1), 0, 1)
    gully = fbm(xs / 13.0 + ys / 60.0, ys / 26.0, seed=11, octaves=3) - 0.5
    face = -slope[None, :] * (1.0 - 0.6 * fall) * 1.4 + gully * 0.6 + 0.08
    lit = smooth(-0.45, 0.55, face)
    lit = lit * (0.88 + 0.24 * (fbm(xs / 16.0, ys / 26.0, seed=12, octaves=2) - 0.5))
    gx, gy = lay['glow_center']
    near = np.exp(-((xs - gx) ** 2) / (2 * (0.30 * W) ** 2))
    shade_c = np.asarray((0.085, 0.080, 0.170), F32)
    lit_c = np.asarray((0.19, 0.29, 0.33), F32)
    col = mix(shade_c, lit_c, lit * (0.35 + 0.65 * near))
    # haze: the mountains sink into the sky towards their foot
    hz = np.clip(depth / np.maximum(hmax[None, :], 1), 0, 1)
    col = mix(col, sky, 0.25 + 0.55 * hz ** 1.3)
    return col, cov, top


# ---------------------------------------------------------------- the ice
def ground_coords(lay, ys, xs):
    c = lay['cam']
    dy = np.maximum(ys - c['yh'], 0.35)
    Z = c['f'] * c['e'] / dy
    X = (xs - c['x0']) * Z / c['f']
    return X, Z


def snow_height(X, Z, dZ, seed=0):
    """Drifts (long and low) and sastrugi (wind ripples), each faded out where a pixel row spans more ice
    than its wavelength, so nothing aliases into stripes."""
    wd = np.clip(1.6 - dZ / 3.0, 0, 1)
    wn = np.clip(1.5 - dZ / 0.7, 0, 1)
    ws = np.clip(1.4 - dZ / 0.25, 0, 1)
    d = fbm(X / 18.0, Z / 7.0, seed=seed + 1, octaves=3) * 0.45 * wd
    # near drifts: long low waves across the view, with sharp wind-cut crests
    nd = fbm(X / 4.5, Z / 2.0, seed=seed + 3, octaves=2)
    nd = np.abs(nd - 0.5) * 2
    n = (1 - nd) ** 2 * 0.24 * wn * (0.4 + 0.8 * fbm(X / 9.0, Z / 5.0, seed=seed + 4, octaves=2))
    s = fbm(X / 3.5, Z / 0.9, seed=seed + 2, octaves=2) * 0.13 * ws
    return d + n + s


def snow_shade(lay, X, Z, ys, xs):
    L = np.asarray(lay['L'], F32)
    L = L / np.linalg.norm(L)
    c = lay['cam']
    dZ = Z * Z / (c['f'] * c['e'])  # metres of ice per pixel row
    e = 0.05
    h0 = snow_height(X, Z, dZ)
    hx = snow_height(X + e, Z, dZ)
    hz = snow_height(X, Z + e, dZ)
    dhx = (hx - h0) / e
    dhz = (hz - h0) / e
    n = np.stack([-dhx, np.ones_like(dhx), -dhz], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    ndl = np.clip(n @ L, 0, None)
    rel = ndl / float(L[1])
    W = lay['W']
    gx, _ = lay['glow_center']
    side = 0.40 + 0.60 * np.exp(-((xs - gx) ** 2) / (2 * (0.40 * W) ** 2))
    far = 0.75 + 0.45 * smooth(12.0, 120.0, Z)
    key = np.clip(rel, 0, 2.0) * side * far
    amb = 0.80 + 0.20 * n[..., 1]
    # broad unevenness in the snow's value: wind-packed and soft patches
    patch = fbm(X / 30.0, Z / 12.0, seed=61, octaves=2) - 0.5
    col = np.asarray(SNOW_AMB, F32) * amb[..., None] + np.asarray(SNOW_KEY, F32) * (0.62 * key)[..., None]
    col = col * (1 + 0.24 * patch[..., None])
    return col, h0


def haze(lay, col, Z, ys, xs, sky_h):
    # distance fades the ice into the horizon colour; the near foreground darkens a little
    t = 1 - np.exp(-Z / 160.0)
    col = mix(col, sky_h * 1.15 + np.asarray((0.01, 0.03, 0.03), F32), 0.80 * t)
    H = lay['H']
    yh = lay['cam']['yh']
    fg = smooth(0.55, 1.0, (ys - yh) / (H - yh))
    return col * (1 - 0.30 * fg)[..., None]


def poly_mask(W, H, poly, ss=2):
    im = Image.new('L', (W * ss, H * ss), 0)
    ImageDraw.Draw(im).polygon([(x * ss, y * ss) for x, y in poly], fill=255)
    a = np.asarray(im, F32) / 255.0
    return a.reshape(H, ss, W, ss).mean((1, 3))


def lead_mask(lay, seed=3):
    W, H = lay['W'], lay['H']
    far = np.asarray(lay['lead_far'], F32)
    near = np.asarray(lay['lead_near'], F32)
    fs, _ = _spline(far, 1800)
    ns, _ = _spline(near, 1800)
    yh = lay['cam']['yh']
    # jag the banks: amplitude shrinks with distance (closer to the horizon)
    def jag(P, sd):
        d = np.clip((P[:, 1] - yh) / (H - yh), 0, 1)
        d = np.maximum(d, 0.18)
        n1 = noise1(P[:, 0] / 22.0, sd) - 0.5
        n2 = noise1(P[:, 0] / 7.0, sd + 1) - 0.5
        n3 = noise1(P[:, 0] / 2.6, sd + 2) - 0.5
        Q = P.copy()
        Q[:, 1] += (n1 * 26 + n2 * 9 + n3 * 4) * d
        return Q
    fs = jag(fs, seed)
    ns = jag(ns, seed + 5)
    poly = [tuple(p) for p in fs] + [tuple(p) for p in ns[::-1]]
    return poly_mask(W, H, poly), fs, ns


# ---------------------------------------------------------------- pressure ridges (boxes)
def _rot(ax, ay, az):
    cx, sx = np.cos(ax), np.sin(ax)
    cy, sy = np.cos(ay), np.sin(ay)
    cz, sz = np.cos(az), np.sin(az)
    Rx = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    Ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    Rz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return Ry @ Rx @ Rz


def _ridge_path(rd, step):
    pts = np.asarray(rd['pts'], F32)
    seg = np.linalg.norm(np.diff(pts, axis=0), axis=1)
    cum = np.r_[0, np.cumsum(seg)]
    total = float(cum[-1])
    ss = np.arange(0, total + 1e-6, step)
    out = []
    for s in ss:
        k = min(int(np.searchsorted(cum, s, side='right') - 1), len(seg) - 1)
        u = (s - cum[k]) / seg[k]
        P = pts[k] + (pts[k + 1] - pts[k]) * u
        tdir = (pts[k + 1] - pts[k]) / seg[k]
        out.append((s / total, P, tdir))
    return out


def ridge_blocks(lay, rd):
    """Slabs of broken sea ice piled along the ridge line: thin plates with ragged outlines, of every size (a few big
    ones, many small), rafted, tilted and up-ended every way."""
    rng = np.random.default_rng(rd['seed'])
    sz = rd['size']
    blocks = []
    for u, P, tdir in _ridge_path(rd, sz * 0.48):
        nrm = np.array([-tdir[1], tdir[0]])
        env = np.sin(np.pi * np.clip(u, 0.03, 0.97)) ** 0.7 * (0.70 + 0.6 * rng.random())
        for _ in range(int(rng.integers(1, 4))):
            k = min(2.2, 0.50 + 0.38 * rng.pareto(2.4))
            a = sz * k * rng.uniform(0.75, 1.35)   # length
            c = sz * k * rng.uniform(0.45, 0.95)   # width
            b = sz * rng.uniform(0.10, 0.22)       # thickness: plates, never cubes
            off = rng.normal(0, 0.34 * sz)
            hgt = rd['h'] * env * rng.uniform(0.25, 1.0)
            ctr = np.array([P[0] + nrm[0] * off, hgt - 0.22 * a * rng.uniform(0.2, 0.9), P[1] + nrm[1] * off])
            R = _rot(rng.uniform(-1.35, 1.35), -np.arctan2(tdir[1], tdir[0]) + rng.uniform(-0.9, 0.9),
                     rng.uniform(-1.25, 1.25))
            n = int(rng.integers(5, 8))
            th = np.sort((np.linspace(0, 2 * np.pi, n, endpoint=False) + rng.uniform(-0.35, 0.35, n)) % (2 * np.pi))
            rr = rng.uniform(0.72, 1.05, n)
            outline = np.stack([np.cos(th) * rr * a / 2, np.sin(th) * rr * c / 2], 1)
            blocks.append((ctr, outline, b / 2, R, float(rng.uniform(0.86, 1.08))))
    return blocks


def ridge_mound(lay, rd):
    """The snow the wind has packed into the ridge: a long low mound, its face to the camera as quads."""
    rng = np.random.default_rng(rd['seed'] + 100)
    quads = []
    path = _ridge_path(rd, rd['size'] * 0.5)
    prev = None
    for u, P, tdir in path:
        nrm = np.array([-tdir[1], tdir[0]])
        if nrm[1] > 0:  # face the camera (towards smaller Z)
            nrm = -nrm
        env = np.sin(np.pi * np.clip(u, 0.0, 1.0)) ** 0.8
        hm = rd['h'] * 0.66 * env * (0.55 + 0.9 * float(noise1(u * 9.0, rd['seed'])))
        w = rd['h'] * 1.5 * (0.4 + 0.6 * env) * rng.uniform(0.85, 1.15)
        top = np.array([P[0], hm, P[1]])
        base = np.array([P[0] + nrm[0] * w, 0.0, P[1] + nrm[1] * w])
        if prev is not None:
            quads.append((prev[0], top, base, prev[1], nrm, hm, w))
        prev = (top, base)
    return quads


def draw_ridges(lay, ss=2):
    W, H = lay['W'], lay['H']
    c = lay['cam']
    f, x0, yh, e = c['f'], c['x0'], c['yh'], c['e']
    L = np.asarray(lay['L'], F32)
    L = L / np.linalg.norm(L)
    camp = np.array([0, e, 0], F32)
    amb = np.asarray((0.19, 0.215, 0.33), F32)
    key = np.asarray((0.26, 0.46, 0.39), F32)
    rng = np.random.default_rng(99)

    def proj(q):
        return x0 + f * q[:, 0] / q[:, 2], yh - f * (q[:, 1] - e) / q[:, 2]

    faces = []
    for rd in lay['ridges']:
        for (t0, t1, b1, b0, nrm, hm, w) in ridge_mound(lay, rd):
            q = np.array([t0, t1, b1, b0], F32)
            if (q[:, 2] < 1.0).any():
                continue
            n = np.array([nrm[0] * hm, w, nrm[1] * hm], F32)
            n /= np.linalg.norm(n)
            ndl = max(float(n @ L), 0.0)
            col = np.asarray((0.95, 0.96, 1.0), F32) * (amb * (0.75 + 0.25 * n[1]) + key * ndl * 0.8)
            sx, sy = proj(q)
            dist = float(np.linalg.norm(q.mean(0) - camp)) + 0.5
            faces.append((dist, list(zip(sx, sy)), np.clip(col, 0, 1), 0.0, float(q[:, 2].mean()), 'mound'))
        for ctr, outline, hb, R, tone in ridge_blocks(lay, rd):
            n_ = len(outline)
            jit = rng.uniform(-0.25, 0.25, n_) * hb
            top = np.stack([outline[:, 0], np.full(n_, hb) + jit, outline[:, 1]], 1)
            bot = np.stack([outline[:, 0], np.full(n_, -hb) + jit * 0.5, outline[:, 1]], 1)
            Vt = top @ R.T + ctr[None, :]
            Vb = bot @ R.T + ctr[None, :]
            # nothing floats: each plate rests on the pile, its lowest corner on the snow or a little sunk in it
            # (some higher up, leaning on the ones below)
            rest = rd['h'] * rng.uniform(-0.18, 0.42) * rng.random() ** 0.5
            drop = min(Vt[:, 1].min(), Vb[:, 1].min()) - rest
            Vt[:, 1] -= drop
            Vb[:, 1] -= drop
            polys = [(Vt, R @ np.array([0, 1, 0], F32)), (Vb[::-1], R @ np.array([0, -1, 0], F32))]
            for i in range(n_):
                j = (i + 1) % n_
                q = np.array([Vb[i], Vb[j], Vt[j], Vt[i]])
                ed = outline[j] - outline[i]
                nl = np.array([ed[1], 0, -ed[0]], F32)
                nl /= np.linalg.norm(nl) + 1e-9
                polys.append((q, R @ nl))
            # fractured ice is blue-green and glassy; snow lies on whatever faces up
            ice_alb = np.asarray((0.50, 0.73, 0.82), F32) * tone
            for q, n in polys:
                fc = q.mean(0)
                n = n / (np.linalg.norm(n) + 1e-9)
                if np.dot(n, camp - fc) <= 0:
                    continue
                if (q[:, 2] < 1.0).any():
                    continue
                sx, sy = proj(q)
                ndl = max(float(n @ L), 0.0)
                up = float(n[1])
                snowy = np.clip((up - 0.15) / 0.45, 0, 1)
                alb = mix(ice_alb, (0.95, 0.96, 1.0), snowy)
                col = np.clip(alb * (amb * (0.80 + 0.35 * up) + key * ndl), 0, 1) * rng.uniform(0.93, 1.05)
                dist = float(np.linalg.norm(fc - camp))
                faces.append((dist, list(zip(sx, sy)), col, ndl, float(fc[2]), 'slab'))
    faces.sort(key=lambda t: -t[0])
    img = Image.new('RGB', (W * ss, H * ss), (0, 0, 0))
    msk = Image.new('L', (W * ss, H * ss), 0)
    dr = ImageDraw.Draw(img)
    dm = ImageDraw.Draw(msk)
    for dist, poly, col, ndl, z, kind in faces:
        p2 = [(x * ss, y * ss) for x, y in poly]
        dr.polygon(p2, fill=tuple(int(v * 255 + 0.5) for v in col))
        dm.polygon(p2, fill=255)
        if kind == 'slab' and ndl > 0.45:
            # the top edge turned to the aurora catches a thin hem of light (only where it lies near level)
            top2 = sorted(p2, key=lambda p: p[1])[:2]
            if abs(top2[0][1] - top2[1][1]) < 0.6 * abs(top2[0][0] - top2[1][0]):
                lc = tuple(int(min(1, v * 1.12 + 0.02) * 255) for v in col)
                wpx = max(1, int(round(ss * 1.0 * min(1.0, 16.0 / max(z, 1.0)))))
                dr.line(top2, fill=lc, width=wpx)
    a = np.asarray(img, F32) / 255.0
    m = np.asarray(msk, F32) / 255.0
    col = a.reshape(H, ss, W, ss, 3).mean((1, 3))
    cov = m.reshape(H, ss, W, ss).mean((1, 3))
    col = col / np.maximum(cov[..., None], 1e-4)
    # the faces, far to near, in picture pixels (the sketch draws their outlines)
    outlines = [(poly, kind, float(ndl), float(z)) for dist, poly, c_, ndl, z, kind in faces]
    return col, cov, outlines


# ---------------------------------------------------------------- build
def build(name, actors=True):
    """The study and the painter's maps. actors=False leaves out the polar bear, its shadow and its trail of prints
    (the plate the page animates its own bears on); every other pixel and random choice is the same."""
    lay = LAYOUTS[name]
    W, H = lay['W'], lay['H']
    cam = lay['cam']
    yh = cam['yh']
    ys, xs = np.mgrid[0:H, 0:W].astype(F32)
    ys = ys + 0.5
    xs = xs + 0.5

    tx0, ty0, tx1, ty1 = lay['text']
    calm = np.zeros((H, W), F32)
    calm[ty0:ty1, tx0:tx1] = 1
    calm = ndi.gaussian_filter(calm, 40)

    # sky with aurora; it fades out where the words will be
    paths = []
    G, V, hem = aurora(lay, H, W, paths)
    hush = np.zeros((H, W), F32)
    hush[ty0:max(ty0, ty1 - 50), tx0:tx1] = 1
    hush = ndi.gaussian_filter(hush, 55)
    k_hush = lay.get('hush', 0.85)
    G *= 1 - k_hush * hush
    V *= 1 - k_hush * hush
    hem *= 1 - k_hush * hush
    sky = compose_sky(lay, ys, xs, G, V)
    label = np.full((H, W), SKY, np.int32)
    aur_w = np.clip(1 - np.exp(-1.2 * G), 0, 1)
    label[aur_w > 0.22] = AUR

    # mountains
    mcol, mcov, mtop = mountains(lay, ys, xs, sky)
    img = mix(sky, mcol, mcov)
    label[mcov > 0.5] = MOUNT

    # the horizon colour row, used for haze on the ice
    sky_h = sky[int(yh) - 2][None, :, :]
    sky_h = ndi.gaussian_filter(sky_h, (0, 40, 0))
    sky_h = np.broadcast_to(sky_h, (H, W, 3))

    # ice
    below = ys > yh
    X, Z = ground_coords(lay, ys, xs)
    scol, sh = snow_shade(lay, X, Z, ys, xs)
    scol = haze(lay, scol, Z, ys, xs, sky_h)
    hband = smooth(yh - 0.5, yh + 1.5, ys)
    img = mix(img, scol, hband * (1 - mcov * (ys < yh)))
    label[below & (label != MOUNT)] = ICE
    bx0, by0, bx1, by1 = lay['bear_box']
    fx, fy = 0.5 * (bx0 + bx1), 0.5 * (by0 + by1)
    rr = np.hypot((xs - fx) / W, (ys - fy) / H)
    focus = 1 - 0.20 * smooth(0.18, 0.75, rr) * smooth(yh, yh + 60, ys)
    img = img * focus[..., None]

    # the lead: water, with the far ice wall and its reflection
    wm, fs, ns = lead_mask(lay)
    mirror_y = np.clip(2 * yh - ys, 0, yh - 1)
    yi = mirror_y.astype(np.int32)
    # ripples: sample the mirrored sky a little off, and smear it along the vertical
    rip = (fbm(xs / 3.0, ys / 1.2, seed=51, octaves=2) - 0.5)
    rip2 = (fbm(xs / 26.0, ys / 3.0, seed=52, octaves=3) - 0.5)
    sx_off = np.clip(xs + rip * 6 + rip2 * 10, 0, W - 1).astype(np.int32)
    refl_src = img.copy()
    refl_src = ndi.gaussian_filter(refl_src, (4.0, 1.5, 0))
    rsamp = refl_src[np.clip(yi + (rip2 * 14).astype(np.int32), 0, int(yh) - 1), sx_off]
    depth = np.clip((ys - yh) / (H - yh), 0, 1)
    fres = 0.78 - 0.42 * smooth(0, 1, depth * 2.0)
    wcol = np.asarray(WATER_DEEP, F32) + rsamp * fres[..., None]
    # broken horizontal ripple bands: a little lighter and darker
    band = fbm(xs / 40.0, ys / (0.9 + 2.5 * depth), seed=53, octaves=3) - 0.5
    wcol = wcol * (1 + 0.65 * band[..., None])
    # the far ice wall and its mirror: a dark band under the far bank
    fsy = np.interp(xs[0], fs[:, 0], fs[:, 1]).astype(F32)
    wall_px = 0.32 * cam['f'] / np.maximum(cam['f'] * cam['e'] / np.maximum(fsy - yh, 0.5), 1)
    dfar = ys - fsy[None, :]
    wall = (dfar >= 0) & (dfar < wall_px[None, :] * 1.0)
    wall_ref = (dfar >= wall_px[None, :]) & (dfar < wall_px[None, :] * 2.6)
    wall_col = np.asarray((0.10, 0.20, 0.27), F32) * (1 + 0.5 * (fbm(xs / 5.0, ys, seed=54, octaves=2)
                                                                    [..., None] - 0.5))
    wcol = np.where(wall[..., None], wall_col, wcol)
    wcol = np.where(wall_ref[..., None], wcol * 0.35 + 0.02, wcol)
    img = mix(img, wcol, wm)
    label[wm > 0.5] = WATER
    lip = np.clip(ndi.shift(wm, (-2, 0), order=1) - wm, 0, 1) * (ys > yh + 4)
    lip = ndi.gaussian_filter(lip, 0.8)
    img = img + lip[..., None] * np.asarray((0.05, 0.10, 0.09), F32)

    # floating plates of ice in the lead
    rng = np.random.default_rng(lay['floes']['seed'])
    fl = []
    for _ in range(lay['floes']['n']):
        x = rng.uniform(fs[:, 0].min(), W)
        yt = np.interp(x, fs[:, 0], fs[:, 1])
        yb = np.interp(x, ns[::-1, 0], ns[::-1, 1]) if ns[0, 0] > ns[-1, 0] else np.interp(x, ns[:, 0], ns[:, 1])
        if yb - yt < 6:
            continue
        # crowd the plates along both banks
        t = rng.beta(0.35, 0.35)
        y = yt + (yb - yt) * (0.08 + 0.84 * t)
        Zf = cam['f'] * cam['e'] / max(y - yh, 0.5)
        r = rng.uniform(0.30, 0.80) * cam['f'] / Zf
        fl.append((x, y, r, r * rng.uniform(0.10, 0.22) * (1 + (y - yh) / (H - yh)), rng.uniform(-0.15, 0.15)))
    fm = np.zeros((H, W), F32)
    for (x, y, rx, ry, a) in fl:
        poly = []
        k = rng.integers(6, 10)
        for j in range(k):
            ang = 2 * np.pi * j / k + rng.uniform(-0.2, 0.2)
            rr = rng.uniform(0.7, 1.1)
            poly.append((x + np.cos(ang) * rx * rr, y + np.sin(ang) * ry * rr + np.cos(ang) * rx * a))
        x0_, x1_ = int(max(0, x - rx - 3)), int(min(W, x + rx + 4))
        y0_, y1_ = int(max(0, y - ry - 3)), int(min(H, y + ry + 4))
        if x1_ <= x0_ or y1_ <= y0_:
            continue
        sub = poly_mask(x1_ - x0_, y1_ - y0_, [(px - x0_, py - y0_) for px, py in poly])
        fm[y0_:y1_, x0_:x1_] = np.maximum(fm[y0_:y1_, x0_:x1_], sub)
    fm *= (wm > 0.5)
    fcol = scol * 0.70 + np.asarray((0.0, 0.015, 0.02), F32)
    img = mix(img, fcol, fm)
    label[fm > 0.5] = FAR

    # pressure ridges
    rcol, rcov, ridge_faces = draw_ridges(lay)
    # snow banked at the foot of each ridge: a soft skirt just below the blocks
    skirt = ndi.gaussian_filter(np.clip(ndi.shift(rcov, (3, 0), order=0) - rcov, 0, 1), 2.0)
    img = img * (1 - 0.15 * skirt[..., None])
    img = mix(img, rcol, rcov)
    label[rcov > 0.5] = RIDGE

    # far ice: the band between the lead and the horizon reads as its own region
    far_ice = (label == ICE) & (ys < fsy[None, :]) & (ys > yh)
    label[far_ice] = FAR

    # the bear (left out of the plate the page animates on: actors=False)
    bp = lay['bear']
    fur = np.zeros((H, W), F32)
    bear_cov = np.zeros((H, W), F32)
    bear_dark = np.zeros((H, W), F32)
    bear_ground = np.ones((H, W), F32)
    # cream-white fur in a cold night: the aurora's green as the key, a cool grey-blue sky and fill (not violet),
    # snow's bounce from below; a firm shadow on the ice under it, so it stands on the ice
    light = dict(L=lay['L'], key=(0.66, 0.92, 0.70), sky=(0.19, 0.22, 0.31), fill=(0.27, 0.30, 0.38),
                 bounce=(0.21, 0.25, 0.32), albedo=(0.98, 0.94, 0.82), rim=(0.40, 0.85, 0.62), cast=0.50,
                 ground_k=1.3)
    if actors:
        br = bearmod.render(cam, bp, light, W, H, lay['bear_box'], ss=2)
        x0b, y0b, x1b, y1b = br['box']
        sl = (slice(y0b, y1b), slice(x0b, x1b))
        gr = br['ground']
        blk = img[sl]
        lab = label[sl]
        groundish = np.isin(lab, [ICE, FAR, RIDGE])
        blk = np.where(groundish[..., None], blk * gr[..., None], blk)
        blk = mix(blk, br['col'], br['cov'])
        img[sl] = blk
        lab[br['cov'] > 0.5] = BEAR
        label[sl] = lab
        fur[sl] = br['fur']
        bear_cov[sl] = br['cov']
        bear_dark[sl] = br['dark']
        bear_ground[sl] = gr

    # the trail of prints behind the bear
    trail_mask = np.zeros((H, W), F32)
    psi = bp['yaw']
    back = np.array([np.cos(psi), np.sin(psi)])  # world (X, Z) direction behind the bear
    side = np.array([-back[1], back[0]])
    f, x0c, e = cam['f'], cam['x0'], cam['e']
    for i in range(lay['trail']['n'] if actors else 0):
        dist = 1.25 + i * lay['trail']['stride']
        off = 0.17 * (1 if i % 2 else -1)
        Xp = bp['X'] + back[0] * dist + side[0] * off
        Zp = bp['Z'] + back[1] * dist + side[1] * off
        sx = x0c + f * Xp / Zp
        sy = yh + f * e / Zp
        rx = 0.15 * f / Zp
        ry = rx * (e / Zp) * 1.7
        x0_, x1_ = int(max(0, sx - rx - 3)), int(min(W, sx + rx + 4))
        y0_, y1_ = int(max(0, sy - ry - 3)), int(min(H, sy + ry + 4))
        if x1_ <= x0_ or y1_ <= y0_:
            continue
        yy, xx = np.mgrid[y0_:y1_, x0_:x1_].astype(F32)
        d = ((xx + 0.5 - sx) / rx) ** 2 + ((yy + 0.5 - sy) / ry) ** 2
        m = np.clip((1 - d) * 3, 0, 1) * (bear_cov[y0_:y1_, x0_:x1_] < 0.1) * \
            (label[y0_:y1_, x0_:x1_] == ICE)
        trail_mask[y0_:y1_, x0_:x1_] = np.maximum(trail_mask[y0_:y1_, x0_:x1_], m)
    img = img * (1 - 0.38 * trail_mask[..., None]) + trail_mask[..., None] * np.asarray((0.0, 0.0, 0.025), F32)

    img = np.clip(img, 0, 1)

    # ---------------------------------------------------------- maps for the painter
    detail = np.zeros((H, W), F32)
    detail[label == RIDGE] = 0.55
    detail[label == MOUNT] = 0.25
    detail[label == FAR] = 0.30
    detail[label == AUR] = 0.20
    edges = ndi.gaussian_filter(np.abs(ndi.laplace(ndi.gaussian_filter(img @ np.array([0.3, 0.6, 0.1], F32), 1.2))),
                                3) * 40
    detail = np.maximum(detail, np.clip(edges, 0, 0.6) * (ys > yh - 140))
    near_bear = ndi.gaussian_filter(bear_cov, 10)
    detail = np.maximum(detail, np.clip(near_bear * 3, 0, 1))
    detail[label == BEAR] = 1.0
    # preferred stroke direction (angle, weight)
    ang = np.zeros((H, W), F32)
    wgt = np.zeros((H, W), F32)
    wave = 0.10 * np.sin(xs / 380.0 + ys / 210.0)
    ang[:] = wave
    wgt[:] = 0.5
    aw = smooth(0.06, 0.4, aur_w)
    sky_like = np.isin(label, [SKY, AUR])
    ang = np.where(sky_like & (aw > 0.0), np.where(aw > 0.5, np.pi / 2 + 0.06, ang), ang)
    wgt = np.where(sky_like, 0.5 + 0.9 * aw, wgt)
    ground_like = np.isin(label, [ICE, FAR])
    ang = np.where(ground_like, 0.02 * np.sin(xs / 200.0), ang)
    wgt = np.where(ground_like, 0.9, wgt)
    ang = np.where(label == WATER, 0.0, ang)
    wgt = np.where(label == WATER, 1.6, wgt)
    ang = np.where(label == MOUNT, np.pi / 2, ang)
    wgt = np.where(label == MOUNT, 0.15, wgt)
    wgt = np.where(label == RIDGE, 0.0, wgt)
    ang = np.where(label == BEAR, fur, ang)
    wgt = np.where(label == BEAR, 0.9, wgt)

    # light touches laid on last: stars and the aurora hem's brightest spots
    rng = np.random.default_rng(lay['stars']['seed'])
    touches = []
    ns_ = lay['stars']['n']
    sxs = rng.uniform(0, W, ns_)
    sys_ = (rng.random(ns_) ** 1.25) * (yh - 30)
    mag = rng.random(ns_) ** 3.2
    for x, y, m in zip(sxs, sys_, mag):
        xi, yi_ = int(x), int(y)
        if label[yi_, xi] == MOUNT or mcov[yi_, xi] > 0.01:
            continue
        a_here = aur_w[yi_, xi]
        inside_text = calm[yi_, xi] > 0.5
        bright = 0.22 + 0.55 * m
        if inside_text:
            bright = min(bright, 0.40)
        bright *= (1 - 0.85 * a_here)
        # fewer, dimmer near the horizon haze
        bright *= 1 - 0.6 * smooth(0.65, 1.0, y / yh)
        if bright < 0.12:
            continue
        tint = rng.choice([0, 1, 2], p=[0.7, 0.2, 0.1])
        col = [(0.86, 0.88, 1.0), (0.80, 0.95, 0.92), (1.0, 0.92, 0.84)][tint]
        base = img[yi_, xi]
        c = base + (np.asarray(col, F32) - base) * bright
        sz = 1.1 + 1.3 * m
        touches.append(dict(x=x, y=y, len=sz * 0.5, wd=sz, ang=rng.uniform(0, np.pi), col=c.astype(F32),
                            a=0.95, kind='star'))
    return dict(img=img.astype(F32), label=label, detail=detail, calm=calm, ang=ang.astype(F32),
                wgt=wgt.astype(F32), touches=touches, bear_cov=bear_cov, bear_dark=bear_dark, hem=hem, aur=aur_w, lay=lay,
                fur=fur,
                # for the opening (sketch and stage map) and the life on the page
                bear_ground=bear_ground, trail=trail_mask, G=G, curtains=paths, mtop=mtop, mcov=mcov,
                lead_far=fs, lead_near=ns, lead=wm, floes=fl, floe_mask=fm, ridge_faces=ridge_faces, ridge_cov=rcov,
                fsy=fsy)
