"""Work: a stack of three rack-mounted computer units (the room's compute rack, ROOM.md: generic boxes, no marks),
with small violet status lights and a few patch cables.

Three 19-inch units, 5U in all, on 0.8 mm gaps: a 2U compute unit on top (a perforated front behind a raised frame,
a power button with a violet ring, two status lights, pull handles, a vented lid with a seam and three screws),
a 1U switch (two rows of twelve ports with
link lights, four module cages; three patch cables plugged in, curving down in front of the stack and away), a 2U
storage unit (twelve drive carriers, each with its own perforated face, latch and activity light). Light grey
powder-coated fronts (under the violet key they come out the Research paper's lavender), darker carriers, painted
steel bodies, rack ears with pan-head screws. No text, logos or marks anywhere. The amber rim is linked to the
pull handles and the cables only.

Seen from the front left, a little above, so the stack recedes to the left and its right end runs off the frame.
"""
import math
import random

from mathutils import Matrix, Vector

import common as C
import shapes as SH
import room_lib as RL

D = math.radians
U = 0.04445
W_EARS, W_BODY, DEPTH = 0.4826, 0.440, 0.50
GAP = 0.0008
T_PLATE = 0.003

DEFAULTS = {'cam_az': -62.0, 'cam_el': 27.0, 'cam_dist': 1.10, 'lens': 70.0, 'shift_x': -0.15, 'shift_y': 0.04,
            'yaw': -12.0, 'key_r': -0.42, 'key_f': -0.05, 'key_u': 0.50, 'key_radius': 0.16}


def perforated(name, metal_col, hole_col=(0.0015, 0.0015, 0.002), pitch=0.0042, r=0.33, rough=0.34, metal=1.0):
    """Perforated sheet: round holes on a staggered (hex) grid in the object's X-Z plane, the holes dark."""
    m, nt, p, out = RL.new_mat(name)
    tc = RL.N(nt, 'ShaderNodeTexCoord', -1600, 0)
    sep = RL.N(nt, 'ShaderNodeSeparateXYZ', -1400, 0)
    RL.L(nt, tc.outputs['Object'], sep.inputs[0])
    u = RL.math_node(nt, 'DIVIDE', sep.outputs['X'], pitch)
    v = RL.math_node(nt, 'DIVIDE', sep.outputs['Z'], pitch * 0.8660)
    row = RL.math_node(nt, 'FLOOR', v)
    u = RL.math_node(nt, 'ADD', u, RL.math_node(nt, 'MULTIPLY', RL.math_node(nt, 'FLOORED_MODULO', row, 2.0), 0.5))
    fu = RL.math_node(nt, 'SUBTRACT', RL.math_node(nt, 'FRACT', u), 0.5)
    fv = RL.math_node(nt, 'MULTIPLY', RL.math_node(nt, 'SUBTRACT', RL.math_node(nt, 'FRACT', v), 0.5), 0.8660)
    d = RL.math_node(nt, 'SQRT', RL.math_node(nt, 'ADD', RL.math_node(nt, 'MULTIPLY', fu, fu),
                                              RL.math_node(nt, 'MULTIPLY', fv, fv)))
    hole = RL.N(nt, 'ShaderNodeMapRange', -400, 0, Value=d, From_Min=r + 0.03, From_Max=r - 0.03)
    h = hole.outputs[0]
    RL.L(nt, RL.mix_rgb(nt, h, metal_col, hole_col), p.inputs['Base Color'])
    RL.L(nt, RL.math_node(nt, 'MULTIPLY_ADD', h, 0.5, rough), p.inputs['Roughness'])
    RL.L(nt, RL.math_node(nt, 'MULTIPLY', RL.math_node(nt, 'SUBTRACT', 1.0, h), metal), p.inputs['Metallic'])
    b = RL.N(nt, 'ShaderNodeBump', -200, -300, Strength=0.7, Distance=0.0006)
    RL.L(nt, RL.math_node(nt, 'SUBTRACT', 1.0, h), b.inputs['Height'])
    RL.L(nt, b.outputs[0], p.inputs['Normal'])
    return m


def paint(name, col, rough=0.42, coat=0.12, grain=0.04):
    """Fine-textured powder coat: base colour with a faint mottle and an orange-peel bump."""
    m, nt, p, out = RL.new_mat(name)
    tc = RL.N(nt, 'ShaderNodeTexCoord', -1200, 0)
    nz = RL.N(nt, 'ShaderNodeTexNoise', -900, 0, Vector=tc.outputs['Object'], Scale=1400.0, Detail=3.0)
    broad = RL.N(nt, 'ShaderNodeTexNoise', -900, -250, Vector=tc.outputs['Object'], Scale=12.0, Detail=2.0)
    RL.L(nt, RL.mix_rgb(nt, broad.outputs['Factor'], tuple(c * 0.92 for c in col), tuple(c * 1.06 for c in col)),
         p.inputs['Base Color'])
    b = RL.N(nt, 'ShaderNodeBump', -300, -300, Strength=grain, Distance=0.0003)
    RL.L(nt, nz.outputs['Factor'], b.inputs['Height'])
    RL.L(nt, b.outputs[0], p.inputs['Normal'])
    RL.set_p(nt, p, rough=rough, coat=coat, coat_rough=0.25, spec=0.5)
    return m


def materials():
    M = {}
    # light grey powder-coated fronts (under the violet key they turn the Research paper's lavender), darker
    # drive carriers, mid-dark painted steel bodies, perforated graphite where the air goes in
    M['front'] = paint('Work_Front', (0.29, 0.29, 0.32))
    M['front_dark'] = paint('Work_Front_Dark', (0.11, 0.11, 0.125))
    M['body'] = paint('Work_Body', (0.050, 0.050, 0.058), rough=0.48, coat=0.2, grain=0.06)
    M['grille'] = perforated('Work_Grille', (0.10, 0.10, 0.115), pitch=0.0042, r=0.31)
    M['grille_fine'] = perforated('Work_Grille_Fine', (0.16, 0.16, 0.18), pitch=0.0030, r=0.30)
    M['steel'] = C.principled('Work_Screw', (0.34, 0.34, 0.37), rough=0.28, metal=1.0)
    M['alu'] = C.principled('Work_Handle', (0.50, 0.50, 0.54), rough=0.22, metal=1.0)
    M['hole'] = C.principled('Work_Port_Hole', (0.002, 0.002, 0.003), rough=0.9, spec=0.1)
    M['shield'] = C.principled('Work_Port_Shield', (0.30, 0.30, 0.32), rough=0.3, metal=1.0)
    M['plastic'] = C.principled('Work_Plastic', (0.012, 0.012, 0.016), rough=0.4, spec=0.5)
    M['led_on'] = RL.emission('Work_LED_Violet', (0.20, 0.075, 1.0), 7.0)
    M['led_soft'] = RL.emission('Work_LED_Violet_Soft', (0.20, 0.075, 1.0), 2.0)
    M['led_off'] = C.principled('Work_LED_Off', (0.012, 0.010, 0.030), rough=0.08, coat=1.0, coat_rough=0.02)
    M['cable'] = [C.principled('Work_Cable_A', (0.020, 0.019, 0.034), rough=0.42, coat=0.25, coat_rough=0.35),
                  C.principled('Work_Cable_B', (0.040, 0.034, 0.095), rough=0.40, coat=0.25, coat_rough=0.35),
                  C.principled('Work_Cable_C', (0.012, 0.012, 0.015), rough=0.46, coat=0.25, coat_rough=0.35)]
    M['boot'] = C.principled('Work_Boot', (0.035, 0.034, 0.05), rough=0.32, spec=0.5)
    M['plug'] = C.principled('Work_Plug', (0.32, 0.31, 0.36), rough=0.15, trans=0.6, ior=1.5, spec=0.5)
    return M


class Bag:
    """Collects bmeshes per material key and makes one object of each."""

    def __init__(self):
        self.d = {}

    def add(self, key, bm):
        self.d.setdefault(key, []).append(bm)

    def emit(self, M, C_, parent, prefix, colls=None):
        for key, lst in self.d.items():
            C_k = (colls or {}).get(key, C_)
            mat = M[key] if not isinstance(key, tuple) else M[key[0]][key[1]]
            nm = prefix + '_' + (key if isinstance(key, str) else f'{key[0]}_{key[1]}')
            smooth = key in ('alu', 'steel') or isinstance(key, tuple) or key in ('boot',)
            SH.obj(lst, nm, C_k, mat, smooth=smooth, parent=parent, crease=40.0 if smooth else None)


def screws(bag, x, zs):
    for z in zs:
        head = RL.lathe_bm([(0.0, 0.0022), (0.0030, 0.0021), (0.0040, 0.0016), (0.0043, 0.0008), (0.0043, 0.0),
                            (0.0, 0.0)], seg=40)
        bag.add('steel', SH.xform(head, (x, -T_PLATE, z), Matrix.Rotation(D(90), 3, 'X')))
        for a in (0.0, 90.0):
            slot = SH.rbox_bm((0.0050, 0.0008, 0.0009))
            SH.xform(slot, (x, -T_PLATE - 0.0023, z), Matrix.Rotation(D(a + 20), 3, 'Y'))
            bag.add('hole', slot)


def handle(bag, x, zc, span):
    pts = [(x, -T_PLATE, zc - span / 2), (x, -0.021, zc - span / 2), (x, -0.021, zc + span / 2),
           (x, -T_PLATE, zc + span / 2)]
    path = SH.resample(SH.rounded_path(pts, 0.007, 10), 0.0015)
    bag.add('alu', RL.tube_bm(path, 0.0034, sides=20, cap=True))


def plate(bag, z0, h):
    zc = z0 + h / 2
    bag.add('front', SH.rbox_bm((W_EARS, T_PLATE, h - GAP), (0, -T_PLATE / 2, zc), bev=0.0006, seg=2))
    bag.add('body', SH.rbox_bm((W_BODY, DEPTH, h - GAP), (0, DEPTH / 2, zc), bev=0.0012, seg=2))
    ex = W_EARS / 2 - 0.0107
    nu = round(h / U)
    zs = []
    for k in range(nu):
        zs += [z0 + k * U + 0.00635, z0 + k * U + 0.0381]
    for s in (-1, 1):
        screws(bag, s * ex, zs)
    return zc


def compute_unit(bag, rng, z0):
    h = 2 * U
    zc = plate(bag, z0, h)
    for s in (-1, 1):
        handle(bag, s * (W_EARS / 2 - 0.0107), zc, 0.050)
    # perforated front inside a raised frame
    x0, x1 = -0.198, 0.112
    hz = h - 0.026
    fr = 0.004
    for (cx, cz, sx, sz) in (((x0 + x1) / 2, zc + hz / 2 + fr / 2, x1 - x0 + 2 * fr, fr),
                             ((x0 + x1) / 2, zc - hz / 2 - fr / 2, x1 - x0 + 2 * fr, fr),
                             (x0 - fr / 2, zc, fr, hz), (x1 + fr / 2, zc, fr, hz)):
        bag.add('front', SH.rbox_bm((sx, 0.0022, sz), (cx, -T_PLATE - 0.0011, cz), bev=0.0005))
    g = RL.plane_bm(x1 - x0, hz)
    SH.xform(g, (((x0 + x1) / 2), -T_PLATE - 0.0004, zc), Matrix.Rotation(D(90), 3, 'X'))
    bag.add('grille', g)
    # power button with a violet ring, two status lights, a recessed service button
    bx = 0.168
    bag.add('front_dark', SH.cyl_y_bm(0.0062, 0.0030, (bx, -T_PLATE - 0.0015, zc + 0.006), seg=48))
    ring = RL.lathe_bm([(0.0064, 0.0), (0.0072, 0.0), (0.0072, 0.0006), (0.0064, 0.0006)], seg=64,
                       close_bottom=False, close_top=False)
    SH.xform(ring, (bx, -T_PLATE - 0.0001, zc + 0.006), Matrix.Rotation(D(90), 3, 'X'))
    bag.add('led_soft', ring)
    for i, on in enumerate((True, False, True)):
        bag.add('led_on' if on else 'led_off', SH.rbox_bm((0.0026, 0.0010, 0.0016),
                                                          (0.150 + i * 0.012, -T_PLATE - 0.0005, zc - 0.017),
                                                          bev=0.0003))
    bag.add('hole', SH.cyl_y_bm(0.0016, 0.0008, (0.192, -T_PLATE - 0.0004, zc - 0.017), seg=24))


def switch_unit(bag, rng, z0):
    h = U
    zc = plate(bag, z0, h)
    ports = []
    for row in range(2):
        for col in range(12):
            x = -0.170 + col * 0.0150 + (col // 6) * 0.010
            z = zc + (0.0068 if row == 0 else -0.0068)
            pw, ph = 0.0120, 0.0098
            # the port's shield frame (four thin bars) around a dark opening
            for (cx, cz, sx, sz) in ((x, z + ph / 2, pw + 0.001, 0.0005), (x, z - ph / 2, pw + 0.001, 0.0005),
                                     (x - pw / 2, z, 0.0005, ph), (x + pw / 2, z, 0.0005, ph)):
                bag.add('shield', SH.rbox_bm((sx, 0.0012, sz), (cx, -T_PLATE - 0.0006, cz)))
            bag.add('hole', SH.rbox_bm((pw, 0.0006, ph), (x, -T_PLATE - 0.0002, z)))
            # the latch notch, and the link light in the corner
            bag.add('plastic', SH.rbox_bm((0.0040, 0.0008, 0.0016),
                                          (x, -T_PLATE - 0.0005, z + (ph / 2 - 0.0012) * (1 if row else -1))))
            lit = rng.random() < 0.55
            bag.add('led_on' if lit else 'led_off',
                    SH.rbox_bm((0.0016, 0.0008, 0.0012), (x + pw / 2 - 0.0016, -T_PLATE - 0.0008,
                                                         z + (ph / 2 - 0.0013) * (-1 if row else 1)), bev=0.0002))
            ports.append((row, col, x, z))
    for k in range(4):
        x = 0.088 + k * 0.0190
        bag.add('shield', SH.rbox_bm((0.0150, 0.0030, 0.0095), (x, -T_PLATE - 0.0015, zc + 0.0040), bev=0.0003))
        bag.add('hole', SH.rbox_bm((0.0132, 0.0008, 0.0076), (x, -T_PLATE - 0.0028, zc + 0.0040)))
        bag.add('led_on' if k != 2 else 'led_off',
                SH.rbox_bm((0.0016, 0.0008, 0.0012), (x, -T_PLATE - 0.0008, zc - 0.0105), bev=0.0002))
    return ports


def storage_unit(bag, rng, z0):
    h = 2 * U
    zc = plate(bag, z0, h)
    for s in (-1, 1):
        handle(bag, s * (W_EARS / 2 - 0.0107), zc, 0.050)
    cw, ch = 0.1005, 0.0268
    for row in range(3):
        for col in range(4):
            x = -0.1530 + col * (cw + 0.0015)
            z = zc + (1 - row) * (ch + 0.0012)
            bag.add('front_dark', SH.rbox_bm((cw, 0.0040, ch), (x, -T_PLATE - 0.0020, z), bev=0.0007, seg=2))
            g = RL.plane_bm(cw * 0.56, ch - 0.007)
            SH.xform(g, (x - cw * 0.17, -T_PLATE - 0.0041, z), Matrix.Rotation(D(90), 3, 'X'))
            bag.add('grille_fine', g)
            # latch lever and its release button, the activity light at the carrier's right end
            bag.add('front', SH.rbox_bm((0.030, 0.0030, 0.0085), (x + cw * 0.27, -T_PLATE - 0.0055, z - 0.0035),
                                             bev=0.0008, seg=2))
            bag.add('plastic', SH.rbox_bm((0.0055, 0.0022, 0.0055), (x + cw * 0.40, -T_PLATE - 0.0050, z + 0.0060),
                                          bev=0.0006))
            lit = rng.random() < 0.6
            bag.add('led_on' if lit else 'led_off',
                    SH.rbox_bm((0.0012, 0.0009, 0.0040), (x + cw * 0.47, -T_PLATE - 0.0045, z + 0.0050),
                               bev=0.0002))


def lid(bag, zt):
    """The top unit's lid: a seam across it, pressed vent slots over the back half, three screws along the front."""
    bag.add('hole', SH.rbox_bm((W_BODY - 0.006, 0.0011, 0.0004), (0.0, 0.205, zt + 0.0001)))
    for r in range(6):
        for c in range(13):
            x = -0.168 + c * 0.028 + (0.014 if r % 2 else 0.0)
            if abs(x) > 0.18:
                continue
            bag.add('hole', SH.rbox_bm((0.019, 0.0032, 0.0004), (x, 0.262 + r * 0.026, zt + 0.0001), bev=0.0012))
            bag.add('body', SH.rbox_bm((0.0215, 0.0011, 0.0006), (x, 0.262 + r * 0.026 + 0.0021, zt + 0.0002),
                                       bev=0.0003))
    for x in (-0.16, 0.0, 0.16):
        head = RL.lathe_bm([(0.0, 0.0006), (0.0026, 0.0005), (0.0030, 0.0), (0.0, 0.0)], seg=32)
        bag.add('steel', SH.xform(head, (x, 0.012, zt)))
        bag.add('hole', SH.rbox_bm((0.0034, 0.0006, 0.0003), (x, 0.012, zt + 0.0007)))


def patch_cables(bag, ports, z_floor):
    picks = [(0, 1, 0), (1, 3, 1), (0, 7, 2)]
    for i, (row, col, kind) in enumerate(picks):
        x, z = next((p[2], p[3]) for p in ports if p[0] == row and p[1] == col)
        y0 = -T_PLATE
        # the plug's clear body in the port, the boot, then the cable sweeping down and away to the right
        bag.add('plug', SH.rbox_bm((0.0112, 0.012, 0.0090), (x, y0 - 0.004, z), bev=0.0008, seg=2))
        boot = RL.lathe_bm([(0.0, 0.0), (0.0052, 0.0), (0.0050, 0.008), (0.0040, 0.018), (0.0032, 0.024),
                            (0.0, 0.024)], seg=32)
        SH.xform(boot, (x, y0 - 0.010, z), Matrix.Rotation(D(90), 3, 'X'))
        bag.add('boot', boot)
        p0 = Vector((x, y0 - 0.032, z))
        drop = 0.06 + 0.035 * i
        end = Vector((x + 0.20 + 0.06 * i, -0.090 - 0.035 * i, z_floor + 0.003))
        pts = SH.bezier(p0, p0 + Vector((0.0, -0.05 - 0.01 * i, -0.01)),
                        Vector((x + 0.05 + 0.02 * i, -0.08 - 0.03 * i, z_floor + drop)), end, n=80)
        pts = [Vector((0, 0, 0)) + q for q in pts]
        pts += [end + Vector((0.08, -0.02 * i, 0.0)), end + Vector((0.20, -0.05 * i, 0.0))]
        bag.add(('cable', kind), RL.tube_bm(SH.resample(pts, 0.003), 0.0029, sides=16, cap=True))


def build(opt):
    M = materials()
    Cn = RL.coll('Rack')
    root = RL.empty('Rack', Cn, (0, 0, 0), (0, 0, D(opt['yaw'])))
    rng = random.Random(5)
    bag = Bag()
    z = 0.0
    storage_unit(bag, rng, z)
    z += 2 * U
    ports = switch_unit(bag, rng, z)
    z += U
    compute_unit(bag, rng, z)
    lid(bag, z + 2 * U - GAP / 2)
    patch_cables(bag, ports, 0.0)
    rimc = RL.coll('Rack_Handles')
    rim_keys = {'alu': rimc, ('cable', 0): rimc, ('cable', 1): rimc, ('cable', 2): rimc, 'boot': rimc}
    bag.emit(M, Cn, root, 'Rack', colls=rim_keys)
    C.RH.shadow_catcher(0.0)
    rot = Matrix.Rotation(D(opt['yaw']), 3, 'Z')
    aim = rot @ Vector((0.0, 0.0, 0.12))
    C.lights(opt, aim, 2.4, 'Rack_Handles', card_coll='Rack', key_at=(-0.42, -0.05, 0.50), key_radius=0.16)
    C.camera(opt, aim)
