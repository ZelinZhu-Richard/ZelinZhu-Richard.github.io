// Password-locked posts. The repository is public, so a locked post's words never go into a committed file: the
// plain HTML lives in workspace/blog/_private/<slug>.html (gitignored), and `npm run seal` encrypts it into
// workspace/blog/sealed/<slug>.mjs, which is committed and is all the site ever ships. The page (unlock.js)
// decrypts it in the reader's browser with the password. Without the password, the file is noise.
//
// AES-256-GCM, key from the password by PBKDF2-SHA-512 (300,000 rounds, a fresh random salt each seal).
// The password is read from workspace/blog/_private/password.txt (gitignored) or BLOG_PASSWORD.
// Sealed: the post's contents and stickers, its body, and its headings. Public: title, date, summary, icon, length.
import { webcrypto } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const { subtle } = webcrypto;
export const ROUNDS = 300000;
export const HASH = 'SHA-512';
const b64 = bytes => Buffer.from(bytes).toString('base64');
const unb64 = text => new Uint8Array(Buffer.from(text, 'base64'));

async function keyOf(password, salt, rounds, hash = HASH) {
  const base = await subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'PBKDF2', hash, salt, iterations: rounds }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** { body, toc } -> { v, hash, rounds, salt, iv, data }, the bytes in base64. */
export async function seal(content, password, rounds = ROUNDS) {
  if (!password) throw new Error('A locked post needs a password');
  const salt = webcrypto.getRandomValues(new Uint8Array(16));
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const key = await keyOf(password, salt, rounds);
  const data = await subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(content)));
  return { v: 1, hash: HASH, rounds, salt: b64(salt), iv: b64(iv), data: b64(new Uint8Array(data)) };
}

/** The reverse, for tests: throws on a wrong password (GCM's tag does not match). */
export async function unseal(box, password) {
  const key = await keyOf(password, unb64(box.salt), box.rounds, box.hash);
  const plain = await subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, key, unb64(box.data));
  return JSON.parse(new TextDecoder().decode(plain));
}

const here = fileURLToPath(new URL('.', import.meta.url));
export const privatePath = slug => join(here, '_private', `${slug}.html`);
export const sealedPath = slug => join(here, 'sealed', `${slug}.mjs`);

async function password() {
  if (process.env.BLOG_PASSWORD) return process.env.BLOG_PASSWORD;
  try { return (await readFile(join(here, '_private', 'password.txt'), 'utf8')).trim(); }
  catch { throw new Error('No password: write it to workspace/blog/_private/password.txt or set BLOG_PASSWORD'); }
}

// npm run seal [slug...]: seal the named locked posts, or every one in posts.mjs.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { POSTS } = await import('./posts.mjs');
  const { sealedContent } = await import('./page.mjs');
  const wanted = process.argv.slice(2);
  const locked = POSTS.filter(p => 'locked' in p && (!wanted.length || wanted.includes(p.slug)));
  if (!locked.length) throw new Error('No locked post to seal');
  const secret = await password();
  await mkdir(join(here, 'sealed'), { recursive: true });
  for (const post of locked) {
    const html = await readFile(privatePath(post.slug), 'utf8');
    const { content, minutes, sections } = sealedContent(post, html);
    const box = await seal(content, secret);
    await writeFile(sealedPath(post.slug), `// Written by \`npm run seal\` from workspace/blog/_private/${post.slug}.html. Encrypted: do not edit.\nexport default ${JSON.stringify({ minutes, sections, ...box }, null, 2)};\n`);
    console.log(`Sealed ${post.slug}: ${minutes} min, ${sections} sections`);
  }
}
