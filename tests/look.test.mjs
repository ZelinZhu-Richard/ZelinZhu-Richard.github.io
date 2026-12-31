// The instrument look (site/DESIGN.md): its tokens meet the contrast the design promises on every
// background text can sit on, it sets one plain sans with a clear type scale and loads no font file,
// its margin decoration stays decoration (and off small screens), and every public page wears it: Research
// first, then (the rollout) About, Projects, Art, Fun, the Neon Rain page, Work and 404, which are checked page by
// page at the end of this file, Daily's two pages, which workspace/daily builds from the same chrome, and the 22 GitHub
// stars pages, which workspace/github-stars builds with instrumentPage() (site/pages.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { inflateSync } from 'node:zlib';
import { pages, LOOKS, MOTION_BOOT, SCENES, TRACE_SVG, yearOf, scenePicture, pathSeed, HERO_KEYS, HERO_SIZES, HERO_SIZES_COMPACT, HERO_SIZES_FOLDER, heroScene } from '../site/pages.mjs';
import { TIMING, arrivalPlan } from '../workspace/motion/motion.js';
import { orrery, skySides, pageScale, marginNote, noteFilter, notePlot, noteYears, noteOrbits } from '../site/ornament.mjs';
import { ABOUT, EXPERIENCE, PROJECTS } from '../site/content.mjs';
import { videoPage } from '../workspace/video/page.mjs';
import { indexGroup } from '../workspace/palette/index.mjs';
import { renderPage as renderDaily } from '../workspace/daily/build.mjs';
import { renderStars } from '../workspace/github-stars/build.mjs';
import { folderUrl } from '../workspace/github-stars/research-model.js';
import { renderFlash } from '../workspace/flash/build.mjs';
import { renderPaperPiano } from '../workspace/ppiano/build.mjs';
import { renderGym } from '../workspace/gym/build.mjs';
import { renderDomainExpansion } from '../workspace/domainexp/build.mjs';

const css = await readFile(new URL('../public/portfolio.css', import.meta.url), 'utf8');
const scoped = css.slice(css.indexOf('html[data-look="instrument"]{'));
// Every page the frame builds on the instrument look: all of them but the unlisted /choices/.
const instrumentPages = () => [...pages()].filter(([, html]) => /^<!doctype html>\n<html lang="en" data-look="instrument">\n/.test(html));
// The 22 GitHub stars pages as built (workspace/github-stars/build.mjs renderStars(), from its saved snapshots), [file, html].
let starsCache = null;
const starsBuilt = async () => (starsCache ||= (await renderStars()).files);
// The four app pages as built (each folder's build.mjs, instrumentPage() round its own index.html; tests/app-pages.test.mjs
// checks their frame and panel), [file, html].
let appsCache = null;
const appsBuilt = async () => (appsCache ||= await Promise.all([['flash/index.html', renderFlash], ['ppiano/index.html', renderPaperPiano], ['gym/index.html', renderGym], ['domainexp/index.html', renderDomainExpansion]].map(async ([file, render]) => [file, await render()])));
// A compact opening (opening--compact, and opening--folder with it) sets its own picture width, title size and measure
// in rules that come after the base ones in portfolio.css, as Research's sets its bleed; resolve() takes the last match,
// so a page's variant wins where it has a rule of its own and the base holds elsewhere.
const VARIANT = {
  '.opening': c => `.${c}`,
  '.hero-art': c => `.${c} .hero-art`,
  'html[data-look="instrument"] .opening h1': c => `html[data-look="instrument"] .${c} h1`,
  'html[data-look="instrument"] .opening--art h1': c => `html[data-look="instrument"] .${c}.opening--art h1`,
};
const variant = (classes, base) => [base, ...classes.filter(c => /^opening--(?:research|compact|folder)$/.test(c)).map(VARIANT[base])];
const TITLE = 'html[data-look="instrument"] .opening h1';
// The classes of a page's opening.
const openingClasses = html => /<section class="(opening[^"]*)"/.exec(html)?.[1].split(' ') || [];

// The declarations of one rule, by its exact selector, as { name: value }.
function block(selector) {
  const start = css.indexOf(`${selector}{`);
  assert.ok(start >= 0, `portfolio.css has ${selector}`);
  const body = css.slice(start + selector.length + 1, css.indexOf('}', start));
  return Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*([^;]+?)\s*(?:;|$)/g)].map(m => [m[1], m[2]]));
}
const night = block('html[data-look="instrument"]');
const paper = { ...night, ...block('html[data-look="instrument"][data-theme="paper"]') };

// Colours as [r, g, b, a] from #rrggbb or rgb(r g b / a).
function colour(value) {
  const hex = /^#([0-9a-f]{6})$/i.exec(value);
  if (hex) return [0, 2, 4].map(i => parseInt(hex[1].slice(i, i + 2), 16)).concat(1);
  const rgb = /^rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)$/.exec(value);
  assert.ok(rgb, `cannot read the colour ${value}`);
  return [+rgb[1], +rgb[2], +rgb[3], +rgb[4]];
}
const over = (top, under) => top.slice(0, 3).map((c, i) => c * top[3] + under[i] * (1 - top[3])).concat(1);
const linear = c => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const luminance = ([r, g, b]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
export const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

// Every background text sits on. The sky is a gradient, so its three stops; the aurora haze at its strongest
// (both hazes over the top of the sky); the publication plate with a grid dot under the text; chart paper
// where its two grid lines cross. In the wide margins (night only) the page scale's labels and the notes'
// captions sit on the margin sky (skySides() in site/ornament.mjs), so three more, each at its strongest
// and over the lightest sky colour that can be under it:
// - the Milky Way where its haze and core overlap, over the bottom of the sky. The top hazes never reach it:
//   they fade out by 31% of the window's width from its left edge and by 25% of its height from the top.
// - the aurora curtain where a ray's brightest part lies over the glow (rays never overlap one another, see
//   below), over the bottom of the sky. That part sits below the middle of the window, under no top haze.
// - the top right, where the rays' violet tops reach up under both top hazes, over the middle of the sky.
// 'sky top' is the darkest background; the aurora curtain is the lightest.
export function backgrounds(t, theme) {
  const c = name => colour(t[name]);
  const list = { 'sky top': c('--sky-top'), 'sky middle': c('--sky-mid'), 'sky bottom': c('--sky-bottom'), paper: c('--paper'), card: c('--card'), inset: c('--inset'), 'card + dot': over(c('--dot'), c('--card')) };
  if (theme === 'night') {
    const hazes = under => over(c('--haze-violet'), over(c('--haze-green'), under));
    list['sky + aurora haze'] = hazes(c('--sky-top'));
    list['margin: Milky Way at its strongest'] = over(c('--milkyway-core'), over(c('--milkyway'), c('--sky-bottom')));
    list['margin: aurora curtain at its strongest'] = over(c('--aurora'), over(c('--aurora-glow'), c('--sky-bottom')));
    list['margin: top right, hazes over the rays\' tops'] = hazes(over(c('--aurora-high'), c('--sky-mid')));
    // The live sky (workspace/skyfield, html.sky-live): in the quiet zones no pixel is brighter than its ceiling, a
    // relative luminance of 0.018; --sky-ceiling is a colour at least that bright. The reading column's text sits on
    // it directly (no scrim); the header, the page scale and the notes have the night scrim over it as well.
    list['live sky: its ceiling, no scrim (the reading column)'] = c('--sky-ceiling');
    list['live sky: its ceiling under the scrim'] = over(c('--scrim'), c('--sky-ceiling'));
  }
  if (theme === 'paper') list['paper + grid lines'] = over(c('--grid-fine'), over(c('--grid'), c('--paper')));
  return list;
}
// Body text at least 7:1 (WCAG AAA); labels and links at least 4.5:1 (AA for small text).
export const MINIMUM = { '--ink': 7, '--muted': 7, '--faint': 4.5, '--accent': 4.5 };

test('every text token meets its contrast on every background, night and chart paper', () => {
  for (const [theme, tokens] of [['night', night], ['paper', paper]]) {
    for (const [name, minimum] of Object.entries(MINIMUM)) {
      for (const [where, bg] of Object.entries(backgrounds(tokens, theme))) {
        const ratio = contrast(colour(tokens[name]), bg);
        assert.ok(ratio >= minimum, `${theme}: ${name} on ${where} is ${ratio.toFixed(2)}:1, under ${minimum}:1`);
      }
    }
  }
});

test('amber and violet are never text colours, and the accent is the one bright colour for text', () => {
  // Text colour (color:) may use the text tokens, the accent and the paper colour (inverted controls) only.
  for (const [, value] of scoped.matchAll(/(?<![\w-])color:([^;}]+)/g)) {
    assert.doesNotMatch(value, /--amber|--violet|--line/, `color:${value}`);
  }
  // Soft light comes from gradient hazes only (the sky, its aurora haze, and the margins' Milky Way and aurora,
  // whose tokens the contrast test above covers). No glass, glow, blur or gradient text.
  assert.doesNotMatch(scoped, /backdrop-filter|text-shadow|box-shadow:(?!none)|background-clip:text|(?<![\w-])filter:[^;}]*blur/, 'no glass, glow, blur or gradient text');
  for (const name of ['--milkyway', '--milkyway-edge', '--milkyway-core', '--aurora', '--aurora-high', '--aurora-glow']) {
    assert.ok(colour(night[name])[3] <= 0.1, `${name} stays a haze (alpha at most .1)`);
  }
});

test('amber is the orrery sun only: once per screen', () => {
  const amber = [...scoped.matchAll(/([^{}]+)\{[^}]*var\(--amber\)/g)].map(m => m[1].trim());
  assert.deepEqual(amber, ['.orrery .o-halo', '.orrery .o-sun']);
});

// ---- Type ----
// A selector list split at its top-level commas (":is(h1,h2,h3)" stays whole).
const selectorList = head => {
  const out = [''];
  let depth = 0;
  for (const ch of head) {
    depth += ch === '(' ? 1 : ch === ')' ? -1 : 0;
    if (ch === ',' && !depth) out.push('');
    else out[out.length - 1] += ch;
  }
  return out.map(s => s.trim());
};
// The CSS rules as { media, selectors, declarations } in source order (@supports blocks are read as true).
function cssRules(source) {
  const out = [];
  const walk = (text, media) => {
    for (let i = 0; i < text.length;) {
      const open = text.indexOf('{', i);
      if (open < 0) break;
      let depth = 1;
      let j = open + 1;
      for (; depth && j < text.length; j++) depth += text[j] === '{' ? 1 : text[j] === '}' ? -1 : 0;
      const head = text.slice(i, open).trim();
      const body = text.slice(open + 1, j - 1);
      if (head.startsWith('@media')) walk(body, [media, head.slice(6).trim()].filter(Boolean).join(' and '));
      else if (head.startsWith('@supports')) walk(body, media);
      else if (!head.startsWith('@')) out.push({ media, selectors: selectorList(head), declarations: Object.fromEntries(body.split(';').map(d => d.split(/:(.*)/s).map(s => s.trim())).filter(d => d[0] && d[1] !== undefined)) });
      i = j;
    }
  };
  walk(source.replace(/\/\*[\s\S]*?\*\//g, ''), '');
  return out;
}
const RULES = cssRules(css);
// Domain Expansion's stylesheet sets its title a size smaller on phones and its Chinese name under it (.title-aside):
// its rules for its own opening's h1, after portfolio.css's as the page loads them. resolve() reads them only for those
// selectors, which no other page has.
const DOMAIN_H1 = 'html[data-look="instrument"] .domain-page .opening h1';
const DOMAIN_ASIDE = `${DOMAIN_H1} .title-aside`;
const PAGE_RULES = cssRules(await readFile(new URL('../workspace/domainexp/style.css', import.meta.url), 'utf8')).filter(rule => rule.selectors.some(s => s === DOMAIN_H1 || s === DOMAIN_ASIDE));
// A screen of this width: no print, no forced colours, motion welcome, a mouse.
function screenMatches(media, width) {
  if (!media) return true;
  if (/\bprint\b|forced-colors:active|prefers-reduced-motion:reduce/.test(media)) return false;
  return [...media.matchAll(/\((min|max)-width:(\d+)px\)/g)].every(([, side, px]) => (side === 'min' ? width >= +px : width <= +px));
}
// The value a property takes for these selectors at a window width: the last matching rule in the file.
// (The instrument rules come after the legacy ones and are more specific, so source order is the cascade here.)
export function resolve(selectors, property, width) {
  let value;
  for (const rule of [...RULES, ...PAGE_RULES]) if (rule.selectors.some(s => selectors.includes(s)) && screenMatches(rule.media, width) && property in rule.declarations) value = rule.declarations[property];
  return value;
}
// px for a length like "18px" or "clamp(56px,34px + 3.8vw,104px)" at a window width (and height, for vh).
export function px(value, width, height = 900) {
  const js = value.replace(/(\d*\.?\d+)vw/g, (_, n) => `(${n}*${width / 100})`).replace(/(\d*\.?\d+)s?vh/g, (_, n) => `(${n}*${height / 100})`).replace(/(\d*\.?\d+)px/g, '$1')
    .replace(/clamp\(/g, 'clamp(').replace(/\bcalc\(/g, '(').replace(/\bmin\(/g, 'Math.min(').replace(/\bmax\(/g, 'Math.max(');
  assert.match(js, /^[\d.\s+\-*/(),a-zA-Z]*$/, `cannot read the length ${value}`);
  return Function('clamp', `return ${js}`)((lo, v, hi) => Math.min(Math.max(lo, v), hi));
}
export const TYPE = {
  title: ['html[data-look="instrument"] h1'],
  'section heading': ['html[data-look="instrument"] h2'],
  'entry heading': ['html[data-look="instrument"] h3'],
  body: ['html[data-look="instrument"] body'],
  label: ['.chapter-rail .dial'],
};
export const WIDTHS = [360, 768, 1100, 1280, 1440, 1728, 1920];

test('one plain sans: no serif, no italic display, no font file to load', () => {
  for (const name of ['--font-display', '--font-body']) {
    assert.match(night[name], /^-apple-system,BlinkMacSystemFont,"SF Pro (?:Display|Text)","Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif$/, name);
  }
  assert.equal(night['--font-ui'], 'var(--font-body)');
  assert.doesNotMatch(scoped, /font-style:italic|Ibarra|Neoris|Iowan|Georgia|serif"/, 'italic only where <em> asks for it');
  assert.doesNotMatch(css, /@font-face\{\s*font-family:"Ibarra/, 'portfolio.css no longer declares the homepage name face');
  assert.equal(resolve(['html[data-look="instrument"] :is(h1,h2,h3)'], 'font-weight', 1440), '600');
  assert.equal(LOOKS.instrument.font, undefined);
  // The trial fonts are retired from every page on this look: none preloads a font or names one, and only the unlisted
  // /choices/ (kept exactly as it was, on the older look) still preloads TT Neoris. The files stay on disk (public/_nuxt/).
  for (const [file, html] of instrumentPages()) {
    const head = html.slice(0, html.indexOf('<body'));
    assert.doesNotMatch(head, /<link rel="preload"[^>]*as="font"/, `${file} preloads no font`);
    // (The Colophon may name the faces in its prose; no page may load or declare them.)
    assert.doesNotMatch(head, /Neoris|Seasons|ibarra/i, file);
    assert.doesNotMatch(html, /@font-face|font-family:[^;"]*(?:Neoris|Seasons)/i, file);
  }
  assert.match(pages().get('choices/index.html'), /<link rel="preload" href="\/_nuxt\/TTNeorisTrialRegular\.CykOY4gR\.ttf"/, '/choices/ keeps its look');
});

test('no stylesheet an instrument page loads asks for a trial font, and every token it reads is set on the look', async () => {
  // A @font-face file is fetched only when some text is set in that face. portfolio.css still declares Neoris and The
  // Seasons for the pages on the older look; on this look --font-display and --font-body are the system sans, so the
  // faces are reached only if a page's own stylesheet names them: none may. Each token such a stylesheet reads must be
  // set under html[data-look="instrument"] (portfolio.css maps the older look's tokens there), so nothing falls through
  // to the older look's colours, or be its own (declared in the same file, or set inline by its script).
  const declared = new Set(RULES.filter(rule => rule.selectors.some(s => s.startsWith('html[data-look="instrument"]'))).flatMap(rule => Object.keys(rule.declarations).filter(name => name.startsWith('--'))));
  for (const name of ['--ink', '--muted', '--faint', '--line', '--accent', '--card', '--paper', '--paper-2', '--stage', '--on-stage', '--shadow', '--accent-soft', '--ok', '--warn', '--danger', '--font-display', '--font-body', '--font-mono', '--font-ui']) assert.ok(declared.has(name), `${name} is set on the instrument look`);
  // Set inline by workspace/tag-bubbles/bubbles.js on each droplet.
  const INLINE = new Set(['--c', '--dx', '--dy']);
  const sheets = new Set();
  for (const [, html] of instrumentPages()) for (const [, href] of html.matchAll(/<link rel="stylesheet" href="\/([\w-]+\/[\w.-]+\.css)">/g)) sheets.add(href);
  assert.ok(sheets.has('portrait/portrait.css') && sheets.has('tag-bubbles/bubbles.css') && sheets.has('video/style.css'), [...sheets].join(', '));
  for (const href of sheets) {
    const text = (await readFile(new URL(`../workspace/${href}`, import.meta.url), 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(text, /@font-face|Neoris|Seasons/i, `${href} asks for a trial font`);
    const own = new Set([...text.matchAll(/(--[\w-]+)\s*:/g), ...text.matchAll(/@property\s+(--[\w-]+)/g)].map(m => m[1]));
    for (const [, name] of text.matchAll(/var\((--[\w-]+)/g)) assert.ok(declared.has(name) || own.has(name) || INLINE.has(name), `${href} reads ${name}, which the instrument look does not set`);
  }
});

test('the type scale keeps title, section heading, entry heading, body and label clearly apart at every width', () => {
  const steps = [['title', 'section heading', 1.6], ['section heading', 'entry heading', 1.25], ['entry heading', 'body', 1.15], ['body', 'label', 1.35]];
  for (const width of WIDTHS) {
    const size = Object.fromEntries(Object.entries(TYPE).map(([role, selectors]) => [role, px(resolve(selectors, 'font-size', width), width)]));
    for (const [big, small, ratio] of steps) {
      assert.ok(size[big] / size[small] >= ratio, `${width}px: ${big} ${size[big].toFixed(1)}px is not ${ratio}× ${small} ${size[small].toFixed(1)}px`);
    }
  }
  // Large type tracks tighter; reading text stays at 1.6 and about 65 characters.
  for (const [selector, tracking] of [['html[data-look="instrument"] h1', -0.03], ['html[data-look="instrument"] h2', -0.015]]) {
    assert.ok(parseFloat(resolve([selector], 'letter-spacing', 1440)) <= tracking, selector);
  }
  assert.equal(resolve(['html[data-look="instrument"] body'], 'line-height', 1440), '1.6');
  assert.equal(resolve(['.role-desc'], 'max-width', 1440), '34em');
});

// ---- The margins ----
test('the margin decoration is wide-screen only: gone under 1100px, notes from 1280px', () => {
  const display = (selector, width) => resolve([selector, `html[data-look="instrument"] ${selector}`, `html[data-look="instrument"]:not([data-theme="paper"]) ${selector}`], 'display', width);
  for (const width of [360, 768, 1099]) for (const part of ['.sky-sides', '.page-scale', '.margin-note']) assert.equal(display(part, width), 'none', `${part} at ${width}px`);
  for (const width of [1100, 1279]) {
    assert.equal(display('.sky-sides', width), 'block');
    assert.equal(display('.page-scale', width), 'block');
    assert.equal(display('.margin-note', width), 'none', `notes at ${width}px`);
  }
  for (const width of WIDTHS.filter(w => w >= 1280)) for (const part of ['.sky-sides', '.page-scale', '.margin-note']) assert.equal(display(part, width), 'block', `${part} at ${width}px`);
  // Decoration ignores the pointer; the page scale is the one part that can be used.
  for (const selector of ['.sky-side', 'html[data-look="instrument"] .margin-note']) assert.equal(resolve([selector], 'pointer-events', 1440), 'none', selector);
});

test('the margins sky is static decoration: hidden, deterministic, gradients and dots only, rays that never overlap', () => {
  const sky = skySides();
  assert.equal(skySides(), sky);
  assert.match(sky, /^<div class="sky-sides" aria-hidden="true">/);
  assert.doesNotMatch(sky, /<filter|blur|<image|<text|<a |href=|<animate|<script|amber/i);
  const [left, right] = sky.split('<svg').slice(1);
  assert.match(left, /class="sky-side sky-side--left"[^>]*preserveAspectRatio="xMinYMid slice"/);
  assert.match(left, /id="sky-mw"/, 'the Milky Way is on the left');
  assert.match(right, /id="sky-ray"/, 'the aurora is on the right');
  for (const side of [left, right]) {
    assert.ok((side.match(/h0/g) || []).length >= 150, 'a real star field');
    assert.equal(new Set([...side.matchAll(/stroke-width="([\d.]+)"/g)].map(m => m[1])).size, 3, 'three sizes');
    assert.match(side, /fill-opacity=".55"/, 'a few four-point glints');
  }
  const rays = [...right.matchAll(/<ellipse cx="([\d.]+)" cy="[\d.]+" rx="([\d.]+)"[^>]*opacity=/g)].map(m => [+m[1] - +m[2], +m[1] + +m[2]]).sort((a, b) => a[0] - b[0]);
  assert.ok(rays.length >= 8, 'a curtain of rays');
  rays.slice(1).forEach(([from], i) => assert.ok(from >= rays[i][1], 'aurora rays do not overlap, so the haze is never stronger than the contrast test assumes'));
});

test('the page scale is a real nav of the page sections, in order, evenly spread until the script measures', () => {
  const research = pages().get('research/index.html');
  const nav = research.slice(research.indexOf('<nav class="page-scale"'), research.indexOf('</nav>', research.indexOf('<nav class="page-scale"')));
  assert.match(nav, /^<nav class="page-scale" aria-label="Page scale">/);
  const marks = [...nav.matchAll(/<li style="--at:([\d.]+)"><a href="#([\w-]+)"><span class="scale-n">(03\.\d)<\/span> <span class="scale-name">([^<]+)<\/span><\/a><\/li>/g)].map(m => [+m[1], m[2], m[3], m[4]]);
  assert.deepEqual(marks, [[0.2, 'experience', '03.1', 'Experience'], [0.4, 'publications', '03.2', 'Publication'], [0.6, 'methods', '03.3', 'In projects'], [0.8, 'tools', '03.4', 'Tools']]);
  for (const [, id] of marks) assert.ok(research.includes(`<section id="${id}" class="chapter"`), id);
  assert.match(nav, /<p class="scale-numerals" aria-hidden="true">/);
  assert.match(nav, /<span class="scale-cursor" aria-hidden="true"><\/span>/);
  assert.equal(pageScale([{ id: 'a"b', n: '1', name: '<x>' }]).includes('href="#a&quot;b"'), true, 'escaped');
  // The script that brings it to life: in portfolio.js, guarded, so pages without a scale are untouched.
  return readFile(new URL('../public/portfolio.js', import.meta.url), 'utf8').then(js => {
    assert.match(js, /document\.querySelector\('\.page-scale'\)/);
    assert.match(js, /aria-current', 'location'/);
  });
});

test('margin notes are hidden drawings with a plain caption, one per Research chapter, numbers from the data', () => {
  const research = pages().get('research/index.html');
  const notes = [...research.matchAll(/<div class="margin-note" aria-hidden="true" data-reveal="plot">([\s\S]*?)<\/div>\n<\/section>/g)].map(m => m[1].trim());
  assert.equal(notes.length, 4, 'one note per chapter, inside it');
  for (const note of notes) {
    assert.doesNotMatch(note, /<a |href=|<text|<image|<filter|amber|accent/);
    assert.match(note, /<p class="note-cap"><span>Fig\. \d<\/span> [^<]+\.<\/p>$/);
  }
  assert.match(notes[2], /<p class="note-axis" style="--years:2"><span>2025<\/span><span>2026<\/span><\/p>/);
  assert.match(notes[3], /AI &amp; ML \(8\), Languages \(4\), Tooling \(2\)\./);
  for (const draw of [noteFilter, notePlot, () => noteYears([[2025, 2026]]), () => noteOrbits([3, 2])]) assert.equal(draw(), draw(), 'deterministic');
  assert.throws(() => noteYears([[2026, 2025]]), /Not a year span/);
  assert.match(marginNote('Fig. 9', 'A & B.', ''), /<span>Fig\. 9<\/span> A &amp; B\./);
  // The drawing sits in the window motion.js opens from left to right (the caption stays outside it).
  for (const note of notes) assert.match(note, /^<div class="note-plot"><div>\n<svg class="note-fig"[\s\S]*<\/div><\/div>\n<p class="note-cap">/);
});

test('the orrery is decoration: hidden from assistive technology, deterministic, one amber sun', () => {
  const svg = orrery(2);
  assert.equal(orrery(2), svg);
  assert.notEqual(orrery(3), svg, 'each section has its own variant');
  assert.match(svg, /^<svg class="orrery" viewBox="-200 -200 400 400" width="400" height="400" aria-hidden="true" focusable="false" data-phase="\d+(?:\.\d+)?" data-reveal="orrery">/);
  assert.equal(svg.match(/class="o-sun"/g).length, 1);
  assert.doesNotMatch(svg, /<text|<image|href=|<animate|<script/, 'no text, images, links or SMIL inside');
});

test('the orrery has the parts the motion system turns, and its still drawing is where the motion starts', () => {
  for (const variant of [0, 2, 5]) {
    const svg = orrery(variant);
    // The dial (turned by the scroll), the equator and the ecliptic (tilted by the pointer), the planet on its orbit.
    for (const part of ['<g class="o-dial-g">', '<g class="o-eq">', '<g class="o-ecl">', 'class="o-planet"', 'class="o-ring o-sphere"']) assert.ok(svg.includes(part), `${variant}: ${part}`);
    // data-phase is the planet's angle on the front half of its orbit; the still drawing puts it exactly there.
    const phase = +svg.match(/data-phase="([\d.]+)"/)[1];
    const [cx, cy] = svg.match(/class="o-planet" cx="(-?[\d.]+)" cy="(-?[\d.]+)"/).slice(1).map(Number);
    const a = (phase * Math.PI) / 180;
    assert.ok(Math.sin(a) >= 0, 'the planet starts in front');
    assert.ok(Math.abs(Math.cos(a) * 150 - cx) < 0.06 && Math.abs(Math.sin(a) * 44 - cy) < 0.06, `${variant}: planet at ${cx},${cy} for phase ${phase}`);
  }
});

// ---- Motion (site/DESIGN.md "Motion"; workspace/motion/motion.js) ----
const MOTION = css.slice(css.indexOf('/* ---- Motion (site/DESIGN.md'), css.indexOf('/* Print: ink on white, no sky'));
const MOTION_RULES = cssRules(MOTION);

test('the live sky keeps the reading column under its ceiling, so no block of text has a scrim (no darker rectangle)', async () => {
  // The sky's own ceiling in a quiet zone (workspace/skyfield mountSkyfield's `ceiling`, 0.018): --sky-ceiling is at least
  // that bright, and the contrast test above checks every text token on it with no scrim at all.
  const { ceiling } = await readFile(new URL('../workspace/skyfield/skyfield.js', import.meta.url), 'utf8').then(source => ({ ceiling: +/ceiling: ([\d.]+), fade/.exec(source)[1] }));
  assert.equal(ceiling, 0.018, 'the sky keeps its quiet zones at 0.018');
  assert.ok(luminance(colour(night['--sky-ceiling'])) >= ceiling, '--sky-ceiling is at least as bright as the sky allows itself');
  assert.ok(colour(night['--scrim'])[3] <= 0.75, 'the scrim is a haze, not a panel');
  // Round 4's feathered scrim behind every block of <main> (opening, readout, chapter, next part) read as a faint
  // rectangle on the live sky: they are gone, and nothing else in the column paints one.
  assert.doesNotMatch(css, /\.(?:opening-text|readout|chapter|stone-next|related|chapter-body)[^{}]*::before\{[^}]*var\(--scrim\)/, 'no scrim behind a block of the reading column');
  assert.doesNotMatch(css, /:is\([^)]*\.(?:opening-text|readout|chapter|stone-next)[^)]*\)::before\{[^}]*var\(--scrim\)/);
  // The column's text is inside the sky's quiet zones instead: the column itself (<main> below the opening) and the
  // opening's words (motion.js skyBoxes(); workspace/motion/tests check the boxes and sky-wiring the sky gets them).
  const motion = await readFile(new URL('../workspace/motion/motion.js', import.meta.url), 'utf8');
  assert.match(motion, /const main = doc\.querySelector\('main'\)/);
  assert.match(motion, /doc\.querySelectorAll\('\.opening-text > \*'\)/);
  // What keeps a scrim, waiting at opacity 0 for the sky's first frame (html.sky-live): the header and a footer without a
  // scene (radial), the margin notes (radial) and the page scale (masked on both axes), for when the sky has more boxes
  // to keep than its six.
  const escaped = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  for (const part of [':is(.site-header,.site-footer:not(.site-footer--scene))::before{', '.margin-note::before{', '.scale-scrim{']) {
    assert.match(MOTION, new RegExp(`${escaped(part)}[^}]*opacity:0;[^}]*var\\(--scrim\\)`), `a scrim behind ${part}`);
  }
  assert.ok(MOTION.includes('html.sky-live[data-look="instrument"] :is(.site-header,.site-footer,.margin-note)::before,html.sky-live[data-look="instrument"] .scale-scrim{opacity:1}'));
  // No scrim is a box with an edge: the page scale's and the invitation's are masked on both axes (feathered on every
  // side), the header's and the notes' are radial; nothing paints a scrim straight onto the scale.
  for (const part of ['.scale-scrim{', '.footer-call::before{']) {
    const at = css.indexOf(part);
    assert.ok(at >= 0, part);
    const rule = css.slice(at, css.indexOf('}', at));
    assert.match(rule, /mask-image:linear-gradient\(90deg,transparent,[^;]+\),linear-gradient\(transparent,[^;]+\);/, `${part} is feathered across and down`);
    assert.match(rule, /mask-composite:intersect/, `${part}: the two fades intersect`);
  }
  for (const part of [':is(.site-header,.site-footer:not(.site-footer--scene))::before{', '.margin-note::before{']) {
    const at = css.indexOf(part);
    assert.match(css.slice(at, css.indexOf('}', at)), /background:radial-gradient\(farthest-side,var\(--scrim\) \d+%,transparent\)/, `${part} is radial`);
  }
  assert.doesNotMatch(css, /\.scale-track\{background:/, 'the page scale has no scrim box of its own');
});

test('pseudo-elements never sit inside :is() or :where() (a selector like that matches nothing)', () => {
  for (const rule of RULES) for (const selector of rule.selectors) {
    for (const m of selector.matchAll(/:(?:is|where)\(([^()]*(?:\([^()]*\)[^()]*)*)\)/g)) assert.doesNotMatch(m[1], /::/, selector);
  }
});

test('the wide-screen frame is not overridden by a later default: the column leaves room for both margins', () => {
  for (const width of [1100, 1440, 1920]) {
    assert.match(resolve(['html[data-look="instrument"]'], '--column', width), /var\(--m\)/, `${width}px: --column`);
    assert.match(resolve(['html[data-look="instrument"]'], '--G', width), /clamp\(/, `${width}px: --G`);
  }
  assert.equal(resolve(['html[data-look="instrument"]'], '--column', 900), 'min(1240px,92%)');
  assert.equal(resolve(['html[data-look="instrument"]'], '--column', 390), 'calc(100% - 32px)');
});

test('nothing is hidden without html.motion: every start state needs the class, a screen and motion welcome', () => {
  // Start states: what is hidden, lowered, shifted or undrawn before a reveal (end states, hover and the current
  // mark are left out: they name .is-in, a hover or focus, or aria-current).
  const hiding = MOTION_RULES.filter(rule => rule.declarations.opacity === '0' || /translate|scale\(0|scaleX\(0/.test(rule.declarations.transform || ''))
    .map(rule => ({ ...rule, selectors: rule.selectors.filter(sel => !/\.is-in |:hover|:focus-visible|\[aria-current\]|\.is-leaning/.test(sel)) }));
  assert.ok(hiding.length >= 12, 'the reveals have start states');
  for (const rule of hiding) {
    for (const selector of rule.selectors) {
      // Decoration that only exists while motion runs (the sky canvas before its first frame, the ring) may rest hidden.
      if (/^\.(skyfield|m-ring|crank-fill|crank-wheel)$|\.m-ring$/.test(selector) || /^html\.motion \.m-ring$/.test(selector)) continue;
      // With the live sky running, the static margin stars give way to it; its scrims wait, unseen, until then.
      if (selector === 'html.sky-live .sky-sides' || /var\(--scrim\)/.test(rule.declarations.background || '')) continue;
      if (/^\.plate-marks i$|^\.page-scale|^html\[data-look="instrument"\] :is\(\.footer-index a,\.stack-link a\)::after$/.test(selector)) continue;
      assert.match(selector, /^html\.motion /, `${selector} hides something only under html.motion`);
      assert.match(selector, /:not\(\.is-(in|armed)\)/, `${selector} lets go once revealed`);
      assert.match(rule.media, /screen/, `${selector}: never in print`);
      assert.match(rule.media, /prefers-reduced-motion:no-preference/, `${selector}: only where motion is welcome`);
    }
  }
  // The crank and the ring are display:none unless motion runs; under reduced motion portfolio.css stops everything.
  assert.equal(resolve(['.crank,.m-ring', '.crank'], 'display', 1440), 'none');
  assert.match(css, /@media\(prefers-reduced-motion:reduce\)\{\s*html\{scroll-behavior:auto\}\s*\*,\*::before,\*::after\{animation:none!important;transition:none!important\}/);
});

test('motion moves transform and opacity only, with the timings motion.js plans with', () => {
  for (const rule of MOTION_RULES) {
    const transition = rule.declarations.transition;
    if (!transition || !rule.selectors.some(s => s.includes('html.motion') || s.includes('.roll') || s.includes('.has-roll'))) continue;
    for (const part of transition.split(/,(?![^(]*\))/)) assert.match(part.trim(), /^(transform|opacity) /, `${rule.selectors[0]}: ${part}`);
  }
  for (const [, name, body] of css.matchAll(/@keyframes (m-[\w-]+)\{((?:[^{}]*\{[^}]*\})*)\}/g)) {
    for (const [, props] of body.matchAll(/\{([^}]*)\}/g)) for (const decl of props.split(';').filter(Boolean)) assert.match(decl, /^(transform|transform-origin|opacity):/, `${name}: ${decl}`);
  }
  const ms = name => parseInt(resolve(['html[data-look="instrument"]'], name, 1440), 10);
  const mirror = { '--m-rise': 'rise', '--m-lines': 'lines', '--m-line-step': 'lineStep', '--m-items': 'items', '--m-item-step': 'itemStep', '--m-rule': 'rule', '--m-marks': 'marks', '--m-plot': 'plot', '--m-odo': 'odo', '--m-odo-step': 'odoStep', '--m-dash': 'dash', '--m-orrery-step': 'orreryStep', '--m-art': 'art' };
  for (const [property, key] of Object.entries(mirror)) assert.equal(ms(property), TIMING[key], `${property} is TIMING.${key}`);
});

test('without JavaScript the Research page is all there: no class, nothing hidden in the markup, a guard in the head', async () => {
  const research = pages().get('research/index.html');
  assert.match(research, /^<!doctype html>\n<html lang="en" data-look="instrument">\n/, 'html.motion is never in the markup');
  // (Copy buttons ship hidden and portfolio.js shows them where the clipboard works: they need JavaScript to do anything.)
  const shown = research.slice(research.indexOf('<body')).replace(/<button type="button" class="copy-button"[^>]*>/g, '');
  assert.doesNotMatch(shown, /<[^>]*\shidden(?:[\s>=])|<[^>]*style="[^"]*(?:opacity|visibility|display:\s*none)/, 'nothing hidden by markup');
  for (const text of ['Research</h1>', 'Deep learning on brain imaging data', 'UNC PRIMES', 'All projects', 'Research Stack']) assert.ok(research.includes(text), text);
  // The head's boot line: adds the class only where motion is welcome, and takes it away again if motion.js has not
  // started within a second. Run it against a stand-in document.
  const { runInNewContext } = await import('node:vm');
  const boot = MOTION_BOOT.replace(/^<script>|<\/script>$/g, '');
  const run = ({ welcome, ready }) => {
    const classes = new Set();
    const timers = [];
    const documentElement = { classList: { add: c => classes.add(c), remove: c => classes.delete(c), contains: c => classes.has(c) } };
    runInNewContext(boot, { document: { documentElement }, matchMedia: () => ({ matches: welcome }), setTimeout: (fn, ms) => timers.push([fn, ms]) });
    const before = classes.has('motion');
    if (ready) classes.add('motion-ready');
    for (const [fn, ms] of timers) { assert.equal(ms, 1000); fn(); }
    return { before, after: classes.has('motion') };
  };
  assert.deepEqual(run({ welcome: false, ready: false }), { before: false, after: false }, 'reduced motion: never');
  assert.deepEqual(run({ welcome: true, ready: true }), { before: true, after: true }, 'motion.js started: kept');
  assert.deepEqual(run({ welcome: true, ready: false }), { before: true, after: false }, 'motion.js missing: the page shows itself');
  assert.ok(research.indexOf(MOTION_BOOT) < research.indexOf('<body'), 'before the first paint');
  assert.match(research, /<script type="module" src="\/motion\/motion\.js"><\/script>/);
  // Only instrument pages get any of it.
  for (const [file, html] of pages()) if (!/data-look="instrument"/.test(html)) assert.ok(!html.includes('/motion/motion.js') && !html.includes('class="skyfield"') && !html.includes('class="crank"'), file);
});

test('the reveal hooks are on the Research page in reading order, and the rules are elements that draw', () => {
  const research = pages().get('research/index.html');
  const body = research.slice(research.indexOf('<body'));
  const kinds = [...body.matchAll(/data-reveal="([\w-]+)"/g)].map(m => m[1]);
  assert.deepEqual(kinds.slice(0, 6), ['header', 'eyebrow', 'lines', 'rise', 'rise', 'art'], 'the first screen: header, eyebrow, title, lede, interests, the illustration');
  assert.deepEqual(kinds.slice(6, 9), ['rule', 'orrery', 'items'], 'then, below the fold, the readout: its rule, the orrery, the four entries');
  assert.deepEqual(kinds.slice(-2), ['scene', 'footer'], 'the page ends with the footer scene, then the index');
  assert.ok(kinds.includes('plate') && kinds.includes('plot') && kinds.filter(k => k === 'rule').length === 5, 'the plate, the margin figures, the readout and chapter rules');
  assert.equal((body.match(/<span class="dial" data-count>03\.\d<\/span>/g) || []).length, 4, 'each chapter dial rolls');
  assert.equal((body.match(/<span class="plate-marks" aria-hidden="true"><i><\/i><i><\/i><i><\/i><i><\/i><\/span>/g) || []).length, 1, 'four registration marks');
  // The rules that used to be backgrounds are elements now; the stones' "next" strip keeps its background rule.
  for (const selector of ['.chapter', '.readout']) assert.doesNotMatch(resolve([selector], 'background', 1440) || '', /rule/, selector);
  assert.equal(resolve(['html[data-look="instrument"] .site-header'], 'background', 1440), 'none');
  assert.match(body, /<span class="rule rule--up" aria-hidden="true"><span><\/span><\/span>\n<\/header>/);
  // Parallax never closes a gap: the title drifts less than the space between it and the lede, at every width.
  const drift = +body.match(/<h1 [^>]*data-parallax-top="(\d+)"/)[1];
  for (const width of WIDTHS) assert.ok(drift < px(resolve(['html[data-look="instrument"] h1'], 'margin-bottom', width), width), `${width}px`);
  assert.equal(resolve(['[data-parallax-top="14"]'], '--parallax', 1440), String(drift));
});

// ---- The fourth round (site/DESIGN.md "Layout" and "Scenes"): one large illustration, very large type, lead
// paragraphs that fill in, one drawn line, an illustrated footer, and room around all of it ----
const researchHtml = () => pages().get('research/index.html');
// A shorthand's values split at its top-level spaces ("0 0 clamp(28px,16px + 1.4vw,44px) -.045em").
const shorthand = value => {
  const out = [''];
  let depth = 0;
  for (const ch of value) {
    depth += ch === '(' ? 1 : ch === ')' ? -1 : 0;
    if (ch === ' ' && !depth) out.push('');
    else out[out.length - 1] += ch;
  }
  return out.filter(Boolean);
};

test('the opening has one subject: a title over half the window, and the hero illustration, optional, off the right edge', () => {
  const html = researchHtml();
  const at = html.indexOf('<section class="opening');
  const opening = html.slice(at, html.indexOf('</section>', at));
  assert.match(opening, /^<section class="opening opening--art opening--research" aria-labelledby="research-title">/);
  // The illustration: a <picture> with the small file under 900px, sizes on both, decorative, fetched first.
  assert.deepEqual(SCENES.researchHero, { src: '/scenes/research-hero.webp', sm: '/scenes/research-hero-sm.webp', width: 1800, height: 1500, smWidth: 900, smHeight: 750 });
  assert.ok(opening.includes(`<div class="hero-art" aria-hidden="true" data-scene data-parallax-top="72">\n<div class="hero-art-in" data-reveal="art">\n${scenePicture(SCENES.researchHero, { eager: true, sizes: HERO_SIZES })}\n</div>\n</div>`));
  // Phones always get the small file (art direction); from 900px the browser picks by the drawn width and the density.
  assert.match(scenePicture(SCENES.researchHero, { eager: true, sizes: HERO_SIZES }), /^<picture>\n<source media="\(max-width: 899px\)" srcset="\/scenes\/research-hero-sm\.webp" width="900" height="750">\n<img src="\/scenes\/research-hero\.webp" srcset="\/scenes\/research-hero-sm\.webp 900w, \/scenes\/research-hero\.webp 1800w" sizes="min\(55vw, 108vh - 104px\)" alt="" width="1800" height="1500" loading="eager" fetchpriority="high" decoding="async">\n<\/picture>$/);
  // The sizes the browser is told are the width the CSS draws the hero at.
  assert.equal(HERO_SIZES.replace(/ /g, '').replace('vh', 'svh'), resolve(['.opening'], '--hero-w', 1440).replace(/ /g, ''));
  // One subject: the orrery has moved down to mark the readout.
  assert.doesNotMatch(opening, /class="orrery"/);
  assert.match(html, /<nav class="readout" aria-label="On this page">\n<span class="rule rule--down"[^\n]*\n<svg class="orrery"/);
  // The title: "Research" in the system sans at 600, tracked -0.058em, is 3.75 to 3.95em wide (an estimate from the
  // system font's advances; the browser check confirms it): 55 to 60% of a 1440px window, and it fits a phone.
  const title = ['html[data-look="instrument"] .opening h1'];
  const size = width => px(resolve(title, 'font-size', width), width);
  const share = (size(1440) * 3.85) / 1440;
  assert.ok(share >= 0.55 && share <= 0.6, `the title spans ${(share * 100).toFixed(1)}% of a 1440px window`);
  assert.ok(size(360) * 4.1 <= 360 - 32, 'it fits a 360px phone, even in a wider fallback face');
  assert.ok(size(1440) / px(resolve(TYPE['section heading'], 'font-size', 1440), 1440) >= 4, 'far above the section headings');
  assert.ok(parseFloat(resolve(title, 'letter-spacing', 1440)) <= -0.05, 'tight');
  // Its parallax drift stays under the gap to the lede at every width.
  for (const width of WIDTHS) assert.ok(14 < px(shorthand(resolve(title, 'margin', width))[2], width), `${width}px`);
  // The illustration bleeds off the right edge (clipped by the page, never a sideways scroll), behind the words.
  assert.equal(resolve(['.hero-art'], 'right', 1440), 'calc(50% - 50vw - var(--hero-bleed))');
  assert.match(resolve(['.opening'], '--hero-bleed', 1440), /^\d+vw$/);
  // Above the sky's canvas (-1) and under the words: the words come first in the markup, so they need a layer of their
  // own (z-index 1), or the picture, which comes later, would paint over them.
  assert.equal(resolve(['.hero-art'], 'z-index', 1440), '0');
  assert.equal(resolve(['.opening-text'], 'z-index', 1440), '1');
  assert.equal(resolve(['.opening-text'], 'position', 1440), 'relative');
  assert.equal(resolve(['.hero-art'], 'pointer-events', 1440), 'none');
  assert.equal(resolve(['.hero-art'], 'width', 1440), 'var(--hero-w)');
  assert.match(resolve(['.opening'], '--hero-w', 1440), /^min\(55vw,/);
  for (const selector of ['html[data-look="instrument"]', 'html[data-look="instrument"] body']) assert.equal(resolve([selector], 'overflow-x', 1440), 'clip', selector);
  // A window of room on the first screen: the readout waits below the fold on wide screens.
  assert.equal(resolve(['.opening'], 'min-height', 1440), 'max(560px,calc(100svh - 96px))');
  // Optional: a scene whose image fails is taken out (portfolio.js), and the page is composed without it.
  assert.equal(resolve(['[data-scene].is-missing'], 'display', 1440), 'none');
  return readFile(new URL('../public/portfolio.js', import.meta.url), 'utf8').then(js => {
    assert.match(js, /querySelectorAll\('\[data-scene\] img'\)/);
    assert.match(js, /classList\.add\('is-missing'\)/);
  });
});

test('each chapter has a giant numeral behind its pinned heading: hidden, outlined, from the data, drifting', () => {
  const html = researchHtml();
  const numerals = [...html.matchAll(/<header class="chapter-rail"><span class="chapter-numeral" aria-hidden="true" data-drift="(\d+)">([^<]+)<\/span><h2 /g)].map(m => m[2]);
  // UNC PRIMES's date is "Now": no year, so Experience keeps its number. No date is ever made up.
  assert.deepEqual(numerals, ['01', '02', '03', '04']);
  assert.equal(yearOf('Now'), '');
  assert.equal(yearOf('Nov 2025–Jun 2026'), '2025');
  // Outlined in the major-tick colour with no fill: very low contrast, never read, never selected.
  const n = ['.chapter-numeral'];
  assert.equal(resolve(n, 'color', 1440), 'transparent');
  assert.equal(resolve(n, '-webkit-text-stroke', 1440), '1px var(--line-strong)');
  assert.equal(resolve(n, 'user-select', 1440), 'none');
  assert.ok(px(resolve(n, 'font-size', 1440), 1440) >= 5 * px(resolve(TYPE['section heading'], 'font-size', 1440), 1440), 'giant');
  // Pinned with the heading from 900px; in the flow above it on phones.
  assert.equal(resolve(n, 'position', 1440), 'sticky');
  assert.equal(resolve(n, 'position', 390), undefined);
  // It drifts against the heading on its chapter's view timeline (motion.js does the same where there is none).
  assert.match(css, /html\[data-look="instrument"\] \.chapter\{view-timeline-name:--chapter\}/);
  assert.match(css, /html\.motion \[data-drift\]\{animation-name:m-parallax;[^}]*animation-timeline:--chapter;animation-range:cover\}/);
  assert.equal(resolve(['[data-drift="44"]'], '--parallax', 1440), '44');
  // The small mono dial stays for the precise reading.
  assert.equal((html.match(/<span class="dial" data-count>03\.\d<\/span>/g) || []).length, 4);
});

test('the lede and each chapter lead fill in word by word as they are read, and only while motion runs', () => {
  const html = researchHtml();
  const fills = [...html.matchAll(/<p class="(lede|chapter-lead)" data-reveal="rise" data-fill>([^<]+)<\/p>/g)].map(m => m[1]);
  assert.deepEqual(fills, ['lede', 'chapter-lead', 'chapter-lead', 'chapter-lead', 'chapter-lead'], 'plain text, so motion.js can split it');
  // The leads say what is in the data, no more.
  assert.match(html, /An accepted poster at the Agenthon Workshop, NeurIPS 2026: a benchmark with a hidden ground truth/);
  assert.match(html, /What the work runs on, in three groups: AI &amp; ML, languages and tooling\./);
  // The colours exist only under html.motion, on a screen, with motion welcome, once the words are split. No
  // transition: the scroll scrubs them, both ways.
  const fill = MOTION_RULES.find(rule => rule.selectors.includes('html.motion [data-fill].is-filling .fw'));
  assert.ok(fill, 'the fill rule');
  assert.match(fill.media, /screen/);
  assert.match(fill.media, /prefers-reduced-motion:no-preference/);
  assert.equal(fill.declarations.color, 'color-mix(in oklab,var(--ink) calc(var(--f,1) * 100%),var(--faint))');
  assert.equal(fill.declarations.transition, undefined);
  // The sentence kept for assistive technology stays out of a copied selection; words never shift (relative box only).
  assert.equal(resolve(['.fill-sr'], 'user-select', 1440), 'none');
  assert.equal(resolve(['[data-fill]'], 'position', 1440), 'relative');
  // Without motion every word is ink: the lede's own colour is ink, not the faint start.
  assert.equal(resolve(['.opening .lede'], 'color', 1440), 'var(--ink)');
  assert.equal(resolve(['.chapter-lead'], 'color', 1440), 'var(--ink)');
});

test('the drawn line: one hidden svg, wide screens only, thin violet with an aurora head, anchored to the page', () => {
  const html = researchHtml();
  assert.equal(html.split('<svg class="trace"').length, 2, 'one line');
  assert.match(TRACE_SVG, /^<svg class="trace" aria-hidden="true" focusable="false"><path class="trace-path" pathLength="1000"\/><circle class="trace-head" r="2.5"\/><\/svg>$/);
  assert.ok(html.includes(`${TRACE_SVG}\n<a class="skip-link"`), 'behind everything that follows it');
  assert.doesNotMatch(TRACE_SVG, / d="/, 'no path until motion.js has measured the page');
  // Its anchors: where it starts, the four chapters it orbits, where it ends.
  assert.deepEqual(['start', 'stop', 'end'].map(kind => (html.match(new RegExp(`data-trace="${kind}"`, 'g')) || []).length), [1, 4, 1]);
  const display = width => resolve(['.trace', 'html[data-look="instrument"] .trace'], 'display', width);
  assert.equal(display(390), 'none');
  assert.equal(display(899), 'none');
  assert.equal(display(900), 'block');
  assert.equal(resolve(['.trace'], 'pointer-events', 1440), 'none');
  assert.equal(resolve(['.trace-path'], 'stroke', 1440), 'var(--violet)');
  assert.equal(resolve(['.trace-path'], 'stroke-width', 1440), '1');
  assert.equal(resolve(['.trace-head'], 'fill', 1440), 'var(--accent)');
  assert.equal(resolve(['.trace.is-live .trace-path'], 'stroke-dasharray', 1440), '1000');
  assert.ok(+resolve(['.trace.is-still .trace-path'], 'stroke-opacity', 1440) < +resolve(['.trace-path'], 'stroke-opacity', 1440), 'drawn whole, fainter, without motion');
  // Its frame of reference is the page: the body.
  assert.equal(resolve(['html[data-look="instrument"] body'], 'position', 1440), 'relative');
  // Every page on the look has one line, right after the crank; the unlisted /choices/, on the older look, has none.
  for (const [file, page] of instrumentPages()) assert.equal(page.split(`<span class="crank-wheel"></span></div>\n${TRACE_SVG}\n`).length, 2, file);
  assert.ok(!pages().get('choices/index.html').includes('class="trace"'));
});

test('the footer is a full-bleed scene with the invitation in its sky, over a scrim that keeps ink at 7:1 on any image', () => {
  const html = researchHtml();
  const footer = html.slice(html.indexOf('<footer'), html.indexOf('</footer>'));
  assert.ok(footer.startsWith(`<footer class="site-footer site-footer--scene">\n<div class="footer-scene" data-reveal="scene">\n<div class="footer-scene-art" aria-hidden="true" data-scene data-parallax="24">\n${scenePicture(SCENES.footer)}\n</div>\n<p class="footer-call" data-trace="end" data-parallax="12">Questions, or want to build something? <a href="mailto:`), footer.slice(0, 400));
  assert.deepEqual(SCENES.footer, { src: '/scenes/footer.webp', sm: '/scenes/footer-sm.webp', width: 2400, height: 900, smWidth: 1200, smHeight: 450 });
  assert.match(scenePicture(SCENES.footer), /<source media="\(max-width: 899px\)" srcset="\/scenes\/footer-sm\.webp" width="1200" height="450">\n<img src="\/scenes\/footer\.webp" srcset="\/scenes\/footer-sm\.webp 1200w, \/scenes\/footer\.webp 2400w" sizes="100vw" alt="" width="2400" height="900" loading="lazy" decoding="async">/);
  // The index after it, on solid night.
  assert.ok(footer.indexOf('<nav class="footer-index"') > footer.indexOf('class="footer-call"'));
  assert.match(footer, /<div class="footer-base">\n<div class="footer-frame" data-reveal="footer">/);
  assert.equal(resolve(['.footer-base'], 'background', 1440), 'var(--sky-top)');
  // The band: about 70% of the window, never shorter than the image is at full width (2400x900: 37.5vw).
  assert.equal(resolve(['.footer-scene'], 'height', 1440), 'max(70vh,37.5vw)');
  assert.ok(Math.abs(37.5 - (SCENES.footer.height / SCENES.footer.width) * 100) < 1e-9);
  // The invitation is set large, in the reading column.
  assert.ok(px(resolve(['.footer-call'], 'font-size', 1440), 1440) >= 56);
  // Its scrim: --ink over --scrim-deep over a pure white pixel (the brightest the illustration could be) is 7:1.
  const ratio = contrast(colour(night['--ink']), over(colour(night['--scrim-deep']), [255, 255, 255, 1]));
  assert.ok(ratio >= 7, `ink over the deep scrim over white is ${ratio.toFixed(2)}:1`);
  // No header-and-footer scrim on the scene (it would dim it into a box).
  assert.match(css, /:is\(\.site-header,\.site-footer:not\(\.site-footer--scene\)\)::before\{/);
  // Every page on the look ends with the scene; /choices/, on the older look, keeps the plain footer.
  for (const [file, page] of instrumentPages()) assert.ok(page.includes(`<footer class="site-footer site-footer--scene">\n<div class="footer-scene" data-reveal="scene">\n<div class="footer-scene-art" aria-hidden="true" data-scene data-parallax="24">\n${scenePicture(SCENES.footer)}`), file);
  assert.match(pages().get('choices/index.html'), /<footer class="site-footer">\n<p>Questions, or want to build something\?/);
});

test('room: a quarter of a window between chapters on wide screens, and the phone layout stays short', () => {
  const gap = (width, height) => px(resolve(['.chapter'], 'margin-top', width), width, height);
  for (const [width, height] of [[1280, 800], [1440, 900], [1920, 1080]]) {
    const g = gap(width, height);
    assert.ok(g >= 0.22 * height && g <= 0.28 * height, `${width}x${height}: ${g}px between chapters`);
  }
  assert.ok(gap(390, 844) <= 96, 'phones');
  assert.ok(gap(800, 1024) <= 128, 'tablets');
});

// ---- The rollout (December 2026): every public page the frame builds wears the look ----
// The pages whose bodies site/pages.mjs builds on it, as the reader meets them: the hero (SCENES key), how many ways in
// the readout offers (none where a page has fewer than three), the chapters in order and the dials' section number
// ('' for a page outside the seven sections, whose chapters read 01, 02...). Chapters without a lead are named.
const REBUILT = {
  'about/index.html': { hero: 'about', readout: 4, chapters: ['me', 'experience', 'tools', 'more'], section: '01' },
  'projects/index.html': { hero: 'projects', readout: 3, chapters: ['nexus-tensor-alpha', 'equalvoice', 'apex-analysis'], section: '02' },
  // Art: Richard, All the Way Down (workspace/zoom), Dark Horses (workspace/heima), the two films and the portrait: five
  // ways in. The ten Claudes (workspace/claudes) are its sixth chapter.
  'art/index.html': { hero: 'art', readout: 5, chapters: ['zoom', 'heima', 'sunflower', 'neon-rain', 'portrait', 'claudes'], section: '04' },
  // Fun's readout has five ways in; Favourite songs (workspace/spotify) is its sixth chapter.
  'fun/index.html': { hero: 'fun', readout: 5, chapters: ['backprop', 'paper-piano', 'gym', 'domain-expansion', 'flash', 'songs'], section: '05' },
  'video/index.html': { hero: 'art', readout: 4, chapters: ['film', 'making', 'continuity', 'credits'], section: '', noLead: ['film', 'credits'] },
  'video/sunflower/index.html': { compact: true, hero: 'art', readout: 4, chapters: ['film', 'making', 'continuity', 'credits'], section: '', noLead: ['film', 'credits'] },
  // workspace/demos: one chapter and one player per project's demo video.
  'demos/index.html': { hero: 'projects', readout: 5, chapters: ['equalvoice', 'nexus-tensor-alpha', 'outreach-desk', 'hollow-dawn', 'music-tuner'], section: '' },
  // workspace/demos/projects.mjs: a page per demo project.
  'projects/equalvoice/index.html': { compact: true, hero: 'projects', readout: 3, chapters: ['overview', 'how', 'results'], section: '' },
  'projects/nexus-tensor-alpha/index.html': { compact: true, hero: 'projects', readout: 3, chapters: ['overview', 'how', 'gate'], section: '' },
  'projects/outreach-desk/index.html': { compact: true, hero: 'projects', readout: 3, chapters: ['overview', 'how', 'safeguards'], section: '' },
  'projects/hollow-dawn/index.html': { compact: true, hero: 'projects', readout: 3, chapters: ['overview', 'how', 'inside'], section: '' },
  'projects/music-tuner/index.html': { compact: true, hero: 'headphones', readout: 3, chapters: ['overview', 'how', 'tested'], section: '' },
  // workspace/paper: the qbench paper, under Research's own hero; the paper itself is its fifth chapter.
  'research/qbench/index.html': { hero: 'researchHero', readout: 4, chapters: ['summary', 'method', 'results', 'limits', 'paper'], section: '' },
  // workspace/work/page.mjs's body: its index of all the projects is its own (nav.work-index), not a readout.
  'work/index.html': { hero: 'work', readout: 0, chapters: ['quant', 'on-this-site'], section: '' },
  '404.html': { hero: 'lost', readout: 0, chapters: ['lost'], section: '' },
};
const PRESETS = { 'about/index.html': 'about', 'projects/index.html': 'projects', 'research/index.html': 'research', 'art/index.html': 'art', 'fun/index.html': 'fun', 'blog/index.html': 'blog' };
const pathOf = file => (file === '404.html' ? '/404.html' : `/${file.replace(/index\.html$/, '')}`);
const bodyOf = html => html.slice(html.indexOf('<body'));
const mainOf = html => html.slice(html.indexOf('<main id="main">'), html.indexOf('</main>'));
const between = (html, start, end) => { const at = html.indexOf(start); assert.ok(at >= 0, start); return html.slice(at, html.indexOf(end, at)); };
const chapterOf = (html, id) => between(html, `<section id="${id}" class="chapter`, '\n</section>');
const withoutAside = h1 => h1.replace(/<span class="title-aside"[^>]*>[\s\S]*?<\/span>/, '');
const textOf = fragment => fragment.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();

test('every public page wears the look, with its sky, the drawn line and the footer scene; /choices/ stays as it was', () => {
  const all = pages();
  const seeds = new Set();
  for (const [file, html] of all) {
    if (file === 'choices/index.html') continue;
    assert.match(html, /^<!doctype html>\n<html lang="en" data-look="instrument">\n/, `${file} wears the instrument look`);
    assert.match(html, /<body data-ambient-background="off">/, `${file}: no sharks`);
    // The section presets where there is one; elsewhere 'page' with the page's own seed (its own stars, the same each time).
    const canvas = /<canvas class="skyfield" aria-hidden="true" data-preset="([\w-]+)"(?: data-seed="(\d+)")?><\/canvas>/.exec(html);
    assert.ok(canvas, `${file}: the sky's canvas`);
    const preset = PRESETS[file] || (file.startsWith('blog/') ? 'blog' : 'page');
    assert.equal(canvas[1], preset, file);
    if (preset === 'page') {
      assert.equal(+canvas[2], pathSeed(pathOf(file)), `${file}: its seed is its address's`);
      assert.ok(+canvas[2] >= 1000 && +canvas[2] <= 9999 && !seeds.has(canvas[2]), `${file}: a seed of its own`);
      seeds.add(canvas[2]);
    } else assert.equal(canvas[2], undefined, `${file}: the preset's own seed`);
    assert.ok(html.includes('<script type="module" src="/motion/motion.js"></script>'), file);
  }
  assert.equal(pathSeed('/work/'), pathSeed('/work/'), 'deterministic');
  // /choices/: the older look, its unlisted metadata, no motion, no sky, no line, no scene.
  const choices = all.get('choices/index.html');
  assert.match(choices, /^<!doctype html>\n<html lang="en">\n/);
  assert.match(choices, /<meta name="robots" content="noindex, nofollow">\n<meta name="referrer" content="no-referrer">/);
  assert.match(choices, /<body class="choices-page">\n<a class="skip-link"/);
  for (const part of ['/motion/motion.js', 'class="skyfield"', 'class="trace"', 'site-footer--scene', 'data-reveal=']) assert.ok(!choices.includes(part), `/choices/ has no ${part}`);
});

test('the hero contract: every page key has its picture at the fixed names and sizes', () => {
  assert.deepEqual([...HERO_KEYS], ['about', 'projects', 'work', 'art', 'fun', 'blog', 'daily', 'skills', 'colophon', 'lost', 'camera', 'headphones', 'cards', 'shelf']);
  for (const key of HERO_KEYS) {
    assert.deepEqual(SCENES[key], { src: `/scenes/${key}-hero.webp`, sm: `/scenes/${key}-hero-sm.webp`, width: 1800, height: 1500, smWidth: 900, smHeight: 750 }, key);
    assert.deepEqual(heroScene(key), SCENES[key]);
  }
  assert.deepEqual(SCENES.researchHero, heroScene('research'));
});

test('each rebuilt page: its opening beside its hero, a readout where there are three or four ways in, numbered chapters', () => {
  for (const [file, want] of Object.entries(REBUILT)) {
    const html = pages().get(file);
    const opening = between(html, '<section class="opening', '\n</section>');
    // (Sunflower's one-word title is long for a phone, so its opening is the compact one.)
    assert.match(opening, want.compact ? /^<section class="opening opening--art opening--compact" aria-labelledby="[\w-]+">\n<div class="opening-text">\n<p class="eyebrow" data-reveal="eyebrow" data-trace="start">/ : /^<section class="opening opening--art" aria-labelledby="[\w-]+">\n<div class="opening-text">\n<p class="eyebrow" data-reveal="eyebrow" data-trace="start">/, file);
    assert.ok(opening.includes(`<div class="hero-art" aria-hidden="true" data-scene data-parallax-top="72">\n<div class="hero-art-in" data-reveal="art">\n${scenePicture(SCENES[want.hero], { eager: true, sizes: want.compact ? HERO_SIZES_COMPACT : HERO_SIZES })}`), `${file}: the ${want.hero} hero, fetched first`);
    assert.equal((html.match(/<h1[\s>]/g) || []).length, 1, `${file}: one h1`);
    // The readout links each chapter, in order.
    const readout = html.includes('<nav class="readout"') ? between(html, '<nav class="readout" aria-label="On this page">', '</nav>') : '';
    const ways = [...readout.matchAll(/<li><a href="#([\w-]+)"><span class="dial">/g)].map(m => m[1]);
    assert.equal(ways.length, want.readout, `${file}: readout`);
    if (want.readout) {
      assert.deepEqual(ways, want.chapters.slice(0, want.readout), `${file}: the readout's entries are its chapters`);
      assert.match(readout, /<svg class="orrery"/);
      if (want.readout !== 4) assert.ok(readout.includes(`<ol data-reveal="items" style="--n:${want.readout}">`), `${file}: its columns`);
    }
    // The chapters: in order, each with its rule, giant numeral, rolling dial and pinned heading, and its lead.
    const chapters = [...html.matchAll(/<section id="([\w-]+)" class="chapter(?: [\w-]+)?" aria-labelledby="\1-title" data-trace="stop">\n<span class="rule rule--down" aria-hidden="true" data-reveal="rule"><span><\/span><\/span>\n<header class="chapter-rail"><span class="chapter-numeral" aria-hidden="true" data-drift="44">(\d\d)<\/span><h2 id="\1-title" data-reveal="lines"><span class="dial" data-count>([\d.]+)<\/span> /g)].map(m => [m[1], m[2], m[3]]);
    assert.deepEqual(chapters.map(([id]) => id), want.chapters, file);
    chapters.forEach(([id, numeral, dial], i) => {
      assert.equal(numeral, String(i + 1).padStart(2, '0'), `${file} #${id}: numeral`);
      assert.equal(dial, want.section ? `${want.section}.${i + 1}` : String(i + 1).padStart(2, '0'), `${file} #${id}: dial`);
      const lead = /<p class="chapter-lead" data-reveal="rise" data-fill>([^<]+)<\/p>/.exec(chapterOf(html, id));
      if ((want.noLead || []).includes(id)) assert.equal(lead, null, `${file} #${id} has no lead`);
      else assert.ok(lead && lead[1].length < 200, `${file} #${id}: a short plain lead`);
    });
    // The page scale: one mark per chapter where there are two or more.
    const marks = [...html.matchAll(/<li style="--at:[\d.]+"><a href="#([\w-]+)"><span class="scale-n">([\d.]+)<\/span>/g)].map(m => m[1]);
    assert.deepEqual(marks, want.chapters.length > 1 ? want.chapters : [], `${file}: page scale`);
    // The drawn line: from the eyebrow, round every chapter's dial, to the footer's invitation.
    assert.deepEqual(['start', 'stop', 'end'].map(kind => (html.match(new RegExp(`data-trace="${kind}"`, 'g')) || []).length), [1, want.chapters.length, 1], file);
  }
});

test('each rebuilt page has its reveal hooks in reading order, and its first screen assembles in under 900ms', () => {
  for (const [file, want] of Object.entries(REBUILT)) {
    const html = pages().get(file);
    const kinds = fragment => [...fragment.matchAll(/data-reveal="([\w-]+)"/g)].map(m => m[1]);
    const all = kinds(bodyOf(html));
    const opening = kinds(between(html, '<section class="opening', '\n</section>'));
    assert.equal(all[0], 'header', file);
    assert.deepEqual(opening.slice(0, 3), ['eyebrow', 'lines', 'rise'], `${file}: eyebrow, title, lede`);
    assert.equal(opening.at(-1), 'art', `${file}: then the illustration`);
    assert.deepEqual(all.slice(1, 1 + opening.length), opening, `${file}: the opening comes first`);
    const next = all.slice(1 + opening.length);
    if (want.readout) assert.deepEqual(next.slice(0, 3), ['rule', 'orrery', 'items'], `${file}: then the readout`);
    else assert.equal(next[0], 'rule', `${file}: then the first chapter's rule`);
    assert.deepEqual(all.slice(-2), ['scene', 'footer'], `${file}: the footer scene, then the index`);
    for (const id of want.chapters) assert.deepEqual(kinds(chapterOf(html, id)).slice(0, 2), ['rule', 'lines'], `${file} #${id}: its rule draws, its heading rises`);
    const plan = arrivalPlan([['header', 99], ...opening.map(kind => [kind, 99])]);
    assert.ok(plan.end + 40 < 900, `${file}: the first screen assembles in ${plan.end}ms (+40)`);
  }
});

test('without JavaScript every rebuilt page is all there: nothing hidden by markup, ids unique, every link intact', () => {
  const all = pages();
  for (const [file, html] of all) {
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
    assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), [], `${file}: no id twice`);
    // In-page links land somewhere on the page.
    for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.includes(id), `${file}: #${id}`);
    // The unlisted pages are never linked from a public one.
    if (file !== 'choices/index.html') assert.doesNotMatch(html, /href="\/(?:choices|duke|hq|repolarisdm)(?:[/"#?])/, file);
  }
  for (const file of Object.keys(REBUILT)) {
    // Copy buttons ship hidden (they need the clipboard); 404's line about the address asked for is filled in by
    // workspace/palette/notfound.js, so it ships hidden too; so does Fun's "Load player", which workspace/spotify/widget.js
    // shows (without it the plain link to the playlist is the way in). Nothing else is hidden by the markup.
    const shown = bodyOf(all.get(file)).replace(/<button type="button" class="copy-button"[^>]*>/g, '').replace(/<button type="button" class="spotify-load" data-spotify-load [^>]*>/g, '').replace('<p class="lost" data-lost hidden>', '').replace('<span data-lost-guess hidden>', '');
    assert.doesNotMatch(shown, /<[^>]*\shidden(?:[\s>=])|<[^>]*style="[^"]*(?:opacity|visibility|display:\s*none)/, `${file}: nothing hidden by markup`);
  }
  const has = (file, hrefs) => { for (const href of hrefs) assert.ok(all.get(file).includes(`href="${href}"`), `${file} links ${href}`); };
  has('about/index.html', ['/Zelin_Zhu_CV.pdf', '/contacts/', '/github/stars/', '/skills/', '/portrait/portrait.css', '/tag-bubbles/bubbles.css']);
  for (const id of ['projects', 'fun']) {
    const list = id === 'projects' ? PROJECTS.filter(p => p.group === 'research') : PROJECTS.filter(p => ['backprop', 'paper-piano', 'gym', 'domain-expansion'].includes(p.id));
    has(`${id}/index.html`, list.flatMap(p => [p.live, p.repo]));
  }
  has('fun/index.html', ['/flash/', '/art/', '/projects/', '/work/']);
  has('art/index.html', ['/video/', PROJECTS.find(p => p.id === 'neon-rain').repo, '/about/', '/fun/', '/portrait/portrait.css']);
  has('video/index.html', ['/video/assets/neon-rain.mp4', '/art/', '/art/#portrait', '/work/', '/video/style.css']);
  has('404.html', [...indexGroup('Sections').map(item => item.href), '/colophon/#everything', '/work/', '/']);
  // The interactive pieces keep their hooks: the portrait (About and Art), the tag bubbles, the Neon Rain player, 404's.
  for (const file of ['about/index.html', 'art/index.html']) {
    assert.match(all.get(file), /<figure data-portrait-figure>\n<button type="button" class="portrait-trigger" aria-label="[^"]+">\n<img src="\/richard\.jpg" alt="" width="507" height="800" loading="lazy" decoding="async">/, file);
    assert.match(all.get(file), /<script type="module" src="\/portrait\/about\.js"><\/script>/, file);
  }
  const about = all.get('about/index.html');
  assert.match(about, /<script type="module" src="\/tag-bubbles\/bubbles\.js"><\/script>/);
  // bubbles.js reads .experience > ol > li > .tags and puts its sound switch beside the section's h2.
  const experience = chapterOf(about, 'experience');
  assert.match(experience, /^<section id="experience" class="chapter experience" /);
  assert.match(experience, /<h2 id="experience-title"/);
  assert.equal((experience.match(/\n<\/div>\n<ol data-reveal="items"><li>/g) || []).length, 1, 'the rows are the section\'s own list');
  assert.equal((experience.match(/<ul class="tags">/g) || []).length, EXPERIENCE.length);
  // The poster is a 1280px WebP, set by portfolio.js when the player comes near (a poster is never lazy by itself).
  assert.match(all.get('video/index.html'), /<video controls playsinline preload="none" data-poster="\/video\/assets\/neon-rain-poster\.webp" width="1920" height="1080"/);
  assert.match(all.get('404.html'), /<script type="module" src="\/palette\/notfound\.js"><\/script>/);
  assert.match(all.get('404.html'), /<p class="lost" data-lost hidden>Nothing lives at <code data-lost-path><\/code>\.<span data-lost-guess hidden> Did you mean <a data-lost-link href="\/"><\/a>\?<\/span><\/p>/);
  // Projects, Fun and Art are built from the look's own parts now: no /work/style.css.
  for (const file of ['projects/index.html', 'fun/index.html', 'art/index.html']) assert.ok(!all.get(file).includes('/work/style.css'), file);
});

test('the leads are the site\'s own copy: no new claims, Al9ha in the past, ZeroMind in its own sentence only', () => {
  const all = pages();
  const lead = (file, id) => /<p class="chapter-lead" data-reveal="rise" data-fill>([^<]+)<\/p>/.exec(chapterOf(all.get(file), id))[1];
  const unescape = s => s.replace(/&amp;/g, '&').replace(/&#39;/g, "'");
  assert.equal(lead('about/index.html', 'me'), ABOUT.paragraphs[0]);
  for (const p of PROJECTS.filter(x => ['research'].includes(x.group) || ['backprop', 'paper-piano', 'gym', 'domain-expansion', 'neon-rain'].includes(x.id))) {
    const file = p.group === 'research' ? 'projects/index.html' : p.id === 'neon-rain' ? 'art/index.html' : 'fun/index.html';
    assert.equal(unescape(lead(file, p.id)), p.oneLiner, `${file} #${p.id}`);
  }
  // The Experience lead names the roles still running, by their own title and organisation; Al9ha ended in June 2026.
  const current = EXPERIENCE.filter(x => /\bnow\b/i.test(x.when));
  const now = lead('about/index.html', 'experience');
  for (const x of current) assert.ok(now.includes(`${x.title} at ${x.org}`), x.org);
  assert.doesNotMatch(now, /Al9ha|Nexus/);
  assert.ok(!current.some(x => x.org.startsWith('Al9ha')));
  // The Neon Rain page's leads are its module's own ledes; the portrait's is the first sentence of its old copy.
  for (const [, text] of videoPage.matchAll(/<p class="project-lede">([^<]+)<\/p>/g)) assert.ok(all.get('video/index.html').includes(`data-fill>${text}</p>`), text);
  assert.equal(lead('art/index.html', 'portrait'), 'Click the photo and it turns into me drawn in code.');
  // ZeroMind is described by its one sentence in site/content.mjs, nowhere else.
  const zeromind = EXPERIENCE.find(x => x.org === 'ZeroMind').desc;
  for (const [file, html] of instrumentPages()) {
    const text = textOf(mainOf(html));
    const described = (text.match(/ZeroMind is\b/g) || []).length;
    assert.equal(described, file === 'about/index.html' ? 1 : 0, file);
    if (described) assert.ok(text.includes(zeromind));
    assert.doesNotMatch(html, /neuroscience/i, file);
  }
});

test('the Neon Rain page keeps every word of workspace/video/page.mjs', () => {
  const page = textOf(mainOf(pages().get('video/index.html')));
  const pieces = videoPage.split(/<[^>]+>/).map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
  assert.ok(pieces.length > 30, `${pieces.length} pieces`);
  for (const piece of pieces) assert.ok(page.includes(piece.replace(/&amp;/g, '&')), piece);
});

// A word's width in em, roughly, in the system sans at 600 (narrow letters, wide letters, the rest), tracked.
const ADVANCE = ch => (/[ijl.,:;'’!|]/.test(ch) ? 0.27 : /[ftrI]/.test(ch) ? 0.38 : /[mw]/.test(ch) ? 0.86 : /[MW]/.test(ch) ? 0.94 : /[A-Z]/.test(ch) ? 0.7 : /\d/.test(ch) ? 0.6 : 0.57);
const wordEm = (word, tracking) => [...word].reduce((sum, ch) => sum + ADVANCE(ch) + tracking, 0);

test('phones, 360 to 430px: the title fits, the hero comes first off the right edge, nothing scrolls sideways, no rail', async () => {
  for (const [file, html] of [...instrumentPages(), ...await starsBuilt(), ...await appsBuilt()]) {
    if (!html.includes('<section class="opening')) continue;
    // (A folder of the Research Stack sets its longer name smaller: opening--folder; Domain Expansion its own, and its
    // Chinese name is a small line of its own under the title.)
    const title = [...variant(openingClasses(html), TITLE), ...(file === 'domainexp/index.html' ? [DOMAIN_H1] : [])];
    const words = textOf(withoutAside(/<h1 [^>]*>([\s\S]*?)<\/h1>/.exec(between(html, '<section class="opening', '</section>'))[1])).split(' ');
    for (const width of [360, 390, 430]) {
      const size = px(resolve(title, 'font-size', width), width);
      const tracking = parseFloat(resolve(title, 'letter-spacing', width));
      // Each word on a line of its own at most, with a tenth to spare for a wider fallback face, inside the 16px gutters.
      for (const word of words) assert.ok(wordEm(word, tracking) * 1.1 * size <= width - 32, `${file} at ${width}px: "${word}" is ${(wordEm(word, tracking) * size).toFixed(0)}px`);
    }
  }
  for (const width of [360, 390, 430]) {
    // The hero comes first, off the right edge, above the sky's canvas; the page clips at its edge (never a sideways scroll).
    assert.equal(resolve(['.hero-art'], 'order', width), '-1');
    assert.equal(resolve(['.hero-art'], 'z-index', width), '0');
    assert.match(shorthand(resolve(['.hero-art'], 'margin', width))[1], /^calc\(50% - 50vw - \d+vw\)$/);
    assert.equal(resolve(['.footer-scene-art'], 'z-index', width), '0');
    for (const selector of ['html[data-look="instrument"]', 'html[data-look="instrument"] body']) assert.equal(resolve([selector], 'overflow-x', width), 'clip', selector);
    // What could be wider than a phone scrolls inside its own box or shrinks.
    assert.equal(resolve(['.artifact pre'], 'overflow-x', width), 'auto');
    for (const selector of ['.chapter-rail', '.chapter-body']) assert.equal(resolve([selector], 'min-width', width), '0', selector);
    // One column: the chapters, About's quotes and its Experience rows, the readout, a place to go (name and arrow, then
    // what is there).
    assert.equal(resolve(['.chapter'], 'grid-template-columns', width), 'minmax(0,1fr)');
    assert.equal(resolve(['html[data-look="instrument"] .about-quotes'], 'grid-template-columns', width), 'minmax(0,1fr)');
    assert.equal(resolve(['html[data-look="instrument"] .chapter.experience>ol'], 'grid-column', width), 'auto');
    assert.equal(resolve(['.readout ol'], 'grid-template-columns', width), 'minmax(0,1fr)');
    assert.equal(resolve(['.index-list a'], 'grid-template-columns', width), 'minmax(0,1fr) auto');
    // No rail, no line, no notes, no margin sky.
    const display = selector => resolve([selector, `html[data-look="instrument"] ${selector}`, `html[data-look="instrument"]:not([data-theme="paper"]) ${selector}`], 'display', width);
    for (const part of ['.page-scale', '.trace', '.margin-note', '.sky-sides']) assert.equal(display(part), 'none', `${part} at ${width}px`);
  }
  // From 900px the illustration bleeds off the right edge beside the title, also above the canvas.
  assert.equal(resolve(['.hero-art'], 'z-index', 1440), '0');
});

// Daily builds its own two pages (workspace/daily/build.mjs, from /research/'s chrome), so pages() does not hold them.
// Set inline by Daily's own scripts: a pet's rarity colour (app/eggs.js, app/render-eggs.js), a pet's float phase and
// a hatch's burst (app/*.js), kept as the game's own colours on purpose.
const DAILY_INLINE = new Set(['--chip', '--float-delay', '--burst']);
test('Daily\'s two pages wear the look as built: motion, its sky, the line, the scene footer, an opening, no trial font', async () => {
  const declared = new Set(RULES.filter(rule => rule.selectors.some(s => s.startsWith('html[data-look="instrument"]'))).flatMap(rule => Object.keys(rule.declarations).filter(name => name.startsWith('--'))));
  for (const [template, path, hero] of [['pages/index.html', '/daily/', 'daily'], ['pages/eggs.html', '/daily/eggs/', 'daily']]) {
    const html = await renderDaily(template, path);
    assert.match(html, /^<!doctype html>\n<html lang="en" data-look="instrument">\n/, path);
    assert.ok(html.includes(MOTION_BOOT) && html.includes('<script type="module" src="/motion/motion.js"></script>'), `${path}: motion`);
    assert.match(html, /<canvas class="skyfield" aria-hidden="true" data-preset="daily"><\/canvas>/, `${path}: Daily's own sky`);
    assert.ok(html.includes(TRACE_SVG) && html.includes('data-trace="start"') && html.includes('data-trace="end"'), `${path}: the line`);
    assert.ok(html.includes(`<footer class="site-footer site-footer--scene">\n<div class="footer-scene" data-reveal="scene">\n<div class="footer-scene-art" aria-hidden="true" data-scene data-parallax="24">\n${scenePicture(SCENES.footer)}`), `${path}: the scene footer`);
    assert.equal(html.split('<section class="opening').length, 2, `${path}: one opening`);
    assert.ok(html.includes(scenePicture(SCENES[hero], { eager: true, sizes: HERO_SIZES })), `${path}: the ${hero} hero`);
    const head = html.slice(0, html.indexOf('<body'));
    assert.doesNotMatch(head, /<link rel="preload"[^>]*as="font"|Neoris|Seasons|ibarra/i, `${path}: no font to load`);
    for (const [, href] of html.matchAll(/<link rel="stylesheet" href="\/([\w-]+\/[\w.-]+\.css)">/g)) {
      const text = (await readFile(new URL(`../workspace/${href}`, import.meta.url), 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '');
      assert.doesNotMatch(text, /@font-face|Neoris|Seasons/i, `${href} asks for a trial font`);
      const own = new Set([...text.matchAll(/(--[\w-]+)\s*:/g), ...text.matchAll(/@property\s+(--[\w-]+)/g)].map(m => m[1]));
      for (const [, name] of text.matchAll(/var\((--[\w-]+)/g)) assert.ok(declared.has(name) || own.has(name) || DAILY_INLINE.has(name), `${href} reads ${name}, which the instrument look does not set`);
    }
  }
});

// ---- The GitHub stars pages (December 2026): workspace/github-stars/page.mjs, on instrumentPage() (site/pages.mjs) ----
// The index (708 repositories) and the Research Stack's 21 folder pages (326 tools): the frame every page has, a
// compact opening with the shelf, then the shelf (its rail, the list), every row in the markup.
test('the GitHub stars pages wear the look as built: the frame, a compact opening with the shelf, plain rows, nothing waiting on the list', async () => {
  const files = await starsBuilt();
  const { stars, research } = await renderStars();
  assert.deepEqual([...files.keys()], ['github/stars/index.html', ...research.folders.map(f => `${folderUrl(f.id).slice(1)}index.html`)]);
  assert.equal(files.size, 22);
  // The sizes the browser is told are the widths the CSS draws the compact pictures at.
  assert.equal(HERO_SIZES_COMPACT.replace(/ /g, '').replace('vh', 'svh'), resolve(['.opening--compact'], '--hero-w', 1440).replace(/ /g, ''));
  assert.equal(HERO_SIZES_FOLDER.replace(/ /g, '').replace('vh', 'svh'), resolve(['.opening--compact', '.opening--folder'], '--hero-w', 1440).replace(/ /g, ''));
  // Every page on the generic sky has stars of its own: these 22 and every other one.
  const seeds = new Map([...pages()].map(([file, html]) => [/data-preset="page" data-seed="(\d+)"/.exec(html)?.[1], file]).filter(([seed]) => seed));
  const folderOf = new Map(research.folders.map(f => [`${folderUrl(f.id).slice(1)}index.html`, f.id]));
  for (const [file, html] of files) {
    const path = `/${file.replace(/index\.html$/, '')}`;
    const index = file === 'github/stars/index.html';
    const folder = !index && file !== 'github/stars/research/index.html';
    assert.match(html, /^<!doctype html>\n<html lang="en" data-look="instrument">\n/, file);
    assert.ok(html.includes(MOTION_BOOT) && html.includes('<script type="module" src="/motion/motion.js"></script>'), `${file}: motion`);
    // A Research Stack page names its folder on <body>, where research.js (this release's and the last) looks for it.
    const body = index ? '<body class="stars-page"' : `<body class="stars-page research-page" data-research-folder="${folderOf.get(file)}"`;
    const sky = new RegExp(`${body.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')} data-ambient-background="off">\\n<canvas class="skyfield" aria-hidden="true" data-preset="page" data-seed="(\\d+)"></canvas>`).exec(html);
    assert.ok(sky, `${file}: no sharks, the generic sky`);
    assert.equal(+sky[1], pathSeed(path), `${file}: its seed is its address's`);
    assert.ok(!seeds.has(sky[1]), `${file}: a sky of its own (${seeds.get(sky[1])} has ${sky[1]})`);
    seeds.set(sky[1], file);
    assert.ok(html.includes(TRACE_SVG) && (html.match(/data-trace="start"/g) || []).length === 1 && html.includes('data-trace="end"'), `${file}: the line`);
    assert.ok(html.includes(`<footer class="site-footer site-footer--scene">\n<div class="footer-scene" data-reveal="scene">\n<div class="footer-scene-art" aria-hidden="true" data-scene data-parallax="24">\n${scenePicture(SCENES.footer)}`), `${file}: the scene footer`);
    // One opening, compact, with the shelf (a folder's smaller still), fetched first; the trail in a folder's eyebrow.
    const opening = between(html, '<section class="opening', '\n</section>');
    assert.ok(opening.startsWith(`<section class="opening opening--art opening--compact${folder ? ' opening--folder' : ''}" aria-labelledby="`), file);
    assert.ok(opening.includes(`<div class="hero-art" aria-hidden="true" data-scene data-parallax-top="72">\n<div class="hero-art-in" data-reveal="art">\n${scenePicture(SCENES.shelf, { eager: true, sizes: folder ? HERO_SIZES_FOLDER : HERO_SIZES_COMPACT })}`), `${file}: the shelf`);
    assert.equal(html.split('<section class="opening').length, 2, file);
    assert.equal((html.match(/<h1[\s>]/g) || []).length, 1, `${file}: one h1`);
    if (index) assert.ok(opening.includes(`<p class="eyebrow" data-reveal="eyebrow" data-trace="start">A reference shelf · ${stars.total} repositories</p>`), file);
    else assert.ok(opening.includes('<nav class="eyebrow eyebrow--crumbs" aria-label="Breadcrumb" data-reveal="eyebrow" data-trace="start"><ol><li><a href="/github/stars/">GitHub stars</a><span aria-hidden="true">/</span></li>'), file);
    assert.ok(opening.includes(`<nav class="collection-views" aria-label="Collection views" data-reveal="rise"><a href="/github/stars/"${index ? ' aria-current="page"' : ''}>All Stars</a>`), `${file}: the two views`);
    // The first screen assembles in order, in under 900ms; the shelf's rule draws; the page closes on its links.
    const kinds = [...bodyOf(html).matchAll(/data-reveal="([\w-]+)"/g)].map(m => m[1]);
    assert.deepEqual(kinds.slice(0, 7), ['header', 'eyebrow', 'lines', 'rise', 'rise', 'art', 'rule'], file);
    assert.deepEqual(kinds.slice(-3), ['rise', 'scene', 'footer'], file);
    assert.ok(arrivalPlan([['header', 99], ...kinds.slice(1, 6).map(kind => [kind, 99])]).end + 40 < 900, file);
    // The list: hundreds of rows, written again by stars.js and research.js, so none of it waits for a reveal, fills in,
    // drifts or leans (motion.js would never see the rows the scripts write, and every row would cost work on scroll).
    const list = html.slice(html.indexOf(index ? '<div id="repository-results">' : '<div id="research-results">'), html.indexOf('<aside class="related"'));
    assert.ok(list.includes('class="repo-row"'), file);
    assert.doesNotMatch(list, /<[^>]*\sdata-(?:reveal|fill|parallax|drift|count)(?=[\s=>])|class="(?:ledger|plate|readout|chapter-more|stack-link)\b/, `${file}: the list is plain`);
    // No font to load, no icons, nothing hidden but what needs a script (the search and filters, their status line).
    assert.doesNotMatch(html.slice(0, html.indexOf('<body')), /<link rel="preload"[^>]*as="font"|Neoris|Seasons|ibarra/i, file);
    assert.doesNotMatch(mainOf(html), /<svg/, `${file}: no icons`);
    const hidden = [...mainOf(html).matchAll(/<\w+\b[^>]*?\shidden(?=[\s>=])/g)].map(([tag]) => (/\sid="([^"]+)"/.exec(tag) || /\sclass="([^"]+)"/.exec(tag))[1]);
    assert.deepEqual(hidden, index ? ['enhancement-status', 'search-form', 'clear-search', 'filter-bar enhanced', 'reset-filters'] : ['research-status', 'research-search-form', 'research-clear', 'filter-bar enhanced research-filters', 'research-reset'], file);
    // Ids once each, in-page links land, no unlisted page.
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
    assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), [], `${file}: no id twice`);
    for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.includes(id), `${file}: #${id}`);
    assert.doesNotMatch(html, /href="\/(?:choices|duke|hq|repolarisdm)(?:[/"#?])/, file);
  }
  // Their stylesheets: every rule on the look, every token one the look sets, the one accent (no amber, no violet), no
  // colour of their own (the older look's light colours are gone), no trial font, no glow.
  const declared = new Set(RULES.filter(rule => rule.selectors.some(s => s.startsWith('html[data-look="instrument"]'))).flatMap(rule => Object.keys(rule.declarations).filter(name => name.startsWith('--'))));
  for (const [file, html] of files) for (const [, href] of html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)) assert.ok(['/portfolio.css', '/github/stars/stars.css', '/github/stars/research.css'].includes(href), `${file}: ${href}`);
  for (const sheet of ['stars.css', 'research.css']) {
    const text = (await readFile(new URL(`../workspace/github-stars/${sheet}`, import.meta.url), 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '');
    for (const rule of cssRules(text)) for (const selector of rule.selectors) assert.match(selector, /^html\[data-look="instrument"\] /, `${sheet}: ${selector}`);
    for (const [, name] of text.matchAll(/var\((--[\w-]+)/g)) assert.ok(declared.has(name), `${sheet} reads ${name}, which the instrument look does not set`);
    assert.doesNotMatch(text, /--amber|--violet|#[0-9a-f]{3,8}\b|rgba?\(|@font-face|font-family:(?!var\()|Neoris|Seasons|Iowan|Georgia|box-shadow|text-shadow|backdrop-filter|border-radius:(?!0)/i, sheet);
  }
});

// ---- The hero never sits under the words (site/DESIGN.md "Scenes") ----
// workspace/scenes/hero-maps.json (made by workspace/scenes/tools/hero_maps.py from the committed pictures) holds each
// hero's alpha per cell, the largest in the cell, and for the phones' file how far each cell can lift the sky's
// ceiling, channel by channel; and the system sans's advances and ink boxes. The tests below lay each page's title and
// eyebrow out at the CSS sizes, put the hero where the CSS puts it (with its scroll and pointer lag both ways) and look
// at every cell under the words.
const MAPS = JSON.parse(await readFile(new URL('../workspace/scenes/hero-maps.json', import.meta.url), 'utf8'));
const unpack = text => inflateSync(Buffer.from(text, 'base64'));
// Wider than SF Pro by this much and the titles still clear (another system sans, kerning, rounding).
const ADVANCE_SPARE = 1.03;
// The pages with a hero, as built: [file, { key, title, eyebrow, classes }].
async function heroPages() {
  const out = [];
  const read = (file, html) => {
    const opening = between(html, '<section class="opening', '\n</section>');
    const key = /<img src="\/scenes\/([\w-]+)-hero\.webp"/.exec(opening)?.[1];
    if (!key) return;
    const text = fragment => textOf(fragment).replace(/&#39;|&rsquo;/g, '’');
    // The eyebrow is a label, or a trail of links in its place (crumbTrail(): the Research Stack's pages). A title may
    // carry a small line under it (Domain Expansion's Chinese name, .title-aside), set apart: `aside`, and its own rules.
    const h1 = /<h1 [^>]*>([\s\S]*?)<\/h1>/.exec(opening)[1];
    const aside = /<span class="title-aside"[^>]*>([\s\S]*?)<\/span>/.exec(h1)?.[1];
    out.push([file, { key, classes: /^<section class="([^"]+)"/.exec(opening)[1].split(' '), title: text(withoutAside(h1)), eyebrow: text(/<(p|nav) class="eyebrow[^"]*"[^>]*>([\s\S]*?)<\/\1>/.exec(opening)[2]), ...(aside ? { aside: text(aside), h1: [DOMAIN_H1] } : {}) }]);
  };
  for (const [file, html] of instrumentPages()) read(file, html);
  for (const [template, path] of [['pages/index.html', '/daily/'], ['pages/eggs.html', '/daily/eggs/']]) read(path, await renderDaily(template, path));
  for (const [file, html] of await starsBuilt()) read(file, html);
  for (const [file, html] of await appsBuilt()) read(file, html);
  return out;
}
// A CSS length at a window size, with the page's custom properties, % of a width and em of a font size filled in.
function lengthAt(value, { width, height, percentOf = 0, em = 0, vars = {} }) {
  const filled = value.replace(/var\((--[\w-]+)\)/g, (_, name) => { assert.ok(name in vars, `${value}: ${name}`); return `${vars[name]}px`; })
    .replace(/(\d*\.?\d+)%/g, (_, n) => `${(+n * percentOf) / 100}px`).replace(/(\d*\.?\d+)em\b/g, (_, n) => `${+n * em}px`);
  return px(filled, width, height);
}
const ROOT = ['html[data-look="instrument"]'];
// The reading column's width at a window width (the frame's --g, --m and --G from 1100px, a share of the window under).
function columnAt(width) {
  const vars = {};
  for (const name of ['--g', '--m', '--G']) { const v = resolve(ROOT, name, width); if (v) vars[name] = lengthAt(v, { width }); }
  return lengthAt(resolve(ROOT, '--column', width), { width, percentOf: width, vars });
}
// A title set in the system sans at size: its lines (one, balanced into two, or a word a line, as text-wrap:balance
// would) within `measure`, and each glyph's ink box in px from the line box's top left.
function titleBoxes(title, size, measure, h1 = [TITLE]) {
  const { glyphs, ascent, descent } = MAPS.font;
  const tracking = parseFloat(resolve(h1, 'letter-spacing', 1440));
  const lineHeight = +resolve(h1, 'line-height', 1440) * size;
  const glyph = ch => { assert.ok(glyphs[ch], `hero-maps.json has no glyph for "${ch}" (run workspace/scenes/tools/hero_maps.py)`); return glyphs[ch]; };
  const wide = text => [...text].reduce((sum, ch) => sum + (glyph(ch)[0] * ADVANCE_SPARE + tracking) * size, 0);
  const words = title.split(' ');
  let lines = [title];
  if (wide(title) > measure) {
    const splits = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')]).filter(pair => pair.every(line => wide(line) <= measure));
    lines = splits.length ? splits.sort((a, b) => Math.max(...a.map(wide)) - Math.max(...b.map(wide)))[0] : words;
  }
  const baseline = (lineHeight - (ascent + descent) * size) / 2 + ascent * size;
  const boxes = [];
  lines.forEach((line, i) => {
    let pen = 0;
    for (const ch of line) {
      const [advance, x0, y0, x1, y1] = glyph(ch);
      if (x1 !== undefined) boxes.push([pen + x0 * ADVANCE_SPARE * size, i * lineHeight + baseline + y0 * size, pen + x1 * ADVANCE_SPARE * size, i * lineHeight + baseline + y1 * size]);
      pen += (advance * ADVANCE_SPARE + tracking) * size;
    }
  });
  return { lines, boxes, height: lines.length * lineHeight };
}
// A title's small line under it (.title-aside: mono, a full-width CJK glyph about 1em, its tracking after each), in px
// from the title's line box's top left, below a title `height` tall; a tenth to spare, as for a wider fallback face.
function asideBox(aside, height) {
  const size = parseFloat(resolve([DOMAIN_ASIDE], 'font-size', 1440));
  assert.equal(resolve([DOMAIN_ASIDE], 'display', 1440), 'block', 'the aside is a line of its own');
  const tracking = parseFloat(resolve([DOMAIN_ASIDE], 'letter-spacing', 1440));
  const top = height + parseFloat(resolve([DOMAIN_ASIDE], 'margin-top', 1440)) * size;
  return [0, top, [...aside].length * (1 + tracking) * size * 1.1, top + +resolve([DOMAIN_ASIDE], 'line-height', 1440) * size];
}
// The cells of a map that a box (px, relative to the picture's top left, drawn `drawn` px wide) touches.
function* cellsUnder([x0, y0, x1, y1], map, drawn) {
  const cell = drawn / map.cols;
  for (let r = Math.max(0, Math.floor(y0 / cell)); r < Math.min(map.rows, Math.ceil(y1 / cell)); r++) {
    for (let c = Math.max(0, Math.floor(x0 / cell)); c < Math.min(map.cols, Math.ceil(x1 / cell)); c++) yield [r, c];
  }
}
// How far the picture can move against the words: its scroll lag less the title's, and a mouse's pull (motion.js).
const lag = width => +resolve(['[data-parallax-top="72"]', '.hero-art'], '--parallax', width) - +resolve(['[data-parallax-top="14"]'], '--parallax', width);

test('the hero maps are of the pictures that ship, and the sky they assume is the ceiling the look sets', async () => {
  assert.equal(MAPS.sky, night['--sky-ceiling']);
  for (const key of ['research', ...HERO_KEYS]) {
    for (const [size, file] of [['large', `${key}-hero.webp`], ['small', `${key}-hero-sm.webp`]]) {
      const map = MAPS.heroes[key]?.[size];
      assert.ok(map, `${key} ${size}: run workspace/scenes/tools/hero_maps.py`);
      const bytes = await readFile(new URL(`../workspace/scenes/art/${file}`, import.meta.url));
      assert.equal(map.sha256, createHash('sha256').update(bytes).digest('hex'), `${file} changed: run workspace/scenes/tools/hero_maps.py`);
      assert.equal(unpack(map.alpha).length, map.cols * map.rows);
      if (size === 'small') assert.equal(unpack(map.lift).length, map.cols * map.rows * 3);
    }
  }
  const motion = await readFile(new URL('../workspace/motion/motion.js', import.meta.url), 'utf8');
  assert.match(motion, /pointer\.nx \* 10, pointer\.ny \* 6/, 'the mouse moves the hero at most 10 by 6px');
});

test('from 900px the title never sits on the hero: every glyph is on alpha 0.1 or less, at any scroll and pointer', async () => {
  // The words are a layer above the picture, which sits above the sky's canvas.
  assert.equal(resolve(['.opening-text'], 'z-index', 1440), '1');
  assert.equal(resolve(['.hero-art'], 'z-index', 1440), '0');
  assert.equal(resolve(['.hero-art'], 'right', 1440), 'calc(50% - 50vw - var(--hero-bleed))');
  assert.equal(resolve(['.hero-art'], 'width', 1440), 'var(--hero-w)');
  const ramp = +/^linear-gradient\(90deg,transparent,#000 (\d+)%\)$/.exec(resolve(['.hero-art'], 'mask-image', 1440))[1] / 100;
  const pages = await heroPages();
  assert.ok(pages.length >= 35, `${pages.length} pages with a hero`);
  const worst = {};
  for (const [file, page] of pages) {
    assert.ok(MAPS.heroes[page.key], `${file}: no map of the ${page.key} hero (run workspace/scenes/tools/hero_maps.py)`);
    const large = MAPS.heroes[page.key].large;
    const title = [...variant(page.classes, TITLE), ...(page.h1 || [])];
    const box = variant(page.classes, '.opening');
    const alpha = unpack(large.alpha);
    for (let width = 900; width <= 2560; width += width < 2000 ? 20 : 280) {
      const column = columnAt(width);
      for (const height of [600, 650, 700, 800, 900, 1080, 1200, 1440].filter(h => h <= width)) {
        const at = { width, height };
        const size = px(resolve(title, 'font-size', width), width, height);
        const vars = { '--hero-w': px(resolve(box, '--hero-w', width), width, height) };
        vars['--hero-bleed'] = px(resolve(box, '--hero-bleed', width), width, height);
        const measure = lengthAt(resolve(variant(page.classes, 'html[data-look="instrument"] .opening--art h1'), 'max-width', width), { ...at, percentOf: column, em: size, vars });
        const set = titleBoxes(page.title, size, measure, title);
        const boxes = page.aside ? [...set.boxes, asideBox(page.aside, set.height)] : set.boxes;
        // The title's top in the opening (under the eyebrow, one line box a line it wraps to: a long trail can take two),
        // and its left edge (the column's, less its -.045em margin).
        const label = parseFloat(resolve(['html[data-look="instrument"] .eyebrow'], 'font-size', width));
        const advance = (0.6 * ADVANCE_SPARE + parseFloat(resolve(['html[data-look="instrument"] .eyebrow'], 'letter-spacing', width))) * label;
        const eyebrowLines = Math.ceil(((page.eyebrow.length + 1) * advance) / (column - 40));
        const top = px(shorthand(resolve(box, 'padding', width))[0], width, height) + label * 1.6 * eyebrowLines + px(resolve(['.opening .eyebrow'], 'margin-bottom', width), width, height);
        const left = (width - column) / 2 + lengthAt(shorthand(resolve(title, 'margin', width))[3], { ...at, em: size });
        const drawn = vars['--hero-w'];
        const heroLeft = width + vars['--hero-bleed'] - drawn;
        const heroTop = px(resolve(['.hero-art'], 'top', width), width, height);
        for (const dx of [-10, 0, 10]) for (const dy of [-6, 0, lag(width) + 6]) {
          for (const [x0, y0, x1, y1] of boxes) {
            const box = [left + x0 - heroLeft - dx, top + y0 - heroTop - dy, left + x1 - heroLeft - dx, top + y1 - heroTop - dy];
            for (const [r, c] of cellsUnder(box, large, drawn)) {
              const a = (alpha[r * large.cols + c] / 255) * Math.min(1, (c + 1) / large.cols / ramp);
              if (a > (worst[file]?.[0] ?? 0)) worst[file] = [a, `${width}x${height}`];
            }
          }
        }
      }
    }
  }
  for (const [file] of pages) assert.ok(!worst[file] || worst[file][0] <= 0.1, `${file}: a glyph of the title is on alpha ${worst[file]?.[0].toFixed(2)} at ${worst[file]?.[1]}`);
});

test('under 900px the words start on the hero\'s faded foot: the eyebrow keeps 4.5:1 and the title 3:1 over it', async () => {
  assert.equal(resolve(['.opening-text'], 'z-index', 390), '1', 'the words above the picture');
  const [m0, m1] = /^linear-gradient\(180deg,#000 (\d+)%,transparent (\d+)%\)$/.exec(resolve(['.hero-art'], 'mask-image', 390)).slice(1).map(n => +n / 100);
  const sky = colour(night['--sky-ceiling']);
  const pages = await heroPages();
  const worst = {};
  for (const [file, page] of pages) {
    assert.ok(MAPS.heroes[page.key], `${file}: no map of the ${page.key} hero (run workspace/scenes/tools/hero_maps.py)`);
    const small = MAPS.heroes[page.key].small;
    const lift = unpack(small.lift);
    for (const width of [360, 375, 390, 414, 430, 480, 540, 600, 700, 768, 820, 899]) {
      const at = { width, height: 800 };
      const column = columnAt(width);
      const left = (width - column) / 2;
      const drawn = px(resolve(variant(page.classes, '.hero-art'), 'width', width), width);
      const [, right, bottom] = shorthand(resolve(['.hero-art'], 'margin', width));
      const bleed = +/^calc\(50% - 50vw - (\d+)vw\)$/.exec(right)[1] * width / 100;
      const heroLeft = width + bleed - drawn;
      const heroHeight = (drawn * small.height) / small.width;
      const textTop = heroHeight + px(bottom, width);
      // The eyebrow: mono capitals, after its 28px dash and a 12px gap, one line box (12px at 1.6) per line it wraps to.
      const label = parseFloat(resolve(['html[data-look="instrument"] .eyebrow'], 'font-size', width));
      const advance = (0.6 * ADVANCE_SPARE + parseFloat(resolve(['html[data-look="instrument"] .eyebrow'], 'letter-spacing', width))) * label;
      const room = column - 40;
      const run = (page.eyebrow.length + 1) * advance;
      const lines = Math.ceil(run / room);
      const eyebrow = Array.from({ length: lines }, (_, i) => [left + 40, textTop + i * label * 1.6, left + 40 + Math.min(room, run - i * room), textTop + (i + 1) * label * 1.6]);
      const h1 = [...variant(page.classes, TITLE), ...(page.h1 || [])];
      const size = px(resolve(h1, 'font-size', width), width);
      const titleTop = textTop + lines * label * 1.6 + px(resolve(['.opening .eyebrow'], 'margin-bottom', width), width);
      const titleLeft = left + lengthAt(shorthand(resolve(h1, 'margin', width))[3], { ...at, em: size });
      const set = titleBoxes(page.title, size, column, h1);
      const title = set.boxes.map(([x0, y0, x1, y1]) => [titleLeft + x0, titleTop + y0, titleLeft + x1, titleTop + y1]);
      // A small line under the title (.title-aside, --muted) is held to the eyebrow's 4.5:1, and moves with the title.
      const aside = page.aside ? [asideBox(page.aside, set.height)].map(([x0, y0, x1, y1]) => [titleLeft + x0, titleTop + y0, titleLeft + x1, titleTop + y1]) : [];
      for (const [kind, boxes, ink, minimum] of [['eyebrow', eyebrow, '--muted', 4.5], ['title', title, '--ink', 3], ['aside', aside, '--muted', 4.5]]) {
        // The picture lags the scroll (its --parallax, 28px here) and the title less (14px); the eyebrow does not move.
        const lagged = +resolve(['.hero-art'], '--parallax', width) - (kind !== 'eyebrow' ? +resolve(['[data-parallax-top="14"]'], '--parallax', width) : 0);
        for (const dx of [-10, 0, 10]) for (const dy of [0, lagged + 6]) {
          for (const [x0, y0, x1, y1] of boxes) {
            for (const [r, c] of cellsUnder([x0 - heroLeft - dx, y0 - dy, x1 - heroLeft - dx, y1 - dy], small, drawn)) {
              const mask = Math.min(1, Math.max(0, (m1 - r / small.rows) / (m1 - m0)));
              const i = (r * small.cols + c) * 3;
              const shown = [0, 1, 2].map(k => Math.min(255, sky[k] + mask * lift[i + k])).concat(1);
              const ratio = contrast(colour(night[ink]), shown);
              if (ratio < (worst[`${file} ${kind}`]?.[0] ?? Infinity)) worst[`${file} ${kind}`] = [ratio, width, minimum];
            }
          }
        }
      }
    }
  }
  for (const [where, [ratio, width, minimum]] of Object.entries(worst)) assert.ok(ratio >= minimum, `${where} at ${width}px: ${ratio.toFixed(2)}:1 over the hero, under ${minimum}:1`);
});

// ---- Review fixes (December 2026): stacking, reflow, overhang, overflow, print ----
// A print rule's declarations, by its exact selector.
const printRule = selector => RULES.find(rule => /\bprint\b/.test(rule.media) && rule.selectors.includes(selector));

test('the invitation\'s scrim stays between the picture and the words in every mode, motion or none', () => {
  // .footer-call is positioned; its ::before scrim is z-index -1. Only a stacking context of its own keeps that scrim
  // inside it (above the picture, which is z-index 0 in the body's context): isolation does it in every mode, with no
  // transform, no media query, no motion class.
  const rule = RULES.find(r => r.selectors.includes('.footer-call') && !r.media);
  assert.equal(rule.declarations.isolation, 'isolate');
  assert.equal(resolve(['.footer-call'], 'position', 1440), 'relative');
  assert.equal(resolve(['.footer-scene-art'], 'z-index', 1440), '0');
  assert.match(css, /html\[data-look="instrument"\]:not\(\[data-theme="paper"\]\) \.footer-call::before\{content:"";position:absolute;inset:-120px -200px;z-index:-1;/);
});

test('a block split into lines keeps its height: its masks are flex items, whose margins never collapse', () => {
  // Each mask's padding is cancelled by its negative margins, but only if no margin collapses: block siblings would
  // collapse -.16em and -.08em into -.16em and grow every gap by .08em until the text is put back.
  const ln = RULES.find(r => r.selectors.includes('.ln')).declarations;
  assert.equal(ln['padding-block'], '.08em .16em');
  assert.equal(ln['margin-block'], '-.08em -.16em');
  const armed = RULES.find(r => r.selectors.includes('[data-reveal="lines"].is-armed:not(.is-done)'));
  assert.ok(armed && !armed.media, 'while split, in every mode');
  assert.deepEqual([armed.declarations.display, armed.declarations['flex-direction']], ['flex', 'column']);
  // n lines, each L tall: with flex items the block is -.08 + n(L + .24) + (n - 1)(-.16 - .08) - .16 = nL.
  for (const n of [1, 2, 6, 11]) assert.ok(Math.abs(-0.08 + n * (1.6 + 0.24) + (n - 1) * (-0.16 - 0.08) - 0.16 - n * 1.6) < 1e-9, `${n} lines`);
});

test('a pinned numeral stops inside its chapter: the rail keeps room for the glyphs that hang below its box', () => {
  for (const width of [900, 1100, 1440, 1920]) {
    const size = px(resolve(['.chapter-numeral'], 'font-size', width), width);
    const room = px(resolve(['.chapter-rail'], 'padding-bottom', width), width);
    // The glyphs reach .755em below the 0-tall box, and the drift moves them up to 44px more.
    assert.ok(room >= size * 0.755 + 44, `${width}px: ${room.toFixed(0)}px of room for ${(size * 0.755 + 44).toFixed(0)}px`);
  }
  assert.equal(resolve(['.chapter-rail'], 'padding-bottom', 390), undefined, 'phones: the numeral is in the flow, nothing to stop');
});

test('the page scale\'s names end before the reading column, and the whole name stays the link\'s text', () => {
  const name = RULES.find(r => r.selectors.includes('.scale-name') && /min-width:1100px/.test(r.media)).declarations;
  assert.deepEqual([name.overflow, name['text-overflow'], name['white-space']], ['hidden', 'ellipsis', 'nowrap']);
  for (const width of [1440, 1500, 1680, 1920]) {
    const vars = {};
    for (const v of ['--m', '--G']) vars[v] = px(resolve(ROOT, v, width), width);
    // From the page scale's left: the tick's offset (28px), the tick (15px), a gap (8px), the number (4 mono characters,
    // 30px) and a gap (8px), then the name; it must end 12px or more short of the column (the margin and its gap).
    const end = 28 + 15 + 8 + 30 + 8 + lengthAt(name['max-width'], { width, vars });
    assert.ok(end <= vars['--m'] + vars['--G'] - 12, `${width}px: a name can reach ${end.toFixed(0)}px of ${(vars['--m'] + vars['--G']).toFixed(0)}`);
  }
});

test('a code excerpt is a region the keyboard can reach and scroll, and wraps on phones', () => {
  const projects = pages().get('projects/index.html');
  const pres = [...projects.matchAll(/<figure class="artifact" data-reveal="rise">\n<figcaption>([^<]+)<\/figcaption>\n<pre tabindex="0" role="region" aria-label="([^"]+)"><code>/g)];
  assert.equal(pres.length, 3, 'each excerpt');
  for (const [, caption, label] of pres) assert.equal(label, caption, 'named by its caption');
  assert.match(css, /html\[data-look="instrument"\] :is\(a,button,summary,\.artifact pre\):focus-visible\{outline:2px solid var\(--accent\)/);
  assert.equal(resolve(['.artifact pre'], 'white-space', 390), 'pre-wrap');
  assert.equal(resolve(['.artifact pre'], 'white-space', 1440), undefined, 'wider screens keep the lines as written');
});

test('in print the work\'s own links stay, with their addresses after them', () => {
  const hidden = printRule('html[data-look="instrument"] :is(.readout,.plate-links .cite,.hero-art,.chapter-numeral,.trace,.footer-scene-art)');
  assert.ok(hidden && hidden.declarations.display === 'none');
  assert.ok(!RULES.some(rule => /\bprint\b/.test(rule.media) && rule.selectors.some(s => s.includes('.chapter-more') && !s.includes('::after')) && rule.declarations.display === 'none'), 'the link rows print');
  const address = printRule('html[data-look="instrument"] :is(.plate-links>a,.chapter-more a)[href^="https:"]::after');
  assert.ok(address, 'addresses after the plate\'s and the chapters\' outside links');
  assert.equal(address.declarations.content, '" (" attr(href) ")"');
  assert.equal(address.declarations.position, 'static');
  // It outranks the screen rule that makes the same ::after an underline (one more attribute selector).
  assert.match(css, /html\[data-look="instrument"\] :is\(\.plate-links>a,\.chapter-more a,\.footer-bottom a,\.site-footer>p a,\.footer-call a,\.footer-index a,\.stack-link a\)::after\{content:""/);
  // Projects' sites and sources sit in those rows.
  for (const p of PROJECTS.filter(x => x.group === 'research')) assert.match(pages().get('projects/index.html'), new RegExp(`<p class="chapter-more" data-reveal="rise"><a href="${p.live.replace(/[.?]/g, '\\$&')}"`));
});
