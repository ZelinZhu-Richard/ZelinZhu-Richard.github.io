// Writes /fox/ ("Thirty-Second Fox": the game's page and its code, and the galaxy that Art draws with the same code).
// tools/build.mjs runs it after Domain Expansion, whose camera, tracking code and vendored hand model the game uses from
// /domainexp/ (so nothing large ships twice), after the sharks' pass, and before the share cards.
import { access, copyFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { foxPage } from './page.mjs';

export const FOX_DIR = fileURLToPath(new URL('.', import.meta.url));
export const FOX_FILES = Object.freeze(['app.js', 'game.js', 'learner.js', 'language.js', 'model.js', 'signs.js', 'hands.js', 'demo.js', 'draw.js', 'fox.js', 'galaxy.js', 'mind.js', 'random.js', 'page.css', 'mind.css', 'still.webp', 'mind.webp']);
export const FOX_BORROWS = Object.freeze(['camera.js', 'vision.js', 'vision-worker.js', 'vendor/hand_landmarker.task', 'vendor/mediapipe/vision_bundle.mjs']);

export async function buildFox(output) {
  const out = join(output, 'fox');
  await mkdir(out, { recursive: true });
  for (const file of FOX_FILES) await copyFile(join(FOX_DIR, file), join(out, file));
  for (const file of FOX_BORROWS) await access(join(output, 'domainexp', file)).catch(() => { throw new Error(`Thirty-Second Fox needs /domainexp/${file}: build Domain Expansion first`); });
  await writeFile(join(out, 'index.html'), foxPage());
}
