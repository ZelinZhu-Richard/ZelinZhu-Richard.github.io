// The whole neural network: one hidden layer, written out with no library. The page prints these functions as they are and
// runs these same functions, for all three tasks. A: input to hidden weights, a: hidden biases, B and b: the same for the
// output layer.
export const dot = (u, v) => u.reduce((sum, ui, i) => sum + ui * v[i], 0);
export const softmax = z => {
  const top = Math.max(...z), e = z.map(v => Math.exp(v - top)), sum = e.reduce((s, v) => s + v, 0);
  return e.map(v => v / sum);
};

export function forward(net, x) {
  const h = net.A.map((row, j) => Math.tanh(dot(row, x) + net.a[j]));
  const z = net.B.map((row, k) => dot(row, h) + net.b[k]);
  return { x, h, p: softmax(z) };
}

export function loss(p, target, reward = 1) {
  return -reward * Math.log(p[target]);
}

export function backward(net, { x, h, p }, target, reward = 1) {
  const dz = p.map((pk, k) => reward * (pk - (k === target ? 1 : 0)));
  const dh = h.map((hj, j) => (1 - hj * hj) * dot(net.B.map(row => row[j]), dz));
  return {
    B: dz.map(d => h.map(hj => d * hj)), b: dz,
    A: dh.map(d => x.map(xi => d * xi)), a: dh,
  };
}

export function update(net, gradient, rate) {
  for (const W of ['A', 'B']) net[W].forEach((row, j) => row.forEach((_, i) => { row[i] -= rate * gradient[W][j][i]; }));
  for (const v of ['a', 'b']) net[v].forEach((_, j) => { net[v][j] -= rate * gradient[v][j]; });
}

// ---- The parts around it ---------------------------------------------------------------------------------------------
/** A network with random weights. rand: numbers from 0 to 1. */
export function fresh(inputs, hidden, outputs, rand) {
  const w = () => (rand() * 2 - 1) * .9;
  const grid = (rows, cols) => Array.from({ length: rows }, () => Array.from({ length: cols }, w));
  return { A: grid(hidden, inputs), a: Array(hidden).fill(0), B: grid(outputs, hidden), b: Array(outputs).fill(0) };
}
export const copy = net => ({ A: net.A.map(r => [...r]), a: [...net.a], B: net.B.map(r => [...r]), b: [...net.b] });
export const size = net => [net.A, net.B].reduce((n, W) => n + W.length * W[0].length, 0) + net.a.length + net.b.length;

/** The loss over many examples, { x, target, reward }: their mean. */
export const meanLoss = (net, batch) => batch.reduce((sum, e) => sum + loss(forward(net, e.x).p, e.target, e.reward), 0) / batch.length;
/** The gradient over many examples: the mean of each one's. */
export function meanGradient(net, batch) {
  const total = { A: net.A.map(r => r.map(() => 0)), a: net.a.map(() => 0), B: net.B.map(r => r.map(() => 0)), b: net.b.map(() => 0) }, n = batch.length;
  for (const e of batch) {
    const g = backward(net, forward(net, e.x), e.target, e.reward);
    for (const W of ['A', 'B']) for (let j = 0; j < g[W].length; j++) for (let i = 0; i < g[W][j].length; i++) total[W][j][i] += g[W][j][i] / n;
    for (const v of ['a', 'b']) for (let j = 0; j < g[v].length; j++) total[v][j] += g[v][j] / n;
  }
  return total;
}
/** The same slope without backpropagation: move one weight a little each way and measure the loss. */
export function nudge(net, batch, { layer, to, from }, step = 1e-4) {
  const row = net[layer][to], was = row[from];
  row[from] = was + step; const up = meanLoss(net, batch);
  row[from] = was - step; const down = meanLoss(net, batch);
  row[from] = was;
  return (up - down) / (2 * step);
}
