import { copyFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const source = fileURLToPath(new URL('.', import.meta.url));

// What ships: the module only (tools/ and tests/ stay in the repo).
export const SKYFIELD_FILES = Object.freeze(['skyfield.js']);

// Copies the module to <output>/skyfield/, served as /skyfield/skyfield.js.
export async function buildSkyfield(output) {
  const target = join(output, 'skyfield');
  await mkdir(target, { recursive: true });
  for (const file of SKYFIELD_FILES) await copyFile(join(source, file), join(target, file));
  return SKYFIELD_FILES.map((file) => `skyfield/${file}`);
}
