#!/usr/bin/env python3
"""Find the door (the flat dark indigo opening) in each zoom scene.

For every scene in workspace/zoom/scenes.json this script

1. takes a seed point read off the picture by eye (SEEDS below), and the
   median colour of a 21 x 21 patch round it as the fill colour;
2. grows the connected region of near-flat fill from the seed (colour
   distance < core), then lets it creep a few pixels further into the soft
   glow or anti-aliasing at the opening's edge (colour distance < edge, at
   most grow px), stopping at the painted rim;
3. fills holes, smooths the edge, traces the outline, moves it `inset` px
   inside the opening, and simplifies it to a 24 to 80 point polygon,
   clockwise as seen on screen (x right, y down);
4. checks the polygon: no point of it may lie outside the opening, and its
   distance inside the opening's edge is reported (min / median / max);
5. writes door.bbox and door.polygon back into scenes.json, leaving every
   other field as it is, and draws debug overlays into
   workspace/home/_dev/zoom/doors/ (git-ignored).

Needs Python 3 with numpy, Pillow and scipy. Run from anywhere:

    python3 workspace/zoom/tools/doors.py            # all scenes
    python3 workspace/zoom/tools/doors.py 5 7        # only scenes 5 and 7
    python3 workspace/zoom/tools/doors.py --dry-run  # do not write scenes.json
"""

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

ZOOM = Path(__file__).resolve().parent.parent          # workspace/zoom
REPO = ZOOM.parent.parent                              # the checkout
DEBUG = REPO / "workspace" / "home" / "_dev" / "zoom" / "doors"
SCENES_JSON = ZOOM / "scenes.json"

# Seed point inside each door (read off the picture), plus per-scene limits.
#   core:  colour distance (RGB, 0..441) from the fill that counts as flat fill
#   edge:  colour distance allowed while creeping into the soft edge
#   grow:  how many px the region may creep beyond the flat core
#   inset: how far inside the opening's edge the polygon is drawn (px)
#   expect: rough box [x0, y0, x1, y1] the door must sit in (sanity check)
#   sigma: blur used to smooth the edge (smoothing only ever shrinks it)
#   close: radius of a closing that fills dents left by a noisy glow
SEEDS = {
    1: dict(seed=(760, 225), core=16, edge=40, grow=2, sigma=1.2, inset=1.0,
            expect=(660, 180, 900, 300), note="ski goggles lens"),
    2: dict(seed=(765, 470), core=16, edge=105, grow=14, sigma=3.0, close=4,
            inset=1.0, expect=(610, 320, 920, 620), note="dragon's pearl"),
    3: dict(seed=(900, 430), core=16, edge=30, grow=2, sigma=2.0, close=2,
            inset=1.0, expect=(735, 315, 1065, 550), note="laptop screen"),
    4: dict(seed=(785, 495), core=16, edge=45, grow=3, sigma=1.2, close=1,
            inset=1.0, expect=(670, 380, 905, 615), note="globe"),
    # Scene 5: the fingertips sit on the phone's body, outside the screen;
    # the skin is far from the fill colour, so they stay outside the region.
    5: dict(seed=(767, 500), core=16, edge=22, grow=2, sigma=2.0, close=2,
            inset=1.0, expect=(695, 360, 840, 640), note="phone screen"),
    6: dict(seed=(790, 508), core=16, edge=110, grow=8, sigma=1.5, close=2,
            inset=1.0, expect=(695, 455, 880, 565), note="tiny monitor"),
    # Scene 7: Richard's hand and sleeve cross the display, so no closing
    # here (it would swallow the fingers); the green glow is wide.
    7: dict(seed=(770, 250), core=16, edge=110, grow=32, sigma=1.5,
            inset=1.0, expect=(550, 70, 990, 420), note="wall display"),
    8: dict(seed=(765, 690), core=16, edge=90, grow=6, sigma=2.5, close=3,
            inset=1.0, expect=(605, 525, 925, 855), note="snow globe glass"),
}

MIN_POINTS, MAX_POINTS = 24, 80


def load_rgb(path):
    return np.asarray(Image.open(path).convert("RGB")).astype(np.float32)


def disk(r):
    y, x = np.ogrid[-r:r + 1, -r:r + 1]
    return x * x + y * y <= r * r + 0.5


def component_at(mask, x, y):
    lab, _ = ndi.label(mask)
    k = lab[y, x]
    if k == 0:
        raise SystemExit(f"seed ({x}, {y}) is not on the fill")
    return lab == k


def opening_mask(rgb, p):
    """Boolean mask of the door opening (holes filled)."""
    x, y = p["seed"]
    fill = np.median(rgb[y - 10:y + 11, x - 10:x + 11].reshape(-1, 3), axis=0)
    dist = np.sqrt(((rgb - fill) ** 2).sum(axis=-1))

    core = ndi.binary_fill_holes(component_at(dist < p["core"], x, y))
    # Remove thin spurs where the flat colour leaks along a dark line.
    core = ndi.binary_opening(core, structure=disk(2))
    core = ndi.binary_fill_holes(component_at(core, x, y))

    soft = dist < p["edge"]
    grown = core.copy()
    cross = ndi.generate_binary_structure(2, 1)
    for _ in range(p["grow"]):
        grown |= ndi.binary_dilation(grown, structure=cross) & soft
    grown = ndi.binary_fill_holes(grown)
    opening = grown

    # Close small dents left by a noisy glow (only where nothing crosses
    # the opening, since closing would also swallow thin fingers).
    if p.get("close", 0):
        closed = ndi.binary_closing(np.pad(grown, 8), structure=disk(p["close"]))
        opening = ndi.binary_fill_holes(
            component_at(closed[8:-8, 8:-8] & (soft | grown), x, y))

    # Smooth the painterly edge: blur the mask and threshold at one half,
    # then keep only pixels that were in the opening (smoothing only shrinks).
    smooth = ndi.gaussian_filter(opening.astype(np.float32), p.get("sigma", 1.2)) > 0.5
    smooth &= opening
    smooth = ndi.binary_fill_holes(component_at(smooth, x, y))
    return smooth, opening, fill, dist


def signed_distance(mask):
    """Distance in px to the opening's edge: positive inside, negative out."""
    inside = ndi.distance_transform_edt(mask) - 0.5
    outside = ndi.distance_transform_edt(~mask) - 0.5
    return np.where(mask, inside, -outside).astype(np.float32)


# Moore-neighbour boundary tracing, neighbours listed clockwise on screen.
RING = [(-1, 0), (-1, -1), (0, -1), (1, -1), (1, 0), (1, 1), (0, 1), (-1, 1)]


def trace(mask):
    m = np.pad(mask, 1)
    ys, xs = np.nonzero(m)
    y0 = ys.min()
    x0 = xs[ys == y0].min()
    start = (x0, y0)
    p, back = start, 0                      # came from the west neighbour
    out = [p]
    first = None
    for _ in range(m.size):
        for k in range(1, 9):
            d = (back + k) % 8
            q = (p[0] + RING[d][0], p[1] + RING[d][1])
            if m[q[1], q[0]]:
                prev = (back + k - 1) % 8
                b = (p[0] + RING[prev][0], p[1] + RING[prev][1])
                break
        else:
            raise SystemExit("isolated pixel; mask too small")
        if first is None:
            first = q
        elif p == start and q == first:
            break
        back = RING.index((b[0] - q[0], b[1] - q[1]))
        p = q
        out.append(p)
    if out[-1] == start:
        out.pop()
    pts = np.array(out, dtype=np.float64) - 1.0
    return pts


def smooth_closed(pts, passes=2):
    for _ in range(passes):
        pts = (np.roll(pts, 1, 0) + 2 * pts + np.roll(pts, -1, 0)) / 4
    return pts


def rdp(pts, eps):
    """Ramer-Douglas-Peucker on an open chain; returns kept indices."""
    keep = np.zeros(len(pts), bool)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop()
        if b <= a + 1:
            continue
        seg = pts[b] - pts[a]
        n = np.hypot(*seg)
        rel = pts[a + 1:b] - pts[a]
        if n == 0:
            d = np.hypot(rel[:, 0], rel[:, 1])
        else:
            d = np.abs(seg[0] * rel[:, 1] - seg[1] * rel[:, 0]) / n
        i = int(np.argmax(d))
        if d[i] > eps:
            j = a + 1 + i
            keep[j] = True
            stack += [(a, j), (j, b)]
    return np.nonzero(keep)[0]


def simplify_closed(pts, eps):
    far = int(np.argmax(np.hypot(*(pts - pts[0]).T)))
    a = rdp(pts[:far + 1], eps)
    b = rdp(np.vstack([pts[far:], pts[:1]]), eps) + far
    idx = np.concatenate([a, b[1:-1]])
    return pts[np.unique(idx)]


def self_intersects(poly):
    """True if any two non-adjacent edges of the closed polygon cross."""
    a = poly
    b = np.roll(poly, -1, 0)
    n = len(a)

    def orient(p, q, r):
        return np.sign((q[..., 0] - p[..., 0]) * (r[..., 1] - p[..., 1])
                       - (q[..., 1] - p[..., 1]) * (r[..., 0] - p[..., 0]))

    for i in range(n):
        j = np.arange(i + 2, n)
        if i == 0:
            j = j[j != n - 1]
        if len(j) == 0:
            continue
        o1 = orient(a[i], b[i], a[j])
        o2 = orient(a[i], b[i], b[j])
        o3 = orient(a[j], b[j], a[i][None, :])
        o4 = orient(a[j], b[j], b[i][None, :])
        if np.any((o1 * o2 < 0) & (o3 * o4 < 0)):
            return True
    return False


def signed_area(poly):
    x, y = poly[:, 0], poly[:, 1]
    return 0.5 * np.sum(x * np.roll(y, -1) - np.roll(x, -1) * y)


def bilinear(field, x, y):
    x0 = np.clip(np.floor(x).astype(int), 0, field.shape[1] - 2)
    y0 = np.clip(np.floor(y).astype(int), 0, field.shape[0] - 2)
    fx, fy = x - x0, y - y0
    f = field
    return ((1 - fx) * (1 - fy) * f[y0, x0] + fx * (1 - fy) * f[y0, x0 + 1]
            + (1 - fx) * fy * f[y0 + 1, x0] + fx * fy * f[y0 + 1, x0 + 1])


def edge_samples(poly, step=0.25):
    out = []
    for a, b in zip(poly, np.roll(poly, -1, 0)):
        n = max(1, int(np.ceil(np.hypot(*(b - a)) / step)))
        t = np.arange(n)[:, None] / n
        out.append(a + (b - a) * t)
    return np.vstack(out)


def door_polygon(mask, opening, inset, max_points=MAX_POINTS):
    """Polygon traced inset px inside `mask`, at most max_points long; depth
    is measured against `opening`, the unsmoothed region, so it is the true
    distance inside."""
    # Pixel centres of the inner band sit inset..inset+1 px inside the edge.
    inner = ndi.binary_fill_holes(signed_distance(mask) > inset)
    sd = signed_distance(opening)
    lab, n = ndi.label(inner)
    if n > 1:                                       # keep the biggest piece
        sizes = ndi.sum(inner, lab, range(1, n + 1))
        inner = lab == (1 + int(np.argmax(sizes)))
    chain = smooth_closed(trace(inner))
    eps = 0.5
    while True:
        poly = simplify_closed(chain, eps)
        if len(poly) <= max_points or eps > 6:
            break
        eps *= 1.15
    while len(poly) < MIN_POINTS and eps > 0.05:
        eps *= 0.8
        poly = simplify_closed(chain, eps)
    if signed_area(poly) < 0:                       # make it clockwise
        poly = poly[::-1]
    # Start at the top-most point, then left-most, for stable output.
    k = int(np.lexsort((poly[:, 0], poly[:, 1]))[0])
    poly = np.roll(poly, -k, 0)
    s = edge_samples(poly)
    depth = bilinear(sd, s[:, 0], s[:, 1])
    return poly, depth, eps, sd


def draw_overlays(n, rgb, mask, poly, bbox):
    DEBUG.mkdir(parents=True, exist_ok=True)
    im = Image.fromarray(rgb.astype(np.uint8))
    full = im.copy()
    d = ImageDraw.Draw(full)
    pts = [tuple(p) for p in poly]
    d.line(pts + [pts[0]], fill=(57, 240, 166), width=2)
    for p in pts:
        d.ellipse([p[0] - 2, p[1] - 2, p[0] + 2, p[1] + 2], outline=(255, 60, 160))
    full.save(DEBUG / f"scene-{n}-door.png")

    # 1:1 detail, scaled up so single pixels show; polygon drawn at subpixel.
    pad = 14
    x0, y0 = int(bbox[0]) - pad, int(bbox[1]) - pad
    x1, y1 = int(np.ceil(bbox[2])) + pad, int(np.ceil(bbox[3])) + pad
    crop = im.crop((x0, y0, x1, y1))
    k = max(2, min(6, int(1100 / max(crop.size))))
    big = crop.resize((crop.size[0] * k, crop.size[1] * k), Image.NEAREST)
    d = ImageDraw.Draw(big)
    q = [((p[0] - x0 + 0.5) * k, (p[1] - y0 + 0.5) * k) for p in poly]
    d.line(q + [q[0]], fill=(57, 240, 166), width=1)
    for p in q:
        d.rectangle([p[0] - 1, p[1] - 1, p[0] + 1, p[1] + 1], fill=(255, 60, 160))
    big.save(DEBUG / f"scene-{n}-door-zoom.png")


def to_json(obj, pad=""):
    """JSON with two-space indent, but number arrays (bbox, polygon points,
    rect) kept on one line so the file stays readable."""
    flat = (int, float)
    if isinstance(obj, dict):
        inner = pad + "  "
        items = [f"{inner}{json.dumps(k, ensure_ascii=False)}: {to_json(v, inner)}"
                 for k, v in obj.items()]
        return "{\n" + ",\n".join(items) + "\n" + pad + "}"
    if isinstance(obj, list) and all(
            isinstance(v, flat) or (isinstance(v, list) and all(isinstance(u, flat) for u in v))
            for v in obj):
        return json.dumps(obj, separators=(",", ":"))
    if isinstance(obj, list):
        inner = pad + "  "
        return "[\n" + ",\n".join(inner + to_json(v, inner) for v in obj) + "\n" + pad + "]"
    return json.dumps(obj, ensure_ascii=False)


def write_scenes(data):
    SCENES_JSON.write_text(to_json(data) + "\n", encoding="utf-8")


def main(argv):
    dry = "--dry-run" in argv
    only = {int(a) for a in argv if a.isdigit()}
    data = json.loads(SCENES_JSON.read_text())
    report = []
    for scene in data["scenes"]:
        n = scene["id"]
        if only and n not in only:
            continue
        p = SEEDS[n]
        rgb = load_rgb(ZOOM / "scenes" / f"scene-{n}.webp")
        mask, opening, fill, dist = opening_mask(rgb, p)
        poly, depth, eps, sd = door_polygon(mask, opening, p["inset"])
        bbox = [float(poly[:, 0].min()), float(poly[:, 1].min()),
                float(poly[:, 0].max()), float(poly[:, 1].max())]
        ex = p["expect"]
        if not (ex[0] <= bbox[0] and ex[1] <= bbox[1]
                and bbox[2] <= ex[2] and bbox[3] <= ex[3]):
            raise SystemExit(f"scene {n}: door {bbox} is outside {ex}")
        if self_intersects(poly) or not MIN_POINTS <= len(poly) <= MAX_POINTS:
            raise SystemExit(f"scene {n}: polygon is not a simple 24 to 80 point outline")
        if depth.min() < 0.5:
            s = edge_samples(poly)[int(np.argmin(depth))]
            raise SystemExit(f"scene {n}: polygon reaches the rim near "
                             f"({s[0]:.0f}, {s[1]:.0f}) "
                             f"(min inset {depth.min():.2f} px)")
        # The tracer works in pixel indices (pixel centres); the JSON uses
        # continuous image coordinates, where pixel i spans [i, i + 1).
        out = poly + 0.5
        scene["door"] = {
            "bbox": [round(float(out[:, 0].min()), 1), round(float(out[:, 1].min()), 1),
                     round(float(out[:, 0].max()), 1), round(float(out[:, 1].max()), 1)],
            "polygon": [[round(float(x), 1), round(float(y), 1)] for x, y in out],
        }
        draw_overlays(n, rgb, mask, poly, bbox)
        report.append(
            f"scene {n} {p['note']:<17} fill {tuple(int(v) for v in fill)} "
            f"bbox {[round(v) for v in bbox]} points {len(poly)} "
            f"eps {eps:.2f} inset min/med/max "
            f"{depth.min():.2f}/{np.median(depth):.2f}/{depth.max():.2f} px")
    if not dry:
        write_scenes(data)
    print("\n".join(report))


if __name__ == "__main__":
    main(sys.argv[1:])
