"""Render the footer plate: the view from the room's window (Act 3 of the homepage), with no room around it.

    Blender -b --factory-startup -P workspace/scenes/tools/render_footer.py -- [--tex DIR] [--out DIR]
                                                                               [--samples N] [--res 2400x900]

Reuses the room's own exterior: build_outside() from workspace/home/assets-src/room/room_parts_a.py (sea, three
mountain ranges, the far shore and its lights, the ~78-tower city), its materials (water, far haze, tower
facades), its render settings and glare compositor (build_room.py), and its sky panorama (aurora curtains, Milky
Way, stars; painted by make_textures.py). Nothing in workspace/home/ is written: the room modules are imported
read-only, with bytecode caching off, and every change below is made to this in-memory scene only.

Changes for this plate (palette discipline for the inner pages, and a plate that sits under text):
- the red aviation lights are hidden (red is not in the page palette);
- the cyan neon edge strips are hidden (aurora green is the sky's colour and the page's one accent); the violet
  strips stay, a little dimmer;
- the forested headland between the two clusters is removed, so the water runs unbroken under the city;
- about half as many lit windows, tinted mostly warm (lamp-lit rooms at 3 a.m.), a few pale lavender;
- the panorama is slid down 2.5 deg on the dome so the curtains' lower edges sit just above the towers, and the
  sky is dimmed to 60%.

Camera: from the back window (az 112 deg, between the two clusters), level, so towers stay vertical, with a
lens shift that puts the waterline 63% down the frame. 24 mm on a 36 mm sensor: 74 deg wide, 32 deg tall at 8:3.

Writes <out>/footer-raw.png (16-bit RGB, AgX Medium High Contrast like the room renders) and footer-raw.npy
(the same pixels as float16, which finish.py reads). finish.py grades it, fades the top to transparent and
encodes the WebPs.
"""
import math
import os
import sys
import time

import bpy

sys.dont_write_bytecode = True   # never write __pycache__ into workspace/home
HERE = os.path.dirname(os.path.abspath(__file__))
SCENES = os.path.dirname(HERE)                                  # workspace/scenes
WORKSPACE = os.path.dirname(SCENES)                             # workspace
ROOM = os.path.join(WORKSPACE, 'home', 'assets-src', 'room')
sys.path.insert(0, ROOM)

import room_lib as RL  # noqa: E402
import room_materials as RM  # noqa: E402
import room_parts_a as PA  # noqa: E402
import build_room as BR  # noqa: E402  (setup_render, setup_compositor; its main() is not run)

D = math.radians


def args():
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    opt = {'tex': os.path.join(WORKSPACE, 'home', '_dev', 'room', 'tex'),
           'out': os.path.join(WORKSPACE, 'home', '_dev', 'scenes'),
           'samples': 512, 'res': '2400x900', 'az': 112.0, 'lens': 24.0, 'horizon': 0.63,
           'sky': 0.6, 'sky_shift': 2.5, 'windows': 0.85, 'lit': 0.45, 'headland': 0}
    floats = ('az', 'lens', 'horizon', 'sky', 'sky_shift', 'windows', 'lit')
    i = 0
    while i < len(a):
        k = a[i][2:]
        if k in opt:
            v = a[i + 1]
            opt[k] = int(v) if k in ('samples', 'headland') else (float(v) if k in floats else v)
            i += 1
        i += 1
    return opt


def materials(tex, opt):
    """Only the materials build_outside() uses, built as build_materials() builds them (the towers with fewer,
    warmer lit windows, the sky dome slid and dimmed: see sky_dome() and warm_windows())."""
    M = {}
    M['land'] = RM.far_haze('Land_Dark', (0.006, 0.008, 0.008), 9000.0)
    M['tree'] = RM.far_haze('Tree_Dark', (0.003, 0.005, 0.004), 9000.0)
    M['mountain'] = RM.far_haze('Mountain', (0.006, 0.007, 0.010), 16000.0, snow=True, haze_gain=1.15)
    M['water'] = RM.water('Sea')
    # 3 a.m.: far fewer lit windows than the room's skyline (lit 0.28 / 0.24 there), so the towers read as
    # silhouettes with scattered warm windows
    M['tower'] = RM.tower_facade('Tower_Facade', lit=0.28 * opt['lit'], haze_k=15000.0, gain=1.6 * opt['windows'])
    M['tower2'] = RM.tower_facade('Tower_Facade_B', seed=7.0, lit=0.24 * opt['lit'], haze_k=15000.0,
                                  gain=1.5 * opt['windows'])
    M['sky'] = sky_dome('Sky_Dome', os.path.join(tex, 'sky_pano.png'), opt['sky'], opt['sky_shift'])
    for key in ('tower', 'tower2'):
        warm_windows(M[key])
    return M


# window tints: mostly warm (lamp-lit rooms at 3 a.m.), a few pale lavender screens; no white-blue office light
WINDOW_TINTS = [(0.0, (1.0, 0.50, 0.20)), (0.45, (1.0, 0.66, 0.36)), (0.78, (0.92, 0.80, 0.70)),
                (1.0, (0.62, 0.58, 1.0))]


def warm_windows(mat):
    ramp = next(n for n in mat.node_tree.nodes if n.bl_idname == 'ShaderNodeValToRGB')
    el = ramp.color_ramp.elements
    while len(el) > len(WINDOW_TINTS):
        el.remove(el[-1])
    while len(el) < len(WINDOW_TINTS):
        el.new(0.5)
    for e, (pos, col) in zip(el, WINDOW_TINTS):
        e.position = pos
        e.color = col + (1.0,)


def sky_dome(name, path, strength, shift_deg):
    """RM.sky_dome with the panorama slid down by shift_deg of elevation, so the curtains' lower edges sit
    just above the skyline in this wide, short frame (the dome's v spans 110 deg: -20..90)."""
    m = RM.sky_dome(name, path, strength)
    nt = m.node_tree
    tc = next(n for n in nt.nodes if n.bl_idname == 'ShaderNodeTexCoord')
    tex = next(n for n in nt.nodes if n.bl_idname == 'ShaderNodeTexImage')
    mp = RL.N(nt, 'ShaderNodeMapping', -700, 0, Vector=tc.outputs['UV'])
    mp.inputs['Location'].default_value = (0.0, shift_deg / 110.0, 0.0)
    RL.L(nt, mp.outputs[0], tex.inputs['Vector'])
    return m


def drop_headland():
    """Remove the forested headland (az 96-124, nearer than the far shore) with its trees and house lights, so
    the water runs unbroken under the whole city. Only this in-memory scene changes."""
    import bmesh
    hd = bpy.data.objects.get('Coast_Headland')
    if hd:
        bpy.data.objects.remove(hd, do_unlink=True)
    for name, rmax in (('Coast_Trees', 6000.0), ('Coast_Lights', 4080.0), ('Coast_Lights_Cool', 4080.0)):
        ob = bpy.data.objects.get(name)
        if not ob:
            continue
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        dead = [v for v in bm.verts
                if 94.0 <= math.degrees(math.atan2(v.co.y, v.co.x)) % 360 <= 126.0 and math.hypot(v.co.x, v.co.y) < rmax]
        bmesh.ops.delete(bm, geom=dead, context='VERTS')
        bm.to_mesh(ob.data)
        bm.free()


def camera(opt):
    w, h = (int(v) for v in opt['res'].split('x'))
    cd = bpy.data.cameras.new('Cam_Footer')
    cd.lens = opt['lens']
    cd.sensor_width = 36.0
    cd.sensor_fit = 'HORIZONTAL'
    cd.clip_start = 0.05
    cd.clip_end = 250000.0
    # level camera; the shift moves the horizon below the centre (shift is in units of the sensor width)
    half_h = 18.0 * h / w
    cd.shift_y = (opt['horizon'] - 0.5) * 2 * half_h / 36.0
    ob = bpy.data.objects.new('Cam_Footer', cd)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = (-3.0, 6.9, 1.40)       # standing at the back window, eye height
    az = D(opt['az'])
    ob.rotation_euler = (D(90), 0.0, az - D(90))   # Blender cameras look down -Z; this aims along az, level
    bpy.context.scene.camera = ob
    return ob


def main():
    opt = args()
    t0 = time.time()
    if not os.path.exists(os.path.join(opt['tex'], 'sky_pano.png')):
        sys.exit(f"sky_pano.png not found in {opt['tex']}: paint it first with "
                 f"/opt/anaconda3/bin/python3 {os.path.join(ROOM, 'make_textures.py')} {opt['tex']} --only sky")
    os.makedirs(opt['out'], exist_ok=True)
    RL.reset_scene()
    BR.setup_render(opt['samples'], opt['res'], 100)
    sc = bpy.context.scene
    sc.cycles.adaptive_threshold = 0.008
    sc.cycles.adaptive_min_samples = 128
    sc.render.image_settings.color_depth = '16'
    w = bpy.data.worlds.new('Night')
    sc.world = w
    RM.world_sky(w, os.path.join(opt['tex'], 'sky_pano.png'), 1.0)
    BR.setup_compositor()
    M = materials(opt['tex'], opt)
    PA.build_outside(M)
    if not opt['headland']:
        drop_headland()
    for name in ('Skyline_Aviation', 'Skyline_Neon_Cyan'):
        ob = bpy.data.objects.get(name)
        if ob:
            ob.hide_render = True
    nv = bpy.data.materials.get('Neon_Violet_Far')
    if nv:
        nv.node_tree.nodes['Emission'].inputs['Strength'].default_value = 4.5
    camera(opt)
    sc.render.filepath = os.path.join(opt['out'], 'footer-raw.png')
    print(f'built in {time.time() - t0:.1f}s; rendering {opt["res"]} at {opt["samples"]} samples')
    bpy.ops.render.render(write_still=True)
    print(f'rendered in {time.time() - t0:.1f}s -> {sc.render.filepath}')
    save_npy(sc.render.filepath, os.path.join(opt['out'], 'footer-raw.npy'))


def save_npy(png, npy):
    """Pillow reads 16-bit RGB PNGs as 8-bit, so hand finish.py the display-referred pixels as float16 (top row
    first). 'Non-Color' stops Blender from linearising the 16-bit file on load."""
    import numpy as np
    img = bpy.data.images.load(png)
    img.colorspace_settings.name = 'Non-Color'
    w, h = img.size
    buf = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(buf)
    arr = buf.reshape(h, w, 4)[::-1].astype(np.float16)
    np.save(npy, arr)
    print('saved', npy, arr.shape)


if __name__ == '__main__':
    main()
