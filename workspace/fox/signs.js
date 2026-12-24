// What the fox sees. A hand from the camera (MediaPipe's 21 landmarks) or a line drawn on the page becomes a short list
// of numbers, a sign: { kind, x }. Nothing here knows any sign by name; the learner compares the numbers.
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const TIPS = [4, 8, 12, 16, 20], KNUCKLES = [2, 5, 9, 13, 17];

/**
 * A hand in 14 numbers: how far each finger is stretched, the gaps between neighbouring fingertips, which way the hand
 * points and which way the thumb does. points: the landmarks in the picture (0 to 1). aspect: the picture's width over its
 * height. It leaves out MediaPipe's guess at depth: on test pictures the flat points told signs apart better.
 */
export function handSign(points, aspect = 1) {
  if (points?.length !== 21) return null;
  const w = points.map(p => ({ x: p.x * aspect, y: p.y }));
  const palm = Math.max(dist(w[0], w[9]), 1.2 * dist(w[5], w[17]));
  if (!(palm > 1e-6)) return null;
  const x = TIPS.map((tip, i) => (i === 0 ? dist(w[4], w[17]) / palm - .7 : dist(w[tip], w[0]) / dist(w[KNUCKLES[i]], w[0]) - 1));
  for (let i = 0; i < 4; i++) x.push(.6 * Math.min(1.2, dist(w[TIPS[i]], w[TIPS[i + 1]]) / palm));
  x.push(.6 * Math.min(1.2, dist(w[4], w[12]) / palm));
  const way = (a, b, size) => { const d = Math.hypot(b.x - a.x, b.y - a.y) || 1; x.push(size * (b.x - a.x) / d, size * (b.y - a.y) / d); };
  way(w[0], w[9], .3);
  way(w[2], w[4], .3 * Math.max(0, Math.min(1, x[0] + .3)));
  return x.every(Number.isFinite) ? { kind: 'hand', x } : null;
}

const GRID = 12;
/** A drawn line as a 12 by 12 picture, blurred and evened out, so its size, place and speed do not matter. */
export function lineSign(line) {
  const points = (line || []).filter(p => Number.isFinite(p.x) && Number.isFinite(p.y));
  if (points.length < 2) return null;
  const xs = points.map(p => p.x), ys = points.map(p => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const size = Math.max(x1 - x0, y1 - y0);
  if (size < 24) return null;                                   // a tap, not a line
  const place = p => [(p.x - (x0 + x1) / 2) / size * (GRID - 4) + GRID / 2 - .5, (p.y - (y0 + y1) / 2) / size * (GRID - 4) + GRID / 2 - .5];
  const ink = new Array(GRID * GRID).fill(0);
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = place(points[i - 1]), [bx, by] = place(points[i]);
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) * 3));
    for (let s = 0; s < steps; s++) {
      const px = ax + (bx - ax) * s / steps, py = ay + (by - ay) * s / steps;
      for (let gy = Math.max(0, Math.floor(py - 2)); gy <= Math.min(GRID - 1, py + 2); gy++) for (let gx = Math.max(0, Math.floor(px - 2)); gx <= Math.min(GRID - 1, px + 2); gx++) {
        const v = Math.exp(-((gx - px) ** 2 + (gy - py) ** 2) / (2 * .8 ** 2));
        if (v > ink[gy * GRID + gx]) ink[gy * GRID + gx] = v;
      }
    }
  }
  const length = Math.hypot(...ink);
  return { kind: 'line', x: ink.map(v => v / length) };
}

/** Waits until a hand holds still: returns the sign (the mean of the last looks) once, then again only after rearm(). */
export class Steady {
  constructor({ hold = 380, wobble = .34 } = {}) { this.hold = hold; this.wobble = wobble; this.rearm(); }
  rearm() { this.looks = []; this.done = false; }
  /** progress: 0 to 1, how long the hand has been still. */
  get progress() { return this.done ? 1 : this.looks.length < 2 ? 0 : Math.min(1, (this.looks.at(-1).at - this.looks[0].at) / this.hold); }
  see(sign, at) {
    if (!sign) { this.looks = []; return null; }
    if (this.done) return null;
    if (this.looks.length && at - this.looks.at(-1).at > 700) this.looks = [];
    this.looks = this.looks.filter(l => Math.hypot(...l.sign.x.map((v, i) => v - sign.x[i])) < this.wobble);
    this.looks.push({ sign, at });
    if (this.looks.length < 3 || at - this.looks[0].at < this.hold) return null;
    this.done = true;
    return { kind: sign.kind, x: sign.x.map((_, i) => this.looks.reduce((sum, l) => sum + l.sign.x[i], 0) / this.looks.length) };
  }
}
