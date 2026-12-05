import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SCENES } from '../../../site/pages.mjs';
import { renderFlash, PAGE } from '../build.mjs';

// The page on the instrument look (tests/app-pages.test.mjs checks the frame of all four app pages): what the designer
// needs from its markup is all there, once, and the card it exports is the same card as before.
const html = await renderFlash();
const read = file => readFile(new URL(`../${file}`, import.meta.url), 'utf8');

test('every element the designer looks up is on the page, once (the ones it writes itself aside)', async () => {
  const editor = await read('editor.js');
  const written = new Set([...editor.matchAll(/id="([\w-]+)"/g)].map(m => m[1]));
  const ids = new Set([...editor.matchAll(/querySelector\('#([\w-]+)'\)/g)].map(m => m[1]).filter(id => !written.has(id)));
  assert.ok(ids.size >= 10, `editor.js looks up ${ids.size} ids`);
  for (const id of ids) assert.equal(html.split(`id="${id}"`).length, 2, `#${id} once`);
  for (const host of ['flash-aurora', 'flash-card-host', 'flash-scene']) assert.equal(html.split(`class="${host}"`).length, 2, `.${host} once`);
  assert.ok(html.includes('<section class="station app-panel" aria-label="Holographic card designer">'));
  assert.ok(html.includes('Download interactive card') && html.includes('auto-saved locally'));
  // "Customize" is the panel's heading under the page's one h1.
  assert.ok(html.includes('<h2 id="customize" tabindex="-1">Customize</h2>'));
});

test('the opening and the hand of cards; the card itself (card.css, embedded in every download) is untouched', async () => {
  assert.equal(PAGE.path, '/flash/');
  assert.ok(html.includes('<h1 id="flash-title" data-reveal="lines" data-parallax-top="14">Flash</h1>'));
  assert.ok(html.includes('05 / 07 · Holographic card station'));
  assert.ok(html.includes(SCENES.cards.src) && html.includes(SCENES.cards.sm));
  const card = await read('card.css');
  assert.match(card, /font-family:FlashSerif;src:url\('\.\/assets\/InstrumentSerif-Regular\.ttf'\)/);
  assert.doesNotMatch(card, /data-look/, 'card.css stays the card\'s own, outside the look');
  // The page sets the stage under the card on the look's night; the downloaded card keeps its own.
  assert.match(await read('editor.css'), /html\[data-look="instrument"\] \.station>\.flash-scene\{[^}]*background:var\(--stage\)/);
});
