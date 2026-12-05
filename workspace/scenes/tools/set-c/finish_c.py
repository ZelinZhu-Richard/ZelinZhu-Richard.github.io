"""Fade, encode and preview the set-C heroes exactly as set B's finish_b.py (and so ../finish.py) does.

    python3 workspace/scenes/tools/set-c/finish_c.py KEY [KEY ...] [--raw DIR] [--art DIR] [--preview DIR]

KEY is one of camera, headphones, cards, shelf. This loads ../set-b/finish_b.py read-only and runs its finish():
<raw>/<KEY>-raw.npy (written by render_<KEY>.py) gets ../finish.py's hero_mask (the rounded, off-centre superellipse
fade, zero on every frame edge) and its encoder (WebP quality 82, alpha kept, seeded dither, premultiplied half-size,
the small file's frame kept exactly transparent; over the 200 KB / 75 KB budget the alpha's quality steps down, then
the colour's), and writes

  art/<KEY>-hero.webp     1800 x 1500   (only when the raw render is full size)
  art/<KEY>-hero-sm.webp   900 x  750

Previews (git-ignored, --preview, default workspace/home/_dev/scenes/set-c/): the image over the page colour, a 320 px
thumbnail, side by side with research-hero, a mock of the page's opening, and a luminance report beside Research's.
"""
import argparse
import importlib.util
import os
import sys

sys.dont_write_bytecode = True
SETC = os.path.dirname(os.path.abspath(__file__))
TOOLS = os.path.dirname(SETC)
SCENES = os.path.dirname(TOOLS)
WORKSPACE = os.path.dirname(SCENES)

_spec = importlib.util.spec_from_file_location('finish_b', os.path.join(TOOLS, 'set-b', 'finish_b.py'))
FB = importlib.util.module_from_spec(_spec)
sys.modules['finish_b'] = FB
_spec.loader.exec_module(FB)
FIN = FB.FIN

KEYS = ('camera', 'headphones', 'cards', 'shelf')
# the page each picture opens (the mock's title only; the joiner names the pages)
TITLES = {'camera': 'Gym', 'headphones': 'Paper Piano', 'cards': 'Flash', 'shelf': 'GitHub stars'}
SEEDS = {k: 51 + 2 * i for i, k in enumerate(KEYS)}
FB.TITLES.update(TITLES)
FB.SEEDS.update(SEEDS)
for k in KEYS:
    FIN.BUDGET[f'{k}-hero.webp'], FIN.BUDGET[f'{k}-hero-sm.webp'] = FIN.HERO_BUDGET


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('keys', nargs='+', choices=KEYS + ('research',))
    dev = os.path.join(WORKSPACE, 'home', '_dev', 'scenes', 'set-c')
    ap.add_argument('--raw', default=dev)
    ap.add_argument('--art', default=os.path.join(SCENES, 'art'))
    ap.add_argument('--preview', default=dev)
    o = ap.parse_args()
    for k in o.keys:
        if k == 'research':
            rr, ra = FB.load_rgba_webp(os.path.join(o.art, 'research-hero.webp'))
            FB.stats('research', rr, ra)
            continue
        FB.finish(k, o.raw, o.art, o.preview)


if __name__ == '__main__':
    main()
