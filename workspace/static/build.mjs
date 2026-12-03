// Writes /static/ (page.mjs) into the built site: the page, its stylesheet, life.js (the drawing and the life), and
// for each of the two paintings its plates in a wide and a phone size and its life files (the scene contract,
// README.md: a JSON per scene naming a sketch, a stage map and a sprite sheet). tools/build.mjs runs it after the
// sharks' pass (this page loads none of their files) and before workspace/og (which points its og:image at its card).
import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { SCENE_KEYS, artFiles, staticPage } from './page.mjs';

const source = fileURLToPath(new URL('.', import.meta.url));
export const ART_DIR = join(source, 'art');
export const LIFE_SOURCE = join(source, 'life.js');
// life.js stays one small file (unminified, with its comments).
export const LIFE_LIMIT = 44 * 1024;

// The plates (README.md): fixed names, exact pixel sizes, a byte budget each (decimal kB, as workspace/scenes counts
// them). A wide file is the one a laptop fetches; a phone file the one a phone fetches. Each is also the picture the
// page shows without JavaScript: the finished painting without the animals and boats, which life.js draws.
export const STATIC_ART = Object.freeze(SCENE_KEYS.flatMap(key => {
  const { desktop, phone } = artFiles(key);
  return [
    Object.freeze({ file: `${key}-desktop.webp`, src: desktop.src, width: desktop.width, height: desktop.height, budget: 420_000 }),
    Object.freeze({ file: `${key}-phone.webp`, src: phone.src, width: phone.width, height: phone.height, budget: 260_000 }),
  ];
}));

// The life files (the scene contract, README.md "The scene contract"): per scene its JSON and one or two sprite sheets
// with alpha (the first is K-sprites.webp; the JSON names the second); per scene and form a chalk sketch at half size, a
// lossless stage map at quarter size and, for a form with occluders, their mask at half size. What one visitor
// downloads for the life on top of the plate (the JSON, the sheets, the form's sketch, stages and mask) has its own
// budget.
export const FORMS = Object.freeze({ desktop: Object.freeze([2400, 1500]), phone: Object.freeze([1080, 1920]) });
export const LIFE_BUDGET = Object.freeze({ sketch: 60_000, stages: 40_000, sprites: 200_000, sheets: 2, occ: 80_000, json: 150_000, desktop: 700_000, phone: 480_000 });
// Where an actor may go: the picture, and up to this share of its size beyond each edge (so a long boat can start
// out of sight).
export const ENTRY_MARGIN = 0.25;
export const STAGE_VALUES = Object.freeze([40, 80, 120, 160, 200]);
export const LIFE_ART = Object.freeze(SCENE_KEYS.flatMap(key => [
  Object.freeze({ file: `${key}.json`, kind: 'json', key, budget: LIFE_BUDGET.json }),
  Object.freeze({ file: `${key}-sprites.webp`, kind: 'sprites', key, budget: LIFE_BUDGET.sprites }),
  ...Object.entries(FORMS).flatMap(([form, [w, h]]) => [
    Object.freeze({ file: `${key}-${form}-sketch.webp`, kind: 'sketch', key, form, width: w / 2, height: h / 2, budget: LIFE_BUDGET.sketch }),
    Object.freeze({ file: `${key}-${form}-stages.webp`, kind: 'stages', key, form, width: w / 4, height: h / 4, budget: LIFE_BUDGET.stages }),
  ]),
]));

/** A WebP's pixel size from its first chunk (VP8X canvas, lossy VP8 frame or lossless VP8L), or null if it is not one. */
export function webpSize(buf) {
  if (buf.length < 30 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') return null;
  const kind = buf.toString('ascii', 12, 16);
  if (kind === 'VP8X') return { width: buf.readUIntLE(24, 3) + 1, height: buf.readUIntLE(27, 3) + 1 };
  if (kind === 'VP8 ') return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
  if (kind === 'VP8L') { const bits = buf.readUInt32LE(21); return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 }; }
  return null;
}
/** A WebP's size, and whether it is lossless (a VP8L image) and has alpha (VP8X's flag, VP8L's bit, or an ALPH chunk). */
export function webpInfo(buf) {
  const size = webpSize(buf);
  if (!size) return null;
  const chunks = new Set();
  for (let at = 12; at + 8 <= buf.length;) { const id = buf.toString('ascii', at, at + 4); chunks.add(id); at += 8 + buf.readUInt32LE(at + 4) + (buf.readUInt32LE(at + 4) & 1); }
  const lossless = chunks.has('VP8L');
  const alpha = (chunks.has('VP8X') && !!(buf[20] & 0x10)) || chunks.has('ALPH') || (buf.toString('ascii', 12, 16) === 'VP8L' && !!((buf.readUInt32LE(21) >>> 28) & 1));
  return { ...size, lossless, alpha };
}

/** What is wrong with the plates in `dir`, one line each (empty when all four are there, the right size and within budget). */
export async function checkArt(dir = ART_DIR) {
  const problems = [];
  for (const asset of STATIC_ART) {
    const path = join(dir, asset.file);
    if (!existsSync(path)) { problems.push(`missing: workspace/static/art/${asset.file} (${asset.width}x${asset.height} WebP, at most ${asset.budget / 1000} kB)`); continue; }
    const { size } = await stat(path);
    const dims = webpSize(await readFile(path));
    if (!dims) problems.push(`not a WebP: workspace/static/art/${asset.file}`);
    else if (dims.width !== asset.width || dims.height !== asset.height) problems.push(`wrong size: workspace/static/art/${asset.file} is ${dims.width}x${dims.height}, the page declares ${asset.width}x${asset.height}`);
    if (size > asset.budget) problems.push(`over budget: workspace/static/art/${asset.file} is ${size} bytes, at most ${asset.budget}`);
  }
  return problems;
}

const finite = (...v) => v.every(n => typeof n === 'number' && Number.isFinite(n));
const span = v => Array.isArray(v) && v.length === 2 && finite(...v) && v[0] >= 0 && v[0] <= v[1];
const COLOR = /^#[\da-f]{6}$/i;
const STEPS = new Set(['walk', 'path', 'play', 'wait', 'fade', 'face', 'hide', 'teleport']);
const KINDS = new Set(['twinkle', 'window', 'pulse', 'blink']);
/** A scene's sprite sheets: `sprites` is one {src, frames} or a list of them. */
export const sheetList = scene => [].concat(scene?.sprites ?? []);
/** The life files a scene's JSON names beyond the fixed ones (LIFE_ART): its other sprite sheets and its forms' masks. */
export const namedFiles = (key, scene) => [
  ...sheetList(scene).slice(1).map(s => ({ file: s?.src, kind: 'sprites', key, budget: LIFE_BUDGET.sprites })),
  ...Object.entries(FORMS).filter(([form]) => scene?.forms?.[form]?.mask).map(([form, [w, h]]) => ({ file: scene.forms[form].mask, kind: 'occ', key, form, width: w / 2, height: h / 2, budget: LIFE_BUDGET.occ })),
].filter(a => typeof a.file === 'string' && /^[\w-]+\.webp$/.test(a.file));

/**
 * What is wrong with a scene's JSON (art/<key>.json), checked against the contract without reading any other file:
 * its names, sizes, sheets and frames, cycles, actors (chains too) and their scripts, lights, shimmer, occluders,
 * charts, tickers, fireworks, trails, morphs and still actors. One line each.
 */
export function sceneProblems(key, scene) {
  const out = [], at = `workspace/static/art/${key}.json`;
  const bad = text => out.push(`${at}: ${text}`);
  if (!scene || typeof scene !== 'object') return [`${at}: not an object`];
  if (scene.key !== key) bad(`"key" must be "${key}"`);
  if ('snow' in scene && typeof scene.snow !== 'boolean') bad('"snow" must be true or false');
  // The drawing's strokes per stage, [dx, dy] of the sweep, the strokes' angle, the scatter (life.js SWEEPS).
  if ('sweeps' in scene && !(Array.isArray(scene.sweeps) && scene.sweeps.length === 5 && scene.sweeps.every(w => Array.isArray(w) && w.length === 4 && finite(...w) && (w[0] || w[1])))) bad('"sweeps" must be five [dx, dy, angle, scatter], each sweep with a direction');
  // One sheet or a list of up to LIFE_BUDGET.sheets: the first K-sprites.webp, any other K-sprites<name>.webp; a frame
  // name in one sheet only.
  const sheets = sheetList(scene), frames = {}, cycles = scene.cycles || {};
  if (!sheets.length || sheets.length > LIFE_BUDGET.sheets) bad(`sprites must be one sheet or a list of 1 to ${LIFE_BUDGET.sheets}`);
  sheets.forEach((sheet, k) => {
    if (!(k ? new RegExp(`^${key}-sprites[\\w-]+\\.webp$`).test(sheet?.src) && sheet.src !== sheets[0]?.src : sheet?.src === `${key}-sprites.webp`)) bad(k ? `sprites[${k}].src must be "${key}-sprites<name>.webp", not the first sheet's` : `sprites.src must be "${key}-sprites.webp"`);
    for (const [name, f] of Object.entries(sheet?.frames || {})) {
      if (name in frames) bad(`frame ${name} is in two sheets`);
      frames[name] = f;
    }
  });
  if (!Object.keys(frames).length) bad('sprites.frames is empty');
  for (const [name, f] of Object.entries(frames)) if (!Array.isArray(f) || f.length !== 6 || !finite(...f) || f[0] < 0 || f[1] < 0 || f[2] <= 0 || f[3] <= 0) bad(`frame ${name} must be [x, y, w, h, anchorX, anchorY] with w, h > 0`);
  for (const [name, c] of Object.entries(cycles)) {
    if (!Array.isArray(c?.frames) || !c.frames.length || c.frames.some(f => !frames[f])) bad(`cycle ${name} names a frame the sheet does not have`);
    if (!finite(c?.fps) || c.fps <= 0) bad(`cycle ${name} needs fps > 0`);
    if ('stride' in (c || {}) && !(finite(c.stride) && c.stride > 0)) bad(`cycle ${name}: stride must be > 0`);
  }
  const frameList = v => Array.isArray(v) && v.length > 0 && v.every(f => frames[f]);
  for (const [form, [W, H]] of Object.entries(FORMS)) {
    const f = scene.forms?.[form], where = `forms.${form}`;
    if (!f) { bad(`${where} is missing`); continue; }
    if (f.size?.[0] !== W || f.size?.[1] !== H) bad(`${where}.size must be [${W}, ${H}]`);
    for (const [field, name] of [['plate', `${key}-${form}.webp`], ['sketch', `${key}-${form}-sketch.webp`], ['stages', `${key}-${form}-stages.webp`]]) if (f[field] !== name) bad(`${where}.${field} must be "${name}"`);
    const inside = (p, m = 0) => Array.isArray(p) && finite(p[0], p[1]) && p[0] >= -m * W && p[0] <= (1 + m) * W && p[1] >= -m * H && p[1] <= (1 + m) * H;
    const box = (r, m = 0) => Array.isArray(r) && r.length === 4 && finite(...r) && r[2] > 0 && r[3] > 0 && inside([r[0], r[1]], m) && inside([r[0] + r[2], r[1] + r[3]], m);
    // A quad's top and left sides at least 4 px, and at most 60 times as wide as it is tall (a ticker's band).
    const side = (q, i) => Math.hypot(q[i][0] - q[0][0], q[i][1] - q[0][1]);
    const quad = q => Array.isArray(q) && q.length === 4 && q.every(p => inside(p)) && side(q, 1) >= 4 && side(q, 3) >= 4 && side(q, 1) <= 60 * side(q, 3);
    const depth = (o, which) => { if ('depth' in (o || {}) && !finite(o.depth)) bad(`${which}: depth must be a number`); };
    const ids = new Set(), walkers = new Set();
    for (const [i, a] of (f.actors || []).entries()) {
      const who = `${where}.actors[${i}]${a?.id ? ` (${a.id})` : ''}`, chain = a?.kind === 'chain';
      if (!a?.id || ids.has(a.id)) bad(`${who} needs a unique id`);
      ids.add(a?.id);
      if (!chain) walkers.add(a?.id);
      if (!['back', 'front'].includes(a?.layer)) bad(`${who}: layer must be "back" or "front"`);
      if ('kind' in (a || {}) && !chain) bad(`${who}: kind must be "chain" (or none)`);
      if ('scale' in (a || {}) && !(finite(a.scale) && a.scale > 0)) bad(`${who}: scale must be > 0`);
      if ('loop' in (a || {}) && !(finite(a.loop) && a.loop > 0)) bad(`${who}: loop must be its script's length in seconds, > 0`);
      if ('sync' in (a || {}) && !(typeof a.sync === 'string' && a.sync)) bad(`${who}: sync must name a group`);
      depth(a, who);
      if (chain) {
        if (!(Number.isInteger(a.segments) && a.segments >= 3 && a.segments <= 80)) bad(`${who}: segments must be a whole number from 3 to 80`);
        if (!(finite(a.spacing) && a.spacing > 0)) bad(`${who}: spacing must be > 0`);
        for (const part of ['head', 'body', 'tail']) if (!frameList(a.frames?.[part])) bad(`${who}: frames.${part} must list frames the sheets have`);
        const w = a.wave || {};
        if (!(finite(w.amp ?? 0, w.length ?? 1, w.speed ?? 0) && (w.amp ?? 0) >= 0 && (w.length ?? 1) > 0)) bad(`${who}: wave must be { amp >= 0, length > 0, speed }`);
        if ('fps' in a && !(finite(a.fps) && a.fps > 0)) bad(`${who}: fps must be > 0`);
      }
      const script = Array.isArray(a?.script) ? a.script : [];
      if (!script.length) bad(`${who} has no script`);
      if (!script.some(s => s && ['walk', 'teleport', 'path'].includes(s.do))) bad(`${who}: its script must name a place (a walk, a path or a teleport)`);
      if (!chain && !script.some(s => s && cycles[s.cycle])) bad(`${who}: its script must use a cycle`);
      for (const [j, s] of script.entries()) {
        const step = `${who} step ${j + 1}`;
        if (!STEPS.has(s?.do)) { bad(`${step}: "do" must be one of ${[...STEPS].join(', ')}`); continue; }
        if ((s.do === 'walk' || s.do === 'play') && !cycles[s.cycle] && !(chain && !('cycle' in s))) bad(`${step}: no cycle "${s.cycle}"`);
        if (['wait', 'path', 'fade'].includes(s.do) && 'cycle' in s && !cycles[s.cycle]) bad(`${step}: no cycle "${s.cycle}"`);
        if ('frame' in s && !frames[s.frame]) bad(`${step}: no frame "${s.frame}"`);
        if ((s.do === 'walk' || s.do === 'teleport') && !inside(s.to, ENTRY_MARGIN)) bad(`${step}: "to" must lie in the picture (or within ${ENTRY_MARGIN * 100}% beyond its edge)`);
        if (s.do === 'path' && !(Array.isArray(s.via) && s.via.length && s.via.every(p => inside(p, ENTRY_MARGIN)))) bad(`${step}: "via" must be places in the picture (or within ${ENTRY_MARGIN * 100}% beyond its edge)`);
        if ((s.do === 'walk' || s.do === 'path') && !(finite(s.speed) && s.speed > 0)) bad(`${step}: speed must be > 0`);
        if (['wait', 'hide', 'fade'].includes(s.do) && !span(s.seconds)) bad(`${step}: seconds must be [min, max]`);
        if (s.do === 'fade' && !('alpha' in s)) bad(`${step}: a fade needs an alpha`);
        if ('alpha' in s && !(finite(s.alpha) && s.alpha >= 0 && s.alpha <= 1)) bad(`${step}: alpha must be 0 to 1`);
        if (s.do === 'play' && 'times' in s && !(Number.isInteger(s.times) && s.times > 0)) bad(`${step}: times must be a whole number > 0`);
        if (s.do === 'face' && !['left', 'right'].includes(s.dir)) bad(`${step}: dir must be "left" or "right"`);
        if ('scale' in s && !(finite(s.scale) && s.scale > 0)) bad(`${step}: scale must be > 0`);
        depth(s, step);
      }
    }
    for (const [i, l] of (f.lights || []).entries()) {
      const which = `${where}.lights[${i}]`;
      if (!KINDS.has(l?.kind)) { bad(`${which}: kind must be one of ${[...KINDS].join(', ')}`); continue; }
      if (!inside([l.x, l.y])) bad(`${which} lies outside the picture`);
      if (l.kind === 'window' ? !(finite(l.w, l.h) && l.w > 0 && l.h > 0) : 'r' in l && !(finite(l.r) && l.r > 0)) bad(`${which}: ${l.kind === 'window' ? 'w and h' : 'r'} must be > 0`);
      if ('period' in l && !(span(l.period) && l.period[0] > 0)) bad(`${which}: period must be [min, max] seconds, above 0`);
      if ('phase' in l && !(finite(l.phase) && l.phase >= 0 && l.phase <= 1)) bad(`${which}: phase must be 0 to 1`);
      const lo = l.min ?? 0.2, hi = l.max ?? 1;
      if (!finite(lo, hi) || lo < 0 || hi > 1 || lo > hi) bad(`${which}: 0 <= min <= max <= 1`);
      if (![].concat(l.color ?? '#ffffff').every(c => COLOR.test(c))) bad(`${which}: color must be #rrggbb (or a list of them)`);
      depth(l, which);
    }
    for (const [i, s] of (f.shimmer || []).entries()) {
      const which = `${where}.shimmer[${i}]`;
      if (!box(s?.rect)) { bad(`${which}: rect must be [x, y, w, h] inside the picture`); continue; }
      if ('strength' in s && !(finite(s.strength) && s.strength >= 0 && s.strength <= 0.25)) bad(`${which}: strength must be 0 to 0.25`);
      if ('bands' in s && !(Number.isInteger(s.bands) && s.bands > 0)) bad(`${which}: bands must be a whole number > 0`);
      for (const k of ['speed', 'sway', 'feather']) if (k in s && !(finite(s[k]) && s[k] >= 0)) bad(`${which}: ${k} must be >= 0`);
      if ('mask' in s && s.mask !== 'green') bad(`${which}: mask must be "green"`);
    }
    // Occluders hide what moves behind them, through the form's mask (white where the plate covers it).
    for (const [i, o] of (f.occluders || []).entries()) {
      if (!box(o?.rect, ENTRY_MARGIN)) bad(`${where}.occluders[${i}]: rect must be [x, y, w, h] in the picture (or within ${ENTRY_MARGIN * 100}% beyond its edge)`);
      if (!finite(o?.depth)) bad(`${where}.occluders[${i}]: depth must be a number`);
    }
    if ((f.occluders || []).length && f.mask !== `${key}-${form}-occ.webp`) bad(`${where}.mask must be "${key}-${form}-occ.webp" (the occluders' mask)`);
    if ('mask' in f && !(f.occluders || []).length) bad(`${where}.mask without occluders`);
    for (const [i, c] of [...(f.charts || []).map(c => ['charts', c]), ...(f.tickers || []).map(c => ['tickers', c])].entries()) {
      const [list, p] = c, which = `${where}.${list}[${list === 'charts' ? i : i - (f.charts || []).length}]`;
      if (!quad(p?.quad)) bad(`${which}: quad must be four [x, y] in the picture (top left, top right, bottom right, bottom left), its sides at least 4 px, at most 60 times as wide as tall`);
      if (!COLOR.test(p?.up) || !COLOR.test(p?.down)) bad(`${which}: up and down must be #rrggbb`);
      if (list === 'charts') {
        if (!(Number.isInteger(p?.candles) && p.candles >= 3 && p.candles <= 80)) bad(`${which}: candles must be a whole number from 3 to 80`);
        if (!(finite(p?.period) && p.period > 0)) bad(`${which}: period must be > 0 seconds`);
        if ('glow' in p && !(finite(p.glow) && p.glow >= 0 && p.glow <= 1)) bad(`${which}: glow must be 0 to 1`);
        if ('bg' in p && !COLOR.test(p.bg)) bad(`${which}: bg must be #rrggbb`);
      } else if ('speed' in (p || {}) && !(finite(p.speed) && p.speed >= 0)) bad(`${which}: speed must be >= 0`);
      depth(p, which);
    }
    for (const [i, w] of (f.fireworks || []).entries()) {
      const which = `${where}.fireworks[${i}]`;
      if (!box(w?.area)) bad(`${which}: area must be [x, y, w, h] inside the picture`);
      if (!(span(w?.every) && w.every[0] > 0)) bad(`${which}: every must be [min, max] seconds, above 0`);
      if (!(span(w?.blooms) && w.blooms[0] >= 1)) bad(`${which}: blooms must be [min, max], at least 1`);
      if (!(Array.isArray(w?.colors) && w.colors.length && w.colors.every(c => COLOR.test(c)))) bad(`${which}: colors must be a list of #rrggbb`);
      if ('reflect' in (w || {}) && !(finite(w.reflect) && w.reflect >= 0 && w.reflect <= H)) bad(`${which}: reflect must be the water's y in the picture`);
      depth(w, which);
    }
    for (const [i, t] of (f.trails || []).entries()) {
      const which = `${where}.trails[${i}]`;
      if (!walkers.has(t?.actor)) bad(`${which}: actor must be the id of one of this form's actors (not a chain)`);
      if (!frames[t?.stamp]) bad(`${which}: no frame "${t?.stamp}"`);
      for (const k of ['every', 'fade']) if (!(finite(t?.[k]) && t[k] > 0)) bad(`${which}: ${k} must be > 0`);
      depth(t, which);
    }
    for (const [i, m] of (f.morphs || []).entries()) {
      const which = `${where}.morphs[${i}]`;
      if (!box(m?.rect)) bad(`${which}: rect must be [x, y, w, h] inside the picture`);
      if (!frames[m?.sprite]) bad(`${which}: no frame "${m?.sprite}"`);
      if (!(span(m?.every) && m.every[0] > 0)) bad(`${which}: every must be [min, max] seconds, above 0`);
      if ('hold' in (m || {}) && !(finite(m.hold) && m.hold >= 0)) bad(`${which}: hold must be >= 0`);
      depth(m, which);
    }
    for (const [i, s] of (f.stillActors || []).entries()) {
      const which = `${where}.stillActors[${i}]`;
      if (!frames[s?.sprite]) bad(`${which}: no frame "${s?.sprite}"`);
      if (!inside([s?.x, s?.y])) bad(`${which} lies outside the picture`);
      if ('scale' in (s || {}) && !(finite(s.scale) && s.scale > 0)) bad(`${which}: scale must be > 0`);
    }
    if ('snow' in f && typeof f.snow !== 'boolean') bad(`${where}.snow must be true or false`);
  }
  return out;
}

/**
 * What is wrong with the life: life.js's size, and for each scene its JSON (sceneProblems) and every file it names:
 * there, a WebP of the stated size (each sprite sheet with alpha, the stage map lossless, every frame inside its sheet,
 * a mask at half the plate's size), within its budget, and each form's life files together within that form's budget.
 * One line each.
 */
export async function checkLife(dir = ART_DIR, life = LIFE_SOURCE) {
  const problems = [];
  if (!existsSync(life)) problems.push('missing: workspace/static/life.js');
  else if ((await stat(life)).size > LIFE_LIMIT) problems.push(`over budget: workspace/static/life.js is ${(await stat(life)).size} bytes, at most ${LIFE_LIMIT}`);
  for (const key of SCENE_KEYS) {
    const bytes = {}, info = {};
    let scene = null;
    try { scene = JSON.parse(await readFile(join(dir, `${key}.json`), 'utf8')); } catch (error) { if (existsSync(join(dir, `${key}.json`))) problems.push(`not JSON: workspace/static/art/${key}.json (${error.message})`); }
    for (const asset of [...LIFE_ART.filter(a => a.key === key), ...(scene ? namedFiles(key, scene) : [])]) {
      const path = join(dir, asset.file), name = `workspace/static/art/${asset.file}`;
      if (!existsSync(path)) { problems.push(`missing: ${name} (the scene contract, workspace/static/README.md)`); continue; }
      const buf = await readFile(path);
      bytes[asset.file] = buf.length;
      if (buf.length > asset.budget) problems.push(`over budget: ${name} is ${buf.length} bytes, at most ${asset.budget}`);
      if (asset.kind === 'json') continue;
      const webp = (info[asset.file] = webpInfo(buf));
      if (!webp) { problems.push(`not a WebP: ${name}`); continue; }
      if (asset.width && (webp.width !== asset.width || webp.height !== asset.height)) problems.push(`wrong size: ${name} is ${webp.width}x${webp.height}, the contract says ${asset.width}x${asset.height}`);
      if (asset.kind === 'stages' && !webp.lossless) problems.push(`not lossless: ${name} (a stage map's values must survive)`);
      if (asset.kind === 'sprites' && !webp.alpha) problems.push(`no alpha: ${name}`);
    }
    if (!scene) continue;
    problems.push(...sceneProblems(key, scene));
    for (const sheet of sheetList(scene)) {
      const size = info[sheet?.src];
      if (size) for (const [name, f] of Object.entries(sheet.frames || {})) if (Array.isArray(f) && (f[0] + f[2] > size.width || f[1] + f[3] > size.height)) problems.push(`workspace/static/art/${key}.json: frame ${name} reaches outside the sprite sheet (${size.width}x${size.height})`);
    }
    const shared = [`${key}.json`, ...sheetList(scene).map(s => s?.src)];
    for (const form of Object.keys(FORMS)) {
      const total = [...shared, `${key}-${form}-sketch.webp`, `${key}-${form}-stages.webp`, scene.forms?.[form]?.mask].reduce((sum, f) => sum + (bytes[f] || 0), 0);
      if (total > LIFE_BUDGET[form]) problems.push(`over budget: the ${key} life files for ${form} come to ${total} bytes, at most ${LIFE_BUDGET[form]}`);
    }
  }
  return problems;
}

/** Every file of the contract in `dir`: the plates, the fixed life files, and those each scene's JSON names. */
export async function contractFiles(dir = ART_DIR) {
  const named = [];
  for (const key of SCENE_KEYS) {
    try { named.push(...namedFiles(key, JSON.parse(await readFile(join(dir, `${key}.json`), 'utf8')))); } catch { /* checkLife reports it */ }
  }
  return [...STATIC_ART, ...LIFE_ART, ...named];
}

/**
 * Writes <output>/static/index.html, static.css, life.js and art/ (the plates and the life files). A file that is
 * missing, the wrong size or over its budget does not stop it: the page is written with what there is, and the
 * problems are returned, for tools/build.mjs to report and fail on at the very end (the art is made by another
 * step, which may not have run yet). Without its life files the page still works: life.js leaves the still painting.
 */
export async function buildStatic(output, { art = ART_DIR, life = LIFE_SOURCE } = {}) {
  const target = join(output, 'static');
  await mkdir(join(target, 'art'), { recursive: true });
  await writeFile(join(target, 'index.html'), staticPage());
  await copyFile(join(source, 'static.css'), join(target, 'static.css'));
  if (existsSync(life)) await copyFile(life, join(target, 'life.js'));
  for (const { file } of await contractFiles(art)) if (existsSync(join(art, file))) await copyFile(join(art, file), join(target, 'art', file));
  return [...(await checkArt(art)), ...(await checkLife(art, life))];
}
