// Prints, as JSON, everything tools/render.py needs to draw skyfield frames
// offscreen: the real shader sources and every uniform, computed by the
// module's own frameUniforms() (the function the page runs each frame).
//
//   node export.mjs --presets research --scrolls 0,0.5,1 --w 1440 --h 900 --column 249,1191

import { __skyfield as K, SKYFIELD_PRESET_NAMES } from '../skyfield.js';

const args = Object.fromEntries(
  process.argv
    .slice(2)
    .join(' ')
    .split('--')
    .filter(Boolean)
    .map((s) => {
      const [k, ...v] = s.trim().split(/\s+/);
      return [k, v.join(' ')];
    }),
);

const w = Number(args.w || 1440);
const h = Number(args.h || 900);
const dpr = Number(args.dpr || 1);
const tier = Number(args.tier ?? 2);
const time = Number(args.t ?? NaN);
const presets = (args.presets || 'research') === 'all' ? SKYFIELD_PRESET_NAMES : (args.presets || 'research').split(',');
const scrolls = (args.scrolls || '0').split(',').map(Number);
const pointer = (args.pointer || '0,0').split(',').map(Number);
// reading column in CSS px (left,right); 'none' = no quiet zone
const column = args.column === 'none' ? null : (args.column || '249,1191').split(',').map(Number);
const feather = Number(args.feather || 160);
const dim = Number(args.dim ?? 0.8);
const ceiling = Number(args.ceiling ?? 0.018);
const scale = args.scale ? Number(args.scale) : K.bufferScale(tier, dpr, w, h);

const bw = Math.max(1, Math.round(w * scale));
const bh = Math.max(1, Math.round(h * scale));
const out = [];
for (const name of presets) {
  const m = K.resolvePreset(name, args.seed ? Number(args.seed) : undefined);
  // --override '{"aurora":{"at":[1.4,0.2]}}' merges into the preset (for tuning)
  if (args.override) for (const [k, v] of Object.entries(JSON.parse(args.override))) m[k] = typeof v === 'object' && !Array.isArray(v) ? { ...m[k], ...v } : v;
  for (const scroll of scrolls) {
    const a = K.viewAngles(m, scroll, pointer[0], pointer[1]);
    const zones = column ? [[column[0] * scale, -1e5, column[1] * scale, 1e5]] : [];
    // --boxes "x0,y0,x1,y1;..." in CSS px, y down (a header, a margin note)
    for (const bx of (args.boxes || '').split(';').filter(Boolean)) {
      const [x0, y0, x1, y1] = bx.split(',').map(Number);
      zones.push([x0 * scale, (h - y1) * scale, x1 * scale, (h - y0) * scale]);
    }
    const view = { w: bw, h: bh, dpr: scale, pitch: a.pitch, yaw: a.yaw, time: Number.isFinite(time) ? time : m.still, zones, feather: feather * scale, dim, ceiling, encode: 1, dither: 1 };
    const U = K.frameUniforms(m, view);
    const uniforms = {};
    for (const [k, [t, v]] of Object.entries(U)) uniforms[k] = { t, v: Array.isArray(v) ? v : [v] };
    out.push({ preset: name, seed: m.seed, scroll, tier, cssW: w, cssH: h, w: bw, h: bh, scale, column, vert: K.VERT, frag: K.fragmentSource(tier), uniforms });
  }
}
process.stdout.write(JSON.stringify(out));
