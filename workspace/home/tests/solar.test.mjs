// The solar act's constellation creatures and the hatch clock (engine/acts/solar/creatures.js,
// constellation.js, hatch.js): plain node, no three.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BODIES } from '../engine/acts/solar/bodies.js';
import { CREATURES, DUST_MAX, creatureOf, creaturePose, dustAt, morphPose } from '../engine/acts/solar/creatures.js';
import { DUST_BY_TIER, formSchedule, starPeak } from '../engine/acts/solar/constellation.js';
import { HATCH_CUES, HATCH_FLASH, HATCH_SECONDS, hatchAt, hatchScene } from '../engine/acts/solar/hatch.js';
import { pickFrom } from '../engine/acts/shared/stones.js';

const HOME = fileURLToPath(new URL('..', import.meta.url));
const ALL = Object.values(CREATURES);
const KUN = CREATURES.about;

/** Every figure a creature has: the first and, for Kun, the morph. */
const figures = c => [{ who: c.id, points: c.points, stars: c.stars, edges: c.edges, dust: c.dust }, ...(c.morph ? [{ who: `${c.id}:morph`, ...c.morph }] : [])];

// ============================================================== creatures ===

test('one creature per body, keyed in bodies.js order', () => {
  assert.deepEqual(Object.keys(CREATURES), BODIES.map(b => b.id));
  for (const [id, c] of Object.entries(CREATURES)) {
    assert.equal(c.id, id);
    assert.ok(typeof c.name === 'string' && c.name.length > 0, id);
    assert.ok(typeof c.nameZh === 'string' && /[一-鿿]/.test(c.nameZh), id);
    assert.equal(creatureOf(id), c);
  }
  assert.throws(() => creatureOf('pluto'), /no creature/);
  // only Kun turns into another creature
  assert.deepEqual(ALL.filter(c => c.morph).map(c => c.id), ['about']);
  assert.equal(KUN.morph?.name, 'Peng');
});

test('each figure has a readable number of key stars, all finite and inside the box', () => {
  for (const c of ALL) {
    assert.ok(c.count >= 18 && c.count <= 42, `${c.id}: ${c.count} key stars`);
    for (const f of figures(c)) {
      assert.equal(f.points.length, c.count * 3, f.who);
      for (const v of f.points) assert.ok(Number.isFinite(v) && v >= -1.2 && v <= 1.2, `${f.who}: ${v}`);
      assert.equal(f.stars.length, c.count, f.who);
      for (const m of f.stars) assert.ok(m >= 0 && m <= 1, `${f.who}: magnitude ${m}`);
      // a few heroes, most dim
      const bright = [...f.stars].filter(m => m >= 0.8).length;
      assert.ok(bright >= 1 && bright <= 5, `${f.who}: ${bright} hero stars`);
      const median = [...f.stars].sort((a, b) => a - b)[Math.floor(c.count / 2)];
      assert.ok(median <= 0.5, `${f.who}: median star ${median} is not dim`);
    }
  }
});

test('edges: valid indices, no self-loops, no duplicates, every star on a line or a hero', () => {
  for (const c of ALL) {
    for (const f of figures(c)) {
      assert.equal(f.edges.length % 2, 0, f.who);
      const seen = new Set();
      const used = new Set();
      for (let e = 0; e < f.edges.length; e += 2) {
        const [a, b] = [f.edges[e], f.edges[e + 1]];
        assert.ok(Number.isInteger(a) && a >= 0 && a < c.count, `${f.who}: edge ${a}`);
        assert.ok(Number.isInteger(b) && b >= 0 && b < c.count, `${f.who}: edge ${b}`);
        assert.notEqual(a, b, `${f.who}: self-loop at ${a}`);
        const key = a < b ? `${a}-${b}` : `${b}-${a}`;
        assert.ok(!seen.has(key), `${f.who}: duplicate edge ${key}`);
        seen.add(key);
        used.add(a);
        used.add(b);
      }
      for (let i = 0; i < c.count; i++) assert.ok(used.has(i) || f.stars[i] >= 0.8, `${f.who}: star ${c.names[i]} is on no line`);
    }
  }
});

test("Kun's morph is the same stars as another figure", () => {
  assert.equal(KUN.morph.points.length, KUN.points.length);
  assert.equal(KUN.morph.stars.length, KUN.stars.length);
  assert.equal(KUN.morph.dust.count, KUN.dust.count);
  const a = new Float32Array(KUN.count * 3);
  assert.deepEqual([...morphPose(KUN, 0, a)], [...KUN.points]);
  assert.deepEqual([...morphPose(KUN, 1, a)], [...KUN.morph.points]);
  morphPose(KUN, 0.5, a);
  for (let i = 0; i < a.length; i++) assert.ok(Math.abs(a[i] - (KUN.points[i] + KUN.morph.points[i]) / 2) < 1e-6);
  // the others ignore morph
  const d = CREATURES.projects;
  const b = new Float32Array(d.count * 3);
  assert.deepEqual([...morphPose(d, 1, b)], [...d.points]);
});

test('joints: 2 to 6 per creature, valid stars, slow motions', () => {
  for (const c of ALL) {
    const own = c.morph ? c.joints.filter(j => j.stage === 0) : c.joints;
    assert.ok(own.length >= 2 && own.length <= 6, `${c.id}: ${own.length} joints`);
    if (c.morph) {
      const theirs = c.joints.filter(j => j.stage === 1);
      assert.ok(theirs.length >= 2 && theirs.length <= 6, `${c.id} morph: ${theirs.length} joints`);
    }
    for (const j of c.joints) {
      assert.ok(['turn', 'shift'].includes(j.kind), `${c.id}.${j.name}`);
      assert.ok(Math.abs(Math.hypot(...j.axis) - 1) < 1e-9, `${c.id}.${j.name}: unit axis`);
      assert.ok(j.freq > 0 && j.freq <= 0.35, `${c.id}.${j.name}: ${j.freq} Hz is not slow`);
      assert.ok(j.amp > 0 && j.amp <= 0.6, `${c.id}.${j.name}: amplitude ${j.amp}`);
      assert.equal(j.points.length, j.weights.length);
      assert.equal(j.points.length, j.lags.length);
      for (const i of j.points) assert.ok(i < c.count, `${c.id}.${j.name}: star ${i}`);
    }
  }
});

test('creaturePose is deterministic, finite, moves with time and stays near the box', () => {
  for (const c of ALL) {
    const a = new Float32Array(c.count * 3);
    const b = new Float32Array(c.count * 3);
    for (const [t, m, w] of [[0, 0, 1], [1.7, 0, 1], [3.3, 1, 1], [12.5, 0.4, 0.6], [100, 1, 0], [1e5, 0, 1]]) {
      creaturePose(c, t, a, m, w);
      creaturePose(c, t, b, m, w);
      assert.deepEqual([...a], [...b], `${c.id} at ${t}`);
      for (const v of a) assert.ok(Number.isFinite(v) && Math.abs(v) <= 1.3, `${c.id} at ${t}: ${v}`);
    }
    creaturePose(c, 0, a);
    creaturePose(c, 2.1, b);
    assert.ok(a.some((v, i) => Math.abs(v - b[i]) > 1e-3), `${c.id} does not move`);
    // junk inputs read as rest values, not NaN
    creaturePose(c, NaN, a, NaN, NaN);
    for (const v of a) assert.ok(Number.isFinite(v), c.id);
    // asleep (awake 0) it is still: no joint motion
    creaturePose(c, 0, a, 0, 0);
    creaturePose(c, 2.1, b, 0, 0);
    assert.deepEqual([...a], [...b], `${c.id} moves while asleep`);
  }
});

test('dust: valid anchors, finite places on the posed figure', () => {
  for (const c of ALL) {
    for (const f of figures(c)) {
      const d = f.dust;
      assert.equal(d.count, DUST_MAX, f.who);
      const posed = creaturePose(c, 1.3, new Float32Array(c.count * 3), f.who.endsWith(':morph') ? 1 : 0);
      const out = new Float32Array(3);
      for (let k = 0; k < d.count; k++) {
        for (let q = 0; q < 3; q++) assert.ok(d.idx[3 * k + q] < c.count, `${f.who}: dust ${k}`);
        assert.ok(d.bary[2 * k] >= 0 && d.bary[2 * k + 1] >= 0 && d.bary[2 * k] + d.bary[2 * k + 1] <= 1 + 1e-6, `${f.who}: dust ${k}`);
        assert.ok(d.mag[k] > 0 && d.mag[k] <= 1, `${f.who}: dust ${k}`);
        dustAt(d, k, posed, out, 0);
        for (const v of out) assert.ok(Number.isFinite(v) && Math.abs(v) <= 1.35, `${f.who}: dust ${k} at ${v}`);
      }
    }
  }
});

test('the renderer forms each creature in order and lights heroes above the glow threshold', () => {
  for (const c of ALL) {
    const s = formSchedule(c);
    for (let i = 0; i < c.count; i++) {
      assert.ok(s.star[2 * i] >= 0 && s.star[2 * i] + s.star[2 * i + 1] <= 1, `${c.id}: star ${i}`);
    }
    for (let e = 0; e < c.edges.length / 2; e++) {
      // a line starts once its first star has (nearly) landed, and is drawn by form 1
      const a = c.edges[2 * e];
      assert.ok(s.edge[2 * e] + 1e-6 >= s.star[2 * a] + s.star[2 * a + 1] * 0.85 || s.edge[2 * e] >= 0.88 - 1e-6, `${c.id}: edge ${e}`);
      assert.ok(s.edge[2 * e] + s.edge[2 * e + 1] <= 1, `${c.id}: edge ${e}`);
      if (e > 0) assert.ok(s.edge[2 * e] >= s.edge[2 * e - 2] - 0.2, `${c.id}: edges draw in order`);
    }
    for (let k = 0; k < DUST_MAX; k++) assert.ok(s.dust[2 * k] + s.dust[2 * k + 1] <= 1 + 1e-6, `${c.id}: dust ${k}`);
  }
  assert.ok(starPeak(1) >= 1.5 && starPeak(1) <= 4, 'hero stars bloom');
  assert.ok(starPeak(0.2) < 0.8, 'dim stars stay under the glow threshold');
  assert.deepEqual(DUST_BY_TIER.length, 4);
  for (let t = 1; t < 4; t++) assert.ok(DUST_BY_TIER[t] >= DUST_BY_TIER[t - 1] && DUST_BY_TIER[t] <= DUST_MAX);
});

// ================================================================== hatch ===

test('the hatch is at most 6 s and ends at rest', () => {
  assert.ok(HATCH_SECONDS > 0 && HATCH_SECONDS <= 6);
  assert.ok(HATCH_FLASH > 0 && HATCH_FLASH < HATCH_SECONDS);
  BODIES.forEach((b, i) => {
    for (const t of [HATCH_SECONDS, HATCH_SECONDS + 1, 1e9, NaN]) {
      const h = hatchAt(t, i);
      assert.deepEqual({ ...h, seed: 0 }, { wobble: 0, crack: 1, glow: 0, shell: 1, form: 1, morph: b.id === 'about' ? 1 : 0, seed: 0 }, `${b.id} at ${t}`);
    }
    const h = hatchAt(-1, i);
    assert.deepEqual({ ...h, seed: 0 }, { wobble: 0, crack: 0, glow: 0, shell: 0, form: 0, morph: 0, seed: 0 }, `${b.id} before`);
    assert.ok(h.seed >= 0 && h.seed < 1);
    // just before the end it has already arrived (no jump at the end)
    const e = hatchAt(HATCH_SECONDS - 1e-3, i);
    for (const k of ['crack', 'shell', 'form']) assert.ok(Math.abs(e[k] - 1) < 1e-3, `${b.id}.${k}`);
    assert.ok(Math.abs(e.wobble) < 1e-6 && e.glow < 1e-3, b.id);
    if (b.id === 'about') assert.ok(Math.abs(e.morph - 1) < 1e-3);
  });
  assert.deepEqual(hatchScene(HATCH_SECONDS), { frame: 1, flash: 0 });
  assert.deepEqual(hatchScene(-1), { frame: 0, flash: 0 });
});

test('crack, shell, form and morph never go back; values stay in range', () => {
  const STEP = 0.001;
  BODIES.forEach((b, i) => {
    const prev = { crack: 0, shell: 0, form: 0, morph: 0 };
    let peak = 0;
    let peakAt = 0;
    const out = { wobble: 0, crack: 0, glow: 0, shell: 0, form: 0, morph: 0, seed: 0 };
    for (let t = -0.2; t <= HATCH_SECONDS + 0.2; t += STEP) {
      const h = hatchAt(t, i, out);
      assert.equal(h, out, 'writes into out');
      for (const k of /** @type {const} */ (['crack', 'shell', 'form', 'morph'])) {
        assert.ok(h[k] >= prev[k] - 1e-12, `${b.id}.${k} went back at ${t.toFixed(3)}`);
        assert.ok(h[k] >= 0 && h[k] <= 1, `${b.id}.${k} = ${h[k]}`);
        prev[k] = h[k];
      }
      assert.ok(h.glow >= 0 && Number.isFinite(h.glow), `${b.id}.glow at ${t}`);
      assert.ok(Math.abs(h.wobble) < 0.3, `${b.id}.wobble at ${t}`);
      if (b.id !== 'about') assert.equal(h.morph, 0);
      if (h.glow > peak) {
        peak = h.glow;
        peakAt = t;
      }
    }
    assert.ok(peak >= 3 && peak <= 6, `${b.id}: glow peaks at ${peak}`);
    assert.ok(Math.abs(peakAt - HATCH_FLASH) < 0.05, `${b.id}: glow peaks at ${peakAt}, not the flash`);
    // the shells split only after the flash; the creature forms only after they do
    assert.equal(hatchAt(HATCH_FLASH - 0.01, i).shell, 0);
    assert.equal(hatchAt(HATCH_FLASH, i).form, 0);
    assert.equal(hatchAt(HATCH_FLASH - 0.01, i).crack < 1, true);
  });
});

test('three wobbles per body, each stronger, staggered between bodies', () => {
  const starts = [];
  BODIES.forEach((b, i) => {
    /** @type {number[]} */
    const peaks = [];
    let inside = false;
    let best = 0;
    let first = -1;
    for (let t = 0; t <= HATCH_FLASH; t += 0.001) {
      const w = Math.abs(hatchAt(t, i).wobble);
      if (w > 1e-4) {
        if (first < 0) first = t;
        inside = true;
        best = Math.max(best, w);
      } else if (inside && w === 0) {
        peaks.push(best);
        inside = false;
        best = 0;
      }
    }
    if (inside) peaks.push(best);
    assert.equal(peaks.length, 3, `${b.id}: ${peaks.length} wobbles`);
    assert.ok(peaks[0] < peaks[1] && peaks[1] < peaks[2], `${b.id}: ${peaks.map(p => p.toFixed(3))}`);
    starts.push(first);
  });
  const sorted = [...starts].sort((a, b) => a - b);
  for (let k = 1; k < sorted.length; k++) assert.ok(sorted[k] - sorted[k - 1] > 0.05, 'bodies staggered');
});

test('the scene: the camera frames all seven at the start, one brief flash at the crack', () => {
  let prev = 0;
  let flashPeak = 0;
  let flashAt = 0;
  for (let t = 0; t <= HATCH_SECONDS; t += 0.001) {
    const s = hatchScene(t);
    assert.ok(s.frame >= prev - 1e-12 && s.frame <= 1);
    prev = s.frame;
    assert.ok(s.flash >= 0 && s.flash <= 1);
    if (s.flash > flashPeak) {
      flashPeak = s.flash;
      flashAt = t;
    }
  }
  assert.equal(hatchScene(1).frame, 1);
  assert.ok(Math.abs(flashPeak - 1) < 1e-3 && Math.abs(flashAt - HATCH_FLASH) < 0.01);
  // brief: gone well within a second
  assert.ok(hatchScene(HATCH_FLASH - 0.2).flash < 1e-6 && hatchScene(HATCH_FLASH + 0.8).flash < 0.01);
});

test('sound cues: sorted, inside the hatch, a handful of ticks and one chime at the flash', () => {
  assert.ok(Object.isFrozen(HATCH_CUES));
  let prev = -Infinity;
  for (const c of HATCH_CUES) {
    assert.ok(c.t >= prev, 'sorted');
    prev = c.t;
    assert.ok(c.t >= 0 && c.t <= HATCH_SECONDS);
    assert.ok(['tick', 'chime'].includes(c.kind));
    assert.ok(c.kind === 'chime' ? c.index === -1 : Number.isInteger(c.index) && c.index >= 0 && c.index < BODIES.length);
  }
  const ticks = HATCH_CUES.filter(c => c.kind === 'tick');
  const chimes = HATCH_CUES.filter(c => c.kind === 'chime');
  assert.ok(ticks.length >= 3 && ticks.length <= 12, `${ticks.length} ticks`);
  assert.equal(chimes.length, 1);
  assert.equal(chimes[0].t, HATCH_FLASH);
  // each tick falls on a wobble of its body
  for (const c of ticks) assert.ok(Math.abs(hatchAt(c.t, c.index).wobble) > 0.02, `tick at ${c.t} off its wobble`);
  assert.ok(ticks.every(c => c.t < HATCH_FLASH));
});

// ================================================================= purity ===

/** Import specifiers in a module's source, comments stripped. */
function specifiers(text) {
  const src = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
  const found = [];
  for (const m of src.matchAll(/\bimport\s*(?:[\w$*{}\s,]+?\s*from\s*)?["']([^"']+)["']/g)) found.push(m[1]);
  for (const m of src.matchAll(/\bexport\s*(?:\*(?:\s*as\s+[\w$]+)?|\{[^}]*\})\s*from\s*["']([^"']+)["']/g)) found.push(m[1]);
  for (const m of src.matchAll(/\bimport\s*\(\s*["']([^"']+)["']\s*\)/g)) found.push(m[1]);
  return found;
}

test('creatures, constellation and hatch import no bare specifiers (no three, no packages), transitively', async () => {
  for (const entry of ['engine/acts/solar/creatures.js', 'engine/acts/solar/constellation.js', 'engine/acts/solar/hatch.js']) {
    const seen = new Set();
    const visit = async file => {
      if (seen.has(file)) return;
      seen.add(file);
      for (const s of specifiers(await readFile(file, 'utf8'))) {
        assert.ok(s.startsWith('./') || s.startsWith('../'), `${entry} reaches "${s}" via ${file}`);
        await visit(resolve(dirname(file), s));
      }
    };
    await visit(join(HOME, entry));
  }
  // and the data module imports nothing at all
  assert.deepEqual(specifiers(await readFile(join(HOME, 'engine/acts/solar/creatures.js'), 'utf8')), []);
});

test('the sun is never picked: an entry with no hit area answers nothing', () => {
  const sun = { id: 'sun', kind: 'sun', x: 100, y: 100, r: 80, hit: 0, depth: 30, visible: true };
  const earth = { id: 'about', kind: 'planet', x: 150, y: 100, r: 8, hit: 20, depth: 10, visible: true };
  assert.equal(pickFrom([sun], 100, 100), null, 'not even at its centre');
  assert.equal(pickFrom([sun, earth], 150, 100), 'about');
  assert.equal(pickFrom([sun, earth], 110, 100), null);
});

test("a dive's shot turns until the sun's glow is out of the frame, and not when it already is", async () => {
  const { SHOT_CLEAR, clearShot, sunMargin } = await import('../engine/acts/solar/shot.js');
  // the sun dead ahead, behind the camera, and off to the side
  assert.ok(sunMargin([0, 0, 20], [0, 0, 0], 34, 1.6, 3) < 0, 'looking at the sun');
  assert.ok(sunMargin([0, 0, 5], [0, 0, 10], 34, 1.6, 3) > 0, 'the sun behind the camera');
  assert.ok(sunMargin([40, 0, 0], [40, 0, -10], 34, 1.6, 3) > 0, 'the sun far off to the side');
  // a planet dive from the sun's side: no turn needed
  const near = clearShot({ body: [6.6, 0, 0], dir: [-0.7, 0.3, 0.65], dist: 4.8, aimSide: 0.5, aimLift: 0, fov: 34, aspect: 1.6, glow: 3.36, minY: 0.2 });
  assert.equal(near.turn, 0);
  assert.equal(near.lift, 0);
  // a creature dive at Venus, from the outside looking in: the (receded) sun would be in the
  // middle of the frame; turned, it leaves it
  const dir = [0.8, 0.35, 0.2];
  const l = Math.hypot(...dir);
  const o = { body: [6.6, 0, 0], dir: dir.map(c => c / l), dist: 15.8, aimSide: 1.4, aimLift: 0, fov: 34, aspect: 1.6, glow: 1.27, minY: 0.2 };
  const far = clearShot(o);
  assert.ok(far.margin >= SHOT_CLEAR, `cleared (margin ${far.margin.toFixed(2)})`);
  assert.ok(far.turn !== 0 || far.lift !== 0, 'by turning or lifting');
  assert.ok(Math.abs(far.turn) <= Math.PI && far.lift >= 0 && Number.isFinite(far.margin));
  // when nothing clears (a glow too big for any turn), the best try is still returned
  const none = clearShot({ ...o, glow: 6 });
  assert.ok(none.margin < SHOT_CLEAR && Number.isFinite(none.turn) && Number.isFinite(none.lift));
});
