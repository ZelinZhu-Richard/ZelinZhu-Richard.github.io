// Small drawings of signs: a hand's bones, a line, and the 12 by 12 picture the fox gets of a line.
import { BONES } from './hands.js';

/** place maps a landmark to canvas pixels. */
export function drawHand(ctx, points, place, { line = 2, colour = '#39f0a6', dot = '#ece9e1' } = {}) {
  ctx.lineWidth = line; ctx.lineCap = ctx.lineJoin = 'round'; ctx.strokeStyle = colour;
  ctx.beginPath();
  for (const [a, b] of BONES) { ctx.moveTo(...place(points[a])); ctx.lineTo(...place(points[b])); }
  ctx.stroke();
  ctx.fillStyle = dot;
  for (const p of points) { ctx.beginPath(); ctx.arc(...place(p), line * .95, 0, 7); ctx.fill(); }
}
/** Fits a sign's drawing ({ kind, points, aspect }) into a box. */
export function drawSign(ctx, { kind, points, aspect = 1 }, x, y, w, h, style = {}) {
  const at = points.map(p => ({ x: p.x * (kind === 'hand' ? aspect : 1), y: p.y }));
  const xs = at.map(p => p.x), ys = at.map(p => p.y), x0 = Math.min(...xs), y0 = Math.min(...ys), dx = Math.max(...xs) - x0, dy = Math.max(...ys) - y0;
  const k = Math.min(w / (dx || 1), h / (dy || 1)), place = p => [x + (w - dx * k) / 2 + (p.x - x0) * k, y + (h - dy * k) / 2 + (p.y - y0) * k];
  if (kind === 'hand') { drawHand(ctx, at, place, style); return; }
  ctx.lineWidth = style.line || 2; ctx.lineCap = ctx.lineJoin = 'round'; ctx.strokeStyle = style.colour || '#39f0a6';
  ctx.beginPath(); at.forEach((p, i) => (i ? ctx.lineTo(...place(p)) : ctx.moveTo(...place(p)))); ctx.stroke();
}
export function drawPixels(ctx, x, w, h) {
  const n = Math.sqrt(x.length), size = Math.min(w, h) / n, left = (w - size * n) / 2, top = (h - size * n) / 2, most = Math.max(...x) || 1;
  for (let i = 0; i < x.length; i++) { const v = x[i] / most; ctx.fillStyle = `rgb(${Math.round(24 + 33 * v)} ${Math.round(21 + 219 * v)} ${Math.round(50 + 116 * v)})`; ctx.fillRect(left + (i % n) * size + .5, top + Math.floor(i / n) * size + .5, size - 1, size - 1); }
}
