// The Research Stack's half of the build (build.mjs calls it): its snapshot (research.json, which research.js reads),
// its browser modules and its 21 folder pages, which page.mjs writes on the site's instrument frame.
import { mkdir,writeFile,copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { folderUrl } from './research-model.js';
const base=fileURLToPath(new URL('.',import.meta.url));

/** catalog: research-catalog.mjs's; files: page.mjs starsPages()'s. Returns the folder pages' addresses. */
export async function buildResearch(output,catalog,files) {
  const destination=resolve(output,'github/stars');
  await mkdir(destination,{recursive:true});
  for(const file of ['research.css','research.js','research-model.js','research-render.mjs']) await copyFile(resolve(base,file),resolve(destination,file));
  await writeFile(resolve(destination,'research.json'),`${JSON.stringify(catalog)}\n`);
  for(const folder of catalog.folders) {
    const path=folderUrl(folder.id);
    const html=files.get(`${path.slice(1)}index.html`);
    if(!html) throw new Error(`Research Stack: no page for ${path}`);
    const target=resolve(output,path.slice(1),'index.html');
    await mkdir(resolve(target,'..'),{recursive:true});
    await writeFile(target,html);
  }
  console.log(`Built Research Stack: ${catalog.repos.length} tools across ${catalog.folders.length} folder pages.`);
  return catalog.folders.map(folder=>folderUrl(folder.id));
}
