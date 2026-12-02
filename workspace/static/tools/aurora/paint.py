"""A stroke painter: repaints a colour study as gouache, from big loose brushes down to small careful ones.

Each layer scatters seed points on a jittered grid. A point is painted when the canvas there still differs from the
study (blurred to the brush's size, inside its own region only) or when the scene asks for detail there. From each
seed a stroke is traced both ways along the flow field (the edge direction of the study, from its colour structure
tensor, blended with a preferred direction per region: vertical in the aurora, level on water and ice, along the
fur on the bear). A stroke stops where the study's colour under it changes, at a region boundary when that region
is clipped, or at its length limit, so it bends with the forms it covers.

A stroke is a curved band of round-capped paint: the bristles leave streaks along it, its sides are a little ragged,
it starts full and may run dry towards its end. Its colour is the study's, with a little jitter. Each stroke also
lays down "paint thickness", lit at the end as a faint relief, and a canvas weave and tooth show through, more where
the paint is thin. Every random choice comes from one seeded generator, so a run is reproducible.
"""
import numpy as np
from scipy import ndimage as ndi

F32 = np.float32
LUMA = np.array([0.2126, 0.7152, 0.0722], F32)


class Painter:
    def __init__(self, ref, label, styles, prior_ang, prior_w, seed, ground_sigma=22.0, calm=None):
        self.ref = np.ascontiguousarray(ref, F32)
        self.H, self.W = ref.shape[:2]
        self.label = label
        self.styles = styles
        self.prior_ang = prior_ang
        self.prior_w = prior_w
        self.calm = calm if calm is not None else np.zeros((self.H, self.W), F32)
        self.rng = np.random.default_rng(seed)
        self.canvas = self.blurred(ground_sigma).copy()
        self.height = np.zeros((self.H, self.W), F32)
        br = self.rng.random((1024, 128)).astype(F32)
        br = ndi.gaussian_filter1d(br, 0.9, axis=1)
        br = (br - br.min(1, keepdims=True)) / (np.ptp(br, 1, keepdims=True) + 1e-6)
        self.bank = br
        self.masks = {}
        self.count = 0

    # ------------------------------------------------------------------ maps
    def blurred(self, sigma):
        """The study blurred inside each region only, so a stroke never picks up its neighbour's colour."""
        if sigma < 0.4:
            return self.ref
        out = np.empty_like(self.ref)
        for lab in np.unique(self.label):
            m = self.label == lab
            ys, xs = np.nonzero(m)
            pad = int(3 * sigma) + 2
            y0, y1 = max(0, ys.min() - pad), min(self.H, ys.max() + pad + 1)
            x0, x1 = max(0, xs.min() - pad), min(self.W, xs.max() + pad + 1)
            mm = m[y0:y1, x0:x1].astype(F32)
            num = ndi.gaussian_filter(self.ref[y0:y1, x0:x1] * mm[..., None], (sigma, sigma, 0))
            den = ndi.gaussian_filter(mm, sigma)
            sel = mm > 0
            blk = out[y0:y1, x0:x1]
            blk[sel] = num[sel] / np.maximum(den[sel], 1e-5)[:, None]
        return out

    def flow(self, sigma):
        """Stroke angle per pixel: along the study's edges, blended with the preferred direction."""
        g = ndi.gaussian_filter(self.ref, (sigma, sigma, 0))
        gx = ndi.sobel(g, axis=1)
        gy = ndi.sobel(g, axis=0)
        ts = max(1.5, sigma * 1.6)
        jxx = ndi.gaussian_filter((gx * gx).sum(2), ts)
        jyy = ndi.gaussian_filter((gy * gy).sum(2), ts)
        jxy = ndi.gaussian_filter((gx * gy).sum(2), ts)
        a, b = jxx - jyy, 2 * jxy
        lam = np.sqrt(a * a + b * b)
        coh = lam / (jxx + jyy + 1e-9)
        strength = np.clip(lam / (np.percentile(lam, 90) + 1e-9), 0, 1)
        w = coh * strength
        # the stroke runs across the gradient: doubled angle + pi
        vx = -a / (lam + 1e-9)
        vy = -b / (lam + 1e-9)
        pw = self.prior_w
        sx = w * vx + pw * np.cos(2 * self.prior_ang)
        sy = w * vy + pw * np.sin(2 * self.prior_ang)
        sm = max(1.0, sigma * 0.8)
        sx = ndi.gaussian_filter(sx, sm)
        sy = ndi.gaussian_filter(sy, sm)
        return (0.5 * np.arctan2(sy, sx)).astype(F32)

    # ------------------------------------------------------------------ tracing (vectorised over a layer)
    def trace(self, x, y, theta, refb, cols, R, maxlen, thr, clip):
        N = len(x)
        step = max(0.8, R * 0.55)
        nst = max(1, int(maxlen / 2 / step))
        lab0 = self.label[y.astype(int), x.astype(int)]
        out = []
        for sign in (1.0, -1.0):
            th0 = theta[y.astype(int), x.astype(int)]
            dx, dy = np.cos(th0) * sign, np.sin(th0) * sign
            px, py = x.copy(), y.copy()
            alive = np.ones(N, bool)
            pts = [np.stack([px, py], 1)]
            for k in range(nst):
                ix = np.clip(px.astype(int), 0, self.W - 1)
                iy = np.clip(py.astype(int), 0, self.H - 1)
                th = theta[iy, ix]
                vx, vy = np.cos(th), np.sin(th)
                flip = (vx * dx + vy * dy) < 0
                vx = np.where(flip, -vx, vx)
                vy = np.where(flip, -vy, vy)
                # limit the bend per step
                turn = vx * dx + vy * dy
                vx = np.where(turn < 0.6, dx, 0.35 * dx + 0.65 * vx)
                vy = np.where(turn < 0.6, dy, 0.35 * dy + 0.65 * vy)
                nn = np.hypot(vx, vy) + 1e-9
                vx, vy = vx / nn, vy / nn
                nx, ny = px + vx * step, py + vy * step
                inb = (nx >= 0) & (nx < self.W - 1) & (ny >= 0) & (ny < self.H - 1)
                jx = np.clip(nx.astype(int), 0, self.W - 1)
                jy = np.clip(ny.astype(int), 0, self.H - 1)
                diff = np.abs(refb[jy, jx] - cols).mean(1)
                ok = inb & (diff < thr)
                if clip is not None:
                    ok &= ~(clip[lab0] & (self.label[jy, jx] != lab0))
                if k == 0:
                    # every stroke gets at least a short body unless it would cross into a clipped region
                    if clip is None:
                        ok |= inb
                    else:
                        ok |= inb & (~clip[lab0] | (self.label[jy, jx] == lab0))
                alive &= ok
                px = np.where(alive, nx, px)
                py = np.where(alive, ny, py)
                dx = np.where(alive, vx, dx)
                dy = np.where(alive, vy, dy)
                pts.append(np.stack([px, py], 1))
                if not alive.any():
                    break
            out.append(np.stack(pts, 0))
        fwd, bwd = out
        return fwd, bwd

    # ------------------------------------------------------------------ one stroke
    def stroke(self, poly, R, col, alpha, bi, dry, hgt, bvar, bk, rag, mask=None):
        # drop repeated points (where tracing stopped)
        d = np.r_[True, np.hypot(*np.diff(poly, axis=0).T) > 1e-3]
        poly = poly[d]
        if len(poly) == 1:
            poly = np.vstack([poly, poly + np.array([[0.01, 0.0]], F32)])
        x0 = int(max(0, np.floor(poly[:, 0].min() - R - 2)))
        x1 = int(min(self.W, np.ceil(poly[:, 0].max() + R + 3)))
        y0 = int(max(0, np.floor(poly[:, 1].min() - R - 2)))
        y1 = int(min(self.H, np.ceil(poly[:, 1].max() + R + 3)))
        if x1 <= x0 or y1 <= y0:
            return
        X = np.arange(x0, x1, dtype=F32)[None, None, :] + 0.5
        Y = np.arange(y0, y1, dtype=F32)[None, :, None] + 0.5
        A = poly[:-1]
        AB = poly[1:] - poly[:-1]
        sl = np.hypot(AB[:, 0], AB[:, 1])
        L2 = np.maximum(sl * sl, 1e-6)
        ax = A[:, 0][:, None, None]
        ay = A[:, 1][:, None, None]
        bx = AB[:, 0][:, None, None]
        by = AB[:, 1][:, None, None]
        t = np.clip(((X - ax) * bx + (Y - ay) * by) / L2[:, None, None], 0, 1)
        qx = X - (ax + t * bx)
        qy = Y - (ay + t * by)
        dd = qx * qx + qy * qy
        k = np.argmin(dd, 0)[None]
        dist = np.sqrt(np.take_along_axis(dd, k, 0)[0])
        tt = np.take_along_axis(t, k, 0)[0]
        cr = np.take_along_axis(bx * (Y - ay) - by * (X - ax), k, 0)[0]
        k = k[0]
        cum = np.r_[0, np.cumsum(sl)]
        total = max(cum[-1], 1e-3)
        u = (cum[k] + tt * sl[k]) / total
        v = np.sign(cr) * dist / R
        # radius along the stroke: loaded at the start, thinning a little towards the end
        rr = 0.80 + 0.20 * np.clip(u / 0.15, 0, 1) - 0.18 * np.clip((u - 0.65) / 0.35, 0, 1)
        row = self.bank[bi]
        n = row.shape[0]
        span = np.clip(R * 1.6, 6, n - 4)
        idx = np.clip(((v * 0.5 + 0.5) * span + 2).astype(np.int32), 0, n - 1)
        B = row[idx]
        redge = rr * (1 - rag * (1 - B))
        a = np.clip((redge - np.abs(v)) * R + 0.5, 0, 1)
        if not a.any():
            return
        a = a * alpha * (1 - bk * (1 - B))
        if dry > 0:
            thr = np.clip((u - (1 - dry)) / max(dry, 1e-3), 0, 1)
            a = a * np.clip((B - thr) * 3.0 + 0.5, 0, 1)
        if mask is not None:
            a = a * mask[y0:y1, x0:x1]
        cv = self.canvas[y0:y1, x0:x1]
        tone = 1 + bvar * (B - 0.5)
        cv += a[..., None] * (col[None, None, :] * tone[..., None] - cv)
        hv = self.height[y0:y1, x0:x1]
        hv += a * (hgt * (0.55 + 0.45 * B) - hv)
        self.count += 1

    # ------------------------------------------------------------------ a layer
    def layer(self, R, spacing=0.9, thr=0.03, pdet=0.0, detail=None, first=False, blur=0.5, only=None,
              len_scale=1.0, jit_scale=1.0, clip_labels=(), mask_labels=None, avoid=None, alpha=1.0,
              height=1.0, flow_sigma=None):
        rng = self.rng
        refb = self.blurred(blur * R)
        theta = self.flow(flow_sigma if flow_sigma else max(1.2, R * 0.5))
        step = max(1.0, R * spacing)
        gy, gx = np.mgrid[0:self.H:step, 0:self.W:step]
        gx = (gx + rng.uniform(0, 1, gx.shape) * step).clip(0, self.W - 1.01).ravel().astype(F32)
        gy = (gy + rng.uniform(0, 1, gy.shape) * step).clip(0, self.H - 1.01).ravel().astype(F32)
        ix, iy = gx.astype(int), gy.astype(int)
        if first:
            keep = np.ones(len(gx), bool)
        else:
            err = np.abs(self.canvas - refb).mean(2)
            err = ndi.uniform_filter(err, max(1, int(step)))
            keep = err[iy, ix] > thr
            if detail is not None and pdet > 0:
                keep |= rng.random(len(gx)) < detail[iy, ix] * pdet
        lab = self.label[iy, ix]
        if only is not None:
            keep &= np.isin(lab, only)
        sel = np.nonzero(keep)[0]
        if len(sel) == 0:
            return 0
        gx, gy, ix, iy, lab = gx[sel], gy[sel], ix[sel], iy[sel], lab[sel]
        nl = int(self.label.max()) + 1
        st = self.styles
        jit = np.array([st[i]['jit'] for i in range(nl)], F32)[lab] * jit_scale * (1 - 0.75 * self.calm[iy, ix])
        lmin = np.array([st[i]['len'][0] for i in range(nl)], F32)[lab]
        lmax = np.array([st[i]['len'][1] for i in range(nl)], F32)[lab]
        stop = np.array([st[i]['stop'] for i in range(nl)], F32)[lab]
        base = refb[iy, ix]
        cols = base * (1 + rng.normal(0, 1, len(sel)).astype(F32)[:, None] * jit[:, None]) + \
            rng.normal(0, 1, (len(sel), 3)).astype(F32) * (jit * 0.35)[:, None] * base.mean(1, keepdims=True)
        cols = np.clip(cols, 0, 1).astype(F32)
        maxlen = R * rng.uniform(lmin, lmax) * len_scale
        clip = np.zeros(nl, bool)
        for c in clip_labels:
            clip[c] = True
        # trace in groups of similar length so the vectorised march stays short
        polys = [None] * len(sel)
        order = np.argsort(maxlen)
        for chunk in np.array_split(order, max(1, len(order) // 4000)):
            if len(chunk) == 0:
                continue
            ml = float(maxlen[chunk].max())
            f, b = self.trace(gx[chunk], gy[chunk], theta, refb, base[chunk], R, ml,
                              thr=stop[chunk], clip=clip if len(clip_labels) else None)
            # cut each to its own length
            step_len = max(0.8, R * 0.55)
            for j, i in enumerate(chunk):
                m = max(1, int(maxlen[i] / 2 / step_len))
                fj = f[:m + 1, j]
                bj = b[:m + 1, j]
                polys[i] = np.vstack([bj[::-1], fj[1:]])
        perm = rng.permutation(len(sel))
        for i in perm:
            l_ = lab[i]
            s = st[l_]
            mask = None
            if mask_labels is not None and l_ in mask_labels:
                mask = self.masks.get(mask_labels[l_])
            elif avoid is not None:
                mask = self.masks.get(avoid)
            self.stroke(polys[i], R * rng.uniform(0.85, 1.1), cols[i], alpha * s['alpha'],
                        int(rng.integers(len(self.bank))), s['dry'] * rng.uniform(0.5, 1.2),
                        height * rng.uniform(0.7, 1.0), s['bvar'] * (1 - 0.6 * self.calm[iy[i], ix[i]]),
                        s['bk'] * (0.5 if R < 3 else 1.0), 0.06 if R < 3 else s['rag'], mask=mask)
        return len(sel)

    # ------------------------------------------------------------------ touches and finish
    def dab(self, x, y, ang, ln, wd, col, alpha, dry=0.1):
        c, s = np.cos(ang), np.sin(ang)
        h = max(ln / 2, 0.01)
        poly = np.array([[x - c * h, y - s * h], [x + c * h, y + s * h]], F32)
        self.stroke(poly, max(wd / 2, 0.5), np.asarray(col, F32), alpha, int(self.rng.integers(len(self.bank))),
                    dry, 0.9, 0.06, 0.15, 0.05)

    def finish(self, relief=0.05, weave=0.020, grain=0.016, seed=7):
        rng = np.random.default_rng(seed)
        out = self.canvas.copy()
        h = ndi.gaussian_filter(self.height, 0.8)
        gx = ndi.sobel(h, axis=1) / 8
        gy = ndi.sobel(h, axis=0) / 8
        shade = np.clip(-(gx * -0.6 + gy * -0.8) * 4.0, -1, 1) * (1 - 0.6 * self.calm)
        out *= (1 + relief * shade)[..., None]
        yy, xx = np.mgrid[0:self.H, 0:self.W].astype(F32)
        tw = ndi.gaussian_filter(rng.standard_normal((self.H, self.W)).astype(F32), (0.6, 7))
        th = ndi.gaussian_filter(rng.standard_normal((self.H, self.W)).astype(F32), (7, 0.6))
        wv = np.sin(xx * (2 * np.pi / 3.4) + tw * 2.2) * np.sin(yy * (2 * np.pi / 3.4) + th * 2.2)
        tooth = ndi.gaussian_filter(rng.standard_normal((self.H, self.W)).astype(F32), 0.9)
        tooth /= tooth.std() + 1e-6
        thin = np.clip(1.0 - self.height, 0.3, 1.0)
        tex = (weave * wv + grain * tooth) * (0.5 + 0.5 * thin) * (1 - 0.4 * self.calm)
        out *= (1 + tex)[..., None]
        # the canvas's tooth in the darks too: a fine additive grain of about 1.6/255, a little soft so the encoder
        # keeps it; it breaks the stepped bands a dark gradient would otherwise show
        g = ndi.gaussian_filter(rng.standard_normal((self.H, self.W)).astype(F32), 0.7)
        g /= g.std() + 1e-6
        dark = np.clip(1.0 - (out @ np.array([0.299, 0.587, 0.114], F32)) / 0.35, 0, 1)
        out += (g * dark * 1.6 / 255.0)[..., None]
        return np.clip(out, 0, 1)
