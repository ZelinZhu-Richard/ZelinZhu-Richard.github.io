"""Coarse maps of every page hero, for tests/look.test.mjs, which lays each page's title and eyebrow out at the CSS sizes
and composites the hero under them (site/DESIGN.md "Scenes"). Run it whenever a hero changes:

    python3 workspace/scenes/tools/hero_maps.py

It writes workspace/scenes/hero-maps.json (the test refuses a map whose SHA-256 is not the file's):

- heroes[key].large: the 1800 x 1500 file, its alpha per 12 x 12 px cell (150 x 125 cells), the largest value in the
  cell (0 to 255), zlib-compressed, base64.
- heroes[key].small: the 900 x 750 file, its alpha per 6 x 6 px cell (150 x 125 cells), and its lift: per cell and
  channel, the largest alpha x (colour - sky) in sRGB 0 to 255 (never below 0, rounded up to a step of 4), where sky is
  the live sky's ceiling (--sky-ceiling, the brightest the sky is under text). The page shows
  sky + alpha x mask x (colour - sky) (source-over, in sRGB), so sky + mask x lift bounds every pixel of the cell from
  above, channel by channel.
- font: the system sans the titles are set in (SF Pro, /System/Library/Fonts/SFNS.ttf, weight 600, optical size 96;
  its outlines do not change between the titles' sizes, 72px and up): per character its advance and its ink box (x0,
  y0, x1, y1 from the pen on the baseline, y down), in em; and the font's ascent and descent in em.

macOS (for the font), Python 3 with numpy and Pillow. Reads only the committed art; nothing is downloaded.
"""
import base64
import hashlib
import json
import os
import string
import zlib

import numpy as np
from PIL import Image, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
SCENES = os.path.dirname(HERE)
ART = os.path.join(SCENES, 'art')
OUT = os.path.join(SCENES, 'hero-maps.json')
KEYS = ('research', 'about', 'projects', 'work', 'art', 'fun', 'blog', 'daily', 'skills', 'colophon', 'lost', 'camera',
        'headphones', 'cards', 'shelf')
SKY = '#1c2249'  # --sky-ceiling in public/portfolio.css; the test checks they are the same
CELL = {'large': 12, 'small': 6}
FONT = '/System/Library/Fonts/SFNS.ttf'
EM = 1000
CHARS = string.ascii_letters + string.digits + ' .,:;!?\'’‘-–—&·/()'


def pack(a):
    return base64.b64encode(zlib.compress(np.ascontiguousarray(a, np.uint8).tobytes(), 9)).decode('ascii')


def pooled(a, cell):
    h, w = a.shape[:2]
    return a.reshape(h // cell, cell, w // cell, cell, *a.shape[2:]).max(axis=(1, 3))


def hero(key, size):
    path = os.path.join(ART, f'{key}-hero{"-sm" if size == "small" else ""}.webp')
    raw = open(path, 'rb').read()
    im = np.asarray(Image.open(path).convert('RGBA')).astype(np.float64)
    alpha = im[..., 3] / 255
    cell = CELL[size]
    out = {'file': os.path.basename(path), 'sha256': hashlib.sha256(raw).hexdigest(), 'width': im.shape[1],
           'height': im.shape[0], 'cell': cell, 'cols': im.shape[1] // cell, 'rows': im.shape[0] // cell,
           'alpha': pack(np.ceil(pooled(alpha, cell) * 255))}
    if size == 'small':
        sky = np.array([int(SKY[i:i + 2], 16) for i in (1, 3, 5)], np.float64)
        lift = np.clip(alpha[..., None] * (im[..., :3] - sky), 0, 255)
        out['lift'] = pack(np.ceil(pooled(lift, cell) / 4) * 4)  # rounded up to a step of 4: still a bound, packs smaller
    return out


def glyphs(f):
    table = {}
    for ch in CHARS:
        adv = f.getlength(ch) / EM
        box = f.getbbox(ch, anchor='ls') if ch.strip() else None
        table[ch] = [round(adv, 4)] + ([round(v / EM, 4) for v in box] if box and box[2] > box[0] else [])
    return table


def main():
    f = ImageFont.truetype(FONT, EM)
    f.set_variation_by_axes([100, 96, 400, 600])  # width, optical size, grade, weight
    ascent, descent = f.getmetrics()
    data = {
        'about': 'Made by workspace/scenes/tools/hero_maps.py; read by tests/look.test.mjs. Do not edit by hand.',
        'sky': SKY,
        'heroes': {key: {size: hero(key, size) for size in ('large', 'small')} for key in KEYS},
        'font': {'face': 'SF Pro (SFNS.ttf), weight 600', 'ascent': round(ascent / EM, 4), 'descent': round(descent / EM, 4),
                 'glyphs': glyphs(f)},
    }
    with open(OUT, 'w') as out:
        json.dump(data, out, ensure_ascii=False, indent=1)
        out.write('\n')
    print(f'{OUT}: {os.path.getsize(OUT):,} bytes')


if __name__ == '__main__':
    main()
