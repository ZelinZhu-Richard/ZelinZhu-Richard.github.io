"""The actors of the aurora painting's life, as small jointed figures: a mother polar bear, her cub and a ringed
seal. Each is a list of parts (ellipsoids and round cones, as in bear.py) built from a pose, so an animation is a
sequence of poses. Units are metres; x runs forward (to the nose), y up from the ice (from the water for the seal),
z to the figure's near side (towards the camera).

The mother is bear.py's bear, a female (the male model scaled to 1.7 m nose to tail), with its joints made to move:
legs by two-bone inverse kinematics from shoulder or hip to wrist or heel, the paw or foot turning about the wrist or
the toes, shoulder blades that ride up as a foreleg pushes, a neck and a head that pitch, turn and tilt.

The cub is a new build, rounder and fluffier: a big head on a short neck, a short muzzle, round ears set high, a round
body and short thick legs. The seal is a ringed seal's head and neck above the water, with big dark eyes.

`mother(pose)`, `cub(pose)` and `seal(pose)` return a Figure: its parts, its dark features (eyes, nose, claws), its fur
relief and a bounding box. The gaits and actions (`walk_pose`, `trot_pose`, ...) turn a phase into a pose.
"""
import numpy as np

from bear import _cone, _smin

F32 = np.float32
TAU = 2 * np.pi

MOTHER_LEN = 1.70               # nose to tail, metres
K_M = MOTHER_LEN / 2.575        # bear.py's model measures 2.575 m from its tail to its nose


# ---------------------------------------------------------------- small maths
def rz(a):
    c, s = np.cos(a), np.sin(a)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]], F32)


def ry(a):
    c, s = np.cos(a), np.sin(a)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]], F32)


def rx(a):
    c, s = np.cos(a), np.sin(a)
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]], F32)


def rot2(v, a):
    c, s = np.cos(a), np.sin(a)
    return np.array([c * v[0] - s * v[1], s * v[0] + c * v[1]], F32)


def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def ease(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def keys(t, ks):
    """Eased interpolation through (time, value) keys."""
    ts = [k[0] for k in ks]
    if t <= ts[0]:
        return ks[0][1]
    for (t0, v0), (t1, v1) in zip(ks[:-1], ks[1:]):
        if t <= t1:
            u = ease((t - t0) / max(t1 - t0, 1e-6))
            return v0 + (v1 - v0) * u
    return ks[-1][1]


def ik2(P, T, l1, l2, bend):
    """Two-bone IK in the x-y plane: the middle joint from the root P to the target T. bend +1 puts it forward (a
    knee), -1 behind (an elbow). Returns (middle joint, reached target)."""
    P = np.asarray(P, F32)
    T = np.asarray(T, F32)
    d = T - P
    L = float(np.hypot(*d))
    Lc = float(np.clip(L, abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3))
    u = d / max(L, 1e-6)
    T2 = P + u * Lc
    a = np.arccos(np.clip((l1 * l1 + Lc * Lc - l2 * l2) / (2 * l1 * Lc), -1, 1))
    M = P + rot2(u, bend * a) * l1
    return M, T2


# ---------------------------------------------------------------- parts and figures
def E(name, c, r, k, fur, M=None, grp='body'):
    """An ellipsoid: centre c, radii r, orientation M (columns are its axes), blend k into the union."""
    return dict(name=name, kind='ell', c=np.asarray(c, F32), r=np.asarray(r, F32),
                M=np.eye(3, dtype=F32) if M is None else np.asarray(M, F32), k=k, fur=np.asarray(fur, F32), grp=grp)


def C(name, a, b, r1, r2, k, fur, grp='body'):
    """A round cone from a (radius r1) to b (radius r2)."""
    return dict(name=name, kind='cone', a=np.asarray(a, F32), b=np.asarray(b, F32), r1=float(r1), r2=float(r2), k=k,
                fur=np.asarray(fur, F32), grp=grp)


def xform(parts, R, t, s=1.0):
    """Apply p -> s * R p + t to every part (and its fur direction)."""
    R = np.asarray(R, F32)
    t = np.asarray(t, F32)
    out = []
    for p in parts:
        q = dict(p)
        if p['kind'] == 'ell':
            q['c'] = s * (R @ p['c']) + t
            q['r'] = p['r'] * s
            q['M'] = R @ p['M']
        else:
            q['a'] = s * (R @ p['a']) + t
            q['b'] = s * (R @ p['b']) + t
            q['r1'] = p['r1'] * s
            q['r2'] = p['r2'] * s
        q['k'] = p['k'] * s
        q['fur'] = R @ p['fur']
        out.append(q)
    return out


def _ell_d(p, c, r, M):
    q = (p - c) @ M
    k0 = np.linalg.norm(q / r, axis=1)
    k1 = np.linalg.norm(q / (r * r), axis=1)
    return k0 * (k0 - 1.0) / np.maximum(k1, 1e-6)


class Figure:
    """A smooth union of parts with a little fur relief, its dark features and its bounding box."""

    def __init__(self, parts, feats, lo, hi, fur_amp=0.0035, fur_scale=1.0, seed=11, water=False, fringe=None):
        self.parts = parts
        self.feats = feats     # dict: eyes [(p, r)], nose [(p, r)], claws [(p, r)], spots..., mouth [(a, b, r)]
        self.lo = np.asarray(lo, F32)
        self.hi = np.asarray(hi, F32)
        self.water = water     # cut at the water's surface (y = 0)
        self.fringe = fringe
        self.fur_amp = fur_amp
        rng = np.random.default_rng(seed)
        wk = rng.normal(0, 1, (7, 3)).astype(F32)
        wk /= np.linalg.norm(wk, axis=1, keepdims=True)
        self.wk = wk * rng.uniform(14, 30, (7, 1)).astype(F32) / fur_scale
        self.wph = rng.uniform(0, TAU, 7).astype(F32)
        self.names = [p['name'] for p in parts]
        self.grp = np.array([p['grp'] for p in parts])

    def prim(self, p, part):
        if part['kind'] == 'ell':
            return _ell_d(p, part['c'], part['r'], part['M'])
        return _cone(p, part['a'], part['b'], part['r1'], part['r2'])

    def sdf(self, p, want_part=False):
        d = None
        best = bestd = None
        for i, part in enumerate(self.parts):
            di = self.prim(p, part)
            d = di if d is None else _smin(d, di, part['k'])
            if want_part:
                if best is None:
                    best = np.zeros(len(p), np.int32)
                    bestd = di
                else:
                    m = di < bestd
                    best[m] = i
                    bestd = np.where(m, di, bestd)
        if self.fur_amp:
            ph = p @ self.wk.T + self.wph
            d = d - self.fur_amp * np.sin(ph).sum(1) / 2.6
        if self.fringe is not None:
            y0, y1, xc, xw, amp = self.fringe
            y = p[:, 1]
            x = p[:, 0]
            fr = np.clip((y1 - y) / 0.07, 0, 1) * np.clip((y - y0) / 0.06, 0, 1) * np.clip((xw - np.abs(x - xc)) / 0.09, 0, 1)
            d = d - fr * (amp + 0.6 * amp * np.sin(x * 60.0 + 1.3))
        if self.water:
            d = np.maximum(d, -p[:, 1])
        if want_part:
            return d, best
        return d

    def normal(self, p, h=0.0018):
        e = np.array([[1, -1, -1], [-1, -1, 1], [-1, 1, -1], [1, 1, 1]], F32)
        n = np.zeros_like(p)
        for k in e:
            n += k[None, :] * self.sdf(p + h * k[None, :])[:, None]
        return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)

    def surface(self, start, direction, steps=90):
        """March from a point outside along a direction to the surface (for the eyes and the nose); the water's cut
        is ignored, so a feature under the surface is still placed."""
        p = np.asarray(start, F32)[None, :].copy()
        dvec = np.asarray(direction, F32)
        dvec = dvec / np.linalg.norm(dvec)
        water, self.water = self.water, False
        travel = 0.0
        for _ in range(steps):
            dist = float(self.sdf(p)[0])
            if abs(dist) < 2e-4 or travel > 2.0:
                break
            p = p + dvec[None, :] * dist * 0.8
            travel += abs(dist) * 0.8
        self.water = water
        return p[0]


# ---------------------------------------------------------------- the mother (bear.py's bear, made to move)
FWD = (1.0, 0.0, 0.0)
DRAPE = (1.0, 0.28, 0.0)
DOWN = (0.0, -1.0, 0.0)
UP = (0.0, 1.0, 0.0)

# leg lengths and rest joints, in bear.py's (male) coordinates
FORE_L1, FORE_L2 = 0.278, 0.371
HIND_L1, HIND_L2 = 0.332, 0.375
SHOULDER = np.array([0.42, 0.70], F32)
HIP = np.array([-0.61, 0.765], F32)
WRIST_N = np.array([0.44, 0.125], F32)    # a planted foreleg's wrist, mid-stance
HOCK_N = np.array([-0.57, 0.115], F32)    # a planted hind leg's heel, mid-stance
PAW_TOE = np.array([0.18, -0.08], F32)    # the paw's toe from the wrist, flat
FOOT_TOE = np.array([0.24, -0.07], F32)   # the hind foot's toe from the heel, flat
LEG_Z = {'fN': 0.17, 'fF': -0.17, 'hN': 0.19, 'hF': -0.19}


def _body_off(x, df, dh):
    t = np.clip((x + 0.60) / 1.05, 0, 1)
    return dh + (df - dh) * t


def _paw_parts(tag, W, delta, z, hind, claws):
    """A paw (fore) or a foot (hind) hanging from the wrist or heel W, turned by delta about it (0 = flat)."""
    if hind:
        heel_l, toe_l, sole_l, r0, r1 = (-0.01, -0.03), (0.24, -0.07), (0.11, -0.083), 0.080, 0.062
        sole_r = (0.17, 0.034, 0.115)
    else:
        heel_l, toe_l, sole_l, r0, r1 = (0.01, -0.03), (0.18, -0.08), (0.10, -0.093), 0.088, 0.060
        sole_r = (0.15, 0.036, 0.120)
    heel = W + rot2(heel_l, delta)
    toe = W + rot2(toe_l, delta)
    sole = W + rot2(sole_l, delta)
    out = [C(f'{tag}top', (*heel, z), (*toe, z), r0, r1, 0.05, FWD, 'paw'),
           E(f'{tag}sole', (*sole, z), sole_r, 0.05, FWD, rz(delta), 'paw')]
    for i, dz in enumerate((-0.055, 0.0, 0.055)):
        back = 0.012 if i != 1 else 0.0
        tp = toe + rot2((0.050 - back, -0.012), delta)
        out.append(E(f'{tag}toe{i}', (*tp, z + dz), (0.040, 0.033, 0.026), 0.012, FWD, rz(delta), 'paw'))
        cl = toe + rot2((0.088 - back, -0.030), delta)
        claws.append((np.array([*cl, z + dz], F32), 0.0095))
    return out


def mother(pose=None):
    """The mother's parts for a pose (see walk_pose). Built in bear.py's coordinates, then scaled to 1.7 m."""
    p = dict(pose or {})
    df, dh = p.get('df', 0.0), p.get('dh', 0.0)
    br = 1.0 + p.get('breath', 0.0)
    off = lambda x: _body_off(x, df, dh)
    P = [
        E('rump', (-0.57, 0.90 + off(-0.57), 0), (0.40, 0.335, 0.335), 0.16, DRAPE, rz(0.16)),
        E('belly', (-0.10, 0.82 + off(-0.10), 0), (0.64, 0.30 * br, 0.34 * br), 0.16, DRAPE, rz(0.03)),
        E('chest', (0.40, 0.80 + off(0.40), 0), (0.33, 0.32 * br, 0.295 * br), 0.14, DRAPE, rz(-0.20)),
        E('withers', (0.20, 0.95 + off(0.20), 0), (0.40, 0.18, 0.25), 0.12, FWD, rz(-0.10)),
        E('tail', (-0.95, 0.93 + off(-0.95), 0), (0.07, 0.055, 0.055), 0.05, FWD, rz(0.4 + p.get('tail', 0.0))),
    ]
    # the shoulder blades ride up and back as their foreleg pushes
    for side, z in (('N', 0.12), ('F', -0.12)):
        lift = p.get('scap' + side, 0.0)
        P.append(E('scap' + side, (0.30 - 0.6 * lift, 0.89 + off(0.3) + lift, z), (0.17, 0.12, 0.11), 0.10, DRAPE,
                   rz(-0.45)))
    # the neck, and the head on it
    a = p.get('neck', 0.235)
    n0 = np.array([0.52, 0.93 + off(0.52)], F32)
    nend = n0 + 0.56 * np.array([np.cos(a), np.sin(a)], F32)
    P.append(C('neck', (*n0, 0), (*nend, 0), 0.245, 0.150, 0.13, (0.95, 0.25, 0.0)))
    Rh = ry(p.get('yaw', 0.0)) @ rz(p.get('pitch', 0.0) + (a - 0.235) * 0.5) @ rx(p.get('roll', 0.0))
    hc = np.array([*nend, 0.0], F32)
    H = lambda v: hc + Rh @ np.asarray(v, F32)
    ear = p.get('ear', 0.0)
    head = [
        E('skull', H((0.08, 0.045, 0)), (0.165, 0.128, 0.118), 0.07, FWD, Rh @ rz(0.10)),
        E('brow', H((0.19, 0.088, 0)), (0.070, 0.040, 0.088), 0.04, FWD, Rh @ rz(-0.05)),
        E('cheek', H((0.11, -0.02, 0)), (0.110, 0.080, 0.112), 0.05, FWD, Rh @ rz(0.15)),
        C('muzzle', H((0.18, 0.035, 0)), H((0.43, -0.008, 0)), 0.086, 0.064, 0.05, Rh @ np.asarray(FWD, F32)),
        E('nosepad', H((0.455, -0.008, 0)), (0.040, 0.046, 0.054), 0.03, FWD, Rh),
        C('jaw', H((0.12, -0.048, 0)), H((0.38, -0.065 - p.get('jaw', 0.0), 0)), 0.066, 0.042, 0.04,
          Rh @ np.asarray(FWD, F32)),
        E('chin', H((0.345, -0.068 - p.get('jaw', 0.0), 0)), (0.052, 0.034, 0.050), 0.03, FWD, Rh),
        E('earN', H((0.012, 0.160, 0.090)), (0.040, 0.046, 0.024), 0.022, UP, Rh @ rx(-0.2) @ rz(0.25 + ear)),
        E('earF', H((0.012, 0.160, -0.090)), (0.040, 0.046, 0.024), 0.022, UP, Rh @ rx(0.2) @ rz(0.25)),
    ]
    for q in head:
        q['grp'] = 'head'
    P += head

    claws = []
    legs = p.get('legs') or rest_legs()
    for tag in ('fN', 'fF', 'hN', 'hF'):
        W, delta = legs[tag]
        W = np.asarray(W, F32)
        z = LEG_Z[tag]
        if tag[0] == 'f':
            glide = 0.22 * (W[0] - WRIST_N[0])
            S = np.array([SHOULDER[0] + glide, SHOULDER[1] + off(SHOULDER[0]) - 0.03 * abs(W[0] - WRIST_N[0]) / 0.35], F32)
            Eb, W2 = ik2(S, W, FORE_L1, FORE_L2, -1)
            d = W2 - Eb
            ang = np.arctan2(d[1], d[0])
            P += [C(tag + 'arm', (*(S + np.array([0.02, 0.0], F32)), z - 0.02 * np.sign(z)), (*Eb, z), 0.175, 0.135, 0.08, DOWN),
                  E(tag + 'elbow', (*Eb, z - 0.01 * np.sign(z)), (0.10, 0.10, 0.11), 0.06, DOWN),
                  C(tag + 'fore', (*Eb, z), (*W2, z), 0.128, 0.088, 0.05, DOWN),
                  E(tag + 'back', (*(Eb + 0.35 * d + rot2((-0.045, 0.0), 0.0)), z), (0.075, 0.11, 0.09), 0.05, DOWN,
                    rz(ang + np.pi / 2)),
                  E(tag + 'wrist', (*W2, z), (0.090, 0.075, 0.095), 0.035, DOWN)]
            P += _paw_parts(tag + 'paw', W2, delta, z, False, claws)
        else:
            glide = 0.12 * (W[0] - HOCK_N[0])
            Hp = np.array([HIP[0] + glide, HIP[1] + off(HIP[0])], F32)
            Kn, W2 = ik2(Hp, W, HIND_L1, HIND_L2, +1)
            th = np.arctan2(*(Kn - Hp)[::-1])
            P += [E(tag + 'ham', (Hp[0] + 0.01, Hp[1] - 0.07, z - 0.04 * np.sign(z)), (0.25, 0.30, 0.20), 0.10, DOWN,
                    rz(0.25 + 0.5 * (th + 1.2))),
                  C(tag + 'thigh', (Hp[0] - 0.01, Hp[1] + 0.01, z - 0.02 * np.sign(z)), (*Kn, z), 0.20, 0.145, 0.08, DOWN),
                  E(tag + 'knee', (*Kn, z), (0.10, 0.09, 0.10), 0.05, DOWN),
                  C(tag + 'shank', (*Kn, z), (*W2, z), 0.130, 0.085, 0.05, DOWN),
                  E(tag + 'hock', (*W2, z), (0.075, 0.075, 0.085), 0.035, DOWN)]
            P += _paw_parts(tag + 'foot', W2, delta, z, True, claws)
    for q in P:
        if q['name'][:2] in ('fN', 'fF', 'hN', 'hF') and q['grp'] == 'body':
            q['grp'] = 'leg'

    # scale the male model to the mother
    parts = xform(P, np.eye(3, dtype=F32), np.zeros(3, F32), K_M)
    Rhs = Rh
    eye_l = np.array([0.185, 0.072, 0.0], F32)
    feats = dict(
        eye_head=[(hc, Rhs, eye_l, 0.019, +1), (hc, Rhs, eye_l, 0.019, -1)],
        nose_head=[(hc, Rhs, np.array([0.50, -0.006, 0.0], F32), 0.050)],
        claws=[(c * K_M, r * K_M) for c, r in claws],
        jaw=(H((0.12, -0.048, 0)) * K_M, H((0.38, -0.065, 0)) * K_M),
        scale=K_M,
    )
    lo = np.array([-1.2, -0.05, -0.5], F32) * K_M
    hi = np.array([2.0, 1.95, 0.5], F32) * K_M
    fig = Figure(parts, feats, lo, hi, fur_amp=0.0035 * K_M, fur_scale=K_M,
                 fringe=(0.36 * K_M, 0.66 * K_M + (df + dh) * 0.5 * K_M, -0.10 * K_M, 0.45 * K_M, 0.010 * K_M))
    _place_features(fig)
    return fig


def _place_features(fig):
    """Put the eyes and the nose on the figure's surface: march in from outside along the head's own axes (sideways
    for an eye, backwards for a nose, unless an entry gives its own direction)."""
    s = fig.feats.get('scale', 1.0)
    eyes = []
    for ent in fig.feats.get('eye_head', []):
        hc, Rh, el, r, side = ent[:5]
        dl = np.asarray(ent[5], F32) if len(ent) > 5 else np.array([0, 0, -side], F32)
        dl = dl / np.linalg.norm(dl)
        start = (hc + Rh @ (el - 0.30 * dl)) * s
        eyes.append((fig.surface(start, Rh @ dl), r * s))
    noses = []
    for hc, Rh, nl, r in fig.feats.get('nose_head', []):
        start = (hc + Rh @ (nl + np.array([0.25, 0, 0], F32))) * s
        noses.append((fig.surface(start, Rh @ np.array([-1, 0, 0], F32)), r * s))
    fig.feats['eyes'] = eyes
    fig.feats['nose'] = noses


def rest_legs():
    return {'fN': (WRIST_N + np.array([0.04, 0], F32), 0.0), 'fF': (WRIST_N + np.array([-0.05, 0], F32), 0.0),
            'hN': (HOCK_N + np.array([-0.03, 0], F32), 0.0), 'hF': (HOCK_N + np.array([0.05, 0], F32), 0.0)}


# ---------------------------------------------------------------- the mother's gait: a four-beat walk
WALK = dict(stride=0.95, duty=0.70, offsets={'hN': 0.0, 'fN': 0.25, 'hF': 0.50, 'fF': 0.75})


def _fore_leg(phi, Ls, duty, lift=0.10):
    """Wrist position and paw angle of a foreleg at phase phi of its own cycle (0 = touchdown)."""
    xn = WRIST_N[0]
    if phi < duty:
        u = phi / duty
        delta = -0.95 * smooth(0.70, 1.0, u)
        toe = np.array([xn + Ls / 2 - Ls * u + PAW_TOE[0], WRIST_N[1] + PAW_TOE[1]], F32)
        W = toe - rot2(PAW_TOE, delta)
        return W, float(delta)
    v = (phi - duty) / (1 - duty)
    toe_off = np.array([xn - Ls / 2 + PAW_TOE[0], WRIST_N[1] + PAW_TOE[1]], F32)
    W0 = toe_off - rot2(PAW_TOE, -0.95)
    W1 = np.array([xn + Ls / 2, WRIST_N[1]], F32)
    e = ease(v)
    W = W0 + (W1 - W0) * e
    W[1] = W0[1] + (W1[1] - W0[1]) * v + lift * np.sin(np.pi * v) ** 0.9
    delta = keys(v, [(0.0, -0.95), (0.30, -1.75), (0.70, -0.75), (0.92, -0.05), (1.0, 0.0)])
    return W, float(delta)


def _hind_leg(phi, Ls, duty, lift=0.11):
    xn = HOCK_N[0]
    if phi < duty:
        u = phi / duty
        delta = -1.0 * smooth(0.62, 1.0, u)
        toe = np.array([xn + Ls / 2 - Ls * u + FOOT_TOE[0], HOCK_N[1] + FOOT_TOE[1]], F32)
        W = toe - rot2(FOOT_TOE, delta)
        return W, float(delta)
    v = (phi - duty) / (1 - duty)
    toe_off = np.array([xn - Ls / 2 + FOOT_TOE[0], HOCK_N[1] + FOOT_TOE[1]], F32)
    W0 = toe_off - rot2(FOOT_TOE, -1.0)
    W1 = np.array([xn + Ls / 2, HOCK_N[1]], F32)
    e = ease(v)
    W = W0 + (W1 - W0) * e
    W[1] = W0[1] + (W1[1] - W0[1]) * v + lift * np.sin(np.pi * v) ** 0.9
    delta = keys(v, [(0.0, -1.0), (0.40, -1.25), (0.80, -0.30), (1.0, 0.0)])
    return W, float(delta)


def walk_pose(phi, stride=None):
    """The mother's walk at phase phi (0..1): lateral sequence (near hind, near fore, far hind, far fore), each foot on
    the ice 70% of the cycle. The body rides up over each planted leg (twice a cycle at each end), the shoulder blade
    of a pushing foreleg rises, the head nods a beat after the shoulders and swings a little."""
    W_ = WALK
    S = W_['stride'] if stride is None else stride
    duty = W_['duty']
    Ls = duty * S
    legs = {}
    for tag, o in W_['offsets'].items():
        ph = (phi - o) % 1.0
        legs[tag] = (_fore_leg if tag[0] == 'f' else _hind_leg)(ph, Ls, duty)
    # body heights: up over a planted leg in mid-stance
    df = 0.016 * np.cos(2 * TAU * (phi - (0.25 + duty / 2)))
    dh = 0.016 * np.cos(2 * TAU * (phi - (0.00 + duty / 2)))
    scapN = 0.035 * smooth(0.25, 0.95, ((phi - 0.25) % 1.0) / duty) * (((phi - 0.25) % 1.0) < duty)
    scapF = 0.035 * smooth(0.25, 0.95, ((phi - 0.75) % 1.0) / duty) * (((phi - 0.75) % 1.0) < duty)
    neck = 0.12 + 0.030 * np.cos(2 * TAU * (phi - (0.25 + duty / 2) - 0.09))
    return dict(legs=legs, df=df, dh=dh, scapN=scapN, scapF=scapF, neck=neck,
                pitch=-0.06 - 0.5 * (neck - 0.12), yaw=0.07 * np.sin(TAU * (phi - 0.1)), tail=0.1 * np.sin(TAU * phi))


def stand_pose(breath=0.0, **kw):
    p = dict(legs=rest_legs(), df=0.0, dh=0.0, neck=0.20, pitch=-0.03, breath=breath)
    p.update(kw)
    return p


# ---------------------------------------------------------------- the cub
CUB_LEN = MOTHER_LEN / 3.0
K_C = CUB_LEN / 0.64                 # the cub is built 0.64 m long, then scaled
C_SHOULDER = np.array([0.125, 0.215], F32)
C_HIP = np.array([-0.135, 0.225], F32)
C_FL1, C_FL2 = 0.090, 0.100
C_HL1, C_HL2 = 0.105, 0.100
C_WRIST_N = np.array([0.135, 0.040], F32)
C_HOCK_N = np.array([-0.125, 0.036], F32)
C_LEG_Z = {'fN': 0.075, 'fF': -0.075, 'hN': 0.080, 'hF': -0.080}


def cub(pose=None, seed=17):
    """A cub of the year: round, fluffy, a big head on a short neck. pose: legs, body pitch about the hips (`pitch`),
    a lift and shift of the body (`dy`, `dx`), a curl of the spine (`curl`: chest and rump both bent down about the
    belly, for a cub rolled into a ball), a whole-body roll (`roll_all`, `roll_c`) for the tumble, the neck and head
    angles, the ears."""
    p = dict(pose or {})
    br = 1.0 + p.get('breath', 0.0)
    # the body, in its own frame (hips at C_HIP), pitched about the hips and lifted
    th = p.get('pitch', 0.0)
    Rb = rz(th)
    piv = np.array([C_HIP[0], C_HIP[1], 0.0], F32)
    tb = np.array([p.get('dx', 0.0), p.get('dy', 0.0), 0.0], F32)
    B = lambda v: Rb @ (np.asarray(v, F32) - piv) + piv + tb
    # the curl: the front half turned down about the belly's middle, the rear half too (a little less)
    cu = p.get('curl', 0.0)
    Cf, Cr = rz(-cu), rz(0.8 * cu)
    mid = np.array([0.0, 0.255, 0.0], F32)
    Bf = lambda v: B(Cf @ (np.asarray(v, F32) - mid) + mid)
    Br = lambda v: B(Cr @ (np.asarray(v, F32) - mid) + mid)
    Rf, Rr_ = Rb @ Cf, Rb @ Cr
    body = [
        E('rump', Br((-0.120, 0.265, 0)), (0.135, 0.130 * br, 0.130 * br), 0.07, DRAPE, Rr_ @ rz(0.2)),
        E('belly', B((0.000, 0.255, 0)), (0.215, 0.135 * br, 0.135 * br), 0.07, DRAPE, Rb),
        E('chest', Bf((0.125, 0.262, 0)), (0.125, 0.128 * br, 0.118 * br), 0.06, DRAPE, Rf @ rz(-0.2)),
        E('tail', Br((-0.245, 0.285, 0)), (0.030, 0.026, 0.026), 0.03, FWD, Rr_ @ rz(0.5)),
    ]
    # neck and head
    a = p.get('neck', 0.55)
    n0 = Bf((0.175, 0.300, 0))
    nend = n0 + Rf @ (0.085 * np.array([np.cos(a), np.sin(a), 0], F32))
    body.append(C('neck', n0, nend, 0.098, 0.088, 0.05, (0.95, 0.25, 0)))
    Rh = Rf @ ry(p.get('yaw', 0.0)) @ rz(p.get('hpitch', 0.0)) @ rx(p.get('hroll', 0.0))
    H = lambda v: nend + Rh @ np.asarray(v, F32)
    ear = p.get('ear', 0.0)
    head = [
        E('skull', H((0.045, 0.040, 0)), (0.098, 0.090, 0.090), 0.045, FWD, Rh @ rz(0.08)),
        E('cheek', H((0.055, 0.000, 0)), (0.075, 0.062, 0.088), 0.035, FWD, Rh @ rz(0.1)),
        C('muzzle', H((0.085, 0.012, 0)), H((0.150, -0.004, 0)), 0.046, 0.034, 0.025, Rh @ np.asarray(FWD, F32)),
        E('nosepad', H((0.158, -0.003, 0)), (0.020, 0.022, 0.026), 0.012, FWD, Rh),
        E('chin', H((0.118, -0.034, 0)), (0.030, 0.020, 0.030), 0.016, FWD, Rh),
        E('earN', H((0.010, 0.122, 0.055)), (0.026, 0.030, 0.015), 0.012, UP, Rh @ rx(-0.25) @ rz(0.2 + ear)),
        E('earF', H((0.010, 0.122, -0.055)), (0.026, 0.030, 0.015), 0.012, UP, Rh @ rx(0.25) @ rz(0.2 + 0.5 * ear)),
    ]
    for q in head:
        q['grp'] = 'head'
    P = body + head
    legs = p.get('legs') or cub_rest_legs()
    for tag in ('fN', 'fF', 'hN', 'hF'):
        W, delta = legs[tag]
        W = np.asarray(W, F32)
        z = C_LEG_Z[tag]
        if tag[0] == 'f':
            S = Bf((*C_SHOULDER, 0))[:2]
            Eb, W2 = ik2(S, W, C_FL1, C_FL2, -1)
            P += [C(tag + 'arm', (*S, z * 0.8), (*Eb, z), 0.062, 0.050, 0.04, DOWN),
                  C(tag + 'fore', (*Eb, z), (*W2, z), 0.050, 0.040, 0.03, DOWN),
                  E(tag + 'paw', (*(W2 + rot2((0.022, -0.012), delta)), z), (0.044, 0.026, 0.036), 0.025, FWD,
                    rz(delta), 'paw')]
        else:
            Hp = Br((*C_HIP, 0))[:2]
            Kn, W2 = ik2(Hp, W, C_HL1, C_HL2, +1)
            P += [E(tag + 'ham', (Hp[0] + 0.005, Hp[1] - 0.035, z * 0.6), (0.085, 0.095, 0.070), 0.05, DOWN,
                    Rr_ @ rz(0.3)),
                  C(tag + 'thigh', (*Hp, z * 0.7), (*Kn, z), 0.070, 0.050, 0.04, DOWN),
                  C(tag + 'shank', (*Kn, z), (*W2, z), 0.048, 0.036, 0.03, DOWN),
                  E(tag + 'foot', (*(W2 + rot2((0.040, -0.012), delta)), z), (0.058, 0.024, 0.036), 0.025, FWD,
                    rz(delta), 'paw')]
    for q in P:
        if q['name'][:2] in ('fN', 'fF', 'hN', 'hF') and q['grp'] == 'body':
            q['grp'] = 'leg'
    # a whole-body roll (the tumble): about the side axis, through roll_c; then a shift of the whole cub, and, for a
    # rolling ball of cub, a lift that keeps its lowest point on the ice
    ra = p.get('roll_all', 0.0)
    rc = np.asarray(p.get('roll_c', (0, 0.22, 0)), F32)
    Rr = rz(ra) if ra else np.eye(3, dtype=F32)
    if ra:
        P = xform(P, Rr, rc - Rr @ rc)
    shift = np.array([*p.get('shift', (0.0, 0.0)), 0.0], F32)
    if p.get('ground'):
        shift[1] -= lowest(P)
    if shift.any():
        P = xform(P, np.eye(3, dtype=F32), shift)
    P = xform(P, np.eye(3, dtype=F32), np.zeros(3, F32), K_C)
    eye_l = np.array([0.072, 0.050, 0.0], F32)
    tr = lambda v: (Rr @ (np.asarray(v, F32) - rc) + rc) + shift
    feats = dict(
        eye_head=[(tr(nend), Rr @ Rh, eye_l, 0.0140, +1), (tr(nend), Rr @ Rh, eye_l, 0.0140, -1)],
        nose_head=[(tr(nend), Rr @ Rh, np.array([0.150, -0.002, 0.0], F32), 0.022)],
        claws=[], scale=K_C)
    lo = np.array([-0.55, -0.05, -0.30], F32) * K_C
    hi = np.array([0.95, 0.75, 0.30], F32) * K_C
    if ra:
        lo = np.array([-0.55, -0.10, -0.30], F32) * K_C
        hi = np.array([1.40, 0.75, 0.30], F32) * K_C
    fig = Figure(P, feats, lo, hi, fur_amp=0.0045 * K_C, fur_scale=0.6 * K_C, seed=seed)
    _place_features(fig)
    return fig


def lowest(parts):
    """The lowest point of a set of parts (for setting a rolling figure on the ice)."""
    lo = np.inf
    for q in parts:
        if q['kind'] == 'ell':
            lo = min(lo, float(q['c'][1] - np.sqrt(((q['M'][1, :] * q['r']) ** 2).sum())))
        else:
            lo = min(lo, float(q['a'][1] - q['r1']), float(q['b'][1] - q['r2']))
    return lo


def cub_rest_legs(spread=0.0):
    return {'fN': (C_WRIST_N + np.array([0.012 + spread, 0], F32), 0.0),
            'fF': (C_WRIST_N + np.array([-0.012, 0], F32), 0.0),
            'hN': (C_HOCK_N + np.array([-0.010, 0], F32), 0.0),
            'hF': (C_HOCK_N + np.array([0.014 - spread, 0], F32), 0.0)}


TROT = dict(stride=0.42, duty=0.50, offsets={'fN': 0.0, 'hF': 0.0, 'fF': 0.5, 'hN': 0.5})


def _cub_leg(phi, Ls, duty, n, toe, lift):
    if phi < duty:
        u = phi / duty
        delta = -0.6 * smooth(0.7, 1.0, u)
        t = np.array([n[0] + Ls / 2 - Ls * u + toe[0], n[1] + toe[1]], F32)
        return t - rot2(toe, delta), float(delta)
    v = (phi - duty) / (1 - duty)
    t0 = np.array([n[0] - Ls / 2 + toe[0], n[1] + toe[1]], F32)
    W0 = t0 - rot2(toe, -0.6)
    W1 = np.array([n[0] + Ls / 2, n[1]], F32)
    W = W0 + (W1 - W0) * ease(v)
    W[1] = W0[1] + (W1[1] - W0[1]) * v + lift * np.sin(np.pi * v)
    delta = keys(v, [(0.0, -0.6), (0.4, -1.2), (0.85, -0.1), (1.0, 0.0)])
    return W, float(delta)


def trot_pose(phi):
    """The cub's trot: diagonal pairs together, a bouncy body (up twice a cycle), the head bobbing a beat behind and
    the ears flopping after it."""
    S, duty = TROT['stride'], TROT['duty']
    Ls = duty * S
    legs = {}
    for tag, o in TROT['offsets'].items():
        ph = (phi - o) % 1.0
        if tag[0] == 'f':
            legs[tag] = _cub_leg(ph, Ls, duty, C_WRIST_N, np.array([0.04, -0.03], F32), 0.055)
        else:
            legs[tag] = _cub_leg(ph, Ls, duty, C_HOCK_N, np.array([0.06, -0.03], F32), 0.050)
    bounce = 0.012 * np.cos(2 * TAU * (phi - 0.25))
    nod = np.cos(2 * TAU * (phi - 0.25 - 0.10))
    return dict(legs=legs, dy=bounce, pitch=0.03 * np.sin(2 * TAU * phi), neck=0.55 + 0.06 * nod,
                hpitch=-0.04 - 0.06 * nod, ear=0.25 * np.cos(2 * TAU * (phi - 0.45)))


# ---------------------------------------------------------------- the seal
SEAL_K = 1.0


def seal(pose=None):
    """A ringed seal's head and neck above the water (y = 0 is the surface; everything below is cut away): a round,
    cat-like head with big dark eyes set forward, a short blunt snout with whisker pads, on a thick neck that widens
    into the water. pose: `rise` (metres of neck above the water), `yaw` (turning to look), `pitch` (nose up),
    `lean` (the neck tipping back)."""
    p = dict(pose or {})
    rise = p.get('rise', 0.10)
    Rn = rz(p.get('lean', 0.0))
    top = np.array([0.0, rise, 0.0], F32)
    base = top + Rn @ np.array([-0.02, -0.40, 0.0], F32)
    P = [C('neck', base, top, 0.175, 0.105, 0.06, UP)]
    Rh = Rn @ ry(p.get('yaw', 0.0)) @ rz(p.get('pitch', 0.0))
    H = lambda v: top + Rh @ np.asarray(v, F32)
    head = [
        E('skull', H((0.015, 0.075, 0)), (0.100, 0.088, 0.096), 0.05, FWD, Rh),
        E('brow', H((0.060, 0.092, 0)), (0.050, 0.040, 0.080), 0.03, FWD, Rh),
        C('snout', H((0.060, 0.050, 0)), H((0.128, 0.036, 0)), 0.056, 0.046, 0.03, Rh @ np.asarray(FWD, F32)),
        E('whiskerpadN', H((0.116, 0.030, 0.032)), (0.036, 0.031, 0.031), 0.016, FWD, Rh),
        E('whiskerpadF', H((0.116, 0.030, -0.032)), (0.036, 0.031, 0.031), 0.016, FWD, Rh),
        E('cheeks', H((0.040, 0.040, 0)), (0.085, 0.070, 0.112), 0.04, FWD, Rh),
        E('chin', H((0.085, 0.002, 0)), (0.040, 0.024, 0.040), 0.02, FWD, Rh),
    ]
    for q in head:
        q['grp'] = 'head'
    P += head
    eye_l = np.array([0.080, 0.098, 0.0], F32)
    feats = dict(eye_head=[(top, Rh, eye_l + np.array([0, 0, 0.040], F32), 0.021, +1, (-0.75, 0.0, -0.66)),
                           (top, Rh, eye_l - np.array([0, 0, 0.040], F32), 0.021, -1, (-0.75, 0.0, 0.66))],
                 nose_head=[(top, Rh, np.array([0.170, 0.044, 0.014], F32), 0.0075),
                            (top, Rh, np.array([0.170, 0.044, -0.014], F32), 0.0075)],
                 claws=[], scale=1.0,
                 whisk=[(H((0.132, 0.026, 0.052)), 0.004), (H((0.132, 0.026, -0.052)), 0.004)],
                 snout=[(H((0.150, 0.030, 0.0)), 0.004)])
    fig = Figure(P, feats, (-0.30, -0.02, -0.30), (0.30, 0.42, 0.30), fur_amp=0.0006, water=True)
    _place_features(fig)
    if p.get('blink'):
        fig.feats['lids'], fig.feats['eyes'] = fig.feats['eyes'], []
    return fig
