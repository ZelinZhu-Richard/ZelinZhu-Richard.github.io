// Copies the blog's runtime files and writes its RSS feed into the built site.
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { blogFeed } from './feed.mjs';
import { POSTS } from './entries.mjs';
import { STICKERS } from './page.mjs';

const source = fileURLToPath(new URL('.', import.meta.url));
// Unmodified @noble/hashes 2.5.1 from the blog lockfile, SHA-256 over these files in order.
const nobleFiles = ['argon2.js', 'blake2.js', '_blake.js', '_md.js', '_u64.js', 'utils.js', 'LICENSE'];
const nobleHash = '491d03e0fa289d101bcec59402d735f729d105bf6d754564156cc20a59802d78';

// Runtime files only. The index and post pages are rendered by site/pages.mjs.
export const BLOG_FILES = ['style.css', 'unlock.js', 'box.js'];

export async function buildBlog(output, posts = POSTS) {
  const target = join(output, 'blog');
  const feed = blogFeed(posts);
  const modules = await Promise.all(nobleFiles.map(file => readFile(join(source, 'noble', file))));
  if (createHash('sha256').update(Buffer.concat(modules)).digest('hex') !== nobleHash) throw new Error('Blog Argon2id dependency integrity check failed');
  await mkdir(join(target, 'noble'), { recursive: true });
  for (const [i, file] of nobleFiles.entries()) await writeFile(join(target, 'noble', file), modules[i]);
  for (const file of BLOG_FILES) await cp(join(source, file), join(target, file));
  await mkdir(join(target, 'stickers'), { recursive: true });
  for (const name of STICKERS) await cp(join(source, 'stickers', name + '.svg'), join(target, 'stickers', name + '.svg'));
  await writeFile(join(target, 'feed.xml'), feed);
}
