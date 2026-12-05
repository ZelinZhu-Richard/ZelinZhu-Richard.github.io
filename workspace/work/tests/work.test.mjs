// Tests for /work/ (../page.mjs) and the stylesheet /work/, /projects/, /fun/ and /art/ share (../style.css).
// Run: node --test workspace/work/tests/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PROJECTS } from '../../../site/content.mjs';
import { WORK_COUNTS, WORK_GROUPS, WORK_HERO, workItem, workPage } from '../page.mjs';

const css = await readFile(new URL('../style.css', import.meta.url), 'utf8');
const html = workPage();

test('the opening: what the page holds, counted from the data, beside the illustration', () => {
  assert.ok(html.includes('<p class="eyebrow" data-reveal="eyebrow" data-trace="start">Things I’ve built · 2025–2026</p>\n<h1 id="work-title" data-reveal="lines" data-parallax-top="14">Work</h1>'));
  assert.equal(WORK_COUNTS.total, ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'][PROJECTS.length]);
  assert.ok(html.includes(`data-fill>${WORK_COUNTS.total} projects. ${WORK_COUNTS.research} are quant and AI evaluation work. ${WORK_COUNTS.site} live on this site:`));
  assert.deepEqual(WORK_HERO, { src: '/scenes/work-hero.webp', sm: '/scenes/work-hero-sm.webp', width: 1800, height: 1500, smWidth: 900, smHeight: 750 });
  assert.ok(html.includes('<img src="/scenes/work-hero.webp" srcset="/scenes/work-hero-sm.webp 900w, /scenes/work-hero.webp 1800w" sizes="min(55vw, 108vh - 104px)" alt="" width="1800" height="1500" loading="eager" fetchpriority="high" decoding="async">'));
});

test('every project is on the page once, with its live link and its source, numbered in page order', () => {
  const order = WORK_GROUPS.flatMap(([group]) => PROJECTS.filter(p => p.group === group));
  assert.equal(order.length, PROJECTS.length, 'every project is in a group');
  order.forEach((p, i) => {
    assert.equal(html.split(`<article class="work-item work-item--${p.group}" id="${p.id}">`).length, 2, p.id);
    assert.ok(html.includes(`href="${p.live}"`) && html.includes(`href="${p.repo}"`), p.id);
    assert.ok(html.includes(`<li><a href="#${p.id}"><span class="dial" aria-hidden="true">${String(i + 1).padStart(2, '0')}</span> <span class="work-index-name">${p.name}</span>`), `${p.id} in the readout`);
  });
  // Projects are entries under their group's chapter heading.
  assert.equal(html.split('<h3>').length - 1, PROJECTS.length);
});

test('one chapter per group, with its giant numeral, its dial and its lead; the page scale marks them', () => {
  const chapters = [...html.matchAll(/<section id="([\w-]+)" class="chapter" aria-labelledby="\1-title" data-trace="stop">\n<span class="rule rule--down" aria-hidden="true" data-reveal="rule"><span><\/span><\/span>\n<header class="chapter-rail"><span class="chapter-numeral" aria-hidden="true" data-drift="44">(\d\d)<\/span><h2 id="\1-title" data-reveal="lines"><span class="dial" data-count>\2<\/span> ([^<]+)<\/h2><\/header>\n<div class="chapter-body">\n<p class="chapter-lead" data-reveal="rise" data-fill>([^<]+)<\/p>/g)].map(m => m.slice(1));
  assert.deepEqual(chapters, [['quant', '01', 'Quant and AI evaluation', 'Longer projects. All Python.'], ['on-this-site', '02', 'On this site', 'Things that live on this site. Open them.']]);
  const scale = html.slice(0, html.indexOf('</nav>'));
  assert.deepEqual([...scale.matchAll(/<a href="#([\w-]+)">/g)].map(m => m[1]), ['quant', 'on-this-site']);
});

test('a project row is dense and built from the shared project parts: the spec, the links, a plate or the inset', () => {
  const p = PROJECTS.find(x => x.image);
  const row = workItem(p, 1);
  assert.match(row, /^<article class="work-item work-item--site" id="[\w-]+">\n<header class="work-head">\n<p class="work-num">01<\/p>\n<h3>/);
  assert.ok(row.includes('<dl class="spec spec--facts" data-reveal="items">\n<div><dt>Year</dt>'));
  assert.ok(row.includes(`<figure class="shot" data-reveal="rise">\n<span class="plate-marks" aria-hidden="true"><i></i><i></i><i></i><i></i></span>\n<img src="${p.image.src}" alt="${p.image.alt}"`));
  assert.ok(!row.includes('loading="lazy"'), 'the first picture on a page is not lazy');
  assert.ok(workItem(p, 2).includes('loading="lazy"'));
  assert.match(row, /<p class="chapter-more" data-reveal="rise"><a href="[^"]+"[^>]*>[^<]+ <span aria-hidden="true">[↗→]<\/span>/);
  assert.ok(row.includes(`aria-label="Source for ${p.name} (opens in a new tab)"`));
  const q = PROJECTS.find(x => x.artifact);
  // Its box scrolls where the lines are wider than the column, so the keyboard can reach it: a region named by its caption.
  assert.ok(workItem(q, 1).includes(`<figure class="artifact" data-reveal="rise">\n<figcaption>${q.artifact.label}</figcaption>\n<pre tabindex="0" role="region" aria-label="${q.artifact.label}"><code>`));
  assert.ok(html.includes('<aside class="related" data-reveal="rise">\n<p>More context</p>'));
});

test('the stylesheet’s instrument rules are scoped, take the tokens, and nothing tilts or casts a hard shadow', () => {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const at = plain.indexOf('html[data-look="instrument"]');
  assert.ok(at > 0);
  const instrument = plain.slice(at);
  for (const [, head] of instrument.matchAll(/(?:^|[{}])([^{}]+)\{/g)) {
    if (head.trim().startsWith('@')) continue;
    for (const selector of head.split(/,(?![^(]*\))/)) assert.match(selector.trim(), /^html(?:\.sky-live)?\[data-look="instrument"\]/, selector);
  }
  assert.doesNotMatch(instrument, /#[0-9a-f]{3,8}\b|\b(?:rgb|hsl)a?\(|--amber|--violet|box-shadow:(?!none)|text-shadow|backdrop-filter|rotate\(|Neoris/i);
  // The rows' shared parts are styled once, in portfolio.css, as on /projects/: here they are only placed in the row.
  const shared = [...instrument.matchAll(/([^{}]*\.(?:spec|shot|artifact|related)\b[^{}]*)\{([^}]*)\}/g)];
  for (const [, selector, body] of shared) assert.match(body, /^(?:(?:max-width|margin(?:-top)?):[^;]+;?)+$/, `${selector.trim()} only places the part`);
});
