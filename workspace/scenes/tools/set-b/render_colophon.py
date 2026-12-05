"""Colophon hero: a desk globe in an engraved brass meridian, on a turned brass stand.

    Blender -b --factory-startup -P workspace/scenes/tools/set-b/render_colophon.py -- [--samples N] [--res WxH]

The shelf globe of the room (room_parts_b.build_small_globe: a ball in a brass meridian on a turned stand) rebuilt
at hero size and detail:
- Globe: a 200 mm ball, its axis tilted 23.4 degrees. The map is invented, not the Earth: coastlines grown from
  seeded noise, no country, place or sea names, no lettering at all. Printed in two inks on paper gores: an indigo
  sea with a paler shelf along every coast, warm parchment land, a fine graticule every 15 degrees (equator and
  meridian of origin heavier), the twelve gore seams faintly visible under an old satin varnish.
- Meridian: a full brass ring, its front face engraved with degree graduations (the room's engraved brass), pinned
  to the globe at both poles with turned brass caps.
- Stand: a stepped, turned brass foot, a baluster stem and a cradle that holds the meridian's foot.
- Light: render_hero's key, rim and card (common.lights); the thin amber rim falls on the brass only.
"""
import math
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

import common as K  # noqa: E402
from common import RL, RM, D, MM  # noqa: E402

OPT = K.parse({'cam_az': -62.0, 'cam_el': 20.0, 'cam_dist': 0.82, 'lens': 70.0, 'fstop': 11.0, 'exposure': -0.3,
               'key': 1.0, 'rim': 1.0, 'scale': 1.8, 'tr': 0.08, 'tz': 0.215, 'tf': 0.0, 'spin': 35.0,
               'seed': 4.0, 'land': 0.50, 'kf': -0.20, 'strip': 3.0, 'nscale': 1.1})

GR = 100.0          # globe radius, mm
RING_IN = 103.5     # meridian inner radius
RING_W = 8.0        # radial width
RING_T = 4.2        # thickness
TILT = 23.4


# ------------------------------------------------------------------------------------------------
# the map
# ------------------------------------------------------------------------------------------------

def globe_map(name):
    """An invented world, printed: noise continents on object coordinates (the globe's own frame, so the map turns
    with it), a shelf tint off every coast, a 15-degree graticule and the gore seams, all computed in the shader."""
    m, nt, p, out = RL.new_mat(name)
    tc = RL.N(nt, 'ShaderNodeTexCoord', -1800, 0)
    obj = tc.outputs['Object']
    nrm = RL.vmath(nt, 'NORMALIZE', obj).outputs['Vector']
    # continents: warped fbm on the unit sphere
    warp = RL.N(nt, 'ShaderNodeTexNoise', -1500, 300, Vector=nrm, Scale=1.3, Detail=3.0, Roughness=0.5,
                p_noise_dimensions='4D', W=OPT['seed'] + 7.0)
    centred = RL.vmath(nt, 'SUBTRACT', warp.outputs['Color'], (0.5, 0.5, 0.5)).outputs['Vector']
    scaled = RL.N(nt, 'ShaderNodeVectorMath', -1350, 300, p_operation='SCALE')
    RL.L(nt, centred, scaled.inputs[0])
    scaled.inputs['Scale'].default_value = 0.55
    wv = RL.vmath(nt, 'ADD', nrm, scaled.outputs['Vector']).outputs['Vector']
    hgt = RL.N(nt, 'ShaderNodeTexNoise', -1200, 300, Vector=wv, Scale=OPT['nscale'], Detail=9.0, Roughness=0.58,
               Lacunarity=2.1, p_noise_dimensions='4D', W=OPT['seed']).outputs['Factor']
    th = OPT['land']
    land = RL.N(nt, 'ShaderNodeMapRange', -900, 300, Value=hgt, From_Min=th - 0.0015, From_Max=th + 0.0015).outputs[0]
    shelf = RL.N(nt, 'ShaderNodeMapRange', -900, 150, Value=hgt, From_Min=th - 0.035, From_Max=th).outputs[0]
    coast = K.mmul(nt, RL.N(nt, 'ShaderNodeMapRange', -900, 0, Value=hgt, From_Min=th - 0.006,
                            From_Max=th - 0.0015).outputs[0],
                   RL.math_node(nt, 'SUBTRACT', 1.0, land))
    inland = RL.N(nt, 'ShaderNodeMapRange', -900, -150, Value=hgt, From_Min=th, From_Max=th + 0.12).outputs[0]
    # latitude / longitude
    sep = RL.N(nt, 'ShaderNodeSeparateXYZ', -1500, -300)
    RL.L(nt, nrm, sep.inputs[0])
    lat = RL.math_node(nt, 'ARCSINE', sep.outputs['Z'])
    lon = RL.math_node(nt, 'ARCTAN2', sep.outputs['Y'], sep.outputs['X'])
    coslat = RL.math_node(nt, 'COSINE', lat)
    step = math.radians(15.0)
    R = GR * MM

    def grid_dist(angle, scale_len):
        f = RL.math_node(nt, 'FRACT', K.madd(nt, angle, 1.0 / step, 0.5))
        return K.mmul(nt, K.mmul(nt, RL.math_node(nt, 'ABSOLUTE', RL.math_node(nt, 'SUBTRACT', f, 0.5)), step * R),
                      scale_len)

    d_par = grid_dist(lat, 1.0)
    d_mer = grid_dist(lon, coslat)
    # fade meridians out near the poles so they never pile into a dark knot
    polar = RL.N(nt, 'ShaderNodeMapRange', -600, -500, Value=coslat, From_Min=0.08, From_Max=0.2).outputs[0]

    def line(d, w, soft=0.00006):
        return RL.N(nt, 'ShaderNodeMapRange', -400, -300, Value=d, From_Min=w / 2 + soft,
                    From_Max=w / 2 - soft).outputs[0]
    grat = RL.math_node(nt, 'MAXIMUM', line(d_par, 0.00030), K.mmul(nt, line(d_mer, 0.00030), polar))
    # heavier equator and meridian of origin
    d_eq = K.mmul(nt, RL.math_node(nt, 'ABSOLUTE', lat), R)
    d_m0 = K.mmul(nt, K.mmul(nt, RL.math_node(nt, 'ABSOLUTE', lon), R), coslat)
    heavy = RL.math_node(nt, 'MAXIMUM', line(d_eq, 0.00065), K.mmul(nt, line(d_m0, 0.00060), polar))
    # gore seams every 30 degrees of longitude, between 75S and 75N: a faint light hairline (paper edge)
    seam_step = math.radians(30.0)
    fs = RL.math_node(nt, 'FRACT', K.madd(nt, lon, 1.0 / seam_step, 0.0))
    ds = K.mmul(nt, K.mmul(nt, RL.math_node(nt, 'ABSOLUTE', RL.math_node(nt, 'SUBTRACT', fs, 0.5)), seam_step * R),
                coslat)
    seam = K.mmul(nt, RL.N(nt, 'ShaderNodeMapRange', -400, -600, Value=RL.math_node(
        nt, 'ABSOLUTE', RL.math_node(nt, 'SUBTRACT', ds, seam_step * R * 0.5)), From_Min=0.0003,
        From_Max=0.0001).outputs[0], polar)
    # colours (the paper's own warmth; the violet key tints them on the night page)
    sea_deep, sea_shelf = (0.060, 0.068, 0.120), (0.120, 0.130, 0.175)
    land_lo, land_hi = (0.40, 0.355, 0.285), (0.47, 0.425, 0.345)
    paper_tone = K.noise(nt, obj, 40.0, detail=4.0)
    col = RL.mix_rgb(nt, shelf, sea_deep, sea_shelf)
    col = RL.mix_rgb(nt, K.mmul(nt, coast, 0.8), col, (0.06, 0.06, 0.10))
    lcol = RL.mix_rgb(nt, inland, land_lo, land_hi)
    col = RL.mix_rgb(nt, land, col, lcol)
    ink = (0.20, 0.19, 0.19)            # one mid-tone ink: pale on the sea, dark on the land
    col = RL.mix_rgb(nt, K.mmul(nt, grat, 0.75), col, ink)
    col = RL.mix_rgb(nt, K.mmul(nt, heavy, 0.9), col, ink)
    col = RL.mix_rgb(nt, K.mmul(nt, seam, 0.35), col, (0.55, 0.52, 0.46))
    # the coastline drawn in a fine dark line, and the print's own mottle (ink taken up unevenly by the paper)
    dco = RL.math_node(nt, 'ABSOLUTE', RL.math_node(nt, 'SUBTRACT', hgt, th))
    coastline = RL.N(nt, 'ShaderNodeMapRange', -400, -900, Value=dco, From_Min=0.0026, From_Max=0.0010).outputs[0]
    col = RL.mix_rgb(nt, K.mmul(nt, coastline, 0.75), col, (0.05, 0.05, 0.08))
    mott = K.noise(nt, obj, 260.0, detail=4.0, rough=0.6)
    col = RL.mix_rgb(nt, 1.0, col, RL.mix_rgb(nt, mott, (0.86, 0.86, 0.86), (1.08, 1.08, 1.08)), 'MULTIPLY')
    # varnish: a faint warm age, darker near the poles where hands turned it
    col = RL.mix_rgb(nt, K.madd(nt, paper_tone, 0.25, 0.0), col, tuple(0.82 * c for c in (0.46, 0.42, 0.34)),
                     'MULTIPLY')
    RL.L(nt, col, p.inputs['Base Color'])
    crack = RL.N(nt, 'ShaderNodeTexVoronoi', -900, -800, Vector=obj, Scale=160.0, Randomness=1.0,
                 p_feature='DISTANCE_TO_EDGE').outputs['Distance']
    cr = RL.N(nt, 'ShaderNodeMapRange', -600, -800, Value=crack, From_Min=0.0, From_Max=0.03).outputs[0]
    h = K.madd(nt, cr, 0.35, K.madd(nt, land, 0.25, K.mmul(nt, paper_tone, 0.3)))
    RL.L(nt, K.bump(nt, h, 0.12, 0.0002), p.inputs['Normal'])
    RL.set_p(nt, p, rough=0.48, spec=0.4, coat=0.6, coat_rough=K.madd(nt, paper_tone, 0.10, 0.24),
             coat_tint=(0.96, 0.93, 0.86))
    return m


# ------------------------------------------------------------------------------------------------
# brass
# ------------------------------------------------------------------------------------------------

def materials():
    M = {}
    M['map'] = globe_map('Globe_Map_Invented')
    M['ring'] = RM.brass('Meridian_Engraved', patina=0.14, engraved=True, rough=0.25, base=(0.62, 0.47, 0.15),
                         ao_amt=0.2, ticks=(360.0, 36.0))
    M['ring_plain'] = RM.brass('Meridian_Plain', patina=0.14, rough=0.27, base=(0.62, 0.47, 0.15), ao_amt=0.2)
    M['brass'] = RM.brass('Stand_Brass', patina=0.18, rough=0.24, base=(0.62, 0.47, 0.15), ao_amt=0.25,
                          rough_var=0.05)
    M['brass_pol'] = RM.brass('Stand_Brass_Polished', patina=0.08, rough=0.18, base=(0.64, 0.49, 0.16), ao_amt=0.15,
                              rough_var=0.04)
    return M


def build_globe(M):
    C = RL.coll('Globe')
    CB = RL.coll('Globe_Brass')
    root = RL.empty('Globe_Stand', CB)
    # stand: a stepped foot, a baluster, a cradle cup
    foot = [(0.0, 0.0), (68.0, 0.0), (70.0, 1.2), (70.0, 6.0), (68.5, 7.4), (63.0, 8.2), (61.5, 10.0), (61.5, 12.0),
            (58.0, 13.5), (46.0, 16.0), (40.0, 18.5), (38.5, 21.0), (38.5, 23.0), (30.0, 24.5), (16.0, 27.0),
            (12.0, 30.0)]
    stem = [(12.0, 30.0), (10.0, 36.0), (13.0, 44.0), (15.5, 52.0), (13.0, 60.0), (9.0, 68.0), (8.0, 80.0),
            (9.5, 88.0), (12.5, 92.0), (12.5, 95.0), (9.0, 97.0), (8.0, 104.0)]
    cup = [(8.0, 104.0), (11.0, 106.0), (16.0, 108.0), (17.0, 110.0), (17.0, 114.0), (15.0, 115.0), (0.0, 115.5)]
    prof = [(r * MM, z * MM) for r, z in foot + stem[1:] + cup[1:]]
    RL.bm_obj(K.lathe_points(prof, 192, crease=40.0), 'Stand_Body', CB, M['brass'], smooth=True, parent=root)
    # a polished collar ring on the foot
    RL.torus('Stand_Collar', CB, 38.6 * MM, 1.1 * MM, (0, 0, 22.0 * MM), M['brass_pol'], seg=160, sides=12,
             parent=root)
    ring_c = 115.0 + RING_IN + RING_W - 3.0        # ring centre height: the meridian's foot sits in the cup
    # meridian ring: in the X-Z plane (axis along Y), built with the room's ring_band profile
    r0, r1 = RING_IN, RING_IN + RING_W
    h = RING_T / 2
    ch = 0.6
    prof = [(r0 + ch, -h), (r1 - ch, -h), (r1, -h + ch), (r1, h - ch), (r1 - ch, h), (r0 + ch, h), (r0, h - ch),
            (r0, -h + ch), (r0 + ch, -h)]
    bm = K.lathe_points([(a * MM, b * MM) for a, b in prof], 360, crease=30.0)
    for f in bm.faces:
        f.material_index = 0 if abs(f.normal.z) > 0.95 else 1
    RL.bm_obj(bm, 'Meridian', CB, smooth=True, mats=[M['ring'], M['ring_plain']], parent=root,
              loc=(0, 0, ring_c * MM), rot=(D(90), 0, 0))
    # the meridian turned so its plane faces the camera three-quarter on (set by the caller through root's yaw)
    # globe: axis tilted 23.4 degrees in the meridian's plane, pinned at both poles
    gaxis = RL.empty('Globe_Axis', C, (0, 0, ring_c * MM), (0, D(TILT), 0), parent=root)
    ball = RL.sphere('Globe_Ball', C, GR * MM, (0, 0, 0), M['map'], seg=256, rings=128, parent=gaxis)
    ball.rotation_euler = (0, 0, D(OPT['spin']))
    for sgn in (-1, 1):
        # pole pins: a short rod through the ring, a turned cap outside, a small boss on the ball
        cap = [(0.0, 0.0), (4.2, 0.0), (5.0, 0.8), (5.0, 2.6), (3.6, 4.2), (2.4, 6.0), (2.8, 7.0), (0.0, 7.6)]
        RL.bm_obj(K.lathe_points([(a * MM, b * MM) for a, b in cap], 64, crease=40.0), f'Pole_Cap_{sgn}', CB,
                  M['brass_pol'], smooth=True, parent=gaxis,
                  loc=(0, 0, sgn * (RING_IN + RING_W) * MM), rot=(0 if sgn > 0 else math.pi, 0, 0))
        RL.cyl(f'Pole_Pin_{sgn}', CB, 1.6 * MM, (RING_IN + RING_W - GR + 2.0) * MM,
               (0, 0, sgn * (GR + (RING_IN + RING_W - GR) / 2) * MM), M['brass_pol'], seg=24, parent=gaxis)
        RL.lathe(f'Pole_Boss_{sgn}', CB, [(a * MM, b * MM) for a, b in ((0.0, 0.0), (5.5, 0.0), (4.8, 1.2), (2.2, 2.4), (0.0, 2.6))],
                 (0, 0, sgn * (GR - 0.4) * MM), M['brass'], seg=48, parent=gaxis,
                 rot=(0 if sgn > 0 else math.pi, 0, 0))
    return C, CB, root, ring_c * MM


def main():
    K.start(OPT)
    M = materials()
    to_cam, fwd, right = K.RH.basis(OPT)
    globe, brass, root, zc = build_globe(M)
    # the meridian's plane turned 32 degrees off the camera's line, so the ring reads as a ring, the engraving on
    # its front face catches the key and the globe shows its tilt
    root.rotation_euler = (0, 0, math.atan2(right.y, right.x) + D(32))
    K.catcher(0.0)
    target = Vector((0.0, 0.0, OPT['tz'])) - right * OPT['tr'] - fwd * OPT['tf']
    focus = Vector((0, 0, zc))
    link = bpy.data.collections.new('Colophon_Lit')
    link.children.link(globe)
    link.children.link(brass)
    K.lights(OPT, target, focus, OPT['scale'], link, rim_link=brass, key_fwd=OPT['kf'])
    # the brass mirrors the dim world: two tall cards give it something to reflect (cf. render_hero's card)
    K.strips(OPT, focus, brass, [(-60.0, 0.75, 0.25, 0.12, 0.8, OPT['strip']),
                                 (120.0, 0.80, 0.30, 0.08, 0.8, OPT['strip'] * 0.5)])
    K.camera(OPT, target)
    K.render(OPT, 'colophon')


if __name__ == '__main__':
    main()
