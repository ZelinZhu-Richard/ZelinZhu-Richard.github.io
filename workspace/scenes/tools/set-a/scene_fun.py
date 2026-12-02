"""Fun: a Newton's cradle with one ball lifted, and a twisty-cube puzzle beside it (the room's desk toys, ROOM.md:
logic and judgement).

The room's two models (build_cradle() and build_twisty_cube() in room_parts_a.py) are sketches at desk scale; here
they are rebuilt at hero scale with the same proportions: a walnut base with a chamfered edge, two bent chrome
frames set in turned ferrules, five 19 mm chrome balls each hung from a small eyelet on two nylon lines in a V,
the first ball drawn up and out; a 57 mm 3x3x3 puzzle with rounded black cubies and inset tiles in plain colours of
the page's palette (ink white, lavender, violet, deep violet, indigo, slate; no marks), its top layer turned 18
degrees. Seen from the front left, a little above; the cradle's far end runs into the frame's right fade.
"""
import math
import random

import bmesh
from mathutils import Matrix, Vector

import common as C
import room_lib as RL
import shapes as SH

D = math.radians

DEFAULTS = {'cam_az': -62.0, 'cam_el': 24.0, 'cam_dist': 0.78, 'lens': 70.0, 'shift_x': -0.12, 'shift_y': -0.03,
            'key_r': -0.36, 'key_f': 0.05, 'key_u': 0.50, 'key_radius': 0.10, 'yaw': 4.0, 'lift': 34.0,
            'rim_r': 0.25, 'rim_f': 0.45, 'rim_u': 0.55, 'rim': 1.5, 'card': 2.4}

BALL_R = 0.0095
TOP = 0.172
BAR_Y = 0.046
FRAME_X = 0.088


def materials():
    M = {}
    M['chrome'] = C.principled('Fun_Chrome', (0.86, 0.86, 0.90), rough=0.045, metal=1.0)
    M['ball'] = C.principled('Fun_Ball', (0.88, 0.88, 0.92), rough=0.035, metal=1.0)
    M['walnut'] = C.RM.wood('Fun_Walnut', (0.022, 0.014, 0.011), (0.105, 0.064, 0.040), rough=0.40, scale=5.0,
                            coat=0.35)
    M['felt'] = C.principled('Fun_Felt', (0.012, 0.011, 0.016), rough=0.95, sheen=0.6)
    M['nylon'] = C.principled('Fun_Nylon', (0.30, 0.29, 0.36), rough=0.30, spec=0.5, trans=0.3, ior=1.5)
    M['cubie'] = C.principled('Fun_Cubie', (0.010, 0.010, 0.013), rough=0.38, spec=0.5)
    tiles = {'ink': (0.64, 0.62, 0.58), 'lavender': (0.36, 0.30, 0.86), 'violet': (0.16, 0.06, 0.85),
             'deep': (0.060, 0.025, 0.30), 'indigo': (0.018, 0.016, 0.110), 'slate': (0.13, 0.13, 0.17)}
    for k, col in tiles.items():
        m, nt, p, out = RL.new_mat('Fun_Tile_' + k)
        p.inputs['Base Color'].default_value = col + (1,)
        tc = RL.N(nt, 'ShaderNodeTexCoord', -1200, 0)
        nz = RL.N(nt, 'ShaderNodeTexNoise', -900, -300, Vector=tc.outputs['Object'], Scale=900.0, Detail=2.0)
        b = RL.N(nt, 'ShaderNodeBump', -300, -300, Strength=0.015, Distance=0.0002)
        RL.L(nt, nz.outputs['Factor'], b.inputs['Height'])
        RL.L(nt, b.outputs[0], p.inputs['Normal'])
        RL.set_p(nt, p, rough=0.22, coat=0.5, coat_rough=0.08, spec=0.5)
        M['tile_' + k] = m
    M['tile_keys'] = list(tiles)
    return M


class Bag:
    def __init__(self):
        self.d = {}

    def add(self, k, bm):
        self.d.setdefault(k, []).append(bm)

    def emit(self, M, Cn, parent, prefix, smooth_keys=(), colls=None):
        for k, lst in self.d.items():
            SH.obj(lst, f'{prefix}_{k}', (colls or {}).get(k, Cn), M[k], parent=parent,
                   crease=35.0 if k not in smooth_keys else 89.0)


def cradle(bag, lift):
    # base: a walnut slab with chamfered top edges on a felt pad
    base = SH.rbox_bm((0.210, 0.118, 0.020), (0, 0, 0.012), bev=0.0035, seg=3)
    bag.add('walnut', base)
    bag.add('felt', SH.rbox_bm((0.200, 0.108, 0.002), (0, 0, 0.001)))
    for s in (-1, 1):
        y = s * BAR_Y
        pts = [(-FRAME_X, y, 0.022), (-FRAME_X, y, TOP), (FRAME_X, y, TOP), (FRAME_X, y, 0.022)]
        path = SH.resample(SH.rounded_path(pts, 0.014, 14), 0.002)
        bag.add('chrome', RL.tube_bm(path, 0.0029, sides=24, cap=True))
        for x in (-FRAME_X, FRAME_X):
            ferrule = C.RH.lathe_points([(0.0, 0.022), (0.0065, 0.022), (0.0068, 0.025), (0.0052, 0.030),
                                         (0.0040, 0.034), (0.0, 0.034)], 48)
            SH.xform(ferrule, (x, y, 0.0))
            bag.add('chrome', ferrule)
    # five balls on V lines; the first drawn up and out about the line between its two anchors
    pitch = 2 * BALL_R + 0.0002
    for i in range(5):
        x = (i - 2) * pitch
        a = D(lift) if i == 0 else 0.0
        hang = 0.110
        piv = Vector((x, 0.0, TOP))
        R = Matrix.Rotation(a, 3, 'Y')
        centre = piv + R @ Vector((0, 0, -hang))
        bm = RL.sphere_bm(BALL_R, 96, 48)
        SH.xform(bm, centre)
        bag.add('ball', bm)
        # the eyelet on top of the ball, and the two lines to the bars
        eye_at = piv + R @ Vector((0, 0, -hang + BALL_R + 0.0012))
        ring = RL.lathe_bm([(0.0011 + 0.00045 * math.cos(t * math.pi / 6), 0.00045 * math.sin(t * math.pi / 6))
                            for t in range(13)], seg=24, close_bottom=False, close_top=False)
        bmesh.ops.rotate(ring, cent=(0, 0, 0), matrix=Matrix.Rotation(D(90), 3, 'X'), verts=ring.verts)
        bmesh.ops.rotate(ring, cent=(0, 0, 0), matrix=R, verts=ring.verts)
        SH.xform(ring, eye_at)
        bag.add('chrome', ring)
        bag.add('chrome', SH.xform(RL.cyl_bm(0.0012, 0.0016, 16), piv + R @ Vector((0, 0, -hang + BALL_R + 0.0004))))
        for s in (-1, 1):
            top = Vector((x, s * (BAR_Y - 0.0026), TOP - 0.0006))
            bag.add('nylon', RL.tube_bm([eye_at + Vector((0, s * 0.0008, 0.0010)), top], 0.00028, sides=6,
                                        cap=False))
            # the line's knot round the bar
            bag.add('nylon', SH.xform(RL.lathe_bm([(0.0030, -0.0008), (0.0034, 0.0), (0.0030, 0.0008)], seg=24,
                                                  close_bottom=False, close_top=False), (x, s * BAR_Y, TOP),
                                      Matrix.Rotation(D(90), 3, 'Y')))


def twisty(bag, M, rng, twist):
    s = 0.019
    keys = M['tile_keys']
    for i in (-1, 0, 1):
        for j in (-1, 0, 1):
            for k in (-1, 0, 1):
                rot = Matrix.Rotation(D(twist) if k == 1 else 0.0, 3, 'Z')
                c = Vector((i * s, j * s, k * s + 1.5 * s))
                cub = SH.rbox_bm((s * 0.985, s * 0.985, s * 0.985), bev=0.0019, seg=3)
                SH.xform(cub, c - Vector((0, 0, 1.5 * s)))
                bmesh.ops.rotate(cub, cent=(0, 0, 0), matrix=rot, verts=cub.verts)
                SH.xform(cub, (0, 0, 1.5 * s))
                bag.add('cubie', cub)
                for axis, sign in ((0, i), (1, j), (2, k)):
                    if sign == 0 or (axis == 2 and sign < 0):
                        continue
                    sz = [s * 0.82, s * 0.82, s * 0.82]
                    sz[axis] = 0.0010
                    off = Vector((0, 0, 0))
                    off[axis] = sign * s * 0.4935
                    t = SH.rbox_bm(tuple(sz), bev=0.0022, seg=4)
                    SH.xform(t, c + off - Vector((0, 0, 1.5 * s)))
                    bmesh.ops.rotate(t, cent=(0, 0, 0), matrix=rot, verts=t.verts)
                    SH.xform(t, (0, 0, 1.5 * s))
                    bag.add('tile_' + rng.choice(keys), t)


def build(opt):
    M = materials()
    Cc = RL.coll('Cradle')
    Cq = RL.coll('Cube')
    Cr = RL.coll('Cradle_Frame')
    yaw = D(opt['yaw'])
    root = RL.empty('Cradle', Cc, (0, 0, 0), (0, 0, yaw))
    bag = Bag()
    cradle(bag, float(opt.get('lift', DEFAULTS['lift'])))
    bag.emit(M, Cc, root, 'Cradle', smooth_keys=('ball',), colls={'chrome': Cr})
    cube_at = Matrix.Rotation(yaw, 3, 'Z') @ Vector((-0.115, -0.105, 0.0))
    croot = RL.empty('Cube', Cq, tuple(cube_at), (0, 0, yaw + D(-28)))
    cbag = Bag()
    twisty(cbag, M, random.Random(11), 18.0)
    cbag.emit(M, Cq, croot, 'Cube')
    C.RH.shadow_catcher(0.0)
    aim = Matrix.Rotation(yaw, 3, 'Z') @ Vector((-0.040, 0.0, 0.070))
    # the card is seen in everything that shines (balls, frame, tiles); the amber rim on the frame only
    allc = RL.coll('Shine')
    for ob in list(Cc.all_objects) + list(Cq.all_objects) + list(Cr.all_objects):
        if ob.type == 'MESH':
            allc.objects.link(ob)
    C.lights(opt, aim, 1.4, 'Cradle_Frame', card_coll='Shine', key_at=(-0.36, 0.05, 0.50), key_radius=0.10)
    C.camera(opt, aim)
