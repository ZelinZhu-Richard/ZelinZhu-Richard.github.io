// The ten Claudes, drawn in pixels: pure drawing, no DOM. The browser (claudes.js) paints them on canvases and the
// build (build.mjs) paints the same scenes once into small PNG stills.
//
// A surface is { L, T, R, B, r(x, y, w, h, colour) }. Every scene is composed on a 96 x 72 frame (0..96, 0..72), and
// the surface may show more around it: L <= 0, T <= 0, R >= 96, B >= 72. Backgrounds fill to those bounds.
// draw(s, t, me): t in seconds; me is how this Claude is right now:
//   look [dx, dy] in -1..1, lid 0 (open) to 1 (shut), hop (px up), away (it is out: draw the scene without it),
//   near (the pointer is over its scene), awake (it was clicked, or it is the Claude of the day).

export const FRAME = Object.freeze({ width: 96, height: 72 });
export const CLAY = '#d4825f';
const EYE = '#1d1613';

const TAU = Math.PI * 2;
export const hash = n => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
/** The look from a face to a point, both in scene pixels: at most 1 long, shorter when the point is close. */
export const aim = (fx, fy, x, y, reach = 14) => { const dx = x - fx, dy = y - fy, d = Math.max(reach, Math.hypot(dx, dy)); return [dx / d, dy / d]; };

// ---- Small tools ----
function disc(s, cx, cy, r, c) {
  for (let y = -r; y <= r; y++) { const w = Math.round(Math.sqrt(Math.max(0, r * r + r * 0.6 - y * y))); if (w) s.r(cx - w, cy + y, w * 2 + 1, 1, c); }
}
function line(s, x0, y0, x1, y1, w, c) {
  const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  for (let i = 0; i <= n; i++) s.r(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, w, w, c);
}
// A block with its corners nibbled off.
const puff = (s, x, y, w, h, c, k = 2) => { s.r(x + k, y, w - 2 * k, h, c); s.r(x, y + k, w, h - 2 * k, c); if (k > 1) s.r(x + 1, y + 1, w - 2, h - 2, c); };
const FONT = {
  O: [7, 5, 5, 5, 7], U: [5, 5, 5, 5, 7], T: [7, 2, 2, 2, 2], D: [6, 5, 5, 5, 6], A: [7, 5, 7, 5, 5], Y: [5, 5, 7, 2, 2], Z: [7, 1, 2, 4, 7],
  0: [7, 5, 5, 5, 7], 2: [7, 1, 7, 4, 7], 7: [7, 1, 1, 1, 1], ':': [0, 2, 0, 2, 0],
};
function text(s, x, y, str, c, k = 1) {
  for (const ch of str) {
    const g = FONT[ch];
    if (g) g.forEach((row, j) => { for (let i = 0; i < 3; i++) if (row & (4 >> i)) s.r(x + i * k, y + j * k, k, k, c); });
    x += 4 * k;
  }
}
function steam(s, x, y, t, c = '#8d8bbd') {
  for (let i = 0; i < 3; i++) { const p = (t * 0.45 + i / 3) % 1; s.r(x + Math.round(Math.sin(p * 7 + i * 2) * 1.5) + i * 2 - 2, y - p * 9, 1, p > 0.7 ? 1 : 2, c); }
}

// ---- The night ----
function sky(s, t, { aurora = null, stars = 34, seed = 1, to = s.B } = {}) {
  const bands = ['#0e0d24', '#121132', '#17163f', '#1c1b4d', '#23215c'];
  const h = (to - s.T) / bands.length;
  s.r(s.L, s.T, s.R - s.L, s.B - s.T, bands.at(-1));
  bands.forEach((c, i) => s.r(s.L, s.T + Math.floor(i * h), s.R - s.L, Math.ceil(h) + 1, c));
  const area = (s.R - s.L) * (s.B - s.T) / (FRAME.width * FRAME.height);
  for (let i = 0; i < stars * area; i++) {
    const x = s.L + hash(i + seed * 50) * (s.R - s.L), y = s.T + hash(i + seed * 50 + 0.5) * (to - s.T) * 0.85;
    const tw = Math.sin(t * (0.6 + hash(i) * 1.4) + i * 2.1);
    s.r(x, y, 1, 1, tw > 0.75 ? '#ffffff' : i % 3 ? '#6d6bab' : '#b9bbe6');
  }
  if (aurora !== null) {
    for (let x = s.L; x < s.R; x += 2) {
      const top = aurora + Math.round(4 * Math.sin(x * 0.05 + t * 0.16) + 2 * Math.sin(x * 0.13 - t * 0.1));
      const len = Math.round(11 + 5 * Math.sin(x * 0.11 + t * 0.35) + 3 * Math.sin(x * 0.29 - t * 0.22));
      s.r(x, top - 4, 2, 5, '#3a2f86');
      s.r(x, top, 2, len - 5, '#1d4a66');
      s.r(x, top + len - 6, 2, 4, '#238a78');
      s.r(x, top + len - 3, 2, 2, '#4fe0a8');
    }
  }
}
const moon = (s, x, y, r) => { disc(s, x, y, r, '#efe6c8'); s.r(x - 2, y - 1, 2, 2, '#d8cca6'); s.r(x + 1, y + 2, 2, 1, '#d8cca6'); };
function room(s, floor = 58, wall = '#1d1b4a') {
  s.r(s.L, s.T, s.R - s.L, s.B - s.T, wall);
  for (let x = Math.floor(s.L / 12) * 12; x < s.R; x += 12) s.r(x, s.T, 1, floor - s.T, '#232155');
  s.r(s.L, floor, s.R - s.L, s.B - floor, '#141230');
  s.r(s.L, floor, s.R - s.L, 1, '#34317a');
}
function pane(s, x, y, w, h, t, inside) {
  s.r(x - 2, y - 2, w + 4, h + 4, '#3d3a86');
  s.r(x, y, w, h, '#10102c');
  for (let i = 0; i < 7; i++) s.r(x + 1 + hash(i + x) * (w - 2), y + 1 + hash(i + x + 0.3) * (h - 6), 1, 1, Math.sin(t * 1.2 + i * 2) > 0.4 ? '#dfe1ff' : '#6d6bab');
  inside?.();
  s.r(x + Math.floor(w / 2), y, 1, h, '#3d3a86');
  s.r(x - 3, y + h + 2, w + 6, 2, '#4d4a9c');
}
function pine(s, x, y, h, c = '#1b3a4a', snow = '#dfe7f7') {
  for (let i = 0; i < h; i++) { const w = 1 + ((i % 5) + Math.floor(i / 5) * 2); s.r(x - w, y - h + i, w * 2 + 1, 1, i % 5 === 0 && i ? snow : c); }
  s.r(x, y, 1, 2, '#3b2b3a');
}

// ---- Claude ----
// What each one wears, on a body whose top left corner is x, y. Drawn after the body, before the eyes.
const WEAR = {
  // A heap of snow. In the scene it gathers on its own, so there the deep argument says how much there is.
  snow(s, x, y, t, deep = 3) { if (deep > 0) s.r(x + 3, y - 1, 13, 2, '#f2f6ff'); if (deep > 1) s.r(x + 5, y - 2, 10, 1, '#f2f6ff'); if (deep > 2) s.r(x + 7, y - 3, 6, 1, '#f2f6ff'); },
  star(s, x, y, t) { const b = y - 6 + Math.round(Math.sin(t * 2)); s.r(x + 10, b - 2, 1, 5, '#ffe9a3'); s.r(x + 8, b, 5, 1, '#ffe9a3'); s.r(x + 9, b - 1, 3, 3, '#ffe9a3'); },
  headphones(s, x, y) { s.r(x + 1, y - 2, 18, 2, '#6f5ce0'); s.r(x - 1, y - 1, 2, 4, '#6f5ce0'); s.r(x + 19, y - 1, 2, 4, '#6f5ce0'); s.r(x - 2, y + 2, 3, 5, '#a497ff'); s.r(x + 19, y + 2, 3, 5, '#a497ff'); },
  headband(s, x, y, t) { s.r(x, y + 1, 20, 2, '#f1efff'); s.r(x, y + 2, 20, 1, '#6f5ce0'); const f = Math.sin(t * 5) > 0 ? 1 : 0; s.r(x - 3, y + 1 + f, 3, 1, '#f1efff'); s.r(x - 2, y + 3 - f, 2, 1, '#f1efff'); },
  naruto(s, x, y) { puff(s, x + 7, y - 5, 7, 6, '#fdf6f0', 1); s.r(x + 9, y - 4, 3, 1, '#f08aa6'); s.r(x + 11, y - 3, 1, 2, '#f08aa6'); s.r(x + 9, y - 2, 2, 1, '#f08aa6'); },
  sprout(s, x, y, t) { const l = Math.sin(t * 1.5) > 0 ? 1 : 0; s.r(x + 10, y - 4, 1, 4, '#4fbf7d'); s.r(x + 7, y - 5 - l, 3, 2, '#6fdb95'); s.r(x + 11, y - 6 + l, 3, 2, '#6fdb95'); },
  beanie(s, x, y) { s.r(x + 2, y - 4, 16, 3, '#6d66b8'); s.r(x + 5, y - 6, 10, 2, '#6d66b8'); s.r(x + 1, y - 1, 18, 2, '#8d86d8'); s.r(x + 9, y - 8, 3, 2, '#c9c5f5'); },
  bucket(s, x, y) { s.r(x + 4, y - 5, 12, 4, '#d9c48f'); s.r(x + 4, y - 2, 12, 1, '#238a78'); s.r(x - 1, y - 1, 22, 2, '#c4ad74'); },
  nightcap(s, x, y) { s.r(x + 1, y - 1, 18, 2, '#e8e6ff'); s.r(x + 3, y - 4, 14, 3, '#5b4bd0'); s.r(x + 8, y - 6, 11, 2, '#5b4bd0'); s.r(x + 15, y - 5, 6, 3, '#5b4bd0'); s.r(x + 19, y - 3, 3, 4, '#5b4bd0'); s.r(x + 19, y + 1, 3, 3, '#e8e6ff'); },
  beret(s, x, y) { s.r(x + 2, y - 2, 17, 2, '#7a4dff'); s.r(x, y - 4, 16, 3, '#7a4dff'); s.r(x + 3, y - 5, 10, 1, '#7a4dff'); s.r(x + 7, y - 7, 1, 2, '#7a4dff'); },
};

/**
 * One Claude: a clay block with side arms, four short legs and two dark square eyes that slide where it looks.
 * x, y: the body's top left corner (the body is 20 x 14, the legs 5 more). lid: a number, or one for each eye.
 */
export function claude(s, x, y, { look = [0, 0], lid = 0, armL = 0, armR = 0, arms = true, legs = [0, 0, 0, 0], wear = '', t = 0 } = {}) {
  if (legs) [0, 5, 13, 18].forEach((dx, i) => s.r(x + dx, y + 14, 2, 5 - legs[i], CLAY));
  if (arms) { s.r(x - 4, y + 5 + armL, 4, 5, CLAY); s.r(x + 20, y + 5 + armR, 4, 5, CLAY); }
  s.r(x, y, 20, 14, CLAY);
  s.r(x, y + 13, 20, 1, '#c3714f');
  WEAR[wear]?.(s, x, y, t);
  const dx = Math.round(clamp(look[0], -1, 1) * 2), dy = Math.round(clamp(look[1], -1, 1) * 2);
  [3, 14].forEach((ex, i) => {
    const l = Array.isArray(lid) ? lid[i] : lid;
    const h = l >= 0.85 ? 1 : l >= 0.4 ? 2 : 3;
    s.r(x + ex + dx, y + 5 + dy + (3 - h), 3, h, EYE);
  });
}

// The board left behind by the one that is out.
export function outSign(s, x, y) {
  s.r(x + 8, y + 15, 2, 7, '#6d4a45'); s.r(x + 9, y + 15, 1, 7, '#8d6257');
  s.r(x - 3, y - 1, 25, 17, '#6d4a45'); s.r(x - 2, y, 23, 15, '#a5765f');
  text(s, x + 4, y + 2, 'OUT', '#2a1a1c'); text(s, x, y + 8, 'TODAY', '#2a1a1c');
}

// Draws this scene's Claude unless it is out, and leaves word of where its face is (me.face, in scene pixels), which
// the browser needs to turn its eyes to the pointer.
const put = (s, me, x, y, o) => { me.face = [x + 10, y + 6]; if (!me.away) claude(s, x, y - (me.hop || 0), { look: me.look, lid: me.lid, ...o }); };

// ---- The ten ----
function snowman(s, t, me) {
  sky(s, t, { aurora: 12, seed: 1, to: 58 });
  for (let x = s.L; x < s.R; x += 2) s.r(x, 52 + Math.round(3 * Math.sin(x * 0.06 + 1) + 1.5 * Math.sin(x * 0.17)), 2, 12, '#8fa3d2');
  for (const [x, y, h] of [[-34, 58, 26], [-20, 57, 18], [4, 57, 20], [84, 57, 22], [98, 58, 16], [116, 58, 27], [130, 57, 17]]) pine(s, x, y, h);
  s.r(s.L, 58, s.R - s.L, s.B - 58, '#e6edfa');
  for (let x = s.L; x < s.R; x += 2) s.r(x, 58 - (Math.sin(x * 0.12) > 0.2 ? 1 : 0), 2, 2, '#e6edfa');
  for (let i = 0; i < 26; i++) s.r(s.L + hash(i + 9) * (s.R - s.L), 62 + hash(i + 3) * (s.B - 62), 4, 1, '#c3d0ea');
  // The snowman, in shadow on its left.
  puff(s, 19, 47, 23, 14, '#f2f6ff'); s.r(19, 50, 4, 9, '#b9c9ea'); s.r(22, 59, 17, 2, '#c3d0ea');
  puff(s, 22, 38, 17, 11, '#f2f6ff'); s.r(22, 40, 3, 7, '#b9c9ea');
  puff(s, 24, 28, 13, 11, '#f2f6ff'); s.r(24, 30, 2, 7, '#b9c9ea');
  const tip = me.awake ? 2 : 0;
  s.r(23, 27 - tip, 15, 2, '#33353f'); s.r(26, 19 - tip, 9, 8, '#33353f'); s.r(26, 25 - tip, 9, 1, '#6f5ce0');
  s.r(28, 32, 1, 2, EYE); s.r(33, 32, 1, 2, EYE); s.r(31, 34, 8, 2, '#ef8a5a'); s.r(37, 35, 3, 1, '#ef8a5a');
  for (const y of [40, 44, 51]) s.r(31, y, 2, 2, EYE);
  line(s, 22, 42, 15, 37, 1, '#6d4a45'); s.r(15, 35, 1, 3, '#6d4a45');
  put(s, me, 47, 41, { armL: Math.sin(t * 4) > 0.4 && Math.sin(t * 0.7) > 0 ? -2 : 0 });
  // Snow gathers on its head until it is shaken off.
  if (!me.away) WEAR.snow(s, 47, 41, t, me.hop ? 0 : 1 + Math.floor((t % 21) / 7));
  const n = Math.round(30 * (s.R - s.L) / FRAME.width);
  for (let i = 0; i < n; i++) {
    const v = 5 + hash(i) * 6, H = s.B - s.T;
    const y = s.T + ((hash(i + 0.4) * H + t * v) % H), x = s.L + ((hash(i + 0.7) * (s.R - s.L) + Math.sin(t * 0.8 + i) * 3 + (s.R - s.L)) % (s.R - s.L));
    s.r(x, y, i % 5 ? 1 : 2, i % 5 ? 1 : 2, '#ffffff');
  }
}

const METEOR = 6.5;
const meteor = t => { const p = (t % METEOR) / 1.5; return p < 1 ? [90 - p * 78, 4 + p * 24, p] : null; };
function telescope(s, t, me) {
  sky(s, t, { stars: 60, seed: 2 });
  for (let i = 0; i < 90; i++) { const u = hash(i + 70), x = s.L + u * (s.R - s.L), y = 40 - u * 34 + (hash(i + 20) + hash(i + 40) - 1) * 16; s.r(x, y, 1 + (i % 7 === 0), 1, ['#4b3fa0', '#6f5ce0', '#8b86d8', '#d6d3ff'][i % 4]); }
  const m = meteor(t);
  if (m) for (let k = 0; k < 9; k++) s.r(m[0] + k * 1.6, m[1] - k * 0.5, k < 2 ? 2 : 1, 1, k < 2 ? '#ffffff' : k < 5 ? '#9ff5d2' : '#3b8f86');
  for (let x = s.L; x < s.R; x++) { const y = 60 - Math.round(3 * Math.cos((x - 44) * 0.045)); s.r(x, y, 1, s.B - y, '#152a3c'); s.r(x, y, 1, 1, '#2a5a5e'); if (hash(x) > 0.8) s.r(x, y - 1, 1, 1, '#2a5a5e'); }
  // Tripod, then the tube, pointing up to the right.
  line(s, 63, 44, 55, 59, 1, '#8d86d8'); line(s, 64, 44, 72, 59, 1, '#8d86d8'); line(s, 63, 44, 64, 58, 1, '#5d58a8');
  line(s, 52, 44, 74, 27, 6, '#6f68c4'); line(s, 53, 43, 75, 26, 2, '#a39cf0'); line(s, 71, 28, 76, 24, 8, '#8d86d8'); s.r(77, 24, 7, 2, '#cfe9ff');
  s.r(48, 46, 6, 4, '#4a448f'); s.r(62, 42, 4, 4, '#cfcaff');
  put(s, me, 23, 38, { armR: -1, wear: 'star', t });
}

function piano(s, t, me) {
  room(s, 60);
  pane(s, 6, 9, 20, 19, t, () => moon(s, 20, 15, 3));
  for (let x = s.L; x < s.R; x += 9) { s.r(x, 3 + Math.round(Math.sin(x * 0.18) * 1.5), 9, 1, '#3d3a86'); s.r(x + 4, 4 + Math.round(Math.sin(x * 0.18) * 1.5), 2, 2, Math.sin(t * 1.6 + x) > 0 ? '#ffe9a3' : '#a8905c'); }
  const beat = Math.floor(t * 2.5), on = (t * 2.5) % 1 < 0.5;
  put(s, me, 38, 29 + (on ? 1 : 0), { arms: false, legs: null, wear: 'headphones', t });
  // An upright from the front: the keys on top, the case below.
  s.r(20, 47, 56, 17, '#2d2866'); s.r(20, 47, 56, 1, '#4d469c'); s.r(23, 51, 50, 11, '#262158'); s.r(22, 64, 4, 3, '#1b1743'); s.r(70, 64, 4, 3, '#1b1743');
  s.r(21, 42, 54, 5, '#f3f1ff');
  for (let x = 24; x < 75; x += 3) s.r(x, 42, 1, 5, '#b8b4dd');
  for (let i = 0; i < 17; i++) if (![2, 6, 9, 13, 16].includes(i)) s.r(23 + i * 3, 42, 2, 3, '#1b1743');
  if (!me.away) {
    const L = 27 + Math.floor(hash(beat) * 3) * 3, R = 59 + Math.floor(hash(beat + 0.5) * 3) * 3, y = 36 - (me.hop || 0);
    const l = on && beat % 2 === 0 ? 2 : 0, r = on && beat % 2 ? 2 : 0;
    if (l) s.r(L, 45, 5, 2, '#4fe0a8'); if (r) s.r(R, 45, 5, 2, '#4fe0a8');
    s.r(L, y + l, 39 - L, 4, CLAY); s.r(L, y + l, 4, 7, CLAY); s.r(57, y + r, R - 53, 4, CLAY); s.r(R, y + r, 4, 7, CLAY);
    for (let i = 0; i < 5; i++) {
      const p = (t * 0.32 + i / 5) % 1, k = Math.floor(t * 0.32 + i / 5) * 5 + i, x = 28 + hash(k) * 42 + Math.sin(p * 6 + i) * 2, y0 = 26 - p * 26, c = i % 2 ? '#a497ff' : '#4fe0a8';
      s.r(x, y0, 3, 2, c); s.r(x + 2, y0 - 5, 1, 6, c); s.r(x + 3, y0 - 5, 2, 1, c); if (i % 2) { s.r(x + 5, y0 - 5, 1, 5, c); s.r(x + 3, y0 - 1, 3, 2, c); }
    }
  }
}

const REP = 1.7;
const dip = t => { const p = (t % REP) / REP; return (1 - Math.cos(p * TAU)) / 2; };
function pushups(s, t, me) {
  room(s, 55);
  // A tally on the wall, one stroke a rep.
  const reps = Math.floor(t / REP) % 21;
  for (let i = 0; i < reps; i++) { const g = Math.floor(i / 5), x = 8 + (g % 2) * 14, y = 9 + Math.floor(g / 2) * 11; if (i % 5 < 4) s.r(x + (i % 5) * 2, y, 1, 7, '#b8b4dd'); else line(s, x - 1, y + 5, x + 7, y + 1, 1, '#4fe0a8'); }
  s.r(66, 9, 20, 18, '#3d3a86'); s.r(68, 11, 16, 14, '#17163f'); s.r(70, 19, 2, 4, '#4fe0a8'); s.r(74, 16, 2, 7, '#4fe0a8'); s.r(78, 13, 2, 10, '#4fe0a8');
  s.r(12, 60, 72, 4, '#4a3bb0'); s.r(12, 60, 72, 1, '#7a68e8'); s.r(12, 64, 72, 1, '#2d2470');
  s.r(84, 54, 3, 7, '#8d86d8'); s.r(87, 56, 5, 2, '#5d58a8'); s.r(92, 54, 3, 7, '#8d86d8');
  me.face = [52, 46];
  if (me.away) return;
  // Hands planted, legs stretched out behind, the body going down and up.
  const d = me.hop ? 0 : dip(t), y = 37 + Math.round(d * 7) - (me.hop || 0), x = 42, wob = d > 0.85 ? (Math.floor(t * 12) % 2 ? 1 : 0) : 0;
  line(s, x + 1, y + 8, 21, 57, 3, '#b9694a'); s.r(18, 56, 4, 4, '#b9694a');
  line(s, x + 1, y + 10, 26, 58, 3, CLAY); s.r(23, 57, 4, 4, CLAY);
  s.r(x + 3, y + 12, 4, 60 - y - 12, '#b9694a'); s.r(x + 14, y + 12, 4, 61 - y - 12, CLAY); s.r(x + 14, 59, 6, 2, CLAY); s.r(x + 3, 58, 6, 2, '#b9694a');
  claude(s, x + wob, y, { look: me.look, lid: d > 0.6 && !me.awake ? Math.max(me.lid, 0.5) : me.lid, arms: false, legs: null, wear: 'headband', t });
  for (let i = 0; i < 2; i++) { const p = (t * 0.8 + i * 0.5) % 1; s.r(x + 21 + i * 3 + p * 4, y + 1 - Math.sin(p * 3) * 4 + p * 8, 1, 2, '#9fdcff'); }
}

function noodles(s, t, me) {
  sky(s, t, { seed: 5, stars: 26, to: 48 });
  for (const x of [s.L, 8, 86]) s.r(x, s.T, x === s.L ? 0 : 3, 50 - s.T, '#4a3140');
  for (const [x, a] of [[14, 0], [80, 2]]) { const w = Math.round(Math.sin(t * 1.1 + a)); s.r(x, 12, 1, 5, '#6d4a45'); puff(s, x - 4 + w, 17, 9, 11, '#e0604f', 1); s.r(x - 3 + w, 20, 7, 1, '#ff9d7a'); s.r(x - 3 + w, 24, 7, 1, '#ff9d7a'); s.r(x - 2 + w, 16, 5, 1, '#33202c'); s.r(x - 2 + w, 28, 5, 1, '#33202c'); }
  s.r(s.L, s.T, s.R - s.L, 5 - s.T, '#33244a'); s.r(s.L, 5, s.R - s.L, 1, '#6d4a45');
  for (let i = Math.floor(s.L / 16); i * 16 < s.R; i++) { const h = 9 + Math.round(Math.sin(t * 1.3 + i) * 0.8); s.r(i * 16 + 1, 6, 14, h, '#5b4bd0'); s.r(i * 16 + 1, 5 + h, 14, 1, '#453aa3'); disc(s, i * 16 + 8, 10, 2, '#e8e6ff'); }
  put(s, me, 38, 25, { arms: false, legs: null, wear: 'naruto', t });
  if (!me.away) s.r(38, 39 - (me.hop || 0), 20, 12, CLAY);
  s.r(s.L, 50, s.R - s.L, s.B - 50, '#4a3140'); s.r(s.L, 50, s.R - s.L, 3, '#8d6257'); s.r(s.L, 53, s.R - s.L, 1, '#33202c');
  for (let x = Math.floor(s.L / 14) * 14; x < s.R; x += 14) s.r(x, 54, 1, s.B - 54, '#3d2836');
  const up = Math.sin(t * 2.2) > -0.2 && !me.awake && !me.away;
  // The bowl, and the strands being slurped.
  s.r(38, 41, 21, 2, '#fdf6f0'); s.r(39, 43, 19, 3, '#d9534a'); s.r(41, 46, 15, 2, '#d9534a'); s.r(44, 48, 9, 2, '#b03f3a'); s.r(39, 44, 19, 1, '#fdf6f0');
  s.r(40, 40, 17, 1, '#f3d38a'); s.r(52, 38, 4, 3, '#fdf6f0'); s.r(53, 39, 2, 1, '#ffb35c'); s.r(41, 38, 3, 3, '#4fbf7d');
  if (up) for (let i = 0; i < 4; i++) { const w = Math.floor(t * 8 + i) % 2; s.r(45 + i * 1.6 + (w ? 0.5 : 0), 38, 1, 3, '#f3d38a'); }
  if (!me.away) {
    const y = 38 - (me.hop || 0) + (up ? 0 : 2);
    s.r(33, 42 - (me.hop || 0), 5, 5, CLAY);
    s.r(58, y - 2, 6, 5, CLAY); line(s, 61, y - 3, 48, y - (up ? 0 : -1), 1, '#e8c9a0'); line(s, 62, y - 1, 49, y + 2, 1, '#c9a67c');
  } else { line(s, 63, 49, 76, 48, 1, '#e8c9a0'); }
  steam(s, 35, 38, t, '#a7a5d6'); steam(s, 66, 38, t + 0.5, '#a7a5d6');
  s.r(70, 44, 6, 6, '#8d86d8'); s.r(76, 45, 2, 3, '#8d86d8'); s.r(22, 45, 3, 5, '#e0604f'); s.r(22, 43, 3, 2, '#fdf6f0');
}

const BLOOM = 17;
const growth = t => { const p = t % BLOOM; return p < 9 ? p / 9 : p < 15.6 ? 1 : 1 - (p - 15.6) / 1.4; };
const flowerTop = t => 57 - Math.round(4 + growth(t) * 31);
function sunflower(s, t, me) {
  sky(s, t, { seed: 6, to: 58 });
  moon(s, 86, 10, 5);
  for (let x = s.L; x < s.R; x++) { const y = 50 + Math.round(3 * Math.sin(x * 0.05 + 2)); s.r(x, y, 1, 12, '#17323f'); }
  s.r(s.L, 58, s.R - s.L, s.B - 58, '#1f4a44');
  for (let x = s.L; x < s.R; x++) if (hash(x + 4) > 0.5) s.r(x, 57 - (hash(x) > 0.7 ? 1 : 0), 1, 3, '#2f7a5e');
  for (let i = 0; i < 16; i++) s.r(s.L + hash(i + 31) * (s.R - s.L), 61 + hash(i + 12) * (s.B - 62), 2, 1, '#2f7a5e');
  const g = growth(t), top = flowerTop(t), p = t % BLOOM, sway = g > 0.6 ? Math.round(Math.sin(t * 1.2)) : 0;
  puff(s, 65, 56, 13, 5, '#4a3140', 1); s.r(67, 56, 9, 1, '#6d4a45');
  s.r(71, top + 6, 2, 57 - top - 6, '#3f9a62'); s.r(71 + sway, top, 2, 7, '#3f9a62');
  if (g > 0.3) { s.r(66, 50, 5, 2, '#6fdb95'); s.r(65, 49, 3, 1, '#6fdb95'); }
  if (g > 0.55) { s.r(73, 43, 5, 2, '#6fdb95'); s.r(76, 42, 3, 1, '#6fdb95'); }
  const open = clamp(p < 9 ? 0 : p < 15.6 ? (p - 9) / 1 : g, 0, 1), cx = 71 + sway, cy = top;
  if (open <= 0.05) { s.r(cx - 1, cy - 3, 4, 4, '#6fdb95'); if (g > 0.7) s.r(cx, cy - 4, 2, 2, '#ffd25c'); } else {
    const r = Math.round(3 + open * 5);
    for (let a = 0; a < 12; a++) { const u = (a / 12) * TAU; line(s, cx + Math.cos(u) * 2, cy + Math.sin(u) * 2, cx + Math.cos(u) * r, cy + Math.sin(u) * r, 2, a % 2 ? '#ffd25c' : '#f5b83d'); }
    disc(s, cx + 1, cy + 1, 3, '#6b3f2a'); s.r(cx, cy, 1, 1, '#a5765f'); s.r(cx + 2, cy + 2, 1, 1, '#a5765f');
  }
  const pour = p < 9 && !me.awake && !me.hop;
  put(s, me, 21, 40, { armR: pour ? -2 : 0, wear: 'sprout', t });
  const cy2 = me.away ? 51 : 40 - (me.hop || 0) + (pour ? 0 : 3), cx2 = me.away ? 36 : 45;
  s.r(cx2, cy2, 10, 8, '#8d86d8'); s.r(cx2, cy2, 10, 1, '#c9c5f5'); s.r(cx2 + 2, cy2 - 3, 6, 1, '#6d66b8'); s.r(cx2 + 2, cy2 - 3, 1, 3, '#6d66b8'); s.r(cx2 + 7, cy2 - 3, 1, 3, '#6d66b8');
  line(s, cx2 + 10, cy2 + 5, cx2 + 15, cy2 + (pour && !me.away ? 3 : 0), 2, '#8d86d8'); s.r(cx2 + 15, cy2 + (pour && !me.away ? 2 : -1), 2, 4, '#c9c5f5');
  if (pour && !me.away) for (let i = 0; i < 7; i++) { const q = (t * 1.6 + i / 7) % 1; s.r(63 + q * 5 + (i % 3), 45 + q * q * 12, 1, 2, '#9fdcff'); }
  for (let i = 0; i < 4; i++) if (Math.sin(t * 1.7 + i * 1.9) > 0) s.r(12 + i * 24 + Math.sin(t * 0.5 + i) * 6, 34 + Math.cos(t * 0.4 + i * 2) * 8, 1, 1, '#c8ffb0');
}

function coding(s, t, me) {
  room(s, 60, '#191742');
  pane(s, 6, 8, 24, 20, t, () => { moon(s, 25, 13, 2); for (let i = 0; i < 6; i++) { const h = 4 + Math.floor(hash(i + 5) * 8); s.r(6 + i * 4, 28 - h, 4, h, '#25235c'); for (let j = 1; j < h; j += 2) if (hash(i * 7 + j) > 0.45) s.r(7 + i * 4, 28 - h + j, 1, 1, '#ffe9a3'); } });
  s.r(38, 7, 19, 9, '#0e0d24'); s.r(37, 6, 21, 1, '#3d3a86'); text(s, 40, 9, Math.floor(t) % 2 ? '2:07' : '2 07', '#4fe0a8');
  // The second screen, with code going by.
  s.r(66, 20, 30, 23, '#3d3a86'); s.r(68, 22, 26, 19, '#0e0d24'); s.r(79, 43, 4, 5, '#3d3a86'); s.r(75, 47, 12, 2, '#3d3a86');
  const row0 = Math.floor(t * 1.6);
  for (let i = 0; i < 6; i++) { const k = row0 + i, ind = Math.floor(hash(k) * 3) * 2, last = i === 5, w = last ? ((t * 1.6) % 1) * 14 : 6 + hash(k + 0.2) * 12; s.r(70 + ind, 23 + i * 3, Math.min(w, 22 - ind), 1, ['#a497ff', '#4fe0a8', '#b8b4dd', '#7f7bb5'][k % 4]); if (w > 9) s.r(73 + ind, 23 + i * 3, 1, 1, '#0e0d24'); }
  const l = Math.sin(t * 13) > 0 ? 1 : 0;
  put(s, me, 36, 30, { legs: null, armL: 3 - (me.awake ? 0 : l), armR: 3 - (me.awake ? 0 : 1 - l), wear: 'beanie', t });
  s.r(s.L, 49, s.R - s.L, 3, '#5d4a7a'); s.r(s.L, 52, s.R - s.L, 1, '#33284d'); s.r(s.L, 53, s.R - s.L, s.B - 53, '#1f1a40'); s.r(10, 53, 3, s.B - 53, '#33284d'); s.r(84, 53, 3, s.B - 53, '#33284d');
  s.r(34, 40, 24, 9, '#9a97c9'); s.r(34, 40, 24, 1, '#cfcaff'); s.r(32, 48, 28, 2, '#7f7bb5'); s.r(45, 43, 3, 3, '#e8e6ff'); s.r(44, 44, 5, 1, '#e8e6ff'); s.r(46, 42, 1, 5, '#e8e6ff');
  s.r(18, 43, 7, 6, '#4fe0a8'); s.r(16, 44, 2, 3, '#238a78'); s.r(18, 43, 7, 1, '#3b2430'); steam(s, 21, 41, t);
  s.r(4, 47, 9, 2, '#a497ff'); s.r(5, 45, 8, 2, '#d9534a'); s.r(4, 43, 8, 2, '#4a448f');
}

const CATCH = 9;
const hook = t => { const p = t % CATCH; return p < 5 ? 57 + Math.sin(t * 2.2) * 1.5 : p < 6 ? 57 + Math.abs(Math.sin(t * 14)) * 3 : p < 8.4 ? 58 - (p - 6) * 13 : 58 - 31.2 + (p - 8.4) * 48; };
function fishing(s, t, me) {
  sky(s, t, { seed: 8, stars: 56 });
  for (let y = -27; y <= 27; y++) for (let x = -27; x <= 27; x++) {
    if (x * x + y * y > 27 * 27 + 10 || (x - 11) * (x - 11) + (y + 9) * (y + 9) < 24 * 24) continue;
    const edge = x * x + y * y > 25 * 25;
    s.r(38 + x, 33 + y, 1, 1, edge ? '#fff6d8' : hash(x * 31 + y * 7) > 0.93 ? '#d8c793' : '#f0dfa9');
  }
  for (let i = Math.floor(s.L / 14) - 1; i * 14 < s.R + 14; i++) { const x = i * 14 + Math.sin(t * 0.2) * 4; disc(s, x, 71 + (i % 2) * 2, 8, '#2b2a6b'); }
  for (let i = Math.floor(s.L / 11) - 1; i * 11 < s.R + 11; i++) { const x = i * 11 - Math.sin(t * 0.17) * 5; disc(s, x + 4, 75 + ((i * 7) % 3), 8, '#3c3a8c'); }
  s.r(s.L, 76, s.R - s.L, Math.max(0, s.B - 76), '#3c3a8c');
  const kick = Math.sin(t * 2) > 0 ? 1 : 0;
  put(s, me, 38, 32, { armR: -2, legs: [kick, 0, 0, kick], wear: 'bucket', t });
  const hop = me.away ? 0 : me.hop || 0, y = hook(t), p = t % CATCH, bite = p > 5 && p < 8.4;
  const tip = bite ? 2 : 0;
  if (me.away) { line(s, 58, 46, 84, 21, 1, '#c9a67c'); return void line(s, 84, 21, 84, 40, 1, '#8d8bbd'); }
  line(s, 60, 38 - hop, 84, 19 + tip - hop, 1, '#c9a67c'); s.r(61, 36 - hop, 2, 3, '#6d4a45');
  s.r(85, 19 + tip - hop, 1, y - 19 - tip + hop, '#a7a5d6');
  if (bite) { s.r(83, y + 1, 5, 2, '#ffe9a3'); s.r(84, y - 1, 3, 6, '#ffe9a3'); s.r(85, y, 1, 3, '#ffffff'); if (Math.floor(t * 6) % 2) { s.r(81, y - 1, 1, 1, '#ffffff'); s.r(89, y + 4, 1, 1, '#ffffff'); } } else { s.r(84, y, 3, 2, '#e0604f'); s.r(84, y + 2, 3, 1, '#fdf6f0'); }
}

function sleeping(s, t, me) {
  room(s, 60, '#15143a');
  pane(s, 7, 8, 18, 20, t, () => moon(s, 19, 14, 3));
  const b = Math.sin(t * 1.5) > 0 ? 1 : 0;
  s.r(18, 27, 60, 34, '#4a3140'); s.r(20, 29, 56, 30, '#5d3f4c'); s.r(16, 25, 4, 40, '#6d4a45'); s.r(76, 25, 4, 40, '#6d4a45');
  puff(s, 29, 31, 38, 14, '#e8e6ff'); s.r(30, 42, 36, 2, '#b8b4dd');
  put(s, me, 38, 31 - (me.awake ? 1 : 0), { arms: false, legs: null, wear: 'nightcap', t, lid: me.awake ? me.lid : me.near ? [1, 0.5] : 1, look: me.awake || me.near ? me.look : [0, 0.5] });
  const y = 43 - (me.awake ? 0 : b);
  s.r(20, y, 56, 22, '#4a3bb0'); s.r(20, y, 56, 3, '#8d7df0');
  for (let i = 0; i < 7; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2) s.r(20 + i * 8, y + 5 + j * 8, 8, 8, '#5b4bd0'); else s.r(23 + i * 8, y + 8 + j * 8, 2, 2, '#a497ff');
  if (!me.away) { s.r(35, y - 1, 5, 4, CLAY); s.r(56, y - 1, 5, 4, CLAY); }
  s.r(16, 63, 64, 2, '#33202c');
  s.r(84, 48, 10, 13, '#5d3f4c'); s.r(84, 48, 10, 1, '#8d6257'); s.r(88, 44, 2, 4, '#e8e6ff'); s.r(88, 41 + (Math.floor(t * 5) % 2), 2, 3, '#ffd25c');
  if (!me.awake && !me.away) for (let i = 0; i < 3; i++) { const p = (t * 0.22 + i / 3) % 1; if (p < 0.92) text(s, 62 + p * 20 + Math.sin(p * 8) * 2, 25 - p * 24, 'Z', p > 0.7 ? '#5d58a8' : '#cfcaff', p > 0.35 ? 2 : 1); }
}

const PAINT = 21;
function bear(s, x, y, blink) {
  puff(s, x, y + 9, 20, 17, '#eef1fb'); s.r(x, y + 13, 3, 11, '#c3cbe6');
  puff(s, x + 3, y, 15, 12, '#f8faff'); puff(s, x + 2, y - 2, 5, 5, '#f8faff', 1); puff(s, x + 14, y - 2, 5, 5, '#f8faff', 1); s.r(x + 4, y, 1, 2, '#c3cbe6'); s.r(x + 16, y, 1, 2, '#c3cbe6');
  s.r(x + 6, y + (blink ? 5 : 4), 2, blink ? 1 : 2, EYE); s.r(x + 13, y + (blink ? 5 : 4), 2, blink ? 1 : 2, EYE); s.r(x + 8, y + 6, 5, 4, '#dfe4f5'); s.r(x + 9, y + 6, 3, 2, EYE);
  puff(s, x + 1, y + 23, 8, 5, '#f8faff', 1); puff(s, x + 12, y + 23, 8, 5, '#f8faff', 1); s.r(x + 3, y + 25, 3, 2, '#a7adc9'); s.r(x + 15, y + 25, 3, 2, '#a7adc9');
}
function painting(s, t, me) {
  room(s, 58);
  for (const [x, y, c] of [[34, 9, '#238a78'], [48, 12, '#6f5ce0']]) { s.r(x, y, 10, 9, '#4d4a9c'); s.r(x + 1, y + 1, 8, 7, '#10102c'); s.r(x + 1, y + 4, 8, 2, c); }
  s.r(1, 59, 27, 5, '#4a3bb0'); s.r(1, 59, 27, 1, '#7a68e8');
  bear(s, 4, 33, t % 4.3 < 0.18);
  // The easel; the portrait fills in over a while, then a new sheet.
  line(s, 73, 20, 68, 65, 2, '#8d6257'); line(s, 86, 20, 91, 65, 2, '#8d6257'); s.r(67, 48, 26, 2, '#a5765f'); s.r(68, 23, 24, 25, '#fdf9f0');
  const p = (t % PAINT) / PAINT * 9;
  if (p > 1) s.r(69, 24, 22, 12, '#23215c'); if (p > 2) { s.r(69, 27, 22, 2, '#238a78'); s.r(69, 29, 22, 1, '#4fe0a8'); s.r(72, 25, 1, 1, '#ffffff'); s.r(86, 25, 1, 1, '#ffffff'); }
  if (p > 0.5) s.r(69, 36, 22, 11, '#8fa3d2');
  if (p > 3) puff(s, 74, 38, 12, 9, '#eef1fb'); if (p > 4) puff(s, 75, 32, 10, 8, '#f8faff', 1); if (p > 5) { s.r(75, 31, 2, 2, '#f8faff'); s.r(83, 31, 2, 2, '#f8faff'); }
  if (p > 6) { s.r(77, 34, 1, 1, EYE); s.r(82, 34, 1, 1, EYE); } if (p > 6.6) s.r(79, 36, 2, 1, EYE);
  const dab = !me.awake && Math.floor(t / 1.6) % 2 === 1;
  put(s, me, 37, 40, { armL: -1, armR: dab ? -3 : -1, wear: 'beret', t });
  if (me.away) { s.r(44, 59, 9, 1, '#c9a67c'); return; }
  const h = me.hop || 0, bx = dab ? 72 + Math.round(Math.sin(t * 9) * 2) : 66, by = dab ? 36 + Math.round(Math.sin(t * 5) * 3) : 34;
  line(s, 61, 43 - h, bx, by, 1, '#e8c9a0'); s.r(bx, by - 1, 2, 2, ['#4fe0a8', '#a497ff', '#ffd25c'][Math.floor(t / 3.2) % 3]);
  puff(s, 27, 45 - h, 10, 7, '#c9a67c', 1); s.r(29, 46 - h, 2, 2, '#4fe0a8'); s.r(32, 46 - h, 2, 2, '#a497ff'); s.r(30, 49 - h, 2, 2, '#e0604f'); s.r(33, 49 - h, 2, 1, '#ffd25c');
}

// Between the things it is busy with, a Claude glances about: a new look every second or two, sometimes straight ahead.
const glance = (t, seed) => { const k = Math.floor(t / 1.3 + hash(seed)) + seed * 17; return hash(k) < 0.35 ? [0, 0] : [hash(k + 0.3) * 2 - 1, (hash(k + 0.6) * 2 - 1) * 0.7]; };
const mostly = (t, seed, share, look) => (hash(Math.floor(t / 2.1) + seed * 31) < share ? look : glance(t, seed));

/**
 * The ten, in the order of the page. title: the caption. mood: what the Claude of the day's line says. alt: the scene
 * in words. gaze(t): where it looks when it is left alone. sign: where the "out today" board stands. still: the
 * second the still picture (and reduced motion) shows. lid: how far the lids hang when it is the Claude of the day.
 */
export const SCENES = Object.freeze([
  { id: 'snowman', title: 'Building a snowman', mood: 'playful', wear: 'snow', alt: 'An orange pixel Claude with snow on its head beside a snowman in a top hat, under an aurora.', draw: snowman, still: 15, sign: [49, 38], gaze: t => mostly(t, 1, 0.45, [-1, -0.4]) },
  { id: 'telescope', title: 'Looking for shooting stars', mood: 'curious', wear: 'star', alt: 'A Claude on a hill beside a telescope, with the Milky Way overhead.', draw: telescope, still: 0.6, sign: [25, 35], gaze: t => { const m = meteor(t); return m ? aim(33, 45, m[0], m[1]) : mostly(t, 2, 0.6, [0.6, -1]); } },
  { id: 'piano', title: 'Playing the piano', mood: 'musical', wear: 'headphones', alt: 'A Claude in headphones playing a small piano, notes floating up.', draw: piano, still: 2.1, sign: [39, 24], gaze: t => mostly(t, 3, 0.55, [Math.sin(t * 0.8), -0.8]) },
  { id: 'pushups', title: 'One more push-up', mood: 'determined', wear: 'headband', alt: 'A Claude in a headband doing push-ups on a mat, with a tally on the wall.', draw: pushups, still: 11.9, sign: [38, 38], gaze: t => mostly(t, 4, 0.7, [0.2, 0]) },
  { id: 'noodles', title: 'Noodles at midnight', mood: 'hungry', wear: 'naruto', alt: 'A Claude at a noodle stall with a steaming bowl and chopsticks, between two red lanterns.', draw: noodles, still: 0.6, sign: [39, 27], gaze: t => mostly(t, 5, 0.65, [0, 0.8]) },
  { id: 'sunflower', title: 'Growing a sunflower', mood: 'hopeful', wear: 'sprout', alt: 'A Claude with a sprout on its head watering a sunflower at night.', draw: sunflower, still: 12, sign: [18, 36], gaze: t => mostly(t, 6, 0.75, aim(31, 47, 72, flowerTop(t))) },
  { id: 'coding', title: 'Fixing one last bug', mood: 'focused', wear: 'beanie', alt: 'A Claude in a beanie typing on a laptop at seven past two in the morning, coffee steaming.', draw: coding, still: 5.3, sign: [37, 26], gaze: t => mostly(t, 7, 0.8, [((t * 0.8) % 1) * 2 - 1, 0.6]) },
  { id: 'fishing', title: 'Fishing off the moon', mood: 'dreamy', wear: 'bucket', alt: 'A Claude in a bucket hat sitting on a crescent moon, fishing for stars.', draw: fishing, still: 7, sign: [36, 27], gaze: t => mostly(t, 8, 0.7, aim(48, 39, 85, hook(t))) },
  { id: 'sleeping', title: 'Five more minutes', mood: 'sleepy', wear: 'nightcap', alt: 'A Claude in a nightcap asleep under a patchwork blanket.', draw: sleeping, still: 1.2, sign: [39, 21], lid: 0.5, gaze: () => [0, 0.5] },
  { id: 'painting', title: 'Painting a polar bear', mood: 'creative', wear: 'beret', alt: 'A Claude in a beret painting the portrait of a polar bear, who is sitting for it.', draw: painting, still: 18, sign: [39, 36], gaze: t => mostly(t, 10, 0.85, Math.floor(t / 1.6) % 2 ? [1, -0.5] : [-1, 0]) },
]);
export const sceneById = id => SCENES.find(x => x.id === id);

/** Lids for a blink: shut for a moment every few seconds, at a different time for each seed. */
export const blink = (t, seed) => { const every = 2.8 + hash(seed) * 2.4, p = (t + hash(seed + 0.5) * every) % every; return p < 0.13 ? 1 : 0; };

/** Paint one scene: the scene, then the board if its Claude is out. */
export function paint(s, scene, t, state = {}) {
  const me = { look: [0, 0], lid: 0, hop: 0, ...state };
  scene.draw(s, t, me);
  if (me.away) outSign(s, ...scene.sign);
  return me.face;
}

/** Claude alone on nothing, floating (the one that follows the mouse): body at 10, 11 on a 40 x 34 surface. */
export const FLOAT = Object.freeze({ width: 40, height: 34, x: 10, y: 11 });
export function paintFloat(s, scene, t, { look = [0, 0], lid = 0 } = {}) {
  const k = Math.sin(t * 5) > 0 ? 1 : 0;
  claude(s, FLOAT.x, FLOAT.y, { look, lid, wear: scene.wear, t, armL: k ? -1 : 0, armR: k ? 0 : -1, legs: [k, 1 - k, k, 1 - k] });
}
