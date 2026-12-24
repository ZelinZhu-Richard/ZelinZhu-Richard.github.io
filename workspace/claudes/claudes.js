// The ten Claudes on /art/ (README.md). Each scene is a canvas over its still picture. Left alone, a Claude gets on
// with what it is doing; pressed, it hops and watches the pointer for four seconds. The Claude of the day stands under
// the page's intro, always watching the pointer, and once the reader scrolls on it hops out and floats around the
// mouse until they come back up. Under reduced motion, and while the visitor has the page's motion paused
// (html.motion-held), everything holds still and nobody leaves home.
import { blink, FLOAT, FRAME, aim, paint, paintFloat, sceneById } from './scenes.js';
import { claudeOfTheDay } from './days.js';

export const ATTENTION = 4000; // ms a pressed Claude watches the pointer
const HOP = 420, STEP = 1000 / 30, TICK = 12; // ms, ms between paints, poses a second
const UNIT = 2; // CSS px to a pixel of the floating one: about 50px across
const LEAVE = 460, RETURN = 520; // ms

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ease = p => 1 - (1 - clamp(p, 0, 1)) ** 3;
const mix = (a, b, p) => a + (b - a) * p;

/** Where the floating one wants to be: circling the pointer, folded back inside the window near its edges. */
export function orbit(pointer, t, view, { rx = 84, ry = 66, edge = 34 } = {}) {
  const angle = t * 0.42 + 0.5 * Math.sin(t * 0.31);
  const fold = (at, d, size) => { const v = at + d < edge ? at + Math.abs(d) : at + d > size - edge ? at - Math.abs(d) : at + d; return clamp(v, edge, Math.max(edge, size - edge)); };
  return [fold(pointer.x, Math.cos(angle) * rx, view.w), fold(pointer.y, Math.sin(angle) * ry + Math.sin(t * 1.9) * 4, view.h)];
}

/** Whether the Claude of the day should be out, from the middle of its scene and the scroll (both in px). */
export const shouldBeOut = (out, middle, scrollY, height) => (out ? !(middle > height * 0.56 || scrollY < 30) : middle < height * 0.5 && scrollY > 60);

function mount(win = window) {
  const doc = win.document, root = doc.documentElement;
  const day = doc.querySelector('[data-claude-day]');
  const tiles = [...doc.querySelectorAll('[data-claude]')];
  if (!day && !tiles.length) return;

  const reduce = win.matchMedia('(prefers-reduced-motion: reduce)');
  const still = () => reduce.matches || root.classList.contains('motion-held');
  const star = claudeOfTheDay();
  const pointer = { x: 0, y: 0, known: false, mouse: false };
  const stages = [];
  let clock = 0, last = 0, painted = 0, frame = 0;

  // ---- One scene on one canvas ----
  function stage(host, scene, { isStar = false, away = false } = {}) {
    const canvas = host.querySelector('canvas'), ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const st = { host, canvas, scene, isStar, away, seed: stages.length + 1, visible: false, near: false, until: 0, hopAt: -1e9, look: [0, 0], face: [48, 40], s: null };
    st.fit = () => {
      const box = canvas.getBoundingClientRect(), dpr = win.devicePixelRatio || 1;
      const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
      if (!w || !h || !box.width) return;
      // Whole screen pixels to each of the drawing's: the frame may lose a sliver at its edges to keep them even.
      const k = Math.max(1, Math.floor(Math.min(w / (FRAME.width - 4), h / (FRAME.height - 3))));
      const W = Math.ceil(w / k), H = Math.ceil(h / k), L = -Math.floor((W - FRAME.width) / 2), T = FRAME.height - H;
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      st.px = k / dpr;
      st.s = { L, T, R: L + W, B: FRAME.height, r(x, y, rw, rh, c) { ctx.fillStyle = c; ctx.fillRect((Math.round(x) - L) * k, (Math.round(y) - T) * k, Math.round(rw) * k, Math.round(rh) * k); } };
      draw(st, win.performance.now());
      canvas.classList.add('is-drawn');
    };
    stages.push(st);
    return st;
  }

  // A stage's face in the window, in CSS px.
  const faceOf = st => { const box = st.canvas.getBoundingClientRect(); return [box.left + (st.face[0] - st.s.L) * st.px, box.top + (st.face[1] - st.s.T) * st.px]; };
  const towards = (x, y) => aim(x, y, pointer.x, pointer.y, 60);

  function draw(st, now) {
    if (!st.s) return;
    const t = st.scene.still + (still() && !clock ? 0 : Math.floor(clock * TICK) / TICK) + (still() && !clock ? 0 : st.seed * 0.37);
    const awake = st.isStar || now < st.until, watching = awake && pointer.known;
    const p = (now - st.hopAt) / HOP;
    const hop = p >= 0 && p < 1 && !still() ? Math.round(Math.sin(p * Math.PI) * 5) : 0;
    const want = watching || (st.near && pointer.known) ? towards(...faceOf(st)) : awake && !st.isStar ? [0, 0] : st.scene.gaze(t);
    const step = still() ? 1 : 0.4;
    st.look = [mix(st.look[0], want[0], step), mix(st.look[1], want[1], step)];
    const lid = Math.max(still() ? 0 : blink(t, st.seed), st.isStar ? st.scene.lid || 0 : 0);
    st.face = paint(st.s, st.scene, t, { look: st.look, lid, hop, awake, near: st.near, away: st.away });
  }

  // ---- The Claude of the day, out and about ----
  const buddy = { phase: 'home', x: 0, y: 0, vx: 0, vy: 0, since: 0, from: null, look: [0, 0], el: null };
  let hero = null;
  function makeBuddy() {
    const el = doc.createElement('canvas');
    el.className = 'claude-buddy';
    el.setAttribute('aria-hidden', 'true');
    el.style.width = `${FLOAT.width * UNIT}px`;
    el.style.height = `${FLOAT.height * UNIT}px`;
    el.style.visibility = 'hidden';
    doc.body.append(el);
    buddy.el = el;
    buddy.ctx = el.getContext('2d');
  }
  const view = () => ({ w: root.clientWidth, h: win.innerHeight });
  // Where it waits when there is no mouse to follow: the bottom corner that the "Switch to static page" link leaves free.
  function corner() {
    const { w, h } = view(), link = doc.querySelector('.site-corner')?.getBoundingClientRect();
    const right = link && link.width ? link.left + link.width / 2 < w / 2 : false;
    return [right ? w - 46 : 46, h - 48];
  }
  function setPhase(phase, now) {
    buddy.phase = phase;
    buddy.since = now;
    buddy.from = [buddy.x, buddy.y];
    hero.away = phase !== 'home';
    buddy.el.style.visibility = phase === 'home' ? 'hidden' : 'visible';
  }
  function moveBuddy(now, dt) {
    if (!hero?.s) return;
    const box = hero.canvas.getBoundingClientRect(), home = faceOf(hero), homeScale = hero.px / UNIT;
    const out = !still() && shouldBeOut(buddy.phase === 'out', box.top + box.height / 2, win.scrollY, win.innerHeight);
    if (still() && buddy.phase !== 'home') { setPhase('home', now); draw(hero, now); return; }
    if (out && buddy.phase !== 'out') {
      // From its scene, or, on a page opened part way down, from just above the window.
      if (buddy.phase === 'home') { buddy.x = home[0]; buddy.y = Math.max(-40, home[1]); buddy.vx = 0; buddy.vy = -260; }
      setPhase('out', now);
    } else if (!out && buddy.phase === 'out') setPhase('returning', now);
    if (buddy.phase === 'home') return;
    let scale, tilt = 0;
    if (buddy.phase === 'returning') {
      const p = ease((now - buddy.since) / RETURN);
      buddy.x = mix(buddy.from[0], home[0], p);
      buddy.y = mix(buddy.from[1], home[1], p);
      scale = mix(1, homeScale, p);
      if (p >= 1) { setPhase('home', now); hero.hopAt = now; draw(hero, now); return; }
    } else {
      const to = pointer.known && pointer.mouse ? orbit(pointer, clock, view()) : corner();
      buddy.vx += ((to[0] - buddy.x) * 26 - buddy.vx * 7.5) * dt;
      buddy.vy += ((to[1] - buddy.y) * 26 - buddy.vy * 7.5) * dt;
      buddy.x += buddy.vx * dt;
      buddy.y += buddy.vy * dt;
      scale = mix(homeScale, 1, ease((now - buddy.since) / LEAVE));
      tilt = clamp(buddy.vx * 0.02, -14, 14);
    }
    const cx = (FLOAT.x + 10) * UNIT, cy = (FLOAT.y + 6) * UNIT;
    buddy.el.style.transformOrigin = `${cx}px ${cy}px`;
    buddy.el.style.transform = `translate3d(${(buddy.x - cx).toFixed(1)}px,${(buddy.y - cy).toFixed(1)}px,0) rotate(${tilt.toFixed(1)}deg) scale(${scale.toFixed(3)})`;
  }
  function drawBuddy() {
    const dpr = win.devicePixelRatio || 1, k = Math.max(1, Math.round(UNIT * dpr)), { el, ctx } = buddy;
    if (el.width !== FLOAT.width * k) { el.width = FLOAT.width * k; el.height = FLOAT.height * k; }
    ctx.clearRect(0, 0, el.width, el.height);
    const want = pointer.known ? towards(buddy.x, buddy.y) : [0, 0];
    buddy.look = [mix(buddy.look[0], want[0], 0.5), mix(buddy.look[1], want[1], 0.5)];
    paintFloat({ r(x, y, w, h, c) { ctx.fillStyle = c; ctx.fillRect(Math.round(x) * k, Math.round(y) * k, Math.round(w) * k, Math.round(h) * k); } }, star, Math.floor(clock * TICK) / TICK, { look: buddy.look, lid: Math.max(blink(clock, 3), star.lid || 0) });
  }

  // ---- One loop, only while something can be seen moving ----
  const busy = () => !still() && (buddy.phase !== 'home' || stages.some(st => st.visible));
  function tick(now) {
    frame = 0;
    const dt = Math.min(0.034, Math.max(0, (now - last) / 1000));
    last = now;
    if (!still()) clock += dt;
    moveBuddy(now, dt);
    if (now - painted >= STEP - 2) {
      painted = now;
      if (!still()) for (const st of stages) if (st.visible) draw(st, now);
      if (buddy.phase !== 'home') drawBuddy();
    }
    if (busy()) wake();
  }
  function wake() { if (!frame) { if (win.performance.now() - last > 200) last = win.performance.now(); frame = win.requestAnimationFrame(tick); } }
  const settle = () => { for (const st of stages) draw(st, win.performance.now()); wake(); };

  // ---- The page ----
  if (day) {
    hero = stage(day.querySelector('.claude-scene'), star, { isStar: true });
    if (hero) {
      hero.canvas.setAttribute('role', 'img');
      hero.canvas.removeAttribute('aria-hidden');
      hero.canvas.setAttribute('aria-label', star.alt);
      day.querySelector('[data-claude-mood]').textContent = `Today’s mood: ${star.mood}.`;
      makeBuddy();
    }
  }
  for (const tile of tiles) {
    const scene = sceneById(tile.dataset.claude), button = tile.querySelector('button');
    if (!scene || !button) continue;
    // The Claude of the day is out of its own scene all day: at the top of the page, or with the mouse.
    const away = Boolean(hero) && scene === star, st = stage(button, scene, { away });
    if (!st) continue;
    if (away) {
      button.disabled = true;
      tile.querySelector('[data-claude-out]').textContent = ' (Claude of the day, so it is out)';
      continue;
    }
    button.addEventListener('pointerenter', event => { st.near = event.pointerType === 'mouse' && scene.id === 'sleeping'; });
    button.addEventListener('pointerleave', () => { st.near = false; });
    button.addEventListener('click', () => {
      const now = win.performance.now();
      st.until = now + ATTENTION;
      st.hopAt = now;
      if (still()) { draw(st, now); win.setTimeout(() => draw(st, win.performance.now()), ATTENTION + 20); }
      wake();
    });
  }
  const seen = event => { pointer.x = event.clientX; pointer.y = event.clientY; pointer.known = true; pointer.mouse = event.pointerType !== 'touch'; };
  win.addEventListener('pointermove', seen, { passive: true });
  win.addEventListener('pointerdown', seen, { passive: true });
  win.addEventListener('scroll', wake, { passive: true });
  const sizes = new win.ResizeObserver(list => { for (const { target } of list) stages.find(st => st.canvas === target)?.fit(); });
  const eyes = new win.IntersectionObserver(list => { for (const e of list) { const st = stages.find(x => x.canvas === e.target); if (st) st.visible = e.isIntersecting; } wake(); }, { rootMargin: '80px' });
  for (const st of stages) { sizes.observe(st.canvas); eyes.observe(st.canvas); }
  doc.addEventListener('motion-held', settle);
  reduce.addEventListener?.('change', settle);
}

if (typeof document !== 'undefined') mount();
