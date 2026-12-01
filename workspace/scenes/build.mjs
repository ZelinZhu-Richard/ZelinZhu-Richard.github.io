import { copyFile, mkdir, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const art = fileURLToPath(new URL('./art/', import.meta.url));

// The asset contract (fixed names): what each image is, its size in pixels and its byte budget.
// The images are committed in art/; tools/ holds the scripts that made them (see README.md).
export const SCENE_ASSETS = Object.freeze([
  Object.freeze({ file: 'research-hero.webp', width: 1800, height: 1500, alpha: true, budget: 450_000 }),
  Object.freeze({ file: 'research-hero-sm.webp', width: 900, height: 750, alpha: true, budget: 150_000 }),
  Object.freeze({ file: 'footer.webp', width: 2400, height: 900, alpha: true, budget: 350_000 }),
  Object.freeze({ file: 'footer-sm.webp', width: 1200, height: 450, alpha: true, budget: 120_000 }),
]);

// Copies art/*.webp to <output>/scenes/, served as /scenes/<file>. Returns the published paths.
export async function buildScenes(output) {
  const target = join(output, 'scenes');
  await mkdir(target, { recursive: true });
  const files = (await readdir(art)).filter((file) => file.endsWith('.webp')).sort();
  for (const file of files) await copyFile(join(art, file), join(target, file));
  return files.map((file) => `scenes/${file}`);
}
