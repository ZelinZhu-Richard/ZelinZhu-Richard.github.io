// Writes /backprop/ ("Beat Backprop"). tools/build.mjs runs it after the sharks' pass and before the share cards.
import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { backpropPage } from './page.mjs';

const DIR = fileURLToPath(new URL('.', import.meta.url));
export const BACKPROP_FILES = Object.freeze(['app.js', 'net.js', 'tasks.js', 'race.js', 'page.css']);
export async function buildBackprop(output) {
  const out = join(output, 'backprop');
  await mkdir(out, { recursive: true });
  for (const file of BACKPROP_FILES) await copyFile(join(DIR, file), join(out, file));
  await writeFile(join(out, 'index.html'), backpropPage());
}
