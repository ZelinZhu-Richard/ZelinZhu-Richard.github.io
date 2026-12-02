"""Art: the telescope on its tripod (the room's mezzanine telescope, ROOM.md: curiosity, the way out to space),
its tube pointing up and to the right.

The room's model (build_telescope() in room_parts_b.py) is a sketch at room scale; here it is rebuilt at hero scale
with the same parts and colours: a white-enamelled refractor tube with a black objective cell and dew shield, a
two-speed focuser with knurled knobs, a star diagonal and eyepiece, a small finder on a bracket, two hinged tube
rings on a dovetail bar; a single-arm alt-azimuth head with a clutch knob; an aluminium tripod with clamped leg
extensions, rubber feet and an accessory tray holding two spare eyepieces. No text, logos or marks.

Seen from the front left and a little above; the tube rises to the upper right and its dew shield runs into the
frame's right fade, the legs into the bottom fade.
"""
import math

import bmesh
from mathutils import Matrix, Vector

import common as C
import room_lib as RL
import shapes as SH

D = math.radians

DEFAULTS = {'cam_az': -62.0, 'cam_el': 13.0, 'cam_dist': 2.15, 'lens': 70.0, 'shift_x': -0.12, 'shift_y': -0.04,
            'key_r': -0.40, 'key_f': -0.02, 'key_u': 0.48, 'key_radius': 0.12, 'yaw': 28.0, 'elev': 36.0,
            'rim_r': 0.45, 'rim_f': 0.45, 'rim_u': 0.05, 'rim': 1.6}
HEAD_Z = 1.02


def materials():
    M = {}
    m, nt, p, out = RL.new_mat('Art_Enamel')
    tc = RL.N(nt, 'ShaderNodeTexCoord', -1200, 0)
    peel = RL.N(nt, 'ShaderNodeTexNoise', -900, -300, Vector=tc.outputs['Object'], Scale=420.0, Detail=2.0)
    broad = RL.N(nt, 'ShaderNodeTexNoise', -900, 0, Vector=tc.outputs['Object'], Scale=6.0, Detail=2.0)
    RL.L(nt, RL.mix_rgb(nt, broad.outputs['Factor'], (0.40, 0.40, 0.44), (0.45, 0.45, 0.49)), p.inputs['Base Color'])
    b = RL.N(nt, 'ShaderNodeBump', -300, -300, Strength=0.03, Distance=0.0004)
    RL.L(nt, peel.outputs['Factor'], b.inputs['Height'])
    RL.L(nt, b.outputs[0], p.inputs['Normal'])
    RL.set_p(nt, p, rough=0.32, coat=0.65, coat_rough=0.07, spec=0.5)
    M['enamel'] = m
    M['black'] = C.principled('Art_Black_Satin', (0.013, 0.013, 0.017), rough=0.36, spec=0.5, coat=0.3,
                              coat_rough=0.25)
    M['black_gloss'] = C.principled('Art_Black_Gloss', (0.026, 0.025, 0.034), rough=0.30, coat=0.6, coat_rough=0.12)
    M['flock'] = C.principled('Art_Flock', (0.004, 0.004, 0.005), rough=1.0, spec=0.05)
    M['alu'] = C.principled('Art_Alu', (0.42, 0.42, 0.45), rough=0.30, metal=1.0, aniso=0.4)
    M['alu_dark'] = C.principled('Art_Alu_Dark', (0.20, 0.20, 0.22), rough=0.32, metal=1.0)
    M['chrome'] = C.principled('Art_Chrome', (0.62, 0.62, 0.66), rough=0.20, metal=1.0)
    M['rubber'] = C.principled('Art_Rubber', (0.012, 0.012, 0.014), rough=0.72)
    M['lens'] = C.principled('Art_Lens', (0.012, 0.016, 0.035), rough=0.02, coat=1.0, coat_rough=0.0, spec=1.0,
                             coat_tint=(0.62, 0.52, 1.0))
    # knurled black: fine ridges round the knob (a wave along the object's angle) in the normal only
    m, nt, p, out = RL.new_mat('Art_Knurl')
    tc = RL.N(nt, 'ShaderNodeTexCoord', -1200, 0)
    w = RL.N(nt, 'ShaderNodeTexWave', -900, -300, Vector=tc.outputs['UV'], Scale=60.0, Distortion=0.0,
             p_wave_type='BANDS', p_bands_direction='X')
    b = RL.N(nt, 'ShaderNodeBump', -300, -300, Strength=0.6, Distance=0.0006)
    RL.L(nt, w.outputs['Factor'], b.inputs['Height'])
    RL.L(nt, b.outputs[0], p.inputs['Normal'])
    RL.set_p(nt, p, rough=0.42, spec=0.5)
    p.inputs['Base Color'].default_value = (0.014, 0.014, 0.018, 1)
    M['knurl'] = m
    return M


def place_bm(bm, Mx):
    bmesh.ops.transform(bm, matrix=Mx, verts=bm.verts)
    return bm


def lathe(profile, seg=96, crease=28.0):
    return C.RH.lathe_points(profile, seg, crease)


def ota(bag, F):
    """The optical tube in its own frame F (local +Z along the tube, rear cell at z=0, +X up, -Y towards the arm)."""
    R = 0.055
    bag.add('enamel', place_bm(lathe([(R, 0.020), (R, 0.610)], 128), F))
    # two thin black trim bands, one behind the front ring and one ahead of the rear cell
    for z0 in (0.052, 0.566):
        bag.add('black_gloss', place_bm(lathe([(0.0549, z0), (0.0558, z0 + 0.0008), (0.0558, z0 + 0.0042),
                                               (0.0549, z0 + 0.0050)], 128), F))
    # rear cell, objective cell, dew shield (with a rolled lip, flocked inside), the objective
    bag.add('black', place_bm(lathe([(0.030, -0.004), (0.050, -0.004), (0.058, 0.004), (0.0585, 0.026),
                                     (0.0555, 0.030), (0.0552, 0.030)], 128), F))
    bag.add('black', place_bm(lathe([(0.0552, 0.600), (0.0590, 0.604), (0.0594, 0.640), (0.0560, 0.642)], 128), F))
    shield = [(0.0600, 0.622), (0.0640, 0.626), (0.0645, 0.838), (0.0660, 0.843), (0.0655, 0.850),
              (0.0610, 0.852), (0.0602, 0.846), (0.0600, 0.640)]
    bag.add('black_gloss', place_bm(lathe(shield, 128), F))
    bag.add('flock', place_bm(lathe([(0.0599, 0.845), (0.0599, 0.642), (0.050, 0.641)], 128), F))
    bag.add('lens', place_bm(lathe([(0.0, 0.6405), (0.049, 0.6405), (0.049, 0.6380)], 96), F))
    bag.add('black', place_bm(lathe([(0.049, 0.6408), (0.0525, 0.6408), (0.0525, 0.6440), (0.049, 0.6440)], 96), F))
    # focuser: body, drawtube, the knurled two-speed knobs on a cross shaft, the lock screw
    bag.add('black', place_bm(lathe([(0.0, -0.062), (0.034, -0.062), (0.036, -0.058), (0.036, -0.012),
                                     (0.042, -0.008), (0.042, -0.002), (0.030, -0.002)], 96), F))
    bag.add('chrome', place_bm(lathe([(0.0, -0.118), (0.0255, -0.118), (0.0255, -0.060), (0.0, -0.060)], 96), F))
    bag.add('black', place_bm(lathe([(0.0, -0.124), (0.0275, -0.124), (0.0280, -0.114), (0.0262, -0.110),
                                     (0.0, -0.110)], 96), F))
    shaft_z, shaft_x = -0.036, -0.040
    for s in (-1, 1):
        knob = lathe([(0.0, 0.0), (0.017, 0.0), (0.019, 0.003), (0.019, 0.014), (0.017, 0.017), (0.0, 0.017)], 64)
        place_bm(knob, F @ Matrix.Translation((shaft_x, s * 0.040, shaft_z)) @
                 Matrix.Rotation(D(-90 if s > 0 else 90), 4, 'X'))
        bag.add('knurl', knob)
        fine = lathe([(0.0, 0.017), (0.009, 0.017), (0.009, 0.030), (0.0, 0.030)], 48)
        if s > 0:
            place_bm(fine, F @ Matrix.Translation((shaft_x, s * 0.040, shaft_z)) @ Matrix.Rotation(D(-90), 4, 'X'))
            bag.add('knurl', fine)
    bag.add('black', place_bm(SH.rbox_bm((0.020, 0.080, 0.030), (shaft_x + 0.010, 0.0, shaft_z), bev=0.003), F))
    bag.add('chrome', place_bm(lathe([(0.0, 0.0), (0.0035, 0.0), (0.0035, 0.014), (0.0, 0.014)], 24), F @
                              Matrix.Translation((0.033, 0.0, -0.030)) @ Matrix.Rotation(D(90), 4, 'Y')))
    bag.add('black', place_bm(lathe([(0.0, 0.0), (0.006, 0.0), (0.006, 0.008), (0.0, 0.008)], 32), F @
                              Matrix.Translation((0.047, 0.0, -0.030)) @ Matrix.Rotation(D(90), 4, 'Y')))
    # star diagonal (a 90 degree prism housing) turned up, and the eyepiece with its rubber cup
    bag.add('chrome', place_bm(lathe([(0.0, -0.150), (0.0158, -0.150), (0.0158, -0.118), (0.0, -0.118)], 64), F))
    diag = SH.rbox_bm((0.044, 0.040, 0.044), (0.0, 0.0, -0.172), bev=0.006, seg=3)
    bag.add('black_gloss', place_bm(diag, F))
    ep_frame = F @ Matrix.Translation((0.022, 0.0, -0.172)) @ Matrix.Rotation(D(90), 4, 'Y')
    bag.add('black', place_bm(lathe([(0.0, 0.0), (0.020, 0.0), (0.020, 0.012), (0.0, 0.012)], 64), ep_frame))
    bag.add('chrome', place_bm(lathe([(0.0, 0.012), (0.0158, 0.012), (0.0158, 0.030), (0.0, 0.030)], 64), ep_frame))
    bag.add('black', place_bm(lathe([(0.0, 0.030), (0.0200, 0.030), (0.0215, 0.034), (0.0215, 0.060),
                                     (0.0205, 0.064), (0.0, 0.064)], 64), ep_frame))
    bag.add('knurl', place_bm(lathe([(0.0, 0.040), (0.0222, 0.040), (0.0222, 0.054), (0.0, 0.054)], 64), ep_frame))
    bag.add('rubber', place_bm(lathe([(0.0, 0.064), (0.0195, 0.064), (0.0215, 0.072), (0.0225, 0.084),
                                      (0.0170, 0.086), (0.0150, 0.078), (0.0, 0.078)], 64), ep_frame))
    # tube rings (hinged, a knob on the top), the dovetail bar along the arm side
    for z in (0.180, 0.430):
        bag.add('black', place_bm(lathe([(0.0552, z - 0.009), (0.0630, z - 0.009), (0.0640, z - 0.007),
                                         (0.0640, z + 0.007), (0.0630, z + 0.009), (0.0552, z + 0.009)], 128), F))
        bag.add('black', place_bm(SH.rbox_bm((0.014, 0.016, 0.018), (0.068, 0.0, z), bev=0.002), F))
        bag.add('chrome', place_bm(lathe([(0.0, 0.0), (0.0030, 0.0), (0.0030, 0.020), (0.0, 0.020)], 24), F @
                                  Matrix.Translation((0.074, 0.0, z)) @ Matrix.Rotation(D(90), 4, 'Y')))
        bag.add('knurl', place_bm(lathe([(0.0, 0.020), (0.0085, 0.020), (0.0090, 0.024), (0.0090, 0.034),
                                         (0.0, 0.036)], 48), F @ Matrix.Translation((0.074, 0.0, z)) @
                                  Matrix.Rotation(D(90), 4, 'Y')))
        bag.add('black', place_bm(SH.rbox_bm((0.022, 0.020, 0.020), (0.0, -0.070, z), bev=0.002), F))
    bag.add('alu_dark', place_bm(SH.rbox_bm((0.044, 0.012, 0.360), (0.0, -0.086, 0.305), bev=0.002, seg=2), F))
    # finder on its bracket, up and a little towards the camera
    ff = F @ Matrix.Rotation(D(38), 4, 'Z') @ Matrix.Translation((0.092, 0.0, 0.0))
    bag.add('black', place_bm(SH.rbox_bm((0.024, 0.026, 0.060), (-0.022, 0.0, 0.050), bev=0.003), ff))
    bag.add('enamel', place_bm(lathe([(0.0130, 0.000), (0.0130, 0.140)], 64), ff))
    bag.add('black', place_bm(lathe([(0.0, 0.140), (0.0160, 0.140), (0.0165, 0.175), (0.0150, 0.177),
                                     (0.0145, 0.150)], 64), ff))
    bag.add('lens', place_bm(lathe([(0.0, 0.152), (0.0142, 0.152)], 48), ff))
    bag.add('black', place_bm(lathe([(0.0, -0.040), (0.0100, -0.040), (0.0105, -0.010), (0.0135, -0.004),
                                     (0.0135, 0.002), (0.0, 0.002)], 64), ff))
    bag.add('rubber', place_bm(lathe([(0.0, -0.052), (0.0105, -0.052), (0.0110, -0.040), (0.0, -0.040)], 48), ff))


def mount(bag, base, A_far, up, bearing):
    """Single-arm alt-az head: azimuth base on the tripod, an arm on the far side, the altitude bearing and saddle."""
    bag.add('black', place_bm(lathe([(0.0, 0.0), (0.056, 0.0), (0.058, 0.004), (0.058, 0.030), (0.052, 0.036),
                                     (0.040, 0.040), (0.0, 0.040)], 96), Matrix.Translation(base)))
    bag.add('knurl', place_bm(lathe([(0.0, 0.0), (0.010, 0.0), (0.012, 0.004), (0.012, 0.020), (0.0, 0.022)], 48),
                              Matrix.Translation(base + Vector((0, 0, 0.018))) @
                              Matrix.Rotation(D(90), 4, 'Y') @ Matrix.Translation((0, 0, 0.056))))
    # the arm: a tapered box rising from the base's far edge
    a0 = base + up * 0.036 + A_far * 0.040
    a1 = bearing
    zax = (a1 - a0).normalized()
    xax = A_far.cross(zax).normalized()
    Fa = Matrix((tuple(xax) + (0,), tuple(A_far) + (0,), tuple(zax) + (0,), (0, 0, 0, 1))).transposed()
    Fa.translation = a0
    L = (a1 - a0).length
    arm = SH.rbox_bm((0.060, 0.030, L + 0.03), (0.0, 0.0, L / 2), bev=0.008, seg=3)
    for v in arm.verts:
        t = (v.co.z + 0.015) / (L + 0.03)
        v.co.x *= 1.0 - 0.30 * max(0.0, min(1.0, t))
    bag.add('black', place_bm(arm, Fa))
    # altitude bearing disc, its clutch knob, and the saddle plate facing the tube
    Fb = Matrix.Translation(bearing) @ Vector((0, 0, 1)).rotation_difference(-A_far).to_matrix().to_4x4()
    bag.add('black', place_bm(lathe([(0.0, -0.018), (0.050, -0.018), (0.054, -0.014), (0.054, 0.012),
                                     (0.050, 0.016), (0.0, 0.016)], 96), Fb))
    bag.add('alu', place_bm(lathe([(0.0, 0.016), (0.040, 0.016), (0.041, 0.019), (0.0, 0.019)], 96), Fb))
    Fk = Matrix.Translation(bearing) @ Vector((0, 0, 1)).rotation_difference(A_far).to_matrix().to_4x4()
    bag.add('knurl', place_bm(lathe([(0.0, 0.018), (0.026, 0.018), (0.030, 0.024), (0.030, 0.040), (0.024, 0.046),
                                     (0.0, 0.046)], 64), Fk))
    bag.add('chrome', place_bm(lathe([(0.0, 0.046), (0.006, 0.046), (0.006, 0.050), (0.0, 0.050)], 24), Fk))


def tripod(bag, head, angles, foot_r, legs_coll_bag):
    bag.add('black', place_bm(lathe([(0.0, -0.040), (0.050, -0.040), (0.062, -0.030), (0.062, -0.008),
                                     (0.058, 0.0), (0.0, 0.0)], 96), Matrix.Translation(head)))
    tray_pts = []
    for k, a in enumerate(angles):
        d = Vector((math.cos(a), math.sin(a), 0.0))
        hinge = head + d * 0.062 + Vector((0, 0, -0.022))
        foot = Vector((d.x * foot_r, d.y * foot_r, 0.012))
        axis = (foot - hinge).normalized()
        Lg = (foot - hinge).length
        # hinge lug, upper section, the clamp collar and its lever, the extension, rubber foot
        side = d.cross(Vector((0, 0, 1))).normalized()
        bag.add('black', place_bm(SH.rbox_bm((0.030, 0.034, 0.040), (0, 0, 0), bev=0.004), Matrix.Translation(
            hinge + axis * 0.012) @ Vector((0, 0, 1)).rotation_difference(axis).to_matrix().to_4x4()))
        bag.add('chrome', place_bm(lathe([(0.0, -0.022), (0.006, -0.022), (0.006, 0.022), (0.0, 0.022)], 24),
                                   Matrix.Translation(hinge) @ Vector((0, 0, 1)).rotation_difference(side)
                                   .to_matrix().to_4x4()))
        mid = hinge + axis * (Lg * 0.56)
        legs_coll_bag.add('alu', RL.tube_bm([hinge + axis * 0.02, mid], 0.0165, sides=32))
        legs_coll_bag.add('alu', RL.tube_bm([mid, foot - axis * 0.03], 0.0120, sides=32))
        fr = Matrix.Translation(mid) @ Vector((0, 0, 1)).rotation_difference(axis).to_matrix().to_4x4()
        bag.add('black', place_bm(lathe([(0.0158, -0.030), (0.0200, -0.026), (0.0205, 0.020), (0.0175, 0.026),
                                         (0.0125, 0.028)], 64), fr))
        bag.add('black', place_bm(SH.rbox_bm((0.010, 0.020, 0.045), (0.024, 0.0, 0.002), bev=0.003), fr))
        bag.add('rubber', place_bm(lathe([(0.0, -0.012), (0.019, -0.012), (0.020, -0.004), (0.0150, 0.040),
                                          (0.0125, 0.042)], 48), Matrix.Translation(foot) @ Vector((0, 0, 1))
                                   .rotation_difference(axis).to_matrix().to_4x4()))
        tray_pts.append(hinge + axis * (Lg * 0.46))
    # accessory tray on three arms, a centre post up to the head; two eyepieces stand in its holes
    zc = sum(p.z for p in tray_pts) / 3
    c = Vector((0, 0, zc))
    for p in tray_pts:
        legs_coll_bag.add('alu_dark', RL.tube_bm([c, p], 0.007, sides=16))
    tray = SH.prism_bm(SH.rounded_polygon([Vector((0.118 * math.cos(D(120) * k), 0.118 * math.sin(D(120) * k), 0))
                                           for k in range(3)], 0.035), -0.006, 0.008, bev=0.002)
    bag.add('black', place_bm(tray, Matrix.Translation(c) @ Matrix.Rotation(angles[0] + D(60), 4, 'Z')))
    bag.add('alu_dark', RL.tube_bm([c, head + Vector((0, 0, -0.04))], 0.008, sides=16))
    for k in range(2):
        a = angles[0] + D(60) + D(120) * (k + 0.5) + D(40)
        q = c + Vector((math.cos(a) * 0.055, math.sin(a) * 0.055, 0.008))
        bag.add('chrome', place_bm(lathe([(0.0, -0.010), (0.0158, -0.010), (0.0158, 0.004), (0.0, 0.004)], 48),
                                   Matrix.Translation(q)))
        bag.add('black', place_bm(lathe([(0.0, 0.004), (0.020 - 0.002 * k, 0.004), (0.021, 0.040 + 0.01 * k),
                                         (0.0, 0.040 + 0.01 * k)], 48), Matrix.Translation(q)))
        bag.add('rubber', place_bm(lathe([(0.0, 0.040 + 0.01 * k), (0.019, 0.040 + 0.01 * k),
                                          (0.020, 0.052 + 0.01 * k), (0.0, 0.050 + 0.01 * k)], 48),
                                   Matrix.Translation(q)))


class Bag:
    def __init__(self):
        self.d = {}

    def add(self, k, bm):
        self.d.setdefault(k, []).append(bm)

    def emit(self, M, Cn, prefix, colls=None):
        for k, lst in self.d.items():
            SH.obj(lst, f'{prefix}_{k}', (colls or {}).get(k, Cn), M[k], crease=30.0)


def build(opt):
    M = materials()
    to_cam, fwd, right = C.RH.basis(opt)
    up = Vector((0, 0, 1))
    yaw = D(opt['yaw'])
    elev = D(float(opt.get('elev', DEFAULTS['elev'])))
    h = (right * math.cos(yaw) + fwd * math.sin(yaw)).normalized()
    A_far = up.cross(h).normalized()
    T = (h * math.cos(elev) + up * math.sin(elev)).normalized()
    X = T.cross(A_far).normalized()
    head = Vector((0, 0, HEAD_Z))
    base = head + up * 0.002
    bearing = head + up * 0.27 + A_far * 0.045
    pt = bearing - A_far * 0.112
    O = pt - T * 0.305
    F = Matrix((tuple(X) + (0,), tuple(-A_far) + (0,), tuple(T) + (0,), (0, 0, 0, 1))).transposed()
    F.translation = O
    Ct = RL.coll('Telescope_Tube')
    Cm = RL.coll('Telescope_Mount')
    tube_bag, mount_bag, legs_bag = Bag(), Bag(), Bag()
    ota(tube_bag, F)
    mount(mount_bag, base, A_far, up, bearing)
    a0 = math.atan2(-fwd.y, -fwd.x) + D(18)
    tripod(mount_bag, head, [a0 + D(120) * k for k in range(3)], 0.44, legs_bag)
    tube_bag.emit(M, Ct, 'Tube', colls={'enamel': RL.coll('Telescope_Rim')})
    mount_bag.emit(M, Cm, 'Mount')
    legs_bag.emit(M, Cm, 'Legs')
    C.RH.shadow_catcher(0.0)
    aim = pt + T * 0.10
    C.lights(opt, aim, 4.0, 'Telescope_Rim', card_coll='Telescope_Tube', key_at=(-0.40, -0.02, 0.48), key_radius=0.12)
    C.camera(opt, pt + Vector((0.0, 0.0, -0.10)))
