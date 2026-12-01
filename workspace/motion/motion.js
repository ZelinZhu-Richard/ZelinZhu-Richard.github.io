// Motion for the instrument pages (site/DESIGN.md, "Motion"). No dependencies, progressive enhancement.
//
// The page is complete without this file. An inline script in the page's head adds html.motion before the
// first paint (only when motion is welcome); portfolio.css hides the blocks that will be revealed only under
// that class, on screens, and only while it is there. This module then reveals them, once each, as they come
// into view, and drives the parts that follow the scroll and the pointer. If it never runs, the inline script
// takes html.motion away again after two seconds and everything is simply there.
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

// ---- The browser part ----
const INTERACTIVE = 'a[href],button,summary,[role="button"],input,select,textarea,label[for]';
// Links and buttons whose label rolls on hover (two stacked copies; the second is hidden from assistive technology).
export const ROLL = '.plate-links>a,.chapter-more a,.cite>summary,.stack-link a';
// Blocks given their reveal by this script (see boot()), as [selector, kind].
export const LATE = [['.keywords', 'items'], ['.stone-next', 'rise']];
// Cards that lean a degree towards the pointer.
export const TILT = '.plate,.ledger li,.readout li>a';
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
      revealing.set(el, {
        top: top + view.y,
        // Only a block met below the middle is held to "finish before the middle"; the first screen is above it.
        guard: !arriving && !passedMiddle(top, view.h),
        timer: win.setTimeout(() => finish(el), delay + length + 60),
      });
    });
    // The start states are in place; the frame after next lets them go.
    if (animate.length) win.requestAnimationFrame(() => win.requestAnimationFrame(() => {
      for (const [el] of animate) if (revealing.has(el)) el.classList.add('is-in');
      request();
    }));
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
    const io = new win.IntersectionObserver(list => {
      const entering = [];
      for (const entry of list) {
        if (!entry.isIntersecting) continue;
        io.unobserve(entry.target);
        for (const el of watched.get(entry.target) || []) entering.push([el, entry.boundingClientRect.top]);
      }
      entering.sort((a, b) => order.get(a[0]) - order.get(b[0]));
      if (entering.length) reveal(entering, first && arriving);
      first = false;
    }, { rootMargin: '0px 0px -8% 0px' });
    for (const target of watched.keys()) io.observe(target);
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

  // ---- Parallax for large headings, where CSS view timelines are missing (portfolio.css has the other half) ----
  if (!still() && !timelines) {
    const parallax = [...doc.querySelectorAll('[data-parallax],[data-parallax-top],.stone-next .next')].map(el => ({ el, top: 'parallaxTop' in el.dataset, amount: +(el.dataset.parallax || el.dataset.parallaxTop) || 16, at: 0, height: 0, offset: 0 }));
    onMeasure(() => {
      for (const p of parallax) {
        const r = docRect(p.el);
        p.at = r.top - p.offset; // the box as laid out, without the offset this script gave it
        p.height = r.height;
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

  // ---- After the first paint and the load: the live sky, then Canvas UI ----
  const afterLoad = fn => {
    const go = () => (win.requestIdleCallback ? win.requestIdleCallback(fn, { timeout: 1500 }) : win.setTimeout(fn, 200));
    if (doc.readyState === 'complete') go(); else win.addEventListener('load', go, { once: true });
  };
  const canvas = doc.querySelector('canvas.skyfield');
  if (canvas) afterLoad(() => mountSky(win, canvas, { view, pointer, tickers, request, onMeasure, measure: queueMeasure, docRect }));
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
// - setQuietZones(zones): where text sits, in CSS px of the window (the canvas is fixed at its top left): the
//   reading column (<main>) as a full-height column { x, width }, then boxes { x, y, width, height } for the page
//   scale and, while on screen, the header, the footer (both wider than the column on wide screens) and the margin
//   notes; at most six, in that order. The sky keeps its brightness under a ceiling there; portfolio.css lays a
//   night scrim there too (html.sky-live). Boxes are measured with the rest of the layout and sent only when they
//   change, so the sky never reads layout itself.
// Without the module (not built, failing, an unknown preset) or WebGL 2, the sky is disposed, the canvas removed and
// the CSS sky and the static margin stars stay as they were. load: how the module is fetched (the tests pass the
// source file).
export async function mountSky(win, canvas, { view, pointer, tickers, request, onMeasure, measure, docRect }, load = () => import('/skyfield/skyfield.js')) {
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
  // The scrim goes on with the sky's first frame, not before; no frame (no WebGL 2, a shader error) and the canvas goes.
  Promise.resolve(sky.ready ?? true).then(ok => (ok ? !gone && root.classList.add('sky-live') : give()), give);
  let column = null;
  let fixed = [];
  let boxes = [];
  onMeasure(() => {
    const r = doc.querySelector('main')?.getBoundingClientRect();
    column = r ? { x: r.left, width: r.width } : null;
    const scale = doc.querySelector('.page-scale .scale-track');
    const s = scale?.offsetParent ? scale.getBoundingClientRect() : null;
    fixed = s ? [{ x: s.left, y: s.top, width: s.width, height: s.height }] : [];
    // In the document's coordinates; the ticker moves them with the scroll and quietZones() drops those off screen.
    boxes = [...doc.querySelectorAll('.site-header,.site-footer'), ...[...doc.querySelectorAll('.margin-note')].filter(n => n.offsetParent)].map(docRect);
  });
  measure();
  let sent = '';
  tickers.add(function feedSky() {
    if (gone) { tickers.delete(feedSky); return false; }
    sky.setScroll(scrollProgress(view.y, view.docH, view.h));
    sky.setPointer(pointer.seen ? pointer.nx : 0, pointer.seen ? pointer.ny : 0);
    const onScreen = boxes.map(b => ({ x: b.left, y: b.top - view.y, width: b.width, height: b.height }));
    const zones = quietZones([...(column ? [column] : []), ...fixed, ...onScreen], view.w, view.h);
    const key = JSON.stringify(zones);
    if (key !== sent) { sent = key; sky.setQuietZones(zones); }
    return false;
  });
  request();
  return sky;
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') boot(window);
