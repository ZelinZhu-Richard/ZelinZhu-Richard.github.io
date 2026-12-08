// /blog/ index and /blog/<slug>/ post bodies. site/pages.mjs wraps them in the site frame.
// Both are on the instrument look's markup (site/DESIGN.md "Markup contract"; site/instrument.mjs, a leaf module, writes it).
import { PARTS } from '../stones/parts.mjs';
import { pageScale } from '../../site/ornament.mjs';
import { chapter, escape, heroScene, opening, two, word } from '../../site/instrument.mjs';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// The index's eyebrow is the blog's place among the seven sections, as the menu numbers them ("06 / 07").
const PART = PARTS.findIndex(p => p.id === 'blog') + 1;
const PLACE = `${two(PART)} / ${two(PARTS.length)}`;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
// kind: absent for a post, 'tip' for a short tip (tips.mjs). Tips get their own chapter on the index.
const KINDS = new Set([undefined, 'tip']);
// The stickers in workspace/blog/stickers/, drawn for the blog (no emoji: site/DESIGN.md). A post may set icon (its
// page icon, also shown on its row in the index), stickers ({ 'element-id': 'name' }: one in the margin beside the
// heading or paragraph with that id) and egg ({ sticker, href, label }: a linked sticker after the last line, the
// post's easter egg, shown at every width). A tip without an icon gets the bolt.
export const STICKERS = ['atom', 'basketball', 'bolt', 'bulb', 'compass', 'dumbbell', 'egg', 'flag', 'gamepad', 'hourglass', 'megaphone', 'moon', 'puzzle', 'rocket', 'shield', 'sparkle', 'sprout', 'telescope'];
export const stickerPath = name => `/blog/stickers/${name}.svg`;
const iconOf = post => post.icon || (post.kind === 'tip' ? 'bolt' : 'sparkle');
const sticker = (name, className, size) => `<img class="${className}" src="${stickerPath(name)}" alt="" width="${size}" height="${size}" loading="lazy" decoding="async">`;
// About 230 words a minute, counting only the words a reader sees.
export const readingMinutes = body => Math.max(1, Math.round(String(body).replace(/<[^>]*>/g, ' ').split(/\s+/).filter(Boolean).length / 230));
// The post's h2 and h3 that carry an id, in order: its contents. text is the heading's HTML without its tags.
export const headingsOf = body => [...String(body).matchAll(/<h([23]) id="([^"]+)"[^>]*>([^]*?)<\/h\1>/g)].map(([, level, id, html]) => ({ level: Number(level), id, text: html.replace(/<[^>]*>/g, '').trim() }));
// The index's hero illustration (the asset contract in workspace/scenes). Posts have none: the title is the subject.
export const BLOG_HERO = heroScene('blog');
const FEED = '<a href="/blog/feed.xml">RSS feed</a>';

/** 'YYYY-MM-DD' -> 'Nov 12, 2026', by splitting the string (never through Date). */
export const formatDate = iso => {
  const [year, month, day] = iso.split('-');
  return `${MONTHS[Number(month) - 1]} ${Number(day)}, ${year}`;
};

/** Throws on a post the site can't publish. Returns the posts newest first. */
export function checkPosts(posts) {
  const seen = new Set();
  for (const post of posts) {
    for (const key of ['slug', 'title', 'date', 'summary', 'body']) if (!post[key]) throw new Error(`Blog post ${post.slug || '?'} is missing ${key}`);
    if (!SLUG.test(post.slug)) throw new Error(`Blog slug "${post.slug}" must be lowercase letters, digits and hyphens`);
    if (!DATE.test(post.date)) throw new Error(`Blog post ${post.slug} date must be YYYY-MM-DD`);
    if (!KINDS.has(post.kind)) throw new Error(`Blog post ${post.slug} kind must be left out or 'tip'`);
    for (const name of [post.icon, post.egg?.sticker, ...Object.values(post.stickers || {})].filter(Boolean)) if (!STICKERS.includes(name)) throw new Error(`Blog post ${post.slug}: there is no sticker "${name}"`);
    const ids = new Set([...String(post.body).matchAll(/<[a-z][a-z0-9]*\s[^>]*?\bid="([^"]+)"/g)].map(m => m[1]));
    for (const id of Object.keys(post.stickers || {})) if (!ids.has(id)) throw new Error(`Blog post ${post.slug}: a sticker is placed at #${id}, which is not in the post`);
    if (post.egg && !(post.egg.sticker && /^https:\/\/[^\s"<>]+$/.test(post.egg.href || '') && post.egg.label)) throw new Error(`Blog post ${post.slug}: egg needs a sticker, an https href and a label`);
    if (seen.has(post.slug)) throw new Error(`Blog slug "${post.slug}" is used twice`);
    seen.add(post.slug);
  }
  return [...posts].sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));
}

export const postPath = post => `/blog/${post.slug}/`;

// One dense row per entry (date, title, summary); the large type is for the opening and the chapter's head.
// Each row also carries the entry's icon and its kind and length, like a row in a Notion database.
const rowsOf = list => list.length
  ? `<ol class="blog-list" data-reveal="items">${list.map(p => `<li>
<time datetime="${p.date}">${formatDate(p.date)}</time>
<div><h3><a href="${postPath(p)}">${escape(p.title)}</a></h3><p>${escape(p.summary)}</p><p class="blog-meta">${p.kind === 'tip' ? 'Tip' : 'Essay'} · ${readingMinutes(p.body)} min read</p></div>
${sticker(iconOf(p), 'blog-row-icon', 64)}
</li>`).join('')}</ol>`
  : '';
const count = (n, one) => `${word(n)} ${n === 1 ? one : `${one}s`}, newest first.`;

// The index: the opening (title, lede, the feed) beside the illustration, then 06.1 Posts and, once there is a tip,
// 06.2 Tips.
export function blogIndex(entries) {
  const all = checkPosts(entries);
  const list = all.filter(p => p.kind !== 'tip');
  const tips = all.filter(p => p.kind === 'tip');
  const dial = `${two(PART)}.1`;
  const tipDial = `${two(PART)}.2`;
  // An empty Posts chapter says so in its lead; otherwise the lead counts the posts.
  const lead = list.length ? count(list.length, 'post') : 'No posts yet. The first ones are on the way.';
  const scale = [{ id: 'posts', n: dial, name: 'Posts' }, ...(tips.length ? [{ id: 'tips', n: tipDial, name: 'Tips' }] : [])];
  return `${pageScale(scale)}
${opening({
    id: 'blog-title',
    eyebrow: PLACE,
    title: 'Blog',
    lede: 'Notes on what I’m building and learning, written as I go.',
    after: `<p class="blog-feed" data-reveal="rise">${FEED}</p>`,
    art: BLOG_HERO,
  })}
${chapter(dial, 'posts', 'Posts', rowsOf(list), { lead })}${tips.length ? `
${chapter(tipDial, 'tips', 'Tips', rowsOf(tips), { lead: count(tips.length, 'tip') })}` : ''}`;
}

// A post: a smaller opening (the date in the eyebrow, the title, the summary as its lede) with the page icon beside it
// and the properties under it, then the post as written beside its contents, and the way back. The body is the
// author's HTML, so it is not split, filled or revealed: it is simply there to read. Stickers go into the margin
// beside the headings and paragraphs the post names; its egg, if any, follows the last line.
export function blogPost(post) {
  const headings = headingsOf(post.body);
  let body = post.body;
  Object.entries(post.stickers || {}).forEach(([id, name], i) => {
    body = body.replace(new RegExp(`(<([a-z][a-z0-9]*)\\s[^>]*?\\bid="${id}")`), (tag, all, name_) => `${sticker(name, `sticker sticker--${i % 2 ? 'b' : 'a'} sticker--at-${/^h[1-6]$/.test(name_) ? 'h' : 'p'}`, 112)}\n${all}`);
  });
  const props = `<dl class="post-props" data-reveal="rise">
<div><dt>Published</dt><dd><time datetime="${post.date}">${formatDate(post.date)}</time></dd></div>
<div><dt>Type</dt><dd>${post.kind === 'tip' ? 'Tip' : 'Essay'}</dd></div>
<div><dt>Reading time</dt><dd>${readingMinutes(post.body)} min</dd></div>${headings.length ? `
<div><dt>Sections</dt><dd>${headings.filter(h => h.level === 2).length || headings.length}</dd></div>` : ''}
</dl>
${sticker(iconOf(post), 'post-icon', 160).replace(' loading="lazy"', '')}`;
  // Contents only where there is something to find: three headings or more.
  const toc = headings.length >= 3 ? `<nav class="post-toc" aria-label="Contents">
<p class="post-toc-title">Contents</p>
<ol>${headings.map(h => `<li class="post-toc-${h.level}"><a href="#${escape(h.id)}">${h.text}</a></li>`).join('')}</ol>
</nav>` : '';
  return `<article class="blog-post">
${opening({
    id: 'post-title',
    eyebrow: `<a href="/blog/">Blog</a>${post.kind === 'tip' ? ' · <a href="/blog/#tips">Tip</a>' : ''} · <time datetime="${post.date}">${formatDate(post.date)}</time>`,
    title: escape(post.title),
    lede: escape(post.summary),
    after: props,
    modifier: 'opening--post',
  })}
<div class="post-layout${toc ? ' post-layout--toc' : ''}">
${toc ? `${toc}\n` : ''}<div class="blog-body">${post.egg ? body.trimEnd() : body}${post.egg ? `
<p class="sticker-egg-line"><a class="sticker-egg" href="${escape(post.egg.href)}" target="_blank" rel="noopener noreferrer" title="${escape(post.egg.label)}" aria-label="${escape(post.egg.label)} (opens in a new tab)">${sticker(post.egg.sticker, 'sticker-egg-img', 96)}</a></p>` : ''}</div>
</div>
<p class="blog-back"><a href="/blog/">← All posts</a> <span class="blog-feed">${FEED}</span></p>
</article>`;
}
