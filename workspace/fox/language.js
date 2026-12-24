// What the fox hears. A small neural network, trained for this game (train/), reads a sentence and answers two things:
// how it feels (praise, scolding or neither) and which trick it asks for, if any. It runs here, in the page.
//
// Each word becomes a vector: the mean of the vectors of its letter triples and of the word itself, looked up by hash, so
// a typo still lands near the word it was meant to be. A convolution reads three words at a time, which is how "not bad"
// and "don't spin" come out right; the strongest response of each filter goes to the two answers.
import model from './model.js';

export const FEELINGS = Object.freeze(['praise', 'scold', 'other']);
export const TRICKS = Object.freeze(['jump', 'spin', 'sit', 'howl', 'sleep']);
export const ASKS = Object.freeze([...TRICKS, 'none']);
export const LIMIT = 16;                                        // words read; a longer sentence keeps its first ones
export const SHAPE = Object.freeze({ buckets: 1536, size: 24, filters: 48, width: 3 });

/** A sentence's words, with "|" for a pause between two of them: "no, spin" and "don't. jump" need theirs. */
export const words = text => (String(text).toLowerCase().replace(/[’‘]/g, "'").match(/[\p{L}\p{N}]+(?:'[\p{L}]+)*|[,.!?;:…—-]+/gu) || [])
  .map(w => (/^[\p{L}\p{N}]/u.test(w) ? w : '|'))
  .filter((w, i, all) => w !== '|' || (i > 0 && i < all.length - 1 && all[i - 1] !== '|'))
  .slice(0, LIMIT);

const hash = text => { let h = 2166136261; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619); return ((h ^ (h >>> 15)) >>> 0) % SHAPE.buckets; };
/** A word's rows in the table: the word itself (counted twice) and each three letters of it, with its ends marked. */
export function pieces(word) {
  const w = `<${word}>`;
  const list = [hash(w), hash(w)];
  if (word.length > 2) for (let i = 0; i + 3 <= w.length; i++) list.push(hash(`#${w.slice(i, i + 3)}`));
  return list;
}

function unpack({ data, scale }) {
  const bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0));
  return Float32Array.from(new Int8Array(bytes.buffer), v => v * scale);
}
let net;
const load = () => (net ||= Object.fromEntries(Object.entries(model.weights).map(([name, w]) => [name, unpack(w)])));

export function softmax(z) {
  const top = Math.max(...z);
  const e = z.map(v => Math.exp(v - top));
  const sum = e.reduce((a, b) => a + b, 0);
  return e.map(v => v / sum);
}

/** The network's two answers, as probabilities, for a list of words. weights: the trainer passes its own. */
export function read(list, weights = load()) {
  const { size, filters, width } = SHAPE;
  const { table, conv, bias, feel, feelBias, ask, askBias } = weights;
  const n = Math.max(1, list.length), pad = width - 1;
  const x = new Float64Array((n + 2 * pad) * size);
  list.forEach((word, i) => { const rows = pieces(word); for (const r of rows) for (let d = 0; d < size; d++) x[(i + pad) * size + d] += table[r * size + d] / rows.length; });
  const top = new Float64Array(filters);
  for (let at = 0; at < n + pad; at++) for (let f = 0; f < filters; f++) {
    let v = bias[f];
    for (let k = 0; k < width * size; k++) v += conv[f * width * size + k] * x[at * size + k];
    if (v > top[f]) top[f] = v;                                 // max over places of relu
  }
  const head = (w, b) => softmax(Array.from(b, (v, c) => { for (let f = 0; f < filters; f++) v += w[c * filters + f] * top[f]; return v; }));
  return { feel: head(feel, feelBias), ask: head(ask, askBias) };
}

/**
 * Reads a sentence. reward runs from -1 (scolding) to 1 (praise): the two probabilities, one minus the other. trick is
 * the trick it asks for, or null. words says how much each word moved the answer: the change when that word is left out,
 * or, when no single word was needed ("that is it, well done"), what the word says on its own.
 */
export function hear(text) {
  const list = words(text);
  if (!list.length) return { reward: 0, trick: null, sure: 0, words: [], heard: false };
  const { feel, ask } = read(list);
  const reward = feel[0] - feel[1];
  const best = ask.indexOf(Math.max(...ask));
  const trick = ASKS[best] === 'none' || ask[best] < .5 ? null : ASKS[best];
  const weigh = list.map((word, i) => {
    if (word === '|') return null;
    if (list.length === 1) return { word, feel: reward, ask: trick ? ask[best] : 0 };
    const without = read(list.filter((_, j) => j !== i));
    return { word, feel: reward - (without.feel[0] - without.feel[1]), ask: trick ? ask[best] - without.ask[best] : 0 };
  }).filter(Boolean);
  if (Math.abs(reward) >= .3 && !weigh.some(w => w.feel * Math.sign(reward) > .25)) for (const w of weigh) { const alone = read([w.word]).feel; w.feel = alone[0] - alone[1]; }
  return { reward, trick, sure: trick ? ask[best] : 0, words: weigh, heard: Boolean(trick) || Math.abs(reward) >= .3 };
}
