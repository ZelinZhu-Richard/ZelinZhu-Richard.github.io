// What the Fox Learned (/art/): the fox's beliefs as a galaxy, while it is taught five signs, over and over, a different
// way each time. The learner, the words and the made-up hands are the game's own; the picture shows them and adds nothing.
// It runs only while it is on screen, and holds a finished galaxy still for reduced motion or the page's pause button.
import { hear, TRICKS } from './language.js';
import { Learner } from './learner.js';
import { handSign } from './signs.js';
import { lessons } from './game.js';
import { answer, between, script } from './demo.js';
import { drawHand } from './draw.js';
import { Galaxy, SIGN_COLOURS } from './galaxy.js';
import { random } from './random.js';

const NAMES = ['peace', 'open', 'fist', 'horns', 'call'];
const LOOK = .9, LESSON = 1.9, REST = 7;

/** One whole teaching: every step's sign, trick, words and what it believed afterwards. Repeatable from its seed. */
export function teaching(seed) {
  const rand = random(seed), learner = new Learner({ rand }), plan = script(rand, NAMES);
  const signs = plan.map(p => { const h = between(p.name, p.name, 1); return handSign(h.points); });
  const steps = [{ beliefs: signs.map(s => learner.policy(s)) }];
  for (let round = 0; round < 3; round++) for (const [i, { want }] of plan.entries()) {
    const did = learner.act(signs[i]), text = answer(did, want, rand), heard = hear(text);
    for (const [t, r] of lessons(did, heard)) learner.learn(signs[i], t, r);
    steps.push({ sign: i, name: NAMES[i], did, text, reward: heard.reward, beliefs: signs.map(s => learner.policy(s)) });
  }
  return steps;
}

export function mount(stage) {
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
  if (!ctx) return;
  canvas.setAttribute('aria-hidden', 'true');
  stage.append(canvas);
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), root = document.documentElement;
  const held = () => calm.matches || root.classList.contains('motion-held');
  let seed = 1 + Math.floor(Date.now() / 864e5) % 9973, steps, galaxy, at = 0, time = 0, last = 0, seen = false, ticking = 0, w = 0, h = 0, stillDrawn = '';
  const start = () => { steps = teaching(seed); galaxy ||= new Galaxy({ signs: NAMES.length, count: stage.clientWidth > 560 ? 4200 : 2600 }); at = 0; time = 0; galaxy.set(steps[0].beliefs); };
  const size = () => {
    const ratio = Math.min(devicePixelRatio || 1, 2), nw = Math.round(stage.clientWidth * ratio), nh = Math.round(stage.clientHeight * ratio);
    if (nw === w && nh === h) return ratio;
    canvas.width = w = nw; canvas.height = h = nh;
    return ratio;
  };
  const paint = () => {
    const ratio = size(), narrow = h > w, unit = 12 * ratio, step = steps[at];
    galaxy.draw(ctx, w, h, { font: unit, centre: narrow ? [.5, .4] : [.56, .5], reach: narrow ? .4 : .37 });
    if (!step.text) return;
    // the lesson that moves it: the hand, what the fox did, what it was told
    const box = 84 * ratio, x = 18 * ratio, y = h - box - 22 * ratio, hand = between(step.name, step.name, 1, held() ? 0 : time, { size: .42, at: [.5, .9] });
    ctx.save(); ctx.globalAlpha = held() ? 1 : Math.min(1, time / .3);
    drawHand(ctx, hand.points, p => [x + p.x * box, y + p.y * box], { line: 1.6 * ratio, colour: SIGN_COLOURS[step.sign] });
    ctx.font = `500 ${unit * 1.08}px ui-monospace, SFMono-Regular, Menlo, monospace`; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#b6b2c8'; ctx.fillText(`fox: ${step.did}`, x + box + 8 * ratio, y + box * .42);
    ctx.fillStyle = '#ece9e1'; ctx.fillText(`“${step.text}”`, x + box + 8 * ratio, y + box * .66);
    ctx.fillStyle = step.reward < 0 ? '#ffb469' : '#39f0a6'; ctx.fillText(`${step.reward < 0 ? '−' : '+'}${Math.abs(step.reward).toFixed(2)}`, x + box + 8 * ratio, y + box * .9);
    ctx.restore();
  };
  const frame = now => {
    ticking = 0;
    if (!seen || document.hidden) { last = 0; return; }
    if (!steps) start();
    if (held()) {
      const key = `${stage.clientWidth}x${stage.clientHeight}`;
      if (stillDrawn !== key) { stillDrawn = key; if (calm.matches) { at = steps.length - 1; galaxy.set(steps[at].beliefs); galaxy.settle(); } paint(); canvas.classList.add('is-drawn'); }
      last = 0;
    } else {
      stillDrawn = '';
      const dt = last ? Math.min(.05, (now - last) / 1000) : .016;
      last = now; time += dt;
      const wait = at === 0 ? LOOK : at === steps.length - 1 ? REST : LESSON;
      if (time > wait) { time = 0; at++; if (at === steps.length) { seed++; start(); } else galaxy.set(steps[at].beliefs); }
      galaxy.update(dt, .06);
      paint(); canvas.classList.add('is-drawn');
    }
    if (!calm.matches || !held()) ticking = requestAnimationFrame(frame);
  };
  const go = () => { if (!ticking && seen && !document.hidden) ticking = requestAnimationFrame(frame); };
  new IntersectionObserver(entries => { seen = entries.at(-1).isIntersecting; go(); }, { rootMargin: '80px' }).observe(stage);
  new ResizeObserver(() => { stillDrawn = ''; go(); }).observe(stage);
  document.addEventListener('visibilitychange', go);
  calm.addEventListener('change', () => { stillDrawn = ''; go(); });
}
if (typeof document !== 'undefined') document.querySelectorAll('[data-fox-mind]').forEach(mount);
