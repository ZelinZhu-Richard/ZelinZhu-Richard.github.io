// The page: draws the network, lets you change weights by hand, and runs the four steps. The network is net.js and the
// jobs are tasks.js; every number on the page comes from them.
import { backward, copy, forward, fresh, loss, meanGradient, meanLoss, nudge, size, update } from './net.js';
import { act, fallen, HIDDEN, LONGEST, MOST_WORDS, push, read, see, SENTENCE, senses, splitWords, start, STEP, write } from './tasks.js';
import { reached, SECONDS, show, STEPS_A_SECOND, verdict } from './race.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const NS = 'http://www.w3.org/2000/svg', netSvg = $('[data-net]'), chartSvg = $('[data-chart]'), slider = $('#w');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = (v, d = 3) => (!Number.isFinite(v) ? '∞' : (Math.abs(v) < .5 * 10 ** -d ? 0 : v).toFixed(d).replace('-', '−'));
const PHASES = ['forward', 'loss', 'backward', 'update'];

let sentence = SENTENCE, task, net, first, picked, example, phase = -1, step = null, mode = 'free', steps = 0, clock = 0, lines, last = null, dirty = true, tour = null, best = null, took = 0;
let auto = false, autoAt = 0, turn = 0, keys = true;
let pole = null, poleTime = 0, longest = 0, owed = 0, written = '', shape = null;

const say = (head, detail = '') => { if ($('[data-say]').textContent !== head) $('[data-say]').textContent = head; $('[data-detail]').textContent = detail; };
const HELLO = ['A network learns by moving every weight against its slope.', 'Drag any line to change its weight, step through one round of learning, or race backpropagation: 15 seconds each, from the same random start.'];
const v = (name, sub = '') => `<var>${name}</var>${sub === '' ? '' : `<sub>${esc(sub)}</sub>`}`;
const make = name => (name === 'see' ? see() : name === 'read' ? read(sentence) : act(Math.random));
const rate = () => Number($('[data-rate]').value);

// ---- Starting and choosing ---------------------------------------------------------------------------------------------
function choose(name) {
  task = make(name);
  for (const b of $$('[data-task]')) b.setAttribute('aria-pressed', String(b.dataset.task === name));
  $('[data-rate]').value = task.rate; $('[data-rate-out]').textContent = task.rate;
  $('[data-chart-title]').textContent = name === 'act' ? 'seconds balanced, 10 at most' : 'loss, lower is better';
  picked = { layer: 'A', to: 0, from: 0 };
  buildData(); again();
}
/** New random weights. For the pole, ones that cannot balance it yet. */
function again() {
  let tries = 0;
  do net = fresh(task.inputs.length, HIDDEN, task.outputs.length, Math.random); while (task.name === 'act' && task.measure(net) > 2 && tries++ < 60);
  first = copy(net);
  mode = 'free'; steps = 0; clock = 0; lines = { you: [], algo: [] }; last = null;
  $('[data-you]').textContent = $('[data-algo]').textContent = '–'; $('[data-clock]').textContent = SECONDS.toFixed(1);
  pole = task.name === 'act' ? start(Math.random) : null; poleTime = longest = 0;
  pickExample(0); buildNet(); label(); dirty = true; written = '';
  $('[data-count]').textContent = `${size(net)} numbers`;
  note('algo', 0);
}
function pickExample(i) {
  example = task.examples ? task.examples[i] : null;
  phase = -1; step = null; dirty = true;
}
/** What the network is looking at now: the chosen example, or the pole as it is. */
const now = () => step?.example || example || { x: senses(pole), target: null, reward: null };

// ---- The four steps, one example at a time --------------------------------------------------------------------------------
function next() {
  if (mode !== 'free') stop();
  if (phase === 3 || phase === -1) {
    chartInSteps();
    // For the pole: play some rounds, then take one move whose outcome was clearly better or worse than usual.
    if (auto && task.examples) example = task.examples[turn++ % task.examples.length];
    const e = task.name === 'act' ? task.batch(net).sort((a, b) => Math.abs(b.reward) - Math.abs(a.reward))[Math.floor(Math.random() * 6)] : example.target === null ? task.examples[0] : example;
    example = task.name === 'act' ? null : e;
    phase = 0; step = { example: e, seen: forward(net, e.x), before: copy(net) };
    step.gradient = backward(net, step.seen, e.target, e.reward);
    if (auto) picked = all().filter(q => q.layer === 'A').reduce((a, b) => (Math.abs(step.gradient.A[b.to][b.from]) > Math.abs(step.gradient.A[a.to][a.from]) ? b : a));
  } else phase++;
  const e = step.example, name = task.outputs[e.target], p = num(step.seen.p[e.target], 2), was = loss(step.seen.p, e.target, e.reward);
  if (phase === 3) { update(net, step.gradient, rate()); steps++; note('algo', steps); }
  say(...[
    ['Forward: numbers go in, chances come out.', `Each hidden unit adds up its inputs times their weights and squashes the sum. ${e.reward === 1 ? `Here “${name}”, the right answer, gets a chance of ${p}.` : `In this state “${name}” had a chance of ${p}, and that is the move it made.`}`],
    ['Loss: one number for how wrong it was.', e.reward === 1 ? `The right answer is “${name}”. A chance of ${p} makes the loss ${num(was)}; a chance of 1 would make it 0.` : `The pole stayed up ${e.reward > 0 ? 'longer' : 'less long'} than usual after “${name}”, so that move gets a reward of ${num(e.reward, 2)}.`],
    ['Backward: the error goes back along every line.', 'The chain rule gives each weight its slope: how the loss would change if it went up. Blue weights should go up, black ones down.'],
    ['Update: every weight moves against its slope.', `One small step, as large as the learning rate says. The loss on this example goes from ${num(was)} to ${num(loss(forward(net, e.x).p, e.target, e.reward))}.`],
  ][phase]);
  dirty = true; label();
}
function go(to) { do next(); while (phase !== to); }
function setAuto(on) { auto = on; autoAt = 0; $('[data-auto]').setAttribute('aria-pressed', String(on)); $('[data-say]').setAttribute('aria-live', on ? 'off' : 'polite'); }
/** One step over all the examples (or some rounds with the pole), as when it runs. */
function learnOnce(check) {
  const batch = task.batch(net), gradient = meanGradient(net, batch), at = picked;
  const w = net[at.layer][at.to][at.from];
  const slope = check ? nudge(net, batch, at) : last?.slope;
  last = { gradient, batch: batch.length, w, slope, picked: at, loss: meanLoss(net, batch), checked: check ? gradient[at.layer][at.to][at.from] : last?.checked };
  update(net, gradient, rate()); steps++;
}
const note = (who, at) => { const score = task.measure(net); lines[who].push([at, score]); return score; };
/** After a race the chart is in seconds. Training on from there counts in steps, so it starts a new chart from 0. */
function chartInSteps() { if (lines.you.length) { lines = { you: [], algo: [] }; steps = 0; note('algo', 0); } }

// ---- Running, and the race ------------------------------------------------------------------------------------------------
function stop() { mode = 'free'; owed = 0; last = null; tour = null; label(); dirty = true; }
function run() {
  if (mode === 'run') { stop(); say(`Stopped after ${steps} steps.`, 'Step through one example, or run it again from here.'); return; }
  stop(); chartInSteps(); phase = -1; step = null; mode = 'run';
  say('Again and again, ten steps a second.', task.name === 'act' ? 'Each step plays eight rounds with the pole, then makes the moves that went well more likely.' : 'Each step takes all the examples forward, sends their errors back, and moves every weight at once.');
  label();
}
function race() {
  if (mode === 'hand') { handOver(); return; }
  if (mode === 'algo') { stop(); return; }
  tour = null; again(); phase = -1; step = null; mode = 'hand'; clock = 0; lines.algo = []; note('you', 0);
  say('Your turn: fifteen seconds.', task.name === 'act' ? 'Drag lines up for more and down for less, to keep the pole up. Tilt should decide which way it pushes.' : 'Drag lines up for more and down for less. Get the loss as low as you can.');
  label(); dirty = true;
  netSvg.scrollIntoView({ block: 'nearest' });
}
function handOver() {
  best = task.measure(net); took = Math.min(clock, SECONDS);
  net = copy(first); steps = 0; clock = 0; owed = 0; mode = 'algo'; note('algo', 0); last = null;
  say('Backprop’s turn.', 'It starts from the same random weights you had, and moves all of them at every step.');
  label(); dirty = true;
}
function finish(score) {
  const words = verdict(task, { you: best, youTook: took, algo: score, steps, seconds: clock, weights: size(net) });
  if (pole) { pole = start(Math.random); poleTime = longest = 0; }
  stop(); say(...words);
}
function startTour() {
  if (tour) { stop(); say(...HELLO); return; }
  const list = ['see', 'read', 'act'];
  const go = () => {
    choose(list[0]); mode = 'tour';
    tour = { list, until: null, go };
    say(...{
      see: ['One. It learns to see.', 'Nine pixels in, the kind of line out. A label says what the right answer was.'],
      read: ['Two. The same code learns to read.', 'One word in, a chance for every next word out. The sentence itself has the right answers.'],
      act: ['Three. The same code learns to act.', 'The state of the pole in, a push out. Nobody says what is right; moves that kept the pole up become more likely.'],
    }[list[0]]);
    label();
  };
  go();
}
function tick(dt) {
  clock += dt;
  if (mode === 'hand') {
    if (dirty || clock >= SECONDS) { const s = note('you', Math.min(clock, SECONDS)); $('[data-you]').textContent = show(task, s); if (reached(task, s)) { handOver(); return; } }
    $('[data-clock]').textContent = Math.max(0, SECONDS - clock).toFixed(1);
    if (clock >= SECONDS) handOver();
    return;
  }
  if (!['run', 'algo', 'tour'].includes(mode)) return;
  owed = Math.min(3, owed + dt * STEPS_A_SECOND);
  while (owed >= 1) {
    owed--;
    if (tour?.until) {                                          // learned: a moment to look at it, then the next job
      if (clock < tour.until) return;
      tour.list.shift(); clock = 0;
      if (tour.list.length) { const { go } = tour; go(); } else { stop(); say('One network, three teachers.', 'A label, a next word and a reward, with not a line of code changed. Now try to beat it by hand.'); }
      return;
    }
    learnOnce(steps % 3 === 0);
    const score = note('algo', mode === 'algo' ? Math.min(clock, SECONDS) : steps);
    $('[data-algo]').textContent = show(task, score); dirty = true;
    if (mode === 'algo' && (reached(task, score) || clock >= SECONDS)) { finish(score); return; }
    if (mode === 'tour' && (reached(task, score) || clock > 9)) tour.until = clock + 1.6;
  }
  if (mode === 'algo') $('[data-clock]').textContent = Math.max(0, SECONDS - clock).toFixed(1);
}
const button = (hook, text, key) => { $(hook).innerHTML = `${text} <kbd aria-hidden="true">${key}</kbd>`; };
function label() {
  const busy = ['hand', 'algo', 'tour'].includes(mode);
  button('[data-race]', mode === 'hand' ? 'Done' : mode === 'algo' ? 'Stop' : 'Race it', 'R');
  button('[data-step]', 'Step', '→'); button('[data-run]', mode === 'run' ? 'Stop' : 'Run', 'space'); button('[data-fresh]', 'New weights', 'N');
  $('[data-tour]').textContent = mode === 'tour' ? 'stop' : 'all three in 20 s';
  for (const s of ['[data-step]', '[data-run]', '[data-fresh]', '[data-auto]', '[data-go]']) for (const b of $$(s)) b.disabled = busy;
  for (const b of $$('[data-task]')) b.disabled = mode === 'hand' || mode === 'algo';
  $$('.rail li').forEach((li, i) => li.classList.toggle('is-now', i === phase));
  $('[data-stage]').dataset.phase = PHASES[phase] || '';
}

// ---- The examples ----------------------------------------------------------------------------------------------------------
const grid = x => `<svg viewBox="0 0 30 30" aria-hidden="true">${x.map((v, i) => `<rect x="${i % 3 * 10 + .5}" y="${Math.floor(i / 3) * 10 + .5}" width="9" height="9" class="${v ? 'on' : ''}"/>`).join('')}</svg>`;
function buildData() {
  const box = $('[data-data]');
  $('[data-data-title]').textContent = { see: 'nine pixels · click them', read: 'word → next word', act: 'a pole on a cart, driven by it' }[task.name];
  if (task.name === 'see') {
    box.innerHTML = `<div class="world pixels">${Array.from({ length: 9 }, (_, i) => `<button type="button" data-pixel="${i}" aria-pressed="false" aria-label="pixel ${i + 1}"></button>`).join('')}</div>
<div class="pictures">${task.examples.map((e, i) => `<button type="button" data-example="${i}" aria-label="Training picture ${i + 1}, ${task.outputs[e.target]}">${grid(e.x)}<i></i></button>`).join('')}</div><p class="note" data-note></p>`;
  } else if (task.name === 'read') {
    box.innerHTML = `<ol class="world pairs">${task.examples.map((e, i) => `<li><button type="button" data-example="${i}">${esc(e.from)} → ${esc(task.outputs[e.target])}<span></span><i></i></button></li>`).join('')}</ol>
<form class="sentence" data-sentence><label class="sr" for="sentence">Training sentence</label><input id="sentence" maxlength="120" autocomplete="off" spellcheck="false" value="${esc(sentence)}"><button type="submit" class="pill">use</button></form><p class="writes" data-writes></p><p class="sr" data-note role="status"></p>`;
  } else box.innerHTML = '<canvas class="world" data-pole width="480" height="480" role="img" aria-label="A cart balancing a pole"></canvas><p class="note" data-note></p>';
}
function drawData() {
  if (task.examples) $$('[data-example]').forEach((b, i) => {
    const e = task.examples[i], p = forward(net, e.x).p[e.target];
    b.lastElementChild.style.transform = `scaleX(${p.toFixed(3)})`;
    if (task.name === 'read') b.children[0].textContent = num(p, 2);
    b.classList.toggle('is-now', now() === e);
  });
  if (task.name === 'see') {
    const x = now().x, seen = forward(net, x), top = seen.p.indexOf(Math.max(...seen.p));
    $$('[data-pixel]').forEach((b, i) => b.setAttribute('aria-pressed', String(Boolean(x[i]))));
    $('[data-note]').textContent = `It says ${task.outputs[top]}, ${Math.round(seen.p[top] * 100)}% sure.${now().target === null ? ' It was never shown this one.' : ' Below each training picture: its chance of being right.'}`;
  }
  if (task.name === 'read' && (!written || steps % 5 === 0)) { written = write(net, task, Math.random, 8).join(' '); $('[data-writes]').innerHTML = `it writes: <b>${esc(written)} …</b>`; }
}
function drawPole() {
  const c = $('[data-pole]').getContext('2d'), w = 480, s = step?.example && task.name === 'act' ? { x: step.example.x[0] * 2.4, angle: step.example.x[2] * .2 } : pole;
  const x = w / 2 + s.x / 2.4 * 200, y = 356, top = [x + Math.sin(s.angle) * 236, y - Math.cos(s.angle) * 236];
  c.fillStyle = '#fff'; c.fillRect(0, 0, w, w);
  c.strokeStyle = '#cdcdcd'; c.lineWidth = 2;
  for (let gx = 40; gx < w; gx += 80) for (let gy = 40; gy < w; gy += 80) { c.beginPath(); c.moveTo(gx - 4, gy); c.lineTo(gx + 4, gy); c.moveTo(gx, gy - 4); c.lineTo(gx, gy + 4); c.stroke(); }
  c.setLineDash([2, 6]); c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - 250); c.stroke(); c.setLineDash([]);
  c.strokeStyle = '#000'; c.beginPath(); c.moveTo(40, y + 24); c.lineTo(440, y + 24); c.moveTo(40, y + 14); c.lineTo(40, y + 34); c.moveTo(440, y + 14); c.lineTo(440, y + 34); c.stroke();
  c.fillStyle = '#fff'; c.fillRect(x - 40, y - 14, 80, 28); c.strokeRect(x - 40, y - 14, 80, 28);
  c.strokeStyle = c.fillStyle = '#2d2bf2'; c.lineWidth = 4; c.beginPath(); c.moveTo(x, y); c.lineTo(...top); c.stroke();
  for (const [px, py, r] of [[x, y, 7], [...top, 9]]) { c.beginPath(); c.arc(px, py, r, 0, 7); c.fill(); }
}
let poleOwed = 0;
function movePole(dt) {
  if (step) return;
  poleOwed = Math.min(6, poleOwed + dt / STEP);
  while (poleOwed >= 1) {
    poleOwed--;
    pole = push(pole, forward(net, senses(pole)).p[1] > .5); poleTime += STEP;
    if (fallen(pole) || poleTime >= LONGEST * STEP) { longest = poleTime; pole = start(Math.random); poleTime = 0; }
  }
  $('[data-note]').textContent = `Up for ${poleTime.toFixed(1)} s${longest ? `, last time ${longest.toFixed(1)} s` : ''}. The score is the mean of six test starts.`;
}

// ---- The network ------------------------------------------------------------------------------------------------------------
const all = () => ['A', 'B'].flatMap(layer => net[layer].flatMap((row, to) => row.map((_, from) => ({ layer, to, from }))));
const same = (a, b) => a.layer === b.layer && a.to === b.to && a.from === b.from;
const brief = s => (netSvg.clientWidth < 440 && s.length > 10 ? `${s.slice(0, 8)}…` : s);
const nameOf = ({ layer, to, from }) => (layer === 'A' ? `${task.inputs[from]} → h${to + 1}` : `h${from + 1} → ${task.outputs[to]}`);
function buildNet() {
  // One unit is one CSS pixel, so its text and hairlines stay true.
  const W = Math.max(260, netSvg.clientWidth), H = netSvg.clientHeight || 312, r = 14, long = Math.max(...task.outputs.map(o => brief(o).length)) * 7.5, left = Math.max(...task.inputs.map(o => brief(o).length)) * 7.4;
  const xs = [left + 38, 0, W - long - 40], ys = n => Array.from({ length: n }, (_, i) => H / 2 + (i - (n - 1) / 2) * Math.min(66, (H - 32) / n));
  xs[1] = xs[0] + (xs[2] - xs[0]) * .54;
  shape = { in: ys(task.inputs.length).map(y => [xs[0], y]), hid: ys(HIDDEN).map(y => [xs[1], y]), out: ys(task.outputs.length).map(y => [xs[2], y]) };
  netSvg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const edge = e => { const [a, b] = ends(e); return `<path d="M${a[0]} ${a[1]}L${b[0]} ${b[1]}"/>`; };
  const node = ([x, y], kind) => `<g class="${kind}">${kind === 'in' ? `<rect class="cell" x="${x - 13}" y="${y - 12}" width="26" height="24"/>` : `<circle cx="${x}" cy="${y}" r="${r}"/>`}<text x="${x}" y="${y + 4}">0</text></g>`;
  netSvg.innerHTML = `<g class="edges">${all().map(edge).join('')}</g><path class="halo"/><path class="picked"/>
${shape.in.map((p, i) => node(p, 'in') + `<text class="name left" x="${p[0] - 20}" y="${p[1] + 4}">${esc(brief(task.inputs[i]))}</text>`).join('')}
${shape.hid.map((p, i) => node(p, 'hid') + `<text class="unit" x="${p[0]}" y="${p[1] - r - 5}">h${'₁₂₃₄'[i]}</text>`).join('')}
${shape.out.map((p, i) => node(p, 'out') + `<text class="name" x="${p[0] + r + 8}" y="${p[1] + 4}">${esc(brief(task.outputs[i]))}</text>`).join('')}<text class="w">w</text>`;
}
function ends({ layer, to, from }) { return layer === 'A' ? [shape.in[from], shape.hid[to]] : [shape.hid[from], shape.out[to]]; }
/** The slopes to show: this step's, or else over all the examples. */
function slopes() {
  if (phase >= 2 && step) return step.gradient;
  if (last) return last.gradient;
  if (task.examples) return meanGradient(net, task.examples);
  return null;
}
function drawNet() {
  const e = now(), seen = phase >= 0 && step ? step.seen : forward(net, e.x), wantSlopes = phase === 2 || $('[data-slopes]').checked;
  const g = wantSlopes ? slopes() : null, edges = all(), paths = netSvg.querySelectorAll('.edges path');
  const top = g ? Math.max(1e-9, ...edges.map(q => Math.abs(g[q.layer][q.to][q.from]))) : 1, sign = x => (x < 0 ? 'neg' : 'pos');
  const size = q => (g ? -g[q.layer][q.to][q.from] / top * 3 : net[q.layer][q.to][q.from]);
  edges.forEach((q, i) => {
    const x = size(q), a = Math.min(1, Math.abs(x) / 2.6), p = paths[i];
    p.setAttribute('stroke-width', (.7 + a * 2.6).toFixed(2)); p.setAttribute('stroke-opacity', (.1 + a * .75).toFixed(2));
    p.setAttribute('class', sign(x));
  });
  netSvg.dataset.phase = PHASES[phase] || '';
  const [a, b] = ends(picked), line = `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`, w = netSvg.querySelector('.w');
  netSvg.querySelector('.halo').setAttribute('d', line);
  const chosen = netSvg.querySelector('.picked'); chosen.setAttribute('d', line); chosen.setAttribute('class', `picked ${sign(size(picked))}`);
  w.setAttribute('x', a[0] + (b[0] - a[0]) * .42); w.setAttribute('y', a[1] + (b[1] - a[1]) * .42 + 5);
  const fill = (kind, values, d) => netSvg.querySelectorAll(`.${kind}`).forEach((n, i) => {
    const x = values[i], much = Math.min(1, Math.abs(x));
    n.lastElementChild.textContent = x === 0 || Math.abs(x) >= .995 ? num(x, 0) : num(x, d).replace('0.', '.');
    n.firstElementChild.style.fill = `color-mix(in srgb, ${x < 0 ? '#000' : '#2d2bf2'} ${Math.round(much * 88)}%, #fff)`;
    n.lastElementChild.style.fill = much > .5 ? '#fff' : '#000';
  });
  fill('in', e.x, 1); fill('hid', seen.h, 1); fill('out', seen.p, 2);
  netSvg.querySelectorAll('.out').forEach((n, i) => n.classList.toggle('is-target', i === e.target));
  slider.value = net[picked.layer][picked.to][picked.from]; $('[data-weight]').textContent = num(net[picked.layer][picked.to][picked.from], 2);
  $('[data-weight-name]').textContent = nameOf(picked);
  drawLoss(e, seen);
}
/** The outputs against the target: chance p, target y, and the error that goes back, r (p − y). */
function drawLoss(e, seen) {
  const known = e.target !== null;
  $('[data-loss]').innerHTML = task.outputs.map((o, k) => `<tr class="${k === e.target ? 'is-target' : ''}"><th scope="row">${esc(o)}</th><td>${num(seen.p[k], 2)}</td><td>${known ? (k === e.target ? 1 : 0) : '–'}</td><td>${known ? num(e.reward * (seen.p[k] - (k === e.target ? 1 : 0)), 2) : '–'}</td></tr>`).join('');
  $('[data-loss-value]').innerHTML = last && !step ? `mean ${v('L')} over ${last.batch} ${task.name === 'act' ? 'moves' : 'examples'}<br>= ${num(last.loss)}`
    : known ? `${v('L')} = −${e.reward === 1 ? '' : `${num(e.reward, 2)} × `}log ${num(seen.p[e.target])}<br>= ${num(loss(seen.p, e.target, e.reward))}`
      : task.name === 'act' ? `${v('r')} comes when the round is over` : 'no label, so no loss';
}

// ---- The maths, for the chosen weight -----------------------------------------------------------------------------------------
function drawMaths() {
  const e = now(), used = phase === 3 && step ? step.before : net, seen = phase >= 0 && step ? step.seen : forward(net, e.x), { layer, to, from } = picked;
  const w = used[layer][to][from], row = used[layer][to], input = layer === 'A' ? e.x : seen.h, bias = used[layer === 'A' ? 'a' : 'b'][to];
  const xi = v('x', task.name === 'see' ? from + 1 : task.inputs[from]), into = layer === 'A' ? xi : v('h', from + 1), here = layer === 'A' ? to + 1 : task.outputs[to], slopeOf = `${v('∂L')}/${v('∂w')}`;
  const terms = row.map((q, i) => [q, input[i], i]).filter(([, x, i]) => x !== 0 || i === from).map(([q, x, i]) => (i === from ? `<b>${num(q, 2)}×${num(x, 2)}</b>` : `${num(q, 2)}×${num(x, 2)}`)).join(' + ');
  const sum = `${terms} + ${num(bias, 2)}`, out = {};
  out.forward = layer === 'A' ? `${v('h', here)} = tanh(${sum}) = ${num(seen.h[to])}` : `${v('p', here)} = softmax(${sum}) = ${num(seen.p[to])}`;
  const running = last && last.picked && same(last.picked, picked) && step === null;
  if (running) {
    const slope = last.gradient[layer][to][from], what = task.name === 'act' ? `${last.batch} moves` : `${last.batch} examples`;
    out.loss = `mean ${v('L')} over ${what} = ${num(last.loss)}`;
    out.backward = `mean ${slopeOf} over ${what} = <b>${num(slope, 4)}</b>`;
    out.check = last.slope === undefined ? '…' : `${v('w')} ± 0.0001, every third step: ${num(last.slope, 4)}, and backprop said ${num(last.checked, 4)}`;
    out.update = `${v('w')} ← ${num(last.w)} − ${rate()} × ${num(slope, 4)} = <b>${num(last.w - rate() * slope)}</b>`;
  } else if (e.target === null) {
    out.loss = task.name === 'act' ? 'not known yet: the reward comes when the round is over' : 'none: this picture has no label, so it teaches nothing';
    out.backward = out.check = out.update = '–';
  } else {
    const g = backward(used, seen, e.target, e.reward), slope = g[layer][to][from], blame = layer === 'A' ? g.a[to] : g.b[to], r = e.reward === 1 ? '' : `${num(e.reward, 2)} × `;
    out.loss = `${v('L')} = ${r}−log ${v('p', task.outputs[e.target])} = ${r}−log ${num(seen.p[e.target])} = ${num(loss(seen.p, e.target, e.reward))}`;
    // the chain rule, with its numbers: the error at an output, or at a hidden unit from all the outputs it feeds
    const why = layer === 'B' ? `${r}(${num(seen.p[to])} − ${to === e.target ? 1 : 0})` : `(1 − ${num(Math.abs(seen.h[to]), 2)}²) × (${used.B.map((q, k) => `${num(q[to], 2)}×${num(g.b[k], 2)}`).join(' + ')})`;
    out.backward = `${v('δ', here)} = ${why} = ${num(blame, 4)}<br>${slopeOf} = ${v('δ', here)} × ${into} = ${num(blame, 4)} × ${num(input[from], 2)} = <b>${num(slope, 4)}</b>`;
    out.check = `move ${v('w')} by ±0.0001 and measure ${v('L')} again: ${num(nudge(copy(used), [e], picked), 4)}`;
    out.update = `${v('w')} ← ${num(w)} − ${rate()} × ${num(slope, 4)} = <b>${num(w - rate() * slope)}</b>`;
  }
  for (const line of $$('[data-line]')) {
    line.lastElementChild.innerHTML = out[line.dataset.line];
    line.classList.toggle('is-now', PHASES[phase] === line.dataset.line || (phase === 2 && line.dataset.line === 'check'));
  }
  for (const f of $$('[data-fn]')) f.classList.toggle('is-now', PHASES[phase] === f.dataset.fn);
}

// ---- The chart ------------------------------------------------------------------------------------------------------------
function drawChart() {
  const timed = lines.you.length > 0, xMax = timed ? SECONDS : Math.max(40, lines.algo.at(-1)?.[0] || 0);
  const points = [...lines.you, ...lines.algo].map(p => p[1]).filter(Number.isFinite), yMax = task.lower ? Math.max(1.2, Math.min(6, Math.max(...points, 0) * 1.08)) : 10.5;
  const X = q => 20 + q / xMax * 248, Y = q => 130 - Math.min(yMax, q) / yMax * 118;
  const line = (set, name) => (set.length ? `<polyline class="${name}" points="${set.map(([x, y]) => `${X(x).toFixed(1)},${Y(Number.isFinite(y) ? y : yMax).toFixed(1)}`).join(' ')}"/><circle class="${name}" r="2.8" cx="${X(set.at(-1)[0])}" cy="${Y(Number.isFinite(set.at(-1)[1]) ? set.at(-1)[1] : yMax)}"/>` : '');
  const marks = task.lower ? [0, 1, 2, 3, 4, 5].filter(v => v <= yMax) : [0, 5, 10];
  chartSvg.innerHTML = `${marks.map(q => `<path class="mark" d="M20 ${Y(q)}H268"/><text x="13" y="${Y(q) + 4}" class="left">${q}</text>`).join('')}
${task.lower && task.floor > .01 ? `<path class="floor" d="M20 ${Y(task.floor)}H268"/><text x="268" y="8" class="left">dotted: best possible, ${num(task.floor, 2)}</text>` : ''}
<text x="20" y="146" style="text-anchor:start">0</text><text x="268" y="146" class="left">${timed ? `${SECONDS} s` : `${xMax} steps`}</text>${line(lines.you, 'you')}${line(lines.algo, 'algo')}`;
}

// ---- By hand -----------------------------------------------------------------------------------------------------------------
function setWeight(to) {
  net[picked.layer][picked.to][picked.from] = Math.max(-6, Math.min(6, to));
  if (mode === 'run') stop();
  if (step) { step = null; phase = -1; label(); }
  last = null; dirty = true;
}
let drag = null;
const at = event => { const m = netSvg.getScreenCTM().inverse(), p = new DOMPoint(event.clientX, event.clientY).matrixTransform(m); return [p.x, p.y]; };
netSvg.addEventListener('pointerdown', event => {
  if (event.button) return;
  const [x, y] = at(event);
  let near = null, how = 16;
  for (const e of all()) {
    const [[ax, ay], [bx, by]] = ends(e), t = Math.max(.08, Math.min(.92, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
    const d = Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay));
    if (d < how) { how = d; near = e; }
  }
  if (!near) return;
  picked = near; dirty = true; last = null;
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY, w: net[near.layer][near.to][near.from] };
  netSvg.setPointerCapture(event.pointerId);
});
netSvg.addEventListener('pointermove', event => { if (drag?.id === event.pointerId && ['free', 'hand', 'run'].includes(mode)) { const by = event.clientX - drag.x - (event.clientY - drag.y); if (Math.abs(by) > 2) setWeight(drag.w + by * .025); } });
// A finger on a line changes the weight; anywhere else in the figure it still scrolls the page.
netSvg.addEventListener('touchstart', event => { if (drag && event.touches.length === 1 && event.cancelable) event.preventDefault(); }, { passive: false });
for (const type of ['pointerup', 'pointercancel']) netSvg.addEventListener(type, () => { drag = null; });
slider.addEventListener('input', () => { if (mode === 'algo' || mode === 'tour') dirty = true; else setWeight(Number(slider.value)); });
const move = by => { const list = all(), i = list.findIndex(e => same(e, picked)); picked = list[(i + by + list.length) % list.length]; last = null; dirty = true; };
$('[data-prev]').addEventListener('click', () => move(-1));
$('[data-next]').addEventListener('click', () => move(1));

$$('[data-task]').forEach(b => b.addEventListener('click', () => { stop(); choose(b.dataset.task); say(...{ see: ['It learns to see.', 'Nine pixels in, the kind of line out. Click the squares to draw your own.'], read: ['It learns to read.', 'One word in, a chance for every next word out. This is a language model, with one word of memory. Type your own sentence.'], act: ['It learns to act.', 'The state of the pole in, a push left or right out. Moves that kept the pole up become more likely.'] }[b.dataset.task]); }));
$('[data-race]').addEventListener('click', race);
$('[data-tour]').addEventListener('click', startTour);
$('[data-step]').addEventListener('click', next);
$('[data-run]').addEventListener('click', run);
$('[data-fresh]').addEventListener('click', () => { stop(); again(); say('New random weights.', 'It knows nothing. Step, run or race it.'); });
$('[data-slopes]').addEventListener('change', () => { dirty = true; });
$('[data-rate]').addEventListener('input', () => { $('[data-rate-out]').textContent = rate(); dirty = true; });
$('[data-data]').addEventListener('click', event => {
  const ex = event.target.closest('[data-example]'), px = event.target.closest('[data-pixel]');
  if (ex) pickExample(Number(ex.dataset.example));
  if (px) {
    const x = [...now().x]; x[px.dataset.pixel] = x[px.dataset.pixel] ? 0 : 1;
    example = task.examples.find(e => e.x.every((v, i) => v === x[i])) || { x, target: null, reward: 1 };
    step = null; phase = -1; dirty = true;
  }
  if (ex || px) label();
});
$('[data-data]').addEventListener('submit', event => {
  event.preventDefault();
  const text = $('#sentence').value;
  if (!read(text)) { say('That sentence does not fit.', `It has ${new Set(splitWords(text)).size} different words. The network has places for 2 to ${MOST_WORDS}, and needs at least 3 words in all.`); return; }
  sentence = text; stop(); choose('read'); say('New sentence, new network.', 'Run it and watch what it writes.');
});

$$('[data-go]').forEach(b => b.addEventListener('click', () => go(Number(b.dataset.go))));
$('[data-auto]').addEventListener('click', () => { const on = !auto; if (on && mode === 'run') stop(); setAuto(on); });
$('[data-keys]').addEventListener('click', event => { keys = !keys; event.currentTarget.setAttribute('aria-pressed', String(keys)); event.currentTarget.textContent = keys ? 'keys on' : 'keys off'; });
// Touching anything takes over from autoplay.
for (const type of ['pointerdown', 'focusin', 'keydown', 'click']) $('[data-stage]').addEventListener(type, event => { if (auto && !event.target.closest('[data-auto]')) setAuto(false); });
const KEYS = { 1: '[data-task=see]', 2: '[data-task=read]', 3: '[data-task=act]', r: '[data-race]', n: '[data-fresh]', a: '[data-auto]', ' ': '[data-run]', ArrowRight: '[data-step]' };
document.addEventListener('keydown', event => {
  const hook = KEYS[event.key.length === 1 ? event.key.toLowerCase() : event.key], el = event.target;
  if (!keys || !hook || event.ctrlKey || event.metaKey || event.altKey || el.matches?.('input:not([type=checkbox])')) return;
  if (event.key === ' ' && el.matches('button, a, input')) return;       // Space presses what has the focus
  const b = $(hook);
  if (b.disabled) return;
  event.preventDefault();
  if (auto && hook !== '[data-auto]') setAuto(false);
  b.click();
});

// ---- Every frame ---------------------------------------------------------------------------------------------------------------
$('[data-code]').innerHTML = [forward, loss, backward, update].map(f => `<pre data-fn="${f.name}"><code>${esc(f)}</code></pre>`).join('');
let then = performance.now(), wide = 0;
function frame(t) {
  requestAnimationFrame(frame);
  const dt = Math.min(.1, Math.max(0, (t - then) / 1000)); then = t;
  if (document.hidden) return;
  const w = netSvg.clientWidth;
  if (w !== wide) { wide = w; buildNet(); dirty = true; }
  if (auto && mode === 'free' && t >= autoAt) { if (autoAt) next(); autoAt = t + (autoAt ? 3400 : 2200); }
  tick(dt);
  if (task.name === 'act') { movePole(dt); drawPole(); if (!step) { drawNet(); drawMaths(); } }
  if (!dirty) return;
  dirty = false;
  drawNet(); drawMaths(); drawData(); drawChart();
}
choose('see');
say(...HELLO);
requestAnimationFrame(frame);
if (new URLSearchParams(location.search).get('demo') === '1') startTour();
else if (!matchMedia('(prefers-reduced-motion: reduce)').matches) setAuto(true);
