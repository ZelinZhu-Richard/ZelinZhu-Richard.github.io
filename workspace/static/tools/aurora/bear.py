"""The polar bear: a smooth-union signed distance field, sphere-traced in numpy.

Bear space is in metres: x runs forward (to the nose), y up from the ice, z to the bear's left side. The body is
built from ellipsoids and round cones joined with a smooth minimum, so the forms flow into each other the way
fur-covered muscle does. Proportions follow a large male: about 2.6 m nose to tail, the hips (about 1.25 m) a
little higher than the shoulders (about 1.13 m), a long neck, a small long head with a straight "Roman" profile.

The legs are built joint by joint, as a bear's are. A foreleg: the upper arm from the shoulder back to the elbow,
which sits close under the chest, the heavy forearm forward and down to the wrist, the wrist's knob, then the broad
paw, its sole flat on the ice, five toes and short dark claws at its front. A hind leg: the big ham, the knee forward
under the belly, the shank back and down to the heel (the hock), and the long flat foot of a plantigrade animal,
heel to toes on the ice, with its toes and claws. The head: a rounded crown, a soft brow over a small dark eye, a
deep cheek, the long muzzle ending in a broad blunt nose, the lower jaw under it, and small round ears set low on
the sides. The pose is a slow walk with the head raised a little: the near foreleg planted, the far one lifting
back with its wrist bent, the near hind leg pushing off with the heel up, the far one planted forward.

`render(...)` places the bear in a level pinhole camera and returns, at the output resolution:
colour (shaded), coverage, a ground-shading factor (cast shadow and occlusion on the ice around the feet), the fur
direction as a screen angle (back and down over the body, following its form; down the legs), and a mask of the
dark parts (nose, eyes, lips, claws).
"""
import numpy as np

F32 = np.float32


# ---------------------------------------------------------------- distance primitives (vectorised over (N, 3))
def _ellipsoid(p, c, r, pitch=0.0):
    q = p - np.asarray(c, F32)
    if pitch:
        cs, sn = np.cos(pitch), np.sin(pitch)
        x = q[:, 0] * cs + q[:, 1] * sn
        y = -q[:, 0] * sn + q[:, 1] * cs
        q = np.stack([x, y, q[:, 2]], 1)
    r = np.asarray(r, F32)
    k0 = np.linalg.norm(q / r, axis=1)
    k1 = np.linalg.norm(q / (r * r), axis=1)
    return k0 * (k0 - 1.0) / np.maximum(k1, 1e-6)


def _cone(p, a, b, r1, r2):
    """Round cone between points a and b with radii r1 and r2 (after Inigo Quilez)."""
    a = np.asarray(a, F32)
    b = np.asarray(b, F32)
    ba = b - a
    l2 = float(ba @ ba)
    rr = r1 - r2
    a2 = l2 - rr * rr
    il2 = 1.0 / l2
    pa = p - a
    y = pa @ ba
    z = y - l2
    w = pa * l2 - ba[None, :] * y[:, None]
    x2 = np.einsum('ij,ij->i', w, w)
    y2 = y * y * l2
    z2 = z * z * l2
    k = np.sign(rr) * rr * rr * x2
    d1 = np.sqrt(x2 + z2) * il2 - r2
    d2 = np.sqrt(x2 + y2) * il2 - r1
    d3 = (np.sqrt(np.maximum(x2 * a2 * il2, 0)) + y * rr) * il2 - r1
    return np.where(np.sign(z) * a2 * z2 > k, d1, np.where(np.sign(y) * a2 * y2 < k, d2, d3))


def _smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


# ---------------------------------------------------------------- the bear
# parts: (name, kind, args, blend k, fur direction in bear space)
FWD = (1.0, 0.0, 0.0)
DRAPE = (1.0, 0.28, 0.0)  # fur on the flanks lies back and a little down
DOWN = (0.0, -1.0, 0.0)


def _leg(name, pts, rads, k=0.07, fur=DOWN):
    out = []
    for i in range(len(pts) - 1):
        out.append((f'{name}{i}', 'cone', (pts[i], pts[i + 1], rads[i], rads[i + 1]), k if i == 0 else 0.06, fur))
    return out


def _paw(name, heel, toe, r0, r1, z, sole_y=0.032, width=0.125, spread=0.0):
    """A broad paw from the wrist or heel to the toes, its sole on the ice, five toes at its front."""
    out = [(f'{name}top', 'cone', (heel, toe, r0, r1), 0.05, FWD)]
    hx, hy = heel[0], heel[1]
    tx, ty = toe[0], toe[1]
    length = abs(tx - hx)
    cxs = (hx + tx) / 2
    flat = ty < 0.12 and hy < 0.16
    if flat:
        out.append((f'{name}sole', 'ell', ((cxs + 0.01, sole_y, z), (length * 0.62 + 0.04, 0.036, width), 0.0),
                    0.05, FWD))
    # the toes: round lumps in an arc across the front of the paw, standing a little proud of it
    fwd = 1.0 if tx > hx else -1.0
    for i, dz in enumerate((-0.074, -0.037, 0.0, 0.037, 0.072)):
        back = 0.014 * abs(i - 2) ** 1.3
        out.append((f'{name}toe{i}', 'ell', ((tx + fwd * (0.052 - back), ty - 0.010 + spread * i, z + dz),
                                             (0.038, 0.032, 0.023), 0.0), 0.010, FWD))
    return out


def parts(pose=None):
    p = dict(pose or {})
    hz = 0.17  # half the track width
    hu = p.get('head_up', 0.0)  # extra lift of the head, metres
    P = [
        ('rump', 'ell', ((-0.57, 0.90, 0.0), (0.40, 0.345, 0.36), 0.16), None, DRAPE),
        ('belly', 'ell', ((-0.10, 0.82, 0.0), (0.64, 0.31, 0.36), 0.03), 0.16, DRAPE),
        ('chest', 'ell', ((0.40, 0.80, 0.0), (0.33, 0.33, 0.31), -0.20), 0.14, DRAPE),
        ('withers', 'ell', ((0.20, 0.95, 0.0), (0.40, 0.18, 0.25), -0.10), 0.12, FWD),
        ('neck', 'cone', ((0.52, 0.93, 0.0), (1.06, 1.06 + hu, 0.0), 0.245, 0.150), 0.13, (0.95, 0.25, 0.0)),
        # the head: crown, brow, cheeks, the long muzzle and its blunt nose, the jaw and chin
        ('skull', 'ell', ((1.14, 1.105 + hu, 0.0), (0.165, 0.128, 0.118), 0.10), 0.07, FWD),
        ('brow', 'ell', ((1.25, 1.148 + hu, 0.0), (0.070, 0.040, 0.088), -0.05), 0.04, FWD),
        ('cheek', 'ell', ((1.17, 1.040 + hu, 0.0), (0.110, 0.080, 0.112), 0.15), 0.05, FWD),
        ('muzzle', 'cone', ((1.24, 1.095 + hu, 0.0), (1.49, 1.052 + hu, 0.0), 0.086, 0.064), 0.05, FWD),
        ('nosepad', 'ell', ((1.515, 1.052 + hu, 0.0), (0.040, 0.046, 0.054), 0.0), 0.03, FWD),
        ('jaw', 'cone', ((1.18, 1.012 + hu, 0.0), (1.44, 0.995 + hu, 0.0), 0.066, 0.042), 0.04, FWD),
        ('chin', 'ell', ((1.405, 0.992 + hu, 0.0), (0.052, 0.034, 0.050), 0.0), 0.03, FWD),
        ('earL', 'ell', ((1.075, 1.218 + hu, 0.088), (0.030, 0.036, 0.020), 0.25), 0.020, (0, 1, 0)),
        ('earR', 'ell', ((1.075, 1.218 + hu, -0.088), (0.030, 0.036, 0.020), 0.25), 0.020, (0, 1, 0)),
        ('tail', 'ell', ((-0.95, 0.93, 0.0), (0.07, 0.055, 0.055), 0.4), 0.05, FWD),
    ]
    # the near foreleg (z > 0, towards the camera), planted: shoulder, upper arm back to the elbow, the heavy
    # forearm down and forward to the wrist, the wrist's knob, the paw
    z = hz
    P += [('fNarm', 'cone', ((0.44, 0.70, z - 0.02), (0.33, 0.46, z), 0.175, 0.135), 0.08, DOWN),
          ('fNelbow', 'ell', ((0.30, 0.47, z - 0.01), (0.10, 0.10, 0.11), 0.0), 0.06, DOWN),
          ('fNfore', 'cone', ((0.33, 0.44, z), (0.45, 0.15, z + 0.01), 0.128, 0.088), 0.05, DOWN),
          ('fNback', 'ell', ((0.30, 0.36, z), (0.075, 0.11, 0.09), 0.25), 0.05, DOWN),
          ('fNwrist', 'ell', ((0.46, 0.125, z + 0.01), (0.090, 0.075, 0.095), 0.0), 0.035, DOWN)]
    P += _paw('fNpaw', (0.47, 0.095, z + 0.01), (0.64, 0.045, z + 0.015), 0.088, 0.060, z + 0.015)
    # the far foreleg, swinging: the elbow back, the wrist bent, the paw hanging with its sole turned back
    z = -hz
    P += [('fFarm', 'cone', ((0.36, 0.70, z + 0.02), (0.25, 0.47, z), 0.170, 0.130), 0.08, DOWN),
          ('fFelbow', 'ell', ((0.22, 0.48, z + 0.01), (0.10, 0.10, 0.11), 0.0), 0.06, DOWN),
          ('fFfore', 'cone', ((0.24, 0.45, z), (0.11, 0.22, z), 0.125, 0.085), 0.05, DOWN),
          ('fFwrist', 'ell', ((0.10, 0.20, z), (0.085, 0.075, 0.090), 0.0), 0.035, DOWN)]
    P += _paw('fFpaw', (0.09, 0.18, z), (0.00, 0.095, z), 0.085, 0.060, z, spread=0.0)
    # the near hind leg, pushing off: the ham, the knee under the belly, the shank back to the raised heel, the
    # foot from the heel down to its toes on the ice
    z = hz + 0.02
    P += [('hNham', 'ell', ((-0.60, 0.70, z - 0.05), (0.25, 0.30, 0.20), 0.25), 0.10, DOWN),
          ('hNthigh', 'cone', ((-0.62, 0.78, z - 0.02), (-0.50, 0.47, z), 0.20, 0.145), 0.08, DOWN),
          ('hNknee', 'ell', ((-0.49, 0.47, z), (0.10, 0.09, 0.10), 0.0), 0.05, DOWN),
          ('hNshank', 'cone', ((-0.50, 0.45, z), (-0.78, 0.22, z - 0.01), 0.130, 0.085), 0.05, DOWN),
          ('hNhock', 'ell', ((-0.80, 0.21, z - 0.01), (0.075, 0.080, 0.085), 0.0), 0.035, DOWN)]
    P += _paw('hNfoot', (-0.80, 0.19, z - 0.01), (-0.60, 0.045, z - 0.01), 0.080, 0.062, z - 0.01)
    # the far hind leg, planted forward: the heel low behind, the long foot flat on the ice
    z = -hz - 0.02
    P += [('hFham', 'ell', ((-0.54, 0.70, z + 0.05), (0.24, 0.29, 0.19), 0.15), 0.10, DOWN),
          ('hFthigh', 'cone', ((-0.56, 0.78, z + 0.02), (-0.36, 0.47, z), 0.195, 0.140), 0.08, DOWN),
          ('hFknee', 'ell', ((-0.35, 0.47, z), (0.10, 0.09, 0.10), 0.0), 0.05, DOWN),
          ('hFshank', 'cone', ((-0.36, 0.45, z), (-0.52, 0.14, z), 0.128, 0.085), 0.05, DOWN),
          ('hFhock', 'ell', ((-0.53, 0.115, z), (0.075, 0.072, 0.085), 0.0), 0.035, DOWN)]
    P += _paw('hFfoot', (-0.54, 0.085, z), (-0.29, 0.045, z), 0.080, 0.062, z)
    return P


class Bear:
    def __init__(self, pose=None, seed=11):
        self.parts = parts(pose)
        rng = np.random.default_rng(seed)
        # smooth "fur" relief: a few random plane waves
        self.wk = rng.normal(0, 1, (7, 3)).astype(F32)
        self.wk /= np.linalg.norm(self.wk, axis=1, keepdims=True)
        self.wk *= rng.uniform(14, 30, (7, 1)).astype(F32)
        self.wph = rng.uniform(0, 2 * np.pi, 7).astype(F32)
        self.names = [p[0] for p in self.parts]
        # dark features (separate from the union; coloured, not shaped), found on the surface
        hu = (pose or {}).get('head_up', 0.0)
        self.nose = (self._on_surface(1.62, 1.055 + hu, 0.0, axis=0), 0.050)
        eye = self._on_surface(1.245, 1.128 + hu, 0.30, axis=2)
        self.eye = (eye, 0.019)
        self.eyeR = (eye * np.array([1, 1, -1], F32), 0.019)
        # the claws: short dark hooks at the front of every toe
        self.claws = []
        for part in self.parts:
            if 'toe' in part[0] and part[1] == 'ell':
                c = np.asarray(part[2][0], F32)
                fwd = 1.0 if not part[0].startswith('fF') else -1.0
                self.claws.append((np.array([c[0] + fwd * 0.040, c[1] - 0.018, c[2]], F32), 0.0085))

    def _on_surface(self, x, y, z, axis):
        """March from outside along one axis back to the surface."""
        p = np.array([[x, y, z]], F32)
        d = np.zeros(3, F32)
        d[axis] = -1.0
        for _ in range(80):
            dist = self.sdf(p)[0]
            if abs(dist) < 1e-4:
                break
            p = p + d[None, :] * dist * 0.8
        return p[0].astype(F32)

    def prim(self, p, part):
        _, kind, args, _, _ = part
        if kind == 'ell':
            return _ellipsoid(p, args[0], args[1], args[2])
        return _cone(p, *args)

    def sdf(self, p, want_part=False):
        d = None
        best = None
        bestd = None
        for i, part in enumerate(self.parts):
            di = self.prim(p, part)
            if d is None:
                d = di
            else:
                d = _smin(d, di, part[3])
            if want_part:
                if best is None:
                    best = np.zeros(len(p), np.int32)
                    bestd = di
                else:
                    m = di < bestd
                    best[m] = i
                    bestd = np.where(m, di, bestd)
        # fur: soft lumps everywhere, and a ragged fringe hanging under the belly and behind the forelegs
        ph = p @ self.wk.T + self.wph
        d = d - 0.0035 * np.sin(ph).sum(1) / 2.6
        y = p[:, 1]
        x = p[:, 0]
        fringe = np.clip((0.66 - y) / 0.10, 0, 1) * np.clip((y - 0.36) / 0.08, 0, 1) * \
            np.clip((0.45 - np.abs(x + 0.10)) / 0.12, 0, 1)
        d = d - fringe * (0.010 + 0.008 * np.sin(x * 47.0 + 1.3))
        if want_part:
            return d, best
        return d

    def normal(self, p, h=0.0025):
        e = np.array([[1, -1, -1], [-1, -1, 1], [-1, 1, -1], [1, 1, 1]], F32)
        n = np.zeros_like(p)
        for k in e:
            n += k[None, :] * self.sdf(p + h * k[None, :])[:, None]
        return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


BOX_LO = np.array([-1.15, -0.03, -0.45], F32)
BOX_HI = np.array([1.75, 1.45, 0.45], F32)


def _slab(ro, rd, lo=BOX_LO, hi=BOX_HI):
    """Entry and exit distance of each ray through the bear's bounding box (inf when it misses)."""
    inv = 1.0 / np.where(np.abs(rd) < 1e-9, 1e-9, rd)
    t0 = (lo[None, :] - ro) * inv
    t1 = (hi[None, :] - ro) * inv
    tn = np.minimum(t0, t1).max(1)
    tf = np.maximum(t0, t1).min(1)
    miss = (tf < np.maximum(tn, 0))
    tn = np.where(miss, np.inf, np.maximum(tn, 0))
    return tn, tf


def _march(fn, ro, rd, steps=140, eps=6e-4):
    n = len(rd)
    tn, tf = _slab(ro, rd)
    t = np.where(np.isfinite(tn), tn, 0).astype(F32)
    hit = np.zeros(n, bool)
    live = np.nonzero(np.isfinite(tn))[0]
    for _ in range(steps):
        if len(live) == 0:
            break
        p = ro[live] + rd[live] * t[live, None]
        d = fn(p)
        done = d < eps * np.maximum(t[live], 1.0)
        hit[live[done]] = True
        t[live] += np.where(done, 0, d * 0.85)
        far = t[live] > tf[live] + 0.02
        live = live[~(done | far)]
    return t, hit


def _soft_shadow(fn, p, L, k=5.0, t0=0.03, t1=3.0, steps=48):
    res = np.ones(len(p), F32)
    Ls = np.broadcast_to(L[None, :], p.shape)
    tn, tf = _slab(p, Ls)
    t = np.maximum(np.where(np.isfinite(tn), tn, t0), t0).astype(F32)
    live = np.nonzero(np.isfinite(tn))[0]
    tf = np.minimum(tf, t1)
    for _ in range(steps):
        if len(live) == 0:
            break
        q = p[live] + L[None, :] * t[live, None]
        d = fn(q)
        res[live] = np.minimum(res[live], np.clip(k * d / t[live], 0, 1))
        t[live] += np.clip(d, 0.015, 0.25)
        live = live[(res[live] > 0.01) & (t[live] < tf[live] + 0.3)]
    return res


def _planes(x, steps, w):
    """Soft posterisation: 0 below the first step, 1 above the last, flat in between with soft edges."""
    q = np.zeros_like(x)
    for s in steps:
        q += np.clip((x - (s - w)) / (2 * w), 0, 1)
    return q / len(steps)


def _ao(fn, p, n, k=1.6):
    occ = np.zeros(len(p), F32)
    sca = 1.0
    for i in range(5):
        h = 0.02 + 0.09 * i
        d = fn(p + n * h)
        occ += (h - d) * sca
        sca *= 0.62
    return np.clip(1 - k * occ, 0, 1)


def render(cam, place, light, W, H, box, ss=2, pose=None, seed=11):
    """Render the bear into the box (x0, y0, x1, y1) of a W x H picture.

    cam: dict(f, x0, yh, e) -- focal length in px, principal point x, horizon row, eye height (m).
    place: dict(X, Z, yaw) -- the bear's position on the ice (m) and its turn towards the camera (rad);
           it faces screen left.
    light: dict(L=(x,y,z) towards the aurora in world space, key=rgb, sky=rgb, bounce=rgb, albedo=rgb, rim=rgb).
    """
    bear = Bear(pose, seed)
    f, cx, yh, e = cam['f'], cam['x0'], cam['yh'], cam['e']
    psi = place['yaw']
    B = np.array([place['X'], 0.0, place['Z']], F32)
    fwd = np.array([-np.cos(psi), 0, -np.sin(psi)], F32)
    up = np.array([0, 1, 0], F32)
    left = np.array([np.sin(psi), 0, -np.cos(psi)], F32)
    R = np.stack([fwd, up, left], 0)  # rows: local axes in world coords

    x0, y0, x1, y1 = box
    bw, bh = (x1 - x0) * ss, (y1 - y0) * ss
    ys, xs = np.mgrid[0:bh, 0:bw].astype(F32)
    sx = x0 + (xs + 0.5) / ss
    sy = y0 + (ys + 0.5) / ss
    d = np.stack([(sx - cx) / f, (yh - sy) / f, np.ones_like(sx)], -1).reshape(-1, 3)
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    C = np.array([0, e, 0], F32)
    ro_l = ((C - B) @ R.T).astype(F32)
    rd_l = (d @ R.T).astype(F32)
    ro = np.broadcast_to(ro_l, rd_l.shape)
    t, hit = _march(bear.sdf, np.ascontiguousarray(ro), rd_l)

    Lw = np.asarray(light['L'], F32)
    Lw = Lw / np.linalg.norm(Lw)
    L = (R @ Lw).astype(F32)
    n_px = bh * bw
    col = np.zeros((n_px, 3), F32)
    fur = np.zeros(n_px, F32)
    dark = np.zeros(n_px, F32)
    idx = np.nonzero(hit)[0]
    if len(idx):
        p = ro[idx] + rd_l[idx] * t[idx, None]
        n = bear.normal(p)
        _, part = bear.sdf(p, want_part=True)
        ndl = n @ L
        v = -rd_l[idx]
        ndv = np.clip(np.einsum('ij,ij->i', n, v), 0, 1)
        wrap = np.clip((ndl + 0.35) / 1.35, 0, 1)
        sh = _soft_shadow(bear.sdf, p + n * 0.01, L, k=light.get('shadow_k', 4.0))
        ao = _ao(bear.sdf, p, n)
        upn = n[:, 1]
        sky = np.clip(upn * 0.5 + 0.5, 0, 1) ** 0.8
        bounce = np.clip(-upn * 0.5 + 0.5, 0, 1) ** 2
        rim = (1 - ndv) ** 3 * np.clip(ndl + 0.2, 0, 1)
        alb = np.asarray(light['albedo'], F32)
        # fur warms a little towards the legs and belly (old fur yellows), stays whitest on the back
        warm = np.clip((0.75 - p[:, 1]) / 0.6, 0, 1)
        alb_px = alb[None, :] * (1 - 0.10 * warm[:, None]) + np.asarray([0.02, 0.0, -0.05], F32) * warm[:, None]
        # simplify the light into a few soft planes, the way a painter blocks in a form
        kt = _planes(wrap * sh, (0.10, 0.38, 0.70), 0.05) * 0.8 + 0.2 * (wrap * sh)
        st_ = _planes(sky * ao, (0.30, 0.55, 0.80), 0.06) * 0.75 + 0.25 * (sky * ao)
        # a soft violet fill from the viewer's side (the night sky behind the camera) keeps the shadow side
        # readable as white fur in shade rather than a dark hole
        fv = _planes(np.clip(ndv * 0.6 + 0.4, 0, 1) * ao, (0.45, 0.70, 0.90), 0.06) * 0.7 + \
            0.3 * np.clip(ndv * 0.6 + 0.4, 0, 1) * ao
        lightc = (np.asarray(light['key'], F32)[None, :] * kt[:, None] +
                  np.asarray(light['sky'], F32)[None, :] * st_[:, None] +
                  np.asarray(light.get('fill', (0, 0, 0)), F32)[None, :] * fv[:, None] +
                  np.asarray(light['bounce'], F32)[None, :] * (bounce * ao)[:, None])
        c = alb_px * lightc + np.asarray(light['rim'], F32)[None, :] * (rim * sh)[:, None]
        farside = np.clip((-p[:, 2] - 0.04) / 0.08, 0, 1) * np.clip((0.62 - p[:, 1]) / 0.12, 0, 1)
        c = c * (1 - 0.22 * farside[:, None])
        # dark features
        dark = np.zeros(len(idx), F32)
        for (q, r) in [bear.nose, bear.eye, bear.eyeR] + bear.claws:
            dd = np.linalg.norm(p - q[None, :], axis=1)
            m = np.clip((r - dd) / (r * 0.35) + 0.5, 0, 1)
            dark = np.maximum(dark, m)
        # mouth line: a thin dark crease along the jaw's top
        jaw = bear.parts[bear.names.index('jaw')][2]
        a_, b_ = np.asarray(jaw[0], F32), np.asarray(jaw[1], F32)
        u = np.clip(((p - a_) @ (b_ - a_)) / float((b_ - a_) @ (b_ - a_)), 0, 1)
        q = a_ + (b_ - a_) * u[:, None]
        rad = jaw[2] + (jaw[3] - jaw[2]) * u
        mouth = np.clip(1 - np.abs(p[:, 1] - (q[:, 1] + rad * 0.62)) / 0.006, 0, 1) * np.clip((u - 0.60) / 0.15, 0, 1) * (p[:, 2] > 0.0)
        dark = np.maximum(dark, mouth * 0.35)
        dcol = np.asarray(light.get('dark', (0.05, 0.05, 0.08)), F32)
        c = c * (1 - dark[:, None]) + (dcol[None, :] * (0.6 + 0.8 * wrap[:, None])) * dark[:, None]
        col[idx] = c
        # fur direction: on the body it lies back and down, more down low on the flanks; down the legs; back from
        # the nose on the head; always along the surface (its tangent plane), so the strokes wrap round the form
        furdir = np.array([pp[4] for pp in bear.parts], F32)
        g = furdir[part].copy()
        body = np.isin(np.array([pp[0] for pp in bear.parts])[part], ['rump', 'belly', 'chest', 'withers', 'neck'])
        g[body] = np.stack([-np.ones(body.sum(), F32), -0.30 - 1.1 * np.clip(-n[body, 1] + 0.2, 0, 1.2),
                            np.zeros(body.sum(), F32)], 1)
        g = g - (np.einsum('ij,ij->i', g, n))[:, None] * n
        g /= np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-6)
        fdw = g @ R  # local -> world
        pw = p @ R + B[None, :]
        Z = pw[:, 2]
        p2 = pw + fdw * 0.05
        sx1 = cx + f * pw[:, 0] / Z
        sy1 = yh - f * (pw[:, 1] - e) / Z
        sx2 = cx + f * p2[:, 0] / p2[:, 2]
        sy2 = yh - f * (p2[:, 1] - e) / p2[:, 2]
        fur[idx] = np.arctan2(sy2 - sy1, sx2 - sx1)
        dk = np.zeros(n_px, F32)
        dk[idx] = dark
        dark = dk
    else:
        dark = np.zeros(n_px, F32)

    cov = hit.astype(F32).reshape(bh, bw)
    col = col.reshape(bh, bw, 3)
    fur = fur.reshape(bh, bw)
    dark = dark.reshape(bh, bw)

    # the ice under and around the bear: cast shadow towards the light's far side, and occlusion
    gpx = ~hit
    gidx = np.nonzero(gpx & (d[:, 1] < 0))[0]
    gfac = np.ones(n_px, F32)
    if len(gidx):
        tg = (0 - e) / d[gidx, 1]
        pg_w = C[None, :] + d[gidx] * tg[:, None]
        pg = ((pg_w - B[None, :]) @ R.T).astype(F32)
        near = np.linalg.norm(pg[:, [0, 2]], axis=1) < 3.6
        sel = np.nonzero(near)[0]
        if len(sel):
            q = pg[sel]
            s = _soft_shadow(bear.sdf, q + np.array([0, 0.01, 0], F32), L, k=light.get('ground_k', 2.5), t1=4.0)
            nrm = np.tile(np.array([0, 1, 0], F32), (len(q), 1))
            ao = _ao(bear.sdf, q, nrm, k=3.2)
            gfac[gidx[sel]] = (1 - light.get('cast', 0.45) * (1 - s)) * (0.22 + 0.78 * ao)
    gfac = gfac.reshape(bh, bw)
    fy = np.minimum(np.arange(bh), bh - 1 - np.arange(bh)) / (0.12 * bh)
    fx = np.minimum(np.arange(bw), bw - 1 - np.arange(bw)) / (0.10 * bw)
    edge = np.clip(np.minimum(fy[:, None], fx[None, :]), 0, 1).astype(F32)
    edge = edge * edge * (3 - 2 * edge)
    gfac = 1 - (1 - gfac) * edge

    def down(a):
        if a.ndim == 2:
            return a.reshape(bh // ss, ss, bw // ss, ss).mean((1, 3))
        return a.reshape(bh // ss, ss, bw // ss, ss, a.shape[2]).mean((1, 3))

    covd = down(cov)
    colp = down(col * cov[..., None])
    cold = colp / np.maximum(covd[..., None], 1e-6)
    # fur angle: average in doubled-angle form
    c2 = down(np.cos(2 * fur) * cov)
    s2 = down(np.sin(2 * fur) * cov)
    furd = 0.5 * np.arctan2(s2, c2)
    return dict(col=cold.astype(F32), cov=covd.astype(F32), ground=down(gfac).astype(F32),
                fur=furd.astype(F32), dark=down(dark * cov).astype(F32), box=box)
