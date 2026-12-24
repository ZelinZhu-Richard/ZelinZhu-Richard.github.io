// 乾坤未定，你我皆是黑马: the ink film's page (/art/heima/) and the pieces of the homepage's opening.
//
// The page is a full-window piece like /art/zoom/: a bar that keeps the site's identity, and the painting. Without
// JavaScript or WebGL2 it shows the finished painting as a picture. The homepage's opening is added to the built
// index.html by build.mjs, outside the Nuxt root, so workspace/home/ knows nothing about it.
//
// site/pages.mjs imports this module for the Art page's chapter, so it must not import site/pages.mjs.
import { escape } from '../../site/instrument.mjs';

const SITE = 'https://zelinzhu-richard.github.io';
export const HEIMA_PATH = '/art/heima/';
export const HEIMA_TITLE = 'Dark Horses';
export const HEIMA_SAYING = '乾坤未定，你我皆是黑马';
export const HEIMA_LINE = 'Nothing is settled yet. You and I are all dark horses.';
export const HEIMA_CREDIT = 'Painted and animated in code: every mountain, horse and brush stroke is drawn by scripts I keep with the site. No image model and no outside pictures.';
export const HEIMA_DESCRIPTION = 'Dark Horses: a twelve-second ink landscape by Richard Zhu on the saying 乾坤未定，你我皆是黑马. One black horse breaks out of the mountains, and the mountains turn into a herd behind him.';
export const HEIMA_STILL = Object.freeze({
  src: `${HEIMA_PATH}still.webp`,
  width: 1536,
  height: 864,
  alt: 'An ink painting on warm paper: a black horse with a small silver necklace gallops ahead of a herd that fades into mist, under pale mountains. Two columns of brush calligraphy and a red seal are at the upper right.',
});
export const HEIMA_STORY = Object.freeze([
  'Heaven and earth start as one swirl of ink. The clear part rises, the heavy part sinks, and mountains bleed out of it, still wet enough to sway: 乾坤未定, nothing is settled yet.',
  'One black horse breaks out of the rock. He wears my necklace. Then the ranges run, and they turn out to be horses too: 你我皆是黑马, you and I are all dark horses.',
  'At the end his ink floods the paper and becomes the night sky of my homepage. The light on his necklace crosses it and becomes the spark my homepage opens on.',
]);

const wordsZh = `<span lang="zh-Hans">${HEIMA_SAYING}</span>`;
const zh = text => escape(text).replace(/[㐀-鿿][㐀-鿿，]*/g, m => `<span lang="zh-Hans">${m}</span>`);

// ---- The homepage's opening ------------------------------------------------------------------------------------------
/**
 * Decides, before anything is painted, whether the opening plays: on the first homepage load of a browser session, unless
 * the visitor asks for less motion or less data, follows a link to a place on the page, comes back with the Back button, or
 * uses one of the scene's own URL switches. ?intro=1 plays it again and ?intro=0 leaves it out. If the script behind it
 * does not start, the paper goes away on its own.
 */
export const INTRO_GATE = `(function(d,s){try{var q=new URLSearchParams(location.search),v=q.get('intro'),k='heima-seen',n=performance.getEntriesByType('navigation')[0];if(v!=='1'){if(v==='0'||location.hash||s.getItem(k)||(n&&n.type==='back_forward')||matchMedia('(prefers-reduced-motion: reduce)').matches||(navigator.connection||{}).saveData||['at','nomotion','webgl','still'].some(function(x){return q.has(x)}))return}s.setItem(k,'1');if(!window.WebGL2RenderingContext)return;d.dataset.heima='on';var off=function(){if(d.dataset.heima==='on')delete d.dataset.heima};import('${HEIMA_PATH}intro.js').catch(off);setTimeout(off,6000)}catch(e){}})(document.documentElement,window.sessionStorage)`;
export const INTRO_HEAD = `<link rel="stylesheet" href="${HEIMA_PATH}intro.css">\n<script id="heima-gate">${INTRO_GATE}</script>\n`;
export const INTRO_BODY = `<div id="heima" role="region" aria-label="Opening animation"><canvas aria-hidden="true"></canvas><p class="heima-line"><span class="heima-zh">${wordsZh}. </span>${escape(HEIMA_LINE)}</p><button type="button" class="heima-skip">Skip</button></div>\n`;

/** Adds the opening to the homepage once: its gate in the head, its layer first in the body, before the Nuxt root. */
export function withIntro(html) {
  if (html.includes('id="heima-gate"')) return html;
  const head = html.search(/<\/head\s*>/i);
  const body = /<body[^>]*>/i.exec(html);
  if (head < 0 || !body || body.index < head) throw new Error('heima: the homepage has no </head> before its <body>');
  const at = body.index + body[0].length;
  if (html.indexOf('id="__home"') < at) throw new Error('heima: the opening must come before the homepage\'s root');
  return html.slice(0, head) + INTRO_HEAD + html.slice(head, at) + INTRO_BODY + html.slice(at);
}

// ---- The Art page's own page --------------------------------------------------------------------------------------------
export const STATIC_LINK = '<a class="corner-link" href="/static/">Switch to static page</a>';
const GATE = "if('noModule'in HTMLScriptElement.prototype&&window.WebGL2RenderingContext)document.documentElement.classList.add('js')";

export function heimaPage() {
  const title = `${HEIMA_TITLE} — Richard Zhu`;
  const image = `${SITE}/richard.jpg`;                 // workspace/og points this at the page's card
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="dark">
<title>${escape(title)}</title>
<meta name="description" content="${escape(HEIMA_DESCRIPTION)}">
<link rel="canonical" href="${SITE}${HEIMA_PATH}">
<meta property="og:type" content="website">
<meta property="og:title" content="${escape(title)}">
<meta property="og:description" content="${escape(HEIMA_DESCRIPTION)}">
<meta property="og:url" content="${SITE}${HEIMA_PATH}">
<meta property="og:image" content="${image}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${image}">
<meta name="theme-color" content="#0c0b19">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<script>${GATE}</script>
<link rel="stylesheet" href="${HEIMA_PATH}page.css">
<script type="module" src="${HEIMA_PATH}page.js"></script>
</head>
<body>
<header class="bar">
<nav class="bar-nav" aria-label="Site"><a class="bar-home" href="/">Richard Zhu</a> <a href="/art/">Back to Art</a></nav>
<details class="about" id="about">
<summary>About this piece</summary>
<div class="about-panel" role="region" aria-labelledby="about-title" tabindex="0">
<h2 id="about-title">${escape(HEIMA_TITLE)} ${wordsZh}</h2>
${HEIMA_STORY.map(line => `<p>${zh(line)}</p>`).join('\n')}
<p class="about-credit">${escape(HEIMA_CREDIT)}</p>
</div>
</details>
<div class="controls" role="group" aria-label="Playback"><button type="button" data-play>Pause</button><button type="button" data-replay>Replay</button></div>
${STATIC_LINK}
</header>
<main id="main">
<h1 class="sr">${escape(HEIMA_TITLE)}: ${wordsZh}</h1>
<div class="stage" data-heima hidden>
<canvas role="img" aria-label="${escape(HEIMA_STILL.alt)}"></canvas>
<p class="heima-line">${escape(HEIMA_LINE)}</p>
</div>
<figure class="still"><img src="${HEIMA_STILL.src}" alt="${escape(HEIMA_STILL.alt)}" width="${HEIMA_STILL.width}" height="${HEIMA_STILL.height}" loading="lazy" decoding="async"><figcaption>${wordsZh}. ${escape(HEIMA_LINE)}</figcaption></figure>
</main>
</body>
</html>
`;
}
