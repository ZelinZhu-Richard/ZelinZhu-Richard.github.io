"""Shared brush-and-ink helpers for the heima painters. Everything is drawn by code from seeds: no outside images."""
import numpy as np
from numba import njit
from scipy.ndimage import gaussian_filter, map_coordinates


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def value_noise(shape, cell, seed, octaves=4, gain=0.5):
    """Smooth fractal noise in 0..1 (mean 0.5). cell: (cy, cx) px of the first octave, or one number."""
    h, w = shape
    cy, cx = (cell, cell) if np.isscalar(cell) else cell
    rng = np.random.default_rng(seed)
    out = np.zeros(shape, np.float32)
    amp, total = 1.0, 0.0
    for _ in range(octaves):
        gh, gw = int(h / cy) + 4, int(w / cx) + 4
        grid = rng.random((gh, gw)).astype(np.float32)
        yy = np.arange(h, dtype=np.float32) / cy + 1
        xx = np.arange(w, dtype=np.float32) / cx + 1
        Y, X = np.meshgrid(yy, xx, indexing='ij')
        out += amp * map_coordinates(grid, [Y, X], order=3, mode='wrap', prefilter=False)
        total += amp
        amp *= gain
        cy, cx = max(cy / 2, 1.01), max(cx / 2, 1.01)
    return out / total


def spline(points, n):
    """Catmull-Rom (centripetal enough for our even points) through rows of points, n samples."""
    p = np.asarray(points, float)
    if len(p) == 2:
        t = np.linspace(0, 1, n)[:, None]
        return p[0] * (1 - t) + p[1] * t
    q = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    s = np.linspace(0, len(p) - 1 - 1e-9, n)
    i = s.astype(int)
    t = (s - i)[:, None]
    a, b, c, d = q[i], q[i + 1], q[i + 2], q[i + 3]
    return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t**2 + (3 * b - a - 3 * c + d) * t**3)


@njit(cache=True, nogil=True)
def _dab(ink, xs, ys, rs, loads, bristle, dry, tilt):
    """Lays one stroke: at each sample a line of bristles across the path. Max blend, so a stroke never doubles itself."""
    h, w = ink.shape
    n = len(xs)
    nb = bristle.shape[1]
    for i in range(n):
        j = min(i + 1, n - 1)
        k = max(i - 1, 0)
        dx, dy = xs[j] - xs[k], ys[j] - ys[k]
        L = (dx * dx + dy * dy) ** 0.5 + 1e-9
        dx /= L
        dy /= L
        r = rs[i]
        if r < 0.15:
            continue
        x0, x1 = int(max(0, xs[i] - r - 2)), int(min(w - 1, xs[i] + r + 2))
        y0, y1 = int(max(0, ys[i] - r - 2)), int(min(h - 1, ys[i] + r + 2))
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                px, py = x - xs[i], y - ys[i]
                u = px * dx + py * dy
                v = -px * dy + py * dx
                # an ellipse, flatter along the path than across it
                d = ((u / (0.75 * r + 0.6)) ** 2 + (v / r) ** 2) ** 0.5
                if d >= 1.0 + 1.0 / r:
                    continue
                edge = min(1.0, (1.0 + 0.5 / r - d) * r)
                if edge <= 0:
                    continue
                b = bristle[min(i, bristle.shape[0] - 1), int((v / r * 0.5 + 0.5) * (nb - 1) + 0.5) % nb]
                load = loads[i]
                gap = dry[i]
                a = 1.0 if gap <= 0 else min(1.0, max(0.0, (b - gap) * 5.0 + 0.0))
                val = load * edge * a * (0.82 + 0.18 * min(1.0, d * d * 1.1))
                if val > ink[y, x]:
                    ink[y, x] = val


def stroke(ink, pts, width, load=1.0, dry=0.0, seed=0, step=0.7, bristles=48):
    """One brush stroke on `ink` (max blend). pts: rows (x, y) in px; width, load, dry: a number, a list of values
    along the stroke, or a function of 0..1. dry 0 = wet and solid, 0.3 = flying white, 0.6 = nearly spent."""
    pts = np.asarray(pts, float)
    length = np.sum(np.hypot(*np.diff(pts, axis=0).T))
    n = max(4, int(length / step))
    path = spline(pts, n)
    t = np.linspace(0, 1, n)

    def along(v):
        if callable(v):
            return np.asarray(v(t), float) * np.ones(n)
        if np.isscalar(v):
            return np.full(n, float(v))
        return np.interp(t, np.linspace(0, 1, len(v)), v)

    rng = np.random.default_rng(seed)
    # bristles: fixed across, slowly changing along
    base = rng.random(bristles)
    slow = value_noise((max(n, 4), bristles), (max(40, n / 5), 1.7), seed + 1, 2)
    br = np.clip(0.55 * base[None, :] + 0.75 * (slow - 0.5) + 0.25, 0, 1)
    _dab(ink, path[:, 0], path[:, 1], along(width) / 2, along(load), br.astype(np.float64), along(dry), 0.0)
    return path


def soak(ink, grain_seed, amount=1.0, bleed=1.2):
    """What paper does to ink: a slight bleed along the fibres, pooled edges, grain where the ink is thin."""
    h, w = ink.shape
    wx = (value_noise((h, w), 9, grain_seed, 3) - 0.5) * 3.2 * amount
    wy = (value_noise((h, w), 9, grain_seed + 1, 3) - 0.5) * 3.2 * amount
    Y, X = np.mgrid[0:h, 0:w].astype(np.float32)
    d = map_coordinates(ink, [Y + wy, X + wx], order=1, mode='nearest')
    soft = gaussian_filter(d, bleed)
    pool = np.clip(d - gaussian_filter(d, 5), 0, 1)
    grain = value_noise((h, w), 2.6, grain_seed + 2, 2)
    out = 0.55 * d + 0.45 * soft + 0.10 * pool * amount
    out *= 1 - 0.38 * amount * np.clip(0.75 - out, 0, 1) * (grain - 0.35)
    return np.clip(out, 0, 1)


PAPER = np.array([0.945, 0.925, 0.878])
DARK = np.array([0.075, 0.072, 0.095])


def on_paper(ink):
    """Preview: density 0..1 to sRGB on warm paper."""
    a = np.clip(ink, 0, 1)[..., None] ** 0.92
    return (np.clip(PAPER * (1 - a) + DARK * a, 0, 1) * 255).astype(np.uint8)
