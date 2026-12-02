// The static page (/static/, workspace/static) and the way to it from every inner page (frame()'s corner link).
// The page: truly static (one HTML file, one stylesheet, one inline switch, one painting), whole without JavaScript,
// its words the site's own, its text at 7:1 over any painting, and a different painting on each load. The corner: one
// real link on every page of the instrument look, none on the unlisted pages, always on screen and out of the way.
// The tests that read the paintings themselves fail until the painters deliver them (workspace/static/art/).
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
  CONTACT_LINKS, FULL_SITE, artFiles,
} from '../workspace/static/page.mjs';
import { buildStatic, checkArt, STATIC_ART, ART_DIR, webpSize } from '../workspace/static/build.mjs';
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
// history entry: a reload keeps its state). Returns the scene, the preloads, and what is added once the document is parsed.
function load(storage, random = Math.random, history = undefined) {
  const script = /<script>([\s\S]*?)<\/script>/.exec(head)[1];
  const attrs = {};
  const links = [];
  const added = [];
  const ready = [];
  const math = Object.create(Math);
  math.random = random;
  const templates = Object.fromEntries(SCENE_KEYS.filter(k => k !== DEFAULT_SCENE).map(k => [`scene-${k}`, { content: { cloneNode: deep => ({ deep, key: k }) } }]));
  const document = {
    documentElement: { setAttribute: (k, v) => { attrs[k] = v; } },
    head: { appendChild: node => links.push(node) },
    body: { appendChild: node => added.push(node) },
    createElement: tag => ({ tag }),
    getElementById: id => templates[id] || null,
    addEventListener: (type, fn) => { if (type === 'DOMContentLoaded') ready.push(fn); },
  };
  const context = { document, localStorage: storage, Math: math };
  if (history !== undefined) context.history = history;
  vm.runInNewContext(script, context);
  for (const fn of ready) fn();
  return { scene: attrs['data-scene'], links, added };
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

// ---- The page ----

test('the page is static and light: one small HTML file, one stylesheet, the inline switch, no module, no canvas, no other host', () => {
  assert.ok(Buffer.byteLength(html) < 12 * 1024, `${Buffer.byteLength(html)} bytes`);
  assert.match(html, /^<!doctype html>\n<html lang="en" data-scene="shanghai">\n<head>\n<meta charset="UTF-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">/);
  assert.equal((html.match(/<script\b/g) || []).length, 1, 'one script');
  assert.doesNotMatch(html, /<script\b[^>]*\ssrc=|type="module"|<canvas|<iframe|<video|<audio|<svg|@font-face|\.woff|data-look=|data-reveal|motion|skyfield|ascii-sharks|\/portfolio\.(?:css|js)|palette/i);
  assert.deepEqual([...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(m => m[1]), ['/static/static.css']);
  // What the page loads is all on this site; the only other hosts it names are where the contact links go.
  for (const m of html.matchAll(/\s(?:src|srcset)="([^"]+)"/g)) assert.match(m[1], /^\/(?!\/)/, m[1]);
  const elsewhere = [...html.matchAll(/href="(https?:[^"]+)"/g)].map(m => m[1]).filter(href => !href.startsWith(SITE));
  assert.deepEqual(elsewhere, [LINKS.github, LINKS.linkedin, LINKS.x]);
  assert.doesNotMatch(css, /url\(|@import|@font-face/, 'the stylesheet fetches nothing');
  assert.ok(statSync(repo('workspace/static/static.css')).size < 8 * 1024, 'the stylesheet is small');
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
});

test('two paintings, one fetched: the default live and lazy, the other in a template; the phone file for tall windows, sizes declared, alt text that describes it', () => {
  const figure = /<figure class="scene scene--(\w+)">\n<picture>\n<source media="([^"]+)" srcset="([^"]+)" width="(\d+)" height="(\d+)">\n<img src="([^"]+)" alt="([^"]+)" width="(\d+)" height="(\d+)" loading="lazy" decoding="async" fetchpriority="high">\n<\/picture>\n<\/figure>/g;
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
  assert.match(STATIC_SCENES[0].alt, /Shanghai.*Huangpu.*Oriental Pearl Tower.*Lujiazui.*Bund.*clock tower.*domed bank.*water/);
  assert.match(STATIC_SCENES[1].alt, /northern lights.*sea ice.*polar bear/);
  // After the column in the markup (read after the words), behind it on screen, covering the window from its bottom right.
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
  // The caption sits on a feathered patch of night (.84 at its core); --muted over white there is still 4.5:1.
  assert.ok(css.includes('radial-gradient(farthest-side,rgb(12 11 25 / .84) 72%,rgb(12 11 25 / 0))'));
  assert.ok(contrast([182, 178, 200], NIGHT.map(c => c * 0.84 + 255 * 0.16)) >= 4.5);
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
  // No glow, no pill, no animation, no gradient on text.
  assert.doesNotMatch(css, /box-shadow|text-shadow|border-radius|animation|transition|filter|backdrop|background-clip/);
});

// ---- The paintings, as the painters deliver them (fail until workspace/static/art/ holds all four) ----

test('the paintings: four WebPs at the contract sizes, within budget', async () => {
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
  const webps = readdirSync(ART_DIR).filter(f => f.endsWith('.webp')).sort();
  assert.deepEqual(webps, STATIC_ART.map(a => a.file).sort(), 'nothing else in art/ (a painting not in the contract would never ship)');
  assert.deepEqual(await checkArt(), []);
});

// A WebP header only (VP8X: canvas size), enough for the build's size check.
const fakeWebp = (width, height, bytes = 30_000) => {
  const buf = Buffer.alloc(bytes);
  buf.write('RIFF', 0, 'ascii'); buf.writeUInt32LE(bytes - 8, 4); buf.write('WEBP', 8, 'ascii'); buf.write('VP8X', 12, 'ascii');
  buf.writeUInt32LE(10, 16); buf.writeUIntLE(width - 1, 24, 3); buf.writeUIntLE(height - 1, 27, 3);
  return buf;
};

test('buildStatic writes the page with whatever paintings there are, and reports what is missing, wrong or too heavy', async t => {
  const out = await mkdtemp(join(tmpdir(), 'static-out-'));
  const art = await mkdtemp(join(tmpdir(), 'static-art-'));
  t.after(() => Promise.all([rm(out, { recursive: true, force: true }), rm(art, { recursive: true, force: true })]));
  assert.deepEqual(webpSize(fakeWebp(2400, 1500)), { width: 2400, height: 1500 });
  // None yet: the page and its stylesheet are still written, and all four are reported.
  let problems = await buildStatic(out, { art });
  assert.equal(await readFile(join(out, 'static/index.html'), 'utf8'), html);
  assert.equal(await readFile(join(out, 'static/static.css'), 'utf8'), css);
  assert.equal(problems.length, 4);
  assert.ok(problems.every(p => p.startsWith('missing: workspace/static/art/')));
  // All four, one the wrong size and one too heavy.
  await writeFile(join(art, 'shanghai-desktop.webp'), fakeWebp(2400, 1500));
  await writeFile(join(art, 'shanghai-phone.webp'), fakeWebp(1080, 1920));
  await writeFile(join(art, 'aurora-desktop.webp'), fakeWebp(1920, 1200));
  await writeFile(join(art, 'aurora-phone.webp'), fakeWebp(1080, 1920, 300_000));
  problems = await buildStatic(out, { art });
  assert.deepEqual(problems, [
    'wrong size: workspace/static/art/aurora-desktop.webp is 1920x1200, the page declares 2400x1500',
    'over budget: workspace/static/art/aurora-phone.webp is 300000 bytes, at most 260000',
  ]);
  assert.deepEqual((await readdir(join(out, 'static/art'))).sort(), STATIC_ART.map(a => a.file).sort(), 'every file there is is copied');
  await writeFile(join(art, 'aurora-desktop.webp'), fakeWebp(2400, 1500));
  await writeFile(join(art, 'aurora-phone.webp'), fakeWebp(1080, 1920));
  assert.deepEqual(await buildStatic(out, { art }), []);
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
