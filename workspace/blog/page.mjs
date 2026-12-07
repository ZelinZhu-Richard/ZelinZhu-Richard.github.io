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
    if (seen.has(post.slug)) throw new Error(`Blog slug "${post.slug}" is used twice`);
    seen.add(post.slug);
  }
  return [...posts].sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));
}

export const postPath = post => `/blog/${post.slug}/`;

// One dense row per entry (date, title, summary); the large type is for the opening and the chapter's head.
const rowsOf = list => list.length
  ? `<ol class="blog-list" data-reveal="items">${list.map(p => `<li>
<time datetime="${p.date}">${formatDate(p.date)}</time>
<div><h3><a href="${postPath(p)}">${escape(p.title)}</a></h3><p>${escape(p.summary)}</p></div>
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

// A post: a smaller opening (the date in the eyebrow, the title, the summary as its lede), the post as written, and
// the way back. The body is the author's HTML, so it is not split, filled or revealed: it is simply there to read.
export function blogPost(post) {
  return `<article class="blog-post">
${opening({
    id: 'post-title',
    eyebrow: `<a href="/blog/">Blog</a>${post.kind === 'tip' ? ' · <a href="/blog/#tips">Tip</a>' : ''} · <time datetime="${post.date}">${formatDate(post.date)}</time>`,
    title: escape(post.title),
    lede: escape(post.summary),
    modifier: 'opening--post',
  })}
<div class="blog-body">${post.body}</div>
<p class="blog-back"><a href="/blog/">← All posts</a> <span class="blog-feed">${FEED}</span></p>
</article>`;
}
