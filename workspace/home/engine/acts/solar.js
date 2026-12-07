// The solar system (§18): what the centre globe of the instrument on the desk holds. The
// room act's camera closes on that globe and this act opens out of it (engine/post 'iris');
// the space act takes over through the same globe for the coda. The sun, and one planet
// per stone swinging out to its orbit (`solar` 0..1), over the same galaxy sky.
// The visitor can look round (drag to orbit) and dive to a planet, whose moons are its
// section's subpages; later the planets hatch into constellation creatures, which take
// their places. The stage keeps that state (engine/core/solar.js) and hands it over as
// frame.solar, weighted here by `explore`, so the keyframed camera rules through both
// irises. Pickable bodies and moons are reported on screen for the page's labels
// (bodiesScreen); the stones belong to the space act, so pick() and stonesScreen() answer
// nothing here.
//
// World: solar units (./solar/bodies.js), the sun at the origin, the ecliptic on y = 0.
// Driven by frame.params: solar, explore, galaxy; frame.u (orbit angles turn with the
// story, as the crank turns the instrument); frame.solar ({ yaw, pitch, hover, dive: { id, k },
// zoom, hatch: { t, started, done } }) when the stage supplies it; ctx.moons (each stone's
// subpages, { id, href }[]).

import { BODIES, SUN_RADIUS, bodyOf, bodyPosition, bodyRadius, creatureRadius, openAmount } from './solar/bodies.js';
import { createPlanet, createSun } from './solar/planets.js';
import { MOON_FIGURE, MOON_VIEW, createMoon, moonFigurePosition, moonRadius, moonViewPosition } from './solar/moons.js';
import { creatureOf, figureExtent } from './solar/creatures.js';
import { createConstellation } from './solar/constellation.js';
import { HATCH_SECONDS, hatchAt, hatchScene } from './solar/hatch.js';
import { PITCH_LIMIT, ZOOM } from '../core/solar.js';
import { tierSettings } from '../quality/tiers.js';
import { DEG, clamp01, hexLinear, lerp, smoothstep } from './shared/math.js';
import { resolveCamera, applyFrameCamera, aspectOf } from './shared/camera.js';
import { createRenderInto } from './shared/render.js';
import { MIN_HIT, pickFrom } from './shared/stones.js';
import { clearShot } from './solar/shot.js';
import { orbitPose } from '../choreo/rig.mjs';
import { HATCH_U } from '../timeline/schedule.js';

// ------------------------------------------------------------------ knobs ---

const NIGHT = hexLinear('#0b0a14');
/** Sphere segments per quality tier (planets; the sun takes more). */
const TIER_SEGMENTS = [32, 48, 64, 96];
/** The planet and sun shaders' detail (0 full, 1 medium, 2 low) per engine tier (0 low .. 3 high). */
const SHADER_DETAIL = [2, 2, 1, 0];
/** The sky's composition is placed with this camera (the system, wide), per viewport. */
const SKY_VIEW = {
  land: { subject: [0, 0, 0], az: -90, el: 26, dist: 62, fov: 34, shift: [0.04, 0.02] },
  port: { subject: [0, 0, 0], az: -90, el: 62, dist: 122, fov: 50, shift: [0, 0.04] },
};
/** Orbit lines: their colour (sRGB) and how strong they are once the system is open. */
const ORBIT_LINE = Object.freeze({ color: '#8d8fe0', strength: 0.22, samples: 256 });
export { PITCH_LIMIT };
/**
 * A dive frames the body at `fill` of the frame's half-height: on wide screens off to the
 * left (`side`, body radii) for the panel on the right; on tall ones higher up (`lift`) for
 * the sheet at the bottom. Room is left round it for its moons.
 */
export const DIVE_FRAME = Object.freeze({
  land: { fill: 0.34, side: 0.85, lift: 0 },
  port: { fill: 0.18, side: 0, lift: 2.4 },
});
/**
 * The same for a creature, in creature radii (its figure reaches about one): its moons ring
 * the figure from outside (MOON_FIGURE), so the figure sits in the middle of the frame left
 * of the panel, or of the space above the sheet, with room round it for the ring and labels.
 */
export const CREATURE_FRAME = Object.freeze({
  land: { fill: 0.36, side: 1.55, lift: 0 },
  port: { fill: 0.28, side: 0, lift: 1.12 },
});
/** A dive's approach direction: this much of the camera's own side, this much of the sun's, and never below this height. */
const DIVE_APPROACH = Object.freeze({ camera: 0.6, sun: 0.55, minY: 0.2 });
/** The hover rim on a body: full under the pointer, a trace on the body a dive is at. */
const HOT = Object.freeze({ hover: 1, dived: 0.12 });
/** The hatch's flash: a white-violet lift of the whole frame (linear, at flash 1), added by the finish. */
const FLASH = Object.freeze([0.62, 0.58, 0.78]);
/** The sky quiets while the creatures form: from, to (hatch seconds) and by how much. */
const HATCH_SKY = Object.freeze([3.2, 5.6, 0.68]);
/** The galaxy and nebula behind the system (kept below the space act's so the planets and labels read), and how much more a dive dims them. */
const SKY_LEVEL = Object.freeze({ galaxy: 0.64, nebula: 0.36, dive: 0.3 });
/** A creature's figure spans about twice this (creature units) times its creatureRadius. */
const CREATURE_FILL = 0.95;
/** Moons fade in over the last part of a dive's flight (dive k). */
const MOON_IN = Object.freeze([0.55, 1]);
/** Labels and picking only once the system is open and the visitor's camera is in. */
const SHOWN_EXPLORE = 0.5;
/** The sun's glow (its bloom), as a multiple of its radius: the page keeps labels outside it, where they stay legible. */
const SUN_GLOW = 1.6;
/**
 * A dive lets the system go: the orbit lines fade, and the sun recedes, to `scale` of its
 * size and `level` of its light once landed. A creature dive stands back further than the
 * inner bodies are from the sun, so the shot is also turned to keep the receded sun (its disc
 * and a little corona, `clear` radii) out of the frame.
 */
const SUN_DIVE = Object.freeze({ scale: 0.55, level: 0.35, clear: 1.1 });
/**
 * In a creature dive the other creatures dim to `level`, so the one dived to holds the shot;
 * any nearer the camera than it go altogether: gone below `near[0]` of its depth, fading
 * back in up to `near[1]` (a creature on an inner orbit can lie between the camera and an
 * outer one, large and close).
 */
const OTHERS_DIVE = Object.freeze({ level: 0.22, near: Object.freeze([0.62, 0.92]) });

// --------------------------------------------------------------------- act ---

/**
 * @param {import('./plate.js').ActContext} ctx
 */
export function createSolarAct(ctx) {
  const { THREE } = ctx;
  const reduced = !!ctx.reducedMotion;
  const scene = new THREE.Scene();
  scene.name = 'act:solar';
  const camera = new THREE.PerspectiveCamera(34, 1.6, 0.05, 500);
  const skyCam = new THREE.PerspectiveCamera(34, 1.6, 0.05, 500);
  const renderInto = createRenderInto(THREE);
  const css = { width: 0, height: 0, dpr: 1 };
  let tier = Number.isFinite(ctx.tier) ? Math.max(0, Math.min(3, Math.round(/** @type {number} */ (ctx.tier)))) : 2;
  let ready = false;
  let disposed = false;
  /** @type {Promise<void> | null} */
  let loading = null;
  /** @type {any} */
  let sky = null;
  let skyKey = '';
  /** @type {ReturnType<typeof createSun> | null} */
  let sun = null;
  /** @type {Map<string, ReturnType<typeof createPlanet>>} */
  const planets = new Map();
  /** @type {any[]} */
  const orbitLines = [];
  /** @type {Map<string, { holder: any, figure: ReturnType<typeof createConstellation> }>} each body's creature */
  const creatures = new Map();
  /** Per body egg state this frame (engine/acts/solar/hatch.js). */
  const eggs = BODIES.map(() => ({ wobble: 0, crack: 0, glow: 0, shell: 0, form: 0, morph: 0, seed: 0 }));
  const sceneFx = { frame: 0, flash: 0 };
  let flash = 0;
  /** @type {Map<string, { id: string, mesh: ReturnType<typeof createMoon> }[]>} each body's moons */
  const moons = new Map();
  /** Moons' own clock (s): stops while one is hovered, and under reduced motion. */
  let moonClock = 0;
  const mpos = [0, 0, 0];
  const axes = { right: [1, 0, 0], up: [0, 1, 0], forward: [0, 0, -1] };
  /** The ellipse a creature's moons ride (figureRing writes it). */
  const ring = { cx: 0, cy: 0, ex: 1, ey: 1 };
  /** Idle orbit clock (s): stops while a body is hovered or dived to, and under reduced motion. */
  let clock = 0;
  let lastTime = NaN;
  /** Hover glow per body, eased. */
  const hot = new Map(BODIES.map(b => [b.id, 0]));
  const pos = [0, 0, 0];
  const v = new THREE.Vector3();
  const e = new THREE.Vector3();
  const tgt = new THREE.Vector3();
  const off = new THREE.Vector3();
  const right = new THREE.Vector3();
  const sunDir = new THREE.Vector3();
  const yAxis = new THREE.Vector3(0, 1, 0);
  /** @type {{ key: string, list: any[] }} */
  const cache = { key: '', list: [] };

  /** @param {'land' | 'port'} vp @param {number} aspect */
  function composeSky(vp, aspect) {
    if (!sky) return;
    const key = vp + ':' + aspect.toFixed(3);
    if (key === skyKey) return;
    skyKey = key;
    const V = SKY_VIEW[vp];
    applyFrameCamera(skyCam, orbitPose(V, aspect), aspect, { nearK: 0.05, farK: 2, farAdd: 30 });
    sky.applyPreset('space', { view: skyCam, layout: vp });
  }

  function buildOrbitLines() {
    const n = ORBIT_LINE.samples;
    const color = hexLinear(ORBIT_LINE.color);
    for (const b of BODIES) {
      const pts = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const x = b.orbit * Math.cos(a);
        const z = -b.orbit * Math.sin(a);
        const across = -x * Math.sin(b.node) - z * Math.cos(b.node);
        pts[i * 3] = x;
        pts[i * 3 + 1] = across * Math.sin(b.incline);
        pts[i * 3 + 2] = z;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
      const mat = new THREE.LineBasicMaterial({ color: new THREE.Color(color[0], color[1], color[2]), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
      const line = new THREE.LineLoop(geo, mat);
      line.name = `orbit:${b.id}`;
      line.renderOrder = -1;
      line.userData.body = b;
      orbitLines.push(line);
      scene.add(line);
    }
  }

  async function load(/** @type {((f: number) => void) | undefined} */ onProgress) {
    if (disposed) throw new Error('solar act: disposed');
    loading ||= (async () => {
      onProgress?.(0);
      if (ctx.sky) {
        sky = ctx.sky.clone();
        sky.setTier(tierSettings(tier).sky);
        skyKey = '';
        scene.add(sky.object3D);
      }
      const segments = TIER_SEGMENTS[tier] ?? 48;
      const detail = SHADER_DETAIL[tier] ?? 1;
      sun = createSun(THREE, { radius: SUN_RADIUS, segments: Math.round(segments * 1.5), tier: detail });
      scene.add(sun.object3D);
      for (const b of BODIES) {
        const made = createPlanet(THREE, b, { segments, tier: detail });
        planets.set(b.id, made);
        scene.add(made.object3D);
      }
      buildOrbitLines();
      for (const b of BODIES) {
        const holder = new THREE.Group();
        holder.name = `creature-holder:${b.id}`;
        const figure = createConstellation(THREE, creatureOf(b.id), { tier });
        holder.add(figure.object3D);
        holder.visible = false;
        scene.add(holder);
        creatures.set(b.id, { holder, figure });
      }
      const given = (ctx.moons && typeof ctx.moons === 'object') ? ctx.moons : {};
      for (const b of BODIES) {
        const list = Array.isArray(given[b.id]) ? given[b.id] : [];
        const made = list.map((m, index) => ({ id: String(m.id), mesh: createMoon(THREE, { index, segments: 24 }) }));
        for (const m of made) scene.add(m.mesh.object3D);
        moons.set(b.id, made);
      }
      onProgress?.(1);
      ready = true;
    })();
    return loading;
  }

  /** @param {any} frame */
  const interaction = frame => (frame && frame.solar) || null;
  /** The hatch has played: creatures, not planets. @param {any} frame */
  const hatched = frame => {
    const s = interaction(frame);
    return !!(s && s.hatch && s.hatch.done);
  };
  /** The hatch is playing: nothing is pickable. @param {any} frame */
  const hatching = frame => {
    const s = interaction(frame);
    return !!(s && s.hatch && s.hatch.started && !s.hatch.done);
  };
  /**
   * How big a body is to frame and pick: the planet (with Saturn's rings) or its creature.
   * @param {import('./solar/bodies.js').Body} b @param {any} frame
   */
  function extentOf(b, frame) {
    if (hatched(frame)) return creatureRadius(b);
    const p = (frame && frame.params) || {};
    return bodyRadius(b, p.solar ?? 1);
  }
  /** World units per creature unit for a body's figure (it grows with the system's opening). @param {import('./solar/bodies.js').Body} b @param {any} frame */
  function figureScale(b, frame) {
    const solar = clamp01(((frame && frame.params) || {}).solar ?? 1);
    return creatureRadius(b) * CREATURE_FILL * (0.35 + 0.65 * openAmount(solar, b));
  }
  /** The ellipse a creature's moons ride, clear of its figure (world units on the figure's plane). @param {import('./solar/bodies.js').Body} b @param {any} frame */
  function figureRing(b, frame) {
    const f = figureExtent(creatureOf(b.id));
    const s = figureScale(b, frame);
    const gap = creatureRadius(b) * MOON_FIGURE.gap;
    ring.cx = f.cx * s;
    ring.cy = f.cy * s;
    ring.ex = f.hx * s + gap;
    ring.ey = f.hy * s + gap;
    return ring;
  }
  /** How a dive frames a body: the planet's frame, or the creature's (DIVE_FRAME, CREATURE_FRAME). @param {any} frame */
  function diveFrame(frame) {
    const vp = frame.viewport === 'port' ? 'port' : 'land';
    return hatched(frame) ? CREATURE_FRAME[vp] : DIVE_FRAME[vp];
  }

  /**
   * The camera this act draws and picks with: the frame's keyframed camera, turned about the
   * sun by the visitor's orbit and carried toward a dived-to body, both weighted by `explore`.
   * @param {any} frame
   * @param {any} cam
   * @param {any} target
   */
  /** The turn a dive's approach takes to keep the sun out of its shot, chosen as the dive starts and held through it. */
  const shot = { key: '', turn: 0, lift: 0 };

  function placeCamera(frame, cam, target) {
    const rc = resolveCamera('solar', frame, cam);
    if (rc.three) return { use: rc.three, dist: rc.dist };
    if (!rc.frame) return { use: camera, dist: 60 };
    const aspect = aspectOf(target, css);
    applyFrameCamera(camera, rc.frame, aspect, { nearK: 0.01, minNear: 0.02, farK: 4, farAdd: 200 });
    const p = (frame && frame.params) || {};
    const x = clamp01(p.explore ?? 0);
    const s = interaction(frame);
    if (!(x > 0) || !s) return { use: camera, dist: rc.dist };
    tgt.set(rc.frame.target[0], rc.frame.target[1], rc.frame.target[2]);
    // the visitor's orbit: yaw about the sun's axis, pitch about the camera's right, within limits
    const yaw = (Number.isFinite(s.yaw) ? s.yaw : 0) * x;
    off.copy(camera.position);
    const elNow = Math.asin(Math.max(-1, Math.min(1, off.y / Math.max(off.length(), 1e-6)))) / DEG;
    const pitchWant = (Number.isFinite(s.pitch) ? s.pitch : 0) * x;
    const el = Math.max(PITCH_LIMIT.min, Math.min(PITCH_LIMIT.max, elNow + pitchWant));
    off.applyAxisAngle(yAxis, yaw * DEG);
    tgt.applyAxisAngle(yAxis, yaw * DEG);
    right.crossVectors(off, yAxis).normalize();
    off.applyAxisAngle(right, -(el - elNow) * DEG);
    camera.position.copy(off);
    // a dive: toward the body, from the side the camera is already looking from
    const dive = s.dive && s.dive.id ? s.dive : null;
    const k = dive ? smoothstep(0, 1, clamp01(dive.k)) * x : 0;
    if (!dive) shot.key = '';
    let dist = camera.position.distanceTo(tgt);
    if (k > 0) {
      const b = bodyOf(dive.id);
      bodyPosition(b, at(frame), pos);
      const D = diveFrame(frame);
      const R = hatched(frame) ? creatureRadius(b) : bodyRadius(b, p.solar ?? 1) * Math.max(1, b.ring * 0.62);
      const zoom = Math.max(ZOOM.min, Math.min(ZOOM.max, Number.isFinite(s.zoom) ? s.zoom : 1));
      const want = R / (D.fill * Math.tan((camera.fov * DEG) / 2)) / zoom;
      v.set(pos[0], pos[1], pos[2]);
      // approach between where the camera is and the sun's side, so the body is seen
      // mostly lit (a three-quarter phase), from a little above the ecliptic
      e.copy(camera.position).sub(v).normalize();
      sunDir.copy(v).negate().normalize();
      e.multiplyScalar(DIVE_APPROACH.camera).addScaledVector(sunDir, DIVE_APPROACH.sun);
      if (e.lengthSq() < 0.04) e.copy(sunDir).addScaledVector(right.crossVectors(sunDir, yAxis).normalize(), 0.6);
      e.normalize();
      e.y = Math.max(e.y, DIVE_APPROACH.minY);
      e.normalize();
      // a creature is framed from further back than the inner bodies are from the sun: turn
      // (and lift) the approach the least that keeps the sun's glow out of the shot
      const key = [dive.id, hatched(frame) ? 1 : 0, frame.viewport].join('|');
      if (shot.key !== key) {
        const found = clearShot({
          body: [v.x, v.y, v.z],
          dir: [e.x, e.y, e.z],
          dist: want,
          aimSide: (R * D.side) / zoom,
          aimLift: (R * D.lift) / zoom,
          fov: camera.fov,
          aspect,
          glow: SUN_RADIUS * SUN_DIVE.scale * SUN_DIVE.clear,
          minY: DIVE_APPROACH.minY,
        });
        shot.key = key;
        shot.turn = found.turn;
        shot.lift = found.lift;
      }
      if (shot.turn || shot.lift) {
        const el = Math.asin(Math.max(-1, Math.min(1, e.y))) + shot.lift;
        const az = Math.atan2(e.z, e.x) + shot.turn;
        e.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
      }
      // the distance on a log scale, so the flight eases in like a lens
      const d0 = camera.position.distanceTo(v);
      const d = Math.exp(lerp(Math.log(Math.max(d0, 1e-3)), Math.log(want), k));
      const cp = v.clone().addScaledVector(e, d);
      right.crossVectors(e, yAxis).normalize();
      // the body sits left of centre (the panel takes the right), or high (the sheet takes
      // the bottom): aim to its right, or below it
      const aim = v.clone().addScaledVector(right, (-R * D.side) / zoom).addScaledVector(yAxis, (-R * D.lift) / zoom);
      camera.position.copy(off).lerp(cp, k);
      tgt.lerp(aim, k);
      dist = camera.position.distanceTo(tgt);
    }
    camera.up.set(0, 1, 0);
    camera.lookAt(tgt);
    camera.near = Math.max(0.02, dist * 0.01);
    camera.far = Math.max(dist * 4 + 200, camera.near * 4);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    return { use: camera, dist };
  }

  /** How far a dive has landed (0 none .. 1 landed), eased. @param {any} frame */
  function diveK(frame) {
    const s = interaction(frame);
    return s && s.dive && s.dive.id ? smoothstep(0, 1, clamp01(s.dive.k)) : 0;
  }
  /** The sun's size now, as a fraction of SUN_RADIUS: smaller in a dive. @param {any} frame */
  function sunSize(frame) {
    return 1 - (1 - SUN_DIVE.scale) * diveK(frame);
  }

  /** @param {any} frame */
  function at(frame) {
    const p = (frame && frame.params) || {};
    return { u: Number.isFinite(frame && frame.u) ? frame.u : HATCH_U, clock, solar: p.solar ?? 1 };
  }

  /** @param {any} frame @param {number} time */
  function stepClock(frame, time) {
    const dt = Number.isFinite(lastTime) && Number.isFinite(time) ? Math.min(0.1, Math.max(0, time - lastTime)) : 0;
    lastTime = time;
    const s = interaction(frame);
    const held = reduced || !!(s && (s.hover || (s.dive && s.dive.id)));
    if (!held) clock += dt;
    const moonHeld = reduced || !!(s && s.hover && !BODIES.some(b => b.id === s.hover));
    if (!moonHeld) moonClock += dt;
    for (const b of BODIES) {
      const want = s && s.hover === b.id ? HOT.hover : s && s.dive && s.dive.id === b.id ? HOT.dived : 0;
      const h = /** @type {number} */ (hot.get(b.id));
      hot.set(b.id, reduced ? want : h + (want - h) * (1 - Math.exp(-dt / 0.12)));
    }
  }

  /** Seconds into the hatch (0 before it, HATCH_SECONDS after it), or -1 if it has not started. @param {any} frame */
  function hatchTime(frame) {
    const s = interaction(frame);
    const H = s && s.hatch;
    if (!H || !(H.started || H.done)) return -1;
    return H.done ? HATCH_SECONDS : Math.max(0, Math.min(HATCH_SECONDS, Number.isFinite(H.t) ? H.t : 0));
  }

  /** @param {any} frame @param {any} use the camera drawn with @param {number} time */
  function pose(frame, use, time) {
    const p = frame.params || {};
    const solar = clamp01(p.solar ?? 1);
    const A = at(frame);
    const th = hatchTime(frame);
    hatchScene(Math.max(0, th), sceneFx);
    flash = th >= 0 && th < HATCH_SECONDS ? sceneFx.flash : 0;
    const si = interaction(frame);
    const divedTo = si && si.dive && si.dive.id ? si.dive.id : null;
    const dk = diveK(frame);
    const cam = cameraAxes(use);
    let divedDepth = 0;
    if (divedTo) {
      bodyPosition(bodyOf(divedTo), A, pos);
      divedDepth = depthOf(pos, use, cam);
    }
    BODIES.forEach((b, i) => {
      const planet = planets.get(b.id);
      if (!planet) return;
      bodyPosition(b, A, pos);
      const egg = eggs[i];
      if (th >= 0) hatchAt(th, i, egg);
      else {
        egg.wobble = egg.crack = egg.glow = egg.shell = egg.form = egg.morph = 0;
        egg.seed = (i + 1) * 0.1271;
      }
      const h = /** @type {number} */ (hot.get(b.id));
      planet.update({ position: pos, radius: bodyRadius(b, solar), sun: [0, 0, 0], spin: (A.u * 0.8 + clock / 60) * b.spin * Math.PI * 2, hot: h, time, egg });
      planet.object3D.visible = solar > 0.001 && egg.shell < 1;
      // the creature: where the egg was, turned to face the camera (the figures are drawn flat)
      const c = creatures.get(b.id);
      if (!c) return;
      const on = egg.form > 0 && solar > 0.001;
      c.holder.visible = on;
      if (!on) return;
      c.holder.position.set(pos[0], pos[1], pos[2]);
      c.holder.quaternion.copy(use.quaternion);
      c.figure.update({ position: [0, 0, 0], scale: figureScale(b, frame), facing: 0, form: egg.form, time, hot: h, morph: egg.morph, level: divedTo && divedTo !== b.id ? othersLevel(depthOf(pos, use, cam), divedDepth, dk) : 1 });
    });
    poseMoons(frame, use);
    // the orbit lines belong to the system: a dive lets them go
    const s = interaction(frame);
    const away = s && s.dive && s.dive.id ? 1 - 0.9 * clamp01(s.dive.k) : 1;
    for (const line of orbitLines) {
      const b = line.userData.body;
      const r = SUN_RADIUS * 0.7 + (b.orbit - SUN_RADIUS * 0.7) * openAmount(solar, b);
      line.scale.setScalar(Math.max(r / b.orbit, 1e-3));
      line.material.opacity = ORBIT_LINE.strength * smoothstep(0.6, 1, solar) * away;
      line.visible = line.material.opacity > 0.002;
    }
  }

  /**
   * How far in front of the camera a world point is, along its view.
   * @param {ArrayLike<number>} p @param {any} use @param {{ forward: number[] }} cam cameraAxes(use)
   */
  function depthOf(p, use, cam) {
    const m = use.matrixWorld.elements;
    return (p[0] - m[12]) * cam.forward[0] + (p[1] - m[13]) * cam.forward[1] + (p[2] - m[14]) * cam.forward[2];
  }

  /**
   * Another creature's light in a dive: dimmed, and gone when it is nearer the camera than the
   * creature dived to (OTHERS_DIVE).
   * @param {number} depth its depth @param {number} divedDepth the dived-to body's @param {number} dk the dive, eased 0..1
   */
  function othersLevel(depth, divedDepth, dk) {
    const ahead = divedDepth > 1e-6 ? 1 - smoothstep(OTHERS_DIVE.near[0], OTHERS_DIVE.near[1], depth / divedDepth) : 0;
    return 1 - dk * (1 - OTHERS_DIVE.level * (1 - ahead));
  }

  /**
   * The camera's world axes, for the moons' ring (moonViewPosition).
   * @param {any} use the camera
   */
  function cameraAxes(use) {
    const m = use.matrixWorld.elements;
    axes.right[0] = m[0]; axes.right[1] = m[1]; axes.right[2] = m[2];
    axes.up[0] = m[4]; axes.up[1] = m[5]; axes.up[2] = m[6];
    axes.forward[0] = -m[8]; axes.forward[1] = -m[9]; axes.forward[2] = -m[10];
    return axes;
  }

  /**
   * Where moon `i` of `count` is, relative to body `b`, into mpos: on the ring turned toward
   * the camera round a planet, or on the ellipse round a creature's figure.
   * @param {any} frame @param {any} use @param {import('./solar/bodies.js').Body} b @param {number} i @param {number} count
   */
  function moonAt(frame, use, b, i, count) {
    const cam = cameraAxes(use);
    if (hatched(frame)) return moonFigurePosition(i, count, figureRing(b, frame), moonClock, cam, mpos);
    return moonViewPosition(i, count, b.radius, b.ring, moonClock, cam, frame.viewport === 'port' ? MOON_VIEW.port : MOON_VIEW.land, mpos);
  }

  /** The dived-to body's moons: placed round it, faded in as the dive lands. @param {any} frame @param {any} use */
  function poseMoons(frame, use) {
    const s = interaction(frame);
    const dive = s && s.dive && s.dive.id ? s.dive : null;
    const A = at(frame);
    for (const [id, list] of moons) {
      if (!list.length) continue;
      const on = dive && dive.id === id ? smoothstep(MOON_IN[0], MOON_IN[1], clamp01(dive.k)) * clamp01((frame.params || {}).explore ?? 0) : 0;
      if (!(on > 0)) {
        for (const m of list) if (m.mesh.object3D.visible) m.mesh.object3D.visible = false;
        continue;
      }
      const b = bodyOf(id);
      bodyPosition(b, A, pos);
      list.forEach((m, i) => {
        moonAt(frame, use, b, i, list.length);
        m.mesh.update({
          position: [pos[0] + mpos[0], pos[1] + mpos[1], pos[2] + mpos[2]],
          radius: moonRadius(i, b.radius) * (0.6 + 0.4 * on),
          sun: [0, 0, 0],
          hot: s && s.hover === m.id ? 1 : 0,
          fade: on,
        });
      });
    }
  }

  /** @param {any} frame @param {number} time @param {number} aspect */
  function stageSky(frame, time, aspect) {
    if (!sky) return;
    const p = frame.params || {};
    const vp = frame.viewport === 'port' ? 'port' : 'land';
    composeSky(vp, aspect);
    sky.setStars(1);
    sky.setHorizon(0);
    sky.setAurora(0);
    // as the creatures form, the galaxy dims so the new constellations carry the sky
    const th = hatchTime(frame);
    const quiet = th < 0 ? 0 : smoothstep(HATCH_SKY[0], HATCH_SKY[1], th) * HATCH_SKY[2];
    const s = interaction(frame);
    const dived = s && s.dive && s.dive.id ? clamp01(s.dive.k) * SKY_LEVEL.dive : 0;
    const keep = (1 - quiet) * (1 - dived);
    sky.setGalaxy(SKY_LEVEL.galaxy * clamp01(p.galaxy ?? 1) * keep);
    sky.setNebula(SKY_LEVEL.nebula * keep);
    sky.setTime(reduced ? 0 : time);
    sky.setQuietZone(null);
  }

  /** @param {any} frame @param {any} use */
  function cacheKey(frame, use) {
    const m = use.matrixWorld.elements;
    const s = interaction(frame);
    return [frame.u, frame.viewport, css.width, css.height, m[12], m[13], m[14], m[8], m[9], m[10], use.fov, clock, moonClock, (frame.params || {}).solar, (frame.params || {}).explore, s && s.hover, s && s.dive && s.dive.id, s && s.dive && s.dive.k, hatched(frame), hatching(frame)].join('|');
  }

  /**
   * Bodies on screen in CSS px: [{ id, kind, x, y, r, radius, hit, depth, visible }]. The
   * sun is one more entry (kind 'sun', r its glow, hit 0: it is never picked), so the page
   * can keep labels out of its glow.
   * @param {any} frame
   * @param {any} use an updated camera
   */
  function measure(frame, use) {
    const w = css.width || 1440;
    const h = css.height || 900;
    const phone = frame.viewport === 'port' || Math.min(w, h) < 520;
    const p = frame.params || {};
    const shown = clamp01(p.explore ?? 0) > SHOWN_EXPLORE && !hatching(frame);
    const kind = hatched(frame) ? 'creature' : 'planet';
    const P5 = use.projectionMatrix.elements[5];
    const A = at(frame);
    const s = interaction(frame);
    const dive = s && s.dive && s.dive.id ? s.dive : null;
    const minHit = phone ? MIN_HIT.phone : MIN_HIT.desk + 4;
    const out = [];
    /** @param {number} rw world radius @returns {{ x: number, y: number, r: number, depth: number, front: boolean }} */
    const project = rw => {
      e.copy(v).applyMatrix4(use.matrixWorldInverse);
      const depth = -e.z;
      const r = depth > 1e-4 ? ((rw * P5) / depth) * (h / 2) : 0;
      v.project(use);
      const x = (v.x * 0.5 + 0.5) * w;
      const y = (0.5 - v.y * 0.5) * h;
      const onScreen = x > -r && x < w + r && y > -r && y < h + r;
      return { x, y, r, depth, front: depth > use.near && v.z < 1 && onScreen && r > 0.3 };
    };
    for (const b of BODIES) {
      bodyPosition(b, A, pos);
      v.set(pos[0], pos[1], pos[2]);
      // a creature is picked over most of its figure, a planet a little beyond its disc
      const q = project(extentOf(b, frame));
      const hit = kind === 'creature' ? Math.max(q.r * 0.85, minHit) : Math.max(q.r * 1.25 + 6, minHit);
      // in a dive only the dived-to body and its moons answer
      const visible = shown && q.front && (!dive || dive.id === b.id);
      out.push({ id: b.id, kind, body: b.id, x: q.x, y: q.y, r: q.r, radius: q.r, hit, depth: q.depth, visible });
    }
    v.set(0, 0, 0);
    const sq = project(SUN_RADIUS * sunSize(frame) * SUN_GLOW);
    out.push({ id: 'sun', kind: 'sun', body: 'sun', x: sq.x, y: sq.y, r: sq.r, radius: sq.r / SUN_GLOW, hit: 0, depth: sq.depth, visible: shown && sq.front });
    if (dive && dive.k > 0.6 && shown) {
      const list = moons.get(dive.id) || [];
      const b = bodyOf(dive.id);
      bodyPosition(b, A, pos);
      list.forEach((m, i) => {
        moonAt(frame, use, b, i, list.length);
        v.set(pos[0] + mpos[0], pos[1] + mpos[1], pos[2] + mpos[2]);
        const q = project(moonRadius(i, b.radius));
        out.push({ id: m.id, kind: 'moon', body: dive.id, x: q.x, y: q.y, r: q.r, radius: q.r, hit: Math.max(q.r * 1.6 + 6, minHit), depth: q.depth, visible: q.front });
      });
    }
    cache.list = out;
    cache.key = cacheKey(frame, use);
    return out;
  }

  const empty = new THREE.Scene();

  const api = {
    id: 'solar',
    load,
    get ready() {
      return ready;
    },
    /** @param {number} t */
    setTier(t) {
      tier = Math.max(0, Math.min(3, Math.round(Number(t)) || 0));
      if (sky) sky.setTier(tierSettings(tier).sky);
      for (const c of creatures.values()) c.figure.setTier(tier);
      const detail = SHADER_DETAIL[tier] ?? 1;
      for (const planet of planets.values()) planet.setTier(detail);
      sun?.setTier(detail);
    },
    /** @param {number} width @param {number} height @param {number} dpr */
    resize(width, height, dpr) {
      css.width = width;
      css.height = height;
      css.dpr = dpr || 1;
      cache.key = '';
    },
    /**
     * @param {any} frame FrameState
     * @param {any} cam this act's FrameCamera
     * @param {any} target HalfFloat render target
     * @param {number} time seconds
     */
    render(frame, cam, target, time = 0) {
      if (disposed) return;
      const renderer = ctx.renderer;
      if (!ready || !frame) {
        renderInto(renderer, target, empty, camera, NIGHT);
        return;
      }
      stepClock(frame, time);
      const { use } = placeCamera(frame, cam, target);
      stageSky(frame, time, aspectOf(target, css));
      pose(frame, use, time);
      const dk = diveK(frame);
      if (sun) {
        sun.object3D.scale.setScalar(SUN_RADIUS * sunSize(frame));
        sun.update({ time, level: 1 - (1 - SUN_DIVE.level) * dk });
      }
      measure(frame, use);
      renderInto(renderer, target, scene, use, NIGHT);
    },
    /** The stones are the space act's: nothing to pick here. */
    pick() {
      return null;
    },
    stonesScreen() {
      return [];
    },
    /**
     * Bodies on screen in CSS px, for the page's labels and for picking. The frame drawn
     * last is answered from its cache.
     * @param {any} frame
     * @param {any} cam
     */
    bodiesScreen(frame, cam) {
      if (!ready || !frame) return [];
      const { use } = placeCamera(frame, cam, null);
      if (cache.key && cache.key === cacheKey(frame, use)) return cache.list.map(s => ({ ...s }));
      return measure(frame, use).map(s => ({ ...s }));
    },
    /**
     * The body under a CSS px point, or null.
     * @param {number} x @param {number} y @param {any} frame @param {any} cam
     */
    pickBody(x, y, frame, cam) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
      const list = api.bodiesScreen(frame, cam);
      return pickFrom(list.filter(b => b.kind === 'moon'), x, y) || pickFrom(list, x, y);
    },
    /**
     * A body's world position at this frame (solar units), for camera pushes.
     * @param {string} id @param {any} frame @param {number[]} out
     */
    bodyWorldPosition(id, frame, out) {
      return bodyPosition(bodyOf(id), at(frame), out);
    },
    /** The sun glows: a lower threshold than the space act's. The hatch's flash lifts the frame. */
    finishHints() {
      const hints = { glow: { strength: 1.1, threshold: 0.8 }, vignette: 0.22, grain: 0.018 };
      return flash > 0 ? { ...hints, veil: [FLASH[0] * flash, FLASH[1] * flash, FLASH[2] * flash] } : hints;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (sky) sky.dispose();
      sun?.dispose();
      for (const planet of planets.values()) planet.dispose();
      for (const list of moons.values()) for (const m of list) m.mesh.dispose();
      for (const c of creatures.values()) c.figure.dispose();
      for (const l of orbitLines) {
        l.geometry.dispose();
        l.material.dispose();
      }
      scene.clear();
    },
  };
  return api;
}
