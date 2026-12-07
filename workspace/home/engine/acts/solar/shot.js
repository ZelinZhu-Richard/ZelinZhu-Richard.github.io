// A dive's shot, kept clear of the sun.
//
// A creature is framed from much further back than a planet (it is a large, flat figure),
// further than the inner bodies are from the sun, so the camera's straight approach can put
// the sun, and its glow, into the shot. clearShot turns the approach about the vertical
// through the body, and lifts it, the least it can, until the glow falls outside the frame.
// Pure: plain arrays and numbers, no THREE; the solar act applies the turn it returns.

const DEG = Math.PI / 180;

/** Candidate turns (deg, about the vertical, nearest first) and lifts (deg). */
const TURNS = [0, 15, -15, 30, -30, 45, -45, 60, -60, 75, -75, 90, -90, 110, -110, 130, -130, 155, -155, 180];
const LIFTS = [0, 12, 24, 36];
/** A lift costs this many degrees of turn, so a shot turns before it climbs. */
const LIFT_COST = 1.5;
/** How far (in half-frames) the glow's edge must clear the frame's edge. */
export const SHOT_CLEAR = 0.04;
/** The highest an approach may climb (deg above the ecliptic). */
const MAX_EL = 70;

/** @param {number[]} a @param {number[]} b */
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** @param {number[]} a */
const unit = a => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** @param {number[]} a @param {number[]} b */
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/**
 * How far the sun's glow (a sphere of radius `glow` at the origin) lies outside the frame of
 * a camera at `cam` looking at `aim` (up is +y): in half-frames, positive when the whole
 * glow is outside (or behind the camera), negative when any of it shows.
 * @param {number[]} cam @param {number[]} aim
 * @param {number} fov vertical, degrees @param {number} aspect width / height @param {number} glow
 */
export function sunMargin(cam, aim, fov, aspect, glow) {
  const f = unit([aim[0] - cam[0], aim[1] - cam[1], aim[2] - cam[2]]);
  const r = unit(cross(f, [0, 1, 0]));
  const u = cross(r, f);
  const rel = [-cam[0], -cam[1], -cam[2]];
  const far = Math.hypot(rel[0], rel[1], rel[2]);
  if (far <= glow) return -10;
  const z = dot(rel, f);
  const ang = Math.asin(Math.min(1, glow / far));
  // behind the camera, glow and all
  if (z < 0 && Math.acos(Math.max(-1, Math.min(1, z / far))) - ang > Math.PI / 2) return 10;
  if (z <= 1e-6) return 10;
  const t = Math.tan((fov * DEG) / 2);
  const xn = dot(rel, r) / (z * t * aspect);
  const yn = dot(rel, u) / (z * t);
  const rs = Math.tan(ang) / t;
  return Math.max(Math.abs(xn) - 1 - rs / aspect, Math.abs(yn) - 1 - rs);
}

/**
 * The turn and lift (radians) that keep the sun out of a dive's shot.
 * @param {{
 *   body: number[], dir: number[], dist: number, aimSide: number, aimLift: number,
 *   fov: number, aspect: number, glow: number, minY?: number
 * }} o body: its position; dir: the approach (unit, body to camera); dist: the camera's
 *   distance from the body; aimSide, aimLift: how far the aim sits right of and below the
 *   body (world units), as the act aims; fov (deg), aspect: the camera's; glow: the sun's
 *   glow radius; minY: the approach's least height (its y, as a unit vector)
 * @returns {{ turn: number, lift: number, margin: number }}
 */
export function clearShot(o) {
  const el0 = Math.asin(Math.max(-1, Math.min(1, o.dir[1])));
  const az0 = Math.atan2(o.dir[2], o.dir[0]);
  const minEl = Math.asin(Math.max(-1, Math.min(1, o.minY ?? -1)));
  const tries = [];
  for (const turn of TURNS) for (const lift of LIFTS) tries.push({ turn, lift, cost: Math.abs(turn) + LIFT_COST * lift });
  tries.sort((a, b) => a.cost - b.cost);
  let best = { turn: 0, lift: 0, margin: -Infinity };
  for (const t of tries) {
    const el = Math.max(minEl, Math.min(MAX_EL * DEG, el0 + t.lift * DEG));
    const az = az0 + t.turn * DEG;
    const e = [Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)];
    const cam = [o.body[0] + e[0] * o.dist, o.body[1] + e[1] * o.dist, o.body[2] + e[2] * o.dist];
    const right = unit(cross(e, [0, 1, 0]));
    const aim = [
      o.body[0] - right[0] * o.aimSide,
      o.body[1] - right[1] * o.aimSide - o.aimLift,
      o.body[2] - right[2] * o.aimSide,
    ];
    const margin = sunMargin(cam, aim, o.fov, o.aspect, o.glow);
    const found = { turn: t.turn * DEG, lift: el - el0, margin };
    if (margin >= SHOT_CLEAR) return found;
    if (margin > best.margin) best = found;
  }
  return best;
}
