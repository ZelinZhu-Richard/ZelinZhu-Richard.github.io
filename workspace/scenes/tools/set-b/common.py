"""Shared set-up for the set-B hero renders (blog, daily, skills, colophon, lost), run inside Blender.

The look is the Research hero's: this module imports workspace/scenes/tools/render_hero.py read-only and uses its
render settings (Cycles, 2048 non-adaptive samples, OIDN, AgX Medium High Contrast, film transparent, 16-bit RGBA),
its dim indigo world, its camera and its shadow catcher. The lights are render_hero's three lights, placed by the
same rule (a cool violet-blue key spot from the upper left aimed at the object, a thin rim strip behind on the right,
a soft violet card seen only in reflections), with every offset scaled by `scale` and every energy by scale**2, so a
scene built at a different size receives the same light. The rim is amber only where the page's one amber thing is
lit by it (`rim_color`), and light-linked to one collection.

Each scene script builds its object, then calls render(opt, key) which writes <out>/<key>-raw.png (16-bit RGBA)
and <out>/<key>-raw.npy (float16, top row first) for finish_b.py.
"""
import math
import os
import sys
import time

sys.dont_write_bytecode = True
SETB = os.path.dirname(os.path.abspath(__file__))
TOOLS = os.path.dirname(SETB)
SCENES = os.path.dirname(TOOLS)
WORKSPACE = os.path.dirname(SCENES)
ROOM = os.path.join(WORKSPACE, 'home', 'assets-src', 'room')
for p in (SETB, TOOLS, ROOM):
    if p not in sys.path:
        sys.path.insert(0, p)

import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

import render_hero as RH  # noqa: E402  (read-only: its functions, not its main())
import room_lib as RL  # noqa: E402
import room_materials as RM  # noqa: E402,F401  (re-exported for the scene scripts)

D = math.radians
MM = 0.001
AMBER = (1.0, 0.50, 0.17)          # render_hero's rim colour
VIOLET_KEY = (0.42, 0.37, 1.0)     # render_hero's key colour
VIOLET_CARD = (0.40, 0.34, 1.0)
LAVENDER_RIM = (0.62, 0.56, 1.0)   # the rim where amber is spent elsewhere (or nowhere)
DEV = os.path.join(WORKSPACE, 'home', '_dev', 'scenes', 'set-b')


def parse(defaults):
    """--name value pairs after '--'; types follow the defaults."""
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    opt = dict(defaults)
    opt.setdefault('out', DEV)
    opt.setdefault('samples', 2048)
    opt.setdefault('res', '1800x1500')
    i = 0
    while i < len(a):
        k = a[i][2:]
        if k in opt and i + 1 < len(a):
            t = type(opt[k])
            v = a[i + 1]
            opt[k] = t(float(v)) if t in (int, float) else v
            i += 1
        i += 1
    return opt


def start(opt):
    os.makedirs(opt['out'], exist_ok=True)
    RL.reset_scene()
    RL._COLLS.clear()
    RH.setup_render(opt)
    if opt.get('seed_cycles') is not None:
        bpy.context.scene.cycles.seed = int(opt['seed_cycles'])
    RH.setup_world()


def lights(opt, target, focus, scale, link, rim_color=AMBER, rim=1.0, key=1.0, card=1.0, key_spot=34.0,
           rim_link=None, key_fwd=0.26):
    """render_hero.build_lights, scaled. `link`: the collection the rim and card light; `rim_link` overrides the
    rim's (e.g. only the brass). `key_fwd` is how far beyond the object the key stands (render_hero: 0.26, right
    for things lying on the desk seen from above); an upright object seen from low takes it a little in front of
    itself (negative), so its face, not its back, is lit -- still from the upper left."""
    C = RL.coll('Lights')
    s = scale
    to_cam, fwd, right = RH.basis(opt)
    kp = focus - right * 0.30 * s + fwd * key_fwd * s + Vector((0, 0, 0.50 * s))
    RL.light('Key_Violet', C, 'SPOT', kp, rot=RL.look_at_rot(kp, focus), energy=34.0 * key * opt['key'] * s * s,
             color=VIOLET_KEY, radius=0.05 * s, spot=D(key_spot), blend=0.85)
    rp = target + right * 0.30 * s + fwd * 0.42 * s + Vector((0, 0, 0.07 * s))
    r = RL.light('Rim', C, 'AREA', rp, rot=RL.look_at_rot(rp, target + Vector((0, 0, 0.004 * s))),
                 energy=3.5 * rim * opt['rim'] * s * s, color=rim_color, size=0.34 * s, size_y=0.008 * s)
    r.light_linking.receiver_collection = rim_link or link
    mirror = Vector((-to_cam.x, -to_cam.y, to_cam.z))
    cp = focus + mirror * 0.42 * s - right * 0.11 * s + Vector((0, 0, 0.06 * s))
    c = RL.light('Card_Violet', C, 'AREA', cp, rot=RL.look_at_rot(cp, focus), energy=0.12 * card * s * s,
                 color=VIOLET_CARD, size=0.15 * s, size_y=0.09 * s, diffuse=False)
    c.light_linking.receiver_collection = link
    return C


def strips(opt, focus, link, specs, color=VIOLET_CARD):
    """Tall soft cards seen only in reflections (like render_hero's card), for round metal and glass: polished
    surfaces mirror the dim world, so without them they read as black. specs: (azimuth from the camera's
    direction in degrees, distance m, height m, width m, length m, energy W)."""
    C = RL.coll('Lights')
    to_cam, fwd, right = RH.basis(opt)
    h = Vector((to_cam.x, to_cam.y, 0.0)).normalized()
    out = []
    for i, (az, dist, up, w, ln, e) in enumerate(specs):
        d = Matrix_rot_z(D(az)) @ h
        p = focus + d * dist + Vector((0, 0, up))
        ob = RL.light(f'Strip_{i}', C, 'AREA', p, rot=RL.look_at_rot(p, focus), energy=e, color=color, size=w,
                      size_y=ln, diffuse=False)
        ob.light_linking.receiver_collection = link
        out.append(ob)
    return out


def Matrix_rot_z(a):
    from mathutils import Matrix
    return Matrix.Rotation(a, 3, 'Z')


def smooth_path(pts, per=8):
    """Catmull-Rom through pts (Vectors), `per` samples per span."""
    P = [pts[0]] + list(pts) + [pts[-1]]
    out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        for k in range(per):
            t = k / per
            t2, t3 = t * t, t * t * t
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
                              + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    out.append(pts[-1])
    return out


def camera(opt, target):
    return RH.build_camera(opt, target)


def catcher(z=0.0, size=2.0):
    """render_hero's shadow catcher, kept out of reflections and refractions: through glass and in polished metal
    it would show as a grey floor; there the dim indigo world shows instead, as it does past the page edge.
    `size` (m) trims it to the shadows' reach: far out, where almost no light falls, its ratio turns to speckle."""
    ob = RH.shadow_catcher(z)
    ob.scale = (size / 2.0, size / 2.0, 1.0)
    ob.visible_glossy = False
    ob.visible_transmission = False
    return ob


def render(opt, key):
    sc = bpy.context.scene
    sc.render.filepath = os.path.join(opt['out'], f'{key}-raw.png')
    t0 = time.time()
    print(f'rendering {key} {opt["res"]} at {opt["samples"]} samples')
    bpy.ops.render.render(write_still=True)
    print(f'rendered {key} in {time.time() - t0:.1f}s')
    RH.save_npy(sc.render.filepath, os.path.join(opt['out'], f'{key}-raw.npy'))


# ------------------------------------------------------------------------------------------------
# small shared builders and materials
# ------------------------------------------------------------------------------------------------

def lathe_points(profile, seg, crease=28.0):
    return RH.lathe_points(profile, seg, crease)


def noise(nt, vec, scale, detail=3.0, rough=0.5, x=-900, y=0, dims=None, w=0.0):
    kw = dict(Vector=vec, Scale=scale, Detail=detail, Roughness=rough)
    if dims:
        kw['p_noise_dimensions'] = dims
        kw['W'] = w
    return RL.N(nt, 'ShaderNodeTexNoise', x, y, **kw).outputs['Factor']


def bump(nt, height, strength, distance, normal=None):
    b = RL.N(nt, 'ShaderNodeBump', -300, -300, Strength=strength, Distance=distance)
    RL.L(nt, height, b.inputs['Height'])
    if normal is not None:
        RL.L(nt, normal, b.inputs['Normal'])
    return b.outputs[0]


def mmul(nt, a, b):
    return RL.math_node(nt, 'MULTIPLY', a, b)


def madd(nt, a, b, c):
    return RL.math_node(nt, 'MULTIPLY_ADD', a, b, c)
