// The bodies' meshes: the sun and one planet per stone, drawn by the procedural shaders in
// ./shaders.js (no textures, no image files). THREE comes in from the act, so nothing here
// imports three.js.
//
// A planet is a group the act places each frame (object3D: its centre and radius), holding:
//   - the surface: one draw call. A unit icosphere, cut into 8..16 shards along the egg's
//     fractures when a crack starts, round the point where it starts (one geometry; aShard
//     per vertex: the shard's centre and a random, negative on a second, reversed copy of
//     every triangle that is the shard's inside face; aPlate: the shard's number). A
//     triangle a fracture runs through is drawn once per plate it touches and the fragment
//     shader keeps each copy's own part, so the shards' outlines are the fractures
//     themselves. Intact, the inside faces collapse to nothing in the vertex shader.
//   - Earth: a cloud shell (+1 draw call); Saturn: its rings (+1); Venus, Earth, Mars and
//     Neptune: a thin atmosphere shell, additive (+1).
//
// update(state) per frame, all optional but position and radius:
//   { position: [x, y, z], radius, sun: [x, y, z], spin, hot, time, egg }
//   spin: radians about the planet's own axis; hot 0..1: the hover rim; time: seconds (slow
//   flows: Jupiter's jets, Earth's clouds); egg: { wobble, crack, glow, shell, seed } as the
//   act's hatch drives it (missing means all 0):
//     wobble  signed radians, the planet rocking on the bottom of its sphere about the
//             horizontal line of sight (so it rocks across the screen)
//     crack   0..1, how far the glowing seams have spread from where they start (the side
//             facing the camera when the crack first opens)
//     glow    >= 0, HDR light inside the seams (a flash is 3..6)
//     shell   0..1, the shell split: the shards drift out, tumble and shrink away, their
//             inside faces glowing; Earth's clouds and the atmosphere go at once, Saturn's
//             rings fade with it; at 1 the planet is hidden
//     seed    a number: each planet's own crack pattern (default: from its id)
//   With every egg value 0 nothing changes and nothing extra is drawn.
// setTier(tier): 0 high, 1 medium, 2 low (shader octaves; recompiles once per change).
// Note: the engine's quality tiers run the other way (0 low .. 3 high); the act maps them.

import {
  EGG, EGG_MAX_SEEDS, EGG_NET_SIZE, PLANET_LOOK, RING_REAL, RING_VERT, SHELL_VERT, SURFACE_VERT,
  atmosphereFragment, cloudFragment, eggNetwork, eggPlates, eggSeeds, hashString, linearRgb, packEarthMap,
  ringFragment, sunFragment, surfaceFragment,
} from './shaders.js';

/** Main colour per planet (sRGB hex), from NASA's true-colour images. */
export const PLANET_TINT = Object.freeze({
  mercury: '#9c968f',
  venus: '#e3cfa2',
  earth: '#4f78b8',
  mars: '#b5552f',
  jupiter: '#cdb08b',
  saturn: '#d9c18f',
  neptune: '#4a6fd8',
});

/** @param {unknown} t @returns {0 | 1 | 2} */
function clampTier(t) {
  const n = Math.round(Number(t));
  return /** @type {0 | 1 | 2} */ (Number.isFinite(n) ? Math.min(2, Math.max(0, n)) : 0);
}
/** @param {unknown} v @param {number} d */
const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
/** @param {unknown} v */
const clamp01 = v => Math.min(1, Math.max(0, num(v, 0)));
/** @param {number} a @param {number} b @param {number} x */
function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** Icosphere subdivision for a sphere of `segments` (the act's UV-sphere count per tier). @param {number} segments */
function detailFor(segments) {
  return Math.max(8, Math.min(22, Math.round(num(segments, 48) / 3.2)));
}

/** Room in the shell's buffers for the triangles a fracture runs through, which are drawn once per plate. */
const SHELL_ROOM = 1.8;

/**
 * The shell: a unit icosphere's triangles (outside faces), with room for the cut's copies and
 * for the same triangles reversed (inside faces). Until the first cut only the icosphere is
 * drawn. aShard and aPlate are filled in by the cut.
 * @param {any} THREE
 * @param {number} detail
 */
function shellGeometry(THREE, detail) {
  const ico = new THREE.IcosahedronGeometry(1, detail);
  const src = new Float32Array(/** @type {Float32Array} */ (ico.getAttribute('position').array));
  ico.dispose();
  const tris = src.length / 9;
  const room = Math.ceil(tris * SHELL_ROOM);
  const pos = new Float32Array(room * 2 * 9);
  pos.set(src, 0);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  // until the first cut: every face an outside face (the vertex shader tells outside from
  // inside by the sign)
  const shard = new Int8Array(room * 2 * 3 * 4);
  for (let v = 0; v < tris * 3; v++) shard[v * 4 + 3] = 127;
  geo.setAttribute('aShard', new THREE.BufferAttribute(shard, 4, true));
  geo.setAttribute('aPlate', new THREE.BufferAttribute(new Uint8Array(room * 2 * 3), 1));
  geo.setDrawRange(0, tris * 3);
  // the shards fly out to about 3.6 radii
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 3.8);
  geo.userData = { src, tris, room, margin: 0.68 / (detail + 1) };
  return geo;
}

/**
 * Cuts the shell along the fractures (eggPlates, the function the shader draws them with).
 * A triangle wholly on one plate goes to that plate's shard. A triangle a fracture runs
 * through (or passes within `margin` of: its corners and centre are tested) goes to every
 * plate it touches, and the fragment shader keeps of each copy only the part on its own
 * plate, so a shard's outline is the fracture itself and not the mesh's triangles. aShard
 * gets the shard's centre and its random; aPlate the plate's number.
 * @param {any} geo
 * @param {{ count: number, dirs: Float32Array }} seeds
 * @param {number} seed
 */
function cutShards(geo, seeds, seed) {
  const { src, tris, room, margin } = geo.userData;
  const posAttr = geo.getAttribute('position');
  const pos = /** @type {Float32Array} */ (posAttr.array);
  const attr = geo.getAttribute('aShard');
  const out = /** @type {Int8Array} */ (attr.array);
  const plateAttr = geo.getAttribute('aPlate');
  const plate = /** @type {Uint8Array} */ (plateAttr.array);
  const owner = new Uint8Array(tris);
  const masks = new Uint32Array(tris);
  const sum = new Float64Array(seeds.count * 3);
  const d = seeds.dirs;
  const at = eggPlates(seeds, margin);
  // a corner is shared by six triangles: test it once
  /** @type {Map<number, number>} */
  const corner = new Map();
  for (let t = 0; t < tris; t++) {
    const i = t * 9;
    let cx = (src[i] + src[i + 3] + src[i + 6]) / 3;
    let cy = (src[i + 1] + src[i + 4] + src[i + 7]) / 3;
    let cz = (src[i + 2] + src[i + 5] + src[i + 8]) / 3;
    const l = Math.hypot(cx, cy, cz) || 1;
    cx /= l;
    cy /= l;
    cz /= l;
    const c = at(cx, cy, cz);
    const b = c >>> 16;
    let mask = c & 65535;
    for (let v = 0; v < 3; v++) {
      const x = src[i + v * 3];
      const y = src[i + v * 3 + 1];
      const z = src[i + v * 3 + 2];
      const key = ((Math.round(x * 8000) + 8192) * 16384 + Math.round(y * 8000) + 8192) * 16384 + Math.round(z * 8000) + 8192;
      let m = corner.get(key);
      if (m === undefined) {
        m = at(x, y, z) & 65535;
        corner.set(key, m);
      }
      mask |= m;
    }
    owner[t] = b;
    masks[t] = mask;
    sum[b * 3] += cx;
    sum[b * 3 + 1] += cy;
    sum[b * 3 + 2] += cz;
  }
  const cent = new Int8Array(seeds.count * 4);
  for (let s = 0; s < seeds.count; s++) {
    let x = sum[s * 3];
    let y = sum[s * 3 + 1];
    let z = sum[s * 3 + 2];
    let l = Math.hypot(x, y, z);
    if (l < 1e-9) {
      x = d[s * 3];
      y = d[s * 3 + 1];
      z = d[s * 3 + 2];
      l = 1;
    }
    cent[s * 4] = Math.round((x / l) * 127);
    cent[s * 4 + 1] = Math.round((y / l) * 127);
    cent[s * 4 + 2] = Math.round((z / l) * 127);
    // the shard's random, 0.1..1 (positive: outside faces)
    const h = hashString(`${seed}:${s}`);
    cent[s * 4 + 3] = Math.round((0.1 + 0.9 * h) * 127);
  }
  // every triangle for its own plate first, then the copies for the other plates it touches
  // (as many as there is room for)
  const from = new Uint32Array(room);
  const to = new Uint8Array(room);
  let count = tris;
  for (let t = 0; t < tris; t++) {
    from[t] = t;
    to[t] = owner[t];
  }
  for (let t = 0; t < tris && count < room; t++) {
    let rest = masks[t] & ~(1 << owner[t]);
    for (let s = 0; rest !== 0 && count < room; s++, rest >>>= 1) {
      if (!(rest & 1)) continue;
      from[count] = t;
      to[count] = s;
      count++;
    }
  }
  for (let k = 0; k < count; k++) {
    const i = from[k] * 9;
    const s = to[k] * 4;
    const o = k * 9;
    const n = (count + k) * 9;
    for (let j = 0; j < 9; j++) pos[o + j] = src[i + j];
    // the inside face: the same triangle, wound the other way
    pos[n] = src[i];
    pos[n + 1] = src[i + 1];
    pos[n + 2] = src[i + 2];
    pos[n + 3] = src[i + 6];
    pos[n + 4] = src[i + 7];
    pos[n + 5] = src[i + 8];
    pos[n + 6] = src[i + 3];
    pos[n + 7] = src[i + 4];
    pos[n + 8] = src[i + 5];
    for (let v = 0; v < 3; v++) {
      const a = (k * 3 + v) * 4;
      const b = ((count + k) * 3 + v) * 4;
      out[a] = out[b] = cent[s];
      out[a + 1] = out[b + 1] = cent[s + 1];
      out[a + 2] = out[b + 2] = cent[s + 2];
      out[a + 3] = cent[s + 3];
      out[b + 3] = -cent[s + 3];
      plate[k * 3 + v] = plate[(count + k) * 3 + v] = to[k];
    }
  }
  geo.setDrawRange(0, count * 2 * 3);
  posAttr.needsUpdate = true;
  attr.needsUpdate = true;
  plateAttr.needsUpdate = true;
}

/**
 * The sun: an emissive sphere with granulation, limb darkening and a few sunspots, bright
 * enough in the HDR target for the film finish's glow to make its corona.
 * @param {any} THREE
 * @param {{ radius: number, segments: number, tier?: number }} o
 */
export function createSun(THREE, { radius, segments, tier = 0 }) {
  let tierNow = clampTier(tier);
  const mat = new THREE.ShaderMaterial({
    name: 'solar-sun',
    vertexShader: SHELL_VERT,
    fragmentShader: sunFragment(),
    uniforms: { uTime: { value: 0 }, uLevel: { value: 1 } },
    defines: { TIER: tierNow },
  });
  const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, detailFor(segments)), mat);
  mesh.scale.setScalar(num(radius, 1));
  mesh.name = 'sun';
  return {
    object3D: mesh,
    /** @param {{ time?: number, level?: number } | number} s seconds, or { time, level } (its brightness, 0..1) */
    update(s) {
      const time = typeof s === 'number' ? s : s && s.time;
      if (typeof time === 'number' && Number.isFinite(time)) mat.uniforms.uTime.value = time;
      const level = typeof s === 'object' && s ? s.level : undefined;
      if (typeof level === 'number' && Number.isFinite(level)) mat.uniforms.uLevel.value = Math.max(0, Math.min(1, level));
    },
    /** @param {number} t 0 high, 1 medium, 2 low */
    setTier(t) {
      const n = clampTier(t);
      if (n === tierNow) return;
      tierNow = n;
      mat.defines.TIER = n;
      mat.needsUpdate = true;
    },
    dispose() {
      mesh.geometry.dispose();
      mat.dispose();
    },
  };
}

const NO_EGG = Object.freeze({ wobble: 0, crack: 0, glow: 0, shell: 0, seed: NaN });

/**
 * One planet: a unit sphere the act places and scales each frame.
 * @param {any} THREE
 * @param {import('./bodies.js').Body} body
 * @param {{ segments: number, tier?: number }} o
 */
export function createPlanet(THREE, body, { segments, tier = 0 }) {
  const kind = body.planet;
  const look = PLANET_LOOK[kind];
  if (!look) throw new TypeError(`solar: no look for planet "${kind}"`);
  let tierNow = clampTier(tier);
  const detail = detailFor(segments);
  const baseSeed = hashString(body.id || kind) * 1000;
  const V3 = () => new THREE.Vector3();

  /** @type {Record<string, { value: any }>} */
  const U = {
    uSun: { value: V3() },
    uCentre: { value: V3() },
    uRadius: { value: 1 },
    uHot: { value: 0 },
    uPix: { value: 0 },
    uTime: { value: 0 },
    uCrack: { value: 0 },
    uGlow: { value: 0 },
    uShell: { value: 0 },
    uEggColor: { value: new THREE.Vector3(...linearRgb(EGG.color)) },
    uSeeds: { value: new Float32Array(EGG_MAX_SEEDS * 3) },
    uSeedN: { value: 0 },
    uCrackOrigin: { value: new THREE.Vector3(0, 1, 0) },
    uEggNet: { value: null },
    uEggSpan: { value: 1 },
  };
  // when the crack reaches each fracture (eggNetwork): a small float texture, filled in when
  // a crack starts
  const net = new THREE.DataTexture(new Float32Array(EGG_NET_SIZE[0] * EGG_NET_SIZE[1] * 4), EGG_NET_SIZE[0], EGG_NET_SIZE[1], THREE.RGBAFormat, THREE.FloatType);
  net.magFilter = net.minFilter = THREE.NearestFilter;
  net.generateMipmaps = false;
  net.needsUpdate = true;
  U.uEggNet.value = net;
  if (kind === 'earth') {
    U.uEarthMap = { value: packEarthMap() };
    U.uCloudRot = { value: 0 };
    U.uSunObj = { value: V3() };
    U.uCloudTime = { value: 0 };
  }
  if (kind === 'saturn') {
    U.uRingN = { value: new THREE.Vector3(0, 1, 0) };
    U.uRingIn = { value: RING_REAL.drawnInner };
    U.uRingOut = { value: body.ring > RING_REAL.drawnInner ? body.ring : 2.25 };
  }

  /** @type {any[]} */
  const materials = [];
  /** @type {any[]} */
  const geometries = [];
  /** @param {any} o */
  const material = o => {
    const m = new THREE.ShaderMaterial({ ...o, defines: { TIER: tierNow } });
    materials.push(m);
    return m;
  };

  const root = new THREE.Group();
  root.name = `planet:${body.id}`;
  const tilt = new THREE.Group();
  tilt.name = `planet:${body.id}:axis`;
  tilt.rotation.z = num(body.tilt, 0);
  root.add(tilt);

  const geo = shellGeometry(THREE, detail);
  geometries.push(geo);
  const surface = new THREE.Mesh(geo, material({ name: `solar-${kind}`, vertexShader: SURFACE_VERT, fragmentShader: surfaceFragment(kind), uniforms: U }));
  surface.name = `planet:${body.id}:surface`;
  tilt.add(surface);

  // the camera, from the last frame drawn: which way "across the screen" is for the wobble,
  // and where the crack starts
  const cam = V3();
  let camKnown = false;
  const bufSize = new THREE.Vector2();
  /** Where the camera is, and the size of a pixel at unit distance (for the noise's footprint). */
  const beforeRender = (/** @type {any} */ renderer, /** @type {any} */ _s, /** @type {any} */ camera) => {
    cam.setFromMatrixPosition(camera.matrixWorld);
    camKnown = true;
    const target = renderer.getRenderTarget();
    const h = target ? target.height : renderer.getDrawingBufferSize(bufSize).y;
    const p11 = camera.isPerspectiveCamera ? camera.projectionMatrix.elements[5] : 0;
    U.uPix.value = p11 > 0 && h > 0 ? 2 / (p11 * h) : 0;
  };
  surface.onBeforeRender = beforeRender;

  /** @type {any} */
  let clouds = null;
  /** @type {Record<string, { value: any }> | null} */
  let cloudU = null;
  if (look.clouds) {
    cloudU = { uSun: U.uSun, uRadius: U.uRadius, uPix: U.uPix, uCloudTime: U.uCloudTime, uCloudRot: U.uCloudRot, uEarthMap: U.uEarthMap, uFade: { value: 1 } };
    const g = new THREE.IcosahedronGeometry(1, Math.max(6, detail - 2));
    geometries.push(g);
    clouds = new THREE.Mesh(g, material({ name: 'solar-earth-clouds', vertexShader: SHELL_VERT, fragmentShader: cloudFragment(), uniforms: cloudU, transparent: true, depthWrite: false }));
    clouds.scale.setScalar(1 + look.clouds.height);
    clouds.name = `planet:${body.id}:clouds`;
    tilt.add(clouds);
  }

  /** @type {any} */
  let ring = null;
  /** @type {Record<string, { value: any }> | null} */
  let ringU = null;
  if (body.ring > 0 && U.uRingN) {
    ringU = { uSun: U.uSun, uCentre: U.uCentre, uRadius: U.uRadius, uRingN: U.uRingN, uRingIn: U.uRingIn, uRingOut: U.uRingOut, uHot: U.uHot, uFade: { value: 1 } };
    const g = new THREE.RingGeometry(RING_REAL.drawnInner, U.uRingOut.value, Math.max(96, num(segments, 48) * 3), 2);
    geometries.push(g);
    ring = new THREE.Mesh(g, material({ name: 'solar-saturn-rings', vertexShader: RING_VERT, fragmentShader: ringFragment(), uniforms: ringU, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2;
    ring.name = `planet:${body.id}:rings`;
    tilt.add(ring);
  }

  /** @type {any} */
  let atmo = null;
  /** @type {Record<string, { value: any }> | null} */
  let atmoU = null;
  if (look.atmosphere) {
    const A = look.atmosphere;
    atmoU = {
      uSun: U.uSun, uCentre: U.uCentre, uRadius: U.uRadius,
      uShellR: { value: 1 + A.height },
      uAtmColor: { value: new THREE.Vector3(...linearRgb(A.color, A.k)) },
      uFade: { value: 1 },
    };
    const g = new THREE.IcosahedronGeometry(1, Math.max(6, detail - 2));
    geometries.push(g);
    atmo = new THREE.Mesh(g, material({ name: `solar-${kind}-atmosphere`, vertexShader: SHELL_VERT, fragmentShader: atmosphereFragment(), uniforms: atmoU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    atmo.scale.setScalar(1 + A.height);
    atmo.name = `planet:${body.id}:atmosphere`;
    tilt.add(atmo);
  }

  // ------------------------------------------------------------ the egg ---
  let seedNow = NaN;
  /** @type {number[] | null} */
  let originNow = null;
  /**
   * Seeds the seams and cuts the shards along them; again when the crack's origin moves (the
   * cells crowd round it), which happens once as a crack starts.
   * The cut (a few ms) waits for the first crack: at load only the seeds are set.
   * @param {number} seed
   * @param {{ x: number, y: number, z: number } | null} [origin]
   * @param {boolean} [cut]
   */
  function setSeed(seed, origin = null, cut = true) {
    const o = origin ? [origin.x, origin.y, origin.z] : null;
    const same = o && originNow ? o[0] * originNow[0] + o[1] * originNow[1] + o[2] * originNow[2] > 0.9995 : o === originNow;
    if (seed === seedNow && same) return;
    seedNow = seed;
    originNow = o;
    const s = eggSeeds(seed, o);
    U.uSeeds.value.fill(0);
    U.uSeeds.value.set(s.dirs);
    U.uSeedN.value = s.count;
    if (o) {
      const made = eggNetwork(s, o);
      net.image.data.set(made.data);
      net.needsUpdate = true;
      U.uEggSpan.value = made.span;
    }
    if (cut) cutShards(geo, s, seed);
    else seedNow = NaN;
  }
  setSeed(baseSeed, null, false);
  let originSet = false;

  const P = V3();
  const axis = V3();
  const off = V3();
  const dir = V3();
  const qW = new THREE.Quaternion();
  const qA = new THREE.Quaternion();
  const qB = new THREE.Quaternion();
  const yAxis = new THREE.Vector3(0, 1, 0);

  /** The rotation from the surface's object space to the world: wobble, axis tilt, spin. @param {number} spin @param {any} out */
  function surfaceQuat(spin, out) {
    qB.setFromAxisAngle(yAxis, spin);
    return out.copy(qW).multiply(tilt.quaternion).multiply(qB);
  }

  return {
    object3D: root,
    /**
     * @param {{ position: ArrayLike<number>, radius: number, sun?: ArrayLike<number>, spin?: number, hot?: number, time?: number,
     *   egg?: { wobble?: number, crack?: number, glow?: number, shell?: number, seed?: number, color?: ArrayLike<number> } }} s
     */
    update(s) {
      if (!s) return;
      const egg = s.egg || NO_EGG;
      const r = Math.max(1e-6, num(s.radius, 1));
      const at = s.position || [0, 0, 0];
      P.set(num(at[0], 0), num(at[1], 0), num(at[2], 0));
      // the wobble: rock on the bottom of the sphere, about the horizontal line of sight
      const wob = num(egg.wobble, 0);
      if (wob !== 0) {
        axis.set(P.x - cam.x, 0, P.z - cam.z);
        if (!camKnown || axis.lengthSq() < 1e-12) axis.set(0, 0, 1);
        qW.setFromAxisAngle(axis.normalize(), wob);
      } else qW.identity();
      root.quaternion.copy(qW);
      off.set(0, r, 0).applyQuaternion(qW);
      root.position.set(P.x, P.y - r, P.z).add(off);
      root.scale.setScalar(r);
      const spin = num(s.spin, 0);
      surface.rotation.y = spin;

      const sun = s.sun || [0, 0, 0];
      U.uSun.value.set(num(sun[0], 0), num(sun[1], 0), num(sun[2], 0));
      U.uCentre.value.copy(root.position);
      U.uRadius.value = r;
      U.uHot.value = clamp01(s.hot);
      const time = num(s.time, 0);
      U.uTime.value = time;

      // the egg
      const crack = clamp01(egg.crack);
      const shell = clamp01(egg.shell);
      if (crack > 0 || shell > 0) {
        const eggSeed = typeof egg.seed === 'number' && Number.isFinite(egg.seed) ? egg.seed : baseSeed;
        if (!originSet) {
          // the crack starts on the side facing the camera, a little above the middle
          if (camKnown) dir.copy(cam).sub(P).normalize();
          else dir.set(0.3, 0.5, 0.8);
          dir.y += 0.35;
          dir.normalize().applyQuaternion(surfaceQuat(spin, qA).invert());
          U.uCrackOrigin.value.copy(dir);
          originSet = camKnown;
        }
        setSeed(eggSeed, U.uCrackOrigin.value);
      } else originSet = false;
      U.uCrack.value = crack;
      U.uGlow.value = Math.max(0, num(egg.glow, 0));
      U.uShell.value = shell;
      if (egg.color && egg.color.length >= 3) U.uEggColor.value.set(num(egg.color[0], 1), num(egg.color[1], 1), num(egg.color[2], 1));
      tilt.visible = shell < 1;
      const gone = 1 - smoothstep(0, 0.22, shell);

      if (clouds && cloudU) {
        const drift = look.clouds ? look.clouds.drift : 0;
        clouds.rotation.y = spin * (1 + drift) + time * 0.002;
        U.uCloudRot.value = spin - clouds.rotation.y;
        U.uCloudTime.value = time;
        qB.setFromAxisAngle(yAxis, clouds.rotation.y);
        qA.copy(qW).multiply(tilt.quaternion).multiply(qB).invert();
        U.uSunObj.value.copy(U.uSun.value).sub(U.uCentre.value).normalize().applyQuaternion(qA);
        cloudU.uFade.value = gone * (1 - 0.8 * smoothstep(0, 0.5, crack));
        clouds.visible = cloudU.uFade.value > 0.001;
      }
      if (atmo && atmoU) {
        atmoU.uFade.value = gone;
        atmo.visible = gone > 0.001;
      }
      if (ring && ringU) {
        qA.copy(qW).multiply(tilt.quaternion);
        U.uRingN.value.set(0, 1, 0).applyQuaternion(qA);
        ringU.uFade.value = 1 - smoothstep(0, 0.85, shell);
        ring.visible = ringU.uFade.value > 0.001;
      }
    },
    /** @param {number} t 0 high, 1 medium, 2 low */
    setTier(t) {
      const n = clampTier(t);
      if (n === tierNow) return;
      tierNow = n;
      for (const m of materials) {
        m.defines.TIER = n;
        m.needsUpdate = true;
      }
    },
    dispose() {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      net.dispose();
    },
  };
}
