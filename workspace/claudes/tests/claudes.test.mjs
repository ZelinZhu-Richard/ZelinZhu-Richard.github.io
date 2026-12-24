import test from 'node:test';
import assert from 'node:assert/strict';
import { SCENES, FRAME, aim, blink, paint, paintFloat, sceneById } from '../scenes.js';
import { claudeOfTheDay, PICKS } from '../days.js';
import { ATTENTION, orbit, shouldBeOut } from '../claudes.js';
import { raster } from '../png.mjs';
import { isWide, STILL } from '../page.mjs';
import { stillOf } from '../build.mjs';
import { pages } from '../../../site/pages.mjs';

const art = pages().get('art/index.html');
const shot = (scene, t, me, w = 96, h = 72) => { const s = raster(w, h); paint(s, scene, t, me); return s.data; };

test('ten Claudes, each with its own id, mood and words', () => {
  assert.equal(SCENES.length, 10);
  for (const key of ['id', 'mood', 'title', 'alt']) assert.equal(new Set(SCENES.map(s => s[key])).size, 10, key);
});

test('every scene fills its frame at any time, wide or tall, home or away', () => {
  for (const scene of SCENES) for (const [w, h] of [[96, 72], [188, 81], [97, 90]]) for (const t of [0, 3.3, 8.7, 16.2, 40.1]) for (const away of [false, true]) {
    const data = shot(scene, t, { away }, w, h);
    for (let i = 3; i < data.length; i += 4) assert.equal(data[i], 255, `${scene.id} at ${t}s, ${w}x${h}: a hole`);
  }
});

test('each one moves, turns its eyes, and leaves its scene when it is out', () => {
  for (const scene of SCENES) {
    const at = me => shot(scene, scene.still, { awake: true, ...me });
    assert.ok(!shot(scene, 1).equals(shot(scene, 2.4)), `${scene.id} moves`);
    assert.ok(!at({ look: [-1, 0] }).equals(at({ look: [1, 0] })), `${scene.id} looks left and right`);
    assert.ok(!at({ look: [0, -1] }).equals(at({ look: [0, 1] })), `${scene.id} looks up and down`);
    assert.ok(!at({ lid: 0 }).equals(at({ lid: 1 })), `${scene.id} blinks`);
    assert.ok(at({ away: true, look: [-1, 0] }).equals(at({ away: true, look: [1, 0] })), `${scene.id} is not there when it is out`);
    const face = paint(raster(96, 72), scene, 1, {});
    assert.ok(face[0] > 0 && face[0] < FRAME.width && face[1] > 0 && face[1] < FRAME.height, `${scene.id}'s face`);
    for (let t = 0; t < 60; t += 0.7) assert.ok(scene.gaze(t).every(v => Number.isFinite(v) && Math.abs(v) <= 1.001), `${scene.id} gaze at ${t}`);
    const s = raster(40, 34, { left: 0, top: 0 });
    paintFloat(s, scene, 1, {});
    assert.ok(s.data.some(v => v === 255) && s.data[3] === 0, `${scene.id} floats on nothing`);
  }
});

test('they glance about on their own, and do not all blink at once', () => {
  for (const scene of SCENES.filter(s => s.id !== 'sleeping')) {
    const looks = new Set(Array.from({ length: 60 }, (_, i) => scene.gaze(i).map(v => Math.round(v * 2)).join()));
    assert.ok(looks.size >= 4, `${scene.id} looks ${looks.size} ways`);
  }
  let most = 0;
  for (let t = 0; t < 60; t += 0.05) most = Math.max(most, SCENES.filter((_, i) => blink(t, i + 1)).length);
  assert.ok(most >= 1 && most <= 4, `${most} at once`);
});

test('the Claude of the day: a turn each over ten days, the same all day, and a day can be chosen by hand', () => {
  const on = (y, m, d, h = 12, picks = {}) => claudeOfTheDay(new Date(y, m - 1, d, h), picks).id;
  assert.equal(on(2026, 12, 23), 'snowman');
  assert.equal(new Set(Array.from({ length: 10 }, (_, i) => on(2027, 3, 8 + i))).size, 10);
  assert.equal(on(2027, 5, 4, 0), on(2027, 5, 4, 23));
  assert.ok(on(2020, 1, 1), 'before the first day too');
  assert.equal(on(2027, 1, 1, 9, { '2027-01-01': 'sleeping' }), 'sleeping');
  assert.equal(on(2027, 1, 1, 9, { '2027-01-01': 'nobody' }), on(2027, 1, 1));
  for (const [date, id] of Object.entries(PICKS)) {
    assert.match(date, /^\d{4}-\d\d-\d\d$/);
    assert.equal(new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10), date);
    assert.ok(sceneById(id), `${date}: no Claude called ${id}`);
  }
});

test('the floating one circles the mouse inside the window and never sits on it', () => {
  assert.ok(ATTENTION >= 3000 && ATTENTION <= 5000);
  const view = { w: 1200, h: 800 };
  for (const x of [0, 20, 600, 1190, 1200]) for (const y of [0, 30, 400, 790, 800]) for (let t = 0; t < 40; t += 0.25) {
    const [bx, by] = orbit({ x, y }, t, view);
    assert.ok(bx >= 34 && bx <= 1166 && by >= 34 && by <= 766, `inside at ${x},${y}`);
    assert.ok(Math.hypot(bx - x, by - y) > 44, `${Math.hypot(bx - x, by - y)}px from the mouse at ${x},${y}, ${t}s`);
  }
  assert.ok(Math.hypot(...aim(0, 0, 500, 300)) <= 1.0001);
});

test('it leaves when the reader scrolls on and comes home when they return', () => {
  assert.equal(shouldBeOut(false, 600, 0, 800), false, 'at the top');
  assert.equal(shouldBeOut(false, 300, 0, 800), false, 'a tall window at the top');
  assert.equal(shouldBeOut(false, 380, 220, 800), true);
  assert.equal(shouldBeOut(true, 420, 180, 800), true, 'no flicker at the line');
  assert.equal(shouldBeOut(true, 470, 130, 800), false);
});

test('Art: the day\'s Claude under the intro, ten scenes with words of their own, stills that match, and the credit', () => {
  assert.ok(art.indexOf('data-claude-day') < art.indexOf('class="hero-art"'));
  assert.equal(art.match(/<li data-claude="/g).length, 10);
  assert.match(art, /<a href="#claudes">Meet all ten<\/a>/);
  assert.match(art, /<section id="claudes" class="chapter"/);
  assert.match(art, /fan art of the little Claude character by Anthropic/);
  SCENES.forEach((scene, i) => {
    assert.ok(art.includes(`<button type="button" class="claude-scene"><img src="/claudes/stills/${scene.id}.png" alt="${scene.alt}"`), scene.id);
    const file = stillOf(scene);
    assert.equal(file.toString('latin1', 1, 4), 'PNG');
    assert.deepEqual([file.readUInt32BE(16), file.readUInt32BE(20)], [(isWide(i) ? STILL.wide : STILL.width) * STILL.scale, STILL.height * STILL.scale]);
    assert.ok(file.length < 30_000, `${scene.id}: ${file.length} bytes`);
  });
});
