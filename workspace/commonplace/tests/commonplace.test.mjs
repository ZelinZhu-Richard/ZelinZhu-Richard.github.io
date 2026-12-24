// Commonplace: its entries, its page, the filter, the bays and the files that ship.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { ENTRIES, TOPICS } from '../entries.mjs';
import { COMMONPLACE_PATH, checkEntries, commonplaceChapter, commonplacePage, peopleOf, shelves } from '../page.mjs';
import { matches } from '../commonplace.js';
import { archPoints, planBays, PER_BAY } from '../library.js';
import { checkPosts } from '../../blog/page.mjs';

const read = file => readFile(new URL(`../${file}`, import.meta.url), 'utf8');
const entry = (over = {}) => ({ id: 'an-entry', kind: 'method', topic: 'ideas', title: 'A title', person: 'Ada & Co', source: { title: 'A <talk>', url: 'https://example.com/a', year: 1843 }, text: 'Some words.', added: '2026-12-24', ...over });

test('the shipped entries are publishable, and every one links to where it was read', () => {
  assert.equal(checkEntries(ENTRIES), ENTRIES);
  const html = commonplacePage();
  for (const e of ENTRIES) { assert.ok(html.includes(`<li class="cp-entry" id="${e.id}"`), e.id); if (e.source) assert.ok(html.includes(`href="${e.source.url}" target="_blank" rel="noopener noreferrer"`), e.id); }
  assert.ok(html.length < 200000);
});

test('a bad entry fails the build, and says why', () => {
  for (const [over, why] of [[{ id: 'Bad Id' }, /id must be/], [{ id: 'library' }, /one the page uses/], [{ id: 'ideas' }, /used twice/], [{ kind: 'saying' }, /kind must be/], [{ topic: 'cooking' }, /no topic "cooking"/], [{ title: 'x'.repeat(33) }, /longer than 32/], [{ text: '' }, /text is missing/], [{ steps: [] }, /steps/], [{ added: '2026-02-31' }, /real day/], [{ added: 'today' }, /real day/], [{ person: '' }, /person is missing/], [{ source: undefined }, /source is missing/], [{ source: { title: 'A', url: 'javascript:alert(1)' } }, /full url/], [{ sorce: {} }, /no field "sorce"/]]) assert.throws(() => checkEntries([entry(over)]), why, JSON.stringify(over));
  assert.throws(() => checkEntries([entry(), entry()]), /used twice/);
  assert.doesNotThrow(() => checkEntries([entry({ kind: 'thought', person: undefined, source: undefined })]), 'a thought of my own needs neither');
});

test('the page escapes what it is given, keeps topics in order and leaves empty ones out', () => {
  const html = commonplacePage([entry({ topic: 'working', id: 'later' }), entry({ note: 'My "take".' })]);
  assert.match(html, /Ada &amp; Co/); assert.match(html, /A &lt;talk&gt;/); assert.match(html, /My take<\/span> My &quot;take&quot;\./);
  assert.ok(html.indexOf('id="ideas"') < html.indexOf('id="working"')); assert.doesNotMatch(html, /id="building"/);
  assert.equal(html.split('<h1').length, 2); assert.equal(html.split('data-trace="start"').length, 2);
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]); assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), []);
  assert.deepEqual(shelves([entry()]).map(t => t.id), ['ideas']);
  assert.deepEqual(peopleOf([entry(), entry({ id: 'b' }), entry({ id: 'c', person: 'Aaron' })]), [{ name: 'Aaron', n: 1 }, { name: 'Ada & Co', n: 2 }]);
});

test('without JavaScript nothing dead is shown: the controls ship hidden, the catalogue does not', () => {
  const html = commonplacePage();
  for (const part of ['data-gate hidden', 'data-bar hidden', 'data-filter hidden', 'hidden></div>\n<noscript>']) assert.ok(html.includes(part), part);
  assert.doesNotMatch(html, /<li class="cp-entry"[^>]* hidden/);
});

test('the Blog index links every shelf; a post cannot take the library’s address', () => {
  const html = commonplaceChapter('06.2');
  for (const t of shelves()) assert.ok(html.includes(`href="${COMMONPLACE_PATH}#${t.id}"`), t.id);
  assert.equal(commonplaceChapter('06.2', []), '');
  assert.throws(() => checkPosts([{ slug: 'commonplace', title: 'x', date: '2026-01-01', summary: 'x', body: 'x' }]), /library/);
});

test('the filter needs every word, in any order, and reads straight and curly apostrophes alike', () => {
  const e = { kind: 'quote', person: 'Paul Graham', words: 'Live in the future Paul Graham what’s missing' };
  assert.ok(matches(e)); assert.ok(matches(e, { q: "graham WHAT'S" })); assert.ok(matches(e, { kind: 'quote', person: 'Paul Graham' }));
  assert.ok(!matches(e, { q: 'graham bezos' })); assert.ok(!matches(e, { kind: 'method' })); assert.ok(!matches(e, { person: 'Jeff Bezos' }));
});

test('a topic with many books takes more bays and loses none; the arch meets at its point', () => {
  const many = Array.from({ length: PER_BAY * 2 + 1 }, (_, i) => ({ id: `e${i}` }));
  const bays = planBays([{ id: 'a', name: 'A', entries: many }, { id: 'b', name: 'B', entries: [{ id: 'z' }] }]);
  assert.deepEqual(bays.map(b => [b.topic, b.entries.length]), [['a', PER_BAY], ['a', PER_BAY], ['a', 1], ['b', 1]]);
  const arch = archPoints(3, 5); const top = arch[(arch.length - 1) / 2];
  assert.ok(Math.abs(top[0]) < 1e-9 && Math.abs(top[1] - 5) < 1e-9); assert.ok(Math.abs(arch[0][0] + 3) < 1e-9 && Math.abs(arch.at(-1)[0] - 3) < 1e-9);
});

test('the three.js bundle is the recorded one, with its license, and nothing loads from another host', async () => {
  const manifest = JSON.parse(await read('vendor/manifest.json')); const bundle = await readFile(new URL('../vendor/three.js', import.meta.url));
  assert.equal(createHash('sha256').update(bundle).digest('hex'), manifest.sha256);
  assert.equal(JSON.parse(await read('package.json')).devDependencies.three, manifest.version);
  assert.match(await read('vendor/THREE-LICENSE.txt'), /MIT License/);
  for (const file of ['commonplace.js', 'library.js', 'style.css']) assert.doesNotMatch(await read(file), /https?:\/\//, file);
  assert.ok(TOPICS.length >= 1);
});
