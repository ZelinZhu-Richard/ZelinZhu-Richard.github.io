// The lo-fi beat: the score as data (tuning, tempo and swing, harmony and voicings, the
// hooks and their variations, every part's notes, the groove, the form, determinism,
// envelopes, the voice budget), its buffers, its level (from the structure and from an
// offline render, on full range and on rough laptop and phone speaker models), how the
// hover notes sit on it, and the WebAudio player's rules against a stand-in AudioContext.
// No browser, no files.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  BAR_S, BEAT_S, BPM, CHORDS, D5, DRUM_PARTS, FEEL, FIFTH, FORM, GHOSTS, HARMONY, HAT_FEEL, HOOKS, INTRO_BARS, JUST_RATIOS, MAX_LATE_S, MELODY_PHRASES, MELODY_RANGE, MIX, MUSIC_SEED,
  OPEN_STEP, PEAK_LIMIT_DB, PENTATONIC, PHRASE_END, RATIOS, ROLL_S, SCALE, SECTION_BARS, SEMITONES, SNARE_STEPS, SPLIT_STEP, SWING, VOICE_BUDGET,
  bassPlan, cents, chokePlan, chordAt, chordOfStep, cutPlan, dbToGain, degree, drumGain, drumsOf, events, harmonyOf, hatFeel, heldBy, introFilterPlan, justHz, keysPlans, kindOf,
  melodyHz, melodyNotes, melodyOf, noteAt, noteHz, parseNote, phraseOk, pitchClass, planValue, pumpPlan, rngFor, sectionEvents, sectionOf, sectionPlan, sectionStart, semitoneApart,
  stepTime, strikeIndex, variantsOf, voiceSpan,
} from '../app/music/score.js';
import { COSINE_WAVE, DRUM_SECONDS, ROOM, SOUND_NAMES, VINYL_HISS, VINYL_SECONDS, renderSound, roomSound, softClip, soundSteps, vinylSound, vinylSteps, warmCurve } from '../app/music/sounds.js';
import { createMusic } from '../app/music/ambient.js';
import { HOVER_RATIOS, HOVER_ROOT_HZ } from '../app/composables/useSound.js';
import { HOVER_NOTES, D5 as ENGINE_D5 } from '../engine/audio/tuning.js';
import { rngFor as engineRng } from '../engine/core/rng.js';
import { fft, hoverMargins, measure, renderLofi, speaker } from '../scripts/lofi-preview.mjs';

const HOUR = 3600;
const piece = events(0, HOUR);
const ofPart = (/** @type {string} */ part) => piece.filter(e => e.part === part);
const near = (/** @type {number} */ a, /** @type {number} */ b, eps = 1e-9) => Math.abs(a - b) <= eps;
/** The grid time of an event: its bar line plus its swung step. */
const gridOf = (/** @type {any} */ e) => e.bar * BAR_S + stepTime(e.step);
/** The bars of an hour. */
const BARS = Math.floor(HOUR / BAR_S);
/** MIDI numbers, for intervals. @param {string} name */
const midi = name => { const [pc, octave] = parseNote(name); return 12 * (octave + 1) + SEMITONES[/** @type {'D'} */ (pc)]; };
/** A phrase's tones from a written hook. @param {readonly { step: number, len: number, note: string }[]} hook */
const tonesOf = hook => hook.map(n => ({ step: n.step, len: n.len, deg: degree(n.note) }));
/** Bessel function of the first kind, by its series. @param {number} n @param {number} x */
function besselJ(n, x) {
  let sum = 0, term = (x / 2) ** n;
  for (let k = 1; k <= n; k++) term /= k;
  for (let k = 0; k < 30; k++) {
    sum += term;
    term *= -((x / 2) ** 2) / ((k + 1) * (k + 1 + n));
  }
  return sum;
}

// ---- tuning ---------------------------------------------------------------------------

test('tuning: the chords in quarter-comma meantone on the hover notes\' D5, the melody on the hover notes\' own just pitches', () => {
  assert.equal(D5, ENGINE_D5);
  assert.ok(near(FIFTH, 5 ** 0.25));
  assert.equal(RATIOS.D, 1);
  assert.ok(near(RATIOS['F#'], 5 / 4), 'four fifths make a pure third');
  for (const [low, high] of [['D4', 'F#4'], ['G3', 'B3'], ['A3', 'C#4'], ['G4', 'B4']]) {
    assert.ok(near(noteHz(high) / noteHz(low), 5 / 4, 1e-12), `${low} to ${high} is 5/4`);
  }
  for (const [low, high] of [['D4', 'A4'], ['A3', 'E4'], ['E4', 'B4'], ['G3', 'D4'], ['B3', 'F#4']]) {
    assert.ok(near(cents(noteHz(high), noteHz(low)), 1200 * Math.log2(1.5) - 5.38, 0.01), `${low} to ${high}: ${cents(noteHz(high), noteHz(low)).toFixed(2)} cents`);
  }
  assert.ok(near(noteHz('D4'), D5 / 2));
  assert.ok(noteHz('C#4') < noteHz('D4') && noteHz('C#5') < D5, 'C# opens its octave, just under D');
  assert.deepEqual(parseNote('F#5'), ['F#', 5]);
  for (const bad of ['F4', 'Bb3', 'D', 'x', 'G#2']) assert.throws(() => noteHz(bad), RangeError, bad);
  for (let d = 0; d < 63; d++) assert.equal(degree(noteAt(d)), d);
  assert.equal(noteAt(degree('B4') + 1), 'C#5');
  // The melody's tuning: the hover notes' ratios, exactly.
  HOVER_NOTES.forEach(hover => assert.ok(near(justHz(hover.name), hover.hz, 1e-9), `${hover.name} ${justHz(hover.name)} = ${hover.hz}`));
  assert.deepEqual(Object.keys(JUST_RATIOS).sort(), [...PENTATONIC].sort());
  assert.throws(() => justHz('G4'), RangeError);
  // Where the chord holds the melody's note, the melody takes the chord's pitch; elsewhere the hover notes'.
  assert.equal(melodyHz('E5', CHORDS['F#m11']), noteHz('E5'), 'F#m11 holds E4');
  assert.equal(melodyHz('E5', CHORDS.Gmaj9), justHz('E5'), 'Gmaj9 has no E');
  assert.equal(melodyHz('D5', CHORDS.Gmaj9), noteHz('D5'));
  assert.ok(near(noteHz('D5'), justHz('D5')) && near(noteHz('F#5'), justHz('F#5')), 'D and F# are the same in both');
  for (const e of ofPart('keys')) {
    const ev = /** @type {any} */ (e);
    if (ev.role !== 'melody') { assert.equal(ev.hz, noteHz(ev.note)); continue; }
    const chord = CHORDS[ev.chord];
    assert.equal(ev.hz, heldBy(chord).has(pitchClass(ev.note)) ? noteHz(ev.note) : justHz(ev.note), `${ev.note} over ${ev.chord}`);
  }
});

test('hover notes are consonant with every note of the piece: no C# anywhere, nothing a semitone or a minor ninth under a hover note', () => {
  assert.ok(PENTATONIC.every(pc => SCALE.includes(pc)));
  for (const hover of HOVER_NOTES) {
    const pc = pitchClass(hover.name);
    assert.ok(PENTATONIC.includes(pc), hover.name);
    const off = Math.abs(cents(hover.hz, noteHz(hover.name)));
    assert.ok(off <= 10.8, `${hover.name} is ${off.toFixed(2)} cents from the chords' ${hover.name}`);
    if (pc === 'D' || pc === 'F#') assert.ok(off < 1e-6, `${hover.name} is exact`);
  }
  // The app's own hover note (no WebGL): the same root, every pitch an octave of a pentatonic note.
  assert.equal(HOVER_ROOT_HZ, D5);
  const hovers = HOVER_RATIOS.map(ratio => HOVER_ROOT_HZ * ratio);
  for (const hz of hovers) {
    const best = Math.min(...PENTATONIC.map(pc => { const c = cents(hz, justHz(`${pc}5`)); return Math.abs(c - 1200 * Math.round(c / 1200)); }));
    assert.ok(best < 1e-6, `${hz.toFixed(2)} Hz is a just pentatonic note`);
  }
  const hoverMidi = [...new Set([...HOVER_NOTES.map(h => midi(h.name)), ...hovers.map(hz => Math.round(69 + 12 * Math.log2(hz / 440)))])];
  // Every note of an hour, in every part: diatonic, never C#, never a minor second, ninth or
  // sixteenth under a hover note, never a semitone over one.
  const notes = new Set(piece.filter(e => e.part === 'keys' || e.part === 'bass').map(e => /** @type {any} */ (e).note));
  for (const chord of Object.values(CHORDS)) for (const n of [...chord.voicing, chord.bass, chord.fifth]) notes.add(n);
  for (const note of notes) {
    assert.ok(SCALE.includes(pitchClass(note)) && pitchClass(note) !== 'C#', note);
    for (const h of hoverMidi) {
      const up = h - midi(note);
      assert.ok(!(up > 0 && up % 12 === 1) && up !== -1, `${note} against hover ${h}: ${up} semitones`);
    }
  }
  assert.ok(notes.size >= 20, `${notes.size} distinct notes`);
  assert.ok(semitoneApart('D', 'C#') && semitoneApart('G', 'F#') && !semitoneApart('D', 'E'));
});

test('the seeded generator is the engine\'s', () => {
  for (const [seed, key] of [[MUSIC_SEED, 'lofi:melody:3'], [7, 'x'], ['a', '']]) {
    const a = rngFor(seed, key), b = engineRng(seed, key);
    for (let i = 0; i < 50; i++) assert.equal(a(), b());
  }
});

// ---- time -----------------------------------------------------------------------------

test('tempo and swing: 76 bpm, swung sixteenths, every part on its grid and a little behind it, the hats in a pocket', () => {
  assert.ok(BPM >= 74 && BPM <= 80);
  assert.ok(SWING >= 0.58 && SWING <= 0.62);
  assert.ok(near(BEAT_S, 60 / BPM) && near(BAR_S, 4 * BEAT_S));
  assert.ok(near(stepTime(1), SWING * BEAT_S / 2), 'the off-sixteenth comes late');
  assert.ok(near(stepTime(2), BEAT_S / 2) && near(stepTime(4), BEAT_S) && near(stepTime(16), BAR_S));
  assert.ok(near(stepTime(3) - stepTime(2), stepTime(1)));
  const late = { kick: [], snare: [], bass: [], keys: [], beat: [], off: [] };
  for (const e of piece.filter(e => e.time < 900)) {
    const off = e.time - gridOf(e);
    if (e.part === 'keys' && /** @type {any} */ (e).role === 'chord') {
      assert.ok(off >= FEEL.keys[0] - 1e-9 && off <= FEEL.keys[1] + ROLL_S[1] + 1e-9, `keys ${off}`);
      late.keys.push(off);
    } else if (e.part === 'keys') assert.ok(off >= FEEL.melody[0] - 1e-9 && off <= FEEL.melody[1] + 1e-9, `melody ${off}`);
    else if (e.part === 'hat' || e.part === 'open') {
      const feel = hatFeel(e.step);
      assert.ok(off >= feel[0] - 1e-9 && off <= feel[1] + 1e-9, `hat on step ${e.step}: ${off}`);
      if (e.step % 4 === 0) late.beat.push(off);
      else if (e.step % 2 === 0) late.off.push(off);
    } else {
      const feel = FEEL[/** @type {'kick'} */ (e.part)];
      assert.ok(off >= feel[0] - 1e-9 && off <= feel[1] + 1e-9, `${e.part} ${off}`);
      if (Object.hasOwn(late, e.part)) late[/** @type {'kick'} */ (e.part)].push(off);
    }
    assert.ok(off <= MAX_LATE_S + 1e-9);
  }
  const mean = (/** @type {number[]} */ v) => v.reduce((a, b) => a + b, 0) / v.length;
  assert.ok(mean(late.snare) >= 0.012 && mean(late.snare) > mean(late.kick) + 0.01, 'the snare drags behind the kick');
  assert.ok(mean(late.keys) > mean(late.kick) && mean(late.bass) > mean(late.kick), 'the keys and the bass lay back');
  assert.ok(mean(late.off) > mean(late.beat) + 0.008, 'the hats\' "and"s drag behind their beats');
  assert.deepEqual([hatFeel(0), hatFeel(2), hatFeel(3)], [HAT_FEEL.beat, HAT_FEEL.off, HAT_FEEL.swung]);
  for (const [a, b] of Object.values(FEEL)) assert.ok(a >= 0 && b > a, 'every part plays at or behind the grid');
});

// ---- harmony --------------------------------------------------------------------------

test('harmony: rooted voicings that say their chord without the bass, no C#, no semitone inside, the top voice moving', () => {
  const minor = ['F#m11', 'Em9', 'Bm11'];
  const shapes = new Set();
  for (const chord of Object.values(CHORDS)) {
    const pcs = chord.voicing.map(pitchClass);
    assert.ok(pcs.every(pc => chord.tones.includes(pc)) && chord.tones.every(pc => pcs.includes(pc) || pc === pitchClass(chord.bass) || pc === pitchClass(chord.fifth)), `${chord.name}: ${chord.voicing} sounds its tones`);
    assert.equal(new Set(pcs).size, pcs.length, `${chord.name}: no doubled tone`);
    assert.equal(pcs[0], chord.root, `${chord.name}: the left hand's root is at the bottom`);
    assert.ok(!pcs.includes('C#') && !chord.tones.includes('C#'), `${chord.name}: no C#`);
    const m = chord.voicing.map(midi);
    assert.ok(m.every((x, i) => i === 0 || x > m[i - 1]), `${chord.name} low to high`);
    for (let i = 0; i < m.length; i++) for (let j = i + 1; j < m.length; j++) assert.ok((m[j] - m[i]) % 12 !== 1, `${chord.name}: ${chord.voicing[i]}-${chord.voicing[j]} is no minor second or ninth`);
    assert.ok(m[0] >= midi('B2') && m.at(-1) <= midi('B4'), `${chord.name} sits between B2 and B4`);
    // Low-interval limits: nothing closer than a fourth under D3, than a third under G3.
    for (let i = 1; i < m.length; i++) {
      const gap = m[i] - m[i - 1];
      if (m[i - 1] < midi('D3')) assert.ok(gap >= 7, `${chord.name}: a ${gap}-semitone gap at the bottom`);
      else if (m[i - 1] < midi('G3')) assert.ok(gap >= 3, `${chord.name}: a ${gap}-semitone gap low down`);
    }
    shapes.add([...pcs].sort().join(' '));
    assert.equal(pitchClass(chord.bass), chord.root);
    assert.equal(parseNote(chord.bass)[1], 2, `${chord.name}: the bass in octave 2`);
    assert.equal(degree(chord.fifth) - degree(chord.bass), chord.name === 'F#m11' ? 3 : 4, `${chord.name}: the fifth over the root (the fourth for F#m11, which has no C#)`);
    assert.ok(chord.avoid.every(pc => !chord.tones.includes(pc)));
    assert.ok(noteHz(chord.bass) < 125 && noteHz(chord.bass) > 70);
    assert.ok(chord.tones.length >= 4, `${chord.name}: a seventh or more, not a triad`);
    assert.ok(Object.isFrozen(chord) && Object.isFrozen(chord.voicing));
  }
  assert.equal(shapes.size, Object.keys(CHORDS).length, 'no two chords share a voicing');
  assert.deepEqual([...FORM], ['A', 'A2', 'B', 'A2']);
  assert.deepEqual(HARMONY.intro.map(b => b.join(' ')), ['Em9', 'A9sus4']);
  assert.deepEqual(HARMONY.A.map(b => b.join(' ')), ['Gmaj9', 'F#m11', 'Em9', 'A9sus4', 'Gmaj9', 'F#m11', 'Em9', 'A9sus4']);
  assert.deepEqual(HARMONY.A2.slice(-2).map(b => b.join(' ')), ['Em9 A9sus4', 'D6/9']);
  assert.deepEqual(HARMONY.B.map(b => b.join(' ')), ['Bm11', 'E9sus4', 'Gmaj7', 'A9sus4', 'Bm11', 'E9sus4', 'Gmaj9', 'A9sus4']);
  for (const kind of /** @type {const} */ (['A', 'A2', 'B'])) {
    const bars = HARMONY[kind];
    assert.equal(bars.length, SECTION_BARS);
    const lastChord = /** @type {string} */ (/** @type {string[]} */ (bars.at(-1)).at(-1));
    assert.ok(!minor.includes(lastChord), `${kind} ends on a major colour, not a minor cadence`);
    assert.ok(bars.filter(b => minor.includes(b[0])).length <= 4, `${kind}: at most half its bars minor`);
    // The top voice has a line: at least three different top notes over the section.
    assert.ok(new Set(bars.map(b => CHORDS[b[0]].voicing.at(-1))).size >= 3, `${kind}: the top voice moves`);
  }
  assert.equal(chordAt(0).name, 'Em9');
  assert.equal(chordAt(BAR_S + 0.01).name, 'A9sus4');
  assert.equal(chordAt(INTRO_BARS * BAR_S + 0.01).name, 'Gmaj9');
  const split = sectionStart(1) + 6; // A2's seventh bar: Em9 then A9sus4
  assert.equal(chordAt(split * BAR_S + 0.1).name, 'Em9');
  assert.equal(chordAt(split * BAR_S + stepTime(SPLIT_STEP) + 0.01).name, 'A9sus4');
  assert.deepEqual(harmonyOf(split).map(h => h.step), [0, SPLIT_STEP]);
  assert.equal(chordOfStep(split, SPLIT_STEP).name, 'A9sus4');
  assert.equal(kindOf(-1), 'intro');
  assert.equal(sectionOf(0), -1);
  assert.equal(sectionOf(INTRO_BARS), 0);
  assert.equal(sectionOf(INTRO_BARS + SECTION_BARS), 1);
});

test('every note belongs to the chord it claims; the bass approaches by step, never from its own root, never a semitone from the chord', () => {
  for (const e of ofPart('keys')) {
    const ev = /** @type {import('../app/music/score.js').KeysEvent} */ (e);
    const chord = CHORDS[ev.chord];
    const bar = harmonyOf(ev.bar);
    const atStep = bar.length > 1 && ev.step >= SPLIT_STEP ? bar[1].chord : bar[0].chord;
    if (ev.role === 'chord') {
      assert.ok(chord.voicing.includes(ev.note), `${ev.note} in ${ev.chord}`);
      // The chord of its step, or the bar's second chord anticipated on the 'a' of 2.
      assert.ok(chord === atStep || (bar.length > 1 && chord === bar[1].chord && ev.step === SPLIT_STEP - 1), `${ev.chord} at bar ${ev.bar} step ${ev.step}`);
    } else {
      assert.equal(chord, atStep, `melody at bar ${ev.bar} step ${ev.step}`);
      assert.ok(melodyNotes(chord).includes(ev.note), `${ev.note} over ${ev.chord}`);
      assert.ok(PENTATONIC.includes(pitchClass(ev.note)) && !chord.avoid.includes(pitchClass(ev.note)));
    }
  }
  let approaches = 0, bySecondChoice = 0;
  for (const e of ofPart('bass')) {
    const ev = /** @type {import('../app/music/score.js').BassEvent} */ (e);
    const chord = CHORDS[ev.chord];
    if (ev.role === 'root') assert.equal(ev.note, chord.bass);
    else if (ev.role === 'fifth') assert.equal(ev.note, chord.fifth);
    else {
      approaches++;
      const target = harmonyOf(ev.bar + 1)[0].chord;
      assert.equal(ev.target, target.bass);
      const step = Math.abs(degree(ev.note) - degree(ev.target)) === 1;
      if (!step) bySecondChoice++;
      assert.ok(step || [4, 2].includes(degree(ev.note) - degree(ev.target)), `${ev.note} leads to ${ev.target}`);
      assert.notEqual(pitchClass(ev.note), chord.root, `bar ${ev.bar}: an approach is never the root it leaves`);
      for (const held of heldBy(chord)) assert.ok(!semitoneApart(held, pitchClass(ev.note)), `bar ${ev.bar}: ${ev.note} is a semitone from ${held} in ${chord.name}`);
      assert.ok(ev.step >= 13, 'an approach note leads into the next bar');
    }
    assert.ok(ev.hz > 60 && ev.hz < 190, `${ev.note}: a bass register`);
  }
  assert.ok(approaches > 300 && bySecondChoice / approaches < 0.4, `${bySecondChoice} of ${approaches} approaches by leap`);
});

// ---- drums ----------------------------------------------------------------------------

test('drums: the kick on 1 in 2-bar cells with a pickup in bar 4, the snare on 2 and 4, swung hats with ghosts, the breaths', () => {
  /** @type {Map<number, any[]>} */
  const byBar = new Map();
  for (const e of piece) if (DRUM_PARTS.includes(e.part)) {
    if (!byBar.has(e.bar)) byBar.set(e.bar, []);
    /** @type {any[]} */ (byBar.get(e.bar)).push(e);
  }
  const seen = { on: 0, drop: 0, half: 0, kickless: 0 };
  for (let bar = 0; bar < BARS; bar++) {
    const hits = byBar.get(bar) || [];
    const kind = drumsOf(bar);
    if (kind === 'none' || kind === 'drop') { assert.equal(hits.length, 0, `bar ${bar} (${kind}) has no drums`); if (kind === 'drop') seen.drop++; continue; }
    seen[kind]++;
    const steps = (/** @type {string} */ part) => hits.filter(h => h.part === part).map(h => h.step);
    const upTo = kind === 'half' ? SPLIT_STEP : 16;
    assert.deepEqual(steps('snare'), SNARE_STEPS.filter(s => s < upTo), `bar ${bar}: the snare on 2 and 4`);
    if (kind === 'kickless') assert.equal(steps('kick').length, 0);
    else assert.equal(steps('kick')[0], 0, `bar ${bar}: the kick on 1`);
    assert.ok(steps('hat').includes(0) && steps('hat').length >= 3, `bar ${bar}: hats`);
    assert.ok(steps('hat').some(s => s % 2 === 1), `bar ${bar}: swung ghost sixteenths on the hats`);
    assert.ok(hits.every(h => h.step < upTo), `bar ${bar}: a half bar stops at beat 3`);
    const index = bar - sectionStart(sectionOf(bar));
    assert.deepEqual(steps('rim'), GHOSTS.filter(g => g[0] === index && g[1] < upTo).map(g => g[1]), `bar ${bar}: the ghost notes sit where they always do`);
    for (const h of hits) {
      assert.ok(h.velocity > 0 && h.velocity <= 1);
      if (h.part === 'open') {
        assert.equal(h.step, OPEN_STEP);
        assert.ok(!steps('hat').some(s => s > OPEN_STEP), 'nothing closes the open hat inside its bar');
        assert.ok(h.choke === null || (near(h.choke, (bar + 1) * BAR_S) && h.choke > h.time), 'cut by the next closed hat');
      }
    }
  }
  assert.ok(seen.drop > 5 && seen.half > 5 && seen.kickless > 5 && seen.on > 800, JSON.stringify(seen));
  // The groove loops: within a section the kick repeats every two bars (bars 1 3 5 7 alike,
  // bars 2 and 6 alike), bar 4 adds a pickup, and the bass hits with the kick.
  let locked = 0, bassAfterOne = 0;
  for (let s = 0; s < 120; s++) {
    const first = sectionStart(s);
    const kicks = (/** @type {number} */ k) => (byBar.get(first + k) || []).filter(h => h.part === 'kick').map(h => h.step).join(',');
    if (sectionPlan(s).end !== 'kickless') assert.equal(kicks(0), kicks(2), `section ${s}: bars 1 and 3`);
    assert.equal(kicks(0), kicks(4), `section ${s}: bars 1 and 5`);
    assert.equal(kicks(1), kicks(5), `section ${s}: bars 2 and 6`);
    assert.ok([13, 15].some(p => kicks(3).split(',').includes(String(p))), `section ${s}: a pickup in bar 4`);
    for (let k = 0; k < 6; k++) {
      if (harmonyOf(first + k).length > 1) continue;
      const kickSteps = kicks(k).split(',').map(Number);
      for (const b of ofPart('bass').filter(e => e.bar === first + k && e.step > 0 && /** @type {any} */ (e).role !== 'approach')) {
        bassAfterOne++;
        if (kickSteps.includes(b.step)) locked++;
      }
    }
  }
  assert.ok(locked / bassAfterOne > 0.95, `the bass hits with the kick: ${locked} of ${bassAfterOne}`);
  const kicks = ofPart('kick').map(e => e.time);
  for (let i = 1; i < kicks.length; i++) assert.ok(kicks[i] - kicks[i - 1] >= 0.15, 'kicks at least 0.15 s apart');
  // A third of the hats fall on swung sixteenths: the swing is heard.
  const hats = ofPart('hat');
  const odd = hats.filter(e => e.step % 2 === 1);
  assert.ok(odd.length / hats.length > 0.28, `${odd.length} of ${hats.length} hats swung`);
  for (const h of odd.slice(0, 50)) assert.ok(near(gridOf(h) - (h.bar * BAR_S + stepTime(h.step - 1)), SWING * BEAT_S / 2));
  // Each part's hits are spread: no two of one part within 100 ms.
  for (const part of DRUM_PARTS) {
    const t = ofPart(part).map(e => e.time);
    for (let i = 1; i < t.length; i++) assert.ok(t[i] - t[i - 1] > 0.1, `${part} at ${t[i]}`);
  }
});

// ---- melody ---------------------------------------------------------------------------

test('melody: written hooks that come back, varied by one ornament at a time, singable, in range, with rests', () => {
  // Each hook keeps the rules over the chords it is written for.
  const first = { A: sectionStart(0), A2: sectionStart(1), B: sectionStart(2) };
  for (const [kind, list] of /** @type {const} */ ([['A', [HOOKS.A.call, HOOKS.A.answer, HOOKS.A.again, HOOKS.A.close]], ['A2', [HOOKS.A.call, HOOKS.A.answer, HOOKS.A.again, HOOKS.A.land]], ['B', [HOOKS.B.call, HOOKS.B.answer, HOOKS.B.again, HOOKS.B.close]]])) {
    list.forEach((hook, p) => {
      assert.ok(phraseOk(tonesOf(hook), first[kind] + 2 * p), `${kind} phrase ${p} keeps the rules`);
      assert.ok(variantsOf(tonesOf(hook), first[kind] + 2 * p).length >= 5, `${kind} phrase ${p} has ornaments to vary by`);
    });
  }
  assert.equal(HOOKS.A.land.at(-1)?.note, 'D5', 'A2 lands home on D5');
  assert.ok(phraseOk(tonesOf(HOOKS.A.answer), 0), 'the intro\'s answer fits Em9 | A9sus4');
  const lo = degree(MELODY_RANGE[0]), hi = degree(MELODY_RANGE[1]);
  const moves = new Map();
  let notes = 0, calls = 0, plainCalls = 0;
  for (let s = 0; s < 80; s++) {
    const melody = melodyOf(s);
    const plan = sectionPlan(s);
    assert.deepEqual([...new Set(melody.map(n => n.phrase))], [...MELODY_PHRASES[plan.melody]], `section ${s}`);
    for (const p of MELODY_PHRASES[plan.melody]) {
      const tones = melody.filter(n => n.phrase === p).map(n => ({ step: (n.bar - sectionStart(s) - 2 * p) * 16 + n.step, len: n.len, deg: degree(n.note) }));
      assert.ok(phraseOk(tones, sectionStart(s) + 2 * p), `section ${s} phrase ${p}`);
      assert.ok(tones.every(n => n.step + n.len <= PHRASE_END), 'every phrase leaves its last beat and a half empty');
      const hooks = plan.kind === 'B' ? [HOOKS.B.call, HOOKS.B.answer, HOOKS.B.again, HOOKS.B.close] : [HOOKS.A.call, HOOKS.A.answer, HOOKS.A.again, plan.kind === 'A2' ? HOOKS.A.land : HOOKS.A.close];
      const variants = variantsOf(tonesOf(hooks[p]), sectionStart(s) + 2 * p);
      assert.ok(variants.some(v => v.length === tones.length && v.every((n, i) => n.step === tones[i].step && n.len === tones[i].len && n.deg === tones[i].deg)), `section ${s} phrase ${p}: the hook or the hook with one ornament`);
      if (p === 0) { calls++; if (tones.length === hooks[0].length && tones.every((n, i) => n.deg === degree(hooks[0][i].note) && n.step === hooks[0][i].step)) plainCalls++; }
      for (let i = 0; i < tones.length; i++) {
        assert.ok(tones[i].deg >= lo && tones[i].deg <= hi, 'in range');
        if (i) { const move = Math.abs(tones[i].deg - tones[i - 1].deg); moves.set(move, (moves.get(move) || 0) + 1); }
        notes++;
      }
    }
  }
  assert.ok(plainCalls / calls >= 0.6, `the call comes back as written in ${plainCalls} of ${calls} sections`);
  const total = [...moves.values()].reduce((a, b) => a + b, 0);
  const steps = (moves.get(1) || 0) + (moves.get(2) || 0);
  assert.ok(steps / total > 0.6, `steps of one or two: ${(100 * steps / total).toFixed(0)} %`);
  assert.ok(((moves.get(0) || 0)) / total < 0.1, 'repeated notes are few');
  assert.ok(notes > 1000);
  // Rests: the melody sounds less than half the time.
  const melodyTime = ofPart('keys').filter(e => /** @type {any} */ (e).role === 'melody').reduce((a, e) => a + /** @type {any} */ (e).dur, 0);
  assert.ok(melodyTime / HOUR < 0.48, `the melody sounds ${(100 * melodyTime / HOUR).toFixed(0)} % of the time`);
  // No section's tune comes back within four minutes, for this seed and others.
  const fourMinutes = Math.ceil(240 / (SECTION_BARS * BAR_S));
  for (const seed of [MUSIC_SEED, 'another', 7]) {
    const tunes = Array.from({ length: 100 }, (_, s) => melodyOf(s, seed).map(n => `${n.bar - sectionStart(s)}:${n.step}:${n.len}:${n.note}`).join(' '));
    tunes.forEach((tune, s) => {
      if (!tune) return;
      for (let k = Math.max(0, s - fourMinutes); k < s; k++) assert.notEqual(tunes[k], tune, `seed ${seed}: section ${s} repeats section ${k}`);
    });
  }
});

// ---- form -----------------------------------------------------------------------------

test('form: two bars of keys alone with the hook from the first second, then A A2 B A2 with something changing every 8 or 16 bars', () => {
  const intro = piece.filter(e => e.time < INTRO_BARS * BAR_S);
  assert.ok(intro.length >= 8 && intro.every(e => e.part === 'keys'), 'the intro is the keys alone');
  const firstTune = intro.find(e => /** @type {any} */ (e).role === 'melody');
  assert.ok(firstTune && firstTune.time < 0.5, `the hook starts at ${firstTune?.time.toFixed(2)} s`);
  assert.deepEqual(melodyOf(-1).map(n => n.note), HOOKS.A.answer.map(n => n.note));
  assert.ok(intro.filter(e => /** @type {any} */ (e).role === 'chord').every(e => /** @type {any} */ (e).velocity > 0.3), 'the intro\'s chords at the groove\'s level');
  const entry = piece.filter(e => e.bar === INTRO_BARS);
  assert.ok(entry.some(e => e.part === 'kick' && e.step === 0) && entry.some(e => e.part === 'bass' && e.step === 0), 'drums and bass come in on bar 3');
  assert.equal(sectionPlan(0).melody, 'full', 'the first section has the whole hook');
  const plans = Array.from({ length: Math.floor((BARS - INTRO_BARS) / SECTION_BARS) }, (_, s) => sectionPlan(s));
  plans.forEach((p, s) => assert.equal(p.kind, FORM[s % 4]));
  for (let s = 0; s + 1 < plans.length; s += 2) {
    const pair = [plans[s], plans[s + 1]];
    assert.ok(pair.some(p => p.end !== 'on') || pair.some(p => p.melody !== 'full') || pair[0].hats !== pair[1].hats, `sections ${s}-${s + 1}: a breath in 16 bars`);
  }
  for (const p of plans) if (p.section % 2 === 1) assert.ok(p.end === 'drop' || p.end === 'half', 'every second section ends with the drums out');
  assert.ok(plans.some(p => p.melody === 'rest') && plans.some(p => p.melody === 'answers'), 'the melody rests now and then');
  assert.ok(plans.every((p, i) => i === 0 || !(p.melody === 'rest' && plans[i - 1].melody === 'rest')));
  assert.ok(new Set(plans.map(p => p.hats)).size === 2, 'the hats change');
  assert.ok(new Set(plans.map(p => `${p.comp}:${p.kicks}`)).size >= 6, 'the comping and kick cells change from section to section');
  // Sections never repeat: compare each one's notes and hits relative to its start.
  const shapeOf = (/** @type {number} */ s) => sectionEvents(s).map(e => `${e.part}:${e.bar - sectionStart(s)}:${e.step}:${'note' in e ? e.note : ''}`).join(' ');
  const shapes = Array.from({ length: 24 }, (_, s) => shapeOf(s));
  assert.equal(new Set(shapes).size, shapes.length, 'every 8 bars are new');
});

test('deterministic: the same seed gives the same piece, a window gives the same events, another seed another tune', () => {
  assert.deepEqual(events(0, 300), events(0, 300));
  assert.deepEqual(events(0, 300, MUSIC_SEED), events(0, 300));
  const whole = events(0, 400);
  for (const [a, b] of [[100, 200], [33.3, 33.9], [BAR_S * 10, BAR_S * 11], [0, 0.05]]) {
    assert.deepEqual(events(a, b), whole.filter(e => e.time >= a && e.time < b), `${a}..${b}`);
  }
  // Windows that tile the piece, as the scheduler asks for it, give the whole piece once.
  const tiled = [];
  for (let t = 0; t < 400; t += 0.25) tiled.push(...events(t, Math.min(400, t + 0.25)));
  assert.deepEqual(tiled, whole);
  const other = events(0, 300, 'another');
  const tune = (/** @type {any[]} */ list) => list.filter(e => e.role === 'melody').map(e => e.note).join(' ');
  assert.notEqual(tune(other), tune(events(0, 300)));
  for (const e of other) if (e.part === 'keys') assert.ok(harmonyOf(e.bar).some(h => h.chord.name === /** @type {any} */ (e).chord), 'the harmony is the same for any seed');
  assert.equal(events(5, 5).length, 0);
  assert.throws(() => events(5, 1), RangeError);
  assert.throws(() => events(Number.NaN, 1), RangeError);
  assert.throws(() => sectionPlan(-1), RangeError);
  assert.throws(() => sectionEvents(-2), RangeError);
  assert.throws(() => harmonyOf(-1), RangeError);
});

// ---- envelopes ------------------------------------------------------------------------

test('envelopes: every voice rises from zero and returns to it by ramps; releases are soft; the FM never cancels the fundamental', () => {
  const check = (/** @type {any[]} */ plan, /** @type {string} */ name, edge = 0) => {
    assert.equal(plan[0][1], edge, `${name} starts at ${edge}`);
    assert.equal(plan.at(-1)[1], edge, `${name} ends at ${edge}`);
    for (let i = 1; i < plan.length; i++) assert.ok(plan[i][0] > plan[i - 1][0], `${name}: times rise`);
    for (const [, v, kind] of plan) if (kind === 'exp') assert.ok(v > 0, `${name}: an exponential ramp never targets zero`);
  };
  const keys = ofPart('keys').slice(0, 400);
  for (const e of keys) {
    const ev = /** @type {import('../app/music/score.js').KeysEvent} */ (e);
    const p = keysPlans(ev);
    check(p.amp, `keys ${ev.note}`);
    check(p.depth, `fm ${ev.note}`);
    check(p.tine, `tine ${ev.note}`);
    const end = ev.time + ev.dur;
    assert.ok(planValue(p.amp, end) > 0, 'held to its end, not cut');
    assert.ok(p.amp.at(-1)[0] - end >= MIX.keys.release, 'then a release of 0.32 s');
    assert.ok(p.amp[1][0] - ev.time >= 0.0025 - 1e-12, 'an attack of at least 2.5 ms');
    assert.ok(p.depth.at(-1)[0] <= p.amp.at(-1)[0] + 1e-9, 'the FM ends with the note');
    assert.ok(near(p.depth[1][1] / ev.hz, strikeIndex(ev.velocity), 1e-9));
    assert.ok(p.tineHz < 4000, 'the tine stays under 4 kHz');
  }
  // The 1:1 pair's harmonics: H1 = J0 - J2, H2 = J1 + J3. From the floor to the hardest strike
  // the fundamental leads (no hollow, octave-heavy attack), and at the floor the 2nd harmonic
  // stays 5 to 10 dB under it, as a pickup keeps it.
  const harmonic1 = (/** @type {number} */ b) => besselJ(0, b) - besselJ(2, b), harmonic2 = (/** @type {number} */ b) => besselJ(1, b) + besselJ(3, b);
  assert.ok(near(besselJ(0, 1.84) - besselJ(2, 1.84), 0, 0.01), 'the null the old index ran into');
  assert.ok(strikeIndex(1) <= 1.1 && strikeIndex(0) === MIX.keys.index.floor);
  for (let v = 0; v <= 1.0001; v += 0.05) assert.ok(harmonic1(strikeIndex(v)) > 1.15 * harmonic2(strikeIndex(v)), `velocity ${v.toFixed(2)}: index ${strikeIndex(v).toFixed(2)}`);
  const floorDb = 20 * Math.log10(harmonic2(MIX.keys.index.floor) / harmonic1(MIX.keys.index.floor));
  assert.ok(floorDb > -10 && floorDb < -5, `the sustained 2nd harmonic at ${floorDb.toFixed(1)} dB`);
  const soft = keysPlans({ ...(/** @type {any} */ (keys[0])), velocity: 0.3 }), hard = keysPlans({ ...(/** @type {any} */ (keys[0])), velocity: 0.9 });
  assert.ok(hard.depth[1][1] > 1.2 * soft.depth[1][1] && hard.amp[1][1] > soft.amp[1][1] && hard.tine[1][1] > 2 * soft.tine[1][1], 'a harder note is louder and brighter');
  for (const e of ofPart('bass').slice(0, 200)) {
    const plan = bassPlan(/** @type {any} */ (e));
    check(plan, `bass ${/** @type {any} */ (e).note}`);
    assert.ok(plan.at(-1)[0] - (e.time + /** @type {any} */ (e).dur) >= MIX.bass.release);
  }
  const pump = pumpPlan(10);
  check(pump, 'pump', 1);
  assert.ok(near(Math.min(...pump.map(p => p[1])), dbToGain(MIX.pump.db)));
  const open = ofPart('open').find(e => /** @type {any} */ (e).choke !== null);
  const choke = /** @type {any[]} */ (chokePlan(/** @type {any} */ (open)));
  assert.ok(near(choke[0][1], drumGain(/** @type {any} */ (open))) && choke.at(-1)[1] === 0 && near(choke.at(-1)[0] - choke[0][0], MIX.open.choke));
  assert.equal(chokePlan(/** @type {any} */ (ofPart('hat')[0])), null);
  // The intro's low-pass: muffled, opening over the last two beats as the beat comes in.
  const intro = introFilterPlan(0);
  assert.equal(planValue(intro, 1), MIX.master.introHz);
  assert.equal(planValue(intro, INTRO_BARS * BAR_S - 2 * BEAT_S), MIX.master.introHz);
  assert.ok(planValue(intro, INTRO_BARS * BAR_S - BEAT_S) > MIX.master.introHz && planValue(intro, INTRO_BARS * BAR_S - BEAT_S) < MIX.master.lowpassHz);
  assert.equal(planValue(intro, INTRO_BARS * BAR_S), MIX.master.lowpassHz);
  assert.deepEqual(introFilterPlan(INTRO_BARS * BAR_S + 1), [[INTRO_BARS * BAR_S + 1, MIX.master.lowpassHz]]);
  assert.ok(MIX.master.introHz >= 1200 && MIX.master.introHz <= 2500, 'muffled, but still there on a phone');
  // Cutting a plan keeps its value where it cuts.
  const plan = /** @type {any} */ ([[0, 0], [1, 1], [3, 0.01, 'exp']]);
  for (const t of [0.5, 1, 2, 2.9]) assert.ok(near(planValue(cutPlan(plan, t), t), planValue(plan, t), 1e-12));
  assert.equal(planValue(null, 1), 0);
});

// ---- the voice budget -----------------------------------------------------------------

test('voices: an hour never needs more than the budget at once', () => {
  /** @type {[number, number, string][]} */
  const points = [];
  for (const e of piece) {
    const group = e.part === 'keys' ? 'keys' : e.part === 'bass' ? 'bass' : 'drums';
    points.push([e.time, 1, group], [e.time + voiceSpan(e, DRUM_SECONDS), -1, group]);
  }
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const now = { keys: 0, bass: 0, drums: 0 }, most = { keys: 0, bass: 0, drums: 0, total: 0 };
  for (const [, d, group] of points) {
    now[/** @type {'keys'} */ (group)] += d;
    most[/** @type {'keys'} */ (group)] = Math.max(most[/** @type {'keys'} */ (group)], now[/** @type {'keys'} */ (group)]);
    most.total = Math.max(most.total, now.keys + now.bass + now.drums);
  }
  for (const key of /** @type {const} */ (['keys', 'bass', 'drums', 'total'])) assert.ok(most[key] <= VOICE_BUDGET[key], `${key}: ${most[key]} at once, budget ${VOICE_BUDGET[key]}`);
  assert.ok(most.keys >= 6, 'the budget is not vacuous');
});

// ---- buffers --------------------------------------------------------------------------

/** Share of a buffer's energy between lo and hi Hz (one FFT over its length). @param {Float32Array} x @param {number} sr @param {number} lo @param {number} hi */
function share(x, sr, lo, hi) {
  let size = 1;
  while (size < x.length) size <<= 1;
  const re = new Float64Array(size), im = new Float64Array(size);
  re.set(x);
  fft(re, im);
  let part = 0, all = 0;
  for (let k = 1; k < size / 2; k++) {
    const p = re[k] * re[k] + im[k] * im[k], hz = k * sr / size;
    all += p;
    if (hz >= lo && hz < hi) part += p;
  }
  return part / all;
}

test('buffers: each drum sound starts and ends at zero, peaks at 1, has no DC; the kick knocks, the snare is dull; the vinyl loops seamlessly in slices; the room decays', () => {
  for (const sr of [44100, 48000]) {
    for (const name of SOUND_NAMES.filter(n => n !== 'room' && n !== 'vinyl')) {
      const [x] = renderSound(name, sr);
      const part = name.startsWith('hat') ? 'hat' : name;
      assert.equal(x.length, Math.round(DRUM_SECONDS[/** @type {'kick'} */ (part)] * sr), name);
      assert.ok(x.every(Number.isFinite));
      assert.equal(x[0], 0, `${name} starts at zero`);
      assert.equal(Math.abs(x.at(-1) ?? 1), 0, `${name} ends at zero`);
      let peak = 0, sum = 0;
      for (const v of x) { peak = Math.max(peak, Math.abs(v)); sum += v; }
      assert.ok(Math.abs(peak - 1) < 1e-6, `${name} peaks at 1`);
      assert.ok(Math.abs(sum / x.length) < 0.02, `${name} DC ${sum / x.length}`);
    }
    // The kick carries a knock a laptop can play and a beater a phone can; the snare's noise stays dull.
    const [kick] = renderSound('kick', sr), [snare] = renderSound('snare', sr);
    assert.ok(share(kick, sr, 150, 600) > 0.12, `kick 150-600 Hz: ${(100 * share(kick, sr, 150, 600)).toFixed(1)} %`);
    assert.ok(share(kick, sr, 600, 3000) > 0.002, `kick 0.6-3 kHz: ${(100 * share(kick, sr, 600, 3000)).toFixed(2)} %`);
    assert.ok(share(kick, sr, 0, 80) < 0.5, 'the kick\'s sub tail is short');
    assert.ok(share(snare, sr, 4000, sr / 2) < 0.08, `snare above 4 kHz: ${(100 * share(snare, sr, 4000, sr / 2)).toFixed(1)} %`);
    assert.ok(share(snare, sr, 150, 400) > 0.5, 'the snare leans on its tone');
    // The vinyl: two channels, hiss at its RMS with crackle on top, a loop seam like any other pair of samples.
    const vinyl = vinylSound(sr);
    assert.equal(vinyl.length, 2);
    for (const ch of vinyl) {
      assert.equal(ch.length, Math.round(VINYL_SECONDS * sr));
      let e = 0, peak = 0, diff = 0;
      for (let i = 0; i < ch.length; i++) { e += ch[i] * ch[i]; peak = Math.max(peak, Math.abs(ch[i])); if (i) diff += (ch[i] - ch[i - 1]) ** 2; }
      const rms = Math.sqrt(e / ch.length);
      assert.ok(rms > 0.95 * VINYL_HISS && rms < 1.6 * VINYL_HISS, `hiss RMS ${rms}`);
      assert.ok(peak / rms > 6, `crackle stands out of the hiss: ${(peak / rms).toFixed(1)}`);
      assert.ok(Math.abs(ch[0] - ch[ch.length - 1]) < 4 * Math.sqrt(diff / ch.length), 'no click at the seam');
    }
    // The room: decorrelated channels, a silent pre-delay, a decay, a clean end, unit energy at 48 kHz.
    const room = roomSound(sr);
    for (const h of room) {
      assert.equal(h.length, Math.round(ROOM.seconds * sr));
      assert.equal(h[0], 0);
      assert.equal(h.at(-1), 0);
      let energy = 0, first = 0, last = 0;
      const w = Math.round(0.2 * sr);
      for (let i = 0; i < h.length; i++) { energy += h[i] * h[i]; if (i < w) first += h[i] * h[i]; if (i >= h.length - w) last += h[i] * h[i]; }
      assert.ok(Math.abs(energy - 48000 / sr) < 1e-5);
      assert.ok(10 * Math.log10(last / first) < -40, 'it decays');
    }
    let dot = 0;
    for (let i = 0; i < room[0].length; i++) dot += room[0][i] * room[1][i];
    assert.ok(Math.abs(dot) / (48000 / sr) < 0.15, 'the room is wide');
  }
  // The vinyl is made in slices (one task each in the player), the same samples either way.
  const job = vinylSteps(48000);
  let slices = 0, step;
  while (!(step = job.next()).done) slices++;
  assert.ok(slices >= 30, `${slices} slices`);
  assert.deepEqual(step.value, vinylSound(48000));
  let one = 0;
  for (const _ of soundSteps('kick', 48000)) one++;
  assert.equal(one, 0, 'a short sound is one task');
  assert.deepEqual(renderSound('snare', 22050), renderSound('snare', 22050));
  assert.throws(() => renderSound('cowbell', 48000), RangeError);
  assert.throws(() => renderSound('kick', 1000), RangeError);
  assert.deepEqual([...COSINE_WAVE.real], [0, 1], 'the modulator is a cosine');
});

// ---- level ----------------------------------------------------------------------------

test('level: the soft clip caps the output under -6 dBFS; the warmth curve is gentle; the master chain is Butterworth; the duck is quick', () => {
  const curve = softClip(MIX.master.drive);
  const ceiling = Math.max(...curve.map(Math.abs));
  assert.ok(ceiling <= dbToGain(PEAK_LIMIT_DB), `the clip's ceiling ${(20 * Math.log10(ceiling)).toFixed(2)} dBFS`);
  assert.equal(PEAK_LIMIT_DB, -6);
  for (let i = 1; i < curve.length; i++) assert.ok(curve[i] > curve[i - 1], 'monotone');
  for (let i = 0; i < curve.length; i++) assert.ok(near(curve[i], -curve[curve.length - 1 - i], 1e-6), 'odd: no DC of its own');
  const mid = (curve.length - 1) / 2;
  assert.ok(near((curve[mid + 1] - curve[mid - 1]) / (4 / (curve.length - 1)), 1, 1e-3), 'unity gain for small signals');
  const warm = warmCurve(MIX.keys.warmth);
  assert.equal(warm[(warm.length - 1) / 2], 0, 'silence stays silence');
  for (let i = 1; i < warm.length; i++) assert.ok(warm[i] > warm[i - 1], 'the warmth curve is monotone');
  assert.ok(MIX.keys.warmth > 0 && MIX.keys.warmth <= 0.5);
  assert.throws(() => warmCurve(0.8), RangeError);
  assert.ok(MIX.master.qDb <= 20 * Math.log10(Math.SQRT1_2) + 1e-9);
  assert.ok(MIX.master.lowpassHz >= 4000 && MIX.master.lowpassHz <= 6000, 'a warm low-pass at 4 to 6 kHz');
  assert.ok(MIX.master.highpassHz >= 20 && MIX.master.highpassHz <= 60);
  assert.ok(MIX.duck.db < 0 && MIX.duck.db >= -3, 'the whole music dips a couple of dB');
  assert.ok(MIX.duck.dipDb < 0 && MIX.duck.dipDb >= -8 && MIX.duck.dipHz >= 500 && MIX.duck.dipHz <= 1500, 'and a few more around the hover notes\' band');
  assert.ok(MIX.duck.attack <= 0.01, 'within 10 ms, under the bell\'s strike');
  assert.ok(MIX.pump.db < 0 && MIX.pump.db >= -4, 'the pump is light');
  assert.ok(MIX.tremolo.depth <= 0.16 && near(MIX.tremolo.hz, BPM / 60), 'a gentle tremolo, one sway per beat');
  assert.ok(MIX.master.fadeIn >= 1.5 && MIX.master.fadeIn <= 2.5 && MIX.master.fadeOut === 1.5);
});

/** Loudest 50 ms RMS (dBFS), in 12.5 ms hops. @param {ArrayLike<number>} x @param {number} sr */
function loudest(x, sr) {
  const w = Math.round(0.05 * sr), hop = Math.round(0.0125 * sr);
  let best = 0;
  for (let a = 0; a + w <= x.length; a += hop) {
    let e = 0;
    for (let i = a; i < a + w; i++) e += x[i] * x[i];
    best = Math.max(best, e / w);
  }
  return 10 * Math.log10(best || 1e-30);
}

test('level: an offline render sits at -24 to -21 dBFS RMS, peaks under -6, nothing harsh, the groove there on a laptop, the hover notes on top', () => {
  const sr = 22050;
  const from = sectionStart(1) * BAR_S;
  const render = renderLofi({ seconds: 26, sampleRate: sr, from });
  const m = measure(render.left, render.right, sr);
  assert.ok(m.windowsDb.median >= -24.5 && m.windowsDb.median <= -21, `median RMS on 400 ms ${m.windowsDb.median.toFixed(1)} dBFS`);
  assert.ok(m.windowsDb.loudest <= -16, `loudest ${m.windowsDb.loudest.toFixed(1)} dBFS`);
  assert.ok(m.peakDb <= PEAK_LIMIT_DB - 0.3, `peak ${m.peakDb.toFixed(2)} dBFS`);
  assert.ok(m.dc.every(v => Math.abs(v) < 1e-3), `DC ${m.dc}`);
  const [sub, low, mids, presence, air] = m.bands;
  assert.ok(sub > 0.2 && sub < 0.42, `under 120 Hz: ${(100 * sub).toFixed(0)} %: present, not boomy`);
  assert.ok(low + mids > 0.55 && mids > 0.12, `120 Hz to 2 kHz: ${(100 * (low + mids)).toFixed(0)} %, 500 Hz to 2 kHz ${(100 * mids).toFixed(0)} %`);
  assert.ok(presence < 0.05 && air < 0.005, `2 to 6 kHz ${(100 * presence).toFixed(1)} %, above 6 kHz ${(100 * air).toFixed(2)} %`);
  assert.ok(Math.abs(m.tempo - BPM) < 1, `tempo from onsets ${m.tempo.toFixed(1)} bpm`);
  const rms = (/** @type {ArrayLike<number>} */ x) => { let e = 0; for (let i = 0; i < x.length; i++) e += x[i] * x[i]; return Math.sqrt(e / x.length); };
  const parts = Object.fromEntries(Object.entries(render.stems).map(([k, x]) => [k, rms(x)]));
  assert.ok(parts.hats < parts.snare && parts.vinyl < parts.hats, 'hats quiet, the record quieter');
  // On full range the snare never cracks over the keys; on a laptop the kick and the bass are
  // within reach of the keys (the head-nod is there), and the keys lead.
  const full = Object.fromEntries(['keys', 'bass', 'kick', 'snare'].map(k => [k, loudest(render.stems[k], sr)]));
  assert.ok(full.snare <= full.keys + 1, `snare ${full.snare.toFixed(1)} against keys ${full.keys.toFixed(1)} dBFS`);
  const laptop = Object.fromEntries(['keys', 'bass', 'kick', 'snare'].map(k => [k, loudest(speaker(render.stems[k], sr, 200), sr)]));
  assert.ok(laptop.kick >= laptop.keys - 6, `laptop: kick ${laptop.kick.toFixed(1)} against keys ${laptop.keys.toFixed(1)} dBFS`);
  assert.ok(laptop.bass >= laptop.keys - 10, `laptop: bass ${laptop.bass.toFixed(1)} against keys ${laptop.keys.toFixed(1)} dBFS`);
  assert.ok(rms(speaker(render.stems.keys, sr, 200)) > rms(speaker(render.stems.bass, sr, 200)), 'the keys lead on a laptop');
  // Each hover note clears the ducked music in its fundamental's band nearly everywhere.
  const at = [];
  for (let t = 1; t < 25.5; t += 0.25) at.push(t);
  for (const note of hoverMargins(render, at)) {
    const sorted = [...note.fundamental].sort((a, b) => a - b);
    const under = sorted.filter(v => v < 0).length / sorted.length;
    assert.ok(sorted[sorted.length >> 1] > 6 && under <= 0.05, `${note.name}: median ${sorted[sorted.length >> 1].toFixed(1)} dB, under the music ${(100 * under).toFixed(0)} %`);
  }
});

test('music modules stay pure: no Math.random, no packages; the score and the sounds touch no browser global', async () => {
  const strip = (/** @type {string} */ s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
  for (const file of ['score.js', 'sounds.js', 'ambient.js']) {
    const source = strip(await readFile(new URL(`../app/music/${file}`, import.meta.url), 'utf8'));
    for (const m of source.matchAll(/\bfrom\s*['"]([^'"]+)['"]/g)) assert.ok(/^\.\/(?:score|sounds)\.js$/.test(m[1]), `${file} imports ${m[1]}`);
    if (file === 'score.js') assert.ok(!/\bfrom\s*['"]/.test(source), 'score.js imports nothing');
    assert.ok(!/\bimport\s*\(/.test(source), `${file} has a dynamic import`);
    assert.ok(!/Math\.random/.test(source), `${file} uses Math.random`);
    if (file !== 'ambient.js') assert.ok(!/\b(?:window|document|globalThis|AudioContext|performance|setTimeout)\b/.test(source), `${file} touches a browser global`);
    assert.ok(!/\bnew\s+(?:webkit)?AudioContext\b/.test(source), `${file} makes an AudioContext`);
  }
  const sound = strip(await readFile(new URL('../app/composables/useSound.js', import.meta.url), 'utf8'));
  assert.match(sound, /lastHover = now;\s*music\?\.duck\(\);/, 'a hover note ducks the music');
});

// ---------------------------------------------------------------------------------------
// The player, against a stand-in AudioContext with a manual clock and a manual timer.

function fakeWebAudio({ state = 'running', sampleRate = 48000 } = {}) {
  /** @type {any[]} */
  const nodes = [];
  /** Sources started and not yet ended. @type {Set<any>} */
  const pending = new Set();
  class Param {
    /** @param {any} owner @param {number} v */
    constructor(owner, v) { this.owner = owner; this.value = v; /** @type {any[]} */ this.calls = []; /** @type {any[]} */ this.inputs = []; }
    /** @param {number} v @param {number} t */ setValueAtTime(v, t) { this.calls.push(['set', v, t]); }
    /** @param {number} v @param {number} t */ linearRampToValueAtTime(v, t) { this.calls.push(['linear', v, t]); }
    /** @param {number} v @param {number} t */ exponentialRampToValueAtTime(v, t) { if (!(v > 0)) throw new RangeError('exp to zero'); this.calls.push(['exp', v, t]); }
    /** @param {number} v @param {number} t @param {number} c */ setTargetAtTime(v, t, c) { this.calls.push(['target', v, t, c]); }
    /** @param {number} t */ cancelScheduledValues(t) { this.calls.push(['cancel', t]); }
  }
  class Node {
    /** @param {any} ctx @param {string} kind */
    constructor(ctx, kind) { this.context = ctx; this.kind = kind; /** @type {any[]} */ this.outputs = []; /** @type {any[]} every connection ever made */ this.links = []; this.disconnected = false; nodes.push(this); }
    /** @param {any} target */ connect(target) { this.outputs.push(target); this.links.push(target); if (target instanceof Param) target.inputs.push(this); return target; }
    /** @param {any} [target] */
    disconnect(target) {
      if (target === undefined) {
        for (const o of this.outputs) if (o instanceof Param) o.inputs.splice(o.inputs.indexOf(this), 1);
        this.outputs = [];
        this.disconnected = true;
        return;
      }
      const i = this.outputs.indexOf(target);
      if (i < 0) throw new Error('not connected');
      this.outputs.splice(i, 1);
      if (target instanceof Param) target.inputs.splice(target.inputs.indexOf(this), 1);
    }
  }
  class Source extends Node {
    /** @param {any} ctx @param {string} kind */
    constructor(ctx, kind) { super(ctx, kind); this.startedAt = null; this.stoppedAt = null; /** @type {(() => void) | null} */ this.onended = null; this.ended = false; }
    /** @param {number} t */ start(t = 0) { if (this.startedAt !== null) throw new Error('started twice'); this.startedAt = t; pending.add(this); }
    /** @param {number} t */ stop(t = 0) { if (this.startedAt === null) throw new Error('stop before start'); this.stoppedAt = t; }
  }
  class FakeContext {
    constructor() {
      this.sampleRate = sampleRate;
      this.state = state;
      this.currentTime = 0;
      this.destination = new Node(this, 'destination');
      /** @type {string[]} */ this.calls = [];
      this.nodes = nodes;
    }
    createGain() { const n = /** @type {any} */ (new Node(this, 'gain')); n.gain = new Param(n, 1); return n; }
    createOscillator() {
      const n = /** @type {any} */ (new Source(this, 'oscillator'));
      n.type = 'sine'; n.frequency = new Param(n, 440); n.detune = new Param(n, 0);
      n.setPeriodicWave = (/** @type {any} */ wave) => { n.type = 'custom'; n.wave = wave; };
      return n;
    }
    createBiquadFilter() { const n = /** @type {any} */ (new Node(this, 'biquad')); n.type = 'lowpass'; n.frequency = new Param(n, 350); n.Q = new Param(n, 1); n.gain = new Param(n, 0); return n; }
    createConvolver() { const n = /** @type {any} */ (new Node(this, 'convolver')); n.normalize = true; n.buffer = null; return n; }
    createWaveShaper() { const n = /** @type {any} */ (new Node(this, 'shaper')); n.curve = null; n.oversample = 'none'; return n; }
    createStereoPanner() { const n = /** @type {any} */ (new Node(this, 'panner')); n.pan = new Param(n, 0); return n; }
    createBufferSource() { const n = /** @type {any} */ (new Source(this, 'buffer')); n.buffer = null; n.loop = false; n.playbackRate = new Param(n, 1); n.detune = new Param(n, 0); return n; }
    /** @param {Float32Array} real @param {Float32Array} imag @param {any} options */
    createPeriodicWave(real, imag, options) { return { real: [...real], imag: [...imag], options }; }
    /** @param {number} channels @param {number} length @param {number} rate */
    createBuffer(channels, length, rate) {
      const data = Array.from({ length: channels }, () => new Float32Array(length));
      return { numberOfChannels: channels, length, sampleRate: rate, duration: length / rate, data, copyToChannel(/** @type {Float32Array} */ src, /** @type {number} */ i) { data[i].set(src); }, getChannelData(/** @type {number} */ i) { return data[i]; } };
    }
    resume() { this.calls.push('resume'); if (this.state !== 'closed') this.state = 'running'; return Promise.resolve(); }
    suspend() { this.calls.push('suspend'); if (this.state !== 'closed') this.state = 'suspended'; return Promise.resolve(); }
    close() { this.state = 'closed'; return Promise.resolve(); }
  }
  return { ctx: /** @type {any} */ (new FakeContext()), nodes, pending, Param };
}

function fakeDocument() {
  /** @type {Set<Function>} */
  const listeners = new Set();
  return {
    visibilityState: 'visible',
    /** @param {string} type @param {Function} fn */ addEventListener(type, fn) { if (type === 'visibilitychange') listeners.add(fn); },
    /** @param {string} type @param {Function} fn */ removeEventListener(type, fn) { if (type === 'visibilitychange') listeners.delete(fn); },
    /** @param {'visible' | 'hidden'} state */ set(state) { this.visibilityState = state; for (const fn of [...listeners]) fn(); },
    listeners,
  };
}

/** A player on fakes. advance(s) moves the audio clock, fires due timers and 'ended' events. */
function rig({ state = 'running' } = {}) {
  const web = fakeWebAudio({ state });
  const doc = fakeDocument();
  /** @type {{ at: number, fn: () => void, id: number }[]} */
  let timers = [];
  let ids = 0;
  let clockMs = 0;
  let fired = 0;
  // A browser runs a 0 ms timer no sooner than the next task, and nested ones 4 ms apart.
  const setTimer = (/** @type {() => void} */ fn, /** @type {number} */ ms) => { const id = ++ids; timers.push({ at: clockMs + Math.max(4, ms), fn, id }); return id; };
  const clearTimer = (/** @type {number} */ id) => { timers = timers.filter(t => t.id !== id); };
  const music = createMusic({ context: web.ctx, document: /** @type {any} */ (doc), setTimer, clearTimer });
  const runTimers = () => {
    for (;;) {
      timers.sort((a, b) => a.at - b.at || a.id - b.id);
      const due = timers.find(t => t.at <= clockMs);
      if (!due) return;
      timers = timers.filter(t => t !== due);
      fired++;
      due.fn();
    }
  };
  /** Fires 'ended' for sources whose stop time has passed. */
  const endSources = () => {
    for (const n of [...web.pending]) {
      if (typeof n.stoppedAt !== 'number' || n.stoppedAt > web.ctx.currentTime) continue;
      web.pending.delete(n);
      n.ended = true;
      n.onended?.();
    }
  };
  let audioMs = 0;
  /** @param {number} seconds @param {number} [stepMs] timer granularity */
  const advance = (seconds, stepMs = 50) => {
    const target = clockMs + seconds * 1000;
    while (clockMs < target) {
      const step = Math.min(stepMs, target - clockMs);
      clockMs += step;
      if (web.ctx.state === 'running') audioMs += step;
      web.ctx.currentTime = audioMs / 1000;
      endSources();
      runTimers();
    }
  };
  /** The audio clock moves on while no timer fires (a frozen main thread). @param {number} seconds */
  const freeze = seconds => {
    audioMs += seconds * 1000;
    web.ctx.currentTime = audioMs / 1000;
  };
  return { web, doc, music, advance, freeze, timers: () => timers, fired: () => fired };
}

/** The duck: the gain into the destination; the master: the gain into the duck. */
const duckOf = (/** @type {any} */ web) => web.nodes.find((/** @type {any} */ n) => n.kind === 'gain' && n.links.includes(web.ctx.destination));
const masterOf = (/** @type {any} */ web) => web.nodes.find((/** @type {any} */ n) => n.kind === 'gain' && n.links.includes(duckOf(web)));
/** The master chain's filters, by what they feed. */
const clipOf = (/** @type {any} */ web) => web.nodes.find((/** @type {any} */ n) => n.kind === 'shaper' && n.outputs.includes(masterOf(web)));
const dipOf = (/** @type {any} */ web) => web.nodes.find((/** @type {any} */ n) => n.kind === 'biquad' && n.outputs.includes(clipOf(web)));
const warmOf = (/** @type {any} */ web) => web.nodes.find((/** @type {any} */ n) => n.kind === 'biquad' && n.outputs.includes(dipOf(web)));
/** The LFOs: the oscillators under 20 Hz. */
const isLfo = (/** @type {any} */ n) => n.kind === 'oscillator' && n.frequency.value < 20;
/** The song's offset on the audio clock for a fresh start at time 0 (ambient.js LEAD_S). */
const OFFSET = 0.6;
/** The fixed graph's nodes (ambient.js). */
const FIXED = 30;

/** Checks that a param's automation never jumps: each 'set' lands on the value the param already has. */
function assertNoJumps(/** @type {any} */ param, /** @type {string} */ name) {
  const value = param.value;
  /** @type {[number, number][]} */
  let points = [];
  let held = /** @type {[number, number] | null} */ (null);
  const at = (/** @type {number} */ time) => {
    let v = value;
    for (let i = 0; i < points.length; i++) {
      const [t1, v1] = points[i];
      if (time >= t1) { v = v1; continue; }
      if (i === 0) return v;
      const [t0, v0] = points[i - 1];
      return v0 + (v1 - v0) * (time - t0) / (t1 - t0);
    }
    return v;
  };
  let t = -Infinity;
  for (const call of param.calls) {
    if (call[0] === 'cancel') {
      held = [call[1], points.length ? at(call[1]) : value];
      points = points.filter(([pt]) => pt < call[1]);
      continue;
    }
    if (call[0] === 'set') {
      const expected = held && held[0] === call[2] ? held[1] : points.length ? at(call[2]) : value;
      held = null;
      assert.ok(Math.abs(call[1] - expected) < 1e-9, `${name}: setValueAtTime(${call[1]}) at ${call[2]} where the gain is ${expected}`);
      points = points.filter(([pt]) => pt < call[2]);
      points.push([call[2], call[1]]);
      t = call[2];
      continue;
    }
    assert.ok(call[2] >= t, `${name}: events in time order`);
    points.push([call[2], call[1]]);
    t = call[2];
  }
}

/** A param's value at time t, replaying its recorded automation as WebAudio would. @param {any} param @param {number} t */
function valueAt(param, t) {
  /** @type {any[]} */
  let list = [];
  for (const call of param.calls) {
    if (call[0] === 'cancel') { list = list.filter(e => e[2] < call[1]); continue; }
    list.push(call);
    list.sort((a, b) => a[2] - b[2]);
  }
  let value = param.value;
  for (let i = 0; i < list.length; i++) {
    const [kind, v, time] = list[i];
    if (t >= time) { value = v; continue; }
    if (i === 0 || kind === 'set') return value;
    const [, v0, t0] = list[i - 1];
    const f = (t - t0) / (time - t0);
    return kind === 'exp' && v0 > 0 ? v0 * (v / v0) ** f : v0 + (v - v0) * f;
  }
  return value;
}

/**
 * Every source that sounds stops where its own envelope or the master is at zero, or at its
 * buffer's natural end: no voice is ever cut while it can be heard.
 * @param {any} web
 */
function assertNoCuts(web) {
  const master = masterOf(web);
  let checked = 0;
  for (const n of web.nodes.filter((/** @type {any} */ n) => (n.kind === 'oscillator' || n.kind === 'buffer') && n.startedAt !== null && n.stoppedAt !== null && n.stoppedAt > n.startedAt)) {
    if (isLfo(n)) continue;
    const out = n.links[0];
    // An FM modulator feeds a frequency, not a gain, and stops with its carrier.
    if (!out || out.kind !== 'gain') continue;
    if (n.kind === 'buffer' && !n.loop && n.buffer && n.stoppedAt >= n.startedAt + n.buffer.duration / n.playbackRate.value - 1e-9) { checked++; continue; }
    const level = valueAt(out.gain, n.stoppedAt) * valueAt(master.gain, n.stoppedAt);
    assert.ok(level < 1e-6, `${n.kind} ${n.frequency?.value?.toFixed(2) ?? ''} stops at ${n.stoppedAt.toFixed(3)} s at ${level.toFixed(4)} (envelope ${valueAt(out.gain, n.stoppedAt).toFixed(3)}, master ${valueAt(master.gain, n.stoppedAt).toFixed(4)})`);
    checked++;
  }
  return checked;
}

test('player: needs a context, and builds nothing before play()', () => {
  assert.throws(() => createMusic(/** @type {any} */ ({})), TypeError);
  const { web, music } = rig();
  assert.equal(web.nodes.length, 1, 'only the destination');
  assert.equal(music.playing, false);
  assert.equal(music.wanted, false);
  music.stop();
  music.duck();
  assert.equal(web.nodes.length, 1);
});

test('player: play() builds the graph once, fades in over 2 s, muffles the intro, and renders its buffers in slices after the click', () => {
  const { web, music, advance, fired } = rig();
  music.play();
  music.play();
  assert.equal(music.playing, true);
  const duck = duckOf(web), master = masterOf(web);
  assert.equal(duck.outputs[0], web.ctx.destination);
  assert.equal(master.gain.value, 0, 'the master starts silent');
  const ramp = master.gain.calls.find((/** @type {any[]} */ c) => c[0] === 'linear');
  assert.deepEqual([ramp[1], ramp[2]], [1, MIX.master.fadeIn], 'a 2 s fade in to unity');
  assertNoJumps(master.gain, 'master');
  // The master chain: high-pass, warm low-pass, hover dip, soft clip, master, duck. Nothing after the clip but gains of at most 1.
  const clip = clipOf(web);
  assert.ok(clip && Math.max(...clip.curve.map(Math.abs)) <= dbToGain(PEAK_LIMIT_DB));
  const dip = dipOf(web);
  assert.deepEqual([dip.type, dip.frequency.value, dip.Q.value, dip.gain.value], ['peaking', MIX.duck.dipHz, MIX.duck.dipQ, 0], 'the dip is flat until a hover note');
  const warm = warmOf(web);
  assert.deepEqual([warm.type, warm.frequency.value], ['lowpass', MIX.master.lowpassHz]);
  const low = web.nodes.find(n => n.kind === 'biquad' && n.outputs.includes(warm));
  assert.deepEqual([low.type, low.frequency.value], ['highpass', MIX.master.highpassHz]);
  for (const f of web.nodes.filter(n => n.kind === 'biquad' && n.type !== 'peaking')) assert.ok(f.Q.value <= -3, 'Butterworth');
  assert.ok(duck.gain.value === 1 && !duck.gain.calls.length);
  // The intro is muffled and opens as the beat comes in.
  const sweep = warm.frequency.calls.filter((/** @type {any[]} */ c) => c[0] !== 'cancel');
  assert.deepEqual(sweep[0], ['set', MIX.master.introHz, 0]);
  assert.deepEqual(sweep.at(-1), ['exp', MIX.master.lowpassHz, OFFSET + INTRO_BARS * BAR_S]);
  assert.ok(near(valueAt(warm.frequency, OFFSET + INTRO_BARS * BAR_S - 2 * BEAT_S), MIX.master.introHz, 1e-6));
  // The keys go through the warmth curve into the tremolo.
  const keysWarm = web.nodes.find(n => n.kind === 'shaper' && n.outputs.some((/** @type {any} */ o) => o.kind === 'panner'));
  assert.ok(keysWarm && near(keysWarm.curve[(keysWarm.curve.length - 1) / 2], 0) && keysWarm.curve.at(-1) > 1, 'the warmth curve');
  // The buffers and the room come after the click, in tasks of their own.
  const room = web.nodes.find(n => n.kind === 'convolver');
  assert.equal(room.normalize, false);
  assert.equal(room.buffer, null, 'rendered after the click, not in it');
  assert.ok(!web.nodes.some(n => n.kind === 'buffer'), 'no buffer source yet');
  // The fixed nodes, and the keys notes of the first 2 s on the clock (1.4 s of song after
  // the 0.6 s lead): the first chord and the hook's first notes (body 4 nodes, tine 2; no
  // hammer before its buffer).
  assert.equal(music.stats().nodes, FIXED + 6 * events(0, 2 - OFFSET).filter(e => e.part === 'keys').length);
  const before = fired();
  advance(0.1, 2);
  assert.ok(room.buffer && room.buffer.numberOfChannels === 2 && room.buffer.length === ROOM.seconds * 48000, 'then the room is there');
  assert.ok(!web.nodes.some(n => n.kind === 'buffer' && n.loop), 'the record takes many tasks');
  advance(1, 2);
  assert.ok(fired() - before > 40, `${fired() - before} timer tasks rendered the buffers`);
  const vinyl = web.nodes.filter(n => n.kind === 'buffer' && n.loop);
  assert.equal(vinyl.length, 1, 'and the record loops');
  assert.ok(vinyl[0].startedAt > 0.1 && vinyl[0].startedAt < 0.6, `from when it is ready (${vinyl[0].startedAt.toFixed(3)} s)`);
  // The FM modulators are cosines, the bass its own wave, without the browser's normalisation.
  const custom = web.nodes.filter(n => n.kind === 'oscillator' && n.type === 'custom');
  assert.ok(custom.length >= 4 && custom.every(n => n.wave.options.disableNormalization === true));
  // The LFOs: the tremolo on the keys' pan and the two wow sines.
  const lfos = web.nodes.filter(isLfo);
  assert.deepEqual(lfos.map(n => n.frequency.value).sort(), [MIX.tremolo.hz, ...MIX.wow.map(w => w.hz)].sort());
  music.dispose();
});

test('player: notes and hits follow the score on the audio clock; every gain ramps; the pump never overlaps', () => {
  const { web, music, advance } = rig();
  music.play();
  advance(40);
  const expected = events(0, 38);
  const started = (/** @type {string} */ kind) => new Set(web.nodes.filter(n => n.kind === kind && n.startedAt !== null).map(n => Math.round((n.startedAt - OFFSET) * 1e6)));
  const buffers = started('buffer'), oscillators = started('oscillator');
  for (const e of expected) {
    const key = Math.round(e.time * 1e6);
    if (DRUM_PARTS.includes(e.part)) assert.ok(buffers.has(key), `${e.part} at ${e.time.toFixed(3)} s`);
    else assert.ok(oscillators.has(key), `${e.part} ${/** @type {any} */ (e).note} at ${e.time.toFixed(3)} s`);
  }
  // Keys carriers sound their note; their modulators share its frequency (the 1:1 pair).
  const keyHz = new Set(expected.filter(e => e.part === 'keys').map(e => /** @type {any} */ (e).hz));
  const carriers = web.nodes.filter(n => n.kind === 'oscillator' && n.type === 'sine' && keyHz.has(n.frequency.value) && n.links[0]?.kind === 'gain' && web.nodes.some(m => m.kind === 'gain' && m.links.includes(n.frequency)));
  assert.ok(carriers.length >= expected.filter(e => e.part === 'keys').length);
  // Every gain moves by ramps from where it is: no jumps.
  for (const n of web.nodes.filter(n => n.kind === 'gain')) if (n.gain.calls.length) assertNoJumps(n.gain, `a gain (${n.gain.value})`);
  // The pump dips at kicks, one dip at a time.
  const pump = web.nodes.find(n => n.kind === 'gain' && n.gain.calls.some((/** @type {any[]} */ c) => c[0] === 'linear' && near(c[1], dbToGain(MIX.pump.db))));
  const sets = pump.gain.calls.filter((/** @type {any[]} */ c) => c[0] === 'set').map((/** @type {any[]} */ c) => c[2]);
  assert.ok(sets.length > 10);
  for (let i = 1; i < sets.length; i++) assert.ok(sets[i] - sets[i - 1] >= MIX.pump.attack + MIX.pump.release - 1e-9);
  music.dispose();
});

test('player: ended voices are disconnected and unhooked from the wow; an hour leaves no more nodes than a minute', () => {
  const { web, music, advance } = rig();
  music.play();
  advance(60, 250);
  const minute = music.stats();
  let most = 0;
  for (let m = 0; m < 59; m++) {
    advance(60, 250);
    most = Math.max(most, music.stats().nodes);
  }
  const hour = music.stats();
  assert.ok(hour.nodes <= minute.nodes + 60, `${hour.nodes} live nodes after an hour, ${minute.nodes} after a minute`);
  // The fixed nodes, 4 per keys note and 2 per tine, hammer, bass note and drum hit (VOICE_BUDGET),
  // 2 for the record; the stand-in clock fires 'ended' up to 250 ms late, so a few more linger.
  assert.ok(most <= FIXED + 4 * VOICE_BUDGET.keys + 2 * 2 * 6 + 2 * VOICE_BUDGET.bass + 2 * VOICE_BUDGET.drums + 2 + 40, `at most ${most} live nodes`);
  assert.ok(hour.voices <= 40, `${hour.voices} voices`);
  const ended = web.nodes.filter(n => n.ended);
  assert.ok(ended.length > 20000, `${ended.length} sources played and ended`);
  const stale = web.nodes.filter(n => (n.kind === 'oscillator' || n.kind === 'buffer' || n.kind === 'gain') && n.ended && !n.disconnected);
  assert.equal(stale.length, 0, 'every ended source is disconnected');
  const wow = web.nodes.find(n => n.kind === 'gain' && n.links.some((/** @type {any} */ l) => l instanceof Object && l.owner?.kind === 'oscillator' && l === l.owner.detune));
  assert.ok(wow, 'the wow drives the keys\' detune');
  assert.ok(wow.outputs.length <= 3 * VOICE_BUDGET.keys, `${wow.outputs.length} live wow connections`);
  assert.ok(Math.abs(hour.song - (3600 - OFFSET)) < 1, `song time ${hour.song}`);
  music.dispose();
});

test('player: a late timer never bunches: missed hits are skipped, late notes keep a 40 ms margin, nothing is scheduled in the past', () => {
  const { web, music, advance, freeze } = rig();
  music.play();
  advance(10);
  const before = web.nodes.length;
  // The clock runs 20 s while no timer fires (a frozen main thread).
  freeze(20);
  const thawed = web.ctx.currentTime;
  advance(0.3);
  const now = web.ctx.currentTime;
  const fresh = web.nodes.slice(before).filter(n => typeof n.startedAt === 'number');
  assert.ok(fresh.length > 4, 'the next tick schedules again');
  for (const n of fresh) assert.ok(n.startedAt >= thawed + 0.04 - 1e-9, `nothing is scheduled within 40 ms of the tick: ${n.startedAt} after ${thawed}`);
  // Of the hits due in the frozen 20 s, none is played late: only what is due from now on sounds.
  const drums = fresh.filter(n => n.kind === 'buffer' && !n.loop && n.buffer.duration < 0.7 && n.buffer.duration > 0.06);
  const song = now - OFFSET;
  const due = events(song - 0.35, song + 2).filter(e => DRUM_PARTS.includes(e.part));
  assert.ok(drums.length <= due.length, `${drums.length} hits for ${due.length} due`);
  const earliest = Math.min(...drums.map(n => n.startedAt));
  const firstBurst = drums.filter(n => n.startedAt < earliest + 0.02);
  assert.ok(firstBurst.length <= 3, `${firstBurst.length} hits at once after the freeze`);
  music.dispose();
});

test('player: stop() fades out over 1.5 s from where the master is, then every voice stops and the context sleeps', async () => {
  const { web, music, advance } = rig();
  music.play();
  advance(1.2); // part-way through the fade in
  const master = masterOf(web);
  music.stop();
  assert.equal(music.playing, false);
  assert.equal(music.wanted, false);
  const calls = master.gain.calls;
  const set = calls.at(-2), ramp = calls.at(-1);
  assert.equal(set[0], 'set');
  assert.ok(Math.abs(set[1] - 1.2 / MIX.master.fadeIn) < 1e-3, `the fade starts at the current level ${set[1]}`);
  assert.deepEqual([ramp[0], ramp[1]], ['linear', 0]);
  assert.ok(Math.abs(ramp[2] - set[2] - MIX.master.fadeOut) < 1e-9);
  assertNoJumps(master.gain, 'master');
  const end = ramp[2];
  for (const n of web.nodes.filter(n => (n.kind === 'oscillator' || n.kind === 'buffer') && n.startedAt !== null && !isLfo(n))) {
    assert.ok(n.stoppedAt !== null && n.stoppedAt <= end + 1e-9, `every voice stops by the end of the fade (${n.kind} ${n.stoppedAt})`);
  }
  advance(2);
  await Promise.resolve();
  assert.equal(web.ctx.state, 'suspended', 'then the context suspends');
  assert.equal(music.stats().voices, 0);
});

test('player: on again during a fade out hurries it to silence within 0.2 s, fades in, and picks up at the next bar line', () => {
  const { web, music, advance } = rig();
  music.play();
  advance(10);
  music.stop();
  advance(0.5);
  const mark = web.nodes.length;
  music.play();
  const master = masterOf(web);
  assertNoJumps(master.gain, 'master');
  const [hurrySet, hurry, lastSet, lastRamp] = master.gain.calls.slice(-4);
  assert.deepEqual([hurrySet[0], hurry[0], hurry[1]], ['set', 'linear', 0]);
  assert.ok(near(hurrySet[2], 10.5, 1e-6) && hurry[2] <= 10.5 + 0.2 + 1e-9, 'the fade out is hurried from where it is');
  assert.equal(lastSet[1], 0);
  assert.ok(lastSet[2] >= hurry[2] && lastSet[2] < hurry[2] + 0.05, 'the fade in starts once the master is silent');
  assert.ok(Math.abs(lastRamp[2] - lastSet[2] - MIX.master.fadeIn) < 1e-9);
  advance(5);
  // (Voices scheduled ahead before the stop were stopped before they started: they never sound.)
  const sounds = (/** @type {any} */ n) => (n.kind === 'oscillator' || n.kind === 'buffer') && !isLfo(n) && n.startedAt !== null && (n.stoppedAt === null || n.stoppedAt > n.startedAt);
  const oldStops = web.nodes.slice(0, mark).filter(sounds).map(n => n.stoppedAt);
  const fresh = web.nodes.slice(mark).filter(sounds);
  assert.ok(Math.max(...oldStops) <= hurry[2] + 1e-9, 'the old voices stop with the hurried fade');
  assert.ok(fresh.length > 10 && Math.min(...fresh.map(n => n.startedAt)) >= Math.max(...oldStops), 'new voices start after the old ones stopped');
  assert.ok(assertNoCuts(web) > 30, 'and nothing was cut while it could be heard');
  // It went silent at song time 10.7 - 0.6 = 10.1 s; it goes on from the next bar line.
  const bar = Math.ceil(10.1 / BAR_S) * BAR_S;
  const offset = lastSet[2] + OFFSET - bar;
  const notes = fresh.filter(n => n.kind === 'oscillator').map(n => n.startedAt - offset);
  assert.ok(Math.min(...notes) >= bar - 1e-9 && Math.min(...notes) < bar + 0.1, `the song resumes on bar ${bar / BAR_S}`);
  assert.ok(music.stats().song > bar && music.stats().song < bar + 5, `song time ${music.stats().song}`);
  // After the intro, the warm low-pass is open at once.
  const warm = warmOf(web);
  assert.equal(valueAt(warm.frequency, lastSet[2] + 0.5), MIX.master.lowpassHz);
  music.dispose();
});

test('player: off, on, off within a fade (Sound pressed three times) never cuts a voice that can be heard', () => {
  for (const [gap, settle] of [[0.3, 0.3], [0.1, 1.2], [0.7, 0.75], [1.45, 0.05], [0.5, 2.5], [0.05, 0.1]]) {
    const { web, music, advance } = rig();
    music.play();
    advance(20);
    music.stop();
    advance(gap);
    music.play();
    advance(settle);
    music.stop();
    assertNoJumps(masterOf(web).gain, 'master');
    advance(3);
    assert.ok(assertNoCuts(web) > 30, `${gap}/${settle}`);
    assert.equal(music.stats().voices, 0);
    music.play();
    advance(4);
    assert.ok(music.stats().song > 20 && music.stats().song < 20 + gap + settle + 4 + 2 * BAR_S, `song time ${music.stats().song}`);
    music.stop();
    advance(3);
    assertNoCuts(web);
    music.dispose();
  }
});

test('player: the tab hidden, shown, hidden again within a fade never cuts a voice either', () => {
  const { web, doc, music, advance } = rig();
  music.play();
  advance(30);
  doc.set('hidden');
  advance(0.2);
  doc.set('visible');
  advance(0.3);
  doc.set('hidden');
  advance(3);
  doc.set('visible');
  advance(5);
  music.stop();
  advance(3);
  assertNoJumps(masterOf(web).gain, 'master');
  assert.ok(assertNoCuts(web) > 30);
});

test('player: a hidden tab fades out and stops; visible again, it comes back if it was on', async () => {
  const { web, doc, music, advance, timers } = rig();
  music.play();
  advance(5);
  doc.set('hidden');
  assert.equal(music.playing, false);
  assert.equal(music.wanted, true);
  assert.deepEqual(masterOf(web).gain.calls.at(-1).slice(0, 2), ['linear', 0]);
  advance(3);
  await Promise.resolve();
  assert.equal(web.ctx.state, 'suspended');
  assert.equal(timers().length, 0, 'no scheduler runs while hidden');
  doc.set('visible');
  assert.equal(music.playing, true);
  assert.equal(web.ctx.state, 'running');
  advance(1);
  assert.ok(music.stats().voices > 0);
  doc.set('hidden');
  music.stop();
  doc.set('visible');
  assert.equal(music.playing, false, 'off while hidden stays off');
  doc.set('hidden');
  music.play();
  assert.equal(music.playing, false, 'on while hidden waits for the tab');
  doc.set('visible');
  assert.equal(music.playing, true);
  music.dispose();
});

test('player: duck() dips the music a couple of dB and its hover band a few more within 6 ms, from wherever they are, and never jumps', () => {
  const { web, music, advance } = rig();
  music.play();
  advance(5);
  const duck = duckOf(web), dip = dipOf(web);
  music.duck();
  const low = dbToGain(MIX.duck.db);
  const t = web.ctx.currentTime;
  assert.ok(near(valueAt(duck.gain, t + MIX.duck.attack), low, 1e-9), 'down by MIX.duck.db within the attack');
  assert.ok(near(valueAt(dip.gain, t + MIX.duck.attack), MIX.duck.dipDb, 1e-9), 'and the hover band by MIX.duck.dipDb');
  assert.ok(near(valueAt(duck.gain, t + MIX.duck.attack + 0.1), low, 1e-9));
  assert.ok(near(valueAt(duck.gain, t + MIX.duck.attack + MIX.duck.hold + MIX.duck.release + 0.01), 1), 'and back');
  assert.ok(near(valueAt(dip.gain, t + MIX.duck.attack + MIX.duck.hold + MIX.duck.release + 0.01), 0), 'the dip flat again');
  advance(0.5);
  music.duck(); // a second note while the first one's dip lets go
  advance(0.1);
  music.duck();
  assertNoJumps(duck.gain, 'duck');
  assertNoJumps(dip.gain, 'dip');
  assert.ok(Math.max(...duck.gain.calls.filter((/** @type {any[]} */ c) => c[0] !== 'cancel').map((/** @type {any[]} */ c) => c[1])) <= 1, 'never louder');
  assert.ok(Math.max(...dip.gain.calls.filter((/** @type {any[]} */ c) => c[0] !== 'cancel').map((/** @type {any[]} */ c) => c[1])) <= 0, 'the dip never boosts');
  music.stop();
  const count = duck.gain.calls.length;
  music.duck();
  assert.equal(duck.gain.calls.length, count, 'a stopped player does not duck');
  music.dispose();
});

test('player: dispose fades quickly, stops everything, disconnects the graph, leaves the context open', () => {
  const { web, doc, music, advance } = rig();
  music.play();
  advance(20);
  music.dispose();
  music.dispose();
  const master = masterOf(web);
  assertNoJumps(master.gain, 'master');
  assert.deepEqual(master.gain.calls.at(-1).slice(0, 2), ['linear', 0]);
  advance(1);
  assert.equal(doc.listeners.size, 0);
  assert.ok(web.nodes.filter(n => n.startedAt !== null && n.startedAt !== undefined).every(n => n.stoppedAt !== null), 'every source has a stop, the LFOs too');
  assert.ok(web.nodes.filter(n => n.kind !== 'destination').every(n => n.disconnected), 'every node is disconnected');
  assert.equal(music.stats().nodes, 0);
  assert.notEqual(web.ctx.state, 'closed', 'the context belongs to the caller');
  const count = web.nodes.length;
  music.play();
  music.stop();
  music.duck();
  advance(5);
  assert.equal(web.nodes.length, count, 'after dispose nothing is built');
  assert.equal(music.playing, false);
});

test('player: a dispose while the record is still being rendered stops the rendering', () => {
  const { web, music, advance } = rig();
  music.play();
  advance(0.02, 2);
  music.dispose();
  advance(2);
  assert.ok(!web.nodes.some(n => n.kind === 'buffer' && n.loop), 'no record after dispose');
  assert.equal(music.stats().nodes, 0);
});

test('player: a suspended context (still unlocking) gets a resume, and nothing piles up while its clock stands', () => {
  const { web, music, advance } = rig({ state: 'suspended' });
  music.play();
  assert.ok(web.ctx.calls.includes('resume'));
  music.dispose();
  const stuck = rig({ state: 'suspended' });
  stuck.web.ctx.resume = () => Promise.resolve(); // a resume the browser refuses
  stuck.music.play();
  const n = stuck.web.nodes.length;
  stuck.advance(30);
  assert.ok(stuck.web.nodes.length - n < 30, 'no events are scheduled while the clock stands still');
  stuck.music.dispose();
  advance(0);
});
