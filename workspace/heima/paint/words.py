"""The inscription and the seal: ten characters written stroke by stroke, in stroke order, with our own brush.

Each stroke is a path in a 100 x 100 box plus a kind, which sets how the brush presses and lifts. Two maps come out:
the ink, and when the brush gets to each point (0..1 per column), so the film can write them.
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import distance_transform_edt
from ink import stroke, soak, on_paper, value_noise

HERE = Path(__file__).resolve().parent
# how the brush presses along a stroke, as a share of the full width
PRESS = {
    'h': [.72, .98, .80, .74, .80, 1.02, .66],      # across: press, travel light, press and stop
    'v': [.74, 1.10, .94, .88, .90, .96, .70],     # down, ending round
    'n': [.74, 1.10, .92, .88, .82, .55, .06],     # down, ending in a needle
    'p': [.55, 1.15, 1.0, .82, .55, .08],          # falling left, lifting off
    'k': [.25, .50, .78, 1.15, 1.45, 1.05, .10],   # falling right, pressing into the foot
    'd': [.12, .75, 1.30, 1.05, .30],              # a dot
    't': [.85, 1.15, .75, .42, .06],               # flicked up
    'z': [.70, .94, .78, .82, 1.15, .96, .92, .66],     # across, turn, down
    'g': [.72, 1.05, .90, .88, .92, 1.05, .60, .05],    # ending in a hook
}
GLYPHS = {
    '乾': [('h', (7, 21), (26, 18), (45, 16)), ('v', (26, 5), (27, 18), (26, 33)), ('v', (12, 36), (13, 50), (14, 65)),
          ('z', (12, 36), (28, 34), (40, 33), (40, 48), (39, 65)), ('h', (15, 49), (38, 47)), ('h', (15, 63), (38, 61)), ('h', (3, 78), (26, 75), (49, 72)),
          ('n', (26, 63), (27, 80), (26, 99)), ('p', (64, 6), (59, 21), (49, 36)), ('h', (60, 24), (76, 21), (92, 19)),
          ('g', (57, 43), (83, 38), (76, 50), (62, 68), (55, 83), (63, 93), (82, 93), (94, 88), (94, 72))],
    '坤': [('h', (5, 38), (20, 36), (35, 33)), ('v', (20, 13), (21, 44), (21, 74)), ('t', (3, 82), (18, 76), (39, 62)),
          ('v', (46, 28), (47, 48), (49, 70)), ('z', (46, 28), (68, 25), (87, 24), (86, 45), (84, 67)), ('h', (49, 47), (83, 44)), ('h', (50, 66), (83, 63)),
          ('n', (66, 5), (67, 50), (66, 100))],
    '未': [('h', (25, 29), (50, 26), (76, 24)), ('h', (8, 51), (50, 47), (93, 45)), ('n', (50, 5), (51, 50), (50, 99)),
          ('p', (48, 50), (34, 70), (8, 88)), ('k', (52, 50), (68, 69), (94, 87))],
    '定': [('d', (47, 2), (52, 7), (55, 14)), ('d', (17, 21), (15, 28), (11, 38)), ('g', (16, 25), (50, 22), (87, 19), (84, 26), (75, 36)),
          ('h', (28, 44), (50, 41), (72, 40)), ('v', (50, 42), (51, 64), (50, 87)), ('h', (52, 63), (76, 60)), ('p', (31, 55), (25, 76), (7, 95)),
          ('k', (23, 76), (46, 89), (97, 94))],
    '你': [('p', (33, 5), (24, 30), (4, 53)), ('v', (21, 36), (22, 66), (21, 97)), ('p', (55, 6), (49, 24), (37, 43)),
          ('g', (50, 27), (70, 24), (92, 22), (89, 29), (80, 39)), ('g', (66, 38), (67, 64), (66, 92), (55, 82)), ('p', (51, 52), (47, 64), (36, 78)),
          ('d', (79, 49), (87, 59), (94, 72))],
    '我': [('p', (42, 6), (28, 15), (10, 21)), ('h', (4, 42), (48, 38), (94, 34)), ('g', (30, 15), (31, 54), (30, 92), (18, 81)), ('t', (4, 71), (28, 61), (51, 49)),
          ('g', (56, 4), (60, 42), (72, 74), (91, 94), (94, 73)), ('p', (85, 47), (71, 68), (47, 89)), ('d', (71, 9), (79, 16), (86, 26))],
    '皆': [('h', (17, 22), (43, 18)), ('g', (16, 4), (17, 26), (16, 45), (45, 35)), ('p', (87, 8), (74, 17), (58, 24)),
          ('g', (56, 3), (56, 24), (58, 40), (74, 43), (91, 41), (92, 28)), ('p', (52, 46), (47, 53), (39, 60)), ('v', (25, 60), (26, 78), (27, 98)),
          ('z', (25, 60), (50, 57), (75, 55), (75, 76), (73, 98)), ('h', (28, 77), (72, 74)), ('h', (28, 94), (72, 92))],
    '是': [('v', (29, 5), (30, 23), (31, 43)), ('z', (29, 5), (50, 3), (71, 2), (71, 22), (69, 43)), ('h', (32, 23), (68, 21)), ('h', (32, 41), (68, 39)),
          ('h', (6, 56), (50, 52), (94, 49)), ('v', (51, 53), (52, 69), (51, 86)), ('h', (53, 69), (79, 66)), ('p', (32, 62), (26, 80), (7, 97)),
          ('k', (24, 78), (46, 91), (98, 96))],
    '黑': [('v', (23, 8), (24, 24), (26, 43)), ('z', (23, 8), (50, 6), (78, 4), (78, 22), (75, 41)), ('d', (36, 15), (40, 21), (42, 29)), ('p', (65, 13), (61, 21), (55, 29)),
          ('h', (27, 41), (74, 38)), ('v', (50, 7), (51, 40), (50, 74)), ('h', (17, 58), (50, 55), (83, 53)), ('h', (4, 76), (50, 72), (96, 69)),
          ('d', (20, 81), (16, 89), (8, 98)), ('d', (36, 83), (39, 89), (41, 97)), ('d', (57, 82), (61, 88), (64, 96)), ('d', (76, 80), (85, 87), (93, 98))],
    '马': [('z', (21, 13), (46, 11), (70, 9), (68, 28), (65, 46)), ('g', (29, 24), (27, 38), (24, 51), (56, 49), (86, 46), (85, 72), (79, 92), (70, 95), (58, 83)),
          ('h', (5, 71), (34, 68), (64, 65))],
}
COLUMNS = ['乾坤未定', '你我皆是黑马']            # right column first
BOX, GAP, SIDE = 170, 34, 44                       # one character, the space under it, the margins
COLW = BOX + 2 * SIDE
TALL = SIDE * 2 + 6 * BOX + 5 * GAP


def write(ink, when, text, x0, y0, seed):
    rng = np.random.default_rng(seed)
    plan = []
    for i, ch in enumerate(text):
        k = BOX * (1 + rng.normal(0, .025)) / 100
        ox, oy = x0 + rng.normal(0, 3), y0 + i * (BOX + GAP) + rng.normal(0, 2)
        plan += [(kind, np.array([(ox + (x + (50 - y) * .015) * k, oy + y * k) for x, y in pts]), ch) for kind, *pts in GLYPHS[ch]]
    # time: each stroke takes as long as it is, plus a short lift to the next
    lens = [np.hypot(*np.diff(p, axis=0).T).sum() + 45 for _, p, _ in plan]
    total, at = sum(lens), 0.0
    for q, (kind, p, ch) in enumerate(plan):
        full = BOX * (.118 if len(GLYPHS[ch]) < 8 else .098) * (1 + rng.normal(0, .05))
        if kind == 'k':
            full *= 1.12
        one = np.zeros_like(ink)
        spent = .06 + .30 * ((q * 7) % 10) / 10      # the brush dries out and is dipped again
        press = PchipInterpolator(np.linspace(0, 1, len(PRESS[kind])), PRESS[kind])
        path = stroke(one, p + rng.normal(0, .8, p.shape), lambda t: full * press(t), load=.97, dry=[0, spent * .5, spent, spent * 1.25, spent * .7], seed=seed * 50 + q, bristles=26)
        ys, xs = np.nonzero(one > .02)
        d = (xs[:, None] - path[None, ::8, 0]) ** 2 + (ys[:, None] - path[None, ::8, 1]) ** 2
        f = d.argmin(1) * 8 / len(path)
        t = (at + f * (lens[q] - 45)) / total
        new = one[ys, xs] > ink[ys, xs]
        when[ys[new], xs[new]] = np.where(ink[ys[new], xs[new]] > .3, np.minimum(when[ys[new], xs[new]], t[new]), t[new])
        ink[ys, xs] = np.maximum(ink[ys, xs], one[ys, xs])
        at += lens[q]


def seal(size=220):
    """A square seal cut in relief: a horse in seal script, white on cinnabar. Returns how much red is on the paper."""
    red = np.zeros((size, size), np.float32)
    m = 12
    red[m:-m, m:-m] = 1
    cut = np.zeros_like(red)
    k = size / 100
    for pts, w in (([(31, 17), (31, 62)], 6), ([(31, 18), (72, 18)], 5.5), ([(51, 18), (51, 60)], 5), ([(31, 32), (70, 32)], 5), ([(31, 46), (70, 46)], 5),
                   ([(31, 60), (60, 60), (76, 62), (77, 74), (74, 84), (66, 83)], 6), ([(31, 62), (27, 74), (20, 84)], 5), ([(42, 68), (40, 82)], 5), ([(52, 68), (52, 82)], 5), ([(62, 68), (64, 78)], 5)):
        stroke(cut, np.array(pts, float) * k, w * k, load=1, dry=0, seed=3)
    red *= 1 - np.clip(cut * 1.15, 0, 1)
    n = value_noise((size, size), 16, 5, 4)
    n2 = value_noise((size, size), 4, 6, 3)
    Y, X = np.mgrid[0:size, 0:size]
    edge = np.minimum(np.minimum(X, Y), np.minimum(size - 1 - X, size - 1 - Y)) - m
    red *= np.clip((edge + 7 * (n - .42)) / 3, 0, 1) * np.clip((n2 - .20) * 7, .25, 1) * np.clip(.72 + .6 * n, 0, 1)
    return np.clip(red, 0, 1)


def main():
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE
    W = COLW * 2
    ink = np.zeros((TALL, W), np.float32)
    when = np.zeros((TALL, W), np.float32)
    write(ink, when, COLUMNS[0], COLW + SIDE, SIDE, 3)
    write(ink, when, COLUMNS[1], SIDE, SIDE, 4)
    idx = distance_transform_edt(ink < .05, return_distances=False, return_indices=True)
    when = when[idx[0], idx[1]]
    ink = soak(ink, 77, .7, .7)
    np.save(out / 'words.npy', ink)
    np.save(out / 'when.npy', when)
    s = seal()
    np.save(out / 'seal.npy', s)
    p = on_paper(ink).astype(float)
    y, x = TALL - 330, COLW + 20
    p[y:y + 220, x:x + 220] = p[y:y + 220, x:x + 220] * (1 - s[..., None]) + np.array([178, 38, 30]) * s[..., None]
    Image.fromarray(np.hstack([p.astype(np.uint8), np.repeat((when * 255).astype(np.uint8)[..., None], 3, 2)])).save(out / 'words.png')


if __name__ == '__main__':
    main()
