const { mkdirSync, writeFileSync } = require('node:fs');
const { deflateSync } = require('node:zlib');

const W = 1024;
const H = 1024;
const px = new Uint8Array(W * H * 4);

function blend(x, y, c) {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 4;
  const a = (c[3] === undefined ? 255 : c[3]) / 255;
  px[i] = Math.round(c[0] * a + px[i] * (1 - a));
  px[i + 1] = Math.round(c[1] * a + px[i + 1] * (1 - a));
  px[i + 2] = Math.round(c[2] * a + px[i + 2] * (1 - a));
  px[i + 3] = 255;
}

function ellipse(cx, cy, rx, ry, c) {
  const x0 = Math.max(0, Math.floor(cx - rx));
  const x1 = Math.min(W - 1, Math.ceil(cx + rx));
  const y0 = Math.max(0, Math.floor(cy - ry));
  const y1 = Math.min(H - 1, Math.ceil(cy + ry));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      if (dx * dx + dy * dy <= 1) blend(x, y, c);
    }
  }
}

function circle(cx, cy, r, c) {
  ellipse(cx, cy, r, r, c);
}

function edge(ax, ay, bx, by, x, y) {
  return (x - ax) * (by - ay) - (y - ay) * (bx - ax);
}

function tri(x1, y1, x2, y2, x3, y3, c) {
  const minX = Math.max(0, Math.floor(Math.min(x1, x2, x3)));
  const maxX = Math.min(W - 1, Math.ceil(Math.max(x1, x2, x3)));
  const minY = Math.max(0, Math.floor(Math.min(y1, y2, y3)));
  const maxY = Math.min(H - 1, Math.ceil(Math.max(y1, y2, y3)));
  const area = edge(x1, y1, x2, y2, x3, y3);
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const a = edge(x1, y1, x2, y2, x, y);
      const b = edge(x2, y2, x3, y3, x, y);
      const d = edge(x3, y3, x1, y1, x, y);
      if ((area >= 0 && a >= 0 && b >= 0 && d >= 0) || (area < 0 && a <= 0 && b <= 0 && d <= 0)) blend(x, y, c);
    }
  }
}

function line(x1, y1, x2, y2, width, c) {
  const r = width / 2;
  const minX = Math.max(0, Math.floor(Math.min(x1, x2) - r));
  const maxX = Math.min(W - 1, Math.ceil(Math.max(x1, x2) + r));
  const minY = Math.max(0, Math.floor(Math.min(y1, y2) - r));
  const maxY = Math.min(H - 1, Math.ceil(Math.max(y1, y2) + r));
  const vx = x2 - x1;
  const vy = y2 - y1;
  const len2 = vx * vx + vy * vy || 1;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      let t = ((x - x1) * vx + (y - y1) * vy) / len2;
      t = Math.max(0, Math.min(1, t));
      const dx = x - (x1 + vx * t);
      const dy = y - (y1 + vy * t);
      if (dx * dx + dy * dy <= r * r) blend(x, y, c);
    }
  }
}

function heart(cx, cy, s, c) {
  circle(cx - s * 0.42, cy - s * 0.18, s * 0.42, c);
  circle(cx + s * 0.42, cy - s * 0.18, s * 0.42, c);
  tri(cx - s * 0.82, cy, cx + s * 0.82, cy, cx, cy + s * 0.95, c);
}

const crcTable = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function encodePNG() {
  const raw = Buffer.alloc(H * (1 + W * 4));
  for (let y = 0; y < H; y++) {
    const row = y * (1 + W * 4);
    raw[row] = 0;
    raw.set(px.subarray(y * W * 4, (y + 1) * W * 4), row + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const orange = [245, 158, 66, 255];
const deepOrange = [217, 119, 6, 255];
const cream = [255, 241, 214, 255];
const pink = [244, 114, 182, 255];
const softPink = [249, 168, 212, 150];
const dark = [55, 35, 24, 255];
const white = [255, 255, 255, 255];

for (let y = 0; y < H; y++) {
  const t = y / (H - 1);
  const c = [255, Math.round(247 - 24 * t), Math.round(232 - 7 * t), 255];
  for (let x = 0; x < W; x++) blend(x, y, c);
}
circle(150, 150, 120, [255, 255, 255, 90]);
circle(890, 180, 150, [255, 255, 255, 80]);
circle(850, 860, 180, [255, 214, 232, 90]);
heart(150, 250, 46, [244, 114, 182, 170]);
heart(880, 300, 38, [244, 114, 182, 150]);
heart(820, 760, 30, [251, 146, 60, 150]);

ellipse(512, 875, 330, 58, [180, 120, 90, 70]);
line(735, 725, 875, 625, 74, orange);
line(875, 625, 850, 500, 66, orange);
circle(850, 500, 38, deepOrange);

ellipse(512, 655, 312, 258, orange);
ellipse(512, 700, 190, 168, cream);
line(255, 610, 330, 635, 20, deepOrange);
line(769, 610, 694, 635, 20, deepOrange);
line(285, 690, 355, 700, 18, deepOrange);
line(739, 690, 669, 700, 18, deepOrange);

tri(245, 285, 365, 115, 445, 320, orange);
tri(779, 285, 659, 115, 579, 320, orange);
tri(292, 268, 362, 165, 408, 300, pink);
tri(732, 268, 662, 165, 616, 300, pink);
ellipse(512, 395, 318, 272, orange);
line(430, 160, 445, 225, 20, deepOrange);
line(512, 145, 512, 220, 22, deepOrange);
line(594, 160, 579, 225, 20, deepOrange);

ellipse(512, 528, 198, 112, cream);
ellipse(300, 505, 58, 30, softPink);
ellipse(724, 505, 58, 30, softPink);
ellipse(392, 392, 56, 78, dark);
ellipse(632, 392, 56, 78, dark);
circle(372, 360, 18, white);
circle(612, 360, 18, white);
circle(410, 420, 9, white);
circle(650, 420, 9, white);

tri(486, 502, 538, 502, 512, 532, pink);
ellipse(512, 506, 28, 14, pink);
line(512, 532, 512, 552, 8, dark);
line(512, 552, 476, 574, 8, dark);
line(512, 552, 548, 574, 8, dark);
line(330, 525, 170, 500, 6, [124, 74, 33, 190]);
line(330, 548, 175, 560, 6, [124, 74, 33, 190]);
line(694, 525, 854, 500, 6, [124, 74, 33, 190]);
line(694, 548, 849, 560, 6, [124, 74, 33, 190]);

ellipse(350, 850, 100, 56, orange);
ellipse(674, 850, 100, 56, orange);
ellipse(350, 858, 72, 34, cream);
ellipse(674, 858, 72, 34, cream);
line(322, 838, 322, 866, 7, deepOrange);
line(378, 838, 378, 866, 7, deepOrange);
line(646, 838, 646, 866, 7, deepOrange);
line(702, 838, 702, 866, 7, deepOrange);

const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
mkdirSync(outDir, { recursive: true });
writeFileSync(outDir + '/entry.png', encodePNG());
