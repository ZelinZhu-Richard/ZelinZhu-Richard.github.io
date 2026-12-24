// Ships the Claudes (/claudes/): the scenes, the day's pick, the script and its style as they are, and a still picture
// of each scene, drawn here from the same code the browser runs.
import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { SCENES, paint } from './scenes.js';
import { isWide, STILL } from './page.mjs';
import { png, raster } from './png.mjs';

const source = fileURLToPath(new URL('.', import.meta.url));
export const CLAUDES_FILES = Object.freeze(['claudes.js', 'scenes.js', 'days.js', 'claudes.css']);

export function stillOf(scene) {
  const s = raster(isWide(SCENES.indexOf(scene)) ? STILL.wide : STILL.width, STILL.height);
  paint(s, scene, scene.still, { look: scene.gaze(scene.still) });
  return png(s, STILL.scale);
}

export async function buildClaudes(output) {
  const target = join(output, 'claudes');
  await mkdir(join(target, 'stills'), { recursive: true });
  for (const file of CLAUDES_FILES) await copyFile(join(source, file), join(target, file));
  for (const scene of SCENES) await writeFile(join(target, 'stills', `${scene.id}.png`), stillOf(scene));
}
