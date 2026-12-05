"""The Shanghai painting's moving actors, as frames: walkers on the Bund promenade, a cat on the river wall, three
boats, a flock of night birds and an aircraft's light. Each figure is jointed (rig.py) and posed per frame; the
cycles are written so that feet stay put on the ground while the page moves the figure at the speed life.py gives.

Sizes are sprite pixels at scale 1, which is the nearest the figure comes on the desktop painting (the foot of the
promenade, about 790 m from the camera). The people are drawn larger than the camera would show them (a person
there is 6 px tall; these are 19): a storybook licence, as the reference does, so that a walk reads. Their routes in
life.py keep them in proportion to one another and smaller as they go away.

Every function returns a list of frames: (rgb float H x W x 3, alpha H x W, anchor x, anchor y), the anchor being the
figure's ground point (between the feet, under the hips) or a boat's waterline centre.
"""
import numpy as np

from rig import Frame, Pose, Light, hexc, ik2, PROM

# ------------------------------------------------------------------------------------------------
# people
# ------------------------------------------------------------------------------------------------
WALKERS = {
    # a woman in a long camel coat and a red scarf, a quick confident walk
    'lady': dict(H=22.0, coat='#a07a58', coat_hem=0.30, legs='#24202c', skin='#e0b294', hair='#4a2e26',
                 scarf='#c23a40', hair_bun=True, stride=8.0, bob=0.5, arm=0.42, lean=0.04, build=0.95),
    # a man in a navy overcoat and a flat cap, hands in his pockets, a slower, heavier step
    'gent': dict(H=22.5, coat='#3e4a6a', coat_hem=0.33, legs='#201e28', skin='#d8a88a', hair='#4a4046',
                 cap='#7a7062', pockets=True, stride=7.4, bob=0.4, arm=0.0, lean=0.07, build=1.12),
    # an older woman under a dusty-rose umbrella, small careful steps
    'brolly': dict(H=20.0, coat='#8e8676', coat_hem=0.24, legs='#2a2630', skin='#ddb296', hair='#d8d2ce',
                   umbrella='#d88e9a', stride=5.8, bob=0.32, arm=0.3, lean=0.06, build=1.0),
    # a young man in a green parka and a mustard beanie, walking a small white dog
    'dogwalk': dict(H=22.0, coat='#566a58', coat_hem=0.42, legs='#262834', skin='#cf9a7a', hair='#2a2224',
                    beanie='#d0a040', dog=True, stride=8.0, bob=0.5, arm=0.4, lean=0.03, build=1.05),
    # a mother in a plum coat holding her child's hand; the child, in a yellow raincoat, holds a red balloon
    'pair': dict(H=21.5, coat='#74506c', coat_hem=0.30, legs='#262230', skin='#e0b294', hair='#3e2626',
                 child=dict(H=13.5, coat='#e6b83e', legs='#3a3a4c', skin='#ecbc9c', hair='#5a3424',
                            hood='#e6b83e', balloon='#d8343c'),
                 stride=7.4, bob=0.45, arm=0.4, lean=0.03, build=0.95),
    # a young man in a short burgundy jacket, out with a small tan dog (a corgi's colours: tan, a white chest)
    'corgi': dict(H=21.0, coat='#7a2e3e', coat_hem=0.44, legs='#363846', skin='#d8a888', hair='#241c1e',
                  dog=dict(body='#c08848', ear='#a06a34', chest='#ece2d2', short=True), stride=7.6, bob=0.48, arm=0.4,
                  lean=0.03, build=1.0),
}
WALK_FPS = 4.5
# the yaw of a walker going up the promenade (it runs away from the camera and a little right: 51 degrees up the
# screen), coming down it, and crossing it to the river wall
YAW_AWAY, YAW_TOWARD, YAW_SIDE, YAW_LOOK = 80.0, -80.0, 0.0, 35.0


def leg_target(psi, S, lift):
    """Foot (f, u) over a step cycle: on the ground and going back at an even rate for half the cycle (so it stays
    put while the body goes on), then lifted and brought forward with an ease."""
    psi = psi % 1.0
    if psi < 0.5:
        return S / 2 - S * psi / 0.5, 0.0
    q = (psi - 0.5) / 0.5
    return -S / 2 + S * (3 * q * q - 2 * q ** 3), lift * np.sin(np.pi * q)


def body(sp, H):
    k = H / 19.0
    b = sp.get('build', 1.0)
    child = H < 14
    head_r = H * (0.15 if child else 0.122)
    hip_u = H * (0.38 if child else 0.45)
    return dict(
        head_r=head_r, hip_u=hip_u,
        sh_u=H - 2 * head_r - H * 0.03, sh_w=H * (0.115 if child else 0.098) * b, hip_w=H * 0.065 * b,
        thigh=hip_u * 0.52, shin=hip_u * 0.48 - 0.02 * H,
        upper=H * (0.15 if child else 0.165), fore=H * (0.14 if child else 0.15),
        r_thigh=1.0 * k * b if not child else 0.85 * k * 1.3, r_shin=0.82 * k if not child else 0.75 * k * 1.3,
        r_arm=0.62 * k * b if not child else 0.55 * k * 1.3,
    )


def draw_person(fr, pose, sp, H, p, mode, origin=(0.0, 0.0, 0.0), hand_out=None, extra=None):
    """Draw one person into frame fr. p is the walk phase (0..1, two steps); mode 'walk' or 'stand' or 'point' or
    'hop'. origin shifts the whole figure (f, u, r) in its own frame. Returns the screen points of its hands."""
    B = body(sp, H)
    of, ou, orr = origin
    S = sp['stride'] * H / 19.0 if H >= 14 else sp['stride']
    walking = mode == 'walk'
    bob = -sp['bob'] * np.cos(4 * np.pi * p) if walking else 0.0
    if mode == 'hop':
        bob = 0.9 * max(0.0, np.sin(2 * np.pi * p))
    if mode == 'breathe':
        bob = 0.15 * np.sin(2 * np.pi * p)
    lean = sp.get('lean', 0.03)
    hip_u = B['hip_u'] + bob
    parts = []   # (depth, kind, args)

    def S3(f, u, r):
        return pose.s(f + of, u + ou, r + orr)

    # legs
    feet = {}
    for side, ph in (('L', 0.0), ('R', 0.5)):
        rs = -1 if side == 'L' else 1
        if walking:
            ff, fu = leg_target(p + ph, S, 0.16 * H)
        elif mode == 'hop':
            ff, fu = (0.6 * rs * 0.0 + (0.4 if side == 'L' else -0.4)), 0.9 * max(0.0, np.sin(2 * np.pi * p))
        else:
            ff, fu = (0.6 if side == 'L' else -0.5) * (H / 19.0), 0.0
        hip = (0.0, hip_u)
        ank = (ff, fu + 0.03 * H)
        knee = ik2(hip, ank, B['thigh'], B['shin'], bend=1.0)
        hr = rs * B['hip_w']
        P_hip, d_hip = S3(0.0, hip_u, hr)
        P_knee, d_knee = S3(knee[0], knee[1], hr * 0.95)
        P_ank, d_ank = S3(ank[0], ank[1], hr * 0.85)
        P_toe, d_toe = S3(ank[0] + 0.075 * H, max(0.0, fu) + 0.012 * H, hr * 0.85)
        dz = (d_hip + d_knee + d_ank) / 3
        parts.append((dz - 0.5, 'leg', (P_hip, P_knee, P_ank, P_toe, side)))
        feet[side] = P_ank
    # torso / coat: a frustum from the shoulders to the hem, the hem pushed by the thighs
    sh_u = B['sh_u'] + bob
    hem_u = sp['coat_hem'] * H + bob * 0.6
    swing = 0.0
    if walking:
        swing = 0.10 * H * np.sin(2 * np.pi * p - 0.6)   # the hem lags the legs: overlapping action
    pts, dz_c = [], 0.0
    for (u, cf, hw, hd) in ((sh_u + 0.03 * H, lean * H * 0.9, B['sh_w'] * 0.62, 0.05 * H),
                            (sh_u - 0.05 * H, lean * H * 0.85, B['sh_w'] * 1.0, 0.075 * H),
                            (hem_u, swing * 0.3 - lean * H * 0.4, B['sh_w'] * (1.25 if H >= 14 else 1.2),
                             0.10 * H)):
        for a in np.linspace(0, 2 * np.pi, 20, endpoint=False):
            P_, d_ = S3(cf + hd * np.cos(a), u, hw * np.sin(a))
            pts.append(P_)
            dz_c += d_
    dz_c /= len(pts)
    pts = np.array(pts)
    from scipy.spatial import ConvexHull
    hull = pts[ConvexHull(pts).vertices]
    ax0, _ = S3(lean * H * 0.9, sh_u, 0)
    ax1, _ = S3(swing * 0.3 - lean * H * 0.4, hem_u, 0)
    parts.append((dz_c, 'coat', (hull, ax0, ax1, B['sh_w'])))
    # scarf: a band at the neck, its tail flying back a little
    neck_u = sh_u + 0.01 * H
    # arms
    hands = {}
    for side, ph in (('L', 0.0), ('R', 0.5)):
        rs = -1 if side == 'L' else 1
        A = sp['arm']
        if walking:
            th = -A * np.cos(2 * np.pi * (p + ph))
        else:
            th = 0.05
        bend = 0.12 + 0.38 * max(0.0, th / max(A, 1e-3)) if A > 0 else 0.6
        sr = rs * (B['sh_w'] + B['r_arm'] * 0.55)
        sf = lean * H * 0.8
        if sp.get('pockets'):
            th, bend = -0.18, 0.75
        if sp.get('umbrella') and side == 'R':
            th, bend = 0.55, 1.9
        if mode == 'point' and side == 'R' and not sp.get('umbrella'):
            th, bend = 2.1, 0.15
        if hand_out is not None and side == hand_out[0]:
            th, bend = hand_out[1], hand_out[2]
        e = (sf + B['upper'] * np.sin(th), sh_u - B['upper'] * np.cos(th))
        w_ = (e[0] + B['fore'] * np.sin(th + bend), e[1] - B['fore'] * np.cos(th + bend))
        Ps, ds = S3(sf, sh_u, sr)
        Pe, de = S3(e[0], e[1], sr * 1.05)
        Pw, dw = S3(w_[0], w_[1], sr * (0.9 if sp.get('pockets') else 1.0))
        parts.append(((ds + de + dw) / 3 + 0.2, 'arm', (Ps, Pe, Pw, side)))
        hands[side] = (Pw, (w_[0], w_[1], sr))
    # head, hair, hat
    hu = sh_u + 0.035 * H + B['head_r']
    Ph, dh = S3(lean * H * 1.1, hu, 0)
    parts.append((dh + 5, 'head', (Ph, hu)))
    order = sorted(parts, key=lambda t: t[0])
    # draw: legs before the coat always, the head last
    legs = [x for x in order if x[1] == 'leg']
    rest = [x for x in order if x[1] not in ('leg',)]
    skin, coat, legc, hair = hexc(sp['skin']), hexc(sp['coat']), hexc(sp['legs']), hexc(sp['hair'])
    shoe = hexc('#1c1a22')
    for _, kind, a in legs:
        Phip, Pk, Pa, Pt, side = a
        fr.capsule(Phip, Pk, B['r_thigh'], B['r_thigh'] * 0.85, legc)
        fr.capsule(Pk, Pa, B['r_shin'], B['r_shin'] * 0.8, legc)
        fr.capsule(Pa, Pt, B['r_shin'] * 0.75, B['r_shin'] * 0.6, shoe, gloss=0.2)
    coat_dz = [x[0] for x in rest if x[1] == 'coat'][0]
    for dz, kind, a in rest:
        if kind == 'coat':
            hull, a0, a1, shw = a
            fr.poly([tuple(q) for q in hull], coat, axis=(a0, a1), w0=shw, w1=shw * 1.15)
            if sp.get('scarf'):
                n0, _ = S3(lean * H * 0.9, neck_u - 0.2, -B['sh_w'] * 0.6)
                n1, _ = S3(lean * H * 0.9, neck_u - 0.2, B['sh_w'] * 0.6)
                fr.capsule(n0, n1, 0.75 * H / 19, 0.75 * H / 19, hexc(sp['scarf']))
                # its tail, flying back
                t0_, _ = S3(lean * H * 0.9 - 0.3, neck_u - 0.6, B['sh_w'] * 0.3)
                t1_, _ = S3(-0.10 * H - (0.04 * H * np.sin(2 * np.pi * p) if walking else 0), neck_u - 0.12 * H,
                            B['sh_w'] * 0.5)
                fr.capsule(t0_, t1_, 0.55 * H / 19, 0.4 * H / 19, hexc(sp['scarf']))
            if extra is not None and 'after_coat' in extra:
                extra['after_coat']()
        elif kind == 'arm':
            Ps, Pe, Pw, side = a
            sleeve = coat * (0.72 if dz < coat_dz else 0.86)
            fr.capsule(Ps, Pe, B['r_arm'], B['r_arm'] * 0.9, sleeve)
            fr.capsule(Pe, Pw, B['r_arm'] * 0.9, B['r_arm'] * 0.75, sleeve)
            if not sp.get('pockets'):
                fr.ellipse(Pw, B['r_arm'] * 0.75, B['r_arm'] * 0.75, skin * 0.92)
        elif kind == 'head':
            Ph, hu_ = a
            draw_head(fr, pose, sp, B['head_r'], Ph, S3(lean * H, sh_u - 0.01 * H, 0)[0])
    return hands, feet


def draw_head(fr, pose, sp, r, Ph, neck):
    """A head of radius r at Ph: the face (skin) shows as far as it is turned to us; hair, a bun, a cap, a beanie
    or a hood sit where they would on a head turned that way."""
    skin, hair = hexc(sp['skin']), hexc(sp['hair'])
    facing = float(pose.F[2])          # 1 = face to the viewer, -1 = back to the viewer
    side = float(pose.F[0])            # the face's screen direction, left or right
    sd = 1.0 if side >= 0 else -1.0
    fr.capsule(neck, (Ph[0], Ph[1] - r * 0.6), r * 0.42, r * 0.42, skin * 0.85, flat=0.6)
    hood = sp.get('hood')
    bun_c = (Ph[0] - sd * r * (0.75 if abs(facing) < 0.6 else 0.25), Ph[1] + r * 0.55)
    if sp.get('hair_bun') and facing > -0.3:
        fr.ellipse(bun_c, r * 0.5, r * 0.5, hair, gloss=0.2)           # behind the head
    if hood:
        fr.ellipse((Ph[0], Ph[1] + r * 0.05), r * 1.2, r * 1.2, hexc(hood) * 0.92)
    if facing < -0.55:
        # seen from behind: all hair (or hood), a little skin at the nape
        fr.ellipse(Ph, r, r * 1.02, hexc(hood) if hood else hair, gloss=0.2, flat=0.45)
    else:
        fr.ellipse(Ph, r, r * 1.02, skin, flat=0.5)
        if facing > 0.55:
            # face to us: a cap of hair over the brow and down the sides
            hc = (Ph[0] - sd * 0.08 * r, Ph[1] + 0.55 * r)
            fr.ellipse(hc, r * 1.08, r * 0.72, hair, clip=_disc_clip(fr, Ph, r * 1.05), gloss=0.2)
            for sx in (-1, 1):
                fr.ellipse((Ph[0] + sx * 0.82 * r, Ph[1] + 0.05 * r), r * 0.32, r * 0.6, hair,
                           clip=_disc_clip(fr, Ph, r * 1.05))
        else:
            # turned: the back half and the top are hair, a small nose at the front
            hc = (Ph[0] - sd * 0.42 * r, Ph[1] + 0.28 * r)
            fr.ellipse(hc, r * 0.98, r * 0.95, hair, clip=_disc_clip(fr, Ph, r * 1.05), gloss=0.2)
            fr.ellipse((Ph[0] + sd * 0.95 * r, Ph[1] - 0.12 * r), 0.24 * r, 0.22 * r, skin * 0.95)
        if hood:
            # the hood frames the face
            fr.ellipse((Ph[0] - sd * 0.25 * r, Ph[1] + 0.45 * r), r * 1.15, r * 0.7, hexc(hood),
                       clip=_disc_clip(fr, (Ph[0] - sd * 0.1 * r, Ph[1] + 0.05 * r), r * 1.22))
    if sp.get('hair_bun') and facing <= -0.3:
        fr.ellipse(bun_c, r * 0.5, r * 0.5, hair, gloss=0.25)            # in front: the back of the head
    if sp.get('cap'):
        cap = hexc(sp['cap'])
        fr.ellipse((Ph[0] - sd * 0.05 * r, Ph[1] + 0.55 * r), r * 1.12, r * 0.6, cap)
        if facing > -0.55:
            fr.capsule((Ph[0] + sd * 0.2 * r, Ph[1] + 0.42 * r), (Ph[0] + sd * (0.6 + 0.6 * (1 - abs(facing))) * r,
                       Ph[1] + 0.3 * r), r * 0.3, r * 0.22, cap * 0.85)
    if sp.get('beanie'):
        bc = hexc(sp['beanie'])
        c0 = (Ph[0] - sd * 0.05 * r, Ph[1] + 0.45 * r)
        fr.ellipse(c0, r * 1.08, r * 0.85, bc, clip=_halfplane_clip(fr, (Ph[0], Ph[1]), 0.15 * r))
        fr.capsule((Ph[0] - 1.0 * r, Ph[1] + 0.18 * r), (Ph[0] + 1.0 * r, Ph[1] + 0.18 * r), 0.2 * r, 0.2 * r,
                   bc * 0.8)
        fr.ellipse((Ph[0] - sd * 0.1 * r, Ph[1] + 1.3 * r), r * 0.34, r * 0.34, bc * 1.1)


def _disc_clip(fr, c, r):
    cx, cy = fr.R(c)
    rs = r * fr.ss

    def f(xx, yy):
        return (((xx - cx) ** 2 + (yy - cy) ** 2) <= rs * rs).astype(np.float32)
    return f


def _halfplane_clip(fr, c, du):
    """Keep only what lies above a level line through c raised by du (a beanie's brim)."""
    cx, cy = fr.R(c)
    lim = cy + du * fr.ss

    def f(xx, yy):
        return (yy <= lim).astype(np.float32)
    return f


def draw_umbrella(fr, pose, sp, H, hand, tilt=0.0):
    """A dusty-rose umbrella over the walker: a scalloped dome, seen a little from above, on its stick."""
    col = hexc(sp['umbrella'])
    top_u = H * 1.06
    c, _ = pose.s(0.05 * H - tilt * H * 0.15, top_u, 0)
    R = 0.36 * H
    pts = []
    for a in np.linspace(0, np.pi, 24):
        pts.append((c[0] + R * np.cos(a), c[1] + 0.52 * R * np.sin(a)))
    # the scalloped rim, between the ribs
    n = 5
    for i in range(n * 6 + 1):
        t = i / (n * 6)
        x = c[0] - R + 2 * R * t
        sc = abs(np.sin(np.pi * t * n))
        pts.append((x, c[1] - 0.16 * R - 0.10 * R * sc))
    pts = pts[:24] + pts[24:][::-1]
    fr.poly(pts, col, axis=((c[0], c[1] - 0.2 * R), (c[0], c[1] + 0.5 * R)), w0=R, w1=R * 0.6, gloss=0.25)
    # ribs, catching the lamp
    for a in (0.35, 0.8, 1.25):
        p0 = (c[0] + R * 0.98 * np.cos(np.pi * a / 1.6), c[1] - 0.12 * R)
        fr.line([(c[0], c[1] + 0.5 * R), p0], 0.35, col * 1.25, alpha=0.5)
    fr.line([(c[0], c[1] + 0.55 * R), (c[0], c[1] + 0.75 * R)], 0.5, hexc('#2a2430'))
    fr.line([(c[0], c[1] - 0.1 * R), hand], 0.45, hexc('#2a2430'), alpha=0.9)


def draw_dog(fr, pose, H, p, origin, mode='trot', look=None):
    """A small white dog with a brown ear and a wagging tail, trotting (diagonal pairs together) or sitting. look
    (a dict of body, ear and chest colours, and short for short legs) gives another dog."""
    k = H / 19.0
    of, ou, orr = origin
    white, brown = hexc('#e4dcd4'), hexc('#8a5a3c')
    if look:
        white, brown = hexc(look['body']), hexc(look['ear'])

    def S3(f, u, r):
        return pose.s(f + of, u + ou, r + orr)[0]
    if mode == 'sit':
        fr.ellipse(S3(-0.6 * k, 1.6 * k, 0), 1.9 * k, 1.6 * k, white)
        fr.capsule(S3(0.6 * k, 1.8 * k, 0), S3(0.9 * k, 3.6 * k, 0), 1.1 * k, 1.0 * k, white)
        fr.capsule(S3(0.9 * k, 2.4 * k, 0.5 * k), S3(1.0 * k, 0.2 * k, 0.5 * k), 0.38 * k, 0.32 * k, white)
        hc = S3(1.4 * k, 4.6 * k, 0)
        fr.ellipse(hc, 1.25 * k, 1.1 * k, white)
        fr.ellipse(S3(2.4 * k, 4.3 * k, 0), 0.6 * k, 0.45 * k, white * 0.95)
        fr.ellipse(S3(0.9 * k, 4.9 * k, 0.4 * k), 0.5 * k, 0.9 * k, brown, rot=0.4)
        wag = 0.6 * np.sin(2 * np.pi * p * 2)
        fr.capsule(S3(-2.2 * k, 1.2 * k, 0), S3(-3.0 * k, 1.0 * k + wag * k, 0), 0.4 * k, 0.3 * k, white)
        return S3(1.2 * k, 3.7 * k, 0)
    bob = 0.25 * k * abs(np.sin(2 * np.pi * p * 2))
    sh = (1.6 * k, 3.0 * k + bob)
    hp = (-1.6 * k, 3.0 * k + bob)
    legs = []
    for leg, (base, ph) in {'LF': (sh, 0.0), 'RH': (hp, 0.0), 'RF': (sh, 0.5), 'LH': (hp, 0.5)}.items():
        q = (p * 2 + ph) % 1.0
        sw = 1.1 * k * np.cos(2 * np.pi * q)
        lift = 0.6 * k * max(0.0, np.sin(2 * np.pi * q))
        r = (-0.55 if leg[0] == 'L' else 0.55) * k
        legs.append((r, base, (base[0] + sw, lift)))
    legs.sort(key=lambda t: pose.s(0, 0, t[0])[1])
    far = [l_ for l_ in legs if l_[0] < 0] if pose.Rt[2] >= 0 else [l_ for l_ in legs if l_[0] > 0]
    near = [l_ for l_ in legs if l_ not in far]
    for r, base, foot in far:
        fr.capsule(S3(base[0], base[1] - 0.4 * k, r), S3(foot[0], foot[1] + 0.2 * k, r), 0.36 * k, 0.3 * k, white * 0.8)
    fr.capsule(S3(hp[0], hp[1], 0), S3(sh[0], sh[1], 0), 1.25 * k, 1.15 * k, white)
    for r, base, foot in near:
        fr.capsule(S3(base[0], base[1] - 0.4 * k, r), S3(foot[0], foot[1] + 0.2 * k, r), 0.38 * k, 0.32 * k, white)
    hc = S3(sh[0] + 1.0 * k, sh[1] + 1.5 * k + 0.15 * k * np.sin(2 * np.pi * p * 2), 0)
    fr.ellipse(hc, 1.15 * k, 1.0 * k, white)
    fr.ellipse(S3(sh[0] + 2.0 * k, sh[1] + 1.2 * k, 0), 0.6 * k, 0.42 * k, white * 0.95)
    ear = S3(sh[0] + 0.6 * k, sh[1] + 1.9 * k, 0.45 * k)
    fr.ellipse(ear, 0.45 * k, 0.85 * k, brown, rot=0.5 + 0.25 * np.sin(2 * np.pi * p * 2))
    wag = 0.7 * np.sin(2 * np.pi * p * 4)
    fr.capsule(S3(hp[0] - 0.8 * k, hp[1] + 0.6 * k, 0), S3(hp[0] - 1.3 * k, hp[1] + 2.0 * k, wag * k), 0.35 * k,
               0.25 * k, white)
    return S3(sh[0] + 0.5 * k, sh[1] + 0.9 * k, 0)


def draw_balloon(fr, hand, p, lag=(-0.9, 10.0), bob=0.6):
    """A red balloon on its string: it floats above and a little behind the hand, bobbing late (overlapping)."""
    col = hexc('#d8343c')
    bx = hand[0] + lag[0] + 0.5 * np.sin(2 * np.pi * p - 1.2)
    by = hand[1] + lag[1] + bob * np.sin(2 * np.pi * p - 1.8)
    mid = ((hand[0] + bx) / 2 + 0.6 * np.sin(2 * np.pi * p - 0.6), (hand[1] + by) / 2)
    fr.line([hand, mid, (bx, by - 1.9)], 0.3, hexc('#d8d0d8'), alpha=0.8)
    fr.ellipse((bx, by), 1.65, 1.95, col, gloss=0.9, emissive=0.15)
    fr.ellipse((bx + 0.0, by - 2.05), 0.35, 0.3, col * 0.8)


def person_frames(name, yaw, mode, n, fps=WALK_FPS):
    """n frames of a walker: mode 'walk' (a cycle of two steps), 'look' (standing at the rail, facing the river)."""
    sp = WALKERS[name]
    H = sp['H']
    out = []
    for i in range(n):
        p = i / n
        pose = Pose(yaw)
        w, h = 36, 40
        ax, ay = 18, 33
        fr = Frame(w, h, ax, ay)
        pm = mode
        if mode == 'look':
            pm = 'point' if (name == 'pair' and i in (1, 2)) else 'breathe'
        if name == 'pair':
            # the child walks on the mother's right, nearer the river, holding her hand
            ch = sp['child']
            cs = dict(sp, **{k: v for k, v in ch.items() if k != 'balloon'})
            cs.update(stride=sp['stride'], bob=0.75, arm=0.5, lean=0.06, coat_hem=0.26, build=1.0, scarf=None)
            cr = 0.42 * H
            # who is nearer the viewer is drawn last
            child_first = Pose(yaw).s(0, 0, cr)[1] < Pose(yaw).s(0, 0, 0)[1]
            cmode = 'walk' if mode == 'walk' else ('hop' if i in (1, 2) else 'breathe')

            def draw_child():
                hands, _ = draw_person(fr, pose, cs, ch['H'], (p + 0.08) % 1.0, cmode, origin=(0.6, 0.0, cr),
                                       hand_out=('L', 0.75, 0.1))
                draw_balloon(fr, hands['R'][0], p, lag=(-1.2 if yaw > 0 else 1.2, 9.5),
                             bob=0.9 if cmode == 'hop' else 0.6)
                return hands
            if child_first:
                chands = draw_child()
            mh, _ = draw_person(fr, pose, sp, H, p, pm, hand_out=('R', -0.05, 0.35) if pm != 'point' else None)
            if not child_first:
                chands = draw_child()
            # the held hands
            fr.line([mh['R'][0], chands['L'][0]], 0.7, hexc(sp['skin']) * 0.7, alpha=0.9)
        elif name == 'dogwalk' or sp.get('dog'):
            dog_r = 0.55 * H
            dog_first = Pose(yaw).s(0, 0, dog_r)[1] < Pose(yaw).s(0, 0, 0)[1]
            dmode = 'sit' if mode == 'look' else 'trot'
            look = sp.get('dog') if isinstance(sp.get('dog'), dict) else None

            def draw_d():
                return draw_dog(fr, pose, H, p, origin=(0.30 * H if mode == 'walk' else 0.2 * H, 0.0, dog_r),
                                mode=dmode, look=look)
            collar = draw_d() if dog_first else None
            hands, _ = draw_person(fr, pose, sp, H, p, pm, hand_out=('R', 0.25, 0.5))
            if not dog_first:
                collar = draw_d()
            hand = hands['R'][0]
            mid = ((hand[0] + collar[0]) / 2, (hand[1] + collar[1]) / 2 - (0.4 if mode == 'look' else 0.9))
            fr.line([hand, mid, collar], 0.38, hexc('#c0303a'), alpha=0.95)
        elif name == 'brolly':
            pose2 = pose
            hands, _ = draw_person(fr, pose2, sp, H, p, pm)
            draw_umbrella(fr, pose2, sp, H, hands['R'][0], tilt=0.6 if mode == 'look' else 0.0)
        else:
            draw_person(fr, pose, sp, H, p, pm)
        rgb, a = fr.done()
        out.append((rgb, a, ax, ay))
    return out


# ------------------------------------------------------------------------------------------------
# the cat
# ------------------------------------------------------------------------------------------------
# under its lamp on the river wall: the lamp is a little inland (to the cat's left) and above; Pudong to its right.
# A grey tabby with a white bib and socks, dark in the night like everything on the promenade, and lit warm only on
# the lamp's side (a daylight ginger would be the brightest, most saturated thing there); a dark silhouette on the
# pale wall, with tall ears and its tail up, reads as a cat even this small.
CAT_LIGHT = Light(amb='#3c3650', key='#ffc884', key_dir=(-0.55, 0.75, 0.35), fill='#6c6690',
                  fill_dir=(0.9, 0.1, 0.3), rim='#b07ab4', rim_dir=(0.9, 0.35, -0.4))
GINGER, GINGER_D, CREAM = hexc('#787080'), hexc('#3a3442'), hexc('#d8d0c6')    # (the names are the cat's parts)


def _tail(fr, S3, base, angles, seg, r0, r1, col, ring=None):
    pts = [base]
    a = 0.0
    for i, da in enumerate(angles):
        a = da
        f, u = pts[-1]
        pts.append((f + seg * np.cos(a), u + seg * np.sin(a)))
    n = len(pts) - 1
    for i in range(n):
        c = col if (ring is None or i % 2 == 0) else ring
        fr.capsule(S3(*pts[i]), S3(*pts[i + 1]), r0 + (r1 - r0) * i / n, r0 + (r1 - r0) * (i + 1) / n, c)
    return pts


def draw_cat(fr, pose, P, pal=None):
    """One cat pose. P: dict with 'kind' ('stand' or 'sit'), joint values and the tail's angles. pal (body, dark,
    bib colours) gives another cat."""
    global GINGER, GINGER_D, CREAM
    if pal is not None:
        keep = (GINGER, GINGER_D, CREAM)
        GINGER, GINGER_D, CREAM = pal
        try:
            return draw_cat(fr, pose, P)
        finally:
            GINGER, GINGER_D, CREAM = keep

    def S3(f, u, r=0.0):
        return pose.s(f, u, r)[0]
    near = 1.0 if pose.Rt[2] >= 0 else -1.0     # which side of the cat faces the viewer
    eyes = P.get('eyes', 0)
    after = []
    if P['kind'] == 'sit':
        lean = P.get('lean', 0.0)
        # the tail: from the rump it curls round on the ground and lies along the near side to the front paws;
        # the part behind the cat first, the part in front of it after
        tail = [(f, u, r * near) for f, u, r in P['tail']]
        n_t = len(tail) - 1
        segs = [(tail[i], tail[i + 1], 1.1 - 0.4 * i / n_t, 1.1 - 0.4 * (i + 1) / n_t,
                 GINGER_D * 1.1 if i >= n_t - 2 else (GINGER if i % 2 == 0 else GINGER * 0.82)) for i in range(n_t)]
        for a_, b_, r0, r1, c in segs:
            if (a_[2] + b_[2]) / 2 * near < 1.2:
                fr.capsule(S3(*a_), S3(*b_), r0 * 1.15, r1 * 1.15, c)
        fr.ellipse(S3(-2.0, 3.5, 0.9 * near), 4.1, 3.5, GINGER)                     # the haunch
        fr.ellipse(S3(-0.6, 4.6, 1.4 * near), 1.4, 1.1, GINGER_D * 1.05, rot=0.5)   # a stripe on the hip
        # chest and front legs
        fr.capsule(S3(-0.6, 4.2), S3(1.4 + lean, 8.8), 3.0, 2.5, GINGER)
        fr.ellipse(S3(2.6 + lean, 6.2, 0.6 * near), 1.2, 1.9, CREAM, rot=-0.25)     # the white bib
        for r, sh in ((-0.7, 0.92), (0.7, 1.0)):
            if r > 0 and P.get('paw') is not None:
                # the near front paw raised to the face (grooming): drawn after the head, it is in front of it
                pf, pu = P['paw']
                el = (5.0, 5.6)

                def raised(r=r, sh=sh, pf=pf, pu=pu, el=el):
                    fr.capsule(S3(1.8 + lean * 0.6, 6.4, r * near), S3(*el, r * near), 0.75, 0.68, GINGER_D * 1.35)
                    fr.capsule(S3(*el, r * near), S3(pf, pu, r * near), 0.68, 0.62, GINGER_D * 1.45)
                    fr.ellipse(S3(pf + 0.25, pu + 0.15, r * near), 0.8, 0.65, CREAM * sh)
                after.append(raised)
                continue
            fr.capsule(S3(1.8 + lean * 0.6, 6.4, r * near), S3(2.3, 0.6, r * near), 0.75, 0.62, GINGER * sh)
            fr.ellipse(S3(2.6, 0.45, r * near), 0.85, 0.5, CREAM * sh)
        fr.ellipse(S3(1.4, 0.5, 1.4 * near), 0.9, 0.5, CREAM)                       # a hind paw in front
        for a_, b_, r0, r1, c in segs:
            if (a_[2] + b_[2]) / 2 * near >= 1.2:
                fr.capsule(S3(*a_), S3(*b_), r0 * 1.15, r1 * 1.15, c)
        head_c = (2.4 + lean * 1.3 + P.get('head_f', 0.0), 11.6 + P.get('head_u', 0.0))
    else:
        hip = (-4.6, 6.4 + P.get('hip_du', 0.0))
        sh = (4.2, 6.6 + P.get('sh_du', 0.0))
        legs = P['legs']   # {name: (foot f, foot u)}
        order = sorted(legs.items(), key=lambda kv: (1 if kv[0][0] == ('L' if near > 0 else 'R') else 0))
        far = [kv for kv in order if kv[0][0] == ('L' if near > 0 else 'R')]
        nearl = [kv for kv in order if kv not in far]

        def leg(name, foot, shade):
            r = (-0.9 if name[0] == 'L' else 0.9)
            base = sh if name[1] == 'F' else hip
            if name[1] == 'F':
                knee = ik2((base[0] + 0.3, base[1] - 0.8), (foot[0], foot[1] + 0.5), 3.0, 3.1, bend=-1.0)
            else:
                knee = ik2((base[0], base[1] - 0.4), (foot[0] - 0.3, foot[1] + 0.9), 3.1, 3.5, bend=1.0)
            k = GINGER * shade
            b0 = (base[0] + (0.3 if name[1] == 'F' else 0.0), base[1] - 0.6)
            fr.capsule(S3(*b0, r), S3(*knee, r), 1.0 if name[1] == 'F' else 1.35, 0.7, k)
            fr.capsule(S3(*knee, r), S3(foot[0], foot[1] + 0.45, r), 0.7, 0.6, k)
            fr.ellipse(S3(foot[0] + 0.35, foot[1] + 0.4, r), 0.85, 0.45, CREAM * shade)
        for name, foot in far:
            leg(name, foot, 0.78)
        _tail(fr, S3, (hip[0] - 1.6, hip[1] + 0.8), P['tail'], 1.75, 0.95, 0.55, GINGER, ring=GINGER_D)
        fr.capsule(S3(*hip), S3(*sh), 3.3, 2.8, GINGER)
        for i, f_ in enumerate((-2.6, -0.4, 1.8)):
            fr.ellipse(S3(f_, hip[1] + 2.3 + (sh[1] - hip[1]) * (f_ + 4.6) / 8.8, 0.8 * near), 0.55, 1.5,
                       GINGER_D, rot=0.15)
        fr.ellipse(S3(sh[0] + 1.0, sh[1] - 1.0, 0.8 * near), 1.2, 1.7, CREAM)
        for name, foot in nearl:
            leg(name, foot, 1.0)
        head_c = (sh[0] + 2.6 + P.get('head_f', 0.0), sh[1] + 2.9 + P.get('head_u', 0.0))
    # the head: round, with a small muzzle, two ears, and (when it looks at us) two eyes catching the lamp
    hy = P.get('head_yaw', 0.0)       # 0 = facing where the body faces, 1 = turned to the viewer
    hc = S3(*head_c)
    fr.capsule(S3(head_c[0] - 2.0, head_c[1] - 2.6), hc, 2.4, 2.4, GINGER, flat=0.6)
    fr.ellipse(hc, 3.6, 3.2, GINGER)
    # ears: on profile, one in front of the other; turned to us, one each side
    tw = P.get('ear_twitch', 0.0)
    for side in (-1, 1):
        off_x = (1 - hy) * (0.2 + 1.0 * (side + 1) / 2 - 0.9) + hy * side * 1.75
        ex, ey = hc[0] + off_x, hc[1] + 2.3
        lean_e = side * 0.35 * hy + (tw if side == 1 else 0.0)
        tip = (ex + lean_e + (0.3 if hy < 0.5 else 0.0), ey + 3.4 - (abs(tw) * 0.9 if side == 1 else 0))
        sh_ = 0.85 if (side == -1 and hy < 0.5) else 1.0
        fr.poly([(ex - 1.35, ey - 0.7), (ex + 1.4, ey - 0.7), tip], GINGER * sh_, normal=(0.2, 0.5, 0.8))
        fr.poly([(ex - 0.5, ey - 0.1), (ex + 0.6, ey - 0.1), (tip[0], tip[1] - 0.8)], hexc('#b8807c') * sh_,
                normal=(0, 0.3, 1))
    mx = hc[0] + (1 - hy) * 2.4
    fr.ellipse((mx, hc[1] - 1.1), 1.5 if hy > 0.5 else 1.3, 1.05, CREAM)
    if hy < 0.5:
        # in profile: the eye catches the lamp, a little dark nose at the muzzle's tip
        if eyes:
            fr.ellipse((hc[0] + 1.7, hc[1] + 0.5), 0.5, 0.46, hexc('#f0e07a'), emissive=0.9)
        else:
            fr.line([(hc[0] + 1.3, hc[1] + 0.45), (hc[0] + 2.1, hc[1] + 0.45)], 0.3, GINGER_D)
        fr.ellipse((mx + 1.25, hc[1] - 0.8), 0.32, 0.26, hexc('#b8606a'))
    else:
        fr.ellipse((hc[0], hc[1] + 1.55), 0.9, 0.38, GINGER_D)
        if eyes:
            for side in (-1, 1):
                fr.ellipse((hc[0] + side * 1.3, hc[1] + 0.4), 0.55, 0.55, hexc('#f2e27c'), emissive=0.95)
        else:
            for side in (-1, 1):
                fr.line([(hc[0] + side * 1.15 - 0.45, hc[1] + 0.3), (hc[0] + side * 1.15 + 0.45, hc[1] + 0.3)],
                        0.32, GINGER_D)
        fr.ellipse((hc[0], hc[1] - 0.55), 0.32, 0.25, hexc('#c7707a'))
    for f_ in after:
        f_()


_CUR_PAL = None      # the palette cat_frames() is drawing in (None: the grey tabby)


def _cat_frame(P, yaw=0.0):
    fr = Frame(34, 28, 13, 24, light=CAT_LIGHT)
    draw_cat(fr, Pose(yaw), P, pal=_CUR_PAL)
    rgb, a = fr.done()
    return (rgb, a, 13, 24)


def sit_tail(k):
    """The tail, as 3D points (f, u, r): out of the rump and up behind the cat in an S, its tip curled over; k (-1 to
    1) swishes it back and forth, the tip most (about 7 px from one side to the other at scale 1), the base hardly."""
    k = float(np.clip(k, -1, 1))
    return [(-4.6, 1.5, -0.2), (-6.3, 2.6, -0.3), (-7.1 + 0.3 * k, 4.6, -0.3), (-6.8 + 0.9 * k, 7.0, -0.3),
            (-5.9 + 1.9 * k, 9.1, -0.2), (-4.8 + 3.0 * k, 10.6, -0.2), (-3.7 + 3.6 * k, 11.1 - 0.4 * abs(k), -0.1)]


def cat_frames_pal(pal):
    """The tabby's cycles drawn in another cat's colours (body, dark, bib)."""
    global _CUR_PAL
    _CUR_PAL = pal
    try:
        return cat_frames()
    finally:
        _CUR_PAL = None


def cat_frames():
    out = {}
    # sitting, facing the river: the tail swishes slowly from one side to the other and back; an ear twitches once
    ks = [-0.9, -0.55, 0.0, 0.55, 0.9, 1.0, 0.6, 0.0, -0.6, -1.0]
    out['catSit'] = [_cat_frame(dict(kind='sit', tail=sit_tail(k), ear_twitch=(-0.7 if i == 4 else 0.0),
                                     head_u=0.12 * np.sin(i / 10 * 2 * np.pi), eyes=1)) for i, k in enumerate(ks)]
    # it turns its head to us, blinks slowly, and turns back
    hys = [0.55, 1.0, 1.0, 0.55]
    out['catLook'] = [_cat_frame(dict(kind='sit', tail=sit_tail(0.1), head_yaw=h, eyes=(0 if i == 2 else 1),
                                      head_u=0.25 * (h > 0.9)), yaw=0.0) for i, h in enumerate(hys)]
    # grooming: a paw up to the mouth, a lick or two (the head dips to it), then a wipe over the ear
    groom = [dict(paw=(7.0, 8.4), head_f=0.9, head_u=-1.0), dict(paw=(7.2, 8.9), head_f=0.2, head_u=0.1),
             dict(paw=(7.0, 8.4), head_f=1.0, head_u=-1.1), dict(paw=(4.8, 13.4), head_f=-0.2, head_u=-0.3)]
    out['catGroom'] = [_cat_frame(dict(kind='sit', tail=sit_tail(0.0), eyes=0, **g_)) for g_ in groom]
    # walking (profile): a lateral walk, each foot down for 60% of the cycle; the head nods a little, the tail is
    # up in a question mark and sways late
    S = 7.0
    walk = []
    for i in range(6):
        p = i / 6
        legs = {}
        for name, ph, base in (('LH', 0.0, -4.4), ('LF', 0.25, 4.6), ('RH', 0.5, -4.4), ('RF', 0.75, 4.6)):
            q = (p + ph) % 1.0
            if q < 0.6:
                f = base + S / 2 - S * q / 0.6
                u = 0.0
            else:
                t = (q - 0.6) / 0.4
                f = base - S / 2 + S * (3 * t * t - 2 * t ** 3)
                u = 1.1 * np.sin(np.pi * t)
            legs[name] = (f, u)
        sway = 0.18 * np.sin(2 * np.pi * p - 0.9)
        tail = [1.45, 1.55, 1.6 + sway, 1.4 + sway * 1.5, 0.9 + sway * 2, 0.3 + sway * 2]
        walk.append(_cat_frame(dict(kind='stand', legs=legs, tail=tail, hip_du=0.25 * np.cos(4 * np.pi * p),
                                    sh_du=0.25 * np.cos(4 * np.pi * p + 1.2),
                                    head_u=0.2 * np.cos(4 * np.pi * p + 2.0), eyes=1)))
    out['catWalk'] = walk
    stand_legs = {'LH': (-4.2, 0.0), 'RH': (-5.0, 0.0), 'LF': (4.9, 0.0), 'RF': (4.1, 0.0)}
    up_tail = [1.45, 1.55, 1.6, 1.4, 0.9, 0.3]
    # the stretch: front legs reach out and the chest goes down, tail high; then the back legs, one after the other
    st = []
    st.append(_cat_frame(dict(kind='stand', legs=stand_legs, tail=up_tail, eyes=1)))
    st.append(_cat_frame(dict(kind='stand', legs={'LH': (-4.2, 0), 'RH': (-5.0, 0), 'LF': (6.6, 0), 'RF': (5.8, 0)},
                              tail=[1.3, 1.4, 1.5, 1.4, 1.1, 0.6], sh_du=-1.6, hip_du=0.2, head_u=-1.6, head_f=0.8)))
    st.append(_cat_frame(dict(kind='stand', legs={'LH': (-4.0, 0), 'RH': (-4.8, 0), 'LF': (7.4, 0), 'RF': (6.8, 0)},
                              tail=[1.2, 1.3, 1.45, 1.5, 1.3, 1.0], sh_du=-2.6, hip_du=0.5, head_u=-2.6, head_f=1.2)))
    st.append(_cat_frame(dict(kind='stand', legs={'LH': (-6.6, 0.3), 'RH': (-5.0, 0), 'LF': (4.9, 0), 'RF': (4.1, 0)},
                              tail=[1.6, 1.7, 1.6, 1.3, 0.8, 0.2], sh_du=0.3, hip_du=-0.5, head_u=0.5, eyes=0)))
    st.append(_cat_frame(dict(kind='stand', legs=stand_legs, tail=up_tail, eyes=1)))
    out['catStretch'] = st
    # settling: from standing to sitting
    out['catSettle'] = [
        _cat_frame(dict(kind='stand', legs=stand_legs, tail=[1.3, 1.2, 0.9, 0.5, 0.2, 0.0], hip_du=-1.2, eyes=1)),
        _cat_frame(dict(kind='stand', legs={'LH': (-3.4, 0), 'RH': (-4.0, 0), 'LF': (4.6, 0), 'RF': (3.9, 0)},
                        tail=[2.6, 2.9, 3.1, -0.1, 0.1, 0.3], hip_du=-2.6, sh_du=0.6, head_u=0.6, eyes=1)),
        _cat_frame(dict(kind='sit', tail=sit_tail(0.3), eyes=1)),
    ]
    return out


# ------------------------------------------------------------------------------------------------
# birds and the aircraft
# ------------------------------------------------------------------------------------------------
# night herons over the river, lit from below by the city: pale, pinkish undersides, dark backs
BIRD_LIGHT = Light(amb='#2c2846', key='#e8c0c8', key_dir=(0.1, -0.9, 0.4), fill='#6a6c9a', fill_dir=(0, 0.6, 0.6))
FLOCK = [(0, 0, 0.0), (-12, -5, 0.3), (-23, -9, 0.55), (-11, 7, 0.8), (-22, 5, 0.12)]


def bird(fr, c, ph, size=1.0):
    """One night heron, seen from below as it passes: a small pale body with its head forward (the way it flies),
    two wings in an M that beat, the outer wing a little behind the inner (it bends at the wrist)."""
    k = size
    col = hexc('#c4b2c2')

    def ang(q):
        return 0.95 * np.cos(2 * np.pi * q)            # +up, -down
    a_in, a_out = ang(ph), ang(ph - 0.14)
    for side in (-1, 1):
        sh = (c[0] + side * 0.5 * k, c[1] + 0.1 * k)
        el = (c[0] + side * 2.3 * k, c[1] + 0.3 * k + 1.9 * k * np.sin(a_in))
        tip = (el[0] + side * 2.3 * k, el[1] + 2.1 * k * np.sin(a_out) - 0.3 * k)
        shade = 0.85 if side < 0 else 1.0
        fr.capsule(sh, el, 0.62 * k, 0.5 * k, col * shade)
        fr.capsule(el, tip, 0.5 * k, 0.2 * k, col * shade)
    fr.ellipse((c[0] - 0.1 * k, c[1] - 0.1 * k), 1.5 * k, 0.75 * k, col * 1.05)
    fr.capsule((c[0] + 1.1 * k, c[1] + 0.1 * k), (c[0] + 2.4 * k, c[1] + 0.35 * k), 0.45 * k, 0.4 * k, col)
    fr.capsule((c[0] + 2.4 * k, c[1] + 0.35 * k), (c[0] + 3.3 * k, c[1] + 0.2 * k), 0.18 * k, 0.1 * k,
               hexc('#d0a860'))
    fr.capsule((c[0] - 1.4 * k, c[1] - 0.1 * k), (c[0] - 2.6 * k, c[1] - 0.2 * k), 0.25 * k, 0.15 * k, col * 0.8)


def flock_frames():
    out = []
    for i in range(4):
        fr = Frame(44, 34, 33, 17, light=BIRD_LIGHT)
        for (dx, dy, ph) in FLOCK:
            bird(fr, (dx + 0.6 * np.sin(2 * np.pi * (i / 4 + ph)), dy), i / 4 + ph, size=1.0)
        rgb, a = fr.done()
        out.append((rgb, a, 33, 17))
    return out


def plane_frames():
    out = []
    for on in (1, 0):
        fr = Frame(9, 9, 4, 4)
        if on:
            fr.glow((0.0, 0.0), 2.6, hexc('#ff6a5a') * 0.9, k=0.7)
            fr.ellipse((0.0, 0.0), 0.7, 0.7, hexc('#ffd0c8'), emissive=1.0)
        else:
            fr.ellipse((0.0, 0.0), 0.55, 0.55, hexc('#5a3440'), emissive=1.0)
        rgb, a = fr.done()
        out.append((rgb, a, 4, 4))
    return out


# ------------------------------------------------------------------------------------------------
# boats, in profile (the river runs away from the camera, so a boat crossing it shows its side)
# ------------------------------------------------------------------------------------------------
BOAT_LIGHT = Light(amb='#2e2c3c', key='#857a7e', key_dir=(0.3, 0.8, 0.5), fill='#3c3048', fill_dir=(1, 0.2, 0.3),
                   rim='#806080', rim_dir=(1, 0.3, -0.3))
BOAT_PX_M = 4.0   # sprite pixels a metre at scale 1


def _wake(fr, x_stern, x_bow, k, run, ph):
    """Foam at the waterline: a bow wave and a trailing wake (only when under way)."""
    foam = hexc('#b8b4d8')
    if not run:
        fr.line([(x_stern + 2, 0.2), (x_bow - 2, 0.2)], 0.8, foam * 0.6, alpha=0.35)
        return
    for j in range(3):
        y = 0.25 + 0.25 * j
        fr.line([(x_bow - 1.5 - j * 1.2, y + 0.6), (x_bow + 1.2 + 0.4 * np.sin(ph * 6 + j), y)], 0.7, foam,
                alpha=0.55 - 0.12 * j)
    n = 7
    for j in range(n):
        xa = x_stern - 2 - j * k * 3.2 - (ph * 3.0 % 3.2)
        L = (6 - j * 0.6) * k
        fr.line([(xa, 0.35 + 0.15 * (j % 2)), (xa - L, 0.35 + 0.15 * (j % 2))], 0.7 - 0.06 * j, foam,
                alpha=max(0.06, 0.45 - 0.06 * j))


def ferry_frames():
    """A double-ended ferry (it never turns: it goes back stern first): a dark hull with a pale band, two decks of
    warm windows, a wheelhouse on top in the middle, a short mast with a white light."""
    k = BOAT_PX_M
    L = 36 * k
    out = []
    for run in (1, 0):
        for i in range(2):
            fr = Frame(int(L + 40), 62, int(L / 2 + 20), 54, light=BOAT_LIGHT)
            dy = 0.35 if i else 0.0
            x0, x1 = -L / 2, L / 2
            hull = [(x0 + 4, dy), (x1 - 4, dy), (x1 + 2, 2.6 * k * 0.9 + dy), (x0 - 2, 2.6 * k * 0.9 + dy)]
            fr.poly(hull, hexc('#22263a'), normal=(0.1, -0.2, 1))
            fr.poly([(x0 - 1.4, 2.0 * k + dy), (x1 + 1.4, 2.0 * k + dy), (x1 + 2, 2.35 * k + dy),
                     (x0 - 2, 2.35 * k + dy)], hexc('#9a94a8'), normal=(0, 0.3, 1))
            # the decks
            d1 = [(x0 + 3 * k, 2.35 * k + dy), (x1 - 3 * k, 2.35 * k + dy), (x1 - 3.6 * k, 4.9 * k + dy),
                  (x0 + 3.6 * k, 4.9 * k + dy)]
            fr.poly(d1, hexc('#aaa2a8'), normal=(0.1, 0.3, 1))
            d2 = [(x0 + 7 * k, 4.9 * k + dy), (x1 - 7 * k, 4.9 * k + dy), (x1 - 7.6 * k, 7.0 * k + dy),
                  (x0 + 7.6 * k, 7.0 * k + dy)]
            fr.poly(d2, hexc('#a49ca4'), normal=(0.1, 0.3, 1))
            fr.poly([(x0 + 2.6 * k, 4.75 * k + dy), (x1 - 2.6 * k, 4.75 * k + dy), (x1 - 2.6 * k, 5.05 * k + dy),
                     (x0 + 2.6 * k, 5.05 * k + dy)], hexc('#8a8298'), normal=(0, 1, 0.5))
            wh = [(-3.2 * k, 7.0 * k + dy), (3.2 * k, 7.0 * k + dy), (2.8 * k, 9.0 * k + dy), (-2.8 * k, 9.0 * k + dy)]
            fr.poly(wh, hexc('#b4acb2'), normal=(0.1, 0.3, 1))
            # windows: a warm row on each deck, a few dark, glowing a little into the night
            rng = np.random.default_rng(5)
            for (ya, yb, xa, xb, cw) in ((2.9, 4.3, x0 + 4.2 * k, x1 - 4.2 * k, '#ffcf86'),
                                         (5.3, 6.5, x0 + 8.3 * k, x1 - 8.3 * k, '#ffe2b0')):
                x = xa
                while x < xb - 1.5 * k:
                    w = 1.35 * k
                    lit = rng.random() > 0.18
                    col = hexc(cw) * rng.uniform(0.7, 1.0) if lit else hexc('#4a4458')
                    fr.poly([(x, ya * k + dy), (x + w, ya * k + dy), (x + w, yb * k + dy), (x, yb * k + dy)], col,
                            emissive=1.0 if lit else 0.0, normal=(0, 0, 1))
                    x += w + 0.55 * k
            fr.poly([(-2.4 * k, 7.6 * k + dy), (2.4 * k, 7.6 * k + dy), (2.4 * k, 8.5 * k + dy),
                     (-2.4 * k, 8.5 * k + dy)], hexc('#ffe6b8'), emissive=0.85)
            fr.line([(0, 9.0 * k + dy), (0, 11.2 * k + dy)], 0.5, hexc('#3a3448'))
            fr.glow((0, 11.3 * k + dy), 1.4, hexc('#fff4e0'), k=0.9)
            for xg in np.linspace(x0 + 6 * k, x1 - 6 * k, 5):
                fr.glow((xg, 3.6 * k + dy), 3.2, hexc('#ffb860') * 0.35, k=0.5)
            _wake(fr, x0, x1, 1.0, run, i * 0.5)
            rgb, a = fr.done()
            out.append((rgb, a, int(L / 2 + 20), 54))
    return out[:2], out[2:]


def tour_frames():
    """A small tour boat: a red-lacquered hull, a cabin of big warm windows under a roof whose ends lift, and red
    lanterns hung under the eaves and along a line to the bow, each with its glow."""
    k = BOAT_PX_M
    L = 26 * k
    out = []
    for i in range(2):
        fr = Frame(int(L + 40), 48, int(L / 2 + 20), 40, light=BOAT_LIGHT)
        dy = 0.3 if i else 0.0
        x0, x1 = -L / 2, L / 2
        hull = [(x0 + 1.5 * k, dy), (x1 - 3.5 * k, dy), (x1 + 0.8 * k, 2.6 * k + dy), (x0 - 0.4 * k, 2.4 * k + dy)]
        fr.poly(hull, hexc('#3a1e2a'), normal=(0.1, -0.2, 1))
        fr.poly([(x0 - 0.3 * k, 1.8 * k + dy), (x1 + 0.5 * k, 2.0 * k + dy), (x1 + 0.8 * k, 2.6 * k + dy),
                 (x0 - 0.4 * k, 2.4 * k + dy)], hexc('#a8323a'), normal=(0, 0.3, 1))
        cab = [(x0 + 2.5 * k, 2.4 * k + dy), (x1 - 4.5 * k, 2.4 * k + dy), (x1 - 4.5 * k, 5.6 * k + dy),
               (x0 + 2.5 * k, 5.6 * k + dy)]
        fr.poly(cab, hexc('#5a3a38'), normal=(0, 0.2, 1))
        x = x0 + 3.2 * k
        while x < x1 - 5.4 * k:
            w = 1.9 * k
            fr.poly([(x, 3.0 * k + dy), (x + w, 3.0 * k + dy), (x + w, 5.0 * k + dy), (x, 5.0 * k + dy)],
                    hexc('#ffd28e'), emissive=1.0, normal=(0, 0, 1))
            x += w + 0.45 * k
        # the roof, its ends lifting
        roof = []
        for t in np.linspace(0, 1, 16):
            xr = x0 + 1.2 * k + (x1 - x0 - 4.0 * k) * t
            lift = 0.9 * k * (2 * abs(t - 0.5)) ** 3
            roof.append((xr, 5.6 * k + lift + dy))
        top = [(xr, 6.4 * k + dy + 0.45 * k * (2 * abs(t - 0.5)) ** 3)
               for xr, t in zip([q[0] for q in roof], np.linspace(0, 1, 16))]
        fr.poly(roof + top[::-1], hexc('#2c4a4c'), normal=(0, 0.6, 0.8))
        fr.line(roof, 0.6, hexc('#d8b060'), alpha=0.8)
        # lanterns under the eaves, and on a line from the roof to the bow
        for xl in np.linspace(x0 + 2.6 * k, x1 - 5.6 * k, 6):
            yl = 5.0 * k + dy + 0.2 * np.sin(xl + i * 2)
            fr.glow((xl, yl), 2.6, hexc('#ff5a3a') * 0.55, k=0.55)
            fr.ellipse((xl, yl), 0.8, 1.0, hexc('#e8343a'), emissive=0.85)
        line = [(x1 - 3.6 * k, 6.3 * k + dy), (x1 + 0.6 * k, 2.8 * k + dy)]
        fr.line(line, 0.3, hexc('#3a2a30'), alpha=0.8)
        for t in (0.25, 0.55, 0.85):
            xl = line[0][0] + (line[1][0] - line[0][0]) * t
            yl = line[0][1] + (line[1][1] - line[0][1]) * t - 0.4
            fr.glow((xl, yl), 1.9, hexc('#ff7040') * 0.5, k=0.5)
            fr.ellipse((xl, yl), 0.6, 0.75, hexc('#f04a3a'), emissive=0.85)
        _wake(fr, x0, x1, 0.8, 1, i * 0.5)
        rgb, a = fr.done()
        out.append((rgb, a, int(L / 2 + 20), 40))
    return out


def barge_frames():
    """A low sand barge: a long black hull sitting deep, its cargo heaped under a dark cover, a small wheelhouse at
    the stern with one lit window and a white masthead light."""
    k = BOAT_PX_M
    L = 46 * k
    out = []
    for i in range(2):
        fr = Frame(int(L + 50), 42, int(L / 2 + 30), 36, light=BOAT_LIGHT)
        dy = 0.25 if i else 0.0
        x0, x1 = -L / 2, L / 2
        hull = [(x0 + 0.5 * k, dy), (x1 - 2 * k, dy), (x1 + 1.0 * k, 1.5 * k + dy), (x0, 1.4 * k + dy)]
        fr.poly(hull, hexc('#1c1a24'), normal=(0.1, -0.2, 1))
        fr.line([(x0, 1.4 * k + dy), (x1 + 1.0 * k, 1.5 * k + dy)], 0.7, hexc('#6a6478'), alpha=0.8)
        heap = []
        for t in np.linspace(0, 1, 18):
            xh = x0 + 6 * k + (x1 - x0 - 10 * k) * t
            heap.append((xh, 1.5 * k + dy + 1.6 * k * np.sin(np.pi * t) ** 0.6 + 0.25 * k * np.sin(t * 19)))
        fr.poly([(x0 + 6 * k, 1.5 * k + dy)] + heap + [(x1 - 4 * k, 1.5 * k + dy)], hexc('#5a5262'),
                axis=((0, 1.5 * k), (0, 3.2 * k)), w0=L / 2, w1=L / 2)
        wh = [(x0 + 0.8 * k, 1.4 * k + dy), (x0 + 5.2 * k, 1.4 * k + dy), (x0 + 5.0 * k, 4.6 * k + dy),
              (x0 + 1.0 * k, 4.6 * k + dy)]
        fr.poly(wh, hexc('#9a929a'), normal=(0.1, 0.3, 1))
        fr.poly([(x0 + 2.8 * k, 3.1 * k + dy), (x0 + 4.4 * k, 3.1 * k + dy), (x0 + 4.4 * k, 4.0 * k + dy),
                 (x0 + 2.8 * k, 4.0 * k + dy)], hexc('#ffd08a'), emissive=1.0)
        fr.glow((x0 + 3.6 * k, 3.5 * k + dy), 3.0, hexc('#ffb060') * 0.4, k=0.5)
        fr.line([(x0 + 3.0 * k, 4.6 * k + dy), (x0 + 3.0 * k, 7.0 * k + dy)], 0.45, hexc('#3a3448'))
        fr.glow((x0 + 3.0 * k, 7.1 * k + dy), 1.3, hexc('#fff4e0'), k=0.9)
        for xg in (x0 + 14 * k, x0 + 28 * k, x1 - 6 * k):
            fr.glow((xg, 1.9 * k + dy), 1.6, hexc('#ffc070') * 0.8, k=0.6)
        _wake(fr, x0, x1, 0.7, 1, i * 0.5)
        rgb, a = fr.done()
        out.append((rgb, a, int(L / 2 + 30), 36))
    return out
