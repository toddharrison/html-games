import Phaser from 'phaser';
import type { BiomeId } from '../../content/biomes';
import { CHASSIS } from '../../content/chassis';
import { hullArt } from '../hulls';
import type { Look } from '../looks';
import { generatePlaceholderArt } from '../oldPictures/placeholder';
import { lookSheets } from '../oldPictures/tileArt';

/**
 * The old pictures as data (SPEC §11.5): every texture the boot makes and a biome and look's two
 * terrain sheets, drawn by the old generators themselves into a stand-in canvas made of plain
 * arrays. No DOM, so it gives the same bytes in Node (the tests, the contact sheets) and in a
 * browser page (the picture desk shows old beside new). Nothing the game loads imports it.
 *
 * The stand-in fills whole pixels (a rectangle's edges are rounded to the nearest), which is all
 * the old art asks of a canvas; a colour with an alpha is blended a little differently from a
 * browser's, so these are the old generators' pictures, not a browser's bytes of them.
 *
 * In Node `phaser` is stood in for too (a test's mock, a script's stub): it must give
 * `Textures.CanvasTexture`, any class, for the old art's own `instanceof`.
 */

/** A frame's rectangle on its texture. */
export interface OldFrame {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** A texture as the old art drew it: its size, its pixels (RGBA, row by row), and the frames added to it, by name. */
export interface OldTexture {
  readonly w: number;
  readonly h: number;
  readonly rgba: Uint8ClampedArray;
  /** Empty for a texture that is one picture. */
  readonly frames: ReadonlyMap<string, OldFrame>;
}

/** One old picture: a texture's frame, or the whole of it. */
export interface OldPicture {
  readonly w: number;
  readonly h: number;
  readonly rgba: Uint8ClampedArray;
}

type Color = readonly [r: number, g: number, b: number, a: number];
const parsed = new Map<string, Color>();

function colorOf(s: string): Color {
  let c = parsed.get(s);
  if (c) return c;
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s)?.[1];
  const fn = /^rgba?\(([^)]+)\)$/.exec(s)?.[1];
  if (hex) {
    const n = parseInt(hex.length === 3 ? [...hex].map((d) => d + d).join('') : hex, 16);
    c = [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
  } else if (fn) {
    const [r = 0, g = 0, b = 0, a = 1] = fn.split(',').map(Number);
    c = [r, g, b, a];
  } else throw new Error(`colour not understood: ${s}`);
  parsed.set(s, c);
  return c;
}

/** The part of a 2D canvas context the old art draws with. */
class Ctx {
  readonly data: Uint8ClampedArray;
  fillStyle = '#000000';

  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.data = new Uint8ClampedArray(w * h * 4);
  }

  /** The pixels of a rectangle that lie on the canvas, each handed to `each` as its place in `data`. */
  private span(x: number, y: number, w: number, h: number, each: (k: number) => void): void {
    const [x1, y1] = [Math.min(this.w, Math.round(x + w)), Math.min(this.h, Math.round(y + h))];
    for (let j = Math.max(0, Math.round(y)); j < y1; j++) for (let i = Math.max(0, Math.round(x)); i < x1; i++) each((j * this.w + i) * 4);
  }

  fillRect(x: number, y: number, w: number, h: number): void {
    const [r, g, b, a] = colorOf(this.fillStyle);
    const d = this.data;
    this.span(x, y, w, h, (k) => {
      const under = (d[k + 3]! / 255) * (1 - a);
      const alpha = a + under;
      if (alpha === 0) return;
      d[k] = (r * a + d[k]! * under) / alpha;
      d[k + 1] = (g * a + d[k + 1]! * under) / alpha;
      d[k + 2] = (b * a + d[k + 2]! * under) / alpha;
      d[k + 3] = alpha * 255;
    });
  }

  clearRect(x: number, y: number, w: number, h: number): void {
    this.span(x, y, w, h, (k) => this.data.fill(0, k, k + 4));
  }

  createImageData(w: number, h: number): { width: number; height: number; data: Uint8ClampedArray } {
    return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
  }

  getImageData(x: number, y: number, w: number, h: number): { width: number; height: number; data: Uint8ClampedArray } {
    const img = this.createImageData(w, h);
    for (let j = 0; j < h; j++) img.data.set(this.data.subarray(((y + j) * this.w + x) * 4, ((y + j) * this.w + x + w) * 4), j * w * 4);
    return img;
  }

  putImageData(img: { width: number; height: number; data: Uint8ClampedArray }, x: number, y: number): void {
    for (let j = 0; j < img.height; j++) this.data.set(img.data.subarray(j * img.width * 4, (j + 1) * img.width * 4), ((y + j) * this.w + x) * 4);
  }
}

/** A scene with nothing but textures, each a stand-in canvas: what the old generators are handed. */
function standIn(): { scene: Phaser.Scene; textures: Map<string, OldTexture> } {
  const textures = new Map<string, OldTexture>();
  const made = new Map<string, object>();
  const scene = {
    textures: {
      exists: (key: string) => made.has(key),
      get: (key: string) => made.get(key),
      remove: (key: string) => {
        made.delete(key);
        textures.delete(key);
      },
      createCanvas: (key: string, w: number, h: number) => {
        const ctx = new Ctx(w, h);
        const frames = new Map<string, OldFrame>();
        // One of Phaser's canvas textures as far as `instanceof` goes; what the old art calls on it is its own.
        const tex = Object.assign(Object.create(Phaser.Textures.CanvasTexture.prototype) as object, {
          key,
          width: w,
          height: h,
          getContext: () => ctx,
          refresh: () => tex,
          add: (name: string | number, _source: number, x: number, y: number, fw: number, fh: number) => frames.set(String(name), { x, y, w: fw, h: fh }),
        });
        made.set(key, tex);
        textures.set(key, { w, h, rgba: ctx.data, frames });
        return tex;
      },
    },
  };
  return { scene: scene as unknown as Phaser.Scene, textures };
}

let art: ReadonlyMap<string, OldTexture> | undefined;

/** Every texture the boot makes (`generatePlaceholderArt`, then each hull's own), by key. Made once. */
export function oldArt(): ReadonlyMap<string, OldTexture> {
  if (!art) {
    const { scene, textures } = standIn();
    generatePlaceholderArt(scene);
    for (const c of Object.values(CHASSIS)) hullArt(c.id).textures(scene);
    art = textures;
  }
  return art;
}

const sheets = new Map<string, { tiles: OldTexture; clumps: OldTexture }>();

/** The two terrain sheets of a biome in a look, as `lookSheets` draws them. Made once each. */
export function oldSheets(biome: BiomeId, look: Look): { tiles: OldTexture; clumps: OldTexture } {
  const id = `${biome}_${look.id}`;
  let s = sheets.get(id);
  if (!s) {
    const { scene, textures } = standIn();
    const keys = lookSheets(scene, biome, look);
    s = { tiles: textures.get(keys.tiles)!, clumps: textures.get(keys.clumps)! };
    sheets.set(id, s);
  }
  return s;
}

/** A frame of an old texture as a picture of its own (the whole texture without a frame name); undefined if it has no such frame. */
export function oldPicture(tex: OldTexture, frame?: string): OldPicture | undefined {
  if (frame === undefined) return tex;
  const f = tex.frames.get(frame);
  if (!f) return undefined;
  const rgba = new Uint8ClampedArray(f.w * f.h * 4);
  for (let j = 0; j < f.h; j++) rgba.set(tex.rgba.subarray(((f.y + j) * tex.w + f.x) * 4, ((f.y + j) * tex.w + f.x + f.w) * 4), j * f.w * 4);
  return { w: f.w, h: f.h, rgba };
}

/**
 * A short hash of bytes (FNV-1a, eight hex digits), for pinning a picture in a test: the old art
 * as it is (tests/render/oldArt.test.ts), a lit picture that must not move.
 */
export function hashOf(...parts: readonly (ArrayBufferView | string | undefined)[]): string {
  let h = 0x811c9dc5;
  const eat = (byte: number) => {
    h = Math.imul(h ^ byte, 0x01000193);
  };
  for (const part of parts) {
    if (part === undefined) continue;
    if (typeof part === 'string') for (let i = 0; i < part.length; i++) eat(part.charCodeAt(i) & 255);
    else for (const byte of new Uint8Array(part.buffer, part.byteOffset, part.byteLength)) eat(byte);
    // A mark between parts, so the same bytes split otherwise hash otherwise.
    eat(0x1f);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}
