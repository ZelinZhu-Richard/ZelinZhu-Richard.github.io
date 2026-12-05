import { cp, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const source = fileURLToPath(new URL('.', import.meta.url));

// Canvas UI for the instrument pages, served at /canvasui/: the adapter, the two vendored components and their
// licence (vendor/README.md). The licence text also heads each component file, as the licence asks.
export const CANVASUI_FILES = ['adapter.js', 'vendor/ripple.js', 'vendor/glass.js', 'vendor/LICENSE.md'];

export async function buildCanvasUi(output) {
  const target = join(output, 'canvasui');
  await mkdir(join(target, 'vendor'), { recursive: true });
  for (const file of CANVASUI_FILES) await cp(join(source, file), join(target, file));
  return CANVASUI_FILES.map(file => `canvasui/${file}`);
}
