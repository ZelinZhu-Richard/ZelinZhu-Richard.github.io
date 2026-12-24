// A round that plays itself, for the demo on the page and the picture on Art: three made-up hands, and answers a person
// might type. Everything after that is the real thing: the signs are read, the answers heard and the fox taught.
import { TRICKS } from './language.js';
import { HANDS, hand } from './hands.js';

const YES = ['yes!', 'good fox!', 'perfect!', 'nailed it', 'that is it, well done'];
const NO = [w => `no, ${w}`, w => `not that, ${w}`, w => `wrong! try a ${w}`, w => `nope, ${w} please`];
const OTHER = { jump: 'hop', spin: 'twirl', sit: 'sit down', howl: 'howl', sleep: 'nap' };
const shuffle = (list, rand) => list.map(v => [rand(), v]).sort((a, b) => a[0] - b[0]).map(([, v]) => v);
export const SETS = Object.freeze([['peace', 'open', 'fist'], ['horns', 'open', 'thumb'], ['call', 'peace', 'fist'], ['point', 'open', 'call']]);

/** Which hands mean which tricks this time. */
export function script(rand = Math.random, names = SETS[Math.floor(rand() * SETS.length)]) {
  const tricks = shuffle(TRICKS, rand);
  return names.map((name, i) => ({ name, want: tricks[i % tricks.length] }));
}
/** What to answer when the fox does `did` and `want` was meant. */
export function answer(did, want, rand = Math.random) {
  if (did === want) return YES[Math.floor(rand() * YES.length)];
  return NO[Math.floor(rand() * NO.length)](rand() < .4 ? OTHER[want] : want);
}
/** A hand on its way from one shape to another, t from 0 to 1, with the small tremble of a real one. */
export function between(from, to, t, time = 0, place = {}) {
  const a = HANDS[from] || HANDS[to], b = HANDS[to], m = (x, y) => x + (y - x) * t;
  return hand({ bends: b.bends.map((v, i) => m(a.bends[i], v)), spread: m(a.spread, b.spread), turn: m(a.turn || 0, b.turn || 0) + Math.sin(time * 1.9) * .03, at: [.5 + Math.sin(time * 1.3) * .008, .76 + Math.cos(time * 1.7) * .008], size: .3, ...place });
}
