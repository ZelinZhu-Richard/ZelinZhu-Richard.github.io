// The ink film: 乾坤未定，你我皆是黑马. A small WebGL2 compositor over maps painted by paint/ (ink density, not colour).
//
//   const film = await createFilm(canvas, { base: '/heima/' });
//   film.draw(t, run);   // t: story time in seconds, 0..LENGTH; run: seconds of galloping (keeps going when t is held)
//
// Everything is a function of (t, run) and the canvas size, so any moment can be drawn on its own.
//
// Lengths are in screen heights: x is 0 in the middle of the canvas, y is 0 at the top and 1 at the bottom.
import data from './assets/data.js';

/** Seconds. The story ends with the canvas fully clear. */
export const LENGTH = 12;
/** The finished painting: the Art page holds here while the horses keep running. */
export const HOLD = 9.7;
/** When each part happens, in seconds of story time. */
export const CUES = Object.freeze({
  drop: 0.3, part: [2.0, 4.0], far: [2.2, 3.9], mid: [2.5, 4.5], near: [2.8, 4.7],
  first: [2.7, 4.7], birth: [4.65, 5.55], settle: [4.95, 7.1], turn: [5.9, 8.2], second: [6.5, 8.7], seal: 9.0,
  flood: [9.95, 11.35], clear: [10.75, 11.95],
});

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const fract = x => x - Math.floor(x);
const hash = n => fract(Math.sin(n * 127.1 + 11.7) * 43758.5453);

const PAPER = [0.953, 0.929, 0.871];
const DARK = [0.063, 0.059, 0.082];     // the homepage's night, #100f15: the ink is already its colour

const NOISE = `
uniform sampler2D uNoise;
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return textureLod(uNoise,(i+f+.5)/256.,0.).r; }
float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<4;i++){ s+=a*vn(p); p=mat2(1.6,1.2,-1.2,1.6)*p+7.3; a*=.5; } return s/.9375; }
const vec3 PAPER=vec3(${PAPER}), DARK=vec3(${DARK});
vec3 paper(vec2 p){
  float f=vn(vec2(p.x*46.,p.y*420.))*.5+vn(vec2(p.x*390.+9.,p.y*52.))*.5;
  float c=fbm(p*5.+3.);
  float fleck=smoothstep(.86,.97,vn(p*170.+40.))*smoothstep(.45,.8,vn(p*31.));
  return PAPER*(1.-.030*(f-.5)-.050*(c-.5)-.05*fleck);
}`;

const VERT_FULL = `#version 300 es
in vec2 aPos; uniform vec2 uRes; out vec2 vP;
void main(){ gl_Position=vec4(aPos*2.-1.,0.,1.); vP=vec2((aPos.x-.5)*uRes.x/uRes.y,1.-aPos.y); }`;

// Paper, the first ink, and the three ranges.
const SCENE = `#version 300 es
precision highp float;
in vec2 vP; out vec4 o;
uniform vec2 uRes; uniform float uT;
uniform sampler2D uFar,uMid,uNear,uFarC,uMidC,uNearC,uGround;
uniform vec4 uFarR,uMidR,uNearR;      // x of the range's left edge, y of its top, width, height
uniform vec3 uShow;                    // how far each range has bled in
uniform vec4 uChaos;                   // centre x, y, size, strength
uniform vec4 uTurn;                    // spin, parting, how far the near ranges have run into horses, wet sway
uniform vec4 uGroundR; uniform float uGroundA, uSoft;
${NOISE}
vec2 range(sampler2D ink,sampler2D cov,vec4 r,vec2 p,float show,float gone,float sway,float seed){
  float wob=(fbm(vec2(p.x*2.3+seed,p.y*2.3-uT*.22))-.5);
  float wob2=(fbm(vec2(p.x*2.3-seed,p.y*2.3+uT*.20+9.))-.5);
  vec2 q=p+vec2(wob,wob2*.6)*sway;
  // turning into horses: the ink runs level, the way they run
  float n=fbm(p*vec2(2.6,7.)+seed*3.);
  q.x+=gone*(.10+.55*n)*gone; q.y+=gone*gone*(n-.5)*.16;
  vec2 uv=(q-r.xy)/r.zw;
  if(uv.y<0.||uv.y>1.) return vec2(0.);
  float front=fbm(p*3.1+seed)*.62+fbm(p*13.+seed)*.16+(1.-uv.y)*.0+uv.y*.22;
  float s=smoothstep(front-.04,front+.30,show*1.32);
  float wet=(1.-s)*4.5+gone*3.4;
  // the edge of a wash is where the ink pools
  float rim=s*(1.-s)*4.;
  float a=textureLod(ink,uv,wet+uSoft).r;
  float b=textureLod(cov,uv,wet).r;
  float leave=1.-smoothstep(n*.8,n*.8+.35,gone*1.18);
  return vec2(a*s*(1.+.55*rim)*leave,b*s*leave);
}
float chaos(vec2 p){
  vec2 d=p-uChaos.xy; float R=uChaos.z;
  if(uChaos.w<=0.||R<=0.) return 0.;
  float part=uTurn.y;
  d.x/=1.+2.6*part; float side=d.y; 
  d/=R;
  float r=length(d);
  float a=uTurn.x*exp(-r*1.15)*1.0;
  mat2 m=mat2(cos(a),-sin(a),sin(a),cos(a));
  vec2 e=m*d;
  vec2 w=vec2(fbm(e*1.7+uT*.16),fbm(e*1.7+5.2-uT*.13))-.5;
  vec2 w2=vec2(fbm(e*3.6+w*3.+1.7),fbm(e*3.6+w*3.+8.3+uT*.1))-.5;
  vec2 g=e+w*.62+w2*.26;
  float rr=length(d+w*.55+w2*.30);
  float blob=1.-smoothstep(.55,1.05,rr);
  // two currents, dark and light, each with a seed of the other
  float y1=length(g-vec2(.44,0.)),y2=length(g+vec2(.44,0.));
  float t=smoothstep(-.10,.10,g.y);
  t=mix(t,1.,1.-smoothstep(.40,.48,y1)); t=mix(t,0.,1.-smoothstep(.40,.48,y2));
  t=mix(t,0.,1.-smoothstep(.07,.13,y1)); t=mix(t,1.,1.-smoothstep(.07,.13,y2));
  float fil=fbm(g*5.+w2*4.);
  float dark=mix(.10+.16*fil,.70+.42*fil,t);
  float edge=smoothstep(.45,.80,rr)*blob;
  float k=blob*dark+edge*.22;
  // the clear rises and the heavy sinks
  k*=mix(1.,smoothstep(-.55,.75,d.y+ (fil-.5)*.9),part);
  return k*uChaos.w*(1.-smoothstep(.25+fil*.6,.75+fil*.6,part*1.45));
}
void main(){
  vec2 p=vP;
  vec2 f=range(uFar,uFarC,uFarR,p,uShow.x,0.,uTurn.w*.55,1.3);
  vec2 m=range(uMid,uMidC,uMidR,p,uShow.y,uTurn.z*.93,uTurn.w,4.1);
  vec2 n=range(uNear,uNearC,uNearR,p,uShow.z,uTurn.z,uTurn.w*.8,7.7);
  float ink=f.x;
  ink=ink*(1.-m.y)+m.x;
  ink=ink*(1.-n.y)+n.x;
  // mist that drifts between the ranges and the ground
  float mist=fbm(vec2(p.x*1.5-uT*.05,p.y*5.+uT*.02));
  float band=smoothstep(.50,.70,p.y)*(1.-smoothstep(.80,.98,p.y));
  ink*=1.-.75*band*smoothstep(.38,.70,mist);
  // thin tone in the mist itself, so the empty paper is still air
  ink+=.045*smoothstep(.45,.75,fbm(vec2(p.x*1.1+uT*.03,p.y*3.4)))*uShow.x*smoothstep(.98,.6,p.y);
  vec2 g=(p-uGroundR.xy)/uGroundR.zw;
  if(g.y>0.&&g.y<1.) ink+=textureLod(uGround,vec2(g.x,g.y),uSoft).r*uGroundA*smoothstep(0.,.25,g.y)*(.35+.65*fbm(vec2(p.x*1.3+g.x,3.)));
  ink=max(ink,chaos(p));
  vec3 c=paper(p);
  // thin ink is a little blue, thick ink is the night
  vec3 tint=mix(vec3(1.),vec3(.965,.99,1.045),smoothstep(.02,.22,ink)*smoothstep(.75,.3,ink));
  c=mix(c,DARK,clamp(pow(ink,.94),0.,1.))*tint;
  vec2 v=vec2(p.x*uRes.y/uRes.x*2.,p.y*2.-1.);
  c*=1.-.075*smoothstep(.7,1.6,length(v));
  o=vec4(c,1.);
}`;

const VERT_SPRITE = `#version 300 es
in vec2 aPos; uniform vec2 uRes; uniform vec4 uBox; uniform vec4 uCell; uniform float uFlip,uTilt; out vec2 vUv,vP,vL;
void main(){
  vec2 q=aPos-.5; q.y*=uBox.w; q.x*=uBox.z; float c=cos(uTilt),s=sin(uTilt); q=vec2(q.x*c-q.y*s,q.x*s+q.y*c);
  vec2 p=uBox.xy+uBox.zw*.5+q; vP=p; vL=aPos;
  gl_Position=vec4(p.x/(uRes.x/uRes.y)*2.,1.-p.y*2.,0.,1.);
  vec2 u=vec2(mix(aPos.x,1.-aPos.x,uFlip),aPos.y); vUv=uCell.xy+u*uCell.zw;
}`;
// A horse. Blending: destination x alpha + source, so its covered parts hide what is behind and its dry strokes show paper.
const HORSE = `#version 300 es
precision highp float;
in vec2 vUv,vP,vL; out vec4 o;
uniform sampler2D uInk,uCover; uniform vec4 uCell;
uniform float uShow,uWeight,uSeed,uSoft,uFoot,uWet;
${NOISE}
void main(){
  float n=fbm(vP*vec2(6.,9.)+uSeed)*.7+fbm(vP*vec2(3.,26.)+uSeed)*.3;
  vec2 uv=vUv+vec2((n-.5)*(1.-uShow)*.10,(vn(vP*18.+uSeed)-.5)*(1.-uShow)*.04);
  vec2 lo=uCell.xy+.002,hi=uCell.xy+uCell.zw-.002; uv=clamp(uv,lo,hi);
  float s=smoothstep(n*.85,n*.85+.22,uShow*1.1);
  float bias=uSoft+(1.-s)*4.+uWet;
  float a=textureLod(uInk,uv,min(bias,5.)).r*s, c=textureLod(uCover,uv,clamp(bias-1.,0.,5.)).r*s;
  float foot=1.-uFoot*smoothstep(.62,.92,vL.y+.12*(fbm(vP*vec2(5.,9.)+uSeed)-.5));
  a*=uWeight*foot; c*=foot*min(1.,uWeight*1.5+.1);
  a=clamp(a,0.,1.);
  o=vec4(paper(vP)*c*(1.-a)+DARK*a,(1.-c)*(1.-a));
}`;
// Splashes, the inscription and the seal: ink soaks into whatever is under it.
const STAIN = `#version 300 es
precision highp float;
in vec2 vUv,vP,vL; out vec4 o;
uniform sampler2D uInk,uWhen; uniform vec3 uColor; uniform float uWeight,uAt,uSoft; uniform int uMode;
${NOISE}
void main(){
  float a=textureLod(uInk,vUv,uSoft).r*uWeight;
  if(uMode==1){ float w=texture(uWhen,vUv).r; float s=smoothstep(w-.004,w+.012,uAt); float fresh=1.-smoothstep(0.,.10,uAt-w); a*=s; a=min(1.,a*(1.+.25*fresh)); }
  a=clamp(a,0.,1.);
  o=vec4(uColor*a,1.-a);
}`;
// The necklace: light, added over the black chest.
const GLINT = `#version 300 es
precision highp float;
in vec2 vUv,vP,vL; out vec4 o;
uniform sampler2D uInk; uniform float uWeight,uGlow,uRays,uSoft,uEmber;
void main(){
  if(uRays>1.5){                          // the cord round his neck, from the crest down to the breast
    float y=1.-pow(vL.x,1.7), dist=abs(vL.y-y)/max(length(vec2(dFdx(vL.y-y),dFdy(vL.y-y))),1e-5);
    float k=(1.-smoothstep(uGlow*.5,uGlow*.5+1.,dist))*smoothstep(0.,.05,vL.x)*smoothstep(1.,.72,vL.x);
    o=vec4(vec3(.80,.78,.88)*k*uWeight,0.); return;
  }
  vec2 d=(vL-.5)*2.; float r=length(d);
  float m=uRays>.5?0.:textureLod(uInk,(d*2.2)*.5+.5,uSoft).r*step(max(abs(d.x),abs(d.y)),.454);
  float halo=exp(-r*r*7.)*(1.-smoothstep(.8,1.,r));
  float star=0.;
  if(uRays>.5){ vec2 e=abs(d); star=exp(-pow(e.x*e.y*900.,.55)-r*5.2)*1.6*(1.-uEmber)+exp(-r*r*1400.)*1.1; star*=1.-smoothstep(.75,1.,r); }
  vec3 c=vec3(.96,.95,1.)*m*uWeight+mix(vec3(.62,.55,1.),vec3(1.,.45,.22),uEmber)*halo*uGlow*(uRays>.5?.10:.20)*(1.-.6*uEmber)+mix(vec3(.93,.92,1.),vec3(1.,.62,.42),uEmber)*star*uGlow;
  o=vec4(c,0.);
}`;
// Ink becomes night: a black tide from the horse (uMode 0), then the paper dissolves behind it (uMode 1).
const TIDE = `#version 300 es
precision highp float;
in vec2 vP; out vec4 o; uniform vec2 uC; uniform float uR,uT; uniform int uMode;
${NOISE}
void main(){
  vec2 d=vP-uC;
  // it leaves him along his own length, then spreads every way
  float near=1.-smoothstep(.1,.9,length(d)); d*=mix(vec2(1.),vec2(.50,1.45),near); if(uMode==0) d.y+=near*.05*sin(d.x*9.);
  float r=length(d); vec2 u=d/(r+1e-4);
  float fingers=fbm(u*1.9+r*1.1+3.)*.45+fbm(vP*3.4+9.)*.45+fbm(vP*17.)*.10-.5;
  fingers+=(fbm(vP*38.)-.5)*.10+(fbm(vP*vec2(9.,22.))-.5)*.22;
  float f=r+fingers*(.16+.44*smoothstep(0.,.7,r));
  if(uMode==0){
    float a=smoothstep(uR,uR-.055,f);
    float bleed=smoothstep(uR+.22,uR-.02,f)*.34*(.4+.6*fbm(vP*9.));   // damp paper ahead of the tide
    a=max(a,bleed*step(.001,uR));
    o=vec4(DARK*a,1.-a);
  } else {
    float keep=smoothstep(uR-.42,uR,f);
    o=vec4(0.,0.,0.,keep);
  }
}`;

function program(gl, vert, frag) {
  const p = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    gl.attachShader(p, s);
  }
  gl.bindAttribLocation(p, 0, 'aPos');
  gl.linkProgram(p);
  return p;
}

function finish(gl, p) {
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    const logs = gl.getAttachedShaders(p).map(s => gl.getShaderInfoLog(s)).join('\n');
    throw new Error(`heima: ${gl.getProgramInfoLog(p)}\n${logs}`);
  }
  const at = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i += 1) { const { name } = gl.getActiveUniform(p, i); at[name] = gl.getUniformLocation(p, name); }
  return { p, at };
}

async function picture(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`heima: ${url} ${response.status}`);
  return createImageBitmap(await response.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
}

/**
 * The herd behind the leader, from the back of the painting to the front. Every one of them stays behind him:
 * x is how far back, in half-widths of the picture from his shoulder to its right edge.
 */
const HERD = Array.from({ length: 24 }, (_, i) => {
  const z = i / 23;                                   // 0 far, 1 near
  return {
    z,
    x: 0.04 + 0.98 * fract(0.30 + i * 0.618034) + (hash(i) - 0.5) * 0.06,
    y: lerp(0.655, 0.885, z ** 1.15) + (hash(i + 40) - 0.5) * 0.016,
    size: lerp(0.20, 0.72, z ** 1.35) * (0.92 + 0.16 * hash(i + 9)),
    weight: lerp(0.15, 0.93, z ** 1.5),
    phase: hash(i + 80),
    pace: 0.94 + 0.12 * hash(i + 21),
    born: 0.62 * (0.35 * (1 - z) + 0.65 * hash(i + 60)),
  };
});

/**
 * Where the homepage's scene opens on a single spark (its first camera key: `shift` in workspace/home's choreography.mjs),
 * for a picture `a` heights wide. The necklace's light ends there.
 */
export const sparkAt = a => (a < 0.8 ? { x: 0, y: 0.608 } : { x: 0.124 * a, y: 0.5 });

const STRIDE = 0.66;                                  // seconds
const LANDS = [0, 0.13, 0.36, 0.50];                  // when each hoof lands, in strides
const HOOF_X = [-0.10, -0.08, 0.68, 0.70];            // and where, in withers heights ahead of the rig's origin

/**
 * @param {HTMLCanvasElement | OffscreenCanvas} canvas
 * @param {{ base: string, small?: boolean }} options base: the folder film.js's assets/ sits in, with a trailing slash
 */
export async function createFilm(canvas, { base, small = false }) {
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('heima: no WebGL2');
  const built = Object.entries({ scene: [VERT_FULL, SCENE], tide: [VERT_FULL, TIDE], horse: [VERT_SPRITE, HORSE], stain: [VERT_SPRITE, STAIN], glint: [VERT_SPRITE, GLINT] })
    .map(([name, [v, f]]) => [name, program(gl, v, f)]);
  const names = ['far', 'far-cover', 'mid', 'mid-cover', 'near', 'near-cover', small ? 'horse-s' : 'horse', 'horse-cover', 'words', 'when', 'ground', 'splat', 'seal', 'mark'];
  const wraps = new Set(['far', 'far-cover', 'mid', 'mid-cover', 'near', 'near-cover', 'ground']);
  const pictures = await Promise.all(names.map(n => picture(`${base}assets/${n}.webp`)));
  const progs = Object.fromEntries(built.map(([name, p]) => [name, finish(gl, p)]));

  const tex = {};
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  names.forEach((n, i) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, pictures[i]);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wraps.has(n) ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    pictures[i].close?.();
    tex[n === 'horse-s' ? 'horse' : n] = t;
  });
  const grain = new Uint8Array(256 * 256);
  let seed = 20261223;
  for (let i = 0; i < grain.length; i += 1) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; grain[i] = seed >>> 24; }
  tex.noise = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex.noise);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 256, 0, gl.RED, gl.UNSIGNED_BYTE, grain);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);

  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.enable(gl.BLEND);

  let now = null;
  function use(name, textures) {
    now = progs[name];
    gl.useProgram(now.p);
    let unit = 0;
    for (const [uniform, key] of Object.entries({ uNoise: 'noise', ...textures })) {
      if (!now.at[uniform]) continue;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex[key]);
      gl.uniform1i(now.at[uniform], unit);
      unit += 1;
    }
    set('uRes', canvas.width, canvas.height);
  }
  function set(name, ...v) {
    const at = now.at[name];
    if (at === undefined) return;
    gl[`uniform${v.length}f`](at, ...v);
  }
  const mode = m => gl.uniform1i(now.at.uMode, m);
  const paint = () => gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

  /** Where everything stands at (t, run) on a picture `a` heights wide. Also used by the tests and the glint. */
  function draw(t, run = t) {
    const W = canvas.width;
    const H = canvas.height;
    const a = W / H;
    const half = a / 2;
    const tall = a < 0.95;
    const hero = Math.min(0.30, a * (tall ? 0.36 : 0.19));     // the leader's height at the withers
    const land = tall ? lerp(0.68, 0.86, clamp((a - 0.45) / 0.5)) : 1;   // the ranges are smaller on a tall page
    const ground = tall ? 0.80 : 0.865;
    const cue = (key, ease = smooth) => ease(CUES[key][0], CUES[key][1], t);
    const px = (H / 1000);                                            // texture softness follows the resolution
    const soft = size => Math.max(0, Math.log2(size) - 0.15);

    // the camera sets off after him: s is how far the ground has gone by, in heights
    const go = Math.max(0, run - CUES.birth[0]);
    const s = go < 1.6 ? go * go / 3.2 : go - 0.8;
    const drift = t * 0.012;

    gl.viewport(0, 0, W, H);
    gl.blendFunc(gl.ONE, gl.ZERO);
    use('scene', { uFar: 'far', uMid: 'mid', uNear: 'near', uFarC: 'far-cover', uMidC: 'mid-cover', uNearC: 'near-cover', uGround: 'ground' });
    set('uT', t < HOLD ? t : HOLD + (run - HOLD));
    const unit = land / 1120;
    const place = (key, anchor, x, foot, par) => {
      const [w, h] = data.sizes[key];
      return [x - anchor * unit + s * par + drift * par * 2, foot - h * unit, w * unit, h * unit];
    };
    const nearX = tall ? half * 0.62 : Math.min(0.43, half * 0.5);
    const near = place('near', 1640, nearX, tall ? 0.80 : 0.93, 0.20);
    set('uFarR', ...place('far', 1130, tall ? -half * 0.25 : 0.33, tall ? 0.70 : 0.80, 0.035));
    set('uMidR', ...place('mid', 1450, tall ? half * 0.10 : -0.10, tall ? 0.76 : 0.90, 0.085));
    set('uNearR', ...near);
    set('uShow', cue('far'), cue('mid'), cue('near'));
    const grow = smooth(CUES.drop, CUES.drop + 1.9, t);
    const fall = clamp((t - CUES.drop) / 0.12);
    const size = Math.min(0.40, half * 0.80) * (0.05 * fall + 0.95 * grow ** 0.8);
    set('uChaos', 0, tall ? 0.45 : 0.47, size, fall * (1 - cue('part') * 0.0));
    set('uTurn', 1.2 + (t - CUES.drop) * 2.5, cue('part'), cue('turn', (x, y, v) => clamp((v - x) / (y - x))), 0.030 * smooth(2.6, 3.4, t) + 0.018 * smooth(4.2, 5, t));
    const [gw, gh] = data.sizes.ground;
    const gk = hero / 0.30 * 0.00100;
    set('uGroundR', s * 1.35 * hero / 0.30, ground - 0.075 * hero / 0.30, gw * gk, gh * gk);
    set('uGroundA', 0.62 * smooth(CUES.birth[0] - 0.2, CUES.birth[1] + 0.5, t));
    set('uSoft', soft(1 / (unit * H)));
    paint();

    // -- the horses --------------------------------------------------------------------------------------------------
    const { frame } = data;
    const box = (x, y, h) => [x - (frame.w - frame.x) * h, y - frame.y * h, frame.w * h, frame.h * h];   // facing left
    const drawing = (phase) => Math.floor(fract(phase) * data.frames) % data.frames;
    const cell = f => [(f % data.cols) / data.cols, Math.floor(f / data.cols) / data.rows, 1 / data.cols, 1 / data.rows];
    const swell = 1 + 0.30 * smooth(CUES.flood[0] - 0.1, CUES.flood[1], t) ** 1.5;

    // he comes out of the near range and settles ahead of everyone
    const rest = tall ? -half * 0.20 : -half * 0.34;
    const arrive = 1 - (1 - clamp((t - CUES.settle[0]) / (CUES.settle[1] - CUES.settle[0]))) ** 2.6;
    const start = nearX - 0.04;
    const leap = clamp((t - CUES.settle[0]) / 0.95);
    const me = {
      x: lerp(start, rest, arrive) + 0.012 * Math.sin(run * 1.3) * arrive,
      y: ground - (1 - smooth(0, 1, leap)) * 0.16 * land - Math.sin(Math.PI * leap) * 0.055,
      h: hero * lerp(0.62, 1, smooth(0, 0.75, arrive)) * swell,
      phase: run / STRIDE,
    };

    gl.blendFuncSeparate(gl.ONE, gl.SRC_ALPHA, gl.ZERO, gl.ONE);
    use('horse', { uInk: 'horse', uCover: 'horse-cover' });
    const cellPx = (small ? 500 : 1000);
    const horse = (x, y, h, phase, show, weight, seedy, foot, wet = 0, tilt = 0) => {
      if (show <= 0) return;
      const b = box(x, y, h);
      if (b[0] > half || b[0] + b[2] < -half) return;
      set('uBox', ...b);
      set('uCell', ...cell(drawing(phase)));
      set('uFlip', 1);
      set('uTilt', tilt);
      set('uShow', show);
      set('uWeight', weight);
      set('uSeed', seedy);
      set('uFoot', foot);
      set('uWet', wet);
      set('uSoft', soft(cellPx / (b[2] * H)));
      paint();
    };
    const turn = clamp((t - CUES.turn[0]) / (CUES.turn[1] - CUES.turn[0]));
    if (turn > 0) {
      for (let i = 0; i < HERD.length; i += 1) {
        const o = HERD[i];
        const show = smooth(o.born, o.born + 0.38, turn);
        const back = rest + hero * (0.12 + 0.95 * o.z ** 0.7) + o.x * (half - rest) * (1 + 0.12 * o.z);
        const x = back + (1 - show) * 0.10 + 0.03 * Math.sin(run * (0.5 + 0.4 * hash(i)) + i * 2.4);
        horse(x, lerp(o.y, o.y * 0.9 + ground * 0.1 - (0.865 - ground) * 0.6, tall ? 1 : 0), hero * o.size, run * o.pace / STRIDE + o.phase, show, o.weight, i * 3.7, 0.85 - 0.45 * o.z);
      }
    }
    const birth = cue('birth', (x, y, v) => clamp((v - x) / (y - x)));

    // -- splashes under his hooves, left behind on the ground ----------------------------------------------------------
    const beat = me.phase;
    if (birth > 0) {
      use('stain', { uInk: 'splat', uWhen: 'when' });
      mode(0);
      set('uColor', ...DARK);
      set('uFlip', 1);
      set('uTilt', 0);
      for (let k = Math.floor(beat) - 1; k <= Math.floor(beat); k += 1) {
        for (let i = 0; i < 4; i += 1) {
          const landed = (k + LANDS[i]) * STRIDE;
          const age = run - landed;
          if (age < 0 || age > 0.55 || landed < CUES.birth[0] + 0.55) continue;
          const g = 1 - (1 - age / 0.55) ** 3;
          const w = me.h * (0.40 + 0.50 * g) * (0.8 + 0.5 * hash(k * 4 + i));
          const x = me.x - HOOF_X[i] * me.h + age * 1.05 * hero / 0.30;
          set('uBox', x - w * 0.5, me.y - w * 0.86 + 0.004, w, w);
          set('uCell', Math.floor(hash(k * 7 + i * 3) * 4) / 4, 0, 0.25, 1);
          set('uWeight', 0.85 * (1 - smooth(0.12, 0.55, age)));
          set('uAt', 1);
          set('uSoft', 0.3);
          paint();
        }
      }
      // the burst as he breaks out of the rock
      const age = t - CUES.birth[0] - 0.25;
      if (age > 0 && age < 1.1) {
        const w = 0.75 * land * (0.35 + 0.65 * (1 - (1 - age / 1.1) ** 3));
        for (let j = 0; j < 2; j += 1) {
          set('uFlip', j);
          set('uBox', start - w * 0.5 + s * 0.20, me.y - w * 0.80 + 0.02, w, w);
          set('uCell', (j + 1) / 4, 0, 0.25, 1);
          set('uWeight', 0.9 * (1 - smooth(0.25, 1.1, age)));
          paint();
        }
      }
      use('horse', { uInk: 'horse', uCover: 'horse-cover' });
      horse(me.x, me.y, me.h, me.phase, smooth(0, 1, birth), 1, 2.2, 0, 0, 0.10 * Math.sin(Math.PI * leap) * (leap < 1 ? 1 : 0) - 0.04 * (1 - leap));
    }

    // -- the inscription and the seal ------------------------------------------------------------------------------------
    const [tw, th] = data.sizes.words;
    const textH = tall ? Math.min(0.40, a * 0.86) : 0.50;
    const textW = textH * tw / th;
    const margin = tall ? half * 0.10 : Math.min(0.13, half * 0.14);
    const tx = half - margin - textW;
    const ty = tall ? 0.085 : 0.075;
    use('stain', { uInk: 'words', uWhen: 'when' });
    mode(1);
    set('uColor', ...DARK);
    set('uFlip', 0);
    set('uTilt', 0);
    set('uWeight', 1);
    set('uSoft', soft(th / (textH * H)));
    [['first', 1], ['second', 0]].forEach(([key, col]) => {
      const at = clamp((t - CUES[key][0]) / (CUES[key][1] - CUES[key][0]));
      if (at <= 0) return;
      set('uAt', at * 1.02);
      set('uBox', tx + col * textW / 2, ty, textW / 2, textH);
      set('uCell', col / 2, 0, 0.5, 1);
      paint();
    });
    const press = (t - CUES.seal) / 0.16;
    if (press > 0) {
      use('stain', { uInk: 'seal', uWhen: 'when' });
      mode(0);
      const k = textW * 0.36 * (1 + 0.55 * (1 - clamp(press)) ** 2);
      const cx = tx + textW * 0.75;
      const cy = ty + textH * (4 * 204 + 44 + 95) / th;
      set('uColor', 0.70, 0.15, 0.115);
      set('uFlip', 0);
      set('uTilt', -0.02);
      set('uWeight', 0.94 * smooth(0, 1, press));
      set('uSoft', soft(220 / (k * H)));
      set('uBox', cx - k / 2, cy - k / 2, k, k);
      set('uCell', 0, 0, 1, 1);
      paint();
    }

    // -- ink becomes night, and the paper dissolves -----------------------------------------------------------------------
    const f = drawing(me.phase);
    const [breast] = data.marks[f];
    const gem = { x: me.x - breast[0] * me.h, y: me.y - breast[1] * me.h };
    const reach = Math.hypot(half + Math.abs(me.x), 1) + 0.55;
    const flood = clamp((t - CUES.flood[0]) / (CUES.flood[1] - CUES.flood[0]));
    const clear = clamp((t - CUES.clear[0]) / (CUES.clear[1] - CUES.clear[0]));
    if (flood > 0) {
      use('tide', {});
      set('uC', me.x, me.y - 0.75 * me.h);
      mode(0);
      set('uR', -0.12 + (reach + 0.12) * (0.25 * flood + 0.75 * flood ** 2.2));
      paint();
      if (clear > 0) {
        gl.blendFuncSeparate(gl.ZERO, gl.SRC_ALPHA, gl.ZERO, gl.SRC_ALPHA);
        mode(1);
        set('uR', -0.2 + (reach + 0.65) * (0.35 * clear + 0.65 * clear ** 1.8));
        paint();
      }
    }

    // his necklace: the one light in the picture. It stays when the ink has become night, and is the first star.
    const lit = smooth(CUES.birth[1] - 0.1, CUES.birth[1] + 0.6, t);
    if (lit > 0) {
      gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
      use('glint', { uInk: 'mark' });
      set('uFlip', 0);
      set('uCell', 0, 0, 1, 1);
      set('uTilt', 0.10 * Math.sin(me.phase * Math.PI * 2 - 0.8));
      const star = smooth(CUES.flood[0] + 0.1, CUES.flood[0] + 0.9, t);
      const twinkle = 0.86 + 0.14 * Math.sin(run * 7.3);
      const k = me.h * 0.30;
      set('uRays', 0);
      set('uEmber', 0);
      set('uSoft', soft(256 / (k * 0.454 * H)));
      set('uBox', gem.x - k / 2, gem.y - k / 2, k, k);
      set('uWeight', lit * (1 - star));
      set('uGlow', lit * twinkle * (1 - star * 0.6) * (1 - clear));
      paint();
      const [, crest] = data.marks[f];
      set('uRays', 2);
      set('uTilt', 0);
      set('uWeight', 0.62 * lit * (1 - star));
      set('uGlow', Math.max(0.7, me.h * H * 0.006));
      set('uBox', gem.x, me.y - crest[1] * me.h, (breast[0] - crest[0]) * me.h, (crest[1] - breast[1] - 0.035) * me.h);
      paint();
      if (star > 0) {
        // it crosses the night to the one spark the homepage opens on, and becomes it
        const cross = smooth(CUES.flood[0] + 0.75, LENGTH - 0.12, t);
        const spark = sparkAt(a);
        const g = lerp(hero * (0.7 + 0.8 * star), 0.30, cross);
        set('uRays', 1);
        set('uTilt', 0);
        set('uWeight', 0);
        set('uEmber', smooth(0.45, 1, cross));
        set('uGlow', star * lerp(twinkle, 0.9, cross));
        set('uBox', lerp(gem.x, spark.x, cross) - g / 2, lerp(gem.y, spark.y, cross) - 0.05 * Math.sin(Math.PI * cross) - g / 2, g, g);
        paint();
      }
    }
  }

  return {
    draw,
    resize(width, height) {
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
    },
    dispose() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
