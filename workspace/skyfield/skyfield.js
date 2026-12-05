// Skyfield: the homepage's night sky, live, behind the inner pages. A port of
// workspace/home/engine/sky/sky.js (indigo base, dense stars, a Milky Way with
// dust lanes, cyan-green aurora with fine rays, a small nebula) without three.js:
// raw WebGL2, one full-screen triangle, no textures, no imports. Added for
// reading pages: quiet zones under a luminance ceiling, thinner stars, slower
// motion, a fold frequency for short aurora arcs. Seed 7 = the homepage's stars.

const HERO_N = 4;
const ZONE_N = 6;
const DEG = Math.PI / 180;

// --- helpers

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const toLin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const hexLin = (hex) => [16, 8, 0].map((s) => toLin(((parseInt(hex.slice(1), 16) >> s) & 255) / 255));
const fl = (x) => x.toFixed(6).replace(/^-(0\.0+)$/, '$1');
const gVec = (hex) => `vec3(${hexLin(hex).map(fl).join(', ')})`;
// chroma at unit luminance (the field sets brightness)
const gChroma = (hex) => {
  const c = hexLin(hex);
  const y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return `vec3(${c.map((v) => fl(v / y)).join(', ')})`;
};

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const scale = (a, k) => a.map((x) => x * k);
const add = (a, b) => a.map((x, i) => x + b[i]);
const norm = (a) => scale(a, 1 / (Math.hypot(...a) || 1));

// uniform random rotation (Shoemake) as a column-major mat3, in three's order
function randomRotation(rnd) {
  const [u1, u2, u3] = [rnd(), rnd(), rnd()];
  const [s1, s2] = [Math.sqrt(1 - u1), Math.sqrt(u1)];
  const [x, y, z, w] = [s1 * Math.sin(2 * Math.PI * u2), s1 * Math.cos(2 * Math.PI * u2), s2 * Math.sin(2 * Math.PI * u3), s2 * Math.cos(2 * Math.PI * u3)];
  const [xx, xy, xz, yy, yz, zz, wx, wy, wz] = [x * x, x * y, x * z, y * y, y * z, z * z, w * x, w * y, w * z].map((v) => 2 * v);
  return [1 - (yy + zz), xy + wz, xz - wy, xy - wz, 1 - (xx + zz), yz + wx, xz + wy, yz - wx, 1 - (xx + yy)];
}

// Camera: yaw turns right (toward +X), pitch looks up (+Y), rest view -Z.
// Columns r (right), u (up), b (back); f = -b is the view direction.
function basis(pitch, yaw) {
  const [cp, sp, cy, sy] = [Math.cos(pitch), Math.sin(pitch), Math.cos(yaw), Math.sin(yaw)];
  const b = [-cp * sy, -sp, cp * cy];
  return { r: [cy, 0, sy], u: [-sp * sy, cp, sp * cy], b, f: scale(b, -1) };
}
const rayAt = (c, tx, ty, x, y) => norm(add(add(scale(c.r, x * tx), scale(c.u, y * ty)), c.f));

// --- presets

// Composed in NDC (-1..1, y up) of the rest camera (the view at mid-scroll),
// so a composition holds at any aspect. Fields: README.md, "Presets".
const PAGE = {
  seed: 7, fov: 52, pitch: 20, yaw: 0, travel: [9, 3], still: 18,
  amounts: { galaxy: 0.9, aurora: 0.75, nebula: 0.45, stars: 0.95, thin: 0.72, base: 0.92, exposure: 1, peak: 0.82 },
  galaxy: { a: [-1.02, -1.2], b: [-0.38, 1.25], core: [-1.25, -2.1], width: 0.085, coreLength: 0.75, dust: 1 },
  nebula: { at: [-0.5, 0.9], radius: 0.07, roll: 0.6 },
  aurora: { at: [1.5, 0.12], base: 0.85, spacing: 1.7, span: 0.85, decay: 0.38, folds: 0.34, wave: 1.5 },
  heroes: [[-0.84, 0.58, 0.9, '#9fc0ff'], [0.86, 0.72, 0.5, '#fff1dc'], [0.9, -0.84, 0.38, '#c9d6ff']],
};

const fx = (p) => [-p[0], p[1]];
const mirror = (p) => ({
  ...p,
  galaxy: { ...p.galaxy, a: fx(p.galaxy.a), b: fx(p.galaxy.b), core: fx(p.galaxy.core) },
  nebula: { ...p.nebula, at: fx(p.nebula.at), roll: -p.nebula.roll },
  aurora: { ...p.aurora, at: fx(p.aurora.at) },
  heroes: p.heroes.map((h) => [-h[0], ...h.slice(1)]),
});
const variant = (p, o) => ({ ...p, ...o, ...Object.fromEntries(['amounts', 'galaxy', 'nebula', 'aurora'].map((k) => [k, { ...p[k], ...o[k] }])) });

// Section variants: only the band and aurora placement, and seed.
export const SKYFIELD_PRESETS = Object.freeze({
  page: PAGE,
  research: variant(PAGE, { seed: 11, galaxy: { a: [-1.08, -1.15], b: [-0.3, 1.3], core: [-1.3, -2.3] } }),
  about: variant(mirror(PAGE), { seed: 5, aurora: { at: [-1.45, 0.05] } }),
  projects: variant(PAGE, { seed: 23, galaxy: { a: [-1.1, 0.42], b: [0.2, 1.4], core: [-1.9, -0.3] }, nebula: { at: [-0.62, 0.84] }, aurora: { at: [1.4, -0.05], spacing: 1.9 } }),
  art: variant(PAGE, { seed: 31, amounts: { aurora: 0.9, nebula: 0.6 }, galaxy: { a: [-0.95, -1.3], b: [-0.2, 1.3], core: [-1.0, -2.0] }, nebula: { at: [-0.42, 0.8], radius: 0.09 }, aurora: { at: [1.35, 0.3], span: 1.2 } }),
  fun: variant(mirror(PAGE), { seed: 17, galaxy: { a: [1.1, -0.9], b: [0.25, 1.3], core: [1.5, -1.9] }, aurora: { at: [-1.5, 0.2], wave: 1.8 } }),
  blog: variant(mirror(PAGE), { seed: 41, amounts: { aurora: 0.6, galaxy: 0.8 }, aurora: { at: [-1.6, -0.1] } }),
  daily: variant(PAGE, { seed: 3, amounts: { aurora: 0.85, galaxy: 0.75 }, galaxy: { a: [-1.1, -0.2], b: [-0.55, 1.35], core: [-1.6, -1.6] }, aurora: { at: [1.3, 0.25], span: 1.15 } }),
});
export const SKYFIELD_PRESET_NAMES = Object.freeze(Object.keys(SKYFIELD_PRESETS));

// A preset plus what its seed decides (sky.js createSky's order).
function resolvePreset(name, seed) {
  const p = Object.hasOwn(SKYFIELD_PRESETS, name) && SKYFIELD_PRESETS[name];
  if (!p) throw new TypeError(`skyfield: unknown preset "${name}" (${SKYFIELD_PRESET_NAMES.join(', ')})`);
  const s = (seed === null || seed === undefined || !Number.isFinite(Number(seed)) ? p.seed : Number(seed)) >>> 0;
  const rnd = mulberry32(s * 2654435761 + 1);
  const rots = [0, 1, 2, 3, 4].map(() => randomRotation(rnd));
  return { ...p, name, seed: s, rots, salt: Math.floor(rnd() * 16777215), seedOff: [rnd() * 97, rnd() * 97, rnd() * 97], phase: rnd() * 6.283 };
}

// Camera angles (deg): scroll 0..1 (0.5 = rest pose), pointer -1..1 (y down).
const viewAngles = (m, scroll, px, py) => ({ pitch: m.pitch + m.travel[0] * (0.5 - scroll) - 0.7 * py, yaw: m.yaw + m.travel[1] * (scroll - 0.5) + 1.1 * px });

// --- shaders

const VERT = `#version 300 es
uniform mat3 uCam;
uniform vec2 uTan;
out vec3 vDir;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)) * 2.0 - 1.0;
  vDir = uCam * vec3(p * uTan, -1.0);
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

function fragmentSource(tier) {
  // octave budgets per tier (sky.js tiers 0..2): every loop bound is a constant
  const [go, du, no, nr, an, d1] = [[2, 1, 2, 1, 1, 300], [2, 3, 3, 2, 2, 400], [5, 5, 4, 3, 3, 400]][tier];
  return `#version 300 es
precision highp float;
precision highp int;
#define TIER ${tier}
#define PI 3.14159265
#define TAU 6.28318531
#define HERO_N ${HERO_N}
#define ZONE_N ${ZONE_N}
#define GAL_OCT ${go}
#define DUST_OCT ${du}
#define NEB_OCT ${no}
#define NEB_RID ${nr}
#define AUR_N ${an}
#define D1_N ${d1}.0
#define D3_N 640.0

in vec3 vDir;
out vec4 fragColor;

uniform float uGalaxy, uAurora, uNebula, uStars, uThin, uBase, uExposure, uPeak, uTime;
uniform float uDpr, uDither, uEncode, uSalt, uFeather, uDim, uCeil, uAurWave;
uniform mat3 uStarR[5];
uniform vec3 uSeedOff, uGalPole, uGalCore;
uniform vec4 uGalShape, uNebCenter, uNebT1, uNebT2, uAurFrame, uAurShape;
uniform vec4 uZone[ZONE_N];
uniform vec4 uHeroPos[HERO_N], uHeroCol[HERO_N];

// palette: sky.js SKY_PALETTE (sRGB hex, baked as linear light)
const vec3 SKY_DEEP = ${gVec('#03071c')};
const vec3 SKY_BLUE = ${gVec('#0a1846')};
const vec3 SKY_INDIGO = ${gVec('#140f44')};
const vec3 GAL_OUTER = ${gChroma('#3a3fb0')};
const vec3 GAL_VIOLET = ${gChroma('#6f4fdc')};
const vec3 GAL_MAUVE = ${gChroma('#a68ef2')};
const vec3 GAL_BLUE = ${gChroma('#8ea4ff')};
const vec3 GAL_PINK = ${gChroma('#ff96c4')};
const vec3 GAL_PEACH = ${gChroma('#ffd0b0')};
const vec3 GAL_WHITE = ${gChroma('#e6deff')};
const vec3 AUR_EDGE = ${gVec('#c8ffe4')};
const vec3 AUR_BODY = ${gVec('#12f0a8')};
const vec3 AUR_TEAL = ${gVec('#0edcd2')};
const vec3 AUR_VIOLET = ${gVec('#a457ff')};
const vec3 NEB_ROSE = ${gVec('#f2456c')};
const vec3 NEB_DEEP = ${gVec('#8a1a40')};
const vec3 NEB_BLUE = ${gVec('#b4d2ff')};
const vec3 NEB_CORE = ${gVec('#ffe8f0')};
const vec3 STAR_BLUE = ${gVec('#a9c1ff')};
const vec3 STAR_WHITE = ${gVec('#f4f2ff')};
const vec3 STAR_WARM = ${gVec('#ffd8ae')};

const float GAL_GAIN = 0.22;
const float NEB_GAIN = 0.8;
const float AUR_GAIN = 1.2;
// curtains: distance exponent (D * spacing^e), azimuth offset, gain
const vec3 AUR_E = vec3(0.0, 1.0, -0.8);
const vec3 AUR_AZ = vec3(0.0, 0.17, -0.24);
const vec3 AUR_G = vec3(1.0, 0.62, 0.48);
// a reading page drifts slower than the homepage
const float AUR_RATE = 0.8;
const float TWINKLE_RATE = 0.45;
const mat3 OCT3 = mat3(0.00, 0.80, 0.60, -0.80, 0.36, -0.48, -0.60, -0.48, 0.64);
const mat2 OCT2 = mat2(0.80, 0.60, -0.60, 0.80);

float skyLum(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

vec3 skyHash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx) * 2.0 - 1.0;
}

vec2 skyHash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy) * 2.0 - 1.0;
}

float skyHash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

uvec3 pcg3d(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  v ^= v >> 16u;
  return v;
}

// gradient noise, quintic fade; G3/G2: one lattice corner's contribution
#define G3(o) dot(skyHash33(i + o), f - o)
#define G2(o) dot(skyHash22(i + o), f - o)
float gnoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = p - i;
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 e = vec2(1.0, 0.0);
  return mix(mix(mix(G3(e.yyy), G3(e.xyy), u.x), mix(G3(e.yxy), G3(e.xxy), u.x), u.y),
             mix(mix(G3(e.yyx), G3(e.xyx), u.x), mix(G3(e.yxx), G3(e.xxx), u.x), u.y), u.z);
}

float gnoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 e = vec2(1.0, 0.0);
  return mix(mix(G2(e.yy), G2(e.xy), u.x), mix(G2(e.yx), G2(e.xx), u.x), u.y);
}

float fbmGal(vec3 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < GAL_OCT; i++) {
    s += a * gnoise3(p);
    p = OCT3 * p * 2.03 + vec3(1.7, 9.2, 4.1);
    a *= 0.68;
  }
  return s;
}

// self-warped fbm: x = cloud body, y = thin filaments
vec2 dustGal(vec3 p) {
  float s = 0.0;
  float r = 0.0;
  float a = 0.5;
  for (int i = 0; i < DUST_OCT; i++) {
    float n = gnoise3(p);
    s += a * n;
    float k = clamp(1.0 - 4.0 * abs(n), 0.0, 1.0);
    r += (i > 0 ? a : 0.0) * k * k;
    p = OCT3 * p * 2.13 + vec3(4.3, 1.1, 7.9) + vec3(1.2, -0.9, 0.7) * n;
    a *= 0.64;
  }
  return vec2(s, r);
}

float fbmNeb(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < NEB_OCT; i++) {
    s += a * gnoise2(p);
    p = OCT2 * p * 2.07 + vec2(3.1, 7.3);
    a *= 0.58;
  }
  return s;
}

vec2 ridgeNeb(vec2 p) {
  float r = 0.0;
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < NEB_RID; i++) {
    float n = gnoise2(p);
    s += a * n;
    float k = clamp(1.0 - 7.0 * abs(n), 0.0, 1.0);
    r += a * k * k;
    p = OCT2 * p * 2.13 + vec2(2.9, 6.1);
    a *= 0.55;
  }
  return vec2(r, s);
}

vec3 baseSky(vec3 c) {
#if TIER >= 1
  float n = gnoise3(c * 1.1 + uSeedOff * 0.11);
#else
  float n = 0.3 * dot(c, vec3(0.48, 0.60, -0.64));
#endif
  float hue = smoothstep(-0.6, 0.6, dot(c, vec3(0.62, -0.46, 0.64)) - 0.9 * n);
  return mix(SKY_DEEP, mix(SKY_BLUE, SKY_INDIGO, hue), clamp(0.6 + 1.2 * n, 0.0, 1.0)) * uBase;
}

// The Milky Way around the great circle with pole uGalPole, core toward uGalCore.
void galaxyField(vec3 c, float pxA, out vec3 glow, out float trans, out float dens) {
  trans = 1.0;
  float W = uGalShape.x;
  float sb = dot(c, uGalPole);
  vec3 e2 = cross(uGalPole, uGalCore);
  float lx = dot(c, uGalCore);
  float ly = dot(c, e2);
  float l = (abs(lx) + abs(ly) > 1e-6) ? atan(ly, lx) : 0.0;
  float coreL = exp(-l * l / (uGalShape.y * uGalShape.y));
  float We = W * (1.0 + 0.8 * coreL);
  float bh = sb / (3.0 * We);
  float halo = exp(-bh * bh) * (0.45 + 0.55 * coreL);
  glow = GAL_OUTER * (0.07 * halo);
  dens = 0.18 * halo;
  if (abs(sb) > 4.4 * We) {
    glow *= GAL_GAIN;
    return;
  }
  vec3 p = (c + uGalPole * (sb * 0.9)) * 4.2 + uSeedOff;
#if TIER >= 2
  vec3 pw = p * 0.45;
  vec3 w = vec3(gnoise3(pw + vec3(13.1, 0.0, 0.0)), gnoise3(pw + vec3(0.0, 27.3, 0.0)), gnoise3(pw + vec3(0.0, 0.0, 41.7)));
#elif TIER == 1
  vec3 pw = p * 0.45;
  float w0 = gnoise3(pw + vec3(13.1, 0.0, 0.0));
  float w1 = gnoise3(pw + vec3(0.0, 27.3, 0.0));
  vec3 w = vec3(w0, w1, 0.7 * (w0 - w1));
#else
  vec3 w = 0.45 * sin(p.yzx * 1.3 + vec3(0.0, 2.1, 4.2));
#endif
  vec3 q = p + w * 2.4;
  float cl = fbmGal(q);
  float bb = (sb + We * (0.8 * w.x + 0.3 * cl)) / We;
  float prof = 0.72 * exp(-bb * bb) + 0.28 * exp(-0.25 * bb * bb);
  float longi = 0.34 + 0.66 * coreL + 0.18 * w.y;

  // dust: rift lane plus smoky self-warped clouds and threads
  float dm = 1.0 - smoothstep(1.2, 3.0, abs(sb) / We);
  float tau = 0.0;
  if (dm > 0.0) {
    vec3 pdu = (c + uGalPole * (sb * 0.5)) * 9.0 + uSeedOff.zxy + w * 1.6;
    vec2 rd = dustGal(pdu);
    float rb = (sb - We * (0.05 + 0.4 * w.z)) / (0.6 * We);
    float lane = exp(-rb * rb);
    float df = rd.x + 0.2 * lane - 0.07 - 0.16 * cl;
    float body = smoothstep(-0.14, 0.3, df);
    float fil = smoothstep(0.22, 0.8, rd.y) * smoothstep(-0.32, -0.04, df) * (1.0 - body);
    tau = uGalShape.w * dm * ((2.6 * body * body + 0.2 * body) * (0.35 + 0.65 * max(lane, 0.6 * prof)) + 0.9 * fil * (0.3 + 0.7 * prof));
  }
  trans = exp(-tau);

  float clump = exp(2.3 * cl);
  float bulge = coreL * exp(-sb * sb / (0.5 * We * We)) * (0.5 + 0.5 * clump);
  float hl = l / (0.32 * uGalShape.y);
  float hot = exp(-hl * hl - sb * sb / (0.22 * We * We)) * (0.6 + 0.4 * clump);
  float edge = 1.0 - smoothstep(3.2, 4.4, abs(sb) / We);
  float I = (prof * longi * clump + 1.5 * bulge + 2.4 * hot) * edge;
#if TIER >= 1
  // unresolved stars: a fine mottling of bright clouds, gone under ~2 px
  float gA = smoothstep(1.6, 3.2, 1.0 / (170.0 * pxA)) * smoothstep(0.05, 0.5, I);
  if (gA > 0.0) {
    float gn = gnoise3(c * 170.0 + uSeedOff * 2.3);
#if TIER >= 2
    gn = 0.75 * gn + 0.6 * gnoise3(OCT3 * c * 71.0 + uSeedOff.yzx * 1.7);
    I *= mix(1.0, 0.62 * exp(1.6 * gn) + 0.28, gA);
#else
    I *= mix(1.0, 0.7 * exp(1.0 * gn) + 0.25, gA);
#endif
  }
#endif
  vec3 tint = mix(GAL_OUTER, GAL_VIOLET, smoothstep(0.05, 0.45, I));
  tint = mix(tint, GAL_MAUVE, 0.7 * smoothstep(0.35, 1.0, I));
  tint = mix(tint, GAL_BLUE, 0.4 * smoothstep(0.05, 0.45, w.z) * (1.0 - coreL));
  tint = mix(tint, GAL_WHITE, 0.6 * smoothstep(0.7, 1.6, I) * (1.0 - coreL * coreL));
  tint = mix(tint, GAL_PINK, coreL * coreL * smoothstep(0.4, 1.2, I));
  tint = mix(tint, GAL_PEACH, coreL * coreL * smoothstep(1.3, 2.6, I));
  vec3 ext = exp(-tau * vec3(0.94, 1.0, 1.04));
  glow = (glow + tint * I) * ext * GAL_GAIN;
  dens = (dens + (prof * (0.2 + 0.5 * min(clump, 1.8)) + 0.6 * bulge + 0.4 * hot) * edge) * trans;
}

// One small emission cloud: rose gas, wisps, dark lanes, a pale-blue front.
vec3 nebulaField(vec3 c, out float tau) {
  tau = 0.0;
  float cd = dot(c, uNebCenter.xyz);
  if (cd < uNebT1.w) return vec3(0.0);
  vec2 p = vec2(dot(c, uNebT1.xyz), dot(c, uNebT2.xyz)) / (cd * uNebCenter.w);
  vec2 o = uSeedOff.xy * 0.37;
  vec2 w = vec2(gnoise2(p * 1.2 + o), gnoise2(p * 1.2 + o + vec2(5.2, 1.3)));
  vec2 q = p + w * 0.55;
  float r = length(q * vec2(0.8, 1.25));
  float env = exp(-1.8 * r * r) * (1.0 - smoothstep(0.9, 1.6, r));
  if (env < 0.002) return vec3(0.0);
  float body = fbmNeb(q * 2.2 + o.yx);
  float den = clamp(0.4 + 3.2 * body, 0.0, 1.6);
  float detail = smoothstep(0.08, 0.2, uNebCenter.w);
  vec2 rd = ridgeNeb(p * 3.0 + w * 0.25 + o * 1.7);
  float wisp = clamp(rd.x * 1.5, 0.0, 1.0) * detail;
  float dk = clamp(1.0 - 3.2 * abs(gnoise2(q * 3.2 + o + 9.1) + 0.12 * rd.y), 0.0, 1.0);
  dk = dk * dk * dk * detail;
  tau = env * (2.2 * dk * smoothstep(0.2, 0.6, den) + 1.4 * smoothstep(0.06, 0.2, -body - 0.03) + 0.5);
  float front = smoothstep(-0.1, 0.5, 0.75 * q.x - 0.65 * q.y + 0.4 * w.x) * (1.0 - smoothstep(0.5, 1.1, r));
  float core = exp(-7.0 * r * r);
  float I = env * den * (0.7 + 0.5 * wisp) * (1.0 + 0.6 * front) * (1.0 + 1.5 * core);
  float bl = smoothstep(0.35, 0.75, front * (0.7 + 0.5 * wisp)) * smoothstep(0.1, 0.5, I);
  vec3 rose = mix(NEB_DEEP, NEB_ROSE, smoothstep(0.05, 0.45, I));
  rose = mix(rose, NEB_CORE, 0.75 * core * smoothstep(0.5, 1.5, I));
  vec3 col = mix(rose, NEB_BLUE * 1.3, bl) * I;
  return col * (exp(-0.9 * tau) * NEB_GAIN);
}

// Curtains: thin vertical sheets hanging at altitude uAurShape.x along
// wandering arcs on a flat earth (100 km units); rays run up each sheet.
vec3 auroraField(vec3 d, float q) {
  float ch = max(length(d.xz), 1e-5);
  float tanE = d.y / ch;
  float az = (length(d.xz) > 1e-5) ? atan(d.x, -d.z) : 0.0;
  float span = uAurFrame.w;
  float t = uTime * AUR_RATE;
  vec3 acc = vec3(0.0);
  for (int k = 0; k < AUR_N; k++) {
    float fk = float(k);
    float a = az - uAurFrame.x - AUR_AZ[k];
    a -= TAU * floor((a + PI) / TAU);
    float env = 1.0 - smoothstep(0.5 * span, span, abs(a));
    if (env <= 0.0) continue;
    float ca = cos(a);
    float sa = sin(a);
    float sq = sqrt(ca * ca + 0.08);
    float cc = 0.5 * (ca + sq);
    float dcc = -0.5 * sa * (1.0 + ca / sq);
    float ph = uAurShape.w + fk * 2.17;
    float aw = a * uAurWave;
    float a1 = aw * 2.7 + ph + t * 0.031;
    float a2 = aw * 6.1 + ph * 1.9 - t * 0.047;
    float a3 = aw * 13.3 + ph * 3.3 + t * 0.071;
    float A = uAurShape.z;
    float g = 1.0 + A * (sin(a1) + 0.5 * sin(a2) + 0.25 * sin(a3));
#if TIER >= 2
    g += 0.25 * A * gnoise2(vec2(aw * 12.0 + fk * 7.1, ph + t * 0.02));
#endif
    float gp = A * uAurWave * (2.7 * cos(a1) + 3.05 * cos(a2) + 3.325 * cos(a3));
    float rho = uAurFrame.y * pow(uAurFrame.z, AUR_E[k]) * g / cc;
    float h = rho * tanE - uAurShape.x;
    // under a quiet zone the curtain is out of focus: soft lower edge, no hem line
    float soft = 0.06 + 0.3 * q;
    if (h < -soft - 0.01) continue;
    float lg = gp / g - dcc / cc;
    float fold = min(sqrt(1.0 + lg * lg), 4.0);
    vec2 X = rho * vec2(sa, ca) + uSeedOff.xy * (0.13 + 0.07 * fk) + vec2(t * 0.012, 0.0);
    float nl = gnoise2(X * 1.7);
    float nm = gnoise2(X * 13.0 + 3.7);
    float rm = clamp(1.0 - 2.6 * abs(nm), 0.0, 1.0);
    float rays = 0.35 + 0.65 * rm * rm;
#if TIER >= 2
    float nf = gnoise2(X * 40.0 + 9.1);
    float rf = clamp(1.0 - 2.4 * abs(nf), 0.0, 1.0);
    rays *= 0.65 + 0.5 * rf;
#endif
    float patchy = smoothstep(-0.25, 0.3, nl + 0.1);
    float decay = uAurShape.y * (0.5 + 0.9 * smoothstep(-0.35, 0.35, nl + 0.6 * nm));
    float hp = max(h, 0.0);
    float lower = smoothstep(-soft, 0.015, h);
    float body = lower * exp(-hp / decay);
    float hem = lower * exp(-hp / 0.03) * (1.0 - q);
    float hemGlow = smoothstep(-soft - 0.01, 0.0, h) * exp(-hp / 0.1);
    float top = lower * smoothstep(0.4, 1.2, h) * exp(-hp / (2.6 * decay));
    float rr = mix(1.0, rays, 0.45 + 0.55 * smoothstep(0.0, 0.3, h));
    vec3 cb = mix(AUR_BODY, AUR_TEAL, smoothstep(0.25, 0.9, h));
    float I = env * (0.1 + 0.9 * patchy) * fold * AUR_G[k];
    acc += I * (cb * (body * rr + 0.45 * hemGlow) + AUR_EDGE * (0.8 * hem * rr) + AUR_VIOLET * (0.45 * top * (0.5 + 0.5 * rays)));
  }
  return acc * AUR_GAIN;
}

vec2 cubeUV(vec3 v, out float face) {
  vec3 a = abs(v);
  if (a.x >= a.y && a.x >= a.z) {
    face = v.x >= 0.0 ? 0.0 : 1.0;
    return v.yz / a.x;
  }
  if (a.y >= a.z) {
    face = v.y >= 0.0 ? 2.0 : 3.0;
    return v.zx / a.y;
  }
  face = v.z >= 0.0 ? 4.0 : 5.0;
  return v.xy / a.z;
}

// equal-angle cube-sphere grid; m = metric (angle^2 per grid offset)
vec2 starGrid(vec3 c, mat3 R, float N, out vec3 m, out float face) {
  vec3 v = R * c;
  vec2 uv = cubeUV(v, face);
  vec2 st = atan(uv) * (4.0 / PI);
  vec2 J = (PI / 4.0) * (1.0 + uv * uv) * (2.0 / N);
  float r2 = 1.0 + dot(uv, uv);
  float ir4 = 1.0 / (r2 * r2);
  m = vec3((1.0 + uv.y * uv.y) * J.x * J.x, -uv.x * uv.y * J.x * J.y, (1.0 + uv.x * uv.x) * J.y * J.y) * ir4;
  return (st * 0.5 + 0.5) * N;
}

// L: x = flux, y = flux exponent, z = size (CSS px sigma), w = twinkle
vec3 starPoint(uvec3 h, vec2 cell, vec2 g, vec3 m, float invPx2, float jit, float occ, vec4 L) {
  float pres = float(h.x >> 16u) * (1.0 / 65536.0);
  float on = clamp((occ - pres) * 16.0, 0.0, 1.0);
  if (on <= 0.0) return vec3(0.0);
  vec2 rp = vec2(float(h.x & 65535u), float(h.y >> 16u)) * (1.0 / 65536.0);
  vec2 dg = cell + 0.5 + jit * (2.0 * rp - 1.0) - g;
  float d2 = (m.x * dg.x * dg.x + 2.0 * m.y * dg.x * dg.y + m.z * dg.y * dg.y) * invPx2;
  float br = float(h.y & 65535u) * (1.0 / 65536.0);
  float tmp = float(h.z >> 16u) * (1.0 / 65536.0);
  float tw = float(h.z & 65535u) * (1.0 / 65536.0);
  float rel = 0.06 + 0.94 * pow(br, L.y);
  float s = L.z * uDpr * (0.85 + 0.5 * rel);
  float s2 = s * s + 0.083;
  float v = exp(-0.5 * d2 / s2);
  vec3 tc = mix(STAR_BLUE, STAR_WHITE, smoothstep(0.0, 0.55, tmp));
  tc = mix(tc, STAR_WARM, smoothstep(0.7, 1.0, tmp));
  float twinkle = 1.0 + L.w * sin(uTime * TWINKLE_RATE * (1.3 + 2.6 * tw) + tw * TAU);
  return tc * (L.x * rel * v * on * twinkle);
}

vec3 layerDense(vec3 c, mat3 R, float N, uint salt, float occ, vec4 L, float invPx2) {
  vec3 m;
  float face;
  vec2 g = starGrid(c, R, N, m, face);
  vec2 ci = floor(g);
  vec2 o = step(vec2(0.5), g - ci) - 1.0;
  uint fs = (uint(face) << 24u) ^ salt;
  vec3 acc = vec3(0.0);
  for (int j = 0; j < 2; j++) {
    for (int i = 0; i < 2; i++) {
      vec2 cell = ci + o + vec2(float(i), float(j));
      if (cell.x < 0.0 || cell.y < 0.0 || cell.x >= N || cell.y >= N) continue;
      uvec3 h = pcg3d(uvec3(uint(cell.x), uint(cell.y), fs));
      acc += starPoint(h, cell, g, m, invPx2, 0.5, occ, L);
    }
  }
  return acc;
}

vec3 layerSparse(vec3 c, mat3 R, float N, uint salt, float occ, vec4 L, float invPx2) {
  vec3 m;
  float face;
  vec2 g = starGrid(c, R, N, m, face);
  vec2 cell = clamp(floor(g), vec2(0.0), vec2(N - 1.0));
  uint fs = (uint(face) << 24u) ^ salt;
  uvec3 h = pcg3d(uvec3(uint(cell.x), uint(cell.y), fs));
  return starPoint(h, cell, g, m, invPx2, 0.3, occ, L);
}

vec3 starField(vec3 c, float pxA, float dens, float trans) {
  float invPx2 = 1.0 / (pxA * pxA);
  uint salt = uint(uSalt);
  vec3 acc = vec3(0.0);
  float kd = clamp(0.00105 / (pxA * uDpr), 0.6, 1.0) * uThin;
  acc += layerDense(c, uStarR[0], D1_N, salt + 11u, kd * (0.1 + 0.9 * dens), vec4(0.24 + 0.3 * dens, 2.6, 0.4, 0.0), invPx2) * trans;
#if TIER >= 2
  acc += layerDense(c, uStarR[1], 250.0, salt + 23u, kd * (0.07 + 0.5 * dens), vec4(0.32 + 0.3 * dens, 3.0, 0.45, 0.0), invPx2) * trans;
  if (dens > 0.03) acc += layerDense(c, uStarR[2], D3_N, salt + 37u, kd * min(1.05 * dens, 0.95), vec4(0.3, 2.2, 0.36, 0.0), invPx2) * trans;
#endif
#if TIER >= 1
  acc += layerSparse(c, uStarR[3], 120.0, salt + 41u, (0.14 + 0.14 * dens) * uThin, vec4(0.42, 3.5, 0.5, 0.1), invPx2) * mix(1.0, trans, 0.7);
#endif
  acc += layerSparse(c, uStarR[4], 40.0, salt + 53u, 0.18, vec4(1.0, 7.0, 0.62, 0.12), invPx2) * mix(1.0, trans, 0.4);
  return acc;
}

// spike stars, placed in screen space by the CPU (crisp, screen-aligned)
vec3 heroStars(vec2 fc) {
  vec3 acc = vec3(0.0);
  for (int i = 0; i < HERO_N; i++) {
    vec4 P = uHeroPos[i];
    if (P.z < 0.5) continue;
    vec4 C = uHeroCol[i];
    vec2 dv = fc - P.xy;
    float len = 12.0 * uDpr * sqrt(C.a);
    float reach = 6.0 * len;
    if (abs(dv.x) > reach || abs(dv.y) > reach) continue;
    float sc = P.w * uDpr;
    float r2 = dot(dv, dv);
    float core = exp(-0.5 * r2 / (sc * sc + 0.083));
    float halo = 0.07 * exp(-sqrt(r2) / (5.0 * sc));
    float w2 = 0.2 * uDpr * uDpr + 0.083;
    vec2 a = abs(dv);
    float spikes = exp(-a.x / len) * exp(-0.5 * a.y * a.y / w2) + exp(-a.y / len) * exp(-0.5 * a.x * a.x / w2);
    acc += C.rgb * (C.a * (core + halo + 0.5 * spikes));
  }
  return acc;
}

// quiet zones (reading column): 1 inside a box, feathered to 0 outside
float quietMask(vec2 fc) {
  float q = 0.0;
  for (int i = 0; i < ZONE_N; i++) {
    vec4 z = uZone[i];
    if (z.z <= z.x) continue;
    vec2 qd = abs(fc - 0.5 * (z.xy + z.zw)) - 0.5 * (z.zw - z.xy);
    float dist = length(max(qd, 0.0)) + min(max(qd.x, qd.y), 0.0);
    q = max(q, 1.0 - smoothstep(0.0, uFeather, dist));
  }
  return q;
}

void main() {
  vec3 d = normalize(vDir);
  float pxA = max(0.5 * (length(dFdx(d)) + length(dFdy(d))), 1e-6);
  vec3 base = baseSky(d);
  vec3 feat = vec3(0.0);
  float trans = 1.0;
  float dens = 0.0;
  if (uGalaxy > 0.0) {
    vec3 gg;
    float tr;
    float de;
    galaxyField(d, pxA, gg, tr, de);
    feat = gg * uGalaxy;
    trans = mix(1.0, tr, min(uGalaxy, 1.0));
    dens = de * uGalaxy;
  }
  if (uNebula > 0.0) {
    float nt;
    vec3 nb = nebulaField(d, nt);
    float nTr = exp(-nt * uNebula);
    feat = feat * nTr + nb * uNebula;
    trans *= nTr;
  }
  float q = quietMask(gl_FragCoord.xy);
  vec3 aur = vec3(0.0);
  if (uAurora > 0.0 && d.y > 0.0) aur = auroraField(d, q) * uAurora;
  vec3 st = vec3(0.0);
  if (uStars > 0.0) st = (starField(d, pxA, dens, trans) + heroStars(gl_FragCoord.xy)) * uStars;

  float k = uDim * q;
  feat = mix(feat, vec3(skyLum(feat)), 0.25 * q) * (1.0 - k);
  // the aurora's ghost turns cyan-blue under a zone: green stays the page's accent
  aur = mix(aur, skyLum(aur) * vec3(0.3, 0.95, 1.9), 0.6 * q) * (1.0 - min(1.2 * k, 0.96));
  st *= 1.0 - 0.6 * k;
  base *= 1.0 - 0.2 * q;

  vec3 col = (base + feat + aur + st) * uExposure;
  col = uPeak * (1.0 - exp(-col / uPeak));
  // reading ceiling: in a zone luminance stays under uCeil; over the feather
  // it falls from uPeak in log space (an even fade to the eye)
  float cap = exp(mix(log(uPeak), log(uCeil), q));
  float L = skyLum(col);
  float kn = 0.6 * cap;
  if (q > 0.0 && L > kn) col *= (kn + (cap - kn) * (1.0 - exp(-(L - kn) / (cap - kn)))) / L;
  if (uEncode > 0.5) {
    col = max(col, vec3(1e-7));
    col = mix(col * 12.92, 1.055 * pow(col, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), col));
  }
  float dn = skyHash12(gl_FragCoord.xy) + skyHash12(gl_FragCoord.xy + 71.37) - 1.0;
  fragColor = vec4(col + dn * (uDither / 255.0), 1.0);
}
`;
}

// --- frame state

// Every uniform of one frame, { name: [type, value] }. v: w, h, dpr (buffer px,
// and per CSS px), pitch, yaw (deg), time, zones ([x0, y0, x1, y1], buffer px,
// y up), feather, dim, ceiling, encode, dither. Pure: tools/ and tests use it.
function frameUniforms(m, v) {
  const aspect = v.w / Math.max(1, v.h);
  const ty = Math.tan((m.fov * DEG) / 2) * Math.pow(aspect / 1.6, -0.3);
  const tx = ty * aspect;
  const rest = basis(m.pitch * DEG, m.yaw * DEG);
  const D = (p) => rayAt(rest, tx, ty, p[0], p[1]);
  const cam = basis(v.pitch * DEG, v.yaw * DEG);
  const { amounts: A, galaxy: G, nebula: N, aurora: Au } = m;

  const pole = norm(cross(D(G.a), D(G.b)));
  const kc = D(G.core);
  const n = D(N.at);
  const t1 = norm(cross(Math.abs(n[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0], n));
  const t2 = cross(n, t1);
  const [cr, sr] = [Math.cos(N.roll), Math.sin(N.roll)];
  const ad = D(Au.at);
  const tanE = Math.max(0.03, ad[1] / Math.hypot(ad[0], ad[2]));

  const [pos, col, zones] = [[], [], []];
  for (let i = 0; i < HERO_N; i++) {
    const h = m.heroes[i];
    const d = h ? D(h) : cam.b;
    const z = dot(d, cam.f);
    const x = z > 1e-4 ? ((dot(d, cam.r) / z / tx) * 0.5 + 0.5) * v.w : -1e4;
    const y = z > 1e-4 ? ((dot(d, cam.u) / z / ty) * 0.5 + 0.5) * v.h : -1e4;
    const mg = 200 * v.dpr;
    pos.push(x, y, x > -mg && x < v.w + mg && y > -mg && y < v.h + mg ? 1 : 0, h ? 0.75 + 0.45 * h[2] : 1);
    col.push(...(h ? [...hexLin(h[3]), h[2]] : [0, 0, 0, 0]));
  }
  for (let i = 0; i < ZONE_N; i++) zones.push(...(v.zones[i] || [0, 0, -1, -1]));

  const f = { uGalaxy: A.galaxy, uAurora: A.aurora, uNebula: A.nebula, uStars: A.stars, uThin: A.thin, uBase: A.base, uExposure: A.exposure, uPeak: A.peak, uTime: v.time, uDpr: v.dpr, uDither: v.dither ?? 1, uEncode: v.encode ?? 1, uSalt: m.salt, uFeather: Math.max(1, v.feather), uDim: v.dim, uCeil: Math.max(0.002, v.ceiling), uAurWave: Au.wave ?? 1 };
  return {
    ...Object.fromEntries(Object.entries(f).map(([k, x]) => [k, ['f', x]])),
    uCam: ['m3', [...cam.r, ...cam.u, ...cam.b]],
    uTan: ['v2', [tx, ty]],
    uStarR: ['m3a', m.rots.flat()],
    uSeedOff: ['v3', m.seedOff],
    uGalPole: ['v3', pole],
    uGalCore: ['v3', norm(add(kc, scale(pole, -dot(kc, pole))))],
    uGalShape: ['v4', [G.width, G.coreLength, 1, G.dust]],
    uNebCenter: ['v4', [...n, N.radius]],
    uNebT1: ['v4', [...add(scale(t1, cr), scale(t2, sr)), Math.cos(Math.min(2.2 * N.radius, 1.35))]],
    uNebT2: ['v4', [...add(scale(t2, cr), scale(t1, -sr)), 0]],
    uAurFrame: ['v4', [Math.atan2(ad[0], -ad[2]), (Au.base * 1.02) / tanE, Au.spacing, Au.span]],
    uAurShape: ['v4', [Au.base, Au.decay, Au.folds, m.phase]],
    uZone: ['v4a', zones],
    uHeroPos: ['v4a', pos],
    uHeroCol: ['v4a', col],
  };
}

// Buffer px per CSS px: a share of the device pixels by tier, within a budget.
function bufferScale(tier, dpr, cssW, cssH, governor = 1) {
  let s = Math.min(Math.max(dpr || 1, 1), 2) * [0.5, 0.6, 0.75][tier] * governor;
  const budget = [0.45e6, 1e6, 2e6][tier];
  if (cssW * cssH * s * s > budget) s *= Math.sqrt(budget / (cssW * cssH * s * s));
  return Math.max(0.25, s);
}

// --- mount

function autoTier(W) {
  const nav = W.navigator || {};
  const cores = nav.hardwareConcurrency || 8;
  if (cores <= 2 || (nav.deviceMemory && nav.deviceMemory <= 2)) return 0;
  return cores <= 4 || (W.matchMedia && W.matchMedia('(pointer: coarse)').matches) ? 1 : 2;
}

/**
 * Draw the sky into `canvas` (sized by CSS, usually fixed behind the page).
 * Returns at once: WebGL2 and the shader start when the browser is idle; the
 * canvas fades in after its first frame. Without WebGL2 it stays empty.
 * Options and returned API: README.md.
 */
export function mountSkyfield(canvas, options = {}) {
  const W = globalThis;
  const o = { preset: 'page', fps: 30, feather: 160, dim: 0.8, ceiling: 0.018, fade: 1200, opacity: 1, ...options };
  const autoT = o.tier === undefined || o.tier === 'auto';
  let model = resolvePreset(o.preset, o.seed);
  let tier = autoT ? autoTier(W) : Math.min(2, Math.max(0, Math.round(Number(o.tier)) || 0));
  const S = { status: 'pending', frames: 0, compileMs: 0, drawMs: 0, interval: 0, scale: 0, governor: 1, steps: 0, paused: false, held: false, hidden: false, offscreen: false, lost: false, software: false };
  const now = () => (W.performance ? W.performance.now() : Date.now());
  const raf = (f) => W.requestAnimationFrame(f);
  const ds = (v) => canvas.dataset && (canvas.dataset.skyfield = v);
  let [gl, prog, loc, frameId, pollId, startId, last, lastDraw, shown, dirty, time, zones] = [null, null, {}, 0, 0, 0, 0, 0, false, true, model.still, null];
  let css = { w: 0, h: 0, left: 0, top: 0 };
  const target = { scroll: 0.5, px: 0, py: 0 };
  const cur = { ...target };
  const gaps = [];
  let [minGap, slow, resolveReady] = [1e9, 0, null];
  const ready = new Promise((r) => (resolveReady = r));
  const off = [];
  const on = (t, type, fn, opt) => {
    if (!t || !t.addEventListener) return;
    t.addEventListener(type, fn, opt);
    off.push(() => t.removeEventListener(type, fn, opt));
  };
  const mq = W.matchMedia && W.matchMedia('(prefers-reduced-motion: reduce)');
  const still = () => !!(mq && mq.matches) || S.software;
  const live = () => prog && S.status === 'running' && !S.paused && !S.hidden && !S.offscreen && !S.lost;
  const kick = () => {
    dirty = true;
    if (!frameId && live()) frameId = raf(frame);
  };
  if (canvas.style) canvas.style.opacity = '0';
  ds('pending');

  function measure() {
    const r = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : {};
    css = { w: canvas.clientWidth || r.width || 0, h: canvas.clientHeight || r.height || 0, left: r.left || 0, top: r.top || 0 };
    S.scale = bufferScale(tier, W.devicePixelRatio, css.w, css.h, S.governor);
    const [bw, bh] = [Math.max(1, Math.round(css.w * S.scale)), Math.max(1, Math.round(css.h * S.scale))];
    if (canvas.width !== bw || canvas.height !== bh) [canvas.width, canvas.height] = [bw, bh];
    kick();
  }

  // Quiet zones in buffer px (y up): an Element is a box, measured every frame;
  // { left, right } or { element, column: true } is a full-height column.
  function zoneRects() {
    const s = S.scale;
    const col = (l, r) => [(l - css.left) * s, -1e5, (r - css.left) * s, 1e5];
    const box = (l, t, r, b) => [(l - css.left) * s, (css.h - (b - css.top)) * s, (r - css.left) * s, (css.h - (t - css.top)) * s];
    if (!zones) {
      const w = Math.min(Math.max(css.w * 0.62, 320), 1000);
      return [col(css.left + (css.w - w) / 2, css.left + (css.w + w) / 2)];
    }
    return zones.slice(0, ZONE_N).map((z) => {
      const el = z && (z.getBoundingClientRect ? z : z.element);
      if (el) {
        const r = el.getBoundingClientRect();
        return z.column ? col(r.left, r.right) : box(r.left, r.top, r.right, r.bottom);
      }
      const l = z.left ?? z.x ?? 0;
      const r = z.right ?? l + (z.width ?? 0);
      const t = z.top ?? z.y;
      return t === undefined ? col(l, r) : box(l, t, r, z.bottom ?? t + (z.height ?? 0));
    });
  }

  function draw() {
    const t0 = now();
    const a = viewAngles(model, still() ? 0.5 : cur.scroll, still() ? 0 : cur.px, still() ? 0 : cur.py);
    const U = frameUniforms(model, { w: canvas.width, h: canvas.height, dpr: S.scale, pitch: a.pitch, yaw: a.yaw, time: still() ? model.still : time, zones: zoneRects(), feather: o.feather * S.scale, dim: o.dim, ceiling: o.ceiling });
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(prog);
    for (const name in U) {
      const [t, v] = U[name];
      const l = loc[name];
      if (!l) continue;
      if (t === 'f') gl.uniform1f(l, v);
      else if (t === 'v2') gl.uniform2fv(l, v);
      else if (t === 'v3') gl.uniform3fv(l, v);
      else if (t[0] === 'v') gl.uniform4fv(l, v);
      else gl.uniformMatrix3fv(l, false, v);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    S.frames++;
    S.drawMs = now() - t0;
    dirty = false;
    if (!shown) {
      shown = true;
      if (canvas.style) {
        canvas.style.transition = still() || !o.fade ? 'none' : `opacity ${o.fade}ms ease-out`;
        canvas.style.opacity = String(o.opacity);
      }
      ds('ready');
      resolveReady(true);
    }
  }

  // When the page misses frames while the sky draws: fewer pixels, then fewer frames.
  function govern(gap) {
    if (S.frames < 90 || still()) return;
    minGap = Math.min(minGap, gap);
    if (gaps.push(gap) < 60) return;
    const med = gaps.sort((x, y) => x - y)[30];
    gaps.length = 0;
    slow = med > 1.5 * minGap + 2 ? slow + 1 : 0;
    if (slow < 2 || S.steps >= 4) return;
    slow = 0;
    S.steps++;
    if (S.governor > 0.6) S.governor *= 0.8;
    else o.fps = Math.max(15, o.fps * 0.66);
    measure();
  }

  function frame(t) {
    frameId = 0;
    if (!live()) return;
    const dt = last ? Math.min(t - last, 100) : 0;
    if (last) govern(t - last);
    last = t;
    // Held (hold(true)): nothing drifts, twinkles or eases, and it redraws only when its zones change, where it was.
    const moving = !still() && !S.held;
    if (!shown) Object.assign(cur, target);
    let easing = false;
    if (moving) {
      // scroll eases over ~0.2 s, the pointer over ~0.6 s: weight, not lag
      for (const k in cur) {
        cur[k] += (target[k] - cur[k]) * (1 - Math.exp(-dt / (k === 'scroll' ? 180 : 600)));
        easing ||= Math.abs(target[k] - cur[k]) > 4e-5;
      }
      time += dt / 1000;
    }
    if ((dirty || moving) && (t - lastDraw >= 1000 / o.fps - 4 || !shown)) {
      if (lastDraw) S.interval = S.interval ? S.interval * 0.9 + (t - lastDraw) * 0.1 : t - lastDraw;
      lastDraw = t;
      draw();
    }
    if (moving || easing || dirty) frameId = raf(frame);
    else last = 0;
  }

  function compile() {
    const t0 = now();
    const p = gl.createProgram();
    const [vs, fs] = [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, fragmentSource(tier)]].map(([type, src]) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      gl.attachShader(p, sh);
      return sh;
    });
    gl.linkProgram(p);
    const ext = gl.getExtension('KHR_parallel_shader_compile');
    const poll = () => {
      pollId = 0;
      if (S.status === 'disposed' || S.lost) return;
      if (ext && !gl.getProgramParameter(p, ext.COMPLETION_STATUS_KHR)) return void (pollId = raf(poll));
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        S.status = 'error';
        S.error = gl.getShaderInfoLog(fs) || gl.getProgramInfoLog(p) || 'link failed';
        ds('error');
        return resolveReady(false);
      }
      [vs, fs].forEach((s) => gl.deleteShader(s));
      prog = p;
      loc = {};
      for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
        const name = gl.getActiveUniform(p, i).name.replace(/\[0\]$/, '');
        loc[name] = gl.getUniformLocation(p, name);
      }
      S.compileMs = now() - t0;
      S.status = 'running';
      gl.bindVertexArray(gl.createVertexArray());
      measure();
    };
    poll();
  }

  function start() {
    startId = 0;
    if (S.status === 'disposed') return;
    gl = canvas.getContext && canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: 'low-power' });
    if (!gl) {
      S.status = 'unsupported';
      ds('unsupported');
      return resolveReady(false);
    }
    try {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      if (/swiftshader|llvmpipe|software|basic render/i.test(String(gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER)))) {
        S.software = true; // one still frame, at the lowest tier
        if (autoT) tier = 0;
      }
    } catch {
      /* the renderer's name is optional */
    }
    on(canvas, 'webglcontextlost', (e) => (e.preventDefault(), (S.lost = true), (prog = null)));
    on(canvas, 'webglcontextrestored', () => ((S.lost = false), compile()));
    const watch = (Ctor, fn) => {
      const ob = W[Ctor] && new W[Ctor](fn);
      if (ob) ob.observe(canvas), off.push(() => ob.disconnect());
    };
    watch('ResizeObserver', measure);
    watch('IntersectionObserver', (es) => {
      S.offscreen = !es[es.length - 1].isIntersecting;
      kick();
    });
    on(W, 'resize', measure);
    const doc = W.document;
    if (doc) {
      const vis = () => {
        S.hidden = doc.visibilityState === 'hidden';
        last = 0;
        kick();
      };
      vis();
      on(doc, 'visibilitychange', vis);
    }
    if (mq) on(mq, 'change', kick);
    compile();
  }

  const unit = (x) => (Number.isFinite(Number(x)) ? Math.min(1, Math.max(-1, Number(x))) : 0);
  const api = {
    ready,
    setScroll(p) {
      target.scroll = Math.max(0, unit(p));
      if (!still() && !S.held) kick();
    },
    setPointer(x, y) {
      [target.px, target.py] = [unit(x), unit(y)];
      if (!still() && !S.held) kick();
    },
    setQuietZones(list) {
      zones = list ? [...list].filter(Boolean) : null;
      kick();
    },
    setPreset(name) {
      model = resolvePreset(name, o.seed);
      time = model.still;
      kick();
    },
    pause: () => ((S.paused = true), (last = 0)),
    resume: () => ((S.paused = false), kick()),
    // Hold the sky still where it is (a visitor's pause; the page's own stillness), or let it move again. Unlike pause(),
    // a held sky still redraws when its quiet zones change, so text keeps the dimmed sky under it.
    hold(on = true) {
      S.held = Boolean(on);
      last = 0;
      kick();
    },
    stats: () => ({ ...S, tier, preset: model.name, seed: model.seed, fps: o.fps, reducedMotion: still(), width: canvas.width, height: canvas.height, cssWidth: css.w, cssHeight: css.h, time, measuredFps: S.interval ? 1000 / S.interval : 0 }),
    dispose() {
      if (S.status === 'disposed') return;
      S.status = 'disposed';
      [frameId, pollId].forEach((id) => id && W.cancelAnimationFrame(id));
      if (startId) W.requestIdleCallback ? W.cancelIdleCallback(startId) : clearTimeout(startId);
      off.forEach((f) => f());
      if (prog) gl.deleteProgram(prog);
      if (gl && gl.getExtension('WEBGL_lose_context')) gl.getExtension('WEBGL_lose_context').loseContext();
      gl = prog = null;
      ds('disposed');
      resolveReady(false);
    },
  };
  startId = W.requestIdleCallback ? W.requestIdleCallback(start, { timeout: 1500 }) : setTimeout(start, 250);
  return api;
}

// For tools/ and the tests, not the page.
export const __skyfield = { VERT, fragmentSource, frameUniforms, resolvePreset, viewAngles, bufferScale, HERO_N, ZONE_N };
