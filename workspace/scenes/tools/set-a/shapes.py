"""Small geometry helpers for the set-A scenes, on top of the room's room_lib (bmesh only, no operators)."""
import math

import bmesh
from mathutils import Matrix, Vector

import room_lib as RL

TAU = 2 * math.pi


def rounded_path(pts, r, n=8):
    """A polyline with every interior corner replaced by a quadratic arc of about radius r."""
    pts = [Vector(p) for p in pts]
    out = [pts[0]]
    for i in range(1, len(pts) - 1):
        a, b, c = pts[i - 1], pts[i], pts[i + 1]
        rr = min(r, (a - b).length * 0.5, (c - b).length * 0.5)
        p1 = b + (a - b).normalized() * rr
        p2 = b + (c - b).normalized() * rr
        for k in range(n + 1):
            t = k / n
            out.append(p1 * (1 - t) ** 2 + b * 2 * (1 - t) * t + p2 * t * t)
    out.append(pts[-1])
    return out


def bezier(p0, p1, p2, p3, n=48):
    p0, p1, p2, p3 = (Vector(p) for p in (p0, p1, p2, p3))
    return [p0 * (1 - t) ** 3 + p1 * 3 * (1 - t) ** 2 * t + p2 * 3 * (1 - t) * t * t + p3 * t ** 3
            for t in (k / n for k in range(n + 1))]


def resample(pts, step):
    """Even spacing along a polyline (keeps tube sweeps from pinching on uneven samples)."""
    pts = [Vector(p) for p in pts]
    seg = [(pts[i + 1] - pts[i]).length for i in range(len(pts) - 1)]
    total = sum(seg)
    n = max(2, int(total / step))
    out, i, acc = [], 0, 0.0
    for k in range(n + 1):
        d = total * k / n
        while i < len(seg) - 1 and acc + seg[i] < d:
            acc += seg[i]
            i += 1
        t = 0.0 if seg[i] == 0 else (d - acc) / seg[i]
        out.append(pts[i].lerp(pts[i + 1], min(max(t, 0.0), 1.0)))
    return out


def rbox_bm(size, center=(0, 0, 0), bev=0.0, seg=2):
    """Box with its edges bevelled in the mesh itself (so joined meshes keep their rounding)."""
    bm = RL.box_bm(size, center)
    if bev > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bev, segments=seg, affect='EDGES', profile=0.5,
                        clamp_overlap=True)
    return bm


def xform(bm, loc=(0, 0, 0), rot=None, scale=None):
    if scale is not None:
        bmesh.ops.scale(bm, vec=Vector(scale), verts=bm.verts)
    if rot is not None:
        m = rot.to_matrix() if hasattr(rot, 'to_matrix') else rot
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=m, verts=bm.verts)
    bmesh.ops.translate(bm, vec=Vector(loc), verts=bm.verts)
    return bm


def cyl_y_bm(r, h, center, seg=32, r2=None):
    """Cylinder along -Y (its axis pointing at a camera in front), centred at center."""
    bm = RL.cyl_bm(r, h, seg, r2)
    return xform(bm, center, Matrix.Rotation(math.radians(90), 3, 'X'))


def smooth_crease(bm, crease=30.0):
    """Split edges sharper than `crease` degrees so smooth shading keeps machined corners."""
    bm.normal_update()
    sharp = [e for e in bm.edges if len(e.link_faces) == 2
             and e.link_faces[0].normal.angle(e.link_faces[1].normal, 0.0) > math.radians(crease)]
    bmesh.ops.split_edges(bm, edges=sharp)
    return bm


def obj(bms, name, C, mat, smooth=False, parent=None, crease=None):
    bm = RL.join_bms(bms) if isinstance(bms, (list, tuple)) else bms
    if crease is not None:
        smooth_crease(bm, crease)
        smooth = True
    return RL.bm_obj(bm, name, C, mat, smooth=smooth, parent=parent)


def rounded_polygon(corners, r, n=10):
    """Closed outline (z=0) through `corners` (convex, counter-clockwise) with each corner rounded to radius r."""
    out = []
    k = len(corners)
    for i in range(k):
        a, b, c = Vector(corners[i - 1]), Vector(corners[i]), Vector(corners[(i + 1) % k])
        d1, d2 = (a - b).normalized(), (c - b).normalized()
        half = d1.angle(d2) / 2
        t = r / math.tan(half)
        p1, p2 = b + d1 * t, b + d2 * t
        centre = b + (d1 + d2).normalized() * (r / math.sin(half))
        a1 = math.atan2(p1.y - centre.y, p1.x - centre.x)
        a2 = math.atan2(p2.y - centre.y, p2.x - centre.x)
        while a2 < a1:
            a2 += TAU
        for j in range(n + 1):
            ang = a1 + (a2 - a1) * j / n
            out.append(Vector((centre.x + r * math.cos(ang), centre.y + r * math.sin(ang), 0.0)))
    return out


def prism_bm(outline, z0, z1, bev=0.0):
    """Extrude a closed outline (counter-clockwise, z ignored) from z0 to z1; caps are n-gons."""
    bm = bmesh.new()
    lo = [bm.verts.new((p.x, p.y, z0)) for p in outline]
    hi = [bm.verts.new((p.x, p.y, z1)) for p in outline]
    bm.faces.new(list(reversed(lo)))
    bm.faces.new(hi)
    n = len(outline)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new([lo[i], lo[j], hi[j], hi[i]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bev > 0:
        caps = [e for e in bm.edges if len(e.link_faces) == 2 and abs(e.link_faces[0].normal.z) > 0.9
                or len(e.link_faces) == 2 and abs(e.link_faces[1].normal.z) > 0.9]
        bmesh.ops.bevel(bm, geom=caps, offset=bev, segments=2, affect='EDGES', clamp_overlap=True)
    return bm
