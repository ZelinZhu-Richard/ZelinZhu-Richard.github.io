// Writes /blog/commonplace/ into the built site: the page (page.mjs) and its runtime files. The Blog index loads
// chapter.css from here. tools/build.mjs runs it after the sharks' pass, because the page loads none of their files.
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { commonplacePage } from './page.mjs';
import { CALLS } from './calls.mjs';

const source = fileURLToPath(new URL('.', import.meta.url));
export const COMMONPLACE_FILES = ['style.css', 'chapter.css', 'commonplace.js', 'bell.js', 'leaves.js', 'library.js', 'vendor/three.js', 'vendor/THREE-LICENSE.txt', 'art/library.webp', 'art/doors.webp', ...CALLS.flatMap(c => (c.picture ? [`art/${c.picture.file}`] : []))];

export async function buildCommonplace(output) {
  // vendor/three.js is a bundle made by vendor.mjs: refuse one that is not the recorded one.
  const manifest = JSON.parse(await readFile(join(source, 'vendor/manifest.json'), 'utf8'));
  const bytes = await readFile(join(source, 'vendor', manifest.file));
  if (createHash('sha256').update(bytes).digest('hex') !== manifest.sha256) throw new Error('Commonplace: vendor/three.js is not the recorded bundle (npm run vendor)');
  const target = join(output, 'blog/commonplace');
  for (const file of COMMONPLACE_FILES) { await mkdir(dirname(join(target, file)), { recursive: true }); await cp(join(source, file), join(target, file)); }
  await writeFile(join(target, 'index.html'), commonplacePage());
}
