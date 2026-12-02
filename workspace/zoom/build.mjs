// Writes /art/zoom/ ("Richard, All the Way Down") into the built site: the page (page.mjs), its stylesheet, the viewer
// and its maths (viewer.js, geometry.js), and the eight scenes (scenes/, with any detail pictures), as scenes.json
// lists them. tools/build.mjs runs it after the sharks' pass (the page loads none of their files) and before
// workspace/og (which points its og:image at its card).
//
// scenes.json and scenes/*.webp are made by another step (the data step: the doors, the bears and the alt text). This
// module checks them against the contract (checkScenes(), checkZoom()) and never guesses: a missing or wrong file is
// returned as a problem, one line each, for tools/build.mjs to report and fail on at the very end.
import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { FRAME, SCENE_URL, zoomPage } from './page.mjs';
import { DETAIL_FEATHER, orientation, pointInPolygon, polygonArea } from './geometry.js';

const source = fileURLToPath(new URL('.', import.meta.url));
export const ZOOM_DIR = source;
/** The files the page ships besides its scenes, copied as they are. */
export const ZOOM_FILES = Object.freeze(['zoom.css', 'viewer.js', 'geometry.js']);

// The contract (README.md, scenes.json): eight scenes in this order, with these titles and place stamps.
export const TITLES = Object.freeze(['Finland', 'Shanghai', '2 a.m.', 'Chapel Hill', 'San Francisco', 'The garage', 'The lab', 'The trading floor']);
export const STAMPS = Object.freeze(['芬兰', '上海', '凌晨两点', 'Chapel Hill', '旧金山', '车库', '实验室', '交易大厅']);
/** A scene's file at most this many bytes (decimal kB, as workspace/scenes counts them). */
export const SCENE_BUDGET = 600_000;
export const DETAIL_BUDGET = 600_000;

const sceneFile = id => `scene-${id}.webp`;
const detailFile = id => `scene-${id}-detail.webp`;

/** A WebP's pixel size from its first chunk (VP8X canvas, lossy VP8 frame or lossless VP8L), or null if it is not one. */
export function webpSize(buf) {
  if (buf.length < 30 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') return null;
  const kind = buf.toString('ascii', 12, 16);
  if (kind === 'VP8X') return { width: buf.readUIntLE(24, 3) + 1, height: buf.readUIntLE(27, 3) + 1 };
  if (kind === 'VP8 ') return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
  if (kind === 'VP8L') { const bits = buf.readUInt32LE(21); return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 }; }
  return null;
}

const isNumber = x => typeof x === 'number' && Number.isFinite(x);
const isPoint = p => Array.isArray(p) && p.length === 2 && p.every(isNumber);

/**
 * What is wrong with scenes.json's content, one line each (empty when it keeps the contract): eight scenes in order,
 * each with its title, stamp, file and alt text; a door whose bounding box lies inside the frame and whose outline
 * (24 to 80 points, clockwise on screen) lies inside that box and covers 0.3 to 20 percent of the frame; a bear inside
 * the frame and outside the door (and any more painted in the scene, bear.also, likewise); and an optional close-up
 * (detail) over a rectangle of the frame, with the door's outline as painted in it.
 */
export function checkScenes(data) {
  const problems = [];
  const say = text => problems.push(text);
  if (!data || typeof data !== 'object') return ['scenes.json is not an object'];
  if (data.width !== FRAME.width || data.height !== FRAME.height) say(`scenes.json: the frame must be ${FRAME.width} x ${FRAME.height}, not ${data.width} x ${data.height}`);
  if (!Array.isArray(data.scenes) || data.scenes.length !== TITLES.length) return [...problems, `scenes.json: needs exactly ${TITLES.length} scenes, has ${Array.isArray(data.scenes) ? data.scenes.length : 'none'}`];
  const W = FRAME.width;
  const H = FRAME.height;
  const keys = new Set();
  data.scenes.forEach((s, i) => {
    const id = i + 1;
    const where = `scene ${id}`;
    if (!s || typeof s !== 'object') { say(`${where}: not an object`); return; }
    if (s.id !== id) say(`${where}: id must be ${id}, is ${s.id}`);
    if (typeof s.key !== 'string' || !/^[a-z0-9-]+$/.test(s.key)) say(`${where}: key must be lower case letters, digits and hyphens`);
    else if (keys.has(s.key)) say(`${where}: key "${s.key}" is used twice`);
    else keys.add(s.key);
    if (s.title !== TITLES[i]) say(`${where}: title must be "${TITLES[i]}", is "${s.title}"`);
    if (s.stamp !== STAMPS[i]) say(`${where}: stamp must be "${STAMPS[i]}", is "${s.stamp}"`);
    if (s.src !== `${SCENE_URL}${sceneFile(id)}`) say(`${where}: src must be ${SCENE_URL}${sceneFile(id)}`);
    if (typeof s.alt !== 'string' || s.alt.trim().length < 30) say(`${where}: alt must describe the picture in one or two plain sentences (it is ${JSON.stringify(s.alt ?? null)})`);
    else if (s.alt.length > 400) say(`${where}: alt is ${s.alt.length} characters; one or two sentences, please`);
    const door = s.door || {};
    const bbox = door.bbox;
    let boxOk = Array.isArray(bbox) && bbox.length === 4 && bbox.every(isNumber);
    if (!boxOk) say(`${where}: door.bbox must be [x0, y0, x1, y1]`);
    else if (!(bbox[0] >= 0 && bbox[1] >= 0 && bbox[2] <= W && bbox[3] <= H && bbox[0] < bbox[2] && bbox[1] < bbox[3])) { say(`${where}: door.bbox [${bbox.join(', ')}] is not a box inside the ${W} x ${H} frame`); boxOk = false; }
    const polygon = door.polygon;
    const polyOk = Array.isArray(polygon) && polygon.length >= 24 && polygon.length <= 80 && polygon.every(isPoint);
    if (!polyOk) say(`${where}: door.polygon must have 24 to 80 [x, y] points (has ${Array.isArray(polygon) ? polygon.length : 'none'})`);
    if (boxOk && polyOk) {
      const out = polygon.filter(([x, y]) => x < bbox[0] - 0.5 || x > bbox[2] + 0.5 || y < bbox[1] - 0.5 || y > bbox[3] + 0.5);
      if (out.length) say(`${where}: ${out.length} door.polygon point(s) outside door.bbox, first [${out[0].join(', ')}]`);
      const xs = polygon.map(p => p[0]);
      const ys = polygon.map(p => p[1]);
      if (Math.abs(Math.min(...xs) - bbox[0]) > 1 || Math.abs(Math.max(...xs) - bbox[2]) > 1 || Math.abs(Math.min(...ys) - bbox[1]) > 1 || Math.abs(Math.max(...ys) - bbox[3]) > 1) say(`${where}: door.bbox is not the polygon's bounding box`);
      if (orientation(polygon) !== 1) say(`${where}: door.polygon must run clockwise on screen`);
      const share = polygonArea(polygon) / (W * H);
      if (share < 0.003 || share > 0.2) say(`${where}: the door covers ${(share * 100).toFixed(2)}% of the frame; it must be 0.3 to 20%`);
      const cx = (bbox[0] + bbox[2]) / 2;
      const cy = (bbox[1] + bbox[3]) / 2;
      if (!pointInPolygon(cx, cy, polygon)) say(`${where}: the centre of door.bbox must lie inside the door (the opening widens from there)`);
    }
    const bear = s.bear || {};
    if (![bear.x, bear.y, bear.r].every(isNumber)) say(`${where}: bear must be { x, y, r }`);
    else {
      // More polar bears painted in the same scene (bear.also, [x, y, r] each) count as its bear too.
      const also = bear.also ?? [];
      if (!Array.isArray(also) || !also.every(c => Array.isArray(c) && c.length === 3 && c.every(isNumber))) say(`${where}: bear.also must be a list of [x, y, r]`);
      else {
        for (const [x, y, r] of [[bear.x, bear.y, bear.r], ...also]) {
          if (!(x >= 0 && x <= W && y >= 0 && y <= H)) say(`${where}: the bear (${x}, ${y}) is outside the frame`);
          if (!(r >= 8 && r <= 200)) say(`${where}: the bear's radius ${r} must be 8 to 200 px`);
          if (polyOk && pointInPolygon(x, y, polygon)) say(`${where}: the bear is inside the door, where the next scene covers it`);
        }
      }
    }
    if (s.detail != null) {
      const { src, rect, bbox: dbox, polygon: dpoly } = s.detail;
      if (src !== `${SCENE_URL}${detailFile(id)}`) say(`${where}: detail.src must be ${SCENE_URL}${detailFile(id)}`);
      const rectOk = Array.isArray(rect) && rect.length === 4 && rect.every(isNumber) && rect[0] >= 0 && rect[1] >= 0 && rect[2] > 0 && rect[3] > 0 && rect[0] + rect[2] <= W && rect[1] + rect[3] <= H;
      if (!rectOk) say(`${where}: detail.rect must be [x, y, w, h] inside the frame`);
      // The door as painted in the close-up (workspace/zoom/tools/details.py), in the scene's pixels: what the viewer
      // clips to while the close-up is drawn. Up to 160 points (it is traced at three times the resolution), clockwise,
      // with its bounding box, inside the rectangle's fully opaque part (the close-up's edges fade over DETAIL_FEATHER).
      const dpolyOk = Array.isArray(dpoly) && dpoly.length >= 24 && dpoly.length <= 160 && dpoly.every(isPoint);
      if (!dpolyOk) say(`${where}: detail.polygon must have 24 to 160 [x, y] points (has ${Array.isArray(dpoly) ? dpoly.length : 'none'})`);
      else {
        const xs = dpoly.map(p => p[0]);
        const ys = dpoly.map(p => p[1]);
        if (!(Array.isArray(dbox) && dbox.length === 4 && dbox.every(isNumber)) || Math.abs(Math.min(...xs) - dbox[0]) > 1 || Math.abs(Math.max(...xs) - dbox[2]) > 1 || Math.abs(Math.min(...ys) - dbox[1]) > 1 || Math.abs(Math.max(...ys) - dbox[3]) > 1) say(`${where}: detail.bbox must be detail.polygon's bounding box`);
        if (orientation(dpoly) !== 1) say(`${where}: detail.polygon must run clockwise on screen`);
        if (rectOk) {
          const m = DETAIL_FEATHER;
          if (Math.min(...xs) < rect[0] + m || Math.max(...xs) > rect[0] + rect[2] - m || Math.min(...ys) < rect[1] + m || Math.max(...ys) > rect[1] + rect[3] - m) say(`${where}: detail.polygon must lie at least ${m} px inside detail.rect (where the close-up is fully drawn)`);
        }
        if (boxOk && polyOk) {
          // The same door: the close-up's outline holds the centre the opening widens from, and no bear.
          if (!pointInPolygon((bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2, dpoly)) say(`${where}: the centre of door.bbox must lie inside detail.polygon too`);
          const share = polygonArea(dpoly) / polygonArea(polygon);
          if (share < 0.8 || share > 1.25) say(`${where}: detail.polygon covers ${share.toFixed(2)} times door.polygon's area; it must be the same door`);
          if ([bear.x, bear.y].every(isNumber) && pointInPolygon(bear.x, bear.y, dpoly)) say(`${where}: the bear is inside the close-up's door`);
        }
      }
    }
  });
  return problems;
}

/**
 * Reads and checks scenes.json and every file it names in `dir` (workspace/zoom by default). Returns the data (null
 * when it cannot be read) and the problems, one line each: the contract's (checkScenes()), then the files' (missing,
 * not a WebP, the wrong size, over budget).
 */
export async function checkZoom(dir = ZOOM_DIR) {
  const file = join(dir, 'scenes.json');
  if (!existsSync(file)) return { data: null, problems: ['missing: workspace/zoom/scenes.json (the scenes, their doors and bears; written by the data step)'] };
  let data;
  try { data = JSON.parse(await readFile(file, 'utf8')); } catch (error) { return { data: null, problems: [`workspace/zoom/scenes.json does not parse: ${error.message}`] }; }
  const problems = checkScenes(data);
  if (!Array.isArray(data.scenes)) return { data, problems };
  for (const [i, s] of data.scenes.entries()) {
    const id = i + 1;
    const files = [[sceneFile(id), FRAME, SCENE_BUDGET], ...(s?.detail ? [[detailFile(id), null, DETAIL_BUDGET]] : [])];
    for (const [name, size, budget] of files) {
      const path = join(dir, 'scenes', name);
      if (!existsSync(path)) { problems.push(`missing: workspace/zoom/scenes/${name}${size ? ` (${size.width}x${size.height} WebP)` : ''}`); continue; }
      const dims = webpSize(await readFile(path));
      if (!dims) problems.push(`not a WebP: workspace/zoom/scenes/${name}`);
      else if (size && (dims.width !== size.width || dims.height !== size.height)) problems.push(`wrong size: workspace/zoom/scenes/${name} is ${dims.width}x${dims.height}, the page declares ${size.width}x${size.height}`);
      else if (!size && s.detail?.rect && Math.abs(dims.width / dims.height - s.detail.rect[2] / s.detail.rect[3]) > 0.02) problems.push(`wrong shape: workspace/zoom/scenes/${name} is ${dims.width}x${dims.height}, but its rect is ${s.detail.rect[2]} x ${s.detail.rect[3]}`);
      const { size: bytes } = await stat(path);
      if (bytes > budget) problems.push(`over budget: workspace/zoom/scenes/${name} is ${bytes} bytes, at most ${budget}`);
    }
  }
  return { data, problems };
}

/**
 * Writes <output>/art/zoom/: index.html, zoom.css, viewer.js, geometry.js and scenes/. When scenes.json is missing,
 * unreadable or breaks the contract, nothing is written (the page cannot be made without it); a missing or wrong
 * picture does not stop the page. Either way the problems are returned, for tools/build.mjs to fail on at the end.
 */
export async function buildZoom(output, { dir = ZOOM_DIR } = {}) {
  const { data, problems } = await checkZoom(dir);
  if (!data || checkScenes(data).length) return problems;
  const target = join(output, 'art', 'zoom');
  await mkdir(join(target, 'scenes'), { recursive: true });
  await writeFile(join(target, 'index.html'), zoomPage(data));
  for (const file of ZOOM_FILES) await copyFile(join(source, file), join(target, file));
  for (const [i, s] of data.scenes.entries()) {
    for (const name of [sceneFile(i + 1), ...(s.detail ? [detailFile(i + 1)] : [])]) {
      if (existsSync(join(dir, 'scenes', name))) await copyFile(join(dir, 'scenes', name), join(target, 'scenes', name));
    }
  }
  return problems;
}
