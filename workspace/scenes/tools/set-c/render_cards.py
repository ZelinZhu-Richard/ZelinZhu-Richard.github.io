"""Cards hero (Flash): a fanned hand of five blank ruled index cards on the desk, the top one lifted.

    Blender -b --factory-startup -P workspace/scenes/tools/set-c/render_cards.py -- [--samples N] [--res WxH]

- Cards: five 127 x 76 mm (5 x 3 in) index cards of 0.28 mm card stock, fanned about a point near their near short
  edge like a hand held between finger and thumb, each a few tenths of a millimetre above the one below and bowed a
  hair, as card is. Each is ruled as index cards are, with no writing: a violet header rule 17 mm from the top edge
  and eight pale blue-violet rules every 6.35 mm below it, printed in an ink that thins a little along its length;
  a faint tooth in the stock, plain paper on the cut edges.
- The top card is lifted by its far end, curving gently from where its near end still rests on the hand; it throws
  a soft shadow across the cards below.
- Light: the Research hero's rig as it is (render_hero's camera height and distance, key, rim and card), the cards
  lying where the plates lay; the thin amber rim falls only on the lifted card's raised edge.
"""
import math
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

import common as K  # noqa: E402
import parts as P  # noqa: E402
from common import RL, D, MM  # noqa: E402

# render_hero's camera (az -62, el 47, 70 mm, f/11, AgX, exposure -0.3), a little further for the fan; `fan` turns
# the whole hand (deg, about the pivot), a0/da the first card's angle and the step between cards, `lift` the top
# card's raise (deg); px/py place the pivot (m, camera right / forward of the origin)
OPT = K.parse({'cam_az': -62.0, 'cam_el': 47.0, 'cam_dist': 0.52, 'lens': 70.0, 'fstop': 11.0, 'exposure': -0.3,
               'key': 1.0, 'rim': 1.0, 'scale': 1.15, 'tr': 0.0, 'tz': 0.0, 'tf': 0.0, 'fan': 0.0, 'a0': 6.0,
               'da': 14.0, 'lift': 17.0, 'px': -0.032, 'py': -0.040, 'paper': 0.54, 'sx': 0.0, 'sy': 0.0})

W, H, T = 127.0, 76.0, 0.28      # card (mm)
PIVOT = (9.0, -10.0)             # the point the hand turns about, card-local (mm from the near end's header corner)


def card_material(name, paper):
    """Matte index-card stock with its rules printed (from UV: U along the 127 mm side, V across, 0 at the near
    edge), a faint tooth, ink that thins a little along each rule."""
    m, nt, p, out = RL.new_mat(name)
    tc = RL.N(nt, 'ShaderNodeTexCoord', -1600, 0)
    sep = RL.N(nt, 'ShaderNodeSeparateXYZ', -1400, -300)
    RL.L(nt, tc.outputs['UV'], sep.inputs[0])
    u_mm = K.mmul(nt, sep.outputs['X'], W)
    t = RL.math_node(nt, 'SUBTRACT', H, K.mmul(nt, sep.outputs['Y'], H))      # mm down from the top edge
    # header rule
    head = RL.math_node(nt, 'LESS_THAN', RL.math_node(nt, 'ABSOLUTE', RL.math_node(nt, 'SUBTRACT', t, 17.0)), 0.20)
    # body rules every 6.35 mm below it, the last at 67.8 mm
    q = RL.math_node(nt, 'DIVIDE', RL.math_node(nt, 'SUBTRACT', t, 17.0), 6.35)
    dq = RL.math_node(nt, 'ABSOLUTE', RL.math_node(nt, 'SUBTRACT', q, RL.math_node(nt, 'ROUND', q)))
    rule = RL.math_node(nt, 'LESS_THAN', K.mmul(nt, dq, 6.35), 0.12)
    inside = K.mmul(nt, RL.math_node(nt, 'GREATER_THAN', t, 20.0), RL.math_node(nt, 'LESS_THAN', t, 70.0))
    rule = K.mmul(nt, rule, inside)
    # ink density: thins along the rule (a coarse noise in U), never quite gone
    ink = K.noise(nt, tc.outputs['Object'], 18.0, detail=2.0, y=-600)
    dens = K.madd(nt, ink, 0.35, 0.62)
    tooth = K.noise(nt, tc.outputs['Object'], 2600.0, detail=4.0, y=300)
    base = tuple(c * paper for c in (0.86, 0.85, 0.81))
    col = RL.mix_rgb(nt, tooth, tuple(c * 0.97 for c in base), base)
    col = RL.mix_rgb(nt, K.mmul(nt, rule, dens), col, (0.50 * paper, 0.55 * paper, 0.86 * paper), 'MIX')
    col = RL.mix_rgb(nt, K.mmul(nt, head, dens), col, (0.40 * paper, 0.26 * paper, 0.88 * paper), 'MIX')
    RL.L(nt, col, p.inputs['Base Color'])
    RL.L(nt, K.bump(nt, tooth, 0.05, 0.00005), p.inputs['Normal'])
    RL.set_p(nt, p, rough=0.62, spec=0.45, coat=0.08, coat_rough=0.3, sheen=0.2, sheen_rough=0.45)
    return m


def edge_material(name, paper):
    m, nt, p, out = RL.new_mat(name)
    RL.set_p(nt, p, rough=0.8, spec=0.3, sheen=0.3, sheen_rough=0.5)
    p.inputs['Base Color'].default_value = tuple(c * paper * 0.9 for c in (0.86, 0.85, 0.81)) + (1.0,)
    return m


def card_bm(bend=None, nu=96, nv=48, bow=0.12):
    """A card's top face as a grid (mm in, m out), UV 0..1; bend(x_mm) -> z_mm lifts it along its length."""
    bm = bmesh.new()
    uvl = bm.loops.layers.uv.new('UVMap')
    vs = []
    for j in range(nv + 1):
        row = []
        for i in range(nu + 1):
            x, y = W * i / nu, H * j / nv - H          # the header edge (v = 1) on the hand's turning side
            z = bow * math.sin(math.pi * i / nu) * math.sin(math.pi * j / nv)
            if bend:
                z += bend(x)
            row.append(bm.verts.new((x * MM, y * MM, z * MM)))
        vs.append(row)
    for j in range(nv):
        for i in range(nu):
            f = bm.faces.new([vs[j][i], vs[j][i + 1], vs[j + 1][i + 1], vs[j + 1][i]])
            for lp, (a, b) in zip(f.loops, ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))):
                lp[uvl].uv = (a / nu, b / nv)
    return bm


def build_card(name, C, M, bend, root, angle, z0):
    """A card turned `angle` about PIVOT, at height z0 (mm), under `root`."""
    ob = RL.bm_obj(card_bm(bend), name, C, smooth=True, mats=[M['face'], M['edge']], parent=root)
    sol = ob.modifiers.new('Card', 'SOLIDIFY')
    sol.thickness = T * MM
    sol.offset = -1.0
    sol.material_offset_rim = 1
    sol.use_rim = True
    px, py = PIVOT
    ob.matrix_parent_inverse = Matrix.Identity(4)
    ob.matrix_basis = (Matrix.Translation((0, 0, z0 * MM)) @ Matrix.Rotation(D(angle), 4, 'Z')
                       @ Matrix.Translation((-px * MM, -py * MM, 0.0)))
    return ob


def main():
    K.start(OPT)
    to_cam, fwd, right = K.RH.basis(OPT)
    M = {'face': card_material('Card_Face', OPT['paper']), 'edge': edge_material('Card_Edge', OPT['paper'])}
    CC = RL.coll('Cards')
    CL = RL.coll('Card_Lifted')
    # the hand's frame: X along camera-right, Y along camera-forward, turned by `fan`, pivot at (px, py)
    base = math.atan2(right.y, right.x) + D(OPT['fan'])
    pv = right * OPT['px'] + fwd * OPT['py']
    root = RL.empty('Hand', CC, (pv.x, pv.y, 0.0), (0, 0, base))
    gap = 0.34                 # mm between cards (stock plus the air a fanned hand keeps)
    for i in range(4):
        build_card(f'Card_{i + 1}', CC, M, None, root, OPT['a0'] + OPT['da'] * i, T + i * gap)
    # the top card: its near end on the hand, raised by its far end along a gentle curve (a card bends most near
    # where it is held down, so the rise starts slowly and straightens)
    lift = math.tan(D(OPT['lift']))
    x0 = 22.0

    def bend(x):
        if x <= x0:
            return 0.0
        L = W - x0
        t = (x - x0) / L
        return lift * L * t * t * (1.5 - 0.5 * t)      # level where it rests, steepest at the raised end

    top = build_card('Card_5', CL, M, bend, root, OPT['a0'] + OPT['da'] * 4, T + 4 * gap)
    # the rim, reaching under the raised card from behind, would bounce off its underside and tint the cards below
    # warm; the card still shadows them, but bounced light passes it by
    top.visible_diffuse = False
    K.catcher(0.0, size=0.8)
    target = Vector((0.0, 0.0, OPT['tz'])) - right * OPT['tr'] - fwd * OPT['tf']
    # the lights aim where render_hero's aimed: the middle of the stack
    focus = Vector((0.0, 0.0, 0.004))
    link = bpy.data.collections.new('Cards_Lit')
    link.children.link(CC)
    link.children.link(CL)
    K.lights(OPT, target, focus, OPT['scale'], link, rim_link=CL)
    cam = K.camera(OPT, target)
    K.shift(cam, OPT['sx'], OPT['sy'])
    K.render(OPT, 'cards')


if __name__ == '__main__':
    main()
