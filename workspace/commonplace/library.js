// The library: a night hall you walk through, drawn with three.js from code alone (no models, no pictures).
// Stone ribs hold no roof, so the galaxy and the aurora show between them. Each topic is a bay of shelves; each entry is
// a book standing face out on it, under a small star. commonplace.js makes one of these and owns everything that is not
// the picture: the gate, the open book's words, the buttons.
import * as T from './vendor/three.js';

const W = 5.1;            // from the middle of the hall to the front of the shelves, in metres
const BAY = 5.6;          // the length of one bay along the hall
const CASE = 4.5;         // the width of a bookcase inside its bay
const DEPTH = 0.42;       // how deep a shelf is
const ROW = 0.42;         // the height between shelves
const BASE = 0.3;         // the first shelf
const TIER = 4.0;         // the gallery's floor
const SPRING = 6.1;       // where the ribs leave the piers
const RISE = 6.4;         // how far they climb from there
const EYE = 1.64;
const BOOK = { w: 0.47, h: 0.66, d: 0.09 };
const PER_ROW = 6;
export const PER_BAY = PER_ROW * 2;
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

/** Topics into bays: a long topic takes more than one. [{ topic, name, entries }], in walking order. */
export function planBays(topics, perBay = PER_BAY) {
  return topics.flatMap((t, i) => {
    const parts = [];
    for (let at = 0; at < Math.max(1, t.entries.length); at += perBay) parts.push({ topic: t.id, name: t.name, colour: LEATHERS[i % LEATHERS.length], entries: t.entries.slice(at, at + perBay) });
    return parts;
  });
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
  box(x, y, z, w, h, d, grain = 1) {
    const g = new T.BoxGeometry(w, h, d); const uv = g.attributes.uv;
    const size = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let f = 0; f < 6; f++) for (let i = f * 4; i < f * 4 + 4; i++) uv.setXY(i, uv.getX(i) * size[f][0] * grain + x * 0.37 + z * 0.21, uv.getY(i) * size[f][1] * grain + y * 0.53);
    return this.add(g, new T.Matrix4().makeTranslation(x, y, z));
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
// Four spines side by side, light grey so each book's own colour tints them; the strip along the foot is the pages.
const spineMap = rnd => paint(512, 512, (g, w, h) => {
  for (let k = 0; k < 4; k++) {
    const x = k * 128; g.fillStyle = '#cfcfcf'; g.fillRect(x, 0, 128, 448);
    const shade = g.createLinearGradient(x, 0, x + 128, 0); shade.addColorStop(0, 'rgb(0 0 0 / .45)'); shade.addColorStop(0.35, 'rgb(255 255 255 / .16)'); shade.addColorStop(1, 'rgb(0 0 0 / .5)');
    g.fillStyle = shade; g.fillRect(x, 0, 128, 448);
    const bands = [[40, 70, 370, 400], [30, 120, 210, 300, 390], [60, 80, 220, 380], [26, 44, 404, 420]][k];
    for (const y of bands) { g.fillStyle = '#ffe9b0'; g.fillRect(x, y, 128, k === 1 ? 5 : 7); g.fillStyle = 'rgb(0 0 0 / .35)'; g.fillRect(x, y + 8, 128, 4); }
    g.fillStyle = '#f5dc9c';
    if (k === 0) for (let i = 0; i < 5; i++) g.fillRect(x + 34, 150 + i * 26, 60 - (i % 2) * 18, 9);
    if (k === 1) { g.beginPath(); g.arc(x + 64, 165, 20, 0, TAU); g.fill(); g.fillRect(x + 40, 235, 48, 8); g.fillRect(x + 46, 255, 36, 8); }
    if (k === 2) { g.fillStyle = 'rgb(0 0 0 / .5)'; g.fillRect(x + 12, 110, 104, 84); g.fillStyle = '#f5dc9c'; g.fillRect(x + 28, 130, 72, 8); g.fillRect(x + 36, 152, 56, 8); }
    if (k === 3) for (let i = 0; i < 9; i++) { g.save(); g.translate(x + 64, 90 + i * 34); g.rotate(Math.PI / 4); g.fillRect(-8, -8, 16, 16); g.restore(); }
  }
  g.fillStyle = '#e6d8b8'; g.fillRect(0, 448, w, 64);
  for (let i = 0; i < 200; i++) { g.fillStyle = `rgb(90 66 40 / ${rnd() * 0.3})`; g.fillRect(0, 448 + rnd() * 64, w, 1); }
});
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
const bannerMap = (name, colour) => paint(320, 720, (g, w, h) => {
  g.fillStyle = colour; g.fillRect(0, 0, w, h);
  const fold = g.createLinearGradient(0, 0, w, 0); for (let i = 0; i <= 8; i++) fold.addColorStop(i / 8, i % 2 ? 'rgb(255 255 255 / .07)' : 'rgb(0 0 0 / .22)'); g.fillStyle = fold; g.fillRect(0, 0, w, h);
  g.strokeStyle = g.fillStyle = GOLD; g.lineWidth = 5; g.beginPath(); g.moveTo(16, 0); g.lineTo(16, h - 116); g.lineTo(w / 2, h - 26); g.lineTo(w - 16, h - 116); g.lineTo(w - 16, 0); g.stroke();
  constellation(g, name, w / 2, 150, 112, 2.5);
  g.textAlign = 'center'; g.textBaseline = 'middle'; let size = 60; do { g.font = `600 ${size}px ${SERIF}`; size -= 2; } while (name.split(' ').some(p => g.measureText(p).width > w - 62));
  const words = name.split(' '); words.forEach((p, i) => g.fillText(p, w / 2, 360 + (i - (words.length - 1) / 2) * 70));
  star(g, w / 2, 520, 30, 8);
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
float snow=smoothstep(.5,.62,fbm(vec3(a*9.,n.y*22.,1.)))*smoothstep(.07,.16,n.y);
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
const pointMaterial = (map, time, { fade = 0, fog = true } = {}) => new T.ShaderMaterial({
  transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { map: { value: map }, time, scale: { value: 800 }, fade: { value: fade } },
  vertexShader: `attribute float size,phase;attribute vec3 tint;varying vec3 c;uniform float time,scale,fade;void main(){vec4 v=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*v;
float w=.82+.18*sin(time*(2.+phase*3.)+phase*40.)*sin(time*(1.1+phase)+phase*9.);c=tint*mix(1.,w,1.-fade);gl_PointSize=${fog ? 'size*scale/max(.4,-v.z)' : 'size*scale/800.'};}`,
  fragmentShader: 'uniform sampler2D map;varying vec3 c;void main(){gl_FragColor=vec4(c*texture2D(map,gl_PointCoord).a,1.);}',
});
function points(list, material) {
  const g = new T.BufferGeometry(); const take = (key, n) => new T.BufferAttribute(new Float32Array(list.flatMap(p => p[key])), n);
  g.setAttribute('position', take('at', 3)); g.setAttribute('tint', take('tint', 3)); g.setAttribute('size', take('size', 1)); g.setAttribute('phase', take('phase', 1));
  const mesh = new T.Points(g, material); mesh.frustumCulled = false; return mesh;
}

// ---- The books that fill the shelves ----
// One book, one metre each way: a rounded spine towards +z, its sides and its top. variant: which spine it shows.
function spineGeometry(variant) {
  const profile = [[-0.5, -0.5], [-0.5, 0.34], [-0.36, 0.45], [-0.13, 0.5], [0.13, 0.5], [0.36, 0.45], [0.5, 0.34], [0.5, -0.5]];
  const position = []; const normal = []; const uv = []; const index = [];
  const u = x => (variant + 0.04 + (x + 0.5) * 0.92) / 4; const quad = () => { const at = position.length / 3; return [at, at + 1, at + 2, at, at + 2, at + 3]; };
  for (let i = 0; i < profile.length - 1; i++) {
    const [x1, z1] = profile[i]; const [x2, z2] = profile[i + 1]; const side = i === 0 || i === profile.length - 2;
    index.push(...quad());
    position.push(x1, 0, z1, x2, 0, z2, x2, 1, z2, x1, 1, z1);
    const n = (x, z) => (side ? [Math.sign(x), 0, 0] : new T.Vector3(x * 1.5, 0, Math.max(0.35, z)).normalize().toArray());
    normal.push(...n(x1, z1), ...n(x2, z2), ...n(x2, z2), ...n(x1, z1));
    if (side) uv.push(u(-0.45), 0.13, u(-0.42), 0.13, u(-0.42), 0.14, u(-0.45), 0.14); else uv.push(u(x1), 0.128, u(x2), 0.128, u(x2), 0.998, u(x1), 0.998);
  }
  index.push(...quad());
  position.push(-0.44, 0.97, 0.4, 0.44, 0.97, 0.4, 0.44, 0.97, -0.5, -0.44, 0.97, -0.5); for (let i = 0; i < 4; i++) normal.push(0, 1, 0); uv.push(0.1, 0.02, 0.9, 0.02, 0.9, 0.1, 0.1, 0.1);
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(position), 3)); g.setAttribute('normal', new T.BufferAttribute(new Float32Array(normal), 3)); g.setAttribute('uv', new T.BufferAttribute(new Float32Array(uv), 2)); g.setIndex(index); return g;
}
const BINDINGS = ['#2c2358', '#1d2f5e', '#3d1f3f', '#4a2320', '#173f42', '#20402f', '#4b3420', '#26222f', '#5a4327', '#31255f', '#14323f', '#54304a', '#6b5a3c'];

/**
 * topics: [{ id, name, entries: [{ id, title, person }] }]. host: the element the canvas goes into.
 * still: no motion of its own (reduced motion). lite: a phone, or a machine that asked for less.
 * on: { hover(entry | null, point), open(entry), opened(entry), closed(), walk(topicId | null) }.
 */
export function createLibrary({ host, topics, still = false, lite = false, on = {} }) {
  const bays = planBays(topics);
  const perSide = Math.max(4, Math.ceil(bays.length / 2) + 1);
  const LENGTH = perSide * BAY; const BACK = -LENGTH; const FRONT = 6.4;
  const rnd = random(1609);
  const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  const canvas = renderer.domElement; canvas.className = 'cp-canvas'; host.append(canvas);
  const scene = new T.Scene(); scene.fog = new T.FogExp2('#0d0b22', 0.016);
  const camera = new T.PerspectiveCamera(60, 1, 0.05, 400); camera.rotation.order = 'YXZ';
  const time = { value: 0 };

  // Sky.
  const cube = new T.WebGLCubeRenderTarget(lite ? 512 : 1024, { type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter });
  const skyScene = new T.Scene(); const dome = new T.Mesh(new T.SphereGeometry(50, 48, 32), skyMaterial()); skyScene.add(dome);
  const tone = renderer.toneMapping; renderer.toneMapping = 0;
  new T.CubeCamera(0.1, 100, cube).update(renderer, skyScene); renderer.toneMapping = tone;
  const pmrem = new T.PMREMGenerator(renderer); scene.environment = pmrem.fromCubemap(cube.texture).texture; scene.environmentIntensity = 1.7; pmrem.dispose();
  scene.background = cube.texture; scene.backgroundIntensity = 1.25;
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
  const wax = new T.MeshStandardMaterial({ color: '#efe2c6', emissive: '#ff9f4a', emissiveIntensity: 0.34, roughness: 0.6 });
  const timber = new Batch(); const masonry = new Batch(); const metal = new Batch(); const candles = []; const flames = [];
  const flame = (x, y, z, s = 1) => { flames.push({ at: [x, y, z], size: [0.17 * s], phase: [rnd()], tint: [3.4, 2.2, 1.0] }, { at: [x, y, z], size: [1.35 * s], phase: [rnd()], tint: [0.5, 0.22, 0.065] }); };

  // Stone: the walls, the piers, the ribs.
  const zOf = i => -i * BAY; // the pier in front of bay i
  for (const s of [-1, 1]) {
    masonry.box(s * (W + DEPTH + 0.35), 4.4, (FRONT + BACK) / 2, 0.6, 8.8, FRONT - BACK + 1);
    masonry.box(s * (W + 0.42), 8.86, (FRONT + BACK) / 2, 1.0, 0.24, FRONT - BACK + 1); masonry.box(s * (W + 0.36), 8.62, (FRONT + BACK) / 2, 0.8, 0.24, FRONT - BACK + 1);
    masonry.box(s * (W + 0.1), 4.3, (FRONT + 0) / 2, 0.9, 8.6, FRONT);
  }
  const shaft = (x, z, r, y0, y1) => { const g = new T.CylinderGeometry(r, r, y1 - y0, 10, 1, true); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * r * 6, uv.getY(i) * (y1 - y0)); masonry.add(g, new T.Matrix4().makeTranslation(x, (y0 + y1) / 2, z)); };
  const ring = (x, z, r, y, h) => masonry.add(new T.CylinderGeometry(r, r * 0.86, h, 12), new T.Matrix4().makeTranslation(x, y, z));
  const tube = (list, r) => masonry.add(new T.TubeGeometry(new T.CatmullRomCurve3(list.map(p => new T.Vector3(...p))), list.length * 2, r, 7));
  const half = W - 0.12;
  for (let i = 0; i <= perSide; i++) {
    const z = zOf(i);
    for (const s of [-1, 1]) {
      masonry.box(s * (W + 0.16), 4.4, z, 0.92, 8.8, 0.78); masonry.box(s * (W + 0.1), 0.2, z, 1.16, 0.4, 1.02); masonry.box(s * (W + 0.12), 0.45, z, 1.04, 0.1, 0.9);
      shaft(s * (W - 0.34), z, 0.15, 0.4, SPRING); shaft(s * (W - 0.26), z - 0.26, 0.09, 0.4, SPRING); shaft(s * (W - 0.26), z + 0.26, 0.09, 0.4, SPRING);
      for (const y of [0.52, TIER + 0.1, SPRING]) { ring(s * (W - 0.34), z, 0.24, y, 0.14); ring(s * (W - 0.26), z - 0.26, 0.15, y, 0.12); ring(s * (W - 0.26), z + 0.26, 0.15, y, 0.12); }
      // A sconce on each pier.
      metal.box(s * (W - 0.6), 2.62, z, 0.3, 0.03, 0.03); metal.add(new T.CylinderGeometry(0.085, 0.045, 0.05, 12), new T.Matrix4().makeTranslation(s * (W - 0.74), 2.65, z));
      candles.push([s * (W - 0.74), 2.68, z, 0.19]); flame(s * (W - 0.74), 2.925, z, 1.25);
    }
    const arch = archPoints(half, RISE);
    tube(arch.map(([x, y]) => [x, SPRING + y, z]), 0.17); tube(arch.map(([x, y]) => [x * 0.975, SPRING + y * 0.975, z]), 0.085);
    if (i < perSide) {
      // The crossing ribs from pier to pier, and the ridge that joins the points.
      const cross = archPoints(half, RISE);
      for (const s of [-1, 1]) tube(cross.map(([x, y]) => [x * s, SPRING + y, z - BAY * (0.5 + x / (2 * half))]), 0.095);
      tube(Array.from({ length: 5 }, (_, k) => [0, SPRING + RISE, z - (BAY * k) / 4]), 0.085);
      metal.add(new T.SphereGeometry(0.19, 14, 10), new T.Matrix4().makeTranslation(0, SPRING + RISE - 0.12, z - BAY / 2));
    }
    metal.add(new T.SphereGeometry(0.15, 14, 10), new T.Matrix4().makeTranslation(0, SPRING + RISE - 0.2, z));
  }
  // The end wall: a tall pointed window onto the peaks, with its tracery.
  const wall = new T.Shape(); wall.moveTo(-W - 1, 0); wall.lineTo(W + 1, 0); wall.lineTo(W + 1, 9); archPoints(W + 1, 5.4).reverse().forEach(([x, y]) => wall.lineTo(x, 9 + y)); wall.closePath();
  const hole = new T.Path(); hole.moveTo(-2.9, 1.7); hole.lineTo(2.9, 1.7); hole.lineTo(2.9, 5.6); archPoints(2.9, 4.6).reverse().forEach(([x, y]) => hole.lineTo(x, 5.6 + y)); hole.closePath(); wall.holes.push(hole);
  masonry.add(new T.ExtrudeGeometry(wall, { depth: 0.7, bevelEnabled: false }), new T.Matrix4().makeTranslation(0, 0, BACK - 0.75));
  const wz = BACK - 0.35; const bar = list => tube(list.map(([x, y]) => [x, y, wz]), 0.06);
  for (const x of [-0.97, 0.97]) masonry.box(x, 4.15, wz, 0.13, 4.9, 0.2);
  for (const x of [-1.935, 0, 1.935]) bar(archPoints(0.9, 1.35, 8).map(([a, y]) => [x + a, 5.5 + y]));
  bar([...archPoints(2.9, 4.6)].map(([x, y]) => [x, 5.6 + y]));
  for (const [x, y, r] of [[0, 8.35, 0.86], [-1.12, 7.1, 0.42], [1.12, 7.1, 0.42]]) { masonry.add(new T.TorusGeometry(r, 0.055, 8, 40), new T.Matrix4().makeTranslation(x, y, wz)); for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU; if (r > 0.5) masonry.add(new T.TorusGeometry(r * 0.3, 0.032, 6, 18), new T.Matrix4().makeTranslation(x + Math.cos(a) * r * 0.66, y + Math.sin(a) * r * 0.66, wz)); } }
  masonry.box(0, 1.66, BACK + 0.08, 6.4, 0.16, 0.6);
  // The wall behind you, with its door.
  masonry.box(0, 4.4, FRONT + 0.4, W * 2 + 2, 8.8, 0.7);
  for (const s of [-1, 1]) for (let k = 0; k < 5; k++) timber.box(s * (0.14 + k * 0.27), 1.75, FRONT, 0.25, 3.5 - k * k * 0.05, 0.1);

  // Wood: the bookcases, both floors, and the gallery between them.
  const places = []; // where each kept book stands
  const fillers = [[], [], [], []];
  const fill = (s, y, from, to, tall, thick, leftovers = true) => {
    let at = from; const m = new T.Matrix4(); const q = new T.Quaternion(); const e = new T.Vector3(0, 1, 0);
    while (at < to - 0.02) {
      const run = rnd(); if (leftovers && run < 0.018) { at += 0.08 + rnd() * 0.16; continue; }
      const w = thick * (0.55 + rnd() * 0.95); if (at + w > to) break;
      const h = Math.min(tall - 0.035, tall * (0.62 + rnd() * 0.32)); const d = 0.24 + rnd() * 0.1;
      const lean = leftovers && run > 0.985 ? (rnd() - 0.5) * 0.2 : 0;
      q.setFromAxisAngle(e, -s * Math.PI / 2); if (lean) q.multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), lean));
      m.compose(new T.Vector3(s * (W + 0.03 + d / 2 + rnd() * 0.035), y, at + w / 2), q, new T.Vector3(w * 0.97, h, d));
      const colour = new T.Color(BINDINGS[(rnd() * BINDINGS.length) | 0]).multiplyScalar(0.75 + rnd() * 0.75);
      fillers[(rnd() * 4) | 0].push([m.clone(), colour]); at += w + (lean ? 0.03 : 0.002);
    }
  };
  const rows = 8; const upperRows = 7;
  for (let i = 0; i < perSide; i++) for (const s of [-1, 1]) {
    const mid = zOf(i) - BAY / 2; const from = mid - CASE / 2; const to = mid + CASE / 2; const x = s * (W + DEPTH / 2);
    const bay = bays[i * 2 + (s < 0 ? 0 : 1)]; const cols = bay?.entries.length || 0; const niches = Math.ceil(cols / PER_ROW);
    for (const z of [from - 0.06, to + 0.06]) { timber.box(x, TIER / 2, z, DEPTH, TIER, 0.12); timber.box(s * (W - 0.03), TIER / 2, z, 0.08, TIER, 0.2); timber.box(x, TIER + 1.75, z, DEPTH, 3.5, 0.1); }
    timber.box(s * (W + DEPTH - 0.01), TIER / 2, mid, 0.04, TIER, CASE); timber.box(s * (W + DEPTH - 0.01), TIER + 1.7, mid, 0.04, 3.4, CASE);
    timber.box(x - s * 0.04, 0.13, mid, DEPTH + 0.1, 0.26, CASE + 0.3); timber.box(x - s * 0.05, TIER - 0.17, mid, DEPTH + 0.14, 0.12, CASE + 0.34); timber.box(x - s * 0.03, TIER - 0.32, mid, DEPTH + 0.08, 0.2, CASE + 0.24);
    timber.box(x - s * 0.04, TIER + 3.42, mid, DEPTH + 0.12, 0.16, CASE + 0.3);
    for (let r = 0; r < rows; r++) {
      const y = BASE + r * ROW; const niche = r >= 2 && r < 2 + niches * 2; const second = niche && r % 2 === 1;
      if (!second) timber.box(x, y - 0.018, mid, DEPTH, 0.036, CASE);
      if (second) continue;
      if (!niche) { fill(s, y, from, to, ROW, 0.056); continue; }
      const row = bay.entries.slice(((r - 2) / 2) * PER_ROW, ((r - 2) / 2 + 1) * PER_ROW); const pitch = CASE / PER_ROW * (row.length < 4 ? 1.12 : 0.985); const wide = row.length * pitch;
      if (wide < CASE - 0.3) { fill(s, y, from, mid - wide / 2 - 0.05, ROW * 1.86, 0.075); fill(s, y, mid + wide / 2 + 0.05, to, ROW * 1.86, 0.075); }
      row.forEach((entry, k) => places.push({ entry, bay, s, y, z: mid + s * ((k - (row.length - 1) / 2) * pitch) }));
    }
    for (let r = 0; r < upperRows; r++) { const y = TIER + 0.32 + r * ROW; timber.box(x, y - 0.018, mid, DEPTH, 0.036, CASE); if (r < upperRows) fill(s, y, from, to, ROW, lite ? 0.11 : 0.078); }
    // The gallery and its rail.
    timber.box(s * (W - 0.42), TIER + 0.06, mid, 0.94, 0.12, BAY - 0.5); timber.box(s * (W - 0.86), TIER - 0.02, mid, 0.07, 0.24, BAY - 0.5);
    timber.box(s * (W - 0.84), TIER + 1.0, mid, 0.09, 0.07, BAY - 0.5); timber.box(s * (W - 0.84), TIER + 0.24, mid, 0.05, 0.05, BAY - 0.5);
    for (let k = 0; k <= 16; k++) metal.add(new T.CylinderGeometry(0.014, 0.014, 0.76, 6), new T.Matrix4().makeTranslation(s * (W - 0.84), TIER + 0.62, mid + (k / 16 - 0.5) * (BAY - 0.7)));
  }
  // Ladders on rails, one here and there.
  for (const [i, s, off] of [[1, 1, 1.55], [2, -1, -1.6], [0, -1, 1.75]]) { if (i >= perSide) continue; const z = zOf(i) - BAY / 2 + off; const m = new T.Matrix4(); for (const dz of [-0.2, 0.2]) { m.makeRotationZ(s * -0.17).setPosition(s * (W - 0.34), 1.78, z + dz); timber.add(new T.BoxGeometry(0.05, 3.62, 0.04), m); } for (let k = 1; k < 11; k++) timber.box(s * (W - 0.34 - 0.305 + k * 0.0555), k * 0.32, z, 0.03, 0.03, 0.4); metal.box(s * (W - 0.05), 3.42, z, 0.03, 0.03, 2.2); }

  // Reading tables down the middle, at the piers, so you can cross between them at each bay.
  const blocks = [];
  const tableAt = Array.from({ length: perSide - 1 }, (_, i) => zOf(i + 1)).filter((_, i) => i < perSide - 2);
  const papers = new T.MeshStandardMaterial({ color: '#d8c9a4', roughness: 0.9 }); const paper = new Batch();
  const shades = new Batch();
  for (const z of tableAt) {
    timber.box(0, 0.76, z, 1.15, 0.06, 2.3); timber.box(0, 0.68, z, 1.0, 0.1, 2.1); for (const a of [-1, 1]) { timber.box(0, 0.33, z + a * 0.85, 0.62, 0.62, 0.09); timber.box(0, 0.04, z + a * 0.85, 0.86, 0.08, 0.16); } timber.box(0, 0.2, z, 0.1, 0.09, 1.7);
    for (const a of [-1, 1]) {
      const lz = z + a * 0.62; metal.add(new T.CylinderGeometry(0.09, 0.11, 0.035, 18), new T.Matrix4().makeTranslation(0, 0.81, lz)); metal.add(new T.CylinderGeometry(0.014, 0.014, 0.34, 8), new T.Matrix4().makeTranslation(0, 0.98, lz));
      const g = new T.CylinderGeometry(0.075, 0.17, 0.12, 20, 1, true); shades.add(g, new T.Matrix4().makeTranslation(0, 1.17, lz)); flame(0, 1.1, lz, 0.8);
      // An open book beside each lamp, and a small pile.
      for (const side of [-1, 1]) { const m = new T.Matrix4().makeRotationZ(side * 0.12).setPosition(a * 0.3 + side * 0.1, 0.815, z + a * 0.18); paper.add(new T.BoxGeometry(0.2, 0.025, 0.28), m); }
      for (let k = 0; k < 3; k++) { const c = new T.Matrix4().makeRotationY(rnd() * 0.7 - 0.35); c.multiply(new T.Matrix4().makeRotationX(-Math.PI / 2)); c.scale(new T.Vector3(0.2 + rnd() * 0.05, 0.26 + rnd() * 0.05, 0.045)); c.setPosition(-a * 0.32, 0.79 + k * 0.047, z + a * 0.4); fillers[k].push([new T.Matrix4().makeTranslation(0, 0, 0).multiply(c), new T.Color(BINDINGS[(rnd() * BINDINGS.length) | 0])]); }
    }
    blocks.push({ x: 0.98, z0: z - 1.55, z1: z + 1.55, z });
  }
  // The celestial globe under the window: brass rings round a dark sphere with the same stars on it.
  const gz = BACK + 2.5; const globe = new T.Group(); globe.position.set(0, 1.72, gz);
  const ball = new T.Mesh(new T.SphereGeometry(0.62, 48, 32), new T.MeshStandardMaterial({ roughness: 0.35, metalness: 0.15, map: paint(1024, 512, (g, w, h) => { g.fillStyle = '#171347'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgb(217 184 114 / .4)'; for (let i = 0; i < 12; i++) { g.beginPath(); g.moveTo((i * w) / 12, 0); g.lineTo((i * w) / 12, h); g.stroke(); } for (let i = 1; i < 6; i++) { g.beginPath(); g.moveTo(0, (i * h) / 6); g.lineTo(w, (i * h) / 6); g.stroke(); } g.fillStyle = g.strokeStyle = GOLD; for (let i = 0; i < 9; i++) constellation(g, `globe ${i}`, 70 + i * 108, h * (0.3 + 0.4 * rnd()), 66, 1.4); }) }));
  globe.add(ball); const rings = [[0.8, 0, 0, 0.022], [0.86, Math.PI / 2, 0, 0.026], [0.74, 0.41, 0.5, 0.015]].map(([r, a, b, t]) => { const m = new T.Mesh(new T.TorusGeometry(r, t, 10, 72), brass); m.rotation.set(a, b, 0); globe.add(m); return m; });
  scene.add(globe);
  metal.add(new T.CylinderGeometry(0.05, 0.09, 0.56, 14), new T.Matrix4().makeTranslation(0, 0.6, gz)); masonry.add(new T.CylinderGeometry(0.62, 0.72, 0.16, 28), new T.Matrix4().makeTranslation(0, 0.24, gz)); masonry.add(new T.CylinderGeometry(1.02, 1.1, 0.16, 32), new T.Matrix4().makeTranslation(0, 0.08, gz)); metal.add(new T.CylinderGeometry(0.2, 0.34, 0.08, 20), new T.Matrix4().makeTranslation(0, 0.36, gz));
  blocks.push({ x: 1.5, z0: gz - 1.5, z1: gz + 1.6, z: gz });

  // Banners over the gallery rail: what each bay holds, readable from down the hall.
  bays.forEach((bay, i) => {
    if (bays.findIndex(b => b.topic === bay.topic) !== i) return;
    const s = i % 2 ? 1 : -1; const z = zOf(i >> 1) - BAY / 2; const w = 0.98; const h = 2.2;
    const shape = new T.Shape(); shape.moveTo(-w / 2, 0); shape.lineTo(w / 2, 0); shape.lineTo(w / 2, -h + 0.3); shape.lineTo(0, -h); shape.lineTo(-w / 2, -h + 0.3); shape.closePath();
    const g = new T.ShapeGeometry(shape); const uv = g.attributes.uv; const p = g.attributes.position; for (let k = 0; k < uv.count; k++) uv.setXY(k, p.getX(k) / w + 0.5, 1 + p.getY(k) / h);
    const map = bannerMap(bay.name, bay.colour); const cloth = new T.MeshStandardMaterial({ map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.32, roughness: 0.95 });
    for (const face of [0, Math.PI]) { const mesh = new T.Mesh(g, cloth); mesh.position.set(s * (W - 1.46), TIER + 2.35, z + (face ? -0.006 : 0.006)); mesh.rotation.y = face; mesh.castShadow = true; scene.add(mesh); }
    metal.add(new T.CylinderGeometry(0.018, 0.018, 1.7, 8), new T.Matrix4().makeRotationZ(Math.PI / 2).setPosition(s * (W - 1.18), TIER + 2.37, z)); metal.add(new T.SphereGeometry(0.045, 10, 8), new T.Matrix4().makeTranslation(s * (W - 2.04), TIER + 2.37, z));
  });

  // Two star charts on the bare walls by the door.
  for (const s of [-1, 1]) {
    const chart = paint(1024, 1024, (g, w, h) => { g.fillStyle = '#161240'; g.fillRect(0, 0, w, h); speckle(g, w, h, rnd, 5000, ['rgb(0 0 0 / .2)', 'rgb(160 150 255 / .05)'], 5); g.strokeStyle = g.fillStyle = GOLD; g.lineWidth = 10; g.strokeRect(26, 26, w - 52, h - 52); g.lineWidth = 2; g.strokeRect(46, 46, w - 92, h - 92); g.globalAlpha = 0.5; for (const r of [130, 250, 370, 430]) { g.beginPath(); g.arc(w / 2, h / 2, r, 0, TAU); g.stroke(); } for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU; g.beginPath(); g.moveTo(w / 2 + Math.cos(a) * 130, h / 2 + Math.sin(a) * 130); g.lineTo(w / 2 + Math.cos(a) * 430, h / 2 + Math.sin(a) * 430); g.stroke(); } g.globalAlpha = 1; for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + s; constellation(g, `chart ${s} ${i}`, w / 2 + Math.cos(a) * 300, h / 2 + Math.sin(a) * 300, 105, 3); } star(g, w / 2, h / 2, 96, 8); });
    const hang = new T.Mesh(new T.PlaneGeometry(3.3, 3.3), new T.MeshStandardMaterial({ map: chart, roughness: 0.95, emissive: '#ffffff', emissiveMap: chart, emissiveIntensity: 0.2 })); hang.position.set(s * (W - 0.37), 2.75, FRONT / 2 - 0.1); hang.rotation.y = -s * Math.PI / 2; hang.receiveShadow = true; scene.add(hang);
    metal.add(new T.CylinderGeometry(0.03, 0.03, 3.7, 10), new T.Matrix4().makeRotationX(Math.PI / 2).setPosition(s * (W - 0.4), 4.42, FRONT / 2 - 0.1));
  }

  // Candles in the air.
  const floating = []; for (let i = 0; i < (lite ? 40 : 84); i++) { const side = rnd() < 0.5 ? -1 : 1; floating.push({ x: side * (0.5 + rnd() * 2.7), y: 3.5 + rnd() * 3.6, z: FRONT - 3 - rnd() * (FRONT - 3 - BACK - 2.4), h: 0.16 + rnd() * 0.16, phase: rnd() }); }
  const candleMesh = new T.InstancedMesh(new T.CylinderGeometry(0.026, 0.028, 1, 10), wax, candles.length + floating.length); candleMesh.frustumCulled = false; const cm = new T.Matrix4();
  candles.forEach(([x, y, z, h], i) => candleMesh.setMatrixAt(i, cm.makeScale(1, h, 1).setPosition(x, y + h / 2, z)));
  const firstFloating = flames.length; for (const c of floating) flame(c.x, c.y, c.z, 1);
  scene.add(candleMesh);
  const flameMaterial = pointMaterial(glow, time); const flamePoints = points(flames, flameMaterial); scene.add(flamePoints);
  const bob = () => {
    const at = flamePoints.geometry.attributes.position;
    floating.forEach((c, i) => { const y = c.y + Math.sin(time.value * 0.5 + c.phase * TAU) * 0.07; candleMesh.setMatrixAt(candles.length + i, cm.makeScale(1, c.h, 1).setPosition(c.x, y, c.z)); at.setY(firstFloating + i * 2, y + c.h / 2 + 0.05); at.setY(firstFloating + i * 2 + 1, y + c.h / 2 + 0.05); });
    candleMesh.instanceMatrix.needsUpdate = true; at.needsUpdate = true;
  };
  bob();

  // Everything merged, and the shelved books.
  scene.add(masonry.mesh(stone), timber.mesh(wood), metal.mesh(brass), paper.mesh(papers));
  const shade = shades.mesh(new T.MeshStandardMaterial({ color: '#0f5a46', emissive: '#1fae84', emissiveIntensity: 0.55, roughness: 0.3, side: T.DoubleSide })); shade.castShadow = false; scene.add(shade);
  const binding = new T.MeshStandardMaterial({ map: spineMap(rnd), roughness: 0.66 });
  fillers.forEach((list, variant) => { const mesh = new T.InstancedMesh(spineGeometry(variant), binding, list.length); list.forEach(([m, c], i) => { mesh.setMatrixAt(i, m); mesh.setColorAt(i, c); }); mesh.receiveShadow = true; mesh.frustumCulled = false; scene.add(mesh); });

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
outgoingLight+=seen*(.07+.62*pow(1.-facing,3.))*mirrorOn;
#include <opaque_fragment>`);
  };
  const floor = new T.Mesh(new T.PlaneGeometry(W * 2 + 1, FRONT - BACK), floorMaterial); floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, (FRONT + BACK) / 2); floor.receiveShadow = true; scene.add(floor);
  const cloth = runnerMap(); cloth.repeat.set(1, (FRONT - BACK - 4) / 3.4);
  const runner = new T.Mesh(new T.PlaneGeometry(1.7, FRONT - BACK - 4), new T.MeshStandardMaterial({ map: cloth, roughness: 1 })); runner.rotation.x = -Math.PI / 2; runner.position.set(0, 0.006, (FRONT + BACK) / 2 + 1); runner.receiveShadow = true; scene.add(runner);

  // Light: cold from the sky, warm from the candles.
  scene.add(new T.HemisphereLight('#6f74d8', '#2a1a12', 0.55));
  const moon = new T.DirectionalLight('#9fb2ff', 1.5); moon.position.set(9, 26, BACK * 0.5 - 14); moon.target.position.set(-1, 0, BACK * 0.5 + 3); scene.add(moon, moon.target);
  moon.castShadow = true; moon.shadow.mapSize.set(2048, 2048); Object.assign(moon.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 70 }); moon.shadow.bias = -0.0006; moon.shadow.normalBias = 0.04;
  const lamps = []; const lampCount = Math.min(lite ? 4 : 7, perSide + 1);
  for (let i = 0; i < lampCount; i++) { const l = new T.PointLight('#ffb27a', 52, 15, 1.7); l.position.set(0, 3.0, 1.4 - (i * (LENGTH - 0.6)) / (lampCount - 1)); l.userData.base = 52; scene.add(l); lamps.push(l); }

  // The kept books: covers face out, each with a star over it.
  const kept = []; const targets = [];
  const pageMaterial = new T.MeshStandardMaterial({ color: '#e9dcbb', roughness: 0.95, emissive: '#e9dcbb', emissiveIntensity: 0.12 });
  for (const { entry, bay, s, y, z } of places) {
    const map = coverMap(entry, bay.colour); const face = new T.MeshStandardMaterial({ map, color: '#8e8aa8', roughness: 0.7, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.36 }); const hide = new T.MeshStandardMaterial({ color: bay.colour, roughness: 0.6 });
    const book = new T.Group(); const { w, h, d } = BOOK;
    const back = new T.Mesh(new T.BoxGeometry(w, h, 0.012), hide); back.position.z = -d / 2; const spine = new T.Mesh(new T.BoxGeometry(0.014, h, d), hide); spine.position.x = -w / 2;
    const block = new T.Mesh(new T.BoxGeometry(w - 0.03, h - 0.03, d - 0.018), pageMaterial); const hinge = new T.Group(); hinge.position.set(-w / 2, 0, d / 2);
    const front = new T.Mesh(new T.BoxGeometry(w, h, 0.012), [hide, hide, hide, hide, face, pageMaterial]); front.position.x = w / 2; hinge.add(front); book.add(back, spine, block, hinge);
    // Leaning back a little against the shelf, facing the hall.
    const home = { position: new T.Vector3(s * (W + 0.12), y + h / 2 + 0.004, z), rotation: new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), -s * Math.PI / 2).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), -0.1)) };
    book.position.copy(home.position); book.quaternion.copy(home.rotation); scene.add(book);
    const item = { entry, s, home, book, hinge, face, lift: 0 }; for (const mesh of [back, spine, block, front]) { mesh.userData.item = item; targets.push(mesh); } kept.push(item);
  }
  const markMaterial = pointMaterial(glow, time); const marks = kept.length ? points(kept.flatMap(({ home, s }) => { const at = [home.position.x - s * 0.16, home.position.y + BOOK.h / 2 + 0.055, home.position.z]; const phase = [rnd()]; return [{ at, size: [0.12], phase, tint: [1.6, 2.9, 2.5] }, { at, size: [0.72], phase, tint: [0.09, 0.42, 0.32] }]; }), markMaterial) : null; if (marks) scene.add(marks);
  renderer.shadowMap.needsUpdate = true;

  // ---- Standing, looking and walking ----
  const me = { x: 0, z: 4.6, yaw: 0, pitch: 0.13 }; const want = { yaw: 0, pitch: 0.13 }; const pace = { x: 0, z: 0 };
  const keys = { ahead: 0, side: 0, turn: 0, tilt: 0 }; let trip = null; let inside = false; let held = still; let open = null; let hover = null; let running = false; let dirty = true; let clock = 0; let quality = 1; let slow = 0; let frames = 0;
  const free = (x, z) => { x = clamp(x, -W + 0.85, W - 0.85); z = clamp(z, BACK + 0.9, FRONT - 0.9); for (const b of blocks) if (Math.abs(x) < b.x && z > b.z0 && z < b.z1) { const out = b.x - Math.abs(x); const ahead = Math.min(z - b.z0, b.z1 - z); if (out <= ahead) x = (x < 0 ? -1 : 1) * b.x; else z = z - b.z0 < b.z1 - z ? b.z0 : b.z1; } return [x, z]; };
  // From here to there, keeping to the lane beside the tables and crossing only at a bay's middle.
  function go(x, z, yaw, pitch = 0, done) {
    [x, z] = free(x, z); if (still) { Object.assign(me, { x, z, yaw, pitch }); Object.assign(want, { yaw, pitch }); trip = null; dirty = true; done?.(); return; }
    const from = new T.Vector3(me.x, 0, me.z); const to = new T.Vector3(x, 0, z); const list = [from]; const lane = 2.5; const long = Math.abs(z - me.z) > 2.2; const side = Math.abs(me.x) > 0.9 ? Math.sign(me.x) : Math.sign(x) || 1;
    if (long) { const step = Math.sign(z - me.z) * Math.min(1.5, Math.abs(z - me.z) * 0.3); list.push(new T.Vector3(side * lane, 0, me.z + step), new T.Vector3(side * lane, 0, z - step * 0.6)); }
    list.push(to); const path = new T.CatmullRomCurve3(list, false, 'centripetal'); const length = path.getLength();
    trip = { path, length, t: 0, for: clamp(length / 3.6, 0.7, 4.2), yaw0: me.yaw, pitch0: me.pitch, yaw, pitch, done };
  }
  const faceBay = i => { const s = i % 2 ? 1 : -1; go(s * (W - 2.75), zOf(i >> 1) - BAY / 2, -s * Math.PI / 2, -0.03); };
  const walkTo = topic => { const i = bays.findIndex(b => b.topic === topic); if (i >= 0) { shut(); faceBay(i); on.walk?.(topic); } };

  const ray = new T.Raycaster(); const at = new T.Vector2();
  const aim = (px, py) => { const r = canvas.getBoundingClientRect(); at.set(((px - r.left) / r.width) * 2 - 1, 1 - ((py - r.top) / r.height) * 2); camera.updateMatrixWorld(); ray.setFromCamera(at, camera); };
  const bookUnder = () => ray.intersectObjects(targets, false).find(h => h.distance < 14)?.object.userData.item || null;
  function press(px, py) {
    if (open) return; aim(px, py); const item = bookUnder(); if (item) { take(item); return; }
    const { origin: o, direction: d } = ray.ray;
    const side = Math.sign(d.x) || 1; const wallT = (side * W - o.x) / (d.x || 1e-6); const floorT = d.y < -1e-3 ? -o.y / d.y : Infinity;
    if (floorT < wallT && floorT < 30) { const x = o.x + d.x * floorT; const z = o.z + d.z * floorT; go(x, z, still || Math.hypot(x - me.x, z - me.z) < 1 ? me.yaw : Math.atan2(-(x - me.x), -(z - me.z)), 0.02); on.walk?.(null); return; }
    if (wallT < 40) { const z = o.z + d.z * wallT; const i = Math.floor(-z / BAY); if (i >= 0 && i < perSide) { const n = i * 2 + (side > 0 ? 1 : 0); faceBay(n); on.walk?.(bays[n]?.topic || null); } }
  }
  function take(item) {
    if (open?.item === item) return; if (open) { open.item.t = open.t; open.item.book.visible = true; putBack(open.item); } setHover(null); const { s, home } = item;
    open = { item, t: 0, state: 'walking' }; on.open?.(item.entry); item.lift = Math.max(item.lift, 0.001);
    go(home.position.x - s * 1.85, home.position.z, -s * Math.PI / 2, clamp(Math.atan2(home.position.y - EYE, 1.85), -0.3, 0.2), () => { if (open?.item === item) { open.state = 'opening'; if (still) open.t = 1; } });
  }
  const returning = new Set(); const putBack = item => { returning.add(item); };
  function shut() { if (!open) return; const { item } = open; item.t = open.t; item.book.visible = true; putBack(item); open = null; dirty = true; on.closed?.(item.entry); }
  function setHover(item, px, py) { if (item !== hover) { hover = item; canvas.style.cursor = item ? 'pointer' : ''; dirty = true; } on.hover?.(item?.entry || null, { x: px, y: py }); }

  // ---- Pointer: drag to look, press to walk or to take a book ----
  let drag = null;
  canvas.addEventListener('pointerdown', e => { if (!inside || e.button) return; drag = { id: e.pointerId, x: e.clientX, y: e.clientY, far: 0 }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => {
    if (!inside) return;
    if (drag?.id === e.pointerId) { const dx = e.clientX - drag.x; const dy = e.clientY - drag.y; drag.far += Math.abs(dx) + Math.abs(dy); drag.x = e.clientX; drag.y = e.clientY; if (drag.far > 6 && !open) { trip = null; const k = (camera.fov * Math.PI) / 180 / canvas.clientHeight * 1.25; want.yaw += dx * k; want.pitch = clamp(want.pitch + dy * k, -0.75, 1.25); setHover(null); dirty = true; } return; }
    if (e.pointerType === 'mouse' && !open) { aim(e.clientX, e.clientY); setHover(bookUnder(), e.clientX, e.clientY); }
  });
  const lift = e => { if (drag?.id !== e.pointerId) return; const tap = drag.far <= 6 && e.type === 'pointerup'; drag = null; if (tap) press(e.clientX, e.clientY); };
  canvas.addEventListener('pointerup', lift); canvas.addEventListener('pointercancel', lift); canvas.addEventListener('pointerleave', () => { if (!drag) setHover(null); });

  // ---- Every frame ----
  const front = new T.Vector3(); const spot = new T.Vector3(); const facing = new T.Quaternion();
  function pose(item, out, swing) { // out: 0 on the shelf, 1 in your hands. swing: how far the cover is open.
    const { book, home, hinge } = item; const p = smooth(0, 1, out);
    camera.getWorldDirection(front); const near = camera.aspect < 0.8 ? 1.25 : 0.92; spot.copy(camera.position).addScaledVector(front, near); spot.y += 0.045; spot.x += Math.cos(camera.rotation.y) * BOOK.w * 0.5 * swing; spot.z -= Math.sin(camera.rotation.y) * BOOK.w * 0.5 * swing;
    book.position.lerpVectors(home.position, spot, p); book.position.x -= item.s * item.lift * 0.09 * (1 - p); book.position.y += Math.sin(p * Math.PI) * 0.05;
    book.quaternion.slerpQuaternions(home.rotation, facing.copy(camera.quaternion), p); hinge.rotation.y = -swing * 2.9;
  }
  function step(dt) {
    if (!held) { time.value += dt; clock += dt; }
    let moving = false;
    if (trip) {
      trip.t = Math.min(1, trip.t + dt / trip.for); const t = smooth(0, 1, trip.t); const p = trip.path.getPointAt(t); me.x = p.x; me.z = p.z;
      const tangent = trip.path.getTangentAt(clamp(t, 0.01, 0.99)); const along = Math.atan2(-tangent.x, -tangent.z); const settle = trip.length < 2.4 ? 1 : smooth(0.4, 0.95, trip.t);
      const course = along + turn(along, trip.yaw) * settle; me.yaw = trip.yaw0 + turn(trip.yaw0, course) * smooth(0, 0.35, trip.t); me.pitch = mix(trip.pitch0, trip.pitch, t); want.yaw = me.yaw; want.pitch = me.pitch; moving = true;
      if (trip.t >= 1) { const { done } = trip; trip = null; done?.(); }
    } else if (!open) {
      want.yaw -= keys.turn * dt * 1.7; want.pitch = clamp(want.pitch + keys.tilt * dt, -0.75, 1.25); const k = still ? 1 : 1 - Math.exp(-dt * 14); me.yaw += (want.yaw - me.yaw) * k; me.pitch += (want.pitch - me.pitch) * k;
      const run = Math.hypot(keys.ahead, keys.side) || 1; const tx = ((-Math.sin(me.yaw) * keys.ahead + Math.cos(me.yaw) * keys.side) / run) * 3.1; const tz = ((-Math.cos(me.yaw) * keys.ahead - Math.sin(me.yaw) * keys.side) / run) * 3.1; const e = still ? 1 : 1 - Math.exp(-dt * 9); pace.x += (tx - pace.x) * e; pace.z += (tz - pace.z) * e;
      if (Math.hypot(pace.x, pace.z) > 0.01) { [me.x, me.z] = free(me.x + pace.x * dt, me.z + pace.z * dt); moving = true; }
      if (Math.abs(want.yaw - me.yaw) + Math.abs(want.pitch - me.pitch) > 1e-4) moving = true;
    }
    // Before you walk in, the view drifts a little.
    const idle = inside || held ? 0 : 1; camera.position.set(me.x + Math.sin(clock * 0.13) * 0.35 * idle, EYE, me.z); camera.rotation.set(me.pitch, me.yaw + Math.sin(clock * 0.1) * 0.05 * idle, 0); camera.updateMatrixWorld();
    for (const item of kept) { const to = item === hover ? 1 : 0; if (Math.abs(item.lift - to) > 0.002 && open?.item !== item) { item.lift += (to - item.lift) * (still ? 1 : 1 - Math.exp(-dt * 12)); if (!returning.has(item)) pose(item, 0, 0); item.face.emissiveIntensity = 0.36 + item.lift * 0.3; moving = true; } }
    if (open && open.state !== 'walking') { const was = open.t; open.t = Math.min(1, open.t + dt / 1.15); pose(open.item, open.t / 0.6 > 1 ? 1 : open.t / 0.6, smooth(0.5, 1, open.t)); if (was < 1) moving = true; else if (open.told && open.item.book.visible && (open.shown = (open.shown || 0) + dt) > 0.4) { open.item.book.visible = false; dirty = true; } if (open.t >= 0.86 && !open.told) { open.told = true; on.opened?.(open.item.entry); } }
    for (const item of returning) { item.t = still ? 0 : Math.max(0, (item.t || 0) - dt / 0.8); pose(item, Math.min(1, item.t / 0.6), smooth(0.5, 1, item.t)); if (item.t <= 0) { returning.delete(item); item.lift = 0; pose(item, 0, 0); } moving = true; }
    if (!held) { bob(); globe.rotation.y += dt * 0.06; lamps.forEach((l, i) => { l.intensity = l.userData.base * (1 + 0.05 * Math.sin(clock * 7.3 + i * 2) * Math.sin(clock * 3.1 + i)); }); }
    return moving;
  }
  const flip = new T.Matrix4().makeScale(1, -1, 1);
  function draw() {
    if (mirror && mirrorOn.value) {
      mirrorCamera.projectionMatrix.copy(camera.projectionMatrix); mirrorCamera.projectionMatrixInverse.copy(camera.projectionMatrixInverse); mirrorCamera.matrixWorld.copy(flip).multiply(camera.matrixWorld).multiply(flip); mirrorCamera.matrixWorldInverse.copy(mirrorCamera.matrixWorld).invert();
      floor.visible = runner.visible = false; const exposure = renderer.toneMapping; renderer.toneMapping = 0; renderer.setRenderTarget(mirror); renderer.render(scene, mirrorCamera); renderer.setRenderTarget(null); renderer.toneMapping = exposure; floor.visible = runner.visible = true;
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
    enter() { inside = true; dirty = true; }, leave() { inside = false; Object.assign(keys, { ahead: 0, side: 0, turn: 0, tilt: 0 }); shut(); dirty = true; },
    keys, walkTo, shut,
    /** Opens a book by its id, or the one you are looking at. */
    take(id) { const item = id ? kept.find(k => k.entry.id === id) : null; if (item) { take(item); return true; } const r = canvas.getBoundingClientRect(); aim(r.left + r.width / 2, r.top + r.height / 2); let best = bookUnder(); if (!best) { let near = 0.3; for (const k of kept) { const to = k.home.position.clone().sub(camera.position); const far = to.length(); const off = to.normalize().angleTo(camera.getWorldDirection(new T.Vector3())); if (far < 6 && off < near) { near = off; best = k; } } } if (best) take(best); return Boolean(best); },
    hold(value) { held = still || value; dirty = true; },
    run(value) { if (value === running) return; running = value; if (value) { last = performance.now(); requestAnimationFrame(frame); } },
    /** For taking stills and for tests: put the eye somewhere and draw one frame there. */
    look(p) { Object.assign(me, p); want.yaw = me.yaw; want.pitch = me.pitch; trip = null; step(0); draw(); },
    stats: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, ms: slow, quality, mirror: mirrorOn.value, bays: bays.length, books: kept.length, at: { ...me } }),
    dispose() { running = false; resize.disconnect(); renderer.dispose(); canvas.remove(); },
  };
}
