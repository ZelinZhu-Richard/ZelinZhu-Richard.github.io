"""Paints the small pieces (ground, splashes, the necklace mark) and writes every map the film loads to ../assets/.

Run horse.py, hills.py and words.py into a scratch folder first, then: python3 export.py <that folder>
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
from ink import value_noise, stroke, soak, smooth
import horse
import words

OUT = Path(__file__).resolve().parent.parent / 'assets'


def save(name, a, q, size=None):
    im = Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8))
    if size:
        im = im.resize(size, Image.LANCZOS)
    with tempfile.TemporaryDirectory() as t:
        im.convert('RGB').save(f'{t}/a.png')
        subprocess.run(['cwebp', '-quiet', '-m', '6', '-q', str(q), f'{t}/a.png', '-o', str(OUT / name)], check=True)
    print(name, im.size, (OUT / name).stat().st_size // 1024, 'kB')
    return im.size


def ground(W=2048, H=256, seed=5):
    """Grass and dust as long dry pulls of a wide brush: it repeats across."""
    a = np.zeros((H, W + 200), np.float32)
    rng = np.random.default_rng(seed)
    for i in range(120):
        y = 20 + (H - 40) * rng.random()
        L = 80 + 420 * rng.random() ** 2
        x = rng.random() * (W + 200 - L)
        w = 3 + 16 * rng.random() ** 2 * (.4 + y / H)
        stroke(a, [(x, y), (x + L * .5, y + rng.normal(0, 3)), (x + L, y + rng.normal(0, 4))], [w * .3, w, w * .7, .5],
               load=.20 + .55 * rng.random() ** 2, dry=[.35, .45, .62, .75], seed=i, step=1.2)
    for i in range(170):                              # tufts
        x, y = rng.random() * (W + 180) + 10, 40 + (H - 60) * rng.random()
        for _ in range(int(rng.integers(2, 6))):
            h = 8 + 20 * rng.random()
            stroke(a, [(x, y), (x + 5 * rng.random(), y - h * .6), (x + 14 * rng.random() + 4, y - h)], [2.6, 2, .5], load=.35 + .4 * rng.random(), dry=[0, .1, .4], seed=i, bristles=6)
    t = smooth(0, 1, np.linspace(0, 1, 200))[None]
    out = a[:, :W].copy()
    out[:, :200] = a[:, :200] * t + a[:, W:] * (1 - t)
    return soak(out, 9)


def splats(n=4, S=320):
    """Ink thrown up by a hoof: a low burst of flung drops with tails, heavier near the ground."""
    tiles = []
    for k in range(n):
        rng = np.random.default_rng(70 + k)
        a = np.zeros((S, S), np.float32)
        c = np.array([S * .5, S * .86])
        for i in range(70):
            th = np.pi * (.06 + .80 * rng.random() ** .8)            # mostly thrown backward (left here; the film flips it)
            d = S * (.05 + .40 * rng.random() ** 1.5) * (.55 + .45 * np.sin(th))
            p = c + d * np.array([-np.cos(th) * 1.1, -np.sin(th)])
            r = 1.0 + 7 * rng.random() ** 4 * (1 - .8 * d / (S * .45))
            u = (p - c) / (np.linalg.norm(p - c) + 1e-6)
            stroke(a, [p - u * r * (1 + 2.6 * rng.random()), p], [.5, r * 1.3, r * 1.9], load=.6 + .38 * rng.random(), seed=i, bristles=6, step=.5)
        for i in range(7):
            w = S * (.02 + .04 * rng.random())
            x = c[0] + S * rng.normal(0, .11)
            y = c[1] + S * .02 * rng.normal()
            stroke(a, [(x - w * 2.6, y + 1), (x, y), (x + w * 2.8, y + 1)], [1, w * .34, .6], load=.5 + .4 * rng.random(), dry=[.2, .35, .6], seed=40 + i)
        tiles.append(soak(a, 60 + k))
    return np.hstack(tiles)


def mark(S=256):
    """Richard's necklace: a loop of infinity with a pearl in its middle and a four-point star hanging below."""
    a = np.zeros((S, S), np.float32)
    t = np.linspace(0, 2 * np.pi, 90)
    c = np.array([S * .5, S * .36])
    d = 1 + np.sin(t) ** 2
    pts = np.stack([c[0] + S * .36 * np.cos(t) / d, c[1] + S * .42 * np.sin(t) * np.cos(t) / d], 1)
    stroke(a, pts, lambda u: S * (.034 + .014 * np.sin(u * np.pi * 4 + .6)), load=.95, dry=.05, seed=1, bristles=10)
    Y, X = np.mgrid[0:S, 0:S].astype(float)
    a = np.maximum(a, smooth(S * .062, S * .045, np.hypot(X - c[0], Y - c[1])))
    s = np.array([S * .5, S * .72])
    u, v = np.abs(X - s[0]) / (S * .135), np.abs(Y - s[1]) / (S * .23)
    a = np.maximum(a, smooth(1.03, .93, np.sqrt(u) + np.sqrt(v)))
    return a


def main():
    src = Path(sys.argv[1])
    OUT.mkdir(exist_ok=True)
    load = lambda n: np.load(src / f'{n}.npy').astype(np.float32)
    sizes = {}
    for n, q in (('far', 74), ('mid', 80), ('near', 80)):
        a = load(n)
        sizes[n] = save(f'{n}.webp', a, q)
        save(f'{n}-cover.webp', load(f'{n}-cover'), 60, (a.shape[1] // 2, a.shape[0] // 2))
    g, m = load('gallop'), load('gallop-cover')
    grid = lambda x: np.vstack([np.hstack(x[i:i + 3]) for i in range(0, 12, 3)])
    sizes['horse'] = save('horse.webp', grid(g), 78, (3000, 2560))
    save('horse-cover.webp', grid(m), 55, (1500, 1280))
    save('horse-s.webp', grid(g), 78, (1500, 1280))
    sizes['words'] = save('words.webp', load('words'), 78)
    save('when.webp', load('when'), 82)
    sizes['ground'] = save('ground.webp', ground(), 55)
    save('splat.webp', splats(), 62)
    save('seal.webp', load('seal'), 80)
    save('mark.webp', mark(), 80)
    data = {'sizes': sizes, 'frames': horse.FRAMES, 'cols': 3, 'rows': 4,
            # one gallop frame, in withers heights: its size, and where the ground under the rig sits in it (from the left and top)
            'frame': {'w': horse.W / horse.S, 'h': horse.H / horse.S, 'x': horse.OX / horse.S, 'y': horse.OY / horse.S},
            'marks': json.loads((src / 'marks.json').read_text()),
            'words': {'columns': words.COLUMNS, 'colShare': .5}}
    (OUT / 'data.js').write_text('// Written by paint/export.py. Do not edit.\nexport default ' + json.dumps(data, separators=(',', ':'), ensure_ascii=False) + ';\n')


if __name__ == '__main__':
    main()
