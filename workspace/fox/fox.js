// The fox: a few hundred stars held to a small skeleton. A pose says where the hips, chest, head and paws are; the legs
// find their own bend; every star is tied to one bone and follows it with a little lag, so a jump leaves a trail. scatter
// is how far the stars stray from the body, and the game sets it from what the fox does not know yet.
import { random } from './random.js';

const TAU = Math.PI * 2;
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = t => { t = clamp(t); return t * t * (3 - 2 * t); };

// Units: the fox is about 1.2 tall and stands on y = 0 (up is negative), facing right.
const STAND = { hip: [-.44, -.76], chest: [.36, -.8], head: [.66, -1.22], face: .2, tail: 2.75, curl: .16, fa: [.28, 0], fb: [.54, 0], ha: [-.6, 0], hb: [-.32, 0], eye: 1, ear: 0 };
const POSES = {
  stand: STAND,
  crouch: { ...STAND, hip: [-.46, -.5], chest: [.34, -.48], head: [.68, -.76], face: .1, tail: 3, curl: .05 },
  leap: { ...STAND, hip: [-.46, -.8], chest: [.34, -1], head: [.7, -1.34], face: -.18, tail: 2.5, curl: -.12, fa: [.72, -.72], fb: [.82, -.86], ha: [-.92, -.36], hb: [-.78, -.24] },
  whirl: { ...STAND, hip: [-.38, -.6], chest: [.34, -.62], head: [.62, -.86], face: .35, tail: 2.2, curl: .42, eye: .5 },
  sit: { ...STAND, hip: [-.3, -.27], chest: [.14, -.86], head: [.36, -1.3], face: .16, tail: 3.02, curl: .2, fa: [.24, 0], fb: [.36, 0], ha: [.06, 0], hb: [-.04, 0] },
  howl: { ...STAND, hip: [-.3, -.27], chest: [.14, -.88], head: [.24, -1.36], face: -1.12, tail: 3.1, curl: .12, fa: [.24, 0], fb: [.36, 0], ha: [.06, 0], hb: [-.04, 0], eye: 0, ear: .7 },
  sleep: { ...STAND, hip: [-.36, -.23], chest: [.26, -.25], head: [.56, -.27], face: .42, tail: .1, curl: -.045, fa: [.5, 0], fb: [.36, 0], ha: [-.12, 0], hb: [-.02, 0], eye: 0, ear: .5 },
};
export const TRICK_TIME = Object.freeze({ jump: 1.15, spin: 1.3, sit: 1.4, howl: 1.7, sleep: 1.9 });

const blend = (a, b, t) => Object.fromEntries(Object.keys(a).map(k => [k, Array.isArray(a[k]) ? [mix(a[k][0], b[k][0], t), mix(a[k][1], b[k][1], t)] : mix(a[k], b[k], t)]));
/** The pose at u (0 to 1) of a trick, with how high it is off the ground and how far it has turned. still: no flight. */
export function trickPose(trick, u, still = false) {
  const held = smooth(u / .22) * (1 - smooth((u - .86) / .14));
  if (still) return { pose: blend(STAND, POSES[{ jump: 'leap', spin: 'whirl' }[trick] || trick], held), up: trick === 'jump' ? .3 * held : 0, turn: 0 };
  if (trick === 'jump') {
    const air = clamp((u - .2) / .56);
    const pose = u < .2 ? blend(STAND, POSES.crouch, smooth(u / .2)) : u < .76 ? blend(blend(POSES.crouch, POSES.leap, smooth(air / .3)), POSES.crouch, smooth((air - .66) / .34)) : blend(POSES.crouch, STAND, smooth((u - .76) / .24));
    return { pose, up: u > .2 && u < .76 ? 4 * air * (1 - air) * .85 : 0, turn: 0 };
  }
  if (trick === 'spin') return { pose: blend(STAND, POSES.whirl, held), up: 0, turn: TAU * 2 * smooth(clamp((u - .05) / .9)) };
  return { pose: blend(STAND, POSES[trick], held), up: 0, turn: 0 };
}

const HEAD = [[-.25, .0], [-.21, -.17], [-.07, -.25], [.08, -.19], [.19, -.06], [.42, .03], [.45, .065], [.41, .11], [.22, .13], [.12, .17], [-.06, .31], [-.1, .19], [-.24, .22], [-.2, .1]];
const EARS = [[[-.23, -.1], [-.25, -.42], [-.02, -.22]], [[-.08, -.2], [.0, -.47], [.13, -.15]]];
const RADII = { rump: [.22, .165], chest: [.165, .235], neck: [.2, .13], upperF: [.12, .07], lowerF: [.062, .042], upperH: [.18, .08], lowerH: [.068, .042] };
const TAIL = [.07, .16, .235, .245, .165, .015];

/** A leg's middle joint. way: 1 bends towards the front, -1 towards the back. */
function knee(a, b, l1, l2, way) {
  const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.min(Math.hypot(dx, dy) || 1e-6, (l1 + l2) * .999);
  const along = (d * d + l1 * l1 - l2 * l2) / (2 * d), off = Math.sqrt(Math.max(0, l1 * l1 - along * along)) * way;
  const [ux, uy] = [dx / Math.hypot(dx, dy), dy / Math.hypot(dx, dy)];
  return [a[0] + ux * along + uy * off, Math.min(-.05, a[1] + uy * along - ux * off)];
}

/** Every bone of a pose: { a, b, ra, rb }, the tail as a chain, and the head's place and turn. */
function bones(p, wag, breath) {
  const chest = [p.chest[0], p.chest[1] - breath], hip = [p.hip[0], p.hip[1] - breath * .5], head = [p.head[0], p.head[1] - breath * 1.2];
  const list = [];
  const add = (name, a, b, [ra, rb], far = false) => list.push({ name, a, b, ra, rb, far });
  const leg = (name, top, foot, l1, l2, way, r1, r2, far) => { const k = knee(top, foot, l1, l2, way); add(`${name}1`, top, k, r1, far); add(`${name}2`, k, foot, r2, far); add(`${name}3`, foot, [foot[0] + .1, foot[1]], [.045, .04], far); };
  leg('hb', [hip[0] + .02, hip[1] + .04], [p.hb[0], p.hb[1] - .04], .43, .41, 1, RADII.upperH, RADII.lowerH, true);
  leg('fb', [chest[0] - .02, chest[1] + .06], [p.fb[0], p.fb[1] - .04], .4, .38, -1, RADII.upperF, RADII.lowerF, true);
  let at = [hip[0] - .1, hip[1] - .02], angle = p.tail + wag;
  for (let i = 0; i < 5; i++) {
    const to = [at[0] + Math.cos(angle) * .235, at[1] + Math.sin(angle) * .235];
    add(`t${i}`, at, to, [TAIL[i], TAIL[i + 1]]);
    at = to; angle += p.curl * 2 + wag * .5;
  }
  const waist = [mix(hip[0], chest[0], .46), mix(hip[1], chest[1], .46) - .03];
  add('rump', hip, waist, RADII.rump);
  add('chest', waist, chest, RADII.chest);
  add('neck', chest, head, RADII.neck);
  leg('ha', [hip[0], hip[1] + .04], [p.ha[0], p.ha[1] - .04], .43, .41, 1, RADII.upperH, RADII.lowerH, false);
  leg('fa', [chest[0], chest[1] + .06], [p.fa[0], p.fa[1] - .04], .4, .38, -1, RADII.upperF, RADII.lowerF, false);
  return { list, head, face: p.face, ear: p.ear };
}
const headPoint = (b, [x, y]) => { const c = Math.cos(b.face), s = Math.sin(b.face); return [b.head[0] + x * c - y * s, b.head[1] + x * s + y * c]; };
const earShape = (b, ear) => ear.map(([x, y], i) => (i === 1 ? [x - .2 * b.ear, y + .2 * b.ear] : [x, y]));

const COLOURS = ['#7d6bff', '#8f8bff', '#7fa6ff', '#58c8f5', '#43e2d0', '#39f0a6'];
const sprites = new Map();
/** A soft round star, drawn once per colour and reused. */
export function sprite(colour) {
  if (sprites.has(colour)) return sprites.get(colour);
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d'), r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  r.addColorStop(0, '#fff'); r.addColorStop(.07, '#fff'); r.addColorStop(.2, `${colour}d0`); r.addColorStop(.5, `${colour}2c`); r.addColorStop(1, `${colour}00`);
  g.fillStyle = r; g.fillRect(0, 0, 32, 32);
  sprites.set(colour, c);
  return c;
}

function inside(poly, x, y) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) if ((poly[i][1] > y) !== (poly[j][1] > y) && x < (poly[j][0] - poly[i][0]) * (y - poly[i][1]) / (poly[j][1] - poly[i][1]) + poly[i][0]) hit = !hit;
  return hit;
}
/** Which star sits where: on a bone (along, across) or in the head or an ear, with its colour, size and stray. */
function makeStars(count, rand) {
  const { list } = bones(STAND, 0, 0), stars = [];
  const area = list.map(b => (Math.hypot(b.b[0] - b.a[0], b.b[1] - b.a[1]) + .04) * (b.ra + b.rb) * (b.far ? .55 : 1) * (b.name[0] === 't' ? 1.15 : 1));
  const total = area.reduce((a, b) => a + b, 0);
  const push = (star, tone) => stars.push({ ...star, colour: COLOURS[Math.round(clamp(tone + (rand() - .5) * .3) * (COLOURS.length - 1))], size: .5 + rand() ** 6 * 2.1, light: .35 + rand() * .6, phase: rand() * TAU, speed: 12 + rand() * 16, way: rand() * TAU, stray: .25 + rand() ** 2 * 1.35, x: null, y: null });
  const bodyCount = Math.round(count * .78);
  list.forEach((b, i) => {
    const n = Math.max(3, Math.round(bodyCount * area[i] / total));
    const tone = b.name[0] === 't' ? .25 + Number(b.name[1]) * .19 : /[123]$/.test(b.name) ? .12 + Number(b.name[2]) * .26 : b.name === 'neck' ? .1 : .16;
    for (let k = 0; k < n; k++) { const edge = rand() < .42; push({ bone: i, along: rand(), across: edge ? (rand() < .5 ? -1 : 1) * (.86 + rand() * .14) : rand() * 2 - 1, dim: b.far ? .5 : 1 }, tone); }
  });
  for (let n = 0; n < count * .16;) { const x = -.26 + rand() * .74, y = -.27 + rand() * .52; if (inside(HEAD, x, y)) { push({ head: [x, y], dim: 1 }, .1 + Math.max(0, x) * .5); n++; } }
  EARS.forEach((ear, e) => { for (let n = 0; n < count * .03;) { const x = -.28 + rand() * .4, y = -.5 + rand() * .4; if (inside(ear, x, y)) { push({ ear: e, head: [x, y], dim: 1 }, .55); n++; } } });
  return stars;
}

export class Fox {
  constructor({ count = 760, seed = 5, still = false } = {}) {
    const rand = random(seed);
    Object.assign(this, { stars: makeStars(count, rand), still, time: 0, trick: null, u: 0, scatter: 1, strays: 1, joy: 0, hurt: 0, puzzled: 0, sparks: [], rand, turn: 0, up: 0, roof: 2.65 });
  }
  do(trick) { this.trick = trick; this.u = 0; }
  /** How it takes an answer: 1 delighted, -1 told off, 0 did not understand. */
  feel(reward) { if (reward > 0) this.joy = 1; else if (reward < 0) this.hurt = 1; else this.puzzled = 1; }
  get busy() { return Boolean(this.trick); }

  update(dt) {
    dt = Math.min(dt, .05);
    this.time += dt;
    const fade = rate => Math.exp(-dt * rate);
    this.joy *= fade(1.6); this.hurt *= fade(1.5); this.puzzled *= fade(1.4);
    this.strays = mix(this.scatter, this.strays, fade(2.2));
    let pose = STAND, up = 0, turn = 0;
    if (this.trick) {
      this.u += dt / TRICK_TIME[this.trick];
      ({ pose, up, turn } = trickPose(this.trick, Math.min(1, this.u), this.still));
      if (!this.still) this.dust(dt);
      if (this.u >= 1) this.trick = null;
    }
    const sway = this.still ? 0 : 1;
    pose = { ...pose, head: [pose.head[0] - .03 * this.hurt, pose.head[1] + .14 * this.hurt - .03 * this.joy], face: pose.face + .24 * this.hurt - .1 * this.joy + .3 * Math.sin(Math.min(1, this.puzzled) * Math.PI) * sway, ear: clamp(pose.ear + this.hurt * .9), tail: pose.tail + .3 * this.hurt * Math.sign(2 - pose.tail) * -1 };
    const wag = sway * (Math.sin(this.time * 1.7) * .05 + Math.sin(this.time * 15) * .2 * this.joy);
    this.shape = bones(pose, wag, sway * Math.sin(this.time * 2.1) * .012);
    this.eye = pose.eye * (this.time % 4.2 > 4.06 ? .1 : 1);
    this.up = up * clamp((this.roof - 1.95) / .85, .2); this.turn = turn;   // roof: the room above the ground, so a jump stays on the page
    this.follow(dt);
    for (const s of this.sparks) { s.age += dt; s.x += s.vx * dt; s.y += s.vy * dt; s.vy += s.fall * dt; }
    this.sparks = this.sparks.filter(s => s.age < s.life).slice(-160);
  }
  // Facing the other way after half a turn; never thinner than a fox seen from the front.
  flat() { const c = Math.cos(this.turn); return Math.abs(c) < .24 ? .24 * (c < 0 ? -1 : 1) : c; }
  place([x, y]) { return [x * this.flat(), y - this.up]; }
  follow(dt) {
    const stray = .02 + this.strays * .34;
    for (const s of this.stars) {
      let p;
      if (s.head) { const at = s.ear === undefined ? s.head : [s.head[0] - .2 * this.shape.ear * clamp((-.16 - s.head[1]) / .3), s.head[1] + .2 * this.shape.ear * clamp((-.16 - s.head[1]) / .3)]; p = headPoint(this.shape, at); }
      else {
        const b = this.shape.list[s.bone], dx = b.b[0] - b.a[0], dy = b.b[1] - b.a[1], d = Math.hypot(dx, dy) || 1, r = mix(b.ra, b.rb, s.along) * s.across;
        p = [b.a[0] + dx * s.along - dy / d * r, b.a[1] + dy * s.along + dx / d * r];
      }
      const [x, y] = this.place(p), a = s.way + this.time * .22 * (this.still ? 0 : 1);
      const tx = x + Math.cos(a) * stray * s.stray, ty = Math.min(.02, y + Math.sin(a) * stray * s.stray);
      if (s.x === null) { s.x = tx; s.y = ty; } else { const k = this.still ? 1 : 1 - Math.exp(-dt * s.speed * (this.trick === 'spin' ? 2.4 : 1)); s.x += (tx - s.x) * k; s.y += (ty - s.y) * k; }
    }
  }
  spark(x, y, vx, vy, life, colour, size = 1, fall = 0) { this.sparks.push({ x, y, vx, vy, life, colour, size, fall, age: 0 }); }
  dust(dt) {
    const r = this.rand, now = (rate, make) => { let n = rate * dt; while (n > 0 && r() < n) { make(); n--; } };
    if (this.trick === 'howl' && this.u > .2 && this.u < .8 && !(this.rung > this.time - .22)) { this.rung = this.time; const [x, y] = this.place(headPoint(this.shape, [.46, .06])); this.sparks.push({ ring: true, x, y, vx: .12, vy: -.55, fall: 0, life: 1.1, age: 0, colour: '#39f0a6', size: 1 }); }
    if (this.trick === 'sleep' && this.u > .25) now(3, () => { const [x, y] = this.place(headPoint(this.shape, [.1, -.2])); this.spark(x, y, .06 + r() * .1, -.28 - r() * .1, 1.5, '#9db4ff', 1.5); });
    if (this.trick === 'spin' && this.u < .92) now(70, () => { const a = r() * TAU, d = .5 + r() * .8; this.spark(Math.cos(a) * d, -.05 - r() * .4, -Math.sin(a) * .9, -.15 - r() * .3, .7, r() < .5 ? '#43e2d0' : '#8f8bff', .7); });
    if (this.trick === 'jump' && this.up > .1) now(60, () => this.spark((r() - .5) * 1.1, -this.up - .1 - r() * .3, 0, .25, .6, r() < .5 ? '#39f0a6' : '#7fa6ff', .7, 1));
  }

  /** Draws the fox standing at x, y, one unit being scale CSS pixels. */
  draw(ctx, x, y, scale) {
    const b = this.shape;
    if (!b) return;
    ctx.save();
    ctx.translate(x, y); ctx.scale(scale, scale);
    // the ground it stands on: a pool of its own light
    const pool = ctx.createRadialGradient(0, 0, 0, 0, 0, 1.5);
    pool.addColorStop(0, `rgb(57 240 166 / ${.2 - .1 * Math.min(1, this.up)})`); pool.addColorStop(.5, 'rgb(90 110 255 / .07)'); pool.addColorStop(1, 'rgb(90 110 255 / 0)');
    ctx.save(); ctx.scale(1, .13); ctx.fillStyle = pool; ctx.beginPath(); ctx.arc(0, 0, 1.5, 0, TAU); ctx.fill(); ctx.restore();
    ctx.globalCompositeOperation = 'lighter';
    // its body, faint: firmer as the stars settle
    const firm = clamp(1 - this.strays) * .9 + .1;
    ctx.save();
    ctx.translate(0, -this.up); ctx.scale(this.flat(), 1);
    const g = ctx.createLinearGradient(-1.5, -.2, .9, -1.1);
    g.addColorStop(0, `rgb(57 240 166 / ${.3 * firm})`); g.addColorStop(.35, `rgb(58 140 235 / ${.26 * firm})`); g.addColorStop(1, `rgb(118 92 255 / ${.34 * firm})`);
    ctx.fillStyle = g;
    ctx.fill(this.outline(b, bone => !bone.far));
    ctx.globalAlpha = .4; ctx.fill(this.outline(b, bone => bone.far, false)); ctx.globalAlpha = 1;
    ctx.restore();
    this.lines(ctx, firm, scale);
    for (const s of this.stars) {
      const twinkle = this.still ? 1 : .78 + .22 * Math.sin(this.time * 2.4 + s.phase);
      const size = (.028 + .02 * this.joy) * s.size * 1.2;
      ctx.globalAlpha = clamp(s.light * s.dim * twinkle * (.72 + .5 * firm - .35 * this.hurt + .5 * this.joy));
      ctx.drawImage(sprite(this.joy > .35 && s.phase < this.joy * 5 ? '#39f0a6' : s.colour), s.x - size, s.y - size, size * 2, size * 2);
    }
    for (const s of this.sparks) {
      const t = s.age / s.life;
      ctx.globalAlpha = (1 - t) * .9;
      if (s.ring) { ctx.strokeStyle = s.colour; ctx.lineWidth = 1.6 / scale; ctx.beginPath(); ctx.arc(s.x, s.y, .06 + t * .34, -Math.PI * .85, -Math.PI * .15); ctx.stroke(); }
      else { const size = .03 * s.size; ctx.drawImage(sprite(s.colour), s.x - size, s.y - size, size * 2, size * 2); }
    }
    ctx.globalAlpha = 1;
    this.face(ctx, scale);
    ctx.restore();
  }
  outline(b, which, withHead = true) {
    const path = new Path2D();
    for (const o of b.list) {
      if (!which(o)) continue;
      const dx = o.b[0] - o.a[0], dy = o.b[1] - o.a[1], a = Math.atan2(dy, dx);
      path.moveTo(o.a[0] + Math.cos(a + Math.PI / 2) * o.ra, o.a[1] + Math.sin(a + Math.PI / 2) * o.ra);
      path.arc(o.a[0], o.a[1], o.ra, a + Math.PI / 2, a + Math.PI * 1.5);
      path.arc(o.b[0], o.b[1], o.rb, a - Math.PI / 2, a + Math.PI / 2);
      path.closePath();
    }
    if (withHead) for (const shape of [HEAD, ...EARS.map(e => earShape(b, e))]) shape.forEach((p, i) => { const q = headPoint(b, p); if (i) path.lineTo(...q); else path.moveTo(...q); if (i === shape.length - 1) path.closePath(); });
    return path;
  }
  /** The constellation: thin lines between the joints, with a brighter star on each. */
  lines(ctx, firm, scale) {
    const by = Object.fromEntries(this.shape.list.map(o => [o.name, o]));
    const nose = headPoint(this.shape, [.43, .07]), ears = EARS.map(e => headPoint(this.shape, earShape(this.shape, e)[1])), brow = headPoint(this.shape, [-.02, -.2]);
    const runs = [
      [by.t4.b, by.t3.b, by.t2.b, by.t1.b, by.t0.b, by.rump.a, by.rump.b, by.chest.b, this.shape.head, brow, nose],
      [brow, ears[0]], [brow, ears[1]],
      ...['ha', 'fa', 'hb', 'fb'].map(l => [by[`${l}1`].a, by[`${l}1`].b, by[`${l}2`].b]),
    ].map(run => run.map(p => this.place(p)));
    ctx.strokeStyle = `rgb(176 190 255 / ${.1 + .3 * firm})`; ctx.lineWidth = 1 / scale;
    ctx.beginPath();
    for (const run of runs) run.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
    ctx.globalAlpha = .35 + .6 * firm;
    for (const run of runs) for (const [x, y] of run) ctx.drawImage(sprite('#9db4ff'), x - .05, y - .05, .1, .1);
    ctx.globalAlpha = 1;
  }
  face(ctx, scale) {
    const [x, y] = this.place(headPoint(this.shape, [.12, -.02]));
    ctx.globalCompositeOperation = 'source-over';
    if (this.eye < .3) { const [ax, ay] = this.place(headPoint(this.shape, [.06, -.01])), [bx, by] = this.place(headPoint(this.shape, [.18, .02])); const [cx, cy] = this.place(headPoint(this.shape, [.12, .045])); ctx.strokeStyle = '#eef2ff'; ctx.lineWidth = 2 / scale; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.quadraticCurveTo(cx, cy, bx, by); ctx.stroke(); return; }
    // an almond, along the snout, with its own light
    const way = Math.atan2(...[[.2, .02], [.04, -.05]].map(p => this.place(headPoint(this.shape, p))).reduce((far, near) => [far[1] - near[1], far[0] - near[0]]));
    ctx.save(); ctx.translate(x, y); ctx.rotate(way);
    ctx.fillStyle = 'rgb(12 11 25 / .75)'; ctx.beginPath(); ctx.ellipse(0, 0, .058 * Math.abs(this.flat()) + .008, .036 * this.eye, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#d9fff0'; ctx.beginPath(); ctx.ellipse(.006, 0, .034 * Math.abs(this.flat()) + .006, .024 * this.eye, 0, 0, TAU); ctx.fill();
    ctx.restore();
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = .7; ctx.drawImage(sprite('#39f0a6'), x - .08, y - .08, .16, .16); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    const [nx, ny] = this.place(headPoint(this.shape, [.43, .06])); ctx.fillStyle = '#0c0b19'; ctx.beginPath(); ctx.arc(nx, ny, .024, 0, TAU); ctx.fill();
  }
}
