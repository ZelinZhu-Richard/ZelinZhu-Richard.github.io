// The maths of "Richard, All the Way Down" (/art/zoom/): pure functions, no DOM, so node:test checks them
// (tests/zoom.test.mjs) and viewer.js runs the same code in the browser.
//
// The loop. Scene i+1 sits inside scene i's door. B_i is the smallest rectangle with the frame's aspect (3:2) that
// covers the door's outlines as the viewer clips to them (makeLoop(): the scene's and the close-up's, widened by GROW),
// centred on them. The similarity S_i (scale k_i < 1, no rotation) maps scene i+1's
// full frame onto B_i, in scene i's pixels. The zoom position is one number t: at an integer t = i the camera is
// scene i's full frame; between i and i+1 it is frame(u) = c + (full - c) * k^u (u = t - i, c the fixed point of
// S_i), a zoom at a constant rate towards c that lands exactly on B_i = S_i(full) at u = 1, where scene i+1 takes
// over. After the last scene comes the first: t is read modulo the number of scenes.
//
// Pace. Doors differ in size, so the drift is paced by zoom, not by t: L(t), the log of the total magnification
// since t = 0, grows by ln(1/k_i) over scene i, and the drift moves L at a constant rate.
//
// The hand-over. A door is a lens, a disc or a screen, not a 3:2 rectangle, so at u = 1 the opening alone would not
// fill the window and the outer scene's rim would vanish in one frame. Instead, over the last doubling of the zoom
// before the hand-over, the opening widens from the painted door's outline to the whole of B_i, with a soft edge
// (morphAt(), morphShape(), softOpenings()), so the outer scene has left the window when scene i+1 takes over.

/** The frame's aspect: 1536 x 1024. */
export const ASPECT = 3 / 2;
/** The default drift, in log-zoom per second: 4x in about 14 seconds. */
export const DRIFT = Math.log(4) / 14;
/** The opening widens over the last factor of this much zoom before a hand-over. */
export const MORPH_ZOOM = 2;
/** A scene counts as entered (its stamp, the address's #n) this far into it. */
export const ENTER = 0.15;
/** A bear can be clicked once its circle is at least this many CSS pixels in radius. */
export const BEAR_MIN_RADIUS = 20;

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
export const mod = (a, n) => ((a % n) + n) % n;
/** 0 below edge0, 1 above edge1, a smooth step between. */
export const smoothstep = (edge0, edge1, x) => {
  const s = clamp((x - edge0) / (edge1 - edge0 || 1), 0, 1);
  return s * s * (3 - 2 * s);
};

// ---- Similarities: p -> (x + k p.x, y + k p.y) ----

/** The smallest rectangle of the given aspect that covers bbox [x0, y0, x1, y1], centred on it. */
export function coverBox([x0, y0, x1, y1], aspect = ASPECT) {
  const w = Math.max(x1 - x0, (y1 - y0) * aspect);
  const h = w / aspect;
  return { x: (x0 + x1) / 2 - w / 2, y: (y0 + y1) / 2 - h / 2, w, h };
}
/** S_i: maps the next scene's full frame (width x height) onto the box that covers this scene's door. */
export function doorMap(bbox, width, height) {
  const B = coverBox(bbox, width / height);
  return { k: B.w / width, x: B.x, y: B.y };
}
export const apply = (S, p) => ({ x: S.x + S.k * p.x, y: S.y + S.k * p.y });
export const applyRect = (S, r) => ({ x: S.x + S.k * r.x, y: S.y + S.k * r.y, w: S.k * r.w, h: S.k * r.h });
export const invert = S => ({ k: 1 / S.k, x: -S.x / S.k, y: -S.y / S.k });
/** A ∘ B: first B, then A. */
export const compose = (A, B) => ({ k: A.k * B.k, x: A.x + A.k * B.x, y: A.y + A.k * B.y });
/** The one point S leaves where it is (S is a contraction, so it lies inside its door's box). */
export const fixedPoint = S => ({ x: S.x / (1 - S.k), y: S.y / (1 - S.k) });
/** The camera at u in [0, 1] of a scene whose door map is S: c + (full - c) * k^u, in the scene's own pixels. */
export function frameAt(S, u, width, height) {
  const c = fixedPoint(S);
  const f = S.k ** u;
  return { x: c.x - c.x * f, y: c.y - c.y * f, w: width * f, h: height * f };
}

// ---- Polygons ----

/** Even-odd test; polygon is [[x, y], ...]. */
export function pointInPolygon(x, y, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export const polygonArea = polygon => Math.abs(polygon.reduce((sum, [x, y], i) => {
  const [nx, ny] = polygon[(i + 1) % polygon.length];
  return sum + x * ny - nx * y;
}, 0)) / 2;
/** +1 if the polygon runs clockwise on screen (x right, y down), -1 if anticlockwise. */
export const orientation = polygon => (polygon.reduce((sum, [x, y], i) => {
  const [nx, ny] = polygon[(i + 1) % polygon.length];
  return sum + x * ny - nx * y;
}, 0) >= 0 ? 1 : -1);
// How far from (cx, cy) a ray at (dx, dy) first leaves the polygon (its nearest crossing), or 0 if it never crosses.
function rayPolygon(cx, cy, dx, dy, polygon) {
  let best = Infinity;
  for (let i = 0; i < polygon.length; i += 1) {
    const [ax, ay] = polygon[i];
    const [bx, by] = polygon[(i + 1) % polygon.length];
    const ex = bx - ax;
    const ey = by - ay;
    const den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-12) continue;
    const s = ((ax - cx) * ey - (ay - cy) * ex) / den;
    const v = ((ax - cx) * dy - (ay - cy) * dx) / den;
    if (s > 1e-9 && v >= -1e-9 && v <= 1 + 1e-9) best = Math.min(best, s);
  }
  return Number.isFinite(best) ? best : 0;
}
const rayRect = (dx, dy, hw, hh) => Math.min(Math.abs(dx) > 1e-12 ? hw / Math.abs(dx) : Infinity, Math.abs(dy) > 1e-12 ? hh / Math.abs(dy) : Infinity);
/**
 * The opening's widening, as two radial profiles about the centre of the door's box B: inner, the part of the door
 * seen from that centre (each ray to its first crossing of the outline), and outer, B itself. They are sampled at
 * every vertex's angle and at B's four corners, and more finely wherever a chord of the inner profile would leave the
 * door (a door with a notch, such as the lab's display behind a figure), so that the inner profile lies inside the
 * door and the outer one is exactly B. The opening at a is the door's own outline joined with the profile at a
 * (openingAt()): exactly the door at 0, exactly B at 1, growing in between.
 */
export function morphShape(polygon, bbox, aspect = ASPECT) {
  const B = coverBox(bbox, aspect);
  const cx = B.x + B.w / 2;
  const cy = B.y + B.h / 2;
  const corners = [[B.x, B.y], [B.x + B.w, B.y], [B.x + B.w, B.y + B.h], [B.x, B.y + B.h]];
  const radius = a => rayPolygon(cx, cy, Math.cos(a), Math.sin(a), polygon);
  const point = a => { const r = radius(a); return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; };
  let angles = [...new Set([...polygon, ...corners].map(([x, y]) => Math.atan2(y - cy, x - cx)))].sort((a, b) => a - b);
  // Refine where the chord between two neighbouring samples strays outside the door.
  const strays = (a, b) => {
    const [ax, ay] = point(a);
    const [bx, by] = point(b);
    for (const f of [0.25, 0.5, 0.75]) {
      // A hair towards the centre, so a chord lying on the outline counts as inside.
      const x = ax + (bx - ax) * f;
      const y = ay + (by - ay) * f;
      if (!pointInPolygon(cx + (x - cx) * 0.999, cy + (y - cy) * 0.999, polygon)) return true;
    }
    return false;
  };
  for (let pass = 0; pass < 10; pass += 1) {
    const next = [];
    let split = false;
    for (let i = 0; i < angles.length; i += 1) {
      const a = angles[i];
      const b = i + 1 < angles.length ? angles[i + 1] : angles[0] + 2 * Math.PI;
      next.push(a);
      if (b - a > 1e-4 && strays(a, b)) { next.push(mod((a + b) / 2 + Math.PI, 2 * Math.PI) - Math.PI); split = true; }
    }
    angles = [...new Set(next)].sort((a, b) => a - b);
    if (!split) break;
  }
  const dirs = angles.map(a => [Math.cos(a), Math.sin(a)]);
  return {
    cx, cy,
    dirs,
    inner: dirs.map(([dx, dy]) => rayPolygon(cx, cy, dx, dy, polygon)),
    outer: dirs.map(([dx, dy]) => rayRect(dx, dy, B.w / 2, B.h / 2)),
  };
}
/** The widening profile at a in [0, 1]: inside the door at 0, exactly the door's box B at 1 (clockwise on screen). */
export const morphPoints = (shape, a) => shape.dirs.map(([dx, dy], i) => {
  const r = shape.inner[i] + (shape.outer[i] - shape.inner[i]) * a;
  return [shape.cx + dx * r, shape.cy + dy * r];
});
/**
 * The opening of a door at widening a, as the outlines whose union it is (each clockwise on screen, so a canvas clip
 * with the nonzero rule joins them): the door alone at 0; the door and the widening profile after that.
 */
export function openingAt(polygon, shape, a) {
  const door = orientation(polygon) > 0 ? polygon : [...polygon].reverse();
  return a > 0 ? [door, morphPoints(shape, a)] : [door];
}
/** True when (x, y) is inside the opening (openingAt()). */
export const inOpening = (outlines, x, y) => outlines.some(outline => pointInPolygon(x, y, outline));

/**
 * How far the clip reaches past a door's outline, in the scene's pixels. scenes.json draws each outline 1 to 2 px
 * inside the painted opening (0.93 px at the closest), so a clip on the outline itself would leave a ring of the dark
 * fill round the next scene, several pixels wide on screen by the time the door is big. Widened by 0.9 px, measured
 * against the openings workspace/zoom/tools/doors.py finds, the clip lies 0.02 to 1.8 px inside the rim (median 0.6
 * to 0.8) and crosses it nowhere; at 1 px it would cross by up to 0.09 px.
 */
export const GROW = 0.9;
/**
 * The outline moved d pixels outwards along each corner's bisector (a mitre, at most twice d at a sharp corner), in
 * either orientation. For the small d of GROW it keeps the outline simple.
 */
export function growPolygon(polygon, d) {
  const n = polygon.length;
  const s = orientation(polygon);
  // The outward unit normal of the edge a -> b: (ey, -ex) for an outline that runs clockwise on screen.
  const normal = ([ax, ay], [bx, by]) => {
    const ex = bx - ax;
    const ey = by - ay;
    const len = Math.hypot(ex, ey) || 1;
    return [(s * ey) / len, (-s * ex) / len];
  };
  return polygon.map((p, i) => {
    const [n1x, n1y] = normal(polygon[(i + n - 1) % n], p);
    const [n2x, n2y] = normal(p, polygon[(i + 1) % n]);
    const mx = n1x + n2x;
    const my = n1y + n2y;
    const ml = Math.hypot(mx, my);
    if (ml < 1e-9) return [p[0] + n1x * d, p[1] + n1y * d];
    const reach = d * Math.min(2, 1 / Math.max(0.5, (mx * n1x + my * n1y) / ml));
    return [p[0] + (mx / ml) * reach, p[1] + (my / ml) * reach];
  });
}

// The widening's edge is soft: SOFT_LAYERS nested openings, the widest drawn faintest. Their widenings are spread over
// SOFT of the widening's range, and all reach 1 together at the hand-over, so the outer scene is gone exactly then.
export const SOFT = 0.45;
export const SOFT_LAYERS = 5;
/**
 * The widenings of the nested openings at widening `morph` (0 .. 1), widest first. Drawing the next scene through
 * opening k at opacity 1 / (SOFT_LAYERS - k), widest first, leaves it at (number of openings a point is in) /
 * SOFT_LAYERS: fully there inside the narrowest, fading out over the band to the widest.
 */
export function softOpenings(morph) {
  const top = morph * (1 + SOFT);
  return Array.from({ length: SOFT_LAYERS }, (_, k) => clamp(top - (k * SOFT) / (SOFT_LAYERS - 1), 0, 1));
}
export const softAlpha = k => 1 / (SOFT_LAYERS - k);
/**
 * What the viewer draws for softOpenings(morph): the openings, widest first, each with the opacity to draw the next
 * scene at, with equal widenings merged into one draw (opacity 1 - the product of (1 - each one's)). The last is the
 * narrowest, at opacity 1; openings as wide as it are left out, since its opaque draw would cover them. The same
 * pixels as drawing all SOFT_LAYERS, in at most as many draws, and usually far fewer.
 */
export function softLayers(morph) {
  const widenings = morph > 0 ? softOpenings(morph) : [0];
  const narrowest = widenings[widenings.length - 1];
  const layers = [];
  let k = 0;
  while (k < widenings.length - 1 && widenings[k] !== narrowest) {
    const widening = widenings[k];
    let through = 1;
    for (; k < widenings.length - 1 && widenings[k] === widening; k += 1) through *= 1 - softAlpha(k);
    layers.push({ widening, alpha: 1 - through });
  }
  layers.push({ widening: narrowest, alpha: 1 });
  return layers;
}

// ---- The loop ----

/** The bounding box [x0, y0, x1, y1] of one or more outlines. */
export function outlineBox(outlines) {
  const points = outlines.flat();
  const xs = points.map(p => p[0]);
  const ys = points.map(p => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/**
 * Everything the viewer needs from scenes.json, computed once.
 *
 * The doors. A door has two outlines where its scene has a close-up (scenes.json detail.polygon, traced in the close-up
 * at three times the resolution): the painted opening in the close-up differs from the scene's by a few pixels (up to
 * about 6, and round the lab's hand more), so neither outline fits both pictures. Each is drawn with its own: the
 * scene's picture with door.polygon, the close-up with detail.polygon (doorOpening()'s `closeUp`), and while one fades
 * into the other each picture keeps its own (viewer.js draw()). The box B the next scene is mapped onto covers both,
 * each as widened for the clip, so the next scene reaches every pixel either clip lets through.
 */
export function makeLoop({ width, height, scenes }) {
  const n = scenes.length;
  const aspect = width / height;
  // The clip's outline of each door (GROW past scenes.json's), and the close-up's where there is one.
  const doors = scenes.map(s => growPolygon(s.door.polygon, GROW));
  const closeDoors = scenes.map(s => (s.detail?.polygon ? growPolygon(s.detail.polygon, GROW) : null));
  const boxes = scenes.map((s, j) => outlineBox([doors[j], closeDoors[j]].filter(Boolean)));
  const maps = boxes.map(box => doorMap(box, width, height));
  const logs = maps.map(S => -Math.log(S.k));
  const cum = [0];
  for (let i = 0; i < n; i += 1) cum.push(cum[i] + logs[i]);
  return {
    n, width, height, aspect, scenes, maps, logs, cum, boxes, doors, closeDoors,
    total: cum[n],
    centres: maps.map(fixedPoint),
    // The widening's profile, from scenes.json's own outlines (so it starts inside the door), out to B.
    shapes: scenes.map((s, j) => morphShape(s.door.polygon, boxes[j], aspect)),
    closeShapes: scenes.map((s, j) => (s.detail?.polygon ? morphShape(s.detail.polygon, boxes[j], aspect) : null)),
  };
}
/**
 * Scene j's opening at widening a (0 .. 1), as outlines to clip to (openingAt()): what viewer.js draws through. With
 * `closeUp`, the opening painted in the scene's close-up (where it has one): what to clip to while the close-up is drawn.
 */
export function doorOpening(loop, j, a, closeUp = false) {
  const close = closeUp && loop.closeDoors[j];
  return openingAt(close ? loop.closeDoors[j] : loop.doors[j], close ? loop.closeShapes[j] : loop.shapes[j], a);
}
/** t (any real number) as the scene it is in (0 .. n-1), how far into it (0 .. 1), and the whole turns before it. */
export function split(loop, t) {
  const base = Math.floor(t);
  return { i: mod(base, loop.n), u: t - base, base, turn: Math.floor(base / loop.n) };
}
/** L(t): the log of the magnification from t = 0 to t (unbounded: one turn adds loop.total). */
export function logOf(loop, t) {
  const { i, u, turn } = split(loop, t);
  return turn * loop.total + loop.cum[i] + u * loop.logs[i];
}
/** How close (in log-zoom) L must come to a scene's start to count as on it: far below a pixel, far above rounding. */
export const SNAP = 1e-9;
/**
 * The inverse of logOf. An L within SNAP of a scene's start is that start exactly: an eased trip or a held door lands
 * on L = logOf(start) give or take the last bit, and t must then name the scene it starts, not end the one before
 * it at u = 1 - 1e-15.
 */
export function tOf(loop, L) {
  let turn = Math.floor(L / loop.total);
  let r = L - turn * loop.total;
  if (loop.total - r < SNAP) { turn += 1; r = 0; }
  let i = 0;
  while (i < loop.n - 1 && r >= loop.cum[i + 1] - SNAP) i += 1;
  return turn * loop.n + i + clamp((r - loop.cum[i]) / loop.logs[i], 0, 1);
}
/** The camera at t, in the pixels of the scene t is in. */
export function cameraAt(loop, t) {
  const { i, u } = split(loop, t);
  return { i, u, rect: frameAt(loop.maps[i], u, loop.width, loop.height) };
}
/** Where on the way into scene i the opening starts to widen (0 .. 1). */
export const morphStart = (loop, i) => Math.max(0, 1 - Math.log(MORPH_ZOOM) / loop.logs[i]);
/** How far the opening of scene i's door has widened at u: 0 until morphStart, 1 at the hand-over. */
export function morphAt(loop, i, u) {
  const u0 = morphStart(loop, i);
  return u >= 1 ? 1 : smoothstep(u0, 1, u);
}
/**
 * The point the window keeps in view, as a fraction of the camera's frame: the fixed point c_i (where the zoom goes)
 * for the first half of the scene, then sliding to where the next scene's fixed point will be, so that it is already
 * in place at the hand-over (the crop never jumps from one scene to the next).
 */
export function focusAt(loop, i, u) {
  const S = loop.maps[i];
  const c = loop.centres[i];
  const q = apply(S, loop.centres[(i + 1) % loop.n]);
  const w = smoothstep(0.5, 1, u);
  const f = { x: c.x + (q.x - c.x) * w, y: c.y + (q.y - c.y) * w };
  const R = frameAt(S, u, loop.width, loop.height);
  return { fx: (f.x - R.x) / R.w, fy: (f.y - R.y) / R.h };
}

// ---- The window ----

/**
 * "Cover" fitting of a frame of `aspect` into a window of view.w x view.h CSS pixels: the frame drawn cw x ch at
 * (ox, oy). Wide windows crop top and bottom, tall ones the sides; the crop is centred unless that would put the
 * focus (a fraction of the frame) within `margin` of the window's edge, and then it slides just enough to keep it in.
 * `pan` (CSS pixels, from the visitor looking round) then moves the frame, never so far that it stops covering the
 * window. `room` is how far the pan can usefully go each way from where the crop would be without it.
 */
export function coverFit(view, aspect, focus = { fx: 0.5, fy: 0.5 }, margin = 0.22, pan = null) {
  const ch = Math.max(view.h, view.w / aspect);
  const cw = ch * aspect;
  const keep = (extent, size, f) => {
    let o = (extent - size) / 2;
    const m = extent * margin;
    const at = o + f * size;
    if (at < m) o += m - at;
    else if (at > extent - m) o -= at - (extent - m);
    return clamp(o, extent - size, 0);
  };
  const bx = keep(view.w, cw, focus.fx);
  const by = keep(view.h, ch, focus.fy);
  return {
    ox: clamp(bx + (pan?.x || 0), view.w - cw, 0),
    oy: clamp(by + (pan?.y || 0), view.h - ch, 0),
    cw,
    ch,
    room: { x: [view.w - cw - bx, 0 - bx + 0], y: [view.h - ch - by, 0 - by + 0] },
  };
}
/** A level's mapping from its scene's pixels to the window: screen = a * p + (e, f). */
export const toScreen = (m, x, y) => ({ x: m.a * x + m.e, y: m.a * y + m.f });
export const toScene = (m, x, y) => ({ x: (x - m.e) / m.a, y: (y - m.f) / m.a });

// A scene's close-up (scenes.json "detail": rect [x, y, w, h] of it repainted at three times the resolution) is drawn
// over that rectangle, its edges faded over DETAIL_FEATHER of the scene's pixels, while the scene is the outermost one
// (levels[0] of plan()). It fades in early in the zoom into the scene, from DETAIL_FROM to DETAIL_TO of log-zoom past
// the scene's start (from 10 to 42 percent more magnification than at the hand-over, a second or two at the drift):
// a swap at one zoom would show as a step, since the close-ups' tone differs a little from their scenes'. The fade is
// over long before the opening widens (a test holds every real scene to that), so while the door widens its picture is
// either the scene or the close-up, never both. At the hand-over the scene is still its own picture, as it was through
// the door before: nothing changes there.
export const DETAIL_FEATHER = 24;
export const DETAIL_FROM = 0.1;
export const DETAIL_TO = 0.35;
/** The opacity of scene i's close-up at u in [0, 1) of the zoom into it, while that scene is the outermost one. */
export const detailAlpha = (loop, i, u) => smoothstep(DETAIL_FROM, DETAIL_TO, u * loop.logs[i]);
/** True when rect [x, y, w, h] of a scene drawn under m (toScreen()) meets the window view.w x view.h. */
export const rectInView = (m, [x, y, w, h], view) => {
  const x0 = m.a * x + m.e;
  const y0 = m.a * y + m.f;
  return x0 < view.w && y0 < view.h && x0 + m.a * w > 0 && y0 + m.a * h > 0;
};

/**
 * What to draw at t in a window of view.w x view.h: levels[0] is the scene t is in, drawn over the whole window;
 * each next level is the scene inside the previous one's door, clipped to that door (clip.scene's outline under
 * clip.m, widened by clip.morph). The chain stops at a door smaller than minDoor pixels, one off screen, one whose
 * scene is not loaded (ready(j) false: its painted dark door shows instead), or after maxDepth doors. `pan` moves the
 * crop (coverFit()); since it is in window pixels and the crop's limits are the same either side of a hand-over, a
 * pan that changes smoothly keeps the hand-over seamless.
 */
export function plan(loop, t, view, { ready = () => true, minDoor = 2, maxDepth = 8, pan = null } = {}) {
  const { i, u } = split(loop, t);
  const R = frameAt(loop.maps[i], u, loop.width, loop.height);
  const fit = coverFit(view, loop.aspect, focusAt(loop, i, u), undefined, pan);
  const a = fit.cw / R.w;
  const levels = [{ scene: i, m: { a, e: fit.ox - R.x * a, f: fit.oy - R.y * a }, clip: null }];
  const morph = morphAt(loop, i, u);
  for (let d = 0; d < maxDepth; d += 1) {
    const { scene: j, m } = levels[levels.length - 1];
    // The opening's extent on screen: the door's box (both its outlines), or B while it widens.
    const box = d === 0 && morph > 0 ? (({ x, y, w, h }) => [x, y, x + w, y + h])(coverBox(loop.boxes[j], loop.aspect)) : loop.boxes[j];
    const p0 = toScreen(m, box[0], box[1]);
    const p1 = toScreen(m, box[2], box[3]);
    if (Math.max(p1.x - p0.x, p1.y - p0.y) < minDoor) break;
    if (p1.x < 0 || p1.y < 0 || p0.x > view.w || p0.y > view.h) break;
    const next = (j + 1) % loop.n;
    if (!ready(next)) break;
    const S = loop.maps[j];
    levels.push({ scene: next, m: { a: m.a * S.k, e: m.a * S.x + m.e, f: m.a * S.y + m.f }, clip: { scene: j, m, morph: d === 0 ? morph : 0 } });
  }
  return { i, u, rect: R, fit, morph, levels };
}

/** A scene's bear circles: scenes.json's bear, then any more polar bears painted in it (bear.also, [x, y, r] each). */
export const bearCircles = bear => [{ x: bear.x, y: bear.y, r: bear.r }, ...(bear.also || []).map(([x, y, r]) => ({ x, y, r }))];
/**
 * The bear of the scene t is in, on screen: its centre and radius in CSS pixels, and whether it can be found now (its
 * scene is the outermost one, its centre is in the window, its radius is at least BEAR_MIN_RADIUS, and the opening
 * has not swept over it). A scene with more than one polar bear painted in it (bear.also) counts any of them:
 * `targets` lists them all on screen, and x, y, r and active describe the first that can be found (or the first).
 */
export function bearAt(loop, t, view, pan = null) {
  const p = plan(loop, t, view, { maxDepth: 0, pan });
  const { m } = p.levels[0];
  // Covered once even the faintest edge of the widening opening reaches it.
  const opening = doorOpening(loop, p.i, softOpenings(p.morph)[0]);
  const targets = bearCircles(loop.scenes[p.i].bear).map(bear => {
    const { x, y } = toScreen(m, bear.x, bear.y);
    const r = bear.r * m.a;
    const active = r >= BEAR_MIN_RADIUS && x >= 0 && y >= 0 && x <= view.w && y <= view.h && !inOpening(opening, bear.x, bear.y);
    return { x, y, r, active };
  });
  const chosen = targets.find(b => b.active) || targets[0];
  return { scene: p.i, ...chosen, targets };
}
/** True when a click at (x, y) in the window lands on a bear that can be found now. */
export const bearHit = (bear, x, y) => (bear.targets || [bear]).some(b => b.active && Math.hypot(x - b.x, y - b.y) <= b.r);

/** The scene t has entered (ENTER into it), or -1 in the first moments of a scene, before its stamp is earned. */
export function enteredAt(loop, t) {
  const { i, u } = split(loop, t);
  return u >= ENTER ? i : -1;
}

/** How far into scene `base` (an unwrapped integer) the zoom may go while the scene after it is missing. */
const holdIn = (loop, base) => base + Math.max(0, morphStart(loop, mod(base, loop.n)) - 1e-3);
/**
 * Holds t back where a scene it needs has not loaded: going in, before scene i's opening starts to widen while scene
 * i+1 is missing; going out, at the start of a scene i that is missing. Returns { t, held }. `from` is where t moved
 * from this frame: a long step in (a slow frame in a fast trip) is checked scene by scene from there, so it stops at
 * the first door it may not pass instead of landing in a missing scene and being pushed on past it. A t that is
 * already at a hold, give or take rounding, stays there without counting as pushed against it again.
 */
export function gate(loop, t, ready, from = t) {
  const n = loop.n;
  if (t > from) {
    const first = Math.floor(from);
    let walked = true;
    for (let base = first; base <= Math.floor(t); base += 1) {
      if (!ready(mod(base, n))) {
        if (base === first) { walked = false; break; } // already inside a missing scene: the rule below
        return { t: holdIn(loop, base - 1), held: true };
      }
      if (!ready(mod(base + 1, n))) {
        const limit = holdIn(loop, base);
        return t > limit + 1e-9 ? { t: limit, held: true } : { t, held: false };
      }
    }
    if (walked) return { t, held: false };
  }
  const { i, base } = split(loop, t);
  if (!ready(i)) return { t: base + 1, held: true };
  if (!ready((i + 1) % n)) {
    const limit = holdIn(loop, base);
    if (t > limit + 1e-9) return { t: limit, held: true };
  }
  return { t, held: false };
}

/** The nearer way from t to the start of scene `to` (0 .. n-1), as an unwrapped target t, forward on a tie. */
export function nearestStart(loop, t, to) {
  const ahead = mod(to - t, loop.n);
  const behind = loop.n - ahead;
  if (ahead < 1e-9) return t;
  return ahead <= behind ? t + ahead : t - behind;
}
/** The deep link: "#3" is scene 3, t = 2. Anything else is null. */
export function sceneFromHash(hash, n = 8) {
  const m = /^#?(\d+)$/.exec(String(hash || ''));
  if (!m) return null;
  const k = Number(m[1]);
  return k >= 1 && k <= n ? k - 1 : null;
}
