// /blog/commonplace/: a library and nothing else. It fills the window on a page of its own (no site frame, no sky, no
// sharks), like /art/zoom/. library.js draws it. The great book at its front is written here in full (every quote and
// method, and how the place works), so the page also reads without JavaScript or 3D.
// site/pages.mjs imports this through the Blog's chapter, so this module must not import site/pages.mjs.
import { chapter, escape, link, word } from '../../site/instrument.mjs';
import { CALLS } from './calls.mjs';
import { ENTRIES, TOPICS } from './entries.mjs';

const SITE = 'https://zelinzhu-richard.github.io';
export const COMMONPLACE_PATH = '/blog/commonplace/';
export const COMMONPLACE_TITLE = 'Commonplace';
export const COMMONPLACE_DESCRIPTION = 'Quotes and methods on tech and startups that Richard Zhu keeps, shelved by topic in a night library you can walk through.';
// Exactly as every page of the look writes it (STATIC_SWITCH in site/pages.mjs; the test compares the two).
export const STATIC_LINK = '<a class="corner-link" href="/static/">Switch to static page</a>';
export const KINDS = Object.freeze({ quote: 'Quote', method: 'Method', thought: 'My thought' });

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const KEYS = new Set(['id', 'kind', 'topic', 'title', 'person', 'role', 'source', 'text', 'parts', 'steps', 'note', 'added']);
// Ids the page itself uses.
const RESERVED = new Set(['main', 'book', 'contents', 'telephone', 'cp-telephone-title', 'cp-title', 'cp-contents-title', 'cp-reader-title']);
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
    if (e.parts && !(Array.isArray(e.parts) && e.parts.length && e.parts.every(p => ['person', 'way', 'text'].every(k => typeof p[k] === 'string' && p[k].trim())))) fail('parts must be a list of { person, way, text }');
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

/** Throws on a message the telephone can't say. Returns the messages as given. */
export function checkCalls(calls) {
  if (!calls.length) throw new Error('Commonplace: the telephone needs at least one message (calls.mjs)');
  calls.forEach(({ picture, ...words }, i) => {
    const said = Object.entries(words); if (!said.length || !said.every(([k, v]) => ['zh', 'en'].includes(k) && typeof v === 'string' && v.trim() && v.length <= 120)) throw new Error(`Commonplace message ${i + 1}: zh, en or both, up to 120 characters each`);
    if (picture !== undefined && !(/^[a-z0-9-]+\.webp$/.test(picture?.file) && typeof picture.alt === 'string' && picture.alt.trim())) throw new Error(`Commonplace message ${i + 1}: a picture needs file (a .webp in art/) and alt`);
  });
  return calls;
}

/** The topics that have entries, in order, each with its entries in the order they were added to the file. */
export const shelves = (entries = ENTRIES, topics = TOPICS) =>
  topics.map(t => ({ ...t, entries: entries.filter(e => e.topic === t.id) })).filter(t => t.entries.length);
/** Whose ideas a book holds: the people in its parts, or its one person. Stamped on the cover and listed in the contents. */
export const whose = e => (e.parts ? e.parts.map(p => p.person).join(', ') : e.person || '');
const books = n => `${word(n)} ${n === 1 ? 'book' : 'books'}`;
const source = e => (e.source ? `<p class="cp-source">From ${link(e.source.url, e.source.title)}${e.source.year ? `, ${e.source.year}` : ''}</p>` : '');

// ---- The great book: every page is written here, so it reads as a plain page without JavaScript. commonplace.js turns
// its leaves two at a time, draws the first two on the book in the hall, and copies an entry's words from its leaf. ----
const ABOUT = 'A commonplace book is a notebook for copying out the best things you read. This is mine, for tech and startups. I add to it as I go.';
const WAYS = [
  ['Read it here', 'This book holds everything in the library. Open it and turn the pages.'],
  ['Or walk around', 'Drag to look. Click or tap the floor to walk, and a book on a shelf to take it down.'],
];
const titleLeaf = `<section class="cp-leaf cp-leaf--title" aria-labelledby="cp-title">
<h2 id="cp-title">${COMMONPLACE_TITLE}</h2>
<p data-about>${ABOUT}</p>
<p class="cp-small">Words in quotation marks are exact. A method is in my own words, with a link to where I read it.</p>
<p class="cp-small cp-by">Richard Zhu</p>
</section>`;
const waysLeaf = `<section class="cp-leaf cp-leaf--ways" aria-label="Two ways to read">
<dl data-ways>${WAYS.map(([head, text]) => `<div><dt>${head}</dt><dd>${text}</dd></div>`).join('')}</dl>
<p class="cp-small">With a keyboard, the arrow keys or W A S D walk, Enter takes the book in front of you, and Escape puts it back.</p>
</section>`;
const contentsLeaf = list => `<section class="cp-leaf cp-leaf--contents" id="contents" aria-labelledby="cp-contents-title">
<h2 id="cp-contents-title">On the shelves</h2>
${list.map(t => `<h3><a href="#${t.id}">${escape(t.name)}</a> <span>${books(t.entries.length)}</span></h3>
<ol>${t.entries.map(e => `<li><a href="#${e.id}">${escape(e.title)}</a>${whose(e) ? ` <span>${escape(whose(e))}</span>` : ''}</li>`).join('')}</ol>`).join('\n')}
<h3><a href="#telephone">The telephone outside</a></h3>
</section>`;
// The telephone's messages, CALLS_A_PAGE to a page, so a longer list turns onto the next one.
const CALLS_A_PAGE = 5;
const said = c => `<li>${c.picture ? `<img src="${COMMONPLACE_PATH}art/${c.picture.file}" alt="${escape(c.picture.alt)}" width="400" height="400" decoding="async">` : ''}${c.zh ? `<p lang="zh-Hans">${escape(c.zh)}</p>` : ''}${c.en ? `<p lang="en">${escape(c.en)}</p>` : ''}</li>`;
const phoneLeaves = calls => Array.from({ length: Math.ceil(calls.length / CALLS_A_PAGE) }, (_, i) => `<section class="cp-leaf" ${i ? 'aria-label="The telephone outside, continued"' : 'id="telephone" aria-labelledby="cp-telephone-title"'}>
${i ? '' : '<h2 id="cp-telephone-title">The telephone outside</h2>\n'}<ul class="cp-calls">${calls.slice(i * CALLS_A_PAGE, (i + 1) * CALLS_A_PAGE).map(said).join('')}</ul>
</section>`).join('\n');
const entryLeaf = (topic, first) => e => `<article class="cp-leaf cp-entry" id="${e.id}" data-kind="${e.kind}" data-topic="${topic.id}"${whose(e) ? ` data-person="${escape(whose(e))}"` : ''} aria-labelledby="${e.id}-title">
<p class="cp-head"${e === first ? ` id="${topic.id}"` : ''}>${escape(topic.name)}</p>
<p class="cp-kind">${KINDS[e.kind]}</p>
<h2 id="${e.id}-title">${escape(e.title)}</h2>
${e.kind === 'quote' ? `<blockquote cite="${escape(e.source.url)}">${paragraphs(e).map(p => `<p>${escape(p)}</p>`).join('')}</blockquote>` : paragraphs(e).map(p => `<p class="cp-text">${escape(p)}</p>`).join('\n')}${e.parts ? `
<dl class="cp-parts">${e.parts.map(p => `<div><dt>${escape(p.person)}: <span>${escape(p.way)}</span></dt><dd>${escape(p.text)}</dd></div>`).join('')}</dl>` : ''}${e.steps ? `
<ol class="cp-steps">${e.steps.map(s => `<li>${escape(s)}</li>`).join('')}</ol>` : ''}${e.note ? `
<p class="cp-note"><span>My take</span> ${escape(e.note)}</p>` : ''}${e.person ? `
<p class="cp-person">${e.parts ? 'Told by ' : ''}${escape(e.person)}${e.role ? `<span>${escape(e.role)}</span>` : ''}</p>` : ''}
${source(e)}
</article>`;

// The one inline script: the class the stylesheet keys the library on, set only where modules run. If the page has loaded
// and commonplace.js has not started, the class goes again and the book is a plain page.
export const FALLBACK = "(function(d){if(!('noModule'in HTMLScriptElement.prototype))return;d.classList.add('js');addEventListener('load',function(){if(!d.classList.contains('cp-started'))d.classList.remove('js')})})(document.documentElement)";

/** The whole page, as shipped (build.mjs writes it; workspace/og points og:image at the blog's card). */
export function commonplacePage(entries = ENTRIES, topics = TOPICS, calls = CALLS) {
  checkEntries(entries, topics); checkCalls(calls);
  const list = shelves(entries, topics);
  const title = `${COMMONPLACE_TITLE} — Richard Zhu`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="dark">
<title>${escape(title)}</title>
<meta name="description" content="${escape(COMMONPLACE_DESCRIPTION)}">
<link rel="canonical" href="${SITE}${COMMONPLACE_PATH}">
<meta property="og:title" content="${escape(title)}">
<meta property="og:description" content="${escape(COMMONPLACE_DESCRIPTION)}">
<meta property="og:image" content="${SITE}/richard.jpg">
<meta property="og:url" content="${SITE}${COMMONPLACE_PATH}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Richard Zhu">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#0b0a1c">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<script>${FALLBACK}</script>
<link rel="stylesheet" href="${COMMONPLACE_PATH}style.css">
<script type="module" src="${COMMONPLACE_PATH}commonplace.js"></script>
</head>
<body>
<header class="cp-top">
<nav aria-label="Site"><a class="cp-home" href="/">Richard Zhu</a> <a href="/blog/">Back to the blog</a></nav>
<div><button type="button" data-mute hidden>Mute phone</button> <button type="button" data-motion hidden>Pause motion</button> ${STATIC_LINK}</div>
</header>
<main id="main" data-library>
<h1 class="cp-hidden">${COMMONPLACE_TITLE}</h1>
<div class="cp-view" data-view></div>
<p class="cp-hover" data-hover aria-hidden="true" hidden></p>
<p class="cp-status" data-status role="status"></p>
<button type="button" class="cp-skip" data-skip hidden>Skip</button>
<nav class="cp-bar" data-bar aria-label="Places in the library" hidden><button type="button" data-great>Read the big book</button>${list.map(t => `<button type="button" data-walk="${t.id}">${escape(t.name)}</button>`).join('')}<button type="button" data-phone>Phone</button></nav>
<div class="cp-call" data-call role="dialog" aria-label="On the telephone" hidden><div data-said tabindex="-1"></div><div><button type="button" data-again>Call again</button><button type="button" data-hang>Hang up</button></div></div>
<div class="cp-reader" data-reader role="dialog" aria-labelledby="cp-reader-title" hidden></div>
<div class="cp-book" id="book" data-book>
<div class="cp-spread" data-spread tabindex="-1">
${titleLeaf}
${waysLeaf}
${contentsLeaf(list)}
${list.flatMap(t => t.entries.map(entryLeaf(t, t.entries[0]))).join('\n')}
${phoneLeaves(calls)}
</div>
<div class="cp-turn" data-turn hidden><button type="button" data-back>← Back</button><p data-page></p><button type="button" data-next>Next →</button><button type="button" data-close>Walk around</button></div>
</div>
</main>
</body>
</html>
`;
}

/** The Blog index's chapter for it: the doors, and each shelf with its count. dial: "06.2". */
export function commonplaceChapter(dial, entries = ENTRIES, topics = TOPICS) {
  const list = shelves(checkEntries(entries, topics), topics);
  if (!list.length) return '';
  return chapter(dial, 'commonplace', COMMONPLACE_TITLE, `<a class="cp-door" href="${COMMONPLACE_PATH}" data-reveal="rise">
<img src="${COMMONPLACE_PATH}art/doors.webp" alt="" width="1280" height="720" loading="lazy" decoding="async">
<span>Walk into the library <span aria-hidden="true">→</span></span>
</a>
<ul class="cp-topics" data-reveal="items">${list.map(t => `<li><a href="${COMMONPLACE_PATH}#${t.id}">${escape(t.name)}</a><span>${t.entries.length}</span></li>`).join('')}</ul>`, { lead: 'Quotes and methods on tech and startups, from people worth learning from. Each one is a book on a shelf.' });
}
