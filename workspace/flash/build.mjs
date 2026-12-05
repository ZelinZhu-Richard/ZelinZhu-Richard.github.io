import { mkdir, copyFile, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { instrumentPage, opening, SCENES, escape, two } from '../../site/pages.mjs';
import { PARTS } from '../stones/parts.mjs';
const source = fileURLToPath(new URL('.', import.meta.url));
const files = ['card.css', 'editor.css', 'editor.js', 'state.js', 'renderer.js', 'storage.js', 'export.js', 'assets/InstrumentSerif-Regular.ttf', 'assets/OFL.txt'];

// The page (site/DESIGN.md): the site's instrument frame (instrumentPage(): the head's hooks, the live sky, the header
// with Fun as its section, the scene footer) round index.html, the body of <main>, which opens with a compact opening:
// the old subtitle as the eyebrow, the name as the title, the page's description as the lede, and the fanned hand of
// index cards. Fun's sky: Flash is listed on Fun. card.css comes first: the designer's own rules (editor.css) build on it.
export const PAGE = Object.freeze({
  path: '/flash/',
  title: 'Flash: holographic card station',
  description: 'Make a card that catches the light. Design a holographic foil card with live textures, colors, and reflections, then download an interactive card.',
  opening: {
    id: 'flash-title',
    label: 'Holographic card station',
    title: 'Flash',
    lede: 'Make a card that catches the light. Design a holographic foil card with live textures, colors, and reflections, then download an interactive card.',
  },
});
const SLOT = '<!-- APP_OPENING -->';

/** The page as it ships: /flash/index.html. */
export async function renderFlash() {
  const body = await readFile(join(source, 'index.html'), 'utf8');
  if (body.split(SLOT).length !== 2) throw new Error(`Flash: index.html needs ${SLOT} exactly once`);
  const fun = PARTS.findIndex(p => p.id === 'fun');
  const { id, label, title, lede } = PAGE.opening;
  const top = opening({ id, eyebrow: `${two(fun + 1)} / ${two(PARTS.length)} · ${escape(label)}`, title: escape(title), lede: escape(lede), art: SCENES.cards, modifier: 'opening--compact' });
  return instrumentPage(PAGE.path, PAGE.title, PAGE.description, body.replace(SLOT, () => top), { skyPreset: 'fun', stylesheet: ['/flash/card.css', '/flash/editor.css'], script: '/flash/editor.js' });
}

export async function buildFlash(output) {
  const destination = join(output, 'flash');
  await mkdir(join(destination, 'assets'), { recursive: true });
  for (const file of files) await copyFile(join(source, file), join(destination, file));
  await writeFile(join(destination, 'index.html'), await renderFlash());
  const css = await readFile(join(source, 'card.css'), 'utf8');
  const font = (await readFile(join(source, 'assets/InstrumentSerif-Regular.ttf'))).toString('base64');
  await writeFile(join(destination, 'export-assets.js'), `export const exportAssets = ${JSON.stringify({ css, font })};\n`);
}
