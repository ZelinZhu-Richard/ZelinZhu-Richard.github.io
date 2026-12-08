# Blog

`/blog/` lists posts newest first; each post has its own page at `/blog/<slug>/`.

## Add a post

Add an object to `POSTS` in `posts.mjs`:

```js
{
  slug: 'first-post',          // lowercase letters, digits, hyphens
  title: 'My first post',
  date: '2026-11-12',          // YYYY-MM-DD
  summary: 'One sentence shown in the list and in link previews.',
  body: '<p>The post, as HTML.</p>',
}
```

Then run `npm test` and `npm run build`. The build fails on a missing field, a bad slug or date,
or a slug used twice. New posts are added to the sitemap, the feed and the homepage Blog panel automatically.

## Add a tip

A tip is a short post. Add it to `TIPS` in `tips.mjs`, with the same fields as a post. It is listed in its own
chapter on `/blog/`, 06.2 Tips (shown once there is a tip), its page's eyebrow reads "Blog · Tip", and it goes into
the feed, the sitemap and the homepage panel like any post. Slugs are shared: a tip and a post can't use the same one.

## Feed

`/blog/feed.xml` is an RSS 2.0 feed of every post, newest first, with the full post body. The build
writes it from `entries.mjs` (posts and tips together), so there is nothing to edit by hand. The index and each post page link to it.

- With no posts it is a channel with no items. A reader can subscribe now and get the first post when it lands.
- Each post is dated noon UTC on its `date`. `lastBuildDate` is the newest post's date, not the build
  time, so a rebuild without a new post writes the same file.
- A feed reader shows a post away from the site, so quoted `href`, `src`, `poster` and `srcset` values
  that start with `/` are rewritten to full URLs inside tags. Page-relative links such as `href="next/"`
  are left as written: write those in full.
- `summary` is plain text. The feed writes it as escaped HTML, so `<` and `&` reach the reader as typed.
- A date that is not a real day, such as `2026-02-31`, fails the build.

| File | What it is |
| --- | --- |
| `posts.mjs` | The posts. With none, the Posts chapter says the first ones are on the way. |
| `tips.mjs` | The tips: short posts with their own chapter on the index. |
| `entries.mjs` | Posts and tips as one list, tips marked `kind: 'tip'`. Everything that publishes the blog reads this. |
| `page.mjs` | Renders the index and post bodies on the instrument look's markup (`site/instrument.mjs`): the index is an opening beside `/scenes/blog-hero.webp` and one chapter, 06.1 Posts, with one dense row per post; a post is a smaller opening and the body at the reading measure. `site/pages.mjs` wraps them in the site frame. |
| `feed.mjs` | Builds the RSS feed as a string. No clock: the same posts give the same bytes. |
| `style.css` | Blog styles; the instrument look's are scoped under `html[data-look="instrument"]`. |
| `build.mjs` | Copies `style.css` and writes `feed.xml` to `dist/blog/`. |
