// Shared by the offline sealer, the build and the browser. No file or environment access here.
import { argon2idAsync } from './noble/argon2.js';

export const VERSION = 3;
// RFC 9106 §4, memory-constrained profile. Only explicitly supported profiles may allocate memory.
export const KDF = Object.freeze({
  name: 'Argon2id', version: 19, memoryKiB: 65536, passes: 3, parallelism: 4, keyBytes: 32,
});
export const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const encoder = new TextEncoder();
const invalid = () => { throw new Error('Invalid sealed post'); };

function decode(text, min, max = min) {
  if (typeof text !== 'string' || text.length > 4 * Math.ceil(max / 3)) invalid();
  let raw;
  try { raw = atob(text); } catch { invalid(); }
  if (raw.length < min || raw.length > max || btoa(raw) !== text) invalid();
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}

// Check before deriving a key. The file cannot select a different KDF or request unbounded work.
export function checkBox(box, slug) {
  if (!box || typeof box !== 'object' || Array.isArray(box) || typeof slug !== 'string' || !SLUG.test(slug)) invalid();
  const keys = ['v', 'slug', 'kdf', 'salt', 'iv', 'data'];
  if (box.v !== VERSION || box.slug !== slug) invalid();
  const kdf = box.kdf;
  if (!kdf || typeof kdf !== 'object' || Array.isArray(kdf) ||
      Object.keys(kdf).length !== Object.keys(KDF).length ||
      Object.keys(KDF).some(key => !Object.hasOwn(kdf, key) || kdf[key] !== KDF[key])) invalid();
  if (Object.keys(box).length !== keys.length || keys.some(key => !Object.hasOwn(box, key))) invalid();
  // The ciphertext includes a 16-byte GCM tag. Cap a post at 2 MiB of encoded plaintext.
  return { salt: decode(box.salt, 16), iv: decode(box.iv, 12), data: decode(box.data, 17, 2 ** 21 + 16) };
}

export function checkContent(content) {
  if (typeof content?.body !== 'string' || !content.body.trim() || typeof content.toc !== 'string' ||
      Object.keys(content).length !== 2) invalid();
  return content;
}

export async function keyOf(password, salt, usage, version = VERSION) {
  const bytes = encoder.encode(password);
  let raw;
  try {
    if (version !== VERSION) invalid();
    raw = await argon2idAsync(bytes, salt, {
      version: KDF.version, m: KDF.memoryKiB, t: KDF.passes, p: KDF.parallelism, dkLen: KDF.keyBytes,
      maxmem: KDF.memoryKiB * 1024, asyncTick: 16,
    });
    return await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, [usage]);
  } finally {
    bytes.fill(0);
    raw?.fill(0);
  }
}

export function cipher(v, slug, iv) {
  if (v !== VERSION) invalid();
  return { name: 'AES-GCM', iv, tagLength: 128, additionalData: encoder.encode(JSON.stringify(['blog-post', v, slug, KDF])) };
}

export async function unseal(box, password, slug) {
  const { salt, iv, data } = checkBox(box, slug);
  const algorithm = cipher(box.v, slug, iv);
  const key = await keyOf(password, salt, 'decrypt', box.v);
  const plain = await crypto.subtle.decrypt(algorithm, key, data);
  try {
    return checkContent(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plain)));
  } catch { invalid(); } // JSON errors can quote the plaintext.
  finally { new Uint8Array(plain).fill(0); }
}
