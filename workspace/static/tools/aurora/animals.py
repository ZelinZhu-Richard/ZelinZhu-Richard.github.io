"""The second cast of the aurora painting's life: an arctic fox, a snowy owl, reindeer and a whale's tail.

Each is a jointed figure of ellipsoids and round cones joined with a smooth minimum, built from a pose, as the bears
in rig.py (and drawn by the same tracer and stroke painter). Units are metres; x runs forward (to the nose), y up from
the ground (from the water for the whale), z to the figure's near side (towards the camera). A part may carry its own
colour (`alb`), blended softly into its neighbours' where they meet, so a reindeer has its pale neck, white rump and
dark legs; a pattern hook gives the owl its dark flecks.

- `fox(pose)`: an arctic fox in its winter coat: round and fluffy, a short pointed muzzle, small rounded ears, thin
  legs and a huge bushy tail. Legs are set by their toes: two-bone IK from shoulder or hip to the wrist or hock, then
  the short last segment to the toe.
- `owl_perched(pose)` and `owl_flying(pose)`: a snowy owl: a round head with a flat face and forward eyes, an upright
  egg of a body, feathered feet; in flight broad wings of arm, hand and splayed primaries.
- `reindeer(pose)`: a reindeer cow, grey-brown with a pale neck and bib, a white rump, dark legs with pale socks, and
  antlers (two curving beams with tines and a brow shovel).
- `whale(pose)`: a bowhead's tail stock and flukes, cut at the water's surface.
"""
import numpy as np

from rig import E, C, Figure, ik2, rz, ry, rx, rot2, ease, keys, smooth, TAU, xform, _place_features

F32 = np.float32
FWD = (1.0, 0.0, 0.0)
DRAPE = (1.0, 0.28, 0.0)
DOWN = (0.0, -1.0, 0.0)
UP = (0.0, 1.0, 0.0)
BACK = (-1.0, 0.0, 0.0)


def _alb(parts, col):
    for q in parts:
        q['alb'] = np.asarray(col, F32)
    return parts


def _seg(a, b):
    a = np.asarray(a, F32)
    b = np.asarray(b, F32)
    return a, b


# ---------------------------------------------------------------- the arctic fox
FOX_SH = np.array([0.105, 0.215], F32)     # shoulder
FOX_HIP = np.array([-0.125, 0.228], F32)
FX_F = (0.088, 0.094, 0.042)                # upper arm, forearm, metacarpus to the toe
FX_H = (0.098, 0.102, 0.078)                # thigh, shank, metatarsus to the toe
FX_TOE_F = np.array([0.115, 0.0], F32)     # a planted fore toe, mid-stance
FX_TOE_H = np.array([-0.105, 0.0], F32)
FX_Z = {'fN': 0.042, 'fF': -0.042, 'hN': 0.048, 'hF': -0.048}
FOX_WHITE = (0.92, 0.90, 0.87)


def fox_rest_legs(spread=0.0):
    return {'fN': ((FX_TOE_F + (0.012 + spread, 0)), 0.10), 'fF': ((FX_TOE_F + (-0.012, 0)), 0.10),
            'hN': ((FX_TOE_H + (-0.012, 0)), 0.38), 'hF': ((FX_TOE_H + (0.014 - spread, 0)), 0.38)}


def fox(pose=None):
    """pose: legs {tag: (toe (x, y), angle of the last segment from straight down, + = toe ahead of the joint)}, body
    `pitch` about the hips, `dx`/`dy` (the body moved), `legs_body` (toes given in the body's frame: in the air),
    `breath`, `neck` (angle of the neck), head `yaw`/`hpitch`/`hroll`, `ear`, tail `ta` (its angle below level),
    `tc` (its curl per segment), `tw` (a wave along it), `tz` (swung to the near side: wrapped round the feet), `cut`
    (cut at the snow's surface: a fox with its head in the snow)."""
    p = dict(pose or {})
    br = 1.0 + p.get('breath', 0.0)
    th = p.get('pitch', 0.0)
    Rb = rz(th)
    piv = np.array([FOX_HIP[0], FOX_HIP[1], 0.0], F32)
    tb = np.array([p.get('dx', 0.0), p.get('dy', 0.0), 0.0], F32)
    B = lambda v: Rb @ (np.asarray(v, F32) - piv) + piv + tb
    body = [
        E('rump', B((-0.125, 0.245, 0)), (0.098, 0.098, 0.085), 0.05, DRAPE, Rb @ rz(0.15)),
        E('belly', B((-0.015, 0.232, 0)), (0.150, 0.092 * br, 0.086 * br), 0.05, DRAPE, Rb),
        E('chest', B((0.095, 0.238, 0)), (0.110, 0.100 * br, 0.090 * br), 0.05, DRAPE, Rb @ rz(-0.25)),
        E('ruff', B((0.150, 0.262, 0)), (0.068, 0.084, 0.082), 0.04, (0.5, -0.86, 0.0), Rb @ rz(-0.5)),
    ]
    # neck and head
    a = p.get('neck', 0.95)
    n0 = B((0.150, 0.288, 0))
    nend = n0 + Rb @ (0.072 * np.array([np.cos(a), np.sin(a), 0], F32))
    body.append(C('neck', n0, nend, 0.064, 0.056, 0.04, (0.9, 0.3, 0)))
    Rh = Rb @ ry(p.get('yaw', 0.0)) @ rz(p.get('hpitch', -0.10)) @ rx(p.get('hroll', 0.0))
    H = lambda v: nend + Rh @ np.asarray(v, F32)
    ear = p.get('ear', 0.0)
    head = [
        E('skull', H((0.022, 0.022, 0)), (0.068, 0.058, 0.060), 0.035, FWD, Rh @ rz(0.10)),
        E('cheek', H((0.004, -0.012, 0)), (0.054, 0.048, 0.068), 0.03, (-0.3, -1, 0), Rh @ rz(0.1)),
        C('muzzle', H((0.052, 0.002, 0)), H((0.114, -0.016, 0)), 0.027, 0.0135, 0.02, Rh @ np.asarray(FWD, F32)),
        E('nosepad', H((0.117, -0.015, 0)), (0.010, 0.010, 0.011), 0.006, FWD, Rh),
        E('chin', H((0.066, -0.030, 0)), (0.030, 0.013, 0.022), 0.012, FWD, Rh),
        E('earN', H((-0.004, 0.080, 0.036)), (0.022, 0.034, 0.009), 0.010, UP, Rh @ rx(-0.38) @ rz(0.18 + ear)),
        E('earF', H((-0.004, 0.080, -0.036)), (0.022, 0.034, 0.009), 0.010, UP, Rh @ rx(0.38) @ rz(0.18 + 0.6 * ear)),
    ]
    for q in head:
        q['grp'] = 'head'
    P = body + head
    # the tail: a bushy chain from the rump
    ta, tc, tw, tz = p.get('ta', 0.55), p.get('tc', 0.10), p.get('tw', 0.0), p.get('tz', 0.0)
    root = B((-0.205, 0.270, 0))
    ang = p['tabs'] if 'tabs' in p else np.pi + ta + th          # pointing back, ta below level
    lens = (0.066, 0.080, 0.082, 0.070)
    rads = (0.034, 0.050, 0.054, 0.040)
    pt = root.copy()
    for i, (ln, r) in enumerate(zip(lens, rads)):
        ai = ang + tc * i * (-1.0) + tw * np.sin(1.3 * i + 0.4)
        d = np.array([np.cos(ai), np.sin(ai), 0.0], F32)
        d = d * np.cos(tz * (i + 1) / 4) + np.array([0, 0, 1], F32) * np.sin(tz * (i + 1) / 4)
        d /= np.linalg.norm(d)
        c = pt + d * ln * 0.5
        c[1] = max(c[1], r * 0.72)     # (a tail laid on the snow rests on it)
        # an orthonormal frame with the segment along x
        up_ = np.array([0, 1, 0], F32) - d * d[1]
        up_ /= np.linalg.norm(up_) + 1e-9
        M = np.stack([d, up_, np.cross(d, up_)], 1)
        P.append(E(f'tail{i}', c, (ln * 0.78, r, r * 0.95), 0.03, d, M, 'tail'))
        pt = pt + d * ln
    # legs
    legs = p.get('legs') or fox_rest_legs()
    claws = []
    for tag in ('fN', 'fF', 'hN', 'hF'):
        toe, la = legs[tag]
        toe = np.asarray(toe, F32)
        if p.get('legs_body'):
            toe = B((*toe, 0.0))[:2]
        z = FX_Z[tag]
        fore = tag[0] == 'f'
        L1, L2, L3 = FX_F if fore else FX_H
        J = toe - L3 * np.array([np.sin(la), -np.cos(la)], F32)
        if fore:
            S = B((*FOX_SH, 0.0))[:2]
            M_, J2 = ik2(S, J, L1, L2, -1)
            P += [C(tag + 'arm', (*S, z * 0.7), (*M_, z), 0.032, 0.023, 0.025, DOWN),
                  C(tag + 'fore', (*M_, z), (*J2, z), 0.020, 0.015, 0.015, DOWN)]
        else:
            Hp = B((*FOX_HIP, 0.0))[:2]
            M_, J2 = ik2(Hp, J, L1, L2, +1)
            P += [E(tag + 'ham', (Hp[0] + 0.004, Hp[1] - 0.030, z * 0.55), (0.058, 0.072, 0.046), 0.035, DOWN,
                    rz(th + 0.35)),
                  C(tag + 'thigh', (*Hp, z * 0.7), (*M_, z), 0.044, 0.027, 0.025, DOWN),
                  C(tag + 'shank', (*M_, z), (*J2, z), 0.021, 0.015, 0.015, DOWN)]
        toe2 = J2 + L3 * np.array([np.sin(la), -np.cos(la)], F32)
        pd = rz(la * 0.6 - (0.0 if fore else 0.2))
        P += [C(tag + 'meta', (*J2, z), (*toe2, z), 0.0145, 0.013, 0.010, DOWN),
              E(tag + 'paw', (*(toe2 + rot2((0.010, 0.010), la * 0.3)), z), (0.022, 0.012, 0.017), 0.012, FWD, pd,
                'paw')]
    for q in P:
        if q['name'][:2] in ('fN', 'fF', 'hN', 'hF') and q['grp'] == 'body':
            q['grp'] = 'leg'
    _alb(P, FOX_WHITE)
    eye_l = np.array([0.064, 0.024, 0.0], F32)
    feats = dict(eye_head=[(nend, Rh, eye_l, 0.0130, +1, (-0.35, 0.0, -1.0)),
                           (nend, Rh, eye_l, 0.0130, -1, (-0.35, 0.0, 1.0))],
                 nose_head=[(nend, Rh, np.array([0.124, -0.014, 0.0], F32), 0.0115)], claws=[], scale=1.0)
    lo = np.array([-0.75, -0.25, -0.35], F32)
    hi = np.array([1.40, 1.10, 0.35], F32)
    fig = Figure(P, feats, lo, hi, fur_amp=0.0024, fur_scale=0.45, seed=29, water=bool(p.get('cut')))
    _place_features(fig)
    return fig


def fox_leg(phi, Ls, duty, n, lift, a_st, a_push, a_sw):
    """A toe on its own cycle (0 = touchdown): planted and moving back during stance (the joint above rolling over
    it at the end), then a forward arc. a_st: the last segment's angle in stance; a_push at toe-off; a_sw the swing's
    keys."""
    if phi < duty:
        u = phi / duty
        toe = np.array([n[0] + Ls / 2 - Ls * u, n[1]], F32)
        return toe, float(a_st + (a_push - a_st) * smooth(0.55, 1.0, u))
    v = (phi - duty) / (1 - duty)
    toe = np.array([n[0] - Ls / 2 + Ls * ease(v), n[1] + lift * np.sin(np.pi * v) ** 0.9], F32)
    return toe, float(keys(v, a_sw))


FOX_TROT = dict(stride=0.56, duty=0.42, offsets={'fN': 0.0, 'hF': 0.02, 'fF': 0.5, 'hN': 0.52})


def fox_trot_pose(phi):
    """The fox's trot: diagonal pairs, a moment of suspension; the body floats level, the head steady and low, the
    tail held out behind and floating a beat behind the body's bounce."""
    S, duty = FOX_TROT['stride'], FOX_TROT['duty']
    Ls = duty * S
    legs = {}
    for tag, o in FOX_TROT['offsets'].items():
        ph = (phi - o) % 1.0
        if tag[0] == 'f':
            legs[tag] = fox_leg(ph, Ls, duty, FX_TOE_F, 0.055, 0.05, -0.55,
                                [(0.0, -0.55), (0.35, -1.55), (0.80, -0.2), (1.0, 0.05)])
        else:
            legs[tag] = fox_leg(ph, Ls, duty, FX_TOE_H, 0.045, 0.30, 0.95,
                                [(0.0, 0.95), (0.40, 0.25), (0.85, 0.25), (1.0, 0.30)])
    bounce = 0.008 * np.cos(2 * TAU * (phi - 0.30))
    tail = np.cos(2 * TAU * (phi - 0.42))
    return dict(legs=legs, dy=0.004 + bounce, pitch=0.02 * np.sin(2 * TAU * phi), neck=0.72, hpitch=-0.02 - 0.015 *
                np.cos(2 * TAU * (phi - 0.38)), ta=0.25 + 0.04 * tail, tc=0.04, tw=0.05 * tail, ear=0.05 * tail)


def fox_stand(**kw):
    p = dict(legs=fox_rest_legs(), neck=0.95, hpitch=-0.10, ta=0.75, tc=0.18)
    p.update(kw)
    return p


def fox_sit_pose(s, **kw):
    """Sitting down (s 0..1): the body tips up about the hips and the rump sinks to the snow, the hind legs fold
    forward under it (the long hind feet flat on the snow), the forelegs stay straight, and the tail comes down and
    round the front feet on the near side."""
    thp = 0.62 * s
    p = dict(pitch=thp, dy=-0.135 * s, dx=0.0, neck=0.95 - 0.45 * s, hpitch=-0.10 - 0.42 * s,
             tabs=np.pi + 0.55 + 0.75 * s, tc=0.10 - 0.62 * s, tz=1.25 * s)
    legs = dict(fox_rest_legs())
    legs['hN'] = (FX_TOE_H + np.array([0.11 * s - 0.012, 0.0], F32), 0.38 + 1.05 * s)
    legs['hF'] = (FX_TOE_H + np.array([0.12 * s + 0.014, 0.0], F32), 0.38 + 1.05 * s)
    legs['fN'] = (FX_TOE_F + np.array([-0.030 * s + 0.012, 0.0], F32), 0.10)
    legs['fF'] = (FX_TOE_F + np.array([-0.020 * s - 0.012, 0.0], F32), 0.10)
    p['legs'] = legs
    p.update(kw)
    return p


# ---------------------------------------------------------------- the snowy owl
OWL_WHITE = (0.95, 0.95, 0.97)
OWL_DARK = (0.30, 0.30, 0.34)


def _owl_flecks(p, part_grp):
    """Sparse dark bars, short and broken, across the wings, the flanks and the lower breast, and a few flecks on the
    back (a snowy owl's barring); a clean white face and upper breast."""
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    v = np.sin(95 * y + 5.0 * np.sin(31 * x + 23 * z)) * np.sin(80 * x + 4.0 * np.sin(41 * z + 13 * y) + 60 * z)
    fl = np.clip((v - 0.72) / 0.12, 0, 1)
    band = np.sin(62 * y + 3.0 * np.sin(26 * x + 19 * z))
    brk = np.sin(41 * x + 2.5 * np.sin(37 * y)) * np.sin(33 * z + 17 * y + 2.0 * np.sin(29 * x))
    bars = np.clip((band - 0.45) / 0.25, 0, 1) * np.clip((brk + 0.15) / 0.3, 0, 1)
    low = np.clip((0.34 - y) / 0.08, 0, 1)                    # the breast's bars only below the bib
    kb = (part_grp == 'wing').astype(F32) + 0.8 * low * (part_grp == 'body')
    k = (part_grp == 'wing').astype(F32) + 0.45 * (part_grp == 'body') + 0.15 * (part_grp == 'head')
    return 1.0 - np.clip(0.55 * bars * kb + 0.42 * fl * k, 0, 0.6)


def _wing(tag, side, sh, elev, sweep, fold, droop=0.0, arm=0.30, hand=0.31, chord=0.25, spread=1.0):
    """One wing from the shoulder sh: the arm out along span (raised by elev, swept back by sweep), the hand bent back
    by fold more and drooped, the primaries splayed at its tip like fingers."""
    def span_dir(e, sw):
        u = np.array([-np.sin(sw) * np.cos(e), np.sin(e), side * np.cos(sw) * np.cos(e)], F32)
        return u / np.linalg.norm(u)

    def frame(u):
        w = np.array([1.0, 0.0, 0.0], F32) - u * u[0]
        w /= np.linalg.norm(w) + 1e-9
        n = np.cross(u, w)
        return np.stack([w, n, u], 1)

    out = []
    sh = np.asarray(sh, F32)
    u1 = span_dir(elev, sweep)
    wr = sh + u1 * arm
    M1 = frame(u1)
    out.append(E(tag + 'arm', sh + u1 * arm * 0.5 - M1[:, 0] * 0.035, (chord * 0.5, 0.020, arm * 0.56), 0.012,
                 -M1[:, 0], M1, 'wing'))
    out.append(E(tag + 'cov', sh + u1 * arm * 0.35 + M1[:, 0] * 0.01 + M1[:, 1] * 0.008, (chord * 0.30, 0.024,
                                                                                         arm * 0.42), 0.012, -M1[:, 0],
                 M1, 'wing'))
    u2 = span_dir(elev + droop, sweep + fold)
    M2 = frame(u2)
    tip = wr + u2 * hand
    out.append(E(tag + 'hand', wr + u2 * hand * 0.45 - M2[:, 0] * 0.035, (chord * 0.44, 0.016, hand * 0.54), 0.010,
                 -M2[:, 0], M2, 'wing'))
    # the primaries: five splayed feathers past the hand
    for k in range(5):
        a = (k - 2) * 0.09 * spread
        uk = span_dir(elev + droop * 1.2, sweep + fold + a + 0.08)
        Mk = frame(uk)
        base = wr + u2 * hand * (0.62 + 0.04 * abs(k - 2)) - M2[:, 0] * (0.055 - 0.024 * k)
        ln = 0.115 - 0.012 * abs(k - 1.5)
        out.append(E(f'{tag}pr{k}', base + uk * ln * 0.5, (0.026, 0.008, ln * 0.55), 0.006, -Mk[:, 0], Mk, 'wing'))
    return out, tip


def owl_perched(pose=None):
    """A snowy owl on a perch (origin: its feet on the perch). pose: `yaw`/`hpitch`/`hroll` of the head (yaw
    negative turns its face to us), `breath`, `lean` (the body tipping forward), `blink`, `open` (the folded wings
    lifted from the body and raised: 0 folded, 1 high, for landing and taking off), `crouch`."""
    p = dict(pose or {})
    br = 1.0 + p.get('breath', 0.0)
    lean = p.get('lean', 0.16)
    cr = p.get('crouch', 0.0)
    Rb = rz(-lean)
    B = lambda v: Rb @ np.asarray(v, F32) + np.array([0, -0.05 * cr, 0], F32)
    P = [
        E('body', B((0.0, 0.230, 0)), (0.126 * br, 0.165, 0.128 * br), 0.05, DOWN, Rb),
        E('belly', B((0.022, 0.135, 0)), (0.116, 0.112, 0.118), 0.05, DOWN, Rb),
        # broad shoulders that run into the head without a neck: a hunched, rounded bird, not a ball on an egg
        E('mantle', B((0.004, 0.345, 0)), (0.122, 0.095, 0.126), 0.05, DOWN, Rb),
        E('tail', B((-0.110, 0.080, 0)), (0.080, 0.020, 0.050), 0.02, (-0.6, -0.8, 0), Rb @ rz(0.95)),
        E('footN', (0.040, 0.018, 0.040), (0.042, 0.026, 0.030), 0.02, DOWN, None, 'leg'),
        E('footF', (0.040, 0.018, -0.040), (0.042, 0.026, 0.030), 0.02, DOWN, None, 'leg'),
    ]
    op = p.get('open', 0.0)
    for side, z in (('N', 1), ('F', -1)):
        # each folded wing hangs from its shoulder; opening raises its tip up and back, and splays it out
        sh = B((0.040, 0.340, 0.085 * z))
        Rw = Rb @ rx(-0.55 * op * z) @ rz(0.42 + 2.1 * op)
        c = sh + Rw @ np.array([-0.06, -0.13, 0.025 * z], F32)
        P.append(E('wing' + side, c, (0.150, 0.165 + 0.05 * op, 0.030), 0.012, (-0.5, -0.86, 0), Rw, 'wing'))
    hc = B((0.024, 0.412 - 0.02 * cr, 0))
    Rh = Rb.T @ ry(p.get('yaw', 0.0)) @ rz(p.get('hpitch', 0.0)) @ rx(p.get('hroll', 0.0))
    H = lambda v: hc + Rh @ np.asarray(v, F32)
    head = [
        E('skull', H((0.0, 0.0, 0)), (0.116, 0.088, 0.120), 0.03, (-1, 0.3, 0), Rh),
        E('face', H((0.058, -0.012, 0)), (0.052, 0.084, 0.098), 0.025, (1, -0.2, 0), Rh),
        C('beak', H((0.100, -0.018, 0)), H((0.114, -0.040, 0)), 0.011, 0.003, 0.006, (0, -1, 0)),
    ]
    for q in head:
        q['grp'] = 'head'
    head[2]['alb'] = np.asarray((0.18, 0.18, 0.20), F32)
    P += head
    for q in P:
        q.setdefault('alb', np.asarray(OWL_WHITE, F32))
    eye_l = np.array([0.094, 0.012, 0.0], F32)
    feats = dict(eye_head=[(hc, Rh, eye_l + np.array([0, 0, 0.040], F32), 0.0175, +1, (-1.0, 0.0, -0.25)),
                           (hc, Rh, eye_l - np.array([0, 0, 0.040], F32), 0.0175, -1, (-1.0, 0.0, 0.25))],
                 nose_head=[], claws=[], scale=1.0, iris=(0.95, 0.80, 0.25))
    fig = Figure(P, feats, (-0.6, -0.05, -0.8), (0.6, 1.1, 0.8), fur_amp=0.0018, fur_scale=0.35, seed=41)
    fig.pattern = _owl_flecks
    _place_features(fig)
    if p.get('blink'):
        fig.feats['lids'], fig.feats['eyes'] = fig.feats['eyes'], []
    return fig


def owl_flying(pose=None):
    """A snowy owl in flight (origin: its body's centre). pose: `elev` (the wings' dihedral: up +, down -), `sweep`,
    `fold` (the hands bent back), `droop`, `spread` (the primaries splayed), `pitch` (nose up +), `bank` (rolled,
    the near wing down +), `hpitch`, `yaw` of the head, `legs` (0 tucked, 1 reaching forward to land)."""
    p = dict(pose or {})
    R = rz(p.get('pitch', 0.0)) @ rx(-p.get('bank', 0.0))
    T = lambda v: R @ np.asarray(v, F32)
    P = [
        E('body', T((0.0, 0.0, 0)), (0.215, 0.100, 0.108), 0.04, BACK, R),
        E('chest', T((0.085, -0.012, 0)), (0.115, 0.098, 0.100), 0.04, BACK, R),
        E('tail', T((-0.245, 0.004, 0)), (0.115, 0.016, 0.075), 0.02, BACK, R @ rz(0.06)),
    ]
    lg = p.get('legs', 0.0)
    for side, z in (('N', 0.035), ('F', -0.035)):
        a = T((-0.06 + 0.16 * lg, -0.07 - 0.04 * lg, z))
        b = T((-0.14 + 0.30 * lg, -0.085 - 0.10 * lg, z))
        P.append(C('leg' + side, a, b, 0.036, 0.030, 0.02, DOWN, 'leg'))
    for side, z in (('N', 1), ('F', -1)):
        parts, _ = _wing('w' + side, z, (0.045, 0.040, 0.070 * z), p.get('elev', 0.1), p.get('sweep', 0.15),
                         p.get('fold', 0.25), droop=p.get('droop', -0.10), spread=p.get('spread', 1.0))
        P += xform(parts, R, np.zeros(3, F32))
    hc = T((0.215, 0.040, 0))
    Rh = R @ ry(p.get('yaw', 0.0)) @ rz(p.get('hpitch', -0.05))
    H = lambda v: hc + Rh @ np.asarray(v, F32)
    head = [
        E('skull', H((0.0, 0.0, 0)), (0.104, 0.094, 0.108), 0.03, BACK, Rh),
        E('face', H((0.054, -0.008, 0)), (0.050, 0.080, 0.094), 0.025, (1, -0.2, 0), Rh),
        C('beak', H((0.088, -0.014, 0)), H((0.101, -0.032, 0)), 0.009, 0.003, 0.006, (0, -1, 0)),
    ]
    for q in head:
        q['grp'] = 'head'
    head[2]['alb'] = np.asarray((0.18, 0.18, 0.20), F32)
    P += head
    for q in P:
        q.setdefault('alb', np.asarray(OWL_WHITE, F32))
    eye_l = np.array([0.090, 0.010, 0.0], F32)
    feats = dict(eye_head=[(hc, Rh, eye_l + np.array([0, 0, 0.038], F32), 0.0165, +1, (-1.0, 0.0, -0.25)),
                           (hc, Rh, eye_l - np.array([0, 0, 0.038], F32), 0.0165, -1, (-1.0, 0.0, 0.25))],
                 nose_head=[], claws=[], scale=1.0, iris=(0.95, 0.80, 0.25))
    fig = Figure(P, feats, (-0.6, -0.8, -0.9), (0.6, 0.8, 0.9), fur_amp=0.0012, fur_scale=0.3, seed=43)
    fig.pattern = _owl_flecks
    _place_features(fig)
    return fig


def owl_flap_pose(phi, **kw):
    """A wingbeat (phi 0..1): the downstroke with the wings spread wide and the primaries splayed, the upstroke with
    the hands folded in and back; the body rises a little on the downstroke."""
    elev = 0.15 + 0.75 * np.cos(TAU * phi)
    fold = 0.18 + 0.55 * smooth(0.45, 0.75, phi) * (1 - smooth(0.85, 1.0, phi))
    droop = -0.25 * np.sin(TAU * phi)
    p = dict(elev=elev, fold=fold, droop=droop, sweep=0.12 + 0.10 * smooth(0.5, 0.8, phi), spread=1.0 + 0.3 *
             np.cos(TAU * phi), pitch=0.03 * np.sin(TAU * phi))
    p.update(kw)
    return p


# ---------------------------------------------------------------- the reindeer
RD_SH = np.array([0.40, 0.92], F32)
RD_HIP = np.array([-0.44, 0.96], F32)
RD_F = (0.31, 0.30, 0.33)
RD_H = (0.36, 0.36, 0.38)
RD_TOE_F = np.array([0.42, 0.0], F32)
RD_TOE_H = np.array([-0.40, 0.0], F32)
RD_Z = {'fN': 0.13, 'fF': -0.13, 'hN': 0.14, 'hF': -0.14}
RD_BODY = (0.46, 0.41, 0.36)
RD_PALE = (0.80, 0.78, 0.73)
RD_HEAD = (0.42, 0.37, 0.33)
RD_LEG = (0.27, 0.235, 0.21)
RD_SOCK = (0.78, 0.76, 0.72)
RD_ANTLER = (0.58, 0.51, 0.43)
RD_HOOF = (0.12, 0.11, 0.11)


def rd_rest_legs():
    return {'fN': (RD_TOE_F + (0.03, 0), 0.04), 'fF': (RD_TOE_F + (-0.03, 0), 0.04),
            'hN': (RD_TOE_H + (-0.03, 0), 0.24), 'hF': (RD_TOE_H + (0.03, 0), 0.24)}


def _antler(side, base, scale=1.0):
    """One antler from its base on the skull: a long thin beam sweeping back and up, then forward at the top in a
    C, with tines off its upper part and a brow tine (the shovel) forward over the face."""
    s = scale
    off = [(0, 0, 0), (-0.16, 0.20, 0.06), (-0.24, 0.45, 0.13), (-0.18, 0.70, 0.17), (-0.02, 0.86, 0.15),
           (0.12, 0.90, 0.11)]
    pts = [base + np.array([o[0], o[1], o[2] * side], F32) * s for o in off]
    rads = [0.020, 0.017, 0.014, 0.012, 0.010, 0.006]
    out = []
    for i in range(len(pts) - 1):
        out.append(C(f'ant{side}{i}', pts[i], pts[i + 1], rads[i], rads[i + 1], 0.006, UP, 'antler'))
    for j, (k, d) in enumerate([(3, (0.14, 0.12, 0.02)), (4, (0.08, 0.14, 0.0)), (2, (0.10, 0.10, 0.03)),
                                (3, (-0.10, 0.12, 0.03))]):
        a = pts[k]
        b = a + np.array([d[0], d[1], d[2] * side], F32) * s
        out.append(C(f'tine{side}{j}', a, b, 0.008, 0.004, 0.005, UP, 'antler'))
    b0 = base + np.array([-0.02, 0.07, 0.01 * side], F32) * s
    out.append(C(f'brow{side}', b0, b0 + np.array([0.17, 0.08, -0.02 * side], F32) * s, 0.008, 0.011, 0.005, UP,
                 'antler'))
    return out


def reindeer(pose=None):
    """A reindeer cow. pose: legs {tag: (hoof (x, y), angle of the cannon from straight down)}, `dy`, `pitch`,
    `neck` (the neck's angle), head `hpitch`/`yaw`, `ear`, `antler` (their size), `tail`."""
    p = dict(pose or {})
    th = p.get('pitch', 0.0)
    Rb = rz(th)
    piv = np.array([0.0, 1.0, 0.0], F32)
    tb = np.array([p.get('dx', 0.0), p.get('dy', 0.0), 0.0], F32)
    B = lambda v: Rb @ (np.asarray(v, F32) - piv) + piv + tb
    P = _alb([
        E('barrel', B((0.0, 1.00, 0)), (0.56, 0.27, 0.235), 0.10, DRAPE, Rb),
        E('chest', B((0.40, 0.96, 0)), (0.28, 0.28, 0.22), 0.09, DRAPE, Rb @ rz(-0.2)),
        E('rump', B((-0.44, 1.02, 0)), (0.26, 0.26, 0.215), 0.09, DRAPE, Rb @ rz(0.1)),
        E('withers', B((0.28, 1.17, 0)), (0.26, 0.11, 0.14), 0.08, FWD, Rb @ rz(-0.1)),
    ], RD_BODY)
    P += _alb([E('belly', B((0.02, 0.83, 0)), (0.44, 0.10, 0.19), 0.08, DOWN, Rb),
               E('rumppatch', B((-0.66, 1.00, 0)), (0.10, 0.17, 0.17), 0.05, DOWN, Rb),
               E('tail', B((-0.70, 1.10, 0)), (0.05, 0.07, 0.05), 0.03, DOWN, Rb @ rz(0.3 + p.get('tail', 0.0)))],
              (0.86, 0.85, 0.82))
    a = p.get('neck', 0.75)
    n0 = B((0.56, 1.12, 0))
    nend = n0 + Rb @ (p.get('nlen', 0.40) * np.array([np.cos(a), np.sin(a), 0], F32))
    P += _alb([C('neck', n0, nend, 0.17, 0.11, 0.07, (0.8, 0.5, 0)),
               E('bib', B((0.64, 0.98, 0)) + Rb @ np.array([0.03 * np.cos(a), 0.0, 0], F32), (0.15, 0.17, 0.13), 0.06,
                 DOWN, Rb @ rz(-0.3))], RD_PALE)
    Rh = Rb @ ry(p.get('yaw', 0.0)) @ rz(p.get('hpitch', -0.45) - (a - 0.75) * 0.8)
    H = lambda v: nend + Rh @ np.asarray(v, F32)
    head = _alb([
        E('skull', H((0.05, 0.03, 0)), (0.13, 0.085, 0.080), 0.05, FWD, Rh),
        C('muzzle', H((0.10, 0.0, 0)), H((0.29, -0.06, 0)), 0.072, 0.058, 0.04, FWD),
        E('earN', H((-0.03, 0.09, 0.07)), (0.055, 0.025, 0.018), 0.02, BACK, Rh @ rx(-0.5) @ rz(0.3 + p.get('ear', 0))),
        E('earF', H((-0.03, 0.09, -0.07)), (0.055, 0.025, 0.018), 0.02, BACK, Rh @ rx(0.5) @ rz(0.3)),
    ], RD_HEAD)
    head += _alb([E('nose', H((0.30, -0.065, 0)), (0.045, 0.042, 0.052), 0.02, FWD, Rh)], (0.55, 0.52, 0.48))
    for q in head:
        q['grp'] = 'head'
    P += head
    asz = p.get('antler', 1.0)
    if asz > 0:
        for side in (+1, -1):
            base = H((-0.01, 0.075, 0.045 * side))
            P += _alb(_antler(side, base, asz), RD_ANTLER)
    legs = p.get('legs') or rd_rest_legs()
    for tag in ('fN', 'fF', 'hN', 'hF'):
        toe, la = legs[tag]
        toe = np.asarray(toe, F32)
        z = RD_Z[tag]
        fore = tag[0] == 'f'
        L1, L2, L3 = RD_F if fore else RD_H
        J = toe - L3 * np.array([np.sin(la), -np.cos(la)], F32)
        if fore:
            S = B((*RD_SH, 0.0))[:2]
            M_, J2 = ik2(S, J, L1, L2, -1)
            P += _alb([C(tag + 'arm', (*S, z * 0.7), (*M_, z), 0.11, 0.075, 0.06, DOWN)], RD_BODY)
            P += _alb([C(tag + 'fore', (*M_, z), (*J2, z), 0.060, 0.040, 0.03, DOWN)], RD_LEG)
        else:
            Hp = B((*RD_HIP, 0.0))[:2]
            M_, J2 = ik2(Hp, J, L1, L2, +1)
            P += _alb([E(tag + 'ham', (Hp[0], Hp[1] - 0.10, z * 0.6), (0.20, 0.26, 0.15), 0.08, DOWN, rz(th + 0.3)),
                       C(tag + 'thigh', (*Hp, z * 0.7), (*M_, z), 0.13, 0.08, 0.06, DOWN)], RD_BODY)
            P += _alb([C(tag + 'shank', (*M_, z), (*J2, z), 0.065, 0.040, 0.03, DOWN)], RD_LEG)
        toe2 = J2 + L3 * np.array([np.sin(la), -np.cos(la)], F32)
        P += _alb([C(tag + 'cannon', (*J2, z), (*(J2 + 0.7 * (toe2 - J2)), z), 0.034, 0.030, 0.02, DOWN)], RD_LEG)
        P += _alb([C(tag + 'sock', (*(J2 + 0.65 * (toe2 - J2)), z), (*toe2, z), 0.034, 0.045, 0.02, DOWN)], RD_SOCK)
        P += _alb([E(tag + 'hoof', (*(toe2 + np.array([0.02, 0.025], F32)), z), (0.060, 0.030, 0.050), 0.015, FWD,
                     rz(la * 0.5), 'paw')], RD_HOOF)
    for q in P:
        if q['name'][:2] in ('fN', 'fF', 'hN', 'hF') and q['grp'] == 'body':
            q['grp'] = 'leg'
    eye_l = np.array([0.10, 0.045, 0.0], F32)
    feats = dict(eye_head=[(nend, Rh, eye_l, 0.022, +1), (nend, Rh, eye_l, 0.022, -1)],
                 nose_head=[], claws=[], scale=1.0)
    fig = Figure(P, feats, (-0.95, -0.05, -0.6), (1.4, 2.6, 0.6), fur_amp=0.006, fur_scale=1.0, seed=53)
    _place_features(fig)
    return fig


RD_WALK = dict(stride=1.50, duty=0.66, offsets={'hN': 0.0, 'fN': 0.25, 'hF': 0.50, 'fF': 0.75})


def rd_walk_pose(phi, **kw):
    """A reindeer's walk: lateral sequence, each hoof down two thirds of the cycle; the head bobs with the forelegs,
    the body rides over each planted leg."""
    S, duty = RD_WALK['stride'], RD_WALK['duty']
    Ls = duty * S
    legs = {}
    for tag, o in RD_WALK['offsets'].items():
        ph = (phi - o) % 1.0
        if tag[0] == 'f':
            legs[tag] = fox_leg(ph, Ls, duty, RD_TOE_F, 0.16, 0.02, -0.45,
                                [(0.0, -0.45), (0.40, -1.30), (0.80, -0.15), (1.0, 0.02)])
        else:
            legs[tag] = fox_leg(ph, Ls, duty, RD_TOE_H, 0.14, 0.20, 0.75,
                                [(0.0, 0.75), (0.45, 0.05), (0.85, 0.10), (1.0, 0.20)])
    nod = np.cos(2 * TAU * (phi - 0.30))
    p = dict(legs=legs, dy=0.012 * np.cos(2 * TAU * (phi - 0.33)), neck=0.72 + 0.04 * nod, hpitch=-0.80 - 0.03 * nod,
             tail=0.1 * np.sin(TAU * phi))
    p.update(kw)
    return p


# ---------------------------------------------------------------- the whale's tail
WHALE_DARK = (0.105, 0.115, 0.135)
WHALE_UNDER = (0.24, 0.25, 0.28)


def whale(pose=None):
    """A bowhead's tail stock and flukes above the water (y = 0 is the surface; everything below is cut away). The
    stock rises from just under the surface and the flukes (span along x, their undersides facing us) spread from
    its end in a crescent, tips swept back, a notch between them. pose: `rise` (metres of stock above the water),
    `lean` (the stock tipping over sideways, in the picture: the slap ends with it lying on the water, near 1.4),
    `bend` (tipping towards or away from us), `curl` (the tips bent back)."""
    p = dict(pose or {})
    rise = p.get('rise', 1.2)
    lean = p.get('lean', 0.0)
    R = rz(-lean) @ rx(-p.get('bend', 0.0))
    piv = np.array([0.0, 0.0, 0.0], F32)
    Ls = max(rise, 0.05)
    top = piv + R @ np.array([0.0, Ls, 0.0], F32)
    # the body stays under the water; the stock bends at the surface
    base = piv + rx(-p.get('bend', 0.0)) @ np.array([0.0, -1.8, 0.0], F32)
    mid = piv + R @ np.array([0.0, Ls * 0.4, 0.0], F32)
    P = [C('stock0', base, piv, 0.55, 0.36, 0.10, UP),
         C('stock1', piv, mid, 0.36, 0.26, 0.10, UP),
         C('stock2', mid, top, 0.26, 0.15, 0.08, UP)]
    curl = p.get('curl', 0.25)
    for side in (+1, -1):
        # each half a crescent: a broad inner part and a narrowing outer part swept up to a point
        Ri = R @ rz(-side * 0.22)
        P.append(E(f'fin{side}', top + Ri @ np.array([side * 0.40, 0.11, 0.0], F32), (0.44, 0.19, 0.065), 0.10,
                   (side, 0.3, 0), Ri, 'fluke'))
        Ro = R @ rz(-side * 0.55)
        P.append(E(f'fout{side}', top + Ri @ np.array([side * 0.86, 0.30, 0.0], F32) + R @ np.array([0, 0, -curl * 0.10],
                                                                                                F32),
                   (0.36, 0.105, 0.045), 0.12, (side, 0.3, 0), Ro, 'fluke'))
    for q in P:
        q['alb'] = np.asarray(WHALE_DARK, F32)
    fig = Figure(P, dict(eyes=[], nose=[], claws=[], scale=1.0), (-2.6, -2.2, -2.2), (2.6, 3.5, 2.2), fur_amp=0.0,
                 water=True)
    fig.feats['eyes'], fig.feats['nose'] = [], []
    fig.whale = True
    return fig
