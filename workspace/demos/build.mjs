import { cp, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const source = fileURLToPath(new URL('.', import.meta.url));

export async function buildDemos(output) {
  const target = join(output, 'demos');
  await mkdir(target, { recursive: true });
  await cp(join(source, 'assets'), join(target, 'assets'), { recursive: true });
}
