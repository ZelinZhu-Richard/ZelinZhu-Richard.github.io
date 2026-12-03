"""Previews of the Shanghai painting's opening and its moving layer, made without a browser.

    python3 workspace/static/tools/shanghai/preview.py [--art DIR] [--out DIR] [--form desktop|phone]

It reads what make.py and life.py wrote (the plate, the sketch, the stage map, the sprite sheet and shanghai.json)
and runs the actors' scripts the way the page's engine is meant to (a small model of it, below), then writes to
--out (default workspace/home/_dev/static/shanghai-life/preview, git-ignored):

  sprites-dark.png, sprites-light.png  every frame at 4x, each cycle on its own row, on a night and a pale ground
  opening-<form>.png                   six moments of the opening: the chalk sketch, then each stage brushed in
  life-<form>.png                      12 moments across 60 s of the life loop, the lower-right 60% at full size
  life-<form>-zoom.png                 the same moments, the promenade and the river near the foot, at 2x
  cycle-<name>.gif                     each cycle, looping, 480 px wide

The engine model: a walk moves the actor's ground point at the step's speed (px/s) towards 'to', easing its scale
from where it was to the step's 'scale'; frames advance at the cycle's fps; a sprite faces left (mirrored about its
anchor) while it moves left. play runs a cycle 'times' times; wait holds the last frame; hide makes it invisible;
teleport jumps. Lights are additive soft dots (windows: soft rectangles).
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

STATIC = os.path.dirname(os.path.dirname(HERE))
WORKSPACE = os.path.dirname(STATIC)
GROUND = np.array([0x12, 0x11, 0x2a], np.float32) / 255
CHALK = np.array([0xcf, 0xc8, 0xe8], np.float32) / 255


def load(art, name):
    return Image.open(os.path.join(art, name))


class Sheet:
    def __init__(self, art, doc):
        im = load(art, doc['sprites']['src']).convert('RGBA')
        a = np.asarray(im, np.float32) / 255
        self.rgb, self.a = a[..., :3], a[..., 3]
        self.frames = doc['sprites']['frames']

    def get(self, name):
        x, y, w, h, ax, ay = self.frames[name]
        return self.rgb[y:y + h, x:x + w], self.a[y:y + h, x:x + w], ax, ay


# ------------------------------------------------------------------------------------------------
# the engine, modelled
# ------------------------------------------------------------------------------------------------
class Actor:
    def __init__(self, spec, cycles, seed):
        self.spec = spec
        self.cycles = cycles
        self.rng = np.random.default_rng(seed)
        self.timeline = []
        self.simulate(900.0)

    def simulate(self, T):
        """Run the script for T seconds: a list of segments (t0, t1, kind, data)."""
        s = self.spec
        x, y = None, None
        scale = s.get('scale', 1.0)
        face = 1
        cyc = None
        t = 0.0
        steps = s['script']
        i = 0
        guard = 0
        while t < T and guard < 100000:
            guard += 1
            st = steps[i % len(steps)]
            i += 1
            d = st['do']
            if d == 'teleport':
                x, y = st['to']
                scale = st.get('scale', scale)
            elif d == 'face':
                face = -1 if st['dir'] == 'left' else 1
            elif d == 'walk':
                tx, ty = st['to']
                if x is None:
                    x, y = tx, ty
                L = float(np.hypot(tx - x, ty - y))
                dur = L / max(st['speed'], 1e-6)
                if tx < x - 1e-6:
                    face = -1
                elif tx > x + 1e-6:
                    face = 1
                cyc = st['cycle']
                self.timeline.append((t, t + dur, 'walk', dict(x0=x, y0=y, x1=tx, y1=ty, s0=scale,
                                                               s1=st.get('scale', scale), face=face, cycle=cyc)))
                t += dur
                x, y = tx, ty
                scale = st.get('scale', scale)
            elif d == 'play':
                cyc = st['cycle']
                c = self.cycles[cyc]
                dur = len(c['frames']) / c['fps'] * st.get('times', 1)
                self.timeline.append((t, t + dur, 'play', dict(x=x, y=y, s=scale, face=face, cycle=cyc)))
                t += dur
            elif d == 'wait':
                lo, hi = st['seconds']
                dur = float(self.rng.uniform(lo, hi))
                self.timeline.append((t, t + dur, 'wait', dict(x=x, y=y, s=scale, face=face, cycle=cyc)))
                t += dur
            elif d == 'hide':
                lo, hi = st['seconds']
                dur = float(self.rng.uniform(lo, hi))
                self.timeline.append((t, t + dur, 'hide', {}))
                t += dur

    def at(self, t):
        for t0, t1, kind, d in self.timeline:
            if t0 <= t < t1:
                if kind == 'hide' or d.get('cycle') is None or d.get('x', 0) is None:
                    return None
                c = self.cycles[d['cycle']]
                n = len(c['frames'])
                if kind == 'walk':
                    k = (t - t0) / max(t1 - t0, 1e-9)
                    x = d['x0'] + (d['x1'] - d['x0']) * k
                    y = d['y0'] + (d['y1'] - d['y0']) * k
                    s = d['s0'] + (d['s1'] - d['s0']) * k
                    fi = int((t - t0) * c['fps']) % n
                elif kind == 'play':
                    x, y, s = d['x'], d['y'], d['s']
                    fi = min(n - 1, int((t - t0) * c['fps']) % n)
                else:
                    x, y, s = d['x'], d['y'], d['s']
                    fi = n - 1 if c['frames'][0].startswith(('cat',)) else 0
                return dict(frame=c['frames'][fi], x=x, y=y, s=s, flip=d['face'] < 0)
        return None


def blit(canvas, sheet, frame, x, y, s, flip, shadow=False, reflect=False):
    rgb, a, ax, ay = sheet.get(frame)
    h, w = a.shape
    W2, H2 = max(1, int(round(w * s))), max(1, int(round(h * s)))
    # Pillow resizes RGBA as straight alpha (premultiplying inside), as a browser's canvas does
    rgba = np.dstack([rgb, a])
    im = Image.fromarray((rgba * 255 + 0.5).astype(np.uint8), 'RGBA').resize((W2, H2), Image.BILINEAR)
    st = np.asarray(im, np.float32) / 255
    pm = np.dstack([st[..., :3] * st[..., 3:4], st[..., 3]])
    if flip:
        pm = pm[:, ::-1]
        axs = (w - ax) * s
    else:
        axs = ax * s
    ox, oy = x - axs, y - ay * s
    H, W = canvas.shape[:2]
    if shadow:
        sw, sh = w * s * 0.42, max(1.0, w * s * 0.10)
        yy, xx = np.mgrid[0:H, 0:W] if False else (None, None)
        x0, x1 = int(max(0, x - sw - 2)), int(min(W, x + sw + 3))
        y0, y1 = int(max(0, y - sh - 2)), int(min(H, y + sh + 3))
        if x1 > x0 and y1 > y0:
            gy, gx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
            q = ((gx - x) / sw) ** 2 + ((gy - y - 0.5) / sh) ** 2
            al = np.clip(1 - q, 0, 1) ** 1.5 * 0.45
            canvas[y0:y1, x0:x1] *= (1 - al[..., None])
    if reflect:
        rf = pm[::-1].copy()
        rows = np.arange(rf.shape[0])[:, None]
        brk = 0.5 + 0.5 * np.sin(rows * 1.7 + x * 0.05)
        rf *= (0.32 * brk * np.exp(-rows / max(4.0, rf.shape[0] * 0.8)))[..., None]
        _comp(canvas, rf, ox, y + 1)
    _comp(canvas, pm, ox, oy)


def _comp(canvas, pm, ox, oy):
    H, W = canvas.shape[:2]
    h, w = pm.shape[:2]
    x0, y0 = int(round(ox)), int(round(oy))
    sx0, sy0 = max(0, -x0), max(0, -y0)
    dx0, dy0 = max(0, x0), max(0, y0)
    dx1, dy1 = min(W, x0 + w), min(H, y0 + h)
    if dx1 <= dx0 or dy1 <= dy0:
        return
    src = pm[sy0:sy0 + dy1 - dy0, sx0:sx0 + dx1 - dx0]
    dst = canvas[dy0:dy1, dx0:dx1]
    dst[:] = src[..., :3] + dst * (1 - src[..., 3:4])


def hexf(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)], np.float32)


def draw_lights(canvas, lights, t, seed=1):
    rng = np.random.default_rng(seed)
    H, W = canvas.shape[:2]
    for i, L in enumerate(lights):
        lo, hi = L['period']
        P = float(rng.uniform(lo, hi))
        ph = float(L.get('phase', rng.random()))
        k = L['kind']
        if k == 'window':
            on = int((t + ph * P) / P) % 2 == 0
            v = L['max'] if on else L['min']
        elif k == 'blink':
            q = ((t / P) + ph) % 1.0
            v = L['max'] if q < 0.12 else L['min']
        else:
            v = L['min'] + (L['max'] - L['min']) * (0.5 + 0.5 * np.sin(2 * np.pi * (t / P + ph)))
        if v <= 0.001:
            continue
        if isinstance(L['color'], list):
            cs = [hexf(c) for c in L['color']]
            q = (t / P + ph) % len(cs)
            j = int(q)
            f = q - j
            col = cs[j] * (1 - f) + cs[(j + 1) % len(cs)] * f
        else:
            col = hexf(L['color'])
        if k == 'window':
            x0, y0 = L['x'] - L['w'] / 2, L['y'] - L['h'] / 2
            xa, xb, ya, yb = int(max(0, x0 - 2)), int(min(W, x0 + L['w'] + 3)), int(max(0, y0 - 2)), int(
                min(H, y0 + L['h'] + 3))
            if xb <= xa or yb <= ya:
                continue
            gy, gx = np.mgrid[ya:yb, xa:xb].astype(np.float32) + 0.5
            m = np.clip(L['w'] / 2 + 0.6 - np.abs(gx - L['x']), 0, 1) * np.clip(L['h'] / 2 + 0.6 - np.abs(gy - L['y']),
                                                                                0, 1)
            canvas[ya:yb, xa:xb] += m[..., None] * col * v
        else:
            r = L['r']
            xa, xb, ya, yb = int(max(0, L['x'] - r - 1)), int(min(W, L['x'] + r + 2)), int(max(0, L['y'] - r - 1)), int(
                min(H, L['y'] + r + 2))
            if xb <= xa or yb <= ya:
                continue
            gy, gx = np.mgrid[ya:yb, xa:xb].astype(np.float32) + 0.5
            d = np.hypot(gx - L['x'], gy - L['y']) / r
            m = np.clip(1 - d, 0, 1) ** 2
            canvas[ya:yb, xa:xb] += m[..., None] * col * v
    np.clip(canvas, 0, 1, out=canvas)


def life_frame(plate, sheet, actors, lights, t, form_doc):
    c = plate.copy()
    draw_lights(c, lights, t)
    vis = []
    for a in actors:
        st = a.at(t)
        if st is not None:
            vis.append((0 if a.spec['layer'] == 'back' else 1, st['y'], a, st))
    for _, _, a, st in sorted(vis, key=lambda v: (v[0], v[1])):
        blit(c, sheet, st['frame'], st['x'], st['y'], st['s'], st['flip'], shadow=a.spec['shadow'],
             reflect=a.spec['reflect'])
    return np.clip(c, 0, 1)


def still_frame(plate, sheet, form_doc):
    c = plate.copy()
    for s in form_doc['stillActors']:
        blit(c, sheet, s['sprite'], s['x'], s['y'], s['scale'], s['flip'], shadow=s.get('shadow', False),
             reflect=s.get('reflect', False))
    return np.clip(c, 0, 1)


# ------------------------------------------------------------------------------------------------
# the opening, modelled: the brushes that bring each stage in
# ------------------------------------------------------------------------------------------------
def brush_field(W, H, seed):
    """A field of overlapping brush strokes (random, elongated, mostly level), 0..1: where in its stage each pixel is
    reached. The page's own reveal is the engine's; this is only an approximation for judging."""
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
                    np.float32) / 40.0     # stage 1..5
    bf = brush_field(W, H, 5)
    base = GROUND[None, None, :] * (1 - 0.55 * sk[..., None]) + CHALK[None, None, :] * 0.55 * sk[..., None]
    shots = []
    for T in (0.0, 1.55, 2.55, 3.55, 4.55, 5.6):
        # a pixel of stage s is painted once the stage clock passes s - 1 + its place in the brush field
        reached = np.clip((T - (st - 1) - bf * 0.9) / 0.12, 0, 1)
        shots.append(base * (1 - reached[..., None]) + plate * reached[..., None])
    return shots


def contact_sheets(sheet, doc, out):
    rows = []
    for cname, c in doc['cycles'].items():
        rows.append([sheet.get(f) for f in c['frames']])
    for tag, bg in (('dark', (0x2b, 0x25, 0x33)), ('light', (0xd8, 0xd2, 0xc8))):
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
        im = Image.fromarray((np.clip(can, 0, 1) * 255).astype(np.uint8))
        im = im.resize((im.width * cw, im.height * cw), Image.NEAREST)
        im.save(os.path.join(out, f'sprites-{tag}.png'))


def cycle_gifs(sheet, doc, out):
    for cname, c in doc['cycles'].items():
        frs = [sheet.get(f) for f in c['frames']]
        Wm = max(max(f[3] for f in frs), 1) + max(f[1].shape[1] - f[2] for f in frs) + 4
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
            im = Image.fromarray((np.clip(can, 0, 1) * 255).astype(np.uint8)).resize((Wm * k, Hm * k), Image.NEAREST)
            if im.width > 480:
                im = im.resize((480, int(im.height * 480 / im.width)), Image.LANCZOS)
            ims.append(im.convert('P', palette=Image.ADAPTIVE))
        ims[0].save(os.path.join(out, f'cycle-{cname}.gif'), save_all=True, append_images=ims[1:],
                    duration=int(1000 / c['fps']), loop=0)


QUIET = {'desktop': [(0.55, 0.60), (0.50, 0.88)], 'phone': [(1.0, 0.55)]}


def check_quiet(doc, sheet, seconds=900.0, dt=0.25):
    """Run every actor for 15 minutes and report any time its sprite's box enters the words' area."""
    bad = []
    for form, fd in doc['forms'].items():
        W, H = fd['size']
        for i, sp in enumerate(fd['actors']):
            a = Actor(sp, doc['cycles'], 100 + i)
            worst = 0.0
            for t in np.arange(0, seconds, dt):
                st = a.at(t)
                if st is None:
                    continue
                x, y, w, h, ax, ay = sheet.frames[st['frame']]
                s = st['s']
                x0 = st['x'] - ((w - ax) if st['flip'] else ax) * s
                y0 = st['y'] - ay * s
                x1, y1 = x0 + w * s, y0 + h * s
                for bx, by in QUIET[form]:
                    ix = min(x1, bx * W) - max(x0, 0)
                    iy = min(y1, by * H) - max(y0, 0)
                    if ix > 0 and iy > 0 and x1 > 0 and y1 > 0 and x0 < W and y0 < H:
                        worst = max(worst, ix * iy)
            if worst > 0:
                bad.append((form, sp['id'], round(worst, 1)))
    return bad


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--art', default=os.path.join(STATIC, 'art'))
    ap.add_argument('--out', default=os.path.join(WORKSPACE, 'home', '_dev', 'static', 'shanghai-life', 'preview'))
    ap.add_argument('--form', choices=['desktop', 'phone'])
    ap.add_argument('--only', choices=['sprites', 'opening', 'life', 'gifs', 'check'])
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    with open(os.path.join(a.art, 'shanghai.json')) as fh:
        doc = json.load(fh)
    sheet = Sheet(a.art, doc)
    if a.only in (None, 'check'):
        bad = check_quiet(doc, sheet)
        print('actors entering the words\' area in 15 minutes:', bad or 'none')
    if a.only in (None, 'sprites'):
        contact_sheets(sheet, doc, a.out)
    if a.only in (None, 'gifs'):
        cycle_gifs(sheet, doc, a.out)
    for form in ([a.form] if a.form else ['desktop', 'phone']):
        fd = doc['forms'][form]
        plate = np.asarray(load(a.art, fd['plate']).convert('RGB'), np.float32) / 255
        H, W = plate.shape[:2]
        if a.only in (None, 'opening'):
            shots = opening(a.art, form, plate)
            s = 0.25 if form == 'desktop' else 0.3
            tiles = [Image.fromarray((sh * 255).astype(np.uint8)).resize((int(W * s), int(H * s)), Image.LANCZOS)
                     for sh in shots]
            cols = 3 if form == 'desktop' else 6
            tw, th = tiles[0].size
            rows = (len(tiles) + cols - 1) // cols
            board = Image.new('RGB', (cols * tw + (cols - 1) * 6, rows * th + (rows - 1) * 6), (0, 0, 0))
            for i, tile in enumerate(tiles):
                board.paste(tile, ((i % cols) * (tw + 6), (i // cols) * (th + 6)))
            board.save(os.path.join(a.out, f'opening-{form}.png'))
        if a.only in (None, 'life'):
            actors = [Actor(sp, doc['cycles'], 100 + i) for i, sp in enumerate(fd['actors'])]
            times = np.linspace(4, 59, 12)
            frames = [life_frame(plate, sheet, actors, fd['lights'], t, fd) for t in times]
            if form == 'desktop':
                box = (int(W * 0.4), int(H * 0.4), W, H)
                zoom = (1100, 1150, 1700, 1500)
            else:
                box = (0, int(H * 0.4), W, H)
                zoom = (200, 1500, 800, 1920)
            tiles = [Image.fromarray((f[box[1]:box[3], box[0]:box[2]] * 255).astype(np.uint8)) for f in frames]
            tw, th = tiles[0].size
            sc = 0.5
            tiles = [t_.resize((int(tw * sc), int(th * sc)), Image.LANCZOS) for t_ in tiles]
            tw, th = tiles[0].size
            board = Image.new('RGB', (3 * tw + 12, 4 * th + 18), (0, 0, 0))
            for i, tile in enumerate(tiles):
                board.paste(tile, ((i % 3) * (tw + 6), (i // 3) * (th + 6)))
            board.save(os.path.join(a.out, f'life-{form}.png'))
            zt = [Image.fromarray((f[zoom[1]:zoom[3], zoom[0]:zoom[2]] * 255).astype(np.uint8)) for f in frames[:6]]
            zw, zh = zt[0].size
            zb = Image.new('RGB', (2 * zw * 2 + 6, 3 * zh * 2 + 12), (0, 0, 0))
            for i, tile in enumerate(zt):
                zb.paste(tile.resize((zw * 2, zh * 2), Image.LANCZOS), ((i % 2) * (zw * 2 + 6), (i // 2) * (zh * 2 + 6)))
            zb.save(os.path.join(a.out, f'life-{form}-zoom.png'))
            Image.fromarray((still_frame(plate, sheet, fd) * 255).astype(np.uint8)).save(
                os.path.join(a.out, f'still-{form}.png'))
            # the big frame at t = 30 s, for a close look
            Image.fromarray((frames[6] * 255).astype(np.uint8)).save(os.path.join(a.out, f'life-{form}-full.png'))
    print('previews in', a.out)


if __name__ == '__main__':
    main()
