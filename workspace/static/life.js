// /static/'s drawing and life (README.md): a canvas draws the painting, then, clear over the <img>, adds what lives.

const ART = '/static/art/';
const STORE = 'static-life';
const GROUND = '#12112a';
const CHALK = [207, 200, 232]; // at 55%
const FPS = 30;
const SQUASH = 0.55; // reflections
const { min, max, floor, ceil, round, sin, cos, hypot, abs, exp, sqrt, PI, imul } = Math;
const or = (v, d) => (v === undefined || v === null ? d : v);

export const TIMING = Object.freeze({ sketch: [0.2, 2.4], step: 2, stage: 2.35, stages: 5, settle: 0.3 });
export const stageWindow = k => { const s = TIMING.sketch[1] + k * TIMING.step; return [s, s + TIMING.stage]; };
export const OPENING = stageWindow(TIMING.stages - 1)[1];

// mulberry32: a function giving [0, 1)
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = imul(s ^ (s >>> 15), s | 1);
    t ^= t + imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const hash = text => { let h = 2166136261; for (const c of String(text)) h = imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const range = (r, span, fallback = [1, 2]) => { const [a, b] = Array.isArray(span) ? span : fallback; return a + (b - a) * r(); };
const clamp = (v, a = 0, b = 1) => max(a, min(b, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// static.css's cover, anchored bottom right: s window px per picture px; ox, oy its top left
export function cover(bw, bh, pw, ph) { const s = max(bw / pw, bh / ph); return { s, ox: bw - pw * s, oy: bh - ph * s }; }
export const toWindow = (m, x, y) => [m.ox + x * m.s, m.oy + y * m.s];
export const toPicture = (m, x, y) => [(x - m.ox) / m.s, (y - m.oy) / m.s];

// each stage's sweep [dx, dy], stroke angle, scatter (or a scene's "sweeps")
export const SWEEPS = Object.freeze([[1, 0.35, 0.12, 0.18], [1, 0.12, 0.04, 0.2], [1, 0.05, 0, 0.22], [0.3, -1, 1.45, 0.25], [1, 0, 0.6, 0.9]]);
// a light's share laid in with what surrounds it
export const UNDER = 0.45;
const tent = (v, k) => max(0, 1 - abs(clamp(v, 40, 200) - 40 * (k + 1)) / 40);

// each stage's share of each pixel of the stage map (adding up to 1), and about `target` stroke points in it
export function stageAreas(values, w, h, target = 600, sweeps = SWEEPS) {
  const n = w * h, near = new Float32Array(n), d = new Float32Array(n);
  for (let i = 0; i < n; i++) { const l = values[i] > 160; near[i] = l ? -1 : values[i]; d[i] = l ? 1e9 : 0; }
  // around each light: the nearest value of 160 or less (two passes)
  for (const s of [1, -1]) for (let c = 0; c < n; c++) {
    const i = s > 0 ? c : n - 1 - c, x = i % w;
    for (const j of [x !== (s > 0 ? 0 : w - 1) ? i - s : -1, i - s * w]) if (j >= 0 && j < n && d[j] + 1 < d[i]) { d[i] = d[j] + 1; near[i] = near[j]; }
  }
  const alpha = [0, 1, 2, 3, 4].map(k => Float32Array.from(values, v => tent(v, k)));
  for (let i = 0; i < n; i++) {
    const m = UNDER * alpha[4][i];
    if (m > 0 && near[i] >= 0) { alpha[4][i] -= m; for (let k = 0; k < 4; k++) alpha[k][i] += m * tent(near[i], k); }
  }
  const strokes = alpha.map((a, k) => { let c = 0; for (let i = 0; i < n; i++) if (a[i] > 0.35) c++; return c ? strokeOrder(a, w, h, c, k, target, sweeps[k] || SWEEPS[k]) : []; });
  return { alpha, strokes };
}
function strokeOrder(a, w, h, n, k, target, [dx, dy, ang, scatter]) {
  const g = max(2, sqrt(n / target)), r = rng(1000 + k), dense = n > target * 4, d = dense ? g : 1;
  const span = abs(dx) * w + abs(dy) * h, out = [];
  for (let y = d / 2; y < h; y += d) for (let x = d / 2; x < w; x += d) {
    const px = dense ? clamp(x + (r() - 0.5) * g, 0, w - 1) : x, py = dense ? clamp(y + (r() - 0.5) * g, 0, h - 1) : y;
    if (a[(py | 0) * w + (px | 0)] <= 0.35 || (!dense && r() * n > target)) continue;
    out.push({ x: px, y: py, key: (px * dx + py * dy) / span + (r() - 0.5) * scatter, ang: ang + (r() - 0.5) * 0.8, len: g * (2.6 + r() * 1.4), wid: g * (1 + r() * 0.6), a: 0.55 + r() * 0.4, s: (r() * 4) | 0 });
  }
  return out.sort((p, q) => p.key - q.key);
}

// the sketch's reveal: dabs in four passes, top to bottom, each left to right
export function sketchDabs(w, h, passes = 4) {
  const r = rng(7), out = [], band = h / passes, rad = band * 0.62, [t0, t1] = TIMING.sketch;
  for (let p = 0; p < passes; p++) for (let x = -rad / 2; x < w + rad / 2; x += rad / 3) for (let k = 0; k < 2; k++) {
    out.push({ x: x + (r() - 0.5) * rad * 0.4, y: band * (p + r()), r: rad * (0.6 + r() * 0.5), t: t0 + (t1 - t0 - 0.3) * ((p + clamp(x / w)) / passes) + r() * 0.12 });
  }
  return out.sort((p, q) => p.t - q.t);
}

// an actor starts where its loop ends, at the last scale set
export function makeActor(def, cycles, seed = hash(def.id)) {
  const steps = def.script || [], back = [...steps].reverse();
  const at = back.find(s => s.to), sc = back.find(s => s.scale), first = steps.find(s => cycles[s.cycle]);
  return {
    def, cycles, rand: rng(seed), i: -1, t: 0, dur: 0, st: null, time: 0, ph: 0, hidden: false, dir: 1,
    x: at ? at.to[0] : 0, y: at ? at.to[1] : 0, sc: sc ? sc.scale : def.scale || 1,
    cyc: first ? first.cycle : null, frame: first ? cycles[first.cycle].frames[0] : null,
  };
}
function enter(a) {
  const steps = a.def.script, st = steps[(a.i = (a.i + 1) % steps.length)], c = a.cycles[st.cycle];
  const same = c && st.cycle === a.cyc && st.do === 'walk' && a.st && a.st.do === 'walk';
  a.st = st; a.t = 0; a.dur = 0; a.hidden = st.do === 'hide';
  if (c) { a.cyc = st.cycle; if (!same) a.ph = 0; }
  if (st.frame) a.frame = st.frame;
  if (st.do === 'walk') {
    a.fx = a.x; a.fy = a.y; a.s0 = a.sc;
    a.dur = hypot(st.to[0] - a.x, st.to[1] - a.y) / max(st.speed || 0, 1e-3);
    if (abs(st.to[0] - a.x) > 0.5) a.dir = st.to[0] > a.x ? 1 : -1;
  } else if (st.do === 'play') a.dur = c ? (c.frames.length / c.fps) * (st.times || 1) : 0;
  else if (st.do === 'wait' || st.do === 'hide') a.dur = max(0, range(a.rand, st.seconds));
  else if (st.do === 'face') a.dir = st.dir === 'left' ? -1 : 1;
  else if (st.do === 'teleport') { a.x = st.to[0]; a.y = st.to[1]; if (st.scale) a.sc = st.scale; }
}
function advance(a, u) {
  const st = a.st, c = st.cycle && a.cycles[st.cycle];
  a.t += u; a.time += u;
  if (st.do === 'walk') {
    const k = a.dur ? clamp(a.t / a.dur) : 1;
    a.x = a.fx + (st.to[0] - a.fx) * k;
    a.y = a.fy + (st.to[1] - a.fy) * k;
    if (st.scale) a.sc = a.s0 + (st.scale - a.s0) * k;
    // a frame per `stride` sheet px walked: feet do not slide
    if (c) a.ph += (u * st.speed) / (c.stride ? c.stride * a.sc : ((st.speed / c.fps) * a.sc) / (a.s0 || 1));
  } else if (c && (st.do === 'play' || st.do === 'wait')) a.ph += u * c.fps;
  if (c) {
    const n = c.frames.length, i = floor(a.ph);
    a.frame = c.frames[st.do === 'play' ? min(i, n * (st.times || 1) - 1) % n : i % n];
  }
}
export function stepActor(a, dt) {
  if (a.i < 0) enter(a);
  for (let guard = 0; ;) {
    const left = a.dur - a.t;
    if (left > 1e-6) {
      const u = min(dt, left);
      advance(a, u);
      dt -= u;
      if (a.dur - a.t > 1e-6) return a;
    }
    if (dt <= 1e-9 || ++guard > 2 * a.def.script.length + 2) return a;
    enter(a);
  }
}
export function poseOf(a, frames) {
  const f = !a.hidden && frames[a.frame];
  return f ? { f, x: a.x, y: a.y, sc: a.sc, flip: a.dir < 0 } : null;
}
export function stillPoses(form, frames) {
  return (form.stillActors || []).filter(s => frames[s.sprite]).map(s => ({ f: frames[s.sprite], x: s.x, y: s.y, sc: s.scale || 1, flip: !!s.flip, shadow: !!s.shadow, reflect: !!s.reflect, sw: frames[s.sprite][2] }));
}

export function makeLight(def, seed) {
  const r = rng(seed);
  return { def, r, P: range(r, def.period, [3, 7]), ph: 6.283 * or(def.phase, r()), ph2: r() * 6.283, on: r() < 0.6, at: -9, next: r() * range(r, def.period, [20, 60]), colors: [].concat(def.color || '#ffffff') };
}
// a light's level and colour index at t; at rest, a window as the life starts it, any other half way
export function lightLevel(l, t) {
  const d = l.def, lo = or(d.min, 0.2), hi = or(d.max, 1);
  let v, ci = 0;
  if (d.kind === 'window') {
    if (t >= l.next) { l.on = !l.on; l.at = t; l.next = t + range(l.r, d.period, [20, 60]); }
    const s = smooth(0, 0.9, t - l.at);
    v = l.on ? s : 1 - s;
  } else if (d.kind === 'pulse') {
    const u = t / l.P + l.ph / 6.283, k = floor(u);
    v = 0.5 - 0.5 * cos(6.283 * (u - k));
    ci = ((k % l.colors.length) + l.colors.length) % l.colors.length;
  } else if (d.kind === 'blink') {
    const u = (t / l.P + l.ph / 6.283) % 1;
    v = exp(-((((u - 0.5) * l.P) / 0.3) ** 2));
  } else v = clamp(0.5 + 0.32 * sin((6.283 * t) / l.P + l.ph) + 0.18 * sin((6.283 * t) / (l.P * 0.37) + l.ph2));
  return [lo + (hi - lo) * v, ci];
}
export const restLevel = l => { const d = l.def, lo = or(d.min, 0.2), hi = or(d.max, 1); return d.kind === 'window' ? (l.on ? hi : lo) : (lo + hi) / 2; };

export function boot(win) {
  const doc = win.document, html = doc.documentElement, mode = html.getAttribute('data-life');
  if (!/^(opening|live|still)$/.test(mode || '')) return;
  let started = false;
  const go = () => {
    const fig = !started && doc.querySelector('.scene--' + html.getAttribute('data-scene')), canvas = fig && fig.querySelector('canvas');
    if (canvas) { started = true; start(win, { html, fig, canvas, mode }); }
  };
  doc.addEventListener('DOMContentLoaded', go);
  if (doc.readyState !== 'loading') win.setTimeout(go, 0);
}

function start(win, { html, fig, canvas, mode }) {
  const doc = win.document, key = html.getAttribute('data-scene'), ctx = canvas.getContext('2d'), source = fig.querySelector('source');
  const late = () => { if (html.getAttribute('data-life') === 'opening') html.setAttribute('data-life', 'late'); };
  if (!ctx) return late();
  const make = (w, h) => { const c = doc.createElement('canvas'); c.width = max(1, ceil(w)); c.height = max(1, ceil(h)); return c; };
  const g = c => c.getContext('2d');
  const formNow = () => (source && win.matchMedia && win.matchMedia(source.media).matches ? 'phone' : 'desktop');
  // resolved once decoded, else once loaded
  const image = src => new Promise((ok, no) => {
    const im = new win.Image(), done = () => ok(im);
    im.onerror = no; im.src = ART + src;
    if (im.decode) im.decode().then(done, () => (im.complete && im.naturalWidth ? done() : (im.onload = done))); else im.onload = done;
  });
  // the plate only for the drawing or a shimmer; the sheet alongside the drawing
  const load = async (form, opening, json) => {
    json = json || (await win.fetch(ART + key + '.json').then(r => (r.ok ? r.json() : Promise.reject(new Error(r.status)))));
    const f = json.forms[form], plate = opening || (f.shimmer || []).length > 0;
    const sheet = image(json.sprites.src), names = [plate && f.plate].concat(opening ? [f.sketch, f.stages] : []);
    const [pl, sketch, stages] = await Promise.all(names.map(n => n && image(n)));
    const s = { json, form, f, plate: pl, sketch, stages, sheet: null, frames: json.sprites.frames || {}, cycles: json.cycles || {} };
    s.sheetP = sheet.then(im => (s.sheet = im), () => (s.sheet = false));
    if (!opening && !(await s.sheetP)) throw new Error('sheet');
    return s;
  };
  const read = (im, w, h, r = [0, 0, im.width, im.height]) => { const c = make(w, h), x = g(c); x.drawImage(im, ...r, 0, 0, w, h); const d = x.getImageData(0, 0, w, h).data; c.width = 0; return d; };

  const pix = (w, h, at, rgb = [255, 255, 255]) => {
    const c = make(w, h), x = g(c), id = x.createImageData(c.width, c.height), o = id.data;
    for (let j = 0, q = 0; j < h; j++) for (let i = 0; i < w; i++, q += 4) { o[q] = rgb[0]; o[q + 1] = rgb[1]; o[q + 2] = rgb[2]; o[q + 3] = 255 * clamp(at(i, j)); }
    x.putImageData(id, 0, 0);
    return c;
  };
  const stamp = (n, fn, rgb) => pix(n, n, (i, j) => { const d = hypot(((i + 0.5) / n) * 2 - 1, ((j + 0.5) / n) * 2 - 1); return d < 1 ? fn(d) : 0; }, rgb);
  const glows = new Map();
  const glow = c => glows.get(c) || glows.set(c, stamp(32, d => 0.85 * exp(-d * d * 14) + 0.3 * (1 - d) * exp(-d * d * 3), [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) || 0))).get(c);
  const SHADOW = stamp(32, d => 0.9 * (1 - d * d) ** 1.5, [6, 5, 16]);
  const FLAKE = stamp(16, d => (1 - d) ** 1.4, [236, 234, 246]);
  const DOT = stamp(32, d => (1 - d * d) ** 2);

  let S = null, O = null, L = null, V = null, state = 'wait', want = mode === 'still' ? 'still' : 'live', raf = 0, last = 0, resized = false, scrolled = false, busy = false;

  // the pixel ratio at most 1.5, never finer than the picture
  function view() {
    const r = canvas.getBoundingClientRect(), bw = r.width || win.innerWidth, bh = r.height || win.innerHeight;
    const [pw, ph] = S.f.size, m = cover(bw, bh, pw, ph);
    const ratio = min(win.devicePixelRatio || 1, 1.5, max(1, 1 / m.s));
    const W = max(1, round(bw * ratio)), H = max(1, round(bh * ratio)), kx = W / bw, ky = H / bh;
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    V = { m, bw, bh, W, H, pw, ph, T: [m.s * kx, 0, 0, m.s * ky, m.ox * kx, m.oy * ky] };
    V.col = column();
  }
  const pic = () => ctx.setTransform(V.T[0], 0, 0, V.T[3], V.T[4], V.T[5]);
  const via = (c, op, ...a) => { c.globalCompositeOperation = op; c.drawImage(...a); c.globalCompositeOperation = 'source-over'; };
  const dev = () => ctx.setTransform(1, 0, 0, 1, 0, 0);
  // the words and the corner (picture px): nothing moves there
  function column() {
    const box = (l, t, r, b) => [...toPicture(V.m, l - 24, t - 24), ...toPicture(V.m, r + 24, b + 24)], out = [];
    const a = doc.querySelector('main h1'), b = doc.querySelector('main .switch'), c = doc.querySelector('.corner');
    if (a && b) { const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect(); out.push(box(min(ra.left, rb.left), ra.top, max(ra.right, rb.right), rb.bottom)); }
    if (c) { const r = c.getBoundingClientRect(); if (r.width) out.push(box(r.left, r.top, r.right, r.bottom)); }
    return out;
  }
  const hit = (a, b) => !!(a && b) && a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  const blocked = b => V.col.some(c => hit(b, c));
  const join = (a, b) => [min(a[0], b[0]), min(a[1], b[1]), max(a[2], b[2]), max(a[3], b[3])];

  function drawPose(p, vis, ro) {
    const [sx, sy, sw, sh, ax, ay] = p.f, sc = p.sc, fx = p.flip ? -sc : sc;
    if (p.shadow) { const rx = p.sw * sc * 0.42, ry = rx * 0.22; ctx.globalAlpha = 0.45 * vis; ctx.drawImage(SHADOW, p.x - rx, p.y - ry * 0.7, rx * 2, ry * 2); }
    if (p.reflect) {
      ctx.globalAlpha = 0.35 * vis;
      for (let i = 0, hs = ay / 4; i < 4; i++) {
        const top = max(0, ay - (i + 1) * hs), hh = ay - i * hs - top;
        if (hh <= 0) continue;
        ctx.save(); ctx.translate(p.x + (ro ? ro[i] : 0), p.y); ctx.scale(fx, -sc * SQUASH);
        ctx.drawImage(S.sheet, sx, sy + top, sw, hh, -ax, top - ay, sw, hh);
        ctx.restore();
      }
    }
    ctx.globalAlpha = vis;
    ctx.save(); ctx.translate(p.x, p.y); ctx.scale(fx, sc);
    ctx.drawImage(S.sheet, sx, sy, sw, sh, -ax, -ay, sw, sh);
    ctx.restore();
    ctx.globalAlpha = 1;
  }
  function poseBox(p) {
    const [, , sw, sh, ax, ay] = p.f, sc = p.sc, l = p.x - (p.flip ? sw - ax : ax) * sc;
    let b = [l, p.y - ay * sc, l + sw * sc, p.y + (sh - ay) * sc];
    if (p.shadow) { const rx = p.sw * sc * 0.42, ry = rx * 0.22; b = join(b, [p.x - rx, p.y - ry * 0.7, p.x + rx, p.y + ry * 1.3]); }
    if (p.reflect) b = join(b, [b[0] - 3, p.y, b[2] + 3, p.y + ay * sc * SQUASH + 1]);
    return [b[0] - 2, b[1] - 2, b[2] + 2, b[3] + 2];
  }

  // the drawing: each stage's strokes stamped into a paint mask at half size
  function opening() {
    const [pw, ph] = S.f.size, sk = S.sketch, sg = S.stages, sw = sk.width, sh = sk.height, qw = sg.width, qh = sg.height, k2 = sw / qw;
    const src = read(sk, sw, sh), tinted = pix(sw, sh, (i, j) => src[(j * sw + i) * 4] / 255, CHALK);
    const raw = read(sg, qw, qh), vals = new Uint8Array(qw * qh);
    for (let i = 0; i < vals.length; i++) vals[i] = raw[i * 4];
    const { alpha, strokes: plan } = stageAreas(vals, qw, qh, 600, S.json.sweeps || SWEEPS);
    const area = alpha.map(a => pix(qw, qh, (i, j) => a[j * qw + i])), strokes = [];
    const [done, mask, tmp, under, tmpS] = [0, 0, 0, 0, 0].map(() => make(sw, sh)), smask = make(qw, qh);
    const brushes = [0, 1, 2, 3].map(k => {
      const r = rng(91 + k), rows = Array.from({ length: 20 }, () => [0.5 + 0.5 * r(), 0.03 + r() * 0.14, 0.8 + r() * 0.18]);
      return pix(64, 20, (i, j) => { const [b, a0, a1] = rows[j], u = (i + 0.5) / 64; return smooth(a0, a0 + 0.05, u) * (1 - smooth(a1 - 0.06, a1, u)) * (1 - abs(((j + 0.5) / 20) * 2 - 1) ** 6) * b; });
    });
    const dabs = sketchDabs(qw, qh), cursor = plan.map(() => 0), fin = plan.map(() => false);
    let t = 0, di = 0, sketched = false;
    return {
      step(dt) {
        t += dt;
        const sm = g(smask);
        for (; di < dabs.length && dabs[di].t <= t; di++) { const d = dabs[di]; sm.drawImage(DOT, d.x - d.r, d.y - d.r, 2 * d.r, 2 * d.r); }
        if (!sketched && t >= TIMING.sketch[1]) { sm.fillStyle = '#fff'; sm.fillRect(0, 0, qw, qh); sketched = true; }
        const mk = g(mask);
        mk.clearRect(0, 0, sw, sh); mk.drawImage(done, 0, 0);
        for (let k = 0; k < plan.length; k++) {
          const [a, b] = stageWindow(k), p = (t - a) / (b - a);
          if (p <= 0 || fin[k]) continue;
          const sx = g((strokes[k] = strokes[k] || make(sw, sh))), pts = plan[k], want = floor(pts.length * smooth(0, 0.85, p));
          for (; cursor[k] < want; cursor[k]++) {
            const s = pts[cursor[k]], c = cos(s.ang) * k2, n = sin(s.ang) * k2;
            sx.globalAlpha = s.a; sx.setTransform(c, n, -n, c, s.x * k2, s.y * k2);
            sx.drawImage(brushes[s.s], -s.len / 2, -s.wid / 2, s.len, s.wid);
          }
          sx.setTransform(1, 0, 0, 1, 0, 0);
          // near its end a stage closes its holes (by time: alike at any frame rate)
          if (p > 0.72) { sx.globalAlpha = 1 - exp(-dt * 12 * ((p - 0.72) / 0.28) ** 2); sx.fillStyle = '#fff'; sx.fillRect(0, 0, sw, sh); }
          sx.globalAlpha = 1;
          if (p >= 1) {
            via(g(done), 'lighter', area[k], 0, 0, sw, sh); via(mk, 'lighter', area[k], 0, 0, sw, sh);
            fin[k] = true; strokes[k].width = area[k].width = 0;
            continue;
          }
          const tx = g(tmp);
          tx.clearRect(0, 0, sw, sh); tx.drawImage(strokes[k], 0, 0);
          via(tx, 'destination-in', area[k], 0, 0, sw, sh); via(mk, 'lighter', tmp, 0, 0);
        }
        const u = g(under), s0 = stageWindow(0)[0], fade = 1 - 0.65 * clamp((t - s0) / (OPENING - s0));
        u.globalAlpha = 1; u.fillStyle = GROUND; u.fillRect(0, 0, sw, sh);
        u.globalAlpha = 0.55 * fade;
        if (sketched) u.drawImage(tinted, 0, 0);
        else {
          const ts = g(tmpS);
          ts.clearRect(0, 0, sw, sh); ts.drawImage(tinted, 0, 0);
          via(ts, 'destination-in', smask, 0, 0, sw, sh);
          u.drawImage(tmpS, 0, 0);
        }
        u.globalAlpha = 1;
        return t >= OPENING + TIMING.settle && fin.every(Boolean);
      },
      draw() {
        dev(); ctx.clearRect(0, 0, V.W, V.H); pic();
        ctx.drawImage(S.plate, 0, 0, pw, ph);
        via(ctx, 'destination-in', mask, 0, 0, pw, ph); via(ctx, 'destination-over', under, 0, 0, pw, ph);
      },
      release() { for (const c of [tinted, done, mask, tmp, smask, under, tmpS, ...area, ...strokes, ...brushes]) if (c) c.width = c.height = 0; },
    };
  }

  function life(fromStill) {
    const f = S.f, seed = hash(key + S.form), offs = {};
    const shim = (f.shimmer || []).map(shimmerItem);
    const actors = (f.actors || []).filter(d => d.script && d.script.length).map((d, i) => actorItem(d, seed + i, offs));
    const items = [...shim, ...actors.filter(a => a.layer === 1), ...(f.lights || []).map((d, i) => lightItem(d, seed * 31 + i, i, fromStill)), ...actors.filter(a => a.layer === 3)];
    const r = rng(seed + 7);
    return { items, shim, flakes: [], t: 0, n: 0, ramp: 0, act: 0, snow: or(f.snow, S.json.snow) ? { r, next: 20 + 25 * r(), from: 0, until: 0 } : null };
  }
  function actorItem(d, seed, offs) {
    const a = makeActor(d, S.cycles, seed), sw = (S.frames[a.frame] || [0, 0, 24])[2];
    // somewhere in its loop, anew each visit (a family together)
    if (d.loop > 0) { const gr = d.sync || d.id, o = (offs[gr] = or(offs[gr], Math.random() * d.loop)); for (let t = 0; t < o; t += 0.5) stepActor(a, min(0.5, o - t)); }
    let k0 = '';
    const it = { layer: d.layer === 'back' ? 1 : 3, box: null, vis: 0, p: null, ro: null, a };
    it.update = (dt, t) => {
      stepActor(a, dt);
      const p = poseOf(a, S.frames);
      if (p) { p.shadow = !!d.shadow; p.reflect = !!d.reflect; p.sw = sw; }
      const box = p && poseBox(p);
      it.vis = clamp(it.vis + clamp((box && !blocked(box) ? 1 : 0) - it.vis, -dt * 1.6, dt * 1.6));
      it.ro = p && p.reflect ? [0, 1, 2, 3].map(i => round(sin(t * 1.3 + i * 2.1 + seed) * 1.5)) : null;
      const k = p ? `${p.x.toFixed(1)} ${p.y.toFixed(1)} ${a.frame} ${p.flip} ${p.sc.toFixed(3)} ${it.ro} ${(it.vis * 40) | 0}` : '-';
      if (k === k0) return undefined;
      k0 = k; it.p = p;
      return it.vis > 0 ? box : null;
    };
    it.draw = () => it.p && drawPose(it.p, it.vis, it.ro);
    return it;
  }
  // lights: looked at 6 times a second; up over a second, from nothing or from rest
  function lightItem(d, seed, i, fromStill) {
    const l = makeLight(d, seed), win = d.kind === 'window', every = d.kind === 'blink' ? 1 : 5, r0 = fromStill ? restLevel(l) : 0;
    const R = win ? max(d.w || 2, d.h || 2) * 1.6 : (d.r || 2) * 3, cx = win ? d.x + (d.w || 2) / 2 : d.x, cy = win ? d.y + (d.h || 2) / 2 : d.y;
    const box = [cx - R, cy - R, cx + R, cy + R], it = { layer: 2, box: null, q: -1, v: 0, ci: 0, l };
    it.update = (dt, t) => {
      if (it.box && ((L.n + i) % every || blocked(box))) return undefined; // under the words it rests
      const [lv, ci] = lightLevel(l, t), v = r0 + (lv - r0) * L.ramp, q = round(v * 16) + ci * 100;
      if (q === it.q) return undefined;
      it.q = q; it.v = v; it.ci = ci;
      return v > 0.004 ? box : null;
    };
    it.draw = () => {
      const c = l.colors[it.ci];
      ctx.globalAlpha = it.v;
      if (win) { ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = c; ctx.fillRect(d.x, d.y, d.w || 2, d.h || 2); ctx.globalAlpha = it.v * 0.35; }
      via(ctx, 'lighter', glow(c), cx - R, cy - R, 2 * R, 2 * R);
      ctx.globalAlpha = 1;
    };
    return it;
  }
  // shimmer: the plate swayed and brightened in bands (mask "green": where the aurora lights it); calm under the words
  function shimmerItem(d) {
    const [x, y, w, h] = d.rect.map(round), n = max(1, d.bands || 3), box = [x, y, x + w, y + h], it = { layer: 0, box: null, rect: box };
    let k = 0, ow, oh, per, off, gl, mask, band;
    it.free = () => { for (const c of [off, gl, mask, band]) if (c) c.width = c.height = 0; k = 0; };
    it.update = (dt, t) => {
      const A = L.act;
      if (!A) return it.box ? null : undefined;
      if (L.n % 5 && it.box) return undefined;
      if (k !== min(1, V.T[0])) {
        it.free();
        k = min(1, V.T[0]); ow = ceil(w * k); oh = ceil(h * k); per = ow / n; off = make(ow, oh); gl = make(ow, oh);
        const q = 8, mw = ceil(w / q), mh = ceil(h / q), F = or(d.feather, max(4, min(w, h) * 0.15));
        const px = d.mask === 'green' ? read(S.plate, mw, mh, [x, y, w, h]) : null;
        mask = pix(mw, mh, (i, j) => {
          const u = (i + 0.5) * q, v = (j + 0.5) * q, o = (j * mw + i) * 4;
          return smooth(0, F, min(u, w - u, v, h - v)) * (px ? smooth(-12, 6, px[o + 1] - max(px[o], px[o + 2])) : 1);
        });
        band = pix(ceil(ow + per), 1, i => (0.5 - 0.5 * cos((6.283 * i) / per)) ** 1.6);
      }
      const o = g(off), gx = g(gl);
      o.clearRect(0, 0, ow, oh);
      for (let j = 0; j < oh; j += 12) {
        const s = min(12, oh - j), sx = x - (d.sway || 0) * A * sin(t * 0.4 + (y + j / k) * 0.011), a = max(0, -sx), b = min(w, V.pw - sx);
        if (b > a) o.drawImage(S.plate, sx + a, y + j / k, b - a, s / k, a * k, j, (b - a) * k, s);
      }
      gx.clearRect(0, 0, ow, oh); gx.drawImage(off, 0, 0);
      via(gx, 'destination-in', band, -(((x + t * (d.speed || 20)) * k) % per), 0, band.width, oh);
      o.globalAlpha = clamp(or(d.strength, 0.12), 0, 0.25) * A; via(o, 'lighter', gl, 0, 0); o.globalAlpha = 1; via(o, 'destination-in', mask, 0, 0, ow, oh);
      return box;
    };
    it.draw = () => ctx.drawImage(off, x, y, w, h);
    return it;
  }
  function snowStep(dt, dirty) {
    const s = L.snow, t = L.t;
    if (!s) return;
    if (t > s.next) { s.from = t; s.until = t + range(s.r, [6, 10]); s.next = s.until + range(s.r, [45, 110]); }
    const k = V.m.s, [vx0, vy0] = toPicture(V.m, 0, 0), [vx1, vy1] = toPicture(V.m, V.bw, V.bh);
    if (t < s.until && s.r() < 9 * sin((PI * (t - s.from)) / (s.until - s.from)) * dt && L.flakes.length < 70) {
      L.flakes.push({ x: vx0 + s.r() * (vx1 - vx0) - 40 / k, y: vy0 - 4 / k, vx: (14 + 16 * s.r()) / k, vy: (20 + 14 * s.r()) / k, z: (0.8 + 0.9 * s.r()) / k, land: vy0 + (0.5 + 0.5 * s.r()) * (vy1 - vy0), ph: 6.283 * s.r(), box: null, a: 0 });
    }
    L.flakes = L.flakes.filter(fl => {
      fl.x += (fl.vx + sin(t * 1.7 + fl.ph) * (5 / k)) * dt; fl.y += fl.vy * dt;
      const nb = [fl.x - fl.z - 1, fl.y - fl.z - 1, fl.x + fl.z + 1, fl.y + fl.z + 1];
      fl.a = blocked(nb) ? 0 : 0.8 * smooth(vy0 - 4 / k, vy0 + 30 / k, fl.y) * (1 - smooth(fl.land - 40 / k, fl.land, fl.y));
      if (fl.box) dirty.push(fl.box);
      const alive = fl.y < fl.land && fl.x < vx1 + 10;
      fl.box = alive && fl.a > 0 ? nb : null;
      if (fl.box) dirty.push(fl.box);
      return alive;
    });
  }
  const drawFlake = fl => { ctx.globalAlpha = fl.a; ctx.drawImage(FLAKE, fl.x - fl.z, fl.y - fl.z, 2 * fl.z, 2 * fl.z); ctx.globalAlpha = 1; };

  function full() {
    dev(); ctx.clearRect(0, 0, V.W, V.H); pic();
    if (L) { for (const it of L.items) if (it.box) it.draw(); for (const fl of L.flakes) if (fl.box) drawFlake(fl); }
    else if (state === 'still') {
      (S.f.lights || []).forEach((d, i) => { const it = lightItem(d, hash(key + S.form) * 31 + i, i); it.v = restLevel(it.l); it.draw(); });
      for (const p of stillPoses(S.f, S.frames)) drawPose(p, 1, null);
    }
  }
  // dirty rectangles, joined only if that paints no more
  const area = r => (r[2] - r[0]) * (r[3] - r[1]);
  function repaint(boxes) {
    const [a, , , d, e, f] = V.T, rects = [];
    const add = r => {
      for (let i = 0; i < rects.length; i++) {
        const q = rects[i], u = join(q, r);
        if (area(u) <= area(q) + area(r) + 64) { rects.splice(i, 1); return add(u); }
      }
      rects.push(r);
    };
    for (const b of boxes) {
      const r = [max(0, floor(b[0] * a + e) - 1), max(0, floor(b[1] * d + f) - 1), min(V.W, ceil(b[2] * a + e) + 1), min(V.H, ceil(b[3] * d + f) + 1)];
      if (r[2] > r[0] && r[3] > r[1]) add(r);
    }
    if (rects.reduce((s, r) => s + area(r), 0) > 0.45 * V.W * V.H) return full();
    for (const r of rects) {
      const q = [r[0], r[1], r[2] - r[0], r[3] - r[1]];
      dev(); ctx.save(); ctx.beginPath(); ctx.rect(...q); ctx.clip(); ctx.clearRect(...q); pic();
      const b = [(r[0] - e) / a, (r[1] - f) / d, (r[2] - e) / a, (r[3] - f) / d];
      for (const it of L.items) if (hit(it.box, b)) it.draw();
      for (const fl of L.flakes) if (hit(fl.box, b)) drawFlake(fl);
      ctx.restore();
    }
  }
  function liveFrame(dt) {
    L.t += dt; L.n++;
    if (scrolled) { scrolled = false; V.col = column(); }
    L.ramp = min(1, L.t / 1.2);
    L.act = clamp(L.act + (L.shim.some(s => blocked(s.rect)) ? -dt : dt) * 0.8);
    const dirty = [];
    for (const it of L.items) {
      const nb = it.update(dt, L.t);
      if (nb === undefined) continue;
      if (it.box) dirty.push(it.box);
      if (nb) dirty.push(nb);
      it.box = nb;
    }
    // nearer (lower) actors over farther ones
    L.items.sort((p, q) => p.layer - q.layer || (p.a && q.a ? p.a.y - q.a.y : 0));
    snowStep(dt, dirty);
    if (dirty.length) repaint(dirty);
  }

  function stop() { if (raf) win.cancelAnimationFrame(raf); raf = 0; }
  function drop() { if (O) O.release(); if (L) for (const s of L.shim) s.free(); O = L = null; }
  function begin(kind) {
    const fromStill = state === 'still';
    stop(); drop(); state = kind;
    html.setAttribute('data-life', kind);
    view();
    if (kind === 'drawing') O = opening();
    else if (kind === 'live') L = life(fromStill);
    if (O) { O.step(0); O.draw(); } else full();
    if (kind !== 'still') loop();
    label();
  }
  function loop() {
    if (raf || state === 'still') return;
    last = 0;
    const tick = now => {
      raf = 0;
      if (doc.hidden || state === 'still') return; // visibilitychange restarts it
      raf = win.requestAnimationFrame(tick);
      if (last && now - last < 1000 / FPS - 4) return;
      const dt = last ? min(0.1, (now - last) / 1000) : 1 / FPS;
      last = now;
      try {
        if (resized) { resized = false; view(); if (L) full(); }
        if (O) {
          // the last frame holds until the sheet is there
          if (!O.step(dt)) O.draw();
          else if (S.sheet) begin(want);
          else if (S.sheet === false) fail();
        } else if (L) liveFrame(dt);
      } catch (error) { fail(); }
    };
    raf = win.requestAnimationFrame(tick);
  }
  function fail() {
    stop(); drop(); state = 'off';
    canvas.classList.remove('on'); html.classList.remove('life'); html.setAttribute('data-life', 'off');
  }
  const bar = doc.querySelector('.life-controls'), replayB = bar && bar.querySelector('[data-do="replay"]'), toggleB = bar && bar.querySelector('[data-do="toggle"]');
  function label() { if (toggleB) toggleB.textContent = want === 'still' ? 'Play animation' : 'Still picture'; }
  const ready = () => /^(drawing|live|still)$/.test(state);
  if (toggleB) toggleB.addEventListener('click', () => {
    if (!ready()) return;
    want = want === 'still' ? 'live' : 'still';
    try { win.localStorage.setItem(STORE, want === 'still' ? 'still' : 'play'); } catch (e) { /* this visit only */ }
    if (state !== 'drawing' || want === 'still') begin(want);
    label();
  });
  if (replayB) replayB.addEventListener('click', async () => {
    if (!ready() || busy) return;
    busy = true;
    const s = S;
    try {
      [s.plate, s.sketch, s.stages] = await Promise.all(['plate', 'sketch', 'stages'].map(n => s[n] || image(s.f[n])));
      if (S === s && ready()) begin('drawing');
    } catch (e) { /* the files did not come: nothing changes */ }
    busy = false;
  });
  doc.addEventListener('visibilitychange', () => { if (!doc.hidden && ready()) loop(); });
  win.addEventListener('scroll', () => { scrolled = true; }, { passive: true });
  win.addEventListener('resize', () => {
    if (!ready()) return;
    if (formNow() !== S.form) return reform();
    resized = true;
    if (state === 'still') win.requestAnimationFrame(() => { if (resized && state === 'still') { resized = false; view(); full(); } });
  });
  // the <picture> switched files: the plain painting shows meanwhile
  async function reform() {
    stop(); drop(); state = 'wait';
    canvas.classList.remove('on'); html.setAttribute('data-life', want);
    try { S = await load(formNow(), false, S.json); } catch (e) { return fail(); }
    if (formNow() !== S.form) return reform();
    canvas.classList.add('on'); begin(want);
  }

  (async () => {
    // late (the head stopped waiting): the life without the drawing
    try {
      S = await load(formNow(), mode === 'opening');
      if (html.getAttribute('data-life') !== mode && !(await S.sheetP)) return;
    } catch (e) { return late(); }
    try {
      html.classList.add('life'); canvas.classList.add('on');
      begin(mode === 'opening' && html.getAttribute('data-life') === 'opening' ? 'drawing' : want);
    } catch (e) { fail(); }
  })();
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') boot(window);
