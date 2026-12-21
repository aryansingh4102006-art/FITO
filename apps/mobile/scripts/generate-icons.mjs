// Generates FITO's app icon, Android adaptive-icon layers and splash mark as PNGs.
// Dependency-free: geometry is rasterised with 4×4 supersampling and encoded with node:zlib.
// Usage: node scripts/generate-icons.mjs
import { Buffer } from 'node:buffer';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const ASSETS = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets');
const BG = [0x08, 0x0b, 0x09];
const LIME = [0xa3, 0xe6, 0x35];
const WHITE = [0xff, 0xff, 0xff];

// The "F" mark in a unit box, as rounded rectangles [x0, y0, x1, y1, radius], slanted for motion.
const MARK = [
  [0.3, 0.18, 0.47, 0.82, 0.03], // stem
  [0.3, 0.18, 0.76, 0.33, 0.03], // top bar
  [0.3, 0.45, 0.67, 0.585, 0.03], // middle bar
];
const SKEW = 0.2;

function inRoundedRect(x, y, [x0, y0, x1, y1, r]) {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = Math.min(Math.max(x, x0 + r), x1 - r);
  const cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

function markCoverage(u, v) {
  const x = u + SKEW * (v - 0.5); // italic slant around the vertical centre
  return MARK.some((rect) => inRoundedRect(x, v, rect));
}

/** scale: fraction of the canvas the mark's unit box occupies. */
function render(size, { background, color, scale }) {
  const px = Buffer.alloc(size * size * 4);
  const S = 4;
  const offset = (1 - scale) / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let hits = 0;
      for (let sy = 0; sy < S; sy++) {
        for (let sx = 0; sx < S; sx++) {
          const u = ((x + (sx + 0.5) / S) / size - offset) / scale;
          const v = ((y + (sy + 0.5) / S) / size - offset) / scale;
          if (u >= 0 && u <= 1 && v >= 0 && v <= 1 && markCoverage(u, v)) hits++;
        }
      }
      const a = hits / (S * S);
      const i = (y * size + x) * 4;
      if (background) {
        for (let c = 0; c < 3; c++) px[i + c] = Math.round(background[c] * (1 - a) + color[c] * a);
        px[i + 3] = 255;
      } else {
        px[i] = color[0];
        px[i + 1] = color[1];
        px[i + 2] = color[2];
        px[i + 3] = Math.round(a * 255);
      }
    }
  }
  return px;
}

function solid(size, rgb) {
  const px = Buffer.alloc(size * size * 4);
  for (let i = 0; i < px.length; i += 4) px.set([...rgb, 255], i);
  return px;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function png(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++)
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const outputs = {
  'icon.png': [1024, render(1024, { background: BG, color: LIME, scale: 0.62 })],
  // Adaptive icons: the launcher masks to the inner ~66 %, so the mark stays inside that safe zone.
  'android-icon-foreground.png': [1024, render(1024, { color: LIME, scale: 0.46 })],
  'android-icon-background.png': [1024, solid(1024, BG)],
  'android-icon-monochrome.png': [1024, render(1024, { color: WHITE, scale: 0.46 })],
  'splash-icon.png': [1024, render(1024, { color: LIME, scale: 0.8 })],
  'favicon.png': [48, render(48, { background: BG, color: LIME, scale: 0.7 })],
};

for (const [name, [size, rgba]] of Object.entries(outputs)) {
  writeFileSync(join(ASSETS, name), png(size, rgba));
  console.log(`wrote assets/${name} (${size}×${size})`);
}
