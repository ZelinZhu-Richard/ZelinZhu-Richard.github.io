// Tests for /colophon/: the page's structure and links, the figures the build fills in,
// and the facts in the copy that another file in the repo can prove or disprove.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COLOPHON_DESCRIPTION, COLOPHON_HERO, SWATCHES, colophonPage, fillStats } from '../page.mjs';
import { COLOPHON_FILES, buildColophon, countDependencies, finishColophon, siteStats } from '../build.mjs';
import { siteIndex } from '../../palette/index.mjs';
import { CLOUD, cloudEnabled } from '../../daily/app/cloud-config.js';

const repo = path => new URL(`../../../${path}`, import.meta.url);
const read = path => readFile(repo(path), 'utf8');
const escape = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const anchors = html => [...html.matchAll(/<a\s[^>]*>/g)].map(m => m[0]);
const count = (html, pattern) => (html.match(pattern) || []).length;

const page = colophonPage();
const everything = page.slice(page.indexOf('<section id="everything"'));

async function tempDir(t) {
  const dir = await mkdtemp(join(tmpdir(), 'colophon-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('the page has one h1, its sections in order, and unique ids', () => {
  assert.equal(count(page, /<h1[\s>]/g), 1);
  assert.match(page, /<p class="eyebrow" data-reveal="eyebrow" data-trace="start">How this site is made<\/p>\n<h1 id="colophon-title" data-reveal="lines" data-parallax-top="14">Colophon<\/h1>/);
  const titles = ['Numbers', 'Build', 'Type', 'Colour', 'Borrowed', 'What it does not do', 'Everything here'];
  const places = titles.map(title => page.indexOf(`> ${title}</h2>`));
  assert.ok(places.every(at => at > 0), 'every section heading is present');
  assert.deepEqual(places, [...places].sort((a, b) => a - b));
  assert.equal(count(page, /<h2[\s>]/g), titles.length);
  const ids = [...page.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length, 'no id is used twice');
  assert.ok(ids.includes('everything'), 'the palette fallback links to #everything');
  for (const [, id] of page.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.includes(id), `#${id} exists`);
  assert.ok(COLOPHON_DESCRIPTION.length > 60 && !/[<>"]/.test(COLOPHON_DESCRIPTION));
  for (const [, id] of page.matchAll(/aria-labelledby="([^"]+)"/g)) assert.ok(ids.includes(id), `the label #${id} exists`);
});

test('the page is on the instrument markup: the opening beside its illustration, seven numbered chapters, the page scale', () => {
  assert.match(page, /^<nav class="page-scale" aria-label="Page scale">/);
  assert.ok(page.includes('<section class="opening opening--art" aria-labelledby="colophon-title">'));
  assert.deepEqual(COLOPHON_HERO, { src: '/scenes/colophon-hero.webp', sm: '/scenes/colophon-hero-sm.webp', width: 1800, height: 1500, smWidth: 900, smHeight: 750 });
  assert.ok(page.includes('srcset="/scenes/colophon-hero-sm.webp" width="900" height="750">\n<img src="/scenes/colophon-hero.webp" srcset="/scenes/colophon-hero-sm.webp 900w, /scenes/colophon-hero.webp 1800w" sizes="min(55vw, 108vh - 104px)" alt="" width="1800" height="1500" loading="eager" fetchpriority="high"'));
  const chapters = [...page.matchAll(/<section id="([\w-]+)" class="chapter" aria-labelledby="\1-title" data-trace="stop">\n<span class="rule rule--down" aria-hidden="true" data-reveal="rule"><span><\/span><\/span>\n<header class="chapter-rail"><span class="chapter-numeral" aria-hidden="true" data-drift="44">(\d\d)<\/span><h2 id="\1-title" data-reveal="lines"><span class="dial" data-count>(\d\d)<\/span> ([^<]+)<\/h2><\/header>/g)].map(m => [m[1], m[2], m[3], m[4]]);
  assert.deepEqual(chapters.map(([id]) => id), ['numbers', 'build', 'type', 'colour', 'borrowed', 'limits', 'everything']);
  chapters.forEach(([, numeral, dial], i) => assert.equal(numeral, String(i + 1).padStart(2, '0')) || assert.equal(dial, numeral));
  // The page scale marks every chapter, in order, and links to it.
  const scale = page.slice(0, page.indexOf('</nav>'));
  assert.deepEqual([...scale.matchAll(/<a href="#([\w-]+)"><span class="scale-n">(\d\d)<\/span>/g)].map(m => [m[1], m[2]]), chapters.map(([id, n]) => [id, n]));
  // Leads are plain sentences that fill in as they are read; the index's counts its own rows.
  const items = siteIndex().reduce((n, g) => n + g.items.length, 0);
  assert.ok(page.includes(`<p class="chapter-lead" data-reveal="rise" data-fill>${items} links, in seven groups.</p>`) || siteIndex().length !== 7);
  assert.ok(page.includes('<p class="chapter-lead" data-reveal="rise" data-fill>Every page ships as plain HTML, CSS and JavaScript.</p>'));
});

// Runs once site/pages.mjs renders the page; until then there is no frame to check against.
test('inside the site frame the body is unchanged, its ids stay unique and its stylesheet is linked', async t => {
  const { pages } = await import('../../../site/pages.mjs');
  const framed = pages().get('colophon/index.html');
  if (!framed) return t.skip('site/pages.mjs does not render /colophon/ yet');
  assert.ok(framed.includes(page));
  assert.ok(framed.includes('<link rel="stylesheet" href="/colophon/style.css">'));
  // The swatches, the type notes and the credits describe the instrument look, so the page must wear it.
  assert.match(framed, /^<!doctype html>\n<html lang="en" data-look="instrument">/, 'the Colophon wears the look it describes');
  assert.ok(framed.includes(`<meta name="description" content="${escape(COLOPHON_DESCRIPTION)}">`));
  assert.ok(framed.includes('<link rel="canonical" href="https://zelinzhu-richard.github.io/colophon/">'));
  assert.ok(!framed.includes('noindex'));
  assert.equal(count(framed, /<h1[\s>]/g), 1);
  const ids = [...framed.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), [], 'no id of the body repeats one of the frame');
});

test('Everything here lists every item of the site index once, with its destination', () => {
  const groups = siteIndex();
  const items = groups.flatMap(g => g.items);
  assert.equal(count(everything, /<li>/g), items.length);
  groups.forEach((g, i) => {
    assert.ok(everything.includes(`<h3 id="everything-${i + 1}">${escape(g.group)}</h3>\n<ul role="list" aria-labelledby="everything-${i + 1}">`), `${g.group} labels its list`);
  });
  for (const item of items) {
    assert.equal(everything.split(`<a href="${escape(item.href)}"`).length, 2, `${item.href} is linked once`);
    assert.ok(everything.includes(`</span> <span class="colophon-hint">${escape(item.hint)}</span></a>`), `${item.title} shows its hint, a space after its title`);
    assert.ok(everything.includes(`${item.label ? `<span class="colophon-label">${item.label}</span> ` : '<span class="colophon-title">'}${escape(item.title)}`), `${item.title} shows its title`);
  }
  assert.equal(count(everything, /aria-current="page"/g), 1, 'the page marks its own row');
  assert.match(everything, /<a href="\/colophon\/" aria-current="page">/);
  // Checked on the page's own copy: an item's title or hint may well contain the word "null".
  assert.doesNotMatch(colophonPage({ index: [] }), /undefined|\bnull\b|NaN|\[object /, 'no value was left unset');
});

test('the list is generated: a new index item becomes a row, escaped', () => {
  const html = colophonPage({ index: [{ group: 'Test & more', items: [
    { title: 'A <b> page', hint: 'Its "hint"', href: '/x/?a=1&b=2', label: '09' },
    { title: 'Out', hint: 'Somewhere else', href: 'https://example.org/', external: true },
    { title: 'Bare', href: '/bare/' },
  ] }, { group: 'Second', items: [] }] });
  const list = html.slice(html.indexOf('<section id="everything"'));
  assert.equal(count(list, /<li>/g), 3);
  assert.ok(list.includes('<h3 id="everything-1">Test &amp; more</h3>'));
  assert.ok(list.includes('<h3 id="everything-2">Second</h3>\n<ul role="list" aria-labelledby="everything-2"></ul>'));
  assert.ok(list.includes('<a href="/x/?a=1&amp;b=2"><span class="colophon-title"><span class="colophon-label">09</span> A &lt;b&gt; page</span> <span class="colophon-hint">Its &quot;hint&quot;</span></a>'));
  assert.ok(list.includes('<a href="https://example.org/" target="_blank" rel="noopener noreferrer">'));
  assert.ok(list.includes('<a href="/bare/"><span class="colophon-title">Bare</span></a>'), 'an item with no hint gets no empty hint');
  assert.ok(!list.includes('<b>') && !list.includes('undefined'));
});

test('links that leave the site open a new tab safely and say so; the others stay', () => {
  const outside = anchors(page).filter(tag => /href="https:/.test(tag));
  assert.ok(outside.length >= 3, 'source, provenance and sharks links at least');
  for (const tag of anchors(page)) {
    if (/href="https:/.test(tag)) assert.match(tag, / target="_blank" rel="noopener noreferrer"/, tag);
    else assert.doesNotMatch(tag, /target=/, tag);
    assert.doesNotMatch(tag, /href="http:/, tag);
  }
  assert.equal(count(page, /<span aria-hidden="true">↗<\/span><span class="visually-hidden"> \(opens in a new tab\)<\/span>/g), outside.length);
  for (const href of ['https://github.com/ZelinZhu-Richard/ZelinZhu-Richard.github.io', 'https://github.com/ZelinZhu-Richard/ZelinZhu-Richard.github.io/blob/main/THIRD_PARTY.md', 'https://github.com/stackedlol/ascii-sharks']) {
    assert.ok(page.includes(`href="${href}"`), href);
  }
});

test('the figures are the four placeholders, one each', () => {
  const keys = [...page.matchAll(/data-stat="([^"]*)"/g)].map(m => m[1]);
  assert.deepEqual(keys, ['pages', 'files', 'size', 'deps']);
  for (const key of keys) assert.ok(page.includes(`<dd><span data-stat="${key}">–</span></dd>`), key);
});

test('nothing the build forbids, and no unlisted page, is on the page or in its stylesheet', async () => {
  const css = await read('workspace/colophon/style.css');
  const forbidden = ['/Users/', '/src/main.jsx', 'noomoagency.com', 'hello@noomo', 'Noomo Agency Logo', '/cases/', 'videos/cases', 'noindex'];
  // Unlisted pages are judged by destination, so a post called "Duke" does not fail this.
  assert.doesNotMatch(page, /href="\/(?:choices|duke|hq|repolarisdm)(?:[\/?#"])/, 'no link to an unlisted page');
  for (const word of ['/choices', '/duke', '/hq', 'repolarisdm']) assert.ok(!colophonPage({ index: [] }).includes(word) && !css.includes(word), `"${word}" must not appear in the page's own copy`);
  // The old captured homepage is retired: nothing on the page still describes it as the current one.
  assert.doesNotMatch(page, /phoenix|Noomo|Google Analytics|hero-name/i);
  for (const text of [page, css, COLOPHON_DESCRIPTION]) {
    for (const word of forbidden) assert.ok(!text.includes(word), `"${word}" must not appear`);
    assert.doesNotMatch(text, /https?:\/\/(?:localhost|127\.0\.0\.1)/);
    assert.doesNotMatch(text, /\b(?:gh[pousr]_|github_pat_|sb_secret_|sk-ant-|AKIA|eyJ)[A-Za-z0-9_-]{10,}/);
  }
});

test('fillStats writes every figure, escapes it and leaves the rest alone', () => {
  const stats = { pages: 65, files: 422, size: '134.8', deps: 0 };
  const html = fillStats(page, stats);
  for (const [key, value] of Object.entries(stats)) assert.ok(html.includes(`<span data-stat="${key}">${value}</span>`), key);
  assert.ok(!html.includes('">–</span>'));
  assert.equal(html.replace(/(data-stat="[a-z]+">)[^<]*/g, '$1–'), page);
  assert.equal(fillStats(html, stats), html, 'filling twice changes nothing');
  assert.equal(fillStats('<span data-stat="size">–</span>', { size: '<1 & "2">' }), '<span data-stat="size">&lt;1 &amp; &quot;2&quot;&gt;</span>');
});

test('fillStats fails when a figure and a placeholder do not pair up', () => {
  assert.throws(() => fillStats(page, { pages: 1, files: 2, size: '0.1' }), /no value for the "deps" figure/);
  assert.throws(() => fillStats(page, { pages: 1, files: 2, size: '0.1', deps: undefined }), /no value for the "deps" figure/);
  assert.throws(() => fillStats(page, { pages: 1, files: 2, size: '0.1', deps: 0, extra: 3 }), /no placeholder for the "extra" figure/);
  assert.throws(() => fillStats('<p>no figures here</p>', { pages: 1 }), /no placeholder for the "pages" figure/);
  assert.throws(() => fillStats('<span data-stat="constructor">–</span>', {}), /no value/);
});

test('siteStats counts pages, files, size and dependencies of a built tree', async t => {
  const dir = await tempDir(t);
  const site = join(dir, 'site');
  await mkdir(join(site, 'about'), { recursive: true });
  await mkdir(join(site, 'models'), { recursive: true });
  await writeFile(join(site, 'index.html'), 'x'.repeat(10));
  await writeFile(join(site, 'about', 'index.html'), 'about');
  await writeFile(join(site, 'about', 'style.css'), 'a{}');
  await writeFile(join(site, '.nojekyll'), '');
  await writeFile(join(site, 'models', 'scene.bin'), Buffer.alloc(1.5 * 1024 * 1024));
  // The figures are what a visitor can open: an unlisted folder at the top level is left out, a folder of the same name deeper down is not.
  await mkdir(join(site, 'hq'), { recursive: true });
  await writeFile(join(site, 'hq', 'index.html'), 'x'.repeat(4 * 1024 * 1024));
  await mkdir(join(site, 'about', 'duke'), { recursive: true });
  await writeFile(join(site, 'about', 'duke', 'note.txt'), 'kept');
  await writeFile(join(dir, 'package.json'), JSON.stringify({ dependencies: { a: '1', b: '1' }, devDependencies: { c: '1' } }));
  assert.deepEqual(await siteStats(site, { packageFile: join(dir, 'package.json') }), { pages: 2, files: 6, size: '1.5', deps: 3 });
  assert.equal(countDependencies({}), 0);
  assert.equal(countDependencies({ dependencies: { a: '1' } }), 1);
});

test('the build copies the stylesheet, then fills the figures from the finished tree', async t => {
  const site = await tempDir(t);
  await mkdir(join(site, 'colophon'), { recursive: true });
  await writeFile(join(site, 'colophon', 'index.html'), `<main>${page}</main>`);
  await buildColophon(site);
  for (const file of COLOPHON_FILES) assert.equal(await readFile(join(site, 'colophon', file), 'utf8'), await read(`workspace/colophon/${file}`));
  const stats = await finishColophon(site);
  // The page plus the files the step copies (the stylesheet and the license texts, about 0.05 MiB).
  assert.deepEqual(stats, { pages: 1, files: 1 + COLOPHON_FILES.length, size: '0.1', deps: 0 });
  const html = await readFile(join(site, 'colophon', 'index.html'), 'utf8');
  assert.equal(html, `<main>${fillStats(page, stats)}</main>`);
  assert.ok(!html.includes('">–</span>'));
  // The same test tools/verify.mjs applies to the built page.
  assert.doesNotMatch(html, /data-stat="[^"]*">[^<0-9]/);
  assert.deepEqual(await finishColophon(site), stats, 'a second run counts the same tree');
});

test('the stylesheet uses its own prefix and tokens only, and nothing moves', async () => {
  const css = (await read('workspace/colophon/style.css')).replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = css.replace(/url\([^)]*\)/g, '');
  const classes = new Set([...rules.matchAll(/\.([a-zA-Z][\w-]*)/g)].map(m => m[1]));
  for (const name of classes) assert.ok(name.startsWith('colophon-'), `.${name} needs the colophon- prefix`);
  const used = new Set([...page.matchAll(/class="([^"]+)"/g)].flatMap(m => m[1].split(' ')));
  for (const name of used) if (name.startsWith('colophon-')) assert.ok(classes.has(name), `.${name} is used on the page but not styled`);
  for (const name of classes) assert.ok(used.has(name), `.${name} is styled but not on the page`);
  assert.doesNotMatch(rules, /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?)\(/i, 'colours come from tokens');
  assert.doesNotMatch(rules, /gradient|blur\(|backdrop-filter|border-radius|box-shadow|transition|animation|@keyframes/);
  const shared = await read('public/portfolio.css');
  for (const [query] of css.matchAll(/@media\((?:max|min)-width:\d+px\)/g)) assert.ok(shared.includes(query), `${query} is a breakpoint the shared stylesheet uses`);
  assert.match(css, /\[data-stat="deps"\]\{color:var\(--accent\)\}/);
  assert.equal(count(rules, /var\(--accent\)/g), 2, 'the zero, and the hovered title');
  // On phones a row's label goes back above its text on the look too: the look's 3:9 split (more specific than the
  // phone rule) would squeeze "The homepage" at 21px into an 80px column, over the start of its text.
  const phones = css.slice(css.lastIndexOf('@media(max-width:700px){'));
  assert.match(phones, /^@media\(max-width:700px\)\{\s*html\[data-look="instrument"\] \.colophon-rows>div\{grid-template-columns:minmax\(0,1fr\);gap:6px\}/);
  assert.ok(css.lastIndexOf('@media(max-width:700px){') > css.indexOf('html[data-look="instrument"] .colophon-rows>div{grid-template-columns:minmax(0,3fr) minmax(0,9fr)'), 'after the 3:9 rule, so it wins on phones');
});

test('the swatches show the instrument look’s real night tokens', async () => {
  const css = await read('public/portfolio.css');
  const start = css.indexOf('html[data-look="instrument"]{');
  assert.ok(start > 0, 'portfolio.css has the instrument block');
  const night = css.slice(start, css.indexOf('}', start));
  assert.deepEqual(SWATCHES.map(([token]) => token), ['--paper', '--card', '--line', '--muted', '--ink', '--accent']);
  for (const [token, hex] of SWATCHES) {
    assert.equal(night.match(new RegExp(`${token}:\\s*(#[0-9a-f]+)`, 'i'))?.[1].toLowerCase(), hex, `${token} in portfolio.css`);
    assert.ok(page.includes(`style="background:var(${token})"`) && page.includes(`<code>${token}</code> ${hex}`), token);
  }
});

test('the type notes match the font stacks and the font files that ship', async () => {
  const css = await read('public/portfolio.css');
  const start = css.indexOf('html[data-look="instrument"]{');
  const instrument = css.slice(start, css.indexOf('}', start));
  const stack = (block, name) => block.match(new RegExp(`${name}:([^;}\\n]+)`))[1];
  // "The system sans, semibold: SF Pro on a Mac, Segoe UI on Windows, Roboto on Android. Nothing is downloaded."
  for (const name of ['--font-display', '--font-body']) {
    const faces = stack(instrument, name);
    assert.match(faces, /^-apple-system,BlinkMacSystemFont,"SF Pro (?:Display|Text)",/, name);
    for (const face of ['Segoe UI', 'Roboto']) assert.ok(faces.includes(face), `${name} has ${face}`);
    assert.doesNotMatch(faces, /Neoris|Iowan|serif"|Georgia/, `${name} is one plain sans`);
  }
  assert.match(css, /html\[data-look="instrument"\] :is\(h1,h2,h3\)\{font-family:var\(--font-display\);font-style:normal;font-weight:600/, 'headings are semibold');
  assert.match(css, /html\[data-look="instrument"\] body\{[^}]*font-size:18px/, 'reading text at 18px');
  assert.doesNotMatch(css, /fonts\.googleapis|fonts\.gstatic/, 'nothing is downloaded from a font service');
  for (const face of ['SF Mono', 'Menlo', 'Consolas']) assert.ok(stack(instrument, '--font-mono').includes(face), face);
  // "Every page in the index below is on this look, the GitHub stars lists, the camera toys and Flash included, apart
  // from the homepage, the Contact page, the static page and the zooming picture on Art, which keep to plain styles of
  // their own. None of them downloads a font for its own text. The one font any of them downloads is for the cards
  // Flash makes: Instrument Serif, an open-source face it carries with it." (December 2026: the last pages built
  // outside frame() moved onto the look; /static/ and /art/zoom/ are standalone pages with one stylesheet each.)
  assert.ok(page.includes('Every page in the index below is on this look, the GitHub stars lists, the camera toys and Flash included, apart from the homepage, the Contact page, the static page, and the zooming picture and Dark Horses on Art and Thirty-Second Fox on Fun, which keep to plain styles of their own. None of them downloads a font for its own text.'));
  for (const sheet of ['workspace/static/static.css', 'workspace/zoom/zoom.css']) assert.doesNotMatch(await read(sheet), /@font-face|url\(|\.woff|\.ttf|\.otf/, `${sheet} downloads no font`);
  // The pages in the index that are not on the look are exactly those four.
  const { pages } = await import('../../../site/pages.mjs');
  const framed = pages();
  for (const item of siteIndex().flatMap(g => g.items)) {
    const href = item.href.split('#')[0];
    if (!href.startsWith('/') || !href.endsWith('/') || !framed.has(`${href.slice(1)}index.html`)) continue;
    assert.match(framed.get(`${href.slice(1)}index.html`), /<html lang="en" data-look="instrument">/, `${href} is on the look`);
  }
  const { renderStars } = await import('../../github-stars/build.mjs');
  const { files } = await renderStars();
  assert.equal(files.size, 22);
  for (const [file, html] of files) {
    assert.match(html, /^<!doctype html>\n<html lang="en" data-look="instrument">\n/, `${file} is on the look`);
    assert.doesNotMatch(html.slice(0, html.indexOf('<body')), /as="font"|Neoris|Seasons|_nuxt\//, `${file} loads no font`);
  }
  for (const sheet of ['stars.css', 'research.css']) assert.doesNotMatch(await read(`workspace/github-stars/${sheet}`), /@font-face|Neoris|Seasons|Iowan|font-family:(?!var\()/, sheet);
  // The camera toys and Flash name none of the older faces in their own pages and stylesheets.
  for (const app of ['ppiano', 'gym', 'domainexp', 'flash']) {
    for (const file of readdirSync(repo(`workspace/${app}`)).filter(name => /\.(?:html|css)$/.test(name))) {
      assert.doesNotMatch(await read(`workspace/${app}/${file}`), /Neoris|Seasons|Iowan|_nuxt\//, `${app}/${file} names an older face`);
    }
  }
  // Flash's cards: Instrument Serif, with its licence.
  assert.ok(existsSync(repo('workspace/flash/assets/InstrumentSerif-Regular.ttf')) && existsSync(repo('workspace/flash/assets/OFL.txt')), 'Flash ships Instrument Serif with its licence');
  assert.match(await read('workspace/flash/card.css'), /font-family:FlashSerif;src:url\('\.\/assets\/InstrumentSerif-Regular\.ttf'\)/);
  // The Colophon shows no specimen in the older face: on this page it would download the trial font.
  assert.doesNotMatch(await read('workspace/colophon/style.css'), /Neoris/);
  // The name on the homepage: its own --serif stack in italic, and no font file of its own.
  const home = await read('workspace/home/app/assets/css/home.css');
  const serif = home.match(/--serif:\s*([^;]+);/)[1].trim();
  assert.equal(serif, '"Iowan Old Style", Charter, "Bitstream Charter", Georgia, serif');
  assert.match(home, /\.hero-name\s*\{\s*font:\s*italic 400 [^;]*var\(--serif\)/);
  assert.doesNotMatch(home, /@font-face|url\([^)]*\.(?:woff2?|ttf|otf)/, 'the homepage downloads no font');
  assert.ok((await read('workspace/colophon/style.css')).includes(`.colophon-specimen--name{font-family:${serif.replace(/, /g, ',')};font-style:italic;`), 'the specimen uses the homepage stack');
  assert.ok(page.includes('Iowan Old Style where the system has it, then Charter or Georgia. Nothing is downloaded.'));
});

test('the pictures are the site’s own renders: every hero and the footer view, with the scripts that made them', async () => {
  // "The large picture beside the title on most pages with the night look, and the view from the window in their
  // footers, are objects from the homepage’s room, rendered in Blender ahead of time by scripts in the repository and
  // committed as images. Their models, materials and lighting are made in code; nothing in them is downloaded."
  // ("Most": a blog post has no picture of its own.)
  assert.ok(page.includes('The large picture beside the title on most pages with the night look, and the view from the window in their footers,'));
  const { SCENE_ASSETS } = await import('../../scenes/build.mjs');
  const { HERO_KEYS } = await import('../../../site/instrument.mjs');
  const files = SCENE_ASSETS.map(a => a.file);
  for (const key of ['research', ...HERO_KEYS]) assert.ok(files.includes(`${key}-hero.webp`) && existsSync(repo(`workspace/scenes/art/${key}-hero.webp`)), key);
  assert.ok(files.includes('footer.webp'));
  for (const script of ['render_hero.py', 'render_footer.py', 'set-a/render_set_a.py', 'set-b/render_blog.py', 'set-b/render_daily.py', 'set-b/render_skills.py', 'set-b/render_colophon.py', 'set-b/render_lost.py', 'set-c/render_camera.py', 'set-c/render_headphones.py', 'set-c/render_cards.py', 'set-c/render_shelf.py']) assert.ok(existsSync(repo(`workspace/scenes/tools/${script}`)), script);
  for (const key of ['about', 'projects', 'work', 'art', 'fun']) assert.ok(existsSync(repo(`workspace/scenes/tools/set-a/scene_${key}.py`)), key);
  assert.match(await read('workspace/scenes/README.md'), /No downloaded images, models, fonts, HDRIs or textures/);
  assert.ok(page.includes('rendered in Blender ahead of time by scripts in the repository and committed as images'));
});

test('the zooming picture: its credit says the scenes came from an image model, and the page says the same', async () => {
  const { ZOOM_CREDIT, ZOOM_PATH } = await import('../../zoom/page.mjs');
  const row = page.match(/<dt>The zooming picture<\/dt>[\s\S]*?<\/dd>/)?.[0] || '';
  assert.match(row, /were generated with an image model from my own design and references\./);
  assert.ok(row.includes(`<a href="${ZOOM_PATH}">`), 'it links the piece');
  assert.equal(ZOOM_CREDIT, 'Scenes generated with an image model from my own design and references; assembled and animated by hand in code.');
  // "the static page and the zooming picture do not load [the sharks' files] at all": both are written after the
  // sharks' pass, and tools/verify.mjs fails either if it loads them.
  const build = await read('tools/build.mjs');
  for (const step of ["await buildStatic('dist')", "await buildZoom('dist')"]) assert.ok(build.indexOf("await buildSharkBackground('dist');") < build.indexOf(step), step);
  assert.match(await read('tools/verify.mjs'), /file === STATIC_PAGE \|\| file === ZOOM_PAGE\) \{ if \(\/ascii-sharks\/\.test\(text\)\)/);
  // "Without it the zooming picture shows its eight scenes one under the other."
  assert.match(page, /Without it the zooming picture shows its eight scenes one under the other/);
  assert.match(await read('workspace/zoom/page.mjs'), /<noscript>\n<section class="zoom-gallery"/);
});

test('the colour and credit notes match what the section pages run', async () => {
  const { LOOKS } = await import('../../../site/pages.mjs');
  // "The section pages sit under a live night sky, a port of the homepage’s own sky shader; without WebGL 2 they keep a
  // still one drawn in CSS." and "The section pages have the night sky instead" (of the sharks).
  assert.equal(LOOKS.instrument.sky, true);
  assert.equal(LOOKS.instrument.ambient, 'off', 'no sharks on the instrument look');
  assert.match(await read('workspace/skyfield/README.md'), /port of the approved shader in\s+`workspace\/home\/engine\/sky\/sky\.js`/);
  assert.match(await read('workspace/skyfield/README.md'), /Without WebGL2 nothing is\s+drawn/);
  // "Canvas UI components by David Haz ... Ripple ... and Glass, a clear lens over the Research page’s publication plate."
  for (const file of ['workspace/canvasui/vendor/ripple.js', 'workspace/canvasui/vendor/glass.js']) assert.match(await read(file), /MIT \+ Commons Clause License Condition v1\.0[\s\S]*Copyright \(c\) 2026 David Haz/, file);
  const adapter = await read('workspace/canvasui/adapter.js');
  assert.match(adapter, /root\.querySelector\('\.plate'\)/, 'Glass mounts over the publication plate');
  assert.match(adapter, /\.chapter-more a/, 'Ripple answers the chapters’ links');
  assert.match(await read('THIRD_PARTY.md'), /## Canvas UI/);
  assert.ok(page.includes('href="https://canvasui.dev/" target="_blank" rel="noopener noreferrer"'));
});

// /colophon/licenses.txt: the license texts of what the homepage bundles. It is written once from
// workspace/home/node_modules, which only exists where the homepage is built, so the texts are compared there.
test('the homepage license file names the bundled libraries at the versions the homepage pins', async t => {
  const text = await read('workspace/colophon/licenses.txt');
  assert.ok(page.includes('<a href="/colophon/licenses.txt">Library licenses <span aria-hidden="true">→</span></a>'));
  const deps = JSON.parse(await read('workspace/home/package.json')).dependencies;
  assert.deepEqual(Object.keys(deps).sort(), ['gsap', 'nuxt', 'three', 'vue']);
  for (const [name, version] of Object.entries(deps)) {
    assert.match(text, new RegExp(`^${name} ${version.replace(/\./g, '\\.')}[ ,]`, 'm'), `${name} ${version}`);
  }
  assert.ok(text.includes('Copyright 2008-2026, GreenSock. All rights reserved.\n  Subject to the terms at https://gsap.com/standard-license'), 'the GSAP notice its terms ask to keep');
  assert.doesNotMatch(text, /\/Users\/|localhost|127\.0\.0\.1/);
  const modules = fileURLToPath(repo('workspace/home/node_modules'));
  if (!existsSync(modules)) return t.skip('workspace/home/node_modules is not installed here');
  for (const [, name, version] of text.matchAll(/^-{72}\n(\S+) (\d\S*) \(MIT\)\n-{72}$/gm)) {
    const dir = join(modules, name);
    assert.equal(JSON.parse(await readFile(join(dir, 'package.json'), 'utf8')).version, version, `${name} is installed at ${version}`);
    const file = readdirSync(dir).find(f => /^licen[cs]e(\.md|\.txt)?$/i.test(f));
    assert.ok(text.includes((await readFile(join(dir, file), 'utf8')).replace(/\r\n/g, '\n').trim()), `${name}'s license text`);
  }
});

test('the facts in the copy still hold in the repo', async () => {
  // "Its build has no npm dependencies", and the accent figure is a zero.
  assert.equal(countDependencies(JSON.parse(await read('package.json'))), 0, 'the page says the site build has no npm dependencies');
  // "A push to main runs the tests, builds the site and deploys it."
  const deploy = await read('.github/workflows/deploy.yml');
  assert.match(deploy, /branches: \[main\]/);
  assert.ok(deploy.indexOf('npm test') > 0 && deploy.indexOf('npm test') < deploy.indexOf('npm run build') && deploy.indexOf('npm run build') < deploy.indexOf('deploy-pages'));
  // "A checker ... fails the build on a broken link, a missing anchor, a JavaScript syntax error or anything that looks like a leaked key."
  const verify = await read('tools/verify.mjs');
  for (const message of ['Missing local target', 'Missing anchor', 'JavaScript syntax error', 'Possible secret material']) assert.ok(verify.includes(message), message);
  assert.match(await read('tools/build.mjs'), /tools\/verify\.mjs[\s\S]*process\.exit\(/, 'the build stops when the checker fails');
  // "Only Daily calls an outside server by itself: it asks Supabase for my game." If sync is ever switched off,
  // the Build and Sync copy must change.
  assert.ok(cloudEnabled(CLOUD), 'Daily has a Supabase project configured');
  const cloud = await read('workspace/daily/app/cloud.js');
  assert.ok(cloud.includes('/rest/v1/daily_public?select=snapshot'), 'visitors read the public copy of the game');
  assert.match(cloud, /client\.auth\.signInWithOAuth/, 'supabase-js handles the sign-in');
  // "GitHub Pages, which serves the site, logs IP addresses for security." Gym's privacy note says the same.
  assert.match(await read('workspace/gym/index.html'), /GitHub Pages logs IP addresses(?: <span aria-hidden="true">↗<\/span><span class="visually-hidden"> \(opens in a new tab\)<\/span>)?<\/a> for security/);
  // The vendored libraries the Borrowed section names.
  for (const file of ['workspace/ppiano/vendor/mediapipe', 'workspace/ppiano/vendor/opencv.js', 'workspace/gym/vendor/mediapipe', 'workspace/daily/vendor/supabase.js', 'workspace/ascii-sharks/vendor', 'THIRD_PARTY.md']) {
    assert.ok(existsSync(repo(file)), file);
  }
  assert.match(await read('workspace/ascii-sharks/NOTICE.txt'), /https:\/\/github\.com\/stackedlol\/ascii-sharks/);
  // The homepage: "a Nuxt app that I build ahead of time and commit", "Nuxt, Vue and Three.js ... So is GSAP",
  // "the room is built and baked in Blender from code", "no audio files", and "No analytics".
  const home = JSON.parse(await read('workspace/home/package.json'));
  assert.deepEqual(Object.keys(home.dependencies).sort(), ['gsap', 'nuxt', 'three', 'vue']);
  assert.ok(existsSync(repo('workspace/home/release/stamp.json')), 'the built homepage is committed with its stamp');
  for (const file of ['build_room.py', 'export_room.py', 'make_textures.py']) assert.ok(existsSync(repo(`workspace/home/assets-src/room/${file}`)), file);
  assert.match(await read('workspace/home/engine/audio/player.js'), /WebAudio only, no audio files/);
  // "The sounds and the music are synthesized in your browser": the ambient music is played live from its score.
  assert.match(await read('workspace/home/app/music/ambient.js'), /^\/\/ The ambient music, played live from score\.js with WebAudio\. No audio files\./);
  // "It loads from Spotify only when you press Load player. No Spotify code is in the repository": Fun's widget makes
  // the iframe inside its button's click, the homepage's card only in the v-else of "Load player", and the widget's one
  // import is the config.
  const widget = await read('workspace/spotify/widget.js');
  assert.ok(widget.indexOf("load.addEventListener('click'") > 0 && widget.indexOf("load.addEventListener('click'") < widget.indexOf("doc.createElement('iframe')"), 'Fun: the iframe is made on the press');
  assert.deepEqual([...widget.matchAll(/^import .* from '([^']+)';$/gm)].map(m => m[1]), ['./config.mjs']);
  const chip = await read('workspace/home/app/components/MusicChip.vue');
  assert.ok(chip.indexOf('<template v-if="!spotifyCard.loaded">') > 0 && chip.indexOf('<template v-if="!spotifyCard.loaded">') < chip.indexOf('<template v-else>') && chip.indexOf('<template v-else>') < chip.indexOf('<iframe'), 'the homepage: the iframe is made on the press');
  assert.match(await read('THIRD_PARTY.md'), /## Spotify\n[\s\S]*No Spotify code is in this repository/);
  for (const text of [page.match(/<dt>The playlist<\/dt>[\s\S]*?<\/dd>/)?.[0] || '', page.match(/<dt>Cookies<\/dt>[\s\S]*?<\/dd>/)?.[0] || '']) assert.match(text, /Spotify/, 'the Borrowed and Cookies rows name the player');
  const { files } = JSON.parse(await read('workspace/home/release/stamp.json'));
  assert.ok(files.length > 0);
  for (const { file } of files) {
    assert.doesNotMatch(file, /\.(?:mp3|ogg|oga|wav|m4a|aac|flac|opus|webm)$/i, `${file}: the sounds are synthesized`);
    if (/\.(?:html|js)$/.test(file)) assert.doesNotMatch(await read(`workspace/home/release/${file}`), /gtag\(|googletagmanager|google-analytics/, `${file}: no analytics`);
  }
});
