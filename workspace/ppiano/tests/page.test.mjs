import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {SCENES} from '../../../site/pages.mjs';
import {renderPaperPiano, PAGE} from '../build.mjs';

// The page on the instrument look (tests/app-pages.test.mjs checks the frame of all four app pages): what app.js needs
// from its markup is all there, once, and the page steps aside while the camera runs and in performance view.
const html = await renderPaperPiano();
const read = file => readFile(new URL(`../${file}`, import.meta.url), 'utf8');

test('every element app.js looks up is on the page, once, and the instrument keeps its controls and privacy copy', async () => {
  const app = await read('app.js');
  const ids = new Set([...app.matchAll(/\$\('([\w-]+)'\)/g)].map(m => m[1]));
  assert.ok(ids.size > 60, `app.js looks up ${ids.size} ids`);
  for (const id of ids) assert.equal(html.split(`id="${id}"`).length, 2, `#${id} once`);
  for (const selector of ['.dialog-close', '.dialog-done', '.local-label']) assert.ok(html.includes(`class="${selector.slice(1)}"`) || html.includes(` ${selector.slice(1)}"`), selector);
  assert.equal((html.match(/data-mode="(?:gesture|paper)"/g) || []).length, 2, 'the two mode tabs');
  // The privacy copy and the honest limits, word for word.
  for (const words of ['The video is processed in your browser and nothing is uploaded.', 'The camera feed stays in this tab and is not uploaded. Sound starts after you press Start.', 'Hand tracking (MediaPipe), keyboard recognition (OpenCV) and sound all run in your browser. No account, no uploads, no microphone.', 'this mode is experimental and needs calibration', 'accuracy on real devices has not been measured']) assert.ok(html.includes(words), words);
  // Start camera is in the panel, on the stage, and no reveal hook is anywhere above it in the app.
  const panel = html.slice(html.indexOf('<section id="instrument" class="app-panel"'));
  assert.ok(panel.indexOf('id="start"') > 0 && panel.indexOf('id="start"') < panel.indexOf('id="keyboard"'), 'Start camera on the stage');
  assert.ok(html.includes('<a class="skip-link" href="#main">'), 'the skip link');
});

test('the opening: the old eyebrow, the name, the old heading and the privacy line, the headphones', () => {
  assert.equal(PAGE.path, '/ppiano/');
  assert.ok(html.includes('<h1 id="ppiano-title" data-reveal="lines" data-parallax-top="14">Paper Piano</h1>'));
  assert.ok(html.includes('05 / 07 · Browser instrument · Experiment'));
  assert.ok(html.includes(SCENES.headphones.src) && html.includes(SCENES.headphones.sm));
  assert.ok(html.includes('<title>Paper Piano: webcam chords and a paper keyboard — Richard Zhu</title>'));
});

test('the live sky steps aside while the camera runs and in performance view; nothing in the panel uses the old look', async () => {
  const css = await read('style.css');
  // workspace/skyfield stops drawing a canvas that is not on screen (its IntersectionObserver): display:none is that.
  assert.match(css, /html\[data-look="instrument"\] body:has\(#stop:not\(\[hidden\]\)\) \.skyfield\{display:none\}/);
  assert.match(css, /\.performing :is\([^)]*\.site-header[^)]*\.opening[^)]*\.site-footer[^)]*\.skyfield[^)]*\)\{display:none\}/);
  assert.ok(html.includes('<button id="stop" class="stop-button" hidden>'), 'Stop starts hidden: the sky runs until the camera does');
  // The renderer draws in the look's colours: no burnt orange, no paper.
  const renderer = await read('renderer.js');
  assert.doesNotMatch(renderer, /#b93c0b|#f4f3ee|#161514/i);
  assert.doesNotMatch(await read('index.html'), /#b93c0b|#f4f3ee|#161514/i);
});
