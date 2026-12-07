// The solar system inside the centre globe of the instrument on the desk (§18): the sun and one planet per stone,
// in solar units with the sun at the origin and the ecliptic on y = 0. Pure: no three, no
// DOM, no clock; the act passes the clock in.
//
// The planets are our own solar system's, chosen per section (Daily is Mercury, the fastest;
// Fun is Saturn, the ringed one; ...). Sizes and orbits are compressed, not to scale, so the
// whole system fits one frame and every planet is a comfortable thing to point at; their
// order out from the sun and their relative speeds (Kepler's third law) are kept.

import { STONES } from '../../instrument/layout.js';

/**
 * @typedef {'mercury' | 'venus' | 'earth' | 'mars' | 'jupiter' | 'saturn' | 'neptune'} PlanetKind
 * @typedef {{
 *   id: string, planet: PlanetKind, name: string, radius: number, orbit: number,
 *   phase: number, incline: number, node: number, tilt: number, spin: number, ring: number,
 * }} Body
 *   radius: the planet (solar units); orbit: its distance from the sun; phase: its angle on
 *   the orbit at the start (radians, from +X toward -Z); incline: the orbit's tilt to the
 *   ecliptic and node: the line it tilts about (radians); tilt: the planet's axis from the
 *   orbit's normal (radians); spin: turns about its own axis per minute; ring: outer radius
 *   of a ring as a multiple of the planet's radius (0: none)
 */

const DEG = Math.PI / 180;

/** The sun's radius, solar units. */
export const SUN_RADIUS = 2.1;

/** Earth's orbit; the others' speeds follow from theirs by Kepler's third law. */
const EARTH_ORBIT = 9;
/** One Earth orbit takes this long in idle time (s) and this much story time (u). */
export const EARTH_YEAR = Object.freeze({ seconds: 240, u: 8 });

/** One planet per stone, in the stones' (the site's) order. */
export const BODIES = Object.freeze(/** @type {Body[]} */ ([
  { id: 'about', planet: 'earth', name: 'Earth', radius: 0.62, orbit: EARTH_ORBIT, phase: 200 * DEG, incline: 0, node: 0, tilt: 23.4 * DEG, spin: 1.2, ring: 0 },
  { id: 'projects', planet: 'mars', name: 'Mars', radius: 0.46, orbit: 11.4, phase: 318 * DEG, incline: 1.9 * DEG, node: 50 * DEG, tilt: 25.2 * DEG, spin: 1.15, ring: 0 },
  { id: 'research', planet: 'jupiter', name: 'Jupiter', radius: 1.5, orbit: 15.4, phase: 52 * DEG, incline: 1.3 * DEG, node: 100 * DEG, tilt: 3.1 * DEG, spin: 2.6, ring: 0 },
  { id: 'art', planet: 'neptune', name: 'Neptune', radius: 0.88, orbit: 24.2, phase: 138 * DEG, incline: 1.8 * DEG, node: 130 * DEG, tilt: 28.3 * DEG, spin: 1.7, ring: 0 },
  { id: 'fun', planet: 'saturn', name: 'Saturn', radius: 1.22, orbit: 19.8, phase: 248 * DEG, incline: 2.5 * DEG, node: 113 * DEG, tilt: 26.7 * DEG, spin: 2.3, ring: 2.25 },
  { id: 'blog', planet: 'venus', name: 'Venus', radius: 0.58, orbit: 6.6, phase: 96 * DEG, incline: 3.4 * DEG, node: 76 * DEG, tilt: 177.4 * DEG, spin: -0.3, ring: 0 },
  { id: 'daily', planet: 'mercury', name: 'Mercury', radius: 0.36, orbit: 4.6, phase: 12 * DEG, incline: 7 * DEG, node: 48 * DEG, tilt: 0.03 * DEG, spin: 0.4, ring: 0 },
].map(b => Object.freeze(b))));

if (BODIES.map(b => b.id).join() !== STONES.join()) throw new Error('solar bodies: one per stone, in the stones\' order');

const BY_ID = new Map(BODIES.map(b => [b.id, b]));

/** @param {string} id */
export function bodyOf(id) {
  const b = BY_ID.get(id);
  if (!b) throw new TypeError(`solar: no body "${id}"`);
  return b;
}

/**
 * Radians per idle second and per unit of story time, for one body's orbit.
 * @param {Body} b
 */
export function orbitRates(b) {
  const k = Math.pow(EARTH_ORBIT / b.orbit, 1.5);
  return { perSecond: ((2 * Math.PI) / EARTH_YEAR.seconds) * k, perU: ((2 * Math.PI) / EARTH_YEAR.u) * k };
}

/** C1 smoothstep. @param {number} a @param {number} b @param {number} x */
function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/**
 * How far out each planet has swung as the system opens (`solar` 0..1): the inner ones
 * first, each over half the range, so they leave the sun one after another.
 * @param {number} solar
 * @param {Body} b
 */
export function openAmount(solar, b) {
  const order = [...BODIES].sort((x, y) => x.orbit - y.orbit).indexOf(b);
  const a = (order / (BODIES.length - 1)) * 0.5;
  return smoothstep(a, a + 0.5, Number.isFinite(solar) ? solar : 1);
}

/**
 * Where a body is: its orbit angle from the story time and the idle clock, its distance
 * from the sun from `solar` (at 0 every planet is just inside the sun's surface), and its
 * orbit's small tilt. Writes [x, y, z] into `out`.
 * @param {Body} b
 * @param {{ u: number, clock: number, solar: number }} at u: story time; clock: idle seconds
 *   (the act stops it while a planet is hovered or dived to, and under reduced motion)
 * @param {number[]} [out]
 * @returns {number[]}
 */
export function bodyPosition(b, at, out = [0, 0, 0]) {
  const rate = orbitRates(b);
  const u = Number.isFinite(at.u) ? at.u : 0;
  const clock = Number.isFinite(at.clock) ? at.clock : 0;
  const a = b.phase + rate.perU * u + rate.perSecond * clock;
  const k = openAmount(at.solar, b);
  const r = SUN_RADIUS * 0.7 + (b.orbit - SUN_RADIUS * 0.7) * k;
  // the orbit in its own plane, then tilted about its node line
  const x = r * Math.cos(a);
  const z = -r * Math.sin(a);
  const cn = Math.cos(b.node);
  const sn = Math.sin(b.node);
  // component across the node line rises by sin(incline)
  const across = -x * sn - z * cn;
  out[0] = x;
  out[1] = across * Math.sin(b.incline) * k;
  out[2] = z;
  return out;
}

/**
 * A body's radius as the system opens: small as it leaves the sun, full on its orbit.
 * @param {Body} b
 * @param {number} solar
 */
export function bodyRadius(b, solar) {
  return b.radius * (0.35 + 0.65 * openAmount(solar, b));
}

/**
 * How big a body's creature is once it has hatched (solar units, the radius it fills): a
 * little larger than the planets, so a constellation can be read from the whole system.
 * @param {Body} b
 */
export function creatureRadius(b) {
  return 1.35 + 1.2 * b.radius;
}

/** The outermost thing in the system (Neptune's orbit plus its radius), solar units. */
export const SYSTEM_RADIUS = Math.max(...BODIES.map(b => b.orbit + b.radius * Math.max(1, b.ring)));
