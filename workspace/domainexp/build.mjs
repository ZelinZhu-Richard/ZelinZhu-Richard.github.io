import {cp, mkdir, readFile, writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {instrumentPage, opening, SCENES, escape, two} from '../../site/pages.mjs';
import {PARTS} from '../stones/parts.mjs';
const source = fileURLToPath(new URL('.', import.meta.url));
const shared = fileURLToPath(new URL('../ppiano/', import.meta.url));
const runtime = ['style.css', 'app.js', 'camera.js', 'geometry.js', 'render.js', 'fireball.js', 'dust.js', 'vision.js', 'vision-worker.js'];

// The page (site/DESIGN.md): the site's instrument frame (instrumentPage(): the head's hooks, the live sky, the header
// with Fun as its section, the scene footer) round index.html, the body of <main>, which opens with a compact opening:
// the old eyebrow, the name and its Chinese name as the title, the page's description as the lede (the effect's own
// instruction, which app.js rewrites, follows it above the panel), and the camera on its tripod. Fun's sky.
export const PAGE = Object.freeze({
  path: '/domainexp/',
  title: 'Domain Expansion',
  description: 'A webcam hand-tracking toy. Frame a window with your thumbs and index fingers to pixelate it, cast a fireball from an open palm, or release 尘遁 with both palms. Runs in the browser.',
  opening: {
    id: 'domainexp-title',
    label: 'Webcam experiment · MediaPipe Hands · runs in your browser',
    title: 'Domain Expansion',
    aside: '领域展开',
    lede: 'A webcam hand-tracking toy. Frame a window with your thumbs and index fingers to pixelate it, cast a fireball from an open palm, or release 尘遁 with both palms. Runs in the browser.',
  },
});
const SLOT = '<!-- APP_OPENING -->';

/** The page as it ships: /domainexp/index.html. */
export async function renderDomainExpansion() {
  const body = await readFile(join(source, 'index.html'), 'utf8');
  if (body.split(SLOT).length !== 2) throw new Error(`Domain Expansion: index.html needs ${SLOT} exactly once`);
  const fun = PARTS.findIndex(p => p.id === 'fun');
  const {id, label, title, aside, lede} = PAGE.opening;
  // The effect's Chinese name is marked as Chinese, in the lede as in the picker, so it is read in a Chinese voice;
  // motion.js keeps the mark when it fills the lede in word by word.
  const marked = escape(lede).replace('尘遁', '<span lang="zh-Hans">尘遁</span>');
  const top = opening({id, eyebrow: `${two(fun + 1)} / ${two(PARTS.length)} · ${escape(label)}`, title: `${escape(title)}<span class="title-aside" lang="zh-Hans">${escape(aside)}</span>`, lede: marked, art: SCENES.camera, modifier: 'opening--compact'});
  return instrumentPage(PAGE.path, PAGE.title, PAGE.description, body.replace(SLOT, () => top), {skyPreset: 'fun', stylesheet: '/domainexp/style.css', script: '/domainexp/app.js', bodyClass: 'domain-page'});
}

export async function buildDomainExpansion(output) {
  const target = join(output, 'domainexp');
  await mkdir(target, {recursive: true});
  for (const file of runtime) await cp(join(source, file), join(target, file));
  await writeFile(join(target, 'index.html'), await renderDomainExpansion());
  const manifest = JSON.parse(await readFile(join(shared, 'assets/manifest.json'), 'utf8'));
  if (manifest.mediapipe !== '0.10.14') throw new Error('Review the MediaPipe version before updating Domain Expansion.');
  const files = manifest.files.filter(entry => entry.file.startsWith('vendor/mediapipe/') || ['vendor/hand_landmarker.task', 'vendor/MEDIAPIPE-LICENSE.txt'].includes(entry.file));
  if (files.length !== 7) throw new Error('Incomplete hand-tracking dependencies.');
  for (const entry of files) {
    const data = await readFile(join(shared, entry.file));
    if (data.length !== entry.bytes || createHash('sha256').update(data).digest('hex') !== entry.sha256) throw new Error(`Domain Expansion dependency integrity failed: ${entry.file}`);
    await mkdir(join(target, entry.file, '..'), {recursive: true});
    await writeFile(join(target, entry.file), data);
  }
}
