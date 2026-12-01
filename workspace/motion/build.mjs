import { cp, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const source = fileURLToPath(new URL('.', import.meta.url));

// The motion system for the instrument pages (site/DESIGN.md, "Motion"), served at /motion/motion.js.
// site/pages.mjs loads it as a module on pages that wear the instrument look.
export const MOTION_FILES = ['motion.js'];

export async function buildMotion(output) {
  const target = join(output, 'motion');
  await mkdir(target, { recursive: true });
  for (const file of MOTION_FILES) await cp(join(source, file), join(target, file));
  return MOTION_FILES.map(file => `motion/${file}`);
}
