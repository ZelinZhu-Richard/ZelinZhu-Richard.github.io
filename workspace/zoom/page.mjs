// /art/zoom/: "Richard, All the Way Down", the infinitely zooming picture (site/DESIGN.md "The zooming picture"). A full-window piece on its own
// page: a canvas the viewer (viewer.js, which imports geometry.js) draws into, under a minimal bar that keeps the site's
// identity (the name home, Back to Art, About this piece, and the "Switch to static page" link every public page has).
// Its own stylesheet (zoom.css) carries the instrument look's tokens; it loads none of the look's chrome, no sky, no
// motion, no sharks (tools/build.mjs writes it after the sharks' pass) and nothing from another host.
//
// Without JavaScript it is a plain page: the title, the line, About as a <details>, and the eight scenes one under the
// other with their alt text (<noscript>, so a visitor with JavaScript never downloads them twice). Where the viewer
// cannot run (no modules, a failed load, an error) the same gallery is put in from the <noscript> (FALLBACK, viewer.js).
//
// site/pages.mjs imports this module for the Art page's chapter, so this module must not import site/pages.mjs:
// site/instrument.mjs is a leaf and safe.
import { escape } from '../../site/instrument.mjs';

const SITE = 'https://zelinzhu-richard.github.io';
export const ZOOM_PATH = '/art/zoom/';
export const ZOOM_TITLE = 'Richard, All the Way Down';
export const ZOOM_LINE = 'Eight scenes in a loop. Each one opens into the next. Find the polar bear hidden in each.';
export const ZOOM_CREDIT = 'Scenes generated with an image model from my own design and references; assembled and animated by hand in code.';
export const ZOOM_DESCRIPTION = 'Richard, All the Way Down: a picture that zooms in for ever, by Richard Zhu. Eight scenes in a loop, each one opening into the next, with a polar bear hidden in each.';
export const STYLESHEET = '/art/zoom/zoom.css';
export const SCRIPT = '/art/zoom/viewer.js';
/** The scenes' frame, and where their files are served (build.mjs copies workspace/zoom/scenes/ there). */
export const FRAME = Object.freeze({ width: 1536, height: 1024 });
export const SCENE_URL = '/art/zoom/scenes/';
/** The Art page's still: the first scene, linking here. */
export const ZOOM_STILL = Object.freeze({
  src: `${SCENE_URL}scene-1.webp`,
  width: FRAME.width,
  height: FRAME.height,
  alt: 'The first scene of Richard, All the Way Down: a family selfie in the snow under the northern lights.',
});
// The way to the static page, exactly as every page of the look writes it (STATIC_SWITCH in site/pages.mjs; the test
// compares the two).
export const STATIC_LINK = '<a class="corner-link" href="/static/">Switch to static page</a>';
/** How to drive it, said once in About. */
export const CONTROLS_HELP = Object.freeze([
  'Scroll, or drag up and down, to zoom in and out. Pinch on a touch screen.',
  'Drag sideways to look round the edges the window crops; the left and right arrow keys, and Shift with up and down, do the same.',
  'Space or K pauses and plays. The up and down arrow keys, or the + and − keys, nudge the zoom; the − and + buttons set the speed.',
  '1 to 8 jump to a scene. Home goes back to the first.',
  'Click or tap a polar bear to count it. The bears you find are kept in this browser.',
  'With a keyboard, pause with K: while a bear is on screen, Tab reaches it, just after the links at the top.',
  'If your device asks for less motion, the piece holds still and Previous scene and Next scene step through it.',
]);
/** The switch for the single-key shortcuts (WCAG 2.1.4), shown by viewer.js; on unless the visitor turned it off. */
export const KEYS_LABEL = 'Single-key shortcuts (K, 1 to 8, + and −)';

// The one inline script, in the head: the class the stylesheet keys the live view on, set only where modules run (the
// viewer is one). If the page has loaded and the viewer has not started (it failed to load, or stopped on an error
// before it could), the plain gallery is put in from the <noscript>, whose content is text when scripting is on.
export const FALLBACK = "(function(d){if(!('noModule'in HTMLScriptElement.prototype))return;d.classList.add('js');addEventListener('load',function(){if(d.classList.contains('zoom-live')||document.querySelector('.zoom-gallery'))return;d.classList.remove('js');var s=document.querySelector('main noscript');if(s)s.insertAdjacentHTML('afterend',s.textContent)})})(document.documentElement)";

// The data the viewer reads, inline (no request of its own): what it draws and where the doors and bears are.
// "<" is escaped so the JSON can never close its script element.
const sceneData = data => JSON.stringify({
  width: data.width,
  height: data.height,
  scenes: data.scenes.map(({ id, key, title, stamp, src, alt, door, bear, detail }) => ({ id, key, title, stamp, src, alt, door, bear, detail: detail || null })),
}).replace(/</g, '\\u003c');

// A Chinese place stamp is marked as Chinese for screen readers; "Chapel Hill" is English.
const stampLang = stamp => (/[㐀-鿿]/.test(stamp) ? ' lang="zh-Hans"' : '');

// One scene of the gallery shown without JavaScript.
const galleryFigure = (scene, i) => `<figure class="zoom-scene">
<img src="${escape(scene.src)}" alt="${escape(scene.alt)}" width="${FRAME.width}" height="${FRAME.height}"${i ? ' loading="lazy"' : ''} decoding="async">
<figcaption>${i + 1}. ${escape(scene.title)} <span${stampLang(scene.stamp)}>${escape(scene.stamp)}</span></figcaption>
</figure>`;

// About: the title and the line, how to drive it, the switch for the single-key shortcuts, the eight scenes in words
// (with JavaScript the picture shows one at a time; without it the gallery below has them), and the credit. Its panel
// scrolls on a short window, so it takes the keyboard's focus too.
const aboutPanel = scenes => `<details class="zoom-about" id="about">
<summary>About this piece</summary>
<div class="zoom-about-panel" role="region" aria-labelledby="about-title" tabindex="0">
<h2 id="about-title">${escape(ZOOM_TITLE)}</h2>
<p>${escape(ZOOM_LINE)}</p>
<h3>How to control it</h3>
<ul>${CONTROLS_HELP.map(line => `<li>${escape(line)}</li>`).join('')}</ul>
<p class="zoom-keys" data-keys hidden><label><input type="checkbox" checked> ${escape(KEYS_LABEL)}</label></p>
<div class="zoom-about-scenes">
<h3>The scenes</h3>
<ol>${scenes.map(scene => `<li><strong>${escape(scene.title)}</strong>${scene.stamp !== scene.title ? ` <span${stampLang(scene.stamp)}>${escape(scene.stamp)}</span>` : ''}. ${escape(scene.alt)}</li>`).join('')}</ol>
</div>
<p class="zoom-credit">${escape(ZOOM_CREDIT)}</p>
</div>
</details>`;

// The prize for finding all eight bears: a small polar bear, sitting and waving, in one plain line (drawn for this
// page). Its raised arm swings twice when it appears, except under reduced motion (zoom.css).
export const BEAR_GLYPH = `<svg class="zoom-wave" data-wave viewBox="0 0 40 32" width="40" height="32" aria-hidden="true" focusable="false" hidden>
<g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
<path d="M15.8 5.8a2.2 2.2 0 0 1 2.2-1.45M22 4.35a2.2 2.2 0 0 1 2.2 1.45"/>
<circle cx="20" cy="10" r="6"/>
<path d="M14.6 13.6C11 17.5 10.8 26.5 14.5 29H25.5C29.2 26.5 29 17.5 25.4 13.6"/>
<path d="M14.8 19.5c-1 2.6-.4 4.6 1.6 5"/>
<g class="zoom-wave-arm"><path d="M25.6 18.5c2.8-1.6 4.6-4.6 4.9-8.6"/><circle cx="30.6" cy="8.2" r="1.7"/></g>
</g>
<g fill="currentColor"><circle cx="17.8" cy="9.4" r=".8"/><circle cx="22.2" cy="9.4" r=".8"/><circle cx="20" cy="11.8" r=".9"/></g>
</svg>`;

// The live view's parts, hidden until viewer.js starts (so without JavaScript none of them shows).
// The bear's button comes first, so the keyboard reaches it just after the bar's links; the canvas takes the focus too,
// for the keys. The status line (visually hidden) tells a screen reader where a jump went and when a bear is in view.
const stage = scenes => `<div class="zoom-stage" data-zoom hidden>
<button type="button" class="zoom-bear" data-bear hidden></button>
<canvas class="zoom-canvas" role="img" tabindex="0" aria-label="${escape(`${ZOOM_TITLE}. ${scenes[0].title}: ${scenes[0].alt}`)}"></canvas>
<p class="zoom-status" data-status role="status"></p>
<p class="zoom-count" aria-live="polite"><span data-count>Bears 0 / ${scenes.length}</span>${BEAR_GLYPH} <button type="button" class="zoom-reset" data-reset aria-label="Reset the bears found" hidden>Reset</button></p>
<div class="zoom-dock">
<p class="zoom-loading" data-loading hidden><span data-loading-text>Loading</span> <button type="button" data-retry hidden>Try again</button></p>
<ol class="zoom-stamps" aria-label="Places, marked once visited">${scenes.map(scene => `<li><span class="zoom-stamp" data-stamp="${scene.id}" data-title="${escape(scene.title)}" role="img" aria-label="${escape(`${scene.title}: not visited yet`)}"><span${stampLang(scene.stamp)}>${escape(scene.stamp)}</span></span></li>`).join('')}</ol>
<div class="zoom-controls" data-controls role="group" aria-label="Playback">
<button type="button" data-prev hidden>Previous scene</button>
<button type="button" data-play>Pause</button>
<button type="button" data-next hidden>Next scene</button>
<button type="button" data-direction>Back out</button>
<span class="zoom-speed" role="group" aria-label="Speed"><button type="button" data-slower aria-label="Slower">−</button><span class="zoom-speed-value" data-speed aria-live="polite">Normal</span><button type="button" data-faster aria-label="Faster">+</button></span>
<button type="button" data-fullscreen hidden>Fullscreen</button>
</div>
</div>
</div>`;

/**
 * The whole page, as shipped (build.mjs writes it to dist/art/zoom/index.html; workspace/og points og:image at its
 * card). data: scenes.json, already checked (build.mjs checkScenes()).
 */
export function zoomPage(data) {
  const scenes = data.scenes;
  const title = `${ZOOM_TITLE} — Richard Zhu`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="dark">
<title>${escape(title)}</title>
<meta name="description" content="${escape(ZOOM_DESCRIPTION)}">
<link rel="canonical" href="${SITE}${ZOOM_PATH}">
<meta property="og:title" content="${escape(title)}">
<meta property="og:description" content="${escape(ZOOM_DESCRIPTION)}">
<meta property="og:image" content="${SITE}/richard.jpg">
<meta property="og:url" content="${SITE}${ZOOM_PATH}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Richard Zhu">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#0c0b19">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<script>${FALLBACK}</script>
<link rel="stylesheet" href="${STYLESHEET}">
<script type="module" src="${SCRIPT}"></script>
</head>
<body>
<header class="zoom-bar">
<nav class="zoom-nav" aria-label="Site">
<a class="zoom-home" href="/">Richard Zhu</a>
<a href="/art/">Back to Art</a>
</nav>
${aboutPanel(scenes)}
${STATIC_LINK}
</header>
<main id="main" class="zoom-main">
<div class="zoom-intro" data-intro>
<h1>${escape(ZOOM_TITLE)}</h1>
<p>${escape(ZOOM_LINE)}</p>
</div>
${stage(scenes)}
<noscript>
<section class="zoom-gallery" aria-label="The eight scenes">
${scenes.map(galleryFigure).join('\n')}
</section>
</noscript>
</main>
<script type="application/json" id="zoom-data">${sceneData(data)}</script>
</body>
</html>
`;
}
