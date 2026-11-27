// Minimal PNG encoder so every merchant gets a branded icon without image deps.
// Draws a filled circle in the brand color with a simple cup glyph in the middle.
import { deflateSync, crc32 } from 'node:zlib';

const hexToRgb = (hex) => {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
};

function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td) >>> 0);
  return Buffer.concat([len, td, crc]);
}

export function iconPng(size, color = '#3b2416') {
  const [r, g, b] = hexToRgb(color);
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const c = size / 2, radius = size / 2;
  for (let y = 0; y < size; y++) {
    const row = y * (size * 4 + 1);
    raw[row] = 0; // filter: none
    for (let x = 0; x < size; x++) {
      const i = row + 1 + x * 4;
      const dx = x + 0.5 - c, dy = y + 0.5 - c;
      const inCircle = dx * dx + dy * dy <= radius * radius;
      // cup body: a rectangle in the middle, plus a handle on the right
      const u = (x + 0.5) / size, v = (y + 0.5) / size;
      const body = u > 0.32 && u < 0.62 && v > 0.34 && v < 0.70;
      const handle = u >= 0.62 && u < 0.72 && v > 0.42 && v < 0.60 && !(u > 0.64 && u < 0.69 && v > 0.46 && v < 0.56);
      const white = inCircle && (body || handle);
      raw[i] = white ? 255 : r;
      raw[i + 1] = white ? 255 : g;
      raw[i + 2] = white ? 255 : b;
      raw[i + 3] = inCircle ? 255 : 0;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0; // 8-bit RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
