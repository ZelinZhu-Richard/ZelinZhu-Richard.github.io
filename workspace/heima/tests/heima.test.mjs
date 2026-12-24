import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { CUES, HOLD, LENGTH, sparkAt } from '../film.js';
import { PORTRAIT_BELOW } from '../../home/engine/timeline/evaluate.js';
import { fit } from '../loop.js';
import data from '../assets/data.js';
import { HEIMA_FILES } from '../build.mjs';
import { HEIMA_LINE, HEIMA_SAYING, INTRO_GATE, STATIC_LINK, heimaPage, withIntro } from '../page.mjs';

const here = new URL('../', import.meta.url);
const read = file => readFileSync(new URL(file, here), 'utf8');
const HOME = '<!DOCTYPE html><html lang="en"><head><title>x</title></head><body class="a"><div id="__home">app</div></body></html>';

test('the opening goes on once, outside and before the homepage\'s root', () => {
  const html = withIntro(HOME);
  assert.equal(withIntro(html), html, 'a second run changes nothing');
  assert.ok(html.includes('<div id="__home">app</div>'), 'the app\'s markup is untouched');
  assert.ok(html.indexOf('id="heima-gate"') < html.indexOf('</head>'));
  assert.ok(html.indexOf('<div id="heima"') > html.indexOf('<body class="a">') && html.indexOf('<div id="heima"') < html.indexOf('id="__home"'));
  assert.ok(html.includes(HEIMA_SAYING) && html.includes(HEIMA_LINE));
  assert.throws(() => withIntro('<html><body></body></html>'));
});

/** Runs the gate as a browser would; returns whether the opening shows. */
function gate({ search = '', hash = '', seen = false, reduce = false, saveData = false, type = 'navigate', webgl = true, storage = true } = {}) {
  const store = new Map(seen ? [['heima-seen', '1']] : []);
  const dataset = {};
  const window = { WebGL2RenderingContext: webgl ? function gl() {} : undefined, sessionStorage: storage ? { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) } : null };
  // import() needs a module loader in vm: the test replaces it with a promise that never settles
  const source = INTRO_GATE.replace(/import\('[^']+'\)/, 'load()');
  assert.notEqual(source, INTRO_GATE);
  vm.runInNewContext(source, { window, document: { documentElement: { dataset } }, location: { search, hash }, URLSearchParams, navigator: { connection: { saveData } }, matchMedia: () => ({ matches: reduce }), performance: { getEntriesByType: () => [{ type }] }, setTimeout: () => 0, load: () => new Promise(() => {}) });
  return { shows: dataset.heima === 'on', seen: store.get('heima-seen') === '1' };
}

test('the opening plays on the first load of a session, and only when it is welcome', () => {
  assert.deepEqual(gate(), { shows: true, seen: true });
  assert.equal(gate({ search: '?utm=x' }).shows, true);
  for (const no of [{ seen: true }, { reduce: true }, { saveData: true }, { hash: '#work' }, { type: 'back_forward' }, { search: '?intro=0' }, { search: '?at=3' }, { search: '?webgl=0' }, { search: '?nomotion=1' }, { search: '?still' }, { webgl: false }, { storage: false }]) assert.equal(gate(no).shows, false, JSON.stringify(no));
  assert.equal(gate({ search: '?intro=1', seen: true, reduce: true }).shows, true, 'asked for');
});

test('the story is in order and ends clear', () => {
  assert.equal(LENGTH, 12);
  const order = [CUES.drop, CUES.part[0], CUES.far[0], CUES.mid[0], CUES.near[0], CUES.birth[0], CUES.turn[0], CUES.second[0], CUES.seal, HOLD, CUES.flood[0], CUES.clear[0], CUES.clear[1], LENGTH];
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.ok(CUES.first[1] <= CUES.birth[1] && CUES.second[1] < CUES.seal && CUES.flood[1] < CUES.clear[1]);
});

test('the canvas is never larger than the cap, and never empty', () => {
  for (const [w, h, r] of [[390, 844, 3], [1440, 900, 2], [3840, 2160, 2], [0, 0, 1]]) {
    const [x, y] = fit(w, h, r);
    assert.ok(x >= 2 && y >= 2 && x * y <= 2_710_000, `${w}x${h}`);
  }
});

test('every map the film asks for is there, within budget; the data matches the gallop', () => {
  const film = read('film.js');
  const list = /const names = \[([\s\S]*?)\];/.exec(film)[1];
  const names = [...list.matchAll(/'([\w-]+)'/g)].map(m => m[1]);
  assert.ok(names.length >= 14);
  for (const name of names) assert.ok(existsSync(new URL(`assets/${name}.webp`, here)), name);
  const total = readdirSync(new URL('assets/', here)).reduce((sum, f) => sum + statSync(new URL(`assets/${f}`, here)).size, 0);
  assert.ok(total < 800_000, `${total} bytes`);
  assert.equal(data.marks.length, data.frames);
  assert.equal(data.cols * data.rows, data.frames);
  assert.equal(data.words.columns.join(''), HEIMA_SAYING.replace('，', ''));
  for (const file of HEIMA_FILES) assert.ok(existsSync(new URL(file, here)), file);
});

test('the page works without JavaScript and keeps the site\'s way out', () => {
  const html = heimaPage();
  assert.match(html, /<figure class="still"><img src="\/art\/heima\/still\.webp" alt="[^"]{40,}"/);
  assert.match(html, /<div class="stage" data-heima hidden>/);
  for (const part of ['<a class="bar-home" href="/">Richard Zhu</a>', '<a href="/art/">Back to Art</a>', STATIC_LINK, 'data-play', 'data-replay']) assert.ok(html.includes(part), part);
  assert.equal((html.match(/<h1/g) || []).length, 1);
  assert.match(read('page.js'), /prefers-reduced-motion/);
});

test('the necklace\'s light ends on the spark the homepage opens with', () => {
  // The first camera key of each layout holds the spark's place: shift [x, y], in shares of the window from its middle.
  const choreo = readFileSync(new URL('../home/engine/choreo/choreography.mjs', here), 'utf8');
  const [land, port] = [...choreo.matchAll(/\{ u: 0, subject: \[0, 0, 0\][^\n]*shift: \[([\d.]+), ([\d.]+)\]/g)].map(m => [Number(m[1]), Number(m[2])]);
  assert.deepEqual(sparkAt(16 / 9), { x: land[0] * 16 / 9, y: 0.5 + land[1] });
  assert.deepEqual(sparkAt(PORTRAIT_BELOW - 0.01), { x: port[0], y: 0.5 + port[1] });
});
