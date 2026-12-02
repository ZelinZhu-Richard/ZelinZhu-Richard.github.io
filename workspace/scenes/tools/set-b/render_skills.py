"""Skills hero: the room's studio microphone in its shock mount, on a sprung boom arm reaching in from the right.

    Blender -b --factory-startup -P workspace/scenes/tools/set-b/render_skills.py -- [--samples N] [--res WxH]

The desk's microphone (room_parts_a.build_desk_objects: a large-diaphragm mic on a two-segment boom) rebuilt at
hero detail:
- Microphone: a 53 mm bead-blasted pewter body, tapering to its connector; a polished nickel band; a head of
  woven wire mesh over a second, finer inner mesh, with a dark capsule mount behind (the head's cage of four thin
  ribs and a top ring shows through).
- Shock mount: two black rings round the body, each holding the mic on four crossed elastic cords, joined on the
  arm side by a bar with a knurled hinge knob.
- Boom arm: two segments of paired black rods with steel tension springs over them (real wound coils), knuckle
  plates and knobs at the joints, the mic cable dressed along the arm under hook-and-loop ties. Its far end runs off
  the right edge of the frame.
- Light: render_hero's key, rim and card (common.lights); the thin amber rim edge falls on the microphone only.
"""
import math
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

import common as K  # noqa: E402
from common import RL, D, MM  # noqa: E402

OPT = K.parse({'cam_az': -70.0, 'cam_el': 24.0, 'cam_dist': 0.70, 'lens': 70.0, 'fstop': 11.0, 'exposure': -0.3,
               'key': 1.0, 'rim': 1.0, 'scale': 1.7, 'tr': -0.012, 'tz': 0.135, 'tf': 0.0, 'yaw': 0.0, 'strip': 2.0, 'a1x': 0.62, 'a1y': 0.30, 'a1z': 0.72})


# ------------------------------------------------------------------------------------------------
# materials
# ------------------------------------------------------------------------------------------------

def pewter(name):
    """Bead-blasted pewter: a fine even tooth, a soft broad sheen."""
    m, nt, p, out = RL.new_mat(name)
    tc = RL.N(nt, 'ShaderNodeTexCoord', -1200, 0)
    fine = K.noise(nt, tc.outputs['Object'], 3800.0, detail=2.0)
    broad = K.noise(nt, tc.outputs['Object'], 30.0, detail=3.0)
    RL.L(nt, RL.mix_rgb(nt, broad, (0.30, 0.30, 0.32), (0.36, 0.36, 0.38)), p.inputs['Base Color'])
    RL.L(nt, K.bump(nt, fine, 0.18, 0.0002), p.inputs['Normal'])
    RL.L(nt, K.madd(nt, fine, 0.10, 0.32), p.inputs['Roughness'])
    RL.set_p(nt, p, metal=0.85, spec=0.5, coat=0.3, coat_rough=0.25)
    return m


def nickel(name, rough=0.16):
    m, nt, p, out = RL.new_mat(name)
    tc = RL.N(nt, 'ShaderNodeTexCoord', -1200, 0)
    nz = K.noise(nt, tc.outputs['Object'], 140.0, detail=3.0)
    RL.L(nt, RL.mix_rgb(nt, nz, (0.56, 0.56, 0.58), (0.64, 0.64, 0.66)), p.inputs['Base Color'])
    RL.L(nt, K.madd(nt, nz, 0.06, rough), p.inputs['Roughness'])
    RL.set_p(nt, p, metal=1.0, aniso=0.3)
    return m


def wire_mesh(name, nu, nv, wire=0.30, color=(0.50, 0.50, 0.53), dark=False):
    """Woven wire cloth from UV: nu x nv cells, wires `wire` of a cell wide, over-under shading along each wire;
    the holes are transparent. At grazing angles the weave fades to a solid satin sheen, as it does to the eye."""
    m, nt, p, out = RL.new_mat(name)
    tc = RL.N(nt, 'ShaderNodeTexCoord', -1500, 0)
    sep = RL.N(nt, 'ShaderNodeSeparateXYZ', -1300, 0)
    RL.L(nt, tc.outputs['UV'], sep.inputs[0])
    U = K.mmul(nt, sep.outputs['X'], float(nu))
    V = K.mmul(nt, sep.outputs['Y'], float(nv))
    fu = RL.math_node(nt, 'ABSOLUTE', RL.math_node(nt, 'SUBTRACT', RL.math_node(nt, 'FRACT', U), 0.5))
    fv = RL.math_node(nt, 'ABSOLUTE', RL.math_node(nt, 'SUBTRACT', RL.math_node(nt, 'FRACT', V), 0.5))
    w = wire / 2
    wu = RL.N(nt, 'ShaderNodeMapRange', -900, 0, Value=fu, From_Min=0.5 - w - 0.06, From_Max=0.5 - w + 0.06).outputs[0]
    wv = RL.N(nt, 'ShaderNodeMapRange', -900, -150, Value=fv, From_Min=0.5 - w - 0.06, From_Max=0.5 - w + 0.06).outputs[0]
    solid = RL.math_node(nt, 'MAXIMUM', wu, wv)
    # over-under: each wire's height rises and falls between crossings
    ou = RL.math_node(nt, 'SINE', K.mmul(nt, RL.math_node(nt, 'ADD', U, V), math.pi))
    lw = RL.N(nt, 'ShaderNodeLayerWeight', -900, 400, Blend=0.35)
    graze = RL.N(nt, 'ShaderNodeMapRange', -600, 400, Value=lw.outputs['Facing'], From_Min=0.55,
                 From_Max=0.92).outputs[0]
    alpha = RL.math_node(nt, 'MAXIMUM', solid, graze)
    RL.L(nt, alpha, p.inputs['Alpha'])
    col = RL.mix_rgb(nt, K.madd(nt, ou, 0.25, 0.75), tuple(c * 0.6 for c in color), color)
    RL.L(nt, col, p.inputs['Base Color'])
    RL.L(nt, K.bump(nt, K.madd(nt, solid, 0.7, K.mmul(nt, ou, 0.3)), 0.5, 0.0003), p.inputs['Normal'])
    RL.set_p(nt, p, metal=0.0 if dark else 1.0, rough=0.34, aniso=0.2)
    return m


def powder(name, c=(0.066, 0.066, 0.074)):
    m, nt, p, out = RL.new_mat(name)
    tc = RL.N(nt, 'ShaderNodeTexCoord', -1200, 0)
    fine = K.noise(nt, tc.outputs['Object'], 2600.0, detail=2.0)
    RL.L(nt, RL.mix_rgb(nt, fine, c, tuple(x * 1.35 for x in c)), p.inputs['Base Color'])
    RL.L(nt, K.bump(nt, fine, 0.25, 0.0002), p.inputs['Normal'])
    RL.L(nt, K.madd(nt, fine, 0.12, 0.34), p.inputs['Roughness'])
    RL.set_p(nt, p, spec=0.5, coat=0.35, coat_rough=0.22)
    return m


def knurl(name):
    """Black knob with straight knurling round its rim (from the lathe's U)."""
    m, nt, p, out = RL.new_mat(name)
    tc = RL.N(nt, 'ShaderNodeTexCoord', -1200, 0)
    sep = RL.N(nt, 'ShaderNodeSeparateXYZ', -1000, 0)
    RL.L(nt, tc.outputs['UV'], sep.inputs[0])
    k = RL.math_node(nt, 'ABSOLUTE', RL.math_node(nt, 'SINE', K.mmul(nt, sep.outputs['X'], 2 * math.pi * 48)))
    RL.L(nt, K.bump(nt, k, 0.6, 0.0004), p.inputs['Normal'])
    RL.set_p(nt, p, rough=0.45, spec=0.5)
    p.inputs['Base Color'].default_value = (0.018, 0.018, 0.021, 1)
    return m


def elastic(name):
    m, nt, p, out = RL.new_mat(name)
    tc = RL.N(nt, 'ShaderNodeTexCoord', -1200, 0)
    sep = RL.N(nt, 'ShaderNodeSeparateXYZ', -1000, 0)
    RL.L(nt, tc.outputs['UV'], sep.inputs[0])
    braid = RL.math_node(nt, 'SINE', K.mmul(nt, RL.math_node(nt, 'ADD', K.mmul(nt, sep.outputs['X'], 6.0),
                                                            K.mmul(nt, sep.outputs['Y'], 160.0)), 2 * math.pi))
    RL.L(nt, K.bump(nt, braid, 0.5, 0.0002), p.inputs['Normal'])
    RL.set_p(nt, p, rough=0.7, sheen=0.6, sheen_rough=0.3, spec=0.3)
    p.inputs['Base Color'].default_value = (0.030, 0.029, 0.036, 1)
    return m


def steel(name):
    return RL.principled(name, (0.42, 0.42, 0.44), rough=0.32, metal=1.0)


def rubber(name):
    m, nt, p, out = RL.new_mat(name)
    tc = RL.N(nt, 'ShaderNodeTexCoord', -1200, 0)
    fine = K.noise(nt, tc.outputs['Object'], 1400.0, detail=2.0)
    RL.L(nt, K.bump(nt, fine, 0.12, 0.0002), p.inputs['Normal'])
    RL.set_p(nt, p, rough=0.5, spec=0.5, sheen=0.3, sheen_rough=0.4, coat=0.3, coat_rough=0.35)
    p.inputs['Base Color'].default_value = (0.016, 0.016, 0.019, 1)
    return m


def hookloop(name):
    m, nt, p, out = RL.new_mat(name)
    tc = RL.N(nt, 'ShaderNodeTexCoord', -1200, 0)
    fz = K.noise(nt, tc.outputs['Object'], 3000.0, detail=3.0)
    RL.L(nt, K.bump(nt, fz, 0.7, 0.0004), p.inputs['Normal'])
    RL.set_p(nt, p, rough=0.95, sheen=0.8, sheen_rough=0.4, spec=0.2)
    p.inputs['Base Color'].default_value = (0.030, 0.028, 0.040, 1)
    return m


def materials():
    return {
        'body': pewter('Mic_Pewter'), 'nickel': nickel('Mic_Nickel'), 'nickel_satin': nickel('Mic_Nickel_Satin', 0.3),
        'mesh': wire_mesh('Mic_Mesh_Outer', 200, 72, wire=0.34, color=(0.62, 0.62, 0.65)),
        'mesh_in': wire_mesh('Mic_Mesh_Inner', 420, 150, wire=0.42, color=(0.10, 0.10, 0.11), dark=True),
        'cavity': RL.principled('Mic_Cavity', (0.006, 0.006, 0.008), rough=0.6),
        'powder': powder('Arm_Powder'), 'plastic': powder('Mount_Plastic', (0.016, 0.016, 0.019)),
        'knurl': knurl('Knob_Knurl'), 'elastic': elastic('Mount_Elastic'), 'steel': steel('Spring_Steel'),
        'rubber': rubber('Cable_Rubber'), 'tie': hookloop('Cable_Tie'),
    }


# ------------------------------------------------------------------------------------------------
# geometry helpers
# ------------------------------------------------------------------------------------------------

def frame_for(a, b, up=Vector((0, 0, 1))):
    """Orthonormal (t, n, b) for a segment a->b: t along it, n in the vertical plane, b sideways."""
    t = (b - a).normalized()
    side = t.cross(up)
    if side.length < 1e-6:
        side = Vector((0, 1, 0))
    side.normalize()
    n = side.cross(t).normalized()
    return t, n, side


def rod(name, C, a, b, r, mat, sides=24):
    return RL.tube(name, C, [a, b], r, mat, sides=sides)


def helix(a, b, R, pitch, wire, sides=7, per_turn=14):
    t, n, s = frame_for(a, b)
    L = (b - a).length
    turns = L / pitch
    N = int(turns * per_turn)
    pts = []
    for i in range(N + 1):
        ph = 2 * math.pi * turns * i / N
        pts.append(a + t * (L * i / N) + n * (R * math.cos(ph)) + s * (R * math.sin(ph)))
    return RL.tube_bm(pts, wire, sides=sides, cap=True)


def lathe_obj(name, C, prof_mm, mat, seg=128, loc=(0, 0, 0), rot=(0, 0, 0), parent=None, crease=35.0):
    bm = K.lathe_points([(r * MM, z * MM) for r, z in prof_mm], seg, crease=crease)
    return RL.bm_obj(bm, name, C, mat, smooth=True, loc=loc, rot=rot, parent=parent)


def knob(name, C, at, axis, M, r=9.0, h=10.0):
    """A knurled knob with a domed cap, its axis along `axis` (unit vector), seated at `at`."""
    prof = [(0.0, 0.0), (r - 0.6, 0.0), (r, 0.6), (r, h - 1.2), (r - 0.8, h - 0.4), (r - 2.5, h), (0.0, h + 0.5)]
    ob = lathe_obj(name, C, prof, M['knurl'], seg=96)
    ob.location = at
    ob.rotation_euler = Vector((0, 0, 1)).rotation_difference(axis).to_euler()
    return ob


# ------------------------------------------------------------------------------------------------
# the microphone and its mount (mic axis = local Z, connector at z = 0)
# ------------------------------------------------------------------------------------------------

def build_mic(M, C):
    root = RL.empty('Mic', C)
    body = [(0.0, 0.0), (8.6, 0.0), (9.2, 0.8), (9.2, 7.5), (10.6, 8.6), (14.0, 9.6), (21.5, 14.0), (25.4, 21.0),
            (26.5, 28.0), (26.5, 127.0), (26.0, 129.0), (0.0, 129.0)]
    lathe_obj('Mic_Body', C, body, M['body'], seg=160, parent=root)
    lathe_obj('Mic_Connector', C, [(0.0, -0.6), (7.2, -0.6), (7.6, 0.2), (7.6, 1.0), (0.0, 1.0)], M['nickel'],
              seg=64, parent=root)
    band = [(0.0, 128.6), (26.2, 128.6), (27.4, 129.6), (27.6, 130.6), (27.6, 135.4), (27.3, 136.4), (26.6, 137.0),
            (0.0, 137.0)]
    lathe_obj('Mic_Band', C, band, M['nickel'], seg=160, parent=root)
    # head: outer mesh, finer inner mesh, dark cavity; a thin top ring and four ribs of the cage
    def head_profile(R, z0, zc, top, n=18):
        P = [(R, z0), (R, zc)]
        for k in range(1, n + 1):
            a = math.pi / 2 * k / n
            P.append((R * math.cos(a), zc + (top - zc) * math.sin(a)))
        return P
    RL.bm_obj(RL.lathe_bm([(r * MM, z * MM) for r, z in head_profile(28.0, 137.0, 176.0, 205.0)], 200,
                          close_bottom=False, close_top=False), 'Mic_Head_Mesh', C, M['mesh'], smooth=True,
              parent=root)
    RL.bm_obj(RL.lathe_bm([(r * MM, z * MM) for r, z in head_profile(26.4, 137.0, 175.0, 202.6)], 200,
                          close_bottom=False, close_top=False), 'Mic_Head_Inner', C, M['mesh_in'], smooth=True,
              parent=root)
    RL.bm_obj(RL.lathe_bm([(r * MM, z * MM) for r, z in head_profile(22.0, 137.0, 172.0, 196.0)], 96,
                          close_bottom=False, close_top=False), 'Mic_Head_Cavity', C, M['cavity'], smooth=True,
              parent=root)
    # the capsule: a disc on edge, seen faintly through both meshes
    RL.cyl('Mic_Capsule', C, 17.0 * MM, 6.0 * MM, (0, 0, 168.0 * MM), M['nickel_satin'], rot=(D(90), 0, 0),
                 seg=64, parent=root)
    RL.torus('Mic_Cage_Ring', C, 28.1 * MM, 0.9 * MM, (0, 0, 176.0 * MM), M['nickel'], seg=160, sides=10,
             parent=root)
    for k in range(4):
        a = math.pi / 2 * k + math.pi / 4
        pts = [Vector((28.15 * math.cos(a) * MM, 28.15 * math.sin(a) * MM, 137.0 * MM)),
               Vector((28.15 * math.cos(a) * MM, 28.15 * math.sin(a) * MM, 176.0 * MM))]
        for j in range(1, 13):
            ph = math.pi / 2 * j / 12
            rr = 28.15 * math.cos(ph)
            pts.append(Vector((rr * math.cos(a) * MM, rr * math.sin(a) * MM, (176.0 + 29.1 * math.sin(ph)) * MM)))
        RL.tube(f'Mic_Cage_Rib_{k}', C, pts, 0.8 * MM, M['nickel'], sides=8, parent=root)
    return root


def build_mount(M, C, mic_root, arm_dir):
    """Shock mount round the mic body, its bar on the arm side (+X local); returns the hinge point (local)."""
    root = RL.empty('Mount', C, parent=mic_root)
    Rr, tube_r = 44.0, 2.8
    levels = (34.0, 104.0)
    for zi, z in enumerate(levels):
        RL.torus(f'Mount_Ring_{zi}', C, Rr * MM, tube_r * MM, (0, 0, z * MM), M['plastic'], seg=160, sides=16,
                 parent=root)
        # a clamp band on the body where the cords meet it
        RL.torus(f'Mount_Collar_{zi}', C, 27.4 * MM, 1.3 * MM, (0, 0, z * MM), M['plastic'], seg=128, sides=10,
                 parent=root)
        for k in range(4):
            a0 = math.pi / 2 * k + D(20)
            for sgn in (-1, 1):
                a1 = a0 + sgn * D(52)
                p0 = Vector((Rr * math.cos(a0), Rr * math.sin(a0), z + sgn * 1.2)) * MM
                p1 = Vector((27.6 * math.cos(a1), 27.6 * math.sin(a1), z + sgn * 1.2)) * MM
                # a cord sags a hair under tension
                mid = (p0 + p1) * 0.5 + Vector((0, 0, -0.6 * MM))
                RL.tube(f'Mount_Cord_{zi}_{k}_{sgn}', C, [p0, mid, p1], 0.85 * MM, M['elastic'], sides=10,
                        parent=root)
    # the bar joining the rings on the arm side, with a block for the hinge
    bx = Rr + 1.0
    RL.box('Mount_Bar', C, (6.0 * MM, 9.0 * MM, (levels[1] - levels[0] + 8.0) * MM),
           (bx * MM, 0, (levels[0] + levels[1]) / 2 * MM), M['plastic'], bev=1.5 * MM, seg=3, parent=root)
    hz = (levels[0] + levels[1]) / 2
    RL.box('Mount_Hinge_Block', C, (14.0 * MM, 18.0 * MM, 26.0 * MM), ((bx + 8.0) * MM, 0, hz * MM), M['plastic'],
           bev=2.0 * MM, seg=3, parent=root)
    return Vector(((bx + 15.0) * MM, 0.0, hz * MM)), root


def build_arm(M, C, start, elbow, end):
    """Two segments start->elbow->end: paired rods, springs over them, plates and knobs at the joints."""
    parts = []
    for si, (a, b) in enumerate(((start, elbow), (elbow, end))):
        t, n, s = frame_for(a, b)
        for side in (-1, 1):
            off = s * side * 8.5 * MM
            rod(f'Arm_{si}_Rod_{side}', C, a + off + t * 10 * MM, b + off - t * 10 * MM, 4.6 * MM, M['powder'])
        # springs ride above the rods, hooked to short posts near each end
        sa = a + t * 0.07 + n * 13.0 * MM
        sb = a + t * (0.07 + 0.16) + n * 13.0 * MM
        for side in (-1, 1):
            off = s * side * 4.2 * MM
            RL.bm_obj(helix(sa + off, sb + off, 3.3 * MM, 1.25 * MM, 0.55 * MM), f'Arm_{si}_Spring_{side}', C,
                           M['steel'], smooth=True)
            # hook wires to the rods at each end of the spring
            for q, d in ((sa, -1), (sb, 1)):
                RL.tube(f'Arm_{si}_Hook_{side}_{d}', C, [q + off, q + off + t * d * 7 * MM - n * 8.5 * MM + s * side * 4.3 * MM],
                        0.6 * MM, M['steel'], sides=8)
        parts.append((a, b, t, n, s))
    # joint plates (rounded slabs on both sides of the rods) and knobs on their pivots
    for j, (p, (t, n, s)) in enumerate(((start, parts[0][2:]), (elbow, parts[0][2:]), (end, parts[1][2:]))):
        for side in (-1, 1):
            c = p + s * side * 13.5 * MM
            ob = RL.cyl(f'Arm_Plate_{j}_{side}', C, 13.0 * MM, 4.0 * MM, c, M['powder'], seg=64, bev=1.0 * MM)
            ob.rotation_euler = Vector((0, 0, 1)).rotation_difference(s).to_euler()
        knob(f'Arm_Knob_{j}', C, p + s * 15.5 * MM, s, M)
    # the cable, dressed under the rods with ties
    return parts


def build_cable(M, C, pts, ties, parts):
    RL.tube('Mic_Cable', C, K.smooth_path(pts, 10), 2.6 * MM, M['rubber'], sides=16)
    for i, (a, b, t, n, s) in enumerate(parts):
        for f in ties:
            c = a.lerp(b, f) - n * 9.5 * MM
            ob = RL.cyl(f'Cable_Tie_{i}_{f}', C, 3.7 * MM, 10.0 * MM, c, M['tie'], seg=32)
            ob.rotation_euler = Vector((0, 0, 1)).rotation_difference(t).to_euler()


def main():
    K.start(OPT)
    M = materials()
    C = RL.coll('Microphone')
    CA = RL.coll('Arm')
    to_cam, fwd, right = K.RH.basis(OPT)
    mic = build_mic(M, C)
    # the arm leaves the mount towards camera-right and away, rising to the elbow off the frame's right edge
    yaw = math.atan2(right.y, right.x) + D(OPT['yaw']) + D(18)
    mic.rotation_euler = (0, 0, yaw)
    mic.location = (0, 0, 0)
    hinge_local, mount = build_mount(M, C, mic, None)
    bpy.context.view_layer.update()
    hinge = mic.matrix_world @ hinge_local
    d1 = (right * OPT['a1x'] + fwd * OPT['a1y'] + Vector((0, 0, OPT['a1z']))).normalized()
    elbow = hinge + d1 * 0.36
    d2 = (right * 0.65 + fwd * 0.55 + Vector((0, 0, -0.52))).normalized()
    end = elbow + d2 * 0.40
    parts = build_arm(M, CA, hinge, elbow, end)
    # cable: out of the connector, a loose loop below, up to the arm and along it
    base = mic.matrix_world @ Vector((0, 0, -0.006))
    t, n, s = parts[0][2:]
    cpts = [base, base + Vector((0, 0, -0.03)) + right * 0.01, base + Vector((0, 0, -0.055)) + right * 0.045,
            hinge + Vector((0, 0, -0.045)) + right * 0.02, hinge - n * 0.011 + t * 0.03]
    for f in (0.25, 0.5, 0.75, 0.98):
        cpts.append(hinge.lerp(elbow, f) - n * 0.0095)
    for f in (0.1, 0.4, 0.7, 1.0):
        cpts.append(elbow.lerp(end, f) - parts[1][3] * 0.0095)
    build_cable(M, CA, cpts, (0.3, 0.62), parts)
    target = Vector((0.0, 0.0, OPT['tz'])) - right * OPT['tr'] - fwd * OPT['tf']
    focus = Vector((0, 0, 0.12))
    K.lights(OPT, target, focus, OPT['scale'], C)
    # two tall cards for the metal: camera-left in front, and behind on the right
    lit = bpy.data.collections.new('Skills_Strip_Lit')
    lit.children.link(C)
    lit.children.link(CA)
    K.strips(OPT, focus, lit, [(-55.0, 0.55, 0.12, 0.10, 0.70, OPT['strip']),
                                (115.0, 0.60, 0.20, 0.06, 0.70, OPT['strip'] * 0.6)])
    K.camera(OPT, target)
    K.render(OPT, 'skills')


if __name__ == '__main__':
    main()
