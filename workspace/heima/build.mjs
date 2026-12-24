// Writes /art/heima/ ("Dark Horses": the ink film's page, its player and its painted maps) and adds the film to the built
// homepage as its opening. tools/build.mjs runs it after the homepage is copied and before the share cards.
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { heimaPage, withIntro } from './page.mjs';

export const HEIMA_DIR = fileURLToPath(new URL('.', import.meta.url));
export const HEIMA_FILES = Object.freeze(['film.js', 'loop.js', 'worker.js', 'player.js', 'intro.js', 'intro.css', 'page.js', 'page.css', 'still.webp']);

export async function buildHeima(output) {
  const out = join(output, 'art', 'heima');
  await mkdir(join(out, 'assets'), { recursive: true });
  for (const file of HEIMA_FILES) await copyFile(join(HEIMA_DIR, file), join(out, file));
  for (const file of await readdir(join(HEIMA_DIR, 'assets'))) {
    if (/\.(?:webp|js)$/.test(file)) await copyFile(join(HEIMA_DIR, 'assets', file), join(out, 'assets', file));
  }
  await writeFile(join(out, 'index.html'), heimaPage());
  const home = join(output, 'index.html');
  await writeFile(home, withIntro(await readFile(home, 'utf8')));
}
