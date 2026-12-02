import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {SCENES, MOTION_BOOT} from '../../../site/pages.mjs';
import {renderGym, PAGE, CSP} from '../build.mjs';

// The page on the instrument look (tests/app-pages.test.mjs checks the frame of all four app pages): what app.js needs
// from its markup is all there, once; the policy still allows nothing it does not name; the sky steps aside.
const html = await renderGym();
const read = file => readFile(new URL(`../${file}`, import.meta.url), 'utf8');
const sha = text => `'sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}'`;

test('every element app.js looks up is on the page, once, with the copy the Colophon and VALIDATION.md quote', async () => {
  const app = await read('app.js');
  const ids = new Set([...app.matchAll(/\$\('([\w-]+)'\)/g)].map(m => m[1]));
  assert.ok(ids.size > 40, `app.js looks up ${ids.size} ids`);
  for (const id of ids) assert.equal(html.split(`id="${id}"`).length, 2, `#${id} once`);
  assert.equal((html.match(/data-mode="(?:counter|bird)"/g) || []).length, 2, 'the two mode tabs');
  for (const words of ['Camera counting · experimental', 'Tracking is experimental and its accuracy has not been measured.', 'Camera frames and body positions stay on your device.', 'GitHub Pages logs IP addresses <span aria-hidden="true">↗</span><span class="visually-hidden"> (opens in a new tab)</span></a> for security', 'Pose tracking: MediaPipe Pose Landmarker Lite, run in the browser.']) assert.ok(html.includes(words), words);
  const panel = html.slice(html.indexOf('<section id="workout" class="app-panel"'));
  assert.ok(panel.includes('<button id="start" class="primary">Start camera</button>'), 'Start camera in the panel');
});

test('the policy is the first thing in the head, names the frame\'s two inline parts by hash and still allows no inline code', () => {
  const head = html.slice(0, html.indexOf('</head>'));
  const meta = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(head);
  assert.ok(meta, 'a policy');
  assert.ok(head.indexOf(meta[0]) < head.indexOf('<script') && head.indexOf(meta[0]) < head.indexOf('<link'), 'before every script and stylesheet');
  const policy = meta[1];
  for (const directive of CSP.split('; ')) assert.ok(policy.includes(directive.split(' ')[0]), directive);
  assert.ok(policy.includes("connect-src 'self'") && policy.includes("'wasm-unsafe-eval'") && !/unsafe-inline|unsafe-eval'/.test(policy.replace("'wasm-unsafe-eval'", '')));
  const inlineScripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  const inlineStyles = [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map(m => m[1]);
  assert.deepEqual(inlineScripts, [MOTION_BOOT.slice(8, -9)], 'the boot line is the one inline script');
  assert.equal(inlineStyles.length, 1, 'the menu\'s noscript style is the one inline style');
  assert.match(policy, new RegExp(`script-src 'self' 'wasm-unsafe-eval' ${sha(inlineScripts[0]).replace(/[+/]/g, '\\$&')};`));
  assert.match(policy, new RegExp(`style-src 'self' ${sha(inlineStyles[0]).replace(/[+/]/g, '\\$&')};`));
  // Markup the policy would refuse: a style attribute anywhere after it.
  assert.doesNotMatch(html.slice(html.indexOf(meta[0])), /\sstyle="/, 'no style attribute');
});

test('the opening, and the live sky steps aside while the camera or a flight runs', async () => {
  assert.equal(PAGE.path, '/gym/');
  assert.ok(html.includes('<h1 id="gym-title" data-reveal="lines" data-parallax-top="14">Gym</h1>'));
  assert.ok(html.includes('05 / 07 · Push-up counter and Flying Bird'));
  assert.ok(html.includes(SCENES.camera.src) && html.includes(SCENES.camera.sm));
  const css = await read('style.css');
  // Also while Flying Bird is the open tab: app.js repaints the game canvas every frame there, cover or not.
  assert.match(css, /html\[data-look="instrument"\] body:has\(#stop:not\(\[hidden\]\),#game-pause:not\(\[hidden\]\),#bird-tab\[aria-selected="true"\]\) \.skyfield\{display:none\}/);
  assert.ok(html.includes('<button id="bird-tab" role="tab" aria-selected="false"'), 'the counter tab is open first: the sky runs there');
  // On a narrow stage the camera-off placeholder has the stage to itself: the count waits for the camera.
  assert.match(css, /@container stage \(max-width:760px\)\{\n  html\[data-look="instrument"\] \.stage:not\(\.running\) \.rep-display\{display:none\}/);
  for (const id of ['stop', 'game-pause']) assert.match(html, new RegExp(`<button id="${id}" class="secondary" hidden>`), `#${id} starts hidden`);
  // The game and the tracked body are drawn in the look's colours.
  assert.doesNotMatch(await read('render.js'), /#b93c0b|#f4f3ee|#161514|#8a867e|#57544e/i);
});
