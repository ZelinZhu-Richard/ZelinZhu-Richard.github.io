"""Daily hero: a stoneware mug on a round leather desk mat engraved with a dial, a thin curl of steam rising.

    Blender -b --factory-startup -P workspace/scenes/tools/set-b/render_daily.py -- [--samples N] [--res WxH]

- Mat: a 300 mm disc of dark pebble-grain leather, 3.2 mm thick with a rounded, burnished edge and a saddle
  stitch 5 mm in. A dial is debossed into it, as the homepage desk mat's glowing dial is drawn (ROOM.md): an outer
  rule, 120 minute ticks, 12 longer hour ticks, two inner rules. No numerals.
- Mug: thrown stoneware, a slight belly, a rolled rim, a pulled handle. An off-white satin glaze with iron
  speckle, breaking thin and darker over the rim's edge; the foot ring left unglazed. Coffee 14 mm below the rim.
- Steam: one thin curl, a soft transparent ribbon that fades in above the coffee and out as it rises.
- Light: render_hero's key, rim and card (common.lights); the rim's thin amber edge falls on the mug only.
"""
import math
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

import common as K  # noqa: E402
from common import RL, D, MM  # noqa: E402

OPT = K.parse({'cam_az': -62.0, 'cam_el': 46.0, 'cam_dist': 0.66, 'lens': 70.0, 'fstop': 11.0, 'exposure': -0.3,
               'key': 1.0, 'rim': 1.0, 'scale': 1.5, 'tr': 0.065, 'tf': -0.035, 'tz': 0.05, 'mx': -0.035, 'my': 0.025,
               'steam': 1.0})

MAT_R = 150.0
MAT_T = 3.2


# ------------------------------------------------------------------------------------------------
# materials
# ------------------------------------------------------------------------------------------------

def polar(nt, obj):
    sep = RL.N(nt, 'ShaderNodeSeparateXYZ', -1300, -200)
    RL.L(nt, obj, sep.inputs[0])
    x, y = sep.outputs['X'], sep.outputs['Y']
    r = RL.math_node(nt, 'SQRT', K.madd(nt, x, x, K.mmul(nt, y, y)))
    th = RL.math_node(nt, 'ARCTAN2', y, x)
    turn = K.madd(nt, th, 1.0 / (2 * math.pi), 0.5)          # 0..1 round the dial
    return r, turn, sep.outputs['Z']


def band(nt, v, lo, hi, soft=0.00008):
    a = RL.N(nt, 'ShaderNodeMapRange', -500, 0, Value=v, From_Min=lo - soft, From_Max=lo + soft).outputs[0]
    b = RL.N(nt, 'ShaderNodeMapRange', -500, 0, Value=v, From_Min=hi + soft, From_Max=hi - soft).outputs[0]
    return K.mmul(nt, a, b)


def ticks(nt, turn, r, n, width, soft=0.00008):
    """1 within +-width/2 (metres of arc at radius r) of each of n divisions round the dial."""
    f = RL.math_node(nt, 'FRACT', K.madd(nt, turn, float(n), 0.5))
    d = K.mmul(nt, K.mmul(nt, RL.math_node(nt, 'ABSOLUTE', RL.math_node(nt, 'SUBTRACT', f, 0.5)), r),
               2 * math.pi / n)
    return RL.N(nt, 'ShaderNodeMapRange', -500, 0, Value=d, From_Min=width / 2 + soft,
                From_Max=width / 2 - soft).outputs[0]


def mat_leather(name):
    """Dark pebble-grain leather with the dial debossed into it (darker, smoother, slightly glossier in the cut),
    a burnished edge and a saddle stitch in a pale grey thread."""
    m, nt, p, out = RL.new_mat(name)
    tc = RL.N(nt, 'ShaderNodeTexCoord', -1500, 0)
    obj = tc.outputs['Object']
    r, turn, z = polar(nt, obj)
    R = MAT_R * MM
    # grain: voronoi pebbles, fine noise inside them
    vor = RL.N(nt, 'ShaderNodeTexVoronoi', -900, 400, Vector=obj, Scale=900.0, Randomness=0.9,
               p_feature='SMOOTH_F1')
    peb = RL.math_node(nt, 'POWER', RL.math_node(nt, 'MINIMUM', K.mmul(nt, vor.outputs['Distance'], 2.2), 1.0), 0.7)
    fine = K.noise(nt, obj, 5200.0, detail=2.0)
    broad = K.noise(nt, obj, 22.0, detail=3.0)
    # the dial (radii in metres)
    rule_o = band(nt, r, 0.1365, 0.1373)
    rule_i = band(nt, r, 0.1075, 0.1080)
    rule_c = band(nt, r, 0.0640, 0.0644)
    minute = K.mmul(nt, band(nt, r, 0.1255, 0.1345), ticks(nt, turn, r, 120, 0.00060))
    hour = K.mmul(nt, band(nt, r, 0.1135, 0.1345), ticks(nt, turn, r, 12, 0.00125))
    quarter = K.mmul(nt, band(nt, r, 0.0700, 0.1040), ticks(nt, turn, r, 4, 0.00045))
    cut = RL.math_node(nt, 'MAXIMUM', RL.math_node(nt, 'MAXIMUM', rule_o, rule_i),
                       RL.math_node(nt, 'MAXIMUM', RL.math_node(nt, 'MAXIMUM', rule_c, minute),
                                    RL.math_node(nt, 'MAXIMUM', hour, quarter)))
    # only on the top face
    top = RL.math_node(nt, 'GREATER_THAN', z, MAT_T * MM - 0.0002)
    cut = K.mmul(nt, cut, top)
    # stitch: 3 mm stitches on a radius 6 mm in from the edge, thread raised a little
    st_r = band(nt, r, R - 0.0066, R - 0.0056, soft=0.0002)
    st = K.mmul(nt, K.mmul(nt, st_r, ticks(nt, turn, r, 300, 0.0021, soft=0.0003)), top)
    # burnished edge: the last 1.2 mm and the sides
    edge = RL.N(nt, 'ShaderNodeMapRange', -500, 0, Value=r, From_Min=R - 0.0016, From_Max=R - 0.0004).outputs[0]
    base_a, base_b = (0.056, 0.050, 0.050), (0.074, 0.067, 0.065)
    col = RL.mix_rgb(nt, K.madd(nt, broad, 0.6, K.mmul(nt, peb, 0.4)), base_a, base_b)
    col = RL.mix_rgb(nt, K.mmul(nt, cut, 0.85), col, (0.020, 0.018, 0.020))
    col = RL.mix_rgb(nt, K.mmul(nt, edge, 0.8), col, (0.030, 0.027, 0.036))
    col = RL.mix_rgb(nt, st, col, (0.20, 0.19, 0.21))
    RL.L(nt, col, p.inputs['Base Color'])
    h = K.madd(nt, peb, 0.5, K.madd(nt, fine, 0.12, K.madd(nt, cut, -1.4, K.mmul(nt, st, 0.9))))
    RL.L(nt, K.bump(nt, h, 0.55, 0.0003), p.inputs['Normal'])
    rough = K.madd(nt, peb, 0.16, K.madd(nt, cut, -0.22, K.madd(nt, edge, -0.25, 0.56)))
    RL.L(nt, rough, p.inputs['Roughness'])
    RL.set_p(nt, p, spec=0.5, sheen=0.25, sheen_rough=0.4, coat=0.15, coat_rough=0.35)
    return m


def glaze(name):
    """Off-white satin stoneware glaze, iron speckle, pooling a touch darker low on the wall, breaking thin over
    the rim (the clay shows through as warm grey); the foot ring (below 4 mm) unglazed."""
    m, nt, p, out = RL.new_mat(name)
    tc = RL.N(nt, 'ShaderNodeTexCoord', -1500, 0)
    obj = tc.outputs['Object']
    sep = RL.N(nt, 'ShaderNodeSeparateXYZ', -1300, -200)
    RL.L(nt, obj, sep.inputs[0])
    z = sep.outputs['Z']
    sp = RL.N(nt, 'ShaderNodeTexVoronoi', -900, 400, Vector=obj, Scale=240.0, Randomness=1.0)
    speck = RL.N(nt, 'ShaderNodeMapRange', -500, 0, Value=sp.outputs['Distance'], From_Min=0.10,
                 From_Max=0.065).outputs[0]
    sz = K.noise(nt, obj, 160.0, detail=2.0)
    speck = K.mmul(nt, speck, RL.math_node(nt, 'GREATER_THAN', sz, 0.50))
    broad = K.noise(nt, obj, 30.0, detail=4.0)
    clay = (0.21, 0.18, 0.15)
    g_a, g_b = (0.47, 0.455, 0.43), (0.53, 0.515, 0.49)
    col = RL.mix_rgb(nt, broad, g_a, g_b)
    # rim break: the last 2.5 mm under the rim's top (z near the rim height)
    rimz = RL.N(nt, 'ShaderNodeAttribute', -1300, -500, p_attribute_type='OBJECT', p_attribute_name='rim_z')
    dz = RL.math_node(nt, 'SUBTRACT', rimz.outputs['Fac'], z)
    brk = RL.N(nt, 'ShaderNodeMapRange', -500, 0, Value=dz, From_Min=0.0028, From_Max=0.0002).outputs[0]
    brk = K.mmul(nt, brk, K.madd(nt, broad, 0.6, 0.4))
    col = RL.mix_rgb(nt, K.mmul(nt, brk, 0.75), col, (0.30, 0.27, 0.235))
    foot = RL.N(nt, 'ShaderNodeMapRange', -500, 0, Value=z, From_Min=0.0046, From_Max=0.0036).outputs[0]
    col = RL.mix_rgb(nt, foot, col, clay)
    # throwing rings: shallow ridges round the wall, 5-7 mm apart, wandering a little; the glaze pools a
    # touch darker in their grooves
    wob = K.noise(nt, obj, 9.0, detail=2.0)
    rings = RL.math_node(nt, 'SINE', K.mmul(nt, K.madd(nt, wob, 0.007, z), 2 * math.pi / 0.0066))
    groove = RL.math_node(nt, 'MAXIMUM', K.mmul(nt, rings, -1.0), 0.0)
    col = RL.mix_rgb(nt, K.mmul(nt, groove, 0.18), col, (0.30, 0.28, 0.26))
    col = RL.mix_rgb(nt, K.mmul(nt, speck, 0.9), col, (0.07, 0.05, 0.035))
    RL.L(nt, col, p.inputs['Base Color'])
    orange = K.noise(nt, obj, 420.0, detail=3.0)
    hgt = K.madd(nt, orange, 0.5, K.madd(nt, speck, -0.4, K.mmul(nt, rings, 0.55)))
    RL.L(nt, K.bump(nt, hgt, 0.35, 0.0003), p.inputs['Normal'])
    rough = K.madd(nt, foot, 0.5, K.madd(nt, orange, 0.08, 0.30))
    RL.L(nt, rough, p.inputs['Roughness'])
    RL.set_p(nt, p, spec=0.5, coat=0.35, coat_rough=0.22)
    return m


def coffee(name):
    m, nt, p, out = RL.new_mat(name)
    tc = RL.N(nt, 'ShaderNodeTexCoord', -1200, 0)
    sep = RL.N(nt, 'ShaderNodeSeparateXYZ', -1000, 0)
    RL.L(nt, tc.outputs['Object'], sep.inputs[0])
    r = RL.math_node(nt, 'SQRT', K.madd(nt, sep.outputs['X'], sep.outputs['X'], K.mmul(nt, sep.outputs['Y'],
                                                                                    sep.outputs['Y'])))
    ring = RL.N(nt, 'ShaderNodeMapRange', -500, 0, Value=r, From_Min=0.0335, From_Max=0.0372).outputs[0]
    col = RL.mix_rgb(nt, ring, (0.020, 0.0085, 0.004), (0.075, 0.040, 0.020))
    RL.L(nt, col, p.inputs['Base Color'])
    RL.set_p(nt, p, rough=0.04, spec=0.5, coat=0.0)
    return m


def steam(name, strength):
    """A soft ribbon: transparent at its silhouette (layer weight), fading in from the coffee and out at the top
    (UV v along the curve), broken up along its length by stretched noise."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        if n.bl_idname != 'ShaderNodeOutputMaterial':
            nt.nodes.remove(n)
    out = nt.nodes['Material Output']
    tc = RL.N(nt, 'ShaderNodeTexCoord', -1300, 0)
    sep = RL.N(nt, 'ShaderNodeSeparateXYZ', -1100, 0)
    RL.L(nt, tc.outputs['UV'], sep.inputs[0])
    v = sep.outputs['Y']
    fade = K.mmul(nt, RL.N(nt, 'ShaderNodeMapRange', -800, 0, Value=v, From_Min=0.0, From_Max=0.16).outputs[0],
                  RL.math_node(nt, 'POWER', RL.N(nt, 'ShaderNodeMapRange', -800, -200, Value=v, From_Min=1.0,
                                                 From_Max=0.35).outputs[0], 1.4))
    mp = RL.N(nt, 'ShaderNodeMapping', -1000, 300, Vector=tc.outputs['Object'], Scale=(70.0, 70.0, 16.0))
    br = K.noise(nt, mp.outputs[0], 1.0, detail=3.0, rough=0.55)
    brk = RL.N(nt, 'ShaderNodeMapRange', -600, 300, Value=br, From_Min=0.36, From_Max=0.62).outputs[0]
    lw = RL.N(nt, 'ShaderNodeLayerWeight', -1000, 500, Blend=0.5)
    face = RL.math_node(nt, 'POWER', RL.math_node(nt, 'SUBTRACT', 1.0, lw.outputs['Facing']), 2.2)
    fac = K.mmul(nt, K.mmul(nt, face, fade), K.mmul(nt, brk, 0.42 * strength))
    tr = RL.N(nt, 'ShaderNodeBsdfTransparent', -300, 100)
    em = RL.N(nt, 'ShaderNodeEmission', -300, -100, Color=(0.80, 0.78, 1.0, 1.0), Strength=0.55)
    mx = RL.N(nt, 'ShaderNodeMixShader', 0, 0)
    RL.L(nt, RL.math_node(nt, 'MINIMUM', fac, 1.0), mx.inputs[0])
    RL.L(nt, tr.outputs[0], mx.inputs[1])
    RL.L(nt, em.outputs[0], mx.inputs[2])
    RL.L(nt, mx.outputs[0], out.inputs['Surface'])
    return m


# ------------------------------------------------------------------------------------------------
# geometry
# ------------------------------------------------------------------------------------------------

def build_mat(M):
    C = RL.coll('Desk_Mat')
    R, T = MAT_R, MAT_T
    prof = [(0.0, 0.0), (R - 1.0, 0.0)]
    for k in range(1, 8):
        a = math.pi * k / 8
        prof.append((R - 1.0 + 1.0 * math.sin(a) + 0.0, T / 2 - T / 2 * math.cos(a)))
    prof += [(R - 1.0, T), (0.0, T)]
    bm = K.lathe_points([(r * MM, z * MM) for r, z in prof], 384, crease=50.0)
    ob = RL.bm_obj(bm, 'Desk_Mat', C, M['leather'], smooth=True)
    return C, ob


def build_mug(M, loc, yaw):
    C = RL.coll('Mug')
    root = RL.empty('Mug', C, loc, (0, 0, yaw))
    # outer wall: a narrow foot ring, a slight belly, a rolled rim (radius, height) mm
    Ro = 41.0                        # wall radius at the belly; the rim stands at 94 mm
    outer = [(0.0, 1.6), (31.0, 1.6), (32.2, 0.4), (33.2, 0.0), (35.0, 0.0), (36.0, 0.8), (37.2, 3.6), (38.6, 6.0),
             (40.0, 14.0), (Ro + 0.4, 34.0), (Ro + 0.2, 58.0), (Ro - 0.3, 80.0), (Ro - 0.4, 88.0), (Ro - 0.2, 91.5)]
    rim = []
    for k in range(1, 8):
        a = math.pi * k / 8
        rim.append((Ro - 0.2 - 1.9 + 1.9 * math.cos(a), 91.5 + 2.5 * math.sin(a)))
    inner = [(Ro - 4.0, 91.0), (Ro - 4.3, 80.0), (Ro - 4.2, 50.0), (Ro - 5.4, 14.0), (Ro - 10.0, 9.4), (0.0, 8.6)]
    prof = [(r * MM, z * MM) for r, z in outer + rim + inner]
    body = RL.bm_obj(K.lathe_points(prof, 192, crease=55.0), 'Mug_Body', C, M['glaze'], smooth=True, parent=root)
    body['rim_z'] = 94.0 * MM
    # coffee 14 mm below the rim, meeting the wall
    RL.bm_obj(RL.lathe_bm([(0.0, 80.0 * MM), ((Ro - 4.28) * MM, 80.3 * MM)], 128, close_bottom=False,
                          close_top=False), 'Mug_Coffee', C, M['coffee'], smooth=True, parent=root)
    # handle: a pulled strap (oval section, tapering), from just under the rim to low on the belly
    pts, radii = [], []
    n = 40
    for i in range(n + 1):
        t = i / n
        a = math.pi * (0.5 - t)              # top joint to bottom joint, bulging out
        x = (Ro - 1.5) + 22.0 * math.cos(a) ** 0.8 * (1.0 - 0.18 * t)
        z = 50.0 + 28.0 * math.sin(a) - 3.0 * t
        pts.append(Vector((x * MM, 0.0, z * MM)))
        radii.append((5.4 - 1.2 * math.sin(math.pi * t)) * MM)
    hb = RL.tube_bm(pts, 5.0 * MM, sides=20, cap=True, radii=radii)
    bmesh.ops.scale(hb, vec=(1.0, 1.55, 1.0), verts=hb.verts)       # a flat strap, wider than deep
    RL.bm_obj(hb, 'Mug_Handle', C, M['glaze'], smooth=True, parent=root)
    return C, root


def build_steam(M, loc):
    C = RL.coll('Steam')
    pts, radii = [], []
    n = 90
    for i in range(n + 1):
        t = i / n
        z = 83.0 + 150.0 * t
        x = 2.0 + 13.0 * math.sin(t * 6.0 + 0.3) * t ** 0.5 + 12.0 * t * t
        y = 9.0 * math.sin(t * 4.4 + 1.2) * t ** 0.6 - 4.0 * t
        pts.append(Vector(((loc[0] / MM + x) * MM, (loc[1] / MM + y) * MM, z * MM)))
        radii.append((1.6 + 6.5 * t ** 1.3) * MM)
    bm = RL.tube_bm(pts, 2.0 * MM, sides=24, cap=False, radii=radii)
    ob = RL.bm_obj(bm, 'Steam', C, M['steam'], smooth=True)
    ob.visible_shadow = False
    ob.visible_diffuse = False
    ob.visible_glossy = False
    return C


def main():
    K.start(OPT)
    M = {'leather': mat_leather('Mat_Leather'), 'glaze': glaze('Mug_Glaze'), 'coffee': coffee('Coffee'),
         'steam': steam('Steam', OPT['steam'])}
    to_cam, fwd, right = K.RH.basis(OPT)
    matc, mat = build_mat(M)
    mug_at = Vector((OPT['mx'], OPT['my'], MAT_T * MM))
    mugc, mug = build_mug(M, tuple(mug_at), math.atan2(right.y, right.x) + D(28))
    build_steam(M, (mug_at.x, mug_at.y))
    K.catcher(0.0)
    target = Vector((0.0, 0.0, OPT['tz'])) - right * OPT['tr'] - fwd * OPT['tf']
    focus = mug_at + Vector((0, 0, 0.05))
    K.lights(OPT, target, focus, OPT['scale'], mugc)
    K.camera(OPT, target)
    K.render(OPT, 'daily')


if __name__ == '__main__':
    main()
