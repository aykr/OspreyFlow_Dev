// WS4b: crop one region from a reference and a drawn picture, enlarge both, and stack them with a third strip that
// marks each pixel differing by more than 16 in any channel (red) or at all (dim). For looking only; no gate reads it.
// usage: node crop_compare.mjs <reference.png> <actual.png> <x> <y> <w> <h> <scale> <out.png>
import { readFileSync, writeFileSync } from "node:fs";
import { inflateSync, deflateSync } from "node:zlib";

function readPng(buffer) {
  let pos = 8;
  let width = 0, height = 0, colourType = 0;
  const idat = [];
  while (pos < buffer.length) {
    const length = buffer.readUInt32BE(pos);
    const type = buffer.toString("ascii", pos + 4, pos + 8);
    const data = buffer.subarray(pos + 8, pos + 8 + length);
    if (type === "IHDR") {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4); colourType = data[9];
      if (data[8] !== 8 || data[12] !== 0) throw new Error("only 8-bit, non-interlaced");
    } else if (type === "IDAT") idat.push(data);
    pos += 12 + length;
  }
  const channels = colourType === 6 ? 4 : colourType === 2 ? 3 : 0;
  if (!channels) throw new Error("only RGB or RGBA");
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const out = Buffer.alloc(width * height * 4);
  const prev = Buffer.alloc(stride);
  const line = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    raw.copy(line, 0, y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels] : 0;
      const b = prev[i];
      const c = i >= channels ? prev[i - channels] : 0;
      let v = line[i];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      line[i] = v & 255;
    }
    line.copy(prev);
    for (let x = 0; x < width; x++) {
      for (let k = 0; k < 4; k++) out[(y * width + x) * 4 + k] = k < channels ? line[x * channels + k] : 255;
    }
  }
  return { width, height, data: out };
}

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function writePng(width, height, rgba) {
  const raw = Buffer.alloc(height * (width * 4 + 1));
  for (let y = 0; y < height; y++) rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

const [refPath, actPath, xs, ys, ws, hs, ss, outPath] = process.argv.slice(2);
const [x0, y0, w, h, s] = [xs, ys, ws, hs, ss].map(Number);
const ref = readPng(readFileSync(refPath));
const act = readPng(readFileSync(actPath));
const W = w * s, H = h * s * 3 + 2 * s;
const out = Buffer.alloc(W * H * 4, 0);
const put = (X, Y, r, g, b) => { const i = (Y * W + X) * 4; out[i] = r; out[i + 1] = g; out[i + 2] = b; out[i + 3] = 255; };
for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
  const i = ((y0 + y) * ref.width + (x0 + x)) * 4;
  const r = ref.data.subarray(i, i + 4), a = act.data.subarray(i, i + 4);
  let max = 0; for (let k = 0; k < 4; k++) max = Math.max(max, Math.abs(r[k] - a[k]));
  const d = max > 16 ? [255, 40, 40] : max > 0 ? [90, 90, 90] : [0, 0, 0];
  for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) {
    put(x * s + dx, y * s + dy, r[0], r[1], r[2]);
    put(x * s + dx, h * s + s + y * s + dy, a[0], a[1], a[2]);
    put(x * s + dx, 2 * (h * s + s) + y * s + dy, ...d);
  }
}
writeFileSync(outPath, writePng(W, H, out));
console.log(`wrote ${outPath}: reference (top), drawn (middle), differing (bottom: red > 16, grey at all)`);
