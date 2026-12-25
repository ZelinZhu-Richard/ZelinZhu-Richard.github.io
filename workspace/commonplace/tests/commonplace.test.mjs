// Commonplace: its entries, its page (the great book), the bookcases, the page turning and the files that ship.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { ENTRIES, TOPICS } from '../entries.mjs';
import { COMMONPLACE_PATH, STATIC_LINK, checkEntries, commonplaceChapter, commonplacePage, shelves } from '../page.mjs';
import { drawn, leavesAt } from '../leaves.js';
import { archPoints, planCases, shelfRows, PER_CASE } from '../library.js';
import { checkPosts } from '../../blog/page.mjs';

const read = file => readFile(new URL(`../${file}`, import.meta.url), 'utf8');
const entry = (over = {}) => ({ id: 'an-entry', kind: 'method', topic: 'startups', title: 'A title', person: 'Ada & Co', source: { title: 'A <talk>', url: 'https://example.com/a', year: 1843 }, text: 'Some words.', added: '2026-12-24', ...over });

test('the shipped entries are publishable, and every one links to where it was read', () => {
  assert.equal(checkEntries(ENTRIES), ENTRIES);
  const html = commonplacePage();
  for (const e of ENTRIES) { assert.ok(html.includes(`<article class="cp-leaf cp-entry" id="${e.id}"`), e.id); if (e.source) assert.ok(html.includes(`href="${e.source.url}" target="_blank" rel="noopener noreferrer"`), e.id); }
  assert.ok(html.length < 200000);
});

test('a bad entry fails the build, and says why', () => {
  for (const [over, why] of [[{ id: 'Bad Id' }, /id must be/], [{ id: 'book' }, /one the page uses/], [{ id: 'startups' }, /used twice/], [{ kind: 'saying' }, /kind must be/], [{ topic: 'cooking' }, /no topic "cooking"/], [{ title: 'x'.repeat(33) }, /longer than 32/], [{ text: '' }, /text is missing/], [{ steps: [] }, /steps/], [{ parts: [{ person: 'Ada' }] }, /parts/], [{ added: '2026-02-31' }, /real day/], [{ added: 'today' }, /real day/], [{ person: '' }, /person is missing/], [{ source: undefined }, /source is missing/], [{ source: { title: 'A', url: 'javascript:alert(1)' } }, /full url/], [{ sorce: {} }, /no field "sorce"/]]) assert.throws(() => checkEntries([entry(over)]), why, JSON.stringify(over));
  assert.throws(() => checkEntries([entry(), entry()]), /used twice/);
  assert.doesNotThrow(() => checkEntries([entry({ kind: 'thought', person: undefined, source: undefined })]), 'a thought of my own needs neither');
});

test('the page escapes what it is given, keeps topics in order and leaves empty ones out', () => {
  const html = commonplacePage([entry({ topic: 'tech', id: 'later' }), entry({ note: 'My "take".' })]);
  assert.match(html, /Ada &amp; Co/); assert.match(html, /A &lt;talk&gt;/); assert.match(html, /My take<\/span> My &quot;take&quot;\./);
  assert.ok(html.indexOf('id="startups"') < html.indexOf('id="tech"')); assert.doesNotMatch(commonplacePage([entry()]), /id="tech"/);
  assert.equal(html.split('<h1').length, 2);
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]); assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), []);
  assert.deepEqual(shelves([entry()]).map(t => t.id), ['startups']);
});

test('the page is only the library: its own files, the way out, and no controls that need a script', () => {
  const html = commonplacePage();
  assert.deepEqual([...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(m => m[1]), [`${COMMONPLACE_PATH}style.css`]);
  assert.deepEqual([...html.matchAll(/<script\b[^>]*\ssrc="([^"]+)"/g)].map(m => m[1]), [`${COMMONPLACE_PATH}commonplace.js`]);
  assert.doesNotMatch(html, /data-look=|ascii-sharks|<iframe|<video/);
  for (const part of ['<a class="cp-home" href="/">Richard Zhu</a>', '<a href="/blog/">Back to the blog</a>', STATIC_LINK, 'data-motion hidden', 'data-skip hidden', 'data-turn hidden', 'in the library" hidden']) assert.ok(html.includes(part), part);
});

test('the great book says what this is and how to read it, then holds every entry, reachable from its contents', () => {
  const html = commonplacePage(); const at = text => { const i = html.indexOf(text); assert.ok(i > 0, text); return i; };
  assert.ok(at('A commonplace book is') < at('Read it here') && at('Read it here') < at('Or walk around') && at('Or walk around') < at('id="contents"'));
  for (const e of ENTRIES) assert.ok(at(`href="#${e.id}"`) < at(`id="${e.id}"`), e.id);
  for (const t of shelves()) assert.ok(html.includes(`<a href="#${t.id}">`) && html.includes(`id="${t.id}"`), t.id);
});

test('a book that compares people names them on its cover and in the contents, and says who told it', () => {
  const html = commonplacePage([entry({ parts: [{ person: 'Grace', way: 'try <it>', text: 'One.' }, { person: 'Alan', way: 'prove it', text: 'Two.' }] })]);
  assert.match(html, /data-person="Grace, Alan"/); assert.match(html, /<span>Grace, Alan<\/span><\/li>/); assert.match(html, /<dt>Grace: <span>try &lt;it&gt;<\/span><\/dt><dd>One\.<\/dd>/); assert.match(html, /Told by Ada &amp; Co/);
});

test('every unseen box you can press is placed in the hall, or the pointer goes straight through it', async () => {
  const source = await read('library.js'); const unseen = [...source.matchAll(/const (\w+) = new T\.Mesh\([^;]*;\s*\1\.visible = false;/g)].map(m => m[1]);
  assert.ok(unseen.includes('door') && unseen.includes('callBox')); for (const name of unseen) assert.ok(source.includes(`${name}.updateMatrixWorld()`), name);
});

test('the telephone says every message, in either language or both, and refuses an empty one', () => {
  const html = commonplacePage([entry()], undefined, [{ zh: '别停。', en: 'Don’t <stop>.' }, { en: 'Go.' }]);
  assert.match(html, /<li><p lang="zh-Hans">别停。<\/p><p lang="en">Don’t &lt;stop&gt;\.<\/p><\/li><li><p lang="en">Go\.<\/p><\/li>/); assert.match(html, /href="#telephone"/); assert.match(html, /data-phone/);
  for (const bad of [[], [{}], [{ zh: ' ' }], [{ fr: 'Allô' }], [{ en: 'x'.repeat(121) }]]) assert.throws(() => commonplacePage([entry()], undefined, bad), /telephone|message/);
});

test('the Blog index links every shelf; a post cannot take the library’s address', () => {
  const html = commonplaceChapter('06.2');
  for (const t of shelves()) assert.ok(html.includes(`href="${COMMONPLACE_PATH}#${t.id}"`), t.id);
  assert.equal(commonplaceChapter('06.2', []), '');
  assert.throws(() => checkPosts([{ slug: 'commonplace', title: 'x', date: '2026-01-01', summary: 'x', body: 'x' }]), /library/);
});

test('leaves show two to an opening, or one, and never past the ends', () => {
  assert.deepEqual(leavesAt(3, 2, 7), [2, 3]); assert.deepEqual(leavesAt(6, 2, 7), [6]); assert.deepEqual(leavesAt(99, 2, 7), [6]); assert.deepEqual(leavesAt(-2, 2, 7), [0, 1]); assert.deepEqual(leavesAt(3, 1, 7), [3]);
  assert.deepEqual(drawn([{ id: 'a', topic: 't', name: 'T' }, { id: 'b', topic: 'u', name: 'U' }, { id: 'c', topic: 't', name: 'T' }]), [{ id: 't', name: 'T', entries: [{ id: 'a', topic: 't' }, { id: 'c', topic: 't' }] }, { id: 'u', name: 'U', entries: [{ id: 'b', topic: 'u' }] }]);
});

test('it starts with two bookcases; a full one spills into another and loses no book; the arch meets at its point', () => {
  assert.equal(planCases(shelves()).length, 2);
  const many = Array.from({ length: PER_CASE * 2 + 1 }, (_, i) => ({ id: `e${i}` }));
  assert.deepEqual(planCases([{ id: 'a', name: 'A', entries: many }, { id: 'b', name: 'B', entries: [{ id: 'z' }] }]).map(c => [c.topic, c.entries.length]), [['a', PER_CASE], ['a', PER_CASE], ['a', 1], ['b', 1]]);
  for (let n = 0; n <= PER_CASE; n++) { const rows = shelfRows(n); assert.equal(rows.reduce((a, b) => a + b), n); assert.ok(rows.every(r => r >= 0 && r <= PER_CASE / 3), String(n)); }
  const arch = archPoints(3, 5); const top = arch[(arch.length - 1) / 2];
  assert.ok(Math.abs(top[0]) < 1e-9 && Math.abs(top[1] - 5) < 1e-9); assert.ok(Math.abs(arch[0][0] + 3) < 1e-9 && Math.abs(arch.at(-1)[0] - 3) < 1e-9);
});

test('the three.js bundle is the recorded one, with its license, and nothing loads from another host', async () => {
  const manifest = JSON.parse(await read('vendor/manifest.json')); const bundle = await readFile(new URL('../vendor/three.js', import.meta.url));
  assert.equal(createHash('sha256').update(bundle).digest('hex'), manifest.sha256);
  assert.equal(JSON.parse(await read('package.json')).devDependencies.three, manifest.version);
  assert.match(await read('vendor/THREE-LICENSE.txt'), /MIT License/);
  for (const file of ['commonplace.js', 'leaves.js', 'library.js', 'style.css']) assert.doesNotMatch(await read(file), /https?:\/\//, file);
  assert.ok(TOPICS.length >= 1);
});
