import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { pages } from '../../../site/pages.mjs';
import { DEMOS } from '../page.mjs';

const asset = name => new URL(`../assets/${name}`, import.meta.url);

test('every demo has its player, poster and source, at the address its README links to', () => {
  const html = pages().get('demos/index.html');
  assert.deepEqual(DEMOS.map(d => d.id), ['equalvoice', 'nexus-tensor-alpha', 'outreach-desk', 'hollow-dawn', 'music-tuner']);
  assert.equal(html.match(/<video controls playsinline preload="none"/g).length, DEMOS.length);
  for (const d of DEMOS) {
    for (const part of [`<section id="${d.id}"`, `src="/demos/assets/${d.id}.mp4"`, `data-poster="/demos/assets/${d.id}-poster.webp"`, `href="${d.repo}"`]) assert.ok(html.includes(part), `${d.id}: ${part}`);
  }
});

test('each film starts before it has fully loaded, and its stated size is true', () => {
  for (const d of DEMOS) {
    const file = readFileSync(asset(`${d.id}.mp4`));
    assert.ok(file.indexOf('moov') < file.indexOf('mdat'), `${d.id}: metadata at the front`);
    assert.equal(`${(statSync(asset(`${d.id}.mp4`)).size / 1e6).toFixed(1)} MB`, d.size, d.id);
  }
});
