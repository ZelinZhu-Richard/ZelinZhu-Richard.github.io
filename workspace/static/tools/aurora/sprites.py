"""Render, paint and pack the aurora painting's actors: aurora-sprites.webp and its frame table.

    python3 workspace/static/tools/aurora/sprites.py [--only mother|cub|seal] [--jobs N]

Each frame is a pose of a jointed figure (rig.py), sphere-traced in numpy like the painting's bear (bear.py): the
aurora's green as the key light from above and behind (nearly level across, so a frame flipped to face left is lit
the same way), a cool grey-blue sky and fill, the snow's bounce from below, the light softly posterised into planes.
Then it is repainted with the painting's own stroke painter (paint.py): strokes along the fur, a canvas of the
figure's own colours carried past its outline (so its soft edge never brings a dark or light fringe), random choices
fixed per brush position (so a stroke stays put from one frame to the next where the fur does). The eyes and the
nose are laid on last, crisp. The bears' frames carry their own contact shadow on the ice (cast and occlusion, from
the same figure), the seal's its ring of disturbed water.

Writes workspace/static/art/aurora-sprites.webp (RGBA, at most 180 kB) and the frame table and cycles to
workspace/home/_dev/static/aurora-life/sprites-meta.json (life.py puts them into aurora.json).
"""
import argparse
import io
import json
import os
import sys
import time

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
# one thread per worker: the frames are rendered in parallel processes, and a threaded BLAS in each would swamp them
for _v in ('OPENBLAS_NUM_THREADS', 'OMP_NUM_THREADS', 'MKL_NUM_THREADS', 'VECLIB_MAXIMUM_THREADS'):
    os.environ.setdefault(_v, '1')

import numpy as np  # noqa: E402
from PIL import Image  # noqa: E402
from scipy import ndimage as ndi  # noqa: E402

import rig  # noqa: E402
from bear import _planes  # noqa: E402
from paint import Painter  # noqa: E402

F32 = np.float32
STATIC = os.path.dirname(os.path.dirname(HERE))
WORKSPACE = os.path.dirname(STATIC)
DEV = os.path.join(WORKSPACE, 'home', '_dev', 'static', 'aurora-life2')
BUDGET = 180_000

# the bears' camera: native size 170 px per metre (the mother 289 px long, a cub 96 px), seen from eye height
# 1.75 m at 22 m, the head end turned a little towards the viewer
BEAR_VIEW = dict(ppm=170.0, Z=22.0, e=1.75, yaw=0.18)
SEAL_VIEW = dict(ppm=240.0, Z=20.0, e=1.75, yaw=np.pi / 2 - 0.30)
# the night's light, as in scene.py, but the key nearly level across (from above and behind): the aurora's green
# (the values of the painting's own bear: a lavender grey in the night, the green only along the top)
LIGHT = dict(L=(0.20, 0.66, 0.72), key=(0.56, 0.80, 0.62), sky=(0.19, 0.22, 0.31), fill=(0.25, 0.27, 0.36), wrap=0.65,
             bounce=(0.20, 0.23, 0.32), albedo=(0.90, 0.88, 0.86), rim=(0.26, 0.60, 0.44), cast=0.60,
             ground_k=2.8, dark=(0.040, 0.040, 0.070), haze=0.08, gain=1.0,
             # the shadow on the ice is cast by a steeper light, so it stays a soft pool under the figure
             Ls=(0.12, 0.90, 0.42))
SEAL_LIGHT = dict(LIGHT, gain=1.0, wrap=0.35, sky=(0.19, 0.22, 0.31), fill=(0.27, 0.30, 0.38), albedo=(0.43, 0.44, 0.48), rim=(0.30, 0.70, 0.55), spec=(0.55, 0.95, 0.75),
                  dark=(0.025, 0.025, 0.045), belly=(0.62, 0.62, 0.62))
HORIZON = np.array([0.150, 0.110, 0.250], F32) * 1.15


# ---------------------------------------------------------------- the tracer (bear.py's, for any figure and box)
def _slab(ro, rd, lo, hi):
    inv = 1.0 / np.where(np.abs(rd) < 1e-9, 1e-9, rd)
    t0 = (lo[None, :] - ro) * inv
    t1 = (hi[None, :] - ro) * inv
    tn = np.minimum(t0, t1).max(1)
    tf = np.maximum(t0, t1).min(1)
    miss = tf < np.maximum(tn, 0)
    return np.where(miss, np.inf, np.maximum(tn, 0)), tf


def _march(fig, ro, rd, steps=150, eps=4e-4):
    n = len(rd)
    tn, tf = _slab(ro, rd, fig.lo, fig.hi)
    t = np.where(np.isfinite(tn), tn, 0).astype(F32)
    hit = np.zeros(n, bool)
    live = np.nonzero(np.isfinite(tn))[0]
    for _ in range(steps):
        if len(live) == 0:
            break
        p = ro[live] + rd[live] * t[live, None]
        d = fig.sdf(p)
        done = d < eps * np.maximum(t[live], 1.0)
        hit[live[done]] = True
        t[live] += np.where(done, 0, d * 0.85)
        far = t[live] > tf[live] + 0.02
        live = live[~(done | far)]
    return t, hit


def _soft_shadow(fig, p, L, k=4.0, t0=0.02, t1=2.5, steps=40):
    res = np.ones(len(p), F32)
    Ls = np.broadcast_to(L[None, :], p.shape)
    tn, tf = _slab(p, Ls, fig.lo, fig.hi)
    t = np.maximum(np.where(np.isfinite(tn), tn, t0), t0).astype(F32)
    live = np.nonzero(np.isfinite(tn))[0]
    tf = np.minimum(tf, t1)
    for _ in range(steps):
        if len(live) == 0:
            break
        q = p[live] + L[None, :] * t[live, None]
        d = fig.sdf(q)
        res[live] = np.minimum(res[live], np.clip(k * d / t[live], 0, 1))
        t[live] += np.clip(d, 0.01, 0.2)
        live = live[(res[live] > 0.01) & (t[live] < tf[live] + 0.3)]
    return res


def _ao(fig, p, n, k=1.6, scale=1.0):
    occ = np.zeros(len(p), F32)
    sca = 1.0
    for i in range(5):
        h = (0.02 + 0.09 * i) * scale
        d = fig.sdf(p + n * h)
        occ += (h - d) * sca / scale
        sca *= 0.62
    return np.clip(1 - k * occ, 0, 1)


def view_basis(yaw):
    fwd = np.array([np.cos(yaw), 0, -np.sin(yaw)], F32)
    up = np.array([0, 1, 0], F32)
    near = np.array([-np.sin(yaw), 0, -np.cos(yaw)], F32)
    return np.stack([fwd, up, near], 0)


def render(fig, view, light, size, anchor, ss=2, ground=True, yaw=None):
    """Render a figure into a frame of `size` (w, h) whose pixel `anchor` is the figure's origin on the ice. Returns
    colour, coverage, the ice's shading factor around the feet, the fur's screen angle, the dark features' mask and
    the screen positions of the eyes and the nose (with whether each is in sight)."""
    w, h = size
    ax, ay = anchor
    Z, e = view['Z'], view['e']
    f = view['ppm'] * Z
    R = view_basis(view['yaw'] if yaw is None else yaw)
    bw, bh = w * ss, h * ss
    ys, xs = np.mgrid[0:bh, 0:bw].astype(F32)
    sx = (xs + 0.5) / ss - ax
    sy = (ys + 0.5) / ss - ay + f * e / Z
    d = np.stack([sx / f, -sy / f, np.ones_like(sx)], -1).reshape(-1, 3)
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    Cw = np.array([0, e, 0], F32)
    Bw = np.array([0, 0, Z], F32)
    ro_l = ((Cw - Bw) @ R.T).astype(F32)
    rd_l = (d @ R.T).astype(F32)
    ro = np.ascontiguousarray(np.broadcast_to(ro_l, rd_l.shape))
    t, hit = _march(fig, ro, rd_l)
    Lw = np.asarray(light['L'], F32)
    Lw /= np.linalg.norm(Lw)
    L = (R @ Lw).astype(F32)
    n_px = bh * bw
    col = np.zeros((n_px, 3), F32)
    fur = np.zeros(n_px, F32)
    dark = np.zeros(n_px, F32)
    idx = np.nonzero(hit)[0]
    sc = fig.feats.get('scale', 1.0)
    if len(idx):
        p = ro[idx] + rd_l[idx] * t[idx, None]
        n = fig.normal(p, h=0.0018 * max(sc, 0.4))
        _, part = fig.sdf(p, want_part=True)
        ndl = n @ L
        v = -rd_l[idx]
        ndv = np.clip(np.einsum('ij,ij->i', n, v), 0, 1)
        wk = light.get('wrap', 0.35)
        wrap = np.clip((ndl + wk) / (1 + wk), 0, 1)
        sh = _soft_shadow(fig, p + n * 0.01 * sc, L, k=4.0)
        ao = _ao(fig, p, n, scale=max(sc, 0.35))
        upn = n[:, 1]
        sky = np.clip(upn * 0.5 + 0.5, 0, 1) ** 0.8
        bounce = np.clip(-upn * 0.5 + 0.5, 0, 1) ** 2
        # the rim of aurora light only where the form turns up towards it
        rim = (1 - ndv) ** 3 * np.clip(ndl + 0.2, 0, 1) * np.clip(upn * 1.6 + 0.1, 0, 1)
        alb = np.asarray(light['albedo'], F32)
        hgt = p[:, 1] / max(sc, 1e-3)
        warm = np.clip((0.75 - hgt) / 0.6, 0, 1)
        alb_px = alb[None, :] * (1 - 0.10 * warm[:, None]) + np.asarray([0.02, 0.0, -0.05], F32) * warm[:, None]
        if 'belly' in light:
            # the seal: pale on the throat and under the chin, dark grey above
            pale = np.clip((-upn + 0.1) * 1.5, 0, 1) * 0.6
            alb_px = alb_px * (1 - pale[:, None]) + np.asarray(light['belly'], F32)[None, :] * pale[:, None]
        kt = _planes(wrap * sh, (0.10, 0.38, 0.70), 0.05) * 0.8 + 0.2 * (wrap * sh)
        st_ = _planes(sky * ao, (0.30, 0.55, 0.80), 0.06) * 0.75 + 0.25 * (sky * ao)
        fvv = np.clip(ndv * 0.6 + 0.4, 0, 1) * ao
        fv = _planes(fvv, (0.45, 0.70, 0.90), 0.06) * 0.7 + 0.3 * fvv
        lightc = (np.asarray(light['key'], F32)[None, :] * kt[:, None] +
                  np.asarray(light['sky'], F32)[None, :] * st_[:, None] +
                  np.asarray(light['fill'], F32)[None, :] * fv[:, None] +
                  np.asarray(light['bounce'], F32)[None, :] * (bounce * ao)[:, None])
        c = alb_px * lightc * light.get('gain', 1.0) + np.asarray(light['rim'], F32)[None, :] * (rim * sh)[:, None]
        if 'spec' in light:
            # wet fur: a highlight of the aurora on the head
            r_ = 2 * ndl[:, None] * n - L[None, :]
            sp = np.clip(np.einsum('ij,ij->i', r_, v), 0, 1) ** 24 * sh
            c = c + np.asarray(light['spec'], F32)[None, :] * (0.55 * sp)[:, None]
        farside = np.clip((-p[:, 2] / max(sc, 1e-3) - 0.04) / 0.08, 0, 1) * np.clip((0.62 - hgt) / 0.12, 0, 1)
        if fig.water:
            farside = farside * 0
        c = c * (1 - 0.20 * farside[:, None])
        # dark features: eyes, nose, claws, and the mouth line
        dk = np.zeros(len(idx), F32)
        for q, r in fig.feats.get('eyes', []) + fig.feats.get('nose', []) + fig.feats.get('claws', []):
            dd = np.linalg.norm(p - q[None, :], axis=1)
            dk = np.maximum(dk, np.clip((r - dd) / (r * 0.35) + 0.5, 0, 1))
        if 'jaw' in fig.feats:
            a_, b_ = fig.feats['jaw']
            u = np.clip(((p - a_) @ (b_ - a_)) / float((b_ - a_) @ (b_ - a_)), 0, 1)
            q = a_ + (b_ - a_) * u[:, None]
            mouth = np.clip(1 - np.abs(p[:, 1] - (q[:, 1] + 0.62 * 0.05 * sc)) / (0.006 * sc), 0, 1) * \
                np.clip((u - 0.60) / 0.15, 0, 1) * (p[:, 2] > 0.0)
            dk = np.maximum(dk, mouth * 0.35)
        dcol = np.asarray(light['dark'], F32)
        c = c * (1 - dk[:, None]) + (dcol[None, :] * (0.6 + 0.8 * wrap[:, None])) * dk[:, None]
        c = c * (1 - light['haze']) + HORIZON[None, :] * light['haze']
        col[idx] = c
        dark[idx] = dk
        # fur direction (as bear.py): back and down over the body, down the legs, back from the nose
        furdir = np.array([q_['fur'] for q_ in fig.parts], F32)
        g = furdir[part].copy()
        body = np.isin(fig.grp[part], ['body'])
        g[body] = np.stack([-np.ones(body.sum(), F32), -0.30 - 1.1 * np.clip(-n[body, 1] + 0.2, 0, 1.2),
                            np.zeros(body.sum(), F32)], 1)
        g = g - (np.einsum('ij,ij->i', g, n))[:, None] * n
        g /= np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-6)
        pw = p @ R + Bw[None, :]
        p2 = pw + (g @ R) * 0.05 * max(sc, 0.3)
        sx1 = f * pw[:, 0] / pw[:, 2]
        sy1 = -f * (pw[:, 1] - e) / pw[:, 2]
        sx2 = f * p2[:, 0] / p2[:, 2]
        sy2 = -f * (p2[:, 1] - e) / p2[:, 2]
        fur[idx] = np.arctan2(sy2 - sy1, sx2 - sx1)

    cov = hit.astype(F32).reshape(bh, bw)
    col = col.reshape(bh, bw, 3)
    # the ice under and around the figure: cast shadow and occlusion
    gfac = np.ones(n_px, F32)
    if ground and not fig.water:
        gidx = np.nonzero(~hit & (rd_l[:, 1] < 0))[0]
        if len(gidx):
            tg = -ro[gidx, 1] / rd_l[gidx, 1]
            q = ro[gidx] + rd_l[gidx] * tg[:, None]
            near = (np.abs(q[:, 0]) < 1.3 * max(sc * 2.6, 0.9)) & (np.abs(q[:, 2]) < 1.8 * max(sc * 2.6, 0.9))
            sel = np.nonzero(near)[0]
            if len(sel):
                qq = q[sel]
                Lsh = (R @ (np.asarray(light['Ls'], F32) / np.linalg.norm(light['Ls']))).astype(F32)
                s = _soft_shadow(fig, qq + np.array([0, 0.01, 0], F32), Lsh, k=light['ground_k'], t1=3.0)
                nrm = np.tile(np.array([0, 1, 0], F32), (len(qq), 1))
                ao = _ao(fig, qq, nrm, k=3.0, scale=max(sc, 0.35))
                gfac[gidx[sel]] = (1 - light['cast'] * (1 - s)) * (0.25 + 0.75 * ao)
    gfac = gfac.reshape(bh, bw)
    # fade the shadow out well before the frame's edges
    fy = np.minimum(np.arange(bh), bh - 1 - np.arange(bh)) / (0.10 * bh)
    fx = np.minimum(np.arange(bw), bw - 1 - np.arange(bw)) / (0.10 * bw)
    edge = np.clip(np.minimum(fy[:, None], fx[None, :]), 0, 1).astype(F32)
    gfac = 1 - (1 - gfac) * edge * edge * (3 - 2 * edge)

    def down(a):
        if a.ndim == 2:
            return a.reshape(h, ss, w, ss).mean((1, 3))
        return a.reshape(h, ss, w, ss, a.shape[2]).mean((1, 3))

    covd = down(cov)
    cold = down(col * cov[..., None]) / np.maximum(covd[..., None], 1e-6)
    c2 = down(np.cos(2 * fur.reshape(bh, bw)) * cov)
    s2 = down(np.sin(2 * fur.reshape(bh, bw)) * cov)
    furd = 0.5 * np.arctan2(s2, c2)
    # the features' places on screen, and whether each is in sight
    tt = t.reshape(bh, bw)
    hh = hit.reshape(bh, bw)
    spots = {}
    for key in ('eyes', 'nose', 'lids', 'whisk', 'snout'):
        out = []
        for q, r in fig.feats.get(key, []):
            if not np.all(np.isfinite(q)):
                continue
            pw = q @ R + Bw
            u = f * pw[0] / pw[2] + ax
            vv = -f * (pw[1] - e) / pw[2] - f * e / Z + ay
            iu, iv = int(np.clip(u * ss, 0, bw - 1)), int(np.clip(vv * ss, 0, bh - 1))
            dist = float(np.linalg.norm(q - ro_l))
            seen = bool(hh[iv, iu]) and abs(float(tt[iv, iu]) - dist) < 0.035 and (not fig.water or q[1] > 0.004)
            # how squarely it faces us (an eye seen edge-on is a sliver)
            out.append((u, vv, r * f / pw[2], seen))
        spots[key] = out
    return dict(col=cold.astype(F32), cov=covd.astype(F32), ground=down(gfac).astype(F32), fur=furd.astype(F32),
                dark=down(dark.reshape(bh, bw) * cov).astype(F32), spots=spots)


# ---------------------------------------------------------------- painting a frame
FIG = 1
STYLE = {0: dict(len=(2.0, 4.0), jit=0.0, alpha=0.0, dry=0.0, stop=0.05, bvar=0.0, bk=0.0, rag=0.1),
         FIG: dict(len=(2.0, 5.0), jit=0.050, alpha=0.95, dry=0.15, stop=0.11, bvar=0.15, bk=0.22, rag=0.10)}


class SpritePainter(Painter):
    """paint.Painter on a frame with an alpha channel: every stroke also lays down coverage, so a stroke may break
    the figure's outline a little (fur), and its random choices are fixed per brush position (no boiling)."""

    def __init__(self, ext, label, prior_ang, prior_w, seed):
        super().__init__(ext, label, STYLE, prior_ang, prior_w, seed, ground_sigma=0.0)
        self.alpha = np.zeros((self.H, self.W), F32)

    def stroke(self, poly, R, col, alpha, bi, dry, hgt, bvar, bk, rag, mask=None):
        d = np.r_[True, np.hypot(*np.diff(poly, axis=0).T) > 1e-3]
        poly = poly[d]
        if len(poly) == 1:
            poly = np.vstack([poly, poly + np.array([[0.01, 0.0]], F32)])
        x0 = int(max(0, np.floor(poly[:, 0].min() - R - 2)))
        x1 = int(min(self.W, np.ceil(poly[:, 0].max() + R + 3)))
        y0 = int(max(0, np.floor(poly[:, 1].min() - R - 2)))
        y1 = int(min(self.H, np.ceil(poly[:, 1].max() + R + 3)))
        if x1 <= x0 or y1 <= y0:
            return
        X = np.arange(x0, x1, dtype=F32)[None, None, :] + 0.5
        Y = np.arange(y0, y1, dtype=F32)[None, :, None] + 0.5
        A = poly[:-1]
        AB = poly[1:] - poly[:-1]
        sl = np.hypot(AB[:, 0], AB[:, 1])
        L2 = np.maximum(sl * sl, 1e-6)
        ax_, ay_ = A[:, 0][:, None, None], A[:, 1][:, None, None]
        bx, by = AB[:, 0][:, None, None], AB[:, 1][:, None, None]
        t = np.clip(((X - ax_) * bx + (Y - ay_) * by) / L2[:, None, None], 0, 1)
        qx = X - (ax_ + t * bx)
        qy = Y - (ay_ + t * by)
        dd = qx * qx + qy * qy
        k = np.argmin(dd, 0)[None]
        dist = np.sqrt(np.take_along_axis(dd, k, 0)[0])
        tt = np.take_along_axis(t, k, 0)[0]
        cr = np.take_along_axis(bx * (Y - ay_) - by * (X - ax_), k, 0)[0]
        k = k[0]
        cum = np.r_[0, np.cumsum(sl)]
        total = max(cum[-1], 1e-3)
        u = (cum[k] + tt * sl[k]) / total
        v = np.sign(cr) * dist / R
        rr = 0.80 + 0.20 * np.clip(u / 0.15, 0, 1) - 0.18 * np.clip((u - 0.65) / 0.35, 0, 1)
        row = self.bank[bi]
        nb = row.shape[0]
        span = np.clip(R * 1.6, 6, nb - 4)
        bidx = np.clip(((v * 0.5 + 0.5) * span + 2).astype(np.int32), 0, nb - 1)
        B = row[bidx]
        redge = rr * (1 - rag * (1 - B))
        a = np.clip((redge - np.abs(v)) * R + 0.5, 0, 1)
        if not a.any():
            return
        a = a * alpha * (1 - bk * (1 - B))
        if dry > 0:
            thr = np.clip((u - (1 - dry)) / max(dry, 1e-3), 0, 1)
            a = a * np.clip((B - thr) * 3.0 + 0.5, 0, 1)
        if mask is not None:
            a = a * mask[y0:y1, x0:x1]
        cv = self.canvas[y0:y1, x0:x1]
        tone = 1 + bvar * (B - 0.5)
        cv += a[..., None] * (col[None, None, :] * tone[..., None] - cv)
        al = self.alpha[y0:y1, x0:x1]
        al += a * (1 - al)
        self.count += 1

    def slayer(self, R, seed, sel_map, mask, spacing=0.8, blur=0.5, len_scale=1.0, jit=None, alpha=None, bvar=None,
               flow_sigma=None):
        """A layer whose random choices depend only on the layer and the brush position: the grid's jitter, each
        stroke's colour jitter, length, radius, bristles and order are drawn for every grid cell before choosing
        which cells to paint (sel_map > a fixed random threshold)."""
        rng = np.random.default_rng(seed)
        st = STYLE[FIG]
        refb = self.blurred(blur * R)
        theta = self.flow(flow_sigma if flow_sigma else max(1.0, R * 0.5))
        step = max(1.0, R * spacing)
        gy, gx = np.mgrid[0:self.H:step, 0:self.W:step]
        n = gx.size
        jx = rng.uniform(0, 1, n)
        jy = rng.uniform(0, 1, n)
        gate = rng.uniform(0, 1, n)
        cj = rng.normal(0, 1, n).astype(F32)
        cj3 = rng.normal(0, 1, (n, 3)).astype(F32)
        lm = rng.uniform(st['len'][0], st['len'][1], n)
        rm = rng.uniform(0.85, 1.1, n)
        bi = rng.integers(0, len(self.bank), n)
        dm = rng.uniform(0.5, 1.2, n)
        hm = rng.uniform(0.7, 1.0, n)
        order = rng.permutation(n)
        gx = np.clip(gx.ravel() + jx * step, 0, self.W - 1.01).astype(F32)
        gy = np.clip(gy.ravel() + jy * step, 0, self.H - 1.01).astype(F32)
        ix, iy = gx.astype(int), gy.astype(int)
        keep = (sel_map[iy, ix] > gate) & (self.label[iy, ix] == FIG)
        sel = order[keep[order]]
        if len(sel) == 0:
            return 0
        j = st['jit'] if jit is None else jit
        base = refb[iy[sel], ix[sel]]
        cols = base * (1 + cj[sel, None] * j) + cj3[sel] * (j * 0.35) * base.mean(1, keepdims=True)
        cols = np.clip(cols, 0, 1).astype(F32)
        maxlen = R * lm[sel] * len_scale
        polys = {}
        fw, bw_ = self.trace(gx[sel], gy[sel], theta, refb, base, R, float(maxlen.max()),
                             thr=np.full(len(sel), st['stop'], F32), clip=None)
        step_len = max(0.8, R * 0.55)
        for jj, i in enumerate(sel):
            m = max(1, int(maxlen[jj] / 2 / step_len))
            polys[jj] = np.vstack([bw_[:m + 1, jj][::-1], fw[1:m + 1, jj]])
        a_ = st['alpha'] if alpha is None else alpha
        bv = st['bvar'] if bvar is None else bvar
        for jj, i in enumerate(sel):
            self.stroke(polys[jj], R * rm[i], cols[jj], a_, int(bi[i]), st['dry'] * dm[i], hm[i], bv, st['bk'],
                        st['rag'], mask=mask)
        return len(sel)


def dab(canvas, alpha, x, y, r, col, a=1.0, soft=0.7):
    """A small round touch of paint (an eye, a nose, a catch-light), anti-aliased."""
    h, w = alpha.shape
    x0, x1 = int(max(0, np.floor(x - r - 2))), int(min(w, np.ceil(x + r + 2)))
    y0, y1 = int(max(0, np.floor(y - r - 2))), int(min(h, np.ceil(y + r + 2)))
    if x1 <= x0 or y1 <= y0:
        return
    yy, xx = np.mgrid[y0:y1, x0:x1].astype(F32) + 0.5
    d = np.hypot(xx - x, yy - y)
    m = np.clip((r - d) / soft + 0.5, 0, 1) * a
    canvas[y0:y1, x0:x1] += m[..., None] * (np.asarray(col, F32) - canvas[y0:y1, x0:x1])
    alpha[y0:y1, x0:x1] = np.maximum(alpha[y0:y1, x0:x1], m)


def paint_frame(rd, brush, seed=7, eyes=True, cute=1.0, nose=0.95):
    """Repaint a rendered frame (render()'s result) with strokes; returns RGBA (h, w, 4) in 0..1, unpremultiplied."""
    col, cov, fur = rd['col'], rd['cov'], rd['fur']
    h, w = cov.shape
    inside = cov > 0.5
    lab = inside.astype(np.int32) * FIG
    # the figure's colours carried outwards past its edge: a stroke or a soft edge never picks up a background
    if inside.any():
        _, (iy, ix) = ndi.distance_transform_edt(cov < 0.02, return_indices=True)
        ext = col[iy, ix]
        ext = np.where((cov >= 0.02)[..., None], col, ext)
    else:
        ext = np.zeros_like(col) + 0.5
    P = SpritePainter(ext, lab, fur, (0.9 * inside).astype(F32), seed)
    P.canvas = ext.copy()
    # where strokes may go: the coverage grown a hair (fur softening the outline; smooth, so the sheet's alpha stays
    # cheap to store)
    grown = ndi.gaussian_filter(cov, 0.8)
    fur_mask = np.maximum(np.clip(grown * 1.6 - 0.25, 0, 1), cov)
    dist_in = ndi.distance_transform_edt(inside)
    edge = np.clip(1.0 - (dist_in - 1.0) / (3.0 * brush), 0, 1) * inside
    head = np.zeros((h, w), F32)
    for (u, v, r, seen) in rd['spots'].get('eyes', []) + rd['spots'].get('nose', []):
        yy, xx = np.mgrid[0:h, 0:w]
        head = np.maximum(head, np.clip(1 - np.hypot(xx - u, yy - v) / (9 * brush), 0, 1))
    full = inside.astype(F32)
    P.slayer(2.2 * brush, seed * 10 + 1, full, fur_mask, spacing=0.75, blur=0.55, len_scale=1.6)
    P.slayer(1.4 * brush, seed * 10 + 2, np.maximum(edge, head) * 0.9 + 0.25 * full, fur_mask, spacing=0.8, blur=0.4,
             len_scale=1.3)
    P.slayer(0.85 * brush, seed * 10 + 3, np.maximum(edge * 0.8, head * 0.9), fur_mask, spacing=0.9, blur=0.3,
             len_scale=1.2, jit=0.02)
    rgb = P.canvas
    a = np.maximum(cov, np.clip(P.alpha * 1.05, 0, 1) * fur_mask * 0.85)
    a = np.round(a * 48) / 48
    # crisp dark features, a catch-light in each eye
    if eyes:
        dcol = np.array([0.035, 0.035, 0.06], F32)
        for (u, v, r, seen) in rd['spots'].get('nose', []):
            if seen:
                dab(rgb, a, u, v, max(r * nose, 0.9), dcol, 0.95)
        for (u, v, r, seen) in rd['spots'].get('eyes', []):
            if seen:
                rr = max(r * 1.05 * cute, 0.85)
                dab(rgb, a, u, v, rr, dcol, 0.97)
                dab(rgb, a, u - rr * 0.30, v - rr * 0.35, max(rr * 0.38, 0.55), (0.80, 0.95, 0.88), 0.85, soft=0.5)
        for (u, v, r, seen) in rd['spots'].get('lids', []):
            if seen:
                # a closed eye: a short dark curve, smiling downwards
                rr = max(r * 1.05, 0.85)
                for t in np.linspace(-1, 1, 7):
                    dab(rgb, a, u + t * rr * 1.1, v + 0.25 * rr * (1 - t * t), max(0.42 * rr, 0.5), dcol, 0.9, soft=0.5)
    sn = rd['spots'].get('snout', [])
    for (u, v, r, seen) in rd['spots'].get('whisk', []):
        if not sn:
            break
        # three pale whiskers fanning out from each whisker pad, away from the snout's middle
        su, sv = sn[0][0], sn[0][1]
        dx, dy = u - su, v - sv
        L_ = np.hypot(dx, dy)
        if L_ < 0.5:
            continue
        base = np.arctan2(dy, dx)
        for k, da in enumerate((-0.35, 0.05, 0.40)):
            ang = base + da + 0.25
            ln = 12.0 + 3 * k
            for t in np.linspace(0.1, 1.0, int(ln * 1.5)):
                x = u + np.cos(ang) * ln * t
                y = v + np.sin(ang) * ln * t + 1.5 * t * t
                dab(rgb, a, x, y, 0.42, (0.78, 0.86, 0.84), 0.55 * (1 - 0.6 * t), soft=0.6)
    rgba = np.concatenate([np.clip(rgb, 0, 1), a[..., None]], -1)
    return rgba


def with_shadow(rgba, ground, cov, strength=0.80, col=(0.010, 0.014, 0.040)):
    """Lay the figure over its own soft shadow on the ice: kept to the ground under and just around it (its faint
    far penumbra dropped) and in a few smooth steps, so it costs little in the sheet."""
    s = np.clip((1 - ground) * strength, 0, 0.82)
    s = ndi.gaussian_filter(s, 1.0)
    cols = np.nonzero((cov > 0.5).any(0))[0]
    if len(cols):
        x0, x1 = cols.min(), cols.max()
        pad = 0.12 * (x1 - x0) + 4
        xs = np.arange(s.shape[1], dtype=F32)
        win = np.clip(1 - np.maximum(x0 - xs, xs - x1) / pad, 0, 1)
        s = s * (win * win * (3 - 2 * win))[None, :]
    s = np.where(s < 0.05, 0.0, s)
    s = np.round(s * 16) / 16
    af = rgba[..., 3]
    A = af + s * (1 - af)
    rgb = (rgba[..., :3] * af[..., None] + np.asarray(col, F32) * (s * (1 - af))[..., None]) / np.maximum(A[..., None], 1e-6)
    rgb = np.where((A > 1e-4)[..., None], rgb, rgba[..., :3])
    return np.concatenate([rgb, A[..., None]], -1)


# ---------------------------------------------------------------- the frames
# canvases (w, h) and the pixel of the figure's origin on the ice (the anchor); the frames are cropped when packed
CANVAS = {'mother': ((380, 270), (180, 238)), 'cub': ((290, 160), (80, 145)), 'seal': ((300, 120), (150, 100))}
BRUSH = {'mother': 2.0, 'cub': 1.15, 'seal': 0.75}   # the painting's own bear's strokes, at the sprites' size


def _lerp_pose(a, b, t):
    """Blend two poses (numbers and leg tuples)."""
    out = {}
    for k in set(a) | set(b):
        va, vb = a.get(k, b.get(k)), b.get(k, a.get(k))
        if k == 'legs':
            out[k] = {tag: (np.asarray(va[tag][0]) * (1 - t) + np.asarray(vb[tag][0]) * t,
                            va[tag][1] * (1 - t) + vb[tag][1] * t) for tag in va}
        elif isinstance(va, (int, float, np.floating)) and isinstance(vb, (int, float, np.floating)):
            out[k] = float(va) * (1 - t) + float(vb) * t
        else:
            out[k] = vb if t >= 0.5 else va
    return out


def mother_frames():
    """name -> (pose, yaw of the view). The walk, breathing, looking up at the sky, sniffing the ice, turning."""
    F = {}
    for i in range(12):
        F[f'mWalk{i:02d}'] = (rig.walk_pose(i / 12), None)
    stand = rig.stand_pose()
    # breathing: in, out (and an ear flick on the out-breath)
    for i, (b, ear) in enumerate([(0.0, 0.0), (1.0, 0.0), (0.0, 0.0), (-1.0, 0.45)]):
        F[f'mStand{i}'] = (rig.stand_pose(breath=0.014 * b, pitch=-0.03 + 0.012 * b, neck=0.20 + 0.01 * b, ear=ear,
                                          tail=0.15 if i == 2 else 0.0), None)
    # lifting her head to the sky (eased), then sniffing the air up there
    up = rig.stand_pose(neck=0.95, pitch=0.62, df=0.035, dh=-0.012)
    for i in range(5):
        F[f'mLook{i}'] = (_lerp_pose(stand, up, rig.ease(i / 4)), None)
    F['mLook5'] = (dict(up, pitch=0.70, neck=0.97), None)
    F['mLook6'] = (dict(up, pitch=0.58, neck=0.93, jaw=0.012), None)
    # lowering her nose to the ice, the near forepaw a step forward, then sniffing along it
    down = rig.stand_pose(neck=-0.70, pitch=-0.62, df=-0.045, dh=0.0)
    down['legs'] = dict(down['legs'])
    down['legs']['fN'] = (rig.WRIST_N + np.array([0.10, 0], F32), 0.0)
    for i in range(4):
        F[f'mSniff{i}'] = (_lerp_pose(stand, down, rig.ease(i / 3)), None)
    F['mSniff4'] = (dict(down, neck=-0.74, pitch=-0.70), None)
    F['mSniff5'] = (dict(down, neck=-0.66, pitch=-0.56), None)
    for i in range(5):
        legs = dict(rig.rest_legs())
        if i in (1, 3):
            tag = 'fN' if i == 1 else 'fF'
            W, d = legs[tag]
            legs[tag] = (np.asarray(W) + np.array([0.0, 0.07], F32), -0.6)
        e = rig.ease(i / 4)
        # as she comes round to face us she lifts her head and tips her muzzle down, so it stands out below her eyes
        # (seen end on, a level head sinks into her shoulders), her ears up
        F[f'mTurn{i}'] = (dict(stand, legs=legs, neck=0.20 + 0.42 * e, pitch=-0.03 - 0.36 * e, ear=0.25 * e),
                          BEAR_VIEW['yaw'] + (np.pi / 2 - BEAR_VIEW['yaw']) * e)
    return F


TAU = 2 * np.pi


def cub_sit_pose(s, tilt=0.0):
    """Sitting down (s from 0 to 1): the body tips up about the hips and the rump sinks to the ice, the hind legs fold
    forward under it, the forelegs stay straight, the head stays level."""
    th = 0.80 * s
    pose = dict(pitch=th, dy=-0.085 * s, dx=-0.02 * s, neck=0.55 - 0.15 * s, hpitch=-th * 0.85 + 0.05 * s,
                hroll=tilt)
    legs = dict(rig.cub_rest_legs())
    legs['hN'] = (rig.C_HOCK_N + np.array([0.075 * s - 0.01, 0.0], F32), 0.0)
    legs['hF'] = (rig.C_HOCK_N + np.array([0.090 * s + 0.014, 0.0], F32), 0.0)
    legs['fN'] = (rig.C_WRIST_N + np.array([-0.045 * s + 0.012, 0.0], F32), 0.0)
    legs['fF'] = (rig.C_WRIST_N + np.array([-0.035 * s - 0.012, 0.0], F32), 0.0)
    pose['legs'] = legs
    return pose


def cub_stand_pose(s, wob=0.0):
    """Up on the hind legs (s from 0 to 1): the body tips up about the hips to 70 degrees, the forelegs hang in front
    of the chest, the head looks about; wob sways it."""
    th = 1.22 * s + wob
    pose = dict(pitch=th, dy=0.02 * s, dx=0.01 * s, neck=0.55 - 0.25 * s, hpitch=-th * 0.75, hroll=0.6 * wob)
    legs = dict(rig.cub_rest_legs())
    legs['hN'] = (rig.C_HOCK_N + np.array([0.03 * s - 0.01, 0.0], F32), 0.0)
    legs['hF'] = (rig.C_HOCK_N + np.array([0.05 * s + 0.014, 0.0], F32), 0.0)
    # forelegs: from planted to hanging in front of the chest (wrist below and ahead of the shoulder)
    Rb = rig.rz(th)
    piv = np.array([*rig.C_HIP, 0.0], F32)
    S = (Rb @ (np.array([*rig.C_SHOULDER, 0.0], F32) - piv) + piv)[:2] + np.array([pose['dx'], pose['dy']], F32)
    hang = S + np.array([0.075, -0.13], F32)
    for tag, o in (('fN', 0.010), ('fF', -0.012)):
        W0 = rig.C_WRIST_N + np.array([o, 0.0], F32)
        k = rig.ease(min(1.0, s * 1.6))
        legs[tag] = (W0 * (1 - k) + (hang + np.array([o, 0.01 * np.sign(o)], F32)) * k, -1.1 * k)
    pose['legs'] = legs
    return pose


def cub_frames():
    F = {}
    for i in range(8):
        F[f'cTrot{i}'] = rig.trot_pose(i / 8)
    for i, (b, ear) in enumerate([(0.0, 0.0), (1.0, 0.0), (0.0, 0.5), (-1.0, 0.0)]):
        F[f'cIdle{i}'] = dict(breath=0.02 * b, hpitch=-0.02 + 0.03 * b, neck=0.55 + 0.02 * b, ear=ear)
    for i in range(4):
        t = rig.ease(i / 3)
        F[f'cLook{i}'] = dict(yaw=-1.12 * t, hroll=0.22 * t, neck=0.55 + 0.14 * t, hpitch=0.04 * t)
    for i in range(5):
        F[f'cSit{i}'] = cub_sit_pose(rig.ease(i / 4))
    F['cSit5'] = cub_sit_pose(1.0, tilt=0.28)
    # the tumble: trips, tucks into a ball (head in, back round, paws pulled in) and rolls over forwards, lies on its
    # back for a moment waving its paws in the air, rocks forward, rolls up and lands sitting, dazed, and shakes its head
    R = TUMBLE_R
    paws_in = {'fN': (rig.C_WRIST_N + np.array([-0.02, 0.13], F32), -1.6), 'fF': (rig.C_WRIST_N + np.array([-0.04, 0.12], F32), -1.6),
               'hN': (rig.C_HOCK_N + np.array([0.15, 0.11], F32), -1.2), 'hF': (rig.C_HOCK_N + np.array([0.17, 0.10], F32), -1.2)}
    F['cTumble0'] = dict(pitch=-0.30, dy=-0.03, neck=0.35, hpitch=-0.45, curl=0.15, legs={
        'fN': (rig.C_WRIST_N + np.array([0.06, 0.0], F32), -0.2), 'fF': (rig.C_WRIST_N + np.array([0.02, 0.0], F32), 0.0),
        'hN': (rig.C_HOCK_N + np.array([-0.03, 0.02], F32), -0.6), 'hF': (rig.C_HOCK_N + np.array([0.0, 0.0], F32), -0.3)})
    ball = dict(neck=-0.15, hpitch=-1.10, ear=0.3, legs=paws_in)
    for i, (ang, cu) in enumerate([(0.6, 0.55), (1.5, 0.95), (2.4, 1.0)]):
        F[f'cTumble{i + 1}'] = dict(ball, curl=cu, roll_all=-ang, shift=(R * ang, 0.0), ground=True)
    # on its back: the curl let go, the head up to look at its paws, the paws up in the air (they point down in the
    # cub's own frame, which the roll turns over), waving
    def back(ang, cu, wave):
        w = np.array([0.0, 0.03], F32) * wave
        legs = {'fN': (rig.C_WRIST_N + np.array([0.04, 0.05], F32) + w, -0.9 + 0.5 * wave),
                'fF': (rig.C_WRIST_N + np.array([-0.01, 0.07], F32) - w, -0.9 - 0.5 * wave),
                'hN': (rig.C_HOCK_N + np.array([0.07, 0.06], F32) - w, -0.6 - 0.4 * wave),
                'hF': (rig.C_HOCK_N + np.array([0.10, 0.05], F32) + w, -0.6 + 0.4 * wave)}
        return dict(curl=cu, neck=0.10, hpitch=-0.55, ear=0.2 + 0.2 * wave, legs=legs, roll_all=-ang,
                    shift=(R * np.pi, 0.0), ground=True)
    F['cTumble4'] = back(3.00, 0.45, 0.0)
    F['cTumble5'] = back(np.pi, 0.20, 1.0)
    F['cTumble6'] = back(3.24, 0.20, -1.0)
    # rocks forward and rolls up onto its rump (quickly: never seen standing straight up)
    for i, (ang, cu) in enumerate([(3.75, 0.55), (4.95, 0.40)]):
        F[f'cTumble{7 + i}'] = dict(ball, curl=cu, hpitch=-0.6 + 0.35 * i, neck=0.1 + 0.25 * i, roll_all=-ang,
                                    shift=(R * ang, 0.0), ground=True)
    sit = cub_sit_pose(1.0)
    D = TUMBLE_DX
    F['cTumble9'] = dict(sit, shift=(D, 0.0), pitch=sit['pitch'] - 0.25, hroll=-0.22)     # lands, wobbles
    F['cTumble10'] = dict(sit, shift=(D, 0.0), hroll=0.34, ear=0.5)                        # shakes its head
    F['cTumble11'] = dict(sit, shift=(D, 0.0), hroll=-0.34, ear=-0.2)
    F['cTumble12'] = dict(sit, shift=(D, 0.0), hroll=0.06)
    for i, (s, w) in enumerate([(0.25, 0), (0.55, 0), (0.85, 0), (1.0, 0.07), (1.0, -0.06), (1.0, 0.05), (0.6, 0)]):
        F[f'cUp{i}'] = cub_stand_pose(s, w)
    return F


TUMBLE_R = 0.12              # the cub rolled up is a ball of about this radius (cub build units)
TUMBLE_DX = TUMBLE_R * 5.3   # how far the tumble carries it forwards: rolled from standing round onto its rump


def seal_frames():
    F = {}
    for i, (r, pt) in enumerate([(-0.26, 0.5), (-0.17, 0.45), (-0.07, 0.30), (0.02, 0.12), (0.07, 0.0)]):
        F[f'sRise{i}'] = dict(rise=r, pitch=pt)
    for i, y in enumerate([-0.65, -0.32, 0.0, 0.32, 0.65]):
        F[f'sLook{i}'] = dict(rise=0.075, yaw=y, pitch=0.06 * abs(y))
    F['sBlink'] = dict(rise=0.075, blink=1.0)
    for i, (r, pt, ln) in enumerate([(0.05, 0.25, -0.05), (0.0, 0.45, -0.10), (-0.09, 0.55, -0.12), (-0.19, 0.6, -0.1),
                                     (-0.30, 0.6, -0.1)]):
        F[f'sSink{i}'] = dict(rise=r, pitch=pt, lean=ln)
    for i in range(5):
        F[f'sRipple{i}'] = None
    return F


# ---------------------------------------------------------------- the seal's water
RING = np.array([0.50, 0.74, 0.66], F32)   # the lead's surface catching the aurora


def ring(rgba, cx, cy, rx, ry, width, a, part='all', seed=0):
    """A ring of disturbed water: a thin, broken, light ellipse (part: 'back' for the half behind the head, 'front'
    for the half before it). Painted over rgba in place."""
    h, w = rgba.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(F32) + 0.5
    u = (xx - cx) / max(rx, 1e-3)
    v = (yy - cy) / max(ry, 1e-3)
    rr = np.sqrt(u * u + v * v)
    d = np.abs(rr - 1.0) * min(rx, ry * 4)
    m = np.clip((width - d) / 0.8 + 0.5, 0, 1)
    ang = np.arctan2(v, u)
    rng = np.random.default_rng(seed)
    ph = rng.uniform(0, TAU, 3)
    broken = 0.55 + 0.45 * np.sin(3 * ang + ph[0]) * np.sin(5 * ang + ph[1]) + 0.2 * np.sin(11 * ang + ph[2])
    m = m * np.clip(broken, 0, 1) * a
    if part == 'back':
        m = m * (yy < cy)
    elif part == 'front':
        m = m * (yy >= cy)
    # brighter towards the front, where we look across the water at the sky's reflection
    tone = 0.85 + 0.25 * np.clip(v, -1, 1)
    col = RING[None, None, :] * tone[..., None]
    A = m + rgba[..., 3] * (1 - m)
    rgb = (col * m[..., None] + rgba[..., :3] * (rgba[..., 3] * (1 - m))[..., None]) / np.maximum(A[..., None], 1e-6)
    rgba[..., :3] = np.where((A > 1e-4)[..., None], rgb, rgba[..., :3])
    rgba[..., 3] = A


def seal_water(rgba, name, pose, anchor, ppm):
    """The rings around the seal at the surface (the frame's anchor row is the water line)."""
    ax, ay = anchor
    flat = SEAL_VIEW['e'] / SEAL_VIEW['Z']
    if name.startswith('sRipple'):
        k = int(name[-1])
        out = np.zeros_like(rgba)
        for j, (r0, a0) in enumerate([(0.14, 0.55), (0.08, 0.35)]):
            r = (r0 + 0.09 * k * (1.0 + 0.35 * j)) * ppm
            ring(out, ax, ay, r, r * flat, 1.1, a0 * (1 - k / 5.5) ** 1.2, seed=k * 3 + j)
        return out
    rise = pose.get('rise', 0.1)
    if rise < -0.2:
        # still under: a swelling of the surface
        out = rgba.copy()
        ring(out, ax, ay, 0.12 * ppm, 0.12 * ppm * flat, 1.2, 0.45, seed=1)
        return out
    r = 0.16 * ppm
    under = np.zeros_like(rgba)
    ring(under, ax, ay, r, r * flat, 1.3, 0.55, 'back', seed=2)
    A = rgba[..., 3] + under[..., 3] * (1 - rgba[..., 3])
    rgb = (rgba[..., :3] * rgba[..., 3:4] + under[..., :3] * (under[..., 3] * (1 - rgba[..., 3]))[..., None]) / \
        np.maximum(A[..., None], 1e-6)
    out = np.concatenate([np.where((A > 1e-4)[..., None], rgb, rgba[..., :3]), A[..., None]], -1)
    # the water closes softly over the neck: fade the last two rows above the surface
    rows = np.arange(out.shape[0], dtype=F32)[:, None]
    out[..., 3] *= np.clip((ay - rows) / 2.0 + 0.35, 0, 1) * (rows < ay) + (rows >= ay) * 0
    ring(out, ax, ay, r, r * flat, 1.3, 0.70, 'front', seed=2)
    return out


# ---------------------------------------------------------------- one frame, all frames
def _cache_key(job):
    import hashlib
    h = hashlib.sha1()
    for f in ('rig.py', 'sprites.py', 'bear.py', 'paint.py'):
        with open(os.path.join(HERE, f), 'rb') as fh:
            h.update(fh.read())
    h.update(repr(job).encode())
    return h.hexdigest()[:16]


def make_frame(job):
    """One frame, cached in the dev folder by its pose and the code that draws it."""
    path = os.path.join(DEV, 'frame-cache', f'{job[1]}-{_cache_key(job)}.npy')
    if os.path.exists(path) and not os.environ.get('SPRITES_FRESH'):
        return job[1], np.load(path)
    name, rgba = _make_frame(job)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    np.save(path, rgba.astype(np.float16))
    return name, rgba


def _make_frame(job):
    kind, name, pose, yaw = job
    (w, h), anchor = CANVAS[kind]
    if kind == 'mother':
        fig = rig.mother(pose)
        rd = render(fig, BEAR_VIEW, LIGHT, (w, h), anchor, yaw=yaw)
    elif kind == 'cub':
        fig = rig.cub(pose)
        rd = render(fig, BEAR_VIEW, LIGHT, (w, h), anchor)
    else:
        if pose is None:
            rgba = np.zeros((h, w, 4), F32)
            return name, seal_water(rgba, name, {}, anchor, SEAL_VIEW['ppm'])
        fig = rig.seal(pose)
        rd = render(fig, SEAL_VIEW, SEAL_LIGHT, (w, h), anchor, ground=False)
    rgba = paint_frame(rd, BRUSH[kind], seed=7, cute=1.0, nose=0.72 if kind == 'mother' else 0.95)
    if kind == 'seal':
        rgba = seal_water(rgba, name, pose, anchor, SEAL_VIEW['ppm'])
    else:
        rgba = with_shadow(rgba, rd['ground'], rd['cov'])
    return name, rgba.astype(F32)


def all_jobs(only=None):
    jobs = []
    if only in (None, 'mother'):
        jobs += [('mother', n, p, y) for n, (p, y) in mother_frames().items()]
    if only in (None, 'cub'):
        jobs += [('cub', n, p, None) for n, p in cub_frames().items()]
    if only in (None, 'seal'):
        jobs += [('seal', n, p, None) for n, p in seal_frames().items()]
    return jobs


def crop(rgba, anchor):
    a = rgba[..., 3]
    ys, xs = np.nonzero(a > 0.004)
    if len(xs) == 0:
        return rgba[:1, :1], (anchor[0], anchor[1])
    x0, x1 = max(0, xs.min() - 1), min(rgba.shape[1], xs.max() + 2)
    y0, y1 = max(0, ys.min() - 1), min(rgba.shape[0], ys.max() + 2)
    return rgba[y0:y1, x0:x1], (anchor[0] - x0, anchor[1] - y0)


def pack(frames, width=2048, pad=2):
    """Shelf-pack the cropped frames (tallest first) into rows; returns the sheet and name -> (x, y)."""
    order = sorted(frames, key=lambda n: (-frames[n].shape[0], n))
    x = y = row_h = 0
    pos = {}
    for n in order:
        fh, fw = frames[n].shape[:2]
        if x + fw > width:
            x, y, row_h = 0, y + row_h + pad, 0
        pos[n] = (x, y)
        x += fw + pad
        row_h = max(row_h, fh)
    H = y + row_h
    sheet = np.zeros((H, width, 4), F32)
    for n, (px, py) in pos.items():
        fh, fw = frames[n].shape[:2]
        sheet[py:py + fh, px:px + fw] = frames[n]
    return sheet, pos


def encode_rgba(sheet, budget):
    """Lossy WebP with alpha: the highest quality up to 90 that fits. Partly clear pixels keep the figure's own colour
    (no fringe); under fully clear pixels the colour of the nearest painted pixel is spread, so the encoder's halved
    colour resolution never mixes a small bright speck (a drop of spray, a star's streak) with black into a false hue."""
    a = np.clip(sheet[..., 3], 0, 1)
    clear = a <= 0.0
    if clear.any() and (~clear).any():
        _, (iy, ix) = ndi.distance_transform_edt(clear, return_indices=True)
        rgb = sheet[..., :3][iy, ix]
    else:
        rgb = sheet[..., :3]
    # (clipped: a colour a shade over 1, as spray lit a little brighter is, must not wrap round to a false hue)
    im = Image.fromarray((np.clip(np.concatenate([rgb, a[..., None]], -1), 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA')
    for q in range(90, 30, -4):
        buf = io.BytesIO()
        im.save(buf, 'WEBP', quality=q, alpha_quality=70, method=6)
        if buf.tell() <= budget:
            return q, buf.getvalue()
    raise SystemExit(f'sprites: cannot fit {budget} bytes')


def cycles():
    """The animation cycles: frames (facing right), frames per second, and for the walks the stride as the page's
    engine reads it (sheet pixels walked per frame at scale 1: it shows the next frame each `stride * scale` pixels, so
    feet stick; a whole cycle is stride * frames). cubTumble's `dx` is how far its frames carry the cub forward."""
    m = lambda pre, idx: [f'{pre}{i}' for i in idx]
    walk = [f'mWalk{i:02d}' for i in range(12)]
    # strides and the tumble's carry as they show on screen (the bears are turned a little towards us)
    ppm = BEAR_VIEW['ppm'] * float(np.cos(BEAR_VIEW['yaw']))
    C_ = {
        'bearWalk': dict(frames=walk, fps=8, stride=round(rig.WALK['stride'] * rig.K_M * ppm / len(walk), 3)),
        'bearStand': dict(frames=m('mStand', range(4)), fps=1.5),
        'bearLookUp': dict(frames=m('mLook', range(5)) + ['mLook4', 'mLook5', 'mLook6', 'mLook5', 'mLook4', 'mLook4',
                                                         'mLook5', 'mLook6', 'mLook4', 'mLook4'], fps=5),
        'bearLookDown': dict(frames=m('mLook', [4, 3, 2, 1, 0]), fps=6),
        'bearSniff': dict(frames=m('mSniff', range(4)) + m('mSniff', [4, 5, 4, 5, 3, 4, 5, 4, 5, 3]), fps=6),
        'bearSniffUp': dict(frames=m('mSniff', [3, 2, 1, 0]), fps=6),
        'bearTurn': dict(frames=m('mTurn', range(5)), fps=5),
        'bearTurnEnd': dict(frames=m('mTurn', [4, 3, 2, 1, 0]), fps=5),
        'cubTrot': dict(frames=m('cTrot', range(8)), fps=12, stride=round(rig.TROT['stride'] * rig.K_C * ppm / 8, 3)),
        'cubIdle': dict(frames=m('cIdle', range(4)), fps=2),
        'cubLook': dict(frames=m('cLook', [0, 1, 2, 3, 3, 3, 3, 3, 3, 2, 1, 0]), fps=6),
        'cubSit': dict(frames=m('cSit', range(5)) + ['cSit4', 'cSit4', 'cSit5', 'cSit5', 'cSit5', 'cSit4'], fps=6),
        'cubSitIdle': dict(frames=['cSit4', 'cSit4', 'cSit5', 'cSit5', 'cSit5', 'cSit4'], fps=2),
        'cubSitUp': dict(frames=m('cSit', [4, 3, 2, 1, 0]), fps=8),
        'cubTumble': dict(frames=m('cTumble', [0, 1, 2, 3, 4, 5, 6, 5, 6, 5, 7, 8, 9, 9, 10, 11, 10, 11, 12, 12]), fps=8,
                          dx=round(TUMBLE_DX * rig.K_C * ppm, 2)),
        'cubStandUp': dict(frames=m('cUp', [0, 1, 2, 3, 4, 5, 4, 3, 5, 4, 6]) + ['cIdle0'], fps=6),
        'sealRise': dict(frames=m('sRise', range(5)), fps=6),
        'sealLook': dict(frames=m('sLook', [2, 2, 1, 0, 0, 0, 1, 2]) + ['sBlink'] + m('sLook', [2, 3, 4, 4, 4, 3, 2, 2]),
                         fps=4),
        'sealSink': dict(frames=m('sSink', range(5)), fps=6),
        'ripple': dict(frames=m('sRipple', range(5)), fps=4),
    }
    return C_


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--jobs', type=int, default=max(1, (os.cpu_count() or 2) - 4))
    ap.add_argument('--only', choices=['mother', 'cub', 'seal'], help='render only these frames (a preview; the sheet '
                    'is written to --dev, not to art/)')
    ap.add_argument('--fresh', action='store_true', help='render every frame again, ignoring the dev cache')
    ap.add_argument('--art', default=os.path.join(STATIC, 'art'))
    ap.add_argument('--dev', default=DEV)
    a = ap.parse_args()
    os.makedirs(a.dev, exist_ok=True)
    t0 = time.time()
    if a.fresh:
        os.environ['SPRITES_FRESH'] = '1'   # the spawned workers inherit it
    jobs = all_jobs(a.only)
    if a.only:
        a.art = a.dev
    from multiprocessing import get_context
    done = {}
    with get_context('spawn').Pool(a.jobs) as pool:
        for i, (n, rgba) in enumerate(pool.imap_unordered(make_frame, jobs)):
            done[n] = rgba
            if (i + 1) % 10 == 0:
                print(f'  {i + 1}/{len(jobs)} frames ({time.time() - t0:.0f}s)', flush=True)
    print(f'{len(done)} frames in {time.time() - t0:.0f}s', flush=True)
    kinds = {n: k for k, n, _, _ in jobs}
    frames, anchors = {}, {}
    for n, rgba in done.items():
        frames[n], anchors[n] = crop(rgba, CANVAS[kinds[n]][1])
    np.savez_compressed(os.path.join(a.dev, 'frames.npz'), **{n: (f * 255 + 0.5).astype(np.uint8) for n, f in frames.items()})
    sheet, pos = pack(frames)
    q, data = encode_rgba(sheet, BUDGET)
    path = os.path.join(a.art, 'aurora-sprites.webp')
    with open(path, 'wb') as fh:
        fh.write(data)
    table = {n: [int(pos[n][0]), int(pos[n][1]), int(frames[n].shape[1]), int(frames[n].shape[0]),
                 round(float(anchors[n][0]), 1), round(float(anchors[n][1]), 1)] for n in sorted(frames)}
    meta = dict(src='aurora-sprites.webp', size=[int(sheet.shape[1]), int(sheet.shape[0])], frames=table,
                cycles=cycles(), ppm=dict(bear=BEAR_VIEW['ppm'], seal=SEAL_VIEW['ppm']), quality=q, bytes=len(data))
    with open(os.path.join(a.dev, 'sprites-meta.json'), 'w') as fh:
        json.dump(meta, fh, indent=1)
    print(f'{path}: {len(data)} bytes at q={q}, sheet {sheet.shape[1]}x{sheet.shape[0]}, {len(frames)} frames '
          f'({time.time() - t0:.0f}s)')


if __name__ == '__main__':
    main()
