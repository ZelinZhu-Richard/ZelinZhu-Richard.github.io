// The instrument look's markup (site/DESIGN.md "Markup contract"): the parts every page on it is built from. A leaf
// module: it imports only site/ornament.mjs, which imports nothing, so a page module that site/pages.mjs imports
// (Blog, Skills, Colophon, ...) can import these too, even at its own top level, without an import cycle.
// site/pages.mjs re-exports all of it. Pure: the same arguments always write the same markup.
import { orrery } from './ornament.mjs';

export const escape = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const two = n => String(n).padStart(2, '0');
const WORDS = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];
// 3 -> "Three" (a count at the start of a sentence; past twelve, the digits).
export const word = n => WORDS[n] || String(n);
// "A, B and C".
export const series = items => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);
// The first year in a date from site/content.mjs ("Nov 2025–Jun 2026" -> "2025"), or '' when it has none ("Now").
export const yearOf = when => /\b(?:19|20)\d{2}\b/.exec(String(when))?.[0] || '';

// ↗ means the link leaves the site (and opens a new tab, which is also said in words); → stays on it.
// name: a fuller accessible name for links whose visible label repeats on a page ("Source").
export const link = (href, label, name) => {
  const external = href.startsWith('https:');
  const hint = external ? ' (opens in a new tab)' : '';
  return `<a href="${escape(href)}"${name ? ` aria-label="${escape(name + hint)}"` : ''}${external ? ' target="_blank" rel="noopener noreferrer"' : ''}>${escape(label)} <span aria-hidden="true">${external ? '↗' : '→'}</span>${external && !name ? `<span class="visually-hidden">${hint}</span>` : ''}</a>`;
};

// A graduated rule as an element: a window (the span) over the scale (its child), so it can be drawn from left
// to right with transforms only. side: 'up' stands on the bottom edge (the header), 'down' hangs from the top,
// 'line' is a plain hairline at the top (a ledger row's).
export const rule = (side, reveal = 'rule') => `<span class="rule rule--${side}" aria-hidden="true"${reveal ? ` data-reveal="${reveal}"` : ''}><span></span></span>`;

// ---- Scenes: the large illustrations from the site's own world (workspace/scenes, site/DESIGN.md "Scenes") ----
// The asset contract with workspace/scenes/: each scene has a large file and a small one (served under 900px wide),
// both WebP, at these exact sizes. Every scene is optional: the page is composed without it (portfolio.js marks a
// scene whose image failed as .is-missing, and portfolio.css then takes it out).
export const SCENE_SMALL = '(max-width: 899px)';
// A page's hero: /scenes/<key>-hero.webp, 1800x1500, transparent, every edge fading to nothing, the object bleeding
// off the right edge with the upper-left third left empty for the title; and its half-size file for phones.
export const heroScene = key => Object.freeze({ src: `/scenes/${key}-hero.webp`, sm: `/scenes/${key}-hero-sm.webp`, width: 1800, height: 1500, smWidth: 900, smHeight: 750 });
// Every page with a hero of its own, by key ('lost' is the 404 page). Research's is SCENES.researchHero. The last four
// are the pages built outside site/pages.mjs's own bodies (December 2026): 'camera' (the camera on its small tripod:
// Gym and Domain Expansion), 'headphones' (on their stand: Paper Piano), 'cards' (a fanned hand of five blank ruled
// index cards, one lifted: Flash) and 'shelf' (one bay of the bookshelf, its one warm shelf light: every GitHub stars
// page).
export const HERO_KEYS = Object.freeze(['about', 'projects', 'work', 'art', 'fun', 'blog', 'daily', 'skills', 'colophon', 'lost', 'camera', 'headphones', 'cards', 'shelf']);
export const SCENES = Object.freeze({
  // The brass loupe on a stack of printed image plates (workspace/home/ROOM.md), transparent, edges fading out.
  researchHero: heroScene('research'),
  ...Object.fromEntries(HERO_KEYS.map(key => [key, heroScene(key)])),
  // The view from the room's window: a far skyline across dark water under the aurora; the top 35% transparent.
  footer: Object.freeze({ src: '/scenes/footer.webp', sm: '/scenes/footer-sm.webp', width: 2400, height: 900, smWidth: 1200, smHeight: 450 }),
});
// A scene as a <picture>: the small file under 900px whatever the screen's density (art direction: a phone never
// fetches the large file), and from 900px whichever of the two the drawn width and the density need (sizes: how wide
// the picture is drawn there), so a 1x laptop gets the small file too. Both with their sizes (no layout shift),
// decorative (alt=""). eager: the first screen's image (fetched at once, high priority); anything else waits until it
// comes near.
export const scenePicture = (scene, { eager = false, sizes = '100vw' } = {}) => `<picture>
<source media="${SCENE_SMALL}" srcset="${escape(scene.sm)}" width="${scene.smWidth}" height="${scene.smHeight}">
<img src="${escape(scene.src)}" srcset="${escape(scene.sm)} ${scene.smWidth}w, ${escape(scene.src)} ${scene.width}w" sizes="${escape(sizes)}" alt="" width="${scene.width}" height="${scene.height}"${eager ? ' loading="eager" fetchpriority="high"' : ' loading="lazy"'} decoding="async">
</picture>`;
// How wide the hero is drawn from 900px (portfolio.css .opening --hero-w; vh for svh, which sizes may not know), and in
// a compact opening (.opening--compact, and with .opening--folder).
export const HERO_SIZES = 'min(55vw, 108vh - 104px)';
export const HERO_SIZES_COMPACT = 'min(40vw, 74vh - 96px)';
export const HERO_SIZES_FOLDER = 'min(34vw, 62vh - 80px)';
// The page's hero illustration: it bleeds off the right edge behind the title. Three layers, one job each: the outer
// one lags the scroll (data-parallax-top), the middle one follows a mouse a few px (motion.js) and is revealed
// (data-reveal="art"), the picture fades in. data-scene: what portfolio.js takes out if the image is missing.
export const heroArt = (scene, sizes = HERO_SIZES) => `<div class="hero-art" aria-hidden="true" data-scene data-parallax-top="72">
<div class="hero-art-in" data-reveal="art">
${scenePicture(scene, { eager: true, sizes })}
</div>
</div>`;

// ---- The page's parts ----
// A trail of the pages above this one, in the eyebrow's place (a Research Stack folder: GitHub stars / Research Stack /
// AI & machine learning / Computer vision): [{ href, label, attrs }], plain text labels, the last one this page (no
// href, aria-current). attrs: extra attributes on a link, as markup (the Research Stack's data-folder-link, which its
// script reads). It is the eyebrow (the same mono label, its aurora dash, where the drawn line starts), as a nav.
export const crumbTrail = crumbs => `<nav class="eyebrow eyebrow--crumbs" aria-label="Breadcrumb" data-reveal="eyebrow" data-trace="start"><ol>${crumbs.map(({ href, label, attrs = '' }) => `<li>${href ? `<a href="${escape(href)}"${attrs ? ` ${attrs}` : ''}>${escape(label)}</a><span aria-hidden="true">/</span>` : `<span aria-current="page">${escape(label)}</span>`}</li>`).join('')}</ol></nav>`;
// The opening (the hero): eyebrow, a very large title, the lede (filled in word by word as it is read, data-fill),
// anything after it (`after`, markup), and optionally a hero illustration (`art`, one of SCENES). The eyebrow is where
// the drawn line down the page starts (data-trace="start"). eyebrow, title, lede and after are markup: escape plain
// text first. The lede is filled in only when it is plain text. modifier: an extra class for a page's own variant
// (opening--compact: a shorter opening over a long list, the GitHub stars pages; opening--folder, with it: a smaller
// title for a page inside a collection). crumbs: a trail (crumbTrail()) in place of the eyebrow.
export const opening = ({ id, eyebrow = '', crumbs = null, title, lede, after = '', art = null, modifier = '' }) => `<section class="opening${art ? ' opening--art' : ''}${modifier ? ` ${modifier}` : ''}" aria-labelledby="${escape(id)}">
<div class="opening-text">
${crumbs ? crumbTrail(crumbs) : `<p class="eyebrow" data-reveal="eyebrow" data-trace="start">${eyebrow}</p>`}
<h1 id="${escape(id)}" data-reveal="lines" data-parallax-top="14">${title}</h1>
<p class="lede" data-reveal="rise" data-fill>${lede}</p>${after ? `\n${after}` : ''}
</div>${art ? `\n${heroArt(art, /\bopening--folder\b/.test(modifier) ? HERO_SIZES_FOLDER : /\bopening--compact\b/.test(modifier) ? HERO_SIZES_COMPACT : HERO_SIZES)}` : ''}
</section>`;

// A numbered chapter: its graduated rule, the rail (the giant numeral, the dial and the heading, pinned on wide
// screens) and the body, which opens with the lead.
// dial: the precise reading, "03.2" (a section's page: its number, then the chapter's) or "01" (a page outside the
//   seven sections); it rolls like an odometer (data-count) and the drawn line loops round it (data-trace="stop").
// title: markup. lead: the chapter's lead paragraph, plain text, set large and filled in as it is read (data-fill).
// kicker: a short mono label above the lead (plain text). numeral: the giant numeral behind the heading (by default
//   the dial's last part, "02"; a year only where the data has a real one). note: a margin note (ornament.mjs).
// className: extra classes on the section. after: markup placed after the body, as the section's own children (a list
//   a script expects as the section's direct child, such as About's Experience rows for the tag bubbles).
// attrs: extra attributes on the section, as markup (Now's month, `data-now-month hidden`, which its script shows).
export const chapter = (dial, id, title, body, { note = '', lead = '', kicker = '', numeral = String(dial).split('.').pop().padStart(2, '0'), className = '', after = '', attrs = '' } = {}) => `<section id="${id}" class="chapter${className ? ` ${className}` : ''}"${attrs ? ` ${attrs}` : ''} aria-labelledby="${id}-title" data-trace="stop">
${rule('down')}
<header class="chapter-rail"><span class="chapter-numeral" aria-hidden="true" data-drift="44">${escape(numeral)}</span><h2 id="${id}-title" data-reveal="lines"><span class="dial" data-count>${escape(dial)}</span> ${title}</h2></header>
<div class="chapter-body">
${kicker ? `<p class="chapter-kicker" data-reveal="rise">${escape(kicker)}</p>\n` : ''}${lead ? `<p class="chapter-lead" data-reveal="rise" data-fill>${escape(lead)}</p>\n` : ''}${body}
</div>${after ? `\n${after}` : ''}${note ? `\n${note}` : ''}
</section>`;

// The readout: the page's chapters with one fact each, each linking down to its chapter, marked by the orrery (its
// variant: the page's section index, so each section has its own). entries: [{ id, dial, name, value, note }], three
// or four of them (--n sets the columns when it is not four).
export const readout = (entries, { variant = 0 } = {}) => `<nav class="readout" aria-label="On this page">
${rule('down')}
${orrery(variant)}
<ol data-reveal="items"${entries.length === 4 ? '' : ` style="--n:${entries.length}"`}>${entries.map(({ id, dial, name, value, note }) => `<li><a href="#${escape(id)}"><span class="dial">${escape(dial)} · ${escape(name)}</span><span class="readout-value">${escape(value)}</span>${note ? `<span class="readout-note">${escape(note)}</span>` : ''}</a></li>`).join('')}</ol>
</nav>`;

// A picture of the work itself (a screenshot) on a plate: a solid card with registration marks at its corners.
export const shot = ({ src, width, height, alt }, { eager = false } = {}) => `<figure class="shot" data-reveal="rise">
<span class="plate-marks" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
<img src="${escape(src)}" alt="${escape(alt)}" width="${width}" height="${height}"${eager ? '' : ' loading="lazy"'} decoding="async">
</figure>`;

// A real excerpt of the work (a project's pipeline, what it computes) on the inset, like the BibTeX: its label and
// the code, which scrolls in its own box. The box is a named region the keyboard can reach (tabindex="0"), so the
// arrow keys scroll it where its lines are wider than the column. a: { label, code }, both plain text.
export const artifact = a => `<figure class="artifact" data-reveal="rise">
<figcaption>${escape(a.label)}</figcaption>
<pre tabindex="0" role="region" aria-label="${escape(a.label)}"><code>${escape(a.code)}</code></pre>
</figure>`;

// The drawn line down the page (motion.js builds its path from the page's measured layout; empty without it).
export const TRACE_SVG = '<svg class="trace" aria-hidden="true" focusable="false"><path class="trace-path" pathLength="1000"/><circle class="trace-head" r="2.5"/></svg>';
