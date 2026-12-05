"""The dragon (龙) that swims through the sky over Lujiazui: its frames, and the chain model that bends it.

The page's engine draws the dragon as a chain (README.md, "chain"): a head that follows the script's path, body
segments that follow the head's recorded trail at a fixed spacing, each turned to the trail's direction and pushed
sideways by a wave that travels from the head to the tail, and a tail. This module paints the three kinds of piece,
each a short cycle, all facing right:

  head  the head and neck with the front legs (the anchor is the neck joint, where the first segment meets it):
        a long snout with a pale gold nose, an open mouth with fangs, a bulging eye, a beard, deer's antlers swept
        back, a flowing gold and red mane, two long whiskers that stream and wave, and the front legs, each with
        four spread talons and a flame tuft at the elbow, paddling
  body  one segment (anchor at its centre): jade scales in overlapping rows, gold belly plates, a row of flame
        spines along the back; each segment its own frame, the body tapering steeply over its last ones into a thin
        tail (so the tail bends with the trail as the rest of the body does)
  tail  the flame tuft at the tail's tip, flickering

The dragon is lit by the city's glow from below (rose, from the Pearl Tower and Lujiazui), the night sky's cool
light from above, and a thin gold rim; its jade and gold keep a little of their own colour (a faint glow), so that
at night it still reads green and gold. Every frame is then toned to sit in the night painting (_finish): about a
fifth less saturated and a little darker, a warm pink-violet uplight on its belly side and a cooler, darker back, a
faint violet rim along its lower edge, and a fine mottle like the plate's paint.

chain_pieces() computes where each piece goes for a given trail, as the engine is meant to, so that preview.py and
the still picture (one composed frame) use the same model.
"""
import numpy as np

from rig import Frame, Pose, Light, hexc

DRAGON_LIGHT = Light(amb='#3a3656', key='#e8a0c4', key_dir=(0.25, -0.8, 0.55), fill='#7c8ac0', fill_dir=(-0.2, 0.9, 0.35),
                     rim='#f0c878', rim_dir=(0.5, 0.6, -0.6))
JADE, JADE_D, JADE_HI = hexc('#2e8460'), hexc('#164030'), hexc('#78c494')
GOLD, GOLD_D = hexc('#c49a4e'), hexc('#7e5626')
FLAME, FLAME_D = hexc('#c8603a'), hexc('#8e3028')
IVORY = hexc('#d8ccb0')

# the chain's shape (sprite px at scale 1)
SPACING = 24.0
PIECES = 22           # the chain's pieces, as the engine counts them: the head, 20 body segments (the last five the
SEGMENTS = PIECES     # thin tail), the flame tuft (the contract's "segments")
THICK = 27.0          # the body's depth at its fullest (belly to back, without the spines)
HIP = 13              # the body segment that carries the hind legs (about two thirds along)
TAIL_FROM = 0.70      # where along the body (0 the neck, 1 the tuft) the steep taper into the tail begins
HEAD = 1.5            # the head's features, larger than the body's scale (a dragon's head is big)
WAVE = dict(amp=13.0, length=250.0, speed=95.0)


def _pose():
    return Pose(0.0)


def _flame(fr, base, direction, length, width, col, col_tip=None, curl=0.0, emissive=0.25):
    """A flame-shaped lock (mane, crest spine, tuft): a tapered curved blade from base along direction (radians,
    y up), curling by curl radians along its length."""
    pts_l, pts_r = [], []
    n = 7
    x, y = base
    a = direction
    step = length / n
    centre = [(x, y)]
    for i in range(n):
        a += curl / n
        x += np.cos(a) * step
        y += np.sin(a) * step
        centre.append((x, y))
    for i, (cx, cy) in enumerate(centre):
        t = i / n
        w = width * (1 - t) ** 0.8 * (0.6 + 0.4 * np.sin(np.pi * min(1, t * 1.6 + 0.1)))
        if i < n:
            dx, dy = centre[i + 1][0] - cx, centre[i + 1][1] - cy
        else:
            dx, dy = cx - centre[i - 1][0], cy - centre[i - 1][1]
        L = np.hypot(dx, dy) + 1e-9
        nx, ny = -dy / L, dx / L
        pts_l.append((cx + nx * w / 2, cy + ny * w / 2))
        pts_r.append((cx - nx * w / 2, cy - ny * w / 2))
    poly = pts_l + pts_r[::-1]
    fr.poly(poly, col, axis=(centre[0], centre[-1]), w0=width / 2, w1=0.3, emissive=emissive)
    if col_tip is not None:
        k = n // 2
        tip = pts_l[k:] + pts_r[k:][::-1]
        fr.poly(tip, col_tip, axis=(centre[k], centre[-1]), w0=width / 4, w1=0.2, emissive=emissive + 0.1)


def depth_at(D):
    """The body's depth D px behind the neck joint: a little slimmer at the neck, fullest behind the shoulders,
    easing off past the hips, then tapering steeply over the tail's segments to a thin tip at the tuft."""
    Dt = (PIECES - 1) * SPACING
    q = np.clip(D / Dt, 0, 1)
    up = 0.86 + 0.14 * np.clip(q / 0.2, 0, 1) ** 0.7
    down = 1.0 - 0.25 * np.clip((q - 0.40) / (TAIL_FROM - 0.40), 0, 1) ** 1.2
    tail = 1.0 - 0.80 * np.clip((q - TAIL_FROM) / (1.0 - TAIL_FROM), 0, 1) ** 0.85
    return THICK * up * down * tail


SCALE_STEP = SPACING / 5      # the patterns repeat in steps that divide the spacing, so neighbouring segments agree
PLATE_STEP = SPACING / 8
SPINE_STEP = SPACING / 3


def _scales(fr, x0, x1, half_fn, k=1.0):
    """Rows of overlapping scales on a body seen side on, between x0 and x1 (half_fn(x): the body's half depth
    there): each scale a rounded plate with a lit edge to the front and a dark rim at its back."""
    rows = 3
    st = SCALE_STEP * k
    for r in range(rows):
        v = (r + 0.5) / rows             # 0 at the back, 1 down at the belly plates' edge
        x = np.floor(x1 / st) * st + (r % 2) * st * 0.5
        while x > x0 - st:
            half = half_fn(x)
            y = half * (0.95 - 1.15 * v)
            sz = st * (1.05 - 0.12 * r) * min(1.0, half / (THICK / 2 * k) + 0.2)
            sh = 0.85 + 0.2 * np.cos(v * 2.4)
            fr.ellipse((x, y), sz * 0.6, sz * 0.5, JADE * sh, emissive=0.2, n_bias=(0.15, 0.35, 0))
            fr.capsule((x - sz * 0.5, y + sz * 0.32), (x - sz * 0.42, y - sz * 0.36), 0.4 * k, 0.4 * k,
                       JADE_D * 0.8, emissive=0.2)
            fr.capsule((x + sz * 0.1, y + sz * 0.36), (x + sz * 0.45, y + 0.02 * sz), 0.3 * k, 0.22 * k, JADE_HI,
                       emissive=0.45)
            x -= st


def _belly(fr, x0, x1, half_fn, k=1.0):
    """The gold belly plates: a band along the underside, crossed by the plates' edges."""
    n = 8
    xs = np.linspace(x0, x1, n + 1)
    for a, b in zip(xs[:-1], xs[1:]):
        ha, hb = half_fn(a), half_fn(b)
        fr.capsule((a, -ha + ha * 0.28), (b, -hb + hb * 0.28), ha * 0.32, hb * 0.32, GOLD, emissive=0.22,
                   n_bias=(0, -0.3, 0))
    st = PLATE_STEP * k
    x = np.floor(x1 / st) * st
    while x > x0:
        h = half_fn(x)
        fr.capsule((x, -h + h * 0.02), (x - 0.6 * k, -h + h * 0.55), 0.3 * k, 0.3 * k, GOLD_D, emissive=0.2)
        x -= st


def _crest(fr, x0, x1, half_fn, phase, k=1.0, size=1.0):
    """The row of flame spines along the back, leaning back."""
    st = SPINE_STEP * k
    x = np.floor(x1 / st) * st
    while x > x0:
        i = int(round(x / st))
        h0 = half_fn(x)
        s_ = size * min(1.0, h0 / (THICK / 2 * k) + 0.15)
        h = (8.0 + 2.0 * np.sin(phase * 2 * np.pi + i * 1.7)) * k * s_
        lean = 2.35 + 0.2 * np.sin(phase * 2 * np.pi + i * 1.3)
        _flame(fr, (x, h0 - 1.2 * k), lean, h, 4.4 * k * s_, FLAME if i % 2 else GOLD, FLAME_D if i % 2 else FLAME,
               curl=0.45, emissive=0.3)
        x -= st


# ------------------------------------------------------------------------------------------------
# the pieces
# ------------------------------------------------------------------------------------------------
def body_frame(i, k=1.0):
    """Body segment i (1 to PIECES - 2), its centre at the anchor, i spacings behind the neck joint. Longer than the
    spacing so that the chain overlaps; its back end fades, so the joint never shows; its depth follows the body's
    taper; segment HIP carries the hind legs, swept back as it glides."""
    L = SPACING * 2.1 * k
    Dc = i * SPACING * k

    def half_fn(x):
        return depth_at((Dc - x) / k) / 2 * k
    hmax = max(half_fn(-L / 2), half_fn(L / 2))
    legs = i == HIP
    ax, ay = int(L / 2 + 4), int(hmax + 13 * k)
    w, h = int(L + 8 + (0 if not legs else 26 * k)), int(ay + hmax + 4 + (34 * k if legs else 0))
    if legs:
        ax += int(26 * k)
    fr = Frame(w, h, ax, ay, ss=6, light=DRAGON_LIGHT)
    if legs:
        L_ = 1.35 * k
        _leg(fr, (-2 * k, -half_fn(0) * 0.5), (-14 * k, -half_fn(0) - 8 * k), (-27 * k, -half_fn(0) - 12 * k), L_,
             near=False)
    _crest(fr, -L / 2 + 1, L / 2 - 1, half_fn, 0.0, k)
    xs = np.linspace(-L / 2 + 2, L / 2 - 2, 7)
    for a, b in zip(xs[:-1], xs[1:]):
        fr.capsule((a, 0), (b, 0), half_fn(a), half_fn(b), JADE, emissive=0.18)
    _belly(fr, -L / 2 + 2, L / 2 - 2, half_fn, k)
    _scales(fr, -L / 2 + 2, L / 2 - 1, half_fn, k=k)
    if legs:
        _leg(fr, (2 * k, -half_fn(0) * 0.55), (-9 * k, -half_fn(0) - 10 * k), (-23 * k, -half_fn(0) - 15 * k), L_,
             near=True)
    rgb, a = fr.done()
    # the back end fades out over two fifths of the segment (the segment behind shows through it); the legs stay
    xs_ = (np.arange(w) + 0.5 - ax) / max(L / 2, 1)
    fade = np.clip((xs_ + 1.0) / 0.8, 0, 1)
    fade = fade * fade * (3 - 2 * fade)
    if legs:
        rows = (np.arange(h) + 0.5 - ay)[:, None]
        keep = np.clip((rows - hmax * 0.9) / (3 * k), 0, 1)
        a = a * np.maximum(fade[None, :], keep)
    else:
        a = a * fade[None, :]
    return rgb, a, ax, ay


def _leg(fr, shoulder, elbow, wrist, k, near=True, tuft=True):
    c = JADE if near else JADE * 0.72
    fr.capsule(shoulder, elbow, 3.3 * k, 2.5 * k, c, emissive=0.18)
    fr.capsule(elbow, wrist, 2.4 * k, 1.8 * k, c, emissive=0.18)
    if tuft:
        d = np.arctan2(elbow[1] - shoulder[1], elbow[0] - shoulder[0]) + np.pi * 0.9
        _flame(fr, elbow, d, 6.0 * k, 3.0 * k, GOLD if near else GOLD * 0.75, FLAME if near else FLAME * 0.75,
               curl=-0.5, emissive=0.2)
    # the foot: four spread talons
    a0 = np.arctan2(wrist[1] - elbow[1], wrist[0] - elbow[0])
    fr.ellipse(wrist, 2.2 * k, 1.7 * k, c * 1.05, emissive=0.18)
    for j, da in enumerate((-0.9, -0.3, 0.3, 0.9)):
        a = a0 + da
        p0 = (wrist[0] + np.cos(a) * 1.5 * k, wrist[1] + np.sin(a) * 1.5 * k)
        p1 = (wrist[0] + np.cos(a) * 3.6 * k, wrist[1] + np.sin(a) * 3.6 * k)
        p2 = (p1[0] + np.cos(a - 0.9) * 1.6 * k, p1[1] + np.sin(a - 0.9) * 1.6 * k)
        fr.capsule(p0, p1, 0.65 * k, 0.5 * k, c * 1.1, emissive=0.18)
        fr.capsule(p1, p2, 0.48 * k, 0.22 * k, IVORY * (1.0 if near else 0.7), emissive=0.4)


def _paddle(phase, near):
    """A swimming leg's sweep: forward and down, then drawn back up (phase 0..1)."""
    a = 2 * np.pi * (phase + (0.0 if near else 0.5))
    return np.cos(a), np.sin(a)


def head_frame(phase, k=1.0):
    """The head, the neck and the front legs, the neck joint at the anchor."""
    K = k * HEAD
    w, h = int(132 * K), int(96 * K)
    ax, ay = int(62 * K), int(52 * K)
    fr = Frame(w, h, ax, ay, ss=6, light=DRAGON_LIGHT)
    half = depth_at(0) / 2 * k
    ph = 2 * np.pi * phase
    # the far front leg, behind everything
    c, s = _paddle(phase, near=False)
    _leg(fr, (2 * K, -5 * K), ((-4 + 4 * c) * K, (-14 + 2 * s) * K), ((2 + 6 * c) * K, (-21 + 3 * s) * K), K, near=False)
    # the far antler and the mane's far locks, behind the head
    _antler(fr, (31 * K, 15 * K), K, far=True, phase=phase)
    for i in range(4):
        y0 = (13 - 4.0 * i) * K
        _flame(fr, ((24 - 5 * i) * K, y0), 2.9 + 0.12 * np.sin(ph + i), (16 + 3 * i) * K, 4.2 * K, GOLD * 0.7,
               FLAME * 0.7, curl=0.5 * np.sin(ph + i * 0.9), emissive=0.2)
    # the neck, from the joint up to the skull: thick, a little arched
    fr.capsule((-12 * k, 0), (20 * K, 5 * K), half, 9.0 * K, JADE, emissive=0.18)

    def nh(x):
        return half + (9.0 * K - half) * np.clip((x + 12 * k) / (32 * K), 0, 1)
    _belly(fr, -12 * k, 18 * K, nh, k)
    _scales(fr, -12 * k, 16 * K, nh, k=k)
    _crest(fr, -10 * k, 12 * K, nh, phase, k, size=1.1)
    # the skull and the long snout
    fr.ellipse((30 * K, 8 * K), 12.5 * K, 9.5 * K, JADE, emissive=0.2)
    fr.capsule((33 * K, 5.5 * K), (52 * K, 2.5 * K), 6.8 * K, 5.0 * K, JADE, emissive=0.2)
    # the open mouth: the lower jaw drops a little and closes again
    jaw = 0.10 + 0.06 * np.sin(ph)
    j0, j1 = (34 * K, -1.0 * K), (50 * K, -1.0 * K - 16 * K * jaw)
    fr.poly([(34 * K, 1.5 * K), (53 * K, 0.5 * K), (j1[0] + 1.5 * K, j1[1] + 1.0 * K), (35 * K, -2.0 * K)],
            hexc('#5a1a2a'), normal=(0, 0, 1), emissive=0.2)
    fr.capsule(j0, j1, 3.8 * K, 2.6 * K, JADE * 0.95, emissive=0.18)
    fr.capsule((j0[0] + 2 * K, j0[1] - 2.2 * K), (j1[0], j1[1] - 1.6 * K), 1.6 * K, 1.2 * K, GOLD, emissive=0.2)
    for fx, fy, dn in ((51.5 * K, 0.8 * K, -1), (46.5 * K, 0.6 * K, -1), (j1[0] - 1.0 * K, j1[1] + 2.0 * K, 1)):
        fr.poly([(fx - 0.8 * K, fy), (fx + 0.8 * K, fy), (fx, fy + dn * 2.6 * K)], IVORY, normal=(0, 0, 1),
                emissive=0.6)
    # the beard: flame tufts under the jaw
    for i in range(3):
        _flame(fr, ((40 - 4 * i) * K, (-3.5 - 0.5 * i) * K - 8 * K * jaw), 3.9 + 0.15 * np.sin(ph + i),
               (7 + 2 * i) * K, 3.0 * K, GOLD, FLAME, curl=0.4, emissive=0.2)
    # the nose: a pale gold bulb with a nostril, curling up at the tip
    fr.ellipse((54.5 * K, 4.0 * K), 4.6 * K, 4.0 * K, GOLD, emissive=0.22, gloss=0.4)
    fr.ellipse((56.5 * K, 4.6 * K), 1.2 * K, 0.9 * K, hexc('#3a2010'))
    # a lit ridge down the snout, the brow over the eye
    fr.capsule((36 * K, 11 * K), (50 * K, 7 * K), 1.2 * K, 0.9 * K, JADE_HI, emissive=0.45)
    fr.capsule((33 * K, 13.5 * K), (43 * K, 13.0 * K), 2.0 * K, 1.4 * K, GOLD, emissive=0.35)
    # the eye: small and fierce under the brow, a gold iris (no white), a dark slit pupil, a tiny glint
    fr.ellipse((39.8 * K, 10.2 * K), 2.3 * K, 1.8 * K, hexc('#3a2a18'), emissive=0.2)
    fr.ellipse((40.0 * K, 10.2 * K), 1.8 * K, 1.4 * K, hexc('#d8a03c'), emissive=0.55)
    fr.ellipse((40.3 * K, 10.2 * K), 0.55 * K, 1.25 * K, hexc('#1a1008'), emissive=0.2)
    fr.ellipse((40.8 * K, 10.9 * K), 0.35 * K, 0.35 * K, hexc('#fff4d8'), emissive=1.0)
    # the cheek's flame curl and the near mane: locks streaming back over the neck, waving
    _flame(fr, (27 * K, 4 * K), 3.4, 10 * K, 4.0 * K, GOLD, FLAME, curl=-0.6, emissive=0.22)
    for i in range(7):
        y0 = (17 - 3.6 * i) * K
        _flame(fr, ((27 - 3.2 * i) * K, y0), 2.98 + 0.12 * np.sin(ph + i * 0.8) - 0.04 * i, (22 + 4.0 * i) * K,
               5.2 * K, GOLD if i % 2 == 0 else FLAME, FLAME if i % 2 == 0 else FLAME_D,
               curl=0.7 * np.sin(ph * 1.0 + i * 0.9), emissive=0.24)
    # the near antler
    _antler(fr, (30 * K, 16 * K), K, far=False, phase=phase)
    # the whiskers: two long barbels from the upper lip, curling forward and down in front of the chin, then
    # streaming back below the jaw and the beard, waving (the wave runs down them)
    for j, (dy, amp) in enumerate(((0.0, 1.6), (-2.2, 1.3))):
        ctrl = np.array([(55, 2.5), (60, 0.5), (61.5, -5), (56, -11), (47, -14), (38, -13), (29, -16.5)], float)
        ctrl[:, 1] += dy * np.linspace(0, 1, len(ctrl))
        ctrl[:, 0] -= j * np.linspace(0, 5, len(ctrl))
        seg = np.hypot(*np.diff(ctrl, axis=0).T)
        cum = np.concatenate([[0], np.cumsum(seg)])
        u = np.linspace(0, cum[-1], 40)
        xs_, ys_ = np.interp(u, cum, ctrl[:, 0]), np.interp(u, cum, ctrl[:, 1])
        xs_ = np.convolve(np.pad(xs_, 3, mode='edge'), np.ones(7) / 7, mode='valid')
        ys_ = np.convolve(np.pad(ys_, 3, mode='edge'), np.ones(7) / 7, mode='valid')
        t = u / cum[-1]
        ys_ = ys_ + amp * np.sin(ph * (1 + 0.15 * j) - t * 9.0 + j) * np.clip((t - 0.25) / 0.3, 0, 1)
        fr.line([(x * K, y * K) for x, y in zip(xs_, ys_)], 0.85 * K * (1 - 0.2 * j), IVORY * 0.55 + GOLD * 0.45,
                alpha=0.9)
    # the near front leg, in front of the neck
    c, s = _paddle(phase, near=True)
    _leg(fr, (8 * K, -6 * K), ((14 + 4 * c) * K, (-15 + 2.5 * s) * K), ((22 + 6 * c) * K, (-17 + 4 * s) * K), K, near=True)
    return fr.done() + (ax, ay)


def _antler(fr, base, k, far=False, phase=0.0):
    """Deer's antlers swept back from the brow: a main beam and three tines."""
    col = IVORY * (0.68 if far else 1.0)
    dx = -1.5 * k if far else 0.0
    dy = 1.0 * k if far else 0.0
    bx, by = base[0] + dx, base[1] + dy
    beam = [(bx, by), (bx - 6 * k, by + 9 * k), (bx - 15 * k, by + 14 * k), (bx - 24 * k, by + 15 * k)]
    for i in range(3):
        fr.capsule(beam[i], beam[i + 1], (1.7 - 0.4 * i) * k, (1.3 - 0.4 * i) * k, col, emissive=0.45)
    for (i, ang, ln) in ((1, 1.5, 6.5), (2, 1.35, 6.0), (2, 2.5, 4.5)):
        p = beam[i]
        q = (p[0] + np.cos(ang) * ln * k, p[1] + np.sin(ang) * ln * k)
        fr.capsule(p, q, 1.0 * k, 0.45 * k, col, emissive=0.45)


def tail_frame(phase, k=1.0):
    """The flame tuft at the tail's tip (the thin tail itself is the body's last segments): its front joint at the
    anchor, its locks fanning back and flickering."""
    w, h = int(46 * k), int(40 * k)
    ax, ay = int(36 * k), int(20 * k)
    fr = Frame(w, h, ax, ay, ss=6, light=DRAGON_LIGHT)
    root = depth_at((PIECES - 1) * SPACING) / 2 * k
    ph = 2 * np.pi * phase
    for j in range(6):
        _flame(fr, (2 * k, 0.0), np.pi + (j - 2.5) * 0.34 + 0.16 * np.sin(ph + j), (17 + 4 * (j % 3)) * k,
               5.6 * k, GOLD if j % 2 else FLAME, FLAME_D, curl=0.6 * (1 if j % 2 else -1), emissive=0.2)
    fr.capsule((6 * k, 0.0), (-2 * k, 0.0), root, root * 0.8, JADE, emissive=0.15)
    rgb, a = fr.done()
    xs = (np.arange(w) + 0.5 - ax)
    fade = np.clip((8 * k - xs) / (6 * k), 0, 1)
    return rgb, a * fade[None, :], ax, ay


def _finish(fr, seed):
    """Tone a frame into the night painting: a fifth less saturated and 15% darker; a warm pink-violet uplight on the
    belly side (below the anchor's row: the city's glow from below), the back cooler and darker; a faint violet rim
    along the lower edge; a fine mottle like the plate's paint."""
    from scipy import ndimage as ndi
    rgb, a, ax, ay = fr
    lum = (rgb * np.array([0.3, 0.59, 0.11], np.float32)).sum(-1, keepdims=True)
    rgb = (lum + (rgb - lum) * 0.8) * 0.85
    H, W = a.shape
    ys = (np.arange(H, dtype=np.float32) + 0.5 - ay)[:, None, None]
    span = max(6.0, 0.5 * float((a > 0.3).sum(0).max()))
    below = np.clip(ys / span, 0, 1)
    above = np.clip(-ys / span, 0, 1)
    rgb = rgb * (1 - 0.18 * above * np.array([1.0, 0.95, 0.7], np.float32)) + \
        below * np.array([0.10, 0.035, 0.09], np.float32)
    edge = np.clip(a - np.vstack([a[1:], np.zeros((1, W), np.float32)]), 0, 1)[..., None]
    rgb = rgb * (1 - 0.45 * edge) + np.array([0.62, 0.48, 0.80], np.float32) * 0.45 * edge
    rng = np.random.default_rng(seed)
    n = ndi.gaussian_filter(rng.standard_normal((H, W)).astype(np.float32), 0.9)
    n = n / (n.std() + 1e-6)
    rgb = rgb * (1 + 0.06 * n[..., None])
    return np.clip(rgb, 0, 1).astype(np.float32), a, ax, ay


def frames(k=1.0, n=4):
    """{cycle name: [frames]}: the head (n frames, a cycle), the body (one frame for each segment, front to back: the
    engine gives segment i the i-th) and the tail (n frames, a cycle)."""
    return {
        'dragonHead': [_finish(head_frame(i / n, k), 10 + i) for i in range(n)],
        'dragonBody': [_finish(body_frame(i, k), 20 + i) for i in range(1, PIECES - 1)],
        'dragonTail': [_finish(tail_frame(i / n, k), 50 + i) for i in range(n)],
    }


# ------------------------------------------------------------------------------------------------
# the chain, as the engine (life.js chainPlace, chainSegs, drawChain) draws it
# ------------------------------------------------------------------------------------------------
def _smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def chain_pieces(trail, t, segments=SEGMENTS, spacing=SPACING, wave=None, scale=1.0):
    """Where each piece is drawn, as life.js places them. trail: the head's past positions, newest first. Piece i
    sits i * spacing back along the trail (none beyond the trail's end: the dragon grows out of where it came in),
    pushed sideways by amp * sin(2 pi (s - speed t) / length), the amplitude growing over the first 0.3 length; it
    is turned to the trail's direction plus the wave's slope, and flipped top to bottom (its back kept up) when it
    heads left. Returns [(kind, i, x, y, angle, flip)] from the tail to the head."""
    wave = wave or WAVE
    P = np.asarray(trail, np.float64)
    if len(P) < 2:
        return []
    seg = np.hypot(*(P[1:] - P[:-1]).T)
    s = np.concatenate([[0.0], np.cumsum(seg)])
    sp = spacing * scale
    A, L, v = wave['amp'] * scale, max(1.0, wave['length'] * scale), wave['speed'] * scale
    out = []
    for i in range(segments):
        d = i * sp
        if d > s[-1]:
            break
        j = min(int(np.searchsorted(s, d, side='right')) - 1, len(P) - 2)
        u = (d - s[j]) / max(s[j + 1] - s[j], 1e-9)
        x, y = P[j] + (P[j + 1] - P[j]) * u
        # the direction of travel there (towards the head)
        tx, ty = P[j] - P[j + 1]
        m = np.hypot(tx, ty) or 1.0
        tx, ty = tx / m, ty / m
        e = A * _smooth(0, L * 0.3, d)
        ph = 2 * np.pi * (d - v * t) / L
        off = e * np.sin(ph)
        ang = np.arctan2(ty, tx) - np.arctan(e * (2 * np.pi / L) * np.cos(ph))
        kind = 'head' if i == 0 else 'tail' if i == segments - 1 else 'body'
        out.append((kind, i, float(x - ty * off), float(y + tx * off), float(ang), bool(tx < 0)))
    return out[::-1]


def draw_chain(canvas_rgb, canvas_a, frames_by_kind, pieces, scale=1.0, frame_index=0, ox=0.0, oy=0.0, n=SEGMENTS):
    """Draw the chain's pieces into a premultiplied canvas (H x W x 3, H x W), with Pillow's affine transform, as
    life.js does: the head and the tail show frame_index of their cycles, body segment i the body list's
    floor((i - 1) * len / (n - 2))-th frame."""
    from PIL import Image
    H, W = canvas_a.shape
    for kind, i, x, y, ang, flip in pieces:
        fl = frames_by_kind[kind]
        if kind == 'body':
            rgb, a, ax, ay = fl[int((i - 1) * len(fl) / (n - 2))]
        else:
            rgb, a, ax, ay = fl[frame_index % len(fl)]
        h, w = a.shape
        c, s_ = np.cos(ang), np.sin(ang)
        fy = -1.0 if flip else 1.0
        R = np.array([[scale * c, -scale * s_ * fy], [scale * s_, scale * c * fy]])
        Ri = np.linalg.inv(R)
        tx, ty = x - ox, y - oy
        a_, b_ = Ri[0]
        c_, d_ = Ri[1]
        coeffs = (a_, b_, ax - a_ * tx - b_ * ty, c_, d_, ay - c_ * tx - d_ * ty)
        # only the part of the canvas the piece can reach
        r = int(np.hypot(max(ax, w - ax), max(ay, h - ay)) * scale) + 3
        X0, Y0, X1, Y1 = max(0, int(tx) - r), max(0, int(ty) - r), min(W, int(tx) + r), min(H, int(ty) + r)
        if X1 <= X0 or Y1 <= Y0:
            continue
        co = (a_, b_, coeffs[2] + a_ * X0 + b_ * Y0, c_, d_, coeffs[5] + c_ * X0 + d_ * Y0)
        pm = np.dstack([rgb * a[..., None], a])
        im = Image.fromarray(np.clip(pm * 255 + 0.5, 0, 255).astype(np.uint8), 'RGBA')
        out = np.asarray(im.transform((X1 - X0, Y1 - Y0), Image.AFFINE, co, resample=Image.BILINEAR), np.float32) / 255
        al = out[..., 3]
        sl = (slice(Y0, Y1), slice(X0, X1))
        canvas_rgb[sl] = out[..., :3] + canvas_rgb[sl] * (1 - al[..., None])
        canvas_a[sl] = al + canvas_a[sl] * (1 - al)
