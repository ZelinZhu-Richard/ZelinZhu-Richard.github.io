// Writes /static/ (page.mjs) into the built site: the page, its stylesheet and its two paintings, each in a wide and a
// phone size (art/, made by tools/). tools/build.mjs runs it after the sharks' pass (this page loads none of their
// files) and before workspace/og (which points its og:image at its card).
import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { SCENE_KEYS, artFiles, staticPage } from './page.mjs';

const source = fileURLToPath(new URL('.', import.meta.url));
export const ART_DIR = join(source, 'art');

// The asset contract with the painters (README.md): fixed names, exact pixel sizes, a byte budget each (decimal kB,
// as workspace/scenes counts them). A wide file is the one a laptop fetches; a phone file the one a phone fetches.
export const STATIC_ART = Object.freeze(SCENE_KEYS.flatMap(key => {
  const { desktop, phone } = artFiles(key);
  return [
    Object.freeze({ file: `${key}-desktop.webp`, src: desktop.src, width: desktop.width, height: desktop.height, budget: 420_000 }),
    Object.freeze({ file: `${key}-phone.webp`, src: phone.src, width: phone.width, height: phone.height, budget: 260_000 }),
  ];
}));

/** A WebP's pixel size from its first chunk (VP8X canvas, lossy VP8 frame or lossless VP8L), or null if it is not one. */
export function webpSize(buf) {
  if (buf.length < 30 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') return null;
  const kind = buf.toString('ascii', 12, 16);
  if (kind === 'VP8X') return { width: buf.readUIntLE(24, 3) + 1, height: buf.readUIntLE(27, 3) + 1 };
  if (kind === 'VP8 ') return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
  if (kind === 'VP8L') { const bits = buf.readUInt32LE(21); return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 }; }
  return null;
}

/** What is wrong with the paintings in `dir`, one line each (empty when all four are there, the right size and within budget). */
export async function checkArt(dir = ART_DIR) {
  const problems = [];
  for (const asset of STATIC_ART) {
    const path = join(dir, asset.file);
    if (!existsSync(path)) { problems.push(`missing: workspace/static/art/${asset.file} (${asset.width}x${asset.height} WebP, at most ${asset.budget / 1000} kB)`); continue; }
    const { size } = await stat(path);
    const dims = webpSize(await readFile(path));
    if (!dims) problems.push(`not a WebP: workspace/static/art/${asset.file}`);
    else if (dims.width !== asset.width || dims.height !== asset.height) problems.push(`wrong size: workspace/static/art/${asset.file} is ${dims.width}x${dims.height}, the page declares ${asset.width}x${asset.height}`);
    if (size > asset.budget) problems.push(`over budget: workspace/static/art/${asset.file} is ${size} bytes, at most ${asset.budget}`);
  }
  return problems;
}

/**
 * Writes <output>/static/index.html, static.css and art/*.webp. A painting that is missing, the wrong size or over its
 * budget does not stop it: the page is written with what there is, and the problems are returned, for tools/build.mjs to
 * report and fail on at the very end (the paintings are made by another step, which may not have run yet).
 */
export async function buildStatic(output, { art = ART_DIR } = {}) {
  const target = join(output, 'static');
  await mkdir(join(target, 'art'), { recursive: true });
  await writeFile(join(target, 'index.html'), staticPage());
  await copyFile(join(source, 'static.css'), join(target, 'static.css'));
  for (const { file } of STATIC_ART) if (existsSync(join(art, file))) await copyFile(join(art, file), join(target, 'art', file));
  return checkArt(art);
}
