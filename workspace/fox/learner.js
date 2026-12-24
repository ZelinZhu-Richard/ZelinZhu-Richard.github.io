// How the fox learns: reinforcement learning at its smallest, a contextual bandit. The state is the sign it sees, the
// actions are its five tricks, and the reward is what you say. For each trick it keeps a Gaussian process over signs: how
// much reward it expects there, and how unsure it is. To act, it draws one guess per trick from those beliefs and does the
// trick with the best guess (Thompson sampling), so it explores while it is unsure and stops when it is not. Signs that
// look alike share what was learned about them (the kernel), so no list of signs exists anywhere.
import { TRICKS } from './language.js';
import { normalDraw, random } from './random.js';

export const PRIOR = .5;                                        // how far from 0 a reward may be, before anything is learned
export const NOISE = .2;                                        // how much one word may be off
export const REACH = Object.freeze({ hand: .55, line: .44 });    // how different two signs may be and still count as alike

/** How alike two signs are, 0 to 1. A hand and a drawn line are never alike. */
export function alike(a, b) {
  if (a.kind !== b.kind || a.x.length !== b.x.length) return 0;
  let d = 0;
  for (let i = 0; i < a.x.length; i++) d += (a.x[i] - b.x[i]) ** 2;
  return Math.exp(-d / (2 * REACH[a.kind] ** 2));
}

/** Solves A x = b for a symmetric positive matrix (Cholesky). b: one or more right-hand sides. */
function solve(A, sides) {
  const n = A.length, L = A.map(row => row.map(() => 0));
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
    let v = A[i][j];
    for (let k = 0; k < j; k++) v -= L[i][k] * L[j][k];
    L[i][j] = i === j ? Math.sqrt(Math.max(v, 1e-9)) : v / L[j][j];
  }
  return sides.map(b => {
    const y = [], x = [];
    for (let i = 0; i < n; i++) { let v = b[i]; for (let k = 0; k < i; k++) v -= L[i][k] * y[k]; y[i] = v / L[i][i]; }
    for (let i = n - 1; i >= 0; i--) { let v = y[i]; for (let k = i + 1; k < n; k++) v -= L[k][i] * x[k]; x[i] = v / L[i][i]; }
    return x;
  });
}

// The same 800 draws every time, so the bars on the page move only when a belief does.
const fixed = random(2026);
const DRAWS = Array.from({ length: 800 }, () => TRICKS.map(() => normalDraw(fixed)));

export class Learner {
  constructor({ rand = Math.random } = {}) { this.rand = rand; this.memory = []; }

  /** What it expects of each trick for this sign: { mean, sd }, in reward. */
  believe(sign) {
    return TRICKS.map(trick => {
      const seen = this.memory.filter(m => m.trick === trick);
      if (!seen.length) return { mean: 0, sd: PRIOR };
      const near = seen.map(m => PRIOR ** 2 * alike(m.sign, sign));
      const A = seen.map((a, i) => seen.map((b, j) => PRIOR ** 2 * alike(a.sign, b.sign) + (i === j ? NOISE ** 2 : 0)));
      const [alpha, beta] = solve(A, [seen.map(m => m.reward), near]);
      const mean = near.reduce((sum, k, i) => sum + k * alpha[i], 0);
      const left = PRIOR ** 2 - near.reduce((sum, k, i) => sum + k * beta[i], 0);
      return { mean, sd: Math.sqrt(Math.max(left, 1e-6)) };
    });
  }

  /** The chance of each trick for this sign: how often its guess would be the best one. */
  policy(sign) {
    const b = this.believe(sign), wins = TRICKS.map(() => 0);
    for (const z of DRAWS) {
      let best = 0, top = -Infinity;
      for (let i = 0; i < b.length; i++) { const v = b[i].mean + b[i].sd * z[i]; if (v > top) { top = v; best = i; } }
      wins[best]++;
    }
    return wins.map(n => n / DRAWS.length);
  }

  /** One trick, chosen by one draw. */
  act(sign) {
    const guesses = this.believe(sign).map(({ mean, sd }) => mean + sd * normalDraw(this.rand));
    return TRICKS[guesses.indexOf(Math.max(...guesses))];
  }

  learn(sign, trick, reward) {
    this.memory.push({ sign: { kind: sign.kind, x: [...sign.x] }, trick, reward: Math.max(-1, Math.min(1, reward)) });
    if (this.memory.length > 120) this.memory.shift();
  }
}
