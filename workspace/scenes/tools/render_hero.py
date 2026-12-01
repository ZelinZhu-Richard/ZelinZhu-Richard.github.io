"""Render the Research hero: the brass loupe resting on a stack of printed image plates (homepage Act 3, beat 13).

    Blender -b --factory-startup -P workspace/scenes/tools/render_hero.py -- [--tex DIR] [--out DIR]
                                                                             [--samples N] [--res 1800x1500]

The objects are the ones in the homepage's desk sketch (workspace/home/sketches/instrument/desk.js: a brass
ring with a turned handle lying on a fanned stack of printed plates), rebuilt as real geometry with the room's
own helpers and materials, imported read-only from workspace/home/assets-src/room/: room_lib (lathe, bmesh and
node helpers) and room_materials (brass with engraved graduations, walnut). Nothing in workspace/home/ is written.

- Plates: six 180 x 130 mm prints mounted on 2.2 mm black board, fanned a few degrees each, satin photo paper on
  top (textures from paint_plates.py), the board's black core on the edges.
- Loupe: a 89 mm engraved brass ring holding a plano-convex lens, a polished brass boss and ferrule, an ebonised
  walnut grip with two turned grooves and a brass end cap. It rests where gravity puts it: the ring's far rim and
  the grip both touch the top plate (the tilt is solved below), its lens over photograph 03.06 (the sphere and
  cube, both boxed), its handle running off to the right, where the page edge cuts it.
- Plates fanned towards the camera; the samples are not adaptive (adaptive sampling left the dark penumbrae
  short of samples and the denoiser drew their edges wobbly).
- Light: one cool violet-blue key from the upper left (a soft-edged pool on the lens), one thin warm amber rim
  from behind on the right that lights only the loupe, a small violet card seen only in the lens and brass, and a
  dim indigo world for the shadows. Film transparent; a shadow catcher under the stack keeps its contact shadow.

Writes <out>/hero-raw.png (16-bit RGBA, straight alpha) and hero-raw.npy (float16, top row first) for finish.py.
"""
import math
import os
import random
import sys
import time

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
SCENES = os.path.dirname(HERE)
WORKSPACE = os.path.dirname(SCENES)
ROOM = os.path.join(WORKSPACE, 'home', 'assets-src', 'room')
sys.path.insert(0, HERE)
sys.path.insert(1, ROOM)

import hero_layout  # noqa: E402
import room_lib as RL  # noqa: E402
import room_materials as RM  # noqa: E402

D = math.radians
MM = 0.001


def args():
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    opt = {'tex': os.path.join(WORKSPACE, 'home', '_dev', 'scenes', 'tex'),
           'out': os.path.join(WORKSPACE, 'home', '_dev', 'scenes'),
           'samples': 2048, 'res': '1800x1500', 'cam_az': -62.0, 'cam_el': 47.0, 'cam_dist': 0.49,
           'lens': 70.0, 'fstop': 11.0, 'exposure': -0.3, 'key': 1.0, 'rim': 1.0, 'tx': -16.0, 'ty': -30.0}
    floats = ('cam_az', 'cam_el', 'cam_dist', 'lens', 'fstop', 'exposure', 'key', 'rim', 'tx', 'ty')
    i = 0
    while i < len(a):
        k = a[i][2:]
        if k in opt:
            v = a[i + 1]
            opt[k] = int(v) if k == 'samples' else (float(v) if k in floats else v)
            i += 1
        i += 1
    return opt


# ------------------------------------------------------------------------------------------------
# materials
# ------------------------------------------------------------------------------------------------

def print_material(name, path):
    """Satin photo paper: the painted plate as base colour, a soft sheen (coat), a faint paper tooth."""
    m, nt, p, out = RL.new_mat(name)
    tc = RL.N(nt, 'ShaderNodeTexCoord', -1200, 0)
    t = RL.tex_node(nt, RL.image(path), tc.outputs['UV'], interp='Cubic', ext='EXTEND')
    # the paper reflects ~70% (a warm, slightly grey stock), so the plate is a mid-tone on the night page
    RL.L(nt, RL.mix_rgb(nt, 1.0, t.outputs['Color'], (0.70, 0.70, 0.70), 'MULTIPLY'), p.inputs['Base Color'])
    tooth = RL.N(nt, 'ShaderNodeTexNoise', -900, -300, Vector=tc.outputs['Object'], Scale=2600.0, Detail=4.0)
    b = RL.N(nt, 'ShaderNodeBump', -300, -300, Strength=0.05, Distance=0.00005)
    RL.L(nt, tooth.outputs['Factor'], b.inputs['Height'])
    RL.L(nt, b.outputs[0], p.inputs['Normal'])
    RL.set_p(nt, p, rough=0.42, spec=0.5, coat=0.35, coat_rough=0.16, sheen=0.15, sheen_rough=0.4)
    return m


def board_material(name):
    """The mount board's black core seen on the plate edges: matte, a little fibrous."""
    m, nt, p, out = RL.new_mat(name)
    tc = RL.N(nt, 'ShaderNodeTexCoord', -1200, 0)
    nz = RL.N(nt, 'ShaderNodeTexNoise', -900, 0, Vector=tc.outputs['Object'], Scale=900.0, Detail=3.0)
    col = RL.mix_rgb(nt, nz.outputs['Factor'], (0.016, 0.015, 0.020), (0.032, 0.030, 0.038))
    RL.L(nt, col, p.inputs['Base Color'])
    RL.set_p(nt, p, rough=0.72, spec=0.35, sheen=0.3, sheen_rough=0.5)
    return m


def lens_material(name):
    m = RL.principled(name, (0.97, 0.98, 1.0), rough=0.0, trans=1.0, ior=1.52, spec=0.5)
    return m


def materials(tex):
    M = {}
    # the room's brass, a little paler and less saturated: under a cool key, saturated brass turns orange
    M['ring'] = RM.brass('Loupe_Ring', patina=0.14, engraved=True, rough=0.25, base=(0.62, 0.47, 0.15), ao_amt=0.2,
                         ticks=(180.0, 36.0))
    M['ring_plain'] = RM.brass('Loupe_Ring_Plain', patina=0.14, rough=0.27, base=(0.62, 0.47, 0.15), ao_amt=0.2)
    M['brass'] = RM.brass('Loupe_Brass', patina=0.08, rough=0.20, base=(0.64, 0.49, 0.16), ao_amt=0.15,
                          rough_var=0.04)
    M['grip'] = RM.wood('Loupe_Grip', (0.022, 0.013, 0.009), (0.066, 0.038, 0.023), rough=0.36, scale=9.0, coat=0.3)
    M['lens'] = lens_material('Loupe_Lens')
    M['print_top'] = print_material('Plate_Print_Top', os.path.join(tex, 'plate_top.png'))
    M['print_under'] = print_material('Plate_Print_Under', os.path.join(tex, 'plate_under.png'))
    M['board'] = board_material('Plate_Board')
    return M


# ------------------------------------------------------------------------------------------------
# geometry
# ------------------------------------------------------------------------------------------------

def plate_bm(W, H, T, bev, flip=False):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(W, H, T), verts=bm.verts)
    bmesh.ops.translate(bm, vec=(0, 0, T / 2), verts=bm.verts)
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bev, segments=3, affect='EDGES', profile=0.5,
                    clamp_overlap=True)
    bm.normal_update()
    uv = bm.loops.layers.uv.new('UVMap')
    for f in bm.faces:
        top = f.normal.z > 0.999 and f.calc_center_median().z > T * 0.999
        f.material_index = 0 if top else 1
        for lp in f.loops:
            u, v = lp.vert.co.x / W + 0.5, lp.vert.co.y / H + 0.5
            lp[uv].uv = (1 - u, 1 - v) if flip else (u, v)
    return bm


def build_plates(L, M):
    C = RL.coll('Plates')
    W, H = (v * MM for v in L['plate_mm'])
    T = L['plate_thickness_mm'] * MM
    n = L['plates']
    rng = random.Random(11)
    tops = []
    for i in range(n):
        k = n - 1 - i                      # 0 for the top plate
        yaw = D(-2.4 * k + (rng.uniform(-1.2, 1.2) if k else 0.0))
        # fanned towards the camera, so every plate shows a sliver of its edge and margin
        off = (-k * 0.8 * MM + (rng.uniform(-1.2, 1.2) * MM if k else 0.0),
               -k * 2.1 * MM + (rng.uniform(-1.0, 1.0) * MM if k else 0.0))
        top = k == 0
        ob = RL.bm_obj(plate_bm(W, H, T, 0.35 * MM, flip=(k % 2 == 1)), f'Plate_{i + 1}', C,
                       mats=[M['print_top'] if top else M['print_under'], M['board']], smooth=False,
                       loc=(off[0], off[1], i * T), rot=(0, 0, yaw))
        tops.append(ob)
    return tops[-1], n * T


def lathe_points(profile, seg, crease=28.0):
    """room_lib's lathe, then the profile's corners split, so smooth shading stays smooth along curves but keeps
    machined edges crisp (and a lens's flat face keeps a flat normal instead of bending into its rim)."""
    bm = RL.lathe_bm(profile, seg=seg, close_bottom=False, close_top=False)
    bm.normal_update()
    sharp = [e for e in bm.edges if len(e.link_faces) == 2
             and e.link_faces[0].normal.angle(e.link_faces[1].normal, 0.0) > math.radians(crease)]
    bmesh.ops.split_edges(bm, edges=sharp)
    return bm


def axis_to_x(bm, z_axis):
    """Lathes revolve about Z; the handle parts lie along +X at height z_axis."""
    bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(D(90), 3, 'Y'), verts=bm.verts)
    bmesh.ops.translate(bm, vec=(0, 0, z_axis), verts=bm.verts)
    return bm


def ring_profile(L):
    r = L['ring_mm']
    ri, ro, h = r['inner'], r['outer'], r['height']
    P = [(ri, 0.5), (ri + 0.5, 0.0), (ro - 0.5, 0.0), (ro, 0.5), (ro, h - 0.85), (ro - 0.25, h - 0.55),
         (ro - 0.85, h), (ri + 1.5, h), (ri + 0.3, h - 0.75), (ri, h - 1.0), (ri, 0.5)]
    return [(a * MM, b * MM) for a, b in P]


def lens_profile(L):
    ri = L['ring_mm']['inner']
    # thick enough that its rim sits just under the ring's lip, its crown a hair above the ring (no well of
    # brass wall to look down into)
    z0, edge, sag = 1.0, 3.3, 1.3
    Rc = (ri ** 2 + sag ** 2) / (2 * sag)
    P = [(0.0, z0), (ri - 0.02, z0), (ri - 0.02, z0 + edge)]
    for k in range(1, 49):
        r = (ri - 0.02) * (1 - k / 48)
        P.append((r, z0 + edge + math.sqrt(Rc * Rc - r * r) - math.sqrt(Rc * Rc - ri * ri)))
    return [(a * MM, b * MM) for a, b in P]


def handle_parts(L):
    """(name, bmesh, material key) along +X, axis at the ring's mid-height."""
    zc = L['ring_mm']['height'] * 0.5 * MM
    ro = L['ring_mm']['outer']
    parts = []
    boss = [(0.0, ro - 1.2), (3.4, ro - 1.2), (3.4, ro + 3.0), (3.9, ro + 3.4), (3.9, ro + 5.6), (3.3, ro + 6.0),
            (0.0, ro + 6.0)]
    ferrule = [(0.0, ro + 5.6), (3.6, ro + 5.6), (4.4, ro + 7.0), (4.4, ro + 11.0), (5.2, ro + 11.8),
               (5.2, ro + 13.2), (4.6, ro + 14.0), (4.8, ro + 18.0), (0.0, ro + 18.0)]
    g0 = ro + 17.6
    grip = [(0.0, g0), (4.8, g0), (5.6, g0 + 1.5), (6.4, g0 + 5.0), (6.0, g0 + 7.0), (6.5, g0 + 8.0),
            (7.2, g0 + 14.0), (7.9, g0 + 34.0), (7.9, g0 + 52.0), (7.5, g0 + 70.0), (6.9, g0 + 80.0),
            (6.4, g0 + 81.0), (6.8, g0 + 82.0), (6.7, g0 + 86.0), (6.2, g0 + 88.0), (0.0, g0 + 88.0)]
    c0 = g0 + 87.6
    cap = [(0.0, c0), (6.0, c0), (6.4, c0 + 1.0), (6.3, c0 + 3.0), (5.6, c0 + 5.0), (4.2, c0 + 6.6),
           (2.2, c0 + 7.5), (0.0, c0 + 7.8)]
    for name, prof, key, seg in (('Loupe_Boss', boss, 'brass', 64), ('Loupe_Ferrule', ferrule, 'brass', 96),
                                 ('Loupe_Grip', grip, 'grip', 128), ('Loupe_Cap', cap, 'brass', 96)):
        # profiles above are (radius, distance along the handle)
        bm = lathe_points([(r * MM, z * MM) for r, z in prof], seg)
        parts.append((name, axis_to_x(bm, zc), key))
    return parts


def verts_of(bm):
    return [v.co.copy() for v in bm.verts]


def solve_tilt(ring_pts, handle_pts):
    """Tilt about local Y (handle along +X) until the ring's far rim and the handle both touch z = min."""
    def low(pts, a):
        R = Matrix.Rotation(a, 3, 'Y')
        return min((R @ p).z for p in pts)
    lo, hi = D(-20.0), 0.0
    for _ in range(60):
        mid = (lo + hi) / 2
        if low(handle_pts, mid) < low(ring_pts, mid):
            hi = mid          # handle still lower: lift it more (more negative angle)
        else:
            lo = mid
    a = (lo + hi) / 2
    return a, min(low(ring_pts, a), low(handle_pts, a))


def build_loupe(L, M, plate_top_z):
    C = RL.coll('Loupe')
    ring = lathe_points(ring_profile(L), 256)
    lens = lathe_points(lens_profile(L), 256)
    parts = handle_parts(L)
    ring_pts = verts_of(ring)
    handle_pts = [p for _, bm, _ in parts for p in verts_of(bm)]
    tilt, low = solve_tilt(ring_pts, handle_pts)
    lx, ly = hero_layout.lens_center(L)
    yaw = D(L['handle_deg'])
    root = RL.empty('Loupe', C)
    root.matrix_world = (Matrix.Translation((lx * MM, ly * MM, plate_top_z - low)) @ Matrix.Rotation(yaw, 4, 'Z')
                         @ Matrix.Rotation(tilt, 4, 'Y'))
    # graduations on the ring's flat top only (a dial), plain worked brass on its walls
    for f in ring.faces:
        f.material_index = 0 if f.normal.z > 0.95 else 1
    RL.bm_obj(ring, 'Loupe_Ring', C, smooth=True, parent=root, mats=[M['ring'], M['ring_plain']])
    lo = RL.bm_obj(lens, 'Loupe_Lens', C, M['lens'], smooth=True, parent=root)
    lo.visible_shadow = False          # no caustics: let the key light through to the print under it
    for name, bm, key in parts:
        RL.bm_obj(bm, name, C, M[key], smooth=True, parent=root)
    print(f'loupe tilt {math.degrees(tilt):.2f} deg, lens centre ({lx:.1f}, {ly:.1f}) mm')
    return root


# ------------------------------------------------------------------------------------------------
# light, camera, render
# ------------------------------------------------------------------------------------------------

def setup_render(opt):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    try:
        prefs.compute_device_type = 'METAL'
        prefs.get_devices()
        for d in prefs.devices:
            d.use = d.type == 'METAL'
        sc.cycles.device = 'GPU'
    except Exception as e:
        print('GPU setup failed, using CPU:', e)
    c = sc.cycles
    c.samples = opt['samples']
    # every pixel gets the full count: adaptive sampling stopped early in the dark penumbrae, and the denoiser
    # then drew their edges wobbly
    c.use_adaptive_sampling = False
    c.use_denoising = True
    c.denoiser = 'OPENIMAGEDENOISE'
    c.denoising_input_passes = 'RGB_ALBEDO_NORMAL'
    c.denoising_prefilter = 'ACCURATE'
    if hasattr(c, 'denoising_quality'):
        c.denoising_quality = 'HIGH'
    c.use_light_tree = True
    c.max_bounces = 12
    c.diffuse_bounces = 4
    c.glossy_bounces = 6
    c.transmission_bounces = 12
    c.transparent_max_bounces = 16
    c.sample_clamp_indirect = 6.0
    c.blur_glossy = 0.5
    c.caustics_reflective = False
    c.caustics_refractive = False
    c.seed = 3
    w, h = (int(v) for v in opt['res'].split('x'))
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = w, h, 100
    sc.render.film_transparent = True
    sc.render.filter_size = 1.5
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Medium High Contrast'
    sc.view_settings.exposure = opt['exposure']
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.render.image_settings.color_depth = '16'


def setup_world():
    w = bpy.data.worlds.new('Indigo')
    bpy.context.scene.world = w
    w.use_nodes = True
    nt = w.node_tree
    bg = nt.nodes.get('Background')
    # dim indigo surroundings: shadows sit in indigo, never black; brighter overhead for the lens reflections
    tc = RL.N(nt, 'ShaderNodeTexCoord', -900, 0)
    sep = RL.N(nt, 'ShaderNodeSeparateXYZ', -700, 0)
    RL.L(nt, tc.outputs['Generated'], sep.inputs[0])
    up = RL.N(nt, 'ShaderNodeMapRange', -500, 0, Value=sep.outputs['Z'], From_Min=-0.2, From_Max=1.0)
    col = RL.mix_rgb(nt, up.outputs[0], (0.0016, 0.0014, 0.0045), (0.010, 0.009, 0.030))
    RL.L(nt, col, bg.inputs['Color'])
    bg.inputs['Strength'].default_value = 1.0


def basis(opt):
    az, el = D(opt['cam_az']), D(opt['cam_el'])
    to_cam = Vector((math.cos(el) * math.cos(az), math.cos(el) * math.sin(az), math.sin(el)))
    fwd_h = Vector((-math.cos(az), -math.sin(az), 0.0))     # horizontal, from the camera into the scene
    right_h = Vector((fwd_h.y, -fwd_h.x, 0.0))
    return to_cam, fwd_h, right_h


def build_lights(opt, target, lens):
    C = RL.coll('Lights')
    to_cam, fwd, right = basis(opt)
    # key: a cool violet-blue lamp, upper left of the frame (camera-left, beyond the stack, high), a soft-edged
    # pool centred on the lens, so the stack's far corners fall away into the night
    kp = lens - right * 0.30 + fwd * 0.26 + Vector((0, 0, 0.50))
    RL.light('Key_Violet', C, 'SPOT', kp, rot=RL.look_at_rot(kp, lens), energy=34.0 * opt['key'],
             color=(0.42, 0.37, 1.0), radius=0.05, spot=D(34), blend=0.85)
    # rim: thin warm amber strip, behind and to the right, low, grazing the far edges
    rp = target + right * 0.30 + fwd * 0.42 + Vector((0, 0, 0.07))
    # light-linked to the loupe: amber appears once, as a thin edge on the brass and the grip, never as a warm
    # wash across the prints
    rim = RL.light('Rim_Amber', C, 'AREA', rp, rot=RL.look_at_rot(rp, target + Vector((0, 0, 0.004))),
                   energy=3.5 * opt['rim'], color=(1.0, 0.50, 0.17), size=0.34, size_y=0.008)
    rim.light_linking.receiver_collection = bpy.data.collections['Loupe']
    # a soft violet card where the lens mirrors it (camera ray reflected off the lens crown), light-linked to the
    # loupe: a lavender sheen across the glass and the brass dial, nothing on the prints
    mirror = Vector((-to_cam.x, -to_cam.y, to_cam.z))
    cp = lens + mirror * 0.42 - right * 0.11 + Vector((0, 0, 0.06))
    card = RL.light('Card_Violet', C, 'AREA', cp, rot=RL.look_at_rot(cp, lens), energy=0.12,
                    color=(0.40, 0.34, 1.0), size=0.15, size_y=0.09, diffuse=False)
    card.light_linking.receiver_collection = bpy.data.collections['Loupe']


def build_camera(opt, target):
    to_cam, _, _ = basis(opt)
    cd = bpy.data.cameras.new('Cam_Hero')
    cd.lens = opt['lens']
    cd.sensor_width = 36.0
    cd.sensor_fit = 'HORIZONTAL'
    cd.clip_start = 0.01
    cd.clip_end = 20.0
    cd.dof.use_dof = opt['fstop'] > 0
    cd.dof.aperture_fstop = opt['fstop']
    cd.dof.aperture_blades = 7
    ob = bpy.data.objects.new('Cam_Hero', cd)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = target + to_cam * opt['cam_dist']
    ob.rotation_euler = RL.look_at_rot(ob.location, target)
    cd.dof.focus_distance = (ob.location - target).length
    bpy.context.scene.camera = ob
    return ob


def shadow_catcher(z):
    C = RL.coll('Ground')
    ob = RL.plane('Shadow_Catcher', C, 2.0, 2.0, (0, 0, z), (0, 0, 0), RL.principled('Catcher', (0.5, 0.5, 0.5)))
    ob.is_shadow_catcher = True
    return ob


def save_npy(png, npy):
    import numpy as np
    img = bpy.data.images.load(png)
    img.colorspace_settings.name = 'Non-Color'
    w, h = img.size
    buf = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(buf)
    np.save(npy, buf.reshape(h, w, 4)[::-1].astype(np.float16))
    print('saved', npy)


def main():
    opt = args()
    t0 = time.time()
    for n in ('plate_top.png', 'plate_under.png'):
        if not os.path.exists(os.path.join(opt['tex'], n)):
            sys.exit(f'{n} not found in {opt["tex"]}: run python3 {os.path.join(HERE, "paint_plates.py")} first')
    os.makedirs(opt['out'], exist_ok=True)
    RL.reset_scene()
    setup_render(opt)
    setup_world()
    L = hero_layout.load()
    M = materials(opt['tex'])
    top, top_z = build_plates(L, M)
    build_loupe(L, M, top_z)
    shadow_catcher(0.0)
    lx, ly = hero_layout.lens_center(L)
    target = Vector(((lx * 0.35 + opt['tx']) * MM, (ly * 0.35 + opt['ty']) * MM, top_z))
    lens = Vector((lx * MM, ly * MM, top_z + 0.004))
    build_lights(opt, target, lens)
    build_camera(opt, target)
    sc = bpy.context.scene
    sc.render.filepath = os.path.join(opt['out'], 'hero-raw.png')
    print(f'built in {time.time() - t0:.1f}s; rendering {opt["res"]} at {opt["samples"]} samples')
    bpy.ops.render.render(write_still=True)
    print(f'rendered in {time.time() - t0:.1f}s')
    save_npy(sc.render.filepath, os.path.join(opt['out'], 'hero-raw.npy'))


if __name__ == '__main__':
    main()
