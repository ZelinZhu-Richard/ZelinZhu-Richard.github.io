// The solar system's page side (§18): its content, label layout, input classifier, story
// gate and scroll hold, checked in plain node; the component and composables at source level.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homeContent } from '../content.mjs';
import { PARTS } from '../../stones/parts.mjs';
import { isUnlisted, siteIndex } from '../../palette/index.mjs';
import { DRAG_THRESHOLD, LABEL, TOUCH_DRAG_THRESHOLD, bodyName, createPressTracker, fill, isExternal, moonKey, normaliseBodies, panelText, placeBodyLabels, solarItems, wheelPixels } from '../app/utils/solar.js';
import { createStoryGate } from '../app/utils/gate.js';
import { HOLD_ALLOW, HOLD_ATTR, HOLD_REASONS, canScrollWithin, createScrollHold } from '../app/composables/useScrollHold.js';

const HOME = fileURLToPath(new URL('..', import.meta.url));
const read = file => readFile(join(HOME, file), 'utf8');
const content = homeContent();
const items = solarItems(content.stones, content.solar);

/** Script without comments. For .vue, only <script>. */
function code(text, file) {
  const script = file.endsWith('.vue') ? [...text.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n') : text;
  return script.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
}
const template = text => text.match(/<template>([\s\S]*)<\/template>\s*$/)?.[1] || '';

// ---- content ----------------------------------------------------------------------------------

test('content.solar has every stone, in stone order, with its planet and creature', () => {
  assert.deepEqual(Object.keys(content.solar.bodies), PARTS.map(part => part.id));
  const expected = {
    about: ['Earth', 'Kun-Peng', '鲲鹏'],
    projects: ['Mars', 'Azure Dragon', '青龙'],
    research: ['Jupiter', 'Black Tortoise', '玄武'],
    art: ['Neptune', 'Vermilion Bird', '朱雀'],
    fun: ['Saturn', 'Nine-tailed Fox', '九尾狐'],
    blog: ['Venus', 'Qilin', '麒麟'],
    daily: ['Mercury', 'White Tiger', '白虎'],
  };
  for (const [id, body] of Object.entries(content.solar.bodies)) {
    assert.deepEqual(Object.keys(body), ['planet', 'creature', 'creatureZh', 'moons'], id);
    assert.deepEqual([body.planet, body.creature, body.creatureZh], expected[id], id);
    for (const moon of body.moons) assert.deepEqual(Object.keys(moon), ['id', 'title', 'href'], `${id} moon`);
  }
  assert.deepEqual(content.solar.bodies.daily.moons, [], 'Daily has no moons');
  assert.deepEqual(JSON.parse(JSON.stringify(content.solar)), content.solar, 'JSON-safe');
});

test('every moon is a public page the site lists (or an external https page it lists), never an unlisted one', () => {
  const listed = new Set(siteIndex().flatMap(group => group.items.map(item => item.href)));
  const stoneIds = new Set(PARTS.map(part => part.id));
  /** @type {Set<string>} */
  const seen = new Set();
  for (const [id, body] of Object.entries(content.solar.bodies)) {
    for (const moon of body.moons) {
      assert.match(moon.id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/, `${id}/${moon.id} id`);
      assert.ok(!stoneIds.has(moon.id), `${moon.id} is a stone id`);
      assert.ok(!seen.has(moon.id), `${moon.id} is used twice`);
      seen.add(moon.id);
      assert.ok(moon.title.trim(), `${moon.id} title`);
      assert.ok(!isUnlisted(moon.href), `${moon.href} is unlisted`);
      assert.doesNotMatch(moon.href, /^\/(?:choices|duke|hq|repolarisdm)(?:[/?#]|$)/);
      if (isExternal(moon.href)) assert.match(moon.href, /^https:\/\//, `${moon.href} is not https`);
      else assert.match(moon.href, /^\/[^/]/, `${moon.href} is not a site path`);
      assert.ok(listed.has(moon.href), `${moon.href} is not in the site index (workspace/palette/index.mjs)`);
    }
  }
  const titles = id => content.solar.bodies[id].moons.map(moon => moon.title);
  assert.deepEqual(titles('about'), ['CV', 'Skills', 'GitHub stars', 'Contact']);
  assert.deepEqual(titles('projects'), ['Nexus Tensor Alpha', 'EqualVoice', 'Apex Analysis']);
  assert.deepEqual(titles('research'), ['Research poster', 'Research Stack']);
  assert.deepEqual(titles('art'), ['Neon Rain', 'Sunflower', 'Living portrait', 'All the Way Down']);
  assert.deepEqual(titles('fun'), ['Paper Piano', 'Gym', 'Domain Expansion', 'Flash']);
  assert.deepEqual(titles('blog'), ['RSS feed']);
  assert.ok(!Object.values(content.solar.bodies).some(body => body.moons.some(moon => /^\/blog\/(?!feed\.xml$)./.test(moon.href))), 'no blog post is a moon');
});

test('content.solar.ui has every word the section shows', async () => {
  const keys = ['label', 'hintEgg', 'hintHatched', 'hatching', 'hatched', 'enter', 'back', 'moons', 'noMoons', 'zoom', 'planet', 'creature'];
  for (const key of keys) {
    assert.equal(typeof content.solar.ui[key], 'string', key);
    assert.ok(content.solar.ui[key].trim(), key);
  }
  assert.equal(content.solar.ui.hatching, 'The planets are hatching.');
  assert.equal(content.solar.ui.hatched, 'Seven creatures hatched. Choose one to explore.');
  assert.match(content.solar.ui.enter, /\{title\}/);
  // Every words.<key> the page uses exists.
  for (const file of ['app/composables/useSolar.js', 'app/components/StorySolar.vue', 'app/utils/solar.js']) {
    const text = await read(file);
    const used = [...code(text, file).matchAll(/\bwords\.(\w+)/g), ...(file.endsWith('.vue') ? template(text).matchAll(/\bwords\.(\w+)/g) : [])];
    for (const m of used) assert.ok(m[1] in content.solar.ui, `${file} uses words.${m[1]}`);
  }
});

// ---- items, payloads, words ---------------------------------------------------------------------

test('solar items: one per stone, numbered, with names and moons', () => {
  assert.deepEqual(items.map(item => item.id), PARTS.map(part => part.id));
  assert.deepEqual(items.map(item => item.number), ['01', '02', '03', '04', '05', '06', '07']);
  assert.deepEqual(items.map(item => item.href), PARTS.map(part => part.href));
  const research = items.find(item => item.id === 'research');
  assert.equal(research.moons.find(moon => moon.id === 'poster').external, true);
  assert.equal(research.moons.find(moon => moon.id === 'research-stack').external, false);
  // A stone without a solar entry still gets an item.
  assert.deepEqual(solarItems([{ id: 'x', title: 'X', subtitle: 's', href: '/x/' }], undefined)[0].moons, []);
  assert.equal(isExternal('/projects/'), false);
  assert.equal(moonKey('about', 'cv'), 'about/cv');
});

test('names, the panel and templates', () => {
  const about = items[0];
  assert.equal(bodyName(about, 'egg'), 'Earth');
  assert.equal(bodyName(about, 'hatching'), 'Earth');
  assert.equal(bodyName(about, 'hatched'), 'Kun-Peng');
  assert.equal(fill('Enter {title}', { title: 'About' }), 'Enter About');
  assert.equal(fill('{missing} stays', {}), '{missing} stays');
  const egg = panelText(about, 'egg', content.solar.ui);
  assert.deepEqual([egg.number, egg.name, egg.zh, egg.title, egg.enter, egg.back], ['01', 'Earth', '', 'About', 'Enter About', content.solar.ui.back]);
  assert.equal(egg.moons.length, 4);
  assert.equal(egg.empty, '');
  const hatched = panelText(about, 'hatched', content.solar.ui);
  assert.deepEqual([hatched.name, hatched.zh], ['Kun-Peng', '鲲鹏']);
  assert.equal(panelText(items[6], 'egg', content.solar.ui).empty, content.solar.ui.noMoons, 'Daily says it has no moons');
});

test('bodies:screen payloads are checked, split and keyed', () => {
  assert.equal(normaliseBodies(null, items), null);
  assert.equal(normaliseBodies({}, items), null);
  const found = normaliseBodies([
    { id: 'about', kind: 'planet', body: 'about', x: 10, y: 20, r: 6, radius: 6, hit: 20, depth: 3, visible: true },
    { id: 'projects', kind: 'creature', body: 'projects', x: 30, y: 40, radius: 9, depth: 2, visible: false },
    { id: 'cv', kind: 'moon', body: 'about', x: 12, y: 22, r: 2, depth: 3, visible: true },
    { id: 'cv', kind: 'moon', body: 'projects', x: 1, y: 1, r: 1 },
    { id: 'nope', kind: 'planet', x: 1, y: 1 },
    { id: 'art', kind: 'planet', x: Number.NaN, y: 1 },
    { id: 'fun', x: 5, y: 6, r: -3 },
    null,
  ], items);
  assert.deepEqual(found.bodies.map(b => [b.key, b.kind, b.visible, b.r]), [['about', 'planet', true, 6], ['projects', 'creature', false, 9], ['fun', 'planet', true, 0]]);
  assert.deepEqual(found.moons.map(m => [m.key, m.id, m.body]), [['about/cv', 'cv', 'about']], 'a moon is only known on its own body');
  assert.equal(found.sun, null, 'no sun reported, no sun circle');
  const sun = { id: 'sun', kind: 'sun', body: 'sun', x: 720, y: 450, r: 96, radius: 60, hit: 0, depth: 30, visible: true };
  const lit = normaliseBodies([sun], items);
  assert.deepEqual(lit.sun, { x: 720, y: 450, r: 96 }, 'the sun is a circle of its glow, not its disc');
  assert.equal(lit.bodies.length, 0, 'the sun gets no label');
  assert.equal(normaliseBodies([{ ...sun, visible: false }], items).sun, null, 'a sun off screen keeps nothing out');
});

test("labels keep out of the sun's glow", () => {
  const view = { width: 1440, height: 900 };
  const sun = { x: 720, y: 450, r: 120 };
  // a planet just outside the glow, on its left: its label would sit in the bloom on its inner side
  const planet = { key: 'daily', id: 'daily', kind: 'planet', body: 'daily', x: 560, y: 450, r: 10, depth: 5, visible: true };
  const sizes = new Map([['daily', [150, 18]]]);
  const box = placeBodyLabels([planet], sizes, { ...view, circles: [sun] }, new Map([['daily', 'r']])).get('daily');
  const cx = Math.max(box.x, Math.min(sun.x, box.x + box.w));
  const cy = Math.max(box.y, Math.min(sun.y, box.y + box.h));
  assert.ok(Math.hypot(cx - sun.x, cy - sun.y) >= sun.r, 'clear of the glow, even against the side it had last time');
});

// ---- label layout -----------------------------------------------------------------------------

/** @param {{ x: number, y: number, w: number, h: number }} a @param {{ x: number, y: number, w: number, h: number }} b */
const apart = (a, b) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;

function system(width, height, spread = 1) {
  return items.map((item, i) => {
    const a = (i / 7) * Math.PI * 2 + 0.3;
    return { key: item.id, id: item.id, kind: 'planet', body: item.id, x: width / 2 + Math.cos(a) * width * 0.3 * spread, y: height / 2 + Math.sin(a) * height * 0.22 * spread, r: 4 + i * 2, depth: 10 + i, visible: item.id !== 'daily' };
  });
}

function checkLayout(points, boxes, view) {
  const list = [...boxes.entries()];
  for (const [key, box] of list) {
    assert.ok(box.x >= 0 && box.y >= (view.top || 0) && box.x + box.w <= view.width && box.y + box.h <= view.height - (view.bottom || 0), `${key} on screen`);
  }
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) assert.ok(apart(list[i][1], list[j][1]), `${list[i][0]} overlaps ${list[j][0]}`);
  return list;
}

test('body labels sit close to their bodies, on screen, apart from each other and off every body', () => {
  for (const view of [{ width: 1440, height: 900, top: 60 }, { width: 390, height: 844, top: 52 }]) {
    const points = system(view.width, view.height);
    const sizes = new Map(points.map(p => [p.key, view.width < 500 ? [104, 16] : [150, 18]]));
    const boxes = placeBodyLabels(points, sizes, view);
    assert.ok(!boxes.has('daily'), 'hidden bodies get no label');
    assert.equal(boxes.size, 6);
    for (const [key, box] of checkLayout(points, boxes, view)) {
      const own = points.find(p => p.key === key);
      const cx = Math.max(box.x, Math.min(own.x, box.x + box.w));
      const cy = Math.max(box.y, Math.min(own.y, box.y + box.h));
      const d = Math.hypot(cx - own.x, cy - own.y);
      assert.ok(d >= own.r && d <= own.r + LABEL.gap + 60, `${key} is close to its body (${d.toFixed(1)} px)`);
      for (const p of points.filter(q => q.visible)) {
        const px = Math.max(box.x, Math.min(p.x, box.x + box.w));
        const py = Math.max(box.y, Math.min(p.y, box.y + box.h));
        assert.ok(Math.hypot(px - p.x, py - p.y) >= p.r, `${key} covers ${p.key}`);
      }
    }
  }
  // Phones put labels under their body first; wide screens on the outer side.
  const one = [{ key: 'about', id: 'about', kind: 'planet', body: 'about', x: 195, y: 400, r: 8, depth: 1, visible: true }];
  assert.equal(placeBodyLabels(one, new Map([['about', [90, 16]]]), { width: 390, height: 844 }).get('about').side, 'b');
  assert.equal(placeBodyLabels([{ ...one[0], x: 1100 }], new Map([['about', [90, 16]]]), { width: 1440, height: 900 }).get('about').side, 'r');
});

test('labels keep their side while it is free, so they do not hop as the system turns', () => {
  const view = { width: 1440, height: 900 };
  const sizes = new Map([['about', [120, 18]]]);
  const at = x => [{ key: 'about', id: 'about', kind: 'planet', body: 'about', x, y: 450, r: 10, depth: 1, visible: true }];
  const first = placeBodyLabels(at(760), sizes, view);
  assert.equal(first.get('about').side, 'r');
  // Crossing the middle would prefer the left; the last side wins while it is free.
  const kept = placeBodyLabels(at(700), sizes, view, new Map([['about', 'r']]));
  assert.equal(kept.get('about').side, 'r');
  assert.equal(placeBodyLabels(at(700), sizes, view).get('about').side, 'l');
  // A last side that no longer fits (the right edge) is given up.
  assert.notEqual(placeBodyLabels(at(1420), sizes, view, new Map([['about', 'r']])).get('about').side, 'r');
});

test('crowded and edge cases: a label is always on screen, and keeps clear of the boxes to avoid', () => {
  const view = { width: 390, height: 844, top: 52 };
  // Seven bodies on one spot: not every label can be free, but all stay on screen.
  const pile = items.map((item, i) => ({ key: item.id, id: item.id, kind: 'planet', body: item.id, x: 380, y: 60, r: 6, depth: i, visible: true }));
  const sizes = new Map(pile.map(p => [p.key, [120, 16]]));
  const boxes = placeBodyLabels(pile, sizes, view);
  assert.equal(boxes.size, 7);
  for (const [key, box] of boxes) assert.ok(box.x >= 0 && box.y >= view.top && box.x + box.w <= view.width && box.y + box.h <= view.height, `${key} on screen`);
  // A panel to avoid (a side panel) and a bottom sheet (bottom).
  const panel = { x: 1000, y: 200, w: 360, h: 500 };
  const near = [{ key: 'about/cv', id: 'cv', kind: 'moon', body: 'about', x: 990, y: 420, r: 3, depth: 1, visible: true }];
  const kept = placeBodyLabels(near, new Map([['about/cv', [70, 16]]]), { width: 1440, height: 900, avoid: [panel] }).get('about/cv');
  assert.ok(apart(kept, panel), 'clear of the panel');
  const sheet = placeBodyLabels([{ ...near[0], x: 200, y: 430 }], new Map([['about/cv', [70, 16]]]), { width: 390, height: 844, bottom: 400 }).get('about/cv');
  assert.ok(sheet.y + sheet.h <= 844 - 400, 'above the bottom sheet');
  assert.equal(placeBodyLabels(near, new Map(), { width: 1440, height: 900 }).size, 0, 'no size, no label');
});

// ---- input -----------------------------------------------------------------------------------

test('a press is a click until it moves more than the threshold, then a drag with steps', () => {
  assert.equal(DRAG_THRESHOLD, 5);
  const press = createPressTracker();
  press.down(1, 100, 100);
  assert.equal(press.move(1, 103, 103), null, '4.2 px: still a click');
  assert.equal(press.up(1), 'click');
  assert.equal(press.up(1), null, 'one press, one answer');

  press.down(1, 100, 100);
  assert.equal(press.move(2, 300, 300), null, 'another pointer is ignored');
  const first = press.move(1, 106, 100);
  assert.deepEqual(first, { dx: 6, dy: 0, started: true });
  assert.ok(press.dragging);
  assert.deepEqual(press.move(1, 110, 97), { dx: 4, dy: -3, started: false });
  assert.equal(press.up(1), 'drag');

  press.down(3, 0, 0);
  press.move(3, 20, 0);
  assert.equal(press.cancel(), true, 'a cancelled drag says so (the view coasts)');
  assert.equal(press.active, false);
  press.down(3, 0, 0);
  assert.equal(press.cancel(), false);

  assert.equal(TOUCH_DRAG_THRESHOLD, 10);
  press.down(4, 0, 0, TOUCH_DRAG_THRESHOLD);
  assert.equal(press.move(4, 8, 0), null, 'a finger wobbling 8 px is still a tap');
  assert.deepEqual(press.move(4, 12, 0), { dx: 12, dy: 0, started: true });
});

test('wheel deltas in px whatever the mode', () => {
  assert.equal(wheelPixels({ deltaY: 120 }), 120);
  assert.equal(wheelPixels({ deltaY: 3, deltaMode: 1 }), 48);
  assert.equal(wheelPixels({ deltaY: 1, deltaMode: 2 }, 900), 900);
  assert.equal(wheelPixels({ deltaY: Number.NaN }), 0);
});

// ---- the story gate ----------------------------------------------------------------------------

test('the gate holds the story at u the first time it is scrolled up to, and fires once', () => {
  const gate = createStoryGate();
  const calls = [];
  gate.set(19.5, reach => calls.push(reach), { currentU: 18 });
  assert.equal(gate.active, true);
  assert.deepEqual(gate.pass(19.2, 'scroll'), { u: 19.2, held: false, reach: null });
  const pass = gate.pass(19.9, 'scroll');
  assert.equal(pass.held, true);
  assert.equal(pass.u, 19.5, 'clamped at the gate');
  assert.equal(calls.length, 0, 'the caller scrolls back first, then calls reach');
  pass.reach();
  assert.deepEqual(calls, [{ instant: false }]);
  assert.equal(gate.active, false);
  assert.deepEqual(gate.pass(19.95, 'scroll'), { u: 19.95, held: false, reach: null }, 'once: then the story goes on');
  gate.pass(19.2, 'scroll');
  gate.pass(19.7, 'scroll');
  assert.equal(calls.length, 1);
});

test('jumps, a gate set past the story, and an unknown start take the instant path', () => {
  const calls = [];
  const onReach = reach => calls.push(reach.instant);
  const gate = createStoryGate();
  gate.set(19.5, onReach, { currentU: 3 });
  const jump = gate.pass(19.7, 'jump');
  assert.deepEqual([jump.u, jump.held], [19.7, false], 'a ?at= or focus jump is never held');
  jump.reach();
  assert.deepEqual(calls, [true]);

  assert.equal(gate.set(19.5, onReach, { currentU: 20.2 }), true, 'already past: fires at once');
  assert.deepEqual(calls, [true, true]);
  assert.equal(gate.active, false);

  gate.set(19.5, onReach);
  const first = gate.pass(20, 'scroll');
  assert.equal(first.held, false, 'the first position known is past the gate (a reload there): instant');
  first.reach();
  assert.deepEqual(calls, [true, true, true]);

  gate.set(19.5, onReach, { hold: false, currentU: 2 });
  const soft = gate.pass(19.6, 'scroll');
  assert.equal(soft.held, false, 'hold: false never holds (reduced motion)');
  soft.reach();
  assert.deepEqual(calls, [true, true, true, true]);

  gate.set(19.5, onReach, { currentU: 2 });
  gate.clear();
  assert.deepEqual(gate.pass(19.9, 'scroll').reach, null, 'a cleared gate does nothing');
  assert.equal(gate.set(Number.NaN, onReach), false);
  assert.equal(gate.active, false);
  // A throwing callback never breaks the story.
  const quiet = console.error;
  console.error = () => {};
  try {
    gate.set(19.5, () => { throw new Error('x'); }, { currentU: 1 });
    gate.pass(19.6, 'scroll').reach();
  } finally {
    console.error = quiet;
  }
});

// ---- the scroll hold --------------------------------------------------------------------------

function fakeWindow() {
  const listeners = new Map();
  const attrs = new Set();
  const win = {
    scrollX: 0,
    scrollY: 1200,
    scrolls: [],
    addEventListener(type, fn, options) { listeners.set(type, { fn, options }); },
    removeEventListener(type) { listeners.delete(type); },
    scrollTo(a) { win.scrolls.push(a); win.scrollY = typeof a === 'object' ? a.top : arguments[1]; },
    document: { documentElement: { setAttribute: name => attrs.add(name), removeAttribute: name => attrs.delete(name) } },
    fire(type, event = {}) {
      const entry = listeners.get(type);
      let prevented = false;
      entry?.fn({ cancelable: true, preventDefault() { prevented = true; }, target: null, ...event });
      return prevented;
    },
  };
  return { win, listeners, attrs };
}

test('scroll hold: reasons nest, and the page is free only when none holds', () => {
  assert.deepEqual([...HOLD_REASONS], ['hatch', 'dive']);
  const { win, listeners, attrs } = fakeWindow();
  const state = { held: false, reasons: [] };
  const hold = createScrollHold(win, state);
  hold.hold('hatch');
  assert.equal(state.held, true);
  assert.ok(attrs.has(HOLD_ATTR));
  assert.equal(listeners.get('wheel').options.passive, false, 'non-passive: it can stop the wheel');
  assert.equal(listeners.get('touchmove').options.passive, false);
  hold.hold('dive');
  hold.hold('dive');
  assert.deepEqual(state.reasons, ['hatch', 'dive']);
  hold.release('hatch');
  assert.equal(state.held, true, 'the dive still holds');
  assert.ok(listeners.has('wheel'));
  hold.release('dive');
  assert.equal(state.held, false);
  assert.equal(listeners.size, 0, 'listeners go with the last reason');
  assert.ok(!attrs.has(HOLD_ATTR));
  hold.release('dive');
  assert.equal(hold.isHeld(), false, 'releasing twice is harmless');
  hold.hold('dive');
  hold.releaseAll();
  assert.equal(hold.isHeld('dive'), false);
});

test('scroll hold: wheel, touch and scrolling keys are stopped; the position is put back', () => {
  const { win } = fakeWindow();
  const hold = createScrollHold(win);
  hold.hold('hatch');
  assert.equal(hold.at, 1200);
  assert.equal(win.fire('wheel', { deltaY: 100 }), true);
  assert.equal(win.fire('wheel', { deltaY: 100, ctrlKey: true }), false, 'pinch-zoom stays the browser\'s');
  assert.equal(win.fire('touchmove', { touches: [{}] }), true);
  assert.equal(win.fire('touchmove', { touches: [{}, {}] }), false);
  for (const key of ['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' ']) assert.equal(win.fire('keydown', { key }), true, key);
  assert.equal(win.fire('keydown', { key: 'Tab' }), false);
  assert.equal(win.fire('keydown', { key: 'Escape' }), false);
  const field = { closest: sel => (sel.startsWith('input') ? field : null) };
  assert.equal(win.fire('keydown', { key: ' ', target: field }), false, 'typing in a field');
  const button = { closest: sel => (sel.startsWith('button') ? button : null) };
  assert.equal(win.fire('keydown', { key: ' ', target: button }), false, 'Space presses a button');
  win.scrollY = 1500;
  win.fire('scroll');
  assert.equal(win.scrollY, 1200, 'put back');
  hold.release('hatch');
  win.scrollY = 1700;
  win.fire('scroll');
  assert.equal(win.scrollY, 1700);
});

test('scroll hold: a scrollable element marked to keep its scrolling keeps it', () => {
  const panel = { scrollHeight: 600, clientHeight: 300, scrollTop: 0 };
  const inside = { closest: sel => (sel === `[${HOLD_ALLOW}]` ? panel : null) };
  assert.equal(canScrollWithin(inside, 50), true);
  assert.equal(canScrollWithin(inside, -50), false, 'at the top it cannot scroll up');
  panel.scrollTop = 300;
  assert.equal(canScrollWithin(inside, 50), false, 'at the bottom it cannot scroll down');
  assert.equal(canScrollWithin({ closest: () => null }, 50), false);
  assert.equal(canScrollWithin(null, 50), false);
  const { win } = fakeWindow();
  const hold = createScrollHold(win);
  hold.hold('dive');
  panel.scrollTop = 0;
  assert.equal(win.fire('wheel', { deltaY: 40, target: inside }), false);
  assert.equal(win.fire('keydown', { key: 'ArrowDown', target: inside }), false, 'keys scroll a focused panel');
  assert.equal(win.fire('keydown', { key: 'ArrowUp', target: inside }), true, 'at its top, up is stopped');
  assert.equal(win.fire('keydown', { key: ' ', shiftKey: true, target: inside }), true, 'Shift+Space is up');
  panel.scrollTop = 300;
  assert.equal(win.fire('keydown', { key: 'PageDown', target: inside }), true, 'at its end the page stays held');
  assert.equal(win.fire('keydown', { key: 'Home', target: inside }), false);
  hold.releaseAll();
});

// ---- source --------------------------------------------------------------------------------------

test('StorySolar: real links in a labelled nav, a list without the scene, the panel outside the nav', async () => {
  const source = await read('app/components/StorySolar.vue');
  const markup = template(source);
  assert.match(markup, /<div ref="root" class="solar"[^>]*\stabindex="-1"/, 'the section can take the focus the hatch parks on it');
  const nav = markup.match(/<nav class="solar-nav" :aria-label="words\.label">([\s\S]*?)<\/nav>/)?.[1];
  assert.ok(nav, 'a labelled <nav>');
  assert.ok(nav.includes('v-for="item in items"') && nav.includes(':href="item.href"'));
  assert.ok(nav.includes('<template v-if="!placed">') && nav.includes(':href="moon.href"'), 'the list has the moons as sub-links');
  assert.ok(!nav.includes('solar-panel'));
  assert.match(markup, /<aside[\s\S]*?class="solar-panel"[\s\S]*?aria-labelledby="solar-panel-title"[\s\S]*?data-scroll-hold-allow/);
  assert.match(markup, /class="cue-link solar-panel-enter" :href="panelItem\.href"/);
  assert.match(markup, /<button type="button" class="solar-panel-back" @click="back\(true\)">/);
  assert.match(markup, /aria-live="polite"/);
  assert.match(markup, /class="solar-surface"[\s\S]*?@pointerdown="onPointerDown"[\s\S]*?@pointercancel="onPointerCancel"/);
});

test('useSolar: the gate only with the scene and unhatched eggs, holds let go, clicks stay native when modified', async () => {
  const source = code(await read('app/composables/useSolar.js'), 'x.js');
  assert.match(source, /import \{ HATCH_U \} from '~~\/engine\/timeline\/schedule\.js';/);
  assert.match(source, /if \(ready && solarState\.hatch === 'egg'\) setStoryGate\(HATCH_U, onGate, \{ hold: !sceneState\.reducedMotion \}\);\s*else clearStoryGate\(\);/);
  assert.match(source, /watch\(\(\) => \[sceneState\.webgl, sceneState\.reducedMotion, solarState\.hatch, sceneRef\.value, sceneState\.loaded, sceneState\.failed\]/, 'the gate follows the scene as it loads');
  assert.match(source, /holdScroll\('hatch'\);[\s\S]*?await hatchScene\(\);\s*endHatchHold\(\);/, 'the hatch hold is let go when the hatch ends');
  assert.match(source, /setTimeout\(endHatchHold, HATCH_HOLD_CAP_MS\)/, 'and after a cap whatever happens');
  assert.match(source, /if \(instant \|\| sceneState\.reducedMotion\) \{\s*await hatchScene\(\{ instant: true \}\);/);
  assert.match(source, /onBeforeUnmount\(\(\) => \{\s*letGo\(\);/);
  assert.match(source, /if \(sceneState\.webgl === HOME_WEBGL\.on\) return;[\s\S]*?endHatchHold\(\);\s*back\(focusIsOurs\(\)\);/, 'a lost scene lets go, and focus goes back to the section link');
  assert.match(source, /function onLabelClick\(event, item\) \{[\s\S]*?if \(!sceneRef\.value \|\| !placed\.value \|\| modified\(event\) \|\| hatching\.value \|\| !\(panelId\.value \|\| anyVisible\.value\)\) return;\s*event\.preventDefault\(\);/, 'a label that cannot dive is followed as a link');
  assert.match(source, /if \(step\.started && event\.pointerType === 'touch' && Math\.abs\(step\.dy\) >= Math\.abs\(step\.dx\)\) \{\s*press\.cancel\(\);/, 'a vertical swipe never orbits');
  assert.match(source, /const ready = sceneState\.webgl === HOME_WEBGL\.on && !!sceneRef\.value && sceneState\.loaded && !sceneState\.failed;/, 'no gate without a scene that can hatch');
  assert.match(source, /window\.addEventListener\('wheel', onWheel, \{ passive: true \}\)/, 'the page wheel is never taken by the section itself');
  assert.match(source, /if \(!panelId\.value \|\| event\.ctrlKey \|\| event\.target\?\.closest\?\.\(AVOID\)\) return;/, 'only a dive zooms, never over the fixed controls');
  assert.match(source, /spotifyCard\.open = false;/, 'a dive closes the music card');
  assert.match(source, /watch\(hatching, on => \{\s*if \(on\) parkFocus\(\);/, 'the hatch takes focus off the labels it hides');
  assert.match(source, /parkFocus\(\);\s*back\(false\);\s*hatchHeld = true;/, 'and off the panel it closes');
  assert.match(source, /function parkFocus\(\) \{[\s\S]*?root\.value\.focus\(\{ preventScroll: true \}\);/, 'onto the section itself, without a scroll');
  assert.match(source, /function onFocusIn\(event\) \{[\s\S]*?if \(hatchHeld\) endHatchHold\(\);/, 'a keyboard jump out of the section lets the hatch hold go');
  const motion = code(await read('app/composables/useStoryMotion.js'), 'x.js');
  assert.match(motion, /export function setStoryGate\(u, onReach, \{ hold = true \} = \{\}\)/);
  assert.match(motion, /export function clearStoryGate\(\)/);
  assert.match(motion, /target = passGate\(clamp01\(p\), jumping \|\| keyed \|\| !primed \? 'jump' : 'scroll'\);/, 'keyboard, jumps and the first position are never held');
  assert.match(motion, /let keyed = true;/, 'a move before any wheel, touch or press (scroll restore) is not held');
  assert.match(motion, /jumping = true;[\s\S]*?target = passGate\([^;]*'jump'\);[\s\S]*?jumping = false;/);
});

test('the stylesheet: no overflow hidden on the page, touch-action for the drag surface, nothing hidden without JavaScript', async () => {
  const css = (await read('app/assets/css/home.css')).replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({ selector: m[1].trim(), body: m[2] }));
  for (const { selector, body } of rules) {
    if (/(?:^|,|\s)(?:html|body)(?:\[[^\]]*\])?\s*(?:,|$)/.test(selector)) assert.doesNotMatch(body, /overflow(?:-y)?:\s*hidden/, `"${selector}" hides the page's overflow`);
  }
  assert.ok(rules.some(rule => rule.selector === '.solar-surface' && /touch-action:\s*pan-y pinch-zoom;/.test(rule.body)), 'vertical swipes scroll the page, pinches zoom it');
  assert.ok(rules.some(rule => rule.selector === '.solar.is-dived .solar-surface' && /touch-action:\s*pinch-zoom;/.test(rule.body)), 'not in a dive (but pinches still zoom)');
  assert.ok(rules.some(rule => rule.selector === '.solar.is-placed.is-hatching .solar-link[data-hidden]' && /visibility:\s*hidden/.test(rule.body)), 'no label shows through the hatch, even with keyboard focus');
  for (const { selector, body } of rules) {
    if (!/opacity:\s*0(?:[;\s]|$)|visibility:\s*hidden|display:\s*none/.test(body)) continue;
    for (const part of selector.split(',').map(s => s.trim())) {
      if (!/\.solar/.test(part)) continue;
      assert.ok(/data-hidden|is-placed|is-staged|is-dived|-enter-from|-leave-to/.test(part), `"${part}" hides solar text without a JS-only hook`);
    }
  }
});

test('moon labels keep off the dived planet, and a body under the panel gets no label', () => {
  const view = { width: 1440, height: 900 };
  const planet = { x: 500, y: 450, r: 160 };
  const moon = { key: 'research/poster', id: 'poster', kind: 'moon', body: 'research', x: 700, y: 450, r: 12, depth: 1, visible: true };
  const sizes = new Map([['research/poster', [130, 16]]]);
  const box = placeBodyLabels([{ ...moon, x: 680 }], sizes, { ...view, circles: [planet] }).get('research/poster');
  const cx = Math.max(box.x, Math.min(planet.x, box.x + box.w));
  const cy = Math.max(box.y, Math.min(planet.y, box.y + box.h));
  assert.ok(Math.hypot(cx - planet.x, cy - planet.y) >= planet.r, 'clear of the planet');
  const panel = { x: 650, y: 200, w: 400, h: 500 };
  assert.equal(placeBodyLabels([moon], sizes, { ...view, avoid: [panel] }).size, 0, 'covered by the panel');
  assert.equal(placeBodyLabels([{ ...moon, y: 800 }], sizes, { ...view, bottom: 300 }).size, 0, 'covered by a bottom sheet');
});
