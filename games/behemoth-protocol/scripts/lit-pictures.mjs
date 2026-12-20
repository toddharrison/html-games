// Lit pictures' contact sheets (src/render/lit/, docs/features/12-rendering.md "Lit pictures"): every
// picture in the set, enlarged with hard pixels, three ways side by side: its colours; its heights as a
// grey ramp (the tallest height in the set white, transparent pixels dark blue); and the old picture it
// replaces, drawn by the old generators into a stand-in canvas in Node. The laser tower large, on its
// own, old and new. No browser.
//
//   npm run lit:pictures [-- --out DIR]
//
//   --out   where the PNGs go (default renders/lit-pictures/); their paths are printed

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { deflateSync } from 'node:zlib';
import { createServer } from 'vite';

const root = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const outAt = args.indexOf('--out');
const out = resolve(root, outAt >= 0 ? args[outAt + 1] : 'renders/lit-pictures');

// ── A stand-in 2D canvas: what the old generators draw with (fillRect, clearRect, image data) ──────

function parseColor(s) {
  if (s.startsWith('#')) {
    const h = s.length === 4 ? [...s.slice(1)].map((c) => c + c).join('') : s.slice(1);
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
  }
  const m = s.match(/rgba?\(([^)]+)\)/);
  if (!m) throw new Error(`colour not understood: ${s}`);
  const [r, g, b, a = 1] = m[1].split(',').map(Number);
  return [r, g, b, a];
}

class Ctx {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.data = new Uint8ClampedArray(w * h * 4);
    this.fillStyle = '#000000';
  }
  fillRect(x, y, w, h) {
    const [r, g, b, a] = parseColor(String(this.fillStyle));
    for (let j = Math.max(0, Math.round(y)); j < Math.min(this.h, Math.round(y + h)); j++) {
      for (let i = Math.max(0, Math.round(x)); i < Math.min(this.w, Math.round(x + w)); i++) {
        const k = (j * this.w + i) * 4;
        const da = this.data[k + 3] / 255;
        const oa = a + da * (1 - a);
        if (oa === 0) continue;
        this.data[k] = (r * a + this.data[k] * da * (1 - a)) / oa;
        this.data[k + 1] = (g * a + this.data[k + 1] * da * (1 - a)) / oa;
        this.data[k + 2] = (b * a + this.data[k + 2] * da * (1 - a)) / oa;
        this.data[k + 3] = oa * 255;
      }
    }
  }
  clearRect(x, y, w, h) {
    for (let j = Math.max(0, Math.round(y)); j < Math.min(this.h, Math.round(y + h)); j++) {
      for (let i = Math.max(0, Math.round(x)); i < Math.min(this.w, Math.round(x + w)); i++) this.data.fill(0, (j * this.w + i) * 4, (j * this.w + i) * 4 + 4);
    }
  }
  createImageData(w, h) {
    return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
  }
  getImageData(x, y, w, h) {
    const img = this.createImageData(w, h);
    for (let j = 0; j < h; j++) img.data.set(this.data.subarray(((y + j) * this.w + x) * 4, ((y + j) * this.w + x + w) * 4), j * w * 4);
    return img;
  }
  putImageData(img, x, y) {
    for (let j = 0; j < img.height; j++) this.data.set(img.data.subarray(j * img.width * 4, (j + 1) * img.width * 4), ((y + j) * this.w + x) * 4);
  }
}

class CanvasTexture {
  constructor(key, w, h) {
    this.key = key;
    this.width = w;
    this.height = h;
    this.ctx = new Ctx(w, h);
    this.frames = new Map();
  }
  getContext() {
    return this.ctx;
  }
  refresh() {}
  add(name, _source, x, y, w, h) {
    this.frames.set(String(name), { x, y, w, h });
  }
}
globalThis.__litCanvasTexture = CanvasTexture;

const textures = new Map();
const scene = {
  textures: {
    exists: (k) => textures.has(k),
    remove: (k) => textures.delete(k),
    get: (k) => textures.get(k),
    createCanvas: (k, w, h) => {
      const t = new CanvasTexture(k, w, h);
      textures.set(k, t);
      return t;
    },
  },
};

/** Phaser for the old generators in Node: its constants, and the stand-in canvas texture for their `instanceof`. */
const phaserStub = {
  name: 'phaser-stub',
  enforce: 'pre',
  resolveId: (id) => (id === 'phaser' ? '\0phaser-stub' : null),
  load: (id) =>
    id === '\0phaser-stub'
      ? 'export default { Textures: { CanvasTexture: globalThis.__litCanvasTexture }, BlendModes: { ADD: 1, NORMAL: 0, MULTIPLY: 2, SCREEN: 3 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} };'
      : null,
};

// ── PNG and drawing ─────────────────────────────────────────────────────────────────────────

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function png(w, h, rgba) {
  const chunk = (type, data) => {
    const b = Buffer.alloc(12 + data.length);
    b.writeUInt32BE(data.length, 0);
    b.write(type, 4, 'ascii');
    data.copy(b, 8);
    b.writeUInt32BE(crc(b.subarray(4, 8 + data.length)), 8 + data.length);
    return b;
  };
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/** The game's own 3×5 pixel font, read from its source, for the labels. */
const GLYPHS = new Map(
  [...readFileSync(resolve(root, 'src/render/pixelFont.ts'), 'utf8').matchAll(/^\s+(?:'(.)'|"(.)"|([A-Z])): '([01]{15})',$/gm)].map((m) => [m[1] ?? m[2] ?? m[3], m[4]]),
);

class Sheet {
  constructor(w, h, bg) {
    this.w = w;
    this.h = h;
    this.data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) this.data.set(bg, i * 4);
  }
  put(x, y, c) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.data.set(c, (y * this.w + x) * 4);
  }
  block(x, y, s, c) {
    for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) this.put(x + i, y + j, c);
  }
  text(x, y, s, str, c = [220, 226, 232, 255]) {
    [...str.toUpperCase().replace(/_/g, '-')].forEach((ch, n) => {
      const g = GLYPHS.get(ch) ?? GLYPHS.get('?');
      for (let r = 0; r < 5; r++) for (let k = 0; k < 3; k++) if (g[r * 3 + k] === '1') this.block(x + (n * 4 + k) * s, y + r * s, s, c);
    });
  }
  /** A picture enlarged `s` times: `pixel(i)` gives a colour or null (show the cell's background). */
  image(x, y, w, h, s, pixel, bg) {
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) this.block(x + i * s, y + j * s, s, pixel(j * w + i) ?? bg);
    }
  }
  write(name) {
    const path = resolve(out, name);
    writeFileSync(path, png(this.w, this.h, this.data));
    return path;
  }
}

const GROUND = [74, 107, 44, 255]; // spring's ground tone, under the colours and the old pictures
const VOID = [16, 32, 48, 255]; // under the heights: transparent, so 0 high still shows black
const PAGE = [28, 30, 34, 255];

const colours = (pic) => (i) => {
  const a = pic.rgba[i * 4 + 3] / 255;
  if (a === 0) return null;
  return [0, 1, 2].map((c) => Math.round(pic.rgba[i * 4 + c] * a + GROUND[c] * (1 - a))).concat(255);
};
const heights = (pic, tallest) => (i) => (pic.rgba[i * 4 + 3] === 0 ? null : ((g) => [g, g, g, 255])(Math.round((255 * pic.height[i]) / tallest)));

// ── Run ─────────────────────────────────────────────────────────────────────────────────────

const server = await createServer({ root, logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom', plugins: [phaserStub], ssr: { noExternal: ['phaser'] } });
try {
  const lit = await server.ssrLoadModule('/src/render/lit/index.ts');
  const set = lit.makeLitSet();
  const all = [...set].flatMap(([key, frames]) => [...frames].map(([frame, pic]) => ({ key, frame, pic })));
  const tallest = Math.max(...all.map(({ pic }) => pic.height.reduce((a, b) => Math.max(a, b), 0)));

  // The old pictures, drawn by the old generators into the stand-in canvas.
  let oldNote = '';
  try {
    const { generatePlaceholderArt } = await server.ssrLoadModule('/src/render/placeholder.ts');
    const { hullArt } = await server.ssrLoadModule('/src/render/hulls/index.ts');
    const { lookSheets } = await server.ssrLoadModule('/src/render/tileArt.ts');
    const { LOOKS } = await server.ssrLoadModule('/src/render/looks.ts');
    generatePlaceholderArt(scene);
    hullArt('class2').textures(scene);
    lookSheets(scene, lit.LIT_TERRAIN.biome, LOOKS[lit.LIT_TERRAIN.biome].find((l) => l.id === lit.LIT_TERRAIN.look));
  } catch (e) {
    oldNote = ` (the old pictures stopped drawing: ${e.message})`;
  }
  const old = (key, frame) => {
    const t = textures.get(key);
    if (!t) return null;
    const f = frame === lit.BASE_FRAME ? { x: 0, y: 0, w: t.width, h: t.height } : t.frames.get(frame);
    if (!f) return null;
    const img = t.ctx.getImageData(f.x, f.y, f.w, f.h);
    return { w: f.w, h: f.h, rgba: img.data };
  };

  mkdirSync(out, { recursive: true });
  const written = [];
  const groups = [
    ['behemoth', (k) => k.startsWith('bh_') || k.startsWith('wpn_'), 4],
    ['enemies', (k) => /^(lt_|inf_|jeep_|laser_)/.test(k), 6],
    ['terrain', (k) => k === lit.LIT_SHEETS.tiles || k === lit.LIT_SHEETS.clumps, 5],
  ];
  for (const [name, has, s] of groups) {
    const items = all.filter(({ key }) => has(key));
    const label = 7 * 2;
    const colW = Math.max(...items.map(({ pic }) => pic.w)) * s + 12;
    const rowH = (pic) => Math.max(pic.h * s, label) + 10;
    const W = 12 + colW * 3;
    const H = 40 + items.reduce((a, { pic }) => a + rowH(pic) + label, 0);
    const sheet = new Sheet(W, H, PAGE);
    sheet.text(12, 10, 2, `${name}: colour, height (white ${tallest.toFixed(1)} px), old`);
    let y = 40;
    for (const { key, frame, pic } of items) {
      sheet.text(12, y, 2, frame === lit.BASE_FRAME ? key : `${key} ${frame}`, [150, 170, 190, 255]);
      y += label;
      sheet.image(12, y, pic.w, pic.h, s, colours(pic), GROUND);
      sheet.image(12 + colW, y, pic.w, pic.h, s, heights(pic, tallest), VOID);
      const was = old(key, frame);
      if (was) sheet.image(12 + colW * 2, y, was.w, was.h, s, colours(was), GROUND);
      y += rowH(pic);
    }
    written.push(sheet.write(`${name}.png`));
  }

  // The laser tower large: the new one composed as it stands (the head over the base's middle),
  // colours and heights; the old one as its view draws it facing +x (the shadow, the base, the pylon
  // up the screen, the head on top).
  {
    const s = 12;
    const L = lit.litPicture('laser_body');
    const head = lit.litPicture('laser_turret');
    const n = L.w;
    const ox = n / 2 - 7; // the head's pivot (LASER_TOWER.pivotX) on the base's middle
    const oy = n / 2 - head.h / 2;
    // The head reaches past the base's edge: the canvas is widened to hold it.
    const span = Math.max(n, Math.ceil(ox + head.w));
    const wide = { w: span, h: n, rgba: new Uint8ClampedArray(span * n * 4), height: new Float32Array(span * n) };
    for (let y = 0; y < n; y++) {
      wide.rgba.set(L.rgba.subarray(y * n * 4, (y + 1) * n * 4), y * span * 4);
      wide.height.set(L.height.subarray(y * n, (y + 1) * n), y * span);
    }
    for (let j = 0; j < head.h; j++) {
      for (let i = 0; i < head.w; i++) {
        const k = j * head.w + i;
        const x = Math.round(ox + i);
        const y = Math.round(oy + j);
        if (head.rgba[k * 4 + 3] === 0 || x < 0 || y < 0 || y >= n) continue;
        wide.rgba.set(head.rgba.subarray(k * 4, k * 4 + 4), (y * span + x) * 4);
        wide.height[y * span + x] = head.height[k];
      }
    }
    // The old: a canvas big enough for the shadow and the lifted head.
    const ob = old('laser_body', lit.BASE_FRAME);
    const oc = old('laser_column', lit.BASE_FRAME);
    const osh = old('laser_shadow', lit.BASE_FRAME);
    const ot = old('laser_turret', lit.BASE_FRAME);
    const lift = oc ? oc.h : 26;
    const OW = 64;
    const OH = 80;
    const ocv = { w: OW, h: OH, rgba: new Uint8ClampedArray(OW * OH * 4) };
    const cx = 16;
    const cy = lift + 14;
    const blit = (img, x0, y0, alpha = 1) => {
      if (!img) return;
      for (let j = 0; j < img.h; j++) {
        for (let i = 0; i < img.w; i++) {
          const k = (j * img.w + i) * 4;
          const a = (img.rgba[k + 3] / 255) * alpha;
          const x = x0 + i;
          const y = y0 + j;
          if (a === 0 || x < 0 || y < 0 || x >= OW || y >= OH) continue;
          const d = (y * OW + x) * 4;
          const da = ocv.rgba[d + 3] / 255;
          const oa = a + da * (1 - a);
          for (let c = 0; c < 3; c++) ocv.rgba[d + c] = (img.rgba[k + c] * a + ocv.rgba[d + c] * da * (1 - a)) / oa;
          ocv.rgba[d + 3] = oa * 255;
        }
      }
    };
    blit(osh, cx - 3, cy - 3, 0.5);
    if (ob) blit(ob, cx - ob.w / 2, cy - ob.h / 2);
    if (oc) blit(oc, cx - oc.w / 2, cy - oc.h);
    if (ot) blit(ot, cx - 7, cy - lift - Math.floor(ot.h / 2));
    const W = 12 + (span * s + 24) * 2 + OW * 6 + 12;
    const H = 50 + Math.max(n * s, OH * 6) + 12;
    const sheet = new Sheet(W, H, PAGE);
    sheet.text(12, 10, 2, 'heavy laser tower: new colour, new height, old (as its view draws it, at half the scale)');
    sheet.image(12, 40, span, n, s, colours(wide), GROUND);
    sheet.image(12 + span * s + 24, 40, span, n, s, heights(wide, tallest), VOID);
    if (ob) sheet.image(12 + (span * s + 24) * 2, 40, OW, OH, 6, colours(ocv), GROUND);
    written.push(sheet.write('laser-tower.png'));
  }

  console.log(`${all.length} lit pictures under ${set.size} keys; tallest ${tallest.toFixed(2)} px${oldNote}`);
  for (const p of written) console.log(p);
} finally {
  await server.close();
}
