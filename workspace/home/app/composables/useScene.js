// The app's one line to the engine. SceneCanvas.client.vue creates the scene (the only
// place engine/index.js is imported, lazily) and reports into this module; pages and
// components read state from here and call the scene only through these wrappers, so
// everything keeps working while there is no scene (no WebGL, data saver, the stub, a
// failed load). Nothing here touches the DOM, and the server never changes this state.
import { reactive, shallowRef } from 'vue';

/**
 * @typedef {import('../../engine/index.js').HomeScene} HomeScene
 * @typedef {'pending' | 'on' | 'off' | 'lost'} WebglState
 */

/** Reactive scene status. `webgl` mirrors html[data-home-webgl] once SceneCanvas decides. */
export const sceneState = reactive({
  /** @type {WebglState} */
  webgl: 'pending',
  /** The engine chunk is loading (drives the preloader). */
  loading: false,
  /** scene.load() progress, 0..1. */
  loadProgress: 0,
  loaded: false,
  failed: false,
  /** The scene has drawn at least one frame (stats().frames > 0): the still sky can go. */
  drawn: false,
  /** prefers-reduced-motion or ?nomotion=1. */
  reducedMotion: false,
});

/** The live scene, or null. */
export const sceneRef = /** @type {import('vue').ShallowRef<HomeScene | null>} */ (shallowRef(null));
/** The last 'stones:screen' payload, or null while the engine has not sent one. */
export const stonesScreen = /** @type {import('vue').ShallowRef<unknown>} */ (shallowRef(null));
/** The stone under the pointer on the canvas ('stone:enter' / 'stone:leave'), or null. */
export const sceneHot = /** @type {import('vue').ShallowRef<string | null>} */ (shallowRef(null));

/**
 * @typedef {{ id: string, kind: 'planet' | 'creature' | 'moon', body: string, x: number, y: number,
 *   r: number, radius: number, hit: number, depth: number, visible: boolean }} BodyScreen
 * @typedef {import('../../engine/index.js').SceneBodyHit} BodyHit
 * @typedef {'egg' | 'hatching' | 'hatched'} HatchState
 */
/** The last 'bodies:screen' payload (planets or creatures, and moons in a dive), or null. */
export const bodiesScreen = /** @type {import('vue').ShallowRef<BodyScreen[] | null>} */ (shallowRef(null));
/** The body under the pointer on the canvas ('body:enter' / 'body:leave'), or null. */
export const bodyHot = /** @type {import('vue').ShallowRef<BodyHit | null>} */ (shallowRef(null));
/**
 * The solar system as the engine reports it: the body the camera is at or flying to
 * (`dive`, null for the system), whether it has landed there, and the hatch. The hatch
 * state outlives the scene: it is once per visit.
 */
export const solarState = reactive({
  /** @type {string | null} */
  dive: null,
  landed: true,
  /** @type {HatchState} */
  hatch: /** @type {HatchState} */ ('egg'),
});
/** hatchScene() resolves by this at the latest (ms), whatever the engine does. */
const HATCH_CAP_MS = 8000;
/** diveScene() resolves by this at the latest (ms). */
const DIVE_CAP_MS = 3500;

let storyProgress = 0;
/** @type {Set<(detail: { id: string, href?: string }) => void>} */
const stoneClicks = new Set();
/** @type {(value: WebglState) => void} */
let resolveDecided = () => {};
/** @type {Promise<WebglState>} */
const decided = new Promise(resolve => { resolveDecided = resolve; });

/** @param {() => void} fn */
function safe(fn) {
  try {
    fn();
  } catch (error) {
    console.error('Home scene call failed', error);
  }
}

/** @param {WebglState} value */
export function setWebglState(value) {
  sceneState.webgl = value;
  if (value !== 'pending') resolveDecided(value);
}

/**
 * Resolves once SceneCanvas has decided whether WebGL runs (or after `timeout` ms).
 * @param {number} [timeout]
 * @returns {Promise<WebglState>}
 */
export function whenWebglDecided(timeout = 1500) {
  return Promise.race([decided, new Promise(resolve => setTimeout(() => resolve(sceneState.webgl), timeout))]);
}

/**
 * Called by SceneCanvas when the scene is created (after its listeners are on) or gone.
 * @param {HomeScene | null} scene
 */
export function attachScene(scene) {
  sceneRef.value = scene;
  if (scene) {
    safe(() => scene.setProgress(storyProgress));
    if (solarState.hatch === 'hatched') safe(() => { void scene.hatch({ instant: true }).catch(() => {}); });
  } else {
    stonesScreen.value = null;
    sceneHot.value = null;
    bodiesScreen.value = null;
    bodyHot.value = null;
    solarState.dive = null;
    solarState.landed = true;
    if (solarState.hatch === 'hatching') solarState.hatch = 'hatched';
  }
}

/**
 * Story scroll progress, 0..1 (from the story page's ScrollTrigger). Remembered, so a
 * scene that arrives later starts at the right place.
 * @param {number} p
 */
export function setStoryProgress(p) {
  storyProgress = p;
  const scene = sceneRef.value;
  if (scene) safe(() => scene.setProgress(p));
}

/** @param {string | null} id */
export function focusStone(id) {
  const scene = sceneRef.value;
  if (scene) safe(() => scene.focusStone(id || null));
}

/**
 * The stone's "open" beat; resolves when the app may navigate. Never rejects.
 * @param {string} id
 * @returns {Promise<void>}
 */
export function releaseStone(id) {
  const scene = sceneRef.value;
  if (!scene) return Promise.resolve();
  try {
    return Promise.resolve(scene.release(id)).then(() => {}, error => console.error('Home scene release failed', error));
  } catch (error) {
    console.error('Home scene release failed', error);
    return Promise.resolve();
  }
}

/**
 * @param {number} x CSS px from the viewport's left
 * @param {number} y CSS px from the viewport's top
 * @returns {string | null}
 */
export function pickStone(x, y) {
  const scene = sceneRef.value;
  if (!scene) return null;
  try {
    const id = scene.pick(x, y);
    return typeof id === 'string' ? id : null;
  } catch {
    return null;
  }
}

/**
 * Subscribes to 'stone:click' from the canvas. Returns an unsubscribe function.
 * @param {(detail: { id: string, href?: string }) => void} fn
 */
export function onSceneStoneClick(fn) {
  stoneClicks.add(fn);
  return () => { stoneClicks.delete(fn); };
}

/** @param {{ id: string, href?: string }} detail */
export function emitSceneStoneClick(detail) {
  for (const fn of [...stoneClicks]) fn(detail);
}

// ---- the solar system (§18) ----------------------------------------------------------------

/**
 * @template T
 * @param {() => Promise<T> | T} call
 * @param {number} cap ms
 * @param {string} what
 * @returns {Promise<void>} resolves when the call settles or after `cap`, never rejects
 */
function capped(call, cap, what) {
  return new Promise(resolve => {
    const timer = setTimeout(resolve, cap);
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    try {
      Promise.resolve(call()).then(done, error => {
        console.error(`Home scene ${what} failed`, error);
        done();
      });
    } catch (error) {
      console.error(`Home scene ${what} failed`, error);
      done();
    }
  });
}

/**
 * A drag step on the solar system, CSS px since the last one.
 * @param {number} dx @param {number} dy
 */
export function orbitScene(dx, dy) {
  const scene = sceneRef.value;
  if (scene) safe(() => scene.orbit(dx, dy));
}

/** The drag ended (the view coasts after a flick). */
export function orbitSceneEnd() {
  const scene = sceneRef.value;
  if (scene) safe(() => scene.orbitEnd());
}

/**
 * The planet, creature or moon under a point, or null.
 * @param {number} x CSS px from the viewport's left
 * @param {number} y CSS px from the viewport's top
 * @returns {BodyHit | null}
 */
export function pickSceneBody(x, y) {
  const scene = sceneRef.value;
  if (!scene) return null;
  try {
    const hit = scene.pickBody(x, y);
    return hit && typeof hit.id === 'string' ? hit : null;
  } catch {
    return null;
  }
}

/**
 * Keyboard focus on a body's label lights it like hover does (null clears).
 * @param {string | null} id a stone id
 */
export function focusSceneBody(id) {
  const scene = sceneRef.value;
  if (scene) safe(() => scene.focusBody(id || null));
}

/**
 * Flies to a body (a stone id), or back to the system with null. Resolves when the camera
 * lands (or at once without a scene). Never rejects.
 * @param {string | null} id
 * @returns {Promise<void>}
 */
export function diveScene(id) {
  const scene = sceneRef.value;
  if (!scene) return Promise.resolve();
  return capped(() => scene.dive(id), DIVE_CAP_MS, 'dive');
}

/**
 * The wheel inside a dive. Returns true when it pushes out past the far end (the page
 * then goes back to the system).
 * @param {number} delta wheel deltaY in CSS px (positive: out)
 */
export function zoomScene(delta) {
  const scene = sceneRef.value;
  if (!scene) return false;
  try {
    return scene.zoom(delta) === true;
  } catch {
    return false;
  }
}

/**
 * The hatch: plays once per visit and resolves when it ends (at once with `instant`, or
 * without a scene). Never rejects, and resolves within HATCH_CAP_MS whatever happens.
 * @param {{ instant?: boolean }} [options]
 * @returns {Promise<void>}
 */
export function hatchScene(options = {}) {
  if (solarState.hatch === 'hatched') return Promise.resolve();
  const scene = sceneRef.value;
  if (!scene) {
    solarState.hatch = 'hatched';
    return Promise.resolve();
  }
  if (!options.instant) solarState.hatch = 'hatching';
  return capped(() => scene.hatch({ instant: !!options.instant }), HATCH_CAP_MS, 'hatch').then(() => {
    solarState.hatch = 'hatched';
  });
}
