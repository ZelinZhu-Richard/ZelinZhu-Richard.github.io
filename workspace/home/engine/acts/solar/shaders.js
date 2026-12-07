// GLSL for the solar system's bodies (./planets.js builds the materials) and the look table
// each body is drawn from. Pure: no three, no packages, no DOM. Everything is procedural in
// object space (3D noise on the unit sphere), so there are no textures, no UV seams and no
// pinched poles. The one hand-authored input is Earth's coarse land map (EARTH_MAP below).
//
// Conventions. three ShaderMaterial on WebGL2: three prepends `#version 300 es`, the
// matrices, cameraPosition and the `position` attribute, and defines varying, texture2D and
// gl_FragColor; integer types, bit operations, dynamic uniform indexing and fwidth are core.
// Every float literal is written as a float. Colours: acts draw into linear HDR targets and
// nothing tone maps before the film finish (engine/post), so every colour here is linear and
// scene-referred. The table gives sRGB hex picked from NASA/JPL true-colour images, as each
// planet looks under full sun; glslColor() converts to linear when the source is built. Lit
// surfaces stay mostly within 0.05..0.9; the sun is several times over 1 so the finish's
// glow (threshold 0.8) makes its corona.
//
// Object space: the unit sphere, +Y the planet's north pole, longitude = atan(x, z) (east
// toward +X), so a planet spinning about +Y (three's rotation.y) turns west to east as seen
// from outside.
//
// Quality tiers (define TIER): 0 high, 1 medium, 2 low. Lower tiers take fewer noise octaves
// and drop a few layers (Earth's cloud shadows below high; Mercury's finest craters, Mars's
// craters and the clouds' fine texture at low). Octaves also fade
// out on their own where they would be smaller than a pixel (`fp`: the screen footprint of
// the object-space position), so a planet 20 px tall pays for very little noise.
//
// The egg (see planets.js): the main fractures are the edges of a spherical Voronoi diagram
// of 8..16 seed points (eggSeeds; once a crack starts, three to five small cells crowd round
// where it starts, so that many fractures run out from it), warped by fractal lattice noise
// to bend and kink at every scale (eggWarp, twinned in JS so the shards are cut along the
// same lines). Side cracks and hairlines leave them along the edges of a second cell field. The shards' inside faces are a second copy of the
// triangles with reversed winding, collapsed to nothing in the vertex shader until the shell
// splits.

// ------------------------------------------------------------- colour ---

/** @param {number} c sRGB channel 0..1 */
function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/**
 * '#rrggbb' (sRGB) -> linear [r, g, b], optionally scaled.
 * @param {string} hex
 * @param {number} [k]
 * @returns {[number, number, number]}
 */
export function linearRgb(hex, k = 1) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [srgbToLinear(((n >> 16) & 255) / 255) * k, srgbToLinear(((n >> 8) & 255) / 255) * k, srgbToLinear((n & 255) / 255) * k];
}

/** A GLSL float literal. @param {number} x */
function fl(x) {
  const s = String(Math.round(x * 1e5) / 1e5);
  return /[.e]/.test(s) ? s : s + '.0';
}

/**
 * A GLSL vec3 literal of an sRGB hex colour, converted to linear.
 * @param {string} hex
 * @param {number} [k]
 */
export function glslColor(hex, k = 1) {
  const [r, g, b] = linearRgb(hex, k);
  return `vec3(${fl(r)}, ${fl(g)}, ${fl(b)})`;
}

// --------------------------------------------------------------- table ---

/** The sun's light on the planets: colour (sRGB) and strength. The one light there is. */
export const SUNLIGHT = Object.freeze({ color: '#fff8ee', intensity: 1.2 });
/** Night sides: a faint cool fill from the violet-indigo sky (times albedo), and a cool rim. */
export const NIGHT = Object.freeze({ fill: '#2a2f5c', fillK: 0.05, rim: '#4a50a0', rimK: 0.035 });
/** Hover: a soft rim in the site's cyan-green accent. */
export const HOVER = Object.freeze({ color: '#3fe0c0', strength: 0.2 });
/** The egg: the light inside the seams (sRGB, times `glow`), and how many shards. */
export const EGG = Object.freeze({ color: '#ffe4bc', shardsMin: 8, shardsMax: 14 });
/** Saturn's rings in Saturn radii: the real C ring's inner edge and the A ring's outer edge. */
export const RING_REAL = Object.freeze({ inner: 1.239, outer: 2.27, drawnInner: 1.24 });

/**
 * @typedef {{ to: number, color: string, soft?: number }} Zone  one latitude band, from the
 *   previous zone's edge up to `to` (degrees north), blended over ±soft degrees at its edge
 * @typedef {{
 *   light: { model: 'lambert' | 'lunar' | 'wrap' | 'minnaert', k: number },
 *   bump: number,
 *   haze: { color: string, k: number, power: number } | null,
 *   atmosphere: { color: string, k: number, height: number } | null,
 *   clouds: { height: number, albedo: string, drift: number } | null,
 *   zones?: Zone[],
 *   colors: Record<string, string>,
 * }} PlanetLook
 *   light: lambert; lunar (k: share of Lommel-Seeliger, the flat look of airless dust);
 *   wrap (k: how far light wraps past the terminator, a thick atmosphere); minnaert (k: the
 *   exponent; < 1 brightens the limb). bump: relief strength. haze: in-surface limb haze on
 *   the day side. atmosphere: the thin shell (radius 1 + height). clouds: Earth's cloud shell.
 */

/** @type {Readonly<Record<string, PlanetLook>>} */
export const PLANET_LOOK = Object.freeze({
  mercury: {
    light: { model: 'lunar', k: 0.7 },
    bump: 0.55,
    haze: null,
    atmosphere: null,
    clouds: null,
    colors: { base: '#9c968f', plains: '#a39a8c', dark: '#6f6f72', fresh: '#d2d0cb' },
  },
  venus: {
    light: { model: 'wrap', k: 0.22 },
    bump: 0,
    haze: { color: '#fbf1dc', k: 0.3, power: 2.2 },
    atmosphere: { color: '#fdf3dc', k: 0.55, height: 0.045 },
    clouds: null,
    colors: { a: '#e3cfa2', b: '#f2e6c8', dark: '#cfb886' },
  },
  earth: {
    light: { model: 'lambert', k: 0 },
    bump: 0.5,
    haze: { color: '#5c8cff', k: 0.16, power: 2.6 },
    atmosphere: { color: '#4f86ff', k: 0.9, height: 0.028 },
    clouds: { height: 0.012, albedo: '#e9ecf0', drift: 0.04 },
    colors: {
      deep: '#1d3f7a', mid: '#23498c', shelf: '#2a5aa0', shallow: '#3a7fa8',
      jungle: '#1f3a17', forest: '#36521f', boreal: '#2f3f2a', tundra: '#6e6a55', savanna: '#6d6a3b',
      steppe: '#958656', sand: '#d9c39c', erg: '#d09a5e', red: '#b8723f', rock: '#634a39', salt: '#e6e0d0',
      mountain: '#7d6c5a', ice: '#e6eaef',
    },
  },
  mars: {
    light: { model: 'lunar', k: 0.35 },
    bump: 0.35,
    haze: { color: '#b9c3df', k: 0.12, power: 4.0 },
    atmosphere: { color: '#c3c6dc', k: 0.18, height: 0.02 },
    clouds: null,
    colors: { bright: '#cd8250', mid: '#b5552f', dark: '#6b3a25', ice: '#eee9e2' },
  },
  jupiter: {
    light: { model: 'minnaert', k: 0.92 },
    bump: 0,
    haze: { color: '#cfc8bd', k: 0.05, power: 3.0 },
    atmosphere: null,
    clouds: null,
    zones: [
      { to: -50, color: '#8f8a80', soft: 6.4 }, // south polar region
      { to: -41, color: '#a99b84', soft: 3.2 },
      { to: -36, color: '#a08c72', soft: 1.92 }, // SSTB
      { to: -31, color: '#d2c3a4', soft: 1.6 }, // STZ
      { to: -26.5, color: '#ab9071', soft: 1.44 }, // STB
      { to: -19.5, color: '#e0d4bb', soft: 1.44 }, // STrZ (the Red Spot's zone)
      { to: -15, color: '#a07a5c', soft: 1.28 }, // SEB, south
      { to: -9, color: '#b5916f', soft: 1.28 }, // SEB, middle (paler)
      { to: -6.5, color: '#9f7a5e', soft: 0.96 }, // SEB, north
      { to: -2, color: '#e3d3b4', soft: 1.6 }, // EZ, south
      { to: 2.5, color: '#d9c19e', soft: 2.4 }, // the equatorial band (ochre)
      { to: 7, color: '#e6d9c0', soft: 0.96 }, // EZ, north
      { to: 12, color: '#95684d', soft: 1.6 }, // NEB, south (darkest)
      { to: 17.5, color: '#a97d5e', soft: 1.28 }, // NEB, north
      { to: 24, color: '#e2d6bd', soft: 1.44 }, // NTrZ
      { to: 29, color: '#b09272', soft: 1.6 }, // NTB
      { to: 35, color: '#d5c6a7', soft: 1.6 }, // NTZ
      { to: 39, color: '#a99579', soft: 1.92 }, // NNTB
      { to: 46, color: '#c4b597', soft: 4 }, // NNTZ
      { to: 90, color: '#948d80' }, // north polar region
    ],
    colors: { spot: '#c4805f', spotCore: '#b9704f', hollow: '#ece2cc', festoon: '#7a8290', oval: '#f1ece2', polar: '#8e877b' },
  },
  saturn: {
    light: { model: 'minnaert', k: 0.9 },
    bump: 0,
    haze: { color: '#efe3c6', k: 0.05, power: 3.0 },
    atmosphere: null,
    clouds: null,
    zones: [
      { to: -72, color: '#a79b7b', soft: 3 },
      { to: -58, color: '#c5b089', soft: 2 },
      { to: -45, color: '#d4bf95', soft: 2 },
      { to: -33, color: '#c7ae82', soft: 2 },
      { to: -22, color: '#dbc69c', soft: 1.5 },
      { to: -12, color: '#cbb083', soft: 1.5 },
      { to: 12, color: '#e6d3a6', soft: 1.5 },
      { to: 22, color: '#ceb181', soft: 1.5 },
      { to: 33, color: '#e0cb9f', soft: 1.5 },
      { to: 44, color: '#cab082', soft: 2 },
      { to: 56, color: '#d8c398', soft: 2 },
      { to: 68, color: '#c1ad86', soft: 2.5 },
      { to: 90, color: '#a6a38d' },
    ],
    colors: { hex: '#8f9a92', ringC: '#7f7466', ringB: '#d9c7a4', ringBi: '#b8a68a', ringA: '#c4b496', ringCd: '#5e574e' },
  },
  neptune: {
    light: { model: 'minnaert', k: 0.85 },
    bump: 0,
    haze: { color: '#a6ccff', k: 0.14, power: 2.4 },
    atmosphere: { color: '#86b6ff', k: 0.45, height: 0.03 },
    clouds: null,
    zones: [
      { to: -72, color: '#6a98de', soft: 4 }, // brighter south pole
      { to: -52, color: '#345cbd', soft: 3 }, // dark south polar band
      { to: -32, color: '#4776d2', soft: 3 },
      { to: -12, color: '#416ecf', soft: 3 },
      { to: 12, color: '#3d69cc', soft: 4 },
      { to: 35, color: '#4674d0', soft: 4 },
      { to: 90, color: '#5583d4' },
    ],
    colors: { spot: '#22368a', cloud: '#eef4fb' },
  },
});

/** The sun: colour at the disc's centre and at its limb (sRGB), and its brightness there (linear). */
export const SUN_LOOK = Object.freeze({ core: '#fff3df', limb: '#ffd9a0', intensity: 4.2 });

/** Planet kinds, in the order the look table lists them. */
export const PLANET_KINDS = Object.freeze(Object.keys(PLANET_LOOK));

// ------------------------------------------------------- Earth's map ---

/**
 * Earth's land, 96 x 48 cells of 3.75 degrees, equirectangular: row 0 is the band from
 * 90 to 86.25 degrees north, column 0 starts at 180 degrees west. '.' sea, '#' land,
 * ':' dry land (desert, steppe, dry savanna, cold plateau), 'i' ice sheet. Drawn from coarse
 * outlines of the real coasts. The shader reconstructs a smooth field from it (a quadratic
 * B-spline), warps the lookup and adds noise before the threshold, so the coasts come out
 * fractal rather than as the cells' stair steps.
 */
export const EARTH_MAP = Object.freeze([
  '................................................................................................',
  '................................................................................................',
  '.....................##########iiiiiiiiiii#.........##....................##....................',
  '.................###########.#iiiiiiiiiiii#........###..........#.........###...................',
  '...............######....###.....#iiiiiiii#...................##...###############..###.........',
  '....#################..#######...#iiiiiii#..........######....##################################',
  '##.#######################..###...#iii....##.......#############################################',
  '....###################.....##.....#i............####.##########################################',
  '.....##.....############...####...................###.################################....##....',
  '.............#############.######............###..###################################....##.....',
  '..............###################..............#######################################..........',
  '...............#:::::##########..#.............#############:::::::::::::#############..........',
  '...............#:::::#########................##########..###.:::::::::::::::::#####.##.........',
  '...............#:::::#######.................###....#########.::::::::::::::::#####..#..........',
  '................:::::#######..................#####......###::::::###:::::######..####..........',
  '.................::::######...................::::::.:##.#:::::::::##::::::#####................',
  '.................:::###...#.................::::::::::::::::::::::::############................',
  '...................:##......................:::::::::::::::::::#..:#############................',
  '....................##..#..#...............:::::::::::::::::::::...####..#####..................',
  '.....................####..................###::::::::::::::::#....###...####...#...............',
  '........................##.................#################:.......##....###...#...............',
  '.........................#######............###############:::......#.......#....#..............',
  '...........................#######...........###.#########:::.............#....#................',
  '...........................########...............##########..............##.###................',
  '..........................##########...............########................#.##.#..###..........',
  '..........................#############............########.........................###.........',
  '...........................############............########..........................#.#........',
  '...........................###########.............########........................#............',
  '.............................#########.............#::####..#....................######.........',
  '.............................:#######..............::::###..#..................:::::::##........',
  '.............................:######................:::##...#.................:::::::::##.......',
  '.............................::####.................:::##.....................#::::::::##.......',
  '.............................#:###...................###.......................##::::::##.......',
  '............................#####....................................................###........',
  '............................#::#..............................................................#.',
  '............................#::..............................................................#..',
  '............................#:..................................................................',
  '............................#:..................................................................',
  '.............................#..................................................................',
  '................................................................................................',
  '................................................................................................',
  '..............................ii..........................................ii....................',
  '............................iiii....................iiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiii.....',
  '................iiiiiiiiiiiiiiii..........iiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiii...',
  '......iiiiiiiiiiiiiiiiiiiiiiiiiiiii....iiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiii...',
  'iiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiii',
  'iiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiii',
  'iiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiii',
]);
export const EARTH_MAP_SIZE = Object.freeze({ width: 96, height: 48 });
const MAP_CODE = { '.': 0, '#': 1, ':': 2, i: 3 };
/** Cells per 32-bit word (2 bits each, the top two bits unused). */
const MAP_PER_WORD = 15;
const MAP_WORDS = Math.ceil((96 * 48) / MAP_PER_WORD);
const MAP_VEC4 = Math.ceil(MAP_WORDS / 4);

/**
 * EARTH_MAP packed for the shader: 2 bits per cell, 15 cells per int, as `ivec4 uEarthMap[]`.
 * @returns {Int32Array}
 */
export function packEarthMap() {
  const out = new Int32Array(MAP_VEC4 * 4);
  const { width, height } = EARTH_MAP_SIZE;
  if (EARTH_MAP.length !== height || EARTH_MAP.some(r => r.length !== width)) throw new Error('EARTH_MAP: 96 x 48 cells');
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const code = MAP_CODE[/** @type {keyof typeof MAP_CODE} */ (EARTH_MAP[j][i])];
      if (code === undefined) throw new Error(`EARTH_MAP: bad cell "${EARTH_MAP[j][i]}" at ${i}, ${j}`);
      const k = j * width + i;
      const w = Math.floor(k / MAP_PER_WORD);
      out[w] |= code << ((k - w * MAP_PER_WORD) * 2);
    }
  }
  return out;
}

// ------------------------------------------------------------ the egg ---

/** A number from a string (FNV-1a), for default seeds. @param {string} s */
export function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

/** A small deterministic generator (mulberry32) from any number. @param {number} seed */
function rng(seed) {
  let a = (Math.floor(Math.abs(seed) * 1e6) ^ 0x9e3779b9) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Most seed points the shader takes. */
export const EGG_MAX_SEEDS = 16;

/**
 * The shell's seed points, one per shard; the seams are their Voronoi edges. Without an
 * origin: 8..14 directions spread over the sphere (a jittered Fibonacci sphere, randomly
 * turned). With one (where the crack starts): a ring of three to five small cells round it,
 * so that many fractures run out from it like a star, and larger ones over the rest (10..16
 * in all).
 * @param {number} seed
 * @param {ArrayLike<number> | null} [origin] a unit vector, in the shell's object space
 * @returns {{ count: number, dirs: Float32Array }} dirs: EGG_MAX_SEEDS x 3 (unused ones 0)
 */
export function eggSeeds(seed, origin = null) {
  const r = rng(Number.isFinite(seed) ? seed : 0);
  const base = EGG.shardsMin + Math.floor(r() * (EGG.shardsMax - EGG.shardsMin + 1));
  const dirs = new Float32Array(EGG_MAX_SEEDS * 3);
  // a random rotation (axis-angle)
  const ax = [r() - 0.5, r() - 0.5, r() - 0.5];
  const al = Math.hypot(...ax) || 1;
  const k = ax.map(v => v / al);
  const ang = r() * Math.PI * 2;
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const golden = Math.PI * (3 - Math.sqrt(5));
  const o = origin && origin.length >= 3 ? unit3(origin[0], origin[1], origin[2]) : null;
  // three to five main fractures run out from the origin
  const ring = o ? 3 + Math.floor(r() * 3) : 0;
  const rest = o ? base + 2 - ring : base;
  for (let i = 0; i < rest; i++) {
    const y = 1 - ((i + 0.5) / rest) * 2;
    const rad = Math.sqrt(1 - y * y);
    const th = golden * i + (r() - 0.5) * 0.9;
    let v = unit3(Math.cos(th) * rad, y + (r() - 0.5) * 0.25, Math.sin(th) * rad);
    // Rodrigues
    const d = k[0] * v[0] + k[1] * v[1] + k[2] * v[2];
    const cr = [k[1] * v[2] - k[2] * v[1], k[2] * v[0] - k[0] * v[2], k[0] * v[1] - k[1] * v[0]];
    v = [0, 1, 2].map(j => v[j] * c + cr[j] * s + k[j] * d * (1 - c));
    // keep the big cells clear of the ring round the origin
    if (o) v = pushAway(v, o, 0.62);
    dirs.set(v, (ring + i) * 3);
  }
  if (o) {
    // a tangent frame at the origin
    const t1 = unit3(...cross3(Math.abs(o[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], o));
    const t2 = cross3(o, t1);
    const a0 = r() * Math.PI * 2;
    for (let i = 0; i < ring; i++) {
      const th = a0 + ((i + (r() - 0.5) * 0.55) / ring) * Math.PI * 2;
      const rad = 0.17 + r() * 0.16;
      const v = unit3(...[0, 1, 2].map(j => o[j] * Math.cos(rad) + (t1[j] * Math.cos(th) + t2[j] * Math.sin(th)) * Math.sin(rad)));
      dirs.set(v, i * 3);
    }
  }
  return { count: ring + rest, dirs };
}

/** @param {number} x @param {number} y @param {number} z @returns {[number, number, number]} */
function unit3(x, y, z) {
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}
/** @param {ArrayLike<number>} a @param {ArrayLike<number>} b @returns {[number, number, number]} */
function cross3(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
/**
 * v turned away from o (both unit) until at least `min` radians from it.
 * @param {number[]} v @param {number[]} o @param {number} min @returns {number[]}
 */
function pushAway(v, o, min) {
  const d = Math.max(-1, Math.min(1, v[0] * o[0] + v[1] * o[1] + v[2] * o[2]));
  const angle = Math.acos(d);
  if (angle >= min) return v;
  // the direction away from o, in the plane of v and o
  let t = [v[0] - o[0] * d, v[1] - o[1] * d, v[2] - o[2] * d];
  if (Math.hypot(...t) < 1e-6) t = cross3(o, Math.abs(o[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
  t = unit3(t[0], t[1], t[2]);
  return unit3(...[0, 1, 2].map(j => o[j] * Math.cos(min) + t[j] * Math.sin(min)));
}
// The seams' wander: fractal noise on an integer lattice (EGG_WARP.oct octaves; each octave
// turned and about twice as fine as the last, so nothing repeats). The lattice values come
// from an integer hash (pcg3d) and are joined linearly, so a seam bends in big sweeps and
// kinks sharply at every scale, as a shell breaks, and JS and GLSL agree.
const EGG_WARP = Object.freeze({ oct: 5, freq: 2.3, lac: 2.17, amp: 0.085, gain: 0.58, off: [11.3, 7.7, 5.1], step: [3.1, 1.7, 2.3] });
// an orthonormal turn between octaves (rows)
const EGG_ROT = [[0.0, 0.8, 0.6], [-0.8, 0.36, -0.48], [-0.6, -0.48, 0.64]];

const EGG_H = new Uint32Array(3);
/** pcg3d of integer cell coordinates, into EGG_H. @param {number} cx @param {number} cy @param {number} cz */
function eggHash(cx, cy, cz) {
  let x = (cx + 4096) >>> 0;
  let y = (cy + 4096) >>> 0;
  let z = (cz + 4096) >>> 0;
  x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
  y = (Math.imul(y, 1664525) + 1013904223) >>> 0;
  z = (Math.imul(z, 1664525) + 1013904223) >>> 0;
  x = (x + Math.imul(y, z)) >>> 0;
  y = (y + Math.imul(z, x)) >>> 0;
  z = (z + Math.imul(x, y)) >>> 0;
  x = (x ^ (x >>> 16)) >>> 0;
  y = (y ^ (y >>> 16)) >>> 0;
  z = (z ^ (z >>> 16)) >>> 0;
  x = (x + Math.imul(y, z)) >>> 0;
  y = (y + Math.imul(z, x)) >>> 0;
  z = (z + Math.imul(x, y)) >>> 0;
  EGG_H[0] = x;
  EGG_H[1] = y;
  EGG_H[2] = z;
}

const EGG_UNIT = 2 / 16777216;
const EGG_W = new Float64Array(3);
/**
 * The lattice noise, each component -1..1: the hashed values at the cell's eight corners,
 * joined linearly. Adds `a` times it to EGG_W.
 * @param {number} x @param {number} y @param {number} z @param {number} a
 */
function eggNoise(x, y, z, a) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  for (let k = 0; k < 8; k++) {
    const dx = k & 1;
    const dy = (k >> 1) & 1;
    const dz = k >> 2;
    eggHash(ix + dx, iy + dy, iz + dz);
    const w = a * (dx ? fx : 1 - fx) * (dy ? fy : 1 - fy) * (dz ? fz : 1 - fz);
    EGG_W[0] += w * ((EGG_H[0] >>> 8) * EGG_UNIT - 1);
    EGG_W[1] += w * ((EGG_H[1] >>> 8) * EGG_UNIT - 1);
    EGG_W[2] += w * ((EGG_H[2] >>> 8) * EGG_UNIT - 1);
  }
}

/** eggWarp into EGG_W (no allocation: the cut calls it some ten thousand times). @param {number} x @param {number} y @param {number} z */
function eggWarpInto(x, y, z) {
  const W = EGG_WARP;
  EGG_W[0] = EGG_W[1] = EGG_W[2] = 0;
  let px = x * W.freq + W.off[0];
  let py = y * W.freq + W.off[1];
  let pz = z * W.freq + W.off[2];
  let a = W.amp;
  for (let o = 0; o < W.oct; o++) {
    eggNoise(px, py, pz, a);
    const rx = EGG_ROT[0][0] * px + EGG_ROT[0][1] * py + EGG_ROT[0][2] * pz;
    const ry = EGG_ROT[1][0] * px + EGG_ROT[1][1] * py + EGG_ROT[1][2] * pz;
    const rz = EGG_ROT[2][0] * px + EGG_ROT[2][1] * py + EGG_ROT[2][2] * pz;
    px = rx * W.lac + W.step[0];
    py = ry * W.lac + W.step[1];
    pz = rz * W.lac + W.step[2];
    a *= W.gain;
  }
  const wx = x + EGG_W[0];
  const wy = y + EGG_W[1];
  const wz = z + EGG_W[2];
  const l = Math.hypot(wx, wy, wz) || 1;
  EGG_W[0] = wx / l;
  EGG_W[1] = wy / l;
  EGG_W[2] = wz / l;
}

/**
 * The wander of the seams: the same in JS (to cut the shards) and in GLSL (to draw them).
 * @param {number} x @param {number} y @param {number} z a unit vector
 * @returns {[number, number, number]} a unit vector
 */
export function eggWarp(x, y, z) {
  eggWarpInto(x, y, z);
  return [EGG_W[0], EGG_W[1], EGG_W[2]];
}

/**
 * Which shard the point at direction (x, y, z) belongs to, as the shader draws it: the seed
 * nearest the warped point. The plates' outlines are the main fractures.
 * @param {{ count: number, dirs: Float32Array }} seeds
 * @returns {(x: number, y: number, z: number) => number}
 */
export function eggCutter(seeds) {
  const near = eggPlates(seeds, 0);
  return (x, y, z) => near(x, y, z) >>> 16;
}

/** The fracture table's size in texels: three per pair of plates (see eggNetwork). */
export const EGG_NET_SIZE = Object.freeze([EGG_MAX_SEEDS * 3, EGG_MAX_SEEDS]);
/** How much longer a fracture that runs across the way out from the origin takes than one that runs along it. */
const EGG_ACROSS = 1.5;

/**
 * When the crack reaches each fracture. The fractures are a network (the Voronoi diagram's
 * edges, between its corners), and the crack runs along it from the origin: the fractures
 * that lead away from the origin first, the ones across (which close the plates) more
 * slowly. So a crack is never drawn before the one it grew from.
 * @param {{ count: number, dirs: Float32Array }} seeds
 * @param {ArrayLike<number>} origin a unit vector, in the shell's object space
 * @returns {{ data: Float32Array, span: number }} data: EGG_NET_SIZE texels of RGBA; for
 *   plates i and j, at (3 j, i): one end of their fracture (xyz, in the warped space) and
 *   when the crack reaches it (w, in half turns); at (3 j + 1, i): the other end; at
 *   (3 j + 2, i): the time per distance along it (x). span: when the crack has reached
 *   every corner within sight of the origin.
 */
export function eggNetwork(seeds, origin) {
  const n = seeds.count;
  const d = seeds.dirs;
  const [W, H] = EGG_NET_SIZE;
  const data = new Float32Array(W * H * 4);
  const o = eggWarp(origin[0], origin[1], origin[2]);
  // where there is no fracture between two plates: as far as the origin is, a little slowly
  for (let i = 0; i < W * H; i += 3) {
    data.set([o[0], o[1], o[2], 0, o[0], o[1], o[2], 0, 1.3, 0, 0, 0], i * 4);
  }
  const S = (/** @type {number} */ i) => [d[i * 3], d[i * 3 + 1], d[i * 3 + 2]];
  const ang = (/** @type {number[]} */ a, /** @type {number[]} */ b) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) / Math.PI;
  // the corners: the points as far from three seeds as from each other, and no nearer a fourth
  /** @type {number[][]} */
  const corners = [];
  /** @type {Map<number, number[]>} pair -> its corners */
  const ends = new Map();
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      for (let k = j + 1; k < n; k++) {
        const a = S(i);
        const b = S(j);
        const c = S(k);
        const u = unit3(...cross3([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]));
        for (const sign of [1, -1]) {
          const v = [u[0] * sign, u[1] * sign, u[2] * sign];
          const near = v[0] * a[0] + v[1] * a[1] + v[2] * a[2];
          let ok = true;
          for (let m = 0; m < n && ok; m++) {
            if (m !== i && m !== j && m !== k && v[0] * d[m * 3] + v[1] * d[m * 3 + 1] + v[2] * d[m * 3 + 2] > near + 1e-9) ok = false;
          }
          if (!ok) continue;
          const id = corners.length;
          corners.push(v);
          for (const key of [i * 16 + j, i * 16 + k, j * 16 + k]) {
            const list = ends.get(key);
            if (list) list.push(id);
            else ends.set(key, [id]);
          }
        }
      }
    }
  }
  // the fractures: a pair of plates with two corners
  /** @type {{ i: number, j: number, a: number, b: number, len: number, rate: number }[]} */
  const edges = [];
  for (const [key, list] of ends) {
    if (list.length !== 2) continue;
    const A = corners[list[0]];
    const B = corners[list[1]];
    // across the way out from the origin, or along it? (at its middle)
    const mid = unit3(A[0] + B[0], A[1] + B[1], A[2] + B[2]);
    const co = mid[0] * o[0] + mid[1] * o[1] + mid[2] * o[2];
    const out = [mid[0] * co - o[0], mid[1] * co - o[1], mid[2] * co - o[2]];
    const run = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
    const lo = Math.hypot(...out);
    const lr = Math.hypot(...run);
    const along = lo > 1e-6 && lr > 1e-6 ? Math.abs(out[0] * run[0] + out[1] * run[1] + out[2] * run[2]) / (lo * lr) : 1;
    const g = Math.acos(Math.max(-1, Math.min(1, co))) / Math.PI;
    const far = Math.min(1, Math.max(0, (g - 0.06) / 0.1));
    const rate = 1 + EGG_ACROSS * (1 - along * along) * far;
    edges.push({ i: key >> 4, j: key & 15, a: list[0], b: list[1], len: ang(A, B), rate });
  }
  // the crack's time at each corner: straight from the origin (slowly), or along the fractures
  const time = corners.map(v => ang(o, v) * 1.7);
  for (let pass = 0; pass < corners.length; pass++) {
    let moved = false;
    for (const e of edges) {
      const step = e.len * e.rate;
      if (time[e.a] + step < time[e.b] - 1e-12) {
        time[e.b] = time[e.a] + step;
        moved = true;
      }
      if (time[e.b] + step < time[e.a] - 1e-12) {
        time[e.a] = time[e.b] + step;
        moved = true;
      }
    }
    if (!moved) break;
  }
  let span = 0.3;
  for (let v = 0; v < corners.length; v++) {
    if (ang(o, corners[v]) < 0.6) span = Math.max(span, time[v]);
  }
  for (const e of edges) {
    const A = corners[e.a];
    const B = corners[e.b];
    const texels = [A[0], A[1], A[2], time[e.a], B[0], B[1], B[2], time[e.b], e.rate, 0, 0, 0];
    data.set(texels, (e.i * W + e.j * 3) * 4);
    data.set(texels, (e.j * W + e.i * 3) * 4);
  }
  return { data, span };
}

/**
 * The plate at a point, and every plate within `margin` (object units, in the warped space)
 * of it, as a bit mask (bit i: plate i). The mesh is cut with it: a triangle a fracture runs
 * through goes to every plate it touches, and the shader trims each copy to its own plate.
 * @param {{ count: number, dirs: Float32Array }} seeds
 * @param {number} margin
 * @returns {(x: number, y: number, z: number) => number} the plate's number times 65536,
 *   plus the mask
 */
export function eggPlates(seeds, margin) {
  const d = seeds.dirs;
  const n = seeds.count;
  const dots = new Float64Array(EGG_MAX_SEEDS);
  return (x, y, z) => {
    eggWarpInto(x, y, z);
    const qx = EGG_W[0];
    const qy = EGG_W[1];
    const qz = EGG_W[2];
    let best = -Infinity;
    let owner = 0;
    for (let i = 0; i < n; i++) {
      const dot = qx * d[i * 3] + qy * d[i * 3 + 1] + qz * d[i * 3 + 2];
      dots[i] = dot;
      if (dot > best) {
        best = dot;
        owner = i;
      }
    }
    let mask = 1 << owner;
    if (margin > 0) {
      for (let i = 0; i < n; i++) {
        // the distance to the plane between the two seeds (they are at most 2 apart)
        const gap = best - dots[i];
        if (i === owner || gap >= margin * 2) continue;
        const ax = d[owner * 3] - d[i * 3];
        const ay = d[owner * 3 + 1] - d[i * 3 + 1];
        const az = d[owner * 3 + 2] - d[i * 3 + 2];
        if (gap * gap < margin * margin * (ax * ax + ay * ay + az * az)) mask |= 1 << i;
      }
    }
    return owner * 65536 + mask;
  };
}

/** Side cracks: cells per radius of the finer field they run along. */
const EGG_SIDE = 5;
/** The share of its edges that show (as side cracks or hairlines) where they leave a fracture. */
const EGG_SIDE_SHARE = 0.7;
/** Farthest from a main fracture (object units) that anything of the crack is drawn. */
const EGG_REACH = 0.17;
/** A main fracture's half width (object units), and the light of its core and of its halo (times glow). */
const EGG_WIDTH = 0.0022;
/** The crack's least half-width in pixels, so it shows on a planet seen from afar. */
const EGG_MIN_PX = 0.55;
const EGG_CORE = 0.8;
const EGG_HALO = 0.16;

// -------------------------------------------------------------- GLSL ---

const TIER_DEFS = /* glsl */ `
#ifndef TIER
#define TIER 0
#endif
#if TIER == 0
#define OCT 6
#elif TIER == 1
#define OCT 4
#else
#define OCT 3
#endif
#define S_PI 3.14159265
#define S_TAU 6.28318531
`;

// 3D simplex noise (Ashima Arts / Stefan Gustavson, MIT), hashes (Dave Hoskins), fbm.
const NOISE = /* glsl */ `
vec3 sMod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 sMod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 sPermute(vec4 x) { return sMod289(((x * 34.0) + 10.0) * x); }
float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = sMod289(i);
  vec4 p = sPermute(sPermute(sPermute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = 1.79284291400159 - 0.85373472095314 * vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3));
  p0 *= norm.x;
  p1 *= norm.y;
  p2 *= norm.z;
  p3 *= norm.w;
  vec4 m = max(0.5 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 105.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}
vec3 hash33(vec3 p3) {
  p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yxx) * p3.zyx);
}
float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}
float vnoise1(float x) {
  float i = floor(x);
  float t = x - i;
  t = t * t * (3.0 - 2.0 * t);
  return mix(hash11(i), hash11(i + 1.0), t);
}
// fbm of simplex noise, about -1..1: at most oct octaves, each faded out as it shrinks
// below a pixel. fp: the screen footprint of p in p's own units (scale it with p).
float fbm(vec3 p, int oct, float fp) {
  float s = 0.0;
  float a = 0.5;
  float fr = 1.0;
  for (int i = 0; i < 8; i++) {
    if (i >= oct) break;
    float k = 1.0 - smoothstep(0.25, 0.6, fr * fp);
    if (k <= 0.0) break;
    s += a * k * snoise(p * fr);
    fr *= 2.03;
    a *= 0.5;
  }
  return s;
}
vec3 rotY(vec3 p, float a) {
  float c = cos(a);
  float s = sin(a);
  return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
}
vec3 rotAxis(vec3 v, vec3 k, float a) {
  float c = cos(a);
  float s = sin(a);
  return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c);
}
// unit vector at latitude / longitude (degrees), longitude = atan(x, z)
vec3 dirLL(float lat, float lon) {
  float a = radians(lat);
  float o = radians(lon);
  return vec3(cos(a) * sin(o), sin(a), cos(a) * cos(o));
}
// p in a local frame round c on the unit sphere (x east, y north), divided by size; far
// away (and on the far side of the sphere) when p is not near c
vec2 localAt(vec3 p, vec3 c, vec2 size) {
  vec3 e = normalize(cross(vec3(0.0, 1.0, 0.0), c));
  vec3 n = cross(c, e);
  vec3 d = p - c;
  return vec2(dot(d, e), dot(d, n)) / size + (dot(p, c) < 0.5 ? vec2(1e3) : vec2(0.0));
}
// a soft disc of angular radius r (radians) round c on the unit sphere
float capAt(vec3 p, vec3 c, float r) {
  return smoothstep(cos(r), cos(r * 0.45), dot(p, c));
}
// x F1, y F2: distances to the nearest and second-nearest points of a 3D cell field
vec2 cellF12(vec3 P) {
  vec3 ip = floor(P);
  vec3 fq = P - ip;
  float f1 = 8.0;
  float f2 = 8.0;
  for (int z = -1; z <= 1; z++) {
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec3 g = vec3(float(x), float(y), float(z));
        vec3 d = g + 0.15 + 0.7 * hash33(ip + g) - fq;
        float dd = dot(d, d);
        if (dd < f1) {
          f2 = f1;
          f1 = dd;
        } else if (dd < f2) {
          f2 = dd;
        }
      }
    }
  }
  return sqrt(vec2(f1, f2));
}
`;

const LIGHT_CONSTS = () => /* glsl */ `
const vec3 SUN_LIGHT = ${glslColor(SUNLIGHT.color, SUNLIGHT.intensity)};
const vec3 NIGHT_FILL = ${glslColor(NIGHT.fill, NIGHT.fillK)};
const vec3 NIGHT_RIM = ${glslColor(NIGHT.rim, NIGHT.rimK)};
const vec3 HOT_COLOR = ${glslColor(HOVER.color, HOVER.strength)};
`;

// ------------------------------------------------- vertex: surface ---

// The planet's surface: a sphere pre-cut into shards (aShard.xyz: the shard's centre, a unit
// vector; aShard.w: its random 0.1..1, negative on the inside faces). Intact (uShell 0) the
// inside faces collapse to nothing; once the shell splits the shards drift out along their
// centres, tumble about their own centre of mass, and shrink away by uShell 1.
export const SURFACE_VERT = /* glsl */ `
attribute vec4 aShard;
attribute float aPlate;
uniform float uShell;
varying float vPlate;
varying vec3 vObj;
varying vec3 vPosW;
varying vec3 vNormW;
varying float vInner;
vec3 rotAxisV(vec3 v, vec3 k, float a) {
  float c = cos(a);
  float s = sin(a);
  return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c);
}
void main() {
  float inner = step(aShard.w, 0.0);
  vec3 p = position;
  vec3 n = normalize(position);
  vObj = position;
  vInner = inner;
  vPlate = aPlate;
  if (uShell > 0.0) {
    float rnd = abs(aShard.w);
    vec3 c = normalize(aShard.xyz);
    float s = uShell;
    vec3 ax = normalize(cross(c, normalize(vec3(0.37 - rnd, 0.81, rnd - 0.45))) + vec3(1e-4));
    float ang = s * (1.1 + 2.6 * rnd) * (rnd > 0.55 ? 1.0 : -1.0);
    vec3 piv = c * 0.9;
    float k = 1.0 - smoothstep(0.5, 1.0, s);
    p = piv + rotAxisV(p - piv, ax, ang) * k;
    n = rotAxisV(n, ax, ang);
    p += c * (s * (0.35 + 0.6 * rnd) + s * s * (0.7 + 0.7 * rnd));
  } else if (inner > 0.5) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec4 w = modelMatrix * vec4(p, 1.0);
  vPosW = w.xyz;
  vNormW = normalize(mat3(modelMatrix) * n);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

// clouds, atmosphere shells, the sun: unit spheres, normal = position
export const SHELL_VERT = /* glsl */ `
varying vec3 vObj;
varying vec3 vPosW;
varying vec3 vNormW;
void main() {
  vObj = position;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vPosW = w.xyz;
  vNormW = normalize(mat3(modelMatrix) * position);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

export const RING_VERT = /* glsl */ `
varying vec3 vPosW;
varying float vR;
void main() {
  vR = length(position.xy);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vPosW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

// ------------------------------------------------- fragment: common ---

const SURFACE_HEAD = /* glsl */ `
uniform vec3 uSun;
uniform vec3 uCentre;
uniform float uRadius;
uniform float uHot;
uniform float uPix;
uniform float uTime;
varying vec3 vObj;
varying vec3 vPosW;
varying vec3 vNormW;
varying float vInner;
varying float vPlate;
// the screen footprint of a pixel in object units, for the noise's octave fade. From the
// camera distance and the view angle (smooth over the sphere), not fwidth: fwidth of an
// interpolated position is constant over each triangle and steps at the edges, which shows
// as facets wherever a threshold amplifies the fade. fwidth is the fallback.
float footprint(float mu) {
  if (uPix <= 0.0) return max(length(fwidth(vObj)), 1e-5);
  return max(1.6 * uPix * length(vPosW - cameraPosition) / (uRadius * max(mu, 0.2)), 1e-5);
}
struct Surf {
  vec3 albedo;
  float height;
  float spec;
  float gloss;
  float shadow;
  vec3 emit;
};
Surf surfInit() {
  Surf s;
  s.albedo = vec3(0.5);
  s.height = 0.0;
  s.spec = 0.0;
  s.gloss = 40.0;
  s.shadow = 1.0;
  s.emit = vec3(0.0);
  return s;
}
// bump from a height field by screen-space derivatives (Mikkelsen); h in world units
vec3 bumpNormal(vec3 pos, vec3 n, float h) {
  vec3 dpx = dFdx(pos);
  vec3 dpy = dFdy(pos);
  float dhx = dFdx(h);
  float dhy = dFdy(h);
  vec3 r1 = cross(dpy, n);
  vec3 r2 = cross(n, dpx);
  float det = dot(dpx, r1);
  vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
  return normalize(abs(det) * n - grad);
}
`;

const EGG_CHUNK = () => /* glsl */ `
uniform float uCrack;
uniform float uGlow;
uniform float uShell;
uniform vec3 uEggColor;
uniform vec3 uSeeds[${EGG_MAX_SEEDS}];
uniform int uSeedN;
uniform vec3 uCrackOrigin;
uniform highp sampler2D uEggNet;
uniform float uEggSpan;
#if TIER == 2
#define EGG_OCT ${EGG_WARP.oct - 1}
#else
#define EGG_OCT ${EGG_WARP.oct}
#endif
// pcg3d of a lattice cell (twinned in JS: eggHash)
uvec3 eggHash(ivec3 c) {
  uvec3 v = uvec3(c + 4096);
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  return v;
}
vec3 eggLat(ivec3 c) {
  return vec3(eggHash(c) >> 8u) / 8388608.0 - 1.0;
}
// the lattice noise, joined linearly (twinned in JS: eggNoise)
vec3 eggNoise(vec3 x) {
  vec3 fx = floor(x);
  ivec3 i = ivec3(fx);
  vec3 f = x - fx;
  vec3 a = mix(eggLat(i), eggLat(i + ivec3(1, 0, 0)), f.x);
  vec3 b = mix(eggLat(i + ivec3(0, 1, 0)), eggLat(i + ivec3(1, 1, 0)), f.x);
  vec3 c = mix(eggLat(i + ivec3(0, 0, 1)), eggLat(i + ivec3(1, 0, 1)), f.x);
  vec3 d = mix(eggLat(i + ivec3(0, 1, 1)), eggLat(i + ivec3(1, 1, 1)), f.x);
  return mix(mix(a, b, f.y), mix(c, d, f.y), f.z);
}
// the seams' wander (twinned in JS: eggWarp). low: the two coarsest octaves, for slow
// variation along a crack.
vec3 eggWarp(vec3 p, out vec3 low) {
  vec3 x = p * ${fl(EGG_WARP.freq)} + vec3(${EGG_WARP.off.map(fl).join(', ')});
  vec3 w = vec3(0.0);
  float a = ${fl(EGG_WARP.amp)};
  low = vec3(0.0);
  for (int o = 0; o < EGG_OCT; o++) {
    vec3 n = eggNoise(x);
    w += a * n;
    if (o == 0) low.xy = n.xy;
    if (o == 1) low.z = n.z;
    x = vec3(dot(x, vec3(${EGG_ROT[0].map(fl).join(', ')})), dot(x, vec3(${EGG_ROT[1].map(fl).join(', ')})), dot(x, vec3(${EGG_ROT[2].map(fl).join(', ')}))) * ${fl(EGG_WARP.lac)} + vec3(${EGG_WARP.step.map(fl).join(', ')});
    a *= ${fl(EGG_WARP.gain)};
  }
  return normalize(p + w);
}
// the plate p is on (twinned in JS: eggPlates)
int eggPlate(vec3 p) {
  vec3 low;
  vec3 q = eggWarp(p, low);
  float b0 = -2.0;
  int i0 = 0;
  for (int i = 0; i < ${EGG_MAX_SEEDS}; i++) {
    if (i >= uSeedN) break;
    float d = dot(q, uSeeds[i]);
    if (d > b0) {
      b0 = d;
      i0 = i;
    }
  }
  return i0;
}
// How much the wander stretches distances across a line with normal n (in warped space) at
// p: the warp is taken again a short step along two tangents. Dividing a warped distance by
// it gives the distance on the shell, so a line keeps its width where the wander squeezes.
float eggStretch(vec3 p, vec3 q, vec3 n) {
  vec3 t1 = normalize(cross(p, abs(p.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
  vec3 t2 = cross(p, t1);
  vec3 low;
  float a = dot(eggWarp(normalize(p + t1 * 0.003), low) - q, n);
  float b = dot(eggWarp(normalize(p + t2 * 0.003), low) - q, n);
  return clamp(length(vec2(a, b)) * ${fl(1 / 0.003)}, 0.4, 2.5);
}
ivec3 eggOff(int k) {
  return ivec3(k - (k / 3) * 3 - 1, (k / 3) - (k / 9) * 3 - 1, k / 9 - 1);
}
// The side cracks: the edges of a second, coarser-jittered cell field, of which only the
// stretches that leave a main fracture show. q: the warped point; ns, e: the main fracture's
// normal and the distance to it; plate: the plate q is on (a side crack leaves a fracture on
// one side only, so its random is per plate). x: distance (object units) to the nearest of
// the field's edges; y, z: two randoms 0..1 of that edge; w: how far along the edge the main
// fracture is (object units), or -1.0 when the edge never reaches it (it runs alongside, or
// ends first), so that nothing floats free of the fractures.
vec4 eggSide(vec3 q, vec3 ns, float e, int plate, int other, out vec3 nf) {
  vec3 x = q * ${fl(EGG_SIDE)} + 3.7;
  ivec3 ic = ivec3(floor(x));
  float d1 = 1e9;
  float d2 = 1e9;
  vec3 p1 = vec3(0.0);
  vec3 p2 = vec3(0.0);
  ivec3 c1 = ivec3(0);
  ivec3 c2 = ivec3(0);
  for (int k = 0; k < 27; k++) {
    ivec3 c = ic + eggOff(k);
    vec3 pt = vec3(c) + 0.5 + 0.42 * eggLat(c);
    vec3 d = pt - x;
    float dd = dot(d, d);
    if (dd < d1) {
      d2 = d1; p2 = p1; c2 = c1; d1 = dd; p1 = pt; c1 = c;
    } else if (dd < d2) {
      d2 = dd; p2 = pt; c2 = c;
    }
  }
  nf = p2 - p1;
  float l = max(length(nf), 1e-4);
  nf /= l;
  float sd = (d2 - d1) / (2.0 * l);
  uvec3 h = eggHash(c1 + c2 + ivec3(plate * 37, 11, 0));
  vec4 r = vec4(sd * ${fl(1 / EGG_SIDE)}, float(h.x >> 8u) / 16777216.0, float(h.y >> 8u) / 16777216.0, -1.0);
  if (r.y > ${fl(EGG_SIDE_SHARE)} || r.x > 0.02) return r;
  // along the edge to the main fracture
  vec3 u = nf * dot(ns, nf) - ns;
  float sn = length(u);
  if (sn < 0.6) return r;
  u /= sn;
  float a = (e + sd * ${fl(1 / EGG_SIDE)} * dot(nf, ns)) / sn;
  if (a > 0.17) return r;
  vec3 X = x + nf * sd + u * (a * ${fl(EGG_SIDE)});
  // is it still this edge there? (no third point nearer than its two)
  vec3 dx = p1 - X;
  float dref = dot(dx, dx) - 1e-3;
  ivec3 jc = ivec3(floor(X));
  for (int k = 0; k < 27; k++) {
    ivec3 c = jc + eggOff(k);
    if (c == c1 || c == c2) continue;
    vec3 d = vec3(c) + 0.5 + 0.42 * eggLat(c) - X;
    if (dot(d, d) < dref) return r;
  }
  // and is that still this fracture? (not past the corner where a third plate begins)
  vec3 Xq = (X - 3.7) * ${fl(1 / EGG_SIDE)};
  float own = dot(Xq, uSeeds[plate]) + 0.004;
  for (int i = 0; i < ${EGG_MAX_SEEDS}; i++) {
    if (i >= uSeedN) break;
    if (i != other && i != plate && dot(Xq, uSeeds[i]) > own) return r;
  }
  r.w = max(a, 0.0);
  return r;
}
// a line's cover of the pixel: half width w, the pixel px wide, d from its middle. A line
// thinner than a pixel keeps its light, spread over the pixel.
float eggLine(float d, float w, float px) {
  return clamp((w - d) / px + 0.5, 0.0, min(1.0, 2.0 * w / px));
}
// The fractures spread from uCrackOrigin along their network as uCrack goes 0..1 (uEggNet,
// see eggNetwork in shaders.js): first the ones that run away from it, then the ones across,
// which close the plates. Light leaks out of them at uGlow (HDR); the shell is darkened along
// their lips. px: a pixel in object units.
vec3 eggCrack(vec3 col, vec3 p, float px) {
  float g = acos(clamp(dot(p, uCrackOrigin), -1.0, 1.0)) * 0.3183;
  float K = pow(uCrack, 0.8) * (uEggSpan + 0.16);
  // not reached yet: the crack is no faster than the straight way from the origin
  if (g - 0.07 > K) return col;
  vec3 low;
  vec3 q = eggWarp(p, low);
  // the plate, and the nearest plate edge
  float b0 = -2.0;
  int i0 = 0;
  for (int i = 0; i < ${EGG_MAX_SEEDS}; i++) {
    if (i >= uSeedN) break;
    float d = dot(q, uSeeds[i]);
    if (d > b0) {
      b0 = d;
      i0 = i;
    }
  }
  vec3 s0 = uSeeds[i0];
  float e = 1e9;
  int i1 = 0;
  vec3 ns = vec3(0.0, 1.0, 0.0);
  for (int i = 0; i < ${EGG_MAX_SEEDS}; i++) {
    if (i >= uSeedN) break;
    if (i == i0) continue;
    vec3 dv = s0 - uSeeds[i];
    float il = inversesqrt(max(dot(dv, dv), 1e-8));
    float d = dot(q, dv) * il;
    if (d < e) {
      e = d;
      i1 = i;
      ns = dv * il;
    }
  }
  if (e > ${fl(EGG_REACH)}) return col;
  // when the crack reaches this point of the fracture, from the nearer of its two ends
  vec4 ea = texelFetch(uEggNet, ivec2(i1 * 3, i0), 0);
  vec4 eb = texelFetch(uEggNet, ivec2(i1 * 3 + 1, i0), 0);
  float rate = texelFetch(uEggNet, ivec2(i1 * 3 + 2, i0), 0).x;
  float when = min(ea.w + rate * acos(clamp(dot(q, ea.xyz), -1.0, 1.0)) * 0.3183, eb.w + rate * acos(clamp(dot(q, eb.xyz), -1.0, 1.0)) * 0.3183);
  float across = clamp((rate - 1.0) * ${fl(1 / EGG_ACROSS)}, 0.0, 1.0);
  float front = K - when + 0.02 * low.x;
  if (front <= 0.0) return col;
  // the main fracture: thin at its tip, wider and brighter behind it, uneven along its length
  float tip = smoothstep(0.0, 0.3, front);
  float along = clamp(0.75 + 0.55 * low.z + 0.3 * low.y, 0.3, 1.5);
  float far = 1.0 - 0.5 * smoothstep(0.08, 0.6, g);
  float w = ${fl(EGG_WIDTH)} * (0.22 + 0.78 * tip) * (1.0 - 0.3 * across) * along * far;
  // A planet a few dozen pixels across (the whole system in view, where the hatch is watched)
  // would cover a sliver of a pixel with a line this thin, and the crack would not be seen: it
  // is drawn there at least about a pixel wide. Close up (a dive) the true width is wider.
  w = max(w, ${fl(EGG_MIN_PX)} * px * (0.45 + 0.55 * tip));
  float lum = smoothstep(0.0, 0.1, front) * (0.45 + 0.55 * tip) * (0.8 + 0.3 * low.z);
  float core = 0.0;
  // the light inside: a faint wide glow on the shell round the line
  float halo = 0.22 * exp(-e * ${fl(1 / 0.011)}) * lum;
  float lip = 0.0;
  float near = max(0.03, 3.0 * w + px);
  if (e < near) {
    // near the line: its true distance, the core, a tight glow, the darkened lip
    float d = e / eggStretch(p, q, ns);
    float k = lum * (1.0 - smoothstep(near * 0.66, near, e));
    core = eggLine(d, w, px) * k;
    halo += exp(-d / (w * 2.0 + px)) * k;
    lip = (1.0 - smoothstep(w, w + 0.007 + px, d)) * k;
  }
  // side cracks and hairlines
  float fs = front - 0.05 - 1.4 * e;
  if (fs > 0.0) {
    vec3 nf;
    vec4 sc = eggSide(q, ns, e, i0, i1, nf);
    if (sc.w >= 0.0) {
      // of the edges that show, most are side cracks and the rest hairlines
      float kind = sc.y < ${fl(EGG_SIDE_SHARE * 0.62)} ? 1.0 : 0.0;
#if TIER == 2
      float len = kind * (0.05 + 0.11 * sc.z);
#else
      float len = kind > 0.5 ? 0.05 + 0.11 * sc.z : 0.02 + 0.035 * sc.z;
#endif
      // 1 where it leaves the fracture, 0 at its tip
      float t = clamp(1.0 - sc.w / max(len, 1e-4), 0.0, 1.0) * smoothstep(0.0, 0.12, front - 0.05 - 1.4 * sc.w);
      if (t > 0.0) {
        float ws = w * (kind > 0.5 ? 0.62 : 0.36) * (0.2 + 0.8 * t);
        float ls = lum * (kind > 0.5 ? 0.8 : 0.45) * sqrt(t);
        float d = sc.x / eggStretch(p, q, nf);
        core = max(core, eggLine(d, ws, px) * ls);
        halo = max(halo, (exp(-d / (ws * 2.0 + px)) + 0.15 * exp(-d * ${fl(1 / 0.007)})) * ls);
        lip = max(lip, (1.0 - smoothstep(ws, ws + 0.005 + px, d)) * ls);
      }
    }
  }
  col *= 1.0 - 0.5 * lip;
  col += mix(uEggColor, vec3(1.0), 0.45 * core) * uGlow * (${fl(EGG_CORE)} * core + ${fl(EGG_HALO)} * halo);
  return col;
}
vec3 eggInterior(vec3 p) {
  float k = 1.0 - smoothstep(0.25, 1.0, uShell);
  float m = 0.85 + 0.15 * snoise(p * 2.5);
  return uEggColor * (0.18 + 0.3 * uGlow) * m * k;
}
`;

/**
 * The surface fragment shader's main(): the planet chunk supplies surface(), lightModel()
 * and haze().
 */
const SURFACE_MAIN = /* glsl */ `
void main() {
  vec3 p = normalize(vObj);
  // a shard ends exactly at its fractures: the mesh gives a triangle a fracture runs through
  // to every plate it touches, and each copy keeps its own plate's part
  if (uShell > 0.0 && eggPlate(p) != int(vPlate + 0.5)) discard;
  vec3 N0 = normalize(vNormW);
  if (vInner > 0.5) N0 = -N0;
  vec3 V = normalize(cameraPosition - vPosW);
  vec3 L = normalize(uSun - vPosW);
  float fp = footprint(abs(dot(N0, V)));
  Surf s = surface(p, fp);
  vec3 N = N0;
  if (BUMP_K > 0.0) N = bumpNormal(vPosW, N0, s.height * uRadius * BUMP_K);
  float mu0g = dot(N0, L);
  float mu0 = dot(N, L);
  float mu = clamp(dot(N0, V), 0.0, 1.0);
  float lit = lightModel(mu0, mu0g, mu) * s.shadow;
  vec3 col = s.albedo * SUN_LIGHT * lit;
  if (s.spec > 0.0) {
    vec3 H = normalize(L + V);
    float nh = max(dot(N, H), 0.0);
    float fres = 0.04 + 0.96 * pow(1.0 - max(dot(V, H), 0.0), 5.0);
    col += SUN_LIGHT * s.spec * pow(nh, s.gloss) * (s.gloss + 2.0) * 0.125 * fres * smoothstep(0.0, 0.15, mu0g) * s.shadow;
  }
  float night = 1.0 - smoothstep(-0.15, 0.2, mu0g);
  col += s.albedo * NIGHT_FILL * (0.3 + 0.7 * night);
  col += NIGHT_RIM * pow(1.0 - mu, 3.0) * night;
  col = haze(col, mu0g, mu);
  col += s.emit;
  col += HOT_COLOR * uHot * pow(1.0 - mu, 2.5);
  if (uCrack > 0.0) col = eggCrack(col, p, fp * 0.6);
  if (uShell > 0.0) {
    col *= 1.0 - smoothstep(0.45, 1.0, uShell);
    if (vInner > 0.5) col = eggInterior(p);
  }
  gl_FragColor = vec4(col, 1.0);
}
`;

/** @param {PlanetLook['light']} light */
function lightModelGlsl(light) {
  const k = fl(light.k);
  const term = 'smoothstep(-0.03, 0.06, mu0g)';
  if (light.model === 'lunar') {
    return `float lightModel(float mu0, float mu0g, float mu) {
  float m = max(mu0, 0.0);
  float ls = 2.0 * m / (m + max(mu, 0.05));
  return mix(m, ls, ${k}) * ${term};
}`;
  }
  if (light.model === 'wrap') {
    return `float lightModel(float mu0, float mu0g, float mu) {
  float w = clamp((mu0 + ${k}) / (1.0 + ${k}), 0.0, 1.0);
  return pow(w, 1.35);
}`;
  }
  if (light.model === 'minnaert') {
    return `float lightModel(float mu0, float mu0g, float mu) {
  float m = max(mu0, 0.0);
  return pow(m, ${k}) * pow(max(mu, 0.08), ${fl(light.k - 1)}) * ${term};
}`;
  }
  return `float lightModel(float mu0, float mu0g, float mu) {
  return max(mu0, 0.0) * ${term};
}`;
}

/** @param {PlanetLook['haze']} h */
function hazeGlsl(h) {
  if (!h) return 'vec3 haze(vec3 col, float mu0g, float mu) { return col; }';
  return `vec3 haze(vec3 col, float mu0g, float mu) {
  return col + ${glslColor(h.color, h.k)} * SUN_LIGHT * pow(1.0 - mu, ${fl(h.power)}) * smoothstep(-0.25, 0.45, mu0g);
}`;
}

/**
 * A latitude-band colour function from a zone table.
 * @param {string} name
 * @param {Zone[]} zones
 */
function zonesGlsl(name, zones) {
  let s = `vec3 ${name}(float lat) {\n  vec3 c = ${glslColor(zones[0].color)};\n`;
  for (let i = 1; i < zones.length; i++) {
    const edge = zones[i - 1].to;
    const soft = zones[i - 1].soft ?? 1;
    s += `  c = mix(c, ${glslColor(zones[i].color)}, smoothstep(${fl(edge - soft)}, ${fl(edge + soft)}, lat));\n`;
  }
  return s + '  return c;\n}\n';
}

// ------------------------------------------------------------ Mercury ---

const MERCURY = (/** @type {PlanetLook} */ L) => /* glsl */ `
const vec3 M_BASE = ${glslColor(L.colors.base)};
const vec3 M_PLAINS = ${glslColor(L.colors.plains)};
const vec3 M_DARK = ${glslColor(L.colors.dark)};
const vec3 M_FRESH = ${glslColor(L.colors.fresh)};
// one layer of craters: x height (object units), y freshness (bright young ejecta)
vec2 craterLayer(vec3 p, float scale, float dens, float seed) {
  vec3 q = p * scale;
  vec3 ip = floor(q);
  vec3 fq = q - ip;
  float h = 0.0;
  float fresh = 0.0;
  for (int z = -1; z <= 1; z++) {
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec3 g = vec3(float(x), float(y), float(z));
        vec3 cell = ip + g;
        vec3 hc = hash33(cell + seed);
        if (hc.x > dens) continue;
        vec3 c = g + 0.15 + 0.7 * hash33(cell * 1.31 + seed + 17.17);
        float R = 0.1 + 0.36 * hc.y * hc.y;
        float d = length(fq - c) / R;
        if (d > 2.4) continue;
        float age = hc.z;
        float depth = mix(0.85, 0.25, age);
        float bowl = d < 1.0 ? -min(1.0, (1.0 - d * d) * 1.6) * depth : 0.0;
        float x1 = d - 1.0;
        float rim = exp(-x1 * x1 * (x1 < 0.0 ? 60.0 : 9.0)) * mix(0.3, 0.12, age);
        float ej = d > 1.0 ? exp(-x1 * 2.8) * 0.06 : 0.0;
        h += (R / scale) * (bowl + rim + ej);
        float young = 1.0 - smoothstep(0.0, 0.35, age);
        fresh += young * (d < 1.0 ? 0.8 : exp(-x1 * 2.2) * 0.6);
      }
    }
  }
  return vec2(h, fresh);
}
// bright ray systems from a few young craters
float rayLayer(vec3 p, float scale, float dens, float seed) {
  vec3 ip = floor(p * scale);
  float r = 0.0;
  for (int z = -1; z <= 1; z++) {
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec3 cell = ip + vec3(float(x), float(y), float(z));
        vec3 hc = hash33(cell + seed);
        if (hc.x > dens) continue;
        vec3 c3 = (cell + 0.2 + 0.6 * hash33(cell + seed + 5.5)) / scale;
        float len = length(c3);
        if (abs(len - 1.0) > 0.2) continue;
        vec3 cn = c3 / len;
        vec3 dv = p - cn;
        float d = length(dv);
        float R = 0.01 + 0.012 * hc.y;
        if (d > R * 18.0) continue;
        vec3 t1 = normalize(cross(cn, vec3(0.31, 0.95, 0.07)));
        vec3 t2 = cross(cn, t1);
        float a = atan(dot(dv, t2), dot(dv, t1));
        float ray = pow(abs(sin(a * (3.0 + floor(hc.z * 4.0)) + hc.y * 6.0)), 10.0) * 0.7
                  + pow(abs(sin(a * 9.0 + hc.z * 9.0)), 24.0) * 0.6
                  + pow(abs(sin(a * 19.0 + hc.x * 40.0)), 40.0) * 0.5;
        float fall = exp(-d / (R * 4.5));
        float halo = exp(-max(d - R, 0.0) / (R * 0.9));
        r += ray * fall * smoothstep(R * 0.8, R * 1.8, d) + halo * 0.8;
      }
    }
  }
  return r;
}
Surf surface(vec3 p, float fp) {
  Surf s = surfInit();
  float plains = smoothstep(0.06, 0.3, fbm(p * 1.7 + 3.1, 4, fp * 1.7));
  float lrm = smoothstep(0.12, 0.42, fbm(p * 2.6 + 9.4, 3, fp * 2.6));
  float h = 0.0;
  float fresh = 0.0;
  vec2 c = craterLayer(p, 2.4, 0.5, 1.0);
  h += c.x;
  fresh += c.y * 0.35;
  float k = 1.0 - smoothstep(0.15, 0.45, fp * 6.5);
  if (k > 0.0) {
    c = craterLayer(p, 6.5, 0.62, 7.0);
    h += c.x * mix(1.0, 0.35, plains) * k;
    fresh += c.y * 0.45 * k;
  }
#if TIER < 2
  k = 1.0 - smoothstep(0.15, 0.45, fp * 17.0);
  if (k > 0.0) {
    c = craterLayer(p, 17.0, 0.72, 13.0);
    h += c.x * mix(1.0, 0.45, plains) * k;
    fresh += c.y * 0.35 * k;
  }
#endif
#if TIER == 0
  k = 1.0 - smoothstep(0.15, 0.45, fp * 41.0);
  if (k > 0.0) {
    c = craterLayer(p, 41.0, 0.8, 23.0);
    h += c.x * mix(1.0, 0.6, plains) * k;
    fresh += c.y * 0.2 * k;
  }
#endif
  h += 0.0015 * fbm(p * 60.0, 3, fp * 60.0);
  float rays = rayLayer(p, 2.2, 0.32, 31.0);
  vec3 alb = mix(M_BASE, M_PLAINS, plains * 0.8);
  alb = mix(alb, M_DARK, lrm * 0.55);
  alb *= 0.9 + 0.12 * fbm(p * 11.0 + 5.0, 3, fp * 11.0);
  alb = mix(alb, M_FRESH, clamp(fresh * 0.45 + rays * 0.55, 0.0, 0.8));
  s.albedo = alb;
  s.height = h;
  return s;
}
`;

// --------------------------------------------------------------- Venus ---

const VENUS = (/** @type {PlanetLook} */ L) => /* glsl */ `
const vec3 V_A = ${glslColor(L.colors.a)};
const vec3 V_B = ${glslColor(L.colors.b)};
const vec3 V_DARK = ${glslColor(L.colors.dark)};
Surf surface(vec3 p, float fp) {
  Surf s = surfInit();
  float lat = asin(clamp(p.y, -1.0, 1.0));
  // the cloud tops super-rotate, the equator ahead of the mid-latitudes: a faint sideways Y
  float lon = atan(p.x, p.z) + uTime * 0.003;
  float ch = lon + 1.1 * abs(lat);
  vec3 q = vec3(sin(ch) * cos(lat), sin(lat) * 1.5, cos(ch) * cos(lat));
  float n1 = fbm(q * 1.2 + 2.0, 4, fp * 2.0);
  float n2 = fbm(vec3(q.x, q.y * 2.2, q.z) * 1.7 + n1 * 0.9 + 4.0, 4, fp * 4.0);
  float band = 0.5 + 0.5 * n2;
  vec3 alb = mix(V_A, V_B, smoothstep(0.1, 0.9, band));
  alb = mix(alb, V_DARK, smoothstep(0.45, 0.1, band) * 0.22 * (1.0 - smoothstep(0.9, 1.25, abs(lat))));
  // bright polar hoods
  alb = mix(alb, V_B, smoothstep(0.95, 1.3, abs(lat)) * 0.6);
  s.albedo = alb * (0.98 + 0.03 * n1);
  return s;
}
`;

// --------------------------------------------------------------- Earth ---

const EARTH_MAP_GLSL = () => /* glsl */ `
uniform ivec4 uEarthMap[${MAP_VEC4}];
int mapCell(int i, int j) {
  i = i - (i / 96) * 96;
  if (i < 0) i += 96;
  j = clamp(j, 0, 47);
  int k = j * 96 + i;
  int wi = k / ${MAP_PER_WORD};
  int sh = (k - wi * ${MAP_PER_WORD}) * 2;
  ivec4 v = uEarthMap[wi / 4];
  int c = wi - (wi / 4) * 4;
  int word = c == 0 ? v.x : (c == 1 ? v.y : (c == 2 ? v.z : v.w));
  return (word >> sh) & 3;
}
vec3 cellKind(int c) {
  return vec3(c > 0 ? 1.0 : 0.0, c == 2 ? 1.0 : 0.0, c == 3 ? 1.0 : 0.0);
}
// x land, y dry, z ice: a smooth field over the map's cells (a quadratic B-spline over 3 x 3
// cells), so its 0.5 contour is a rounded coast, not the cells' stair steps
vec3 earthMap(float lon, float lat) {
  float u = (lon / S_TAU + 0.5) * 96.0 - 0.5;
  float v = (0.5 - lat / S_PI) * 48.0 - 0.5;
  float iu = floor(u + 0.5);
  float iv = floor(v + 0.5);
  vec2 f = vec2(u - iu, v - iv);
  vec3 wu = vec3(0.5 * (0.5 - f.x) * (0.5 - f.x), 0.75 - f.x * f.x, 0.5 * (0.5 + f.x) * (0.5 + f.x));
  vec3 wv = vec3(0.5 * (0.5 - f.y) * (0.5 - f.y), 0.75 - f.y * f.y, 0.5 * (0.5 + f.y) * (0.5 + f.y));
  int i = int(iu);
  int j = int(iv);
  vec3 acc = vec3(0.0);
  for (int b = 0; b < 3; b++) {
    vec3 row = cellKind(mapCell(i - 1, j + b - 1)) * wu.x + cellKind(mapCell(i, j + b - 1)) * wu.y + cellKind(mapCell(i + 1, j + b - 1)) * wu.z;
    acc += row * (b == 0 ? wv.x : (b == 1 ? wv.y : wv.z));
  }
  return acc;
}
// the same, bilinear over 2 x 2 cells: enough for the clouds to find the deserts
vec3 earthMapFast(float lon, float lat) {
  float u = (lon / S_TAU + 0.5) * 96.0 - 0.5;
  float v = (0.5 - lat / S_PI) * 48.0 - 0.5;
  float fu = floor(u);
  float fv = floor(v);
  int i = int(fu);
  int j = int(fv);
  vec2 t = vec2(u - fu, v - fv);
  vec3 a = cellKind(mapCell(i, j));
  vec3 b = cellKind(mapCell(i + 1, j));
  vec3 c = cellKind(mapCell(i, j + 1));
  vec3 d = cellKind(mapCell(i + 1, j + 1));
  return mix(mix(a, b, t.x), mix(c, d, t.x), t.y);
}
// a soft patch of angular radius about r round c
float earthBlob(vec3 p, vec3 c, float r) {
  return exp(-2.0 * (1.0 - dot(p, c)) / (r * r));
}
`;

const EARTH_CLOUDS = (/** @type {PlanetLook} */ L) => /* glsl */ `
uniform float uCloudTime;
uniform float uCloudRot;
// a few cyclones in the storm tracks: the flow turns round them (their fronts come out
// comma-shaped)
vec3 cycloneSwirl(vec3 p) {
  for (int i = 0; i < 7; i++) {
    float fi = float(i);
    float hemi = i < 3 ? 1.0 : -1.0;
    vec3 c = dirLL(hemi * (44.0 + 16.0 * hash11(fi * 3.7 + 1.0)), -170.0 + 53.0 * fi + 30.0 * hash11(fi + 9.0));
    float d = length(p - c);
    float R = 0.14 + 0.12 * hash11(fi * 7.1);
    float k = 1.0 - smoothstep(0.0, R, d);
    p = rotAxis(p, c, hemi * k * k * (1.6 + 1.4 * hash11(fi * 1.3)));
  }
  return p;
}
// cloud cover 0..1 at p (cloud space) over g (the ground below, ground space). dry: how dry
// the ground is (clear deserts); wo: the warp's octaves; fine: the small-scale texture, the
// streaks and the marine stratocumulus (the shadows skip them)
float cloudDensity(vec3 p, vec3 g, float fp, int oct, int wo, float dry, bool fine) {
  float t = uCloudTime * 0.002;
  float y = p.y;
  float ay = abs(y);
  vec3 ps = cycloneSwirl(p);
  // the fronts lean: longitude sheared with latitude
  ps = rotY(ps, 0.55 * ps.y);
  // drawn out along the latitudes, most in the storm tracks
  float storm = smoothstep(0.35, 0.6, ay) * (1.0 - smoothstep(0.86, 0.97, ay));
  float ew = 1.25 + 1.2 * storm;
  vec3 pe = vec3(ps.x, ps.y * ew, ps.z);
  vec3 q = pe * 1.4 + vec3(0.0, 0.0, t);
  vec3 w = vec3(fbm(q + 1.1, wo, fp * 2.5 * ew), fbm(q + 4.7, wo, fp * 2.5 * ew), fbm(q + 8.3, wo, fp * 2.5 * ew));
  float n = fbm(pe * 2.6 + w * 1.15 + vec3(t * 2.0, 0.0, 0.0), oct, fp * 4.0 * ew);
  // where clouds gather: the ITCZ and the storm tracks; clear subtropical highs and deserts
  float bias = 0.12 * exp(-pow((y - 0.06) / 0.06, 2.0))
             - 0.2 * exp(-pow((ay - 0.42) / 0.15, 2.0))
             + 0.1 * storm
             - 0.35 * dry;
  // weather systems: broad regions of cloud and of clear sky
  float sys = fbm(pe * 0.85 + w * 0.6 + 40.0, 3, fp * 0.85 * ew);
  float base = n + bias + 0.3 * sys;
  // mostly thin cover; thick bright cores only where the field peaks
  float d = smoothstep(-0.1, 0.55, base);
  d = d * sqrt(d);
  if (!fine) return d;
  // long thin streaks: cirrus and sheared cloud along the storm tracks
  // the thinner cover breaks into clusters with clear gaps between; the thick cores stay whole
  float cl = fbm(ps * 6.5 + w * 2.2 + 11.0, 3, fp * 6.5);
  d *= 0.3 + 0.7 * smoothstep(-0.5, 0.35, cl + 0.8 * (d - 0.4));
  // a few long thin streaks: cirrus and sheared cloud along the storm tracks
  float st = fbm(vec3(ps.x * 2.6, ps.y * 13.0, ps.z * 2.6) + w * 2.0 + 30.0, 3, fp * 13.0);
  float streak = smoothstep(0.15, 0.55, st) * (0.25 + 0.75 * storm) * smoothstep(-0.12, 0.25, base);
  d = d + 0.2 * streak * (1.0 - d);
  // marine stratocumulus off the west coasts: sheets of small closed cells
  float sc = earthBlob(g, dirLL(27.0, -128.0), 0.2) + earthBlob(g, dirLL(-19.0, -84.0), 0.24)
           + earthBlob(g, dirLL(-17.0, 4.0), 0.2) + 0.7 * earthBlob(g, dirLL(23.0, -24.0), 0.13)
           + 0.6 * earthBlob(g, dirLL(-27.0, 104.0), 0.18);
  sc = clamp(sc, 0.0, 1.0) * (1.0 - dry);
  sc *= smoothstep(-0.35, 0.15, n + 0.1 * w.x);
  if (sc > 0.03) {
    vec2 F = cellF12(g * 75.0);
    float cells = smoothstep(0.0, 0.25, F.y - F.x);
    cells = mix(cells, 0.7, smoothstep(0.25, 0.6, fp * 75.0));
    d = max(d, sc * (0.22 + 0.22 * cells));
  }
  // ragged, soft edges
  float ft = fbm(ps * 14.0 + w * 3.0, 3, fp * 14.0);
  return clamp(d * (0.8 + 0.4 * ft), 0.0, 1.0);
}
`;

const EARTH = (/** @type {PlanetLook} */ L) => /* glsl */ `
const vec3 E_DEEP = ${glslColor(L.colors.deep)};
const vec3 E_MID = ${glslColor(L.colors.mid)};
const vec3 E_SHELF = ${glslColor(L.colors.shelf)};
const vec3 E_SHALLOW = ${glslColor(L.colors.shallow)};
const vec3 E_JUNGLE = ${glslColor(L.colors.jungle)};
const vec3 E_FOREST = ${glslColor(L.colors.forest)};
const vec3 E_BOREAL = ${glslColor(L.colors.boreal)};
const vec3 E_TUNDRA = ${glslColor(L.colors.tundra)};
const vec3 E_SAVANNA = ${glslColor(L.colors.savanna)};
const vec3 E_STEPPE = ${glslColor(L.colors.steppe)};
const vec3 E_SAND = ${glslColor(L.colors.sand)};
const vec3 E_ERG = ${glslColor(L.colors.erg)};
const vec3 E_RED = ${glslColor(L.colors.red)};
const vec3 E_ROCK = ${glslColor(L.colors.rock)};
const vec3 E_SALT = ${glslColor(L.colors.salt)};
const vec3 E_MOUNTAIN = ${glslColor(L.colors.mountain)};
const vec3 E_ICE = ${glslColor(L.colors.ice)};
uniform vec3 uSunObj;
// the deserts as photos show them: pale gravel plains, ochre and rust sand seas, dark rocky
// plateaus, pale salt flats
vec3 desertColor(vec3 p, float det, float fp) {
  float dn = fbm(p * 3.5 + 8.0, 4, fp * 3.5);
  vec3 c = mix(E_SAND, E_ERG, smoothstep(-0.12, 0.22, dn));
  c = mix(c, E_RED, smoothstep(0.12, 0.42, dn + 0.25 * det) * 0.7);
  // dune ripples in the sand seas
  float dk = 1.0 - smoothstep(0.25, 0.6, fp * 70.0);
  if (dk > 0.0) c *= 1.0 + 0.07 * dk * snoise(vec3(p.x * 70.0, p.y * 26.0, p.z * 70.0) + 2.0 * det) * smoothstep(-0.05, 0.25, dn);
  // Tibesti, Ahaggar, Air, the Fezzan, Arabia's lava fields, and a scatter of others
  float rock = earthBlob(p, dirLL(20.8, 18.0), 0.06) + earthBlob(p, dirLL(23.3, 5.6), 0.07)
             + 0.8 * earthBlob(p, dirLL(18.0, 8.6), 0.04) + 0.5 * earthBlob(p, dirLL(26.0, 12.5), 0.06)
             + 0.6 * earthBlob(p, dirLL(24.5, 39.5), 0.08) + 0.5 * earthBlob(p, dirLL(-23.0, 132.0), 0.08);
  float rn = snoise(p * 7.0 + 1.0);
  rock = rock * (0.55 + 0.6 * smoothstep(-0.4, 0.5, rn + det)) + 0.25 * smoothstep(0.35, 0.8, rn + 0.6 * det);
  float rk = smoothstep(0.25, 0.9, rock + 0.3 * det);
  // cut by dry valleys: ridged relief, dark rock and pale wadis
  float rr = 1.0 - abs(snoise(p * 22.0 + 5.0));
  rr = mix(rr, 0.6, smoothstep(0.25, 0.6, fp * 22.0));
  // (the rock keeps much of the sand's own colour: darker and browner, not a grey stain)
  c = mix(c, mix(E_ROCK, c * 0.62, 0.72) * (0.74 + 0.5 * rr * rr + 0.15 * det), rk * 0.6);
  // salt flats and dry lake beds
  float salt = smoothstep(0.68, 0.86, snoise(vec3(p.x * 9.0, p.y * 5.0, p.z * 9.0) + 3.0) + 0.3 * det) * (1.0 - rk);
  return mix(c, E_SALT, salt * 0.5);
}
Surf surface(vec3 p, float fp) {
  Surf s = surfInit();
  // the coasts: the map's smooth field, its lookup warped by two octaves and noise added before
  // the threshold, strongest at the coast, so they come out fractal: bays, capes, islands
  vec3 w1 = vec3(snoise(p * 3.0 + 1.3), snoise(p * 3.0 + 7.1), snoise(p * 3.0 + 13.7));
  vec3 w2 = vec3(snoise(p * 8.0 + 3.3), snoise(p * 8.0 + 9.1), snoise(p * 8.0 + 15.7));
  vec3 pw = normalize(p + 0.03 * w1 + 0.018 * (1.0 - smoothstep(0.25, 0.6, fp * 8.0)) * w2);
  float lat = asin(clamp(pw.y, -1.0, 1.0));
  float lon = atan(pw.x, pw.z);
  vec3 m = earthMap(lon, lat);
  float det = fbm(p * 11.0 + 5.0, OCT, fp * 11.0);
  float cn = fbm(p * 19.0 + 2.0, OCT - 1, fp * 19.0);
  float edge = 4.0 * m.x * (1.0 - m.x);
  float landF = m.x + 0.2 * det + 0.4 * cn * (0.35 + 0.65 * edge);
  float aw = fwidth(landF);
  float land = smoothstep(0.5 - 0.012 - aw, 0.5 + 0.012 + aw, landF);
  float alat = abs(degrees(lat));
  // ocean: deep blue, lighter over the shelves
  float shelf = smoothstep(0.15, 0.5, landF) * (1.0 - land);
  vec3 ocean = mix(E_DEEP, E_MID, 0.5 + 0.5 * snoise(p * 4.0 + 2.0));
  ocean = mix(ocean, E_SHELF, shelf * 0.7);
  ocean = mix(ocean, E_SHALLOW, smoothstep(0.4, 0.5, landF) * (1.0 - land) * 0.5);
  // land: forests by latitude, drier toward the deserts
  float n2 = fbm(p * 6.5 + 2.0, OCT - 1, fp * 6.5);
  vec3 green = mix(E_JUNGLE, E_FOREST, smoothstep(6.0, 20.0, alat + 6.0 * n2));
  green = mix(green, E_BOREAL, smoothstep(46.0, 56.0, alat + 5.0 * n2));
  green = mix(green, E_TUNDRA, smoothstep(62.0, 70.0, alat + 4.0 * n2));
  // the tropics' dry seasons: olive savanna between the rainforest and the deserts
  float sav = smoothstep(6.0, 13.0, alat + 5.0 * n2) * (1.0 - smoothstep(22.0, 32.0, alat + 6.0 * n2));
  green = mix(green, E_SAVANNA, sav * smoothstep(-0.3, 0.3, n2 + 0.2) * 0.7);
  float dry = clamp(m.y * 1.1 + 0.28 * n2 + 0.1 * det, 0.0, 1.0);
  // the Sahel: a broad fade from savanna through steppe into the desert
  vec3 landC = mix(green, E_SAVANNA, smoothstep(0.02, 0.32, dry));
  landC = mix(landC, E_STEPPE, smoothstep(0.25, 0.58, dry));
  if (dry > 0.45) landC = mix(landC, desertColor(p, det, fp), smoothstep(0.48, 0.82, dry));
  landC *= 0.88 + 0.24 * (0.5 + 0.5 * det);
  // mountain chains: ridged noise, greyer and in relief, only along a few belts
  float belt = smoothstep(0.25, 0.6, snoise(p * 1.7 + 3.0));
  float rg = 1.0 - abs(fbm(p * 9.0 + 4.0, 3, fp * 9.0));
  rg = rg * rg * rg * smoothstep(0.6, 0.85, landF) * belt;
  landC = mix(landC, E_MOUNTAIN, rg * 0.35);
  vec3 col = mix(ocean, landC, land);
  // ice: the ice sheets, cold land, sea ice round the poles
  float iceN = 5.0 * det;
  float ice = land * max(smoothstep(0.35, 0.6, m.z + 0.2 * det), smoothstep(70.0, 76.0, alat + iceN));
  float seaIce = (1.0 - land) * (lat > 0.0 ? smoothstep(76.0, 81.0, alat + iceN * 1.4) : smoothstep(66.0, 70.0, alat + iceN * 1.4));
  float iceAll = clamp(ice + seaIce, 0.0, 1.0);
  col = mix(col, E_ICE * (0.92 + 0.08 * det), iceAll);
  s.albedo = col;
  // the sun's glint off the sea: broad and soft (wind-roughened water)
  s.spec = (1.0 - land) * (1.0 - iceAll) * 1.1;
  s.gloss = 12.0 + 5.0 * snoise(p * 3.0 + 9.0);
  s.height = (rg * 0.0022 + det * 0.0005) * land * (1.0 - iceAll);
#if TIER < 1
  // the clouds' shadows, a little off toward the night side
  vec3 pc = normalize(rotY(p, uCloudRot) + uSunObj * ${fl(L.clouds ? L.clouds.height * 1.5 : 0.015)});
  float cd = cloudDensity(pc, p, fp * 2.0, 2, 2, m.y, false);
  s.shadow = 1.0 - 0.45 * cd;
#endif
  return s;
}
`;

// ---------------------------------------------------------------- Mars ---

const MARS = (/** @type {PlanetLook} */ L) => /* glsl */ `
const vec3 MA_BRIGHT = ${glslColor(L.colors.bright)};
const vec3 MA_MID = ${glslColor(L.colors.mid)};
const vec3 MA_DARK = ${glslColor(L.colors.dark)};
const vec3 MA_ICE = ${glslColor(L.colors.ice)};
float marsCraters(vec3 p, float scale, float seed) {
  vec3 q = p * scale;
  vec3 ip = floor(q);
  vec3 fq = q - ip;
  float h = 0.0;
  for (int z = -1; z <= 1; z++) {
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec3 g = vec3(float(x), float(y), float(z));
        vec3 hc = hash33(ip + g + seed);
        if (hc.x > 0.55) continue;
        vec3 c = g + 0.15 + 0.7 * hash33((ip + g) * 1.31 + seed + 17.17);
        float R = 0.12 + 0.3 * hc.y * hc.y;
        float d = length(fq - c) / R;
        if (d > 2.0) continue;
        float x1 = d - 1.0;
        float bowl = d < 1.0 ? -min(1.0, (1.0 - d * d) * 1.8) * 0.5 : 0.0;
        float rim = exp(-x1 * x1 * (x1 < 0.0 ? 50.0 : 10.0)) * 0.18;
        h += (R / scale) * (bowl + rim) * mix(1.0, 0.4, hc.z);
      }
    }
  }
  return h;
}
// a soft gaussian patch of angular radius about r round c
float blobAt(vec3 p, vec3 c, float r) {
  return exp(-2.0 * (1.0 - dot(p, c)) / (r * r));
}
Surf surface(vec3 p, float fp) {
  Surf s = surfInit();
  float lat = asin(clamp(p.y, -1.0, 1.0));
  float latd = degrees(lat);
  vec3 w = normalize(p + 0.05 * vec3(snoise(p * 2.0), snoise(p * 2.0 + 11.0), snoise(p * 2.0 + 23.0)));
  float n = fbm(w * 2.2, OCT, fp * 2.2);
  float n2 = fbm(w * 7.0 + 4.0, OCT, fp * 7.0);
  // the dark basaltic regions as one smooth field: a band across the southern highlands
  // and the classic markings; their edges are cut fractal by the noise
  float f = 0.72 * exp(-pow((latd + 15.0) / 15.0, 2.0)) * (0.5 + 0.5 * smoothstep(-0.35, 0.35, n));
  f = max(f, blobAt(w, dirLL(9.0, 70.0), 0.2));    // Syrtis Major
  f = max(f, 0.9 * blobAt(w, dirLL(-3.0, 63.0), 0.2));
  f = max(f, 0.85 * blobAt(w, dirLL(47.0, -30.0), 0.25)); // Acidalia
  f = max(f, 0.8 * blobAt(w, dirLL(-5.0, 2.0), 0.17));  // Sinus Meridiani
  f = max(f, 0.7 * blobAt(w, dirLL(-22.0, 150.0), 0.28)); // Mare Cimmerium
  f = max(f, 0.75 * blobAt(w, dirLL(-26.0, -87.0), 0.12)); // Solis Lacus
  f = max(f, 0.5 * blobAt(w, dirLL(44.0, 115.0), 0.3)); // Utopia
  f *= 1.0 - blobAt(p, dirLL(-42.0, 70.0), 0.3);    // Hellas, bright
  f *= 1.0 - blobAt(p, dirLL(-50.0, -42.0), 0.18);  // Argyre
  f *= 1.0 - 0.8 * blobAt(p, dirLL(8.0, -115.0), 0.42);  // Tharsis
  f *= 1.0 - 0.6 * blobAt(p, dirLL(22.0, 15.0), 0.35);   // Arabia
  float dark = smoothstep(0.34, 0.6, f + 0.26 * n2 + 0.08 * n);
  dark *= 0.6 + 0.4 * smoothstep(0.35, 0.95, f + 0.2 * n2);
  vec3 alb = mix(MA_BRIGHT, MA_MID, smoothstep(-0.45, 0.55, n));
  alb = mix(alb, MA_DARK, dark * 0.85);
  alb *= 0.95 + 0.07 * n2;
  // Valles Marineris: a long canyon east of Tharsis
  float lonv = degrees(atan(p.x, p.z));
  float along = smoothstep(-100.0, -92.0, lonv) * (1.0 - smoothstep(-48.0, -40.0, lonv));
  float vy = latd + 8.0 + (lonv + 70.0) * 0.08 + 1.2 * snoise(p * 9.0);
  float canyon = along * (1.0 - smoothstep(0.4, 1.8, abs(vy)));
  alb = mix(alb, MA_DARK * 0.9, canyon * 0.5);
  float h = -canyon * 0.01;
  // Olympus Mons and the Tharsis volcanoes: low broad shields
  h += 0.02 * capAt(p, dirLL(18.4, -134.0), 0.1) + 0.01 * capAt(p, dirLL(1.0, -112.0), 0.06);
#if TIER < 2
  float kc = 1.0 - smoothstep(0.15, 0.45, fp * 8.0);
  if (kc > 0.0) h += 0.32 * marsCraters(p, 8.0, 3.0) * kc * (0.3 + 0.7 * smoothstep(0.1, -0.3, p.y));
#endif
  h += 0.002 * n2;
  // polar caps: the north one large and bright, the south one small and off-centre
  float capN = smoothstep(72.0, 76.0, latd + 3.0 * n2);
  float capS = capAt(p, normalize(vec3(0.05, -1.0, 0.03)), 0.16 + 0.03 * n2);
  float cap = max(capN, capS);
  alb = mix(alb, MA_ICE * (0.92 + 0.08 * n2), cap);
  s.albedo = alb;
  s.height = h * (1.0 - cap);
  return s;
}
`;

// ------------------------------------------------------------- Jupiter ---

const JUPITER = (/** @type {PlanetLook} */ L) => /* glsl */ `
const vec3 J_SPOT = ${glslColor(L.colors.spot)};
const vec3 J_SPOTC = ${glslColor(L.colors.spotCore)};
const vec3 J_HOLLOW = ${glslColor(L.colors.hollow)};
const vec3 J_FEST = ${glslColor(L.colors.festoon)};
const vec3 J_OVAL = ${glslColor(L.colors.oval)};
const vec3 J_POLAR = ${glslColor(L.colors.polar)};
${zonesGlsl('bandColor', /** @type {Zone[]} */ (L.zones))}
// eddies: vortices curl the bands into spirals. One per cell at most (cx degrees of
// longitude by cy of latitude), each fading to nothing before its cell's edge, so a single
// cell lookup is continuous. x: the curled latitude; y: the eddy's core, + for an
// anticyclone (pale oval), - for a cyclone.
vec2 eddies(float lond, float lw, float fp, float cx, float cy, float salt) {
  vec2 g = vec2(lond / cx, lw / cy);
  vec2 id = floor(g);
  float h = hash11(id.x * 13.13 + id.y * 71.71 + salt);
  float on = smoothstep(0.2, 0.35, h) * (1.0 - smoothstep(0.004 * cy, 0.011 * cy, fp));
  if (on <= 0.0) return vec2(lw, 0.0);
  vec2 c = id + 0.5 + (vec2(hash11(id.x * 3.3 + id.y * 9.1 + salt), hash11(id.x * 5.7 + id.y * 2.9 + salt)) - 0.5) * 0.24;
  // in latitude degrees, the longitude squeezed 2.5:1 (the eddies are drawn out east-west)
  vec2 d = (g - c) * vec2(cx / 2.5, cy);
  float r = length(d) / (0.4 * cy);
  float sgn = h > 0.7 ? 1.0 : -1.0;
  float a = sgn * (2.5 + 3.0 * fract(h * 17.0)) * on;
  float k = 1.0 - smoothstep(0.0, 1.0, r);
  a *= k * k;
  return vec2(c.y * cy + sin(a) * d.x + cos(a) * d.y, sgn * on * (1.0 - smoothstep(0.1, 0.45, r)));
}
Surf surface(vec3 p, float fp) {
  Surf s = surfInit();
  float latd = degrees(asin(clamp(p.y, -1.0, 1.0)));
  // zonal jets: neighbouring latitudes drift past each other
  float jet = sin(latd * 0.42) * 0.7 + sin(latd * 0.17 + 1.3) * 0.3;
  vec3 q = rotY(p, uTime * 0.006 * jet);
  // eddies and waves: a two-step domain warp, drawn out along the latitudes
  vec3 sq = vec3(q.x * 1.7, q.y * 5.5, q.z * 1.7);
  float a1 = fbm(sq + 1.7, OCT, fp * 5.5);
  float a2 = fbm(sq + vec3(5.2, 1.3, 2.8), OCT, fp * 5.5);
  vec3 sw = sq * 2.1 + vec3(a1 * 2.6, a2 * 0.8, -a1 * 2.6);
  float b = fbm(sw + 3.0, OCT, fp * 12.0);
  // a third, finer turn of the warp: filaments and curls along the edges
  vec3 sw3 = vec3(q.x * 7.0, q.y * 16.0, q.z * 7.0) + vec3(b * 3.0, a1 * 1.5, -b * 3.0);
  float c3 = fbm(sw3 + 11.0, OCT, fp * 16.0);
  // the belts' edges churn more than the zones' middles
  float churn = 0.55 + 0.9 * smoothstep(0.1, 1.0, abs(sin(radians(latd) * 14.0)));
  float lw = latd + (2.0 * a2 + 1.4 * b + 0.6 * c3) * churn;
  float lonq = atan(q.x, q.z);
  float lond = degrees(lonq);
  // large eddies on the edges, and smaller ones inside the bands that curl the fine flow
  vec2 e1 = eddies(lond, lw, fp, 20.0, 8.0, 0.0);
  lw = e1.x;
  vec2 e2 = eddies(lond + 3.7, lw, fp, 7.5, 3.2, 17.0);
  float lwf = e2.x;
  lw = mix(lw, lwf, 0.5);
  // the Great Red Spot, in the jets' frame of its latitude
  vec2 lp = localAt(q, dirLL(-22.0, 38.0), vec2(0.16, 0.092));
  float r = length(lp);
  // the bands bend round it, and the belt to its west is torn up
  float bend = (lp.y / max(r, 0.4)) * 2.6 * exp(-r * r * 0.35);
  float wake = smoothstep(-1.0, -2.5, lp.x) * (1.0 - smoothstep(-9.0, -5.0, lp.x)) * exp(-pow(lp.y - 1.1, 2.0) * 0.6);
  lw += bend + wake * 2.5 * b;
  lwf += bend + wake * 3.0 * b;
  // the band colour, its edges blurred by a varying amount
  float fil = fbm(vec3(q.x * 6.0, lwf * 0.75, q.z * 6.0) + vec3(c3 * 1.2, 0.0, -c3 * 1.2), 4, fp * 43.0);
  float bl = 0.5 + 0.9 * smoothstep(-0.3, 0.4, a1 + 0.5 * fil);
  vec3 col = 0.5 * (bandColor(lw - bl) + bandColor(lw + bl));
  // filaments: fine turbulent streaks along the flow lines, inside the bands as well
  float fil2 = fbm(vec3(q.x * 14.0, lwf * 2.0, q.z * 14.0) + 5.0 + vec3(fil, 0.0, -fil) * 2.0, 3, fp * 115.0);
  col *= 0.88 + 0.17 * fil + 0.08 * fil2 + 0.04 * b;
  // colour within the zones: cream, salmon and grey-blue in broad drifting patches
  float hv = fbm(vec3(q.x * 2.2, lw * 0.3, q.z * 2.2) + 21.0 + vec3(a1, 0.0, -a1) * 0.5, 3, fp * 17.0);
  float zone = smoothstep(0.25, 0.5, dot(col, vec3(0.3, 0.55, 0.15)));
  col *= mix(vec3(1.0), vec3(1.07, 0.93, 0.83), smoothstep(0.05, 0.45, hv) * 0.65);
  col *= mix(vec3(1.0), vec3(0.9, 0.96, 1.07), smoothstep(0.05, 0.4, -hv) * (0.35 + 0.45 * (1.0 - zone)));
  col = mix(col, col * vec3(1.04, 1.02, 0.95), zone * smoothstep(-0.1, 0.2, fil) * 0.5);
  // the eddies' cores: pale ovals, and a few dark cyclones
  col = mix(col, J_OVAL, max(e1.y, 0.0) * 0.35 + max(e2.y, 0.0) * 0.15);
  col *= 1.0 - 0.12 * max(-e1.y, 0.0);
  // festoons: blue-grey plumes trailing from the NEB's southern edge into the zone
  float fz = smoothstep(1.5, 4.0, lw) * (1.0 - smoothstep(6.5, 8.0, lw));
  float fpat = sin(lonq * 11.0 + lw * 0.5 + a1 * 3.0 + b * 1.5);
  col = mix(col, J_FEST, smoothstep(0.55, 0.97, fpat) * fz * 0.5);
  // the spot: a swirl of brick red inside a pale hollow
  float sw2 = (1.0 - smoothstep(0.0, 1.3, r)) * 3.0;
  vec2 lr = mat2(cos(sw2), sin(sw2), -sin(sw2), cos(sw2)) * lp;
  float gn = fbm(vec3(lr * 2.0, 7.0 + uTime * 0.002), 4, fp * 20.0);
  float hollow = smoothstep(1.7, 1.15, r + 0.15 * gn) * smoothstep(0.85, 1.05, r);
  col = mix(col, J_HOLLOW, hollow * 0.45);
  vec3 spot = mix(J_SPOT, J_SPOTC, smoothstep(0.85, 0.35, r + 0.1 * gn)) * (0.93 + 0.12 * gn);
  col = mix(col, spot, 1.0 - smoothstep(0.75, 1.02, r + 0.1 * gn));
  // white ovals in the south temperate belt
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float rr = length(localAt(q, dirLL(-33.5 - fi * 1.5, 120.0 + 47.0 * fi), vec2(0.05, 0.032)) + 0.15 * vec2(b, a1));
    col = mix(col, J_OVAL, (1.0 - smoothstep(0.6, 1.0, rr)) * 0.7);
    col *= 1.0 - 0.12 * smoothstep(0.85, 1.05, rr) * (1.0 - smoothstep(1.05, 1.4, rr));
  }
  // polar regions: the bands break up into mottled cells and small storms
  float pol = smoothstep(44.0, 64.0, abs(lw));
  float cz = fbm(q * 6.0 + vec3(a1, a2, b) * 0.8, OCT, fp * 6.0);
  col = mix(col, J_POLAR * (0.86 + 0.26 * cz), pol * 0.8);
  s.albedo = col;
  return s;
}
`;

// -------------------------------------------------------------- Saturn ---

const RING_PROFILE = () => /* glsl */ `
uniform float uRingIn;
uniform float uRingOut;
const vec3 R_C = ${glslColor(PLANET_LOOK.saturn.colors.ringC)};
const vec3 R_BI = ${glslColor(PLANET_LOOK.saturn.colors.ringBi)};
const vec3 R_B = ${glslColor(PLANET_LOOK.saturn.colors.ringB)};
const vec3 R_CD = ${glslColor(PLANET_LOOK.saturn.colors.ringCd)};
const vec3 R_A = ${glslColor(PLANET_LOOK.saturn.colors.ringA)};
// Saturn's rings at radius r (planet radii, as drawn): rgb albedo, a opacity (normal
// incidence). fw: the screen footprint of r, so the fine ringlets fade instead of aliasing.
vec4 ringProfile(float r, float fw) {
  float x = ${fl(RING_REAL.inner)} + (r - uRingIn) * ${fl(RING_REAL.outer - RING_REAL.inner)} / max(uRingOut - uRingIn, 1e-3);
  float k = ${fl(RING_REAL.outer - RING_REAL.inner)} / max(uRingOut - uRingIn, 1e-3);
  float fx = fw * k;
  float w = max(fx, 0.002);
  // C ring: faint, grey; B ring: bright and dense; Cassini division; A ring with Encke's gap
  float tC = clamp((x - 1.239) / 0.288, 0.0, 1.0);
  float tB = clamp((x - 1.527) / 0.424, 0.0, 1.0);
  float tA = clamp((x - 2.025) / 0.245, 0.0, 1.0);
  float opC = 0.07 + 0.1 * tC;
  float opB = mix(0.5, 0.97, smoothstep(0.0, 0.3, tB)) * (1.0 - 0.12 * smoothstep(0.8, 1.0, tB));
  float opCd = 0.07 + 0.05 * smoothstep(0.6, 1.0, (x - 1.951) / 0.074);
  float opA = 0.62 - 0.14 * tA;
  vec3 cB = mix(R_BI, R_B, smoothstep(0.05, 0.55, tB));
  float e1 = smoothstep(1.527 - w, 1.527 + w, x);
  float e2 = smoothstep(1.951 - w, 1.951 + w, x);
  float e3 = smoothstep(2.025 - w, 2.025 + w, x);
  float op = mix(mix(mix(opC, opB, e1), opCd, e2), opA, e3);
  vec3 c = mix(mix(mix(R_C, cB, e1), R_CD, e2), R_A, e3);
  // gaps in the A ring
  op *= 1.0 - 0.92 * (1.0 - smoothstep(0.0, 0.0028 + fx, abs(x - 2.214)));
  op *= 1.0 - 0.7 * (1.0 - smoothstep(0.0, 0.0012 + fx, abs(x - 2.265)));
  // the edges
  op *= smoothstep(1.239, 1.239 + max(w, 0.004), x) * (1.0 - smoothstep(2.27 - max(w, 0.004), 2.27, x));
  // ringlets: fine radial banding, faded where it would be finer than a pixel
  float k1 = 1.0 - smoothstep(0.2, 0.6, fx * 300.0);
  float k2 = 1.0 - smoothstep(0.2, 0.6, fx * 1100.0);
  float band = 1.0 + k1 * 0.4 * (vnoise1(x * 300.0) - 0.5) + k2 * 0.3 * (vnoise1(x * 1100.0 + 7.0) - 0.5);
  op *= band;
  c *= 0.94 + 0.12 * vnoise1(x * 90.0 + 3.0);
  return vec4(c, clamp(op, 0.0, 0.985));
}
`;

const SATURN = (/** @type {PlanetLook} */ L) => /* glsl */ `
const vec3 S_HEX = ${glslColor(L.colors.hex)};
uniform vec3 uRingN;
${RING_PROFILE()}
${zonesGlsl('bandColor', /** @type {Zone[]} */ (L.zones))}
// the rings' shadow: follow the light from this point to the ring plane
float ringShadow(vec3 pos) {
  vec3 Ld = normalize(uSun - pos);
  float dn = dot(Ld, uRingN);
  if (abs(dn) < 1e-4) return 1.0;
  float t = dot(uCentre - pos, uRingN) / dn;
  if (t <= 0.0) return 1.0;
  vec3 hit = pos + Ld * t;
  float r = length(hit - uCentre) / max(uRadius, 1e-6);
  float op = ringProfile(r, 0.004).a;
  float thick = 1.0 - pow(1.0 - op, 1.0 / max(abs(dn), 0.08));
  return 1.0 - 0.92 * thick;
}
Surf surface(vec3 p, float fp) {
  Surf s = surfInit();
  float latd = degrees(asin(clamp(p.y, -1.0, 1.0)));
  float jet = sin(latd * 0.3) * 0.6 + 0.4 * cos(latd * 0.05);
  vec3 q = rotY(p, uTime * 0.004 * jet);
  vec3 sq = vec3(q.x * 1.6, q.y * 6.0, q.z * 1.6);
  float a1 = fbm(sq + 3.0, OCT, fp * 6.0);
  float t2 = fbm(sq * 2.4 + vec3(a1 * 2.0, 0.0, -a1 * 2.0) + 9.0, OCT - 1, fp * 15.0);
  float lw = latd + 1.6 * a1 + 0.7 * t2;
  vec3 col = bandColor(lw);
  float st = fbm(vec3(q.x * 3.0, q.y * 36.0, q.z * 3.0) + t2, 3, fp * 36.0);
  col *= 0.97 + 0.035 * st + 0.03 * t2;
  // the north polar hexagon
  float lonq = atan(q.x, q.z);
  float colat = 90.0 - latd;
  float hx = cos(S_PI / 6.0) / cos(mod(lonq + 0.3, S_TAU / 6.0) - S_PI / 6.0);
  float hr = colat / hx + 0.6 * t2;
  float inHex = 1.0 - smoothstep(13.0, 14.5, hr);
  col = mix(col, S_HEX, inHex * 0.4);
  col *= 1.0 - 0.1 * smoothstep(12.5, 13.6, hr) * (1.0 - smoothstep(13.6, 15.0, hr));
  col = mix(col, S_HEX * 0.8, (1.0 - smoothstep(2.0, 4.0, colat)) * 0.4);
  s.albedo = col;
  s.shadow = ringShadow(vPosW);
  return s;
}
`;

// ------------------------------------------------------------- Neptune ---

const NEPTUNE = (/** @type {PlanetLook} */ L) => /* glsl */ `
const vec3 N_SPOT = ${glslColor(L.colors.spot)};
const vec3 N_CLOUD = ${glslColor(L.colors.cloud)};
${zonesGlsl('bandColor', /** @type {Zone[]} */ (L.zones))}
Surf surface(vec3 p, float fp) {
  Surf s = surfInit();
  float latd = degrees(asin(clamp(p.y, -1.0, 1.0)));
  // retrograde equatorial winds, prograde at high latitudes
  vec3 q = rotY(p, uTime * 0.005 * (1.0 - 2.2 * p.y * p.y));
  float t1 = fbm(vec3(q.x * 2.0, q.y * 7.0, q.z * 2.0) + 3.0, OCT, fp * 7.0);
  float t2 = fbm(vec3(q.x * 4.0, q.y * 22.0, q.z * 4.0) + t1 + 11.0, OCT - 1, fp * 22.0);
  vec3 col = bandColor(latd + 3.0 * t1);
  col *= 0.95 + 0.07 * t1 + 0.04 * t2;
  // the Great Dark Spot, with its bright companion clouds along the poleward edge
  vec2 lp = localAt(q, dirLL(-21.0, 30.0), vec2(0.2, 0.1));
  float r = length(lp + 0.1 * vec2(t2, t1));
  col = mix(col, N_SPOT, (1.0 - smoothstep(0.6, 1.05, r)) * 0.7);
  vec2 cp = lp - vec2(0.25, -1.3);
  float comp = 1.0 - smoothstep(0.12, 0.42, length(vec2(cp.x * 0.5, cp.y)) + 0.15 * t2);
  // methane cirrus: bright streaks drawn out along the flow, in clumps
  vec3 sq = vec3(q.x * 2.2, q.y * 24.0, q.z * 2.2) + vec3(t1, 0.0, -t1) * 1.5;
  float sn = fbm(sq + 9.0, 3, fp * 24.0);
  float lane = smoothstep(18.0, 25.0, abs(latd)) * (1.0 - smoothstep(40.0, 48.0, abs(latd)));
  float clump = smoothstep(0.1, 0.55, snoise(q * 1.8 + 4.0));
  float streak = smoothstep(0.25, 0.6, sn) * lane * clump;
  // Scooter, a small bright cloud farther south
  float scooter = 1.0 - smoothstep(0.5, 1.0, length(localAt(q, dirLL(-42.0, 95.0), vec2(0.07, 0.035)) + 0.2 * vec2(t2, t1)));
  float white = clamp(streak * 0.8 + comp * 0.85 + scooter * 0.8, 0.0, 1.0);
  col = mix(col, N_CLOUD, white * 0.8);
  s.albedo = col;
  return s;
}
`;

const PLANET_CHUNKS = { mercury: MERCURY, venus: VENUS, earth: EARTH, mars: MARS, jupiter: JUPITER, saturn: SATURN, neptune: NEPTUNE };

/**
 * The surface fragment shader for one planet kind.
 * @param {string} kind
 */
export function surfaceFragment(kind) {
  const L = PLANET_LOOK[kind];
  const chunk = /** @type {Record<string, (l: PlanetLook) => string>} */ (PLANET_CHUNKS)[kind];
  if (!L || !chunk) throw new TypeError(`solar shaders: no planet "${kind}"`);
  return [
    TIER_DEFS,
    `const float BUMP_K = ${fl(L.bump)};`,
    NOISE,
    LIGHT_CONSTS(),
    SURFACE_HEAD,
    EGG_CHUNK(),
    kind === 'earth' ? EARTH_MAP_GLSL() + EARTH_CLOUDS(L) : '',
    chunk(L),
    lightModelGlsl(L.light),
    hazeGlsl(L.haze),
    SURFACE_MAIN,
  ].join('\n');
}

// --------------------------------------------------------------- shells ---

/** Earth's cloud shell. */
export function cloudFragment() {
  const L = PLANET_LOOK.earth;
  const C = /** @type {NonNullable<PlanetLook['clouds']>} */ (L.clouds);
  return [
    TIER_DEFS,
    NOISE,
    LIGHT_CONSTS(),
    EARTH_MAP_GLSL(),
    EARTH_CLOUDS(L),
    /* glsl */ `
uniform vec3 uSun;
uniform float uRadius;
uniform float uPix;
uniform float uFade;
varying vec3 vObj;
varying vec3 vPosW;
varying vec3 vNormW;
const vec3 C_ALB = ${glslColor(C.albedo)};
void main() {
  vec3 p = normalize(vObj);
  float fpd = abs(dot(normalize(vNormW), normalize(cameraPosition - vPosW)));
  float fp = uPix > 0.0 ? max(1.6 * uPix * length(vPosW - cameraPosition) / (uRadius * max(fpd, 0.2)), 1e-5) : max(length(fwidth(vObj)), 1e-5);
  vec3 g = rotY(p, -uCloudRot);
  float dry = earthMapFast(atan(g.x, g.z), asin(clamp(g.y, -1.0, 1.0))).y;
  float d = cloudDensity(p, g, fp, OCT, TIER < 1 ? 4 : 3, dry, TIER < 2);
  vec3 N = normalize(vNormW);
  vec3 V = normalize(cameraPosition - vPosW);
  vec3 L = normalize(uSun - vPosW);
  float mu = clamp(dot(N, V), 0.0, 1.0);
  float mu0 = dot(N, L);
  float lit = pow(clamp((mu0 + 0.06) / 1.06, 0.0, 1.0), 0.9);
  // denser to the eye toward the limb
  float a = 1.0 - pow(1.0 - d * 0.92, 1.0 + 1.5 * (1.0 - mu));
  // thin cloud a little greyer than the thick cores
  vec3 col = C_ALB * SUN_LIGHT * lit * (0.78 + 0.22 * d);
  col += C_ALB * NIGHT_FILL * (1.0 - lit) * 0.5;
  gl_FragColor = vec4(col, a * uFade);
}
`,
  ].join('\n');
}

/**
 * A thin atmosphere shell, drawn additively over the planet and just past its limb: the
 * light scattered along each line of sight through a uniform layer between the planet
 * (uRadius) and the shell (uRadius * uShellR), lit where the sun reaches it.
 */
export function atmosphereFragment() {
  return [
    /* glsl */ `
uniform vec3 uSun;
uniform vec3 uCentre;
uniform float uRadius;
uniform float uShellR;
uniform vec3 uAtmColor;
uniform float uFade;
varying vec3 vPosW;
void main() {
  vec3 D = normalize(vPosW - cameraPosition);
  vec3 oc = uCentre - cameraPosition;
  float tca = dot(oc, D);
  float b2 = max(dot(oc, oc) - tca * tca, 0.0);
  float Rp = uRadius;
  float Rs = uRadius * uShellR;
  float outer = sqrt(max(Rs * Rs - b2, 0.0));
  float chord = b2 < Rp * Rp ? outer - sqrt(Rp * Rp - b2) : 2.0 * outer;
  float cmax = 2.0 * sqrt(max(Rs * Rs - Rp * Rp, 1e-8));
  float k = clamp(chord / cmax, 0.0, 1.0);
  float hgt = clamp((sqrt(b2) - Rp) / max(Rs - Rp, 1e-6), 0.0, 1.0);
  float dens = k * k * (1.0 - hgt) * (1.0 - hgt);
  // lit where the line of sight passes over the day side; forward scattering when backlit
  vec3 cp = normalize(cameraPosition + D * tca - uCentre);
  vec3 Lc = normalize(uSun - uCentre);
  float day = smoothstep(-0.3, 0.3, dot(cp, Lc));
  float fwd = pow(max(dot(D, Lc), 0.0), 6.0) * smoothstep(-0.35, 0.05, dot(cp, Lc)) * 1.5;
  vec3 col = uAtmColor * dens * (day + fwd) * uFade;
  gl_FragColor = vec4(col, 1.0);
}
`,
  ].join('\n');
}

/** Saturn's rings: lit from the sun on one face, the planet's shadow across them. */
export function ringFragment() {
  return [
    TIER_DEFS,
    NOISE,
    LIGHT_CONSTS(),
    RING_PROFILE(),
    /* glsl */ `
uniform vec3 uSun;
uniform vec3 uCentre;
uniform float uRadius;
uniform vec3 uRingN;
uniform float uFade;
uniform float uHot;
varying vec3 vPosW;
varying float vR;
void main() {
  float fw = fwidth(vR);
  vec4 pr = ringProfile(vR, fw);
  vec3 L = normalize(uSun - vPosW);
  vec3 V = normalize(cameraPosition - vPosW);
  float sl = dot(L, uRingN);
  float sv = dot(V, uRingN);
  float mu0 = abs(sl);
  float mu = max(abs(sv), 0.02);
  // the planet's shadow
  vec3 oc = uCentre - vPosW;
  float t = dot(oc, L);
  float d = sqrt(max(dot(oc, oc) - t * t, 0.0));
  float sh = t > 0.0 ? smoothstep(uRadius * 0.985, uRadius * 1.012, d) : 1.0;
  // opacity along the line of sight, and how bright the lit face is (Lommel-Seeliger)
  float a = 1.0 - pow(1.0 - pr.a, 1.0 / mu);
  float ls = clamp(2.0 * mu0 / (mu0 + mu), 0.0, 1.4) * smoothstep(0.0, 0.05, mu0);
  vec3 col = pr.rgb * SUN_LIGHT * (0.15 + 0.85 * ls);
  // from the unlit face only light through the thin parts shows
  if (sl * sv < 0.0) col *= (1.0 - pr.a) * 1.4 + 0.08;
  col *= sh;
  col += HOT_COLOR * uHot * 0.3 * pr.a;
  col += pr.rgb * NIGHT_FILL * 0.6;
  gl_FragColor = vec4(col, a * uFade);
}
`,
  ].join('\n');
}

// ----------------------------------------------------------------- sun ---

export function sunFragment() {
  return [
    TIER_DEFS,
    NOISE,
    /* glsl */ `
uniform float uTime;
// 1 as drawn; lower in a dive, so a sun the shot cannot avoid stays calm
uniform float uLevel;
varying vec3 vObj;
varying vec3 vPosW;
varying vec3 vNormW;
const vec3 SUN_CORE = ${glslColor(SUN_LOOK.core, SUN_LOOK.intensity)};
const vec3 SUN_LIMB = ${glslColor(SUN_LOOK.limb, SUN_LOOK.intensity)};
// granulation: x F1, y F2 of a 3D cell field whose points drift slowly
vec2 cellular(vec3 P, float t) {
  vec3 ip = floor(P);
  vec3 fq = P - ip;
  float f1 = 8.0;
  float f2 = 8.0;
  for (int z = -1; z <= 1; z++) {
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec3 g = vec3(float(x), float(y), float(z));
        vec3 h = hash33(ip + g);
        vec3 o = 0.5 + 0.4 * sin(t * (0.5 + 0.7 * h) + S_TAU * h);
        vec3 d = g + o - fq;
        float dd = dot(d, d);
        if (dd < f1) {
          f2 = f1;
          f1 = dd;
        } else if (dd < f2) {
          f2 = dd;
        }
      }
    }
  }
  return sqrt(vec2(f1, f2));
}
float spot(vec3 p, vec3 c, float r, float seed) {
  float d = acos(clamp(dot(p, c), -1.0, 1.0)) / r;
  vec3 e = normalize(cross(c, vec3(0.0, 1.0, 0.0)) + 1e-4);
  float a = atan(dot(p - c, cross(c, e)), dot(p - c, e));
  float fil = 0.75 + 0.25 * sin(a * 23.0 + seed) * sin(a * 7.0 + seed * 2.0);
  float pen = 1.0 - smoothstep(0.85, 1.0, d + 0.1 * fil);
  float umb = 1.0 - smoothstep(0.32, 0.45, d);
  return 1.0 - pen * (0.55 + 0.1 * fil) - umb * 0.33;
}
void main() {
  vec3 p = normalize(vObj);
  float fp = max(length(fwidth(vObj)), 1e-5);
  vec3 N = normalize(vNormW);
  vec3 V = normalize(cameraPosition - vPosW);
  float mu = clamp(dot(N, V), 0.0, 1.0);
  float t = uTime;
  // the photosphere turns faster at the equator
  vec3 q = rotY(p, t * 0.004 * (1.0 - 0.3 * p.y * p.y));
  float gran = 0.55;
  float kg = 1.0 - smoothstep(0.15, 0.5, fp * 34.0);
  if (kg > 0.0) {
    vec2 F = cellular(q * 34.0, t * 0.12);
    gran = mix(gran, smoothstep(0.02, 0.42, F.y - F.x), kg);
  }
  float sg = fbm(q * 6.0 + vec3(0.0, t * 0.01, 0.0), 3, fp * 6.0);
  // limb darkening (visible light), and the limb's warmer colour
  float u = 1.0 - mu;
  float limb = 1.0 - 0.56 * u - 0.2 * u * u;
  vec3 col = mix(SUN_CORE, SUN_LIMB, smoothstep(0.0, 1.0, pow(u, 1.4)));
  // granules hot and white, the lanes between them cooler and redder
  col *= mix(vec3(0.82, 0.74, 0.6), vec3(1.04, 1.03, 1.0), gran);
  col *= limb * (1.0 + 0.06 * sg);
  // faculae: bright mottling near the limb
  col *= 1.0 + 0.3 * u * u * smoothstep(0.15, 0.6, fbm(q * 15.0 + 3.0, 3, fp * 15.0));
  // a sunspot group and a lone spot
  float s = spot(q, dirLL(15.0, 25.0), 0.06, 1.0) * spot(q, dirLL(13.5, 33.0), 0.035, 4.0) * spot(q, dirLL(-11.0, 140.0), 0.05, 7.0);
  col *= s;
  gl_FragColor = vec4(col * uLevel, 1.0);
}
`,
  ].join('\n');
}
