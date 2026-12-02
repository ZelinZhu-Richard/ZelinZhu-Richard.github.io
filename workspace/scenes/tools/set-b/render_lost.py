"""Lost (404) hero: one small glass cube on the desk, a faint violet glow inside it, nothing else.

    Blender -b --factory-startup -P workspace/scenes/tools/set-b/render_lost.py -- [--samples N] [--res WxH]

The desk's small glowing glass cube (room_parts_a.build_glass_cube) without its base or its lattice: a 46 mm block
of optical glass with softly rounded edges, holding a dim violet haze that is densest at its heart (an emissive
volume inside the glass), and the faint violet pool it throws on the desk round its own contact shadow. Composed
small, a little right of centre and low, with the rest of the frame left empty.
- Light: render_hero's key and card (common.lights) and its rim strip in lavender: no amber in this picture.
  Two tall cards seen only in the glass draw its edges.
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

OPT = K.parse({'cam_az': -60.0, 'cam_el': 30.0, 'cam_dist': 0.66, 'lens': 70.0, 'fstop': 11.0, 'exposure': -0.3,
               'key': 1.0, 'rim': 1.0, 'scale': 1.4, 'tr': 0.035, 'tz': 0.045, 'tf': -0.03, 'glow': 2.2,
               'pool': 2.5, 'strip': 2.4, 'size': 46.0})

VIOLET = (0.30, 0.16, 1.0)


def glass_with_glow(name, half, strength):
    """Optical glass (a hair of violet in its body) around an emissive violet haze: brightest at the centre, gone
    a few millimetres inside the faces, drifting a little (noise), so the cube reads as holding light, not as a lamp."""
    m, nt, p, out = RL.new_mat(name)
    RL.set_p(nt, p, rough=0.0, trans=1.0, ior=1.5, spec=0.5)
    p.inputs['Base Color'].default_value = (0.95, 0.94, 1.0, 1.0)
    tc = RL.N(nt, 'ShaderNodeTexCoord', -1200, -400)
    obj = tc.outputs['Object']
    d = RL.vmath(nt, 'LENGTH', obj).outputs['Value']
    core = RL.math_node(nt, 'POWER', RL.N(nt, 'ShaderNodeMapRange', -800, -400, Value=d, From_Min=half * 0.95,
                                          From_Max=0.0).outputs[0], 1.8)
    drift = K.noise(nt, obj, 60.0, detail=3.0, y=-600)
    dens = K.mmul(nt, core, K.madd(nt, drift, 0.7, 0.65))
    vol = RL.N(nt, 'ShaderNodeVolumePrincipled', -300, -400)
    vol.inputs['Density'].default_value = 0.0
    vol.inputs['Emission Color'].default_value = VIOLET + (1.0,)
    RL.L(nt, K.mmul(nt, dens, strength), vol.inputs['Emission Strength'])
    RL.L(nt, vol.outputs[0], out.inputs['Volume'])
    return m


def glow_pool(name, radius, strength):
    """A faint violet light pool on the desk: emission over transparency, fading out from the cube."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        if n.bl_idname != 'ShaderNodeOutputMaterial':
            nt.nodes.remove(n)
    out = nt.nodes['Material Output']
    tc = RL.N(nt, 'ShaderNodeTexCoord', -1000, 0)
    d = RL.vmath(nt, 'LENGTH', tc.outputs['Object']).outputs['Value']
    f = RL.math_node(nt, 'POWER', RL.N(nt, 'ShaderNodeMapRange', -700, 0, Value=d, From_Min=radius,
                                       From_Max=0.0).outputs[0], 3.0)
    tr = RL.N(nt, 'ShaderNodeBsdfTransparent', -300, 100)
    em = RL.N(nt, 'ShaderNodeEmission', -300, -100, Color=VIOLET + (1.0,), Strength=1.0)
    mx = RL.N(nt, 'ShaderNodeMixShader', 0, 0)
    RL.L(nt, K.mmul(nt, f, strength), mx.inputs[0])
    RL.L(nt, tr.outputs[0], mx.inputs[1])
    RL.L(nt, em.outputs[0], mx.inputs[2])
    RL.L(nt, mx.outputs[0], out.inputs['Surface'])
    return m


def rounded_cube(size, radius, seg=6):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=size)
    bmesh.ops.bevel(bm, geom=list(bm.edges) + list(bm.verts), offset=radius, segments=seg, affect='EDGES',
                    profile=0.5, clamp_overlap=True)
    bm.normal_update()
    return bm


def main():
    K.start(OPT)
    to_cam, fwd, right = K.RH.basis(OPT)
    s = OPT['size'] * MM
    C = RL.coll('Cube')
    M = {'glass': glass_with_glow('Cube_Glass', s / 2, 9.0 * OPT['glow']),
         'pool': glow_pool('Cube_Pool', 0.075, 0.10 * OPT['pool'])}
    ob = RL.bm_obj(rounded_cube(s, 2.4 * MM), 'Glass_Cube', C, M['glass'], smooth=True, loc=(0, 0, s / 2 + 0.0002),
                   rot=(0, 0, math.atan2(right.y, right.x) + D(31)))
    ob.visible_shadow = True
    pool = RL.plane('Cube_Glow_Pool', RL.coll('Pool'), 0.16, 0.16, (0, 0, 0.0004), (0, 0, 0), M['pool'])
    pool.visible_shadow = False
    pool.visible_diffuse = False
    pool.visible_glossy = False
    pool.visible_transmission = True
    K.catcher(0.0, size=0.42)
    target = Vector((0.0, 0.0, OPT['tz'])) - right * OPT['tr'] - fwd * OPT['tf']
    focus = Vector((0, 0, s / 2))
    K.lights(OPT, target, focus, OPT['scale'], C, rim_color=K.LAVENDER_RIM, key_fwd=0.1)
    K.strips(OPT, focus, C, [(-58.0, 0.45, 0.10, 0.05, 0.40, OPT['strip']),
                             (118.0, 0.45, 0.14, 0.04, 0.40, OPT['strip'] * 0.7)])
    K.camera(OPT, target)
    K.render(OPT, 'lost')


if __name__ == '__main__':
    main()
