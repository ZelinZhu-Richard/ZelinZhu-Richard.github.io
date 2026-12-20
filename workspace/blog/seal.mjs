// Password-locked posts. The repository is public, so a locked post's words never go into a committed file: the
// plain HTML lives in workspace/blog/_private/<slug>.html (gitignored), and `npm run seal` encrypts it into
// workspace/blog/sealed/<slug>.mjs, which is committed and is all the site ever ships. The page (unlock.js)
// decrypts it in the reader's browser with the password. Anyone with the file can try passwords offline.
//
// AES-256-GCM, with a fresh random salt and an Argon2id key for each seal.
// The password is read from workspace/blog/_private/password.txt (gitignored) or BLOG_PASSWORD.
// Sealed: the post's contents and stickers, its body, and its headings. Public: title, date, summary, icon, length.
import { KDF, SLUG, VERSION, checkBox, checkContent, cipher, keyOf } from './box.js';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { checkLockSource, sealedContent } from './page.mjs';
export { unseal } from './box.js';

const b64 = bytes => Buffer.from(bytes).toString('base64');
const passwordError = 'Weak or invalid password. Use at least 16 characters on one line without outer whitespace. Avoid repetition and predictable sequences. Prefer 24 random characters or 6 randomly chosen words.';

function checkPassword(password) {
  if (typeof password !== 'string' || !password.isWellFormed() || password !== password.trim() ||
      /[\r\n]/.test(password) || [...password].length < 16) throw new Error(passwordError);
  // A diversity heuristic, not a guarantee of randomness. Repetition must not buy a higher score.
  const sample = password.normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ');
  const counts = new Map();
  for (const char of sample) counts.set(char, (counts.get(char) || 0) + 1);
  const size = [...sample].length;
  const score = [...counts.values()].reduce((sum, n) => sum + n * Math.log2(size / n), 0);
  if (counts.size < 6 || score < 56 || /^(.+?)\1+$/u.test(sample.replace(/[\s\p{P}]/gu, '')) ||
      /(?:0123456789|123456789|abcdefghij|qwertyuiop|password123)/.test(sample)) {
    throw new Error(passwordError);
  }
}

/** Bind each new box to the slug independently supplied by the post page. */
export async function seal(content, password, slug) {
  checkPassword(password);
  if (typeof slug !== 'string' || !SLUG.test(slug)) throw new Error('Invalid blog slug');
  const plain = new TextEncoder().encode(JSON.stringify(checkContent(content)));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  try {
    const key = await keyOf(password, salt, 'encrypt');
    const data = await crypto.subtle.encrypt(cipher(VERSION, slug, iv), key, plain);
    const box = { v: VERSION, slug, kdf: KDF, salt: b64(salt), iv: b64(iv), data: b64(data) };
    checkBox(box, slug);
    return box;
  } finally { plain.fill(0); }
}

// Only the counts and validated envelope belong in the generated module.
export async function sealModule(post, html, secret) {
  checkLockSource(post);
  const { content, minutes, sections } = sealedContent(post, html);
  const box = await seal(content, secret, post.slug);
  return `// Encrypted by npm run seal. Do not edit.\nexport default ${JSON.stringify({ minutes, sections, ...box }, null, 2)};\n`;
}

const here = fileURLToPath(new URL('.', import.meta.url));
export const privatePath = slug => join(here, '_private', `${slug}.html`);
export const sealedPath = slug => join(here, 'sealed', `${slug}.mjs`);

async function password() {
  if (process.env.BLOG_PASSWORD !== undefined) return process.env.BLOG_PASSWORD;
  try { return (await readFile(join(here, '_private', 'password.txt'), 'utf8')).replace(/\r?\n$/, ''); }
  catch { throw new Error('No password: write it to workspace/blog/_private/password.txt or set BLOG_PASSWORD'); }
}

// npm run seal [slug...]: seal the named locked posts, or every one in posts.mjs.
async function sealPosts() {
  const { POSTS } = await import('./posts.mjs');
  const wanted = process.argv.slice(2);
  const locked = POSTS.filter(p => 'locked' in p && (!wanted.length || wanted.includes(p.slug)));
  if (!locked.length) throw new Error('No locked post to seal');
  const secret = await password();
  checkPassword(secret);
  await mkdir(join(here, 'sealed'), { recursive: true });
  for (const post of locked) {
    checkLockSource(post); // Validate the slug before resolving any post paths.
    const html = await readFile(privatePath(post.slug), 'utf8');
    await writeFile(sealedPath(post.slug), await sealModule(post, html, secret));
    console.log('Sealed ' + post.slug);
  }
}

// Never let a parser, filesystem or crypto diagnostic put private input into the terminal or CI logs.
export function sealFailure(error) {
  return error?.message === passwordError ? passwordError : 'Could not seal the post. Check the slug, password, source HTML and sticker settings.';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try { await sealPosts(); }
  catch (error) {
    console.error(sealFailure(error));
    process.exitCode = 1;
  }
}
