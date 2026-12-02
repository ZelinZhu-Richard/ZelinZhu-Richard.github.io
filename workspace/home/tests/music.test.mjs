// The ambient music: the score as data (tuning, chords, voice leading, the bell walk,
// determinism, the generated buffers, the level budget) and the WebAudio player's rules
// against a stand-in AudioContext. No browser, no files.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  BELL_GAP_S, BELL_NOTES, CHORDS, CHORD_S, D5, FIRST_BELL_S, JOIN_S, MAX_HOLD_CHORDS, MIX, MUSIC_SEED, NEAR_RATIO, PEAK_LIMIT_DB, PENTATONIC, RATIOS, REVERB_BOUND,
  bellFmPlan, bellPlan, bellStream, chordAt, chordOf, compressorMakeupDb, dbToGain, impulseResponse, levelBudget, mixGains, nearNotes, noteHz, parseNote,
  pieceFrequencies, pitchClass, planValue, rngFor, schedule, tonePlan, tonesAt,
} from '../app/music/score.js';
import { createMusic } from '../app/music/ambient.js';
import { HOVER_RATIOS, HOVER_ROOT_HZ } from '../app/composables/useSound.js';
import { HOVER_NOTES, D5 as ENGINE_D5, PEAK_CEILING_DB } from '../engine/audio/tuning.js';
import { hoverVoice } from '../engine/audio/voices.js';
import { rngFor as engineRng } from '../engine/core/rng.js';

const HOUR = 3600;
const toDb = (/** @type {number} */ x) => 20 * Math.log10(x);
/** log2 of a ratio is an integer: the two pitches are octaves of one another. */
const octaves = (/** @type {number} */ a, /** @type {number} */ b) => Math.abs(Math.log2(a / b) - Math.round(Math.log2(a / b))) < 1e-9;
const piece = schedule(0, HOUR);

// ---- tuning ---------------------------------------------------------------------------

test('tuning: the same D5 as the hover notes, just intonation over D', () => {
  assert.equal(D5, ENGINE_D5);
  assert.deepEqual({ ...RATIOS }, { D: 1, E: 9 / 8, 'F#': 5 / 4, G: 4 / 3, A: 3 / 2, B: 5 / 3, 'C#': 15 / 8 });
  assert.deepEqual([...PENTATONIC], ['D', 'E', 'F#', 'A', 'B']);
  assert.ok(Math.abs(noteHz('D4') - 293.665) < 1e-9);
  assert.ok(Math.abs(noteHz('C#4') - 293.665 * 15 / 16) < 1e-9, 'C#4 sits just under D4');
  assert.ok(Math.abs(noteHz('A4') - 440.4975) < 1e-9);
  assert.deepEqual(parseNote('F#5'), ['F#', 5]);
  for (const bad of ['F4', 'Bb3', 'D', 'x', 'G#2']) assert.throws(() => noteHz(bad), RangeError, bad);
});

test('every hover note is a pitch of the piece: the same just pitch class, exact octaves', () => {
  for (const hover of HOVER_NOTES) {
    const pc = hover.name.replace(/\d$/, '');
    const twin = BELL_NOTES.find(note => pitchClass(note) === pc);
    assert.ok(twin, `${hover.name} has a bell twin`);
    assert.ok(Math.abs(noteHz(hover.name) - hover.hz) < 1e-9, `${hover.name}: ${noteHz(hover.name)} vs ${hover.hz}`);
    for (const chord of CHORDS) for (const note of chord.pad) if (pitchClass(note) === pc) assert.ok(octaves(noteHz(note), hover.hz), `${note} and ${hover.name}`);
  }
  // The app's own hover note (no WebGL, useSound.js): the same root, and every pitch an
  // exact octave of a bell note's, so none is outside D major or out of tune with a bell.
  assert.equal(HOVER_ROOT_HZ, D5);
  assert.equal(HOVER_RATIOS.length, 7, 'one per stone');
  for (const ratio of HOVER_RATIOS) {
    const hz = HOVER_ROOT_HZ * ratio;
    assert.ok(BELL_NOTES.some(note => octaves(noteHz(note), hz)), `${hz.toFixed(2)} Hz is a bell pitch`);
    assert.ok(PENTATONIC.some(pc => octaves(noteHz(`${pc}5`), hz)), `${hz.toFixed(2)} Hz is in the pentatonic`);
  }
  assert.ok(HOVER_RATIOS.every((r, i) => i === 0 || r > HOVER_RATIOS[i - 1]), 'a rising run');
});

test('every frequency in an hour belongs to D major, and the bells to its pentatonic', () => {
  const scale = Object.values(RATIOS);
  const inScale = (/** @type {number} */ hz) => scale.some(r => octaves(hz, noteHz('D4') * r));
  for (const tone of [...piece.pad, ...piece.sub]) assert.ok(inScale(tone.hz), `${tone.note} ${tone.hz}`);
  for (const bell of piece.bells) {
    assert.ok(PENTATONIC.includes(pitchClass(bell.note)), bell.note);
    assert.ok(BELL_NOTES.includes(bell.note));
    assert.equal(bell.hz, noteHz(bell.note));
  }
  assert.ok(piece.bells.every(b => b.hz >= 440 && b.hz <= 1200), 'bells stay in the middle-high register, A4 to D6');
});

test('the seeded generator is the engine\'s', () => {
  for (const [seed, key] of [[MUSIC_SEED, 'music:bells'], [7, 'x'], ['a', '']]) {
    const a = rngFor(seed, key), b = engineRng(seed, key);
    for (let i = 0; i < 50; i++) assert.equal(a(), b());
  }
});

// ---- harmony and timing ---------------------------------------------------------------

test('four chords of 16 s: Dmaj9, Bm11, Gmaj9, A6/9, cycling', () => {
  assert.equal(CHORD_S, 16);
  assert.deepEqual(CHORDS.map(c => c.name), ['Dmaj9', 'Bm11', 'Gmaj9', 'A6/9']);
  const tones = { Dmaj9: ['D', 'F#', 'A', 'C#', 'E'], Bm11: ['B', 'D', 'F#', 'A', 'E'], Gmaj9: ['G', 'B', 'D', 'F#', 'A'], 'A6/9': ['A', 'C#', 'E', 'F#', 'B'] };
  for (const chord of CHORDS) {
    assert.deepEqual(new Set(chord.pad.map(pitchClass)), new Set(tones[chord.name]), chord.name);
    assert.equal(pitchClass(chord.sub), pitchClass(chord.pad[0]), `${chord.name}: the sub is the root`);
    assert.ok(octaves(noteHz(chord.sub), noteHz(chord.pad[0])) && noteHz(chord.sub) < noteHz(chord.pad[0]), `${chord.name}: the sub is under the pad`);
    const hz = chord.pad.map(noteHz);
    assert.ok(hz.every((f, i) => i === 0 || f > hz[i - 1]), `${chord.name} is voiced low to high`);
    assert.ok(hz.at(-1) < noteHz('D5'), `${chord.name}: the pad stays under the hover notes`);
  }
  assert.ok(!CHORDS[3].bells.includes('D'), 'no D bell against the A6/9\'s C#');
  assert.deepEqual(chordAt(0).chord.name, 'Dmaj9');
  assert.deepEqual(chordAt(16).chord.name, 'Bm11');
  assert.deepEqual(chordAt(63.9).chord.name, 'A6/9');
  assert.deepEqual(chordAt(64).chord.name, 'Dmaj9');
  assert.equal(chordAt(100).start, 96);
});

test('the pad sounds each chord\'s voicing, its common tones held across the change', () => {
  for (let k = 0; k < HOUR / CHORD_S; k++) {
    const mid = k * CHORD_S + CHORD_S / 2;
    const sounding = piece.pad.filter(t => t.start <= mid && mid < t.end).map(t => t.note).sort();
    assert.deepEqual(sounding, [...chordAt(mid).chord.pad].sort(), `chord ${k}`);
  }
  for (const tone of piece.pad) {
    assert.equal(tone.start % CHORD_S, 0, 'tones start on a chord change');
    assert.equal(tone.end % CHORD_S, 0, 'and end on one');
    const chords = (tone.end - tone.start) / CHORD_S;
    assert.ok(chords >= 1 && chords <= MAX_HOLD_CHORDS, `${tone.note} holds ${chords} chords`);
  }
  // A tone in two neighbouring chords is struck again only after MAX_HOLD_CHORDS chords.
  let holds = 0;
  for (let k = 1; k < 40; k++) {
    for (const note of chordAt(k * CHORD_S).chord.pad) {
      if (!chordAt((k - 1) * CHORD_S).chord.pad.includes(note)) continue;
      const struck = tonesAt(k).some(t => t.note === note);
      const held = piece.pad.find(t => t.note === note && t.start < k * CHORD_S && t.end > k * CHORD_S);
      assert.ok(struck !== !!held, `chord ${k}: ${note} is either held or struck`);
      if (held) holds++;
      if (struck) assert.equal(piece.pad.filter(t => t.note === note && t.end === k * CHORD_S).length, 1);
    }
  }
  assert.ok(holds > 60, `${holds} held tones in 40 chords`);
  assert.ok(Object.isFrozen(CHORDS) && Object.isFrozen(CHORDS[0]) && Object.isFrozen(CHORDS[0].pad));
});

test('changes never beat: a tone leaving next to an arriving one fades fast; a restrike crossfades with itself', () => {
  const near = (/** @type {number} */ a, /** @type {number} */ b) => Math.max(a / b, b / a) <= NEAR_RATIO * (1 + 1e-9);
  assert.equal(NEAR_RATIO, 4 / 3);
  assert.ok(nearNotes('C#4', 'D4') && nearNotes('A2', 'D3') && nearNotes('B2', 'G2') && !nearNotes('E4', 'B3') && !nearNotes('A2', 'A3'));
  assert.ok(MIX.pad.stepRelease <= 2.5 && MIX.pad.stepRelease < MIX.pad.attack, 'the short release is short');
  let restrikes = 0, steps = 0;
  for (let k = 1; k < 64; k++) {
    const before = chordOf(k - 1).pad, now = chordOf(k).pad;
    const arriving = now.filter(note => !before.includes(note));
    const leaving = piece.pad.filter(t => t.end === k * CHORD_S);
    for (const tone of leaving) {
      if (now.includes(tone.note)) {
        // It goes on: struck afresh, and the new copy rises over exactly the old one's fall.
        const next = piece.pad.find(t => t.note === tone.note && t.start === k * CHORD_S);
        assert.ok(next, `${tone.note} is struck afresh at chord ${k}`);
        assert.equal(tone.release, MIX.pad.release);
        assert.equal(next.attack, tone.release, `${tone.note} at chord ${k}: the crossfade sums to one`);
        for (let t = 0; t <= tone.release; t += 0.25) {
          const sum = planValue(tonePlan(tone), k * CHORD_S + t) + planValue(tonePlan(next), k * CHORD_S + t);
          assert.ok(Math.abs(sum - 1) < 1e-9, `${tone.note} at chord ${k} + ${t} s: ${sum}`);
        }
        restrikes++;
      } else if (arriving.some(note => near(noteHz(note), tone.hz))) {
        assert.equal(tone.release, MIX.pad.stepRelease, `${tone.note} leaves next to an arriving tone at chord ${k}`);
        // The two are never both above a third of full level, and only for an instant.
        const arrival = piece.pad.find(t => t.start === k * CHORD_S && near(t.hz, tone.hz) && arriving.includes(t.note));
        let both = 0;
        for (let t = 0; t < 8; t += 0.05) if (Math.min(planValue(tonePlan(tone), k * CHORD_S + t), planValue(tonePlan(/** @type {any} */ (arrival)), k * CHORD_S + t)) > 0.34) both++;
        assert.equal(both, 0, `${tone.note} and ${arrival?.note} at chord ${k}`);
        steps++;
      } else assert.equal(tone.release, MIX.pad.release, `${tone.note} leaves alone at chord ${k}: the long tail`);
    }
    for (const tone of piece.pad.filter(t => t.start === k * CHORD_S)) if (!before.includes(tone.note)) assert.equal(tone.attack, MIX.pad.attack);
  }
  assert.ok(restrikes >= 20, `${restrikes} restrikes (F#4, every third chord)`);
  assert.ok(steps > 80, `${steps} step releases`);
  // F#4 is in every chord and the only tone struck afresh over itself.
  assert.deepEqual([...new Set(piece.pad.filter(t => t.start > 0 && piece.pad.some(o => o.note === t.note && o.end === t.start && chordOf(t.start / CHORD_S - 1).pad.includes(t.note))).map(t => t.note))], ['F#4']);
  // Each sub hands over to the next root, a step, a third or a fourth away: always short.
  for (const sub of piece.sub) assert.equal(sub.release, MIX.sub.release);
  assert.ok(MIX.sub.release <= 2.5);
  for (let k = 0; k < CHORDS.length; k++) assert.ok(nearNotes(chordOf(k).sub, chordOf(k + 1).sub), `${chordOf(k).sub} to ${chordOf(k + 1).sub}`);
});

test('one sub per chord, on its root, crossfading with the next', () => {
  assert.equal(piece.sub.length, HOUR / CHORD_S);
  piece.sub.forEach((tone, k) => {
    assert.equal(tone.start, k * CHORD_S);
    assert.equal(tone.end, (k + 1) * CHORD_S);
    assert.equal(tone.note, chordAt(tone.start).chord.sub);
  });
  assert.ok(piece.sub.every(t => t.hz > 45 && t.hz < 80), 'a low sub, 49 to 74 Hz');
});

test('bells: one every 3 to 8 s, from 2.5 s on, mostly steps, never one note three times running', () => {
  const { bells } = piece;
  assert.ok(bells[0].time >= FIRST_BELL_S && bells[0].time <= FIRST_BELL_S + 2);
  assert.ok(bells.length >= HOUR / BELL_GAP_S[1] && bells.length <= HOUR / BELL_GAP_S[0], `${bells.length} bells in an hour`);
  const intervals = new Map();
  for (let i = 1; i < bells.length; i++) {
    const gap = bells[i].time - bells[i - 1].time;
    assert.ok(gap >= BELL_GAP_S[0] && gap <= BELL_GAP_S[1], `gap ${gap.toFixed(2)} s`);
    const step = Math.abs(BELL_NOTES.indexOf(bells[i].note) - BELL_NOTES.indexOf(bells[i - 1].note));
    intervals.set(step, (intervals.get(step) || 0) + 1);
    if (i >= 2) assert.ok(!(bells[i].note === bells[i - 1].note && bells[i].note === bells[i - 2].note), `three ${bells[i].note} in a row at ${i}`);
    assert.equal(bells[i].n, i);
  }
  const moves = bells.length - 1;
  const steps = (intervals.get(1) || 0) + (intervals.get(2) || 0);
  assert.ok(steps / moves > 0.6, `steps of one or two: ${(100 * steps / moves).toFixed(0)}%`);
  assert.ok((intervals.get(1) || 0) > (intervals.get(2) || 0), 'single steps are the commonest move');
  assert.ok(Math.max(...intervals.keys()) <= 4, 'no wide leaps');
  // The walk uses the whole register without sticking at an edge.
  const counts = BELL_NOTES.map(note => bells.filter(b => b.note === note).length);
  assert.ok(counts.every(c => c > 0), `every bell note sounds: ${counts}`);
  assert.ok(Math.max(...counts) < bells.length * 0.3, `no note dominates: ${counts}`);
  for (const bell of bells) {
    assert.ok(bell.velocity >= 0.72 && bell.velocity <= 1);
    // A bell suits its chord, and the next one too when it rings into it.
    for (const t of [bell.time, Math.min(bell.time + 3, chordAt(bell.time).end + 0.001)]) {
      assert.ok(chordAt(t).chord.bells.includes(pitchClass(bell.note)), `${bell.note} at ${bell.time.toFixed(1)} over ${chordAt(t).chord.name}`);
    }
  }
});

test('deterministic: the same seed gives the same piece, a window gives the same events, another seed other bells', () => {
  assert.deepEqual(schedule(0, 600), schedule(0, 600));
  assert.deepEqual(schedule(0, 600, MUSIC_SEED), schedule(0, 600));
  const whole = schedule(0, 900);
  const part = schedule(300, 500);
  assert.deepEqual(part.bells, whole.bells.filter(b => b.time >= 300 && b.time < 500));
  assert.deepEqual(part.pad, whole.pad.filter(t => t.start < 500 && t.end + t.release > 300));
  assert.deepEqual(part.sub, whole.sub.filter(t => t.start < 500 && t.end + t.release > 300));
  assert.deepEqual(part.chords.map(c => c.index), Array.from({ length: 14 }, (_, i) => 18 + i), 'chords 18 (288 s) to 31 (496 s)');
  const other = schedule(0, 600, 'another');
  assert.notDeepEqual(other.bells.map(b => b.note), whole.bells.slice(0, other.bells.length).map(b => b.note));
  assert.deepEqual(other.pad, schedule(0, 600).pad, 'the seed moves only the bells and the noise');
  const a = bellStream(), b = bellStream();
  for (let i = 0; i < 20; i++) assert.deepEqual(a.next(), b.next());
  assert.throws(() => schedule(5, 1), RangeError);
  assert.throws(() => schedule(Number.NaN, 1), RangeError);
  assert.throws(() => tonesAt(-1), RangeError);
});

// ---- envelopes ------------------------------------------------------------------------

test('plans start and end at zero and only ramp: no gain ever jumps', () => {
  const check = (/** @type {any[]} */ plan, /** @type {string} */ name) => {
    assert.equal(plan[0][1], 0, `${name} starts at zero`);
    assert.equal(plan.at(-1)[1], 0, `${name} ends at zero`);
    for (let i = 1; i < plan.length; i++) assert.ok(plan[i][0] > plan[i - 1][0], `${name}: times rise`);
    for (const [, v, kind] of plan) if (kind === 'exp') assert.ok(v > 0, `${name}: an exponential ramp never targets zero`);
  };
  const tones = [...piece.pad.slice(0, 40), ...piece.sub.slice(0, 10)];
  for (const tone of tones) {
    const plan = /** @type {any[]} */ (tonePlan(tone));
    check(plan, tone.note);
    assert.deepEqual(plan.map(p => p[0]), [tone.start, tone.start + tone.attack, tone.end, tone.end + tone.release]);
    assert.ok([MIX.pad.attack, MIX.pad.release].includes(tone.attack) && [MIX.pad.release, MIX.pad.stepRelease, MIX.sub.release].includes(tone.release), tone.note);
    // Picked up part-way: a 1 s fade in from zero, never a step.
    for (const at of [tone.start + 1, tone.start + 6, tone.end - 0.5]) {
      const joined = /** @type {any[]} */ (tonePlan(tone, at));
      check(joined, `${tone.note} joined at ${at}`);
      assert.equal(joined[0][0], at);
      assert.ok(joined[1][0] - at >= Math.min(JOIN_S, tone.end - at) - 1e-9);
    }
    assert.equal(tonePlan(tone, tone.end), null, 'a falling tone is not struck again');
  }
  for (const bell of piece.bells.slice(0, 40)) {
    check(bellPlan(bell), bell.note);
    check(bellFmPlan(bell), `${bell.note} fm`);
    assert.equal(bellPlan(bell, bell.time + 0.1)[0][0], bell.time + 0.1);
    const plan = bellPlan(bell);
    assert.ok(planValue(plan, bell.time + MIX.bell.length - 0.3) < bell.velocity * 1e-3 * 1.2, 'the bell is down to -60 dB before it closes');
  }
  assert.equal(planValue(null, 1), 0);
  assert.equal(planValue([[0, 0], [1, 1]], 0.5), 0.5);
  assert.ok(Math.abs(planValue([[0, 0], [1, 1], [3, 0.01, 'exp']], 2) - 0.1) < 1e-12);
});

// ---- generated buffers ----------------------------------------------------------------

/** |H(f)| of an impulse response at hz. */
function magnitude(/** @type {Float32Array} */ h, /** @type {number} */ sr, /** @type {number} */ hz) {
  const w = 2 * Math.PI * hz / sr, c = Math.cos(w), s = Math.sin(w);
  let re = 1, im = 0, sumRe = 0, sumIm = 0;
  for (let n = 0; n < h.length; n++) {
    sumRe += h[n] * re; sumIm -= h[n] * im;
    const r = re * c - im * s; im = re * s + im * c; re = r;
  }
  return Math.hypot(sumRe, sumIm);
}

test('the reverb: about 3 s of decaying noise, two channels, clean ends, its gain inside the budget\'s bounds', () => {
  const freqs = pieceFrequencies();
  assert.ok(freqs.length > 40 && freqs[0] > 40 && freqs.at(-1) < 8000);
  for (const sr of [44100, 48000, 96000]) {
    const ir = impulseResponse(sr);
    assert.equal(ir.length, 2);
    let worst = 0, power = 0, count = 0;
    for (const h of ir) {
      assert.equal(h.length, Math.round(MIX.reverb.seconds * sr));
      assert.ok(h.every(Number.isFinite));
      assert.equal(h[0], 0, 'the pre-delay is silent');
      assert.equal(h[h.length - 1], 0, 'it ends at zero');
      let energy = 0, first = 0, last = 0;
      const tenth = Math.round(0.3 * sr);
      for (let i = 0; i < h.length; i++) {
        energy += h[i] * h[i];
        if (i < tenth) first += h[i] * h[i];
        if (i >= h.length - tenth) last += h[i] * h[i];
      }
      assert.ok(Math.abs(energy - 48000 / sr) < 1e-6 * (48000 / sr), `energy ${energy}`);
      assert.ok(10 * Math.log10(last / first) < -45, `it decays: ${(10 * Math.log10(last / first)).toFixed(1)} dB`);
      for (const hz of freqs) {
        const m = magnitude(h, sr, hz);
        worst = Math.max(worst, m);
        power += m * m;
        count++;
      }
    }
    assert.ok(worst <= REVERB_BOUND.peak, `${sr} Hz: |H| reaches ${worst.toFixed(2)} > ${REVERB_BOUND.peak}`);
    assert.ok(power / count <= REVERB_BOUND.power, `${sr} Hz: mean |H|^2 ${(power / count).toFixed(2)} > ${REVERB_BOUND.power}`);
    assert.ok(power / count >= REVERB_BOUND.power / 4, `${sr} Hz: the reverb is nearly silent`);
  }
  const [l, r] = impulseResponse(48000);
  let dot = 0, ll = 0, rr = 0;
  for (let i = 0; i < l.length; i++) { dot += l[i] * r[i]; ll += l[i] * l[i]; rr += r[i] * r[i]; }
  assert.ok(Math.abs(dot / Math.sqrt(ll * rr)) < 0.1, 'the two channels are decorrelated');
  assert.deepEqual(impulseResponse(22050)[0], impulseResponse(22050)[0]);
  assert.throws(() => impulseResponse(1000), RangeError);
});

// ---- level budget ---------------------------------------------------------------------

/** Loudest RMS over windows of `seconds`, hopping a quarter window. @param {Float32Array} x @param {number} n */
function loudest(x, n) {
  let best = 0;
  for (let a = 0; a + n <= x.length; a += Math.max(1, n >> 2)) {
    let e = 0;
    for (let i = a; i < a + n; i++) e += x[i] * x[i];
    best = Math.max(best, Math.sqrt(e / n));
  }
  return best;
}

test('level budget from the gain structure: peak well under -12 dBFS, the music clearly under a hover note', () => {
  const budget = levelBudget({ seconds: HOUR });
  assert.equal(PEAK_LIMIT_DB, -12);
  assert.ok(budget.peakDb <= PEAK_LIMIT_DB - 3, `worst-case peak ${budget.peakDb.toFixed(2)} dBFS`);
  // A hover note as the engine renders it (engine/audio/voices.js), measured on the same
  // footing: its loudest 400 ms window (about -30 dBFS). The budget's RMS is the power of
  // every source at one instant, which an offline render of the schedule matches within
  // about 0.5 dB on 400 ms windows. The steady music sits at least 6 dB under the hover
  // note, its loudest moment at least 4 dB under; and the pad, 98 to 367 Hz, sounds softer
  // still than its RMS beside notes at 0.6 to 1 kHz.
  const sr = 48000;
  const hover = Math.max(...HOVER_NOTES.map((_, i) => loudest(hoverVoice(i, sr), Math.round(0.4 * sr))));
  const hoverDb = toDb(hover);
  assert.ok(hoverDb > -33 && hoverDb < -27, `a hover note's loudest 400 ms: ${hoverDb.toFixed(1)} dBFS`);
  assert.ok(budget.rmsDb.median <= hoverDb - 6, `median RMS ${budget.rmsDb.median.toFixed(1)} dBFS against ${hoverDb.toFixed(1)}`);
  assert.ok(budget.rmsDb.max <= hoverDb - 4, `loudest RMS ${budget.rmsDb.max.toFixed(1)} dBFS against ${hoverDb.toFixed(1)}`);
  assert.ok(budget.rmsDb.median >= -40, `median RMS ${budget.rmsDb.median.toFixed(1)} dBFS: too quiet to hear`);
  assert.ok(budget.peakDb > PEAK_CEILING_DB.hover - 12, 'the budget is not vacuous');
  // The pieces of the structure the bound relies on.
  assert.ok(MIX.filter.qDb <= 20 * Math.log10(Math.SQRT1_2) + 1e-9, 'the pad filter never peaks above 0 dB');
  assert.ok(MIX.delay.toneQDb <= 20 * Math.log10(Math.SQRT1_2) + 1e-9, 'nor the echo\'s');
  assert.ok(MIX.delay.feedback > 0 && MIX.delay.feedback < 1);
  assert.equal(MIX.compressor.knee, 0, 'a hard knee, so the trim cancels the makeup exactly');
  const g = mixGains();
  assert.ok(Math.abs(g.trim * dbToGain(compressorMakeupDb(MIX.compressor)) - 1) < 1e-12);
  // Halving the step finds the same worst case (the sweep is fine enough).
  const fine = levelBudget({ seconds: 600, step: 0.05 });
  const coarse = levelBudget({ seconds: 600, step: 0.25 });
  assert.ok(Math.abs(fine.peakDb - coarse.peakDb) < 0.5, `${fine.peakDb} vs ${coarse.peakDb}`);
});

test('the specified shape: delay 0.45 s at 0.35, reverb 3 s, fades 3 s in and 1.5 s out, a fixed 1 kHz pad filter', () => {
  assert.equal(MIX.delay.seconds, 0.45);
  assert.equal(MIX.delay.feedback, 0.35);
  assert.equal(MIX.reverb.seconds, 3);
  assert.equal(MIX.master.fadeIn, 3);
  assert.equal(MIX.master.fadeOut, 1.5);
  // The pad's fundamentals are 98 to 367 Hz: a cutoff that moved at 800-1200 Hz changed
  // nothing anyone could hear and cost a filter recomputed every sample, so it stands still.
  assert.deepEqual(Object.keys(MIX.filter).sort(), ['hz', 'qDb']);
  assert.equal(MIX.filter.hz, 1000);
  assert.ok(CHORDS.every(chord => chord.pad.every(note => noteHz(note) < MIX.filter.hz / 2)), 'every pad fundamental is far under the cutoff');
  assert.equal(MIX.pad.attack, 4);
  assert.equal(MIX.pad.release, 6);
  assert.ok(MIX.pad.triangle < 0.5, 'a quiet triangle under the sine');
  assert.ok(MIX.pad.detuneCents > 0 && MIX.pad.detuneCents <= 6);
});

test('music modules stay pure: no Math.random, no packages; the score touches no browser global', async () => {
  const strip = (/** @type {string} */ s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
  for (const file of ['score.js', 'ambient.js']) {
    const source = strip(await readFile(new URL(`../app/music/${file}`, import.meta.url), 'utf8'));
    for (const m of source.matchAll(/\bfrom\s*['"]([^'"]+)['"]/g)) assert.ok(/^\.\/score\.js$/.test(m[1]), `${file} imports ${m[1]}`);
    assert.ok(!/\bimport\s*\(/.test(source), `${file} has a dynamic import`);
    assert.ok(!/Math\.random/.test(source), `${file} uses Math.random`);
    if (file === 'score.js') assert.ok(!/\b(?:window|document|globalThis|AudioContext|performance|setTimeout)\b/.test(source), 'score.js touches a browser global');
    assert.ok(!/\bnew\s+(?:webkit)?AudioContext\b/.test(source), `${file} makes an AudioContext`);
  }
});

// ---------------------------------------------------------------------------------------
// The player, against a stand-in AudioContext with a manual clock and a manual timer.

function fakeWebAudio({ state = 'running', sampleRate = 48000 } = {}) {
  /** @type {any[]} */
  const nodes = [];
  class Param {
    /** @param {any} owner @param {number} v */
    constructor(owner, v) { this.owner = owner; this.value = v; /** @type {any[]} */ this.calls = []; }
    /** @param {number} v @param {number} t */ setValueAtTime(v, t) { this.calls.push(['set', v, t]); }
    /** @param {number} v @param {number} t */ linearRampToValueAtTime(v, t) { this.calls.push(['linear', v, t]); }
    /** @param {number} v @param {number} t */ exponentialRampToValueAtTime(v, t) { if (!(v > 0)) throw new RangeError('exp to zero'); this.calls.push(['exp', v, t]); }
    /** @param {number} v @param {number} t @param {number} c */ setTargetAtTime(v, t, c) { this.calls.push(['target', v, t, c]); }
    /** @param {number} t */ cancelScheduledValues(t) { this.calls.push(['cancel', t]); }
  }
  class Node {
    /** @param {any} ctx @param {string} kind */
    constructor(ctx, kind) { this.context = ctx; this.kind = kind; /** @type {any[]} */ this.outputs = []; /** @type {any[]} every connection ever made */ this.links = []; this.disconnected = false; nodes.push(this); }
    /** @param {any} target */ connect(target) { this.outputs.push(target); this.links.push(target); return target; }
    disconnect() { this.outputs = []; this.disconnected = true; }
  }
  class Source extends Node {
    /** @param {any} ctx @param {string} kind */
    constructor(ctx, kind) { super(ctx, kind); this.startedAt = null; this.stoppedAt = null; /** @type {(() => void) | null} */ this.onended = null; this.ended = false; }
    /** @param {number} t */ start(t = 0) { if (this.startedAt !== null) throw new Error('started twice'); this.startedAt = t; }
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
    createOscillator() { const n = /** @type {any} */ (new Source(this, 'oscillator')); n.type = 'sine'; n.frequency = new Param(n, 440); n.detune = new Param(n, 0); return n; }
    createBiquadFilter() { const n = /** @type {any} */ (new Node(this, 'biquad')); n.type = 'lowpass'; n.frequency = new Param(n, 350); n.Q = new Param(n, 1); return n; }
    createDelay(/** @type {number} */ max) { const n = /** @type {any} */ (new Node(this, 'delay')); n.max = max; n.delayTime = new Param(n, 0); return n; }
    createConvolver() { const n = /** @type {any} */ (new Node(this, 'convolver')); n.normalize = true; n.buffer = null; return n; }
    createDynamicsCompressor() {
      const n = /** @type {any} */ (new Node(this, 'compressor'));
      for (const key of ['threshold', 'knee', 'ratio', 'attack', 'release']) n[key] = new Param(n, 0);
      return n;
    }
    createBufferSource() { const n = /** @type {any} */ (new Source(this, 'buffer')); n.buffer = null; n.loop = false; return n; }
    /** @param {number} channels @param {number} length @param {number} rate */
    createBuffer(channels, length, rate) {
      const data = Array.from({ length: channels }, () => new Float32Array(length));
      return { numberOfChannels: channels, length, sampleRate: rate, data, copyToChannel(/** @type {Float32Array} */ src, /** @type {number} */ i) { data[i].set(src); }, getChannelData(/** @type {number} */ i) { return data[i]; } };
    }
    resume() { this.calls.push('resume'); if (this.state !== 'closed') this.state = 'running'; return Promise.resolve(); }
    suspend() { this.calls.push('suspend'); if (this.state !== 'closed') this.state = 'suspended'; return Promise.resolve(); }
    close() { this.state = 'closed'; return Promise.resolve(); }
  }
  return { ctx: /** @type {any} */ (new FakeContext()), nodes };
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
  const setTimer = (/** @type {() => void} */ fn, /** @type {number} */ ms) => { const id = ++ids; timers.push({ at: clockMs + ms, fn, id }); return id; };
  const clearTimer = (/** @type {number} */ id) => { timers = timers.filter(t => t.id !== id); };
  const music = createMusic({ context: web.ctx, document: /** @type {any} */ (doc), setTimer, clearTimer });
  /** Runs timers due by now (in order, including ones they add). */
  const runTimers = () => {
    for (;;) {
      timers.sort((a, b) => a.at - b.at || a.id - b.id);
      const due = timers.find(t => t.at <= clockMs);
      if (!due) return;
      timers = timers.filter(t => t !== due);
      due.fn();
    }
  };
  /** Fires 'ended' for sources whose stop time has passed. */
  const endSources = () => {
    for (const n of web.nodes) {
      if (typeof n.startedAt !== 'number' || typeof n.stoppedAt !== 'number' || n.ended || n.stoppedAt > web.ctx.currentTime) continue;
      n.ended = true;
      n.onended?.();
    }
  };
  /** The audio clock runs only while the context runs. */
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
  return { web, doc, music, advance, freeze, runTimers, timers: () => timers };
}

/** The master gain: the gain node that feeds the compressor. */
const masterOf = (/** @type {any} */ web) => web.nodes.find((/** @type {any} */ n) => n.kind === 'gain' && n.outputs.some((/** @type {any} */ o) => o.kind === 'compressor'));

/** Checks that a param's automation never jumps: each 'set' lands on the value the param already has. */
function assertNoJumps(/** @type {any} */ param, /** @type {string} */ name, initial = 0) {
  let value = initial;
  let t = -Infinity;
  /** @type {[number, number][]} */
  let points = [];
  /** cancelScheduledValues(c) then setValueAtTime(v, c): v must be what the gain was at c before the cancel. */
  let held = /** @type {[number, number] | null} */ (null);
  const at = (/** @type {number} */ time) => {
    // The value the automation so far gives at `time` (linear between breakpoints).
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

test('player: needs a context, and builds nothing before play()', () => {
  assert.throws(() => createMusic(/** @type {any} */ ({})), TypeError);
  const { web, music } = rig();
  assert.equal(web.nodes.length, 1, 'only the destination');
  assert.equal(music.playing, false);
  assert.equal(music.wanted, false);
  music.stop();
  assert.equal(web.nodes.length, 1);
});

test('player: play() builds the graph once and fades in over 3 s from silence', () => {
  const { web, music, advance } = rig();
  music.play();
  music.play();
  assert.equal(music.playing, true);
  const compressors = web.nodes.filter(n => n.kind === 'compressor');
  assert.equal(compressors.length, 1);
  const comp = compressors[0];
  assert.equal(comp.threshold.value, MIX.compressor.threshold);
  assert.equal(comp.ratio.value, MIX.compressor.ratio);
  assert.equal(comp.knee.value, 0);
  const trim = comp.outputs[0];
  assert.ok(Math.abs(trim.gain.value - mixGains().trim) < 1e-12);
  assert.equal(trim.outputs[0], web.ctx.destination);
  const master = masterOf(web);
  assert.equal(master.gain.value, 0, 'the master starts silent');
  const ramp = master.gain.calls.find((/** @type {any[]} */ c) => c[0] === 'linear');
  assert.ok(Math.abs(ramp[1] - mixGains().master) < 1e-12);
  assert.ok(Math.abs(ramp[2] - MIX.master.fadeIn) < 1e-9, 'a 3 s fade in');
  assertNoJumps(master.gain, 'master');
  // Filters are Butterworth; the delay is 0.45 s with 0.35 feedback; the reverb is not normalised by the browser.
  for (const f of web.nodes.filter(n => n.kind === 'biquad')) assert.ok(f.Q.value <= -3);
  const delay = web.nodes.find(n => n.kind === 'delay');
  assert.equal(delay.delayTime.value, 0.45);
  const reverb = web.nodes.find(n => n.kind === 'convolver');
  assert.equal(reverb.normalize, false);
  assert.equal(reverb.buffer, null, 'the impulse response is rendered after the click, not in it');
  advance(0.1);
  assert.ok(reverb.buffer && reverb.buffer.numberOfChannels === 2 && reverb.buffer.length === 144000, 'then it is there');
  assert.ok(!web.nodes.some(n => n.kind === 'buffer'), 'no buffer source: nothing loops forever');
  // The pad filter stands still: nothing drives its frequency.
  const padFilter = web.nodes.find(n => n.kind === 'biquad' && n.frequency.value === MIX.filter.hz);
  assert.ok(padFilter && !web.nodes.some(n => n.outputs.includes(padFilter.frequency)));
  // The fixed graph is 15 nodes; the first chord adds five pad tones (4 nodes each) and the
  // sub (2), and the first bell is more than 2 s away.
  assert.equal(music.stats().nodes, 15 + 5 * 4 + 2);
  // Five pad tones (sine + triangle) and the sub for the first chord.
  const oscs = web.nodes.filter(n => n.kind === 'oscillator' && n.startedAt !== null && n.frequency.value > 40);
  const padHz = CHORDS[0].pad.map(noteHz);
  for (const hz of padHz) assert.equal(oscs.filter(o => Math.abs(o.frequency.value - hz) < 1e-9).length, 2, `two oscillators on ${hz}`);
  assert.ok(oscs.some(o => Math.abs(o.frequency.value - noteHz('D2')) < 1e-9), 'the sub on D2');
  const tris = oscs.filter(o => o.type === 'triangle');
  assert.equal(tris.length, 5);
  for (const tri of tris) assert.equal(tri.detune.value, MIX.pad.detuneCents);
  music.dispose();
});

test('player: tones and bells follow the score on the audio clock, and every gain ramps', () => {
  const { web, music, advance } = rig();
  music.play();
  advance(70);
  const expected = schedule(0, 70);
  const bellHz = new Set(expected.bells.map(b => b.hz));
  const carriers = web.nodes.filter(n => n.kind === 'oscillator' && n.startedAt !== null && bellHz.has(n.frequency.value));
  assert.ok(carriers.length >= expected.bells.length, `${carriers.length} bell carriers for ${expected.bells.length} bells`);
  const offset = 0.05; // START_DELAY_S
  const oscillators = web.nodes.filter(n => n.kind === 'oscillator' && n.startedAt !== null);
  const starts = new Set(oscillators.map(n => Math.round((n.startedAt - offset) * 1000)));
  for (const bell of expected.bells.filter(b => b.time < 68)) assert.ok(starts.has(Math.round(bell.time * 1000)), `the bell at ${bell.time.toFixed(2)} s starts on time`);
  // A tone's oscillators start on their first whole cycle of the song clock at or after the
  // tone's start: less than one period late.
  for (const tone of [...expected.pad, ...expected.sub].filter(t => t.start < 68)) {
    const mine = oscillators.filter(n => n.frequency.value === tone.hz && Math.abs(n.startedAt - offset - tone.start) < 0.5);
    assert.equal(mine.length, tone.part === 'pad' ? 2 : 1, `${tone.part} ${tone.note} at ${tone.start}`);
    for (const n of mine) {
      const hz = tone.hz * 2 ** (n.detune.value / 1200);
      const late = n.startedAt - offset - tone.start;
      assert.ok(late >= -1e-9 && late < 1 / hz, `${tone.note} starts ${(late * 1000).toFixed(2)} ms after its tone`);
      const cycles = (n.startedAt - offset) * hz;
      assert.ok(Math.abs(cycles - Math.round(cycles)) < 1e-6, `${tone.note} starts on a whole cycle (${cycles})`);
    }
  }
  // Every gain in the graph moves by ramps from where it is: no setValueAtTime jumps.
  for (const n of web.nodes.filter(n => n.kind === 'gain')) if (n.gain.calls.length) assertNoJumps(n.gain, 'a gain', n.gain.calls[0][0] === 'set' ? n.gain.calls[0][1] : n.gain.value);
  // Voice gains start from zero.
  for (const n of web.nodes.filter(n => n.kind === 'gain' && n.gain.calls.length && n.outputs.length)) {
    if (n.gain.calls[0][0] === 'set' && n !== masterOf(web)) assert.equal(n.gain.calls[0][1], 0);
  }
  music.dispose();
});

test('player: ended voices are disconnected; an hour leaves no more nodes than a minute', () => {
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
  assert.ok(hour.nodes <= minute.nodes + 24, `${hour.nodes} live nodes after an hour, ${minute.nodes} after a minute`);
  assert.ok(most < 120, `at most ${most} live nodes`);
  assert.ok(hour.voices <= 20, `${hour.voices} voices`);
  const ended = web.nodes.filter(n => n.ended);
  assert.ok(ended.length > 1000, `${ended.length} sources played and ended`);
  const stale = web.nodes.filter(n => (n.kind === 'oscillator' || n.kind === 'gain') && n.ended && !n.disconnected);
  assert.equal(stale.length, 0, 'every ended source is disconnected');
  assert.ok(Math.abs(hour.song - 3600) < 1, `song time ${hour.song}`);
  music.dispose();
});

test('player: a late timer never bursts: missed bells are skipped, sounding tones fade in now', () => {
  const { web, music, advance, freeze } = rig();
  music.play();
  advance(1);
  const before = web.nodes.length;
  // The clock runs 20 s while no timer fires (a frozen main thread).
  freeze(20);
  advance(0.3);
  const fresh = web.nodes.slice(before);
  const now = web.ctx.currentTime;
  const bellsNow = fresh.filter(n => n.kind === 'oscillator' && n.startedAt !== null && n.frequency.value > 400 && n.type === 'sine' && !n.detune.calls.length);
  assert.ok(bellsNow.length <= 4, `${bellsNow.length} bell oscillators at once (two per bell)`);
  for (const n of fresh.filter(n => typeof n.startedAt === 'number')) assert.ok(n.startedAt >= now - 0.6, `nothing is scheduled in the past: ${n.startedAt} at ${now}`);
  // The Bm11 tones that began at 16 s join with a fade from zero, not at full level.
  const joined = fresh.filter(n => n.kind === 'gain' && n.gain.calls[0]?.[0] === 'set' && n.gain.calls[0][1] === 0 && n.gain.calls[1]?.[0] === 'linear' && n.gain.calls[1][1] === 1);
  assert.equal(joined.length, 3, 'B2, D4 and the sub B1 (A3, E4 and F#4 still sound from the first chord)');
  for (const n of joined) assert.ok(n.gain.calls[1][2] - n.gain.calls[0][2] >= Math.min(JOIN_S, 0.5) - 1e-9);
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
  assert.ok(Math.abs(set[1] - mixGains().master * (1.2 / 3)) < 1e-3, `the fade starts at the current level ${set[1]}`);
  assert.deepEqual([ramp[0], ramp[1]], ['linear', 0]);
  assert.ok(Math.abs(ramp[2] - set[2] - MIX.master.fadeOut) < 1e-9);
  assertNoJumps(master.gain, 'master');
  const end = ramp[2];
  for (const n of web.nodes.filter(n => n.kind === 'oscillator' && n.startedAt !== null && n.outputs.length && n.frequency.value > 40)) {
    assert.ok(n.stoppedAt <= end + 1e-9, 'every voice stops by the end of the fade');
  }
  advance(2);
  await Promise.resolve();
  assert.equal(web.ctx.state, 'suspended', 'then the context suspends');
  assert.equal(music.stats().voices, 0);
});

test('player: on again during a fade out waits for silence, then fades in; the song continues', () => {
  const { web, music, advance } = rig();
  music.play();
  advance(10);
  music.stop();
  advance(0.5);
  music.play();
  const master = masterOf(web);
  assertNoJumps(master.gain, 'master');
  const [lastSet, lastRamp] = master.gain.calls.slice(-2);
  assert.equal(lastSet[1], 0);
  assert.ok(lastSet[2] >= 10 + MIX.master.fadeOut, 'the fade in starts once the fade out has reached zero');
  assert.ok(Math.abs(lastRamp[2] - lastSet[2] - MIX.master.fadeIn) < 1e-9);
  // New voices start after the old ones stopped.
  const oldStops = web.nodes.filter(n => n.kind === 'oscillator' && n.stoppedAt !== null && n.stoppedAt <= 11.5 + 1e-9).map(n => n.stoppedAt);
  const newStarts = web.nodes.filter(n => n.kind === 'oscillator' && n.startedAt > 11).map(n => n.startedAt);
  assert.ok(newStarts.length > 0 && Math.min(...newStarts) >= Math.max(...oldStops));
  advance(5);
  assert.ok(music.stats().song > 13 && music.stats().song < 18, `song time ${music.stats().song}`);
  music.dispose();
});

/** A param's value at time t, replaying its recorded automation as WebAudio would. @param {any} param @param {number} t */
function valueAt(param, t) {
  /** @type {any[]} */
  let events = [];
  for (const call of param.calls) {
    if (call[0] === 'cancel') { events = events.filter(e => e[2] < call[1]); continue; }
    events.push(call);
    events.sort((a, b) => a[2] - b[2]);
  }
  let value = param.value;
  for (let i = 0; i < events.length; i++) {
    const [kind, v, at] = events[i];
    if (t >= at) { value = v; continue; }
    if (i === 0 || kind === 'set') return value;
    const [, v0, t0] = events[i - 1];
    const f = (t - t0) / (at - t0);
    return kind === 'exp' && v0 > 0 ? v0 * (v / v0) ** f : v0 + (v - v0) * f;
  }
  return value;
}

/**
 * Every oscillator that sounds stops where its own envelope or the master is at zero: no
 * voice is ever cut while it can be heard.
 * @param {any} web
 */
function assertNoCuts(web) {
  const master = masterOf(web);
  let checked = 0;
  for (const n of web.nodes.filter((/** @type {any} */ n) => n.kind === 'oscillator' && n.startedAt !== null && n.stoppedAt !== null && n.stoppedAt > n.startedAt)) {
    // The envelope this oscillator feeds (a triangle goes through its fixed level first); a
    // bell's modulator feeds a frequency, not a gain, and stops with its carrier.
    let env = n.links[0];
    if (env?.kind === 'gain' && !env.gain.calls.length) env = env.links[0];
    if (!env || env.kind !== 'gain' || !env.links[0] || env.links[0].kind !== 'gain') continue;
    const level = valueAt(env.gain, n.stoppedAt) * valueAt(master.gain, n.stoppedAt);
    assert.ok(level < 1e-6, `${n.type} ${n.frequency.value.toFixed(2)} Hz stops at ${n.stoppedAt.toFixed(3)} s at ${level.toFixed(4)} (envelope ${valueAt(env.gain, n.stoppedAt).toFixed(3)}, master ${valueAt(master.gain, n.stoppedAt).toFixed(4)})`);
    checked++;
  }
  return checked;
}

test('player: off, on, off within a fade (Sound pressed three times) never cuts a voice that can be heard', () => {
  // [seconds from the first stop to the play, from the play to the second stop]
  for (const [gap, settle] of [[0.3, 0.3], [0.1, 1.2], [0.7, 0.75], [1.45, 0.05], [0.5, 2.5]]) {
    const { web, music, advance } = rig();
    music.play();
    advance(20);
    music.stop();
    advance(gap);
    music.play();
    advance(settle);
    music.stop();
    assertNoJumps(masterOf(web).gain, 'master');
    // Stopped again before its fade in began: the start in between never sounds, and
    // everything stops where the first fade out ends.
    if (gap + settle < MIX.master.fadeOut) {
      const quiet = Math.max(...web.nodes.filter(n => n.kind === 'oscillator' && n.stoppedAt !== null).map(n => n.stoppedAt));
      assert.ok(quiet <= 20 + MIX.master.fadeOut + 1e-9, `${gap}/${settle}: everything stops by the first fade's end (${quiet})`);
    }
    advance(3);
    assert.ok(assertNoCuts(web) > 10);
    assert.equal(music.stats().voices, 0);
    // On again: the song goes on from where it was left.
    music.play();
    advance(4);
    assert.ok(music.stats().song > 21 && music.stats().song < 30, `song time ${music.stats().song}`);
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
  assert.ok(assertNoCuts(web) > 10);
});

test('player: F#4, struck afresh over itself every 48 s, holds a steady level', () => {
  const { web, music, advance } = rig();
  music.play();
  advance(150, 250);
  const fsharp = noteHz('F#4');
  for (const [type, cents] of [['sine', -MIX.pad.detuneCents], ['triangle', MIX.pad.detuneCents]]) {
    const hz = fsharp * 2 ** (cents / 1200);
    const copies = web.nodes.filter(n => n.kind === 'oscillator' && n.type === type && n.frequency.value === fsharp && n.startedAt !== null);
    assert.ok(copies.length >= 3, `${copies.length} copies of the ${type}`);
    const envOf = (/** @type {any} */ n) => (n.links[0].gain.calls.length ? n.links[0] : n.links[0].links[0]);
    // The copies sum as phasors: in phase, the two gains add; out of phase, they cancel.
    let lowest = Infinity;
    for (let t = 8; t < 140; t += 0.05) {
      let re = 0, im = 0;
      for (const n of copies) {
        if (t < n.startedAt || t >= n.stoppedAt) continue;
        const v = valueAt(envOf(n).gain, t);
        const phase = 2 * Math.PI * (hz * n.startedAt % 1);
        re += v * Math.cos(phase);
        im -= v * Math.sin(phase);
      }
      lowest = Math.min(lowest, Math.hypot(re, im));
    }
    assert.ok(toDb(lowest) > -0.5, `the ${type} falls to ${toDb(lowest).toFixed(2)} dB at a restrike`);
  }
  music.dispose();
});

test('player: a hidden tab fades out and stops; visible again, it comes back if it was on', async () => {
  const { web, doc, music, advance, timers } = rig();
  music.play();
  advance(5);
  doc.set('hidden');
  assert.equal(music.playing, false);
  assert.equal(music.wanted, true);
  const master = masterOf(web);
  assert.deepEqual(master.gain.calls.at(-1).slice(0, 2), ['linear', 0]);
  advance(3);
  await Promise.resolve();
  assert.equal(web.ctx.state, 'suspended');
  assert.equal(timers().length, 0, 'no scheduler runs while hidden');
  doc.set('visible');
  assert.equal(music.playing, true);
  assert.equal(web.ctx.state, 'running');
  advance(1);
  assert.ok(music.stats().voices > 0);
  // Off while hidden stays off when the tab comes back.
  doc.set('hidden');
  music.stop();
  doc.set('visible');
  assert.equal(music.playing, false);
  // On while hidden waits for the tab.
  doc.set('hidden');
  music.play();
  assert.equal(music.playing, false);
  doc.set('visible');
  assert.equal(music.playing, true);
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
  assert.ok(web.nodes.filter(n => n.startedAt !== null).every(n => n.stoppedAt !== null), 'every source has a stop');
  assert.ok(web.nodes.filter(n => n.kind !== 'destination').every(n => n.disconnected), 'every node is disconnected');
  assert.equal(music.stats().nodes, 0);
  assert.notEqual(web.ctx.state, 'closed', 'the context belongs to the caller');
  const count = web.nodes.length;
  music.play();
  music.stop();
  advance(5);
  assert.equal(web.nodes.length, count, 'after dispose nothing is built');
  assert.equal(music.playing, false);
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
