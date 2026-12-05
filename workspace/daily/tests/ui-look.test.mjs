// Daily's two looks (build.mjs): the instrument look (site/DESIGN.md) it ships with (DAILY_LOOK 'instrument'), and the
// older one, still rendered with look: null. Both take the site's chrome from a page site/pages.mjs renders.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DAILY_HERO, DAILY_LOOK, OPENINGS, dailyOpening, instrumentBody, readHero, renderPage, siteChrome } from '../build.mjs';
import { MOTION_BOOT, SCENES, TRACE_SVG, pages } from '../../../site/pages.mjs';
import { SKYFIELD_PRESET_NAMES } from '../../skyfield/skyfield.js';

const ROUTES = [['pages/index.html', '/daily/'], ['pages/eggs.html', '/daily/eggs/']];
const css = await readFile(new URL('../style.css', import.meta.url), 'utf8');

test('Daily ships on the instrument look; tools/verify.mjs allows its own two requesters and its one Supabase origin only', async () => {
  assert.equal(DAILY_LOOK, 'instrument');
  const verify = await readFile(new URL('../../../tools/verify.mjs', import.meta.url), 'utf8');
  // The rule still holds for everything else an instrument page runs: no network request, no other host.
  assert.match(verify, /Network request in code an instrument page runs/);
  assert.match(verify, /Another host named in code an instrument page runs/);
  // The exception names exactly the two files that request on purpose, and the config's own Supabase origin.
  assert.match(verify, /const DAILY_REQUESTERS = new Set\(\['daily\/app\/backend\.js', 'daily\/app\/cloud\.js'\]\);/);
  assert.match(verify, /const DAILY_CONFIG = 'daily\/app\/cloud-config\.js';/);
  assert.match(verify, /https:\\\/\\\/\[a-z0-9\]\+\\\.supabase\\\.co/);
  assert.match(await readFile(new URL('../app/backend.js', import.meta.url), 'utf8'), /\bfetch\s*\(/);
  assert.match(await readFile(new URL('../app/cloud.js', import.meta.url), 'utf8'), /\bfetch\s*\(/);
  assert.match(await readFile(new URL('../app/cloud-config.js', import.meta.url), 'utf8'), /url: 'https:\/\/[a-z0-9]+\.supabase\.co'/);
});

test('the older look keeps the page as it was: the hero, the plain header and footer', async () => {
  for (const [template, path] of ROUTES) {
    const html = await renderPage(template, path, { look: null });
    assert.match(html, /^<!doctype html>\n<html lang="en">\n/);
    assert.doesNotMatch(html, /data-look|motion\.js|class="skyfield"|class="trace"|data-reveal|\/scenes\//, `${path} has none of the instrument's hooks`);
    assert.match(html, /<header class="site-header">\n<a class="wordmark"/);
    assert.match(html, /<footer class="site-footer">\n<p>Questions, or want to build something\? <a href="mailto:[^"]+">Email me<\/a>\.<\/p>\n<nav class="footer-index" id="site-index" aria-label="Site index">/);
    assert.match(html, /<div class="footer-bottom">[\s\S]*?<a href="\/">Back to the homepage<\/a>\n<\/div>\n<\/footer>/);
    // The hero is the template's own, as written.
    const hero = readHero(await readFile(new URL(`../${template}`, import.meta.url), 'utf8'));
    assert.ok(hero && html.includes(hero.markup), `${template}: its hero is the shape build.mjs reads`);
  }
  const index = await renderPage('pages/index.html', '/daily/', { look: null });
  assert.ok(index.includes('<section class="hero" aria-labelledby="daily-title">\n<div class="hero-copy">\n<p class="eyebrow-mono">Daily · a habit game</p>\n<h1 id="daily-title">My to-do list feeds these pets.</h1>'));
  assert.ok(index.includes('<div id="status-line" class="status-slot"></div>\n</div>\n<div id="hero-stats" class="hero-stats"></div>\n</section>'));
});

for (const [template, path] of ROUTES) {
  test(`${path} on the instrument look has every hook a framed instrument page has`, async () => {
    const html = await renderPage(template, path, { look: 'instrument' });
    const research = pages().get('research/index.html');
    assert.match(html, /^<!doctype html>\n<html lang="en" data-look="instrument">\n/);
    assert.ok(html.includes('<meta name="color-scheme" content="dark">'));
    assert.ok(html.includes('<meta name="theme-color" content="#0e0d1f">'));
    // The head: the boot line that turns motion on before the first paint, then the motion module (tools/verify.mjs
    // looks for both on every instrument page).
    assert.ok(html.includes(`<script src="/portfolio.js" defer></script>\n${MOTION_BOOT}\n<script type="module" src="/motion/motion.js"></script>`));
    // The body: no sharks, the live sky with Daily's preset, the margins' sky, the crank and the drawn line, before the skip link.
    assert.match(html, /<body class="daily-page" data-ambient-background="off">\n<canvas class="skyfield" aria-hidden="true" data-preset="daily"><\/canvas>\n<div class="sky-sides"/);
    assert.ok(SKYFIELD_PRESET_NAMES.includes('daily'));
    assert.ok(html.includes(`${TRACE_SVG}\n<a class="skip-link"`));
    assert.ok(html.includes('<div class="crank" aria-hidden="true">'));
    assert.equal(instrumentBody('daily'), instrumentBody('research').replace('data-preset="research"', 'data-preset="daily"'));
    assert.ok(research.includes(instrumentBody('research')), 'the same top of the body as /research/');
    // The chrome: the header with its rule and its reveal, Daily current; the footer scene, where the drawn line ends.
    const header = html.match(/<header class="site-header" data-reveal="header">[\s\S]*?<\/header>/)?.[0];
    assert.ok(header && header.includes('<span class="rule rule--up" aria-hidden="true"><span></span></span>'));
    assert.match(header, /href="\/daily\/" aria-current="page"><span aria-hidden="true">07<\/span> Daily</);
    assert.equal((header.match(/aria-current=/g) || []).length, 1);
    assert.match(html, /<footer class="site-footer site-footer--scene">\n<div class="footer-scene" data-reveal="scene">/);
    assert.ok(html.includes('<p class="footer-call" data-trace="end"'));
    // The opening: where the line starts, the giant title, the lede filled in as it is read.
    const hero = readHero(await readFile(new URL(`../${template}`, import.meta.url), 'utf8'));
    const label = { 'pages/index.html': 'A habit game', 'pages/eggs.html': 'Eggs, collection &amp; shop' }[template];
    assert.ok(html.includes(`<p class="eyebrow" data-reveal="eyebrow" data-trace="start">07 / 07 · ${label}</p>\n<h1 id="${hero.id}" data-reveal="lines" data-parallax-top="14">${OPENINGS[template].title}</h1>\n<p class="lede" data-reveal="rise" data-fill>${hero.first} ${hero.lede}</p>`));
    assert.ok(html.includes(dailyOpening(hero, OPENINGS[template])));
    assert.ok(!html.includes(hero.markup), 'the old hero is gone');
    assert.equal((html.match(/<h1[\s>]/g) || []).length, 1);
    // The app's own slots are still there, once each.
    const slots = template === 'pages/index.html' ? ['status-line', 'hero-stats', 'today-section', 'hunger', 'pets', 'receipts'] : ['eggs-section', 'openable'];
    for (const id of ['mode-bar', 'load-status', 'error', 'resources', ...slots]) assert.equal(html.split(`id="${id}"`).length, 2, `#${id} once`);
    for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) assert.ok(html.includes(`id="${id}"`), `#${id} exists`);
    assert.doesNotMatch(html, /<!-- PORTFOLIO_/);
  });
}

test('the instrument look shows the Daily illustration on both pages, at the contract sizes', async () => {
  assert.deepEqual(DAILY_HERO, { src: '/scenes/daily-hero.webp', sm: '/scenes/daily-hero-sm.webp', width: 1800, height: 1500, smWidth: 900, smHeight: 750 });
  assert.equal(DAILY_HERO, SCENES.daily, 'the scene the core names for Daily');
  const index = await renderPage('pages/index.html', '/daily/', { look: 'instrument' });
  assert.ok(index.includes('<section class="opening opening--art" aria-labelledby="daily-title">'));
  assert.ok(index.includes('<source media="(max-width: 899px)" srcset="/scenes/daily-hero-sm.webp" width="900" height="750">\n<img src="/scenes/daily-hero.webp" srcset="/scenes/daily-hero-sm.webp 900w, /scenes/daily-hero.webp 1800w" sizes="min(55vw, 108vh - 104px)" alt="" width="1800" height="1500" loading="eager" fetchpriority="high" decoding="async">'));
  assert.ok(index.includes('</section>\n<div id="hero-stats" class="hero-stats"></div>'), 'the stats follow the opening as its readout');
  const eggs = await renderPage('pages/eggs.html', '/daily/eggs/', { look: 'instrument' });
  assert.ok(eggs.includes('<section class="opening opening--art" aria-labelledby="eggs-title">'));
  assert.ok(eggs.includes('<img src="/scenes/daily-hero.webp" srcset="/scenes/daily-hero-sm.webp 900w, /scenes/daily-hero.webp 1800w" sizes="min(55vw, 108vh - 104px)" alt="" width="1800" height="1500" loading="eager" fetchpriority="high" decoding="async">'), 'Eggs shows Daily\'s');
});

test('the older look’s chrome is the instrument chrome without the motion system’s hooks', () => {
  const plain = siteChrome({ look: null });
  const instrument = siteChrome({ look: 'instrument' });
  assert.equal(plain.header, instrument.header.replace(' data-reveal="header"', '').replace('\n<span class="rule rule--up" aria-hidden="true"><span></span></span>', ''));
  for (const part of ['<nav class="footer-index" id="site-index" aria-label="Site index">', '<div class="footer-bottom">']) assert.ok(plain.footer.includes(part) && instrument.footer.includes(part), part);
  assert.doesNotMatch(plain.footer, /data-reveal|data-parallax|data-trace|footer-scene|\/scenes\//);
});

test('the instrument rules are scoped and keep to the look: tokens, no amber, no hard shadows', () => {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const instrument = plain.slice(plain.indexOf('html[data-look="instrument"]'));
  for (const [, head] of instrument.matchAll(/(?:^|[{}])([^{}]+)\{/g)) {
    if (head.trim().startsWith('@')) continue;
    for (const selector of head.split(/,(?![^(]*\))/)) assert.match(selector.trim(), /^html(?:\.sky-live)?\[data-look="instrument"\]/, selector);
  }
  // One literal colour is allowed: the dialogs' backdrop repeats --sky-top (#0c0b19) for a ::backdrop that does not
  // inherit the page's custom properties (older browsers), before the token form.
  const backdrop = /html\[data-look="instrument"\] \.dialog::backdrop\{background:rgb\(12 11 25 \/ \.6\);background:color-mix\(in srgb,var\(--sky-top,#0c0b19\) 60%,transparent\)\}/;
  assert.match(instrument, backdrop, 'the dialogs dim the page with the night');
  assert.doesNotMatch(instrument.replace(backdrop, ''), /#[0-9a-f]{3,8}\b|\brgba?\(|--amber|--violet|box-shadow:(?!none)|text-shadow|backdrop-filter|Neoris|Iowan/i);
  // A form field's and an unticked tick's only edge is --faint (3:1 or more for a control's boundary), not a hairline.
  assert.match(instrument, /html\[data-look="instrument"\] :is\(\.field input,\.field select,\.dialog input,\.tag-pick select\)\{border-color:var\(--faint\)/);
  assert.match(instrument, /html\[data-look="instrument"\] \.tick-box\{stroke:var\(--faint\)\}/);
  // The body must stay out of the scroll container business: the window scrolls, so motion.js and the sky can follow it.
  assert.match(instrument, /html\[data-look="instrument"\] body\.daily-page\{overflow-x:clip\}/);
});
