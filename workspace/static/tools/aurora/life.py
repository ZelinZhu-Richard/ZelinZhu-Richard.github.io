"""The life of the aurora painting on /static/: writes art/aurora.json (the scene contract the page's engine reads).

    python3 workspace/static/tools/aurora/life.py

It needs the sprite tables (sprites.py and sprites2.py write sprites-meta.json and sprites2-meta.json to
workspace/home/_dev/static/aurora-life2/) and the study's data (make.py writes scene-<form>.npz there); run them first.

What lives in the picture, for each form (desktop 2400 x 1500, phone 1080 x 1920):

- A mother polar bear walks the near ice along the lead's near bank, slowly, on a loop of two rounds that differ: she
  stands and breathes, walks on, stops to lift her head to the aurora, walks on, lowers her nose to the ice, walks to
  the far end, turns round, comes back sniffing, turns again; then rests longer, looks up longer, sniffs further on,
  and on the way back turns round once more to look at the aurora before she goes home. She looks up only while she
  faces the aurora. Her size on each step follows the camera: px per metre at a row y is (y - horizon) / eye height,
  so a step's scale is that over the sprites' 170 px per metre.
- Two cubs keep to one side of her (the right on a laptop, the left on a phone, where there is room), each at its own
  distance and on its own line (a small simulation below): leading when she walks their way, following when she walks
  away, trotting when she has gone too far or comes too near, never under her. While it waits a cub sits, looks
  about (and at us, head tilted), stands up on its hind legs, or (the bolder one) tumbles over, away from her: it
  does any of these only if she will stay clear of it meanwhile.
- A ringed seal comes up in the open water now and then, on its own timing (a seeded random wait between visits), at
  places where no bear ever stands in front of it: rises, looks left and right (and blinks), sinks, and leaves a ring.
- The stars twinkle (the brighter ones, never where the words are); the aurora's curtains shimmer (bands of
  brightness travelling along them, a sway of a few pixels); a little snow drifts when the wind gusts.
- The second cast (sprites2.py): an arctic fox on its beat (desktop: on the near ice between the words and the bears,
  in front of the small pile by the lead; phone: on the snow along the far ridge) trots, listens, pounces into the
  snow, sits and looks at us; a snowy owl glides across the sky now and then and once a loop lands on its block in
  the pile and turns its head to us (it shares a loop with the fox, `sync: "ridge"`, and lands while the fox sits); a
  herd of six reindeer (two calves) crosses the far ice every 205 s, their heads and antlers showing above the far
  rubble before they come out from behind it (an occluder), past the cabin and away; a whale's tail rises in the
  lead, now and then (150 to 300 s), and slaps down with spray; the cabin's chimney smokes and its windows flicker;
  a shooting star every 60 to 100 s; the bears leave prints that fade (`trails`); every 4 to 6 minutes a curl of the
  aurora gathers into a dragon for 8 s (`morphs`).

All the family's waits are fixed, so the mother's and the cubs' loops last exactly as long (`loop`, in seconds) and
stay together; the page starts the family at a random point of that loop on each visit (the same for all three, by
`sync`), so a visitor does not see the same minute twice running. The seal's waits are real ranges.
"""
import json
import os
import sys

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import numpy as np  # noqa: E402

STATIC = os.path.dirname(os.path.dirname(HERE))
WORKSPACE = os.path.dirname(STATIC)
DEV = os.path.join(WORKSPACE, 'home', '_dev', 'static', 'aurora-life2')
ART = os.path.join(STATIC, 'art')

CAM = {'desktop': dict(yh=960.0, e=1.75, W=2400, H=1500), 'phone': dict(yh=1205.0, e=2.24, W=1080, H=1920)}
PPM = 170.0        # the bears' sprites: px per metre at scale 1 (sprites.BEAR_VIEW)
SEAL_PPM = 240.0   # the seal's

# The family's path: the near ice along the lead's near bank (the bank's lowest water row plus a margin), from the
# small pile by the lead to the right. Measured on the study's region map (make.py checks every point is ice).
PATHS = {
    'desktop': [(1430, 1186), (1520, 1220), (1600, 1242), (1700, 1268), (1800, 1288), (1900, 1302), (2000, 1312),
                (2090, 1320), (2200, 1334), (2330, 1348)],
    'phone': [(200, 1506), (250, 1506), (300, 1510), (360, 1546), (420, 1584), (500, 1606), (580, 1632), (660, 1656),
              (760, 1682), (860, 1690), (960, 1694)],
}
# where the mother turns (as x along the path): her round, with room on the cubs' side at its end
TURN = {'desktop': (1520, 1880), 'phone': (630, 800)}
# the side of her the cubs keep to (+1 her right, -1 her left)
CUB_SIDE = {'desktop': +1, 'phone': -1}
# depth offsets of the cubs' lines from hers (px; + is nearer the viewer)
CUB_LINE = {'desktop': (30, -12), 'phone': (34, -14)}
# what a family member covers on screen at scale 1 (sprite px, about its ground point): half its length, and its
# height (the mother's raised head included)
BODY = {'mother': (150, 225), 'cub': (55, 100)}
# where the seal may come up: open water clear of the floes, not where the words are
SEAL_SPOTS = {
    'desktop': [(2290, 1165), (2140, 1120), (2380, 1150), (2215, 1268), (1590, 1120), (1990, 1200)],
    'phone': [(1045, 1565), (1040, 1495), (1000, 1440), (980, 1585), (720, 1395), (560, 1440)],
}
# where the seal looks out in the stills: a little apart from the bears, near enough to be seen
STILL_SEAL = {'desktop': (2290, 1165), 'phone': (1045, 1565)}
# the text column, where nothing moves or twinkles: desktop x < 55% and y < 60% (both); phone the top 55%
def in_text(name, x, y):
    c = CAM[name]
    if name == 'desktop':
        return x < 0.55 * c['W'] and y < 0.60 * c['H']
    return y < 0.55 * c['H']


def ppm_at(name, y):
    c = CAM[name]
    return max(y - c['yh'], 1.0) / c['e']


def scale_at(name, y, native=PPM):
    return round(ppm_at(name, y) / native, 3)


# the paint's strokes for each stage of the drawing ([dx, dy] of the sweep, the strokes' angle, scatter): the defaults
# but for the near ice (4), brushed from the bottom up in level strokes, and the lights (5: the curtains' cores and the
# stars), in upright strokes along the rays
SWEEPS = [[1, 0.35, 0.12, 0.18], [1, 0.12, 0.04, 0.2], [1, 0.05, 0, 0.22], [0.3, -1, 0.06, 0.25], [1, 0.1, 1.5, 0.5]]


# ---------------------------------------------------------------- a path along the bank
class Path:
    def __init__(self, pts, dy=0.0):
        P = np.asarray(pts, float)
        P[:, 1] += dy
        self.P = P
        seg = np.hypot(*np.diff(P, axis=0).T)
        self.cum = np.r_[0, np.cumsum(seg)]
        self.L = float(self.cum[-1])

    def at(self, u):
        u = float(np.clip(u, 0, self.L))
        return (float(np.interp(u, self.cum, self.P[:, 0])), float(np.interp(u, self.cum, self.P[:, 1])))

    def u_of_x(self, x):
        return float(np.interp(x, self.P[:, 0], self.cum))

    def knots_between(self, u0, u1):
        """Arc positions of the path's corners strictly between u0 and u1, in walking order."""
        lo, hi = min(u0, u1), max(u0, u1)
        ks = [float(c) for c in self.cum if lo + 1e-6 < c < hi - 1e-6]
        return ks if u1 >= u0 else ks[::-1]


# ---------------------------------------------------------------- scripts, with their timing
class Script:
    """Steps in the contract's form, and a timeline: (t0, t1, kind, u0, u1, facing) for each step."""

    def __init__(self, name, meta, path, u0, facing, native=PPM):
        self.name = name
        self.meta = meta
        self.path = path
        self.steps = []
        self.t = 0.0
        self.u = u0
        self.facing = facing
        self.tl = []
        self.off = None    # where it really is when that is off the path (after a tumble), until it next walks
        x, y = path.at(u0)
        self.steps.append({'do': 'teleport', 'to': [round(x), round(y)], 'scale': scale_at(name, y, native)})
        self.steps.append({'do': 'face', 'dir': 'right' if facing > 0 else 'left'})

    def cyc(self, c):
        return self.meta['cycles'][c]

    def dur(self, c, times=1):
        cy = self.cyc(c)
        return len(cy['frames']) / cy['fps'] * times

    def play(self, c, times=1):
        d = self.dur(c, times)
        self.steps.append({'do': 'play', 'cycle': c, 'times': times})
        self.tl.append((self.t, self.t + d, 'play:' + c, self.u, self.u, self.facing))
        self.t += d

    def wait(self, s):
        if s <= 1e-3:
            return
        self.steps.append({'do': 'wait', 'seconds': [round(s, 2), round(s, 2)]})
        self.tl.append((self.t, self.t + s, 'wait', self.u, self.u, self.facing))
        self.t += s

    def face(self, f):
        if f != self.facing:
            self.facing = f
            self.steps.append({'do': 'face', 'dir': 'right' if f > 0 else 'left'})

    def walk(self, c, u1, native=PPM):
        """Walk along the path to u1, one step per stretch between the path's corners, each with the scale at its end
        and the speed that makes the feet stick at the stretch's mean scale."""
        cy = self.cyc(c)
        T = len(cy['frames']) / cy['fps']
        per_cycle = cy['stride'] * len(cy['frames'])   # the engine's stride is per frame
        stops = self.path.knots_between(self.u, u1) + [u1]
        for us in stops:
            if abs(us - self.u) < 0.5 and not self.off:
                continue
            f = 1 if us > self.u else -1
            x0, y0 = self.off or self.path.at(self.u)
            x1, y1 = self.path.at(us)
            if self.off and abs(x1 - x0) > 0.5:
                f = 1 if x1 > x0 else -1     # the way the engine will face it
            self.off = None
            self.facing = f
            s0, s1 = ppm_at(self.name, y0) / native, ppm_at(self.name, y1) / native
            speed = per_cycle * 0.5 * (s0 + s1) / T
            dist = float(np.hypot(x1 - x0, y1 - y0))
            d = dist / speed
            self.steps.append({'do': 'walk', 'cycle': c, 'to': [round(x1), round(y1)], 'speed': round(speed, 3),
                               'scale': round(s1, 3)})
            self.tl.append((self.t, self.t + d, 'walk:' + c, self.u, us, f))
            self.t += d
            self.u = us

    def teleport_u(self, u1, native=PPM):
        x, y = self.path.at(u1)
        self.steps.append({'do': 'teleport', 'to': [round(x), round(y)], 'scale': round(ppm_at(self.name, y) / native, 3)})
        self.u = u1

    def land(self, dx, u1):
        """After a cycle that carries the figure dx sprite px sideways in its own frames (a tumble): its ground point
        moves exactly that far on the screen, level and at the same scale, so nothing jumps; it is then counted at
        u1 on the path, and its next walk starts from where it really is."""
        x, y = next(st['to'] for st in reversed(self.steps) if 'to' in st)     # as the engine has it
        sc = next(st['scale'] for st in reversed(self.steps) if 'scale' in st)
        xl = round(x + self.facing * dx * sc, 1)
        self.steps.append({'do': 'teleport', 'to': [xl, y], 'scale': sc})
        self.off = (xl, y)
        self.u = u1

    def state(self, t):
        """(u, facing, moving) at time t (looping the timeline)."""
        for (t0, t1, kind, u0, u1, f) in self.tl:
            if t0 <= t < t1:
                if kind.startswith('walk'):
                    return u0 + (u1 - u0) * (t - t0) / max(t1 - t0, 1e-6), f, True
                return u0, f, False
        return self.u, self.facing, False


def mother_script(name, meta):
    """Two rounds that differ, ending where they began (at her round's left end, facing right, towards the
    aurora): she lifts her head to the sky only while she faces it."""
    path = Path(PATHS[name])
    a, b = TURN[name]
    ua, ub = path.u_of_x(a), path.u_of_x(b)
    at = lambda f: ua + f * (ub - ua)
    s = Script(name, meta, path, ua, +1)

    def turn(f):
        s.play('bearTurn')
        s.face(f)
        s.play('bearTurnEnd')

    def look(hold):
        s.play('bearLookUp')
        s.wait(hold)
        s.play('bearLookDown')

    def sniff():
        s.play('bearSniff')
        s.play('bearSniffUp')

    # round one: walk, look up, walk, sniff, to the far end, round, back sniffing on the way, round again
    s.play('bearStand', 1)
    s.walk('bearWalk', at(0.38))
    look(1.6)
    s.walk('bearWalk', at(0.66))
    sniff()
    s.walk('bearWalk', ub)
    s.play('bearStand', 1)
    turn(-1)
    s.play('bearStand', 1)
    s.walk('bearWalk', at(0.50))
    sniff()
    s.walk('bearWalk', ua)
    turn(+1)
    # round two: a longer rest and a longer look, a sniff further on, and on the way back she turns round once more
    # to look at the aurora before she goes home
    s.play('bearStand', 2)
    s.walk('bearWalk', at(0.22))
    look(2.6)
    s.walk('bearWalk', at(0.82))
    s.play('bearStand', 1)
    sniff()
    s.walk('bearWalk', ub)
    turn(-1)
    s.walk('bearWalk', at(0.42))
    s.play('bearStand', 1)
    turn(+1)
    look(1.2)
    turn(-1)
    s.walk('bearWalk', ua)
    turn(+1)
    return s


# ---------------------------------------------------------------- the cubs: following her with their own timing
CUBS = {
    # distance from her on its side (metres, ground point to ground point): what it keeps, the nearest it lets her come
    # and the furthest it lets her go before it trots; the line (index into CUB_LINE); and what it does while it
    # waits, in turn (a list of a length of its own, so the two rounds differ)
    # (per form: on a phone there is less room on the cubs' side, so they keep a little closer)
    # (a phone shows only the picture's right 82%: x from 193 at 390 x 844, so the family is kept within it)
    'cubA': dict(desktop=dict(gap=1.6, near=1.4, far=2.3), phone=dict(gap=1.3, near=1.15, far=1.95), line=0,
                 acts=['cubSitIdle', 'cubTumble', 'cubLook', 'cubStandUp', 'cubIdle', 'cubSitIdle', 'cubLook',
                       'cubTumble', 'cubIdle']),
    'cubB': dict(desktop=dict(gap=2.55, near=2.05, far=3.2), phone=dict(gap=1.95, near=1.55, far=2.6), line=1,
                 acts=['cubIdle', 'cubLook', 'cubSitIdle', 'cubStandUp', 'cubSitIdle', 'cubLook', 'cubIdle',
                       'cubTumble']),
}


SIBLING = {'desktop': 0.85, 'phone': 0.62}   # metres a cub keeps from the other (the further one beyond the nearer)


def cub_script(name, meta, mom, key, others=(), ice=lambda x, y: True):
    """A cub's loop: it keeps to its side of her (CUB_SIDE) at about its distance, trots when she comes nearer than
    `near` (leading her when she walks its way) or goes further than `far`, and does something while it waits, but only
    what she will stay clear of: a tumble rolls away from her. It keeps beyond the cubs already made (`others`)."""
    cfg = dict(CUBS[key], **CUBS[key][name])
    side = CUB_SIDE[name]
    path = Path(PATHS[name], dy=CUB_LINE[name][cfg['line']])
    P = mom.t
    trot = meta['cycles']['cubTrot']
    Tt = len(trot['frames']) / trot['fps']

    def her(t):
        um, _, _ = mom.state(t % P)
        return um, ppm_at(name, mom.path.at(um)[1])

    def sib(t):
        # where the other cubs are (both ends of a tumble while it rolls: its frames carry it forward)
        out = []
        for o in others:
            for (t0, t1, kind, ua, ub, _) in o.tl:
                if t0 <= t % P < t1 and kind == 'play:cubTumble':
                    out += [ua, ub]
                    break
            else:
                out.append(o.state(t % P)[0])
        return out

    def want(t):
        um, px = her(t)
        d = max([cfg['gap'] * px] + [(uo - um) * side + SIBLING[name] * px for uo in sib(t)])
        return float(np.clip(um + side * d, 0, path.L))

    def clear(us, t0, t1):
        for tt in np.linspace(t0, t1, max(3, int((t1 - t0) * 4) + 1)):
            um, px = her(tt)
            for u in us:
                if (u - um) * side < cfg['near'] * px or any(abs(u - uo) < SIBLING[name] * 0.9 * px for uo in sib(tt)):
                    return False
        return True

    u0 = want(0.0)
    s = Script(name, meta, path, u0, -side)
    sitting = False

    def up():
        nonlocal sitting
        if sitting:
            s.play('cubSitUp')
            sitting = False

    def face_her():
        s.face(1 if her(s.t)[0] > s.u else -1)

    acts = list(cfg['acts'])
    k = 0
    pending = False    # a tumble it had no room for yet: it takes the next chance
    end_by = P - 4.5      # it follows its rules nearly to the end: she comes home to where it waits

    def fits(d):
        return s.t + d <= end_by

    while s.t < end_by - 0.05:
        um, px = her(s.t)
        d = (s.u - um) * side
        if d < cfg['near'] * px or d > cfg['far'] * (px if not others else px * 1.35) or not clear([s.u], s.t, s.t + 2.0):
            # trot to where it keeps its distance when it gets there; when she is coming its way, to where it will
            # keep it a few seconds on (so it is not caught standing as she sets off towards it)
            near_ = d < cfg['near'] * px or not clear([s.u], s.t, s.t + 2.0)
            target = want(s.t)
            for _ in range(4):
                _, yc = path.at(s.u)
                v = trot['stride'] * len(trot['frames']) * (ppm_at(name, yc) / PPM) / Tt
                ta = s.t + abs(target - s.u) / max(v, 1e-3) + (s.dur('cubSitUp') if sitting else 0.0) + 1.0
                target = max((want(ta + k_) for k_ in (0.0, 2.0, 4.0)), key=lambda w: w * side) if near_ else want(ta)
            if abs(target - s.u) > 4:
                up()
                s.walk('cubTrot', target)
                face_her()
            else:
                s.wait(min(0.5, end_by - s.t))
            continue
        if pending:
            act = 'cubTumble'
        else:
            act = acts[k % len(acts)]
            k += 1
        rise = s.dur('cubSitUp') if sitting else 0.0
        if act == 'cubTumble':
            # away from her, on open ice, and only if she stays clear of where it starts and where it lands
            _, yc = path.at(s.u)
            dx = meta['cycles']['cubTumble']['dx'] * (ppm_at(name, yc) / PPM)
            u_after = s.u + side * dx
            t1 = s.t + rise + s.dur('cubTumble') + 1.0
            x_, y_ = s.off or path.at(s.u)
            pending = not (20 < u_after < path.L - 20 and clear([s.u, u_after], s.t, t1) and fits(t1 + 3.0 - s.t)
                           and ice(x_ + side * dx, y_))
            if not pending:
                up()
                s.face(side)
                s.play('cubTumble')
                # it lands sitting a tumble's length on, level with where it started (the roll in its frames is
                # level, so a point on the sloping path would jump)
                s.land(meta['cycles']['cubTumble']['dx'], u_after)
                t0_, t1_, kind_, ua_, _, f_ = s.tl[-1]
                s.tl[-1] = (t0_, t1_, kind_, ua_, u_after, f_)    # both ends, for the other cub
                sitting = True
                s.play('cubSitIdle')
                continue
            act = 'cubLook'
        if act == 'cubSitIdle':
            d_ = (0.0 if sitting else s.dur('cubSit')) + s.dur('cubSitIdle')
            if not clear([s.u], s.t, s.t + d_) or not fits(d_):
                s.wait(min(0.5, end_by - s.t))      # (time always moves on: the next decision comes soon)
                continue
            if not sitting:
                face_her()
                s.play('cubSit')
                sitting = True
            s.play('cubSitIdle')
        elif act in ('cubStandUp', 'cubLook') or (act == 'cubIdle' and not sitting):
            if not clear([s.u], s.t, s.t + rise + s.dur(act)) or not fits(rise + s.dur(act)):
                s.wait(min(0.5, end_by - s.t))
                continue
            up()
            face_her()
            s.play(act)
        elif fits(s.dur('cubSitIdle')):
            s.play('cubSitIdle')
        else:
            s.wait(min(1.0, end_by - s.t))
    # home: to where the loop starts (it is there or near), standing, facing her, and wait out the loop
    up()
    if abs(s.u - u0) > 2 or s.off:
        s.walk('cubTrot', u0)
    s.face(-side)
    rest = P - s.t
    if rest < 0:
        raise SystemExit(f'{name} {key}: the loop runs {-rest:.1f}s long; give it more slack')
    while rest > 2.2:
        d = s.dur('cubIdle')
        if d > rest:
            break
        s.play('cubIdle')
        rest = P - s.t
    s.wait(P - s.t)
    return s


# ---------------------------------------------------------------- the seal
def family_boxes(name, sims):
    """Every box (x0, y0, x1, y1) a bear covers over the family's loop, sampled four times a second."""
    out = []
    P = sims['mother'].t
    for key, sc_ in sims.items():
        hl, ht = BODY['mother' if key == 'mother' else 'cub']
        for t in np.arange(0, P, 0.25):
            u, _, _ = sc_.state(t)
            x, y = sc_.path.at(u)
            k = ppm_at(name, y) / PPM
            out.append((x - hl * k, y - ht * k, x + hl * k, y + 10))
    return out


def seal_script(name, meta, sims, cache):
    """Comes up now and then on its own timing (a seeded random wait between visits), each time at the next of the
    spots where no bear ever stands in front of it: the seal, its ring and its reflection clear (by 12 px) of every box
    the family covers over its whole loop, and on open water."""
    env = family_boxes(name, sims)
    fr = meta['frames']['sLook2']
    lab = cache['label']
    ok = []
    for (x, y) in SEAL_SPOTS[name]:
        sc = scale_at(name, y, SEAL_PPM)
        w, h, ax, ay = fr[2], fr[3], fr[4], fr[5]
        box = (x - max(ax, w - ax) * sc - 12, y - ay * sc - 12, x + max(ax, w - ax) * sc + 12, y + 0.6 * ay * sc + 12)
        water = lab[int(y), int(x)] == 5
        if water and not any(box[0] < b[2] and b[0] < box[2] and box[1] < b[3] and b[1] < box[3] for b in env):
            ok.append((x, y))
    if len(ok) < 2:
        raise SystemExit(f'{name}: the seal has only {ok} clear of the bears')
    up = sum(len(meta['cycles'][c]['frames']) / meta['cycles'][c]['fps'] for c in ('sealRise', 'sealLook', 'sealSink'))
    rip = len(meta['cycles']['ripple']['frames']) / meta['cycles']['ripple']['fps']
    steps = []
    for (x, y) in ok[:3]:
        steps += [{'do': 'hide', 'seconds': [7.0, 18.0]},
                  {'do': 'teleport', 'to': [x, y], 'scale': scale_at(name, y, SEAL_PPM)},
                  {'do': 'play', 'cycle': 'sealRise', 'times': 1},
                  {'do': 'play', 'cycle': 'sealLook', 'times': 1},
                  {'do': 'play', 'cycle': 'sealSink', 'times': 1},
                  {'do': 'play', 'cycle': 'ripple', 'times': 1}]
    loop = round(min(3, len(ok)) * (12.5 + up + rip), 2)
    return steps, ok[:3], loop


# ---------------------------------------------------------------- lights and shimmer
def lights(name, cache):
    """The brighter stars, outside the words and the shimmer, as soft twinkling dots."""
    stars = cache['stars']   # x, y, r, g, b, width
    out = []
    rng = np.random.default_rng(3)
    order = np.argsort(-stars[:, 5])
    for x, y, r, g, b, wd in stars[order]:
        # never in the words' half of a laptop's picture (the left 55%), nor the top 55% of a phone's
        if in_text(name, x, y) or (name == 'desktop' and x < 0.55 * CAM[name]['W']) or wd < 1.55:
            continue
        a = float(cache['aur'][int(y), int(x)])
        if a > 0.12:
            continue
        # the star's own tint (its painted colour, brightened), half way to a cool white
        c = np.array([r, g, b], float)
        c = 0.5 * c / max(c.max(), 1e-3) + 0.5 * np.array([0.90, 0.92, 1.0])
        col = '#%02x%02x%02x' % tuple(int(np.clip(v, 0, 1) * 255) for v in c)
        out.append({'x': round(float(x), 1), 'y': round(float(y), 1), 'r': round(1.2 + 0.9 * float(wd), 1),
                    'color': col, 'kind': 'twinkle', 'period': [round(float(rng.uniform(2.5, 4.0)), 1),
                                                               round(float(rng.uniform(5.0, 8.0)), 1)],
                    'min': 0.0, 'max': round(float(np.clip(0.25 + 0.18 * wd, 0.3, 0.7)), 2)})
        if len(out) >= (40 if name == 'desktop' else 14):
            break
    return out


def shimmer(name, cache):
    """One rectangle round the aurora's curtains (from where its glow shows, down to the horizon): the page brightens
    and sways only what the aurora's green lights in it (`mask: "green"`), so the mountains and the sky inside it stay
    still, and it calms the whole while any of it is under the words."""
    aur = cache['aur'].astype(np.float32)
    H, W = aur.shape
    c = CAM[name]
    m = aur > 0.06
    m[int(c['yh']) + 3:] = False
    ys, xs = np.nonzero(m)
    x0, x1 = max(0, int(xs.min()) - 16), min(W, int(xs.max()) + 17)
    y0, y1 = max(0, int(ys.min()) - 16), min(int(c['yh']) + 2, int(ys.max()) + 17)
    return [{'rect': [x0, y0, x1 - x0, y1 - y0], 'bands': 3, 'speed': 22, 'strength': 0.16, 'sway': 3, 'feather': 24,
             'mask': 'green'}]


# ---------------------------------------------------------------- the stills (no motion)
def stills(name):
    path = Path(PATHS[name])
    a, b = TURN[name]
    um = path.u_of_x(a + 0.42 * (b - a))
    xm, ym = path.at(um)
    pa = Path(PATHS[name], dy=CUB_LINE[name][0])
    pb = Path(PATHS[name], dy=CUB_LINE[name][1])
    px = ppm_at(name, ym)
    side = CUB_SIDE[name]
    # the cubs where they keep in the life: on their side of her, the near one sitting and facing her, the other
    # looking at us
    xa, ya = pa.at(um + side * (CUBS['cubA'][name]['gap'] + 0.2) * px)
    xb, yb = pb.at(um + side * (CUBS['cubB'][name]['gap'] + 0.15) * px)
    sx, sy = STILL_SEAL[name]
    return [
        {'sprite': 'mLook4', 'x': round(xm), 'y': round(ym), 'scale': scale_at(name, ym), 'flip': False},
        {'sprite': 'cSit5', 'x': round(xa), 'y': round(ya), 'scale': scale_at(name, ya), 'flip': side > 0},
        {'sprite': 'cLook3', 'x': round(xb), 'y': round(yb), 'scale': scale_at(name, yb), 'flip': side > 0},
        {'sprite': 'sLook1', 'x': sx, 'y': sy, 'scale': scale_at(name, sy, SEAL_PPM), 'flip': False},
    ]


def sketch_rest(name):
    """Where the mother stands in the stills: (x, y, length in px), for the sketch's light marks."""
    st = stills(name)[0]
    return [(st['x'], st['y'], 1.70 * PPM * st['scale'])]



# ================================================================ the second cast
# native sizes of the second sheet (sprites2.VIEWS): px per metre at scale 1
FOX_PPM, OWL_PPM, DEER_PPM, WHALE_PPM = 120.0, 100.0, 44.0, 62.0
# drawing order (the contract's `depth`): the sky's things first, the far ice behind its rubble (an occluder), the
# water's, the middle ground, the family in front
DEPTH = dict(meteor=1, deer=6, occ_far=8, whale=9, seal=10, smoke=12, fox=26, owl=28, cubB=41, mother=42, cubA=43)

# the fox's beat: desktop on the open near ice in front of the family's end of the lead, right of where the words'
# column reaches on a laptop as narrow as 1280 px (picture x 1257) and clear of the driftwood and the pools (its
# pounces land in open snow); on a phone along the snow on top of the far ridge (the phone has no room in front)
FOX_PATH = {'desktop': [(1290, 1336), (1350, 1334), (1410, 1331), (1470, 1328)]}
# the fox's and the owl's size against the bears': a fox stands a little over half a young cub's height, an owl
# less (as drawn to the camera, they were too large for their distance); on a phone the far ridge's fox is drawn
# larger than its distance, so it still reads at a phone's scale
FOX_K = {'desktop': 0.6, 'phone': None}
FOX_PHONE = 0.6
OWL_K = {'desktop': 0.72, 'phone': 1.0}
# the reindeer's way: on a laptop in from beyond the right edge along the far shore's snow among its low rocks (in
# front of them: nothing there hides a deer), past the cabin and behind it (the occluder: the cabin), fading into the
# distance; on a phone along the far ice above the near ridge, behind its tall blocks where they stand in the way and
# behind the cabin at the end
DEER_PATH = {
    'desktop': [(2560, 1004), (2240, 1005), (1990, 1004), (1800, 1001), (1610, 996), (1500, 989), (1420, 985),
                (1330, 983), (1268, 982)],
    'phone': [(1345, 1238), (1100, 1239), (850, 1240), (600, 1240), (470, 1238), (380, 1236), (320, 1234),
              (285, 1233)],
}
# the herd: when each sets off after the first (s: about four metres apart in a line, a little uneven) and its size
# (two calves smaller)
HERD = [(0.0, 1.00), (3.9, 1.04), (6.6, 0.72), (10.1, 0.98), (14.2, 1.02), (16.9, 0.76)]
HERD_LOOP = 205.0          # a crossing every 205 s (the first after a random part of it)
# the whale's places in the open water (clear of the family, of the seal's spots, and of the words)
WHALE_SPOTS = {'desktop': [(2262, 1076), (2118, 1062)], 'phone': [(905, 1352)]}
# the shooting stars' heads start here (picture px; face left: the streak runs down to the left). On a laptop none
# starts higher than 300: its usual window is wider than the picture and crops the picture's top (about 180 px at
# 1440 x 790, 290 at 1920 x 970), so a star up there would fall unseen
METEORS = {
    'desktop': [((1440, 380), 'right', 1.0), ((2280, 330), 'left', 0.9), ((1700, 300), 'right', 0.8),
                ((2060, 470), 'left', 1.0), ((1980, 420), 'right', 0.75)],
    'phone': [((240, 1066), 'right', 0.55), ((900, 1070), 'left', 0.5), ((560, 1078), 'right', 0.45)],
}
# the aurora's dragon: the rect it is drawn into (sprites2 draws the frame at this size and shape). On a laptop over
# the main curtain's curl, so the dragon gathers out of it: its head at the foot of the curl (low enough to show in a
# usual window, which crops the picture's top), its body along under the curtain's hem, its tail thinning into the
# curtain; on a phone the far mountains, which the occluder mask covers, hide its feet
MORPHS = {'desktop': dict(rect=[1500, 150, 800, 680]), 'phone': dict(rect=[290, 1060, 780, 140])}


def catmull(pts, n=24):
    """Catmull-Rom through the points (the page's `path`), n samples per span; returns the polyline and its length."""
    P = np.asarray(pts, float)
    P = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    out = []
    for i in range(len(P) - 3):
        p0, p1, p2, p3 = P[i], P[i + 1], P[i + 2], P[i + 3]
        for u in np.linspace(0, 1, n, endpoint=False):
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u +
                              (-p0 + 3 * p1 - 3 * p2 + p3) * u ** 3))
    out.append(P[-2])
    Q = np.asarray(out)
    return Q, float(np.hypot(*np.diff(Q, axis=0).T).sum())


def fox_path(name, cache):
    """The fox's beat as (path, the scale along it). On a phone: along the top of the far ridge's snow, a little
    under the line its blocks make against the far ice, at the ridge's own distance."""
    if name in FOX_PATH:
        return Path(FOX_PATH[name]), None
    lab = cache['label']
    # (right of the owl's block on the ridge: at a phone's larger fox, the two would crowd each other)
    xs = np.arange(700, 1041, 20)
    keep = slice(None, None, 3)      # (a corner every 60 px: the walk is split at corners)
    tops = []
    for x in xs:
        col = np.nonzero(lab[1215:1330, x] == 4)[0]
        tops.append(1215 + (col.min() if len(col) else 60))
    tops = np.convolve(np.pad(np.asarray(tops, float), 2, mode='edge'), np.ones(5) / 5, mode='valid')
    pts = [(float(x), float(y) + 9.0) for x, y in zip(xs[keep], tops[keep])]
    return Path(pts), None


def fox_native(name):
    return FOX_PPM / (FOX_K[name] or 1.0)


def fox_scale(name, y):
    if name == 'desktop':
        return scale_at(name, y, fox_native(name))
    # on the far ridge (about 75 m away): larger than the ridge's own scale (3430 / 76 / FOX_PPM, 0.38), which would
    # leave a fox a few css px tall on a phone
    return FOX_PHONE


def fox_script(name, meta):
    """A loop of two rounds that differ: the fox trots along its beat, stops to listen (head cocked one way and the
    other), pounces into the snow after a lemming (springs up in a high arc, dives nose first, buried to the
    shoulders with its tail waving, pulls out and shakes off the snow), sits and looks at us, sniffs, turns round at
    the ends. Its frames carry it forward in the pounce (`dx`); the script then moves it on exactly that far."""
    cache = load_cache(name)
    path, _ = fox_path(name, cache)
    L = path.L
    at = lambda f: f * L
    s = Script(name, meta, path, at(0.0), +1, native=fox_native(name))
    if name != 'desktop':
        # on the far ridge every step is at the ridge's own scale
        sc = fox_scale(name, 0)
        s.steps[0]['scale'] = sc
    dxp = meta['cycles']['foxPounce']['dx']

    def walk(u1):
        n0 = len(s.steps)
        s.walk('foxTrot', u1, native=fox_native(name))
        if name != 'desktop':
            for st in s.steps[n0:]:
                if st['do'] == 'walk':
                    st['scale'] = fox_scale(name, 0)
                    st['speed'] = round(meta['cycles']['foxTrot']['stride'] * 8 * fox_scale(name, 0) /
                                        (8 / meta['cycles']['foxTrot']['fps']), 3)
        retime(s, meta)

    def pounce():
        s.play('foxPounce')
        sc = next(st['scale'] for st in reversed(s.steps) if 'scale' in st)
        s.land(dxp, s.u + s.facing * dxp * sc)

    def turn(f):
        s.play('foxTurn')
        s.face(f)
        s.play('foxTurnEnd')

    def sit(n):
        s.play('foxSit')
        for _ in range(n):
            s.play('foxSitIdle')
        s.play('foxSitUp')

    # round one: out to the right, listening and pouncing on the way, a sit, then back
    s.play('foxStand', 1)
    walk(at(0.36))
    s.play('foxListen')
    pounce()
    s.play('foxStand', 1)
    walk(at(0.86))
    s.play('foxSniff')
    walk(at(1.0))
    turn(-1)
    walk(at(0.62))
    s.play('foxListen')
    s.play('foxStand', 1)
    walk(at(0.40))
    s.play('foxSniff')
    walk(at(0.05))
    turn(+1)
    sit(3)
    # round two: a longer listen, a pounce further on, a rest sitting at the far end, home
    s.play('foxStand', 2)
    walk(at(0.22))
    s.play('foxSniff')
    walk(at(0.55))
    s.play('foxListen')
    s.play('foxListen')
    pounce()
    s.play('foxStand', 1)
    walk(at(1.0))
    turn(-1)
    sit(2)
    walk(at(0.30))
    s.play('foxListen')
    pounce()
    s.play('foxStand', 1)
    walk(at(0.0))
    turn(+1)
    s.play('foxStand', 2)
    return s


def retime(s, meta):
    """Keep the Script's clock as the engine will play its steps (walks on a fixed scale need it)."""
    s.t = duration(s.steps, meta['cycles'])


def owl_steps(name, meta, perch, land_at):
    """The snowy owl: now and then it glides across the sky in front of the aurora and away into the night; once a
    loop it comes down to its block of ice, lands, settles its wings, looks round at us (its head turning right
    round, a blink, a tilt), and takes off again. `land_at`: when (s into the loop) it should be on the block."""
    px, py = perch
    if name == 'desktop':
        sp, s_sky = 210.0, 1.0
        pass_a = dict(start=(2680, 330), via=[(2380, 380), (2090, 350), (1840, 400), (1640, 470), (1520, 430)],
                      away=[(1490, 360), (1500, 300)])
        land = dict(start=(2680, 560), via=[(2400, 610), (2120, 690), (1880, 800), (1680, 930), (1545, 1045)])
        leave = [(1600, 1000), (1820, 860), (2150, 700), (2700, 560)]
        s_perch = round(3200.0 / perch_Z(name) / OWL_PPM * OWL_K[name], 3)
    else:
        sp, s_sky = 120.0, 0.55
        pass_a = dict(start=(1340, 1090), via=[(1150, 1110), (930, 1100), (720, 1125), (540, 1140)],
                      away=[(470, 1120), (430, 1100)])
        land = dict(start=(1340, 1075), via=[(1180, 1110), (980, 1160), (820, 1215), (735, 1248)])
        leave = [(760, 1235), (920, 1170), (1150, 1110), (1340, 1080)]
        s_perch = round(3430.0 / perch_Z(name) / OWL_PPM, 3)
    glide = lambda via, scale=None, alpha=None, speed=sp, cyc='owlGlide': dict(
        {'do': 'path', 'cycle': cyc, 'via': [[round(a), round(b)] for a, b in via], 'speed': speed},
        **({'scale': scale} if scale is not None else {}), **({'alpha': alpha} if alpha is not None else {}))
    steps = [{'do': 'hide', 'seconds': [24.0, 24.0]},
             {'do': 'teleport', 'to': list(pass_a['start']), 'scale': s_sky, 'alpha': 1},
             {'do': 'face', 'dir': 'left'},
             glide(pass_a['via'], scale=round(s_sky * 0.85, 3)),
             glide(pass_a['away'], scale=round(s_sky * 0.35, 3), alpha=0, speed=sp * 0.5, cyc='owlFlap'),
             {'do': 'hide', 'seconds': [30.0, 30.0]},
             {'do': 'teleport', 'to': list(land['start']), 'scale': s_sky, 'alpha': 1},
             {'do': 'face', 'dir': 'left'},
             glide(land['via'], scale=round(s_perch * 1.02, 3)),
             glide([(px, py)], scale=s_perch, speed=sp * 0.45),
             {'do': 'play', 'cycle': 'owlLand', 'times': 1},
             {'do': 'play', 'cycle': 'owlPerch', 'times': 2},
             {'do': 'play', 'cycle': 'owlTurn', 'times': 1},
             {'do': 'play', 'cycle': 'owlPerch', 'times': 2},
             {'do': 'play', 'cycle': 'owlTurn', 'times': 1},
             {'do': 'play', 'cycle': 'owlPerch', 'times': 1},
             {'do': 'face', 'dir': 'right'},
             {'do': 'play', 'cycle': 'owlTakeoff', 'times': 1},
             glide(leave, scale=s_sky, speed=sp * 1.1, cyc='owlFlap'),
             {'do': 'hide', 'seconds': [10.0, 10.0]}]
    # time the first hide so it is on its block at land_at
    t_land = duration(steps[:11], meta['cycles']) - 24.0
    steps[0]['seconds'] = [round(max(2.0, land_at - t_land - 34.0), 2)] * 2
    return steps


def perch_Z(name):
    return float(load_cache(name)['perch'][2])


def herd(name, meta):
    """The reindeer: a line of six (two calves) crossing the far ice every HERD_LOOP s, slowly, in step with their
    own sizes (a frame each `stride` px at their scale: the hooves stay put), fading as they go into the distance."""
    pts = DEER_PATH[name]
    cy = meta['cycles']['deerWalk']
    T = len(cy['frames']) / cy['fps']
    out = []
    for i, (delay, size) in enumerate(HERD):
        P = list(pts)
        steps = [{'do': 'hide', 'seconds': [round(60.0 + delay, 2)] * 2},
                 {'do': 'teleport', 'to': [round(P[0][0]), round(P[0][1])],
                  'scale': round(ppm_at(name, P[0][1]) / DEER_PPM * size, 3), 'alpha': 1},
                 {'do': 'face', 'dir': 'left'}]
        for k in range(1, len(P)):
            (x0, y0), (x1, y1) = P[k - 1], P[k]
            s0, s1 = ppm_at(name, y0) / DEER_PPM * size, ppm_at(name, y1) / DEER_PPM * size
            speed = cy['stride'] * len(cy['frames']) * 0.5 * (s0 + s1) / T
            st = {'do': 'walk', 'cycle': 'deerWalk', 'to': [round(x1), round(y1)], 'speed': round(speed, 3),
                  'scale': round(s1, 3)}
            if k == len(P) - 1:
                st['alpha'] = 0        # into the distance
            steps.append(st)
        steps.append({'do': 'hide', 'seconds': [1.0, 1.0]})
        pad_to(steps, meta['cycles'], HERD_LOOP)
        out.append({'id': f'deer{i}', 'script': steps, 'scale': steps[1]['scale'], 'layer': 'back', 'depth': DEPTH['deer'],
                    'shadow': False, 'reflect': False, 'loop': HERD_LOOP, 'sync': 'herd'})
    return out


def whale_steps(name):
    steps = []
    for (x, y) in WHALE_SPOTS[name]:
        sc = round(ppm_at(name, y) / WHALE_PPM, 3)
        steps += [{'do': 'hide', 'seconds': [150.0, 300.0]},
                  {'do': 'teleport', 'to': [x, y], 'scale': sc},
                  {'do': 'face', 'dir': 'right'},
                  {'do': 'play', 'cycle': 'whaleTail', 'times': 1}]
    return steps


def meteor_steps(name):
    steps = []
    for (x, y), d, sc in METEORS[name]:
        steps += [{'do': 'hide', 'seconds': [60.0, 100.0]},
                  {'do': 'teleport', 'to': [x, y], 'scale': sc},
                  {'do': 'face', 'dir': d},
                  {'do': 'play', 'cycle': 'meteor', 'times': 1}]
    return steps


def smoke_actor(name, cache):
    cx, cy = (float(v) for v in cache['chimney'])
    sc = 0.85 if name == 'desktop' else 0.62
    return {'id': 'smoke', 'script': [{'do': 'teleport', 'to': [round(cx, 1), round(cy, 1)], 'scale': sc},
                                      {'do': 'play', 'cycle': 'smoke', 'times': 1}],
            'scale': sc, 'layer': 'back', 'depth': DEPTH['smoke'], 'shadow': False, 'reflect': False}


def cabin_lights(cache):
    """The cabin's windows: a warm firelight that rises and falls softly every second or few, as a lit pane (a
    `window` light: a small rect, not a round glow), over the panes the plate has at their dimmest; the third window
    (a room further from the stove) dimmer."""
    out = []
    for i, (x, y, w, h) in enumerate(cache['windows']):
        iw, ih = float(w) * 0.8, float(h) * 0.8
        out.append({'x': round(float(x) - iw / 2, 1), 'y': round(float(y) - ih / 2, 1), 'w': round(iw, 1),
                    'h': round(ih, 1), 'color': '#ffb25a', 'kind': 'window', 'period': [1.2, 3.6],
                    'min': 0.1 if i != 2 else 0.04, 'max': 0.32 if i != 2 else 0.16})
    return out


def occluders(name):
    """Where the plate stands in front of what moves behind it: on a laptop the cabin, which the reindeer pass behind
    as they go; on a phone the far mountains (the aurora's dragon behind them), the near ridge's tall blocks and the
    cabin, which the reindeer pass behind."""
    if name == 'desktop':
        rects = [[1340, 900, 150, 100]]
    else:
        rects = [[230, 1150, 850, 176]]
    return [{'rect': r, 'depth': DEPTH['occ_far']} for r in rects]


def trails(name):
    """The bears' prints: one print every half a stride (the page puts them on alternate sides of the way she walks),
    in picture px at their usual scale on this form, fading over half a minute (a cub's over 20 s)."""
    k = 1.0 if name == 'desktop' else 1.2
    return [{'actor': 'mother', 'stamp': 'printBear', 'every': round(104.9 / 2 * k), 'fade': 28},
            {'actor': 'cubA', 'stamp': 'printCub', 'every': round(62.2 / 2 * k), 'fade': 20},
            {'actor': 'cubB', 'stamp': 'printCub', 'every': round(62.2 / 2 * k), 'fade': 20}]


def morphs(name):
    m = MORPHS[name]
    return [{'rect': m['rect'], 'sprite': f'dragon_{name}', 'every': [240, 360], 'hold': 8}]


def new_stills(name, meta, cache, fox, perch):
    """Pleasant poses for the still painting: the fox sitting, looking at us; the owl on its block, its face turned
    to us; three reindeer on the far ice; the cabin's smoke."""
    out = []
    path, _ = fox_path(name, cache)
    xf, yf = path.at(path.L * (0.42 if name == 'desktop' else 0.5))
    out.append({'sprite': 'fxSit5', 'x': round(xf), 'y': round(yf), 'scale': fox_scale(name, yf), 'flip': False})
    px, py = perch
    sp = round((3200.0 if name == 'desktop' else 3430.0) / perch_Z(name) / OWL_PPM * OWL_K[name], 3)
    out.append({'sprite': 'owTurn3', 'x': round(px), 'y': round(py), 'scale': sp, 'flip': False})
    pts = DEER_PATH[name]
    D = Path(pts)
    # (on the phone on open far ice between the ridge's blocks, right of the cabin, so its lit windows show and no
    # block stands in front of them; the still painting has no occluders)
    fr = (0.56, 0.62, 0.68) if name == 'desktop' else (0.42, 0.47, 0.52)
    for f, spr, size in zip(fr, ('rdLook1', 'rdGraze1', 'rdWalk2'), (1.0, 0.74, 1.02)):
        x, y = D.at(D.L * f)
        out.append({'sprite': spr, 'x': round(x), 'y': round(y), 'scale': round(ppm_at(name, y) / DEER_PPM * size, 3),
                    'flip': True})
    cx, cy = (float(v) for v in cache['chimney'])
    out.append({'sprite': 'smoke05', 'x': round(cx, 1), 'y': round(cy, 1), 'scale': 0.85 if name == 'desktop' else 0.62,
                'flip': False})
    return out


# ---------------------------------------------------------------- the whole file
def form(name, meta, cache):
    mom = mother_script(name, meta)
    ice = lambda x, y: cache['label'][int(y), int(x)] in (3, 7) and cache['label'][int(y) - 8, int(x)] in (3, 7)
    cubA = cub_script(name, meta, mom, 'cubA', ice=ice)
    cubB = cub_script(name, meta, mom, 'cubB', [cubA], ice=ice)
    sims = dict(mother=mom, cubA=cubA, cubB=cubB)
    seal_steps, spots, seal_loop = seal_script(name, meta, sims, cache)
    # every family loop exactly as long as the mother's, as the engine will time it
    P = round(duration(mom.steps, meta['cycles']), 3)
    for steps in (cubA.steps, cubB.steps):
        pad_to(steps, meta['cycles'], P)
    # the fox and the owl share a loop (`sync: "ridge"`): the owl comes down to its block while the fox sits
    fox = fox_script(name, meta)
    perch = tuple(float(v) for v in cache['perch'][:2])
    FL = round(duration(fox.steps, meta['cycles']), 3)
    sit_t = [t0 for (t0, t1, kind, u0, u1, f) in fox.tl if kind == 'play:foxSitIdle']
    land_at = sit_t[len(sit_t) // 2] if sit_t else FL * 0.5
    owl = owl_steps(name, meta, perch, land_at)
    pad_to(owl, meta['cycles'], FL)
    actors = [
        {'id': 'meteor', 'script': meteor_steps(name), 'scale': METEORS[name][0][2], 'layer': 'back',
         'depth': DEPTH['meteor'], 'shadow': False, 'reflect': False},
        smoke_actor(name, cache),
        *herd(name, meta),
        {'id': 'whale', 'script': whale_steps(name), 'scale': 1.0, 'layer': 'back', 'depth': DEPTH['whale'],
         'shadow': False, 'reflect': True},
        {'id': 'seal', 'script': seal_steps, 'scale': scale_at(name, spots[0][1], SEAL_PPM), 'layer': 'back',
         'depth': DEPTH['seal'], 'shadow': False, 'reflect': True, 'loop': seal_loop},
        {'id': 'fox', 'script': fox.steps, 'scale': fox.steps[0]['scale'], 'layer': 'front', 'depth': DEPTH['fox'],
         'shadow': False, 'reflect': False, 'loop': FL, 'sync': 'ridge'},
        {'id': 'owl', 'script': owl, 'scale': 1.0, 'layer': 'front', 'depth': DEPTH['owl'], 'shadow': False,
         'reflect': False, 'loop': FL, 'sync': 'ridge'},
        {'id': 'cubB', 'script': cubB.steps, 'scale': cubB.steps[0]['scale'], 'layer': 'front', 'depth': DEPTH['cubB'],
         'shadow': False, 'reflect': False, 'loop': P, 'sync': 'family'},
        {'id': 'mother', 'script': mom.steps, 'scale': mom.steps[0]['scale'], 'layer': 'front',
         'depth': DEPTH['mother'], 'shadow': False, 'reflect': False, 'loop': P, 'sync': 'family'},
        {'id': 'cubA', 'script': cubA.steps, 'scale': cubA.steps[0]['scale'], 'layer': 'front', 'depth': DEPTH['cubA'],
         'shadow': False, 'reflect': False, 'loop': P, 'sync': 'family'},
    ]
    c = CAM[name]
    sims['fox'] = fox
    return {
        'size': [c['W'], c['H']],
        'plate': f'aurora-{name}.webp', 'sketch': f'aurora-{name}-sketch.webp', 'stages': f'aurora-{name}-stages.webp',
        'mask': f'aurora-{name}-occ.webp', 'occluders': occluders(name),
        'actors': actors, 'lights': lights(name, cache) + cabin_lights(cache), 'shimmer': shimmer(name, cache),
        'trails': trails(name), 'morphs': morphs(name),
        'stillActors': stills(name) + new_stills(name, meta, cache, fox, perch),
        'snow': True,
    }, sims


def overlap_report(name, sims):
    """How often a cub's box overlaps the mother's (by more than a tenth of the cub's), and the worst overlap."""
    mom = sims['mother']
    P = mom.t
    worst, n, bad = 0.0, 0, 0
    for t in np.arange(0, P, 0.1):
        u, _, _ = mom.state(t)
        x, y = mom.path.at(u)
        k = ppm_at(name, y) / PPM
        hl, ht = BODY['mother']
        mb = (x - hl * k * 0.9, y - ht * k * 0.8, x + hl * k * 0.9, y)
        for key in ('cubA', 'cubB'):
            c = sims[key]
            uc, _, _ = c.state(t)
            xc, yc = c.off if False else c.path.at(uc)
            kc = ppm_at(name, yc) / PPM
            hl2, ht2 = BODY['cub']
            cb = (xc - hl2 * kc, yc - ht2 * kc, xc + hl2 * kc, yc)
            ox = max(0.0, min(mb[2], cb[2]) - max(mb[0], cb[0])) * max(0.0, min(mb[3], cb[3]) - max(mb[1], cb[1]))
            f = ox / ((cb[2] - cb[0]) * (cb[3] - cb[1]))
            worst = max(worst, f)
            n += 1
            bad += f > 0.1
    return bad / max(n, 1), worst


def duration(steps, cycles, start=None):
    """A script's length as the engine plays it (from the rounded numbers in the steps themselves)."""
    x = y = None
    t = 0.0
    for st in steps:
        d = st['do']
        if d == 'teleport':
            x, y = st['to']
        elif d == 'walk':
            tx, ty = st['to']
            t += float(np.hypot(tx - x, ty - y)) / st['speed']
            x, y = tx, ty
        elif d == 'path':
            _, ln = catmull([(x, y)] + [tuple(v) for v in st['via']])
            t += ln / st['speed']
            x, y = st['via'][-1]
        elif d == 'play':
            cy = cycles[st['cycle']]
            t += len(cy['frames']) / cy['fps'] * st.get('times', 1)
        elif d in ('wait', 'hide', 'fade'):
            t += 0.5 * (st['seconds'][0] + st['seconds'][1])
    return t


def pad_to(steps, cycles, total):
    """Make a script last exactly `total` seconds by adjusting its last wait (or hide)."""
    last = max(i for i, st in enumerate(steps) if st['do'] in ('wait', 'hide'))
    extra = total - duration(steps, cycles)
    v = round(steps[last]['seconds'][0] + extra, 3)
    if v < 0:
        raise SystemExit(f'a script runs {-v:.2f}s over its loop')
    steps[last]['seconds'] = [v, v]


def load_cache(name):
    path = os.path.join(DEV, f'scene-{name}.npz')
    if not os.path.exists(path):
        raise SystemExit(f'{path} is missing: run make.py first')
    return dict(np.load(path))


def check_ground(name, sims, cache):
    """Every point a bear or the fox stands on is ice (not water, not a ridge; the phone's fox walks the far
    ridge's snow) and outside the words."""
    lab = cache['label']
    bad = []
    for key, s in sims.items():
        for st in s.steps:
            if st['do'] in ('walk', 'teleport'):
                x, y = st['to']
                ok = lab[int(y), int(x)] in (3, 7) or (key == 'fox' and name == 'phone' and lab[int(y), int(x)] == 4)
                if not ok or in_text(name, x, y):
                    bad.append((key, x, y, int(lab[int(y), int(x)])))
    return bad


def check_words(name, actors):
    """No place any actor goes is in the words' part of the picture."""
    bad = []
    for a in actors:
        for st in a['script']:
            pts = [st['to']] if 'to' in st else st.get('via', [])
            for x, y in pts:
                if in_text(name, x, y):
                    bad.append((a['id'], x, y))
    return bad


def main():
    meta_path = os.path.join(DEV, 'sprites-meta.json')
    meta2_path = os.path.join(DEV, 'sprites2-meta.json')
    for p_ in (meta_path, meta2_path):
        if not os.path.exists(p_):
            raise SystemExit(f'{p_} is missing: run sprites.py and sprites2.py first')
    meta1 = json.load(open(meta_path))
    meta2 = json.load(open(meta2_path))
    clash = set(meta1['frames']) & set(meta2['frames'])
    if clash:
        raise SystemExit(f'frame names in both sheets: {sorted(clash)[:5]}')
    meta = dict(frames={**meta1['frames'], **meta2['frames']}, cycles={**meta1['cycles'], **meta2['cycles']})
    out = {'key': 'aurora', 'snow': True, 'sweeps': SWEEPS, 'forms': {},
           'sprites': [{'src': meta1['src'], 'frames': meta1['frames']}, {'src': meta2['src'], 'frames': meta2['frames']}],
           'cycles': meta['cycles']}
    for name in ('desktop', 'phone'):
        cache = load_cache(name)
        f, sims = form(name, meta, cache)
        bad = check_ground(name, sims, cache) + check_words(name, f['actors'])
        if bad:
            raise SystemExit(f'{name}: off the ice or in the words: {bad}')
        out['forms'][name] = f
        sc = [st.get('scale') for st in sims['mother'].steps if 'scale' in st]
        frac, worst = overlap_report(name, sims)
        seal = next(a for a in f['actors'] if a['id'] == 'seal')
        fox = next(a for a in f['actors'] if a['id'] == 'fox')
        P_ = next(x for x in f['actors'] if x['id'] == 'mother')['loop']
        print(f'[{name}] loop {P_}s; mother {len(sims["mother"].steps)} steps, scale {min(sc):.2f}-{max(sc):.2f} '
              f'({1.7 * PPM * min(sc):.0f}-{1.7 * PPM * max(sc):.0f} px long); cubs {len(sims["cubA"].steps)} and '
              f'{len(sims["cubB"].steps)} steps ({sum(st.get("cycle") == "cubTumble" for st in sims["cubA"].steps + sims["cubB"].steps)} '
              f'tumbles); a cub over her {100 * frac:.1f}% of the time (worst {100 * worst:.0f}% of the cub); seal at '
              f'{[st["to"] for st in seal["script"] if st["do"] == "teleport"]}, loop about {seal["loop"]}s; '
              f'{len(f["lights"])} lights; shimmer {f["shimmer"][0]["rect"]}')
        print(f'[{name}] fox loop {fox["loop"]}s ({len(fox["script"])} steps, scale {fox["scale"]}, '
              f'{sum(st.get("cycle") == "foxPounce" for st in fox["script"])} pounces); herd every {HERD_LOOP}s; '
              f'{len(f["actors"])} actors; {len(f["stillActors"])} stills')
    path = os.path.join(ART, 'aurora.json')
    with open(path, 'w') as fh:
        json.dump(out, fh, separators=(',', ':'))
    print(f'{path}: {os.path.getsize(path)} bytes')


if __name__ == '__main__':
    main()
