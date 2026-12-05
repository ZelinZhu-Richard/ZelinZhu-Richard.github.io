"""Paint the Shanghai picture for /static/ and write everything the page's moving layer needs.

    python3 workspace/static/tools/shanghai/make.py [--only desktop|phone] [--dev DIR] [--art DIR] [--no-life]

For each form (desktop 2400 x 1500, phone 1080 x 1920) it writes, under workspace/static/art/:

  shanghai-<form>.webp          the finished painting without what moves (no boat): the plate the page animates
                                over, and the picture it shows without JavaScript (opaque WebP, the highest quality up
                                to 92 within 420 KB / 260 KB)
  shanghai-<form>-stages.webp   the stage map at quarter size (lossless grey: 40 sky, 80 far, 120 river and banks,
                                160 the Bund and the towers, 200 the lights)
  shanghai-<form>-sketch.webp   the chalk sketch at half size (grey: white = chalk)

and then runs life.py, which writes shanghai-sprites.webp and shanghai.json (both forms).

The plate is painted twice over: once as the picture was (with the boat), recording every stroke's place and order,
then again from the study without the boat, replaying that record (paint.py), so the two differ only around the
boat and the few windows the page now switches. The script prints where they differ.

The colour study, the two paintings before encoding, the decoded plate and a difference image go to --dev (default
workspace/home/_dev/static/shanghai, git-ignored). Deterministic: every random choice is seeded.
"""
import argparse
import io
import os
import sys
import time

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import numpy as np  # noqa: E402
from PIL import Image  # noqa: E402
from scipy import ndimage as ndi  # noqa: E402

import scene  # noqa: E402
import sketch  # noqa: E402
import life  # noqa: E402
from paint import Painter  # noqa: E402

STATIC = os.path.dirname(os.path.dirname(HERE))
WORKSPACE = os.path.dirname(STATIC)
BUDGET = {'desktop': 420_000, 'phone': 260_000}
SKETCH_BUDGET = 60_000
STAGES_BUDGET = 40_000

S = scene
STYLES = {
    S.SKY: dict(len=(4.0, 8.0), ajit=0.10, jit=0.030, alpha=0.88, dry=0.35, edge=0.045, bvar=0.10, bk=0.30),
    S.WATER: dict(len=(4.0, 9.0), ajit=0.03, jit=0.050, alpha=0.92, dry=0.40, edge=0.060, bvar=0.12, bk=0.35),
    S.FAR: dict(len=(1.5, 3.0), ajit=0.10, jit=0.045, alpha=0.95, dry=0.20, edge=0.050, bvar=0.08, bk=0.30),
    S.PUDONG: dict(len=(1.5, 3.0), ajit=0.10, jit=0.050, alpha=0.95, dry=0.20, edge=0.050, bvar=0.08, bk=0.30),
    S.TOWER: dict(len=(1.5, 3.5), ajit=0.06, jit=0.060, alpha=0.95, dry=0.12, edge=0.050, bvar=0.16, bk=0.28),
    S.BUND: dict(len=(1.0, 2.6), ajit=0.09, jit=0.065, alpha=0.95, dry=0.08, edge=0.055, bvar=0.16, bk=0.26),
    S.GROUND: dict(len=(3.0, 6.0), ajit=0.06, jit=0.050, alpha=0.93, dry=0.30, edge=0.060, bvar=0.10, bk=0.30),
    S.PUXI: dict(len=(1.5, 3.5), ajit=0.12, jit=0.055, alpha=0.95, dry=0.25, edge=0.055, bvar=0.08, bk=0.30),
    S.BOAT: dict(len=(1.2, 2.5), ajit=0.05, jit=0.040, alpha=0.97, dry=0.10, edge=0.050, bvar=0.06, bk=0.20),
}
SUBJECT = [S.TOWER, S.BUND, S.BOAT, S.GROUND, S.PUDONG, S.FAR, S.PUXI]
FINE = [S.TOWER, S.BUND, S.BOAT]
# the order the page paints the picture in: 1 the sky, 2 the far city and haze, 3 the river and its banks,
# 4 the Bund and the towers, 5 the lights (the map stores 40 x the stage)
STAGE = {S.SKY: 1, S.FAR: 2, S.PUXI: 2, S.PUDONG: 2, S.WATER: 3, S.GROUND: 3, S.BOAT: 3, S.TOWER: 4, S.BUND: 4}


def layers(scale):
    k = scale
    # strokes on these regions stay inside them (soft coverage) from this brush radius up: 0 = at every size,
    # or thin towers halo and the Bund's rooflines fray; the city's boxes only for the smaller brushes
    m = dict(mask_labels={S.TOWER: 0.0, S.BUND: 0.0, S.BOAT: 0.0, S.PUDONG: 0.0, S.FAR: 0.0, S.PUXI: 0.0})
    return [
        dict(R=36 * k, first=True, spacing=0.85, alpha=0.96, label_clip=True, height=0.8, **m),
        dict(R=20 * k, thr=0.022, pdet=0.10, label_clip=True, **m),
        dict(R=11 * k, thr=0.028, pdet=0.35, **m),
        dict(R=6 * k, thr=0.032, pdet=0.75, only=SUBJECT + [S.WATER], **m),
        dict(R=3.6 * k, thr=0.036, pdet=0.85, only=SUBJECT + [S.WATER], snap=0.12, snap_labels=FINE, **m),
        # the last, smallest touches: loose, with more colour in them, never ruled (the wobble follows)
        dict(R=2.2 * k, thr=0.040, pdet=0.35, only=FINE, len_scale=0.9, blur=0.35, snap=0.10, snap_labels=FINE,
             jit_scale=0.8, **m),
        # the Bund's pilasters, cornices and windows, and the towers' edges: small touches that keep their rhythm
        dict(R=1.5 * k, thr=0.050, pdet=0.15, only=[S.BUND, S.TOWER], len_scale=0.8, blur=0.25, snap=0.07,
             snap_labels=FINE, jit_scale=0.6, **m),
    ]


def luma(rgb8):
    a = rgb8.astype(np.float32)
    return a[..., 0] * 0.2126 + a[..., 1] * 0.7152 + a[..., 2] * 0.0722


def contrast(l8, text=(0xEC, 0xEA, 0xF4)):
    """WCAG contrast of off-white text on a grey of sRGB luma l8 (an estimate: luma stands in for the colour)."""
    def lin(c):
        c = np.asarray(c, np.float64) / 255
        return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    lt = float(np.dot(lin(text), [0.2126, 0.7152, 0.0722]))
    lb = float(lin(l8))
    return (lt + 0.05) / (lb + 0.05)


def encode(img, budget, lo=30, hi=92, **kw):
    best = None
    while lo <= hi:
        q = (lo + hi) // 2
        buf = io.BytesIO()
        img.save(buf, 'WEBP', quality=q, method=6, **kw)
        n = buf.tell()
        if n <= budget:
            best = (q, buf.getvalue())
            lo = q + 1
        else:
            hi = q - 1
    if best is None:
        raise SystemExit('cannot fit the budget')
    return best


def paint(sc, name, record=None, dab_label=None, skip=None, extra=None, fill=None, dabs=None):
    """Paint one study. With record (another Painter's), replay its strokes; dabs are the lights to paint (the
    study's own unless given: the plate takes the first painting's list, so each light keeps its exact touch); skip
    leaves lights out; extra are lights to add at the end; fill is where an actor was taken out of the water (fresh
    ripples go there)."""
    L = sc['layout']
    W, H = L['W'], L['H']
    p = Painter(sc['rgb'], sc['label'], sc['detail'], sc['angle'], sc['angle_w'], STYLES, seed=L['seed'] + 100,
                cov=sc['cov'], replay=record, dab_label=dab_label)
    k = 1.0 if name == 'desktop' else 0.85
    for spec in layers(k):
        spec = dict(spec)
        R = spec.pop('R')
        p.layer(R, **spec)
    p.ripples(int(W * H / 600), S.WATER, L['yh'], L['seed'] + 300)
    if fill is not None:
        p.ripples_in(fill, S.WATER, L['yh'], L['seed'] + 310)
    # a hand's wobble on every edge (the sky and the water have none to keep)
    # (less on the towers, whose long straight shafts would otherwise snake)
    keep = 0.65 * np.clip(ndi.gaussian_filter(sc['cov'][S.TOWER], 3.0) * 3, 0, 1)
    p.wobble(amp=0.7 if name == 'desktop' else 0.6, size=6.0, seed=L['seed'] + 400, keep=keep)
    p.dabs(sc['dabs'] if dabs is None else dabs, skip=skip)
    if extra:
        p.dabs(extra, label_ok=False)
    tx, ty = L['text']
    calm = np.zeros((H, W), np.float32)
    calm[:int(ty * H), :int(tx * W)] = 1.0
    return p, p.finish(seed=L['seed'] + 200, calm=calm)


def stage_map(sc, plate8, dabs, skip, L):
    """Quarter-size map of when each part is painted (40 x stage). Later stages claim the edge pixels (a painter
    paints round what comes later), the edges are softened a little, and the lights that sit on dark paint (stars,
    the towers' windows, lamps, the reflections) are stage 5, in small blocks."""
    W, H = L['W'], L['H']
    lab = sc['label']
    V = np.zeros((H, W), np.float32)
    for k, st in STAGE.items():
        V[lab == k] = 40 * st
    q = V.reshape(H // 4, 4, W // 4, 4).max(axis=(1, 3))
    q = ndi.gaussian_filter(q, 0.7)
    bg = ndi.gaussian_filter(luma(plate8), 4.0)
    lights = np.zeros((H // 4, W // 4), bool)
    n = 0
    for d in dabs:
        if skip(d):
            continue
        x, y = int(d['x']), int(d['y'])
        if not (0 <= x < W and 0 <= y < H):
            continue
        if lab[y, x] == S.BUND or d.get('role') in ('pearl_ball', 'pearl_shaft', 'clock', 'lantern', 'swfc_hole'):
            continue
        if d.get('only') is not None and lab[y, x] != d['only']:
            continue
        # only where the paint under the light is dark enough that the bare ground showing there until the last
        # stage is not seen as a hole (the lit towers' windows come with the towers)
        if bg[y, x] > (40 if lab[y, x] == S.TOWER else 60):
            continue
        r = min(4.0, max(d['len'], d['wd']) / 2 + 1.0)
        ca, sa = np.cos(d['ang']), np.sin(d['ang'])
        for t in np.linspace(-r, r, 5):
            xi, yi = int((x + ca * t) / 4), int((y + sa * t) / 4)
            if 0 <= xi < W // 4 and 0 <= yi < H // 4:
                lights[yi, xi] = True
        n += 1
    lights = ndi.binary_dilation(lights, np.ones((2, 2), bool))
    # the moon is a light: it comes up last, with the stars
    mo = sc['anchors'].get('moon')
    if mo:
        yy, xx = np.mgrid[0:H // 4, 0:W // 4]
        lights |= np.hypot(xx * 4 + 2 - mo['x'], yy * 4 + 2 - mo['y']) < mo['r'] + 3
    q = np.where(lights, 200.0, q)
    return np.clip(q + 0.5, 0, 255).astype(np.uint8), n


def maps(name, sc, sc0, dabs, skip, dec, art, t0):
    """The stage map and the sketch, from the two studies and the decoded plate."""
    L = sc['layout']
    st, nl = stage_map(sc0, dec, dabs, skip, L)
    buf = io.BytesIO()
    Image.fromarray(st, 'L').save(buf, 'WEBP', lossless=True, quality=100, method=6)
    if buf.tell() > STAGES_BUDGET:
        raise SystemExit(f'stage map over budget: {buf.tell()}')
    with open(os.path.join(art, f'shanghai-{name}-stages.webp'), 'wb') as fh:
        fh.write(buf.getvalue())
    print(f'  stages: {st.shape[1]}x{st.shape[0]}, {buf.tell()} bytes, {nl} lights in stage 5', flush=True)
    boxes_t = [L['text']] + ([life.LIFE_BOX['desktop']] if name == 'desktop' else [])
    sk, counts = sketch.sketch(sc0, L, L['seed'] + 500, boxes_t)
    g = Image.fromarray((sk * 255 + 0.5).astype(np.uint8), 'L')
    q2, data2 = encode(g, SKETCH_BUDGET, lo=40, hi=85)
    with open(os.path.join(art, f'shanghai-{name}-sketch.webp'), 'wb') as fh:
        fh.write(data2)
    print(f'  sketch: {g.size[0]}x{g.size[1]}, {len(data2)} bytes at q={q2}; {counts} '
          f'({time.time() - t0:.1f}s)', flush=True)


def run(name, dev, art, maps_only=False):
    t0 = time.time()
    sc = scene.build(name)                  # the picture as it was painted, with the boat
    sc0 = scene.build(name, actors=False)   # the same study without it
    L = sc['layout']
    W, H = L['W'], L['H']
    os.makedirs(dev, exist_ok=True)
    Image.fromarray((sc0['rgb'] * 255 + 0.5).astype(np.uint8)).save(os.path.join(dev, f'{name}-study.png'))
    dabs = sc['dabs']
    gone_actor = {d['uid'] for d in dabs if d['kind'] in ('boat', 'wake') and 'uid' in d}
    gone_win = life.switching_windows(dabs, L)
    gone = gone_actor | gone_win
    # life.py picks the same windows from the study without the boat: check that they are the same lights
    pos = sorted((round(d['x'], 2), round(d['y'], 2)) for d in dabs if d.get('uid') in gone_win)
    w0 = life.switching_windows(sc0['dabs'], L)
    pos0 = sorted((round(d['x'], 2), round(d['y'], 2)) for d in sc0['dabs'] if d.get('uid') in w0)
    if pos != pos0:
        raise SystemExit('the switching windows differ between the two studies')

    def skip(d):
        # the boat's lights and their reflections; the switched windows themselves (their broken reflections on
        # the water stay: they are a few of many touches in each column)
        return d.get('uid') in gone or d.get('parent') in gone_actor
    # lights whose place was under the boat: the first painting left them out (they were hidden), now they show
    extra = [d for d in dabs if d.get('only') == S.WATER and not skip(d)
             and 0 <= int(d['x']) < W and 0 <= int(d['y']) < H
             and sc['label'][int(d['y']), int(d['x'])] != S.WATER and sc0['label'][int(d['y']), int(d['x'])] == S.WATER]
    fill = ndi.binary_dilation(sc['label'] == S.BOAT, iterations=2) & (sc0['label'] == S.WATER)
    print(f'{name}: studies {time.time() - t0:.1f}s; {len(gone_actor)} boat lights and {len(gone_win)} windows '
          f'left to the page; {len(extra)} lights uncovered', flush=True)
    if maps_only:
        # redo the stage map and the sketch over the plate made last time
        dec = np.asarray(Image.open(os.path.join(art, f'shanghai-{name}.webp')).convert('RGB'))
        maps(name, sc, sc0, dabs, skip, dec, art, t0)
        return sc0, dec

    pa, outA = paint(sc, name)
    print(f'  painted as before ({time.time() - t0:.1f}s)', flush=True)
    pb, outB = paint(sc0, name, record=pa.record, dab_label=sc['label'], skip=skip, extra=extra, fill=fill,
                     dabs=dabs)
    print(f'  painted the plate ({time.time() - t0:.1f}s)', flush=True)
    a8 = (outA * 255 + 0.5).astype(np.uint8)
    b8 = (outB * 255 + 0.5).astype(np.uint8)
    Image.fromarray(a8).save(os.path.join(dev, f'{name}-painted-before.png'))
    Image.fromarray(b8).save(os.path.join(dev, f'{name}-painted.png'))

    # where the plate differs from the picture as it was
    diff = np.abs(a8.astype(np.int16) - b8.astype(np.int16)).max(2)
    ch = diff > 3
    lbl, nlab = ndi.label(ndi.binary_dilation(ch, iterations=6))
    boxes = []
    for i, sl in enumerate(ndi.find_objects(lbl)):
        cnt = int((ch[sl] & (lbl[sl] == i + 1)).sum())
        boxes.append((cnt, sl[1].start, sl[0].start, sl[1].stop - sl[1].start, sl[0].stop - sl[0].start))
    boxes.sort(reverse=True)
    big = boxes[0] if boxes else None
    print(f'  plate vs before: {int(ch.sum())} pixels differ by more than 3/255 ({100 * ch.mean():.3f}%), in '
          f'{nlab} places; the largest {big[0]} px in x {big[1]}..{big[1] + big[3]}, y {big[2]}..{big[2] + big[4]}; '
          f'the rest at most {max([b[0] for b in boxes[1:]] or [0])} px each (the switched windows)', flush=True)
    vis = np.clip(diff.astype(np.float32) * 6, 0, 255).astype(np.uint8)
    Image.fromarray(vis).save(os.path.join(dev, f'{name}-diff.png'))

    img = Image.fromarray(b8, 'RGB')
    q, data = encode(img, BUDGET[name])
    os.makedirs(art, exist_ok=True)
    path = os.path.join(art, f'shanghai-{name}.webp')
    with open(path, 'wb') as fh:
        fh.write(data)
    dec = np.asarray(Image.open(io.BytesIO(data)).convert('RGB'))
    Image.fromarray(dec).save(os.path.join(dev, f'{name}-final.png'))
    tx, ty = L['text']
    y = luma(dec)
    box = y[:int(ty * H), :int(tx * W)]
    p99 = float(np.percentile(box, 99))
    print(f'  {path}: {len(data)} bytes at q={q}; text box luma mean {box.mean():.1f}, '
          f'p99 {p99:.1f}, max {box.max():.0f}; off-white text contrast {contrast(p99):.1f}:1 at p99, '
          f'{contrast(box.max()):.1f}:1 at max, before any wash', flush=True)

    maps(name, sc, sc0, dabs, skip, dec, art, t0)
    return sc0, dec


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', choices=['desktop', 'phone'])
    ap.add_argument('--dev', default=os.path.join(WORKSPACE, 'home', '_dev', 'static', 'shanghai'))
    ap.add_argument('--art', default=os.path.join(STATIC, 'art'))
    ap.add_argument('--no-life', action='store_true', help='skip the sprites and the scene data (life.py)')
    ap.add_argument('--maps-only', action='store_true',
                    help='keep the plates; redo only the stage maps and the sketches (then life.py)')
    a = ap.parse_args()
    built = {}
    for name in (['desktop', 'phone'] if a.only is None else [a.only]):
        built[name] = run(name, a.dev, a.art, maps_only=a.maps_only)[0]
    if not a.no_life:
        life.write_all(a.art, os.path.join(a.dev, 'life'), studies=built)


if __name__ == '__main__':
    main()
