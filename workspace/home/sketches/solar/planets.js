// Preview harness for the solar act's bodies: the real meshes and shaders
// (engine/acts/solar/planets.js) in a linear HDR target, through the real film finish
// (engine/post), over a dark indigo sky with stars. See planets.html for the URL switches.
import * as THREE from 'three';
import { createPost } from '/engine/post/post.js';
import { createPlanet, createSun } from '/engine/acts/solar/planets.js';
import { BODIES, SUN_RADIUS } from '/engine/acts/solar/bodies.js';

const DEG = Math.PI / 180;
const q = new URLSearchParams(location.search);
/** @param {string} k @param {number} d */
const num = (k, d) => {
  const v = q.get(k);
  if (v === null || v.trim() === '') return d;
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
};
/** @param {string} k */
const flag = k => q.has(k) && q.get(k) !== '0';

const bodyId = (q.get('body') || '').toLowerCase();
const grid = flag('grid') || !bodyId;
const still = flag('still');
const t0 = num('t', 0);
const tier = Math.max(0, Math.min(2, Math.round(num('tier', 0))));
const phase = num('phase', 60) * DEG;
const fill = Math.max(0.05, Math.min(1.5, num('fill', 0.5)));
const egg = {
  crack: num('crack', 0),
  glow: num('glow', 0),
  shell: num('shell', 0),
  wobble: num('wobble', 0),
  seed: q.has('seed') ? num('seed', 0) : undefined,
};
const hot = num('hot', 0);
if (flag('notext')) document.documentElement.classList.add('notext');

/** Each body's default face and view (spin, az, el in degrees). */
const FACE = {
  sun: { spin: 0, az: 0, el: 8 },
  mercury: { spin: 20, az: 0, el: 8 },
  venus: { spin: 0, az: 0, el: 8 },
  earth: { spin: -10, az: 0, el: 12 },
  mars: { spin: -55, az: 0, el: 10 },
  jupiter: { spin: -38, az: 0, el: 6 },
  saturn: { spin: 0, az: 62, el: 20 },
  neptune: { spin: -30, az: 0, el: 8 },
};
/** Sizes in the grid (the real ones are compressed differently, for the system's frame). */
const GRID_R = { sun: 1.5, mercury: 0.42, venus: 0.62, earth: 0.66, mars: 0.52, jupiter: 1.25, saturn: 1.0, neptune: 0.8 };
const ORDER = ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'neptune'];
const bodyOfKind = (/** @type {string} */ k) => BODIES.find(b => b.planet === k);

// ---------------------------------------------------------------- renderer ---
const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('scene'));
const info = /** @type {HTMLElement} */ (document.getElementById('info'));
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
const BG = '#0d0f2a';
const post = createPost(renderer, { tier: 2, background: BG });
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(34, 1.6, 0.05, 3000);

// --------------------------------------------------------------------- sky ---
// a dark indigo sky with a faint violet band, and stars (a few bright enough to glow)
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  depthWrite: false,
  vertexShader: /* glsl */ `
    varying vec3 vDir;
    void main() {
      vDir = normalize(position);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    varying vec3 vDir;
    void main() {
      vec3 d = normalize(vDir);
      vec3 base = vec3(0.0045, 0.005, 0.022);
      float band = exp(-pow(dot(d, normalize(vec3(0.25, 0.9, -0.35))) / 0.28, 2.0));
      float m = 0.5 + 0.5 * sin(d.x * 7.0 + sin(d.z * 5.0) * 2.0) * sin(d.y * 6.0 + d.z * 3.0);
      vec3 col = base + vec3(0.016, 0.009, 0.034) * band * (0.6 + 0.6 * m);
      gl_FragColor = vec4(col, 1.0);
    }`,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 16), skyMat);
sky.frustumCulled = false;
sky.renderOrder = -10;
scene.add(sky);
{
  const N = 2600;
  const pos = new Float32Array(N * 3);
  const col = new Float32Array(N * 3);
  const size = new Float32Array(N);
  let a = 12345;
  const rnd = () => ((a = (a * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < N; i++) {
    const z = rnd() * 2 - 1;
    const th = rnd() * Math.PI * 2;
    const r = Math.sqrt(1 - z * z);
    pos.set([r * Math.cos(th) * 1400, z * 1400, r * Math.sin(th) * 1400], i * 3);
    const m = Math.pow(rnd(), 6);
    const k = 0.06 + 1.6 * m;
    const warm = rnd();
    col.set([k * (0.8 + 0.25 * warm), k * (0.85 + 0.1 * warm), k * (1.05 - 0.2 * warm)], i * 3);
    size[i] = 1.0 + 1.6 * m;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  const m = new THREE.ShaderMaterial({
    depthWrite: false,
    uniforms: { uPx: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute float aSize;
      uniform float uPx;
      varying vec3 vColor;
      void main() {
        vColor = aColor;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * uPx;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        gl_FragColor = vec4(vColor * (1.0 - smoothstep(0.4, 1.0, d)), 1.0);
      }`,
    blending: THREE.AdditiveBlending,
    transparent: true,
  });
  const stars = new THREE.Points(g, m);
  stars.frustumCulled = false;
  stars.renderOrder = -9;
  stars.userData.mat = m;
  scene.add(stars);
  sky.userData.stars = stars;
}

// ------------------------------------------------------------------ bodies ---
/** @type {{ kind: string, made: any, body: any, pos: THREE.Vector3, r: number, spin0: number, rate: number, isSun: boolean }[]} */
const items = [];
const segments = 64;

/** @param {string} kind @param {number} r @param {THREE.Vector3} pos */
function add(kind, r, pos) {
  const face = /** @type {any} */ (FACE)[kind] || { spin: 0 };
  const spin0 = num('spin', face.spin) * DEG;
  if (kind === 'sun') {
    const made = createSun(THREE, { radius: r, segments: Math.round(segments * 1.5), tier });
    made.object3D.position.copy(pos);
    scene.add(made.object3D);
    items.push({ kind, made, body: null, pos, r, spin0, rate: 0, isSun: true });
    return;
  }
  const body = bodyOfKind(kind);
  if (!body) throw new Error(`no body ${kind}`);
  const made = createPlanet(THREE, body, { segments, tier });
  scene.add(made.object3D);
  // the bodies' spin rates (turns per minute), slowed for the harness
  items.push({ kind, made, body, pos, r, spin0, rate: (body.spin * Math.PI * 2) / 60 * 0.25, isSun: false });
}

const target = new THREE.Vector3();
if (grid) {
  // the sun on the left, the planets in order out from it
  const kinds = ['sun', ...ORDER];
  const ext = (/** @type {string} */ k) => (k === 'saturn' ? 2.25 : 1) * /** @type {any} */ (GRID_R)[k];
  let x = 0;
  const xs = [];
  for (let i = 0; i < kinds.length; i++) {
    if (i > 0) x += ext(kinds[i - 1]) + 0.55 + ext(kinds[i]);
    xs.push(x);
  }
  const mid = (xs[0] - ext(kinds[0]) + xs[xs.length - 1] + ext(kinds[kinds.length - 1])) / 2;
  kinds.forEach((k, i) => add(k, /** @type {any} */ (GRID_R)[k], new THREE.Vector3(xs[i] - mid, 0, 0)));
  target.set(0, 0, 0);
} else {
  const kind = bodyId === 'sun' ? 'sun' : ORDER.includes(bodyId) ? bodyId : 'earth';
  const b = kind === 'sun' ? null : bodyOfKind(kind);
  add(kind, kind === 'sun' ? SUN_RADIUS : /** @type {any} */ (b).radius, new THREE.Vector3());
}

/** Place the camera for the current aspect. */
function placeCamera() {
  const aspect = camera.aspect;
  const tanH = Math.tan((camera.fov * DEG) / 2);
  let az;
  let el;
  let dist;
  if (grid) {
    const half = Math.max(...items.map(it => Math.abs(it.pos.x) + it.r * (it.kind === 'saturn' ? 2.25 : 1)));
    az = num('az', 0) * DEG;
    el = num('el', 14) * DEG;
    dist = (half * 1.06) / (tanH * aspect);
  } else {
    const it = items[0];
    const face = /** @type {any} */ (FACE)[it.kind];
    az = num('az', face.az) * DEG;
    el = num('el', face.el) * DEG;
    const R = it.r * (it.body && it.body.ring > 0 ? it.body.ring * 0.62 : 1);
    dist = R / (fill * tanH);
  }
  camera.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(dist).add(target);
  camera.up.set(0, 1, 0);
  camera.lookAt(target);
  camera.near = Math.max(0.01, dist * 0.02);
  camera.far = 3000;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
}

const sunPos = new THREE.Vector3();
const v = new THREE.Vector3();
const left = new THREE.Vector3();
const up = new THREE.Vector3(0, 1, 0);
/** Where the light comes from for a body at p: `phase` from the view, toward the screen's left. */
function sunFor(/** @type {THREE.Vector3} */ p) {
  v.copy(camera.position).sub(p).normalize();
  left.crossVectors(v, up).normalize(); // camera's left = view x up
  return sunPos.copy(v).multiplyScalar(Math.cos(phase)).addScaledVector(left, Math.sin(phase)).addScaledVector(up, 0.12).normalize().multiplyScalar(5000).add(p);
}

/** @param {number} t seconds */
function pose(t) {
  for (const it of items) {
    if (it.isSun) {
      it.made.update({ time: t });
      continue;
    }
    const s = sunFor(it.pos);
    it.made.update({
      position: [it.pos.x, it.pos.y, it.pos.z],
      radius: it.r,
      sun: [s.x, s.y, s.z],
      spin: it.spin0 + it.rate * (t - t0),
      hot,
      time: t,
      egg,
    });
  }
}

// ------------------------------------------------------------------- frame ---
const bgLinear = new THREE.Color().setRGB(...hexLinear(BG), THREE.LinearSRGBColorSpace);
/** @param {string} hex */
function hexLinear(hex) {
  const n = parseInt(hex.slice(1), 16);
  const l = (/** @type {number} */ c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return /** @type {[number, number, number]} */ ([l(((n >> 16) & 255) / 255), l(((n >> 8) & 255) / 255), l((n & 255) / 255)]);
}

let css = { w: 0, h: 0, dpr: 1 };
function resize() {
  const w = Math.max(1, innerWidth);
  const h = Math.max(1, innerHeight);
  const dpr = Math.min(2, devicePixelRatio || 1);
  if (w === css.w && h === css.h && dpr === css.dpr) return;
  css = { w, h, dpr };
  renderer.setPixelRatio(dpr);
  renderer.setSize(w, h, false);
  post.resize(w, h, dpr);
  camera.aspect = w / h;
  const st = sky.userData.stars;
  st.userData.mat.uniforms.uPx.value = dpr;
}

/** @param {number} t */
function draw(t) {
  resize();
  placeCamera();
  pose(t);
  const rt = post.acquireTarget('solar', { msaa: true });
  renderer.setRenderTarget(rt);
  renderer.setClearColor(bgLinear, 1);
  renderer.autoClear = true;
  renderer.render(scene, camera);
  renderer.setRenderTarget(null);
  post.compose({ a: rt });
  post.finish({ glow: { strength: 1.1, threshold: 0.8 }, vignette: 0.22, grain: 0.018, time: still ? 0 : t });
}

const label = grid ? 'grid' : bodyId || 'earth';
const eggText = ['crack', 'glow', 'shell', 'wobble'].filter(k => /** @type {any} */ (egg)[k]).map(k => `${k} ${/** @type {any} */ (egg)[k]}`).join('  ');
info.textContent = `${label}  tier ${tier}${eggText ? '  ' + eggText : ''}`;

if (still) {
  // twice, so the planets know the camera (the wobble's axis, the crack's start)
  draw(t0);
  draw(t0);
  document.documentElement.dataset.ready = '1';
  /** @type {any} */ (window).__READY__ = true;
} else {
  const start = performance.now();
  const loop = () => {
    draw(t0 + (performance.now() - start) / 1000);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  addEventListener('resize', () => draw(t0 + (performance.now() - start) / 1000));
}
Object.defineProperty(window, '__solar', { value: { renderer, scene, camera, post, items, draw }, configurable: true });
