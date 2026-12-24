// The game's page: joins the camera or a drawn line, the words you type and the fox. The rules are in game.js; nothing
// here decides what the fox does.
import { CameraSession, cameraError } from '../domainexp/camera.js';
import { VisionClient } from '../domainexp/vision.js';
import { TRICKS } from './language.js';
import { alike } from './learner.js';
import { handSign, lineSign, Steady } from './signs.js';
import { Game, GOAL, SECONDS, SURE } from './game.js';
import { Fox, sprite } from './fox.js';
import { Galaxy, undecided } from './galaxy.js';
import { answer as demoAnswer, between, script } from './demo.js';
import { drawHand, drawPixels, drawSign } from './draw.js';
import { random } from './random.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const play = $('.play'), sky = $('.sky'), den = $('[data-den]'), input = $('#say'), sees = $('[data-sees]'), startCard = $('[data-start]'), video = $('video');
const ctx = sky.getContext('2d'), seesCtx = sees.getContext('2d');
const calm = matchMedia('(prefers-reduced-motion: reduce)'), fine = matchMedia('(hover: hover) and (pointer: fine)');
const DID = { jump: 'jumped', spin: 'spun', sit: 'sat down', howl: 'howled', sleep: 'fell asleep' };
const fox = new Fox({ still: calm.matches, count: innerWidth > 820 ? 1050 : 700 });
calm.addEventListener('change', () => { fox.still = calm.matches; });

let mode = 'line', phase = 'start', game = null, box = { w: 1, h: 1, ratio: 1 }, backdrop = null;
let next = 0, current = null, steady = new Steady(), look = null, run = 0, idle = 2.2;
const camera = new CameraSession(video), vision = new VisionClient();

// ---- Words on the page ---------------------------------------------------------------------------------------------
const say = text => { if ($('[data-prompt]').textContent !== text) $('[data-prompt]').textContent = text; };
const setPhase = p => { phase = play.dataset.phase = p; };
function showBelief(policy, tried = null) {
  for (const row of $$('[data-trick]')) {
    const p = policy[TRICKS.indexOf(row.dataset.trick)];
    row.querySelector('b').style.transform = `scaleX(${p.toFixed(3)})`;
    row.querySelector('output').textContent = `${Math.round(p * 100)}%`;
    row.classList.toggle('is-tried', row.dataset.trick === tried);
  }
  const top = Math.max(...policy);
  $('[data-thinks-note]').textContent = top >= SURE ? 'Quite sure for this sign' : undecided(policy) > .97 ? 'No idea yet, so it guesses' : 'Not sure yet, so it still tries things';
}
function showHeard({ words, reward, trick }) {
  const line = $('[data-heard]');
  line.replaceChildren(...words.flatMap(w => {
    const span = document.createElement('span');
    span.textContent = w.word;
    if (w.ask > .3) span.className = 'is-ask'; else if (w.feel > .25) span.className = 'is-good'; else if (w.feel < -.25) span.className = 'is-bad';
    return [span, ' '];
  }));
  const out = $('[data-reward]');
  out.hidden = false;
  out.textContent = `reward ${reward < 0 ? '−' : '+'}${Math.abs(reward).toFixed(2)}${trick ? `, asks for ${trick}` : ''}`;
}
function clearRound() {
  showBelief(TRICKS.map(() => .2));
  $('[data-heard]').textContent = 'Nothing yet';
  $('[data-reward]').hidden = true;
  $('[data-sees-note]').textContent = 'Nothing yet';
  for (const [i, slot] of $$('[data-slot]').entries()) { slot.className = ''; slot.lastElementChild.textContent = `sign ${i + 1}`; slot.firstElementChild.getContext('2d').clearRect(0, 0, 96, 96); }
  input.value = '';
}
function showSlots() {
  const known = game.signs.filter(s => s.learned);
  $$('[data-slot]').forEach((slot, i) => {
    const entry = known[i], c = slot.firstElementChild.getContext('2d');
    c.clearRect(0, 0, 96, 96);
    slot.classList.toggle('is-learned', Boolean(entry));
    slot.lastElementChild.textContent = entry ? entry.trick : `sign ${i + 1}`;
    if (entry?.drawing) drawSign(c, entry.drawing, 16, 16, 64, 64, { line: 4 });
  });
}
const watchPrompt = () => {
  const n = game.learned, word = n ? 'another' : 'any';
  return mode === 'line' ? `Draw ${n ? 'another' : 'a'} sign anywhere on the sky.` : `Show it ${word} hand sign and hold still.`;
};

// ---- A round ---------------------------------------------------------------------------------------------------------
async function begin(kind) {
  const mine = ++run;
  mode = play.dataset.mode = kind;
  const note = $('[data-start-note]'), buttons = $$('[data-play]');
  $('[data-end]').hidden = true;
  if (kind === 'camera' && !vision.mode) {
    $('[data-start]').hidden = false; setPhase('start');
    note.classList.remove('is-problem'); note.textContent = 'Waiting for your camera…';
    buttons.forEach(b => { b.disabled = true; });
    try {
      await camera.start();
      if (mine !== run) return;
      note.textContent = 'Loading the hand tracker (17 MB the first time)…';
      await vision.start();
      if (mine !== run) return;
    } catch (error) {
      if (mine !== run) return;
      release();
      note.classList.add('is-problem');
      note.textContent = `${cameraError(error)} You can draw your signs instead.`;
      return;
    } finally { buttons.forEach(b => { b.disabled = false; }); }
  }
  if (kind !== 'camera') release();
  game = new Game({ rand: Math.random });
  steady = new Steady(); current = null; look = null; stroke = null; demo = null;
  if (kind === 'demo') demo = { script: script(), at: 0, from: 'open', since: 0, typed: 0, text: '' };
  $('[data-start]').hidden = true;
  clearRound(); blankSees();
  fox.trick = null; fox.scatter = .5;
  setPhase('watch'); say(kind === 'demo' ? 'Watch: it is shown a sign.' : watchPrompt());
  input.disabled = kind === 'demo';
  $$('[data-quick]').forEach(b => { b.disabled = kind === 'demo'; });
  if (kind !== 'demo' && fine.matches) input.focus({ preventScroll: true });
}
function release() { camera.stop(); vision.stop(); }
function menu() {
  run++; release(); game = null; demo = null;
  $('[data-end]').hidden = true; $('[data-start]').hidden = false;
  $('[data-start-note]').classList.remove('is-problem');
  $('[data-start-note]').textContent = 'The camera picture stays in this tab. The hand tracker is a 17 MB download the first time.';
  fox.scatter = 0; setPhase('start');
}
/** The fox is shown a sign and does something about it. */
function present(sign, drawing, now) {
  const shown = game.show(sign, now, drawing);
  if (!shown) return;
  current = { sign, drawing, trick: shown.trick };
  showBelief(shown.policy, shown.trick);
  fox.do(shown.trick);
  setPhase('act');
  say(`It ${DID[shown.trick]}. ${mode === 'demo' ? '' : 'Was that right?'}`.trim());
}
function tell(text, now) {
  text = text.trim();
  if (!text || !game) return;
  if (phase !== 'act') { say(phase === 'watch' ? `${watchPrompt()} Then answer.` : 'One moment.'); return; }
  const out = game.say(text, now);
  if (!out) return;
  input.value = '';
  showHeard(out.heard);
  showBelief(out.policy, current.trick);
  if (!out.taught.length) { fox.feel(0); say(`It did not understand that. Try “yes”, “no” or “no, ${TRICKS[(TRICKS.indexOf(current.trick) + 1) % 5]}”.`); return; }
  const reward = out.taught[0][1];
  fox.feel(reward);
  showSlots();
  fox.scatter = .5 * (1 - game.learned / GOAL);
  next = now + (out.again ? 620 : 850);
  setPhase('settle');
  say(out.entry.learned ? `It learned that sign means ${out.entry.trick}.` : reward > 0 ? 'It is getting surer. Once more.' : out.taught.length > 1 ? `It heard you want ${out.taught[1][0]}. It tries again.` : 'Not that one, then. It tries again.');
  steady.rearm();
  current.again = out.again;
}
function finish() {
  const seconds = SECONDS - game.left(performance.now()), n = game.learned, won = game.won;
  setPhase('end');
  $('[data-end-title]').textContent = won ? `Three signs in ${seconds.toFixed(1)} seconds` : n ? `It learned ${n === 1 ? 'one sign' : 'two signs'} in time` : 'Time is up';
  const known = game.signs.filter(s => s.learned).map(s => s.trick).join(', ').replace(/, ([^,]*)$/, ' and $1');
  $('[data-end-text]').textContent = `${mode === 'demo' ? 'The demo gave it' : 'You gave it'} ${game.said} ${game.said === 1 ? 'answer' : 'answers'}. ${n ? `It now knows ${known}.` : 'It knew nothing about you half a minute ago. Try “no, spin” instead of just “no”: naming the trick teaches it faster.'}`;
  $('[data-again]').textContent = mode === 'demo' ? 'Your turn' : 'Play again';
  $('[data-end]').hidden = false;
  $('[data-end]').focus({ preventScroll: true });
  paintMind($('[data-mind]'));
}
/** The round as a galaxy, from what the fox believes about each sign now. */
function paintMind(canvas) {
  const signs = [...game.signs].sort((a, b) => b.learned - a.learned).slice(0, 5);
  const galaxy = new Galaxy({ signs: Math.max(1, signs.length), count: 5200, seed: 9 });
  galaxy.set(signs.map(s => game.learner.policy(s)));
  galaxy.settle();
  const c = canvas.getContext('2d');
  galaxy.draw(c, canvas.width, canvas.height, { font: 22, reach: .42 });
}

// ---- What it sees ------------------------------------------------------------------------------------------------------
let stroke = null, demo = null;
function blankSees() { seesCtx.fillStyle = '#0e0d1f'; seesCtx.fillRect(0, 0, sees.width, sees.height); }
function drawNumbers(x) {
  const w = sees.width, h = sees.height, step = (w - 32) / x.length;
  seesCtx.fillStyle = 'rgb(12 11 25 / .72)'; seesCtx.fillRect(0, h - 62, w, 62);
  x.forEach((v, i) => { const tall = Math.max(-1, Math.min(1, v / 1.2)) * 24; seesCtx.fillStyle = tall < 0 ? '#a99bff' : '#39f0a6'; seesCtx.fillRect(16 + i * step + 2, h - 31 - Math.max(0, tall), step - 4, Math.max(2, Math.abs(tall))); });
}
function seesHand(points, aspect, picture) {
  const w = sees.width, h = sees.height, k = Math.max(w / aspect, h), pw = k * aspect, left = (w - pw) / 2, top = (h - k) / 2;
  blankSees();
  if (picture) { seesCtx.save(); seesCtx.translate(w, 0); seesCtx.scale(-1, 1); seesCtx.globalAlpha = .8; seesCtx.drawImage(picture, left, top, pw, k); seesCtx.restore(); }
  if (points) drawHand(seesCtx, points, p => [w - (left + p.x * pw), top + p.y * k], { line: 4 });
  if (steady.progress && phase === 'watch') { seesCtx.fillStyle = '#39f0a6'; seesCtx.fillRect(0, 0, w * steady.progress, 6); }
}
const largest = result => {
  const size = p => Math.hypot(p[0].x - p[9].x, p[0].y - p[9].y) + Math.hypot(p[5].x - p[17].x, p[5].y - p[17].y);
  let best = -1;
  result.landmarks?.forEach((p, i) => { if (p.length === 21 && (best < 0 || size(p) > size(result.landmarks[best]))) best = i; });
  return best;
};
async function watchCamera(now) {
  if (mode !== 'camera' || !vision.mode || vision.inFlight || video.readyState < 2) return;
  const mine = run;
  try {
    const result = await vision.track(video, now);
    if (!result || mine !== run) return;
    const i = largest(result), points = i < 0 ? null : result.landmarks[i];
    const sign = points && handSign(points, result.aspectRatio);
    look = sign ? { sign, at: performance.now(), drawing: { kind: 'hand', points: points.map(p => ({ x: 1 - p.x, y: p.y })), aspect: result.aspectRatio } } : null;
    if (phase === 'end' || phase === 'start') return;
    seesHand(points, result.aspectRatio, video);
    if (sign) drawNumbers(sign.x);
    $('[data-sees-note]').textContent = sign ? 'Your hand, as 14 numbers' : 'No hand in the picture';
    if (phase === 'watch') consider(sign, look?.drawing, performance.now());
  } catch (error) {
    if (mine !== run || error.name === 'AbortError') return;
    menu();
    $('[data-start-note]').classList.add('is-problem');
    $('[data-start-note]').textContent = `${error.message} You can draw your signs instead.`;
  }
}
/** A steady hand that is not one it already knows is shown to the fox. */
function consider(sign, drawing, now) {
  const known = sign && game.signs.find(s => s.learned && alike(s, sign) > .45);
  if (known) { steady.rearm(); say(`It knows that one (${known.trick}). Show it another sign.`); return; }
  const ready = steady.see(sign, now);
  if (ready) present(ready, drawing, now);
}
const at = event => { const r = sky.getBoundingClientRect(); return { x: event.clientX - r.left, y: event.clientY - r.top }; };
sky.addEventListener('pointerdown', event => {
  if (mode !== 'line' || !game || phase === 'end' || event.button) return;
  event.preventDefault();
  sky.setPointerCapture(event.pointerId);
  stroke = { id: event.pointerId, points: [at(event)], done: null };
});
sky.addEventListener('pointermove', event => {
  if (!stroke || stroke.done || event.pointerId !== stroke.id) return;
  const passed = event.getCoalescedEvents?.() || [];             // the points since the last frame, where the browser keeps them
  for (const e of passed.length ? passed : [event]) stroke.points.push(at(e));
});
const lift = event => {
  if (!stroke || stroke.done || event.pointerId !== stroke.id) return;
  const now = performance.now(), sign = event.type === 'pointerup' ? lineSign(stroke.points) : null;
  stroke.done = now;
  if (fine.matches) input.focus({ preventScroll: true });
  if (!sign) { if (phase === 'watch') say('That was too small. Draw a bigger sign.'); return; }
  if (phase !== 'watch') { say(phase === 'act' ? 'Answer it first: was that right?' : 'One moment.'); return; }
  const known = game.signs.find(s => s.learned && alike(s, sign) > .45);
  blankSees(); drawPixels(seesCtx, sign.x, sees.width, sees.height);
  $('[data-sees-note]').textContent = 'Your line, 12 by 12';
  if (known) { say(`It knows that one (${known.trick}). Draw a different sign.`); return; }
  present(sign, { kind: 'line', points: stroke.points }, now);
};
sky.addEventListener('pointerup', lift);
sky.addEventListener('pointercancel', lift);

// ---- The demo: a made-up hand and typed answers, through the same steps as yours -------------------------------------------
function playDemo(now) {
  const step = demo.script[Math.min(demo.at, demo.script.length - 1)];
  demo.since ||= now;
  const shape = between(demo.from, step.name, Math.min(1, (now - demo.since) / 380), now / 1000);
  const sign = handSign(shape.points), drawing = { kind: 'hand', points: shape.points, aspect: 1 };
  look = { sign, drawing, at: now };
  seesHand(shape.points.map(p => ({ ...p, x: 1 - p.x })), 1, null);
  drawNumbers(sign.x);
  $('[data-sees-note]').textContent = 'A made-up hand, as 14 numbers';
  if (phase === 'watch') { if (now - demo.since > 380) consider(sign, drawing, now); return; }
  if (phase !== 'act') { demo.text = ''; return; }
  if (!demo.text) { demo.text = demoAnswer(current.trick, step.want); demo.typing = now + 800; demo.typed = 0; input.value = ''; return; }
  const letters = Math.floor((now - demo.typing) / 42);
  if (letters > demo.typed && demo.typed < demo.text.length) { demo.typed = Math.min(demo.text.length, letters); input.value = demo.text.slice(0, demo.typed); }
  else if (demo.typed >= demo.text.length && letters > demo.text.length + 6) { const text = demo.text; demo.text = ''; tell(text, now); if (current && !current.again) { demo.from = step.name; demo.at++; demo.since = 0; } }
}

// ---- The sky -----------------------------------------------------------------------------------------------------------
function resize() {
  const w = play.clientWidth, h = play.clientHeight, ratio = Math.min(devicePixelRatio || 1, 2);
  if (w === box.w && h === box.h && ratio === box.ratio) return;
  box = { w, h, ratio };
  sky.width = Math.round(w * ratio); sky.height = Math.round(h * ratio);
  backdrop = document.createElement('canvas');
  backdrop.width = sky.width; backdrop.height = sky.height;
  const c = backdrop.getContext('2d'), r = random(41);
  c.scale(ratio, ratio);
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#0c0b19'); g.addColorStop(1, '#1a1746');
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 26; i++) {                                               // a low aurora behind the fox: soft, leaning rays
    const x = w * (.04 + .92 * i / 25 + (r() - .5) * .05), wide = w * (.03 + r() * .06), tall = h * (.2 + r() * .22), y = h * (.5 - r() * .06);
    c.save(); c.translate(x, y); c.transform(1, 0, -.18, 1, 0, 0); c.scale(wide, tall);
    const a = c.createRadialGradient(0, .35, 0, 0, 0, 1);
    a.addColorStop(0, `rgb(57 232 190 / ${.03 + r() * .045})`); a.addColorStop(.45, `rgb(80 110 255 / ${.02 + r() * .025})`); a.addColorStop(1, 'rgb(122 77 255 / 0)');
    c.fillStyle = a; c.fillRect(-1, -1, 2, 2); c.restore();
  }
  for (let i = 0; i < Math.min(420, w * h / 2600); i++) { const s = .5 + r() ** 5 * 2.2; c.globalAlpha = .25 + r() * .6; c.drawImage(sprite(['#9db4ff', '#cfd3ff', '#8f8bff'][i % 3]), r() * w - s * 1.6, r() * h - s * 1.6, s * 3.2, s * 3.2); }
}
function drawStroke(now) {
  if (!stroke) return;
  const age = stroke.done ? (now - stroke.done) / 900 : 0;
  if (age >= 1) { if (phase === 'watch' || phase === 'end' || phase === 'start') stroke = null; return; }
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = (1 - age) * .5; ctx.strokeStyle = '#43e2d0'; ctx.lineWidth = 2; ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath(); stroke.points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke();
  ctx.globalAlpha = 1 - age;
  let left = 0;
  stroke.points.forEach((p, i) => { const q = stroke.points[i - 1]; left -= q ? Math.hypot(p.x - q.x, p.y - q.y) : 0; if (left <= 0) { left = 9; ctx.drawImage(sprite(i % 3 ? '#39f0a6' : '#8f8bff'), p.x - 8, p.y - 8, 16, 16); } });
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
}
function render(now) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
  ctx.drawImage(backdrop, 0, 0);
  ctx.setTransform(box.ratio, 0, 0, box.ratio, 0, 0);
  // the space between the panels, in the canvas's own pixels
  const frame = play.getBoundingClientRect(), d = den.getBoundingClientRect(), room = { x: d.left - frame.left, y: d.top - frame.top, w: d.width, h: d.height };
  if (phase === 'start') Object.assign(room, { x: 0, y: 0, w: box.w, h: startCard.getBoundingClientRect().top - frame.top - 12 });
  const scale = Math.max(40, Math.min(room.w / 2.75, room.h / 2.05, 300));
  const ground = room.y + Math.min(room.h * .94, room.h / 2 + scale * .95);
  fox.roof = ground / scale;
  fox.draw(ctx, room.x + room.w / 2 + scale * .28, ground, scale);
  drawStroke(now);
}

let last = performance.now(), clock = '';
function frame(now) {
  requestAnimationFrame(frame);
  if (document.hidden) return;
  now = performance.now();
  const dt = Math.min(.05, (now - last) / 1000);
  last = now;
  if (phase === 'end') return;
  resize();
  if (phase === 'start') {                                       // it shows off while it waits
    if (!calm.matches && (idle -= dt) < 0 && !fox.busy) { fox.do(TRICKS[Math.floor(Math.random() * 5)]); idle = 3.4 + Math.random() * 2; }
    fox.scatter = 0;
  } else {
    if (mode === 'camera') watchCamera(now);
    if (mode === 'demo') playDemo(now);
    if (game.tick(now)) { if (!game.won || now >= next) finish(); }
    else if (phase === 'settle' && now >= next) {
      if (current.again) {                                       // the same sign again: a fresh look at the hand if it is still up
        const fresh = look && now - look.at < 400 && alike(look.sign, current.sign) > .45 ? look : current;
        present(fresh.sign, fresh.drawing, now);
      } else { setPhase('watch'); steady.rearm(); say(mode === 'demo' ? 'Watch: the next sign.' : watchPrompt()); if (demo) demo.since = 0; }
    }
    if (game) { const left = game.left(now), text = left.toFixed(1); if (text !== clock) { clock = text; $('[data-clock]').textContent = text; $('.clock').classList.toggle('is-late', left < 8); } }
  }
  if (phase === 'end') return;
  fox.update(dt);
  render(now);
}

// ---- Controls ----------------------------------------------------------------------------------------------------------
$$('[data-play]').forEach(b => b.addEventListener('click', () => begin(b.dataset.play)));
$('[data-again]').addEventListener('click', () => (mode === 'demo' ? menu() : begin(mode)));
$('[data-menu]').addEventListener('click', menu);
$('[data-quit]').addEventListener('click', menu);
$('[data-say]').addEventListener('submit', event => { event.preventDefault(); if (mode !== 'demo') tell(input.value, performance.now()); });
$$('[data-quick]').forEach(b => b.addEventListener('click', () => {
  const asked = b.dataset.quick.replace('no, ', '');
  tell(current && phase === 'act' && asked === current.trick ? `yes, ${asked}` : b.dataset.quick, performance.now());
}));
$('[data-save]').addEventListener('click', () => $('[data-mind]').toBlob(blob => {
  if (!blob) return;
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob); link.download = 'what-the-fox-learned.png'; link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 4000);
}, 'image/png'));
document.addEventListener('keydown', event => { if (event.key === 'Escape') $('#how').open = false; });
document.addEventListener('click', event => { if ($('#how').open && !event.target.closest('#how')) $('#how').open = false; });
let away = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { away = performance.now(); if (mode === 'camera' && phase !== 'end') menu(); if (phase === 'end') release(); return; }
  const gone = performance.now() - away;
  if (game?.started) { game.started += gone; next += gone; }     // the clock waits while you are on another tab
  if (demo?.typing) demo.typing += gone;
  last = performance.now();
});
addEventListener('pagehide', release);
requestAnimationFrame(frame);
if (new URLSearchParams(location.search).get('demo') === '1') begin('demo');
