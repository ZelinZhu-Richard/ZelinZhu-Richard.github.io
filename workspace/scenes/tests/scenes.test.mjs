import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildScenes, HERO_SCENES, SCENE_ASSETS } from '../build.mjs';
import { HERO_KEYS } from '../../../site/instrument.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const art = join(root, 'art');

// Walks a WebP's RIFF chunks: { fourcc: [payload, ...] }.
function chunks(buf) {
  assert.equal(buf.toString('ascii', 0, 4), 'RIFF', 'RIFF signature');
  assert.equal(buf.toString('ascii', 8, 12), 'WEBP', 'WEBP form type');
  assert.equal(buf.readUInt32LE(4) + 8, buf.length, 'RIFF size matches the file');
  const out = {};
  for (let at = 12; at + 8 <= buf.length; ) {
    const id = buf.toString('ascii', at, at + 4);
    const size = buf.readUInt32LE(at + 4);
    (out[id] ||= []).push(buf.subarray(at + 8, at + 8 + size));
    at += 8 + size + (size & 1);
  }
  return out;
}

// Canvas size from VP8X (24-bit width-1, height-1) and the frame size inside the lossy VP8 bitstream.
function dims(c) {
  const x = c.VP8X[0];
  const canvas = { width: x.readUIntLE(4, 3) + 1, height: x.readUIntLE(7, 3) + 1, alphaFlag: (x[0] & 0x10) !== 0 };
  const v = c['VP8 '][0];
  assert.deepEqual([...v.subarray(3, 6)], [0x9d, 0x01, 0x2a], 'VP8 key-frame start code');
  return { ...canvas, frame: { width: v.readUInt16LE(6) & 0x3fff, height: v.readUInt16LE(8) & 0x3fff } };
}

test('art/ holds exactly the contracted images: fifteen heroes and the footer, each with its small file', async () => {
  const files = (await readdir(art)).sort();
  assert.deepEqual(files, SCENE_ASSETS.map((a) => a.file).sort());
  assert.equal(SCENE_ASSETS.length, 2 * HERO_SCENES.length + 2);
});

test('every page key with a hero (site/instrument.mjs HERO_KEYS) has its pair here, and Research its own', () => {
  assert.deepEqual([...HERO_SCENES].sort(), ['research', ...HERO_KEYS].sort());
  const files = new Set(SCENE_ASSETS.map((a) => a.file));
  for (const key of HERO_SCENES) {
    assert.ok(files.has(`${key}-hero.webp`) && files.has(`${key}-hero-sm.webp`), `${key}: both files`);
  }
});

for (const asset of SCENE_ASSETS) {
  test(`${asset.file}: under budget, ${asset.width}x${asset.height}, lossy with an alpha chunk`, async () => {
    const path = join(art, asset.file);
    const { size } = await stat(path);
    assert.ok(size > 10_000, `${asset.file} is suspiciously small (${size} bytes)`);
    assert.ok(size <= asset.budget, `${asset.file} is ${size} bytes, budget ${asset.budget}`);
    const c = chunks(await readFile(path));
    assert.ok(c.VP8X, 'extended format (VP8X), needed for alpha');
    assert.ok(c['VP8 '], 'lossy colour (VP8)');
    assert.ok(!c.ANIM, 'a still, not an animation');
    const d = dims(c);
    assert.deepEqual([d.width, d.height], [asset.width, asset.height], 'canvas size');
    assert.deepEqual([d.frame.width, d.frame.height], [asset.width, asset.height], 'frame size');
    assert.equal(d.alphaFlag, asset.alpha, 'VP8X alpha flag');
    if (asset.alpha) assert.ok(c.ALPH && c.ALPH[0].length > 0, 'an ALPH chunk');
  });
}

test('the small versions are exactly half the large ones', () => {
  const by = Object.fromEntries(SCENE_ASSETS.map((a) => [a.file, a]));
  const pairs = [...HERO_SCENES.map((key) => [`${key}-hero.webp`, `${key}-hero-sm.webp`]), ['footer.webp', 'footer-sm.webp']];
  for (const [big, sm] of pairs) {
    assert.equal(by[sm].width * 2, by[big].width);
    assert.equal(by[sm].height * 2, by[big].height);
  }
});

test('buildScenes copies every image to <output>/scenes/ byte for byte', async () => {
  const out = await mkdtemp(join(tmpdir(), 'scenes-'));
  try {
    const paths = await buildScenes(out);
    assert.deepEqual(paths, SCENE_ASSETS.map((a) => `scenes/${a.file}`).sort());
    for (const asset of SCENE_ASSETS) {
      const [a, b] = await Promise.all([readFile(join(art, asset.file)), readFile(join(out, 'scenes', asset.file))]);
      assert.ok(a.equals(b), `${asset.file} copied unchanged`);
    }
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});
