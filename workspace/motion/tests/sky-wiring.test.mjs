// The page's loader (workspace/motion/motion.js mountSky) and the live sky (workspace/skyfield) agree: the real
// loader mounts the real sky module, in Node, with a stub WebGL 2 context and browser clock (no browser). It checks
// the names and argument shapes the loader uses, that the reading column (a box, <main> cut to the window) and the boxes arrive in the sky as CSS px
// of the window (a full-height column, boxes, y down), the order and limit of the zones, the scrim's class on the
// first frame, mounting once, and that every way of failing leaves the CSS sky: the canvas removed, the sky released.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { mountSky, boot } from '../motion.js';
import { __skyfield } from '../../skyfield/skyfield.js';

const load = () => import('../../skyfield/skyfield.js');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
// Every uniform the shaders declare ("uniform vec4 uHeroPos[HERO_N], uHeroCol[HERO_N];"), as WebGL names them.
const UNIFORMS = [...new Set([__skyfield.VERT, ...[0, 1, 2].map(__skyfield.fragmentSource)].flatMap(source => [...source.matchAll(/uniform\s+\w+\s+([^;]+);/g)]
  .flatMap(m => m[1].split(',').map(part => part.trim().replace(/\[[^\]]*\]$/, '[0]')))))];

// The browser the sky module reads from globalThis: frames every 8ms, idle at once, no reduced motion, DPR 1.
function stubGlobals() {
  const keys = ['requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback', 'matchMedia', 'devicePixelRatio'];
  const saved = Object.fromEntries(keys.map(k => [k, globalThis[k]]));
  Object.assign(globalThis, {
    requestAnimationFrame: f => setTimeout(() => f(performance.now()), 8),
    cancelAnimationFrame: id => clearTimeout(id),
    requestIdleCallback: f => setTimeout(f, 0),
    cancelIdleCallback: id => clearTimeout(id),
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    devicePixelRatio: 1,
  });
  return () => Object.assign(globalThis, saved);
}

// A 1440x900 window: the canvas fixed over it, the reading column at 249 to 1191 (the instrument CSS at 1440px).
function page({ webgl = true, preset = 'research', theme, saveData = false } = {}) {
  const zones = [];
  const gl = {
    VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, LINK_STATUS: 3, ACTIVE_UNIFORMS: 4, TRIANGLES: 5, RENDERER: 6,
    createShader: () => ({}), shaderSource() {}, compileShader() {}, attachShader() {}, deleteShader() {},
    createProgram: () => ({}), linkProgram() {}, useProgram() {}, deleteProgram() {},
    getProgramParameter: (p, k) => (k === 4 ? UNIFORMS.length : true),
    getActiveUniform: (p, i) => ({ name: UNIFORMS[i] }),
    getUniformLocation: (p, name) => ({ name }),
    getShaderInfoLog: () => '', getProgramInfoLog: () => '',
    getExtension: n => (n === 'WEBGL_lose_context' ? { loseContext() {} } : null),
    getParameter: () => 'Stub GPU',
    createVertexArray: () => ({}), bindVertexArray() {}, viewport() {},
    uniform1f() {}, uniform2fv() {}, uniform3fv() {}, uniformMatrix3fv() {},
    uniform4fv: (l, v) => { if (l.name === 'uZone') zones.push([...v]); },
    drawArrays() {},
  };
  const canvas = {
    dataset: { preset }, style: {}, width: 300, height: 150, clientWidth: 1440, clientHeight: 900, removed: false,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1440, height: 900 }),
    getContext: kind => (webgl && kind === 'webgl2' ? gl : null),
    addEventListener() {}, removeEventListener() {},
    remove() { this.removed = true; },
  };
  const box = (left, top, width, height, shown = true) => ({ offsetParent: shown ? {} : null, rect: { left, top, width, height }, getBoundingClientRect() { return { left, top, width, height }; } });
  const main = box(249, 300, 942, 3000);
  const track = box(40, 120, 120, 600); // the page scale, fixed
  const header = box(36, 0, 1368, 64);
  const footer = box(36, 3400, 1368, 200);
  const notes = [box(1220, 300, 200, 180), box(1220, 1400, 200, 180, false)]; // the second hidden (narrower screens)
  const classes = new Set();
  const root = { dataset: theme ? { theme } : {}, classList: { add: c => classes.add(c), remove: c => classes.delete(c), contains: c => classes.has(c) } };
  // A page without an opening or a footer scene: the column runs from <main>'s top, and the whole footer is a box.
  const document = {
    documentElement: root,
    querySelector: s => ({ main, '.page-scale .scale-track': track, '.site-header': header, '.site-footer': footer })[s] || null,
    querySelectorAll: s => ({ '.margin-note': notes })[s] || [],
  };
  const win = { document, navigator: { connection: { saveData } }, WebGL2RenderingContext: function () {} };
  const tickers = new Set();
  const measured = [];
  const view = { y: 0, w: 1440, h: 900, docH: 3600 };
  const pointer = { x: 0.75, y: 0.25, nx: 0.5, ny: -0.5, seen: true };
  const ctx = {
    view, pointer, tickers, request() {},
    onMeasure: fn => measured.push(fn),
    measure: () => measured.forEach(fn => fn()),
    // motion.js docRect: the box in the document's coordinates.
    docRect: el => ({ ...el.rect, top: el.rect.top + view.y }),
  };
  const tick = () => { for (const t of [...tickers]) t(1 / 60); };
  return { win, canvas, ctx, view, tick, tickers, classes, zones };
}
const box = (l, t, r, b, s, h = 900) => [l * s, (h - b) * s, r * s, (h - t) * s];
const NONE = [0, 0, -1, -1];

test('the loader mounts the sky with its options and feeds it scroll, pointer and zones in the shapes it reads', async () => {
  const restore = stubGlobals();
  try {
    const p = page();
    const sky = await mountSky(p.win, p.canvas, p.ctx, load);
    assert.ok(sky, 'mounted');
    const s0 = sky.stats();
    assert.deepEqual([s0.preset, s0.seed], ['research', 11], "the page's preset, with its own seed");
    // Spy on what the loader sends (it calls the methods by name on every tick).
    const sent = [];
    for (const name of ['setScroll', 'setPointer', 'setQuietZones']) {
      const real = sky[name];
      sky[name] = (...args) => { sent.push([name, args]); return real(...args); };
    }
    p.tick();
    assert.deepEqual(sent.map(([name]) => name), ['setScroll', 'setPointer', 'setQuietZones']);
    assert.deepEqual(sent[0][1], [0], 'the top of the page');
    assert.deepEqual(sent[1][1], [0.5, -0.5], 'the pointer, -1 to 1 from the centre, y down');
    // The column first (a box: <main> from its top to its end, cut to the window), then the page scale, the header (the
    // footer and the hidden note are not on screen), a note.
    assert.deepEqual(sent[2][1][0], [{ x: 249, y: 300, width: 942, height: 600 }, { x: 40, y: 120, width: 120, height: 600 }, { x: 36, y: 0, width: 1368, height: 64 }, { x: 1220, y: 300, width: 200, height: 180 }]);
    // Until the first frame the CSS sky shows: the canvas is transparent and the scrims and margin stars stay as they are.
    assert.equal(p.canvas.style.opacity, '0');
    assert.ok(!p.classes.has('sky-live'));
    assert.equal(await sky.ready, true);
    await wait(0);
    assert.ok(p.classes.has('sky-live'), 'the scrim goes on with the first frame');
    assert.equal(p.canvas.dataset.skyfield, 'ready');
    assert.equal(p.canvas.style.opacity, '1', 'the sky fades itself in');
    await wait(80);
    const s = sky.stats().scale;
    // In the sky: buffer px, y up. Every zone is a box where it is in the window.
    const last = p.zones.at(-1);
    const expected = [box(249, 300, 1191, 900, s), box(40, 120, 160, 720, s), box(36, 0, 1404, 64, s), box(1220, 300, 1420, 480, s), NONE, NONE].flat();
    last.forEach((v, i) => assert.ok(Math.abs(v - expected[i]) < 1e-6, `zone value ${i}: ${v} vs ${expected[i]}`));
    // At the bottom of the page: the header has gone above the window, the column ends with <main> (so nothing below it
    // is dimmed), and the footer has come in, cut to the window.
    p.view.y = 2700;
    sent.length = 0;
    p.tick();
    assert.deepEqual(sent[0][1], [1]);
    assert.deepEqual(sent[2][1][0], [{ x: 249, y: 0, width: 942, height: 600 }, { x: 40, y: 120, width: 120, height: 600 }, { x: 36, y: 700, width: 1368, height: 200 }]);
    // Nothing changed: the zones are not sent again.
    sent.length = 0;
    p.tick();
    assert.deepEqual(sent.map(([name]) => name), ['setScroll', 'setPointer']);
    // Mounted once: a second call on the same canvas does nothing.
    assert.equal(await mountSky(p.win, p.canvas, p.ctx, load), null);
    sky.dispose();
  } finally {
    restore();
  }
});

test('every way the sky cannot run leaves the CSS sky: the canvas goes, the sky is released, the loader stops', async () => {
  const restore = stubGlobals();
  try {
    // No WebGL 2 context after all: the module mounts, its first frame never comes.
    const p = page({ webgl: false });
    const sky = await mountSky(p.win, p.canvas, p.ctx, load);
    assert.equal(await sky.ready, false);
    await wait(0);
    assert.ok(p.canvas.removed, 'canvas removed');
    assert.ok(!p.classes.has('sky-live'), 'no scrim');
    assert.equal(sky.stats().status, 'disposed', 'released');
    p.tick();
    assert.equal(p.tickers.size, 0, 'the loader stops feeding it');
    // A preset the sky does not know, a module that fails to load, saving data, chart paper, no WebGL 2 at all.
    const cases = [
      [page({ preset: 'nope' }), load],
      [page(), () => Promise.reject(new Error('offline'))],
      [page({ saveData: true }), load],
      [page({ theme: 'paper' }), load],
    ];
    const none = page();
    delete none.win.WebGL2RenderingContext;
    cases.push([none, load]);
    for (const [q, loader] of cases) {
      let loaded = false;
      await mountSky(q.win, q.canvas, q.ctx, () => { loaded = true; return loader(); });
      assert.ok(q.canvas.removed, 'canvas removed');
      assert.ok(!q.classes.has('sky-live'));
      assert.equal(q.tickers.size, 0, 'nothing fed');
      if (q.win.navigator.connection.saveData || q.win.document.documentElement.dataset.theme || !('WebGL2RenderingContext' in q.win)) assert.equal(loaded, false, 'the module is not even fetched');
    }
  } finally {
    restore();
  }
});

test('the canvas sits behind the page, never takes the pointer, and is transparent until the sky draws', async () => {
  const css = await readFile(new URL('../../../public/portfolio.css', import.meta.url), 'utf8');
  // A rule that starts its own line (portfolio.css writes one rule per line).
  const rule = selector => css.match(new RegExp(`^${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\{([^}]*)\\}`, 'm'))?.[1] || '';
  const sky = rule('.skyfield');
  for (const part of ['position:fixed', 'inset:0', 'z-index:-1', 'pointer-events:none', 'opacity:0']) assert.ok(sky.includes(part), `.skyfield: ${part}`);
  // z-index:-1 inside the body's own stacking context: above the page's background, under all of its content.
  assert.match(rule('html[data-look="instrument"] body'), /isolation:isolate/);
  // The static margin stars and the scrims change only with html.sky-live, which the loader sets on the first frame.
  assert.match(css, /html\.sky-live \.sky-sides\{opacity:0\}/);
});

test('motion boots once per page: not again on a page it has already started (another copy of the module)', () => {
  const touched = [];
  const documentElement = { dataset: { look: 'instrument' }, classList: { add: c => touched.push(c), remove() {}, contains: c => c === 'motion-ready' } };
  boot({ document: { documentElement }, matchMedia: () => ({ matches: false, addEventListener() {} }) });
  assert.deepEqual(touched, []);
});

test('a page whose motion is off holds the sky still and feeds it no scroll or pointer; a visitor\'s pause holds it too', async () => {
  const restore = stubGlobals();
  try {
    // The script came after the head's guard (still): the sky is held from the start and only its zones are sent.
    const p = page();
    let live = null;
    const sky = await mountSky(p.win, p.canvas, { ...p.ctx, still: () => true, onLive: s => { live = s; } }, load);
    assert.equal(sky.stats().held, true, 'held still');
    const sent = [];
    for (const name of ['setScroll', 'setPointer', 'setQuietZones']) {
      const real = sky[name];
      sky[name] = (...args) => { sent.push(name); return real(...args); };
    }
    p.tick();
    assert.deepEqual(sent, ['setQuietZones'], 'no scroll or pointer');
    assert.equal(await sky.ready, true);
    await wait(0);
    assert.equal(live, sky, 'told when its first frame is up');
    sky.dispose();
    // The visitor paused the sky on an earlier page (held): it starts held, and follows the scroll for later.
    const q = page();
    const paused = await mountSky(q.win, q.canvas, { ...q.ctx, held: () => true }, load);
    assert.equal(paused.stats().held, true);
    paused.dispose();
  } finally {
    restore();
  }
});

test('the pause button: only where something drifts, pressed state and the bubbles told, the choice kept', async () => {
  const source = await readFile(new URL('../motion.js', import.meta.url), 'utf8');
  assert.match(source, /toggle\.setAttribute\('aria-pressed', String\(held\)\)/);
  assert.match(source, /root\.classList\.toggle\('motion-held', held\)/);
  assert.match(source, /doc\.dispatchEvent\(new win\.CustomEvent\('motion-held'/);
  assert.match(source, /win\.localStorage\?\.setItem\(HELD_KEY, held \? '1' : '0'\)/);
  assert.match(source, /if \(still\(\) \|\| sky\.stats\?\.\(\)\.reducedMotion\) return;/, 'no button for a sky that does not drift');
  assert.match(source, /const offerPause = \(\) => \{\n    if \(reduce\.matches\) return;/, 'none under reduced motion');
  const bubbles = await readFile(new URL('../../tag-bubbles/bubbles.js', import.meta.url), 'utf8');
  assert.match(bubbles, /classList\.contains\('motion-held'\)/);
  assert.match(bubbles, /addEventListener\('motion-held'/);
});
