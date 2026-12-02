// The ambient music, as data: its tuning, the four chords and how they are voiced, the
// bell walk, the mix, the reverb's impulse response and the level budget.
// Pure: no imports, no globals, no Math.random, so plain node can check every note.
// ambient.js plays it with WebAudio; tests/music.test.mjs checks it.
//
// The piece: D major, four chords of 16 s each (Dmaj9, Bm11, Gmaj9, A6/9), voiced so the
// tones two chords share keep sounding across the change. A soft pad (a sine and a quiet
// triangle per tone, 3 cents apart, under a gentle low-pass), a very quiet sub on each
// root, and every 3 to 8 s one bell from the D major pentatonic, chosen by a seeded random
// walk that prefers steps. At a change, a tone that leaves next to one that arrives (a
// step, a third or a fourth away) fades quickly, so the two never beat at equal level.
// Everything is tuned to the hover notes' D5 in just intonation, so a hover note (the
// engine's, or the app's own without WebGL, useSound.js) lands on a pitch of the piece.

// ---- tuning ---------------------------------------------------------------------------

/** D5 in Hz: the hover notes' root (engine/audio/tuning.js; the test holds the two equal). */
export const D5 = 587.33;
/** Just ratios over D for the seven notes of D major. The hover pentatonic is D E F# A B. */
export const RATIOS = Object.freeze({ D: 1, E: 9 / 8, 'F#': 5 / 4, G: 4 / 3, A: 3 / 2, B: 5 / 3, 'C#': 15 / 8 });
/** The D major pentatonic: the hover notes' scale, and the only notes the bells play. */
export const PENTATONIC = Object.freeze(['D', 'E', 'F#', 'A', 'B']);

/**
 * 'F#4' -> ['F#', 4]. Only the seven notes of D major exist here.
 * @param {string} name
 * @returns {[string, number]}
 */
export function parseNote(name) {
  const m = /^([A-G]#?)(\d)$/.exec(String(name));
  if (!m || !Object.hasOwn(RATIOS, m[1])) throw new RangeError(`music: not a note of D major: ${name}`);
  return [m[1], Number(m[2])];
}

/**
 * A note's frequency: D4 (D5 / 2) times a power of two times its just ratio. Octave
 * numbers are scientific, so C# sits below D in its octave (C#5 = D4 * 15/8).
 * @param {string} name
 */
export function noteHz(name) {
  const [pc, octave] = parseNote(name);
  return (D5 / 2) * 2 ** (octave - 4 - (pc === 'C#' ? 1 : 0)) * RATIOS[pc];
}

/** @param {string} name */
export const pitchClass = name => parseNote(name)[0];

// ---- seeded randomness ----------------------------------------------------------------
// The engine's generator (engine/core/rng.js: sfc32 seeded by cyrb128), repeated here
// because the app may not import the engine. tests/music.test.mjs holds the two equal.

/** @param {number} a @param {number} b @param {number} c @param {number} d */
function sfc32(a, b, c, d) {
  a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
  return function next() {
    const t = (((a + b) >>> 0) + d) >>> 0;
    d = (d + 1) >>> 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) >>> 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) >>> 0;
    return t / 4294967296;
  };
}

/** @param {string} text @returns {[number, number, number, number]} */
function hash128(text) {
  let h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762;
  for (let i = 0; i < text.length; i++) {
    const k = text.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4; h2 ^= h1; h3 ^= h1; h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

/**
 * One named stream of one seed; the same as the engine's rngFor(seed, key).
 * @param {number | string} seed @param {string} key
 * @returns {() => number} uniform floats in [0, 1)
 */
export function rngFor(seed, key) {
  const next = sfc32(...hash128(`${seed}\u0000${key}`));
  for (let i = 0; i < 12; i++) next();
  return next;
}

/** The seed of every draw in the piece (the bell walk, the reverb's and the air's noise). */
export const MUSIC_SEED = 'home-music';

// ---- harmony --------------------------------------------------------------------------

/** Seconds per chord. The four chords cycle every 64 s. */
export const CHORD_S = 16;
/**
 * A tone held across chords is struck afresh after this many chords, so every tone is a
 * finite event the scheduler can pick up again on a resume. F#4 is in all four chords, so
 * it is the one tone this happens to. The new copy rises over exactly the time the old one
 * falls, and ambient.js starts both on a whole cycle of the song clock, so the two are in
 * phase and sum to a steady tone: the restrike is not heard.
 */
export const MAX_HOLD_CHORDS = 3;

/**
 * @typedef {Readonly<{ name: string, pad: readonly string[], sub: string, bells: readonly string[] }>} Chord
 *   pad: the voicing, low to high; sub: the root an octave under the pad's lowest tone;
 *   bells: the pentatonic pitch classes a bell may play over it.
 */

/** @type {readonly Chord[]} */
export const CHORDS = Object.freeze([
  // D3 A3 C#4 E4 F#4: root, fifth, major seventh, ninth, third.
  { name: 'Dmaj9', pad: ['D3', 'A3', 'C#4', 'E4', 'F#4'], sub: 'D2', bells: [...PENTATONIC] },
  // A3, E4 and F#4 hold; C#4 steps up to D4; the bass falls a third.
  { name: 'Bm11', pad: ['B2', 'A3', 'D4', 'E4', 'F#4'], sub: 'B1', bells: [...PENTATONIC] },
  // A3, D4 and F#4 hold; E4 settles on B3.
  { name: 'Gmaj9', pad: ['G2', 'A3', 'B3', 'D4', 'F#4'], sub: 'G1', bells: [...PENTATONIC] },
  // B3 and F#4 hold; D4 steps down to C#4; E4 comes back. No D bell over its C#.
  { name: 'A6/9', pad: ['A2', 'B3', 'C#4', 'E4', 'F#4'], sub: 'A1', bells: ['E', 'F#', 'A', 'B'] },
].map(chord => Object.freeze({ ...chord, pad: Object.freeze(chord.pad), bells: Object.freeze(chord.bells) })));

/** @param {number} k chord index from the start of the piece */
export const chordOf = k => CHORDS[((k % CHORDS.length) + CHORDS.length) % CHORDS.length];

/**
 * The chord sounding at song time t (seconds).
 * @param {number} t
 */
export function chordAt(t) {
  const index = Math.max(0, Math.floor(t / CHORD_S));
  return { index, chord: chordOf(index), start: index * CHORD_S, end: (index + 1) * CHORD_S };
}

// ---- the mix --------------------------------------------------------------------------

/** @param {number} db */
export const dbToGain = db => 10 ** (db / 20);
/** @param {number} gain */
export const gainToDb = gain => 20 * Math.log10(gain);
/** A second-order low-pass with this Q (dB, as WebAudio reads it) is Butterworth: no peak above 0 dB. */
const BUTTERWORTH_Q_DB = 20 * Math.log10(Math.SQRT1_2);

/**
 * Levels in dB, times in seconds. Each pad tone and each bell peaks at its level before the
 * master; the master sets where the whole piece sits (see levelBudget).
 */
export const MIX = Object.freeze({
  // release: the long tail of a tone that leaves on its own, and the crossfade of a tone
  // struck afresh over itself; stepRelease: a tone that leaves next to an arriving one.
  pad: Object.freeze({ db: -33, triangle: 0.22, detuneCents: 3, attack: 4, release: 6, stepRelease: 2, reverbDb: -12 }),
  // Each sub leaves as the next root arrives a step, a third or a fourth away: short.
  sub: Object.freeze({ db: -34, attack: 4, release: 2 }),
  bell: Object.freeze({
    db: -28, attack: 0.012, length: 7, floorDb: -60,
    // FM shimmer: a modulator an octave up plus 0.7 Hz, its index fading over the first 2.4 s.
    fmRatio: 2, fmBeatHz: 0.7, fmIndex: 0.8, fmLength: 2.4,
    delayDb: -9, reverbDb: -10,
  }),
  // A fixed low-pass well above the pad's fundamentals (98 to 367 Hz): it only softens the
  // triangles' upper harmonics.
  filter: Object.freeze({ hz: 1000, qDb: BUTTERWORTH_Q_DB }),
  delay: Object.freeze({ seconds: 0.45, feedback: 0.35, toneHz: 2400, toneQDb: BUTTERWORTH_Q_DB, reverbDb: -12 }),
  reverb: Object.freeze({ seconds: 3, preDelay: 0.018, brightHz: 6500, darkHz: 1400 }),
  // -10 dB: the music sits several dB under a hover note on equal 400 ms windows
  // (tests/music.test.mjs measures both).
  master: Object.freeze({ db: -10, fadeIn: 3, fadeOut: 1.5 }),
  // Gentle: 2:1 above -24 dBFS, which only the loudest moments reach. Hard knee, so the
  // automatic makeup gain is exact and the trim after it takes it back out.
  compressor: Object.freeze({ threshold: -24, knee: 0, ratio: 2, attack: 0.03, release: 0.4 }),
});

/** The piece's peak never goes above this (dBFS), by the budget below. */
export const PEAK_LIMIT_DB = -12;

/**
 * Gain bounds of the generated impulse response at the frequencies the piece plays
 * (pieceFrequencies): `peak` bounds |H(f)| (a tone's wet amplitude over its dry one),
 * `power` bounds the mean |H(f)|^2. tests/music.test.mjs measures both at 44.1 and 48 kHz.
 */
export const REVERB_BOUND = Object.freeze({ peak: 4, power: 3.5 });

/**
 * WebAudio's compressor adds makeup gain of (1 / curve(1))^0.6. With a hard knee that is
 * 0.6 * -threshold * (1 - 1 / ratio) dB (as in engine/audio/player.js).
 * @param {{ threshold: number, ratio: number }} compressor
 */
export const compressorMakeupDb = ({ threshold, ratio }) => 0.6 * -threshold * (1 - 1 / ratio);

/** Every linear gain the player sets. */
export function mixGains() {
  return Object.freeze({
    pad: dbToGain(MIX.pad.db),
    padReverb: dbToGain(MIX.pad.reverbDb),
    sub: dbToGain(MIX.sub.db),
    bell: dbToGain(MIX.bell.db),
    bellDelay: dbToGain(MIX.bell.delayDb),
    bellReverb: dbToGain(MIX.bell.reverbDb),
    delayReverb: dbToGain(MIX.delay.reverbDb),
    master: dbToGain(MIX.master.db),
    trim: dbToGain(-compressorMakeupDb(MIX.compressor)),
  });
}

// ---- events ---------------------------------------------------------------------------

/**
 * @typedef {{ part: 'pad' | 'sub', note: string, hz: number, start: number, end: number, attack: number, release: number, level: number }} ToneEvent
 *   Song time in seconds: the tone rises over `attack` from `start`, holds to `end`, then
 *   falls to silence over `release`.
 * @typedef {{ part: 'bell', n: number, note: string, hz: number, time: number, velocity: number }} BellEvent
 * @typedef {[number, number, ('linear' | 'exp')?][]} Plan
 *   Gain breakpoints [time, value, how the ramp into it runs]. The first is always value 0.
 */

/** @param {string} note @param {number} k */
const inChord = (note, k) => k >= 0 && chordOf(k).pad.includes(note);
/** Notes in every chord: their run starts at chord 0. */
const EVERYWHERE = new Set(CHORDS[0].pad.filter(note => CHORDS.every(chord => chord.pad.includes(note))));

/** First chord of the unbroken run of chords up to k that all contain `note`. @param {string} note @param {number} k */
function runStart(note, k) {
  if (EVERYWHERE.has(note)) return 0;
  let r = k;
  while (r > 0 && inChord(note, r - 1)) r--;
  return r;
}

/** @param {number} k */
function checkChord(k) {
  if (!Number.isInteger(k) || k < 0) throw new RangeError(`music: bad chord index ${k}`);
  return k;
}

/**
 * Two tones this close (a step, a third or a fourth, either way) sit in one critical band
 * in the pad's register: sounding together at nearly equal level, they beat (6 to 25 Hz).
 */
export const NEAR_RATIO = 4 / 3;
/** @param {string} a @param {string} b */
export const nearNotes = (a, b) => {
  const r = noteHz(a) / noteHz(b);
  return Math.max(r, 1 / r) <= NEAR_RATIO * (1 + 1e-9);
};
/** The pad notes that arrive at chord k: in it, not in the chord before. @param {number} k */
const arriving = k => chordOf(k).pad.filter(note => !inChord(note, k - 1));

/**
 * The pad and sub tones that begin at chord k. A tone already sounding from the chord
 * before is not struck again (it holds), unless it has held MAX_HOLD_CHORDS chords: then
 * it is struck afresh and rises over MIX.pad.release, the time its old copy takes to fall.
 * A tone that leaves where a tone near it arrives falls over MIX.pad.stepRelease; any other
 * falls over MIX.pad.release.
 * @param {number} k
 * @returns {ToneEvent[]}
 */
export function tonesAt(k) {
  checkChord(k);
  /** @type {ToneEvent[]} */
  const out = [];
  for (const note of chordOf(k).pad) {
    const first = runStart(note, k);
    if ((k - first) % MAX_HOLD_CHORDS !== 0) continue;
    let e = k + 1;
    while (e - k < MAX_HOLD_CHORDS && inChord(note, e)) e++;
    const attack = k > first ? MIX.pad.release : MIX.pad.attack;
    const release = !inChord(note, e) && arriving(e).some(other => nearNotes(note, other)) ? MIX.pad.stepRelease : MIX.pad.release;
    out.push({ part: 'pad', note, hz: noteHz(note), start: k * CHORD_S, end: e * CHORD_S, attack, release, level: 1 });
  }
  const sub = chordOf(k).sub;
  out.push({ part: 'sub', note: sub, hz: noteHz(sub), start: k * CHORD_S, end: (k + 1) * CHORD_S, attack: MIX.sub.attack, release: MIX.sub.release, level: 1 });
  return out;
}

/** The bell register, low to high: A4 to D6. */
export const BELL_NOTES = Object.freeze(['A4', 'B4', 'D5', 'E5', 'F#5', 'A5', 'B5', 'D6']);
/** Bells are this far apart, at least and at most (seconds). */
export const BELL_GAP_S = Object.freeze([3, 8]);
/** The first bell comes this long after the start, at the earliest (seconds). */
export const FIRST_BELL_S = 2.5;
/** In the last seconds of a chord a bell must also suit the next chord, since it rings on into it. */
const BELL_OVERHANG_S = 3;

/**
 * The bells, one after another, from a seeded random walk over BELL_NOTES: mostly a step
 * of one or two, sometimes a leap of three or a repeat, never one note three times in a
 * row, and only notes that suit the chord under them. Gaps are 3 to 8 s (most near 5.5).
 * @param {number | string} [seed]
 * @returns {{ next(): BellEvent }}
 */
export function bellStream(seed = MUSIC_SEED) {
  const rng = rngFor(seed, 'music:bells');
  const top = BELL_NOTES.length - 1;
  let time = FIRST_BELL_S + 2 * rng();
  let at = 4;
  let dir = rng() < 0.5 ? -1 : 1;
  let last = -1;
  let run = 0;
  let n = 0;
  return {
    next() {
      const chord = chordAt(time);
      let allowed = chord.chord.bells;
      if (chord.end - time < BELL_OVERHANG_S) allowed = allowed.filter(pc => chordOf(chord.index + 1).bells.includes(pc));
      let target = at;
      if (n > 0) {
        const r = rng();
        const step = r < 0.5 ? 1 : r < 0.8 ? 2 : r < 0.92 ? 0 : 3;
        if (rng() < 0.35) dir = -dir;
        if (at <= 1) dir = 1;
        else if (at >= top - 1) dir = -1;
        target = Math.min(top, Math.max(0, at + dir * step));
      }
      // The nearest allowed note to the target, ties broken in the walk's direction.
      let pick = -1;
      for (let d = 0; d <= top && pick < 0; d++) {
        for (const i of [target + dir * d, target - dir * d]) {
          if (i < 0 || i > top) continue;
          if (!allowed.includes(pitchClass(BELL_NOTES[i]))) continue;
          if (i === last && run >= 2) continue;
          pick = i;
          break;
        }
      }
      if (pick === last) run++;
      else { last = pick; run = 1; }
      at = pick;
      const note = BELL_NOTES[pick];
      const event = /** @type {BellEvent} */ ({ part: 'bell', n: n++, note, hz: noteHz(note), time, velocity: 0.72 + 0.28 * rng() });
      time += BELL_GAP_S[0] + (BELL_GAP_S[1] - BELL_GAP_S[0]) * (rng() + rng()) / 2;
      return event;
    },
  };
}

/**
 * Everything that sounds in song time [from, to): the chords, the pad and sub tones that
 * overlap it (with their tails), and the bells that start in it. The same seed always
 * gives the same piece, and a window gives what the whole piece has there.
 * @param {number} from @param {number} to @param {number | string} [seed]
 */
export function schedule(from, to, seed = MUSIC_SEED) {
  if (!(Number.isFinite(from) && Number.isFinite(to) && from >= 0 && to >= from)) throw new RangeError(`music: bad range ${from}..${to}`);
  const chords = [];
  for (let k = Math.floor(from / CHORD_S); k * CHORD_S < to; k++) chords.push({ index: k, name: chordOf(k).name, start: k * CHORD_S, end: (k + 1) * CHORD_S });
  /** @type {ToneEvent[]} */
  const tones = [];
  for (let k = Math.max(0, Math.floor(from / CHORD_S) - MAX_HOLD_CHORDS); k * CHORD_S < to; k++) {
    for (const tone of tonesAt(k)) if (tone.end + tone.release > from) tones.push(tone);
  }
  /** @type {BellEvent[]} */
  const bells = [];
  const stream = bellStream(seed);
  for (let bell = stream.next(); bell.time < to; bell = stream.next()) if (bell.time >= from) bells.push(bell);
  return { chords, pad: tones.filter(t => t.part === 'pad'), sub: tones.filter(t => t.part === 'sub'), bells };
}

// ---- envelopes ------------------------------------------------------------------------

/** When a tone is picked up part-way (a resume, a late scheduler tick), it fades in over this (s). */
export const JOIN_S = 1;

/**
 * A tone's gain breakpoints from song time `at` on: linear ramps only, from 0 and back to
 * 0, so the gain never jumps. A tone joined after its start fades in over JOIN_S. Null
 * once the tone has begun to fall (it is not struck again).
 * @param {ToneEvent} tone @param {number} [at]
 * @returns {Plan | null}
 */
export function tonePlan(tone, at = tone.start) {
  const { start, end, attack, release, level } = tone;
  if (!(at < end)) return null;
  if (at <= start) return [[start, 0], [start + attack, level], [end, level], [end + release, 0]];
  const peak = Math.min(end, Math.max(start + attack, at + JOIN_S));
  return peak < end ? [[at, 0], [peak, level], [end, level], [end + release, 0]] : [[at, 0], [peak, level], [end + release, 0]];
}

/**
 * A bell's gain breakpoints, starting at song time `at` (its own time unless it is late):
 * a 12 ms rise, an exponential fall to -60 dB, then a short linear close to exact zero.
 * @param {BellEvent} bell @param {number} [at]
 * @returns {Plan}
 */
export function bellPlan(bell, at = bell.time) {
  const { attack, length, floorDb } = MIX.bell;
  return [[at, 0], [at + attack, bell.velocity], [at + length - 0.25, bell.velocity * dbToGain(floorDb), 'exp'], [at + length, 0]];
}

/**
 * The bell's FM depth (Hz of deviation): up with the strike, then fading, so the shimmer
 * is in the attack and the tail is a plain sine.
 * @param {BellEvent} bell @param {number} [at]
 * @returns {Plan}
 */
export function bellFmPlan(bell, at = bell.time) {
  const { attack, fmRatio, fmBeatHz, fmIndex, fmLength } = MIX.bell;
  const depth = fmIndex * (bell.hz * fmRatio + fmBeatHz);
  return [[at, 0], [at + attack, depth], [at + fmLength - 0.2, depth * 0.01, 'exp'], [at + fmLength, 0]];
}

/**
 * The value of a plan at time t, as WebAudio would ramp it.
 * @param {Plan | null} plan @param {number} t
 */
export function planValue(plan, t) {
  if (!plan || !plan.length || t <= plan[0][0]) return plan?.length ? plan[0][1] : 0;
  for (let i = 1; i < plan.length; i++) {
    const [t1, v1, kind] = plan[i];
    if (t > t1) continue;
    const [t0, v0] = plan[i - 1];
    const f = t1 > t0 ? (t - t0) / (t1 - t0) : 1;
    return kind === 'exp' && v0 > 0 && v1 > 0 ? v0 * (v1 / v0) ** f : v0 + (v1 - v0) * f;
  }
  return plan[plan.length - 1][1];
}

// ---- generated buffers ----------------------------------------------------------------

/** @param {number} sampleRate */
function checkRate(sampleRate) {
  if (!Number.isFinite(sampleRate) || sampleRate < 8000 || sampleRate > 384000) throw new RangeError(`music: bad sample rate ${sampleRate}`);
  return sampleRate;
}

/** 20 Hz DC blocker, in place. @param {Float64Array} x @param {number} sr */
function dcBlock(x, sr) {
  const R = Math.exp(-2 * Math.PI * 20 / sr);
  let px = 0, py = 0;
  for (let i = 0; i < x.length; i++) { const y = x[i] - px + R * py; px = x[i]; py = y; x[i] = y; }
  return x;
}

/** The reverb's low-pass moves slowly, so its coefficient is worked out once per this many samples. */
const COEF_STEP = 32;

/**
 * The reverb: two channels (decorrelated) of white noise through a one-pole low-pass that
 * darkens from 6.5 kHz to 1.4 kHz as it decays to -60 dB over 3 s, after an 18 ms
 * pre-delay. It rises over 4 ms and ends on a 0.2 s fade to exact zero. Its energy is
 * 48000 / sampleRate: unit energy at 48 kHz, and the same gain in Hz at any rate (its
 * noise is band-limited, so at a higher rate the same energy would sit in fewer of the
 * band's hertz and come out louder). The decay is one multiply per sample and the filter
 * coefficient is recomputed every COEF_STEP samples: about 7 ms per call on a 2024 laptop
 * at 44.1 or 48 kHz (it was 14 ms with an exp() and a pow() per sample).
 * @param {number} sampleRate @param {number | string} [seed]
 * @returns {Float32Array[]} [left, right]
 */
export function impulseResponse(sampleRate, seed = MUSIC_SEED) {
  const sr = checkRate(sampleRate);
  const { seconds, preDelay, brightHz, darkHz } = MIX.reverb;
  const n = Math.round(seconds * sr);
  const start = Math.round(preDelay * sr);
  const span = seconds - preDelay;
  const tau = span / Math.log(1000);
  const decay = Math.exp(-1 / (tau * sr));
  const rise = Math.round(0.004 * sr), fall = Math.round(0.2 * sr);
  return [0, 1].map(channel => {
    const rng = rngFor(seed, `music:reverb:${channel}`);
    const x = new Float64Array(n);
    let y = 0, a = 0, env = 1;
    for (let i = start; i < n; i++) {
      const j = i - start;
      if (j % COEF_STEP === 0) a = 1 - Math.exp(-2 * Math.PI * brightHz * (darkHz / brightHz) ** (j / sr / span) / sr);
      y += a * (rng() * 2 - 1 - y);
      let g = env;
      env *= decay;
      if (j < rise) g *= j / rise;
      if (n - i <= fall) g *= 0.5 - 0.5 * Math.cos(Math.PI * (n - 1 - i) / fall);
      x[i] = y * g;
    }
    dcBlock(x, sr);
    x[n - 1] = 0;
    let energy = 0;
    for (let i = 0; i < n; i++) energy += x[i] * x[i];
    const g = energy > 0 ? Math.sqrt(48000 / sr / energy) : 0;
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = x[i] * g;
    return out;
  });
}

// ---- level budget ---------------------------------------------------------------------

/** Every frequency the piece feeds the reverb: pad tones with their detune, subs, bells and their FM sidebands. */
export function pieceFrequencies() {
  const set = new Set();
  const cents = MIX.pad.detuneCents;
  for (const chord of CHORDS) {
    for (const note of chord.pad) for (const c of [-cents, 0, cents]) set.add(noteHz(note) * 2 ** (c / 1200));
    set.add(noteHz(chord.sub));
  }
  const { fmRatio, fmBeatHz } = MIX.bell;
  for (const note of BELL_NOTES) {
    const fc = noteHz(note), fm = fc * fmRatio + fmBeatHz;
    for (const f of [fc, Math.abs(fc - fm), fc + fm, Math.abs(fc - 2 * fm), fc + 2 * fm]) set.add(f);
  }
  return [...set].sort((a, b) => a - b);
}

/**
 * The piece's level, computed from its gain structure over `seconds` of the schedule, in
 * steps of `step` seconds. The compressor and its trim never raise the level, so the sum
 * at the master is an upper bound on the output.
 * - peak: the worst case, every source at its own peak and in phase: each tone's sine and
 *   triangle, through the filter (Butterworth, never above 0 dB), plus the reverb at its
 *   largest gain; each bell with every echo of the delay (sum of feedback^n) and the reverb
 *   of both; the sub.
 * - rms: sources added as power (incoherent), the reverb at its mean power gain. A tone
 *   struck afresh over itself is in phase with its old copy (ambient.js), so the two are
 *   added as amplitudes first.
 * @param {{ seconds?: number, step?: number, seed?: number | string, reverb?: { peak: number, power: number } }} [options]
 */
export function levelBudget({ seconds = 3600, step = 0.25, seed = MUSIC_SEED, reverb = REVERB_BOUND } = {}) {
  const g = mixGains();
  const echo = g.bellDelay / (1 - MIX.delay.feedback);
  const echoPower = g.bellDelay ** 2 / (1 - MIX.delay.feedback ** 2);
  const tri = MIX.pad.triangle;
  const pad = { peak: g.pad * (1 + tri) * (1 + g.padReverb * reverb.peak), power: g.pad ** 2 * (0.5 + tri * tri / 3) * (1 + g.padReverb ** 2 * reverb.power) };
  const sub = { peak: g.sub, power: g.sub ** 2 * 0.5 };
  const bell = {
    peak: g.bell * (1 + echo + g.bellReverb * reverb.peak + echo * g.delayReverb * reverb.peak),
    power: g.bell ** 2 * 0.5 * (1 + echoPower + (g.bellReverb ** 2 + echoPower * g.delayReverb ** 2) * reverb.power),
  };

  const { pad: pads, sub: subs, bells } = schedule(0, seconds, seed);
  const events = [
    ...pads.map(tone => ({ kind: pad, pitch: `pad ${tone.note}`, plan: /** @type {Plan} */ (tonePlan(tone)) })),
    ...subs.map(tone => ({ kind: sub, pitch: `sub ${tone.note}`, plan: /** @type {Plan} */ (tonePlan(tone)) })),
    ...bells.map(b => ({ kind: bell, pitch: '', plan: bellPlan(b) })),
  ].sort((a, b) => a.plan[0][0] - b.plan[0][0]);

  let peak = 0;
  const rms = [];
  /** @type {typeof events} */
  let live = [];
  let next = 0;
  for (let t = 0; t <= seconds; t += step) {
    while (next < events.length && events[next].plan[0][0] <= t) live.push(events[next++]);
    live = live.filter(e => e.plan[e.plan.length - 1][0] > t);
    let sum = 0, power = 0;
    /** @type {Map<string, { kind: typeof pad, v: number }>} */
    const tones = new Map();
    for (const e of live) {
      const v = planValue(e.plan, t);
      sum += e.kind.peak * v;
      if (!e.pitch) power += e.kind.power * v * v;
      else {
        const same = tones.get(e.pitch);
        tones.set(e.pitch, { kind: e.kind, v: (same?.v || 0) + v });
      }
    }
    for (const { kind, v } of tones.values()) power += kind.power * v * v;
    peak = Math.max(peak, sum);
    rms.push(Math.sqrt(power));
  }
  rms.sort((a, b) => a - b);
  const db = (/** @type {number} */ x) => gainToDb(x * g.master);
  return {
    peakDb: db(peak),
    rmsDb: { median: db(rms[rms.length >> 1]), max: db(rms[rms.length - 1]) },
    parts: { pad, sub, bell },
  };
}
