// Tests for the blog index and post bodies (../page.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { BLOG_HERO, STICKERS, blogIndex, blogPost, checkPosts, formatDate, postPath, readingMinutes } from '../page.mjs';
import { POSTS } from '../entries.mjs';

const post = (over = {}) => ({ slug: 'first-post', title: 'Tom & <Jerry>', date: '2026-11-12', summary: 'A "short" note.', body: '<p>Hello.</p>', ...over });
const css = await readFile(new URL('../style.css', import.meta.url), 'utf8');

test('the shipped posts are publishable', () => {
  assert.doesNotThrow(() => checkPosts(POSTS));
});

test('an empty blog says so in the chapter lead instead of showing placeholder posts', () => {
  const html = blogIndex([]);
  assert.match(html, /<p class="chapter-lead" data-reveal="rise" data-fill>No posts yet\. The first ones are on the way\.<\/p>/);
  assert.doesNotMatch(html, /<ol class="blog-list"/);
});

test('the index opens on the instrument markup: eyebrow, the title, the lede, the feed, the illustration', () => {
  const html = blogIndex([]);
  assert.match(html, /^<nav class="page-scale" aria-label="Page scale">[\s\S]*?<a href="#posts"><span class="scale-n">06\.1<\/span> <span class="scale-name">Posts<\/span><\/a>/);
  assert.ok(html.includes('<section class="opening opening--art" aria-labelledby="blog-title">\n<div class="opening-text">\n<p class="eyebrow" data-reveal="eyebrow" data-trace="start">06 / 07</p>\n<h1 id="blog-title" data-reveal="lines" data-parallax-top="14">Blog</h1>\n<p class="lede" data-reveal="rise" data-fill>Notes on what I’m building and learning, written as I go.</p>\n<p class="blog-feed" data-reveal="rise"><a href="/blog/feed.xml">RSS feed</a></p>\n</div>'));
  assert.equal(html.split('/blog/feed.xml').length, 2, 'the feed is linked once');
  // The hero contract: /scenes/blog-hero.webp at 1800x1500 and its small file at 900x750, eager, decorative.
  assert.deepEqual(BLOG_HERO, { src: '/scenes/blog-hero.webp', sm: '/scenes/blog-hero-sm.webp', width: 1800, height: 1500, smWidth: 900, smHeight: 750 });
  assert.ok(html.includes('<source media="(max-width: 899px)" srcset="/scenes/blog-hero-sm.webp" width="900" height="750">\n<img src="/scenes/blog-hero.webp" srcset="/scenes/blog-hero-sm.webp 900w, /scenes/blog-hero.webp 1800w" sizes="min(55vw, 108vh - 104px)" alt="" width="1800" height="1500" loading="eager" fetchpriority="high" decoding="async">'));
  // One chapter, 06.1 Posts, with its rule, giant numeral and pinned heading.
  assert.ok(html.includes('<section id="posts" class="chapter" aria-labelledby="posts-title" data-trace="stop">\n<span class="rule rule--down" aria-hidden="true" data-reveal="rule"><span></span></span>\n<header class="chapter-rail"><span class="chapter-numeral" aria-hidden="true" data-drift="44">01</span><h2 id="posts-title" data-reveal="lines"><span class="dial" data-count>06.1</span> Posts</h2></header>'));
  assert.equal(html.split('<h1').length, 2, 'one h1');
});

test('a post page offers the feed next to the link back', () => {
  assert.match(blogPost(post()), /<p class="blog-back"><a href="\/blog\/">← All posts<\/a> <span class="blog-feed"><a href="\/blog\/feed\.xml">RSS feed<\/a><\/span><\/p>/);
});

test('the feed link is styled with the site tokens, and its hover sits behind the hover media query', () => {
  assert.match(css, /\.blog-feed\{[^}]*font-family:var\(--font-mono\);font-size:13px;color:var\(--muted\)/);
  assert.match(css, /\.blog-feed a\{[^}]*border-bottom:1px solid var\(--faint\)/, 'a link underline is never the divider colour');
  assert.match(css, /@media \(hover:hover\) and \(pointer:fine\)\{\.blog-feed a:hover\{color:var\(--accent\)/);
  assert.equal(css.split('.blog-feed a:hover').length, 2, 'no hover rule outside the media query');
  // One exception, asked for by the owner: the scratched-out joke's red (.joke rules only, see style.css).
  const jokeRules = css.match(/[^{}]*\.joke[^{}]*\{[^}]*\}/g) || [];
  assert.doesNotMatch(jokeRules.reduce((rest, rule) => rest.replace(rule, ''), css), /#[0-9a-f]{3,8}\b|\b(?:rgb|hsl)a?\(/i, 'no colour that a token covers');
  for (const rule of jokeRules) for (const [colour] of rule.matchAll(/#[0-9a-f]{3,8}\b/gi)) assert.equal(colour.toLowerCase(), '#ff5468', rule);
});

test('the instrument rules are scoped, use its tokens and sans, and keep to the look (site/DESIGN.md)', () => {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const at = plain.indexOf('html[data-look="instrument"]');
  assert.ok(at > 0, 'there are instrument rules');
  const instrument = plain.slice(at);
  // Every rule after the first scoped one is scoped (media blocks hold scoped rules too).
  for (const [, head] of instrument.matchAll(/(?:^|[{}])([^{}]+)\{/g)) {
    if (head.trim().startsWith('@')) continue;
    for (const selector of head.split(/,(?![^(]*\))/)) assert.match(selector.trim(), /^html(?:\.sky-live)?\[data-look="instrument"\]/, selector);
  }
  assert.doesNotMatch(instrument, /--amber|--violet|Neoris|Iowan|serif|font-style:italic|box-shadow:(?!none)|text-shadow|backdrop-filter|border-radius/, 'no amber, no serif, no glow');
  assert.doesNotMatch(instrument, /var\(--font-display\)[^;]*;[^}]*font-weight:[1-4]00/, 'headings stay semibold');
});

test('posts are listed newest first with escaped titles and links to their pages', () => {
  const html = blogIndex([post({ slug: 'older', date: '2026-01-02' }), post()]);
  assert.ok(html.indexOf('/blog/first-post/') < html.indexOf('/blog/older/'));
  assert.match(html, /Tom &amp; &lt;Jerry&gt;/);
  assert.match(html, /<time datetime="2026-11-12">Nov 12, 2026<\/time>/);
  assert.match(html, /<ol class="blog-list" data-reveal="items">/);
  assert.match(html, /<h3><a href="\/blog\/first-post\/">Tom &amp; &lt;Jerry&gt;<\/a><\/h3>/, 'post titles are entries under the chapter heading');
  assert.match(html, /data-fill>Two posts, newest first\.<\/p>/);
  assert.match(blogIndex([post()]), /data-fill>One post, newest first\.<\/p>/);
  assert.doesNotMatch(html, /No posts yet/);
});

test('a post page shows its body as written and links back', () => {
  const html = blogPost(post());
  assert.match(html, /<h1 id="post-title" data-reveal="lines" data-parallax-top="14">Tom &amp; &lt;Jerry&gt;<\/h1>/);
  assert.match(html, /<section class="opening opening--post" aria-labelledby="post-title">/, 'a post has no illustration: the title is its subject');
  assert.match(html, /<p class="eyebrow" data-reveal="eyebrow" data-trace="start"><a href="\/blog\/">Blog<\/a> · <time datetime="2026-11-12">Nov 12, 2026<\/time><\/p>/);
  assert.match(html, /<p class="lede" data-reveal="rise" data-fill>A &quot;short&quot; note\.<\/p>/);
  assert.match(html, /<div class="blog-body"><p>Hello.<\/p><\/div>/);
  assert.doesNotMatch(html, /\/scenes\//);
  assert.match(html, /href="\/blog\/"/);
  assert.equal(postPath(post()), '/blog/first-post/');
});

test('bad posts fail the build', () => {
  assert.throws(() => checkPosts([post({ slug: 'Has Spaces' })]), /slug/);
  assert.throws(() => checkPosts([post({ date: 'Nov 12' })]), /date/);
  assert.throws(() => checkPosts([post({ summary: '' })]), /summary/);
  assert.throws(() => checkPosts([post(), post()]), /twice/);
});

test('dates format without time zone drift', () => {
  assert.equal(formatDate('2026-01-01'), 'Jan 1, 2026');
});

test('tips get their own chapter, 06.2 Tips, after Posts; a blog without tips has no Tips chapter', () => {
  const tip = post({ slug: 'a-tip', title: 'A tip', date: '2026-12-07', kind: 'tip' });
  const html = blogIndex([post(), tip]);
  assert.ok(html.indexOf('id="posts"') < html.indexOf('id="tips"'), 'Posts comes first');
  assert.match(html, /<a href="#tips"><span class="scale-n">06\.2<\/span> <span class="scale-name">Tips<\/span><\/a>/);
  assert.match(html, /<span class="dial" data-count>06\.2<\/span> Tips<\/h2>/);
  const [postsPart, tipsPart] = html.split('id="tips"');
  assert.match(postsPart, /One post, newest first\./);
  assert.doesNotMatch(postsPart, /\/blog\/a-tip\//, 'a tip is not listed under Posts');
  assert.match(tipsPart, /One tip, newest first\./);
  assert.match(tipsPart, /<a href="\/blog\/a-tip\/">A tip<\/a>/);
  assert.doesNotMatch(blogIndex([post()]), /id="tips"|#tips/);
  // Only tips and no posts: Posts says it is empty, Tips lists the tip.
  assert.match(blogIndex([tip]), /No posts yet\.[\s\S]*One tip, newest first\./);
  assert.match(blogPost(tip), /<a href="\/blog\/">Blog<\/a> · <a href="\/blog\/#tips">Tip<\/a> · <time datetime="2026-12-07">/);
  assert.doesNotMatch(blogPost(post()), /#tips/);
});

test('a kind other than tip is refused', () => {
  assert.throws(() => checkPosts([post({ kind: 'note' })]), /kind must be left out or 'tip'/);
});

test('the shipped tips are marked as tips and do not share a slug with a post', async () => {
  const { TIPS } = await import('../tips.mjs');
  for (const tip of TIPS) assert.equal(POSTS.find(p => p.slug === tip.slug)?.kind, 'tip', tip.slug);
});

test('every sticker has its drawing, and an unknown or misplaced sticker is refused', async () => {
  for (const name of STICKERS) assert.match(await readFile(new URL(`../stickers/${name}.svg`, import.meta.url), 'utf8'), /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 120 120"/, name);
  assert.throws(() => checkPosts([post({ icon: 'unicorn' })]), /no sticker "unicorn"/);
  assert.throws(() => checkPosts([post({ stickers: { nowhere: 'moon' } })]), /#nowhere, which is not in the post/);
});

test('a post opens with its icon and properties; three headings or more get contents, and stickers sit by their headings', () => {
  const body = '<h2 id="one">One</h2><p>a b c</p><h3 id="two">Two &amp; more</h3><h2 id="three">Three</h2>';
  const html = blogPost(post({ body, icon: 'rocket', stickers: { three: 'moon' } }));
  assert.match(html, /<img class="post-icon" src="\/blog\/stickers\/rocket\.svg" alt="" width="160" height="160" decoding="async">/);
  assert.match(html, /<dt>Type<\/dt><dd>Essay<\/dd>[\s\S]*<dt>Reading time<\/dt><dd>1 min<\/dd>[\s\S]*<dt>Sections<\/dt><dd>2<\/dd>/);
  assert.match(html, /<nav class="post-toc" aria-label="Contents">[\s\S]*<li class="post-toc-2"><a href="#one">One<\/a><\/li><li class="post-toc-3"><a href="#two">Two &amp; more<\/a><\/li>/);
  assert.match(html, /<img class="sticker sticker--a sticker--at-h" src="\/blog\/stickers\/moon\.svg" alt=""[^>]*>\n<h2 id="three">/);
  assert.doesNotMatch(blogPost(post()), /post-toc|class="sticker/, 'a short post has neither');
  assert.match(blogPost(post({ kind: 'tip' })), /src="\/blog\/stickers\/bolt\.svg"/, 'a tip without an icon gets the bolt');
  assert.equal(readingMinutes('<p>' + 'word '.repeat(690) + '</p>'), 3);
});

test('a sticker can sit beside a paragraph, and the egg is a linked sticker after the last line', () => {
  const body = '<h2 id="a">A</h2><p id="story">Text.</p><p>The end.</p>';
  const egg = { sticker: 'egg', href: 'https://www.highagency.com/', label: 'High Agency in 30 Minutes' };
  const html = blogPost(post({ body, stickers: { a: 'moon', story: 'basketball' }, egg }));
  assert.match(html, /<img class="sticker sticker--a sticker--at-h" src="\/blog\/stickers\/moon\.svg"[^>]*>\n<h2 id="a">/);
  assert.match(html, /<img class="sticker sticker--b sticker--at-p" src="\/blog\/stickers\/basketball\.svg"[^>]*>\n<p id="story">/);
  assert.match(html, /<p>The end\.<\/p>\n<p class="sticker-egg-line"><a class="sticker-egg" href="https:\/\/www\.highagency\.com\/" target="_blank" rel="noopener noreferrer" title="High Agency in 30 Minutes" aria-label="High Agency in 30 Minutes \(opens in a new tab\)"><img class="sticker-egg-img" src="\/blog\/stickers\/egg\.svg" alt=""[^>]*><\/a><\/p><\/div>/);
  assert.doesNotMatch(blogPost(post()), /sticker-egg/);
  assert.throws(() => checkPosts([post({ body, egg: { ...egg, href: 'http://example.com/' } })]), /egg needs a sticker, an https href and a label/);
  assert.throws(() => checkPosts([post({ body, egg: { ...egg, sticker: 'dragon' } })]), /no sticker "dragon"/);
});

test('the published essay ends on its egg, linked to George Mack’s High Agency', () => {
  const essay = POSTS.find(p => p.slug === 'high-agency');
  assert.equal(essay.egg.href, 'https://www.highagency.com/');
  assert.match(blogPost(essay), /I intend to find out\.<\/p>\n<p class="sticker-egg-line"><a class="sticker-egg" href="https:\/\/www\.highagency\.com\/"/);
});
