// The constellation creatures (§18): what each planet hatches into. Seven figures from the
// Chinese sky, original designs drawn the way a star chart draws a figure: a few bright stars
// at the key points, fine lines between them, a faint dust of tiny stars filling the body.
// Pure data and pure helpers: no three, no DOM, no clock (the renderer, constellation.js,
// passes time in).
//
// Creature space: a box about [-1, 1] on each axis, +Y up, the creature facing +X, its
// figure mostly in the XY plane (a little depth for parallax). The origin is where the egg
// was: the hatch pours the stars out of it.
//
//   points  Float32Array, 3 per key star (rest pose)
//   stars   Float32Array, one magnitude 0..1 per key star (a few bright heroes, most dim)
//   edges   Uint16Array, index pairs drawn as lines, in the order they draw as it forms
//   joints  slow idle motions: each turns ('turn') or moves ('shift') some stars, with a
//           weight and a lag per star (a lag along a chain makes a travelling wave)
//   dust    the silhouette's faint fill, anchored to the key stars so it moves with them
//   morph   Kun -> Peng only: the bird, with the same star count, its own edges and dust
//
// creaturePose() is the hot path: it writes into the caller's array and allocates nothing.

/** Dust stars generated per creature (the renderer draws fewer on lower tiers). */
export const DUST_MAX = 360;

/** How far the figure curls up while it is still asleep (radians per unit of x). */
const CURL = 1.1;

// ------------------------------------------------------------------ helpers ---

/** Seeded generator (mulberry32). @param {number} seed */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** @param {string} s */
function hashOf(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * Catmull-Rom through control points, sampled at n evenly spaced parameters (ends included).
 * @param {number[][]} c control points [x, y, z?]
 * @param {number} n
 * @returns {number[][]}
 */
function spline(c, n) {
  const out = [];
  const m = c.length - 1;
  for (let i = 0; i < n; i++) {
    const u = (i / (n - 1)) * m;
    const k = Math.min(m - 1, Math.floor(u));
    const t = u - k;
    const p0 = c[Math.max(0, k - 1)];
    const p1 = c[k];
    const p2 = c[k + 1];
    const p3 = c[Math.min(m, k + 2)];
    const p = [0, 0, 0];
    for (let d = 0; d < 3; d++) {
      const a0 = p0[d] ?? 0;
      const a1 = p1[d] ?? 0;
      const a2 = p2[d] ?? 0;
      const a3 = p3[d] ?? 0;
      p[d] = 0.5 * (2 * a1 + (-a0 + a2) * t + (2 * a0 - 5 * a1 + 4 * a2 - a3) * t * t + (-a0 + 3 * a1 - 3 * a2 + a3) * t * t * t);
    }
    out.push(p);
  }
  return out;
}

/**
 * Named stars along a curve: `prefix0 .. prefix{n-1}`.
 * @param {string} prefix
 * @param {number[][]} control
 * @param {number} n
 * @param {(i: number, n: number) => number} mag
 * @returns {[string, number, number, number, number][]}
 */
function along(prefix, control, n, mag) {
  return spline(control, n).map((p, i) => [`${prefix}${i}`, p[0], p[1], p[2], mag(i, n)]);
}

/** Names `prefix0 .. prefix{n-1}`. @param {string} prefix @param {number} n */
const names = (prefix, n) => Array.from({ length: n }, (_, i) => `${prefix}${i}`);

/**
 * A body with mass: two contours either side of a centre line, `upper0..` on the right of
 * the line as it runs (the back, for a line drawn head to tail) and `lower0..` on its left
 * (the belly), half-width w[i] at station i, then one star where the line ends (the tail
 * tip, where the contours meet).
 * @param {[string, string, string]} prefixes upper, lower, the tip's name
 * @param {number[][]} control the centre line, head first
 * @param {number[]} w half-widths, one per station
 * @param {(i: number, side: 0 | 1) => number} mag
 * @returns {StarDef[]}
 */
function ribbon([up, down, tip], control, w, mag) {
  const n = w.length;
  const c = spline(control, n + 1);
  /** @type {StarDef[]} */
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = c[Math.max(0, i - 1)];
    const b = c[i + 1];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = (b[1] - a[1]) / l;
    const ny = -(b[0] - a[0]) / l;
    out.push([`${up}${i}`, c[i][0] + nx * w[i], c[i][1] + ny * w[i], c[i][2], mag(i, 0)]);
    out.push([`${down}${i}`, c[i][0] - nx * w[i], c[i][1] - ny * w[i], c[i][2], mag(i, 1)]);
  }
  out.push([tip, c[n][0], c[n][1], c[n][2], mag(n, 0)]);
  return out;
}

/**
 * Fill triangles for the band between two rows of stars (a back and a belly, a wing's
 * leading and trailing edge): walks both rows together, one triangle per step.
 * @param {string[]} A
 * @param {string[]} B
 * @returns {FillDef[]}
 */
function strip(A, B) {
  /** @type {FillDef[]} */
  const out = [];
  let i = 0;
  let j = 0;
  while (i < A.length - 1 || j < B.length - 1) {
    const stepA = j >= B.length - 1 || (i < A.length - 1 && (i + 1) / (A.length - 1) <= (j + 1) / (B.length - 1));
    const tri = stepA ? [A[i], A[i + 1], B[j]] : [A[i], B[j + 1], B[j]];
    if (stepA) i++;
    else j++;
    if (new Set(tri).size === 3) out.push(['tri', tri[0], tri[1], tri[2]]);
  }
  return out;
}

/**
 * @typedef {[string, number, number, number, number]} StarDef name, x, y, z, magnitude
 * @typedef {{ name: string, kind?: 'turn' | 'shift', pivot?: number[] | string, axis: number[],
 *   amp: number, freq: number, phase?: number, stage?: 0 | 1,
 *   points: (string | [string, number, number?])[] }} JointDef
 *   points: a name, or [name, weight, lag (radians)]
 * @typedef {['tri', string, string, string] | ['tube', string[], number, number]} FillDef
 * @typedef {{ stars: StarDef[], lines: string[][], fill: FillDef[], joints: JointDef[] }} FigureDef
 * @typedef {{
 *   name: string, kind: 'turn' | 'shift', pivot: number[], axis: number[], amp: number, freq: number,
 *   phase: number, stage: -1 | 0 | 1, points: Uint16Array, weights: Float32Array, lags: Float32Array,
 * }} Joint
 *   stage: -1 always on; 0 the first figure only (fades out with the morph); 1 the morph's only
 * @typedef {{ count: number, idx: Uint16Array, bary: Float32Array, offset: Float32Array, mag: Float32Array, seed: Float32Array }} Dust
 *   each dust star sits at idx[0] * (1 - u - v) + idx[1] * u + idx[2] * v + offset
 * @typedef {{ points: Float32Array, stars: Float32Array, edges: Uint16Array, dust: Dust, names: string[] }} Figure
 * @typedef {{
 *   id: string, name: string, nameZh: string, count: number, names: string[],
 *   points: Float32Array, stars: Float32Array, edges: Uint16Array, joints: Joint[], dust: Dust,
 *   morph: (Figure & { name: string, nameZh: string }) | null,
 * }} Creature
 */

/**
 * @param {Map<string, number>} index
 * @param {string} name
 * @param {string} who
 */
function at(index, name, who) {
  const i = index.get(name);
  if (i === undefined) throw new Error(`creatures: ${who} has no star "${name}"`);
  return i;
}

/**
 * Dust: a share along the lines (a fine sparkle on them), the rest inside the fills, by area.
 * @param {Float32Array} P
 * @param {Uint16Array} E
 * @param {FillDef[]} fill
 * @param {Map<string, number>} index
 * @param {string} who
 * @returns {Dust}
 */
function makeDust(P, E, fill, index, who) {
  const rand = rng(hashOf(who));
  const gauss = () => (rand() + rand() + rand() - 1.5) / 0.75;
  /** @type {{ w: number, kind: 'edge' | 'tri' | 'tube', a: number, b: number, c: number, ra: number, rb: number }[]} */
  const parts = [];
  const len = (/** @type {number} */ a, /** @type {number} */ b) => Math.hypot(P[3 * b] - P[3 * a], P[3 * b + 1] - P[3 * a + 1], P[3 * b + 2] - P[3 * a + 2]);
  let edgeTotal = 0;
  for (let e = 0; e < E.length; e += 2) {
    const w = len(E[e], E[e + 1]);
    edgeTotal += w;
    parts.push({ w, kind: 'edge', a: E[e], b: E[e + 1], c: E[e + 1], ra: 0, rb: 0 });
  }
  let fillTotal = 0;
  const fillParts = [];
  for (const f of fill) {
    if (f[0] === 'tri') {
      const [a, b, c] = [at(index, f[1], who), at(index, f[2], who), at(index, f[3], who)];
      const ux = P[3 * b] - P[3 * a];
      const uy = P[3 * b + 1] - P[3 * a + 1];
      const vx = P[3 * c] - P[3 * a];
      const vy = P[3 * c + 1] - P[3 * a + 1];
      const w = Math.abs(ux * vy - uy * vx) * 0.5;
      fillTotal += w;
      fillParts.push({ w, kind: /** @type {'tri'} */ ('tri'), a, b, c, ra: 0, rb: 0 });
    } else {
      const chain = f[1].map(n => at(index, n, who));
      const [r0, r1] = [f[2], f[3]];
      for (let i = 0; i < chain.length - 1; i++) {
        const ra = r0 + ((r1 - r0) * i) / Math.max(1, chain.length - 1);
        const rb = r0 + ((r1 - r0) * (i + 1)) / Math.max(1, chain.length - 1);
        const w = len(chain[i], chain[i + 1]) * (ra + rb);
        fillTotal += w;
        fillParts.push({ w, kind: /** @type {'tube'} */ ('tube'), a: chain[i], b: chain[i + 1], c: chain[i + 1], ra, rb });
      }
    }
  }
  // a third of the dust on the lines, two thirds in the body
  const EDGE_SHARE = fillTotal > 0 ? 0.32 : 1;
  for (const p of parts) p.w = (p.w / Math.max(edgeTotal, 1e-9)) * EDGE_SHARE;
  for (const p of fillParts) p.w = (p.w / Math.max(fillTotal, 1e-9)) * (1 - EDGE_SHARE);
  const all = parts.concat(fillParts);
  const cum = [];
  let acc = 0;
  for (const p of all) cum.push((acc += p.w));
  const N = DUST_MAX;
  const idx = new Uint16Array(N * 3);
  const bary = new Float32Array(N * 2);
  const offset = new Float32Array(N * 3);
  const mag = new Float32Array(N);
  const seed = new Float32Array(N);
  for (let k = 0; k < N; k++) {
    const r = rand() * acc;
    let j = 0;
    while (j < cum.length - 1 && cum[j] < r) j++;
    const p = all[j];
    idx[3 * k] = p.a;
    idx[3 * k + 1] = p.b;
    idx[3 * k + 2] = p.c;
    let u = 0;
    let v = 0;
    let ox = 0;
    let oy = 0;
    let oz = 0;
    if (p.kind === 'tri') {
      u = rand();
      v = rand();
      if (u + v > 1) {
        u = 1 - u;
        v = 1 - v;
      }
      oz = gauss() * 0.03;
    } else {
      u = rand();
      const dx = P[3 * p.b] - P[3 * p.a];
      const dy = P[3 * p.b + 1] - P[3 * p.a + 1];
      const l = Math.hypot(dx, dy) || 1;
      const nx = -dy / l;
      const ny = dx / l;
      if (p.kind === 'edge') {
        const s = gauss() * 0.014;
        ox = nx * s;
        oy = ny * s;
        oz = gauss() * 0.01;
      } else {
        const rr = p.ra + (p.rb - p.ra) * u;
        // a little denser toward the middle of the tube, like a body seen through
        const s = (rand() * 2 - 1) * Math.sqrt(rand()) * rr;
        ox = nx * s;
        oy = ny * s;
        oz = gauss() * rr * 0.4;
      }
    }
    bary[2 * k] = u;
    bary[2 * k + 1] = v;
    offset[3 * k] = ox;
    offset[3 * k + 1] = oy;
    offset[3 * k + 2] = oz;
    // mostly very faint, a few a touch brighter
    mag[k] = 0.12 + 0.88 * Math.pow(rand(), 3);
    seed[k] = rand();
  }
  return { count: N, idx, bary, offset, mag, seed };
}

/**
 * One figure from its definition: stars, lines, dust, joints.
 * @param {string} who
 * @param {FigureDef} def
 * @param {Map<string, number> | null} sharedIndex the first figure's index (the morph must use the same names)
 */
function figure(who, def, sharedIndex = null) {
  const index = sharedIndex || new Map();
  const n = def.stars.length;
  const points = new Float32Array(n * 3);
  const stars = new Float32Array(n);
  /** @type {string[]} */
  const nm = [];
  def.stars.forEach(([name, x, y, z, m], i) => {
    if (sharedIndex) {
      const j = at(sharedIndex, name, who);
      points.set([x, y, z], j * 3);
      stars[j] = m;
      nm[j] = name;
      return;
    }
    if (index.has(name)) throw new Error(`creatures: ${who} has two stars "${name}"`);
    index.set(name, i);
    points.set([x, y, z], i * 3);
    stars[i] = m;
    nm[i] = name;
  });
  if (sharedIndex && n !== sharedIndex.size) throw new Error(`creatures: ${who}'s morph must have the same stars`);
  /** @type {number[]} */
  const e = [];
  const seen = new Set();
  for (const chain of def.lines) {
    for (let i = 0; i < chain.length - 1; i++) {
      const a = at(index, chain[i], who);
      const b = at(index, chain[i + 1], who);
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (a === b || seen.has(key)) throw new Error(`creatures: ${who} draws ${chain[i]}-${chain[i + 1]} twice`);
      seen.add(key);
      e.push(a, b);
    }
  }
  const edges = new Uint16Array(e);
  const dust = makeDust(points, edges, def.fill, index, who);
  /** @type {Joint[]} */
  const joints = def.joints.map(j => {
    const pts = j.points.map(p => (typeof p === 'string' ? [p, 1, 0] : p));
    const pivot = typeof j.pivot === 'string' ? Array.from(points.subarray(at(index, j.pivot, who) * 3, at(index, j.pivot, who) * 3 + 3)) : (j.pivot || [0, 0, 0]);
    const l = Math.hypot(j.axis[0], j.axis[1], j.axis[2]) || 1;
    return Object.freeze({
      name: j.name,
      kind: j.kind || 'turn',
      pivot: Object.freeze([pivot[0], pivot[1], pivot[2] ?? 0]),
      axis: Object.freeze([j.axis[0] / l, j.axis[1] / l, j.axis[2] / l]),
      amp: j.amp,
      freq: j.freq,
      phase: j.phase ?? 0,
      stage: /** @type {-1 | 0 | 1} */ (j.stage ?? -1),
      points: new Uint16Array(pts.map(p => at(index, /** @type {string} */ (p[0]), who))),
      weights: new Float32Array(pts.map(p => /** @type {number} */ (p[1] ?? 1))),
      lags: new Float32Array(pts.map(p => /** @type {number} */ (p[2] ?? 0))),
    });
  });
  return { index, points, stars, edges, dust, joints, names: nm };
}

/**
 * @param {{ id: string, name: string, nameZh: string, figure: FigureDef,
 *   morph?: { name: string, nameZh: string, figure: FigureDef } }} def
 * @returns {Creature}
 */
function creature(def) {
  const a = figure(def.id, def.figure);
  const b = def.morph ? figure(`${def.id}:morph`, def.morph.figure, a.index) : null;
  // with a morph, the first figure's joints fade out as it turns and the morph's fade in
  const joints = b
    ? [...a.joints.map(j => Object.freeze({ ...j, stage: /** @type {0} */ (0) })), ...b.joints.map(j => Object.freeze({ ...j, stage: /** @type {1} */ (1) }))]
    : a.joints;
  return Object.freeze({
    id: def.id,
    name: def.name,
    nameZh: def.nameZh,
    count: a.stars.length,
    names: Object.freeze(a.names),
    points: a.points,
    stars: a.stars,
    edges: a.edges,
    joints: Object.freeze(joints),
    dust: a.dust,
    morph: b ? Object.freeze({ name: /** @type {any} */ (def.morph).name, nameZh: /** @type {any} */ (def.morph).nameZh, points: b.points, stars: b.stars, edges: b.edges, dust: b.dust, names: Object.freeze(b.names) }) : null,
  });
}

// ------------------------------------------------------- Kun -> Peng (about) ---
// 鲲鹏, Zhuangzi's 逍遥游: in the northern dark there is a fish called Kun, vast beyond
// measure; it turns into a bird called Peng, whose wings are like clouds hung from the sky.
// The fish is a carp drawn side on: a deep body, a tall rayed dorsal fin, three belly fins
// and a forked tail. The bird is seen from below in a glide: head up the page and turned in
// profile, broad wings spread across the whole frame and ending in five primary feathers
// each, a short wedge of a tail.
//
// They share their stars, so the names are the fish's. As it turns, the fish stands on its
// tail: the head stays the head (snout -> beak, gill cover -> neck), the back opens into the
// left wing and the belly into the right (a0..a5 and b0..b5 run shoulder to hip), the dorsal
// fin's rays (af*, an*) and the belly fins (bf*, bn*) spread into the primaries, and the
// forked tail closes into the bird's fan.

/**
 * A figure's stars turned about the origin (degrees, anticlockwise), then moved.
 * @param {StarDef[]} stars
 * @param {number} deg
 * @param {number} [dx]
 * @param {number} [dy]
 * @returns {StarDef[]}
 */
function tilted(stars, deg, dx = 0, dy = 0) {
  const c = Math.cos((deg * Math.PI) / 180);
  const s = Math.sin((deg * Math.PI) / 180);
  const r = (/** @type {number} */ v) => Math.round(v * 1000) / 1000;
  return stars.map(([name, x, y, z, m]) => [name, r(x * c - y * s + dx), r(x * s + y * c + dy), z, m]);
}

/** The fish rises as it swims (degrees); the bird banks in its glide. */
const KUN_RISE = 20;
const PENG_BANK = -10;

/** The bird's right wing, shoulder to hip; the left is its mirror. [suffix, x, y, magnitude] */
const PENG_WING = /** @type {[string, number, number, number][]} */ ([
  ['0', 0.1, 0.03, 0.25],
  ['1', 0.36, 0.15, 0.25],
  ['2', 0.62, 0.24, 0.4],
  ['f1', 0.93, 0.52, 0.85],
  ['n1', 0.8, 0.31, 0.18],
  ['f2', 1.04, 0.4, 0.5],
  ['n2', 0.84, 0.22, 0.18],
  ['f3', 1.08, 0.25, 0.55],
  ['n3', 0.85, 0.12, 0.18],
  ['f4', 1.06, 0.09, 0.45],
  ['n4', 0.82, 0.02, 0.18],
  ['f5', 0.98, -0.07, 0.4],
  ['3', 0.72, -0.15, 0.22],
  ['4', 0.42, -0.32, 0.25],
  ['5', 0.1, -0.27, 0.25],
]);

/** One wing's feathers swing about the shoulder, the tips most and last. @param {string} s */
const wingFlex = s => /** @type {[string, number, number][]} */ ([
  [`${s}1`, 0.25, 0], [`${s}2`, 0.5, 0.15], [`${s}n1`, 0.8, 0.3], [`${s}n2`, 0.8, 0.3], [`${s}n3`, 0.8, 0.3], [`${s}n4`, 0.8, 0.3],
  [`${s}f1`, 1, 0.5], [`${s}f2`, 1, 0.5], [`${s}f3`, 1, 0.5], [`${s}f4`, 1, 0.5], [`${s}f5`, 1, 0.5], [`${s}3`, 0.7, 0.3], [`${s}4`, 0.35, 0.1],
]);

const KUN = {
  stars: tilted(/** @type {StarDef[]} */ ([
    // the head
    ['snout', 0.98, 0.03, 0, 0.5],
    ['brow', 0.92, 0.15, 0, 0.2],
    ['crown', 0.78, 0.27, 0, 0.3],
    ['chin', 0.86, -0.14, 0, 0.25],
    ['eye', 0.74, 0.09, 0.03, 0.95],
    ['gillU', 0.52, 0.15, 0.02, 0.2],
    ['gillL', 0.52, -0.12, 0.02, 0.2],
    // the back, with the dorsal fin standing on it: its edge (af*) over its foot (an*)
    ['a0', 0.6, 0.36, 0, 0.3],
    ['a1', 0.4, 0.42, 0, 0.25],
    ['a2', 0.2, 0.44, 0, 0.35],
    ['af1', 0.12, 0.72, 0, 0.85],
    ['af2', -0.03, 0.69, 0, 0.3],
    ['af3', -0.18, 0.61, 0, 0.3],
    ['af4', -0.32, 0.52, 0, 0.3],
    ['af5', -0.44, 0.42, 0, 0.3],
    ['an1', 0.06, 0.43, 0, 0.15],
    ['an2', -0.08, 0.4, 0, 0.15],
    ['an3', -0.22, 0.36, 0, 0.15],
    ['an4', -0.35, 0.31, 0, 0.15],
    ['a3', -0.47, 0.25, 0, 0.3],
    ['a4', -0.6, 0.17, 0, 0.2],
    ['a5', -0.72, 0.1, 0, 0.3],
    // the belly, with the pectoral, pelvic and anal fins hanging from it
    ['b0', 0.62, -0.29, 0, 0.3],
    ['b1', 0.42, -0.37, 0, 0.25],
    ['b2', 0.24, -0.4, 0, 0.3],
    ['bf1', -0.03, -0.7, 0.05, 0.6],
    ['bn1', 0.1, -0.41, 0, 0.2],
    ['bf2', 0.0, -0.4, 0, 0.15],
    ['bn2', -0.1, -0.38, 0, 0.2],
    ['bf3', -0.33, -0.51, 0.05, 0.45],
    ['bn3', -0.26, -0.33, 0, 0.2],
    ['bf4', -0.34, -0.3, 0, 0.15],
    ['bn4', -0.42, -0.26, 0, 0.2],
    ['bf5', -0.63, -0.33, 0.05, 0.4],
    ['b3', -0.56, -0.17, 0, 0.25],
    ['b4', -0.64, -0.13, 0, 0.2],
    ['b5', -0.72, -0.09, 0, 0.3],
    // the forked tail
    ['tailU', -1.02, 0.46, 0, 0.7],
    ['tailV', -0.92, 0.2, 0, 0.2],
    ['tailM', -0.86, 0.0, 0, 0.3],
    ['tailW', -0.92, -0.2, 0, 0.2],
    ['tailL', -1.02, -0.44, 0, 0.6],
  ]), KUN_RISE, 0.1, 0.04),
  lines: [
    // the outline, from the snout over the back, round the tail and home along the belly
    ['snout', 'brow', 'crown', 'a0', 'a1', 'a2', 'an1', 'an2', 'an3', 'an4', 'a3', 'a4', 'a5', 'tailU', 'tailV', 'tailM', 'tailW', 'tailL', 'b5', 'b4', 'b3', 'bn4', 'bf4', 'bn3', 'bn2', 'bf2', 'bn1', 'b2', 'b1', 'b0', 'chin', 'snout'],
    // the gill cover
    ['a0', 'gillU', 'gillL', 'b0'],
    // the dorsal fin and its rays
    ['a2', 'af1', 'af2', 'af3', 'af4', 'af5', 'a3'],
    ['an1', 'af2'], ['an2', 'af3'], ['an3', 'af4'], ['an4', 'af5'],
    // the belly fins
    ['b2', 'bf1', 'bn1'],
    ['bn2', 'bf3', 'bn3'],
    ['bn4', 'bf5', 'b3'],
  ],
  fill: /** @type {FillDef[]} */ ([
    ...strip(['snout', 'brow', 'crown', 'a0', 'a1', 'a2', 'an1', 'an2', 'an3', 'an4', 'a3', 'a4', 'a5'], ['chin', 'b0', 'b1', 'b2', 'bn1', 'bf2', 'bn2', 'bn3', 'bf4', 'bn4', 'b3', 'b4', 'b5']),
    ...strip(['a2', 'af1', 'af2', 'af3', 'af4', 'af5'], ['an1', 'an2', 'an3', 'an4', 'a3']),
    ...strip(['a5', 'tailU', 'tailV', 'tailM'], ['b5', 'tailL', 'tailW', 'tailM']),
    ['tri', 'b2', 'bf1', 'bn1'], ['tri', 'bn2', 'bf3', 'bn3'], ['tri', 'bn4', 'bf5', 'b3'],
  ]),
  joints: /** @type {JointDef[]} */ ([
    // the tail flukes beat up and down, slow as a whale's
    { name: 'flukes', pivot: 'a4', axis: [0, 0, 1], amp: 0.12, freq: 0.2, points: [['tailU', 1, 0.5], ['tailV', 1, 0.45], ['tailM', 1, 0.4], ['tailW', 1, 0.45], ['tailL', 1, 0.5], ['a5', 0.5, 0.2], ['b5', 0.5, 0.2]] },
    { name: 'fin', pivot: 'b2', axis: [0, 0, 1], amp: 0.14, freq: 0.2, phase: 1.1, points: ['bf1'] },
    { name: 'sail', kind: 'shift', axis: [1, 0.4, 0], amp: 0.02, freq: 0.12, phase: 0.4, points: [['af1', 1, 0], ['af2', 1, 0.3], ['af3', 1, 0.6], ['af4', 1, 0.9], ['af5', 0.7, 1.2]] },
  ]),
};

const PENG = {
  stars: tilted(/** @type {StarDef[]} */ ([
    // the head in profile: a hooked beak, the eye, the neck down to the shoulders
    ['snout', 0.29, 0.14, 0, 0.55],
    ['brow', 0.18, 0.3, 0, 0.25],
    ['crown', 0.0, 0.34, 0, 0.3],
    ['chin', 0.15, 0.19, 0, 0.2],
    ['eye', 0.06, 0.26, 0.03, 0.9],
    ['gillU', -0.11, 0.2, 0, 0.25],
    ['gillL', 0.1, 0.1, 0, 0.2],
    ...PENG_WING.map(([s, x, y, m]) => /** @type {StarDef} */ ([`a${s}`, -x, y, 0, m])),
    ...PENG_WING.map(([s, x, y, m]) => /** @type {StarDef} */ ([`b${s}`, x, y, 0, m])),
    // the tail, a short wedge
    ['tailU', -0.2, -0.41, 0, 0.35],
    ['tailV', -0.11, -0.46, 0, 0.25],
    ['tailM', 0.0, -0.48, 0, 0.5],
    ['tailW', 0.11, -0.46, 0, 0.25],
    ['tailL', 0.2, -0.41, 0, 0.35],
  ]), PENG_BANK, -0.03, -0.08),
  lines: [
    // one outline: the head, the right wing out and home, the tail, the left wing
    ['a0', 'gillU', 'crown', 'brow', 'snout', 'chin', 'gillL', 'b0'],
    ['b0', 'b1', 'b2', 'bf1', 'bn1', 'bf2', 'bn2', 'bf3', 'bn3', 'bf4', 'bn4', 'bf5', 'b3', 'b4', 'b5'],
    ['b5', 'tailL', 'tailW', 'tailM', 'tailV', 'tailU', 'a5'],
    ['a5', 'a4', 'a3', 'af5', 'an4', 'af4', 'an3', 'af3', 'an2', 'af2', 'an1', 'af1', 'a2', 'a1', 'a0'],
  ],
  fill: /** @type {FillDef[]} */ ([
    ...strip(['a0', 'gillU', 'crown', 'brow', 'snout'], ['b0', 'gillL', 'chin', 'snout']),
    ...strip(['a0', 'a5'], ['b0', 'b5']),
    ...strip(['a5', 'tailU', 'tailV', 'tailM'], ['b5', 'tailL', 'tailW', 'tailM']),
    ...['a', 'b'].flatMap(s => /** @type {FillDef[]} */ ([
      ...strip([`${s}0`, `${s}1`, `${s}2`, `${s}n1`, `${s}n2`], [`${s}5`, `${s}4`, `${s}3`, `${s}n4`, `${s}n3`]),
      ['tri', `${s}2`, `${s}f1`, `${s}n1`], ['tri', `${s}n1`, `${s}f2`, `${s}n2`], ['tri', `${s}n2`, `${s}f3`, `${s}n3`],
      ['tri', `${s}n3`, `${s}f4`, `${s}n4`], ['tri', `${s}n4`, `${s}f5`, `${s}3`],
    ])),
  ]),
  joints: /** @type {JointDef[]} */ ([
    // a slow flex of both wings in the glide, the primaries trailing
    { name: 'wing-left', pivot: 'a0', axis: [0, 0, -1], amp: 0.07, freq: 0.13, points: wingFlex('a') },
    { name: 'wing-right', pivot: 'b0', axis: [0, 0, 1], amp: 0.07, freq: 0.13, points: wingFlex('b') },
    { name: 'tail', pivot: 'a5', axis: [0, 0, 1], amp: 0.07, freq: 0.08, phase: 0.8, points: ['tailU', 'tailV', 'tailM', 'tailW', 'tailL'] },
    { name: 'head', pivot: 'gillL', axis: [0, 0, 1], amp: 0.05, freq: 0.07, phase: 2.0, points: ['snout', 'brow', 'crown', 'chin', 'eye', ['gillU', 0.5], ['gillL', 0.5]] },
  ]),
};

// ------------------------------------------------- Azure Dragon (projects) ---
// 青龙: a long body with mass (a back line and a belly line, kept narrow so they never fold
// over each other) swimming level through the sky in a lying S: down from the raised head,
// up over a crest, down again, the tail flicking up into a tuft. The head is raised, a long
// snout with the jaws open, two horns swept back, one whisker; four legs bent at the elbow
// reach out below the body, none inside a loop. A slow wave runs from its head to its tail.

const DRAGON_N = 9;
const DRAGON_BACK = names('d', DRAGON_N);
const DRAGON_BELLY = names('v', DRAGON_N);
/** The body: back d0.., belly v0.., the tail tip where they meet. */
const DRAGON_BODY = ribbon(
  ['d', 'v', 'tailTip'],
  [[0.62, 0.27, 0], [0.5, 0.02, 0.03], [0.32, -0.18, 0.05], [0.1, -0.25, 0.04], [-0.11, -0.12, 0], [-0.28, 0.08, -0.03], [-0.47, 0.19, -0.04], [-0.66, 0.11, -0.02], [-0.8, -0.03, 0], [-0.92, 0.03, 0]],
  [0.06, 0.065, 0.068, 0.068, 0.066, 0.062, 0.056, 0.048, 0.038],
  (i, side) => (i === DRAGON_N ? 0.5 : i === 6 && side === 0 ? 0.5 : i === 3 && side === 1 ? 0.45 : 0.18),
);

const DRAGON = {
  stars: /** @type {StarDef[]} */ ([
    ...DRAGON_BODY,
    // the head: a long snout, the jaws open
    ['nape', 0.57, 0.44, 0, 0.25],
    ['poll', 0.67, 0.53, 0, 0.25],
    ['brow', 0.8, 0.55, 0, 0.3],
    ['nose', 1.04, 0.52, 0, 0.55],
    ['lip', 1.02, 0.43, 0, 0.25],
    ['gape', 0.84, 0.4, 0, 0.2],
    ['jawTip', 0.98, 0.29, 0, 0.4],
    ['eye', 0.8, 0.48, 0.03, 0.95],
    // two horns swept back, one whisker trailing from the lip
    ['hornA', 0.42, 0.75, 0, 0.6],
    ['hornB', 0.47, 0.62, -0.03, 0.35],
    ['whisker', 1.09, 0.33, 0, 0.3],
    // legs: elbow and claw, all below the body
    ['fnE', 0.66, -0.18, 0.12, 0.2],
    ['fnC', 0.8, -0.21, 0.12, 0.4],
    ['ffE', 0.38, -0.44, -0.1, 0.2],
    ['ffC', 0.52, -0.5, -0.1, 0.3],
    ['hnE', -0.44, -0.07, 0.12, 0.2],
    ['hnC', -0.32, -0.14, 0.12, 0.4],
    ['hfE', -0.62, -0.13, -0.1, 0.2],
    ['hfC', -0.5, -0.21, -0.1, 0.3],
    // the tail's tuft
    ['tuftA', -1.02, 0.16, 0, 0.3],
    ['tuftB', -1.05, -0.05, 0, 0.25],
  ]),
  lines: [
    ['jawTip', 'gape', 'lip', 'nose', 'brow', 'poll', 'nape', ...DRAGON_BACK, 'tailTip'],
    ['jawTip', ...DRAGON_BELLY, 'tailTip'],
    ['brow', 'eye'],
    ['poll', 'hornA'],
    ['poll', 'hornB'],
    ['lip', 'whisker'],
    ['v1', 'fnE', 'fnC'],
    ['v2', 'ffE', 'ffC'],
    ['v6', 'hnE', 'hnC'],
    ['v7', 'hfE', 'hfC'],
    ['tuftA', 'tailTip', 'tuftB'],
  ],
  fill: /** @type {FillDef[]} */ ([
    ['tri', 'nape', 'poll', 'd0'], ['tri', 'poll', 'brow', 'd0'], ['tri', 'brow', 'gape', 'd0'], ['tri', 'brow', 'nose', 'gape'], ['tri', 'nose', 'lip', 'gape'],
    ['tri', 'gape', 'v0', 'd0'], ['tri', 'gape', 'jawTip', 'v0'],
    ...strip([...DRAGON_BACK, 'tailTip'], [...DRAGON_BELLY, 'tailTip']),
    ['tube', ['v1', 'fnE', 'fnC'], 0.035, 0.015], ['tube', ['v2', 'ffE', 'ffC'], 0.035, 0.015],
    ['tube', ['v6', 'hnE', 'hnC'], 0.035, 0.015], ['tube', ['v7', 'hfE', 'hfC'], 0.035, 0.015],
  ]),
  joints: /** @type {JointDef[]} */ ([
    { name: 'claws', kind: 'shift', axis: [0.3, 1, 0], amp: 0.022, freq: 0.14, points: [['fnC', 1, 0], ['ffC', 1, 2.1], ['hnC', 1, 3.6], ['hfC', 1, 5.4]] },
    // a wave runs from the head to the tail: everything attached to a station moves with it
    {
      name: 'undulate', kind: 'shift', axis: [0.2, 1, 0.35], amp: 0.045, freq: 0.12,
      points: [
        ...DRAGON_BACK.flatMap((d, i) => /** @type {[string, number, number][]} */ ([[d, 0.5 + 0.6 * (i / DRAGON_N), i * 0.85], [`v${i}`, 0.5 + 0.6 * (i / DRAGON_N), i * 0.85]])),
        ...['tailTip', 'tuftA', 'tuftB'].map(n => /** @type {[string, number, number]} */ ([n, 1.15, DRAGON_N * 0.85])),
        ...['nape', 'poll', 'brow', 'nose', 'lip', 'gape', 'jawTip', 'eye', 'hornA', 'hornB', 'whisker'].map(n => /** @type {[string, number, number]} */ ([n, 0.45, -0.3])),
        ...['fnE', 'fnC'].map(n => /** @type {[string, number, number]} */ ([n, 0.58, 0.85])),
        ...['ffE', 'ffC'].map(n => /** @type {[string, number, number]} */ ([n, 0.65, 1.7])),
        ...['hnE', 'hnC'].map(n => /** @type {[string, number, number]} */ ([n, 0.92, 5.1])),
        ...['hfE', 'hfC'].map(n => /** @type {[string, number, number]} */ ([n, 0.97, 5.95])),
      ],
    },
  ]),
};

// ----------------------------------------------- Black Tortoise (research) ---
// 玄武: a tortoise with a snake wound round it. The tortoise walks right on short sturdy
// legs under a high domed shell, a six-sided plate at its middle, its head stretched up and
// forward on its neck. The snake winds round the shell: its tail trails off behind the hind
// leg, its body crosses the back of the dome, rears up off the top and arches over the
// shell, and its wedge of a head comes down in front, facing the tortoise's, tongue forked.

const TORTOISE = {
  stars: /** @type {StarDef[]} */ ([
    // the shell: the dome's outline, the belly plate
    ['rimB', -0.78, -0.08, 0, 0.3],
    ['dome1', -0.74, 0.12, 0, 0.2],
    ['dome2', -0.62, 0.29, 0, 0.35],
    ['dome3', -0.43, 0.41, 0, 0.25],
    ['dome4', -0.22, 0.45, 0, 0.5],
    ['dome5', -0.02, 0.41, 0, 0.25],
    ['dome6', 0.15, 0.29, 0, 0.25],
    ['collar', 0.25, 0.15, 0, 0.2],
    ['rimF', 0.29, 0.02, 0, 0.3],
    ['plasF', 0.2, -0.1, 0, 0.3],
    ['plasF1', 0.0, -0.13, 0, 0.15],
    ['plasB1', -0.46, -0.14, 0, 0.15],
    ['plasB', -0.66, -0.12, 0, 0.2],
    // the six-sided plate
    ['hexT', -0.24, 0.32, 0.03, 0.4],
    ['hexUR', -0.09, 0.235, 0.03, 0.2],
    ['hexLR', -0.09, 0.065, 0.03, 0.2],
    ['hexB', -0.24, -0.02, 0.03, 0.2],
    ['hexLL', -0.39, 0.065, 0.03, 0.2],
    ['hexUL', -0.39, 0.235, 0.03, 0.2],
    // the neck stretched up and forward, the head looking up at the snake
    ['crown', 0.42, 0.37, 0, 0.3],
    ['snout', 0.62, 0.5, 0, 0.4],
    ['chin', 0.57, 0.32, 0, 0.2],
    ['eye', 0.51, 0.4, 0.03, 0.85],
    // short sturdy legs
    ['fHeel', 0.06, -0.37, 0.05, 0.25],
    ['fToe', 0.28, -0.38, 0.05, 0.4],
    ['hHeel', -0.76, -0.37, 0.05, 0.25],
    ['hToe', -0.54, -0.38, 0.05, 0.4],
    // the snake: its tail behind the hind leg, its body across the back of the dome
    ['snT0', -1.0, -0.3, 0.1, 0.2],
    ['snT1', -0.9, -0.15, 0.1, 0.2],
    ['snB1', -0.66, 0.02, 0.12, 0.3],
    ['snB2', -0.52, 0.2, 0.12, 0.3],
    // off the top of the dome it rears up and arches over the shell
    ['sn1', -0.36, 0.62, 0.1, 0.25],
    ['sn2', -0.1, 0.8, 0.1, 0.3],
    ['sn3', 0.2, 0.85, 0.1, 0.25],
    // its head, a wedge, coming down in front of the tortoise's, a forked tongue between them
    ['snCrown', 0.46, 0.84, 0.1, 0.3],
    ['snJaw', 0.4, 0.71, 0.1, 0.25],
    ['snSnout', 0.6, 0.69, 0.1, 0.4],
    ['snEye', 0.47, 0.78, 0.12, 0.8],
    ['tA', 0.67, 0.61, 0.1, 0.2],
    ['tB', 0.61, 0.6, 0.1, 0.2],
  ]),
  lines: [
    ['rimB', 'dome1', 'dome2', 'dome3', 'dome4', 'dome5', 'dome6', 'collar', 'rimF', 'plasF', 'plasF1', 'plasB1', 'plasB', 'rimB'],
    ['hexT', 'hexUR', 'hexLR', 'hexB', 'hexLL', 'hexUL', 'hexT'],
    ['hexT', 'dome4'],
    ['hexLR', 'dome6'],
    ['collar', 'crown', 'snout', 'chin', 'rimF'],
    ['crown', 'eye'],
    ['plasF1', 'fHeel', 'fToe', 'plasF'],
    ['plasB', 'hHeel', 'hToe', 'plasB1'],
    // the snake, tail to head
    ['snT0', 'snT1', 'snB1', 'snB2', 'dome3', 'sn1', 'sn2', 'sn3', 'snCrown', 'snSnout', 'snJaw', 'sn3'],
    ['snCrown', 'snEye'],
    ['snSnout', 'tA'],
    ['snSnout', 'tB'],
  ],
  fill: /** @type {FillDef[]} */ ([
    ...strip(['hexB'], ['rimB', 'dome1', 'dome2', 'dome3', 'dome4', 'dome5', 'dome6', 'collar', 'rimF', 'plasF', 'plasF1', 'plasB1', 'plasB', 'rimB']),
    ...strip(['collar', 'crown', 'snout'], ['rimF', 'chin', 'snout']),
    ['tri', 'plasF1', 'fHeel', 'fToe'], ['tri', 'plasF1', 'fToe', 'plasF'], ['tri', 'plasB', 'hHeel', 'hToe'], ['tri', 'plasB', 'hToe', 'plasB1'],
    ['tube', ['snT0', 'snT1', 'snB1', 'snB2', 'dome3'], 0.012, 0.035],
    ['tube', ['dome3', 'sn1', 'sn2', 'sn3'], 0.04, 0.035],
    ['tri', 'sn3', 'snCrown', 'snJaw'], ['tri', 'snCrown', 'snSnout', 'snJaw'],
  ]),
  joints: /** @type {JointDef[]} */ ([
    { name: 'snake-head', pivot: 'sn3', axis: [0, 0, 1], amp: 0.06, freq: 0.13, phase: 0.6, points: ['snCrown', 'snSnout', 'snJaw', 'snEye', 'tA', 'tB'] },
    // the coil slides: a slow wave runs along the snake where it is free of the shell
    { name: 'slither', kind: 'shift', axis: [0.2, 1, 0], amp: 0.02, freq: 0.11, points: [['snT0', 1, 0], ['snT1', 0.7, 0.8], ['sn1', 0.4, 3.2], ['sn2', 0.8, 4.0], ['sn3', 1, 4.8]] },
    { name: 'head', pivot: 'rimF', axis: [0, 0, 1], amp: 0.05, freq: 0.1, phase: 2.0, points: ['crown', 'snout', 'chin', 'eye'] },
    { name: 'tongue', kind: 'shift', axis: [1, -0.6, 0], amp: 0.015, freq: 0.3, points: [['tA', 1, 0], ['tB', 1, 0.4]] },
    { name: 'paddle', kind: 'shift', axis: [1, 0.2, 0], amp: 0.02, freq: 0.09, points: [['fToe', 1, 0], ['fHeel', 0.7, 0.2], ['hToe', 1, Math.PI], ['hHeel', 0.7, Math.PI + 0.2]] },
  ]),
};

// ------------------------------------------------------ Vermilion Bird (art) ---
// 朱雀: a phoenix side on, flying up to the right: a long crest swept back off its head, a
// neck into a closed, teardrop body (round breast, narrow rump), one wing raised behind it
// (a curved leading edge to the wrist and out to the tip, then a trailing edge scalloped
// into three feather tips), and three long plumes streaming from the rump in S-sweeps, each
// curling up at its end.

/** The tail plumes: points from the rump outward (the last is the tip), then the curl back over it. */
const PLUME = {
  a: { path: [[-0.1, 0.06], [-0.3, 0.16], [-0.52, 0.16], [-0.72, 0.06], [-0.88, 0.0]], curl: [[-0.97, 0.07], [-0.92, 0.15]] },
  b: { path: [[-0.08, -0.1], [-0.28, -0.12], [-0.46, -0.22], [-0.64, -0.3], [-0.82, -0.3]], curl: [[-0.9, -0.22], [-0.84, -0.15]] },
  c: { path: [[-0.02, -0.2], [-0.14, -0.36], [-0.3, -0.48], [-0.48, -0.58], [-0.66, -0.6]], curl: [[-0.75, -0.53], [-0.7, -0.45]] },
};
const PLUME_STARS = Object.entries(PLUME).flatMap(([k, { path, curl }]) => /** @type {StarDef[]} */ ([
  ...path.map(([x, y], i) => /** @type {StarDef} */ ([`p${k}${i}`, x, y, -0.02 * i, i === 4 ? 0.6 : 0.15])),
  ...curl.map(([x, y], i) => /** @type {StarDef} */ ([`p${k}${5 + i}`, x, y, -0.09, i === 1 ? 0.25 : 0.2])),
]));
const PLUME_NAMES = Object.keys(PLUME).map(k => [0, 1, 2, 3, 4, 5, 6].map(i => `p${k}${i}`));

const PHOENIX = {
  stars: /** @type {StarDef[]} */ ([
    ['beak', 1.0, 0.65, 0, 0.4],
    ['eye', 0.83, 0.69, 0.03, 0.9],
    ['crown', 0.77, 0.79, 0, 0.25],
    ['throat', 0.82, 0.55, 0, 0.2],
    ['nape', 0.67, 0.66, 0, 0.2],
    ['crest0', 0.62, 0.93, 0, 0.3],
    ['crest1', 0.42, 0.99, 0, 0.55],
    // the body: a closed teardrop, round at the breast, narrow at the rump
    ['foreneck', 0.73, 0.4, 0, 0.2],
    ['breast', 0.69, 0.15, 0, 0.95],
    ['belly', 0.45, -0.07, 0, 0.25],
    ['rump', 0.12, -0.03, 0, 0.3],
    ['back', 0.31, 0.25, 0.02, 0.2],
    ['shoulder', 0.55, 0.39, 0.02, 0.25],
    // the wing: a curved leading edge to the wrist and the tip, then the trailing edge
    // scalloped into feather tips with notches between them
    ['wl1', 0.5, 0.62, 0.06, 0.25],
    ['wrist', 0.3, 0.82, 0.08, 0.3],
    ['wtip', -0.06, 0.98, 0.1, 0.8],
    ['wn1', 0.02, 0.8, 0.09, 0.15],
    ['wf2', -0.26, 0.76, 0.08, 0.35],
    ['wn2', -0.02, 0.6, 0.07, 0.15],
    ['wf3', -0.22, 0.5, 0.05, 0.3],
    ...PLUME_STARS,
  ]),
  lines: [
    ['beak', 'crown', 'crest0', 'crest1'],
    ['crown', 'eye'],
    ['crown', 'nape', 'shoulder'],
    ['beak', 'throat', 'foreneck', 'breast', 'belly', 'rump', 'back', 'shoulder'],
    ['shoulder', 'wl1', 'wrist', 'wtip', 'wn1', 'wf2', 'wn2', 'wf3', 'back'],
    ...PLUME_NAMES.map(n => ['rump', ...n]),
  ],
  fill: /** @type {FillDef[]} */ ([
    ['tri', 'beak', 'crown', 'throat'], ['tri', 'crown', 'nape', 'throat'], ['tri', 'nape', 'foreneck', 'throat'],
    ['tri', 'nape', 'shoulder', 'foreneck'], ['tri', 'shoulder', 'breast', 'foreneck'], ['tri', 'shoulder', 'back', 'breast'],
    ['tri', 'back', 'belly', 'breast'], ['tri', 'back', 'rump', 'belly'],
    ['tri', 'shoulder', 'wl1', 'back'], ['tri', 'wl1', 'wrist', 'wn1'], ['tri', 'wl1', 'wn1', 'wn2'], ['tri', 'wl1', 'wn2', 'back'],
    ['tri', 'wrist', 'wtip', 'wn1'], ['tri', 'wn1', 'wf2', 'wn2'], ['tri', 'wn2', 'wf3', 'back'],
    ...PLUME_NAMES.map(n => /** @type {FillDef} */ (['tube', ['rump', ...n.slice(0, 5)], 0.05, 0.018])),
    ['tube', ['crown', 'crest0', 'crest1'], 0.03, 0.012],
  ]),
  joints: /** @type {JointDef[]} */ ([
    { name: 'crest', pivot: 'crown', axis: [0, 0, 1], amp: 0.1, freq: 0.15, phase: 1.4, points: [['crest0', 0.6], ['crest1', 1, 0.4]] },
    // slow beats: the wing turns about the shoulder, the primaries trailing
    { name: 'wing', pivot: 'shoulder', axis: [0.6, 0, 1], amp: 0.2, freq: 0.14, points: [['wl1', 0.6], ['wrist', 0.9, 0.1], ['wtip', 1, 0.3], ['wn1', 0.85, 0.25], ['wf2', 0.95, 0.35], ['wn2', 0.7, 0.2], ['wf3', 0.7, 0.25]] },
    { name: 'plumes', pivot: 'rump', axis: [0, 0, 1], amp: 0.06, freq: 0.12, phase: 0.4, points: PLUME_NAMES.flatMap((n, j) => n.map((name, i) => /** @type {[string, number, number]} */ ([name, 0.4 + 0.12 * Math.min(i, 4), Math.min(i, 4) * 0.36 + j * 0.7]))) },
    { name: 'neck', pivot: 'foreneck', axis: [0, 0, 1], amp: 0.04, freq: 0.07, phase: 2.2, points: ['beak', 'eye', 'crown', 'crest0', 'crest1', 'throat', 'nape'] },
  ]),
};

// ------------------------------------------------- Nine-tailed Fox (fun) ---
// 九尾狐: a fox standing alert, ears up, its nine bushy tails rising behind it in a fan,
// each bowed like a brush stroke and flicking at the tip.

const TAIL_ROOT = [-0.22, 0.06];
const FOX_TAILS = Array.from({ length: 9 }, (_, j) => {
  const th = ((62 + j * 16.5) * Math.PI) / 180;
  const L = 0.64 + 0.1 * Math.sin((Math.PI * j) / 8);
  const c = Math.cos(th);
  const s = Math.sin(th);
  // each tail bows clockwise at the middle and its tip flicks back the other way
  const mid = [TAIL_ROOT[0] + c * L * 0.52 + s * 0.15, TAIL_ROOT[1] + s * L * 0.52 - c * 0.15, (j - 4) * 0.035];
  const tip = [TAIL_ROOT[0] + c * L - s * 0.05, TAIL_ROOT[1] + s * L + c * 0.05, (j - 4) * 0.05];
  return [/** @type {StarDef} */ ([`tm${j}`, mid[0], mid[1], mid[2], 0.15]), /** @type {StarDef} */ ([`tt${j}`, tip[0], tip[1], tip[2], j === 4 ? 0.85 : 0.45])];
});

const FOX = {
  stars: /** @type {StarDef[]} */ ([
    ['nose', 0.98, -0.02, 0, 0.45],
    ['muzzle', 0.86, 0.07, 0, 0.2],
    ['brow', 0.76, 0.17, 0, 0.25],
    ['ear1', 0.74, 0.46, 0, 0.5],
    ['earBase', 0.66, 0.21, 0, 0.2],
    ['ear2', 0.6, 0.43, -0.04, 0.35],
    ['nape', 0.54, 0.17, 0, 0.2],
    ['eye', 0.8, 0.1, 0.03, 0.9],
    ['jaw', 0.82, -0.1, 0, 0.2],
    ['throat', 0.64, -0.15, 0, 0.2],
    ['chest', 0.5, -0.32, 0, 0.4],
    ['back', 0.16, 0.08, 0, 0.25],
    ['rump', -0.2, 0.06, 0, 0.6],
    ['belly', 0.12, -0.28, 0, 0.2],
    ['haunch', -0.1, -0.18, 0, 0.2],
    ['fnE', 0.5, -0.5, 0.06, 0.2],
    ['fnP', 0.57, -0.72, 0.06, 0.35],
    ['ffE', 0.38, -0.48, -0.06, 0.18],
    ['ffP', 0.36, -0.72, -0.06, 0.3],
    ['hnH', -0.24, -0.48, 0.06, 0.2],
    ['hnP', -0.14, -0.72, 0.06, 0.35],
    ['hfH', -0.06, -0.47, -0.06, 0.18],
    ['hfP', 0.04, -0.72, -0.06, 0.3],
    ...FOX_TAILS.flat(),
  ]),
  lines: [
    ['nose', 'muzzle', 'brow', 'ear1', 'earBase', 'ear2', 'nape', 'back', 'rump'],
    ['nose', 'jaw', 'throat', 'chest', 'belly', 'haunch', 'rump'],
    ['brow', 'eye'],
    ['chest', 'fnE', 'fnP'],
    ['chest', 'ffE', 'ffP'],
    ['haunch', 'hnH', 'hnP'],
    ['haunch', 'hfH', 'hfP'],
    ...FOX_TAILS.map((_, j) => ['rump', `tm${j}`, `tt${j}`]),
  ],
  fill: /** @type {FillDef[]} */ ([
    ['tri', 'nose', 'muzzle', 'jaw'], ['tri', 'muzzle', 'brow', 'jaw'], ['tri', 'brow', 'earBase', 'jaw'], ['tri', 'brow', 'ear1', 'earBase'], ['tri', 'earBase', 'ear2', 'nape'],
    ['tri', 'earBase', 'nape', 'throat'], ['tri', 'earBase', 'throat', 'jaw'], ['tri', 'nape', 'chest', 'throat'], ['tri', 'nape', 'back', 'chest'],
    ['tri', 'back', 'belly', 'chest'], ['tri', 'back', 'rump', 'belly'], ['tri', 'rump', 'haunch', 'belly'],
    ['tube', ['chest', 'fnE', 'fnP'], 0.05, 0.025], ['tube', ['chest', 'ffE', 'ffP'], 0.04, 0.025], ['tube', ['haunch', 'hnH', 'hnP'], 0.07, 0.025], ['tube', ['haunch', 'hfH', 'hfP'], 0.05, 0.025],
    // the tails are bushy: thick in the middle, fine at the root and the tip
    ...FOX_TAILS.flatMap((_, j) => /** @type {FillDef[]} */ ([['tube', ['rump', `tm${j}`], 0.025, 0.1], ['tube', [`tm${j}`, `tt${j}`], 0.1, 0.02]])),
  ]),
  joints: /** @type {JointDef[]} */ ([
    // the fan sways as a ripple running across the nine tails
    { name: 'tails', pivot: 'rump', axis: [0, 0, 1], amp: 0.09, freq: 0.11, points: FOX_TAILS.flatMap((_, j) => /** @type {[string, number, number][]} */ ([[`tm${j}`, 0.7, j * 0.42], [`tt${j}`, 1, j * 0.42 + 0.5]])) },
    { name: 'head', pivot: 'nape', axis: [0, 0, 1], amp: 0.05, freq: 0.07, phase: 1.3, points: ['nose', 'muzzle', 'brow', 'ear1', 'earBase', 'ear2', 'eye', 'jaw'] },
    { name: 'ears', pivot: 'earBase', axis: [0, 0, 1], amp: 0.12, freq: 0.31, phase: 0.2, points: [['ear1', 1], ['ear2', 1, 0.5]] },
  ]),
};

// ------------------------------------------------------- Qilin (blog) ---
// 麒麟: a deer's body with an ox's tail and one horn. The muzzle is long and closed, one
// slender horn rises from the forehead in front of a small ear, and the tail hangs and ends in
// a tuft.
// It walks calmly, one foreleg raised.

const QILIN = {
  stars: tilted(/** @type {StarDef[]} */ ([
    // the head: a long closed muzzle, the brow, the horn rising and curving back
    ['nose', 1.0, 0.56, 0, 0.4],
    ['jawTip', 0.94, 0.42, 0, 0.25],
    ['jaw', 0.68, 0.38, 0, 0.2],
    ['brow', 0.73, 0.75, 0, 0.3],
    ['poll', 0.56, 0.72, 0, 0.25],
    ['eye', 0.79, 0.63, 0.03, 0.85],
    // a small ear behind, and the horn: a slender cone off the forehead
    ['ear', 0.55, 0.88, 0, 0.2],
    ['hornFront', 0.82, 0.71, 0, 0.2],
    ['hornTip', 0.88, 1.06, 0, 0.55],
    // neck and body
    ['crest', 0.45, 0.52, 0, 0.2],
    ['withers', 0.3, 0.3, 0, 0.3],
    ['back', -0.02, 0.35, 0, 0.25],
    ['croup', -0.34, 0.29, 0, 0.3],
    ['rump', -0.5, 0.12, 0, 0.3],
    ['flank', -0.26, -0.05, 0, 0.2],
    ['brisket', 0.4, -0.21, 0, 0.25],
    ['chest', 0.5, 0.1, 0, 0.35],
    // legs: knee or hock, then hoof; the near foreleg is raised
    ['fnK', 0.63, -0.28, 0.06, 0.25],
    ['fnH', 0.55, -0.5, 0.06, 0.5],
    ['ffK', 0.36, -0.44, -0.06, 0.2],
    ['ffH', 0.38, -0.67, -0.06, 0.5],
    ['hnK', -0.57, -0.3, 0.06, 0.2],
    ['hnH', -0.5, -0.67, 0.06, 0.5],
    ['hfK', -0.2, -0.38, -0.06, 0.2],
    ['hfH', -0.12, -0.67, -0.06, 0.5],
    // the ox tail, hanging, and its tuft
    ['tail1', -0.66, 0.04, 0, 0.2],
    ['tail2', -0.74, -0.16, 0, 0.25],
    ['tuftA', -0.84, -0.33, 0, 0.3],
    ['tuftTip', -0.71, -0.38, 0, 0.5],
  ]), 0, 0, -0.12),
  lines: [
    ['poll', 'brow', 'hornFront', 'nose', 'jawTip', 'jaw', 'chest'],
    ['brow', 'hornTip', 'hornFront'],
    ['poll', 'ear', 'brow'],
    ['poll', 'crest', 'withers', 'back', 'croup', 'rump', 'hnK', 'flank', 'brisket', 'chest'],
    ['brisket', 'fnK', 'fnH'],
    ['brisket', 'ffK', 'ffH'],
    ['hnK', 'hnH'],
    ['flank', 'hfK', 'hfH'],
    ['rump', 'tail1', 'tail2', 'tuftA', 'tuftTip', 'tail2'],
  ],
  fill: /** @type {FillDef[]} */ ([
    ...strip(['nose', 'hornFront', 'brow', 'poll', 'crest', 'withers', 'back', 'croup', 'rump'], ['jawTip', 'jaw', 'chest', 'brisket', 'flank']),
    ['tri', 'rump', 'hnK', 'flank'],
    ['tri', 'tail2', 'tuftA', 'tuftTip'],
    ['tri', 'brow', 'hornFront', 'hornTip'], ['tri', 'poll', 'ear', 'brow'],
    ['tube', ['rump', 'tail1', 'tail2'], 0.03, 0.02],
    ['tube', ['brisket', 'fnK', 'fnH'], 0.04, 0.018], ['tube', ['brisket', 'ffK', 'ffH'], 0.04, 0.018],
    ['tube', ['hnK', 'hnH'], 0.03, 0.018], ['tube', ['flank', 'hfK', 'hfH'], 0.045, 0.018],
  ]),
  joints: /** @type {JointDef[]} */ ([
    { name: 'tail', pivot: 'rump', axis: [0, 0, 1], amp: 0.07, freq: 0.14, phase: 0.5, points: [['tail1', 0.4, 0], ['tail2', 0.8, 0.4], ['tuftA', 1, 0.8], ['tuftTip', 1, 0.8]] },
    // a slow walk in place: the raised foreleg paws, the others shift
    { name: 'paw', pivot: 'brisket', axis: [0, 0, 1], amp: 0.07, freq: 0.1, points: [['fnK', 1, 0], ['fnH', 1, 0.5]] },
    { name: 'stride', kind: 'shift', axis: [1, 0, 0], amp: 0.02, freq: 0.1, points: [['hfH', 1, 0], ['hfK', 0.5, 0], ['ffH', 1, Math.PI], ['ffK', 0.5, Math.PI], ['hnH', 1, Math.PI], ['hnK', 0.3, Math.PI]] },
    { name: 'head', pivot: 'crest', axis: [0, 0, 1], amp: 0.035, freq: 0.08, phase: 2.4, points: ['nose', 'jawTip', 'jaw', 'brow', 'poll', 'eye', 'ear', 'hornFront', 'hornTip'] },
  ]),
};

// ------------------------------------------------- White Tiger (daily) ---
// 白虎: a tiger prowling, head low and big, round ears, heavy shoulders, four stripes down
// its flank, heavy paws, a long tail swung up in an S.

const TIGER = {
  stars: /** @type {StarDef[]} */ ([
    ['nose', 0.97, 0.08, 0, 0.4],
    ['muzzle', 0.93, 0.2, 0, 0.2],
    ['brow', 0.83, 0.33, 0, 0.25],
    ['earTip', 0.73, 0.45, 0, 0.4],
    ['earBack', 0.65, 0.39, 0, 0.2],
    ['crown', 0.6, 0.31, 0, 0.2],
    ['eye', 0.84, 0.25, 0.03, 0.9],
    ['chin', 0.9, -0.03, 0, 0.2],
    ['ruff', 0.72, -0.06, 0, 0.3],
    ['shoulder', 0.44, 0.28, 0, 0.55],
    ['back0', 0.22, 0.22, 0, 0.2],
    ['back1', 0.0, 0.2, 0, 0.2],
    ['back2', -0.22, 0.22, 0, 0.2],
    ['hip', -0.42, 0.24, 0, 0.45],
    ['rump', -0.58, 0.14, 0, 0.2],
    ['chest', 0.54, -0.14, 0, 0.3],
    ['belly0', 0.24, -0.2, 0, 0.2],
    ['belly1', -0.04, -0.21, 0, 0.2],
    ['flank', -0.36, -0.15, 0, 0.2],
    ['stripe0', 0.26, 0.0, 0.01, 0.12],
    ['stripe1', 0.04, -0.02, 0.01, 0.12],
    ['stripe2', -0.18, 0.0, 0.01, 0.12],
    ['stripe3', -0.4, 0.04, 0.01, 0.12],
    ['fnE', 0.56, -0.3, 0.06, 0.2],
    ['fnW', 0.68, -0.5, 0.06, 0.2],
    ['fnP', 0.8, -0.55, 0.06, 0.45],
    ['ffE', 0.4, -0.3, -0.06, 0.18],
    ['ffW', 0.36, -0.52, -0.06, 0.18],
    ['ffP', 0.45, -0.57, -0.06, 0.35],
    ['hnS', -0.3, -0.28, 0.06, 0.2],
    ['hnH', -0.54, -0.4, 0.06, 0.2],
    ['hnP', -0.58, -0.57, 0.06, 0.45],
    ['hfS', -0.2, -0.3, -0.06, 0.18],
    ['hfH', -0.32, -0.44, -0.06, 0.18],
    ['hfP', -0.18, -0.57, -0.06, 0.35],
    ['tail0', -0.74, 0.04, 0, 0.2],
    ['tail1', -0.9, 0.1, 0, 0.2],
    ['tail2', -0.96, 0.3, 0, 0.25],
    ['tail3', -0.86, 0.46, 0, 0.6],
  ]),
  lines: [
    ['nose', 'muzzle', 'brow', 'earTip', 'earBack', 'crown', 'shoulder', 'back0', 'back1', 'back2', 'hip', 'rump', 'tail0', 'tail1', 'tail2', 'tail3'],
    ['brow', 'eye'],
    ['nose', 'chin', 'ruff', 'chest', 'belly0', 'belly1', 'flank', 'rump'],
    ['crown', 'ruff'],
    ['chest', 'fnE', 'fnW', 'fnP'],
    ['belly0', 'ffE', 'ffW', 'ffP'],
    ['flank', 'hnS', 'hnH', 'hnP'],
    ['flank', 'hfS', 'hfH', 'hfP'],
    ['back0', 'stripe0'],
    ['back1', 'stripe1'],
    ['back2', 'stripe2'],
    ['hip', 'stripe3'],
  ],
  fill: /** @type {FillDef[]} */ ([
    ['tri', 'nose', 'muzzle', 'chin'], ['tri', 'muzzle', 'brow', 'chin'], ['tri', 'brow', 'earTip', 'earBack'], ['tri', 'brow', 'earBack', 'crown'], ['tri', 'brow', 'crown', 'ruff'], ['tri', 'brow', 'ruff', 'chin'],
    ['tri', 'crown', 'shoulder', 'ruff'], ['tri', 'shoulder', 'chest', 'ruff'], ['tri', 'shoulder', 'back0', 'chest'], ['tri', 'back0', 'belly0', 'chest'],
    ['tri', 'back0', 'back1', 'belly0'], ['tri', 'back1', 'belly1', 'belly0'], ['tri', 'back1', 'back2', 'belly1'], ['tri', 'back2', 'flank', 'belly1'],
    ['tri', 'back2', 'hip', 'flank'], ['tri', 'hip', 'rump', 'flank'],
    ['tube', ['chest', 'fnE', 'fnW', 'fnP'], 0.07, 0.04], ['tube', ['belly0', 'ffE', 'ffW', 'ffP'], 0.06, 0.035],
    ['tube', ['flank', 'hnS', 'hnH', 'hnP'], 0.08, 0.04], ['tube', ['flank', 'hfS', 'hfH', 'hfP'], 0.06, 0.035],
    ['tube', ['rump', 'tail0', 'tail1', 'tail2', 'tail3'], 0.035, 0.02],
  ]),
  joints: /** @type {JointDef[]} */ ([
    { name: 'tail', pivot: 'rump', axis: [0, 0, 1], amp: 0.1, freq: 0.12, points: [['tail0', 0.4, 0], ['tail1', 0.7, 0.4], ['tail2', 1, 0.8], ['tail3', 1, 1.2]] },
    // a slow prowl in place: the legs swing in diagonal pairs
    { name: 'forelegs', pivot: [0.48, -0.2, 0], axis: [0, 0, 1], amp: 0.06, freq: 0.1, points: [['fnE', 0.5], ['fnW', 0.9], ['fnP', 1], ['ffE', -0.5], ['ffW', -0.9], ['ffP', -1]] },
    { name: 'hindlegs', pivot: [-0.26, -0.2, 0], axis: [0, 0, 1], amp: 0.06, freq: 0.1, points: [['hnS', -0.5], ['hnH', -0.9], ['hnP', -1], ['hfS', 0.5], ['hfH', 0.9], ['hfP', 1]] },
    { name: 'head', pivot: 'crown', axis: [0, 0, 1], amp: 0.035, freq: 0.1, phase: 1.7, points: ['nose', 'muzzle', 'brow', 'earTip', 'earBack', 'eye', 'chin'] },
  ]),
};

// ------------------------------------------------------------------ the cast ---

/**
 * The creatures, keyed by body id in engine/acts/solar/bodies.js order.
 * @type {Readonly<Record<string, Creature>>}
 */
export const CREATURES = Object.freeze({
  about: creature({ id: 'about', name: 'Kun', nameZh: '鲲', figure: KUN, morph: { name: 'Peng', nameZh: '鹏', figure: PENG } }),
  projects: creature({ id: 'projects', name: 'Azure Dragon', nameZh: '青龙', figure: DRAGON }),
  research: creature({ id: 'research', name: 'Black Tortoise', nameZh: '玄武', figure: TORTOISE }),
  art: creature({ id: 'art', name: 'Vermilion Bird', nameZh: '朱雀', figure: PHOENIX }),
  fun: creature({ id: 'fun', name: 'Nine-tailed Fox', nameZh: '九尾狐', figure: FOX }),
  blog: creature({ id: 'blog', name: 'Qilin', nameZh: '麒麟', figure: QILIN }),
  daily: creature({ id: 'daily', name: 'White Tiger', nameZh: '白虎', figure: TIGER }),
});

/** @param {string} id */
export function creatureOf(id) {
  const c = CREATURES[id];
  if (!c) throw new TypeError(`creatures: no creature "${id}"`);
  return c;
}

// ------------------------------------------------------------------ poses ---

/**
 * The rest pose blended toward the morph's (Kun -> Peng): 0 the first figure, 1 the morph.
 * Creatures without a morph ignore `morph`. Writes 3 * count numbers into `out`.
 * @param {Creature} c
 * @param {number} morph
 * @param {Float32Array | number[]} out
 */
export function morphPose(c, morph, out) {
  const P = c.points;
  const M = c.morph ? c.morph.points : null;
  const m = M && Number.isFinite(morph) ? Math.min(1, Math.max(0, morph)) : 0;
  const n = c.count * 3;
  if (!M || m === 0) for (let i = 0; i < n; i++) out[i] = P[i];
  else for (let i = 0; i < n; i++) out[i] = P[i] + (M[i] - P[i]) * m;
  return out;
}

/**
 * Where the key stars are at `time` (s): the rest pose (blended by `morph`), curled up while
 * the creature is still waking (`awake` < 1), then each joint's slow motion, which grows as
 * it wakes (the square of `awake`). Deterministic; allocates nothing.
 * @param {Creature} c
 * @param {number} time seconds
 * @param {Float32Array | number[]} out 3 * c.count numbers
 * @param {number} [morph] 0..1, Kun -> Peng (ignored by the others)
 * @param {number} [awake] 0..1 (default 1: fully awake)
 */
export function creaturePose(c, time, out, morph = 0, awake = 1) {
  morphPose(c, morph, out);
  const m = c.morph && Number.isFinite(morph) ? Math.min(1, Math.max(0, morph)) : 0;
  const a = Number.isFinite(awake) ? Math.min(1, Math.max(0, awake)) : 1;
  const t = Number.isFinite(time) ? time : 0;
  const n = c.count;
  if (a < 1) {
    // asleep: curled round the origin, as it lay in the egg
    const k = 1 - a;
    const s = 1 - 0.22 * k;
    for (let i = 0; i < n; i++) {
      const x = out[3 * i];
      const y = out[3 * i + 1] * (1 - 0.3 * k);
      const ang = CURL * k * x;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      out[3 * i] = (x * ca - y * sa) * s;
      out[3 * i + 1] = (x * sa + y * ca) * s;
      out[3 * i + 2] *= s;
    }
  }
  const live = a * a;
  if (live <= 0) return out;
  const TAU = Math.PI * 2;
  for (const j of c.joints) {
    const sw = j.stage === 0 ? 1 - m : j.stage === 1 ? m : 1;
    const k = live * sw;
    if (k <= 0) continue;
    const w0 = TAU * j.freq * t + j.phase;
    const [px, py, pz] = j.pivot;
    const [ax, ay, az] = j.axis;
    const pts = j.points;
    for (let q = 0; q < pts.length; q++) {
      const i = pts[q] * 3;
      const ang = j.amp * k * j.weights[q] * Math.sin(w0 - j.lags[q]);
      if (j.kind === 'shift') {
        out[i] += ax * ang;
        out[i + 1] += ay * ang;
        out[i + 2] += az * ang;
        continue;
      }
      // Rodrigues: turn (p - pivot) about the axis
      const x = out[i] - px;
      const y = out[i + 1] - py;
      const z = out[i + 2] - pz;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const d = (ax * x + ay * y + az * z) * (1 - ca);
      out[i] = px + x * ca + (ay * z - az * y) * sa + ax * d;
      out[i + 1] = py + y * ca + (az * x - ax * z) * sa + ay * d;
      out[i + 2] = pz + z * ca + (ax * y - ay * x) * sa + az * d;
    }
  }
  return out;
}

/** How long figureExtent watches a creature move (s), and how often it looks. */
const EXTENT_SPAN = Object.freeze({ seconds: 24, step: 0.2 });
/** @type {Map<string, Readonly<{ cx: number, cy: number, hx: number, hy: number }>>} */
const extents = new Map();

/**
 * The box a creature's figure fills on its flat plane once awake (its morph's figure, if it
 * has one), over the whole of its motion: centre (cx, cy) and half-sizes (hx, hy), in
 * creature units. A dive rings its moons round this, outside the figure. Memoised.
 * @param {Creature} c
 */
export function figureExtent(c) {
  const known = extents.get(c.id);
  if (known) return known;
  const out = new Float32Array(c.count * 3);
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (let t = 0; t < EXTENT_SPAN.seconds; t += EXTENT_SPAN.step) {
    creaturePose(c, t, out, c.morph ? 1 : 0, 1);
    for (let i = 0; i < c.count; i++) {
      const x = out[3 * i];
      const y = out[3 * i + 1];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  const found = Object.freeze({ cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, hx: (x1 - x0) / 2, hy: (y1 - y0) / 2 });
  extents.set(c.id, found);
  return found;
}

/**
 * One dust star's place on the posed figure, written to out[o .. o + 2].
 * @param {Dust} dust
 * @param {number} k
 * @param {ArrayLike<number>} posed creaturePose's output
 * @param {Float32Array | number[]} out
 * @param {number} o
 */
export function dustAt(dust, k, posed, out, o) {
  const i = dust.idx[3 * k] * 3;
  const j = dust.idx[3 * k + 1] * 3;
  const l = dust.idx[3 * k + 2] * 3;
  const u = dust.bary[2 * k];
  const v = dust.bary[2 * k + 1];
  const w = 1 - u - v;
  out[o] = posed[i] * w + posed[j] * u + posed[l] * v + dust.offset[3 * k];
  out[o + 1] = posed[i + 1] * w + posed[j + 1] * u + posed[l + 1] * v + dust.offset[3 * k + 1];
  out[o + 2] = posed[i + 2] * w + posed[j + 2] * u + posed[l + 2] * v + dust.offset[3 * k + 2];
  return out;
}
