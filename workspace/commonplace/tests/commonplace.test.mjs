// Commonplace: its entries, its page (the great book), the bookcases, the page turning and the files that ship.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { ENTRIES, TOPICS } from '../entries.mjs';
import { COMMONPLACE_PATH, STATIC_LINK, checkEntries, commonplaceChapter, commonplacePage, shelves } from '../page.mjs';
import { drawn, leavesAt } from '../leaves.js';
import { RING, createBell, ringSamples, strikes } from '../bell.js';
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
  for (const part of ['<a class="cp-home" href="/">Richard Zhu</a>', '<a href="/blog/">Back to the blog</a>', STATIC_LINK, 'data-motion hidden', 'data-mute hidden', 'data-skip hidden', 'data-turn hidden', 'in the library" hidden']) assert.ok(html.includes(part), part);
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
  const html = commonplacePage([entry()], undefined, [{ zh: '别停。', en: 'Don’t <stop>.' }, { en: 'Go.', picture: { file: 'a-bear.webp', alt: 'A "bear"' } }]);
  assert.match(html, /<li><p lang="zh-Hans">别停。<\/p><p lang="en">Don’t &lt;stop&gt;\.<\/p><\/li><li><img src="[^"]+art\/a-bear\.webp" alt="A &quot;bear&quot;"[^>]*><p lang="en">Go\.<\/p><\/li>/); assert.match(html, /href="#telephone"/); assert.match(html, /data-phone/);
  const long = commonplacePage([entry()], undefined, Array.from({ length: 11 }, (_, i) => ({ en: `Line ${i}.` }))); assert.equal(long.split('class="cp-calls"').length, 4); assert.equal(long.split('id="telephone"').length, 2); for (let i = 0; i < 11; i++) assert.equal(long.split(`>Line ${i}.<`).length, 2);
  for (const bad of [[], [{}], [{ zh: ' ' }], [{ fr: 'Allô' }], [{ en: 'x'.repeat(121) }], [{ picture: { file: 'a.webp', alt: 'A' } }], [{ en: 'Go.', picture: { file: '../a.webp', alt: 'A' } }], [{ en: 'Go.', picture: { file: 'a.webp' } }]]) assert.throws(() => commonplacePage([entry()], undefined, bad), /telephone|message/);
});

test('the bell rings twice and rests, fades to nothing before it rings again, and never clips', () => {
  assert.deepEqual([0, 0.2, 0.5, 0.8, 1.2, 3].map(strikes), [true, true, false, true, false, false]);
  const rate = 8000; const ring = ringSamples(rate); const loud = (a, b) => Math.sqrt(ring.slice(a * rate, b * rate).reduce((sum, v) => sum + v * v, 0) / ((b - a) * rate));
  assert.ok(ring.length / rate < RING.every); assert.ok(ring.every(v => Math.abs(v) <= 1)); assert.ok(Math.abs(ring.at(-1)) < 1e-6);
  assert.ok(loud(0.1, 0.4) > 0.1); assert.ok(loud(0.5, 0.6) < loud(0.2, 0.4)); assert.ok(loud(2, 2.2) < 0.02);
});

test('the bell makes no sound until a press or a key, and none while it is muted or the tab is left', () => {
  const started = []; const node = () => ({ connect: to => to, disconnect() {}, gain: { cancelScheduledValues() {}, setTargetAtTime() {} }, frequency: { setTargetAtTime() {} }, pan: { setTargetAtTime() {} }, start() { started.push(this); }, stop() { this.stopped = true; } }); let made = 0;
  class Context { constructor() { made++; this.state = 'suspended'; this.sampleRate = 8000; this.currentTime = 0; this.destination = node(); } resume() { this.state = 'running'; return Promise.resolve(); } suspend() { this.state = 'suspended'; return Promise.resolve(); } createBuffer() { return { copyToChannel() {} }; } createBufferSource() { return node(); } createBiquadFilter() { return node(); } createGain() { return node(); } createStereoPanner() { return node(); } }
  const win = { AudioContext: Context, navigator: { userActivation: { isActive: false } } }; const bell = createBell(win);
  bell.ring(); bell.unlock(); bell.ring(); assert.equal(made, 0); assert.equal(started.length, 0);
  win.navigator.userActivation.isActive = true; bell.unlock(); bell.unlock(); assert.equal(made, 1); bell.ring({ near: 0.5 }); assert.equal(started.length, 1); assert.ok(bell.state().ringing); bell.nearer({ near: 0.9, pan: 0, within: false });
  bell.hush(); assert.ok(started[0].stopped); assert.doesNotThrow(() => bell.nearer({ near: 1, pan: 0, within: false })); bell.ring(); bell.mute(true); assert.ok(started[1].stopped); bell.ring(); assert.equal(started.length, 2);
  bell.mute(false); bell.ring(); bell.rest(true); assert.ok(started[2].stopped); assert.equal(bell.state().context, 'suspended'); bell.rest(false); assert.equal(bell.state().context, 'running');
  assert.equal(createBell({ navigator: {} }).able, false);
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
  for (const file of ['commonplace.js', 'bell.js', 'leaves.js', 'library.js', 'style.css']) assert.doesNotMatch(await read(file), /https?:\/\//, file);
  assert.ok(TOPICS.length >= 1);
});
