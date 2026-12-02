import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const source = fileURLToPath(new URL('.', import.meta.url));

// The motion system for the instrument pages (site/DESIGN.md, "Motion"), served at /motion/motion.js.
// site/pages.mjs loads it as a module on pages that wear the instrument look.
export const MOTION_FILES = ['motion.js'];

// The first screen waits on this module (its blocks are hidden until it runs), so it ships without its comments,
// about a third of the source: whole-line // comments, /* */ blocks that start a line, and blank lines. Code, strings and
// template literals are left exactly as they are (a line inside an open template literal is kept whatever it holds),
// and so are comments after code on a line.
export function stripComments(text) {
  const out = [];
  let block = false;
  let template = false;
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (block) {
      if (trimmed.includes('*/')) block = false;
      continue;
    }
    if (!template) {
      if (trimmed === '' || trimmed.startsWith('//')) continue;
      if (trimmed.startsWith('/*')) {
        if (!trimmed.includes('*/')) block = true;
        continue;
      }
    }
    out.push(line);
    if ((line.replace(/\\`/g, '').match(/`/g) || []).length % 2) template = !template;
  }
  if (block || template) throw new Error('motion.js: a comment or template literal is never closed');
  return `${out.join('\n')}\n`;
}

export async function buildMotion(output) {
  const target = join(output, 'motion');
  await mkdir(target, { recursive: true });
  for (const file of MOTION_FILES) await writeFile(join(target, file), stripComments(await readFile(join(source, file), 'utf8')));
  return MOTION_FILES.map(file => `motion/${file}`);
}
