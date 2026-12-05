"""The Shanghai painting's new small lives, as frames: the Yangtze finless porpoises (江豚) in the river, pigeons on
the river wall, sky lanterns (孔明灯), a second cat (cream, asleep in a loaf under her lamp), the grey tabby's jump
onto the bronze bull, the skewer seller fanning his grill and its smoke, and slow night clouds.

Every function returns frames as figures.py does: (rgb H x W x 3, alpha H x W, anchor x, anchor y), facing right,
the anchor at the ground point (a waterline for the porpoises, the grill for the smoke, the cloud's foot).
"""
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

import figures as FG
from rig import Frame, Pose, Light, hexc, PROM

# ------------------------------------------------------------------------------------------------
# helpers
# ------------------------------------------------------------------------------------------------
def over(top, bottom):
    """top over bottom, both (rgb, a) of one size, straight alpha."""
    r1, a1 = top
    r0, a0 = bottom
    a = a1 + a0 * (1 - a1)
    rgb = (r1 * a1[..., None] + r0 * a0[..., None] * (1 - a1[..., None])) / np.maximum(a, 1e-5)[..., None]
    return np.where(a[..., None] > 1e-5, rgb, 0).astype(np.float32), a.astype(np.float32)


def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


# ------------------------------------------------------------------------------------------------
# the finless porpoises
# ------------------------------------------------------------------------------------------------
# the river at night: a soft, even light (Pudong's rose and violet from across the water, the sky from above): matte
# skin, no gloss, so a porpoise reads as a little grey animal, not a silver fish
PORP_LIGHT = Light(amb='#5e5c6c', key='#8a8090', key_dir=(0.45, 0.7, 0.55), fill='#4e5470', fill_dir=(-0.3, 0.8, 0.45),
                   rim='#6e6890', rim_dir=(0.8, 0.3, -0.5))
GREY, GREY_D, BELLY = hexc('#5c606c'), hexc('#3e4049'), hexc('#a4a6b2')
FOAM = hexc('#d8d4f0')
WATER_TINT = hexc('#1c1a3a')
RING_FLAT = 0.17           # the rings' height to width, seen from the camera's height over the river
PORP_L = 24.0              # a porpoise's length at scale 1 (drawn at about the size it is shown: a little animal)


def _porpoise(fr, c, ang, L, calf=False, look=0.0, bend_k=1.0):
    """One finless porpoise (江豚) in profile, its centre at c, pitched by ang (radians, nose up > 0): a chunky matte
    slate-grey body bowed along its arc, a pale belly band from the chin to the tail stock, a big round domed head (a
    third of its length) with no beak, a small dark eye, a gentle upturned smile; no dorsal fin; small flippers; the
    flukes. At most a pixel of light on its forehead."""
    ca, sa = np.cos(ang), np.sin(ang)
    bend = 0.05 * 24.0 / L * bend_k      # the spine follows the arc: head and tail lower than the middle (a bow)

    def P(u, v):
        v = v - bend * u * u / 2
        return (c[0] + u * ca - v * sa, c[1] + u * sa + v * ca)
    R = L * (0.21 if calf else 0.19)

    def body(t):
        return 0.16 + 0.84 * np.sin(np.pi * np.clip(t * 0.92 + 0.04, 0, 1) ** 0.75) ** 0.65

    def rad(t):
        # the back: a thin tail stock, full behind the flippers, a soft dip behind the head, then the big round
        # dome of the head (its own circle, a third of the length), down to the blunt nose
        b = body(t) * (1 - 0.08 * np.exp(-((t - 0.6) / 0.05) ** 2))
        if t > 0.62:
            b = max(b * (1 - (t - 0.62) * 2.5), np.sqrt(max(0.0, 1 - ((t - 0.75) / 0.25) ** 2)) * 1.08)
        return R * b

    def low(t):
        # the underside: a fuller belly, the chin tucked under the dome
        b = body(t) * 0.9
        if t > 0.74:
            b = min(b, np.sqrt(max(0.0, 1 - ((t - 0.74) / 0.26) ** 2)) * 0.82)
        return R * b
    ts = np.linspace(0, 1, 48)
    top = [P(-L / 2 + L * t, rad(t)) for t in ts]
    bot = [P(-L / 2 + L * t, -low(t)) for t in ts]
    # the flukes: a small fork at the tail, nearly edge on
    fr.poly([P(-L / 2 + 2.0, 0.4), P(-L / 2 - 2.6, 1.7), P(-L / 2 - 1.8, 0.1), P(-L / 2 - 2.8, -1.2),
             P(-L / 2 + 2.0, -0.4)], GREY_D, normal=(0, 0.5, 0.8), emissive=0.15)
    # the far flipper
    fr.ellipse(P(L * 0.15, -R * 0.72), R * 0.55, R * 0.2, GREY_D * 0.85, rot=ang - 0.6, emissive=0.1)
    axis = (P(-L / 2, 0), P(L / 2, 0))
    fr.poly(top + bot[::-1], GREY, axis=axis, w0=R * 0.6, w1=R * 0.95, emissive=0.15)
    # a little darker along the back (no stripe: a soft gradient)
    back = [P(-L / 2 + L * t, rad(t)) for t in ts if 0.06 <= t <= 0.9]
    mid = [P(-L / 2 + L * t, rad(t) * 0.45) for t in ts if 0.06 <= t <= 0.9]
    fr.poly(back + mid[::-1], GREY_D * 1.08, axis=axis, w0=R * 0.6, w1=R * 0.95, emissive=0.15)
    # the pale belly band, from the chin to the tail stock
    bt = [t for t in ts if 0.12 <= t <= 0.9]
    belly = [P(-L / 2 + L * t, -low(t)) for t in bt]
    line = [P(-L / 2 + L * t, -low(t) * (0.0 + 0.35 * (1 - abs(t - 0.55)))) for t in bt]
    fr.poly(belly + line[::-1], BELLY, axis=axis, w0=R * 0.6, w1=R * 0.95, emissive=0.3)
    # the near flipper
    fr.ellipse(P(L * 0.13, -R * 0.5), R * 0.58, R * 0.22, GREY * 0.9, rot=ang - 0.55, emissive=0.12)
    # the soft crease where the round head meets the body
    fr.line([P(L * 0.1, rad(0.6) * 0.85), P(L * 0.08, rad(0.6) * 0.2)], 0.5, GREY_D * 0.9, alpha=0.5)
    # the face: a pale cheek under the smile, a small dark eye, the smile curving up from the mouth's corner
    fr.ellipse(P(L / 2 - R * 0.95, -R * 0.3), R * 0.6, R * 0.32, BELLY * 0.95, rot=ang, emissive=0.3)
    ex, ey = P(L / 2 - R * 1.15, R * 0.15)
    er = 0.62 if not calf else 0.58
    fr.ellipse((ex, ey), er, er * 1.1, hexc('#141218'), emissive=0.5)
    m = [P(L / 2 - R * 0.15, -R * 0.28), P(L / 2 - R * 0.55, -R * 0.42), P(L / 2 - R * 1.0, -R * 0.30),
         P(L / 2 - R * 1.2, -R * 0.12)]
    fr.line(m, 0.55, GREY_D * 0.6, alpha=0.9)
    # a pixel of light on the forehead, from the sky
    fr.ellipse(P(L / 2 - R * 0.55, R * 0.82), 0.45, 0.35, hexc('#b8b4c8'), emissive=0.7)


def _clip_water(rgb, a, ay, keep=0.0):
    """Below the waterline (the anchor's row) only a faint, darker hint of the body shows."""
    a = a.copy()
    rgb = rgb.copy()
    rows = np.arange(a.shape[0])
    k = np.clip((rows - ay + 0.5), 0, 1)[:, None]         # 0 above the line, 1 below
    a = a * (1 - k * (1 - keep))
    rgb = rgb * (1 - k[..., None] * 0.55) + WATER_TINT * (k[..., None] * 0.55)
    return rgb, a


def _rings(fr, x, r, alpha, flat=RING_FLAT, n=2):
    """Spreading ripples on the water round x (the waterline is y = 0): two or three soft broken arcs each, brighter
    on the far side where they catch the sky, with gaps between them (no dotted outline)."""
    arcs = ((3.45, 4.55, 1.0), (4.85, 6.05, 0.85), (0.35, 1.35, 0.45), (1.75, 2.75, 0.55))
    for j in range(n):
        rr = r * (1 - 0.35 * j)
        if rr < 1.5:
            continue
        for a0, a1, k in arcs:
            ts = np.linspace(a0 + 0.13 * j, a1 - 0.1 * j, 12)
            pts = [(x + rr * np.cos(t), -rr * flat * np.sin(t)) for t in ts]
            fr.line(pts, 0.8, FOAM, alpha=alpha * k * (1 - 0.35 * j) * 0.7)


def _splash(fr, x, k, rng, size=1.0, up=1.0):
    """A splash at x on the water: a crown of short drops thrown up and out, falling as k goes 0 to 1."""
    n = 9
    for i in range(n):
        a = np.pi * (0.15 + 0.7 * (i + rng.uniform(-0.3, 0.3)) / (n - 1))
        v = size * rng.uniform(4.0, 7.0)
        dx = np.cos(a) * v * k * 1.2
        dy = np.sin(a) * v * k * 1.6 * up - 9.0 * size * k * k
        if dy < -0.3:
            continue
        r = 0.45 * size * (1 - 0.4 * k)
        fr.ellipse((x + dx, dy + 0.2), r, r * 1.2, FOAM, emissive=0.6)
    # the foam at the foot of the splash
    fr.ellipse((x, 0.2), 3.2 * size * (0.6 + 0.6 * k), 0.8 * size, FOAM * 0.9, emissive=0.5)


def leap_frames(L=PORP_L, calf=None, n=14):
    """A leap: the porpoise breaks the surface nose first, arcs clear of the water (its smile to us at the top) and
    slips back in tail last; a splash where it comes out and where it goes in, rings spreading from both. With calf
    (a fraction of the length), a calf leaps beside its mother, a beat behind and lower."""
    q = L / 34.0                  # (the leap was laid out for a 34 px porpoise)
    D = 58.0 * q
    Hh = 21.0 * q

    def centre(T, s=1.0, dx=0.0, dt=0.0):
        T = T - dt
        return (-D / 2 * s + D * s * T + dx, (-9.0 * q + Hh * np.sin(np.pi * np.clip(T, -0.2, 1.2))) * s), \
            np.arctan2(Hh * s * np.pi * np.cos(np.pi * T), D * s)
    out = []
    Ts = np.concatenate([[-0.12], np.linspace(0.0, 1.0, 11), [1.12, 1.25]])[:n]
    w, h = int(140 * q) + 2, int(50 * q) + 2
    ax, ay = int(68 * q) + 1, int(32 * q) + 1
    for i, T in enumerate(Ts):
        rng = np.random.default_rng(4100 + i)
        bodies = []
        specs = [(1.0, 0.0, 0.0, False)]
        if calf:
            specs = [(calf, -14.0 * q, 0.14, True), (1.0, 6.0 * q, 0.0, False)]
        for s, dx, dt, is_calf in specs:
            (cx, cy), ang = centre(T, s, dx, dt)
            fr = Frame(w, h, ax, ay, ss=8, light=PORP_LIGHT)
            if -0.08 <= T - dt <= 1.14:
                _porpoise(fr, (cx, cy), ang, L * s, calf=is_calf)
            bodies.append(_clip_water(*fr.done(), ay))
        rgb, a = bodies[0]
        for b in bodies[1:]:
            rgb, a = over(b, (rgb, a))
        # the water's marks: rings from where it came out and where it goes in, splashes at both
        fx = Frame(w, h, ax, ay, ss=8, light=PORP_LIGHT)
        for s, dx, dt, is_calf in specs:
            x_out = -D / 2 * s + dx + 11.0 * q * s
            x_in = D / 2 * s + dx - 11.0 * q * s
            Tr = T - dt
            if Tr > -0.15:
                k = np.clip((Tr + 0.15) / 1.3, 0, 1)
                _rings(fr=fx, x=x_out, r=(3 + 15 * s * k) * q, alpha=0.75 * (1 - k) ** 0.8)
            if Tr > 0.78:
                k = np.clip((Tr - 0.78) / 0.5, 0, 1)
                _rings(fr=fx, x=x_in, r=(3 + 12 * s * k) * q, alpha=0.8 * (1 - k * 0.7))
            if 0.0 <= Tr <= 0.36:
                _splash(fx, x_out, Tr / 0.36, rng, size=s * q)
            if 0.86 <= Tr <= 1.25:
                _splash(fx, x_in, (Tr - 0.86) / 0.39, rng, size=s * 1.1 * q)
            if Tr < 0.0:
                # a swirl on the surface just before it comes up
                fx.ellipse((x_out, 0.1), 4.0 * s * q, 0.7 * s * q, FOAM * 0.7, emissive=0.4)
        out.append(over(fx.done(), (rgb, a)) + (ax, ay))
    return out


def roll_frames(L=PORP_L, n=10):
    """The everyday way it comes up: the round head first with a little puff of breath, the smooth finless back
    rolling over the surface, gone again; rings."""
    q = L / 34.0
    D = 30.0 * q
    out = []
    w, h = int(90 * q) + 2, int(38 * q) + 2
    ax, ay = int(42 * q) + 1, int(25 * q) + 1
    Ts = np.linspace(-0.05, 1.15, n)
    for i, T in enumerate(Ts):
        rng = np.random.default_rng(4300 + i)
        fr = Frame(w, h, ax, ay, ss=8, light=PORP_LIGHT)
        Tc = np.clip(T, -0.1, 1.1)
        cx = -D / 2 + D * Tc
        cy = (-6.5 + 9.0 * np.sin(np.pi * Tc)) * q
        ang = np.arctan2(9.0 * q * np.pi * np.cos(np.pi * Tc), D)
        if -0.05 <= T <= 1.08:
            _porpoise(fr, (cx, cy), ang, L, bend_k=0.6)
        rgb, a = _clip_water(*fr.done(), ay)
        fx = Frame(w, h, ax, ay, ss=8, light=PORP_LIGHT)
        k = np.clip((T + 0.05) / 1.2, 0, 1)
        _rings(fx, -D / 2 + 10 * q, (3 + 14 * k) * q, 0.7 * (1 - k) ** 0.7)
        if T > 0.6:
            k2 = np.clip((T - 0.6) / 0.55, 0, 1)
            _rings(fx, D / 2 - 6 * q, (3 + 10 * k2) * q, 0.6 * (1 - k2 * 0.6))
        if 0.18 <= T <= 0.5:
            # the breath: a small soft puff of spray over the blowhole
            qb = (T - 0.18) / 0.32
            hx, hy = cx + L * 0.28, cy + L * 0.155 * 0.9
            for j in range(5):
                fx.ellipse((hx + rng.uniform(-0.8, 0.8) + qb * 1.2, hy + 1.0 + qb * 3.2 + j * 0.6), 0.7 + qb * 1.0,
                           0.55 + qb * 0.7, FOAM, emissive=0.6)
        out.append(over(fx.done(), (rgb, a)) + (ax, ay))
    return out


# ------------------------------------------------------------------------------------------------
# pigeons on the river wall
# ------------------------------------------------------------------------------------------------
PIGEON, PIGEON_W, PIGEON_D = hexc('#8c8ea8'), hexc('#6c6e88'), hexc('#45465c')
NECK = hexc('#5a8a78')


def _pigeon(fr, mode, ph=0.0):
    """A pigeon, 8 px long, facing right: 'sit' (head up), 'bob' (head forward), 'peck' (head to the ground),
    'fly' (wings at phase ph), 'land' (wings up and spread, feet forward)."""
    if mode in ('sit', 'bob', 'peck'):
        tilt = {'sit': 0.15, 'bob': 0.05, 'peck': -0.35}[mode]
        c = (0.0, 2.6)
        fr.poly([(-4.6, 2.9 + 1.4 * tilt), (-2.0, 2.0), (-2.0, 3.5)], PIGEON_D)                 # tail
        fr.ellipse(c, 3.2, 2.0, PIGEON, rot=tilt, gloss=0.2)
        fr.ellipse((-0.6, 2.9), 2.2, 1.2, PIGEON_W, rot=tilt)                                    # folded wing
        fr.capsule((-1.6, 2.4), (-0.6, 2.4), 0.25, 0.25, PIGEON_D)                              # wing bars
        hx, hy = {'sit': (2.5, 4.8), 'bob': (3.4, 4.2), 'peck': (3.6, 1.2)}[mode]
        fr.capsule((1.6, 3.2), (hx - 0.4, hy - 0.4), 1.15, 0.9, NECK, gloss=0.4)
        fr.ellipse((hx, hy), 1.05, 0.95, PIGEON)
        fr.poly([(hx + 0.8, hy + 0.1), (hx + 1.7, hy - 0.25), (hx + 0.8, hy - 0.35)], hexc('#3a3238'))
        fr.ellipse((hx + 0.3, hy + 0.25), 0.25, 0.25, hexc('#e08a4a'), emissive=0.6)
        for fx in (-0.4, 0.5):
            fr.capsule((fx, 1.2), (fx + 0.2, 0.1), 0.22, 0.2, hexc('#c0606a'))
        return
    # in the air: body level (or tipped up to land), wings beating
    up = mode == 'land'
    rot = 0.45 if up else 0.0
    c = (0.0, 3.0)
    a = 0.95 * np.cos(2 * np.pi * ph) if not up else 1.25
    fr.poly([(-4.4, 3.0 - 1.6 * rot), (-2.0, 2.4), (-2.0, 3.7)], PIGEON_D)
    # the far wing
    fr.capsule((0.0, 3.4), (-1.2, 3.4 + 3.6 * np.sin(a) - 0.3), 1.0, 0.45, PIGEON_W * 0.8)
    fr.ellipse(c, 3.0, 1.7, PIGEON, rot=rot)
    fr.capsule((1.6, 3.4 + rot), (2.8, 4.3 + 1.2 * rot), 1.0, 0.85, NECK)
    fr.ellipse((3.3, 4.6 + 1.3 * rot), 0.95, 0.85, PIGEON)
    fr.poly([(4.1, 4.7 + 1.3 * rot), (4.9, 4.4 + 1.3 * rot), (4.1, 4.3 + 1.3 * rot)], hexc('#3a3238'))
    if up:
        for fx in (0.2, 1.0):
            fr.capsule((fx, 2.0), (fx + 1.0, 0.6), 0.22, 0.2, hexc('#c0606a'))
    # the near wing: from the shoulder, its tip lagging
    sh = (0.4, 3.6)
    el = (sh[0] - 0.6, sh[1] + 2.6 * np.sin(a))
    tip = (el[0] - 2.4, el[1] + 2.4 * np.sin(a - 0.5))
    fr.capsule(sh, el, 1.1, 0.8, PIGEON_W)
    fr.capsule(el, tip, 0.8, 0.3, PIGEON_D)


def pigeon_frames():
    out = {}
    def one(mode, ph=0.0):
        fr = Frame(16, 14, 7, 11, ss=8, light=PROM)
        _pigeon(fr, mode, ph)
        return fr.done() + (7, 11)
    out['pigeonSit'] = [one('sit'), one('bob'), one('sit'), one('peck'), one('peck'), one('bob')]
    out['pigeonFly'] = [one('fly', i / 4) for i in range(4)]
    out['pigeonLand'] = [one('land'), one('land', 0.25), one('bob')]
    return out


# ------------------------------------------------------------------------------------------------
# sky lanterns
# ------------------------------------------------------------------------------------------------
def lantern_frames(n=4):
    """A paper sky lantern, rising: a warm glowing paper body wider at the top, its open foot with the flame, a soft
    halo; the flame and the glow flicker from frame to frame."""
    out = []
    flick = [1.0, 0.82, 0.95, 0.74][:n]
    for i, f in enumerate(flick):
        fr = Frame(34, 38, 17, 11, ss=8)
        fr.glow((0.0, 7.5), 10.0, hexc('#ff9a48') * 0.6 * f, k=0.5 * f)
        paper_hi, paper = hexc('#ffd890'), hexc('#e8884a')
        body = [(-2.6, 0.8), (2.6, 0.8), (4.0, 9.6), (3.3, 12.2), (-3.3, 12.2), (-4.0, 9.6)]
        fr.poly(body, paper, axis=((0, 0.8), (0, 12.2)), w0=2.6, w1=4.0, emissive=0.85)
        # the paper's ribs and its brighter middle, where the flame shines through
        fr.ellipse((0.0, 5.2), 2.4 * (0.9 + 0.1 * f), 4.0, paper_hi, emissive=0.95)
        for xr in (-2.0, 0.0, 2.0):
            fr.line([(xr * 0.7, 1.0), (xr, 12.0)], 0.25, hexc('#b8602e'), alpha=0.5)
        fr.line([(-2.6, 0.9), (2.6, 0.9)], 0.4, hexc('#a0502a'), alpha=0.9)
        fr.glow((0.0, 1.1), 2.0, hexc('#fff0b0') * f, k=0.95)
        fr.ellipse((0.0, 1.1), 0.7, 0.85, hexc('#fffbe0'), emissive=1.0)
        out.append(fr.done() + (17, 11))
    return out


# ------------------------------------------------------------------------------------------------
# the second cat: cream, asleep in a loaf under her lamp
# ------------------------------------------------------------------------------------------------
CREAM_CAT = (hexc('#b4a894'), hexc('#7a6c5e'), hexc('#ece4d4'))


def _loaf(fr, pose, P):
    """A cat in a loaf: paws tucked, tail wrapped along her side, head up or nodding; eyes shut, or open and turned to
    us."""
    body, dark, bib = CREAM_CAT

    def S(f, u, r=0.0):
        return pose.s(f, u, r)[0]
    breathe = P.get('breathe', 0.0)
    near = 1.0
    # the tail first on the far side, then the loaf, then the tail's tip curling round in front
    fr.ellipse(S(-0.8, 3.4 + 0.15 * breathe, 0), 6.2, 3.7 + 0.25 * breathe, body)
    fr.ellipse(S(-3.4, 5.2 + 0.2 * breathe, 1.2), 1.8, 1.0, dark * 1.15, rot=0.2)          # a faint marking
    fr.ellipse(S(3.6, 1.0, 1.4), 1.3, 0.7, bib)                                             # a tucked paw
    tip = P.get('tip', 0.0)
    pts = [(-5.6, 1.4, 1.8), (-3.0, 0.7, 2.6), (0.0, 0.6, 2.8), (2.2, 0.9 + 0.6 * tip, 2.6)]
    for a, b in zip(pts[:-1], pts[1:]):
        fr.capsule(S(*a), S(*b), 0.9, 0.85, body * 0.95)
    fr.ellipse(S(*pts[-1]), 0.8, 0.8, dark * 1.2)
    hy = P.get('head_yaw', 0.0)
    nod = P.get('nod', 0.0)
    hc = S(4.4 - 0.4 * nod, 6.6 - 1.4 * nod, 0)
    fr.ellipse(hc, 3.3, 2.9, body)
    for side in (-1, 1):
        off_x = (1 - hy) * (0.2 + 1.0 * (side + 1) / 2 - 0.9) + hy * side * 1.6
        ex, ey = hc[0] + off_x, hc[1] + 2.0
        tip_ = (ex + side * 0.3 * hy + 0.2, ey + 3.0 - 0.5 * nod)
        fr.poly([(ex - 1.25, ey - 0.6), (ex + 1.3, ey - 0.6), tip_], body * (0.9 if side < 0 and hy < 0.5 else 1.0),
                normal=(0.2, 0.5, 0.8))
        fr.poly([(ex - 0.45, ey - 0.1), (ex + 0.55, ey - 0.1), (tip_[0], tip_[1] - 0.8)], hexc('#c89088'),
                normal=(0, 0.3, 1))
    mx = hc[0] + (1 - hy) * 2.2
    fr.ellipse((mx, hc[1] - 1.0), 1.4 if hy > 0.5 else 1.2, 0.95, bib)
    eyes = P.get('eyes', 0)
    if hy > 0.5:
        fr.ellipse((hc[0], hc[1] - 0.5), 0.3, 0.24, hexc('#c7707a'))
        for side in (-1, 1):
            if eyes:
                fr.ellipse((hc[0] + side * 1.2, hc[1] + 0.4), 0.55, 0.5, hexc('#b8e0a0'), emissive=0.9)
                fr.ellipse((hc[0] + side * 1.2, hc[1] + 0.4), 0.18, 0.42, hexc('#1a1a14'))
            else:
                fr.line([(hc[0] + side * 1.2 - 0.5, hc[1] + 0.25), (hc[0] + side * 1.2, hc[1] + 0.05),
                         (hc[0] + side * 1.2 + 0.5, hc[1] + 0.25)], 0.3, dark * 0.7)
    else:
        if eyes:
            fr.ellipse((hc[0] + 1.6, hc[1] + 0.4), 0.48, 0.44, hexc('#b8e0a0'), emissive=0.9)
        else:
            fr.line([(hc[0] + 1.1, hc[1] + 0.35), (hc[0] + 2.0, hc[1] + 0.2)], 0.3, dark * 0.7)
        fr.ellipse((mx + 1.2, hc[1] - 0.7), 0.3, 0.24, hexc('#c06a72'))


def loaf_frames():
    out = {}

    def one(P, yaw=0.0):
        fr = Frame(30, 24, 13, 20, ss=8, light=FG.CAT_LIGHT)
        _loaf(fr, Pose(yaw), P)
        return fr.done() + (13, 20)
    # asleep: she breathes, the tip of her tail twitches now and then, her head nods
    out['loafSleep'] = [one(dict(breathe=b, tip=t, nod=0.6)) for b, t in
                        ((0.0, 0.0), (0.6, 0.0), (1.0, 0.0), (0.6, 0.6), (0.0, 0.0), (-0.3, 0.0))]
    # she lifts her head, turns it to us, opens her eyes, blinks slowly, and turns back
    out['loafLook'] = [one(dict(nod=0.3, head_yaw=0.0, eyes=0)), one(dict(head_yaw=0.6, eyes=1)),
                       one(dict(head_yaw=1.0, eyes=1)), one(dict(head_yaw=1.0, eyes=0)),
                       one(dict(head_yaw=1.0, eyes=1)), one(dict(head_yaw=0.5, eyes=1)),
                       one(dict(nod=0.4, eyes=0))]
    # stretching and walking, in her colours (the tabby's poses)
    pal = CREAM_CAT
    tab = FG.cat_frames_pal(pal)
    out['cat2Walk'] = tab['catWalk']
    out['cat2Stretch'] = tab['catStretch']
    out['cat2Settle'] = tab['catSettle']
    return out


# ------------------------------------------------------------------------------------------------
# the tabby's jump onto the bull's back
# ------------------------------------------------------------------------------------------------
def _rot(rgb, a, ax, ay, deg, W, H, AX, AY, dx, dy):
    """Rotate a frame about its anchor by deg (counter-clockwise) and place it in a W x H frame whose anchor is
    (AX, AY), its own anchor moved by (dx, dy) sprite px (y up)."""
    pm = np.dstack([rgb * a[..., None], a])
    im = Image.fromarray(np.clip(pm * 255 + 0.5, 0, 255).astype(np.uint8), 'RGBA')
    big = Image.new('RGBA', (W * 2, H * 2), (0, 0, 0, 0))
    # put the anchor at the canvas's centre, rotate there, then crop
    big.paste(im, (W - ax, H - ay))
    big = big.rotate(deg, resample=Image.BICUBIC, center=(W, H))
    x0, y0 = W - (AX + dx), H - (AY - dy)
    out = np.asarray(big.crop((int(x0), int(y0), int(x0) + W, int(y0) + H)), np.float32) / 255
    al = out[..., 3]
    rgb2 = np.where(al[..., None] > 1e-4, out[..., :3] / np.maximum(al, 1e-4)[..., None], 0)
    return np.clip(rgb2, 0, 1).astype(np.float32), al.astype(np.float32)


def jump_frames(rise):
    """The tabby jumps from the ground onto a ledge rise sprite px higher (the bull's back): she gathers herself
    (crouches, tail low, looking up), springs, flies stretched out, lands front paws first, and stands. The frames
    carry the height: the anchor stays on the ground she jumped from."""
    W, H = 40, int(rise + 34)
    AX, AY = 14, H - 4

    def cat(P, yaw=0.0):
        fr = Frame(34, 28, 13, 24, light=FG.CAT_LIGHT)
        FG.draw_cat(fr, Pose(yaw), P)
        rgb, a = fr.done()
        return rgb, a, 13, 24
    stand = {'LH': (-4.2, 0.0), 'RH': (-5.0, 0.0), 'LF': (4.9, 0.0), 'RF': (4.1, 0.0)}
    poses = [
        # gather: low, looking up at the back
        (dict(kind='stand', legs={'LH': (-3.6, 0), 'RH': (-4.4, 0), 'LF': (4.2, 0), 'RF': (3.6, 0)},
              tail=[1.1, 1.0, 0.8, 0.5, 0.2, 0.0], hip_du=-2.0, sh_du=-1.4, head_u=0.6, head_f=0.4, eyes=1), 18, 0, 0),
        # spring: the hind legs push, the body points up
        (dict(kind='stand', legs={'LH': (-7.2, 0.2), 'RH': (-6.4, 0.0), 'LF': (6.6, 3.0), 'RF': (5.8, 2.2)},
              tail=[1.3, 1.2, 1.1, 0.9, 0.6, 0.4], hip_du=0.4, sh_du=0.8, head_u=0.6, eyes=1), 34, 1.0, 0.18),
        # in the air, stretched, reaching
        (dict(kind='stand', legs={'LH': (-8.0, 1.5), 'RH': (-7.2, 1.0), 'LF': (8.0, 2.5), 'RF': (7.2, 2.0)},
              tail=[1.4, 1.5, 1.6, 1.5, 1.3, 1.0], hip_du=0.4, sh_du=0.4, head_u=0.4, eyes=1), 16, 3.0, 0.62),
        # landing: front paws down, hind legs coming in
        (dict(kind='stand', legs={'LH': (-6.0, 2.0), 'RH': (-5.2, 1.4), 'LF': (5.6, 0.0), 'RF': (4.8, 0.0)},
              tail=[1.5, 1.6, 1.6, 1.4, 1.0, 0.5], hip_du=0.6, sh_du=-0.8, head_u=-0.2, eyes=1), -8, 4.5, 0.96),
        # up
        (dict(kind='stand', legs=stand, tail=[1.45, 1.55, 1.6, 1.4, 0.9, 0.3], eyes=1), 0, 5.0, 1.0),
    ]
    out = []
    for P, deg, dx, k in poses:
        rgb, a, ax, ay = cat(P)
        r2, a2 = _rot(rgb, a, ax, ay, deg, W, H, AX, AY, dx, rise * k)
        out.append((r2, a2, AX, AY))
    return out


# ------------------------------------------------------------------------------------------------
# the skewer seller and the smoke off his grill
# ------------------------------------------------------------------------------------------------
VENDOR = dict(H=20.5, coat='#d4ccbc', coat_hem=0.36, legs='#2c2a34', skin='#d0a080', hair='#1e1a1c',
              cap='#3a3a48', stride=7.0, bob=0.0, arm=0.4, lean=0.06, build=1.1)
STALL_LIGHT = Light(amb='#3a3250', key='#ffb070', key_dir=(0.8, 0.2, 0.55), fill='#7a7298', fill_dir=(-0.85, 0.2, 0.4),
                    rim='#c07ab0', rim_dir=(0.7, 0.4, -0.5))


def vendor_frames():
    """He stands at the end of his cart facing the grill and fans the coals with his right hand; now and then he turns
    the skewers (the hand lower, forward)."""
    out = []
    for th, bend in ((0.85, 1.25), (1.15, 0.95), (0.95, 1.15), (0.7, 1.4)):
        fr = Frame(36, 40, 18, 33, light=STALL_LIGHT)
        FG.draw_person(fr, Pose(5.0), VENDOR, VENDOR['H'], 0.0, 'stand', hand_out=('R', th, bend))
        out.append(fr.done() + (18, 33))
    return out


def smoke_frames(n=8, seed=7):
    """A thread of smoke rising off the grill, lit warm at its foot by the coals, cool and thin higher up, curling and
    drifting a little downwind; the frames loop."""
    rng = np.random.default_rng(seed)
    W, H = 30, 64
    ax, ay = 10, 62
    ys = np.arange(H, dtype=np.float32)[:, None]
    xs = np.arange(W, dtype=np.float32)[None, :]
    h = (ay - ys)                                     # height above the grill
    q = np.clip(h / (H - 4), 0, 1)
    noise = ndi.gaussian_filter(rng.standard_normal((H * 3, W)).astype(np.float32), (2.5, 1.2))
    noise /= noise.std() + 1e-6
    out = []
    warm, cool = np.array([0.92, 0.74, 0.62], np.float32), np.array([0.62, 0.60, 0.74], np.float32)
    for i in range(n):
        t = i / n
        cx = ax + 6.0 * q ** 1.4 + 2.4 * q * np.sin(2 * np.pi * (h / 26.0 - t)) + 1.0 * np.sin(2 * np.pi * (h / 11 - 2 * t)) * q
        wid = 0.9 + 3.2 * q
        d = (xs - cx) / wid
        nz = noise[(np.arange(H) + int(t * H * 2)) % (H * 3)][:, :W]
        dens = np.exp(-d * d) * (0.9 + 0.35 * nz)
        al = np.clip(dens, 0, 1) * 0.42 * (1 - q) ** 1.2 * smooth(0.0, 4.0, h)
        al = np.where(h < 0, 0, al).astype(np.float32)
        col = warm[None, None, :] * (1 - q[..., None]) + cool[None, None, :] * q[..., None]
        rgb = np.broadcast_to(col, (H, W, 3)).astype(np.float32).copy()
        out.append((rgb, al, ax, ay))
    return out


# ------------------------------------------------------------------------------------------------
# night clouds
# ------------------------------------------------------------------------------------------------
def cloud_frame(seed, W=320, H=96, strength=0.40):
    """A long soft night cloud, lit from below by the city (a rose-violet underside, a darker top), its edges torn into
    wisps; the anchor at its foot's middle."""
    rng = np.random.default_rng(seed)
    ys, xs = np.mgrid[0:H, 0:W].astype(np.float32)
    dens = np.zeros((H, W), np.float32)
    n = 9
    for i in range(n):
        cx = W * (0.12 + 0.76 * (i + rng.uniform(-0.3, 0.3)) / (n - 1))
        r = W * rng.uniform(0.07, 0.13) * (1.0 - 0.6 * abs(cx / W - 0.5))
        cy = H * 0.62 - r * rng.uniform(0.2, 0.6)
        dens += np.exp(-(((xs - cx) / (r * 1.7)) ** 2 + ((ys - cy) / r) ** 2))
    fb = np.zeros((H, W), np.float32)
    amp = 1.0
    for sc in (14.0, 7.0, 3.5):
        g = ndi.gaussian_filter(rng.standard_normal((H, W)).astype(np.float32), sc)
        fb += amp * g / (g.std() + 1e-6)
        amp *= 0.55
    dens = dens * (1.0 + 0.35 * fb)
    # a foot torn into wisps (its line wanders, finely and broadly), and ends that thin out
    g1 = ndi.gaussian_filter1d(rng.standard_normal(W).astype(np.float32), 2.0)
    g2 = ndi.gaussian_filter1d(rng.standard_normal(W).astype(np.float32), 9.0)
    foot = H * (0.80 + 0.06 * g1 / (g1.std() + 1e-6) + 0.05 * g2 / (g2.std() + 1e-6))
    dens *= 1 - smooth(foot[None, :] - H * 0.16, foot[None, :] + H * 0.03, ys)
    dens *= smooth(0, W * 0.16, xs) * smooth(0, W * 0.16, W - xs)
    a = np.clip((dens - 0.35) * 0.9, 0, 1) ** 1.3 * strength
    a = ndi.gaussian_filter(a, 1.0)
    # (the value of the painted cloud bank, not lighter: a drifting cloud must not read as a pasted smudge)
    under = np.array([0x42, 0x36, 0x5e], np.float32) / 255
    top = np.array([0x1e, 0x1b, 0x40], np.float32) / 255
    k = smooth(H * 0.25, H * 0.75, ys)[..., None]
    rgb = top * (1 - k) + under * k
    rgb = rgb * (1 + 0.06 * fb[..., None])
    return np.clip(rgb, 0, 1).astype(np.float32), a.astype(np.float32), W // 2, int(H * 0.8)
