"""The Shanghai painting's new life (this pass): what life.py adds to the scene data and the sprite sheets.

  the dragon        a chain actor that comes out of the clouds every 60 to 120 s, swims in slow S-curves behind and
                    between the Lujiazui towers, loops once round the Pearl Tower's upper sphere (behind the shaft
                    above it, in front of the columns below it: the occluder mask does that) and slips away into
                    cloud; two routes, one each way
  the porpoises     two finless porpoises that come up beside the boats (each every 20 to 50 s), rolling or leaping,
                    and now and then a mother and calf leaping together
  the cat and bull  (life.py) the tabby's route now ends, once a loop, on the bronze bull's back
  pigeons           four on the river wall, pecking; now and then they all take off, circle over the water and land
  sky lanterns      rising from the plaza in ones and twos, about one a minute, drifting up and away towards Pudong
  the second cat    cream, asleep in a loaf on the wall under her lamp: she looks round, gets up, walks a few steps
  the stall         the seller fanning his grill, a thread of smoke, the coals' glow, the bulb
  clouds            two slow night clouds drifting across the sky right of the words
  lights            the red lanterns along the promenade, the grill, the stall's bulb
  extras            the occluders and their mask, the candlestick chart's and the ticker's quads, the fireworks

Places come from the scene's own geometry (scene.py, props.py anchors), as life.py's do.
"""
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

import scene
import critters as CR
import dragon as DR
import engine as EN

SKY, WATER, FAR, PUDONG, TOWER, BUND, GROUND, PUXI, BOAT = range(9)


def r1(v):
    return round(float(v), 1)


def r3(v):
    return round(float(v), 3)


def pts(seq):
    return [[int(round(float(x))), int(round(float(y)))] for x, y in seq]


# ------------------------------------------------------------------------------------------------
# frames
# ------------------------------------------------------------------------------------------------
FPS = dict(dragonHead=4.0, dragonBody=4.0, dragonTail=4.0, porpLeap=11.0, porpPair=11.0, porpRoll=8.0,
           pigeonSit=3.0, pigeonFly=10.0, pigeonLand=5.0, lantern=5.0, loafSleep=1.6, loafLook=1.4, cat2Walk=6.0,
           cat2Stretch=2.5, cat2Settle=3.0, catJump=8.0, catJumpDown=8.0, vendor=3.0, smoke=5.0, cloudA=1.0,
           cloudB=1.0)


def frames_small(rise):
    """The new small figures (they go on the first sheet, painted like the walkers)."""
    out = {}
    out.update(CR.pigeon_frames())
    out['lantern'] = CR.lantern_frames()
    out.update(CR.loaf_frames())
    up = CR.jump_frames(rise)
    out['catJump'] = up
    out['catJumpDown'] = [up[3], up[2], up[1], up[0]]
    out['vendor'] = CR.vendor_frames()
    out['smoke'] = CR.smoke_frames()
    return out


def frames_big():
    """The dragon, the porpoises and the clouds (the second sheet)."""
    out = DR.frames(1.0, 4)
    out['porpLeap'] = CR.leap_frames()
    out['porpPair'] = CR.leap_frames(calf=0.62)
    out['porpRoll'] = CR.roll_frames()
    out['cloudA'] = [CR.cloud_frame(11)]
    out['cloudB'] = [CR.cloud_frame(12, W=260, H=84, strength=0.34)]
    return out


NO_PAINT = ('lantern', 'smoke', 'cloudA', 'cloudB', 'catJump', 'catJumpDown', 'porpLeap', 'porpPair', 'porpRoll')


# ------------------------------------------------------------------------------------------------
# the dragon's routes
# ------------------------------------------------------------------------------------------------
def _touch(P, cx, cy, r, cw, leaving=False):
    """The angle (degrees) where the line from P (or, leaving, to P) touches the circle, met going round it clockwise
    on screen (cw: the angle grows) or the other way: so the route joins its loop without a corner."""
    dx, dy = P[0] - cx, P[1] - cy
    phi, a = np.arctan2(dy, dx), np.arccos(min(1.0, r / np.hypot(dx, dy)))
    for th in (phi + a, phi - a):
        T = np.array([cx + r * np.cos(th), cy + r * np.sin(th)])
        tang = np.array([-np.sin(th), np.cos(th)]) * (1 if cw else -1)
        v = (np.array(P) - T) if leaving else (T - np.array(P))
        if v @ tang > 0:
            return np.degrees(th)
    raise ValueError('no tangent')


def _arc(cx, cy, r, a0, a1, cw, min_turns=1.05, step=8.0):
    """Points round the circle from a0 to a1 (degrees) the given way, at least min_turns times round."""
    sweep = ((a1 - a0) if cw else (a0 - a1)) % 360.0
    while sweep < 360.0 * min_turns:
        sweep += 360.0
    n = int(np.ceil(sweep / step))
    return [(cx + r * np.cos(np.radians(a0 + (1 if cw else -1) * sweep * i / n)),
             cy + r * np.sin(np.radians(a0 + (1 if cw else -1) * sweep * i / n))) for i in range(n + 1)]


def _even(P, step):
    """A centripetal Catmull-Rom curve through P (it never overshoots, however unevenly P is spaced), resampled at
    one even spacing near step. life.js draws a plain (uniform) Catmull-Rom through a path's places, which overshoots
    where places are spaced unevenly: a small wiggle the dragon's body then flips over as it passes. Through evenly
    spaced places it follows this curve. Returns the places and each one's distance along the curve."""
    P = [np.array(p, float) for p in P]
    Q = [2 * P[0] - P[1]] + P + [2 * P[-1] - P[-2]]
    dense = [P[0]]
    for i in range(1, len(Q) - 2):
        p0, p1, p2, p3 = Q[i - 1], Q[i], Q[i + 1], Q[i + 2]
        t0 = 0.0
        t1 = t0 + max(np.hypot(*(p1 - p0)), 1e-6) ** 0.5
        t2 = t1 + max(np.hypot(*(p2 - p1)), 1e-6) ** 0.5
        t3 = t2 + max(np.hypot(*(p3 - p2)), 1e-6) ** 0.5
        for t in np.linspace(t1, t2, 24)[1:]:
            a1 = (t1 - t) / (t1 - t0) * p0 + (t - t0) / (t1 - t0) * p1
            a2 = (t2 - t) / (t2 - t1) * p1 + (t - t1) / (t2 - t1) * p2
            a3 = (t3 - t) / (t3 - t2) * p2 + (t - t2) / (t3 - t2) * p3
            b1 = (t2 - t) / (t2 - t0) * a1 + (t - t0) / (t2 - t0) * a2
            b2 = (t3 - t) / (t3 - t1) * a2 + (t - t1) / (t3 - t1) * a3
            dense.append((t2 - t) / (t2 - t1) * b1 + (t - t1) / (t2 - t1) * b2)
    dense = np.array(dense)
    seg = np.hypot(*np.diff(dense, axis=0).T)
    s = np.concatenate([[0.0], np.cumsum(seg)])
    n = max(1, int(round(s[-1] / step)))
    at = np.linspace(0, s[-1], n + 1)
    return np.stack([np.interp(at, s, dense[:, 0]), np.interp(at, s, dense[:, 1])], 1), at


def _route(start, inn, cx, cy, r, cw, out, end, step):
    """One pass as three path steps (coming in from start as it fades in, the long middle round the sphere, going
    away as it fades out): the line in touches the circle, goes round it at least once, and leaves along the line
    out, and every place is evenly spaced."""
    a0 = _touch(inn[-1], cx, cy, r, cw)
    a1 = _touch(out[0], cx, cy, r, cw, leaving=True)
    P = [start] + list(inn) + _arc(cx, cy, r, a0, a1, cw) + list(out) + list(end)
    E, at = _even(P, step)
    # where the original places that end the fade in and begin the fade out now lie
    near = lambda q: int(np.argmin(np.hypot(E[:, 0] - q[0], E[:, 1] - q[1])))
    i1, i2 = near(inn[1]), near(out[-1])
    return E[1:i1 + 1], E[i1 + 1:i2 + 1], E[i2 + 1:]


def dragon_routes(form, sc):
    """Two routes (lists of path steps) and the scale, per form. Every via point keeps the whole dragon right of the
    words on a laptop and below them on a phone."""
    pa = sc['anchors']['pearl']
    cx, cy = pa['x0'], pa['yb'] - 272 * pa['s']           # the upper sphere's centre
    if form == 'desktop':
        k = 1.0
        r = 61.0
        # A: in from the right through the cloud bank, behind the Shanghai Tower, the SWFC and Jinmao's crown, round
        # the sphere (clockwise on screen: in front of the columns below it going left, behind the shaft above it
        # going right), round once more under it, and up into the clouds over the words' right
        inA = [(2500, 575), (2360, 590), (2230, 615), (2110, 655), (2010, 700), (1925, 752)]
        outA = [(1690, 720), (1655, 640), (1662, 540), (1722, 452), (1822, 405), (1950, 385), (2080, 375)]
        endA = [(2200, 368), (2320, 362), (2440, 358), (2560, 356)]
        startA = (2660, 560)
        # B: out of the upper cloud bank from the right, down round the sphere the other way (in front below it going
        # right, behind the shaft above it going left), and away to the right through the lower bank
        startB = (2330, 330)
        inB = [(2200, 345), (2060, 360), (1900, 380), (1760, 410), (1680, 470), (1668, 560), (1700, 640)]
        outB = [(1960, 760), (2050, 705), (2150, 660), (2260, 620), (2370, 590), (2480, 575)]
        endB = [(2600, 565), (2760, 560), (2900, 556)]
        speed, step = 82.0, 24.0
        hide = ([6, 12], [40, 75], [35, 70])
    else:
        k = 0.72
        r = 46.0
        inA = [(1150, 1172), (1060, 1196), (965, 1222), (870, 1246)]
        outA = [(540, 1238), (430, 1196), (320, 1172), (200, 1160), (80, 1158)]
        endA = [(-60, 1158), (-250, 1160)]
        startA = (1300, 1150)
        startB = (-240, 1170)
        inB = [(-60, 1172), (90, 1176), (230, 1188), (380, 1205), (520, 1228)]
        outB = [(800, 1262), (900, 1232), (1000, 1200), (1100, 1176)]
        endB = [(1220, 1160), (1330, 1150)]
        speed, step = 62.0, 18.0
        hide = ([6, 12], [40, 75], [35, 70])
    cyc = 'dragonHead'

    def path(via, alpha=None):
        st = {'do': 'path', 'via': pts(via), 'speed': speed, 'cycle': cyc}
        if alpha is not None:
            st['alpha'] = alpha
        return st
    a1, a2, a3 = _route(startA, inA, cx, cy, r, True, outA, endA, step)
    b1, b2, b3 = _route(startB, inB, cx, cy, r, False, outB, endB, step)
    script = [
        {'do': 'hide', 'seconds': hide[0]},
        {'do': 'teleport', 'to': pts([startA])[0], 'alpha': 0},
        path(a1, alpha=1),
        path(a2),
        path(a3, alpha=0),
        {'do': 'hide', 'seconds': hide[1]},
        {'do': 'teleport', 'to': pts([startB])[0], 'alpha': 0},
        path(b1, alpha=1),
        path(b2),
        path(b3, alpha=0),
        {'do': 'hide', 'seconds': hide[2]},
    ]
    return script, k, (cx, cy, r)


def dragon_actor(form, sc):
    script, k, loop = dragon_routes(form, sc)
    act = dict(id='dragon', kind='chain', segments=DR.SEGMENTS, spacing=r1(DR.SPACING * k), fps=4,
               frames=dict(head=[f'dragonHead_{i}' for i in range(4)],
                           body=[f'dragonBody_{i}' for i in range(DR.PIECES - 2)],
                           tail=[f'dragonTail_{i}' for i in range(4)]),
               wave=dict(amp=r1(DR.WAVE['amp'] * k), length=r1(DR.WAVE['length'] * k), speed=DR.WAVE['speed'] * k),
               script=script, scale=r3(k), layer='back', depth=1, shadow=False, reflect=False)
    return act, loop


# ------------------------------------------------------------------------------------------------
# the occluder mask
# ------------------------------------------------------------------------------------------------
def occ_mask(form, sc, loop):
    """Half the plate's size, grey: white where the plate covers what passes behind it (the far bank's towers and
    blocks, the cloud banks a little), black elsewhere. Under the Pearl Tower's upper sphere, where the dragon's loop
    passes in front of the columns, it is black, and the moon never covers anything."""
    L = sc['layout']
    W, H = L['W'], L['H']
    lab = sc['label']
    m = np.isin(lab, (TOWER, PUDONG)).astype(np.float32)
    m = ndi.binary_dilation(m > 0.5, iterations=1).astype(np.float32)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    mo = sc['anchors'].get('moon')
    if mo:
        m[np.hypot(xx - mo['x'], yy - mo['y']) < mo['r'] + 3] = 0
    cx, cy, r = loop
    pa = sc['anchors']['pearl']
    # the front of the loop: the sphere's lower part and the columns under it
    front = (np.abs(xx - cx) < 26 * pa['s'] + 6) & (yy > cy + 0.45 * 22.5 * pa['s']) & (yy < cy + r + 30 * pa['s'])
    m[front] = 0
    sky = lab == SKY
    d = sc['cloud'](yy[::2, ::2], xx[::2, ::2])
    d = np.repeat(np.repeat(d, 2, 0), 2, 1)[:H, :W]
    m = np.maximum(m, np.where(sky, np.clip(d * 0.55, 0, 0.55), 0))
    m = ndi.gaussian_filter(m, 0.8)
    half = m.reshape(H // 2, 2, W // 2, 2).mean(axis=(1, 3))
    return (np.clip(half, 0, 1) * 255 + 0.5).astype(np.uint8)


# ------------------------------------------------------------------------------------------------
# the porpoises, the pigeons, the lanterns, the second cat, the stall, the clouds
# ------------------------------------------------------------------------------------------------
def jump_geometry(g, sc, cat_k=1.0):
    """Where the tabby jumps onto the bull: the ground in front of its plinth, the dip of its back, her scale there,
    and how high the jump is in sprite px."""
    b = sc['anchors']['bull']
    s_b = b['s']
    bx, by = b['back']
    yg = b['y'] + (5.5 * np.cos(np.radians(12)) + 9 * np.sin(np.radians(12))) * s_b + 2.0
    Z = g.cam.f * g.cam.eh / (yg - g.cam.yh)
    sc_ = g.pscale(Z) * cat_k
    return dict(ground=(bx, yg), back=(bx, by), scale=sc_, rise=(yg - by) / sc_)


def porp_scale(g, y):
    """A porpoise's scale at row y (its frames are drawn 24 px long): on a laptop's picture about 22 px on the near
    water, a quarter of the tour boat's length (a storybook licence, but small); on the phone's a little larger, as
    its picture is shown smaller."""
    Z = g.cam.f * g.cam.eh / (y - g.cam.yh)
    return (g.cam.f / Z) / 3.0 * (1.2 if g.form == 'phone' else 0.82)


def porpoises(g, sc):
    lab = sc['label']
    if g.form == 'desktop':
        # on the near water, in front of the tour boat's lane, clear of the words and of the corner's buttons
        A = [(1500, 1418), (1660, 1440), (1440, 1452), (1700, 1412)]
        B = [(1600, 1408), (1470, 1436), (1712, 1452), (1560, 1462)]
        P = [(1580, 1430), (1672, 1446)]
    else:
        A = [(600, 1700), (860, 1662), (690, 1790), (930, 1730)]
        B = [(760, 1690), (560, 1780), (880, 1820), (650, 1640)]
        P = [(740, 1745), (840, 1690)]
    for x, y in A + B + P:
        assert lab[int(y), int(x)] == WATER, (g.form, x, y)

    def script(spots, kinds, hides):
        out = []
        for (x, y), kd, hd in zip(spots, kinds, hides):
            out += [{'do': 'hide', 'seconds': hd},
                    {'do': 'teleport', 'to': [r1(x), r1(y)], 'scale': r3(porp_scale(g, y))},
                    {'do': 'face', 'dir': 'right' if kd[1] > 0 else 'left'},
                    {'do': 'play', 'cycle': kd[0], 'times': 1}]
        return out
    acts = [
        dict(id='porpA', script=script(A, [('porpRoll', 1), ('porpLeap', -1), ('porpRoll', -1), ('porpLeap', 1)],
                                       [[20, 45], [20, 50], [22, 48], [20, 45]]),
             scale=r3(porp_scale(g, A[-1][1])), layer='back', depth=5, shadow=False, reflect=True),
        dict(id='porpB', script=script(B, [('porpLeap', -1), ('porpRoll', 1), ('porpLeap', 1), ('porpRoll', -1)],
                                       [[28, 50], [20, 46], [24, 50], [20, 44]]),
             scale=r3(porp_scale(g, B[-1][1])), layer='back', depth=5, shadow=False, reflect=True),
        dict(id='porpPair', script=script(P, [('porpPair', 1), ('porpPair', -1)], [[60, 120], [70, 140]]),
             scale=r3(porp_scale(g, P[-1][1])), layer='back', depth=5, shadow=False, reflect=True),
    ]
    still = [dict(sprite='porpPair_7', x=r1(P[0][0]), y=r1(P[0][1]), scale=r3(porp_scale(g, P[0][1])), flip=False,
                  reflect=True)]
    return acts, still


def pigeons(g):
    """Four pigeons on the river wall, pecking; all at once they take off, circle out over the water and the
    promenade, and land again. Fixed waits, so the four (one sync) keep together."""
    k = 0.8 if g.form == 'phone' else 1.0
    t0 = -24.0 * k
    acts, still = [], []
    loop_len = 0.0
    # (spread along the wall about 8 to 12 px apart on the picture, so the four read as four birds)
    for j, (dt, off, delay) in enumerate(((-24.0, 0.9, 0.0), (-9.0, 1.1, 0.35), (6.0, 0.8, 0.7), (22.0, 1.0, 0.15))):
        x, y, Z = g.prom(t0 + dt * k, off)
        s = g.pscale(Z)
        sc_ = s * 0.95
        R = 60.0 * (1.0 if g.form == 'desktop' else 0.8)
        ring = [(x + 0.4 * R, y - 0.45 * R), (x + 1.3 * R, y - 0.95 * R), (x + 2.3 * R, y - 0.85 * R),
                (x + 2.75 * R, y - 0.2 * R), (x + 2.1 * R, y + 0.45 * R), (x + 1.0 * R + 6 * j, y + 0.35 * R),
                (x + 0.35 * R, y - 0.15 * R)]
        ring = [(px + 5 * np.sin(j * 1.7 + i), py + 4 * np.cos(j * 2.3 + i)) for i, (px, py) in enumerate(ring)]
        sit = 6 / 3.0      # one pigeonSit cycle, s
        # every flight takes the same time (8 s round, 0.9 s to touch down), so the four stay together
        fly = EN.catmull([(x, y)] + ring)
        fly_len = float(np.hypot(*(fly[1:] - fly[:-1]).T).sum())
        land = EN.catmull([ring[-1], (x + 6, y - 6), (x, y)])
        land_len = float(np.hypot(*(land[1:] - land[:-1]).T).sum())
        script = [
            {'do': 'teleport', 'to': [r1(x), r1(y)], 'scale': r3(sc_)},
            {'do': 'face', 'dir': 'right' if j % 2 == 0 else 'left'},
            {'do': 'play', 'cycle': 'pigeonSit', 'times': 7 + j},
            {'do': 'face', 'dir': 'right'},
            {'do': 'wait', 'seconds': [round(36.0 - sit * (7 + j), 2)] * 2, 'cycle': 'pigeonSit'},
            {'do': 'wait', 'seconds': [delay, delay], 'frame': 'pigeonSit_1'},
            {'do': 'path', 'via': pts(ring), 'speed': r3(fly_len / 8.0), 'cycle': 'pigeonFly'},
            {'do': 'path', 'via': pts([(x + 6, y - 6), (x, y)]), 'speed': r3(land_len / 0.9), 'cycle': 'pigeonLand'},
            {'do': 'play', 'cycle': 'pigeonLand', 'times': 1},
            {'do': 'wait', 'seconds': [round(1.2 - delay, 2)] * 2, 'frame': 'pigeonSit_0'},
        ]
        acts.append(dict(id=f'pigeon{j}', script=script, scale=r3(sc_), layer='front', depth=6, shadow=False,
                         reflect=False, sync='pigeons', loop=46.7))
        still.append(dict(sprite='pigeonSit_' + ('3' if j == 1 else '0'), x=r1(x), y=r1(y), scale=r3(sc_),
                          flip=j % 2 == 1))
    return acts, still


def lanterns(g, sc):
    """Three sky lanterns, each let go from its own place on the plaza and along the promenade, rising steeply and
    drifting a little towards Pudong over the river (towards x 1400 to 1560 on the laptop's picture, well left of the
    Pearl Tower, where the dragon and the fireworks are), each with its own sway, speed and lean."""
    st = sc['anchors']['stall']
    x0, y0, s = st['x'] + 7 * st['s'], st['y'] + 2.0, st['s']
    if g.form == 'desktop':
        # (start, the way up as fractions of a rise of `rise` px and a drift of `drift` px, sway px, speed)
        plans = [('lantern1', (x0, y0), 880.0, 300.0, 10.0, 17.0, [[30, 30], [52, 52]]),
                 ('lantern2', (x0 + 46, y0 - 26), 820.0, 330.0, 16.0, 15.0, [[64, 64], [44, 44]]),
                 ('lantern3', (x0 + 92, y0 - 50), 760.0, 270.0, 7.0, 19.0, [[34, 34], [115, 115]])]
    else:
        plans = [('lantern1', (x0, y0), 520.0, 150.0, 8.0, 12.0, [[30, 30], [52, 52]]),
                 ('lantern2', (x0 + 14, y0 - 22), 480.0, 175.0, 12.0, 11.0, [[64, 64], [44, 44]]),
                 ('lantern3', (x0 + 28, y0 - 44), 450.0, 130.0, 6.0, 13.0, [[34, 34], [115, 115]])]
    acts, ups = [], []
    for j, (name, (sx, sy), rise, drift, sway, speed, hides) in enumerate(plans):
        # steep at first (the warm air lifts it straight up), then leaning over as the wind takes it
        fr = np.linspace(0, 1, 10)
        up = [(sx + drift * f ** 1.6 + sway * np.sin(f * (5.0 + j) + j * 1.3) * f, sy - rise * f) for f in fr]
        ups.append(up)
        script = []
        for h in hides:
            script += [{'do': 'hide', 'seconds': h},
                       {'do': 'teleport', 'to': [r1(sx), r1(sy)], 'scale': r3(s * 0.95), 'alpha': 0},
                       {'do': 'path', 'via': pts(up[1:3]), 'speed': r1(speed * 0.6), 'cycle': 'lantern',
                        'scale': r3(s * 0.9), 'alpha': 1},
                       {'do': 'path', 'via': pts(up[3:8]), 'speed': r1(speed), 'cycle': 'lantern', 'scale': r3(s * 0.6)},
                       {'do': 'path', 'via': pts(up[8:]), 'speed': r1(speed * 0.8), 'cycle': 'lantern',
                        'scale': r3(s * 0.4), 'alpha': 0}]
        acts.append(dict(id=name, script=script, scale=r3(s), layer='front', depth=8, shadow=False, reflect=False))
    still = [dict(sprite='lantern_0', x=r1(ups[0][5][0]), y=r1(ups[0][5][1]), scale=r3(s * 0.6), flip=False),
             dict(sprite='lantern_2', x=r1(ups[1][7][0]), y=r1(ups[1][7][1]), scale=r3(s * 0.45), flip=False)]
    return acts, still


def cat2(g, sc):
    """The cream cat: asleep in a loaf on the wall under a lamp, up the promenade from the tabby."""
    lamps = [a for a in sc['anchors'].get('plamps', []) if a['lit']]
    want = 1052.0 if g.form == 'desktop' else 935.0
    lamp = min(lamps, key=lambda a: abs(a['Z'] - want))
    t = lamp['t'] + 2.0
    w0 = g.prom(t, 0.9)
    w1 = g.prom(t + 7.0, 0.9)
    s0, s1 = g.pscale(w0[2]), g.pscale(w1[2])
    st = 7.0 / 0.6
    sp = st * 6.0 / 6 * (s0 + s1) / 2
    script = [
        {'do': 'teleport', 'to': [r1(w0[0]), r1(w0[1])], 'scale': r3(s0)},
        {'do': 'face', 'dir': 'right'},
        {'do': 'play', 'cycle': 'loafSleep', 'times': 9},
        {'do': 'play', 'cycle': 'loafLook', 'times': 1},
        {'do': 'play', 'cycle': 'loafSleep', 'times': 12},
        {'do': 'play', 'cycle': 'loafLook', 'times': 1},
        {'do': 'play', 'cycle': 'loafSleep', 'times': 6},
        {'do': 'play', 'cycle': 'cat2Stretch', 'times': 1},
        {'do': 'walk', 'cycle': 'cat2Walk', 'to': [r1(w1[0]), r1(w1[1])], 'speed': r3(sp), 'scale': r3(s1)},
        {'do': 'play', 'cycle': 'cat2Settle', 'times': 1},
        {'do': 'play', 'cycle': 'loafSleep', 'times': 10},
        {'do': 'play', 'cycle': 'loafLook', 'times': 1},
        {'do': 'play', 'cycle': 'loafSleep', 'times': 8},
        {'do': 'play', 'cycle': 'cat2Stretch', 'times': 1},
        {'do': 'face', 'dir': 'left'},
        {'do': 'walk', 'cycle': 'cat2Walk', 'to': [r1(w0[0]), r1(w0[1])], 'speed': r3(sp), 'scale': r3(s0)},
        {'do': 'face', 'dir': 'right'},
        {'do': 'play', 'cycle': 'cat2Settle', 'times': 1},
    ]
    act = dict(id='cat2', script=script, scale=r3(s0), layer='front', depth=6, shadow=True, reflect=False)
    still = dict(sprite='loafSleep_0', x=r1(w0[0]), y=r1(w0[1]), scale=r3(s0), flip=False, shadow=True)
    return act, still


def stall_life(g, sc):
    st = sc['anchors']['stall']
    s = st['s']
    vx, vy = st['x'] - 16.0 * s, st['y'] - 1.0
    gx, gy = st['grill']
    acts = [
        dict(id='vendor', script=[{'do': 'teleport', 'to': [r1(vx), r1(vy)], 'scale': r3(s)},
                                  {'do': 'face', 'dir': 'right'},
                                  {'do': 'play', 'cycle': 'vendor', 'times': 14},
                                  {'do': 'wait', 'seconds': [2, 6]},
                                  {'do': 'play', 'cycle': 'vendor', 'times': 9},
                                  {'do': 'wait', 'seconds': [1, 4]}],
             scale=r3(s), layer='front', depth=6, shadow=True, reflect=False),
        dict(id='smoke', script=[{'do': 'teleport', 'to': [r1(gx), r1(gy)], 'scale': r3(s)},
                                 {'do': 'play', 'cycle': 'smoke', 'times': 40}],
             scale=r3(s), layer='front', depth=7, shadow=False, reflect=False),
    ]
    still = [dict(sprite='vendor_0', x=r1(vx), y=r1(vy), scale=r3(s), flip=False, shadow=True),
             dict(sprite='smoke_2', x=r1(gx), y=r1(gy), scale=r3(s), flip=False)]
    lights = [dict(kind='twinkle', x=r1(gx), y=r1(gy), r=r1(max(3.0, 6.5 * s)), color='#7a3412', period=[0.7, 1.8],
                   min=0.35, max=0.85),
              dict(kind='twinkle', x=r1(st['bulb'][0]), y=r1(st['bulb'][1]), r=r1(max(2.5, 4.5 * s)), color='#5a4426',
                   period=[2.5, 5.0], min=0.4, max=0.7)]
    return acts, still, lights


def clouds(g):
    if g.form == 'desktop':
        specs = [('cloudA', (2760, 330), (1530, 300), 4.0, 1.0, [20, 60]),
                 ('cloudB', (2700, 190), (1560, 170), 3.0, 0.85, [90, 160])]
    else:
        specs = [('cloudA', (1300, 1190), (-220, 1170), 3.2, 0.6, [10, 40]),
                 ('cloudB', (-200, 1140), (1260, 1150), 2.6, 0.5, [80, 150])]
    acts, still = [], []
    for name, a, b, v, s, hd in specs:
        mid = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        script = [{'do': 'hide', 'seconds': hd},
                  {'do': 'teleport', 'to': pts([a])[0], 'scale': s, 'alpha': 0},
                  {'do': 'walk', 'cycle': name, 'to': pts([mid])[0], 'speed': v, 'alpha': 1},
                  {'do': 'walk', 'cycle': name, 'to': pts([b])[0], 'speed': v, 'alpha': 0}]
        acts.append(dict(id=name, script=script, scale=s, layer='back', depth=3, shadow=False, reflect=False))
        k = 0.62 if g.form == 'desktop' else 0.5
        still.append(dict(sprite=f'{name}_0', x=r1(a[0] + (b[0] - a[0]) * k), y=r1(a[1] + (b[1] - a[1]) * k),
                          scale=s, flip=False))
    return acts, still


def red_lights(g, sc):
    out = []
    for x, y, Z in sc['anchors'].get('redlanterns', []):
        out.append(dict(kind='twinkle', x=r1(x), y=r1(y), r=r1(max(2.0, 2.6 * g.cam.f / Z / 3.0)), color='#5a1616',
                        period=[1.6, 4.0], min=0.2, max=0.45))
    return out


# the fireworks' colours: soft, but bright enough that a spark of a few pixels shows against the night at a laptop's
# scale (the engine adds them, from nothing, and they fade; nothing flashes)
FIREWORKS = ['#e3a6b5', '#eed7a2', '#a6dccf', '#c3b4ea']


def extras(g, sc, mask_name):
    a = sc['anchors']
    W, H = g.W, g.H
    if g.form == 'desktop':
        occ = [dict(rect=[1400, 0, 1000, 1250], depth=2)]
        # over the Shanghai Tower and the SWFC, right of the Pearl Tower (the dragon's loop is the Pearl Tower's); in
        # front of the towers and the cloud bank (depth 2.5, over the occluders): the show is over the river
        fw = [dict(area=[1960, 400, 440, 300], every=[180, 300], blooms=[3, 5],
                   colors=FIREWORKS, reflect=1165, depth=2.5)]
    else:
        occ = [dict(rect=[0, 1056, 1080, 560], depth=2)]
        # (a taller area than before: larger blooms, so their sparks show at a phone's scale)
        fw = [dict(area=[440, 1060, 620, 220], every=[180, 300], blooms=[3, 5],
                   colors=FIREWORKS, reflect=1600, depth=2.5)]
    charts = [dict(quad=pts(a['chart']['quad']), candles=10 if g.form == 'desktop' else 8, period=40,
                   up='#c4525c', down='#4c9c7a', glow=0.45)]
    tickers = [dict(quad=pts(a['ticker']['quad']), speed=6.0 if g.form == 'desktop' else 4.5, up='#c4525c',
                    down='#4c9c7a')]
    return dict(occluders=occ, mask=mask_name, charts=charts, tickers=tickers, fireworks=fw)


# ------------------------------------------------------------------------------------------------
# the still dragon: one composed frame
# ------------------------------------------------------------------------------------------------
def dragon_still(form, sc, act, frames_big, mask_half, t_pick=None):
    """The dragon at rest for the still painting: the chain as it is part way round the Pearl Tower's sphere on its
    first route, composed into one frame, the occluder mask baked in (the still painting has no occluders)."""
    cycles = {'dragonHead': dict(frames=act['frames']['head'], fps=4.0)}
    a = EN.Actor(act, cycles, 7, T=200.0)
    # the moment: the head has come down the sphere's right side and swims level under it, to the left, the body
    # coiled up behind it round the sphere (a level head, not one pointing up)
    pa = sc['anchors']['pearl']
    cx, cy = pa['x0'], pa['yb'] - 272 * pa['s']
    r = 61.0 if form == 'desktop' else 46.0
    best, tb = None, None
    for k in range(len(a.states)):
        x, y, s, fr_, flip, al, hid, cyc = a.states[k]
        if hid or al < 0.99:
            continue
        d = np.hypot(x - (cx - 0.15 * r), y - (cy + r))
        if best is None or d < best:
            best, tb = d, k
        if best is not None and best < 3 and k > tb + 30:
            break
    t = tb * EN.DT - a.t0 if t_pick is None else t_pick
    k = act['scale']
    trail = a.trail(t, (DR.SEGMENTS + 3) * DR.SPACING * k + 40)
    pieces = DR.chain_pieces(trail, t, segments=act['segments'], scale=k)
    xs = [p[2] for p in pieces]
    ys = [p[3] for p in pieces]
    pad = int(90 * k)
    x0, y0 = int(min(xs)) - pad, int(min(ys)) - pad
    Wc, Hc = int(max(xs) - min(xs)) + 2 * pad, int(max(ys) - min(ys)) + 2 * pad
    rgb = np.zeros((Hc, Wc, 3), np.float32)
    al = np.zeros((Hc, Wc), np.float32)
    byk = {'head': frames_big['dragonHead'], 'body': frames_big['dragonBody'], 'tail': frames_big['dragonTail']}
    DR.draw_chain(rgb, al, byk, pieces, scale=k, frame_index=1, ox=x0, oy=y0, n=act['segments'])
    # the occluders, baked: where the plate covers it, it does not show
    m = np.asarray(Image.fromarray(mask_half).resize((sc['layout']['W'], sc['layout']['H']), Image.BILINEAR),
                   np.float32) / 255
    H, W = m.shape
    sub = np.zeros((Hc, Wc), np.float32)
    ya, yb, xa, xb = max(0, y0), min(H, y0 + Hc), max(0, x0), min(W, x0 + Wc)
    sub[ya - y0:yb - y0, xa - x0:xb - x0] = m[ya:yb, xa:xb]
    al = al * (1 - sub)
    straight = np.where(al[..., None] > 1e-4, rgb / np.maximum(al, 1e-4)[..., None], 0)
    ys_, xs_ = np.nonzero(al > 0.004)
    cx0, cx1, cy0, cy1 = xs_.min(), xs_.max() + 1, ys_.min(), ys_.max() + 1
    fr = (np.clip(straight[cy0:cy1, cx0:cx1], 0, 1).astype(np.float32), al[cy0:cy1, cx0:cx1].astype(np.float32),
          0, 0)
    place = (x0 + cx0, y0 + cy0)
    return fr, place
