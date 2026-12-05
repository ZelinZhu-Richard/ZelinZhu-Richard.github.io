"""Paint the open notebook's spread for the Projects hero (scene_projects.py).

    python3 workspace/scenes/tools/set-a/paint_notebook.py [OUT_DIR]   (default workspace/home/_dev/scenes/set-a/tex)

The room's notebook (ROOM.md: "a plan with a v1, v2, v3 curve"; make_textures.paint_notebook) redrawn at hero
size, by hand in code and with no words or numbers: dot-grid paper, the plan in dark indigo ink with a second,
violet ink for what matters (as the Research plates use a violet ink for their detection boxes).

- Left page: the plan as boxes and arrows. An idea (a circle), a build (a triangle), a measurement (three bars),
  in a row; an arrow from the measurement down to a check, and a violet loop arrow from the check back to the idea.
- Right page: the v1, v2, v3 curve. Axes with arrowheads, a rising curve in three steps, each step's start ringed
  in violet with a dashed drop line to the axis and tally marks under it (one, two, three: v1, v2, v3 without
  numerals), and a dashed aim line across the top.

Strokes are drawn as overlapping round dabs whose radius follows the pen's pressure, at twice the size and filtered
down, so the ink has soft tapered ends and no stair steps. Deterministic: fixed seeds.
Writes notebook_spread.png (4096 x 2906: two 148 x 210 mm pages, 13.8 px a millimetre).
"""
import math
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
WORKSPACE = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))

W, H = 4096, 2906
SS = 2                                   # supersampling for the ink
PX = W / 296.0                           # pixels per millimetre
PAPER = np.array([236, 232, 222], np.float32)
INK = np.array([26, 28, 74], np.float32)          # dark indigo
VIOLET = np.array([84, 52, 168], np.float32)      # the second ink


def fbm(h, w, rng, scales, weights):
    out = np.zeros((h, w), np.float32)
    for s, wt in zip(scales, weights):
        g = rng.standard_normal((max(2, h // s), max(2, w // s))).astype(np.float32)
        im = Image.fromarray(g, 'F').resize((w, h), Image.BICUBIC)
        out += np.asarray(im, np.float32) * wt
    return out


class Pen:
    def __init__(self, seed):
        self.rng = np.random.default_rng(seed)
        self.layers = {'ink': Image.new('L', (W * SS, H * SS), 0), 'violet': Image.new('L', (W * SS, H * SS), 0)}
        self.d = {k: ImageDraw.Draw(v) for k, v in self.layers.items()}

    def stroke(self, pts, width=2.6, ink='ink', wobble=0.35, taper=0.25, alpha=235):
        """pts in millimetres on the spread (x right from the left page's edge, y down from the head)."""
        pts = np.asarray(pts, np.float64)
        seg = np.linalg.norm(np.diff(pts, axis=0), axis=1)
        L = seg.sum()
        if L <= 0:
            return
        n = max(8, int(L * PX * SS / 1.2))
        s = np.concatenate([[0], np.cumsum(seg)])
        t = np.linspace(0, L, n)
        x = np.interp(t, s, pts[:, 0])
        y = np.interp(t, s, pts[:, 1])
        # a slow hand tremor across the stroke, and pressure that rises in and lifts off
        k = np.linspace(0, 1, n)
        nx, ny = -np.gradient(y), np.gradient(x)
        nl = np.maximum(np.hypot(nx, ny), 1e-9)
        tremor = (np.sin(k * L * 0.21 + self.rng.uniform(0, 6)) * 0.6 +
                  np.sin(k * L * 0.53 + self.rng.uniform(0, 6)) * 0.4) * wobble
        x = x + nx / nl * tremor
        y = y + ny / nl * tremor
        tp = max(1e-3, taper)
        press = np.clip(np.minimum(k / tp * 3.0, (1 - k) / tp * 3.0), 0.0, 1.0) ** 0.6
        press = 0.55 + 0.45 * press * (0.92 + 0.08 * np.sin(k * L * 0.7))
        d = self.d[ink]
        for xi, yi, pi in zip(x, y, press):
            r = width * 0.5 * pi * PX * SS / 2.8
            cx, cy = xi * PX * SS, yi * PX * SS
            d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=alpha)

    def poly(self, pts, closed=False, **kw):
        pts = list(pts)
        if closed:
            pts = pts + [pts[0]]
        self.stroke(pts, **kw)

    def box(self, x0, y0, x1, y1, r=2.5, **kw):
        """A hand-drawn rounded box, started at the top left and overshooting the close a little."""
        pts = []
        for (cx, cy, a0) in ((x1 - r, y0 + r, -90), (x1 - r, y1 - r, 0), (x0 + r, y1 - r, 90), (x0 + r, y0 + r, 180)):
            for j in range(7):
                a = math.radians(a0 + 90 * j / 6)
                pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
        pts = [(x0 + r, y0 - 0.15)] + pts + [(x0 + r + 3.0, y0 + 0.25)]
        self.stroke(pts, **kw)

    def arrow(self, pts, head=3.2, **kw):
        self.stroke(pts, **kw)
        (ax, ay), (bx, by) = pts[-2], pts[-1]
        a = math.atan2(by - ay, bx - ax)
        for s in (-1, 1):
            h = a + math.pi + s * math.radians(26)
            self.stroke([(bx + head * math.cos(h), by + head * math.sin(h)), (bx, by)], taper=0.4,
                        **{k: v for k, v in kw.items() if k != 'taper'})

    def dashed(self, p0, p1, dash=2.2, gap=1.8, **kw):
        p0, p1 = np.asarray(p0, float), np.asarray(p1, float)
        L = np.linalg.norm(p1 - p0)
        u = (p1 - p0) / L
        t = 0.0
        while t < L:
            self.stroke([p0 + u * t, p0 + u * min(L, t + dash)], taper=0.35, **kw)
            t += dash + gap

    def circle(self, cx, cy, r, start=-60, sweep=380, **kw):
        pts = [(cx + r * math.cos(math.radians(start + sweep * j / 48)) * (1 + 0.03 * math.sin(j * 0.4)),
                cy + r * math.sin(math.radians(start + sweep * j / 48)) * (1 - 0.02 * math.cos(j * 0.3)))
               for j in range(49)]
        self.stroke(pts, **kw)

    def masks(self):
        out = {}
        for k, im in self.layers.items():
            im = im.filter(ImageFilter.GaussianBlur(0.9 * SS)).resize((W, H), Image.LANCZOS)
            out[k] = np.asarray(im, np.float32) / 255.0
        return out


def left_page(p):
    # three boxes in a row: idea, build, measure
    bw, bh, y0 = 30.0, 22.0, 58.0
    xs = [16.0, 60.0, 104.0]
    for i, x in enumerate(xs):
        p.box(x, y0 + (0.6 if i == 1 else -0.4), x + bw, y0 + bh, width=2.4)
    cx = [x + bw / 2 for x in xs]
    cy = y0 + bh / 2
    p.circle(cx[0], cy, 5.2, width=2.0)
    p.poly([(cx[1] - 6.0, cy + 4.5), (cx[1], cy - 5.5), (cx[1] + 6.2, cy + 4.6), (cx[1] - 6.4, cy + 4.4)], width=2.0,
           taper=0.12)
    for j, hh in enumerate((4.0, 7.0, 10.5)):
        bx = cx[2] - 6.0 + j * 5.0
        p.poly([(bx, cy + 5.5), (bx, cy + 5.5 - hh), (bx + 3.0, cy + 5.5 - hh), (bx + 3.0, cy + 5.5)], width=1.7,
               taper=0.1)
    p.stroke([(cx[2] - 8.5, cy + 5.8), (cx[2] + 9.0, cy + 5.6)], width=1.6)
    for a, b in ((0, 1), (1, 2)):
        p.arrow([(xs[a] + bw + 2.0, cy + 0.3), (xs[a] + bw + 6.0, cy - 0.3), (xs[b] - 2.5, cy + 0.2)], width=2.2)
    # down from the measurement to a check
    dx, dy = 104.0, 112.0
    p.arrow([(cx[2] + 0.5, y0 + bh + 2.5), (cx[2] - 0.5, y0 + bh + 14.0), (cx[2], dy - 3.0)], width=2.2)
    p.box(dx, dy, dx + bw, dy + bh, width=2.4)
    p.stroke([(dx + 9.0, dy + 11.5), (dx + 13.5, dy + 16.5), (dx + 22.5, dy + 5.0)], width=2.6, ink='violet',
             taper=0.2)
    # the loop: from the check back round to the idea, in violet
    loop = []
    for j in range(61):
        t = j / 60
        x = dx - 2.5 + (cx[0] - (dx - 2.5)) * t
        y = dy + bh * 0.55 + 18.0 * math.sin(math.pi * t) ** 0.8 - (dy + bh * 0.55 - (y0 + bh + 3.0)) * t ** 2.2
        loop.append((x, y))
    p.arrow(loop, width=2.4, ink='violet', head=3.6)
    # a short underline under the row, and small ticks on the plan's margin
    p.stroke([(16.0, 33.0), (62.0, 32.4)], width=2.0)
    p.stroke([(16.0, 37.0), (40.0, 36.8)], width=1.6)
    for k in range(3):
        yy = 168.0 + k * 9.0
        p.box(18.0, yy, 23.0, yy + 5.0, r=0.8, width=1.6)
        p.stroke([(29.0, yy + 2.8), (52.0 + 9.0 * ((k * 5) % 3), yy + 2.4)], width=1.5, wobble=0.2)
        if k == 0:
            p.stroke([(18.8, yy + 2.4), (20.4, yy + 4.4), (24.6, yy - 1.2)], width=1.9, ink='violet', taper=0.2)


def right_page(p):
    ox = 148.0
    x0, y0, x1, y1 = ox + 20.0, 44.0, ox + 136.0, 182.0
    p.arrow([(x0, y1 + 2.0), (x0 - 0.3, (y0 + y1) / 2), (x0 + 0.2, y0)], width=2.4, head=3.4)
    p.arrow([(x0 - 2.0, y1), ((x0 + x1) / 2, y1 + 0.4), (x1, y1 - 0.2)], width=2.4, head=3.4)

    def f(t):
        s = lambda c, k: 1 / (1 + math.exp(-k * (t - c)))
        return 0.07 + 0.16 * s(0.14, 26) + 0.27 * s(0.47, 22) + 0.40 * s(0.80, 20)

    def P(t):
        return (x0 + 6.0 + (x1 - x0 - 16.0) * t, y1 - 4.0 - (y1 - y0 - 18.0) * f(t))
    p.stroke([P(j / 200) for j in range(201)], width=3.2, taper=0.06)
    # the aim: a dashed line across the top
    p.dashed((x0 + 4.0, y0 + 10.0), (x1 - 6.0, y0 + 10.0), width=1.5)
    for n, t in enumerate((0.07, 0.38, 0.71)):
        x, y = P(t)
        p.circle(x, y, 4.6, width=2.2, ink='violet', start=-40 - 30 * n)
        p.dashed((x, y + 6.0), (x, y1 - 2.5), width=1.4)
        for m in range(n + 1):
            tx = x - 1.6 * n + 3.2 * m
            p.stroke([(tx + 0.3, y1 + 4.5), (tx - 0.2, y1 + 9.5)], width=1.8, taper=0.3)
    # a small sketch box in the lower margin: two boxes joined, an arrow out
    p.box(ox + 24.0, 196.0, ox + 40.0, 204.0, r=1.4, width=1.8)
    p.box(ox + 52.0, 196.0, ox + 68.0, 204.0, r=1.4, width=1.8)
    p.arrow([(ox + 41.5, 200.0), (ox + 50.5, 200.2)], width=1.6, head=2.4)


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(WORKSPACE, 'home', '_dev', 'scenes', 'set-a', 'tex')
    os.makedirs(out, exist_ok=True)
    rng = np.random.default_rng(23)
    paper = np.empty((H, W, 3), np.float32)
    paper[:] = PAPER
    grain = fbm(H, W, rng, [2, 8, 40, 300], [0.9, 1.0, 1.2, 2.4])
    paper += grain[..., None] * np.array([1.0, 1.0, 1.05], np.float32)
    # the gutter: the pages darken a little where they dive into the spine
    x = (np.arange(W) - W / 2) / (W / 2)
    paper *= (1 - 0.10 * np.exp(-(x / 0.035) ** 2) - 0.04 * np.exp(-(x / 0.12) ** 2))[None, :, None]
    # dot grid, 5 mm, stopping 6 mm short of the gutter and the edges
    dots = Image.new('L', (W, H), 0)
    dd = ImageDraw.Draw(dots)
    for page in (0, 1):
        for i in range(29):
            for j in range(41):
                xm = page * 148.0 + 4.0 + i * 5.0
                ym = 5.0 + j * 5.0
                if abs(xm - 148.0) < 6.0 or xm > 292.0 or xm < 4.0:
                    continue
                cx, cy = xm * PX, ym * PX
                dd.ellipse([cx - 2.6, cy - 2.6, cx + 2.6, cy + 2.6], fill=255)
    dm = np.asarray(dots.filter(ImageFilter.GaussianBlur(0.6)), np.float32)[..., None] / 255.0
    paper = paper * (1 - 0.55 * dm) + np.array([140, 138, 156], np.float32) * 0.55 * dm
    p = Pen(5)
    left_page(p)
    right_page(p)
    m = p.masks()
    for k, col in (('ink', INK), ('violet', VIOLET)):
        a = m[k][..., None] * 0.92
        # ink pools a little darker where the stroke is dense
        paper = paper * (1 - a) + col * a
    paper = np.clip(paper, 0, 255).astype(np.uint8)
    Image.fromarray(paper, 'RGB').save(os.path.join(out, 'notebook_spread.png'))
    print('wrote', os.path.join(out, 'notebook_spread.png'))


if __name__ == '__main__':
    main()
