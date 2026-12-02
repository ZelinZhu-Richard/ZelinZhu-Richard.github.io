"""Fade, encode and preview the set-B heroes exactly as finish.py does the Research hero.

    python3 workspace/scenes/tools/set-b/finish_b.py KEY [KEY ...] [--raw DIR] [--art DIR] [--preview DIR]

KEY is one of blog, daily, skills, colophon, lost. Reads <raw>/<KEY>-raw.npy (written by render_<KEY>.py), applies
finish.py's hero_mask (the same rounded, off-centre superellipse fade, zero on every frame edge) and its encoder
(WebP quality 82, alpha kept, seeded dither, premultiplied half-size), and writes

  art/<KEY>-hero.webp     1800 x 1500   (only when the raw render is full size)
  art/<KEY>-hero-sm.webp   900 x  750

A draft render at another size is faded and previewed only. Previews (git-ignored) go to --preview: the image over
the page colour, a 320 px thumbnail, the image side by side with research-hero at the same size, and a mock of the
page's hero (the title in the system sans beside the art, placed by the CSS rule for .hero-art), with a luminance
report so the art never outshines the Research paper (the title stays the brightest thing on the page).
"""
import argparse
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

SETB = os.path.dirname(os.path.abspath(__file__))
TOOLS = os.path.dirname(SETB)
SCENES = os.path.dirname(TOOLS)
WORKSPACE = os.path.dirname(SCENES)
sys.path.insert(0, TOOLS)
sys.dont_write_bytecode = True

import finish as FIN  # noqa: E402  (read-only: hero_mask, encode, resize_premultiplied)

KEYS = ('blog', 'daily', 'skills', 'colophon', 'lost')
TITLES = {'blog': 'Blog', 'daily': 'Daily', 'skills': 'Skills', 'colophon': 'Colophon', 'lost': 'Lost'}
SEEDS = {k: 31 + 2 * i for i, k in enumerate(KEYS)}
for k in KEYS:
    FIN.BUDGET[f'{k}-hero.webp'], FIN.BUDGET[f'{k}-hero-sm.webp'] = FIN.HERO_BUDGET
LUMA = np.array([0.2126, 0.7152, 0.0722], np.float32)


def over(rgb, a, bg=FIN.BG):
    return rgb * a[..., None] + bg * (1 - a[..., None])


def stats(name, rgb, a):
    c = over(rgb, a)
    lum = c @ LUMA * 255
    p = np.percentile(lum, [99.0, 99.5, 99.9, 100.0])
    edge = max(a[0].max(), a[-1].max(), a[:, 0].max(), a[:, -1].max())
    # the hottest small region: the 99.9th percentile within the object only
    m = a > 0.5
    obj = np.percentile(lum[m], [50, 99, 99.9]) if m.any() else [0, 0, 0]
    print(f'{name}: luma over page p99 {p[0]:.0f}  p99.5 {p[1]:.0f}  p99.9 {p[2]:.0f}  max {p[3]:.0f} | object '
          f'median {obj[0]:.0f} p99 {obj[1]:.0f} p99.9 {obj[2]:.0f} | coverage {m.mean() * 100:.1f}% | '
          f'edge alpha {edge:.4f}')


def load_rgba_webp(path):
    im = np.asarray(Image.open(path).convert('RGBA'), np.float32) / 255
    return im[..., :3], im[..., 3]


def to_img(rgb, a):
    return Image.fromarray((np.clip(over(rgb, a), 0, 1) * 255 + 0.5).astype(np.uint8), 'RGB')


def font(px):
    for f in ('/System/Library/Fonts/SFNS.ttf', '/System/Library/Fonts/Helvetica.ttc',
              '/System/Library/Fonts/Supplemental/Arial.ttf'):
        if os.path.exists(f):
            try:
                return ImageFont.truetype(f, px)
            except OSError:
                pass
    return ImageFont.load_default()


def page_mock(rgb, a, title, W=1600, H=900):
    """The desktop rule: .hero-art{top:clamp(40px,11vh,128px); right:-6vw; width:min(55vw,108svh - 104px)}
    with mask linear-gradient(90deg, transparent, #000 24%); the title in ink white at the left."""
    page = np.empty((H, W, 3), np.float32)
    t = np.linspace(0, 1, H, dtype=np.float32)[:, None, None]
    page[:] = FIN.BG * (1 - t) + FIN.BG_LOW * t
    w = int(min(0.55 * W, 1.08 * H - 104))
    h = round(w * a.shape[0] / a.shape[1])
    top = int(min(max(40, 0.11 * H), 128))
    left = W + int(0.06 * W) - w
    im = Image.fromarray((np.clip(rgb, 0, 1) * 255).astype(np.uint8), 'RGB').resize((w, h), Image.LANCZOS)
    al = Image.fromarray((a * 255).astype(np.uint8), 'L').resize((w, h), Image.LANCZOS)
    im = np.asarray(im, np.float32) / 255
    al = np.asarray(al, np.float32) / 255
    al = al * np.clip(np.linspace(0, 1 / 0.24, w, dtype=np.float32), 0, 1)[None, :]
    x0, x1 = max(left, 0), min(left + w, W)
    y1 = min(top + h, H)
    sub_a = al[:y1 - top, x0 - left:x1 - left, None]
    page[top:y1, x0:x1] = im[:y1 - top, x0 - left:x1 - left] * sub_a + page[top:y1, x0:x1] * (1 - sub_a)
    out = Image.fromarray((np.clip(page, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGB')
    d = ImageDraw.Draw(out)
    d.text((int(0.06 * W), int(0.20 * H)), title, font=font(int(0.13 * W)), fill=(0xec, 0xe9, 0xe1))
    return out


def finish(key, raw, art, prev):
    path = os.path.join(raw, f'{key}-raw.npy')
    a = np.load(path).astype(np.float32)
    rgb, al = np.clip(a[..., :3], 0, 1), np.clip(a[..., 3], 0, 1)
    h, w = al.shape
    al = al * FIN.hero_mask(h, w)
    full = (w, h) == (1800, 1500)
    os.makedirs(prev, exist_ok=True)
    if full:
        big = os.path.join(art, f'{key}-hero.webp')
        sm = os.path.join(art, f'{key}-hero-sm.webp')
        FIN.encode(rgb, al, big, SEEDS[key])
        rgb2, al2 = FIN.resize_premultiplied(rgb, al, (w // 2, h // 2))
        # Lanczos rings a hair above zero on the frame itself, which the dither can round up to 1/255: the frame
        # stays exactly transparent, as the contract says.
        al2[0], al2[-1], al2[:, 0], al2[:, -1] = 0, 0, 0, 0
        FIN.encode(rgb2, al2, sm, SEEDS[key] + 1)
        rgb, al = load_rgba_webp(big)          # preview what ships
        r2, a2 = load_rgba_webp(sm)
        to_img(r2, a2).save(os.path.join(prev, f'{key}-sm-over-page.png'))
    stats(key, rgb, al)
    img = to_img(rgb, al)
    img.save(os.path.join(prev, f'{key}-over-page.png'))
    img.resize((320, round(320 * h / w)), Image.LANCZOS).save(os.path.join(prev, f'{key}-thumb320.png'))
    # side by side with the Research hero at the same size
    rr, ra = load_rgba_webp(os.path.join(art, 'research-hero.webp'))
    ref = to_img(rr, ra).resize((720, 600), Image.LANCZOS)
    cur = img.resize((720, 600), Image.LANCZOS)
    pair = Image.new('RGB', (1440 + 8, 600), (0x0c, 0x0b, 0x19))
    pair.paste(ref, (0, 0))
    pair.paste(cur, (728, 0))
    pair.save(os.path.join(prev, f'{key}-vs-research.png'))
    page_mock(rgb, al, TITLES[key]).save(os.path.join(prev, f'{key}-page-mock.png'))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('keys', nargs='+', choices=KEYS + ('research',))
    ap.add_argument('--raw', default=os.path.join(WORKSPACE, 'home', '_dev', 'scenes', 'set-b'))
    ap.add_argument('--art', default=os.path.join(SCENES, 'art'))
    ap.add_argument('--preview', default=os.path.join(WORKSPACE, 'home', '_dev', 'scenes', 'set-b'))
    o = ap.parse_args()
    for k in o.keys:
        if k == 'research':
            rr, ra = load_rgba_webp(os.path.join(o.art, 'research-hero.webp'))
            stats('research', rr, ra)
            continue
        finish(k, o.raw, o.art, o.preview)


if __name__ == '__main__':
    main()
