"""A stroke-based repainter: turns a colour study into a gouache-like painting.

Layers go from large brushes to small ones. Each stroke is a straight-to-gently-curved band laid along the
picture's edges (the structure tensor of the study, blended with a per-region preferred direction), its colour
picked from the study blurred to the brush's size with a little jitter, its length cut where the colour under it
changes. Later, smaller layers only paint where the canvas still differs from the study or where the scene asks
for detail, so sky and water keep their big loose strokes and the subject gets small careful ones. Each stroke
carries bristle streaks, a soft ragged edge and a dry-brush tail; a paint-thickness map is kept and lit at the end,
and a faint canvas weave is laid over everything. Fixed seeds: the same inputs give the same picture.

Replay: a Painter records which grid points each layer painted, in what order, and where the ripples went. A second
Painter given that record (replay=) paints a slightly different study (the same scene without its moving actors) with
exactly the same strokes and random draws, so its picture differs from the first only around what was taken out.
"""
import numpy as np
from scipy import ndimage as ndi

LUMA = np.array([0.299, 0.587, 0.114], np.float32)


class Painter:
    def __init__(self, ref, label, detail, prior_ang, prior_w, styles, seed, ground=None, cov=None, replay=None,
                 dab_label=None):
        self.replay = replay
        self.record = dict(layers=[], ripples=None, p92=[])
        self.dab_label = dab_label if dab_label is not None else label
        self.ref = ref.astype(np.float32)
        self.H, self.W = ref.shape[:2]
        self.label = label
        self.detail = detail
        self.prior_ang = prior_ang
        self.prior_w = prior_w
        self.styles = styles
        self.cov = cov or {}
        self.rng = np.random.default_rng(seed)
        g = ground if ground is not None else ndi.gaussian_filter(self.ref, (60, 60, 0))
        self.canvas = np.array(g, np.float32)
        self.height = np.zeros((self.H, self.W), np.float32)
        # bristle profiles: smooth random rows, indexed across a stroke's width
        br = self.rng.random((512, 160)).astype(np.float32)
        br = ndi.gaussian_filter1d(br, 1.1, axis=1)
        br = (br - br.min(1, keepdims=True)) / (np.ptp(br, 1, keepdims=True) + 1e-6)
        self.bristles = br
        # per-label style lookup arrays
        self.nstrokes = 0

    # ------------------------------------------------------------------ flow
    def flow(self, sigma):
        lum = self.ref @ LUMA
        g = ndi.gaussian_filter(lum, sigma)
        gx = ndi.sobel(g, axis=1)
        gy = ndi.sobel(g, axis=0)
        ts = sigma * 2.0
        jxx = ndi.gaussian_filter(gx * gx, ts)
        jyy = ndi.gaussian_filter(gy * gy, ts)
        jxy = ndi.gaussian_filter(gx * gy, ts)
        a, b = jxx - jyy, 2 * jxy
        lam = np.sqrt(a * a + b * b)
        tr = jxx + jyy + 1e-9
        coh = lam / tr
        # the one picture-wide statistic: replayed too, or a change in one place would turn strokes everywhere
        k = len(self.record['p92'])
        p92 = self.replay['p92'][k] if self.replay is not None else float(np.percentile(lam, 92))
        self.record['p92'].append(p92)
        strength = np.clip(lam / (p92 + 1e-9), 0, 1)
        # the stroke runs along the edge: its doubled angle is the gradient's plus pi
        vx = -a / (lam + 1e-9)
        vy = -b / (lam + 1e-9)
        w = coh * strength
        px, py = np.cos(2 * self.prior_ang), np.sin(2 * self.prior_ang)
        sx = w * vx + self.prior_w * px
        sy = w * vy + self.prior_w * py
        sx = ndi.gaussian_filter(sx, max(1.0, sigma * 0.6))
        sy = ndi.gaussian_filter(sy, max(1.0, sigma * 0.6))
        weak = np.hypot(sx, sy) < 1e-4
        sx = np.where(weak, 1.0, sx)
        return 0.5 * np.arctan2(sy, sx)

    # ------------------------------------------------------------------ one stroke
    def stroke(self, x, y, th, ln_neg, ln_pos, wd, col, alpha, bend, bi, dry, hgt, bvar=0.08, bk=0.35,
               rag=0.15, mask_lab=None, snap=None):
        c, s = np.cos(th), np.sin(th)
        L = ln_neg + ln_pos
        hl = max(L / 2, 0.5)
        hw = max(wd / 2, 0.5)
        ext = max(ln_neg, ln_pos) + hw + abs(bend) * hl + 2
        x0 = int(max(0, np.floor(x - ext)))
        x1 = int(min(self.W, np.ceil(x + ext) + 1))
        y0 = int(max(0, np.floor(y - ext)))
        y1 = int(min(self.H, np.ceil(y + ext) + 1))
        if x1 <= x0 or y1 <= y0:
            return
        dx = (np.arange(x0, x1, dtype=np.float32) + 0.5 - x)[None, :]
        dy = (np.arange(y0, y1, dtype=np.float32) + 0.5 - y)[:, None]
        u = dx * c + dy * s
        v = -dx * s + dy * c
        uu = (u - (ln_pos - ln_neg) / 2) / hl
        v = v - bend * hl * uu * uu
        au = np.abs(uu)
        prof = np.sqrt(np.clip(1 - au ** 3, 0, 1)) * (1 - 0.22 * np.clip(uu, 0, 1))
        vn = v / hw
        row = self.bristles[bi]
        n = row.shape[0]
        bstep = max(3.0, min(n - 4.0, wd / 1.3))
        idx = np.clip(((vn * 0.5 + 0.5) * bstep + 2).astype(np.int32), 0, n - 1)
        br = row[idx]
        # ragged sides: the bristle pattern nibbles at the long edges (the ends stay clean)
        ragv = rag * np.clip((0.95 - au) / 0.35, 0, 1)
        edge = np.clip((prof * (1 - ragv * (1 - br)) - np.abs(vn)) * hw + 0.5, 0, 1)
        if not edge.any():
            return
        a = edge * alpha * (1 - bk * (1 - br))
        if dry > 0:
            d = np.clip((uu - (1 - 2 * dry)) / (2 * dry), 0, 1)
            a *= np.clip((br - d) * 3.0 + 0.6, 0, 1)
        sl = (slice(y0, y1), slice(x0, x1))
        if mask_lab is not None:
            m = self.cov.get(mask_lab)
            a = a * (m[sl] if m is not None else (self.label[sl] == mask_lab))
        if snap is not None:
            # cut in: fine strokes do not cross a colour edge of the study
            d = np.abs(self.ref[sl] - col[None, None, :]).mean(2)
            a = a * np.clip(1.6 - d / snap, 0, 1)
        cv = self.canvas[sl]
        tone = 1 + bvar * (br - 0.5)
        cv += a[..., None] * (col[None, None, :] * tone[..., None] - cv)
        hv = self.height[sl]
        hv += a * (hgt * (0.55 + 0.45 * br) - hv)
        self.nstrokes += 1

    # ------------------------------------------------------------------ helpers
    def _march(self, refb, x, y, th, col, maxlen, step, thr, lab0, clip_label):
        """How far a stroke may run each way before the colour under it changes (or the region ends)."""
        c, s = np.cos(th), np.sin(th)
        k = np.arange(1, int(maxlen / step) + 1, dtype=np.float32) * step
        out = []
        for sign in (1, -1):
            xs = np.clip((x + sign * c * k).astype(np.int32), 0, self.W - 1)
            ys = np.clip((y + sign * s * k).astype(np.int32), 0, self.H - 1)
            diff = np.abs(refb[ys, xs] - col).mean(1)
            bad = diff > thr
            if clip_label:
                bad |= self.label[ys, xs] != lab0
            inside = (x + sign * c * k >= 0) & (x + sign * c * k < self.W) & (y + sign * s * k >= 0) & \
                     (y + sign * s * k < self.H)
            bad |= ~inside
            j = int(np.argmax(bad)) if bad.any() else len(k)
            out.append(float(k[j - 1]) if j > 0 else step * 0.5)
        return out[0], out[1]

    def blurred(self, sigma):
        """The study blurred within each region only, so a stroke never picks up its neighbour's colour."""
        if sigma < 0.3:
            return self.ref
        out = np.empty_like(self.ref)
        for lab in np.unique(self.label):
            m = (self.label == lab)
            ys, xs = np.nonzero(m)
            pad = int(3 * sigma) + 2
            y0, y1 = max(0, ys.min() - pad), min(self.H, ys.max() + pad + 1)
            x0, x1 = max(0, xs.min() - pad), min(self.W, xs.max() + pad + 1)
            mm = m[y0:y1, x0:x1].astype(np.float32)
            num = ndi.gaussian_filter(self.ref[y0:y1, x0:x1] * mm[..., None], (sigma, sigma, 0))
            den = ndi.gaussian_filter(mm, sigma)
            sel = mm > 0
            blk = out[y0:y1, x0:x1]
            blk[sel] = num[sel] / np.maximum(den[sel], 1e-4)[:, None]
        return out

    # ------------------------------------------------------------------ a layer
    def layer(self, R, spacing=0.9, thr=0.03, pdet=0.0, first=False, blur=0.5, flow_sigma=None,
              alpha=0.92, only=None, len_scale=1.0, jit_scale=1.0, label_clip=False, height=1.0,
              mask_labels=None, snap=None, snap_labels=()):
        rng = self.rng
        refb = self.blurred(blur * R)
        theta = self.flow(flow_sigma if flow_sigma else max(1.2, R * 0.45))
        step = max(1.0, R * spacing)
        gy, gx = np.mgrid[0:self.H:step, 0:self.W:step]
        gx = (gx + rng.uniform(-0.5, 0.5, gx.shape) * step).clip(0, self.W - 1)
        gy = (gy + rng.uniform(-0.5, 0.5, gy.shape) * step).clip(0, self.H - 1)
        gx, gy = gx.ravel(), gy.ravel()
        ix, iy = gx.astype(np.int32), gy.astype(np.int32)
        if first:
            keep = np.ones(len(gx), bool)
        else:
            err = np.abs(self.canvas - refb).mean(2)
            err = ndi.uniform_filter(err, max(1, int(step)))
            e = err[iy, ix]
            keep = (e > thr) | (rng.random(len(gx)) < self.detail[iy, ix] * pdet)
        if only is not None:
            keep &= np.isin(self.label[iy, ix], only)
        sel = np.nonzero(keep)[0]
        li = len(self.record['layers'])
        if self.replay is not None:
            # the same points in the same order as the recorded run, and the same random draws for the shuffle
            sel = self.replay['layers'][li].copy()
            rng.shuffle(np.arange(len(sel)))
        else:
            rng.shuffle(sel)
        self.record['layers'].append(sel.copy())
        for i in sel:
            x, y = gx[i], gy[i]
            xi, yi = ix[i], iy[i]
            lab = int(self.label[yi, xi])
            st = self.styles[lab]
            col = refb[yi, xi].copy()
            jv = st['jit'] * jit_scale
            col = col * (1 + rng.normal(0, jv)) + rng.normal(0, jv * 0.35, 3).astype(np.float32) * col.mean()
            col = np.clip(col, 0, 1).astype(np.float32)
            th = theta[yi, xi] + rng.normal(0, st['ajit'])
            lmax = R * rng.uniform(*st['len']) * len_scale
            ln_pos, ln_neg = self._march(refb, x, y, th, refb[yi, xi], lmax / 2, max(1.0, R * 0.5),
                                         st['edge'], lab, label_clip)
            ln_pos = max(ln_pos, R * 0.45)
            ln_neg = max(ln_neg, R * 0.45)
            wd = 2 * R * rng.uniform(0.8, 1.1)
            # bend with the flow between the two ends
            c, s = np.cos(th), np.sin(th)
            xa = int(np.clip(x + c * ln_pos, 0, self.W - 1))
            ya = int(np.clip(y + s * ln_pos, 0, self.H - 1))
            xb = int(np.clip(x - c * ln_neg, 0, self.W - 1))
            yb = int(np.clip(y - s * ln_neg, 0, self.H - 1))
            dth = theta[ya, xa] - theta[yb, xb]
            dth = (dth + np.pi / 2) % np.pi - np.pi / 2
            bend = float(np.clip(dth * 0.5, -0.35, 0.35)) + rng.normal(0, 0.04)
            fine = R < 3.0
            self.stroke(x, y, th, ln_neg, ln_pos, wd, col, alpha * st['alpha'], bend,
                        int(rng.integers(len(self.bristles))), st['dry'] * rng.uniform(0.5, 1.2),
                        height * rng.uniform(0.7, 1.0), bvar=st['bvar'], bk=st['bk'] * (0.5 if fine else 1.0),
                        rag=0.05 if fine else 0.15,
                        mask_lab=lab if (mask_labels and R >= mask_labels.get(lab, 1e9)) else None,
                        snap=snap if lab in snap_labels else None)
        return len(sel)

    def ripples(self, n, water_lab, yh, seed):
        """Broken horizontal touches on the water, densest where a reflection is bright: a few lighter, a few
        darker than the paint under them, longer and wider towards the viewer."""
        rng = np.random.default_rng(seed)
        refb = self.blurred(1.5)
        lum = refb @ LUMA
        if self.replay is not None:
            ys, xs, w = self.replay['ripples']
        else:
            ys, xs = np.nonzero(self.label == water_lab)
            if len(ys) == 0:
                return
            lw = lum[ys, xs]
            base = np.percentile(lw, 40)
            w = 0.08 + np.clip((lw - base) / (lw.max() - base + 1e-6), 0, 1) ** 1.5
        self.record['ripples'] = (ys, xs, w)
        pick = rng.choice(len(ys), size=n, p=w / w.sum())
        for i in pick:
            y, x = ys[i] + rng.random(), xs[i] + rng.random()
            t = float(np.clip((y - yh) / (self.H - yh), 0, 1))
            ln = (6 + 46 * t ** 1.2) * rng.uniform(0.5, 1.5)
            wd = 1.2 + 2.6 * t * rng.uniform(0.7, 1.2)
            c = refb[ys[i], xs[i]]
            k = rng.uniform(1.18, 1.45) if rng.random() < 0.62 else rng.uniform(0.7, 0.85)
            col = np.clip(c * k, 0, 1).astype(np.float32)
            self.stroke(x, y, rng.normal(0, 0.015), ln / 2, ln / 2, wd, col, rng.uniform(0.35, 0.7),
                        rng.normal(0, 0.03), int(rng.integers(len(self.bristles))), 0.35, 0.6, bvar=0.1, bk=0.3,
                        rag=0.1, mask_lab=water_lab)

    def dabs(self, dabs, label_ok=True, skip=None):
        """The light strokes. A dab for which skip(d) is true is left out (the engine draws it, or it belonged to an
        actor), but its random draws are still taken, so every other light keeps its exact touch."""
        rng = self.rng
        for d in dabs:
            xi, yi = int(d['x']), int(d['y'])
            if not (0 <= xi < self.W and 0 <= yi < self.H):
                continue
            if d.get('only') is not None and label_ok and self.dab_label[yi, xi] != d['only']:
                continue
            ln = max(d['len'], 1.0)
            ang = d['ang'] + rng.normal(0, 0.05)
            bend = rng.normal(0, 0.05)
            bi = int(rng.integers(len(self.bristles)))
            if skip is not None and skip(d):
                continue
            self.stroke(d['x'], d['y'], ang, ln / 2, ln / 2, d['wd'], d['col'], min(1.0, d['a']), bend, bi, 0.15,
                        0.9, bvar=0.06, bk=0.2, rag=0.1)

    def ripples_in(self, mask, water_lab, yh, seed, density=1 / 600):
        """Extra ripple touches inside mask only (where an actor was taken out of the water), seeded on their own."""
        rng = np.random.default_rng(seed)
        refb = self.blurred(1.5)
        ys, xs = np.nonzero(mask & (self.label == water_lab))
        if len(ys) == 0:
            return 0
        n = max(1, int(len(ys) * density * 1.4))
        for i in rng.choice(len(ys), size=n):
            y, x = ys[i] + rng.random(), xs[i] + rng.random()
            t = float(np.clip((y - yh) / (self.H - yh), 0, 1))
            ln = (6 + 46 * t ** 1.2) * rng.uniform(0.5, 1.5)
            wd = 1.2 + 2.6 * t * rng.uniform(0.7, 1.2)
            c = refb[ys[i], xs[i]]
            k = rng.uniform(1.18, 1.45) if rng.random() < 0.62 else rng.uniform(0.7, 0.85)
            col = np.clip(c * k, 0, 1).astype(np.float32)
            self.stroke(x, y, rng.normal(0, 0.015), ln / 2, ln / 2, wd, col, rng.uniform(0.35, 0.7),
                        rng.normal(0, 0.03), int(rng.integers(len(self.bristles))), 0.35, 0.6, bvar=0.1, bk=0.3,
                        rag=0.1, mask_lab=water_lab)
        return n

    # ------------------------------------------------------------------ hand
    def wobble(self, amp=1.1, size=5.0, seed=11, keep=None):
        """Shift the paint by a small smooth random field (amp px, features about size px): no edge stays ruled,
        as no hand draws a straight line. keep (0..1) holds it still where it must not move."""
        rng = np.random.default_rng(seed)
        dy = ndi.gaussian_filter(rng.standard_normal((self.H, self.W)).astype(np.float32), size)
        dx = ndi.gaussian_filter(rng.standard_normal((self.H, self.W)).astype(np.float32), size)
        dy *= amp / (dy.std() + 1e-6)
        dx *= amp / (dx.std() + 1e-6)
        if keep is not None:
            dy *= 1 - keep
            dx *= 1 - keep
        yy, xx = np.mgrid[0:self.H, 0:self.W].astype(np.float32)
        for c in range(3):
            self.canvas[..., c] = ndi.map_coordinates(self.canvas[..., c], [yy + dy, xx + dx], order=1,
                                                      mode='nearest')
        self.height = ndi.map_coordinates(self.height, [yy + dy, xx + dx], order=1, mode='nearest')

    # ------------------------------------------------------------------ finish
    def finish(self, relief=0.06, weave=0.022, grain=0.018, seed=7, calm=None, dither=1.6):
        rng = np.random.default_rng(seed)
        out = self.canvas.copy()
        h = ndi.gaussian_filter(self.height, 0.7)
        gx = ndi.sobel(h, axis=1) / 8
        gy = ndi.sobel(h, axis=0) / 8
        # light from the upper left
        shade = -(gx * -0.6 + gy * -0.8)
        shade = np.clip(shade * 4.0, -1, 1)
        if calm is not None:
            shade = shade * (1 - 0.5 * calm)
        out *= (1 + relief * shade)[..., None]
        # canvas: a fine plain weave with irregular threads, plus tooth
        yy, xx = np.mgrid[0:self.H, 0:self.W].astype(np.float32)
        tw = ndi.gaussian_filter(rng.standard_normal((self.H, self.W)).astype(np.float32), (0.6, 6))
        th = ndi.gaussian_filter(rng.standard_normal((self.H, self.W)).astype(np.float32), (6, 0.6))
        wv = (np.sin(xx * (2 * np.pi / 3.6) + tw * 2.0) * np.sin(yy * (2 * np.pi / 3.6) + th * 2.0))
        tooth = ndi.gaussian_filter(rng.standard_normal((self.H, self.W)).astype(np.float32), 0.8)
        tooth /= tooth.std() + 1e-6
        tex = weave * wv + grain * tooth
        # paint lies thinner where it was laid dry: the weave shows more there
        thin = np.clip(1.0 - self.height, 0.3, 1.0)
        out *= (1 + tex * (0.5 + 0.5 * thin))[..., None]
        # the canvas's tooth in the darks too: a fine additive grain of about dither/255, a little soft so the
        # encoder keeps it, which also breaks any stepped bands in the dark gradients
        if dither > 0:
            g = ndi.gaussian_filter(rng.standard_normal((self.H, self.W)).astype(np.float32), 0.7)
            g /= g.std() + 1e-6
            dark = np.clip(1.0 - (out @ LUMA) / 0.35, 0, 1)
            out += (g * dark * dither / 255.0)[..., None]
        return np.clip(out, 0, 1)
