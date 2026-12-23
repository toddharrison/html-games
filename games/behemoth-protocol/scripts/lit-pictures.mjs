// Lit pictures' contact sheets (src/render/lit/, docs/features/12-lit-pictures.md "Lit pictures"): every
// picture of a family, enlarged with hard pixels, four ways side by side: its colours; the same lit once by
// the fixed light from the upper left (src/render/lit/once.ts, `LIGHT.once`: what a battle at quality off and
// the screens outside the battle show); its heights as a grey ramp (the family's tallest pixel white,
// transparent pixels dark blue); and the old picture it replaces, as the old generators draw it
// (src/render/lit/old.ts). The families are the registry's (src/render/lit/families.ts): a family added
// there needs nothing here. The laser tower large, on its own, old and new, with the `enemies` family; a
// stretch of painted ground as painted and lit once, with the `ground` family. No browser.
//
//   npm run lit:pictures [-- <family id> ...] [--biome <id>] [--look <id>] [--out DIR]
//
//   <family id>  the families to show (all of them with none): behemoth, addons, hull-lance, …, woods, rock, …
//   --biome      the biome a terrain family's frames are shown in (default temperate)
//   --look       its look (default the biome's first: spring)
//   --out        where the PNGs go (default renders/lit-pictures/); their paths are printed
//
// A family's sheet is renders/lit-pictures/<family id>.png, in pages (<family id>-1.png, -2.png, …) when
// it is too long for one; a terrain family's in another biome or look than temperate spring is
// <family id>-<biome>-<look>.png, so a run a biome leaves them side by side.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { deflateSync } from 'node:zlib';
import { createServer } from 'vite';

const root = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
/** An option's value, taken out of `args`; what is left are the family ids. */
function option(name) {
  const at = args.indexOf(name);
  if (at < 0) return undefined;
  const [, value] = args.splice(at, 2);
  if (value === undefined) throw new Error(`${name} needs a value`);
  return value;
}
const out = resolve(root, option('--out') ?? 'renders/lit-pictures');
const biomeArg = option('--biome');
const lookArg = option('--look');

/** Phaser for the old generators in Node: its constants, and a class for their `instanceof` (old.ts makes its stand-in canvases of it). */
const phaserStub = {
  name: 'phaser-stub',
  enforce: 'pre',
  resolveId: (id) => (id === 'phaser' ? '\0phaser-stub' : null),
  load: (id) =>
    id === '\0phaser-stub'
      ? 'export default { Textures: { CanvasTexture: class {} }, BlendModes: { ADD: 1, NORMAL: 0, MULTIPLY: 2, SCREEN: 3 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} };'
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

const VOID = [16, 32, 48, 255]; // under the heights: transparent, so 0 high still shows black
const PAGE = [28, 30, 34, 255];
const LABEL = [150, 170, 190, 255];

/** A page is at most this big; a family with more pictures than fit goes on to another. */
const PAGE_W = 1900;
const PAGE_H = 2300;

const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).concat(255);
/** A picture's colours over the ground it is shown on. */
const colours = (pic, ground) => (i) => {
  const a = pic.rgba[i * 4 + 3] / 255;
  if (a === 0) return null;
  return [0, 1, 2].map((c) => Math.round(pic.rgba[i * 4 + c] * a + ground[c] * (1 - a))).concat(255);
};
const heights = (pic, white) => (i) => (pic.rgba[i * 4 + 3] === 0 ? null : ((g) => [g, g, g, 255])(Math.round((255 * Math.min(white, pic.height[i])) / white)));

/**
 * A family's contact sheet: each picture a cell (its name over its three views), the cells flowed
 * along rows and the rows down pages. Returns the paths written.
 */
function contactSheets(file, title, items, ground, white) {
  const s = Math.max(1, Math.min(6, Math.floor(240 / Math.max(...items.map(({ pic }) => pic.w)))));
  const [gap, label, pad] = [6, 14, 12];
  const cells = items.map((item) => ({ ...item, w: Math.max(item.pic.w * s * 4 + gap * 3, item.name.length * 8) + pad, h: label + item.pic.h * s + pad }));
  // Rows, then pages of rows.
  const pages = [[]];
  let [x, y, rowH] = [pad, 40, 0];
  for (const cell of cells) {
    if (x > pad && x + cell.w > PAGE_W) [x, y, rowH] = [pad, y + rowH, 0];
    if (y > 40 && y + cell.h > PAGE_H) {
      pages.push([]);
      [x, y, rowH] = [pad, 40, 0];
    }
    pages.at(-1).push({ ...cell, x, y });
    x += cell.w;
    rowH = Math.max(rowH, cell.h);
  }
  return pages.map((page, n) => {
    const sheet = new Sheet(Math.max(900, ...page.map((c) => c.x + c.w)), Math.max(...page.map((c) => c.y + c.h)), PAGE);
    sheet.text(pad, 10, 2, `${title}${pages.length > 1 ? ` (${n + 1} of ${pages.length})` : ''}: colour, lit once, height (white ${white} px), old`);
    for (const { name, pic, once, old, x, y } of page) {
      sheet.text(x, y, 2, name, LABEL);
      const step = pic.w * s + gap;
      sheet.image(x, y + label, pic.w, pic.h, s, colours(pic, ground), ground);
      sheet.image(x + step, y + label, pic.w, pic.h, s, colours(once, ground), ground);
      sheet.image(x + step * 2, y + label, pic.w, pic.h, s, heights(pic, white), VOID);
      if (old) sheet.image(x + step * 3, y + label, old.w, old.h, s, colours(old, ground), ground);
    }
    return sheet.write(`${file}${pages.length > 1 ? `-${n + 1}` : ''}.png`);
  });
}

// ── Run ─────────────────────────────────────────────────────────────────────────────────────

const server = await createServer({ root, logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom', plugins: [phaserStub], ssr: { noExternal: ['phaser'] } });
try {
  const lit = await server.ssrLoadModule('/src/render/lit/index.ts');
  const { setOnce, sheetOnce, lightOnce } = await server.ssrLoadModule('/src/render/lit/once.ts');
  const { FAMILIES } = await server.ssrLoadModule('/src/render/lit/families.ts');
  const { oldArt, oldSheets, oldPicture } = await server.ssrLoadModule('/src/render/lit/old.ts');
  const { LOOKS, lookPalette } = await server.ssrLoadModule('/src/render/looks.ts');
  const { LIGHT } = await server.ssrLoadModule('/src/content/tuning.ts');

  const families = args.length ? args.map((id) => FAMILIES.find((f) => f.id === id) ?? id) : FAMILIES;
  const unknown = families.filter((f) => typeof f === 'string');
  if (unknown.length) throw new Error(`no such family: ${unknown.join(', ')} (there are: ${FAMILIES.map((f) => f.id).join(', ')})`);
  const biome = biomeArg ?? 'temperate';
  if (!LOOKS[biome]) throw new Error(`no such biome: ${biome} (there are: ${Object.keys(LOOKS).join(', ')})`);
  const look = lookArg ? LOOKS[biome].find((l) => l.id === lookArg) : LOOKS[biome][0];
  if (!look) throw new Error(`${biome} has no look ${lookArg} (it has: ${LOOKS[biome].map((l) => l.id).join(', ')})`);
  /** The first biome's first look, whose sheets carry no suffix and whose ground is under every boot picture. */
  const home = LOOKS.temperate[0];
  const away = biome !== 'temperate' || look !== home;

  mkdirSync(out, { recursive: true });
  const written = [];
  let shown = 0;
  /** Every boot picture lit once, as the pilot makes them (a wear sheet lit over its plate). */
  const bootOnce = setOnce(lit.makeLitSet(), lit.litOverlays());
  for (const family of families) {
    // Its pictures under boot keys, on the home look's ground.
    const boot = (family.pictures?.() ?? []).flatMap(([key, pictures]) => {
      const tex = oldArt().get(key);
      const frames = pictures instanceof Map ? [...pictures] : Array.isArray(pictures) ? pictures.map((pic, i) => [String(i), pic]) : [[undefined, pictures]];
      return frames.map(([frame, pic]) => ({ name: frame === undefined ? key : `${key} ${frame}`, pic, once: bootOnce.get(key).get(frame ?? lit.BASE_FRAME), old: tex && oldPicture(tex, frame) }));
    });
    // Its frames on the two terrain sheets of the biome and look asked for.
    const frames = family.sheets?.(biome, look, lookPalette(biome, look)) ?? {};
    const old = family.sheets && oldSheets(biome, look);
    const once = sheetOnce({ tiles: frames.tiles ?? new Map(), clumps: frames.clumps ?? new Map() });
    const terrain = ['tiles', 'clumps'].flatMap((part) => [...(frames[part] ?? [])].map(([name, pic]) => ({ name, pic, once: once[part].get(name), old: oldPicture(old[part], name) })));
    const where = family.sheets ? `${biome} ${look.id}` : '';
    if (boot.length + terrain.length === 0) {
      console.log(`${family.id}: no lit pictures yet${where ? ` in ${where}` : ''}`);
      continue;
    }
    shown += boot.length + terrain.length;
    const file = `${family.id}${family.sheets && away ? `-${biome}-${look.id}` : ''}`;
    const title = `${family.title}${where ? ` (${where})` : ''}`;
    // White is the family's own tallest pixel (a whole pixel up), never the stage's `LIGHT.top`: under a top
    // that fits a city block a soldier's heights would be too dark to read.
    const items = [...boot, ...terrain];
    const white = Math.max(1, Math.ceil(items.reduce((m, { pic }) => pic.height.reduce((t, h) => Math.max(t, h), m), 0)));
    written.push(...contactSheets(file, title, items, rgbOf(terrain.length ? look.tones[0][0] : home.tones[0][0]), white));
  }

  // The laser tower large, with its family: the new one composed as it stands (the head over the
  // base's middle), colours and heights; the old one as its view draws it facing +x (the shadow, the
  // base, the pylon up the screen, the head on top).
  if (families.some((f) => f.id === 'enemies')) {
    const GROUND = rgbOf(home.tones[0][0]);
    const tallest = LIGHT.top;
    const old = (key) => oldArt().get(key);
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
    const ob = old('laser_body');
    const oc = old('laser_column');
    const osh = old('laser_shadow');
    const ot = old('laser_turret');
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
    sheet.image(12, 40, span, n, s, colours(wide, GROUND), GROUND);
    sheet.image(12 + span * s + 24, 40, span, n, s, heights(wide, tallest), VOID);
    if (ob) sheet.image(12 + (span * s + 24) * 2, 40, OW, OH, 6, colours(ocv, GROUND), GROUND);
    written.push(sheet.write('laser-tower.png'));
  }

  // A stretch of painted ground (render/ground.ts, the painter's `lit`), as painted and lit once, as a battle at off draws it: the
  // pilot battle's ground (seed 11) in the biome and look asked for, the chunk the battle starts on and the two after it.
  if (families.some((f) => f.id === 'ground')) {
    const { GroundPainter } = await server.ssrLoadModule('/src/render/ground.ts');
    const { TILE } = await server.ssrLoadModule('/src/render/tileFrames.ts');
    const { TERRAIN_GEN } = await server.ssrLoadModule('/src/content/tuning.ts');
    const { createWorld } = await server.ssrLoadModule('/src/sim/world.ts');
    const { newRun } = await server.ssrLoadModule('/src/sim/run.ts');
    const w = createWorld({ frameWidth: 324, fieldRows: 21, seed: 11, behemoth: newRun(11, 'class2').behemoth, recipe: { biome, approach: null } });
    const CHUNK = TERRAIN_GEN.chunkCols;
    const chunks = [0, 1, 2].map((ci) => {
      const p = new GroundPainter(w.terrain, look, lookPalette(biome, look), ci, CHUNK, TILE, { lit: true });
      for (let c = 0; c < CHUNK; c++) p.paintColumn(c);
      return p;
    });
    // One picture of the three, the furthest up the field at the top, as the battle lays them.
    const [W, H] = [chunks[0].width, chunks[0].height];
    const join = (pick) => {
      const rgba = new Uint8ClampedArray(W * H * 3 * 4);
      chunks.forEach((p, k) => rgba.set(pick(p), (2 - k) * W * H * 4));
      return { w: W, h: H * 3, rgba };
    };
    const painted = join((p) => p.pixels);
    const lightened = join((p) => lightOnce(p.pixels, p.heights, p.width, p.height, 'repeat'));
    const s = 2;
    const sheet = new Sheet(12 + (W * s + 24) * 2, 50 + H * 3 * s + 12, PAGE);
    sheet.text(12, 10, 2, `painted ground, ${biome} ${look.id} (the pilot battle's first three chunks): as painted, lit once`);
    sheet.image(12, 40, W, H * 3, s, colours(painted, VOID), VOID);
    sheet.image(12 + W * s + 24, 40, W, H * 3, s, colours(lightened, VOID), VOID);
    written.push(sheet.write(`ground-chunk${away ? `-${biome}-${look.id}` : ''}.png`));
  }

  console.log(`${shown} lit pictures of ${families.length} ${families.length === 1 ? 'family' : 'families'}; heights shown against each family's tallest pixel (named in the sheet's title)`);
  for (const p of written) console.log(p);
} finally {
  await server.close();
}
