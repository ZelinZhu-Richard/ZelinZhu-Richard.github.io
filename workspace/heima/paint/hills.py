"""The ranges: folded peaks painted front to back, with ridge lines, hemp-fibre strokes (pi ma cun), moss dots and pines,
each fading into mist at its foot. Writes one density map per range.

Each range is a real height field seen from the front, so its folds overlap as rock does: ridge lines fall where a near
fold hides a far one, and the fibre strokes run downhill.
"""
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
from numba import njit
from PIL import Image
from scipy.ndimage import gaussian_filter
from ink import value_noise, stroke, soak, smooth, on_paper

HERE = Path(__file__).resolve().parent


def field(W, D, peaks, seed, rough):
    """Height (px) over W x D: named peaks as steep ribbed cones, plus ridged noise that follows them."""
    X, Z = np.meshgrid(np.arange(W, dtype=np.float32), np.arange(D, dtype=np.float32))
    warp = (value_noise((D, W), (60, 90), seed, 4) - .5)
    warp2 = (value_noise((D, W), (60, 90), seed + 1, 4) - .5)
    h = np.zeros((D, W), np.float32)
    for (x, z, top, rad, sharp) in peaks:
        dx = X + warp * rad * 1.1 - x
        dz = (Z + warp2 * rad * 1.1 - z) * 1.35
        r = np.hypot(dx, dz) / rad
        a = np.arctan2(dz, dx)
        ribs = 1 + .13 * np.sin(a * 5 + x) + .07 * np.sin(a * 11 + 2 * x)     # buttresses running down from the top
        c = top * np.exp(-(r * ribs) ** sharp * 1.15)
        h = np.maximum(h, c) + .12 * np.minimum(h, c)
    n = value_noise((D, W), (34, 46), seed + 2, 5, .55)
    ridged = 1 - np.abs(2 * n - 1) * 1.9
    return h * (1 + rough * (ridged - .5)) + 5 * (n - .5)


@njit(cache=True, nogil=True)
def look(h, H, base, rise):
    """Front view. For each screen pixel: which depth row is seen (-1 = sky), and how far behind its neighbour above it lies."""
    D, W = h.shape
    row = np.full((H, W), -1, np.int32)
    for x in range(W):
        top = H                                  # lowest y already covered (screen y grows down)
        for z in range(D):                       # near to far
            y = int(base - z * rise - h[z, x])
            y = max(0, y)
            if y < top:
                for yy in range(y, top):
                    row[yy, x] = z
                top = y
    return row


LAP = 200


def tile(a, W):
    """Folds the last LAP columns over the first, so the range repeats without a seam."""
    t = smooth(0, 1, np.linspace(0, 1, LAP))[None, :]
    out = a[:, :W].copy()
    out[:, :LAP] = a[:, :LAP] * t + a[:, W:W + LAP] * (1 - t)
    return out


def paint(W, H, peaks, seed, *, D=260, base=None, rise=.35, rough=.35, tone=.6, line=.9, fibre=1.0, foot=.45, pines=0, moss=0, dry=.2, scale=1.0):
    base = base or H - 10
    h = field(W, D, peaks, seed, rough)
    row = look(h, H, base, rise)
    sky = row < 0
    z = np.where(sky, 0, row)
    xi = np.broadcast_to(np.arange(W), (H, W))
    gz, gx = np.gradient(gaussian_filter(h, 2.0))
    Gx, Gz = gx[z, xi], gz[z, xi]
    slope = np.hypot(Gx, Gz)
    # light from the upper left; the shaded side of each fold takes the ink
    shade = smooth(-.9, 1.4, (Gx * -1.0 + Gz * -.25) * -1 / (1 + .35 * slope))
    crest = np.zeros((H, W), np.float32)
    # ridge lines: a jump in depth from one row to the next
    up = np.vstack([np.full((1, W), 10 ** 6), np.where(sky, 10 ** 6, row)[:-1]])
    jump = np.where(sky, 0, np.clip((up - z - 3) / 26, 0, 1))
    crest = jump.astype(np.float32)

    # how far this pixel lies below the ridge above it: washes start at the ridge and thin out downward
    below = np.zeros((H, W), np.float32)
    run = np.full(W, 999.0)
    for y in range(H):
        hit = crest[y] > .35
        run = np.where(hit, 0, run + 1)
        below[y] = run
    # mist takes the foot of the range
    ys = np.arange(H, dtype=np.float32)[:, None]
    fog_line = H * (1 - foot) + (value_noise((H, W), (H * .5, W * .13), seed + 9, 3) - .5) * H * .34
    air = smooth(H * .30, -H * .10, ys - fog_line)
    air = np.where(sky, 0, air)

    m1, m2 = value_noise((H, W), 90 * scale, seed + 3, 5), value_noise((H, W), 22 * scale, seed + 4, 4)
    wash = (.16 + .55 * np.exp(-below / (34 * scale)) + .34 * shade) * (.45 + 1.1 * smooth(.30, .72, m1)) * (.8 + .4 * m2)
    ink = tone * wash * air
    # wet edge of each wash
    ink = gaussian_filter(ink, 1.1 * scale)

    strokes = np.zeros((H, W), np.float32)
    rng = np.random.default_rng(seed + 5)
    # downhill on the screen: x follows the slope, y always falls
    def downhill(x, y, n, stepx):
        pts = [(x, y)]
        way = 0.0
        for _ in range(n):
            xi_, yi_ = int(np.clip(x, 0, W - 1)), int(np.clip(y, 0, H - 1))
            if sky[yi_, xi_] and len(pts) > 1:
                break
            g = -Gx[yi_, xi_]
            if way * g < 0 and abs(way) > .05:      # the gully floor: lift the brush instead of zigzagging down it
                break
            way = .6 * way + .4 * g if way else g
            g = way
            x += np.clip(g * .55, -1.2, 1.2) * stepx
            y += stepx * (1.0 + .25 * abs(g))
            pts.append((x, y))
        return pts
    # hemp-fibre strokes hang from the ridges, thicker on the shaded side
    want = int(W * H / 330 * fibre / scale ** 1.4)
    weight = air * (.10 + np.exp(-below / (55 * scale)) * .9) * (.25 + .9 * shade) * (.3 + smooth(.42, .7, m1))
    p = (weight / weight.sum()).ravel()
    for q in rng.choice(W * H, size=want, p=p):
        y, x = divmod(int(q), W)
        a = air[y, x]
        L = rng.integers(3, 8)
        pts = downhill(x, y, L, (4.5 + 5 * rng.random()) * scale)
        if len(pts) < 3:
            continue
        w = (1.3 + 2.6 * rng.random() ** 2) * scale
        stroke(strokes, pts, [w * .7, w, w * .7, .4], load=[a * tone * (.75 + .5 * shade[y, x])] * 2 + [a * tone * .3],
               dry=[dry, dry + .15, dry + .35], seed=int(q) % 997, step=1.0, bristles=10)
    # the ridge lines, drawn as short overlapping pulls so they break and swell
    ys_, xs_ = np.nonzero((crest > .5) & (air > .12))
    if len(ys_):
        pick = rng.choice(len(ys_), size=min(len(ys_), int(W * 2.6 / scale)), replace=False)
        for i in pick:
            y, x = ys_[i], xs_[i]
            pts = [(x, y)]
            cy = y
            for k in range(1, int(rng.integers(7, 20))):
                nx = x + k * 2
                if nx >= W:
                    break
                lo, hi = max(0, cy - 9), min(H, cy + 10)
                c = np.nonzero(crest[lo:hi, nx] > .4)[0]
                if not len(c):
                    break
                cy = lo + c[np.argmin(np.abs(c + lo - cy))]
                pts.append((nx, cy))
            if len(pts) < 5 or abs(pts[-1][1] - pts[0][1]) > 2.6 * (pts[-1][0] - pts[0][0]):
                continue
            a = air[y, x] * (.55 + .6 * m1[y, x])
            w = (1.4 + 3.6 * rng.random() ** 1.6) * scale
            stroke(strokes, pts[::2] if len(pts) > 8 else pts, [.5, w, w * .8, .5], load=min(1, line * a), dry=[.1, .05, .2, .5], seed=int(i) % 991, step=.9, bristles=12)
    ink = np.maximum(ink, strokes * .96) + .25 * np.minimum(ink, strokes)

    # moss dots along ridges, in clusters
    if moss:
        w8 = np.exp(-below / 7) * air * smooth(.5, .68, m1)
        p = (w8 / w8.sum()).ravel()
        for q in rng.choice(W * H, size=moss, p=p):
            y, x = divmod(int(q), W)
            r = (1.6 + 2.8 * rng.random() ** 2) * scale
            stroke(ink, [(x, y - r), (x + rng.normal(0, 1.2), y + r * .4)], [r * 1.5, r * 1.1], load=min(1, line * (.6 + .4 * rng.random()) * air[y, x] ** .5), seed=int(q) % 101, bristles=6)
    # pines standing on the ridges
    if pines:
        edge = (crest > .6) & (air > .35)
        ys_, xs_ = np.nonzero(edge)
        w8 = smooth(.42, .66, m1[ys_, xs_]) + .02
        for i in rng.choice(len(ys_), size=pines, p=w8 / w8.sum()):
            pine(ink, xs_[i], ys_[i] + 2, (15 + 24 * rng.random()) * scale, rng, line * air[ys_[i], xs_[i]] ** .4)
    cover = gaussian_filter(np.where(sky, 0, smooth(0, .55, air)).astype(np.float32), 1.2)
    return soak(np.clip(ink, 0, 1).astype(np.float32), seed + 30, 1.0, 1.0), cover


def pine(ink, x, y, tall, rng, load):
    """A mountain pine: a leaning trunk and flat shelves of needles."""
    lean = rng.normal(0, .16)
    pts = [(x, y), (x + lean * tall * .4 + rng.normal(0, 1), y - tall * .5), (x + lean * tall, y - tall)]
    stroke(ink, pts, [tall * .075 + .8, tall * .05 + .6, .7], load=load, dry=[0, .1, .2], seed=int(x), bristles=6)
    n = 4 + int(tall / 9)
    for i in range(n):
        f = .30 + .72 * i / (n - 1)
        cx, cy = x + lean * tall * f, y - tall * f
        half = tall * (.44 * (1 - f) + .10) * (.6 + .7 * rng.random())
        side = rng.choice([-1, 1]) if i < n - 1 else 0
        c = cx + side * half * .55
        w = tall * .075 + 1.1
        droop = tall * .03
        stroke(ink, [(c - half, cy + droop), (c - half * .3, cy - w * .4), (c + half * .4, cy - w * .3), (c + half, cy + droop)],
               [.8, w * 1.2, w * 1.1, .8], load=load * (.8 + .2 * rng.random()), dry=[.25, .05, .1, .35], seed=int(x + i * 7), bristles=9)


# (x, depth, top, radius, sharpness); sizes in px. Peaks are placed by hand: a host peak, its guests, and room for mist.
RANGES = {
    'far': dict(W=2048, H=640, seed=11, tone=.30, line=.34, fibre=.35, foot=.50, rough=.30, D=200, dry=.3, peaks=[
        (330, 120, 350, 120, 1.7), (470, 100, 270, 110, 1.6), (740, 150, 200, 190, 1.4), (1010, 120, 330, 130, 1.7), (1130, 90, 470, 120, 1.9),
        (1260, 110, 360, 130, 1.6), (1500, 140, 220, 180, 1.4), (1730, 110, 390, 120, 1.8), (1850, 100, 270, 120, 1.6)]),
    'mid': dict(W=2048, H=860, seed=23, tone=.60, line=.74, fibre=1.0, foot=.46, rough=.40, D=260, pines=26, moss=500, dry=.22, peaks=[
        (330, 90, 330, 150, 1.6), (470, 70, 480, 130, 1.8), (610, 50, 280, 140, 1.5), (860, 170, 170, 200, 1.4),
        (1180, 150, 330, 170, 1.5), (1360, 110, 510, 135, 1.9), (1490, 80, 600, 130, 2.1), (1610, 60, 450, 120, 1.8), (1750, 40, 270, 140, 1.5)]),
    'near': dict(W=2048, H=620, seed=37, tone=.92, line=1.0, fibre=1.1, foot=.40, rough=.50, D=240, pines=36, moss=900, dry=.16, scale=1.25, peaks=[
        (300, 90, 200, 190, 1.5), (480, 60, 290, 180, 1.6), (680, 90, 150, 220, 1.3), (1060, 100, 130, 260, 1.3), (1440, 80, 250, 200, 1.5), (1640, 70, 400, 180, 1.8), (1800, 60, 260, 160, 1.6)]),
}


def main():
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE
    names = sys.argv[2].split(',') if len(sys.argv) > 2 else list(RANGES)

    def one(name):
        k = dict(RANGES[name])
        W = k.pop('W')
        ink, cover = paint(W + LAP, k.pop('H'), k.pop('peaks'), k.pop('seed'), **k)
        return tile(ink, W), tile(cover, W)
    with ThreadPoolExecutor(3) as pool:
        for name, (d, c) in zip(names, pool.map(one, names)):
            np.save(out / f'{name}.npy', d.astype(np.float16))
            np.save(out / f'{name}-cover.npy', c.astype(np.float16))
            Image.fromarray(on_paper(d)).save(out / f'{name}.png')


if __name__ == '__main__':
    main()
