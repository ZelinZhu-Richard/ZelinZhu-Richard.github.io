"""New things painted into the Shanghai plate (the study, scene.py): the crescent moon, the Bund Bull on a small
plaza that opens off the promenade, a skewer stall beside it, strings of red lanterns between the promenade's lamps,
and the dark screen panels on two of Lujiazui's waterfront towers that the page draws its candlestick chart and its
ticker on.

Everything here draws into the study's canvas (scene.Canvas) the way the rest of the study does: colours, labels
(so the painter strokes it as the Bund or a tower), outlines for the chalk sketch (Canvas.line), lights (Canvas.dab,
with a role) and anchors for the moving layer (Canvas.anchors). Nothing here draws a random number from the scene's
own generator: each prop has its own seeded generator, so the rest of the picture keeps every choice it had.

The bull and the stall are drawn as lit 3D figures (rig.py) at the study's resolution and laid into the canvas: their
pixels take the label BUND (fine strokes, kept inside), so the painter repaints them with the Bund's small brushes.
"""
import numpy as np

import rig
from rig import Frame, Pose, Light, hexc

SKY, WATER, FAR, PUDONG, TOWER, BUND, GROUND, PUXI, BOAT = range(9)

PEOPLE_PX_M = 3000.0 / 790.0     # as life.py: scale 1 is a figure's size at the foot of the desktop picture
PHONE_LIFT = 1.25

# where the props stand, per form: the plaza (t range along the bank, how far inland it reaches), the bull and the
# stall (t, metres inland from the water's edge), the lanterns' stretch of promenade, the moon (x, y, r). The moon sits
# low enough to show in a laptop's usual window, which is wider than the picture and so crops its top (by about 180
# picture px at 1440 x 790, 290 at 1920 x 970), and, on the phone, right of what a narrow phone crops on the left
# (about 190 px at 390 x 844, 216 at 360 x 800)
PLACES = {
    'desktop': dict(plaza=(-218.0, -122.0, 40.0), bull=(-176.0, 28.0), stall=(-136.0, 25.5),
                    lanterns=(-60.0, 125.0), moon=(1560.0, 372.0, 15.0)),
    'phone': dict(plaza=(-200.0, -104.0, 40.0), bull=(-160.0, 28.0), stall=(-120.0, 25.5),
                  lanterns=(-50.0, 120.0), moon=(330.0, 1106.0, 11.5)),
}


def form_of(L):
    return 'desktop' if L['W'] > L['H'] else 'phone'


def pscale(L, Z):
    k = PHONE_LIFT if form_of(L) == 'phone' else 1.0
    return k * (L['f'] / Z) / PEOPLE_PX_M


# ------------------------------------------------------------------------------------------------
# laying a rendered figure into the study
# ------------------------------------------------------------------------------------------------
def lay(cv, rgb, a, x0, y0, lab=BUND, det=1.0, ang=None, angw=0.0):
    """Composite a figure rendered at the canvas's supersampled resolution, its top left at subpixel (x0, y0)."""
    h, w = a.shape
    X0, Y0 = int(round(x0)), int(round(y0))
    sx0, sy0 = max(0, -X0), max(0, -Y0)
    dx0, dy0 = max(0, X0), max(0, Y0)
    dx1, dy1 = min(cv.w, X0 + w), min(cv.h, Y0 + h)
    if dx1 <= dx0 or dy1 <= dy0:
        return
    src_a = a[sy0:sy0 + dy1 - dy0, sx0:sx0 + dx1 - dx0]
    src = rgb[sy0:sy0 + dy1 - dy0, sx0:sx0 + dx1 - dx0]
    sl = (slice(dy0, dy1), slice(dx0, dx1))
    cv.rgb[sl] += src_a[..., None] * (src - cv.rgb[sl])
    if cv.refl:
        cv.alpha[sl] += src_a * (1 - cv.alpha[sl])
        return
    hard = src_a > 0.5
    cv.oid[sl][hard] = cv.cur
    cv.lab[sl][hard] = lab
    cv.det[sl][hard] = det
    if ang is not None:
        cv.ang[sl][hard] = ang
        cv.angw[sl][hard] = angw


def trace(mask):
    """The outer outline of a binary mask, as an ordered list of (x, y) pixel corners (Moore neighbour tracing)."""
    m = np.pad(mask.astype(bool), 1)
    ys, xs = np.nonzero(m)
    if len(xs) == 0:
        return []
    i = int(np.argmin(ys * m.shape[1] + xs))
    start = (int(ys[i]), int(xs[i]))
    nb = [(-1, 0), (-1, 1), (0, 1), (1, 1), (1, 0), (1, -1), (0, -1), (-1, -1)]
    out = [start]
    cur, back = start, 6          # we came from the west
    for _ in range(m.size):
        found = False
        for k in range(8):
            d = (back + 1 + k) % 8
            y, x = cur[0] + nb[d][0], cur[1] + nb[d][1]
            if m[y, x]:
                back = (d + 4) % 8
                cur = (y, x)
                found = True
                break
        if not found or cur == start:
            break
        out.append(cur)
    return [(x - 1 + 0.5, y - 1 + 0.5) for y, x in out]


def simplify(pts, step):
    """Every step-th point of a closed outline, smoothed a little."""
    p = np.asarray(pts, np.float64)
    if len(p) < 4:
        return [tuple(q) for q in p]
    k = max(1, int(step))
    p = (np.roll(p, 1, 0) + 2 * p + np.roll(p, -1, 0)) / 4
    return [tuple(q) for q in p[::k]] + [tuple(p[0])]


# ------------------------------------------------------------------------------------------------
# the moon
# ------------------------------------------------------------------------------------------------
def moon(cv, L):
    """A thin crescent, pale and cool (a night painting's moon, not a coin): its lit limb on the lower right, a faint
    earthshine on the rest of the disc, a soft halo in the haze round it."""
    if cv.refl:
        return
    x, y, r = PLACES[form_of(L)]['moon']
    cv.begin()
    halo = np.array([0x2c, 0x27, 0x52], np.float32) / 255
    for k in np.linspace(3.6, 1.3, 10):
        cv.ellipse(x, y, r * k, r * k, halo, n=56, lab=SKY, det=0.0, a=0.05)
    cv.begin()
    cv.ellipse(x, y, r, r, np.array([0x20, 0x1e, 0x40], np.float32) / 255, n=56, lab=TOWER, det=1.0)
    t = np.linspace(0, 2 * np.pi, 96, endpoint=False)
    outer = np.stack([x + r * np.cos(t), y + r * np.sin(t)], 1)
    cx2, cy2, r2 = x - 0.42 * r, y - 0.30 * r, 0.93 * r
    keep = np.hypot(outer[:, 0] - cx2, outer[:, 1] - cy2) > r2
    # the lit limb: the outer arc where it is outside the shadow disc, back along the shadow disc's edge
    arc = outer[keep]
    # rotate so the arc is contiguous
    idx = np.nonzero(keep)[0]
    gaps = np.nonzero(np.diff(idx) > 1)[0]
    if len(gaps):
        j = gaps[0] + 1
        arc = np.vstack([outer[idx[j:]], outer[idx[:j]]])
    a0 = np.arctan2(arc[-1, 1] - cy2, arc[-1, 0] - cx2)
    a1 = np.arctan2(arc[0, 1] - cy2, arc[0, 0] - cx2)
    if a1 > a0:
        a1 -= 2 * np.pi
    inner = np.stack([cx2 + r2 * np.cos(np.linspace(a0, a1, 40)), cy2 + r2 * np.sin(np.linspace(a0, a1, 40))], 1)
    lit = np.array([0xec, 0xe8, 0xf6], np.float32) / 255
    rim = np.array([0xc8, 0xc4, 0xe4], np.float32) / 255

    def col(yy, xx):
        # brightest along the limb, a little cooler towards the horns
        d = np.clip((np.hypot(xx - x, yy - y) - (r - 3.0)) / 3.0, 0, 1)
        return rim + (lit - rim) * d[..., None]
    cv.poly([tuple(p) for p in arc] + [tuple(p) for p in inner], col, lab=TOWER, det=1.0)
    cv.line([tuple(p) for p in outer] + [tuple(outer[0])], 0.8, closed=True)
    cv.line([tuple(p) for p in inner], 0.6)
    cv.anchors['moon'] = dict(x=float(x), y=float(y), r=float(r))


# ------------------------------------------------------------------------------------------------
# the plaza off the promenade
# ------------------------------------------------------------------------------------------------
def plaza(cv, cam, L, bank, tex):
    """A small paved plaza opening off the promenade (inland of its walking lanes), where the bull stands, with a
    rounded kerb; the trees and the road's edge give way to it."""
    if cv.refl:
        return
    t0, t1, depth = PLACES[form_of(L)]['plaza']
    mid, half = (t0 + t1) / 2, (t1 - t0) / 2

    def edge(k):
        # the plaza's inland edge at fraction k along it: square-ish, its corners rounded
        u = (k - 0.5) * 2
        return 17.0 + (depth - 17.0) * np.clip((1 - abs(u) ** 6) ** 0.5, 0, 1)
    ks = np.linspace(0, 1, 60)
    outer = [cam.p(*_xz(bank.w(t0 + (t1 - t0) * k, edge(k)))) for k in ks]
    inner = [cam.p(*_xz(bank.w(t, 17.0))) for t in np.linspace(t1, t0, 12)]
    prom = np.array([0x2b, 0x25, 0x33], np.float32) / 255
    cv.poly(outer + inner, lambda yy, xx: prom * 1.08 * (1 + 0.10 * tex(yy, xx)[..., None]), lab=GROUND, det=0.4)
    # the kerb round it
    kerb = np.array([0x3a, 0x30, 0x40], np.float32) / 255
    rim_o = [cam.p(*_xz(bank.w(t0 + (t1 - t0) * k, edge(k) + 2.2))) for k in ks]
    cv.poly(rim_o + outer[::-1], kerb, lab=GROUND, det=0.5)
    cv.line(outer, 0.7)
    # paving: a few faint joints across it, and a pool of warm light round the stall
    return dict(t0=t0, t1=t1, depth=depth, mid=mid, half=half)


def _xz(p):
    return (p[0], 0.0, p[1])


def in_plaza(L, t, margin=6.0):
    t0, t1, _ = PLACES[form_of(L)]['plaza']
    return t0 - margin <= t <= t1 + margin


# ------------------------------------------------------------------------------------------------
# the bull
# ------------------------------------------------------------------------------------------------
# lit by the promenade's lamps (warm, from the river side, the right), the floodlit Bund behind it (pale, from the
# left), a rose rim from Pudong, and the stall's warm lamp
BULL_LIGHT = Light(amb='#2e2844', key='#e8b880', key_dir=(0.75, 0.55, 0.45), fill='#6a6490', fill_dir=(-0.85, 0.2, 0.4),
                   rim='#b070a8', rim_dir=(0.7, 0.4, -0.5))
BRONZE = hexc('#5c3e26')
BRONZE_D = hexc('#3a2618')
POLISH = hexc('#b89050')


def draw_bull(fr, k=1.0):
    """The charging bull in profile, facing right (towards the river and Pudong), on its low plinth: head down, horns
    forward, shoulders up, the near foreleg lifted, the hind legs driving, the tail whipped up in an S. k scales it
    (1 = 62 px from the plinth's back to the horns' tips). The polished nose and horns catch the light."""
    pose = Pose(0.0)

    def S(f, u, r=0.0):
        return pose.s(f * k, u * k, r * k)[0]
    lines = []
    # the plinth: dark granite, its top lit
    gran, gran_top = hexc('#2a2632'), hexc('#5c5466')
    top = [S(-32, 0, -9), S(34, 0, -9), S(34, 0, 9), S(-32, 0, 9)]
    front = [S(-32, 0, 9), S(34, 0, 9), S(34, -5.5, 9), S(-32, -5.5, 9)]
    fr.poly(top, gran_top, normal=(0, 0.9, 0.4))
    fr.poly(front, gran, normal=(0, -0.1, 1))
    fr.poly([S(34, 0, -9), S(35.5, 0, -8), S(35.5, -5.5, -8), S(34, -5.5, 9)], gran * 0.8, normal=(1, 0, 0.3))
    lines.append([S(-32, 0, 9), S(34, 0, 9), S(34, -5.5, 9), S(-32, -5.5, 9), S(-32, 0, 9)])

    def leg(hip, knee, hoof, r, r0=3.2, r1=2.0, shade=1.0):
        c = BRONZE * shade
        fr.capsule(S(*hip, r), S(*knee, r), r0 * k, r1 * k * 1.05, c, gloss=0.25)
        fr.capsule(S(*knee, r), S(*hoof, r), r1 * k, 1.5 * k, c, gloss=0.25)
        fr.ellipse(S(hoof[0] + 0.6, hoof[1] + 0.4, r), 1.9 * k, 1.1 * k, hexc('#2a1c14'), gloss=0.4)

    # far legs first (behind the body), darker
    leg((-12.5, 15.0), (-15.0, 7.5), (-12.0, 0.4), -4.0, shade=0.7)
    leg((11.0, 14.0), (14.5, 6.5), (17.0, 0.4), -4.0, r0=3.0, shade=0.7)
    # the tail: from the rump, up in an S, a tuft at the tip
    tail = [(-24.0, 22.0), (-27.5, 25.0), (-29.0, 29.5), (-27.0, 33.5), (-23.5, 34.5), (-21.5, 32.5)]
    for i in range(len(tail) - 1):
        fr.capsule(S(*tail[i], -0.5), S(*tail[i + 1], -0.5), (1.3 - 0.08 * i) * k, (1.22 - 0.08 * i) * k, BRONZE,
                   gloss=0.3)
    fr.ellipse(S(-21.0, 31.2, -0.5), 1.9 * k, 2.4 * k, BRONZE * 0.9, rot=0.5, gloss=0.3)
    # the body: haunch, barrel, the high shoulder
    fr.ellipse(S(-13.5, 19.5, 0), 11.0 * k, 10.0 * k, BRONZE, gloss=0.35)
    fr.ellipse(S(-1.0, 17.5, 0), 15.5 * k, 9.2 * k, BRONZE, gloss=0.3)
    fr.ellipse(S(10.5, 19.5, 0), 10.5 * k, 11.0 * k, BRONZE, gloss=0.35)
    # the far horn, behind the head
    hp = [(23.0, 16.5, -2.6), (26.0, 20.6, -3.6), (29.8, 22.4, -3.4), (32.6, 21.6, -2.4)]
    for i in range(3):
        fr.capsule(S(*hp[i]), S(*hp[i + 1]), (1.3 - 0.33 * i) * k, (1.0 - 0.33 * i) * k, POLISH * 0.7, gloss=0.6)
    # the neck and the lowered head
    fr.capsule(S(14.0, 20.5, 0), S(22.5, 13.5, 0), 8.2 * k, 6.0 * k, BRONZE, gloss=0.3)
    fr.capsule(S(22.5, 14.0, 0), S(29.5, 7.0, 0), 5.4 * k, 3.6 * k, BRONZE, gloss=0.3)
    fr.ellipse(S(30.8, 5.8, 0.3), 3.3 * k, 2.8 * k, POLISH, gloss=0.8)            # the rubbed-bright nose
    fr.ellipse(S(32.4, 5.4, 1.2), 0.7 * k, 0.55 * k, hexc('#24160e'))          # nostril
    fr.ellipse(S(25.6, 12.2, 3.2), 0.9 * k, 0.75 * k, hexc('#20140c'), gloss=0.6)  # eye
    fr.ellipse(S(22.0, 16.0, 4.0), 2.0 * k, 1.1 * k, BRONZE * 0.85, rot=-0.5)     # ear
    # the near horn, polished: out of the poll, forward and up, its tip turning in (the far one is behind the head)
    hp = [(23.5, 16.0, 3.0), (26.5, 19.6, 4.2), (30.5, 21.0, 4.0), (33.6, 19.8, 2.8)]
    for i in range(3):
        fr.capsule(S(*hp[i]), S(*hp[i + 1]), (1.45 - 0.35 * i) * k, (1.1 - 0.35 * i) * k, POLISH, gloss=0.9)
    # the near legs, in front: the foreleg lifted and bent, the hind leg driving back
    leg((13.5, 14.5), (20.5, 8.0), (17.5, 2.6), 4.0, r0=3.3)
    leg((-15.5, 15.5), (-20.5, 7.5), (-25.5, 0.4), 4.0, r0=3.6)
    # the muscle's light: a soft sheen on the shoulder and the haunch where the lamps catch the bronze
    fr.ellipse(S(12.5, 24.0, 3.0), 4.0 * k, 3.0 * k, BRONZE * 1.25, gloss=0.7)
    fr.ellipse(S(-12.0, 23.5, 3.0), 4.2 * k, 3.0 * k, BRONZE * 1.2, gloss=0.7)
    # where the cat sits: the dip of the back, just behind the shoulders
    back = S(-4.0, 26.7, 0)
    return lines, back


def bull(cv, cam, L, bank):
    """Draw the bull into the study, standing on the plaza facing the river. Records its anchor (where it stands,
    its scale, where on its back a cat can sit) and its outline for the sketch."""
    if cv.refl:
        return
    t, off = PLACES[form_of(L)]['bull']
    X, Z = bank.w(t, off)
    x, y = cam.p(X, 0, Z)
    s = pscale(L, Z)
    ss = cv.ss
    k = s * ss
    w, h = int(80 * k) + 8, int(52 * k) + 8
    ax, ay = int(36 * k) + 4, int(40 * k) + 4
    fr = Frame(w, h, ax, ay, ss=6, light=BULL_LIGHT)
    lines, back = draw_bull(fr, k)
    rgb, a = fr.done()
    cv.begin()
    lay(cv, rgb, a, x * ss - ax, y * ss - ay, lab=BUND, det=1.0)
    # the outline for the sketch, from the figure's own silhouette
    out = trace(a > 0.45)
    if out:
        pts = [((px - ax) / ss + x, (py - ay) / ss + y) for px, py in simplify(out, 3 * ss)]
        cv.line(pts, 0.9, closed=True)
    for ln in lines:
        cv.line([(x + p[0] / ss, y - p[1] / ss) for p in ln], 0.6)
    bx, by = x + back[0] / ss, y - back[1] / ss
    cv.anchors['bull'] = dict(t=float(t), off=float(off), x=float(x), y=float(y), Z=float(Z), s=float(s),
                              back=(float(bx), float(by)),
                              box=[float(x - 34 * s), float(y - 36 * s), float(x + 36 * s), float(y + 6 * s)])


# ------------------------------------------------------------------------------------------------
# the skewer stall
# ------------------------------------------------------------------------------------------------
STALL_LIGHT = Light(amb='#3a3250', key='#ffc070', key_dir=(0.2, 0.75, 0.6), fill='#7a7298', fill_dir=(-0.85, 0.2, 0.4),
                    rim='#c07ab0', rim_dir=(0.7, 0.4, -0.5))


def draw_stall(fr, k=1.0):
    """A small skewer cart, seen side on: a dark red body on two wheels, a grill of glowing coals with a row of
    skewers on top, a striped awning on four poles, a bare bulb under it. Faces right (its counter towards the
    walkway). Returns the grill's centre (sprite px, y up) and the bulb's."""
    pose = Pose(0.0)

    def S(f, u, r=0.0):
        return pose.s(f * k, u * k, r * k)[0]
    body, body_d = hexc('#7a2a2a'), hexc('#3a1a20')
    steel = hexc('#8a8494')
    # the far poles
    for f in (-9.0, 9.0):
        fr.capsule(S(f, 4, -4.5), S(f, 21, -4.5), 0.38 * k, 0.34 * k, steel * 0.6)
    # the cart's body: its near side and its top
    fr.poly([S(-9.5, 3.5, 4.5), S(9.5, 3.5, 4.5), S(9.5, 11, 4.5), S(-9.5, 11, 4.5)], body, normal=(0, 0, 1))
    fr.poly([S(-9.5, 11, -4.5), S(9.5, 11, -4.5), S(9.5, 11, 4.5), S(-9.5, 11, 4.5)], body * 1.25, normal=(0, 1, 0.3))
    fr.poly([S(9.5, 3.5, 4.5), S(10.4, 3.5, 0), S(10.4, 11, 0), S(9.5, 11, 4.5)], body_d, normal=(1, 0, 0.2))
    # a pale band and a small hatch on the side
    fr.poly([S(-9.5, 9.0, 4.6), S(9.5, 9.0, 4.6), S(9.5, 9.9, 4.6), S(-9.5, 9.9, 4.6)], hexc('#d8c8a8'),
            normal=(0, 0, 1))
    fr.poly([S(-6.0, 4.6, 4.6), S(-1.0, 4.6, 4.6), S(-1.0, 8.0, 4.6), S(-6.0, 8.0, 4.6)], body_d, normal=(0, 0, 1))
    # the grill: a dark tray, coals glowing, skewers across it
    fr.poly([S(-6.5, 11, -3.2), S(7.5, 11, -3.2), S(7.5, 12.2, 3.2), S(-6.5, 12.2, 3.2)], hexc('#1e1a20'),
            normal=(0, 1, 0.3))
    for f in np.linspace(-5.5, 6.5, 7):
        fr.ellipse(S(f, 11.9, 0.0), 1.1 * k, 0.6 * k, hexc('#ff8a3a'), emissive=0.95)
    for f in np.linspace(-5.0, 6.0, 9):
        fr.capsule(S(f, 12.4, -3.0), S(f + 0.4, 12.6, 3.4), 0.32 * k, 0.28 * k, hexc('#a0603a'), gloss=0.3)
        fr.capsule(S(f + 0.1, 12.5, 0.5), S(f + 0.3, 12.6, 2.4), 0.55 * k, 0.5 * k, hexc('#8a3a22'), gloss=0.4)
    fr.glow(S(0.5, 12.6, 0), 3.2 * k, hexc('#ff7a30') * 0.7, k=0.55)
    # wheels
    for f in (-6.0, 6.0):
        fr.ellipse(S(f, 3.2, 5.0), 3.0 * k, 3.0 * k, hexc('#1a1620'))
        fr.ellipse(S(f, 3.2, 5.2), 1.1 * k, 1.1 * k, steel * 0.8, gloss=0.4)
    # the near poles and the awning: red and cream stripes, sloping down to the front
    for f in (-9.0, 9.0):
        fr.capsule(S(f, 11, 4.5), S(f, 21, 4.5), 0.38 * k, 0.34 * k, steel)
    n = 8
    for i in range(n):
        f0, f1 = -10.5 + 21.0 * i / n, -10.5 + 21.0 * (i + 1) / n
        col = hexc('#c23a34') if i % 2 == 0 else hexc('#e4d6bc')
        fr.poly([S(f0, 22.2, -5.5), S(f1, 22.2 - 1.0 * (i + 1) / n, -5.5), S(f1, 20.4 - 1.0 * (i + 1) / n, 6.0),
                 S(f0, 20.4, 6.0)], col, normal=(0.1, 0.8, 0.5))
    # the scalloped front edge
    for i in range(n):
        f0 = -10.5 + 21.0 * (i + 0.5) / n
        col = hexc('#c23a34') if i % 2 == 0 else hexc('#e4d6bc')
        fr.ellipse(S(f0, 20.0 - 1.0 * (i + 0.5) / n, 6.0), 1.25 * k, 0.9 * k, col * 0.85)
    # the bulb under the awning
    fr.line([S(1.0, 20.0, 1.0), S(1.0, 17.6, 1.0)], 0.25 * k, hexc('#2a2430'))
    fr.glow(S(1.0, 17.2, 1.0), 2.6 * k, hexc('#ffd080') * 0.9, k=0.8)
    fr.ellipse(S(1.0, 17.2, 1.0), 0.7 * k, 0.8 * k, hexc('#fff0c8'), emissive=1.0)
    return S(0.5, 12.8, 0), S(1.0, 17.2, 1.0)


def stall(cv, cam, L, bank):
    if cv.refl:
        return
    t, off = PLACES[form_of(L)]['stall']
    X, Z = bank.w(t, off)
    x, y = cam.p(X, 0, Z)
    s = pscale(L, Z)
    ss = cv.ss
    k = s * ss
    w, h = int(30 * k) + 8, int(32 * k) + 8
    ax, ay = int(14 * k) + 4, int(26 * k) + 4
    # a pool of warm light on the paving round it
    cv.begin()
    cv.ellipse(x + 1 * s, y + 1.5 * s, 16 * s, 4.5 * s, np.array([0x4a, 0x38, 0x3a], np.float32) / 255, n=28,
               lab=GROUND, det=0.4, a=0.55)
    fr = Frame(w, h, ax, ay, ss=6, light=STALL_LIGHT)
    grill, bulb = draw_stall(fr, k)
    rgb, a = fr.done()
    cv.begin()
    lay(cv, rgb, a, x * ss - ax, y * ss - ay, lab=BUND, det=1.0)
    out = trace(a > 0.45)
    if out:
        cv.line([((px - ax) / ss + x, (py - ay) / ss + y) for px, py in simplify(out, 3 * ss)], 0.8, closed=True)
    gx, gy = x + grill[0] / ss, y - grill[1] / ss
    bx, by = x + bulb[0] / ss, y - bulb[1] / ss
    cv.dab(bx, by, max(1.3, 1.2 * s), max(1.3, 1.2 * s), 0.0, np.array([1.0, 0.86, 0.6], np.float32), 0.8, Z=Z,
           kind='lamp', role='stall_bulb')
    cv.anchors['stall'] = dict(t=float(t), off=float(off), x=float(x), y=float(y), Z=float(Z), s=float(s),
                               grill=(float(gx), float(gy)), bulb=(float(bx), float(by)))


# ------------------------------------------------------------------------------------------------
# red lanterns strung between the promenade's lamps
# ------------------------------------------------------------------------------------------------
def lantern_strings(cv, cam, L, bank, rng):
    """Strings of small red lanterns hung between the lamp heads along part of the promenade: a thin dark cord
    sagging between each pair of lamps (a catenary), five to nine little lanterns hanging from it, each a red oval
    with a warm core, and a soft red spill on the paving under the string. Every third lantern is also a soft red
    light the page twinkles (role 'redlantern')."""
    if cv.refl:
        return
    t0, t1 = PLACES[form_of(L)]['lanterns']
    lamps = [a for a in cv.anchors.get('plamps', []) if t0 <= a['t'] <= t1]
    lamps.sort(key=lambda a: a['t'])
    red, red_hi = np.array([0xb8, 0x22, 0x28], np.float32) / 255, np.array([0xff, 0xa0, 0x6a], np.float32) / 255
    cap = np.array([0x3a, 0x22, 0x1c], np.float32) / 255
    cord = np.array([0x14, 0x10, 0x1c], np.float32) / 255
    spill = np.array([0x8a, 0x2a, 0x2c], np.float32) / 255
    out = []
    cv.begin()
    k = 0
    for a, b in zip(lamps[:-1], lamps[1:]):
        s = (a['s'] + b['s']) / 2
        p0, p1 = a['head'], b['head']
        span = float(np.hypot(p1[0] - p0[0], p1[1] - p0[1]))
        sag = max(2.5, 0.12 * span)

        def at(u):
            return (p0[0] + (p1[0] - p0[0]) * u, p0[1] + (p1[1] - p0[1]) * u + sag * (np.cosh((u - 0.5) * 2.2) -
                                                                                       np.cosh(1.1)) / (1 - np.cosh(1.1)) + 0.5)
        pts = [at(u) for u in np.linspace(0, 1, 20)]
        for q0, q1 in zip(pts[:-1], pts[1:]):
            cv.poly([(q0[0], q0[1] - 0.32), (q1[0], q1[1] - 0.32), (q1[0], q1[1] + 0.32), (q0[0], q0[1] + 0.32)], cord,
                    lab=GROUND, det=1.0, a=0.95)
        cv.line(pts, 0.5, kind='tick')
        # the cord again as fine touches laid last (the brushwork would melt a line this thin into the paving)
        for q0, q1 in zip(pts[:-1:2], pts[2::2]):
            cv.dab((q0[0] + q1[0]) / 2, (q0[1] + q1[1]) / 2, np.hypot(q1[0] - q0[0], q1[1] - q0[1]) + 0.3, 0.55,
                   np.arctan2(q1[1] - q0[1], q1[0] - q0[0]), cord, 0.7)
        # the light they throw on the paving under the string
        g0, g1 = a['foot'], b['foot']
        gm = ((g0[0] + g1[0]) / 2, (g0[1] + g1[1]) / 2 + 0.6 * s)
        cv.ellipse(gm[0], gm[1], span * 0.36, max(1.0, span * 0.06), spill, n=24, lab=GROUND, det=0.3, a=0.06)
        n = int(np.clip(span / 5.0, 5, 9))
        for j in range(n):
            u = (j + 0.5 + rng.uniform(-0.08, 0.08)) / n
            x, y = at(u)
            y += 1.0 + 0.6 * s
            rx, ry = 1.0, 1.45
            cv.poly([(x - 0.15, y - ry - 0.8), (x + 0.15, y - ry - 0.8), (x + 0.15, y - ry), (x - 0.15, y - ry)], cord,
                    lab=GROUND, det=1.0)
            cv.ellipse(x, y, rx, ry, red * rng.uniform(0.78, 0.95), n=14, lab=GROUND, det=1.0)
            cv.poly([(x - 0.75, y - ry - 0.1), (x + 0.75, y - ry - 0.1), (x + 0.75, y - ry + 0.45),
                     (x - 0.75, y - ry + 0.45)], cap, lab=GROUND, det=1.0)
            Z = a['Z'] + (b['Z'] - a['Z']) * u
            # each lantern as touches laid last, so it stays a little red oval with a warm heart: the red paper, its
            # dark cap, the candle's glow in it
            cv.dab(x, y, 2.0, 1.6, np.pi / 2, red * rng.uniform(1.05, 1.2), 0.9)
            cv.dab(x, y - ry + 0.1, 1.2, 0.5, 0.0, cap, 0.8)
            cv.dab(x, y + 0.2, 0.9, 0.8, np.pi / 2, red_hi * rng.uniform(0.8, 0.95), rng.uniform(0.5, 0.65), Z=Z,
                   kind='lamp', role='redlantern')
            if k % 3 == 0:
                out.append((float(x), float(y), float(Z)))
            k += 1
    cv.anchors['redlanterns'] = out


# ------------------------------------------------------------------------------------------------
# the screens on two waterfront towers (the page draws the chart and the ticker on them)
# ------------------------------------------------------------------------------------------------
GLASS = np.array([0x14, 0x13, 0x2e], np.float32) / 255
CHART_UP, CHART_DOWN = np.array([0xc4, 0x52, 0x5c], np.float32) / 255, np.array([0x4c, 0x9c, 0x7a], np.float32) / 255


def chart_walk(n, seed=5):
    """A short candlestick walk that rises with pullbacks (the plate's resting chart; the page draws its own over it)."""
    rng = np.random.default_rng(seed)
    out, c = [], 100.0
    for j in range(n):
        o = c + rng.uniform(-0.2, 0.2)
        down = (j % 4 == 2) or rng.random() < 0.15
        c = o + (-1.0 if down else 1.3) * rng.uniform(0.6, 1.6)
        out.append((o, c, max(o, c) + rng.uniform(0.1, 0.7), min(o, c) - rng.uniform(0.1, 0.7)))
    return out


def screen(cv, F, kind, u0, u1, v0, v1):
    """A dark glass panel on a tower's face (a media facade): part of the facade, without a frame, a few lines of its
    mesh; on the chart's tower a dim finished chart rests on it (the picture without JavaScript; the page covers it
    with its own). Records its corners for the page: top left, top right, bottom right, bottom left."""
    q = F.pts([(u0, v1), (u1, v1), (u1, v0), (u0, v0)])

    def mesh(yy, xx):
        u, v = F.uv(yy, xx)
        m = 0.5 + 0.5 * np.cos((v - v0) / max(1.0, (v1 - v0) / 14) * 2 * np.pi)
        return GLASS * (1.0 + 0.08 * m[..., None])
    cv.poly(q, mesh, lab=TOWER, det=1.0, ang=0.0, angw=0.4)
    cv.line(q + [q[0]], 0.5, kind='tick', closed=True)
    if kind == 'chart':
        cs = chart_walk(10)
        lo, hi = min(c[3] for c in cs), max(c[2] for c in cs)
        du = (u1 - u0) / len(cs)
        vv = lambda p: v0 + (v1 - v0) * (0.12 + 0.76 * (p - lo) / (hi - lo))
        for j, (o, c, h, l) in enumerate(cs):
            um = u0 + du * (j + 0.5)
            col = (CHART_UP if c >= o else CHART_DOWN) * 0.42 + GLASS * 0.58
            cv.poly(F.pts([(um - du * 0.05, vv(h)), (um + du * 0.05, vv(h)), (um + du * 0.05, vv(l)),
                           (um - du * 0.05, vv(l))]), col, lab=TOWER, det=1.0)
            b0, b1 = vv(max(o, c)), vv(min(o, c))
            b0 = max(b0, b1 + 0.6)
            cv.poly(F.pts([(um - du * 0.3, b0), (um + du * 0.3, b0), (um + du * 0.3, b1), (um - du * 0.3, b1)]), col,
                    lab=TOWER, det=1.0)
    if not cv.refl:
        cv.anchors[kind] = dict(quad=[(float(x), float(y)) for x, y in q])
    return q


def clear_dabs(cv, quad, since):
    """Drop the lights painted on a screen (they were drawn with the tower's own random draws, kept as they were)."""
    xs, ys = [p[0] for p in quad], [p[1] for p in quad]
    x0, x1, y0, y1 = min(xs) - 1.5, max(xs) + 1.5, min(ys) - 1.5, max(ys) + 1.5
    cv.dabs[since:] = [d for d in cv.dabs[since:] if not (x0 <= d['x'] <= x1 and y0 <= d['y'] <= y1)]
