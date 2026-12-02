"""Headphones hero (Paper Piano): the desk's over-ear headphones hanging on their stand.

    Blender -b --factory-startup -P workspace/scenes/tools/set-c/render_headphones.py -- [--samples N] [--res WxH]

The desk's headphones on a stand (room_parts_a.build_desk_objects: a round base, a post, a saddle; a padded band and
two cups) rebuilt at hero detail, with no lights and no marks on them:
- Stand: a turned dark-anodised base, a brushed aluminium post, a curved saddle wrapped in rubber that matches the
  band's curve.
- Headphones: a brushed stainless spring band over a stitched leather cushion (a seam down each side, its ends
  tapering into the band); slider housings; polished aluminium yokes on pivots; oval satin cups with circular-brushed
  aluminium caps; thick protein-leather pads, pleated where the leather gathers at their inner edge, round a dark
  knit cloth. The near cup shows its cap, the far cup its pad.
- Light: render_hero's key, rim and card (common.lights); the thin amber rim edge falls on the headphones only.
"""
import math
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

import common as K  # noqa: E402
import parts as P  # noqa: E402
from common import RL, RM, D, MM  # noqa: E402

# camera as render_hero's (70 mm, f/11, AgX, exposure -0.3), low and to the front left; `turn` swings the band's
# axis from square-on towards the camera (deg), so the near cup shows its cap and the far one its pad
OPT = K.parse({'cam_az': -62.0, 'cam_el': 13.0, 'cam_dist': 0.82, 'lens': 70.0, 'fstop': 11.0, 'exposure': -0.3,
               'key': 1.0, 'rim': 1.0, 'scale': 1.7, 'tr': 0.05, 'tz': 0.165, 'tf': 0.0, 'turn': 38.0,
               'kf': -0.18, 'strip': 2.0, 'sx': 0.0, 'sy': 0.0})

Z_C = 198.5          # the band's centre of curvature (mm above the desk)
CUP_Z = 95.0         # the cups' centres
CUP_X = 84.0         # the cups' inner faces (pads start here and run inwards)
CUP_A, CUP_B = 41.0, 52.0     # the cups' half-width (front to back) and half-height


# ------------------------------------------------------------------------------------------------
# materials
# ------------------------------------------------------------------------------------------------

def brushed(name, color, rough=0.28, aniso=0.7, rot=0.0):
    """Brushed metal whose grain follows the UV map's U (rot 0.25: its V): circular on a lathe, lengthwise on a sweep."""
    m, nt, p, out = RL.new_mat(name)
    tc = RL.N(nt, 'ShaderNodeTexCoord', -1200, 0)
    broad = K.noise(nt, tc.outputs['Object'], 60.0, detail=3.0)
    RL.L(nt, RL.mix_rgb(nt, broad, tuple(c * 0.93 for c in color), color), p.inputs['Base Color'])
    tg = RL.N(nt, 'ShaderNodeTangent', -600, -400, p_direction_type='UV_MAP', p_uv_map='UVMap')
    RL.L(nt, tg.outputs['Tangent'], p.inputs['Tangent'])
    RL.set_p(nt, p, metal=1.0, rough=rough, aniso=aniso, aniso_rot=rot)
    return m


def leather(name, color, seam_u=None, pleats=0):
    """Protein leather: a fine grain, soft broad wrinkles, a satin sheen. seam_u: the section's perimeter (m) on a
    sweep, for a seam down each side (a groove and a row of stitches 1.8 mm off it); pleats: that many gathers
    round a lathe, at the inner end of its profile."""
    m, nt, p, out = RL.new_mat(name)
    tc = RL.N(nt, 'ShaderNodeTexCoord', -1600, 0)
    obj = tc.outputs['Object']
    grain = K.noise(nt, obj, 2600.0, detail=3.0, rough=0.6)
    wr = K.noise(nt, obj, 90.0, detail=4.0, rough=0.55, y=300)
    wrinkle = RL.math_node(nt, 'ABSOLUTE', RL.math_node(nt, 'SUBTRACT', wr, 0.5))
    h = K.madd(nt, grain, 0.35, K.mmul(nt, wrinkle, 1.2))
    col_fac = K.madd(nt, grain, 0.5, 0.25)
    sep = RL.N(nt, 'ShaderNodeSeparateXYZ', -1300, -500)
    RL.L(nt, tc.outputs['UV'], sep.inputs[0])
    U, V = sep.outputs['X'], sep.outputs['Y']
    if seam_u:
        s = RL.math_node(nt, 'DIVIDE', U, seam_u)
        d0 = RL.math_node(nt, 'MINIMUM', s, RL.math_node(nt, 'SUBTRACT', 1.0, s))
        d1 = RL.math_node(nt, 'ABSOLUTE', RL.math_node(nt, 'SUBTRACT', s, 0.5))
        dist = K.mmul(nt, RL.math_node(nt, 'MINIMUM', d0, d1), seam_u)          # m from the nearest seam
        groove = RL.math_node(nt, 'LESS_THAN', dist, 0.00045)
        row = RL.math_node(nt, 'LESS_THAN', RL.math_node(nt, 'ABSOLUTE', RL.math_node(nt, 'SUBTRACT', dist, 0.0018)),
                           0.00032)
        dash = RL.math_node(nt, 'LESS_THAN', RL.math_node(nt, 'FRACT', RL.math_node(nt, 'DIVIDE', V, 0.0032)), 0.58)
        stitch = K.mmul(nt, row, dash)
        h = K.madd(nt, groove, -1.2, K.madd(nt, stitch, 0.6, h))
        col_fac = K.madd(nt, groove, -0.25, K.madd(nt, stitch, 0.35, col_fac))
    if pleats:
        ph = RL.math_node(nt, 'SINE', K.mmul(nt, U, 2 * math.pi * pleats))
        wob = K.noise(nt, obj, 300.0, detail=2.0, y=600)
        inner = RL.N(nt, 'ShaderNodeMapRange', -900, -800, Value=V, From_Min=0.55, From_Max=0.95).outputs[0]
        h = K.madd(nt, K.mmul(nt, K.madd(nt, ph, 0.5, K.mmul(nt, wob, 0.6)), inner), 1.4, h)
    RL.L(nt, K.bump(nt, h, 0.55, 0.0006), p.inputs['Normal'])
    RL.L(nt, RL.mix_rgb(nt, col_fac, tuple(c * 0.8 for c in color), tuple(c * 1.25 for c in color)),
         p.inputs['Base Color'])
    RL.L(nt, K.madd(nt, grain, 0.10, 0.40), p.inputs['Roughness'])
    RL.set_p(nt, p, spec=0.5, sheen=0.35, sheen_rough=0.35, coat=0.25, coat_rough=0.3)
    return m


# ------------------------------------------------------------------------------------------------
# the stand (local: origin on the desk under the post; the band's plane is XZ)
# ------------------------------------------------------------------------------------------------

def taper(n, ends=0.10, lo=(0.80, 0.35)):
    """Per-point (across, out) scale along a sweep of n+1 points: 1 in the middle, easing to `lo` at both ends."""
    out = []
    for k in range(n + 1):
        t = k / n
        e = min(t, 1 - t) / ends
        e = 1.0 if e >= 1 else 0.5 - 0.5 * math.cos(math.pi * e)
        out.append((lo[0] + (1 - lo[0]) * e, lo[1] + (1 - lo[1]) * e))
    return out


def sweep(name, C, pts, section, mat, root, scales=None, side=Vector((0, 1, 0))):
    return RL.bm_obj(P.sweep_bm(pts, section, side, scales=scales), name, C, mat, smooth=True, parent=root)


def build_stand(M, C, root):
    P.lathe_obj('Stand_Base', C, [(0.0, 0.0), (59.0, 0.0), (62.0, 2.5), (62.0, 9.0), (59.5, 12.6), (54.0, 14.2),
                                  (14.0, 15.0), (10.0, 16.5), (0.0, 16.5)], M['base'], seg=192, parent=root)
    P.lathe_obj('Stand_Post', C, [(0.0, 15.0), (7.5, 15.0), (7.5, 262.0), (6.0, 264.0), (0.0, 264.0)], M['post'],
                seg=96, parent=root)
    P.lathe_obj('Stand_Post_Ferrule', C, [(0.0, 16.0), (10.0, 16.0), (10.0, 24.0), (8.0, 26.0), (0.0, 26.0)],
                M['base'], seg=96, parent=root)
    P.rbox('Stand_Joint', C, (13.0, 18.0, 10.0), (0.0, 0.0, 266.0), M['base'], 2.5, seg=3, parent=root)
    # the saddle: concentric with the band, its top where the cushion's inside rests
    n = 48
    sec = P.superellipse(30.0, 10.0, p=3.0)
    sweep('Stand_Saddle', C, P.arc_pts(76.5, Z_C, 60.0, 120.0, n), sec, M['rubber'], root, scales=taper(n, 0.18))


# ------------------------------------------------------------------------------------------------
# the headphones
# ------------------------------------------------------------------------------------------------

def build_band(M, C, root):
    n = 160
    band = P.rounded_rect(28.0, 3.0, 1.3, n=4)
    sweep('HP_Band', C, P.arc_pts(97.0, Z_C, -8.0, 188.0, n), band, M['steel'], root)
    sec = P.superellipse(38.0, 13.0, p=3.2, n=48)
    per = sum(math.hypot(sec[i][0] - sec[i - 1][0], sec[i][1] - sec[i - 1][1]) for i in range(len(sec))) * MM
    M['cushion'] = leather('HP_Cushion', (0.034, 0.031, 0.043), seam_u=per)
    n2 = 96
    sweep('HP_Cushion', C, P.arc_pts(88.0, Z_C, 22.0, 158.0, n2), sec, M['cushion'], root, scales=taper(n2, 0.12))


def build_cup(M, C, root, s):
    """One side: slider housing, yoke, pivots, cup shell, cap, pad and cloth; s = -1 (left) or +1 (right)."""
    side = 'L' if s < 0 else 'R'
    # slider housing under the band's end
    P.rbox(f'HP_Housing_{side}', C, (12.0, 18.0, 34.0), (s * 98.0, 0.0, 168.0), M['plastic'], 3.0, seg=3,
           parent=root)
    # yoke: two polished arms round the cup in the YZ plane, from the housing to the pivots
    n = 40
    for f in (-1, 1):
        pts = [Vector((s * 98.0 * MM, f * 47.0 * math.sin(D(90 * k / n)) * MM,
                       (CUP_Z + 58.0 * math.cos(D(90 * k / n))) * MM)) for k in range(n + 1)]
        sweep(f'HP_Yoke_{side}_{f}', C, pts, P.rounded_rect(8.5, 5.0, 1.9, n=4), M["alu"], root,
              side=Vector((1, 0, 0)) * f)
        pv = P.lathe_obj(f'HP_Pivot_{side}_{f}', C, [(0.0, 0.0), (5.6, 0.0), (6.0, 0.6), (6.0, 4.4), (5.2, 5.2),
                                                     (0.0, 5.4)], M['alu'], seg=64, parent=root)
        pv.location = (s * 98.0 * MM, f * 42.0 * MM, CUP_Z * MM)
        pv.rotation_euler = (D(-90) * f, 0, 0)
    # the cup: built about +X (outwards), then squeezed to an oval
    cup = RL.empty(f'HP_Cup_{side}', C, (s * CUP_X * MM, 0.0, CUP_Z * MM), (0, 0, 0 if s > 0 else math.pi),
                   parent=root)
    sy, sz = CUP_A / 45.0, CUP_B / 45.0
    shell = P.lathe_obj(f'HP_Shell_{side}', C, [(40.0, 0.0), (44.0, 0.6), (45.6, 3.6), (46.0, 11.0), (45.0, 19.5),
                                                (42.0, 25.0), (37.0, 27.8), (33.6, 28.3), (33.0, 27.6), (0.0, 27.6)],
                        M['shell'], seg=192, axis='X', parent=cup)
    shell.scale = (1.0, sy, sz)
    capm = P.lathe_obj(f'HP_Cap_{side}', C, [(0.0, 28.0), (31.6, 28.0), (32.6, 28.5), (32.8, 29.6), (32.0, 30.3),
                                             (0.0, 30.5)], M['cap'], seg=192, axis='X', parent=cup)
    capm.scale = (1.0, sy, sz)
    pad = P.lathe_obj(f'HP_Pad_{side}', C, [(45.2, 0.0), (46.4, -3.0), (46.8, -9.0), (45.8, -15.5), (43.2, -20.2),
                                            (38.0, -22.4), (30.0, -22.6), (25.0, -21.2), (22.4, -17.0),
                                            (21.8, -10.0), (22.4, -3.0), (23.4, 0.0)], M['pad'], seg=192,
                      axis='X', parent=cup, crease=80.0)
    pad.scale = (1.0, sy, sz)
    cloth = P.lathe_obj(f'HP_Cloth_{side}', C, [(0.0, -2.0), (23.6, -2.0), (23.6, 0.2), (0.0, 0.2)], M['cloth'],
                        seg=96, axis='X', parent=cup)
    cloth.scale = (1.0, sy, sz)
    # a small dark gasket between shell and pad
    gk = P.lathe_obj(f'HP_Gasket_{side}', C, [(39.0, -0.4), (45.0, -0.4), (45.0, 0.6), (39.0, 0.6)], M['plastic'],
                     seg=192, axis='X', parent=cup)
    gk.scale = (1.0, sy, sz)
    return cup


def main():
    K.start(OPT)
    M = {
        'base': P.metal('Stand_Base', (0.10, 0.10, 0.112), rough=0.34, blast=0.15),
        'post': brushed('Stand_Post', (0.40, 0.40, 0.43), rough=0.30, aniso=0.6, rot=0.25),
        'rubber': P.skills().rubber('Stand_Rubber'),
        'steel': brushed('HP_Steel', (0.46, 0.46, 0.49), rough=0.24, aniso=0.55, rot=0.25),
        'alu': P.metal('HP_Alu', (0.44, 0.44, 0.47), rough=0.20),
        'plastic': P.satin('HP_Plastic', (0.022, 0.022, 0.026), rough=0.42),
        'shell': P.satin('HP_Shell', (0.030, 0.030, 0.036), rough=0.40, coat=0.3, coat_rough=0.3),
        'cap': brushed('HP_Cap', (0.46, 0.46, 0.49), rough=0.26, aniso=0.8),
        'pad': leather('HP_Pad', (0.034, 0.031, 0.043), pleats=64),
        'cloth': RM.fabric('HP_Cloth', (0.012, 0.012, 0.016), rough=0.95, sheen=0.5, bump_scale=2200.0, bump=0.25),
    }
    CH = RL.coll('Headphones')
    CS = RL.coll('Stand')
    to_cam, fwd, right = K.RH.basis(OPT)
    b = D(OPT['turn'])
    xdir = right * math.cos(b) + fwd * math.sin(b)
    yaw = math.atan2(xdir.y, xdir.x)
    sroot = RL.empty('Stand', CS, (0, 0, 0), (0, 0, yaw))
    hroot = RL.empty('Headphones', CH, (0, 0, 0), (0, 0, yaw))
    build_stand(M, CS, sroot)
    build_band(M, CH, hroot)
    for s in (-1, 1):
        build_cup(M, CH, hroot, s)
    K.catcher(0.0, size=0.9)
    target = Vector((0.0, 0.0, OPT['tz'])) - right * OPT['tr'] - fwd * OPT['tf']
    focus = Vector((0, 0, 0.16))
    link = bpy.data.collections.new('Headphones_Lit')
    link.children.link(CH)
    link.children.link(CS)
    K.lights(OPT, target, focus, OPT['scale'], link, rim_link=CH, key_fwd=OPT['kf'])
    K.strips(OPT, focus, link, [(-55.0, 0.55, 0.12, 0.10, 0.70, OPT['strip']),
                                (115.0, 0.60, 0.20, 0.06, 0.70, OPT['strip'] * 0.6)])
    cam = K.camera(OPT, target)
    K.shift(cam, OPT['sx'], OPT['sy'])
    K.render(OPT, 'headphones')


if __name__ == '__main__':
    main()
