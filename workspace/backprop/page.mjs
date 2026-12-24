// Beat Backprop: the page at /backprop/ and the words Fun uses for it. A plain bench, not a scene: the network, its
// numbers and its code. site/pages.mjs imports this module, so it must not import site/pages.mjs.
import { escape } from '../../site/instrument.mjs';
import { SENTENCE } from './tasks.js';

const SITE = 'https://zelinzhu-richard.github.io';
export const BACKPROP_PATH = '/backprop/';
export const BACKPROP_TITLE = 'Beat Backprop';
export const BACKPROP_LINE = 'Train a neural network by hand for 15 seconds, then let backpropagation try.';
export const BACKPROP_DESCRIPTION = 'Beat Backprop: one small neural network with every weight, slope and line of code on show. Train it by hand, then watch backpropagation do it. The same network learns to see, to read and to balance a pole.';
export const HOW = Object.freeze([
  ['The network', 'Numbers go in on the left. Each line multiplies by its weight, each middle circle adds up what arrives and squashes it with tanh, and the right side turns the sums into chances. That is all it is: 30 to 67 numbers.'],
  ['The four steps', 'Forward: work out the answer. Loss: one number for how wrong it is. Backward: the chain rule, from the loss back to every weight, gives how much the loss would change if that weight went up a little. Update: move every weight a little the other way. Then again.'],
  ['The check', 'You need not trust the chain rule. The page also moves the chosen weight by 0.0001 each way, measures the loss again, and shows that slope next to the one from backpropagation.'],
  ['See, read, act', 'The code is the same for all three. Only the target differs. See: a label (computer vision, on nine pixels). Read: the next word in your sentence (a language model that remembers one word). Act: its own move, weighted by how long the pole stayed up afterwards (reinforcement learning, the REINFORCE method).'],
  ['What this leaves out', 'Large models take the same four steps, with billions of weights, many kinds of layers and a smarter update than this one. Small networks like this learn only small things.'],
]);
const GATE = "if('noModule'in HTMLScriptElement.prototype)document.documentElement.classList.add('js')";

export function backpropPage() {
  const title = `${BACKPROP_TITLE} — Richard Zhu`, image = `${SITE}/richard.jpg`;   // workspace/og points this at the page's card
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="dark">
<title>${escape(title)}</title>
<meta name="description" content="${escape(BACKPROP_DESCRIPTION)}">
<link rel="canonical" href="${SITE}${BACKPROP_PATH}">
<meta property="og:type" content="website">
<meta property="og:title" content="${escape(title)}">
<meta property="og:description" content="${escape(BACKPROP_DESCRIPTION)}">
<meta property="og:url" content="${SITE}${BACKPROP_PATH}">
<meta property="og:image" content="${image}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${image}">
<meta name="theme-color" content="#0c0b19">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<script>${GATE}</script>
<link rel="stylesheet" href="${BACKPROP_PATH}page.css">
<script type="module" src="${BACKPROP_PATH}app.js"></script>
</head>
<body>
<header class="bar">
<nav class="bar-nav" aria-label="Site"><a class="bar-home" href="/">Richard Zhu</a> <a href="/fun/">Back to Fun</a></nav>
<a class="corner-link" href="/static/">Switch to static page</a>
</header>
<main id="main">
<div class="intro">
<h1>${BACKPROP_TITLE}</h1>
<p>One small neural network, with every weight on show. Train it by hand for 15 seconds, then let backpropagation try from the same start.</p>
</div>
<p class="needs-js">The network runs in your browser and needs JavaScript. What it does is written below.</p>
<div class="bench">
<div class="tasks" role="group" aria-label="What the network learns">
<button type="button" data-task="see" aria-pressed="true"><b>See</b> computer vision</button>
<button type="button" data-task="read" aria-pressed="false"><b>Read</b> language</button>
<button type="button" data-task="act" aria-pressed="false"><b>Act</b> reinforcement learning</button>
</div>
<div class="race">
<button type="button" class="main" data-race>Race it: 15 s each</button>
<button type="button" data-tour>Watch it learn all three</button>
<p class="scores"><span>clock <output data-clock>15.0</output></span><span class="you">you <output data-you>–</output></span><span class="algo">backprop <output data-algo>–</output></span></p>
</div>
<p class="say" data-say role="status"></p>
<section class="data" aria-labelledby="data-title">
<h2 id="data-title" data-data-title>Examples</h2>
<div data-data></div>
</section>
<section class="net" aria-labelledby="net-title">
<h2 id="net-title">The network <span data-count></span></h2>
<svg data-net role="img" aria-label="The network: inputs on the left, four hidden units, outputs on the right. A thicker line is a larger weight; green is above zero, orange below."></svg>
<div class="weight">
<button type="button" data-prev aria-label="Previous weight">‹</button><button type="button" data-next aria-label="Next weight">›</button>
<label for="w" data-weight-name>weight</label>
<input id="w" type="range" min="-6" max="6" step="0.01" value="0">
<output for="w" data-weight></output>
</div>
<div class="controls">
<button type="button" data-step>Step: forward</button>
<button type="button" data-run>Run</button>
<button type="button" data-fresh>New weights</button>
<label class="tick"><input type="checkbox" data-slopes> Show slopes</label>
<label class="rate">learning rate <input type="range" data-rate min="0.05" max="5" step="0.05" value="1"><output data-rate-out>1</output></label>
</div>
</section>
<section class="maths" aria-labelledby="maths-title">
<h2 id="maths-title">The maths for the chosen weight</h2>
<dl data-maths>${['forward', 'loss', 'backward', 'check', 'update'].map(k => `<div data-line="${k}"><dt>${k}</dt><dd></dd></div>`).join('')}</dl>
</section>
<section class="chart" aria-labelledby="chart-title">
<h2 id="chart-title" data-chart-title>Loss</h2>
<svg data-chart viewBox="0 0 360 170" role="img" aria-label="The score over time, for you and for backpropagation"></svg>
</section>
<section class="code" aria-labelledby="code-title">
<h2 id="code-title">The code that is running</h2>
<div data-code tabindex="0" role="region" aria-labelledby="code-title"></div>
</section>
</div>
<section class="how" aria-labelledby="how-title">
<h2 id="how-title">How it works</h2>
${HOW.map(([name, text]) => `<h3>${name}</h3>\n<p>${escape(text)}</p>`).join('\n')}
<p>All of it runs in your browser; nothing you type is sent anywhere. The sentence it starts with is “${escape(SENTENCE)}”.</p>
</section>
</main>
</body>
</html>
`;
}
