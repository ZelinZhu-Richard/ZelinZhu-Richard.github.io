// The viewer for "Richard, All the Way Down" (/art/zoom/): one canvas, eight scenes, each seen through the door of the
// one before it, zooming in for ever. No dependencies. The maths is geometry.js (pure, tested); this file loads the
// pictures, keeps the zoom position, draws each frame and wires the controls. site/DESIGN.md ("The zooming picture") describes the behaviour; README.md the data.
//
// It reads the scenes from the page itself (<script type="application/json" id="zoom-data">) and asks the network for
// nothing but the scene pictures on this site, which it loads two ahead of where the zoom is.
import {
  DRIFT, DETAIL_FEATHER, makeLoop, plan, gate, logOf, tOf, split, doorOpening, softLayers, detailAlpha, rectInView, bearAt, bearHit,
  enteredAt, nearestStart, sceneFromHash, toScene, mod,
} from './geometry.js';

const SPEEDS = [['Slow', 0.5], ['Normal', 1], ['Fast', 2]];
const WHEEL = 0.0016; // log-zoom per pixel of wheel or trackpad scroll
const PINCH_WHEEL = 0.01; // a trackpad pinch (a wheel event with ctrlKey)
const DRAG = 0.005; // log-zoom per pixel dragged
const NUDGE = Math.log(1.5); // an arrow key or + and -
const STEP_MAX = 0.6; // log-zoom one input event may move at most (under ln 2, the widening's span)
const PUSH_TIME = 1.1; // seconds for a push from the wheel or a drag to ease back into the drift
const PUSH_MAX = 1.6; // log-zoom per second
const PAN_KEEP = Math.log(2); // looking round (pan) eases back to the centred crop by e for each doubling of the zoom
const PAN_STEP = 0.3; // of the window, for a left or right arrow
const CLICK_SLOP = 6; // px a press may move and still be a click
const QUIET_AFTER = 3000; // ms without the pointer moving before the controls fade
const FADE_MS = 450; // a cross-fade between scenes (reduced motion)
const LOADING_AFTER = 250; // ms held at a door before "Loading" shows
const TRIES = 4; // attempts at each picture before "Could not load" (then again when the browser is back online)
const RETRY_MS = 1500; // the first wait before trying a picture again; it doubles each time
const UNDO_MS = 6000; // how long Reset offers Undo
const NIGHT = '#0c0b19';
const STORE = { bears: 'zoom-bears', stamps: 'zoom-stamps', keys: 'zoom-keys' };

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const easeInOut = k => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);
// Storage may be missing or refuse (a private window, blocked site data): the piece works without it.
const recall = (kind, key) => {
  try { const v = JSON.parse(window[kind].getItem(key) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
};
const keep = (kind, key, values) => { try { window[kind].setItem(key, JSON.stringify([...values])); } catch { /* not kept */ } };
const forget = (kind, key) => { try { window[kind].removeItem(key); } catch { /* nothing to forget */ } };

// Without a canvas, or if the viewer fails, the piece is the plain gallery the page shows without JavaScript: the
// <noscript> holds it, and with scripting on its content is text, so it is put into the page as it is. (That text is
// this page's own markup, written by page.mjs with every value escaped: nothing from a visitor or another host.)
function gallery(root) {
  const doc = document.documentElement;
  doc.classList.remove('js', 'zoom-live');
  if (root) root.hidden = true;
  if (document.querySelector('.zoom-gallery')) return;
  const source = document.querySelector('main noscript');
  if (source) source.insertAdjacentHTML('afterend', source.textContent);
}

function start() {
  const root = document.querySelector('[data-zoom]');
  const source = document.getElementById('zoom-data');
  if (!root || !source) return;
  try {
    const data = JSON.parse(source.textContent);
    const canvas = root.querySelector('canvas');
    const ctx = canvas && canvas.getContext && canvas.getContext('2d', { alpha: false });
    if (!ctx || typeof Path2D !== 'function') { gallery(root); return; }
    live(root, data, canvas, ctx);
  } catch (error) {
    gallery(root);
    throw error;
  }
}

function live(root, data, canvas, ctx) {
  const loop = makeLoop(data);
  const { n, width: W, height: H, scenes } = loop;
  const $ = selector => document.querySelector(selector);
  const doc = document.documentElement;
  const pieceTitle = ($('h1')?.textContent || '').trim();
  const intro = $('[data-intro]');
  const about = document.getElementById('about');
  const ui = {
    bear: $('[data-bear]'), count: $('[data-count]'), wave: $('[data-wave]'), reset: $('[data-reset]'), loading: $('[data-loading]'),
    loadingText: $('[data-loading-text]'), retry: $('[data-retry]'), status: $('[data-status]'),
    controls: $('[data-controls]'), play: $('[data-play]'), prev: $('[data-prev]'), next: $('[data-next]'), direction: $('[data-direction]'),
    slower: $('[data-slower]'), faster: $('[data-faster]'), speed: $('[data-speed]'), fullscreen: $('[data-fullscreen]'),
    keys: $('[data-keys]'), stamps: [...root.querySelectorAll('[data-stamp]')], dock: $('.zoom-dock'),
  };
  const reduceQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

  // ---- State ----
  const first = sceneFromHash(location.hash, n) ?? 0;
  let L = logOf(loop, first); // the zoom position, as log-magnification (logOf/tOf in geometry.js)
  const startL = L;
  let reduced = reduceQuery.matches;
  let paused = reduced; // under reduced motion nothing drifts until Play is pressed
  let dir = 1; // 1: dive in; -1: back out
  let speed = 1; // SPEEDS index
  let push = 0; // extra velocity from the wheel or a drag, easing back to 0
  let nudge = 0; // log-zoom still to travel from the keys
  const pan = { x: 0, y: 0 }; // looking round: how far the crop is moved, in CSS pixels (geometry.js coverFit())
  const panNudge = { x: 0, y: 0 }; // pan still to travel from the keys
  let travel = null; // { from, to, end, elapsed, dur }: a quick eased trip to a scene (end: the exact L of its start)
  let fade = null; // { start }: a cross-fade from `snapshot`
  let waitFor = null; // { scenes, then }: a jump under reduced motion waiting for its pictures
  let held = false; // the zoom is waiting at a door for a picture (geometry.js gate())
  let holdDir = 0; // which way it was going when held: 1 in, -1 out
  let heldSince = 0;
  let focusHold = false; // the bear's button has the keyboard's focus: hold still
  let started = false;
  let introGone = false;
  let current = -1; // the scene entered last (its stamp, the address's #n)
  let labelled = -1; // the scene the canvas's label describes
  let lastBase = null;
  let lastBear = null;
  let toldBear = -1; // the scene whose bear was last announced while still
  let landed = false; // a trip has just ended at a scene's start: that scene counts as entered
  let view = { w: 1, h: 1 };
  let dpr = 1;
  let raf = 0;
  let last = 0;
  let keysOn = !recall('localStorage', STORE.keys).includes('off');
  const snapshot = document.createElement('canvas');

  // ---- Pictures: the scene t is in and the next first, then two ahead, then the rest; each close-up after its scene ----
  const images = Array(n).fill(null);
  const details = Array(n).fill(null); // the close-ups, their edges faded (loadDetail())
  const usable = Array(n).fill(false); // a close-up put to use (draw())
  const detailTried = Array(n).fill(false);
  const tries = Array(n).fill(0);
  const retryAt = Array(n).fill(0);
  const loading = new Set();
  const ready = j => images[mod(j, n)] !== null;
  const lost = j => !images[j] && tries[j] >= TRIES && !loading.has(j);
  // Decoded before it is drawn, so a frame never waits on it. (Some browsers reject decode() for a picture that loads
  // fine: then the load itself is enough.)
  const decode = img => new Promise((resolve, reject) => {
    const loaded = () => (img.naturalWidth > 0 ? resolve() : reject(new Error('not loaded')));
    const onLoad = () => { img.onload = loaded; img.onerror = reject; if (img.complete) loaded(); };
    if (img.decode) img.decode().then(resolve, onLoad);
    else onLoad();
  });
  // A picture that fails is tried again after RETRY_MS, then twice that, and so on, TRIES times in all; pump() leaves
  // it alone until then. After the last try "Loading" becomes "Could not load", with Try again.
  function load(j) {
    if (images[j] || loading.has(j) || tries[j] >= TRIES || performance.now() < retryAt[j]) return;
    loading.add(j);
    tries[j] += 1;
    const img = new Image();
    img.decoding = 'async';
    img.src = scenes[j].src;
    decode(img).then(() => { images[j] = img; }, () => {
      if (tries[j] < TRIES) {
        const wait = RETRY_MS * 2 ** (tries[j] - 1);
        retryAt[j] = performance.now() + wait;
        setTimeout(pump, wait + 20);
      }
    }).finally(() => {
      loading.delete(j);
      pump();
      if (waitFor && waitFor.scenes.every(ready)) { const { then } = waitFor; waitFor = null; then(); }
      wake();
    });
  }
  function retryAll() {
    images.forEach((img, j) => { if (!img) { tries[j] = 0; retryAt[j] = 0; } });
    pump();
    wake();
  }
  function pump() {
    const t = tOf(loop, L);
    const { i } = split(loop, t);
    const back = dir < 0 || push < 0 || (travel && travel.to < travel.from);
    const near = (back ? [0, 1, -1, -2, 2] : [0, 1, 2, 3, -1]).map(d => mod(i + d, n));
    const along = travel ? Array.from({ length: Math.ceil(Math.abs(tOf(loop, travel.to) - t)) + 2 }, (_, d) => mod(i + (travel.to < travel.from ? -d : d), n)) : [];
    const order = [...(waitFor ? waitFor.scenes : []), ...along, ...near, ...Array.from({ length: n }, (_, d) => mod(i + d, n))];
    // A scene's close-up straight after the scene: it fades in a second into the zoom into that scene.
    for (const j of order) {
      if (loading.size >= 2) break;
      load(j);
      if (images[j] && loading.size < 2) loadDetail(j);
    }
  }
  // A close-up, with its edges faded over DETAIL_FEATHER of the scene's pixels so it melts into the scene under it.
  // Tried once: without it the scene is drawn as it is.
  function loadDetail(j) {
    if (!scenes[j].detail || detailTried[j]) return;
    detailTried[j] = true;
    const key = `detail-${j}`;
    loading.add(key);
    const { src, rect } = scenes[j].detail;
    const img = new Image();
    img.decoding = 'async';
    img.src = src;
    decode(img).then(() => {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0);
      g.globalCompositeOperation = 'destination-in';
      const f = Math.min((DETAIL_FEATHER * c.width) / rect[2], c.width / 4, c.height / 4);
      for (const [x1, y1, size] of [[c.width, 0, c.width], [0, c.height, c.height]]) {
        const ramp = g.createLinearGradient(0, 0, x1, y1);
        ramp.addColorStop(0, 'rgba(0,0,0,0)');
        ramp.addColorStop(f / size, '#000');
        ramp.addColorStop(1 - f / size, '#000');
        ramp.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = ramp;
        g.fillRect(0, 0, c.width, c.height);
      }
      details[j] = c;
    }, () => {}).finally(() => {
      loading.delete(key);
      pump();
      wake();
    });
  }

  // ---- Drawing ----
  const pathOf = outlines => {
    const path = new Path2D();
    for (const outline of outlines) {
      path.moveTo(outline[0][0], outline[0][1]);
      for (let k = 1; k < outline.length; k += 1) path.lineTo(outline[k][0], outline[k][1]);
      path.closePath();
    }
    return path;
  };
  // Each door's clip: the scene's outline, and the close-up's where the scene has one (geometry.js makeLoop()).
  const doorPaths = scenes.map((s, j) => pathOf(doorOpening(loop, j, 0)));
  const closePaths = scenes.map((s, j) => (loop.closeDoors[j] ? pathOf(doorOpening(loop, j, 0, true)) : null));
  const openingPath = (j, widening, closeUp) => (widening > 0 ? pathOf(doorOpening(loop, j, widening, closeUp)) : (closeUp && closePaths[j]) || doorPaths[j]);
  // Everything on screen but a level's door (with the even-odd rule): where a faint layer paints that level, so that
  // the level inside its door is painted there instead, once, at the same opacity.
  const outsideDoor = (level, closeUp = false) => {
    const a = toScene(level.m, -4, -4);
    const b = toScene(level.m, view.w + 4, view.h + 4);
    return pathOf([[[a.x, a.y], [b.x, a.y], [b.x, b.y], [a.x, b.y]], ...doorOpening(loop, level.scene, 0, closeUp)]);
  };
  const transform = m => ctx.setTransform(m.a * dpr, 0, 0, m.a * dpr, m.e * dpr, m.f * dpr);
  // A level's scene at opacity `alpha`.
  function paint(level, alpha = 1) {
    transform(level.m);
    ctx.globalAlpha = alpha;
    ctx.drawImage(images[level.scene], 0, 0, W, H);
    ctx.globalAlpha = 1;
  }
  // The outermost scene's close-up at opacity `alpha`, drawn into its rectangle and nowhere else (its edges are already
  // faded), and not at all while the rectangle is off screen.
  function paintDetail(level, alpha) {
    const rect = scenes[level.scene].detail.rect;
    if (!rectInView(level.m, rect, view)) return;
    transform(level.m);
    ctx.globalAlpha = alpha;
    ctx.drawImage(details[level.scene], rect[0], rect[1], rect[2], rect[3]);
    ctx.globalAlpha = 1;
  }
  // Levels d, d+1, ... at opacity `alpha`, each inside the door of the one before (the clip so far holds the first).
  // Below full opacity a level is not painted inside the door the next level fills, so every pixel is painted once.
  function chain(levels, d, alpha) {
    for (; d < levels.length; d += 1) {
      const deeper = levels[d + 1];
      if (deeper && alpha < 1) {
        ctx.save();
        transform(levels[d].m);
        ctx.clip(outsideDoor(levels[d]), 'evenodd');
        paint(levels[d], alpha);
        ctx.restore();
      } else paint(levels[d], alpha);
      if (!deeper) return;
      transform(deeper.clip.m);
      ctx.clip(doorPaths[deeper.clip.scene]);
    }
  }

  // The scene t is in over the whole window; then, clipped to its door, the next; then inside that one's door the
  // next again, until a door is under 2px (geometry.js plan()). The clip is the door's outline widened by GROW
  // (geometry.js doorOpening()): scenes.json's outline lies 1 to 2px inside the painted opening, and the widened one
  // reaches the rim without crossing it, so no ring of the dark fill shows round the next scene. Over the last
  // doubling before a hand-over the first door's opening widens to the whole frame with a soft edge: the next scene,
  // and the ones inside it, are drawn through nested openings, widest and faintest first (geometry.js softLayers(),
  // which merges openings that are as wide as each other).
  //
  // The outermost scene's close-up fades in early in the zoom into it (geometry.js detailAlpha()). The opening painted
  // in the close-up is a few pixels off the scene's, so each picture is drawn with its own outline of the door: the
  // scene with door.polygon, the close-up with detail.polygon. While it fades: the scene, with the next scene through
  // the scene's outline; then the close-up at the fade's opacity everywhere but inside its own outline; then the next
  // scene again, at the same opacity, through the close-up's outline. Every pixel is then exactly the two pictures,
  // each with the next scene through its own opening, mixed: no ring of either's dark paint, and the next scene over
  // neither's rim. The fade ends long before the opening widens, so the widening needs only one outline.
  function draw(t, now) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = NIGHT;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (!started) return;
    const p = plan(loop, t, view, { ready, pan });
    // A pan can only go as far as the frame reaches; keep it there, so turning back answers at once.
    pan.x = clamp(pan.x, ...p.fit.room.x);
    pan.y = clamp(pan.y, ...p.fit.room.y);
    if (!ready(p.levels[0].scene)) return;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    // A close-up that has loaded is put to use only where it would not show yet: for any scene but the outermost, or
    // for that one before its fade begins. So one that arrives late never appears all at once, and a door's outline
    // never changes under the visitor's eyes; it waits for the next time round.
    const due = detailAlpha(loop, p.i, p.u);
    details.forEach((d, j) => { if (d && !usable[j] && (j !== p.i || due === 0)) usable[j] = true; });
    const a = usable[p.i] && closePaths[p.i] ? due : 0;
    const top = p.levels[0];
    const inner = p.levels[1];
    paint(top);
    if (inner && a > 0 && a < 1) {
      ctx.save();
      transform(inner.clip.m);
      ctx.clip(doorPaths[p.i]);
      chain(p.levels, 1, 1);
      ctx.restore();
      ctx.save();
      transform(top.m);
      ctx.clip(outsideDoor(top, true), 'evenodd');
      paintDetail(top, a);
      ctx.restore();
      ctx.save();
      transform(inner.clip.m);
      ctx.clip(closePaths[p.i]);
      chain(p.levels, 1, a);
      ctx.restore();
    } else {
      if (a > 0) paintDetail(top, a);
      if (inner) {
        for (const layer of softLayers(inner.clip.morph)) {
          ctx.save();
          transform(inner.clip.m);
          ctx.clip(openingPath(inner.clip.scene, layer.widening, a > 0));
          chain(p.levels, 1, layer.alpha);
          ctx.restore();
        }
      }
    }
    if (fade) {
      const k = (now - fade.start) / FADE_MS;
      if (k >= 1) fade = null;
      else {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = 1 - easeInOut(k);
        ctx.drawImage(snapshot, 0, 0);
        ctx.globalAlpha = 1;
      }
    }
  }

  // ---- Motion ----
  const drift = () => (paused || focusHold ? 0 : dir * DRIFT * SPEEDS[speed][1]);
  // The gate (geometry.js gate()): never past a door whose scene has not loaded; and L kept within one turn. `from` is
  // where L was before this move. While the zoom sits at a hold it stays held (for "Loading") until either the picture
  // arrives or it moves away; a trip that reaches a hold waits there and then goes on.
  function settle(from = L, now = performance.now()) {
    const t = tOf(loop, L);
    const g = gate(loop, t, ready, tOf(loop, from));
    if (g.held) {
      L = logOf(loop, g.t);
      push = 0;
      nudge = 0;
      if (!held) heldSince = now;
      held = true;
      holdDir = Math.sign(t - g.t) || holdDir || 1;
      if (travel) travel = { ...travel, from: L, elapsed: 0, dur: Math.max(0.5, travel.dur - travel.elapsed) };
    } else if (held) {
      held = gate(loop, t + holdDir * 1e-6, ready, t).held;
    }
    if (!travel && (L < 0 || L >= loop.total)) L = mod(L, loop.total);
  }
  function step(dt, now) {
    const from = L;
    if (travel) {
      travel.elapsed += dt;
      const k = Math.min(1, travel.elapsed / travel.dur);
      // The last step lands exactly on the scene's start (not one rounding error short of it, in the scene before).
      L = k >= 1 ? travel.end : travel.from + (travel.to - travel.from) * easeInOut(k);
      const ease = Math.exp(-dt / 0.3);
      pan.x *= ease;
      pan.y *= ease;
    } else {
      L += clamp((drift() + push) * dt, -STEP_MAX, STEP_MAX);
      push *= Math.exp(-dt / PUSH_TIME);
      if (Math.abs(push) < 1e-3) push = 0;
      if (nudge) {
        const take = clamp(Math.abs(nudge) < 1e-3 ? nudge : nudge * (1 - Math.exp(-dt / 0.16)), -STEP_MAX, STEP_MAX);
        L += take;
        nudge -= take;
      }
    }
    for (const axis of ['x', 'y']) {
      if (!panNudge[axis]) continue;
      const take = Math.abs(panNudge[axis]) < 0.5 ? panNudge[axis] : panNudge[axis] * (1 - Math.exp(-dt / 0.16));
      pan[axis] += take;
      panNudge[axis] -= take;
    }
    settle(from, now);
    // A trip is over once it has landed (a trip held at a door starts again from there: settle()).
    if (travel && travel.elapsed >= travel.dur) { travel = null; landed = true; }
    easePan(L - from);
  }
  // Looking round eases back as the zoom moves on (by e for each doubling of the zoom, either way), so the door it
  // heads for comes back into view. dL is taken round the loop: L wrapping at the end of a turn is no move at all.
  function easePan(dL) {
    const ease = Math.exp(-Math.abs(mod(dL + loop.total / 2, loop.total) - loop.total / 2) / PAN_KEEP);
    pan.x *= ease;
    pan.y *= ease;
  }
  // Which way the zoom wants to go now (1 in, -1 out, 0 still), and whether that is against a hold.
  const wants = () => (travel ? Math.sign(travel.to - L) : Math.sign(drift() + push + nudge));
  const panning = () => Math.abs(panNudge.x) + Math.abs(panNudge.y) > 0;
  const moving = () => Boolean(fade) || (started && (panning() || ((travel || drift() !== 0 || push !== 0 || nudge !== 0) && !(held && wants() === holdDir))));

  function frame(now) {
    raf = 0;
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    try {
      if (!started && ready(first) && ready(first + 1)) { started = true; settle(L, now); arrive(first); }
      if (started) step(dt, now);
      const t = tOf(loop, L);
      draw(t, now);
      after(t, now);
    } catch (error) {
      // Something the viewer did not expect: the plain gallery rather than a dead window.
      gallery(root);
      throw error;
    }
    if (moving()) schedule();
    else last = 0;
  }
  function schedule() { if (!raf && !document.hidden) raf = requestAnimationFrame(frame); }
  function wake() { schedule(); }

  // ---- What follows a frame: stamps, the address, the canvas's label, the bear's button, the intro, "Loading" ----
  const visited = new Set(recall('sessionStorage', STORE.stamps).filter(id => scenes.some(s => s.id === id)));
  const found = new Set(recall('localStorage', STORE.bears).filter(id => scenes.some(s => s.id === id)));
  function showStamps() {
    ui.stamps.forEach((el, j) => {
      const on = visited.has(scenes[j].id);
      el.classList.toggle('is-visited', on);
      el.setAttribute('aria-label', `${scenes[j].title}: ${on ? 'visited' : 'not visited yet'}`);
    });
  }
  let undo = null; // { bears, timer }: what Reset cleared, while Undo is offered
  function showCount() {
    const all = found.size === n;
    ui.count.textContent = all ? `All ${n} bears found` : `Bears ${found.size} / ${n}`;
    ui.wave.hidden = !all;
    ui.reset.textContent = undo ? 'Undo' : 'Reset';
    ui.reset.setAttribute('aria-label', undo ? 'Undo: bring back the bears found' : 'Reset the bears found');
    ui.reset.hidden = !undo && found.size === 0;
  }
  const say = text => { if (ui.status) { ui.status.textContent = ''; setTimeout(() => { ui.status.textContent = text; }, 60); } };
  function label(j) {
    labelled = j;
    canvas.setAttribute('aria-label', `${pieceTitle}. ${scenes[j].title}: ${scenes[j].alt}`);
  }
  function arrive(j) {
    current = j;
    if (!visited.has(scenes[j].id)) { visited.add(scenes[j].id); keep('sessionStorage', STORE.stamps, visited); showStamps(); }
    try { history.replaceState(history.state, '', `#${j + 1}`); } catch { /* the address keeps its old #n */ }
    if (labelled !== j) label(j);
  }
  function placeBear(t) {
    const b = started ? bearAt(loop, t, view, pan) : null;
    lastBear = b;
    const focused = document.activeElement === ui.bear;
    const findable = Boolean(b && ready(b.scene) && b.active);
    // A focused button whose bear has left the window gives its focus to Pause, so the keyboard never follows a bear
    // off screen.
    if (focused && !findable) { ui.bear.hidden = true; ui.play.focus(); return; }
    const show = findable && (focused || !found.has(scenes[b.scene].id));
    if (show) {
      const s = scenes[b.scene];
      ui.bear.style.transform = `translate(${(b.x - b.r).toFixed(1)}px,${(b.y - b.r).toFixed(1)}px)`;
      ui.bear.style.width = ui.bear.style.height = `${(2 * b.r).toFixed(1)}px`;
      const name = `Polar bear in ${s.title}${found.has(s.id) ? ', found' : ''}`;
      if (ui.bear.getAttribute('aria-label') !== name) ui.bear.setAttribute('aria-label', name);
      ui.bear.dataset.scene = String(b.scene);
      // Held still (paused, or under reduced motion), a bear coming into view is said once, for a screen reader.
      if (paused && introGone && toldBear !== b.scene && !found.has(s.id)) { toldBear = b.scene; say(`A polar bear is on screen in ${s.title}. Tab to it, or click it.`); }
    }
    if (ui.bear.hidden === show) ui.bear.hidden = !show;
  }
  function hideIntro() {
    if (introGone || !intro) return;
    introGone = true;
    intro.classList.add('is-gone');
  }
  function after(t, now) {
    const { i, u, base } = split(loop, t);
    if (started) {
      // The label follows the picture at once; the stamp and the address wait until the scene is entered (ENTER into
      // it, or a trip to it has landed).
      if (i !== labelled) label(i);
      const entered = enteredAt(loop, t) >= 0 || landed || (reduced && u < 1e-6) ? i : -1;
      landed = false;
      if (entered >= 0 && entered !== current) arrive(entered);
      if (base !== lastBase) { lastBase = base; pump(); }
      if (Math.abs(L - startL) > 0.6 && !reduced) hideIntro();
    }
    placeBear(t);
    // The picture it waits for: the next scene at a hold going in, this one going out, or a jump's two.
    const needed = !started ? [first, mod(first + 1, n)] : waitFor ? waitFor.scenes : held ? [holdDir > 0 ? mod(i + 1, n) : i] : [];
    const waiting = !started || Boolean(waitFor) || (held && now - heldSince > LOADING_AFTER);
    if (ui.loading.hidden === waiting) ui.loading.hidden = !waiting;
    const text = needed.some(lost) ? 'Could not load the next scene' : 'Loading';
    if (ui.loadingText.textContent !== text) ui.loadingText.textContent = text;
    const noRetry = text === 'Loading';
    if (ui.retry.hidden !== noRetry) ui.retry.hidden = noRetry;
    // While held, look again once "Loading" is due to show.
    if (held && !waiting) setTimeout(wake, LOADING_AFTER);
  }

  // ---- Input ----
  function interacted() { hideIntro(); showControls(); }
  // Moves the zoom by dL now; a push (the wheel, a drag released) also sets the drift's speed and direction for a
  // moment (velocity: log-zoom per second), easing back to the chosen drift.
  function moveBy(dL, velocity = null) {
    travel = null;
    const from = L;
    L += clamp(dL, -STEP_MAX, STEP_MAX);
    if (velocity !== null && !reduced) push = clamp(velocity - drift(), -PUSH_MAX, PUSH_MAX);
    settle(from);
    easePan(L - from);
    wake();
  }
  // Looking round: moves the crop by (dx, dy) CSS pixels (draw() keeps it within the frame).
  function panBy(dx, dy) {
    pan.x += dx;
    pan.y += dy;
    wake();
  }
  let wheelAt = 0;
  let wheelSpeed = 0;
  // The wheel zooms anywhere over the piece but About; a ctrl-wheel (a trackpad pinch, or the browser's own zoom) is
  // the picture's only over the picture, so over the bar and the controls the page can still be enlarged.
  window.addEventListener('wheel', e => {
    if (!started || (e.target instanceof Element && e.target.closest('.zoom-about'))) return;
    if (e.ctrlKey && e.target !== canvas) return;
    e.preventDefault();
    interacted();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? view.h : 1;
    const sideways = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
    if (!e.ctrlKey && Math.abs(sideways) > Math.abs(e.shiftKey ? 0 : e.deltaY)) { panBy(-sideways * unit, 0); return; }
    const dL = clamp(e.ctrlKey ? -e.deltaY * unit * PINCH_WHEEL : e.deltaY * unit * WHEEL, -0.5, 0.5);
    const gap = clamp((e.timeStamp - wheelAt) / 1000, 0.016, 0.25);
    wheelSpeed = e.timeStamp - wheelAt < 250 ? wheelSpeed * 0.7 + (dL / gap) * 0.3 : dL / gap;
    wheelAt = e.timeStamp;
    moveBy(dL, wheelSpeed * 0.35);
  }, { passive: false });

  // One pointer drags: up and down zooms (up is in), sideways looks round the picture (and then follows the pointer
  // both ways); two pinch; a press that hardly moves is a click.
  const pointers = new Map();
  let gesture = null;
  const spread = () => { const [a, b] = [...pointers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  canvas.addEventListener('pointerdown', e => {
    if (!started || (e.pointerType === 'mouse' && e.button !== 0)) return;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* fine without */ }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) gesture = { x: e.clientX, y: e.clientY, at: e.timeStamp, moved: 0, multi: false, speed: 0, last: e.timeStamp, spread: 0, mode: null };
    else if (gesture) { gesture.multi = true; gesture.spread = spread(); }
    interacted();
  });
  canvas.addEventListener('pointermove', e => {
    const was = pointers.get(e.pointerId);
    if (!was || !gesture) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size >= 2) {
      const now = spread();
      if (gesture.spread > 0 && now > 0) moveBy(Math.log(now / gesture.spread));
      gesture.spread = now;
      return;
    }
    const dx = e.clientX - was.x;
    const dy = was.y - e.clientY;
    gesture.moved += Math.hypot(dx, dy);
    if (gesture.moved <= CLICK_SLOP || gesture.multi) return;
    if (!gesture.mode) gesture.mode = Math.abs(e.clientX - gesture.x) > Math.abs(e.clientY - gesture.y) ? 'look' : 'zoom';
    if (gesture.mode === 'look') { panBy(dx, -dy); return; }
    const dL = dy * DRAG;
    const dt = Math.max(0.008, (e.timeStamp - gesture.last) / 1000);
    gesture.speed = gesture.speed * 0.6 + (dL / dt) * 0.4;
    gesture.last = e.timeStamp;
    moveBy(dL);
  });
  const release = e => {
    if (!pointers.delete(e.pointerId) || !gesture) return;
    if (pointers.size === 1) { gesture.spread = 0; return; }
    if (pointers.size) return;
    const g = gesture;
    gesture = null;
    if (e.type === 'pointerup' && !g.multi && g.moved <= CLICK_SLOP && e.timeStamp - g.at < 700) { click(e.clientX, e.clientY); return; }
    if (g.mode === 'zoom' && !g.multi && e.timeStamp - g.last < 120) moveBy(0, clamp(g.speed * 0.5, -PUSH_MAX, PUSH_MAX));
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  // Safari's trackpad pinch comes as gesture events, not as pointers or a ctrl wheel: zoom with it, and keep the page
  // itself from zooming. (On a touch screen the two pointers above already zoom; the gesture is only held back.)
  let gestureScale = 1;
  canvas.addEventListener('gesturestart', e => { e.preventDefault(); gestureScale = e.scale || 1; });
  canvas.addEventListener('gesturechange', e => {
    e.preventDefault();
    if (pointers.size >= 2 || !e.scale) return;
    interacted();
    moveBy(Math.log(e.scale / gestureScale));
    gestureScale = e.scale;
  });
  canvas.addEventListener('gestureend', e => e.preventDefault());

  // A click on the bear of the scene on screen finds it; any other click pauses or plays (but never starts the drift
  // under reduced motion: there only Play does).
  function click(x, y) {
    const b = bearAt(loop, tOf(loop, L), view, pan);
    if (bearHit(b, x, y) && ready(b.scene)) findBear(b);
    else if (!reduced || !paused) togglePause();
  }
  function findBear(b) {
    pulse(b.x, b.y, b.r);
    const id = scenes[b.scene].id;
    if (found.has(id)) return;
    found.add(id);
    keep('localStorage', STORE.bears, found);
    if (undo) { clearTimeout(undo.timer); undo = null; }
    showCount();
    wake();
  }
  function pulse(x, y, r) {
    if (reduced) return;
    const ring = document.createElement('span');
    ring.className = 'zoom-pulse';
    ring.setAttribute('aria-hidden', 'true');
    Object.assign(ring.style, { left: `${x - r}px`, top: `${y - r}px`, width: `${2 * r}px`, height: `${2 * r}px` });
    ring.addEventListener('animationend', () => ring.remove());
    setTimeout(() => ring.remove(), 2000);
    root.append(ring);
  }
  // The keyboard's way to a bear: counted only while that bear can be found on screen now.
  ui.bear.addEventListener('click', () => {
    const b = bearAt(loop, tOf(loop, L), view, pan);
    if (b.active && ready(b.scene) && String(b.scene) === ui.bear.dataset.scene) findBear(b);
  });
  ui.bear.addEventListener('focus', () => { focusHold = true; hideIntro(); });
  ui.bear.addEventListener('blur', () => { focusHold = false; wake(); });
  // Reset clears the bears found, and for a few seconds offers Undo.
  ui.reset.addEventListener('click', () => {
    if (undo) {
      clearTimeout(undo.timer);
      undo.bears.forEach(id => found.add(id));
      undo = null;
      keep('localStorage', STORE.bears, found);
    } else {
      undo = { bears: [...found], timer: setTimeout(() => { undo = null; showCount(); }, UNDO_MS) };
      found.clear();
      forget('localStorage', STORE.bears);
    }
    showCount();
    wake();
  });
  ui.retry.addEventListener('click', retryAll);
  window.addEventListener('online', retryAll);

  function togglePause() {
    paused = !paused;
    if (!paused) travel = null;
    toldBear = -1;
    showMode();
    wake();
  }
  function nudgeBy(sign) {
    travel = null;
    if (reduced) { const from = L; L += sign * NUDGE; settle(from); }
    else nudge += sign * NUDGE;
    wake();
  }
  function lookBy(dx, dy) {
    if (reduced) panBy(dx, dy);
    else { panNudge.x += dx; panNudge.y += dy; wake(); }
  }
  // Under reduced motion a jump is a cross-fade, once its two pictures are in; otherwise a quick eased trip there.
  // `tell` says where it goes, for a screen reader, when the visitor asked for it.
  function goTo(j, tell = true) {
    const t = tOf(loop, L);
    if (tell) say(`Scene ${j + 1} of ${n}: ${scenes[j].title}`);
    if (reduced) {
      const jump = () => {
        snapshot.width = canvas.width;
        snapshot.height = canvas.height;
        snapshot.getContext('2d').drawImage(canvas, 0, 0);
        travel = null; push = 0; nudge = 0;
        pan.x = pan.y = panNudge.x = panNudge.y = 0;
        const from = L;
        L = logOf(loop, j);
        settle(from);
        fade = { start: performance.now() };
        wake();
      };
      if (ready(j) && ready(j + 1)) jump();
      else { waitFor = { scenes: [j, mod(j + 1, n)], then: jump }; pump(); wake(); }
      return;
    }
    const target = nearestStart(loop, t, j);
    if (Math.abs(target - t) < 1e-6) return;
    const to = logOf(loop, target);
    travel = { from: L, to, end: logOf(loop, j), elapsed: 0, dur: Math.min(2.6, 0.8 + 0.2 * Math.abs(to - L)) };
    push = 0;
    nudge = 0;
    pump();
    wake();
  }
  const sceneNow = () => split(loop, tOf(loop, L));

  // Keys. Single characters (K, 1 to 8, + and -) act only while the picture or the page itself has the focus, never on
  // a link or a button, and About can turn them off; Space, the arrows and Home work anywhere but in About.
  const onPicture = target => !target || target === document.body || target === doc || target === canvas;
  window.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    const target = e.target instanceof Element ? e.target : null;
    if (e.key === 'Escape' && about && about.open) { about.open = false; about.querySelector('summary')?.focus(); return; }
    if (!started || (target && target.closest('.zoom-about'))) return;
    const onControl = target && target.closest('button, a, summary, input, select, textarea, [contenteditable]');
    const character = e.key.length === 1 && e.key !== ' ';
    if (character && (!keysOn || !onPicture(target))) return;
    switch (e.key) {
      case ' ': case 'Spacebar': if (onControl) return; togglePause(); break;
      case 'k': case 'K': togglePause(); break;
      case 'ArrowUp': if (e.shiftKey) lookBy(0, view.h * PAN_STEP); else nudgeBy(1); break;
      case 'ArrowDown': if (e.shiftKey) lookBy(0, -view.h * PAN_STEP); else nudgeBy(-1); break;
      case 'ArrowLeft': lookBy(view.w * PAN_STEP, 0); break;
      case 'ArrowRight': lookBy(-view.w * PAN_STEP, 0); break;
      case '+': case '=': nudgeBy(1); break;
      case '-': case '_': nudgeBy(-1); break;
      case 'Home': goTo(0); break;
      default:
        if (/^[1-9]$/.test(e.key) && Number(e.key) <= n) goTo(Number(e.key) - 1);
        else return;
    }
    e.preventDefault();
    interacted();
  });
  window.addEventListener('hashchange', () => {
    const j = sceneFromHash(location.hash, n);
    if (j !== null && j !== current) goTo(j);
  });
  if (ui.keys) {
    ui.keys.hidden = false;
    const box = ui.keys.querySelector('input');
    box.checked = keysOn;
    box.addEventListener('change', () => { keysOn = box.checked; keep('localStorage', STORE.keys, keysOn ? [] : ['off']); });
  }

  // ---- Controls ----
  // The speed buttons stay focusable at the ends of the range (aria-disabled, and they do nothing), so the keyboard's
  // focus is never dropped by a button that disables itself.
  function showMode() {
    ui.play.textContent = paused ? 'Play' : 'Pause';
    ui.direction.textContent = dir > 0 ? 'Back out' : 'Dive in';
    ui.speed.textContent = SPEEDS[speed][0];
    ui.slower.setAttribute('aria-disabled', String(speed === 0));
    ui.faster.setAttribute('aria-disabled', String(speed === SPEEDS.length - 1));
    ui.prev.hidden = !reduced;
    ui.next.hidden = !reduced;
  }
  ui.play.addEventListener('click', () => { interacted(); togglePause(); });
  ui.direction.addEventListener('click', () => { interacted(); dir = -dir; push = 0; showMode(); pump(); wake(); });
  ui.slower.addEventListener('click', () => { if (speed > 0) { speed -= 1; showMode(); wake(); } });
  ui.faster.addEventListener('click', () => { if (speed < SPEEDS.length - 1) { speed += 1; showMode(); wake(); } });
  ui.next.addEventListener('click', () => { interacted(); goTo(mod(sceneNow().i + 1, n)); });
  ui.prev.addEventListener('click', () => { interacted(); const { i, u } = sceneNow(); goTo(u > 0.01 ? i : mod(i - 1, n)); });
  const fullscreen = document.fullscreenEnabled && doc.requestFullscreen;
  if (fullscreen) {
    ui.fullscreen.hidden = false;
    const name = () => { ui.fullscreen.textContent = document.fullscreenElement ? 'Exit fullscreen' : 'Fullscreen'; };
    ui.fullscreen.addEventListener('click', () => {
      const asked = document.fullscreenElement ? document.exitFullscreen() : doc.requestFullscreen();
      if (asked && asked.catch) asked.catch(() => {});
    });
    document.addEventListener('fullscreenchange', name);
    name();
  }
  // The controls fade a little after a while without the pointer moving (not on a touch screen: zoom.css); they come
  // back with it, and stay while anything in them has focus.
  let quietTimer = 0;
  function showControls() {
    ui.controls.classList.remove('is-quiet');
    clearTimeout(quietTimer);
    quietTimer = setTimeout(() => ui.controls.classList.add('is-quiet'), QUIET_AFTER);
  }
  window.addEventListener('pointermove', showControls, { passive: true });
  window.addEventListener('pointerdown', showControls, { passive: true });

  // ---- The window ----
  // The bar's and the dock's heights (the bar wraps on a phone, the controls on a narrow one), for what sits between
  // them (zoom.css --bar and --dock).
  const bar = $('.zoom-bar');
  const measure = () => {
    if (bar) doc.style.setProperty('--bar', `${Math.ceil(bar.getBoundingClientRect().height)}px`);
    if (ui.dock) doc.style.setProperty('--dock', `${Math.ceil(window.innerHeight - ui.dock.getBoundingClientRect().top)}px`);
  };
  if (typeof ResizeObserver === 'function') {
    const watch = new ResizeObserver(measure);
    for (const el of [bar, ui.dock]) if (el) watch.observe(el);
  }
  function resize() {
    measure();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    view = { w: canvas.clientWidth || window.innerWidth, h: canvas.clientHeight || window.innerHeight };
    const w = Math.max(1, Math.round(view.w * dpr));
    const h = Math.max(1, Math.round(view.h * dpr));
    // Setting the size clears the canvas and its memory; only when it changes. Then draw again now.
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    if (!raf) frame(performance.now());
  }
  window.addEventListener('resize', resize);
  // Moving the window to a screen of another pixel density changes devicePixelRatio without a resize: listen for the
  // current density, and listen again for the new one after each change.
  const watchDensity = () => {
    if (!window.matchMedia) return;
    const query = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    const changed = () => { resize(); watchDensity(); };
    if (query.addEventListener) query.addEventListener('change', changed, { once: true });
    else if (query.addListener) query.addListener(function once() { query.removeListener(once); changed(); });
  };
  watchDensity();
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { cancelAnimationFrame(raf); raf = 0; last = 0; } else wake();
  });
  const onMotionChange = e => {
    reduced = e.matches;
    if (reduced) { paused = true; push = 0; nudge = 0; travel = null; panNudge.x = panNudge.y = 0; }
    showMode();
    wake();
  };
  if (reduceQuery.addEventListener) reduceQuery.addEventListener('change', onMotionChange);
  else if (reduceQuery.addListener) reduceQuery.addListener(onMotionChange);

  // ---- Go ----
  root.hidden = false;
  doc.classList.add('zoom-live');
  showStamps();
  showCount();
  showMode();
  showControls();
  load(first);
  load(mod(first + 1, n));
  resize();
}

start();
