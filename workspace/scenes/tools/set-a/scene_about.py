"""About: the brass armillary sphere on its stand, the instrument the homepage is about.

The room's own model (build_armillary() in workspace/home/assets-src/room/room_parts_a.py, imported read-only): a
vertical meridian ring in a fork on a turned column, the flat graduated horizon ring on four turned posts, the
polar axis at 45 degrees with finials, the celestial sphere (colures, equator and ecliptic bands, tropics, polar
circles, riveted where they cross), the small dark-glass globe and seven engraved blued-steel spheres on seven arms.
Its brass is the Research loupe's paler, less saturated brass, so the two read as one set of instruments.

Seen a little from above and to the front left, the pole leaning up to the right; the horizon ring's right end
runs into the frame's right fade and the stand down into the bottom fade.
"""
import math

from mathutils import Vector

import common as C
import room_parts_a as RA

D = math.radians

DEFAULTS = {'cam_az': -62.0, 'cam_el': 22.0, 'cam_dist': 0.84, 'lens': 70.0, 'shift_x': -0.13, 'shift_y': -0.05,
            'yaw': -12.0, 'key_r': -0.45, 'key_f': -0.10, 'key_u': 0.50, 'key_radius': 0.20, 'key': 1.0, 'rim': 0.45,
            'card': 2.0}
H = 0.29          # the room's centre height of the sphere above the desk


def materials():
    B = C.brass_set('Arm', rough_add=0.06)
    M = {
        'brass_engraved': B['brass_engraved'],
        'brass_engraved_fine': B['brass_engraved_fine'],
        'brass_polished': B['brass'],
        'brass_dark': B['brass_dark'],
        'marble': C.RM.stone('Arm_Marble', (0.004, 0.004, 0.005), (0.012, 0.011, 0.014), (0.30, 0.29, 0.30), 0.15,
                             vein_scale=2.5, tiles=False, coat=0.5, seed=3.0),
        'dark_glass': C.principled('Arm_Dark_Glass', (0.012, 0.016, 0.03), rough=0.05, coat=1.0, coat_rough=0.02,
                                   spec=0.7),
        'blued_steel': C.principled('Arm_Blued_Steel', (0.05, 0.06, 0.11), rough=0.22, metal=1.0),
    }
    M['marble'].node_tree.nodes['Principled BSDF'].inputs['Coat Roughness'].default_value = 0.12
    return M


def build(opt):
    M = materials()
    root = RA.build_armillary(M, (0.0, 0.0, 0.0))
    root.rotation_euler = (0.0, 0.0, D(float(opt.get('yaw', DEFAULTS['yaw']))))
    C.RH.shadow_catcher(0.0)
    aim = Vector((0.0, 0.0, H))
    C.lights(opt, aim, 2.2, 'Armillary_Sphere', key_at=(-0.45, -0.10, 0.50), key_radius=0.20)
    C.camera(opt, aim)
