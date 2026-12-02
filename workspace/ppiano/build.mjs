import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { instrumentPage, opening, SCENES, escape, two } from '../../site/pages.mjs';
import { PARTS } from '../stones/parts.mjs';
const source = fileURLToPath(new URL('.', import.meta.url));
const runtime = ['style.css', 'app.js', 'audio.js', 'camera.js', 'detection.js', 'geometry.js', 'hands.js', 'music.js', 'paper.js', 'renderer.js', 'vision.js', 'vision-worker.js'];

// The page (site/DESIGN.md): the site's instrument frame (instrumentPage(): the head's hooks, the live sky, the header
// with Fun as its section, the scene footer) round index.html, the body of <main>, which opens with a compact opening:
// the old intro's eyebrow, the page's name as the title, the old heading and the privacy sentence as the lede, and the
// headphones on their stand. Fun's sky: Paper Piano is one of its pages.
export const PAGE = Object.freeze({
  path: '/ppiano/',
  title: 'Paper Piano: webcam chords and a paper keyboard',
  description: 'Play chords by raising fingers in front of your webcam, or tap a piano keyboard drawn on paper (experimental). Runs in the browser; nothing is uploaded.',
  opening: {
    id: 'ppiano-title',
    label: 'Browser instrument · Experiment',
    title: 'Paper Piano',
    lede: 'Play chords with your hands and a webcam. The video is processed in your browser and nothing is uploaded.',
  },
});
const SLOT = '<!-- APP_OPENING -->';

/** The page as it ships: /ppiano/index.html. */
export async function renderPaperPiano() {
  const body = await readFile(join(source, 'index.html'), 'utf8');
  if (body.split(SLOT).length !== 2) throw new Error(`Paper Piano: index.html needs ${SLOT} exactly once`);
  const fun = PARTS.findIndex(p => p.id === 'fun');
  const { id, label, title, lede } = PAGE.opening;
  const top = opening({ id, eyebrow: `${two(fun + 1)} / ${two(PARTS.length)} · ${escape(label)}`, title: escape(title), lede: escape(lede), art: SCENES.headphones, modifier: 'opening--compact' });
  return instrumentPage(PAGE.path, PAGE.title, PAGE.description, body.replace(SLOT, () => top), { skyPreset: 'fun', stylesheet: '/ppiano/style.css', script: '/ppiano/app.js' });
}

export async function buildPaperPiano(output) {
  const manifest = JSON.parse(await readFile(join(source, 'assets/manifest.json'), 'utf8'));
  for (const entry of manifest.files) { const bytes = await readFile(join(source, entry.file)); if (bytes.length !== entry.bytes || createHash('sha256').update(bytes).digest('hex') !== entry.sha256) throw new Error(`Paper Piano asset integrity failed: ${entry.file}`); }
  const target = join(output, 'ppiano'); await mkdir(target, { recursive: true });
  for (const file of [...runtime, 'assets', 'vendor']) await cp(join(source, file), join(target, file), { recursive: true });
  await writeFile(join(target, 'index.html'), await renderPaperPiano());
}
