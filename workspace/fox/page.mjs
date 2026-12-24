// Thirty-Second Fox: the game's page (/fox/) and the words Art, Fun and the build use for it. A full-window piece like
// /art/zoom/ and /art/heima/: a bar that keeps the site's identity, and the game. site/pages.mjs imports this module, so
// it must not import site/pages.mjs.
import { escape } from '../../site/instrument.mjs';
import model from './model.js';

const SITE = 'https://zelinzhu-richard.github.io';
export const FOX_PATH = '/fox/';
export const FOX_TITLE = 'Thirty-Second Fox';
export const FOX_LINE = 'Teach a fox made of stars three signs in thirty seconds.';
export const FOX_DESCRIPTION = 'Thirty-Second Fox: show a fox made of stars a hand sign, tell it in your own words whether it got the trick right, and watch it learn. Vision, language and reinforcement learning, all in your browser.';
export const MIND_TITLE = 'What the Fox Learned';
export const MIND_ALT = 'A spiral galaxy on a night sky. Violet, green and blue stars, one colour for each hand sign, have gathered into arms named after the fox’s tricks.';
export const MIND_STILL = Object.freeze({ src: `${FOX_PATH}mind.webp`, width: 1296, height: 864 });
export const FOX_STILL = Object.freeze({ src: `${FOX_PATH}still.webp`, width: 1296, height: 864, alt: 'A fox drawn in violet, blue and green stars stands in profile on a dark sky, thin lines joining its joints like a constellation.' });
export const HOW = Object.freeze([
  ['It sees', 'Google’s MediaPipe finds 21 points on your hand. My code boils them down to 14 numbers: how far each finger is stretched, the gaps between the tips, and which way the hand points. There is no list of signs, so make up your own. Without a camera, the line you draw becomes a 12 by 12 picture.'],
  ['It hears', `A small neural network reads your answer: how pleased you sound, and which trick you name, if any. It has ${model.about.weights.toLocaleString('en-US')} weights and learned from about ${Math.round(model.about.sentences / 1000)},000 practice sentences generated for this game. On ${model.about.tested} sentences kept out of its training it got both answers right ${model.about.right} times, so it will sometimes mishear you.`],
  ['It learns', 'Your answer is its reward. For each trick, the fox estimates how much you would like it for this sign, and how unsure it is. Then it acts on a random draw from those beliefs (Thompson sampling), so it experiments until it is sure. This is a contextual bandit, the simplest kind of reinforcement learning: one move, one reward. Large language models are tuned on people’s judgements too, at a vastly bigger scale.'],
]);
const GATE = "if('noModule'in HTMLScriptElement.prototype)document.documentElement.classList.add('js')";
const TRICKS = ['jump', 'spin', 'sit', 'howl', 'sleep'];

export function foxPage() {
  const title = `${FOX_TITLE} — Richard Zhu`, image = `${SITE}/richard.jpg`;   // workspace/og points this at the page's card
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">
<meta name="color-scheme" content="dark">
<title>${escape(title)}</title>
<meta name="description" content="${escape(FOX_DESCRIPTION)}">
<link rel="canonical" href="${SITE}${FOX_PATH}">
<meta property="og:type" content="website">
<meta property="og:title" content="${escape(title)}">
<meta property="og:description" content="${escape(FOX_DESCRIPTION)}">
<meta property="og:url" content="${SITE}${FOX_PATH}">
<meta property="og:image" content="${image}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${image}">
<meta name="theme-color" content="#0c0b19">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<script>${GATE}</script>
<link rel="stylesheet" href="${FOX_PATH}page.css">
<script type="module" src="${FOX_PATH}app.js"></script>
</head>
<body>
<header class="bar">
<nav class="bar-nav" aria-label="Site"><a class="bar-home" href="/">Richard Zhu</a> <a href="/fun/">Back to Fun</a></nav>
<details class="about" id="how">
<summary>How it works</summary>
<div class="about-panel" role="region" aria-labelledby="how-title" tabindex="0">
<h2 id="how-title">What the fox does with your hand and your words</h2>
${HOW.map(([name, text]) => `<h3>${name}</h3>\n<p>${escape(text)}</p>`).join('\n')}
<p class="about-credit">All of it runs in your browser. No picture and no word you type leaves this page, and it forgets everything when you close it.</p>
</div>
</details>
<a class="corner-link" href="/static/">Switch to static page</a>
</header>
<main id="main">
<h1 class="sr">${FOX_TITLE}</h1>
<div class="play" data-phase="start">
<canvas class="sky" aria-hidden="true"></canvas>
<div class="top">
<p class="clock"><span class="sr">Seconds left: </span><span data-clock>30.0</span></p>
<ol class="slots" aria-label="Signs the fox has learned">${[1, 2, 3].map(n => `<li data-slot><canvas width="96" height="96" aria-hidden="true"></canvas><span>sign ${n}</span></li>`).join('')}</ol>
<button type="button" class="quit" data-quit>Stop</button>
</div>
<section class="panel sees" aria-labelledby="sees-title">
<h2 id="sees-title">It sees</h2>
<canvas data-sees width="480" height="360" role="img" aria-label="What the fox sees of your sign"></canvas>
<p data-sees-note>Nothing yet</p>
<video playsinline muted hidden></video>
</section>
<div class="den" data-den></div>
<section class="panel thinks" aria-labelledby="thinks-title">
<h2 id="thinks-title">It thinks you want</h2>
<ul>${TRICKS.map(t => `<li data-trick="${t}"><span>${t}</span><i><b></b></i><output>20%</output></li>`).join('')}</ul>
<p data-thinks-note>No idea yet</p>
</section>
<section class="hears" aria-labelledby="hears-title">
<p class="prompt" data-prompt role="status"></p>
<div class="heard"><h2 id="hears-title">It hears</h2><p data-heard>Nothing yet</p><p class="reward" data-reward hidden></p></div>
<form data-say autocomplete="off">
<label class="sr" for="say">Your answer to the fox</label>
<input id="say" type="text" maxlength="80" placeholder="yes, no, or your own words" enterkeyhint="send" autocapitalize="none" spellcheck="false">
<button type="submit">Say it</button>
</form>
<div class="quick" role="group" aria-label="Quick answers"><button type="button" data-quick="yes!">yes!</button><button type="button" data-quick="no">no</button>${TRICKS.map(t => `<button type="button" data-quick="no, ${t}">no, ${t}</button>`).join('')}</div>
</section>
<div class="card start" data-start>
<p class="card-title" aria-hidden="true">${FOX_TITLE}</p>
<p>${escape(FOX_LINE)} Show it a sign, see which trick it tries, and tell it in your own words if that was right.</p>
<div class="card-actions"><button type="button" class="main" data-play="camera">Use my camera</button><button type="button" data-play="line">Draw signs instead</button><button type="button" data-play="demo">Watch it play</button></div>
<p class="small" data-start-note>The camera picture stays in this tab. The hand tracker is a 17 MB download the first time.</p>
</div>
<div class="card end" data-end hidden tabindex="-1" role="region" aria-labelledby="end-title">
<canvas data-mind width="1200" height="800" role="img" aria-label="Your round as a galaxy: each colour is one of your signs, each arm is a trick"></canvas>
<div class="end-words">
<h2 id="end-title" data-end-title></h2>
<p data-end-text></p>
<p class="small">Each colour is a sign, each arm a trick. The tighter the arm, the surer the fox.</p>
<div class="card-actions"><button type="button" class="main" data-again>Play again</button><button type="button" data-save>Save the picture</button><button type="button" data-menu>Change how you play</button></div>
</div>
</div>
</div>
<figure class="still"><img src="${FOX_STILL.src}" alt="${escape(FOX_STILL.alt)}" width="${FOX_STILL.width}" height="${FOX_STILL.height}" loading="lazy" decoding="async"><figcaption>${escape(FOX_LINE)} The game needs JavaScript.</figcaption></figure>
</main>
</body>
</html>
`;
}

// ---- Art: What the Fox Learned -----------------------------------------------------------------------------------------
export const MIND_ASSETS = Object.freeze({ stylesheet: `${FOX_PATH}mind.css`, script: `${FOX_PATH}mind.js` });
export const mindFigure = () => `<figure class="shot fox-mind" data-reveal="rise">
<span class="plate-marks" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
<div class="fox-mind-stage" data-fox-mind><img src="${MIND_STILL.src}" alt="${escape(MIND_ALT)}" width="${MIND_STILL.width}" height="${MIND_STILL.height}" loading="lazy" decoding="async"></div>
</figure>`;
