import { copyFile, mkdir } from 'node:fs/promises';
import { statSync } from 'node:fs';
import { join } from 'node:path';
import { PDF, POSTER } from './qbench.mjs';

const source = name => new URL(`./${name}`, import.meta.url);

/** The PDF's size, which the page states beside its link. Throws when the file is missing, so the link never goes nowhere. */
export const pdfBytes = () => statSync(source(`assets/${PDF.file}`)).size;

// site/pages.mjs frames the page (page.mjs); this copies its stylesheet, the PDF, the poster and their pictures.
export async function buildPaper(output) {
  const target = join(output, 'research', 'qbench');
  await mkdir(target, { recursive: true });
  await copyFile(source('style.css'), join(target, 'style.css'));
  for (const name of [PDF.file, POSTER.file, POSTER.image, 'page-1.webp']) await copyFile(source(`assets/${name}`), join(target, name));
}
