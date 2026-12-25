// The library: a night hall you walk through, drawn with three.js from code alone (no models, no pictures).
// Stone ribs hold no roof, so the galaxy and the aurora show between them. You come in through the doors, to a great open
// book. Behind it stand the bookcases, one for each topic; each entry is a book standing face out on a shelf, under a
// small star. commonplace.js makes one of these and owns everything that is not the picture: the words and the buttons.
import * as T from './vendor/three.js';
import { RING, strikes } from './bell.js';

const W = 5.1;            // from the middle of the hall to its piers, in metres
const BAY = 5.6;          // the length of one bay along the hall
const CASE = 4.5;         // the width of a bookcase
const DEPTH = 0.42;       // how deep a shelf is
const SHELVES = [1.94, 1.1, 2.78]; // each shelf's height, in the order they fill: eye level, under it, over it
const TURN = 0.52;        // how far a case is turned from its wall towards the door
const SPRING = 6.1;       // where the ribs leave the piers
const RISE = 6.4;         // how far they climb from there
const EYE = 1.64;
const BOOK = { w: 0.47, h: 0.66, d: 0.09 };
const PER_ROW = 6;
export const PER_CASE = PER_ROW * SHELVES.length;
const GOLD = '#d9b872';
const LEATHERS = ['#2f1f7d', '#0c4766', '#661c44', '#07513f', '#1f3488', '#4d2577'];
const TAU = Math.PI * 2;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const turn = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
// The same seed always shelves the same books.
const random = seed => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const hash = text => { let h = 2166136261; for (const c of text) h = Math.imul(h ^ c.codePointAt(0), 16777619); return h >>> 0; };

/** Topics into bookcases: a long topic takes more than one. [{ topic, name, colour, entries }], in walking order. */
export function planCases(topics, perCase = PER_CASE) {
  return topics.flatMap((t, i) => {
    const parts = [];
    for (let at = 0; at < Math.max(1, t.entries.length); at += perCase) parts.push({ topic: t.id, name: t.name, colour: LEATHERS[i % LEATHERS.length], entries: t.entries.slice(at, at + perCase) });
    return parts;
  });
}
/** How many books stand on each shelf of a case, in the order of SHELVES: few stand together at eye level, more spread out. */
export function shelfRows(n) {
  if (n <= 3) return [n, 0, 0];
  if (n <= PER_ROW * 2) return [Math.ceil(n / 2), Math.floor(n / 2), 0];
  const first = Math.ceil(n / 3); const second = Math.ceil((n - first) / 2); return [first, second, n - first - second];
}

// ---- Small tools: painting on canvases, and many small shapes merged into one mesh ----
function paint(width, height, draw, { repeat = false, colour = true, anisotropy = 8 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  draw(canvas.getContext('2d'), width, height);
  const texture = new T.CanvasTexture(canvas);
  if (colour) texture.colorSpace = T.SRGBColorSpace;
  if (repeat) texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.anisotropy = anisotropy;
  return texture;
}
const speckle = (g, w, h, rnd, n, colours, size) => { for (let i = 0; i < n; i++) { g.fillStyle = colours[(rnd() * colours.length) | 0]; const s = size * (0.4 + rnd()); g.fillRect(rnd() * w, rnd() * h, s, s); } };

class Batch {
  constructor() { this.position = []; this.normal = []; this.uv = []; this.index = []; }
  add(geometry, matrix) {
    const g = geometry; const at = this.position.length / 3;
    const p = g.attributes.position; const n = g.attributes.normal; const uv = g.attributes.uv;
    const v = new T.Vector3(); const m = matrix || new T.Matrix4();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m); this.position.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).transformDirection(m); this.normal.push(v.x, v.y, v.z);
      this.uv.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) this.index.push(at + g.index.getX(i));
    else for (let i = 0; i < p.count; i++) this.index.push(at + i);
    return this;
  }
  // A box by its middle, with its texture laid at one repeat a metre.
  box(x, y, z, w, h, d, frame = null) {
    const g = new T.BoxGeometry(w, h, d); const uv = g.attributes.uv;
    const size = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let f = 0; f < 6; f++) for (let i = f * 4; i < f * 4 + 4; i++) uv.setXY(i, uv.getX(i) * size[f][0] + x * 0.37 + z * 0.21, uv.getY(i) * size[f][1] + y * 0.53);
    const m = new T.Matrix4().makeTranslation(x, y, z); return this.add(g, frame ? m.premultiply(frame) : m);
  }
  mesh(material) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(this.position), 3));
    g.setAttribute('normal', new T.BufferAttribute(new Float32Array(this.normal), 3));
    g.setAttribute('uv', new T.BufferAttribute(new Float32Array(this.uv), 2));
    g.setIndex(new T.BufferAttribute(new Uint32Array(this.index), 1));
    const mesh = new T.Mesh(g, material); mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
}
// A pointed arch, from its left foot over the top to its right foot: two arcs that meet at the point.
export function archPoints(half, rise, n = 14) {
  const c = (rise * rise - half * half) / (2 * half); const r = half + c; const top = Math.atan2(rise, c);
  const right = Array.from({ length: n + 1 }, (_, i) => { const a = (top * i) / n; return [Math.cos(a) * r - c, Math.sin(a) * r]; });
  return [...right.map(([x, y]) => [-x, y]), ...right.slice(0, -1).reverse()];
}

// ---- Materials' pictures ----
const woodMap = rnd => paint(512, 512, (g, w, h) => {
  g.fillStyle = '#6a4630'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 260; i++) { g.strokeStyle = `rgb(${rnd() < 0.6 ? '34 18 12' : '152 104 70'} / ${0.05 + rnd() * 0.16})`; g.lineWidth = 0.6 + rnd() * 2.4; const x = rnd() * w; const b = 6 + rnd() * 14; g.beginPath(); g.moveTo(x, -4); for (let y = 0; y <= h; y += 32) g.lineTo(x + Math.sin(y / h * TAU + i) * b * 0.4, y); g.stroke(); }
}, { repeat: true });
const stoneMap = rnd => paint(512, 512, (g, w, h) => {
  g.fillStyle = '#8b879c'; g.fillRect(0, 0, w, h);
  for (let row = 0; row < 4; row++) for (let i = -1; i < 3; i++) { const x = i * 256 + (row % 2) * 128; const s = 122 + rnd() * 26; g.fillStyle = `rgb(${s} ${s - 4} ${s + 14})`; g.fillRect(x + 2, row * 128 + 2, 252, 124); }
  speckle(g, w, h, rnd, 9000, ['rgb(40 36 60 / .12)', 'rgb(220 215 240 / .09)', 'rgb(70 62 96 / .12)'], 4);
}, { repeat: true });
const floorMap = rnd => paint(1024, 1024, (g, w, h) => {
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const dark = (i + j) % 2; const s = (dark ? 34 : 74) + rnd() * 12;
    g.fillStyle = `rgb(${s} ${s} ${s + (dark ? 18 : 20)})`; g.fillRect(i * 256, j * 256, 256, 256);
    for (let k = 0; k < 9; k++) { g.strokeStyle = `rgb(${dark ? '150 150 205' : '24 22 48'} / ${0.05 + rnd() * 0.12})`; g.lineWidth = 0.6 + rnd() * 2; g.beginPath(); let x = i * 256 + rnd() * 256; let y = j * 256 + rnd() * 256; g.moveTo(x, y); for (let q = 0; q < 6; q++) { x = clamp(x + (rnd() - 0.4) * 90, i * 256, i * 256 + 256); y = clamp(y + (rnd() - 0.4) * 90, j * 256, j * 256 + 256); g.lineTo(x, y); } g.stroke(); }
    g.strokeStyle = 'rgb(8 7 18 / .9)'; g.lineWidth = 3; g.strokeRect(i * 256, j * 256, 256, 256);
  }
}, { repeat: true });
const runnerMap = () => paint(256, 512, (g, w, h) => {
  g.fillStyle = '#1d1748'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#b08d4e'; for (const x of [14, 26, w - 18, w - 30]) g.fillRect(x, 0, x === 14 || x === w - 18 ? 4 : 2, h);
  g.strokeStyle = '#7d6bc4'; g.lineWidth = 2;
  for (let y = 64; y < h; y += 128) { g.beginPath(); for (let i = 0; i <= 16; i++) { const a = (i / 16) * TAU; const r = i % 2 ? 11 : i % 4 ? 26 : 42; g.lineTo(w / 2 + Math.sin(a) * r, y - Math.cos(a) * r); } g.stroke(); }
}, { repeat: true });
const glowMap = () => paint(128, 128, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, 'rgb(255 255 255 / 1)'); r.addColorStop(0.12, 'rgb(255 255 255 / .75)'); r.addColorStop(0.35, 'rgb(255 255 255 / .16)'); r.addColorStop(1, 'rgb(255 255 255 / 0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); });

const SERIF = 'Palatino, "Palatino Linotype", "Book Antiqua", Georgia, serif';
const star = (g, x, y, r, points = 4) => { g.beginPath(); for (let i = 0; i < points * 2; i++) { const a = (i / (points * 2)) * TAU; const k = i % 2 ? r * 0.26 : r; g.lineTo(x + Math.sin(a) * k, y - Math.cos(a) * k); } g.closePath(); g.fill(); };
// Every book and every banner has a constellation of its own, drawn from its name.
function constellation(g, name, x, y, size, line = 2) {
  const rnd = random(hash(name)); const n = 5 + ((rnd() * 3) | 0);
  const at = Array.from({ length: n }, (_, i) => [x + ((i / (n - 1)) - 0.5) * size * 1.7, y + (rnd() - 0.5) * size]);
  g.lineWidth = line; g.globalAlpha *= 0.6; g.beginPath(); at.forEach(([a, b]) => g.lineTo(a, b)); if (rnd() < 0.6) { g.moveTo(...at[1]); g.lineTo(...at[3]); } g.stroke(); g.globalAlpha /= 0.6;
  at.forEach(([a, b], i) => star(g, a, b, size * (i === (n >> 1) ? 0.2 : 0.09 + rnd() * 0.05)));
}
function lines(g, text, width) {
  const out = []; let line = '';
  for (const word of text.split(' ')) { const next = line ? `${line} ${word}` : word; if (line && g.measureText(next).width > width) { out.push(line); line = word; } else line = next; }
  return [...out, line];
}
const coverMap = (entry, colour) => paint(512, 720, (g, w, h) => {
  const rnd = random(hash(entry.id));
  g.fillStyle = colour; g.fillRect(0, 0, w, h);
  speckle(g, w, h, rnd, 5200, ['rgb(0 0 0 / .14)', 'rgb(255 255 255 / .05)', 'rgb(0 0 0 / .09)'], 6);
  const edge = g.createRadialGradient(w / 2, h / 2, h * 0.2, w / 2, h / 2, h * 0.68); edge.addColorStop(0, 'rgb(255 255 255 / .09)'); edge.addColorStop(1, 'rgb(0 0 0 / .5)'); g.fillStyle = edge; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgb(0 0 0 / .3)'; g.fillRect(0, 0, 34, h); // the hinge
  g.strokeStyle = g.fillStyle = GOLD; g.lineWidth = 5; g.strokeRect(58, 28, w - 86, h - 56); g.lineWidth = 1.5; g.strokeRect(70, 40, w - 110, h - 80);
  for (const [x, y] of [[58, 28], [w - 28, 28], [58, h - 28], [w - 28, h - 28]]) { g.fillStyle = colour; g.beginPath(); g.arc(x, y, 26, 0, TAU); g.fill(); g.fillStyle = GOLD; star(g, x, y, 20, 4); }
  const mid = (58 + w - 28) / 2;
  constellation(g, entry.id, mid, 158, 140, 2.5);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  let size = 64; let rows;
  do { g.font = `600 ${size}px ${SERIF}`; rows = lines(g, entry.title, w - 160); size -= 3; } while (size > 30 && (rows.length > 4 || rows.some(r => g.measureText(r).width > w - 150)));
  const lead = size * 1.16; rows.forEach((r, i) => g.fillText(r, mid, 392 + (i - (rows.length - 1) / 2) * lead));
  g.fillRect(mid - 46, 542, 92, 2); g.font = `italic 34px ${SERIF}`; lines(g, entry.person || 'Richard Zhu', w - 150).forEach((r, i) => g.fillText(r, mid, 588 + i * 40));
});
// ---- The sky: painted once into a cube (the galaxy, the far peaks), with stars and the aurora drawn live over it ----
const NOISE = `
float hash(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
float noise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float v=0.,a=.5;for(int i=0;i<6;i++){v+=a*noise(p);p=p*2.03+7.1;a*=.5;}return v;}`;
// The Milky Way runs down the length of the hall, leaning, so the ribs cut across it.
const BAND = new T.Vector3(0.86, 0.46, 0.2).normalize();
const skyMaterial = () => new T.ShaderMaterial({
  side: T.BackSide, depthWrite: false, uniforms: { band: { value: BAND } },
  vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `varying vec3 d;uniform vec3 band;${NOISE}
void main(){vec3 n=normalize(d);float up=clamp(n.y,0.,1.);
vec3 c=mix(vec3(.036,.034,.12),vec3(.009,.009,.036),pow(up,.55));
float q=dot(n,band);float warp=fbm(n*2.4)-.5;float b=q+warp*.26;
float wide=exp(-b*b*12.),core=exp(-b*b*58.);
float cloud=fbm(n*5.+warp*2.);float dust=smoothstep(.44,.7,fbm(n*7.5+vec3(3.1)+warp*3.))*exp(-b*b*70.);
c+=vec3(.045,.028,.17)*wide*smoothstep(.3,.75,cloud);
c+=vec3(.40,.30,.62)*core*pow(smoothstep(.3,.78,cloud),1.7);
c+=vec3(.50,.16,.36)*core*pow(smoothstep(.5,.8,fbm(n*9.+11.)),2.)*.8;
c+=vec3(.03,.17,.21)*wide*smoothstep(.52,.8,fbm(n*3.6+21.));
c*=1.-dust*.88;
float grain=pow(noise(n*420.),16.)*(.12+core*2.2);c+=vec3(.75,.78,1.)*grain*.4*step(0.,n.y);
c+=vec3(.02,.16,.13)*exp(-max(n.y,0.)*7.)*(.5+.5*noise(n*3.));
float a=atan(n.x,-n.z);vec3 ring=vec3(cos(a),sin(a),0.);
float far=.10+.10*fbm(ring*3.2+2.)+.035*fbm(ring*16.);float near=.045+.075*fbm(ring*4.7+9.)+.02*fbm(ring*30.);
float snow=smoothstep(.5,.62,mix(fbm(vec3(a*9.,n.y*22.,1.)),fbm(vec3((a-6.28318)*9.,n.y*22.,1.)),smoothstep(2.2,3.14159,a)))*smoothstep(.07,.16,n.y);
c=mix(c,vec3(.018,.024,.062)+vec3(.06,.10,.15)*snow*.7,smoothstep(.003,-.003,n.y-far));
c=mix(c,vec3(.006,.008,.022),smoothstep(.003,-.003,n.y-near));
gl_FragColor=vec4(c,1.);}`,
});
const auroraMaterial = time => new T.ShaderMaterial({
  transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: { time, shift: { value: 0 }, power: { value: 1 } },
  vertexShader: 'varying vec2 u;uniform float time,shift;void main(){u=uv;vec3 p=position;p.z+=sin(p.x*.05+time*.05+shift)*9.+sin(p.x*.13-time*.04+shift*2.)*3.4;p.y+=sin(p.x*.04+time*.03+shift)*4.;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}',
  fragmentShader: `varying vec2 u;uniform float time,shift,power;${NOISE}
void main(){float x=u.x*26.+shift*9.;float ray=pow(noise(vec3(x*2.2,time*.05,shift)),1.6)*.75+.25*noise(vec3(x*9.,time*.12,shift+4.));
float foot=.05+.09*noise(vec3(x*.6,time*.04,2.+shift));float h=(u.y-foot)/(1.-foot);
float body=smoothstep(0.,.05,h)*exp(-h*(3.1-1.5*ray));float ends=smoothstep(0.,.2,u.x)*smoothstep(1.,.8,u.x);
vec3 c=mix(vec3(.10,.95,.60),vec3(.12,.62,.78),smoothstep(.06,.36,h));c=mix(c,vec3(.42,.20,.95),smoothstep(.28,.8,h));
gl_FragColor=vec4(c*body*ray*ends*power,1.);}`,
});
// Points with their own size, colour and twinkle: the stars, the candle flames and the star over each kept book.
const pointMaterial = (map, time, { fade = 0, fog = true, lit = { value: -1e4 } } = {}) => new T.ShaderMaterial({
  transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { map: { value: map }, time, scale: { value: 800 }, fade: { value: fade }, lit },
  vertexShader: `attribute float size,phase;attribute vec3 tint;varying vec3 c;uniform float time,scale,fade,lit;void main(){vec4 v=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*v;
float w=.92+.08*sin(time*(2.+phase*3.)+phase*40.)*sin(time*(1.1+phase)+phase*9.);c=tint*mix(1.,w,1.-fade)*smoothstep(lit,lit+1.4,position.z);gl_PointSize=${fog ? 'size*scale/max(.4,-v.z)' : 'size*scale/800.'};}`,
  fragmentShader: 'uniform sampler2D map;varying vec3 c;void main(){gl_FragColor=vec4(c*texture2D(map,gl_PointCoord).a,1.);}',
});
function points(list, material) {
  const g = new T.BufferGeometry(); const take = (key, n) => new T.BufferAttribute(new Float32Array(list.flatMap(p => p[key])), n);
  g.setAttribute('position', take('at', 3)); g.setAttribute('tint', take('tint', 3)); g.setAttribute('size', take('size', 1)); g.setAttribute('phase', take('phase', 1));
  const mesh = new T.Points(g, material); mesh.frustumCulled = false; return mesh;
}

// ---- The great book's two open pages, as you see them from across the room. The words are the page's own (commonplace.js). ----
const INK = '#2a2140'; const WAX = '#8c2f3c';
const leafMap = (side, draw) => paint(1024, 1236, (g, w, h) => {
  g.fillStyle = '#e8dcbf'; g.fillRect(0, 0, w, h); speckle(g, w, h, random(side + 5), 2600, ['rgb(120 88 40 / .05)', 'rgb(255 250 230 / .10)'], 9);
  const gutter = g.createLinearGradient(side > 0 ? 0 : w, 0, side > 0 ? 300 : w - 300, 0); gutter.addColorStop(0, 'rgb(70 44 20 / .62)'); gutter.addColorStop(1, 'rgb(70 44 20 / 0)'); g.fillStyle = gutter; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#a98644'; g.lineWidth = 4; g.strokeRect(side > 0 ? 110 : 62, 62, w - 172, h - 124); g.lineWidth = 1.5; g.strokeRect(side > 0 ? 124 : 76, 76, w - 200, h - 152);
  g.textAlign = 'center'; g.textBaseline = 'middle'; draw(g, side > 0 ? w / 2 + 24 : w / 2 - 24, w - 290);
}, { anisotropy: 16 });
const block = (g, text, x, y, width, size, lead = 1.3, style = '') => { g.font = `${style} ${size}px ${SERIF}`; for (const row of lines(g, text, width)) { g.fillText(row, x, y); y += size * lead; } return y; };

// ---- Coloured glass for the front windows ----
const GLASS = ['#2b2a9c', '#5a2fb4', '#12818a', '#1f4fc0', '#7b3aa8', '#0f6d78'];
const roseMap = () => paint(1024, 1024, (g, w) => {
  const c = w / 2; g.fillStyle = '#0b0920'; g.fillRect(0, 0, w, w); g.translate(c, c); g.strokeStyle = '#0b0920';
  for (const [n, r0, r1, off] of [[24, 372, 506, 0], [12, 214, 372, 1], [12, 96, 214, 2]]) for (let i = 0; i < n; i++) { const a = (i / n) * TAU; const b = ((i + 1) / n) * TAU; g.fillStyle = i % 3 === 2 && off !== 1 ? '#d9a24a' : GLASS[(i + off * 2) % GLASS.length]; g.beginPath(); g.arc(0, 0, r1, a, b); g.arc(0, 0, r0, b, a, true); g.closePath(); g.fill(); g.lineWidth = 11; g.stroke(); }
  for (let i = 0; i < 12; i++) { g.save(); g.rotate((i / 12 + 1 / 24) * TAU); g.fillStyle = i % 2 ? '#74d6cf' : '#a99bff'; g.beginPath(); g.ellipse(0, -300, 34, 62, 0, 0, TAU); g.fill(); g.lineWidth = 9; g.stroke(); g.restore(); }
  g.fillStyle = '#f3c873'; star(g, 0, 0, 104, 8); g.setTransform(1, 0, 0, 1, 0, 0);
});
const lancetMap = () => paint(256, 1024, (g, w, h) => { g.fillStyle = '#0b0920'; g.fillRect(0, 0, w, h); for (let y = 0; y < 17; y++) for (let x = 0; x < 5; x++) { g.fillStyle = (x + y * 3) % 7 === 0 ? '#d9a24a' : GLASS[(x * 2 + y * 5) % GLASS.length]; g.save(); g.translate(x * 64 + (y % 2) * 32 - 16, y * 62); g.rotate(Math.PI / 4); g.fillRect(-20, -20, 40, 40); g.restore(); } });

/**
 * topics: [{ id, name, entries: [{ id, title, person }] }]. words: { title, about, ways: [[head, text]], hint }, for the
 * great book's open pages. host: the element the canvas goes into. still: no motion of its own (reduced motion).
 * lite: a phone, or a machine that asked for less.
 * words.call: what the pointer says over the telephone box outside.
 * on: { bell({ near, pan, within }), nearer({ near, pan, within }), hush(), phone(), hungUp(), hover(text | null, point), open(entry), opened(entry), closed(), book(), walk(topicId | null), arrived() }.
 */
export function createLibrary({ host, topics, words, still = false, lite = false, on = {} }) {
  const cases = planCases(topics);
  // One bay of shelves for each pair of cases, and one more left open, with the globe and the great window.
  const bayCount = Math.max(2, Math.ceil(cases.length / 2) + 1);
  const LENGTH = bayCount * BAY; const BACK = -LENGTH; const FRONT = 6.4;
  const rnd = random(1609);
  const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  const canvas = renderer.domElement; canvas.className = 'cp-canvas'; host.append(canvas);
  const scene = new T.Scene(); scene.fog = new T.FogExp2('#0d0b22', 0.016);
  const camera = new T.PerspectiveCamera(60, 1, 0.05, 400); camera.rotation.order = 'YXZ';
  const time = { value: 0 };
  // How far the candles have been lit: everything nearer the door than this is alight.
  const lit = { value: BACK - 4 }; const alight = z => smooth(lit.value, lit.value + 2, z);

  // Sky.
  const cube = new T.WebGLCubeRenderTarget(lite ? 512 : 1024, { type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter });
  const skyScene = new T.Scene(); const dome = new T.Mesh(new T.SphereGeometry(50, 48, 32), skyMaterial()); skyScene.add(dome);
  const tone = renderer.toneMapping; renderer.toneMapping = 0;
  new T.CubeCamera(0.1, 100, cube).update(renderer, skyScene); renderer.toneMapping = tone;
  const pmrem = new T.PMREMGenerator(renderer); scene.environment = pmrem.fromCubemap(cube.texture).texture; scene.environmentIntensity = 1.4; pmrem.dispose();
  scene.background = cube.texture; scene.backgroundIntensity = 1;
  dome.geometry.dispose(); dome.material.dispose();
  const glow = glowMap();
  const starList = Array.from({ length: lite ? 1400 : 3200 }, () => {
    let v; do { v = new T.Vector3(rnd() * 2 - 1, rnd() * 0.98 + 0.02, rnd() * 2 - 1); } while (v.length() > 1 || v.length() < 0.1 || (Math.abs(v.clone().normalize().dot(BAND)) > 0.22 && rnd() < 0.55) || v.y / v.length() < 0.2); v.normalize(); // none in front of the peaks
    const big = rnd() ** 9; const hue = rnd(); const k = 0.35 + rnd() * 0.5 + big * 1.6;
    return { at: v.multiplyScalar(180).toArray(), size: [3 + rnd() * 3.4 + big * 15], phase: [rnd()], tint: (hue < 0.6 ? [0.86, 0.9, 1] : hue < 0.82 ? [1, 0.88, 0.76] : [0.62, 0.78, 1]).map(c => c * k) };
  });
  const starMaterial = pointMaterial(glow, time, { fog: false }); const stars = points(starList, starMaterial); scene.add(stars);
  const curtains = [[0, 27, -118, 0, 210, 46, 0, 0.95], [-74, 40, -52, 1.05, 170, 50, 2.3, 0.5], [70, 46, -66, -0.95, 150, 44, 5.1, 0.42]].map(([x, y, z, ry, w, h, shift, power]) => {
    const m = auroraMaterial(time); m.uniforms.shift.value = shift; m.uniforms.power.value = power;
    const mesh = new T.Mesh(new T.PlaneGeometry(w, h, 90, 1), m); mesh.position.set(x, y, z); mesh.rotation.y = ry; mesh.frustumCulled = false; mesh.renderOrder = 1; scene.add(mesh); return mesh;
  });

  // Materials.
  const wood = new T.MeshStandardMaterial({ map: woodMap(rnd), color: '#9d8370', roughness: 0.55 });
  const stone = new T.MeshStandardMaterial({ map: stoneMap(rnd), color: '#7d7896', roughness: 0.86 });
  const brass = new T.MeshStandardMaterial({ color: '#b98f4b', roughness: 0.32, metalness: 0.9 });
  const wax = new T.MeshStandardMaterial({ color: '#efe2c6', emissive: '#ff9f4a', emissiveIntensity: 0.16, roughness: 0.6 });
  const timber = new Batch(); const masonry = new Batch(); const metal = new Batch(); const candles = []; const flames = [];
  const flame = (x, y, z, s = 1) => { flames.push({ at: [x, y, z], size: [0.15 * s], phase: [rnd()], tint: [1.5, 0.98, 0.5] }, { at: [x, y, z], size: [1.0 * s], phase: [rnd()], tint: [0.2, 0.095, 0.035] }); };
  const candle = (x, y, z, h, s = 1) => { candles.push([x, y, z, h]); flame(x, y + h + 0.055, z, s); };
  const gilt = (text, size) => new T.MeshStandardMaterial({ color: GOLD, transparent: true, metalness: 0.5, roughness: 0.4, emissive: '#d9a24a', emissiveIntensity: 0.4, alphaMap: paint(1024, 200, (g, w, h) => { g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.letterSpacing = '14px'; do { g.font = `600 ${size}px ${SERIF}`; size -= 4; } while (g.measureText(text).width > w - 20); g.fillText(text, w / 2, h / 2); }) });
  const move = (x, y, z) => new T.Matrix4().makeTranslation(x, y, z);

  // Stone: the walls, bay by bay, the piers, the ribs. Every bay has a window: over the shelves, or down to a bench where there are none yet.
  const zOf = i => -i * BAY; // the pier in front of bay i
  const opening = (half, foot, spring, rise) => { const p = new T.Path(); p.moveTo(-half, foot); p.lineTo(half, foot); p.lineTo(half, spring); archPoints(half, rise).reverse().forEach(([x, y]) => p.lineTo(x, spring + y)); p.closePath(); return p; };
  const shaft = (x, z, r, y0, y1) => { const g = new T.CylinderGeometry(r, r, y1 - y0, 10, 1, true); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * r * 6, uv.getY(i) * (y1 - y0)); masonry.add(g, move(x, (y0 + y1) / 2, z)); };
  const ring = (x, z, r, y, h) => masonry.add(new T.CylinderGeometry(r, r * 0.86, h, 12), move(x, y, z));
  const tube = (list, r, to = masonry) => to.add(new T.TubeGeometry(new T.CatmullRomCurve3(list.map(p => new T.Vector3(...p))), list.length * 2, r, 7));
  const half = W - 0.12;
  for (const s of [-1, 1]) {
    masonry.box(s * (W + 0.42), 8.86, (FRONT + BACK) / 2, 1.0, 0.24, FRONT - BACK + 1); masonry.box(s * (W + 0.36), 8.62, (FRONT + BACK) / 2, 0.8, 0.24, FRONT - BACK + 1);
    masonry.box(s * (W + 0.1), 4.3, FRONT / 2, 0.9, 8.6, FRONT);
    for (let i = 0; i < bayCount; i++) {
      const shelved = i * 2 + (s < 0 ? 0 : 1) < cases.length; const mid = zOf(i) - BAY / 2; const foot = shelved ? 4.9 : 1.5; const x = s * (W + 0.5);
      const wall = new T.Shape(); wall.moveTo(-BAY / 2, 0); wall.lineTo(BAY / 2, 0); wall.lineTo(BAY / 2, 8.8); wall.lineTo(-BAY / 2, 8.8); wall.closePath(); wall.holes.push(opening(1.5, foot, 6.3, 2.1));
      masonry.add(new T.ExtrudeGeometry(wall, { depth: 0.6, bevelEnabled: false }), new T.Matrix4().makeRotationY(Math.PI / 2).setPosition(x - 0.3, 0, mid));
      masonry.box(x, (foot + 6.3) / 2, mid, 0.16, 6.3 - foot, 0.11); masonry.box(x - s * 0.2, foot - 0.06, mid, 0.72, 0.12, 3.3);
      for (const a of [-0.75, 0.75]) tube(archPoints(0.73, 1.1, 8).map(([p, y]) => [x, 6.3 + y, mid + a + p]), 0.055);
      masonry.add(new T.TorusGeometry(0.3, 0.05, 8, 28), new T.Matrix4().makeRotationY(Math.PI / 2).setPosition(x, 7.55, mid));
      if (!shelved) { masonry.box(s * (W - 0.1), 0.24, mid, 0.62, 0.48, 3.6); masonry.box(s * (W - 0.14), 0.52, mid, 0.74, 0.08, 3.8); }
    }
  }
  for (let i = 0; i <= bayCount; i++) {
    const z = zOf(i);
    for (const s of [-1, 1]) {
      masonry.box(s * (W + 0.16), 4.4, z, 0.92, 8.8, 0.78); masonry.box(s * (W + 0.1), 0.2, z, 1.16, 0.4, 1.02); masonry.box(s * (W + 0.12), 0.45, z, 1.04, 0.1, 0.9);
      shaft(s * (W - 0.34), z, 0.15, 0.4, SPRING); shaft(s * (W - 0.26), z - 0.26, 0.09, 0.4, SPRING); shaft(s * (W - 0.26), z + 0.26, 0.09, 0.4, SPRING);
      for (const y of [0.52, 4.1, SPRING]) { ring(s * (W - 0.34), z, 0.24, y, 0.14); ring(s * (W - 0.26), z - 0.26, 0.15, y, 0.12); ring(s * (W - 0.26), z + 0.26, 0.15, y, 0.12); }
      // A sconce on each pier.
      metal.box(s * (W - 0.6), 2.62, z, 0.3, 0.03, 0.03); metal.add(new T.CylinderGeometry(0.085, 0.045, 0.05, 12), move(s * (W - 0.74), 2.65, z)); candle(s * (W - 0.74), 2.68, z, 0.19, 1.25);
    }
    const arch = archPoints(half, RISE);
    tube(arch.map(([x, y]) => [x, SPRING + y, z]), 0.17); tube(arch.map(([x, y]) => [x * 0.975, SPRING + y * 0.975, z]), 0.085);
    if (i < bayCount) {
      // The crossing ribs from pier to pier, and the ridge that joins the points.
      for (const s of [-1, 1]) tube(arch.map(([x, y]) => [x * s, SPRING + y, z - BAY * (0.5 + x / (2 * half))]), 0.095);
      tube(Array.from({ length: 5 }, (_, k) => [0, SPRING + RISE, z - (BAY * k) / 4]), 0.085);
      metal.add(new T.SphereGeometry(0.19, 14, 10), move(0, SPRING + RISE - 0.12, z - BAY / 2));
    }
    metal.add(new T.SphereGeometry(0.15, 14, 10), move(0, SPRING + RISE - 0.2, z));
  }
  // The two ends of the hall: a tall window onto the peaks, and the front you come in by.
  const gable = (width, height, rise) => { const g = new T.Shape(); g.moveTo(-width, 0); g.lineTo(width, 0); g.lineTo(width, height); archPoints(width, rise).reverse().forEach(([x, y]) => g.lineTo(x, height + y)); g.closePath(); return g; };
  const wall = gable(W + 1, 9, 5.4); wall.holes.push(opening(2.9, 1.7, 5.6, 4.6));
  masonry.add(new T.ExtrudeGeometry(wall, { depth: 0.7, bevelEnabled: false }), move(0, 0, BACK - 0.75));
  const wz = BACK - 0.35; const bar = list => tube(list.map(([x, y]) => [x, y, wz]), 0.06);
  for (const x of [-0.97, 0.97]) masonry.box(x, 4.15, wz, 0.13, 4.9, 0.2);
  for (const x of [-1.935, 0, 1.935]) bar(archPoints(0.9, 1.35, 8).map(([a, y]) => [x + a, 5.5 + y]));
  bar(archPoints(2.9, 4.6).map(([x, y]) => [x, 5.6 + y]));
  for (const [x, y, r] of [[0, 8.35, 0.86], [-1.12, 7.1, 0.42], [1.12, 7.1, 0.42]]) { masonry.add(new T.TorusGeometry(r, 0.055, 8, 40), move(x, y, wz)); for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU; if (r > 0.5) masonry.add(new T.TorusGeometry(r * 0.3, 0.032, 6, 18), move(x + Math.cos(a) * r * 0.66, y + Math.sin(a) * r * 0.66, wz)); } }
  masonry.box(0, 1.66, BACK + 0.08, 6.4, 0.16, 0.6);

  // The front: a doorway, a rose of coloured glass over it, a lancet each side, and two buttresses.
  const DOOR = { half: 1.7, spring: 3.1, rise: 2.3 }; const fz = FRONT + 0.05;
  const face = gable(W + 1.3, 9, 6.2); face.holes.push(opening(DOOR.half, 0, DOOR.spring, DOOR.rise)); const eye = new T.Path(); eye.absarc(0, 8.55, 1.45, 0, TAU, true); face.holes.push(eye);
  const lancet = x => { const p = new T.Path(); const pts = [[-0.45, 2.3], [0.45, 2.3], [0.45, 4.6], ...archPoints(0.45, 1.05, 8).reverse().map(([a, y]) => [a, 4.6 + y])]; pts.forEach(([a, y], i) => (i ? p.lineTo(x + a, y) : p.moveTo(x + a, y))); p.closePath(); return p; };
  for (const x of [-3.7, 3.7]) face.holes.push(lancet(x));
  masonry.add(new T.ExtrudeGeometry(face, { depth: 0.7, bevelEnabled: false, curveSegments: 40 }), move(0, 0, fz));
  for (const [grow, z, r] of [[0.08, 0.74, 0.12], [0.3, 0.76, 0.1], [0.5, 0.72, 0.07]]) { const h = DOOR.half + grow; const a = archPoints(h, DOOR.rise + grow); tube([[-h, 0, fz + z], [-h, 1.6, fz + z], ...a.map(([x, y]) => [x, DOOR.spring + y, fz + z]), [h, 1.6, fz + z], [h, 0, fz + z]], r); }
  for (const r of [1.5, 1.68]) masonry.add(new T.TorusGeometry(r, 0.085, 10, 56), move(0, 8.55, fz + 0.72));
  for (const x of [-3.7, 3.7]) tube([[x - 0.52, 2.3, fz + 0.72], [x - 0.52, 3.5, fz + 0.72], ...archPoints(0.52, 1.15, 8).map(([a, y]) => [x + a, 4.6 + y, fz + 0.72]), [x + 0.52, 3.5, fz + 0.72], [x + 0.52, 2.3, fz + 0.72]], 0.07);
  for (const s of [-1, 1]) { masonry.box(s * 5.75, 3.6, fz + 1.1, 0.95, 7.2, 0.9); masonry.box(s * 5.75, 0.4, fz + 1.2, 1.25, 0.8, 1.2); masonry.box(s * 5.75, 7.3, fz + 1.05, 1.1, 0.2, 1.1); masonry.add(new T.ConeGeometry(0.62, 3.2, 4), new T.Matrix4().makeRotationY(Math.PI / 4).setPosition(s * 5.75, 9, fz + 1.05)); metal.add(new T.SphereGeometry(0.12, 12, 8), move(s * 5.75, 10.65, fz + 1.05)); }
  metal.add(new T.SphereGeometry(0.22, 14, 10), move(0, 15.35, fz + 0.35));
  const pane = (geometry, map, x, y) => { const m = new T.MeshStandardMaterial({ color: '#000000', emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 1, roughness: 0.4, side: T.DoubleSide }); const mesh = new T.Mesh(geometry, m); mesh.position.set(x, y, fz + 0.3); scene.add(mesh); return m; };
  const glass = [pane(new T.CircleGeometry(1.46, 48), roseMap(), 0, 8.55)]; const lancets = lancetMap(); for (const x of [-3.7, 3.7]) glass.push(pane(new T.PlaneGeometry(0.94, 3.5), lancets, x, 4.0));
  // Its name, in gold over the doorway.
  const sign = new T.Mesh(new T.PlaneGeometry(4.3, 0.84), gilt(words.title, 118)); sign.position.set(0, 6.42, fz + 0.72); scene.add(sign);
  // The doors, each on its hinge, with half of a brass star.
  const plank = new Batch(); const strap = new Batch(); const doorEdge = archPoints(DOOR.half, DOOR.rise).filter(([x]) => x >= -1e-6);
  const leaf = new T.Shape(); leaf.moveTo(0.012, 0.03); leaf.lineTo(DOOR.half, 0.03); [...doorEdge].reverse().forEach(([x, y]) => leaf.lineTo(Math.max(0.012, x), DOOR.spring + y)); leaf.closePath();
  plank.add(new T.ExtrudeGeometry(leaf, { depth: 0.14, bevelEnabled: false }));
  for (const y of [0.55, 1.75, 2.95]) { strap.box(0.92, y, 0.15, 1.52, 0.1, 0.035); for (let k = 0; k < 6; k++) strap.add(new T.SphereGeometry(0.035, 8, 6), move(0.3 + k * 0.25, y, 0.175)); }
  for (let k = 1; k < 6; k++) strap.box(k * 0.285, 1.9, 0.142, 0.012, 3.7, 0.008);
  const emblem = new T.Shape(); emblem.moveTo(0.012, 0.62); for (let i = 1; i < 8; i++) { const a = (i / 8) * Math.PI; const r = i % 2 ? 0.2 : i === 4 ? 0.62 : 0.36; emblem.lineTo(Math.sin(a) * r, Math.cos(a) * r); } emblem.lineTo(0.012, -0.62); emblem.closePath();
  strap.add(new T.ExtrudeGeometry(emblem, { depth: 0.05, bevelEnabled: false }), move(0, 2.35, 0.15)); strap.add(new T.TorusGeometry(0.13, 0.022, 8, 24), move(0.2, 1.25, 0.18));
  const doors = [-1, 1].map(s => { const hinge = new T.Group(); hinge.position.set(s * DOOR.half, 0, fz + 0.28); for (const [batch, material] of [[plank, wood], [strap, brass]]) { const mesh = batch.mesh(s < 0 ? material.clone() : material); mesh.castShadow = false; mesh.scale.x = s; mesh.position.x = -s * DOOR.half; if (s < 0) mesh.material.side = T.DoubleSide; hinge.add(mesh); } scene.add(hinge); return { hinge, s }; });
  const swing = open => { for (const { hinge, s } of doors) hinge.rotation.y = -s * open * 1.95; };

  // Outside: a path with lanterns, and pines.
  const ground = new T.Mesh(new T.PlaneGeometry(200, 200), new T.MeshStandardMaterial({ color: '#343a66', roughness: 1 })); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.03; ground.receiveShadow = true; scene.add(ground);
  for (const z of [3, 6.6, 10.2]) for (const s of [-1, 1]) { const at = FRONT + z; const x = s * 2.5; masonry.box(x, 0.16, at, 0.44, 0.32, 0.44); metal.add(new T.CylinderGeometry(0.028, 0.045, 1.7, 8), move(x, 1.1, at)); metal.add(new T.CylinderGeometry(0.15, 0.1, 0.04, 6), move(x, 1.95, at)); metal.add(new T.ConeGeometry(0.2, 0.18, 6), move(x, 2.42, at)); for (let k = 0; k < 6; k++) metal.add(new T.CylinderGeometry(0.008, 0.008, 0.4, 4), move(x + Math.cos(k * TAU / 6) * 0.13, 2.15, at + Math.sin(k * TAU / 6) * 0.13)); candle(x, 1.97, at, 0.13, 1.3); }
  // The telephone box beside the path: indigo enamel and brass, open at the front, lit from inside.
  const BOX = { x: 4.75, z: FRONT + 5.3, yaw: -0.52 }; const boxFrame = new T.Matrix4().makeRotationY(BOX.yaw).setPosition(BOX.x, 0, BOX.z); const boxOut = new T.Vector3(Math.sin(BOX.yaw), 0, Math.cos(BOX.yaw));
  const enamel = new Batch(); const panes = new Batch(); const black = new Batch(); const inBox = m => boxFrame.clone().multiply(m); const post = (x, y, z, w, h, d) => enamel.box(x, y, z, w, h, d, boxFrame);
  masonry.box(0, 0.05, 0, 1.5, 0.12, 1.5, boxFrame); post(0, 0.16, 0, 1.2, 0.12, 1.2); post(0, 2.42, 0, 1.2, 0.12, 1.2); post(0, 2.6, 0, 1.12, 0.26, 1.12); post(0, 2.76, 0, 1.24, 0.07, 1.24);
  for (const x of [-0.53, 0.53]) for (const z of [-0.53, 0.53]) { post(x, 1.29, z, 0.12, 2.14, 0.12); metal.add(new T.SphereGeometry(0.045, 10, 8), inBox(move(x, 2.84, z))); }
  for (const x of [-0.53, 0.53]) { for (const y of [0.62, 1.03, 1.44, 1.85]) post(x, y, 0, 0.035, 0.03, 0.95); for (const z of [-0.16, 0.16]) post(x, 1.29, z, 0.035, 2.14, 0.03); post(x, 0.33, 0, 0.06, 0.26, 0.95); panes.add(new T.PlaneGeometry(0.95, 1.9), inBox(new T.Matrix4().makeRotationY(Math.PI / 2).setPosition(x, 1.41, 0))); }
  post(0, 1.29, -0.54, 0.95, 2.14, 0.05); post(0, 1.02, -0.38, 0.8, 0.04, 0.28);
  const cap = new T.SphereGeometry(0.6, 28, 10, 0, TAU, 0, Math.PI / 2); enamel.add(cap, inBox(new T.Matrix4().makeScale(1, 0.42, 1).setPosition(0, 2.79, 0)));
  const finial = new T.Shape(); for (let k = 0; k < 16; k++) { const a = (k / 16) * TAU; const r = k % 2 ? 0.045 : k % 4 ? 0.09 : 0.19; if (k) finial.lineTo(Math.sin(a) * r, Math.cos(a) * r); else finial.moveTo(0, r); } finial.closePath(); metal.add(new T.ExtrudeGeometry(finial, { depth: 0.035, bevelEnabled: false }), inBox(move(0, 3.22, -0.018)));
  for (const [text, x, z, turned] of [['Telephone', 0, 0.565, 0], ['电话', 0.565, 0, Math.PI / 2], ['电话', -0.565, 0, -Math.PI / 2]]) { const plate = new T.Mesh(new T.PlaneGeometry(1, 0.195), gilt(text, 128)); plate.applyMatrix4(inBox(new T.Matrix4().makeRotationY(turned).setPosition(x, 2.6, z))); scene.add(plate); }
  // The telephone itself: a black case, a brass dial, and the receiver, which shakes as it rings until you lift it.
  black.box(0, 1.42, -0.45, 0.34, 0.46, 0.13, boxFrame); black.box(0, 1.67, -0.43, 0.2, 0.05, 0.12, boxFrame); metal.box(0, 1.2, -0.38, 0.3, 0.012, 0.012, boxFrame);
  for (const [r, t] of [[0.105, 0.012], [0.045, 0.006]]) metal.add(new T.TorusGeometry(r, t, 8, 36), inBox(move(0, 1.4, -0.38))); for (let k = 0; k < 10; k++) { const a = 0.5 + (k / 11.5) * TAU; metal.add(new T.TorusGeometry(0.014, 0.004, 6, 14), inBox(move(Math.cos(a) * 0.076, 1.4 + Math.sin(a) * 0.076, -0.38))); } metal.add(new T.CylinderGeometry(0.03, 0.03, 0.01, 18), inBox(new T.Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 1.4, -0.38)));
  for (const x of [-0.075, 0.075]) metal.add(new T.CylinderGeometry(0.009, 0.009, 0.08, 8), inBox(move(x, 1.72, -0.42)));
  const lacquer = new T.MeshStandardMaterial({ color: '#14121f', roughness: 0.24, metalness: 0.2 }); const receiver = new T.Group(); { const b = new Batch(); b.add(new T.CylinderGeometry(0.022, 0.022, 0.26, 14), new T.Matrix4().makeRotationZ(Math.PI / 2)); for (const x of [-0.135, 0.135]) { b.add(new T.CylinderGeometry(0.048, 0.036, 0.06, 18), move(x, -0.028, 0)); } const trim = new Batch(); for (const x of [-0.135, 0.135]) trim.add(new T.TorusGeometry(0.045, 0.006, 8, 24), new T.Matrix4().makeRotationX(Math.PI / 2).setPosition(x, -0.056, 0)); trim.add(new T.TubeGeometry(new T.CatmullRomCurve3(Array.from({ length: 60 }, (_, k) => new T.Vector3(-0.14 - k * 0.0006 + Math.cos(k * 1.5) * 0.013, -0.06 - k * 0.0052, Math.sin(k * 1.5) * 0.013))), 240, 0.0035, 5)); receiver.add(b.mesh(lacquer), trim.mesh(brass)); }
  const phone = new T.Group(); phone.applyMatrix4(boxFrame); phone.add(receiver); scene.add(phone); const cradle = new T.Vector3(0, 1.8, -0.42); receiver.position.copy(cradle);
  const callBox = new T.Mesh(new T.BoxGeometry(1.2, 3, 1.2)); callBox.visible = false; callBox.applyMatrix4(inBox(move(0, 1.5, 0))); callBox.updateMatrixWorld(); callBox.userData.phone = true;
  const forest = new Batch(); for (let i = 0; i < (lite ? 40 : 90); i++) { const s = i % 2 ? 1 : -1; const x = s * (9.5 + rnd() ** 1.4 * 30); const z = FRONT + 15 - rnd() * 46; const h = 5 + rnd() * 7; for (let k = 0; k < 4; k++) forest.add(new T.ConeGeometry(h * (0.24 - k * 0.045), h * 0.42, 7), move(x, h * (0.24 + k * 0.2), z)); }
  const pines = forest.mesh(new T.MeshStandardMaterial({ color: '#0e1a2c', roughness: 1 })); pines.castShadow = false; scene.add(pines);

  // The bookcases: oak, turned a little towards the door, each with cupboards, three shelves and a pointed crest.
  const blocks = []; const places = []; const doorways = []; // what you walk round; where each book stands; what a press on a case walks to
  const flasks = [new Batch(), new Batch(), new Batch()];
  const curio = (kind, x, y, frame) => {
    const put = (batch, g, dy, dx = 0) => batch.add(g, frame.clone().multiply(move(x + dx, y + dy, -0.2)));
    if (kind === 0) { for (const [dx, h] of [[-0.09, 0.2], [0.02, 0.3], [0.11, 0.14]]) { const p = new T.Vector3(x + dx, y, -0.18).applyMatrix4(frame); candle(p.x, p.y, p.z, h, 0.75); } }
    else if (kind < 4) { const b = flasks[kind - 1]; put(b, new T.SphereGeometry(0.11, 18, 14), 0.11); put(b, new T.CylinderGeometry(0.03, 0.045, 0.16, 12), 0.26); put(metal, new T.CylinderGeometry(0.036, 0.036, 0.05, 10), 0.36); }
    else if (kind === 4) { put(metal, new T.CylinderGeometry(0.07, 0.1, 0.04, 16), 0.02); put(metal, new T.CylinderGeometry(0.012, 0.012, 0.14, 8), 0.1); for (const a of [0, 0.7, 1.5]) metal.add(new T.TorusGeometry(0.13, 0.009, 8, 36), frame.clone().multiply(move(x, y + 0.29, -0.2)).multiply(new T.Matrix4().makeRotationFromEuler(new T.Euler(a, a * 0.8, 0)))); put(metal, new T.SphereGeometry(0.045, 14, 10), 0.29); }
    else { for (const dy of [0.015, 0.335]) put(timber, new T.CylinderGeometry(0.1, 0.1, 0.03, 16), dy); for (const [dy, flip] of [[0.1, 0], [0.25, Math.PI]]) flasks[2].add(new T.ConeGeometry(0.075, 0.15, 16), frame.clone().multiply(move(x, y + dy, -0.2)).multiply(new T.Matrix4().makeRotationZ(flip))); for (let k = 0; k < 3; k++) metal.add(new T.CylinderGeometry(0.007, 0.007, 0.31, 6), frame.clone().multiply(move(x + Math.cos(k * TAU / 3) * 0.085, y + 0.175, -0.2 + Math.sin(k * TAU / 3) * 0.085))); }
  };
  cases.forEach((box, i) => {
    const s = i % 2 ? 1 : -1; const n = new T.Vector3(-s * Math.cos(TURN), 0, Math.sin(TURN)); const yaw = Math.atan2(n.x, n.z);
    const centre = new T.Vector3(s * (W - 1.42), 0, zOf(i >> 1) - BAY / 2); const frame = new T.Matrix4().makeRotationY(yaw).setPosition(centre); const put = (x, y, z, w, h, d) => timber.box(x, y, z, w, h, d, frame);
    Object.assign(box, { n, yaw, centre }); const HW = CASE / 2;
    for (const x of [-HW - 0.07, HW + 0.07]) { put(x, 1.98, -DEPTH / 2, 0.14, 3.96, DEPTH + 0.06); put(x, 1.98, 0.06, 0.2, 3.96, 0.09); put(x, 0.12, 0.06, 0.28, 0.24, 0.16); put(x, 3.86, 0.06, 0.28, 0.16, 0.16); timber.add(new T.ConeGeometry(0.13, 0.62, 4), frame.clone().multiply(new T.Matrix4().makeRotationY(Math.PI / 4).setPosition(x * 1.0, 4.42, -0.02))); metal.add(new T.SphereGeometry(0.06, 12, 8), frame.clone().multiply(move(x, 4.76, -0.02))); }
    put(0, 2, -DEPTH - 0.02, CASE + 0.2, 4, 0.05); put(0, 0.09, 0, CASE + 0.2, 0.18, DEPTH * 2 + 0.1); put(0, SHELVES[0] - 0.03, -0.17, CASE, 0.06, DEPTH + 0.16);
    // Cupboards.
    for (let k = 0; k < 4; k++) { const x = (k - 1.5) * (CASE / 4); put(x, 0.62, -0.02, CASE / 4 - 0.03, 0.82, 0.05); put(x, 0.62, 0.012, CASE / 4 - 0.26, 0.58, 0.03); metal.add(new T.SphereGeometry(0.026, 10, 8), frame.clone().multiply(move(x + (k % 2 ? -1 : 1) * 0.46, 0.66, 0.035))); }
    for (const y of SHELVES.slice(1)) put(0, y - 0.022, -DEPTH / 2, CASE, 0.044, DEPTH);
    // The cornice, and its crest with the topic's name in gold.
    put(0, 3.72, -0.16, CASE + 0.1, 0.16, DEPTH + 0.12); put(0, 3.98, -0.14, CASE + 0.42, 0.12, DEPTH + 0.3);
    const crest = new T.Shape(); crest.moveTo(-1.5, 0); crest.lineTo(1.5, 0); archPoints(1.5, 1.02).reverse().forEach(([x, y]) => crest.lineTo(x, y)); crest.closePath();
    timber.add(new T.ExtrudeGeometry(crest, { depth: 0.1, bevelEnabled: false }), frame.clone().multiply(move(0, 4.03, -0.1)));
    const badge = new T.Shape(); for (let k = 0; k < 16; k++) { const a = (k / 16) * TAU; const r = k % 2 ? 0.045 : k % 4 ? 0.09 : 0.16; if (k) badge.lineTo(Math.sin(a) * r, Math.cos(a) * r); else badge.moveTo(0, r); } badge.closePath(); metal.add(new T.ExtrudeGeometry(badge, { depth: 0.04, bevelEnabled: false }), frame.clone().multiply(move(0, 4.76, -0.03)));
    const title = new T.Mesh(new T.PlaneGeometry(2.1, 0.41), gilt(box.name, 118)); title.applyMatrix4(frame.clone().multiply(move(0, 4.32, 0.012))); scene.add(title);
    // The books you keep, and on the shelves they haven't reached yet, a few things to keep them company.
    let from = 0;
    shelfRows(box.entries.length).forEach((count, r) => {
      const y = SHELVES[r]; const pitch = 0.735;
      box.entries.slice(from, from + count).forEach((entry, k) => places.push({ entry, box, n, home: new T.Vector3((k - (count - 1) / 2) * pitch, y + BOOK.h / 2 + 0.004, -0.13).applyMatrix4(frame) })); from += count;
      const spare = (CASE - count * pitch) / 2;
      if (!count) [5, 0, 1, 4, 2].forEach((kind, k) => curio((kind + (kind && kind < 4 ? i + r : 0)) % 6, (k - 2) * 0.92, y, frame)); else if (spare > 0.42) { curio(0, -s * (CASE / 2 - spare / 2), y, frame); curio(1 + ((r + i) % 5), s * (CASE / 2 - spare / 2), y, frame); }
    });
    const door = new T.Mesh(new T.BoxGeometry(CASE + 0.4, 4.1, 0.1)); door.visible = false; door.position.copy(centre).addScaledVector(n, -0.2); door.position.y = 2.05; door.rotation.y = yaw; door.updateMatrixWorld(); door.userData.box = i; doorways.push(door);
  });
  // A ladder on the first case.
  if (cases[0]) { const { yaw, centre } = cases[0]; const frame = new T.Matrix4().makeRotationY(yaw).setPosition(centre).multiply(move(-2.3, 0, 0.44)).multiply(new T.Matrix4().makeRotationX(-0.14)); for (const x of [-0.19, 0.19]) timber.box(x, 1.85, 0, 0.05, 3.7, 0.06, frame); for (let k = 1; k < 12; k++) timber.box(0, k * 0.3, 0, 0.36, 0.035, 0.035, frame); }

  // The great book, open on its stand, straight in front of the door.
  const GREAT = { y: 1.0, z: 0.8, w: 1.5, h: 1.8 }; const tilt = new T.Matrix4().makeRotationX(-(Math.PI / 2 - 0.76)).setPosition(0, GREAT.y, GREAT.z); const leather = new Batch(); const edges = new Batch();
  masonry.add(new T.CylinderGeometry(1.75, 1.9, 0.14, 8), move(0, 0.07, GREAT.z)); masonry.add(new T.CylinderGeometry(1.45, 1.55, 0.12, 8), move(0, 0.2, GREAT.z)); masonry.box(0, 0.52, GREAT.z - 0.42, 1.9, 0.9, 0.5); masonry.box(0, 0.32, GREAT.z + 0.12, 1.5, 0.36, 0.7);
  timber.box(0, 0, -0.13, GREAT.w * 2 + 0.44, GREAT.h + 0.32, 0.1, tilt); timber.box(0, -GREAT.h / 2 - 0.13, 0.02, GREAT.w * 2 + 0.44, 0.09, 0.3, tilt);
  leather.box(0, 0, -0.045, GREAT.w * 2 + 0.16, GREAT.h + 0.12, 0.06, tilt);
  for (const x of [-1, 1]) for (const y of [-1, 1]) metal.box(x * (GREAT.w - 0.02), y * (GREAT.h / 2 - 0.02), -0.035, 0.26, 0.2, 0.065, tilt);
  const rise = u => 0.1 + 0.11 * Math.sin(Math.PI * u ** 0.55) - 0.11 * Math.exp(-u * 13); const great = [];
  const sheets = [
    leafMap(-1, (g, x, width) => { g.fillStyle = g.strokeStyle = '#a98644'; constellation(g, words.title, x, 200, 150, 3); g.fillStyle = INK; block(g, words.title, x, 380, width + 40, 104, 1.2, '600'); g.fillStyle = '#a98644'; g.fillRect(x - 70, 470, 140, 4); g.fillStyle = INK; block(g, words.about, x, 566, width, 61, 1.36); }),
    leafMap(1, (g, x, width) => { let y = 196; for (const [head, text] of words.ways) { g.fillStyle = WAX; y = block(g, head, x, y, width, 72, 1.25, 'italic 600') + 14; g.fillStyle = INK; y = block(g, text, x, y, width, 54, 1.32) + 62; } g.fillStyle = '#a98644'; star(g, x, Math.max(y + 10, 1000), 40, 8); }),
  ];
  sheets.forEach((map, k) => {
    const s = k ? 1 : -1; const N = 28; const g = new T.PlaneGeometry(1, 1, N, 1); const p = g.attributes.position; const uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) { const a = uv.getX(i); const u = s > 0 ? a : 1 - a; p.setXYZ(i, s * u * GREAT.w, (uv.getY(i) - 0.5) * GREAT.h, rise(u)); } g.computeVertexNormals(); g.applyMatrix4(tilt);
    const mesh = new T.Mesh(g, new T.MeshStandardMaterial({ map, roughness: 0.92, color: '#b9b2c4', emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.2 })); mesh.receiveShadow = true; mesh.userData.great = true; scene.add(mesh); great.push(mesh);
    // The thickness of the pages: the outer side, the head and the foot.
    const side = points => { if (s > 0) points.reverse(); const flat = []; const normal = []; const index = []; for (let i = 0; i < points.length; i++) { const [x, y, z] = points[i]; flat.push(x, y, z, x, y, -0.02); normal.push(0, 0, 1, 0, 0, 1); if (i) { const a = i * 2 - 2; index.push(a, a + 1, a + 2, a + 2, a + 1, a + 3, a, a + 2, a + 1, a + 2, a + 3, a + 1); } } const q = new T.BufferGeometry(); q.setAttribute('position', new T.BufferAttribute(new Float32Array(flat), 3)); q.setAttribute('normal', new T.BufferAttribute(new Float32Array(normal), 3)); q.setIndex(index); edges.add(q, tilt); };
    side([[s * GREAT.w, -GREAT.h / 2, rise(1)], [s * GREAT.w, GREAT.h / 2, rise(1)]]); for (const y of [-1, 1]) side(Array.from({ length: 15 }, (_, i) => [s * GREAT.w * (i / 14), (y * GREAT.h) / 2, rise(i / 14)]));
  });
  // A ribbon down the middle, and a candle stand each side.
  const ribbon = new T.Mesh(new T.PlaneGeometry(0.06, GREAT.h), new T.MeshStandardMaterial({ color: '#7d2436', roughness: 0.6, side: T.DoubleSide })); ribbon.applyMatrix4(tilt.clone().multiply(move(0.04, 0, 0.045))); scene.add(ribbon);
  for (const s of [-1, 1]) { const x = s * 2.12; const z = GREAT.z + 0.1; metal.add(new T.CylinderGeometry(0.2, 0.26, 0.05, 20), move(x, 0.03, z)); metal.add(new T.CylinderGeometry(0.022, 0.034, 1.36, 10), move(x, 0.72, z)); metal.add(new T.SphereGeometry(0.06, 12, 8), move(x, 1.0, z)); for (const [dx, h] of [[-0.2, 0], [0, 0.12], [0.2, 0]]) { if (dx) tube([[x, 1.2, z], [x + dx * 0.7, 1.18, z], [x + dx, 1.3, z], [x + dx, 1.4, z]], 0.014, metal); metal.add(new T.CylinderGeometry(0.055, 0.03, 0.03, 12), move(x + dx, 1.41 + h, z)); candle(x + dx, 1.42 + h, z, 0.2, 0.95); } }
  blocks.push({ x: 2.05, z0: GREAT.z - 1.3, z1: GREAT.z + 1.25 });

  // The celestial globe under the window: brass rings round a dark sphere with the same stars on it.
  const gz = BACK + 2.5; const globe = new T.Group(); globe.position.set(0, 1.72, gz);
  const ball = new T.Mesh(new T.SphereGeometry(0.62, 48, 32), new T.MeshStandardMaterial({ roughness: 0.35, metalness: 0.15, map: paint(1024, 512, (g, w, h) => { g.fillStyle = '#171347'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgb(217 184 114 / .4)'; for (let i = 0; i < 12; i++) { g.beginPath(); g.moveTo((i * w) / 12, 0); g.lineTo((i * w) / 12, h); g.stroke(); } for (let i = 1; i < 6; i++) { g.beginPath(); g.moveTo(0, (i * h) / 6); g.lineTo(w, (i * h) / 6); g.stroke(); } g.fillStyle = g.strokeStyle = GOLD; for (let i = 0; i < 9; i++) constellation(g, `globe ${i}`, 70 + i * 108, h * (0.3 + 0.4 * rnd()), 66, 1.4); }) }));
  globe.add(ball); const rings = [[0.8, 0, 0, 0.022], [0.86, Math.PI / 2, 0, 0.026], [0.74, 0.41, 0.5, 0.015]].map(([r, a, b, t]) => { const m = new T.Mesh(new T.TorusGeometry(r, t, 10, 72), brass); m.rotation.set(a, b, 0); globe.add(m); return m; });
  scene.add(globe);
  metal.add(new T.CylinderGeometry(0.05, 0.09, 0.56, 14), new T.Matrix4().makeTranslation(0, 0.6, gz)); masonry.add(new T.CylinderGeometry(0.62, 0.72, 0.16, 28), new T.Matrix4().makeTranslation(0, 0.24, gz)); masonry.add(new T.CylinderGeometry(1.02, 1.1, 0.16, 32), new T.Matrix4().makeTranslation(0, 0.08, gz)); metal.add(new T.CylinderGeometry(0.2, 0.34, 0.08, 20), new T.Matrix4().makeTranslation(0, 0.36, gz));
  blocks.push({ x: 1.5, z0: gz - 1.5, z1: gz + 1.6 });

  // Two star charts on the bare walls by the door.
  for (const s of [-1, 1]) {
    const chart = paint(1024, 1024, (g, w, h) => { g.fillStyle = '#161240'; g.fillRect(0, 0, w, h); speckle(g, w, h, rnd, 5000, ['rgb(0 0 0 / .2)', 'rgb(160 150 255 / .05)'], 5); g.strokeStyle = g.fillStyle = GOLD; g.lineWidth = 10; g.strokeRect(26, 26, w - 52, h - 52); g.lineWidth = 2; g.strokeRect(46, 46, w - 92, h - 92); g.globalAlpha = 0.5; for (const r of [130, 250, 370, 430]) { g.beginPath(); g.arc(w / 2, h / 2, r, 0, TAU); g.stroke(); } for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU; g.beginPath(); g.moveTo(w / 2 + Math.cos(a) * 130, h / 2 + Math.sin(a) * 130); g.lineTo(w / 2 + Math.cos(a) * 430, h / 2 + Math.sin(a) * 430); g.stroke(); } g.globalAlpha = 1; for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + s; constellation(g, `chart ${s} ${i}`, w / 2 + Math.cos(a) * 300, h / 2 + Math.sin(a) * 300, 105, 3); } star(g, w / 2, h / 2, 96, 8); });
    const hang = new T.Mesh(new T.PlaneGeometry(3.3, 3.3), new T.MeshStandardMaterial({ map: chart, roughness: 0.95, emissive: '#ffffff', emissiveMap: chart, emissiveIntensity: 0.2 })); hang.position.set(s * (W - 0.37), 2.75, FRONT / 2 - 0.1); hang.rotation.y = -s * Math.PI / 2; hang.receiveShadow = true; scene.add(hang);
    metal.add(new T.CylinderGeometry(0.03, 0.03, 3.7, 10), new T.Matrix4().makeRotationX(Math.PI / 2).setPosition(s * (W - 0.4), 4.42, FRONT / 2 - 0.1));
  }

  // Candles in the air.
  const floating = []; for (let i = 0; i < (lite ? 28 : 56); i++) { const side = rnd() < 0.5 ? -1 : 1; floating.push({ x: side * (0.4 + rnd() * 2.9), y: 3.5 + rnd() * 3.6, z: FRONT - 1.6 - rnd() * (FRONT - 1.6 - BACK - 2.4), h: 0.16 + rnd() * 0.16, phase: rnd() }); }
  const candleMesh = new T.InstancedMesh(new T.CylinderGeometry(0.026, 0.028, 1, 10), wax, candles.length + floating.length); candleMesh.frustumCulled = false; const cm = new T.Matrix4();
  candles.forEach(([x, y, z, h], i) => candleMesh.setMatrixAt(i, cm.makeScale(1, h, 1).setPosition(x, y + h / 2, z)));
  const firstFloating = flames.length; for (const c of floating) flame(c.x, c.y, c.z, 1);
  scene.add(candleMesh);
  const flameMaterial = pointMaterial(glow, time, { lit }); const flamePoints = points(flames, flameMaterial); scene.add(flamePoints);
  const bob = () => {
    const at = flamePoints.geometry.attributes.position;
    floating.forEach((c, i) => { const y = c.y + Math.sin(time.value * 0.5 + c.phase * TAU) * 0.07; candleMesh.setMatrixAt(candles.length + i, cm.makeScale(1, c.h, 1).setPosition(c.x, y, c.z)); at.setY(firstFloating + i * 2, y + c.h / 2 + 0.05); at.setY(firstFloating + i * 2 + 1, y + c.h / 2 + 0.05); });
    candleMesh.instanceMatrix.needsUpdate = true; at.needsUpdate = true;
  };
  bob();

  // Everything merged.
  const edge = new T.MeshStandardMaterial({ color: '#a89a74', roughness: 0.95, side: T.DoubleSide });
  scene.add(masonry.mesh(stone), timber.mesh(wood), metal.mesh(brass), edges.mesh(edge), enamel.mesh(new T.MeshStandardMaterial({ color: '#2b2a6e', roughness: 0.68, metalness: 0 })), black.mesh(lacquer), leather.mesh(new T.MeshStandardMaterial({ color: '#2a1f63', roughness: 0.55 })));
  const pane2 = panes.mesh(new T.MeshStandardMaterial({ color: '#9fe6dd', emissive: '#5fc9bd', emissiveIntensity: 0.25, transparent: true, opacity: 0.16, roughness: 0.1, side: T.DoubleSide, depthWrite: false })); pane2.castShadow = false; scene.add(pane2);
  flasks.forEach((batch, i) => { const c = ['#38c9b6', '#8a6bff', '#e7b25c'][i]; const mesh = batch.mesh(new T.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.2, roughness: 0.12, metalness: 0.1 })); mesh.castShadow = false; if (batch.index.length) scene.add(mesh); });

  // The floor, polished on a machine that can draw the hall twice.
  const mirror = lite ? null : new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, samples: 0 });
  const mirrorCamera = new T.PerspectiveCamera(); mirrorCamera.matrixAutoUpdate = false; mirrorCamera.matrixWorldAutoUpdate = false;
  const mirrorOn = { value: mirror ? 1 : 0 }; const screen = { value: new T.Vector2(1, 1) };
  const slab = floorMap(rnd); slab.repeat.set(W * 2 / 4.8, (FRONT - BACK) / 4.8);
  const floorMaterial = new T.MeshStandardMaterial({ map: slab, roughness: 0.42, color: '#c9c6e6' });
  if (mirror) floorMaterial.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { mirrorMap: { value: mirror.texture }, mirrorOn, screen });
    shader.fragmentShader = `uniform sampler2D mirrorMap;uniform float mirrorOn;uniform vec2 screen;\n${shader.fragmentShader}`.replace('#include <opaque_fragment>', `
vec2 mu=gl_FragCoord.xy/screen;mu.y=1.-mu.y;float facing=clamp(dot(normalize(vViewPosition),normal),0.,1.);
vec2 wob=(texture2D(map,vMapUv*3.).rg-.2)*.012;
vec3 seen=textureLod(mirrorMap,mu+wob,1.6).rgb*.55+textureLod(mirrorMap,mu+wob,3.4).rgb*.45;
outgoingLight+=seen*(.06+.5*pow(1.-facing,3.))*mirrorOn;
#include <opaque_fragment>`);
  };
  const floor = new T.Mesh(new T.PlaneGeometry(W * 2 + 1, FRONT - BACK), floorMaterial); floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, (FRONT + BACK) / 2); floor.receiveShadow = true; scene.add(floor);
  const cloth = runnerMap(); cloth.repeat.set(1, (FRONT - BACK - 4) / 3.4);
  const runner = new T.Mesh(new T.PlaneGeometry(1.7, FRONT - BACK - 4), new T.MeshStandardMaterial({ map: cloth, roughness: 1 })); runner.rotation.x = -Math.PI / 2; runner.position.set(0, 0.006, (FRONT + BACK) / 2 + 1); runner.receiveShadow = true; scene.add(runner);

  // Light: cold from the sky, warm from the candles.
  scene.add(new T.HemisphereLight('#6f74d8', '#2a1a12', 0.55));
  const moon = new T.DirectionalLight('#9fb2ff', 1.5); moon.position.set(9, 26, BACK * 0.5 - 14); moon.target.position.set(-1, 0, BACK * 0.5 + 3); scene.add(moon, moon.target);
  moon.castShadow = true; moon.shadow.mapSize.set(2048, 2048); Object.assign(moon.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 70 }); moon.shadow.bias = -0.0006; moon.shadow.normalBias = 0.04;
  const lamps = []; const lamp = (x, y, z, power, reach = 15) => { const l = new T.PointLight('#ffc08e', power, reach, 1.7); l.position.set(x, y, z); l.userData.base = power; scene.add(l); lamps.push(l); };
  // Kept low: the hall is a place to read in at night, and nothing in it should glare.
  lamp(0, 3.4, 3.1, 19); for (let i = 0; i < Math.min(bayCount, lite ? 2 : 4); i++) lamp(0, 3.2, -2.6 - i * ((LENGTH - 5) / Math.max(1, Math.min(bayCount, lite ? 2 : 4) - 1)), 21);
  cases.slice(0, lite ? 2 : 4).forEach(c => lamp(c.centre.x + c.n.x * 1.7, 2.9, c.centre.z + c.n.z * 1.7, 7.5, 7));
  lamp(0, 3.6, FRONT + 4.2, 60, 18);
  lamp(BOX.x + boxOut.x * 0.42, 2.05, BOX.z + boxOut.z * 0.42, 1.25, 4.5); lamps.at(-1).color.set('#a9efe2');

  // The kept books: covers face out, each with a star over it.
  const kept = []; const targets = [...great];
  const pageMaterial = new T.MeshStandardMaterial({ color: '#e9dcbb', roughness: 0.95, emissive: '#e9dcbb', emissiveIntensity: 0.12 });
  for (const { entry, box, n, home: spot } of places) {
    const map = coverMap(entry, box.colour); const cover = new T.MeshStandardMaterial({ map, color: '#8e8aa8', roughness: 0.7, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.27 }); const hide = new T.MeshStandardMaterial({ color: box.colour, roughness: 0.6 });
    const book = new T.Group(); const { w, h, d } = BOOK;
    const back = new T.Mesh(new T.BoxGeometry(w, h, 0.012), hide); back.position.z = -d / 2; const spine = new T.Mesh(new T.BoxGeometry(0.014, h, d), hide); spine.position.x = -w / 2;
    const pages = new T.Mesh(new T.BoxGeometry(w - 0.03, h - 0.03, d - 0.018), pageMaterial); const hinge = new T.Group(); hinge.position.set(-w / 2, 0, d / 2);
    const front = new T.Mesh(new T.BoxGeometry(w, h, 0.012), [hide, hide, hide, hide, cover, pageMaterial]); front.position.x = w / 2; hinge.add(front); book.add(back, spine, pages, hinge);
    // Leaning back a little against the case.
    const home = { position: spot, rotation: new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), box.yaw).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), -0.1)) };
    book.position.copy(home.position); book.quaternion.copy(home.rotation); scene.add(book);
    const item = { entry, n, yaw: box.yaw, home, book, hinge, face: cover, lift: 0 }; for (const mesh of [back, spine, pages, front]) { mesh.userData.item = item; targets.push(mesh); } kept.push(item);
  }
  targets.push(...doorways, callBox);
  const markMaterial = pointMaterial(glow, time, { lit }); const starOver = (at, k = 1) => { const phase = [rnd()]; return [{ at, size: [0.12 * k], phase, tint: [0.75, 1.35, 1.15] }, { at, size: [0.72 * k], phase, tint: [0.04, 0.19, 0.145] }]; };
  const marks = points([...kept.flatMap(({ home, n }) => starOver([home.position.x + n.x * 0.16, home.position.y + BOOK.h / 2 + 0.055, home.position.z + n.z * 0.16])), ...starOver([0, GREAT.y + 1.02, GREAT.z - 0.72], 2.4), ...starOver([BOX.x, 3.62, BOX.z], 1.6)], markMaterial); scene.add(marks);
  renderer.shadowMap.needsUpdate = true;
  const kindle = () => { glass.forEach(m => { m.emissiveIntensity = 0.32 + 0.75 * alight(FRONT - 1.6); }); lamps.forEach((l, i) => { l.intensity = l.userData.base * (l.position.z > FRONT ? 1 : alight(l.position.z)) * (1 + 0.02 * Math.sin(clock * 7.3 + i * 2) * Math.sin(clock * 3.1 + i)); }); };

  // ---- Standing, looking and walking ----
  const tall = () => camera.aspect < 0.8; const start = () => ({ x: 0, z: tall() ? 5.4 : 4.75, yaw: 0, pitch: tall() ? -0.08 : -0.02 });
  const me = { x: 0, z: 4.75, yaw: 0, pitch: -0.02 }; const want = { yaw: 0, pitch: -0.02 }; const pace = { x: 0, z: 0 };
  const keys = { ahead: 0, side: 0, turn: 0, tilt: 0 }; let trip = null; let film = null; let inside = false; let held = still; let open = null; let reading = false; let calling = false; let lifted = 0; let ringing = -1; let answered = false; let waiting = false; let unanswered = 0; let hover = null; let running = false; let dirty = true; let clock = 0; let quality = 1; let slow = 0; let frames = 0;
  // Where you may stand: the hall, the doorway, and the ground in front of it. outside: is this z past the doors?
  const SILL = FRONT + 0.4; const outside = z => z > SILL;
  const free = (x, z) => {
    if (z > FRONT - 0.9 && z < FRONT + 1.7) { if (Math.abs(x) < 1.35) return [clamp(x, -1.15, 1.15), z]; z = outside(z) ? FRONT + 1.7 : FRONT - 0.9; }
    if (outside(z)) { x = clamp(x, -6.4, 6.4); z = clamp(z, FRONT + (Math.abs(x) > 4.6 ? 2.5 : 1.7), FRONT + 12.6); const dx = x - BOX.x; const dz = z - BOX.z; const far = Math.hypot(dx, dz) || 1e-3; return far < 1.15 ? [BOX.x + (dx / far) * 1.15, BOX.z + (dz / far) * 1.15] : [x, z]; }
    x = clamp(x, -W + 0.85, W - 0.85); z = Math.max(z, BACK + 0.9);
    for (const b of blocks) if (Math.abs(x) < b.x && z > b.z0 && z < b.z1) { const out = b.x - Math.abs(x); const ahead = Math.min(z - b.z0, b.z1 - z); if (out <= ahead) x = (x < 0 ? -1 : 1) * b.x; else z = z - b.z0 < b.z1 - z ? b.z0 : b.z1; }
    for (const { n, centre } of cases) { const dx = x - centre.x; const dz = z - centre.z; const out = dx * n.x + dz * n.z; const along = Math.abs(dx * n.z - dz * n.x); if (along < CASE / 2 + 0.5 && out > -1.6 && out < 0.75) { x += n.x * (0.75 - out); z += n.z * (0.75 - out); } }
    return [x, z];
  };
  // From here to there: round the great book, and through the doors if they are on the way.
  function go(x, z, yaw, pitch = 0, done) {
    [x, z] = free(x, z); if (still) { Object.assign(me, { x, z, yaw, pitch }); Object.assign(want, { yaw, pitch }); trip = null; dirty = true; done?.(); return; }
    const from = new T.Vector3(me.x, 0, me.z); const to = new T.Vector3(x, 0, z); const list = [from]; const lane = 2.6; const side = Math.abs(me.x) > 0.9 ? Math.sign(me.x) : Math.sign(x) || 1;
    if (outside(z) !== outside(me.z)) {
      const room = outside(z) ? from : to; const by = Math.abs(room.x) > 0.9 ? Math.sign(room.x) : 1; const way = [new T.Vector3(0, 0, FRONT - 0.5), new T.Vector3(0, 0, FRONT + 1.8)];
      if (room.z < GREAT.z) way.unshift(new T.Vector3(by * lane, 0, (room.z + GREAT.z) / 2), new T.Vector3(by * lane, 0, GREAT.z + 1.3)); list.push(...(outside(z) ? way : way.reverse()));
    } else if ((z - GREAT.z) * (me.z - GREAT.z) < 0) { const step = Math.sign(z - me.z) * Math.min(1.3, Math.abs(z - me.z) * 0.3); list.push(new T.Vector3(side * lane, 0, me.z + step), new T.Vector3(side * lane, 0, z - step * 0.6)); }
    list.push(to); const path = new T.CatmullRomCurve3(list, false, 'centripetal'); const length = path.getLength();
    trip = { path, length, t: 0, for: clamp(length / 3.6, 0.7, 6), yaw0: me.yaw, pitch0: me.pitch, yaw, pitch, done };
  }
  const faceCase = i => { const { n, yaw, centre } = cases[i]; const far = tall() ? 2.9 : 2.75; go(centre.x + n.x * far, centre.z + n.z * far, yaw, 0.06); };
  const walkTo = topic => { const i = cases.findIndex(c => c.topic === topic); if (i >= 0) { shut(); faceCase(i); on.walk?.(topic); } };
  function toPhone() { shut(); reading = false; on.walk?.(null); setHover(null); calling = true; answered = false; go(BOX.x + boxOut.x * 1.5, BOX.z + boxOut.z * 1.5, BOX.yaw, -0.02, () => { waiting = calling; if (ringing > RING_END) ringing = -1; }); }
  function hangUp() { if (!calling) return; calling = waiting = false; dirty = true; on.hungUp?.(); }
  // The bell: it rings while you are outside, or on your way to it, and once in front of you before the receiver lifts.
  // After a call, or ten rings nobody answers, it is quiet until you have been inside again.
  const RING_END = RING.on.at(-1)[1];
  function bell(dt) {
    if (waiting && ringing >= RING_END) { waiting = false; on.phone?.(); }
    const taken = calling && !trip && !waiting; if (taken || (!calling && unanswered >= 10 && ringing > RING.every - 0.3)) answered = true; else if (!calling && !outside(me.z)) answered = false;
    if (taken || !(film || calling || (outside(me.z) && !answered))) { if (ringing >= 0) on.hush?.(); ringing = -1; unanswered = 0; return 0; }
    const was = ringing; ringing = was < 0 ? 0 : (was + dt) % RING.every;
    const dx = BOX.x - me.x; const dz = BOX.z - me.z; const far = Math.hypot(dx, dz) || 1; const within = !outside(me.z);
    const how = { near: Math.max(within ? 0.4 : 0, 1 / (1 + (Math.max(0, far - 1.5) / 5.5) ** 2)), pan: (0.7 * (dx * Math.cos(me.yaw) - dz * Math.sin(me.yaw))) / far, within };
    if (was < 0 || ringing < was) { unanswered++; on.bell?.(how); } else on.nearer?.(how);
    return !held && strikes(ringing) ? Math.sin(ringing * 70) * 0.012 : 0;
  }
  function toBook() { shut(); on.walk?.(null); setHover(null); reading = true; go(0, GREAT.z + 1.5, 0, -0.42, () => { if (reading) on.book?.(); }); }
  function toStart() { shut(); reading = false; const s = start(); go(s.x, s.z, s.yaw, s.pitch); on.walk?.(null); }

  const ray = new T.Raycaster(); const at = new T.Vector2();
  const aim = (px, py) => { const r = canvas.getBoundingClientRect(); at.set(((px - r.left) / r.width) * 2 - 1, 1 - ((py - r.top) / r.height) * 2); camera.updateMatrixWorld(); ray.setFromCamera(at, camera); };
  // Through the doorway, or on this side of the wall: nothing is reached through stone.
  const seen = z => { if (outside(z) === outside(me.z)) return true; const { origin: o, direction: d } = ray.ray; const t = (SILL - o.z) / (d.z || 1e-6); return Math.abs(o.x + d.x * t) < 1.6 && o.y + d.y * t < 4.4; };
  const under = () => ray.intersectObjects(targets, false).find(h => h.distance < 18 && seen(h.point.z))?.object.userData || null;
  function press(px, py) {
    if (open || film) return; aim(px, py); const hit = under(); if (hit?.item) { take(hit.item); return; } if (hit?.great) { toBook(); return; } if (hit?.phone) { toPhone(); return; } if (hit) { faceCase(hit.box); on.walk?.(cases[hit.box].topic); return; }
    const { origin: o, direction: d } = ray.ray; const far = d.y < -1e-3 ? -o.y / d.y : Infinity;
    if (far < 30) { hangUp(); const x = o.x + d.x * far; let z = o.z + d.z * far; if (!seen(z)) z = outside(me.z) ? FRONT + 1.7 : FRONT - 0.9; go(x, z, still || Math.hypot(x - me.x, z - me.z) < 1 ? me.yaw : Math.atan2(-(x - me.x), -(z - me.z)), 0.02); on.walk?.(null); }
  }
  function take(item) {
    if (open?.item === item) return; if (open) { open.item.t = open.t; open.item.book.visible = true; putBack(open.item); } hangUp(); setHover(null); reading = false; const { n, home } = item;
    open = { item, t: 0, state: 'walking' }; on.open?.(item.entry); item.lift = Math.max(item.lift, 0.001);
    go(home.position.x + n.x * 1.85, home.position.z + n.z * 1.85, item.yaw, clamp(Math.atan2(home.position.y - EYE, 1.85), -0.3, 0.3), () => { if (open?.item === item) { open.state = 'opening'; if (still) open.t = 1; } });
  }
  const returning = new Set(); const putBack = item => { returning.add(item); };
  function shut() { hangUp(); if (!open) return; const { item } = open; item.t = open.t; item.book.visible = true; putBack(item); open = null; dirty = true; on.closed?.(item.entry); }
  function setHover(hit, px, py) { const item = hit?.item || null; if (item !== hover) { hover = item; dirty = true; } canvas.style.cursor = hit && !('box' in hit) ? 'pointer' : ''; on.hover?.(item ? [item.entry.title, item.entry.person].filter(Boolean).join(' · ') : hit?.great ? words.hint : hit?.phone ? words.call : null, { x: px, y: py }); }

  // ---- Coming in: along the path, the doors swing open, and the candles light one after another ----
  function intro() {
    if (still || held) { arrive(); return; }
    film = { t: 0, rate: 1 / 7 }; swing(0); lit.value = FRONT; Object.assign(me, { x: 0, z: FRONT + 13, yaw: 0, pitch: 0.2 }); kindle(); step(0); draw();
  }
  function arrive() { film = null; swing(1); lit.value = BACK - 4; Object.assign(me, start()); Object.assign(want, { yaw: me.yaw, pitch: me.pitch }); inside = true; kindle(); dirty = true; on.arrived?.(); }
  function roll(dt) {
    film.t += dt * film.rate; const t = Math.min(1, film.t); const end = start(); const k = smooth(0, 1, t);
    me.z = mix(FRONT + 13, end.z, k); me.pitch = mix(0.2, end.pitch, smooth(0.05, 0.8, t)); swing(smooth(0.26, 0.66, t)); lit.value = mix(FRONT, BACK - 4, smooth(0.36, 0.97, t)); if (t >= 1) arrive();
  }

  // ---- Pointer: drag to look, press to walk or to take a book ----
  let drag = null;
  canvas.addEventListener('pointerdown', e => { if (!inside || e.button) return; drag = { id: e.pointerId, x: e.clientX, y: e.clientY, far: 0 }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => {
    if (!inside) return;
    if (drag?.id === e.pointerId) { const dx = e.clientX - drag.x; const dy = e.clientY - drag.y; drag.far += Math.abs(dx) + Math.abs(dy); drag.x = e.clientX; drag.y = e.clientY; if (drag.far > 6 && !open) { reading = false; hangUp(); trip = null; const k = (camera.fov * Math.PI) / 180 / canvas.clientHeight * 1.25; want.yaw += dx * k; want.pitch = clamp(want.pitch + dy * k, -0.75, 1.25); setHover(null); dirty = true; } return; }
    if (e.pointerType === 'mouse' && !open && !trip) { aim(e.clientX, e.clientY); setHover(under(), e.clientX, e.clientY); }
  });
  const lift = e => { if (drag?.id !== e.pointerId) return; const tap = drag.far <= 6 && e.type === 'pointerup'; drag = null; if (tap) press(e.clientX, e.clientY); };
  canvas.addEventListener('pointerup', lift); canvas.addEventListener('pointercancel', lift); canvas.addEventListener('pointerleave', () => { if (!drag) setHover(null); });

  // ---- Every frame ----
  const front = new T.Vector3(); const spot = new T.Vector3(); const facing = new T.Quaternion();
  function pose(item, out, ajar) { // out: 0 on the shelf, 1 in your hands. ajar: how far the cover is open.
    const { book, home, hinge } = item; const p = smooth(0, 1, out);
    camera.getWorldDirection(front); const near = camera.aspect < 0.8 ? 1.25 : 0.92; spot.copy(camera.position).addScaledVector(front, near); spot.y += 0.045; spot.x += Math.cos(camera.rotation.y) * BOOK.w * 0.5 * ajar; spot.z -= Math.sin(camera.rotation.y) * BOOK.w * 0.5 * ajar;
    book.position.lerpVectors(home.position, spot, p); book.position.addScaledVector(item.n, item.lift * 0.09 * (1 - p)); book.position.y += Math.sin(p * Math.PI) * 0.05;
    book.quaternion.slerpQuaternions(home.rotation, facing.copy(camera.quaternion), p); hinge.rotation.y = -ajar * 2.9;
  }
  function step(dt) {
    if (!held) { time.value += dt; clock += dt; }
    let moving = false;
    if (film) { roll(dt); moving = true; } else if (trip) {
      trip.t = Math.min(1, trip.t + dt / trip.for); const t = smooth(0, 1, trip.t); const p = trip.path.getPointAt(t); me.x = p.x; me.z = p.z;
      const tangent = trip.path.getTangentAt(clamp(t, 0.01, 0.99)); const along = Math.atan2(-tangent.x, -tangent.z); const settle = trip.length < 2.4 ? 1 : smooth(0.4, 0.95, trip.t);
      const course = along + turn(along, trip.yaw) * settle; me.yaw = trip.yaw0 + turn(trip.yaw0, course) * smooth(0, 0.35, trip.t); me.pitch = mix(trip.pitch0, trip.pitch, t); want.yaw = me.yaw; want.pitch = me.pitch; moving = true;
      if (trip.t >= 1) { const { done } = trip; trip = null; done?.(); }
    } else if (!open && inside) {
      if ((reading || calling) && (keys.ahead || keys.side || keys.turn)) { reading = false; hangUp(); } want.yaw -= keys.turn * dt * 1.7; want.pitch = clamp(want.pitch + keys.tilt * dt, -0.75, 1.25); const k = still ? 1 : 1 - Math.exp(-dt * 14); me.yaw += (want.yaw - me.yaw) * k; me.pitch += (want.pitch - me.pitch) * k;
      const run = Math.hypot(keys.ahead, keys.side) || 1; const tx = ((-Math.sin(me.yaw) * keys.ahead + Math.cos(me.yaw) * keys.side) / run) * 3.1; const tz = ((-Math.cos(me.yaw) * keys.ahead - Math.sin(me.yaw) * keys.side) / run) * 3.1; const e = still ? 1 : 1 - Math.exp(-dt * 9); pace.x += (tx - pace.x) * e; pace.z += (tz - pace.z) * e;
      if (Math.hypot(pace.x, pace.z) > 0.01) { [me.x, me.z] = free(me.x + pace.x * dt, me.z + pace.z * dt); moving = true; }
      if (Math.abs(want.yaw - me.yaw) + Math.abs(want.pitch - me.pitch) > 1e-4) moving = true;
    }
    camera.position.set(me.x, EYE, me.z); camera.rotation.set(me.pitch, me.yaw, 0); camera.updateMatrixWorld();
    for (const item of kept) { const to = item === hover ? 1 : 0; if (Math.abs(item.lift - to) > 0.002 && open?.item !== item) { item.lift += (to - item.lift) * (still ? 1 : 1 - Math.exp(-dt * 12)); if (!returning.has(item)) pose(item, 0, 0); item.face.emissiveIntensity = 0.27 + item.lift * 0.25; moving = true; } }
    if (open && open.state !== 'walking') { const was = open.t; open.t = Math.min(1, open.t + dt / 1.15); pose(open.item, open.t / 0.6 > 1 ? 1 : open.t / 0.6, smooth(0.5, 1, open.t)); if (was < 1) moving = true; else if (open.told && open.item.book.visible && (open.shown = (open.shown || 0) + dt) > 0.4) { open.item.book.visible = false; dirty = true; } if (open.t >= 0.86 && !open.told) { open.told = true; on.opened?.(open.item.entry); } }
    for (const item of returning) { item.t = still ? 0 : Math.max(0, (item.t || 0) - dt / 0.8); pose(item, Math.min(1, item.t / 0.6), smooth(0.5, 1, item.t)); if (item.t <= 0) { returning.delete(item); item.lift = 0; pose(item, 0, 0); } moving = true; }
    { const ring = bell(dt); const to = calling && !trip && !waiting ? 1 : 0; if (Math.abs(lifted - to) > 1e-3) { lifted += (to - lifted) * (still ? 1 : 1 - Math.exp(-dt * 7)); moving = true; } else lifted = to; receiver.position.set(cradle.x + lifted * 0.13, cradle.y + lifted * 0.03 + Math.abs(ring) * 0.5, cradle.z + lifted * 0.4); receiver.rotation.set(lifted * 0.25, lifted * -0.35, ring * 3 + lifted * 0.5); }
    if (!held) { bob(); globe.rotation.y += dt * 0.06; kindle(); }
    return moving;
  }
  const flip = new T.Matrix4().makeScale(1, -1, 1);
  function draw() {
    if (mirror && mirrorOn.value) {
      mirrorCamera.projectionMatrix.copy(camera.projectionMatrix); mirrorCamera.projectionMatrixInverse.copy(camera.projectionMatrixInverse); mirrorCamera.matrixWorld.copy(flip).multiply(camera.matrixWorld).multiply(flip); mirrorCamera.matrixWorldInverse.copy(mirrorCamera.matrixWorld).invert();
      floor.visible = runner.visible = ground.visible = false; const exposure = renderer.toneMapping; renderer.toneMapping = 0; renderer.setRenderTarget(mirror); renderer.render(scene, mirrorCamera); renderer.setRenderTarget(null); renderer.toneMapping = exposure; floor.visible = runner.visible = ground.visible = true;
    }
    renderer.render(scene, camera); dirty = false;
  }
  function size() {
    const w = Math.max(1, host.clientWidth); const h = Math.max(1, host.clientHeight); const ratio = Math.min(devicePixelRatio || 1, lite ? 1.5 : 2) * quality; renderer.setPixelRatio(ratio); renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.fov = w / h < 0.8 ? 74 : w / h < 1.3 ? 66 : 58; camera.updateProjectionMatrix(); const px = h * ratio; screen.value.set(w * ratio, px); const focal = px / (2 * Math.tan((camera.fov * Math.PI) / 360));
    flameMaterial.uniforms.scale.value = markMaterial.uniforms.scale.value = focal; starMaterial.uniforms.scale.value = 800 * Math.min(1.7, ratio); mirror?.setSize(Math.round(w * ratio * 0.5), Math.round(px * 0.5)); dirty = true;
  }
  let last = 0;
  function frame(now) {
    if (!running) return; requestAnimationFrame(frame); const gap = now - last; last = now; const moving = step(Math.min(0.05, gap / 1000));
    // Slow for a while: fewer pixels, then no polish on the floor.
    if (gap < 200) { slow = slow * 0.96 + gap * 0.04; if (++frames > 90 && slow > 27) { frames = 0; if (quality > 0.62) { quality *= 0.82; size(); } else if (mirrorOn.value) mirrorOn.value = 0; } }
    if (moving || dirty || !held) draw();
  }
  const resize = new ResizeObserver(size); resize.observe(host); size(); step(0); draw();
  if (still) for (const m of [starMaterial, flameMaterial, markMaterial]) m.uniforms.fade.value = 1;

  return {
    canvas,
    keys, walkTo, toBook, toPhone, hangUp, toStart, shut, intro,
    /** Straight inside, with no film. */
    skipTo: arrive,
    /** The rest of the way in, quickly. */
    skip() { if (film) film.rate = Math.max(film.rate, (1 - film.t) / 0.9); },
    /** Opens a book by its id, or the one you are looking at (the great book too). */
    take(id) {
      if (film) return false; const item = id ? kept.find(k => k.entry.id === id) : null; if (item) { take(item); return true; }
      const r = canvas.getBoundingClientRect(); aim(r.left + r.width / 2, r.top + r.height / 2); const hit = under(); let best = hit?.item || null; if (hit?.great) { toBook(); return true; } if (hit?.phone || (outside(me.z) && Math.hypot(me.x - BOX.x, me.z - BOX.z) < 3.2)) { toPhone(); return true; } if (outside(me.z)) return false;
      if (!best) { let near = 0.3; const ahead = camera.getWorldDirection(new T.Vector3()); for (const k of kept) { const to = k.home.position.clone().sub(camera.position); const far = to.length(); const off = to.normalize().angleTo(ahead); if (far < 5 && off < near) { near = off; best = k; } } }
      if (best) take(best); else if (Math.hypot(me.x, me.z - GREAT.z) < 5 && Math.cos(me.yaw) > 0.8 && me.z > GREAT.z) { toBook(); return true; } return Boolean(best);
    },
    hold(value) { held = still || value; dirty = true; },
    run(value) { if (value === running) return; running = value; if (value) { last = performance.now(); requestAnimationFrame(frame); } },
    /** For taking stills and for tests: put the eye somewhere and draw one frame there. */
    look(p) { Object.assign(me, p); want.yaw = me.yaw; want.pitch = me.pitch; trip = null; film = null; swing(p.door ?? 1); lit.value = p.lit ?? BACK - 4; inside = true; kindle(); step(0); draw(); },
    stats: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, ms: slow, quality, mirror: mirrorOn.value, cases: cases.length, books: kept.length, at: { ...me } }),
    dispose() { running = false; resize.disconnect(); renderer.dispose(); canvas.remove(); },
  };
}
