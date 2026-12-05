import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mountSkyfield, SKYFIELD_PRESETS, SKYFIELD_PRESET_NAMES, __skyfield as K } from '../skyfield.js';
import { buildSkyfield, SKYFIELD_FILES } from '../build.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const file = join(root, 'skyfield.js');
const source = await readFile(file, 'utf8');
const TIERS = [0, 1, 2];
const SECTIONS = ['page', 'research', 'about', 'projects', 'art', 'fun', 'blog', 'daily'];

test('the module parses with node --check', () => {
  const r = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
});

test('it exports the page API and every section preset', () => {
  assert.equal(typeof mountSkyfield, 'function');
  assert.deepEqual([...SKYFIELD_PRESET_NAMES], SECTIONS);
  for (const name of SECTIONS) assert.ok(Object.isFrozen(SKYFIELD_PRESETS) && SKYFIELD_PRESETS[name]);
  assert.throws(() => K.resolvePreset('nope'), TypeError);
  assert.throws(() => K.resolvePreset('constructor'), TypeError, 'prototype keys are not presets');
  assert.equal(K.resolvePreset('page').seed, 7, "'page' keeps the homepage's seed");
});

test('it is standalone: no imports of any kind, no Node or DOM access at load', () => {
  assert.doesNotMatch(source, /^\s*import\s|\bimport\s*\(|\brequire\s*\(/m);
  for (const m of source.matchAll(/from\s+['"]([^'"]+)['"]/g)) assert.match(m[1], /^\.{0,2}\//, `bare import ${m[1]}`);
});

test('it stays within its size budget (about 40 KB of source)', () => {
  assert.ok(Buffer.byteLength(source) <= 41 * 1024, `${Buffer.byteLength(source)} bytes`);
});

const decls = (src, kind) => {
  const out = new Map();
  for (const m of src.matchAll(new RegExp(`^${kind}\\s+(\\w+)\\s+([^;]+);`, 'gm'))) {
    for (const part of m[2].split(',')) out.set(part.trim().replace(/\[.*\]$/, ''), m[1]);
  }
  return out;
};

for (const tier of TIERS) {
  const frag = K.fragmentSource(tier);
  test(`tier ${tier}: both shaders are GLSL ES 3.00 and the varyings match`, () => {
    for (const src of [K.VERT, frag]) assert.ok(src.startsWith('#version 300 es\n'), '#version must be the first line');
    const outs = decls(K.VERT, 'out');
    const ins = decls(frag, 'in');
    assert.deepEqual([...ins.entries()].sort(), [...outs.entries()].sort());
    assert.deepEqual([...decls(frag, 'out').values()], ['vec4'], 'one colour output');
    assert.match(frag, /precision highp float;/);
  });

  test(`tier ${tier}: every loop has a constant bound`, () => {
    const defines = new Map([...frag.matchAll(/^#define (\w+) (.+)$/gm)].map((m) => [m[1], m[2].trim()]));
    const loops = [...(K.VERT + frag).matchAll(/for\s*\(([^)]*)\)/g)].map((m) => m[1]);
    assert.ok(loops.length >= 8);
    for (const head of loops) {
      const m = /^int (\w+) = 0; \1 < (\w+); \1\+\+$/.exec(head.trim());
      assert.ok(m, `loop shape: for (${head})`);
      const bound = /^\d+$/.test(m[2]) ? m[2] : defines.get(m[2]);
      assert.match(String(bound), /^\d+$/, `bound ${m[2]} must be an integer constant`);
    }
  });

  test(`tier ${tier}: no int literal where WebGL needs a float`, () => {
    // Desktop GLSL converts 2 to 2.0 silently, WebGL refuses: outside int code, write 2.0.
    const intLine = /\b(int|uint|ivec\d|uvec\d|for)\b|\[|gl_VertexID|^\s*#|>>|<<|&|\^|\b[ijk] [<>]=? \d/;
    for (const [i, line] of (K.VERT + frag).split('\n').entries()) {
      if (intLine.test(line)) continue;
      const code = line.replace(/\/\/.*$/, '');
      const bad = code.match(/(?<![\w.])(?<!e-)\d+(?![\w.])/g);
      assert.equal(bad, null, `line ${i + 1}: ${line.trim()}`);
    }
  });

  test(`tier ${tier}: every uniform is fed by frameUniforms, and nothing else`, () => {
    const declared = new Set([...decls(K.VERT, 'uniform').keys(), ...decls(frag, 'uniform').keys()]);
    const m = K.resolvePreset('page');
    const U = K.frameUniforms(m, { w: 100, h: 60, dpr: 1, pitch: 20, yaw: 0, time: 0, zones: [], feather: 10, dim: 0.8, ceiling: 0.018 });
    assert.deepEqual(new Set(Object.keys(U)), declared);
  });
}

test('frameUniforms gives finite, well-formed values for every preset, aspect and scroll', () => {
  const sizes = [[1080, 675], [468, 1013], [1920, 810], [320, 240]];
  for (const name of SECTIONS) {
    const m = K.resolvePreset(name);
    for (const [w, h] of sizes) {
      for (const scroll of [0, 0.5, 1]) {
        const a = K.viewAngles(m, scroll, 0.3, -0.4);
        const U = K.frameUniforms(m, { w, h, dpr: 0.75, pitch: a.pitch, yaw: a.yaw, time: 12, zones: [[100, -1e5, 600, 1e5]], feather: 120, dim: 0.8, ceiling: 0.018 });
        for (const [k, [t, v]] of Object.entries(U)) {
          const vals = Array.isArray(v) ? v : [v];
          assert.ok(vals.every(Number.isFinite), `${name} ${w}x${h} ${k}`);
          const n = { f: 1, v2: 2, v3: 3, v4: 4, m3: 9, m3a: 45, v4a: 4 * (k === 'uZone' ? K.ZONE_N : K.HERO_N) }[t];
          assert.equal(vals.length, n, `${k} length`);
        }
        assert.ok(Math.abs(Math.hypot(...U.uGalPole[1]) - 1) < 1e-9);
        assert.ok(Math.abs(Math.hypot(...U.uGalCore[1]) - 1) < 1e-9);
        assert.ok(Math.abs(U.uGalPole[1].reduce((s, x, i) => s + x * U.uGalCore[1][i], 0)) < 1e-9, 'core lies in the band plane');
        assert.ok(U.uAurFrame[1][1] > 0, 'aurora distance');
        assert.ok(U.uCeil[1] <= 0.0228, 'ceiling keeps --muted at 7:1');
      }
    }
  }
});

test('scrolling down the page pans the sky up and left (camera pitches down, yaws right)', () => {
  const m = K.resolvePreset('research');
  const top = K.viewAngles(m, 0, 0, 0);
  const rest = K.viewAngles(m, 0.5, 0, 0);
  const end = K.viewAngles(m, 1, 0, 0);
  assert.deepEqual(rest, { pitch: m.pitch, yaw: m.yaw }, 'mid-scroll is the composed rest pose');
  assert.ok(top.pitch > rest.pitch && rest.pitch > end.pitch);
  assert.ok(end.yaw > top.yaw);
  assert.ok(top.pitch - end.pitch <= 12, 'a few degrees, not a fly-through');
});

test('buffer scale: 0.5 to 0.75 of the device pixels by tier, within a pixel budget', () => {
  assert.equal(K.bufferScale(0, 1, 1440, 900), 0.5);
  assert.equal(K.bufferScale(1, 1, 1440, 900), 0.6);
  assert.equal(K.bufferScale(2, 1, 1440, 900), 0.75);
  assert.equal(K.bufferScale(2, 3, 300, 200), 1.5, 'DPR counts up to 2');
  for (const tier of TIERS) {
    const s = K.bufferScale(tier, 2, 2560, 1440);
    assert.ok(2560 * 1440 * s * s <= [0.45e6, 1e6, 2e6][tier] + 1);
  }
});

function fakeCanvas() {
  return {
    style: {},
    dataset: {},
    clientWidth: 800,
    clientHeight: 600,
    width: 300,
    height: 150,
    getContext: () => null,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
    addEventListener() {},
    removeEventListener() {},
  };
}

test('without WebGL2 it draws nothing, leaves the canvas empty and keeps the API usable', async () => {
  const canvas = fakeCanvas();
  const sky = mountSkyfield(canvas, { preset: 'research' });
  for (const k of ['setScroll', 'setPointer', 'setQuietZones', 'setPreset', 'pause', 'resume', 'hold', 'dispose', 'stats']) assert.equal(typeof sky[k], 'function', k);
  assert.equal(sky.stats().status, 'pending', 'nothing starts before the browser is idle');
  assert.equal(await sky.ready, false);
  assert.equal(sky.stats().status, 'unsupported');
  assert.equal(canvas.dataset.skyfield, 'unsupported');
  assert.equal(canvas.width, 300, 'the canvas is not resized or drawn');
  sky.setScroll(0.4);
  sky.setPointer(2, -3);
  sky.setQuietZones([{ left: 10, right: 20 }, null, { x: 0, y: 0, width: 5, height: 5 }]);
  sky.pause();
  sky.resume();
  sky.setPreset('art');
  assert.equal(sky.stats().preset, 'art');
  assert.throws(() => sky.setPreset('nope'), TypeError);
  sky.dispose();
  assert.equal(sky.stats().status, 'disposed');
});

test('an unknown preset fails loudly at mount', () => {
  assert.throws(() => mountSkyfield(fakeCanvas(), { preset: 'nope' }), TypeError);
});

test('dispose before start cancels it', async () => {
  const canvas = fakeCanvas();
  let asked = false;
  canvas.getContext = () => ((asked = true), null);
  const sky = mountSkyfield(canvas);
  sky.dispose();
  assert.equal(await sky.ready, false);
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(asked, false, 'no context is requested after dispose');
});

// A stub WebGL2 context and browser clock: runs the real runtime path in Node.
function stubBrowser({ reduced = false } = {}) {
  const saved = {};
  for (const k of ['requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback', 'matchMedia', 'devicePixelRatio']) saved[k] = globalThis[k];
  Object.assign(globalThis, {
    requestAnimationFrame: (f) => setTimeout(() => f(performance.now()), 8),
    cancelAnimationFrame: (id) => clearTimeout(id),
    requestIdleCallback: (f) => setTimeout(f, 0),
    cancelIdleCallback: (id) => clearTimeout(id),
    matchMedia: (q) => ({ matches: reduced && q.includes('reduced-motion'), addEventListener() {}, removeEventListener() {} }),
    devicePixelRatio: 1,
  });
  const restore = () => Object.assign(globalThis, saved);
  const frag = K.fragmentSource(2);
  const names = [...decls(K.VERT, 'uniform').keys(), ...decls(frag, 'uniform').keys()];
  const arrays = new Set(['uStarR', 'uZone', 'uHeroPos', 'uHeroCol']);
  const calls = { draws: 0, set: new Set(), lost: 0 };
  const record = (l) => calls.set.add(l.name);
  const gl = {
    VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, LINK_STATUS: 3, ACTIVE_UNIFORMS: 4, TRIANGLES: 5, RENDERER: 6,
    createShader: () => ({}), shaderSource() {}, compileShader() {}, attachShader() {}, deleteShader() {},
    createProgram: () => ({}), linkProgram() {}, useProgram() {}, deleteProgram() {},
    getProgramParameter: (p, k) => (k === 4 ? names.length : true),
    getActiveUniform: (p, i) => ({ name: arrays.has(names[i]) ? `${names[i]}[0]` : names[i] }),
    getUniformLocation: (p, name) => ({ name }),
    getShaderInfoLog: () => '', getProgramInfoLog: () => '',
    getExtension: (n) => (n === 'WEBGL_lose_context' ? { loseContext: () => calls.lost++ } : null),
    getParameter: () => 'Stub GPU',
    createVertexArray: () => ({}), bindVertexArray() {}, viewport() {},
    uniform1f: record, uniform2fv: record, uniform3fv: record, uniform4fv: record, uniformMatrix3fv: record,
    drawArrays: () => calls.draws++,
  };
  const canvas = { ...fakeCanvas(), getContext: (kind) => (kind === 'webgl2' ? gl : null) };
  return { canvas, calls, names, restore };
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('with WebGL2 it compiles when idle, sizes the buffer, feeds every uniform and fades in', async () => {
  const { canvas, calls, names, restore } = stubBrowser();
  try {
    const sky = mountSkyfield(canvas, { preset: 'research', tier: 2 });
    sky.setQuietZones([{ left: 200, right: 600 }, canvas]);
    sky.setScroll(0.25);
    assert.equal(await sky.ready, true);
    assert.equal(canvas.dataset.skyfield, 'ready');
    assert.equal(canvas.style.opacity, '1');
    assert.match(canvas.style.transition, /opacity 1200ms/);
    assert.deepEqual([canvas.width, canvas.height], [600, 450], '0.75 of 800x600 at DPR 1');
    assert.deepEqual(new Set(calls.set), new Set(names), 'every uniform set');
    const s = sky.stats();
    assert.equal(s.status, 'running');
    assert.equal(s.tier, 2);
    assert.equal(s.scale, 0.75);
    await wait(400);
    const drawn = calls.draws;
    assert.ok(drawn >= 4 && drawn <= 16, `drift draws at about 30 fps, got ${drawn} in ~0.4 s`);
    sky.pause();
    await wait(60);
    const paused = calls.draws;
    await wait(200);
    assert.equal(calls.draws, paused, 'nothing draws while paused');
    sky.resume();
    await wait(150);
    assert.ok(calls.draws > paused, 'drawing resumes');
    sky.dispose();
    assert.equal(calls.lost, 1, 'the context is released');
    const after = calls.draws;
    await wait(100);
    assert.equal(calls.draws, after);
  } finally {
    restore();
  }
});

test('under prefers-reduced-motion it draws one still frame and ignores scroll and pointer', async () => {
  const { canvas, calls, restore } = stubBrowser({ reduced: true });
  try {
    const sky = mountSkyfield(canvas, { preset: 'page', tier: 1 });
    assert.equal(await sky.ready, true);
    assert.equal(canvas.style.transition, 'none');
    await wait(150);
    assert.equal(calls.draws, 1);
    sky.setScroll(0.9);
    sky.setPointer(1, 1);
    await wait(150);
    assert.equal(calls.draws, 1, 'scroll and pointer do not move a still sky');
    sky.setQuietZones([{ left: 0, right: 100 }]);
    await wait(150);
    assert.equal(calls.draws, 2, 'a layout change redraws the still frame once');
    assert.equal(sky.stats().reducedMotion, true);
    sky.dispose();
  } finally {
    restore();
  }
});

test('held, it stops drifting where it is, ignores scroll and pointer, and still redraws when its zones change', async () => {
  const { canvas, calls, restore } = stubBrowser();
  try {
    const sky = mountSkyfield(canvas, { preset: 'page', tier: 1 });
    assert.equal(await sky.ready, true);
    await wait(120);
    sky.hold(true);
    assert.equal(sky.stats().held, true);
    await wait(60);
    const held = calls.draws;
    const time = sky.stats().time;
    await wait(200);
    assert.equal(calls.draws, held, 'no drift while held');
    assert.equal(sky.stats().time, time, 'its clock stops where it was (no jump to the still frame)');
    sky.setScroll(0.9);
    sky.setPointer(1, 1);
    await wait(150);
    assert.equal(calls.draws, held, 'scroll and pointer wait');
    sky.setQuietZones([{ left: 0, right: 100 }]);
    await wait(150);
    assert.equal(calls.draws, held + 1, 'a layout change redraws once, so the text keeps its dimmed sky');
    sky.hold(false);
    await wait(200);
    assert.ok(calls.draws > held + 2, 'it moves again');
    assert.ok(sky.stats().time > time, 'from where it stopped');
    sky.dispose();
  } finally {
    restore();
  }
});

test('the build copies the module to skyfield/', async () => {
  const out = await mkdtemp(join(tmpdir(), 'skyfield-build-'));
  try {
    assert.deepEqual([...SKYFIELD_FILES], ['skyfield.js']);
    const written = await buildSkyfield(out);
    assert.deepEqual(written, ['skyfield/skyfield.js']);
    assert.equal(await readFile(join(out, 'skyfield', 'skyfield.js'), 'utf8'), source);
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});

// The real GLSL on the GPU, no browser: CGL through ctypes (macOS only).
const python = process.platform === 'darwin' && spawnSync('python3', ['-c', 'import numpy, PIL'], { encoding: 'utf8' }).status === 0;
test('every tier compiles and draws on the system OpenGL', { skip: !python && 'needs macOS, python3, numpy and Pillow' }, () => {
  const r = spawnSync('python3', [join(root, 'tools', 'render.py'), '--check'], { encoding: 'utf8', timeout: 60000 });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  assert.match(r.stdout, /tier 2: compiled and drew/);
  assert.ok(existsSync(join(root, 'tools', 'export.mjs')));
});
