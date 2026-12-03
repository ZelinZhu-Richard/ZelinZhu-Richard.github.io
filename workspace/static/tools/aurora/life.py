"""The life of the aurora painting on /static/: writes art/aurora.json (the scene contract the page's engine reads).

    python3 workspace/static/tools/aurora/life.py

It needs the sprite table (sprites.py writes it to workspace/home/_dev/static/aurora-life/sprites-meta.json) and the
study's data (make.py writes scene-<form>.npz there); run sprites.py and make.py first.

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
DEV = os.path.join(WORKSPACE, 'home', '_dev', 'static', 'aurora-life')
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

    def __init__(self, name, meta, path, u0, facing):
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
        self.steps.append({'do': 'teleport', 'to': [round(x), round(y)], 'scale': scale_at(name, y)})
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
    actors = [
        {'id': 'seal', 'script': seal_steps, 'scale': scale_at(name, spots[0][1], SEAL_PPM), 'layer': 'back',
         'shadow': False, 'reflect': True, 'loop': seal_loop},
        {'id': 'cubB', 'script': cubB.steps, 'scale': cubB.steps[0]['scale'], 'layer': 'front', 'shadow': False,
         'reflect': False, 'loop': P, 'sync': 'family'},
        {'id': 'mother', 'script': mom.steps, 'scale': mom.steps[0]['scale'], 'layer': 'front', 'shadow': False,
         'reflect': False, 'loop': P, 'sync': 'family'},
        {'id': 'cubA', 'script': cubA.steps, 'scale': cubA.steps[0]['scale'], 'layer': 'front', 'shadow': False,
         'reflect': False, 'loop': P, 'sync': 'family'},
    ]
    c = CAM[name]
    return {
        'size': [c['W'], c['H']],
        'plate': f'aurora-{name}.webp', 'sketch': f'aurora-{name}-sketch.webp', 'stages': f'aurora-{name}-stages.webp',
        'actors': actors, 'lights': lights(name, cache), 'shimmer': shimmer(name, cache), 'stillActors': stills(name),
        'snow': True, 'loop': P,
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
        elif d == 'play':
            cy = cycles[st['cycle']]
            t += len(cy['frames']) / cy['fps'] * st.get('times', 1)
        elif d in ('wait', 'hide'):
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
    """Every point a bear stands on is ice (not water, not a ridge) and outside the words."""
    lab = cache['label']
    bad = []
    for key, s in sims.items():
        for st in s.steps:
            if st['do'] in ('walk', 'teleport'):
                x, y = st['to']
                if lab[int(y), int(x)] not in (3, 7) or in_text(name, x, y):
                    bad.append((key, x, y, int(lab[int(y), int(x)])))
    return bad


def main():
    meta_path = os.path.join(DEV, 'sprites-meta.json')
    if not os.path.exists(meta_path):
        raise SystemExit(f'{meta_path} is missing: run sprites.py first')
    meta = json.load(open(meta_path))
    out = {'key': 'aurora', 'snow': True, 'sweeps': SWEEPS, 'forms': {},
           'sprites': {'src': meta['src'], 'frames': meta['frames']}, 'cycles': meta['cycles'], 'ppm': meta['ppm']}
    for name in ('desktop', 'phone'):
        cache = load_cache(name)
        f, sims = form(name, meta, cache)
        bad = check_ground(name, sims, cache)
        if bad:
            raise SystemExit(f'{name}: off the ice or in the words: {bad}')
        out['forms'][name] = f
        sc = [st.get('scale') for st in sims['mother'].steps if 'scale' in st]
        frac, worst = overlap_report(name, sims)
        seal = next(a for a in f['actors'] if a['id'] == 'seal')
        print(f'[{name}] loop {f["loop"]}s; mother {len(sims["mother"].steps)} steps, scale {min(sc):.2f}-{max(sc):.2f} '
              f'({1.7 * PPM * min(sc):.0f}-{1.7 * PPM * max(sc):.0f} px long); cubs {len(sims["cubA"].steps)} and '
              f'{len(sims["cubB"].steps)} steps ({sum(st.get("cycle") == "cubTumble" for st in sims["cubA"].steps + sims["cubB"].steps)} '
              f'tumbles); a cub over her {100 * frac:.1f}% of the time (worst {100 * worst:.0f}% of the cub); seal at '
              f'{[st["to"] for st in seal["script"] if st["do"] == "teleport"]}, loop about {seal["loop"]}s; '
              f'{len(f["lights"])} lights; shimmer {f["shimmer"][0]["rect"]}')
    path = os.path.join(ART, 'aurora.json')
    with open(path, 'w') as fh:
        json.dump(out, fh, separators=(',', ':'))
    print(f'{path}: {os.path.getsize(path)} bytes')


if __name__ == '__main__':
    main()
