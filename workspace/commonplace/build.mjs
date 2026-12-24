// Copies Commonplace's runtime files to dist/blog/commonplace/. Its page is rendered by site/pages.mjs from page.mjs.
import { cp, mkdir, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const source = fileURLToPath(new URL('.', import.meta.url));
export const COMMONPLACE_FILES = ['style.css', 'commonplace.js', 'library.js', 'vendor/three.js', 'vendor/THREE-LICENSE.txt', 'art/library.webp', 'art/library-sm.webp'];

export async function buildCommonplace(output) {
  // vendor/three.js is a bundle made by vendor.mjs: refuse one that is not the recorded one.
  const manifest = JSON.parse(await readFile(join(source, 'vendor/manifest.json'), 'utf8'));
  const bytes = await readFile(join(source, 'vendor', manifest.file));
  if (createHash('sha256').update(bytes).digest('hex') !== manifest.sha256) throw new Error('Commonplace: vendor/three.js is not the recorded bundle (npm run vendor)');
  const target = join(output, 'blog/commonplace');
  for (const file of COMMONPLACE_FILES) { await mkdir(dirname(join(target, file)), { recursive: true }); await cp(join(source, file), join(target, file)); }
}
