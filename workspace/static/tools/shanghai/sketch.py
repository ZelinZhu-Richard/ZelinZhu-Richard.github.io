"""The chalk sketch the page shows first: a line drawing of the scene, made from the outlines the study recorded.

scene.py records, while it draws, the outlines that a painter would sketch before painting (Canvas.line): the
horizon, the river's edges, each Bund building's faces and roofs, domes and the clock tower's stages, the four
landmark towers and the tall Pudong towers, a few construction lines (the river's edges running to the vanishing
point, the towers' axes) and the shaded faces. This module draws them as a hand would, in chalk:

- each outline is kept only where its object shows (the study's object map), so nothing hidden is drawn;
- every line wobbles a little (smooth noise across it), its pressure rises and falls (tapered ends, a slow swell),
  it overshoots its corners by a few pixels, and some are gone over twice;
- a third of the window marks on the near facades are kept, as quick ticks;
- two shaded areas get a quick hatch: the largest shaded face on the Bund and the shaded side of the Shanghai Tower;
- the chalk is broken by a fine grain, and it is faint inside the page's words.

sketch(sc, L, seed) returns a float H/2 x W/2 array in 0..1 (1 = chalk). Nothing is detected from the finished
picture: every line comes from the scene's own geometry.
"""
import numpy as np
from scipy import ndimage as ndi


def _resample(pts, step):
    pts = np.asarray(pts, np.float64)
    seg = np.hypot(*(pts[1:] - pts[:-1]).T)
    s = np.concatenate([[0], np.cumsum(seg)])
    if s[-1] < step:
        return pts, s
    n = int(s[-1] / step) + 1
    t = np.linspace(0, s[-1], n)
    return np.stack([np.interp(t, s, pts[:, 0]), np.interp(t, s, pts[:, 1])], 1), t


def _split_corners(pts, ang=0.75):
    """Split a polyline at its sharp corners (a hand lifts the chalk there)."""
    pts = [tuple(p) for p in pts]
    out, cur = [], [pts[0]]
    for i in range(1, len(pts) - 1):
        cur.append(pts[i])
        a = np.subtract(pts[i], pts[i - 1])
        b = np.subtract(pts[i + 1], pts[i])
        na, nb = np.hypot(*a), np.hypot(*b)
        if na < 1e-6 or nb < 1e-6:
            continue
        c = float(np.dot(a, b) / (na * nb))
        if c < np.cos(ang):
            out.append(cur)
            cur = [pts[i]]
    cur.append(pts[-1])
    out.append(cur)
    return [c for c in out if len(c) >= 2]


class Chalk:
    def __init__(self, W, H, seed):
        self.W, self.H = W, H
        self.rng = np.random.default_rng(seed)
        self.img = np.zeros((H, W), np.float32)
        g = self.rng.random((H, W)).astype(np.float32)
        g = ndi.gaussian_filter(g, 0.55)
        g = (g - g.mean()) / (g.std() + 1e-6)
        # chalk on a toothy ground: fine grain, and the odd skip where the stick rides over the tooth
        self.grain = np.clip(0.72 + 0.32 * g, 0.15, 1.0)
        lo = ndi.gaussian_filter(self.rng.standard_normal((H // 8 + 2, W // 8 + 2)).astype(np.float32), 1.2)
        lo = ndi.zoom(lo, 8, order=1)[:H, :W]
        self.skip = np.clip(1.25 + 0.9 * lo / (lo.std() + 1e-6), 0.25, 1.0)

    def stroke(self, pts, width, press, wob=0.8, over=(2.0, 6.0), taper=(5.0, 9.0)):
        """One chalk stroke along pts (picture pixels): width in px, press 0..1."""
        rng = self.rng
        pts = np.asarray(pts, np.float64)
        if len(pts) < 2:
            return
        # overshoot both ends along the tangent
        d0 = pts[0] - pts[1]
        d1 = pts[-1] - pts[-2]
        n0, n1 = np.hypot(*d0), np.hypot(*d1)
        if n0 > 1e-6:
            pts = np.vstack([pts[0] + d0 / n0 * rng.uniform(*over) * rng.uniform(0.3, 1.0), pts])
        if n1 > 1e-6:
            pts = np.vstack([pts, pts[-1] + d1 / n1 * rng.uniform(*over)])
        P, s = _resample(pts, 1.2)
        if len(P) < 2:
            return
        L = s[-1]
        # the hand's wobble: smooth noise across the line, a little more on long lines
        k = max(4, int(L / 30) + 4)
        ctrl = rng.standard_normal(k)
        off = np.interp(s, np.linspace(0, L, k), ctrl) * wob * min(1.6, 0.7 + L / 400)
        off += np.interp(s, np.linspace(0, L, max(3, int(L / 9))),
                         rng.standard_normal(max(3, int(L / 9)))) * 0.25
        tang = np.gradient(P, axis=0)
        tn = np.hypot(tang[:, 0], tang[:, 1])[:, None] + 1e-9
        nrm = np.stack([-tang[:, 1], tang[:, 0]], 1) / tn
        P = P + nrm * off[:, None]
        # pressure: tapered in and out, a slow swell along the way
        ti, to = rng.uniform(*taper), rng.uniform(*taper) * 1.3
        pr = np.clip(s / ti, 0, 1) ** 0.7 * np.clip((L - s) / to, 0, 1) ** 0.9
        kk = max(3, int(L / 60) + 3)
        pr *= 0.72 + 0.28 * np.interp(s, np.linspace(0, L, kk), rng.random(kk))
        pr = np.clip(pr * press, 0, 1)
        self._raster(P, pr, width)

    def _raster(self, P, pr, width):
        hw = width / 2 + 1.5
        x0 = int(max(0, np.floor(P[:, 0].min() - hw)))
        x1 = int(min(self.W, np.ceil(P[:, 0].max() + hw) + 1))
        y0 = int(max(0, np.floor(P[:, 1].min() - hw)))
        y1 = int(min(self.H, np.ceil(P[:, 1].max() + hw) + 1))
        if x1 <= x0 or y1 <= y0:
            return
        buf = np.zeros((y1 - y0, x1 - x0), np.float32)
        for i in range(len(P) - 1):
            a, b = P[i], P[i + 1]
            pa, pb = pr[i], pr[i + 1]
            if pa <= 0.01 and pb <= 0.01:
                continue
            bx0 = int(max(x0, np.floor(min(a[0], b[0]) - hw)))
            bx1 = int(min(x1, np.ceil(max(a[0], b[0]) + hw) + 1))
            by0 = int(max(y0, np.floor(min(a[1], b[1]) - hw)))
            by1 = int(min(y1, np.ceil(max(a[1], b[1]) + hw) + 1))
            if bx1 <= bx0 or by1 <= by0:
                continue
            yy, xx = np.mgrid[by0:by1, bx0:bx1].astype(np.float32) + 0.5
            ab = b - a
            l2 = float(ab @ ab) + 1e-9
            t = np.clip(((xx - a[0]) * ab[0] + (yy - a[1]) * ab[1]) / l2, 0, 1)
            dx = xx - (a[0] + t * ab[0])
            dy = yy - (a[1] + t * ab[1])
            dist = np.sqrt(dx * dx + dy * dy)
            p = pa + (pb - pa) * t
            w = width * (0.55 + 0.45 * p) / 2
            v = np.clip(w + 0.5 - dist, 0, 1) * p
            sub = buf[by0 - y0:by1 - y0, bx0 - x0:bx1 - x0]
            np.maximum(sub, v, out=sub)
        tex = self.grain[y0:y1, x0:x1] * self.skip[y0:y1, x0:x1]
        buf *= tex
        cur = self.img[y0:y1, x0:x1]
        # chalk over chalk: a little brighter where lines cross, never past white
        cur[:] = 1 - (1 - cur) * (1 - buf)


def _visible(pts, oid, ss, obj, step=1.5, r=2):
    P, _ = _resample(pts, step)
    if obj is None:
        return [P]
    h, w = oid.shape
    keep = np.zeros(len(P), bool)
    for i, (x, y) in enumerate(P):
        xi, yi = int(x * ss), int(y * ss)
        if not (-r * ss <= xi < w + r * ss and -r * ss <= yi < h + r * ss):
            continue
        win = oid[max(0, yi - r * ss):max(0, yi + r * ss + 1), max(0, xi - r * ss):max(0, xi + r * ss + 1)]
        keep[i] = win.size > 0 and (win == obj).any()
    runs, cur = [], []
    for i, k in enumerate(keep):
        if k:
            cur.append(P[i])
        elif cur:
            runs.append(cur)
            cur = []
    if cur:
        runs.append(cur)
    return [np.array(r_) for r_ in runs if len(r_) >= 3]


def _poly_mask(pts, W, H):
    from PIL import Image, ImageDraw
    m = Image.new('L', (W, H), 0)
    ImageDraw.Draw(m).polygon([(float(x), float(y)) for x, y in pts], fill=255)
    return np.asarray(m) > 127


def _hatch(ch, pts, oid, ss, obj, rng, spacing=5.0, angle=-1.05, press=0.5):
    """Quick parallel strokes across a shaded polygon, each a little curved, some short, kept where it shows."""
    pts = np.asarray(pts)
    x0, y0 = pts.min(0) - 2
    x1, y1 = pts.max(0) + 2
    W, H = ch.W, ch.H
    m = _poly_mask(pts, W, H)
    if obj is not None:
        vis = np.zeros_like(m)
        o = oid[ss // 2::ss, ss // 2::ss][:H, :W]
        vis[:o.shape[0], :o.shape[1]] = o == obj
        m &= ndi.binary_dilation(vis, iterations=1)
    if m.sum() < 30:
        return 0
    d = np.array([np.cos(angle), np.sin(angle)])
    nrm = np.array([-d[1], d[0]])
    corners = np.array([[x0, y0], [x1, y0], [x1, y1], [x0, y1]])
    proj = corners @ nrm
    n = 0
    off = proj.min()
    while off < proj.max():
        off += spacing * rng.uniform(0.8, 1.25)
        base = nrm * off
        tvals = np.arange(-2000, 2000, 1.0)
        line = base[None, :] + tvals[:, None] * d[None, :]
        xi, yi = line[:, 0].astype(int), line[:, 1].astype(int)
        ok = (xi >= 0) & (xi < W) & (yi >= 0) & (yi < H)
        inside = np.zeros(len(tvals), bool)
        inside[ok] = m[yi[ok], xi[ok]]
        if not inside.any():
            continue
        idx = np.nonzero(inside)[0]
        a, b = tvals[idx[0]], tvals[idx[-1]]
        # quick strokes stop short, start late
        a += (b - a) * rng.uniform(0.0, 0.15)
        b -= (b - a) * rng.uniform(0.0, 0.25)
        if b - a < 4:
            continue
        p0, p1 = base + a * d, base + b * d
        mid = (p0 + p1) / 2 + nrm * rng.normal(0, 0.8)
        ch.stroke([p0, mid, p1], 1.6, press * rng.uniform(0.7, 1.0), wob=0.4, over=(0.5, 2.0), taper=(2.0, 4.0))
        n += 1
    return n


def _loose(ch, sc, L, rng, text_boxes):
    """The loose marks: the undersides of the cloud banks (where the study's sky is lighter than its row), and a few
    level dashes on the water under the landmarks, where their reflections will go."""
    W, H, yh = L['W'], L['H'], L['yh']
    n = 0
    lum = sc['rgb'] @ np.array([0.299, 0.587, 0.114], np.float32)
    sky = sc['label'] == 0
    sm = ndi.gaussian_filter(np.where(sky, lum, 0), (5, 14)) / (ndi.gaussian_filter(sky.astype(np.float32),
                                                                                    (5, 14)) + 1e-6)
    base = ndi.gaussian_filter(sm, (40, 400))
    rel = sm - base

    def in_text(x, y):
        return any(x < bx * W and y < by * H for bx, by in text_boxes)
    thr = np.percentile(rel[sky], 93)
    for y in range(int(yh * 0.12), int(yh * 0.72), 26):
        r = rel[y]
        on = (r > thr) & sky[y]
        x = 0
        while x < W:
            if on[x]:
                x0 = x
                while x < W and on[x]:
                    x += 1
                x1 = x
                if x1 - x0 > 90 and not in_text((x0 + x1) / 2, y):
                    xs = np.linspace(x0, x1, max(4, (x1 - x0) // 25))
                    # the line follows the cloud's lower edge: the first row below where it fades
                    ys = []
                    for xx in xs:
                        col = rel[y:y + 40, int(min(xx, W - 1))]
                        k = int(np.argmax(col < thr * 0.6)) if (col < thr * 0.6).any() else 20
                        ys.append(y + k)
                    ys = ndi.gaussian_filter1d(np.array(ys, np.float64), 1.0)
                    # a loose, lumpy line: the bank's soft swellings, in two or three overlapping goes
                    xf = np.linspace(x0, x1, max(8, (x1 - x0) // 6))
                    yf = np.interp(xf, xs, ys)
                    wl = rng.uniform(45, 90)
                    yf = yf - np.abs(np.sin((xf - x0) / wl * np.pi + rng.uniform(0, 3))) * rng.uniform(3, 7)
                    cut = np.sort(rng.uniform(0, 1, 2)) * len(xf)
                    for a, b in ((0, int(cut[1])), (int(cut[0]), len(xf))):
                        if b - a > 6:
                            ch.stroke(np.stack([xf[a:b], yf[a:b]], 1), 1.6, 0.36 * rng.uniform(0.7, 1.0), wob=1.0,
                                      over=(2, 6), taper=(10, 30))
                    n += 1
            x += 1
    an = sc['anchors']
    for key in ('pearl', 'jinmao', 'swfc', 'shanghai'):
        a = an.get(key)
        if not a:
            continue
        x, yb = a['x0'], a['yb']
        y = yb + rng.uniform(6, 12)
        k = 0
        while y < min(H - 4, yb + 0.55 * (H - yb)) and k < 9:
            hl = (5 + 2.2 * k) * rng.uniform(0.8, 1.3) * (1.4 if key == 'pearl' else 1.0)
            cx = x + rng.normal(0, 2.5)
            ch.stroke([(cx - hl, y), (cx, y + rng.normal(0, 0.6)), (cx + hl, y)], 1.5, 0.38 * rng.uniform(0.6, 1.0),
                      wob=0.4, over=(0.5, 2.5), taper=(2.0, 5.0))
            y += rng.uniform(9, 16) + 2.2 * k
            k += 1
            n += 1
    return n


def sketch(sc, L, seed, text_boxes):
    W, H = L['W'], L['H']
    ss = sc['ss']
    oid = sc['oid']
    rng = np.random.default_rng(seed)
    ch = Chalk(W, H, seed + 1)
    lines = sc['sketch']
    counts = dict(outline=0, tick=0, construct=0, hatch=0)
    for ln in lines:
        kind = ln['kind']
        if kind == 'shade':
            continue
        if kind == 'tick' and rng.random() > 0.33:
            continue
        pts = ln['pts'] + ([ln['pts'][0]] if ln['closed'] else [])
        for run in _visible(pts, oid, ss, ln['oid']):
            for piece in _split_corners(run):
                Lp = float(np.sum(np.hypot(*(np.diff(np.asarray(piece), axis=0)).T)))
                if Lp < 3:
                    continue
                if kind == 'construct':
                    ch.stroke(piece, 1.5, 0.42 * ln['w'] / 0.45, wob=1.2, over=(4, 14), taper=(20, 60))
                elif kind == 'tick':
                    ch.stroke(piece, 1.7, 0.65, wob=0.25, over=(0.3, 1.5), taper=(1.0, 2.0))
                else:
                    press = 0.55 + 0.45 * ln['w'] * rng.uniform(0.75, 1.0)
                    ch.stroke(piece, 2.1, press, wob=0.8)
                    if Lp > 40 and rng.random() < 0.22:
                        # gone over again, a little off the first line
                        ch.stroke(np.asarray(piece) + rng.normal(0, 0.9, 2), 1.7, press * 0.55, wob=1.0)
                counts[kind if kind in counts else 'outline'] += 1
    # the hatching: the biggest shaded face on the Bund that shows, and the Shanghai Tower's shaded side
    shades = [ln for ln in lines if ln['kind'] == 'shade']
    def area(p):
        p = np.asarray(p)
        return 0.5 * abs(np.dot(p[:, 0], np.roll(p[:, 1], 1)) - np.dot(p[:, 1], np.roll(p[:, 0], 1)))
    bund = sorted([s for s in shades if area(s['pts']) < 0.05 * W * H], key=lambda s: -area(s['pts']))
    picked, used = [], 0
    for s in bund:
        if used >= 1:
            break
        if np.mean(np.asarray(s['pts'])[:, 0]) < 0.45 * W:
            continue
        picked.append((s, -1.05, 4.5))
        used += 1
    st = [s for s in shades if s is not None and len(s['pts']) > 40]
    if st:
        picked.append((max(st, key=lambda s: area(s['pts'])), -1.2, 5.5))
    for s, ang, sp in picked:
        counts['hatch'] += _hatch(ch, s['pts'], oid, ss, s['oid'], rng, spacing=sp, angle=ang)
    counts['loose'] = _loose(ch, sc, L, rng, text_boxes)
    img = ch.img
    # faint inside the page's words (the text must read from the first moment)
    calm = np.ones((H, W), np.float32)
    for (bx, by) in text_boxes:
        box = np.zeros((H, W), np.float32)
        box[:int(by * H), :int(bx * W)] = 1
        calm = np.minimum(calm, 1 - 0.65 * ndi.gaussian_filter(box, 30))
    img = img * calm
    half = img.reshape(H // 2, 2, W // 2, 2).mean(axis=(1, 3))
    return np.clip(half * 1.15, 0, 1), counts
