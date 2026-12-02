// The lo-fi beat's short sounds and noises, rendered from numbers: the kick, the snare,
// the rim, two closed hats and an open one, the keys' hammer thump, the vinyl loop (hiss
// and crackle, made a slice at a time), the room's impulse response, the soft-clip and
// warmth curves and the oscillator waves. Pure: it imports only score.js, touches no
// global and draws only from the seeded generator, so ambient.js (in the browser) and
// scripts/lofi-preview.mjs (in node) make exactly the same samples. Each sound starts at
// exactly zero and ends at exactly zero.
import { MUSIC_SEED, rngFor } from './score.js';

const TWO_PI = 2 * Math.PI;

/** @param {number} sampleRate */
function checkRate(sampleRate) {
  if (!Number.isFinite(sampleRate) || sampleRate < 8000 || sampleRate > 384000) throw new RangeError(`music: bad sample rate ${sampleRate}`);
  return sampleRate;
}

/** Smooth rise from 0 to 1 over x in [0, 1], zero slope at both ends: x^4 (5 - 4x). @param {number} x */
const onset = x => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * x * x * (5 - 4 * x));

/** Uniform white noise in [-1, 1). @param {() => number} rng @param {number} n */
function white(rng, n) {
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = rng() * 2 - 1;
  return out;
}

/** One-pole low-pass, in place. @param {Float64Array} x @param {number} sr @param {number} hz */
function lowpass1(x, sr, hz) {
  const a = 1 - Math.exp(-TWO_PI * hz / sr);
  let y = 0;
  for (let i = 0; i < x.length; i++) { y += a * (x[i] - y); x[i] = y; }
  return x;
}

/** One-pole high-pass (the input minus its one-pole low-pass), in place. @param {Float64Array} x @param {number} sr @param {number} hz */
function highpass1(x, sr, hz) {
  const a = 1 - Math.exp(-TWO_PI * hz / sr);
  let y = 0;
  for (let i = 0; i < x.length; i++) { y += a * (x[i] - y); x[i] -= y; }
  return x;
}

/**
 * Band-pass (audio EQ cookbook, constant 0 dB peak gain), in place.
 * @param {Float64Array} x @param {number} sr @param {number} hz @param {number} q
 */
function bandpass(x, sr, hz, q) {
  const w = TWO_PI * Math.min(hz, sr * 0.45) / sr;
  const alpha = Math.sin(w) / (2 * q);
  const a0 = 1 + alpha;
  const b0 = alpha / a0, b2 = -alpha / a0, a1 = -2 * Math.cos(w) / a0, a2 = (1 - alpha) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const y = b0 * x[i] + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = y;
    x[i] = y;
  }
  return x;
}

/** Largest absolute sample. @param {ArrayLike<number>} x */
function peakOf(x) {
  let p = 0;
  for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > p) p = a; }
  return p;
}

/** Scales `x` in place so its peak is `level`. @param {Float64Array} x @param {number} level */
function normalise(x, level = 1) {
  const p = peakOf(x);
  if (p > 0) for (let i = 0; i < x.length; i++) x[i] *= level / p;
  return x;
}

/**
 * The common finish: a raised-cosine fade to exact zero over the last `fade` seconds,
 * peak 1, Float32. The first sample is zero already (every sound rises with onset()).
 * @param {Float64Array} x @param {number} sr @param {number} fade
 */
function finish(x, sr, fade) {
  const nf = Math.min(x.length, Math.max(1, Math.round(fade * sr)));
  for (let i = 0; i < nf; i++) x[x.length - nf + i] *= 0.5 * (1 + Math.cos(Math.PI * (i + 1) / nf));
  normalise(x, 1);
  x[0] = 0;
  return Float32Array.from(x);
}

/** Every drum sound's length in seconds (what the voice budget counts). */
export const DRUM_SECONDS = Object.freeze({ kick: 0.4, snare: 0.36, rim: 0.09, hat: 0.1, open: 0.6, thump: 0.045 });

/** One-pole DC blocker (20 Hz), in place: the sound still starts at zero. @param {Float64Array} x @param {number} sr */
function dcBlock(x, sr) {
  const R = Math.exp(-TWO_PI * 20 / sr);
  let px = 0, py = 0;
  for (let i = 0; i < x.length; i++) { const y = x[i] - px + R * py; px = x[i]; py = y; x[i] = y; }
  return x;
}

/**
 * The kick: a sine falling from 205 Hz to 55 Hz (it spends its first 50 ms above 100 Hz,
 * the knock a laptop can play), saturated hardest at the strike so the knock has harmonics
 * and the tail stays round, with a short tail and a soft felt beater (dull noise under
 * 1.8 kHz, 6 ms) that a phone can play. A 2 ms rise and no click.
 * @param {number} sampleRate @param {number | string} [seed]
 */
export function kickSound(sampleRate, seed = MUSIC_SEED) {
  const sr = checkRate(sampleRate);
  const n = Math.round(DRUM_SECONDS.kick * sr);
  const x = new Float64Array(n);
  const drive = 3;
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const env = onset(t / 0.002) * (0.72 * Math.exp(-t / 0.07) + 0.28 * Math.exp(-t / 0.15));
    x[i] = Math.tanh(drive * env * Math.sin(phase)) / Math.tanh(drive);
    phase += TWO_PI * (55 + 175 * Math.exp(-t / 0.03)) / sr;
  }
  const beater = lowpass1(lowpass1(highpass1(white(rngFor(seed, 'lofi:kick'), n), sr, 350), sr, 2400), sr, 2400);
  for (let i = 0; i < n; i++) beater[i] *= onset(i / sr / 0.0015) * Math.exp(-i / sr / 0.007);
  normalise(beater, 0.4);
  for (let i = 0; i < n; i++) x[i] += beater[i];
  return finish(dcBlock(x, sr), sr, 0.04);
}

/**
 * The snare: a brushed, dusty one. Noise between 500 Hz and about 3.3 kHz rising over
 * 3.5 ms, with a soft tail of wires, over a drum tone that falls from 210 Hz to 185 Hz and
 * a shell mode near 330 Hz, which carry most of it.
 * @param {number} sampleRate @param {number | string} [seed]
 */
export function snareSound(sampleRate, seed = MUSIC_SEED) {
  const sr = checkRate(sampleRate);
  const n = Math.round(DRUM_SECONDS.snare * sr);
  const noise = lowpass1(lowpass1(highpass1(highpass1(white(rngFor(seed, 'lofi:snare'), n), sr, 500), sr, 500), sr, 3300), sr, 3300);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    noise[i] *= onset(t / 0.0035) * (0.65 * Math.exp(-t / 0.06) + 0.35 * Math.exp(-t / 0.16));
  }
  normalise(noise, 0.62);
  const tone = new Float64Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    tone[i] = Math.sin(phase) * onset(t / 0.003) * Math.exp(-t / 0.065);
    phase += TWO_PI * (185 + 25 * Math.exp(-t / 0.012)) / sr;
  }
  addMode(tone, sr, 0, 332, 0.35, 0.035, 0.003);
  normalise(tone, 0.75);
  for (let i = 0; i < n; i++) noise[i] += tone[i];
  return finish(dcBlock(noise, sr), sr, 0.05);
}

/**
 * Adds a decaying sine mode into `x`, rising smoothly over `rise` seconds.
 * @param {Float64Array | Float32Array} x @param {number} sr @param {number} at @param {number} hz @param {number} amp @param {number} tau @param {number} rise
 */
function addMode(x, sr, at, hz, amp, tau, rise) {
  const start = Math.round(at * sr);
  for (let i = start; i < x.length; i++) {
    const t = (i - start) / sr;
    const env = onset(t / rise) * Math.exp(-t / tau);
    if (env < 1e-7 && t > rise) break;
    x[i] += amp * env * Math.sin(TWO_PI * hz * t);
  }
}

/**
 * The rim (a cross-stick, for ghost notes): two short wooden modes and a breath of noise.
 * @param {number} sampleRate @param {number | string} [seed]
 */
export function rimSound(sampleRate, seed = MUSIC_SEED) {
  const sr = checkRate(sampleRate);
  const n = Math.round(DRUM_SECONDS.rim * sr);
  const x = new Float64Array(n);
  addMode(x, sr, 0, 1700, 1, 0.007, 0.001);
  addMode(x, sr, 0, 820, 0.6, 0.014, 0.001);
  const noise = bandpass(white(rngFor(seed, 'lofi:rim'), n), sr, 3000, 1);
  for (let i = 0; i < n; i++) noise[i] *= onset(i / sr / 0.0008) * Math.exp(-i / sr / 0.004);
  normalise(noise, 0.35);
  for (let i = 0; i < n; i++) x[i] += noise[i];
  return finish(x, sr, 0.02);
}

/**
 * A hat: white noise above 2.5 kHz (two one-pole high-passes), softened above 6 kHz, so the
 * master's warm low-pass leaves a dull, quiet "tss". Closed: 22 ms; open: 170 ms.
 * @param {number} sampleRate @param {number | string} seed @param {string} key @param {number} tau @param {number} seconds
 */
function hatSound(sampleRate, seed, key, tau, seconds) {
  const sr = checkRate(sampleRate);
  const n = Math.round(seconds * sr);
  const x = lowpass1(highpass1(highpass1(white(rngFor(seed, key), n), sr, 2500), sr, 2500), sr, Math.min(6000, sr * 0.4));
  for (let i = 0; i < n; i++) x[i] *= onset(i / sr / 0.0008) * Math.exp(-i / sr / tau);
  return finish(x, sr, Math.min(0.03, seconds / 3));
}

/** @param {number} sampleRate @param {number | string} [seed] @param {number} [variant] 0 or 1 */
export const closedHatSound = (sampleRate, seed = MUSIC_SEED, variant = 0) => hatSound(sampleRate, seed, `lofi:hat:${variant}`, 0.022, DRUM_SECONDS.hat);
/** @param {number} sampleRate @param {number | string} [seed] */
export const openHatSound = (sampleRate, seed = MUSIC_SEED) => hatSound(sampleRate, seed, 'lofi:open', 0.17, DRUM_SECONDS.open);

/**
 * The keys' hammer: 45 ms of dark noise (two poles at 900 Hz) over a 140 Hz knock, rising
 * in 0.6 ms. Played a little faster for higher notes (ambient.js, score.js keysPlans).
 * @param {number} sampleRate @param {number | string} [seed]
 */
export function thumpSound(sampleRate, seed = MUSIC_SEED) {
  const sr = checkRate(sampleRate);
  const n = Math.round(DRUM_SECONDS.thump * sr);
  const x = lowpass1(lowpass1(white(rngFor(seed, 'lofi:thump'), n), sr, 900), sr, 900);
  normalise(x, 1);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    x[i] = (x[i] + 0.6 * Math.sin(TWO_PI * 140 * t)) * onset(t / 0.0006) * Math.exp(-t / 0.007);
  }
  return finish(x, sr, 0.01);
}

/** The vinyl loop's length (seconds): long enough that its crackle never reads as a pattern. */
export const VINYL_SECONDS = 8;
/** The hiss's RMS in the vinyl buffer; the crackle's ticks peak at about 1 to 5 over it. */
export const VINYL_HISS = 0.25;
/** The vinyl is rendered in slices of this many seconds, one task each (ambient.js), so no task blocks long. */
const VINYL_SLICE_S = 0.5;

/**
 * The record, made a slice at a time: a generator that yields after each slice of work
 * and returns [left, right]. Two channels of soft hiss (700 Hz to 4.5 kHz) at RMS
 * VINYL_HISS, whose filters start in the state the loop ends in (warmed up on its last
 * 50 ms), so the seam is invisible, with sparse crackle on top (about three small ticks a
 * second in each channel, some in both) and now and then a duller pop. ambient.js loops it
 * under everything at a low level.
 * @param {number} sampleRate @param {number | string} [seed]
 * @returns {Generator<void, Float32Array[], void>}
 */
export function* vinylSteps(sampleRate, seed = MUSIC_SEED) {
  const sr = checkRate(sampleRate);
  const n = Math.round(VINYL_SECONDS * sr);
  const slice = Math.round(VINYL_SLICE_S * sr);
  const shared = rngFor(seed, 'lofi:vinyl:shared');
  /** @type {[number, number, number, number][]} [time, amplitude, hz, tau] in both channels */
  const both = [];
  for (let t = 0.05 + shared() * 0.3; t < VINYL_SECONDS - 0.02; t += 0.2 + shared() * 1.4) both.push([t, (shared() < 0.5 ? -1 : 1) * (1 + 4 * shared() ** 2), 1500 + 2500 * shared(), 0.00015 + 0.00025 * shared()]);
  const aLow = 1 - Math.exp(-TWO_PI * 4500 / sr), aHigh = 1 - Math.exp(-TWO_PI * 700 / sr);
  const warm = Math.min(n, Math.round(0.05 * sr));
  /** @type {Float32Array[]} */
  const channels = [];
  for (const channel of [0, 1]) {
    const rng = rngFor(seed, `lofi:vinyl:${channel}`);
    const out = new Float32Array(n);
    for (let a = 0; a < n; a += slice) {
      for (let i = a; i < Math.min(n, a + slice); i++) out[i] = rng() * 2 - 1;
      yield;
    }
    // Hiss, in place: the two filters warm up on the loop's tail, then run over the whole loop.
    let low = 0, high = 0, energy = 0;
    for (let i = n - warm; i < n; i++) { low += aLow * (out[i] - low); high += aHigh * (low - high); }
    for (let a = 0; a < n; a += slice) {
      for (let i = a; i < Math.min(n, a + slice); i++) {
        low += aLow * (out[i] - low);
        high += aHigh * (low - high);
        out[i] = low - high;
        energy += out[i] * out[i];
      }
      yield;
    }
    const scale = VINYL_HISS / Math.sqrt(energy / n);
    for (let i = 0; i < n; i++) out[i] *= scale;
    yield;
    // Crackle: short damped ticks, and a few duller pops.
    /** @type {[number, number, number, number][]} */
    const ticks = [...both];
    for (let t = rng() * 0.3; t < VINYL_SECONDS - 0.02; t += 0.05 + rng() * 0.6) ticks.push([t, (rng() < 0.5 ? -1 : 1) * (1 + 4 * rng() ** 2), 1500 + 2500 * rng(), 0.00015 + 0.00025 * rng()]);
    for (let t = 0.5 + rng() * 2; t < VINYL_SECONDS - 0.02; t += 2 + rng() * 4) ticks.push([t, (rng() < 0.5 ? -1 : 1) * (3 + 4 * rng()), 400 + 500 * rng(), 0.001 + 0.001 * rng()]);
    for (const [at, amp, hz, tau] of ticks) addMode(out, sr, at, hz, amp, tau, Math.min(tau, 0.0004));
    channels.push(out);
    yield;
  }
  return channels;
}

/** The whole record at once (node and the tests). @param {number} sampleRate @param {number | string} [seed] */
export const vinylSound = (sampleRate, seed = MUSIC_SEED) => runSteps(vinylSteps(sampleRate, seed));

/** Runs a render generator to its end. @template T @param {Generator<void, T, void>} job @returns {T} */
function runSteps(job) {
  for (;;) {
    const step = job.next();
    if (step.done) return step.value;
  }
}

/** The room's impulse response: its length, pre-delay, decay and how it darkens. */
export const ROOM = Object.freeze({ seconds: 1, preDelay: 0.006, decay: 0.8, brightHz: 5000, darkHz: 1200 });

/**
 * A small room: early reflections, then two channels (decorrelated) of noise through a
 * one-pole low-pass that darkens from 5 kHz to 1.2 kHz as it falls 60 dB in 0.8 s. It ends
 * on a 0.15 s fade to exact zero. Its energy is 48000 / sampleRate, so it gives the same
 * gain in Hz at any rate (unit energy at 48 kHz).
 * @param {number} sampleRate @param {number | string} [seed]
 * @returns {Float32Array[]} [left, right]
 */
export function roomSound(sampleRate, seed = MUSIC_SEED) {
  const sr = checkRate(sampleRate);
  const { seconds, preDelay, decay, brightHz, darkHz } = ROOM;
  const n = Math.round(seconds * sr);
  const start = Math.round(preDelay * sr);
  const tau = decay / Math.log(1000);
  const fall = Math.round(0.15 * sr);
  return [0, 1].map(channel => {
    const rng = rngFor(seed, `lofi:room:${channel}`);
    const x = new Float64Array(n);
    let y = 0, a = 0;
    for (let i = start; i < n; i++) {
      const t = (i - start) / sr;
      if ((i - start) % 32 === 0) a = 1 - Math.exp(-TWO_PI * brightHz * (darkHz / brightHz) ** Math.min(1, t / decay) / sr);
      y += a * (rng() * 2 - 1 - y);
      let g = Math.exp(-t / tau) * onset(t / 0.004);
      if (n - i <= fall) g *= 0.5 - 0.5 * Math.cos(Math.PI * (n - 1 - i) / fall);
      x[i] = y * g;
    }
    // Early reflections: walls a few metres away, different in each ear.
    for (const [ms, amp] of [[9, 0.5], [13, 0.42], [17, 0.35], [23, 0.3], [29, 0.25], [37, 0.2]]) {
      const i = Math.round((ms + channel * 1.7 + rng() * 2) * sr / 1000);
      if (i < n) x[i] += (rng() < 0.5 ? -1 : 1) * amp * 0.35;
    }
    x[n - 1] = 0;
    let energy = 0;
    for (let i = 0; i < n; i++) energy += x[i] * x[i];
    const g = energy > 0 ? Math.sqrt(48000 / sr / energy) : 0;
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = x[i] * g;
    return out;
  });
}

/**
 * A WaveShaper curve over inputs -1..1: y = tanh(drive x) / drive. Unity gain for small
 * signals, rounding the peaks, and never above tanh(drive) / drive (the master's, drive 2:
 * 0.482, -6.3 dBFS). WebAudio holds inputs beyond +-1 at the ends.
 * @param {number} drive @param {number} [n]
 */
export function softClip(drive, n = 2049) {
  if (!(drive > 0) || !(n >= 3)) throw new RangeError('music: bad soft clip');
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (2 * i) / (n - 1) - 1;
    out[i] = Math.tanh(drive * x) / drive;
  }
  return out;
}

/**
 * A WaveShaper curve over inputs -1..1: y = x + amount x^2, the keys' suitcase preamp. It
 * is monotone (for amount up to 0.5), passes zero through zero and adds even harmonics in
 * proportion to the level (the 2nd about 20 log10(amount A / 2) dB under a sine of peak A);
 * the DC it makes follows the notes' envelopes and the master's high-pass takes it out.
 * @param {number} amount @param {number} [n]
 */
export function warmCurve(amount, n = 2049) {
  if (!(amount >= 0 && amount <= 0.5) || !(n >= 3) || n % 2 === 0) throw new RangeError('music: bad warm curve');
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (2 * i) / (n - 1) - 1;
    out[i] = x + amount * x * x;
  }
  return out;
}

/** The FM modulator: a cosine, so the carrier's phase is a sine and the 1:1 pair adds no DC. */
export const COSINE_WAVE = Object.freeze({ real: Object.freeze([0, 1]), imag: Object.freeze([0, 0]) });
/**
 * The bass: a round, finger-played tone, a sine with a softened saw's harmonics (2nd at
 * -6 dB, 3rd at -10, then falling), so its line is heard in the 150 to 600 Hz a laptop and
 * a phone can play, not only in its 73 to 123 Hz fundamentals.
 */
export const BASS_WAVE = Object.freeze({ real: Object.freeze([0, 0, 0, 0, 0, 0, 0, 0, 0]), imag: Object.freeze([0, 0.85, 0.5, 0.36, 0.24, 0.15, 0.1, 0.065, 0.04]) });

/** Every buffer the player renders, most needed first (the keys' thump plays from the first bar). */
export const SOUND_NAMES = Object.freeze(['thump', 'kick', 'snare', 'hat0', 'hat1', 'rim', 'open', 'room', 'vinyl']);

/**
 * One named buffer's channels, made a slice at a time: a generator that yields between
 * slices of work (only the vinyl has more than one) and returns the channels.
 * @param {string} name one of SOUND_NAMES @param {number} sampleRate @param {number | string} [seed]
 * @returns {Generator<void, Float32Array[], void>}
 */
export function* soundSteps(name, sampleRate, seed = MUSIC_SEED) {
  switch (name) {
    case 'thump': return [thumpSound(sampleRate, seed)];
    case 'kick': return [kickSound(sampleRate, seed)];
    case 'snare': return [snareSound(sampleRate, seed)];
    case 'rim': return [rimSound(sampleRate, seed)];
    case 'hat0': return [closedHatSound(sampleRate, seed, 0)];
    case 'hat1': return [closedHatSound(sampleRate, seed, 1)];
    case 'open': return [openHatSound(sampleRate, seed)];
    case 'room': return roomSound(sampleRate, seed);
    case 'vinyl': return yield* vinylSteps(sampleRate, seed);
    default: throw new RangeError(`music: no sound ${name}`);
  }
}

/**
 * One named buffer's channels, all at once.
 * @param {string} name one of SOUND_NAMES @param {number} sampleRate @param {number | string} [seed]
 * @returns {Float32Array[]}
 */
export const renderSound = (name, sampleRate, seed = MUSIC_SEED) => runSteps(soundSteps(name, sampleRate, seed));

/** The buffer a drum event plays. @param {{ part: string, variant: number }} ev */
export const soundOf = ev => (ev.part === 'hat' ? `hat${ev.variant ? 1 : 0}` : ev.part);
