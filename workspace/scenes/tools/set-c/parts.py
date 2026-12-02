"""Geometry helpers and shaders shared by the set-C scenes (run inside Blender, after common.py).

Shaders that set B already has are taken from its scripts, loaded read-only by path (render_skills.py: the knurled
black knob, the cable rubber, the powder coat, nickel, spring steel; render_blog.py: book cloth and page edges). The
new ones here are small and procedural: pebbled leatherette, ribbed grip rubber, satin and bead-blasted metal, a
coated lens glass. Every texture is a node tree; nothing is downloaded and nothing carries lettering or numerals.
"""
import math
import os

import bmesh
from mathutils import Matrix, Vector

import common as K
from common import RL, D, MM

SETB = os.path.join(K.TOOLS, 'set-b')


def skills():
    """render_skills.py as a module (its main() is not run)."""
    return K.load('render_skills_b', os.path.join(SETB, 'render_skills.py'))


def blog():
    """render_blog.py as a module (its main() is not run)."""
    return K.load('render_blog_b', os.path.join(SETB, 'render_blog.py'))


# ------------------------------------------------------------------------------------------------
# geometry
# ------------------------------------------------------------------------------------------------

def lathe_obj(name, C, prof_mm, mat, seg=128, loc=(0, 0, 0), rot=(0, 0, 0), parent=None, crease=35.0, axis='Z'):
    """A lathe from (radius, height) in mm about local Z (axis='X': about local X, the profile's height along +X)."""
    bm = K.lathe_points([(r * MM, z * MM) for r, z in prof_mm], seg, crease=crease)
    if axis == 'X':
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(D(90), 3, 'Y'), verts=bm.verts)
    return RL.bm_obj(bm, name, C, mat, smooth=True, loc=loc, rot=rot, parent=parent)


def prism_bm(section, a0, a1, plane='XZ'):
    """A closed polygon (mm) in the XZ (or XY, YZ) plane swept along the remaining axis from a0 to a1 (mm), capped."""
    bm = bmesh.new()
    def P(u, v, w):
        if plane == 'XZ':
            return (u * MM, w * MM, v * MM)
        if plane == 'XY':
            return (u * MM, v * MM, w * MM)
        return (w * MM, u * MM, v * MM)          # YZ, swept along X
    a = [bm.verts.new(P(u, v, a0)) for u, v in section]
    b = [bm.verts.new(P(u, v, a1)) for u, v in section]
    n = len(section)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new([a[i], a[j], b[j], b[i]])
    bm.faces.new(list(reversed(a)))
    bm.faces.new(b)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def prism(name, C, section, a0, a1, mat, plane='XZ', bev=0.0, seg=3, parent=None, loc=(0, 0, 0), angle=40):
    ob = RL.bm_obj(prism_bm(section, a0, a1, plane), name, C, mat, smooth=False, parent=parent, loc=loc)
    ob.data.shade_smooth()
    ob.data.set_sharp_from_angle(angle=D(angle))
    if bev > 0:
        RL.bevel(ob, bev * MM, segments=seg, angle=angle)
    return ob


def loft_bm(bottom, z0, top, z1):
    """A solid between two closed polygons (mm, the same number of points, counter-clockwise in XY) at heights z0
    and z1 (mm): a tapered block, capped."""
    bm = bmesh.new()
    a = [bm.verts.new((x * MM, y * MM, z0 * MM)) for x, y in bottom]
    b = [bm.verts.new((x * MM, y * MM, z1 * MM)) for x, y in top]
    n = len(a)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new([a[i], a[j], b[j], b[i]])
    bm.faces.new(list(reversed(a)))
    bm.faces.new(b)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-7)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def loft(name, C, bottom, z0, top, z1, mat, bev=0.0, seg=3, parent=None, angle=40):
    ob = RL.bm_obj(loft_bm(bottom, z0, top, z1), name, C, mat, smooth=False, parent=parent)
    ob.data.shade_smooth()
    ob.data.set_sharp_from_angle(angle=D(angle))
    if bev > 0:
        RL.bevel(ob, bev * MM, segments=seg, angle=angle)
    return ob


def rounded_rect(w, h, r, n=6, cx=0.0, cy=0.0):
    """A rectangle w x h (mm) with corners rounded to r, as a closed polygon, counter-clockwise."""
    pts = []
    for qx, qy, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        ccx, ccy = cx + qx * (w / 2 - r), cy + qy * (h / 2 - r)
        for k in range(n + 1):
            a = D(a0 + 90 * k / n)
            pts.append((ccx + r * math.cos(a), ccy + r * math.sin(a)))
    return pts


def rbox(name, C, size_mm, center_mm, mat, bev_mm, seg=4, parent=None, rot=(0, 0, 0)):
    """A box (mm) with every edge rounded by a bevel modifier."""
    ob = RL.box(name, C, tuple(s * MM for s in size_mm), tuple(c * MM for c in center_mm), mat, rot=rot,
                parent=parent)
    RL.bevel(ob, bev_mm * MM, segments=seg, angle=30)
    ob.data.shade_smooth()
    return ob


def sweep_bm(pts, section, side=Vector((0, 1, 0)), cap=True, scales=None):
    """A closed section (mm, (across, out) pairs, counter-clockwise) swept along a path of Vectors (m) whose plane
    is normal to `side`: `across` runs along `side`, `out` along side x tangent (outwards on an arc swept the
    positive way). UV: U along the section's perimeter and V along the path, both in metres, so a texture laid on
    UV has real size (V is the length along the path). scales: per point (across, out) factors, to taper the ends."""
    bm = bmesh.new()
    uvl = bm.loops.layers.uv.new('UVMap')
    n = len(pts)
    per = [0.0]
    for i in range(1, len(section) + 1):
        a, b = section[i - 1], section[i % len(section)]
        per.append(per[-1] + math.hypot(b[0] - a[0], b[1] - a[1]) * MM)
    along = [0.0]
    for i in range(1, n):
        along.append(along[-1] + (pts[i] - pts[i - 1]).length)
    rings = []
    for i in range(n):
        t = (pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]).normalized()
        nrm = side.cross(t).normalized()
        b = t.cross(nrm).normalized()
        ka, ko = scales[i] if scales else (1.0, 1.0)
        rings.append([bm.verts.new(pts[i] + b * (su * ka * MM) + nrm * (sv * ko * MM)) for su, sv in section])
    m = len(section)
    for i in range(n - 1):
        for k in range(m):
            k2 = (k + 1) % m
            f = bm.faces.new([rings[i][k], rings[i][k2], rings[i + 1][k2], rings[i + 1][k]])
            for lp, (uu, vv) in zip(f.loops, ((per[k], along[i]), (per[k + 1], along[i]), (per[k + 1], along[i + 1]),
                                              (per[k], along[i + 1]))):
                lp[uvl].uv = (uu, vv)
    if cap:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def arc_pts(R, z_c, a0, a1, n, y=0.0):
    """Points (m) on a circle of radius R (mm) about (0, y, z_c) in the XZ plane, from angle a0 to a1 (deg)."""
    return [Vector((R * math.cos(D(a0 + (a1 - a0) * k / n)) * MM, y * MM,
                    (z_c + R * math.sin(D(a0 + (a1 - a0) * k / n))) * MM)) for k in range(n + 1)]


def superellipse(w, h, p=4.0, n=48, cx=0.0, cy=0.0):
    """A pillow section w x h (mm): |x/a|^p + |y/b|^p = 1, counter-clockwise."""
    out = []
    for k in range(n):
        a = 2 * math.pi * k / n
        c, s = math.cos(a), math.sin(a)
        out.append((cx + w / 2 * math.copysign(abs(c) ** (2 / p), c), cy + h / 2 * math.copysign(abs(s) ** (2 / p), s)))
    return out


def orient(ob, axis):
    """Point an object's local +Z along `axis` (a world or parent-space Vector)."""
    ob.rotation_euler = Vector((0, 0, 1)).rotation_difference(Vector(axis).normalized()).to_euler()
    return ob


# ------------------------------------------------------------------------------------------------
# shaders
# ------------------------------------------------------------------------------------------------

def leatherette(name, color=(0.020, 0.020, 0.024)):
    """Pebbled camera leatherette: domed grains (Voronoi F1) of irregular size, the tops a little smoother."""
    m, nt, p, out = RL.new_mat(name)
    tc = RL.N(nt, 'ShaderNodeTexCoord', -1500, 0)
    warp = K.noise(nt, tc.outputs['Object'], 900.0, detail=2.0)
    vo = RL.N(nt, 'ShaderNodeTexVoronoi', -1100, 0, Vector=tc.outputs['Object'], Scale=1500.0, Randomness=0.85)
    dist = vo.outputs['Distance']
    dome = RL.math_node(nt, 'POWER', RL.math_node(nt, 'SUBTRACT', 1.0, K.mmul(nt, dist, 1.5), clamp=True), 0.5)
    h = K.madd(nt, dome, 0.85, K.mmul(nt, warp, 0.15))
    RL.L(nt, K.bump(nt, h, 0.55, 0.00025), p.inputs['Normal'])
    RL.L(nt, RL.mix_rgb(nt, warp, color, tuple(c * 1.35 for c in color)), p.inputs['Base Color'])
    RL.L(nt, K.madd(nt, dome, -0.14, 0.56), p.inputs['Roughness'])
    RL.set_p(nt, p, spec=0.45, sheen=0.25, sheen_rough=0.4)
    return m


def ribbed(name, ribs, color=(0.017, 0.017, 0.020), depth=0.6, rough=0.55):
    """Grip rubber with `ribs` straight ribs round a lathe (from its U), slightly rounded."""
    m, nt, p, out = RL.new_mat(name)
    tc = RL.N(nt, 'ShaderNodeTexCoord', -1200, 0)
    sep = RL.N(nt, 'ShaderNodeSeparateXYZ', -1000, 0)
    RL.L(nt, tc.outputs['UV'], sep.inputs[0])
    s = RL.math_node(nt, 'ABSOLUTE', RL.math_node(nt, 'SINE', K.mmul(nt, sep.outputs['X'], math.pi * ribs)))
    rib = RL.math_node(nt, 'POWER', s, 0.45)
    fine = K.noise(nt, tc.outputs['Object'], 2200.0, detail=2.0)
    RL.L(nt, K.bump(nt, K.madd(nt, rib, 1.0, K.mmul(nt, fine, 0.08)), depth, 0.0004), p.inputs['Normal'])
    RL.L(nt, RL.mix_rgb(nt, rib, tuple(c * 0.7 for c in color), color), p.inputs['Base Color'])
    RL.L(nt, K.madd(nt, rib, -0.08, rough), p.inputs['Roughness'])
    RL.set_p(nt, p, spec=0.45, sheen=0.25, sheen_rough=0.4)
    return m


def satin(name, color, rough=0.38, coat=0.25, coat_rough=0.25, grain=2600.0, grain_amt=0.18):
    """Satin black (or coloured) plastic or paint with a faint fine grain."""
    m, nt, p, out = RL.new_mat(name)
    tc = RL.N(nt, 'ShaderNodeTexCoord', -1200, 0)
    fine = K.noise(nt, tc.outputs['Object'], grain, detail=2.0)
    RL.L(nt, RL.mix_rgb(nt, fine, color, tuple(min(1.0, c * 1.25) for c in color)), p.inputs['Base Color'])
    RL.L(nt, K.bump(nt, fine, grain_amt, 0.0002), p.inputs['Normal'])
    RL.L(nt, K.madd(nt, fine, 0.08, rough), p.inputs['Roughness'])
    RL.set_p(nt, p, spec=0.5, coat=coat, coat_rough=coat_rough)
    return m


def metal(name, color, rough=0.3, blast=0.0, aniso=0.0):
    """Metal: polished (blast 0) to bead-blasted (blast ~0.2), a faint broad mottling so no face is flat."""
    m, nt, p, out = RL.new_mat(name)
    tc = RL.N(nt, 'ShaderNodeTexCoord', -1200, 0)
    broad = K.noise(nt, tc.outputs['Object'], 60.0, detail=3.0)
    RL.L(nt, RL.mix_rgb(nt, broad, tuple(c * 0.92 for c in color), tuple(min(1.0, c * 1.06) for c in color)),
         p.inputs['Base Color'])
    if blast > 0:
        fine = K.noise(nt, tc.outputs['Object'], 3800.0, detail=2.0)
        RL.L(nt, K.bump(nt, fine, blast, 0.0002), p.inputs['Normal'])
        RL.L(nt, K.madd(nt, fine, 0.08, rough), p.inputs['Roughness'])
    else:
        RL.L(nt, K.madd(nt, broad, 0.05, rough), p.inputs['Roughness'])
    RL.set_p(nt, p, metal=1.0, aniso=aniso)
    return m


def coated_glass(name, tint=(0.62, 0.52, 1.0), rough=0.0, coat_rough=0.0):
    """A lens's front element: clear glass whose coating throws a violet sheen in its reflections."""
    m = RL.principled(name, (0.95, 0.96, 1.0), rough=rough, trans=1.0, ior=1.55, spec=0.5, coat=1.0,
                      coat_rough=coat_rough, coat_tint=tint)
    return m
