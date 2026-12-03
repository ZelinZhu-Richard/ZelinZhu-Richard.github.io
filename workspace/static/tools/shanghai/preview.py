"""Previews of the Shanghai painting's opening and its moving layer, made without a browser.

    python3 workspace/static/tools/shanghai/preview.py [--art DIR] [--out DIR] [--form desktop|phone]
                                                       [--only check|sprites|opening|life|gifs|moments|strip]

It reads what make.py and life.py wrote (the plates, sketches, stage maps, occluder masks, the two sprite sheets and
shanghai.json) and runs the actors' scripts the way the page's engine is meant to (engine.py, a small model of it),
then writes to --out (default workspace/home/_dev/static/shanghai-life2/preview, git-ignored):

  sprites-dark.png, sprites-light.png  every frame at 4x, each cycle on its own row, on a night and a pale ground
  new-dark.png, new-light.png          the same for this pass's new cycles only
  opening-<form>.png                   six moments of the opening: the chalk sketch, then each stage brushed in
  life-<form>.png                      12 moments across 60 s of the life loop, the lower-right 60%
  life-<form>-zoom.png                 the same moments, the promenade and the river near the foot, at 2x
  still-<form>.png                     the still painting (reduced motion): plate, lights at rest, still actors
  strip-<form>-NN.png, strip-<form>.png  12 frames across 3 minutes of the life at full plate size, and a contact strip
  cycle-<name>.gif                     each cycle, looping, 480 px wide
  moment-<form>-<name>.gif / .png      each new moment as the page shows it (cropped round it, the plate behind,
                                       the occluders applied), 480 px wide, and a strip of its frames

The engine model: engine.py (walk, play, wait, hide, face, teleport, path along a Catmull-Rom curve, alpha, chains),
dragon.py (where life.js puts a chain's pieces). Draw order: by depth (life.js: an actor's depth, else 1 for the back
layer and 3 for the front; lights, the chart and the ticker 2 unless given; fireworks 0.5), then layer, then the
ground point's y; an occluder redraws its rectangle of the plate through the mask over everything shallower that
crosses it. The chart, the ticker and the fireworks are drawn here only roughly, as the contract describes them (the
page's own drawing is the engine's).
"""
import argparse
import json
import os
import sys

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import numpy as np  # noqa: E402
from PIL import Image, ImageDraw  # noqa: E402
from scipy import ndimage as ndi  # noqa: E402

import engine as EN  # noqa: E402
import dragon as DR  # noqa: E402

STATIC = os.path.dirname(os.path.dirname(HERE))
WORKSPACE = os.path.dirname(STATIC)
GROUND = np.array([0x12, 0x11, 0x2a], np.float32) / 255
CHALK = np.array([0xcf, 0xc8, 0xe8], np.float32) / 255
LIGHT_DEPTH = 4.0
NEW = ('dragon', 'porp', 'pigeon', 'lantern', 'loaf', 'cat2', 'catJump', 'vendor', 'smoke', 'cloud', 'corgi')


def load(art, name):
    return Image.open(os.path.join(art, name))


class Sheet:
    def __init__(self, art, doc):
        sheets = doc['sprites'] if isinstance(doc['sprites'], list) else [doc['sprites']]
        self.frames = {}
        for sh in sheets:
            im = load(art, sh['src']).convert('RGBA')
            a = np.asarray(im, np.float32) / 255
            for name, f in sh['frames'].items():
                x, y, w, h, ax, ay = f
                self.frames[name] = (a[y:y + h, x:x + w, :3], a[y:y + h, x:x + w, 3], ax, ay)

    def get(self, name):
        return self.frames[name]


def hexf(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)], np.float32)


# ------------------------------------------------------------------------------------------------
# drawing into a crop of the picture (box: x0, y0, x1, y1 in picture px)
# ------------------------------------------------------------------------------------------------
def _comp(canvas, pm, ox, oy, k=1.0):
    H, W = canvas.shape[:2]
    h, w = pm.shape[:2]
    x0, y0 = int(round(ox)), int(round(oy))
    sx0, sy0 = max(0, -x0), max(0, -y0)
    dx0, dy0 = max(0, x0), max(0, y0)
    dx1, dy1 = min(W, x0 + w), min(H, y0 + h)
    if dx1 <= dx0 or dy1 <= dy0:
        return
    src = pm[sy0:sy0 + dy1 - dy0, sx0:sx0 + dx1 - dx0] * k
    dst = canvas[dy0:dy1, dx0:dx1]
    dst[:] = src[..., :3] + dst * (1 - src[..., 3:4])


def blit(canvas, box, sheet, frame, x, y, s, flip, alpha=1.0, shadow=False, reflect=False):
    rgb, a, ax, ay = sheet.get(frame)
    h, w = a.shape
    W2, H2 = max(1, int(round(w * s))), max(1, int(round(h * s)))
    rgba = np.dstack([rgb, a])
    im = Image.fromarray((rgba * 255 + 0.5).astype(np.uint8), 'RGBA').resize((W2, H2), Image.BILINEAR)
    st = np.asarray(im, np.float32) / 255
    pm = np.dstack([st[..., :3] * st[..., 3:4], st[..., 3]])
    if flip:
        pm = pm[:, ::-1]
        axs = (w - ax) * s
    else:
        axs = ax * s
    ox, oy = x - axs - box[0], y - ay * s - box[1]
    H, W = canvas.shape[:2]
    if shadow:
        sw, sh = w * s * 0.42, max(1.0, w * s * 0.42 * 0.22)
        cx, cy = x - box[0], y - box[1]
        x0, x1 = int(max(0, cx - sw - 2)), int(min(W, cx + sw + 3))
        y0, y1 = int(max(0, cy - sh - 2)), int(min(H, cy + sh + 3))
        if x1 > x0 and y1 > y0:
            gy, gx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
            q = ((gx - cx) / sw) ** 2 + ((gy - cy - 0.5) / sh) ** 2
            al = np.clip(1 - q, 0, 1) ** 1.5 * 0.45 * alpha
            canvas[y0:y1, x0:x1] *= (1 - al[..., None])
    if reflect:
        top = pm[:int(round(ay * s))]
        if len(top):
            rf = top[::-1]
            rf = np.asarray(Image.fromarray(np.clip(rf * 255, 0, 255).astype(np.uint8), 'RGBA').resize(
                (rf.shape[1], max(1, int(rf.shape[0] * 0.55))), Image.BILINEAR), np.float32) / 255
            _comp(canvas, rf, ox, y - box[1] + 1, 0.35 * alpha)
    _comp(canvas, pm, ox, oy, alpha)


def draw_chain_crop(canvas, box, sheet, spec, actor, t, st):
    k = spec.get('scale', 1.0)
    fr = spec['frames']
    trail = actor.trail(t, (spec['segments'] + 3) * spec['spacing'] + 60)
    w = spec['wave']
    pieces = DR.chain_pieces(trail, t, segments=spec['segments'], spacing=spec['spacing'] / k,
                             wave=dict(amp=w['amp'] / k, length=w['length'] / k, speed=w['speed']), scale=k)
    byk = {'head': [sheet.get(n) for n in fr['head']], 'body': [sheet.get(n) for n in fr['body']],
           'tail': [sheet.get(n) for n in fr['tail']]}
    H, W = canvas.shape[:2]
    lay = np.zeros((H, W, 3), np.float32)
    la = np.zeros((H, W), np.float32)
    fi = int(np.floor(t * spec.get('fps', 6)))
    DR.draw_chain(lay, la, byk, pieces, scale=k, frame_index=fi, ox=box[0], oy=box[1], n=spec['segments'])
    al = st['alpha']
    canvas[:] = lay * al + canvas * (1 - la[..., None] * al)
    return pieces


def light_level(L, t, rng):
    lo, hi = L['period']
    P = float(rng.uniform(lo, hi))
    ph = float(L.get('phase', rng.random()))
    k = L['kind']
    if k == 'window':
        on = int((t + ph * P) / P) % 2 == 0
        v = L['max'] if on else L['min']
    elif k == 'blink':
        q = ((t / P) + ph) % 1.0
        v = L['min'] + (L['max'] - L['min']) * float(np.exp(-(((q - 0.5) * P) / 0.3) ** 2))
    else:
        v = L['min'] + (L['max'] - L['min']) * (0.5 + 0.5 * np.sin(2 * np.pi * (t / P + ph)))
    if isinstance(L['color'], list):
        cs = [hexf(c) for c in L['color']]
        q = (t / P + ph) % len(cs)
        j = int(q)
        f = q - j
        col = cs[j] * (1 - f) + cs[(j + 1) % len(cs)] * f
    else:
        col = hexf(L['color'])
    return v, col


def draw_lights(canvas, box, lights, t, rest=False):
    rng = np.random.default_rng(len(lights))
    H, W = canvas.shape[:2]
    for L in lights:
        v, col = light_level(L, t, rng)
        if rest:
            v = (L['min'] + L['max']) / 2 if L['kind'] != 'window' else L['max'] * (rng.random() < 0.6)
        if v <= 0.001:
            continue
        if L['kind'] == 'window':
            x0, y0 = L['x'] - box[0], L['y'] - box[1]
            xa, xb, ya, yb = int(max(0, x0 - 2)), int(min(W, x0 + L['w'] + 3)), int(max(0, y0 - 2)), int(
                min(H, y0 + L['h'] + 3))
            if xb <= xa or yb <= ya:
                continue
            gy, gx = np.mgrid[ya:yb, xa:xb].astype(np.float32) + 0.5
            m = np.clip(L['w'] / 2 + 0.6 - np.abs(gx - x0 - L['w'] / 2), 0, 1) * np.clip(
                L['h'] / 2 + 0.6 - np.abs(gy - y0 - L['h'] / 2), 0, 1)
            canvas[ya:yb, xa:xb] += m[..., None] * col * v
        else:
            r = L['r'] * 1.5
            cx, cy = L['x'] - box[0], L['y'] - box[1]
            xa, xb, ya, yb = int(max(0, cx - r - 1)), int(min(W, cx + r + 2)), int(max(0, cy - r - 1)), int(
                min(H, cy + r + 2))
            if xb <= xa or yb <= ya:
                continue
            gy, gx = np.mgrid[ya:yb, xa:xb].astype(np.float32) + 0.5
            d = np.hypot(gx - cx, gy - cy) / r
            m = np.clip(1 - d, 0, 1) ** 2
            canvas[ya:yb, xa:xb] += m[..., None] * col * v
    np.clip(canvas, 0, 1, out=canvas)


def _quad_box(q):
    xs, ys = [p[0] for p in q], [p[1] for p in q]
    return min(xs), min(ys), max(xs), max(ys)


def _outside(q, box):
    x0, y0, x1, y1 = _quad_box(q)
    return x1 < box[0] + 2 or y1 < box[1] + 2 or x0 > box[2] - 8 or y0 > box[3] - 8


def draw_chart(canvas, box, ch, t):
    """The candlestick chart as the contract describes it: candles drawn one by one, left to right, over `period`
    seconds; the trend rising with pullbacks; then it scrolls on. Rising red, falling green, glowing a little."""
    if _outside(ch['quad'], box):
        return
    x0, y0, x1, y1 = _quad_box(ch['quad'])
    n = ch['candles']
    per = ch['period']
    rng = np.random.default_rng(3)
    walk = np.cumsum(rng.normal(0.25, 1.0, 400))
    opens = np.concatenate([[0], walk[:-1]])
    k = t / per * n                         # candles drawn so far, in all
    first = max(0, int(k) - n + 1)
    lo, hi = walk[first:first + n + 1].min() - 1.5, walk[first:first + n + 1].max() + 1.5
    cw = (x1 - x0) / n
    up, dn = hexf(ch['up']), hexf(ch['down'])
    for i in range(first, int(k) + 1):
        f = min(1.0, k - i)
        if f <= 0:
            continue
        j = i - first
        o, c = opens[i], opens[i] + (walk[i] - opens[i]) * f
        h_, l_ = max(o, c) + abs(rng.normal(0, 0.4)), min(o, c) - abs(rng.normal(0, 0.4))
        col = up if c >= o else dn

        def Y(v):
            return y1 - 3 - (v - lo) / (hi - lo + 1e-6) * (y1 - y0 - 6)
        cx = x0 + (j + 0.5) * cw - box[0]
        ya, yb = Y(max(o, c)) - box[1], Y(min(o, c)) - box[1]
        wa, wb = Y(h_) - box[1], Y(l_) - box[1]
        H, W = canvas.shape[:2]
        xa, xb = int(round(cx - cw * 0.32)), int(round(cx + cw * 0.32)) + 1
        if 0 <= xa < W and 0 <= int(round(cx)) < W:
            canvas[max(0, int(wa)):max(0, int(wb) + 1), int(round(cx))] += col * 0.55
            canvas[max(0, int(ya)):max(0, int(yb) + 1), max(0, xa):min(W, xb)] += col * 0.85
    np.clip(canvas, 0, 1, out=canvas)


def draw_ticker(canvas, box, tk, t):
    if _outside(tk['quad'], box):
        return
    x0, y0, x1, y1 = _quad_box(tk['quad'])
    rng = np.random.default_rng(5)
    items = rng.random(200)
    up, dn = hexf(tk['up']), hexf(tk['down'])
    step = 7.0
    off = (t * tk['speed']) % (step * 200)
    H, W = canvas.shape[:2]
    ym = (y0 + y1) / 2 - box[1]
    for i in range(200):
        x = x1 - ((i * step - off) % (step * 200)) - box[0]
        if not (x0 - box[0] <= x <= x1 - box[0] - 3):
            continue
        u = items[i] > 0.45
        col = up if u else dn
        hgt = (y1 - y0) * 0.32
        for dy in range(int(hgt) + 1):
            w_ = (dy / max(hgt, 1)) * 1.6 if u else (1 - dy / max(hgt, 1)) * 1.6
            yy = int(ym - hgt / 2 + dy)
            if 0 <= yy < H:
                xa, xb = int(x + 1.5 - w_), int(x + 1.5 + w_) + 1
                canvas[yy, max(0, xa):min(W, xb)] += col * 0.7
        if 0 <= int(ym) < H:
            canvas[int(ym), max(0, int(x + 4)):max(0, int(x + 6))] += col * 0.4
    np.clip(canvas, 0, 1, out=canvas)


def draw_fireworks(canvas, box, fw, t, show_at):
    """Fireworks as the contract describes them: a short burst of soft blooms, muted, reflected faintly."""
    x0, y0, w, h = fw['area']
    dt = t - show_at
    if dt < 0 or dt > 7:
        return
    rng = np.random.default_rng(11)
    H, W = canvas.shape[:2]
    nb = 4
    for b in range(nb):
        tb = dt - b * 1.3
        if tb < 0 or tb > 2.6:
            continue
        cx, cy = x0 + rng.uniform(0.1, 0.9) * w, y0 + rng.uniform(0.1, 0.7) * h
        col = hexf(fw['colors'][b % len(fw['colors'])])
        rad = 36 * (1 - np.exp(-tb * 2.2))
        fade = np.exp(-tb * 1.2) * 0.6
        for i in range(40):
            a = 2 * np.pi * i / 40
            px, py = cx + np.cos(a) * rad, cy + np.sin(a) * rad + 6 * tb * tb
            for (qx, qy, kk) in ((px, py, 1.0), (px, 2 * fw['reflect'] - py, 0.22)):
                if kk < 1 and qy < fw['reflect']:
                    continue
                ix, iy = int(qx - box[0]), int(qy - box[1])
                if 1 <= ix < W - 1 and 1 <= iy < H - 1:
                    canvas[iy - 1:iy + 2, ix - 1:ix + 2] += col * fade * kk * 0.5
                    canvas[iy, ix] += col * fade * kk * 0.6
    np.clip(canvas, 0, 1, out=canvas)


class Scene:
    def __init__(self, art, doc, form, T=900.0):
        self.art, self.doc, self.form = art, doc, form
        self.fd = doc['forms'][form]
        self.sheet = Sheet(art, doc)
        self.plate = np.asarray(load(art, self.fd['plate']).convert('RGB'), np.float32) / 255
        H, W = self.plate.shape[:2]
        mk = self.fd.get('mask')
        self.mask = (np.asarray(load(art, mk).convert('L').resize((W, H), Image.BILINEAR), np.float32) / 255
                     if mk else None)
        self.actors = [EN.Actor(sp, doc['cycles'], 100 + i, T=T) for i, sp in enumerate(self.fd['actors'])]
        self.fw_at = 20.0

    def render(self, t, box=None, still=False):
        H, W = self.plate.shape[:2]
        box = box or (0, 0, W, H)
        x0, y0, x1, y1 = box
        c = self.plate[y0:y1, x0:x1].copy()
        items = []
        if still:
            for s_ in self.fd['stillActors']:
                items.append((5.0, 1, s_['y'], 'still', s_))
        else:
            for a in self.actors:
                st = a.at(t)
                if st is None:
                    continue
                items.append((a.spec.get('depth', 5), 0 if a.spec.get('layer') == 'back' else 1, st['y'], a, st))
        for oc in self.fd.get('occluders', []):
            items.append((oc['depth'], -1, 0, 'occ', oc))
        # lights, the chart and the ticker at their depth (life.js: 2 unless given), fireworks at 0.5
        for dz in sorted({L.get('depth', 2.0) for L in self.fd['lights']}):
            items.append((dz, -1, 0, 'lights', [L for L in self.fd['lights'] if L.get('depth', 2.0) == dz]))
        items.append((2.0, -1, 1, 'panels', None))
        items.append((0.5, -1, 1, 'fireworks', None))
        for d, lay, yy, a, st in sorted(items, key=lambda v: (v[0], v[1], v[2])):
            if a == 'occ':
                if self.mask is None or still:
                    continue
                rx, ry, rw, rh = st['rect']
                ax0, ay0, ax1, ay1 = max(x0, rx), max(y0, ry), min(x1, rx + rw), min(y1, ry + rh)
                if ax1 > ax0 and ay1 > ay0:
                    m = self.mask[ay0:ay1, ax0:ax1][..., None]
                    sl = (slice(ay0 - y0, ay1 - y0), slice(ax0 - x0, ax1 - x0))
                    c[sl] = self.plate[ay0:ay1, ax0:ax1] * m + c[sl] * (1 - m)
            elif a == 'lights':
                draw_lights(c, box, st, t, rest=still)
            elif a == 'panels':
                if not still:
                    for ch in self.fd.get('charts', []):
                        draw_chart(c, box, ch, t)
                    for tk in self.fd.get('tickers', []):
                        draw_ticker(c, box, tk, t)
            elif a == 'fireworks':
                if not still:
                    for fw in self.fd.get('fireworks', []):
                        draw_fireworks(c, box, fw, t, self.fw_at)
            elif a == 'still':
                blit(c, box, self.sheet, st['sprite'], st['x'], st['y'], st.get('scale', 1), st.get('flip', False),
                     shadow=st.get('shadow', False), reflect=st.get('reflect', False))
            elif a.spec.get('kind') == 'chain':
                draw_chain_crop(c, box, self.sheet, a.spec, a, t, st)
            else:
                blit(c, box, self.sheet, st['frame'], st['x'], st['y'], st['s'], st['flip'], st['alpha'],
                     shadow=a.spec.get('shadow', False), reflect=a.spec.get('reflect', False))
        return np.clip(c, 0, 1)

    def find(self, aid, cond, t0=0.0, t1=880.0):
        t0 = float(t0)
        a = next(a for a in self.actors if a.spec['id'] == aid)
        t = t0
        while t < t1:
            st = a.at(t)
            if st is not None and cond(st):
                return t
            t += EN.DT
        return None


def to8(c):
    return (np.clip(c, 0, 1) * 255 + 0.5).astype(np.uint8)


# ------------------------------------------------------------------------------------------------
# the opening, modelled
# ------------------------------------------------------------------------------------------------
def brush_field(W, H, seed):
    rng = np.random.default_rng(seed)
    w, h = W // 4, H // 4
    im = Image.new('L', (w, h), 0)
    dr = ImageDraw.Draw(im)
    n = int(w * h / 90)
    for k in range(n):
        v = int(255 * k / n)
        x, y = rng.uniform(-20, w + 20), rng.uniform(-10, h + 10)
        L = rng.uniform(15, 45)
        a = rng.normal(0, 0.35)
        wd = rng.uniform(3, 7)
        dr.line([(x - L / 2 * np.cos(a), y - L / 2 * np.sin(a)), (x + L / 2 * np.cos(a), y + L / 2 * np.sin(a))],
                fill=v, width=int(wd))
    f = np.asarray(im.resize((W, H), Image.BILINEAR), np.float32) / 255
    return ndi.gaussian_filter(f, 1.0)


def opening(art, form, plate):
    H, W = plate.shape[:2]
    sk = np.asarray(load(art, f'shanghai-{form}-sketch.webp').convert('L').resize((W, H), Image.BILINEAR),
                    np.float32) / 255
    st = np.asarray(load(art, f'shanghai-{form}-stages.webp').convert('L').resize((W, H), Image.BILINEAR),
                    np.float32) / 40.0
    bf = brush_field(W, H, 5)
    base = GROUND[None, None, :] * (1 - 0.55 * sk[..., None]) + CHALK[None, None, :] * 0.55 * sk[..., None]
    shots = []
    for T in (0.0, 1.55, 2.55, 3.55, 4.55, 5.6):
        reached = np.clip((T - (st - 1) - bf * 0.9) / 0.12, 0, 1)
        shots.append(base * (1 - reached[..., None]) + plate * reached[..., None])
    return shots


# ------------------------------------------------------------------------------------------------
# sheets and cycle GIFs
# ------------------------------------------------------------------------------------------------
def contact_sheets(sheet, doc, out, only_new=False, tag=''):
    rows = []
    for cname, c in doc['cycles'].items():
        if only_new and not cname.startswith(NEW):
            continue
        rows.append([sheet.get(f) for f in c['frames']])
    if only_new:
        rows += [[sheet.get(n)] for n in sheet.frames if n.startswith('dragonStill')]
    for gname, bg in (('dark', (0x2b, 0x25, 0x33)), ('light', (0xd8, 0xd2, 0xc8))):
        cw = 4
        heights = [max(f[1].shape[0] for f in r) for r in rows]
        widths = [sum(f[1].shape[1] + 4 for f in r) for r in rows]
        Wt, Ht = max(widths), sum(h + 4 for h in heights)
        can = np.zeros((Ht, Wt, 3), np.float32) + np.array(bg, np.float32) / 255
        y = 0
        for r, h in zip(rows, heights):
            x = 0
            for rgb, a, ax, ay in r:
                hh, ww = a.shape
                can[y:y + hh, x:x + ww] = can[y:y + hh, x:x + ww] * (1 - a[..., None]) + rgb * a[..., None]
                x += ww + 4
            y += h + 4
        im = Image.fromarray(to8(can))
        im = im.resize((im.width * cw, im.height * cw), Image.NEAREST)
        im.save(os.path.join(out, f'{tag}sprites-{gname}.png' if not only_new else f'new-{gname}.png'))


def cycle_gifs(sheet, doc, out, only_new=False):
    for cname, c in doc['cycles'].items():
        if only_new and not cname.startswith(NEW):
            continue
        frs = [sheet.get(f) for f in c['frames']]
        axm = max(f[2] for f in frs) + 2
        aym = max(f[3] for f in frs) + 2
        Hm = aym + max(f[1].shape[0] - f[3] for f in frs) + 2
        Wm = axm + max(f[1].shape[1] - f[2] for f in frs) + 2
        k = max(1, int(480 / Wm))
        ims = []
        for rgb, a, ax, ay in frs:
            can = np.zeros((Hm, Wm, 3), np.float32) + np.array([0x2b, 0x25, 0x33], np.float32) / 255
            x0, y0 = axm - ax, aym - ay
            hh, ww = a.shape
            can[y0:y0 + hh, x0:x0 + ww] = can[y0:y0 + hh, x0:x0 + ww] * (1 - a[..., None]) + rgb * a[..., None]
            im = Image.fromarray(to8(can)).resize((Wm * k, Hm * k), Image.NEAREST)
            if im.width > 480:
                im = im.resize((480, max(1, int(im.height * 480 / im.width))), Image.LANCZOS)
            ims.append(im.convert('P', palette=Image.ADAPTIVE))
        ims[0].save(os.path.join(out, f'cycle-{cname}.gif'), save_all=True, append_images=ims[1:],
                    duration=int(1000 / c['fps']), loop=0)


# ------------------------------------------------------------------------------------------------
# the words' area
# ------------------------------------------------------------------------------------------------
QUIET = {'desktop': [(0.55, 0.60)], 'phone': [(1.0, 0.55)]}


def check_quiet(art, doc, seconds=900.0, dt=0.5):
    """Run every actor for 15 minutes and report any time its box (a chain's: all its pieces') enters the words'
    area, or leaves the picture by more than a quarter of its size."""
    bad = []
    sheet = Sheet(art, doc)
    for form, fd in doc['forms'].items():
        W, H = fd['size']
        for i, sp in enumerate(fd['actors']):
            a = EN.Actor(sp, doc['cycles'], 100 + i, T=seconds)
            worst = 0.0
            for t in np.arange(0, seconds, dt):
                st = a.at(t)
                if st is None:
                    continue
                boxes = []
                if sp.get('kind') == 'chain':
                    k = sp.get('scale', 1.0)
                    w = sp['wave']
                    trail = a.trail(t, (sp['segments'] + 3) * sp['spacing'] + 60)
                    n = sp['segments']
                    for kind, j, x, y, ang, fl in DR.chain_pieces(trail, t, segments=n,
                                                                 spacing=sp['spacing'] / k,
                                                                 wave=dict(amp=w['amp'] / k, length=w['length'] / k,
                                                                           speed=w['speed']), scale=k):
                        # the engine's box for a piece: a square round it as large as the frame can reach, turned
                        fl_ = sp['frames'][kind]
                        name = fl_[int((j - 1) * len(fl_) / (n - 2))] if kind == 'body' else fl_[0]
                        _, al_, ax_, ay_ = sheet.get(name)
                        hh, ww = al_.shape
                        r = np.hypot(max(ax_, ww - ax_), max(ay_, hh - ay_)) * k + 2
                        boxes.append((x - r, y - r, x + r, y + r))
                else:
                    rgb, al, ax, ay = sheet.get(st['frame'])
                    h, w = al.shape
                    s = st['s']
                    x0 = st['x'] - ((w - ax) if st['flip'] else ax) * s
                    y0 = st['y'] - ay * s
                    boxes.append((x0, y0, x0 + w * s, y0 + h * s))
                for (bx0, by0, bx1, by1) in boxes:
                    for qx, qy in QUIET[form]:
                        ix = min(bx1, qx * W) - max(bx0, 0)
                        iy = min(by1, qy * H) - max(by0, 0)
                        if ix > 0 and iy > 0 and bx1 > 0 and by1 > 0 and bx0 < W and by0 < H:
                            worst = max(worst, ix * iy)
            if worst > 0:
                bad.append((form, sp['id'], round(worst, 1)))
    return bad


# ------------------------------------------------------------------------------------------------
# moments
# ------------------------------------------------------------------------------------------------
def save_gif(frames, path, fps, width=480):
    ims = []
    for f in frames:
        im = Image.fromarray(to8(f))
        if im.width != width:
            im = im.resize((width, max(1, int(im.height * width / im.width))), Image.LANCZOS)
        ims.append(im.convert('P', palette=Image.ADAPTIVE))
    ims[0].save(path, save_all=True, append_images=ims[1:], duration=int(1000 / fps), loop=0)


def save_strip(frames, path, cols=4, width=None, label=None):
    tiles = [Image.fromarray(to8(f)) for f in frames]
    if width:
        tiles = [t.resize((width, max(1, int(t.height * width / t.width))), Image.LANCZOS) for t in tiles]
    tw, th = tiles[0].size
    rows = (len(tiles) + cols - 1) // cols
    b = Image.new('RGB', (cols * tw + (cols - 1) * 4, rows * th + (rows - 1) * 4), (0, 0, 0))
    for i, t in enumerate(tiles):
        b.paste(t, ((i % cols) * (tw + 4), (i // cols) * (th + 4)))
    b.save(path)


def moments(sc, out, form, which=None):
    """Each new moment as the page shows it: found in the life's 15 minutes, cropped round it."""
    W, H = sc.plate.shape[1], sc.plate.shape[0]
    D = form == 'desktop'
    res = {}

    def run(name, aid, cond, box, dur, fps, scale=None, strip_n=8, t_pad=0.0):
        if which and name not in which:
            return
        t0 = sc.find(aid, cond)
        if t0 is None:
            print('  no moment found for', name)
            return
        if box is None:
            a = next(a for a in sc.actors if a.spec['id'] == aid)
            st = a.at(t0)
            box = (int(st['x'] - 80), int(st['y'] - 55), int(st['x'] + 80), int(st['y'] + 35))
            scale = scale or 3
        t0 = max(0.0, t0 - t_pad)
        n = int(dur * fps)
        frames = [sc.render(t0 + i / fps, box) for i in range(n)]
        if scale:
            frames = [np.asarray(Image.fromarray(to8(f)).resize((int(f.shape[1] * scale), int(f.shape[0] * scale)),
                                                              Image.NEAREST if scale >= 2 else Image.LANCZOS),
                                 np.float32) / 255 for f in frames]
        save_gif(frames, os.path.join(out, f'moment-{form}-{name}.gif'), fps)
        idx = np.linspace(0, n - 1, strip_n).astype(int)
        save_strip([frames[i] for i in idx], os.path.join(out, f'moment-{form}-{name}.png'), cols=4)
        res[name] = t0
    vis = (lambda st: st['alpha'] > 0.05)
    if D:
        run('dragon-a', 'dragon', vis, (1380, 120, 2400, 1000), 40, 6, t_pad=0)
        tb = sc.find('dragon', lambda st: st['alpha'] > 0.05)
        tb = (sc.find('dragon', lambda st: st['alpha'] > 0.05 and st['y'] < 420 and st['x'] > 2250, (tb or 0) + 50)
              if tb is not None else None)
        if tb is not None and (not which or 'dragon-b' in which):
            n = 44 * 6
            frames = [sc.render(tb + i / 6, (1380, 120, 2400, 1000)) for i in range(n)]
            save_gif(frames, os.path.join(out, f'moment-{form}-dragon-b.gif'), 6)
            save_strip([frames[i] for i in np.linspace(0, n - 1, 8).astype(int)],
                       os.path.join(out, f'moment-{form}-dragon-b.png'), cols=4)
            res['dragon-b'] = tb
        run('dragon-loop', 'dragon', lambda st: abs(st['x'] - 1900) < 6 and st['y'] > 700, (1620, 560, 1980, 880),
            12, 10)
        run('porp-leap', 'porpA', lambda st: st['cycle'] == 'porpLeap', None, 1.6, 12)
        run('porp-roll', 'porpA', lambda st: st['cycle'] == 'porpRoll', None, 1.6, 12)
        run('porp-pair', 'porpPair', lambda st: st['cycle'] == 'porpPair', None, 1.6, 12)
        run('cat-bull', 'cat', lambda st: st['cycle'] == 'catJump', (1080, 1380, 1340, 1500), 12, 8, scale=2,
            t_pad=3)
        run('pigeons', 'pigeon0', lambda st: st['cycle'] == 'pigeonFly', (1280, 1240, 1520, 1440), 11, 10,
            scale=2, t_pad=1)
        run('lantern', 'lantern1', vis, (1150, 500, 1800, 1500), 70, 2)
        run('stall', 'vendor', vis, (1140, 1380, 1260, 1480), 4, 6, scale=4)
        run('cat2', 'cat2', lambda st: st['cycle'] == 'loafLook', (1300, 1320, 1400, 1390), 6, 4, scale=4, t_pad=1)
        run('corgi', 'corgi', lambda st: st['y'] < 1480, (1180, 1300, 1440, 1500), 6, 6, scale=2)
        run('clouds', 'cloudA', vis, (1380, 0, 2400, 700), 300, 0.25)
    else:
        run('dragon-a', 'dragon', vis, (0, 1000, 1080, 1460), 44, 6)
        run('dragon-loop', 'dragon', lambda st: abs(st['x'] - 760) < 6 and st['y'] > 1230, (520, 1140, 840, 1380),
            12, 10)
        run('porp-leap', 'porpA', lambda st: st['cycle'] == 'porpLeap', None, 1.6, 12)
        run('porp-pair', 'porpPair', lambda st: st['cycle'] == 'porpPair', None, 1.6, 12)
        run('cat-bull', 'cat', lambda st: st['cycle'] == 'catJump', (220, 1740, 420, 1880), 12, 8, scale=2, t_pad=3)
        run('lantern', 'lantern1', vis, (200, 1150, 900, 1900), 70, 2)
    return res


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--art', default=os.path.join(STATIC, 'art'))
    ap.add_argument('--out', default=os.path.join(WORKSPACE, 'home', '_dev', 'static', 'shanghai-life2', 'preview'))
    ap.add_argument('--form', choices=['desktop', 'phone'])
    ap.add_argument('--only', choices=['check', 'sprites', 'opening', 'life', 'gifs', 'moments', 'strip'])
    ap.add_argument('--which', help='moments: a comma-separated list of names (default all)')
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    with open(os.path.join(a.art, 'shanghai.json')) as fh:
        doc = json.load(fh)
    sheet = Sheet(a.art, doc)
    if a.only in (None, 'check'):
        bad = check_quiet(a.art, doc)
        print('actors entering the words\' area in 15 minutes:', bad or 'none')
    if a.only in (None, 'sprites'):
        contact_sheets(sheet, doc, a.out)
        contact_sheets(sheet, doc, a.out, only_new=True)
    if a.only in (None, 'gifs'):
        cycle_gifs(sheet, doc, a.out, only_new=True)
    for form in ([a.form] if a.form else ['desktop', 'phone']):
        fd = doc['forms'][form]
        plate = np.asarray(load(a.art, fd['plate']).convert('RGB'), np.float32) / 255
        H, W = plate.shape[:2]
        if a.only in (None, 'opening'):
            shots = opening(a.art, form, plate)
            s = 0.25 if form == 'desktop' else 0.3
            tiles = [Image.fromarray(to8(sh)).resize((int(W * s), int(H * s)), Image.LANCZOS) for sh in shots]
            cols = 3 if form == 'desktop' else 6
            tw, th = tiles[0].size
            rows = (len(tiles) + cols - 1) // cols
            board = Image.new('RGB', (cols * tw + (cols - 1) * 6, rows * th + (rows - 1) * 6), (0, 0, 0))
            for i, tile in enumerate(tiles):
                board.paste(tile, ((i % cols) * (tw + 6), (i // cols) * (th + 6)))
            board.save(os.path.join(a.out, f'opening-{form}.png'))
        if a.only in (None, 'life', 'strip', 'moments'):
            sc = Scene(a.art, doc, form)
        if a.only in (None, 'life'):
            Image.fromarray(to8(sc.render(0, still=True))).save(os.path.join(a.out, f'still-{form}.png'))
            times = np.linspace(4, 59, 12)
            frames = [sc.render(t) for t in times]
            if form == 'desktop':
                box = (int(W * 0.4), int(H * 0.4), W, H)
                zoom = (1100, 1150, 1700, 1500)
            else:
                box = (0, int(H * 0.4), W, H)
                zoom = (200, 1500, 800, 1920)
            tiles = [f[box[1]:box[3], box[0]:box[2]] for f in frames]
            save_strip(tiles, os.path.join(a.out, f'life-{form}.png'), cols=3,
                       width=int((box[2] - box[0]) * 0.5))
            save_strip([f[zoom[1]:zoom[3], zoom[0]:zoom[2]] for f in frames[:6]],
                       os.path.join(a.out, f'life-{form}-zoom.png'), cols=2, width=(zoom[2] - zoom[0]) * 2)
        if a.only in (None, 'strip'):
            times = np.linspace(5, 185, 12)
            frames = []
            for i, t in enumerate(times):
                f = sc.render(t)
                Image.fromarray(to8(f)).save(os.path.join(a.out, f'strip-{form}-{i:02d}.png'))
                frames.append(f)
            save_strip(frames, os.path.join(a.out, f'strip-{form}.png'), cols=3, width=int(W * 0.3))
        if a.only in (None, 'moments'):
            res = moments(sc, a.out, form, a.which.split(',') if a.which else None)
            print(form, 'moments at', {k: round(v, 1) for k, v in res.items()})
    print('previews in', a.out)


if __name__ == '__main__':
    main()
