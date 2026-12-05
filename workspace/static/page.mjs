// /static/: the whole site on one plain page (README.md). The name, three short paragraphs, the seven sections, the
// ways to reach me and the way back, in one narrow column over a full-bleed painting. Two paintings take turns: each
// load shows the one the last load did not (pickScene() below, run by a few lines inline in the head, before the first
// paint). The HTML ships with Shanghai, so the page is whole without JavaScript.
//
// The painting draws itself and then lives (life.js, README.md "The drawing and the life"): the head decides, before
// the first paint, whether the drawing plays (lifeMode() below); life.js, one deferred module, does the rest on a canvas
// over the picture, and two small buttons beside the caption replay it or hold it still.
//
// Light on purpose: one HTML file, one stylesheet (/static/static.css), the inline switch and life.js. No web font,
// nothing from another host, no sky, no sharks (tools/build.mjs writes this page after the sharks' pass;
// tools/verify.mjs and tests/static.test.mjs hold it to all of this).
import { LINKS } from '../../site/content.mjs';
import { escape } from '../../site/instrument.mjs';
import { PARTS } from '../stones/parts.mjs';

const SITE = 'https://zelinzhu-richard.github.io';
export const STATIC_PATH = '/static/';
export const STYLESHEET = '/static/static.css';

// The paintings (the asset contract with the painters, workspace/static/tools/; build.mjs checks every file): a 2400 x
// 1500 file for wide windows and a 1080 x 1920 one for phones and other tall windows (under 700px wide, or no wider
// than 4:5, such as a tablet held upright: the wide file there would be cropped to its right 40%, the towers behind
// the words). The choice is by shape; the type keeps static.css's 700px step. WIDE is exactly the other windows (a
// media query list cannot be negated as a whole). The first scene is the default, the one the HTML ships with. alt
// says what the painting shows, its animals and boats included (life.js draws them; its canvas is hidden from
// assistive technology); caption names it in plain words, small, in a corner.
export const PHONE = '(max-width: 699px), (max-aspect-ratio: 4/5)';
export const WIDE = '(min-width: 700px) and (min-aspect-ratio: 4001/5000)';
export const STATIC_SCENES = Object.freeze([
  Object.freeze({
    key: 'shanghai',
    caption: 'Shanghai, the Bund',
    alt: 'A painting of Shanghai at night across the Huangpu river: the Oriental Pearl Tower and the Lujiazui towers on the far bank, one with a rising price chart on its face, the old stone buildings of the Bund with a clock tower and a domed bank on the near bank, and their lights on the water, where small boats pass and river porpoises surface. Now and then a green and gold Chinese dragon glides between the towers and circles the Pearl Tower, and soft fireworks bloom over them. People stroll along the promenade past a bronze bull and a skewer stall, sky lanterns rise, and a cat sits on its wall.',
  }),
  Object.freeze({
    key: 'aurora',
    caption: 'Northern lights',
    alt: 'A painting of the northern lights over arctic sea ice, where a polar bear and her two cubs walk along a strip of open water, leaving footprints, and a seal now and then looks out of it. An arctic fox hunts along a far ridge, a snowy owl glides past, reindeer cross the distant ice, a whale lifts its tail, and a log cabin glows on the far shore; once in a while the aurora curls into the shape of a dragon.',
  }),
]);
export const SCENE_KEYS = Object.freeze(STATIC_SCENES.map(s => s.key));
export const DEFAULT_SCENE = SCENE_KEYS[0];
export const artFiles = key => ({
  desktop: { src: `/static/art/${key}-desktop.webp`, width: 2400, height: 1500 },
  phone: { src: `/static/art/${key}-phone.webp`, width: 1080, height: 1920 },
});
// Where the last painting shown is kept (this browser only).
export const STORAGE_KEY = 'static-scene';
// The life (life.js): its script, where a visitor's "Still picture" or "Play animation" is kept, and how long the head
// waits, with the painting held back, for life.js to start the drawing before it shows the still painting instead.
export const LIFE_SCRIPT = '/static/life.js';
export const LIFE_STORE = 'static-life';
export const LIFE_WAIT = 6000;

/**
 * The painting for this load: the other one than last time; on a first visit (nothing kept, or a key this page does
 * not know) one at random. Pure, and written so its source runs as it is in the head's inline script (no closure,
 * no import), which is how the page and node:test run the same code. random: a function returning [0, 1).
 */
export function pickScene(last, random) {
  var keys = ['shanghai', 'aurora'];
  var at = keys.indexOf(last);
  if (at >= 0) return keys[(at + 1) % keys.length];
  var r = typeof random === 'function' ? random() : Math.random();
  return keys[Math.min(keys.length - 1, Math.floor(r * keys.length))];
}

/**
 * What this load does (the head's inline script runs this source as it is, like pickScene): 'opening' (the drawing,
 * then the life), 'live' (the life without the drawing) or 'still' (the finished painting with its animals at rest).
 * stored: the visitor's choice ('still' or 'play', or nothing); reduced: prefers-reduced-motion. A visitor who asks
 * for less motion gets the still painting, and if they choose "Play animation", the life without the drawing.
 */
export function lifeMode(stored, reduced) {
  if (stored === 'still') return 'still';
  if (stored === 'play') return reduced ? 'live' : 'opening';
  return reduced ? 'still' : 'opening';
}

// The switch, inline in the head so it runs before the first paint: read the last key (this tab's own, kept in
// history.state, so a reload switches even where storage is blocked; else this browser's, in localStorage; every
// access is guarded), pick the other, keep it in both, set html[data-scene] (static.css shows that painting and its
// caption only) and preload the chosen file for the window's shape, so the painting does not wait for layout. The
// default painting is live markup; any other waits in a <template> (inert: nothing in it is fetched) and is added
// when the document is parsed. So without JavaScript only the default is downloaded, and with it only the chosen one
// (the default, display:none and lazy, is never fetched). Then the life: lifeMode() sets html[data-life]. For the
// drawing ('opening') static.css holds the painting back behind its ground until life.js takes over; if that has not
// happened within LIFE_WAIT, the head gives up ('late') and the painting shows as it is. A browser without modules
// never runs life.js, so it is never asked to wait.
export const switchScript = () => `<script>(function(d,h){var k=${JSON.stringify(STORAGE_KEY)},l=null,s,m=null,r=!1,v;try{l=history.state&&history.state.scene}catch(e){}if(!l)try{l=localStorage.getItem(k)}catch(e){}s=(${String(pickScene).replace(/\n\s*/g, '')})(l);try{localStorage.setItem(k,s)}catch(e){}try{history.replaceState({scene:s},'')}catch(e){}h.setAttribute('data-scene',s);[['desktop',${JSON.stringify(WIDE)}],['phone',${JSON.stringify(PHONE)}]].forEach(function(f){var p=d.createElement('link'),u='/static/art/'+s+'-'+f[0]+'.webp';p.rel='preload';p.as='image';p.href=u;p.media=f[1];d.head.appendChild(p)});if(s!==${JSON.stringify(DEFAULT_SCENE)})d.addEventListener('DOMContentLoaded',function(){var t=d.getElementById('scene-'+s);if(t)d.body.appendChild(t.content.cloneNode(true))});try{m=localStorage.getItem(${JSON.stringify(LIFE_STORE)})}catch(e){}try{r=matchMedia('(prefers-reduced-motion: reduce)').matches}catch(e){}v=(${String(lifeMode).replace(/\n\s*/g, '')})(m,r);if(v==='opening'&&!('noModule'in d.createElement('script')))v='live';h.setAttribute('data-life',v);if(v==='opening')setTimeout(function(){if(h.getAttribute('data-life')==='opening')h.setAttribute('data-life','late')},${LIFE_WAIT})})(document,document.documentElement)</script>`;

// The words. Every sentence is the site's own (README.md lists each one and where it comes from): site/content.mjs,
// the About page's lede and the footer's invitation in site/pages.mjs. ZeroMind is named only in the About page's own
// sentence (ABOUT.paragraphs[0], word for word) and described only by its one sentence (its Experience row); Al9ha is
// in the past tense. A link is { href, text }, set in bold.
export const PARAGRAPHS = Object.freeze([
  ['I’m a high school senior. I work on computer science and economics, and do ', { href: '/research/', text: 'machine learning research' }, ' at UNC PRIMES, where I build and train deep learning models on brain imaging data.'],
  ['Most of my time goes into AI: machine learning research, my startup ZeroMind, and small experiments that end up on this site. ZeroMind is one agent that runs on every frontier model, keeps a single memory of your whole life, and gets better at it every week. I am also the lead developer of ', { href: '/projects/#apex-analysis', text: 'Apex Analysis' }, ', an open-source stock analysis app.'],
  ['I built ', { href: '/projects/#nexus-tensor-alpha', text: 'Al9ha' }, ', a quant research system. It only ever paper traded. Away from the keyboard I ski, and I will stand in the snow at 3am to see the northern lights. Questions, or want to build something? ', { href: `mailto:${LINKS.email}`, text: 'Email me' }, '.'],
]);
// The seven sections, in the menu's order, in lower case; then the ways to reach me, as plain words.
export const SECTION_LINKS = Object.freeze(PARTS.map(p => Object.freeze({ href: p.href, text: p.title.toLowerCase() })));
export const CONTACT_LINKS = Object.freeze([
  { href: `mailto:${LINKS.email}`, text: 'email' },
  { href: LINKS.github, text: 'GitHub' },
  { href: LINKS.linkedin, text: 'LinkedIn' },
  { href: LINKS.x, text: 'X' },
]);
export const FULL_SITE = Object.freeze({ href: '/', text: 'Switch to full site' });
// The life's two buttons (life.js shows them once it runs, and names the second by what it would do).
export const LIFE_BUTTONS = Object.freeze([
  Object.freeze({ action: 'replay', text: 'Replay drawing' }),
  Object.freeze({ action: 'toggle', text: 'Still picture' }),
]);

export const TITLE = 'Richard Zhu';
export const DESCRIPTION = 'Richard Zhu on one plain page: a high school senior working on computer science, economics and machine learning research.';

const anchor = ({ href, text }) => `<a href="${escape(href)}">${escape(text)}</a>`;
const paragraph = parts => `<p>${parts.map(part => (typeof part === 'string' ? escape(part) : anchor(part))).join('')}</p>`;
const row = links => `<ul>${links.map(link => `<li>${anchor(link)}</li>`).join('')}</ul>`;

// One painting: the phone file for tall windows (PHONE), the wide one for the rest; both sizes declared (no layout
// shift). The default scene is live markup, lazy, so when static.css hides it (display:none) it is never fetched; every
// other scene is a <template> the head's switch adds when it is chosen (template content is inert: never fetched).
// The canvas over it is life.js's; until life.js shows it (and without JavaScript) it is not displayed.
const scenePicture = ({ key, alt }) => {
  const { desktop, phone } = artFiles(key);
  const figure = `<figure class="scene scene--${key}">
<picture>
<source media="${PHONE}" srcset="${phone.src}" width="${phone.width}" height="${phone.height}">
<img src="${desktop.src}" alt="${escape(alt)}" width="${desktop.width}" height="${desktop.height}" loading="lazy" decoding="async" fetchpriority="high">
</picture>
<canvas aria-hidden="true"></canvas>
</figure>`;
  return key === DEFAULT_SCENE ? figure : `<template id="scene-${key}">${figure}</template>`;
};

/** The whole page, as shipped (tools/build.mjs writes it to dist/static/index.html; workspace/og points og:image at its card). */
export function staticPage() {
  return `<!doctype html>
<html lang="en" data-scene="${DEFAULT_SCENE}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<title>${escape(TITLE)}</title>
<meta name="description" content="${escape(DESCRIPTION)}">
<link rel="canonical" href="${SITE}${STATIC_PATH}">
<meta property="og:title" content="${escape(TITLE)}">
<meta property="og:description" content="${escape(DESCRIPTION)}">
<meta property="og:image" content="${SITE}/richard.jpg">
<meta property="og:url" content="${SITE}${STATIC_PATH}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Richard Zhu">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#0c0b19">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
${switchScript()}
<link rel="stylesheet" href="${STYLESHEET}">
<script type="module" src="${LIFE_SCRIPT}"></script>
</head>
<body>
<main>
<h1>${escape(TITLE)}</h1>
${PARAGRAPHS.map(paragraph).join('\n')}
<nav class="row" aria-label="Sections">${row(SECTION_LINKS)}</nav>
<nav class="row" aria-label="Contact">${row(CONTACT_LINKS)}</nav>
<p class="switch">${anchor(FULL_SITE)}</p>
<div class="corner"><p class="life-controls">${LIFE_BUTTONS.map(({ action, text }) => `<button type="button" data-do="${action}">${text}</button>`).join('')}</p><p class="caption" aria-hidden="true">${STATIC_SCENES.map(({ key, caption }) => `<span class="caption--${key}">${escape(caption)}</span>`).join('')}</p></div>
</main>
${STATIC_SCENES.map(scenePicture).join('\n')}
</body>
</html>
`;
}
