// Three jobs for one network. Each gives it numbers in and a target; only where the target comes from differs: a label
// (see), the next word (read), or the network's own move, weighted by how well it went (act).
import { forward, meanGradient, meanLoss, update } from './net.js';

export const HIDDEN = 4;

// ---- See: nine pixels in, which kind of line ---------------------------------------------------------------------------
const PICTURES = [
  ['100100100', 0], ['010010010', 0], ['001001001', 0],
  ['111000000', 1], ['000111000', 1], ['000000111', 1],
  ['100010001', 2], ['001010100', 2],
];
export function see() {
  const examples = PICTURES.map(([bits, target]) => ({ x: [...bits].map(Number), target, reward: 1 }));
  return {
    name: 'see', rate: 1, goal: .05, inputs: Array.from({ length: 9 }, (_, i) => `px${i + 1}`), outputs: ['vertical', 'horizontal', 'diagonal'],
    examples, unit: 'loss', lower: true, floor: 0,
    batch: () => examples,
    measure: net => meanLoss(net, examples),
  };
}

// ---- Read: the word before in, the next word out -------------------------------------------------------------------------
export const SENTENCE = 'the more you learn the more you know';
export const MOST_WORDS = 7;
export const splitWords = text => text.toLowerCase().replace(/[’‘]/g, "'").match(/[\p{L}\p{N}']+/gu) || [];
/** A task from one sentence, or null when it has too few words or more different ones than the network has places. */
export function read(text = SENTENCE) {
  const line = splitWords(text), words = [...new Set(line)];
  if (line.length < 3 || words.length < 2 || words.length > MOST_WORDS || line.length > 40) return null;
  const x = w => words.map(v => (v === w ? 1 : 0));
  const examples = line.slice(1).map((w, i) => ({ x: x(line[i]), target: words.indexOf(w), reward: 1, from: line[i] }));
  // The best any guess from one word can do: how undecided the sentence itself is.
  let floor = 0;
  for (const e of examples) { const same = examples.filter(o => o.from === e.from); floor -= Math.log(same.filter(o => o.target === e.target).length / same.length) / examples.length; }
  return {
    name: 'read', rate: 1, goal: floor + .05, inputs: words, outputs: words, line, examples, unit: 'loss', lower: true, floor,
    batch: () => examples,
    measure: net => meanLoss(net, examples),
  };
}
/** Lets the network write: from a word, its next word by chance, and so on. */
export function write(net, task, rand, count = 9) {
  let at = 0;
  const out = [task.inputs[0]];
  while (out.length < count) {
    const { p } = forward(net, task.inputs.map((_, i) => (i === at ? 1 : 0)));
    let r = rand(); at = p.length - 1;
    for (let k = 0; k < p.length; k++) if ((r -= p[k]) <= 0) { at = k; break; }
    out.push(task.outputs[at]);
  }
  return out;
}

// ---- Act: a pole on a cart, push left or right ---------------------------------------------------------------------------
// The classic cart-pole (Barto, Sutton and Anderson, 1983), with its usual sizes; a move every 0.02 s.
export const STEP = .02, LONGEST = 500;
export const start = rand => ({ x: (rand() - .5) * .1, v: (rand() - .5) * .1, angle: (rand() - .5) * .1, spin: (rand() - .5) * .1 });
export function push(s, right) {
  const cos = Math.cos(s.angle), sin = Math.sin(s.angle), force = right ? 10 : -10;
  const t = (force + .05 * s.spin * s.spin * sin) / 1.1;
  const turn = (9.8 * sin - cos * t) / (.5 * (4 / 3 - .1 * cos * cos / 1.1)), go = t - .05 * turn * cos / 1.1;
  return { x: s.x + STEP * s.v, v: s.v + STEP * go, angle: s.angle + STEP * s.spin, spin: s.spin + STEP * turn };
}
export const fallen = s => Math.abs(s.x) > 2.4 || Math.abs(s.angle) > .2095;
export const senses = s => [s.x / 2.4, s.v / 2, s.angle / .2, s.spin / 2];

/** Plays some rounds by chance and turns every move into an example: the move it made, weighted by how it went from there. */
export function rounds(net, rand, count = 8) {
  const all = [];
  for (let n = 0; n < count; n++) {
    const moves = [];
    let s = start(rand);
    while (moves.length < LONGEST && !fallen(s)) {
      const x = senses(s), { p } = forward(net, x), target = rand() < p[0] ? 0 : 1;
      moves.push({ x, target }); s = push(s, target === 1);
    }
    let after = 0;
    for (let i = moves.length - 1; i >= 0; i--) moves[i].reward = after = 1 + .97 * after;
    all.push(...moves);
  }
  const mean = all.reduce((sum, m) => sum + m.reward, 0) / all.length, spread = Math.sqrt(all.reduce((sum, m) => sum + (m.reward - mean) ** 2, 0) / all.length) || 1;
  for (const m of all) m.reward = (m.reward - mean) / spread;       // better than usual: above 0. Worse: below.
  return all;
}
export function act(rand) {
  const starts = [[.04, 0, .03, 0], [-.04, 0, -.03, 0], [0, .05, -.04, 0], [0, -.05, .04, 0], [.02, .02, .01, -.05], [-.02, -.02, -.01, .05]].map(([x, v, angle, spin]) => ({ x, v, angle, spin }));
  return {
    name: 'act', rate: 1.2, goal: 9.9, inputs: ['position', 'speed', 'tilt', 'spin'], outputs: ['push left', 'push right'], unit: 'seconds', lower: false, floor: LONGEST * STEP,
    batch: net => rounds(net, rand),
    /** Seconds it balances, taking its likelier move each time: the mean of six fixed starts, ten seconds at most. */
    measure(net) {
      let moves = 0;
      for (let s of starts) for (let i = 0; i < LONGEST && !fallen(s); i++) { s = push(s, forward(net, senses(s)).p[1] > .5); moves++; }
      return moves / starts.length * STEP;
    },
  };
}

/** One step of learning, the same for all three. Returns what it used, for the page to show. */
export function learn(net, task, rate = task.rate) {
  const batch = task.batch(net), gradient = meanGradient(net, batch);
  update(net, gradient, rate);
  return { batch, gradient };
}
