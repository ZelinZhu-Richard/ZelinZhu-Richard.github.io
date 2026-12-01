// The motion system's pure helpers (workspace/motion/motion.js) and its promises: the first screen assembles in
// under 900ms, reveals finish before the middle of the window, nothing moves more than it says, and the module
// does nothing on a page that does not wear the instrument look.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import {
  TIMING, revealLength, odometerLength, batchDelay, arrivalPlan, clamp, lerp, damp, easeOutCubic, scrollProgress, viewProgress,
  parallaxOffset, parallaxTop, revealMode, passedMiddle, groupLines, odometer, countAt, tilt, ORRERY, orreryPose, crankPose, skyOptions,
  quietZones, ROLL, TILT, LATE, boot,
} from '../motion.js';
import { SKYFIELD_PRESET_NAMES } from '../../skyfield/skyfield.js';
import { pages } from '../../../site/pages.mjs';

const research = pages().get('research/index.html');

test('small maths: clamp, lerp, damping that does not depend on the frame rate, an ease that ends where it should', () => {
  assert.equal(clamp(-1), 0);
  assert.equal(clamp(2), 1);
  assert.equal(clamp(5, -3, 3), 3);
  assert.equal(lerp(10, 20, 0.25), 12.5);
  // Two half steps land where one whole step does.
  const whole = damp(0, 100, 6, 1 / 30);
  const halves = damp(damp(0, 100, 6, 1 / 60), 100, 6, 1 / 60);
  assert.ok(Math.abs(whole - halves) < 1e-9);
  assert.ok(whole > 0 && whole < 100);
  assert.equal(easeOutCubic(0), 0);
  assert.equal(easeOutCubic(1), 1);
  assert.ok(easeOutCubic(0.5) > 0.5, 'quick start, slow settle');
});

test('scroll and view progress stay in 0 to 1; parallax crosses zero mid-window and never passes its amount', () => {
  assert.equal(scrollProgress(0, 3000, 800), 0);
  assert.equal(scrollProgress(2200, 3000, 800), 1);
  assert.equal(scrollProgress(5000, 3000, 800), 1);
  assert.equal(scrollProgress(100, 500, 800), 1, 'a page shorter than the window is read');
  assert.equal(viewProgress(800, 100, 800), 0, 'entering at the bottom');
  assert.equal(viewProgress(-100, 100, 800), 1, 'leaving at the top');
  assert.equal(parallaxOffset(800, 100, 800, 28), -28);
  assert.equal(parallaxOffset(-100, 100, 800, 28), 28);
  assert.ok(Math.abs(parallaxOffset(350, 100, 800, 28)) < 1e-9, 'zero with the heading in the middle');
  for (let top = -2000; top <= 2000; top += 97) assert.ok(Math.abs(parallaxOffset(top, 120, 900, 12)) <= 12);
  // The title: exactly where it is laid out at the top of the page, then at most its amount.
  assert.equal(parallaxTop(0, 900, 14), 0);
  assert.equal(parallaxTop(450, 900, 14), 7);
  assert.equal(parallaxTop(9000, 900, 14), 14);
});

test('a block met above the middle appears at once; one met lower must be done before it gets there', () => {
  assert.equal(revealMode(100, 800), 'instant');
  assert.equal(revealMode(399, 800), 'instant');
  assert.equal(revealMode(400, 800), 'animate');
  assert.equal(passedMiddle(399, 800), true);
  assert.equal(passedMiddle(500, 800), false);
});

test('reveal lengths: every kind finishes, staggers are capped, and the first screen assembles in under 900ms', () => {
  for (const kind of ['rise', 'lines', 'items', 'rule', 'plate', 'plot', 'orrery', 'header', 'footer', 'eyebrow', 'eyebrow']) {
    const ms = revealLength(kind, 3);
    assert.ok(ms > 0 && ms <= 1100, `${kind}: ${ms}ms`);
  }
  assert.equal(revealLength('lines', 40), revealLength('lines', TIMING.lineCap), 'long paragraphs do not keep the reader waiting');
  assert.equal(revealLength('items', 40), revealLength('items', TIMING.itemCap));
  assert.equal(batchDelay(0, false), 0);
  assert.equal(batchDelay(99, false), TIMING.stepCap);
  assert.equal(batchDelay(99, true), TIMING.arriveCap);
  // The arrival as it is on the Research page: the first eight blocks, in order, with the most lines and items
  // any width can give them (a +40ms allowance covers the two frames between arming a block and letting it go).
  const body = research.slice(research.indexOf('<body'));
  const first = [...body.matchAll(/data-reveal="([\w-]+)"/g)].slice(0, 8).map(m => m[1]);
  assert.deepEqual(first, ['header', 'eyebrow', 'lines', 'lines', 'rise', 'orrery', 'rule', 'items']);
  const plan = arrivalPlan(first.map(kind => [kind, kind === 'items' ? 4 : 99]));
  assert.ok(plan.end + 40 < 900, `the first screen assembles in ${plan.end}ms (+40)`);
  assert.deepEqual(plan.starts, [...plan.starts].sort((a, b) => a - b), 'in order: header, title, lede, readout');
});

test('words become lines by their tops; dials roll digit by digit and count from zero', () => {
  assert.deepEqual(groupLines([0, 0, 1, 30, 30, 61, 60]), [[0, 1, 2], [3, 4], [5, 6]]);
  assert.deepEqual(groupLines([]), []);
  assert.deepEqual(odometer('03.2'), [{ ch: '0', digit: 0 }, { ch: '3', digit: 3 }, { ch: '.', digit: null }, { ch: '2', digit: 2 }]);
  assert.equal(odometerLength('03.4'), 80 + 2 * TIMING.odoStep + TIMING.odo);
  assert.ok(odometerLength('03.4') < 900);
  assert.equal(countAt(100, 0), 0);
  assert.equal(countAt(100, 1), 100);
  let last = -1;
  for (let t = 0; t <= 1; t += 0.05) { const v = countAt(75, t); assert.ok(v >= last); last = v; }
});

test('cards lean at most a degree, towards the pointer', () => {
  assert.deepEqual(tilt(50, 50, 100, 100), { rx: 0, ry: 0 });
  const corner = tilt(100, 0, 100, 100, 1);
  assert.deepEqual(corner, { rx: 1, ry: 1 }, 'top right: the top comes forward, the right side back');
  for (const [x, y] of [[-500, -500], [900, 900], [0, 100]]) {
    const { rx, ry } = tilt(x, y, 200, 80, 0.6);
    assert.ok(Math.abs(rx) <= 0.6 && Math.abs(ry) <= 0.6);
  }
});

test('the orrery: the scroll turns its dial and runs the planet round, the pointer tilts it a little', () => {
  const rest = orreryPose(0, 0, 0, 134);
  assert.equal(rest.dial, 0);
  assert.equal(rest.angle, 134);
  assert.ok(rest.planet.front);
  assert.ok(Math.abs(rest.planet.x - Math.cos((134 * Math.PI) / 180) * ORRERY.rx) < 0.01);
  assert.deepEqual([rest.ecliptic, rest.equator], [0, 1]);
  const down = orreryPose(1000, 0, 0, 134);
  assert.equal(down.dial, 1000 * ORRERY.dialPerPx);
  assert.ok(down.angle >= 0 && down.angle < 360);
  // Round the back of its orbit the planet is behind the sphere.
  const behind = orreryPose(0, 0, 0, 270);
  assert.equal(behind.planet.front, false);
  const leaning = orreryPose(0, 5, -5, 0);
  assert.equal(leaning.ecliptic, ORRERY.eclipticPerPointer, 'the pointer is clamped');
  assert.equal(leaning.equator, +(1 - ORRERY.equatorPerPointer).toFixed(3));
  assert.ok(ORRERY.eclipticPerPointer <= 5 && ORRERY.equatorPerPointer <= 0.15, 'a few degrees, not a spin');
});

test('the crank: lit as far as the reader has come, four turns a page', () => {
  assert.deepEqual(crankPose(0), { fill: 0, angle: 0 });
  assert.deepEqual(crankPose(1), { fill: 1, angle: 1440 });
  assert.deepEqual(crankPose(2), { fill: 1, angle: 1440 });
  assert.equal(crankPose(0.5).angle, 720);
});

test('the live sky: options from the page\'s canvas, the sky\'s own tiers, quiet zones kept to the window', () => {
  // The Research page's canvas, as pages.mjs writes it: its preset is one the sky knows, and no seed (its own).
  const canvas = research.match(/<canvas class="skyfield" aria-hidden="true" data-preset="([\w-]+)"(?: data-seed="(\d+)")?><\/canvas>/);
  assert.ok(canvas, 'the sky canvas');
  assert.deepEqual(skyOptions({ preset: canvas[1], seed: canvas[2] }), { preset: 'research', tier: 'auto' });
  assert.ok(SKYFIELD_PRESET_NAMES.includes(skyOptions({ preset: canvas[1] }).preset));
  assert.deepEqual(skyOptions({}), { preset: 'page', tier: 'auto' }, "'page' keeps the homepage's seed");
  assert.deepEqual(skyOptions({ preset: 'art', seed: '7' }), { preset: 'art', tier: 'auto', seed: 7 });
  assert.deepEqual(skyOptions({ preset: 'art', seed: 'x' }), { preset: 'art', tier: 'auto' }, 'a seed that is not a number is ignored');
  assert.equal(skyOptions({ preset: 'research' }, { saveData: true }), null, 'no sky when saving data');
  const zones = quietZones([
    { x: 300.4, width: 840.2 }, // the reading column: the window's full height
    { x: 40, y: -20, width: 100, height: 600 }, // the page scale, partly above the window
    { x: 1200, y: 2000, width: 200, height: 100 }, // a margin note far below: dropped
    { x: 1300, y: 500, width: 400, height: 100 }, // one past the right edge: kept to it
  ], 1440, 900);
  assert.deepEqual(zones, [{ x: 300, width: 841 }, { x: 40, y: 0, width: 100, height: 580 }, { x: 1300, y: 500, width: 140, height: 100 }]);
  assert.equal(quietZones(Array.from({ length: 10 }, (_, i) => ({ x: i * 10, y: 0, width: 5, height: 5 })), 1000, 800).length, 6, 'at most the six the sky draws');
});

test('the hover selectors name things the Research page has, and the late-marked blocks exist', () => {
  const classes = new Set([...research.matchAll(/class="([^"]+)"/g)].flatMap(m => m[1].split(/\s+/)));
  for (const selector of [...ROLL.split(','), ...TILT.split(','), ...LATE.map(([s]) => s)]) {
    if (selector === '.stone-next') continue; // added by the stones build (workspace/stones), after pages.mjs
    for (const name of selector.match(/\.[\w-]+/g)) assert.ok(classes.has(name.slice(1)), `${selector}: .${name.slice(1)}`);
  }
});

test('the module does nothing on a page without the instrument look, and is small', async () => {
  const touched = [];
  const documentElement = { dataset: {}, classList: { add: c => touched.push(c), remove() {}, contains: () => false } };
  boot({ document: { documentElement }, matchMedia: () => ({ matches: false, addEventListener() {} }) });
  assert.deepEqual(touched, []);
  // The budget for /research/: motion.js plus the Canvas UI adapter and both vendored components under 120 KB.
  const sizes = await Promise.all(['../motion.js', '../../canvasui/adapter.js', '../../canvasui/vendor/ripple.js', '../../canvasui/vendor/glass.js'].map(async f => (await stat(new URL(f, import.meta.url))).size));
  const total = sizes.reduce((a, b) => a + b, 0);
  assert.ok(total < 120 * 1024, `${(total / 1024).toFixed(1)} KB`);
  // No timers or listeners that run forever: the loop only runs when something asked for a frame.
  const source = await readFile(new URL('../motion.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /setInterval/);
  assert.match(source, /if \(again\) request\(\); else last = 0;/);
  assert.doesNotMatch(source, /\.innerHTML\s*=|eval\(|new Function/);
});
