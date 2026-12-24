// Trains the fox's language model and writes ../model.js. Run: node workspace/fox/train/train.mjs (about a minute, no
// packages needed). The seeds are fixed, so the same corpus gives the same file. The gradients are written out by hand
// for the one network in ../language.js.
import { writeFile } from 'node:fs/promises';
import { random, normalDraw } from '../random.js';
import { corpus, normal } from './corpus.mjs';
import { DEV, TEST } from '../tests/phrases.mjs';

const { ASKS, FEELINGS, SHAPE, pieces, read, words } = await import('../language.js').catch(async error => {
  if (!/model\.js/.test(String(error.message))) throw error;
  await writeFile(new URL('../model.js', import.meta.url), 'export default { weights: {} };\n');
  return import('../language.js?again');
});
const { buckets, size, filters, width } = SHAPE;
const EPOCHS = 10, BATCH = 32, RATE = 3e-3, DROP = .25;
const rand = random(11);
const make = (n, sd) => Float64Array.from({ length: n }, () => normalDraw(rand) * sd);
const net = {
  table: make(buckets * size, .5), conv: make(filters * width * size, .12), bias: make(filters, 0),
  feel: make(FEELINGS.length * filters, .1), feelBias: make(FEELINGS.length, 0), ask: make(ASKS.length * filters, .1), askBias: make(ASKS.length, 0),
};
const held = new Set([...DEV, ...TEST].map(([t]) => normal(t)));
const strip = t => words(t).join(' ');
const heldWords = new Set([...held].map(strip));
const data = corpus().filter(d => !heldWords.has(strip(d.text)));       // a test sentence never trains the model
const examples = data.map(d => ({ words: words(d.text).map(pieces), feel: FEELINGS.indexOf(d.feeling), ask: ASKS.indexOf(d.trick) })).filter(d => d.words.length);

const grads = Object.fromEntries(Object.entries(net).map(([k, v]) => [k, new Float64Array(v.length)]));
const m = Object.fromEntries(Object.entries(net).map(([k, v]) => [k, new Float64Array(v.length)]));
const v2 = Object.fromEntries(Object.entries(net).map(([k, v]) => [k, new Float64Array(v.length)]));
let step = 0;
const pad = width - 1, span = width * size;

function learn(e) {
  const n = e.words.length;
  const x = new Float64Array((n + 2 * pad) * size);
  e.words.forEach((rows, i) => { for (const r of rows) for (let d = 0; d < size; d++) x[(i + pad) * size + d] += net.table[r * size + d] / rows.length; });
  const top = new Float64Array(filters), at = new Int32Array(filters).fill(-1);
  for (let p = 0; p < n + pad; p++) for (let f = 0; f < filters; f++) {
    let v = net.bias[f];
    for (let k = 0; k < span; k++) v += net.conv[f * span + k] * x[p * size + k];
    if (v > top[f]) { top[f] = v; at[f] = p; }
  }
  const keep = Float64Array.from(top, () => (rand() < DROP ? 0 : 1 / (1 - DROP)));
  const h = top.map((v, f) => v * keep[f]);
  const back = new Float64Array(filters);
  let loss = 0;
  for (const [w, b, target] of [['feel', 'feelBias', e.feel], ['ask', 'askBias', e.ask]]) {
    const z = Array.from(net[b], (v, c) => { for (let f = 0; f < filters; f++) v += net[w][c * filters + f] * h[f]; return v; });
    const max = Math.max(...z), ex = z.map(v => Math.exp(v - max)), sum = ex.reduce((a, c) => a + c, 0);
    loss -= Math.log(ex[target] / sum + 1e-12);
    z.forEach((_, c) => {
      const g = ex[c] / sum - (c === target ? .97 : .03 / (z.length - 1));   // a little label smoothing keeps it from being certain
      grads[b][c] += g;
      for (let f = 0; f < filters; f++) { grads[w][c * filters + f] += g * h[f]; back[f] += g * net[w][c * filters + f] * keep[f]; }
    });
  }
  const gx = new Float64Array(x.length);
  for (let f = 0; f < filters; f++) if (at[f] >= 0) {
    grads.bias[f] += back[f];
    const o = at[f] * size;
    for (let k = 0; k < span; k++) { grads.conv[f * span + k] += back[f] * x[o + k]; gx[o + k] += back[f] * net.conv[f * span + k]; }
  }
  e.words.forEach((rows, i) => { for (const r of rows) for (let d = 0; d < size; d++) grads.table[r * size + d] += gx[(i + pad) * size + d] / rows.length; });
  return loss;
}
function update(count, rate) {
  step++;
  const c1 = 1 - .9 ** step, c2 = 1 - .999 ** step;
  for (const k of Object.keys(net)) for (let i = 0; i < net[k].length; i++) {
    const g = grads[k][i] / count;
    grads[k][i] = 0;
    m[k][i] = .9 * m[k][i] + .1 * g;
    v2[k][i] = .999 * v2[k][i] + .001 * g * g;
    net[k][i] -= rate * (m[k][i] / c1 / (Math.sqrt(v2[k][i] / c2) + 1e-8) + (k.endsWith('ias') ? 0 : 1e-3 * net[k][i]));
  }
}
const pack = values => {
  const scale = values.reduce((top, v) => Math.max(top, Math.abs(v)), 0) / 127 || 1;
  return { scale: Number(scale.toPrecision(6)), data: Buffer.from(Int8Array.from(values, v => Math.round(v / scale)).buffer).toString('base64') };
};
const loose = ({ data: d, scale }) => Float32Array.from(new Int8Array(new Uint8Array(Buffer.from(d, 'base64')).buffer), v => v * scale);

console.log(`${examples.length} training sentences, ${Object.values(net).reduce((n, w) => n + w.length, 0)} weights`);
for (let epoch = 0; epoch < EPOCHS; epoch++) {
  for (let i = examples.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [examples[i], examples[j]] = [examples[j], examples[i]]; }
  let loss = 0;
  for (let i = 0; i < examples.length; i += BATCH) {
    const batch = examples.slice(i, i + BATCH);
    for (const e of batch) loss += learn(e);
    update(batch.length, RATE * (1 - epoch / EPOCHS) + 1e-4);
  }
  console.log(`epoch ${epoch + 1}: loss ${(loss / examples.length).toFixed(3)}`);
}
const weights = Object.fromEntries(Object.entries(net).map(([k, v]) => [k, pack(v)]));
const small = Object.fromEntries(Object.entries(weights).map(([k, w]) => [k, loose(w)]));
const score = (phrases, show) => phrases.filter(([text, feeling, trick]) => {
  const out = read(words(text), small);
  const f = FEELINGS[out.feel.indexOf(Math.max(...out.feel))], a = ASKS[out.ask.indexOf(Math.max(...out.ask))];
  if (show && (f !== feeling || a !== trick)) console.log(`  missed "${text}": ${f}/${a}, meant ${feeling}/${trick}`);
  return f === feeling && a === trick;
}).length;
const right = score(TEST, false);
console.log(`development sentences: ${score(DEV, true)}/${DEV.length}. Test sentences: ${right}/${TEST.length}`);
const about = { sentences: examples.length, weights: Object.values(net).reduce((n, w) => n + w.length, 0), tested: TEST.length, right };
await writeFile(new URL('../model.js', import.meta.url), `// Written by train/train.mjs; do not edit. The fox's language model: 8-bit weights, base64.\nexport default ${JSON.stringify({ about, weights })};\n`);
