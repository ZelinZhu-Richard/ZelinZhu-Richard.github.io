// One constellation creature on screen (§18): its key stars as soft point-spread sprites,
// the lines between them as thin anti-aliased ribbons of constant screen width, and a faint
// twinkling dust filling the silhouette. Three draw calls (stars, lines, dust), additive,
// depth-tested, no depth writes. THREE comes in from the act; nothing here imports three.js.
//
// The look: every creature in the same cool palette (pale cyan-white lines, white star
// cores, the faintest cyan-green), so the sun stays the scene's only warm light. Values are
// linear HDR: hero stars' cores reach ~1.5-4 so the film finish's glow (threshold 0.8)
// blooms them; dim stars, the lines (~0.5) and the dust stay below it and stay crisp.
//
// `form` plays the creature's birth: the dust pours out of the origin (where the egg was)
// first and takes longest to settle, the key stars fly out on curling paths to their places,
// and the lines draw in their edge order, each growing from one end with a bright pen tip;
// the figure lies curled until the end and then uncurls and starts to move.

import { drawPixelRatio, premultipliedBlend } from '../shared/render.js';
import { DUST_MAX, creaturePose, dustAt } from './creatures.js';

/** The palette and sizes (linear RGB, CSS px). */
export const CONSTELLATION_LOOK = Object.freeze({
  line: Object.freeze([0.7, 0.88, 1.0]),
  lineStrength: 0.5,
  lineWidth: 1.25,
  core: Object.freeze([1.0, 1.0, 1.0]),
  halo: Object.freeze([0.66, 0.86, 1.0]),
  dust: Object.freeze([0.72, 0.9, 1.0]),
  hot: Object.freeze([0.55, 1.0, 0.86]),
});

/** Dust stars drawn per quality tier (0..3). */
export const DUST_BY_TIER = Object.freeze([120, 220, DUST_MAX, DUST_MAX]);

/** Peak core brightness (linear HDR) for a magnitude. @param {number} m */
export const starPeak = m => 0.42 + 3.4 * Math.pow(m, 1.6);

// ------------------------------------------------------------------ shaders ---

/** The figure's half-size on screen in device px (the creature box is about [-1, 1]). */
const FIGURE_PX = /* glsl */ `
float figurePx() {
  float s = length(modelViewMatrix[0].xyz);
  float d = projectionMatrix[3][3] > 0.5 ? 1.0 : max(-modelViewMatrix[3].z, 1e-3);
  return s * projectionMatrix[1][1] / d * 0.5 * uRes.y;
}
`;

const STAR_VERT = /* glsl */ `
attribute vec3 iPos;
attribute vec3 iLook; // peak (HDR), magnitude, twinkle seed
uniform vec2 uRes;
uniform float uDpr;
uniform float uTime;
varying vec2 vPx;
varying float vCore;
varying float vHalo;
varying float vR;
varying float vI;
varying float vMag;
${FIGURE_PX}
void main() {
  vec4 clip = projectionMatrix * modelViewMatrix * vec4(iPos, 1.0);
  // stars grow a little (not in proportion) as the figure grows on screen
  float k = clamp(sqrt(figurePx() / (260.0 * uDpr)), 0.6, 1.7) * uDpr;
  float m = iLook.y;
  vCore = max((0.75 + 0.9 * m) * k, 0.8);
  vHalo = (2.2 + 7.5 * m) * k;
  vR = vHalo * 2.4 + vCore * 3.0;
  vPx = position.xy * vR;
  clip.xy += position.xy * vR * 2.0 / uRes * clip.w;
  gl_Position = clip;
  // a slow scintillation, more in the faint stars than the bright
  float tw = 1.0 + (0.12 - 0.09 * m) * sin(uTime * (1.3 + 2.1 * iLook.z) + iLook.z * 41.0);
  vI = iLook.x * tw;
  vMag = m;
}
`;

const STAR_FRAG = /* glsl */ `
uniform vec3 uCore;
uniform vec3 uHaloC;
uniform vec3 uHotC;
uniform float uHot;
uniform float uLevel;
varying vec2 vPx;
varying float vCore;
varying float vHalo;
varying float vR;
varying float vI;
varying float vMag;
void main() {
  if (vI <= 0.0) discard;
  float r2 = dot(vPx, vPx);
  // a point-spread profile: a tight gaussian core and a faint, wide halo
  float core = exp(-0.5 * r2 / (vCore * vCore));
  float halo = (0.05 + 0.1 * vMag) / pow(1.0 + r2 / (vHalo * vHalo), 1.5);
  halo *= 1.0 - smoothstep(0.6, 1.0, sqrt(r2) / vR);
  vec3 tint = mix(uHaloC, uHotC, 0.6 * uHot);
  vec3 c = (uCore * core + tint * halo) * vI * (1.0 + 0.3 * uHot) * uLevel;
  if (c.g < 0.0004) discard;
  gl_FragColor = vec4(c, 0.0);
}
`;

const LINE_VERT = /* glsl */ `
attribute vec3 iA;
attribute vec3 iB;
attribute vec4 iLine; // strength, pen tip, gap at A, gap at B (CSS px)
uniform vec2 uRes;
uniform float uDpr;
uniform float uWidth;
varying float vAcross;
varying float vAlong;
varying float vLen;
varying float vI;
varying float vTip;
${FIGURE_PX}
void main() {
  vec4 a = projectionMatrix * modelViewMatrix * vec4(iA, 1.0);
  vec4 b = projectionMatrix * modelViewMatrix * vec4(iB, 1.0);
  a.w = max(a.w, 1e-4);
  b.w = max(b.w, 1e-4);
  vec2 half_ = 0.5 * uRes;
  vec2 sa = a.xy / a.w * half_;
  vec2 sb = b.xy / b.w * half_;
  vec2 d = sb - sa;
  float L = length(d);
  vec2 dir = L > 1e-4 ? d / L : vec2(1.0, 0.0);
  vec2 nrm = vec2(-dir.y, dir.x);
  // stop short of the stars, so each line ends in a little dark ring round its star
  float k = clamp(sqrt(figurePx() / (260.0 * uDpr)), 0.6, 1.7) * uDpr;
  float ga = iLine.z * k;
  float gb = iLine.w * k;
  float squeeze = min(1.0, L * 0.45 / max(ga + gb, 1e-4));
  ga *= squeeze;
  gb *= squeeze;
  float len = max(L - ga - gb, 0.0);
  float w = uWidth * uDpr;
  float hw = 0.5 * w + 1.0;
  float t = position.x;
  vec2 s = sa + dir * (ga + t * len + (t * 2.0 - 1.0)) + nrm * position.y * hw;
  vec4 c = mix(a, b, t);
  gl_Position = vec4(s / half_ * c.w, c.z, c.w);
  vAcross = position.y * hw;
  vAlong = t * (len + 2.0) - 1.0;
  vLen = len;
  vI = len > 0.25 ? iLine.x : 0.0;
  vTip = iLine.y;
}
`;

const LINE_FRAG = /* glsl */ `
uniform vec3 uLineC;
uniform vec3 uHotC;
uniform float uHot;
uniform float uLevel;
uniform float uWidth;
uniform float uDpr;
varying float vAcross;
varying float vAlong;
varying float vLen;
varying float vI;
varying float vTip;
void main() {
  if (vI <= 0.0) discard;
  float w = uWidth * uDpr;
  // coverage across (a box filter of the ribbon) and at the two ends
  float across = clamp(0.5 * w + 0.5 - abs(vAcross), 0.0, 1.0) * min(w, 1.0);
  float ends = clamp(vAlong + 0.5, 0.0, 1.0) * clamp(vLen - vAlong + 0.5, 0.0, 1.0);
  // the pen: a bright tip on a line that is still drawing
  float pen = vTip * 3.0 * exp(-(vLen - vAlong) / (7.0 * uDpr));
  vec3 col = mix(uLineC, uHotC, 0.35 * uHot) * (1.0 + 0.3 * uHot);
  vec3 c = col * vI * (1.0 + pen) * across * ends * uLevel;
  if (c.g < 0.0004) discard;
  gl_FragColor = vec4(c, 0.0);
}
`;

const DUST_VERT = /* glsl */ `
attribute vec2 aDust; // brightness, twinkle seed
uniform vec2 uRes;
uniform float uDpr;
uniform float uTime;
varying float vI;
varying float vSize;
${FIGURE_PX}
void main() {
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  float f = figurePx() / uDpr;
  float s = (1.4 + 1.2 * aDust.x) * clamp(sqrt(f / 260.0), 0.7, 1.5) * uDpr;
  // below 2 device px a dust star keeps its light by dimming instead of shrinking
  vSize = max(s, 2.0);
  gl_PointSize = vSize;
  float cover = clamp(s / 2.0, 0.0, 1.0);
  float tw = 1.0 + 0.4 * sin(uTime * (0.9 + 2.4 * aDust.y) + aDust.y * 57.0);
  // a small figure on screen gets thinner dust, so it never clots into a blob
  float thin = clamp(f / 220.0, 0.35, 1.0);
  vI = aDust.x * tw * cover * cover * thin;
}
`;

const DUST_FRAG = /* glsl */ `
uniform vec3 uDustC;
uniform vec3 uHotC;
uniform float uHot;
uniform float uLevel;
varying float vI;
varying float vSize;
void main() {
  if (vI <= 0.0) discard;
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  float k = exp(-r2 * 3.2) * (1.0 - r2);
  vec3 c = mix(uDustC, uHotC, 0.5 * uHot) * vI * k * (1.0 + 0.3 * uHot) * uLevel;
  gl_FragColor = vec4(c, 0.0);
}
`;

// ------------------------------------------------------------- choreography ---

/** @param {number} x */
const clamp01 = x => (x < 0 ? 0 : x > 1 ? 1 : x);
/** @param {number} a @param {number} b @param {number} x */
function smooth(a, b, x) {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}
/** @param {number} x */
const easeOut = x => 1 - (1 - x) * (1 - x) * (1 - x);

/**
 * When each part of a creature forms, as fractions of `form` (start, length): the dust pours
 * first and settles last; the key stars fly out in the order the lines will need them; each
 * line starts once its first star has landed. For Kun, the lines only Peng has draw in with
 * `morph` instead. Pure (no three); computed once per creature.
 * @param {import('./creatures.js').Creature} c
 */
export function formSchedule(c) {
  const n = c.count;
  const E = c.edges.length / 2;
  // stars in the order the lines first touch them; any stray ones last
  /** @type {number[]} */
  const order = [];
  const placed = new Uint8Array(n);
  for (let e = 0; e < c.edges.length; e++) {
    const i = c.edges[e];
    if (!placed[i]) {
      placed[i] = 1;
      order.push(i);
    }
  }
  for (let i = 0; i < n; i++) if (!placed[i]) order.push(i);
  const star = new Float32Array(n * 2);
  const STAR = { from: 0.06, span: 0.42, dur: 0.2 };
  order.forEach((i, r) => {
    star[2 * i] = STAR.from + (STAR.span * r) / Math.max(1, n - 1);
    star[2 * i + 1] = STAR.dur;
  });
  const edge = new Float32Array(E * 2);
  const EDGE = { from: 0.24, span: 0.6, dur: 0.1 };
  for (let e = 0; e < E; e++) {
    const a = c.edges[2 * e];
    const landed = star[2 * a] + star[2 * a + 1] * 0.85;
    edge[2 * e] = Math.min(0.88, Math.max(EDGE.from + (EDGE.span * e) / Math.max(1, E - 1), landed));
    edge[2 * e + 1] = EDGE.dur;
  }
  // the morph's lines, against `morph` 0..1
  const M = c.morph ? c.morph.edges.length / 2 : 0;
  const morphEdge = new Float32Array(M * 2);
  for (let e = 0; e < M; e++) {
    morphEdge[2 * e] = 0.08 + (0.52 * e) / Math.max(1, M - 1);
    morphEdge[2 * e + 1] = 0.2;
  }
  // dust: start spread by a golden-ratio sequence, so any prefix (a lower tier) pours evenly
  const dust = new Float32Array(DUST_MAX * 2);
  for (let k = 0; k < DUST_MAX; k++) {
    const g = (k * 0.6180339887 + 0.31) % 1;
    dust[2 * k] = 0.02 + 0.52 * g;
    dust[2 * k + 1] = 0.36 + 0.1 * ((k * 0.7548776662) % 1);
  }
  return { star, edge, morphEdge, dust, order };
}

/**
 * A point on its way out of the egg: spiralling out from the origin to `target` about the
 * local Z axis, bulging toward or away from the viewer on the way. e: 0..1 (eased).
 * @param {ArrayLike<number>} P @param {number} i offset of target in P
 * @param {number} e @param {number} swirl radians @param {number} bulge
 * @param {Float32Array} out @param {number} o
 */
function flight(P, i, e, swirl, bulge, out, o) {
  const x = P[i] * e;
  const y = P[i + 1] * e;
  const ang = swirl * (1 - e);
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  out[o] = x * ca - y * sa;
  out[o + 1] = x * sa + y * ca;
  out[o + 2] = P[i + 2] * e + bulge * Math.sin(Math.PI * e);
}

// --------------------------------------------------------------- renderer ---

/**
 * @typedef {{ position?: ArrayLike<number>, scale?: number, facing?: number, form?: number,
 *   time?: number, hot?: number, morph?: number, level?: number }} ConstellationState
 *   position: world [x, y, z] of the creature's origin (where the egg was); scale: world units
 *   per creature unit (the figure spans about 2 * scale); facing: yaw (radians) about +Y, 0
 *   faces +X; form 0..1 (0 nothing, 1 the whole figure); time: seconds (idle motion, twinkle);
 *   hot 0..1 (hover); morph 0..1 (Kun -> Peng; ignored by the others)
 */

/**
 * @param {any} THREE
 * @param {import('./creatures.js').Creature} creature
 * @param {{ tier?: number }} [options]
 */
export function createConstellation(THREE, creature, { tier = 2 } = {}) {
  const c = creature;
  const n = c.count;
  const schedule = formSchedule(c);
  const group = new THREE.Group();
  group.name = `creature:${c.id}`;

  // ---------------------------------------------------------- uniforms
  const L = CONSTELLATION_LOOK;
  const common = {
    uRes: { value: new THREE.Vector2(1, 1) },
    uDpr: { value: 1 },
    uTime: { value: 0 },
    uHot: { value: 0 },
    // the whole figure's light: 1, or lower while another creature is dived to
    uLevel: { value: 1 },
    uHotC: { value: new THREE.Vector3().fromArray(L.hot) },
  };
  /** @param {string} name @param {string} vert @param {string} frag @param {Record<string, any>} own */
  const material = (name, vert, frag, own) => {
    const m = new THREE.ShaderMaterial({
      name,
      uniforms: { ...common, ...own },
      vertexShader: vert,
      fragmentShader: frag,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      toneMapped: false,
    });
    return premultipliedBlend(THREE, m, 'add');
  };
  const v4 = new THREE.Vector4();
  const v2 = new THREE.Vector2();
  const beforeRender = (/** @type {any} */ renderer) => {
    renderer.getCurrentViewport(v4);
    common.uRes.value.set(Math.max(1, v4.z), Math.max(1, v4.w));
    common.uDpr.value = drawPixelRatio(renderer, v4, v2);
  };

  // ---------------------------------------------------------- stars
  const quad = [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0];
  const quadIndex = [0, 1, 2, 0, 2, 3];
  const starGeo = new THREE.InstancedBufferGeometry();
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(quad, 3));
  starGeo.setIndex(quadIndex);
  const starPos = new Float32Array(n * 3);
  const starLook = new Float32Array(n * 3);
  const aStarPos = new THREE.InstancedBufferAttribute(starPos, 3).setUsage(THREE.DynamicDrawUsage);
  const aStarLook = new THREE.InstancedBufferAttribute(starLook, 3).setUsage(THREE.DynamicDrawUsage);
  starGeo.setAttribute('iPos', aStarPos);
  starGeo.setAttribute('iLook', aStarLook);
  starGeo.instanceCount = n;
  const starMat = material(`creature-stars:${c.id}`, STAR_VERT, STAR_FRAG, {
    uCore: { value: new THREE.Vector3().fromArray(L.core) },
    uHaloC: { value: new THREE.Vector3().fromArray(L.halo) },
  });
  const stars = new THREE.Mesh(starGeo, starMat);
  stars.name = `creature-stars:${c.id}`;
  stars.frustumCulled = false;
  stars.renderOrder = 6;
  stars.onBeforeRender = beforeRender;

  // ---------------------------------------------------------- lines
  // the first figure's lines, then (Kun) the lines only the morph has. kind: 0 the first
  // figure's only (fade as it morphs), 1 the morph's only (draw in with it), 2 both
  /** @type {{ a: number, b: number, kind: number, slot: number }[]} */
  const lines = [];
  const pairKey = (/** @type {number} */ a, /** @type {number} */ b) => (a < b ? a * 4096 + b : b * 4096 + a);
  const morphPairs = new Set();
  if (c.morph) for (let e = 0; e < c.morph.edges.length; e += 2) morphPairs.add(pairKey(c.morph.edges[e], c.morph.edges[e + 1]));
  const firstPairs = new Set();
  for (let e = 0; e < c.edges.length; e += 2) {
    const a = c.edges[e];
    const b = c.edges[e + 1];
    firstPairs.add(pairKey(a, b));
    lines.push({ a, b, kind: c.morph ? (morphPairs.has(pairKey(a, b)) ? 2 : 0) : 2, slot: e / 2 });
  }
  if (c.morph) {
    for (let e = 0; e < c.morph.edges.length; e += 2) {
      const a = c.morph.edges[e];
      const b = c.morph.edges[e + 1];
      if (!firstPairs.has(pairKey(a, b))) lines.push({ a, b, kind: 1, slot: e / 2 });
    }
  }
  const E = lines.length;
  const lineGeo = new THREE.InstancedBufferGeometry();
  lineGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3));
  lineGeo.setIndex(quadIndex);
  const lineA = new Float32Array(E * 3);
  const lineB = new Float32Array(E * 3);
  const lineLook = new Float32Array(E * 4);
  const aLineA = new THREE.InstancedBufferAttribute(lineA, 3).setUsage(THREE.DynamicDrawUsage);
  const aLineB = new THREE.InstancedBufferAttribute(lineB, 3).setUsage(THREE.DynamicDrawUsage);
  const aLineLook = new THREE.InstancedBufferAttribute(lineLook, 4).setUsage(THREE.DynamicDrawUsage);
  lineGeo.setAttribute('iA', aLineA);
  lineGeo.setAttribute('iB', aLineB);
  lineGeo.setAttribute('iLine', aLineLook);
  lineGeo.instanceCount = E;
  const lineMat = material(`creature-lines:${c.id}`, LINE_VERT, LINE_FRAG, {
    uLineC: { value: new THREE.Vector3().fromArray(L.line) },
    uWidth: { value: L.lineWidth },
  });
  const lineMesh = new THREE.Mesh(lineGeo, lineMat);
  lineMesh.name = `creature-lines:${c.id}`;
  lineMesh.frustumCulled = false;
  lineMesh.renderOrder = 5;
  lineMesh.onBeforeRender = beforeRender;

  // ---------------------------------------------------------- dust
  const dustGeo = new THREE.BufferGeometry();
  const dustPos = new Float32Array(DUST_MAX * 3);
  const dustLook = new Float32Array(DUST_MAX * 2);
  const aDustPos = new THREE.BufferAttribute(dustPos, 3).setUsage(THREE.DynamicDrawUsage);
  const aDustLook = new THREE.BufferAttribute(dustLook, 2).setUsage(THREE.DynamicDrawUsage);
  dustGeo.setAttribute('position', aDustPos);
  dustGeo.setAttribute('aDust', aDustLook);
  const dustMat = material(`creature-dust:${c.id}`, DUST_VERT, DUST_FRAG, {
    uDustC: { value: new THREE.Vector3().fromArray(L.dust) },
  });
  const dust = new THREE.Points(dustGeo, dustMat);
  dust.name = `creature-dust:${c.id}`;
  dust.frustumCulled = false;
  dust.renderOrder = 4;
  dust.onBeforeRender = beforeRender;

  group.add(dust, lineMesh, stars);

  // ---------------------------------------------------------- per-star constants
  const swirl = new Float32Array(n);
  const bulge = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const h = Math.sin((i + 1) * 12.9898 + c.id.length * 78.233) * 43758.5453;
    const f = h - Math.floor(h);
    swirl[i] = 1.5 + 1.3 * f;
    bulge[i] = (f - 0.5) * 0.7;
  }
  const dSwirl = new Float32Array(DUST_MAX);
  const dBulge = new Float32Array(DUST_MAX);
  for (let k = 0; k < DUST_MAX; k++) {
    const g = (k * 0.7548776662 + 0.17) % 1;
    const h = (k * 0.5698402910 + 0.53) % 1;
    dSwirl[k] = 2.0 + 2.4 * g;
    dBulge[k] = (h - 0.5) * 1.1;
  }

  // ---------------------------------------------------------- scratch
  const posed = new Float32Array(n * 3);
  const anchor = new Float32Array(3);
  const anchorB = new Float32Array(3);
  const drawn = new Float32Array(n * 3);
  const mags = new Float32Array(n);
  let dustN = DUST_BY_TIER[Math.max(0, Math.min(3, Math.round(tier) || 0))];
  dustGeo.setDrawRange(0, dustN);
  let disposed = false;

  /** Gap at a line's end (CSS px) for its star's magnitude. @param {number} m */
  const gapFor = m => 2.2 + 4.5 * m;

  return {
    object3D: group,
    /** @param {ConstellationState} s */
    update(s = {}) {
      if (disposed) return;
      const p = s.position;
      if (p) group.position.set(+p[0] || 0, +p[1] || 0, +p[2] || 0);
      const scale = Number.isFinite(s.scale) ? Math.max(1e-4, /** @type {number} */ (s.scale)) : 1;
      group.scale.setScalar(scale);
      group.rotation.set(0, Number.isFinite(s.facing) ? /** @type {number} */ (s.facing) : 0, 0);
      const form = Number.isFinite(s.form) ? clamp01(/** @type {number} */ (s.form)) : 1;
      const time = Number.isFinite(s.time) ? /** @type {number} */ (s.time) : 0;
      const morph = c.morph && Number.isFinite(s.morph) ? clamp01(/** @type {number} */ (s.morph)) : 0;
      common.uTime.value = time;
      common.uHot.value = Number.isFinite(s.hot) ? clamp01(/** @type {number} */ (s.hot)) : 0;
      common.uLevel.value = Number.isFinite(s.level) ? clamp01(/** @type {number} */ (s.level)) : 1;
      group.visible = form > 0.0005;
      if (!group.visible) return;
      const awake = smooth(0.72, 1, form);
      creaturePose(c, time, posed, morph, awake);
      const M = c.morph;

      // stars: fly out of the origin, brighten as they land
      for (let i = 0; i < n; i++) {
        const mag = M ? c.stars[i] + (M.stars[i] - c.stars[i]) * morph : c.stars[i];
        mags[i] = mag;
        const t = clamp01((form - schedule.star[2 * i]) / schedule.star[2 * i + 1]);
        if (t <= 0) {
          starLook[3 * i] = 0;
          drawn[3 * i] = drawn[3 * i + 1] = drawn[3 * i + 2] = 0;
        } else {
          const e = easeOut(t);
          flight(posed, 3 * i, e, swirl[i], bulge[i], drawn, 3 * i);
          // a spark in flight, settling to the star's own light as it lands
          starLook[3 * i] = starPeak(mag) * (0.35 + 0.65 * e) + 0.9 * Math.pow(Math.sin(Math.PI * t), 2);
        }
        starLook[3 * i + 1] = mag;
        starLook[3 * i + 2] = (i * 0.618034) % 1;
        starPos[3 * i] = drawn[3 * i];
        starPos[3 * i + 1] = drawn[3 * i + 1];
        starPos[3 * i + 2] = drawn[3 * i + 2];
      }

      // lines: grow from their first star toward the second, in edge order
      for (let q = 0; q < E; q++) {
        const ln = lines[q];
        let g;
        let strength = L.lineStrength;
        if (ln.kind === 1) {
          // the morph's own lines draw in as the bird takes shape (and only once formed far enough)
          g = clamp01((morph - schedule.morphEdge[2 * ln.slot]) / schedule.morphEdge[2 * ln.slot + 1]) * smooth(0.3, 0.6, form);
        } else {
          g = clamp01((form - schedule.edge[2 * ln.slot]) / schedule.edge[2 * ln.slot + 1]);
          if (ln.kind === 0) strength *= 1 - smooth(0.1, 0.6, morph);
        }
        // the dim lines (the fish's lateral line, the tiger's stripes) by their stars' light
        const dim = Math.min(1, 0.55 + 1.6 * Math.min(mags[ln.a], mags[ln.b]));
        const ge = g * g * (3 - 2 * g);
        const ia = 3 * ln.a;
        const ib = 3 * ln.b;
        lineA[3 * q] = drawn[ia];
        lineA[3 * q + 1] = drawn[ia + 1];
        lineA[3 * q + 2] = drawn[ia + 2];
        lineB[3 * q] = drawn[ia] + (drawn[ib] - drawn[ia]) * ge;
        lineB[3 * q + 1] = drawn[ia + 1] + (drawn[ib + 1] - drawn[ia + 1]) * ge;
        lineB[3 * q + 2] = drawn[ia + 2] + (drawn[ib + 2] - drawn[ia + 2]) * ge;
        lineLook[4 * q] = g > 0 ? strength * dim : 0;
        lineLook[4 * q + 1] = g > 0 && g < 1 ? Math.sin(Math.PI * Math.min(1, g * 1.15)) : 0;
        lineLook[4 * q + 2] = gapFor(mags[ln.a]);
        lineLook[4 * q + 3] = g >= 1 ? gapFor(mags[ln.b]) : 0;
      }

      // dust: pours out first, settles last
      const MD = M ? M.dust : null;
      for (let k = 0; k < dustN; k++) {
        const t = clamp01((form - schedule.dust[2 * k]) / schedule.dust[2 * k + 1]);
        if (t <= 0) {
          dustLook[2 * k] = 0;
          continue;
        }
        dustAt(c.dust, k, posed, anchor, 0);
        if (MD && morph > 0) {
          dustAt(MD, k, posed, anchorB, 0);
          anchor[0] += (anchorB[0] - anchor[0]) * morph;
          anchor[1] += (anchorB[1] - anchor[1]) * morph;
          anchor[2] += (anchorB[2] - anchor[2]) * morph;
        }
        const e = 1 - (1 - t) * (1 - t);
        flight(anchor, 0, e, dSwirl[k], dBulge[k], dustPos, 3 * k);
        const mag = MD ? c.dust.mag[k] + (MD.mag[k] - c.dust.mag[k]) * morph : c.dust.mag[k];
        // bright as it streams out, faint once it has settled
        dustLook[2 * k] = (0.2 + 0.55 * mag) * (1 + 1.6 * (1 - e)) * Math.min(1, t * 5);
        dustLook[2 * k + 1] = c.dust.seed[k];
      }

      aStarPos.needsUpdate = true;
      aStarLook.needsUpdate = true;
      aLineA.needsUpdate = true;
      aLineB.needsUpdate = true;
      aLineLook.needsUpdate = true;
      aDustPos.needsUpdate = true;
      aDustLook.needsUpdate = true;
    },
    /** Fewer dust stars on lower tiers. @param {number} t 0..3 */
    setTier(t) {
      dustN = DUST_BY_TIER[Math.max(0, Math.min(3, Math.round(Number(t)) || 0))];
      dustGeo.setDrawRange(0, dustN);
    },
    /** Draw calls this creature makes (stars, lines, dust). */
    get drawCalls() {
      return 3;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const g of [starGeo, lineGeo, dustGeo]) g.dispose();
      for (const m of [starMat, lineMat, dustMat]) m.dispose();
      group.removeFromParent();
      group.clear();
    },
  };
}
