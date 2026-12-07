// The visitor's hold on the solar system (§18): drag to orbit with inertia, dive to a body
// and back, zoom inside a dive, and the hatch clock. The stage owns one of these, feeds it
// input from the facade and steps it once per drawn frame; the solar act reads its `state`
// as frame.solar. Pure: no three, no DOM, no clock of its own (times come in as arguments).
//
// Units: yaw and pitch in degrees (yaw about the sun's axis, pitch as elevation added to
// the keyframed camera's), times in seconds unless named `Ms`.

/** Drag: degrees per CSS px, inertia time constant (s), the slowest and fastest coast (deg/s). */
export const ORBIT = Object.freeze({ yawPerPx: 0.22, pitchPerPx: 0.16, tau: 0.36, minSpeed: 0.6, maxSpeed: 170, flickMs: 90, home: 0.3 });
/** The visitor's orbit may tilt the view between these elevations (degrees, as a total). */
export const PITCH_LIMIT = Object.freeze({ min: 4, max: 84 });
/** Dive flights (s): in to a body, back out to the system. */
export const DIVE = Object.freeze({ inSeconds: 1.25, outSeconds: 0.9 });
/**
 * Zoom inside a dive: the range (1 is the dive's own framing), how fast the wheel moves it
 * (per CSS px of wheel delta), its easing (s), and how far the wheel must keep pushing past
 * the far end (px) before it counts as "back".
 */
export const ZOOM = Object.freeze({ min: 0.6, max: 2.4, perPx: 0.0016, tau: 0.12, backPx: 160 });
/** Picking and diving need the visitor's camera at least this far in (params.explore). */
export const EXPLORE_MIN = 0.5;

/** @param {number} x */
const finite = x => (Number.isFinite(x) ? x : 0);
/** @param {number} x @param {number} a @param {number} b */
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
/** Wraps degrees into (-180, 180]. @param {number} d */
const wrap = d => {
  const r = ((d % 360) + 360) % 360;
  return r > 180 ? r - 360 : r;
};

/**
 * @typedef {{ type: 'dive', id: string | null, phase: 'start' | 'end' } | { type: 'hatch', phase: 'start' | 'end' }} SolarEvent
 * @typedef {{
 *   yaw: number, pitch: number, hover: string | null,
 *   dive: { id: string | null, k: number }, zoom: number,
 *   hatch: { t: number, started: boolean, done: boolean },
 * }} SolarState  what the act reads as frame.solar
 */

/**
 * @param {{ hatchSeconds: number, reducedMotion?: boolean, hatched?: boolean }} options
 */
export function createSolarControl({ hatchSeconds, reducedMotion = false, hatched = false }) {
  if (!(hatchSeconds > 0)) throw new TypeError('createSolarControl: hatchSeconds must be > 0');
  const instant = !!reducedMotion;
  /** @type {SolarState} */
  const state = {
    yaw: 0,
    pitch: 0,
    hover: null,
    dive: { id: null, k: 0 },
    zoom: 1,
    hatch: { t: hatched ? hatchSeconds : 0, started: !!hatched, done: !!hatched },
  };
  const v = { yaw: 0, pitch: 0 };
  let dragging = false;
  let lastMoveMs = -Infinity;
  /** @type {string | null} where the visitor wants to be (null: the system) */
  let want = null;
  let zoomTarget = 1;
  let overshoot = 0;
  let hatchStartMs = 0;
  /** Pitch limits relative to the keyframed elevation (set by step()). */
  let pitchLo = PITCH_LIMIT.min - 30;
  let pitchHi = PITCH_LIMIT.max - 30;
  let explore = 0;
  /** @type {string | null} the last wish a 'dive' start was sent for */
  let announced = null;
  /** @type {SolarEvent[]} */
  const queued = [];

  const hatching = () => state.hatch.started && !state.hatch.done;
  const canAct = () => explore >= EXPLORE_MIN && !hatching();

  /**
   * A drag step (CSS px since the last one).
   * @param {number} dx @param {number} dy @param {number} nowMs
   */
  function orbit(dx, dy, nowMs) {
    if (!canAct() || state.dive.id || want) return;
    const dYaw = -finite(dx) * ORBIT.yawPerPx;
    const dPitch = finite(dy) * ORBIT.pitchPerPx;
    state.yaw += dYaw;
    state.pitch = clamp(state.pitch + dPitch, pitchLo, pitchHi);
    const dt = dragging && Number.isFinite(lastMoveMs) ? clamp((nowMs - lastMoveMs) / 1000, 1 / 240, 0.1) : 1 / 60;
    // a short running average of the drag speed: the coast after the release
    v.yaw = 0.55 * (dragging ? v.yaw : 0) + 0.45 * (dYaw / dt);
    v.pitch = 0.55 * (dragging ? v.pitch : 0) + 0.45 * (dPitch / dt);
    const speed = Math.hypot(v.yaw, v.pitch);
    if (speed > ORBIT.maxSpeed) {
      v.yaw *= ORBIT.maxSpeed / speed;
      v.pitch *= ORBIT.maxSpeed / speed;
    }
    dragging = true;
    lastMoveMs = nowMs;
  }

  /** The drag ended: coast, unless the pointer had stopped before it let go. @param {number} nowMs */
  function orbitEnd(nowMs) {
    if (!dragging) return;
    dragging = false;
    if (instant || nowMs - lastMoveMs > ORBIT.flickMs) {
      v.yaw = 0;
      v.pitch = 0;
    }
  }

  /**
   * Fly to a body (or back to the system with null). Returns false when the request is
   * refused (no picking yet, or the hatch is playing).
   * @param {string | null} id
   */
  function dive(id) {
    if (id !== null && !canAct()) return false;
    want = id;
    if (id) {
      v.yaw = 0;
      v.pitch = 0;
      dragging = false;
    }
    return true;
  }

  /** Reduced motion: no flights, the dive lands at once. */
  function settleDive() {
    if (want === state.dive.id && state.dive.k === (want ? 1 : 0)) return;
    queued.push({ type: 'dive', id: want, phase: 'start' });
    state.dive.id = want;
    state.dive.k = want ? 1 : 0;
    resetZoom();
    queued.push({ type: 'dive', id: want, phase: 'end' });
    announced = want;
  }
  function resetZoom() {
    zoomTarget = 1;
    state.zoom = 1;
    overshoot = 0;
  }

  /**
   * The wheel inside a dive. Returns true when it keeps pushing out past the far end (the
   * page takes that as "back to the system").
   * @param {number} delta wheel deltaY in CSS px (positive: out)
   */
  function zoom(delta) {
    const d = finite(delta);
    if (!state.dive.id || want !== state.dive.id || state.dive.k < 0.5) return false;
    const next = zoomTarget * Math.exp(-d * ZOOM.perPx);
    if (d > 0 && next < ZOOM.min) {
      zoomTarget = ZOOM.min;
      overshoot += d;
      if (overshoot >= ZOOM.backPx) {
        overshoot = 0;
        return true;
      }
      return false;
    }
    overshoot = 0;
    zoomTarget = clamp(next, ZOOM.min, ZOOM.max);
    if (instant) state.zoom = zoomTarget;
    return false;
  }

  /**
   * Starts the hatch (once per visit). `instant` jumps to its end (reduced motion, keyboard,
   * a jump past the hatch point).
   * @param {{ instant?: boolean }} options @param {number} nowMs
   */
  function hatch({ instant: now = false } = {}, nowMs) {
    if (state.hatch.done) return;
    if (!state.hatch.started) {
      state.hatch.started = true;
      hatchStartMs = nowMs;
      want = null;
      v.yaw = 0;
      v.pitch = 0;
      dragging = false;
      queued.push({ type: 'hatch', phase: 'start' });
    }
    if (now || instant) finishHatch();
  }
  function finishHatch() {
    state.hatch.t = hatchSeconds;
    state.hatch.done = true;
    want = null;
    if (state.dive.id !== null) {
      if (announced !== null) queued.push({ type: 'dive', id: null, phase: 'start' });
      state.dive.id = null;
      state.dive.k = 0;
      queued.push({ type: 'dive', id: null, phase: 'end' });
    }
    announced = null;
    state.yaw = 0;
    state.pitch = 0;
    queued.push({ type: 'hatch', phase: 'end' });
  }

  /**
   * One frame.
   * @param {number} dt seconds since the last frame
   * @param {number} nowMs wall clock (the hatch runs on it, so a hidden tab cannot stall it)
   * @param {{ explore: number, baseElevation: number }} frame the frame's `explore` and the
   *   keyframed camera's elevation (degrees), which sets how far pitch may go
   * @returns {SolarEvent[]} what happened this frame (dive starts and landings, the hatch)
   */
  function step(dt, nowMs, frame) {
    const h = clamp(finite(dt), 0, 0.1);
    explore = finite(frame.explore);
    const base = finite(frame.baseElevation);
    pitchLo = PITCH_LIMIT.min - base;
    pitchHi = PITCH_LIMIT.max - base;
    state.pitch = clamp(state.pitch, Math.min(0, pitchLo), Math.max(0, pitchHi));

    // the hatch runs on the wall clock
    if (hatching()) {
      state.hatch.t = clamp((nowMs - hatchStartMs) / 1000, 0, hatchSeconds);
      if (state.hatch.t >= hatchSeconds) finishHatch();
    }

    // leaving the explore stretch (scrolling on or back) takes the visitor out of a dive
    if (explore < EXPLORE_MIN && want) want = null;

    if (instant) settleDive();
    else {
      // the dive flight: out of one body before into the next; one 'start' per new wish,
      // one 'end' when the camera lands on it
      if (want !== announced) {
        announced = want;
        queued.push({ type: 'dive', id: want, phase: 'start' });
      }
      if (state.dive.id !== want) {
        if (state.dive.id === null) {
          state.dive.id = want;
          state.dive.k = 0;
          resetZoom();
        } else {
          state.dive.k = Math.max(0, state.dive.k - h / (hatching() ? 0.35 : DIVE.outSeconds));
          if (state.dive.k === 0) {
            state.dive.id = want;
            resetZoom();
            if (!want) queued.push({ type: 'dive', id: null, phase: 'end' });
          }
        }
      } else if (want && state.dive.k < 1) {
        state.dive.k = Math.min(1, state.dive.k + h / DIVE.inSeconds);
        if (state.dive.k === 1) queued.push({ type: 'dive', id: want, phase: 'end' });
      }
      // zoom eases toward its target
      state.zoom += (zoomTarget - state.zoom) * (1 - Math.exp(-h / ZOOM.tau));
      if (Math.abs(zoomTarget - state.zoom) < 1e-4) state.zoom = zoomTarget;
    }

    // inertia after a release
    if (!dragging && (v.yaw || v.pitch)) {
      state.yaw += v.yaw * h;
      state.pitch = clamp(state.pitch + v.pitch * h, pitchLo, pitchHi);
      const decay = Math.exp(-h / ORBIT.tau);
      v.yaw *= decay;
      v.pitch *= decay;
      if (Math.hypot(v.yaw, v.pitch) < ORBIT.minSpeed) {
        v.yaw = 0;
        v.pitch = 0;
      }
    }

    // home: the visitor's orbit eases back while the keyframed camera rules (out of the
    // explore stretch) and while the hatch frames all seven
    if (explore < 0.02 || hatching()) {
      state.yaw = wrap(state.yaw);
      const k = instant ? 1 : 1 - Math.exp(-h / ORBIT.home);
      state.yaw -= state.yaw * k;
      state.pitch -= state.pitch * k;
      if (Math.abs(state.yaw) < 1e-3) state.yaw = 0;
      if (Math.abs(state.pitch) < 1e-3) state.pitch = 0;
      if (!dragging) {
        v.yaw = 0;
        v.pitch = 0;
      }
    } else if (Math.abs(state.yaw) > 3600) state.yaw = wrap(state.yaw);

    return queued.splice(0, queued.length);
  }

  /** Does the next frame need drawing for this (a coast, a flight, a zoom, the hatch)? */
  function moving() {
    if (hatching()) return true;
    if (v.yaw || v.pitch) return true;
    if (state.dive.id !== want) return true;
    if (want && state.dive.k < 1) return true;
    if (Math.abs(zoomTarget - state.zoom) > 1e-4) return true;
    if (explore < 0.02 && (state.yaw || state.pitch)) return true;
    return queued.length > 0;
  }

  return {
    state,
    orbit,
    orbitEnd,
    dive,
    zoom,
    hatch,
    step,
    moving,
    /** Where the visitor wants to be (the dive's target, or null). */
    get wanted() {
      return want;
    },
    get dragging() {
      return dragging;
    },
  };
}
