"""Previews of the aurora painting's opening and life, for judging them without a browser.

    python3 workspace/static/tools/aurora/preview.py [--only sheets|opening|life|gifs] [--form desktop|phone]

Reads what the page reads (art/aurora.json, the plates, sketches, stage maps and the sprite sheet) and writes to
workspace/home/_dev/static/aurora-life/preview/:

- sheet-<actor>-dark.png and -light.png: every sprite frame at 4x, on the night's ice and on a light grey (no fringe
  may show on either), with its name and anchor;
- opening-<form>.png: six moments of the opening: the chalk sketch on the indigo ground, then each stage being
  brushed in (a Python stand-in for the page's reveal: each stage's area fills with overlapping strokes), the last
  one finished with its lights;
- life-<form>.png: twelve moments across 60 seconds of the loop, at full size, cropped to the lower right 60% (and a
  half-size copy, life-<form>-half.png);
- gifs/<cycle>.gif: every cycle at its own speed, 480 px wide, over the ice it is used on;
- still-<form>.png: what reduced motion shows (the plate and the stillActors), at half size;
- strip-bearWalk.png and strip-cubTrot.png: each walk frame on its own row, moved on as the engine moves it (a planted
  foot must stay on one grid line from row to row).

The engine here is a small model of the contract: walk (straight to `to` at `speed`, the cycle running, facing the
way it goes, the scale moving to the step's `scale`), play, wait (holding the last frame), face, hide, teleport.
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
DEV = os.path.join(WORKSPACE, 'home', '_dev', 'static', 'aurora-life')
F32 = np.float32
GROUND = np.array([0x12, 0x11, 0x2a], F32) / 255
CHALK = np.array([0xcf, 0xc8, 0xe8], F32) / 255


def load(path, mode='RGB'):
    return np.asarray(Image.open(path).convert(mode), F32) / 255.0


def save(img, path, scale=1.0):
    im = Image.fromarray((np.clip(img, 0, 1) * 255 + 0.5).astype(np.uint8))
    if scale != 1.0:
        im = im.resize((int(im.width * scale), int(im.height * scale)), Image.LANCZOS)
    im.save(path)


# ---------------------------------------------------------------- sprites
class Sheet:
    def __init__(self, art, scene):
        self.img = load(os.path.join(art, scene['sprites']['src']), 'RGBA')
        self.frames = scene['sprites']['frames']
        self.cycles = scene['cycles']

    def frame(self, name):
        x, y, w, h, ax, ay = self.frames[name]
        return self.img[y:y + h, x:x + w], (ax, ay)


def blit(dst, rgba, x, y, ax, ay, scale=1.0, flip=False, alpha=1.0):
    """Draw a sprite with its anchor at (x, y) (bilinear, premultiplied)."""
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
    dst[dy0:dy1, dx0:dx1] = src[..., :3] * a + dst[dy0:dy1, dx0:dx1] * (1 - a)


def _resize(pm, nw, nh):
    out = np.zeros((nh, nw, 4), F32)
    for c in range(4):
        out[..., c] = np.asarray(Image.fromarray(pm[..., c].astype(F32), 'F').resize((nw, nh), Image.BILINEAR), F32)
    return out


# ---------------------------------------------------------------- the engine, in small
class Actor:
    def __init__(self, spec, cycles):
        self.spec = spec
        self.cycles = cycles
        self.timeline = []
        self._build()

    def _build(self):
        x = y = 0.0
        scale = self.spec.get('scale', 1.0)
        facing = 1
        visible = True
        t = 0.0
        # as the engine: before any cycle has run, a wait holds the first frame of the script's first cycle
        first = next((st['cycle'] for st in self.spec['script'] if st.get('cycle') in self.cycles), None)
        last = (first, None) if first else None
        for st in self.spec['script']:
            d = st['do']
            if d == 'teleport':
                x, y = st['to']
                scale = st.get('scale', scale)
                visible = True
            elif d == 'face':
                facing = 1 if st['dir'] == 'right' else -1
            elif d == 'walk':
                tx, ty = st['to']
                dist = float(np.hypot(tx - x, ty - y))
                dur = dist / st['speed']
                f = facing if abs(tx - x) < 0.5 else (1 if tx > x else -1)
                self.timeline.append(dict(t0=t, t1=t + dur, kind='walk', cyc=st['cycle'], p0=(x, y), p1=(tx, ty),
                                          s0=scale, s1=st.get('scale', scale), face=f))
                t += dur
                x, y, scale, facing = tx, ty, st.get('scale', scale), f
                last = (st['cycle'], None)
                visible = True
            elif d == 'play':
                cy = self.cycles[st['cycle']]
                dur = len(cy['frames']) / cy['fps'] * st.get('times', 1)
                self.timeline.append(dict(t0=t, t1=t + dur, kind='play', cyc=st['cycle'], p0=(x, y), p1=(x, y),
                                          s0=scale, s1=scale, face=facing))
                t += dur
                last = (st['cycle'], cy['frames'][-1])
                visible = True
            elif d == 'wait':
                dur = 0.5 * (st['seconds'][0] + st['seconds'][1])
                hold = last[1] if last and last[1] else (self.cycles[last[0]]['frames'][0] if last else None)
                self.timeline.append(dict(t0=t, t1=t + dur, kind='hold', frame=hold, p0=(x, y), p1=(x, y), s0=scale,
                                          s1=scale, face=facing))
                t += dur
            elif d == 'hide':
                dur = 0.5 * (st['seconds'][0] + st['seconds'][1])
                self.timeline.append(dict(t0=t, t1=t + dur, kind='hide'))
                t += dur
        self.period = t

    def at(self, t):
        """(frame name, x, y, scale, flip) at time t, or None while hidden."""
        t = t % self.period
        for seg in self.timeline:
            if seg['t0'] <= t < seg['t1']:
                if seg['kind'] == 'hide':
                    return None
                u = (t - seg['t0']) / max(seg['t1'] - seg['t0'], 1e-6)
                x = seg['p0'][0] + (seg['p1'][0] - seg['p0'][0]) * u
                y = seg['p0'][1] + (seg['p1'][1] - seg['p0'][1]) * u
                s = seg['s0'] + (seg['s1'] - seg['s0']) * u
                if seg['kind'] == 'hold':
                    fr = seg['frame']
                else:
                    cy = self.cycles[seg['cyc']]
                    k = int((t - seg['t0']) * cy['fps'])
                    fr = cy['frames'][k % len(cy['frames'])]
                return fr, x, y, s, seg['face'] < 0
        return None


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
        c = np.array([int(lt['color'][i:i + 2], 16) for i in (1, 3, 5)], F32) / 255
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
        # only the aurora's light shimmers: weight by how much greener than the sky the pixel is, and feather the edges
        g = np.clip((blk[..., 1] - np.maximum(blk[..., 0], blk[..., 2])) * 6.0, 0, 1)
        fe = s.get('feather', 0)
        if fe:
            fx = np.clip(np.minimum(np.arange(w), w - 1 - np.arange(w)) / fe, 0, 1)
            fy = np.clip(np.minimum(np.arange(h), h - 1 - np.arange(h)) / fe, 0, 1)
            g = g * np.minimum(fy[:, None], fx[None, :])
        base = plate[y:y + h, x:x + w]
        img[y:y + h, x:x + w] = np.clip(base + (blk * (1 + k[..., None]) - base) * g[..., None], 0, 1)


def compose(plate, sheet, form, actors, t, lights=True, shimmer=True):
    img = plate.copy()
    if shimmer:
        draw_shimmer(img, plate, form['shimmer'], t)
    if lights:
        draw_lights(img, form['lights'], t)
    drawn = []
    for a in actors:
        r = a.at(t)
        if r is None:
            continue
        fr, x, y, s, flip = r
        drawn.append((0 if a.spec['layer'] == 'back' else 1, y, fr, x, s, flip, a.spec.get('reflect')))
    for layer, y, fr, x, s, flip, refl in sorted(drawn):
        rgba, (ax, ay) = sheet.frame(fr)
        if refl:
            # a dim, broken reflection under it
            rf = rgba[::-1].copy()
            rf[..., 3] *= 0.30
            rf[..., :3] *= 0.6
            blit(img, rf, x, y, ax, rf.shape[0] - ay, s, flip)
        blit(img, rgba, x, y, ax, ay, s, flip)
    return img


# ---------------------------------------------------------------- the previews
def sheets(art, scene, out):
    sh = Sheet(art, scene)
    groups = {'mother': 'm', 'cub': 'c', 'seal': 's'}
    for actor, pre in groups.items():
        names = [n for n in sorted(sh.frames) if n.startswith(pre)]
        for bgname, bg in (('dark', (0.13, 0.15, 0.27)), ('light', (0.84, 0.85, 0.88))):
            tiles = []
            for n in names:
                rgba, (ax, ay) = sh.frame(n)
                h, w = rgba.shape[:2]
                tile = np.zeros((h + 6, w + 6, 3), F32) + np.asarray(bg, F32)
                blit(tile, rgba, ax + 3, ay + 3, ax, ay)
                im = Image.fromarray((tile * 255).astype(np.uint8)).resize(((w + 6) * 4, (h + 6) * 4), Image.NEAREST)
                d = ImageDraw.Draw(im)
                d.text((6, 4), n, fill=(255, 120, 120) if bgname == 'dark' else (160, 0, 0))
                cx, cy = (ax + 3) * 4, (ay + 3) * 4
                d.line([(cx - 6, cy), (cx + 6, cy)], fill=(255, 60, 60))
                d.line([(cx, cy - 6), (cx, cy + 6)], fill=(255, 60, 60))
                tiles.append(np.asarray(im, F32) / 255)
            cols = 4 if actor == 'mother' else 6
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
            save(canvas, os.path.join(out, f'sheet-{actor}-{bgname}-small.png'), 0.25)


def brush_noise(shape, seed=4):
    """A field of overlapping brush strokes (streaks along the strokes' directions) for the stand-in reveal."""
    H, W = shape
    rng = np.random.default_rng(seed)
    n = np.zeros(shape, F32)
    for sig, w in ((6, 0.6), (2.5, 0.3), (14, 0.5)):
        r = rng.random(shape).astype(F32)
        n += w * ndi.gaussian_filter(r, (sig * 0.35, sig * 1.6))
    n = (n - n.min()) / (np.ptp(n) + 1e-6)
    return n


def opening(art, scene, name, out):
    f = scene['forms'][name]
    plate = load(os.path.join(art, f['plate']))
    H, W = plate.shape[:2]
    sk = np.asarray(Image.open(os.path.join(art, f['sketch'])).convert('L').resize((W, H), Image.BILINEAR), F32) / 255
    st = np.asarray(Image.open(os.path.join(art, f['stages'])).convert('L').resize((W, H), Image.BILINEAR), F32) / 40
    noise = brush_noise((H, W))
    base = GROUND[None, None, :] * (1 - 0.55 * sk[..., None]) + CHALK[None, None, :] * (0.55 * sk[..., None])
    shots = []
    for k, prog in [(0, 0.0), (1, 0.6), (2, 0.6), (3, 0.6), (4, 0.6), (5, 1.0)]:
        # a pixel of stage s is painted once the clock passes its stage start plus its stroke's delay
        clock = (k - 1) + prog * 1.15 if k else -1
        delay = st - 1 + noise * 0.9 - 0.05
        m = np.clip((clock - delay) * 6, 0, 1)
        img = base * (1 - m[..., None]) + plate * m[..., None]
        if k == 5:
            draw_lights(img, f['lights'], 1.0)
        shots.append(img)
    sc = 0.5 if W > H else 0.6
    row = [np.asarray(Image.fromarray((s_ * 255).astype(np.uint8)).resize((int(W * sc * 0.5), int(H * sc * 0.5)),
                                                                         Image.LANCZOS), F32) / 255 for s_ in shots]
    cols = 3 if W > H else 6
    grid = [np.concatenate(row[i:i + cols], 1) for i in range(0, 6, cols)]
    save(np.concatenate(grid, 0), os.path.join(out, f'opening-{name}.png'))


def life(art, scene, name, out, span=60.0, n=12, t0=0.0):
    f = scene['forms'][name]
    plate = load(os.path.join(art, f['plate']))
    H, W = plate.shape[:2]
    sheet = Sheet(art, scene)
    actors = [Actor(a, scene['cycles']) for a in f['actors']]
    x0, y0 = int(W * 0.4), int(H * 0.4)
    shots = []
    for i in range(n):
        t = t0 + span * i / n
        img = compose(plate, sheet, f, actors, t)
        crop = img[y0:, x0:]
        im = Image.fromarray((crop * 255).astype(np.uint8))
        d = ImageDraw.Draw(im)
        d.text((12, 10), f't = {t:.1f}s', fill=(255, 255, 255))
        shots.append(np.asarray(im, F32) / 255)
    cols = 3 if W > H else 4
    grid = [np.concatenate(shots[i:i + cols], 1) for i in range(0, n, cols)]
    full = np.concatenate(grid, 0)
    save(full, os.path.join(out, f'life-{name}.png'))
    save(full, os.path.join(out, f'life-{name}-half.png'), 0.5 if W > H else 0.5)
    return actors


def still(art, scene, name, out):
    """What reduced motion shows: the plate with the stillActors drawn once (and the lights at rest)."""
    f = scene['forms'][name]
    plate = load(os.path.join(art, f['plate']))
    sheet = Sheet(art, scene)
    img = plate.copy()
    for a in sorted(f['stillActors'], key=lambda a: a['y']):
        rgba, (ax, ay) = sheet.frame(a['sprite'])
        blit(img, rgba, a['x'], a['y'], ax, ay, a['scale'], a['flip'])
    save(img, os.path.join(out, f'still-{name}.png'), 0.5)


def gifs(art, scene, out):
    os.makedirs(os.path.join(out, 'gifs'), exist_ok=True)
    sheet = Sheet(art, scene)
    f = scene['forms']['desktop']
    plate = load(os.path.join(art, f['plate']))
    for cname, cy in scene['cycles'].items():
        frames = cy['frames']
        seal = frames[0].startswith('s')
        # a patch of the plate where it is used: the lead for the seal, the near ice for the bears
        bx, by = (1990, 1200) if seal else (1700, 1268)
        left = max(sheet.frames[f_][4] for f_ in frames)
        right = max(sheet.frames[f_][2] - sheet.frames[f_][4] for f_ in frames)
        up = max(sheet.frames[f_][5] for f_ in frames)
        down = max(sheet.frames[f_][3] - sheet.frames[f_][5] for f_ in frames)
        pw, ph = int(left + right + 40), int(up + down + 40)
        zoom = 480.0 / pw
        out_frames = []
        for fr in frames:
            rgba, (ax, ay) = sheet.frame(fr)
            px0, py0 = int(bx - left - 20), int(by - up - 20)
            bg = plate[py0:py0 + ph, px0:px0 + pw].copy()
            blit(bg, rgba, left + 20, up + 20, ax, ay)
            im = Image.fromarray((bg * 255).astype(np.uint8)).resize((480, int(ph * zoom)), Image.LANCZOS)
            out_frames.append(im.convert('P', palette=Image.ADAPTIVE, colors=160))
        out_frames[0].save(os.path.join(out, 'gifs', f'{cname}.gif'), save_all=True, append_images=out_frames[1:],
                           duration=int(1000 / cy['fps']), loop=0, disposal=1)


def strips(art, scene, out):
    """Foot-slide check: each frame of a walk drawn on its own row, moved on by the distance the engine walks the actor
    between frames (`stride`, per frame); a planted foot must stay on the same vertical grid line from row to row."""
    sheet = Sheet(art, scene)
    for cname in ('bearWalk', 'cubTrot'):
        cy = scene['cycles'][cname]
        n = len(cy['frames'])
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
        save(img, os.path.join(out, f'strip-{cname}.png'), 2.0 if cname == 'cubTrot' else 1.0)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', choices=['sheets', 'opening', 'life', 'gifs', 'strips', 'still'])
    ap.add_argument('--form', choices=['desktop', 'phone'])
    ap.add_argument('--art', default=os.path.join(STATIC, 'art'))
    ap.add_argument('--t0', type=float, default=0.0)
    ap.add_argument('--span', type=float, default=60.0)
    a = ap.parse_args()
    out = os.path.join(DEV, 'preview')
    os.makedirs(out, exist_ok=True)
    scene = json.load(open(os.path.join(a.art, 'aurora.json')))
    forms = [a.form] if a.form else ['desktop', 'phone']
    if a.only in (None, 'sheets'):
        sheets(a.art, scene, out)
    if a.only in (None, 'opening'):
        for fm in forms:
            opening(a.art, scene, fm, out)
    if a.only in (None, 'life'):
        for fm in forms:
            life(a.art, scene, fm, out, span=a.span, t0=a.t0)
    if a.only in (None, 'gifs'):
        gifs(a.art, scene, out)
    if a.only in (None, 'still'):
        for fm in forms:
            still(a.art, scene, fm, out)
    if a.only in (None, 'strips'):
        strips(a.art, scene, out)
    print('previews in', out)


if __name__ == '__main__':
    main()
