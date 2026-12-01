import { LINKS, ABOUT, EXPERIENCE, PROJECTS, PUBLICATIONS, RESEARCH, SKILLS } from './content.mjs';
import { orrery, skySides, pageScale, marginNote, noteFilter, notePlot, noteYears, noteOrbits } from './ornament.mjs';
import { SKYFIELD_PRESET_NAMES } from '../workspace/skyfield/skyfield.js';
import { skillsPage } from '../workspace/skills/page.mjs';
import { videoPage } from '../workspace/video/page.mjs';
import { blogIndex, blogPost, checkPosts, postPath } from '../workspace/blog/page.mjs';
import { POSTS } from '../workspace/blog/posts.mjs';
import { choicesPage } from '../workspace/choices/page.mjs';
import { PARTS, stoneNav } from '../workspace/stones/parts.mjs';
import { indexGroup, indexItem } from '../workspace/palette/index.mjs';
import { COLOPHON_DESCRIPTION, colophonPage } from '../workspace/colophon/page.mjs';
import { FEED_PATH, FEED_TITLE } from '../workspace/blog/feed.mjs';
import { citeBlock } from '../workspace/cite/bibtex.mjs';
const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// ↗ means the link leaves the site (and opens a new tab, which is also said in words); → stays on it.
// name: a fuller accessible name for links whose visible label repeats on a page ("Source").
const link = (href, label, name) => {
  const external = href.startsWith('https:');
  const hint = external ? ' (opens in a new tab)' : '';
  return `<a href="${escape(href)}"${name ? ` aria-label="${escape(name + hint)}"` : ''}${external ? ' target="_blank" rel="noopener noreferrer"' : ''}>${escape(label)} <span aria-hidden="true">${external ? '↗' : '→'}</span>${external && !name ? `<span class="visually-hidden">${hint}</span>` : ''}</a>`;
};
// The site menu is the seven stones (workspace/stones/parts.mjs); CV, Contact, Stars and Skills live at the bottom of About.
// The footer index: the seven sections, the pages the menu does not show, and where else to find me.
const footRow = item => `<li><a href="${escape(item.href)}"${item.external ? ' target="_blank" rel="noopener noreferrer"' : ''}>${item.label ? `<span class="foot-n" aria-hidden="true">${escape(item.label)}</span> ` : ''}${escape(item.title)}${item.external ? ' <span aria-hidden="true">↗</span><span class="visually-hidden"> (opens in a new tab)</span>' : ''}</a></li>`;
const footColumn = (id, label, rows) => `<div>
<p id="${id}">${label}</p>
<ul aria-labelledby="${id}">${rows}</ul>
</div>`;
// Contact is here too: the site menu is only the seven sections, so without it most pages had no direct link to the Contact page.
const FOOT_MORE = ['/work/', '/skills/', '/github/stars/', '/github/stars/research/', '/flash/', '/colophon/', '/contacts/'];
const footIndex = () => `<nav class="footer-index" id="site-index" aria-label="Site index">
${footColumn('foot-sections', 'Sections', indexGroup('Sections').map(footRow).join(''))}
${footColumn('foot-more', 'More', FOOT_MORE.map(href => footRow(indexItem(href))).join(''))}
${footColumn('foot-elsewhere', 'Elsewhere', indexGroup('Elsewhere').filter(item => item.external).map(footRow).join('') + `<li><a href="${escape(LINKS.resume)}">CV (PDF)</a></li><li class="footer-email"><a href="mailto:${escape(LINKS.email)}">Email</a><button type="button" class="copy-button" data-copy="${escape(LINKS.email)}" hidden>Copy address</button></li>`)}
</nav>`;
// The page looks (site/DESIGN.md). A page without one wears the older night-and-ink rules and TT Neoris.
// "instrument" is the new system: html[data-look], its own night colour, the system sans instead of the
// trial font (so there is no font to preload), the sky panels for its wide margins (skySides(), hidden by
// CSS below 1100px), and no ASCII sharks (data-ambient-background="off" is the shark runtime's own opt-out;
// the build still adds the canvas, which tools/verify.mjs requires on every page).
// motion: the motion system (workspace/motion, site/DESIGN.md "Motion"): the head's boot line, the module, the
// graduated rules as elements (so they can be drawn), the crank at the top of the window and the live sky's canvas.
export const LOOKS = {
  instrument: { theme: '#0e0d1f', ambient: 'off', sky: true, motion: true },
};
const LEGACY_LOOK = { theme: '#100f15', font: '/_nuxt/TTNeorisTrialRegular.CykOY4gR.ttf', fontType: 'font/ttf' };
// Runs before the first paint, in the head: html.motion turns on the reveals' start states (portfolio.css hides
// nothing without it). Only where motion is welcome. If motion.js has not started within two seconds (slow or
// blocked), the class goes again, so a page is never left waiting on a script to be readable.
export const MOTION_BOOT = `<script>(function(h){try{if(!matchMedia('(prefers-reduced-motion: no-preference)').matches)return;h.classList.add('motion');setTimeout(function(){if(!h.classList.contains('motion-ready'))h.classList.remove('motion')},2000)}catch(e){}})(document.documentElement)</script>`;
// A graduated rule as an element: a window (the span) over the scale (its child), so it can be drawn from left
// to right with transforms only. side: 'up' stands on the bottom edge (the header), 'down' hangs from the top,
// 'line' is a plain hairline at the top (a ledger row's).
const rule = (side, reveal = 'rule') => `<span class="rule rule--${side}" aria-hidden="true"${reveal ? ` data-reveal="${reveal}"` : ''}><span></span></span>`;
// ---- Scenes: the large illustrations from the site's own world (workspace/scenes, site/DESIGN.md "Scenes") ----
// The asset contract with workspace/scenes/: each scene has a large file and a small one (served under 900px wide),
// both WebP, at these exact sizes. Every scene is optional: the page is composed without it (portfolio.js marks a
// scene whose image failed as .is-missing, and portfolio.css then takes it out).
export const SCENES = {
  // The brass loupe on a stack of printed image plates (workspace/home/ROOM.md), transparent, edges fading out.
  researchHero: { src: '/scenes/research-hero.webp', sm: '/scenes/research-hero-sm.webp', width: 1800, height: 1500, smWidth: 900, smHeight: 750 },
  // The view from the room's window: a far skyline across dark water under the aurora; the top 35% transparent.
  footer: { src: '/scenes/footer.webp', sm: '/scenes/footer-sm.webp', width: 2400, height: 900, smWidth: 1200, smHeight: 450 },
};
export const SCENE_SMALL = '(max-width: 899px)';
// A scene as a <picture>: the small file under 900px, both with their sizes (no layout shift), decorative (alt="").
// eager: the first screen's image (fetched at once, high priority); anything else waits until it comes near.
export const scenePicture = (scene, { eager = false } = {}) => `<picture>
<source media="${SCENE_SMALL}" srcset="${escape(scene.sm)}" width="${scene.smWidth}" height="${scene.smHeight}">
<img src="${escape(scene.src)}" alt="" width="${scene.width}" height="${scene.height}"${eager ? ' loading="eager" fetchpriority="high"' : ' loading="lazy"'} decoding="async">
</picture>`;
// The page's hero illustration: it bleeds off the right edge behind the title. Three layers, one job each: the outer
// one lags the scroll (data-parallax-top), the middle one follows a mouse a few px (motion.js) and is revealed
// (data-reveal="art"), the picture fades in. data-scene: what portfolio.js takes out if the image is missing.
export const heroArt = scene => `<div class="hero-art" aria-hidden="true" data-scene data-parallax-top="72">
<div class="hero-art-in" data-reveal="art">
${scenePicture(scene, { eager: true })}
</div>
</div>`;
// A section page's opening (the hero): eyebrow, a very large title, the lede (filled in word by word as it is read,
// data-fill), anything after it (`after`, markup), and optionally a hero illustration (`art`, one of SCENES).
// The eyebrow is where the drawn line down the page starts (data-trace="start").
export const opening = ({ id, eyebrow, title, lede, after = '', art = null }) => `<section class="opening${art ? ' opening--art' : ''}" aria-labelledby="${escape(id)}">
<div class="opening-text">
<p class="eyebrow" data-reveal="eyebrow" data-trace="start">${eyebrow}</p>
<h1 id="${escape(id)}" data-reveal="lines" data-parallax-top="14">${title}</h1>
<p class="lede" data-reveal="rise" data-fill>${lede}</p>${after ? `\n${after}` : ''}
</div>${art ? `\n${heroArt(art)}` : ''}
</section>`;
// The drawn line down the page (motion.js builds its path from the page's measured layout; empty without it).
export const TRACE_SVG = '<svg class="trace" aria-hidden="true" focusable="false"><path class="trace-path" pathLength="1000"/><circle class="trace-head" r="2.5"/></svg>';
const FOOTER_LINE = `Questions, or want to build something? <a href="mailto:${escape(LINKS.email)}">Email me</a>.`;
const FOOTER_BOTTOM = `<div class="footer-bottom">
<span>Richard Zhu · High school senior · CS and economics · © 2026</span>
<a href="/">Back to the homepage</a>
</div>`;
// The footer. With a scene (instrument pages): a full-bleed band with the illustration anchored to its bottom and the
// invitation set large in its sky (the end of the drawn line, data-trace="end"), then the index on solid night.
function footer({ motion, scene }) {
  if (!scene) {
    return `<footer class="site-footer"${motion ? ' data-reveal="footer"' : ''}>${motion ? `\n${rule('down', '')}` : ''}
<p${motion ? ' data-parallax="12"' : ''}>${FOOTER_LINE}</p>
${footIndex()}
${FOOTER_BOTTOM}
</footer>`;
  }
  return `<footer class="site-footer site-footer--scene">
<div class="footer-scene"${motion ? ' data-reveal="scene"' : ''}>
<div class="footer-scene-art" aria-hidden="true" data-scene${motion ? ' data-parallax="24"' : ''}>
${scenePicture(scene)}
</div>
<p class="footer-call" data-trace="end"${motion ? ' data-parallax="12"' : ''}>${FOOTER_LINE}</p>
</div>
<div class="footer-base">
<div class="footer-frame"${motion ? ' data-reveal="footer"' : ''}>${motion ? `\n${rule('down', '')}` : ''}
${footIndex()}
${FOOTER_BOTTOM}
</div>
</div>
</footer>`;
}
// head: extra tags for one page (structured data). type: the Open Graph type ("article" for a blog post).
// skyPreset: the live sky's preset for this page (one of workspace/skyfield's SKYFIELD_PRESET_NAMES), on looks with
// a sky. Each preset carries its own seed; the generic 'page' preset has the homepage's (7), so a page on it
// continues the homepage's sky. The canvas may carry data-seed to override it; no page does.
// The 404 page is served at whatever address was missing, so it names no canonical address of its own.
// Options a section page on the instrument look can adopt (site/DESIGN.md "Layout"):
// trace: the drawn line down the page (TRACE_SVG; motion.js draws it from the opening to the footer).
// footerScene: one of SCENES, as the full-bleed band at the top of the footer, with the invitation in it.
// The opening (opening()) and the chapters' numerals and leads (chapter()) are markup in the page's own body.
const frame = (path, title, description, body, { image = '/richard.jpg', stylesheet, script, bodyClass, robots, referrer, head = '', type = 'website', look, skyPreset = 'page', trace = false, footerScene = null } = {}) => {
  if (look && !LOOKS[look]) throw new Error(`Unknown page look: ${look}`);
  // An unknown preset would make the sky refuse to mount in the browser; fail the build instead.
  if (look && LOOKS[look].sky && !SKYFIELD_PRESET_NAMES.includes(skyPreset)) throw new Error(`Unknown sky preset for ${path}: ${skyPreset} (${SKYFIELD_PRESET_NAMES.join(', ')})`);
  const style = LOOKS[look] || LEGACY_LOOK;
  const motion = Boolean(style.motion);
  // The line and the scene belong to the instrument look; an older page cannot ask for them.
  if ((trace || footerScene) && !motion) throw new Error(`${path}: trace and footerScene need the instrument look`);
  return `<!doctype html>
<html lang="en"${look ? ` data-look="${escape(look)}"` : ''}>
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<title>${escape(title)} — Richard Zhu</title>
<meta name="description" content="${escape(description)}">
${robots ? `<meta name="robots" content="${escape(robots)}">\n` : ''}${referrer ? `<meta name="referrer" content="${escape(referrer)}">\n` : ''}${path === '/404.html' ? '' : `<link rel="canonical" href="https://zelinzhu-richard.github.io${path}">\n`}<meta property="og:title" content="${escape(title)} — Richard Zhu">
<meta property="og:description" content="${escape(description)}">
<meta property="og:image" content="https://zelinzhu-richard.github.io${escape(image)}">
${path === '/404.html' ? '' : `<meta property="og:url" content="https://zelinzhu-richard.github.io${path}">\n`}<meta property="og:type" content="${escape(type)}">
<meta property="og:site_name" content="Richard Zhu">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="${style.theme}">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="alternate" type="application/rss+xml" title="${escape(FEED_TITLE)}" href="${FEED_PATH}">
${style.font ? `<link rel="preload" href="${style.font}" as="font" type="${style.fontType}" crossorigin>\n` : ''}<link rel="stylesheet" href="/portfolio.css">
${[].concat(stylesheet || []).map(href => `<link rel="stylesheet" href="${escape(href)}">`).join('\n')}
<script src="/portfolio.js" defer></script>
${motion ? `${MOTION_BOOT}\n<script type="module" src="/motion/motion.js"></script>\n` : ''}<noscript><style>@media(max-width:899px){.site-header{flex-wrap:wrap}.site-header nav{display:flex!important;position:static!important;flex-direction:row!important;flex-wrap:wrap;width:100%!important;padding:12px 0 0!important;border:0!important;background:none!important;box-shadow:none!important}.menu-button{display:none!important}}</style></noscript>
${[].concat(script || []).map(src => `<script type="module" src="${escape(src)}"></script>\n`).join('')}${head}</head>
<body${bodyClass ? ` class="${escape(bodyClass)}"` : ''}${style.ambient ? ` data-ambient-background="${style.ambient}"` : ''}>
${style.sky ? `<canvas class="skyfield" aria-hidden="true" data-preset="${escape(skyPreset)}"></canvas>\n${skySides()}\n` : ''}${motion ? '<div class="crank" aria-hidden="true"><span class="crank-scale"></span><span class="crank-fill"></span><span class="crank-wheel"></span></div>\n' : ''}${trace ? `${TRACE_SVG}\n` : ''}<a class="skip-link" href="#main">Skip to content</a>
<header class="site-header"${motion ? ' data-reveal="header"' : ''}>
<a class="wordmark" href="/" aria-label="Richard Zhu — Home">Richard Zhu</a>
<button class="menu-button" type="button" aria-expanded="false" aria-controls="navigation">Menu</button>
${stoneNav(path)}${motion ? `\n${rule('up', '')}` : ''}
</header>
<main id="main">${body}</main>
${footer({ motion, scene: footerScene })}
</body>
</html>`;
};
const tags = values => `<ul class="tags">${values.map(v=>`<li>${escape(v)}</li>`).join('')}</ul>`;
// Experience tags float as poppable bubbles on About and Research (workspace/tag-bubbles).
const BUBBLES = { stylesheet: '/tag-bubbles/bubbles.css', script: '/tag-bubbles/bubbles.js' };
// One dated row of the Experience list, shared by About and Research.
const experienceRow = x => `<li>
<span>${escape(x.when)}</span>
<div>
<h3>${escape(x.title)}</h3>
<p class="org">${escape(x.org)}</p>
<p>${escape(x.desc)}</p>${tags(x.tags)}</div>
</li>`;
// A section page's eyebrow: its place among the seven, as the menu numbers them ("02 / 07").
const two = n => String(n).padStart(2, '0');
const place = (id, label) => `${two(PARTS.findIndex(p => p.id === id) + 1)} / ${two(PARTS.length)}${label ? ` · ${label}` : ''}`;
const intro = (label, title, description) => `<section class="page-intro">
<p class="eyebrow">${label}</p>
<h1>${title}</h1>
<p class="lede">${description}</p>
</section>`;
// The Work page's totals come from the data, so adding a project cannot leave a wrong total behind.
const WORDS = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];
const word = n => WORDS[n] || String(n);
const WORK_COUNTS = { total: word(PROJECTS.length), research: word(PROJECTS.filter(p => p.group === 'research').length), site: word(PROJECTS.filter(p => p.group === 'site').length) };
// Research: which project each method shows up in. The names come from PROJECTS and link to their rows.
const METHODS = [['nexus-tensor-alpha', 'Forecasting models'], ['equalvoice', 'Measuring speech-recognition bias'], ['apex-analysis', 'Open stock-analysis tools']];
const projectById = id => {
  const p = PROJECTS.find(x => x.id === id);
  if (!p) throw new Error(`Research page names a project that does not exist: ${id}`);
  return p;
};
// Research's tools: these buckets of SKILLS, in this order.
const RESEARCH_TOOLS = ['AI & ML', 'Languages', 'Tooling'];

// ---- Research, on the instrument look (site/DESIGN.md) ----
// An opening with the hero illustration (the loupe on its image plates), a readout of the four chapters marked
// by the orrery, then 03.1 Experience, 03.2 Publication, 03.3 Where the methods show up and 03.4 Tools, each with
// a giant numeral and a lead paragraph; the footer's scene closes the page. Every fact comes from site/content.mjs.
const RESEARCH_PART = PARTS.findIndex(p => p.id === 'research');
// "03.2": the site section's number, then the chapter's, like a paper's numbering.
const chapterNo = n => `${two(RESEARCH_PART + 1)}.${n}`;
// note: a drawn margin note (site/ornament.mjs marginNote()), shown beside the chapter on wide screens.
// lead: the chapter's lead paragraph (plain text), set large and filled in word by word as it is read (data-fill).
// numeral: the giant numeral behind the pinned heading ("01"; a year only where the data has a real one).
// data-reveal marks what workspace/motion/motion.js reveals as it comes into view (site/DESIGN.md, "Motion"):
// the rule draws, the dial's digits roll (data-count), the heading rises out of its mask; the body's parts below.
// The numeral drifts against its pinned heading (data-drift, px either way across the chapter); the drawn line
// loops round each chapter's dial (data-trace="stop").
export const chapter = (n, id, title, body, { note = '', lead = '', numeral = two(n) } = {}) => `<section id="${id}" class="chapter" aria-labelledby="${id}-title" data-trace="stop">
${rule('down')}
<header class="chapter-rail"><span class="chapter-numeral" aria-hidden="true" data-drift="44">${escape(numeral)}</span><h2 id="${id}-title" data-reveal="lines"><span class="dial" data-count>${chapterNo(n)}</span> ${title}</h2></header>
<div class="chapter-body">
${lead ? `<p class="chapter-lead" data-reveal="rise" data-fill>${escape(lead)}</p>\n` : ''}${body}
</div>${note ? `\n${note}` : ''}
</section>`;
// The first year in a date from site/content.mjs ("Nov 2025–Jun 2026" → "2025"), or '' when it has none ("Now").
export const yearOf = when => /\b(?:19|20)\d{2}\b/.exec(String(when))?.[0] || '';
// "A, B and C".
const series = items => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);
// What a paper is about, in a plain sentence, keyed by its exact title in site/content.mjs (so a new paper never
// inherits another's summary; one without an entry gets its kind and venue only).
const PAPER_SUMMARIES = {
  'Validity-Constrained Agentic Quantitative Research: A Hidden-Ground-Truth Benchmark and a Bounded Scheduler Comparison':
    'a benchmark with a hidden ground truth for agents that do quantitative research, and a comparison of bounded schedulers',
};
// "2025–2026" or "2026" as [first, last], for the year figure.
const yearSpan = year => {
  const [first, last = first] = String(year).split(/[–-]/).map(Number);
  if (!Number.isInteger(first) || !Number.isInteger(last)) throw new Error(`Not a year or a span of years: ${year}`);
  return [first, last];
};
// A long paper title splits at its first colon into a title and a subtitle (the heading still reads as one).
const titleParts = title => {
  const at = title.indexOf(': ');
  return at < 0 ? [title, ''] : [title.slice(0, at + 1), title.slice(at + 2)];
};
const roleEntry = x => `<li class="role">
<p class="role-when" data-reveal="rise">${escape(x.when)}</p>
<h3 data-reveal="lines">${escape(x.org)}</h3>
<p class="role-title" data-reveal="rise">${escape(x.title)}</p>
<p class="role-desc" data-reveal="lines">${escape(x.desc)}</p>
<ul class="keywords" aria-label="Keywords">${x.tags.map(t => `<li>${escape(t)}</li>`).join('')}</ul>
</li>`;
// The plate's registration marks are four elements, so they can slide in and lock one by one.
const plate = p => {
  const [main, sub] = titleParts(p.title);
  const host = new URL(p.href).hostname.replace(/^www\./, '');
  return `<li class="plate" data-reveal="plate">
<span class="plate-marks" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
<p class="plate-kind">${escape(p.kind)}</p>
<h3 class="plate-title">${escape(main)}${sub ? ` <span class="plate-subtitle">${escape(sub)}</span>` : ''}</h3>
<dl class="spec">
<div><dt>Authors</dt><dd>${escape(p.authors)}</dd></div>
<div><dt>Venue</dt><dd>${escape(p.venue)}</dd></div>
<div><dt>Date</dt><dd>${escape(p.when)}</dd></div>
</dl>
<div class="plate-links">${link(p.href, `View on ${host}`)}${citeBlock(p)}</div>
</li>`;
};
const ledgerRow = ([id, what]) => {
  const p = projectById(id);
  return `<li>
${rule('line', '')}
<p class="ledger-method">${escape(what)}</p>
<h3 class="ledger-name"><a href="/projects/#${escape(p.id)}">${escape(p.name)} <span aria-hidden="true">→</span></a></h3>
<p class="ledger-year">${escape(p.year)}</p>
<p class="ledger-note">${escape(p.oneLiner)}</p>
</li>`;
};
function researchPage() {
  // Only research roles (UNC PRIMES for now) go under Experience; papers and posters under Publication.
  const roles = EXPERIENCE.filter(x => x.org === 'UNC PRIMES');
  const tools = RESEARCH_TOOLS.map(label => {
    const bucket = SKILLS.buckets.find(b => b.label === label);
    if (!bucket) throw new Error(`Research lists a skills bucket that does not exist: ${label}`);
    return bucket;
  });
  const paperTitle = PUBLICATIONS.length === 1 ? 'Publication' : 'Publications';
  const first = PUBLICATIONS[0];
  // The readout: each chapter's number, name and the one fact to see at a glance.
  const readout = [
    ['experience', 'Experience', roles.map(x => x.org).join(', '), roles.map(x => `${x.title} · ${x.when}`).join('; ')],
    ['publications', paperTitle, first ? first.venue : 'None yet', first ? `${first.kind} · ${first.when}` : ''],
    ['methods', 'In projects', METHODS.map(([id]) => projectById(id).name).join(', '), 'Quant and AI evaluation'],
    ['tools', 'Tools', tools[0].items.slice(0, 3).join(', '), 'and the Research Stack'],
  ];
  // The margins on wide screens: the page scale on the left (the readout's sections, as links), and one
  // drawn note per chapter on the right. Every number in a caption comes from the data above.
  const methods = METHODS.map(([id]) => projectById(id));
  const notes = {
    experience: marginNote('Fig. 1', 'A 3×3 filter reads a patch of an image and writes one value.', noteFilter()),
    publications: marginNote('Fig. 2', 'A hidden ground truth (dashed) and estimates scored against it.', notePlot()),
    methods: marginNote('Fig. 3', `The same ${word(methods.length).toLowerCase()} projects, top to bottom, by year.`, noteYears(methods.map(p => yearSpan(p.year)))),
    tools: marginNote('Fig. 4', `Tools as orbits, outer to inner: ${tools.map(b => `${b.label} (${b.items.length})`).join(', ')}.`, noteOrbits(tools.map(b => b.items.length))),
  };
  // Each chapter's lead paragraph: what the chapter holds, in a plain sentence, from the same data.
  const paperLead = PUBLICATIONS.length === 1
    ? `${/^[aeiou]/i.test(first.kind) ? 'An' : 'A'} ${first.kind.toLowerCase()} at the ${first.venue}${PAPER_SUMMARIES[first.title] ? `: ${PAPER_SUMMARIES[first.title]}.` : '.'}`
    : `${word(PUBLICATIONS.length)} papers and posters, newest first.`;
  const leads = {
    experience: 'The research is computer vision: deep learning models that learn from images. At UNC PRIMES, the images come from brain imaging.',
    publications: paperLead,
    methods: 'The same methods show up outside the lab, in projects I have worked on: forecasting models, a benchmark for bias in speech recognition, and open tools for stock analysis.',
    tools: `What the work runs on, in ${word(tools.length).toLowerCase()} groups: ${series(tools.map((b, i) => (i ? b.label.toLowerCase() : b.label)))}.`,
  };
  // The giant numerals: the chapter's number, or for Experience the year its role began where the data has one.
  const roleYear = roles.length === 1 ? yearOf(roles[0].when) : '';
  return `${pageScale(readout.map(([id, name], i) => ({ id, n: chapterNo(i + 1), name })))}
${opening({
    id: 'research-title',
    eyebrow: place('research', 'Machine learning'),
    title: 'Research',
    lede: 'Deep learning on brain imaging data at UNC PRIMES, a workshop poster on agents for quantitative research, and the projects where I test the ideas.',
    after: `<p class="interests" data-reveal="rise"><span>Interests</span> ${RESEARCH.interests.map(escape).join(' · ')}</p>`,
    art: SCENES.researchHero,
  })}
<nav class="readout" aria-label="On this page">
${rule('down')}
${orrery(RESEARCH_PART)}
<ol data-reveal="items">${readout.map(([id, name, value, note], i) => `<li><a href="#${id}"><span class="dial">${chapterNo(i + 1)} · ${escape(name)}</span><span class="readout-value">${escape(value)}</span>${note ? `<span class="readout-note">${escape(note)}</span>` : ''}</a></li>`).join('')}</ol>
</nav>
${chapter(1, 'experience', 'Experience', `<ol class="roles">${roles.map(roleEntry).join('')}</ol>`, { note: notes.experience, lead: leads.experience, numeral: roleYear || two(1) })}
${chapter(2, 'publications', paperTitle, `<ol class="plates">${PUBLICATIONS.map(plate).join('')}</ol>`, { note: notes.publications, lead: leads.publications })}
${chapter(3, 'methods', 'Where the methods show up', `<ul class="ledger" data-reveal="items">${METHODS.map(ledgerRow).join('')}</ul>
<p class="chapter-more" data-reveal="rise">${link('/projects/', 'All projects')}${link('/work/', 'All work')}</p>`, { note: notes.methods, lead: leads.methods })}
${chapter(4, 'tools', 'Tools', `<dl class="spec spec--tools" data-reveal="items">${tools.map(b => `<div><dt>${escape(b.label)}</dt><dd>${b.items.map(escape).join(', ')}</dd></div>`).join('')}</dl>
<p class="stack-link" data-reveal="rise"><a href="/github/stars/research/">Research Stack <span aria-hidden="true">→</span></a> The research tools I keep, in folders by workflow and field.</p>`, { note: notes.tools, lead: leads.tools })}`;
}
// Structured data for search engines. "<" is escaped so the JSON can never close its own script tag.
const jsonLd = data => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>\n`;
const PERSON = {
  '@context': 'https://schema.org',
  '@type': 'Person',
  name: 'Richard Zhu',
  alternateName: 'Zelin Zhu',
  url: 'https://zelinzhu-richard.github.io/',
  image: 'https://zelinzhu-richard.github.io/richard.jpg',
  description: 'High school senior working on computer science, economics and machine learning research.',
  sameAs: [LINKS.github, LINKS.linkedin, LINKS.x],
};
// 404: the seven sections as a way back. workspace/palette/notfound.js fills in the address that was
// asked for and, when one is close, the page the visitor probably meant.
const lost = `<section class="page-intro">
<p class="eyebrow">404</p>
<h1>Page not found</h1>
<p class="lede">This page does not exist. It may have moved, or the link was wrong.</p>
<p class="lost" data-lost hidden>Nothing lives at <code data-lost-path></code>.<span data-lost-guess hidden> Did you mean <a data-lost-link href="/"></a>?</span></p>
</section>
<section class="about-more" aria-labelledby="lost-title">
<h2 id="lost-title">Where things are</h2>
<ul>${indexGroup('Sections').map(item => `<li><a href="${escape(item.href)}"><span>${escape(item.title)}</span> <em>${escape(item.hint)}.</em></a></li>`).join('')}</ul>
</section>
<aside class="related">
<p>Or</p>${link('/colophon/#everything','Everything on this site')}${link('/work/','All work')}${link('/','Homepage')}</aside>`;
export function pages() {
  const groups = [
    ['research', 'Quant and AI evaluation', 'Longer projects. All Python.'],
    ['site', 'On this site', 'Things that live on this site. Open them.'],
  ];
  const facts = p => `<dl class="work-facts">
<div><dt>Year</dt><dd>${escape(p.year)}</dd></div>
<div><dt>Role</dt><dd>${escape(p.role)}</dd></div>
<div><dt>Stack</dt><dd>${escape(p.stack)}</dd></div>
<div><dt>Status</dt><dd>${escape(p.status)}</dd></div>
</dl>`;
  // The first picture on a page is above the fold, so it is not lazy.
  const media = (p, n) => p.image ? `<figure class="work-shot"><img src="${escape(p.image.src)}" alt="${escape(p.image.alt)}" width="${p.image.width}" height="${p.image.height}"${n === 1 ? '' : ' loading="lazy"'} decoding="async"></figure>`
    : p.artifact ? `<figure class="work-code"><figcaption>${escape(p.artifact.label)}</figcaption><pre><code>${escape(p.artifact.code)}</code></pre></figure>` : '';
  // h: the heading level. /work/ groups its projects under h2 titles, so there they are h3.
  const item = (p, n, h = 'h2') => `<article class="work-item work-item--${p.group}" id="${escape(p.id)}">
<header class="work-head">
<p class="work-num">${String(n).padStart(2, '0')}</p>
<${h}>${escape(p.name)}</${h}>
<p class="work-context">${escape(p.context)}</p>
</header>
<div class="work-body">
<p class="work-summary">${escape(p.oneLiner)}</p>
<p class="work-desc">${escape(p.desc)}</p>${facts(p)}<div class="actions">${link(p.live, p.liveLabel || 'Open')}${link(p.repo, 'Source', `Source for ${p.name}`)}</div>
</div>${media(p, n)}
</article>`;
  let count = 0;
  const work = `<section class="work-intro">
<div>
<p class="eyebrow">Work · 2025–2026</p>
<h1>Things I’ve built</h1>
<p class="lede">${WORK_COUNTS.total} projects. ${WORK_COUNTS.research} are quant and AI evaluation work. ${WORK_COUNTS.site} live on this site: three camera toys, a short film and a habit game. The source for all of them is on GitHub.</p>
</div>
<nav class="work-index" aria-label="Projects on this page">
<ol>${PROJECTS.map((p, i) => `<li><a href="#${escape(p.id)}"><span aria-hidden="true">${String(i + 1).padStart(2, '0')}</span> <span>${escape(p.name)}</span> <span>${escape(p.year)}</span></a></li>`).join('')}</ol>
</nav>
</section>` + groups.map(([key, label, note]) => `<section class="work-group work-group--${key}" aria-labelledby="group-${key}">
<div class="work-group-head"><h2 id="group-${key}" class="work-group-title">${label}</h2><p>${note}</p></div>
${PROJECTS.filter(p => p.group === key).map(p => item(p, ++count, 'h3')).join('')}
</section>`).join('') + `<aside class="related">
<p>More context</p>${link('/research/','Research')}${link('/about/','About me')}${link(LINKS.resume,'CV (PDF)')}</aside>`;
  const section = (eyebrow, title, lede, list, other) => `<section class="work-intro work-intro--section">
<div>
<p class="eyebrow">${eyebrow}</p>
<h1>${title}</h1>
<p class="lede">${lede}</p>
</div>
</section><section class="work-group work-group--${list[0].group}">
${list.map((p, i) => item(p, i + 1)).join('')}
</section><aside class="related">
<p>More</p>${other}</aside>`;
  const projects = section(place('projects'), 'Projects', 'Three longer projects: a quant research system, a benchmark for speech-recognition bias, and an open-source stock analysis app. All Python.',
    PROJECTS.filter(p => p.group === 'research'), `${link('/fun/','Fun')}${link('/research/','Research')}${link('/work/','All work')}`);
  const fun = section(place('fun'), 'Fun', 'Small camera toys that run in your browser. They use your webcam with MediaPipe; nothing is uploaded. Open one and try it. Also here: Flash, a card designer that needs no camera.',
    PROJECTS.filter(p => ['paper-piano', 'gym', 'domain-expansion'].includes(p.id)), `${link('/flash/','Flash')}${link('/art/','Art')}${link('/projects/','Projects')}${link('/work/','All work')}`);
  // Art: Neon Rain, then a second copy of the About page's living portrait (workspace/portrait/about.js binds to it).
  const art = `<section class="work-intro work-intro--section">
<div>
<p class="eyebrow">${place('art')}</p>
<h1>Art</h1>
<p class="lede">Things I make to look at: a ten-second noir film, and a portrait of me drawn in code.</p>
</div>
</section><section class="work-group work-group--site">
${item(PROJECTS.find(p => p.id === 'neon-rain'), 1)}
</section><section id="portrait" class="art-portrait" aria-labelledby="portrait-title">
<header class="work-head">
<p class="work-num">02</p>
<h2 id="portrait-title">Living portrait</h2>
<p class="work-context">Code, 2026</p>
</header>
<div class="biography">
<div>
<p>Click the photo and it turns into me drawn in code. The portrait cycles through six styles: ASCII, pencil hatching, scribble ink, halftone, neon contours and pixel art.</p>
<p>Between styles every stroke bursts outward as blue, purple and pink ink, then re-forms as the next one. The styles alternate between two selfies, and the second loop swaps them, so each style shows both poses. It is one small JavaScript module with no dependencies, and it loads only when you click.</p>
<p>The same portrait lives on my <a href="/about/">About</a> page.</p>
</div>
<figure data-portrait-figure>
<button type="button" class="portrait-trigger" aria-label="Click to see me drawn in code. Photo of Richard Zhu smiling at the camera.">
<img src="/richard.jpg" alt="" width="800" height="1000" loading="lazy" decoding="async">
<span class="portrait-hint" aria-hidden="true">Click to see me drawn in code</span>
</button>
<figcaption>Me, 2026.</figcaption>
</figure>
</div>
</section><aside class="related">
<p>More</p>${link('/video/','Neon Rain')}${link('/fun/','Fun')}${link('/about/','About me')}</aside>`;
  const posts = checkPosts(POSTS);
  const about = intro(place('about', 'About'),'Richard Zhu','High school senior. I work on computer science and economics, and do machine learning research at UNC PRIMES.') + `<section class="biography">
<div>${ABOUT.paragraphs.map(p=>`<p>${escape(p)}</p>`).join('')}<div class="actions">${link(LINKS.resume,'CV (PDF)')}${link('/contacts/','Contact')}</div>
</div>
<figure data-portrait-figure>
<button type="button" class="portrait-trigger" aria-label="Click to see me drawn in code. Photo of Richard Zhu smiling at the camera.">
<img src="/richard.jpg" alt="" width="800" height="1000">
<span class="portrait-hint" aria-hidden="true">Click to see me drawn in code</span>
</button>
<figcaption>Me, 2026.</figcaption>
</figure>
</section>
<section class="about-quotes" aria-label="Quotes I keep in mind">
<figure class="about-quote">
<blockquote><p>“What we outsource, we tend to lose. And what we cultivate, we tend to keep.”</p></blockquote>
<figcaption>— Eric So</figcaption>
</figure>
<figure class="about-quote">
<blockquote><p>“Do so much volume it would be unreasonable for you to fail… Don’t change your mind before you let compounding compound.”</p></blockquote>
<figcaption>— Alex Hormozi</figcaption>
</figure>
</section>
<section id="experience" class="experience">
<h2>Experience</h2>
<ol>${EXPERIENCE.map(experienceRow).join('')}</ol>
</section>
<section class="skills">
<h2>Tools I use</h2>${SKILLS.buckets.map(x=>`<div>
<h3>${escape(x.label)}</h3>
<p>${x.items.map(escape).join(' · ')}</p>
</div>`).join('')}<div>
<h3>Languages spoken</h3>
<p>${SKILLS.languages.map(escape).join(' · ')}</p>
</div>
</section>
<section class="about-more" aria-labelledby="about-more-title">
<h2 id="about-more-title">More about me</h2>
<ul>
<li><a href="${escape(LINKS.resume)}"><span>CV</span> <em>My CV as a PDF.</em></a></li>
<li><a href="/contacts/"><span>Contact</span> <em>Email, GitHub, LinkedIn and X.</em></a></li>
<li><a href="/github/stars/"><span>Stars</span> <em>Repositories I have starred on GitHub, sorted by type and purpose.</em></a></li>
<li><a href="/skills/"><span>Skills</span> <em>Agent skills I use and the ones I write.</em></a></li>
</ul>
</section>`;
  const research = researchPage();
  return new Map([
    ['skills/index.html',frame('/skills/','Skills','AI agent skills Richard Zhu uses, with links to their source. His own skills will be added here.',skillsPage,{ stylesheet: '/skills/style.css' })],
    ['video/index.html',frame('/video/','Neon Rain — Video','Neon Rain: a ten-second noir clip by Richard Zhu, made from GPT Image stills and 3D-guided motion instead of a text-to-video model.',videoPage,{ image: '/video/assets/neon-rain-poster.jpg', stylesheet: '/video/style.css' })],
    ['art/index.html',frame('/art/','Art','Art by Richard Zhu: Neon Rain, a ten-second AI-made noir film, and a living portrait of him drawn in code.',art,{ image: '/video/assets/neon-rain-poster.jpg', stylesheet: ['/work/style.css', '/portrait/portrait.css'], script: '/portrait/about.js' })],
    ['blog/index.html',frame('/blog/','Blog','Richard Zhu’s blog: notes on what he is building and learning.',blogIndex(posts),{ stylesheet: '/blog/style.css' })],
    ...posts.map(p => [`${postPath(p).slice(1)}index.html`, frame(postPath(p), p.title, p.summary, blogPost(p), { stylesheet: '/blog/style.css', type: 'article' })]),
    ['colophon/index.html',frame('/colophon/','Colophon',COLOPHON_DESCRIPTION,colophonPage(),{ stylesheet: '/colophon/style.css' })],
    ['choices/index.html',frame('/choices/','Choices','A personal map of possible next steps.',choicesPage,{ stylesheet: '/choices/style.css', script: '/choices/tree.js', bodyClass: 'choices-page', robots: 'noindex, nofollow', referrer: 'no-referrer' })],
    ['work/index.html',frame('/work/','Work',`${WORK_COUNTS.total} projects by Richard Zhu: a quant research system, an accent-bias benchmark for speech recognition, a stock analysis app, and ${WORK_COUNTS.site.toLowerCase()} things that live on this site.`,work,{ stylesheet: '/work/style.css' })],
    ['projects/index.html',frame('/projects/','Projects','Projects by Richard Zhu: Nexus Tensor Alpha, a quant research system; EqualVoice, an accent-bias benchmark for speech recognition; and Apex Analysis, an open-source stock analysis app.',projects,{ stylesheet: '/work/style.css' })],
    ['fun/index.html',frame('/fun/','Fun','Browser toys by Richard Zhu: Paper Piano, Gym and Domain Expansion. Webcam hand and pose tracking that runs locally.',fun,{ stylesheet: '/work/style.css' })],
    ['about/index.html',frame('/about/','About','About Richard Zhu, a high school senior working on computer science, economics and machine learning research.',about,{ stylesheet: ['/portrait/portrait.css', BUBBLES.stylesheet], script: ['/portrait/about.js', BUBBLES.script], head: jsonLd(PERSON) })],
    ['research/index.html',frame('/research/','Research','Richard Zhu’s machine learning research at UNC PRIMES, his NeurIPS 2026 Agenthon workshop poster, and related projects.',research,{ look: 'instrument', skyPreset: 'research', trace: true, footerScene: SCENES.footer })],
    ['404.html',frame('/404.html','Page not found','This page could not be found.',lost,{ script: '/palette/notfound.js' })],
  ]);
}
