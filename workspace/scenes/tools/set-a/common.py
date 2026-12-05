"""Shared rig for the set-A heroes (about, projects, work, art, fun): the Research hero's render settings, world,
camera and lights, imported from ../render_hero.py, with the light rig scaled to each object's size.

Nothing here is new lighting: the key is the Research hero's cool violet-blue spot from the upper left (a soft pool
on the object), the rim its thin warm amber strip from behind on the right, light-linked to one part of the object
(so amber appears once), the card its soft violet sheen seen only in glass and metal, and the world its dim indigo.
Positions are the Research hero's, measured from each scene's aim point and multiplied by the scene's size `S`
(1.0 is the loupe on its plates, about 0.2 m across); energies go with S squared, so each object sits in the same
light at its own size. Where an object differs from the flat Research stack, a scene moves a light a little (all in
its DEFAULTS, in the same camera-relative units): the key further round to the left where the Research position
(behind the object) would leave a standing object's faces towards the camera unlit, a larger key on big metal
objects so their highlights spread instead of burning brighter than the Research paper, and the rim and card
strengths and the rim's place, so that the amber lands as one thin edge on that object's own shape.

Imports the room's modules (workspace/home/assets-src/room/) and ../render_hero.py read-only, with bytecode caching
off, so nothing outside workspace/home/_dev/ and workspace/scenes/art/ is written.
"""
import math
import os
import sys

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
TOOLS = os.path.dirname(HERE)
SCENES = os.path.dirname(TOOLS)
WORKSPACE = os.path.dirname(SCENES)
ROOM = os.path.join(WORKSPACE, 'home', 'assets-src', 'room')
DEV = os.path.join(WORKSPACE, 'home', '_dev', 'scenes', 'set-a')
for p in (ROOM, TOOLS, HERE):
    if p not in sys.path:
        sys.path.insert(0, p)

import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

import render_hero as RH  # noqa: E402
import room_lib as RL  # noqa: E402
import room_materials as RM  # noqa: E402

D = math.radians
MM = 0.001

# the Research hero's settings; each scene overrides the camera and adds its own
BASE = {'samples': 2048, 'res': '1800x1500', 'cam_az': -62.0, 'cam_el': 47.0, 'cam_dist': 0.49, 'lens': 70.0,
        'fstop': 11.0, 'exposure': -0.3, 'key': 1.0, 'rim': 1.0, 'card': 1.0, 'shift_x': 0.0, 'shift_y': 0.0,
        'out': DEV, 'key_r': None, 'key_f': None, 'key_u': None, 'yaw': None,
        'key_radius': None, 'rim_r': None, 'rim_f': None, 'rim_u': None}
FLOATS = ('cam_az', 'cam_el', 'cam_dist', 'lens', 'fstop', 'exposure', 'key', 'rim', 'card', 'shift_x', 'shift_y',
          'key_r', 'key_f', 'key_u', 'yaw', 'key_radius', 'rim_r', 'rim_f', 'rim_u')


def parse(defaults):
    opt = dict(BASE)
    opt.update(defaults)
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    i = 0
    while i < len(a):
        k = a[i][2:]
        if k in opt or k == 'key_name':
            v = a[i + 1]
            opt[k] = int(v) if k == 'samples' else (float(v) if k in FLOATS else v)
            i += 1
        i += 1
    return opt


# ------------------------------------------------------------------------------------------------
# materials shared by the set (the room's shaders; the brass is the Research hero's paler, less saturated one)
# ------------------------------------------------------------------------------------------------

def brass_set(prefix, rough_add=0.0):
    """rough_add widens every highlight a little (a big brass object under the same key would otherwise show
    long hot bands, brighter than the Research paper)."""
    r = rough_add
    return {
        'brass': RM.brass(prefix + '_Brass', patina=0.08, rough=0.20 + r, base=(0.64, 0.49, 0.16), ao_amt=0.15,
                          rough_var=0.04),
        'brass_engraved': RM.brass(prefix + '_Brass_Engraved', patina=0.14, engraved=True, rough=0.25 + r,
                                   base=(0.62, 0.47, 0.15), ao_amt=0.2),
        'brass_engraved_fine': RM.brass(prefix + '_Brass_Engraved_Fine', patina=0.14, engraved=True, rough=0.25 + r,
                                        base=(0.62, 0.47, 0.15), ao_amt=0.2, ticks=(360.0, 12.0)),
        'brass_dark': RM.brass(prefix + '_Brass_Dark', patina=0.5, rough=0.34 + r, base=(0.40, 0.30, 0.12),
                               ao_amt=0.25),
    }


def principled(name, color, **kw):
    return RL.principled(name, color, **kw)


# ------------------------------------------------------------------------------------------------
# lights and camera
# ------------------------------------------------------------------------------------------------

def lights(opt, aim, S, rim_coll, card_coll=None, rim_target=None, key_at=(-0.30, 0.26, 0.50), key_spot=34.0,
           key_energy=34.0, key_radius=0.05, rim_at=(0.30, 0.42, 0.07), rim_size=(0.34, 0.008), rim_energy=3.5,
           card_energy=0.12):
    """The Research hero's three lights about `aim` (a Vector), scaled by S. key_at / rim_at are (right, forward,
    up) offsets in the Research units; rim and card are light-linked to the named collections."""
    C = RL.coll('Lights')
    to_cam, fwd, right = RH.basis(opt)
    up = Vector((0, 0, 1))
    key_at = tuple(opt[k] if opt.get(k) is not None else v for k, v in zip(('key_r', 'key_f', 'key_u'), key_at))
    if opt.get('key_radius') is not None:
        key_radius = opt['key_radius']
    print('key at', key_at, 'radius', key_radius)
    kp = aim + (right * key_at[0] + fwd * key_at[1] + up * key_at[2]) * S
    RL.light('Key_Violet', C, 'SPOT', kp, rot=RL.look_at_rot(kp, aim), energy=key_energy * opt['key'] * S * S,
             color=(0.42, 0.37, 1.0), radius=key_radius * S, spot=D(key_spot), blend=0.85)
    rim_at = tuple(opt[k] if opt.get(k) is not None else v for k, v in zip(('rim_r', 'rim_f', 'rim_u'), rim_at))
    tgt = rim_target if rim_target is not None else aim
    rp = tgt + (right * rim_at[0] + fwd * rim_at[1] + up * rim_at[2]) * S
    rim = RL.light('Rim_Amber', C, 'AREA', rp, rot=RL.look_at_rot(rp, tgt + Vector((0, 0, 0.004 * S))),
                   energy=rim_energy * opt['rim'] * S * S, color=(1.0, 0.50, 0.17), size=rim_size[0] * S,
                   size_y=rim_size[1] * S)
    rim.light_linking.receiver_collection = bpy.data.collections[rim_coll]
    mirror = Vector((-to_cam.x, -to_cam.y, to_cam.z))
    cp = aim + (mirror * 0.42 - right * 0.11 + up * 0.06) * S
    card = RL.light('Card_Violet', C, 'AREA', cp, rot=RL.look_at_rot(cp, aim),
                    energy=card_energy * opt['card'] * S * S, color=(0.40, 0.34, 1.0), size=0.15 * S,
                    size_y=0.09 * S, diffuse=False)
    card.light_linking.receiver_collection = bpy.data.collections[card_coll or rim_coll]


def camera(opt, target):
    cam = RH.build_camera(opt, target)
    cam.data.shift_x = opt['shift_x']
    cam.data.shift_y = opt['shift_y']
    return cam


def render(opt, key):
    sc = bpy.context.scene
    os.makedirs(opt['out'], exist_ok=True)
    png = os.path.join(opt['out'], f'{key}-hero-raw.png')
    sc.render.filepath = png
    print(f'rendering {key} {opt["res"]} at {opt["samples"]} samples')
    bpy.ops.render.render(write_still=True)
    RH.save_npy(png, os.path.join(opt['out'], f'{key}-hero-raw.npy'))
