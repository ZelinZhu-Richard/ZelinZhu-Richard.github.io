// /blog/commonplace/: a library to walk through (library.js draws it) and, under it, the same books as a plain catalogue.
// The catalogue is the source: it is written here, works without JavaScript or 3D, and the library reads it from the page.
// site/pages.mjs wraps the body in the site frame.
import { pageScale } from '../../site/ornament.mjs';
import { chapter, escape, link, opening, two, word } from '../../site/instrument.mjs';
import { ENTRIES, TOPICS } from './entries.mjs';

export const COMMONPLACE_PATH = '/blog/commonplace/';
export const COMMONPLACE_TITLE = 'Commonplace';
export const COMMONPLACE_DESCRIPTION = 'Quotes and methods on tech and startups that Richard Zhu keeps, shelved by topic in a night library you can walk through.';
export const KINDS = Object.freeze({ quote: 'Quote', method: 'Method', thought: 'My thought' });

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const KEYS = new Set(['id', 'kind', 'topic', 'title', 'person', 'role', 'source', 'text', 'steps', 'note', 'added']);
// Ids the page itself uses.
const RESERVED = new Set(['library', 'main', 'navigation', 'commonplace-title', 'commonplace-data', 'people']);
const realDay = iso => /^\d{4}-\d{2}-\d{2}$/.test(iso || '') && new Date(`${iso}T00:00:00Z`).toISOString?.().slice(0, 10) === iso;
export const paragraphs = entry => [].concat(entry.text);

/** Throws on an entry the site can't publish. Returns the entries as given. */
export function checkEntries(entries, topics = TOPICS) {
  const seen = new Set(topics.map(t => t.id));
  for (const e of entries) {
    const fail = why => { throw new Error(`Commonplace entry ${e.id || '?'}: ${why}`); };
    if (!ID.test(e.id || '') || RESERVED.has(e.id)) fail('id must be lowercase letters, digits and hyphens, and not one the page uses');
    if (seen.has(e.id)) fail('id is used twice');
    seen.add(e.id);
    for (const key of Object.keys(e)) if (!KEYS.has(key)) fail(`there is no field "${key}"`);
    if (!Object.hasOwn(KINDS, e.kind)) fail(`kind must be one of ${Object.keys(KINDS).join(', ')}`);
    if (!topics.some(t => t.id === e.topic)) fail(`there is no topic "${e.topic}"`);
    if (!e.title || e.title.length > 32) fail('title is missing or longer than 32 characters (it is stamped on a cover)');
    if (!e.text || !paragraphs(e).every(p => typeof p === 'string' && p.trim())) fail('text is missing');
    if (e.steps && !(Array.isArray(e.steps) && e.steps.length && e.steps.every(s => typeof s === 'string' && s.trim()))) fail('steps must be a list of sentences');
    let day = false;
    try { day = realDay(e.added); } catch { /* not a date at all */ }
    if (!day) fail('added must be a real day, YYYY-MM-DD');
    // Someone else's words or method always say whose they are and where they were read.
    if (e.kind !== 'thought' && !e.person) fail('person is missing');
    if (e.kind !== 'thought' && !e.source) fail('source is missing');
    if (e.source && !(e.source.title && /^https?:\/\/[^\s"<>]+$/.test(e.source.url || ''))) fail('source needs a title and a full url');
  }
  return entries;
}

/** The topics that have entries, in order, each with its entries in the order they were added to the file. */
export const shelves = (entries = ENTRIES, topics = TOPICS) =>
  topics.map(t => ({ ...t, entries: entries.filter(e => e.topic === t.id) })).filter(t => t.entries.length);
/** Who is in it, by name, with how many books each has. */
export function peopleOf(entries = ENTRIES) {
  const count = new Map();
  for (const e of entries) if (e.person) count.set(e.person, (count.get(e.person) || 0) + 1);
  return [...count].map(([name, n]) => ({ name, n })).sort((a, b) => a.name.localeCompare(b.name));
}
const books = n => `${word(n)} ${n === 1 ? 'book' : 'books'}`;

// One book in the catalogue. The library reads its words from here (commonplace.js), so the two can't disagree.
const sourceLine = e => (e.source ? `<p class="cp-source">From ${link(e.source.url, e.source.title)}${e.source.year ? `, ${e.source.year}` : ''}</p>` : '');
const entry = e => `<li class="cp-entry" id="${e.id}" data-kind="${e.kind}" data-topic="${e.topic}"${e.person ? ` data-person="${escape(e.person)}"` : ''}>
<p class="cp-kind">${KINDS[e.kind]}</p>
<div class="cp-words">
<h3>${escape(e.title)}</h3>
${e.kind === 'quote' ? `<blockquote cite="${escape(e.source.url)}">${paragraphs(e).map(p => `<p>${escape(p)}</p>`).join('')}</blockquote>` : paragraphs(e).map(p => `<p class="cp-text">${escape(p)}</p>`).join('\n')}${e.steps ? `
<ol class="cp-steps">${e.steps.map(s => `<li>${escape(s)}</li>`).join('')}</ol>` : ''}${e.note ? `
<p class="cp-note"><span>My take</span> ${escape(e.note)}</p>` : ''}${e.person ? `
<p class="cp-person">${escape(e.person)}${e.role ? `<span>${escape(e.role)}</span>` : ''}</p>` : ''}
${sourceLine(e)}
</div>
</li>`;

// The library's stage. It ships as a still picture with a way in; commonplace.js brings it to life where WebGL 2 runs.
const stage = list => `<section class="cp-stage" id="library" aria-label="The library" data-library>
<img class="cp-poster" src="${COMMONPLACE_PATH}art/library.webp" srcset="${COMMONPLACE_PATH}art/library-sm.webp 960w, ${COMMONPLACE_PATH}art/library.webp 1920w" sizes="100vw" alt="A long gothic library at night. Its stone ribs hold no roof, so the Milky Way and the northern lights show between them, over candles and tall shelves of books." width="1920" height="1080" fetchpriority="high" decoding="async">
<div class="cp-view" data-view></div>
<p class="cp-hover" data-hover aria-hidden="true" hidden></p>
<div class="cp-gate" data-gate hidden><button type="button" class="cp-enter" data-enter>Walk in</button></div>
<p class="cp-status" data-status role="status"></p>
<div class="cp-bar" data-bar hidden>
<nav class="cp-shelves" aria-label="Walk to a shelf">${list.map(t => `<button type="button" data-walk="${t.id}">${escape(t.name)}</button>`).join('')}</nav>
<button type="button" data-full hidden>Full screen</button>
</div>
<p class="cp-help" data-help hidden></p>
<div class="cp-reader" data-reader role="dialog" aria-modal="false" aria-labelledby="cp-reader-title" hidden></div>
<noscript><p class="cp-noscript">Walking around needs JavaScript. Every book is in the catalogue below.</p></noscript>
</section>`;

const filters = entries => `<form class="cp-filter" data-filter hidden>
<label class="cp-find"><span>Find</span><input type="search" name="q" autocomplete="off" placeholder="A word, a person, an idea"></label>
<label><span>Kind</span><select name="kind"><option value="">Everything</option>${Object.keys(KINDS).filter(k => entries.some(e => e.kind === k)).map(k => `<option value="${k}">${k === 'thought' ? 'My thoughts' : `${KINDS[k]}s`}</option>`).join('')}</select></label>
<label><span>Person</span><select name="person"><option value="">Everyone</option>${peopleOf(entries).map(p => `<option value="${escape(p.name)}">${escape(p.name)} (${p.n})</option>`).join('')}</select></label>
<p class="cp-found" data-found role="status"></p>
</form>`;

/** The page's body. */
export function commonplacePage(entries = ENTRIES, topics = TOPICS) {
  checkEntries(entries, topics);
  const list = shelves(entries, topics);
  return `${pageScale(list.map((t, i) => ({ id: t.id, n: two(i + 1), name: t.name })))}
${opening({
    id: 'commonplace-title',
    eyebrow: `<a href="/blog/">Blog</a> · Quotes and methods`,
    title: COMMONPLACE_TITLE,
    lede: 'A commonplace book is a notebook of other people’s best lines and ideas, copied out to keep. Mine is a library, on tech and startups. Walk in and take a book off the shelf.',
    modifier: 'opening--compact opening--folder cp-opening',
  })}
${stage(list)}
${filters(entries)}
${list.map((t, i) => chapter(two(i + 1), t.id, escape(t.name), `<ol class="cp-list">${t.entries.map(entry).join('\n')}</ol>`, { lead: `${t.line} ${books(t.entries.length)}.`, className: 'cp-shelf' })).join('\n')}
<p class="blog-back"><a href="/blog/">← Back to the blog</a></p>`;
}

/** The Blog index's chapter for it: the picture, and each shelf with its count. dial: "06.2". */
export function commonplaceChapter(dial, entries = ENTRIES, topics = TOPICS) {
  const list = shelves(checkEntries(entries, topics), topics);
  if (!list.length) return '';
  return chapter(dial, 'commonplace', 'Commonplace', `<a class="cp-door" href="${COMMONPLACE_PATH}" data-reveal="rise">
<img src="${COMMONPLACE_PATH}art/library-sm.webp" alt="" width="960" height="540" loading="lazy" decoding="async">
<span>Walk into the library <span aria-hidden="true">→</span></span>
</a>
<ul class="cp-topics" data-reveal="items">${list.map(t => `<li><a href="${COMMONPLACE_PATH}#${t.id}">${escape(t.name)}</a><span>${t.entries.length}</span></li>`).join('')}</ul>`, { lead: 'Quotes and methods on tech and startups, from people worth learning from. Each one is a book on a shelf.' });
}
