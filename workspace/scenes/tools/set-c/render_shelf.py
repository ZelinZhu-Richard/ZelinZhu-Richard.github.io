"""Shelf hero (the GitHub stars pages): one bay of the room's bookshelf, two shelves of plain-spined books, one warm
shelf light and a small sphere.

    Blender -b --factory-startup -P workspace/scenes/tools/set-c/render_shelf.py -- [--samples N] [--res WxH]

The back wall's bookshelves (ROOM.md; room_parts_b.build_shelves: walnut bays with warm strip lights) rebuilt for one
bay at hero detail, seen from the front left so the shelves run off the right edge:
- Bay: walnut uprights, three boards with softened front edges, a dark back panel.
- Books: the Blog hero's cloth-bound books (render_blog.build_book and its cloth and page-edge shaders, loaded
  read-only): rounded spines with two blind bands each, no lettering, in the page's muted indigo, slate, plum, linen
  and charcoal; standing in a row on the upper shelf, and on the lower one a short stack lying flat and a row beyond
  it. Sizes, depths and set-backs are seeded, so a rerun gives the same shelf.
- Light: one warm strip light under the top board (an aluminium channel with a frosted diffuser) washing the upper
  row's tops: the picture's one amber thing. render_hero's key and card as everywhere, the key set well in front
  so it reaches the spines; the rim is lavender here. Seen nearly square-on, level with the upper shelf, so the
  left upright stands at the picture's middle and the bay runs off the right edge.
- Ornament: a 56 mm glazed sphere on a turned walnut ring, on the lower shelf's stack.
"""
import math
import os
import random
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

import common as K  # noqa: E402
import parts as P  # noqa: E402
from common import RL, RM, D, MM  # noqa: E402

# camera as render_hero's (70 mm, f/11, AgX, exposure -0.3), level with the upper shelf and further back for a bay;
# `turn` swings the shelf's run from square-on away into the right (deg); tr/tz/tf place the aim point; `led` is
# the shelf light's power (W per metre of strip)
OPT = K.parse({'cam_az': -62.0, 'cam_el': 8.0, 'cam_dist': 2.0, 'lens': 70.0, 'fstop': 11.0, 'exposure': -0.3,
               'key': 1.0, 'rim': 1.0, 'scale': 3.4, 'tr': 0.33, 'tz': 0.42, 'tf': 0.0, 'turn': 11.0, 'kf': -0.90,
               'led': 1.8, 'glow': 0.7, 'strip': 2.0, 'sx': 0.0, 'sy': 0.0, 'fx': -0.15})

TH = 24.0                       # board thickness (mm)
DEPTH = 300.0                   # board depth, front edge at y = 0, back panel at y = DEPTH
LEVELS = (0.0, 348.0, 696.0)    # board tops: lower, middle, top
X_LEFT = -400.0                 # the left upright's inner face
X_RIGHT = 600.0                 # the right upright's inner face (in the frame's right fade)

PALETTE = [(0.085, 0.080, 0.130), (0.150, 0.142, 0.145), (0.255, 0.242, 0.225), (0.090, 0.086, 0.105),
           (0.120, 0.095, 0.150), (0.060, 0.068, 0.100), (0.200, 0.195, 0.215), (0.045, 0.045, 0.054)]


def build_bay(M, C, root):
    for k, z in enumerate(LEVELS):
        P.rbox(f'Shelf_Board_{k}', C, (X_RIGHT - X_LEFT + 2 * TH, DEPTH, TH),
                    ((X_LEFT + X_RIGHT) / 2, DEPTH / 2, z - TH / 2), M['wood'], 2.2, seg=3, parent=root)
    for side, xe in (('L', X_LEFT - TH / 2), ('R', X_RIGHT + TH / 2)):
        P.rbox(f'Shelf_Upright_{side}', C, (TH, DEPTH, LEVELS[-1] + 2 * TH + 40.0),
               (xe, DEPTH / 2, (LEVELS[-1] - 40.0) / 2), M['wood'], 2.2, seg=3, parent=root)
    P.rbox('Shelf_Back', C, (X_RIGHT - X_LEFT + 2 * TH, 12.0, LEVELS[-1] + 2 * TH + 40.0),
           ((X_LEFT + X_RIGHT) / 2, DEPTH + 6.0, (LEVELS[-1] - 40.0) / 2), M['back'], 1.0, seg=2, parent=root)


def build_light(M, C, root):
    """An aluminium channel under the top board near its front edge, a frosted diffuser in it; an area light just
    below the diffuser does the lighting (the channel and diffuser cast no shadow of their own)."""
    z = LEVELS[2] - TH
    y = 32.0
    L = X_RIGHT - X_LEFT
    xc = (X_LEFT + X_RIGHT) / 2
    ch = P.rbox('Light_Channel', C, (L, 16.0, 8.0), (xc, y, z - 4.0), M['alu'], 0.8, seg=2, parent=root)
    ch.visible_shadow = False
    df = P.rbox('Light_Diffuser', C, (L - 4.0, 11.0, 2.4), (xc, y, z - 8.6), M['diffuser'], 1.0, seg=3, parent=root)
    df.visible_shadow = False
    lt = RL.light('Shelf_Light', C, 'AREA', ((xc * MM), y * MM, (z - 10.5) * MM), energy=OPT['led'] * L * MM,
                  color=K.AMBER, size=L * MM, size_y=0.010, parent=root)
    lt.rotation_euler = (D(-14), 0, 0)      # tipped a little towards the books, away from the front edge
    return lt


def upright(M, C, root, i, spec, x, z_base, setback, lean=0.0, blog=None):
    """A blog book stood on its tail, spine to the front: occupies [x, x + T] along the shelf; `lean` (deg) tips it
    about its lower right (positive, to the left) or lower left (negative) corner."""
    (W, Dd, T), color = spec
    r, _ = blog.build_book(i, ((W, Dd, T), color, False, 0.0, (0.0, 0.0)), M, C, 0.0, None)
    # local: x along the spine (centred), y spine (-Dd/2) to fore-edge, z thickness 0..T; stood up: x -> +Z,
    # y -> +Y (back), z -> -X
    base = Matrix.Rotation(D(-90), 4, 'Y')
    loc = Vector(((x + T) * MM, (setback + Dd / 2) * MM, (z_base + W / 2) * MM))
    m = Matrix.Translation(loc) @ base
    if lean:
        px = (x + T) * MM if lean > 0 else x * MM
        piv = Vector((px, 0.0, z_base * MM))
        m = Matrix.Translation(piv) @ Matrix.Rotation(D(-lean), 4, 'Y') @ Matrix.Translation(-piv) @ m
    r.parent = root
    r.matrix_basis = m
    return r


def lying(M, C, root, i, spec, xc, z_base, setback, yaw=0.0, blog=None):
    (W, Dd, T), color = spec
    r, _ = blog.build_book(i, ((W, Dd, T), color, False, 0.0, (0.0, 0.0)), M, C, 0.0, None)
    r.parent = root
    r.matrix_basis = (Matrix.Translation((xc * MM, (setback + Dd / 2) * MM, z_base * MM)) @
                      Matrix.Rotation(D(yaw), 4, 'Z'))
    return r


def book_spec(rng, hmax):
    W = rng.uniform(205.0, min(hmax, 292.0))
    Dd = rng.uniform(0.60, 0.74) * W
    T = rng.choice((17.0, 20.0, 24.0, 28.0, 31.0, 36.0, 42.0, 47.0)) * rng.uniform(0.92, 1.08)
    return (W, Dd, T)


def build_books(M, C, root, blog):
    rng = random.Random(13)
    n = 0
    clear = LEVELS[1] - TH - LEVELS[0]

    def cloth():
        nonlocal n
        c = PALETTE[rng.randrange(len(PALETTE))]
        M[f'cloth_{n}'] = M['cloths'][PALETTE.index(c)]
        n += 1
        return n - 1, c

    # upper shelf: a row from the left upright, running off to the right under the light
    x = X_LEFT + 3.0
    while x < X_RIGHT - 60.0:
        i, c = cloth()
        spec = book_spec(rng, clear - 30.0)
        upright(M, C, root, i, (spec, c), x, LEVELS[1], rng.uniform(6.0, 22.0), blog=blog)
        x += spec[2] + rng.uniform(0.2, 1.2)
    # lower shelf: a stack of three lying flat against the left upright, a leaning book, then a row
    z = LEVELS[0]
    for k, (W, Dd, T) in enumerate(((268.0, 186.0, 34.0), (248.0, 172.0, 27.0), (232.0, 160.0, 38.0))):
        i, c = cloth()
        lying(M, C, root, i, ((W, Dd, T), c), X_LEFT + 6.0 + W / 2 + k * 5.0, z, 14.0 + k * 4.0,
              yaw=(-2.0, 3.0, -1.0)[k], blog=blog)
        z += T + 0.05
    x = X_LEFT + 300.0
    i, c = cloth()
    spec = (262.0, 178.0, 30.0)
    upright(M, C, root, i, (spec, c), x, LEVELS[0], 16.0, blog=blog)
    x += 30.0 + 0.8
    while x < X_RIGHT - 60.0:
        i, c = cloth()
        spec = book_spec(rng, clear - 26.0)
        upright(M, C, root, i, (spec, c), x, LEVELS[0], rng.uniform(6.0, 22.0), blog=blog)
        x += spec[2] + rng.uniform(0.2, 1.2)
    return n


def build_sphere(M, C, root):
    # on the lower shelf's stack of three, in the key's cool light, clear of the warm strip above
    x, y, z = X_LEFT + 128.0, 96.0, LEVELS[0] + 34.0 + 27.0 + 38.0 + 0.15
    P.lathe_obj('Sphere_Ring', C, [(0.0, 0.0), (19.0, 0.0), (21.0, 1.2), (21.0, 5.0), (18.5, 8.5), (14.0, 9.4),
                                   (0.0, 9.4)], M['wood'], seg=96, loc=(x * MM, y * MM, z * MM), parent=root)
    RL.sphere('Sphere', C, 28.0 * MM, (x * MM, y * MM, (z + 6.0 + 28.0) * MM), M['glaze'], seg=128, rings=64,
              parent=root)


def glaze(name):
    """A plain glazed sphere: pale grey-lavender stoneware under a satin glaze, a faint mottling."""
    m, nt, p, out = RL.new_mat(name)
    tc = RL.N(nt, 'ShaderNodeTexCoord', -1200, 0)
    nz = K.noise(nt, tc.outputs['Object'], 140.0, detail=3.0)
    RL.L(nt, RL.mix_rgb(nt, nz, (0.27, 0.265, 0.30), (0.31, 0.30, 0.34)), p.inputs['Base Color'])
    RL.set_p(nt, p, rough=0.38, spec=0.5, coat=0.7, coat_rough=0.12)
    return m


def main():
    K.start(OPT)
    blog = P.blog()
    M = {
        'wood': RM.wood('Shelf_Walnut', (0.048, 0.030, 0.020), (0.110, 0.068, 0.042), rough=0.40, scale=1.0,
                        coat=0.25),
        'back': RM.wood('Shelf_Back', (0.014, 0.010, 0.010), (0.030, 0.021, 0.017), rough=0.6, scale=0.6, coat=0.0),
        'alu': P.metal('Light_Alu', (0.40, 0.40, 0.43), rough=0.32, blast=0.1),
        'diffuser': RL.emission('Light_Diffuser', K.AMBER, OPT['glow']),
        'glaze': glaze('Sphere_Glaze'),
        'pages': blog.pages('Page_Block'),
        'cloths': [blog.cloth(f'Cloth_{k}', c, 2.0 + 5.0 * k) for k, c in enumerate(PALETTE)],
    }
    CS = RL.coll('Shelf')
    CB = RL.coll('Books')
    CO = RL.coll('Ornament')
    CLT = RL.coll('Shelf_Light')
    to_cam, fwd, right = K.RH.basis(OPT)
    t = D(OPT['turn'])
    xdir = right * math.cos(t) + fwd * math.sin(t)
    root = RL.empty('Bay', CS, (0, 0, 0), (0, 0, math.atan2(xdir.y, xdir.x)))
    build_bay(M, CS, root)
    build_light(M, CLT, root)
    nb = build_books(M, CB, root, blog)
    build_sphere(M, CO, root)
    print(f'{nb} books')
    target = Vector((0.0, 0.0, OPT['tz'])) - right * OPT['tr'] - fwd * OPT['tf']
    bpy.context.view_layer.update()
    focus = root.matrix_world @ Vector((OPT['fx'], 0.10, 0.36))
    link = bpy.data.collections.new('Shelf_Lit')
    for c in (CS, CB, CO):
        link.children.link(c)
    K.lights(OPT, target, focus, OPT['scale'], link, rim_color=K.LAVENDER_RIM, key_fwd=OPT['kf'])
    sp = bpy.data.collections.new('Sphere_Lit')
    sp.children.link(CO)
    K.strips(OPT, focus, sp, [(-55.0, 0.9, 0.2, 0.15, 0.9, OPT['strip']),
                              (115.0, 1.0, 0.3, 0.10, 0.9, OPT['strip'] * 0.6)])
    cam = K.camera(OPT, target)
    K.shift(cam, OPT['sx'], OPT['sy'])
    K.render(OPT, 'shelf')


if __name__ == '__main__':
    main()
