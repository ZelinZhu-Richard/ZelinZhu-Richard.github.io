// Preview harness for the constellation creatures: the real renderer
// (engine/acts/solar/constellation.js) drawn into an engine/post target and finished by the
// real film finish, over a dark indigo sky. See creatures.html for the URL switches.
import * as THREE from 'three';
import { createPost } from '/engine/post/post.js';
import { createRenderInto } from '/engine/acts/shared/render.js';
import { createPoints } from '/engine/acts/shared/points.js';
import { BODIES } from '/engine/acts/solar/bodies.js';
import { CREATURES } from '/engine/acts/solar/creatures.js';
import { createConstellation } from '/engine/acts/solar/constellation.js';
import { HATCH_SECONDS, hatchAt } from '/engine/acts/solar/hatch.js';

const q = new URLSearchParams(location.search);
const num = (/** @type {string} */ k, /** @type {number | null} */ d = null) => {
  const v = q.get(k);
  return v === null || v.trim() === '' || !Number.isFinite(Number(v)) ? d : Number(v);
};
const flag = (/** @type {string} */ k) => q.has(k) && q.get(k) !== '0';
const clamp01 = (/** @type {number} */ x) => Math.min(1, Math.max(0, x));

const only = q.get('id');
if (only && !CREATURES[only]) throw new Error(`no creature "${only}": ${Object.keys(CREATURES).join(' | ')}`);
const ids = only ? [only] : BODIES.map(b => b.id);
const still = flag('still');
const form0 = clamp01(num('form', 1) ?? 1);
const morph0 = clamp01(num('morph', 1) ?? 1);
const t0 = num('t', 0) ?? 0;
const hatch0 = q.has('hatch') ? Math.max(0, num('hatch', 0) ?? 0) : null;
const tier = Math.max(0, Math.min(3, Math.round(num('tier', 2) ?? 2)));
const hot = clamp01(num('hot', 0) ?? 0);
const yaw = ((num('yaw', 0) ?? 0) * Math.PI) / 180;
const pitch = ((num('pitch', 0) ?? 0) * Math.PI) / 180;
const zoom = Math.max(0.25, num('zoom', 1) ?? 1);
const center = (q.get('center') || '0,0').split(',').map(Number).map(v => (Number.isFinite(v) ? v : 0));
if (flag('notext')) document.documentElement.classList.add('notext');

const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('scene'));
const labels = /** @type {HTMLElement} */ (document.getElementById('labels'));
const status = /** @type {HTMLElement} */ (document.getElementById('status'));

const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
const dpr = Math.min(2, window.devicePixelRatio || 1);
renderer.setPixelRatio(dpr);
const BG = '#0d0f2a';
const post = createPost(renderer, { tier, background: BG });
const renderInto = createRenderInto(THREE);
const bgLinear = new THREE.Color(BG).convertSRGBToLinear();
const NIGHT = [bgLinear.r, bgLinear.g, bgLinear.b];

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 400);

// a sparse procedural star field, far behind
{
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const specs = [];
  for (let i = 0; i < 900; i++) {
    const u = rand() * 2 - 1;
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(1 - u * u);
    const m = Math.pow(rand(), 6);
    const tint = rand();
    specs.push({ p: [r * Math.cos(a) * 120, u * 120, -Math.abs(r * Math.sin(a)) * 120 - 20], color: [0.6 + 0.3 * tint, 0.7 + 0.2 * tint, 1.0].map(c => c * (0.06 + 0.9 * m)), size: 1.6 + 3 * m });
  }
  const field = createPoints(THREE, specs, { additive: true, halo: 1, haloK: 5, core: 1.2, coreK: 30, name: 'sky' });
  field.object3D.renderOrder = 0;
  scene.add(field.object3D);
}

const made = ids.map(id => {
  const c = createConstellation(THREE, CREATURES[id], { tier });
  scene.add(c.object3D);
  return { id, index: BODIES.findIndex(b => b.id === id), c, at: [0, 0, 0] };
});

// layout: one creature filling the frame, or a grid of cells
const CELL = 2.6;
let cols = 4;
/** @param {number} aspect */
function layout(aspect) {
  if (only) {
    made[0].at = [0, 0, 0];
    return { w: 2.5, h: 2.5 };
  }
  cols = aspect > 1.3 ? 4 : aspect > 0.75 ? 3 : 2;
  const rows = Math.ceil(made.length / cols);
  made.forEach((m, k) => {
    const r = Math.floor(k / cols);
    const inRow = Math.min(cols, made.length - r * cols);
    const col = k - r * cols;
    m.at = [(col - (inRow - 1) / 2) * CELL, ((rows - 1) / 2 - r) * CELL, 0];
  });
  return { w: cols * CELL, h: rows * CELL };
}

const css = { w: 1, h: 1 };
let target = /** @type {any} */ (null);
function resize() {
  css.w = innerWidth;
  css.h = innerHeight;
  renderer.setSize(css.w, css.h, false);
  post.resize(css.w, css.h, dpr);
  target = post.acquireTarget('act:0', { msaa: true });
  const aspect = css.w / css.h;
  const box = layout(aspect);
  camera.aspect = aspect;
  const half = (camera.fov * Math.PI) / 360;
  const dist = (Math.max(box.h / 2 / Math.tan(half), box.w / 2 / (Math.tan(half) * aspect)) * 1.04) / zoom;
  const [cx, cy] = [center[0] || 0, center[1] || 0];
  camera.position.set(cx, cy + Math.sin(pitch) * dist, Math.cos(pitch) * dist);
  camera.lookAt(cx, cy, 0);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  placeLabels();
}

function placeLabels() {
  labels.textContent = '';
  if (flag('notext')) return;
  const v = new THREE.Vector3();
  for (const m of made) {
    const cr = CREATURES[m.id];
    const body = BODIES[m.index];
    v.set(m.at[0] - CELL * 0.47, m.at[1] + CELL * 0.47, 0).project(camera);
    const el = document.createElement('div');
    el.className = 'label';
    el.style.left = `${(v.x * 0.5 + 0.5) * css.w}px`;
    el.style.top = `${(0.5 - v.y * 0.5) * css.h}px`;
    const title = cr.morph ? `${cr.name} → ${cr.morph.name}` : cr.name;
    const zh = cr.morph ? `${cr.nameZh}${cr.morph.nameZh}` : cr.nameZh;
    const b = document.createElement('b');
    b.textContent = `${title} ${zh}`;
    const i = document.createElement('i');
    i.textContent = ` · ${body.name}`;
    el.append(b, body.id, i);
    labels.append(el);
  }
}

addEventListener('resize', resize);
resize();

const start = performance.now();
const h = { wobble: 0, crack: 0, glow: 0, shell: 0, form: 0, morph: 0, seed: 0 };
let first = true;
/** @param {number} now */
function frame(now) {
  const elapsed = still ? 0 : (now - start) / 1000;
  const time = t0 + elapsed;
  const ht = hatch0 === null ? null : still ? hatch0 : (hatch0 + elapsed) % (HATCH_SECONDS + 2.5);
  let readout = '';
  for (const m of made) {
    let form = form0;
    let morph = morph0;
    if (ht !== null) {
      hatchAt(ht, m.index, h);
      form = h.form;
      morph = h.morph;
      if (m === made[0]) readout = `hatch ${ht.toFixed(2)} s · form ${form.toFixed(2)} · morph ${morph.toFixed(2)}`;
    }
    m.c.update({ position: m.at, scale: 1, facing: yaw, form, time, hot, morph });
  }
  if (!readout) readout = `form ${form0} · morph ${morph0} · t ${time.toFixed(1)} · tier ${tier}`;
  status.textContent = readout;
  renderInto(renderer, target, scene, camera, NIGHT);
  post.compose({ a: target });
  post.finish({ glow: { strength: 1.1, threshold: 0.8 }, vignette: 0.22, grain: 0.018, time: still ? 0 : time });
  if (first) {
    first = false;
    /** @type {any} */ (window).__SKETCH_READY__ = true;
    document.documentElement.dataset.ready = '1';
  }
  if (!still) requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
Object.defineProperty(window, '__creatures', { value: { made, renderer, post, camera, scene }, configurable: true });
