"""The underpainting for the Shanghai painting: a colour study of the scene, drawn in numpy and Pillow.

Night over Shanghai from high above the Huangpu at the south end of the Bund, looking downriver to the bend. The
Bund's old stone buildings run along the near (left) bank from the foot of the picture towards the bend, lit from
below: rusticated ground floors, rows of pilasters and arched windows, cornices, attics, mansard roofs and cupolas,
the domed bank and the clock tower of the Customs House in the middle, the green pyramid roof and the Chinese roof
of the bank beside it further on. The bank curves a little to the right as it goes, as the real one does, so the far
buildings turn towards us and close the view up the river. Across the water, on the far (right) bank, the Oriental
Pearl Tower stands at the tip of Lujiazui with three towers beside it: a stepped pagoda-like tower, a tower with an
opening at the top and a tall twisting tower. Behind the Bund, the old city's rooftops lie dark under the sky,
calm, behind the page's words. Long broken reflections on the water; one small boat.

The picture is composed for the page: the words cover about the left half of a laptop's window, down to nearly its
foot (LAYOUTS 'text'), so everything detailed is right of it or below it.

build(layout_name) returns a dict for the painter:
  rgb     H x W x 3 float32 colour study (display sRGB, 0..1)
  label   H x W uint8 region (SKY, WATER, ...), chooses the brush style
  angle   H x W float32 preferred stroke direction (radians, image x right / y down) and
  angle_w H x W float32 its weight (0 = let the picture's own edges decide)
  detail  H x W float32 0..1, where small careful strokes are wanted
  dabs    list of small light strokes (windows, lamps, stars, reflections) painted last
  cov     soft coverage of the regions whose strokes stay inside them

Everything is drawn from code; nothing is loaded from disk. All randomness comes from a seeded generator.
"""
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
from scipy.spatial import ConvexHull

import props

SKY, WATER, FAR, PUDONG, TOWER, BUND, GROUND, PUXI, BOAT = range(9)

# ------------------------------------------------------------------------------------------------
# layouts: each crop is composed for its own shape (a pinhole camera level with the horizon)
# ------------------------------------------------------------------------------------------------
LAYOUTS = {
    'desktop': dict(
        W=2400, H=1500, f=3000.0, cx=1700.0, yh=930.0, eh=150.0,
        text=(0.50, 0.88),            # the words' box on a laptop: x < 50%, y < 88% stays calm
        # the near bank: its water edge Xw metres left of the camera at t = 0, where it is Z0 metres ahead; it turns
        # right by kappa radians a metre; buildings are drawn for t in this range
        bank=dict(Xw=122.0, Z0=1000.0, phi0=0.0, kappa=0.00008, t=(-420.0, 2640.0), bend=(1480.0, 2300.0, 1.25)),
        tip=(1772.0, 1950.0),         # the far bank's tip: screen x, depth
        right=(1380.0,),              # depth of the far bank where it leaves the right edge
        pearl=(0.751, 2000.0), jinmao=(0.826, 2550.0), swfc=(0.880, 2700.0), shanghai=(0.942, 2600.0),
        boat=(140.0, 1300.0, 0.18),   # world X, Z, heading (radians from +Z towards +X)
        glow=(0.80, 0.22, 260.0),     # city glow: centre x, half-width (fractions of W), height in px
        far_cap=10.0,                 # how far the old city may rise above the horizon inside the words' box
        seed=20261202,
    ),
    'phone': dict(
        W=1080, H=1920, f=1800.0, cx=560.0, yh=1340.0, eh=200.0,
        text=(1.0, 0.55),             # the column covers the top; every landmark stays in the right 80%
        bank=dict(Xw=76.0, Z0=885.0, phi0=0.0, kappa=0.00008, t=(-300.0, 2640.0), bend=(1480.0, 2300.0, 1.25)),
        tip=(632.0, 1450.0),
        right=(1100.0,),
        pearl=(0.625, 1500.0), jinmao=(0.745, 2200.0), swfc=(0.835, 2300.0), shanghai=(0.932, 2100.0),
        boat=(90.0, 1120.0, 0.15),
        glow=(0.74, 0.32, 210.0),
        far_cap=40.0,
        seed=20261203,
    ),
}


def C(h, k=1.0):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)], np.float32) * k


def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def noise(rng, h, w, cy, cx):
    """Smooth value noise, roughly zero mean and unit spread, with feature size cy x cx pixels."""
    gh, gw = int(np.ceil(h / cy)) + 4, int(np.ceil(w / cx)) + 4
    g = rng.standard_normal((gh, gw)).astype(np.float32)
    z = ndi.zoom(g, (cy, cx), order=3, prefilter=False)
    oy, ox = int(cy), int(cx)
    z = z[oy:oy + h, ox:ox + w]
    return (z - z.mean()) / (z.std() + 1e-6)


def fbm(rng, h, w, cy, cx, octaves=3, gain=0.5):
    out = np.zeros((h, w), np.float32)
    a, tot = 1.0, 0.0
    for _ in range(octaves):
        out += a * noise(rng, h, w, max(cy, 1.0), max(cx, 1.0))
        tot += a
        a *= gain
        cy, cx = cy / 2, cx / 2
    return out / tot


class Field:
    """A smooth noise field over the picture, sampled bilinearly at any (y, x): the study's paint is never flat."""

    def __init__(self, rng, W, H, cy, cx, octaves=3):
        self.k = 2
        self.a = fbm(rng, H // self.k + 4, W // self.k + 4, cy / self.k, cx / self.k, octaves)

    def __call__(self, yy, xx):
        return ndi.map_coordinates(self.a, [np.broadcast_to(yy / self.k, np.broadcast(yy, xx).shape).ravel(),
                                            np.broadcast_to(xx / self.k, np.broadcast(yy, xx).shape).ravel()],
                                   order=1, mode='nearest').reshape(np.broadcast(yy, xx).shape)


# ------------------------------------------------------------------------------------------------
# camera and canvas
# ------------------------------------------------------------------------------------------------
class Cam:
    def __init__(self, L, refl=False):
        self.f, self.cx, self.yh, self.eh = L['f'], L['cx'], L['yh'], L['eh']
        self.refl = refl

    def p(self, X, Y, Z):
        Y = -Y if self.refl else Y
        return (self.cx + self.f * X / Z, self.yh + self.f * (self.eh - Y) / Z)

    def scale(self, Z):
        return self.f / Z

    def base(self, Z):
        return self.yh + self.f * self.eh / Z

    def unx(self, x, Z):
        """World X of screen column x at depth Z."""
        return (x - self.cx) * Z / self.f


class Canvas:
    """A supersampled drawing surface in 1x pixel units. The reflection canvas keeps colour and coverage only."""

    def __init__(self, W, H, ss, refl=False):
        self.W, self.H, self.ss, self.refl = W, H, ss, refl
        self.h, self.w = H * ss, W * ss
        self.rgb = np.zeros((self.h, self.w, 3), np.float32)
        self.dabs = []
        if refl:
            self.alpha = np.zeros((self.h, self.w), np.float32)
        else:
            self.lab = np.zeros((self.h, self.w), np.uint8)
            self.ang = np.zeros((self.h, self.w), np.float32)
            self.angw = np.zeros((self.h, self.w), np.float32)
            self.det = np.zeros((self.h, self.w), np.float32)
            self.oid = np.zeros((self.h, self.w), np.int32)
        self.cur = 0
        self.role = None      # the role given to dabs that name none (set while drawing windows)
        self.sk = []          # the sketch: outlines recorded while drawing (sketch.py draws them in chalk)
        self.anchors = {}     # named points the moving layer needs (the lamps, the Pearl Tower's spheres, crowns)

    def line(self, pts, w=1.0, kind='outline', closed=False, oid=True):
        """Record an outline for the sketch: kept where this object shows (oid), or always (oid=False)."""
        if self.refl or len(pts) < 2:
            return
        self.sk.append(dict(pts=[(float(x), float(y)) for x, y in pts], w=float(w), kind=kind, closed=closed,
                            oid=self.cur if oid else None))

    def begin(self):
        """Start a new object: its lights are kept only where it is not hidden by something nearer."""
        self.cur += 1

    def bbox(self, xs, ys):
        s = self.ss
        x0 = max(0, int(np.floor(min(xs) * s)) - 1)
        x1 = min(self.w, int(np.ceil(max(xs) * s)) + 2)
        y0 = max(0, int(np.floor(min(ys) * s)) - 1)
        y1 = min(self.h, int(np.ceil(max(ys) * s)) + 2)
        if x1 <= x0 or y1 <= y0:
            return None
        return x0, x1, y0, y1

    def grid(self, x0, x1, y0, y1):
        ys = (np.arange(y0, y1, dtype=np.float32) + 0.5) / self.ss
        xs = (np.arange(x0, x1, dtype=np.float32) + 0.5) / self.ss
        return ys[:, None], xs[None, :]

    def poly(self, pts, col, lab=None, ang=None, angw=0.0, det=None, a=1.0):
        pts = [(float(x), float(y)) for x, y in pts]
        if len(pts) < 3:
            return
        xs, ys = [p[0] for p in pts], [p[1] for p in pts]
        if max(xs) < -50 or min(xs) > self.W + 50 or max(ys) < -50 or min(ys) > self.H + 50:
            return
        b = self.bbox(xs, ys)
        if b is None:
            return
        x0, x1, y0, y1 = b
        m = Image.new('L', (x1 - x0, y1 - y0), 0)
        ImageDraw.Draw(m).polygon([(x * self.ss - x0, y * self.ss - y0) for x, y in pts], fill=255)
        m = np.asarray(m, np.float32) * (a / 255.0)
        if m.max() <= 0:
            return
        self.apply(x0, x1, y0, y1, m, col, lab, ang, angw, det)

    def ellipse(self, cx, cy, rx, ry, col, n=40, **kw):
        t = np.linspace(0, 2 * np.pi, n, endpoint=False)
        self.poly(list(zip(cx + rx * np.cos(t), cy + ry * np.sin(t))), col, **kw)

    def apply(self, x0, x1, y0, y1, m, col, lab=None, ang=None, angw=0.0, det=None):
        if callable(col):
            yy, xx = self.grid(x0, x1, y0, y1)
            c = np.asarray(col(yy, xx), np.float32)
        else:
            c = np.asarray(col, np.float32)
        sl = (slice(y0, y1), slice(x0, x1))
        rgb = self.rgb[sl]
        rgb += m[..., None] * (c - rgb)
        if self.refl:
            al = self.alpha[sl]
            al += m * (1 - al)
            return
        hard = m > 0.5
        self.oid[sl][hard] = self.cur
        if lab is not None:
            self.lab[sl][hard] = lab
        if ang is not None:
            self.ang[sl][hard] = ang
            self.angw[sl][hard] = angw
        if det is not None:
            self.det[sl][hard] = det

    def dab(self, x, y, length, width, ang, col, alpha=1.0, Z=None, only=None, kind='light', role=None):
        """A light stroke painted at the very end. Z (depth) marks it as reflected in the water. role says what the
        light is (a window, a promenade lamp, ...) for the moving layer's data; the painter does not read it."""
        if self.refl:
            return
        self.dabs.append(dict(x=float(x), y=float(y), len=float(length), wd=float(width), ang=float(ang),
                              col=np.asarray(col, np.float32), a=float(alpha), Z=Z, only=only, kind=kind,
                              oid=self.cur, role=role or self.role))


# ------------------------------------------------------------------------------------------------
# palette
# ------------------------------------------------------------------------------------------------
P = dict(
    sky_top=C('#07071a'), sky_hi=C('#0c0b26'), sky_mid=C('#151233'), sky_low=C('#231b42'), sky_hor=C('#34254c'),
    glow=C('#3c2550'),
    cloud=C('#2a2350'),
    star=C('#d4dcff'),
    land=C('#0b0a18'), land_far=C('#1a1530'), roof_old=C('#16132a'), street=C('#2a2036'),
    tower_dark=C('#141530'), tower_mid=C('#1f1d40'), tower_far=C('#29234a'),
    win_warm=C('#ffcf86'), win_pale=C('#f1e6cf'), win_cool=C('#b9dcff'), win_teal=C('#7fe8c8'),
    # the Bund's stone, lit from below: pale, only a little warm (cool in the distance)
    stone=[C('#cfc3a8'), C('#c6bda9'), C('#c2b296'), C('#bcb3a6'), C('#d2c7b1'), C('#b5aa98')],
    stone_hi=C('#efe6d0'), shade=C('#4a4258'), shade_deep=C('#2a2438'), roof=C('#1b1828'), recess=C('#2a2232'),
    mansard=C('#2e2c40'), copper=C('#4f8f7a'), copper_dark=C('#21423e'), cn_roof=C('#2f5a5c'),
    cn_roof_dark=C('#173033'),
    pearl=C('#c564a8'), pearl_dark=C('#4a2152'), pearl_hi=C('#ffc4ea'), pearl_col=C('#a69ad0'),
    pearl_col_dark=C('#40386a'),
    gold=C('#d9b36a'), silver=C('#b9bfd8'), silver_dim=C('#6a6e92'),
    st_body=C('#1e2648'), st_line=C('#7fd8c8'),
    swfc_body=C('#262e5c'), swfc_line=C('#a9ccff'),
    water_far=C('#2a2148'), water_mid=C('#120f2a'), water_near=C('#08081a'),
    lamp=C('#ffe0a8'), lamp_pale=C('#f6efe0'), road=C('#16121f'), prom=C('#2b2533'), wall=C('#8a8090'),
    tree=C('#0d1220'),
)


def hazed(col, Z, k=0.10, far=6000.0):
    """Pull a colour towards the horizon sky by distance."""
    t = k * min(1.0, Z / far)
    return np.asarray(col, np.float32) * (1 - t) + P['sky_low'] * t


# ------------------------------------------------------------------------------------------------
# sky and water fields
# ------------------------------------------------------------------------------------------------
def sky_fn(L, rng):
    W, H, yh = L['W'], L['H'], L['yh']
    gx, gw, gh = L['glow'][0] * W, L['glow'][1] * W, L['glow'][2]
    mott = Field(rng, W, int(yh) + 8, 140, 300, 3)
    cl = Field(rng, W, int(yh) + 8, 70, 380, 4)
    tx, ty = L['text']

    def f(yy, xx):
        t = np.clip(yy / yh, 0, 1.0)
        c = (P['sky_top'] + (P['sky_hi'] - P['sky_top']) * smooth(0.0, 0.45, t)[..., None])
        c = c + (P['sky_mid'] - c) * smooth(0.35, 0.80, t)[..., None]
        c = c + (P['sky_low'] - c) * smooth(0.72, 0.95, t)[..., None]
        c = c + (P['sky_hor'] - c) * smooth(0.92, 1.0, t)[..., None]
        up = np.maximum(yh - yy, 0)
        g = np.exp(-((xx - gx) / gw) ** 2) * np.exp(-up / gh)
        c = c + g[..., None] * (P['glow'] - P['sky_low']) * 0.9
        c = c * (1 + 0.035 * mott(yy, xx)[..., None])
        # cloud banks lit from below by the city: on the right, faint in the words' box
        band = smooth(0.10, 0.24, t) * (1 - smooth(0.62, 0.86, t))
        side = 0.15 + 0.85 * smooth(tx * W * 0.85, tx * W * 1.3, xx)
        dens = np.clip((cl(yy, xx) - 0.35) * 1.4, 0, 1) * band * side
        lit = 0.45 + 0.55 * smooth(0.2, 0.7, t)
        c = c + (dens * lit)[..., None] * (P['cloud'] - c) * 0.75
        return c

    def dens_fn(yy, xx):
        # the cloud banks' density alone (0..1), for the page's occluder mask: where a cloud covers what flies behind
        t = np.clip(yy / yh, 0, 1.0)
        band = smooth(0.10, 0.24, t) * (1 - smooth(0.62, 0.86, t))
        side = 0.15 + 0.85 * smooth(tx * W * 0.85, tx * W * 1.3, xx)
        return np.clip((cl(yy, xx) - 0.35) * 1.4, 0, 1) * band * side
    f.dens = dens_fn
    return f


def water_fn(L, rng):
    W, H, yh = L['W'], L['H'], L['yh']
    rip = Field(rng, W, H, 2.4, 90, 2)
    rip2 = Field(rng, W, H, 6, 260, 2)
    big = Field(rng, W, H, 60, 300, 2)

    def f(yy, xx):
        t = np.clip((yy - yh) / (H - yh), 0, 1)
        c = P['water_far'] + (P['water_mid'] - P['water_far']) * smooth(0.0, 0.30, t)[..., None]
        c = c + (P['water_near'] - c) * smooth(0.25, 1.0, t)[..., None]
        r = (rip(yy, xx) * 0.6 + rip2(yy, xx) * 0.4) * (0.15 + 0.10 * t) + big(yy, xx) * 0.06
        return c * (1 + r[..., None])
    return f


# ------------------------------------------------------------------------------------------------
# geometry helpers
# ------------------------------------------------------------------------------------------------
def ccw(quad):
    area = sum(quad[i][0] * quad[(i + 1) % len(quad)][1] - quad[(i + 1) % len(quad)][0] * quad[i][1]
               for i in range(len(quad)))
    return quad if area > 0 else quad[::-1]


def quad_faces(cv, cam, quad, h, side_col, top_col, lab, det, ang=np.pi / 2, angw=0.08, base=0.0,
               face_cb=None):
    """An upright prism on a convex footprint [(X, Z)...] (counter-clockwise seen from above)."""
    n = len(quad)
    for i in range(n):
        a, b = quad[i], quad[(i + 1) % n]
        dx, dz = b[0] - a[0], b[1] - a[1]
        nx, nz = dz, -dx
        mx, mz = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
        if -mx * nx - mz * nz <= 0:
            continue
        pts = [cam.p(a[0], base, a[1]), cam.p(b[0], base, b[1]), cam.p(b[0], h, b[1]), cam.p(a[0], h, a[1])]
        col = side_col(i, nx, nz, pts) if callable(side_col) else side_col
        cv.poly(pts, col, lab=lab, det=det, ang=ang, angw=angw)
        if face_cb is not None:
            face_cb(i, a, b, nx, nz)
    if not cam.refl and top_col is not None:
        cv.poly([cam.p(q[0], h, q[1]) for q in quad], top_col, lab=lab, det=det)


def rect_quad(X0, Z0, w, d):
    """Axis-aligned footprint, counter-clockwise."""
    return [(X0, Z0), (X0 + w, Z0), (X0 + w, Z0 + d), (X0, Z0 + d)]


def light_dab(cv, rng, x, y, ln, wd, ang, col, a, Z, kind='light', role=None):
    """One lit window or light, never quite the same twice: its length, width, tilt and strength vary."""
    ln = ln * rng.uniform(0.75, 1.3)
    wd = wd * rng.uniform(0.8, 1.15)
    cv.dab(x + rng.normal(0, 0.25), y + rng.normal(0, 0.25), ln, wd, ang + rng.normal(0, 0.06),
           col * rng.uniform(0.78, 1.05), a * rng.uniform(0.6, 1.0), Z=Z, kind=kind, role=role)


def windows(cv, cam, a, b, h, Z_ref, rng, p_lit=0.12, floor=4.0, bay=3.6, v0=3.0, v1=None, cols=None,
            alpha=(0.55, 1.0)):
    """Lit windows on a face from a to b (world X, Z): a few floors lit in broken runs, the rest dark."""
    if cv.refl:
        return
    cols = cols if cols is not None else [P['win_warm']] * 3 + [P['win_pale']] * 2 + [P['win_cool']]
    ln = float(np.hypot(b[0] - a[0], b[1] - a[1]))
    if ln < 1:
        return
    ux, uz = (b[0] - a[0]) / ln, (b[1] - a[1]) / ln
    v1 = h - 2.0 if v1 is None else v1
    s = cam.scale(Z_ref)
    fl = max(floor, 3.4 / s)
    by = max(bay, 2.6 / s)
    nb = max(1, int(ln / by))
    v = v0
    while v < v1:
        # some floors are mostly lit (offices still working), most only here and there
        pf = p_lit * (3.5 if rng.random() < 0.12 else rng.uniform(0.2, 1.0))
        col_f = cols[int(rng.integers(len(cols)))]
        j = 0
        while j < nb:
            if rng.random() < pf:
                k = int(min(rng.integers(1, 5), nb - j))
                s0, s1 = (j + 0.2) * by, (j + k - 0.2) * by
                p0 = cam.p(a[0] + ux * s0, v, a[1] + uz * s0)
                p1 = cam.p(a[0] + ux * s1, v, a[1] + uz * s1)
                ang = np.arctan2(p1[1] - p0[1], p1[0] - p0[0])
                length = max(np.hypot(p1[0] - p0[0], p1[1] - p0[1]), 1.3)
                Zm = a[1] + uz * (s0 + s1) / 2
                wd = float(np.clip(0.5 * fl * cam.scale(Zm), 1.1, 3.6))
                col = col_f if rng.random() < 0.8 else cols[int(rng.integers(len(cols)))]
                light_dab(cv, rng, (p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, length + wd * 0.3, wd, ang, col,
                          float(rng.uniform(*alpha)), Zm, role='window')
                j += k + int(rng.integers(1, 3))
            else:
                j += 1
        v += fl


# ------------------------------------------------------------------------------------------------
# the far bank: Pudong, the Pearl Tower and the three towers
# ------------------------------------------------------------------------------------------------
class Flat:
    """A tower drawn as an upright flat facing the camera at depth Z: local (u, v) metres -> screen."""

    def __init__(self, cam, x, Z):
        self.cam, self.x0, self.Z = cam, x, Z
        self.s = cam.scale(Z)
        self.yb = cam.base(Z)

    def p(self, u, v):
        if self.cam.refl:
            return (self.x0 + u * self.s, self.yb + v * self.s)
        return (self.x0 + u * self.s, self.yb - v * self.s)

    def pts(self, uv):
        return [self.p(u, v) for u, v in uv]

    def uv(self, yy, xx):
        u = (xx - self.x0) / self.s
        v = (yy - self.yb) / self.s if self.cam.refl else (self.yb - yy) / self.s
        return u, v


def body_shade(F, lit, dark, ul, ur, v0, v1, edge=0.18, tex=None, k_tex=0.05):
    """An upright rounded body seen at night: lit from the left and from below, darker to the right and up."""
    lit, dark = np.asarray(lit, np.float32), np.asarray(dark, np.float32)

    def f(yy, xx):
        u, v = F.uv(yy, xx)
        w = np.maximum(ur(v) - ul(v), 1e-3) if callable(ul) else max(ur - ul, 1e-3)
        u0 = ul(v) if callable(ul) else ul
        q = np.clip((u - u0) / w, 0, 1)
        k = 0.15 + 0.85 * (1 - smooth(0.05, 0.95, q)) ** 1.2
        k = k * (1 - 0.25 * np.clip((v - v0) / max(v1 - v0, 1e-3), 0, 1))
        rim = np.exp(-(q / edge) ** 2) * 0.25
        c = dark + (lit - dark) * np.clip(k + rim, 0, 1.2)[..., None]
        if tex is not None:
            c = c * (1 + k_tex * tex(yy, xx)[..., None])
        return c
    return f


def sphere_fn(F, uc, vc, r, lit, dark, hi, tex=None):
    """A lit glass sphere: lighter towards the upper left, a bright rim of its own light, bands at its latitudes."""
    def f(yy, xx):
        u, v = F.uv(yy, xx)
        nu, nv = (u - uc) / r, (v - vc) / r
        rr = np.clip(nu * nu + nv * nv, 0, 1)
        k = np.clip(0.62 - 0.30 * nu + 0.25 * nv, 0, 1) * (1 - 0.45 * rr ** 2)
        c = dark + (lit - dark) * k[..., None]
        band = (np.exp(-(nv / 0.12) ** 2) + 0.6 * np.exp(-((nv - 0.45) / 0.08) ** 2) +
                0.6 * np.exp(-((nv + 0.45) / 0.08) ** 2)) * np.clip(1 - nu * nu, 0, 1)
        c = c + band[..., None] * (hi - c) * 0.32
        rim = smooth(0.70, 0.98, rr) * (1 - smooth(0.98, 1.0, rr))
        c = c + rim[..., None] * (hi - c) * 0.30
        if tex is not None:
            c = c * (1 + 0.06 * tex(yy, xx)[..., None])
        return c
    return f


def pearl_tower(cv, cam, x, Z, rng, tex):
    F = Flat(cam, x, Z)
    lab, det = TOWER, 1.0
    vert = np.pi / 2
    colL, colD = hazed(P['pearl_col'], Z), hazed(P['pearl_col_dark'], Z)
    sph, sphd, sphh = hazed(P['pearl'], Z), hazed(P['pearl_dark'], Z), hazed(P['pearl_hi'], Z)

    if not cam.refl:
        cv.anchors['pearl'] = dict(x0=F.x0, yb=F.yb, s=F.s, Z=Z, balls=[(0, 93, 25), (0, 272, 22.5), (0, 343, 7.5)] +
                                   [((-6.0, 6.0, 0.0, -6.0, 6.0)[i], vv, 5.4)
                                    for i, vv in enumerate((140, 163, 186, 209, 232))], top=468)

    def shaft(u0, u1, v0, v1, lit, dark, angw=0.5):
        cv.poly(F.pts([(u0, v0), (u1, v0), (u1, v1), (u0, v1)]),
                body_shade(F, lit, dark, u0, u1, v0, v1, tex=tex), lab=lab, det=det, ang=vert, angw=angw)
        cv.line(F.pts([(u0, v0), (u0, v1)]), 1.0)
        cv.line(F.pts([(u1, v0), (u1, v1)]), 0.8)

    def leg(uf, ut, vt, wf, wt, lit, dark):
        pts = [(uf - wf / 2, 0), (uf + wf / 2, 0), (ut + wt / 2, vt), (ut - wt / 2, vt)]
        cv.poly(F.pts(pts), body_shade(F, lit, dark, lambda v: uf + (ut - uf) * v / vt - wf / 2,
                                       lambda v: uf + (ut - uf) * v / vt + wf / 2, 0, vt, tex=tex),
                lab=lab, det=det)
        cv.line(F.pts([pts[0], pts[3]]), 0.9)
        cv.line(F.pts([pts[1], pts[2]]), 0.7)

    # the leg behind, then the three columns, then the two splayed legs in front
    leg(0.0, 0.0, 68, 7, 6, colD * 1.2, colD * 0.8)
    for uc, w, k in ((-11.5, 8.5, 1.0), (0.0, 7.5, 0.7), (11.5, 8.5, 0.85)):
        shaft(uc - w / 2, uc + w / 2, 0, 284, colL * k, colD * k)
    leg(-40, -12, 66, 8.5, 6, colL, colD)
    leg(40, 12, 66, 8.5, 6, colL * 0.85, colD)

    def ball(uc, vc, r, bright=1.0, lights=0):
        n = max(28, int(r * F.s * 1.4))
        t = np.linspace(0, 2 * np.pi, n, endpoint=False)
        cv.poly(F.pts(list(zip(uc + r * np.cos(t), vc + r * np.sin(t)))),
                sphere_fn(F, uc, vc, r, sph * bright, sphd, sphh, tex=tex), lab=lab, det=det)
        cv.line(F.pts(list(zip(uc + r * np.cos(t), vc + r * np.sin(t)))), 1.0 if r > 10 else 0.7, closed=True)
        if lights and not cam.refl:
            # its lights: scattered points over the lit face, thicker along three latitudes, never a grid
            for _ in range(lights):
                la = rng.choice([0.0, 0.45, -0.45, rng.uniform(-1.1, 1.1)], p=[0.3, 0.2, 0.2, 0.3])
                la = la + rng.normal(0, 0.05)
                lo = rng.uniform(-1.35, 1.35)
                uu, vv = uc + r * np.cos(la) * np.sin(lo), vc + r * np.sin(la)
                px, py = F.p(uu, vv)
                fade = np.cos(lo) * np.cos(la)
                light_dab(cv, rng, px, py, max(1.3, 0.8 * F.s * 1.5), max(1.2, 0.8 * F.s), rng.uniform(0, np.pi),
                          P['pearl_hi'], 0.25 + 0.55 * fade, Z, role='pearl_ball')

    ball(0, 93, 25, lights=46)
    for i, vv in enumerate((140, 163, 186, 209, 232)):
        ball((-6.0, 6.0, 0.0, -6.0, 6.0)[i], vv, 5.4, bright=0.95)
    # the shaft above the upper sphere, drawn before it so the sphere's rim stays whole
    shaft(-3.8, 3.8, 290, 338, colL, colD)
    ball(0, 272, 22.5, lights=40)
    ball(0, 343, 7.5, bright=1.05, lights=6)
    cv.poly(F.pts([(-2.6, 349), (2.6, 349), (0.6, 468), (-0.6, 468)]),
            body_shade(F, colL * 1.05, colD, -2.6, 2.6, 349, 468), lab=lab, det=det, ang=vert, angw=0.8)
    cv.line(F.pts([(-2.6, 349), (-0.4, 470)]), 0.8)
    # a construction line: the tower's axis, from below its foot to above its tip
    cv.line(F.pts([(0, -30), (0, 500)]), 0.45, kind='construct', oid=False)
    if not cam.refl:
        for vv in (360, 384, 410, 436, 460):
            px, py = F.p(0, vv)
            light_dab(cv, rng, px, py, 2.0, 1.7, 0, P['win_pale'], 0.75, Z, role='pearl_spire')
        # the columns' up-lights, a broken line on each lit edge
        for uc in (-15.0, 7.5):
            for vv in np.arange(126, 252, 9):
                if rng.random() < 0.75:
                    px, py = F.p(uc + rng.normal(0, 0.3), vv)
                    light_dab(cv, rng, px, py, 3.0 * F.s, max(1.1, 0.9 * F.s), np.pi / 2, P['pearl_hi'], 0.35, Z,
                              role='pearl_shaft')
    return F


def jinmao(cv, cam, x, Z, rng, tex):
    """The stepped tower: sixteen tiers, each shorter and narrower than the one below, a lit lip at every step."""
    F = Flat(cam, x, Z)
    lab, det = TOWER, 1.0
    body, bodyd = hazed(C('#232040'), Z), hazed(C('#100e22'), Z)
    lip, lipd = hazed(P['silver'], Z), hazed(P['silver_dim'], Z)
    hw, v, th = 27.0, 0.0, 74.0
    tiers = []
    while v + th < 336:
        tiers.append((v, v + th, hw))
        v += th
        hw *= 0.935
        th = max(th * 0.80, 8.0)
    for i, (v0, v1, w) in enumerate(tiers):
        w1 = w * 0.985
        cv.poly(F.pts([(-w, v0), (w, v0), (w1, v1), (-w1, v1)]),
                body_shade(F, body * 1.25, bodyd, -w, w, v0, v1, tex=tex), lab=lab, det=det, ang=np.pi / 2,
                angw=0.3)
        # the flared lip of the setback catches the light
        e = 1.6 + 0.4 * (i > 6)
        cv.poly(F.pts([(-w1 - e, v1 - 2.6), (w1 + e, v1 - 2.6), (w1 + e * 0.4, v1 + 0.4), (-w1 - e * 0.4, v1 + 0.4)]),
                lip if v1 > 140 else lipd, lab=lab, det=det, ang=0.0, angw=0.6)
        if not cam.refl:
            for vv in np.arange(v0 + 5, v1 - 4, max(4.0, 3.4 / F.s)):
                if rng.random() < 0.16:
                    u0 = rng.uniform(-w + 2, w - 6)
                    u1 = min(w - 2, u0 + rng.uniform(2, 10))
                    p0, p1 = F.p(u0, vv), F.p(u1, vv)
                    light_dab(cv, rng, (p0[0] + p1[0]) / 2, p0[1], p1[0] - p0[0] + 1, max(1.1, 1.4 * F.s), 0,
                              P['win_pale'] if rng.random() < 0.6 else P['win_cool'], rng.uniform(0.35, 0.7), Z,
                              role='window')
    left = []
    for v0, v1, w in tiers:
        left += [(-w, v0), (-w * 0.985, v1)]
    cv.line(F.pts(left + [(0, 421)] + [(-u, v) for u, v in left[::-1]]), 1.0)
    v = tiers[-1][1]
    w = tiers[-1][2]
    if not cam.refl:
        cv.anchors['jinmao'] = dict(x0=F.x0, yb=F.yb, s=F.s, Z=Z, crown=(0.0, v + 17.5), top=421.0)
    # the crown: narrowing rings, the one warm light of the far bank, and the spire
    gold = hazed(P['gold'], Z)
    for k in range(5):
        w2 = w * (0.80 - 0.05 * k)
        cv.poly(F.pts([(-w2, v), (w2, v), (w2 * 0.9, v + 7), (-w2 * 0.9, v + 7)]),
                gold * (0.85 + 0.1 * (k % 2)) if k < 3 else lip, lab=lab, det=det)
        v += 7
        w = w2
    cv.poly(F.pts([(-w * 0.7, v), (w * 0.7, v), (0.35, 421), (-0.35, 421)]), lip, lab=lab, det=det,
            ang=np.pi / 2, angw=0.8)
    return F


def swfc(cv, cam, x, Z, sky, rng, tex):
    """The tower with the opening: its sides taper in curves to a flat top, the opening cut through just below."""
    F = Flat(cam, x, Z)
    lab, det = TOWER, 1.0
    body, bodyd = hazed(P['swfc_body'], Z), hazed(C('#131735'), Z)
    line = hazed(P['swfc_line'], Z)
    H = 492.0
    vs = np.linspace(0, H, 40)
    t = vs / H
    hw = 29.0 - 13.0 * t ** 1.35
    left = list(zip(-hw, vs))
    right = list(zip(hw, vs))[::-1]
    cv.poly(F.pts(left + right), body_shade(F, body * 1.3, bodyd, lambda v: -(29 - 13 * np.clip(v / H, 0, 1) ** 1.35),
                                            lambda v: 29 - 13 * np.clip(v / H, 0, 1) ** 1.35, 0, H, tex=tex),
            lab=lab, det=det, ang=np.pi / 2, angw=0.5)
    cv.line(F.pts(left + right), 1.0)
    if not cam.refl:
        cv.anchors['swfc'] = dict(x0=F.x0, yb=F.yb, s=F.s, Z=Z, top=H, hole=(432.0, 484.0))
        # the shaded right side, for a quick hatch
        cv.line(F.pts([(u * 0.25, v) for u, v in right[::-1]] + right), 0.6, kind='shade', closed=True)
    # the opening: a trapezoid wider at the top, the sky seen through it
    a0, a1 = 432.0, 484.0
    ht0, ht1 = 29 - 13 * (a0 / H) ** 1.35, 29 - 13 * (a1 / H) ** 1.35
    hole = [(-ht0 * 0.46, a0), (ht0 * 0.46, a0), (ht1 * 0.80, a1), (-ht1 * 0.80, a1)]
    if not cam.refl:
        cv.poly(F.pts(hole), sky, lab=TOWER, det=det)
        cv.line(F.pts(hole), 0.8, closed=True)
        q = F.pts(hole)
        for i in range(4):
            q0, q1 = q[i], q[(i + 1) % 4]
            ln = np.hypot(q1[0] - q0[0], q1[1] - q0[1])
            cv.dab((q0[0] + q1[0]) / 2, (q0[1] + q1[1]) / 2, ln * 1.05, max(1.2, 1.2 * F.s),
                   np.arctan2(q1[1] - q0[1], q1[0] - q0[0]), line, 0.55, Z=Z, role='swfc_hole')
        # the two edges' light lines, broken, and a few lit floors
        for sgn in (-1, 1):
            for v0 in np.arange(30, 430, 22):
                if rng.random() < 0.7:
                    hv = 29 - 13 * (v0 / H) ** 1.35
                    q0 = F.p(sgn * hv * 0.94, v0)
                    light_dab(cv, rng, q0[0], q0[1] - 11 * F.s, 20 * F.s, max(1.1, 1.0 * F.s), np.pi / 2, line,
                              0.25 + 0.25 * rng.random(), Z, role='tower_line')
        for vv in np.arange(30, 430, max(4.0, 3.4 / F.s)):
            if rng.random() < 0.09:
                hv = 29 - 13 * (vv / H) ** 1.35
                u0 = rng.uniform(-hv + 2, hv * 0.4)
                u1 = u0 + rng.uniform(2, 9)
                p0, p1 = F.p(u0, vv), F.p(u1, vv)
                light_dab(cv, rng, (p0[0] + p1[0]) / 2, p0[1], p1[0] - p0[0] + 1, max(1.1, 1.3 * F.s), 0,
                          P['win_cool'], rng.uniform(0.3, 0.6), Z, role='window')
    else:
        cv.poly(F.pts(hole), P['water_far'], lab=TOWER, det=det, a=0.9)
    return F


def shanghai_tower(cv, cam, x, Z, rng, tex):
    """The twisting tower: it tapers in a soft curve, turns a third of a circle as it rises (its shaded side and the
    notch that runs up one edge wind round it) and ends in a crown that slants up to one side."""
    F = Flat(cam, x, Z)
    lab, det = TOWER, 1.0
    body, bodyd = hazed(P['st_body'], Z), hazed(C('#0f1330'), Z)
    line = hazed(P['st_line'], Z)
    Htop = 580.0
    vs = np.linspace(0, Htop, 64)
    t = vs / Htop
    hw = 37.0 * (1 - 0.47 * t ** 1.25) * (1 + 0.04 * np.sin(np.pi * t))
    c = 3.0 * np.sin(np.pi * t * 1.2)

    def hw_at(v):
        tt = np.clip(v / Htop, 0, 1)
        return 37.0 * (1 - 0.47 * tt ** 1.25) * (1 + 0.04 * np.sin(np.pi * tt))

    def c_at(v):
        return 3.0 * np.sin(np.pi * np.clip(v / Htop, 0, 1) * 1.2)
    left = list(zip(c - hw, vs))
    right = list(zip(c + hw, vs))
    # the crown: the parapet rises in a slant towards the right
    crown = [(c[-1] - hw[-1], Htop), (c[-1] - hw[-1] * 0.9, 597.0), (c[-1] + hw[-1] * 0.2, 614.0),
             (c[-1] + hw[-1] * 0.9, 632.0), (c[-1] + hw[-1], Htop)]
    outline = left + crown + right[::-1]

    def shade_fn(yy, xx):
        u, v = F.uv(yy, xx)
        vv = np.clip(v, 0, Htop)
        q = (u - (c_at(vv) - hw_at(vv))) / np.maximum(2 * hw_at(vv), 1e-3)
        # the light falls off across the curved face; the terminator winds round as it rises
        term = 0.30 + 0.45 * (vv / Htop)
        k = 1 - smooth(term - 0.25, term + 0.25, q)
        k = 0.18 + 0.82 * k * (1 - 0.2 * vv / Htop)
        cc = bodyd + (body * 1.35 - bodyd) * k[..., None]
        return cc * (1 + 0.05 * tex(yy, xx)[..., None])
    cv.poly(F.pts(outline), shade_fn, lab=lab, det=det, ang=np.pi / 2, angw=0.4)
    cv.line(F.pts(outline), 1.0)
    if not cam.refl:
        cv.anchors['shanghai'] = dict(x0=F.x0, yb=F.yb, s=F.s, Z=Z, top=632.0,
                                      crown=((c[-1] - hw[-1] * 0.9, 598.0), (c[-1] + hw[-1] * 0.88, 630.0)))
        cv.line(F.pts([(c[k] - hw[k] + 2 * hw[k] * (0.30 + 0.45 * vs[k] / Htop), vs[k]) for k in range(len(vs))] +
                      right[::-1]), 0.6, kind='shade', closed=True)
        cv.line(F.pts([(c[k], -20 + vs[k] * 1.12) for k in range(0, len(vs), 8)]), 0.4, kind='construct', oid=False)
        # the notch, a lit line winding up one edge
        ph = 0.22 + 0.62 * t
        useam = c - hw + 2 * hw * ph
        pts = [F.p(u, v) for u, v in zip(useam, vs)]
        for i in range(len(pts) - 1):
            if rng.random() < 0.15:
                continue
            q0, q1 = pts[i], pts[i + 1]
            ln = np.hypot(q1[0] - q0[0], q1[1] - q0[1])
            cv.dab((q0[0] + q1[0]) / 2, (q0[1] + q1[1]) / 2, ln * 1.15, max(1.2, 1.4 * F.s),
                   np.arctan2(q1[1] - q0[1], q1[0] - q0[0]), line, rng.uniform(0.35, 0.6), Z=Z, role='tower_line')
        # faint bands at the refuge floors, curved with the plan
        for vv in np.arange(66, Htop, 66):
            k = int(np.searchsorted(vs, vv))
            u0, u1 = c[k] - hw[k] * 0.92, c[k] + hw[k] * 0.92
            p0, pm, p1 = F.p(u0, vv), F.p((u0 + u1) / 2, vv - 1.2), F.p(u1, vv)
            for a_, b_ in ((p0, pm), (pm, p1)):
                cv.dab((a_[0] + b_[0]) / 2, (a_[1] + b_[1]) / 2, np.hypot(b_[0] - a_[0], b_[1] - a_[1]),
                       max(1.0, 1.0 * F.s), np.arctan2(b_[1] - a_[1], b_[0] - a_[0]), line * 0.8, 0.16, Z=Z)
        for vv in np.arange(20, Htop - 20, max(4.0, 3.4 / F.s)):
            if rng.random() < 0.07:
                k = int(np.searchsorted(vs, vv))
                u0 = rng.uniform(c[k] - hw[k] + 3, c[k] + hw[k] * 0.3)
                u1 = u0 + rng.uniform(2, 9)
                p0, p1 = F.p(u0, vv), F.p(u1, vv)
                light_dab(cv, rng, (p0[0] + p1[0]) / 2, p0[1], p1[0] - p0[0] + 1, max(1.1, 1.3 * F.s), 0,
                          P['win_pale'], rng.uniform(0.3, 0.55), Z, role='window')
        q0, q1 = F.p(c[-1] - hw[-1] * 0.9, 598), F.p(c[-1] + hw[-1] * 0.88, 630)
        cv.dab((q0[0] + q1[0]) / 2, (q0[1] + q1[1]) / 2, np.hypot(q1[0] - q0[0], q1[1] - q0[1]),
               max(1.4, 2.0 * F.s), np.arctan2(q1[1] - q0[1], q1[0] - q0[0]), line, 0.8, Z=Z, role='st_crown')
    return F


def generic_tower(cv, cam, x, Z, height, hw, rng, tex, style=0, det=0.55, dark=None, screen=None):
    F = Flat(cam, x, Z)
    body = hazed(dark if dark is not None else P['tower_mid'], Z, k=0.25) * rng.uniform(0.85, 1.12)
    bodyd = body * 0.66
    if style == 1:      # a slanted top
        top = [(-hw, height * 0.94), (hw, height)]
    elif style == 2:    # a setback crown
        top = [(-hw, height * 0.9), (-hw * 0.62, height * 0.9), (-hw * 0.62, height), (hw * 0.62, height),
               (hw * 0.62, height * 0.9), (hw, height * 0.9)]
    elif style == 3:    # a stepped top
        top = [(-hw, height * 0.86), (-hw * 0.7, height * 0.86), (-hw * 0.7, height * 0.94), (-hw * 0.4, height * 0.94),
               (-hw * 0.4, height), (hw * 0.4, height), (hw * 0.4, height * 0.94), (hw * 0.7, height * 0.94),
               (hw * 0.7, height * 0.86), (hw, height * 0.86)]
    else:
        top = [(-hw, height), (hw, height)]
    split = rng.uniform(-0.1, 0.5)
    if height * F.s > 70:
        cv.line(F.pts([(-hw, 0)] + top + [(hw, 0)]), 0.75)
    cv.poly(F.pts([(-hw, 0)] + top + [(hw, 0)]),
            body_shade(F, body * 1.15, bodyd, -hw, hw, 0, height, edge=0.1, tex=tex, k_tex=0.06), lab=TOWER,
            det=det, ang=np.pi / 2, angw=0.3)
    n0 = len(cv.dabs)
    quad = props.screen(cv, F, *screen) if screen is not None else None
    if not cam.refl:
        # each tower its own lights: warm offices, pale flats, a cool or teal outline here and there
        r = rng.random()
        cols = ([P['win_warm'], P['win_pale']] if r < 0.45 else [P['win_pale'], P['win_cool']] if r < 0.8
                else [P['win_teal'], P['win_cool']])
        p_lit = rng.uniform(0.04, 0.16)
        fl = max(4.0, 3.4 / F.s)
        for vv in np.arange(6 + rng.uniform(0, 3), height * 0.86 - 3, fl):
            pf = p_lit * (3.0 if rng.random() < 0.1 else rng.uniform(0.3, 1.2))
            u = -hw + rng.uniform(0.5, 3)
            while u < hw - 2:
                if rng.random() < pf:
                    u1 = min(hw - 1.2, u + rng.choice([1.6, 3.2, 3.2, 6.4, 9.6]))
                    p0, p1 = F.p(u, vv), F.p(u1, vv)
                    light_dab(cv, rng, (p0[0] + p1[0]) / 2, p0[1], p1[0] - p0[0] + 0.8, max(1.1, 1.3 * F.s), 0,
                              cols[int(rng.integers(len(cols)))], rng.uniform(0.25, 0.7), Z, role='window')
                    u = u1 + rng.uniform(1.5, 5)
                else:
                    u += rng.uniform(2, 6)
        if r > 0.85:
            # a lit outline up one edge
            for vv in np.arange(8, height * 0.85, 14):
                q = F.p(hw * 0.96, vv)
                light_dab(cv, rng, q[0], q[1] - 6 * F.s, 12 * F.s, max(1.0, 0.8 * F.s), np.pi / 2, cols[0], 0.3, Z,
                          role='tower_line')
        # a few more people working late (their own random draws: the rest of the picture keeps its choices)
        xr = getattr(cv, 'xr', None)
        if xr is not None and height * F.s > 40:
            for vv in np.arange(8 + xr.uniform(0, 3), height * 0.84 - 3, max(4.0, 3.4 / F.s)):
                if xr.random() < 0.10:
                    u = xr.uniform(-hw + 1, hw - 4)
                    u1 = min(hw - 1.2, u + xr.choice([1.6, 3.2, 3.2, 6.4]))
                    p0, p1 = F.p(u, vv), F.p(u1, vv)
                    light_dab(cv, xr, (p0[0] + p1[0]) / 2, p0[1], p1[0] - p0[0] + 0.8, max(1.1, 1.3 * F.s), 0,
                              cols[int(xr.integers(len(cols)))], xr.uniform(0.3, 0.7), Z, role='window')
        if quad is not None:
            props.clear_dabs(cv, quad, n0)
    return F


# ------------------------------------------------------------------------------------------------
# the near bank: the Bund
# ------------------------------------------------------------------------------------------------
class Bank:
    """The Bund's water edge (world X right, Z ahead): it runs away from the camera, curving gently to the right, and
    near its far end turns hard right, as the river does at the creek, so the far bank closes the view upriver.
    t runs along it (metres); off runs inland (left of the heading)."""

    def __init__(self, L):
        b = L['bank']
        self.trange = b['t']
        bend = b.get('bend', (1450.0, 2300.0, 1.25))
        ts = np.arange(-2600.0, 4000.0, 2.0)
        ph = b['phi0'] + b['kappa'] * ts + bend[2] * smooth(bend[0], bend[1], ts)
        dX, dZ = np.sin(ph) * 2.0, np.cos(ph) * 2.0
        X, Z = np.cumsum(dX), np.cumsum(dZ)
        i0 = int(np.searchsorted(ts, 0.0))
        self.ts, self.ph = ts, ph
        self.X = X - X[i0] - b['Xw']
        self.Z = Z - Z[i0] + b['Z0']

    def phi(self, t):
        return float(np.interp(t, self.ts, self.ph))

    def c(self, t):
        return float(np.interp(t, self.ts, self.X)), float(np.interp(t, self.ts, self.Z))

    def w(self, t, off=0.0):
        X, Z = self.c(t)
        ph = self.phi(t)
        return (X - off * np.cos(ph), Z + off * np.sin(ph))

    def river(self, t):
        """The unit normal towards the river at t."""
        ph = self.phi(t)
        return (np.cos(ph), -np.sin(ph))

    def t_at_Z(self, Z):
        m = self.ts < 1400
        return float(np.interp(Z, self.Z[m], self.ts[m]))


SHORE = 5200.0  # how far off the shore beyond the bend is (metres)
FACADE = 50.0   # metres from the water's edge to the facades: the promenade, the flood wall, the road

# The Bund's buildings from the south (near) end: t, width along the bank, cornice height, depth, kind. The real
# ones are spaced a little closer than this; the kinds follow their rooflines (README.md).
BUND_ROW = [
    dict(t=-400, w=70, h=20, d=44, kind='low'), dict(t=-326, w=64, h=24, d=44, kind='mansard'),
    dict(t=-258, w=58, h=19, d=40, kind='low'), dict(t=-196, w=70, h=23, d=46, kind='attic'),
    dict(t=-122, w=58, h=18, d=40, kind='low'),
    dict(t=0, w=74, h=36, d=56, kind='asia'),
    dict(t=78, w=44, h=29, d=46, kind='club'),
    dict(t=126, w=46, h=32, d=48, kind='three'),
    dict(t=176, w=36, h=27, d=44, kind='mansard'),
    dict(t=216, w=34, h=23, d=40, kind='turrets'),
    dict(t=254, w=40, h=27, d=44, kind='attic'),
    dict(t=298, w=100, h=30, d=74, kind='hsbc'),
    dict(t=402, w=56, h=35, d=60, kind='customs'),
    dict(t=462, w=50, h=34, d=50, kind='deco'),
    dict(t=516, w=40, h=26, d=44, kind='attic'),
    dict(t=560, w=34, h=24, d=42, kind='plain'),
    dict(t=598, w=46, h=35, d=48, kind='twin'),
    dict(t=648, w=30, h=26, d=40, kind='plain'),
    dict(t=682, w=40, h=29, d=44, kind='turrets'),
    dict(t=726, w=60, h=44, d=56, kind='peace'),
    dict(t=790, w=56, h=50, d=56, kind='boc'),
    dict(t=850, w=44, h=30, d=46, kind='attic'),
    dict(t=898, w=50, h=27, d=46, kind='plain'),
    dict(t=952, w=56, h=30, d=48, kind='mansard'),
    dict(t=1012, w=60, h=26, d=46, kind='attic'),
    dict(t=1076, w=70, h=28, d=50, kind='plain'),
    dict(t=1150, w=60, h=24, d=44, kind='mansard'),
    dict(t=1214, w=80, h=27, d=50, kind='attic'),
    dict(t=1298, w=90, h=24, d=50, kind='plain'),
    dict(t=1392, w=100, h=26, d=50, kind='attic'),
]
# Beyond the creek the bank turns and runs off to the right: lower, plainer blocks, far off and hazed.
NORTH_ROW = [dict(t=t, w=w, h=h, d=46, kind='low') for t, w, h in (
    (1610, 70, 22), (1690, 60, 30), (1760, 90, 20), (1860, 70, 26), (1940, 80, 18), (2030, 100, 24),
    (2140, 90, 20), (2240, 120, 22), (2370, 110, 18), (2490, 140, 20))]


def stone_col(rng, Z):
    """This building's stone: pale, a little warmer or greyer than its neighbours, cooler with distance."""
    s = P['stone'][int(rng.integers(len(P['stone'])))] * float(rng.uniform(0.88, 1.03))
    return s


class Face:
    """An upright face from a to b (world X, Z), seen through the camera: (s along it, v up) -> screen."""

    def __init__(self, cam, a, b):
        self.cam, self.a, self.b = cam, a, b
        self.ln = float(np.hypot(b[0] - a[0], b[1] - a[1]))
        self.ux, self.uz = (b[0] - a[0]) / max(self.ln, 1e-6), (b[1] - a[1]) / max(self.ln, 1e-6)

    def p(self, s, v):
        return self.cam.p(self.a[0] + self.ux * s, v, self.a[1] + self.uz * s)

    def quad(self, s0, s1, v0, v1):
        return [self.p(s0, v0), self.p(s1, v0), self.p(s1, v1), self.p(s0, v1)]

    def Z(self, s):
        return self.a[1] + self.uz * s

    def px(self, ds, s=None):
        """How many pixels ds metres along the face span, around s."""
        s = self.ln / 2 if s is None else s
        p0, p1 = self.p(s, 10), self.p(min(self.ln, s + ds), 10)
        return float(np.hypot(p1[0] - p0[0], p1[1] - p0[1]))

    def vpx(self, dv, s=None):
        s = self.ln / 2 if s is None else s
        return dv * self.cam.scale(self.Z(s))

    def grad(self, lo, hi, h, tex=None, k_tex=0.07):
        """Colour for the face: lo at its foot (the floodlights are below), hi at height h, a little mottled."""
        pts = [self.p(0, 0), self.p(self.ln, 0), self.p(self.ln, h), self.p(0, h)]
        (xa, ya), (xb, yb), (xb2, yb2), (xa2, ya2) = pts
        lo, hi = np.asarray(lo, np.float32), np.asarray(hi, np.float32)

        def f(yy, xx):
            t = np.clip((xx - xa) / (xb - xa if abs(xb - xa) > 1e-3 else 1e-3), 0, 1)
            y0 = ya + (yb - ya) * t
            y1 = ya2 + (yb2 - ya2) * t
            v = np.clip((y0 - yy) / np.maximum(y0 - y1, 1e-3), 0, 1.4)
            c = lo + (hi - lo) * (v ** 0.8)[..., None]
            if tex is not None:
                c = c * (1 + k_tex * tex(yy, xx)[..., None])
            return c
        return f


def facade(cv, cam, F, h, spec, stone, Zm, rng, tex, shade=False):
    """The river face of one Bund building: floodlit stone, a rusticated base, a string course, bays of pilasters
    and windows (arched on the top floor and in the base), a central portico on the banks, the cornice. With shade,
    the same face turned away from the floodlights."""
    det = 1.0
    if shade:
        sd = P['shade_deep']
        lit_lo = hazed(sd * 0.80 + stone * 0.24, Zm, k=0.30, far=2600)
        lit_hi = hazed(sd * 0.85 + stone * 0.10, Zm, k=0.30, far=2600)
        hi = hazed(sd * 0.6 + stone * 0.42, Zm, k=0.30, far=2600)
        dark = hazed(sd * 0.55, Zm, k=0.2, far=2600)
    else:
        lit_lo = hazed(stone * 1.02, Zm, k=0.30, far=2600)
        lit_hi = hazed(stone * 0.64, Zm, k=0.30, far=2600)
        hi = hazed(P['stone_hi'], Zm, k=0.30, far=2600)
        dark = hazed(P['shade_deep'], Zm, k=0.2, far=2600)
    rec = dark * 0.85 + lit_hi * 0.15
    cv.poly(F.quad(0, F.ln, 0, h), F.grad(lit_lo, lit_hi, h, tex), lab=BUND, det=det, ang=np.pi / 2, angw=0.15)
    cv.line(F.quad(0, F.ln, 0, h), 1.0 if not shade else 0.85, closed=True)
    if shade:
        cv.line(F.quad(0, F.ln, 0, h), 0.6, kind='shade', closed=True)
    if cam.refl:
        return
    bay_m = spec.get('bay', 4.6)
    nb = max(2, int(round(F.ln / bay_m)))
    bw = F.ln / nb
    bay_px = F.px(bw)
    fh = spec.get('fh', 4.4)
    base_h = spec.get('base', 8.6 if h > 26 else 4.6)
    vpx = F.vpx(1.0)
    floors = int((h - base_h - 1.8) / fh)
    top_v = base_h + floors * fh

    def band(v0, v1, col, a=1.0, s0=0.0, s1=None):
        cv.poly(F.quad(s0, F.ln if s1 is None else s1, v0, v1), col, lab=BUND, det=det, ang=0.0, angw=0.4, a=a)

    # the rusticated base: grooves every course
    if vpx * 1.0 > 1.2:
        v = 1.0
        while v < base_h - 0.6:
            band(v, v + max(0.18, 0.7 / vpx), dark, a=0.55)
            v += 1.05
    else:
        band(0.0, base_h, lit_lo * 0.9, a=0.35)
    # the string course over it: a lit ledge, its shadow under it
    band(base_h - 0.5, base_h, dark, a=0.7)
    band(base_h, base_h + 0.8, hi * 0.95)
    cv.line([F.p(0, base_h), F.p(F.ln, base_h)], 0.55)
    portico = spec.get('portico')
    for j in range(nb):
        s0, s1 = j * bw, (j + 1) * bw
        in_portico = portico is not None and portico[0] <= (s0 + s1) / 2 / F.ln <= portico[1]
        if bay_px < 2.2:
            # too narrow to draw: a pilaster's lit edge and a dark slot, as stripes
            if j % 2 == 0:
                cv.poly(F.quad(s0, s0 + bw * 0.25, base_h + 1, h - 1.5), hi * 0.75, lab=BUND, det=det, a=0.45)
            cv.poly(F.quad(s0 + bw * 0.4, s0 + bw * 0.75, base_h + 1.2, top_v), rec, lab=BUND, det=det, a=0.5)
            if rng.random() < 0.06:
                pm = F.p((s0 + s1) / 2, base_h + fh * rng.integers(1, max(2, floors + 1)) - fh / 2)
                light_dab(cv, rng, pm[0], pm[1], max(1.4, fh * vpx * 0.5), 1.2, np.pi / 2, P['win_warm'], 0.5, Zm,
                          role='window')
            continue
        # the pilaster at the bay's edge: a lit shaft with a shadow beside it (a column on the portico)
        pw = bw * (0.22 if not in_portico else 0.34)
        v_top = top_v if not in_portico else min(h - 1.6, base_h + 3 * fh)
        cv.poly(F.quad(s0, s0 + pw, base_h + 0.8, v_top), hi * 0.82, lab=BUND, det=det, ang=np.pi / 2, angw=0.4)
        cv.poly(F.quad(s0 + pw, s0 + pw + bw * 0.12, base_h + 0.8, v_top), dark, lab=BUND, det=det, a=0.6)
        if in_portico:
            # the deep shade between the columns, a few windows far behind it
            cv.poly(F.quad(s0 + pw + bw * 0.12, s1, base_h + 0.8, v_top), dark, lab=BUND, det=det, a=0.75)
            if rng.random() < 0.3:
                pm = F.p((s0 + s1) / 2 + bw * 0.1, base_h + fh * 1.5)
                light_dab(cv, rng, pm[0], pm[1], max(1.4, fh * vpx * 0.9), max(1.2, 0.3 * bay_px), np.pi / 2,
                          P['win_warm'], 0.45, Zm, role='window')
        # windows: one a floor in each bay; the top floor's arched; a few lit (warm, or pale)
        for k in range(floors):
            if in_portico and k < 3:
                continue
            v0 = base_h + k * fh + fh * 0.22
            v1 = base_h + k * fh + fh * 0.80
            u0, u1 = s0 + bw * 0.42, s0 + bw * 0.86
            lit = rng.random() < (0.075 if not shade else 0.05)
            col = (P['win_warm'] * 0.9 if rng.random() < 0.65 else P['win_pale'] * 0.85) if lit else rec
            # more variety (the new details' own draws): a television's blue, a drawn orange curtain, a green
            # lampshade; a few more windows lit; dark panes catching a little of the city's light
            xr = cv.xr
            q = xr.random()
            extra = False
            if lit:
                col = (P['win_cool'] * 0.78 if q < 0.12 else C('#ff9a5a') * 0.85 if q < 0.22 else
                       C('#c8e0a0') * 0.78 if q < 0.28 else col)
            elif q < (0.035 if not shade else 0.11 if bay_px > 5 else 0.02):
                # (on the faces towards us of the nearer buildings, more of them: warm rooms and a few cool ones)
                extra = True
                q2 = xr.random()
                col = (P['win_warm'] * 0.85 if q2 < 0.5 else C('#ffb070') * 0.85 if q2 < 0.72 else
                       P['win_cool'] * 0.8 if q2 < 0.9 else C('#c8e0a0') * 0.75)
            elif q < 0.2:
                col = rec * 0.8 + hazed(C('#6a6a9a'), Zm, k=0.3, far=2600) * 0.2
            pts = F.quad(u0, u1, v0, v1)
            arched = k == floors - 1 or spec.get('arched', False)
            if arched and bay_px > 4:
                r = (u1 - u0) / 2
                arc = [F.p((u0 + u1) / 2 + r * np.cos(a), v1 + r * 0.9 * np.sin(a)) for a in np.linspace(0, np.pi, 7)]
                pts = [pts[0], pts[1]] + arc + [pts[3]]
            cv.poly(pts, col, lab=BUND, det=det, a=0.85)
            if bay_px > 5:
                cv.line([F.p((u0 + u1) / 2, v0), F.p((u0 + u1) / 2, v1)], 0.5, kind='tick')
            if lit or extra:
                xm = sum(q_[0] for q_ in pts) / len(pts)
                ym = sum(q_[1] for q_ in pts) / len(pts)
                light_dab(cv, rng if lit else xr, xm, ym, max(1.3, (v1 - v0) * vpx * 0.7), max(1.1, 0.35 * bay_px),
                          np.pi / 2, col, 0.55, Zm, role='window')
            # a sill: a short lit ledge under the window
            if bay_px > 5:
                cv.poly(F.quad(u0 - bw * 0.03, u1 + bw * 0.03, v0 - 0.35, v0), hi * 0.8, lab=BUND, det=det, a=0.7)
        # the base: arched openings, dark, one in two lit at the door
        if bay_px > 3.5 and j % (1 if spec.get('arcade') else 2) == 0:
            u0, u1 = s0 + bw * 0.38, s0 + bw * 0.9
            r = (u1 - u0) / 2
            top = base_h * 0.62
            arc = [F.p((u0 + u1) / 2 + r * np.cos(a), top + r * np.sin(a)) for a in np.linspace(0, np.pi, 7)]
            pts = [F.p(u0, 0.4), F.p(u1, 0.4)] + arc
            door = rng.random() < 0.35
            cv.poly(pts, P['win_warm'] * 0.7 if door else rec, lab=BUND, det=det, a=0.8)
            if bay_px > 6 and cv.xr.random() < (0.3 if not shade else 0.55):
                awning(cv, F, u0 - bw * 0.05, u1 + bw * 0.05, top + r * 0.9 + 0.5, Zm, cv.xr, warm=shade)
    # on the faces towards us of the nearer buildings: a thin string course at every floor (the fronts' rhythm)
    if shade and bay_px > 5:
        for k in range(1, floors):
            band(base_h + k * fh - 0.3, base_h + k * fh + 0.15, hi * 0.9, a=0.75)
    # engaged columns on the middle bays of the grander fronts, two floors tall, with capitals (and on the nearer
    # buildings' faces towards us, in shade)
    if (((not shade and spec.get('kind') in ('asia', 'club', 'three', 'twin', 'boc', 'attic') and bay_px > 5) or
         (shade and bay_px > 6.5)) and floors >= 3 and cv.xr.random() < 0.85):
        for j in range(nb):
            if not 0.28 < (j + 0.5) / nb < 0.72 or j % 2:
                continue
            s0 = j * bw
            cw = bw * 0.30
            v0c, v1c = base_h + 0.8, base_h + 2 * fh - 0.4
            # (in shade the street's lamps still catch their round shafts from below)
            kc = 1.3 if shade else 1.0
            for a_, b_, cc in ((0.0, 0.38, hi * 0.98 * kc), (0.38, 0.72, hi * 0.74 * kc),
                               (0.72, 1.0, dark * 1.3 + hi * 0.15)):
                cv.poly(F.quad(s0 + cw * a_, s0 + cw * b_, v0c, v1c), cc, lab=BUND, det=det, ang=np.pi / 2, angw=0.5)
            cv.poly(F.quad(s0 - bw * 0.05, s0 + cw + bw * 0.05, v1c - 0.2, v1c + 0.7), hi, lab=BUND, det=det)
            cv.poly(F.quad(s0 - bw * 0.04, s0 + cw + bw * 0.04, v0c - 0.4, v0c + 0.3), hi * 0.85, lab=BUND, det=det)
            cv.line([F.p(s0, v0c), F.p(s0, v1c)], 0.45, kind='tick')
    # the cornice: a lit lip and its shadow under it; then the attic's balustrade
    band(h - 1.6, h - 0.7, dark, a=0.8)
    band(h - 0.7, h + 0.2, hi)
    att = spec.get('attic_h', 0.0)
    if att > 0:
        cv.poly(F.quad(0.5, F.ln - 0.5, h + 0.2, h + att), F.grad(lit_hi * 1.05, lit_hi * 0.85, h + att, tex),
                lab=BUND, det=det)
        band(h + att - 0.5, h + att, hi * 0.85, s0=0.5, s1=F.ln - 0.5)
        if bay_px > 2.5:
            for j in range(nb):
                cv.poly(F.quad(j * bw + bw * 0.45, j * bw + bw * 0.8, h + 0.8, h + att - 0.8), rec, lab=BUND,
                        det=det, a=0.7)


def awning(cv, F, s0, s1, v, Zm, rng, warm=False):
    """A canvas awning over a ground-floor opening: it slopes out from the wall towards the river (or, warm, towards
    us: a shop's canopy in warm colours, the light of its window under it), lit from below at its lip."""
    cam = F.cam
    nx, nz = F.uz, -F.ux                       # out of the face, towards the camera's side (the river)
    if warm:
        col = [C('#9a3a2a'), C('#a86a2a'), C('#8a2a3a'), C('#b08a4a')][int(rng.integers(4))]
    else:
        col = [C('#2e5a44'), C('#6a2a30'), C('#2a3458'), C('#7a5a2a')][int(rng.integers(4))]
    col = hazed(col, Zm, k=0.25, far=2600)

    def w(s, vv, out):
        return cam.p(F.a[0] + F.ux * s + nx * out, vv, F.a[1] + F.uz * s + nz * out)
    top = [w(s0, v + 0.3, 0.0), w(s1, v + 0.3, 0.0)]
    lip = [w(s1, v - 1.1, 1.5), w(s0, v - 1.1, 1.5)]
    cv.poly(top + lip, col, lab=BUND, det=1.0)
    cv.poly([w(s0, v - 1.1, 1.5), w(s1, v - 1.1, 1.5), w(s1, v - 1.6, 1.5), w(s0, v - 1.6, 1.5)], col * 1.35 + 0.04,
            lab=BUND, det=1.0)
    cv.line(top + lip + [top[0]], 0.45, kind='tick')
    if warm and not cam.refl:
        # the shop's light under the canopy, warm on the pavement in front of it
        a_, b_ = w(s0, v - 2.6, 0.8), w(s1, v - 2.6, 0.8)
        cv.dab((a_[0] + b_[0]) / 2, (a_[1] + b_[1]) / 2, max(1.4, np.hypot(b_[0] - a_[0], b_[1] - a_[1]) * 0.9),
               max(1.1, 0.9 * cam.scale(Zm)), np.arctan2(b_[1] - a_[1], b_[0] - a_[0]), C('#ffc078'),
               rng.uniform(0.35, 0.5), Z=Zm, kind='light')


def flag(cv, cam, bank, tm, off, v0, Zm, rng):
    """A flag on a pole on the roof's river edge, stirring in the wind off the river."""
    X, Z = bank.w(tm, off)
    hgt = 7.5
    p0, p1 = cam.p(X, v0, Z), cam.p(X, v0 + hgt, Z)
    s = cam.scale(Z)
    pole = hazed(C('#b8b0c0'), Zm, k=0.25, far=2600)
    cv.poly([(p0[0] - 0.35, p0[1]), (p0[0] + 0.35, p0[1]), (p1[0] + 0.3, p1[1]), (p1[0] - 0.3, p1[1])], pole, lab=BUND,
            det=1.0)
    cv.line([p0, p1], 0.45, kind='tick')
    red = hazed(C('#c0302c'), Zm, k=0.2, far=2600)
    L_, D = 3.4, 2.2
    ph = rng.uniform(0, 2 * np.pi)
    top, bot = [], []
    for k in range(7):
        u = k / 6
        wav = 0.35 * np.sin(ph + u * 4.0) * u
        a = cam.p(X + L_ * u, v0 + hgt - 0.1 + wav, Z - 0.6 * L_ * u)
        b = cam.p(X + L_ * u, v0 + hgt - D + wav - 0.25 * u, Z - 0.6 * L_ * u)
        top.append(a)
        bot.append(b)

    def shade_fn(yy, xx):
        q = np.clip((xx - p1[0]) / max(1.0, L_ * s), 0, 1)
        return red * (0.85 + 0.35 * (0.5 + 0.5 * np.sin(ph + q * 4.0 + 1.2)))[..., None]
    cv.poly(top + bot[::-1], shade_fn, lab=BUND, det=1.0)
    cv.line(top + bot[::-1] + [top[0]], 0.45, kind='tick')


def side_face(cv, cam, F, h, stone, Zm, rng, tex):
    """A face turned towards the camera or inland: in shade, a few windows, the cornice line."""
    sh = hazed(P['shade_deep'] * 0.85 + stone * 0.16, Zm, k=0.25, far=2600)
    sh2 = hazed(P['shade_deep'] * 0.75 + stone * 0.06, Zm, k=0.25, far=2600)
    cv.poly(F.quad(0, F.ln, 0, h), F.grad(sh, sh2, h, tex), lab=BUND, det=0.8, ang=np.pi / 2, angw=0.1)
    cv.line(F.quad(0, F.ln, 0, h), 0.8, closed=True)
    cv.line(F.quad(0, F.ln, 0, h), 0.6, kind='shade', closed=True)
    if cam.refl:
        return
    cv.poly(F.quad(0, F.ln, h - 0.8, h), hazed(stone * 0.42, Zm, k=0.25, far=2600), lab=BUND, det=0.8)
    if F.px(4.0) > 2.0:
        # the pilasters still show, faintly, round the corner
        for s0 in np.arange(2.0, F.ln - 1.0, 4.4):
            cv.poly(F.quad(s0, s0 + 0.7, 5.0, h - 1.6), hazed(stone * 0.30, Zm, k=0.25, far=2600), lab=BUND,
                    det=0.8, a=0.6)
    if F.px(4.0) > 2.0:
        windows(cv, cam, F.a, F.b, h, Zm, rng, p_lit=0.05, floor=4.4, bay=4.2, v0=5.0, v1=h - 3.0,
                cols=[P['win_warm'], P['win_pale']], alpha=(0.3, 0.6))


def bund_building(cv, cam, bank, spec, rng, tex):
    t0, wid, h, dep, kind = spec['t'], spec['w'], spec['h'], spec['d'], spec['kind']
    t1 = t0 + wid
    off0, off1 = FACADE, FACADE + dep
    a, b = bank.w(t0, off0), bank.w(t1, off0)          # the river face, near and far ends
    c, d = bank.w(t1, off1), bank.w(t0, off1)
    Zm = (a[1] + b[1]) / 2
    stone = stone_col(rng, Zm)
    stone = hazed(stone, Zm, k=0.22, far=3000)
    if spec.get('far'):
        # beyond the creek: not floodlit, plainer, hazed
        stone = hazed(stone * 0.5, Zm, k=0.5, far=3000)
    sp = dict(spec)
    sp.setdefault('attic_h', {'asia': 4.5, 'attic': 3.2, 'club': 2.4, 'hsbc': 3.0, 'customs': 2.6,
                              'deco': 0.0, 'twin': 2.4, 'peace': 0.0, 'boc': 0.0}.get(kind, 0.0))
    if kind == 'hsbc':
        sp['portico'] = (0.36, 0.64)
    if kind == 'customs':
        sp['portico'] = (0.30, 0.70)
    if kind == 'deco':
        sp['bay'] = 3.2
    if kind in ('peace', 'boc'):
        sp['fh'] = 3.9
    quad = ccw([a, b, c, d])
    roof = hazed(P['roof'], Zm, k=0.3, far=2600)

    # the faces: the river face in full; the near end and the inland side in shade (where they show)
    def side(i, nx, nz, pts):
        return None

    faces = []
    for i in range(4):
        p, q = quad[i], quad[(i + 1) % 4]
        dx, dz = q[0] - p[0], q[1] - p[1]
        nx, nz = dz, -dx
        mx, mz = (p[0] + q[0]) / 2, (p[1] + q[1]) / 2
        if -mx * nx - mz * nz <= 0:
            continue
        rv = bank.river(t0 + wid / 2)
        river = (nx * rv[0] + nz * rv[1]) / (np.hypot(nx, nz) + 1e-9) > 0.7
        faces.append((river, Face(cam, p, q)))
    for river, F in sorted(faces, key=lambda rf: rf[0]):
        if river:
            facade(cv, cam, F, h, sp, stone, Zm, rng, tex)
        elif F.px(4.0) > 3.0:
            # the face towards us: the same architecture, in shade
            facade(cv, cam, F, h, dict(sp, portico=None), stone, Zm, rng, tex, shade=True)
        else:
            side_face(cv, cam, F, h, stone, Zm, rng, tex)
    if not cam.refl:
        cv.poly([cam.p(q[0], h + 0.2, q[1]) for q in quad], roof, lab=BUND, det=0.9)
        cv.line([cam.p(q[0], h + 0.2, q[1]) for q in quad], 0.7, closed=True)
    roofline(cv, cam, bank, sp, stone, rng, tex)
    xr = getattr(cv, 'xr', None)
    if not cam.refl and xr is not None and not spec.get('far'):
        q = xr.random()
        if q < 0.45 and cam.scale(Zm) > 1.6 and kind not in ('customs', 'peace'):
            att = sp.get('attic_h', 0.0)
            flag(cv, cam, bank, t0 + wid * xr.uniform(0.3, 0.7), FACADE + 1.2, h + att, Zm, xr)


def prism(cv, cam, bank, tm, offm, base, top, size, stone, Zm, rng, tex, depth=None, lit=True):
    """A square block standing on the roof (a tower's stage): its river face lit, the face towards us in shade."""
    half = size / 2
    hd = (depth or size) / 2
    q = ccw([bank.w(tm - half, offm - hd), bank.w(tm + half, offm - hd), bank.w(tm + half, offm + hd),
             bank.w(tm - half, offm + hd)])
    rv = bank.river(tm)
    for i in range(4):
        p, r = q[i], q[(i + 1) % 4]
        dx, dz = r[0] - p[0], r[1] - p[1]
        nx, nz = dz, -dx
        mx, mz = (p[0] + r[0]) / 2, (p[1] + r[1]) / 2
        if -mx * nx - mz * nz <= 0:
            continue
        river = (nx * rv[0] + nz * rv[1]) / (np.hypot(nx, nz) + 1e-9) > 0.7
        F = Face(cam, p, r)
        if river and lit:
            lo = hazed(stone, Zm, k=0.25, far=2600)
            hi_ = hazed(stone * 0.72, Zm, k=0.25, far=2600)
            cv.poly([F.p(0, base), F.p(F.ln, base), F.p(F.ln, top), F.p(0, top)],
                    lambda yy, xx, F=F, lo=lo, hi_=hi_: F.grad(lo, hi_, top, tex)(yy, xx), lab=BUND, det=1.0,
                    ang=np.pi / 2, angw=0.2)
        else:
            sh = hazed(P['shade'] * 0.75 + stone * 0.25, Zm, k=0.25, far=2600)
            cv.poly([F.p(0, base), F.p(F.ln, base), F.p(F.ln, top), F.p(0, top)], sh, lab=BUND, det=1.0)
        cv.line([F.p(0, base), F.p(F.ln, base), F.p(F.ln, top), F.p(0, top)], 0.75, closed=True)
    if not cam.refl:
        cv.poly([cam.p(p[0], top, p[1]) for p in q], hazed(P['roof'], Zm, k=0.3, far=2600), lab=BUND, det=1.0)
    return q


def cornice_ring(cv, cam, q, v, stone, Zm, thick=0.8):
    """A lit ledge round the top of a stage, on its visible faces."""
    if cam.refl:
        return
    hi = hazed(P['stone_hi'] * 0.9, Zm, k=0.25, far=2600)
    for i in range(len(q)):
        p, r = q[i], q[(i + 1) % len(q)]
        dx, dz = r[0] - p[0], r[1] - p[1]
        nx, nz = dz, -dx
        mx, mz = (p[0] + r[0]) / 2, (p[1] + r[1]) / 2
        if -mx * nx - mz * nz <= 0:
            continue
        cv.poly([cam.p(p[0], v - thick, p[1]), cam.p(r[0], v - thick, r[1]), cam.p(r[0], v, r[1]),
                 cam.p(p[0], v, p[1])], hi, lab=BUND, det=1.0)


def dome_on(cv, cam, bank, tm, offm, base, r, rise, stone, Zm, rng, tex, col_lit=None, col_dark=None, ribs=8,
            lantern=True, drum_h=0.0, drum_cols=True):
    """A dome (on a drum with columns, if drum_h): seen from above and the south, lit from the river side."""
    centre = bank.w(tm, offm)
    rv = bank.river(tm)
    lit = hazed(stone, Zm, k=0.22, far=2600)
    sh = hazed(P['shade'] * 0.7 + stone * 0.3, Zm, k=0.22, far=2600)
    top_d = base + drum_h
    if drum_h > 0:
        ring = [(centre[0] + r * 1.04 * np.cos(a), centre[1] + r * 1.04 * np.sin(a))
                for a in np.linspace(0, 2 * np.pi, 32, endpoint=False)]
        lo = np.array([cam.p(X, base, Zp) for X, Zp in ring])
        hi_ = np.array([cam.p(X, top_d, Zp) for X, Zp in ring])
        allp = np.vstack([lo, hi_])
        hull = ConvexHull(allp)
        cx_s = cam.p(centre[0] + rv[0] * r, base, centre[1] + rv[1] * r)[0]
        xl, xr = allp[:, 0].min(), allp[:, 0].max()

        def drum_col(yy, xx):
            # lit on the river side, falling to shade across the drum
            q = np.clip((xx - xl) / max(xr - xl, 1e-3), 0, 1)
            qr = np.clip((cx_s - xl) / max(xr - xl, 1e-3), 0, 1)
            k = np.clip(1 - np.abs(q - qr) * 1.4, 0.15, 1)
            c = sh + (lit - sh) * k[..., None]
            return c * (1 + 0.06 * tex(yy, xx)[..., None])
        cv.poly(allp[hull.vertices], drum_col, lab=BUND, det=1.0, ang=np.pi / 2, angw=0.3)
        cv.line(allp[hull.vertices], 0.7, closed=True)
        if not cam.refl and drum_cols:
            # its columns and the dark between them, on the side we see
            for a in np.linspace(0, 2 * np.pi, 20, endpoint=False):
                X, Zp = centre[0] + r * 1.05 * np.cos(a), centre[1] + r * 1.05 * np.sin(a)
                if Zp > centre[1] + r * 0.3:
                    continue
                p0, p1 = cam.p(X, base + 0.8, Zp), cam.p(X, top_d - 0.8, Zp)
                facing = (X - centre[0]) * rv[0] + (Zp - centre[1]) * rv[1]
                col = P['stone_hi'] if facing > 0 else P['shade_deep']
                cv.poly([(p0[0] - 0.5, p0[1]), (p0[0] + 0.5, p0[1]), (p1[0] + 0.5, p1[1]), (p1[0] - 0.5, p1[1])],
                        hazed(col, Zm, k=0.2, far=2600), lab=BUND, det=1.0, a=0.7)
            q = ring
            hi = hazed(P['stone_hi'] * 0.9, Zm, k=0.25, far=2600)
            pts = [cam.p(X, top_d, Zp) for X, Zp in q if Zp < centre[1] + r * 0.2]
            if len(pts) > 2:
                pts = sorted(pts)
                for p0, p1 in zip(pts[:-1], pts[1:]):
                    cv.poly([(p0[0], p0[1] - 0.6), (p1[0], p1[1] - 0.6), (p1[0], p1[1] + 0.9), (p0[0], p0[1] + 0.9)],
                            hi, lab=BUND, det=1.0)
    # the dome
    pts = []
    for lat in np.linspace(0, np.pi / 2, 12):
        for a in np.linspace(0, 2 * np.pi, 36, endpoint=False):
            pts.append(cam.p(centre[0] + r * np.cos(lat) * np.cos(a), top_d + rise * np.sin(lat),
                             centre[1] + r * np.cos(lat) * np.sin(a)))
    pts = np.array(pts)
    hull = ConvexHull(pts)
    hp = pts[hull.vertices]
    dl = hazed(col_lit if col_lit is not None else stone * 0.95, Zm, k=0.22, far=2600)
    dd = hazed(col_dark if col_dark is not None else P['shade_deep'] * 0.8 + stone * 0.2, Zm, k=0.22, far=2600)
    xl, xr = hp[:, 0].min(), hp[:, 0].max()
    yt, yb = hp[:, 1].min(), hp[:, 1].max()
    lx = cam.p(centre[0] + rv[0] * r * 0.5, top_d + rise * 0.6, centre[1] + rv[1] * r * 0.5)[0]

    def shade(yy, xx):
        q = np.clip((xx - xl) / max(xr - xl, 1e-3), 0, 1)
        ql = np.clip((lx - xl) / max(xr - xl, 1e-3), 0, 1)
        k = np.clip(1 - np.abs(q - ql) * 1.5, 0, 1) ** 0.8
        k = k * (0.55 + 0.45 * np.clip((yy - yt) / max(yb - yt, 1e-3), 0, 1))
        c = dd + (dl - dd) * k[..., None]
        return c * (1 + 0.05 * tex(yy, xx)[..., None])
    cv.poly(hp, shade if not cam.refl else dl * 0.8, lab=BUND, det=1.0)
    cv.line(hp, 0.9, closed=True)
    if not cam.refl:
        # ribs catching the light, from the drum to the crown
        crown = cam.p(centre[0], top_d + rise * 0.98, centre[1])
        for a in np.linspace(-1.2, 1.2, ribs):
            ang = np.arctan2(-rv[1], -rv[0]) + np.pi + a
            q0 = cam.p(centre[0] + r * np.cos(ang), top_d + 0.4, centre[1] + r * np.sin(ang))
            qm = cam.p(centre[0] + r * 0.72 * np.cos(ang), top_d + rise * 0.7, centre[1] + r * 0.72 * np.sin(ang))
            for p0, p1 in ((q0, qm), (qm, crown)):
                ln = np.hypot(p1[0] - p0[0], p1[1] - p0[1])
                cv.dab((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, ln * 0.95, max(1.0, 0.35 * cam.scale(Zm)),
                       np.arctan2(p1[1] - p0[1], p1[0] - p0[0]), hazed(P['stone_hi'], Zm, k=0.2, far=2600),
                       0.32, Z=Zm)
    if lantern:
        l0 = cam.p(centre[0], top_d + rise * 0.95, centre[1])
        l1 = cam.p(centre[0], top_d + rise * 0.95 + r * 0.42, centre[1])
        s = cam.scale(Zm)
        w = max(0.9, r * 0.16 * s)
        cv.poly([(l0[0] - w, l0[1]), (l0[0] + w, l0[1]), (l1[0] + w * 0.7, l1[1]), (l1[0] - w * 0.7, l1[1])],
                lit, lab=BUND, det=1.0)
        if not cam.refl:
            light_dab(cv, rng, (l0[0] + l1[0]) / 2, (l0[1] + l1[1]) / 2, max(1.2, abs(l1[1] - l0[1]) * 0.5),
                      max(1.0, w * 0.8), np.pi / 2, P['win_warm'], 0.6, Zm, role='lantern')


def pyramid_on(cv, cam, bank, tm, offm, base, size, rise, col, col_d, Zm, rng, eaves=0.0, curve=0.0):
    """A pyramid roof (or, with eaves and curve, a hipped Chinese roof whose faces sag and whose eaves lift)."""
    half = size / 2 + eaves
    corners = [bank.w(tm - half, offm - half), bank.w(tm + half, offm - half), bank.w(tm + half, offm + half),
               bank.w(tm - half, offm + half)]
    apex = bank.w(tm, offm)
    rv = bank.river(tm)
    ridge = size * 0.18 if curve > 0 else 0.0
    cl, cd = hazed(col, Zm, k=0.2, far=2600), hazed(col_d, Zm, k=0.2, far=2600)
    ct = np.mean(corners, axis=0)
    for i in range(4):
        p, q = corners[i], corners[(i + 1) % 4]
        mx, mz = (p[0] + q[0]) / 2 - ct[0], (p[1] + q[1]) / 2 - ct[1]
        # faces that look at the camera: their outward normal leans towards it
        if (p[0] + q[0]) / 2 * mx + (p[1] + q[1]) / 2 * mz > 0:
            continue
        facing = (mx * rv[0] + mz * rv[1]) / (np.hypot(mx, mz) + 1e-9)
        pts = []
        n = 6 if curve > 0 else 1
        for k in range(n + 1):
            s = k / n
            X = p[0] + (q[0] - p[0]) * s
            Zp = p[1] + (q[1] - p[1]) * s
            lift = curve * (2 * abs(s - 0.5)) ** 2
            pts.append(cam.p(X, base + lift, Zp))
        top = [cam.p(apex[0] + (q[0] - apex[0]) * ridge / size, base + rise, apex[1] + (q[1] - apex[1]) * ridge / size),
               cam.p(apex[0] + (p[0] - apex[0]) * ridge / size, base + rise, apex[1] + (p[1] - apex[1]) * ridge / size)]
        colr = cl if facing > 0.3 else cd * 1.15 if facing > -0.3 else cd
        cv.poly(pts + top, colr, lab=BUND, det=1.0)
        cv.line(pts + top, 0.8, closed=True)
        if not cam.refl:
            # the edges catch the light
            e0, e1 = pts[0], top[1]
            ln = np.hypot(e1[0] - e0[0], e1[1] - e0[1])
            cv.dab((e0[0] + e1[0]) / 2, (e0[1] + e1[1]) / 2, ln, max(1.0, 0.25 * cam.scale(Zm)),
                   np.arctan2(e1[1] - e0[1], e1[0] - e0[0]), cl * 1.35, 0.4, Z=Zm)
    if not cam.refl:
        a = cam.p(apex[0], base + rise, apex[1])
        b = cam.p(apex[0], base + rise + size * 0.12, apex[1])
        cv.poly([(a[0] - 0.5, a[1]), (a[0] + 0.5, a[1]), (b[0] + 0.3, b[1]), (b[0] - 0.3, b[1])], cl, lab=BUND,
                det=1.0)


def roofline(cv, cam, bank, sp, stone, rng, tex):
    """What stands on the cornice: each kind its own skyline."""
    kind, t0, wid, h, dep = sp['kind'], sp['t'], sp['w'], sp['h'], sp['d']
    mid = t0 + wid / 2
    Zm = bank.w(mid, FACADE)[1]
    att = sp.get('attic_h', 0.0)
    top = h + att
    if kind == 'mansard' or kind == 'three':
        # a dark sloping roof with dormers, set back from the cornice
        a0, a1 = bank.w(t0 + 1, FACADE + 0.5), bank.w(t0 + wid - 1, FACADE + 0.5)
        b0, b1 = bank.w(t0 + 2.5, FACADE + 4.5), bank.w(t0 + wid - 2.5, FACADE + 4.5)
        rise = 5.5
        pts = [cam.p(a0[0], top, a0[1]), cam.p(a1[0], top, a1[1]), cam.p(b1[0], top + rise, b1[1]),
               cam.p(b0[0], top + rise, b0[1])]
        cv.poly(pts, hazed(P['mansard'], Zm, k=0.25, far=2600), lab=BUND, det=1.0)
        F = Face(cam, a0, a1)
        if F.px(4) > 2.5 and not cam.refl:
            for s in np.arange(3.0, F.ln - 3, 4.6):
                d0 = bank.w(t0 + 1 + s, FACADE + 2.0)
                d1 = bank.w(t0 + 1 + s + 1.6, FACADE + 2.0)
                q = [cam.p(d0[0], top + 1.4, d0[1]), cam.p(d1[0], top + 1.4, d1[1]), cam.p(d1[0], top + 3.6, d1[1]),
                     cam.p(d0[0], top + 3.6, d0[1])]
                lit = rng.random() < 0.18
                cv.poly(q, P['win_pale'] * 0.8 if lit else hazed(stone * 0.6, Zm, k=0.25, far=2600), lab=BUND,
                        det=1.0)
    if kind == 'three':
        dome_on(cv, cam, bank, t0 + 5, FACADE + 5, top + 5.5, 3.4, 4.2, stone, Zm, rng, tex, drum_h=3.0, ribs=4)
    if kind == 'club':
        for tt in (t0 + 4.5, t0 + wid - 4.5):
            q = prism(cv, cam, bank, tt, FACADE + 4.5, top, top + 4.0, 6.0, stone, Zm, rng, tex)
            cornice_ring(cv, cam, q, top + 4.0, stone, Zm)
            dome_on(cv, cam, bank, tt, FACADE + 4.5, top + 4.0, 2.9, 3.6, stone, Zm, rng, tex, ribs=4)
    if kind == 'turrets':
        for tt in (t0 + 3.5, t0 + wid - 3.5):
            q = prism(cv, cam, bank, tt, FACADE + 3.5, top, top + 3.0, 5.0, stone, Zm, rng, tex)
            pyramid_on(cv, cam, bank, tt, FACADE + 3.5, top + 3.0, 5.0, 6.5, P['mansard'] * 1.2, P['mansard'] * 0.7,
                       Zm, rng)
    if kind == 'asia':
        # corner pediments and a raised centre
        for tt in (t0 + 6, t0 + wid - 6):
            a0, a1 = bank.w(tt - 5, FACADE + 0.3), bank.w(tt + 5, FACADE + 0.3)
            ap = bank.w(tt, FACADE + 0.3)
            cv.poly([cam.p(a0[0], top, a0[1]), cam.p(a1[0], top, a1[1]), cam.p(ap[0], top + 3.6, ap[1])],
                    hazed(stone * 0.85, Zm, k=0.25, far=2600), lab=BUND, det=1.0)
    if kind == 'twin':
        for tt in (t0 + 5, t0 + wid - 5):
            q = prism(cv, cam, bank, tt, FACADE + 5, top, top + 7.0, 7.0, stone, Zm, rng, tex)
            cornice_ring(cv, cam, q, top + 7.0, stone, Zm)
            dome_on(cv, cam, bank, tt, FACADE + 5, top + 7.0, 3.0, 3.0, stone, Zm, rng, tex, ribs=3, lantern=False)
    if kind == 'deco':
        q = prism(cv, cam, bank, mid, FACADE + 8, top, top + 5.0, wid * 0.6, stone * 0.95, Zm, rng, tex, depth=16)
        cornice_ring(cv, cam, q, top + 5.0, stone, Zm, thick=0.6)
        q = prism(cv, cam, bank, mid, FACADE + 10, top + 5.0, top + 8.5, wid * 0.32, stone * 0.9, Zm, rng, tex,
                  depth=10)
    if kind == 'hsbc':
        # the domed bank: a raised centre over the portico, the drum with its columns, the dome and its lantern
        q = prism(cv, cam, bank, mid, FACADE + 14, top, top + 3.0, 24.0, stone, Zm, rng, tex, depth=24)
        cornice_ring(cv, cam, q, top + 3.0, stone, Zm)
        dome_on(cv, cam, bank, mid, FACADE + 14, top + 3.0, 10.5, 11.5, stone, Zm, rng, tex, drum_h=8.5,
                col_lit=stone * 0.92, ribs=10)
    if kind == 'customs':
        # the clock tower: a square shaft well above the roof, the clock on each face, stepped stages, a lantern
        tm, om = mid, FACADE + 9.0
        q = prism(cv, cam, bank, tm, om, top, 62.0, 16.0, stone, Zm, rng, tex)
        cornice_ring(cv, cam, q, 62.0, stone, Zm, thick=1.0)
        q2 = prism(cv, cam, bank, tm, om, 62.0, 69.0, 12.6, stone * 0.96, Zm, rng, tex)
        cornice_ring(cv, cam, q2, 69.0, stone, Zm, thick=0.8)
        q3 = prism(cv, cam, bank, tm, om, 69.0, 74.0, 9.0, stone * 0.92, Zm, rng, tex)
        cornice_ring(cv, cam, q3, 74.0, stone, Zm, thick=0.6)
        q4 = prism(cv, cam, bank, tm, om, 74.0, 77.5, 5.2, stone * 0.9, Zm, rng, tex)
        a = bank.w(tm, om)
        p0, p1 = cam.p(a[0], 77.5, a[1]), cam.p(a[0], 81.5, a[1])
        cv.poly([(p0[0] - 0.6, p0[1]), (p0[0] + 0.6, p0[1]), (p1[0] + 0.3, p1[1]), (p1[0] - 0.3, p1[1])],
                hazed(stone, Zm, k=0.2, far=2600), lab=BUND, det=1.0)
        if not cam.refl:
            # the clock faces: pale discs in a dark ring, two hands, on the river face and the face towards us
            s = cam.scale(Zm)
            rv = bank.river(tm)
            for (cxw, czw), normal in (((a[0] + rv[0] * 8.05, a[1] + rv[1] * 8.05), rv),
                                       (bank.w(tm - 8.05, om), (-np.sin(bank.phi(tm)), -np.cos(bank.phi(tm))))):
                px, py = cam.p(cxw, 55.0, czw)
                # how squeezed the disc is: the face's normal against the line of sight
                los = np.array([-cxw, -czw]) / np.hypot(cxw, czw)
                sq = float(np.clip(abs(normal[0] * los[0] + normal[1] * los[1]), 0.15, 1.0))
                r = 3.3 * s
                cv.ellipse(px, py, max(1.1, r * sq), max(1.1, r), hazed(C('#2b2433'), Zm), n=24, lab=BUND, det=1.0)
                cv.ellipse(px, py, max(0.8, r * 0.78 * sq), max(0.8, r * 0.78), hazed(C('#f4e8c8'), Zm), n=24,
                           lab=BUND, det=1.0)
                if r > 3:
                    for ln_, a_ in ((0.55, -1.2), (0.75, -0.25)):
                        q0 = (px, py)
                        q1 = (px + np.cos(a_) * r * ln_ * sq, py + np.sin(a_) * r * ln_)
                        cv.poly([(q0[0] - 0.3, q0[1]), (q0[0] + 0.3, q0[1]), (q1[0] + 0.2, q1[1]), (q1[0] - 0.2, q1[1])],
                                C('#2b2433'), lab=BUND, det=1.0)
                light_dab(cv, rng, px, py, max(1.3, r * 0.9), max(1.2, r * 0.7 * max(sq, 0.4)), np.pi / 2,
                          C('#fbf0d6'), 0.5, Zm, role='clock')
    if kind == 'peace':
        # Sassoon House: a tower over the corner, in stages, under a steep green copper pyramid
        tm, om = t0 + 13, FACADE + 10
        q = prism(cv, cam, bank, tm, om, top, 58.0, 18.0, stone, Zm, rng, tex)
        cornice_ring(cv, cam, q, 58.0, stone, Zm)
        if not cam.refl:
            F = Face(cam, bank.w(tm - 9, om - 9), bank.w(tm + 9, om - 9))
            windows(cv, cam, F.a, F.b, 58.0, Zm, rng, p_lit=0.16, floor=3.6, bay=3.0, v0=top + 2, v1=56.0,
                    cols=[P['win_warm'], P['win_pale']], alpha=(0.4, 0.75))
        pyramid_on(cv, cam, bank, tm, om, 58.0, 18.0, 19.0, P['copper'], P['copper_dark'], Zm, rng)
    if kind == 'boc':
        # the Bank of China: a slim stepped top under a hipped roof with lifted eaves
        tm, om = mid + 6, FACADE + 12
        q = prism(cv, cam, bank, tm, om, top, top + 6.0, 26.0, stone * 0.95, Zm, rng, tex, depth=22)
        cornice_ring(cv, cam, q, top + 6.0, stone, Zm)
        pyramid_on(cv, cam, bank, tm, om, top + 6.0, 26.0, 8.0, P['cn_roof'], P['cn_roof_dark'], Zm, rng,
                   eaves=1.8, curve=1.4)


def broadway(cv, cam, bank, t, off, rng, tex):
    """The brick tower at the far end, beyond the creek: setbacks stepping up to a flat top."""
    cv.begin()
    X, Z = bank.w(t, off)
    F = Flat(cam, cam.p(X, 0, Z)[0], Z)
    body, bodyd = hazed(C('#3a3044'), Z, k=0.3), hazed(C('#1a1526'), Z, k=0.3)
    steps = [(0, 46, 30), (46, 58, 22), (58, 68, 15), (68, 76, 9)]
    for v0, v1, hw in steps:
        cv.poly(F.pts([(-hw, v0), (hw, v0), (hw, v1), (-hw, v1)]),
                body_shade(F, body * 1.3, bodyd, -hw, hw, v0, v1, tex=tex), lab=BUND, det=0.8, ang=np.pi / 2, angw=0.3)
        cv.line(F.pts([(-hw, v0), (hw, v0), (hw, v1), (-hw, v1)]), 0.8, closed=True)
    if not cam.refl:
        for vv in np.arange(6, 72, max(3.6, 3.2 / F.s)):
            hw = [s[2] for s in steps if s[0] <= vv < s[1]]
            if not hw:
                continue
            for _ in range(2):
                if rng.random() < 0.18:
                    u0 = rng.uniform(-hw[0] + 1, hw[0] - 4)
                    p0, p1 = F.p(u0, vv), F.p(u0 + rng.uniform(2, 6), vv)
                    light_dab(cv, rng, (p0[0] + p1[0]) / 2, p0[1], p1[0] - p0[0] + 1, max(1.1, 1.2 * F.s), 0,
                              P['win_warm'], 0.45, Z, role='window')


def bund_ground(cv, cam, L, bank, rng, tex):
    """The road, the promenade on the flood wall, its lamps (irregular: some brighter, a few out) and its trees."""
    if cam.refl:
        return
    tr = L['bank']['t']
    ta = max(tr[0] - 300, bank.t_at_Z(45.0))
    tb = tr[1] + 120
    ts = np.linspace(ta, tb, 90)

    def band(o0, o1, col, lab=GROUND, det=0.35, a=1.0):
        pts = [cam.p(bank.w(t, o0)[0], 0.0, bank.w(t, o0)[1]) for t in ts] + \
              [cam.p(bank.w(t, o1)[0], 0.0, bank.w(t, o1)[1]) for t in ts[::-1]]
        cv.poly(pts, col, lab=lab, det=det, ang=_bank_angle(cam, bank), angw=0.5, a=a)

    cv.begin()
    band(0.0, FACADE + 2, lambda yy, xx: P['road'] * (1 + 0.12 * tex(yy, xx)[..., None]))
    band(0.0, 18.0, lambda yy, xx: P['prom'] * (1 + 0.10 * tex(yy, xx)[..., None]))
    band(18.0, 20.5, C('#3a3040'))
    band(FACADE - 6, FACADE, C('#262030'))
    # the flood wall's lit edge at the water
    pts = [cam.p(bank.w(t, -0.4)[0], 0.0, bank.w(t, -0.4)[1]) for t in ts] + \
          [cam.p(bank.w(t, 1.8)[0], 0.0, bank.w(t, 1.8)[1]) for t in ts[::-1]]
    cv.poly(pts, P['wall'], lab=GROUND, det=0.7)
    for o, w in ((1.8, 0.9), (18.0, 0.6), (FACADE - 6, 0.5)):
        cv.line([cam.p(bank.w(t, o)[0], 0.0, bank.w(t, o)[1]) for t in ts], w)
    # the road's lights: a faint warm line along the kerb, broken by traffic
    t = ta + 5
    while t < tb:
        X, Z = bank.w(t, FACADE - 9)
        if Z > 120 and rng.random() < 0.5:
            p = cam.p(X, 0.3, Z)
            s = cam.scale(Z)
            n0 = len(cv.dabs)
            light_dab(cv, rng, p[0], p[1], max(1.5, 3.5 * s), max(1.1, 0.8 * s),
                      _bank_angle(cam, bank), P['win_warm'] if rng.random() < 0.6 else P['lamp_pale'], 0.35, Z,
                      role='road')
            if props.in_plaza(L, t, 2.0):
                del cv.dabs[n0:]          # the road's edge gives way to the plaza (its random draws are kept)
        t += rng.uniform(8, 30)
    # the promenade's lamps
    t = ta + 6
    while t < tb:
        X, Z = bank.w(t, 3.0 + rng.uniform(-0.6, 0.6))
        if Z > 70:
            s = cam.scale(Z)
            pool = bank.w(t, 6.0)
            px, py = cam.p(pool[0], 0, pool[1])
            cv.ellipse(px, py, 8 * s, max(1.0, 8 * s * cam.eh / Z), P['prom'] * 1.7, n=20, lab=GROUND, det=0.4,
                       a=rng.uniform(0.25, 0.5))
            hgt = 6.0 + rng.uniform(-0.4, 0.4)
            p0, p1 = cam.p(X, 0, Z), cam.p(X, hgt, Z)
            cv.poly([(p0[0] - 0.4 * s, p0[1]), (p0[0] + 0.4 * s, p0[1]), (p1[0] + 0.3 * s, p1[1]),
                     (p1[0] - 0.3 * s, p1[1])], C('#2a2030'), lab=GROUND, det=0.8)
            cv.line([p0, p1], 0.5, kind='tick')
            lit = rng.random() > 0.08
            cv.anchors.setdefault('plamps', []).append(dict(t=float(t), X=float(X), Z=float(Z), foot=p0, head=p1,
                                                             pool=(float(px), float(py)), s=float(s), lit=bool(lit)))
            if lit:
                a = rng.uniform(0.55, 1.0)
                col = P['lamp'] if rng.random() < 0.7 else P['lamp_pale']
                sz = max(1.4, 1.3 * s) * rng.uniform(0.8, 1.25)
                cv.dab(p1[0], p1[1], sz, sz, rng.uniform(0, np.pi), col, a, Z=Z, kind='lamp', role='plamp')
        t += rng.uniform(22, 44)
    # the plaza off the promenade, where the bull stands (drawn without the scene's random draws)
    props.plaza(cv, cam, L, bank, tex)
    # the row of trees between the promenade and the road
    t = ta + 12
    while t < tb:
        X, Z = bank.w(t, 24 + rng.uniform(-1.5, 1.5))
        if Z > 90:
            s = cam.scale(Z)
            r = rng.uniform(3.2, 4.6) * s
            p = cam.p(X, 5.0, Z)
            rx, col = r * rng.uniform(1.0, 1.4), hazed(P['tree'] * rng.uniform(0.9, 1.5), Z, k=0.2, far=2600)
            if not props.in_plaza(L, t, 9.0):
                cv.ellipse(p[0], p[1] - r * 0.5, rx, r * 0.85, col, n=16, lab=GROUND, det=0.5)
        t += rng.uniform(9, 16)


def _bank_angle(cam, bank):
    a, b = bank.w(300, 0), bank.w(900, 0)
    p0 = cam.p(a[0], 0, a[1])
    p1 = cam.p(b[0], 0, b[1])
    return float(np.arctan2(p1[1] - p0[1], p1[0] - p0[0]))


# ------------------------------------------------------------------------------------------------
# boxes on land
# ------------------------------------------------------------------------------------------------
def land_box(cv, cam, X, Z, w, d, h, lab, det, rng, col=None, lit=0.08, cols=None, alpha=(0.2, 0.6), tex=None,
             quiet=False):
    q = rect_quad(X, Z, w, d)
    body = hazed(col if col is not None else P['tower_dark'], Z, k=0.35) * rng.uniform(0.85, 1.15)
    top_k = 1.12 if not quiet else rng.uniform(0.95, 1.3)

    def side(i, nx, nz, pts):
        k = (1.0 if nz < -0.5 else 0.72) if not quiet else (0.8 if nz < -0.5 else 0.62)
        if tex is None:
            return body * k
        return lambda yy, xx: body * k * (1 + 0.08 * tex(yy, xx)[..., None])

    def wins(i, a, b, nx, nz):
        if lit > 0:
            windows(cv, cam, a, b, h, (a[1] + b[1]) / 2, rng, p_lit=lit, cols=cols, alpha=alpha)
    quad_faces(cv, cam, q, h, side, body * top_k, lab, det, face_cb=wins)


# ------------------------------------------------------------------------------------------------
# the whole picture
# ------------------------------------------------------------------------------------------------
def draw(cv, cam, L, rng_seed, sky, tex):
    """Everything above the water, drawn far to near. Called once for the picture and once mirrored."""
    rng = np.random.default_rng(rng_seed)
    cv.xr = np.random.default_rng(rng_seed + 777)     # the new details' own draws (the scene's stay as they were)
    W, H, yh = L['W'], L['H'], L['yh']
    bank = Bank(L)
    tx, ty = L['text']
    tip_x, tip_Z = L['tip']
    tipX = cam.unx(tip_x, tip_Z)
    rZ = L['right'][0]
    rX = cam.unx(W + 40, rZ)
    gap_x0 = tip_x

    def pud_wl(Z):
        """World X of the far bank's water edge at depth Z (a straight line from the tip to the right edge)."""
        return tipX + (rX - tipX) * (tip_Z - Z) / (tip_Z - rZ)

    def cap(x0, x1, Z, h):
        """Keep anything inside the words' box below the cap above the horizon."""
        if x0 < tx * W:
            hmax = cam.eh + L['far_cap'] * Z / cam.f
            return min(h, hmax)
        return h

    items = []   # (distance, callable)

    # the far shores beyond the bend and along the horizon: low, hazy, a few lights
    for _ in range(int(W / 10)):
        Z = rng.uniform(SHORE + 100, 12000)
        x = rng.uniform(-60, W + 60)
        X = cam.unx(x, Z)
        w = rng.uniform(30, 110)
        tall = gap_x0 - 200 < x < W
        h = rng.uniform(12, 50) * (rng.uniform(1.0, 3.2) if tall else 1.0)
        h = cap(x - w * cam.scale(Z), x + w * cam.scale(Z), Z, h)
        items.append((Z, lambda X=X, Z=Z, w=w, h=h, tall=tall: land_box(cv, cam, X, Z, w, w * 0.8, h, FAR, 0.3, rng,
                                                              col=P['tower_far'] * 0.8 if tall else P['land_far'] * 0.9,
                                                              lit=0.015 if tall else 0.006, quiet=not tall,
                                                              cols=[P['win_warm'], P['win_pale']],
                                                              alpha=(0.12, 0.35))))

    # the old city behind the Bund: rooftops seen from above, dark and quiet (behind the words)
    for _ in range(int(W / 3.2)):
        t = rng.uniform(L['bank']['t'][0] - 500, L['bank']['t'][1] + 900)
        off = FACADE + 60 + rng.uniform(0, 1.0) ** 1.5 * 2600
        X, Z = bank.w(t, off)
        if Z < 260:
            continue
        x = cam.p(X, 0, Z)[0]
        if x < -300 or x > gap_x0 + 60:
            continue
        w = rng.uniform(16, 46)
        h = rng.uniform(8, 22) * (1.0 + 1.2 * rng.random() ** 8)
        h = cap(x - w * cam.scale(Z), x + w * cam.scale(Z), Z, h)
        inside = x < tx * W
        items.append((np.hypot(X, Z), lambda X=X, Z=Z, w=w, h=h, inside=inside: land_box(
            cv, cam, X, Z, w, w * rng.uniform(0.6, 1.2), h, PUXI, 0.2, rng, col=P['roof_old'],
            lit=0.009 if inside else 0.02, cols=[P['win_warm'], P['win_warm'], P['win_pale']],
            alpha=(0.12, 0.3) if inside else (0.2, 0.5), tex=tex, quiet=True)))
    broadway_spec = (L['bank']['t'][1] + 70, FACADE + 140)

    # Pudong: generic towers (as flats) and low blocks behind the far bank
    main = {k: L[k] for k in ('pearl', 'jinmao', 'swfc', 'shanghai')}
    main_x = {k: v[0] * W for k, v in main.items()}
    widths = {'pearl': 42, 'jinmao': 30, 'swfc': 31, 'shanghai': 40}
    for _ in range(58):
        Z = rng.uniform(tip_Z + 200, 5600)
        x = rng.uniform(tip_x - 10, W + 80)
        X = cam.unx(x, Z)
        if X < pud_wl(min(Z, tip_Z)) + 60:
            continue
        near_cluster = np.exp(-((x - main_x['swfc']) / (0.12 * W)) ** 2)
        h = rng.uniform(45, 130) + near_cluster * rng.uniform(10, 140)
        hw = rng.uniform(13, 27)
        s = cam.scale(Z)
        # do not hide the four towers' silhouettes
        for k, (fx, fZ) in main.items():
            mx = main_x[k]
            if abs(x - mx) < (hw + widths[k]) * max(s, cam.scale(fZ)) + 6:
                lim = {'pearl': 0.15, 'jinmao': 0.30, 'swfc': 0.34, 'shanghai': 0.34}[k]
                top_lim = {'pearl': 468, 'jinmao': 421, 'swfc': 492, 'shanghai': 632}[k] * lim
                ytop = cam.base(fZ) - top_lim * cam.scale(fZ)
                h = min(h, (cam.base(Z) - ytop) / s)
        if h < 15:
            continue
        style = int(rng.integers(0, 4))
        items.append((Z, lambda x=x, Z=Z, h=h, hw=hw, style=style: generic_tower(cv, cam, x, Z, h, hw, rng, tex,
                                                                                 style=style)))
    # nearer mid-rise towers on the far bank, kept dark and low in contrast
    # (two carry a media facade, dark in the plate: the page draws a candlestick chart on the one and a ticker band
    # round the other)
    # (the chart's tower is wide, so its chart has room for candles that read: about 90 x 80 px on a laptop's picture)
    screens = {0.965: ('chart', -26.0, 26.0, 66.0, 112.0), 0.905: ('ticker', -17.0, 17.0, 74.0, 80.5)}
    for x_frac, zf, h, hw in ((0.965, 0.95, 140, 30), (1.03, 0.90, 180, 26), (0.905, 0.99, 105, 18)):
        x = x_frac * W
        Z = rZ + (tip_Z - rZ) * (1 - zf) + 260
        X = cam.unx(x, Z)
        if X < pud_wl(Z) + 40:
            continue
        items.append((Z, lambda x=x, Z=Z, h=h, hw=hw, sc_=screens.get(x_frac): generic_tower(
            cv, cam, x, Z, h, hw, rng, tex, style=2, det=0.5, dark=C('#161532'), screen=sc_)))
    # low blocks along the far bank
    for _ in range(46):
        Z = rng.uniform(rZ + 100, tip_Z + 500)
        X = pud_wl(min(Z, tip_Z)) + rng.uniform(55, 420)
        x = cam.p(X, 0, Z)[0]
        if x < tip_x - 10:
            continue
        w = rng.uniform(22, 60)
        h = rng.uniform(14, 44)
        items.append((np.hypot(X, Z), lambda X=X, Z=Z, w=w, h=h: land_box(cv, cam, X, Z, w, w, h, PUDONG, 0.4,
                                                                          rng, col=C('#141026'), lit=0.07, tex=tex)))

    items.append((L['shanghai'][1], lambda: shanghai_tower(cv, cam, L['shanghai'][0] * W, L['shanghai'][1], rng, tex)))
    items.append((L['swfc'][1], lambda: swfc(cv, cam, L['swfc'][0] * W, L['swfc'][1], sky, rng, tex)))
    items.append((L['jinmao'][1], lambda: jinmao(cv, cam, L['jinmao'][0] * W, L['jinmao'][1], rng, tex)))
    items.append((L['pearl'][1], lambda: pearl_tower(cv, cam, L['pearl'][0] * W, L['pearl'][1], rng, tex)))
    items.append((np.hypot(*bank.w(*broadway_spec)), lambda: broadway(cv, cam, bank, *broadway_spec, rng, tex)))
    # the bank beyond the creek, where it turns: drawn in depth order, so Lujiazui's waterfront hides its far part
    for spec in NORTH_ROW:
        X, Z = bank.w(spec['t'], FACADE)
        if cam.p(X, 0, Z)[0] > tip_x + 30:
            continue
        items.append((np.hypot(X, Z), lambda spec=spec: bund_building(cv, cam, bank, dict(spec, far=True), rng, tex)))

    # the near bank's ground first (the road, the promenade, its lamps and trees), then everything standing, far to
    # near: the Bund's buildings among the rest, so the far end of the row never covers what stands in front of it
    bund_ground(cv, cam, L, bank, rng, tex)
    tr = L['bank']['t']
    for spec in BUND_ROW:
        if not tr[0] <= spec['t'] <= tr[1]:
            continue
        X, Z = bank.w(spec['t'] + spec['w'] / 2, FACADE)
        if bank.w(spec['t'] + spec['w'], FACADE)[1] < 60:
            continue
        items.append((np.hypot(X, Z), lambda spec=spec: bund_building(cv, cam, bank, spec, rng, tex)))

    for _, fn in sorted(items, key=lambda it: -it[0]):
        cv.begin()
        fn()

    # on the promenade, nearer than anything that could cover them: the red lanterns, the bull, the skewer stall
    if not cam.refl:
        props.lantern_strings(cv, cam, L, bank, np.random.default_rng(rng_seed + 901))
        props.bull(cv, cam, L, bank)
        props.stall(cv, cam, L, bank)

    # the far bank's waterfront: trees, lamps and its pale embankment
    cv.begin()
    if not cam.refl:
        for Z in np.linspace(tip_Z - 20, rZ - 40, 140):
            X = pud_wl(Z) + rng.uniform(8, 22)
            p = cam.p(X, 0, Z)
            if p[0] < tip_x - 2:
                continue
            s = cam.scale(Z)
            r = rng.uniform(4, 7) * s
            cv.ellipse(p[0], p[1] - r * 0.9, r * rng.uniform(1.0, 1.6), r, P['tree'] * rng.uniform(0.9, 1.4),
                       n=14, lab=PUDONG, det=0.5)
        Z = tip_Z - 15
        while Z > rZ - 60:
            X = pud_wl(Z) + 3
            p = cam.p(X, 2.0, Z)
            if p[0] > tip_x and rng.random() > 0.1:
                col = P['lamp'] if rng.random() < 0.6 else P['lamp_pale']
                cv.dab(p[0], p[1], rng.uniform(1.4, 2.2), rng.uniform(1.3, 1.8), rng.uniform(0, np.pi), col,
                       rng.uniform(0.55, 0.95), Z=Z, kind='lamp', role='flamp')
            Z -= rng.uniform(22, 52)
        pts = [cam.p(pud_wl(Z), 0.0, Z) for Z in np.linspace(tip_Z, rZ - 80, 30)]
        top = [(x, y - 1.2) for x, y in pts]
        cv.poly(pts + top[::-1], C('#5a4c66'), lab=PUDONG, det=0.6)
        cv.line(pts, 0.8)

    return bank, pud_wl, tipX


def boat(cv, cam, L, rng):
    cv.begin()
    X, Z, hd = L['boat']
    dx, dz = np.sin(hd), np.cos(hd)
    nx, nz = dz, -dx
    ln, bw = 46.0, 11.0

    def q(a, b, c, d):
        return [(X + dx * a + nx * c, Z + dz * a + nz * c) for a, c in ((a, c), (b, c), (b, d), (a, d))]
    hull = ccw(q(-ln / 2, ln / 2, -bw / 2, bw / 2))
    quad_faces(cv, cam, hull, 2.6, lambda i, nx_, nz_, pts: C('#1b1628'), C('#3a2e3c'), BOAT, 1.0)
    cab = ccw(q(-ln / 2 + 6, ln / 2 - 9, -bw / 2 + 1.2, bw / 2 - 1.2))

    def cwin(i, a, b, nx_, nz_):
        if cam.refl:
            return
        lnf = np.hypot(b[0] - a[0], b[1] - a[1])
        ux, uz = (b[0] - a[0]) / lnf, (b[1] - a[1]) / lnf
        for deck, hgt in ((2.6, 4.2), (5.6, 7.0)):
            s0 = 1.5
            while s0 < lnf - 2:
                s1 = min(lnf - 1.5, s0 + rng.uniform(2.5, 6))
                p0 = cam.p(a[0] + ux * s0, (deck + hgt) / 2 + 0.3, a[1] + uz * s0)
                p1 = cam.p(a[0] + ux * s1, (deck + hgt) / 2 + 0.3, a[1] + uz * s1)
                sc = cam.scale(Z)
                cv.dab((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, np.hypot(p1[0] - p0[0], p1[1] - p0[1]) + 1,
                       max(1.3, 1.0 * sc), np.arctan2(p1[1] - p0[1], p1[0] - p0[0]),
                       P['win_warm'] if deck < 3 else P['win_pale'], 0.85, Z=Z, kind='boat')
                s0 = s1 + rng.uniform(0.8, 2.0)
    quad_faces(cv, cam, cab, 7.6, lambda i, a, b, pts: C('#2a2236'), C('#4a3e52'), BOAT, 1.0, base=2.6, face_cb=cwin)
    if not cam.refl:
        st = (X - dx * ln / 2, Z - dz * ln / 2)
        for k in range(16):
            back = rng.uniform(4, 110)
            side = rng.uniform(-0.35, 0.35) * back
            wx, wz = st[0] - dx * back + nx * side, st[1] - dz * back + nz * side
            p = cam.p(wx, 0, wz)
            s = cam.scale(wz)
            cv.dab(p[0], p[1], rng.uniform(4, 10) * s, max(1.1, 0.5 * s), 0.0, C('#6f6090'),
                   rng.uniform(0.15, 0.35), only=WATER, kind='wake')


def build(name, ss=2, actors=True):
    """The colour study for one crop. With actors=False the picture is drawn without what the page moves (the boat):
    every other random draw is the same, so the rest of the study is unchanged."""
    L = LAYOUTS[name]
    W, H, yh = L['W'], L['H'], L['yh']
    seed = L['seed']
    rng = np.random.default_rng(seed)
    cv = Canvas(W, H, ss)
    cam = Cam(L)
    sky = sky_fn(L, np.random.default_rng(seed + 1))
    tex = Field(np.random.default_rng(seed + 3), W, H, 9, 9, 3)
    bank = Bank(L)
    tip_x, tip_Z = L['tip']
    rZ = L['right'][0]

    # sky over everything, the land, then the water
    cv.begin()
    cv.poly([(0, 0), (W, 0), (W, yh + 2), (0, yh + 2)], sky, lab=SKY, det=0.0)
    cv.line([(-20, yh), (W + 20, yh)], 0.5, kind='construct', oid=False)
    props.moon(cv, L)
    lnoise = Field(np.random.default_rng(seed + 4), W, H, 24, 60, 3)

    def landfill(yy, xx):
        t = np.clip((yy - yh) / (H - yh), 0, 1)
        c = P['land_far'] + (P['land'] - P['land_far']) * smooth(0.0, 0.2, t)[..., None]
        return c * (1 + 0.10 * lnoise(yy, xx)[..., None])
    cv.begin()
    cv.poly([(-10, yh - 1), (W + 10, yh - 1), (W + 10, H + 10), (-10, H + 10)], landfill, lab=PUXI, det=0.2)

    # the river: from the foot of the picture up the near bank's edge, round the bend where it turns right and
    # closes the view, to the far bank's tip, and down the far bank to the right edge
    ta = bank.t_at_Z(cam.f * cam.eh / (H + 200 - yh))
    near_edge = []
    for t in np.arange(ta, L['bank']['t'][1] + 200, 6.0):
        X, Z = bank.w(t, 0)
        p = cam.p(X, 0, Z)
        if p[0] > tip_x - 4:
            break
        near_edge.append(p)
    tip_y = cam.base(tip_Z)
    r_y = cam.base(rZ)
    water_poly = (near_edge + [(tip_x, max(near_edge[-1][1], yh + 2)), (tip_x, tip_y), (W + 40, r_y),
                               (W + 40, H + 60), (near_edge[0][0], H + 60)])
    wf = water_fn(L, np.random.default_rng(seed + 2))
    cv.begin()
    cv.poly(water_poly, wf, lab=WATER, det=0.12, ang=0.0, angw=2.5)
    cv.line(near_edge, 1.0)
    cv.line([(tip_x, tip_y), (W + 40, r_y)], 0.9)
    # construction lines: the river's edges run to the vanishing point on the horizon
    for p in (near_edge[0], cam.p(bank.w(ta, FACADE)[0], 0, bank.w(ta, FACADE)[1])):
        cv.line([(cam.cx + (p[0] - cam.cx) * 0.12, yh + (p[1] - yh) * 0.12), (p[0], p[1])], 0.35, kind='construct',
                oid=False)

    draw(cv, cam, L, seed + 10, sky, tex)
    if actors:
        boat(cv, cam, L, np.random.default_rng(seed + 20))

    # reflections: the same scene mirrored in the water plane, smeared and broken by ripples
    rc = Canvas(W, H, ss, refl=True)
    rcam = Cam(L, refl=True)
    draw(rc, rcam, L, seed + 10, sky, tex)
    if actors:
        boat(rc, rcam, L, np.random.default_rng(seed + 20))

    out = finish(cv, rc, L, seed)
    out['cloud'] = sky.dens
    stars(out, L, np.random.default_rng(seed + 30))
    out['dabs'] = reflect_dabs(out, L, np.random.default_rng(seed + 40))
    return out


def down(a, ss):
    if ss == 1:
        return a
    h, w = a.shape[0] // ss, a.shape[1] // ss
    return a[:h * ss, :w * ss].reshape(h, ss, w, ss, *a.shape[2:]).mean(axis=(1, 3))


def finish(cv, rc, L, seed):
    ss = cv.ss
    W, H, yh = L['W'], L['H'], L['yh']
    rng = np.random.default_rng(seed + 5)
    rgb = down(cv.rgb, ss)
    lab = cv.lab[ss // 2::ss, ss // 2::ss][:H, :W].copy()
    ang = cv.ang[ss // 2::ss, ss // 2::ss][:H, :W].copy()
    angw = cv.angw[ss // 2::ss, ss // 2::ss][:H, :W].copy()
    det = down(cv.det, ss)
    dabs = visible_dabs(cv)
    sky = lab == SKY
    wave = 0.22 * noise(rng, H, W, 260, 520) + 0.06
    ang = np.where(sky, wave, ang).astype(np.float32)
    angw = np.where(sky, 0.55, angw).astype(np.float32)
    rr = down(rc.rgb, ss)
    ra = down(rc.alpha, ss)
    # smear the mirror image down the water, more strongly further from the bank
    rr = rr * ra[..., None]
    rows = np.arange(H, dtype=np.float32)[:, None]
    dist = np.clip((rows - yh) / (H - yh), 0, 1)
    sm1 = ndi.gaussian_filter(rr, (6, 1.2, 0))
    sm2 = ndi.gaussian_filter(rr, (22, 2.5, 0))
    a1 = ndi.gaussian_filter(ra, (6, 1.2))
    a2 = ndi.gaussian_filter(ra, (22, 2.5))
    k = smooth(0.0, 0.5, dist)
    rr = sm1 * (1 - k[..., None]) + sm2 * k[..., None]
    ra = a1 * (1 - k) + a2 * k
    # horizontal ripple breakup
    rip = noise(rng, H, W, 2.5, 60) * 0.55 + noise(rng, H, W, 6, 180) * 0.45
    brk = np.clip(0.55 + 0.75 * rip, 0, 1.4)
    rr = rr * brk[..., None]
    ra = np.clip(ra * brk, 0, 1)
    water = lab == WATER
    strength = 0.80 * (1 - 0.30 * dist)
    m = (ra * strength * water)[..., None]
    rgb = rgb * (1 - m * 0.85) + rr * 0.85 * strength[..., None] * water[..., None]
    det = np.where(water, np.maximum(det, np.clip(ra * 0.6, 0, 0.5)), det)
    # soft coverage of the regions whose strokes are kept inside them (anti-aliased edges for the painter)
    cov = {k: down((cv.lab == k).astype(np.float32), ss) for k in (TOWER, BUND, BOAT, WATER, PUDONG, FAR, PUXI)}
    return dict(rgb=np.clip(rgb, 0, 1).astype(np.float32), label=lab, angle=ang, angle_w=angw,
                detail=det.astype(np.float32), dabs=dabs, layout=L, cov=cov, sketch=cv.sk, anchors=cv.anchors,
                oid=cv.oid, ss=ss)


def visible_dabs(cv):
    """Drop the lights of anything hidden behind a nearer object (they were drawn before it covered them)."""
    ss, oid = cv.ss, cv.oid
    keep = []
    for d in cv.dabs:
        x, y = int(d['x'] * ss), int(d['y'] * ss)
        if not (0 <= x < cv.w and 0 <= y < cv.h):
            continue
        win = oid[max(0, y - ss):y + ss + 1, max(0, x - ss):x + ss + 1]
        if (win == d['oid']).any():
            keep.append(d)
    return keep


def stars(out, L, rng):
    W, H, yh = L['W'], L['H'], L['yh']
    tx, ty = L['text']
    n = int(W * H / 26000)
    lab = out['label']
    for _ in range(n):
        x, y = rng.uniform(0, W), rng.uniform(0, yh * 0.62)
        y = y * rng.uniform(0.3, 1.0)
        if lab[int(min(y, H - 1)), int(min(x, W - 1))] != SKY:
            continue
        inside = x < tx * W and y < ty * H
        if inside and rng.random() < 0.8:
            continue
        a = rng.uniform(0.12, 0.28) if inside else rng.uniform(0.35, 0.95) * (1 - y / yh * 0.6)
        sz = rng.uniform(1.4, 2.6) if rng.random() < 0.85 else rng.uniform(2.6, 3.4)
        out['dabs'].append(dict(x=x, y=y, len=sz, wd=sz * 0.9, ang=rng.uniform(0, np.pi), col=P['star'] *
                                rng.uniform(0.8, 1.0), a=a, Z=None, only=SKY, kind='star'))


def reflect_dabs(out, L, rng):
    """Each reflected light becomes a broken column of short horizontal strokes on the water."""
    W, H, yh, f, eh = L['W'], L['H'], L['yh'], L['f'], L['eh']
    lab = out['label']
    res = []
    for i, d in enumerate(out['dabs']):
        d['uid'] = i
        res.append(d)
        Z = d['Z']
        if Z is None or d['kind'] == 'wake':
            continue
        yb = yh + f * eh / Z
        yr = 2 * yb - d['y']
        if not (0 <= yr < H and 0 <= d['x'] < W):
            continue
        n = int(rng.integers(0, 3))
        bright = float(d['col'].mean()) * d['a']
        if d['kind'] in ('lamp', 'boat'):
            n += 4
        spread = max(3.0, (yr - yh) * 0.05)
        for k in range(n):
            yy = yr + rng.normal(0, 1) * spread * (1.0 + 0.4 * k)
            xx = d['x'] + rng.normal(0, 0.8) + rng.normal(0, 0.012) * (yy - yh)
            ix, iy = int(np.clip(xx, 0, W - 1)), int(np.clip(yy, 0, H - 1))
            if lab[iy, ix] != WATER:
                continue
            ln = max(3.0, d['wd'] * rng.uniform(2.0, 5.0) + (yy - yh) * 0.02 * rng.uniform(0.5, 2))
            res.append(dict(x=xx, y=yy, len=ln, wd=max(1.1, d['wd'] * 0.6), ang=0.0, col=d['col'] * 0.9,
                            a=d['a'] * rng.uniform(0.25, 0.6) * min(1.0, 0.4 + bright), Z=None, only=WATER,
                            kind='refl', parent=i))
    return res
