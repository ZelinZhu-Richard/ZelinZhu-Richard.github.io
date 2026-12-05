import { copyFile, mkdir, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const art = fileURLToPath(new URL('./art/', import.meta.url));

// The asset contract (fixed names): what each image is, its size in pixels and its byte budget.
// The images are committed in art/; tools/ holds the scripts that made them (see README.md).
// The pages with a hero of their own, in the order README.md lists them: Research's (tools/), then set A's
// (tools/set-a/), set B's (tools/set-b/) and set C's (tools/set-c/: the pages built outside site/pages.mjs's own
// bodies). Every key in site/instrument.mjs HERO_KEYS is here ('lost' is the 404).
export const HERO_SCENES = Object.freeze([
  'research', 'about', 'projects', 'work', 'art', 'fun', 'blog', 'daily', 'skills', 'colophon', 'lost',
  'camera', 'headphones', 'cards', 'shelf',
]);
// Each hero is 1800 x 1500 with alpha (every frame edge fading to nothing), and its half-size file for phones. A hero
// is the first screen's one picture, fetched at high priority: 200 KB and 75 KB at most (tools/finish.py HERO_BUDGET).
const hero = key => [
  Object.freeze({ file: `${key}-hero.webp`, width: 1800, height: 1500, alpha: true, budget: 200_000 }),
  Object.freeze({ file: `${key}-hero-sm.webp`, width: 900, height: 750, alpha: true, budget: 75_000 }),
];
export const SCENE_ASSETS = Object.freeze([
  ...HERO_SCENES.flatMap(hero),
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
