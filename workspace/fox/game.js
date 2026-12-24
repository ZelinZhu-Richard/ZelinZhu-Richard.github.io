// The game's rules, with no page in them: thirty seconds from the first sign to teach the fox three signs.
import { hear, TRICKS } from './language.js';
import { alike, Learner } from './learner.js';

export const SECONDS = 30;
export const GOAL = 3;
export const SURE = .75;                                        // learned: praised, and at least this likely to do it again
const SAME = .45;                                               // alike enough to be shown as one sign on the page

/**
 * Turns one answer into lessons, [trick, reward] pairs. Naming a trick is the strongest answer: it is the one you want,
 * so it is rewarded and what the fox did is not. "no spin" right after a spin only scolds the spin.
 */
export function lessons(tried, { reward, trick, heard }) {
  if (!heard) return [];
  if (!trick) return [[tried, reward]];
  if (trick === tried) return [[tried, reward <= -.3 ? reward : Math.max(reward, .8)]];
  return [[tried, Math.min(reward, -.6)], [trick, 1]];
}

export class Game {
  constructor({ rand = Math.random, seconds = SECONDS, goal = GOAL } = {}) {
    Object.assign(this, { learner: new Learner({ rand }), seconds, goal, signs: [], now: null, started: null, ended: null, said: 0, steps: [] });
  }
  /** Seconds left; the clock starts with the first sign. */
  left(at) { return this.started === null ? this.seconds : Math.max(0, this.seconds - ((this.ended ?? at) - this.started) / 1000); }
  get learned() { return this.signs.filter(s => s.learned).length; }
  get won() { return this.learned >= this.goal; }

  /** The fox sees a sign and picks a trick. drawing: how to draw the sign again on the page. */
  show(sign, at, drawing = null) {
    if (this.ended !== null) return null;
    this.started ??= at;
    let entry = null, best = SAME;
    for (const s of this.signs) { const a = alike(s, sign); if (a > best) { best = a; entry = s; } }
    if (!entry) this.signs.push(entry = { kind: sign.kind, x: sign.x, drawing, learned: false, trick: null, tries: 0 });
    entry.tries++;
    const policy = this.learner.policy(sign);
    this.now = { entry, sign, trick: this.learner.act(sign), answered: false };
    return { entry, trick: this.now.trick, policy };
  }

  /** You answer. Returns what it heard and what it now believes about the sign, or null when there is nothing to answer. */
  say(text, at) {
    if (!this.now || this.now.answered || this.ended !== null) return null;
    const { entry, sign, trick } = this.now;
    const heard = hear(text);
    const taught = lessons(trick, heard);
    this.said++;
    if (!taught.length) return { heard, taught, entry, tried: trick, policy: this.learner.policy(sign), again: false };
    this.now.answered = true;
    for (const [t, reward] of taught) this.learner.learn(sign, t, reward);
    const policy = this.learner.policy(sign);
    const [wanted, reward] = taught.at(-1);
    entry.trick = reward > 0 ? wanted : null;
    entry.learned = wanted === trick && reward > 0 && policy[TRICKS.indexOf(trick)] >= SURE;
    this.steps.push(this.signs.map(s => this.learner.policy(s)));
    if (this.won) this.end(at);
    return { heard, taught, entry, tried: trick, policy, again: !entry.learned };
  }
  /** Ends the round when the time is up. */
  tick(at) { if (this.ended === null && this.started !== null && this.left(at) <= 0) this.end(this.started + this.seconds * 1000); return this.ended !== null; }
  end(at) { this.ended ??= at; }
}
