"""Projects: an open notebook with a hand-drawn plan (the room's notebook, ROOM.md: "a plan with a v1, v2, v3
curve": startups, zero to one) and a pen lying across it.

An A5 hardcover lying open: two dark cloth boards, two blocks of dot-grid pages that dive into the gutter and lift
towards a crest (the room's page profile, at hero detail), their edges showing the stack of leaves, a deep violet
ribbon marker running out of the tail. The spread is painted by paint_notebook.py (boxes and arrows on the left,
the v1-v2-v3 curve on the right; no words or numbers). The pen is a capped fountain pen in black lacquer with a
brass clip, cap band and end, resting on the right page where the pages hold it.

Seen three-quarter from above like the Research plates; the right page runs into the frame's right fade.
"""
import math
import os

import bmesh
from mathutils import Matrix, Vector

import common as C
import room_lib as RL
import shapes as SH

D = math.radians
MM = 0.001
PW, PH = 0.148, 0.210            # one page
T_BOARD = 0.0026
BLOCK = 0.0058                   # page block thickness at the fore edge, each side

DEFAULTS = {'cam_az': -62.0, 'cam_el': 47.0, 'cam_dist': 0.70, 'lens': 70.0, 'shift_x': -0.17, 'shift_y': 0.035,
            'yaw': 4.0, 'key_r': -0.30, 'key_f': 0.20, 'key_u': 0.50, 'key_radius': 0.06,
            'tex': os.path.join(C.DEV, 'tex')}


def page_z(x):
    """Height of the page surface above the boards at distance x from the gutter (both sides): the leaves dive into
    the spine, crest about 4 cm out, and settle towards the fore edge (the room's profile, flattened for A5)."""
    ax = min(abs(x), PW)
    rise = math.sin(math.pi / 2 * min(ax / 0.042, 1.0)) ** 0.9
    return T_BOARD + 0.0012 + (BLOCK + 0.0046) * rise - 0.0046 * (ax / PW) ** 1.6


def materials(tex):
    M = {}
    m, nt, p, out = RL.new_mat('Proj_Paper')
    tc = RL.N(nt, 'ShaderNodeTexCoord', -1200, 0)
    t = RL.tex_node(nt, RL.image(os.path.join(tex, 'notebook_spread.png')), tc.outputs['UV'], interp='Cubic',
                    ext='EXTEND')
    # a ~62% stock (the Research plates' paper is 70%, but this page is all paper and no photographs), so the
    # spread's brightest paper lands at the plates' margins; matte, a fine tooth
    RL.L(nt, RL.mix_rgb(nt, 1.0, t.outputs['Color'], (0.62, 0.62, 0.62), 'MULTIPLY'), p.inputs['Base Color'])
    tooth = RL.N(nt, 'ShaderNodeTexNoise', -900, -300, Vector=tc.outputs['Object'], Scale=2200.0, Detail=4.0)
    b = RL.N(nt, 'ShaderNodeBump', -300, -300, Strength=0.06, Distance=0.00005)
    RL.L(nt, tooth.outputs['Factor'], b.inputs['Height'])
    RL.L(nt, b.outputs[0], p.inputs['Normal'])
    RL.set_p(nt, p, rough=0.62, spec=0.4, sheen=0.2, sheen_rough=0.4)
    M['paper'] = m
    # the page block's edges: a stack of leaves, fine bands across the thickness, slightly darker than the page
    m, nt, p, out = RL.new_mat('Proj_Leaves')
    tc = RL.N(nt, 'ShaderNodeTexCoord', -1200, 0)
    sep = RL.N(nt, 'ShaderNodeSeparateXYZ', -1000, 0)
    RL.L(nt, tc.outputs['Object'], sep.inputs[0])
    w = RL.N(nt, 'ShaderNodeTexWave', -800, 0, Vector=tc.outputs['Object'], Scale=1.0, Distortion=2.0, Detail=2.0,
             p_wave_type='BANDS', p_bands_direction='Z')
    w.inputs['Scale'].default_value = 1400.0
    nz = RL.N(nt, 'ShaderNodeTexNoise', -800, -250, Vector=tc.outputs['Object'], Scale=300.0, Detail=2.0)
    f = RL.math_node(nt, 'MULTIPLY_ADD', w.outputs['Factor'], 0.5, RL.math_node(nt, 'MULTIPLY', nz.outputs['Factor'],
                                                                                  0.5))
    RL.L(nt, RL.mix_rgb(nt, f, (0.40, 0.385, 0.36), (0.56, 0.54, 0.50)), p.inputs['Base Color'])
    b = RL.N(nt, 'ShaderNodeBump', -300, -300, Strength=0.25, Distance=0.0002)
    RL.L(nt, w.outputs['Factor'], b.inputs['Height'])
    RL.L(nt, b.outputs[0], p.inputs['Normal'])
    RL.set_p(nt, p, rough=0.8, spec=0.3)
    M['leaves'] = m
    M['cloth'] = C.RM.fabric('Proj_Cloth', (0.020, 0.018, 0.034), rough=0.85, sheen=0.7, bump_scale=2400.0,
                             bump=0.18)
    M['ribbon'] = C.principled('Proj_Ribbon', (0.022, 0.011, 0.060), rough=0.34, sheen=0.8, sheen_rough=0.3,
                               spec=0.5)
    M['lacquer'] = C.principled('Proj_Lacquer', (0.010, 0.010, 0.018), rough=0.10, coat=1.0, coat_rough=0.03,
                                spec=0.5)
    B = C.brass_set('Proj')
    M['brass'] = B['brass']
    return M


def page_block(side, nx=160, ny=48):
    """One side's page block: the curved top (UV into the spread), the fore edge, the head and the tail."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')
    xs = [side * (0.0008 + (PW - 0.0008) * (i / nx) ** 1.0) for i in range(nx + 1)]
    ys = [-PH / 2 + PH * j / ny for j in range(ny + 1)]
    top = [[bm.verts.new((x, y, page_z(x))) for x in xs] for y in ys]
    for j in range(ny):
        for i in range(nx):
            q = [top[j][i], top[j][i + 1], top[j + 1][i + 1], top[j + 1][i]]
            if side < 0:
                q = q[::-1]
            f = bm.faces.new(q)
            f.material_index = 0
            for lp in f.loops:
                co = lp.vert.co
                lp[uv].uv = ((co.x + PW) / (2 * PW), (co.y + PH / 2) / PH)
    bot_z = T_BOARD

    def wall(path_top, flip):
        lo = [bm.verts.new((v.co.x, v.co.y, bot_z)) for v in path_top]
        for k in range(len(path_top) - 1):
            q = [lo[k], lo[k + 1], path_top[k + 1], path_top[k]]
            f = bm.faces.new(q[::-1] if flip else q)
            f.material_index = 1
    wall([top[j][nx] for j in range(ny + 1)], side < 0)
    wall([top[0][i] for i in range(nx + 1)], side > 0)
    wall([top[ny][i] for i in range(nx + 1)], side < 0)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def boards():
    out = []
    for s in (-1, 1):
        out.append(SH.rbox_bm((PW + 0.0035, PH + 0.006, T_BOARD), (s * (PW + 0.0035) / 2 + s * 0.0012, 0.0,
                                                                     T_BOARD / 2), bev=0.0009, seg=3))
    # the spine's cloth hinge under the gutter
    out.append(SH.rbox_bm((0.010, PH + 0.006, 0.0016), (0.0, 0.0, 0.0008), bev=0.0006, seg=2))
    return out


def ribbon():
    """Out of the gutter at the tail, over the tail edge of the right block, down and off across the table."""
    pts = [Vector((0.0015, 0.06, page_z(0.0015) - 0.0004)), Vector((0.003, -0.02, page_z(0.003) - 0.0002)),
           Vector((0.006, -PH / 2 + 0.004, page_z(0.006) + 0.0002)), Vector((0.008, -PH / 2 - 0.004, 0.0040)),
           Vector((0.012, -PH / 2 - 0.016, 0.0006)), Vector((0.022, -PH / 2 - 0.050, 0.0003)),
           Vector((0.034, -PH / 2 - 0.074, 0.0003))]
    path = SH.resample(SH.rounded_path(pts, 0.006, 8), 0.0012)
    bm = bmesh.new()
    w = 0.0035
    rows = []
    for k, p in enumerate(path):
        a = path[min(k + 1, len(path) - 1)] - path[max(k - 1, 0)]
        side = a.cross(Vector((0, 0, 1))).normalized() * w
        rows.append((bm.verts.new(p - side), bm.verts.new(p + side)))
    for k in range(len(rows) - 1):
        bm.faces.new([rows[k][0], rows[k + 1][0], rows[k + 1][1], rows[k][1]])
    return bm


def pen(rest):
    """A capped fountain pen along local +X from its end finial; returns pieces per material."""
    out = {'lacquer': [], 'brass': []}
    body = [(0.0, 0.000), (0.0040, 0.000), (0.0055, 0.003), (0.0062, 0.010), (0.0064, 0.060), (0.0062, 0.072)]
    cap = [(0.0062, 0.072), (0.0068, 0.074), (0.0069, 0.124), (0.0066, 0.134), (0.0052, 0.140), (0.0, 0.142)]

    def lathe_x(prof, seg=96):
        bm = C.RH.lathe_points(prof, seg)
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(D(90), 3, 'Y'), verts=bm.verts)
        return bm
    out['lacquer'].append(lathe_x(body))
    out['lacquer'].append(lathe_x(cap))
    # brass: the end finial, the cap band, the clip ball and the clip
    out['brass'].append(lathe_x([(0.0, -0.0022), (0.0025, -0.0022), (0.0040, 0.0002), (0.0, 0.0004)], 64))
    out['brass'].append(lathe_x([(0.0069, 0.0745), (0.00705, 0.0750), (0.00705, 0.0795), (0.0069, 0.0800)], 128))
    out['brass'].append(lathe_x([(0.0, 0.1395), (0.0040, 0.1400), (0.0042, 0.1425), (0.0, 0.1440)], 64))
    clip = []
    for k in range(25):
        t = k / 24
        x = 0.084 + 0.052 * t
        z = 0.0076 + 0.0014 * math.sin(math.pi * min(t / 0.15, 1.0) / 2) - 0.0006 * t
        clip.append(Vector((x, 0.0, z)))
    path = SH.resample(clip, 0.001)
    cb = bmesh.new()
    for k, p in enumerate(path):
        hw = 0.0016 * (1.0 - 0.25 * (k / len(path)))
        for (dy, dz) in ((-hw, 0.0004), (hw, 0.0004), (hw, -0.0004), (-hw, -0.0004)):
            cb.verts.new(p + Vector((0, dy, dz)))
    cb.verts.ensure_lookup_table()
    n = len(path)
    for k in range(n - 1):
        for e in range(4):
            a, b = k * 4 + e, k * 4 + (e + 1) % 4
            cb.faces.new([cb.verts[a], cb.verts[b], cb.verts[b + 4], cb.verts[a + 4]])
    cb.faces.new([cb.verts[3], cb.verts[2], cb.verts[1], cb.verts[0]])
    cb.faces.new([cb.verts[(n - 1) * 4 + e] for e in range(4)])
    bmesh.ops.recalc_face_normals(cb, faces=cb.faces)
    out['brass'].append(cb)
    ball = RL.sphere_bm(0.0018, 32, 16)
    SH.xform(ball, (0.083 + 0.052, 0.0, 0.0072))
    out['brass'].append(ball)
    for k, lst in out.items():
        for bm in lst:
            bmesh.ops.transform(bm, matrix=rest, verts=bm.verts)
    return out


def pen_rest(p0, p1, r=0.0069):
    """Where a straight pen from p0 to p1 (x, y on the spread) comes to rest on the page surface: its axis height
    is the lowest line over the surface (plus its radius) along its length, so it lies on the two highest points."""
    n = 120
    prof = []
    for k in range(n + 1):
        t = k / n
        x = p0[0] + (p1[0] - p0[0]) * t
        y = p0[1] + (p1[1] - p0[1]) * t
        zs = page_z(x) if abs(y) < PH / 2 and abs(x) < PW else T_BOARD * 0.0
        prof.append((t, zs + r))
    best = None
    for kslope in range(-200, 201):
        b = kslope * 0.0001
        a = max(z - b * t for t, z in prof)
        score = a + b * 0.5
        if best is None or score < best[0]:
            best = (score, a, b)
    _, a, b = best
    L = math.hypot(p1[0] - p0[0], p1[1] - p0[1])
    z0, z1 = a, a + b
    d = Vector((p1[0] - p0[0], p1[1] - p0[1], z1 - z0)).normalized()
    yaw = math.atan2(d.y, d.x)
    pitch = math.asin(d.z)
    return (Matrix.Translation((p0[0], p0[1], z0)) @ Matrix.Rotation(yaw, 4, 'Z') @
            Matrix.Rotation(-pitch, 4, 'Y')), L


def build(opt):
    M = materials(opt['tex'])
    Cn = RL.coll('Notebook')
    Cp = RL.coll('Pen')
    Cb = RL.coll('Pen_Brass')
    yaw = D(opt['yaw'])
    root = RL.empty('Notebook', Cn, (0, 0, 0), (0, 0, yaw))
    for s, nm in ((-1, 'Left'), (1, 'Right')):
        RL.bm_obj(SH.smooth_crease(page_block(s), 40.0), f'Pages_{nm}', Cn, mats=[M['paper'], M['leaves']],
                  smooth=True, parent=root)
    SH.obj(boards(), 'Boards', Cn, M['cloth'], parent=root, crease=40.0)
    SH.obj(ribbon(), 'Ribbon', Cn, M['ribbon'], smooth=True, parent=root)
    rest, _ = pen_rest((0.030, -0.092), (0.150, -0.030))
    parts = pen(rest)
    SH.obj(parts['lacquer'], 'Pen_Body', Cp, M['lacquer'], parent=root, crease=40.0)
    SH.obj(parts['brass'], 'Pen_Brass', Cb, M['brass'], parent=root, crease=40.0)
    C.RH.shadow_catcher(0.0)
    rot = Matrix.Rotation(yaw, 3, 'Z')
    aim = rot @ Vector((0.045, -0.012, 0.010))
    both = RL.coll('Pen_All')
    for ob in list(Cp.objects) + list(Cb.objects):
        both.objects.link(ob)
    C.lights(opt, aim, 1.5, 'Pen_Brass', card_coll='Pen_All', key_at=(-0.30, 0.20, 0.50), key_radius=0.06)
    C.camera(opt, rot @ Vector((0.0, 0.0, 0.006)))
