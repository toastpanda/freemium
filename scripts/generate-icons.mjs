import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const outDir = path.join(rootDir, 'public', 'icons');

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodeRgbaPng(size, getPixel) {
  const rowStride = 1 + size * 4;
  const raw = Buffer.alloc(rowStride * size);
  for (let y = 0; y < size; y++) {
    raw[y * rowStride] = 0; // filter: None
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = getPixel(x, y, size);
      const offset = y * rowStride + 1 + x * 4;
      raw[offset] = r;
      raw[offset + 1] = g;
      raw[offset + 2] = b;
      raw[offset + 3] = a;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function renderIconPixel(x, y, size) {
  const nx = (x + 0.5) / size;
  const ny = (y + 0.5) / size;

  // Rounded-square background mask
  const radius = 0.22;
  const dx = Math.max(0, Math.abs(nx - 0.5) - (0.5 - radius));
  const dy = Math.max(0, Math.abs(ny - 0.5) - (0.5 - radius));
  const dist = Math.hypot(dx, dy);
  if (dist > radius) {
    return [0, 0, 0, 0];
  }

  // Chess.com-style green gradient (#81b64c -> #538a28)
  const t = ny;
  let r = Math.round(129 * (1 - t) + 83 * t);
  let g = Math.round(182 * (1 - t) + 138 * t);
  let b = Math.round(76 * (1 - t) + 40 * t);

  // Subtle bottom bevel
  if (ny > 0.87) {
    r = Math.round(r * 0.72);
    g = Math.round(g * 0.72);
    b = Math.round(b * 0.72);
  }

  // Draw crisp white magnifying star / pawn emblem in center
  const cx = nx - 0.5;
  const cy = ny - 0.5;
  const inCrown =
    Math.hypot(cx, cy + 0.14) < 0.13 ||
    Math.hypot(cx - 0.19, cy + 0.04) < 0.095 ||
    Math.hypot(cx + 0.19, cy + 0.04) < 0.095;
  const inBody =
    ny >= 0.38 &&
    ny <= 0.7 &&
    Math.abs(cx) <= 0.2 + (ny - 0.45) * 0.22 &&
    !(ny < 0.54 && Math.abs(cx) > 0.22);
  const inBase = ny >= 0.68 && ny <= 0.78 && Math.abs(cx) <= 0.27;
  // Brilliant badge dot accent in top-right
  const inDot = Math.hypot(nx - 0.78, ny - 0.24) < 0.12;

  if (inDot) {
    return [27, 172, 166, 255]; // Brilliant teal accent
  }
  if (inCrown || inBody || inBase) {
    return [255, 255, 255, 255];
  }

  return [r, g, b, 255];
}

fs.mkdirSync(outDir, { recursive: true });
for (const size of [16, 48, 128]) {
  const png = encodeRgbaPng(size, renderIconPixel);
  fs.writeFileSync(path.join(outDir, `icon-${size}.png`), png);
}
console.log('Generated PNG icons: 16, 48, 128 -> public/icons/');
