// The hatch (§19): the one clock for the ~6 s beat where every planet hatches like an egg
// into its constellation creature. Pure: the act, the planets, the creatures and the sound
// all read their values from here, so they stay in step.
//
//   0.0 - 0.6   the camera eases to a framing that shows all seven (hatchScene().frame)
//   0.4 - 3.1   three wobbles, each stronger; a crack tick on some of them
//   0.5 - 3.3   seams crack open and glow; the cracks rush to complete just before the flash
//   3.3         the flash: one white-violet frame-wide flash and a chime; glow peaks
//   3.3 - 4.6   the shells split and fly apart
//   3.5 - 5.7   star dust pours out and draws itself into the creature (Kun: 3.6 - 4.9)
//   4.7 - 5.85  Kun, whole for a moment, turns into Peng
//   6.0         everything at rest
//
// Bodies are staggered ~0.1 s each, inner planets first (by orbit), so the wobbles ripple
// outward from the sun; the flash and the split are one moment for all seven.

import { BODIES } from './bodies.js';

/** The hatch's length (s). The stage keeps its own copy (engine/stage.js); keep them equal. */
export const HATCH_SECONDS = 6;
/** The flash: the moment the shells break (s). */
export const HATCH_FLASH = 3.3;
/** Per-body stagger (s) by order out from the sun. */
const STAGGER = 0.1;
/** The three wobbles of the innermost body: start (s), length (s), amplitude (rad). */
const WOBBLES = Object.freeze([
  Object.freeze({ start: 0.42, dur: 0.46, amp: 0.07 }),
  Object.freeze({ start: 1.12, dur: 0.52, amp: 0.12 }),
  Object.freeze({ start: 1.86, dur: 0.62, amp: 0.19 }),
]);
/**
 * How much of the crack each wobble opens; the rest rushes in before the flash. The hatch is
 * watched with all seven in view (a dive closes when it starts), so each wobble has to show:
 * most of the network is open and lit by the third.
 */
const CRACK_STEPS = Object.freeze([0.12, 0.2, 0.24]);
const CRACK_RUSH = 1 - CRACK_STEPS.reduce((a, b) => a + b, 0);
/** Glow (linear HDR): the seams' light at full crack, and the peak at the flash. */
const GLOW = Object.freeze({ seams: 2.2, peak: 4.5, decay: 0.32, out: [4.3, 5.2] });
const SHELL = Object.freeze({ dur: 1.3 });
const FORM = Object.freeze({ start: 3.5, dur: 1.9, stagger: 0.05 });
/** Kun forms faster, so the fish is whole for a moment before it turns into the bird. */
const KUN_FORM = Object.freeze({ dur: 1.3 });
const MORPH = Object.freeze({ start: 4.6, dur: 1.15, stagger: 0.05 });
const FRAME = Object.freeze({ dur: 0.6 });
const FLASH = Object.freeze({ rise: 0.06, decay: 0.14, out: [3.75, 4.1] });
/** The body that turns into another creature (Kun -> Peng). */
const MORPH_INDEX = BODIES.findIndex(b => b.id === 'about');

/** Each body's place out from the sun (0 innermost), by index in BODIES. */
const RANK = Object.freeze(BODIES.map(b => [...BODIES].sort((x, y) => x.orbit - y.orbit).indexOf(b)));
/** A 0..1 seed per body for the planets' crack patterns, from its id (stable if the order changes). */
const SEEDS = Object.freeze(BODIES.map(b => {
  let h = 2166136261;
  for (const ch of b.id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return ((h >>> 0) % 100003) / 100003;
}));

/** @param {number} x */
const clamp01 = x => (x < 0 ? 0 : x > 1 ? 1 : x);
/** C1 smoothstep. @param {number} a @param {number} b @param {number} x */
function smooth(a, b, x) {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}
/** C2 smootherstep. @param {number} a @param {number} b @param {number} x */
function smoother(a, b, x) {
  const t = clamp01((x - a) / (b - a));
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/** @param {number} t */
function clockOf(t) {
  if (Number.isNaN(t)) return HATCH_SECONDS;
  return t < 0 ? -1 : t > HATCH_SECONDS ? HATCH_SECONDS : t;
}

/**
 * One wobble's angle: rock, rock back, rock (1.5 swings), easing in and out of rest.
 * @param {number} x 0..1 through the wobble
 */
const rock = x => (x <= 0 || x >= 1 ? 0 : Math.sin(3 * Math.PI * x) * Math.sin(Math.PI * x));

/** The middle of wobble k for a body of rank r, where it swings hardest (s). */
const wobbleMid = (/** @type {number} */ k, /** @type {number} */ r) => WOBBLES[k].start + STAGGER * r + WOBBLES[k].dur * 0.5;

/** @param {number} t @param {number} r */
function crackAt(t, r) {
  let c = 0;
  for (let k = 0; k < 3; k++) {
    const m = wobbleMid(k, r);
    c += CRACK_STEPS[k] * smooth(m - 0.05, m + 0.12 + 0.08 * k, t);
  }
  // the rush: accelerating into the flash
  const rush = smooth(2.75 + 0.03 * r, HATCH_FLASH, t);
  return Math.min(1, c + CRACK_RUSH * rush * rush);
}

/** Glow before the flash: the seams' light, throbbing with the wobbles. @param {number} t @param {number} r */
function seamsAt(t, r) {
  const c = crackAt(t, r);
  let throb = 0;
  for (let k = 0; k < 3; k++) {
    const d = (t - wobbleMid(k, r)) / 0.16;
    throb += ((0.3 * (k + 1)) / 3) * Math.exp(-d * d);
  }
  return GLOW.seams * c + throb * Math.min(1, c * 6);
}

/**
 * @typedef {{ wobble: number, crack: number, glow: number, shell: number, form: number, morph: number, seed: number }} HatchBody
 *   wobble: signed radians (three wobbles, each stronger); crack 0..1 (never decreases);
 *   glow: linear HDR >= 0 (rises with the cracks, peaks at the flash, then drops); shell 0..1
 *   (split and flown apart; never decreases); form 0..1 (the creature forming; never
 *   decreases); morph 0..1 (Kun -> Peng; 0 for the others; never decreases); seed: a stable
 *   0..1 per body
 */

/**
 * Body `index`'s hatch at `t` seconds since it began. t < 0 is before the hatch (all at rest,
 * nothing cracked); t >= HATCH_SECONDS (or NaN) is the end state: wobble 0, crack 1, glow 0,
 * shell 1, form 1, morph 1 for Kun. Allocation-free when `out` is given.
 * @param {number} t
 * @param {number} index 0..6, in BODIES order
 * @param {HatchBody} [out]
 * @returns {HatchBody}
 */
export function hatchAt(t, index, out = { wobble: 0, crack: 0, glow: 0, shell: 0, form: 0, morph: 0, seed: 0 }) {
  const i = Math.min(BODIES.length - 1, Math.max(0, Math.round(Number(index)) || 0));
  const r = RANK[i];
  const s = clockOf(t);
  out.seed = SEEDS[i];
  if (s < 0) {
    out.wobble = 0;
    out.crack = 0;
    out.glow = 0;
    out.shell = 0;
    out.form = 0;
    out.morph = 0;
    return out;
  }
  if (s >= HATCH_SECONDS) {
    out.wobble = 0;
    out.crack = 1;
    out.glow = 0;
    out.shell = 1;
    out.form = 1;
    out.morph = i === MORPH_INDEX ? 1 : 0;
    return out;
  }
  let w = 0;
  for (let k = 0; k < 3; k++) {
    const W = WOBBLES[k];
    w += W.amp * rock((s - W.start - STAGGER * r) / W.dur);
  }
  out.wobble = w;
  out.crack = crackAt(s, r);
  const F = HATCH_FLASH;
  if (s <= F) {
    // the seams' glow, then a swell into the flash's peak
    const pre = seamsAt(s, r);
    const swell = smooth(F - 0.32, F, s);
    out.glow = pre + (GLOW.peak - seamsAt(F, r)) * swell * swell;
  } else {
    out.glow = GLOW.peak * Math.exp(-(s - F) / GLOW.decay) * (1 - smooth(GLOW.out[0], GLOW.out[1], s));
  }
  const x = clamp01((s - F) / SHELL.dur);
  out.shell = 1 - (1 - x) * (1 - x) * (1 - x);
  const f0 = FORM.start + FORM.stagger * r;
  out.form = smooth(f0, f0 + (i === MORPH_INDEX ? KUN_FORM.dur : FORM.dur), s);
  if (i === MORPH_INDEX) {
    const m0 = MORPH.start + MORPH.stagger * r;
    out.morph = smoother(m0, m0 + MORPH.dur, s);
  } else out.morph = 0;
  return out;
}

/**
 * The whole frame's part: `frame` 0..1 eases the camera to a framing of all seven at the
 * start; `flash` 0..1 is the brief full-frame white-violet flash at the crack (the act adds
 * it in HDR). At and after HATCH_SECONDS: frame 1, flash 0.
 * @param {number} t
 * @param {{ frame: number, flash: number }} [out]
 */
export function hatchScene(t, out = { frame: 0, flash: 0 }) {
  const s = clockOf(t);
  if (s < 0) {
    out.frame = 0;
    out.flash = 0;
    return out;
  }
  out.frame = smoother(0, FRAME.dur, s);
  const F = HATCH_FLASH;
  if (s <= F) {
    const k = smooth(F - FLASH.rise, F, s);
    out.flash = k * k;
  } else out.flash = Math.exp(-(s - F) / FLASH.decay) * (1 - smooth(FLASH.out[0], FLASH.out[1], s));
  return out;
}

/**
 * Sound cues, in time order: a crack tick on some of the wobbles and one chime at the flash
 * (index -1: all of them). The ticks fall on the bodies' hardest swings and quicken (0.4 s,
 * 0.3 s, then 0.2 s apart) as the wobbles grow; 9 ticks, not 21.
 * @type {ReadonlyArray<Readonly<{ t: number, kind: 'tick' | 'chime', index: number }>>}
 */
export const HATCH_CUES = Object.freeze((() => {
  /** Which bodies (by rank out from the sun) tick on each wobble. */
  const ticks = [[1, 5], [0, 3, 6], [0, 2, 4, 6]];
  /** @type {{ t: number, kind: 'tick' | 'chime', index: number }[]} */
  const cues = [];
  ticks.forEach((ranks, k) => {
    for (const r of ranks) cues.push({ t: Math.round(wobbleMid(k, r) * 1000) / 1000, kind: 'tick', index: RANK.indexOf(r) });
  });
  cues.push({ t: HATCH_FLASH, kind: 'chime', index: -1 });
  cues.sort((a, b) => a.t - b.t);
  return cues.map(c => Object.freeze(c));
})());
