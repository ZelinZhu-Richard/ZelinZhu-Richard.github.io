// Locked posts (../seal.mjs, ../unlock.js): the words are encrypted, and only the box ships.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { seal, unseal } from '../seal.mjs';
import { blogPost, checkPosts, sealedContent } from '../page.mjs';
import { blogFeed } from '../feed.mjs';
import { POSTS } from '../entries.mjs';

const LOCKED_POST = { slug: 'secret', title: 'Secret', date: '2026-12-16', summary: 'Shh.' };
const HTML = '<!-- stickers: {"two": "moon"} -->\n<h2 id="one">One</h2><p>The hidden words.</p><h2 id="two">Two</h2><p>More.</p><h2 id="three">Three</h2>';

test('a sealed box opens with its password and with nothing else', async () => {
  const box = await seal({ body: '<p>The hidden words.</p>', toc: '' }, 'right horse battery', 1000);
  assert.equal(box.hash, 'SHA-512');
  assert.doesNotMatch(JSON.stringify(box), /hidden/);
  assert.deepEqual(await unseal(box, 'right horse battery'), { body: '<p>The hidden words.</p>', toc: '' });
  await assert.rejects(unseal(box, 'wrong'));
});

test('two seals of the same post never share a salt or an iv', async () => {
  const [a, b] = await Promise.all([seal({ body: 'x' }, 'pw', 1000), seal({ body: 'x' }, 'pw', 1000)]);
  assert.notEqual(a.salt, b.salt);
  assert.notEqual(a.iv, b.iv);
  assert.notEqual(a.data, b.data);
});

test('sealedContent puts the stickers and the contents inside the box, and counts what the page shows', () => {
  const { content, minutes, sections } = sealedContent(LOCKED_POST, HTML);
  assert.equal(sections, 3);
  assert.equal(minutes, 1);
  assert.match(content.body, /<img class="sticker sticker--a sticker--at-h" src="\/blog\/stickers\/moon.svg"[^>]*>\n<h2 id="two">/);
  assert.doesNotMatch(content.body, /<!-- stickers/);
  assert.match(content.toc, /<a href="#one">One<\/a>/);
  assert.throws(() => sealedContent(LOCKED_POST, '<!-- stickers: {"nope": "moon"} --><h2 id="one">One</h2>'), /not in the post/);
});

test('a locked post must not also carry its body, and its box must be complete', () => {
  const box = { v: 1, hash: 'SHA-512', rounds: 1, salt: 's', iv: 'i', data: 'd', minutes: 1, sections: 1 };
  assert.doesNotThrow(() => checkPosts([{ ...LOCKED_POST, locked: box }]));
  assert.throws(() => checkPosts([{ ...LOCKED_POST, locked: box, body: '<p>words</p>' }]), /must not be in a committed file/);
  assert.throws(() => checkPosts([{ ...LOCKED_POST, locked: { ...box, data: undefined } }]), /missing data/);
});

test('a locked page and the feed carry the box and a note, never the words', async () => {
  const box = { ...(await seal({ body: '<p>The hidden words.</p>', toc: '' }, 'pw', 1000)), minutes: 3, sections: 2 };
  const post = { ...LOCKED_POST, locked: box };
  const page = blogPost(post);
  assert.match(page, /<form class="post-lock" data-post-lock>/);
  assert.match(page, /<script type="application\/json" id="post-sealed">\{"v":1,"hash":"SHA-512"/);
  assert.match(page, /<dd>Essay · Locked<\/dd>/);
  assert.match(page, /<dd>3 min<\/dd>/);
  assert.doesNotMatch(page, /hidden words|post-toc/);
  const feed = blogFeed([post]);
  assert.match(feed, /This post is locked\./);
  assert.doesNotMatch(feed, /hidden words|post-sealed/);
});

test('every shipped locked post is sealed, and its private HTML is gitignored', async () => {
  const ignore = await readFile(new URL('../../../.gitignore', import.meta.url), 'utf8');
  assert.match(ignore, /^\*\*\/_private\/$/m);
  for (const post of POSTS.filter(p => 'locked' in p)) {
    assert.ok(post.locked && post.locked.data, `${post.slug}: run npm run seal`);
    assert.equal(post.body, undefined, post.slug);
  }
});
