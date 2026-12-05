"""The Shanghai painting's moving layer: the sprite sheet and the scene data the page's engine reads.

    python3 workspace/static/tools/shanghai/life.py [--art DIR] [--dev DIR]

Writes workspace/static/art/shanghai-sprites.webp (every actor's frames, painted, with alpha, packed in rows) and
workspace/static/art/shanghai.json (both forms: the plate, sketch and stage map's names, the actors and their
scripts, the lights, a faint shimmer on the Pearl Tower's reflection, and the still actors for a page that does not
move). make.py runs it at the end; it can also run alone (it builds the two studies it needs, about 12 seconds).

Everything is placed from the scene's own geometry (scene.py): the promenade from its Bank curve and the camera,
the boats on the water plane, every light from the study's light list, the Pearl Tower's spheres and the towers'
crowns from their anchors. Nothing is placed by eye.

Scale: a sprite at scale 1 is its size at the foot of the desktop picture (people, the cat) or at 4 px a metre (the
boats). Each walk step gives the scale it ends at; the engine eases the scale along the step. Speeds are set from
each cycle's stride so that feet do not slide (see CYCLE_STRIDE and README.md).
"""
import argparse
import io
import json
import os
import sys

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import numpy as np  # noqa: E402
from PIL import Image  # noqa: E402
from scipy import ndimage as ndi  # noqa: E402

import scene  # noqa: E402
import figures as FG  # noqa: E402
import more  # noqa: E402
from paint import Painter  # noqa: E402
from rig import TILT  # noqa: E402

STATIC = os.path.dirname(os.path.dirname(HERE))
WORKSPACE = os.path.dirname(STATIC)
SPRITE_BUDGET = 200_000          # each of the two sheets
KEY = 'shanghai'
# the depth each kind of actor is drawn at (actors and the occluders are drawn in depth order): the dragon behind
# the plate's towers and clouds (the occluders, 2), the drifting clouds in front of them, then the river, the
# promenade, the sky's small things
DEPTH = dict(dragon=1, clouds=3, boats=5, porpoises=5, people=6, smoke=7, sky=8)

# where nothing moves: the page's words. Desktop: x < 55% and y < 60% together (and the laptop's text box, x < 50%
# and y < 88%, for lights); phone: the top 55%.
LIFE_BOX = {'desktop': (0.55, 0.60), 'phone': (1.0, 0.55)}


def quiet(form, L, x, y):
    W, H = L['W'], L['H']
    bx, by = LIFE_BOX[form]
    if x < bx * W and y < by * H:
        return True
    tx, ty = L['text']
    return x < tx * W and y < ty * H


def switching_windows(dabs, L):
    """The windows the page switches on and off (a seeded 15% of the lit ones that are clear of the words): the plate
    is painted without them, and the scene data lists them as window lights."""
    form = 'desktop' if L['W'] > L['H'] else 'phone'
    rng = np.random.default_rng(L['seed'] + 600)
    ok = [d for d in dabs if d.get('role') == 'window' and 'uid' in d and 0 <= d['x'] < L['W'] and
          0 <= d['y'] < L['H'] and not quiet(form, L, d['x'], d['y']) and d['len'] >= 1.2]
    pick = rng.random(len(ok)) < 0.15
    return {d['uid'] for d, p in zip(ok, pick) if p}


# ------------------------------------------------------------------------------------------------
# frames -> a painted, packed sprite sheet
# ------------------------------------------------------------------------------------------------
def crop(fr):
    rgb, a, ax, ay = fr
    ys, xs = np.nonzero(a > 0.004)
    if len(xs) == 0:
        return np.zeros((1, 1, 3), np.float32), np.zeros((1, 1), np.float32), 0, 0
    x0, x1, y0, y1 = max(0, xs.min() - 1), min(a.shape[1], xs.max() + 2), max(0, ys.min() - 1), min(a.shape[0],
                                                                                                       ys.max() + 2)
    return rgb[y0:y1, x0:x1], a[y0:y1, x0:x1], ax - x0, ay - y0


def paint_sprite(rgb, a, seed, R=(1.3,), ang=np.pi / 2, angw=0.25, alpha=0.75, spacing=0.75):
    """Repaint a frame with the picture's own stroke painter (small brushes, cut at colour edges, kept inside the
    figure), so the actors carry the same brushwork as the plate. The alpha is the figure's own soft edge."""
    if a.max() <= 0:
        return rgb
    H, W = a.shape
    pad = 3
    A = np.pad(a, pad)
    C = np.pad(rgb, ((pad, pad), (pad, pad), (0, 0)))
    # spread the figure's colours outwards, so a stroke at the edge never picks up the empty background
    _, (iy, ix) = ndi.distance_transform_edt(A < 0.25, return_indices=True)
    ref = C[iy, ix]
    label = np.zeros(A.shape, np.uint8)
    styles = {0: dict(len=(1.4, 2.8), ajit=0.12, jit=0.035, alpha=0.9, dry=0.15, edge=0.07, bvar=0.14, bk=0.25)}
    p = Painter(ref, label, np.ones(A.shape, np.float32), np.full(A.shape, ang, np.float32),
                np.full(A.shape, angw, np.float32), styles, seed=seed, ground=ref.copy(),
                cov={0: np.clip(A * 1.5, 0, 1)})
    for r in R:
        p.layer(r, first=True, spacing=spacing, alpha=alpha, blur=0.3, snap=0.11, snap_labels=[0],
                mask_labels={0: 0.0}, flow_sigma=1.2)
    out = np.clip(p.canvas, 0, 1)[pad:pad + H, pad:pad + W]
    return out.astype(np.float32)


def build_frames():
    """All frames, by cycle name, and each cycle's frame rate."""
    cyc = {}
    fps = {}
    for name in FG.WALKERS:
        cyc[name + 'Away'] = FG.person_frames(name, FG.YAW_AWAY, 'walk', 4)
        cyc[name + 'Toward'] = FG.person_frames(name, FG.YAW_TOWARD, 'walk', 4)
        cyc[name + 'Side'] = FG.person_frames(name, FG.YAW_SIDE, 'walk', 4)
        cyc[name + 'Look'] = FG.person_frames(name, FG.YAW_LOOK, 'look', 4 if name == 'pair' else 2)
        for k in ('Away', 'Toward', 'Side'):
            fps[name + k] = FG.WALK_FPS
        fps[name + 'Look'] = 1.6 if name == 'pair' else 0.8
    cat = FG.cat_frames()
    cyc.update(cat)
    fps.update(catSit=3.0, catLook=1.6, catWalk=6.0, catStretch=2.5, catSettle=3.0, catGroom=3.0)
    run, idle = FG.ferry_frames()
    cyc['ferryRun'], cyc['ferryIdle'] = run, idle
    cyc['tourRun'] = FG.tour_frames()
    cyc['bargeRun'] = FG.barge_frames()
    fps.update(ferryRun=1.5, ferryIdle=0.9, tourRun=1.2, bargeRun=1.0)
    cyc['flock'] = FG.flock_frames()
    fps['flock'] = 5.0
    cyc['plane'] = FG.plane_frames()
    fps['plane'] = 1.1
    return cyc, fps


def jump_rise():
    """How high the tabby's jump onto the bull is, in sprite px (from the desktop picture; the phone's is the same
    within a pixel, both scaling with the people)."""
    g = Geo('desktop')
    sc = scene.build('desktop', actors=False) if _STUDIES.get('desktop') is None else _STUDIES['desktop']
    return more.jump_geometry(g, sc, CAT_K)['rise']


_STUDIES = {}


# stride per cycle in sprite px at scale 1, along the direction the sprite moves on screen, so that the speed which
# keeps the feet still is stride * fps / frames (px/s), times the actor's scale
def cycle_stride():
    away = np.hypot(np.cos(np.radians(FG.YAW_AWAY)), np.sin(np.radians(FG.YAW_AWAY)) * np.sin(TILT))
    out = {}
    for name, sp in FG.WALKERS.items():
        S = sp['stride'] * sp['H'] / 19.0
        out[name + 'Away'] = 2 * S * away
        out[name + 'Toward'] = 2 * S * away
        out[name + 'Side'] = 2 * S
    # the cat's feet are down for 60% of its cycle and go back 7 px meanwhile: it goes 7 / 0.6 px a cycle
    out['catWalk'] = 7.0 / 0.6
    return out


def pack(frames, width=1024, pad=2):
    """Shelf-pack frames (tallest first) into rows: returns the sheet and {name: [x, y, w, h, ax, ay]}."""
    items = sorted(frames.items(), key=lambda kv: (-kv[1][1].shape[0], kv[0]))
    x = y = row_h = 0
    pos = {}
    for name, (rgb, a, ax, ay) in items:
        h, w = a.shape
        if x + w + pad > width:
            x = 0
            y += row_h + pad
            row_h = 0
        pos[name] = (x, y)
        x += w + pad
        row_h = max(row_h, h)
    H = y + row_h
    sheet = np.zeros((H, width, 4), np.float32)
    table = {}
    for name, (rgb, a, ax, ay) in items:
        x, y = pos[name]
        h, w = a.shape
        sheet[y:y + h, x:x + w, :3] = rgb
        sheet[y:y + h, x:x + w, 3] = a
        table[name] = [int(x), int(y), int(w), int(h), int(ax), int(ay)]
    return sheet, table


def encode_sheet(sheet, lossy_first=False):
    rgba = np.clip(sheet * 255 + 0.5, 0, 255).astype(np.uint8)
    # fully transparent pixels carry no colour
    rgba[rgba[..., 3] == 0, :3] = 0
    img = Image.fromarray(rgba, 'RGBA')
    if not lossy_first:
        buf = io.BytesIO()
        img.save(buf, 'WEBP', lossless=True, quality=100, method=6, exact=False)
        if buf.tell() <= SPRITE_BUDGET:
            return buf.getvalue(), 'lossless', img
    for q in range(92, 50, -3):
        b = io.BytesIO()
        img.save(b, 'WEBP', quality=q, alpha_quality=100, method=6)
        if b.tell() <= SPRITE_BUDGET:
            return b.getvalue(), f'lossy q={q}', img
    raise SystemExit('sprite sheet over budget')


def paint_frames(cyc, fps, seed):
    frames, cycles = {}, {}
    for cname, frs in cyc.items():
        names = []
        for i, fr in enumerate(frs):
            rgb, a, ax, ay = crop(fr)
            seed += 1
            if cname.startswith(('ferry', 'tour', 'barge')):
                rgb = paint_sprite(rgb, a, seed, R=(1.8,), ang=0.0, angw=0.4, alpha=0.8, spacing=1.2)
            elif cname in ('flock', 'plane') or cname in more.NO_PAINT or cname.startswith('dragonStill'):
                pass
            elif cname.startswith('dragon'):
                rgb = paint_sprite(rgb, a, seed, R=(1.1,), ang=0.0, angw=0.2, alpha=0.5)
            else:
                rgb = paint_sprite(rgb, a, seed, R=(1.0,), alpha=0.55)
            nm = f'{cname}_{i}' if not cname.startswith('dragonStill') else cname
            frames[nm] = (rgb, a, ax, ay)
            names.append(nm)
        if cname in fps:
            cycles[cname] = dict(frames=names, fps=fps[cname])
    return frames, cycles, seed


def make_sheet(dev, stills=None, big=None):
    """Two sheets: the walkers, the cat, the boats and the small new lives on the first (lossless); the dragon, the
    porpoises and the clouds on the second (lossy, with exact alpha). stills: {name: frame} composed frames that go
    on the second sheet (the still dragon)."""
    cyc, fps = build_frames()
    small = more.frames_small(jump_rise())
    cyc.update(small)
    fps.update({k: more.FPS[k] for k in small})
    frames1, cycles, seed = paint_frames(cyc, fps, 9100)
    big = big if big is not None else more.frames_big()
    fps2 = {k: more.FPS[k] for k in big}
    frames2, cycles2, seed = paint_frames(big, fps2, seed)
    if stills:
        f3, _, _ = paint_frames({k: [v] for k, v in stills.items()}, {}, seed)
        frames2.update(f3)
    cycles.update(cycles2)
    out = []
    for i, frames in enumerate((frames1, frames2)):
        sheet, table = pack(frames)
        data, how, img = encode_sheet(sheet, lossy_first=(i == 1))
        if dev:
            os.makedirs(dev, exist_ok=True)
            img.save(os.path.join(dev, f'sprites{i + 1}.png'))
        out.append((data, how, table, img.size))
    return out, cycles, big


# ------------------------------------------------------------------------------------------------
# the scene: routes and lights, from the scene's geometry
# ------------------------------------------------------------------------------------------------
PEOPLE_PX_M = 3000.0 / 790.0            # scale 1 for people and the cat: the foot of the desktop picture
PHONE_LIFT = 1.25                        # the phone picture is shown smaller: its people are drawn a little larger
CAT_K = 1.0                              # the cat (storybook size, as the people are): sitting, ears up, about 75% of
                                         # a walker's height, the smallest at which its ears and tail still read


class Geo:
    def __init__(self, form):
        self.form = form
        self.L = scene.LAYOUTS[form]
        self.cam = scene.Cam(self.L)
        self.bank = scene.Bank(self.L)
        self.W, self.H = self.L['W'], self.L['H']

    def prom(self, t, off):
        X, Z = self.bank.w(t, off)
        x, y = self.cam.p(X, 0, Z)
        return float(x), float(y), float(Z)

    def pscale(self, Z):
        k = PHONE_LIFT if self.form == 'phone' else 1.0
        return k * (self.cam.f / Z) / PEOPLE_PX_M

    def bscale(self, Z):
        return (self.cam.f / Z) / FG.BOAT_PX_M

    def on_water(self, x, y):
        """Screen point -> (X, Z) on the water plane."""
        Z = self.cam.f * self.cam.eh / (y - self.cam.yh)
        return self.cam.unx(x, Z), Z

    def t_for_y(self, y, off):
        """The promenade t whose point at offset off is at screen row y."""
        ts = np.linspace(-900, 1400, 4601)
        ys = np.array([self.prom(t, off)[1] for t in ts])
        i = int(np.argmin(np.abs(ys - y)))
        return float(ts[i])


def r1(v):
    return round(float(v), 1)


def r3(v):
    return round(float(v), 3)


def walk_steps(g, cycle, pts, stride, fps, nframes, scale_fn, slow=1.0):
    """Walk steps through screen points [(x, y, Z)], each ending at its point's scale, at the speed that keeps the
    feet still for that cycle at the step's mean scale."""
    out = []
    prev = pts[0]
    for p in pts[1:]:
        s0, s1 = scale_fn(prev[2]), scale_fn(p[2])
        sp = stride * fps / nframes * (s0 + s1) / 2 * slow
        out.append({'do': 'walk', 'cycle': cycle, 'to': [r1(p[0]), r1(p[1])], 'speed': r3(sp), 'scale': r3(s1)})
        prev = p
    return out


def prom_path(g, t0, t1, off, n=None):
    n = n or max(2, int(abs(t1 - t0) / 110) + 1)
    return [g.prom(t, off) for t in np.linspace(t0, t1, n + 1)]


def people(g, strides, cycles, cat_t):
    """The walkers' scripts. Each strolls up the promenade from below the picture, now and then crosses to the river
    wall to look at Pudong, turns back, and walks out of the picture again; then hides for a while. Each loop is
    begun at its own place (start: a promenade t on the way up, or None to come in from below after 'first' s), so
    that two or three are out when the picture is finished and they are spread along the promenade."""
    acts = []
    form = g.form
    bottom = g.H + 30            # feet this far below the foot of the picture: out of sight
    plans = {
        # lane offset (m from the water's edge), how far up (t), rail visits (t), where the loop begins, hide range
        # (lanes spread over the promenade's width, so they do not queue in single file along the lamps)
        'lady': dict(off=5.5, far=240.0, rail=[60.0], start=-40.0, hide=[25, 55]),
        'gent': dict(off=14.5, far=340.0, rail=[], start=190.0, hide=[30, 70]),
        'brolly': dict(off=8.0, far=120.0, rail=[-60.0], start=None, first=10.0, hide=[40, 90]),
        'dogwalk': dict(off=12.0, far=290.0, rail=[], start=None, first=26.0, hide=[30, 60]),
        'pair': dict(off=10.0, far=210.0, rail=[130.0], start=130.0, hide=[45, 90]),
        'corgi': dict(off=7.0, far=270.0, rail=[], start=None, first=48.0, hide=[40, 80]),
    }
    k = 0.8 if form == 'phone' else 1.0
    for name, pl in plans.items():
        off = pl['off']
        t_in = g.t_for_y(bottom, off)
        sf = g.pscale
        st_a = strides[name + 'Away']
        st_s = strides[name + 'Side']
        fps = FG.WALK_FPS
        rails = [r * k for r in pl['rail'] if abs(r * k - cat_t) > 25]
        far = pl['far'] * k
        start = pl['start'] * k if pl['start'] is not None else None
        stops = sorted(set([t_in] + rails + [far] + ([start] if start is not None else [])))
        up, mark = [], None
        for i in range(len(stops) - 1):
            if start is not None and abs(stops[i] - start) < 1e-6:
                mark = len(up)
            up += walk_steps(g, name + 'Away', prom_path(g, stops[i], stops[i + 1], off), st_a, fps, 4, sf)
            if stops[i + 1] in rails:
                a, b = g.prom(stops[i + 1], off), g.prom(stops[i + 1], 2.8)
                up += walk_steps(g, name + 'Side', [a, b], st_s, fps, 4, sf)
                up += [{'do': 'play', 'cycle': name + 'Look', 'times': 3 if name == 'pair' else 4},
                       {'do': 'wait', 'seconds': [2, 6]}]
                up += walk_steps(g, name + 'Side', [b, a], st_s, fps, 4, sf)
        # at the top of the walk: a look out over the river, then back down
        down = [{'do': 'play', 'cycle': name + 'Look', 'times': 1 if name == 'pair' else 2},
                {'do': 'face', 'dir': 'left'}]
        down += walk_steps(g, name + 'Toward', prom_path(g, far, t_in, off), st_a, fps, 4, sf)
        p_in = g.prom(t_in, off)
        enter = [{'do': 'teleport', 'to': [r1(p_in[0]), r1(p_in[1])], 'scale': r3(sf(p_in[2]))}]
        hide = [{'do': 'hide', 'seconds': pl['hide']}]
        if start is not None and mark is not None:
            ps = g.prom(start, off)
            if any(abs(start - r) < 1e-6 for r in rails):
                # begin at the rail, looking out
                ps = g.prom(start, 2.8)
                j = mark - 1
                while up[j]['do'] != 'play':
                    j -= 1
                script = ([{'do': 'teleport', 'to': [r1(ps[0]), r1(ps[1])], 'scale': r3(sf(ps[2]))},
                           {'do': 'face', 'dir': 'right'}] + up[j:] + down + hide + enter + up[:j])
            else:
                script = ([{'do': 'teleport', 'to': [r1(ps[0]), r1(ps[1])], 'scale': r3(sf(ps[2]))}] + up[mark:] +
                          down + hide + enter + up[:mark])
        else:
            script = [{'do': 'hide', 'seconds': [pl['first'], pl['first'] + 4]}] + enter + up + down + hide
        acts.append(dict(id=name, script=script, scale=r3(sf(p_in[2])), layer='front', shadow=True, reflect=False))
    return acts


def cat_actor(g, sc, strides):
    """The cat: on the river wall beside a lit lamp near the foot of the picture. It sits facing the river (its tail
    flicks), looks round at us now and then, stretches, walks a few steps into the lamp's pool, sits there, and goes
    back to the wall."""
    lamps = [a for a in sc['anchors'].get('plamps', []) if a['lit']]
    # desktop: the lamp at about 893 m, so the cat stays clear of the words on a window as narrow as 1280px (there the
    # column's right edge, 8vw + 34rem + life.js's 24px, falls at picture x 1257; the next lamp down would put the
    # cat under it, faded out, while it sits in the lamp's pool)
    want = 900.0 if g.form == 'desktop' else 700.0
    lamp = min(lamps, key=lambda a: abs(a['Z'] - want))
    t = lamp['t'] + 2.5
    w0 = g.prom(t, 0.9)
    w1 = g.prom(t, 5.6)
    s0, s1 = g.pscale(w0[2]) * CAT_K, g.pscale(w1[2]) * CAT_K
    st = strides['catWalk']
    sp = st * 6.0 / 6 * (s0 + s1) / 2      # catWalk: 6 frames at 6 fps
    script = [
        {'do': 'teleport', 'to': [r1(w0[0]), r1(w0[1])], 'scale': r3(s0)},
        {'do': 'face', 'dir': 'right'},
        {'do': 'play', 'cycle': 'catSit', 'times': 4},
        {'do': 'play', 'cycle': 'catLook', 'times': 1},
        {'do': 'play', 'cycle': 'catSit', 'times': 6},
        {'do': 'play', 'cycle': 'catStretch', 'times': 1},
        {'do': 'walk', 'cycle': 'catWalk', 'to': [r1(w1[0]), r1(w1[1])], 'speed': r3(sp), 'scale': r3(s1)},
        {'do': 'play', 'cycle': 'catSettle', 'times': 1},
        {'do': 'play', 'cycle': 'catSit', 'times': 3},
        {'do': 'play', 'cycle': 'catGroom', 'times': 3},
        {'do': 'play', 'cycle': 'catSit', 'times': 2},
        {'do': 'play', 'cycle': 'catLook', 'times': 1},
        {'do': 'play', 'cycle': 'catSit', 'times': 4},
        {'do': 'play', 'cycle': 'catStretch', 'times': 1},
        {'do': 'face', 'dir': 'right'},
        {'do': 'walk', 'cycle': 'catWalk', 'to': [r1(w0[0]), r1(w0[1])], 'speed': r3(sp), 'scale': r3(s0)},
        {'do': 'play', 'cycle': 'catSettle', 'times': 1},
    ]
    # and once a loop she goes to the bronze bull on the plaza, jumps up on its back and sits there a while, washes,
    # looks round at us, and jumps down and comes back to her wall
    jg = more.jump_geometry(g, sc, CAT_K)
    (gx, gy), (bx, by), sj = jg['ground'], jg['back'], jg['scale']
    spb = st * 6.0 / 6 * (s0 + sj) / 2
    script += [
        {'do': 'play', 'cycle': 'catSit', 'times': 3},
        {'do': 'play', 'cycle': 'catStretch', 'times': 1},
        {'do': 'walk', 'cycle': 'catWalk', 'to': [r1(gx), r1(gy)], 'speed': r3(spb), 'scale': r3(sj)},
        {'do': 'face', 'dir': 'right'},
        {'do': 'play', 'cycle': 'catJump', 'times': 1},
        {'do': 'teleport', 'to': [r1(bx), r1(by)], 'scale': r3(sj)},
        {'do': 'play', 'cycle': 'catSettle', 'times': 1},
        {'do': 'play', 'cycle': 'catSit', 'times': 5},
        {'do': 'play', 'cycle': 'catLook', 'times': 1},
        {'do': 'play', 'cycle': 'catSit', 'times': 4},
        {'do': 'play', 'cycle': 'catGroom', 'times': 2},
        {'do': 'play', 'cycle': 'catSit', 'times': 5},
        {'do': 'play', 'cycle': 'catLook', 'times': 1},
        {'do': 'play', 'cycle': 'catSit', 'times': 3},
        {'do': 'play', 'cycle': 'catStretch', 'times': 1},
        {'do': 'teleport', 'to': [r1(gx), r1(gy)], 'scale': r3(sj)},
        {'do': 'play', 'cycle': 'catJumpDown', 'times': 1},
        {'do': 'walk', 'cycle': 'catWalk', 'to': [r1(w0[0]), r1(w0[1])], 'speed': r3(spb), 'scale': r3(s0)},
        {'do': 'face', 'dir': 'right'},
        {'do': 'play', 'cycle': 'catSettle', 'times': 1},
    ]
    return dict(id='cat', script=script, scale=r3(s0), layer='front', shadow=True, reflect=False), t, lamp


def boats(g, sc):
    W, H = g.W, g.H
    cam = g.cam
    lab = sc['label']
    acts = []
    still = []
    Zf = 1300.0 if g.form == 'desktop' else 1150.0
    # the ferry: across the river at one depth, between the Bund's pier and the right edge
    yf = cam.base(Zf)
    tb = g.bank.t_at_Z(Zf)
    Xe = g.bank.w(tb, 0.0)[0]
    pier = cam.p(Xe + 24.0, 0, Zf)
    s_f = g.bscale(Zf)
    half = 18 * FG.BOAT_PX_M * s_f
    out_x = W + half + 15
    v = 4.5   # m/s
    sp_f = v * cam.f / Zf
    ferry = [
        {'do': 'teleport', 'to': [r1((pier[0] + out_x) / 2), r1(yf)], 'scale': r3(s_f)},
        {'do': 'walk', 'cycle': 'ferryRun', 'to': [r1(pier[0]), r1(yf)], 'speed': r3(sp_f)},
        {'do': 'play', 'cycle': 'ferryIdle', 'times': 6},
        {'do': 'walk', 'cycle': 'ferryRun', 'to': [r1(out_x), r1(yf)], 'speed': r3(sp_f)},
        {'do': 'hide', 'seconds': [25, 55]},
        {'do': 'teleport', 'to': [r1(out_x), r1(yf)], 'scale': r3(s_f)},
        {'do': 'walk', 'cycle': 'ferryRun', 'to': [r1((pier[0] + out_x) / 2), r1(yf)], 'speed': r3(sp_f)},
    ]
    acts.append(dict(id='ferry', script=ferry, scale=r3(s_f), layer='back', shadow=False, reflect=True))
    still.append(dict(sprite='ferryIdle_0', x=r1(pier[0]), y=r1(yf), scale=r3(s_f), flip=False))
    # the tour boat and the barge cross the river too, each at its own depth (their sprites are side views: a boat
    # seen side on moves across the picture, never along the river's depth): the tour boat nearer, with its lanterns,
    # to the Bund's lower landing, where it waits a while, and back out; the barge far up the river, slowly, to a
    # mooring off the Bund and back
    def crossing(cycle, Z, dock_off, v, wait, hide, first_hide, length):
        y = cam.base(Z)
        Xe_ = g.bank.w(g.bank.t_at_Z(Z), 0.0)[0]
        dock = cam.p(Xe_ + dock_off, 0, Z)
        s_ = g.bscale(Z)
        out_ = W + length / 2 * FG.BOAT_PX_M * s_ + 15
        sp = v * cam.f / Z
        return [
            {'do': 'hide', 'seconds': first_hide},
            {'do': 'teleport', 'to': [r1(out_), r1(y)], 'scale': r3(s_)},
            {'do': 'walk', 'cycle': cycle, 'to': [r1(dock[0]), r1(y)], 'speed': r3(sp)},
            {'do': 'wait', 'seconds': wait, 'cycle': cycle},
            {'do': 'face', 'dir': 'right'},
            {'do': 'walk', 'cycle': cycle, 'to': [r1(out_), r1(y)], 'speed': r3(sp)},
            {'do': 'hide', 'seconds': hide},
        ], (dock[0], y, s_)
    tour, (tx, ty, ts) = crossing('tourRun', Zf * 0.76, 30.0, 3.2, [10, 22], [35, 70], [6, 14], 30)
    acts.append(dict(id='tour', script=tour, scale=r3(ts), layer='back', shadow=False, reflect=True))
    still.append(dict(sprite='tourRun_0', x=r1(tx + 0.45 * (W - tx)), y=r1(ty), scale=r3(ts), flip=False))
    barge, _ = crossing('bargeRun', Zf * 1.45, 45.0, 2.0, [14, 30], [50, 100], [20, 40], 40)
    acts.append(dict(id='barge', script=barge, scale=r3(g.bscale(Zf * 1.45)), layer='back', shadow=False,
                     reflect=True))
    # check: every lane point is on the water
    for a in acts:
        for st in a['script']:
            if 'to' in st:
                x, y = st['to']
                if 0 <= x < W and 0 <= y < H:
                    assert lab[int(y), int(x)] == scene.WATER, (a['id'], st, int(lab[int(y), int(x)]))
    return acts, still


def sky_actors(g):
    W, H = g.W, g.H
    # desktop: both passes of the flock and the aircraft above every tower's top. Phone: the towers' tops lie in the
    # words' part of the picture, so there is no 'high up' to fly in: the flock flies low over the near water
    # (birds in front of the far bank, near us), and there is no aircraft
    if g.form == 'desktop':
        a0, a1 = (W + 60.0, 330.0), (1560.0, -60.0)
        b0, b1 = (1720.0, -60.0), (W + 60.0, 430.0)
        p0, p1 = (W + 20.0, 220.0), (1340.0, -20.0)
        sb = 1.0
    else:
        a0, a1 = (W + 60.0, 1400.0), (-60.0, 1310.0)
        b0, b1 = (-60.0, 1350.0), (W + 60.0, 1280.0)
        p0 = p1 = None
        sb = 0.85
    flock = [
        {'do': 'hide', 'seconds': [25, 60]},
        {'do': 'teleport', 'to': [r1(a0[0]), r1(a0[1])]},
        {'do': 'walk', 'cycle': 'flock', 'to': [r1(a1[0]), r1(a1[1])], 'speed': 34.0},
        {'do': 'hide', 'seconds': [90, 180]},
        {'do': 'teleport', 'to': [r1(b0[0]), r1(b0[1])]},
        {'do': 'walk', 'cycle': 'flock', 'to': [r1(b1[0]), r1(b1[1])], 'speed': 30.0},
        {'do': 'hide', 'seconds': [70, 150]},
    ]
    plane = p0 and [
        {'do': 'teleport', 'to': [r1(p0[0]), r1(p0[1])]},
        {'do': 'walk', 'cycle': 'plane', 'to': [r1(p1[0]), r1(p1[1])], 'speed': 24.0 if g.form == 'desktop' else 20.0},
        {'do': 'hide', 'seconds': [8, 18]},
    ]
    out = [dict(id='birds', script=flock, scale=sb, layer='back', shadow=False, reflect=False)]
    if p0:
        out.append(dict(id='plane', script=plane, scale=1.0, layer='back', shadow=False, reflect=False))
    return out


def hexs(c):
    c = np.clip(np.asarray(c, np.float64), 0, 1)
    return '#%02x%02x%02x' % tuple(int(v * 255 + 0.5) for v in c)


def lights(g, sc, dabs, sw):
    """Lights the page draws over the plate: the switching windows, the lamps' faint flicker, the stars' twinkle,
    the Pearl Tower's slow colour pulse, the towers' crowns and their red aircraft beacons."""
    form, L = g.form, g.L
    W, H = g.W, g.H
    rng = np.random.default_rng(L['seed'] + 700)
    out = []
    for d in dabs:
        if d.get('uid') not in sw:
            continue
        c = np.cos(d['ang'])
        horiz = abs(c) > 0.7
        w, h = (d['len'], d['wd']) if horiz else (d['wd'], d['len'])
        # a little larger than the dab the plate left out, and bright, so that a window going on or off registers
        # (at most about 3 x 3 px: a lit window, not a lit floor)
        W_, H_ = min(3.2, max(2.4, w * 1.6)), min(3.2, max(2.2, h * 1.5))
        out.append(dict(kind='window', x=r1(d['x'] - (W_ - w) / 2), y=r1(d['y'] - (H_ - h) / 2), w=r1(W_), h=r1(H_),
                        color=hexs(np.clip(d['col'] * 0.95, 0, 1)), period=[90, 420], min=0,
                        max=round(max(0.6, min(1.0, d['a'] * 0.95)), 2)))
    nwin = len(out)
    for d in dabs:
        if d.get('role') in ('plamp', 'flamp') and not quiet(form, L, d['x'], d['y']) and 0 <= d['x'] < W:
            out.append(dict(kind='twinkle', x=round(d['x']), y=round(d['y']), r=r1(max(2.0, d['len'] * 1.4)),
                            color='#4a3c26', period=[1.2, 3.5], min=0.3, max=0.6))
    nlamp = len(out) - nwin
    for d in dabs:
        if d.get('kind') == 'star' and not quiet(form, L, d['x'], d['y']):
            # (behind the dragon and the drifting clouds: a star never twinkles on top of them)
            out.append(dict(kind='twinkle', x=round(d['x']), y=round(d['y']), r=r1(max(2.0, d['len'] * 1.3)),
                            color=hexs(np.array([0.55, 0.6, 0.75]) * min(1.0, d['a'] + 0.2)),
                            period=[2.0, 6.5], min=0, max=round(rng.uniform(0.5, 0.9), 2), depth=0.4))
    nstar = len(out) - nwin - nlamp
    an = sc['anchors']
    pa = an['pearl']
    pal = ['#8a4a6c', '#5c4a8a', '#8a7448']          # muted rose, violet, pale gold (as added light)
    tops = max(b[1] for b in pa['balls'])
    for (u, v, rr) in pa['balls']:
        x, y = pa['x0'] + u * pa['s'], pa['yb'] - v * pa['s']
        out.append(dict(kind='pulse', x=r1(x), y=r1(y), r=r1(rr * pa['s'] * 1.15), color=pal,
                        period=[10, 10], min=0.05, max=0.45 if rr > 10 else 0.6, phase=r3(1 - v / tops * 0.5)))
    for d in dabs:
        if d.get('role') in ('pearl_shaft', 'pearl_spire'):
            v = (pa['yb'] - d['y']) / pa['s']
            out.append(dict(kind='pulse', x=round(d['x']), y=round(d['y']), r=3, color=pal,
                            period=[10, 10], min=0.1, max=0.7, phase=r3(1 - v / tops * 0.5)))
    # the towers' crowns: a slow glow each; a red aircraft beacon at each top, blinking slowly
    jm, sw_, st = an['jinmao'], an['swfc'], an['shanghai']
    out.append(dict(kind='pulse', x=r1(jm['x0']), y=r1(jm['yb'] - jm['crown'][1] * jm['s']),
                    r=r1(22 * jm['s']), color='#6a5430', period=[7, 9], min=0.1, max=0.45))
    hv = sum(sw_['hole']) / 2
    out.append(dict(kind='pulse', x=r1(sw_['x0']), y=r1(sw_['yb'] - hv * sw_['s']), r=r1(16 * sw_['s']),
                    color='#3a5a8a', period=[8, 11], min=0.1, max=0.5))
    (u0, v0), (u1, v1) = st['crown']
    out.append(dict(kind='pulse', x=r1(st['x0'] + (u0 + u1) / 2 * st['s']), y=r1(st['yb'] - (v0 + v1) / 2 * st['s']),
                    r=r1(20 * st['s']), color='#2f6a66', period=[9, 12], min=0.1, max=0.5))
    for a, top, uu in ((st, st['top'], (u0 + u1) / 2 + 8), (sw_, sw_['top'], 0.0), (jm, jm['top'], 0.0),
                       (pa, pa['top'], 0.0)):
        out.append(dict(kind='blink', x=r1(a['x0'] + uu * a['s']), y=r1(a['yb'] - top * a['s'] - 1), r=r1(2.6),
                        color='#c23a30', period=[2.8, 3.4], min=0.0, max=0.9))
    # nothing moves among the words (on the phone the Pearl Tower's top is behind them)
    out = [o for o in out if not quiet(form, L, o['x'], o['y'])]
    return out, dict(windows=nwin, lamps=nlamp, stars=nstar, other=len(out) - nwin - nlamp - nstar)


def scene_form(form, sc, strides, cycles):
    g = Geo(form)
    L = g.L
    dabs = sc['dabs']
    sw = switching_windows(dabs, L)
    cat, cat_t, lamp = cat_actor(g, sc, strides)
    acts = people(g, strides, cycles, cat_t)
    bacts, bstill = boats(g, sc)
    sky = sky_actors(g)
    lts, counts = lights(g, sc, dabs, sw)
    pa = sc['anchors']['pearl']
    # a faint shimmer on the Pearl Tower's long reflection
    shim = [dict(rect=[int(pa['x0'] - 30 * pa['s'] * 1.6), int(pa['yb'] + 4), int(60 * pa['s'] * 1.6),
                       int(min(g.H - pa['yb'] - 4, 0.45 * (g.H - pa['yb'])))], bands=3, speed=6, strength=0.05, sway=1)]
    # the still picture: the boats where they rest, the cat on the bronze bull's back, the mother and child at the
    # rail, the man and his dog stopped on the promenade, the lady on her way
    still = [dict(s_, reflect=True) for s_ in bstill]
    jg = more.jump_geometry(g, sc, CAT_K)
    still.append(dict(sprite='catSit_0', x=r1(jg['back'][0]), y=r1(jg['back'][1]), scale=r3(jg['scale']), flip=False,
                      shadow=True))
    for name, t, off, spr in (('pair', 110.0, 2.8, 'pairLook_1'), ('dogwalk', -40.0, 10.5, 'dogwalkLook_0'),
                              ('lady', 20.0, 9.0, 'ladyAway_1')):
        tt = t * (0.8 if form == 'phone' else 1.0)
        p = g.prom(tt, off)
        still.append(dict(sprite=spr, x=r1(p[0]), y=r1(p[1]), scale=r3(g.pscale(p[2])), flip=False, shadow=True))
    # this pass's new life (more.py): the dragon, the porpoises, the pigeons, the lanterns, the second cat, the stall,
    # the clouds; their lights; the occluders, the chart, the ticker, the fireworks
    for a in bacts:
        a['depth'] = DEPTH['boats']
    for a in [cat] + acts:
        a['depth'] = DEPTH['people']
    for a in sky:
        a['depth'] = DEPTH['sky']
    dragon, loop = more.dragon_actor(form, sc)
    porps, pstill = more.porpoises(g, sc)
    pigs, gstill = more.pigeons(g)
    lans, lstill = more.lanterns(g, sc)
    c2, c2still = more.cat2(g, sc)
    stl, ststill, stlights = more.stall_life(g, sc)
    cls, clstill = more.clouds(g)
    lts = lts + more.red_lights(g, sc) + stlights
    lts = [o for o in lts if not quiet(form, L, o['x'], o['y'])]
    # the Pearl Tower's lights are drawn before the dragon (lights default to depth 2): where its loop passes in front
    # of the tower, it covers their glow
    for o in lts:
        if isinstance(o.get('color'), list):
            o['depth'] = 0.5
    still += pstill + gstill + lstill + [c2still] + ststill + clstill
    actors = [dragon] + cls + bacts + porps + [cat, c2] + pigs + stl + acts + lans + sky
    ex = more.extras(g, sc, f'{KEY}-{form}-occ.webp')
    doc = dict(size=[g.W, g.H], plate=f'{KEY}-{form}.webp', sketch=f'{KEY}-{form}-sketch.webp',
               stages=f'{KEY}-{form}-stages.webp', actors=actors, lights=lts, shimmer=shim,
               stillActors=still)
    doc.update(ex)
    return doc, dict(lights=counts, lamp=lamp, cat_t=cat_t, loop=loop)


def chart_glass(plate, quad):
    """The panel's glass colour inside quad (the dimmer third of its pixels: the resting chart's candles are brighter)."""
    from PIL import ImageDraw
    H, W, _ = plate.shape
    m = Image.new('L', (W, H), 0)
    ImageDraw.Draw(m).polygon([tuple(p) for p in quad], fill=255)
    m = ndi.binary_erosion(np.asarray(m) > 0, iterations=2)
    px = plate[m].astype(np.float32)
    lum = px @ np.array([0.3, 0.59, 0.11], np.float32)
    dim = px[lum <= np.percentile(lum, 35)]
    return '#%02x%02x%02x' % tuple(int(round(v)) for v in np.median(dim, axis=0))


def tidy(o):
    """Whole numbers without their '.0' (the JSON stays under its budget)."""
    if isinstance(o, dict):
        return {k: tidy(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [tidy(v) for v in o]
    if isinstance(o, float) and o.is_integer() and abs(o) < 1e9:
        return int(o)
    return o


def write_all(art, dev=None, studies=None):
    studies = dict(studies or {})
    for form in ('desktop', 'phone'):
        if form not in studies:
            studies[form] = scene.build(form, actors=False)
    _STUDIES.update(studies)
    strides = cycle_stride()
    forms, notes, masks = {}, {}, {}
    for form in ('desktop', 'phone'):
        sc = studies[form]
        if 'uid' not in sc['dabs'][0]:
            # a study made without actors carries the lights' ids only via reflect_dabs; build() always runs it
            raise SystemExit('study without light ids')
        forms[form], notes[form] = scene_form(form, sc, strides, None)
        masks[form] = more.occ_mask(form, sc, notes[form]['loop'])
    # the still dragon, one composed frame per form, from the frames the second sheet carries
    big = more.frames_big()
    stills, places = {}, {}
    for form in ('desktop', 'phone'):
        dr = next(a for a in forms[form]['actors'] if a['id'] == 'dragon')
        fr, place = more.dragon_still(form, studies[form], dr, big, masks[form])
        name = 'dragonStill' + ('' if form == 'desktop' else 'Phone')
        stills[name] = fr
        places[form] = (name, place)
    sheets, cycles, _ = make_sheet(dev, stills, big)
    for form in ('desktop', 'phone'):
        name, (x, y) = places[form]
        forms[form]['stillActors'].insert(0, dict(sprite=name, x=r1(x), y=r1(y), scale=1.0, flip=False))
    for k, v in strides.items():
        cycles[k]['stride'] = r3(v / len(cycles[k]['frames']))
    # the chart's glass as the plate shows it: the page covers the plate's resting chart with it before it draws its own
    for form in ('desktop', 'phone'):
        plate = os.path.join(art, f'{KEY}-{form}.webp')
        if os.path.exists(plate):
            for ch in forms[form].get('charts', []):
                ch['bg'] = chart_glass(np.asarray(Image.open(plate).convert('RGB')), ch['quad'])
    srcs = [f'{KEY}-sprites.webp', f'{KEY}-sprites2.webp']
    doc = dict(key=KEY, forms=forms, sprites=[dict(src=src, frames=table) for src, (_, _, table, _) in
                                               zip(srcs, sheets)], cycles=cycles)
    os.makedirs(art, exist_ok=True)
    for src, (data, how, table, size) in zip(srcs, sheets):
        with open(os.path.join(art, src), 'wb') as fh:
            fh.write(data)
        print(f'life: {src} {size[0]}x{size[1]}, {len(table)} frames, {len(data)} bytes ({how})', flush=True)
    for form in ('desktop', 'phone'):
        buf = io.BytesIO()
        Image.fromarray(masks[form], 'L').save(buf, 'WEBP', lossless=True, quality=100, method=6)
        with open(os.path.join(art, f'{KEY}-{form}-occ.webp'), 'wb') as fh:
            fh.write(buf.getvalue())
        print(f'  {KEY}-{form}-occ.webp {masks[form].shape[1]}x{masks[form].shape[0]}, {buf.tell()} bytes',
              flush=True)
    js = json.dumps(tidy(doc), separators=(',', ':'))
    with open(os.path.join(art, f'{KEY}.json'), 'w') as fh:
        fh.write(js)
    print(f'  {KEY}.json {len(js)} bytes', flush=True)
    for form in ('desktop', 'phone'):
        f = forms[form]
        print(f'  {form}: {len(f["actors"])} actors, lights {notes[form]["lights"]} (+{len(f["lights"])} in all), '
              f'{len(f["stillActors"])} still actors', flush=True)
    return doc


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--art', default=os.path.join(STATIC, 'art'))
    ap.add_argument('--dev', default=os.path.join(WORKSPACE, 'home', '_dev', 'static', 'shanghai', 'life'))
    a = ap.parse_args()
    write_all(a.art, a.dev)


if __name__ == '__main__':
    main()
