// The site's own pages (everything outside workspace/home): the frame every page shares, and the bodies of About,
// Projects, Research, Art, Fun, the Neon Rain page and 404. Other bodies come from their modules (Blog, Skills,
// Colophon, Work, Choices; Daily builds its own pages from this frame's chrome; the GitHub stars lists, the camera toys
// and Flash write theirs with instrumentPage(), this frame around a body of their own). The instrument look's markup
// lives in site/instrument.mjs (re-exported here), which section modules import directly: it is a leaf, so they never
// import this file back.
// (Import order matters: instrument.mjs is evaluated before any page module below, so a page module that reads
// these exports through this file at its own top level still finds them initialised.)
import { escape, two, word, series, yearOf, link, rule, SCENES, SCENE_SMALL, HERO_KEYS, HERO_SIZES, HERO_SIZES_COMPACT, HERO_SIZES_FOLDER, heroScene, scenePicture, heroArt, crumbTrail, opening, chapter as instrumentChapter, readout, shot, artifact, TRACE_SVG } from './instrument.mjs';
import { LINKS, ABOUT, EXPERIENCE, PROJECTS, PUBLICATIONS, RESEARCH, SKILLS } from './content.mjs';
import { skySides, pageScale, marginNote, noteFilter, notePlot, noteYears, noteOrbits } from './ornament.mjs';
import { SKYFIELD_PRESET_NAMES } from '../workspace/skyfield/skyfield.js';
import { skillsPage } from '../workspace/skills/page.mjs';
import { workPage, WORK_COUNTS } from '../workspace/work/page.mjs';
import { videoPage } from '../workspace/video/page.mjs';
import { sunflowerPage } from '../workspace/video/sunflower.mjs';
import { blogIndex, blogPost, checkPosts, postPath } from '../workspace/blog/page.mjs';
import { POSTS } from '../workspace/blog/entries.mjs';
import { choicesPage } from '../workspace/choices/page.mjs';
import { PARTS, stoneNav } from '../workspace/stones/parts.mjs';
import { indexGroup, indexItem } from '../workspace/palette/index.mjs';
import { COLOPHON_DESCRIPTION, colophonPage } from '../workspace/colophon/page.mjs';
import { FEED_PATH, FEED_TITLE } from '../workspace/blog/feed.mjs';
import { citeBlock } from '../workspace/cite/bibtex.mjs';
import { paperPage, PAPER_PATH, PAPER_TITLE, PAPER_DESCRIPTION, PAPER_HEAD } from '../workspace/paper/page.mjs';
import { pdfBytes } from '../workspace/paper/build.mjs';
import { spotifyCard, SPOTIFY_ASSETS } from '../workspace/spotify/card.mjs';
import { claudeOfTheDayBlock, claudeWall, CLAUDES_ASSETS } from '../workspace/claudes/page.mjs';
import { ZOOM_PATH, ZOOM_TITLE, ZOOM_CREDIT, ZOOM_STILL } from '../workspace/zoom/page.mjs';
import { FOX_PATH, FOX_TITLE, MIND_ASSETS, MIND_TITLE, mindFigure } from '../workspace/fox/page.mjs';
import { HEIMA_PATH, HEIMA_TITLE, HEIMA_SAYING, HEIMA_CREDIT, HEIMA_STILL } from '../workspace/heima/page.mjs';

export { escape, two, word, series, yearOf, link, rule, SCENES, SCENE_SMALL, HERO_KEYS, HERO_SIZES, HERO_SIZES_COMPACT, HERO_SIZES_FOLDER, heroScene, scenePicture, heroArt, crumbTrail, opening, readout, shot, artifact, TRACE_SVG };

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
// The page looks (site/DESIGN.md). Every public page the frame builds wears "instrument": html[data-look], its own
// night colour, the system sans (so there is no font to preload), the sky panels for its wide margins (skySides(),
// hidden by CSS below 1100px), and no ASCII sharks (data-ambient-background="off" is the shark runtime's own opt-out;
// the build still adds the canvas, which tools/verify.mjs requires on every page).
// motion: the motion system (workspace/motion, site/DESIGN.md "Motion"): the head's boot line, the module, the
// graduated rules as elements (so they can be drawn), the crank at the top of the window and the live sky's canvas.
// A page given no look (only the unlisted /choices/ now) keeps the older night-and-ink rules and TT Neoris.
export const LOOKS = {
  instrument: { theme: '#0e0d1f', ambient: 'off', sky: true, motion: true },
};
const LEGACY_LOOK = { theme: '#100f15', font: '/_nuxt/TTNeorisTrialRegular.CykOY4gR.ttf', fontType: 'font/ttf' };
// Runs before the first paint, in the head: html.motion turns on the reveals' start states (portfolio.css hides
// nothing without it). Only where motion is welcome. If motion.js has not started within a second (slow or
// blocked), the class goes again, so a page is never left waiting on a script to be readable.
export const MOTION_BOOT = `<script>(function(h){try{if(!matchMedia('(prefers-reduced-motion: no-preference)').matches)return;h.classList.add('motion');setTimeout(function(){if(!h.classList.contains('motion-ready'))h.classList.remove('motion')},1000)}catch(e){}})(document.documentElement)</script>`;
// A page on the generic 'page' sky gets stars of its own: a seed from its address (FNV-1a, 1000 to 9999, clear of the
// section presets' own seeds), so the same page always has the same sky. The homepage's seed (7) stays the homepage's.
export function pathSeed(path) {
  let h = 0x811c9dc5;
  for (const ch of String(path)) h = Math.imul(h ^ ch.codePointAt(0), 0x01000193) >>> 0;
  return 1000 + (h % 9000);
}
// The way to the static page (workspace/static, /static/), on every page of the look: a real link in the HTML, so it
// works without JavaScript, held in a corner of the window by portfolio.css (.site-corner; site/DESIGN.md "The
// corner"), never in the menu. It sits in the header (after the seven sections, before the rule), so it is early in
// the keyboard's order, Daily's pages take it with the header they copy, and wherever a page hides its header (Paper
// Piano's performance view) it goes too. On wide screens motion.js puts the visitor's pause into the same corner.
export const STATIC_LINK_LABEL = 'Switch to static page';
export const STATIC_SWITCH = `<div class="site-corner"><a class="corner-link" href="/static/">${STATIC_LINK_LABEL}</a></div>`;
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
// a sky. Each preset carries its own seed; on the generic 'page' preset the canvas carries data-seed, the page's own
// (pathSeed()), so every page outside the presets still has its own stars.
// The 404 page is served at whatever address was missing, so it names no canonical address of its own.
// Options a page on the instrument look adopts (site/DESIGN.md "Layout"):
// trace: the drawn line down the page (TRACE_SVG; motion.js draws it from the opening to the footer).
// footerScene: one of SCENES, as the full-bleed band at the top of the footer, with the invitation in it.
// The opening (opening()) and the chapters' numerals and leads (chapter()) are markup in the page's own body.
// bodyAttrs: extra attributes on <body>, as markup (after its class).
const frame = (path, title, description, body, { image = '/richard.jpg', stylesheet, script, bodyClass, bodyAttrs = '', robots, referrer, head = '', type = 'website', look, skyPreset = 'page', trace = false, footerScene = null } = {}) => {
  if (look && !LOOKS[look]) throw new Error(`Unknown page look: ${look}`);
  // An unknown preset would make the sky refuse to mount in the browser; fail the build instead.
  if (look && LOOKS[look].sky && !SKYFIELD_PRESET_NAMES.includes(skyPreset)) throw new Error(`Unknown sky preset for ${path}: ${skyPreset} (${SKYFIELD_PRESET_NAMES.join(', ')})`);
  const style = LOOKS[look] || LEGACY_LOOK;
  const motion = Boolean(style.motion);
  // The line and the scene belong to the instrument look; an older page cannot ask for them.
  if ((trace || footerScene) && !motion) throw new Error(`${path}: trace and footerScene need the instrument look`);
  const seed = style.sky && skyPreset === 'page' ? ` data-seed="${pathSeed(path)}"` : '';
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
<body${bodyClass ? ` class="${escape(bodyClass)}"` : ''}${bodyAttrs ? ` ${bodyAttrs}` : ''}${style.ambient ? ` data-ambient-background="${style.ambient}"` : ''}>
${style.sky ? `<canvas class="skyfield" aria-hidden="true" data-preset="${escape(skyPreset)}"${seed}></canvas>\n${skySides()}\n` : ''}${motion ? '<div class="crank" aria-hidden="true"><span class="crank-scale"></span><span class="crank-fill"></span><span class="crank-wheel"></span></div>\n' : ''}${trace ? `${TRACE_SVG}\n` : ''}<a class="skip-link" href="#main">Skip to content</a>
<header class="site-header"${motion ? ' data-reveal="header"' : ''}>
<a class="wordmark" href="/" aria-label="Richard Zhu — Home">Richard Zhu</a>
<button class="menu-button" type="button" aria-expanded="false" aria-controls="navigation">Menu</button>
${stoneNav(path)}${motion ? `\n${STATIC_SWITCH}\n${rule('up', '')}` : ''}
</header>
<main id="main">${body}</main>
${footer({ motion, scene: footerScene })}
</body>
</html>`;
};
// Every public page's frame options on the instrument look: the live sky's preset, the drawn line, the footer scene.
const instrument = skyPreset => ({ look: 'instrument', skyPreset, trace: true, footerScene: SCENES.footer });

/**
 * A whole page on the instrument look, for a module that writes its own pages outside pages() below (the GitHub stars
 * lists, workspace/github-stars; the camera toys and Flash): the same frame every page here gets (the head's hooks,
 * the sky, the crank, the drawn line, the header with the seven sections, the footer scene and the index), around
 * `body`, the markup of <main> (an opening() first). path: the page's address ('/github/stars/'), for its canonical
 * address and its sky's seed. title: the page's name, before " — Richard Zhu". options: frame()'s, chiefly
 * skyPreset ('page' by default: the generic sky with the page's own seed; or one of the sections' presets),
 * stylesheet and script (one path or a list; scripts load as modules), bodyClass, bodyAttrs (markup), head (extra
 * tags for the head, markup) and image (the share image, /richard.jpg until workspace/og points it at a card). A module
 * that imports this must not be imported by this file (no import cycle); site/instrument.mjs has the parts.
 */
export const instrumentPage = (path, title, description, body, { skyPreset = 'page', ...options } = {}) =>
  frame(path, title, description, body, { ...instrument(skyPreset), ...options, look: 'instrument' });

const tags = values => `<ul class="tags">${values.map(v=>`<li>${escape(v)}</li>`).join('')}</ul>`;
// Experience tags float as poppable bubbles on About (workspace/tag-bubbles).
const BUBBLES = { stylesheet: '/tag-bubbles/bubbles.css', script: '/tag-bubbles/bubbles.js' };
// One dated row of the Experience list. The bubbles read it as it is: <ol> > <li> > <ul class="tags">.
const experienceRow = x => `<li>
<span>${escape(x.when)}</span>
<div>
<h3>${escape(x.title)}</h3>
<p class="org">${escape(x.org)}</p>
<p>${escape(x.desc)}</p>${tags(x.tags)}</div>
</li>`;
// A section page's eyebrow: its place among the seven, as the menu numbers them ("02 / 07").
const partNumber = id => {
  const i = PARTS.findIndex(p => p.id === id);
  if (i < 0) throw new Error(`Not one of the seven sections: ${id}`);
  return two(i + 1);
};
const place = (id, label) => `${partNumber(id)} / ${two(PARTS.length)}${label ? ` · ${label}` : ''}`;
// A chapter's dial on a section's page: the section's number, then the chapter's ("03.2"), like a paper's numbering.
// Pages outside the seven sections number their chapters plainly ("01").
const dialOf = (id, n) => `${partNumber(id)}.${n}`;
// chapter(dial, ...) is site/instrument.mjs's. Kept for callers of the Research-only form, chapter(n, ...): a number
// is a Research chapter ("03.n").
export const chapter = (dial, ...rest) => instrumentChapter(typeof dial === 'number' ? dialOf('research', dial) : dial, ...rest);
// "Languages" -> "languages", but "AI & ML" keeps its capitals (a label in the middle of a sentence).
const lower = label => (/^[A-Z]{2}/.test(label) ? label : label.toLowerCase());
const projectById = id => {
  const p = PROJECTS.find(x => x.id === id);
  if (!p) throw new Error(`A page names a project that does not exist: ${id}`);
  return p;
};
// The closing links of a page: the graduated rule above them, links in the sans (portfolio.css .related).
const related = (label, links) => `<aside class="related" data-reveal="rise">
<p>${label}</p>${links}</aside>`;

// ---- Projects, as chapters: Projects, Fun and Art (site/DESIGN.md "Layout") ----
// One project is a chapter: its context as the kicker, its one-liner as the lead, then what it does, its picture or a
// real artifact, the facts and where to open it. Every word comes from PROJECTS (site/content.mjs).
const facts = p => `<dl class="spec spec--facts" data-reveal="items">
<div><dt>Year</dt><dd>${escape(p.year)}</dd></div>
<div><dt>Role</dt><dd>${escape(p.role)}</dd></div>
<div><dt>Stack</dt><dd>${escape(p.stack)}</dd></div>
<div><dt>Status</dt><dd>${escape(p.status)}</dd></div>
</dl>`;
const projectLinks = p => `<p class="chapter-more" data-reveal="rise">${link(p.live, p.liveLabel || 'Open')}${link(p.repo, 'Source', `Source for ${p.name}`)}</p>`;
// A code excerpt from the project (artifact(), site/instrument.mjs) sits on the inset like the BibTeX.
const projectBody = p => p.image
  ? `${shot(p.image)}
<p class="project-desc" data-reveal="lines">${escape(p.desc)}</p>
${facts(p)}
${projectLinks(p)}`
  : `<p class="project-desc" data-reveal="lines">${escape(p.desc)}</p>
${p.artifact ? `${artifact(p.artifact)}\n` : ''}${facts(p)}
${projectLinks(p)}`;
const projectChapter = (dial, p) => instrumentChapter(dial, p.id, escape(p.name), projectBody(p), { kicker: p.context, lead: p.oneLiner });
// The readout's entry for a project chapter: its name, where it was made, and when, with what.
const projectEntry = (dial, p, value = p.context, note = `${p.year} · ${p.stack}`) => ({ id: p.id, dial, name: p.name, value, note });

// /projects/ (02): the three longer projects, one chapter each, under a readout of the three.
function projectsPage() {
  const list = PROJECTS.filter(p => p.group === 'research');
  const dials = list.map((p, i) => dialOf('projects', i + 1));
  return `${pageScale(list.map((p, i) => ({ id: p.id, n: dials[i], name: p.name })))}
${opening({
    id: 'projects-title',
    eyebrow: place('projects', 'Quant and AI evaluation'),
    title: 'Projects',
    lede: 'Three longer projects: a quant research system, a benchmark for speech-recognition bias, and an open-source stock analysis app. All Python.',
    art: SCENES.projects,
  })}
${readout(list.map((p, i) => projectEntry(dials[i], p)), { variant: PARTS.findIndex(p => p.id === 'projects') })}
${list.map((p, i) => projectChapter(dials[i], p)).join('\n')}
${related('More', `${link('/fun/', 'Fun')}${link('/research/', 'Research')}${link('/work/', 'All work')}`)}`;
}

// /fun/ (05): Thirty-Second Fox (workspace/fox), the three camera toys and Flash, a chapter each, under a readout of the five; then Favourite songs, my
// playlist on Spotify (workspace/spotify: a card whose player loads only when it is asked for, and the plain link).
// The readout keeps its five ways in; the page scale marks all six chapters.
const FUN_TOYS = ['fox', 'paper-piano', 'gym', 'domain-expansion'];
function funPage() {
  const toys = FUN_TOYS.map(projectById);
  const flash = indexItem('/flash/');
  const dial = n => dialOf('fun', n);
  const entries = [
    ...toys.map((p, i) => projectEntry(dial(i + 1), p, p.tags.join(', '), p.year)),
    { id: 'flash', dial: dial(toys.length + 1), name: flash.title, value: 'A card designer', note: 'Needs no camera' },
  ];
  const songs = { id: 'songs', dial: dial(entries.length + 1), name: 'Favourite songs' };
  return `${pageScale([...entries, songs].map(e => ({ id: e.id, n: e.dial, name: e.name })))}
${opening({
    id: 'fun-title',
    eyebrow: place('fun'),
    title: 'Fun',
    lede: 'A fox you teach in thirty seconds, and small camera toys that run in your browser. They use your webcam with MediaPipe; nothing is uploaded. Open one and try it. Also here: Flash, a card designer that needs no camera.',
    art: SCENES.fun,
  })}
${readout(entries, { variant: PARTS.findIndex(p => p.id === 'fun') })}
${toys.map((p, i) => projectChapter(dial(i + 1), p)).join('\n')}
${instrumentChapter(dial(toys.length + 1), 'flash', escape(flash.title), `<p class="project-desc" data-reveal="lines">${escape(flash.hint)}</p>
<p class="chapter-more" data-reveal="rise">${link(flash.href, 'Open Flash')}</p>`, { lead: 'A card designer that needs no camera.' })}
${instrumentChapter(songs.dial, songs.id, escape(songs.name), spotifyCard({ id: songs.id }), { lead: 'A playlist I keep coming back to.' })}
${related('More', `${link('/flash/','Flash')}${link('/art/', 'Art')}${link('/projects/', 'Projects')}${link('/work/', 'All work')}`)}`;
}

// The living portrait (workspace/portrait/about.js binds to the first [data-portrait-figure] on a page and turns the
// photo into the drawing when it is pressed). On a plate, with its registration marks. lazy: below the fold (it is on
// About and Art both). The width and height are the file's own (507x800); the plate crops it to 4:5 (portfolio.css).
const portraitFigure = ({ lazy = false } = {}) => `<div class="portrait-plate" data-reveal="rise">
<span class="plate-marks" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
<figure data-portrait-figure>
<button type="button" class="portrait-trigger" aria-label="Click to see me drawn in code. Photo of Richard Zhu smiling at the camera.">
<img src="/richard.jpg" alt="" width="507" height="800"${lazy ? ' loading="lazy" decoding="async"' : ''}>
<span class="portrait-hint" aria-hidden="true">Click to see me drawn in code</span>
</button>
<figcaption>Me, 2026.</figcaption>
</figure>
</div>`;

// /art/ (04): Richard, All the Way Down (a full-window piece on its own page, /art/zoom/, workspace/zoom), Dark
// Horses (/art/heima/, workspace/heima), What the Fox Learned (workspace/fox: the game's learning, drawn live), the two
// films (Sunflower, Neon Rain), all five in the readout, then a second copy of the About page's
// living portrait, and last the ten Claudes (workspace/claudes), one of whom stands under
// the intro each day and then follows the mouse. The page scale marks all
// seven chapters. The still links to the piece
// for a pointer only: "Open the piece" below is the one link a keyboard or a screen reader meets.
const zoomBody = () => `<figure class="shot" data-reveal="rise">
<span class="plate-marks" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
<a href="${ZOOM_PATH}" tabindex="-1" aria-hidden="true"><img src="${escape(ZOOM_STILL.src)}" alt="${escape(ZOOM_STILL.alt)}" width="${ZOOM_STILL.width}" height="${ZOOM_STILL.height}" loading="lazy" decoding="async"></a>
</figure>
<p data-reveal="lines">Every scene has a door painted into it: a goggle lens, a dragon’s pearl, a laptop screen. Zoom into the door and the next scene fills the window; the eighth opens back into the first. A polar bear hides in each one.</p>
<p data-reveal="lines">${escape(ZOOM_CREDIT)}</p>
<p class="chapter-more" data-reveal="rise">${link(ZOOM_PATH, 'Open the piece')}</p>`;
// Dark Horses (workspace/heima, /art/heima/): the ink film that also opens the homepage.
const heimaBody = () => `<figure class="shot" data-reveal="rise">
<span class="plate-marks" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
<a href="${HEIMA_PATH}" tabindex="-1" aria-hidden="true"><img src="${escape(HEIMA_STILL.src)}" alt="${escape(HEIMA_STILL.alt)}" width="${HEIMA_STILL.width}" height="${HEIMA_STILL.height}" loading="lazy" decoding="async"></a>
</figure>
<p data-reveal="lines">The saying is <span lang="zh-Hans">${HEIMA_SAYING}</span>: nothing is settled yet, and you and I are all dark horses. Ink swirls, mountains form and one black horse breaks out of the rock. Then the mountains turn into a herd behind him. He wears my necklace.</p>
<p data-reveal="lines">It is also the opening of my homepage, where his ink becomes the night sky. ${escape(HEIMA_CREDIT)}</p>
<p class="chapter-more" data-reveal="rise">${link(HEIMA_PATH, 'Watch it')}</p>`;
// What the Fox Learned (workspace/fox): the picture runs the learner of the game on Fun, so the two pages share a piece.
const mindBody = () => `${mindFigure()}
<p data-reveal="lines">This is a fox learning. Each colour is a hand sign, and each arm of the galaxy is a trick. At first the fox has no idea which sign means what, so the colours are mixed all through the disc. Every answer it gets pulls the stars of that sign towards the right arm.</p>
<p data-reveal="lines">Nothing here is painted by hand or recorded. The learner from my game Thirty-Second Fox runs in the page, on made-up hands and typed answers, and the share of a colour in an arm is the chance the fox gives that trick. It starts again with new meanings each time.</p>
<p class="chapter-more" data-reveal="rise">${link(FOX_PATH, 'Teach the fox yourself')}</p>`;
function artPage() {
  const rain = projectById('neon-rain');
  const sunflower = projectById('sunflower');
  const dial = n => dialOf('art', n);
  const entries = [
    { id: 'zoom', dial: dial(1), name: ZOOM_TITLE, value: 'Eight scenes in a loop', note: '2026 · Image model, canvas' },
    { id: 'heima', dial: dial(2), name: HEIMA_TITLE, value: 'Twelve seconds of ink', note: '2026 · Python, WebGL' },
    { id: 'fox-mind', dial: dial(3), name: MIND_TITLE, value: 'A mind drawn as a galaxy', note: '2026 · JavaScript' },
    projectEntry(dial(4), sunflower),
    projectEntry(dial(5), rain),
  ];
  const portrait = { id: 'portrait', dial: dial(6), name: 'Living portrait' };
  const claudes = { id: 'claudes', dial: dial(7), name: 'Ten Claudes' };
  return `${pageScale([...entries, portrait, claudes].map(e => ({ id: e.id, n: e.dial, name: e.name })))}
${opening({
    id: 'art-title',
    eyebrow: place('art'),
    title: 'Art',
    lede: 'Things I make to look at: a picture that zooms in for ever, an ink landscape that turns into horses, a fox’s mind drawn as a galaxy, two short films, a portrait of me drawn in code, and ten small Claudes.',
    after: claudeOfTheDayBlock(),
    art: SCENES.art,
  })}
${readout(entries, { variant: PARTS.findIndex(p => p.id === 'art') })}
${instrumentChapter(dial(1), 'zoom', escape(ZOOM_TITLE), zoomBody(), { kicker: 'Image model and code, 2026', lead: 'Eight scenes in a loop, each one opening into the next.' })}
${instrumentChapter(dial(2), 'heima', escape(HEIMA_TITLE), heimaBody(), { kicker: 'Code, 2026', lead: 'A Chinese ink landscape that comes alive.' })}
${instrumentChapter(dial(3), 'fox-mind', MIND_TITLE, mindBody(), { kicker: 'Code, 2026', lead: 'Reinforcement learning you can watch: a galaxy that sorts itself out as a fox is taught.' })}
${projectChapter(dial(4), sunflower)}
${projectChapter(dial(5), rain)}
${instrumentChapter(portrait.dial, 'portrait', 'Living portrait', `<p data-reveal="lines">The portrait cycles through six styles: ASCII, pencil hatching, scribble ink, halftone, neon contours and pixel art.</p>
<p data-reveal="lines">Between styles every stroke bursts outward as blue, purple and pink ink, then re-forms as the next one. The styles alternate between two selfies, and the second loop swaps them, so each style shows both poses. It is one small JavaScript module with no dependencies, and it loads only when you click.</p>
<p data-reveal="rise">The same portrait lives on my <a href="/about/">About</a> page.</p>
${portraitFigure({ lazy: true })}`, { kicker: 'Code, 2026', lead: 'Click the photo and it turns into me drawn in code.' })}
${instrumentChapter(claudes.dial, claudes.id, claudes.name, `<p data-reveal="lines">Click one and it stops to watch your mouse for a few seconds. One of them is the Claude of the day: it waits at the top of the page, then comes along with your mouse as you scroll.</p>
<p data-reveal="lines">Every pixel is drawn in code. This is fan art of the little Claude character by Anthropic, who did not make or endorse it.</p>`, { kicker: 'Code, 2026', lead: 'Ten small Claudes, each busy with something.', after: claudeWall() })}
${related('More', `${link(ZOOM_PATH, ZOOM_TITLE)}${link(HEIMA_PATH, HEIMA_TITLE)}${link(FOX_PATH, FOX_TITLE)}${link('/video/sunflower/', 'Sunflower')}${link('/video/', 'Neon Rain')}${link('/fun/', 'Fun')}${link('/about/', 'About me')}`)}`;
}

// /about/ (01): who I am (with the portrait and the two quotes I keep), Experience (its tags float as bubbles), the
// tools I use, and where to find more. Every fact comes from site/content.mjs.
const ABOUT_MORE = [
  [LINKS.resume, 'CV', 'My CV as a PDF.'],
  ['/contacts/', 'Contact', 'Email, GitHub, LinkedIn and X.'],
  ['/github/stars/', 'Stars', 'Repositories I have starred on GitHub, sorted by type and purpose.'],
  ['/skills/', 'Skills', 'Agent skills I use and the ones I write.'],
];
// A list of places to go, one row each: the name, set like an entry heading, and a line on what is there.
const indexList = rows => `<ul class="index-list" data-reveal="items">${rows.map(([href, name, hint]) => `<li><a href="${escape(href)}"><span class="index-name">${escape(name)}</span> <span class="index-hint">${escape(hint)}</span> <span class="index-go" aria-hidden="true">→</span></a></li>`).join('')}</ul>`;
const QUOTES = `<section class="about-quotes" aria-label="Quotes I keep in mind" data-reveal="items">
<figure class="about-quote">
<blockquote><p>“What we outsource, we tend to lose. And what we cultivate, we tend to keep.”</p></blockquote>
<figcaption>— Eric So</figcaption>
</figure>
<figure class="about-quote">
<blockquote><p>“Do so much volume it would be unreasonable for you to fail… Don’t change your mind before you let compounding compound.”</p></blockquote>
<figcaption>— Alex Hormozi</figcaption>
</figure>
</section>`;
function aboutPage() {
  const dial = n => dialOf('about', n);
  // The roles still running ("Now", "Sep 2025–now"); the rest are past (Al9ha ended in June 2026).
  const current = EXPERIENCE.filter(x => /\bnow\b/i.test(x.when));
  const buckets = SKILLS.buckets;
  const chapters = [
    { id: 'me', name: 'Me', value: 'High school senior', note: 'CS and economics' },
    { id: 'experience', name: 'Experience', value: series(current.map(x => x.org)), note: `${word(EXPERIENCE.length)} roles` },
    { id: 'tools', name: 'Tools I use', value: buckets[0].items.slice(0, 3).join(', '), note: `${word(buckets.length)} groups · ${word(SKILLS.languages.length).toLowerCase()} languages spoken` },
    { id: 'more', name: 'More about me', value: ABOUT_MORE.map(([, name]) => name).join(', '), note: '' },
  ].map((c, i) => ({ ...c, dial: dial(i + 1) }));
  const [me, experience, tools, more] = chapters;
  return `${pageScale(chapters.map(c => ({ id: c.id, n: c.dial, name: c.name })))}
${opening({
    id: 'about-title',
    eyebrow: place('about', 'About'),
    title: 'Richard Zhu',
    lede: 'High school senior. I work on computer science and economics, and do machine learning research at UNC PRIMES.',
    after: `<p class="interests" data-reveal="rise"><span>Interests</span> ${RESEARCH.interests.map(escape).join(' · ')}</p>`,
    art: SCENES.about,
  })}
${readout(chapters, { variant: PARTS.findIndex(p => p.id === 'about') })}
${instrumentChapter(me.dial, me.id, me.name, `${ABOUT.paragraphs.slice(1).map(p => `<p class="bio" data-reveal="lines">${escape(p)}</p>`).join('\n')}
<p class="chapter-more" data-reveal="rise">${link(LINKS.resume, 'CV (PDF)')}${link('/contacts/', 'Contact')}</p>
${portraitFigure({ lazy: true })}`, { lead: ABOUT.paragraphs[0] })}
${QUOTES}
${instrumentChapter(experience.dial, experience.id, experience.name, '', {
    lead: `Now: ${series(current.map(x => `${x.title} at ${x.org}`))}.`,
    // The tag bubbles (workspace/tag-bubbles/bubbles.js) look for .experience > ol > li and put their sound switch
    // beside the section's h2, so the list is the section's own child and the section carries the class.
    className: 'experience',
    after: `<ol data-reveal="items">${EXPERIENCE.map(experienceRow).join('')}</ol>`,
  })}
${instrumentChapter(tools.dial, tools.id, tools.name, `<dl class="spec spec--tools" data-reveal="items">${buckets.map(b => `<div><dt>${escape(b.label)}</dt><dd>${b.items.map(escape).join(', ')}</dd></div>`).join('')}<div><dt>Languages spoken</dt><dd>${SKILLS.languages.map(escape).join(', ')}</dd></div></dl>`, {
    lead: `The tools I use, in ${word(buckets.length).toLowerCase()} groups: ${series(buckets.map(b => lower(b.label)))}.`,
  })}
${instrumentChapter(more.dial, more.id, more.name, indexList(ABOUT_MORE), { lead: 'My CV, how to reach me, the repositories I have starred and the agent skills I use.' })}`;
}

// ---- Research, on the instrument look (site/DESIGN.md) ----
// An opening with the hero illustration (the loupe on its image plates), a readout of the four chapters marked
// by the orrery, then 03.1 Experience, 03.2 Publication, 03.3 Where the methods show up and 03.4 Tools, each with
// a giant numeral and a lead paragraph; the footer's scene closes the page. Every fact comes from site/content.mjs.
// Research: which project each method shows up in. The names come from PROJECTS and link to their rows.
const METHODS = [['nexus-tensor-alpha', 'Forecasting models'], ['equalvoice', 'Measuring speech-recognition bias'], ['apex-analysis', 'Open stock-analysis tools']];
// Research's tools: these buckets of SKILLS, in this order.
const RESEARCH_TOOLS = ['AI & ML', 'Languages', 'Tooling'];
const RESEARCH_PART = PARTS.findIndex(p => p.id === 'research');
const chapterNo = n => dialOf('research', n);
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
<div class="plate-links">${p.page ? link(p.page, 'Follow-up study, poster and PDF') : ''}${link(p.href, `View on ${host}`)}${citeBlock(p)}</div>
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
  const entries = [
    ['experience', 'Experience', roles.map(x => x.org).join(', '), roles.map(x => `${x.title} · ${x.when}`).join('; ')],
    ['publications', paperTitle, first ? first.venue : 'None yet', first ? `${first.kind} · ${first.when}` : ''],
    ['methods', 'In projects', METHODS.map(([id]) => projectById(id).name).join(', '), 'Quant and AI evaluation'],
    ['tools', 'Tools', tools[0].items.slice(0, 3).join(', '), 'and the Research Stack'],
  ].map(([id, name, value, note], i) => ({ id, dial: chapterNo(i + 1), name, value, note }));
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
  return `${pageScale(entries.map(({ id, dial, name }) => ({ id, n: dial, name })))}
${opening({
    id: 'research-title',
    eyebrow: place('research', 'Machine learning'),
    title: 'Research',
    lede: 'Deep learning on brain imaging data at UNC PRIMES, a workshop poster on agents for quantitative research, and the projects where I test the ideas.',
    after: `<p class="interests" data-reveal="rise"><span>Interests</span> ${RESEARCH.interests.map(escape).join(' · ')}</p>`,
    art: SCENES.researchHero,
    // Its plates reach further into the upper left than the other pictures: it sits further off the edge (portfolio.css).
    modifier: 'opening--research',
  })}
${readout(entries, { variant: RESEARCH_PART })}
${chapter(1, 'experience', 'Experience', `<ol class="roles">${roles.map(roleEntry).join('')}</ol>`, { note: notes.experience, lead: leads.experience, numeral: roleYear || two(1) })}
${chapter(2, 'publications', paperTitle, `<ol class="plates">${PUBLICATIONS.map(plate).join('')}</ol>`, { note: notes.publications, lead: leads.publications })}
${chapter(3, 'methods', 'Where the methods show up', `<ul class="ledger" data-reveal="items">${METHODS.map(ledgerRow).join('')}</ul>
<p class="chapter-more" data-reveal="rise">${link('/projects/', 'All projects')}${link('/work/', 'All work')}</p>`, { note: notes.methods, lead: leads.methods })}
${chapter(4, 'tools', 'Tools', `<dl class="spec spec--tools" data-reveal="items">${tools.map(b => `<div><dt>${escape(b.label)}</dt><dd>${b.items.map(escape).join(', ')}</dd></div>`).join('')}</dl>
<p class="stack-link" data-reveal="rise"><a href="/github/stars/research/">Research Stack <span aria-hidden="true">→</span></a> The research tools I keep, in folders by workflow and field.</p>`, { note: notes.tools, lead: leads.tools })}`;
}

// ---- The Neon Rain page (/video/): its copy is workspace/video/page.mjs's; this is its instrument shell ----
// The film's intro becomes the opening, and its parts become chapters: 01 The film (the player and its details),
// 02 How it was made, 03 The hard part, 04 Credits, under a readout of the four. Video is part of Art, outside the
// seven sections' own pages, so its chapters are read plainly (01 to 04). Every word of the module's copy is kept
// (tests/look.test.mjs checks); a change to its structure fails the build here, not on the page.
function videoParts(html) {
  const take = (re, what) => {
    const m = re.exec(html);
    if (!m) throw new Error(`workspace/video/page.mjs: the Neon Rain page shell cannot find ${what}`);
    return m;
  };
  const pairs = dl => [...dl.matchAll(/<div><dt>([\s\S]*?)<\/dt><dd>([\s\S]*?)<\/dd><\/div>/g)].map(m => [m[1], m[2]]);
  const [, eyebrow, title, deck] = take(/<header class="film-intro">\s*<div>\s*<p class="eyebrow">([\s\S]*?)<\/p>\s*<h1>([^<]*)<\/h1>\s*<\/div>\s*<p class="film-deck">([^<]*)<\/p>\s*<\/header>/, 'its intro');
  const [player] = take(/<figure class="film-player[^"]*">[\s\S]*?<\/figure>/, 'the player');
  const [, specsLabel, specs] = take(/<dl class="film-specs" aria-label="([^"]*)">([\s\S]*?)<\/dl>/, 'the film details');
  const stories = [...html.matchAll(/<section class="film-story[^"]*" aria-labelledby="([\w-]+)">\s*<div>\s*<p class="eyebrow">([^<]*)<\/p>\s*<h2 id="\1">([^<]*)<\/h2>\s*<\/div>\s*<div class="film-copy">\s*<p class="project-lede">([^<]*)<\/p>([\s\S]*?)<\/div>\s*<\/section>/g)]
    .map(([, , kicker, heading, lead, rest]) => ({ kicker, heading, lead, rest: rest.trim() }));
  if (stories.length !== 2) throw new Error(`workspace/video/page.mjs: the Neon Rain page shell expects two parts, found ${stories.length}`);
  const [, credits] = take(/<dl class="film-credits">([\s\S]*?)<\/dl>/, 'the credits');
  const [, relatedLinks] = take(/<aside class="related"><p>More<\/p>([\s\S]*?)<\/aside>/, 'the closing links');
  return { eyebrow, title, deck, player, specsLabel, specs: pairs(specs), stories, credits: pairs(credits), relatedLinks };
}
// A part's copy on the instrument look: paragraphs come up line by line, the closing question is the chapter's coda,
// and the download is a link in the sans.
const videoCopy = rest => rest
  .replace(/<p>/g, '<p data-reveal="lines">')
  .replace(/<p class="film-question">/g, '<p class="chapter-coda" data-reveal="rise">')
  .replace(/<div class="actions">\s*([\s\S]*?)\s*<\/div>/g, '<p class="chapter-more" data-reveal="rise">$1</p>');
const specList = (pairs, label) => `<dl class="spec spec--tools" data-reveal="items"${label ? ` aria-label="${label}"` : ''}>${pairs.map(([dt, dd]) => `<div><dt>${dt}</dt><dd>${dd}</dd></div>`).join('')}</dl>`;
// One shell for both films: Neon Rain (/video/) and Sunflower (/video/sunflower/, workspace/video/sunflower.mjs).
function videoShell(page = videoPage, titleId = 'neon-rain-title', modifier = '') {
  const film = videoParts(page);
  const spec = Object.fromEntries(film.specs);
  const ids = ['film', 'making', 'continuity', 'credits'];
  const entries = [
    { id: 'film', name: 'The film', value: [spec.Length, spec.Size].filter(Boolean).join(' · '), note: spec.Frames || '' },
    ...film.stories.map((s, i) => ({ id: ids[i + 1], name: s.kicker, value: s.heading, note: '' })),
    { id: 'credits', name: 'Credits', value: film.credits.map(([dt]) => dt).join(' · '), note: '' },
  ].map((e, i) => ({ ...e, dial: two(i + 1) }));
  return `${pageScale(entries.map(e => ({ id: e.id, n: e.dial, name: e.name })))}
${opening({ id: titleId, eyebrow: film.eyebrow, title: film.title, lede: film.deck, art: SCENES.art, modifier })}
${readout(entries, { variant: PARTS.findIndex(p => p.id === 'art') })}
${instrumentChapter(entries[0].dial, 'film', 'The film', specList(film.specs, film.specsLabel), { after: `<div class="film-frame" data-reveal="rise">
${film.player}
</div>` })}
${film.stories.map((s, i) => instrumentChapter(entries[i + 1].dial, ids[i + 1], escape(s.heading), videoCopy(s.rest), { kicker: s.kicker, lead: s.lead })).join('\n')}
${instrumentChapter(entries[3].dial, 'credits', 'Credits', specList(film.credits))}
${related('More', film.relatedLinks)}`;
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
// 404: the opening says so (workspace/palette/notfound.js fills in the address that was asked for and, when one is
// close, the page the visitor probably meant), then the seven sections as a way back.
function lostPage() {
  return `${opening({
    id: 'notfound-title',
    eyebrow: '404',
    title: 'Page not found',
    lede: 'This page does not exist. It may have moved, or the link was wrong.',
    after: '<p class="lost" data-lost hidden>Nothing lives at <code data-lost-path></code>.<span data-lost-guess hidden> Did you mean <a data-lost-link href="/"></a>?</span></p>',
    art: SCENES.lost,
  })}
${instrumentChapter('01', 'lost', 'Where things are', indexList(indexGroup('Sections').map(item => [item.href, item.title, `${item.hint}.`])), { lead: `The ${word(PARTS.length).toLowerCase()} sections of the site, and what is in each.` })}
${related('Or', `${link('/colophon/#everything', 'Everything on this site')}${link('/work/', 'All work')}${link('/', 'Homepage')}`)}`;
}

export function pages(entries = POSTS) {
  const posts = checkPosts(entries);
  return new Map([
    ['skills/index.html',frame('/skills/','Skills','AI agent skills Richard Zhu uses, with links to their source. His own skills will be added here.',skillsPage,{ stylesheet: '/skills/style.css', ...instrument('page') })],
    ['video/index.html',frame('/video/','Neon Rain — Video','Neon Rain: a ten-second noir clip by Richard Zhu, made from GPT Image stills and 3D-guided motion instead of a text-to-video model.',videoShell(),{ image: '/video/assets/neon-rain-poster.jpg', stylesheet: '/video/style.css', ...instrument('page') })],
    ['video/sunflower/index.html',frame('/video/sunflower/','Sunflower — Video','Sunflower: a 51-second vertical music edit by Richard Zhu, made entirely in code with Blender and three.js, about a masked hero swinging across a city at night.',videoShell(sunflowerPage, 'sunflower-title', 'opening--compact'),{ image: '/video/assets/sunflower-card.jpg', stylesheet: '/video/style.css', ...instrument('page') })],
    ['art/index.html',frame('/art/','Art','Art by Richard Zhu: Richard, All the Way Down, a picture that zooms in for ever; Dark Horses, a Chinese ink landscape animated in code; What the Fox Learned, reinforcement learning drawn as a galaxy; Sunflower, a music edit made in code; Neon Rain, a ten-second AI-made noir film; a living portrait of him drawn in code; and ten small pixel Claudes.',artPage(),{ image: '/video/assets/neon-rain-poster.jpg', stylesheet: ['/portrait/portrait.css', CLAUDES_ASSETS.stylesheet, MIND_ASSETS.stylesheet], script: ['/portrait/about.js', CLAUDES_ASSETS.script, MIND_ASSETS.script], ...instrument('art') })],
    ['blog/index.html',frame('/blog/','Blog','Richard Zhu’s blog: notes on what he is building and learning.',blogIndex(posts),{ stylesheet: '/blog/style.css', ...instrument('blog') })],
    ...posts.map(p => [`${postPath(p).slice(1)}index.html`, frame(postPath(p), p.title, p.summary, blogPost(p), { stylesheet: '/blog/style.css', ...(p.locked ? { script: '/blog/unlock.js' } : {}), type: 'article', ...instrument('blog') })]),
    ['colophon/index.html',frame('/colophon/','Colophon',COLOPHON_DESCRIPTION,colophonPage(),{ stylesheet: '/colophon/style.css', ...instrument('page') })],
    // Unlisted, on the older look, exactly as it was (AGENTS.md).
    ['choices/index.html',frame('/choices/','Choices','A personal map of possible next steps.',choicesPage,{ stylesheet: '/choices/style.css', script: '/choices/tree.js', bodyClass: 'choices-page', robots: 'noindex, nofollow', referrer: 'no-referrer' })],
    ['work/index.html',frame('/work/','Work',`${WORK_COUNTS.total} projects by Richard Zhu: a quant research system, an accent-bias benchmark for speech recognition, a stock analysis app, and ${WORK_COUNTS.site.toLowerCase()} things that live on this site.`,workPage(),{ stylesheet: '/work/style.css', ...instrument('page') })],
    ['projects/index.html',frame('/projects/','Projects','Projects by Richard Zhu: Nexus Tensor Alpha, a quant research system; EqualVoice, an accent-bias benchmark for speech recognition; and Apex Analysis, an open-source stock analysis app.',projectsPage(),{ ...instrument('projects') })],
    ['fun/index.html',frame('/fun/','Fun','Browser toys by Richard Zhu: Thirty-Second Fox, Paper Piano, Gym and Domain Expansion. Webcam hand and pose tracking that runs locally.',funPage(),{ ...SPOTIFY_ASSETS, ...instrument('fun') })],
    ['about/index.html',frame('/about/','About','About Richard Zhu, a high school senior working on computer science, economics and machine learning research.',aboutPage(),{ stylesheet: ['/portrait/portrait.css', BUBBLES.stylesheet], script: ['/portrait/about.js', BUBBLES.script], head: jsonLd(PERSON), ...instrument('about') })],
    ['research/index.html',frame('/research/','Research','Richard Zhu’s machine learning research at UNC PRIMES, his NeurIPS 2026 Agenthon workshop poster, and related projects.',researchPage(),{ ...instrument('research') })],
    ['research/qbench/index.html',frame(PAPER_PATH,PAPER_TITLE,PAPER_DESCRIPTION,paperPage({ pdfBytes: pdfBytes() }),{ type: 'article', head: PAPER_HEAD, stylesheet: `${PAPER_PATH}style.css`, ...instrument('page') })],
    ['404.html',frame('/404.html','Page not found','This page could not be found.',lostPage(),{ script: '/palette/notfound.js', ...instrument('page') })],
  ]);
}
