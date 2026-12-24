// A small PNG writer and an in-memory surface for scenes.js, so the build can draw the stills without a canvas.
import { deflateSync } from 'node:zlib';

const TABLE = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = buf => { let c = 0xffffffff; for (const b of buf) c = TABLE[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]), out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc(body), body.length + 4);
  return out;
};

/** A surface for scenes.js: `width` x `height` pixels, with the 96 x 72 frame centred at its bottom. */
export function raster(width, height, { left = -Math.floor((width - 96) / 2), top = 72 - height } = {}) {
  const data = Buffer.alloc(width * height * 4);
  return {
    width, height, data, L: left, T: top, R: left + width, B: top + height,
    r(x, y, w, h, c) {
      const x0 = Math.round(x) - left, y0 = Math.round(y) - top, x1 = x0 + Math.round(w), y1 = y0 + Math.round(h), v = parseInt(c.slice(1), 16);
      for (let j = Math.max(0, y0); j < Math.min(height, y1); j++) for (let i = Math.max(0, x0); i < Math.min(width, x1); i++) data.writeUInt32BE(((v << 8) | 255) >>> 0, (j * width + i) * 4);
    },
  };
}

/** The surface as a PNG, each pixel `scale` wide. */
export function png({ width, height, data }, scale = 1) {
  const W = width * scale, H = height * scale, raw = Buffer.alloc(H * (W * 4 + 1));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) data.copy(raw, y * (W * 4 + 1) + 1 + x * 4, (Math.floor(y / scale) * width + Math.floor(x / scale)) * 4, (Math.floor(y / scale) * width + Math.floor(x / scale)) * 4 + 4);
  const head = Buffer.alloc(13); head.writeUInt32BE(W, 0); head.writeUInt32BE(H, 4); head[8] = 8; head[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
