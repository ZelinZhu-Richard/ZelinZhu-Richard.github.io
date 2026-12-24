// The picture on Art, and the one a round ends with: what the fox believes, as a galaxy. Each of the five arms is a trick
// and each colour is a sign. A particle belongs to one sign and stands for one draw from the fox's policy for it, so the
// share of a sign's particles in an arm is the chance of that trick. A sign it knows nothing about is spread over all
// five arms, and loosely; as it learns, the colours come apart and each gathers in one arm. Nothing else is drawn in.
import { TRICKS } from './language.js';
import { normalDraw, random } from './random.js';
import { sprite } from './fox.js';

const TAU = Math.PI * 2, ARM = TAU / TRICKS.length, WIND = 3.5;
export const SIGN_COLOURS = Object.freeze(['#8f7bff', '#39f0a6', '#4a9dff', '#d58bff', '#43e2d0']);
/** How undecided a policy is: 0 certain, 1 no idea. */
export const undecided = policy => -policy.reduce((sum, p) => sum + (p > 0 ? p * Math.log(p) : 0), 0) / Math.log(policy.length);
/** Which arm the share u (0 to 1) of a sign's particles falls in. */
export function armOf(policy, u) { let sum = 0; for (let i = 0; i < policy.length; i++) if (u < (sum += policy[i])) return i; return policy.indexOf(Math.max(...policy)); }

const mists = new Map();
function mist(colour) {
  if (mists.has(colour)) return mists.get(colour);
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, colour); r.addColorStop(.35, `${colour}70`); r.addColorStop(1, `${colour}00`);
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  mists.set(colour, c);
  return c;
}

export class Galaxy {
  constructor({ count = 3600, seed = 9, signs = 3 } = {}) {
    const rand = random(seed);
    this.signs = signs; this.angle = .4; this.policies = Array.from({ length: signs }, () => TRICKS.map(() => 1 / TRICKS.length));
    this.stars = Array.from({ length: count }, (_, i) => ({
      sign: i % signs, u: ((Math.floor(i / signs) + .5) / Math.ceil(count / signs) * 7919) % 1, r: .07 + .93 * rand() ** .78, off: normalDraw(rand), lift: normalDraw(rand),
      size: .5 + rand() ** 6 * 2.2, light: .3 + rand() * .7, ease: .7 + rand() * 1.6, at: rand() * TAU,
    }));
    this.dust = Array.from({ length: 220 }, () => [rand(), rand(), .3 + rand() ** 4 * 1.1, .15 + rand() * .5]);
  }
  set(policies) { policies.forEach((p, i) => { if (i < this.signs) this.policies[i] = p; }); }
  target(s) { const p = this.policies[s.sign], loose = undecided(p); return { at: armOf(p, s.u) * ARM + s.off * (.09 + .5 * loose), loose }; }
  /** Moves every particle towards its arm, the short way round. */
  update(dt, speed = .05) {
    this.angle += dt * speed;
    for (const s of this.stars) { const { at } = this.target(s), gap = ((at - s.at + Math.PI) % TAU + TAU) % TAU - Math.PI; s.at += gap * (1 - Math.exp(-dt * s.ease)); }
  }
  settle() { for (const s of this.stars) s.at = this.target(s).at; }

  /** labels: names the arms. centre: where the core sits, as shares of the canvas. */
  draw(ctx, w, h, { labels = true, centre = [.5, .5], reach = .47, font = 12 } = {}) {
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#0c0b19'); sky.addColorStop(1, '#18153f');
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
    const R = Math.min(w * reach, h * .74), cx = w * centre[0], cy = h * centre[1], tilt = -.24, flat = .56, ct = Math.cos(tilt), st = Math.sin(tilt), px = Math.max(1, Math.min(w, h) / 420);
    const put = (r, a, lift = 0) => { const x = Math.cos(a) * r * R, y = Math.sin(a) * r * R * flat + lift * R; return [cx + x * ct - y * st, cy + x * st + y * ct]; };
    ctx.fillStyle = '#cfd3ff';
    for (const [x, y, size, light] of this.dust) { ctx.globalAlpha = light * .6; ctx.fillRect(x * w, y * h, size * px, size * px); }
    ctx.globalCompositeOperation = 'lighter';
    const core = ctx.createRadialGradient(0, 0, 0, 0, 0, R * .34);
    core.addColorStop(0, 'rgb(214 206 255 / .5)'); core.addColorStop(.25, 'rgb(130 110 255 / .2)'); core.addColorStop(1, 'rgb(90 80 220 / 0)');
    ctx.save(); ctx.globalAlpha = 1; ctx.translate(cx, cy); ctx.rotate(tilt); ctx.scale(1, flat); ctx.fillStyle = core; ctx.beginPath(); ctx.arc(0, 0, R * .34, 0, TAU); ctx.fill(); ctx.restore();
    const places = this.stars.map(s => put(s.r, this.angle + s.at + s.r * WIND + s.off * .07 / (.5 + s.r), s.lift * .012 * (1.6 - s.r)));
    // the glow between the stars: every eighth one again, large and faint
    for (let i = 0; i < places.length; i += 8) {
      const s = this.stars[i], size = R * (.05 + .06 * s.light);
      ctx.globalAlpha = .085 * (1.15 - s.r * .75);
      ctx.drawImage(mist(SIGN_COLOURS[s.sign % SIGN_COLOURS.length]), places[i][0] - size, places[i][1] - size, size * 2, size * 2);
    }
    places.forEach(([x, y], i) => {
      const s = this.stars[i], size = s.size * 2.3 * px;
      ctx.globalAlpha = s.light * (1.08 - s.r * .45);
      ctx.drawImage(sprite(SIGN_COLOURS[s.sign % SIGN_COLOURS.length]), x - size, y - size, size * 2, size * 2);
    });
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    if (!labels) return;
    ctx.font = `500 ${font}px ui-monospace, SFMono-Regular, Menlo, monospace`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    TRICKS.forEach((trick, i) => {
      const [x, y] = put(1.1, this.angle + i * ARM + WIND), half = ctx.measureText(trick).width / 2 + 6;
      const share = this.policies.reduce((top, p) => Math.max(top, p[i]), 0);
      ctx.fillStyle = share > .6 ? '#ece9e1' : '#938fad';
      ctx.fillText(trick, Math.max(half, Math.min(w - half, x)), Math.max(font, Math.min(h - font, y)));
    });
  }
}
