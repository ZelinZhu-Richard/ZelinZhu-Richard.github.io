// Beat Backprop: the page at /backprop/ and the words Fun uses for it. A live figure, as in a paper: input, network,
// loss, slopes, and back into the network. The code that runs is printed under it. site/pages.mjs imports this module, so it must not import site/pages.mjs.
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
<meta name="color-scheme" content="light">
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
<meta name="theme-color" content="#ffffff">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<script>${GATE}</script>
<link rel="stylesheet" href="${BACKPROP_PATH}page.css">
<script type="module" src="${BACKPROP_PATH}app.js"></script>
</head>
<body>
<main id="main">
<div class="stage" data-stage>
<header class="top">
<nav aria-label="Site"><a href="/">Richard Zhu</a> <a href="/fun/">Back to Fun</a></nav>
<h1>${BACKPROP_TITLE}</h1>
<a class="pill corner" href="/static/">Switch to static page</a>
</header>
<div class="head">
<p class="say" data-say role="status">A network learns by moving every weight against its slope.</p>
<p class="detail" data-detail>One small neural network with nothing hidden. Train it by hand for 15 seconds, then let backpropagation try from the same start.</p>
<p class="needs-js">The network runs in your browser and needs JavaScript. What it does is written below.</p>
<p class="scores"><span class="you">you <output data-you>–</output></span><span class="algo">backprop <output data-algo>–</output></span><span>clock <output data-clock>15.0</output></span></p>
</div>
<ol class="rail" aria-label="One round of learning">${['Forward', 'Loss', 'Backward', 'Update'].map((n, i) => `<li><button type="button" data-go="${i}">${n}</button></li>`).join('')}</ol>
<div class="fig">
<section class="data" aria-labelledby="data-title">
<h2><span class="kind">Input</span><span id="data-title" data-data-title>Nine pixels</span></h2>
<div data-data></div>
</section>
<p class="wire in" aria-hidden="true"><var>x</var></p>
<section class="net" aria-labelledby="net-title">
<h2><span class="kind">Network</span><span id="net-title"><var>p</var> = softmax(<var>B</var> tanh(<var>A</var><var>x</var>)) · <span data-count></span></span></h2>
<div class="frame">
<svg data-net role="img" aria-label="The network: inputs on the left, four hidden units, outputs on the right. A stronger line is a larger weight; blue is above zero, black below."></svg>
<div class="weight">
<button type="button" data-prev aria-label="Previous weight">←</button><button type="button" data-next aria-label="Next weight">→</button>
<label for="w" data-weight-name>weight</label>
<input id="w" type="range" min="-6" max="6" step="0.01" value="0">
<output for="w" data-weight></output>
</div>
</div>
</section>
<p class="wire out" aria-hidden="true"><var>p</var></p>
<section class="loss" aria-labelledby="loss-title">
<h2><span class="kind">Loss</span><span id="loss-title"><var>L</var> = −<var>r</var> log <var>p</var><sub>target</sub></span></h2>
<div class="frame"><table><thead><tr><th scope="col"><span class="sr">output</span></th><th scope="col"><var>p</var></th><th scope="col"><var>y</var></th><th scope="col"><var>δ</var></th></tr></thead><tbody data-loss></tbody></table><p data-loss-value></p></div>
<p class="wire down" aria-hidden="true"><var>δ</var></p>
</section>
<div class="back"><p class="wire up" aria-hidden="true"></p><p class="rule"><var>w</var> ← <var>w</var> − <var>η</var> <var>∂L</var>/<var>∂w</var></p>
<label class="rate"><span><var>η</var> learning rate</span> <output data-rate-out>1</output><input type="range" data-rate min="0.05" max="5" step="0.05" value="1"></label>
<label class="tick"><input type="checkbox" data-slopes> show slopes</label></div>
<section class="maths" aria-labelledby="maths-title">
<h2 class="sr" id="maths-title">The maths for the chosen weight</h2>
<dl class="frame" data-maths>${['forward', 'loss', 'backward', 'check', 'update'].map(k => `<div data-line="${k}"><dt>${k}</dt><dd></dd></div>`).join('')}</dl>
</section>
<section class="chart" aria-labelledby="chart-title">
<h2><span class="kind">Score</span><span id="chart-title" data-chart-title>Loss</span></h2>
<svg data-chart viewBox="0 0 270 150" role="img" aria-label="The score over time, for you and for backpropagation"></svg>
</section>
</div>
<div class="foot">
<div class="tasks" role="group" aria-label="What the network learns">
<button type="button" data-task="see" aria-pressed="true"><kbd>1</kbd> See <span>vision</span></button>
<button type="button" data-task="read" aria-pressed="false"><kbd>2</kbd> Read <span>language</span></button>
<button type="button" data-task="act" aria-pressed="false"><kbd>3</kbd> Act <span>reinforcement</span></button>
</div>
<div class="controls">
<button type="button" class="pill main" data-race>Race it</button>
<button type="button" class="pill" data-step>Step</button>
<button type="button" class="pill" data-run>Run</button>
<button type="button" class="pill" data-fresh>New weights</button>
</div>
<div class="more">
<button type="button" data-auto aria-pressed="false">autoplay</button>
<button type="button" data-tour>all three in 20 s</button>
<button type="button" data-keys aria-pressed="true">keys on</button>
<a href="#code">code ↓</a>
</div>
</div>
</div>
<div class="notes">
<section class="code" id="code" aria-labelledby="code-title">
<h2><span class="kind">Source</span><span id="code-title">The code that is running</span></h2>
<div data-code tabindex="0" role="region" aria-labelledby="code-title"></div>
</section>
<section class="how" aria-labelledby="how-title">
<h2 id="how-title">How it works</h2>
${HOW.map(([name, text]) => `<h3>${name}</h3>\n<p>${escape(text)}</p>`).join('\n')}
<p class="small">All of it runs in your browser; nothing you type is sent anywhere. The sentence it starts with is “${escape(SENTENCE)}”. Keys: 1 to 3 for the job, R to race, → to step, Space to run, N for new weights, A for autoplay.</p>
</section>
</div>
</main>
</body>
</html>
`;
}
