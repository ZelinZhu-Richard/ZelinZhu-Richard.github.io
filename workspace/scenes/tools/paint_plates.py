"""Paint the printed image plates the loupe rests on (textures for render_hero.py).

    python3 workspace/scenes/tools/paint_plates.py [OUT_DIR]      (default workspace/home/_dev/scenes/tex)

Each plate is a printed contact sheet from a small image dataset: twelve photographs of simple solids on a
floor (spheres, cubes, cylinders, cones; the kind of synthetic scene a vision model is trained and evaluated
on), some with a detection box drawn round an object, a numbered caption under each, a millimetre scale and
the plate number in the header, and registration marks at the corners. Printed in one dark indigo ink on a
warm photo paper. Every image is drawn here from code (numpy shading, Pillow polygons); text is set in the
system mono. Deterministic: fixed seeds.

On the top plate the photograph under the loupe is also printed 1.85x larger inside the lens circle (as the
homepage sketch does), so the loupe reads as magnifying even though its lens rests only millimetres above the
paper. The circle's edge sits under the ring, where it cannot be seen.

Writes plate_top.png (4096 px wide) and plate_under.png (2048 px wide).
"""
import math
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import hero_layout  # noqa: E402

WORKSPACE = os.path.dirname(os.path.dirname(HERE))
MONO = '/System/Library/Fonts/SFNSMono.ttf'

INK = np.array([24, 22, 42], np.float32)          # dark indigo ink
PHOTO_WHITE = np.array([226, 222, 214], np.float32)
PAPER = np.array([236, 232, 222], np.float32)
BOX_INK = (70, 44, 150)                              # the detection boxes: a second, violet ink
RULE_INK = (92, 88, 108)

# light for the little photographs: from the upper left, in front, above (world: x right, y away, z up)
LW = np.array([-0.62, -0.38, 0.69], np.float32)
LW /= np.linalg.norm(LW)
PHI = math.radians(36.0)                             # the photographs' camera looks down 36 deg


# ---------------------------------------------------------------------------------------------------------
# the photographs
# ---------------------------------------------------------------------------------------------------------

def _smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def _poly_mask(w, h, pts):
    im = Image.new('L', (w, h), 0)
    ImageDraw.Draw(im).polygon([tuple(map(float, p)) for p in pts], fill=255)
    return np.asarray(im, np.float32) / 255.0


def _project(P, gx, gy, k):
    """World (x right, y away, z up), in units of k px, to the photo's pixels (orthographic, tilted by PHI)."""
    x = gx + P[..., 0] * k
    y = gy - (P[..., 1] * math.sin(PHI) + P[..., 2] * math.cos(PHI)) * k
    return np.stack([x, y], -1)


def _shade(albedo, n):
    return albedo * (0.20 + 0.80 * max(0.0, float(np.dot(n, LW))))


def draw_sphere(img, xx, yy, o):
    r = o['s'] * 0.5
    cx, cy = o['gx'], o['gy'] - r * math.cos(PHI) * 1.0
    nx, ny = (xx - cx) / r, (yy - cy) / r
    d2 = nx * nx + ny * ny
    inside = np.clip((1.0 - np.sqrt(d2)) * r * 0.9, 0.0, 1.0)
    nz = np.sqrt(np.clip(1.0 - d2, 0.0, 1.0))
    # screen normal (x right, y down, z to viewer) -> world-ish light in the same frame
    lx, ly, lz = LW[0], -LW[2] * math.cos(PHI) + LW[1] * math.sin(PHI), LW[2] * math.sin(PHI) + LW[1] * math.cos(PHI)
    ln = np.array([lx, ly, lz]) / np.linalg.norm([lx, ly, lz])
    diff = np.clip(nx * ln[0] + ny * ln[1] + nz * ln[2], 0.0, 1.0)
    hv = ln + np.array([0, 0, 1.0])
    hv /= np.linalg.norm(hv)
    spec = np.clip(nx * hv[0] + ny * hv[1] + nz * hv[2], 0.0, 1.0)
    a = o['albedo']
    if o.get('metal'):
        # mirror-like: the floor reflected in the lower half, the bright sky in the upper, a hard highlight
        hz = _smooth(-0.25, 0.45, ny)
        env = (0.80 - 0.18 * ny) * (1 - hz) + (0.40 + 0.08 * ny) * hz
        tone = a * 0.25 * diff + 0.55 * env * (0.4 + 0.6 * a) + 0.9 * spec ** 90
    else:
        tone = a * (0.16 + 0.84 * diff) + 0.30 * spec ** 30 + 0.04 * (1 - nz)
    img[:] = img * (1 - inside) + tone * inside
    ys, xs = np.nonzero(inside > 0.5)
    return (xs.min(), ys.min(), xs.max(), ys.max()) if len(xs) else None


def draw_box(img, w, h, o):
    s = o['s'] / o['k']
    c, sn = math.cos(o['yaw']), math.sin(o['yaw'])
    R = np.array([[c, -sn, 0], [sn, c, 0], [0, 0, 1]], np.float32)
    hx = hy = s / 2
    V = np.array([[x, y, z] for z in (0, s) for y in (-hy, hy) for x in (-hx, hx)], np.float32) @ R.T
    faces = {  # vertex indices, outward normal (before yaw)
        'top': ([4, 5, 7, 6], (0, 0, 1)), 'front': ([0, 1, 5, 4], (0, -1, 0)), 'back': ([2, 3, 7, 6], (0, 1, 0)),
        'left': ([0, 2, 6, 4], (-1, 0, 0)), 'right': ([1, 3, 7, 5], (1, 0, 0))}
    view = np.array([0, -math.cos(PHI), math.sin(PHI)], np.float32)
    S = _project(V, o['gx'], o['gy'], o['k'])
    out = None
    for name, (idx, n) in faces.items():
        nw = R @ np.array(n, np.float32)
        if float(np.dot(nw, view)) <= 0.02:
            continue
        m = _poly_mask(w, h, S[idx])
        tone = _shade(o['albedo'], nw) + (0.05 if name == 'top' else 0.0)
        # a faint gradient on each face so it is not a flat fill
        yy = np.linspace(0, 1, h, dtype=np.float32)[:, None]
        img[:] = img * (1 - m) + (tone * (1.04 - 0.08 * yy)) * m
    xs, ys = S[:, 0], S[:, 1]
    out = (xs.min(), ys.min(), xs.max(), ys.max())
    return out


def draw_cylinder(img, xx, yy, o, cone=False):
    r = o['s'] * 0.5
    hgt = o['s'] * (1.3 if cone else 1.0)
    cx, gy = o['gx'], o['gy']
    ry = r * math.sin(PHI)
    yb = gy                                  # centre of the base ellipse
    yt = gy - hgt * math.cos(PHI)            # centre of the top ellipse (or the apex for a cone)
    t = np.clip((xx - cx) / r, -1.0, 1.0)
    front = np.sqrt(1.0 - t * t)
    if cone:
        frac = np.clip((yy - yt) / max(yb - yt, 1e-3), 0.0, 1.0)      # 0 at the apex, 1 at the base
        half = r * frac
        tt = np.clip((xx - cx) / np.maximum(half, 1e-3), -1.0, 1.0)
        body = (np.abs(xx - cx) <= half) & (yy >= yt) & (yy <= yb + ry * np.sqrt(1 - tt * tt))
        alpha = math.atan2(r, hgt)
        nxw, nyw, nzw = tt * math.cos(alpha), -np.sqrt(1 - tt * tt) * math.cos(alpha), math.sin(alpha)
    else:
        body = (np.abs(xx - cx) <= r) & (yy >= yt) & (yy <= yb + ry * front)
        nxw, nyw, nzw = t, -front, 0.0
    diff = np.clip(nxw * LW[0] + nyw * LW[1] + nzw * LW[2], 0.0, 1.0)
    a = o['albedo']
    tone = a * (0.18 + 0.82 * diff) + 0.18 * diff ** 12
    bm = body.astype(np.float32)
    img[:] = img * (1 - bm) + tone * bm
    if not cone:
        cap = (((xx - cx) / r) ** 2 + ((yy - yt) / ry) ** 2) <= 1.0
        cm = cap.astype(np.float32)
        img[:] = img * (1 - cm) + (a * (0.20 + 0.80 * LW[2]) + 0.04) * cm
    return (cx - r, yt - (0 if cone else ry), cx + r, yb + ry)


def photograph(w, h, objs, rng):
    """One small photograph: a floor lit from the upper left, soft contact shadows, the solids (far first)."""
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    u, v = xx / w, yy / h
    img = 0.60 + 0.12 * (1 - v) - 0.07 * u
    img -= 0.10 * ((u - 0.45) ** 2 + (v - 0.4) ** 2)               # lens falloff
    boxes = []
    for o in sorted(objs, key=lambda o: o['gy']):
        s = o['s']
        # soft shadow cast to the lower right
        cx, cy = o['gx'] + 0.42 * s, o['gy'] + 0.06 * s
        d = np.sqrt(((xx - cx) / (0.85 * s)) ** 2 + ((yy - cy) / (0.30 * s)) ** 2)
        img *= 1 - 0.42 * _smooth(1.0, 0.15, d)
        d2 = np.sqrt(((xx - o['gx']) / (0.55 * s)) ** 2 + ((yy - o['gy']) / (0.14 * s)) ** 2)
        img *= 1 - 0.35 * _smooth(1.0, 0.2, d2)                     # contact occlusion
        if o['kind'] == 'sphere':
            b = draw_sphere(img, xx, yy, o)
        elif o['kind'] == 'cube':
            b = draw_box(img, w, h, o)
        else:
            b = draw_cylinder(img, xx, yy, o, cone=o['kind'] == 'cone')
        boxes.append(b)
    img += rng.normal(0.0, 0.012, img.shape).astype(np.float32)    # film grain
    return np.clip(img, 0.0, 1.0), boxes


SCENES = [  # per thumbnail: (kind, x 0..1, ground y 0..1, size as a fraction of height, albedo, metal)
    [('sphere', 0.50, 0.72, 0.42, 0.62, 1)],
    [('cube', 0.38, 0.70, 0.30, 0.55, 0), ('cylinder', 0.70, 0.62, 0.24, 0.30, 0)],
    [('cone', 0.52, 0.76, 0.34, 0.70, 0)],
    [('cylinder', 0.32, 0.66, 0.26, 0.75, 0), ('sphere', 0.68, 0.76, 0.30, 0.28, 0)],
    [('cube', 0.30, 0.62, 0.22, 0.30, 0), ('sphere', 0.55, 0.80, 0.34, 0.66, 1), ('cone', 0.78, 0.58, 0.20, 0.55, 0)],
    [('cylinder', 0.50, 0.74, 0.36, 0.45, 0)],
    [('sphere', 0.42, 0.74, 0.38, 0.44, 0), ('cube', 0.74, 0.64, 0.24, 0.62, 0)],
    [('cone', 0.30, 0.70, 0.26, 0.35, 0), ('cylinder', 0.66, 0.74, 0.30, 0.62, 0)],
    [('cube', 0.50, 0.76, 0.40, 0.48, 0)],
    [('sphere', 0.28, 0.66, 0.24, 0.72, 0), ('sphere', 0.52, 0.80, 0.30, 0.34, 1), ('sphere', 0.76, 0.62, 0.20, 0.55, 0)],
    [('cylinder', 0.36, 0.70, 0.30, 0.28, 0), ('cone', 0.70, 0.74, 0.30, 0.66, 0)],
    [('cube', 0.40, 0.74, 0.30, 0.66, 0), ('sphere', 0.72, 0.70, 0.26, 0.42, 1)],
]
ANNOTATED = {0: [0], 4: [1], 6: [0, 1], 9: [1], 11: [0]}     # thumbnail -> objects with a detection box


# ---------------------------------------------------------------------------------------------------------
# the plate
# ---------------------------------------------------------------------------------------------------------

def finish_plate(L, im, s, cells_info, number):
    W, H = L['plate_mm']
    d = ImageDraw.Draw(im)
    X = lambda x: (x + W / 2) * s
    Y = lambda y: (H / 2 - y) * s
    hair = max(1, int(round(0.10 * s)))
    for c in cells_info:
        x0, y0, x1, y1 = c['px']
        d.rectangle([x0, y0, x1 - 1, y1 - 1], outline=(150, 146, 156), width=max(1, int(round(0.05 * s))))
        for k in ANNOTATED.get(c['scene'], []):
            b = c['boxes'][k] if k < len(c['boxes']) else None
            if b is None:
                continue
            pad = 0.7 * s
            bx0, by0, bx1, by1 = b[0] - pad, b[1] - pad, b[2] + pad, b[3] + pad
            bx0, by0 = max(bx0, x0 + 2 * hair), max(by0, y0 + 2 * hair)
            bx1, by1 = min(bx1, x1 - 2 * hair), min(by1, y1 - 2 * hair)
            d.rectangle([bx0, by0, bx1, by1], outline=BOX_INK, width=max(1, int(round(0.22 * s))))
            d.rectangle([bx0, by0, bx0 + 3.2 * s, by0 + 1.3 * s], fill=BOX_INK)
        # caption: the image's number, and a short hairline
        f = ImageFont.truetype(MONO, int(round(2.0 * s)))
        d.text((x0, y1 + 1.0 * s), f'{number:02d}.{c["index"] + 1:02d}', font=f, fill=RULE_INK)
        d.line([(x0 + 13 * s, y1 + 2.0 * s), (x1, y1 + 2.0 * s)], fill=(178, 174, 180), width=hair)
    # header: a millimetre scale on the left, a hairline, the plate number on the right
    top = H / 2 - 6.0
    x_a = -W / 2 + L['margin_mm']['left']
    d.line([(X(x_a), Y(top)), (X(x_a + 30), Y(top))], fill=RULE_INK, width=hair)
    for mm in range(0, 31):
        ln = 2.6 if mm % 10 == 0 else (1.8 if mm % 5 == 0 else 1.0)
        d.line([(X(x_a + mm), Y(top)), (X(x_a + mm), Y(top - ln))], fill=RULE_INK, width=hair)
    d.line([(X(x_a), Y(H / 2 - 11.5)), (X(W / 2 - L['margin_mm']['right']), Y(H / 2 - 11.5))], fill=(170, 166, 174),
           width=hair)
    fb = ImageFont.truetype(MONO, int(round(4.6 * s)))
    txt = f'{number:02d}'
    tw = d.textlength(txt, font=fb)
    d.text((X(W / 2 - L['margin_mm']['right']) - tw, Y(top + 1.2)), txt, font=fb, fill=(40, 38, 58))
    # registration marks at the corners
    for sx in (-1, 1):
        for sy in (-1, 1):
            cx, cy = X(sx * (W / 2 - 4.5)), Y(sy * (H / 2 - 4.5))
            r = 1.6 * s
            d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=(60, 58, 76), width=hair)
            d.line([(cx - 2.8 * s, cy), (cx + 2.8 * s, cy)], fill=(60, 58, 76), width=hair)
            d.line([(cx, cy - 2.8 * s), (cx, cy + 2.8 * s)], fill=(60, 58, 76), width=hair)
    return im


def paper_texture(arr, seed):
    """Fibre and tone on the final-resolution texture: a little low-frequency mottling and a fine grain."""
    rng = np.random.default_rng(seed)
    h, w = arr.shape[:2]
    lo = rng.normal(0, 1, (h // 160 + 2, w // 160 + 2)).astype(np.float32)
    lo = np.asarray(Image.fromarray(lo).resize((w, h), Image.BICUBIC), np.float32)
    grain = rng.normal(0, 1, (h, w)).astype(np.float32)
    out = arr.astype(np.float32) * (1 + 0.006 * lo[..., None]) + 2.2 * grain[..., None]
    return np.clip(out, 0, 255).astype(np.uint8)


def paint(L, width_px, number, seed, order, magnify):
    W, H = L['plate_mm']
    ss = 2
    s = width_px * ss / W
    # paint the photographs and keep their pixel boxes
    rng = np.random.default_rng(seed)
    cw, chh = int(round(W * s)), int(round(H * s))
    canvas = np.empty((chh, cw, 3), np.float32)
    canvas[:] = PAPER
    X = lambda x: (x + W / 2) * s
    Y = lambda y: (H / 2 - y) * s
    cells_info = []
    for c in hero_layout.cells(L):
        x0, x1 = int(round(X(c['x0']))), int(round(X(c['x1'])))
        y0, y1 = int(round(Y(c['y1']))), int(round(Y(c['y0'])))
        w, h = x1 - x0, y1 - y0
        sc = order[c['index']]
        objs = [{'kind': kind, 'gx': ox * w, 'gy': oy * h, 's': size * h, 'albedo': alb, 'metal': metal,
                 'yaw': float(rng.uniform(0.25, 1.25)), 'k': 1.0}
                for (kind, ox, oy, size, alb, metal) in SCENES[sc]]
        lum, boxes = photograph(w, h, objs, rng)
        canvas[y0:y1, x0:x1] = INK + (PHOTO_WHITE - INK) * (lum ** 1.30)[..., None]
        cells_info.append({'index': c['index'], 'scene': sc, 'px': (x0, y0, x1, y1),
                           'boxes': [None if b is None else (b[0] + x0, b[1] + y0, b[2] + x0, b[3] + y0)
                                     for b in boxes]})
    canvas_im = Image.fromarray(np.clip(canvas, 0, 255).astype(np.uint8), 'RGB')
    canvas_im = finish_plate(L, canvas_im, s, cells_info, number)
    out = canvas_im.reduce(ss)
    if magnify:
        lx, ly = hero_layout.lens_center(L)
        t = width_px / W                                  # final px per mm
        cxT, cyT = (lx + W / 2) * t, (H / 2 - ly) * t
        k = ss / L['magnification']
        data = (k, 0, cxT * ss - cxT * k, 0, k, cyT * ss - cyT * k)
        mag = canvas_im.transform(out.size, Image.AFFINE, data, resample=Image.BICUBIC)
        yy, xx = np.mgrid[0:out.size[1], 0:out.size[0]].astype(np.float32)
        r = (L['ring_mm']['inner'] + 1.2) * t
        dist = np.sqrt((xx - cxT) ** 2 + (yy - cyT) ** 2)
        m = np.clip(r - dist, 0, 1.5) / 1.5
        a = np.asarray(out, np.float32)
        b = np.asarray(mag, np.float32)
        out = Image.fromarray((a * (1 - m[..., None]) + b * m[..., None]).astype(np.uint8), 'RGB')
    return Image.fromarray(paper_texture(np.asarray(out), seed + 99), 'RGB')


def main():
    out_dir = sys.argv[1] if len(sys.argv) > 1 else os.path.join(WORKSPACE, 'home', '_dev', 'scenes', 'tex')
    os.makedirs(out_dir, exist_ok=True)
    L = hero_layout.load()
    tp = L['texture_px']
    # the sphere-and-cube photograph (scene 6, both objects boxed) sits under the lens
    order = list(range(12))
    lens_index = L['lens_cell'][1] * L['grid']['cols'] + L['lens_cell'][0]
    order[lens_index], order[6] = 6, order[lens_index]
    top = paint(L, tp['top'], 3, 303, order, magnify=True)
    top.save(os.path.join(out_dir, 'plate_top.png'))
    under = paint(L, tp['under'], 2, 202, [(i * 5 + 3) % 12 for i in range(12)], magnify=False)
    under.save(os.path.join(out_dir, 'plate_under.png'))
    print('wrote', out_dir, top.size, under.size)


if __name__ == '__main__':
    main()
