// A section's subpages, drawn as the moons of its planet (or creature) while the camera is
// in a dive there. Layout is pure (moonPosition); the mesh takes THREE from the act.
//
// Moons sit on near-circular orbits spaced out from just beyond the body (or Saturn's
// rings), each on its own slow clock. They are links, so the dive shows them as a ring that
// is turned toward the camera (moonViewPosition) rather than on the body's equator, which a
// dive sees almost edge-on and would stack them in a line: on a wide screen the ring stands
// steeply, so the moons spread above and below the planet and stay clear of the side panel;
// on a tall one it lies nearly flat, so they spread beside it above the bottom sheet.
// A creature's moons ride an ellipse round its flat figure instead (moonFigurePosition).

/** Orbit spacing in body radii: the first moon's orbit, and the step out to the next. */
export const MOON_ORBIT = Object.freeze({ first: 1.6, step: 0.26, ringClear: 0.2 });
/** A moon's radius as a fraction of its body's, smallest to largest (by index, cycling). */
const MOON_SIZES = [0.15, 0.12, 0.17, 0.13, 0.16];
/**
 * How the moons' ring faces the camera, per viewport: `tilt`, the angle of its long axis
 * from the screen's horizontal (radians), and `open`, how far it is turned toward the
 * camera (radians: 0 edge-on, pi/2 face-on). Each moon's own orbit opens a little more or
 * less, so they do not all ride one ellipse.
 */
export const MOON_VIEW = Object.freeze({
  land: Object.freeze({ tilt: 0.8, open: 0.9 }),
  port: Object.freeze({ tilt: 0.12, open: 0.88 }),
});
/** Seconds per orbit for the first moon; outer ones are slower (Kepler, a little softened). */
const MOON_PERIOD = 46;
/** Moon tones (sRGB): grey rock, pale ice, ochre dust, blue-grey. */
const MOON_TONES = ['#a8a39b', '#d8d6cf', '#b69a78', '#8f97a3', '#c9c2b4'];

/**
 * @param {number} index
 * @param {number} bodyRadius
 * @param {number} ring the body's ring (outer radius in body radii, 0: none)
 */
export function moonOrbit(index, bodyRadius, ring = 0) {
  const start = Math.max(MOON_ORBIT.first, ring > 0 ? ring + MOON_ORBIT.ringClear : 0);
  return bodyRadius * (start + MOON_ORBIT.step * index);
}

/** @param {number} index @param {number} bodyRadius */
export function moonRadius(index, bodyRadius) {
  return bodyRadius * MOON_SIZES[index % MOON_SIZES.length];
}

/** @param {number} index */
export function moonTone(index) {
  return MOON_TONES[index % MOON_TONES.length];
}

/**
 * Where moon `index` of `count` is, relative to its body's centre, at `clock` seconds.
 * Writes [x, y, z] into `out`.
 * @param {number} index
 * @param {number} count
 * @param {number} bodyRadius
 * @param {number} ring
 * @param {number} clock
 * @param {number[]} [out]
 */
export function moonPosition(index, count, bodyRadius, ring, clock, out = [0, 0, 0]) {
  const r = moonOrbit(index, bodyRadius, ring);
  const rel = r / moonOrbit(0, bodyRadius, ring);
  const period = MOON_PERIOD * Math.pow(rel, 1.2);
  // spread round the body at the start, then each on its own clock
  const a = (index / Math.max(1, count)) * Math.PI * 2 + 0.6 + (Number.isFinite(clock) ? clock : 0) * ((Math.PI * 2) / period);
  const tilt = 0.18 + 0.11 * ((index * 7) % 3);
  const node = index * 1.9;
  const x = r * Math.cos(a);
  const z = -r * Math.sin(a);
  // tilt the orbit about a node line in the equatorial plane
  const cn = Math.cos(node);
  const sn = Math.sin(node);
  const across = -x * sn - z * cn;
  out[0] = x;
  out[1] = across * Math.sin(tilt);
  out[2] = z;
  return out;
}

/**
 * Where moon `index` of `count` is, relative to its body's centre, on a ring turned toward
 * the camera. `camera` holds the camera's world axes: right, up and forward (into the
 * screen), each a unit [x, y, z]. Writes [x, y, z] into `out`.
 * @param {number} index
 * @param {number} count
 * @param {number} bodyRadius
 * @param {number} ring
 * @param {number} clock
 * @param {{ right: ArrayLike<number>, up: ArrayLike<number>, forward: ArrayLike<number> }} camera
 * @param {{ tilt: number, open: number }} view MOON_VIEW.land or .port
 * @param {number[]} [out]
 */
export function moonViewPosition(index, count, bodyRadius, ring, clock, camera, view, out = [0, 0, 0]) {
  const r = moonOrbit(index, bodyRadius, ring);
  const rel = r / moonOrbit(0, bodyRadius, ring);
  const period = MOON_PERIOD * Math.pow(rel, 1.2);
  const a = (index / Math.max(1, count)) * Math.PI * 2 + 0.6 + (Number.isFinite(clock) ? clock : 0) * ((Math.PI * 2) / period);
  const open = view.open + 0.08 * (((index * 7) % 3) - 1);
  const ct = Math.cos(view.tilt);
  const st = Math.sin(view.tilt);
  const so = Math.sin(open);
  const co = Math.cos(open);
  const ca = Math.cos(a) * r;
  const sa = Math.sin(a) * r;
  const { right: R, up: U, forward: F } = camera;
  for (let k = 0; k < 3; k++) {
    // the long axis on screen, and the short one: across it, and turned away from the camera
    const major = ct * R[k] + st * U[k];
    const across = -st * R[k] + ct * U[k];
    out[k] = ca * major + sa * (so * across + co * F[k]);
  }
  return out;
}

/**
 * A creature is a flat figure facing the camera, wider than it is tall, so its moons ride
 * one rounded box round it in the figure's own plane (a superellipse of power `round`: an
 * ellipse would cut the box's corners, where wing and tail tips reach): `gap` (creature
 * radii) clear of the figure's box, evenly spaced and turning together once every `period`
 * seconds, so they never bunch up the way orbits at different speeds drift together.
 */
export const MOON_FIGURE = Object.freeze({ gap: 0.3, round: 4, period: 150 });

/**
 * Where moon `index` of `count` is, relative to a creature's origin, on the rounded box round
 * its figure. `ring`: the box's centre (cx, cy) and half-sizes (ex, ey) in world units along
 * the camera's right and up (the figure's own axes, since it faces the camera). Writes
 * [x, y, z] into `out`.
 * @param {number} index
 * @param {number} count
 * @param {{ cx: number, cy: number, ex: number, ey: number }} ring
 * @param {number} clock
 * @param {{ right: ArrayLike<number>, up: ArrayLike<number> }} camera
 * @param {number[]} [out]
 */
export function moonFigurePosition(index, count, ring, clock, camera, out = [0, 0, 0]) {
  const a = (index / Math.max(1, count)) * Math.PI * 2 + 0.6 + (Number.isFinite(clock) ? clock : 0) * ((Math.PI * 2) / MOON_FIGURE.period);
  const k = 2 / MOON_FIGURE.round;
  const c = Math.cos(a);
  const sn = Math.sin(a);
  const x = ring.cx + ring.ex * Math.sign(c) * Math.pow(Math.abs(c), k);
  const y = ring.cy + ring.ey * Math.sign(sn) * Math.pow(Math.abs(sn), k);
  const { right: R, up: U } = camera;
  for (let k = 0; k < 3; k++) out[k] = x * R[k] + y * U[k];
  return out;
}

const VERT = /* glsl */ `
varying vec3 vNormalW;
varying vec3 vPosW;
varying vec3 vObj;
void main() {
  vObj = position;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vPosW = w.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

// A small rocky moon: a few soft craters and mottling in object space, lit by the sun.
const FRAG = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uSun;
uniform float uHot;
uniform float uFade;
uniform float uSeed;
varying vec3 vNormalW;
varying vec3 vPosW;
varying vec3 vObj;
float h31(vec3 p) { p = fract(p * 0.1031 + uSeed); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
float vnoise(vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z);
}
void main() {
  vec3 n = normalize(vNormalW);
  vec3 l = normalize(uSun - vPosW);
  vec3 v = normalize(cameraPosition - vPosW);
  vec3 q = normalize(vObj) * 3.0;
  float m = vnoise(q) * 0.55 + vnoise(q * 2.3) * 0.3 + vnoise(q * 5.1) * 0.15;
  float albedo = mix(0.62, 1.08, m);
  float lambert = max(dot(n, l), 0.0);
  float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  vec3 col = uColor * albedo * (0.012 + 1.25 * lambert) + vec3(0.25, 0.88, 0.75) * rim * uHot * 0.7;
  gl_FragColor = vec4(col * uFade, 1.0);
}
`;

/**
 * One moon: a unit sphere the act places and scales, faded in as the dive lands.
 * @param {any} THREE
 * @param {{ index: number, segments: number }} o
 */
export function createMoon(THREE, { index, segments }) {
  const mat = new THREE.ShaderMaterial({
    name: 'solar-moon',
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: {
      uColor: { value: new THREE.Color(moonTone(index)).convertSRGBToLinear() },
      uSun: { value: new THREE.Vector3() },
      uHot: { value: 0 },
      uFade: { value: 0 },
      uSeed: { value: 0.137 * (index + 1) },
    },
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, segments, Math.round(segments * 0.6)), mat);
  mesh.name = `moon:${index}`;
  mesh.visible = false;
  return {
    object3D: mesh,
    /** @param {{ position: ArrayLike<number>, radius: number, sun: ArrayLike<number>, hot: number, fade: number }} s */
    update(s) {
      mesh.position.set(s.position[0], s.position[1], s.position[2]);
      mesh.scale.setScalar(Math.max(1e-4, s.radius));
      mat.uniforms.uSun.value.set(s.sun[0], s.sun[1], s.sun[2]);
      mat.uniforms.uHot.value = s.hot;
      mat.uniforms.uFade.value = s.fade;
      mesh.visible = s.fade > 0.003;
    },
    dispose() {
      mesh.geometry.dispose();
      mat.dispose();
    },
  };
}
