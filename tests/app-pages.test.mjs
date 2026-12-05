// The four app pages on the instrument look (site/DESIGN.md): Flash, Paper Piano, Gym and Domain Expansion, each built by
// its folder's build.mjs with instrumentPage() (site/pages.mjs) round its own index.html. They wear the frame every page
// has, open on a compact opening with their hero, keep the app on a solid panel that nothing on the page hides or
// delays, and load no font and no colour of their own. Each folder's tests/page.test.mjs checks its app's own markup.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { MOTION_BOOT, TRACE_SVG, SCENES, HERO_SIZES_COMPACT, scenePicture } from '../site/pages.mjs';
import { renderFlash } from '../workspace/flash/build.mjs';
import { renderPaperPiano } from '../workspace/ppiano/build.mjs';
import { renderGym } from '../workspace/gym/build.mjs';
import { renderDomainExpansion } from '../workspace/domainexp/build.mjs';

const APPS = [
  { path: '/flash/', render: renderFlash, hero: SCENES.cards, sheets: ['/flash/card.css', '/flash/editor.css'], script: '/flash/editor.js' },
  { path: '/ppiano/', render: renderPaperPiano, hero: SCENES.headphones, sheets: ['/ppiano/style.css'], script: '/ppiano/app.js' },
  { path: '/gym/', render: renderGym, hero: SCENES.camera, sheets: ['/gym/style.css'], script: '/gym/app.js' },
  { path: '/domainexp/', render: renderDomainExpansion, hero: SCENES.camera, sheets: ['/domainexp/style.css'], script: '/domainexp/app.js' },
];
const built = await Promise.all(APPS.map(async app => ({ ...app, html: await app.render() })));
const portfolio = await readFile(new URL('../public/portfolio.css', import.meta.url), 'utf8');
const between = (html, start, end) => { const at = html.indexOf(start); assert.ok(at >= 0, start); return html.slice(at, html.indexOf(end, at)); };

// A stylesheet's rules as [selector list, body] (inside @media and @supports too; @keyframes and @font-face aside).
function rules(css) {
  const out = [];
  const walk = text => {
    for (let i = 0; i < text.length;) {
      const open = text.indexOf('{', i);
      if (open < 0) break;
      let depth = 1;
      let j = open + 1;
      for (; depth && j < text.length; j++) depth += text[j] === '{' ? 1 : text[j] === '}' ? -1 : 0;
      const head = text.slice(i, open).trim();
      if (/^@(?:media|supports)/.test(head)) walk(text.slice(open + 1, j - 1));
      else if (!head.startsWith('@')) out.push([head, text.slice(open + 1, j - 1)]);
      i = j;
    }
  };
  walk(css.replace(/\/\*[\s\S]*?\*\//g, ''));
  return out;
}
const selectors = head => { const out = ['']; let depth = 0; for (const ch of head) { depth += ch === '(' ? 1 : ch === ')' ? -1 : 0; if (ch === ',' && !depth) out.push(''); else out[out.length - 1] += ch; } return out.map(s => s.trim()); };
// Every token the look sets: declared in a rule of portfolio.css scoped to it.
const LOOK_TOKENS = new Set(rules(portfolio).filter(([head]) => selectors(head).some(s => s.startsWith('html[data-look="instrument"]'))).flatMap(([, body]) => [...body.matchAll(/(--[\w-]+)\s*:/g)].map(m => m[1])));
// Set inline by the apps' own scripts: Flash's sliders (--progress) and card (--card-width, --ratio, card.css's own).
const INLINE = new Set(['--progress', '--card-width', '--ratio']);

test('each app page wears the frame: the look, motion, Fun\'s sky, the line, the header with Fun current, the scene footer', () => {
  for (const { path, html, sheets, script } of built) {
    assert.match(html, /^<!doctype html>\n<html lang="en" data-look="instrument">\n/, path);
    assert.ok(html.includes(MOTION_BOOT) && html.includes('<script type="module" src="/motion/motion.js"></script>'), `${path}: motion`);
    assert.match(html, /<body(?: class="[\w -]+")? data-ambient-background="off">\n<canvas class="skyfield" aria-hidden="true" data-preset="fun"><\/canvas>\n/, `${path}: no sharks, Fun's sky`);
    assert.ok(html.includes(TRACE_SVG) && html.split('data-trace="start"').length === 2 && html.includes('data-trace="end"'), `${path}: the line, from the eyebrow to the invitation`);
    assert.match(html, /<a href="\/fun\/" aria-current="true">/, `${path}: Fun is its section`);
    assert.ok(html.includes('<footer class="site-footer site-footer--scene">'), `${path}: the scene footer`);
    assert.equal(html.split('<main id="main">').length, 2, path);
    assert.ok(html.includes(`<link rel="canonical" href="https://zelinzhu-richard.github.io${path}">`), `${path}: canonical`);
    // Its own stylesheets after the site's, and its own script as a module.
    const links = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(m => m[1]);
    assert.deepEqual(links, ['/portfolio.css', ...sheets], path);
    assert.ok(html.includes(`<script type="module" src="${script}"></script>`), `${path}: its script`);
  }
});

test('each opens compactly: eyebrow, title, a plain lede and its hero, fetched first; one h1', () => {
  for (const { path, html, hero } of built) {
    const opening = between(html, '<section class="opening', '\n</section>');
    assert.ok(opening.startsWith('<section class="opening opening--art opening--compact" aria-labelledby="'), path);
    assert.match(opening, /<p class="eyebrow" data-reveal="eyebrow" data-trace="start">05 \/ 07 · [^<]+<\/p>/, `${path}: Fun's number`);
    // Plain text, and at most a word marked as another language, which motion.js keeps when it fills the lede in.
    assert.match(opening, /<p class="lede" data-reveal="rise" data-fill>(?:[^<]|<span lang="[\w-]+">[^<]+<\/span>)+<\/p>/, `${path}: a plain lede, to fill in`);
    assert.ok(opening.includes(scenePicture(hero, { eager: true, sizes: HERO_SIZES_COMPACT })), `${path}: its hero at the compact width`);
    assert.equal((html.match(/<h1[\s>]/g) || []).length, 1, `${path}: one h1`);
    assert.equal(html.split('<section class="opening').length, 2, path);
  }
});

test('the app waits on nothing: no reveal, fill, parallax or drift after the opening, and its panel is solid night', () => {
  for (const { path, html } of built) {
    const main = between(html, '<main id="main">', '</main>');
    const after = main.slice(main.indexOf('</section>', main.indexOf('<section class="opening')));
    assert.doesNotMatch(after, /data-(?:reveal|fill|parallax|drift|count)\b/, `${path}: the app has no scroll hook`);
    assert.match(after, /<section (?:id="[\w-]+" )?class="[\w -]*\bapp-panel\b[^"]*"/, `${path}: the app is on its panel`);
    assert.ok(after.includes('<span class="plate-marks" aria-hidden="true"><i></i><i></i><i></i><i></i></span>'), `${path}: the panel's marks`);
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
    assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), [], `${path}: no id twice`);
    for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.includes(id), `${path}: #${id}`);
    assert.doesNotMatch(html, /href="\/(?:choices|duke|hq|repolarisdm)(?:[/"#?])/, path);
  }
});

test('no font to load and no colour of their own: the stylesheets are on the look\'s tokens, scoped to it', async () => {
  for (const { path, html, sheets } of built) {
    const head = html.slice(0, html.indexOf('<body'));
    assert.doesNotMatch(head, /<link rel="preload"[^>]*as="font"|Neoris|Seasons|ibarra/i, path);
    assert.doesNotMatch(html, /@font-face|font-family:[^;"]*(?:Neoris|Seasons)/i, path);
    for (const sheet of sheets) {
      const text = (await readFile(new URL(`../workspace${sheet}`, import.meta.url), 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '');
      assert.doesNotMatch(text, /Neoris|Seasons|TTNeoris|theseasons|_nuxt/i, `${sheet}: no trial font`);
      // card.css is the card itself, which the downloaded card embeds as it is: its colours, its face (Instrument Serif,
      // shipped with its licence) and its glare are the work's, not the page's.
      if (sheet === '/flash/card.css') continue;
      for (const [head] of rules(text)) for (const s of selectors(head)) assert.match(s, /^html\[data-look="instrument"\] /, `${sheet}: ${s}`);
      const own = new Set([...text.matchAll(/(--[\w-]+)\s*:/g)].map(m => m[1]));
      for (const [, name] of text.matchAll(/var\((--[\w-]+)/g)) assert.ok(LOOK_TOKENS.has(name) || own.has(name) || INLINE.has(name), `${sheet} reads ${name}, which the instrument look does not set`);
      // (A data: URI's stroke is the one colour written out: --muted, which a URL cannot read.)
      const plain = text.replace(/url\("data:[^"]*"\)/g, 'url()');
      assert.doesNotMatch(plain, /--amber|--violet|#[0-9a-f]{3,8}\b|rgba?\(|@font-face|font-family:(?!var\()|Iowan|Georgia|Arial|box-shadow|text-shadow|backdrop-filter|border-radius:(?!0)|:is\([^)]*::/i, sheet);
    }
  }
});
