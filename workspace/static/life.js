// /static/'s drawing and life: README.md.

const ART = '/static/art/';
const STORE = 'static-life';
const GROUND = '#12112a';
const CHALK = [207, 200, 232]; // at 55%
const FPS = 30;
const SQUASH = 0.55; // reflections
const { min, max, floor, ceil, round, sin, cos, hypot, abs, exp, sqrt, atan, atan2, PI, imul } = Math;

export const TIMING = Object.freeze({ sketch: [0.2, 2.4], step: 2, stage: 2.35, stages: 5, settle: 0.3 });
export const stageWindow = k => { const s = TIMING.sketch[1] + k * TIMING.step; return [s, s + TIMING.stage]; };
export const OPENING = stageWindow(TIMING.stages - 1)[1];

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
const far = (a, b) => hypot(b[0] - a[0], b[1] - a[1]);

export function cover(bw, bh, pw, ph) { const s = max(bw / pw, bh / ph); return { s, ox: bw - pw * s, oy: bh - ph * s }; }
export const toPicture = (m, x, y) => [(x - m.ox) / m.s, (y - m.oy) / m.s];

export const SWEEPS = Object.freeze([[1, 0.35, 0.12, 0.18], [1, 0.12, 0.04, 0.2], [1, 0.05, 0, 0.22], [0.3, -1, 1.45, 0.25], [1, 0, 0.6, 0.9]]);
export const UNDER = 0.45;
const tent = (v, k) => max(0, 1 - abs(clamp(v, 40, 200) - 40 * (k + 1)) / 40);

export function stageAreas(values, w, h, target = 600, sweeps = SWEEPS) {
  const n = w * h, near = new Float32Array(n), d = new Float32Array(n);
  for (let i = 0; i < n; i++) { const l = values[i] > 160; near[i] = l ? -1 : values[i]; d[i] = l ? 1e9 : 0; }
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

export function sketchDabs(w, h, passes = 4) {
  const r = rng(7), out = [], band = h / passes, rad = band * 0.62, [t0, t1] = TIMING.sketch;
  for (let p = 0; p < passes; p++) for (let x = -rad / 2; x < w + rad / 2; x += rad / 3) for (let k = 0; k < 2; k++) {
    out.push({ x: x + (r() - 0.5) * rad * 0.4, y: band * (p + r()), r: rad * (0.6 + r() * 0.5), t: t0 + (t1 - t0 - 0.3) * ((p + clamp(x / w)) / passes) + r() * 0.12 });
  }
  return out.sort((p, q) => p.t - q.t);
}

export function sheetsOf(json) {
  const frames = {}, of = {}, list = [].concat(json.sprites);
  list.forEach((s, k) => { for (const n in s.frames) { frames[n] = s.frames[n]; of[n] = k; } });
  return { srcs: list.map(s => s.src), frames, of };
}

export function crPath(P, dir) {
  const n = P.length, xy = [...P[0]], len = [0], ex = (a, b, k = 1) => a.map((v, c) => v + (v - b[c]) * k);
  const Q = n > 1 && [dir ? ex(P[1], P[1].map((v, c) => v + dir[c]), 2 * far(P[0], P[1])) : ex(P[0], P[1]), ...P, ex(P[n - 1], P[n - 2])];
  for (let i = 1; i < n; i++) for (let j = 1; j <= 16; j++) {
    const [a, b, c, d] = Q.slice(i - 1, i + 3), t = j / 16, q = b.map((v, k) => v + 0.5 * t * (c[k] - a[k] + t * (2 * a[k] - 5 * v + 4 * c[k] - d[k] + t * (3 * v - a[k] - 3 * c[k] + d[k]))));
    len.push(len[len.length - 1] + far(xy.slice(-2), q)); xy.push(...q);
  }
  return { xy, len, total: len[len.length - 1] };
}
export function pathAt(P, d) {
  const L = P.len, xy = P.xy;
  let lo = 0, hi = L.length - 1;
  if (!hi) return [xy[0], xy[1], 0, 0, 0];
  d = clamp(d, 0, P.total);
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (L[m] <= d) lo = m; else hi = m; }
  const u = (d - L[lo]) / (L[hi] - L[lo] || 1), dx = xy[2 * hi] - xy[2 * lo], dy = xy[2 * hi + 1] - xy[2 * lo + 1], m = hypot(dx, dy) || 1;
  return [xy[2 * lo] + dx * u, xy[2 * lo + 1] + dy * u, dx / m, dy / m, lo];
}

export function makeActor(def, cycles, seed = hash(def.id)) {
  const steps = def.script || [], back = [...steps].reverse(), last = (k, d) => back.find(s => s[k] !== undefined)?.[k] ?? d;
  const at = back.find(s => s.to || s.via), p = at ? at.to || at.via[at.via.length - 1] : [0, 0], first = steps.find(s => cycles[s.cycle]);
  return {
    def, cycles, rand: rng(seed), i: -1, t: 0, dur: 0, st: null, ph: 0, hidden: false, dir: 1, hx: 0, hy: 0, x: p[0], y: p[1],
    sc: last('scale', def.scale || 1), al: last('alpha', 1), z: last('depth', def.depth ?? (def.layer === 'back' ? 1 : 3)),
    cyc: first ? first.cycle : null, frame: first ? cycles[first.cycle].frames[0] : null,
  };
}
const moves = st => /^(walk|path)$/.test(st?.do);
function enter(a) {
  const steps = a.def.script, st = steps[(a.i = (a.i + 1) % steps.length)], c = a.cycles[st.cycle];
  const same = c && st.cycle === a.cyc && moves(st) && moves(a.st);
  a.st = st; a.t = 0; a.dur = 0; a.hidden = st.do === 'hide'; a.al0 = a.al; a.s0 = a.sc;
  if (st.depth !== undefined) a.z = st.depth;
  if (c) { a.cyc = st.cycle; if (!same) a.ph = 0; }
  if (st.frame) a.frame = st.frame;
  if (st.do === 'path') { a.P = crPath([[a.x, a.y], ...st.via], (a.hx || a.hy) && [a.hx, a.hy]); a.dur = a.P.total / max(st.speed || 0, 1e-3); }
  else if (st.do === 'walk') {
    const dx = st.to[0] - a.x, dy = st.to[1] - a.y, m = hypot(dx, dy);
    a.fx = a.x; a.fy = a.y; a.dur = m / max(st.speed || 0, 1e-3);
    if (abs(dx) > 0.5) a.dir = dx > 0 ? 1 : -1;
    if (m) { a.hx = dx / m; a.hy = dy / m; }
  } else if (st.do === 'play') a.dur = c ? (c.frames.length / c.fps) * (st.times || 1) : 0;
  else if (/^(wait|hide|fade)$/.test(st.do)) a.dur = max(0, range(a.rand, st.seconds));
  else if (st.do === 'face') a.dir = st.dir === 'left' ? -1 : 1;
  else if (st.do === 'teleport') { a.x = st.to[0]; a.y = st.to[1]; a.hx = a.hy = 0; if (st.scale) a.sc = st.scale; }
  if (st.alpha !== undefined && !a.dur) a.al = st.alpha;
}
function advance(a, u) {
  const st = a.st, c = st.cycle && a.cycles[st.cycle];
  a.t += u;
  const k = a.dur ? clamp(a.t / a.dur) : 1;
  if (moves(st)) {
    if (st.do === 'path') {
      const [x, y, tx, ty] = pathAt(a.P, k * a.P.total);
      a.x = x; a.y = y;
      a.hx = tx; a.hy = ty;
      if (abs(tx) > 0.3) a.dir = tx > 0 ? 1 : -1;
    } else { a.x = a.fx + (st.to[0] - a.fx) * k; a.y = a.fy + (st.to[1] - a.fy) * k; }
    if (st.scale) a.sc = a.s0 + (st.scale - a.s0) * k;
    if (c) a.ph += (u * st.speed) / (c.stride ? c.stride * a.sc : ((st.speed / c.fps) * a.sc) / (a.s0 || 1));
  } else if (c && /^(play|wait|fade)$/.test(st.do)) a.ph += u * c.fps;
  if (st.alpha !== undefined) a.al = a.al0 + (st.alpha - a.al0) * smooth(0, 1, k);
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
  return f ? { f, n: a.frame, x: a.x, y: a.y, sc: a.sc, flip: a.dir < 0, al: a.al } : null;
}
export function stillPoses(form, frames) {
  return (form.stillActors || []).filter(s => frames[s.sprite]).map(s => ({ f: frames[s.sprite], n: s.sprite, x: s.x, y: s.y, sc: s.scale || 1, flip: !!s.flip, shadow: !!s.shadow, reflect: !!s.reflect, sw: frames[s.sprite][2] }));
}

export const makeTrail = () => ({ xy: [], len: [], al: [], total: 0 });
export function trailPush(tr, x, y, al = 1) {
  const n = tr.len.length, d = n ? far(tr.xy.slice(-2), [x, y]) : 0;
  if (!n || d >= 2) { tr.xy.push(x, y); tr.len.push((tr.total += d)); tr.al.push(al); }
  if (n > 1600) { tr.xy.splice(0, 800); tr.len.splice(0, 400); tr.al.splice(0, 400); }
  return tr;
}
export const trailAt = (tr, dist) => (tr.len.length && dist <= tr.total - tr.len[0] ? pathAt(tr, tr.total - dist) : null);
export function follow(tr, a, sp) {
  if (tr.len.length && far(tr.xy.slice(-2), [a.x, a.y]) > max(80, 4 * sp)) Object.assign(tr, makeTrail());
  return a.hidden ? tr : trailPush(tr, a.x, a.y, a.al);
}
export function chainPlace(d, tr, t, k = 1) {
  const sp = d.spacing * k, w = d.wave || {}, A = (w.amp ?? 0) * k, L = max(1, (w.length ?? 240) * k), v = (w.speed ?? 0) * k, out = [];
  for (let i = 0, p; i < d.segments && (p = trailAt(tr, i * sp)); i++) {
    const [x, y, tx, ty, j] = p, s = i * sp, e = A * smooth(0, L * 0.3, s), ph = (6.283 * (s - v * t)) / L, off = e * sin(ph);
    out.push({ i, x: x - ty * off, y: y + tx * off, ang: atan2(ty, tx) - atan(e * (6.283 / L) * cos(ph)), al: tr.al[j], up: tx < 0 ? -1 : 1 });
  }
  return out;
}

export const makeChart = (d, seed) => ({ d, n: d.candles, r: rng(seed), c: [], k: 0 });
export function chartAt(ch, t) {
  const { n, r, c } = ch;
  for (const k = floor((max(0, t) * n) / ch.d.period) + 1; ch.k < k; ch.k++) {
    ch.pull = r() < (ch.pull ? 0.4 : 0.3);
    const o = c.length ? c[c.length - 1].c + (r() - 0.5) * 0.3 : 100, x = o + (ch.pull ? -0.35 - r() * 0.85 : 0.55 + r() * 1.4);
    c.push({ o, c: x, h: max(o, x) + r() * r() * 1.6, l: min(o, x) - r() * r() * 1.6 });
    if (c.length > n) c.shift();
  }
  const lo = min(...c.map(q => q.l)), hi = max(lo + n * 0.9, ...c.map(q => q.h)), pad = (hi - lo) * 0.1;
  return { list: c, lo: lo - pad, hi: hi + pad };
}

export const SPARKS = 120;
export const makeShow = (d, seed) => { const r = rng(seed); return { d, r, next: range(r, [15, max(16, d.every[0])]), bl: [] }; };
export function showStep(w, t) {
  const { d, r } = w, [x, y, W, H] = d.area, cs = d.colors;
  w.bl = w.bl.filter(b => t - b.t < 2.8);
  for (let i = t >= w.next && range(r, d.blooms) + 0.5, at = t; i >= 1; i--, at += range(r, [0.5, 1.1])) {
    const R = min(W, H) * range(r, [0.15, 0.25]), b = { x: x + 1.6 * R + r() * (W - 3.2 * R), y: y + 1.6 * R + r() * (H - 3.5 * R), R, r: 1.5 + R * 0.045, t: at, s: r() * 1e9, col: cs[floor(r() * cs.length)] };
    const [x0, y0, x1, y1] = (b.box = [b.x - 1.6 * R, b.y - 1.6 * R, b.x + 1.6 * R, b.y + 1.9 * R]), F = d.reflect;
    b.n = min(28, SPARKS - w.bl.reduce((n, o) => n + o.n, 0)); b.rb = F > y1 && [x0, F + (F - y1) / 2, x1, F + (F - y0) / 2 + 2];
    w.bl.push(b); w.next = t + range(r, d.every);
  }
  return w;
}
export function sparks(b, t) {
  const r = rng(b.s), u = t - b.t, P = u => { const E = (1 - exp(-2.6 * u)) / 2.6; return [E, (0.35 * b.R * (u - E)) / 2.6]; }, [E, G] = P(u), [e, g] = P(max(0, u - 0.3));
  return Array.from({ length: b.n }, (_, i) => {
    const an = (6.283 * (i + r() * 0.7)) / b.n, c = cos(an), s = sin(an), v = b.R * (0.84 + 1.26 * r()), dx = c * v * (E - e), dy = s * v * (E - e) + G - g;
    return [b.x + c * v * E, b.y + s * v * E + G, 0.8 * smooth(0, 0.15, u) * max(0, 1 - u / (2.1 + 0.7 * r())) ** 1.3, atan2(dy, dx), hypot(dx, dy), 0.7 + 0.6 * r()];
  });
}

export const PRINTS = 80;
export function printStep(pr, x, y, on, t, d, off = 1) {
  const L = (pr.list = pr.list || []), dx = x - pr.x, dy = y - pr.y, m = hypot(dx, dy);
  if (!on || !(m <= 3 * d.every + 40)) pr.d = 0;
  else if ((pr.d += m) >= d.every && m > 0) { pr.d %= d.every; pr.side = -(pr.side || 1); L.push({ x: x - (dy / m) * off * pr.side, y: y + (dx / m) * off * pr.side, t, flip: dx < 0 }); }
  pr.x = on ? x : NaN; pr.y = y;
  while (L.length && (t - L[0].t >= d.fade || L.length > PRINTS)) L.shift();
  return L;
}

export const makeMorph = (d, seed) => { const r = rng(seed); return { d, r, at: range(r, [30, max(31, d.every[0] * 0.6)]) }; };
export function morphLevel(m, t) {
  const u = t - m.at, T = 5 + (m.d.hold || 0);
  if (u >= T) { m.at += T + range(m.r, m.d.every); return morphLevel(m, t); }
  return u < 0 ? 0 : smooth(0, 2.5, u) * (1 - smooth(T - 2.5, T, u));
}

export function makeLight(def, seed) {
  const r = rng(seed);
  return { def, r, P: range(r, def.period, [3, 7]), ph: 6.283 * (def.phase ?? r()), ph2: r() * 6.283, on: r() < 0.6, at: -9, next: r() * range(r, def.period, [20, 60]), colors: [].concat(def.color || '#ffffff'), m: def.kind === 'morph' && makeMorph(def, seed) };
}
export function lightLevel(l, t) {
  const d = l.def, lo = d.min ?? 0.2, hi = d.max ?? 1;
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
  } else if (l.m) v = morphLevel(l.m, t);
  else v = clamp(0.5 + 0.32 * sin((6.283 * t) / l.P + l.ph) + 0.18 * sin((6.283 * t) / (l.P * 0.37) + l.ph2));
  return [lo + (hi - lo) * v, ci];
}
export const restLevel = l => { const d = l.def, lo = d.min ?? 0.2, hi = d.max ?? 1; return d.kind === 'window' ? (l.on ? hi : lo) : (lo + hi) / 2; };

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
  const doc = win.document, key = html.getAttribute('data-scene'), source = fig.querySelector('source');
  let ctx = canvas.getContext('2d');
  const dl = v => (v ? html.setAttribute('data-life', v) : html.getAttribute('data-life'));
  const late = () => { if (dl() === 'opening') dl('late'); };
  if (!ctx) return late();
  const make = (w, h) => { const c = doc.createElement('canvas'); c.width = max(1, ceil(w)); c.height = max(1, ceil(h)); return c; };
  const g = c => c.getContext('2d');
  const formNow = () => (source && win.matchMedia && win.matchMedia(source.media).matches ? 'phone' : 'desktop');
  const image = src => new Promise((ok, no) => {
    const im = new win.Image(), done = () => ok(im);
    im.onerror = no; im.src = ART + src;
    if (im.decode) im.decode().then(done, () => (im.complete && im.naturalWidth ? done() : (im.onload = done))); else im.onload = done;
  });
  const load = async (form, opening, json) => {
    json = json || (await win.fetch(ART + key + '.json').then(r => (r.ok ? r.json() : Promise.reject(new Error(r.status)))));
    const f = json.forms[form], sh = sheetsOf(json), plate = opening || (f.shimmer || []).length > 0;
    const sheets = Promise.all(sh.srcs.map(image)), names = [plate && f.plate].concat(opening ? [f.sketch, f.stages] : []);
    const [pl, sketch, stages] = await Promise.all(names.map(n => n && image(n)));
    const s = { json, form, f, plate: pl, sketch, stages, sheets: null, frames: sh.frames, of: sh.of, cycles: json.cycles || {} };
    s.sheetP = sheets.then(im => (s.sheets = im), () => (s.sheets = false));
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
  const glows = new Map(), rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) || 0);
  const glow = c => glows.get(c) || glows.set(c, stamp(32, d => 0.85 * exp(-d * d * 14) + 0.3 * (1 - d) * exp(-d * d * 3), rgb(c))).get(c);
  const streak = c => glows.get(c + 's') || glows.set(c + 's', pix(32, 8, (i, j) => 0.8 * (i / 31) ** 1.5 * exp(-4 * (j / 3.5 - 1) ** 2), rgb(c))).get(c + 's');
  const SHADOW = stamp(32, d => 0.9 * (1 - d * d) ** 1.5, [6, 5, 16]);
  const FLAKE = stamp(16, d => (1 - d) ** 1.4, [236, 234, 246]);
  const DOT = stamp(32, d => (1 - d * d) ** 2);

  let S = null, O = null, L = null, V = null, CL = null, state = 'wait', want = mode === 'still' ? 'still' : 'live', raf = 0, last = 0, resized = false, scrolled = false, busy = false;

  function view() {
    const r = canvas.getBoundingClientRect(), bw = r.width || win.innerWidth, bh = r.height || win.innerHeight;
    const [pw, ph] = S.f.size, m = cover(bw, bh, pw, ph);
    const ratio = min(win.devicePixelRatio || 1, 1.5, max(1, 1 / m.s));
    const W = max(1, round(bw * ratio)), H = max(1, round(bh * ratio)), kx = W / bw, ky = H / bh;
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; S.sc = 0; }
    V = { m, bw, bh, W, H, pw, ph, T: [m.s * kx, 0, 0, m.s * ky, m.ox * kx, m.oy * ky] };
    V.col = column();
  }
  const pic = () => ctx.setTransform(V.T[0], 0, 0, V.T[3], V.T[4], V.T[5]);
  const via = (c, op, ...a) => { c.globalCompositeOperation = op; c.drawImage(...a); c.globalCompositeOperation = 'source-over'; };
  const dev = () => ctx.setTransform(1, 0, 0, 1, 0, 0);
  function column() {
    const box = (l, t, r, b) => [...toPicture(V.m, l - 24, t - 24), ...toPicture(V.m, r + 24, b + 24)], out = [];
    const [a, b, c] = ['main h1', 'main .switch', '.corner'].map(q => doc.querySelector(q));
    if (a && b) { const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect(); out.push(box(min(ra.left, rb.left), ra.top, max(ra.right, rb.right), rb.bottom)); }
    if (c) { const r = c.getBoundingClientRect(); if (r.width) out.push(box(r.left, r.top, r.right, r.bottom)); }
    return out;
  }
  const hit = (a, b) => !!(a && b) && a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  const blocked = b => V.col.some(c => hit(b, c));
  const join = (a, b) => [min(a[0], b[0]), min(a[1], b[1]), max(a[2], b[2]), max(a[3], b[3])];
  const rect = r => [r[0], r[1], r[0] + r[2], r[1] + r[3]];
  const list = b => (!b ? [] : typeof b[0] === 'number' ? [b] : b);

  function needMask() {
    const s = S, o = s.f.occluders || [], name = s.f.mask || o[0]?.mask;
    if (o.length && name && !s.maskP) s.maskP = image(name).then(im => { const w = im.width, d = read(im, w, im.height); s.mk = w / s.f.size[0]; s.mask = pix(w, im.height, (i, j) => d[(j * w + i) * 4] / 255); }, () => ((s.mask = make(1, 1)), (s.mk = 0)));
  }
  const cut = (a, b) => [max(a[0], b[0]), max(a[1], b[1]), min(a[2], b[2]), min(a[3], b[3])];
  function masked(z, b, fn, op = 'source-over') {
    const c = CL ? cut(b, CL) : b, os = (S.f.occluders || []).filter(o => o.depth > z && hit(rect(o.rect), b)), c0 = ctx;
    if (os.length && !S.mask) return;
    if (os.length) { ctx = g((S.sc = S.sc || make(V.W, V.H))); pic(); ctx.save(); ctx.beginPath(); ctx.rect(c[0], c[1], c[2] - c[0], c[3] - c[1]); ctx.clip(); }
    ctx.globalCompositeOperation = op; fn(); ctx.globalCompositeOperation = 'source-over';
    if (!os.length) return;
    for (const o of os) { const [x, y, X, Y] = cut(rect(o.rect), c), k = S.mk; if (X > x && Y > y) via(ctx, 'destination-out', S.mask, x * k, y * k, (X - x) * k, (Y - y) * k, x, y, X - x, Y - y); }
    ctx.restore();
    const s = ctx, [x, y, X, Y] = dbox(c), w = X - x, h = Y - y;
    ctx = c0; dev(); if (w > 0 && h > 0) via(ctx, op, S.sc, x, y, w, h, x, y, w, h); pic();
    s.setTransform(1, 0, 0, 1, 0, 0); s.clearRect(x, y, w, h);
  }
  const dbox = b => { const [a, , , d, e, f] = V.T; return [max(0, floor(b[0] * a + e) - 1), max(0, floor(b[1] * d + f) - 1), min(V.W, ceil(b[2] * a + e) + 1), min(V.H, ceil(b[3] * d + f) + 1)]; };
  function drawPose(p, vis, ro) {
    const [sx, sy, sw, sh, ax, ay] = p.f, sc = p.sc, fx = p.flip ? -sc : sc, im = S.sheets[S.of[p.n] || 0];
    if (p.shadow) { const rx = p.sw * sc * 0.42, ry = rx * 0.22; ctx.globalAlpha = 0.45 * vis; ctx.drawImage(SHADOW, p.x - rx, p.y - ry * 0.7, rx * 2, ry * 2); }
    if (p.reflect) {
      ctx.globalAlpha = 0.35 * vis;
      for (let i = 0, hs = ay / 4; i < 4; i++) {
        const top = max(0, ay - (i + 1) * hs), hh = ay - i * hs - top;
        if (hh <= 0) continue;
        put(im, p.x + (ro ? ro[i] : 0), p.y, 0, fx, -sc * SQUASH, sx, sy + top, sw, hh, -ax, top - ay, sw, hh);
      }
    }
    ctx.globalAlpha = vis;
    put(im, p.x, p.y, 0, fx, sc, sx, sy, sw, sh, -ax, -ay, sw, sh);
    ctx.globalAlpha = 1;
  }
  const put = (im, x, y, an, kx, ky, ...a) => { ctx.save(); ctx.translate(x, y); ctx.rotate(an); ctx.scale(kx, ky); ctx.drawImage(im, ...a); ctx.restore(); };
  function poseBox(p) {
    const [, , sw, sh, ax, ay] = p.f, sc = p.sc, l = p.x - (p.flip ? sw - ax : ax) * sc;
    let b = [l, p.y - ay * sc, l + sw * sc, p.y + (sh - ay) * sc];
    if (p.shadow) { const rx = p.sw * sc * 0.42, ry = rx * 0.22; b = join(b, [p.x - rx, p.y - ry * 0.7, p.x + rx, p.y + ry * 1.3]); }
    if (p.reflect) b = join(b, [b[0] - 3, p.y, b[2] + 3, p.y + ay * sc * SQUASH + 1]);
    return [b[0] - 2, b[1] - 2, b[2] + 2, b[3] + 2];
  }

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
    needMask();
    const actors = (f.actors || []).filter(d => d.script && d.script.length).map((d, i) => actorItem(d, seed + i, offs)), shim = (f.shimmer || []).map(shimmerItem);
    const items = [...shim, ...(f.morphs || []).map((d, i) => lightItem({ depth: 0.5, min: 0, max: 1, ...d, kind: 'morph' }, seed * 7 + i, i)), ...(f.fireworks || []).map((d, i) => showItem(d, seed * 11 + i)),
      ...(f.trails || []).map(d => printItem(d, actors.find(it => it.a.def.id === d.actor))), ...actors, ...decor(seed, fromStill)];
    const r = rng(seed + 7);
    return { items, shim, flakes: [], t: 0, n: 0, ramp: 0, act: 0, snow: f.snow ?? S.json.snow ? { r, next: 20 + 25 * r(), from: 0, until: 0 } : null };
  }
  const decor = (seed, fromStill, rest) => [...(S.f.lights || []).map((d, i) => lightItem(d, seed * 31 + i, i, fromStill)), ...[...(S.f.charts || []), ...(S.f.tickers || [])].map((d, i) => panelItem(d, seed * 13 + i, fromStill, rest))];
  function actorItem(d, seed, offs) {
    const a = makeActor(d, S.cycles, seed), sw = (S.frames[a.frame] || [0, 0, 24])[2], tr = d.kind === 'chain' && makeTrail();
    const rec = () => tr && follow(tr, a, (d.spacing * a.sc) / (d.scale || 1));
    if (d.loop > 0) { const gr = d.sync || d.id, o = (offs[gr] = offs[gr] ?? Math.random() * d.loop), h = tr ? 1 / 15 : 0.5; for (let t = 0; t < o; t += h) { stepActor(a, min(h, o - t)); rec(); } }
    let k0 = '';
    const it = { z: a.z, r: 4, vis: 0, p: null, ro: null, a, segs: tr && [] };
    it.update = (dt, t) => {
      stepActor(a, dt); rec();
      it.z = a.z;
      const p = !tr && poseOf(a, S.frames), segs = (it.segs = tr && !a.hidden ? chainSegs(d, tr, t, a.sc) : []);
      if (p) { p.shadow = !!d.shadow; p.reflect = !!d.reflect; p.sw = sw; }
      const box = tr ? segs.map(s => ((s.al = min(s.al, a.al)), s.b)) : p && poseBox(p), n = list(box).length, on = n && !list(box).some(blocked) ? 1 : 0;
      it.vis = on && it.hid ? 1 : clamp(it.vis + clamp(on - it.vis, -dt * 1.6, dt * 1.6));
      it.hid = !n;
      if (tr) return it.vis > 0 && segs.some(s => s.al > 0.004) ? box : it.box ? null : undefined;
      it.ro = p && p.reflect ? [0, 1, 2, 3].map(i => round(sin(t * 1.3 + i * 2.1 + seed) * 1.5)) : null;
      const k = p ? `${p.x.toFixed(1)} ${p.y.toFixed(1)} ${a.frame} ${p.flip} ${p.sc.toFixed(3)} ${it.ro} ${(it.vis * p.al * 40) | 0}` : '-';
      if (k === k0) return undefined;
      k0 = k; it.p = p;
      return p && it.vis * p.al > 0 ? box : null;
    };
    it.draw = () => (tr ? drawChain(it) : it.p && masked(a.z, it.box, () => drawPose(it.p, it.vis * it.p.al, it.ro)));
    return it;
  }
  function chainSegs(d, tr, t, sc) {
    const { head: H, body: B, tail: E } = d.frames, n = d.segments, f = floor(t * (d.fps ?? 6));
    return chainPlace(d, tr, t, sc / (d.scale || 1)).map(s => {
      const nm = !s.i ? H[f % H.length] : s.i < n - 1 ? B[floor(((s.i - 1) * B.length) / (n - 2))] : E[f % E.length];
      const q = S.frames[nm], r = hypot(max(q[4], q[2] - q[4]), max(q[5], q[3] - q[5])) * sc + 2;
      return { ...s, f: q, im: S.sheets[S.of[nm] || 0], b: [s.x - r, s.y - r, s.x + r, s.y + r] };
    });
  }
  const drawChain = it => it.segs.length && masked(it.a.z, it.segs.map(s => s.b).reduce(join), () => {
    for (const s of [...it.segs].reverse()) {
      const [sx, sy, w, h, ax, ay] = s.f, sc = it.a.sc;
      ctx.globalAlpha = s.al * it.vis; put(s.im, s.x, s.y, s.ang, sc, sc * s.up, sx, sy, w, h, -ax, -ay, w, h);
    }
    ctx.globalAlpha = 1;
  });
  function printItem(d, src) {
    const f = S.frames[d.stamp], pr = { list: [] }, it = { z: 0, r: 3, last: -9 }, R = hypot(f[2], f[3]);
    it.update = (dt, t) => {
      const a = src.a, list = printStep(pr, a.x, a.y, moves(a.st) && !a.hidden && src.vis > 0.5, t, d, f[3] * a.sc * 0.4);
      it.z = d.depth ?? src.z - 0.5;
      for (const s of list) s.b = s.b || ((s.sc = a.sc), [s.x - R * a.sc, s.y - R * a.sc, s.x + R * a.sc, s.y + R * a.sc]);
      const n = list.length + (list[0]?.t || 0);
      return t - it.last < 0.5 && n === it.n ? undefined : ((it.last = t), (it.n = n), list.map(s => s.b));
    };
    it.draw = () => { for (const s of pr.list) drawPose({ f, n: d.stamp, x: s.x, y: s.y, sc: s.sc, flip: s.flip }, max(0, 1 - (it.last - s.t) / d.fade), null); };
    return it;
  }
  function showItem(d, seed) {
    const w = makeShow(d, seed), it = { z: d.depth ?? 0.5, r: 2, on: [] }, F = d.reflect;
    const dot = (c, x, y, r, a) => { ctx.globalAlpha = a; ctx.drawImage(glow(c), x - r, y - r, 2 * r, 2 * r); };
    it.update = (dt, t) => {
      if (t >= w.next && L.items.some(o => o.segs?.length)) w.next = t + 3;
      it.on = showStep(w, t).bl.filter(b => b.t <= t && !blocked(b.box) && !blocked(b.rb));
      const out = it.on.flatMap(b => (b.rb ? [b.box, b.rb] : [b.box]));
      it.u = out.length && out.reduce(join);
      return out.length ? out : it.box ? null : undefined;
    };
    it.draw = () => it.u && masked(it.z, it.u, () => {
      for (const b of it.on) {
        const u = L.t - b.t;
        dot(b.col, b.x, b.y, b.R / 2, 0.2 * smooth(0, 0.08, u) * (1 - smooth(0.1, 0.35, u)));
        for (const [x, y, a, an, l, z] of sparks(b, L.t)) {
          const w = b.r * z;
          ctx.globalAlpha = a; put(streak(b.col), x, y, an, 1, 1, -l - w, -w / 2, l + w * 1.5, w);
          if (F > y) dot(b.col, x + sin(L.t * 3 + x) * 1.5, F + (F - y) / 2, w, a * 0.22);
        }
      }
      ctx.globalAlpha = 1;
    }, 'lighter');
    return it;
  }
  function panelItem(d, seed, fromStill, rest) {
    const Q = d.quad, H = far(Q[0], Q[3]), ws = (12 * far(Q[0], Q[1])) / H, box = Q.reduce((b, [x, y]) => join(b, [x - 3, y - 3, x + 3, y + 3]), [1e9, 1e9, -1e9, -1e9]);
    const ch = d.candles && makeChart(d, seed), it = { z: d.depth ?? 2, r: 6, last: -9 };
    const P = (u, v) => [0, 1].map(c => { const a = Q[0][c] + (Q[1][c] - Q[0][c]) * u; return a + (Q[3][c] + (Q[2][c] - Q[3][c]) * u - a) * v; });
    const cell = (u0, u1, v0, v1) => {
      const [A, B, C] = [P(u0, v0), P(u1, v0), P(u0, v1)], T = V.T;
      ctx.setTransform(T[0] * (B[0] - A[0]), T[3] * (B[1] - A[1]), T[0] * (C[0] - A[0]), T[3] * (C[1] - A[1]), T[0] * A[0] + T[4], T[3] * A[1] + T[5]);
      ctx.fillRect(0, 0, 1, 1);
    };
    it.update = (dt, t) => {
      if (it.box && t - it.last < (ch ? 0.5 : 0.125)) return undefined;
      if (blocked(box)) return it.box ? null : undefined;
      it.last = t;
      it.v = ch ? chartAt(ch, rest ? d.period * (1 - 1e-9) : t + (fromStill ? d.period : 0)) : (t * (d.speed ?? 20) * 12) / H;
      return box;
    };
    it.draw = () => {
      const al = L ? L.ramp : 1, v = it.v;
      if (ch && d.bg) { ctx.fillStyle = d.bg; ctx.globalAlpha = al; cell(0, 1, 0, 1); }
      ctx.globalCompositeOperation = 'lighter';
      if (ch) v.list.forEach((q, j) => {
        const y = p => (v.hi - p) / (v.hi - v.lo), u = (j + 0.5) / ch.n, s = 1 / ch.n, o = max(q.o, q.c), c = min(q.o, q.c);
        ctx.fillStyle = q.c >= q.o ? d.up : d.down;
        for (const [a, w, y0, y1] of [[al * (d.glow ?? 0.4) * 0.5, 0.45, o, c], [al, 0.06, q.h, q.l], [al, 0.3, o, c]]) {
          ctx.globalAlpha = a; cell(u - s * w, u + s * w, y(y0) - 0.004, y(y1) + 0.004);
        }
      });
      else for (let i = floor(v / 20), x; (x = i * 20 - v) < ws; i++) {
        const r = rng(seed + i), u = r() < 0.6;
        ctx.fillStyle = u ? d.up : d.down; ctx.globalAlpha = al;
        for (const [a, b, c, e] of [[3, u ? 3 : 6, 2, 3], [1, u ? 6 : 3, 6, 3], [10, 5, 3 + 6 * r(), 2]]) if (min(ws, x + a + c) > max(0, x + a)) cell(max(0, x + a) / ws, min(ws, x + a + c) / ws, b / 12, (b + e) / 12);
      }
      pic(); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    };
    return it;
  }
  function lightItem(d, seed, i, fromStill) {
    const l = makeLight(d, seed), win = d.kind === 'window', every = d.kind === 'blink' ? 1 : 5, r0 = fromStill && !l.m ? restLevel(l) : 0;
    const w = d.w || 2, h = d.h || 2, R = win ? max(w, h) * 1.6 : (d.r || 2) * 3, cx = d.x + (win ? w / 2 : 0), cy = d.y + (win ? h / 2 : 0);
    const box = l.m ? rect(d.rect) : [cx - R, cy - R, cx + R, cy + R], it = { z: d.depth ?? 2, r: 5, q: -1, v: 0, ci: 0, l, f: 1 };
    it.update = (dt, t) => {
      const bl = blocked(box);
      if (l.m) it.f = clamp(it.f + (bl ? -dt : dt) * 0.8);
      if (it.box && ((L.n + i) % every || (bl && !l.m))) return undefined;
      const [lv, ci] = lightLevel(l, t), v = (r0 + (lv - r0) * L.ramp) * it.f, q = v > 0.004 ? round(v * 16) + ci * 100 : -2;
      if (q === it.q) return undefined;
      it.q = q; it.v = v; it.ci = ci;
      return v > 0.004 ? box : null;
    };
    it.draw = () => {
      const c = l.colors[it.ci];
      ctx.globalAlpha = it.v;
      if (win) { ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = c; ctx.fillRect(d.x, d.y, w, h); ctx.globalAlpha = it.v * 0.35; }
      if (l.m) masked(it.z, box, () => via(ctx, 'lighter', S.sheets[S.of[d.sprite]], ...S.frames[d.sprite].slice(0, 4), ...d.rect), 'lighter');
      else via(ctx, 'lighter', glow(c), cx - R, cy - R, 2 * R, 2 * R);
      ctx.globalAlpha = 1;
    };
    return it;
  }
  function shimmerItem(d) {
    const [x, y, w, h] = d.rect.map(round), n = max(1, d.bands || 3), box = [x, y, x + w, y + h], it = { z: 0, r: 0, rect: box };
    let k = 0, ow, oh, per, off, gl, mask, band;
    it.free = () => { for (const c of [off, gl, mask, band]) if (c) c.width = c.height = 0; k = 0; };
    it.update = (dt, t) => {
      const A = L.act;
      if (!A) return it.box ? null : undefined;
      if (L.n % 5 && it.box) return undefined;
      if (k !== min(1, V.T[0])) {
        it.free();
        k = min(1, V.T[0]); ow = ceil(w * k); oh = ceil(h * k); per = ow / n; off = make(ow, oh); gl = make(ow, oh);
        const q = 8, mw = ceil(w / q), mh = ceil(h / q), F = d.feather ?? max(4, min(w, h) * 0.15);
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
      o.globalAlpha = clamp(d.strength ?? 0.12, 0, 0.25) * A; via(o, 'lighter', gl, 0, 0); o.globalAlpha = 1; via(o, 'destination-in', mask, 0, 0, ow, oh);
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
      L.flakes.push({ x: vx0 + s.r() * (vx1 - vx0) - 40 / k, y: vy0 - 4 / k, vx: (14 + 16 * s.r()) / k, vy: (20 + 14 * s.r()) / k, z: (0.8 + 0.9 * s.r()) / k, land: vy0 + (0.5 + 0.5 * s.r()) * (vy1 - vy0), ph: 6.283 * s.r(), a: 0 });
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
    dev(); ctx.clearRect(0, 0, V.W, V.H); pic(); CL = null;
    if (L) { for (const it of L.items) if (it.box) it.draw(); for (const fl of L.flakes) if (fl.box) drawFlake(fl); }
    else if (state === 'still') {
      const seed = hash(key + S.form);
      (S.f.lights || []).forEach((d, i) => { const it = lightItem(d, seed * 31 + i, i); it.v = restLevel(it.l); it.draw(); });
      for (const it of decor(seed, true, true)) if (it.r > 5 && it.update(0, 0)) it.draw();
      for (const p of stillPoses(S.f, S.frames)) drawPose(p, 1, null);
    }
  }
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
    for (const b of boxes) { const r = dbox(b); if (r[2] > r[0] && r[3] > r[1]) add(r); }
    if (rects.reduce((s, r) => s + area(r), 0) > 0.45 * V.W * V.H) return full();
    for (const r of rects) {
      const q = [r[0], r[1], r[2] - r[0], r[3] - r[1]], b = (CL = [(r[0] - e) / a, (r[1] - f) / d, (r[2] - e) / a, (r[3] - f) / d]);
      dev(); ctx.save(); ctx.beginPath(); ctx.rect(...q); ctx.clip(); ctx.clearRect(...q); pic();
      for (const it of L.items) if (list(it.box).some(x => hit(x, b))) it.draw();
      for (const fl of L.flakes) if (hit(fl.box, b)) drawFlake(fl);
      ctx.restore();
    }
    CL = null;
  }
  function liveFrame(dt) {
    L.t += dt; L.n++;
    if (scrolled) { scrolled = false; V.col = column(); }
    L.ramp = min(1, L.t / 1.2);
    L.act = clamp(L.act + (L.shim.some(s => blocked(s.rect)) ? -dt : dt) * 0.8);
    const dirty = [];
    for (const it of L.items) {
      const nb = it.update(dt, L.t, dirty);
      if (nb === undefined) continue;
      dirty.push(...list(it.box), ...list(nb));
      it.box = nb;
    }
    L.items.sort((p, q) => p.z - q.z || p.r - q.r || (p.a && q.a ? p.a.y - q.a.y : 0));
    snowStep(dt, dirty);
    if (dirty.length) repaint(dirty);
  }

  function stop() { if (raf) win.cancelAnimationFrame(raf); raf = 0; }
  function drop() { if (O) O.release(); if (L) for (const s of L.shim) s.free(); O = L = null; }
  function begin(kind) {
    const fromStill = state === 'still';
    stop(); drop(); state = kind;
    dl(kind);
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
      if (doc.hidden || state === 'still') return;
      raf = win.requestAnimationFrame(tick);
      if (last && now - last < 1000 / FPS - 4) return;
      const dt = last ? min(0.1, (now - last) / 1000) : 1 / FPS;
      last = now;
      try {
        if (resized) { resized = false; view(); if (L) full(); }
        if (O) {
          if (!O.step(dt)) O.draw();
          else if (S.sheets) begin(want);
          else if (S.sheets === false) fail();
        } else if (L) liveFrame(dt);
      } catch { fail(); }
    };
    raf = win.requestAnimationFrame(tick);
  }
  function fail() {
    stop(); drop(); state = 'off';
    canvas.classList.remove('on'); html.classList.remove('life'); dl('off');
  }
  const bar = doc.querySelector('.life-controls'), btn = k => bar?.querySelector(`[data-do="${k}"]`), replayB = btn('replay'), toggleB = btn('toggle');
  function label() { if (toggleB) toggleB.textContent = want === 'still' ? 'Play animation' : 'Still picture'; }
  const ready = () => /^(drawing|live|still)$/.test(state);
  if (toggleB) toggleB.addEventListener('click', () => {
    if (!ready()) return;
    want = want === 'still' ? 'live' : 'still';
    try { win.localStorage.setItem(STORE, want === 'still' ? 'still' : 'play'); } catch {}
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
    } catch {}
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
  async function reform() {
    stop(); drop(); state = 'wait';
    canvas.classList.remove('on'); dl(want);
    try { S = await load(formNow(), false, S.json); } catch { return fail(); }
    if (formNow() !== S.form) return reform();
    canvas.classList.add('on'); begin(want);
  }

  (async () => {
    try {
      S = await load(formNow(), mode === 'opening');
      if (dl() !== mode && !(await S.sheetP)) return;
    } catch { return late(); }
    try {
      html.classList.add('life'); canvas.classList.add('on');
      begin(mode === 'opening' && dl() === 'opening' ? 'drawing' : want);
    } catch { fail(); }
  })();
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') boot(window);
