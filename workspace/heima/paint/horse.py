"""The black horse: a jointed rig on a real gallop's footfalls, painted as brush ink. Writes the gallop atlas.

Units: withers height = 1, x forward (the rig faces right), y up. Angles in degrees from straight down, forward positive.
"""
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
from numba import njit
from PIL import Image, ImageDraw
from scipy.interpolate import CubicSpline
from scipy.ndimage import gaussian_filter
from ink import value_noise, stroke, soak, smooth, spline, on_paper

HERE = Path(__file__).resolve().parent
FRAMES = 12
S = 400                      # px per withers height
W, H = 1200, 768             # one frame
OX, OY = 640, 690            # where the rig's (0, 0) sits in the frame

# joint angles through one stride, by limb phase (0 = the hoof lands)
FORE = {'t': [0, .12, .24, .35, .5, .65, .8, .92],
        'h': [-22, -46, -70, -74, -52, -24, -8, -13],
        'r': [30, 0, -31, -22, 26, 66, 74, 50],
        'c': [27, 0, -40, -104, -88, -38, 34, 45],
        'p': [48, 58, -18, -140, -130, -80, 8, 44]}
HIND = {'t': [0, .12, .24, .35, .5, .65, .8, .92],
        'f': [54, 26, -8, -6, 30, 60, 72, 66],
        't2': [-12, -37, -56, -82, -84, -62, -34, -14],
        'm': [28, 0, -42, -66, -40, 0, 26, 38],
        'p': [52, 56, -34, -112, -104, -56, 4, 42]}


def cyc(table, key, phase):
    t = np.array(table['t'] + [1.0])
    v = np.array(table[key] + [table[key][0]], float)
    return float(CubicSpline(t, v, bc_type='periodic')(phase % 1))


def step(p, length, deg):
    a = np.radians(deg)
    return p + length * np.array([np.sin(a), -np.cos(a)])


def pose(phase):
    """Joint positions at stride phase 0..1."""
    P = {}
    tau = 2 * np.pi
    bob = 0.045 * np.cos(tau * (phase - 0.88))           # highest in the gathered float
    pitch = np.radians(5.5 * np.sin(tau * (phase - 0.02)))   # front up while the hinds push, down on the fores
    bend = 0.030 * np.cos(tau * (phase - 0.90))          # the back rounds when gathered
    c, s = np.cos(pitch), np.sin(pitch)

    def body(x, y):
        y = y + bend * (1 - (x / 0.45) ** 2)
        dx, dy = x, y - 0.78
        return np.array([dx * c - dy * s, 0.80 + bob + dx * s + dy * c])
    P['withers'] = body(.27, .985)
    P['back'] = body(-.02, .93)
    P['croup'] = body(-.34, .975)
    P['dock'] = body(-.56, .90)
    P['chest'] = body(.30, .73)
    P['girth'] = body(.14, .70)
    P['barrel'] = body(-.06, .735)
    P['flank'] = body(-.24, .79)
    P['haunch'] = body(-.385, .80)
    P['breast'] = body(.46, .74)
    nod = np.radians(5 * np.sin(tau * (phase - 0.10)))
    a = np.radians(44) + nod + pitch * .5
    P['neck0'] = body(.33, .84)
    P['neck1'] = P['neck0'] + .27 * np.array([np.cos(a - .10), np.sin(a - .10)])
    P['poll'] = P['neck1'] + .27 * np.array([np.cos(a + .10), np.sin(a + .10)])
    ha = np.radians(-43) + nod * 1.3
    hd = np.array([np.cos(ha), np.sin(ha)])
    hn = np.array([-hd[1], hd[0]])
    P['cheek'] = P['poll'] + .115 * hd - .035 * hn
    P['brow'] = P['poll'] + .10 * hd + .018 * hn
    P['nose'] = P['poll'] + .33 * hd + .004 * hn
    P['muzzle'] = P['poll'] + .395 * hd - .012 * hn
    P['chin'] = P['poll'] + .35 * hd - .045 * hn
    P['hd'], P['hn'] = hd, hn
    for name, off, side in (('F1', .36, 0), ('F2', .50, 1)):   # trailing fore, leading fore
        ph = (phase - off) % 1
        h = cyc(FORE, 'h', ph)
        sh = body(.40 + .0011 * (h + 45), .735)
        el = step(sh, .19, h)
        kn = step(el, .27, cyc(FORE, 'r', ph))
        fe = step(kn, .185, cyc(FORE, 'c', ph))
        ho = step(fe, .085, cyc(FORE, 'p', ph))
        P[name] = [sh, el, kn, fe, ho, cyc(FORE, 'p', ph)]
    for name, off in (('H1', 0.0), ('H2', .13)):
        ph = (phase - off) % 1
        hi = body(-.37, .80)
        st = step(hi, .25, cyc(HIND, 'f', ph))
        hk = step(st, .28, cyc(HIND, 't2', ph))
        fe = step(hk, .235, cyc(HIND, 'm', ph))
        ho = step(fe, .085, cyc(HIND, 'p', ph))
        P[name] = [hi, st, hk, fe, ho, cyc(HIND, 'p', ph)]
    return P


@njit(cache=True, nogil=True)
def cones(cs, k, W, H, S, OX, OY):
    """Smooth union of round cones (ax ay bx by ra rb): distance, plus blended along/across coordinates for bristles."""
    D = np.empty((H, W), np.float32)
    U = np.empty((H, W), np.float32)
    V = np.empty((H, W), np.float32)
    for j in range(H):
        for i in range(W):
            x, y = (i - OX) / S, (OY - j) / S
            acc = 0.0
            su = sv = sw = 0.0
            for q in range(cs.shape[0]):
                ax, ay, bx, by, ra, rb, off = cs[q]
                dx, dy = bx - ax, by - ay
                L2 = dx * dx + dy * dy + 1e-9
                t = ((x - ax) * dx + (y - ay) * dy) / L2
                t = min(1.0, max(0.0, t))
                ex, ey = x - ax - t * dx, y - ay - t * dy
                r = ra + (rb - ra) * t
                d = (ex * ex + ey * ey) ** 0.5 - r
                e = np.exp(-d / k)
                acc += e
                L = L2 ** 0.5
                su += e * (off + t * L)
                sv += e * ((-(x - ax) * dy + (y - ay) * dx) / L / r)
                sw += e
            D[j, i] = -k * np.log(acc + 1e-30)
            U[j, i] = su / (sw + 1e-30)
            V[j, i] = sv / (sw + 1e-30)
    return D, U, V


def cone(a, b, ra, rb, off=0.0):
    return [a[0], a[1], b[0], b[1], ra, rb, off]


def leg_cones(j, hind):
    a, b, c, d, e, pd = j
    if hind:
        heel = c + .032 * (c - b) / np.linalg.norm(c - b)
        return [cone(a, b, .150, .084), cone(b, c, .078, .034, .3), cone(c, d, .032, .022, .6), cone(heel, c, .015, .028, .6),
                cone(d, e, .026, .021, .9)]
    return [cone(a, b, .105, .080), cone(b, c, .067, .033, .2), cone(c, c, .034, .034, .45), cone(c, d, .025, .020, .5),
            cone(d, e, .025, .021, .7)]


def hoof(ink, j, load):
    """A hoof: a short wedge, wider at the flat sole, square to the pastern but turned a little toward the ground."""
    e, pd = j[4], j[5]
    a = np.radians(pd + (12 if pd > 0 else 4))
    d, n = np.array([np.sin(a), -np.cos(a)]), np.array([np.cos(a), np.sin(a)])
    quad = [e - .022 * n - .010 * d, e + .021 * n - .010 * d, e + .038 * n + .058 * d, e - .022 * n + .050 * d]
    im = Image.new('L', (W * 2, H * 2))
    ImageDraw.Draw(im).polygon([tuple(px(q) * 2) for q in quad], fill=255)
    m = gaussian_filter(np.asarray(im.resize((W, H), Image.BOX), np.float32) / 255, 1.1)
    np.maximum(ink, m * load, out=ink)


def px(p):
    return np.array([OX + p[0] * S, OY - p[1] * S])


def shape(cs, k, seed, rough=.010):
    D, U, V = cones(np.array(cs), k, W, H, S, OX, OY)
    D = D + (value_noise((H, W), 26, seed, 3) - .5) * rough * 2
    return smooth(.004, -.004, D), D, U, V


def lerp(a, b, t):
    return np.asarray(a) * (1 - t) + np.asarray(b) * t


def limb_strokes(s, j, hind, seed, load, thin=1.0):
    """One loaded stroke per bone, as a painter would: press at the joint, lift along the bone."""
    a, b, c, d, e, _ = j
    w = S * thin
    if hind:
        stroke(s, [px(a + [-.03, .06]), px(lerp(a, b, .5) + [-.02, 0]), px(b), px(lerp(b, c, .5)), px(c)], [w * .20, w * .24, w * .165, w * .105, w * .058], load=load, dry=[.16, .32, .24, .24, .02], seed=seed)
        stroke(s, [px(a + [.07, .02]), px(b + [.03, .03]), px(lerp(b, c, .35))], [w * .08, w * .11, w * .05], load=load, dry=[.45, .25, .3], seed=seed + 1)
    else:
        stroke(s, [px(a + [-.01, .05]), px(lerp(a, b, .6)), px(b), px(lerp(b, c, .5)), px(c)], [w * .13, w * .17, w * .125, w * .095, w * .060], load=load, dry=[.22, .30, .20, .24, .02], seed=seed)
    stroke(s, [px(c), px(lerp(c, d, .5)), px(d)], [w * .066, w * .044, w * .046], load=load, dry=[0, .22, .05], seed=seed + 2)
    stroke(s, [px(d), px(e)], [w * .052, w * .042], load=load, dry=[0, .08], seed=seed + 3)


def draw(phase, seed):
    P = pose(phase)
    ink = np.zeros((H, W), np.float32)
    far = np.zeros((H, W), np.float32)
    rng = np.random.default_rng(1234)                 # the same hair every frame; only the flow changes
    tau = 2 * np.pi
    jit = np.random.default_rng(seed)                 # each drawing is its own: strokes land a hair differently
    mottle = smooth(.30, .70, value_noise((H, W), 70, seed % 5 + 60, 5))

    # far legs first, in thinner ink
    for name, hind in (('H1', True), ('F1', False)):
        m, *_ = shape(leg_cones(P[name], hind), .010, seed + 3)
        s = np.zeros_like(ink)
        limb_strokes(s, P[name], hind, 40 + 7 * hind, .66, .92)
        lay = np.maximum(m * (.22 + .30 * mottle), s * smooth(.0, .30, gaussian_filter(m, 2.2)))
        hoof(lay, P[name], .70)
        far = np.maximum(far, m)
        ink = np.maximum(ink, lay)

    # tail: long strokes thrown back from the dock, whipping with the stride
    root = P['dock']
    for i in range(34):
        f = i / 33
        r = rng.random(5)
        lag = tau * (phase - .15 - .10 * f)
        lift = .17 * (1 - f) - .05 + .05 * np.sin(lag)
        L = .46 + .42 * r[0] * (1 - .4 * abs(f - .4))
        p1 = root + np.array([-.13, .055 + .05 * (1 - f)])
        p2 = root + np.array([-.13 - L * .40, lift + .02 + .035 * np.sin(lag - .8)])
        p3 = root + np.array([-.13 - L * .78, lift - .12 * f - .03 + .06 * np.sin(lag - 1.7) - .05 * r[1]])
        p4 = root + np.array([-.13 - L * 1.05, lift - .24 * f - .05 + .10 * np.sin(lag - 2.5) - .12 * r[2] + .07 * r[3]])
        stroke(ink, [px(q) for q in (root + np.array([.03, .0]), p1, p2, p3, p4)], [13, 21, 14 + 9 * r[4], 9, .8],
               load=[.97, .95, .86 + .1 * r[1], .74, .5], dry=[0, .10, .30, .44, .62], seed=100 + i)

    # trunk, neck, head and near legs: one silhouette
    n0, n1, po = P['neck0'], P['neck1'], P['poll']
    hd, hn = P['hd'], P['hn']
    trunk = [cone(P['chest'], P['girth'], .185, .190), cone(P['girth'], P['barrel'], .190, .172, .2), cone(P['barrel'], P['flank'], .172, .150, .45),
             cone(P['flank'], P['haunch'], .150, .178, .7), cone(P['withers'] - [0, .08], P['back'] - [0, .10], .085, .085, .1),
             cone(P['back'] - [0, .10], P['croup'] - [0, .10], .085, .10, .4), cone(P['haunch'], P['dock'] - [-.05, .05], .15, .055, .9),
             cone(P['breast'] - [.03, .0], P['chest'], .105, .16, .1),
             cone(n0 - [.02, .03], n1, .172, .112, .0), cone(n1, po - [.005, .02], .110, .066, .3)]
    head = [cone(po, P['cheek'], .058, .076, 0), cone(P['cheek'], P['nose'], .062, .038, .1), cone(P['brow'], P['nose'], .044, .034, .1),
            cone(P['nose'], P['muzzle'], .038, .036, .3), cone(P['chin'], P['muzzle'], .022, .024, .3)]
    m = shape(trunk, .030, seed + 5)[0]
    m = np.maximum(m, shape(head, .014, seed + 6, .005)[0])
    for name, hind in (('H2', True), ('F2', False)):
        m = np.maximum(m, shape(leg_cones(P[name], hind), .012, seed + 8)[0])

    s = np.zeros_like(ink)
    def lay(pts, width, load=.95, dry=.1, sd=0):
        pts = [px(np.asarray(q) + jit.normal(0, .0035, 2)) for q in pts]
        stroke(s, pts, [w * S for w in np.atleast_1d(width)] if np.ndim(width) else width * S, load=load, dry=dry, seed=sd, bristles=64)
    # along the back and rump, wet and black
    top = [P['withers'] + [.04, -.055], P['back'] + [.06, -.040], P['back'] + [-.12, -.035], P['croup'] + [.02, -.050], P['dock'] + [.10, -.035], P['dock'] + [.02, -.05]]
    lay(top, [.05, .085, .085, .12, .13, .05], .97, [.05, .10, .16, .04, .02, .1], 21)
    # the barrel: long dry strokes, more and more paper toward its middle
    belly0, belly1 = P['girth'] + [.12, -.13], P['flank'] + [-.02, -.105]
    for i, (v, w, d) in enumerate([(.14, .075, .36), (.30, .055, .60), (.47, .065, .56), (.66, .09, .42), (.86, .11, .22), (1.03, .085, .04)]):
        a0 = lerp(P['withers'] + [.03, -.10], belly0, v)
        a2 = lerp(P['croup'] + [.10, -.09], belly1, v)
        mid = lerp(P['back'] + [0, -.08], P['barrel'] + [.01, -.145], v)
        lay([a0, lerp(a0, mid, .55) + [0, -.008], mid, a2], [w * .25, w * .9, w, w * .5], .93, [d * .7, d, d + .06, d * .8], 30 + i)
    # the shoulder blade and breast
    sh = P['F2'][0]
    lay([P['withers'] + [.03, -.07], lerp(P['withers'], sh, .5) + [.035, .0], sh + [.01, .02], P['F2'][1]], [.03, .11, .15, .10], .95, [.30, .24, .12, .14], 41)
    lay([n0 + [.13, .02], P['breast'] + [.055, -.01], P['breast'] + [-.01, -.12], P['girth'] + [.12, -.155]], [.07, .10, .085, .02], .97, [.12, .02, .10, .3], 42)
    # the haunch, a full turn of the brush from croup to stifle
    hp, st = P['H2'][0], P['H2'][1]
    lay([P['croup'] + [.09, -.07], P['croup'] + [-.07, -.08], hp + [-.12, -.02], lerp(hp, st, .55) + [-.085, -.03], st + [-.035, -.02]], [.09, .15, .15, .12, .08], .97, [.20, .30, .26, .34, .4], 43)
    # the neck: crest dark, throat dark, dry between
    lay([po + [-.02, .01], n1 + [-.045, .035], n0 + [-.07, .05], P['withers'] + [.05, -.05]], [.09, .12, .15, .12], .97, [.02, .05, .08, .1], 44)
    lay([po + [.01, -.05], n1 + [.065, -.045], n0 + [.12, -.05], P['breast'] + [.03, .0]], [.055, .07, .10, .11], .96, [.02, .08, .16, .05], 45)
    lay([po + [-.0, -.03], n1 + [.01, -.0], n0 + [.03, -.01], P['chest'] + [.09, .05]], [.05, .09, .12, .10], .92, [.2, .38, .46, .40], 46)
    # the head: brow to muzzle, jaw, cheek
    lay([po + .02 * hn, P['brow'] + .012 * hn, P['nose'] + .012 * hn, P['muzzle'] + .008 * hn], [.07, .062, .052, .055], .97, [0, .05, .16, .0], 47)
    lay([po - .035 * hn, P['cheek'] - .02 * hn, P['chin'] + .008 * hn, P['muzzle'] - .012 * hn], [.07, .095, .052, .045], .96, [0, .10, .16, 0], 48)
    limb_strokes(s, P['F2'], False, 51, .96)
    limb_strokes(s, P['H2'], True, 61, .96)

    near = gaussian_filter(m, 2.0)
    body = np.maximum(m * smooth(.35, 1.0, gaussian_filter(m, 5) + .55 * mottle) * (.24 + .50 * mottle), s * smooth(.0, .22, near))
    # the brush lifts where near limbs cross the trunk: a broken, papery gap, never a drawn line
    yy, xx = np.mgrid[0:H, 0:W]
    X, Y = (xx - OX) / S, (OY - yy) / S
    for (a, b), rad in (((hp, st), .125), ((sh, P['F2'][1]), .092)):
        D, _, V = cones(np.array([cone(a, b, rad * 1.12, rad * .8)]), .01, W, H, S, OX, OY)
        front = smooth(-.2, .7, -V if b[1] < a[1] else V)
        broken = smooth(.42, .62, value_noise((H, W), (13, 13), seed % 3 + 90, 3))
        inside = smooth(.0, .06, gaussian_filter(m, 9) - .62)
        body *= 1 - .62 * np.exp(-((D - .004) / .008) ** 2) * front * broken * inside * smooth(.0, .10, Y - st[1] + .02)
    cover = np.clip(m + 0, 0, 1)
    ink = np.maximum(ink * (1 - cover), body)
    for name in ('H2', 'F2'):
        hoof(ink, P[name], .97)

    # ears
    for off, ld in ((-.028, .8), (.012, .97)):
        b0 = po + off * P['hd'] + .045 * P['hn']
        tip = b0 + .115 * P['hn'] - .055 * P['hd']
        stroke(ink, [px(b0), px((b0 + tip) / 2 + .006 * P['hd']), px(tip)], [15, 17, 2], load=ld, seed=7)

    # mane: strokes thrown back from the crest
    crest = [P['withers'] + [.02, -.01], n0 + (n1 - n0) * .45 + np.array([-.085, .115]), n1 + np.array([-.070, .085]), po + [-.045, .050], po + [.015, .055]]
    roots = spline(crest, 46)
    for i, rt in enumerate(roots):
        f = i / 45
        r = rng.random(5)
        lag = tau * (phase - .05 - .16 * (1 - f))
        L = (.17 + .17 * r[0]) * (.75 + .5 * np.sin(np.pi * min(1, f * 1.05)))
        up = .055 + .05 * np.sin(lag) + .05 * r[1]
        q1 = rt + np.array([-L * .30, up * .9])
        q2 = rt + np.array([-L * .70, up * 1.1 + .03 * np.sin(lag - 1)])
        q3 = rt + np.array([-L * 1.15, up * .7 + .06 * np.sin(lag - 1.9) - .05 * r[2]])
        stroke(ink, [px(q) for q in (rt + np.array([.03, -.03]), q1, q2, q3)], [13, 15 + 5 * r[3], 8, .6], load=[.98, .97, .92, .7],
               dry=[0, .05, .24, .5], seed=300 + i)
    # forelock
    for i in range(6):
        r = rng.random(3)
        b0 = po + .02 * P['hd'] + .05 * P['hn']
        stroke(ink, [px(b0), px(b0 + [-.02 - .05 * r[0], .05]), px(b0 + [-.12 - .08 * r[1], .05 + .05 * r[2] + .02 * np.sin(tau * phase)])], [9, 8, .6],
               load=[.96, .9, .6], dry=[0, .1, .45], seed=500 + i)

    # the eye: a fleck of bare paper under the brow
    e = px(P['brow'] + .030 * hd - .016 * hn)
    ang = np.arctan2(-hd[1], hd[0])
    ex, ey = xx - e[0], yy - e[1]
    u, v = ex * np.cos(ang) + ey * np.sin(ang), -ex * np.sin(ang) + ey * np.cos(ang)
    ink *= 1 - .8 * np.exp(-((u / 5.0) ** 2 + (v / 1.9) ** 2) ** 2)
    return soak(ink, seed + 20, .8, .9), gaussian_filter(np.maximum(cover, far), .8), P


def main():
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE
    draw(0, 1000)                                      # compile once before the threads start
    with ThreadPoolExecutor(6) as pool:
        done = list(pool.map(lambda f: draw(f / FRAMES, 1000 + 37 * f), range(FRAMES)))
    tiles = [d for d, _, _ in done]
    np.save(out / 'gallop-cover.npy', np.array([m for _, m, _ in done], np.float16))
    # where the necklace hangs on each drawing, in withers heights from the rig's (0, 0): the breast, and the crest the cord runs up to
    marks = [[[round(float(v), 4) for v in P[k] + np.array(o)] for k, o in (('breast', (.035, .035)), ('neck0', (-.02, .13)))] for _, _, P in done]
    (out / 'marks.json').write_text(json.dumps(marks))
    np.save(out / 'gallop.npy', np.array(tiles, np.float16))
    Image.fromarray(on_paper(np.vstack([tiles[4], tiles[9]]))).save(out / 'big.png')
    rows = [np.hstack(tiles[i:i + 3]) for i in range(0, FRAMES, 3)]
    Image.fromarray(on_paper(np.vstack(rows))).resize((1800, 1536), Image.LANCZOS).save(out / 'gallop-preview.png')


if __name__ == '__main__':
    main()
