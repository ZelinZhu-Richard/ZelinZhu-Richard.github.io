// Only synthetic posts and random test passwords ever go through decryption.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { seal, sealFailure, sealModule, unseal } from '../seal.mjs';
import { checkBox, checkContent } from '../box.js';
import { attachUnlock, cleanFragment } from '../unlock.js';
import { blogIndex, blogPost, checkLockSource, checkPosts, sealedContent } from '../page.mjs';
import { blogFeed } from '../feed.mjs';
import { BLOG_FILES, buildBlog } from '../build.mjs';
import { POSTS } from '../entries.mjs';
import { pages } from '../../../site/pages.mjs';
import { escape } from '../../../site/instrument.mjs';
import { sitemapXml } from '../../../tools/sitemap.mjs';

const LOCKED_POST = { slug: 'secret', title: 'Secret', date: '2026-12-16', summary: 'Shh.', icon: 'moon' };
const HTML = '<!-- stickers: {"two": "moon"} -->\n<h2 id="one">One</h2><p>The hidden words.</p><h2 id="two">Two</h2><p>More.</p><h2 id="three">Three</h2>';
const { content, minutes, sections } = sealedContent(LOCKED_POST, HTML);
const password = randomBytes(24).toString('base64url');
const box = await seal(content, password, LOCKED_POST.slug);
const post = { ...LOCKED_POST, locked: { minutes, sections, ...box } };
const embedded = page => JSON.parse(page.match(/<script type="application\/json" id="post-sealed">([^<]+)<\/script>/)[1]);

test('the generated module exposes only public counts and the box, and CLI diagnostics omit input', async () => {
  const source = await sealModule({ ...LOCKED_POST, locked: null }, HTML, password);
  assert.ok(!source.includes(password));
  assert.doesNotMatch(source, /hidden words|post-toc|stickers|_private|sourceMappingURL/);
  const locked = JSON.parse(source.match(/^export default (\{[^]*\});$/m)[1]);
  assert.equal(locked.minutes, minutes);
  assert.equal(locked.sections, sections);
  const rendered = embedded(blogPost({ ...LOCKED_POST, locked }));
  assert.deepEqual(await unseal(rendered, password, 'secret'), content);
  assert.ok(!sealFailure(new Error(password + HTML)).includes(password));
  await assert.rejects(sealModule(post, HTML, 'short'), error => /at least 16/.test(sealFailure(error)));
});

test('the browser opens the exact v3 JSON rendered by the site, only at its authenticated slug', async () => {
  assert.equal(box.v, 3);
  assert.deepEqual(box.kdf, { name: 'Argon2id', version: 19, memoryKiB: 65536, passes: 3, parallelism: 4, keyBytes: 32 });
  assert.equal(atob(box.salt).length, 16);
  assert.equal(atob(box.iv).length, 12);
  const rendered = embedded(blogPost(post));
  assert.deepEqual(rendered, box);
  assert.deepEqual(await unseal(rendered, password, 'secret'), content);
  await assert.rejects(unseal(box, 'wrong', 'secret'), { name: 'OperationError' });
  await assert.rejects(unseal(box, password, 'other'), /Invalid sealed post/);
  // Even if the claimed slug and route agree, changing both fails GCM authentication.
  await assert.rejects(unseal({ ...box, slug: 'other' }, password, 'other'), { name: 'OperationError' });
  for (const field of ['salt', 'iv', 'data']) {
    const bytes = Buffer.from(box[field], 'base64');
    bytes[bytes.length - 1] ^= 1;
    await assert.rejects(unseal({ ...box, [field]: bytes.toString('base64') }, password, 'secret'), { name: 'OperationError' });
  }
});

test('every seal uses a new salt and IV and refuses weak or unusable passwords', async () => {
  const other = await seal(content, password, 'secret');
  for (const key of ['iv', 'salt', 'data']) assert.notEqual(other[key], box[key]);
  for (const bad of ['', undefined, 'short', 'a'.repeat(32), ' '.repeat(20), ' ' + password, password + '\n', password + '\ud800',
    'abcdef' + 'g'.repeat(20), 'abcdefgh'.repeat(4), '1234567890abcdef', 'Password123456789!',
    'word-one word-one word-one word-one word-one']) {
    await assert.rejects(seal(content, bad, 'secret'), /at least 16/);
  }
  for (const bad of ['../other', '', undefined, 1000]) {
    await assert.rejects(seal(content, password, bad), /Invalid blog slug/);
    assert.throws(() => checkLockSource({ ...post, slug: bad }), /slug/);
  }
  for (const bad of [null, { body: 7, toc: '' }, { body: ' ', toc: '' }, { body: 'a', toc: [] }, { ...content, extra: true }]) {
    assert.throws(() => checkContent(bad), /Invalid sealed post/);
    await assert.rejects(seal(bad, password, 'secret'), /Invalid sealed post/);
  }
});

test('the browser and build reject malformed or unexpected box fields before key derivation', () => {
  const badFields = [
    { v: 0 }, { v: 1 }, { v: 2 }, { v: 4 }, { v: '3' }, { slug: 'other' }, { hash: 'SHA-1' },
    { kdf: null }, { kdf: [] }, { kdf: 'Argon2id' }, { kdf: { ...box.kdf, secret: password } },
    ...Object.keys(box.kdf).flatMap(key => [0, -1, 2 ** 32, undefined, 'SHA-512', String(box.kdf[key])]
      .filter(value => value !== box.kdf[key]).map(value => ({ kdf: { ...box.kdf, [key]: value } }))),
    { rounds: 1 }, { rounds: 2 ** 32 - 1 }, { rounds: '300000' }, { rounds: NaN },
    { salt: box.salt + '\n' }, { salt: box.iv }, { iv: box.salt }, { iv: {} }, { data: undefined },
    { data: btoa('x'.repeat(16)) }, { data: 'not base64' }, { data: 'A'.repeat(3 * 1024 * 1024) },
    { data: '</script><p>words</p>' }, { password }, { body: HTML }, { toc: content.toc },
  ];
  for (const fields of badFields) {
    assert.throws(() => checkBox({ ...box, ...fields }, 'secret'), /Invalid sealed post/);
    assert.throws(() => checkPosts([{ ...post, locked: { ...post.locked, ...fields } }]), /Invalid sealed post/);
  }
  for (const key of Object.keys(box)) {
    const copy = { ...box };
    delete copy[key];
    assert.throws(() => checkBox(copy, 'secret'), /Invalid sealed post/);
  }
  for (const fields of [{ minutes: 0 }, { minutes: '1' }, { sections: -1 }, { sections: 1.5 }, { sections: '<b>oops</b>' }]) {
    assert.throws(() => blogPost({ ...post, locked: { ...post.locked, ...fields } }), /counts/);
  }
  assert.doesNotThrow(() => checkPosts([{ ...post, locked: { ...post.locked, sections: 0 } }]));
});

test('stickers and headings stay inside the box and malformed sticker settings never quote private text', () => {
  assert.equal(sections, 3);
  assert.equal(minutes, 1);
  assert.match(content.body, /<img class="sticker sticker--a sticker--at-h" src="\/blog\/stickers\/moon.svg"[^>]*>\n<h2 id="two">/);
  assert.doesNotMatch(content.body, /<!-- stickers/);
  assert.match(content.toc, /<a href="#one">One<\/a>/);
  const literal = sealedContent(LOCKED_POST, '<!-- stickers: {"a.b": "moon"} --><p id="axb">A</p><p id="a.b">B</p>');
  assert.match(literal.content.body, /<p id="axb">A<\/p><img [^>]+>\n<p id="a.b">/);
  for (const settings of ['{"sensitive": "moon"}', '{"one": "sensitive"}', '{sensitive}', '{"sensitive[": "moon"}']) {
    assert.throws(() => sealedContent(LOCKED_POST, '<!-- stickers: ' + settings + ' --><h2 id="one">One</h2>'),
      error => /sticker/i.test(error.message) && !error.message.includes('sensitive'));
  }
});

test('a locked marker always fails closed, including the initial null placeholder, in pages, index and RSS', () => {
  assert.doesNotThrow(() => checkLockSource({ ...LOCKED_POST, locked: null }));
  const bad = [null, false, undefined, 0, ''].flatMap(locked => [{ ...post, locked }, { ...post, locked, body: HTML }]);
  for (const fields of [{ body: '' }, { body: undefined }, { body: HTML }, { password }, { toc: 'private' }, { stickers: {} }, { egg: {} }]) {
    bad.push({ ...post, ...fields });
  }
  for (const entry of bad) {
    assert.throws(() => checkPosts([entry]));
    assert.throws(() => blogPost(entry));
    assert.throws(() => blogIndex([entry]));
    assert.throws(() => blogFeed([entry]));
  }
});

test('the native POST fallback starts disabled and never has a named password field', () => {
  const page = blogPost(post);
  assert.match(page, /<form class="post-lock" data-post-lock method="post" action="#" autocomplete="off">/);
  const field = page.match(/<input id="post-password"[^>]+>/)[0];
  assert.doesNotMatch(field, /\s(?:name|value|formaction)\b/i);
  assert.match(field, /type="password" autocomplete="off" autocapitalize="none" spellcheck="false" required disabled/);
  assert.match(page, /<button type="submit" disabled>Unlock<\/button>/);
  assert.match(page, /<noscript><p>Unlocking needs JavaScript\.<\/p><\/noscript>/);
});

test('the page, index and feed contain public metadata only', () => {
  const page = blogPost(post);
  assert.match(page, /<dd>Essay · Locked<\/dd>/);
  assert.match(page, /<dd>1 min<\/dd>/);
  assert.match(page, /<dt>Sections<\/dt><dd>3<\/dd>/);
  assert.match(page, /class="post-icon" src="\/blog\/stickers\/moon.svg"/);
  const feed = blogFeed([post]);
  assert.match(feed, /This post is locked\. <a href="https:\/\/zelinzhu-richard\.github\.io\/blog\/secret\/"/);
  const index = blogIndex([post]);
  for (const output of [page, feed, index]) {
    assert.ok(output.includes('Shh.'));
    assert.ok(!output.includes(password));
    assert.doesNotMatch(output, /hidden words|post-toc|#one|sticker--at-h/);
  }
  for (const output of [index, feed]) assert.ok(!output.includes(box.data) && !output.includes('post-sealed'));
});

// A minimal document adapter exercises the actual submit handler and Web Crypto in Node.
function lockForm(textContent, value, path = '/blog/secret/') {
  const result = {};
  const input = { disabled: true, value, focus() { result.focused = true; } };
  const button = { disabled: true };
  const timers = [];
  const error = {};
  const article = { replaceChildren(node) { result.body = node.html; }, querySelector: () => null };
  const layout = {
    prepend(node) { result.toc = node.html; },
    classList: { add(name) { result.layout = name; } },
    removeAttribute(name) { result.removed = name; },
  };
  let submit;
  const form = {
    querySelector: selector => ({ '#post-password': input, button, '.post-lock-error': error })[selector],
    closest: selector => ({ '.post-layout': layout, '.blog-body': article })[selector],
    addEventListener(type, fn) {
      assert.equal(type, 'submit');
      assert.ok(input.disabled && button.disabled, 'both controls must still be disabled at registration');
      submit = fn;
    },
  };
  attachUnlock({
    querySelector: () => form,
    getElementById: () => textContent === null ? null : { textContent },
    location: new URL(path, 'https://example.org'),
    createElement(tag) {
      assert.equal(tag, 'template');
      return { set innerHTML(html) { this.content = { html, querySelectorAll: () => [] }; } };
    },
    defaultView: {
      dispatchEvent(event) { result.event = event.type; },
      setTimeout(callback, delay) { timers.push({ callback, delay }); },
    },
  });
  assert.ok(!input.disabled && !button.disabled, 'enable both controls after handler registration');
  const send = () => submit({ preventDefault() { result.prevented = true; } });
  const attempt = send();
  assert.ok(result.prevented);
  assert.equal(input.value, '');
  return { attempt, result, input, button, error, send, timers };
}

test('repeated failures trigger a capped in-page cooldown with no concurrent submits', async () => {
  const { attempt, send, timers, input, button, error } = lockForm('{', 'wrong');
  await attempt;
  await send();
  assert.equal(timers.length, 0);
  for (const delay of [1000, 2000, 4000, 8000, 16000, 30000, 30000]) {
    input.value = 'wrong';
    await send();
    assert.equal(input.value, '');
    assert.ok(input.disabled && button.disabled && !error.hidden);
    await send();
    assert.equal(timers.length, 1);
    const timer = timers.shift();
    assert.equal(timer.delay, delay);
    timer.callback();
    assert.ok(!input.disabled && !button.disabled);
  }
});

test('a successful submit replaces the lock and inserts the authenticated contents', async () => {
  const { attempt, result, button, input } = lockForm(JSON.stringify(embedded(blogPost(post))), password, '/blog/secret/index.html');
  assert.ok(button.disabled);
  await attempt;
  assert.equal(input.value, '');
  assert.deepEqual(result, { prevented: true, ...content, layout: 'post-layout--toc', removed: 'data-locked', event: 'resize' });
});

test('missing JSON, a broken box, another route and a wrong password leave an empty retryable form', async () => {
  for (const args of [[null, password], ['{', password], ['{}', password], [JSON.stringify(box), password, '/blog/other/'], [JSON.stringify(box), 'wrong']]) {
    const { attempt, result, input, button, error } = lockForm(...args);
    await attempt;
    assert.equal(input.disabled, false);
    assert.equal(button.disabled, false);
    assert.equal(error.hidden, false);
    assert.deepEqual(result, { prevented: true, focused: true });
  }
});

test('only inert blog markup, safe links and local images survive fragment filtering', () => {
  const element = (localName, attrs = {}) => ({
    localName, attrs, namespaceURI: 'http://www.w3.org/1999/xhtml',
    get attributes() { return Object.entries(attrs).map(([name, value]) => ({ name, value })); },
    hasAttribute: name => Object.hasOwn(attrs, name),
    getAttribute: name => attrs[name],
    addEventListener(type, callback) { this[type] = callback; },
    remove() { this.removed = true; },
    removeAttribute(name) { delete attrs[name]; },
    setAttribute(name, value) { attrs[name] = value; },
  });
  const removed = ['script', 'iframe', 'object', 'form', 'style', 'template', 'x-custom'].map(tag => element(tag));
  removed.push(element('p', { is: 'custom-p' }), { ...element('a'), namespaceURI: 'http://www.w3.org/2000/svg' });
  const kept = [
    element('a', { href: 'java\nscript:void(0)', onclick: 'no', target: '_parent' }),
    element('a', { href: 'https://[' }),
    element('a', { href: '#one' }), element('a', { href: 'https://example.org/', target: '_blank' }),
    element('img', { src: '//elsewhere.example/remote', onerror: 'no', srcset: 'remote' }),
    element('img', { src: '/blog/stickers/moon.svg', class: 'sticker', width: '112' }),
    element('div', { style: 'height: 52%;', class: 'post-climb-bar' }),
    element('h2', { id: 'one', style: 'height:25%;background:url(x)', name: 'location' }),
  ];
  cleanFragment({ querySelectorAll: () => [...removed, ...kept] }, new URL('https://example.org/blog/secret/'));
  assert.ok(removed.every(node => node.removed));
  assert.ok(kept.every(node => !node.removed));
  const rel = 'noopener noreferrer';
  assert.deepEqual(kept.map(node => node.attrs), [
    { rel }, { rel }, { href: '#', rel }, { href: 'https://example.org/', target: '_blank', rel }, {},
    { src: '/blog/stickers/moon.svg', class: 'sticker', width: '112' },
    { style: 'height: 52%;', class: 'post-climb-bar' }, { id: 'one' },
  ]);
  const calls = [];
  const heading = {
    closest: selector => selector === '.blog-body',
    scrollIntoView() { calls.push('scroll'); },
    setAttribute() {},
    focus() { calls.push('focus'); },
  };
  kept[2].ownerDocument = { getElementById: id => id === 'one' ? heading : null };
  kept[2].click({ preventDefault() { calls.push('prevent navigation'); } });
  assert.deepEqual(calls, ['prevent navigation', 'scroll', 'focus']);
});

test('every sealed module still belongs to a locked post, even if someone drops the locked key', async () => {
  const ignore = await readFile(new URL('../../../.gitignore', import.meta.url), 'utf8');
  assert.match(ignore, /^\*\*\/_private\/$/m);
  const files = await readdir(new URL('../sealed/', import.meta.url));
  const locked = POSTS.filter(p => 'locked' in p);
  assert.deepEqual(files.filter(name => name.endsWith('.mjs')).sort(), locked.map(p => p.slug + '.mjs').sort());
  for (const p of locked) {
    assert.ok(!('body' in p), p.slug);
    assert.doesNotThrow(() => checkPosts([p]));
    assert.throws(() => checkPosts([{ ...p, slug: 'different-post' }]), /Invalid sealed post/);
    // Never decrypt a published post. Reject extra text, comments or JS outside the validated envelope.
    const source = await readFile(new URL('../sealed/' + p.slug + '.mjs', import.meta.url), 'utf8');
    if (p.locked.v === 1) {
      assert.equal(createHash('sha256').update(source).digest('hex'), 'f7d680a1150386825452ecc25bb5d7577ae94e990fc917648dce3cc2c58fe89a');
    } else {
      assert.ok(source === `// Encrypted by npm run seal. Do not edit.\nexport default ${JSON.stringify(p.locked, null, 2)};\n`, 'Unexpected sealed module content');
    }
  }
});

test('production generators keep a synthetic secret out of the page, head, feed, sitemap and sealed module', async t => {
  const output = await mkdtemp(join(tmpdir(), 'blog-lock-'));
  t.after(() => rm(output, { recursive: true, force: true }));
  const marker = randomBytes(24).toString('hex');
  const html = HTML.replaceAll('One', marker).replace('hidden words', marker);
  const source = await sealModule({ ...LOCKED_POST, locked: null }, html, password);
  const entry = { ...LOCKED_POST, locked: JSON.parse(source.match(/^export default (\{[^]*\});$/m)[1]) };
  const page = pages([entry]).get('blog/secret/index.html');
  const head = page.match(/<head>([^]*?)<\/head>/)[1];
  await buildBlog(output, [entry]);
  const feed = await readFile(join(output, 'blog/feed.xml'), 'utf8');
  const sitemap = sitemapXml(['/blog/'], [entry]);
  assert.ok(head.includes('<meta name="description" content="Shh.">'));
  assert.ok(head.includes('<meta property="og:description" content="Shh.">'));
  assert.ok(sitemap.includes('<loc>https://zelinzhu-richard.github.io/blog/secret/</loc>'));
  for (const artifact of [page, head, source, feed, sitemap]) {
    assert.ok(!artifact.includes(marker) && !artifact.includes(password), 'Private input reached a public artifact');
  }
  for (const artifact of [head, feed, sitemap]) assert.ok(!artifact.includes(entry.locked.data));
  const bad = [{ ...entry, body: html }];
  assert.throws(() => pages(bad), /must not be in a committed file/);
  assert.throws(() => sitemapXml(['/blog/'], bad), /must not be in a committed file/);
  await assert.rejects(buildBlog(output, bad), /must not be in a committed file/);

  // Load exactly the modules destined for /blog/, with no npm resolution or remote scripts.
  const runtime = await import(pathToFileURL(join(output, 'blog/box.js')));
  const opened = await runtime.unseal(embedded(page), password, entry.slug);
  assert.ok(opened.body.includes(marker) && opened.toc.includes(marker));
  const noble = join(output, 'blog/noble');
  assert.deepEqual((await readdir(noble)).sort(), ['LICENSE', '_blake.js', '_md.js', '_u64.js', 'argon2.js', 'blake2.js', 'utils.js']);
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  const lock = JSON.parse(await readFile(new URL('../package-lock.json', import.meta.url), 'utf8'));
  assert.deepEqual(pkg.dependencies, { '@noble/hashes': '2.5.1' });
  const pinned = lock.packages['node_modules/@noble/hashes'];
  assert.equal(pinned.version, pkg.dependencies['@noble/hashes']);
  assert.match(pinned.integrity, /^sha512-/);
  assert.equal(pinned.license, 'MIT');
  for (const file of await readdir(noble)) {
    assert.deepEqual(await readFile(join(noble, file)), await readFile(new URL('../noble/' + file, import.meta.url)));
  }
  for (const file of ['box.js', 'unlock.js', ...(await readdir(noble)).filter(f => f.endsWith('.js')).map(f => 'noble/' + f)]) {
    const code = await readFile(join(output, 'blog', file), 'utf8');
    assert.doesNotMatch(code, /\b(?:localStorage|sessionStorage|XMLHttpRequest|sendBeacon)\b|\bfetch\s*\(|sourceMappingURL/);
    for (const [, specifier] of code.matchAll(/^import .* from ['"]([^'"]+)['"]/gm)) assert.ok(specifier.startsWith('./'));
  }
  // RFC 9106 §5.3 verifies the shipped implementation independently of our round-trip test.
  const { argon2idAsync } = await import(pathToFileURL(join(noble, 'argon2.js')));
  const tag = await argon2idAsync(new Uint8Array(32).fill(1), new Uint8Array(16).fill(2), {
    m: 32, t: 3, p: 4, version: 19, dkLen: 32, key: new Uint8Array(8).fill(3), personalization: new Uint8Array(12).fill(4),
  });
  assert.equal(Buffer.from(tag).toString('hex'), '0d640df58d78766c08c037a34a8b53c9d01ef0452d75b65eb52520e96b01e659');
});

test('only locked pages load the unlocker, descriptions stay public and the runtime ships no sealer or source maps', () => {
  assert.deepEqual(BLOG_FILES.slice().sort(), ['box.js', 'style.css', 'unlock.js']);
  const output = pages();
  for (const p of POSTS) {
    const html = output.get('blog/' + p.slug + '/index.html');
    assert.equal(html.includes('src="/blog/unlock.js"'), 'locked' in p);
    assert.ok(html.includes('<meta name="description" content="' + escape(p.summary) + '">'));
    assert.ok(html.includes('<meta property="og:description" content="' + escape(p.summary) + '">'));
    if (p.locked) {
      assert.ok(embedded(html).data === p.locked.data);
      assert.ok(!blogFeed(POSTS).includes(p.locked.data));
    }
  }
});
