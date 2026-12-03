// The static page (/static/, workspace/static) and the way to it from every inner page (frame()'s corner link).
// The page: light (one HTML file, one stylesheet, one inline switch, one deferred module, one painting), whole without
// JavaScript, its words the site's own, its text at 7:1 over any painting, and a different painting on each load. The
// painting's drawing and life (life.js): the head's decision, the scene contract, the engine's pure parts, and the
// engine itself run on a recording canvas. The corner: one real link on every page of the instrument look, none on
// the unlisted pages, always on screen and out of the way. The tests that read the art itself fail until the painters
// deliver it (workspace/static/art/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { mkdtemp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import {
  staticPage, pickScene, switchScript, STATIC_SCENES, SCENE_KEYS, DEFAULT_SCENE, STORAGE_KEY, PHONE, WIDE, PARAGRAPHS, SECTION_LINKS,
  CONTACT_LINKS, FULL_SITE, artFiles, lifeMode, LIFE_SCRIPT, LIFE_STORE, LIFE_WAIT, LIFE_BUTTONS,
} from '../workspace/static/page.mjs';
import {
  buildStatic, checkArt, checkLife, sceneProblems, STATIC_ART, LIFE_ART, LIFE_BUDGET, LIFE_LIMIT, FORMS, ENTRY_MARGIN, ART_DIR, webpSize, webpInfo,
} from '../workspace/static/build.mjs';
import {
  cover, toWindow, toPicture, rng, hash, makeActor, stepActor, poseOf, stillPoses, stageAreas, sketchDabs, makeLight, lightLevel, TIMING,
  OPENING, stageWindow, boot, SWEEPS, UNDER,
} from '../workspace/static/life.js';
import { pages, STATIC_SWITCH, STATIC_LINK_LABEL } from '../site/pages.mjs';
import { ABOUT, EXPERIENCE, LINKS } from '../site/content.mjs';
import { PARTS } from '../workspace/stones/parts.mjs';
import { indexItem, isUnlisted } from '../workspace/palette/index.mjs';
import { cardFor } from '../workspace/og/cards.mjs';
import { renderStars } from '../workspace/github-stars/build.mjs';
import { renderFlash } from '../workspace/flash/build.mjs';
import { renderPaperPiano } from '../workspace/ppiano/build.mjs';
import { renderGym } from '../workspace/gym/build.mjs';
import { renderDomainExpansion } from '../workspace/domainexp/build.mjs';
import { renderPage as renderDaily } from '../workspace/daily/build.mjs';
import { CORNER_GROUP } from '../workspace/motion/motion.js';

const repo = path => fileURLToPath(new URL(`../${path}`, import.meta.url));
const html = staticPage();
const css = readFileSync(repo('workspace/static/static.css'), 'utf8');
const life = readFileSync(repo('workspace/static/life.js'), 'utf8');
const portfolio = readFileSync(repo('public/portfolio.css'), 'utf8');
const head = html.slice(0, html.indexOf('</head>'));
const textOf = fragment => fragment.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
const plain = parts => parts.map(part => (typeof part === 'string' ? part : part.text)).join('');
const SITE = 'https://zelinzhu-richard.github.io';

// ---- Which painting ----

test('pickScene: the other painting than last time; on a first visit (or a key it does not know) either, at random', () => {
  assert.deepEqual([...SCENE_KEYS], STATIC_SCENES.map(s => s.key));
  assert.deepEqual([...SCENE_KEYS], ['shanghai', 'aurora']);
  assert.equal(DEFAULT_SCENE, 'shanghai', 'the HTML ships with Shanghai');
  assert.equal(pickScene('shanghai'), 'aurora');
  assert.equal(pickScene('aurora'), 'shanghai');
  for (const last of [null, undefined, '', 'nonsense', 'SHANGHAI']) assert.ok(SCENE_KEYS.includes(pickScene(last)), String(last));
  assert.equal(pickScene(null, () => 0), 'shanghai');
  assert.equal(pickScene(null, () => 0.4999), 'shanghai');
  assert.equal(pickScene(null, () => 0.5), 'aurora');
  assert.equal(pickScene(null, () => 0.9999), 'aurora');
  assert.equal(pickScene(null, () => 1), 'aurora', 'never past the end, even if random() returns 1');
  // Both come up on first visits.
  const seen = new Set(Array.from({ length: 200 }, () => pickScene(null)));
  assert.deepEqual([...seen].sort(), ['aurora', 'shanghai']);
  // Its source runs on its own in the page (no closure): its list is the page's.
  assert.match(String(pickScene), /var keys = \['shanghai', 'aurora'\];/);
});

// Runs the head's inline script as shipped, in a sandbox with a fake document, storage and history (the tab's own
// history entry: a reload keeps its state), and a fake matchMedia and timer. Returns the scene, the life's mode, the
// preloads, what is added once the document is parsed, and the timers set.
function load(storage, random = Math.random, history = undefined, { reduced = false, modules = true, media = true } = {}) {
  const script = /<script>([\s\S]*?)<\/script>/.exec(head)[1];
  const attrs = {};
  const links = [];
  const added = [];
  const ready = [];
  const math = Object.create(Math);
  math.random = random;
  const templates = Object.fromEntries(SCENE_KEYS.filter(k => k !== DEFAULT_SCENE).map(k => [`scene-${k}`, { content: { cloneNode: deep => ({ deep, key: k }) } }]));
  const timers = [];
  const document = {
    documentElement: { setAttribute: (k, v) => { attrs[k] = v; }, getAttribute: k => attrs[k] ?? null },
    head: { appendChild: node => links.push(node) },
    body: { appendChild: node => added.push(node) },
    createElement: tag => (tag === 'script' && modules ? { tag, noModule: false } : { tag }),
    getElementById: id => templates[id] || null,
    addEventListener: (type, fn) => { if (type === 'DOMContentLoaded') ready.push(fn); },
  };
  const context = { document, localStorage: storage, Math: math, setTimeout: (fn, ms) => timers.push([fn, ms]) };
  if (media) context.matchMedia = query => ({ matches: query === '(prefers-reduced-motion: reduce)' && reduced });
  if (history !== undefined) context.history = history;
  vm.runInNewContext(script, context);
  for (const fn of ready) fn();
  return { scene: attrs['data-scene'], life: () => attrs['data-life'], take: v => { attrs['data-life'] = v; }, links, added, timers };
}
const memory = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), map: m }; };
// One tab's history entry: replaceState keeps the state, as a reload does.
const tab = () => { const h = { state: null, replaceState(state) { h.state = state; } }; return h; };

test('the switch, as shipped in the head: a different painting on every load, kept in storage, and only that one preloaded', () => {
  assert.ok(head.indexOf('<script>') < head.indexOf('<link rel="stylesheet"'), 'it runs before the stylesheet, so before the first paint');
  assert.ok(head.includes(switchScript()));
  const storage = memory();
  const first = load(storage, () => 0.7);
  assert.equal(first.scene, 'aurora', 'a first visit: at random');
  assert.equal(storage.map.get(STORAGE_KEY), 'aurora');
  const shown = [first.scene, ...Array.from({ length: 5 }, () => load(storage).scene)];
  assert.deepEqual(shown, ['aurora', 'shanghai', 'aurora', 'shanghai', 'aurora', 'shanghai'], 'it switches on every refresh');
  // The chosen painting is preloaded in its two sizes, each for its own windows (by shape), and nothing else.
  const { scene, links } = load(storage);
  assert.equal(links.length, 2);
  assert.deepEqual(links.map(l => [l.rel, l.as, l.href, l.media]), [
    ['preload', 'image', artFiles(scene).desktop.src, WIDE],
    ['preload', 'image', artFiles(scene).phone.src, PHONE],
  ]);
  assert.equal(PHONE, '(max-width: 699px), (max-aspect-ratio: 4/5)', 'tall windows (a phone, a tablet held upright) get the tall file');
  assert.equal(WIDE, '(min-width: 700px) and (min-aspect-ratio: 4001/5000)', 'and every other window the wide one, never both');
  // The default painting is live markup; the other one is added from its template only when it is chosen.
  assert.deepEqual(load(memory(), () => 0.1).added, []);
  assert.deepEqual(load(memory(), () => 0.9).added, [{ deep: true, key: 'aurora' }]);
  // Storage that is missing or refuses (a private window, blocked site data) still gives a painting, and no error...
  const refusing = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  assert.equal(load(refusing, () => 0.1).scene, 'shanghai');
  assert.equal(load(refusing, () => 0.9).scene, 'aurora');
  assert.ok(SCENE_KEYS.includes(load(undefined).scene), 'no localStorage at all');
  const stale = memory();
  stale.setItem(STORAGE_KEY, 'old-key');
  assert.ok(SCENE_KEYS.includes(load(stale).scene));
  // ...and a reload still switches it: the tab's history entry keeps the last one, with storage refusing or missing.
  for (const store of [refusing, undefined, null]) {
    const h = tab();
    const reloads = Array.from({ length: 6 }, (_, i) => load(store, () => 0.2, h).scene);
    assert.deepEqual(reloads, ['shanghai', 'aurora', 'shanghai', 'aurora', 'shanghai', 'aurora'], `storage ${store === refusing ? 'refusing' : String(store)}`);
  }
  // History that refuses is no error either.
  assert.ok(SCENE_KEYS.includes(load(memory(), Math.random, { get state() { throw new Error('denied'); }, replaceState() { throw new Error('denied'); } }).scene));
});

test('the head decides the drawing before the first paint: the drawing, the life without it, or the still painting', () => {
  // The visitor's choice wins; without one, reduced motion gets the still painting and everyone else the drawing.
  assert.deepEqual([[null, false], [null, true], ['still', false], ['still', true], ['play', false], ['play', true], ['nonsense', false]].map(([s, r]) => lifeMode(s, r)),
    ['opening', 'still', 'still', 'still', 'opening', 'live', 'opening']);
  assert.match(String(lifeMode), /^function lifeMode\(stored, reduced\) \{/, 'its source runs inline as it is (no closure)');
  assert.equal(LIFE_STORE, 'static-life');
  assert.ok(life.includes(`const STORE = '${LIFE_STORE}';`), 'life.js keeps the choice under the same key');
  const stored = value => { const m = memory(); if (value) m.setItem(LIFE_STORE, value); return m; };
  // The drawing: the painting is held back (static.css) while the head waits for life.js, at most LIFE_WAIT.
  const first = load(stored(null));
  assert.equal(first.life(), 'opening');
  assert.equal(first.timers.length, 1);
  assert.equal(first.timers[0][1], LIFE_WAIT);
  assert.equal(LIFE_WAIT, 6000);
  first.timers[0][0]();
  assert.equal(first.life(), 'late', 'life.js did not take over in time: the painting shows as it is');
  // Once life.js has taken over (it sets "drawing"), the head's timer leaves it alone.
  const taken = load(stored(null));
  taken.take('drawing');
  taken.timers[0][0]();
  assert.equal(taken.life(), 'drawing');
  assert.equal(load(stored('still')).life(), 'still');
  assert.equal(load(stored(null), Math.random, undefined, { reduced: true }).life(), 'still');
  assert.equal(load(stored('play'), Math.random, undefined, { reduced: true }).life(), 'live');
  assert.equal(load(stored('play')).life(), 'opening');
  for (const run of [load(stored('still')), load(stored(null), Math.random, undefined, { reduced: true })]) assert.equal(run.timers.length, 0, 'nothing to wait for');
  // A browser without modules never runs life.js: it is not asked to wait. Storage or matchMedia that is missing or
  // refuses is no error.
  assert.equal(load(stored(null), Math.random, undefined, { modules: false }).life(), 'live');
  assert.equal(load({ getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } }).life(), 'opening');
  assert.equal(load(undefined, Math.random, undefined, { media: false }).life(), 'opening');
});

// ---- The page ----

test('the page is light: one small HTML file, one stylesheet, the inline switch and one deferred module, nothing from another host', () => {
  assert.ok(Buffer.byteLength(html) < 14 * 1024, `${Buffer.byteLength(html)} bytes`);
  assert.match(html, /^<!doctype html>\n<html lang="en" data-scene="shanghai">\n<head>\n<meta charset="UTF-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">/);
  // Two scripts: the inline switch (first, before the stylesheet) and life.js, a module, so deferred, after it.
  const scripts = [...html.matchAll(/<script\b[^>]*>/g)].map(m => m[0]);
  assert.deepEqual(scripts, ['<script>', `<script type="module" src="${LIFE_SCRIPT}">`]);
  assert.equal(LIFE_SCRIPT, '/static/life.js');
  assert.ok(head.endsWith(`<link rel="stylesheet" href="/static/static.css">\n<script type="module" src="/static/life.js"></script>\n`));
  assert.doesNotMatch(html, /<iframe|<video|<audio|<svg|@font-face|\.woff|data-look=|data-reveal|skyfield|ascii-sharks|\/portfolio\.(?:css|js)|palette/i);
  assert.deepEqual([...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(m => m[1]), ['/static/static.css']);
  // One canvas per painting, for life.js, hidden from assistive technology (the alt text says what it shows).
  assert.equal((html.match(/<canvas aria-hidden="true"><\/canvas>/g) || []).length, STATIC_SCENES.length);
  assert.equal((html.match(/<canvas\b/g) || []).length, STATIC_SCENES.length);
  // What the page loads is all on this site; the only other hosts it names are where the contact links go.
  for (const m of html.matchAll(/\s(?:src|srcset)="([^"]+)"/g)) assert.match(m[1], /^\/(?!\/)/, m[1]);
  const elsewhere = [...html.matchAll(/href="(https?:[^"]+)"/g)].map(m => m[1]).filter(href => !href.startsWith(SITE));
  assert.deepEqual(elsewhere, [LINKS.github, LINKS.linkedin, LINKS.x]);
  assert.doesNotMatch(css, /url\(|@import|@font-face/, 'the stylesheet fetches nothing');
  assert.ok(statSync(repo('workspace/static/static.css')).size < 10 * 1024, 'the stylesheet is small');
  // life.js: one small file, no import, no other host, and the only requests it makes are for this scene's own art
  // (its JSON by fetch, its pictures as images), all under /static/art/.
  assert.ok(Buffer.byteLength(life) < LIFE_LIMIT, `life.js is ${Buffer.byteLength(life)} bytes`);
  assert.equal(LIFE_LIMIT, 32 * 1024);
  const code = life.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.doesNotMatch(code, /^\s*import\b|\bimport\(|https?:|["'`]\/\/|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts|Worker\(/m);
  assert.ok(code.includes("const ART = '/static/art/';"));
  assert.deepEqual([...code.matchAll(/\bfetch\(([^)]*)\)/g)].map(m => m[1]), ["ART + key + '.json'"]);
  assert.deepEqual([...code.matchAll(/\.src = ([^;]+);/g)].map(m => m[1]), ['ART + src']);
  // Metadata like every public page: canonical and og tags at the production address, no noindex.
  assert.ok(html.includes(`<link rel="canonical" href="${SITE}/static/">`));
  assert.ok(html.includes(`<meta property="og:url" content="${SITE}/static/">`));
  assert.ok(html.includes('<title>Richard Zhu</title>') && html.includes('<meta property="og:title" content="Richard Zhu">'));
  assert.ok(html.includes(`<meta property="og:image" content="${SITE}/richard.jpg">`), 'workspace/og swaps the portrait for the page\'s card');
  assert.doesNotMatch(html, /noindex/);
});

test('whole without JavaScript: the HTML names Shanghai, which static.css shows, and the other painting stays hidden', () => {
  assert.match(html, /<html lang="en" data-scene="shanghai">/);
  // static.css shows a painting and its caption only for the key on <html>; everything else is display:none.
  assert.match(css, /\.scene\{display:none;position:fixed;inset:0;z-index:0;/);
  assert.ok(css.includes('html[data-scene="shanghai"] .scene--shanghai,html[data-scene="aurora"] .scene--aurora{display:block}'));
  assert.ok(css.includes('.caption span{display:none}'));
  assert.ok(css.includes('html[data-scene="shanghai"] .caption--shanghai,html[data-scene="aurora"] .caption--aurora{display:inline}'));
  for (const { key, caption } of STATIC_SCENES) assert.ok(html.includes(`<span class="caption--${key}">${caption}</span>`), key);
  assert.ok(html.includes('<p class="caption" aria-hidden="true">'), 'the caption repeats what the alt text says');
  // Nothing in the body is hidden by markup.
  assert.doesNotMatch(html.slice(html.indexOf('<body>')), /\shidden[\s>=]|style="/);
  // The life is only ever added: its canvas and its buttons are not displayed until life.js shows them, and the
  // painting is held back only while the head (that is, JavaScript) waits for the drawing.
  assert.ok(css.includes('.scene canvas{display:none;position:absolute;inset:0;width:100%;height:100%}'));
  assert.ok(css.includes('.scene canvas.on{display:block}'));
  assert.ok(css.includes('.life-controls{display:none;') && css.includes('html.life .life-controls{display:flex}'));
  assert.deepEqual([...css.matchAll(/([^{}]*)\{[^}]*visibility:hidden[^}]*\}/g)].map(m => m[1].trim()), ['html[data-life="opening"] .scene img']);
  assert.ok(css.includes('html[data-life="opening"] .scene{background:#12112a}'), 'its ground, the drawing\'s first frame');
  assert.doesNotMatch(html, /data-life="|class="(?:life|on)"/, 'none of it is in the HTML');
});

test('two paintings, one fetched: the default live and lazy, the other in a template; the phone file for tall windows, sizes declared, alt text that describes it', () => {
  const figure = /<figure class="scene scene--(\w+)">\n<picture>\n<source media="([^"]+)" srcset="([^"]+)" width="(\d+)" height="(\d+)">\n<img src="([^"]+)" alt="([^"]+)" width="(\d+)" height="(\d+)" loading="lazy" decoding="async" fetchpriority="high">\n<\/picture>\n<canvas aria-hidden="true"><\/canvas>\n<\/figure>/g;
  const figures = [...html.matchAll(figure)];
  assert.deepEqual(figures.map(m => m[1]), ['shanghai', 'aurora']);
  for (const [, key, media, phone, pw, ph, desktop, alt, dw, dh] of figures) {
    assert.equal(media, PHONE);
    assert.deepEqual([phone, +pw, +ph], [`/static/art/${key}-phone.webp`, 1080, 1920]);
    assert.deepEqual([desktop, +dw, +dh], [`/static/art/${key}-desktop.webp`, 2400, 1500]);
    assert.ok(alt.startsWith('A painting of') && alt.length > 60, `${key}: the alt text says what is painted`);
  }
  // Only the default is live markup (without JavaScript only it is downloaded); the other waits in an inert template.
  const body = html.slice(html.indexOf('<body>'));
  const live = body.replace(/<template\b[\s\S]*?<\/template>/g, '');
  assert.deepEqual([...live.matchAll(figure)].map(m => m[1]), [DEFAULT_SCENE]);
  assert.deepEqual([...body.matchAll(/<template id="scene-(\w+)"><figure class="scene scene--(\w+)">/g)].map(m => [m[1], m[2]]), [['aurora', 'aurora']]);
  assert.equal((html.match(/<img\b/g) || []).length, 2);
  assert.match(STATIC_SCENES[0].alt, /Shanghai.*Huangpu.*Oriental Pearl Tower.*Lujiazui.*Bund.*clock tower.*domed bank.*water.*boats.*promenade.*cat/);
  assert.match(STATIC_SCENES[1].alt, /northern lights.*sea ice.*polar bear and her two cubs.*open water.*seal/);
  // After the column in the markup (read after the words), behind it on screen, covering the window from its bottom
  // right. life.js maps the picture onto its canvas the same way (cover() below), under the same wash (the canvas
  // comes before .scene::after).
  assert.ok(html.indexOf('</main>') < html.indexOf('<figure'));
  assert.ok(css.includes('.scene img{display:block;width:100%;height:100%;object-fit:cover;object-position:100% 100%}'));
  assert.match(css, /main\{position:relative;z-index:1;/);
  // A tall window from 700px keeps the wide type, with room below the column to scroll the words off the painting.
  assert.match(css, /@media\(min-width:700px\) and \(max-aspect-ratio:4\/5\)\{\n  :root\{--foot:48vh\}\n\}/);
});

test('the column: the name, three paragraphs, the seven sections in lower case, the four ways to reach me, the way back', () => {
  const main = html.slice(html.indexOf('<main>'), html.indexOf('</main>'));
  assert.equal((main.match(/<h1>Richard Zhu<\/h1>/g) || []).length, 1);
  assert.equal((html.match(/<h1\b/g) || []).length, 1);
  assert.equal((main.match(/<p>/g) || []).length, 3, 'three paragraphs');
  const rows = [...main.matchAll(/<nav class="row" aria-label="(\w+)"><ul>([\s\S]*?)<\/ul><\/nav>/g)].map(([, label, list]) => [label, [...list.matchAll(/<li><a href="([^"]+)">([^<]+)<\/a><\/li>/g)].map(m => [m[1], m[2]])]);
  assert.deepEqual(rows, [
    ['Sections', PARTS.map(p => [p.href, p.title.toLowerCase()])],
    ['Contact', [[`mailto:${LINKS.email}`, 'email'], [LINKS.github, 'GitHub'], [LINKS.linkedin, 'LinkedIn'], [LINKS.x, 'X']]],
  ]);
  assert.deepEqual(SECTION_LINKS.map(l => l.text), ['about', 'projects', 'research', 'art', 'fun', 'blog', 'daily']);
  assert.deepEqual(CONTACT_LINKS.map(l => l.href), [`mailto:${LINKS.email}`, LINKS.github, LINKS.linkedin, LINKS.x], 'only destinations the site already uses');
  assert.ok(main.includes('<p class="switch"><a href="/">Switch to full site</a></p>'));
  // Then the corner: the life's two buttons beside the painting's name. Real buttons (reachable by keyboard, after the
  // words), named by what they do.
  assert.ok(main.endsWith('<div class="corner"><p class="life-controls"><button type="button" data-do="replay">Replay drawing</button><button type="button" data-do="toggle">Still picture</button></p><p class="caption" aria-hidden="true"><span class="caption--shanghai">Shanghai, the Bund</span><span class="caption--aurora">Northern lights</span></p></div>\n'));
  assert.deepEqual(LIFE_BUTTONS.map(b => [b.action, b.text]), [['replay', 'Replay drawing'], ['toggle', 'Still picture']]);
  assert.ok(life.includes("want === 'still' ? 'Play animation' : 'Still picture'"), 'the second button says what it would do');
  assert.deepEqual(FULL_SITE, { href: '/', text: 'Switch to full site' });
  assert.ok(!html.includes(STATIC_LINK_LABEL) && !html.includes('href="/static/"'), 'it never links to itself');
  // A few phrases are bold links to their pages (main p a is 600), each to a page or chapter that exists.
  const inline = [...main.matchAll(/<p>[\s\S]*?<\/p>/g)].flatMap(m => [...m[0].matchAll(/<a href="([^"]+)">([^<]+)<\/a>/g)].map(a => [a[1], a[2]]));
  assert.deepEqual(inline, [['/research/', 'machine learning research'], ['/projects/#apex-analysis', 'Apex Analysis'], ['/projects/#nexus-tensor-alpha', 'Al9ha'], [`mailto:${LINKS.email}`, 'Email me']]);
  const projects = pages().get('projects/index.html');
  for (const id of ['apex-analysis', 'nexus-tensor-alpha']) assert.ok(projects.includes(`<section id="${id}" class="chapter`), id);
  assert.match(css, /main p a\{font-weight:600\}/);
});

test('every sentence is the site\'s own: About, Experience and the footer; ZeroMind in its one sentence, Al9ha in the past', () => {
  const about = pages().get('about/index.html');
  const lede = textOf(/<p class="lede"[^>]*>([\s\S]*?)<\/p>/.exec(about)[1]);
  const footerCall = /<p class="footer-call"[^>]*>([\s\S]*?)<\/p>/.exec(about)[1].replace(/<[^>]+>/g, '');
  const role = org => EXPERIENCE.find(x => x.org.startsWith(org));
  const text = PARAGRAPHS.map(plain).join(' ');
  // Each sentence, and the source line that backs it.
  const SOURCES = [
    ['I’m a high school senior.', () => lede.startsWith('High school senior.')],
    ['I work on computer science and economics, and do machine learning research at UNC PRIMES, where I build and train deep learning models on brain imaging data.',
      () => lede.includes('I work on computer science and economics, and do machine learning research at UNC PRIMES.') && role('UNC PRIMES').desc.includes('I build and train deep learning models on brain imaging data.')],
    [ABOUT.paragraphs[0], () => ABOUT.paragraphs[0] === 'Most of my time goes into AI: machine learning research, my startup ZeroMind, and small experiments that end up on this site.'],
    [role('ZeroMind').desc, () => true],
    ['I am also the lead developer of Apex Analysis, an open-source stock analysis app.', () => role('MeridianAlgo').desc.startsWith('Lead developer of Apex Analysis, an open-source stock analysis app') && /now$/.test(role('MeridianAlgo').when)],
    ['I built Al9ha, a quant research system.', () => role('Al9ha').desc.startsWith('Built a quant research system') && !/now$/.test(role('Al9ha').when)],
    ['It only ever paper traded.', () => role('Al9ha').desc.includes('It only ever paper traded.')],
    [ABOUT.paragraphs[3], () => true],
    ['Questions, or want to build something?', () => footerCall.startsWith('Questions, or want to build something?')],
    ['Email me.', () => footerCall.endsWith('Email me.')],
  ];
  let rest = text;
  for (const [sentence, backed] of SOURCES) {
    assert.ok(rest.includes(sentence), `the page says: ${sentence}`);
    assert.ok(backed(), `a source backs: ${sentence}`);
    rest = rest.replace(sentence, '');
  }
  assert.equal(rest.replace(/\s+/g, ''), '', `every sentence has a source; unbacked: ${rest.trim()}`);
  // ZeroMind is named only in the About page's sentence and described only by its own; Al9ha never in the present
  // tense; no numbers of our own.
  assert.equal((text.match(/ZeroMind is\b/g) || []).length, 1);
  assert.equal((text.match(/ZeroMind/g) || []).length, 2);
  assert.doesNotMatch(text, /founded|Before ZeroMind/);
  assert.doesNotMatch(text, /Al9ha (?:is|runs|trades|has)\b/);
  assert.deepEqual(text.match(/\S*\d\S*/g), ['Al9ha,', '3am'], 'no metrics, dates or awards');
  assert.doesNotMatch(text, /neuroscience/i);
});

// ---- Contrast: the text over any painting ----

// The wash and the night behind the column, read from static.css: for wide windows and (under 700px) phones.
function cssBlock(text, head) {
  const at = text.indexOf(`${head}{`);
  assert.ok(at >= 0, `static.css has ${head}{`);
  let depth = 0;
  for (let i = at + head.length; i < text.length; i += 1) {
    if (text[i] === '{') depth += 1;
    else if (text[i] === '}' && --depth === 0) return text.slice(at + head.length + 1, i);
  }
  throw new Error(`${head} is not closed`);
}
const declared = (body, name) => new RegExp(`(?:^|[;{\\s])${name}:([^;}]+)`).exec(body)?.[1].trim();
const splitTop = value => { const out = ['']; let depth = 0; for (const ch of value) { depth += ch === '(' ? 1 : ch === ')' ? -1 : 0; if (ch === ',' && !depth) out.push(''); else out[out.length - 1] += ch; } return out.map(s => s.trim()).filter(Boolean); };
const NIGHT = [12, 11, 25];
function washLayers(background) {
  return splitTop(background).map(layer => {
    const m = /^linear-gradient\((90|180)deg,([\s\S]*)\)$/.exec(layer);
    assert.ok(m, `the wash is linear gradients across or down the window: ${layer}`);
    return { axis: m[1] === '90' ? 'x' : 'y', stops: splitTop(m[2]).map(stop => {
      const s = /^rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)\s+(.+)$/.exec(stop);
      assert.ok(s && [+s[1], +s[2], +s[3]].join() === NIGHT.join(), `a wash stop is the night: ${stop}`);
      return { alpha: +s[4], at: s[5] };
    }) };
  });
}
// A length from static.css in px: sums of px, rem, vw, vh, % (of extent) and var(--side), in calc() or not.
const length = (expr, { vw, vh, side, extent }) => {
  const text = expr.replace(/var\(--side\)/g, ` ${side} `).replace(/calc|\(|\)/g, ' ');
  let total = 0;
  for (const [, sign, n, unit] of text.matchAll(/([+-]?)\s*([\d.]+)(px|rem|vw|vh|%)?/g)) total += (sign === '-' ? -1 : 1) * +n * { px: 1, rem: 16, vw: vw / 100, vh: vh / 100, '%': extent / 100 }[unit || 'px'];
  return total;
};
const washAt = (layers, x, y, ctx) => 1 - layers.reduce((clear, { axis, stops }) => {
  const extent = axis === 'x' ? ctx.vw : ctx.vh;
  const t = axis === 'x' ? x : y;
  const at = stops.map(s => ({ alpha: s.alpha, at: length(s.at, { ...ctx, extent }) }));
  let alpha = t <= at[0].at ? at[0].alpha : at.at(-1).alpha;
  for (let i = 1; i < at.length; i += 1) if (t > at[i - 1].at && t <= at[i].at) { alpha = at[i - 1].alpha + (at[i].alpha - at[i - 1].alpha) * ((t - at[i - 1].at) / (at[i].at - at[i - 1].at || 1)); break; }
  return clear * (1 - alpha);
}, 1);
const linear = c => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const luminance = ([r, g, b]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const INK = [236, 233, 225];

test('the text keeps 7:1 over any painting, white included, at any window size and any scroll', () => {
  const source = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const cut = source.indexOf('@media(max-width:699px){');
  assert.ok(cut > 0, 'the phone block');
  const wide = source.slice(0, cut);
  const phone = cssBlock(source.slice(cut), '@media(max-width:699px)');
  const root = { wide: cssBlock(wide, ':root'), phone: cssBlock(phone, ':root') };
  const read = name => ({ wide: declared(root.wide, name), phone: declared(root.phone, name) ?? declared(root.wide, name) });
  const [side, top, foot, hold, feather, featherX] = ['--side', '--top', '--foot', '--hold', '--feather', '--feather-x'].map(read);
  assert.deepEqual([side.wide, top.wide, foot.wide], ['8vw', '10vh', '12vh'], 'the column 8vw from the left and 10vh from the top');
  assert.deepEqual([side.phone, top.phone], ['24px', '28px'], 'on phones 24px from the edges');
  // The night behind the column covers every word at full strength: it reaches --feather beyond the column on each side
  // (on phones the window's edges, as far from the words as --feather) and fades out only there.
  const scrim = cssBlock(wide, 'main::before');
  for (const part of ['position:absolute', 'z-index:-1', 'top:calc(var(--top) - var(--feather))', 'bottom:calc(var(--foot) - var(--feather))', 'left:calc(0px - var(--feather-x))', 'right:calc(0px - var(--feather-x))', 'background:rgb(12 11 25 / var(--hold))']) assert.ok(scrim.includes(part), part);
  assert.equal((scrim.match(/linear-gradient\(90deg,transparent,#000 var\(--feather-x\),#000 calc\(100% - var\(--feather-x\)\),transparent\),linear-gradient\(transparent,#000 var\(--feather\),#000 calc\(100% - var\(--feather\)\),transparent\)/g) || []).length, 2, 'masked on both axes, prefixed and not');
  assert.ok(cssBlock(wide, 'main').includes('padding:var(--top) 0 var(--foot)'), 'the words start at --top and end --foot above the column\'s foot');
  assert.ok(cssBlock(phone, 'main').includes('padding:var(--top) max(var(--side),env(safe-area-inset-right)) var(--foot) max(var(--side),env(safe-area-inset-left))'));
  assert.ok(cssBlock(phone, 'main::before').includes('left:0;right:0'));
  assert.ok(length(featherX.phone, {}) <= length(side.phone, {}) && length(feather.phone, {}) <= length(top.phone, {}), 'on phones the fade ends where the words begin');
  // Where the words can be: across the column's width and, as the window scrolls over the fixed painting, at any
  // height. The worst place is where the wash is thinnest; over pure white there, ink must still be 7:1.
  const layers = { wide: washLayers(declared(cssBlock(wide, '.scene::after'), 'background')), phone: washLayers(declared(cssBlock(phone, '.scene::after'), 'background')) };
  let worst = { ratio: Infinity };
  for (const [vw, vh] of [[700, 900], [768, 1024], [1024, 768], [1280, 720], [1366, 768], [1440, 900], [1920, 1080], [2560, 1440], [3840, 2160], [360, 640], [375, 667], [390, 844], [430, 932], [699, 900]]) {
    const kind = vw <= 699 ? 'phone' : 'wide';
    const ctx = { vw, vh, side: side[kind] };
    const left = length(side[kind], { ...ctx, extent: vw });
    const right = kind === 'phone' ? vw - left : left + Math.min(34 * 16, vw - 2 * left);
    for (let x = left; x <= right; x += 4) for (let y = 0; y <= vh; y += 4) {
      const wash = washAt(layers[kind], x, y, ctx);
      const total = 1 - (1 - wash) * (1 - +hold[kind]);
      const under = NIGHT.map(c => c * total + 255 * (1 - total));
      const ratio = contrast(INK, under);
      if (ratio < worst.ratio) worst = { ratio, viewport: `${vw}x${vh}`, x, y, wash, total };
    }
  }
  assert.ok(worst.ratio >= 7, `ink over white under the wash and the night behind the column: ${JSON.stringify(worst)}`);
  // The wash itself stays thin: the painting shows through at least 60% anywhere, and nearly whole on the right.
  const thick = { wide: washAt(layers.wide, 0, 0, { vw: 1440, vh: 900, side: '8vw' }), phone: washAt(layers.phone, 0, 0, { vw: 390, vh: 844, side: '24px' }) };
  assert.ok(thick.wide <= 0.5 && thick.phone <= 0.4, JSON.stringify(thick));
  assert.ok(washAt(layers.wide, 1400, 850, { vw: 1440, vh: 900, side: '8vw' }) <= 0.06, 'the lower right, where the detail is, is nearly clear');
  // The caption and the buttons sit on a feathered patch of night (.84 at its core); --muted over white there is still
  // 4.5:1, and the buttons are ink. On phones they end the column, over its night (.72) and the wash.
  // The patch reaches 64px past the row's ends, so even a row of both buttons and the caption (about 290px) lies in its
  // full-strength core (the 72% of the ellipse); life.js keeps all motion from under it. Under 940px, where that row
  // would reach the column's lines, the corner ends the column instead, in the flow (the caption first, so the buttons
  // do not move it when they come), on its patch and the column's night.
  assert.ok(css.includes('.corner::before{content:"";position:absolute;inset:-16px -64px;z-index:-1;background:radial-gradient(farthest-side,rgb(12 11 25 / .84) 72%,rgb(12 11 25 / 0))}'));
  assert.ok((290 / 2) / (290 / 2 + 64) < 0.72 && (45 / 2) / (45 / 2 + 16) < 0.72, 'the row, with buttons 44.8px tall on a finger, inside the core');
  const flow = cssBlock(source, '@media(max-width:939px)');
  assert.ok(cssBlock(flow, '.corner').includes('position:relative') && cssBlock(flow, '.life-controls').includes('order:1'), flow);
  assert.ok(contrast([182, 178, 200], NIGHT.map(c => c * 0.84 + 255 * 0.16)) >= 4.5);
  assert.ok(cssBlock(wide, '.life-controls button').includes('color:var(--ink)'));
  assert.ok(contrast(INK, NIGHT.map(c => c * 0.72 + 255 * 0.28)) >= 4.5);
});

test('the stylesheet is the look\'s plain voice: the system sans, ink, links underlined, aurora on hover and focus', () => {
  const look = /--font-body:([^;]+);/.exec(portfolio.slice(portfolio.indexOf('html[data-look="instrument"]{')))[1];
  assert.equal(declared(cssBlock(css, ':root'), '--sans'), look, 'the instrument look\'s system sans');
  for (const [name, value] of [['--night', '#0c0b19'], ['--ink', '#ece9e1'], ['--muted', '#b6b2c8'], ['--accent', '#39f0a6']]) assert.equal(declared(cssBlock(css, ':root'), name), value, name);
  assert.match(css, /body\{margin:0;color:var\(--ink\);font:400 18px\/1\.6 var\(--sans\)\}/);
  assert.match(css, /h1\{margin:0 0 22px;font-size:30px;font-weight:500;/, 'the name at 30px, medium, not giant');
  assert.match(css, /main\{position:relative;z-index:1;width:min\(34rem,100% - 2 \* var\(--side\)\);margin:0 0 0 var\(--side\);/, 'a column about 34rem wide');
  assert.match(css, /a\{color:var\(--ink\);text-decoration:underline;/);
  assert.match(css, /a:focus-visible\{outline:2px solid var\(--accent\);outline-offset:3px\}/);
  assert.match(css, /a:hover\{color:var\(--accent\);text-decoration-color:var\(--accent\)\}/);
  assert.match(css, /\.row a,\.switch a\{padding:9px 0\}/, 'phone targets: 17px at 1.6 plus 18px, over 44px');
  // The life's buttons look like the links (ink, underlined, aurora on hover and focus), with a pressed state; for a
  // finger each is 44px tall (12px at 1.4 plus 28px).
  for (const part of ['.life-controls button{margin:0;padding:6px 0;border:0;background:none;font:inherit;', '.life-controls button:focus-visible{outline:2px solid var(--accent);outline-offset:3px}', '.life-controls button:hover{color:var(--accent);text-decoration-color:var(--accent)}', '.life-controls button:active{', '@media(pointer:coarse){.life-controls button{padding:14px 0}}']) assert.ok(css.includes(part), part);
  assert.ok(12 * 1.4 + 28 >= 44);
  // No glow, no pill, no animation, no gradient on text.
  assert.doesNotMatch(css, /box-shadow|text-shadow|border-radius|animation|transition|filter|backdrop|background-clip/);
});

// ---- The art, as the painters deliver it (fails until workspace/static/art/ holds all of it) ----

test('the plates: four WebPs at the contract sizes, within budget', async () => {
  assert.deepEqual(STATIC_ART.map(a => [a.file, a.width, a.height, a.budget]), [
    ['shanghai-desktop.webp', 2400, 1500, 420_000], ['shanghai-phone.webp', 1080, 1920, 260_000],
    ['aurora-desktop.webp', 2400, 1500, 420_000], ['aurora-phone.webp', 1080, 1920, 260_000],
  ]);
  for (const asset of STATIC_ART) {
    const path = join(ART_DIR, asset.file);
    assert.ok(existsSync(path), `workspace/static/art/${asset.file} is missing (the painters deliver it)`);
    const { size } = await stat(path);
    assert.ok(size > 20_000 && size <= asset.budget, `${asset.file}: ${size} bytes, budget ${asset.budget}`);
    assert.deepEqual(webpSize(await readFile(path)), { width: asset.width, height: asset.height }, asset.file);
  }
  // Nothing in art/ but the contract's files (a file not in the contract would never ship).
  const shipped = [...STATIC_ART, ...LIFE_ART].map(a => a.file);
  for (const file of readdirSync(ART_DIR).filter(f => /\.(?:webp|json)$/.test(f))) assert.ok(shipped.includes(file), `workspace/static/art/${file} is not in the contract`);
  assert.deepEqual(await checkArt(), []);
});

test('the life files: each scene\'s JSON, sprite sheet, sketches and stage maps, as the contract says', async () => {
  assert.deepEqual(LIFE_ART.map(a => [a.file, a.width ?? null, a.height ?? null, a.budget]), SCENE_KEYS.flatMap(key => [
    [`${key}.json`, null, null, 100_000], [`${key}-sprites.webp`, null, null, 180_000],
    [`${key}-desktop-sketch.webp`, 1200, 750, 60_000], [`${key}-desktop-stages.webp`, 600, 375, 40_000],
    [`${key}-phone-sketch.webp`, 540, 960, 60_000], [`${key}-phone-stages.webp`, 270, 480, 40_000],
  ]));
  assert.deepEqual([LIFE_BUDGET.desktop, LIFE_BUDGET.phone], [450_000, 300_000]);
  assert.deepEqual(await checkLife(), [], 'the scene workers deliver workspace/static/art/<scene>.json and the files it names');
  // And every actor's script, run for an hour, stays in its picture and out of the words' part of it (a laptop's upper
  // left, x < 55% and y < 60% together; a phone's top 55%), where the engine would only fade it out.
  for (const key of SCENE_KEYS) {
    const scene = JSON.parse(await readFile(join(ART_DIR, `${key}.json`), 'utf8'));
    for (const [form, f] of Object.entries(scene.forms)) {
      const [W, H] = FORMS[form], words = form === 'desktop' ? [0, 0, 0.55 * W, 0.6 * H] : [0, 0, W, 0.55 * H];
      for (const def of f.actors || []) hour(def, scene.cycles, scene.sprites.frames, FORMS[form], `${key} ${form} ${def.id}`, words);
    }
  }
});

// A WebP header only (VP8X: canvas size and flags; then a VP8L or VP8 chunk), enough for the build's checks.
const fakeWebp = (width, height, bytes = 30_000, { lossless = false, alpha = false } = {}) => {
  const buf = Buffer.alloc(bytes);
  buf.write('RIFF', 0, 'ascii'); buf.writeUInt32LE(bytes - 8, 4); buf.write('WEBP', 8, 'ascii'); buf.write('VP8X', 12, 'ascii');
  buf.writeUInt32LE(10, 16); buf[20] = alpha ? 0x10 : 0; buf.writeUIntLE(width - 1, 24, 3); buf.writeUIntLE(height - 1, 27, 3);
  buf.write(lossless ? 'VP8L' : 'VP8 ', 30, 'ascii'); buf.writeUInt32LE(bytes - 38, 34);
  return buf;
};
// A small scene that meets the contract and uses every kind of step, light and shimmer.
function tinyScene(key) {
  const forms = Object.fromEntries(Object.entries(FORMS).map(([form, [W, H]]) => [form, {
    size: [W, H], plate: `${key}-${form}.webp`, sketch: `${key}-${form}-sketch.webp`, stages: `${key}-${form}-stages.webp`,
    actors: [
      { id: 'walker', scale: 1, layer: 'front', shadow: true, reflect: false, script: [
        { do: 'walk', cycle: 'walk', to: [0.7 * W, 0.9 * H], speed: 30, scale: 1.2 }, { do: 'wait', seconds: [1, 2], frame: 'walk0' },
        { do: 'play', cycle: 'look', times: 2 }, { do: 'face', dir: 'right' }, { do: 'walk', cycle: 'walk', to: [0.95 * W, 0.92 * H], speed: 25, scale: 1 },
        { do: 'face', dir: 'left' }, { do: 'wait', seconds: [0.5, 1], cycle: 'look' }] },
      { id: 'swimmer', layer: 'back', reflect: true, script: [
        { do: 'hide', seconds: [2, 4] }, { do: 'teleport', to: [0.8 * W, 0.75 * H] }, { do: 'play', cycle: 'look' }, { do: 'hide', seconds: [1, 3] },
        { do: 'teleport', to: [1.05 * W, 0.7 * H], scale: 0.8 }, { do: 'walk', cycle: 'walk', to: [0.6 * W, 0.7 * H], speed: 40 }] },
    ],
    lights: [
      { x: 0.8 * W, y: 0.1 * H, r: 2, color: '#e8e6ff', kind: 'twinkle', period: [2, 5], min: 0.1, max: 0.6 },
      { x: 0.7 * W, y: 0.5 * H, w: 3, h: 4, color: '#ffd79a', kind: 'window', period: [10, 30], min: 0, max: 0.8 },
      { x: 0.75 * W, y: 0.45 * H, r: 12, color: ['#d9708f', '#8f78d9', '#6fb3c9'], kind: 'pulse', period: [6, 8], min: 0.1, max: 0.5 },
      { x: 0.9 * W, y: 0.05 * H, r: 2, color: '#ff8080', kind: 'blink', period: [3, 3], min: 0, max: 0.7 },
    ],
    shimmer: [{ rect: [Math.round(0.6 * W), 40, Math.round(0.3 * W), Math.round(0.3 * H)], bands: 3, speed: 20, strength: 0.15, sway: 2 }],
    stillActors: [{ sprite: 'look1', x: 0.8 * W, y: 0.9 * H, scale: 1, flip: true, shadow: true }, { sprite: 'walk0', x: 0.85 * W, y: 0.92 * H, scale: 0.6, flip: false }],
  }]));
  const frames = { walk0: [0, 0, 40, 30, 20, 29], walk1: [40, 0, 40, 30, 20, 29], walk2: [80, 0, 40, 30, 20, 29], walk3: [120, 0, 40, 30, 20, 29], look0: [0, 30, 40, 30, 20, 29], look1: [40, 30, 40, 30, 20, 29] };
  return { key, snow: true, forms, sprites: { src: `${key}-sprites.webp`, frames }, cycles: { walk: { frames: ['walk0', 'walk1', 'walk2', 'walk3'], fps: 6, stride: 8 }, look: { frames: ['look0', 'look1'], fps: 2 } } };
}
// Runs an actor's script for an hour of simulated time at uneven frame times: never NaN, never outside its picture
// (and the entry margin), every step reached, always a frame the sheet has; with `words`, its drawn frame never
// reaches into that rectangle of the picture.
function hour(def, cycles, frames, [W, H], label, words = null) {
  const a = makeActor(def, cycles, hash(label)), r = rng(5), seen = new Set();
  for (let t = 0; t < 3600;) {
    const dt = 1 / 60 + r() * (0.1 - 1 / 60), from = a.i;
    stepActor(a, dt);
    t += dt;
    // Every step passed through since the last frame (steps that take no time are passed inside one).
    for (let k = from; k !== a.i;) { k = (k + 1) % def.script.length; seen.add(k); }
    assert.ok(Number.isFinite(a.x) && Number.isFinite(a.y) && Number.isFinite(a.sc) && a.sc > 0, `${label}: ${a.x}, ${a.y}, ${a.sc} at ${t}s`);
    assert.ok(a.x >= -ENTRY_MARGIN * W && a.x <= (1 + ENTRY_MARGIN) * W && a.y >= -ENTRY_MARGIN * H && a.y <= (1 + ENTRY_MARGIN) * H, `${label} left the picture: ${a.x}, ${a.y}`);
    assert.ok(frames[a.frame], `${label}: frame ${a.frame}`);
    const p = poseOf(a, frames);
    if (p) for (const v of [p.x, p.y, p.sc, ...p.f]) assert.ok(Number.isFinite(v));
    if (p && words) {
      const [, , w, h, ax, ay] = p.f, l = p.x - (p.flip ? w - ax : ax) * p.sc, top = p.y - ay * p.sc;
      assert.ok(!(l < words[2] && words[0] < l + w * p.sc && top < words[3] && words[1] < top + h * p.sc), `${label} reaches into the words at ${t.toFixed(1)}s: ${p.x}, ${p.y}`);
    }
  }
  def.script.forEach((s, i) => assert.ok(seen.has(i), `${label}: step ${i + 1} runs`));
}

test('the scene contract: sceneProblems names what is wrong in a scene\'s JSON', () => {
  assert.deepEqual(sceneProblems('aurora', tinyScene('aurora')), []);
  const broken = tinyScene('aurora');
  broken.forms.desktop.actors[0].script[0] = { do: 'walk', cycle: 'run', to: [5000, 10], speed: 0 };
  broken.forms.desktop.lights[0].kind = 'flash';
  broken.forms.desktop.lights[2].phase = 1.5;
  broken.forms.phone.size = [1080, 1080];
  broken.forms.phone.shimmer[0].strength = 0.5;
  broken.forms.phone.stillActors[0].sprite = 'nope';
  broken.cycles.look.frames.push('missing');
  broken.sweeps = [[1, 0, 0, 0.2]];
  broken.forms.desktop.actors[1].loop = -3;
  broken.forms.phone.shimmer[0].mask = 'blue';
  assert.deepEqual(sceneProblems('aurora', broken).map(p => p.replace('workspace/static/art/aurora.json: ', '')), [
    '"sweeps" must be five [dx, dy, angle, scatter], each sweep with a direction',
    'cycle look names a frame the sheet does not have',
    'forms.desktop.actors[0] (walker) step 1: no cycle "run"',
    'forms.desktop.actors[0] (walker) step 1: "to" must lie in the picture (or within 25% beyond its edge)',
    'forms.desktop.actors[0] (walker) step 1: speed must be > 0',
    'forms.desktop.actors[1] (swimmer): loop must be its script\'s length in seconds, > 0',
    'forms.desktop.lights[0]: kind must be one of twinkle, window, pulse, blink',
    'forms.desktop.lights[2]: phase must be 0 to 1',
    'forms.phone.size must be [1080, 1920]',
    'forms.phone.shimmer[0]: strength must be 0 to 0.25',
    'forms.phone.shimmer[0]: mask must be "green"',
    'forms.phone.stillActors[0]: no frame "nope"',
  ]);
  assert.deepEqual(sceneProblems('shanghai', tinyScene('aurora')).slice(0, 2).map(p => p.replace('workspace/static/art/shanghai.json: ', '')), ['"key" must be "shanghai"', 'sprites.src must be "shanghai-sprites.webp"']);
});

test('buildStatic writes the page, life.js and whatever art there is, and reports what is missing, wrong or too heavy', async t => {
  const out = await mkdtemp(join(tmpdir(), 'static-out-'));
  const art = await mkdtemp(join(tmpdir(), 'static-art-'));
  t.after(() => Promise.all([rm(out, { recursive: true, force: true }), rm(art, { recursive: true, force: true })]));
  assert.deepEqual(webpSize(fakeWebp(2400, 1500)), { width: 2400, height: 1500 });
  assert.deepEqual(webpInfo(fakeWebp(600, 375, 2000, { lossless: true })), { width: 600, height: 375, lossless: true, alpha: false });
  assert.deepEqual(webpInfo(fakeWebp(512, 256, 2000, { alpha: true })), { width: 512, height: 256, lossless: false, alpha: true });
  // Nothing yet: the page, its stylesheet and life.js are still written, and every file is reported.
  let problems = await buildStatic(out, { art });
  assert.equal(await readFile(join(out, 'static/index.html'), 'utf8'), html);
  assert.equal(await readFile(join(out, 'static/static.css'), 'utf8'), css);
  assert.equal(await readFile(join(out, 'static/life.js'), 'utf8'), life);
  assert.equal(problems.length, STATIC_ART.length + LIFE_ART.length);
  assert.ok(problems.every(p => p.startsWith('missing: workspace/static/art/')));
  // Everything, one plate the wrong size and one too heavy; a stage map that is lossy, a sheet without alpha, a sketch
  // the wrong size, and a form's life files over their budget together.
  for (const { file, width, height } of STATIC_ART) await writeFile(join(art, file), fakeWebp(width, height));
  for (const key of SCENE_KEYS) {
    await writeFile(join(art, `${key}.json`), JSON.stringify(tinyScene(key)));
    await writeFile(join(art, `${key}-sprites.webp`), fakeWebp(160, 60, 20_000, { lossless: true, alpha: true }));
    for (const [form, [W, H]] of Object.entries(FORMS)) {
      await writeFile(join(art, `${key}-${form}-sketch.webp`), fakeWebp(W / 2, H / 2, 20_000));
      await writeFile(join(art, `${key}-${form}-stages.webp`), fakeWebp(W / 4, H / 4, 5_000, { lossless: true }));
    }
  }
  assert.deepEqual(await buildStatic(out, { art }), []);
  await writeFile(join(art, 'aurora-desktop.webp'), fakeWebp(1920, 1200));
  await writeFile(join(art, 'aurora-phone.webp'), fakeWebp(1080, 1920, 300_000));
  await writeFile(join(art, 'aurora-phone-stages.webp'), fakeWebp(270, 480, 5_000));
  await writeFile(join(art, 'shanghai-sprites.webp'), fakeWebp(160, 60, 179_000, { lossless: true }));
  await writeFile(join(art, 'shanghai-desktop-sketch.webp'), fakeWebp(1000, 750, 59_000));
  await writeFile(join(art, 'shanghai-desktop-stages.webp'), fakeWebp(600, 375, 39_000, { lossless: true }));
  await writeFile(join(art, 'shanghai-phone-sketch.webp'), fakeWebp(540, 960, 59_000));
  await writeFile(join(art, 'shanghai-phone-stages.webp'), fakeWebp(270, 480, 39_000, { lossless: true }));
  const padded = `${JSON.stringify(tinyScene('shanghai'))}${' '.repeat(40_000)}`;
  await writeFile(join(art, 'shanghai.json'), padded);
  problems = await buildStatic(out, { art });
  assert.deepEqual(problems, [
    'wrong size: workspace/static/art/aurora-desktop.webp is 1920x1200, the page declares 2400x1500',
    'over budget: workspace/static/art/aurora-phone.webp is 300000 bytes, at most 260000',
    'no alpha: workspace/static/art/shanghai-sprites.webp',
    'wrong size: workspace/static/art/shanghai-desktop-sketch.webp is 1000x750, the contract says 1200x750',
    `over budget: the shanghai life files for phone come to ${Buffer.byteLength(padded) + 179_000 + 59_000 + 39_000} bytes, at most 300000`,
    'not lossless: workspace/static/art/aurora-phone-stages.webp (a stage map\'s values must survive)',
  ]);
  const copied = (await readdir(join(out, 'static/art'))).sort();
  assert.deepEqual(copied, [...STATIC_ART, ...LIFE_ART].map(a => a.file).sort(), 'every file there is is copied');
  // A frame outside the sheet, and life.js over its limit, are reported too.
  const scene = tinyScene('aurora');
  scene.sprites.frames.walk3 = [150, 0, 40, 30, 20, 29];
  await writeFile(join(art, 'aurora.json'), JSON.stringify(scene));
  const big = join(art, 'life.js');
  await writeFile(big, 'x'.repeat(LIFE_LIMIT + 1));
  problems = await checkLife(art, big);
  assert.ok(problems.includes(`over budget: workspace/static/life.js is ${LIFE_LIMIT + 1} bytes, at most ${LIFE_LIMIT}`));
  assert.ok(problems.includes('workspace/static/art/aurora.json: frame walk3 reaches outside the sprite sheet (160x60)'));
});

// ---- The drawing and the life: life.js's pure parts ----

test('cover(): the picture covers the window from its bottom right, as static.css draws it, and maps both ways', () => {
  assert.ok(css.includes('object-fit:cover;object-position:100% 100%'));
  for (const [pw, ph] of Object.values(FORMS)) for (const [bw, bh] of [[1440, 900], [1280, 720], [390, 844], [1024, 1366], [2560, 1080], [700, 875], [3840, 2160], [360, 640], [1, 1]]) {
    const m = cover(bw, bh, pw, ph), at = `${pw}x${ph} in ${bw}x${bh}`;
    assert.ok(m.ox <= 1e-9 && m.oy <= 1e-9 && (Math.abs(m.ox) < 1e-9 || Math.abs(m.oy) < 1e-9), `${at}: no gap, and it fits one way exactly`);
    assert.ok(pw * m.s >= bw - 1e-9 && ph * m.s >= bh - 1e-9, `${at}: it covers`);
    assert.deepEqual(toWindow(m, pw, ph).map(v => +v.toFixed(6)), [bw, bh], `${at}: its bottom right corner is the window's`);
    for (const [x, y] of [[0, 0], [pw, ph], [pw / 3, ph / 2], [pw * 0.9, ph * 0.1]]) {
      const [u, v] = toPicture(m, ...toWindow(m, x, y));
      assert.ok(Math.abs(u - x) < 1e-6 && Math.abs(v - y) < 1e-6, `${at}: (${x}, ${y}) round trips`);
    }
  }
});

test('an actor\'s script: its steps in order, for ever; walking frames advance with the distance walked, so feet do not slide', () => {
  const cycles = { walk: { frames: ['w0', 'w1', 'w2', 'w3'], fps: 6, stride: 8 }, idle: { frames: ['i0', 'i1'], fps: 2 } };
  const frames = Object.fromEntries(['w0', 'w1', 'w2', 'w3', 'i0', 'i1'].map((n, i) => [n, [i * 10, 0, 10, 10, 5, 9]]));
  const def = { id: 'test', script: [{ do: 'walk', cycle: 'walk', to: [356, 100], speed: 32 }, { do: 'wait', seconds: [2, 2], cycle: 'idle' }, { do: 'walk', cycle: 'walk', to: [100, 100], speed: 64 }] };
  const a = makeActor(def, cycles, 1);
  assert.deepEqual([a.x, a.y, a.frame], [100, 100, 'w0'], 'it starts where its loop ends');
  stepActor(a, 0.75);
  assert.deepEqual([a.x, a.frame, poseOf(a, frames).flip], [124, 'w3', false], '24 px at a stride of 8: three frames on, facing right');
  stepActor(a, 0.25);
  assert.deepEqual([a.x, a.frame], [132, 'w0'], 'the cycle wraps');
  // Distance, not time: twice as fast, the same distance shows the same frame; at half the size, half the stride.
  const fast = makeActor({ ...def, script: [{ ...def.script[0], speed: 64 }, ...def.script.slice(1)] }, cycles, 1);
  stepActor(fast, 0.375);
  assert.deepEqual([fast.x, fast.frame], [124, 'w3']);
  const small = makeActor({ ...def, scale: 0.5 }, cycles, 1);
  stepActor(small, 0.375);
  assert.deepEqual([small.x, small.frame], [112, 'w3']);
  // The walk ends, the wait plays its own cycle by time, then back to the left, flipped, and the loop closes.
  stepActor(a, 7.25);
  assert.deepEqual([a.x, a.st.do, a.frame], [356, 'wait', 'i0']);
  stepActor(a, 2);
  assert.deepEqual([a.x, a.frame, poseOf(a, frames).flip], [340, 'w2', true]);
  stepActor(a, 3.75);
  assert.deepEqual([a.x, a.y], [100, 100]);
  // Hide, teleport (with a scale), play twice and hold the last frame, face, wait.
  const b = makeActor({ id: 'b', script: [{ do: 'hide', seconds: [1, 1] }, { do: 'teleport', to: [50, 60], scale: 2 }, { do: 'play', cycle: 'idle', times: 2 }, { do: 'face', dir: 'left' }, { do: 'wait', seconds: [1, 1] }] }, cycles, 2);
  assert.deepEqual([b.x, b.y, b.sc], [50, 60, 2]);
  stepActor(b, 0.5);
  assert.equal(poseOf(b, frames), null, 'hidden');
  stepActor(b, 1);
  assert.deepEqual([b.st.do, b.frame, poseOf(b, frames).sc], ['play', 'i1', 2]);
  stepActor(b, 2);
  assert.deepEqual([b.st.do, b.frame, poseOf(b, frames).flip], ['wait', 'i1', true], 'it holds the last frame it played');
  // An hour of each, at uneven frame times; and of every step kind together.
  hour(def, cycles, frames, [400, 300], 'walker');
  const tiny = tinyScene('aurora');
  for (const [form, f] of Object.entries(tiny.forms)) for (const d of f.actors) hour(d, tiny.cycles, tiny.sprites.frames, FORMS[form], `${form} ${d.id}`);
  // A script of instant steps only never hangs.
  const busy = makeActor({ id: 'c', script: [{ do: 'face', dir: 'left' }, { do: 'teleport', to: [1, 1] }, { do: 'face', dir: 'right' }] }, cycles, 3);
  for (let i = 0; i < 100; i += 1) stepActor(busy, 1 / 30);
  assert.deepEqual([busy.x, busy.y], [1, 1]);
});

test('the paint stages: shares add up to one, strokes fall inside their stage in a sweeping order, the same every time', () => {
  const w = 160, h = 100, v = new Uint8Array(w * h);
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) v[y * w + x] = y < 40 ? 40 : y < 44 ? 60 : y < 50 ? 80 : y < 70 ? 120 : x > 60 ? 160 : 120;
  for (const [x, y] of [[100, 10], [130, 20], [90, 60]]) v[y * w + x] = 200;
  const { alpha, strokes } = stageAreas(v, w, h, 200);
  for (let i = 0; i < w * h; i += 1) assert.ok(Math.abs(alpha.reduce((s, a) => s + a[i], 0) - 1) < 1e-6, `pixel ${i}: shares add up to 1`);
  strokes.forEach((list, k) => { for (const s of list) assert.ok(alpha[k][(s.y | 0) * w + (s.x | 0)] > 0.35, `stage ${k + 1}: a stroke inside it`); });
  assert.ok(strokes[0].length > 100 && strokes[0].length < 400, `about the target: ${strokes[0].length}`);
  assert.equal(strokes[4].length, 3, 'the lights: one each');
  const mean = (list, key) => list.reduce((s, p) => s + p[key], 0) / list.length;
  const ends = list => [list.slice(0, list.length / 5), list.slice(-list.length / 5)];
  const [skyFirst, skyLast] = ends(strokes[0]);
  assert.ok(mean(skyFirst, 'x') < mean(skyLast, 'x') - w / 3, 'the sky is brushed from left to right');
  const [subjectFirst, subjectLast] = ends(strokes[3]);
  assert.ok(mean(subjectFirst, 'y') > mean(subjectLast, 'y'), 'the subject from the bottom up');
  assert.deepEqual(stageAreas(v, w, h, 200).strokes, strokes, 'seeded');
  // A light (stage 5) is laid in at UNDER with what surrounds it (the sky's lights with the sky, the one in the
  // middle ground with it), the rest in stage 5: never an unpainted hole in a painted place.
  for (const [x, y, k] of [[100, 10, 0], [130, 20, 0], [90, 60, 2]]) {
    const i = y * w + x;
    assert.ok(Math.abs(alpha[k][i] - UNDER) < 1e-6 && Math.abs(alpha[4][i] - (1 - UNDER)) < 1e-6, `light at (${x}, ${y})`);
  }
  // A scene's own sweeps: the near ground brushed in level strokes, not upright ones.
  const level = stageAreas(v, w, h, 200, SWEEPS.map((sw, k) => (k === 3 ? [0.3, -1, 0.05, 0.25] : sw))).strokes[3];
  assert.ok(strokes[3].every(p => Math.abs(p.ang - 1.45) <= 0.4) && level.every(p => Math.abs(p.ang - 0.05) <= 0.4));
  // The timing: a sketch of about 2.2 s, then five stages of about 2 s each, overlapping the next a little; about 13 s.
  assert.ok(TIMING.sketch[1] - TIMING.sketch[0] > 2 && TIMING.sketch[1] - TIMING.sketch[0] < 2.5);
  for (let k = 0; k < 5; k += 1) {
    const [a, b] = stageWindow(k);
    assert.ok(b - a >= 2 && b - a <= 2.5 && (k === 4 || stageWindow(k + 1)[0] < b), `stage ${k + 1}: ${a} to ${b}`);
  }
  assert.ok(OPENING >= 12 && OPENING <= 15, `${OPENING} s`);
  // The sketch's reveal: in time order, inside its window, and every pixel reached.
  const dabs = sketchDabs(w, h);
  assert.ok(dabs.every((d, i) => d.t >= TIMING.sketch[0] && d.t <= TIMING.sketch[1] && (!i || dabs[i - 1].t <= d.t)));
  for (let y = 0; y < h; y += 5) for (let x = 0; x < w; x += 5) assert.ok(dabs.some(d => Math.hypot(d.x - x, d.y - y) < d.r), `(${x}, ${y}) reached`);
});

test('lights: between their min and max; windows switch rarely and softly; a pulse goes through its colours; seeded', () => {
  const [, , pulse, blink] = tinyScene('aurora').forms.desktop.lights;
  const window = { x: 1, y: 1, w: 3, h: 4, kind: 'window', period: [20, 60], min: 0, max: 0.8, color: '#ffd79a' };
  const twinkle = { x: 1, y: 1, r: 2, kind: 'twinkle', period: [2, 5], min: 0.1, max: 0.6 };
  for (const def of [window, twinkle, pulse, blink]) {
    const l = makeLight(def, 9), again = makeLight(def, 9), seen = new Set();
    let switches = 0, high = 0, prev = null, steps = 0;
    for (let t = 0; t < 3600; t += 0.1) {
      const [v, ci] = lightLevel(l, t);
      assert.deepEqual(lightLevel(again, t), [v, ci], 'seeded');
      assert.ok(v >= def.min - 1e-9 && v <= def.max + 1e-9 && Number.isFinite(v), `${def.kind}: ${v}`);
      if (prev !== null && Math.abs(v - prev) > 0.3 * (def.max - def.min)) steps += 1;
      if (def.kind === 'window' && prev !== null && (prev === def.min) !== (v === def.min) && v === def.min) switches += 1;
      if (v > (def.min + def.max) / 2) high += 1;
      seen.add(ci);
      prev = v;
    }
    assert.equal(steps, 0, `${def.kind}: no jumps (nothing flashes)`);
    if (def.kind === 'window') assert.ok(switches > 20 && switches < 120, `a window goes dark ${switches} times an hour`);
    if (def.kind === 'pulse') assert.deepEqual([...seen].sort(), [0, 1, 2], 'every colour');
    if (def.kind === 'blink') assert.ok(high < 36000 * 0.2, 'a blink is brief');
  }
  // A phase places a light in its period whatever its seed: lights with one period rise one after another.
  const at = phase => makeLight({ ...pulse, period: [10, 10], phase }, phase * 1000 + 3);
  for (const t of [0, 1.7, 4.2, 9.9]) {
    assert.deepEqual(lightLevel(at(0.25), t), lightLevel(makeLight({ ...pulse, period: [10, 10], phase: 0.25 }, 77), t), 'the seed does not move it');
    assert.ok(Math.abs(lightLevel(at(0.5), t)[0] - lightLevel(at(0), t + 5)[0]) < 1e-9, 'half a period apart');
  }
});

// ---- The drawing and the life: the engine on a page, with a recording canvas ----

// A fake page for life.js: the figure and its canvas, the column, the buttons, storage, matchMedia, a frame clock and
// images that "decode" from the given sizes and pixels. The canvas records every call (and fails on a number that is
// not finite); getImageData returns the last image drawn into it, so the sketch and the stage map can be read.
function fakePage({ mode = 'opening', scene = tinyScene('aurora'), phone = false, reduced = false, files = {}, view = [1280, 800], ratio = 2, missing = [], slow = {}, corner = null } = {}) {
  const attrs = { 'data-scene': scene.key, 'data-life': mode }, classes = () => { const set = new Set(); return { add: c => set.add(c), remove: c => set.delete(c), contains: c => set.has(c) }; };
  const finite = (name, v) => { if (typeof v === 'number' && !Number.isFinite(v)) throw new Error(`${name}: ${v}`); };
  const recorder = canvas => {
    let last = null, alpha = 1;
    const ctx = { canvas, calls: [], globalCompositeOperation: 'source-over', fillStyle: '#000' };
    Object.defineProperty(ctx, 'globalAlpha', { get: () => alpha, set: v => { finite('globalAlpha', v); alpha = v; } });
    for (const name of ['setTransform', 'translate', 'scale', 'rotate', 'save', 'restore', 'beginPath', 'rect', 'clip', 'clearRect', 'fillRect']) ctx[name] = (...args) => { args.forEach(a => finite(name, a)); ctx.calls.push([name, ...args]); };
    ctx.drawImage = (img, ...args) => { args.forEach(a => finite('drawImage', a)); if (!img || !(img.width > 0)) throw new Error('drawImage of nothing'); const call = ['drawImage', img, ...args]; call.alpha = alpha; call.on = canvas; ctx.calls.push(call); drawn.push(call); last = img; };
    ctx.createImageData = (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
    ctx.putImageData = () => {};
    ctx.getImageData = (x, y, w, h) => ({ data: last?.pixels?.length === w * h * 4 ? last.pixels : new Uint8ClampedArray(w * h * 4) });
    return ctx;
  };
  const make = () => { const c = { width: 300, height: 150, classList: classes(), getBoundingClientRect: () => ({ left: 0, top: 0, width: view[0], height: view[1], right: view[0], bottom: view[1] }) }; let ctx; c.getContext = () => (ctx ||= recorder(c)); return c; };
  const canvas = make();
  const listeners = {}, on = (type, fn) => (listeners[type] ||= []).push(fn), fire = type => (listeners[type] || []).forEach(fn => fn());
  const button = () => { const fns = []; return { textContent: '', addEventListener: (type, fn) => fns.push(fn), click: () => Promise.all(fns.map(fn => fn())) }; };
  const buttons = { replay: button(), toggle: button() };
  const box = (l, t, r, b) => ({ getBoundingClientRect: () => ({ left: l, top: t, right: r, bottom: b, width: r - l, height: b - t }) });
  const store = new Map(), requested = [], drawn = [];
  const doc = {
    documentElement: { getAttribute: k => attrs[k] ?? null, setAttribute: (k, v) => { attrs[k] = v; }, classList: classes() },
    readyState: 'interactive', hidden: false, addEventListener: on, createElement: make,
    querySelector: sel => ({ [`.scene--${scene.key}`]: { querySelector: s => (s === 'canvas' ? canvas : s === 'source' ? { media: PHONE } : null) }, 'main h1': box(100, 80, 640, 120), 'main .switch': box(100, 80, 640, 700), '.life-controls': { querySelector: s => buttons[/"(\w+)"/.exec(s)[1]] }, '.corner': corner && box(...corner) })[sel] || null,
  };
  // The scene's art: sizes from the contract, the stage map in bands (sky, far, middle, subject) with a few lights.
  const sizes = { ...Object.fromEntries(Object.entries(scene.forms).flatMap(([form, f]) => {
    const [W, H] = f.size, q = [W / 4, H / 4], pixels = new Uint8ClampedArray(q[0] * q[1] * 4);
    for (let i = 0; i < q[0] * q[1]; i += 1) { const y = Math.floor(i / q[0]) / q[1], v = y < 0.5 ? 40 : y < 0.6 ? 80 : y < 0.8 ? 120 : 160; pixels.fill(i % 997 === 0 ? 200 : v, i * 4, i * 4 + 3); pixels[i * 4 + 3] = 255; }
    return [[f.plate, { width: W, height: H }], [f.sketch, { width: W / 2, height: H / 2 }], [f.stages, { width: q[0], height: q[1], pixels }]];
  })), [scene.sprites.src]: { width: 160, height: 60 }, ...files };
  class Image { set src(url) { requested.push(url); this.url = url; const name = url.replace('/static/art/', ''), later = f => (slow[name] ? setTimeout(f, slow[name]) : queueMicrotask(f)); later(() => { if (!sizes[name] || missing.includes(name)) this.onerror?.(new Error(name)); else { Object.assign(this, sizes[name]); this.onload?.(); } }); } }
  let now = 0, id = 0;
  const frames = new Map();
  const win = {
    document: doc, performance: { now: () => now }, devicePixelRatio: ratio, innerWidth: view[0], innerHeight: view[1], Image,
    setTimeout: (fn, ms) => { const t = setTimeout(fn, ms); t.unref?.(); return t; },
    matchMedia: q => ({ matches: q === PHONE ? phone : q === '(prefers-reduced-motion: reduce)' && reduced }),
    requestAnimationFrame: fn => { frames.set(++id, fn); return id; }, cancelAnimationFrame: k => frames.delete(k),
    fetch: async url => { requested.push(url); return missing.includes(url) ? { ok: false, status: 404 } : { ok: true, json: async () => JSON.parse(JSON.stringify(scene)) }; },
    localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) }, addEventListener: on,
  };
  return {
    win, doc, canvas, buttons, store, requested, drawn, fire, life: () => attrs['data-life'], take: v => { attrs['data-life'] = v; }, turn: v => { phone = v; },
    ctx: () => canvas.getContext('2d'), pending: () => frames.size,
    frame(ms = 1000 / 30 + 0.1) { now += ms; const list = [...frames.values()]; frames.clear(); for (const fn of list) fn(now); },
    async settle() { for (let i = 0; i < 100 && !doc.documentElement.classList.contains('life') && !/late|off/.test(attrs['data-life']); i += 1) await new Promise(r => setTimeout(r, 5)); },
  };
}

test('the engine: it takes over once the files are decoded, draws the painting in about 13 s, then lives, repainting only what moves', async () => {
  const page = fakePage();
  boot(page.win);
  await page.settle();
  assert.equal(page.life(), 'drawing');
  assert.ok(page.canvas.classList.contains('on') && page.doc.documentElement.classList.contains('life'));
  assert.deepEqual([page.canvas.width, page.canvas.height], [1920, 1200], 'the pixel ratio capped at 1.5');
  // The files: the JSON, the plate and the sprite sheet, and for the drawing the sketch and the stage map.
  assert.deepEqual(page.requested.sort(), ['/static/art/aurora-desktop-sketch.webp', '/static/art/aurora-desktop-stages.webp', '/static/art/aurora-desktop.webp', '/static/art/aurora-sprites.webp', '/static/art/aurora.json']);
  // The drawing: every frame the whole canvas, the painting through the paint mask over the ground and the sketch.
  let frames = 0;
  while (page.life() === 'drawing' && frames < 1000) { page.frame(); frames += 1; }
  assert.equal(page.life(), 'live');
  assert.ok(frames / 30 >= OPENING && frames / 30 < OPENING + 1, `${frames / 30} s`);
  // The life: an hour, with no full repaint after its first frames, and on average a small part of the canvas a frame.
  const calls = page.ctx().calls;
  let painted = 0, fulls = 0;
  for (let i = 0; i < 30 * 3600; i += 1) {
    const from = calls.length;
    page.frame();
    for (let j = from; j < calls.length; j += 1) {
      if (calls[j][0] === 'rect') painted += calls[j][3] * calls[j][4];
      if (calls[j][0] === 'clearRect' && calls[j][3] === 1920 && calls[j][4] === 1200) fulls += 1;
    }
    if (calls.length > 200_000) calls.length = 0;
  }
  assert.ok(fulls <= 2, `${fulls} full repaints in an hour`);
  assert.ok(painted / (30 * 3600) < 0.06 * 1920 * 1200, `${(painted / (30 * 3600) / (1920 * 1200) * 100).toFixed(1)}% of the canvas a frame`);
  // At most 30 frames a second: called 60 times a second, it draws every other time.
  let drew = 0;
  for (let i = 0; i < 120; i += 1) { const from = calls.length; page.frame(1000 / 60); if (calls.length > from) drew += 1; }
  assert.ok(drew <= 61, `${drew} of 120`);
  // Paused while the tab is hidden; back when it shows.
  page.doc.hidden = true;
  page.frame();
  assert.equal(page.pending(), 0);
  page.doc.hidden = false;
  page.fire('visibilitychange');
  assert.equal(page.pending(), 1);
  // "Still picture": no motion, remembered; "Play animation" brings it back; "Replay drawing" draws it again.
  assert.equal(page.buttons.toggle.textContent, 'Still picture');
  await page.buttons.toggle.click();
  assert.deepEqual([page.life(), page.store.get('static-life'), page.buttons.toggle.textContent, page.pending()], ['still', 'still', 'Play animation', 0]);
  await page.buttons.toggle.click();
  assert.deepEqual([page.life(), page.store.get('static-life'), page.buttons.toggle.textContent], ['live', 'play', 'Still picture']);
  await page.buttons.replay.click();
  assert.equal(page.life(), 'drawing');
});

test('the engine, after the drawing: the life on the clear canvas over the painting, lights brought up softly, nothing under the words or the corner', async () => {
  // A scene without a shimmer: once the drawing is done the plate is never drawn again (the <img> shows it, sharp).
  const scene = tinyScene('aurora');
  for (const f of Object.values(scene.forms)) f.shimmer = [];
  const page = fakePage({ scene });
  boot(page.win);
  await page.settle();
  while (page.life() === 'drawing') page.frame();
  const plate = '/static/art/aurora-desktop.webp', from = page.drawn.length;
  const glows = () => page.drawn.slice(from).filter(c => c.on === page.canvas && c[1].width === 32 && c[1].height === 32);
  page.frame();
  assert.ok(glows().every(c => c.alpha < 0.1), 'the lights start from the plate\'s own (dimmest) level');
  for (let i = 0; i < 30 * 120; i += 1) page.frame();
  assert.ok(glows().some(c => c.alpha > 0.3), 'and come up to their levels');
  assert.equal(page.drawn.slice(from).filter(c => c[1].url === plate).length, 0, 'the plate is not drawn again');
  assert.ok(page.ctx().calls.some(c => c[0] === 'clearRect' && c[3] < 1920), 'a dirty rectangle is cleared, not repainted from the plate');
  // A still painting without a shimmer does not even fetch the plate (the <img> has it).
  const still = fakePage({ mode: 'still', scene, reduced: true });
  boot(still.win);
  await still.settle();
  assert.deepEqual(still.requested.sort(), ['/static/art/aurora-sprites.webp', '/static/art/aurora.json']);
  // The corner (its buttons and caption) is kept clear like the words: an actor that would pass under it is not drawn.
  const under = fakePage({ mode: 'live', corner: [0, 480, 1280, 800] });
  boot(under.win);
  await under.settle();
  for (let i = 0; i < 30 * 120; i += 1) under.frame();
  assert.equal(under.drawn.filter(c => c[1].url === '/static/art/aurora-sprites.webp').length, 0);
});

test('the engine: the drawing does not wait for the sprite sheet, and a form that changes back meanwhile is followed', async () => {
  const page = fakePage({ slow: { 'aurora-sprites.webp': 150 } });
  boot(page.win);
  await page.settle();
  assert.equal(page.life(), 'drawing', 'begun before the sheet has come');
  for (let i = 0; i < 30 * (OPENING + 2); i += 1) page.frame();
  assert.equal(page.life(), 'drawing', 'its last frame holds until the sheet is there');
  await new Promise(r => setTimeout(r, 200));
  page.frame();
  assert.equal(page.life(), 'live');
  // Turned to the phone file and straight back before the phone's files came: it ends in the form the <picture> shows.
  const turn = fakePage({ mode: 'live', slow: { 'aurora-phone.webp': 40 } });
  boot(turn.win);
  await turn.settle();
  turn.turn(true); turn.fire('resize');
  turn.turn(false); turn.fire('resize');
  await new Promise(r => setTimeout(r, 120));
  assert.equal(turn.requested.filter(u => /aurora-(desktop|phone)\.webp$/.test(u)).pop(), '/static/art/aurora-desktop.webp');
  assert.ok(turn.canvas.classList.contains('on') && turn.life() === 'live');
});

test('the engine, still (reduced motion or "Still picture"): the finished painting with its stillActors, no motion, no drawing files', async () => {
  const scene = tinyScene('shanghai');
  const page = fakePage({ mode: 'still', scene, reduced: true });
  boot(page.win);
  await page.settle();
  assert.equal(page.life(), 'still');
  assert.equal(page.pending(), 0, 'nothing moves');
  assert.equal(page.buttons.toggle.textContent, 'Play animation');
  assert.deepEqual(page.requested.sort(), ['/static/art/shanghai-desktop.webp', '/static/art/shanghai-sprites.webp', '/static/art/shanghai.json'], 'no sketch, no stage map');
  // The sheet is drawn for the still actors only: each one's frame, once, at its place.
  const still = scene.forms.desktop.stillActors, frames = scene.sprites.frames;
  const sheetDraws = page.ctx().calls.filter(c => c[0] === 'drawImage' && c[1].width === 160 && c[1].height === 60);
  assert.deepEqual(sheetDraws.map(c => c.slice(2, 6)), still.map(s => frames[s.sprite].slice(0, 4)));
  assert.deepEqual(stillPoses(scene.forms.desktop, frames).map(p => [p.x, p.y, p.sc, p.flip]), still.map(s => [s.x, s.y, s.scale, s.flip]));
  const places = page.ctx().calls.filter(c => c[0] === 'translate').map(c => c.slice(1));
  for (const s of still) assert.ok(places.some(([x, y]) => x === s.x && y === s.y), `${s.sprite} at its place`);
  // Its lights too, once each, at rest (a soft 32px dot each, as is a still actor's contact shadow).
  const dots = page.ctx().calls.filter(c => c[0] === 'drawImage' && c[1].width === 32 && c[1].height === 32);
  assert.equal(dots.length, scene.forms.desktop.lights.length + still.filter(s => s.shadow).length);
  // Several frames later nothing has been drawn again.
  const before = page.ctx().calls.length;
  for (let i = 0; i < 30; i += 1) page.frame();
  assert.equal(page.ctx().calls.length, before);
});

test('the engine follows the <picture>: when a resize switches it to the other file, the life comes back in that form', async () => {
  const page = fakePage({ mode: 'live' });
  boot(page.win);
  await page.settle();
  for (let i = 0; i < 60; i += 1) page.frame();
  page.turn(true);
  page.fire('resize');
  assert.equal(page.life(), 'live');
  assert.ok(!page.canvas.classList.contains('on'), 'the still painting shows while the other form loads');
  await new Promise(r => setTimeout(r, 30));
  assert.ok(page.canvas.classList.contains('on'));
  assert.ok(page.requested.includes('/static/art/aurora-phone.webp') && !page.requested.includes('/static/art/aurora-phone-sketch.webp'), 'the phone plate, and no drawing');
  for (let i = 0; i < 300; i += 1) page.frame();
  assert.equal(page.life(), 'live');
  assert.ok(page.pending() > 0, 'still alive');
});

test('the engine leaves the still painting when it cannot start, and when the head gave up waiting brings the life late', async () => {
  const gone = fakePage({ missing: ['/static/art/aurora.json'] });
  boot(gone.win);
  await gone.settle();
  assert.equal(gone.life(), 'late', 'the painting is shown at once');
  assert.ok(!gone.canvas.classList.contains('on') && !gone.doc.documentElement.classList.contains('life'));
  const sprites = fakePage({ mode: 'live', missing: ['aurora-sprites.webp'] });
  boot(sprites.win);
  await sprites.settle();
  assert.equal(sprites.life(), 'live');
  assert.ok(!sprites.canvas.classList.contains('on'), 'the plain picture stays');
  // The files came after the head stopped waiting (it showed the painting as it is): the life comes all the same, on
  // the clear canvas over that painting, without the drawing.
  const late = fakePage();
  boot(late.win);
  late.take('late');
  await new Promise(r => setTimeout(r, 30));
  assert.equal(late.life(), 'live');
  assert.ok(late.canvas.classList.contains('on'));
  // No 2D canvas at all: the head's wait ends at once.
  const blind = fakePage();
  blind.canvas.getContext = () => null;
  boot(blind.win);
  await new Promise(r => setTimeout(r, 30));
  assert.equal(blind.life(), 'late');
  // Without the head's decision (no JavaScript ran it, or it was refused) life.js does nothing.
  const none = fakePage({ mode: null });
  boot(none.win);
  await new Promise(r => setTimeout(r, 30));
  assert.equal(none.requested.length, 0);
});

test('the static page is listed: the palette and the Colophon (the site index), the sitemap and its own share card', async () => {
  const item = indexItem('/static/');
  assert.equal(item.title, 'Static page');
  assert.ok(!isUnlisted('/static/'));
  assert.equal(cardFor('/static/').name, 'static');
  assert.ok(existsSync(repo('workspace/og/cards/static.png')));
  const build = await readFile(repo('tools/build.mjs'), 'utf8');
  assert.match(build, /const urls = \[[^\]]*'\/static\/'\];/, 'in the sitemap');
  assert.ok(build.indexOf("await buildSharkBackground('dist');") < build.indexOf("await buildStatic('dist')") && build.indexOf("await buildStatic('dist')") < build.indexOf("await buildOg('dist');"), 'after the sharks, before the share cards');
});

// ---- The way to it: one corner link on every inner page ----

const corner = page => (page.match(/<a class="corner-link" href="\/static\/">Switch to static page<\/a>/g) || []).length;
const labelled = page => (page.match(/Switch to static page/g) || []).length;

test('every inner page has exactly one "Switch to static page" link, a real link in its header; the unlisted pages none', async () => {
  assert.equal(STATIC_SWITCH, '<div class="site-corner"><a class="corner-link" href="/static/">Switch to static page</a></div>');
  const all = [...pages()];
  const stars = [...(await renderStars()).files];
  const apps = await Promise.all([['flash/index.html', renderFlash], ['ppiano/index.html', renderPaperPiano], ['gym/index.html', renderGym], ['domainexp/index.html', renderDomainExpansion]].map(async ([file, render]) => [file, await render()]));
  const daily = await Promise.all([['daily/index.html', 'pages/index.html', '/daily/'], ['daily/eggs/index.html', 'pages/eggs.html', '/daily/eggs/']].map(async ([file, template, path]) => [file, await renderDaily(template, path)]));
  const inner = [...all.filter(([file]) => file !== 'choices/index.html'), ...stars, ...apps, ...daily];
  assert.ok(inner.length >= 39, `${inner.length} inner pages: the frame's 11, 22 GitHub stars pages, 4 apps, 2 of Daily`);
  for (const file of ['about/index.html', 'projects/index.html', 'research/index.html', 'art/index.html', 'fun/index.html', 'blog/index.html', 'video/index.html', '404.html', 'work/index.html', 'skills/index.html', 'colophon/index.html', 'github/stars/index.html', 'flash/index.html', 'ppiano/index.html', 'daily/index.html', 'daily/eggs/index.html']) assert.ok(inner.some(([f]) => f === file), file);
  for (const [file, page] of inner) {
    assert.equal(corner(page), 1, `${file}: one corner link`);
    assert.equal(labelled(page), 1, `${file}: the label once`);
    // In the header, after the seven sections and before the header's rule: early in the keyboard's order, with no
    // menu to open, and hidden wherever the header is (Paper Piano's performance view).
    const header = /<header class="site-header"[^>]*>[\s\S]*?<\/header>/.exec(page)?.[0] || '';
    assert.ok(header.includes(`</nav>\n${STATIC_SWITCH}\n<span class="rule rule--up"`), `${file}: in the header, outside the menu`);
    assert.doesNotMatch(page.slice(page.indexOf('<nav id="navigation"'), page.indexOf('</nav>', page.indexOf('<nav id="navigation"'))), /static/, `${file}: not in the menu`);
  }
  // /choices/ (unlisted, on the older look) has none; nor do the other unlisted pages' sources.
  const choices = all.find(([file]) => file === 'choices/index.html')[1];
  assert.equal(labelled(choices), 0);
  assert.doesNotMatch(choices, /href="\/static\//);
  const scan = dir => readdirSync(repo(dir), { withFileTypes: true }).flatMap(entry => {
    const path = `${dir}/${entry.name}`;
    // (Not build output or scratch folders: the HQ test builds the whole site under workspace/hq/.qa/ while this runs.)
    if (entry.isDirectory()) return /^(?:node_modules|dist|\..*)$/.test(entry.name) ? [] : scan(path);
    return /\.(?:mjs|js|html|json|css)$/.test(entry.name) ? [[path, readFileSync(repo(path), 'utf8')]] : [];
  });
  for (const [path, text] of ['workspace/hq', 'workspace/duke-stories', 'workspace/repolarisdm', 'workspace/choices'].flatMap(scan)) {
    assert.ok(!text.includes(STATIC_LINK_LABEL) && !/["']\/static\//.test(text), `${path} links the static page`);
  }
});

// The rules of portfolio.css whose selector names `part`, as [selector, body, media] (media: the @media it sits in, or '').
function rulesFor(part) {
  const out = [];
  const walk = (text, media) => {
    for (let i = 0; i < text.length;) {
      const open = text.indexOf('{', i);
      if (open < 0) break;
      let depth = 1;
      let j = open + 1;
      for (; depth && j < text.length; j += 1) depth += text[j] === '{' ? 1 : text[j] === '}' ? -1 : 0;
      const head = text.slice(i, open).trim();
      if (head.startsWith('@media')) walk(text.slice(open + 1, j - 1), head);
      else if (head.includes(part)) out.push([head, text.slice(open + 1, j - 1), media]);
      i = j;
    }
  };
  walk(portfolio.replace(/\/\*[\s\S]*?\*\//g, ''), '');
  return out;
}

test('the corner: fixed in a corner of the window in the header buttons\' plain style, a 44px target on phones, out of the way', () => {
  const rules = rulesFor('.site-corner');
  const rule = (selector, media = '') => rules.find(([head, , m]) => head === selector && m === media)?.[1] || '';
  const base = rule('html[data-look="instrument"] .site-corner');
  for (const part of ['position:fixed', 'z-index:9', 'right:max(16px,env(safe-area-inset-right))', 'bottom:max(16px,env(safe-area-inset-bottom))', 'border:1px solid var(--line-strong)', 'background:var(--paper)']) assert.ok(base.includes(part), part);
  // Below everything that must stay on top of it (the crank 29, the Canvas UI ring 30 and 31, the tablet menu 50, Flash's
  // toast 10) and above the page's own layers (the hero 0, the opening's words 1, Flash's editor 3).
  assert.ok(+/z-index:(\d+)/.exec(base)[1] < 10 && +/z-index:(\d+)/.exec(base)[1] > 3);
  const control = rule('html[data-look="instrument"] :is(.corner-link,.site-corner .motion-toggle)');
  for (const part of ['min-height:44px', 'font-family:var(--font-ui)', 'font-size:13px', 'text-decoration:none', 'color:var(--muted)']) assert.ok(control.includes(part), part);
  assert.doesNotMatch(rules.map(([, body]) => body).join(';'), /box-shadow|border-radius|text-shadow|glow|gradient|animation/, 'no glow, no pill');
  // From 1245px (where the label fits the margin on one line): in the left margin's foot, in the page scale's column,
  // no wider than the margin and the gutter less the 22px to the drawn line (and 12px of air), below the scale's foot.
  const wide = rule('html[data-look="instrument"] .site-corner', '@media(min-width:1245px)');
  for (const part of ['right:auto', 'left:max(var(--g),(100% - var(--column)) / 2 - var(--G) - var(--m))', 'bottom:16px', 'max-width:calc(var(--m) + var(--G) - 34px)']) assert.ok(wide.includes(part), part);
  assert.ok(portfolio.includes('right:calc(100% + var(--G));width:var(--m)'), 'the page scale is where the corner lines up with');
  // The scale's foot is 96px above the window's at any scroll: at the top of the page the track starts below the 78px
  // header (18 + 36 + 24), so 78 + (100vh - 174px) = 100vh - 96px; once it sticks, 32 + (100vh - 174px) is higher still.
  assert.ok(portfolio.includes('.scale-track{position:sticky;top:32px;height:calc(100vh - 174px)'), 'the scale ends 96px above the window\'s foot');
  assert.ok(78 + 174 - 78 >= 96 && 174 - 32 >= 96);
  const wideControl = rule('html[data-look="instrument"] :is(.corner-link,.site-corner .motion-toggle)', '@media(min-width:1245px)');
  assert.ok(wideControl.includes('min-height:32px'));
  // Two 32px rows and their hairlines, 16px up: 83px, under the scale's 96px (and its "100", 5px below its foot).
  assert.ok(16 + 2 * 32 + 3 + 5 <= 96);
  // A finger on a wide screen: 44px rows, and the scale's foot higher (112px) to clear them and the "100".
  const coarse = rule('html[data-look="instrument"] :is(.corner-link,.site-corner .motion-toggle)', '@media(min-width:1245px) and (pointer:coarse)');
  assert.ok(coarse.includes('min-height:44px'));
  assert.ok(rulesFor('.scale-track').some(([head, body, media]) => head === 'html[data-look="instrument"] .scale-track' && media === '@media(min-width:1245px) and (pointer:coarse)' && body.includes('height:calc(100vh - 190px)')));
  assert.ok(190 - 78 >= 16 + 2 * 44 + 3 + 5);
  // The footer keeps room at its foot so its last line is never under the corner: under 1245px the corner is 16 + 44px
  // tall, from 1245px 16px + two rows (a long pause label may wrap: 16 + 42 + 32 + 3), for a finger 16 + 44 + 44 + 3,
  // on Flash's phones 82 + 44px.
  const reserve = (media, selector = 'html[data-look="instrument"] .footer-frame') => {
    const body = rulesFor('.footer-frame').find(([head, , m]) => head === selector && m === media)?.[1] || '';
    return +(/padding-bottom:(?:max\(28px,|calc\()?(\d+)px/.exec(body)?.[1] || 0);
  };
  assert.ok(reserve('') >= 16 + 44 + 24, `narrow: ${reserve('')}`);
  assert.ok(reserve('@media(min-width:1245px)') >= 16 + 42 + 32 + 3 + 24, `wide: ${reserve('@media(min-width:1245px)')}`);
  assert.ok(reserve('@media(min-width:1245px) and (pointer:coarse)') >= 16 + 44 + 44 + 3 + 24);
  assert.ok(reserve('@media(max-width:800px)', 'html[data-look="instrument"] body:has(.panel-footer) .footer-frame') >= 82 + 44 + 24);
  // Focus is scrolled clear of the corner: the page keeps its band free at the window's foot (WCAG 2.4.11).
  const padding = (media, selector = 'html[data-look="instrument"]') => Math.max(0, ...rulesFor('html[data-look="instrument"]').filter(([head, , m]) => head === selector && m === media).map(([, body]) => +(/scroll-padding-bottom:(\d+)px/.exec(body)?.[1] || 0)));
  assert.ok(padding('') >= 16 + 44 + 16);
  assert.ok(padding('@media(min-width:1245px)') >= 16 + 42 + 32 + 3 + 16);
  assert.ok(padding('@media(min-width:1245px) and (pointer:coarse)') >= 16 + 44 + 44 + 3 + 16);
  assert.ok(padding('@media(max-width:800px)', 'html[data-look="instrument"]:has(.panel-footer)') >= 82 + 44 + 16);
  // The app pages: Flash's corner keeps off its editor's footer (Export at its right end): above it on phones, in the
  // bottom left from 801px. The other apps' main action is at their panel's left: from 1245px the corner is bottom right.
  assert.ok(rule('html[data-look="instrument"] body:has(.panel-footer) .site-corner', '@media(min-width:801px) and (max-width:1244px)').includes('right:auto;left:max(16px,env(safe-area-inset-left))'));
  assert.ok(rule('html[data-look="instrument"] body:has(.app-panel):not(:has(.panel-footer)) .site-corner', '@media(min-width:1245px)').includes('left:auto;right:max(16px,env(safe-area-inset-right))'));
  // Flash's phone editor keeps its footer at the window's foot (66px): the corner stands above it there.
  assert.ok(rule('html[data-look="instrument"] body:has(.panel-footer) .site-corner', '@media(max-width:800px)').includes('bottom:calc(82px + env(safe-area-inset-bottom))'));
  const flash = readFileSync(repo('workspace/flash/editor.css'), 'utf8');
  assert.match(flash, /\.panel-footer\{position:sticky;bottom:0;min-height:66px;/);
  // Gone in print; gone with the header in Paper Piano's performance view (the corner is in the header).
  assert.ok(portfolio.includes('html[data-look="instrument"] :is(.motion-toggle,.site-corner){display:none}'));
  assert.match(readFileSync(repo('workspace/ppiano/style.css'), 'utf8'), /\.performing :is\(\.site-header,/);
  // The pause, when it joins the corner, reads like the link; pressed, it is ink on an aurora underline.
  assert.ok(rule('html[data-look="instrument"] .site-corner .motion-toggle+.corner-link').includes('border-top:1px solid var(--line)'));
  assert.ok(rule('html[data-look="instrument"] .site-corner .motion-toggle[aria-pressed="true"]').includes('text-decoration-color:var(--accent)'));
});

test('motion.js puts the visitor\'s pause in the corner from 1280px, and back in the footer\'s last line below that', async () => {
  assert.equal(CORNER_GROUP, '(min-width: 1280px)');
  const source = await readFile(repo('workspace/motion/motion.js'), 'utf8');
  assert.match(source, /foot\.append\(toggle\);\n    const corner = doc\.querySelector\('\.site-corner'\);\n    if \(!corner\) return;\n    const wide = media\(CORNER_GROUP\);\n    const place = \(\) => \(wide\.matches \? corner\.prepend\(toggle\) : foot\.append\(toggle\)\);\n    place\(\);\n    wide\.addEventListener\?\.\('change', place\);/);
});
