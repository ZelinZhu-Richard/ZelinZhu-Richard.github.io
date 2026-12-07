// The solar system (§18) as the page shows it: one item per section with its planet, its
// creature and its moons (content.solar), the engine's 'bodies:screen' payload checked,
// label placement beside moving bodies, the click-or-drag classifier, wheel deltas in px,
// and the panel's words. Pure: plain node can test it.

/**
 * @typedef {{ id: string, title: string, href: string, external: boolean }} MoonItem
 * @typedef {{
 *   id: string, number: string, title: string, subtitle: string, href: string,
 *   planet: string, creature: string, creatureZh: string, moons: MoonItem[],
 * }} SolarItem
 * @typedef {'planet' | 'creature' | 'moon'} BodyKind
 * @typedef {{ key: string, id: string, kind: BodyKind, body: string, x: number, y: number, r: number, depth: number, visible: boolean }} BodyPoint
 * @typedef {'r' | 'l' | 'b' | 'a'} Side
 * @typedef {{ x: number, y: number, w: number, h: number }} Box
 * @typedef {Box & { side: Side }} LabelBox
 * @typedef {{ x: number, y: number, r: number }} Circle
 * @typedef {{ width: number, height: number, top?: number, bottom?: number, portrait?: boolean, avoid?: Box[], circles?: Circle[] }} View
 */

/** An off-site address (the research poster): http(s) on another host. */
export const isExternal = (/** @type {string} */ href) => /^https?:\/\//i.test(href);

/**
 * The seven sections in stone order, each with its planet, creature and moons.
 * A stone with no solar entry still gets an item (no names, no moons).
 * @param {{ id: string, title: string, subtitle: string, href: string }[]} stones
 * @param {{ bodies?: Record<string, { planet?: string, creature?: string, creatureZh?: string, moons?: { id: string, title: string, href: string }[] }> } | undefined} solar
 * @returns {SolarItem[]}
 */
export function solarItems(stones, solar) {
  const bodies = solar?.bodies || {};
  return stones.map((stone, index) => {
    const body = bodies[stone.id] || {};
    return {
      id: stone.id,
      number: String(index + 1).padStart(2, '0'),
      title: stone.title,
      subtitle: stone.subtitle,
      href: stone.href,
      planet: body.planet || '',
      creature: body.creature || '',
      creatureZh: body.creatureZh || '',
      moons: (body.moons || []).map(moon => ({ id: moon.id, title: moon.title, href: moon.href, external: isExternal(moon.href) })),
    };
  });
}

/** The key a moon's label goes by: moon ids are only unique within their body. */
export const moonKey = (/** @type {string} */ body, /** @type {string} */ id) => `${body}/${id}`;

/**
 * The body's name as the page shows it: the planet before the hatch, the creature after.
 * @param {SolarItem} item
 * @param {'egg' | 'hatching' | 'hatched'} hatch
 */
export const bodyName = (item, hatch) => (hatch === 'hatched' ? item.creature || item.planet : item.planet || item.creature);

/**
 * Fills `{name}` slots in a template.
 * @param {string} template
 * @param {Record<string, string>} values
 */
export const fill = (template, values) => template.replace(/\{(\w+)\}/g, (all, key) => (key in values ? values[key] : all));

/**
 * The panel's words for a dive.
 * @param {SolarItem} item
 * @param {'egg' | 'hatching' | 'hatched'} hatch
 * @param {{ enter: string, back: string, moons: string, noMoons: string }} words content.solar.ui
 */
export function panelText(item, hatch, words) {
  const hatched = hatch === 'hatched';
  return {
    number: item.number,
    name: bodyName(item, hatch),
    zh: hatched ? item.creatureZh : '',
    title: item.title,
    subtitle: item.subtitle,
    enter: fill(words.enter, { title: item.title }),
    back: words.back,
    moonsHeading: words.moons,
    empty: item.moons.length ? '' : words.noMoons,
    moons: item.moons,
  };
}

/**
 * The engine's 'bodies:screen' payload checked and split: the section bodies (planets or
 * creatures, by stone id), the moons (by body and moon id, keyed with moonKey) and the sun's
 * glow (a circle labels keep out of; null when it is not reported or not on screen). Entries
 * that name nothing the page knows are dropped. Returns null for anything but a list.
 * @param {unknown} payload
 * @param {SolarItem[]} items
 * @returns {{ bodies: BodyPoint[], moons: BodyPoint[], sun: { x: number, y: number, r: number } | null } | null}
 */
export function normaliseBodies(payload, items) {
  if (!Array.isArray(payload)) return null;
  const byId = new Map(items.map(item => [item.id, item]));
  /** @type {BodyPoint[]} */ const bodies = [];
  /** @type {BodyPoint[]} */ const moons = [];
  /** @type {{ x: number, y: number, r: number } | null} */ let sun = null;
  for (const entry of payload) {
    if (!entry || typeof entry !== 'object') continue;
    const x = Number(entry.x);
    const y = Number(entry.y);
    if (!Number.isFinite(x) || !Number.isFinite(y) || typeof entry.id !== 'string') continue;
    const r0 = Number(entry.radius ?? entry.r);
    const r = Number.isFinite(r0) && r0 > 0 ? r0 : 0;
    const depth = Number.isFinite(Number(entry.depth)) ? Number(entry.depth) : 0;
    const visible = entry.visible !== false;
    if (entry.kind === 'sun') {
      // r is the glow (radius is the sun's disc): labels keep out of all of it
      const glow = Number(entry.r);
      if (visible && Number.isFinite(glow) && glow > 0) sun = { x, y, r: glow };
    } else if (entry.kind === 'moon') {
      const item = byId.get(entry.body);
      if (!item || !item.moons.some(moon => moon.id === entry.id)) continue;
      moons.push({ key: moonKey(item.id, entry.id), id: entry.id, kind: 'moon', body: item.id, x, y, r, depth, visible });
    } else {
      if (!byId.has(entry.id)) continue;
      const kind = entry.kind === 'creature' ? 'creature' : 'planet';
      bodies.push({ key: entry.id, id: entry.id, kind, body: entry.id, x, y, r, depth, visible });
    }
  }
  return { bodies, moons, sun };
}

// ---- label placement ---------------------------------------------------------------------

/** Space between a body's edge and its label, the frame's edge margin, the gap between labels. */
export const LABEL = Object.freeze({ gap: 8, edge: 12, apartX: 6, apartY: 3, clear: 3 });
const NUDGE = [0, 8, -8, 16, -16, 26, -26];

/**
 * Candidate boxes for one label, best first: the side it had last time, then the outer side
 * on wide screens (below on portrait ones), then the rest, each nudged a little.
 * @param {BodyPoint} p @param {number} w @param {number} h
 * @param {{ width: number, portrait: boolean }} view
 * @param {Side | undefined} last
 */
function candidates(p, w, h, view, last) {
  const outer = p.x >= view.width / 2 ? 'r' : 'l';
  const inner = outer === 'r' ? 'l' : 'r';
  /** @type {Side[]} */
  const order = view.portrait ? ['b', 'a', outer, inner] : [outer, 'b', 'a', inner];
  if (last && order.includes(last)) {
    order.splice(order.indexOf(last), 1);
    order.unshift(last);
  }
  const g = p.r + LABEL.gap;
  /** @type {LabelBox[]} */
  const out = [];
  for (const side of order) {
    for (const n of NUDGE) {
      if (side === 'r') out.push({ x: p.x + g, y: p.y - h / 2 + n, w, h, side });
      else if (side === 'l') out.push({ x: p.x - g - w, y: p.y - h / 2 + n, w, h, side });
      else if (side === 'b') out.push({ x: p.x - w / 2 + n * 2, y: p.y + g, w, h, side });
      else out.push({ x: p.x - w / 2 + n * 2, y: p.y - g - h, w, h, side });
    }
  }
  return out;
}

/** @param {Box} a @param {Box} b @param {number} mx @param {number} my */
const overlaps = (a, b, mx, my) => a.x < b.x + b.w + mx && a.x + a.w + mx > b.x && a.y < b.y + b.h + my && a.y + a.h + my > b.y;

/**
 * Clamps a box inside the frame (left/right edges, the header band, the bottom).
 * @param {LabelBox} box @param {{ width: number, height: number, top: number, bottom: number }} view
 * @returns {LabelBox}
 */
function inside(box, view) {
  const e = LABEL.edge;
  const x = Math.min(Math.max(box.x, e), Math.max(e, view.width - e - box.w));
  const y = Math.min(Math.max(box.y, view.top + e), Math.max(view.top + e, view.height - view.bottom - e - box.h));
  return { ...box, x, y };
}

/**
 * Places a label beside each visible body: close to it, inside the frame (below the header
 * band `top`, above `bottom`), clear of the other labels, of every visible body, of the
 * extra `circles` (the planet a dive is at, for its moons' labels) and of the boxes in
 * `avoid` (the fixed controls, the panel). A body whose centre is under one of those boxes,
 * or below `bottom`, is covered and gets no label. A label keeps the side it had last time
 * (`last`) while that side is free, so labels do not hop as the system turns. When no
 * candidate is free the best one is used, moved inside the frame: a label is always on
 * screen. Bodies are placed nearest first, so the front ones get the best spots.
 * @param {BodyPoint[]} points
 * @param {Map<string, [number, number]>} sizes label width and height by key, CSS px
 * @param {View} viewport
 * @param {Map<string, Side>} [last] the sides from the previous layout
 * @returns {Map<string, LabelBox>} by key, only visible bodies with a known size
 */
export function placeBodyLabels(points, sizes, viewport, last = new Map()) {
  const view = {
    width: viewport.width,
    height: viewport.height,
    top: viewport.top || 0,
    bottom: viewport.bottom || 0,
    portrait: viewport.portrait ?? viewport.height > viewport.width,
  };
  const avoid = (viewport.avoid || []).filter(box => box && box.w > 0 && box.h > 0);
  const covered = (/** @type {BodyPoint} */ p) => p.y > view.height - view.bottom || avoid.some(o => p.x >= o.x && p.x <= o.x + o.w && p.y >= o.y && p.y <= o.y + o.h);
  const shown = points.filter(p => p.visible).sort((a, b) => a.depth - b.depth);
  /** @type {Circle[]} */
  const circles = [...shown, ...(viewport.circles || []).filter(c => c && Number.isFinite(c.x) && Number.isFinite(c.y) && c.r > 0)];
  /** @type {Box[]} */ const placed = [];
  /** @type {Map<string, LabelBox>} */ const out = new Map();
  const e = LABEL.edge;
  /** @param {LabelBox} box */
  const free = box => {
    if (box.x < e || box.y < view.top + e || box.x + box.w > view.width - e || box.y + box.h > view.height - view.bottom - e) return false;
    for (const o of placed) if (overlaps(box, o, LABEL.apartX, LABEL.apartY)) return false;
    for (const o of avoid) if (overlaps(box, o, LABEL.apartX, LABEL.apartY)) return false;
    for (const s of circles) {
      const cx = Math.max(box.x, Math.min(s.x, box.x + box.w));
      const cy = Math.max(box.y, Math.min(s.y, box.y + box.h));
      if (Math.hypot(cx - s.x, cy - s.y) < s.r + LABEL.clear) return false;
    }
    return true;
  };
  for (const p of shown) {
    const size = sizes.get(p.key);
    if (!size || covered(p)) continue;
    const list = candidates(p, size[0], size[1], view, last.get(p.key));
    let pick = list.find(free);
    if (!pick) {
      // Nothing free: the first candidate that at least misses the other labels once moved
      // inside the frame, else simply the first one, inside the frame.
      const moved = list.map(box => inside(box, view));
      pick = moved.find(box => !placed.some(o => overlaps(box, o, LABEL.apartX, LABEL.apartY))) || moved[0];
    }
    placed.push(pick);
    out.set(p.key, pick);
  }
  return out;
}

// ---- input -------------------------------------------------------------------------------

/** A press that moves less than this (CSS px) is a click; more, and it is a drag. */
export const DRAG_THRESHOLD = 5;
/** The same for a finger, which wobbles more than a mouse: a tap stays a tap. */
export const TOUCH_DRAG_THRESHOLD = 10;

/**
 * Tells a click from a drag for one pointer at a time. `down` starts a press, `move`
 * returns the step to orbit by once the press has become a drag (null before that, and for
 * other pointers), `up` says what the press was.
 * @param {number} [threshold] CSS px, unless a press names its own
 */
export function createPressTracker(threshold = DRAG_THRESHOLD) {
  /** @type {{ id: number, x0: number, y0: number, x: number, y: number, slop: number, dragging: boolean } | null} */
  let press = null;
  return {
    /** @param {number} id @param {number} x @param {number} y @param {number} [slop] this press's threshold */
    down(id, x, y, slop = threshold) {
      press = { id, x0: x, y0: y, x, y, slop, dragging: false };
    },
    /**
     * @param {number} id @param {number} x @param {number} y
     * @returns {{ dx: number, dy: number, started: boolean } | null}
     */
    move(id, x, y) {
      if (!press || press.id !== id) return null;
      let started = false;
      if (!press.dragging) {
        if (Math.hypot(x - press.x0, y - press.y0) <= press.slop) return null;
        press.dragging = true;
        started = true;
      }
      const step = { dx: x - press.x, dy: y - press.y, started };
      press.x = x;
      press.y = y;
      return step;
    },
    /**
     * @param {number} id
     * @returns {'click' | 'drag' | null}
     */
    up(id) {
      if (!press || press.id !== id) return null;
      const kind = press.dragging ? 'drag' : 'click';
      press = null;
      return kind;
    },
    /** The press was taken away (pointercancel, the browser scrolled). Returns true if it was a drag. */
    cancel() {
      const was = !!press?.dragging;
      press = null;
      return was;
    },
    get active() {
      return !!press;
    },
    get dragging() {
      return !!press?.dragging;
    },
  };
}

/**
 * A wheel event's vertical delta in CSS px, whatever its deltaMode (lines, pages).
 * @param {{ deltaY: number, deltaMode?: number }} event
 * @param {number} [page] the page height for deltaMode 2
 */
export function wheelPixels(event, page = 800) {
  const d = Number(event.deltaY) || 0;
  if (event.deltaMode === 1) return d * 16;
  if (event.deltaMode === 2) return d * page;
  return d;
}
