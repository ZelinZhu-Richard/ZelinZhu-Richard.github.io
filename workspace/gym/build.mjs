import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { instrumentPage, opening, SCENES, escape, two } from '../../site/pages.mjs';
import { PARTS } from '../stones/parts.mjs';
const source = fileURLToPath(new URL('.', import.meta.url));
const runtime = ['style.css', 'app.js', 'pose.js', 'history.js', 'game.js', 'camera.js', 'render.js', 'vision.js', 'vision-worker.js'];

// The page (site/DESIGN.md): the site's instrument frame (instrumentPage(): the head's hooks, the live sky, the header
// with Fun as its section, the scene footer) round index.html, the body of <main>, which opens with a compact opening:
// the old heading as the eyebrow, the page's name as the title, the old intro's first two sentences as the lede (the
// rest follow it, above the workout), and the camera on its tripod. Fun's sky: Gym is one of its pages.
export const PAGE = Object.freeze({
  path: '/gym/',
  title: 'Gym: push-up counter and Flying Bird',
  description: 'A webcam push-up counter with a daily streak, and a bird game steered by body height. Pose tracking runs in the browser. Experimental; accuracy not measured.',
  opening: {
    id: 'gym-title',
    label: 'Push-up counter and Flying Bird',
    title: 'Gym',
    lede: 'Counts push-ups from a side-on webcam view. One rep is up, down, up.',
  },
});
const SLOT = '<!-- APP_OPENING -->';

// Gym allows no code it does not name: nothing from another host, no inline script or style, no eval (only the
// WebAssembly that MediaPipe compiles). It is the first thing in the head, so it covers everything after it, including
// the frame's two inline parts (the motion system's boot line and the menu's noscript style), which it names by hash.
export const CSP = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self'; img-src 'self' data:; media-src 'self' blob:; style-src 'self'; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'";
const sha256 = text => `'sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}'`;
/** The policy with the hashes of the page's inline scripts and styles (SHA-256 of the exact text between the tags). */
export function policyFor(html) {
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => sha256(m[1]));
  const styles = [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map(m => sha256(m[1]));
  const add = (policy, directive, hashes) => (hashes.length ? policy.replace(new RegExp(`(\\b${directive} [^;]*)`), `$1 ${hashes.join(' ')}`) : policy);
  return add(add(CSP, 'script-src', scripts), 'style-src', styles);
}

/** The page as it ships: /gym/index.html. */
export async function renderGym() {
  const body = await readFile(join(source, 'index.html'), 'utf8');
  if (body.split(SLOT).length !== 2) throw new Error(`Gym: index.html needs ${SLOT} exactly once`);
  const fun = PARTS.findIndex(p => p.id === 'fun');
  const { id, label, title, lede } = PAGE.opening;
  const top = opening({ id, eyebrow: `${two(fun + 1)} / ${two(PARTS.length)} · ${escape(label)}`, title: escape(title), lede: escape(lede), art: SCENES.camera, modifier: 'opening--compact' });
  const html = instrumentPage(PAGE.path, PAGE.title, PAGE.description, body.replace(SLOT, () => top), { skyPreset: 'fun', stylesheet: '/gym/style.css', script: '/gym/app.js' });
  const viewport = '<meta name="viewport" content="width=device-width, initial-scale=1">\n';
  if (!html.includes(viewport)) throw new Error('Gym: the frame no longer writes the viewport meta the policy follows');
  return html.replace(viewport, () => `${viewport}<meta http-equiv="Content-Security-Policy" content="${policyFor(html)}">\n`);
}

export async function buildGym(output) {
  const manifest = JSON.parse(await readFile(join(source, 'vendor/manifest.json'), 'utf8'));
  for (const entry of manifest.files) { const bytes = await readFile(join(source, entry.file)); if (bytes.length !== entry.bytes || createHash('sha256').update(bytes).digest('hex') !== entry.sha256) throw new Error(`Gym asset integrity failed: ${entry.file}`); }
  const target = join(output, 'gym'); await mkdir(target, { recursive: true });
  for (const file of [...runtime, 'vendor']) await cp(join(source, file), join(target, file), { recursive: true });
  await writeFile(join(target, 'index.html'), await renderGym());
}
