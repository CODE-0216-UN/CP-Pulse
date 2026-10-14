import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  if (l2 === 0) return Math.hypot(px - ax, py - ay);
  let t = ((px - ax) * dx + (py - ay) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function distToSegments(px, py, points) {
  let minDist = Infinity;
  for (let i = 0; i < points.length - 1; i++) {
    const d = distToSegment(px, py, points[i][0], points[i][1], points[i + 1][0], points[i + 1][1]);
    if (d < minDist) minDist = d;
  }
  return minDist;
}

function renderCPPulseIcon(width, height, isMaskable = false) {
  const rowSize = width * 4 + 1;
  const buffer = Buffer.alloc(rowSize * height);

  // Symbol coordinates in normalized 512x512 space:
  // If maskable, scale symbol down to 72% to guarantee safe zone
  const scale = (width / 512) * (isMaskable ? 0.72 : 0.88);
  const offsetX = (width - 512 * scale) / 2;
  const offsetY = (height - 512 * scale) / 2;

  // Navy brackets: < and >
  const leftBracket = [
    [155, 160],
    [75, 260],
    [155, 360]
  ];
  const rightBracket = [
    [365, 160],
    [445, 260],
    [365, 360]
  ];

  // Teal N pulse:
  const tealPulse = [
    [135, 270],
    [195, 270],
    [235, 155],
    [282, 395],
    [350, 135]
  ];

  const strokeWidth = 36 * scale;
  const halfStroke = strokeWidth / 2;

  for (let y = 0; y < height; y++) {
    const rowOffset = y * rowSize;
    buffer[rowOffset] = 0; // Filter None

    for (let x = 0; x < width; x++) {
      const pxOffset = rowOffset + 1 + x * 4;

      // Transform (x, y) to 512 coordinate space for distance checks
      const simX = (x - offsetX) / scale;
      const simY = (y - offsetY) / scale;

      // Background color: Clean crisp white #FFFFFF matching logo image
      let bgR = 255, bgG = 255, bgB = 255, bgA = 255;

      // Distances to strokes in scaled pixels
      const dLeft = distToSegments(simX, simY, leftBracket) * scale;
      const dRight = distToSegments(simX, simY, rightBracket) * scale;
      const dPulse = distToSegments(simX, simY, tealPulse) * scale;

      let r = bgR, g = bgG, b = bgB, a = bgA;

      // Navy bracket color: Deep Navy #0A2540
      const minBracketDist = Math.min(dLeft, dRight);
      if (minBracketDist <= halfStroke + 1) {
        const alpha = Math.min(1, Math.max(0, halfStroke + 1 - minBracketDist));
        const bR = 10;
        const bG = 37;
        const bB = 64; // #0A2540
        r = Math.round(r * (1 - alpha) + bR * alpha);
        g = Math.round(g * (1 - alpha) + bG * alpha);
        b = Math.round(b * (1 - alpha) + bB * alpha);
      }

      // Teal pulse stroke: #00A896
      if (dPulse <= halfStroke + 1) {
        const alpha = Math.min(1, Math.max(0, halfStroke + 1 - dPulse));
        const pR = 0;
        const pG = 168;
        const pB = 150; // #00A896
        r = Math.round(r * (1 - alpha) + pR * alpha);
        g = Math.round(g * (1 - alpha) + pG * alpha);
        b = Math.round(b * (1 - alpha) + pB * alpha);
      }

      buffer[pxOffset] = r;
      buffer[pxOffset + 1] = g;
      buffer[pxOffset + 2] = b;
      buffer[pxOffset + 3] = a;
    }
  }

  const compressed = zlib.deflateSync(buffer);
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  function makeChunk(type, data) {
    const len = data.length;
    const buf = Buffer.alloc(12 + len);
    buf.writeUInt32BE(len, 0);
    buf.write(type, 4, 4, 'ascii');
    data.copy(buf, 8);

    let c = 0xffffffff;
    for (let n = 0; n < 256; n++) {
      let cur = n;
      for (let k = 0; k < 8; k++) cur = (cur & 1) ? (0xedb88320 ^ (cur >>> 1)) : (cur >>> 1);
    }
    const crcTable = [];
    for (let n = 0; n < 256; n++) {
      let cur = n;
      for (let k = 0; k < 8; k++) cur = (cur & 1) ? (0xedb88320 ^ (cur >>> 1)) : (cur >>> 1);
      crcTable[n] = cur;
    }
    for (let i = 4; i < 8 + len; i++) {
      c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    }
    buf.writeInt32BE((c ^ 0xffffffff) | 0, 8 + len);
    return buf;
  }

  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0))
  ]);
}

const publicDir = path.resolve('public');
fs.writeFileSync(path.join(publicDir, 'pwa-192x192.png'), renderCPPulseIcon(192, 192, false));
fs.writeFileSync(path.join(publicDir, 'pwa-512x512.png'), renderCPPulseIcon(512, 512, false));
fs.writeFileSync(path.join(publicDir, 'pwa-maskable-512x512.png'), renderCPPulseIcon(512, 512, true));
fs.writeFileSync(path.join(publicDir, 'apple-touch-icon.png'), renderCPPulseIcon(180, 180, false));
fs.writeFileSync(path.join(publicDir, 'favicon.png'), renderCPPulseIcon(32, 32, false));

console.log('Regenerated clean CP Pulse icons without sparkle in /public!');
