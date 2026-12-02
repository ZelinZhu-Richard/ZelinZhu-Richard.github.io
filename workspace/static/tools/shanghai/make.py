"""Paint the Shanghai picture for /static/ and encode its two WebPs.

    python3 workspace/static/tools/shanghai/make.py [--only desktop|phone] [--dev DIR] [--art DIR]

Writes art/shanghai-desktop.webp (2400 x 1500, <= 420 KB) and art/shanghai-phone.webp (1080 x 1920, <= 260 KB)
under workspace/static/ (opaque WebP, the highest quality up to 92 that fits the budget), and the colour study,
the painting before encoding and the decoded WebP to --dev (default workspace/home/_dev/static/shanghai,
git-ignored). Prints the text box's luma (mean, 99th percentile, max) and the contrast of off-white text on it.
Deterministic: every random choice is seeded, so a rerun writes the same bytes.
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
from paint import Painter  # noqa: E402

STATIC = os.path.dirname(os.path.dirname(HERE))
WORKSPACE = os.path.dirname(STATIC)
BUDGET = {'desktop': 420_000, 'phone': 260_000}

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


def encode(img, budget):
    best = None
    lo, hi = 30, 92
    while lo <= hi:
        q = (lo + hi) // 2
        buf = io.BytesIO()
        img.save(buf, 'WEBP', quality=q, method=6)
        n = buf.tell()
        if n <= budget:
            best = (q, buf.getvalue())
            lo = q + 1
        else:
            hi = q - 1
    if best is None:
        raise SystemExit('cannot fit the budget')
    return best


def run(name, dev, art):
    t0 = time.time()
    sc = scene.build(name)
    L = sc['layout']
    W, H = L['W'], L['H']
    os.makedirs(dev, exist_ok=True)
    Image.fromarray((sc['rgb'] * 255 + 0.5).astype(np.uint8)).save(os.path.join(dev, f'{name}-study.png'))
    print(f'{name}: study {time.time() - t0:.1f}s, {len(sc["dabs"])} dabs', flush=True)

    p = Painter(sc['rgb'], sc['label'], sc['detail'], sc['angle'], sc['angle_w'], STYLES, seed=L['seed'] + 100,
                cov=sc['cov'])
    k = 1.0 if name == 'desktop' else 0.85
    for spec in layers(k):
        spec = dict(spec)
        R = spec.pop('R')
        n = p.layer(R, **spec)
        print(f'  layer R={R:.1f}: {n} strokes ({time.time() - t0:.1f}s)', flush=True)
    p.ripples(int(W * H / 600), S.WATER, L['yh'], L['seed'] + 300)
    # a hand's wobble on every edge (the sky and the water have none to keep)
    # (less on the towers, whose long straight shafts would otherwise snake)
    keep = 0.65 * np.clip(ndi.gaussian_filter(sc['cov'][S.TOWER], 3.0) * 3, 0, 1)
    p.wobble(amp=0.7 if name == 'desktop' else 0.6, size=6.0, seed=L['seed'] + 400, keep=keep)
    p.dabs(sc['dabs'])
    print(f'  dabs done: {p.nstrokes} strokes in all ({time.time() - t0:.1f}s)', flush=True)
    tx, ty = L['text']
    calm = np.zeros((H, W), np.float32)
    calm[:int(ty * H), :int(tx * W)] = 1.0
    out = p.finish(seed=L['seed'] + 200, calm=calm)
    rgb8 = (out * 255 + 0.5).astype(np.uint8)
    img = Image.fromarray(rgb8, 'RGB')
    img.save(os.path.join(dev, f'{name}-painted.png'))
    q, data = encode(img, BUDGET[name])
    os.makedirs(art, exist_ok=True)
    path = os.path.join(art, f'shanghai-{name}.webp')
    with open(path, 'wb') as fh:
        fh.write(data)
    dec = np.asarray(Image.open(io.BytesIO(data)).convert('RGB'))
    Image.fromarray(dec).save(os.path.join(dev, f'{name}-final.png'))
    y = luma(dec)
    box = y[:int(ty * H), :int(tx * W)]
    p99 = float(np.percentile(box, 99))
    print(f'  {path}: {len(data)} bytes at q={q}; text box luma mean {box.mean():.1f}, '
          f'p99 {p99:.1f}, max {box.max():.0f}; off-white text contrast {contrast(p99):.1f}:1 at p99, '
          f'{contrast(box.max()):.1f}:1 at max, before any wash ({time.time() - t0:.1f}s)', flush=True)
    return dec


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', choices=['desktop', 'phone'])
    ap.add_argument('--dev', default=os.path.join(WORKSPACE, 'home', '_dev', 'static', 'shanghai'))
    ap.add_argument('--art', default=os.path.join(STATIC, 'art'))
    a = ap.parse_args()
    for name in (['desktop', 'phone'] if a.only is None else [a.only]):
        run(name, a.dev, a.art)


if __name__ == '__main__':
    main()
