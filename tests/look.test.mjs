// The instrument look (site/DESIGN.md): its tokens meet the contrast the design promises on every
// background text can sit on, it sets one plain sans with a clear type scale and loads no font file,
// its margin decoration stays decoration (and off small screens), and Research wears it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pages, LOOKS, MOTION_BOOT, SCENES, TRACE_SVG, yearOf, scenePicture } from '../site/pages.mjs';
import { TIMING } from '../workspace/motion/motion.js';
import { orrery, skySides, pageScale, marginNote, noteFilter, notePlot, noteYears, noteOrbits } from '../site/ornament.mjs';

const css = await readFile(new URL('../public/portfolio.css', import.meta.url), 'utf8');
const scoped = css.slice(css.indexOf('html[data-look="instrument"]{'));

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
    // The live sky (workspace/skyfield, html.sky-live): in the quiet zones it keeps under --sky-ceiling, and the
    // night scrim lies over that. (Its own ceiling is a relative luminance of 0.018; --sky-ceiling is 0.033.)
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
  for (const rule of RULES) if (rule.selectors.some(s => selectors.includes(s)) && screenMatches(rule.media, width) && property in rule.declarations) value = rule.declarations[property];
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
  const research = pages().get('research/index.html');
  assert.doesNotMatch(research, /<link rel="preload"[^>]*as="font"/, 'Research preloads no font');
  assert.doesNotMatch(research, /Neoris|ibarra/i);
  assert.equal(LOOKS.instrument.font, undefined);
  assert.match(pages().get('about/index.html'), /<link rel="preload" href="\/_nuxt\/TTNeorisTrialRegular\.CykOY4gR\.ttf"/, 'About is still on the old look');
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

test('the live sky is darker than its ceiling under the scrim, and the ceiling is one the sky keeps to', () => {
  // The sky's own ceiling (workspace/skyfield mountSkyfield's `ceiling`, 0.018) is under the one this test assumes.
  assert.ok(luminance(colour(night['--sky-ceiling'])) >= 0.018, '--sky-ceiling is at least as bright as the sky allows itself');
  assert.ok(colour(night['--scrim'])[3] <= 0.75, 'the scrim is a haze, not a panel');
  // A scrim behind every block of text, waiting at opacity 0 for the sky's first frame (html.sky-live).
  const escaped = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  for (const part of [':is(.opening-text,.readout,.chapter,.stone-next)::before{', ':is(.site-header,.site-footer:not(.site-footer--scene))::before{', '.margin-note::before{', '.scale-scrim{']) {
    assert.match(MOTION, new RegExp(`${escaped(part)}[^}]*opacity:0;[^}]*var\\(--scrim\\)`), `a scrim behind ${part}`);
  }
  assert.ok(MOTION.includes('html.sky-live[data-look="instrument"] :is(.opening-text,.readout,.chapter,.stone-next,.site-header,.site-footer,.margin-note)::before,html.sky-live[data-look="instrument"] .scale-scrim{opacity:1}'));
  // No scrim is a box with an edge: the block scrims and the page scale's are masked on both axes (feathered on every
  // side), the header's, the footer's and the notes' are radial; nothing paints a scrim straight onto the scale.
  for (const part of [':is(.opening-text,.readout,.chapter,.stone-next)::before{', '.scale-scrim{', '.footer-call::before{']) {
    const at = css.indexOf(part);
    assert.ok(at >= 0, part);
    const rule = css.slice(at, css.indexOf('}', at));
    assert.match(rule,/mask-image:linear-gradient\(90deg,transparent,[^;]+\),linear-gradient\(transparent,[^;]+\);/, `${part} is feathered across and down`);
    assert.match(rule, /mask-composite:intersect/, `${part}: the two fades intersect`);
  }
  assert.doesNotMatch(css, /\.scale-track\{background:/, 'the page scale has no scrim box of its own');
  // The scrims never lie over the scenes: none on the footer with a scene; the opening's stops short of its illustration.
  assert.match(css, /@media\(min-width:900px\)\{html\[data-look="instrument"\] \.opening--art \.opening-text::before\{right:30%\}\}/);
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
  // started in two seconds. Run it against a stand-in document.
  const { runInNewContext } = await import('node:vm');
  const boot = MOTION_BOOT.replace(/^<script>|<\/script>$/g, '');
  const run = ({ welcome, ready }) => {
    const classes = new Set();
    const timers = [];
    const documentElement = { classList: { add: c => classes.add(c), remove: c => classes.delete(c), contains: c => classes.has(c) } };
    runInNewContext(boot, { document: { documentElement }, matchMedia: () => ({ matches: welcome }), setTimeout: (fn, ms) => timers.push([fn, ms]) });
    const before = classes.has('motion');
    if (ready) classes.add('motion-ready');
    for (const [fn, ms] of timers) { assert.equal(ms, 2000); fn(); }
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
  assert.match(opening, /^<section class="opening opening--art" aria-labelledby="research-title">/);
  // The illustration: a <picture> with the small file under 900px, sizes on both, decorative, fetched first.
  assert.deepEqual(SCENES.researchHero, { src: '/scenes/research-hero.webp', sm: '/scenes/research-hero-sm.webp', width: 1800, height: 1500, smWidth: 900, smHeight: 750 });
  assert.ok(opening.includes(`<div class="hero-art" aria-hidden="true" data-scene data-parallax-top="72">\n<div class="hero-art-in" data-reveal="art">\n${scenePicture(SCENES.researchHero, { eager: true })}\n</div>\n</div>`));
  assert.match(scenePicture(SCENES.researchHero, { eager: true }), /^<picture>\n<source media="\(max-width: 899px\)" srcset="\/scenes\/research-hero-sm\.webp" width="900" height="750">\n<img src="\/scenes\/research-hero\.webp" alt="" width="1800" height="1500" loading="eager" fetchpriority="high" decoding="async">\n<\/picture>$/);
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
  assert.match(resolve(['.hero-art'], 'right', 1440), /^calc\(50% - 50vw - \d+vw\)$/);
  assert.equal(resolve(['.hero-art'], 'z-index', 1440), '0'); // above the sky canvas; the words are positioned later in the document, so they stay on top
  assert.equal(resolve(['.hero-art'], 'pointer-events', 1440), 'none');
  assert.match(resolve(['.hero-art'], 'width', 1440), /^min\(55vw,/);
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
  for (const [file, page] of pages()) if (file !== 'research/index.html') assert.ok(!page.includes('class="trace"'), file);
});

test('the footer is a full-bleed scene with the invitation in its sky, over a scrim that keeps ink at 7:1 on any image', () => {
  const html = researchHtml();
  const footer = html.slice(html.indexOf('<footer'), html.indexOf('</footer>'));
  assert.ok(footer.startsWith(`<footer class="site-footer site-footer--scene">\n<div class="footer-scene" data-reveal="scene">\n<div class="footer-scene-art" aria-hidden="true" data-scene data-parallax="24">\n${scenePicture(SCENES.footer)}\n</div>\n<p class="footer-call" data-trace="end" data-parallax="12">Questions, or want to build something? <a href="mailto:`), footer.slice(0, 400));
  assert.deepEqual(SCENES.footer, { src: '/scenes/footer.webp', sm: '/scenes/footer-sm.webp', width: 2400, height: 900, smWidth: 1200, smHeight: 450 });
  assert.match(scenePicture(SCENES.footer), /<source media="\(max-width: 899px\)" srcset="\/scenes\/footer-sm\.webp" width="1200" height="450">\n<img src="\/scenes\/footer\.webp" alt="" width="2400" height="900" loading="lazy" decoding="async">/);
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
  // Pages on the old look keep the plain footer; and only the instrument look can ask for a scene or the line.
  assert.match(pages().get('about/index.html'), /<footer class="site-footer">\n<p>Questions, or want to build something\?/);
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
