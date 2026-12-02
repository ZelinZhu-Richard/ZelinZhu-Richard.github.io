"""Grade the raw renders to the page palette, fade their edges and encode the four WebPs of the asset contract.

    python3 workspace/scenes/tools/finish.py [--raw DIR] [--art DIR] [--preview DIR] [--only hero|footer]

Reads hero-raw.npy and footer-raw.npy (written by render_hero.py and render_footer.py; float16, display-referred
AgX pixels, top row first) from --raw (default workspace/home/_dev/scenes) and writes:

  art/research-hero.webp     1800 x 1500, alpha: the loupe and plates; every frame edge fades to transparent
  art/research-hero-sm.webp   900 x  750
  art/footer.webp            2400 x  900, alpha: the window view; the top 35% fades to transparent
  art/footer-sm.webp         1200 x  450

Previews composited over the page colours go to --preview (default workspace/home/_dev/scenes, git-ignored).
Deterministic: the only randomness is a seeded dither before quantising.
"""
import argparse
import os
import sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SCENES = os.path.dirname(HERE)
WORKSPACE = os.path.dirname(SCENES)

BG = np.array([0x0c, 0x0b, 0x19], np.float32) / 255          # page --sky-top
BG_LOW = np.array([0x18, 0x15, 0x3f], np.float32) / 255      # page --sky-bottom
# A hero is the first screen's one picture, fetched at high priority: 200 KB (75 KB for phones) at most, as
# workspace/scenes/build.mjs's contract checks; an outlier fails here, at the finish, not on the page.
HERO_BUDGET = (200_000, 75_000)
BUDGET = {'research-hero.webp': HERO_BUDGET[0], 'research-hero-sm.webp': HERO_BUDGET[1], 'footer.webp': 350_000,
          'footer-sm.webp': 120_000}
QUALITY = 82


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


# ------------------------------------------------------------------------------------------------
# colour
# ------------------------------------------------------------------------------------------------

def rgb_to_hsv(rgb):
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mx = rgb.max(-1)
    mn = rgb.min(-1)
    d = mx - mn
    h = np.zeros_like(mx)
    nz = d > 1e-6
    rm = nz & (mx == r)
    gm = nz & (mx == g) & ~rm
    bm = nz & ~rm & ~gm
    h[rm] = ((g - b)[rm] / d[rm]) % 6
    h[gm] = (b - r)[gm] / d[gm] + 2
    h[bm] = (r - g)[bm] / d[bm] + 4
    h *= 60.0
    s = np.where(mx > 1e-6, d / np.maximum(mx, 1e-6), 0.0)
    return np.stack([h, s, mx], -1)


def hsv_to_rgb(hsv):
    h, s, v = hsv[..., 0] / 60.0, hsv[..., 1], hsv[..., 2]
    i = np.floor(h) % 6
    f = h - np.floor(h)
    p, q, t = v * (1 - s), v * (1 - s * f), v * (1 - s * (1 - f))
    out = np.zeros(hsv.shape, np.float32)
    for k, (a, b, c) in enumerate(((v, t, p), (q, v, p), (p, v, t), (p, q, v), (t, p, v), (v, p, q))):
        m = i == k
        out[..., 0][m], out[..., 1][m], out[..., 2][m] = a[m], b[m], c[m]
    return out


# The room's sky is cobalt and its aurora teal; the page is indigo-violet with an aurora of #39f0a6 (hue 156).
# Teal is pulled to the page's aurora green and cobalt to the page's indigo (#18153f is hue 246).
HUE_IN = [0, 40, 120, 150, 168, 182, 196, 206, 218, 232, 250, 275, 300, 360]
HUE_OUT = [0, 34, 126, 150, 156, 162, 200, 228, 240, 247, 254, 270, 296, 360]


def regrade_hues(rgb, adjust=None):
    hsv = rgb_to_hsv(rgb)
    hsv[..., 0] = np.interp(hsv[..., 0], HUE_IN, HUE_OUT)
    if adjust is not None:
        adjust(hsv)
    return hsv_to_rgb(hsv)


def dither_to_u8(x, seed):
    rng = np.random.default_rng(seed)
    n = rng.random(x.shape, dtype=np.float32) - rng.random(x.shape, dtype=np.float32)   # triangular, +-1 LSB
    return np.clip(np.round(x * 255.0 + n * 0.5), 0, 255).astype(np.uint8)


# ------------------------------------------------------------------------------------------------
# encode
# ------------------------------------------------------------------------------------------------

def resize_premultiplied(rgb, a, size):
    """Downscale with premultiplied alpha so the edges keep no dark or light fringe."""
    pm = np.concatenate([rgb * a[..., None], a[..., None]], -1)
    chans = [np.asarray(Image.fromarray(pm[..., k].astype(np.float32), 'F').resize(size, Image.LANCZOS),
                        np.float32) for k in range(4)]
    a2 = np.clip(chans[3], 0, 1)
    rgb2 = np.stack(chans[:3], -1) / np.maximum(a2[..., None], 1e-4)
    rgb2 = np.where(a2[..., None] > 1e-4, rgb2, 0.0)
    return np.clip(rgb2, 0, 1), a2


def encode(rgb, a, path, seed):
    """WebP, lossy colour at QUALITY with alpha kept; over the budget it steps down, the alpha's quality first (an
    alpha plane with much fine partial coverage, like the armillary's rings, is what makes a file large; at 70 it
    composites over the page within 1/255 of the lossless one at the 99th percentile), then the colour's."""
    name = os.path.basename(path)
    im = Image.fromarray(np.dstack([dither_to_u8(rgb, seed), dither_to_u8(a[..., None], seed + 1)]), 'RGBA')
    steps = [(QUALITY, aq) for aq in (100, 90, 80, 70)] + [(q, 70) for q in range(QUALITY - 2, 59, -2)]
    for q, aq in steps:
        im.save(path, 'WEBP', quality=q, alpha_quality=aq, method=6)
        size = os.path.getsize(path)
        if size <= BUDGET[name]:
            break
    print(f'{name}: {im.size[0]}x{im.size[1]}, {size:,} bytes (budget {BUDGET[name]:,}), quality {q}, alpha quality {aq}')
    if size > BUDGET[name]:
        sys.exit(f'{name} is over its budget')
    return im


def preview(path_webp, out_png, bg_top, bg_bottom=None, thumb=None):
    im = np.asarray(Image.open(path_webp).convert('RGBA'), np.float32) / 255
    h = im.shape[0]
    bg = np.empty_like(im[..., :3])
    t = np.linspace(0, 1, h, dtype=np.float32)[:, None, None]
    bg[:] = bg_top if bg_bottom is None else bg_top * (1 - t) + bg_bottom * t
    out = im[..., :3] * im[..., 3:] + bg * (1 - im[..., 3:])
    pim = Image.fromarray((out * 255 + 0.5).astype(np.uint8), 'RGB')
    pim.save(out_png)
    if thumb:
        pim.resize((thumb, round(thumb * pim.size[1] / pim.size[0])), Image.LANCZOS).save(
            out_png.replace('.png', f'-thumb{thumb}.png'))


# ------------------------------------------------------------------------------------------------
# hero
# ------------------------------------------------------------------------------------------------

def hero_mask(h, w):
    """Every frame edge fades to nothing along a rounded, off-centre curve (a superellipse about the loupe),
    so the dissolve never runs as a straight band parallel to an edge and no corner of the frame shows.
    It reaches furthest to the right and bottom, where the plates and the handle are meant to run off the page."""
    y = np.linspace(0, 1, h, dtype=np.float32)[:, None]
    x = np.linspace(0, 1, w, dtype=np.float32)[None, :]
    cx, cy = 0.50, 0.50
    rx = np.where(x < cx, 0.50, 0.56)
    ry = np.where(y < cy, 0.52, 0.56)
    d = (np.abs((x - cx) / rx) ** 3.2 + np.abs((y - cy) / ry) ** 3.2) ** (1 / 3.2)
    m = smoothstep(1.0, 0.62, d)
    # and certainly zero on the frame itself
    m *= smoothstep(0.0, 0.03, x) * smoothstep(1.0, 0.97, x) * smoothstep(0.0, 0.03, y) * smoothstep(1.0, 0.97, y)
    return m


def finish_hero(raw, art, prev):
    a = np.load(os.path.join(raw, 'hero-raw.npy')).astype(np.float32)
    rgb, al = np.clip(a[..., :3], 0, 1), np.clip(a[..., 3], 0, 1)
    h, w = al.shape
    # colour is set in the render (key, rim, materials); here only the frame's edges fade. The shadow catcher's
    # soft contact shadow arrives as black with partial alpha and is kept as it is.
    al = al * hero_mask(h, w)
    out_big = os.path.join(art, 'research-hero.webp')
    out_sm = os.path.join(art, 'research-hero-sm.webp')
    encode(rgb, al, out_big, 11)
    rgb2, al2 = resize_premultiplied(rgb, al, (w // 2, h // 2))
    encode(rgb2, al2, out_sm, 12)
    preview(out_big, os.path.join(prev, 'hero-over-page.png'), BG, thumb=320)
    preview(out_big, os.path.join(prev, 'hero-over-sky.png'), BG, BG_LOW)
    preview(out_sm, os.path.join(prev, 'hero-sm-over-page.png'), BG)


# ------------------------------------------------------------------------------------------------
# footer
# ------------------------------------------------------------------------------------------------

def finish_footer(raw, art, prev):
    a = np.load(os.path.join(raw, 'footer-raw.npy')).astype(np.float32)
    rgb = np.clip(a[..., :3], 0, 1)
    h, w = rgb.shape[:2]
    y = np.linspace(0, 1, h, dtype=np.float32)[:, None, None]

    # 1. hues to the page: teal aurora to #39f0a6 green, cobalt sky to indigo; the aurora a touch richer
    def adjust(hsv):
        h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
        green = smoothstep(130, 150, h) * smoothstep(185, 168, h)
        night = smoothstep(205, 228, h) * smoothstep(285, 262, h) * (1 - smoothstep(0.30, 0.60, v))
        hsv[..., 1] = np.clip(s * (1.0 + 0.12 * green - 0.22 * night), 0, 1)
        hsv[..., 2] = v * (1.0 - 0.14 * night)
    rgb = regrade_hues(rgb, adjust)
    # 2. the aurora is weather behind text, not a light source: compress its brightest curtains
    lum = rgb @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    knee = 0.30
    comp = np.where(lum > knee, knee + (lum - knee) * 0.55, lum)
    rgb = rgb * (comp / np.maximum(lum, 1e-5))[..., None]
    # 3. the violet core: a low violet airglow behind the city (the page's --violet), mirrored faintly in the
    #    water, so the curtains rise out of violet rather than plain indigo
    x = np.linspace(0, 1, w, dtype=np.float32)[None, :, None]
    horizon = 0.63
    dy = np.where(y < horizon, (y - horizon) / 0.20, (y - horizon) / 0.07)
    glow = np.exp(-((x - 0.47) / 0.34) ** 2 - dy ** 2) * np.where(y < horizon, 0.16, 0.06)
    violet = np.array([0x7a, 0x4d, 0xff], np.float32) / 255
    rgb = 1 - (1 - rgb) * (1 - glow * violet)
    # 4. nothing darker than the page: screen the page colour under everything
    rgb = 1 - (1 - rgb) * (1 - BG)
    # 5. the sea darkens towards the bottom edge until it is the page colour, so the contact prompt sits on night
    water = smoothstep(0.64, 1.0, y) ** 1.1
    rgb = rgb * (1 - 0.94 * water) + BG * 0.94 * water
    # 6. alpha: the top 35% fades to nothing, so the live sky shows through and the curtains rise into it
    al = (smoothstep(0.0, 0.35, y[..., 0]) ** 1.15) * np.ones((h, w), np.float32)
    out_big = os.path.join(art, 'footer.webp')
    out_sm = os.path.join(art, 'footer-sm.webp')
    encode(rgb, al, out_big, 21)
    rgb2, al2 = resize_premultiplied(rgb, al, (w // 2, h // 2))
    encode(rgb2, al2, out_sm, 22)
    preview(out_big, os.path.join(prev, 'footer-over-page.png'), BG, thumb=600)
    preview(out_big, os.path.join(prev, 'footer-over-sky.png'), BG_LOW, BG)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--raw', default=os.path.join(WORKSPACE, 'home', '_dev', 'scenes'))
    ap.add_argument('--art', default=os.path.join(SCENES, 'art'))
    ap.add_argument('--preview', default=os.path.join(WORKSPACE, 'home', '_dev', 'scenes'))
    ap.add_argument('--only', choices=['hero', 'footer'])
    o = ap.parse_args()
    os.makedirs(o.art, exist_ok=True)
    os.makedirs(o.preview, exist_ok=True)
    if o.only != 'footer':
        finish_hero(o.raw, o.art, o.preview)
    if o.only != 'hero':
        finish_footer(o.raw, o.art, o.preview)


if __name__ == '__main__':
    main()
