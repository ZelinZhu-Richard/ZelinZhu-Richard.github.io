"""Small jointed figures, posed in 3D and drawn lit, for the Shanghai painting's moving layer.

A figure is a set of parts (tapered capsules, ellipses, polygons, lines) placed by a skeleton in the figure's own
3D frame (forward, up, right), turned to face a direction (yaw) and seen by an orthographic camera tilted down a
little (TILT), like the painting's camera looking down at the promenade. Each part is drawn supersampled with a
normal of its own (round across its axis) and lit by the scene's lights: the promenade lamps (warm, from the river
side and above), the floodlit Bund behind the walkers (pale, from the left), a cool rim from Pudong, and the night.
Parts are drawn far to near. Frame.done() averages the supersampled buffer down to sprite pixels with premultiplied
alpha (soft, exact edges: no dark or light halo against any ground) and returns RGBA.
"""
import numpy as np
from PIL import Image, ImageDraw

TILT = np.radians(12.0)


def hexc(h, k=1.0):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)], np.float32) * k


def unit(v):
    v = np.asarray(v, np.float64)
    return v / (np.linalg.norm(v) + 1e-12)


class Light:
    """Lights in screen space: x right, y up, z towards the viewer."""

    def __init__(self, amb, key, key_dir, fill=None, fill_dir=None, rim=None, rim_dir=None):
        self.amb = hexc(amb) if isinstance(amb, str) else np.asarray(amb, np.float32)
        self.key = hexc(key) if isinstance(key, str) else np.asarray(key, np.float32)
        self.kd = unit(key_dir)
        self.fill = hexc(fill) if isinstance(fill, str) else (np.zeros(3, np.float32) if fill is None else fill)
        self.fd = unit(fill_dir if fill_dir is not None else (-1, 0, 0.3))
        self.rim = hexc(rim) if isinstance(rim, str) else (np.zeros(3, np.float32) if rim is None else rim)
        self.rd = unit(rim_dir if rim_dir is not None else (1, 0.2, -0.6))


# the promenade at night: lamps along the river wall (to the walkers' right and above), the Bund's floodlit stone
# behind them on the left, Pudong's pink and blue over the water
PROM = Light(amb='#3b3552', key='#ffd49a', key_dir=(0.62, 0.55, 0.45), fill='#8e86a6', fill_dir=(-0.85, 0.15, 0.35),
             rim='#b06fb0', rim_dir=(0.8, 0.3, -0.5))


class Frame:
    def __init__(self, w, h, ax, ay, ss=8, light=PROM):
        self.w, self.h, self.ax, self.ay, self.ss = w, h, ax, ay, ss
        self.rgb = np.zeros((h * ss, w * ss, 3), np.float32)
        self.a = np.zeros((h * ss, w * ss), np.float32)
        self.light = light
        self.items = []

    # sprite px (origin at the anchor, y up) -> supersampled raster coordinates
    def R(self, p):
        return ((self.ax + p[0]) * self.ss, (self.ay - p[1]) * self.ss)

    def shade(self, base, n, emissive=0.0, gloss=0.0, flat=0.0):
        L = self.light
        nx, ny, nz = n
        dk = np.clip(nx * L.kd[0] + ny * L.kd[1] + nz * L.kd[2], 0, 1)
        dfl = np.clip(nx * L.fd[0] + ny * L.fd[1] + nz * L.fd[2], 0, 1)
        rim_t = np.clip(1 - nz, 0, 1) ** 2 * np.clip(nx * L.rd[0] + ny * L.rd[1], 0, 1)
        if flat:
            dk = dk * (1 - flat) + flat * 0.6
            dfl = dfl * (1 - flat) + flat * 0.3
        lit = (L.amb[None, None, :] + L.key[None, None, :] * dk[..., None] + L.fill[None, None, :] * dfl[..., None])
        c = base[None, None, :] * lit + L.rim[None, None, :] * rim_t[..., None] * 0.55
        if gloss:
            h = unit(np.asarray(L.kd) + np.array([0, 0, 1.0]))
            sp = np.clip(nx * h[0] + ny * h[1] + nz * h[2], 0, 1) ** 18
            c = c + L.key[None, None, :] * sp[..., None] * gloss
        if emissive:
            c = c * (1 - emissive) + base[None, None, :] * emissive
        return c

    def _over(self, x0, y0, m, col):
        sl = (slice(y0, y0 + m.shape[0]), slice(x0, x0 + m.shape[1]))
        rgb, a = self.rgb[sl], self.a[sl]
        rgb += m[..., None] * (col - rgb)
        a += m * (1 - a)

    def _box(self, xs, ys, pad):
        ss = self.ss
        x0 = int(max(0, np.floor(min(xs) - pad)))
        x1 = int(min(self.w * ss, np.ceil(max(xs) + pad) + 1))
        y0 = int(max(0, np.floor(min(ys) - pad)))
        y1 = int(min(self.h * ss, np.ceil(max(ys) + pad) + 1))
        if x1 <= x0 or y1 <= y0:
            return None
        return x0, x1, y0, y1

    def capsule(self, p0, p1, r0, r1, base, n_bias=(0, 0, 0), **kw):
        """A tapered capsule from p0 (radius r0) to p1 (r1), sprite px. Round across its axis and at its ends."""
        ss = self.ss
        a, b = np.array(self.R(p0)), np.array(self.R(p1))
        r0s, r1s = r0 * ss, r1 * ss
        bx = self._box([a[0], b[0]], [a[1], b[1]], max(r0s, r1s) + 2)
        if bx is None:
            return
        x0, x1, y0, y1 = bx
        yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32) + 0.5
        ab = b - a
        l2 = float(ab @ ab)
        t = np.clip(((xx - a[0]) * ab[0] + (yy - a[1]) * ab[1]) / (l2 + 1e-9), 0, 1) if l2 > 1e-9 else np.zeros_like(xx)
        px, py = a[0] + t * ab[0], a[1] + t * ab[1]
        r = r0s + (r1s - r0s) * t
        dx, dy = xx - px, yy - py
        d = np.sqrt(dx * dx + dy * dy)
        m = (d <= r).astype(np.float32)
        if not m.any():
            return
        rr = np.maximum(r, 1e-3)
        nx, ny = dx / rr, -dy / rr
        nz = np.sqrt(np.clip(1 - nx * nx - ny * ny, 0, 1))
        nx, ny, nz = nx + n_bias[0], ny + n_bias[1], nz + n_bias[2]
        nn = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6
        col = self.shade(base, (nx / nn, ny / nn, nz / nn), **kw)
        self._over(x0, y0, m, col)

    def ellipse(self, c, rx, ry, base, rot=0.0, n_bias=(0, 0, 0), clip=None, **kw):
        ss = self.ss
        cx, cy = self.R(c)
        rxs, rys = rx * ss, ry * ss
        R_ = max(rxs, rys) + 2
        bx = self._box([cx - R_, cx + R_], [cy - R_, cy + R_], 0)
        if bx is None:
            return
        x0, x1, y0, y1 = bx
        yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32) + 0.5
        cr, sr = np.cos(rot), np.sin(rot)
        u = ((xx - cx) * cr - (yy - cy) * sr) / max(rxs, 1e-3)
        v = ((xx - cx) * sr + (yy - cy) * cr) / max(rys, 1e-3)
        q = u * u + v * v
        m = (q <= 1).astype(np.float32)
        if clip is not None:
            m *= clip(xx, yy)
        if not m.any():
            return
        nx = u * cr + v * sr
        ny = -(-u * sr + v * cr)
        nz = np.sqrt(np.clip(1 - q, 0, 1))
        nx, ny, nz = nx + n_bias[0], ny + n_bias[1], nz + n_bias[2]
        nn = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6
        col = self.shade(base, (nx / nn, ny / nn, nz / nn), **kw)
        self._over(x0, y0, m, col)

    def poly(self, pts, base, axis=None, w0=1.0, w1=1.0, normal=(0, 0, 1), **kw):
        """A polygon (sprite px). Lit round across axis=(p0, p1) with half-widths w0..w1, or flat with normal."""
        ss = self.ss
        P = [self.R(p) for p in pts]
        xs, ys = [p[0] for p in P], [p[1] for p in P]
        bx = self._box(xs, ys, 2)
        if bx is None:
            return
        x0, x1, y0, y1 = bx
        im = Image.new('L', (x1 - x0, y1 - y0), 0)
        ImageDraw.Draw(im).polygon([(x - x0, y - y0) for x, y in P], fill=255)
        m = np.asarray(im, np.float32) / 255.0
        if not m.any():
            return
        yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32) + 0.5
        if axis is not None:
            a, b = np.array(self.R(axis[0])), np.array(self.R(axis[1]))
            ab = b - a
            l2 = float(ab @ ab) + 1e-9
            t = np.clip(((xx - a[0]) * ab[0] + (yy - a[1]) * ab[1]) / l2, 0, 1)
            px, py = a[0] + t * ab[0], a[1] + t * ab[1]
            w = (w0 + (w1 - w0) * t) * ss
            perp = np.array([-ab[1], ab[0]]) / np.sqrt(l2)
            s = ((xx - px) * perp[0] + (yy - py) * perp[1]) / np.maximum(w, 1e-3)
            s = np.clip(s, -1, 1)
            nx, ny = s * perp[0], -s * perp[1]
            nz = np.sqrt(np.clip(1 - s * s, 0, 1)) + 0.15
        else:
            nx = np.full_like(xx, normal[0])
            ny = np.full_like(xx, normal[1])
            nz = np.full_like(xx, normal[2])
        nn = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6
        col = self.shade(base, (nx / nn, ny / nn, nz / nn), **kw)
        self._over(x0, y0, m, col)

    def line(self, pts, width, col, alpha=1.0):
        """An unlit line (a string, a leash): drawn as round-ended segments."""
        ss = self.ss
        col = np.asarray(col, np.float32)
        for p0, p1 in zip(pts[:-1], pts[1:]):
            a, b = np.array(self.R(p0)), np.array(self.R(p1))
            r = width * ss / 2
            bx = self._box([a[0], b[0]], [a[1], b[1]], r + 2)
            if bx is None:
                continue
            x0, x1, y0, y1 = bx
            yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32) + 0.5
            ab = b - a
            l2 = float(ab @ ab) + 1e-9
            t = np.clip(((xx - a[0]) * ab[0] + (yy - a[1]) * ab[1]) / l2, 0, 1)
            d = np.hypot(xx - (a[0] + t * ab[0]), yy - (a[1] + t * ab[1]))
            m = (d <= r).astype(np.float32) * alpha
            if m.any():
                self._over(x0, y0, m, col[None, None, :])

    def glow(self, c, r, col, k=1.0):
        """A soft light (a lantern's, a window's) added over what is there, with its own alpha."""
        ss = self.ss
        cx, cy = self.R(c)
        rs = r * ss
        bx = self._box([cx - 2 * rs, cx + 2 * rs], [cy - 2 * rs, cy + 2 * rs], 0)
        if bx is None:
            return
        x0, x1, y0, y1 = bx
        yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32) + 0.5
        g = np.exp(-((xx - cx) ** 2 + (yy - cy) ** 2) / (2 * (rs * 0.6) ** 2)) * k
        sl = (slice(y0, y1), slice(x0, x1))
        col = np.asarray(col, np.float32)
        rgb, a = self.rgb[sl], self.a[sl]
        # premultiplied: add light, and as much coverage as the light brings
        pm = rgb * a[..., None] + g[..., None] * col[None, None, :]
        a2 = np.clip(a + g * (1 - a) * 0.85, 0, 1)
        rgb[:] = pm / np.maximum(a2, 1e-4)[..., None]
        a[:] = a2

    def done(self):
        ss = self.ss
        H, W = self.h, self.w
        a = self.a.reshape(H, ss, W, ss).mean(axis=(1, 3))
        pm = (self.rgb * self.a[..., None]).reshape(H, ss, W, ss, 3).mean(axis=(1, 3))
        rgb = pm / np.maximum(a, 1e-5)[..., None]
        rgb = np.where(a[..., None] > 1e-4, rgb, 0)
        return np.clip(rgb, 0, 1).astype(np.float32), np.clip(a, 0, 1).astype(np.float32)


class Pose:
    """A skeleton in the figure's frame (f forward, u up, r right, px), seen at a yaw: 0 faces right, 90 away from
    the viewer, -90 towards the viewer."""

    def __init__(self, yaw_deg):
        y = np.radians(yaw_deg)
        self.F = np.array([np.cos(y), 0.0, -np.sin(y)])
        self.U = np.array([0.0, 1.0, 0.0])
        self.Rt = np.array([np.sin(y), 0.0, np.cos(y)])

    def w(self, f, u, r):
        return self.F * f + self.U * u + self.Rt * r

    def s(self, f, u, r):
        """Screen (x, y up) and depth (towards the viewer) of a body point."""
        p = self.w(f, u, r)
        x = p[0]
        yu = p[1] * np.cos(TILT) - p[2] * np.sin(TILT)
        dz = p[2] * np.cos(TILT) + p[1] * np.sin(TILT)
        return (float(x), float(yu)), float(dz)


def ik2(hip, foot, l1, l2, bend=1.0):
    """Two-bone limb in the sagittal plane (f, u): the knee of a hip-to-foot chain, bending forward (bend=1) or
    back (bend=-1)."""
    hf, hu = hip
    ff, fu = foot
    dx, dy = ff - hf, fu - hu
    d = max(1e-6, min(np.hypot(dx, dy), l1 + l2 - 1e-4))
    a = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
    h = np.sqrt(max(0.0, l1 * l1 - a * a))
    ux, uy = dx / d, dy / d
    mx, my = hf + ux * a, hu + uy * a
    # the perpendicular that points forward (+f) for a leg hanging down
    px, py = -uy, ux
    if px * bend < 0:
        px, py = -px, -py
    return (mx + px * h, my + py * h)
