import { cp, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const source = fileURLToPath(new URL('.', import.meta.url));

// What ships at /spotify/: the player's script, its config (which the script imports) and the card's stylesheet.
// card.mjs is build-time markup and stays here.
export const SPOTIFY_FILES = Object.freeze(['config.mjs', 'widget.js', 'widget.css']);

export async function buildSpotify(output) {
  const target = join(output, 'spotify');
  await mkdir(target, { recursive: true });
  for (const file of SPOTIFY_FILES) await cp(join(source, file), join(target, file));
}
