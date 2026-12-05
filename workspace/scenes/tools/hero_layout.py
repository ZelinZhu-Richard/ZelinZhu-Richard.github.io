"""Plate layout shared by paint_plates.py (system Python with Pillow) and render_hero.py (Blender's Python).

Pure json and math, so both interpreters can import it. All lengths in millimetres, plate-local: origin at the
plate centre, x to the right, y up towards the plate's header (texture v = y / H + 0.5).
"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))


def load():
    with open(os.path.join(HERE, 'hero_layout.json')) as f:
        return json.load(f)


def cells(L):
    """The 4 x 3 thumbnails: image box (x0, y0, x1, y1) and the caption's top edge, row by row from the top."""
    W, H = L['plate_mm']
    m, g = L['margin_mm'], L['grid']
    gw = W - m['left'] - m['right']
    gh = H - m['top'] - m['bottom']
    cw = (gw - g['gap_x_mm'] * (g['cols'] - 1)) / g['cols']
    ch = (gh - g['gap_y_mm'] * (g['rows'] - 1)) / g['rows']
    ih = ch - g['caption_mm']
    out = []
    for r in range(g['rows']):
        for c in range(g['cols']):
            x0 = -W / 2 + m['left'] + c * (cw + g['gap_x_mm'])
            y1 = H / 2 - m['top'] - r * (ch + g['gap_y_mm'])
            out.append({'col': c, 'row': r, 'index': r * g['cols'] + c, 'x0': x0, 'x1': x0 + cw, 'y0': y1 - ih,
                        'y1': y1})
    return out


def lens_center(L):
    """Where the loupe's optical axis meets the top plate."""
    c = next(c for c in cells(L) if [c['col'], c['row']] == list(L['lens_cell']))
    ox, oy = L['lens_offset_mm']
    return ((c['x0'] + c['x1']) / 2 + ox, (c['y0'] + c['y1']) / 2 + oy)
