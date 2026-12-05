"""Render, paint and pack the aurora painting's second cast: aurora-sprites2.webp and its frame table.

    python3 workspace/static/tools/aurora/sprites2.py [--only fox|owl|deer|whale|fx] [--jobs N] [--fresh]

The animals (animals.py: an arctic fox, a snowy owl, reindeer, a whale's tail) are traced and painted as the bears are
(sprites.py): the aurora's green as the key light from above and behind, a cool sky and fill, the snow's bounce, the
light softly posterised into planes, then repainted with the painting's own stroke painter along the fur or feathers,
eyes laid on last (the owl's yellow, with a pupil), and on the ice their own soft contact shadow. Each part may carry
its own colour, blended softly into its neighbours'. The rest is drawn directly, in the painting's colours: the snow
thrown up by the fox's pounce, the water streaming off the whale's flukes and the spray of its slap, the rings, the
cabin's smoke, a shooting star, the bears' prints in the snow (the trails' stamps) and the dragon the aurora curls
into (a soft light, drawn additively by the page).

Writes workspace/static/art/aurora-sprites2.webp (RGBA, at most 200 kB) and the frame table and cycles to
workspace/home/_dev/static/aurora-life2/sprites2-meta.json (life.py puts them into aurora.json).
"""
import argparse
import hashlib
import json
import os
import sys
import time

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
for _v in ('OPENBLAS_NUM_THREADS', 'OMP_NUM_THREADS', 'MKL_NUM_THREADS', 'VECLIB_MAXIMUM_THREADS'):
    os.environ.setdefault(_v, '1')

import numpy as np  # noqa: E402
from PIL import Image  # noqa: E402
from scipy import ndimage as ndi  # noqa: E402

import animals as A  # noqa: E402
import rig  # noqa: E402
from bear import _planes  # noqa: E402
from sprites import (_march, _soft_shadow, _ao, view_basis, paint_frame, dab, with_shadow, crop, pack,  # noqa: E402
                     encode_rgba, HORIZON, LIGHT, ring)

F32 = np.float32
TAU = 2 * np.pi
STATIC = os.path.dirname(os.path.dirname(HERE))
WORKSPACE = os.path.dirname(STATIC)
DEV = os.path.join(WORKSPACE, 'home', '_dev', 'static', 'aurora-life2')
BUDGET = 175_000    # (the contract allows 200 kB; the phone's total of 480 kB wants the room)
SRC = 'aurora-sprites2.webp'

# the views: px per metre at scale 1, the distance and eye height they are seen from, the turn towards us
VIEWS = {
    'fox': dict(ppm=120.0, Z=33.0, e=1.75, yaw=0.20),
    'owl': dict(ppm=100.0, Z=30.0, e=1.15, yaw=0.15),
    'owlfly': dict(ppm=95.0, Z=22.0, e=-6.0, yaw=0.85),
    'deer': dict(ppm=44.0, Z=140.0, e=1.75, yaw=0.10),
    'whale': dict(ppm=62.0, Z=64.0, e=1.75, yaw=0.0),
}
# canvas (w, h) and the anchor pixel (the figure's ground point, or the owl's body in flight)
CANVAS = {'fox': ((250, 150), (80, 132)), 'owl': ((200, 160), (100, 146)), 'owlfly': ((210, 170), (105, 85)),
          'deer': ((140, 130), (56, 120)), 'whale': ((340, 236), (205, 212))}
OWL_FEET = 24.0    # the flying owl's frames are anchored where its feet would be (its body's centre less this), so
                   # it lands on its block and takes off from it without a jump
BRUSH = {'fox': 0.95, 'owl': 0.85, 'owlfly': 0.85, 'deer': 0.62, 'whale': 0.9}
SNOW = np.array([0.70, 0.75, 0.90], F32)      # the snow thrown up, lit by the night (a little above the ice's value)
SPRAY = np.array([0.70, 0.88, 0.86], F32)     # water thrown up, catching the aurora


# ---------------------------------------------------------------- the tracer, with each part's own colour
def render(fig, view, light, size, anchor, ss=2, ground=True, blend=0.008, farside=True, near=1.6):
    w, h = size
    ax, ay = anchor
    Z, e = view['Z'], view['e']
    f = view['ppm'] * Z
    R = view_basis(view['yaw'])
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
    t, hit = _march(fig, ro, rd_l, steps=170)
    Lw = np.asarray(light['L'], F32)
    Lw /= np.linalg.norm(Lw)
    L = (R @ Lw).astype(F32)
    n_px = bh * bw
    col = np.zeros((n_px, 3), F32)
    fur = np.zeros(n_px, F32)
    dark = np.zeros(n_px, F32)
    idx = np.nonzero(hit)[0]
    if len(idx):
        p = ro[idx] + rd_l[idx] * t[idx, None]
        n = fig.normal(p, h=0.0012)
        # each part's distance: the nearest part, and the colours blended where parts meet
        ds = np.stack([fig.prim(p, q) for q in fig.parts], 1)
        part = np.argmin(ds, 1)
        wts = np.exp(-(ds - ds.min(1, keepdims=True)) / blend)
        alb_parts = np.stack([q.get('alb', np.asarray(light['albedo'], F32)) for q in fig.parts], 0)
        alb_px = (wts @ alb_parts) / wts.sum(1, keepdims=True)
        if getattr(fig, 'pattern', None) is not None:
            alb_px = alb_px * fig.pattern(p, fig.grp[part])[:, None]
        ndl = n @ L
        v = -rd_l[idx]
        ndv = np.clip(np.einsum('ij,ij->i', n, v), 0, 1)
        wk = light.get('wrap', 0.35)
        wrap = np.clip((ndl + wk) / (1 + wk), 0, 1)
        sh = _soft_shadow(fig, p + n * 0.004, L, k=4.0)
        ao = _ao(fig, p, n, scale=0.4)
        upn = n[:, 1]
        sky = np.clip(upn * 0.5 + 0.5, 0, 1) ** 0.8
        bounce = np.clip(-upn * 0.5 + 0.5, 0, 1) ** 2
        rim = (1 - ndv) ** 3 * np.clip(ndl + 0.2, 0, 1) * np.clip(upn * 1.6 + 0.1, 0, 1)
        if getattr(fig, 'whale', False):
            # the flukes' undersides, face on to us, a little paler and mottled
            face = np.clip((ndv - 0.35) / 0.4, 0, 1) * np.isin(fig.grp[part], ['fluke'])
            mott = 0.85 + 0.3 * np.sin(p[:, 0] * 9.0 + np.sin(p[:, 1] * 7.0) * 2.0) * np.sin(p[:, 1] * 6.0 + 1.0)
            alb_px = alb_px * (1 - face[:, None]) + np.asarray(A.WHALE_UNDER, F32)[None, :] * (face * mott)[:, None]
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
            r_ = 2 * ndl[:, None] * n - L[None, :]
            sp = np.clip(np.einsum('ij,ij->i', r_, v), 0, 1) ** light.get('shine', 24) * sh
            c = c + np.asarray(light['spec'], F32)[None, :] * (0.55 * sp)[:, None]
        if farside:
            fs = np.clip((-p[:, 2] - 0.03) / 0.06, 0, 1) * np.isin(fig.grp[part], ['leg', 'paw'])
            c = c * (1 - 0.22 * fs[:, None])
        dk = np.zeros(len(idx), F32)
        for q, r in fig.feats.get('claws', []):
            dd = np.linalg.norm(p - q[None, :], axis=1)
            dk = np.maximum(dk, np.clip((r - dd) / (r * 0.35) + 0.5, 0, 1))
        dcol = np.asarray(light['dark'], F32)
        c = c * (1 - dk[:, None]) + (dcol[None, :] * (0.6 + 0.8 * wrap[:, None])) * dk[:, None]
        c = c * (1 - light['haze']) + HORIZON[None, :] * light['haze']
        col[idx] = c
        dark[idx] = dk
        furdir = np.array([q_['fur'] for q_ in fig.parts], F32)
        g = furdir[part].copy()
        g = g - (np.einsum('ij,ij->i', g, n))[:, None] * n
        g /= np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-6)
        pw = p @ R + Bw[None, :]
        p2 = pw + (g @ R) * 0.02
        sx1 = f * pw[:, 0] / pw[:, 2]
        sy1 = -f * (pw[:, 1] - e) / pw[:, 2]
        sx2 = f * p2[:, 0] / p2[:, 2]
        sy2 = -f * (p2[:, 1] - e) / p2[:, 2]
        fur[idx] = np.arctan2(sy2 - sy1, sx2 - sx1)
    cov = hit.astype(F32).reshape(bh, bw)
    col = col.reshape(bh, bw, 3)
    gfac = np.ones(n_px, F32)
    if ground and not fig.water:
        gidx = np.nonzero(~hit & (rd_l[:, 1] < 0))[0]
        if len(gidx):
            tg = -ro[gidx, 1] / rd_l[gidx, 1]
            q = ro[gidx] + rd_l[gidx] * tg[:, None]
            sel = np.nonzero((np.abs(q[:, 0]) < near) & (np.abs(q[:, 2]) < near))[0]
            if len(sel):
                qq = q[sel]
                Lsh = (R @ (np.asarray(light['Ls'], F32) / np.linalg.norm(light['Ls']))).astype(F32)
                s = _soft_shadow(fig, qq + np.array([0, 0.005, 0], F32), Lsh, k=light['ground_k'], t1=2.0)
                nrm = np.tile(np.array([0, 1, 0], F32), (len(qq), 1))
                ao = _ao(fig, qq, nrm, k=3.0, scale=0.3)
                gfac[gidx[sel]] = (1 - light['cast'] * (1 - s)) * (0.25 + 0.75 * ao)
    gfac = gfac.reshape(bh, bw)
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
    tt = t.reshape(bh, bw)
    hh = hit.reshape(bh, bw)
    spots = {}
    for key in ('eyes', 'nose', 'lids'):
        out = []
        for q, r in fig.feats.get(key, []):
            if not np.all(np.isfinite(q)):
                continue
            pw = q @ R + Bw
            u = f * pw[0] / pw[2] + ax
            vv = -f * (pw[1] - e) / pw[2] - f * e / Z + ay
            iu, iv = int(np.clip(u * ss, 0, bw - 1)), int(np.clip(vv * ss, 0, bh - 1))
            dist = float(np.linalg.norm(q - ro_l))
            seen = bool(hh[iv, iu]) and abs(float(tt[iv, iu]) - dist) < 0.02 and (not fig.water or q[1] > 0.004)
            out.append((u, vv, r * f / pw[2], seen))
        spots[key] = out
    return dict(col=cold.astype(F32), cov=covd.astype(F32), ground=down(gfac).astype(F32), fur=furd.astype(F32),
                dark=down(dark.reshape(bh, bw) * cov).astype(F32), spots=spots)


# the lights: the bears' night (sprites.LIGHT); the owl a touch brighter (snow-white feathers); the reindeer's
# colours from their parts; the whale wet and dark, with a sheen of the aurora on it
L_FOX = dict(LIGHT)
L_OWL = dict(LIGHT, gain=1.18, bounce=(0.34, 0.38, 0.48), wrap=0.55)
L_DEER = dict(LIGHT, wrap=0.5, haze=0.16)
L_WHALE = dict(LIGHT, wrap=0.3, key=(0.30, 0.44, 0.36), rim=(0.16, 0.42, 0.34), spec=(0.30, 0.70, 0.55), shine=40,
               dark=(0.02, 0.02, 0.04), haze=0.06)


def owl_eyes(rgba, rd, blink=False):
    """The owl's eyes: a yellow iris round a big dark pupil, a catch-light; seen edge-on, only a sliver."""
    rgb, a = rgba[..., :3], rgba[..., 3]
    for (u, v, r, seen) in rd['spots'].get('eyes', []):
        if not seen:
            continue
        rr = max(r * 1.08, 0.9)
        dab(rgb, a, u, v, rr, (0.86, 0.72, 0.26), 0.95)
        dab(rgb, a, u, v, rr * 0.55, (0.03, 0.03, 0.05), 0.98)
        dab(rgb, a, u - rr * 0.25, v - rr * 0.30, max(rr * 0.25, 0.45), (0.85, 0.95, 0.9), 0.8, soft=0.5)
    for (u, v, r, seen) in rd['spots'].get('lids', []):
        if seen:
            rr = max(r * 1.05, 0.9)
            for tt in np.linspace(-1, 1, 7):
                dab(rgb, a, u + tt * rr * 1.1, v + 0.2 * rr * (1 - tt * tt), max(0.4 * rr, 0.5), (0.3, 0.3, 0.36), 0.9,
                    soft=0.5)
    return rgba


# ---------------------------------------------------------------- particles and soft shapes, drawn in 2D
def soft(rgba, x, y, r, col, a, sharp=1.0):
    """A soft round blob of colour col, alpha a (over), radius r."""
    h, w = rgba.shape[:2]
    x0, x1 = int(max(0, x - 2 * r - 2)), int(min(w, x + 2 * r + 3))
    y0, y1 = int(max(0, y - 2 * r - 2)), int(min(h, y + 2 * r + 3))
    if x1 <= x0 or y1 <= y0:
        return
    yy, xx = np.mgrid[y0:y1, x0:x1].astype(F32) + 0.5
    d2 = ((xx - x) ** 2 + (yy - y) ** 2) / max(r * r, 1e-3)
    m = np.exp(-d2 * 1.6 * sharp) * a
    over(rgba, (slice(y0, y1), slice(x0, x1)), col, m)


def over(rgba, sl, col, m):
    blk = rgba[sl]
    A_ = m + blk[..., 3] * (1 - m)
    c = np.asarray(col, F32)
    rgb = (c[None, None, :] * m[..., None] + blk[..., :3] * (blk[..., 3] * (1 - m))[..., None]) / \
        np.maximum(A_[..., None], 1e-6)
    blk[..., :3] = np.where((A_ > 1e-4)[..., None], rgb, blk[..., :3])
    blk[..., 3] = A_


def line(rgba, pts, wd, col, a, taper=True):
    """A soft line through points (px), its alpha a (array or number along it)."""
    P = np.asarray(pts, F32)
    seg = np.hypot(*np.diff(P, axis=0).T)
    Lt = float(seg.sum())
    if Lt < 0.5:
        return
    n = max(3, int(Lt * 3))
    cum = np.r_[0, np.cumsum(seg)]
    s = np.linspace(0, Lt, n)
    xs = np.interp(s, cum, P[:, 0])
    ys = np.interp(s, cum, P[:, 1])
    aa = np.interp(s, np.linspace(0, Lt, len(np.atleast_1d(a))), np.atleast_1d(a).astype(F32)) if np.ndim(a) else \
        np.full(n, a, F32)
    h, w = rgba.shape[:2]
    m = np.zeros((h, w), F32)
    for x, y, av in zip(xs, ys, aa):
        x0, x1 = int(max(0, x - wd - 2)), int(min(w, x + wd + 3))
        y0, y1 = int(max(0, y - wd - 2)), int(min(h, y + wd + 3))
        if x1 <= x0 or y1 <= y0:
            continue
        yy, xx = np.mgrid[y0:y1, x0:x1].astype(F32) + 0.5
        d = np.hypot(xx - x, yy - y)
        m[y0:y1, x0:x1] = np.maximum(m[y0:y1, x0:x1], np.clip((wd * 0.5 - d) / 0.8 + 0.5, 0, 1) * av)
    over(rgba, (slice(0, h), slice(0, w)), col, m)


def snow_burst(rgba, x, y, k, ppm, seed=0, big=1.0):
    """The snow a fox throws up diving in: a soft cloud at the hole and grains flying out and up, k 0..1 (how far
    on: rising, then settling and thinning)."""
    rng = np.random.default_rng(seed)
    if k <= 0:
        return
    # the lip of the hole and the cloud
    cloud = (0.10 + 0.10 * k) * ppm * big
    soft(rgba, x, y - cloud * 0.30, cloud, SNOW, 0.40 * (1 - 0.55 * k), sharp=1.6)
    soft(rgba, x - cloud * 0.6, y - cloud * 0.12, cloud * 0.6, SNOW, 0.40 * (1 - 0.6 * k), sharp=1.8)
    soft(rgba, x + cloud * 0.7, y - cloud * 0.15, cloud * 0.55, SNOW, 0.40 * (1 - 0.6 * k), sharp=1.8)
    for i in range(int(40 * big)):
        ang = rng.uniform(0.25, np.pi - 0.25)
        sp = rng.uniform(0.25, 1.0) * ppm * 0.55 * big
        tt = k * rng.uniform(0.7, 1.1)
        gx = x + np.cos(ang) * sp * tt * 1.2
        gy = y - np.sin(ang) * sp * tt + 0.9 * ppm * tt * tt * 0.5
        if gy > y + 2:
            continue
        soft(rgba, gx, gy, rng.uniform(0.8, 1.7), SNOW * 1.12, 0.9 * (1 - 0.6 * k), sharp=2.2)


def water_rings(rgba, x, y, k, ppm, flat, n=2, a=0.6):
    for j in range(n):
        r = (0.25 + (0.9 + 0.45 * j) * k) * ppm
        ring(rgba, x, y, r, r * flat, 1.1, a * (1 - k) ** 1.2 * (0.8 if j else 1.0), seed=j + int(k * 10))


# ---------------------------------------------------------------- the fox's frames
def fox_frames():
    F = {}
    for i in range(8):
        F[f'fxTrot{i}'] = A.fox_trot_pose(i / 8)
    # standing: breathing, the tail swaying, an ear flick
    for i, (b, tw, ear) in enumerate([(0, 0.0, 0), (1, 0.06, 0), (0, 0.10, 0.4), (-1, 0.04, 0)]):
        F[f'fxStand{i}'] = A.fox_stand(breath=0.02 * b, tw=tw, ear=ear, hpitch=-0.10 + 0.02 * b)
    # nose down to the snow, sniffing along it, tail up
    down = A.fox_stand(neck=-0.55, hpitch=-0.95, ta=0.30, tc=0.10, pitch=-0.04)
    stand = A.fox_stand()
    for i in range(3):
        F[f'fxSniff{i}'] = _lerp(stand, down, rig.ease((i + 1) / 3))
    F['fxSniff3'] = dict(down, hpitch=-1.02, neck=-0.62)
    F['fxSniff4'] = dict(down, hpitch=-0.90, neck=-0.52, ear=0.2)
    # listening for a lemming under the snow: head low and forward, cocked one way and the other, ears forward
    lis = A.fox_stand(neck=0.45, hpitch=-0.55, ta=0.55, tc=0.14, pitch=-0.03, ear=-0.25)
    F['fxListen0'] = dict(_lerp(stand, lis, 0.6), yaw=-0.35)
    F['fxListen1'] = dict(lis, hroll=0.55, yaw=-0.70)
    F['fxListen2'] = dict(lis, hroll=0.05, yaw=-0.60)
    F['fxListen3'] = dict(lis, hroll=-0.50, yaw=-0.70, ear=-0.1)
    # the pounce: crouch, spring up in a high arc, dive nose first into the snow, buried to the shoulders with the
    # tail up, pull out with snow on its face, shake it off
    for name, pose in pounce_poses().items():
        F[name] = pose
    # sitting, the tail round its feet
    for i in range(4):
        F[f'fxSit{i}'] = A.fox_sit_pose(rig.ease((i + 1) / 4))
    F['fxSit4'] = A.fox_sit_pose(1.0, hroll=0.20, ear=0.15)
    F['fxSit5'] = A.fox_sit_pose(1.0, yaw=-0.55, hroll=0.12)     # looks at us
    # turning round (its face towards us on the way)
    for i in range(4):
        e = rig.ease((i + 1) / 4)
        F[f'fxTurn{i}'] = (dict(stand, neck=0.95 + 0.1 * e, hpitch=-0.10 - 0.25 * e), VIEWS['fox']['yaw'] +
                           (np.pi / 2 - VIEWS['fox']['yaw']) * e)
    return F


def _lerp(a, b, t):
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


POUNCE_DX = 0.78   # metres the pounce carries the fox forward (its ground point, standing again at the end)


def pounce_poses():
    """The mousing pounce, frame by frame (body pitch about the hips, the body's lift and carry, legs in the body's
    frame while it is in the air)."""
    H, F_ = A.FX_TOE_H, A.FX_TOE_F
    P = {}
    crouch_legs = {'fN': (F_ + (0.02, 0), 0.25), 'fF': (F_ + (-0.01, 0), 0.25),
                   'hN': (H + (0.05, 0), 0.95), 'hF': (H + (0.07, 0), 0.95)}
    # 0: crouched, weight back, looking at the spot ahead
    P['fxPounce0'] = dict(legs=crouch_legs, dy=-0.050, pitch=0.12, neck=0.30, hpitch=-0.55, ta=0.40, tc=0.10, ear=-0.2)
    # 1: up onto its hind legs, the forelegs leaving the snow
    P['fxPounce1'] = dict(legs={'fN': (F_ + (0.03, 0.06), -0.9), 'fF': (F_ + (0.0, 0.05), -0.9),
                                'hN': (H + (0.03, 0), 0.6), 'hF': (H + (0.05, 0), 0.6)},
                          dy=0.03, pitch=0.55, neck=0.40, hpitch=-0.75, ta=0.20, tc=0.05)
    # 2..5: the arc (body frame legs: tucked forelegs, hind legs streaming), nose turning down
    arc = [(0.18, 0.36, 0.45), (0.38, 0.64, 0.10), (0.56, 0.66, -0.55), (0.72, 0.40, -1.05)]
    for i, (x, yv, pit) in enumerate(arc):
        reach = i / 3
        P[f'fxPounce{2 + i}'] = dict(
            legs_body=True, legs={'fN': ((0.16 + 0.07 * reach, 0.10 - 0.04 * reach), -1.4 + 1.2 * reach),
                                  'fF': ((0.14 + 0.07 * reach, 0.11 - 0.04 * reach), -1.5 + 1.2 * reach),
                                  'hN': ((-0.25, 0.10), 1.4 - 0.4 * reach), 'hF': ((-0.23, 0.11), 1.5 - 0.4 * reach)},
            dx=x, dy=yv, pitch=pit, neck=0.55 - 0.65 * reach, hpitch=-0.35 - 0.5 * reach, ta=0.10 + 0.5 * reach,
            tc=-0.05 + 0.2 * reach, ear=-0.3)
    # 6: into the snow nose first (cut at the surface); 7-9 buried to the shoulders, hind legs braced, tail up, waving
    for i, (pit, x, dyv, tw) in enumerate([(-1.20, 0.78, 0.06, 0.0), (-1.00, 0.78, -0.03, 0.10), (-0.96, 0.78, -0.04, -0.12),
                                           (-0.98, 0.78, -0.035, 0.14)]):
        P[f'fxPounce{6 + i}'] = dict(
            cut=True, legs_body=False,
            legs={'fN': (F_ + (0.55, -0.10), 0.0), 'fF': (F_ + (0.53, -0.10), 0.0),
                  'hN': (H + (0.60, 0.0), 0.75 + 0.1 * i), 'hF': (H + (0.63, 0.0), 0.75)},
            dx=x - 0.10, dy=dyv, pitch=pit, neck=0.2, hpitch=-0.5, ta=-0.25, tc=-0.15, tw=tw)
    # 10: pulling out, head up, snow on its face; 11-12: shaking it off (head rolled one way, then the other); 13 stands
    out_legs = {'fN': (F_ + (POUNCE_DX + 0.02, 0), 0.10), 'fF': (F_ + (POUNCE_DX - 0.02, 0), 0.10),
                'hN': (H + (POUNCE_DX - 0.02, 0), 0.38), 'hF': (H + (POUNCE_DX + 0.02, 0), 0.38)}
    P['fxPounce10'] = dict(legs={'fN': (F_ + (POUNCE_DX + 0.04, 0), 0.10), 'fF': (F_ + (POUNCE_DX, 0), 0.10),
                                 'hN': (H + (POUNCE_DX - 0.02, 0), 0.5), 'hF': (H + (POUNCE_DX, 0), 0.5)},
                           dx=POUNCE_DX - 0.02, dy=-0.02, pitch=-0.25, neck=0.2, hpitch=-0.75, ta=0.5, tc=0.15)
    P['fxPounce11'] = dict(legs=out_legs, dx=POUNCE_DX, neck=0.85, hpitch=-0.05, hroll=0.55, ear=0.4, ta=0.7, tc=0.15,
                           tw=0.15)
    P['fxPounce12'] = dict(legs=out_legs, dx=POUNCE_DX, neck=0.85, hpitch=-0.05, hroll=-0.55, ear=-0.3, ta=0.7,
                           tc=0.15, tw=-0.15)
    P['fxPounce13'] = dict(legs=out_legs, dx=POUNCE_DX, neck=0.95, hpitch=-0.15, hroll=0.10, ta=0.75, tc=0.18)
    for k in P:
        P[k]['_dx'] = P[k].get('dx', 0.0)
    # legs on the ground are in the figure's frame: the planted ones carried forward with the body where it landed
    return P


# where the snow flies in each pounce frame: (k of the burst, and whether snow is on its face)
POUNCE_SNOW = {6: 0.25, 7: 0.55, 8: 0.8, 9: 1.0, 10: 0.0, 11: 0.0, 12: 0.0}


def fox_frame(name, pose, yaw=None):
    view = dict(VIEWS['fox'])
    if yaw is not None:
        view['yaw'] = yaw
    (w, h), anchor = CANVAS['fox']
    pose = dict(pose)
    pose.pop('_dx', None)
    fig = A.fox(pose)
    rd = render(fig, view, L_FOX, (w, h), anchor, blend=0.006, near=1.4)
    rgba = paint_frame(rd, BRUSH['fox'], seed=7, cute=1.15, nose=1.0)
    if not pose.get('cut'):
        rgba = with_shadow(rgba, rd['ground'], rd['cov'], strength=0.75)
    ppm = view['ppm']
    if name.startswith('fxPounce'):
        i = int(name[8:])
        hx = anchor[0] + 0.70 * ppm * np.cos(view['yaw'])
        if i in POUNCE_SNOW and POUNCE_SNOW[i] > 0:
            # the hole and the snow thrown up
            soft(rgba, hx, anchor[1] - 1, 0.10 * ppm, SNOW * 0.92, 0.65)
            snow_burst(rgba, hx, anchor[1] - 2, POUNCE_SNOW[i], ppm, seed=3, big=1.0)
        if i in (10, 11, 12):
            # snow falling off its face, and the hole it left
            soft(rgba, hx + 0.03 * ppm, anchor[1] - 1, 0.07 * ppm, SNOW * 0.8, 0.5)
            rng = np.random.default_rng(i)
            for _ in range(14 if i > 10 else 8):
                gx = anchor[0] + (POUNCE_DX + 0.10 + rng.normal(0, 0.06)) * ppm + (8 if i == 11 else -8 if i == 12 else 0)
                gy = anchor[1] - rng.uniform(0.15, 0.38) * ppm
                soft(rgba, gx, gy, rng.uniform(0.8, 1.6), SNOW * 1.1, 0.75, sharp=1.4)
    return rgba


# ---------------------------------------------------------------- the owl's frames
def owl_frames():
    """name -> ('perch' | 'fly', pose)."""
    F = {}
    # gliding: wings level and wide in a shallow V, a slow rise and fall of the primaries
    for i, (el, dr) in enumerate([(0.16, -0.10), (0.20, -0.14), (0.16, -0.08), (0.12, -0.04)]):
        F[f'owGlide{i}'] = ('fly', dict(elev=el, droop=dr, fold=0.22, sweep=0.14, spread=1.2, bank=0.0))
    # flapping (taking off, climbing)
    for i in range(6):
        F[f'owFlap{i}'] = ('fly', A.owl_flap_pose(i / 6))
    # landing: flaring, wings up and forward, feet reaching
    for i, (el, pit, lg) in enumerate([(0.5, 0.25, 0.4), (0.9, 0.55, 0.8), (1.15, 0.80, 1.0)]):
        F[f'owLand{i}'] = ('fly', dict(elev=el, fold=0.10, sweep=-0.05, droop=-0.2, pitch=pit, legs=lg, spread=1.3))
    # perched, wings settling, then still: breathing, blinking, turning its head round to us and back
    F['owPerch1'] = ('perch', dict(open=0.35, lean=0.15))
    F['owPerch2'] = ('perch', dict(breath=0.02))
    F['owPerch3'] = ('perch', dict(breath=-0.01))
    F['owPerchBlink'] = ('perch', dict(breath=0.0, blink=True))
    for i, (yw, rl) in enumerate([(-0.45, 0.05), (-0.95, 0.10), (-1.35, 0.12), (-1.55, 0.30)]):
        F[f'owTurn{i}'] = ('perch', dict(yaw=yw, hroll=rl))
    F['owTurnBlink'] = ('perch', dict(yaw=-1.55, hroll=0.30, blink=True))
    F['owTurnTilt'] = ('perch', dict(yaw=-1.50, hroll=-0.25))
    # taking off: crouch, wings up
    F['owUp0'] = ('perch', dict(crouch=1.0, lean=0.35, open=0.3))
    return F


def owl_frame(name, kind, pose):
    if kind == 'fly':
        view = VIEWS['owlfly']
        (w, h), anchor = CANVAS['owlfly']
        pose = dict(pose)
        fig = A.owl_flying(pose)
        rd = render(fig, view, L_OWL, (w, h), anchor, ground=False, farside=False, blend=0.006)
    else:
        view = VIEWS['owl']
        (w, h), anchor = CANVAS['owl']
        fig = A.owl_perched(pose)
        rd = render(fig, view, L_OWL, (w, h), anchor, ground=True, farside=False, blend=0.006, near=0.6)
    rgba = paint_frame(rd, BRUSH['owl'], seed=11, eyes=False)
    rgba = owl_eyes(rgba, rd)
    if kind == 'perch':
        rgba = with_shadow(rgba, rd['ground'], rd['cov'], strength=0.55)
    return rgba


# ---------------------------------------------------------------- the reindeer
def deer_frames():
    F = {}
    for i in range(8):
        F[f'rdWalk{i}'] = A.rd_walk_pose(i / 8)
    stand = dict(legs=A.rd_rest_legs(), neck=0.72, hpitch=-0.80)
    F['rdStand0'] = stand
    F['rdLook0'] = dict(stand, neck=0.95, hpitch=-0.95, yaw=-0.35)
    F['rdLook1'] = dict(stand, neck=1.0, hpitch=-1.0, yaw=-0.75, ear=0.3)
    # grazing: the neck stretched down and the muzzle to the snow (the head's pitch is given against the neck's)
    F['rdGraze0'] = dict(stand, neck=-0.85, nlen=0.50, hpitch=-1.15 + (-0.85 - 0.75) * 0.8, pitch=-0.03)
    F['rdGraze1'] = dict(stand, neck=-1.20, nlen=0.60, hpitch=-1.45 + (-1.20 - 0.75) * 0.8, pitch=-0.06)
    return F


def deer_frame(name, pose):
    view = VIEWS['deer']
    (w, h), anchor = CANVAS['deer']
    fig = A.reindeer(pose)
    rd = render(fig, view, L_DEER, (w, h), anchor, blend=0.02, near=2.5)
    rgba = paint_frame(rd, BRUSH['deer'], seed=13, cute=0.9)
    return with_shadow(rgba, rd['ground'], rd['cov'], strength=0.6)


# ---------------------------------------------------------------- the whale's tail
WHALE_SEQ = [
    ('wh0', None),                                    # a swell of the surface
    ('wh1', dict(rise=-0.20, bend=-0.5)),             # the back's arch, breaking the surface
    ('wh2', dict(rise=0.25, bend=-0.35, curl=0.1)),
    ('wh3', dict(rise=0.70, bend=-0.18, curl=0.18)),  # the stock up, the flukes coming out, water pouring off
    ('wh4', dict(rise=1.10, bend=-0.06, curl=0.25)),
    ('wh5', dict(rise=1.30, curl=0.30)),              # high, face on: the flukes' undersides
    ('wh6', dict(rise=1.32, lean=0.05, curl=0.32)),
    ('wh7', dict(rise=1.30, bend=-0.28, lean=0.05, curl=0.30)),   # tipping towards us to slap
    ('wh8', dict(rise=1.30, bend=-0.72, lean=0.06, curl=0.25)),
    ('wh9', dict(rise=1.25, bend=-1.12, lean=0.05, curl=0.20)),
    ('wh10', dict(rise=0.95, bend=-1.52, lean=0.04, curl=0.10)),  # flat on the water: the slap
    ('wh11', None), ('wh12', None), ('wh13', None), ('wh14', None), ('wh15', None),   # the spray falling, rings
]
# while the flukes are held up (water pouring off them) they tilt a little and sink, never still
WHALE_HOLD = [
    ('wh5a', dict(rise=1.31, lean=0.02, curl=0.31)),
    ('wh6a', dict(rise=1.29, lean=0.07, curl=0.33)),
    ('wh6b', dict(rise=1.26, lean=0.09, bend=-0.06, curl=0.32)),
    ('wh6c', dict(rise=1.27, lean=0.08, bend=-0.14, curl=0.31)),
]
STREAMS = {'wh3': 1.0, 'wh4': 1.0, 'wh5': 0.85, 'wh5a': 0.72, 'wh6': 0.6, 'wh6a': 0.56, 'wh6b': 0.5, 'wh6c': 0.47,
           'wh7': 0.45, 'wh8': 0.3, 'wh9': 0.2}
SPLASH = {'wh10': 0.10, 'wh11': 0.30, 'wh12': 0.52, 'wh13': 0.72, 'wh14': 0.90, 'wh15': 1.08}
SPLASH_X = 0.0       # where the flukes come down (metres from the stock, in the picture: they fall towards us)


def whale_frame(name, pose):
    view = VIEWS['whale']
    (w, h), (ax, ay) = CANVAS['whale']
    ppm = view['ppm']
    flat = view['e'] / view['Z'] * 2.2
    if pose is not None:
        fig = A.whale(pose)
        rd = render(fig, view, L_WHALE, (w, h), (ax, ay), ground=False, farside=False, blend=0.05)
        rgba = paint_frame(rd, BRUSH['whale'], seed=17, eyes=False)
        rgba[..., 3] *= np.clip((ay - np.arange(h, dtype=F32)[:, None]) / 1.5 + 0.3, 0, 1)
    else:
        rgba = np.zeros((h, w, 4), F32)
    rng = np.random.default_rng(sum(map(ord, name)))
    if name == 'wh0':
        ring(rgba, ax, ay, 0.9 * ppm, 0.9 * ppm * flat, 1.2, 0.45, seed=1)
        ring(rgba, ax, ay, 0.5 * ppm, 0.5 * ppm * flat, 1.0, 0.30, seed=3)
    if name in ('wh1', 'wh2', 'wh3', 'wh4', 'wh5', 'wh6', 'wh7', 'wh8', 'wh9', 'wh5a', 'wh6a', 'wh6b', 'wh6c'):
        # the water round the stock: a ring of white water where it breaks the surface
        k = {'wh1': 0.2, 'wh2': 0.4, 'wh3': 0.55}.get(name, 0.7)
        ring(rgba, ax, ay, (0.45 + 0.6 * k) * ppm, (0.45 + 0.6 * k) * ppm * flat, 1.3, 0.75 - 0.3 * k, seed=2)
        for j in range(10):
            soft(rgba, ax + rng.normal(0, 0.22 * ppm), ay - rng.uniform(0, 2), rng.uniform(1.0, 2.2), SPRAY * 1.02,
                 0.45 * (1 - 0.5 * k), sharp=2.0)
    if name in STREAMS and pose is not None:
        # water pouring off the flukes: sheets running down their faces, falling from their lower edges in thin
        # broken streams and drops
        s = STREAMS[name]
        cov = rgba[..., 3] > 0.5
        cols = np.nonzero(cov[:int(ay) - 3].any(0))[0]
        if len(cols):
            for _ in range(int(11 * s) + 3):
                xc = int(rng.choice(cols))
                ys = np.nonzero(cov[:int(ay) - 3, xc])[0]
                top, low = ys.min(), ys.max()
                # on the face: a faint wet run down it
                n_ = 8
                line(rgba, np.stack([np.full(n_, xc + 0.5), np.linspace(top + 2, low, n_)], 1), 0.7, SPRAY * 0.9,
                     np.linspace(0.04, 0.22, n_) * s)
                if low >= ay - 4:
                    continue
                # off the edge: a short stream breaking at once into falling drops
                ln = (ay - low) * rng.uniform(0.15, 0.35)
                line(rgba, [(xc + 0.5, low), (xc + 0.5, low + ln)], rng.uniform(0.6, 0.9), SPRAY * 1.05,
                     np.linspace(0.55, 0.1, 5) * s)
                for _ in range(4):
                    yd = rng.uniform(low + ln, ay - 1)
                    soft(rgba, xc + rng.normal(0, 0.8), yd, rng.uniform(0.45, 0.8), SPRAY * 1.12, 0.7 * s, sharp=2.2)
    if name in SPLASH:
        k = SPLASH[name]
        cx = ax + SPLASH_X * ppm
        up = np.sin(np.pi * min(k, 1.0) * 0.85)
        # the slap: white water thrown up in a crown and a sheet, falling back; the surface churned white; rings
        # the white water churned on the surface
        for j in range(34):
            soft(rgba, cx + rng.normal(0, 0.75 * ppm), ay - rng.uniform(0, 3), rng.uniform(1.2, 3.0), SPRAY * 1.05,
                 0.50 * (1.1 - k), sharp=2.0)
        # a crown of spray thrown up and falling back: many small drops, streaked a little along their flight
        for j in range(170):
            ang = rng.uniform(0.35, np.pi - 0.35)
            sp = rng.uniform(0.25, 1.0) ** 0.6
            vx, vy = np.cos(ang) * sp * 1.5 * ppm, -np.sin(ang) * sp * 2.6 * ppm
            tt = min(k, 1.0) * rng.uniform(0.85, 1.1)
            gx = cx + rng.normal(0, 0.45 * ppm) + vx * tt * 0.6
            gy = ay + vy * tt + 2.2 * ppm * tt * tt
            if gy > ay:
                continue
            vdy = vy + 4.4 * ppm * tt
            ln = rng.uniform(0.8, 2.2)
            nrm = np.hypot(vx * 0.6, vdy) + 1e-6
            line(rgba, [(gx, gy), (gx - vx * 0.6 / nrm * ln, gy - vdy / nrm * ln)], rng.uniform(0.7, 1.2),
                 SPRAY * rng.uniform(1.0, 1.15), 0.80 * (1.15 - k) ** 0.7)
        water_rings(rgba, cx, ay, min(1.0, k * 0.85), ppm, flat, n=2, a=0.8)
    return rgba


# ---------------------------------------------------------------- smoke, a shooting star, prints, the dragon
def smoke_frames(n=16):
    """The cabin's smoke, a seamless loop: puffs leave the chimney, rise, grow, drift a little to the right and thin
    out. Its anchor is the chimney's top (at the desktop's scale)."""
    w, h = 70, 170
    ax, ay = 18, 162
    out = {}
    M = 24
    life = 2.0           # in loops
    for i in range(n):
        t = i / n
        rgba = np.zeros((h, w, 4), F32)
        for j in range(M):
            a = ((t / life) + j / M) % 1.0            # age, 0..1 of its life
            rng = np.random.default_rng(j % (M // 2))
            yv = -a * 150 - 3
            xv = 14 * a ** 1.4 + 4 * np.sin(a * 5 + rng.uniform(0, 6)) * a
            r = 3.0 + 15 * a ** 0.85
            al = 0.26 * np.clip(a / 0.06, 0, 1) * (1 - a) ** 1.3
            # warm just above the chimney (the fire's glow), cool higher up, the aurora's green on its right
            col = np.array([0.56, 0.50, 0.50], F32) * (1 - a) + np.array([0.40, 0.44, 0.58], F32) * a
            soft(rgba, ax + xv, ay + yv, r, col, al)
            soft(rgba, ax + xv + r * 0.4, ay + yv - r * 0.2, r * 0.6, col + np.array([0.0, 0.06, 0.03], F32), al * 0.5)
        out[f'smoke{i:02d}'] = (rgba, (ax, ay))
    return out


def meteor_frames():
    """A shooting star: a thin streak whose head runs 260 px down to the right in seven frames and brightens, its
    trail lengthening behind it, then the trail fades in five more. The anchor is where the head starts."""
    ang = np.deg2rad(22.0)
    Lh = 260.0
    w, h = int(Lh * np.cos(ang)) + 24, int(Lh * np.sin(ang)) + 22
    ax, ay = 10, 9
    dvec = np.array([np.cos(ang), np.sin(ang)], F32)
    out = {}
    for i in range(12):
        rgba = np.zeros((h, w, 4), F32)
        if i < 7:
            s = Lh * rig.ease((i + 1) / 7) ** 0.9
            tail = min(s, 40 + 120 * (i + 1) / 7)
            bright = 0.55 + 0.45 * np.sin(np.pi * (i + 1) / 8)
            fade = 1.0
        else:
            s = Lh
            tail = 160 - 18 * (i - 7)
            bright = 0.0
            fade = (1 - (i - 6) / 6) ** 1.5
        head = np.array([ax, ay], F32) + dvec * s
        t0 = head - dvec * tail
        n = 14
        pts = np.stack([np.linspace(t0[0], head[0], n), np.linspace(t0[1], head[1], n)], 1)
        line(rgba, pts, 1.3, (0.70, 0.95, 0.88), np.linspace(0.0, 0.75, n) ** 1.6 * fade)
        line(rgba, pts[n // 2:], 0.8, (0.95, 0.98, 1.0), np.linspace(0.0, 0.9, n - n // 2) ** 1.4 * fade)
        if bright > 0:
            soft(rgba, head[0], head[1], 2.6, (0.92, 0.97, 1.0), 0.85 * bright)
            soft(rgba, head[0], head[1], 6.0, (0.70, 0.95, 0.88), 0.22 * bright)
        out[f'meteor{i:02d}'] = (rgba, (ax, ay))
    return out


def prints_frames():
    """The trails' stamps: one print each (the page stamps them every `every` px, on alternate sides of the way it
    walks), a shallow dent in the snow seen at a low angle: a dark hollow with four toes in front, a faint lit lip.
    Anchor: the print's middle."""
    out = {}
    for key, rx in (('printBear', 21.0), ('printCub', 10.5)):
        ry = rx * 0.17
        w, h = int(rx * 2.6 + 8), int(ry * 2 + 8)
        ax, ay = w / 2 - rx * 0.15, h / 2
        rgba = np.zeros((h, w, 4), F32)
        yy, xx = np.mgrid[0:h, 0:w].astype(F32) + 0.5
        d = ((xx - ax) / rx) ** 2 + ((yy - ay) / ry) ** 2
        over(rgba, (slice(0, h), slice(0, w)), (0.07, 0.08, 0.19), np.clip((1 - d) * 2.5, 0, 1) * 0.55)
        for k in range(4):
            tx = ax + rx * (0.92 + 0.06 * abs(k - 1.5))
            ty = ay + (k - 1.5) * ry * 0.48
            soft(rgba, tx, ty, max(rx * 0.11, 0.9), (0.07, 0.08, 0.19), 0.45, sharp=1.6)
        lip = np.clip(1 - np.abs(np.sqrt(np.maximum(d, 0)) - 1.15) * 5, 0, 1) * (yy > ay) * 0.18
        over(rgba, (slice(0, h), slice(0, w)), (0.55, 0.62, 0.86), lip)
        out[key] = (rgba, (ax, ay))
    return out


# the dragon's spine in its rect (fractions of the rect), head first. Desktop: the head at the foot of the main
# curtain's curl, the body running up along under the curtain's hem in a slow S and the tail thinning into the
# curtain at the top right (life.py MORPHS places the rect over the curl). Phone: a long low serpent under the
# curtain's lower end, the tail rising towards it at the right.
DRAGON_SPINE = {
    'desktop': [(0.233, 0.895), (0.314, 0.883), (0.354, 0.811), (0.367, 0.698), (0.385, 0.593), (0.434, 0.535),
                (0.516, 0.524), (0.608, 0.528), (0.681, 0.506), (0.725, 0.438), (0.749, 0.343), (0.778, 0.254),
                (0.829, 0.198), (0.903, 0.175), (0.982, 0.161)],
    'phone': [(0.100, 0.624), (0.163, 0.790), (0.226, 0.702), (0.289, 0.461), (0.351, 0.323), (0.414, 0.424),
              (0.477, 0.651), (0.540, 0.762), (0.603, 0.651), (0.666, 0.441), (0.729, 0.354), (0.791, 0.472),
              (0.854, 0.564), (0.917, 0.503), (0.980, 0.256)],
}


def dragon_frame(W, H, form, seed=5):
    """The aurora gathering into a Chinese dragon (龙), for a morph (added over its rect, which is this frame's size).
    Its silhouette reads as a dragon: a slender sinuous body; a long head with a raised brow, a blunt nose and a jaw;
    branched deer's antlers swept back; two long whiskers from the snout trailing back and waving; a mane of long
    strands streaming back from the head and neck (no saw-teeth); soft wisps along the back; four slender legs with
    three claws each; a tufted tail; a pearl before its nose. That silhouette is then lit as the curtains are: it is
    striped with the curtains' own vertical rays, brightest along its lower edge (the hem), with rays rising from the
    hem and turning violet at their tops; its outline soft; at its brightest about half the curtain's own light. RGB is
    the light's colour, alpha its strength."""
    from PIL import ImageDraw
    rng = np.random.default_rng(seed)
    k2 = 2                                   # drawn at twice the size, then averaged down
    D_ = Image.new('L', (W * k2, H * k2), 0)
    dr = ImageDraw.Draw(D_)
    desk = form == 'desktop'
    r0 = (14.0 if desk else 9.0)             # the body's half thickness at its fullest (px)
    ctrl = np.array(DRAGON_SPINE[form], F32) * (W, H)
    from scene import _spline
    P, _ = _spline(ctrl, 900)
    seg = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]
    s = seg / seg[-1]
    tang = np.gradient(P, axis=0)
    tang /= np.linalg.norm(tang, axis=1, keepdims=True) + 1e-9
    nrm = np.stack([-tang[:, 1], tang[:, 0]], 1)
    nrm = np.where((nrm[:, 1] > 0)[:, None], nrm, -nrm)      # pointing down the picture (the belly's side)
    rad = r0 * (0.80 + 0.20 * np.clip(s / 0.12, 0, 1)) * (1 - 0.86 * np.clip((s - 0.58) / 0.42, 0, 1) ** 1.1)

    def disc(x, y, r, v=255):
        dr.ellipse([(x - r) * k2, (y - r) * k2, (x + r) * k2, (y + r) * k2], fill=v)

    def stroke(pts, w0, w1=None, v=255):
        w1 = w0 if w1 is None else w1
        for i, (p, q) in enumerate(zip(pts[:-1], pts[1:])):
            w = w0 + (w1 - w0) * i / max(1, len(pts) - 2)
            dr.line([(p[0] * k2, p[1] * k2), (q[0] * k2, q[1] * k2)], fill=v, width=max(1, int(round(w * k2))))
            disc(q[0], q[1], w / 2, v)

    def wavy(p0, d, ln, amp, waves, ph, w0, w1, n=28, v=255):
        d = np.asarray(d, F32) / (np.linalg.norm(d) + 1e-9)
        q = np.array([-d[1], d[0]], F32)
        pts = [np.asarray(p0, F32) + d * ln * t + q * amp * np.sin(waves * 2 * np.pi * t + ph) * t for t in
               np.linspace(0, 1, n)]
        stroke(pts, w0, w1, v)
    # the body
    for k in range(0, len(P), 2):
        disc(P[k, 0], P[k, 1], rad[k])
    # the head: at the spine's start, facing back along it (away from the body)
    hd = -(P[6] - P[0]) / (np.linalg.norm(P[6] - P[0]) + 1e-9)
    hn = np.array([-hd[1], hd[0]], F32)
    if hn[1] > 0:
        hn = -hn                              # the head's "up" is up the picture
    hs = r0 / 14.0 * (1.35 if desk else 1.2)
    O = P[0]

    def at(u, v):
        return O + hd * u * hs + hn * v * hs

    def poly(pts, v=255):
        dr.polygon([tuple(at(u, w_) * k2) for u, w_ in pts], fill=v)
    hs_ = hs
    disc(*at(4, 3), 19 * hs_)                                         # the skull
    poly([(8, 15), (34, 13), (58, 8), (66, 2), (64, -4), (54, -6), (14, -8), (4, -2)])      # brow and snout
    disc(*at(60, 2), 8 * hs_)                                         # the blunt nose
    poly([(10, -10), (50, -12), (54, -19), (42, -20), (12, -17)])     # the lower jaw, a little open
    poly([(8, 12), (30, 18), (36, 14), (14, 6)])                     # the raised brow
    # the antlers: a main beam swept back and up, with tines; the far one behind, a little lower
    for off, v in ((0.0, 255), (-7.0, 200)):
        b0 = at(2 + off, 17 + off * 0.3)
        beam = [b0, at(-8 + off, 32), at(-24 + off, 46), at(-42 + off, 52)]
        stroke(beam, 4.2 * hs_, 2.2 * hs_, v)
        for (i, du, dv, ln) in ((1, 3, 1.4, 14), (2, 2, 1.6, 13), (2, -1.2, 1.0, 12)):
            p0 = beam[i]
            d_ = hd * du + hn * dv
            d_ = d_ / np.linalg.norm(d_)
            stroke([p0, p0 + d_ * ln * hs_], 2.6 * hs_, 1.4 * hs_, v)
    # the mane: long strands streaming back from the back of the head and the neck, waving
    for j in range(11):
        base = at(-8 - 3.0 * j + rng.uniform(-2, 2), 10 - 1.6 * j + rng.uniform(-2, 2))
        d_ = -hd * 1.0 + hn * rng.uniform(0.05, 0.55)
        wavy(base, d_, (55 + 4 * j + rng.uniform(-8, 8)) * hs_, 7 * hs_, 1.2, rng.uniform(0, 6), 5.0 * hs_,
             1.2 * hs_, v=210)
    # the beard: a few short strands under the jaw
    for j in range(4):
        wavy(at(24 - 6 * j, -16), -hn * 1.0 - hd * 0.5, 16 * hs_, 3 * hs_, 0.8, j, 3.0 * hs_, 1.0 * hs_, v=200)
    # the whiskers: two long barbels from the snout, out forward, then trailing back below the head, waving
    for j, (dv, ph) in enumerate(((0.0, 0.0), (-5.0, 1.7))):
        pts = []
        for t in np.linspace(0, 1, 60):
            u = 62 + 22 * np.sin(np.pi * min(1, t * 2.4)) - 230 * max(0.0, t - 0.36)
            v_ = -2 + dv - 30 * t + 9 * np.sin(t * 13 + ph) * t
            pts.append(at(u, v_))
        stroke(pts, 2.6 * hs_, 1.2 * hs_, v=235)
    # the pearl it chases, just before its nose
    pearl = at(96, 8)
    disc(*pearl, 7.5 * hs_)
    # the eye and the mouth: dark gaps in the light, so the face reads
    gap = Image.new('L', D_.size, 0)
    dg = ImageDraw.Draw(gap)
    e = at(26, 8)
    dg.ellipse([(e[0] - 3.4 * hs_) * k2, (e[1] - 2.8 * hs_) * k2, (e[0] + 3.4 * hs_) * k2, (e[1] + 2.8 * hs_) * k2],
               fill=255)
    dg.line([tuple(at(14, -9) * k2), tuple(at(52, -9) * k2)], fill=255, width=int(2.4 * hs_ * k2))
    # the legs: slender, bent back, three claws spread forward
    for sk, near in ((0.10, 1), (0.145, 0), (0.47, 1), (0.515, 0)):
        k = int(sk * len(P))
        r = rad[k]
        hip = P[k] + nrm[k] * r * 0.5
        back = -tang[k] if tang[k, 0] * hd[0] < 0 else tang[k]
        knee = hip + nrm[k] * r * 1.7 + back * r * 0.9
        foot = knee + nrm[k] * r * 1.0 - back * r * 1.3
        v = 235 if near else 190
        stroke([hip, knee, foot], 6.0 * r / r0, 3.6 * r / r0, v)
        fwd = -back
        for c in (-0.55, 0.0, 0.55):
            d_ = fwd * np.cos(c) + nrm[k] * np.sin(c) * 0.8 + nrm[k] * 0.35
            stroke([foot, foot + d_ * r * 0.75], 2.2, 1.2, v)
    # soft wisps along the back (a flowing crest, not spines), leaning back
    for k in range(60, int(len(P) * 0.86), 26):
        r = rad[k]
        b = P[k] - nrm[k] * r * 0.85
        d_ = -nrm[k] * 0.9 + (tang[k] if tang[k, 0] * hd[0] < 0 else -tang[k]) * 1.0
        wavy(b, d_, r * 1.5, r * 0.25, 0.7, k * 0.1, max(2.0, r * 0.32), 1.0, n=10, v=170)
    # the tufted tail: strands fanning from the tip
    tip, tt = P[-1], tang[-1]
    for j in range(7):
        a = (j - 3) * 0.32
        d_ = np.array([tt[0] * np.cos(a) - tt[1] * np.sin(a), tt[0] * np.sin(a) + tt[1] * np.cos(a)], F32)
        wavy(tip - tt * 4, d_, (22 + 6 * (j % 3)) * (r0 / 15.0), 4.0, 0.9, j, 4.0 * r0 / 15.0, 1.0, n=12, v=220)
    D = np.asarray(D_, F32).reshape(H, k2, W, k2).mean((1, 3)) / 255.0
    Gp = np.asarray(gap, F32).reshape(H, k2, W, k2).mean((1, 3)) / 255.0
    D = D * (1 - 0.85 * ndi.gaussian_filter(Gp, 0.6))
    D = ndi.gaussian_filter(D, 1.6)                                     # a soft outline (3 to 4 px)
    # lit as the curtains are: vertical ray streaks, a bright hem along the lower edges, rays rising from the hem
    St = ndi.gaussian_filter(rng.standard_normal((H, W)).astype(F32), (16.0, 1.4))
    St = np.clip(0.78 + 0.28 * St / (St.std() + 1e-6), 0.4, 1.15)
    below = np.vstack([D[5:], np.zeros((5, W), F32)])
    hem = np.clip(D - below, 0, 1)
    hem = ndi.gaussian_filter(hem, 1.0)
    rays = np.zeros_like(D)
    tops = np.zeros_like(D)
    for kk in range(1, 31):
        sh = np.vstack([hem[kk:], np.zeros((kk, W), F32)])            # the hem kk px below, lighting upwards
        rays += sh * np.exp(-kk / 8.0) * 0.12
        if kk > 8:
            tops += sh * np.exp(-(kk - 8) / 10.0) * 0.05
    G = (0.80 * D + 0.80 * hem) * St + 0.45 * rays * St
    V = 0.55 * tops * St + 0.10 * D
    pe = np.exp(-(((np.arange(W)[None, :] + 0.5 - pearl[0]) ** 2 + (np.arange(H)[:, None] + 0.5 - pearl[1]) ** 2) /
                  (2 * (10 * hs) ** 2)))
    G = G + 0.25 * pe
    col = G[..., None] * np.array([0.16, 0.92, 0.60], F32) + V[..., None] * np.array([0.40, 0.17, 0.72], F32)
    col += pe[..., None] * 0.12 * np.array([0.7, 0.8, 0.9], F32)
    # fade to nothing at the rect's edges
    yy, xx = np.mgrid[0:H, 0:W].astype(F32) + 0.5
    fe = 0.06 * min(W, H)
    ex = np.clip(np.minimum(xx, W - xx) / fe, 0, 1)
    ey = np.clip(np.minimum(yy, H - yy) / fe, 0, 1)
    col *= (ex * ey)[..., None]
    # as light added to the sky: at its brightest about half the curtain's own, so it reads as the aurora's own
    # curl and not a lamp
    a = np.clip(col.max(2) / 0.75, 0, 1) * 0.46
    rgb = np.where(a[..., None] > 1e-4, col / np.maximum(col.max(2, keepdims=True), 1e-4), 0)
    return np.concatenate([np.clip(rgb, 0, 1), a[..., None]], -1).astype(F32)


# ---------------------------------------------------------------- jobs, cache, packing
def all_jobs(only=None):
    jobs = []
    if only in (None, 'fox'):
        for n, p in fox_frames().items():
            if isinstance(p, tuple):
                jobs.append(('fox', n, p[0], p[1]))
            else:
                jobs.append(('fox', n, p, None))
    if only in (None, 'owl'):
        jobs += [('owl', n, p, kind) for n, (kind, p) in owl_frames().items()]
    if only in (None, 'deer'):
        jobs += [('deer', n, p, None) for n, p in deer_frames().items()]
    if only in (None, 'whale'):
        jobs += [('whale', n, p, None) for n, p in WHALE_SEQ + WHALE_HOLD]
    return jobs


def _cache_key(job):
    h = hashlib.sha1()
    for f in ('rig.py', 'animals.py', 'sprites.py', 'sprites2.py', 'paint.py'):
        with open(os.path.join(HERE, f), 'rb') as fh:
            h.update(fh.read())
    h.update(repr(job).encode())
    return h.hexdigest()[:16]


def make_frame(job):
    path = os.path.join(DEV, 'frame-cache2', f'{job[1]}-{_cache_key(job)}.npy')
    if os.path.exists(path) and not os.environ.get('SPRITES_FRESH'):
        return job[1], np.load(path).astype(F32)
    kind, name, pose, extra = job
    if kind == 'fox':
        rgba = fox_frame(name, pose, extra)
    elif kind == 'owl':
        rgba = owl_frame(name, extra, pose)
    elif kind == 'deer':
        rgba = deer_frame(name, pose)
    else:
        rgba = whale_frame(name, pose)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    np.save(path, rgba.astype(np.float16))
    return name, rgba


def anchor_of(kind, extra):
    if kind == 'owl':
        if extra == 'fly':
            ax, ay = CANVAS['owlfly'][1]
            return (ax, ay + OWL_FEET)
        return CANVAS['owl'][1]
    return CANVAS[kind][1]


def cycles(meta_frames=None):
    """The new cycles. Walks carry `stride` (sheet px walked per frame at scale 1, as the engine reads it); the
    pounce its carry `dx` (sheet px at scale 1)."""
    m = lambda pre, idx: [f'{pre}{i}' for i in idx]
    cy_fox = VIEWS['fox']['ppm'] * float(np.cos(VIEWS['fox']['yaw']))
    cy_deer = VIEWS['deer']['ppm'] * float(np.cos(VIEWS['deer']['yaw']))
    C_ = {
        'foxTrot': dict(frames=m('fxTrot', range(8)), fps=10, stride=round(A.FOX_TROT['stride'] * cy_fox / 8, 3)),
        'foxStand': dict(frames=m('fxStand', range(4)), fps=2),
        'foxSniff': dict(frames=m('fxSniff', [0, 1, 2, 3, 4, 3, 4, 3, 4, 3, 2, 1, 0]), fps=7),
        'foxListen': dict(frames=m('fxListen', [0, 1, 1, 1, 2, 3, 3, 3, 2, 1, 1, 2, 0]), fps=5),
        'foxPounce': dict(frames=m('fxPounce', [0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 8, 9, 10, 11, 12, 11, 12, 13]),
                          fps=10, dx=round(POUNCE_DX * cy_fox, 2)),
        'foxSit': dict(frames=m('fxSit', range(4)) + ['fxSit3'], fps=6),
        'foxSitIdle': dict(frames=['fxSit3', 'fxSit3', 'fxSit4', 'fxSit4', 'fxSit3', 'fxSit5', 'fxSit5', 'fxSit5',
                                   'fxSit3'], fps=2),
        'foxSitUp': dict(frames=m('fxSit', [3, 2, 1, 0]) + ['fxStand0'], fps=8),
        'foxTurn': dict(frames=m('fxTurn', range(4)), fps=7),
        'foxTurnEnd': dict(frames=m('fxTurn', [3, 2, 1, 0]) + ['fxStand0'], fps=7),
        'owlGlide': dict(frames=m('owGlide', [0, 1, 2, 3]), fps=3),
        'owlFlap': dict(frames=m('owFlap', range(6)), fps=10),
        'owlLand': dict(frames=m('owLand', [0, 1, 2, 2]) + m('owPerch', [1, 1, 2]), fps=7),
        'owlPerch': dict(frames=['owPerch2', 'owPerch3', 'owPerch2', 'owPerch3', 'owPerchBlink', 'owPerch2'], fps=2),
        'owlTurn': dict(frames=m('owTurn', range(4)) + ['owTurn3', 'owTurn3', 'owTurnBlink', 'owTurn3', 'owTurnTilt',
                                                         'owTurnTilt', 'owTurn3', 'owTurn3'] +
                        m('owTurn', [2, 1, 0]) + ['owPerch2'], fps=5),
        'owlTakeoff': dict(frames=['owUp0', 'owUp0', 'owUp0'] + m('owFlap', [0, 1, 2]), fps=8),
        'deerWalk': dict(frames=m('rdWalk', range(8)), fps=6, stride=round(A.RD_WALK['stride'] * cy_deer / 8, 3)),
        'deerLook': dict(frames=['rdStand0', 'rdLook0', 'rdLook1', 'rdLook1', 'rdLook1', 'rdLook0', 'rdStand0'], fps=3),
        'deerGraze': dict(frames=['rdStand0', 'rdGraze0', 'rdGraze1', 'rdGraze0', 'rdGraze1', 'rdGraze1', 'rdGraze0',
                                  'rdStand0'], fps=3),
        'whaleTail': dict(frames=[n for n, _ in WHALE_SEQ[:6]] + ['wh5a', 'wh6', 'wh6a', 'wh6b', 'wh6c'] +
                          [n for n, _ in WHALE_SEQ[7:]], fps=7),
        'smoke': dict(frames=[f'smoke{i:02d}' for i in range(16)], fps=8),
        'meteor': dict(frames=[f'meteor{i:02d}' for i in range(12)], fps=24),
        'printBear': dict(frames=['printBear'], fps=1),
        'printCub': dict(frames=['printCub'], fps=1),
    }
    return C_


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--jobs', type=int, default=max(1, (os.cpu_count() or 2) - 4))
    ap.add_argument('--only', choices=['fox', 'owl', 'deer', 'whale', 'fx'])
    ap.add_argument('--fresh', action='store_true')
    ap.add_argument('--art', default=os.path.join(STATIC, 'art'))
    ap.add_argument('--dev', default=DEV)
    a = ap.parse_args()
    os.makedirs(a.dev, exist_ok=True)
    t0 = time.time()
    if a.fresh:
        os.environ['SPRITES_FRESH'] = '1'
    jobs = all_jobs(a.only) if a.only != 'fx' else []
    kinds = {n: (k, x) for k, n, _, x in jobs}
    done = {}
    if jobs:
        from multiprocessing import get_context
        with get_context('spawn').Pool(a.jobs) as pool:
            for i, (n, rgba) in enumerate(pool.imap_unordered(make_frame, jobs)):
                done[n] = rgba
                if (i + 1) % 10 == 0:
                    print(f'  {i + 1}/{len(jobs)} frames ({time.time() - t0:.0f}s)', flush=True)
    frames, anchors = {}, {}
    for n, rgba in done.items():
        frames[n], anchors[n] = crop(rgba, anchor_of(*kinds[n]))
    if a.only in (None, 'fx'):
        extra = {}
        extra.update(smoke_frames())
        extra.update(meteor_frames())
        extra.update(prints_frames())
        for n, (rgba, anc) in extra.items():
            frames[n], anchors[n] = crop(rgba, anc)
        # the dragons are drawn at their rects' size (life.py's MORPHS) and not cropped (the page fits them to it)
        from life import MORPHS
        for form, m in MORPHS.items():
            # drawn at the rect's size, kept at half of it (the page stretches it to the rect; it is all soft light)
            n = f'dragon_{form}'
            full = dragon_frame(m['rect'][2], m['rect'][3], form)
            pm = np.concatenate([full[..., :3] * full[..., 3:], full[..., 3:]], -1)
            half = np.stack([np.asarray(Image.fromarray(pm[..., c]).resize((m['rect'][2] // 2, m['rect'][3] // 2),
                                                                           Image.LANCZOS), F32) for c in range(4)], -1)
            al = np.clip(half[..., 3:], 0, 1)
            frames[n] = np.concatenate([np.clip(half[..., :3] / np.maximum(al, 1e-4), 0, 1), al], -1)
            anchors[n] = (0.0, 0.0)
    np.savez_compressed(os.path.join(a.dev, 'frames2.npz'),
                        **{n: (np.clip(f, 0, 1) * 255 + 0.5).astype(np.uint8) for n, f in frames.items()})
    sheet, pos = pack(frames)
    q, data = encode_rgba(sheet, BUDGET)
    out_dir = a.art if a.only is None else a.dev
    path = os.path.join(out_dir, SRC)
    with open(path, 'wb') as fh:
        fh.write(data)
    table = {n: [int(pos[n][0]), int(pos[n][1]), int(frames[n].shape[1]), int(frames[n].shape[0]),
                 round(float(anchors[n][0]), 1), round(float(anchors[n][1]), 1)] for n in sorted(frames)}
    meta = dict(src=SRC, size=[int(sheet.shape[1]), int(sheet.shape[0])], frames=table, cycles=cycles(table),
                ppm={k: v['ppm'] for k, v in VIEWS.items()}, quality=q, bytes=len(data))
    with open(os.path.join(a.dev, 'sprites2-meta.json' if a.only is None else f'sprites2-meta-{a.only}.json'),
              'w') as fh:
        json.dump(meta, fh, indent=1)
    print(f'{path}: {len(data)} bytes at q={q}, sheet {sheet.shape[1]}x{sheet.shape[0]}, {len(frames)} frames '
          f'({time.time() - t0:.0f}s)')


if __name__ == '__main__':
    main()
