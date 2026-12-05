// The lo-fi beat, as data: its tuning, tempo and swing, the chords and how they are voiced,
// the form, the melody's hooks, every part's notes and hits (seeded), every envelope as gain
// breakpoints, and the mix. Pure: no imports, no globals, no Math.random, so plain node can
// check every note. ambient.js plays it with WebAudio, sounds.js makes its drum and noise
// buffers, scripts/lofi-preview.mjs renders it offline to a WAV, tests/music.test.mjs checks it.
//
// The piece: D major at 76 bpm, 4/4, swung sixteenths (60 %), the keys and the snare a
// little behind the beat. An electric piano plays rolled, rooted seventh and ninth chords
// whose top voice moves, and a singable hook (a call and its answer over two bars each),
// over a round bass that locks to the kick, a soft kick, a late snare on 2 and 4, swung
// hats with ghost notes, and the record's crackle.
//   intro (2 bars: the keys and the hook's answer, muffled) | Em9 | A9sus4 |
//   A   | Gmaj9 | F#m11 | Em9 | A9sus4 | Gmaj9 | F#m11 | Em9 | A9sus4 |
//   A2  | Gmaj9 | F#m11 | Em9 | A9sus4 | Gmaj9 | F#m11 | Em9 A9sus4 | D6/9 |
//   B   | Bm11 | E9sus4 | Gmaj7 | A9sus4 | Bm11 | E9sus4 | Gmaj9 | A9sus4 |
// then A A2 B A2 over and over (101 s). The hooks come back every section; each section
// draws only their ornaments and endings, its 2-bar comping, kick and bass cells and its hat
// figure from the seed, and every 8 or 16 bars a breath: the drums drop out for a bar or
// half a bar, the melody plays only its answers or rests, the hats change.
//
// No C# sounds anywhere. The hover notes are the D major pentatonic, and the first and most
// frequent of them, D5, would sit a minor ninth or a semitone over any C# under it, so the
// chords are voiced without it (the dominant is a sus chord) and the melody is the hover
// notes' own pentatonic.
//
// Tuning: the chords are quarter-comma meantone on the hover notes' D5 (pure major thirds,
// fifths 5.4 cents narrow; the hover notes' D and F# exactly, A and B within 5.4 cents, E
// within 10.8). The melody, a single line in the hover notes' register, takes the hover
// notes' own just pitches, except where the chord under it holds the same note: there it
// takes the chord's pitch, so it never beats against the chord.

// ---- tuning ---------------------------------------------------------------------------

/** D5 in Hz: the hover notes' root (engine/audio/tuning.js; the test holds the two equal). */
export const D5 = 587.33;
/** The meantone fifth: four of them make a pure major third, 5/4, two octaves up. */
export const FIFTH = 5 ** 0.25;
/** Each note of D major, in fifths from D. */
const FIFTHS_FROM_D = Object.freeze({ G: -1, D: 0, A: 1, E: 2, B: 3, 'F#': 4, 'C#': 5 });
/** @param {number} r */
function octaveReduce(r) {
  let x = r;
  while (x >= 2) x /= 2;
  while (x < 1) x *= 2;
  return x;
}
/** Ratios over D, in [1, 2), for the seven notes of D major (meantone). */
export const RATIOS = Object.freeze(Object.fromEntries(Object.entries(FIFTHS_FROM_D).map(([pc, k]) => [pc, octaveReduce(FIFTH ** k)])));
/** The hover notes' just ratios over D (engine/audio/tuning.js): the melody's own tuning. */
export const JUST_RATIOS = Object.freeze({ D: 1, E: 9 / 8, 'F#': 5 / 4, A: 3 / 2, B: 5 / 3 });
/** D major, and its pentatonic: the hover notes' scale. */
export const SCALE = Object.freeze(['D', 'E', 'F#', 'G', 'A', 'B', 'C#']);
export const PENTATONIC = Object.freeze(['D', 'E', 'F#', 'A', 'B']);
/** Scientific octaves start at C, so C# opens each octave, just under its D. */
const OCTAVE_ORDER = Object.freeze(['C#', 'D', 'E', 'F#', 'G', 'A', 'B']);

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
 * A note's frequency in the chords' meantone: D4 (D5 / 2) times a power of two times its
 * ratio. C#5 sits just under D5 (D4 * ratio(C#)).
 * @param {string} name
 */
export function noteHz(name) {
  const [pc, octave] = parseNote(name);
  return (D5 / 2) * 2 ** (octave - 4 - (pc === 'C#' ? 1 : 0)) * RATIOS[pc];
}

/**
 * A pentatonic note at the hover notes' just pitch (D5 * 9/8 for E5, and so on).
 * @param {string} name
 */
export function justHz(name) {
  const [pc, octave] = parseNote(name);
  if (!Object.hasOwn(JUST_RATIOS, pc)) throw new RangeError(`music: not a pentatonic note: ${name}`);
  return (D5 / 2) * 2 ** (octave - 4) * JUST_RATIOS[/** @type {keyof typeof JUST_RATIOS} */ (pc)];
}

/** @param {string} name */
export const pitchClass = name => parseNote(name)[0];
/** A note's place on the D major scale, in scale steps (C#0 = 0). @param {string} name */
export function degree(name) {
  const [pc, octave] = parseNote(name);
  return 7 * octave + OCTAVE_ORDER.indexOf(pc);
}
/** The note at a scale step (the inverse of degree). @param {number} d */
export function noteAt(d) {
  const octave = Math.floor(d / 7);
  return `${OCTAVE_ORDER[d - 7 * octave]}${octave}`;
}
/** Signed distance in cents from b to a. @param {number} a @param {number} b */
export const cents = (a, b) => 1200 * Math.log2(a / b);
/** Pitch classes in semitones from C, for interval checks. */
export const SEMITONES = Object.freeze({ 'C#': 1, D: 2, E: 4, 'F#': 6, G: 7, A: 9, B: 11 });
/** Whether two pitch classes are a semitone apart (a minor second, seventh or ninth). @param {string} a @param {string} b */
export const semitoneApart = (a, b) => [1, 11].includes((((SEMITONES[/** @type {'D'} */ (a)] - SEMITONES[/** @type {'D'} */ (b)]) % 12) + 12) % 12);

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

/** The seed of every draw in the piece. */
export const MUSIC_SEED = 'home-lofi';

/** @param {() => number} rng @param {number} lo @param {number} hi */
const between = (rng, lo, hi) => lo + (hi - lo) * rng();

// ---- time -----------------------------------------------------------------------------

export const BPM = 76;
export const BEAT_S = 60 / BPM;
export const BAR_S = 4 * BEAT_S;
/** Sixteenths per bar. */
export const STEPS = 16;
/** Swung sixteenths: the first of each pair takes 60 % of the eighth. */
export const SWING = 0.6;

/**
 * Seconds from the bar line to sixteenth `step` (0..16, or more for a note's end): eighths
 * are even, the off-sixteenths come late.
 * @param {number} step
 */
export const stepTime = step => (Math.floor(step / 2) + (step % 2 ? SWING : 0)) * BEAT_S / 2;

/**
 * How far behind the grid each part plays (seconds, [least, most]): the keys and the bass
 * lay back, the snare drags, the kick sits on the beat. Every offset is positive, so no
 * event comes before its bar line. The hats' feel depends on where they fall (HAT_FEEL).
 */
export const FEEL = Object.freeze({
  keys: Object.freeze([0.006, 0.016]),
  melody: Object.freeze([0.004, 0.014]),
  bass: Object.freeze([0.008, 0.016]),
  kick: Object.freeze([0, 0.004]),
  snare: Object.freeze([0.012, 0.02]),
  rim: Object.freeze([0.01, 0.018]),
  hat: Object.freeze([0, 0.016]),
});
/**
 * The hats' pocket: on the beat they are tight, the off-eighths (the 'and's) drag 10 to
 * 16 ms, the swung sixteenths sit on their (already late) swung place.
 */
export const HAT_FEEL = Object.freeze({ beat: Object.freeze([0, 0.003]), off: Object.freeze([0.01, 0.016]), swung: Object.freeze([0, 0.003]) });
/** @param {number} step */
export const hatFeel = step => (step % 4 === 0 ? HAT_FEEL.beat : step % 2 === 0 ? HAT_FEEL.off : HAT_FEEL.swung);
/** The keys roll each chord, bottom to top or top to bottom, over this many seconds in all (least, most). */
export const ROLL_S = Object.freeze([0.015, 0.039]);
/** The latest any event comes after its grid time (seconds): the most feel plus a whole roll. */
export const MAX_LATE_S = FEEL.keys[1] + ROLL_S[1];

// ---- harmony --------------------------------------------------------------------------

/**
 * @typedef {Readonly<{
 *   name: string, root: string, tones: readonly string[], avoid: readonly string[],
 *   voicing: readonly string[], bass: string, fifth: string,
 * }>} Chord
 *   tones: the pitch classes that sound in it (the keys' voicing and the bass); avoid:
 *   pentatonic notes the melody never plays over it; voicing: the keys' notes, low to high;
 *   bass: its root in the bass register; fifth: the bass's other note, the fifth above that
 *   root (F#m11, which has no fifth here, takes the fourth: B).
 */

/** @type {Readonly<Record<string, Chord>>} */
export const CHORDS = Object.freeze(Object.fromEntries([
  // Rooted voicings: the left hand's root (or a shell) above the bass, the right hand open
  // up to B4, so each chord reads as itself on a small speaker without the bass, and the
  // top voice has a line of its own (A4 A4 F#4 B4 in A, E4 F#4 F#4 B4 in B). No C#.
  { name: 'Gmaj9', root: 'G', tones: ['G', 'B', 'F#', 'A', 'D'], avoid: [], voicing: ['G3', 'B3', 'F#4', 'A4'], bass: 'G2', fifth: 'D3' },
  { name: 'F#m11', root: 'F#', tones: ['F#', 'B', 'E', 'A'], avoid: ['D'], voicing: ['F#3', 'B3', 'E4', 'A4'], bass: 'F#2', fifth: 'B2' },
  { name: 'Em9', root: 'E', tones: ['E', 'G', 'D', 'F#', 'B'], avoid: [], voicing: ['E3', 'G3', 'D4', 'F#4'], bass: 'E2', fifth: 'B2' },
  { name: 'A9sus4', root: 'A', tones: ['A', 'D', 'G', 'B', 'E'], avoid: [], voicing: ['A3', 'D4', 'G4', 'B4'], bass: 'A2', fifth: 'E3' },
  { name: 'D6/9', root: 'D', tones: ['D', 'F#', 'B', 'E', 'A'], avoid: [], voicing: ['D3', 'F#3', 'B3', 'E4', 'A4'], bass: 'D2', fifth: 'A2' },
  { name: 'Bm11', root: 'B', tones: ['B', 'A', 'D', 'E', 'F#'], avoid: [], voicing: ['B2', 'A3', 'D4', 'E4'], bass: 'B2', fifth: 'F#3' },
  { name: 'E9sus4', root: 'E', tones: ['E', 'A', 'D', 'F#', 'B'], avoid: [], voicing: ['E3', 'A3', 'D4', 'F#4'], bass: 'E2', fifth: 'B2' },
  { name: 'Gmaj7', root: 'G', tones: ['G', 'B', 'D', 'F#'], avoid: [], voicing: ['G3', 'B3', 'D4', 'F#4'], bass: 'G2', fifth: 'D3' },
].map(c => [c.name, Object.freeze({ ...c, tones: Object.freeze(c.tones), avoid: Object.freeze(c.avoid), voicing: Object.freeze(c.voicing) })])));

/** Bars before the first section: the keys alone. */
export const INTRO_BARS = 2;
export const SECTION_BARS = 8;
/** The sections, in order, over and over. */
export const FORM = Object.freeze(['A', 'A2', 'B', 'A2']);
/** Each kind's bars: one chord, or two (the second on beat 3). */
export const HARMONY = Object.freeze({
  intro: Object.freeze([['Em9'], ['A9sus4']]),
  A: Object.freeze([['Gmaj9'], ['F#m11'], ['Em9'], ['A9sus4'], ['Gmaj9'], ['F#m11'], ['Em9'], ['A9sus4']]),
  A2: Object.freeze([['Gmaj9'], ['F#m11'], ['Em9'], ['A9sus4'], ['Gmaj9'], ['F#m11'], ['Em9', 'A9sus4'], ['D6/9']]),
  B: Object.freeze([['Bm11'], ['E9sus4'], ['Gmaj7'], ['A9sus4'], ['Bm11'], ['E9sus4'], ['Gmaj9'], ['A9sus4']]),
});
/** The second chord of a two-chord bar comes at this step (beat 3). */
export const SPLIT_STEP = 8;

/** @param {number} bar */
function checkBar(bar) {
  if (!Number.isInteger(bar) || bar < 0) throw new RangeError(`music: bad bar ${bar}`);
  return bar;
}

/** Section index of a bar; -1 in the intro. @param {number} bar */
export const sectionOf = bar => (checkBar(bar) < INTRO_BARS ? -1 : Math.floor((bar - INTRO_BARS) / SECTION_BARS));
/** The kind of section s ('intro' for -1). @param {number} s */
export const kindOf = s => (s < 0 ? 'intro' : FORM[s % FORM.length]);
/** The first bar of section s. @param {number} s */
export const sectionStart = s => (s < 0 ? 0 : INTRO_BARS + s * SECTION_BARS);

/**
 * The chords of a bar: [{ chord, step }], one or two.
 * @param {number} bar
 * @returns {{ chord: Chord, step: number }[]}
 */
export function harmonyOf(bar) {
  const s = sectionOf(bar);
  const names = HARMONY[/** @type {keyof typeof HARMONY} */ (kindOf(s))][bar - sectionStart(s)];
  return names.map((name, i) => ({ chord: CHORDS[name], step: i === 0 ? 0 : SPLIT_STEP }));
}

/**
 * The chord sounding at song time t (by the harmonic grid, not the keys' anticipations).
 * @param {number} t
 */
export function chordAt(t) {
  const bar = Math.max(0, Math.floor(t / BAR_S));
  const into = t - bar * BAR_S;
  const chords = harmonyOf(bar);
  const now = chords.length > 1 && into >= stepTime(SPLIT_STEP) ? chords[1] : chords[0];
  return { bar, chord: now.chord, name: now.chord.name };
}

/** The chord at a step of a bar. @param {number} bar @param {number} step */
export function chordOfStep(bar, step) {
  const chords = harmonyOf(bar);
  return chords.length > 1 && step >= SPLIT_STEP ? chords[1].chord : chords[0].chord;
}

/** The pitch classes a chord holds: its keys' voicing and its bass's root and second note. @param {Chord} chord */
export const heldBy = chord => new Set([...chord.voicing, chord.bass, chord.fifth].map(pitchClass));

/**
 * The melody's pitch over a chord: the chord's own (meantone) pitch where the chord holds
 * that note, the hover notes' just pitch everywhere else.
 * @param {string} note @param {Chord} chord
 */
export const melodyHz = (note, chord) => (heldBy(chord).has(pitchClass(note)) ? noteHz(note) : justHz(note));

// ---- the form -------------------------------------------------------------------------

/**
 * @typedef {Readonly<{
 *   section: number, kind: string,
 *   melody: 'full' | 'answers' | 'rest',
 *   hats: 'eighths' | 'sixteenths',
 *   end: 'on' | 'drop' | 'half' | 'kickless',
 *   comp: number, fill: number, two: number, kicks: number, kickFill: number, fifths: boolean,
 * }>} SectionPlan
 *   melody: which of the four two-bar phrases play (answers: the second and fourth); hats:
 *   the closed-hat figure; end: the last bar's drums (drop: none, half: only its first two
 *   beats, kickless: snare and hats only); comp, fill, two: the keys' 2-bar cell, its
 *   bar 4 and 8 variation and its two-chord figure; kicks, kickFill: the kick's 2-bar cell
 *   and its bar 4 pickup; fifths: the bass goes to the fifth on the 'and' of 3.
 */

/** Phrases (0..3) that play in each melody mode. */
export const MELODY_PHRASES = Object.freeze({
  full: Object.freeze([0, 1, 2, 3]), answers: Object.freeze([1, 3]), rest: Object.freeze([]),
});

/**
 * What changes in section s: drawn from its own stream of the seed. The first section has
 * the whole melody; every second section ends with the drums out for a bar or half a bar;
 * only a B section may leave the melody out altogether.
 * @param {number} s @param {number | string} [seed]
 * @returns {SectionPlan}
 */
export function sectionPlan(s, seed = MUSIC_SEED) {
  if (!Number.isInteger(s) || s < 0) throw new RangeError(`music: bad section ${s}`);
  const rng = rngFor(seed, `lofi:section:${s}`);
  const kind = kindOf(s);
  const m = rng();
  /** @type {SectionPlan['melody']} */
  let melody;
  if (s === 0) melody = 'full';
  else if (kind === 'B') melody = m < 0.4 ? 'full' : m < 0.7 ? 'answers' : 'rest';
  else melody = m < 0.65 ? 'full' : 'answers';
  const h = rng();
  const hats = kind === 'B' ? (h < 0.7 ? 'sixteenths' : 'eighths') : (h < 0.75 ? 'eighths' : 'sixteenths');
  const e = rng();
  const end = s % 2 === 1 ? (e < 0.5 ? 'drop' : 'half') : s > 0 && e < 0.35 ? 'kickless' : 'on';
  const g = rngFor(seed, `lofi:groove:${s}`);
  const comp = Math.floor(g() * COMP_CELLS.length);
  const fill = Math.floor(g() * COMP_FILLS.length);
  const two = Math.floor(g() * COMP_TWO.length);
  const kickCells = KICK_CELLS[kind === 'B' ? 'B' : 'A'];
  const kicks = Math.floor(g() * kickCells.length);
  const kickFill = Math.floor(g() * KICK_FILLS[kind === 'B' ? 'B' : 'A'].length);
  const fifths = g() < 0.5;
  return Object.freeze({ section: s, kind, melody, hats, end, comp, fill, two, kicks, kickFill, fifths });
}

/**
 * The drums of a bar: 'none' in the intro, else 'on' or its section's ending in the last bar.
 * @param {number} bar @param {number | string} [seed]
 */
export function drumsOf(bar, seed = MUSIC_SEED) {
  const s = sectionOf(bar);
  if (s < 0) return 'none';
  return bar - sectionStart(s) === SECTION_BARS - 1 ? sectionPlan(s, seed).end : 'on';
}

// ---- events ---------------------------------------------------------------------------

/**
 * @typedef {{ part: 'keys', role: 'chord' | 'melody', chord: string, bar: number, step: number, note: string, hz: number, time: number, dur: number, velocity: number }} KeysEvent
 * @typedef {{ part: 'bass', role: 'root' | 'fifth' | 'approach', chord: string, target: string, bar: number, step: number, note: string, hz: number, time: number, dur: number, velocity: number }} BassEvent
 * @typedef {{ part: 'kick' | 'snare' | 'rim' | 'hat' | 'open', bar: number, step: number, time: number, velocity: number, variant: number, choke: number | null }} DrumEvent
 * @typedef {KeysEvent | BassEvent | DrumEvent} MusicEvent
 *   Song time in seconds. A keys or bass note sounds from `time` for `dur`, then releases.
 *   choke: when an open hat is cut by the next closed one.
 */

/** The parts that are drum hits (one buffer each). */
export const DRUM_PARTS = Object.freeze(['kick', 'snare', 'rim', 'hat', 'open']);

/**
 * The keys' comping, a 2-bar cell per section: [step, length in steps, velocity scale] for
 * each of its two bars. It repeats through the section; bars 4 and 8 take its variation.
 */
const COMP_CELLS = Object.freeze([
  [[[0, 6, 1], [7, 9, 0.8]], [[2, 12, 1]]], // a hit, a push on the 'a' of 2 held; then laid back on the 'and' of 1
  [[[0, 14, 1]], [[0, 5, 1], [10, 6, 0.85]]], // the whole bar; then 1 and the 'and' of 3
  [[[0, 5, 1], [10, 6, 0.85]], [[2, 12, 1]]],
  [[[2, 12, 1]], [[0, 6, 1], [7, 9, 0.8]]],
]);
/** Bars 4 and 8: three short stabs, the whole bar, or the push. */
const COMP_FILLS = Object.freeze([
  [[0, 3, 1], [6, 3, 0.75], [10, 6, 0.85]],
  [[0, 14, 1]],
  [[0, 6, 1], [7, 9, 0.8]],
]);
/** A bar with the drums out: one chord, held. */
const COMP_HELD = Object.freeze([[0, 15, 1]]);
/** Comping in a two-chord bar: [step, length, velocity scale, which chord]. */
const COMP_TWO = Object.freeze([
  [[0, 7, 1, 0], [8, 8, 0.9, 1]],
  [[0, 6, 1, 0], [7, 9, 0.9, 1]], // the second chord anticipated on the 'a' of 2
]);
/** The intro's two bars. */
const COMP_INTRO = Object.freeze([[[0, 14, 1]], [[0, 6, 1], [7, 9, 0.8]]]);

/** Kick steps, a 2-bar cell per section (the snare is always on 4 and 12: beats 2 and 4). */
const KICK_CELLS = Object.freeze({
  A: Object.freeze([[[0, 10], [0, 7, 10]], [[0, 7, 10], [0, 10]], [[0, 10], [0, 3, 10]]]),
  B: Object.freeze([[[0, 3, 10], [0, 10]], [[0, 10], [0, 3, 10]], [[0, 7, 10], [0, 10]]]),
});
/** Bar 4 of a section: a pickup into bar 5 (step 15 is the swung 'a' of 4). */
const KICK_FILLS = Object.freeze({
  A: Object.freeze([[0, 10, 15], [0, 7, 10, 15]]),
  B: Object.freeze([[0, 10, 13], [0, 3, 10, 13]]),
});
/** Kick steps that are pickups, played softer. */
const PICKUPS = Object.freeze([13, 15]);
export const SNARE_STEPS = Object.freeze([4, 12]);

/**
 * The bass under each kick pattern: [step, 'R' root | '5' fifth | 'A' an approach to the
 * next bar's root, length in steps]. It hits with the kick.
 */
const BASS_FOR_KICKS = Object.freeze({
  '0,10': [[0, 'R', 8], [10, 'R', 4], [14, 'A', 2]],
  '0,7,10': [[0, 'R', 6], [7, 'R', 3], [10, '5', 3], [14, 'A', 2]],
  '0,3,10': [[0, 'R', 3], [3, 'R', 5], [10, '5', 4], [14, 'A', 2]],
  '0,10,13': [[0, 'R', 8], [10, 'R', 3], [13, 'A', 3]],
  '0,3,10,13': [[0, 'R', 3], [3, 'R', 5], [10, '5', 3], [13, 'A', 3]],
  '0,10,15': [[0, 'R', 8], [10, '5', 4], [15, 'A', 1]],
  '0,7,10,15': [[0, 'R', 6], [7, 'R', 3], [10, '5', 4], [15, 'A', 1]],
});
/** Two chords: 'R' the first root, 'S' the second. */
const BASS_TWO = Object.freeze([[0, 'R', 6], [8, 'S', 5], [14, 'A', 2]]);
/** A bar without drums: one long root. */
const BASS_HELD = Object.freeze([[0, 'R', 15]]);

/** Closed hats: [step, velocity]. Accented on the beat, the 'and's softer, swung ghost sixteenths between. */
export const HATS = Object.freeze({
  eighths: Object.freeze([[0, 0.5], [2, 0.36], [3, 0.14], [4, 0.46], [6, 0.36], [7, 0.16], [8, 0.5], [10, 0.36], [11, 0.14], [12, 0.46], [14, 0.36], [15, 0.2]].map(h => Object.freeze(h))),
  sixteenths: Object.freeze([[0, 0.46], [2, 0.34], [3, 0.22], [4, 0.42], [5, 0.12], [6, 0.34], [7, 0.2], [8, 0.46], [10, 0.34], [11, 0.22], [12, 0.42], [13, 0.12], [14, 0.32], [15, 0.24]].map(h => Object.freeze(h))),
});
/** The open hat, on the 'and' of 4 in these bars of a section, when the drums play on. */
const OPEN_BARS = Object.freeze([3, 7]);
export const OPEN_STEP = 14;
/** Ghost notes on the rim: [bar of the section, step, velocity]. */
export const GHOSTS = Object.freeze([[1, 7, 0.22], [5, 7, 0.22], [3, 15, 0.28], [7, 15, 0.28]].map(g => Object.freeze(g)));

/** The melody's notes: A4 to F#5, the hover notes' pentatonic, over the chords' top voice. */
export const MELODY_RANGE = Object.freeze(['A4', 'F#5']);
/** A phrase's notes end by this step from its start: the last beat and a half of its two bars stay empty. */
export const PHRASE_END = 26;
/** The melody's notes as scale steps, low to high: A4 B4 D5 E5 F#5. */
const MELODY_DEGREES = Object.freeze((() => {
  const out = [];
  for (let d = degree(MELODY_RANGE[0]); d <= degree(MELODY_RANGE[1]); d++) if (PENTATONIC.includes(pitchClass(noteAt(d)))) out.push(d);
  return out;
})());
/** The notes a melody may play over a chord, low to high. @param {Chord} chord */
export const melodyNotes = chord => MELODY_DEGREES.map(noteAt).filter(n => !chord.avoid.includes(pitchClass(n)));

/** @param {[number, number, string][]} list */
const phrase = list => Object.freeze(list.map(([step, len, note]) => Object.freeze({ step, len, note })));
/**
 * The hooks, written out: [step from the phrase's first bar line, length in steps, note].
 * A: the call rises A-B-D-E and falls back (Gmaj9 | F#m11); the answer peaks on F#5 and
 * lands on D5 (Em9 | A9sus4); the call comes again ending a step higher, a question; the
 * close falls from F#5 to the open fifth (A), or rises to F#5 and lands home on D5 over
 * D6/9 (A2). B falls from F#5 for contrast and answers by rising to it again.
 */
export const HOOKS = Object.freeze({
  A: Object.freeze({
    call: phrase([[2, 2, 'A4'], [4, 2, 'B4'], [6, 4, 'D5'], [10, 2, 'E5'], [12, 4, 'D5'], [18, 2, 'B4'], [20, 6, 'A4']]),
    answer: phrase([[2, 2, 'A4'], [4, 2, 'B4'], [6, 4, 'D5'], [10, 2, 'F#5'], [12, 4, 'E5'], [16, 8, 'D5']]),
    again: phrase([[2, 2, 'A4'], [4, 2, 'B4'], [6, 4, 'D5'], [10, 2, 'E5'], [12, 4, 'D5'], [18, 2, 'A4'], [20, 6, 'B4']]),
    close: phrase([[0, 2, 'F#5'], [2, 2, 'E5'], [4, 4, 'D5'], [10, 2, 'B4'], [12, 4, 'D5'], [16, 8, 'E5']]),
    land: phrase([[2, 2, 'A4'], [4, 2, 'B4'], [6, 2, 'D5'], [8, 4, 'E5'], [12, 4, 'F#5'], [16, 10, 'D5']]),
  }),
  B: Object.freeze({
    call: phrase([[0, 4, 'F#5'], [4, 2, 'E5'], [6, 6, 'D5'], [18, 2, 'B4'], [20, 4, 'D5']]),
    answer: phrase([[2, 2, 'B4'], [4, 2, 'D5'], [6, 6, 'F#5'], [16, 8, 'E5']]),
    again: phrase([[0, 4, 'F#5'], [4, 2, 'E5'], [6, 6, 'D5'], [18, 2, 'D5'], [20, 4, 'E5']]),
    close: phrase([[2, 2, 'B4'], [4, 2, 'D5'], [6, 4, 'F#5'], [10, 2, 'E5'], [12, 4, 'D5'], [16, 8, 'B4']]),
  }),
});
/** Each kind's four phrases. */
const PHRASES = Object.freeze({
  A: Object.freeze([HOOKS.A.call, HOOKS.A.answer, HOOKS.A.again, HOOKS.A.close]),
  A2: Object.freeze([HOOKS.A.call, HOOKS.A.answer, HOOKS.A.again, HOOKS.A.land]),
  B: Object.freeze([HOOKS.B.call, HOOKS.B.answer, HOOKS.B.again, HOOKS.B.close]),
});

/** @typedef {{ step: number, len: number, deg: number }} Tone a melody note, step counted from its phrase's first bar line */

/** The chord under step `step` of a phrase that starts on bar `bar`. @param {number} bar @param {number} step */
const chordUnder = (bar, step) => chordOfStep(bar + Math.floor(step / STEPS), step % STEPS);
/** @param {number} deg */
const pcOf = deg => pitchClass(noteAt(deg));

/**
 * The melody's rules for one phrase over the chords from bar `bar` on: the pentatonic in
 * range, nothing the chord avoids, no overlaps, leaps of at most four scale steps, never
 * one note three times running, done by PHRASE_END, and the last note a chord tone.
 * @param {Tone[]} tones @param {number} bar
 */
export function phraseOk(tones, bar) {
  if (!tones.length) return false;
  for (let i = 0; i < tones.length; i++) {
    const n = tones[i];
    if (!MELODY_DEGREES.includes(n.deg) || !(n.len >= 1) || n.step < 0) return false;
    const chord = chordUnder(bar, n.step);
    if (chord.avoid.includes(pcOf(n.deg))) return false;
    const next = tones[i + 1];
    if (next) {
      if (n.step + n.len > next.step || Math.abs(next.deg - n.deg) > 4) return false;
    } else if (n.step + n.len > PHRASE_END || !chord.tones.includes(pcOf(n.deg))) return false;
    if (i >= 2 && n.deg === tones[i - 1].deg && n.deg === tones[i - 2].deg) return false;
  }
  return true;
}

/** Same notes on the same steps. @param {Tone[]} a @param {Tone[]} b */
const samePhrase = (a, b) => a.length === b.length && a.every((n, i) => n.step === b[i].step && n.deg === b[i].deg && n.len === b[i].len);
/** The pentatonic note above (1) or below (-1) a melody note, or undefined at the range's ends. @param {number} deg @param {number} dir */
const neighbour = (deg, dir) => MELODY_DEGREES[MELODY_DEGREES.indexOf(deg) + dir];

/**
 * The ornaments a section may put on a hook, each giving every way it fits (copies): a
 * grace note a sixteenth before the first note, a note pushed a (swung) sixteenth early, a
 * long note turned (the note, its neighbour, the note), another chord tone to end on, or a
 * short inner note left out.
 * @type {readonly ((t: Tone[], bar: number) => Tone[][])[]}
 */
const ORNAMENTS = Object.freeze([
  function pickup(t) {
    const first = t[0];
    if (first.step < 1) return [];
    return [1, -1].map(dir => neighbour(first.deg, dir)).filter(d => d !== undefined).map(deg => [{ step: first.step - 1, len: 1, deg: /** @type {number} */ (deg) }, ...t]);
  },
  function anticipate(t) {
    return t.map((_, i) => i).filter(i => i > 0 && t[i].step % 2 === 0 && t[i - 1].step + t[i - 1].len <= t[i].step - 1)
      .map(i => t.map((n, k) => (k === i ? { ...n, step: n.step - 1, len: n.len + 1 } : n)));
  },
  function turn(t) {
    return t.map((_, i) => i).filter(i => i < t.length - 1 && t[i].len >= 4).flatMap(i => [1, -1].map(dir => {
      const n = t[i];
      const other = neighbour(n.deg, dir);
      return other === undefined ? null : [...t.slice(0, i), { step: n.step, len: 2, deg: n.deg }, { step: n.step + 2, len: 1, deg: other }, { step: n.step + 3, len: n.len - 3, deg: n.deg }, ...t.slice(i + 1)];
    })).filter(v => v !== null);
  },
  function ending(t, bar) {
    const last = /** @type {Tone} */ (t.at(-1));
    const chord = chordUnder(bar, last.step);
    return MELODY_DEGREES.filter(d => d !== last.deg && Math.abs(d - last.deg) <= 2 && chord.tones.includes(pcOf(d))).map(deg => [...t.slice(0, -1), { ...last, deg }]);
  },
  function space(t) {
    return t.map((_, i) => i).filter(i => i > 0 && i < t.length - 1 && t[i].len <= 2).map(i => t.filter((_, k) => k !== i));
  },
]);

/**
 * A phrase and every distinct way one ornament can change it within the rules, in a fixed
 * order: the phrase itself first.
 * @param {Tone[]} tones @param {number} bar
 * @returns {Tone[][]}
 */
export function variantsOf(tones, bar) {
  /** @type {Tone[][]} */
  const out = [tones];
  for (const make of ORNAMENTS) {
    for (const v of make(tones, bar)) if (phraseOk(v, bar) && !out.some(o => samePhrase(o, v))) out.push(v);
  }
  return out;
}

/** How many sections of the same group (A and A2 share their answer; B has its own) come before section s. @param {number} s */
const groupOrdinal = s => (kindOf(s) === 'B' ? Math.floor(s / 4) : s - Math.floor((s + 1) / 4));

/** @param {number} a @param {number} b @returns {number} */
const gcd = (a, b) => (b ? gcd(b, a % b) : a);

/** @param {readonly { step: number, len: number, note: string }[]} hook @returns {Tone[]} */
const tonesOf = hook => hook.map(n => ({ step: n.step, len: n.len, deg: degree(n.note) }));

/**
 * The melody of section s: its kind's four two-bar phrases (a call, its answer, the call
 * again, a close), each the written hook or the hook with one ornament, of which its
 * plan's mode keeps some. The call is mostly as written, the call again and the close
 * drawn for the section, and the answer steps through its variants section by section.
 * s = -1: the intro, the A answer over its two bars, as written.
 * @param {number} s @param {number | string} [seed]
 * @returns {{ phrase: number, bar: number, step: number, len: number, note: string }[]}
 */
export function melodyOf(s, seed = MUSIC_SEED) {
  if (s === -1) return HOOKS.A.answer.map(n => ({ phrase: 1, bar: Math.floor(n.step / STEPS), step: n.step % STEPS, len: n.len, note: n.note }));
  const plan = sectionPlan(s, seed);
  const rng = rngFor(seed, `lofi:melody:${s}`);
  const first = sectionStart(s);
  const hooks = PHRASES[/** @type {'A'} */ (plan.kind)];
  const played = MELODY_PHRASES[plan.melody];
  const phrases = hooks.map((hook, p) => {
    const variants = variantsOf(tonesOf(hook), first + 2 * p);
    if (p === 1) {
      // The answer walks through all its variants, one section of its group after another, so
      // no section's tune comes back until the walk has gone round (more than four minutes).
      const group = plan.kind === 'B' ? 'B' : 'A';
      const offset = Math.floor(rngFor(seed, `lofi:answers:${group}`)() * variants.length);
      const stride = [3, 7, 1].find(k => gcd(k, variants.length) === 1) ?? 1;
      return variants[(offset + stride * groupOrdinal(s)) % variants.length];
    }
    return rng() < (p === 0 ? 0.25 : 0.55) && variants.length > 1 ? variants[1 + Math.floor(rng() * (variants.length - 1))] : variants[0];
  });
  const out = [];
  for (const p of played) {
    for (const n of phrases[p]) out.push({ phrase: p, bar: first + 2 * p + Math.floor(n.step / STEPS), step: n.step % STEPS, len: n.len, note: noteAt(n.deg) });
  }
  return out;
}

/** @param {number} x */
const clamp01 = x => Math.min(1, Math.max(0, x));

/**
 * A rolled chord: each note a little after the one below (or above), all let go together,
 * a little before the bar line when held up to it (the hand lifts for the next chord).
 * @param {KeysEvent[]} out @param {Chord} chord @param {number} bar @param {number} step @param {number} len @param {number} velocity @param {() => number} rng
 */
function rollChord(out, chord, bar, step, len, velocity, rng) {
  const t0 = bar * BAR_S + stepTime(step) + between(rng, ...FEEL.keys);
  const hold = stepTime(step + len) - stepTime(step) - (step + len >= STEPS ? 0.03 : 0);
  const gap = between(rng, ...ROLL_S) / (chord.voicing.length - 1);
  const notes = rng() < 0.7 ? chord.voicing : [...chord.voicing].reverse();
  notes.forEach((note, i) => {
    const time = t0 + i * gap;
    const top = note === chord.voicing.at(-1) ? 0.03 : 0;
    out.push({ part: 'keys', role: 'chord', chord: chord.name, bar, step, note, hz: noteHz(note), time, dur: Math.max(0.05, hold - i * gap - 0.02), velocity: clamp01(velocity + top + between(rng, -0.04, 0.04)) });
  });
}

/**
 * The note that leads the bass into the next bar's root: a scale step below it (or above),
 * never the root it leaves and never a semitone from a note the chord holds; failing both,
 * the next root's fifth, then its third, above it (a leap down into the root).
 * @param {Chord} chord the chord under the approach @param {Chord} next @param {number} side -1 below first, 1 above first
 */
export function approachNote(chord, next, side) {
  const held = heldBy(chord);
  const target = degree(next.bass);
  for (const d of [target + side, target - side, target + 4, target + 2]) {
    const note = noteAt(d);
    const pc = pitchClass(note);
    if (pc !== chord.root && ![...held].some(h => semitoneApart(h, pc))) return note;
  }
  return next.bass;
}

/**
 * Everything section s plays (s = -1: the intro), sorted by time.
 * @param {number} s @param {number | string} [seed]
 * @returns {MusicEvent[]}
 */
export function sectionEvents(s, seed = MUSIC_SEED) {
  if (!Number.isInteger(s) || s < -1) throw new RangeError(`music: bad section ${s}`);
  /** @type {MusicEvent[]} */
  const out = [];
  const first = sectionStart(s);
  const bars = s < 0 ? INTRO_BARS : SECTION_BARS;
  const plan = s < 0 ? null : sectionPlan(s, seed);
  const melody = melodyOf(s, seed);

  for (let bar = first; bar < first + bars; bar++) {
    const index = bar - first;
    const t0 = bar * BAR_S;
    const chords = harmonyOf(bar);
    const drums = drumsOf(bar, seed);

    // ---- keys: rolled chords, the section's 2-bar cell
    const keys = rngFor(seed, `lofi:keys:${bar}`);
    const base = 0.44 + (plan?.kind === 'B' ? 0.03 : 0) + (plan?.melody === 'rest' ? 0.03 : 0) + (s < 0 ? 0 : between(keys, -0.04, 0.04));
    if (chords.length > 1) {
      for (const [step, len, scale, which] of COMP_TWO[plan ? plan.two : 0]) rollChord(/** @type {KeysEvent[]} */ (out), chords[which].chord, bar, step, len, base * scale, keys);
    } else {
      const figure = !plan ? COMP_INTRO[index] : drums === 'drop' ? COMP_HELD : index === 3 || index === 7 ? COMP_FILLS[(plan.fill + (index === 7 ? 1 : 0)) % COMP_FILLS.length] : COMP_CELLS[plan.comp][index % 2];
      for (const [step, len, scale] of figure) rollChord(/** @type {KeysEvent[]} */ (out), chords[0].chord, bar, step, len, base * scale, keys);
    }
    if (!plan) continue;

    // ---- drums' pattern for this bar, which the bass follows
    const kind = plan.kind === 'B' ? 'B' : 'A';
    /** @type {readonly number[]} */
    const kicks = drums === 'drop' || drums === 'kickless' ? [] : index === 3 ? KICK_FILLS[kind][plan.kickFill] : KICK_CELLS[kind][plan.kicks][index % 2];

    // ---- bass
    const bassRng = rngFor(seed, `lofi:bass:${bar}`);
    const next = harmonyOf(bar + 1)[0].chord;
    /** @type {readonly (readonly [number, string, number])[]} */
    const figure = /** @type {any} */ (drums === 'drop' ? BASS_HELD : chords.length > 1 ? BASS_TWO : BASS_FOR_KICKS[/** @type {'0,10'} */ ((kicks.length ? kicks : [0, 10]).join(','))]);
    const side = bassRng() < 0.6 ? -1 : 1;
    figure.forEach(([step, what, len], i) => {
      const chord = what === 'S' ? chords[1].chord : chordOfStep(bar, step);
      const fifth = what === '5' || (what === 'R' && step === 10 && plan.fifths);
      const note = what === 'A' ? approachNote(chord, next, side) : fifth ? chord.fifth : chord.bass;
      const role = what === 'A' ? 'approach' : fifth ? 'fifth' : 'root';
      const time = t0 + stepTime(step) + between(bassRng, ...FEEL.bass);
      const hold = stepTime(step + len) - stepTime(step) - 0.03;
      const velocity = (i === 0 ? 0.9 : what === 'A' ? 0.72 : 0.8) + between(bassRng, -0.05, 0.05);
      out.push({ part: 'bass', role, chord: chord.name, target: next.bass, bar, step, note, hz: noteHz(note), time, dur: hold, velocity: clamp01(velocity) });
    });

    // ---- drums
    if (drums === 'drop') continue;
    const hits = rngFor(seed, `lofi:drums:${bar}`);
    const upTo = drums === 'half' ? SPLIT_STEP : STEPS;
    /** @param {DrumEvent['part']} part @param {number} step @param {number} velocity @param {readonly number[]} feel @param {number} [variant] @param {number | null} [choke] */
    const hit = (part, step, velocity, feel, variant = 0, choke = null) => {
      if (step >= upTo) return;
      out.push({ part, bar, step, time: t0 + stepTime(step) + between(hits, feel[0], feel[1]), velocity: clamp01(velocity + between(hits, -0.05, 0.05)), variant, choke });
    };
    kicks.forEach(step => hit('kick', step, step === 0 ? 0.92 : PICKUPS.includes(step) ? 0.62 : 0.76, FEEL.kick));
    for (const step of SNARE_STEPS) hit('snare', step, 0.8, FEEL.snare);
    for (const [at, step, velocity] of GHOSTS) if (at === index) hit('rim', step, velocity, FEEL.rim);
    const open = OPEN_BARS.includes(index) && (drums === 'on' || drums === 'kickless') && plan.hats === 'eighths';
    let variant = Math.floor(hits() * 2);
    for (const [step, velocity] of HATS[plan.hats]) {
      if (open && step === OPEN_STEP) {
        const nextBar = bar + 1;
        const choke = drumsOf(nextBar, seed) === 'drop' ? null : nextBar * BAR_S;
        hit('open', step, 0.42, hatFeel(step), 0, choke);
        continue;
      }
      if (open && step > OPEN_STEP) continue; // the open hat rings over the last sixteenth
      hit('hat', step, velocity, hatFeel(step), variant);
      variant = 1 - variant;
    }
  }

  // ---- melody
  const feel = rngFor(seed, `lofi:melody-feel:${s}`);
  melody.forEach((n, i) => {
    const time = n.bar * BAR_S + stepTime(n.step) + between(feel, ...FEEL.melody);
    const after = melody[i + 1];
    const end = after ? after.bar * BAR_S + stepTime(after.step) : Infinity;
    const length = stepTime(n.step + n.len) - stepTime(n.step);
    const dur = Math.min(length * 0.92, end - time - 0.02);
    const chord = chordOfStep(n.bar, n.step);
    const accent = n.len >= 6 ? 0.05 : n.len === 1 ? -0.08 : 0;
    out.push({ part: 'keys', role: 'melody', chord: chord.name, bar: n.bar, step: n.step, note: n.note, hz: melodyHz(n.note, chord), time, dur, velocity: clamp01(0.8 + accent + between(feel, -0.06, 0.07)) });
  });

  return out.sort((a, b) => a.time - b.time);
}

/**
 * Everything that starts in song time [from, to). The same seed always gives the same
 * piece, and a window gives exactly what the whole piece has there.
 * @param {number} from @param {number} to @param {number | string} [seed]
 * @returns {MusicEvent[]}
 */
export function events(from, to, seed = MUSIC_SEED) {
  if (!(Number.isFinite(from) && Number.isFinite(to) && from >= 0 && to >= from)) throw new RangeError(`music: bad range ${from}..${to}`);
  if (to === from) return [];
  const sections = new Set();
  // Events start at most MAX_LATE_S after their grid time, never before it.
  for (let bar = Math.max(0, Math.floor((from - MAX_LATE_S) / BAR_S)); bar * BAR_S < to; bar++) sections.add(sectionOf(bar));
  /** @type {MusicEvent[]} */
  const out = [];
  for (const s of [...sections].sort((a, b) => a - b)) for (const ev of sectionEvents(s, seed)) if (ev.time >= from && ev.time < to) out.push(ev);
  return out;
}

// ---- the mix --------------------------------------------------------------------------

/** @param {number} db */
export const dbToGain = db => 10 ** (db / 20);
/** @param {number} gain */
export const gainToDb = gain => 20 * Math.log10(gain);
/** A second-order low- or high-pass with this Q (dB, as WebAudio reads it) is Butterworth: no peak above 0 dB. */
export const BUTTERWORTH_Q_DB = 20 * Math.log10(Math.SQRT1_2);

/** Levels in dB, times in seconds, frequencies in Hz. */
export const MIX = Object.freeze({
  keys: Object.freeze({
    db: -14, // the keys bus
    attack: Object.freeze([0.006, 0.0025]), // soft to hard
    dropDb: 3, dropS: 0.25, // the strike's first fall
    decayDb: Object.freeze([2.5, 3.5]), // then dB per second: a + b * (hz / 440)
    release: 0.32,
    // The 1:1 FM index: a warm floor (the 2nd harmonic 7 dB under the fundamental, the 3rd
    // 22 dB, as a pickup gives it), a bark above it by velocity, falling back within 0.45 s.
    // It never passes 1.08, so the fundamental always leads (J0 - J2 >= 0.59).
    index: Object.freeze({ floor: 0.72, bark: 0.36, fall: 0.45 }),
    tine: Object.freeze({ low: 7, high: 5, split: 450, level: Object.freeze([0.04, 0.2]), seconds: 0.32 }),
    thump: 0.09, // the hammer, against the note's peak
    warmth: 0.4, // the suitcase preamp: y = x + 0.4 x^2 on the keys bus, a touch of even harmonics
  }),
  tremolo: Object.freeze({ hz: BPM / 60, depth: 0.14 }),
  wow: Object.freeze([Object.freeze({ hz: 0.33, cents: 3 }), Object.freeze({ hz: 1.13, cents: 0.9 })]),
  bass: Object.freeze({ drive: 1, toneHz: 1400, db: -20, attack: 0.012, dropDb: 2, dropS: 0.35, decayDb: 2.5, release: 0.07 }),
  kick: Object.freeze({ db: -12 }),
  snare: Object.freeze({ db: -10.5 }),
  rim: Object.freeze({ db: -12 }),
  hat: Object.freeze({ db: -5, pan: 0.2 }),
  open: Object.freeze({ db: -9, choke: 0.03 }),
  vinyl: Object.freeze({ db: -37, fade: 0.5 }),
  reverb: Object.freeze({ keysDb: -12, snareDb: -10, returnDb: -2 }),
  pump: Object.freeze({ db: -2.5, attack: 0.012, release: 0.22 }),
  // The master: high-pass, warm low-pass (muffled to introHz over the intro, opening over its
  // last openS seconds as the beat comes in), the hover dip, the soft clip, the fades.
  master: Object.freeze({ highpassHz: 32, lowpassHz: 5200, introHz: 1600, openS: 2 * BEAT_S, qDb: BUTTERWORTH_Q_DB, drive: 2, fadeIn: 2, fadeOut: 1.5 }),
  // Under a hover note: the music dips db (all of it) and dipDb more around dipHz (a peaking
  // filter, Q dipQ), in attack, for hold, back over release.
  duck: Object.freeze({ db: -2, dipDb: -6, dipHz: 800, dipQ: 0.7, attack: 0.006, hold: 0.3, release: 0.5 }),
});

/** The output's peak never goes above this (dBFS): the master's soft clip ends under it. */
export const PEAK_LIMIT_DB = -6;
/**
 * How many voices may sound at once (each with its release), by part. The score keeps
 * under it (tests/music.test.mjs counts an hour); ambient.js builds a voice of nodes per event.
 */
export const VOICE_BUDGET = Object.freeze({ keys: 12, bass: 2, drums: 4, total: 16 });

// ---- envelopes ------------------------------------------------------------------------

/**
 * @typedef {[number, number, ('linear' | 'exp')?][]} Plan
 *   Gain breakpoints [time, value, how the ramp into it runs]. A voice's plan starts and
 *   ends at exactly 0; the pump's starts and ends at 1.
 */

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

/**
 * A strike: up from zero over `attack` to `peak`, down by `dropDb` over `dropS`, then
 * `rateDb` dB per second for as long as it is held.
 * @param {number} t @param {number} peak @param {number} attack @param {number} dropDb @param {number} dropS @param {number} rateDb
 * @returns {Plan}
 */
function strikePlan(t, peak, attack, dropDb, dropS, rateDb) {
  const a = t + attack, b = a + dropS, tail = 30;
  const held = peak * dbToGain(-dropDb);
  return [[t, 0], [a, peak], [b, held, 'exp'], [b + tail, held * dbToGain(-rateDb * tail), 'exp']];
}

/**
 * The plan up to time T, ending on its value there (reached the way the plan reaches it).
 * @param {Plan} plan @param {number} T
 * @returns {Plan}
 */
export function cutPlan(plan, T) {
  /** @type {Plan} */
  const out = [];
  for (const point of plan) {
    if (point[0] < T) out.push(point);
    else break;
  }
  if (out.length === plan.length) return out;
  const kind = plan[out.length][2];
  out.push(kind === 'exp' ? [T, planValue(plan, T), 'exp'] : [T, planValue(plan, T)]);
  return out;
}

/**
 * A release from the plan's last point: exponential to a thousandth over `seconds`, then
 * a short close to exact zero, so nothing is cut off.
 * @param {Plan} plan @param {number} seconds
 * @returns {Plan}
 */
function releasePlan(plan, seconds) {
  const [T, v] = /** @type {[number, number]} */ (plan.at(-1));
  if (!(v > 0)) return [...plan, [T + 0.01, 0]];
  return [...plan, [T + seconds, v * 1e-3, 'exp'], [T + seconds + 0.01, 0]];
}

/** The keys' tine partial: 7 times the note under 450 Hz, 5 times above (it stays under 3.7 kHz). @param {number} hz */
export const tineHz = hz => hz * (hz < MIX.keys.tine.split ? MIX.keys.tine.low : MIX.keys.tine.high);

/** The keys' 1:1 FM index at the strike, by velocity: the floor plus the bark. @param {number} velocity */
export const strikeIndex = velocity => MIX.keys.index.floor + MIX.keys.index.bark * velocity ** 1.5;

/**
 * The gain breakpoints of one keys note, and its tine and hammer: the body's amplitude,
 * the FM depth (Hz of deviation: a bark at the strike by velocity, then the warm floor),
 * the tine's ping (brighter and louder the harder the note), and the hammer thump's level
 * and playback rate. Velocity sets the level, the attack and the brightness.
 * @param {KeysEvent} ev
 */
export function keysPlans(ev) {
  const K = MIX.keys;
  const { time: t, dur, hz, velocity: v } = ev;
  const peak = v ** 1.3 * (330 / hz) ** 0.15;
  const attack = K.attack[0] + (K.attack[1] - K.attack[0]) * v;
  const end = t + dur;
  const amp = releasePlan(cutPlan(strikePlan(t, peak, attack, K.dropDb, K.dropS, K.decayDb[0] + K.decayDb[1] * hz / 440), end), K.release);
  const index = strikeIndex(v);
  const floor = K.index.floor;
  const depth = releasePlan(cutPlan([[t, 0], [t + attack, index * hz], [t + attack + K.index.fall, floor * hz, 'exp'], [t + attack + K.index.fall + 30, floor * hz]], end), K.release);
  const ping = peak * (K.tine.level[0] + (K.tine.level[1] - K.tine.level[0]) * v * v);
  /** @type {Plan} */
  const tine = [[t, 0], [t + 0.002, ping], [t + 0.002 + K.tine.seconds, ping * 1e-3, 'exp'], [t + 0.012 + K.tine.seconds, 0]];
  return { amp, depth, tine, tineHz: tineHz(hz), thump: { gain: K.thump * peak, rate: (hz / 262) ** 0.25 } };
}

/**
 * A bass note's gain breakpoints: a soft 12 ms rise, a short settle, a slow fall, a 70 ms release.
 * @param {BassEvent} ev
 * @returns {Plan}
 */
export function bassPlan(ev) {
  const B = MIX.bass;
  return releasePlan(cutPlan(strikePlan(ev.time, ev.velocity, B.attack, B.dropDb, B.dropS, B.decayDb), ev.time + ev.dur), B.release);
}

/**
 * The sidechain: the keys, the bass and the room dip under each kick and come back.
 * @param {number} t the kick's time
 * @returns {Plan}
 */
export function pumpPlan(t) {
  const P = MIX.pump;
  return [[t, 1], [t + P.attack, dbToGain(P.db)], [t + P.attack + P.release, 1]];
}

/**
 * The master low-pass's cutoff over the intro, from a start at song time `from` (Hz,
 * [song time, Hz, ramp]): muffled while the keys play alone, opening exponentially over the
 * intro's last two beats as the beat comes in. A start after the intro opens it at once.
 * @param {number} from
 * @returns {Plan}
 */
export function introFilterPlan(from) {
  const M = MIX.master;
  const open = INTRO_BARS * BAR_S;
  if (from >= open) return [[from, M.lowpassHz]];
  return [[from, M.introHz], [Math.max(from, open - M.openS), M.introHz], [open, M.lowpassHz, 'exp']];
}

/**
 * A drum hit's gain: its part's level times its velocity (each buffer peaks at 1).
 * @param {DrumEvent} ev
 */
export const drumGain = ev => dbToGain(MIX[ev.part].db) * ev.velocity ** 1.2;

/**
 * An open hat cut by the next closed hat: from its level to zero in 30 ms at `choke`.
 * Null when nothing cuts it (it rings out).
 * @param {DrumEvent} ev
 * @returns {Plan | null}
 */
export function chokePlan(ev) {
  if (ev.part !== 'open' || ev.choke === null) return null;
  const g = drumGain(ev);
  return [[ev.choke, g], [ev.choke + MIX.open.choke, 0]];
}

/**
 * How long each part's voice lasts after its event's time (seconds), with its release:
 * what the voice budget counts.
 * @param {MusicEvent} ev @param {Readonly<Record<string, number>>} drumSeconds each drum buffer's length
 */
export function voiceSpan(ev, drumSeconds) {
  if (ev.part === 'keys') return ev.dur + MIX.keys.release + 0.01;
  if (ev.part === 'bass') return ev.dur + MIX.bass.release + 0.01;
  if (ev.part === 'open' && ev.choke !== null) return Math.min(drumSeconds.open, ev.choke + MIX.open.choke - ev.time);
  return drumSeconds[ev.part];
}
