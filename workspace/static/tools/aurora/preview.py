"""Previews of the aurora painting's opening and life, for judging them without a browser.

    python3 workspace/static/tools/aurora/preview.py [--only sheets|opening|life|strip|gifs|moments|still|strips]
                                                     [--form desktop|phone]

Reads what the page reads (art/aurora.json, the plates, sketches, stage maps, occluder masks and both sprite sheets)
and writes to workspace/home/_dev/static/aurora-life2/preview/:

- sheet-<actor>-dark.png and -light.png: every sprite frame at 4x (the dragons at 1x), on the night's ice and on a
  light grey (no fringe may show on either), with its name and anchor; for the bears, the seal, and the second cast
  (fox, owl, reindeer, whale, smoke, meteor, prints, dragon);
- opening-<form>.png: six moments of the opening (a stand-in for the page's reveal), and opening-<form>-detail.png:
  the sketch and the same moments cropped round the cabin and the fox's ridge at full size;
- life-<form>.png: twelve moments across 60 s of the family's loop, cropped to the lower right 60%;
- strip-<form>.png: twelve moments across three minutes of the whole life at full plate size (each actor started
  where a visit might start it, chosen so the rare moments fall in the strip), and a half-size copy;
- gifs/<cycle>.gif: every cycle at its own speed, 480 px wide, over the plate where it is used (occluders applied);
- moments/<moment>-<form>.gif: each new moment as the page shows it: cropped round it, the plate behind, the
  occluders, trails and morphs applied, at 480 px wide;
- still-<form>.png: what reduced motion shows (the plate and the stillActors), at half size;
- strip-bearWalk.png, strip-cubTrot.png, strip-foxTrot.png, strip-deerWalk.png: each walk frame on its own row, moved
  on as the engine moves it (a planted foot must stay on one grid line from row to row).

The engine here is a small model of the contract, as the page reads it: walk (straight to `to` at `speed`, the
cycle running a frame per `stride` px at the actor's scale, facing the way it goes, the scale moving to the step's
`scale`), path (Catmull-Rom from where it is through `via`), play, wait (holding the last frame), face, hide,
teleport, fade; any step's `alpha` eased over the step; actors and occluders drawn in `depth` order (an occluder
redraws its rect of the plate through the form's mask); trails stamped along walks and faded; morphs added in
(lighter) over their rect, fading in and out over 2 s around their `hold`.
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
DEV = os.path.join(WORKSPACE, 'home', '_dev', 'static', 'aurora-life2')
F32 = np.float32
GROUND = np.array([0x12, 0x11, 0x2a], F32) / 255
CHALK = np.array([0xcf, 0xc8, 0xe8], F32) / 255
LIGHT_DEPTH = 20     # where the twinkling lights go among the depths (between the far things and the middle ground)


def load(path, mode='RGB'):
    return np.asarray(Image.open(path).convert(mode), F32) / 255.0


def save(img, path, scale=1.0):
    im = Image.fromarray((np.clip(img, 0, 1) * 255 + 0.5).astype(np.uint8))
    if scale != 1.0:
        im = im.resize((int(im.width * scale), int(im.height * scale)), Image.LANCZOS)
    im.save(path)


# ---------------------------------------------------------------- sprites
class Sheet:
    """One or more sheets (the contract's `sprites`: an object or a list of {src, frames}); frame names are unique."""

    def __init__(self, art, scene):
        sp = scene['sprites']
        sheets = sp if isinstance(sp, list) else [sp]
        self.imgs, self.frames, self.where = [], {}, {}
        for i, s in enumerate(sheets):
            self.imgs.append(load(os.path.join(art, s['src']), 'RGBA'))
            for n, f in s['frames'].items():
                self.frames[n] = f
                self.where[n] = i
        self.cycles = scene['cycles']

    def frame(self, name):
        x, y, w, h, ax, ay = self.frames[name]
        return self.imgs[self.where[name]][y:y + h, x:x + w], (ax, ay)


def _resize(pm, nw, nh):
    out = np.zeros((nh, nw, pm.shape[2]), F32)
    for c in range(pm.shape[2]):
        out[..., c] = np.asarray(Image.fromarray(pm[..., c].astype(F32), 'F').resize((nw, nh), Image.BILINEAR), F32)
    return out


def blit(dst, rgba, x, y, ax, ay, scale=1.0, flip=False, alpha=1.0, add=False):
    """Draw a sprite with its anchor at (x, y) (bilinear, premultiplied); add: lighter (light added on light)."""
    if flip:
        rgba = rgba[:, ::-1]
        ax = rgba.shape[1] - ax
    if scale != 1.0:
        h, w = rgba.shape[:2]
        nw, nh = max(1, int(round(w * scale))), max(1, int(round(h * scale)))
        pm = np.concatenate([rgba[..., :3] * rgba[..., 3:], rgba[..., 3:]], -1)
        pm = _resize(pm, nw, nh)
        a = np.clip(pm[..., 3:], 0, 1)
        rgba = np.concatenate([pm[..., :3] / np.maximum(a, 1e-6), a], -1)
        ax, ay = ax * nw / w, ay * nh / h
    h, w = rgba.shape[:2]
    x0, y0 = int(round(x - ax)), int(round(y - ay))
    H, W = dst.shape[:2]
    sx0, sy0 = max(0, -x0), max(0, -y0)
    dx0, dy0 = max(0, x0), max(0, y0)
    dx1, dy1 = min(W, x0 + w), min(H, y0 + h)
    if dx1 <= dx0 or dy1 <= dy0:
        return
    src = rgba[sy0:sy0 + dy1 - dy0, sx0:sx0 + dx1 - dx0]
    a = src[..., 3:] * alpha
    if add:
        dst[dy0:dy1, dx0:dx1] = np.clip(dst[dy0:dy1, dx0:dx1] + src[..., :3] * a, 0, 1)
    else:
        dst[dy0:dy1, dx0:dx1] = src[..., :3] * a + dst[dy0:dy1, dx0:dx1] * (1 - a)


def catmull(pts, n=24):
    P = np.asarray(pts, float)
    P = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    out = []
    for i in range(len(P) - 3):
        p0, p1, p2, p3 = P[i], P[i + 1], P[i + 2], P[i + 3]
        for u in np.linspace(0, 1, n, endpoint=False):
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u +
                              (-p0 + 3 * p1 - 3 * p2 + p3) * u ** 3))
    out.append(P[-2])
    Q = np.asarray(out)
    cum = np.r_[0, np.cumsum(np.hypot(*np.diff(Q, axis=0).T))]
    return Q, cum


def ease(t):
    t = min(max(t, 0.0), 1.0)
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- the engine, in small
class Actor:
    def __init__(self, spec, cycles, offset=0.0):
        self.spec = spec
        self.cycles = cycles
        self.offset = offset
        self.timeline = []
        self._build()

    def _build(self):
        x = y = 0.0
        scale = self.spec.get('scale', 1.0)
        facing = 1
        alpha = 1.0
        t = 0.0
        dist = 0.0         # distance walked in the current run of walks of one cycle (for the frame)
        first = next((st['cycle'] for st in self.spec['script'] if st.get('cycle') in self.cycles), None)
        last = (first, None) if first else None
        prev_walk = None
        for st in self.spec['script']:
            d = st['do']
            a1 = st.get('alpha', alpha)
            if d == 'teleport':
                x, y = st['to']
                scale = st.get('scale', scale)
                alpha = a1
            elif d == 'face':
                facing = 1 if st['dir'] == 'right' else -1
                alpha = a1
            elif d in ('walk', 'path'):
                if d == 'walk':
                    Q = np.array([[x, y], st['to']], float)
                    cum = np.r_[0, np.hypot(*(Q[1] - Q[0]))]
                else:
                    Q, cum = catmull([(x, y)] + [tuple(v) for v in st['via']])
                dur = float(cum[-1]) / st['speed']
                if prev_walk != st['cycle']:
                    dist = 0.0
                self.timeline.append(dict(t0=t, t1=t + dur, kind='move', cyc=st['cycle'], Q=Q, cum=cum, s0=scale,
                                          s1=st.get('scale', scale), face=facing, a0=alpha, a1=a1, d0=dist,
                                          speed=st['speed']))
                t += dur
                dist += float(cum[-1])
                x, y = Q[-1]
                if abs(Q[-1][0] - Q[0][0]) > 0.5:
                    facing = 1 if Q[-1][0] > Q[0][0] else -1
                scale, alpha = st.get('scale', scale), a1
                last = (st['cycle'], None)
                prev_walk = st['cycle']
                continue
            elif d == 'play':
                cy = self.cycles[st['cycle']]
                dur = len(cy['frames']) / cy['fps'] * st.get('times', 1)
                self.timeline.append(dict(t0=t, t1=t + dur, kind='play', cyc=st['cycle'], p=(x, y), s=scale,
                                          face=facing, a0=alpha, a1=a1, times=st.get('times', 1)))
                t += dur
                last = (st['cycle'], cy['frames'][-1])
                alpha = a1
            elif d in ('wait', 'fade'):
                dur = 0.5 * (st['seconds'][0] + st['seconds'][1])
                hold = last[1] if last and last[1] else (self.cycles[last[0]]['frames'][0] if last else None)
                self.timeline.append(dict(t0=t, t1=t + dur, kind='hold', frame=hold, p=(x, y), s=scale, face=facing,
                                          a0=alpha, a1=a1))
                t += dur
                alpha = a1
            elif d == 'hide':
                dur = 0.5 * (st['seconds'][0] + st['seconds'][1])
                self.timeline.append(dict(t0=t, t1=t + dur, kind='hide'))
                t += dur
                alpha = a1
            prev_walk = None
        self.period = max(t, 1e-3)

    def at(self, t):
        """(frame, x, y, scale, flip, alpha) at time t, or None while hidden."""
        t = (t + self.offset) % self.period
        for seg in self.timeline:
            if seg['t0'] <= t < seg['t1']:
                if seg['kind'] == 'hide':
                    return None
                u = (t - seg['t0']) / max(seg['t1'] - seg['t0'], 1e-6)
                al = seg['a0'] + (seg['a1'] - seg['a0']) * ease(u)
                if seg['kind'] == 'move':
                    dd = u * seg['cum'][-1]
                    x = float(np.interp(dd, seg['cum'], seg['Q'][:, 0]))
                    y = float(np.interp(dd, seg['cum'], seg['Q'][:, 1]))
                    s = seg['s0'] + (seg['s1'] - seg['s0']) * u
                    x2 = float(np.interp(min(dd + 4, seg['cum'][-1]), seg['cum'], seg['Q'][:, 0]))
                    x1 = float(np.interp(max(dd - 4, 0), seg['cum'], seg['Q'][:, 0]))
                    face = (1 if x2 > x1 else -1) if abs(x2 - x1) > 0.3 else seg['face']
                    cy = self.cycles[seg['cyc']]
                    if cy.get('stride'):
                        k = int((seg['d0'] + dd) / (cy['stride'] * s))
                    else:
                        k = int((t - seg['t0']) * cy['fps'])
                    return cy['frames'][k % len(cy['frames'])], x, y, s, face < 0, al
                x, y = seg['p']
                if seg['kind'] == 'hold':
                    return seg['frame'], x, y, seg['s'], seg['face'] < 0, al
                cy = self.cycles[seg['cyc']]
                n = len(cy['frames'])
                k = min(int((t - seg['t0']) * cy['fps']), n * seg['times'] - 1)
                return cy['frames'][k % n], x, y, seg['s'], seg['face'] < 0, al
        return None

    def path_points(self, t0, t1, every):
        """Where trail stamps fall between t0 and t1 (absolute): (t, x, y, scale, flip) each `every` px walked."""
        out = []
        for base in (np.floor((t0 + self.offset) / self.period) * self.period,
                     np.floor((t1 + self.offset) / self.period) * self.period):
            acc = 0.0
            for seg in self.timeline:
                if seg['kind'] != 'move':
                    continue
                L = seg['cum'][-1]
                d = (every - acc) % every
                while d <= L:
                    tt = seg['t0'] + d / seg['speed'] + base - self.offset
                    if t0 <= tt <= t1:
                        x = float(np.interp(d, seg['cum'], seg['Q'][:, 0]))
                        y = float(np.interp(d, seg['cum'], seg['Q'][:, 1]))
                        s = seg['s0'] + (seg['s1'] - seg['s0']) * d / max(L, 1e-6)
                        out.append((tt, x, y, s, seg['Q'][-1][0] < seg['Q'][0][0]))
                    d += every
                acc = (acc + L) % every
        return sorted(set(out))


def twinkle(lt, t):
    p = 0.5 * (lt['period'][0] + lt['period'][1])
    ph = (lt['x'] * 0.0137 + lt['y'] * 0.0071) % 1.0
    v = 0.5 + 0.5 * np.sin(2 * np.pi * (t / p + ph)) * np.sin(2 * np.pi * (t / (p * 1.7) + ph * 2))
    return lt['min'] + (lt['max'] - lt['min']) * v


def draw_lights(img, lights, t):
    H, W = img.shape[:2]
    for lt in lights:
        a = twinkle(lt, t)
        r = lt['r']
        x0, x1 = int(max(0, lt['x'] - 3 * r)), int(min(W, lt['x'] + 3 * r + 1))
        y0, y1 = int(max(0, lt['y'] - 3 * r)), int(min(H, lt['y'] + 3 * r + 1))
        yy, xx = np.mgrid[y0:y1, x0:x1].astype(F32) + 0.5
        g = np.exp(-((xx - lt['x']) ** 2 + (yy - lt['y']) ** 2) / (2 * (r * 0.6) ** 2)) * a
        col = lt['color'][0] if isinstance(lt['color'], list) else lt['color']
        c = np.array([int(col[i:i + 2], 16) for i in (1, 3, 5)], F32) / 255
        img[y0:y1, x0:x1] = 1 - (1 - img[y0:y1, x0:x1]) * (1 - g[..., None] * c)


def draw_shimmer(img, plate, sh, t):
    for s in sh:
        x, y, w, h = s['rect']
        lam = 160.0
        xs = np.arange(x, x + w, dtype=F32)
        ys = np.arange(y, y + h, dtype=F32)
        band = 0.5 + 0.5 * np.sin(2 * np.pi * (xs[None, :] * 0.8 + ys[:, None] * 0.35 - s['speed'] * t) / lam)
        sway = s['sway'] * np.sin(2 * np.pi * (t / 9.0 + ys / 400.0))
        src_x = np.clip((xs[None, :] - sway[:, None]).astype(int), 0, plate.shape[1] - 1)
        blk = plate[y:y + h][np.arange(h)[:, None], src_x]
        k = s['strength'] * (band - 0.5) * 2
        g = np.clip((blk[..., 1] - np.maximum(blk[..., 0], blk[..., 2])) * 6.0, 0, 1)
        fe = s.get('feather', 0)
        if fe:
            fx = np.clip(np.minimum(np.arange(w), w - 1 - np.arange(w)) / fe, 0, 1)
            fy = np.clip(np.minimum(np.arange(h), h - 1 - np.arange(h)) / fe, 0, 1)
            g = g * np.minimum(fy[:, None], fx[None, :])
        base = plate[y:y + h, x:x + w]
        img[y:y + h, x:x + w] = np.clip(base + (blk * (1 + k[..., None]) - base) * g[..., None], 0, 1)


class Life:
    """One form's life: its actors (each started at an offset into its loop), lights, shimmer, occluders, trails
    and morphs (each morph shown once, at `morph_at` s)."""

    def __init__(self, art, scene, name, offsets=None, morph_at=None):
        self.f = f = scene['forms'][name]
        self.plate = load(os.path.join(art, f['plate']))
        self.sheet = Sheet(art, scene)
        offsets = offsets or {}
        self.actors = [Actor(a, scene['cycles'], offsets.get(a['id'], 0.0)) for a in f['actors']]
        H, W = self.plate.shape[:2]
        self.mask = None
        if f.get('occluders'):
            mk = f['mask']
            m = Image.open(os.path.join(art, mk)).convert('L').resize((W, H), Image.BILINEAR)
            self.mask = np.asarray(m, F32) / 255.0
        self.morph_at = morph_at
        self.stamps = {}
        for tr in f.get('trails', []):
            self.stamps[tr['actor']] = tr

    def layers(self):
        items = [(a.spec.get('depth', 1 if a.spec['layer'] == 'back' else 30), 'actor', a) for a in self.actors]
        items += [(o['depth'], 'occ', o) for o in self.f.get('occluders', [])]
        items += [(LIGHT_DEPTH, 'lights', None)]
        # trails lie on the ice: under everything that stands on it
        items += [(0.5, 'trails', None)]
        return sorted(items, key=lambda it: (it[0], 0 if it[1] == 'occ' else 1))

    def frame(self, t, box=None):
        img = self.plate.copy()
        draw_shimmer(img, self.plate, self.f['shimmer'], t)
        for depth, kind, obj in self.layers():
            if kind == 'lights':
                draw_lights(img, self.f['lights'], t)
            elif kind == 'trails':
                self.draw_trails(img, t)
            elif kind == 'occ':
                x, y, w, h = obj['rect']
                m = self.mask[y:y + h, x:x + w, None]
                img[y:y + h, x:x + w] = self.plate[y:y + h, x:x + w] * m + img[y:y + h, x:x + w] * (1 - m)
            else:
                r = obj.at(t)
                if r is None:
                    continue
                fr, x, y, s, flip, al = r
                if al <= 0.003:
                    continue
                rgba, (ax, ay) = self.sheet.frame(fr)
                if obj.spec.get('reflect'):
                    rf = rgba[::-1].copy()
                    rf[..., 3] *= 0.30
                    rf[..., :3] *= 0.6
                    blit(img, rf, x, y + 1, ax, rf.shape[0] - ay, s, flip, al)
                blit(img, rgba, x, y, ax, ay, s, flip, al)
        if self.morph_at is not None:
            for mo in self.f.get('morphs', []):
                u = t - self.morph_at
                T = 5 + mo['hold']      # as the page: 2.5 s in, 2.5 s out
                k = ease(u / 2.5) * (1 - ease((u - T + 2.5) / 2.5)) if 0 <= u <= T else 0
                if k > 0:
                    x, y, w, h = mo['rect']
                    rgba, _ = self.sheet.frame(mo['sprite'])
                    blit(img, rgba, x, y, 0, 0, w / rgba.shape[1], False, k, add=True)
        return img

    def draw_trails(self, img, t):
        for a in self.actors:
            tr = self.stamps.get(a.spec['id'])
            if not tr:
                continue
            rgba, (ax, ay) = self.sheet.frame(tr['stamp'])
            for i, (ts, x, y, s, flip) in enumerate(a.path_points(t - tr['fade'] - 60, t, tr['every'])):
                if ts < t - tr['fade']:
                    continue
                k = 1 - (t - ts) / tr['fade']
                # as the page: on alternate sides of the way it walks, by 0.4 of the stamp's height
                off = rgba.shape[0] * s * 0.4 * (1 if i % 2 else -1)
                blit(img, rgba, x, y + off, ax, ay, s, flip, max(0.0, k))


# ---------------------------------------------------------------- contact sheets
GROUPS = {'mother': 'm', 'cub': 'c', 'seal': 's', 'fox': 'fx', 'owl': 'ow', 'deer': 'rd', 'whale': 'wh',
          'smoke': 'smoke', 'meteor': 'meteor', 'prints': 'print', 'dragon': 'dragon'}


def sheets(art, scene, out, only=None):
    sh = Sheet(art, scene)
    for actor, pre in GROUPS.items():
        if only and actor not in only:
            continue
        names = [n for n in sorted(sh.frames) if n.startswith(pre) and not (pre == 's' and n.startswith('smoke'))]
        if actor == 'cub':
            names = [n for n in names if not n.startswith('cub')]
        z = 1 if actor == 'dragon' else 4
        for bgname, bg in (('dark', (0.13, 0.15, 0.27)), ('light', (0.84, 0.85, 0.88))):
            tiles = []
            for n in names:
                rgba, (ax, ay) = sh.frame(n)
                h, w = rgba.shape[:2]
                tile = np.zeros((h + 6, w + 6, 3), F32) + np.asarray(bg, F32)
                blit(tile, rgba, ax + 3, ay + 3, ax, ay)
                im = Image.fromarray((tile * 255).astype(np.uint8)).resize(((w + 6) * z, (h + 6) * z), Image.NEAREST)
                d = ImageDraw.Draw(im)
                d.text((6, 4), n, fill=(255, 120, 120) if bgname == 'dark' else (160, 0, 0))
                cx, cy = (ax + 3) * z, (ay + 3) * z
                d.line([(cx - 6, cy), (cx + 6, cy)], fill=(255, 60, 60))
                d.line([(cx, cy - 6), (cx, cy + 6)], fill=(255, 60, 60))
                tiles.append(np.asarray(im, F32) / 255)
            if not tiles:
                continue
            cols = {'mother': 4, 'dragon': 1, 'whale': 4, 'meteor': 4}.get(actor, 6)
            rows = [tiles[i:i + cols] for i in range(0, len(tiles), cols)]
            rh = [max(t_.shape[0] for t_ in r) for r in rows]
            cw = max(sum(t_.shape[1] for t_ in r) for r in rows)
            canvas = np.zeros((sum(rh), cw, 3), F32) + 0.5
            y = 0
            for r, hh in zip(rows, rh):
                x = 0
                for t_ in r:
                    canvas[y:y + t_.shape[0], x:x + t_.shape[1]] = t_
                    x += t_.shape[1]
                y += hh
            save(canvas, os.path.join(out, f'sheet-{actor}-{bgname}.png'))
            save(canvas, os.path.join(out, f'sheet-{actor}-{bgname}-small.png'), 0.25 if z == 4 else 0.5)


# ---------------------------------------------------------------- the opening
def brush_noise(shape, seed=4):
    H, W = shape
    rng = np.random.default_rng(seed)
    n = np.zeros(shape, F32)
    for sig, w in ((6, 0.6), (2.5, 0.3), (14, 0.5)):
        r = rng.random(shape).astype(F32)
        n += w * ndi.gaussian_filter(r, (sig * 0.35, sig * 1.6))
    n = (n - n.min()) / (np.ptp(n) + 1e-6)
    return n


def opening_shots(art, scene, name):
    f = scene['forms'][name]
    plate = load(os.path.join(art, f['plate']))
    H, W = plate.shape[:2]
    sk = np.asarray(Image.open(os.path.join(art, f['sketch'])).convert('L').resize((W, H), Image.BILINEAR), F32) / 255
    st = np.asarray(Image.open(os.path.join(art, f['stages'])).convert('L').resize((W, H), Image.BILINEAR), F32) / 40
    noise = brush_noise((H, W))
    base = GROUND[None, None, :] * (1 - 0.55 * sk[..., None]) + CHALK[None, None, :] * (0.55 * sk[..., None])
    shots = []
    for k, prog in [(0, 0.0), (1, 0.6), (2, 0.6), (3, 0.6), (4, 0.6), (5, 1.0)]:
        clock = (k - 1) + prog * 1.15 if k else -1
        delay = st - 1 + noise * 0.9 - 0.05
        m = np.clip((clock - delay) * 6, 0, 1)
        img = base * (1 - m[..., None]) + plate * m[..., None]
        if k == 5:
            draw_lights(img, f['lights'], 1.0)
        shots.append(img)
    return shots


def opening(art, scene, name, out):
    shots = opening_shots(art, scene, name)
    H, W = shots[0].shape[:2]
    sc = 0.5 if W > H else 0.6
    row = [np.asarray(Image.fromarray((s_ * 255).astype(np.uint8)).resize((int(W * sc * 0.5), int(H * sc * 0.5)),
                                                                         Image.LANCZOS), F32) / 255 for s_ in shots]
    cols = 3 if W > H else 6
    grid = [np.concatenate(row[i:i + cols], 1) for i in range(0, 6, cols)]
    save(np.concatenate(grid, 0), os.path.join(out, f'opening-{name}.png'))
    # the new details at full size: the cabin and the fox's ridge, through the drawing
    boxes = {'desktop': [(1250, 860, 1700, 1060), (1080, 1020, 1620, 1260)],
             'phone': [(180, 1120, 640, 1340), (420, 1180, 1080, 1360)]}[name]
    rows = []
    for (x0, y0, x1, y1) in boxes:
        rows.append(np.concatenate([s_[y0:y1, x0:x1] for s_ in shots], 1))
    w = max(r.shape[1] for r in rows)
    rows = [np.pad(r, ((0, 4), (0, w - r.shape[1]), (0, 0)), constant_values=0.3) for r in rows]
    save(np.concatenate(rows, 0), os.path.join(out, f'opening-{name}-detail.png'))


# ---------------------------------------------------------------- the life
def life(art, scene, name, out, span=60.0, n=12, t0=0.0):
    L = Life(art, scene, name)
    H, W = L.plate.shape[:2]
    x0, y0 = int(W * 0.4), int(H * 0.4)
    shots = []
    for i in range(n):
        t = t0 + span * i / n
        img = L.frame(t)
        im = Image.fromarray((img[y0:, x0:] * 255).astype(np.uint8))
        ImageDraw.Draw(im).text((12, 10), f't = {t:.1f}s', fill=(255, 255, 255))
        shots.append(np.asarray(im, F32) / 255)
    cols = 3 if W > H else 4
    grid = [np.concatenate(shots[i:i + cols], 1) for i in range(0, n, cols)]
    full = np.concatenate(grid, 0)
    save(full, os.path.join(out, f'life-{name}.png'))
    save(full, os.path.join(out, f'life-{name}-half.png'), 0.5)


def event_time(actor, test):
    """The first time (s into its loop) a timeline segment passes `test`."""
    for seg in actor.timeline:
        if test(seg):
            return seg['t0']
    return None


def strip_offsets(art, scene, name, times):
    """Start each actor where a visit might, chosen so the rare moments fall in the strip: the herd crossing, the
    owl landing, the whale's tail, a shooting star, the fox's pounce."""
    f = scene['forms'][name]
    offs = {}
    want = {'meteor': (lambda s: s.get('cyc') == 'meteor', times[2] - 0.17),
            'whale': (lambda s: s.get('cyc') == 'whaleTail', times[4] - 1.4),
            'owl': (lambda s: s.get('cyc') == 'owlLand', times[8] - 1.5),
            'fox': (lambda s: s.get('cyc') == 'foxPounce', times[1] - 0.75)}
    lead = next(a for a in f['actors'] if a['id'] == 'deer0')
    te = event_time(Actor(lead, scene['cycles']), lambda s: s['kind'] == 'move')
    for a in f['actors']:
        act = Actor(a, scene['cycles'])
        if a['id'].startswith('deer'):
            offs[a['id']] = (te + 24.0) - times[5]
        elif a['id'] in want:
            test, target = want[a['id']]
            te = event_time(act, test)
            offs[a['id']] = (te - target) if te is not None else 0.0
    # the family: as it comes; the herd's offsets equal (they keep their line)
    return offs


def strip(art, scene, name, out, span=180.0, n=12):
    times = [span * i / n + 2.0 for i in range(n)]
    offs = strip_offsets(art, scene, name, times)
    L = Life(art, scene, name, offsets=offs, morph_at=times[6] - 4.0)
    H, W = L.plate.shape[:2]
    shots = []
    for t in times:
        im = Image.fromarray((L.frame(t) * 255).astype(np.uint8))
        ImageDraw.Draw(im).text((14, 12), f't = {t:.0f}s', fill=(255, 255, 255))
        shots.append(np.asarray(im, F32) / 255)
    cols = 3 if W > H else 6
    grid = [np.concatenate(shots[i:i + cols], 1) for i in range(0, n, cols)]
    full = np.concatenate(grid, 0)
    save(full, os.path.join(out, f'strip-{name}.png'), 0.5)
    save(full, os.path.join(out, f'strip-{name}-quarter.png'), 0.25)
    for i in (1, 5, 8):
        save(shots[i], os.path.join(out, f'strip-{name}-{i:02d}.png'))


def still(art, scene, name, out):
    f = scene['forms'][name]
    plate = load(os.path.join(art, f['plate']))
    sheet = Sheet(art, scene)
    img = plate.copy()
    for lt in f['lights']:
        lt2 = dict(lt, min=0.5 * (lt['min'] + lt['max']), max=0.5 * (lt['min'] + lt['max']))
        draw_lights(img, [lt2], 0.0)
    for a in sorted(f['stillActors'], key=lambda a: a['y']):
        rgba, (ax, ay) = sheet.frame(a['sprite'])
        blit(img, rgba, a['x'], a['y'], ax, ay, a['scale'], a['flip'])
    save(img, os.path.join(out, f'still-{name}.png'), 0.5)
    H, W = img.shape[:2]
    crop = img[int(H * 0.55):, int(W * 0.42):] if W > H else img[int(H * 0.55):]
    save(crop, os.path.join(out, f'still-{name}-crop.png'))


# ---------------------------------------------------------------- gifs: cycles and moments
def write_gif(frames, path, fps, width=480):
    ims = []
    for fr in frames:
        im = Image.fromarray((np.clip(fr, 0, 1) * 255).astype(np.uint8))
        if im.width != width:
            im = im.resize((width, max(1, int(im.height * width / im.width))), Image.LANCZOS)
        ims.append(im.convert('P', palette=Image.ADAPTIVE, colors=192))
    ims[0].save(path, save_all=True, append_images=ims[1:], duration=int(1000 / fps), loop=0, disposal=1)


# where each cycle is used on the desktop plate (a ground point) and its scale there
CYCLE_PLACE = {'fox': ((1260, 1157), 0.95), 'owl': ((1480, 1090), 1.05), 'deer': ((1700, 1001), 0.55),
               'whale': ((2262, 1076), 1.06), 'smoke': ((1437.6, 922.1), 0.85), 'meteor': ((1520, 70), 1.0),
               'print': ((1700, 1290), 1.0)}


def gifs(art, scene, out):
    os.makedirs(os.path.join(out, 'gifs'), exist_ok=True)
    sheet = Sheet(art, scene)
    f = scene['forms']['desktop']
    plate = load(os.path.join(art, f['plate']))
    for cname, cy in scene['cycles'].items():
        frames = cy['frames']
        f0 = frames[0]
        kind = next((k for k, p in (('fox', 'fx'), ('owl', 'ow'), ('deer', 'rd'), ('whale', 'wh'), ('smoke', 'smoke'),
                                    ('meteor', 'meteor'), ('print', 'print')) if f0.startswith(p)), None)
        if kind is None:
            seal = f0.startswith('s')
            (bx, by), sc = ((1990, 1200), 1.0) if seal else ((1700, 1268), 1.0)
        else:
            (bx, by), sc = CYCLE_PLACE[kind]
        left = max(sheet.frames[f_][4] for f_ in frames) * sc
        right = max(sheet.frames[f_][2] - sheet.frames[f_][4] for f_ in frames) * sc
        up = max(sheet.frames[f_][5] for f_ in frames) * sc
        down = max(sheet.frames[f_][3] - sheet.frames[f_][5] for f_ in frames) * sc
        pad = 16
        pw, ph = int(left + right + 2 * pad), int(up + down + 2 * pad)
        px0, py0 = int(bx - left - pad), int(by - up - pad)
        px0 = max(0, min(px0, plate.shape[1] - pw))
        py0 = max(0, min(py0, plate.shape[0] - ph))
        out_frames = []
        for fr in frames:
            rgba, (ax, ay) = sheet.frame(fr)
            bg = plate[py0:py0 + ph, px0:px0 + pw].copy()
            blit(bg, rgba, bx - px0, by - py0, ax, ay, sc)
            out_frames.append(bg)
        width = 480 if kind not in ('print',) else 240
        write_gif(out_frames, os.path.join(out, 'gifs', f'{cname}.gif'), cy['fps'], width)


MOMENTS = {
    # name: (form, crop box (x0, y0, x1, y1), the actor and the segment to start at, seconds, fps)
    'fox-routine': ('desktop', (1060, 1020, 1580, 1230), ('fox', lambda s: True, 0.0), 42.0, 8),
    'fox-pounce': ('desktop', (1100, 1040, 1520, 1220), ('fox', lambda s: s.get('cyc') == 'foxListen', -0.5), 7.0, 12),
    'owl-pass': ('desktop', (1380, 180, 2400, 640), ('owl', lambda s: s.get('kind') == 'move', -0.3), 9.0, 10),
    'owl-landing': ('desktop', (1300, 760, 1800, 1150), ('owl', lambda s: s.get('cyc') == 'owlLand', -6.0), 30.0, 8),
    'herd-ridge': ('desktop', (1720, 930, 2400, 1040), ('deer0', lambda s: s['kind'] == 'move', 0.0), 34.0, 6),
    'herd-cabin': ('desktop', (1200, 880, 1800, 1030), ('deer0', lambda s: s['kind'] == 'move', 30.0), 30.0, 6),
    'whale': ('desktop', (2020, 900, 2400, 1180), ('whale', lambda s: s.get('cyc') == 'whaleTail', -0.6), 5.0, 10),
    'meteor': ('desktop', (1440, 20, 2000, 260), ('meteor', lambda s: s.get('cyc') == 'meteor', -0.2), 1.0, 24),
    'smoke': ('desktop', (1330, 760, 1560, 1010), ('smoke', lambda s: True, 0.0), 4.0, 8),
    'prints': ('desktop', (1380, 1130, 2400, 1420), ('mother', lambda s: s.get('kind') == 'move', 0.0), 40.0, 4),
    'dragon': ('desktop', (1300, 0, 2400, 560), (None, None, 0.0), 13.0, 5),
    'fox-ridge': ('phone', (480, 1180, 1080, 1340), ('fox', lambda s: s.get('cyc') == 'foxListen', -3.0), 12.0, 8),
    'herd-ridge-phone': ('phone', (180, 1150, 1080, 1320), ('deer0', lambda s: s['kind'] == 'move', 4.0), 40.0, 5),
    'owl-landing-phone': ('phone', (560, 1040, 1080, 1320), ('owl', lambda s: s.get('cyc') == 'owlLand', -7.0), 24.0,
                          8),
    'whale-phone': ('phone', (720, 1180, 1080, 1460), ('whale', lambda s: s.get('cyc') == 'whaleTail', -0.6), 5.0, 10),
    'dragon-phone': ('phone', (240, 1000, 1080, 1220), (None, None, 0.0), 13.0, 5),
}


def moments(art, scene, out, only=None):
    os.makedirs(os.path.join(out, 'moments'), exist_ok=True)
    for key, (name, box, (aid, test, lead), secs, fps) in MOMENTS.items():
        if only and key not in only:
            continue
        f = scene['forms'][name]
        offs = {}
        t0 = 0.0
        if aid is not None:
            spec = next(a for a in f['actors'] if a['id'] == aid)
            act = Actor(spec, scene['cycles'])
            te = event_time(act, test) or 0.0
            # everything synced with it starts as it does (the herd, the family, the fox and the owl)
            for a in f['actors']:
                if a.get('sync') and a.get('sync') == spec.get('sync'):
                    offs[a['id']] = te + lead
                elif a['id'] == aid:
                    offs[a['id']] = te + lead
                else:
                    offs[a['id']] = 0.0
        L = Life(art, scene, name, offsets=offs, morph_at=0.5 if aid is None else None)
        x0, y0, x1, y1 = box
        frames = [L.frame(t0 + i / fps)[y0:y1, x0:x1] for i in range(int(secs * fps))]
        write_gif(frames, os.path.join(out, 'moments', f'{key}.gif'), fps)
        # and a contact strip of the moment, for a quick look
        k = max(1, len(frames) // 8)
        pick = frames[::k][:8]
        save(np.concatenate([np.concatenate(pick[:4], 1), np.concatenate(pick[4:8] + [pick[-1]] * (8 - len(pick)),
                                                                          1)], 0) if len(pick) > 4 else
             np.concatenate(pick, 1), os.path.join(out, 'moments', f'{key}.png'))


def strips(art, scene, out):
    """Foot-slide check: each frame of a walk drawn on its own row, moved on by the distance the engine walks the actor
    between frames (`stride`, per frame); a planted foot must stay on the same vertical grid line from row to row."""
    sheet = Sheet(art, scene)
    for cname in ('bearWalk', 'cubTrot', 'foxTrot', 'deerWalk'):
        cy = scene['cycles'][cname]
        n = len(cy['frames'])
        z = {'bearWalk': 1.0, 'cubTrot': 2.0, 'foxTrot': 2.5, 'deerWalk': 3.0}[cname]
        rows = []
        for i, fr in enumerate(cy['frames']):
            rgba, (ax, ay) = sheet.frame(fr)
            W = int(rgba.shape[1] + cy['stride'] * n + 60)
            H = int(rgba.shape[0] + 8)
            bg = np.zeros((H, W, 3), F32) + 0.86
            bg[:, ::10] = 0.70
            blit(bg, rgba, 30 + ax + cy['stride'] * i, ay + 4, ax, ay)
            rows.append(bg)
        Wm = max(r.shape[1] for r in rows)
        img = np.concatenate([np.pad(r, ((0, 0), (0, Wm - r.shape[1]), (0, 0)), constant_values=0.86) for r in rows], 0)
        save(img, os.path.join(out, f'strip-{cname}.png'), z)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', choices=['sheets', 'opening', 'life', 'strip', 'gifs', 'moments', 'still', 'strips'])
    ap.add_argument('--form', choices=['desktop', 'phone'])
    ap.add_argument('--art', default=os.path.join(STATIC, 'art'))
    ap.add_argument('--t0', type=float, default=0.0)
    ap.add_argument('--span', type=float, default=60.0)
    ap.add_argument('--which', default=None, help='comma-separated moments or sheet groups')
    a = ap.parse_args()
    out = os.path.join(DEV, 'preview')
    os.makedirs(out, exist_ok=True)
    scene = json.load(open(os.path.join(a.art, 'aurora.json')))
    forms = [a.form] if a.form else ['desktop', 'phone']
    which = a.which.split(',') if a.which else None
    if a.only in (None, 'sheets'):
        sheets(a.art, scene, out, which)
    if a.only in (None, 'opening'):
        for fm in forms:
            opening(a.art, scene, fm, out)
    if a.only in (None, 'life'):
        for fm in forms:
            life(a.art, scene, fm, out, span=a.span, t0=a.t0)
    if a.only in (None, 'strip'):
        for fm in forms:
            strip(a.art, scene, fm, out)
    if a.only in (None, 'gifs'):
        gifs(a.art, scene, out)
    if a.only in (None, 'moments'):
        moments(a.art, scene, out, which)
    if a.only in (None, 'still'):
        for fm in forms:
            still(a.art, scene, fm, out)
    if a.only in (None, 'strips'):
        strips(a.art, scene, out)
    print('previews in', out)


if __name__ == '__main__':
    main()
