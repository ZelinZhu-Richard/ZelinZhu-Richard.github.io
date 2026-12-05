import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {SCENES} from '../../../site/pages.mjs';
import {renderDomainExpansion, PAGE} from '../build.mjs';

// The page on the instrument look (tests/app-pages.test.mjs checks the frame of all four app pages): what app.js needs
// from its markup is all there, once, and the sky steps aside while the camera runs.
const html = await renderDomainExpansion();
const read = file => readFile(new URL(`../${file}`, import.meta.url), 'utf8');

test('every element app.js looks up is on the page, once: its ids, each effect\'s guide and help, .experience, the start buttons', async () => {
  const app = await read('app.js');
  const ids = new Set([...app.matchAll(/\$\('([\w-]+)'\)/g)].map(m => m[1]));
  for (const guide of ['domain', 'fire', 'dust']) ids.add(`${guide}-guide`).add(`${guide}-help`);
  assert.ok(ids.size > 25, `app.js looks up ${ids.size} ids`);
  for (const id of ids) assert.equal(html.split(`id="${id}"`).length, 2, `#${id} once`);
  // .experience is what goes fullscreen; both Start camera buttons are .start-trigger.
  assert.equal((html.match(/class="experience app-panel"/g) || []).length, 1);
  assert.equal((html.match(/class="primary start-trigger"/g) || []).length, 2);
  assert.equal((html.match(/name="effect" value="(?:domain|fireball|dust)"/g) || []).length, 3);
  // #title-copy is rewritten for each effect (app.js), so it is not the opening's lede, which motion.js splits into words.
  assert.match(html, /<p id="title-copy" class="app-intro">/);
  assert.doesNotMatch(html, /id="title-copy"[^>]*data-fill/);
  for (const words of ['Video is processed in this browser. It is never uploaded or recorded.', 'This is a toy, not a privacy filter.', 'Nothing is recorded or uploaded, and no microphone is requested.']) assert.ok(html.includes(words), words);
});

test('the opening and its Chinese name, and the live sky steps aside while the camera is starting or running', async () => {
  assert.equal(PAGE.path, '/domainexp/');
  assert.ok(html.includes('<h1 id="domainexp-title" data-reveal="lines" data-parallax-top="14">Domain Expansion<span class="title-aside" lang="zh-Hans">领域展开</span></h1>'));
  // 尘遁 is marked as Chinese wherever it is in English copy: the lede, the picker and the help's heading.
  assert.ok(html.includes('or release <span lang="zh-Hans">尘遁</span> with both palms. Runs in the browser.</p>'), 'the lede');
  assert.equal(html.split('尘遁').length - 1, html.split('<span lang="zh-Hans">尘遁</span>').length - 1 + 2, 'all but the two meta descriptions');
  assert.ok(html.includes(SCENES.camera.src) && html.includes('<body class="domain-page" data-ambient-background="off">'));
  const css = await read('style.css');
  assert.match(css, /html\[data-look="instrument"\] body:has\(#arena:not\(\[data-state="idle"\]\)\) \.skyfield\{display:none\}/);
  assert.ok(html.includes('<div class="arena" id="arena" data-state="idle">'), 'idle at first: the sky runs until the camera does');
  // On phones the title is a size smaller, so "Expansion" fits 360px.
  assert.match(css, /@media\(max-width:899px\)\{html\[data-look="instrument"\] \.domain-page \.opening h1\{font-size:clamp\(44px,12\.5vw,72px\)\}\}/);
  assert.doesNotMatch(await read('index.html'), /#b93c0b|#f4f3ee|#b4b0a7|#161514/i);
});
