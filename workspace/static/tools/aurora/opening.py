"""The opening of the aurora painting on /static/: its chalk sketch and its stage map.

The page first shows a deep indigo ground with a pale chalk drawing on it, then brushes the painting in, stage by
stage. This module makes the two pictures that drive that, from the colour study (scene.build without the bear):

- art/aurora-<form>-sketch.webp: the line drawing at half size, greyscale (white = chalk, black = nothing). It is drawn
  from what the study knows, not traced from the finished picture: the horizon (a long construction line), the
  mountains' crests, the aurora's hems with a few of its rays, the lead's two banks, the floes, the ridges' outlines,
  a few drift lines on the near ice and, lightly, the place where the bears will stand. Every line wobbles a little,
  presses and lifts (thicker and brighter in the middle, tapering at its ends), may overshoot or be gone over twice,
  and the chalk breaks up on the ground's tooth. The mountains' shaded faces and the dark water under the far bank
  get a quick hatching. Lines are kept faint where the words are.
- art/aurora-<form>-stages.webp: at quarter size, lossless, the stage in which each pixel is painted: 40 = 1 sky
  wash, 80 = 2 far (the mountains, the ice by the horizon, and the aurora's glow and dim curtains), 120 = 3 middle
  (the ice plain, the open water and its floes), 160 = 4 subject (the pressure ridges and the near ice, from about the
  middle of the ice down), 200 = 5 lights (the curtains' bright cores and the brighter stars). Boundaries are soft (a
  few pixels of in-between values; the ice's stages follow its distance smoothly), except round the lights, whose
  quarter-size blocks are whole: the page lays a light in at 45% with what surrounds it (here the glow, in stage 2)
  and brings it up to full in stage 5, so a core is never a dark cut-out and the curtains blaze up last.
"""
import io
import os

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

import scene as S

F32 = np.float32
SKETCH_BUDGET = 60_000
CORE = 0.40          # the aurora's glow above which a curtain is a bright core, painted with the lights
STAGES_BUDGET = 40_000


# ---------------------------------------------------------------- stages
def stage_map(S_):
    """Stage per pixel (1..5, fractional at the soft boundaries) at full size."""
    lay = S_['lay']
    H, W = lay['H'], lay['W']
    yh = lay['cam']['yh']
    lab = S_['label']
    aur = S_['aur']
    ys = np.arange(H, dtype=F32)[:, None] + np.zeros((1, W), F32)
    st = np.ones((H, W), F32)
    # the sky: the aurora's glow and its dim curtains with the far things (2, into the start of 3); the bright cores
    # (glow above 0.4) with the lights (5), laid in dimly with the glow by the page and brought up last
    sky = np.isin(lab, [S.SKY, S.AUR])
    a = S.smooth(0.03, 0.12, aur) + 0.6 * S.smooth(0.30, 0.80, aur)
    a = ndi.gaussian_filter(np.where(sky, a, 0.0), 5.0) / np.maximum(ndi.gaussian_filter(sky.astype(F32), 5.0), 1e-3)
    st = np.where(sky, 1.0 + a, st)
    st[lab == S.MOUNT] = 2.0
    # the ice by its distance: the far ice by the horizon (2), the plain (3), and below about the middle of the ice
    # the near foreground (4); the water and its floes with the plain (3)
    far_end = yh + 0.07 * (H - yh)
    split = yh + 0.42 * (H - yh)
    depth = 2.0 + S.smooth(far_end - 12, far_end + 12, ys) + S.smooth(split - 30, split + 30, ys)
    ice = np.isin(lab, [S.ICE, S.FAR])
    st = np.where(ice, depth, st)
    st[S_['floe_mask'] > 0.5] = 3.0
    st[lab == S.WATER] = 3.0
    st[lab == S.RIDGE] = 4.0
    # the cabin with the middle distance (its windows lit last, with the lights)
    st[lab == S.CABIN] = 3.0
    # soften the boundaries a little (not across the horizon: the sky is never painted into the ice)
    st = ndi.gaussian_filter(st, 2.0)
    st[sky & (aur > CORE)] = 5.0
    # the brighter stars and the cabin's windows, last, with the lights
    for t in S_['touches']:
        if t['kind'] == 'window':
            x, y = int(t['x']), int(t['y'])
            st[max(0, y - 6):y + 7, max(0, x - 6):x + 7] = np.where(lab[max(0, y - 6):y + 7, max(0, x - 6):x + 7] == S.CABIN,
                                                                     5.0, st[max(0, y - 6):y + 7, max(0, x - 6):x + 7])
            continue
        if t['kind'] != 'star' or t['wd'] < 1.6:
            continue
        x, y = int(t['x']), int(t['y'])
        if aur[y, x] > 0.03:
            continue   # (one left unpainted in the aurora would show as a dark dot)
        st[max(0, y - 2):y + 3, max(0, x - 2):x + 3] = 5.0
    return np.clip(st, 1.0, 5.0)


def stages_image(st):
    """Quarter size, values 40..200."""
    H, W = st.shape
    q = st[:H - H % 4, :W - W % 4].reshape(H // 4, 4, W // 4, 4)
    # keep a light's block (a star, a bright core) whole at its stage (max), everything else averaged
    avg = q.mean((1, 3))
    mx = q.max((1, 3))
    v = np.where(mx >= 4.99, 5.0, avg)
    return np.clip(np.round(v * 40), 40, 200).astype(np.uint8)


# ---------------------------------------------------------------- the chalk line
class Chalk:
    """Lines drawn on a float canvas at 2x the output size (anti-aliased when it is shrunk)."""

    def __init__(self, W, H, calm, seed=5, ss=2):
        self.ss = ss
        self.W, self.H = W * ss, H * ss
        self.c = np.zeros((self.H, self.W), F32)
        self.rng = np.random.default_rng(seed)
        self.calm = calm      # 0..1 at output size: where the words are (lines kept faint there)

    def _noise(self, n, scale, seed):
        r = np.random.default_rng(seed).normal(0, 1, n // max(1, int(scale)) + 4)
        x = np.arange(n) / max(scale, 1)
        return np.interp(x, np.arange(len(r)), r)

    def line(self, pts, width=1.2, press=0.9, wobble=1.4, taper=(0.12, 0.18), overshoot=0.0, seed=None, unit=1.0):
        """A chalk line along a polyline in output pixels. width in output px; press 0..1; wobble in output px.
        unit: output px per input coordinate (0.5 when the points are in the full-size picture)."""
        P = np.asarray(pts, F32) * unit
        if len(P) < 2:
            return
        seg = np.hypot(*np.diff(P, axis=0).T)
        L = float(seg.sum())
        if L < 1.0:
            return
        # resample at a quarter pixel
        cum = np.r_[0, np.cumsum(seg)]
        n = max(4, int(L * 4))
        s = np.linspace(-overshoot, L + overshoot, n)
        x = np.interp(s, cum, P[:, 0], left=None, right=None)
        y = np.interp(s, cum, P[:, 1])
        # extend straight at the ends for an overshoot
        if overshoot > 0:
            d0 = (P[1] - P[0]) / max(seg[0], 1e-6)
            d1 = (P[-1] - P[-2]) / max(seg[-1], 1e-6)
            m0 = s < 0
            m1 = s > L
            x[m0] = P[0, 0] + d0[0] * s[m0]
            y[m0] = P[0, 1] + d0[1] * s[m0]
            x[m1] = P[-1, 0] + d1[0] * (s[m1] - L)
            y[m1] = P[-1, 1] + d1[1] * (s[m1] - L)
        sd = int(self.rng.integers(1 << 30)) if seed is None else seed
        # the hand's wobble: across the line, slow and a little fast
        tx = np.gradient(x)
        ty = np.gradient(y)
        tn = np.hypot(tx, ty) + 1e-6
        nx, ny = -ty / tn, tx / tn
        w = wobble * (self._noise(n, 160, sd) * 0.8 + self._noise(n, 36, sd + 1) * 0.35) + 0.15 * self._noise(n, 6, sd + 2)
        x = x + nx * w
        y = y + ny * w
        # pressure: it presses in, lifts out, and varies along the way
        u = (s - s[0]) / max(s[-1] - s[0], 1e-6)
        p = np.clip(u / max(taper[0], 1e-3), 0, 1) ** 0.7 * np.clip((1 - u) / max(taper[1], 1e-3), 0, 1) ** 0.9
        p = p * (0.72 + 0.28 * np.clip(self._noise(n, 90, sd + 3) * 0.6 + 0.5, 0, 1))
        self._stamp(x, y, width * (0.55 + 0.45 * p), press * p)

    def _stamp(self, x, y, wd, a):
        ss = self.ss
        X = x * ss
        Y = y * ss
        R = wd * ss / 2
        rmax = int(np.ceil(R.max())) + 1
        ix = np.floor(X).astype(np.int64)
        iy = np.floor(Y).astype(np.int64)
        for dy in range(-rmax, rmax + 1):
            for dx in range(-rmax, rmax + 1):
                px = ix + dx
                py = iy + dy
                ok = (px >= 0) & (px < self.W) & (py >= 0) & (py < self.H)
                if not ok.any():
                    continue
                d = np.hypot(px + 0.5 - X, py + 0.5 - Y)
                v = np.clip(R - d + 0.5, 0, 1) * a
                ok &= v > 0.004
                np.maximum.at(self.c, (py[ok], px[ok]), v[ok])

    def finish(self, grain=0.45, seed=9):
        """Shrink to the output size; let the chalk break up on the ground's tooth; fade it where the words are."""
        ss = self.ss
        H, W = self.H // ss, self.W // ss
        c = self.c.reshape(H, ss, W, ss).mean((1, 3))
        rng = np.random.default_rng(seed)
        tooth = ndi.gaussian_filter(rng.random((H, W)).astype(F32), 0.6)
        tooth = (tooth - tooth.mean()) / (tooth.std() + 1e-6)
        streak = ndi.gaussian_filter(rng.random((H, W)).astype(F32), (0.5, 2.5))
        streak = (streak - streak.mean()) / (streak.std() + 1e-6)
        k = np.clip(1.0 - grain * 0.5 + grain * 0.22 * tooth + grain * 0.12 * streak, 0.2, 1.15)
        c = c * k
        c = c * (1 - 0.55 * self.calm)
        return np.clip(c, 0, 1)


# ---------------------------------------------------------------- the drawing
def _simplify(P, step):
    """Every step-th point of a dense polyline (and its last)."""
    P = np.asarray(P, F32)
    idx = list(range(0, len(P), max(1, step)))
    if idx[-1] != len(P) - 1:
        idx.append(len(P) - 1)
    return P[idx]


def _pieces(P, rng, lo, hi, overlap=(4, 16)):
    """Break a long polyline into hand strokes of lo..hi points, overlapping a little."""
    out = []
    i = 0
    n = len(P)
    while i < n - 1:
        j = min(n, i + int(rng.integers(lo, hi + 1)))
        out.append(P[i:j])
        if j >= n:
            break
        i = max(i + 1, j - int(rng.integers(overlap[0], overlap[1] + 1)) // 4)
    return out


def sketch(S_, rest=()):
    """The chalk drawing at half size (float 0..1). rest: (x, y, length) in picture pixels where the bears will
    stand, drawn lightly."""
    lay = S_['lay']
    H, W = lay['H'], lay['W']
    h2, w2 = H // 2, W // 2
    yh = lay['cam']['yh']
    k = 0.5  # output px per picture px
    calm = np.asarray(Image.fromarray((S_['calm'] * 255).astype(np.uint8)).resize((w2, h2), Image.BILINEAR), F32) / 255
    ch = Chalk(w2, h2, calm)
    rng = np.random.default_rng(31 if W > H else 37)

    # construction: the horizon, a long light line across, drawn twice in places
    ch.line([(-30, yh + 1.5), (W * 0.5, yh - 1.0), (W + 30, yh + 2.0)], width=1.0, press=0.42, wobble=1.6,
            taper=(0.04, 0.05), unit=k)
    ch.line([(W * 0.42, yh + 3.0), (W + 30, yh + 1.0)], width=0.9, press=0.30, wobble=1.2, taper=(0.1, 0.05), unit=k)
    # the lead's banks run to a point near the horizon: two light guides from it
    far = np.asarray(S_['lead_far'], F32)
    nearb = np.asarray(S_['lead_near'], F32)
    tip = nearb[-1]
    for end in (far[0], nearb[0]):
        d = end - tip
        ch.line([tip - d * 0.06, end + d * 0.04], width=0.8, press=0.24, wobble=0.8, taper=(0.05, 0.1), unit=k)

    # the mountains' crests
    top = np.asarray(S_['mtop'], F32)
    hmax = yh - top
    xs = np.arange(W, dtype=F32)
    crest = np.stack([xs, top], 1)
    tall = hmax > 9
    lab_runs, nrun = ndi.label(tall)
    for r in range(1, nrun + 1):
        idx = np.nonzero(lab_runs == r)[0]
        if len(idx) < 30:
            continue
        P = _simplify(crest[idx], 10)
        for piece in _pieces(P, rng, 14, 40):
            ch.line(piece, width=1.3, press=0.85, wobble=1.0, taper=(0.10, 0.15), overshoot=3.0, unit=k)
    # hatching on the shaded faces of the two biggest mountains (where the crest rises to the right)
    sm = ndi.gaussian_filter1d(hmax, 6)
    slope = np.gradient(sm)
    peaks = [int(i) for i in np.argsort(-sm)]
    chosen = []
    for i in peaks:
        if all(abs(i - j) > 260 for j in chosen) and sm[i] > 40 and calm[int(yh * k) - 4, int(i * k)] < 0.3:
            chosen.append(i)
        if len(chosen) == 2:
            break
    for pk in chosen:
        x = pk - 8.0
        while x > pk - 220:
            xi = int(x)
            if xi < 0 or slope[xi] < 0.05:
                x -= 10
                continue
            y0 = top[xi] + 4
            ln = min(hmax[xi] * 0.75, 60)
            if ln > 10:
                ch.line([(x, y0), (x - ln * 0.45, y0 + ln)], width=0.9, press=0.55, wobble=0.4, taper=(0.15, 0.3),
                        unit=k)
            x -= rng.uniform(9, 13)

    # the aurora: each curtain's hem, folds and all, a few rays rising from it, a loose line for its top
    for cur in S_['curtains']:
        P, h, I = cur['P'], cur['h'], cur['I']
        strong = I > 0.30 * float(I.max())
        if strong.sum() < 50:
            continue
        idx = np.nonzero(strong)[0]
        hemP = _simplify(P[idx[0]:idx[-1] + 1], 45)
        hemP = hemP[(hemP[:, 0] > -50) & (hemP[:, 0] < W + 50)]
        for piece in _pieces(hemP, rng, 8, 22):
            ch.line(piece, width=1.2, press=0.80, wobble=1.2, taper=(0.12, 0.2), overshoot=4.0, unit=k)
        # the top of the curtain: only a few light, broken touches (it fades out; a firm line would make it a cliff)
        hh = ndi.gaussian_filter1d(h, 120)
        topP = P.copy()
        topP[:, 1] = P[:, 1] - hh * 1.30
        topP[:, 0] = P[:, 0] - hh * 1.30 * cur['tilt']
        topP = _simplify(ndi.gaussian_filter1d(topP[idx[0]:idx[-1] + 1], 40, axis=0), 60)
        for j, piece in enumerate(_pieces(topP, rng, 3, 6)):
            if j % 2 == 0 and len(piece) > 1:
                ch.line(piece, width=0.8, press=0.22, wobble=2.0, taper=(0.3, 0.4), unit=k)
        # rays: many quick strokes up from the hem, with the curtain's lean, longer and firmer where it is bright
        n_r = int(np.clip(strong.sum() / 110, 12, 80))
        wts = (I[idx] ** 2)
        pick = np.sort(rng.choice(idx, size=n_r, replace=False, p=wts / wts.sum()))
        for i in pick:
            x0, y0 = P[i]
            if not (0 <= x0 < W):
                continue
            ln = h[i] * rng.uniform(0.55, 1.30)
            ch.line([(x0, y0 - 2), (x0 - ln * cur['tilt'] + rng.normal(0, 2), y0 - ln)], width=0.8,
                    press=0.50 * I[i] / I.max() + 0.10, wobble=0.5, taper=(0.04, 0.7), unit=k)

    # the lead: its two banks (the near one firmer), and a quick hatch on the dark water under the far bank
    for bank, pr, wd in ((far, 0.70, 1.1), (nearb, 0.92, 1.4)):
        P = _simplify(bank, 9)
        P = P[(P[:, 0] > -40) & (P[:, 0] < W + 40)]
        for piece in _pieces(P, rng, 18, 50):
            ch.line(piece, width=wd, press=pr, wobble=1.0, taper=(0.08, 0.12), overshoot=5.0, unit=k)
    fsy = S_['fsy']
    xh = float(np.clip(far[:, 0].max(), 0, W)) - 20
    x = max(float(far[:, 0].min()) + 80, W * 0.55)
    while x < xh:
        xi = int(min(max(x, 0), W - 1))
        y = float(fsy[xi]) + rng.uniform(3, 9)
        for row in range(int(rng.integers(2, 4))):
            ln = rng.uniform(25, 70)
            if S_['label'][int(min(y, H - 1)), xi] == S.WATER:
                ch.line([(x, y), (x + ln, y + rng.uniform(-1, 1))], width=0.8, press=0.42, wobble=0.3,
                        taper=(0.2, 0.3), unit=k)
            y += rng.uniform(5, 8)
        x += rng.uniform(40, 95)

    # floes: quick loops, most of the way round
    for (fx, fy, rx, ry, a) in S_['floes']:
        if rx < 6:
            continue
        t0 = rng.uniform(0, 2 * np.pi)
        tt = np.linspace(t0, t0 + rng.uniform(1.6, 1.95) * np.pi, 40)
        P = np.stack([fx + np.cos(tt) * rx, fy + np.sin(tt) * ry + np.cos(tt) * rx * a], 1)
        ch.line(P, width=0.9, press=0.6, wobble=0.5, taper=(0.1, 0.2), unit=k)

    # the ridges: each pile's outline against the snow (its top edge), and the outlines of its bigger slabs
    rc = S_['ridge_cov'] > 0.5
    comp, ncomp = ndi.label(ndi.binary_closing(rc, iterations=2))
    for ci in range(1, ncomp + 1):
        m = comp == ci
        cols = np.nonzero(m.any(0))[0]
        if len(cols) < 12:
            continue
        topy = np.array([np.nonzero(m[:, c])[0].min() for c in cols], F32)
        P = _simplify(np.stack([cols.astype(F32), topy], 1), 6)
        for piece in _pieces(P, rng, 10, 30):
            ch.line(piece, width=1.2, press=0.85, wobble=0.5, taper=(0.1, 0.15), unit=k)
        boty = np.array([np.nonzero(m[:, c])[0].max() for c in cols], F32)
        P = _simplify(np.stack([cols.astype(F32), boty], 1), 10)
        ch.line(P, width=0.9, press=0.45, wobble=0.8, taper=(0.2, 0.2), unit=k)
    faces = [f for f in S_['ridge_faces'] if f[1] == 'slab']
    areas = []
    for poly, kind, ndl, z in faces:
        q = np.asarray(poly, F32)
        a = 0.5 * abs(np.dot(q[:, 0], np.roll(q[:, 1], 1)) - np.dot(q[:, 1], np.roll(q[:, 0], 1)))
        areas.append(a)
    areas = np.asarray(areas)
    if len(areas):
        thr = max(np.percentile(areas, 95.5), 60.0)
        drawn = 0
        for (poly, kind, ndl, z), a in sorted(zip(faces, areas), key=lambda fa: -fa[1]):
            if a < thr or drawn >= 70:
                continue
            drawn += 1
            q = np.asarray(poly, F32)
            q = np.vstack([q, q[:1]])
            ch.line(q, width=0.8, press=0.5, wobble=0.35, taper=(0.05, 0.1), unit=k)
        # a quick hatch on the shaded faces of the biggest near slabs
        dark = [(np.asarray(p, F32), a) for (p, kd, nd, z), a in zip(faces, areas) if nd < 0.25 and a > thr * 1.4]
        for q, a in dark[:6]:
            c = q.mean(0)
            r = np.sqrt(a) * 0.45
            for t in np.linspace(-1, 1, 5):
                ch.line([(c[0] + t * r - r * 0.4, c[1] + r * 0.4), (c[0] + t * r + r * 0.4, c[1] - r * 0.4)],
                        width=0.7, press=0.35, wobble=0.2, taper=(0.2, 0.2), unit=k)

    # drifts on the near ice: a few short, low curves
    lab = S_['label']
    for _ in range(26 if W > H else 18):
        x = rng.uniform(0.25 * W, W)
        y = rng.uniform(yh + 0.30 * (H - yh), H - 12)
        if lab[int(y), int(min(x, W - 1))] != S.ICE:
            continue
        ln = rng.uniform(40, 120) * (0.4 + 0.6 * (y - yh) / (H - yh))
        ch.line([(x, y), (x + ln * 0.5, y - rng.uniform(1, 4)), (x + ln, y + rng.uniform(-1, 2))], width=0.8,
                press=0.34, wobble=0.5, taper=(0.3, 0.3), unit=k)

    # the back range's crest, lightly, where it shows above the front range
    bt = np.asarray(S_['back_top'], F32)
    show = (bt < top - 3) & ((yh - bt) > 14)
    lab_runs, nrun = ndi.label(show)
    for r in range(1, nrun + 1):
        idx = np.nonzero(lab_runs == r)[0]
        if len(idx) < 40:
            continue
        P = _simplify(np.stack([xs[idx], bt[idx]], 1), 12)
        for piece in _pieces(P, rng, 10, 30):
            ch.line(piece, width=0.9, press=0.40, wobble=1.0, taper=(0.15, 0.2), unit=k)
    # gullies: quick strokes down the big faces, along the fall line
    for x in np.arange(W * 0.47, W - 10, 23.0 if W > H else 15.0):
        xi = int(x + rng.uniform(-6, 6))
        if hmax[xi] < 38 or calm[int(yh * k) - 4, int(xi * k)] > 0.3:
            continue
        y0 = top[xi] + rng.uniform(5, 10)
        ln = hmax[xi] * rng.uniform(0.35, 0.6)
        ch.line([(xi, y0), (xi + rng.uniform(-3, 3), y0 + ln * 0.5), (xi + rng.uniform(-5, 5), y0 + ln)], width=0.8,
                press=0.38, wobble=0.5, taper=(0.1, 0.5), unit=k)

    # the cabin: its walls, roof and chimney, firm; the windows as small boxes
    cab = S_.get('cabin')
    if cab is not None:
        for poly, kind in cab['faces']:
            q = np.asarray(poly, F32)
            q = np.vstack([q, q[:1]])
            ch.line(q, width=1.0, press=0.78 if kind in ('wall', 'roof', 'end') else 0.6, wobble=0.35,
                    taper=(0.04, 0.06), overshoot=1.5, unit=k)
        for wd in cab['windows']:
            x0, y0 = wd['x'] - wd['w'] / 2, wd['y'] - wd['h'] / 2
            ch.line([(x0, y0), (x0 + wd['w'], y0), (x0 + wd['w'], y0 + wd['h']), (x0, y0 + wd['h']), (x0, y0)],
                    width=0.8, press=0.55, wobble=0.2, taper=(0.05, 0.05), unit=k)
    # cracks in the ice (light), the melt pools (loops), driftwood (two quick lines)
    for P, wd in S_.get('cracks', []):
        for piece in _pieces(_simplify(P, 3), rng, 6, 14):
            ch.line(piece, width=0.8, press=0.36, wobble=0.4, taper=(0.2, 0.3), unit=k)
    for poly in S_.get('pools', []):
        q = np.vstack([poly, poly[:3]])
        ch.line(q, width=0.9, press=0.55, wobble=0.5, taper=(0.08, 0.15), unit=k)
    for (a, b, r) in S_.get('logs', []):
        for off in (-r * 0.8, r * 0.8):
            ch.line([(a[0], a[1] + off), (b[0], b[1] + off)], width=0.8, press=0.55, wobble=0.3, taper=(0.1, 0.1),
                    overshoot=2.0, unit=k)

    # where the bears will stand: a light oval on the ice and a gesture of a back, very light
    for (x, y, ln) in rest:
        tt = np.linspace(0.2, 2 * np.pi - 0.3, 30)
        ch.line(np.stack([x + np.cos(tt) * ln * 0.55, y + np.sin(tt) * ln * 0.06], 1), width=0.8, press=0.32,
                wobble=0.6, taper=(0.2, 0.2), unit=k)
        bx = np.linspace(-0.45, 0.42, 12)
        back = np.stack([x + bx * ln, y - ln * (0.34 + 0.05 * np.sin((bx + 0.45) * 3.4)) + 0.02 * ln * bx], 1)
        ch.line(back, width=0.8, press=0.30, wobble=0.8, taper=(0.2, 0.3), unit=k)
        ch.line([(x + 0.40 * ln, y - 0.33 * ln), (x + 0.58 * ln, y - 0.26 * ln)], width=0.8, press=0.28, wobble=0.3,
                taper=(0.2, 0.3), unit=k)
    return ch.finish()


# ---------------------------------------------------------------- writing
def _webp(img8, lossless, budget, name):
    im = Image.fromarray(img8, 'L')
    if lossless:
        buf = io.BytesIO()
        im.save(buf, 'WEBP', lossless=True, quality=100, method=6)
        if buf.tell() > budget:
            raise SystemExit(f'{name}: {buf.tell()} bytes, over {budget}')
        return buf.getvalue(), None
    for q in range(90, 20, -5):
        buf = io.BytesIO()
        im.save(buf, 'WEBP', quality=q, method=6)
        if buf.tell() <= budget:
            return buf.getvalue(), q
    raise SystemExit(f'{name}: cannot fit {budget} bytes')


def write(name, S_, art, dev, rest=None):
    """Write art/aurora-<name>-sketch.webp and -stages.webp (and previews to dev)."""
    if rest is None:
        try:
            import life
            rest = life.sketch_rest(name)
        except Exception:  # life.py is optional for the opening
            rest = ()
    st = stage_map(S_)
    q8 = stages_image(st)
    data, _ = _webp(q8, True, STAGES_BUDGET, 'stages')
    path = os.path.join(art, f'aurora-{name}-stages.webp')
    with open(path, 'wb') as fh:
        fh.write(data)
    vals, counts = np.unique(q8, return_counts=True)
    main_ = {int(v): int(c) for v, c in zip(vals, counts) if v in (40, 80, 120, 160, 200)}
    print(f'[{name}] {path}: {len(data)} bytes, {q8.shape[1]}x{q8.shape[0]}, pixels per stage {main_}', flush=True)
    sk = sketch(S_, rest)
    s8 = (sk * 255 + 0.5).astype(np.uint8)
    data, q = _webp(s8, False, SKETCH_BUDGET, 'sketch')
    path = os.path.join(art, f'aurora-{name}-sketch.webp')
    with open(path, 'wb') as fh:
        fh.write(data)
    Image.fromarray(s8).save(os.path.join(dev, f'sketch-{name}.png'))
    print(f'[{name}] {path}: {len(data)} bytes at q={q}, {s8.shape[1]}x{s8.shape[0]}', flush=True)
