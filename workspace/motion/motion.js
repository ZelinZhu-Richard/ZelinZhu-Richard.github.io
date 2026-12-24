// Motion for the instrument pages (site/DESIGN.md, "Motion"). No dependencies, progressive enhancement.
//
// The page is complete without this file. An inline script in the page's head adds html.motion before the
// first paint (only when motion is welcome); portfolio.css hides the blocks that will be revealed only under
// that class, on screens, and only while it is there. This module then reveals them, once each, as they come
// into view, and drives the parts that follow the scroll and the pointer. If it never runs, the inline script
// takes html.motion away again after a second and everything is simply there.
//
// One requestAnimationFrame loop, started by input and stopped when everything has settled. Layout is read in
// one pass (on load and resize) and cached; the loop only writes transforms, opacity and custom properties.
// Where the browser has CSS scroll timelines, the scroll-linked parts run there instead and the loop skips them.
//
// The pure helpers come first and are exported for workspace/motion/tests; boot() is the browser part.

// ---- Timing: one set of numbers, mirrored in portfolio.css (--m-*), checked by the tests ----
export const TIMING = {
  rise: 520,      // a block rising into place (opacity and translateY)
  lines: 560,     // one line of text rising out of its mask
  lineStep: 50,   // between lines of the same block
  lineCap: 4,     // lines after the fourth start with the fourth
  items: 440,     // one item of a list
  itemStep: 45,   // between items
  itemCap: 8,     // items after the eighth start with the eighth
  rule: 600,      // a graduated rule drawing from left to right
  marks: 560,     // the plate's registration marks sliding in and locking
  plot: 900,      // a margin figure being plotted
  odo: 620,       // a dial's digit rolling into place
  odoStep: 60,    // between its digits
  step: 80,       // between blocks that enter together while scrolling
  stepCap: 320,
  arriveStep: 45, // between the blocks of the first screen on arrival
  arriveCap: 240,
  dash: 80,       // the eyebrow's dash starts after its text
  orreryStep: 40, // between the orrery's parts as it assembles
  art: 600,       // the hero illustration coming in (after its image is decoded, at most artWait later)
  artWait: 1200,
  scene: 900,     // the footer scene's view rising into its band
};
// What each kind of reveal takes from its start to its last movement, in ms (n: lines or items in it).
export function revealLength(kind, n = 1) {
  const t = TIMING;
  switch (kind) {
    case 'lines': return t.lines + t.lineStep * (Math.min(Math.max(1, n), t.lineCap) - 1);
    case 'items': return t.items + t.itemStep * (Math.min(Math.max(1, n), t.itemCap) - 1);
    case 'rule': return t.rule;
    case 'plate': return 160 + 3 * 60 + t.marks; // the last registration mark locks last
    case 'plot': return t.plot + 200;
    case 'orrery': return 4 * t.orreryStep + t.items;
    case 'header': return Math.max(t.rule, 8 * 35 + t.items); // the rule, and the last of the menu
    case 'footer': return Math.max(t.rule, 4 * 90 + t.rise);
    case 'eyebrow': return t.dash + t.rule; // its dash draws after the text
    case 'art': return t.art;
    case 'scene': return Math.max(t.scene, 240 + t.rise); // the view, then the invitation
    default: return t.rise;
  }
}
// A dial rolling like an odometer ("03.2"): 80ms after its heading starts, one digit after another.
export const odometerLength = text => 80 + TIMING.odoStep * (Math.max(1, String(text).replace(/\D/g, '').length) - 1) + TIMING.odo;
// Delays for a batch of blocks that enter together, in document order.
export const batchDelay = (i, arriving) => Math.min(i * (arriving ? TIMING.arriveStep : TIMING.step), arriving ? TIMING.arriveCap : TIMING.stepCap);
// The arrival: [kind, count] for each block of the first screen, in order. Returns when each block starts and
// when the whole page has assembled (ms after the script starts).
export function arrivalPlan(blocks) {
  let end = 0;
  const starts = blocks.map(([kind, n], i) => {
    const start = batchDelay(i, true);
    end = Math.max(end, start + revealLength(kind, n));
    return start;
  });
  return { starts, end };
}

// ---- Small maths ----
export const clamp = (v, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
// Frame-rate independent smoothing: move current towards target, keeping exp(-rate * dt) of the gap.
export const damp = (current, target, rate, dt) => target + (current - target) * Math.exp(-rate * dt);
export const easeOutCubic = t => 1 - (1 - clamp(t)) ** 3;
// How far down the page the reader is, 0 to 1.
export const scrollProgress = (scrollY, scrollHeight, viewportHeight) => clamp(scrollY / Math.max(1, scrollHeight - viewportHeight));
// A block's view progress (0 as its top enters at the bottom, 1 as its bottom leaves at the top), like CSS view().
export const viewProgress = (top, height, viewportHeight) => clamp((viewportHeight - top) / Math.max(1, viewportHeight + height));
// Parallax: a heading lags its scroll by up to `amount` px either way, crossing zero halfway through the window.
// The same mapping as portfolio.css's m-parallax on a view timeline (animation-range: cover, -amount to +amount).
export const parallaxOffset = (top, height, viewportHeight, amount) => lerp(-amount, amount, viewProgress(top, height, viewportHeight));
// The page's title starts where it is laid out and lags only as the page leaves the top: 0 at the top, `amount`
// px once the reader has scrolled one window (m-parallax-top on the root scroll timeline, range 0 to 100vh).
export const parallaxTop = (scrollY, viewportHeight, amount) => amount * clamp(scrollY / Math.max(1, viewportHeight));
// A block met above the middle of the window (a reload half way down, a jump to an anchor) appears at once;
// one met lower plays its reveal, which then must finish before it reaches the middle.
export const revealMode = (top, viewportHeight) => (top < viewportHeight * 0.5 ? 'instant' : 'animate');
export const passedMiddle = (top, viewportHeight) => top < viewportHeight * 0.5;
// A block the window jumped past (scrollTo, an anchor far down, a reload) never intersected the window, so it was
// never revealed: once it lies wholly above the window it is shown at once. bottom: in the document, scrollY: px.
export const jumpedPast = (bottom, scrollY) => bottom <= scrollY;
// Once the scroll has settled (SETTLE ms without a scroll event), nothing at or above the window's foot may stay hidden:
// a jump can leave a block in the strip the observer does not count (its -8% margin at the bottom) with nowhere further
// to scroll, and an observer and animation frames wait while a page is hidden. For a block not yet revealed (top and
// bottom in the document), the top to reveal it with, in px from the window's top (-1: wholly above the window, so at
// once; revealMode() decides the rest), or null while it is still below the window.
export const SETTLE = 160;
export function afterJump(top, bottom, scrollY, viewportHeight) {
  if (jumpedPast(bottom, scrollY)) return -1;
  return top < scrollY + viewportHeight ? top - scrollY : null;
}

// ---- Lead paragraphs filled in as they are read (data-fill) ----
// Each word goes from the faint colour (0) to ink (1) as its line's middle crosses from 70% to 40% of the window's
// height, the words of a line one after another (each over `word` of the line's travel), in steps of `step`.
export const FILL = { from: 0.7, to: 0.4, word: 0.35, step: 0.04 };
// A line's progress, 0 to 1: middle is the line's middle in the window (px from its top).
export const lineFill = (middle, viewportHeight) => clamp((FILL.from * viewportHeight - middle) / Math.max(1, (FILL.from - FILL.to) * viewportHeight));
// Word k of the n words of a line, at the line's progress p.
export function wordFill(p, k, n) {
  const start = n > 1 ? (k / (n - 1)) * (1 - FILL.word) : 0;
  return +(Math.round(clamp((p - start) / FILL.word) / FILL.step) * FILL.step).toFixed(2);
}
// Text as words and the whitespace between them, kept exactly, so the words wrap where the sentence did.
export const wordTokens = text => String(text).split(/(\s+)/).filter(Boolean).map(t => ({ text: t, word: !/^\s+$/.test(t) }));
// A paragraph's two copies while it fills: its sentence (visually hidden, read by assistive technology, left out of a
// copied selection) and its words (aria-hidden), each word a span, in the same order and with the same spaces, so
// nothing reflows. It takes plain text, and plain text with words marked as another language (<span lang="zh-Hans">):
// both copies keep the mark, so the sentence is read in the right voice and the words are drawn in the right face.
// Anything else (a link, emphasis) is left as it is: null.
export function fillCopies(doc, el) {
  const original = [...el.childNodes];
  const marked = node => node.nodeType === 1 && node.localName === 'span' && Boolean(node.getAttribute('lang')) && [...node.childNodes].every(child => child.nodeType === 3);
  if (!original.length || !original.every(node => node.nodeType === 3 || marked(node))) return null;
  const sr = doc.createElement('span');
  sr.className = 'visually-hidden fill-sr';
  sr.append(...original.map(node => node.cloneNode(true)));
  const shown = doc.createElement('span');
  shown.setAttribute('aria-hidden', 'true');
  const words = [];
  for (const node of original) {
    let into = shown;
    if (node.nodeType !== 3) { into = doc.createElement('span'); into.setAttribute('lang', node.getAttribute('lang')); shown.append(into); }
    for (const { text, word } of wordTokens(node.textContent)) {
      if (!word) { into.append(text); continue; }
      const w = doc.createElement('span');
      w.className = 'fw';
      w.textContent = text;
      into.append(w);
      words.push(w);
    }
  }
  return { original, sr, shown, words };
}

// ---- The drawn line down the page (frame()'s trace; site/DESIGN.md "Ornament") ----
// rail: the gutter it runs down, `inset` px left of the reading column; loop: the radius of the orbit round each
// chapter's dial; swing: how far into the column it swings in an empty gap (a share of the column, at most maxSwing);
// lead: where its head is, as a share of the window's height below its top (the reading line).
export const TRACE = { inset: 22, loop: 11, swing: 0.3, maxSwing: 300, minGap: 96, lead: 0.62 };
const r1 = n => Math.round(n * 10) / 10;
const cubicAt = (a, b, c, d, t) => { const u = 1 - t; return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d; };
/**
 * The path, in document px. start: [x, y] (the opening's eyebrow); end: [x, y] (just above the footer's invitation);
 * stops: [{ from, to, dial }] in page order, a gap between two blocks (it swings out into it when the gap is tall
 * enough) and, for a chapter, the y of its dial (an orbit loop there). Returns the SVG path data, its length and
 * samples [length, x, y, reach] along it, where reach is the lowest y drawn so far (for the scroll to find it).
 * Lines and cubic curves only, so it is measured here exactly as the browser will draw it.
 */
export function tracePath({ rail, start, end, stops = [], swing = 0, loop = TRACE.loop, minGap = TRACE.minGap }) {
  const segs = [];
  let at = [start[0], start[1]];
  const line = (x, y) => { if (x === at[0] && y === at[1]) return; segs.push([at, [x, y]]); at = [x, y]; };
  const curve = (x1, y1, x2, y2, x, y) => { segs.push([at, [x1, y1], [x2, y2], [x, y]]); at = [x, y]; };
  // From the eyebrow's aurora dash, round into the gutter, heading down.
  curve(start[0] - 14, start[1], rail, start[1] + 8, rail, start[1] + 34);
  stops.forEach((stop, i) => {
    const from = Math.max(stop.from, at[1]);
    if (stop.to - from >= minGap && swing > 0) {
      // An S out into the empty gap and back, vertical where it leaves and rejoins the gutter.
      line(rail, from);
      const h = stop.to - from;
      const s = swing * (i % 2 ? 0.72 : 1);
      const mid = from + h / 2;
      curve(rail, from + h * 0.3, rail + s, mid - h * 0.32, rail + s, mid);
      curve(rail + s, mid + h * 0.32, rail, stop.to - h * 0.3, rail, stop.to);
    } else if (stop.to > at[1]) line(rail, stop.to);
    if (stop.dial != null && stop.dial > at[1]) {
      // An orbit round the dial: a circle on the gutter's outer side, tangent to the line, entered and left heading down.
      line(rail, stop.dial);
      const [cx, cy, k] = [rail - loop, stop.dial, 0.5523 * loop];
      curve(cx + loop, cy + k, cx + k, cy + loop, cx, cy + loop);
      curve(cx - k, cy + loop, cx - loop, cy + k, cx - loop, cy);
      curve(cx - loop, cy - k, cx - k, cy - loop, cx, cy - loop);
      curve(cx + k, cy - loop, cx + loop, cy - k, cx + loop, cy);
    }
  });
  // Down to the invitation, turning right into it.
  if (end && end[1] > at[1] + 40) {
    line(rail, end[1] - 40);
    curve(rail, end[1] - 12, rail + 12, end[1], Math.max(end[0], rail + 24), end[1]);
  }
  let length = 0;
  let reach = start[1];
  const samples = [[0, r1(start[0]), r1(start[1]), r1(reach)]];
  const add = (x, y, from) => {
    length += Math.hypot(x - from[0], y - from[1]);
    reach = Math.max(reach, y);
    samples.push([+length.toFixed(2), r1(x), r1(y), r1(reach)]);
  };
  let d = `M${r1(start[0])} ${r1(start[1])}`;
  for (const seg of segs) {
    if (seg.length === 2) {
      add(seg[1][0], seg[1][1], seg[0]);
      d += `L${r1(seg[1][0])} ${r1(seg[1][1])}`;
      continue;
    }
    const [p0, p1, p2, p3] = seg;
    let prev = p0;
    for (let i = 1; i <= 20; i++) {
      const t = i / 20;
      const p = [cubicAt(p0[0], p1[0], p2[0], p3[0], t), cubicAt(p0[1], p1[1], p2[1], p3[1], t)];
      add(p[0], p[1], prev);
      prev = p;
    }
    d += `C${[p1, p2, p3].map(([x, y]) => `${r1(x)} ${r1(y)}`).join(' ')}`;
  }
  return { d, length: +length.toFixed(2), samples };
}
// How much of the line is drawn when its head has reached document y (the first point that low), interpolated.
export function traceLengthAt(samples, y) {
  if (!samples.length) return 0;
  if (y <= samples[0][3]) return 0;
  const last = samples[samples.length - 1];
  if (y >= last[3]) return last[0];
  let [lo, hi] = [0, samples.length - 1];
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (samples[mid][3] >= y) hi = mid; else lo = mid; }
  // a has not reached y and b has, so b is the lowest point so far and the stretch from a to b crosses y.
  const [a, b] = [samples[lo], samples[hi]];
  return b[2] === a[2] ? a[0] : lerp(a[0], b[0], clamp((y - a[2]) / (b[2] - a[2])));
}
// The point `length` along the line, interpolated between samples.
export function tracePointAt(samples, length) {
  if (!samples.length) return [0, 0];
  if (length <= 0) return [samples[0][1], samples[0][2]];
  const last = samples[samples.length - 1];
  if (length >= last[0]) return [last[1], last[2]];
  let [lo, hi] = [0, samples.length - 1];
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (samples[mid][0] >= length) hi = mid; else lo = mid; }
  const [a, b] = [samples[lo], samples[hi]];
  const t = (length - a[0]) / Math.max(1e-6, b[0] - a[0]);
  return [lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}
// Where the head is meant to be: the reading line, moving down to the window's bottom over the last 12% of the page,
// so the whole line is drawn when the reader reaches the end.
export const traceTarget = (scrollY, viewportHeight, progress) => scrollY + viewportHeight * (TRACE.lead + (1 - TRACE.lead) * clamp((progress - 0.88) / 0.12));

// Words to lines: tops are each word's offsetTop, in order. Words whose tops are within `tolerance` px share a line.
export function groupLines(tops, tolerance = 3) {
  const lines = [];
  let last = -Infinity;
  tops.forEach((top, i) => {
    if (!lines.length || Math.abs(top - last) > tolerance) { lines.push([]); last = top; }
    lines[lines.length - 1].push(i);
  });
  return lines;
}
// "03.2" as odometer columns: digits roll from 0 up to their value; other characters stand still.
export const odometer = text => [...String(text)].map(ch => (/\d/.test(ch) ? { ch, digit: +ch } : { ch, digit: null }));
// A count from 0 to `to` at time t (0 to 1), whole numbers only.
export const countAt = (to, t) => Math.round(to * easeOutCubic(t));
// A card's tilt towards the pointer: at most `max` degrees, pointer given relative to the card's box.
export function tilt(x, y, width, height, max = 1) {
  const nx = clamp((x / Math.max(1, width)) * 2 - 1, -1, 1);
  const ny = clamp((y / Math.max(1, height)) * 2 - 1, -1, 1);
  return { rx: +(-ny * max).toFixed(3), ry: +(nx * max).toFixed(3) };
}

// The orrery (site/ornament.mjs orrery()): the page is its crank. scroll: px scrolled; px, py: the pointer,
// -1 to 1 across the window (0 when there is none); phase: the planet's starting angle in degrees.
// Returns the dial's turn, the planet's place on the ecliptic and whether it is in front, the ecliptic's
// extra turn and the equator's tilt (a vertical scale).
export const ORRERY = { dialPerPx: 0.09, planetPerPx: 0.22, eclipticPerPointer: 4, equatorPerPointer: 0.12, rx: 150, ry: 44 };
export function orreryPose(scroll, px, py, phase) {
  const angle = ((phase + scroll * ORRERY.planetPerPx) % 360 + 360) % 360;
  const a = (angle * Math.PI) / 180;
  const y = Math.sin(a) * ORRERY.ry;
  return {
    dial: +(scroll * ORRERY.dialPerPx).toFixed(2),
    angle,
    planet: { x: +(Math.cos(a) * ORRERY.rx).toFixed(2), y: +y.toFixed(2), front: y >= 0 },
    ecliptic: +(clamp(px, -1, 1) * ORRERY.eclipticPerPointer).toFixed(2),
    equator: +(1 + clamp(py, -1, 1) * ORRERY.equatorPerPointer).toFixed(3),
  };
}
// The crank at the top of the window: how much of its rule is lit, and its wheel's turn (four turns a page).
export const crankPose = progress => ({ fill: +clamp(progress).toFixed(4), angle: +(clamp(progress) * 1440).toFixed(1) });

// The live sky (workspace/skyfield): the options mountSkyfield gets, from the canvas the page wrote (site/pages.mjs
// frame()): the page's preset; a seed only where the page gives one (data-seed), else the preset's own ('page' is
// the homepage's seed, so a page on it has the homepage's stars); and tier 'auto', so the sky chooses its own
// tier from the device and drops to its lowest, with one still frame, on a software renderer. null when the
// visitor asked to save data: then there is no live sky.
export function skyOptions(dataset = {}, { saveData = false } = {}) {
  if (saveData) return null;
  const options = { preset: dataset.preset || 'page', tier: 'auto' };
  if (/^\d+$/.test(dataset.seed || '')) options.seed = Number(dataset.seed);
  return options;
}
// Quiet zones for the sky, in CSS px of the window, at most `max` of them (the sky draws six): a { x, width }
// without y is a column the window's full height; a { x, y, width, height } is a box, kept to the window (a box
// wholly outside it is dropped). Whole pixels.
export function quietZones(rects, width, height, max = 6) {
  const out = [];
  for (const r of rects) {
    const x = Math.max(0, Math.floor(r.x));
    const right = Math.min(width, Math.ceil(r.x + r.width));
    if (right <= x) continue;
    if (r.y === undefined) { out.push({ x, width: right - x }); continue; }
    const y = Math.max(0, Math.floor(r.y));
    const bottom = Math.min(height, Math.ceil(r.y + r.height));
    if (bottom > y) out.push({ x, y, width: right - x, height: bottom - y });
  }
  return out.slice(0, max);
}
// One box round several ({ left, top, width, height }), or null for none.
export function unionRect(rects) {
  if (!rects.length) return null;
  const left = Math.min(...rects.map(r => r.left));
  const top = Math.min(...rects.map(r => r.top));
  return { left, top, width: Math.max(...rects.map(r => r.left + r.width)) - left, height: Math.max(...rects.map(r => r.top + r.height)) - top };
}
// The boxes the sky keeps quiet, in document px ({ left, top, width, height }), measured with rectOf(element):
// column, the reading column from the bottom of the opening (the top of <main> on a page without one) to the end of
// <main>, so the hero illustration beside the title and the footer scene below keep their bright sky; and the rest,
// in page order: the header, the opening's words as two boxes (the eyebrow and the title; what follows the title,
// which is narrower and keeps left of the illustration), the footer's invitation (the whole footer on a page
// without a scene) and the margin notes that are shown.
export function skyBoxes(doc, rectOf) {
  const main = doc.querySelector('main');
  let column = null;
  if (main) {
    const m = rectOf(main);
    const hero = doc.querySelector('.opening');
    const h = hero ? rectOf(hero) : null;
    const from = h ? Math.max(m.top, h.top + h.height) : m.top;
    column = { left: m.left, top: from, width: m.width, height: Math.max(0, m.top + m.height - from) };
  }
  const header = doc.querySelector('.site-header');
  const parts = [...doc.querySelectorAll('.opening-text > *')];
  const cut = parts.findIndex(el => el.tagName === 'H1') + 1 || parts.length;
  // A part with no box (hidden until a script fills it in, as 404's address line is) measures as 0x0 at the window's
  // corner: left out, or the union would stretch to that corner.
  const boxes = list => list.map(rectOf).filter(r => r.width > 0 || r.height > 0);
  const words = [unionRect(boxes(parts.slice(0, cut))), unionRect(boxes(parts.slice(cut)))].filter(Boolean);
  const footer = doc.querySelector('.footer-call') || doc.querySelector('.site-footer');
  const notes = [...doc.querySelectorAll('.margin-note')].filter(n => n.offsetParent).map(rectOf);
  return { column, rest: [...(header ? [rectOf(header)] : []), ...words, ...(footer ? [rectOf(footer)] : []), ...notes] };
}

// ---- The browser part ----
const INTERACTIVE = 'a[href],button,summary,[role="button"],input,select,textarea,label[for]';
// Links and buttons whose label rolls on hover (two stacked copies; the second is hidden from assistive technology).
export const ROLL = '.plate-links>a,.chapter-more a,.cite>summary,.stack-link a';
// Blocks given their reveal by this script (see boot()), as [selector, kind]: markup another module writes (the stones'
// "next part" link, a page's closing links) or a test fixes (the keyword lists).
export const LATE = [['.keywords', 'items'], ['.stone-next', 'rise'], ['.related', 'rise']];
// Cards that lean a degree towards the pointer.
export const TILT = '.plate,.ledger li,.readout li>a';
// Where a visitor's pause (the button at the foot of the page) is kept between pages.
export const HELD_KEY = 'motion-held';
// From this width the pause joins the way to the static page in the left margin's corner (.site-corner, written by
// frame() in site/pages.mjs; portfolio.css places it), so the two read as one quiet group. Narrower, the margin has no
// room for both: the corner holds the link alone and the pause stays at the end of the footer's last line.
export const CORNER_GROUP = '(min-width: 1280px)';
let booted = false;

export function boot(win = globalThis.window) {
  if (booted || !win?.document) return;
  const doc = win.document;
  const root = doc.documentElement;
  // motion-ready is on the page itself, so a second copy of this module (another URL for it) does not boot twice.
  // A page restored from the back/forward cache keeps its state and runs no module again.
  if (root.dataset.look !== 'instrument' || root.classList.contains('motion-ready')) return;
  booted = true;
  root.classList.add('motion-ready');
  const media = query => win.matchMedia?.(query) ?? { matches: false, addEventListener() {} };
  const reduce = media('(prefers-reduced-motion: reduce)');
  const fine = media('(hover: hover) and (pointer: fine)');
  const timelines = Boolean(win.CSS?.supports?.('animation-timeline: scroll()'));
  // Motion that is not welcome (or a script that came too late, after the head's two-second guard): the page is
  // shown as it is, nothing moves, and only the sky loads (it is asked to hold still).
  const still = () => reduce.matches || !root.classList.contains('motion');

  // ---- One loop. Tickers return true while they still have somewhere to go. ----
  const view = { y: win.scrollY, w: win.innerWidth, h: win.innerHeight, docH: root.scrollHeight };
  const pointer = { x: 0.5, y: 0.5, nx: 0, ny: 0, seen: false };
  const tickers = new Set();
  const moving = fn => dt => (still() ? false : fn(dt));
  let frame = 0;
  let last = 0;
  const request = () => { if (!frame) frame = win.requestAnimationFrame(loop); };
  function loop(now) {
    frame = 0;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
    last = now;
    let again = false;
    for (const tick of tickers) if (tick(dt)) again = true;
    if (again) request(); else last = 0;
  }
  win.addEventListener('scroll', () => { view.y = win.scrollY; request(); }, { passive: true });
  win.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
    pointer.x = event.clientX / Math.max(1, view.w);
    pointer.y = event.clientY / Math.max(1, view.h);
    pointer.nx = pointer.x * 2 - 1;
    pointer.ny = pointer.y * 2 - 1;
    pointer.seen = true;
    request();
  }, { passive: true });

  // ---- Measuring: the only place that reads layout (on start, resize and when the page's height changes) ----
  const measured = [];
  const onMeasure = fn => measured.push(fn);
  let measureQueued = 0;
  function measure() {
    measureQueued = 0;
    view.y = win.scrollY;
    view.w = win.innerWidth;
    view.h = win.innerHeight;
    view.docH = root.scrollHeight;
    for (const fn of measured) fn();
    request();
  }
  const queueMeasure = () => { if (!measureQueued) measureQueued = win.requestAnimationFrame(measure); };
  win.addEventListener('resize', queueMeasure);
  if ('ResizeObserver' in win) new win.ResizeObserver(queueMeasure).observe(doc.body);
  const docRect = el => {
    const r = el.getBoundingClientRect();
    return { top: r.top + win.scrollY, left: r.left, width: r.width, height: r.height };
  };
  // An element's top in the document as laid out, ignoring transforms (a block still lowered for its reveal, a
  // heading lagging in its parallax): the offsets up its offset parents (the body is the last, at 0).
  const pageTop = el => { let y = 0; for (let n = el; n; n = n.offsetParent) y += n.offsetTop; return y; };
  const wide = media('(min-width: 900px)');

  // ---- Reveals: every [data-reveal] block, once, as it comes into view ----
  // Blocks whose markup belongs to someone else (the stones' "next part" link) or is fixed by a test (the
  // keyword lists) are marked here instead, and only when they start below the window, so none is ever seen
  // being hidden.
  if (!still()) {
    for (const [selector, kind] of LATE) {
      for (const el of doc.querySelectorAll(selector)) if (!el.dataset.reveal && el.getBoundingClientRect().top > win.innerHeight) el.dataset.reveal = kind;
    }
  }
  const blocks = [...doc.querySelectorAll('[data-reveal]')];
  const revealing = new Map(); // element -> { top (in the document), guard, timer }
  const saved = new WeakMap(); // element -> its original child nodes while they are split or rolling
  function restore(el) {
    const nodes = saved.get(el);
    if (!nodes) return;
    saved.delete(el);
    el.replaceChildren(...nodes);
    el.classList.remove('is-rolling');
  }
  function finish(el) {
    const state = revealing.get(el);
    if (state) clearTimeout(state.timer);
    revealing.delete(el);
    for (const dial of el.querySelectorAll('.is-rolling')) restore(dial);
    restore(el);
    el.classList.add('is-in', 'is-done');
    el.style.removeProperty('--d');
  }
  const finishAll = () => { for (const el of blocks) finish(el); };
  reduce.addEventListener?.('change', () => { if (reduce.matches) { root.classList.remove('motion'); finishAll(); } });

  // Lines: a plain-text block is split into one masked line per rendered line; a block with markup inside rises
  // as one masked line. The original nodes come back when the reveal is over.
  function line(nodes, i) {
    const outer = doc.createElement('span');
    outer.className = 'ln';
    outer.style.setProperty('--li', i);
    const inner = doc.createElement('span');
    inner.className = 'ln-i';
    inner.append(...nodes);
    outer.append(inner);
    return outer;
  }
  function split(list) {
    const plain = [];
    for (const el of list) {
      const nodes = [...el.childNodes];
      saved.set(el, nodes);
      if (nodes.every(node => node.nodeType === 3)) {
        const words = el.textContent.trim().split(/\s+/).map(word => {
          const span = doc.createElement('span');
          span.textContent = word;
          return span;
        });
        el.replaceChildren(...words.flatMap((span, i) => (i ? [doc.createTextNode(' '), span] : [span])));
        plain.push([el, words]);
      } else el.replaceChildren(line(nodes, 0));
    }
    // All the writes above, then one read for every block, then the writes below.
    const tops = plain.map(([, words]) => words.map(span => span.offsetTop));
    plain.forEach(([el, words], k) => {
      el.replaceChildren(...groupLines(tops[k]).map((indices, i) => line([doc.createTextNode(indices.map(j => words[j].textContent).join(' '))], Math.min(i, TIMING.lineCap - 1))));
    });
    for (const el of list) el.classList.add('is-armed');
  }
  // Numerals that roll like an odometer. The real text stays, visually hidden, for assistive technology.
  function roll(el) {
    const text = el.textContent;
    if (!/\d/.test(text) || saved.has(el)) return;
    saved.set(el, [...el.childNodes]);
    const hidden = doc.createElement('span');
    hidden.className = 'visually-hidden';
    hidden.textContent = text;
    const odo = doc.createElement('span');
    odo.className = 'odo';
    odo.setAttribute('aria-hidden', 'true');
    let column = 0;
    for (const { ch, digit } of odometer(text)) {
      if (digit === null) { odo.append(ch); continue; }
      const c = doc.createElement('span');
      c.className = 'odo-c';
      const strip = doc.createElement('span');
      strip.className = 'odo-s';
      strip.style.setProperty('--n', digit);
      strip.style.setProperty('--c', column++);
      strip.textContent = Array.from({ length: digit + 1 }, (_, k) => k).join('\n');
      c.append(strip);
      odo.append(c);
    }
    el.replaceChildren(hidden, odo);
    el.classList.add('is-rolling');
  }
  // entries: [element, its top in the window when it was met]
  function reveal(entries, arriving) {
    const animate = [];
    for (const [el, top] of entries) {
      if (still() || (!arriving && revealMode(top, view.h) === 'instant')) {
        el.classList.add('is-instant');
        finish(el);
      } else animate.push([el, top]);
    }
    const lines = animate.map(([el]) => el).filter(el => el.dataset.reveal === 'lines');
    if (lines.length) split(lines);
    animate.forEach(([el, top], i) => {
      const delay = batchDelay(i, arriving);
      el.style.setProperty('--d', `${delay}ms`);
      const items = el.dataset.reveal === 'items' ? [...el.children] : [];
      items.forEach((item, k) => item.style.setProperty('--i', Math.min(k, TIMING.itemCap - 1)));
      let length = revealLength(el.dataset.reveal, el.dataset.reveal === 'lines' ? el.querySelectorAll('.ln').length : items.length);
      for (const dial of el.querySelectorAll('[data-count]')) {
        length = Math.max(length, odometerLength(dial.textContent));
        roll(dial);
      }
      const art = el.dataset.reveal === 'art';
      revealing.set(el, {
        top: top + view.y,
        // Only a block met below the middle is held to "finish before the middle"; the first screen is above it.
        guard: !arriving && !passedMiddle(top, view.h),
        timer: win.setTimeout(() => finish(el), delay + length + 60 + (art ? TIMING.artWait : 0)),
      });
    });
    // The start states are in place; the frame after next lets them go. The illustration waits for its image to be
    // decoded (at most TIMING.artWait), so it never comes in empty and then pops.
    const go = el => win.requestAnimationFrame(() => win.requestAnimationFrame(() => {
      if (revealing.has(el)) el.classList.add('is-in');
      request();
    }));
    for (const [el] of animate) {
      if (el.dataset.reveal !== 'art') { go(el); continue; }
      const img = el.querySelector('img');
      const decoded = img?.decode ? img.decode().catch(() => {}) : Promise.resolve();
      Promise.race([decoded, new Promise(resolve => win.setTimeout(resolve, TIMING.artWait))]).then(() => go(el));
    }
  }
  tickers.add(() => {
    for (const [el, state] of revealing) if (state.guard && passedMiddle(state.top - view.y, view.h)) finish(el);
    return false;
  });
  if (still() || !('IntersectionObserver' in win)) finishAll();
  else {
    // The first screen at load is the arrival: header, title, lede, readout, in order, in under 900ms.
    const arriving = view.y < view.h * 0.5;
    let first = true;
    // An observer measures the transformed box, and an undrawn rule is slid wholly out of its own box, so a rule is
    // watched through the element it belongs to (its chapter, the readout).
    const watched = new Map(); // observed element -> the blocks it stands for
    const order = new Map(blocks.map((el, i) => [el, i]));
    for (const el of blocks) {
      const target = el.dataset.reveal === 'rule' && el.parentElement ? el.parentElement : el;
      watched.set(target, [...(watched.get(target) || []), el]);
    }
    // A jump (scrollTo, an anchor far down) can carry blocks from below the window to above it without their ever
    // intersecting it: anything wholly above the window is shown at once (as a block met above the middle is), and
    // once the scroll settles anything at or above the window's foot is shown or plays (afterJump()).
    const spans = new Map(); // observed element, not yet revealed -> [top, bottom] in the document
    const io = new win.IntersectionObserver(list => {
      const entering = [];
      for (const entry of list) {
        if (!entry.isIntersecting) continue;
        io.unobserve(entry.target);
        spans.delete(entry.target);
        for (const el of watched.get(entry.target) || []) entering.push([el, entry.boundingClientRect.top]);
      }
      entering.sort((a, b) => order.get(a[0]) - order.get(b[0]));
      if (entering.length) reveal(entering, first && arriving);
      first = false;
    }, { rootMargin: '0px 0px -8% 0px' });
    for (const target of watched.keys()) io.observe(target);
    onMeasure(() => {
      for (const target of watched.keys()) {
        if (!watched.get(target).some(el => !el.classList.contains('is-in') && !revealing.has(el))) { spans.delete(target); continue; }
        const r = docRect(target);
        spans.set(target, [r.top, r.top + r.height]);
      }
    });
    // targets: [[observed element, its top in the window to reveal it with]]
    const revealNow = targets => {
      if (!targets.length) return;
      for (const [target] of targets) { io.unobserve(target); spans.delete(target); }
      reveal(targets.flatMap(([target, top]) => watched.get(target).map(el => [el, top])).sort((a, b) => order.get(a[0]) - order.get(b[0])), false);
    };
    tickers.add(() => {
      const passed = [];
      for (const [target, [, bottom]] of spans) if (jumpedPast(bottom, view.y)) passed.push([target, -1]);
      revealNow(passed);
      return false;
    });
    // The settle check runs on a timer, not a frame, so it also runs where frames are held back (a hidden page).
    let settling = 0;
    const settle = () => {
      settling = 0;
      view.y = win.scrollY;
      const due = [];
      for (const [target, [top, bottom]] of spans) {
        const at = afterJump(top, bottom, view.y, view.h);
        if (at !== null) due.push([target, at]);
      }
      revealNow(due);
    };
    win.addEventListener('scroll', () => { win.clearTimeout(settling); settling = win.setTimeout(settle, SETTLE); }, { passive: true });
  }

  // ---- Lead paragraphs filled in as they are read (data-fill; FILL above; portfolio.css colours the words) ----
  // A paragraph of plain text (or with words marked as another language) is split into words (aria-hidden) beside its
  // original sentence (visually hidden): fillCopies() above. Find in page (Cmd/Ctrl+F) and reduced motion put the
  // sentence back for good.
  const fills = [];
  if (!still()) {
    for (const el of doc.querySelectorAll('[data-fill]')) {
      const copies = fillCopies(doc, el);
      if (!copies) continue;
      el.replaceChildren(copies.sr, copies.shown);
      el.classList.add('is-filling');
      fills.push({ el, original: copies.original, words: copies.words.map(w => ({ el: w, f: -1 })), lines: [] });
    }
  }
  const paintFills = () => {
    for (const f of fills) {
      for (const line of f.lines) {
        const p = lineFill(line.middle - view.y, view.h);
        line.words.forEach((w, k) => {
          const v = wordFill(p, k, line.words.length);
          if (v !== w.f) { w.f = v; w.el.style.setProperty('--f', v); }
        });
      }
    }
  };
  const unfill = () => {
    for (const f of fills.splice(0)) { f.el.replaceChildren(...f.original); f.el.classList.remove('is-filling'); }
  };
  if (fills.length) {
    onMeasure(() => {
      // One read per word (its line), then the colours, before anything is painted.
      for (const f of fills) {
        const top = pageTop(f.el);
        const tops = f.words.map(w => w.el.offsetTop);
        f.lines = groupLines(tops).map(indices => ({ middle: top + tops[indices[0]] + f.words[indices[0]].el.offsetHeight / 2, words: indices.map(i => f.words[i]) }));
      }
      paintFills();
    });
    tickers.add(moving(() => { paintFills(); return false; }));
    doc.addEventListener('keydown', event => { if ((event.metaKey || event.ctrlKey) && !event.altKey && String(event.key).toLowerCase() === 'f') unfill(); });
    reduce.addEventListener?.('change', () => { if (reduce.matches) unfill(); });
  }

  // ---- Hover and focus: labels roll (any pointer; the first copy is the label, so nothing is hover-only) ----
  if (!still()) {
    for (const el of doc.querySelectorAll(ROLL)) {
      const text = [...el.childNodes].find(node => node.nodeType === 3 && node.textContent.trim());
      if (!text) continue;
      const label = text.textContent.trim();
      const wrap = doc.createElement('span');
      wrap.className = 'roll';
      const a = doc.createElement('span');
      a.className = 'roll-a';
      a.textContent = label;
      const b = doc.createElement('span');
      b.className = 'roll-b';
      b.setAttribute('aria-hidden', 'true');
      b.textContent = label;
      wrap.append(a, b);
      text.replaceWith(wrap, ...(/\s$/.test(text.textContent) ? [doc.createTextNode(' ')] : []));
      el.classList.add('has-roll');
    }
  }

  // ---- Fine pointers: cards lean a degree towards the pointer; an aurora ring finds interactive things ----
  if (!still() && fine.matches) {
    let card = null;
    let box = null;
    let boxY = 0; // the scroll the card's box was measured at (the one scroll listener above keeps view.y)
    const lean = { rx: 0, ry: 0 };
    const release = () => { if (card) { card.style.removeProperty('transform'); card.classList.remove('is-leaning'); } card = null; box = null; };
    doc.addEventListener('pointerover', event => {
      const next = event.target.closest?.(TILT) || null;
      if (next === card) return;
      release();
      // A card leans only once its own reveal is over (its transform is the reveal's until then).
      if (next && !next.closest('[data-reveal]:not(.is-done)')) { card = next; card.classList.add('is-leaning'); }
    });
    doc.addEventListener('pointermove', event => {
      if (!card || event.pointerType !== 'mouse') return;
      if (!box || boxY !== view.y) { box = card.getBoundingClientRect(); boxY = view.y; }
      Object.assign(lean, tilt(event.clientX - box.left, event.clientY - box.top, box.width, box.height, card.matches('.plate') ? 0.6 : 1));
      request();
    }, { passive: true });
    tickers.add(moving(() => {
      if (card) card.style.transform = `perspective(1400px) rotateX(${lean.rx}deg) rotateY(${lean.ry}deg)`;
      return false;
    }));
    const ring = doc.createElement('div');
    ring.className = 'm-ring';
    ring.setAttribute('aria-hidden', 'true');
    doc.body.append(ring);
    const at = { x: -100, y: -100, s: 0.6, o: 0 };
    let target = { s: 0.6, o: 0 };
    doc.addEventListener('pointerover', event => {
      const hit = event.target.closest?.(INTERACTIVE);
      // Over the publication plate the Canvas UI lens follows the pointer instead.
      const lens = event.target.closest?.('.plate.has-lens');
      target = hit && !lens ? { s: 1, o: 1 } : { s: 0.6, o: 0 };
      request();
    });
    root.addEventListener('pointerleave', () => { target = { s: 0.6, o: 0 }; request(); });
    tickers.add(moving(dt => {
      const x = pointer.x * view.w;
      const y = pointer.y * view.h;
      if (at.o < 0.01 && target.o === 0) { at.x = x; at.y = y; }
      at.x = damp(at.x, x, 22, dt);
      at.y = damp(at.y, y, 22, dt);
      at.s = damp(at.s, target.s, 14, dt);
      at.o = damp(at.o, target.o, 14, dt);
      ring.style.transform = `translate3d(${at.x.toFixed(1)}px,${at.y.toFixed(1)}px,0) scale(${at.s.toFixed(3)})`;
      ring.style.opacity = at.o.toFixed(3);
      return Math.abs(at.x - x) > 0.3 || Math.abs(at.y - y) > 0.3 || Math.abs(at.s - target.s) > 0.002 || Math.abs(at.o - target.o) > 0.002;
    }));
  }

  // ---- Parallax for large headings and the scenes, where CSS view timelines are missing (portfolio.css has the
  // other half). The amount is the element's --parallax, so a narrower screen's smaller amount holds here too. ----
  if (!still() && !timelines) {
    const parallax = [...doc.querySelectorAll('[data-parallax],[data-parallax-top],.stone-next .next')].map(el => ({ el, top: 'parallaxTop' in el.dataset, amount: +(el.dataset.parallax || el.dataset.parallaxTop) || 16, at: 0, height: 0, offset: 0 }));
    onMeasure(() => {
      for (const p of parallax) {
        const r = docRect(p.el);
        p.at = r.top - p.offset; // the box as laid out, without the offset this script gave it
        p.height = r.height;
        p.amount = parseFloat(win.getComputedStyle(p.el).getPropertyValue('--parallax')) || p.amount;
      }
    });
    tickers.add(moving(() => {
      for (const p of parallax) {
        const top = p.at - view.y;
        if (top > view.h + 200 || top + p.height < -200) continue;
        p.offset = p.top ? parallaxTop(view.y, view.h, p.amount) : parallaxOffset(top, p.height, view.h, p.amount);
        p.el.style.transform = `translate3d(0,${p.offset.toFixed(1)}px,0)`;
      }
      return false;
    }));
  }

  // ---- The chapters' giant numerals drift against their pinned headings (900px and up), where CSS view timelines
  // are missing: the same mapping as portfolio.css's m-parallax on the chapter's view timeline. ----
  if (!still() && !timelines) {
    const drifts = [...doc.querySelectorAll('[data-drift]')].map(el => ({ el, box: el.closest('.chapter') || el.parentElement, amount: +el.dataset.drift || 0, top: 0, height: 0, on: false }));
    if (drifts.length) {
      onMeasure(() => { for (const d of drifts) { d.top = pageTop(d.box); d.height = d.box.offsetHeight; } });
      tickers.add(moving(() => {
        for (const d of drifts) {
          if (!wide.matches) { if (d.on) { d.el.style.removeProperty('transform'); d.on = false; } continue; }
          const top = d.top - view.y;
          if (top > view.h + 100 || top + d.height < -100) continue;
          d.el.style.transform = `translate3d(0,${parallaxOffset(top, d.height, view.h, d.amount).toFixed(1)}px,0)`;
          d.on = true;
        }
        return false;
      }));
    }
  }

  // ---- The hero illustration follows a mouse a few px (its outer layer has the scroll's parallax) ----
  const artIn = doc.querySelector('.hero-art-in');
  if (artIn && !still() && fine.matches) {
    const at = { x: 0, y: 0 };
    let box = null;
    onMeasure(() => { box = docRect(artIn); });
    tickers.add(moving(dt => {
      const [tx, ty] = pointer.seen ? [pointer.nx * 10, pointer.ny * 6] : [0, 0];
      at.x = damp(at.x, tx, 3, dt);
      at.y = damp(at.y, ty, 3, dt);
      if (box && box.top - view.y < view.h && box.top + box.height - view.y > 0) artIn.style.transform = `translate3d(${at.x.toFixed(2)}px,${at.y.toFixed(2)}px,0)`;
      return Math.abs(at.x - tx) > 0.05 || Math.abs(at.y - ty) > 0.05;
    }));
  }

  // ---- The drawn line down the page (frame()'s trace; tracePath above) ----
  // Built from the page's layout at every measure: the reading column's left edge (the gutter is just outside it),
  // the eyebrow it starts from, the gaps between the blocks of <main> (it swings out into the tall ones), each
  // chapter's dial (an orbit loop) and the footer's invitation, where it ends. While motion runs it is drawn as far
  // as the reading line, its aurora head there; under reduced motion it is drawn whole and fainter, once.
  const trace = doc.querySelector('svg.trace');
  if (trace) {
    const path = trace.querySelector('.trace-path');
    const head = trace.querySelector('.trace-head');
    let built = null;
    let drawn = -1;
    // Drawn to whole px: the eased length keeps changing in tiny steps, and each write repaints the line, so the two
    // writes are skipped while the rounded length stays the same.
    let painted = NaN;
    const paintTrace = () => {
      const at = Math.round(drawn);
      if (at === painted) return;
      painted = at;
      path.style.strokeDashoffset = (1000 * (1 - at / Math.max(1, built.length))).toFixed(2);
      const [x, y] = tracePointAt(built.samples, at);
      head?.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
    };
    onMeasure(() => {
      built = null;
      painted = NaN;
      const main = doc.querySelector('main');
      if (!wide.matches || !main || !path) { path?.removeAttribute('d'); return; }
      const column = docRect(main);
      const rail = column.left - Math.min(TRACE.inset, column.left * 0.5);
      const loop = Math.max(4, Math.min(TRACE.loop, (rail - 4) / 2));
      const startEl = doc.querySelector('[data-trace="start"]');
      const endEl = doc.querySelector('[data-trace="end"]');
      const start = startEl ? [column.left, pageTop(startEl) + startEl.offsetHeight / 2] : [column.left, column.top];
      // The blocks of <main> in order (the page scale and anything else taken out of the flow aside).
      const blocks = [...main.children].filter(el => el.offsetParent && !/^(?:absolute|fixed)$/.test(win.getComputedStyle(el).position)).map(el => {
        // A chapter's dial, as laid out at the top of its rail (its heading may be pinned elsewhere just now).
        const top = pageTop(el);
        const railEl = el.matches('.chapter') ? el.querySelector('.chapter-rail') : null;
        const dial = railEl?.querySelector('.dial');
        return { top, bottom: top + el.offsetHeight, dial: dial ? pageTop(railEl) + dial.offsetTop + dial.offsetHeight / 2 : null };
      });
      const stops = blocks.slice(1).map((b, i) => ({ from: blocks[i].bottom, to: b.top, dial: b.dial }));
      const end = endEl ? [column.left + 4, pageTop(endEl) - 20] : null;
      if (end && blocks.length) stops.push({ from: blocks[blocks.length - 1].bottom, to: end[1] - 80, dial: null });
      built = tracePath({ rail, start, end, stops, loop, swing: Math.min(TRACE.maxSwing, column.width * TRACE.swing) });
      path.setAttribute('d', built.d);
      trace.classList.toggle('is-live', !still());
      trace.classList.toggle('is-still', still());
      if (still()) { path.style.removeProperty('stroke-dashoffset'); return; }
      // Met at the top, it draws itself in to the reading line; met further down (a reload), it is simply there.
      if (drawn < 0) drawn = view.y < view.h * 0.5 ? 0 : traceLengthAt(built.samples, traceTarget(view.y, view.h, scrollProgress(view.y, view.docH, view.h)));
      drawn = Math.min(drawn, built.length);
      paintTrace();
    });
    tickers.add(moving(dt => {
      if (!built) return false;
      const target = traceLengthAt(built.samples, traceTarget(view.y, view.h, scrollProgress(view.y, view.docH, view.h)));
      drawn = damp(drawn, target, 8, dt);
      paintTrace();
      return Math.abs(drawn - target) > 0.5;
    }));
    reduce.addEventListener?.('change', () => {
      if (!reduce.matches) return;
      trace.classList.remove('is-live');
      trace.classList.add('is-still');
      path?.style.removeProperty('stroke-dashoffset');
    });
  }

  // ---- The crank at the top of the window, where CSS scroll timelines are missing ----
  const crank = doc.querySelector('.crank');
  if (crank && !still() && !timelines) {
    tickers.add(moving(() => {
      const { fill, angle } = crankPose(scrollProgress(view.y, view.docH, view.h));
      crank.style.setProperty('--p', fill);
      crank.style.setProperty('--turn', `${angle}deg`);
      return false;
    }));
  }

  // ---- The page scale's numerals count up on arrival (wide screens only, where the scale is shown) ----
  const numerals = [...doc.querySelectorAll('.scale-numerals span')];
  if (!still() && numerals[0]?.offsetParent && view.y < view.h * 0.5) {
    const started = win.performance.now() + 200;
    const targets = numerals.map(el => parseInt(el.textContent, 10));
    numerals.forEach(el => { el.textContent = '0'; });
    tickers.add(function counting() {
      const t = clamp((win.performance.now() - started) / 700);
      numerals.forEach((el, i) => { el.textContent = String(countAt(targets[i], t)); });
      if (t < 1 && !still()) return true;
      numerals.forEach((el, i) => { el.textContent = String(targets[i]); });
      tickers.delete(counting);
      return false;
    });
  }

  // ---- The orrery: the page is its crank, the pointer tilts it ----
  const orrery = doc.querySelector('svg.orrery');
  if (orrery && !still()) {
    const [dial, eq, ecl, planet] = ['.o-dial-g', '.o-eq', '.o-ecl', '.o-planet'].map(name => orrery.querySelector(name));
    const phase = +orrery.dataset.phase || 0;
    const home = planet ? [+planet.getAttribute('cx'), +planet.getAttribute('cy')] : [0, 0];
    let box = { top: 0, height: 0 };
    onMeasure(() => { box = docRect(orrery); });
    // As it is revealed, the dial turns into place and the planet slides along its orbit to where the page puts
    // it; met above the middle of the window (and so shown at once) it is simply there.
    const start = orreryPose(view.y, 0, 0, phase);
    const state = { dial: start.dial - 38, angle: start.angle - 70, ecl: 0, eq: 1 };
    let shown = false;
    tickers.add(moving(dt => {
      const tilted = pointer.seen && fine.matches;
      const pose = orreryPose(view.y, tilted ? pointer.nx : 0, tilted ? pointer.ny : 0, phase);
      if (!shown) {
        if (!orrery.classList.contains('is-in')) return false;
        shown = true;
        if (orrery.classList.contains('is-instant')) Object.assign(state, { dial: pose.dial, angle: pose.angle });
      }
      const gap = ((pose.angle - state.angle) % 360 + 540) % 360 - 180; // the short way round
      state.dial = damp(state.dial, pose.dial, 6, dt);
      state.angle = damp(state.angle, state.angle + gap, 5, dt);
      state.ecl = damp(state.ecl, pose.ecliptic, 4, dt);
      state.eq = damp(state.eq, pose.equator, 4, dt);
      const top = box.top - view.y;
      if (top < view.h + 100 && top + box.height > -100) {
        const a = (state.angle * Math.PI) / 180;
        const [x, y] = [Math.cos(a) * ORRERY.rx, Math.sin(a) * ORRERY.ry];
        dial?.setAttribute('transform', `rotate(${state.dial.toFixed(2)})`);
        eq?.setAttribute('transform', `scale(1 ${state.eq.toFixed(4)})`);
        ecl?.setAttribute('transform', `rotate(${state.ecl.toFixed(2)})`);
        // Behind the sphere (the dashed half) the planet is smaller and dimmer.
        planet?.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${y >= 0 ? 1 : 0.7}) translate(${-home[0]} ${-home[1]})`);
        planet?.setAttribute('opacity', y >= 0 ? '1' : '0.45');
      }
      return Math.abs(state.dial - pose.dial) > 0.02 || Math.abs(gap) > 0.05 || Math.abs(state.ecl - pose.ecliptic) > 0.01 || Math.abs(state.eq - pose.equator) > 0.0005;
    }));
  }

  measure();

  // ---- A visitor's pause for what moves by itself (WCAG 2.2.2): the sky's drift, About's tag bubbles, Art's Claudes ----
  // A button at the end of the footer's last line (from 1280px, CORNER_GROUP, in the window's corner above the way to
  // the static page), made only where something does move by itself: the sky once it runs and drifts, the bubbles, and
  // the Claudes.
  // Pressed (aria-pressed), it holds the sky still where it is and stops the bubbles (html.motion-held,
  // which workspace/tag-bubbles/bubbles.js and workspace/claudes/claudes.js read, and a 'motion-held' event on the document); the choice is kept for the
  // next page (localStorage, where there is one). Under reduced motion nothing drifts, so there is no button.
  let held = false;
  try { held = win.localStorage?.getItem(HELD_KEY) === '1'; } catch { /* storage is optional */ }
  root.classList.toggle('motion-held', held);
  let liveSky = null;
  let toggle = null;
  const bubbles = Boolean(doc.querySelector('.experience .tags'));
  const claudes = Boolean(doc.querySelector('[data-claudes]'));
  const offerPause = () => {
    if (reduce.matches) return;
    const label = `Pause the ${[liveSky && 'sky', bubbles && 'bubbles', claudes && 'Claudes'].filter(Boolean).join(' and ')}`;
    if (toggle) { toggle.textContent = label; return; }
    const foot = doc.querySelector('.footer-bottom');
    if (!foot) return;
    toggle = doc.createElement('button');
    toggle.type = 'button';
    toggle.className = 'motion-toggle';
    toggle.textContent = label;
    toggle.setAttribute('aria-pressed', String(held));
    toggle.addEventListener('click', () => {
      held = !held;
      toggle.setAttribute('aria-pressed', String(held));
      root.classList.toggle('motion-held', held);
      try { win.localStorage?.setItem(HELD_KEY, held ? '1' : '0'); } catch { /* storage is optional */ }
      liveSky?.hold?.(held || still());
      doc.dispatchEvent(new win.CustomEvent('motion-held', { detail: { held } }));
    });
    foot.append(toggle);
    const corner = doc.querySelector('.site-corner');
    if (!corner) return;
    const wide = media(CORNER_GROUP);
    const place = () => (wide.matches ? corner.prepend(toggle) : foot.append(toggle));
    place();
    wide.addEventListener?.('change', place);
  };
  if (bubbles || claudes) offerPause();

  // ---- After the first paint and the load: the live sky, then Canvas UI ----
  const afterLoad = fn => {
    const go = () => (win.requestIdleCallback ? win.requestIdleCallback(fn, { timeout: 1500 }) : win.setTimeout(fn, 200));
    if (doc.readyState === 'complete') go(); else win.addEventListener('load', go, { once: true });
  };
  const canvas = doc.querySelector('canvas.skyfield');
  // The sky drifts only where motion runs: when it does not (the script came after the head's guard), it is held still
  // and follows neither the scroll nor the pointer, like everything else on the page.
  const onLive = sky => {
    if (still() || sky.stats?.().reducedMotion) return;
    liveSky = sky;
    offerPause();
  };
  if (canvas) afterLoad(() => mountSky(win, canvas, { view, pointer, tickers, request, onMeasure, measure: queueMeasure, docRect, still, held: () => held, onLive }));
  if (!still() && 'WebGL2RenderingContext' in win && !win.navigator?.connection?.saveData) {
    afterLoad(() => import('/canvasui/adapter.js').then(m => m.mountCanvasUi({ root: doc })).catch(() => { /* the page is complete without it */ }));
  }
}

// ---- The live sky: workspace/skyfield, copied to /skyfield/ by its own build (workspace/skyfield/README.md) ----
// As this loader uses it: mountSkyfield(canvas, skyOptions(...)) returns { ready, setScroll, setPointer,
// setQuietZones, dispose, ... } and starts drawing when the browser is idle; `ready` resolves true after the first
// frame, false without WebGL 2, on a shader error or after dispose. The sky handles reduced motion (one still
// frame), hidden tabs, an off-screen canvas, a lost context and the canvas's opacity (0 until its first frame,
// then a fade) itself. This loader is its only source of scroll and pointer: the sky listens to neither.
// - setScroll(progress): how far down the page, 0 to 1 (the same reckoning as the crank and the page scale).
// - setPointer(x, y): the pointer, -1 to 1 across the window each way, y down (0, 0 when there is none).
// - setQuietZones(zones): where text sits, in CSS px of the window (the canvas is fixed at its top left), as boxes
//   { x, y, width, height } (skyBoxes()): the reading column (<main> from below the opening to its end, so neither the
//   hero illustration nor the footer scene is dimmed into a box), the page scale, and while on screen the header, the
//   opening's words, the footer's invitation (or the whole footer on a page without a scene) and the margin notes;
//   at most six, in that order. The sky keeps its brightness under a ceiling there; portfolio.css lays a soft night
//   scrim behind the same text (html.sky-live). Boxes are measured with the rest of the layout and sent only when
//   they change, so the sky never reads layout itself.
// Without the module (not built, failing, an unknown preset) or WebGL 2, the sky is disposed, the canvas removed and
// the CSS sky and the static margin stars stay as they were. load: how the module is fetched (the tests pass the
// source file).
// - hold(on): held still where it is (no drift; zones still redraw). still(): the page's own motion is off (the script
//   came too late), so the sky holds still and is fed no scroll or pointer; held(): the visitor paused it. onLive(sky):
//   called once its first frame is up.
export async function mountSky(win, canvas, { view, pointer, tickers, request, onMeasure, measure, docRect, still = () => false, held = () => false, onLive = () => {} }, load = () => import('/skyfield/skyfield.js')) {
  const doc = win.document;
  const root = doc.documentElement;
  // Mounted once per canvas (canvas.dataset.skyfield is the sky's own status).
  if (canvas.dataset.skyfield) return null;
  const options = skyOptions(canvas.dataset, { saveData: Boolean(win.navigator?.connection?.saveData) });
  let sky = null;
  let gone = false;
  const give = () => {
    if (gone) return;
    gone = true;
    try { sky?.dispose?.(); } catch { /* already released */ }
    root.classList.remove('sky-live');
    canvas.remove();
  };
  // Chart paper (data-theme="paper") has no night sky to draw.
  if (!options || root.dataset.theme === 'paper' || !('WebGL2RenderingContext' in win)) return give();
  try {
    const { mountSkyfield } = await load();
    sky = mountSkyfield(canvas, options) || null;
  } catch { sky = null; }
  if (!sky) return give();
  if (still() || held()) sky.hold?.(true);
  // The scrim goes on with the sky's first frame, not before; no frame (no WebGL 2, a shader error) and the canvas goes.
  Promise.resolve(sky.ready ?? true).then(ok => {
    if (!ok) return give();
    if (gone) return;
    root.classList.add('sky-live');
    onLive(sky);
  }, give);
  let fixed = [];
  let boxes = [];
  onMeasure(() => {
    // In the document's coordinates; the ticker moves them with the scroll and quietZones() drops those off screen.
    const { column, rest } = skyBoxes(doc, docRect);
    boxes = [column, ...rest];
    const scale = doc.querySelector('.page-scale .scale-track');
    const s = scale?.offsetParent ? scale.getBoundingClientRect() : null;
    fixed = s ? [{ x: s.left, y: s.top, width: s.width, height: s.height }] : [];
  });
  measure();
  let sent = '';
  tickers.add(function feedSky() {
    if (gone) { tickers.delete(feedSky); return false; }
    if (!still()) {
      sky.setScroll(scrollProgress(view.y, view.docH, view.h));
      sky.setPointer(pointer.seen ? pointer.nx : 0, pointer.seen ? pointer.ny : 0);
    }
    const onScreen = boxes.map(b => (b ? { x: b.left, y: b.top - view.y, width: b.width, height: b.height } : null));
    // The reading column first, then the page scale (fixed), then the rest in page order.
    const zones = quietZones([...onScreen.slice(0, 1).filter(Boolean), ...fixed, ...onScreen.slice(1)], view.w, view.h);
    const key = JSON.stringify(zones);
    if (key !== sent) { sent = key; sky.setQuietZones(zones); }
    return false;
  });
  request();
  return sky;
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') boot(window);
