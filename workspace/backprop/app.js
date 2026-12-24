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
let pole = null, poleTime = 0, longest = 0, owed = 0, written = '', shape = null;

const say = text => { if ($('[data-say]').textContent !== text) $('[data-say]').textContent = text; };
const make = name => (name === 'see' ? see() : name === 'read' ? read(sentence) : act(Math.random));
const rate = () => Number($('[data-rate]').value);

// ---- Starting and choosing ---------------------------------------------------------------------------------------------
function choose(name) {
  task = make(name);
  for (const b of $$('[data-task]')) b.setAttribute('aria-pressed', String(b.dataset.task === name));
  $('[data-rate]').value = task.rate; $('[data-rate-out]').textContent = task.rate;
  $('[data-chart-title]').textContent = name === 'act' ? 'Seconds it balances the pole (higher is better)' : 'Loss (lower is better)';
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
  $('[data-count]').textContent = `${size(net)} numbers to learn`;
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
    // For the pole: play some rounds, then take one move whose outcome was clearly better or worse than usual.
    const e = example && example.target !== null ? example : task.name === 'act' ? task.batch(net).sort((a, b) => Math.abs(b.reward) - Math.abs(a.reward))[Math.floor(Math.random() * 6)] : task.examples[0];
    if (!example?.x || e !== example) example = task.name === 'act' ? null : e;
    phase = 0; step = { example: e, seen: forward(net, e.x), before: copy(net), was: null };
  } else phase++;
  if (phase === 2) step.gradient = backward(net, step.seen, step.example.target, step.example.reward);
  if (phase === 3) { update(net, step.gradient, rate()); steps++; note('algo', steps); }
  const e = step.example, name = task.outputs[e.target];
  say([`Forward: numbers go in, chances come out.${e.reward !== 1 ? ` The move it made here: ${name}.` : ''}`,
    e.reward === 1 ? `Loss: the right answer is “${name}”. It gave that a chance of ${num(step.seen.p[e.target], 2)}.` : `Loss: “${name}” went ${e.reward > 0 ? 'better' : 'worse'} than usual, so it counts ${num(e.reward, 2)}.`,
    'Backward: the error goes back along every line and gives each weight its slope. Green will go up, orange down, thicker by more.',
    'Update: every weight moved a little against its slope. Step again for the next round.'][phase]);
  dirty = true; label();
}
/** One step over all the examples (or some rounds with the pole), as when it runs. */
function learnOnce(check) {
  const batch = task.batch(net), gradient = meanGradient(net, batch), at = picked;
  const w = net[at.layer][at.to][at.from];
  const slope = check ? nudge(net, batch, at) : last?.slope;
  last = { gradient, batch: batch.length, w, slope, picked: at, loss: meanLoss(net, batch), checked: check ? gradient[at.layer][at.to][at.from] : last?.checked };
  update(net, gradient, rate()); steps++;
}
const note = (who, at) => { const score = task.measure(net); lines[who].push([at, score]); return score; };

// ---- Running, and the race ------------------------------------------------------------------------------------------------
function stop() { mode = 'free'; owed = 0; last = null; tour = null; label(); dirty = true; }
function run() {
  if (mode === 'run') { stop(); say(`Stopped after ${steps} steps.`); return; }
  stop(); phase = -1; step = null; mode = 'run';
  if (!lines.algo.length) note('algo', 0);
  say(task.name === 'act' ? 'Each step: play 8 rounds, then make the moves that went well more likely.' : 'Each step: all the examples forward, the errors backward, every weight moves.');
  label();
}
function race() {
  if (mode === 'hand') { handOver(); return; }
  if (mode === 'algo') { stop(); return; }
  tour = null; again(); phase = -1; step = null; mode = 'hand'; clock = 0; note('you', 0);
  say(task.name === 'act' ? 'Your turn. Drag lines to change weights and keep the pole up. Tilt should decide the push.' : 'Your turn. Drag lines to change weights. Get the loss as low as you can.');
  label(); dirty = true;
  netSvg.scrollIntoView({ block: 'nearest' });
}
function handOver() {
  best = task.measure(net); took = Math.min(clock, SECONDS);
  net = copy(first); steps = 0; clock = 0; owed = 0; mode = 'algo'; note('algo', 0); last = null;
  say('Backprop’s turn, from the same random weights.');
  label(); dirty = true;
}
function finish(score) {
  const words = verdict(task, { you: best, youTook: took, algo: score, steps, seconds: clock, weights: size(net) });
  if (pole) { pole = start(Math.random); poleTime = longest = 0; }
  stop(); say(words);
}
function startTour() {
  if (tour) { stop(); say('Stopped.'); return; }
  const list = ['see', 'read', 'act'];
  const go = () => {
    choose(list[0]); mode = 'tour'; note('algo', 0);
    tour = { list, until: null, go };
    say({ see: '1 of 3. See: nine pixels in, the kind of line out.', read: '2 of 3. Read: one word in, the next word out. Same code.', act: '3 of 3. Act: the pole’s state in, a push out. Same code; the reward is the teacher.' }[list[0]]);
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
      if (tour.list.length) { const { go } = tour; go(); } else { stop(); say('The same code three times, taught by a label, a next word and a reward. Now try to beat it by hand.'); }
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
function label() {
  $('[data-race]').textContent = mode === 'hand' ? 'Done, backprop’s turn' : mode === 'algo' ? 'Stop' : 'Race it: 15 s each';
  $('[data-tour]').textContent = mode === 'tour' ? 'Stop' : 'Watch it learn all three';
  $('[data-run]').textContent = mode === 'run' ? 'Stop' : 'Run';
  $('[data-step]').textContent = `Step: ${PHASES[(phase + 1) % 4]}`;
  for (const s of ['[data-step]', '[data-run]', '[data-fresh]']) $(s).disabled = mode === 'hand' || mode === 'algo' || mode === 'tour';
  for (const b of $$('[data-task]')) b.disabled = mode === 'hand' || mode === 'algo';
}

// ---- The examples ----------------------------------------------------------------------------------------------------------
const grid = x => `<svg viewBox="0 0 30 30" aria-hidden="true">${x.map((v, i) => `<rect x="${i % 3 * 10 + .5}" y="${Math.floor(i / 3) * 10 + .5}" width="9" height="9" class="${v ? 'on' : ''}"/>`).join('')}</svg>`;
function buildData() {
  const box = $('[data-data]');
  if (task.name === 'see') {
    $('[data-data-title]').textContent = 'Its eight training pictures';
    box.innerHTML = `<div class="pictures">${task.examples.map((e, i) => `<button type="button" data-example="${i}" aria-label="${task.outputs[e.target]} line, picture ${i + 1}">${grid(e.x)}<span></span></button>`).join('')}</div>
<h3>Your own picture</h3><div class="own">${Array.from({ length: 9 }, (_, i) => `<button type="button" data-pixel="${i}" aria-pressed="false" aria-label="pixel ${i + 1}"></button>`).join('')}</div><p class="note" data-note></p>`;
  } else if (task.name === 'read') {
    $('[data-data-title]').textContent = 'Its training sentence';
    box.innerHTML = `<form data-sentence><label class="sr" for="sentence">Training sentence</label><input id="sentence" maxlength="120" autocomplete="off" spellcheck="false" value="${esc(sentence)}"><button type="submit">Use it</button></form>
<ol class="pairs">${task.examples.map((e, i) => `<li><button type="button" data-example="${i}">${esc(e.from)} → ${esc(task.outputs[e.target])} <span></span></button></li>`).join('')}</ol><h3>It writes</h3><p class="writes" data-writes></p><p class="note" data-note>Type your own: up to ${MOST_WORDS} different words, with some repeated.</p>`;
  } else {
    $('[data-data-title]').textContent = 'The pole, driven by the network now';
    box.innerHTML = '<canvas data-pole width="520" height="300" role="img" aria-label="A cart balancing a pole"></canvas><p class="note" data-note></p>';
  }
}
function drawData() {
  if (task.examples) $$('[data-example]').forEach((b, i) => {
    const e = task.examples[i], p = forward(net, e.x).p[e.target];
    b.lastElementChild.textContent = num(p, 2);
    b.classList.toggle('is-right', p > .5);
    b.classList.toggle('is-now', now() === e);
  });
  if (task.name === 'see') {
    const x = now().x, seen = forward(net, x), top = seen.p.indexOf(Math.max(...seen.p));
    $$('[data-pixel]').forEach((b, i) => b.setAttribute('aria-pressed', String(Boolean(x[i]))));
    $('[data-note]').textContent = `Click the squares. It says ${task.outputs[top]}, ${Math.round(seen.p[top] * 100)}% sure.${now().target === null ? ' It never saw this one.' : ''}`;
  }
  if (task.name === 'read' && (!written || steps % 5 === 0)) { written = write(net, task, Math.random, 10).join(' '); $('[data-writes]').textContent = `${written} …`; }
}
function drawPole() {
  const c = $('[data-pole]').getContext('2d'), w = 520, h = 300, s = step?.example && task.name === 'act' ? { x: step.example.x[0] * 2.4, angle: step.example.x[2] * .2 } : pole;
  const x = w / 2 + s.x / 2.4 * (w / 2 - 44), y = 236;
  c.fillStyle = '#0e0d1f'; c.fillRect(0, 0, w, h);
  c.strokeStyle = '#46426e'; c.lineWidth = 2; c.beginPath(); c.moveTo(20, y + 17); c.lineTo(w - 20, y + 17); c.moveTo(44, y + 8); c.lineTo(44, y + 26); c.moveTo(w - 44, y + 8); c.lineTo(w - 44, y + 26); c.stroke();
  c.fillStyle = '#b6b2c8'; c.fillRect(x - 32, y - 14, 64, 28);
  c.strokeStyle = '#ffb469'; c.lineWidth = 9; c.beginPath(); c.moveTo(x, y - 14); c.lineTo(x + Math.sin(s.angle) * 180, y - 14 - Math.cos(s.angle) * 180); c.stroke();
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
  $('[data-note]').textContent = `Up for ${poleTime.toFixed(1)} s. Last time: ${longest ? `${longest.toFixed(1)} s${longest >= LONGEST * STEP - .01 ? ', the most there is' : ''}` : 'not yet'}. The score is the mean of six test starts.`;
}

// ---- The network ------------------------------------------------------------------------------------------------------------
const all = () => ['A', 'B'].flatMap(layer => net[layer].flatMap((row, to) => row.map((_, from) => ({ layer, to, from }))));
const same = (a, b) => a.layer === b.layer && a.to === b.to && a.from === b.from;
const brief = s => (netSvg.clientWidth < 520 && s.length > 10 ? `${s.slice(0, 8)}…` : s);
const nameOf = ({ layer, to, from }) => (layer === 'A' ? `${task.inputs[from]} → h${to + 1}` : `h${from + 1} → ${task.outputs[to]}`);
function buildNet() {
  const narrow = netSvg.clientWidth < 520, W = narrow ? 360 : 640, H = Math.max(320, Math.max(task.inputs.length, task.outputs.length) * 40 + 20), r = narrow ? 14 : 16;
  const xs = narrow ? [84, 186, 266] : [120, 310, 480], ys = n => Array.from({ length: n }, (_, i) => H / 2 + (i - (n - 1) / 2) * Math.min(n > 5 ? 40 : 66, (H - 40) / n));
  shape = { W, H, in: ys(task.inputs.length).map(y => [xs[0], y]), hid: ys(HIDDEN).map(y => [xs[1], y]), out: ys(task.outputs.length).map(y => [xs[2], y]), r, bar: W - xs[2] - r - 12 };
  netSvg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const edge = e => { const [a, b] = ends(e); return `<path d="M${a[0]} ${a[1]}L${b[0]} ${b[1]}"/>`; };
  const node = ([x, y], kind) => `<g class="${kind}"><circle cx="${x}" cy="${y}" r="${r}"/><text x="${x}" y="${y + 4}">0</text></g>`;
  netSvg.innerHTML = `<g class="edges">${all().map(edge).join('')}</g><path class="picked"/>
${shape.in.map((p, i) => node(p, 'in') + `<text class="name left" x="${p[0] - r - 8}" y="${p[1] + 4}">${esc(brief(task.inputs[i]))}</text>`).join('')}
${shape.hid.map((p, i) => node(p, 'hid') + `<text class="name mid" x="${p[0]}" y="${p[1] - r - 5}">h${i + 1}</text>`).join('')}
${shape.out.map((p, i) => node(p, 'out') + `<text class="name" x="${p[0] + r + 8}" y="${p[1] - 2}">${esc(brief(task.outputs[i]))}</text><rect class="track" x="${p[0] + r + 8}" y="${p[1] + 5}" width="${shape.bar}" height="6"/><rect class="chance" x="${p[0] + r + 8}" y="${p[1] + 5}" height="6"/>`).join('')}`;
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
  const top = g ? Math.max(1e-9, ...edges.map(q => Math.abs(g[q.layer][q.to][q.from]))) : 1;
  edges.forEach((q, i) => {
    const v = g ? -g[q.layer][q.to][q.from] / top * 3 : net[q.layer][q.to][q.from], p = paths[i];
    p.setAttribute('stroke-width', (.4 + Math.min(4, Math.abs(v)) * 1.5).toFixed(2));
    p.setAttribute('class', v < 0 ? 'neg' : 'pos');
  });
  netSvg.dataset.phase = PHASES[phase] || ''; netSvg.classList.toggle('is-slopes', Boolean(g));
  const [a, b] = ends(picked);
  netSvg.querySelector('.picked').setAttribute('d', `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`);
  const fill = (kind, values, d) => netSvg.querySelectorAll(`.${kind}`).forEach((n, i) => {
    const v = values[i]; n.lastElementChild.textContent = v === 0 || Math.abs(v) >= .995 ? num(v, 0) : num(v, d).replace('0.', '.');
    n.firstElementChild.style.fill = `color-mix(in srgb, ${v < 0 ? '#ffb469' : '#39f0a6'} ${Math.round(Math.min(1, Math.abs(v)) * 60)}%, #0e0d1f)`;
  });
  fill('in', e.x, 1); fill('hid', seen.h, 1); fill('out', seen.p, 2);
  netSvg.querySelectorAll('.chance').forEach((n, i) => n.setAttribute('width', (seen.p[i] * shape.bar).toFixed(1)));
  netSvg.querySelectorAll('.out').forEach((n, i) => n.classList.toggle('is-target', i === e.target));
  slider.value = net[picked.layer][picked.to][picked.from]; $('[data-weight]').textContent = num(net[picked.layer][picked.to][picked.from], 2);
  $('[data-weight-name]').textContent = nameOf(picked);
}

// ---- The maths, for the chosen weight -----------------------------------------------------------------------------------------
function drawMaths() {
  const e = now(), used = phase === 3 && step ? step.before : net, seen = phase >= 0 && step ? step.seen : forward(net, e.x), { layer, to, from } = picked;
  const w = used[layer][to][from], row = used[layer][to], input = layer === 'A' ? e.x : seen.h, bias = used[layer === 'A' ? 'a' : 'b'][to];
  const terms = row.map((v, i) => [v, input[i], i]).filter(([, x, i]) => x !== 0 || i === from).map(([v, x, i]) => (i === from ? `<b>${num(v, 2)}×${num(x, 2)}</b>` : `${num(v, 2)}×${num(x, 2)}`)).join(' + ');
  const sum = terms + ` + bias ${num(bias, 2)}`, out = {};
  out.forward = layer === 'A' ? `h${to + 1} = tanh(${sum}) = ${num(seen.h[to])}` : `“${esc(task.outputs[to])}” gets softmax(${sum}) = ${num(seen.p[to])}`;
  const running = last && last.picked && same(last.picked, picked) && step === null;
  if (running) {
    const slope = last.gradient[layer][to][from], what = task.name === 'act' ? `${last.batch} moves` : `${last.batch} examples`;
    out.loss = `mean over ${what} = ${num(last.loss)}`;
    out.backward = `mean slope over ${what} = <b>${num(slope, 4)}</b>`;
    out.check = last.slope === undefined ? '…' : `every third step, by moving this weight ±0.0001: ${num(last.slope, 4)}; backprop said ${num(last.checked, 4)}`;
    out.update = `w = ${num(last.w)} − ${rate()} × ${num(slope, 4)} = <b>${num(last.w - rate() * slope)}</b>`;
  } else if (e.target === null) {
    out.loss = task.name === 'act' ? 'not known yet: the reward comes when the round is over' : 'none: this picture has no label, so there is nothing to learn from it';
    out.backward = out.check = out.update = '–';
  } else {
    const g = backward(used, seen, e.target, e.reward), slope = g[layer][to][from], blame = layer === 'A' ? g.a[to] : g.b[to];
    out.loss = `${e.reward === 1 ? '' : `${num(e.reward, 2)} × `}−log(chance of “${esc(task.outputs[e.target])}”) = ${e.reward === 1 ? '' : `${num(e.reward, 2)} × `}−log(${num(seen.p[e.target])}) = ${num(loss(seen.p, e.target, e.reward))}`;
    // the chain rule, with its numbers: the error at an output, or at a hidden unit from all the outputs it feeds
    const why = layer === 'B' ? `${num(seen.p[to])} − ${to === e.target ? 1 : 0}` : `(1 − ${num(Math.abs(seen.h[to]), 2)}²) × (${used.B.map((r, k) => `${num(r[to], 2)}×${num(g.b[k] / (e.reward || 1), 2)}`).join(' + ')})`;
    out.backward = `error at ${layer === 'A' ? `h${to + 1}` : `“${esc(task.outputs[to])}”`} = ${e.reward === 1 ? '' : `${num(e.reward, 2)} × `}${why} = ${num(blame, 4)}<br>slope = error at ${layer === 'A' ? `h${to + 1}` : `“${esc(task.outputs[to])}”`} × ${layer === 'A' ? esc(task.inputs[from]) : `h${from + 1}`} = ${num(blame, 4)} × ${num(input[from], 3)} = <b>${num(slope, 4)}</b>`;
    out.check = `moving this weight ±0.0001 and measuring the loss gives ${num(nudge(copy(used), [e], picked), 4)}`;
    out.update = `w = ${num(w)} − ${rate()} × ${num(slope, 4)} = <b>${num(w - rate() * slope)}</b>`;
  }
  for (const line of $$('[data-line]')) {
    line.lastElementChild.innerHTML = out[line.dataset.line];
    line.classList.toggle('is-now', PHASES[phase] === line.dataset.line || (phase === 2 && line.dataset.line === 'check'));
  }
  for (const f of $$('[data-fn]')) {
    const on = PHASES[phase] === f.dataset.fn;
    if (on && !f.classList.contains('is-now')) f.parentElement.scrollTop = f.offsetTop - f.parentElement.offsetTop - 12;
    f.classList.toggle('is-now', on);
  }
}

// ---- The chart ------------------------------------------------------------------------------------------------------------
function drawChart() {
  const timed = lines.you.length > 0, xMax = timed ? SECONDS : Math.max(40, lines.algo.at(-1)?.[0] || 0);
  const points = [...lines.you, ...lines.algo].map(p => p[1]).filter(Number.isFinite), yMax = task.lower ? Math.max(1.2, Math.min(6, Math.max(...points, 0) * 1.08)) : 10.5;
  const X = v => 30 + v / xMax * 320, Y = v => 150 - Math.min(yMax, v) / yMax * 140;
  const line = (set, name) => (set.length ? `<polyline class="${name}" points="${set.map(([x, y]) => `${X(x).toFixed(1)},${Y(Number.isFinite(y) ? y : yMax).toFixed(1)}`).join(' ')}"/>` : '');
  const marks = task.lower ? [0, 1, 2, 3, 4, 5].filter(v => v <= yMax) : [0, 5, 10];
  chartSvg.innerHTML = `${marks.map(v => `<path class="mark" d="M30 ${Y(v)}H350"/><text x="24" y="${Y(v) + 4}" class="left">${v}</text>`).join('')}
${task.lower && task.floor > .01 ? `<path class="floor" d="M30 ${Y(task.floor)}H350"/><text x="350" y="9" class="left">dashed: best possible from one word, ${num(task.floor, 2)}</text>` : ''}
<text x="30" y="167">0</text><text x="350" y="167" class="left">${timed ? `${SECONDS} s` : `${xMax} steps`}</text>${line(lines.you, 'you')}${line(lines.algo, 'algo')}`;
}

// ---- By hand -----------------------------------------------------------------------------------------------------------------
function setWeight(v) {
  net[picked.layer][picked.to][picked.from] = Math.max(-6, Math.min(6, v));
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
for (const type of ['pointerup', 'pointercancel']) netSvg.addEventListener(type, () => { drag = null; });
slider.addEventListener('input', () => { if (mode === 'algo' || mode === 'tour') dirty = true; else setWeight(Number(slider.value)); });
const move = by => { const list = all(), i = list.findIndex(e => same(e, picked)); picked = list[(i + by + list.length) % list.length]; last = null; dirty = true; };
$('[data-prev]').addEventListener('click', () => move(-1));
$('[data-next]').addEventListener('click', () => move(1));

$$('[data-task]').forEach(b => b.addEventListener('click', () => { stop(); choose(b.dataset.task); say('Step through it, run it, or race it.'); }));
$('[data-race]').addEventListener('click', race);
$('[data-tour]').addEventListener('click', startTour);
$('[data-step]').addEventListener('click', next);
$('[data-run]').addEventListener('click', run);
$('[data-fresh]').addEventListener('click', () => { stop(); again(); say('New random weights: it knows nothing.'); });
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
  if (!read(text)) { $('[data-note]').textContent = `That has ${new Set(splitWords(text)).size} different words. It needs 2 to ${MOST_WORDS}, and at least 3 words in all.`; return; }
  sentence = text; stop(); choose('read'); say('New sentence, new network. Run it.');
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
  tick(dt);
  if (task.name === 'act') { movePole(dt); drawPole(); if (!step) { drawNet(); drawMaths(); } }
  if (!dirty) return;
  dirty = false;
  drawNet(); drawMaths(); drawData(); drawChart();
}
choose('see');
say('Drag any line to change its weight, step through the maths, or race it.');
requestAnimationFrame(frame);
if (new URLSearchParams(location.search).get('demo') === '1') startTour();
