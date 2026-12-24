import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { backward, copy, forward, fresh, loss, meanGradient, meanLoss, nudge, size, softmax, update } from '../net.js';
import { act, fallen, HIDDEN, learn, MOST_WORDS, push, read, rounds, see, SENTENCE, write } from '../tasks.js';
import { reached, verdict } from '../race.js';
import { backpropPage, HOW } from '../page.mjs';

/** Repeatable random numbers from 0 to 1 (mulberry32). */
function random(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const net = (task, rand) => fresh(task.inputs.length, HIDDEN, task.outputs.length, rand);

test('forward and loss, worked out by hand', () => {
  const small = { A: [[1, -2]], a: [.5], B: [[2], [0]], b: [0, 1] }, h = Math.tanh(1 * 3 - 2 * 1 + .5);
  const seen = forward(small, [3, 1]);
  assert.ok(Math.abs(seen.h[0] - h) < 1e-12);
  const p = Math.exp(2 * h) / (Math.exp(2 * h) + Math.E);
  assert.ok(Math.abs(seen.p[0] - p) < 1e-12);
  assert.ok(Math.abs(loss(seen.p, 0) + Math.log(p)) < 1e-12);
  assert.deepEqual(softmax([1000, 1000]), [.5, .5], 'large sums do not overflow');
});

test('backpropagation gives the slope that nudging every weight gives, in all three jobs', () => {
  const rand = random(3);
  for (const task of [see(), read(), act(rand)]) {
    const n = net(task, rand), batch = task.batch(n).slice(0, 60), g = meanGradient(n, batch);
    for (const layer of ['A', 'B']) n[layer].forEach((row, to) => row.forEach((_, from) => {
      const slope = nudge(n, batch, { layer, to, from });
      assert.ok(Math.abs(slope - g[layer][to][from]) < 1e-6, `${task.name} ${layer}[${to}][${from}]: ${slope} and ${g[layer][to][from]}`);
    }));
    for (const v of ['a', 'b']) n[v].forEach((was, j) => {
      n[v][j] = was + 1e-4; const up = meanLoss(n, batch); n[v][j] = was - 1e-4; const down = meanLoss(n, batch); n[v][j] = was;
      assert.ok(Math.abs((up - down) / 2e-4 - g[v][j]) < 1e-6, `${task.name} ${v}[${j}]`);
    });
  }
});

test('an update goes against the slope, and a copy is left alone', () => {
  const task = see(), n = net(task, random(1)), was = copy(n), e = task.examples[0], g = backward(n, forward(n, e.x), e.target);
  update(n, g, .1);
  assert.ok(Math.abs(n.A[1][0] - (was.A[1][0] - .1 * g.A[1][0])) < 1e-12);
  assert.ok(loss(forward(n, e.x).p, e.target) < loss(forward(was, e.x).p, e.target));
  assert.equal(size(n), 55);
});

test('it learns to see and to read within a turn of the race, from any start', () => {
  for (const make of [see, read]) for (let seed = 1; seed <= 20; seed++) {
    const task = make(), n = net(task, random(seed));
    let steps = 0;
    while (steps < 150 && !reached(task, task.measure(n))) { learn(n, task); steps++; }
    assert.ok(reached(task, task.measure(n)), `${task.name}, start ${seed}: ${task.measure(n)}`);
  }
});

test('it learns to balance the pole within a turn, nearly always', () => {
  let done = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const rand = random(seed), task = act(rand);
    let n; do n = net(task, rand); while (task.measure(n) > 2);
    for (let steps = 0; steps < 150 && !reached(task, task.measure(n)); steps++) learn(n, task);
    done += reached(task, task.measure(n));
  }
  assert.ok(done >= 10, `${done} of 12`);
});

test('the pole falls when nothing holds it, and rewards are weighed against the usual', () => {
  let s = { x: 0, v: 0, angle: .02, spin: 0 }, moves = 0;
  while (!fallen(s)) { s = push(s, false); moves++; }
  assert.ok(moves < 60 && s.angle > 0, 'pushed left, it falls to the right');
  const rewards = rounds(net(act(random(5)), random(5)), random(5)).map(m => m.reward);
  assert.ok(Math.abs(rewards.reduce((a, b) => a + b, 0) / rewards.length) < 1e-9);
});

test('reading: the pairs, the best possible score and the limits of a sentence', () => {
  const task = read(SENTENCE);
  assert.deepEqual(task.inputs, ['the', 'more', 'you', 'learn', 'know']);
  assert.equal(task.examples.length, 7);
  assert.ok(Math.abs(task.floor - 2 * Math.log(2) / 7) < 1e-12, 'only “you” has two next words');
  assert.equal(read('one'), null);
  assert.equal(read('a b c d e f g h'), null, `more than ${MOST_WORDS} different words`);
  assert.ok(read('我 爱 你 我 爱 他'), 'any script with spaces');
  const said = write(net(task, random(2)), task, random(2), 12);
  assert.ok(said.length === 12 && said.every(w => task.inputs.includes(w)));
});

test('the closing words are fair', () => {
  const words = (...given) => verdict(...given).join(' ');
  const both = { steps: 40, seconds: 4, weights: 30 };
  assert.match(words(act(random(1)), { ...both, you: 10, youTook: 3, algo: 10 }), /^You were faster/);
  assert.match(words(act(random(1)), { ...both, you: 10, youTook: 9, algo: 10 }), /^Backprop was faster/);
  assert.match(words(see(), { ...both, you: .8, youTook: 15, algo: .04 }), /^Backprop wins/);
  assert.match(words(act(random(1)), { ...both, you: 7, youTook: 15, algo: 5 }), /^You beat it/);
});

test('the page: its sizes are true, it says what it leaves out, and the code it prints is the code that runs', async () => {
  const sizes = [see(), read('a b c d e f g'), act(random(1))].map(t => size(net(t, random(1))));
  assert.deepEqual([Math.min(...sizes), Math.max(...sizes)], [30, 67]);
  assert.ok(HOW[0][1].includes('30 to 67 numbers'));
  const page = backpropPage(), app = await readFile(new URL('../app.js', import.meta.url), 'utf8');
  assert.ok(app.includes('[forward, loss, backward, update].map(f =>'));
  for (const f of [forward, loss, backward, update]) assert.ok(f.toString().startsWith(`function ${f.name}(`));
  assert.ok(page.includes('What this leaves out') && page.includes('<a href="/fun/">Back to Fun</a>'));
  for (const hook of new Set([...app.matchAll(/\$\('\[data-([a-z-]+)\]'\)/g)].map(m => m[1]))) assert.ok(page.includes(`data-${hook}`) || app.includes(`data-${hook}>`) || app.includes(`data-${hook} `) || app.includes(`data-${hook}="`), hook);
});
