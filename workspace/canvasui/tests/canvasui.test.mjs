// Canvas UI on this site (workspace/canvasui): the vendored components carry their licence and provenance, are
// plain JavaScript, and the adapter keeps them to overlay mode, in the site's colours, out of the way.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { TOKENS, rgb01, PRESSABLE, RIPPLE, RIPPLE_IDLE, GLASS, eligible } from '../adapter.js';
import { CANVASUI_FILES } from '../build.mjs';

const here = file => new URL(`../${file}`, import.meta.url);
const read = file => readFile(here(file), 'utf8');

test('each vendored component starts with the full licence, and the licence file is the upstream one', async () => {
  const licence = await read('vendor/LICENSE.md');
  assert.equal(createHash('sha256').update(licence).digest('hex'), '2a9a221a47f581d7984ca3a568e38fb17d5b6e43164db3f3482b4767c8e8e5b3');
  assert.match(licence, /^# MIT \+ Commons Clause License Condition v1\.0\n\nCopyright \(c\) 2026 David Haz/);
  const lines = licence.trim().split('\n').map(line => ` * ${line}`.trimEnd());
  for (const file of ['vendor/ripple.js', 'vendor/glass.js']) {
    const source = await read(file);
    const head = source.slice(0, source.indexOf('*/'));
    assert.ok(source.startsWith('/*\n'), file);
    for (const line of lines) assert.ok(head.includes(line), `${file}: ${line}`);
    assert.match(head, /https:\/\/canvasui\.dev\/r\/(ripple|glass)-vanilla\.json/);
    assert.match(head, /51a0c077cff39e0588bc124efe53c02007d5fd3c/);
  }
});

test('the components are plain JavaScript that parses, with the one documented local change', async () => {
  for (const file of ['vendor/ripple.js', 'vendor/glass.js', 'adapter.js']) {
    const check = spawnSync(process.execPath, ['--check', fileURLToPath(here(file))], { encoding: 'utf8' });
    assert.equal(check.status, 0, `${file}: ${check.stderr}`);
  }
  const ripple = await read('vendor/ripple.js');
  const glass = await read('vendor/glass.js');
  assert.match(ripple, /export function createRipple\(/);
  assert.match(glass, /export function createGlass\(/);
  // Type syntax is gone (no interfaces, type aliases, generics on calls or non-null assertions left).
  for (const source of [ripple, glass]) assert.doesNotMatch(source, /^\s*(?:export )?(?:interface|type) \w+/m);
  const body = source => source.slice(source.indexOf('*/') + 2);
  assert.equal((body(ripple).match(/Local change/g) || []).length, 4, 'the tint option and its uniform; the density cap and its option');
  assert.match(ripple, /const requested = Math\.min\(window\.devicePixelRatio \|\| 1, cap\) \* scale;/);
  assert.match(ripple, /uniform vec3 uTint;/);
  assert.doesNotMatch(body(glass), /Local change/);
  const readme = await read('vendor/README.md');
  for (const fact of ['https://canvasui.dev/r/ripple-vanilla.json', 'https://canvasui.dev/r/glass-vanilla.json', '51a0c077cff39e0588bc124efe53c02007d5fd3c', '2026-12-01', 'MIT + Commons Clause', 'stripTypeScriptTypes', '`tint`', '`maxPixelRatio`']) assert.ok(readme.includes(fact), fact);
});

test('the adapter uses the site tokens, overlay mode only, and stays out of the way', async () => {
  const css = await readFile(new URL('../../../public/portfolio.css', import.meta.url), 'utf8');
  const token = name => css.slice(css.indexOf('html[data-look="instrument"]{')).match(new RegExp(`${name}:(#[0-9a-f]{6})`))[1];
  assert.deepEqual(TOKENS, { ink: token('--ink'), aurora: token('--accent'), violet: token('--violet'), night: token('--sky-top') });
  assert.deepEqual(rgb01('#39f0a6'), [0.2235, 0.9412, 0.651]);
  assert.throws(() => rgb01('red'), /Not a #rrggbb/);
  assert.deepEqual(RIPPLE.tint, rgb01(TOKENS.aurora), 'the ripple in aurora');
  assert.equal(RIPPLE.refraction, 0, 'overlay: it never bends the page');
  assert.equal(RIPPLE.trigger, 'none', 'only the page\'s own controls send ripples');
  assert.equal(RIPPLE.interval, 0, 'no ripples on their own');
  assert.equal(RIPPLE.maxPixelRatio, 1, 'a soft ring: drawn at 1 buffer px per CSS px');
  assert.ok(RIPPLE_IDLE >= 2000 && RIPPLE_IDLE <= 10000, 'its canvas goes a few seconds after the last press');
  assert.deepEqual([GLASS.zoom, GLASS.blur, GLASS.aberration], [1, 0, 0], 'a clear lens: no zoom, no frost, no colour fringes');
  assert.ok(GLASS.size <= 64, 'a small loupe');
  assert.equal(eligible({ webgl2: true }), true);
  assert.equal(eligible({ webgl2: false }), false);
  assert.equal(eligible({ webgl2: true, reduced: true }), false);
  assert.equal(eligible({ webgl2: true, saveData: true }), false);
  const adapter = await read('adapter.js');
  // The page's HTML is never put into a canvas: every source canvas is a new, detached one.
  assert.equal((adapter.match(/source: root\.createElement\('canvas'\)/g) || []).length, 2);
  assert.doesNotMatch(adapter, /layoutsubtree|drawElementImage|appendChild\(content|\.append\(plate\)|innerHTML/);
  assert.match(adapter, /setAttribute\('aria-hidden', 'true'\)/);
  assert.match(adapter, /webglcontextlost/);
  // No canvas or context until a press: the ripple's canvas is made inside the press handler, and let go when idle.
  const press = adapter.slice(adapter.indexOf('const press = event => {'), adapter.indexOf("root.addEventListener('pointerdown', press"));
  assert.ok(press.includes("overlay(root, 'cui-ripple')"), 'made on the first press');
  assert.equal((adapter.match(/overlay\(root, 'cui-ripple'\)/g) || []).length, 1, 'and nowhere else');
  assert.match(press, /idle = win\.setTimeout\(release, RIPPLE_IDLE\);/);
  assert.match(adapter, /getExtension\('WEBGL_lose_context'\)\?\.loseContext\(\)/, 'its context is released, not left to the collector');
  assert.match(adapter, /prefers-reduced-motion: reduce/);
  for (const imported of adapter.matchAll(/import\('([^']+)'\)/g)) assert.match(imported[1], /^\.\/vendor\/(ripple|glass)\.js$/);
  for (const selector of PRESSABLE.split(',')) assert.ok(!/body|main|html/.test(selector), selector);
  // The overlays are pointer-events none (portfolio.css) and go in print and forced colours.
  for (const name of ['.cui-ripple', '.cui-glass']) assert.match(css, new RegExp(`\\${name}\\{[^}]*pointer-events:none`));
  assert.match(css, /:is\(\.skyfield,\.crank,\.m-ring,\.cui-ripple,\.cui-glass,\.rule\)\{display:none!important\}/);
});

test('the build ships the adapter, the components and the licence, and THIRD_PARTY.md says where they come from', async () => {
  assert.deepEqual(CANVASUI_FILES, ['adapter.js', 'vendor/ripple.js', 'vendor/glass.js', 'vendor/LICENSE.md']);
  const third = await readFile(new URL('../../../THIRD_PARTY.md', import.meta.url), 'utf8');
  assert.match(third, /## Canvas UI/);
  assert.ok(third.includes('so long as\nyou do not sell, sublicense, or redistribute the components themselves') || third.includes('so long as you do not sell, sublicense, or redistribute the components themselves'), 'the licence sentence, quoted');
});
