"""Blog hero: a stack of four closed cloth-bound books and a candle burning in a glass beside it.

    Blender -b --factory-startup -P workspace/scenes/tools/set-b/render_blog.py -- [--samples N] [--res WxH]

- Books: four hardbacks of different sizes, each a cloth cover (boards with a pressed hinge groove, a rounded
  spine, two blind-ruled bands across the spine, a blind-stamped panel on the boards; no lettering) round a cream
  page block (a rounded spine side, a matching concave fore-edge, fine sheet striations, squares of 3 mm). Spines
  and fore-edges alternate up the stack, which runs off the right edge of the frame.
- Candle: a thick-walled tumbler, the wax burnt down a third with a melt pool, a curled wick and a small flame. The
  flame is the picture's one amber thing; its own small warm light falls on the wax, the glass and the near books.
- Light: render_hero's key, rim and card (common.lights). The rim is lavender here, since amber is the flame's.
"""
import math
import os
import random
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

import common as K  # noqa: E402
from common import RL, D, MM  # noqa: E402

# camera as render_hero's (70 mm, f/11, AgX, exposure -0.3), lower and further for a stack; cx/cy place the candle
# (m left of and in front of the stack, in camera terms), tr/tf/tz the camera target
OPT = K.parse({'cam_az': -58.0, 'cam_el': 34.0, 'cam_dist': 0.70, 'lens': 70.0, 'fstop': 11.0, 'exposure': -0.3,
               'key': 1.0, 'rim': 1.0, 'flame': 1.0, 'flame_em': 0.17, 'yaw': 14.0, 'scale': 1.6, 'cx': 0.15, 'cy': 0.11,
               'tz': 0.035, 'tf': 0.0, 'tr': 0.095, 'strip': 0.6})

# (length along the spine, depth spine-to-fore-edge, thickness) in mm, cloth colour, fore-edge to the camera,
# yaw (deg), offset (mm) -- bottom first
BOOKS = [
    ((262.0, 182.0, 31.0), (0.085, 0.080, 0.130), False, -5.0, (-34.0, 8.0)),
    ((240.0, 166.0, 24.0), (0.150, 0.142, 0.145), True, 4.0, (-14.0, -8.0)),
    ((232.0, 158.0, 37.0), (0.255, 0.242, 0.225), False, -1.5, (4.0, 2.0)),
    ((214.0, 146.0, 21.0), (0.090, 0.086, 0.105), True, 7.0, (22.0, 9.0)),
]
BOARD = 2.4      # board thickness
SQUARE = 3.0     # board overhang beyond the page block


# ------------------------------------------------------------------------------------------------
# materials
# ------------------------------------------------------------------------------------------------

def cloth(name, color, seed):
    """Book cloth: a linen weave of crossing slubs (no regular grid, so no moire), worn paler on the edges, a
    blind-stamped panel ruled 11 mm in from the boards' edges and two blind bands across the spine."""
    m, nt, p, out = RL.new_mat(name)
    tc = RL.N(nt, 'ShaderNodeTexCoord', -1400, 0)
    obj = tc.outputs['Object']
    mpx = RL.N(nt, 'ShaderNodeMapping', -1200, 200, Vector=obj, Scale=(45.0, 1150.0, 1150.0))
    mpy = RL.N(nt, 'ShaderNodeMapping', -1200, 0, Vector=obj, Scale=(1150.0, 45.0, 1150.0))
    wx = K.noise(nt, mpx.outputs[0], 1.0, detail=4.0, rough=0.6, w=seed, dims='4D')
    wy = K.noise(nt, mpy.outputs[0], 1.0, detail=4.0, rough=0.6, w=seed + 3.0, dims='4D')
    weave = K.madd(nt, wx, 0.5, K.mmul(nt, wy, 0.5))
    broad = K.noise(nt, obj, 14.0, detail=3.0, w=seed, dims='4D')
    # worn edges: AO 'inside' finds convex edges and corners
    ao = RL.N(nt, 'ShaderNodeAmbientOcclusion', -900, 400, Distance=0.0015, p_inside=True)
    wear = RL.math_node(nt, 'POWER', RL.math_node(nt, 'SUBTRACT', 1.0, ao.outputs['AO']), 1.6)
    col = RL.mix_rgb(nt, K.madd(nt, weave, 0.75, K.mmul(nt, broad, 0.25)), tuple(c * 0.68 for c in color),
                     tuple(min(1.0, c * 1.28) for c in color))
    col = RL.mix_rgb(nt, K.mmul(nt, wear, 0.65), col, tuple(min(1.0, c * 1.7 + 0.03) for c in color))
    RL.L(nt, col, p.inputs['Base Color'])
    # blind-stamped rule: |distance to the panel rectangle| < 0.45 mm, on the boards (local x along the spine,
    # y from the spine; the rectangle is set per book through the object's custom properties via an attribute)
    sep = RL.N(nt, 'ShaderNodeSeparateXYZ', -1200, -400)
    RL.L(nt, obj, sep.inputs[0])
    attr_w = RL.N(nt, 'ShaderNodeAttribute', -1200, -600, p_attribute_type='OBJECT', p_attribute_name='panel_w')
    attr_d = RL.N(nt, 'ShaderNodeAttribute', -1200, -750, p_attribute_type='OBJECT', p_attribute_name='panel_d')
    inset = 0.011
    x, y = sep.outputs['X'], sep.outputs['Y']
    dx = RL.math_node(nt, 'ABSOLUTE', RL.math_node(nt, 'SUBTRACT', x, K.mmul(nt, attr_w.outputs['Fac'], 0.5)))
    dy = RL.math_node(nt, 'ABSOLUTE', RL.math_node(nt, 'SUBTRACT', y, K.madd(nt, attr_d.outputs['Fac'], 0.5, 0.004)))
    hx = RL.math_node(nt, 'SUBTRACT', K.mmul(nt, attr_w.outputs['Fac'], 0.5), inset)
    hy = RL.math_node(nt, 'SUBTRACT', K.mmul(nt, attr_d.outputs['Fac'], 0.5), inset - 0.002)
    ex = RL.math_node(nt, 'SUBTRACT', dx, hx)
    ey = RL.math_node(nt, 'SUBTRACT', dy, hy)
    rect = RL.math_node(nt, 'MAXIMUM', ex, ey)           # 0 on the rectangle, <0 inside
    rule = RL.math_node(nt, 'LESS_THAN', RL.math_node(nt, 'ABSOLUTE', rect), 0.00045)
    rule2 = RL.math_node(nt, 'LESS_THAN', RL.math_node(nt, 'ABSOLUTE', RL.math_node(nt, 'ADD', rect, 0.0022)),
                         0.00025)
    # two bands across the spine (y < 0.002), 26 mm in from each end
    on_spine = RL.math_node(nt, 'LESS_THAN', y, 0.0015)
    bx = RL.math_node(nt, 'ABSOLUTE', RL.math_node(nt, 'SUBTRACT', dx, RL.math_node(nt, 'SUBTRACT', K.mmul(
        nt, attr_w.outputs['Fac'], 0.5), 0.026)))
    band = K.mmul(nt, on_spine, RL.math_node(nt, 'MAXIMUM', RL.math_node(nt, 'LESS_THAN', bx, 0.0006),
                                            RL.math_node(nt, 'LESS_THAN', RL.math_node(
                                                nt, 'ABSOLUTE', RL.math_node(nt, 'SUBTRACT', bx, 0.0042)), 0.0004)))
    groove = RL.math_node(nt, 'MAXIMUM', K.mmul(nt, RL.math_node(nt, 'GREATER_THAN', y, 0.003),
                                               RL.math_node(nt, 'MAXIMUM', rule, rule2)), band)
    col = RL.mix_rgb(nt, K.mmul(nt, groove, 0.45), col, tuple(c * 0.45 for c in color))
    RL.L(nt, col, p.inputs['Base Color'])
    h = K.madd(nt, weave, 0.5, K.mmul(nt, groove, -1.0))
    RL.L(nt, K.bump(nt, h, 0.9, 0.0005), p.inputs['Normal'])
    rough = K.madd(nt, weave, 0.12, 0.70)
    RL.set_p(nt, p, rough=rough, spec=0.35, sheen=0.45, sheen_rough=0.35, sheen_tint=(0.9, 0.9, 1.0))
    return m


def pages(name):
    """Cream text paper seen edge-on: fine striations of the sheets (along x and y, varying in z), a little dust
    toward the top block, slightly glossy where the edge was trimmed smooth."""
    m, nt, p, out = RL.new_mat(name)
    tc = RL.N(nt, 'ShaderNodeTexCoord', -1400, 0)
    mp = RL.N(nt, 'ShaderNodeMapping', -1200, 0, Vector=tc.outputs['Object'], Scale=(14.0, 14.0, 1100.0))
    st = K.noise(nt, mp.outputs[0], 1.0, detail=5.0, rough=0.7)
    mp2 = RL.N(nt, 'ShaderNodeMapping', -1200, 250, Vector=tc.outputs['Object'], Scale=(3.0, 3.0, 420.0))
    st2 = K.noise(nt, mp2.outputs[0], 1.0, detail=2.0, rough=0.5, y=250)
    tone = K.madd(nt, st, 0.6, K.mmul(nt, st2, 0.4))
    col = RL.mix_rgb(nt, tone, (0.34, 0.32, 0.28), (0.58, 0.55, 0.49))
    RL.L(nt, col, p.inputs['Base Color'])
    RL.L(nt, K.bump(nt, tone, 0.6, 0.0003), p.inputs['Normal'])
    RL.set_p(nt, p, rough=0.62, spec=0.4, sheen=0.2, sheen_rough=0.5)
    return m


def tumbler_glass(name):
    m = RL.principled(name, (0.93, 0.93, 0.98), rough=0.012, trans=1.0, ior=1.5, spec=0.5)
    return m


def wax(name):
    m, nt, p, out = RL.new_mat(name)
    tc = RL.N(nt, 'ShaderNodeTexCoord', -1200, 0)
    nz = K.noise(nt, tc.outputs['Object'], 260.0, detail=3.0)
    RL.L(nt, RL.mix_rgb(nt, nz, (0.29, 0.27, 0.25), (0.33, 0.31, 0.28)), p.inputs['Base Color'])
    RL.L(nt, K.bump(nt, nz, 0.15, 0.0003), p.inputs['Normal'])
    RL.set_p(nt, p, rough=0.42, spec=0.4, sss=0.6, sss_radius=(0.003, 0.0018, 0.001), sss_scale=1.0)
    return m


def melt(name):
    return RL.principled(name, (0.45, 0.40, 0.34), rough=0.03, spec=0.6, sss=1.0, sss_radius=(0.01, 0.006, 0.003),
                         coat=1.0, coat_rough=0.01)


def flame(name, strength):
    """Teardrop flame: amber body, paler near the core, a faint blue root; transparent at its silhouette."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        if n.bl_idname != 'ShaderNodeOutputMaterial':
            nt.nodes.remove(n)
    out = nt.nodes['Material Output']
    tc = RL.N(nt, 'ShaderNodeTexCoord', -1200, 0)
    sep = RL.N(nt, 'ShaderNodeSeparateXYZ', -1000, 0)
    RL.L(nt, tc.outputs['Generated'], sep.inputs[0])
    z = sep.outputs['Z']
    col = RL.ramp(nt, z, [(0.0, (0.10, 0.12, 0.55)), (0.16, (0.90, 0.30, 0.05)), (0.34, (1.0, 0.52, 0.14)),
                          (0.68, (1.0, 0.42, 0.09)), (1.0, (0.85, 0.24, 0.03))])
    lw = RL.N(nt, 'ShaderNodeLayerWeight', -1000, 300, Blend=0.5)
    face = RL.math_node(nt, 'POWER', RL.math_node(nt, 'SUBTRACT', 1.0, lw.outputs['Facing']), 0.9)
    root = RL.math_node(nt, 'MAXIMUM', RL.math_node(nt, 'GREATER_THAN', z, 0.16), 0.35)
    em = RL.N(nt, 'ShaderNodeEmission', -400, -100, Strength=strength)
    RL.L(nt, col, em.inputs['Color'])
    tr = RL.N(nt, 'ShaderNodeBsdfTransparent', -400, 100)
    mx = RL.N(nt, 'ShaderNodeMixShader', -100, 0)
    RL.L(nt, K.mmul(nt, face, root), mx.inputs[0])
    RL.L(nt, tr.outputs[0], mx.inputs[1])
    RL.L(nt, em.outputs[0], mx.inputs[2])
    RL.L(nt, mx.outputs[0], out.inputs['Surface'])
    return m


# ------------------------------------------------------------------------------------------------
# geometry
# ------------------------------------------------------------------------------------------------

def extrude(section, x0, x1, mat_index=0):
    """A closed (y, z) polygon swept along x from x0 to x1, capped."""
    bm = bmesh.new()
    a = [bm.verts.new((x0, y, z)) for y, z in section]
    b = [bm.verts.new((x1, y, z)) for y, z in section]
    n = len(section)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new([a[i], a[j], b[j], b[i]])
    bm.faces.new(list(reversed(a)))
    bm.faces.new(b)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.material_index = mat_index
    return bm


def cover_section(Dc, T, t, bulge, n_arc=20):
    """The case's C-shaped cross-section: two boards joined by a rounded spine; a hinge groove pressed into both
    boards 7 mm from the spine. y from the spine (y < 0 is the spine's bulge), z up."""
    s0, g, gd = 2.0, 7.5, 0.7
    outer_top = [(Dc, T), (g + 1.6, T), (g, T - gd), (g - 1.6, T), (s0, T)]
    arc_o = []
    for k in range(1, n_arc):
        ph = math.pi * k / n_arc
        arc_o.append((s0 - (s0 + bulge) * math.sin(ph), T / 2 + T / 2 * math.cos(ph)))
    outer_bot = [(s0, 0.0), (g - 1.6, 0.0), (g, gd), (g + 1.6, 0.0), (Dc, 0.0)]
    inner_bot = [(Dc, t), (s0 + 0.6, t)]
    arc_i = []
    for k in range(n_arc - 1, 0, -1):
        ph = math.pi * k / n_arc
        arc_i.append((s0 + 0.6 - (s0 + 0.6 + bulge - t * 0.8) * math.sin(ph), T / 2 + (T / 2 - t) * math.cos(ph)))
    inner_top = [(s0 + 0.6, T - t), (Dc, T - t)]
    pts = outer_top + arc_o + outer_bot + inner_bot + arc_i + inner_top
    return [(y * MM, z * MM) for y, z in pts]


def block_section(Dp, z0, z1, y0, bulge, concave, n=16):
    """The page block: spine side rounded to follow the case, fore-edge concave to match."""
    T = z1 - z0
    fore = []
    for k in range(n + 1):
        u = k / n                                    # 0 at the top
        z = z1 - T * u
        fore.append((Dp - concave * math.sin(math.pi * u), z))
    spine = []
    for k in range(n + 1):
        u = k / n                                    # 0 at the bottom
        z = z0 + T * u
        spine.append((y0 - bulge * math.sin(math.pi * u), z))
    return [(y * MM, z * MM) for y, z in fore + spine]


def build_book(i, spec, M, C, z_base, rng):
    (W, Dd, T), color, fore_front, yaw, off = spec
    t = BOARD
    bulge = T * 0.16
    name = f'Book_{i + 1}'
    root = RL.empty(name, C)
    cov = RL.bm_obj(extrude(cover_section(Dd, T, t, bulge), 0.0, W * MM), f'{name}_Case', C,
                    M[f'cloth_{i}'], smooth=False, parent=root)
    cov.data.shade_smooth()
    cov.data.set_sharp_from_angle(angle=D(40))
    RL.bevel(cov, 0.45 * MM, segments=2, angle=40)
    cov['panel_w'] = W * MM
    cov['panel_d'] = (Dd - 4.0) * MM
    blk = RL.bm_obj(extrude(block_section(Dd - SQUARE, t + 0.15, T - t - 0.15, 2.6, bulge * 0.82, bulge * 0.7),
                            SQUARE * MM, (W - SQUARE) * MM), f'{name}_Pages', C, M['pages'], smooth=False,
                    parent=root)
    blk.data.shade_smooth()
    blk.data.set_sharp_from_angle(angle=D(40))
    RL.bevel(blk, 0.25 * MM, segments=2, angle=40)
    # local origin at the book's centre on its underside, so yaw and the 180-degree turn act about the middle
    cx, cy = W * MM / 2, Dd * MM / 2
    for ob in (cov, blk):
        ob.location = (-cx, -cy, 0.0)
    turn = math.pi if fore_front else 0.0
    root.location = (off[0] * MM, off[1] * MM, z_base)
    root.rotation_euler = (0.0, 0.0, D(yaw) + turn)
    return root, T * MM


def build_books(M):
    C = RL.coll('Books')
    rng = random.Random(5)
    z = 0.0
    roots = []
    for i, spec in enumerate(BOOKS):
        r, h = build_book(i, spec, M, C, z, rng)
        roots.append(r)
        z += h + 0.05 * MM
    return C, z


def build_candle(M, loc):
    C = RL.coll('Candle')
    root = RL.empty('Candle', C, loc)
    R, H, wall, base = 37.0, 78.0, 2.8, 8.0
    # tumbler: a thick base, a softly rounded heel and rim, a gentle taper; only the rim's top and the heel are
    # creased, the walls stay one smooth surface (no faceted refractions)
    outer = [(0.0, 0.0), (R - 4.0, 0.0)]
    for k in range(1, 7):
        a = math.pi / 2 * k / 6
        outer.append((R - 4.0 + 4.0 * math.sin(a), 4.0 - 4.0 * math.cos(a)))
    outer += [(R + 0.4, 30.0), (R + 0.8, H - 1.2)]
    for k in range(1, 6):
        a = math.pi * k / 6
        outer.append((R + 0.8 - wall / 2 + wall / 2 * math.cos(a), H - 1.2 + 1.2 * math.sin(a)))
    inner = [(R + 0.8 - wall, H - 1.2), (R + 0.4 - wall, 30.0), (R - wall, base + 4.0)]
    for k in range(1, 6):
        a = math.pi / 2 * k / 6
        inner.append((R - wall - 4.0 + 4.0 * math.cos(a), base + 4.0 - 4.0 * math.sin(a)))
    inner += [(R - wall - 6.0, base), (0.0, base + 0.8)]
    prof = [(r * MM, z * MM) for r, z in outer + inner]
    g = RL.bm_obj(K.lathe_points(prof, 256, crease=60.0), 'Candle_Glass', C, M['glass'], smooth=True,
                  parent=root)
    g.visible_shadow = False
    # wax burnt down to 52 mm: a slight cone toward the wick, a liquid pool 24 mm across, a raised rim of
    # unburnt wax against the glass
    wr = R - wall - 0.15
    wtop = 50.0
    wprof = [(0.0, base + 0.7), (wr - 2.0, base + 0.5), (wr, base + 3.0), (wr - 0.1, wtop + 1.6),
             (wr - 1.4, wtop + 2.2), (wr - 4.0, wtop + 1.2), (13.0, wtop + 0.1), (0.0, wtop - 0.6)]
    RL.bm_obj(K.lathe_points([(r * MM, z * MM) for r, z in wprof], 96, crease=50.0), 'Candle_Wax', C, M['wax'],
              smooth=True, parent=root)
    pool = [(0.0, wtop - 0.45), (12.6, wtop + 0.12), (12.8, wtop + 0.05), (0.0, wtop - 0.5)]
    RL.bm_obj(RL.lathe_bm([(r * MM, z * MM) for r, z in pool], 64, close_bottom=False, close_top=False),
              'Candle_Pool', C, M['melt'], smooth=True, parent=root)
    # wick: a short curled black thread, its tip glowing
    pts = [Vector((0, 0, (wtop - 1.0) * MM)), Vector((0.2 * MM, 0, (wtop + 3.0) * MM)),
           Vector((0.9 * MM, 0.2 * MM, (wtop + 6.0) * MM)), Vector((1.9 * MM, 0.3 * MM, (wtop + 7.6) * MM))]
    RL.tube('Candle_Wick', C, pts, 0.55 * MM, M['wick'], sides=8, parent=root)
    RL.sphere('Candle_Wick_Ember', C, 0.6 * MM, tuple(pts[-1]), M['ember'], seg=8, rings=6, parent=root)
    # flame: a teardrop lathe, 9 mm across, 27 mm tall, leaning a hair
    fz0 = wtop + 3.0
    fprof = []
    for k in range(25):
        u = k / 24
        r = 4.6 * math.sin(math.pi * min(1.0, u * 1.35) ** 0.75) ** 1.2 * (1 - u) ** 0.55 if u < 1 else 0.0
        fprof.append((max(r, 0.0) * MM, (fz0 + 27.0 * u) * MM))
    fprof[0] = (0.0, fz0 * MM)
    fprof[-1] = (0.0, (fz0 + 27.0) * MM)
    fl = RL.bm_obj(RL.lathe_bm(fprof, 48), 'Candle_Flame', C, M['flame'], smooth=True, parent=root,
                   loc=(0.6 * MM, 0.1 * MM, 0.0), rot=(0.0, D(2.0), 0.0))
    fl.visible_shadow = False
    fl.visible_diffuse = False
    fl.visible_glossy = False          # no second, mirrored flame on the far wall of the glass
    lc = RL.coll('Flame_Light')
    RL.light('Flame_Light', lc, 'POINT', (0.8 * MM, 0.1 * MM, (fz0 + 8.0) * MM), energy=0.015 * OPT['flame'],
             color=(1.0, 0.50, 0.17), radius=5.0 * MM, parent=root, glossy=False)
    return C


def materials():
    M = {}
    for i, spec in enumerate(BOOKS):
        M[f'cloth_{i}'] = cloth(f'Cloth_{i + 1}', spec[1], 2.0 + i * 5.0)
    M['pages'] = pages('Page_Block')
    M['glass'] = tumbler_glass('Tumbler_Glass')
    M['wax'] = wax('Candle_Wax')
    M['melt'] = melt('Candle_Melt')
    M['wick'] = RL.principled('Wick', (0.012, 0.010, 0.010), rough=0.8)
    M['ember'] = RL.emission('Wick_Ember', (1.0, 0.35, 0.08), 6.0)
    M['flame'] = flame('Flame', 16.0 * OPT['flame_em'])
    return M


def main():
    K.start(OPT)
    M = materials()
    books, top = build_books(M)
    stack = RL.empty('Stack', RL.coll('Books'))
    for ob in books.objects:
        if ob.parent is None and ob is not stack:
            ob.parent = stack
    s = OPT['scale']
    to_cam, fwd, right = K.RH.basis(OPT)
    # the stack turned so its long axis runs off to the right, receding a little
    stack.rotation_euler = (0, 0, D(OPT['yaw']))
    # candle: in front of the stack and to its left
    cpos = -right * OPT['cx'] - fwd * OPT['cy']
    candle = build_candle(M, (cpos.x, cpos.y, 0.0))
    K.catcher(0.0)
    target = Vector((0.0, 0.0, OPT['tz'])) - right * OPT['tr'] - fwd * OPT['tf']
    focus = Vector((cpos.x, cpos.y, 0.0)).lerp(Vector((0, 0, top * 0.6)), 0.6)
    # the rim and the card light the books and the candle (a light-linking set outside the scene)
    link = bpy.data.collections.new('Blog_Rim_Lit')
    link.children.link(books)
    link.children.link(candle)
    K.lights(OPT, target, focus, s, link, rim_color=K.LAVENDER_RIM, rim=0.8)
    # two tall strips behind the candle, seen only in its glass: the walls read as glass, edge-lit, on the night
    cc = Vector((cpos.x, cpos.y, 0.045))
    for side in (-1, 1):
        sp = cc + fwd * 0.22 + right * side * 0.16 + Vector((0, 0, 0.05))
        st = RL.light(f'Glass_Strip_{side}', RL.coll('Lights'), 'AREA', sp, rot=RL.look_at_rot(sp, cc),
                      energy=OPT['strip'], color=K.VIOLET_CARD, size=0.025, size_y=0.30, diffuse=False)
        st.light_linking.receiver_collection = candle
    K.camera(OPT, target)
    K.render(OPT, 'blog')


if __name__ == '__main__':
    main()
