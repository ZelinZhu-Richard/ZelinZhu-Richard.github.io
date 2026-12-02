"""Camera hero (Gym, Domain Expansion): the desk's camera on its small tripod, its lens turned towards the page's title.

    Blender -b --factory-startup -P workspace/scenes/tools/set-c/render_camera.py -- [--samples N] [--res WxH]

The desk's camera (room_parts_a.build_desk_objects: a compact system camera with a deep grip, a viewfinder hump, two
top dials and a zoom lens, on a ~20 cm tripod) rebuilt at hero detail:
- Body: a satin black shell with a bead-blasted dark metal top cover and viewfinder hump, pebbled leatherette on the
  front and the deep grip, a rubber eyecup, a hot shoe, strap lugs; a knurled mode dial and exposure dial with plain
  ticks (no numerals), a rear command wheel, a shutter button in a collar on the grip, a lens release button.
- Lens: a polished bayonet ring, a ribbed zoom ring and a finer focus ring, a thin pale index ring, a front lip round
  a coated front element; behind the glass a black flocked barrel and a seven-bladed iris. No writing on any ring.
- Tripod: three two-section aluminium legs on a hub, twist-lock collars, rubber feet; a short centre column, a ball
  head with a knurled lock knob, a clamp and quick-release plate under the camera, tilted a few degrees down.
- Light: render_hero's key, rim and card (common.lights); the thin amber rim edge falls on the camera only.
"""
import math
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

import common as K  # noqa: E402
import parts as P  # noqa: E402
from common import RL, D, MM  # noqa: E402

# camera as render_hero's (70 mm, f/11, AgX, exposure -0.3), low and to the front left; `aim` turns the lens from
# camera-left towards the viewer (deg), `pitch` tilts it down (deg); tr/tf/tz place the aim point
OPT = K.parse({'cam_az': -62.0, 'cam_el': 16.0, 'cam_dist': 0.74, 'lens': 70.0, 'fstop': 11.0, 'exposure': -0.3,
               'key': 1.0, 'rim': 1.0, 'scale': 1.7, 'tr': 0.056, 'tz': 0.195, 'tf': 0.0, 'aim': 44.0, 'pitch': 4.0,
               'kf': -0.18, 'strip': 2.0, 'legs': 0.0, 'sx': 0.0, 'sy': 0.0, 'glint': 0.045})


def materials():
    S = P.skills()
    return {
        'body': P.satin('Cam_Body', (0.032, 0.032, 0.037), rough=0.40),
        'top': P.metal('Cam_Top', (0.17, 0.17, 0.185), rough=0.34, blast=0.16),
        'leather': P.leatherette('Cam_Leather', (0.028, 0.028, 0.033)),
        'zoom': P.ribbed('Cam_Zoom_Ring', 120, depth=0.7),
        'focus': P.ribbed('Cam_Focus_Ring', 260, depth=0.45, rough=0.5),
        'lens': P.satin('Cam_Lens_Satin', (0.026, 0.026, 0.030), rough=0.34, coat=0.35),
        'mount': P.metal('Cam_Mount', (0.62, 0.62, 0.65), rough=0.16),
        'chrome': P.metal('Cam_Chrome', (0.60, 0.60, 0.63), rough=0.12),
        'glass': P.coated_glass('Cam_Front_Element', rough=0.03, coat_rough=0.13),
        'flock': RL.principled('Cam_Flock', (0.004, 0.004, 0.005), rough=1.0, spec=0.05),
        'iris': P.satin('Cam_Iris', (0.035, 0.035, 0.040), rough=0.42, coat=0.0),
        'inner': RL.principled('Cam_Inner_Element', (0.012, 0.014, 0.030), rough=0.12, coat=1.0, coat_rough=0.10,
                               spec=0.6, coat_tint=(0.62, 0.52, 1.0)),
        'tick': RL.principled('Cam_Tick', (0.30, 0.30, 0.33), rough=0.5),
        'knurl': S.knurl('Cam_Knurl'),
        'rubber': S.rubber('Cam_Rubber'),
        'lcd': RL.principled('Cam_LCD', (0.006, 0.006, 0.009), rough=0.05, coat=1.0, coat_rough=0.02),
        'alu': P.metal('Tripod_Alu', (0.16, 0.16, 0.18), rough=0.30, blast=0.10),
        'ball': P.metal('Tripod_Ball', (0.55, 0.55, 0.58), rough=0.13),
        'head': P.metal('Tripod_Head', (0.12, 0.12, 0.13), rough=0.32, blast=0.12),
        'collar': P.ribbed('Tripod_Collar', 48, depth=0.8),
        'hub': P.satin('Tripod_Hub', (0.024, 0.024, 0.028), rough=0.45),
    }


# ------------------------------------------------------------------------------------------------
# the camera (local: +X along the lens, +Y the photographer's left, +Z up; origin on the base under the lens axis)
# ------------------------------------------------------------------------------------------------

AXIS_Z = 40.0      # lens axis height above the base (mm)
FRONT = 20.0       # the body's front face (x, mm)


def lens_part(name, C, prof, mat, root, seg=192, crease=35.0):
    """A lathe about the lens axis, its profile (radius, distance from the body front) in mm."""
    return P.lathe_obj(name, C, prof, mat, seg=seg, axis='X', loc=(FRONT * MM, 0.0, AXIS_Z * MM), parent=root,
                       crease=crease)


def build_lens(M, C, root):
    lens_part('Lens_Mount', C, [(27.5, -0.2), (31.6, -0.2), (31.6, 2.2), (31.0, 2.9), (27.5, 2.9)], M['mount'], root)
    lens_part('Lens_Base', C, [(28.0, 2.9), (31.2, 2.9), (31.6, 3.4), (31.6, 8.0), (32.2, 8.8)], M['lens'], root)
    lens_part('Lens_Zoom', C, [(32.2, 8.8), (33.5, 9.8), (33.5, 38.6), (32.2, 39.6)], M['zoom'], root, seg=240)
    lens_part('Lens_Mid', C, [(32.2, 39.6), (32.5, 40.2), (32.5, 49.6), (32.2, 50.2)], M['lens'], root)
    lens_part('Lens_Focus', C, [(32.2, 50.2), (33.1, 51.2), (33.1, 71.6), (32.2, 72.6)], M['focus'], root, seg=240)
    lens_part('Lens_Front', C, [(32.2, 72.6), (32.6, 73.4), (33.0, 92.0), (33.9, 95.5), (33.9, 102.6),
                                (33.3, 103.6), (30.2, 103.6), (29.4, 102.8), (29.4, 98.6)], M['lens'], root)
    # a thin pale index ring (no writing)
    RL.torus('Lens_Index_Ring', C, 32.55 * MM, 0.42 * MM, ((FRONT + 45.0) * MM, 0.0, AXIS_Z * MM), M['tick'],
             rot=(0, D(90), 0), seg=192, sides=8, parent=root)
    # front element: a meniscus, its crown 2.4 mm proud of its rim; behind it the flocked barrel and the iris
    fr = []
    for k in range(25):
        r = 29.3 * k / 24
        fr.append((r, 101.2 - 2.4 * (r / 29.3) ** 2))
    fr = list(reversed(fr)) + [(29.3, 95.0), (0.0, 95.0)]
    g = lens_part('Lens_Front_Element', C, fr, M['glass'], root, crease=40.0)
    g.visible_shadow = False
    lens_part('Lens_Barrel_Inside', C, [(29.3, 95.2), (28.6, 88.0), (27.8, 70.0), (27.8, 60.0)], M['flock'], root)
    # the iris: seven straight blades round a heptagonal opening, a disc of dark satin metal
    n = 7
    ro = 27.8
    import bmesh
    bm = bmesh.new()
    outer = [bm.verts.new((0.0, ro * math.cos(2 * math.pi * k / 64) * MM, ro * math.sin(2 * math.pi * k / 64) * MM))
             for k in range(64)]
    ri = 9.5
    inner = []
    for k in range(64):
        a = 2 * math.pi * k / 64
        # heptagon radius at this angle
        sector = 2 * math.pi / n
        local = (a - D(8)) % sector - sector / 2
        r = ri * math.cos(sector / 2) / math.cos(local)
        inner.append(bm.verts.new((0.0, r * math.cos(a) * MM, r * math.sin(a) * MM)))
    for k in range(64):
        j = (k + 1) % 64
        bm.faces.new([outer[k], outer[j], inner[j], inner[k]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    RL.bm_obj(bm, 'Lens_Iris', C, M['iris'], loc=((FRONT + 66.0) * MM, 0.0, AXIS_Z * MM), parent=root)
    # blade seams: thin dark spokes from the opening's corners, slightly curved
    for k in range(n):
        a = 2 * math.pi * k / n + D(8)
        pts = []
        for j in range(7):
            t = j / 6
            rr = ri + (ro - 1.0 - ri) * t
            aa = a + D(22) * t
            pts.append(Vector(((FRONT + 65.95) * MM, rr * math.cos(aa) * MM, (AXIS_Z + rr * math.sin(aa)) * MM)))
        RL.tube(f'Lens_Iris_Seam_{k}', C, pts, 0.18 * MM, M['flock'], sides=5, parent=root)
    # an inner element behind the iris, a dark coated dome
    inner_el = [(0.0, 60.4)] + [(18.0 * k / 12, 60.4 - 1.6 * (k / 12) ** 2) for k in range(1, 13)] + [(18.0, 57.0)]
    lens_part('Lens_Inner_Element', C, inner_el, M['inner'], root)


def build_body(M, C, root):
    P.rbox('Cam_Body', C, (40.0, 126.0, 66.0), (0.0, -1.0, 33.0), M['body'], 5.5, seg=5, parent=root)
    P.rbox('Cam_Top_Cover', C, (41.0, 127.0, 17.0), (0.0, -1.0, 72.0), M['top'], 4.5, seg=5, parent=root)
    # the viewfinder hump: a sloped prism over the lens, and its eyecup behind
    P.loft('Cam_Hump', C, P.rounded_rect(36.0, 44.0, 4.0, cx=-6.0), 78.0, P.rounded_rect(26.0, 33.0, 4.0, cx=-11.0),
           101.0, M['top'], bev=2.6, seg=4, parent=root)
    P.rbox('Cam_Eyecup', C, (9.0, 40.0, 27.0), (-27.5, 0.0, 89.0), M['rubber'], 3.5, seg=4, parent=root)
    # the front leatherette and the grip
    P.rbox('Cam_Front_Leather', C, (1.2, 112.0, 50.0), (FRONT - 0.15, 2.0, 33.0), M['leather'], 0.35, seg=2,
           parent=root)
    # the connector door on the +Y end: a rubber flap a hair proud, its outline a fine groove
    P.rbox('Cam_Port_Door', C, (28.0, 1.2, 36.0), (-3.0, 61.95, 30.0), M['rubber'], 0.5, seg=3, parent=root)
    P.rbox('Cam_Grip', C, (32.0, 25.0, 70.0), (30.0, -52.0, 36.0), M['leather'], 11.0, seg=6, parent=root)
    # rear screen
    P.rbox('Cam_LCD', C, (1.2, 78.0, 52.0), (-20.4, 6.0, 34.0), M['lcd'], 1.5, seg=2, parent=root)
    # hot shoe on the hump
    P.rbox('Cam_Shoe', C, (19.0, 20.0, 1.6), (-8.0, 0.0, 101.6), M['mount'], 0.4, seg=2, parent=root)
    for s in (-1, 1):
        P.rbox(f'Cam_Shoe_Rail_{s}', C, (19.0, 2.2, 2.4), (-8.0, s * 9.0, 103.4), M['mount'], 0.4, seg=2,
               parent=root)
    # dials: knurled rims, satin caps with plain ticks
    for name, (x, y, r, h) in (('Mode', (-3.0, 36.0, 12.5, 8.5)), ('Comp', (-3.0, -32.0, 11.0, 7.5))):
        z0 = 80.5
        P.lathe_obj(f'Cam_Dial_{name}', C, [(0.0, 0.0), (r - 0.5, 0.0), (r, 0.6), (r, h - 0.9), (r - 0.6, h)],
                    M['knurl'], seg=160, loc=(x * MM, y * MM, z0 * MM), parent=root)
        P.lathe_obj(f'Cam_Dial_{name}_Cap', C, [(r - 0.6, h), (r - 1.4, h + 0.4), (0.0, h + 0.6)], M['top'],
                    seg=96, loc=(x * MM, y * MM, z0 * MM), parent=root)
        for k in range(24):
            a = 2 * math.pi * k / 24
            ln = 2.6 if k % 6 == 0 else 1.5
            rr = r - 2.2 - ln / 2
            RL.box(f'Cam_Dial_{name}_Tick_{k}', C, (ln * MM, 0.45 * MM, 0.25 * MM),
                   ((x + rr * math.cos(a)) * MM, (y + rr * math.sin(a)) * MM, (z0 + h + 0.45) * MM), M['tick'],
                   rot=(0, 0, a), parent=root)
    # rear command wheel, half sunk in the cover's back edge
    P.lathe_obj('Cam_Rear_Wheel', C, [(0.0, -3.0), (8.6, -3.0), (9.2, -2.4), (9.2, 2.4), (8.6, 3.0), (0.0, 3.0)],
                M['knurl'], seg=128, loc=(-19.5 * MM, -52.0 * MM, 79.0 * MM), parent=root)
    # shutter button in a collar on the grip's crown, tipped forward with it
    sb = RL.empty('Cam_Shutter', C, (36.0 * MM, -52.0 * MM, 70.5 * MM), (0, D(14), 0), parent=root)
    P.lathe_obj('Cam_Shutter_Collar', C, [(5.2, 0.0), (8.4, 0.0), (8.8, 0.5), (8.8, 2.8), (8.2, 3.4), (5.2, 3.4)],
                M['top'], seg=96, parent=sb)
    RL.box('Cam_Shutter_Lever', C, (7.0 * MM, 4.0 * MM, 2.6 * MM), (9.5 * MM, 0.0, 1.7 * MM), M['top'], parent=sb)
    P.lathe_obj('Cam_Shutter_Button', C, [(0.0, 0.0), (5.0, 0.0), (5.0, 3.6), (4.2, 4.4), (0.0, 4.8)],
                M['chrome'], seg=96, parent=sb)
    # lens release button and an assist-lamp window, plain
    P.lathe_obj('Cam_Release', C, [(0.0, 0.0), (4.4, 0.0), (4.4, 1.8), (3.8, 2.4), (0.0, 2.5)], M['mount'],
                     seg=64, axis='X', loc=((FRONT + 0.9) * MM, 38.0 * MM, 14.0 * MM), parent=root)
    P.lathe_obj('Cam_Lamp', C, [(0.0, 0.0), (3.0, 0.0), (3.0, 0.6), (0.0, 0.7)], M['lcd'], seg=48, axis='X',
                loc=((FRONT + 1.0) * MM, -33.0 * MM, 60.0 * MM), parent=root)
    # strap lugs on both ends of the top cover
    for s in (-1, 1):
        y = (63.0 if s > 0 else -65.0)
        RL.box(f'Cam_Lug_Base_{s}', C, (8.0 * MM, 3.0 * MM, 8.0 * MM), (0.0, y * MM, 69.0 * MM), M['top'],
               parent=root)
        RL.torus(f'Cam_Lug_{s}', C, 4.2 * MM, 1.0 * MM, (0.0, (y + s * 4.0) * MM, 69.0 * MM), M['chrome'],
                 rot=(D(90), 0, 0), seg=48, sides=10, parent=root)


# ------------------------------------------------------------------------------------------------
# the tripod (local: origin on the desk under the column)
# ------------------------------------------------------------------------------------------------

BALL_Z = 172.0


def build_tripod(M, C, root, leg_az):
    P.lathe_obj('Tripod_Hub', C, [(0.0, 110.0), (17.0, 110.0), (19.0, 112.0), (19.0, 124.0), (17.0, 127.0),
                                  (10.0, 129.0), (0.0, 129.0)], M['hub'], seg=96, parent=root)
    P.lathe_obj('Tripod_Column', C, [(0.0, 128.0), (8.5, 128.0), (8.5, 146.5), (0.0, 146.5)], M['alu'], seg=64,
                parent=root)
    for k, a in enumerate(leg_az):
        d = Vector((math.cos(a), math.sin(a), 0.0))
        top = d * 17.0 * MM + Vector((0, 0, 117.0 * MM))
        foot = d * 118.0 * MM + Vector((0, 0, 7.0 * MM))
        axis = (foot - top).normalized()
        L = (foot - top).length
        # clevis on the hub and its pin
        cl = RL.box(f'Tripod_Clevis_{k}', C, (12.0 * MM, 13.0 * MM, 15.0 * MM), tuple(top), M['hub'], parent=root)
        cl.rotation_euler = (0, 0, a)
        RL.bevel(cl, 2.0 * MM, segments=3, angle=30)
        side = Vector((-math.sin(a), math.cos(a), 0.0))
        pin = RL.cyl(f'Tripod_Pin_{k}', C, 2.4 * MM, 15.0 * MM, tuple(top), M['mount'], seg=24, parent=root)
        P.orient(pin, side)
        up = top + axis * 6.0 * MM
        mid = top + axis * L * 0.56
        RL.tube(f'Tripod_Leg_Upper_{k}', C, [up, mid + axis * 4.0 * MM], 5.6 * MM, M['alu'], sides=32, parent=root)
        RL.tube(f'Tripod_Leg_Lower_{k}', C, [mid, foot - axis * 8.0 * MM], 4.5 * MM, M['alu'], sides=32,
                parent=root)
        col = P.lathe_obj(f'Tripod_Collar_{k}', C, [(4.5, -7.0), (6.6, -7.0), (7.2, -6.0), (7.2, 6.0), (6.6, 7.0),
                                                    (4.5, 7.0)], M['collar'], seg=96, parent=root)
        col.location = mid
        P.orient(col, axis)
        ft = P.lathe_obj(f'Tripod_Foot_{k}', C, [(0.0, -10.0), (4.4, -10.0), (6.4, -3.0), (6.8, 0.0), (6.0, 1.8),
                                                 (3.0, 3.2), (0.0, 3.4)], M['rubber'], seg=64, parent=root)
        ft.location = foot - axis * 1.0 * MM
        P.orient(ft, axis)
    # ball head: base and socket, lock knob, the ball
    P.lathe_obj('Head_Base', C, [(0.0, 146.0), (16.0, 146.0), (17.2, 147.4), (17.2, 159.5), (16.0, 161.5),
                                 (12.6, 163.6), (11.0, 165.0), (0.0, 165.0)], M['head'], seg=128, parent=root)
    RL.sphere('Head_Ball', C, 12.2 * MM, (0.0, 0.0, BALL_Z * MM), M['ball'], seg=96, rings=48, parent=root)
    return root


def head_knobs(M, C, root, towards):
    """The ball head's knurled lock knob, turned towards `towards` (tripod-local, horizontal), and a smaller pan
    lock a quarter turn round; set B's knurled knob (render_skills.knob)."""
    S = P.skills()
    t = Vector((towards.x, towards.y, 0.0)).normalized()
    side = Vector((-t.y, t.x, 0.0))
    for name, d, z, r, h in (('Head_Lock', t, 155.0, 7.2, 11.0), ('Head_Pan_Lock', side, 149.5, 4.6, 7.0)):
        stem = RL.tube(f'{name}_Stem', C, [d * 15.0 * MM + Vector((0, 0, z * MM)),
                                         d * 20.5 * MM + Vector((0, 0, z * MM))], 2.6 * MM, M['head'], sides=24,
                       parent=root)
        kb = S.knob(name, C, d * 19.5 * MM + Vector((0, 0, z * MM)), d, M, r=r, h=h)
        kb.parent = root


def build_head(M, C, head):
    """Above the ball, tilted with the camera: the neck, the platform, the clamp and its lever."""
    P.lathe_obj('Head_Neck', C, [(0.0, 0.0), (6.6, 0.0), (6.6, 19.0), (9.0, 20.5), (0.0, 20.5)], M['ball'], seg=64,
                parent=head)
    P.lathe_obj('Head_Platform', C, [(0.0, 20.0), (19.0, 20.0), (20.0, 21.0), (20.0, 27.8), (19.0, 28.8),
                                     (0.0, 28.8)], M['head'], seg=128, parent=head)
    P.rbox('Head_Clamp', C, (44.0, 42.0, 6.0), (0.0, 0.0, 31.8), M['head'], 1.2, seg=3, parent=head)
    P.rbox('Head_Plate', C, (40.0, 38.0, 3.2), (0.0, 0.0, 36.4), M['alu'], 0.8, seg=2, parent=head)
    lv = P.lathe_obj('Head_Clamp_Knob', C, [(0.0, 0.0), (6.0, 0.0), (6.6, 0.8), (6.6, 7.4), (5.6, 8.2), (0.0, 8.4)],
                     M['knurl'], seg=96, parent=head)
    lv.location = (0.0, 22.0 * MM, 31.8 * MM)
    lv.rotation_euler = (D(-90), 0, 0)


def main():
    K.start(OPT)
    M = materials()
    CC = RL.coll('Camera')
    CT = RL.coll('Tripod')
    to_cam, fwd, right = K.RH.basis(OPT)
    a = D(OPT['aim'])
    lens_dir = -right * math.cos(a) - fwd * math.sin(a)
    yaw = math.atan2(lens_dir.y, lens_dir.x)
    troot = RL.empty('Tripod', CT, (0, 0, 0), (0, 0, yaw))
    # legs: two spread towards the viewer, one behind
    toward = math.atan2(-fwd.y, -fwd.x) - yaw + D(OPT['legs'])
    build_tripod(M, CT, troot, [toward + D(62), toward - D(58), toward + D(182)])
    # the lock knob faces the viewer's right, where the key and the strips find its knurl
    kd = -fwd * 0.45 + right * 0.9
    head_knobs(M, CT, troot, Vector((kd.x * math.cos(-yaw) - kd.y * math.sin(-yaw),
                                     kd.x * math.sin(-yaw) + kd.y * math.cos(-yaw), 0.0)))
    head = RL.empty('Head', CT, (0, 0, BALL_Z * MM), (0, D(OPT['pitch']), 0), parent=troot)
    build_head(M, CT, head)
    croot = RL.empty('Camera_Body', CC, (2.0 * MM, 0.0, 38.0 * MM), (0, 0, 0), parent=head)
    build_body(M, CC, croot)
    build_lens(M, CC, croot)
    K.catcher(0.0, size=0.9)
    target = Vector((0.0, 0.0, OPT['tz'])) - right * OPT['tr'] - fwd * OPT['tf']
    focus = Vector((0, 0, 0.25))
    link = bpy.data.collections.new('Camera_Lit')
    link.children.link(CC)
    link.children.link(CT)
    K.lights(OPT, target, focus, OPT['scale'], link, rim_link=CC, key_fwd=OPT['kf'])
    K.strips(OPT, focus, link, [(-55.0, 0.55, 0.12, 0.10, 0.70, OPT['strip']),
                                (115.0, 0.60, 0.20, 0.06, 0.70, OPT['strip'] * 0.6)])
    cam = K.camera(OPT, target)
    K.shift(cam, OPT['sx'], OPT['sy'])
    # a small violet card where the front element mirrors the view (render_hero's card, for this lens): a soft
    # crescent on the coated glass, seen only in reflections, lighting nothing else
    bpy.context.view_layer.update()
    mw = croot.matrix_world
    lc = mw @ Vector(((FRONT + 100.0) * MM, 0.0, AXIS_Z * MM))
    n = (mw.to_3x3() @ Vector((1, 0, 0))).normalized()
    d = (lc - cam.location).normalized()
    r = d - 2 * d.dot(n) * n
    gp = lc + r * 0.20 + Vector((0, 0, 0.05)) - right * 0.035
    g = RL.light('Glass_Card', RL.coll('Lights'), 'AREA', gp, rot=RL.look_at_rot(gp, lc), energy=OPT['glint'],
                 color=K.VIOLET_CARD, size=0.20, size_y=0.11, diffuse=False)
    g.data.shape = 'ELLIPSE'
    g.light_linking.receiver_collection = CC
    K.render(OPT, 'camera')


if __name__ == '__main__':
    main()
