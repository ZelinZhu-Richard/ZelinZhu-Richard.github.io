// /github/stars/ and the Research Stack (research-build.mjs): the pages (page.mjs, on the site's instrument frame), the
// snapshots they read and the browser's half (stars.js, research.js and the modules they import). The build-only
// modules (page.mjs, research-catalog.mjs) and the authoring data (data/, scripts/, tests/) are not copied.
import { mkdir,readFile,writeFile,copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { createResearchCatalog } from './research-catalog.mjs';
import { starsPages } from './page.mjs';
import { buildResearch } from './research-build.mjs';
const base = fileURLToPath(new URL('.',import.meta.url));
const json = async file => JSON.parse(await readFile(resolve(base,file),'utf8'));

/** The saved snapshots: the stars (data/stars.json) and the Research Stack's catalog built from them. */
export async function readStars() {
  const stars = await json('data/stars.json');
  if (!stars.complete || stars.total !== stars.repos.length) throw new Error('Stars snapshot must be complete before publication.');
  const research = createResearchCatalog(stars,await json('data/research-stack.json'),await json('data/research-essentials.json'));
  return { stars, research };
}

/** Every GitHub stars page as it is built: { stars, research, files: Map of 'github/stars/…/index.html' to HTML }. */
export async function renderStars() {
  const { stars, research } = await readStars();
  return { stars, research, files: starsPages(stars,research) };
}

/** Writes /github/stars/ and the Research Stack into output. Returns the Research Stack's addresses (for the sitemap). */
export async function buildStars(output='dist') {
  const { stars, research, files } = await renderStars();
  const target = resolve(output,'github/stars');
  await mkdir(target,{recursive:true});
  for (const file of ['stars.css','stars.js','model.js','render.mjs']) await copyFile(resolve(base,file),resolve(target,file));
  await copyFile(resolve(base,'data/stars.json'),resolve(target,'stars.json'));
  await writeFile(resolve(output,'github/stars/index.html'),files.get('github/stars/index.html'));
  console.log(`Built /github/stars/ with ${stars.total} repositories in ${stars.types.length} types.`);
  return buildResearch(output,research,files);
}
