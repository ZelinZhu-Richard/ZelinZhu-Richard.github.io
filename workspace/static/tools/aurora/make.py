"""Paint the aurora picture for /static/ (the plate, without the bear) and its opening, and encode them.

    python3 workspace/static/tools/aurora/make.py [--only desktop|phone] [--dev DIR] [--art DIR] [--reuse]

Writes under workspace/static/art/:
- aurora-desktop.webp (2400 x 1500, <= 420 kB) and aurora-phone.webp (1080 x 1920, <= 260 kB): the finished painting
  without the polar bear (the page walks its own bears over it; it is also the picture without JavaScript). Opaque
  WebP, the highest quality up to 92 that fits the budget. The painting with the bear is painted exactly as before,
  then the bear's area (with its shadow and its prints, grown by a brush's reach and feathered) is taken from the same
  painting made without the bear, so every other pixel is unchanged; it prints how many pixels changed and where.
- aurora-<form>-sketch.webp and aurora-<form>-stages.webp: the opening's chalk sketch and stage map (opening.py).
and to --dev (default workspace/home/_dev/static/aurora-life, git-ignored) the studies, both paintings, the plate
before encoding, the decoded WebP, and scene-<form>.npz (what life.py reads). --reuse takes the painting with the bear
from --dev when it is there. Prints the text area's luma (mean, 99th percentile, max; Rec. 709 on the decoded WebP) and
the contrast of off-white text on it. Every random choice is seeded, so a rerun gives the same picture.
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
import opening  # noqa: E402
from paint import Painter  # noqa: E402

STATIC = os.path.dirname(os.path.dirname(HERE))
WORKSPACE = os.path.dirname(STATIC)
BUDGET = {'desktop': 420_000, 'phone': 260_000}
INK = (0xEC / 255, 0xE9 / 255, 0xE1 / 255)  # the page's off-white text

S = scene
STYLES = {
    S.SKY: dict(len=(4.0, 9.0), jit=0.022, alpha=0.90, dry=0.35, stop=0.040, bvar=0.08, bk=0.25, rag=0.15),
    S.AUR: dict(len=(3.0, 8.0), jit=0.045, alpha=0.86, dry=0.40, stop=0.070, bvar=0.12, bk=0.30, rag=0.15),
    S.MOUNT: dict(len=(1.5, 3.5), jit=0.035, alpha=0.95, dry=0.20, stop=0.040, bvar=0.08, bk=0.25, rag=0.12),
    S.ICE: dict(len=(3.0, 7.0), jit=0.040, alpha=0.93, dry=0.35, stop=0.050, bvar=0.10, bk=0.30, rag=0.15),
    S.RIDGE: dict(len=(1.2, 3.0), jit=0.045, alpha=0.95, dry=0.15, stop=0.050, bvar=0.10, bk=0.25, rag=0.12),
    S.WATER: dict(len=(4.0, 10.0), jit=0.060, alpha=0.92, dry=0.40, stop=0.070, bvar=0.12, bk=0.30, rag=0.15),
    S.BEAR: dict(len=(2.0, 5.0), jit=0.055, alpha=0.95, dry=0.15, stop=0.090, bvar=0.16, bk=0.22, rag=0.10),
    S.FAR: dict(len=(2.5, 6.0), jit=0.040, alpha=0.94, dry=0.30, stop=0.050, bvar=0.08, bk=0.25, rag=0.12),
}
GROUNDISH = [S.MOUNT, S.ICE, S.RIDGE, S.WATER, S.BEAR, S.FAR, S.AUR]
FINE_NOBEAR = [S.RIDGE, S.MOUNT, S.FAR, S.AUR, S.WATER]


def layers(k):
    mb = {S.BEAR: 'bear'}
    return [
        dict(R=40 * k, first=True, spacing=0.85, height=0.7, mask_labels=mb),
        dict(R=22 * k, thr=0.020, pdet=0.05, mask_labels=mb),
        dict(R=12 * k, thr=0.024, pdet=0.25, mask_labels=mb),
        dict(R=6.5 * k, thr=0.028, pdet=0.60, only=GROUNDISH, mask_labels=mb, avoid='notbear'),
        # the bear blocked in with long strokes along its fur
        dict(R=5.0 * k, first=True, spacing=0.8, only=[S.BEAR], mask_labels=mb, clip_labels=[S.BEAR],
             len_scale=1.5, blur=0.45),
        dict(R=3.6 * k, thr=0.032, pdet=0.90, only=FINE_NOBEAR, avoid='notbear'),
        # then smaller brushes only along its outline and on the head
        dict(R=3.0 * k, thr=0.080, pdet=0.85, detail='bear_edge', only=[S.BEAR], mask_labels=mb,
             clip_labels=[S.BEAR], len_scale=1.2, blur=0.4),
        dict(R=2.1 * k, thr=0.060, pdet=0.0, only=[S.RIDGE], avoid='notbear', blur=0.35, len_scale=0.9),
        dict(R=1.9 * k, thr=0.090, pdet=0.55, detail='bear_edge', only=[S.BEAR], mask_labels=mb,
             clip_labels=[S.BEAR], blur=0.3, len_scale=1.1),
        dict(R=1.2 * k, thr=1.0, pdet=0.45, detail='bear_rim', only=[S.BEAR], mask_labels={S.BEAR: 'fur'},
             blur=0.25, clip_labels=[S.BEAR], len_scale=1.0, jit_scale=0.6),
    ]


def luma(img):
    return img @ np.array([0.2126, 0.7152, 0.0722], np.float32)


def rel_lum(rgb):
    c = np.asarray(rgb, np.float64)
    lin = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    return lin @ np.array([0.2126, 0.7152, 0.0722])


def touches(P, S_, rng):
    """Stars, the aurora hem's brightest rays, and the bear's eye and nose, laid on last."""
    for t in S_['touches']:
        P.dab(t['x'], t['y'], t['ang'], t['len'], t['wd'], t['col'], t['a'], dry=0.0)
    hem = S_['hem']
    H, W = hem.shape
    ys, xs = np.nonzero(hem > np.percentile(hem[hem > 0], 92) if (hem > 0).any() else hem > 1)
    if len(ys):
        w = hem[ys, xs] ** 2
        n = min(260, len(ys))
        pick = rng.choice(len(ys), size=n, replace=False, p=w / w.sum())
        for i in pick:
            y, x = ys[i], xs[i]
            base = P.canvas[y, x]
            col = np.clip(base + (np.array([0.55, 1.0, 0.80], np.float32) - base) * rng.uniform(0.2, 0.5), 0, 1)
            ln = rng.uniform(10, 46)
            P.dab(x + rng.uniform(-0.5, 0.5), y - ln * 0.45, np.pi / 2 + rng.normal(0, 0.04), ln,
                  rng.uniform(1.2, 2.6), col, rng.uniform(0.35, 0.7), dry=0.6)


def paint(name, S_):
    """Repaint a study (scene.build's result) with the layered strokes; returns the canvas (H x W x 3, 0..1)."""
    t0 = time.time()
    lay = S_['lay']
    W, H = lay['W'], lay['H']
    img = S_['img']
    P = Painter(img, S_['label'], STYLES, S_['ang'], S_['wgt'], seed=2026 if name == 'desktop' else 2027,
                calm=S_['calm'])
    bc = S_['bear_cov']
    P.masks['bear'] = np.clip(bc * 1.15, 0, 1)
    P.masks['notbear'] = 1 - np.clip(ndi.gaussian_filter(bc, 0.6) * 1.2, 0, 1)
    # the fur: the coverage grown a little and frayed, so the finest strokes can break the outline
    fray = ndi.gaussian_filter(np.random.default_rng(5).random((H, W)).astype(np.float32), 0.8)
    grown = ndi.gaussian_filter(bc, 1.6)
    P.masks['fur'] = np.clip((grown * 1.9 - 0.35 + 0.5 * (fray - 0.5)), 0, 1)
    # where the bear wants small brushes: a band along its outline, and the head
    inside = ndi.distance_transform_edt(bc > 0.5)
    edge = np.clip(1.0 - (inside - 1.0) / 7.0, 0, 1) * (bc > 0.5)
    head = np.clip(ndi.gaussian_filter(ndi.maximum_filter(S_['bear_dark'], size=int(60 * W / 2400)), 6) * 4, 0, 1)
    maps = {'bear_edge': np.maximum(edge, head * 0.8).astype(np.float32),
            'bear_rim': (np.clip(1.0 - (inside - 0.5) / 3.0, 0, 1) * (bc > 0.5)).astype(np.float32)}
    k = 1.0 if name == 'desktop' else 0.9
    for L in layers(k):
        L = dict(L)
        R = L.pop('R')
        det = L.pop('detail', None)
        n = P.layer(R, detail=maps[det] if det else S_['detail'], **L)
        print(f'[{name}] R={R:5.1f}: {n} strokes ({time.time() - t0:.0f}s)', flush=True)
    rng = np.random.default_rng(77)
    touches(P, S_, rng)
    return P.finish()


def actor_mask(S_):
    """Where the bear, its shadow and its trail of prints touch the picture, grown by a brush's reach and feathered:
    the only pixels the plate takes from the painting without them."""
    core = (S_['bear_cov'] > 0.01) | (S_['bear_ground'] < 0.985) | (S_['trail'] > 0.01)
    grown = ndi.binary_dilation(core, iterations=22)
    return np.clip(ndi.gaussian_filter(grown.astype(np.float32), 6.0) * 1.15, 0, 1)


def u8(a):
    return (np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)


def encode(rgb8, budget):
    """The highest WebP quality up to 92 that fits the budget."""
    im = Image.fromarray(rgb8, 'RGB')
    for q in range(92, 40, -2):
        buf = io.BytesIO()
        im.save(buf, 'WEBP', quality=q, method=6)
        if buf.tell() <= budget:
            return q, buf.getvalue()
    raise SystemExit(f'cannot fit {budget} bytes')


def paint_one(name, dev, art, reuse=False):
    """The plate: the finished painting without the bear (the page walks its own bears over it). The painting with
    the bear is painted as before, then the bear's area (with its shadow and prints, grown and feathered) is taken from
    the same painting made without it, so every other pixel is exactly the one of the painting with the bear."""
    t0 = time.time()
    cached = os.path.join(dev, f'painted-with-bear-{name}.png')
    cached_mask = os.path.join(dev, f'bear-area-{name}.npy')
    if not (reuse and os.path.exists(cached) and os.path.exists(cached_mask)):
        S_a = scene.build(name, actors=True)
        print(f'[{name}] study with the bear {time.time() - t0:.1f}s', flush=True)
        Image.fromarray(u8(paint(name, S_a))).save(cached)
        np.save(cached_mask, actor_mask(S_a))
        del S_a
    orig = np.asarray(Image.open(cached).convert('RGB'), np.float32) / 255.0
    m = np.load(cached_mask)

    S_ = scene.build(name, actors=False)
    lay = S_['lay']
    W, H = lay['W'], lay['H']
    Image.fromarray(u8(S_['img'])).save(os.path.join(dev, f'study-{name}.png'))
    print(f'[{name}] study without the bear {time.time() - t0:.1f}s', flush=True)
    clean = paint(name, S_)
    Image.fromarray(u8(clean)).save(os.path.join(dev, f'painted-without-bear-{name}.png'))
    out = orig * (1 - m[..., None]) + clean * m[..., None]
    rgb8 = u8(out)
    Image.fromarray(rgb8).save(os.path.join(dev, f'painted-{name}.png'))
    d = np.abs(rgb8.astype(np.int16) - u8(orig).astype(np.int16)).max(2)
    ys, xs = np.nonzero(d > 0)
    outside = int(((d > 0) & (m <= 0)).sum())
    box = (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1) if len(xs) else None
    print(f'[{name}] plate vs the painting with the bear: {len(xs)} pixels changed, all inside {box}; '
          f'{outside} changed outside the bear\'s feathered area', flush=True)

    q, data = encode(rgb8, BUDGET[name])
    path = os.path.join(art, f'aurora-{name}.webp')
    with open(path, 'wb') as fh:
        fh.write(data)
    dec = np.asarray(Image.open(io.BytesIO(data)).convert('RGB'), np.float32) / 255.0
    Image.fromarray(u8(dec)).save(os.path.join(dev, f'decoded-{name}.png'))
    tx0, ty0, tx1, ty1 = lay['text']
    Y = luma(dec[ty0:ty1, tx0:tx1])
    mean, p99, mx = Y.mean() * 255, np.percentile(Y, 99) * 255, Y.max() * 255
    li = rel_lum(INK)
    bg99 = rel_lum([np.percentile(Y, 99)] * 3)
    bgm = rel_lum([Y.mean()] * 3)
    print(f'[{name}] {path}: {len(data)} bytes at q={q}, {W}x{H}')
    print(f'[{name}] text area luma: mean {mean:.1f}, p99 {p99:.1f}, max {mx:.1f}; ink contrast '
          f'{(li + 0.05) / (bgm + 0.05):.1f}:1 on the mean, {(li + 0.05) / (bg99 + 0.05):.1f}:1 on the p99 '
          f'(before the page\'s wash)')
    # the opening: the chalk sketch and the stage map, from the same study
    opening.write(name, S_, art, dev)
    # what life.py needs from the study (walkable ice, stars, the aurora), kept beside the previews
    life_cache(name, S_, dev)
    print(f'[{name}] done in {time.time() - t0:.0f}s', flush=True)


def life_cache(name, S_, dev):
    t = S_['touches']
    np.savez_compressed(
        os.path.join(dev, f'scene-{name}.npz'),
        label=S_['label'].astype(np.int8), aur=S_['aur'].astype(np.float16), G=S_['G'].astype(np.float16),
        stars=np.array([[d['x'], d['y'], *d['col'], d['wd']] for d in t if d['kind'] == 'star'], np.float32),
        lead_far=S_['lead_far'], lead_near=S_['lead_near'], lead=S_['lead'].astype(np.float16))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', choices=['desktop', 'phone'])
    ap.add_argument('--dev', default=os.path.join(WORKSPACE, 'home', '_dev', 'static', 'aurora-life'))
    ap.add_argument('--art', default=os.path.join(STATIC, 'art'))
    ap.add_argument('--reuse', action='store_true', help='reuse the painting with the bear from --dev if it is there')
    ap.add_argument('--opening', action='store_true', help='only the sketch, the stage map and life.py\'s data')
    a = ap.parse_args()
    os.makedirs(a.dev, exist_ok=True)
    os.makedirs(a.art, exist_ok=True)
    for name in (['desktop', 'phone'] if not a.only else [a.only]):
        if a.opening:
            S_ = scene.build(name, actors=False)
            opening.write(name, S_, a.art, a.dev)
            life_cache(name, S_, a.dev)
        else:
            paint_one(name, a.dev, a.art, a.reuse)


if __name__ == '__main__':
    main()
