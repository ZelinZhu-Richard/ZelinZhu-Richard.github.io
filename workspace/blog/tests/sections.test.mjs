// The section modules on the instrument look (Blog, Skills, Colophon, Work, Now): each writes its body with the shared
// markup from site/instrument.mjs. Checked here because this folder's tests run with npm test (package.json lists the
// folders it runs; workspace/skills, workspace/work and workspace/now have tests of their own as well).
import { test } from 'node:test';
import assert from 'node:assert/strict';

const bodies = async () => {
  const { blogIndex, blogPost } = await import('../page.mjs');
  const { skillsPage } = await import('../../skills/page.mjs');
  const { colophonPage } = await import('../../colophon/page.mjs');
  const { workPage } = await import('../../work/page.mjs');
  const { nowPage } = await import('../../now/page.mjs');
  const { NOW } = await import('../../now/now.mjs');
  const post = { slug: 'a-post', title: 'A post', date: '2026-11-12', summary: 'One line.', body: '<p>Text.</p>' };
  return { '/blog/': blogIndex([post]), '/blog/a-post/': blogPost(post), '/skills/': skillsPage, '/colophon/': colophonPage(), '/work/': workPage(), '/now/': nowPage(NOW) };
};

test('every section body is whole instrument markup: one opening, the line’s start, chapters it can stop at, live anchors', async () => {
  for (const [path, html] of Object.entries(await bodies())) {
    assert.equal(html.split('<h1').length, 2, `${path}: one h1`);
    assert.equal(html.split('<section class="opening').length, 2, `${path}: one opening`);
    assert.equal(html.split('data-trace="start"').length, 2, `${path}: the drawn line starts once, at the eyebrow`);
    assert.doesNotMatch(html, /data-trace="end"/, `${path}: the footer's invitation ends it, not the body`);
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
    assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), [], `${path}: unique ids`);
    for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.includes(id), `${path}: #${id} exists`);
    for (const [, id] of html.matchAll(/aria-labelledby="([^"]+)"/g)) assert.ok(ids.includes(id), `${path}: the label #${id} exists`);
    for (const m of html.matchAll(/<section id="([\w-]+)" class="chapter[^"]*"/g)) assert.match(html, new RegExp(`<section id="${m[1]}" class="chapter[^"]*"[^>]* data-trace="stop">`), `${path}: #${m[1]} is a stop on the line`);
    // Leads are plain text (motion.js splits them into words) and the hero is the page's own, at the contract sizes.
    for (const [, lead] of html.matchAll(/<p class="chapter-lead" data-reveal="rise" data-fill>([^]*?)<\/p>/g)) assert.doesNotMatch(lead, /</, `${path}: a lead is plain text`);
    for (const [, src, w, h] of html.matchAll(/<img src="(\/scenes\/[^"]+)" alt="" width="(\d+)" height="(\d+)"/g)) assert.ok(/^\/scenes\/(?:blog|skills|colophon|work|daily)-hero\.webp$/.test(src) && w === '1800' && h === '1500', `${path}: ${src}`);
    for (const m of html.matchAll(/<a [^>]*href="https:[^"]+"[^>]*>/g)) assert.match(m[0], /target="_blank" rel="noopener noreferrer"/, `${path}: ${m[0]}`);
    assert.doesNotMatch(html, /neuroscience/i, `${path}: the research is machine learning on images`);
    assert.doesNotMatch(html, /\bundefined\b|\bNaN\b|\[object /, `${path}: no value left unset`);
    assert.doesNotMatch(html, /href="\/(?:choices|duke|hq|repolarisdm)(?:[\/?#"])/, `${path}: no unlisted page`);
  }
});

test('each page has its own illustration: Blog, Skills, Colophon and Work theirs, Now shares Daily’s', async () => {
  const pages = await bodies();
  const hero = html => html.match(/<img src="\/scenes\/([\w-]+)-hero\.webp"/)?.[1] || null;
  assert.deepEqual(Object.fromEntries(Object.entries(pages).map(([path, html]) => [path, hero(html)])), { '/blog/': 'blog', '/blog/a-post/': null, '/skills/': 'skills', '/colophon/': 'colophon', '/work/': 'work', '/now/': 'daily' });
});
