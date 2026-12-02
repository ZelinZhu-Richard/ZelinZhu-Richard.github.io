#!/usr/bin/env python3
"""Check the close-ups (detail pictures) against their scenes, trace the door in each, and publish them.

Each close-up in workspace/home/_dev/zoom/generated/details/ (scene-N-detail.webp, 1536 x 1024) is an exact crop of
scene N, rectangle RECTS[N] = (x, y, w, h) in scene pixels, repainted by the image model at three times the
resolution (2.5 times for scene 7, whose crop is larger). The rectangles are given, not fitted: they are the crops the
close-ups were made from (generated/centre-inputs/scene-N.txt holds the same numbers). For each scene this script

1. measures how well the close-up lines up with its rectangle of the scene: the edge-map correlation, and the shift
   of each textured patch against the scene (within 12 px);
2. finds the dark opening in the close-up with the method of doors.py (seed, flat fill, creep into the soft edge,
   smooth), at the close-up's own resolution (the CLOSEUP table below), and traces its outline INSET scene px
   inside the opening (so that, widened by the viewer's GROW, it lies just inside the painted rim), simplified to 24
   to 160 points, clockwise on screen, mapped back into scene pixels;
3. checks it: a simple outline, inside the rectangle with at least MARGIN scene px to spare, never past the
   close-up's rim once widened by GROW; and reports how it differs from the scene's own opening (door.polygon, from
   doors.py): they differ by up to about 6 px, so the viewer draws each picture with its own outline (geometry.js
   makeLoop(), "the doors"; viewer.js draw());
4. writes overlays into workspace/home/_dev/zoom/details/ (git-ignored): the close-up at 50 percent over the scene,
   and the door at full close-up resolution with both outlines.

It publishes nothing unless asked:

    python3 workspace/zoom/tools/details.py              # measure and report, write overlays
    python3 workspace/zoom/tools/details.py --publish    # also publish all eight
    python3 workspace/zoom/tools/details.py --publish 6 7  # publish only these; the others get no detail

--publish copies each close-up to workspace/zoom/scenes/scene-N-detail.webp (as made when under 450 KB, else
re-encoded at WebP quality 88) and writes its `detail` entry in scenes.json: {src, rect, bbox, polygon}, where
polygon is the close-up's door outline in scene pixels and bbox its bounding box. A scene not published gets
`detail: null` (and its file is left for git to show as deleted). door.bbox and door.polygon stay doors.py's.
Run doors.py first, then this.

Needs Python 3 with numpy, Pillow and scipy.
"""

import json
import shutil
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
from scipy.signal import fftconvolve

sys.dont_write_bytecode = True                   # leave no __pycache__ behind
from doors import (bilinear, door_polygon, edge_samples, load_rgb, opening_mask, self_intersects,  # noqa: E402
                   signed_distance, SEEDS, write_scenes, MIN_POINTS)

ZOOM = Path(__file__).resolve().parent.parent
REPO = ZOOM.parent.parent
DEV = REPO / "workspace" / "home" / "_dev" / "zoom"
CLOSEUPS = DEV / "generated" / "details"
INPUTS = DEV / "generated" / "centre-inputs"
DEBUG = DEV / "details"
SCENES_JSON = ZOOM / "scenes.json"
W, H = 1536, 1024
PATCH, STRIDE, SEARCH = 48, 40, 12
BUDGET = 450 * 1024              # publish the file as made up to this size
GROW = 0.9                       # geometry.js GROW: how far the viewer widens every door outline (scene px)
MARGIN = 24                      # the opening must lie at least this far inside the rectangle (scene px)
MAX_POINTS = 160                 # a close-up's outline may be finer than a scene's (80): it follows fingers at 3x

# The crops the close-ups were made from, [x, y, w, h] in scene px (exact; not fitted).
RECTS = {
    1: (522, 65, 512, 341),
    2: (508, 298, 512, 341),
    3: (648, 265, 512, 341),
    4: (531, 325, 512, 341),
    5: (510, 328, 512, 341),
    6: (530, 338, 512, 341),
    7: (462, 41, 608, 405),
    8: (510, 503, 512, 341),
}

# The opening in each close-up, in close-up px (see doors.py SEEDS for what each value does). The seed is the scene's
# seed mapped into the close-up. Values left out are the scene's, with grow, sigma and close scaled by the close-up's
# magnification; inset (scene px), if given, replaces INSET below.
CLOSEUP = {
    # Crisp edges, no glow: the outline can sit closer to the rim.
    1: dict(inset=1.0),
    2: dict(),
    3: dict(inset=0.95, sigma=2.0),
    4: dict(),
    5: dict(inset=0.95),
    6: dict(),
    # The lab: the scene's creep (32 px into the green glow, 81 close-up px) would run into the sleeve's shadows here.
    7: dict(edge=90, grow=40, sigma=2.5),
    8: dict(),
}
# How far inside the close-up's opening the outline is traced, in scene px: widened by GROW in the viewer, it then
# lies about INSET - GROW = 0.3 scene px (1 close-up px) inside the opening.
INSET = 1.2


def grey(a):
    return a @ np.array([0.299, 0.587, 0.114], np.float32)


def edges(g, sigma=1.0):
    g = ndi.gaussian_filter(g, sigma)
    return np.hypot(ndi.sobel(g, 0), ndi.sobel(g, 1))


def ncc_map(img, tpl):
    tpl = tpl - tpl.mean()
    tn = np.sqrt((tpl ** 2).sum())
    num = fftconvolve(img, tpl[::-1, ::-1], mode="valid")
    ones = np.ones_like(tpl)
    s1 = fftconvolve(img, ones, mode="valid")
    s2 = fftconvolve(img * img, ones, mode="valid")
    var = np.maximum(s2 - s1 * s1 / tpl.size, 1e-6)
    return num / (np.sqrt(var) * tn)


def ncc(a, b):
    a = a - a.mean()
    b = b - b.mean()
    return float((a * b).sum() / (np.sqrt((a * a).sum() * (b * b).sum()) + 1e-9))


def warp_into(close, rect, shape=(H, W)):
    """Shrink the close-up (anti-aliased) into rect = [x, y, w, h] on the scene's grid.
    Returns the warped image and the integer box [x0, y0, x1, y1) it fills."""
    x, y, w, h = rect
    kx, ky = W / w, H / h
    sig = (0.45 * ky, 0.45 * kx) + ((0,) if close.ndim == 3 else ())
    src = ndi.gaussian_filter(close, sig)
    x0, y0 = int(np.ceil(x)), int(np.ceil(y))
    x1, y1 = int(np.floor(x + w)) - 1, int(np.floor(y + h)) - 1
    x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, shape[1] - 1), min(y1, shape[0] - 1)
    jj, ii = np.mgrid[y0:y1 + 1, x0:x1 + 1].astype(np.float32)
    u = (ii + 0.5 - x) * kx - 0.5
    v = (jj + 0.5 - y) * ky - 0.5
    if src.ndim == 3:
        out = np.stack([ndi.map_coordinates(src[..., c], [v, u], order=1, mode="nearest")
                        for c in range(3)], -1)
    else:
        out = ndi.map_coordinates(src, [v, u], order=1, mode="nearest")
    return out, (x0, y0, x1 + 1, y1 + 1)


def patch_shifts(scene_g, warped_g, box):
    x0, y0, x1, y1 = box
    S = scene_g[y0:y1, x0:x1]
    C = warped_g
    out = []
    for py in range(SEARCH, S.shape[0] - PATCH - SEARCH, STRIDE):
        for px in range(SEARCH, S.shape[1] - PATCH - SEARCH, STRIDE):
            tpl = C[py:py + PATCH, px:px + PATCH]
            if tpl.std() < 0.035:                     # flat: no evidence
                continue
            win = S[py - SEARCH:py + PATCH + SEARCH, px - SEARCH:px + PATCH + SEARCH]
            m = ncc_map(win, tpl)
            j = np.unravel_index(np.argmax(m), m.shape)
            dy, dx = float(j[0]), float(j[1])         # sub-pixel peak by a parabola each way
            if 0 < j[0] < m.shape[0] - 1:
                a, b, c = m[j[0] - 1, j[1]], m[j], m[j[0] + 1, j[1]]
                dy += 0.5 * (a - c) / (a - 2 * b + c + 1e-9)
            if 0 < j[1] < m.shape[1] - 1:
                a, b, c = m[j[0], j[1] - 1], m[j], m[j[0], j[1] + 1]
                dx += 0.5 * (a - c) / (a - 2 * b + c + 1e-9)
            out.append((x0 + px + PATCH / 2, y0 + py + PATCH / 2, dx - SEARCH, dy - SEARCH, float(m[j])))
    return np.array(out)


def grow_polygon(poly, d):
    """geometry.js growPolygon(): each corner moved d px outwards along its bisector (a mitre, at most 2 d)."""
    n = len(poly)
    area = 0.5 * np.sum(poly[:, 0] * np.roll(poly[:, 1], -1) - np.roll(poly[:, 0], -1) * poly[:, 1])
    s = 1 if area >= 0 else -1
    out = []
    for i in range(n):
        a, p, b = poly[(i - 1) % n], poly[i], poly[(i + 1) % n]

        def normal(u, v):
            e = v - u
            ln = np.hypot(*e) or 1.0
            return np.array([s * e[1], -s * e[0]]) / ln
        n1, n2 = normal(a, p), normal(p, b)
        m = n1 + n2
        ml = np.hypot(*m)
        if ml < 1e-9:
            out.append(p + n1 * d)
            continue
        reach = d * min(2, 1 / max(0.5, float(m @ n1) / ml))
        out.append(p + m / ml * reach)
    return np.array(out)


def closeup_params(n, k, rect):
    """The opening's parameters in close-up px: the scene's, scaled, then CLOSEUP[n]."""
    p = dict(SEEDS[n])
    x, y = rect[0], rect[1]
    kx, ky = W / rect[2], H / rect[3]
    sx, sy = p["seed"]
    p.update(seed=(int((sx + 0.5 - x) * kx - 0.5), int((sy + 0.5 - y) * ky - 0.5)),
             grow=int(round(p["grow"] * k)), sigma=p.get("sigma", 1.2) * k,
             close=int(round(p.get("close", 0) * k)))
    p.update(CLOSEUP[n])
    p["inset_closeup"] = CLOSEUP[n].get("inset", INSET)
    return p


def to_scene(pts, rect):
    """Close-up pixel-index coordinates -> continuous scene coordinates."""
    x, y, w, h = rect
    return np.c_[x + (pts[:, 0] + 0.5) * w / W, y + (pts[:, 1] + 0.5) * h / H]


def to_closeup(pts, rect):
    """Continuous scene coordinates -> close-up pixel-index coordinates."""
    x, y, w, h = rect
    return np.c_[(pts[:, 0] - x) * W / w - 0.5, (pts[:, 1] - y) * H / h - 0.5]


def measure(n, scene):
    rect = RECTS[n]
    x, y, w, h = rect
    kx, ky = W / w, H / h
    k = (kx + ky) / 2
    S = load_rgb(ZOOM / "scenes" / f"scene-{n}.webp")
    C = load_rgb(CLOSEUPS / f"scene-{n}-detail.webp")
    if C.shape[:2] != (H, W):
        raise SystemExit(f"scene {n}: the close-up is {C.shape[1]} x {C.shape[0]}, not {W} x {H}")
    out = dict(n=n, rect=rect, k=k)

    # 1. How well it lines up.
    warped, box = warp_into(C / 255, rect)
    sg = grey(S / 255)
    x0, y0, x1, y1 = box
    out["edge_ncc"] = ncc(edges(grey(warped)), edges(sg)[y0:y1, x0:x1])
    shifts = patch_shifts(ndi.gaussian_filter(sg, 1.0), ndi.gaussian_filter(grey(warped), 1.0), box)
    good = shifts[shifts[:, 4] > 0.6] if len(shifts) else shifts
    out["shifts"] = np.hypot(good[:, 2], good[:, 3]) if len(good) else np.array([99.0])
    out["tone"] = [round(float(v) * 255, 1) for v in (warped.mean((0, 1)) - (S / 255)[y0:y1, x0:x1].mean((0, 1)))]
    out["warped"], out["box"] = warped, box

    # 2. The opening in the close-up, traced at its own resolution.
    p = closeup_params(n, k, rect)
    mask, opening, fill, _ = opening_mask(C, p)
    poly_c, depth_c, eps, sd_c = door_polygon(mask, opening, p.get("inset_closeup", INSET) * k, MAX_POINTS)
    # Widened as the viewer widens it, the outline must stay inside the close-up's opening.
    grown_c = to_closeup(grow_polygon(to_scene(poly_c, rect), GROW), rect)
    s = edge_samples(grown_c)
    grown_depth = bilinear(sd_c, s[:, 0], s[:, 1]) / k        # scene px inside the close-up's rim
    poly = to_scene(poly_c, rect)
    ys, xs = np.nonzero(opening)
    obox = [x + xs.min() / kx, y + ys.min() / ky, x + (xs.max() + 1) / kx, y + (ys.max() + 1) / ky]
    out.update(poly=poly, opening=opening, poly_c=poly_c, fill=fill, eps=eps, obox=obox,
               grown_depth=grown_depth, C=C, S=S)
    margin = min(obox[0] - x, obox[1] - y, x + w - obox[2], y + h - obox[3])
    out["margin"] = margin
    problems = []
    if margin < MARGIN:
        problems.append(f"the opening comes within {margin:.1f} px of the rectangle's edge (needs {MARGIN})")
    if self_intersects(poly) or not MIN_POINTS <= len(poly) <= MAX_POINTS:
        problems.append(f"the outline is not a simple {MIN_POINTS} to {MAX_POINTS} point polygon")
    if grown_depth.min() < 0:
        problems.append(f"widened by {GROW} px the outline crosses the close-up's rim by {-grown_depth.min():.2f} px")
    out["problems"] = problems

    # 3. Against the scene's own opening (doors.py) and its traced outline.
    _, s_open, _, _ = opening_mask(S, SEEDS[n])
    sd_s = signed_distance(s_open)
    g = grow_polygon(poly, GROW)
    e = edge_samples(g - 0.5)                                # pixel-index coordinates
    out["vs_scene"] = bilinear(sd_s, e[:, 0], e[:, 1])       # + : inside the scene's opening (a ring of its fill)
    sp = grow_polygon(np.array(scene["door"]["polygon"], float), GROW)
    e = to_closeup(edge_samples(sp), rect)
    keep = (e[:, 0] > 2) & (e[:, 0] < W - 3) & (e[:, 1] > 2) & (e[:, 1] < H - 3)
    out["scene_in_closeup"] = bilinear(sd_c, e[keep, 0], e[keep, 1]) / k   # + : inside the close-up's opening
    return out


def overlays(m, scene):
    DEBUG.mkdir(parents=True, exist_ok=True)
    n, rect, S, warped, box = m["n"], m["rect"], m["S"] / 255, m["warped"], m["box"]
    x0, y0, x1, y1 = box
    blend = S.copy()
    blend[y0:y1, x0:x1] = 0.5 * S[y0:y1, x0:x1] + 0.5 * warped
    im = Image.fromarray((blend * 255).astype(np.uint8))
    d = ImageDraw.Draw(im)
    d.rectangle([rect[0], rect[1], rect[0] + rect[2], rect[1] + rect[3]], outline=(255, 60, 160), width=2)
    pts = [tuple(p) for p in m["poly"]]
    d.line(pts + [pts[0]], fill=(57, 240, 166), width=1)
    im.save(DEBUG / f"scene-{n}-overlay.png")

    # The door at the close-up's full resolution: green, the close-up's outline widened by GROW (what the viewer clips
    # to when the close-up is drawn); magenta, the scene's outline widened by GROW, mapped into the close-up.
    C = m["C"].astype(np.uint8)
    oc = m["opening"]
    ys, xs = np.nonzero(oc)
    pad = 40
    cx0, cy0 = max(0, xs.min() - pad), max(0, ys.min() - pad)
    cx1, cy1 = min(W, xs.max() + pad), min(H, ys.max() + pad)
    crop = Image.fromarray(C[cy0:cy1, cx0:cx1])
    kk = max(1, min(3, int(1500 / max(crop.size))))
    big = crop.resize((crop.size[0] * kk, crop.size[1] * kk), Image.NEAREST)
    d = ImageDraw.Draw(big)
    for poly, col in ((grow_polygon(np.array(scene["door"]["polygon"], float), GROW), (255, 60, 160)),
                      (grow_polygon(m["poly"], GROW), (57, 240, 166))):
        q = to_closeup(poly, rect)
        q = [((a - cx0 + 0.5) * kk, (b - cy0 + 0.5) * kk) for a, b in q]
        d.line(q + [q[0]], fill=col, width=1)
    big.save(DEBUG / f"scene-{n}-door.png")


def publish(n, scene, m):
    src = CLOSEUPS / f"scene-{n}-detail.webp"
    out = ZOOM / "scenes" / f"scene-{n}-detail.webp"
    if src.stat().st_size <= BUDGET:
        shutil.copyfile(src, out)
    else:
        Image.open(src).convert("RGB").save(out, "WEBP", quality=88, method=6)
    poly = m["poly"]
    scene["detail"] = {
        "src": f"/art/zoom/scenes/scene-{n}-detail.webp",
        "rect": [int(v) if float(v).is_integer() else float(v) for v in m["rect"]],
        "bbox": [round(float(poly[:, 0].min()), 1), round(float(poly[:, 1].min()), 1),
                 round(float(poly[:, 0].max()), 1), round(float(poly[:, 1].max()), 1)],
        "polygon": [[round(float(a), 1), round(float(b), 1)] for a, b in poly],
    }


def check_inputs():
    """The table above must match the crops recorded beside the close-ups, where they are on disk."""
    for n, rect in RECTS.items():
        f = INPUTS / f"scene-{n}.txt"
        if f.exists() and tuple(float(v) for v in f.read_text().split()) != tuple(float(v) for v in rect):
            raise SystemExit(f"scene {n}: RECTS {rect} differs from {f}: {f.read_text().strip()}")


def main(argv):
    check_inputs()
    pub = "--publish" in argv
    only = {int(a) for a in argv if a.isdigit()}
    data = json.loads(SCENES_JSON.read_text())
    lines = []
    failed = False
    for scene in data["scenes"]:
        n = scene["id"]
        if not (CLOSEUPS / f"scene-{n}-detail.webp").exists() or n not in RECTS:
            lines.append(f"scene {n}: no close-up")
            if pub:
                scene["detail"] = None
            continue
        if pub and only and n not in only:
            scene["detail"] = None
            continue
        m = measure(n, scene)
        overlays(m, scene)
        sh, vs, sc, gd = m["shifts"], m["vs_scene"], m["scene_in_closeup"], m["grown_depth"]
        lines.append(
            f"scene {n}: rect {list(m['rect'])} (x{m['k']:.3f}); edge ncc {m['edge_ncc']:.3f}; patch shifts px "
            f"median {np.median(sh):.2f}, 90th {np.percentile(sh, 90):.2f}, over 3 px: {int((sh > 3).sum())}/{len(sh)}; "
            f"tone (close-up minus scene, RGB) {m['tone']}\n"
            f"   close-up door: {len(m['poly'])} points, opening {[round(v, 1) for v in m['obox']]}, "
            f"{m['margin']:.1f} px inside the rectangle; widened by GROW it lies "
            f"{gd.min():.2f} / {np.median(gd):.2f} / {gd.max():.2f} px (min / median / max) inside the close-up's rim\n"
            f"   against the scene: the close-up's widened outline lies {vs.min():.2f} / {np.median(vs):.2f} / "
            f"{vs.max():.2f} px inside the scene's opening (negative: over the scene's rim); the scene's widened "
            f"outline lies {sc.min():.2f} / {np.median(sc):.2f} / {sc.max():.2f} px inside the close-up's")
        for p in m["problems"]:
            lines.append(f"   PROBLEM: {p}")
            failed = True
        if pub:
            publish(n, scene, m)
    print("\n".join(lines))
    if pub:
        if failed:
            raise SystemExit("not written: fix the problems above")
        write_scenes(data)


if __name__ == "__main__":
    main(sys.argv[1:])
