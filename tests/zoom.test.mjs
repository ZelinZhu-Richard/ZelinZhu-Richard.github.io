// "Richard, All the Way Down" (/art/zoom/, workspace/zoom): the maths of the loop (geometry.js), the page (page.mjs),
// the scenes' contract (build.mjs checkScenes(), on a made-up loop and on the real scenes.json), the build's report of
// what is missing, and how the piece is wired into the site (the Art page, the palette, the sitemap, the share card,
// the checker). The made-up loop is a test fixture with doors of the real shapes, for the rules the real data cannot
// break on its own; the real scenes.json and scenes/*.webp are checked against the same maths further down.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, mkdir, readFile, rm, writeFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as g from '../workspace/zoom/geometry.js';
import { zoomPage, ZOOM_PATH, ZOOM_TITLE, ZOOM_LINE, ZOOM_CREDIT, ZOOM_STILL, STATIC_LINK, CONTROLS_HELP, KEYS_LABEL, FALLBACK, FRAME } from '../workspace/zoom/page.mjs';
import { buildZoom, checkScenes, checkZoom, webpSize, TITLES, STAMPS, ZOOM_FILES, ZOOM_DIR } from '../workspace/zoom/build.mjs';
import { pages, STATIC_SWITCH, STATIC_LINK_LABEL } from '../site/pages.mjs';
import { indexItem, isUnlisted } from '../workspace/palette/index.mjs';
import { cardFor } from '../workspace/og/cards.mjs';
import { escape } from '../site/instrument.mjs';

const repo = path => fileURLToPath(new URL(`../${path}`, import.meta.url));
const W = 1536;
const H = 1024;
const close = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(a), Math.abs(b));
const closeRect = (a, b, eps) => ['x', 'y', 'w', 'h'].every(k => close(a[k], b[k], eps));

// ---- A made-up loop: eight doors of the shapes the real ones have (a lens, discs, screens, an upright phone, a
// display with a notch), off centre and of different sizes ----
const ellipse = (cx, cy, rx, ry, k = 48) => Array.from({ length: k }, (_, i) => {
  const a = (2 * Math.PI * i) / k;
  return [+(cx + rx * Math.cos(a)).toFixed(2), +(cy + ry * Math.sin(a)).toFixed(2)];
});
const roundRect = (x0, y0, x1, y1, r, k = 7) => {
  const corners = [[x1 - r, y0 + r, -Math.PI / 2], [x1 - r, y1 - r, 0], [x0 + r, y1 - r, Math.PI / 2], [x0 + r, y0 + r, Math.PI]];
  return corners.flatMap(([cx, cy, start]) => Array.from({ length: k }, (_, i) => {
    const a = start + ((Math.PI / 2) * i) / (k - 1);
    return [+(cx + r * Math.cos(a)).toFixed(2), +(cy + r * Math.sin(a)).toFixed(2)];
  }));
};
const bboxOf = poly => [Math.min(...poly.map(p => p[0])), Math.min(...poly.map(p => p[1])), Math.max(...poly.map(p => p[0])), Math.max(...poly.map(p => p[1]))];
const DOORS = [
  ellipse(778, 236, 100, 41), // a wide lens, upper middle
  ellipse(765, 468, 140, 136, 60), // a disc
  roundRect(520, 240, 1016, 560, 14), // a laptop screen
  ellipse(788, 496, 99, 101), // a globe
  roundRect(706, 374, 827, 625, 16), // an upright phone
  roundRect(705, 468, 867, 551, 10, 6), // a small screen
  null, // a display with a figure in front of its lower left corner: not star-shaped from its centre (below)
  ellipse(765, 674, 132, 127, 60), // a snow globe
];
// A fresh copy each time: a test that breaks one must not break the others.
function madeUpData() {
  return JSON.parse(JSON.stringify({
    width: W,
    height: H,
    scenes: DOORS.map((door, i) => {
      let polygon = door;
      if (!polygon) {
        // Clockwise on screen, starting at the top left corner of the display.
        polygon = [[572, 90], [958, 90], [970, 102], [970, 388], [958, 400], [700, 400], [690, 360], [660, 330], [620, 320], [600, 300], [575, 290], [562, 300], ...Array.from({ length: 12 }, (_, k) => [562, 290 - k * 16]), [562, 102]];
      }
      return {
        id: i + 1,
        key: ['finland', 'shanghai', 'desk', 'chapel-hill', 'san-francisco', 'garage', 'lab', 'trading-floor'][i],
        title: TITLES[i],
        stamp: STAMPS[i],
        src: `/art/zoom/scenes/scene-${i + 1}.webp`,
        alt: `A made-up scene number ${i + 1}, for the tests, with a door painted in it.`,
        door: { bbox: bboxOf(polygon), polygon },
        bear: { x: 150 + 40 * i, y: 880 - 30 * i, r: 40 + 4 * i },
        detail: null,
      };
    }),
  }));
}
const MADE_UP = madeUpData();
const LOOP = g.makeLoop(MADE_UP);

test('the made-up loop keeps the contract (so the tests below exercise real shapes)', () => {
  assert.deepEqual(checkScenes(MADE_UP), []);
});

// ---- The maths ----

test('B: the smallest 3:2 box that covers a door\'s bounding box, centred on it; S maps the next frame onto it', () => {
  for (const [bbox, w, h] of [[[0, 0, 300, 100], 300, 200], [[10, 20, 110, 220], 300, 200], [[0, 0, 150, 100], 150, 100]]) {
    const B = g.coverBox(bbox);
    assert.ok(close(B.w, w) && close(B.h, h), JSON.stringify(B));
    assert.ok(close(B.x + B.w / 2, (bbox[0] + bbox[2]) / 2) && close(B.y + B.h / 2, (bbox[1] + bbox[3]) / 2));
    assert.ok(B.x <= bbox[0] + 1e-9 && B.y <= bbox[1] + 1e-9 && B.x + B.w >= bbox[2] - 1e-9 && B.y + B.h >= bbox[3] - 1e-9, 'covers the bbox');
  }
  for (const [i, S] of LOOP.maps.entries()) {
    assert.ok(S.k > 0 && S.k < 1, `scene ${i + 1}: a contraction`);
    assert.ok(closeRect(g.applyRect(S, { x: 0, y: 0, w: W, h: H }), g.coverBox(LOOP.boxes[i])));
    const c = g.fixedPoint(S);
    const back = g.apply(S, c);
    assert.ok(close(back.x, c.x) && close(back.y, c.y), 'the fixed point stays put');
    const B = g.coverBox(LOOP.boxes[i]);
    assert.ok(c.x >= B.x && c.x <= B.x + B.w && c.y >= B.y && c.y <= B.y + B.h, 'and lies in the door\'s box');
    assert.ok(closeRect(g.applyRect(g.compose(g.invert(S), S), { x: 3, y: 4, w: 5, h: 6 }), { x: 3, y: 4, w: 5, h: 6 }));
  }
});

test('frame(i) is the full frame, frame(i+1) is S_i(full), and the path between is a steady zoom towards the fixed point', () => {
  const full = { x: 0, y: 0, w: W, h: H };
  for (let i = 0; i < LOOP.n; i += 1) {
    const S = LOOP.maps[i];
    assert.ok(closeRect(g.frameAt(S, 0, W, H), full), `scene ${i + 1} at u = 0`);
    assert.ok(closeRect(g.frameAt(S, 1, W, H), g.applyRect(S, full), 1e-9), `scene ${i + 1} at u = 1`);
    assert.ok(closeRect(g.cameraAt(LOOP, i).rect, full));
    // Monotonic and nested: every later frame lies inside every earlier one; the 3:2 shape is kept.
    let before = full;
    for (let u = 0.05; u <= 1.0001; u += 0.05) {
      const now = g.frameAt(S, u, W, H);
      assert.ok(now.w < before.w && close(now.w / now.h, W / H));
      assert.ok(now.x >= before.x - 1e-9 && now.y >= before.y - 1e-9 && now.x + now.w <= before.x + before.w + 1e-9 && now.y + now.h <= before.y + before.h + 1e-9, `scene ${i + 1}: nested at u = ${u.toFixed(2)}`);
      // Constant rate: equal steps in u are equal factors of zoom.
      assert.ok(close(before.w / now.w, 1 / S.k ** 0.05, 1e-9) || u < 0.06);
      before = now;
    }
  }
});

test('the loop closes after eight scenes, and pace is by zoom: L(t) and t(L) are inverse, a turn adds the whole zoom', () => {
  assert.equal(LOOP.n, 8);
  assert.ok(close(g.DRIFT, Math.log(4) / 14), 'about 14 seconds per 4x');
  assert.ok(close(LOOP.total, LOOP.logs.reduce((a, b) => a + b, 0)));
  for (const t of [0, 0.3, 1, 2.5, 7.999, 8, 9.25, -0.5, -8, 23.7]) {
    assert.ok(close(g.tOf(LOOP, g.logOf(LOOP, t)), t, 1e-9), `t = ${t}`);
    assert.ok(close(g.logOf(LOOP, t + 8), g.logOf(LOOP, t) + LOOP.total, 1e-9), `t = ${t} + one turn`);
    const a = g.split(LOOP, t);
    const b = g.split(LOOP, t + 8);
    assert.equal(a.i, b.i);
    assert.ok(close(a.u, b.u, 1e-9));
  }
  assert.deepEqual([g.split(LOOP, 8).i, g.split(LOOP, -1).i, g.split(LOOP, 15.5).i], [0, 7, 7]);
  // After scene 8 comes scene 1: the last door's map takes scene 1's frame.
  assert.equal(g.plan(LOOP, 7.5, { w: 1500, h: 1000 }).levels[1].scene, 0);
  // A door half the width takes longer: time per scene is its log-zoom over the drift.
  const seconds = LOOP.logs.map(z => z / g.DRIFT);
  const widest = LOOP.maps.indexOf(LOOP.maps.reduce((a, b) => (a.k > b.k ? a : b)));
  const smallest = LOOP.maps.indexOf(LOOP.maps.reduce((a, b) => (a.k < b.k ? a : b)));
  assert.ok(seconds[smallest] > seconds[widest]);
  assert.ok(close(seconds[smallest] / seconds[widest], Math.log(1 / LOOP.maps[smallest].k) / Math.log(1 / LOOP.maps[widest].k)));
});

// The screen mapping of each level at t, as [scene, a, e, f].
const mapping = (t, view, opts) => g.plan(LOOP, t, view, opts).levels.map(l => [l.scene, l.m.a, l.m.e, l.m.f]);

test('the hand-over is seamless: just before t = i+1 the next scene sits exactly where it is drawn at i+1, and the opening has become the whole window', () => {
  for (const view of [{ w: 1440, h: 900 }, { w: 390, h: 844 }, { w: 2560, h: 1080 }, { w: 1024, h: 1024 }]) {
    for (let i = 0; i < 8; i += 1) {
      const before = g.plan(LOOP, i + 1 - 1e-7, view);
      const at = g.plan(LOOP, i + 1, view);
      assert.equal(before.levels[1].scene, at.levels[0].scene, `${view.w}x${view.h}: scene ${i + 1} into ${i + 2}`);
      // (1e-7 before the hand-over the zoom is still moving: a hundredth of a pixel is the tolerance.)
      assert.ok(close(before.levels[1].m.a, at.levels[0].m.a, 1e-5), `${view.w}x${view.h} scene ${i + 1}: scale`);
      for (const k of ['e', 'f']) assert.ok(Math.abs(before.levels[1].m[k] - at.levels[0].m[k]) < 0.01, `${view.w}x${view.h} scene ${i + 1}: ${k} ${before.levels[1].m[k]} vs ${at.levels[0].m[k]}`);
      // The deeper levels line up too.
      for (let d = 2; d < Math.min(before.levels.length, at.levels.length + 1); d += 1) assert.ok(close(before.levels[d].m.a, at.levels[d - 1].m.a, 1e-4));
      // The outer scene is gone at the hand-over: its opening has widened to B, which is the camera's whole frame.
      assert.ok(close(before.morph, 1, 1e-6), `morph ${before.morph}`);
      const outline = g.morphPoints(LOOP.shapes[i], 1);
      const B = g.coverBox(LOOP.boxes[i]);
      assert.ok(close(g.polygonArea(outline), B.w * B.h, 1e-9), 'the opening is all of B');
      // ...and everything the window shows lies inside B (the cover crop shows part of the frame, never more).
      const { m } = before.levels[0];
      for (const [x, y] of [[0, 0], [view.w, 0], [0, view.h], [view.w, view.h]]) {
        const p = g.toScene(m, x, y);
        assert.ok(p.x >= B.x - 1e-3 && p.x <= B.x + B.w + 1e-3 && p.y >= B.y - 1e-3 && p.y <= B.y + B.h + 1e-3, `window corner ${x},${y}`);
      }
    }
  }
});

test('the camera moves smoothly within a scene: small steps in t make small steps on screen, the crop included', () => {
  for (const view of [{ w: 1440, h: 900 }, { w: 390, h: 844 }]) {
    for (let t = 0; t < 8; t += 0.01) {
      const [a, b] = [mapping(t, view)[0], mapping(t + 1e-5, view)[0]];
      if (a[0] !== b[0]) continue; // the hand-over, checked above
      // A point at the window's centre moves less than a pixel.
      const p = { x: (view.w / 2 - a[2]) / a[1], y: (view.h / 2 - a[3]) / a[1] };
      const moved = Math.hypot(b[1] * p.x + b[2] - view.w / 2, b[1] * p.y + b[3] - view.h / 2);
      assert.ok(moved < 0.5, `${view.w}x${view.h} t = ${t.toFixed(2)}: ${moved}px`);
    }
  }
});

test('cover fitting: wide windows crop top and bottom, tall ones the sides; on a phone the door the zoom heads for stays in view', () => {
  const wide = g.coverFit({ w: 2000, h: 800 }, 1.5);
  assert.deepEqual([wide.cw, wide.ch, wide.ox], [2000, 2000 / 1.5, 0]);
  assert.ok(close(wide.oy, (800 - 2000 / 1.5) / 2), 'centred when the focus is in the middle');
  const tall = g.coverFit({ w: 400, h: 900 }, 1.5);
  assert.deepEqual([tall.ch, tall.oy], [900, 0]);
  assert.ok(close(tall.ox, (400 - 1350) / 2));
  const exact = g.coverFit({ w: 1500, h: 1000 }, 1.5, { fx: 0.05, fy: 0.95 });
  assert.deepEqual(exact, { ox: 0, oy: 0, cw: 1500, ch: 1000, room: { x: [0, 0], y: [0, 0] } }, 'nothing to crop, nothing to slide');
  // Looking round: a pan moves the crop, never past the frame, and `room` is how far it can go each way.
  const centred = g.coverFit({ w: 400, h: 900 }, 1.5);
  assert.deepEqual(centred.room.y, [0, 0], 'a tall window has nothing above or below to look at');
  assert.ok(close(centred.room.x[0], -475) && close(centred.room.x[1], 475));
  assert.ok(close(g.coverFit({ w: 400, h: 900 }, 1.5, undefined, undefined, { x: 200, y: 50 }).ox, (400 - 1350) / 2 + 200));
  assert.equal(g.coverFit({ w: 400, h: 900 }, 1.5, undefined, undefined, { x: 5000, y: 0 }).ox, 0, 'at the frame\'s left edge');
  assert.equal(g.coverFit({ w: 400, h: 900 }, 1.5, undefined, undefined, { x: -5000, y: 0 }).ox, 400 - 1350, 'at its right edge');
  assert.equal(g.coverFit({ w: 2000, h: 800 }, 1.5, undefined, undefined, { x: 0, y: -5000 }).oy, 800 - 2000 / 1.5, 'a wide window looks down');
  // Off centre: the crop slides just enough to keep the focus off the edge, never past the frame.
  const left = g.coverFit({ w: 400, h: 900 }, 1.5, { fx: 0.1, fy: 0.5 });
  assert.ok(left.ox <= 0 && left.ox >= 400 - 1350 && left.ox + 0.1 * 1350 >= 400 * 0.22 - 1e-9);
  const right = g.coverFit({ w: 400, h: 900 }, 1.5, { fx: 0.97, fy: 0.5 });
  assert.ok(close(right.ox, 400 - 1350), 'clamped at the frame\'s right edge');
  // On a phone, at every t the fixed point (where the zoom goes) is inside the window.
  for (const view of [{ w: 390, h: 844 }, { w: 360, h: 780 }]) {
    for (let t = 0; t < 8; t += 0.02) {
      const p = g.plan(LOOP, t, view);
      const c = g.toScreen(p.levels[0].m, LOOP.centres[p.i].x, LOOP.centres[p.i].y);
      if (p.u <= 0.5) assert.ok(c.x >= 0 && c.x <= view.w && c.y >= 0 && c.y <= view.h, `${view.w}x${view.h} t = ${t.toFixed(2)}: fixed point at ${c.x.toFixed(0)}, ${c.y.toFixed(0)}`);
    }
  }
});

test('the opening widens from the door\'s own outline to all of B, and the widening profile never strays outside the door', () => {
  for (let i = 0; i < 8; i += 1) {
    const door = MADE_UP.scenes[i].door.polygon;
    const shape = LOOP.shapes[i];
    assert.deepEqual(g.openingAt(door, shape, 0), [door], 'at 0 the opening is the door alone');
    assert.equal(g.openingAt(door, shape, 0.5).length, 2);
    const u0 = g.morphStart(LOOP, i);
    assert.equal(g.morphAt(LOOP, i, Math.max(0, u0 - 0.01)), 0);
    assert.equal(g.morphAt(LOOP, i, 1), 1);
    assert.ok(close(Math.log(1 / LOOP.maps[i].k) * (1 - u0), Math.log(g.MORPH_ZOOM)) || u0 === 0, 'it widens over the last doubling of the zoom');
    let previous = -1;
    for (let u = u0; u <= 1; u += 0.05) { const a = g.morphAt(LOOP, i, u); assert.ok(a >= previous); previous = a; }
    // The profile at 0 lies inside the door (sampled on a grid), so joining it changes nothing at 0.
    const [x0, y0, x1, y1] = MADE_UP.scenes[i].door.bbox;
    const inner = g.morphPoints(shape, 0);
    let stray = 0;
    for (let x = x0; x <= x1; x += 2) for (let y = y0; y <= y1; y += 2) if (g.pointInPolygon(x, y, inner) && !g.pointInPolygon(x, y, door)) stray += 1;
    assert.ok(stray <= 2, `scene ${i + 1}: ${stray} sample points of the profile outside the door`);
    // It grows: every point of the opening at a is inside the opening at a later a.
    for (const [a, b] of [[0.2, 0.5], [0.5, 0.9]]) {
      for (const [x, y] of g.morphPoints(shape, a)) assert.ok(g.inOpening(g.openingAt(door, shape, b), x + (shape.cx - x) * 1e-6, y + (shape.cy - y) * 1e-6));
    }
    assert.equal(g.orientation(g.morphPoints(shape, 0.5)), g.orientation(door), 'both clockwise, so a nonzero clip joins them');
  }
});

test('the widening\'s soft edge: nested openings, widest faintest, all reaching the whole box together at the hand-over', () => {
  assert.deepEqual(g.softOpenings(0), Array(g.SOFT_LAYERS).fill(0), 'before the widening: the door alone');
  assert.deepEqual(g.softOpenings(1), Array(g.SOFT_LAYERS).fill(1), 'at the hand-over: all of B');
  for (let m = 0; m <= 1.0001; m += 0.05) {
    const w = g.softOpenings(m);
    for (let k = 1; k < w.length; k += 1) assert.ok(w[k] <= w[k - 1], 'widest first');
    assert.ok(w.every(x => x >= 0 && x <= 1));
  }
  // Drawn widest first at 1 / (layers - k), a point inside j of the openings (the j widest) shows the next scene at
  // j / layers.
  for (let j = 1; j <= g.SOFT_LAYERS; j += 1) {
    let shown = 0;
    for (let k = 0; k < j; k += 1) shown = g.softAlpha(k) + shown * (1 - g.softAlpha(k));
    assert.ok(close(shown, j / g.SOFT_LAYERS), `${j}: ${shown}`);
  }
  assert.equal(g.softAlpha(g.SOFT_LAYERS - 1), 1, 'fully there inside the narrowest');
});

test('plan: each level is the next scene through the last one\'s door, stopping at a door under 2px or a scene not loaded', () => {
  const view = { w: 1440, h: 900 };
  const p = g.plan(LOOP, 2.3, view);
  assert.deepEqual(p.levels.map(l => l.scene).slice(0, 3), [2, 3, 4]);
  assert.equal(p.levels[0].clip, null);
  p.levels.slice(1).forEach((level, d) => {
    assert.equal(level.clip.scene, p.levels[d].scene, 'clipped to the previous scene\'s door');
    assert.ok(close(level.m.a, p.levels[d].m.a * LOOP.maps[p.levels[d].scene].k));
  });
  // The last level's door is under 2px (or the depth ran out).
  const lastLevel = p.levels.at(-1);
  const [bx0, , bx1] = LOOP.boxes[lastLevel.scene];
  assert.ok((bx1 - bx0) * lastLevel.m.a < 2 || p.levels.length === 5);
  assert.deepEqual(g.plan(LOOP, 2.3, view, { ready: j => j !== 4 }).levels.map(l => l.scene), [2, 3], 'scene 5 not loaded: its door stays painted');
  // At u = 0 the first level draws the scene's whole frame over the window.
  const at = g.plan(LOOP, 4, view).levels[0].m;
  const corner = g.toScene(at, 0, 0);
  const far = g.toScene(at, view.w, view.h);
  assert.ok(corner.x >= -1e-6 && corner.y >= -1e-6 && far.x <= W + 1e-6 && far.y <= H + 1e-6);
});

test('the gate holds the zoom before a door whose scene has not loaded, and never enters a scene that has not', () => {
  const all = () => true;
  assert.deepEqual(g.gate(LOOP, 3.4, all), { t: 3.4, held: false });
  const noFive = j => j !== 4;
  const u0 = g.morphStart(LOOP, 3);
  assert.deepEqual(g.gate(LOOP, 3.2, noFive), u0 - 1e-3 >= 0.2 ? { t: 3.2, held: false } : { t: 3 + Math.max(0, u0 - 1e-3), held: true });
  const held = g.gate(LOOP, 3.99, noFive);
  assert.ok(held.held && close(held.t, 3 + u0 - 1e-3), 'just before the opening widens');
  assert.deepEqual(g.gate(LOOP, 4.5, j => j !== 4), { t: 5, held: true }, 'going out: no further than the start of the next scene');
  assert.deepEqual(g.gate(LOOP, 12.5, j => j !== 4), { t: 13, held: true }, 'in any turn');
});

test('the bear: found only while its scene is outermost, its circle in the window and at least 20px, under the camera\'s transform', () => {
  const view = { w: 1440, h: 900 };
  for (let i = 0; i < 8; i += 1) {
    const bear = MADE_UP.scenes[i].bear;
    for (const u of [0, 0.2, 0.45]) {
      const t = i + u;
      const b = g.bearAt(LOOP, t, view);
      assert.equal(b.scene, i);
      const { m } = g.plan(LOOP, t, view).levels[0];
      const expected = g.toScreen(m, bear.x, bear.y);
      assert.ok(close(b.x, expected.x) && close(b.y, expected.y) && close(b.r, bear.r * m.a));
      const inView = b.x >= 0 && b.y >= 0 && b.x <= view.w && b.y <= view.h;
      assert.equal(b.active, inView && b.r >= g.BEAR_MIN_RADIUS);
      // A click at its centre, and just inside its rim, finds it when it is active; just outside never does.
      assert.equal(g.bearHit(b, b.x, b.y), b.active);
      assert.equal(g.bearHit(b, b.x + b.r * 0.95, b.y), b.active);
      assert.equal(g.bearHit(b, b.x + b.r * 1.05, b.y), false);
      // The same click maps back to the bear's own pixels in its scene.
      const back = g.toScene(m, b.x, b.y);
      assert.ok(close(back.x, bear.x, 1e-9) && close(back.y, bear.y, 1e-9));
    }
  }
  // Too small on screen: a tiny window shows it under 20px.
  assert.equal(g.bearAt(LOOP, 0, { w: 300, h: 200 }).active, false);
  // Off screen once the zoom has moved far enough past it.
  const late = g.bearAt(LOOP, 0.95, view);
  assert.equal(late.active, false);
  // Swept over by the widening opening: a bear inside the opening cannot be clicked.
  const data = madeUpData();
  const B = g.coverBox(LOOP.boxes[0]);
  data.scenes[0].bear = { x: B.x + 3, y: B.y + B.h / 2, r: 30 };
  const loop = g.makeLoop(data);
  const near = g.bearAt(loop, 0.999, { w: 1440, h: 900 });
  assert.equal(near.active, false);
});

test('stamps and the address: a scene counts as entered 0.15 into it; "#3" is scene 3; the nearer way round to a scene', () => {
  assert.equal(g.ENTER, 0.15);
  assert.deepEqual([g.enteredAt(LOOP, 2.1), g.enteredAt(LOOP, 2.151), g.enteredAt(LOOP, 2.9), g.enteredAt(LOOP, 9.5)], [-1, 2, 2, 1]);
  assert.deepEqual(['#3', '3', '#1', '#8', '#9', '#0', '#x', '', null, '#3a'].map(h => g.sceneFromHash(h, 8)), [2, 2, 0, 7, null, null, null, null, null, null]);
  assert.equal(g.nearestStart(LOOP, 0.5, 2), 2);
  assert.equal(g.nearestStart(LOOP, 0.5, 7), -1, 'backwards is nearer');
  assert.equal(g.nearestStart(LOOP, 6.5, 1), 9, 'forwards round the loop');
  assert.equal(g.nearestStart(LOOP, 3, 3), 3);
});

// ---- The page ----

const html = zoomPage(MADE_UP);
const head = html.slice(0, html.indexOf('</head>'));
const body = html.slice(html.indexOf('<body>'));
const noscript = /<noscript>([\s\S]*?)<\/noscript>/.exec(html)?.[1] || '';
const SITE = 'https://zelinzhu-richard.github.io';

test('the page: one h1, the three ways out (home, Back to Art, the static page) and exactly one static-page link', () => {
  assert.equal((html.match(/<h1\b/g) || []).length, 1);
  assert.match(html, /<h1>Richard, All the Way Down<\/h1>\n<p>Eight scenes in a loop\. Each one opens into the next\. Find the polar bear hidden in each\.<\/p>/);
  const bar = /<header class="zoom-bar">([\s\S]*?)<\/header>/.exec(html)[1];
  assert.match(bar, /<a class="zoom-home" href="\/">Richard Zhu<\/a>/);
  assert.match(bar, /<a href="\/art\/">Back to Art<\/a>/);
  assert.ok(bar.includes(STATIC_LINK));
  assert.ok(STATIC_SWITCH.includes(STATIC_LINK), 'the same link every page of the look has');
  assert.equal((html.match(new RegExp(STATIC_LINK_LABEL, 'g')) || []).length, 1);
  assert.equal((html.match(/href="\/static\/"/g) || []).length, 1);
  // About: the title, the line, how to drive it and the credit, and nothing else.
  const about = /<details class="zoom-about" id="about">([\s\S]*?)<\/details>/.exec(bar)[1];
  assert.match(about, /^\n<summary>About this piece<\/summary>/);
  for (const part of [`<h2 id="about-title">${ZOOM_TITLE}</h2>`, `<p>${ZOOM_LINE}</p>`, '<h3>How to control it</h3>', `<p class="zoom-credit">${ZOOM_CREDIT}</p>`]) assert.ok(about.includes(part), part);
  assert.equal(ZOOM_CREDIT, 'Scenes generated with an image model from my own design and references; assembled and animated by hand in code.');
  assert.equal((/<ul>([\s\S]*?)<\/ul>/.exec(about)[1].match(/<li>/g) || []).length, CONTROLS_HELP.length);
  // The single-key shortcuts can be turned off (WCAG 2.1.4); the switch shows only with the viewer.
  assert.ok(about.includes(`<p class="zoom-keys" data-keys hidden><label><input type="checkbox" checked> ${escape(KEYS_LABEL)}</label></p>`));
  // The eight scenes in words, for the live view, where the picture shows one at a time.
  const words = /<div class="zoom-about-scenes">\n<h3>The scenes<\/h3>\n<ol>([\s\S]*?)<\/ol>/.exec(about)[1];
  assert.equal((words.match(/<li>/g) || []).length, 8);
  for (const s of MADE_UP.scenes) assert.ok(words.includes(`<strong>${escape(s.title)}</strong>`) && words.includes(escape(s.alt)), s.title);
  assert.match(words, /<strong>Shanghai<\/strong> <span lang="zh-Hans">上海<\/span>\./);
  assert.match(words, /<strong>Chapel Hill<\/strong>\. /, 'a stamp the same as its title is not said twice');
  // Its panel scrolls on a short window, so it takes the keyboard's focus.
  assert.match(about, /<div class="zoom-about-panel" role="region" aria-labelledby="about-title" tabindex="0">/);
});

test('the page: metadata like every public page, the title as asked, no noindex', () => {
  assert.match(html, /^<!doctype html>\n<html lang="en">\n<head>\n<meta charset="UTF-8">/);
  assert.ok(head.includes('<title>Richard, All the Way Down — Richard Zhu</title>'));
  assert.ok(head.includes(`<link rel="canonical" href="${SITE}/art/zoom/">`));
  assert.ok(head.includes(`<meta property="og:url" content="${SITE}/art/zoom/">`));
  assert.ok(head.includes('<meta property="og:title" content="Richard, All the Way Down — Richard Zhu">'));
  assert.ok(head.includes(`<meta property="og:image" content="${SITE}/richard.jpg">`), 'workspace/og swaps it for the zoom card');
  assert.match(head, /<meta name="description" content="[^"]{60,}">/);
  assert.match(head, /<meta property="og:description" content="[^"]{60,}">/);
  assert.doesNotMatch(html, /noindex|nofollow/);
  assert.equal(cardFor(ZOOM_PATH).name, 'zoom');
});

test('the page loads its stylesheet and one module, the viewer, and nothing from another host; no sky, no sharks, no look chrome', () => {
  assert.deepEqual([...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(m => m[1]), ['/art/zoom/zoom.css']);
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)].map(([, attrs, inner]) => [attrs.trim(), inner]);
  assert.deepEqual(scripts.map(([attrs]) => attrs), ['', 'type="module" src="/art/zoom/viewer.js"', 'type="application/json" id="zoom-data"']);
  assert.equal(scripts[0][1], FALLBACK, 'the one inline script: the class the stylesheet keys on, and the gallery if the viewer never starts');
  assert.match(FALLBACK, /'noModule'in HTMLScriptElement\.prototype/, 'the live view only where modules run');
  assert.match(FALLBACK, /addEventListener\('load'/);
  assert.match(FALLBACK, /contains\('zoom-live'\)/);
  assert.match(FALLBACK, /querySelector\('main noscript'\)/);
  assert.equal((html.match(/type="module"/g) || []).length, 1, 'no module besides the viewer');
  for (const m of html.matchAll(/\s(?:src|srcset)="([^"]+)"/g)) assert.match(m[1], /^\/(?!\/)/, m[1]);
  for (const m of html.matchAll(/\shref="([^"]+)"/g)) assert.ok(m[1].startsWith('/') || m[1].startsWith(`${SITE}/`) || m[1].startsWith('#'), m[1]);
  assert.doesNotMatch(html, /https?:\/\/(?!zelinzhu-richard\.github\.io)/, 'no other host is named');
  assert.doesNotMatch(html, /ascii-sharks|skyfield|motion\.js|portfolio\.(?:css|js)|data-look|<iframe|<video|<audio|@font-face/);
  // The data the viewer reads parses and carries what it draws.
  const data = JSON.parse(scripts[2][1]);
  assert.deepEqual(Object.keys(data), ['width', 'height', 'scenes']);
  assert.deepEqual(data.scenes.map(s => s.src), MADE_UP.scenes.map(s => s.src));
  assert.deepEqual(data.scenes[6].door, MADE_UP.scenes[6].door);
  assert.ok(!scripts[2][1].includes('<'), '"<" is escaped in the data');
});

test('without JavaScript: the eight scenes one under the other, with their alt text and titles, and the live view hidden', () => {
  const figures = [...noscript.matchAll(/<figure class="zoom-scene">\n<img src="([^"]+)" alt="([^"]+)" width="(\d+)" height="(\d+)"[^>]*>\n<figcaption>(\d)\. ([^<]+) <span(?: lang="zh-Hans")?>([^<]+)<\/span><\/figcaption>\n<\/figure>/g)];
  assert.equal(figures.length, 8);
  figures.forEach(([, src, alt, w, h, n, title, stamp], i) => {
    assert.deepEqual([src, +w, +h, +n, title, stamp], [MADE_UP.scenes[i].src, FRAME.width, FRAME.height, i + 1, TITLES[i], STAMPS[i]]);
    assert.equal(alt, MADE_UP.scenes[i].alt);
  });
  assert.match(noscript, /<img [^>]*width="1536" height="1024" decoding="async">/, 'the first one is not lazy');
  assert.match(html, /<div class="zoom-stage" data-zoom hidden>/, 'the canvas and its controls wait for the viewer');
  assert.match(noscript, /lang="zh-Hans">芬兰</);
});

test('the live view: canvas, bear button, counter, eight stamp slots, Loading, and the control row', () => {
  const stage = body.slice(body.indexOf('<div class="zoom-stage"'), body.indexOf('<noscript>'));
  // The bear's button first (the keyboard reaches it just after the bar's links), then the picture, which takes focus.
  assert.match(stage, /^<div class="zoom-stage" data-zoom hidden>\n<button type="button" class="zoom-bear" data-bear hidden><\/button>\n<canvas class="zoom-canvas" role="img" tabindex="0" aria-label="Richard, All the Way Down\. Finland: /);
  assert.match(stage, /<p class="zoom-status" data-status role="status"><\/p>/);
  assert.match(stage, /<p class="zoom-count" aria-live="polite"><span data-count>Bears 0 \/ 8<\/span>/);
  assert.match(stage, /<svg class="zoom-wave" data-wave viewBox="0 0 40 32"[^>]* aria-hidden="true" focusable="false" hidden>/);
  assert.match(stage, /<button type="button" class="zoom-reset" data-reset aria-label="Reset the bears found" hidden>Reset<\/button>/);
  assert.equal((stage.match(/class="zoom-stamp"/g) || []).length, 8);
  assert.doesNotMatch(stage, /tabindex="0"[^>]*data-stamp|data-stamp[^>]*tabindex/, 'the stamps are not tab stops');
  assert.match(stage, /<ol class="zoom-stamps" aria-label="Places, marked once visited">/);
  assert.deepEqual([...stage.matchAll(/data-title="([^"]+)"/g)].map(m => m[1]), TITLES.map(t => t));
  for (const control of ['data-prev hidden>Previous scene', 'data-play>Pause', 'data-next hidden>Next scene', 'data-direction>Back out', 'data-slower aria-label="Slower">−', 'data-faster aria-label="Faster">+', 'data-fullscreen hidden>Fullscreen']) assert.ok(stage.includes(control), control);
  assert.match(stage, /<span class="zoom-speed" role="group" aria-label="Speed">/);
  assert.match(stage, /<p class="zoom-loading" data-loading hidden><span data-loading-text>Loading<\/span> <button type="button" data-retry hidden>Try again<\/button><\/p>/);
});

// ---- The contract with the data step ----

test('checkScenes: the made-up loop passes; each broken rule is named', () => {
  const broken = mutate => { const d = madeUpData(); mutate(d); return checkScenes(d); };
  assert.deepEqual(broken(() => {}), []);
  assert.match(broken(d => { d.scenes.pop(); }).join('\n'), /needs exactly 8 scenes, has 7/);
  assert.match(broken(d => { d.width = 1500; }).join('\n'), /frame must be 1536 x 1024/);
  assert.match(broken(d => { d.scenes[0].door.polygon[3] = [10, 10]; }).join('\n'), /scene 1: 1 door\.polygon point\(s\) outside door\.bbox/);
  assert.match(broken(d => { d.scenes[1].door.bbox = [600, 300, 1600, 700]; }).join('\n'), /scene 2: door\.bbox .* is not a box inside the 1536 x 1024 frame/);
  assert.match(broken(d => { d.scenes[2].bear = { x: 1600, y: 10, r: 40 }; }).join('\n'), /scene 3: the bear \(1600, 10\) is outside the frame/);
  assert.match(broken(d => { d.scenes[3].bear = { x: 788, y: 496, r: 40 }; }).join('\n'), /scene 4: the bear is inside the door/);
  const tiny = ellipse(300, 300, 30, 20, 30);
  assert.match(broken(d => { d.scenes[4].door = { bbox: bboxOf(tiny), polygon: tiny }; }).join('\n'), /scene 5: the door covers 0\.1\d% of the frame; it must be 0\.3 to 20%/);
  const huge = ellipse(768, 512, 700, 480, 60);
  assert.match(broken(d => { d.scenes[5].door = { bbox: bboxOf(huge), polygon: huge }; }).join('\n'), /scene 6: the door covers \d\d\.\d\d% of the frame/);
  assert.match(broken(d => { d.scenes[6].door.polygon = d.scenes[6].door.polygon.slice(0, 20); }).join('\n'), /scene 7: door\.polygon must have 24 to 80/);
  assert.match(broken(d => { d.scenes[7].door.polygon.reverse(); }).join('\n'), /scene 8: door\.polygon must run clockwise/);
  assert.match(broken(d => { d.scenes[0].alt = ''; }).join('\n'), /scene 1: alt must describe the picture/);
  assert.match(broken(d => { d.scenes[0].title = 'Lapland'; d.scenes[1].stamp = 'Shanghai'; }).join('\n'), /scene 1: title must be "Finland"[\s\S]*scene 2: stamp must be "上海"/);
  assert.match(broken(d => { d.scenes[2].src = '/scenes/desk.webp'; }).join('\n'), /scene 3: src must be \/art\/zoom\/scenes\/scene-3\.webp/);
  // A close-up: its rectangle, and the door as painted in it (a few px off the scene's), well inside the rectangle.
  const closeDoor = roundRect(523, 238, 1013, 562, 16, 9);
  const detail = (over = {}) => ({ src: '/art/zoom/scenes/scene-3-detail.webp', rect: [460, 180, 612, 408], bbox: bboxOf(closeDoor), polygon: closeDoor, ...over });
  assert.match(broken(d => { d.scenes[2].detail = detail({ rect: [1400, 900, 300, 200] }); }).join('\n'), /scene 3: detail\.rect must be \[x, y, w, h\] inside the frame/);
  assert.deepEqual(broken(d => { d.scenes[2].detail = detail(); }), [], 'a close-up is optional and allowed');
  assert.match(broken(d => { d.scenes[2].detail = detail({ polygon: undefined }); }).join('\n'), /scene 3: detail\.polygon must have 24 to 160/);
  assert.match(broken(d => { d.scenes[2].detail = detail({ polygon: [...closeDoor].reverse() }); }).join('\n'), /scene 3: detail\.polygon must run clockwise/);
  assert.match(broken(d => { d.scenes[2].detail = detail({ bbox: [0, 0, 10, 10] }); }).join('\n'), /scene 3: detail\.bbox must be detail\.polygon's bounding box/);
  assert.match(broken(d => { d.scenes[2].detail = detail({ rect: [500, 220, 540, 360] }); }).join('\n'), /scene 3: detail\.polygon must lie at least 24 px inside detail\.rect/);
  const other = roundRect(600, 300, 900, 500, 16, 9);
  assert.match(broken(d => { d.scenes[2].detail = detail({ polygon: other, bbox: bboxOf(other) }); }).join('\n'), /scene 3: detail\.polygon covers 0\.\d\d times door\.polygon's area; it must be the same door/);
});

test('the real scenes.json keeps the contract', async () => {
  const { data, problems } = await checkZoom();
  assert.ok(data, problems.join('\n'));
  assert.deepEqual(problems, [], `workspace/zoom (the data step's files):\n${problems.join('\n')}`);
  // Every scene's file is a 1536 x 1024 WebP; every door between 0.3 and 20 percent of the frame.
  for (const s of data.scenes) {
    assert.deepEqual(webpSize(readFileSync(join(ZOOM_DIR, 'scenes', `scene-${s.id}.webp`))), { width: W, height: H });
    const share = g.polygonArea(s.door.polygon) / (W * H);
    assert.ok(share >= 0.003 && share <= 0.2, `scene ${s.id}: ${share}`);
  }
  // The real loop works with the maths: seamless at every hand-over, on a desktop and on a phone.
  const loop = g.makeLoop(data);
  for (const view of [{ w: 1440, h: 900 }, { w: 390, h: 844 }]) {
    for (let i = 0; i < 8; i += 1) {
      const before = g.plan(loop, i + 1 - 1e-7, view).levels[1].m;
      const at = g.plan(loop, i + 1, view).levels[0].m;
      assert.ok(close(before.a, at.a, 1e-5) && Math.abs(before.e - at.e) < 0.01 && Math.abs(before.f - at.f) < 0.01, `${view.w}x${view.h} scene ${i + 1}`);
    }
  }
});

const REAL = JSON.parse(readFileSync(repo('workspace/zoom/scenes.json'), 'utf8'));
const REAL_LOOP = g.makeLoop(REAL);
const viewerCode = readFileSync(repo('workspace/zoom/viewer.js'), 'utf8');

test('the real loop: every zoom heads for a point inside its door\'s box, and one turn magnifies about 200,000 times', () => {
  REAL_LOOP.maps.forEach((S, i) => {
    // The door's box: both its outlines, as the viewer clips to them (makeLoop()).
    const [x0, y0, x1, y1] = REAL_LOOP.boxes[i];
    const c = g.fixedPoint(S);
    assert.ok(S.k > 0.05 && S.k < 0.5, `scene ${i + 1}: k = ${S.k}`);
    assert.ok(c.x > x0 && c.x < x1 && c.y > y0 && c.y < y1, `scene ${i + 1}: fixed point (${c.x}, ${c.y}) outside [${x0}, ${y0}, ${x1}, ${y1}]`);
    // S maps the next scene's frame onto the box B round the door, and B covers the door.
    const B = g.coverBox(REAL_LOOP.boxes[i]);
    assert.ok(closeRect(g.applyRect(S, { x: 0, y: 0, w: W, h: H }), B));
    assert.ok(B.x >= 0 && B.y >= 0 && B.x + B.w <= W && B.y + B.h <= H, `scene ${i + 1}: B inside the frame`);
  });
  const zoom = Math.exp(REAL_LOOP.total);
  assert.ok(zoom > 1e5 && zoom < 1e6, `one turn: ${zoom}`);
  // About two minutes a turn at the normal drift.
  const seconds = REAL_LOOP.total / g.DRIFT;
  assert.ok(seconds > 90 && seconds < 160, `${seconds} s`);
});

test('the clip: each real door widened by GROW, outwards, still a simple clockwise outline that holds the traced one', () => {
  assert.ok(g.GROW > 0 && g.GROW < 1, 'less than the outline\'s 1 to 2 px inset, so it never reaches past the rim');
  const crosses = poly => {
    const side = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
    for (let i = 0; i < poly.length; i += 1) {
      for (let j = i + 2; j < poly.length; j += 1) {
        if (i === 0 && j === poly.length - 1) continue;
        const [a, b, c, d] = [poly[i], poly[(i + 1) % poly.length], poly[j], poly[(j + 1) % poly.length]];
        if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return true;
      }
    }
    return false;
  };
  REAL.scenes.forEach((s, i) => {
    const traced = s.door.polygon;
    const clip = REAL_LOOP.doors[i];
    assert.equal(clip.length, traced.length);
    assert.equal(g.orientation(clip), 1, `scene ${i + 1}: clockwise`);
    assert.ok(!crosses(clip), `scene ${i + 1}: simple`);
    assert.ok(g.polygonArea(clip) > g.polygonArea(traced), `scene ${i + 1}: larger`);
    clip.forEach(([x, y], k) => {
      const moved = Math.hypot(x - traced[k][0], y - traced[k][1]);
      assert.ok(moved >= g.GROW - 1e-9 && moved <= 2 * g.GROW + 1e-9, `scene ${i + 1} point ${k}: moved ${moved}`);
    });
    // Every traced point is inside the clip.
    for (const [x, y] of traced) assert.ok(g.pointInPolygon(x, y, clip), `scene ${i + 1}: traced point inside the clip`);
    assert.deepEqual(g.doorOpening(REAL_LOOP, i, 0), [clip], 'what the viewer clips to before the widening');
    assert.equal(g.doorOpening(REAL_LOOP, i, 0.5).length, 2);
  });
  // Either orientation grows outwards.
  const square = [[0, 0], [10, 0], [10, 10], [0, 10]];
  assert.deepEqual(g.growPolygon(square, 1).map(p => p.map(v => +v.toFixed(9))), [[-1, -1], [11, -1], [11, 11], [-1, 11]]);
  assert.deepEqual(g.growPolygon([...square].reverse(), 1).map(p => p.map(v => +v.toFixed(9))), [[-1, 11], [11, 11], [11, -1], [-1, -1]]);
});

test('the box B covers every outline a door is clipped to: the scene\'s and the close-up\'s, each widened by GROW', () => {
  for (const loop of [LOOP, REAL_LOOP]) {
    loop.scenes.forEach((s, i) => {
      const B = g.coverBox(loop.boxes[i]);
      const outlines = [loop.doors[i], ...(loop.closeDoors[i] ? [loop.closeDoors[i]] : [])];
      for (const [x, y] of outlines.flat()) assert.ok(x >= B.x - 1e-9 && x <= B.x + B.w + 1e-9 && y >= B.y - 1e-9 && y <= B.y + B.h + 1e-9, `scene ${i + 1}: (${x}, ${y}) outside B`);
      assert.deepEqual(loop.boxes[i], g.outlineBox(outlines), 'and is centred on them');
    });
  }
  // Without a close-up a door has one outline, and doorOpening() gives it whichever is asked for.
  assert.equal(LOOP.closeDoors.filter(Boolean).length, 0);
  assert.deepEqual(g.doorOpening(LOOP, 2, 0, true), g.doorOpening(LOOP, 2, 0));
});

test('the close-ups: all eight, exact crops of their scenes, each with the door as painted in it, used only while the scene is outermost', () => {
  // The crops the close-ups were made from (workspace/zoom/tools/details.py RECTS), as given.
  const rects = [[522, 65, 512, 341], [508, 298, 512, 341], [648, 265, 512, 341], [531, 325, 512, 341], [510, 328, 512, 341], [530, 338, 512, 341], [462, 41, 608, 405], [510, 503, 512, 341]];
  REAL.scenes.forEach((s, i) => {
    assert.ok(s.detail, `scene ${i + 1} has its close-up`);
    assert.deepEqual(s.detail.rect, rects[i]);
    const file = join(ZOOM_DIR, 'scenes', `scene-${i + 1}-detail.webp`);
    assert.deepEqual(webpSize(readFileSync(file)), { width: W, height: H });
    // The close-up's door is the same door, a few pixels off at most (lab: the hand), inside the fully drawn part.
    const [x, y, w, h] = s.detail.rect;
    const [bx0, by0, bx1, by1] = s.detail.bbox;
    assert.ok(bx0 >= x + g.DETAIL_FEATHER && by0 >= y + g.DETAIL_FEATHER && bx1 <= x + w - g.DETAIL_FEATHER && by1 <= y + h - g.DETAIL_FEATHER, `scene ${i + 1}: ${s.detail.bbox} in ${s.detail.rect}`);
    s.door.bbox.forEach((v, k) => assert.ok(Math.abs(v - s.detail.bbox[k]) < 8, `scene ${i + 1}: bbox ${k} ${v} vs ${s.detail.bbox[k]}`));
    assert.equal(g.orientation(s.detail.polygon), 1);
  });
  // Its fade: nothing at a scene's start (the hand-over draws the scene as it was through the door), all of it a
  // little later, rising in between; and over before the opening widens, in every scene of both loops.
  for (const loop of [LOOP, REAL_LOOP]) {
    for (let i = 0; i < loop.n; i += 1) {
      assert.equal(g.detailAlpha(loop, i, 0), 0);
      const done = g.DETAIL_TO / loop.logs[i];
      assert.equal(g.detailAlpha(loop, i, done), 1);
      assert.ok(done < g.morphStart(loop, i), `scene ${i + 1}: the fade ends (u ${done}) before the widening (u ${g.morphStart(loop, i)})`);
      let previous = 0;
      for (let u = 0; u <= done; u += done / 40) { const a = g.detailAlpha(loop, i, u); assert.ok(a >= previous); previous = a; }
    }
  }
  assert.ok(g.DETAIL_FROM > 0 && g.DETAIL_FROM < g.DETAIL_TO);
  const m = { a: 2, e: -100, f: -50 };
  assert.equal(g.rectInView(m, [100, 100, 50, 50], { w: 800, h: 600 }), true);
  assert.equal(g.rectInView(m, [500, 100, 50, 50], { w: 800, h: 600 }), false, 'off to the right');
  assert.equal(g.rectInView(m, [0, 0, 40, 20], { w: 800, h: 600 }), false, 'off the top left');
  // Each outline is drawn with its own picture: the scene's door with the scene, the close-up's with the close-up.
  REAL.scenes.forEach((s, i) => {
    assert.deepEqual(g.doorOpening(REAL_LOOP, i, 0), [REAL_LOOP.doors[i]]);
    assert.deepEqual(g.doorOpening(REAL_LOOP, i, 0, true), [REAL_LOOP.closeDoors[i]]);
    assert.deepEqual(REAL_LOOP.closeDoors[i], g.growPolygon(s.detail.polygon, g.GROW));
    assert.equal(g.doorOpening(REAL_LOOP, i, 0.5, true).length, 2);
  });
});

test('the viewer reads the real scenes.json as it is: the page carries it field for field, and the viewer clips to the widened doors', () => {
  const page = zoomPage(REAL);
  const carried = JSON.parse(/<script type="application\/json" id="zoom-data">([\s\S]*?)<\/script>/.exec(page)[1]);
  assert.deepEqual(carried, REAL, 'every field the data step wrote, unchanged');
  for (const s of REAL.scenes) assert.deepEqual(Object.keys(s).sort(), ['alt', 'bear', 'detail', 'door', 'id', 'key', 'src', 'stamp', 'title']);
  // Its noscript gallery and canvas label come from the real alt text.
  for (const s of REAL.scenes) assert.ok(page.includes(`alt="${escape(s.alt)}"`), `scene ${s.id}: alt`);
  const source = readFileSync(repo('workspace/zoom/viewer.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.match(source, /doorOpening\(loop, j, 0\)/, 'the doors it clips to are geometry.js\'s widened ones');
  assert.doesNotMatch(source, /door\.polygon|door\.bbox/, 'never the traced outline directly');
  // The close-up: the outermost scene's only, faded by where the zoom is in that scene, drawn into its rectangle only
  // while that is on screen, and clipped to its own outline of the door; one that loads late waits for its next turn.
  assert.match(source, /detailAlpha\(loop, p\.i, p\.u\)/);
  assert.match(source, /rectInView\(level\.m, rect, view\)/);
  assert.match(source, /ctx\.drawImage\(details\[level\.scene\], rect\[0\], rect\[1\], rect\[2\], rect\[3\]\)/);
  assert.match(source, /doorOpening\(loop, j, 0, true\)/);
  assert.match(source, /ctx\.clip\(closePaths\[p\.i\]\)/);
  assert.match(source, /ctx\.clip\(outsideDoor\(top, true\), 'evenodd'\)/);
  assert.match(source, /j !== p\.i \|\| due === 0/);
});

test('landing exactly: L at a scene\'s start, give or take rounding, is that scene at u = 0, and a trip ends there', () => {
  for (const loop of [LOOP, REAL_LOOP]) {
    for (let j = 0; j < loop.n; j += 1) {
      assert.equal(g.tOf(loop, g.logOf(loop, j)), j, `scene ${j + 1}`);
      for (const turn of [-2, -1, 1, 3]) {
        const L = g.logOf(loop, j) + turn * loop.total;
        for (const hair of [-4e-15, -1e-13, 0, 1e-13]) {
          const { i, u } = g.split(loop, g.tOf(loop, L + hair));
          assert.ok(i === j && u < 1e-9, `scene ${j + 1}, turn ${turn}, ${hair}: ${i} ${u}`);
        }
      }
    }
    assert.equal(g.tOf(loop, loop.total - 1e-13), loop.n, 'the end of a turn is the start of the next');
  }
  // A trip computed the way viewer.js eases it lands in the scene it was sent to, from anywhere.
  let seed = 7;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let k = 0; k < 4000; k += 1) {
    const L0 = (random() * 3 - 1) * REAL_LOOP.total;
    const j = k % 8;
    const to = g.logOf(REAL_LOOP, g.nearestStart(REAL_LOOP, g.tOf(REAL_LOOP, L0), j));
    for (const L of [L0 + (to - L0) * 1, g.logOf(REAL_LOOP, j)]) assert.equal(g.split(REAL_LOOP, g.tOf(REAL_LOOP, L)).i, j);
  }
  assert.match(viewerCode, /L = k >= 1 \? travel\.end : /, 'the last step of a trip is the scene\'s start itself');
  assert.match(viewerCode, /end: logOf\(loop, j\)/);
});

test('the gate: a hold survives being read back without holding again, and a long step stops at the first door it may not pass', () => {
  for (let i = 0; i < 8; i += 1) {
    const ready = j => j !== (i + 1) % 8;
    const held = g.gate(REAL_LOOP, i + 0.999, ready);
    assert.ok(held.held, `scene ${i + 1}`);
    const back = g.tOf(REAL_LOOP, g.logOf(REAL_LOOP, held.t));
    assert.deepEqual(g.gate(REAL_LOOP, back, ready), { t: back, held: false }, `scene ${i + 1}: sitting at the hold is not pushing against it`);
    assert.ok(g.gate(REAL_LOOP, back + 1e-6, ready, back).held, 'one step further is');
    assert.deepEqual(g.gate(REAL_LOOP, back - 0.01, ready, back), { t: back - 0.01, held: false }, 'and the way back is open');
  }
  // A slow frame in a fast trip: from 3.5 to 4.3 with scene 5 missing stops before scene 4's door, never past it.
  const noFive = j => j !== 4;
  const u0 = g.morphStart(LOOP, 3);
  const long = g.gate(LOOP, 4.3, noFive, 3.5);
  assert.ok(long.held && close(long.t, 3 + u0 - 1e-3), JSON.stringify(long));
  assert.ok(g.gate(LOOP, 5.4, j => j !== 4 && j !== 5, 3.2).t < 4, 'two missing in a row: still before the first');
  assert.deepEqual(g.gate(LOOP, 3.3, noFive, 3.2), u0 - 1e-3 >= 0.3 ? { t: 3.3, held: false } : { t: 3 + Math.max(0, u0 - 1e-3), held: true });
  assert.deepEqual(g.gate(LOOP, 2.7, noFive, 2.2), { t: 2.7, held: false }, 'every scene on the way is there');
  assert.deepEqual(g.gate(LOOP, 4.5, noFive, 5.2), { t: 5, held: true }, 'going out it still stops at the start of the scene after');
});

test('softLayers: the same picture as every soft opening drawn one by one, in fewer draws', () => {
  // A point is inside every opening at least as wide as its own threshold s.
  const shown = (layers, s) => layers.reduce((a, { widening, alpha }) => (widening >= s ? alpha + a * (1 - alpha) : a), 0);
  for (let m = 0; m <= 1.0001; m += 0.01) {
    const all = (m > 0 ? g.softOpenings(m) : [0]).map((widening, k, list) => ({ widening, alpha: list.length === 1 ? 1 : g.softAlpha(k) }));
    const merged = g.softLayers(m);
    assert.ok(merged.length <= g.SOFT_LAYERS && merged.length >= 1);
    assert.equal(merged.at(-1).alpha, 1, 'the narrowest is opaque');
    assert.ok(merged.slice(0, -1).every(l => l.widening > merged.at(-1).widening && l.alpha < 1), 'nothing hidden under it is drawn');
    for (let k = 1; k < merged.length; k += 1) assert.ok(merged[k].widening < merged[k - 1].widening, 'each draw a different opening');
    for (let s = 0; s <= 1.0001; s += 0.01) assert.ok(close(shown(merged, s), shown(all, s), 1e-12), `morph ${m.toFixed(2)}, s ${s.toFixed(2)}`);
  }
  assert.deepEqual(g.softLayers(0), [{ widening: 0, alpha: 1 }]);
  assert.deepEqual(g.softLayers(1), [{ widening: 1, alpha: 1 }], 'at the hand-over: one draw');
  // The viewer draws the levels inside the next scene through each faint layer too, each pixel once.
  assert.match(viewerCode, /for \(const layer of softLayers\(inner\.clip\.morph\)\)/);
  assert.match(viewerCode, /ctx\.clip\(outsideDoor\(levels\[d\]\), 'evenodd'\)/);
});

test('looking round: a pan keeps every hand-over seamless, and on any window every scene\'s bear can be reached', () => {
  for (const [loop, label] of [[LOOP, 'made up'], [REAL_LOOP, 'real']]) {
    for (const view of [{ w: 390, h: 844 }, { w: 2560, h: 1080 }]) {
      for (let i = 0; i < 8; i += 1) {
        const { room } = g.plan(loop, i + 1, view).fit;
        for (const pan of [{ x: room.x[0], y: room.y[0] }, { x: room.x[1] * 0.6, y: room.y[1] }]) {
          const before = g.plan(loop, i + 1 - 1e-7, view, { pan }).levels[1].m;
          const at = g.plan(loop, i + 1, view, { pan }).levels[0].m;
          assert.ok(close(before.a, at.a, 1e-5) && Math.abs(before.e - at.e) < 0.01 && Math.abs(before.f - at.f) < 0.01, `${label} ${view.w}x${view.h} scene ${i + 1}`);
        }
      }
    }
  }
  // Every bear, on every window: at some point in its scene and with some pan, one of its circles can be found and
  // shows at least partly below the bar (52px, or two rows on a phone).
  const barOf = view => (view.w < 720 ? 104 : 56);
  for (const view of [{ w: 360, h: 740 }, { w: 390, h: 844 }, { w: 844, h: 390 }, { w: 768, h: 1024 }, { w: 1440, h: 900 }, { w: 1920, h: 1080 }, { w: 2560, h: 1080 }]) {
    for (let i = 0; i < 8; i += 1) {
      let reached = false;
      for (let u = 0; u < 0.6 && !reached; u += 0.05) {
        const { room } = g.plan(REAL_LOOP, i + u, view).fit;
        for (let a = 0; a <= 1.0001 && !reached; a += 0.125) {
          for (let b = 0; b <= 1.0001 && !reached; b += 0.25) {
            const pan = { x: room.x[0] + (room.x[1] - room.x[0]) * a, y: room.y[0] + (room.y[1] - room.y[0]) * b };
            const bear = g.bearAt(REAL_LOOP, i + u, view, pan);
            reached = bear.targets.some(c => c.active && c.y + c.r / 2 > barOf(view) && g.bearHit(bear, c.x, Math.max(c.y, barOf(view) + 2)));
          }
        }
      }
      assert.ok(reached, `${view.w}x${view.h}: the bear of scene ${i + 1}`);
    }
  }
});

test('more than one polar bear in a scene: any of them counts, and the contract checks each', () => {
  const finland = REAL.scenes[0].bear;
  assert.ok(Array.isArray(finland.also) && finland.also.length === 2, 'the two cubs as well as the bear behind');
  assert.deepEqual(g.bearCircles(finland).length, 3);
  const view = { w: 1440, h: 900 };
  const b = g.bearAt(REAL_LOOP, 0, view);
  assert.equal(b.targets.length, 3);
  for (const c of b.targets.filter(c => c.active)) assert.ok(g.bearHit(b, c.x, c.y), 'a click on any of them finds it');
  assert.ok(b.targets.filter(c => c.active).length >= 2);
  const broken = mutate => { const d = madeUpData(); mutate(d); return checkScenes(d).join('\n'); };
  assert.equal(broken(d => { d.scenes[0].bear.also = [[300, 300, 40]]; }), '');
  assert.match(broken(d => { d.scenes[0].bear.also = [[300, 300]]; }), /scene 1: bear\.also must be a list of \[x, y, r\]/);
  assert.match(broken(d => { d.scenes[0].bear.also = [[778, 236, 40]]; }), /scene 1: the bear is inside the door/);
  assert.match(broken(d => { d.scenes[0].bear.also = [[1700, 236, 40]]; }), /scene 1: the bear \(1700, 236\) is outside the frame/);
});

test('the chain of doors never runs out of depth: the deepest drawn opens on a door under 2px or off screen', () => {
  for (const view of [{ w: 390, h: 844 }, { w: 1440, h: 900 }, { w: 3840, h: 2160 }]) {
    for (let t = 0; t < 8; t += 0.002) {
      const p = g.plan(REAL_LOOP, t, view);
      assert.ok(p.levels.length < 9, `${view.w}x${view.h} t = ${t.toFixed(3)}: ${p.levels.length} levels`);
    }
  }
});

test('the viewer: what the review asked of it (retries, holds, focus, keys, density, the fallback)', () => {
  // A failed picture waits before it is tried again (pump() leaves it alone until then), and can be tried again.
  assert.match(viewerCode, /performance\.now\(\) < retryAt\[j\]/);
  assert.match(viewerCode, /retryAt\[j\] = performance\.now\(\) \+ wait/);
  assert.match(viewerCode, /window\.addEventListener\('online', retryAll\)/);
  assert.match(viewerCode, /'Could not load the next scene'/);
  // A hold stops only a move into it; a trip held at a door waits there.
  assert.match(viewerCode, /!\(held && wants\(\) === holdDir\)/);
  assert.match(viewerCode, /gate\(loop, t, ready, tOf\(loop, from\)\)/);
  // The bear's button counts only a bear that can be found now, and hands its focus on when its bear leaves.
  assert.match(viewerCode, /if \(b\.active && ready\(b\.scene\) && String\(b\.scene\) === ui\.bear\.dataset\.scene\) findBear\(b\)/);
  assert.match(viewerCode, /if \(focused && !findable\) \{ ui\.bear\.hidden = true; ui\.play\.focus\(\); return; \}/);
  // The speed buttons never disable themselves under the focus.
  assert.match(viewerCode, /ui\.slower\.setAttribute\('aria-disabled'/);
  assert.doesNotMatch(viewerCode, /\.disabled =/);
  // Single-character keys only on the picture or the page, and About can turn them off.
  assert.match(viewerCode, /if \(character && \(!keysOn \|\| !onPicture\(target\)\)\) return;/);
  // A ctrl-wheel off the picture is the browser's (page zoom).
  assert.match(viewerCode, /if \(e\.ctrlKey && e\.target !== canvas\) return;/);
  // The pixel density is watched as well as the window's size, and the canvas is only resized when it changes.
  assert.match(viewerCode, /matchMedia\(`\(resolution: \$\{window\.devicePixelRatio \|\| 1\}dppx\)`\)/);
  assert.match(viewerCode, /if \(canvas\.width !== w \|\| canvas\.height !== h\)/);
  // If it fails, the plain gallery.
  assert.match(viewerCode, /catch \(error\) \{\n\s*gallery\(root\);/);
  // A deep link's label is right from the start, and the label follows the picture at once.
  assert.match(viewerCode, /started = true; settle\(L, now\); arrive\(first\);/);
  assert.match(viewerCode, /if \(i !== labelled\) label\(i\);/);
});

// ---- The build ----

// A WebP header only (VP8X: canvas size), enough for the size check.
const fakeWebp = (width, height, bytes = 4000) => {
  const buf = Buffer.alloc(bytes);
  buf.write('RIFF', 0, 'ascii'); buf.writeUInt32LE(bytes - 8, 4); buf.write('WEBP', 8, 'ascii'); buf.write('VP8X', 12, 'ascii');
  buf.writeUInt32LE(10, 16); buf.writeUIntLE(width - 1, 24, 3); buf.writeUIntLE(height - 1, 27, 3);
  return buf;
};

test('buildZoom fails clearly: no scenes.json writes nothing; a missing or wrong scene is named and the page is still written', async t => {
  const out = await mkdtemp(join(tmpdir(), 'zoom-out-'));
  const dir = await mkdtemp(join(tmpdir(), 'zoom-src-'));
  t.after(() => Promise.all([rm(out, { recursive: true, force: true }), rm(dir, { recursive: true, force: true })]));
  assert.deepEqual(await buildZoom(out, { dir }), ['missing: workspace/zoom/scenes.json (the scenes, their doors and bears; written by the data step)']);
  assert.ok(!existsSync(join(out, 'art')), 'nothing written without the data');
  await writeFile(join(dir, 'scenes.json'), '{ not json');
  assert.match((await buildZoom(out, { dir }))[0], /^workspace\/zoom\/scenes\.json does not parse/);
  const broken = madeUpData();
  broken.scenes[0].bear.x = -5;
  await writeFile(join(dir, 'scenes.json'), JSON.stringify(broken));
  assert.ok((await buildZoom(out, { dir })).some(p => p.startsWith('scene 1: the bear')), 'the contract\'s problems');
  assert.ok(!existsSync(join(out, 'art')), 'nothing written while the data breaks the contract');
  await writeFile(join(dir, 'scenes.json'), JSON.stringify(MADE_UP));
  await mkdir(join(dir, 'scenes'));
  for (let id = 1; id <= 8; id += 1) if (id !== 3) await writeFile(join(dir, 'scenes', `scene-${id}.webp`), fakeWebp(id === 5 ? 1500 : W, id === 5 ? 1000 : H));
  const problems = await buildZoom(out, { dir });
  assert.deepEqual(problems, [
    'missing: workspace/zoom/scenes/scene-3.webp (1536x1024 WebP)',
    'wrong size: workspace/zoom/scenes/scene-5.webp is 1500x1000, the page declares 1536x1024',
  ]);
  assert.equal(await readFile(join(out, 'art/zoom/index.html'), 'utf8'), zoomPage(MADE_UP));
  for (const file of ZOOM_FILES) assert.equal(await readFile(join(out, 'art/zoom', file), 'utf8'), await readFile(repo(`workspace/zoom/${file}`), 'utf8'), file);
  assert.deepEqual((await readdir(join(out, 'art/zoom/scenes'))).sort(), [1, 2, 4, 5, 6, 7, 8].map(id => `scene-${id}.webp`));
  await writeFile(join(dir, 'scenes', 'scene-3.webp'), fakeWebp(W, H));
  await writeFile(join(dir, 'scenes', 'scene-5.webp'), fakeWebp(W, H, 700_000));
  assert.deepEqual(await buildZoom(out, { dir }), ['over budget: workspace/zoom/scenes/scene-5.webp is 700000 bytes, at most 600000']);
  await writeFile(join(dir, 'scenes', 'scene-5.webp'), fakeWebp(W, H));
  assert.deepEqual(await buildZoom(out, { dir }), []);
});

// ---- The viewer and its stylesheet ----

const viewer = readFileSync(repo('workspace/zoom/viewer.js'), 'utf8');
const geometrySource = readFileSync(repo('workspace/zoom/geometry.js'), 'utf8');
const css = readFileSync(repo('workspace/zoom/zoom.css'), 'utf8');
const portfolio = readFileSync(repo('public/portfolio.css'), 'utf8');

test('the viewer: dependency-free, imports only its maths, asks the network for nothing but the scenes', () => {
  const code = text => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.deepEqual([...code(viewer).matchAll(/\bfrom\s*'([^']+)'/g)].map(m => m[1]), ['./geometry.js']);
  assert.doesNotMatch(code(geometrySource), /\bimport\b|\bdocument\b|\bwindow\b/, 'geometry.js is pure');
  for (const source of [viewer, geometrySource]) {
    assert.doesNotMatch(code(source), /\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|new\s+Worker|import\s*\(|https?:\/\//);
  }
  // What the brief asks of it, in its own words.
  for (const part of [
    "getContext('2d'", 'Math.min(2, window.devicePixelRatio', "imageSmoothingQuality = 'high'", 'img.decode', 'ctx.clip(', 'new Path2D()',
    "'(prefers-reduced-motion: reduce)'", 'visibilitychange', "requestFullscreen", 'history.replaceState', "'zoom-bears'", "'zoom-stamps'",
    "sessionStorage", "localStorage", 'Polar bear in ', 'Bears ', 'bears found', "'Back out' : 'Dive in'", "case 'k'", "case 'Home'", 'ArrowUp', 'ArrowDown',
    'QUIET_AFTER = 3000', 'pointerdown', 'pointermove', "'wheel'", 'passive: false',
  ]) assert.ok(viewer.includes(part), part);
  // Storage may refuse: every access is guarded.
  for (const m of viewer.matchAll(/window\[kind\]\.\w+\(/g)) assert.ok(viewer.lastIndexOf('try', m.index) > viewer.lastIndexOf('\n', m.index) - 200, 'guarded');
});

test('the stylesheet: the instrument look\'s tokens and voice, no glow or badge, controls that never vanish for the keyboard', () => {
  const night = portfolio.slice(portfolio.indexOf('html[data-look="instrument"]{'), portfolio.indexOf('}', portfolio.indexOf('html[data-look="instrument"]{')));
  const token = (text, name) => new RegExp(`--${name}:\\s*([^;\\n]+)`).exec(text)?.[1].trim();
  for (const name of ['paper', 'card', 'ink', 'muted', 'faint', 'line', 'line-strong', 'accent']) assert.equal(token(css, name), token(night, name), `--${name}`);
  assert.equal(token(css, 'night'), token(night, 'sky-top'));
  assert.equal(token(css, 'sans'), token(night, 'font-body'));
  assert.equal(token(css, 'mono'), token(night, 'font-mono'));
  assert.equal(token(css, 'accent'), '#39f0a6');
  assert.doesNotMatch(css, /box-shadow|text-shadow|drop-shadow|blur\(|backdrop|@import|url\(|@font-face|border-radius:(?!50%)/);
  // The quiet controls stay readable (they still work), and never dim on a touch screen, where no pointer brings them back.
  assert.match(css, /\.zoom-controls\.is-quiet:not\(:focus-within\):not\(:hover\)\{opacity:\.72\}/);
  assert.match(css, /@media\(pointer:coarse\)\{\.zoom-controls\.is-quiet:not\(:focus-within\):not\(:hover\)\{opacity:1\}\}/);
  // The bar is solid night behind its labels and lets the pointer through to the picture elsewhere.
  assert.match(css, /\.js \.zoom-bar\{[^}]*background:var\(--veil\);pointer-events:none\}/);
  assert.match(css, /\.js \.zoom-bar a,\.js \.zoom-about summary,\.js \.zoom-about-panel\{pointer-events:auto\}/);
  // The bear's focus ring is two-tone; the speed buttons at the ends of the range are aria-disabled, not disabled.
  assert.match(css, /\.zoom-bear:focus-visible\{border-color:var\(--night\);outline:2px solid var\(--accent\);outline-offset:0\}/);
  assert.match(css, /\.zoom-controls button\[aria-disabled="true"\]/);
  assert.doesNotMatch(css, /:disabled/);
  assert.match(css, /\.zoom-reset\{[^}]*min-width:var\(--target\);min-height:var\(--target\)/);
  assert.match(css, /@media\(forced-colors:active\)\{\.zoom-stamp:not\(\.is-visited\)>span\{visibility:hidden\}\}/);
  assert.match(css, /:focus-visible\{outline:2px solid var\(--accent\);outline-offset:3px\}/);
  assert.match(css, /\.corner-link\{[^}]*border:1px solid var\(--line-strong\);background:var\(--paper\);font-size:13px;[^}]*color:var\(--muted\);text-decoration:none\}/, 'the corner links\' plain style');
  const reduced = css.slice(css.indexOf('@media(prefers-reduced-motion:reduce){'));
  for (const part of ['transition:none', '.zoom-pulse{display:none}', 'animation:none']) assert.ok(reduced.includes(part), part);
  assert.match(css, /\.zoom-canvas\{[^}]*touch-action:none/);
});

// ---- Wired into the site ----

test('wired in: the Art page\'s first chapter with the still, the palette, the sitemap, the share card and the checker', async () => {
  const art = pages().get('art/index.html');
  const chapter = art.slice(art.indexOf('<section id="zoom" class="chapter"'), art.indexOf('</section>', art.indexOf('<section id="zoom" class="chapter"')));
  assert.ok(chapter.includes(`<a href="/art/zoom/" tabindex="-1" aria-hidden="true"><img src="${ZOOM_STILL.src}" alt="${ZOOM_STILL.alt}" width="1536" height="1024" loading="lazy" decoding="async"></a>`), 'the still: a link for the pointer only');
  assert.equal((chapter.match(/<a href="\/art\/zoom\/">/g) || []).length, 1, 'one link to the piece for the keyboard');
  assert.match(chapter, /<a href="\/art\/zoom\/">Open the piece <span aria-hidden="true">→<\/span><\/a>/);
  assert.ok(chapter.includes(ZOOM_CREDIT));
  assert.ok(art.indexOf('id="zoom"') < art.indexOf('id="neon-rain"'), 'first on the page');
  assert.equal(indexItem('/art/zoom/').title, 'Richard, All the Way Down');
  assert.ok(!isUnlisted('/art/zoom/'));
  const build = await readFile(repo('tools/build.mjs'), 'utf8');
  assert.match(build, /const urls = \[[^\]]*'\/art\/zoom\/'/, 'in the sitemap');
  assert.ok(build.indexOf("await buildSharkBackground('dist');") < build.indexOf("await buildZoom('dist')") && build.indexOf("await buildZoom('dist')") < build.indexOf("await buildOg('dist');"), 'after the sharks, before the share cards');
  assert.match(build, /zoomProblems\.length\) process\.exit/, 'the build fails when the scenes are not ready');
  assert.ok(existsSync(repo('workspace/og/cards/zoom.png')));
  const verify = await readFile(repo('tools/verify.mjs'), 'utf8');
  for (const part of ["const ZOOM_PAGE = 'art/zoom/index.html';", 'must be a 1536 x 1024 WebP', 'External request from the zoom piece', 'The zoom piece needs exactly one "Switch to static page" link']) assert.ok(verify.includes(part), part);
});
