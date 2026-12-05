"""Fade and encode the set-A heroes exactly as ../finish.py does the Research hero.

    python3 workspace/scenes/tools/set-a/finish_set_a.py [--only about,fun] [--raw DIR] [--art DIR] [--preview DIR]

For each key reads <raw>/<key>-hero-raw.npy (render_set_a.py), multiplies its alpha by finish.py's hero_mask()
(every frame edge fades to nothing along the same rounded, off-centre curve), and encodes with finish.py's encode()
(WebP quality 82, alpha kept; over a budget it steps the alpha's quality down, then the colour's):

  art/<key>-hero.webp     1800 x 1500, alpha, <= 200 KB
  art/<key>-hero-sm.webp   900 x  750, alpha, <= 75 KB

Previews over the page colour (#0c0b19), a side-by-side with research-hero.webp and thumbnails go to --preview
(default workspace/home/_dev/scenes/set-a, git-ignored). Prints each image's brightness beside the Research hero's.
"""
import argparse
import os
import sys

import numpy as np
from PIL import Image

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
TOOLS = os.path.dirname(HERE)
SCENES = os.path.dirname(TOOLS)
WORKSPACE = os.path.dirname(SCENES)
sys.path.insert(0, TOOLS)
import finish as F  # noqa: E402

KEYS = ('about', 'projects', 'work', 'art', 'fun')
SEEDS = {k: 31 + 2 * i for i, k in enumerate(KEYS)}
DEV = os.path.join(WORKSPACE, 'home', '_dev', 'scenes', 'set-a')
for k in KEYS:
    F.BUDGET[f'{k}-hero.webp'], F.BUDGET[f'{k}-hero-sm.webp'] = F.HERO_BUDGET
LUM = np.array([0.2126, 0.7152, 0.0722], np.float32)


def stats(path):
    im = np.asarray(Image.open(path).convert('RGBA'), np.float32) / 255
    a = im[..., 3]
    lum = im[..., :3] @ LUM
    m = a > 0.9
    # what the page shows: the picture over the page colour
    comp = im[..., :3] * a[..., None] + F.BG * (1 - a[..., None])
    cl = comp @ LUM
    return {'p99': float(np.percentile(lum[m], 99)), 'p999': float(np.percentile(lum[m], 99.9)),
            'shown_p999': float(np.percentile(cl, 99.9)), 'shown_max': float(cl.max()),
            'cover': float(m.mean()), 'over_paper': float((cl > 0.70).mean())}


def side_by_side(a_png, b_png, out, width=900):
    ims = [Image.open(p).convert('RGB') for p in (a_png, b_png)]
    ims = [im.resize((width, round(width * im.size[1] / im.size[0])), Image.LANCZOS) for im in ims]
    h = max(im.size[1] for im in ims)
    can = Image.new('RGB', (width * 2 + 8, h), (12, 11, 25))
    can.paste(ims[0], (0, 0))
    can.paste(ims[1], (width + 8, 0))
    can.save(out)


def finish_key(key, raw, art, prev):
    a = np.load(os.path.join(raw, f'{key}-hero-raw.npy')).astype(np.float32)
    rgb, al = np.clip(a[..., :3], 0, 1), np.clip(a[..., 3], 0, 1)
    h, w = al.shape
    al = al * F.hero_mask(h, w)
    big = os.path.join(art, f'{key}-hero.webp')
    sm = os.path.join(art, f'{key}-hero-sm.webp')
    F.encode(rgb, al, big, SEEDS[key])
    rgb2, al2 = F.resize_premultiplied(rgb, al, (w // 2, h // 2))
    F.encode(rgb2, al2, sm, SEEDS[key] + 1)
    pv = os.path.join(prev, f'{key}-over-page.png')
    F.preview(big, pv, F.BG, thumb=320)
    F.preview(sm, os.path.join(prev, f'{key}-sm-over-page.png'), F.BG)
    ref = os.path.join(prev, 'research-over-page.png')
    if not os.path.exists(ref):
        F.preview(os.path.join(SCENES, 'art', 'research-hero.webp'), ref, F.BG, thumb=320)
    side_by_side(ref, pv, os.path.join(prev, f'{key}-vs-research.png'))
    side_by_side(ref.replace('.png', '-thumb320.png'), pv.replace('.png', '-thumb320.png'),
                 os.path.join(prev, f'{key}-vs-research-thumb.png'), width=320)
    s, r = stats(big), stats(os.path.join(SCENES, 'art', 'research-hero.webp'))
    print(f'{key}: ' + ', '.join(f'{k} {s[k]:.3f} (research {r[k]:.3f})' for k in s))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--raw', default=DEV)
    ap.add_argument('--art', default=os.path.join(SCENES, 'art'))
    ap.add_argument('--preview', default=DEV)
    ap.add_argument('--only', default=','.join(KEYS))
    o = ap.parse_args()
    os.makedirs(o.art, exist_ok=True)
    os.makedirs(o.preview, exist_ok=True)
    for key in o.only.split(','):
        if key not in KEYS:
            sys.exit(f'unknown key {key}')
        finish_key(key, o.raw, o.art, o.preview)


if __name__ == '__main__':
    main()
