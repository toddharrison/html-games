import Phaser from 'phaser';
import { vi } from 'vitest';
import type { BiomeId } from '../../src/content/biomes';
import { CHASSIS } from '../../src/content/chassis';
import { hullArt } from '../../src/render/hulls';
import { keepOutside } from '../../src/render/light/lightSwitch';
import type { LightPilot } from '../../src/render/light/pilot';
import { BASE_FRAME, makeLitSet } from '../../src/render/lit';
import type { Look } from '../../src/render/looks';
import { generatePlaceholderArt } from '../../src/render/oldPictures/placeholder';
import { lookSheets } from '../../src/render/oldPictures/tileArt';

/**
 * The page's textures as the boot makes them (src/scenes/BootScene.ts), in Node: a stand-in texture
 * manager whose canvases are plain arrays, the code that paints its few pictures by hand run on it
 * (`generatePlaceholderArt`, each hull's `textures`), then the light pilot's blank textures for the
 * lit pictures (`unmade`) and their copies for the screens outside the battle (`keepOutside`), and
 * a battle's terrain sheets where asked (`lookSheets`). The pictures go in as a page's do, by the
 * pilot's `swap`, which a test says itself.
 *
 * A test that uses it mocks `phaser` with a `Textures.CanvasTexture` class (the pilot's own
 * `instanceof`). The stand-in canvas fills whole pixels (a rectangle's edges rounded to the
 * nearest), which is all the hand-painted pictures ask of one; a colour with an alpha is blended a
 * little differently from a browser's.
 */

/**
 * A short hash of bytes (FNV-1a, eight hex digits), for pinning a picture in a test: a lit picture
 * that must not move, a texture's layout, a picture still painted by hand.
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

/** Node has no ImageData: one that holds what it is made from (a size, or pixels and their size). */
export function standInImageData(): void {
  vi.stubGlobal(
    'ImageData',
    class {
      readonly data: Uint8ClampedArray;
      readonly width: number;
      readonly height: number;
      constructor(a: number | Uint8ClampedArray, b: number, c?: number) {
        [this.data, this.width, this.height] = typeof a === 'number' ? [new Uint8ClampedArray(a * b * 4), a, b] : [a, b, c!];
      }
    },
  );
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

type Img = { width: number; height: number; data: Uint8ClampedArray };

/** The part of a 2D canvas context the hand-painted pictures and the pilot draw with. */
class Ctx {
  fillStyle = '#000000';

  constructor(private readonly tex: Tex) {}

  /** The pixels of a rectangle that lie on the canvas, each handed to `each` as its place in `data`. */
  private span(x: number, y: number, w: number, h: number, each: (k: number) => void): void {
    const t = this.tex;
    const [x1, y1] = [Math.min(t.width, Math.round(x + w)), Math.min(t.height, Math.round(y + h))];
    for (let j = Math.max(0, Math.round(y)); j < y1; j++) for (let i = Math.max(0, Math.round(x)); i < x1; i++) each((j * t.width + i) * 4);
  }

  fillRect(x: number, y: number, w: number, h: number): void {
    const [r, g, b, a] = colorOf(this.fillStyle);
    const d = this.tex.data;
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
    this.span(x, y, w, h, (k) => this.tex.data.fill(0, k, k + 4));
  }

  createImageData(w: number, h: number): Img {
    return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
  }

  getImageData(x: number, y: number, w: number, h: number): Img {
    const t = this.tex;
    const img = this.createImageData(w, h);
    for (let j = 0; j < h; j++) img.data.set(t.data.subarray(((y + j) * t.width + x) * 4, ((y + j) * t.width + x + w) * 4), j * w * 4);
    return img;
  }

  putImageData(img: Img, x: number, y: number): void {
    const t = this.tex;
    for (let j = 0; j < img.height; j++) t.data.set(img.data.subarray(j * img.width * 4, (j + 1) * img.width * 4), ((y + j) * t.width + x) * 4);
  }
}

/** A frame's rectangle on its texture, named as Phaser names its parts. */
interface StandInFrame {
  readonly name: string;
  readonly cutX: number;
  readonly cutY: number;
  readonly cutWidth: number;
  readonly cutHeight: number;
}

/** A canvas texture as the painters, the pilot, and `keepOutside` read and write one: its pixels (RGBA, row by row) and its frames, `__BASE` the whole. */
export class Tex extends (Phaser.Textures.CanvasTexture as unknown as new () => object) {
  readonly frames = new Map<string, StandInFrame>();
  readonly data: Uint8ClampedArray;
  private readonly ctx = new Ctx(this);

  constructor(
    readonly key: string,
    readonly width: number,
    readonly height: number,
  ) {
    super();
    this.data = new Uint8ClampedArray(width * height * 4);
    this.add(BASE_FRAME, 0, 0, 0, width, height);
  }

  add(name: string | number, _source: number, x: number, y: number, w: number, h: number): StandInFrame {
    const frame = { name: String(name), cutX: x, cutY: y, cutWidth: w, cutHeight: h };
    this.frames.set(String(name), frame);
    return frame;
  }

  has = (name: string | number) => this.frames.has(String(name));
  get = (name: string | number = BASE_FRAME) => this.frames.get(String(name))!;
  getFrameNames = () => [...this.frames.keys()].filter((n) => n !== BASE_FRAME);
  getSourceImage = () => this;
  getContext = () => this.ctx;
  refresh = () => this;

  /** A frame's pixels as the texture holds them now (the whole texture by default). */
  pixels(frame: string = BASE_FRAME): Uint8ClampedArray {
    const f = this.get(frame);
    const out = new Uint8ClampedArray(f.cutWidth * f.cutHeight * 4);
    for (let j = 0; j < f.cutHeight; j++) out.set(this.data.subarray(((f.cutY + j) * this.width + f.cutX) * 4, ((f.cutY + j) * this.width + f.cutX + f.cutWidth) * 4), j * f.cutWidth * 4);
    return out;
  }
}

/** A stand-in texture manager, and a scene that has nothing but it. */
function standIn() {
  const made = new Map<string, Tex>();
  const manager = {
    exists: (key: string) => made.has(key),
    get: (key: string) => made.get(key)!,
    remove: (key: string) => made.delete(key),
    // As Phaser's: nothing where the key is taken.
    createCanvas: (key: string, w: number, h: number) => {
      if (made.has(key)) return null;
      const tex = new Tex(key, w, h);
      made.set(key, tex);
      return tex;
    },
  };
  const textures = manager as unknown as Phaser.Textures.TextureManager;
  return { made, textures, scene: { textures } as unknown as Phaser.Scene };
}

/** What the boot paints by hand, as BootScene has it painted: the map's icons, the boats, the effects, and a hull's own. */
function paint(scene: Phaser.Scene): void {
  generatePlaceholderArt(scene);
  for (const c of Object.values(CHASSIS)) hullArt(c.id).textures?.(scene);
}

/** What the boot paints by hand, by key: nothing of the light pilot's. */
export function paintedTextures(): ReadonlyMap<string, Tex> {
  const { made, scene } = standIn();
  paint(scene);
  return made;
}

/**
 * Every texture the boot makes, as it makes them (`paintedTextures`, then the pilot's `unmade`
 * and `keepOutside`), and the terrain sheets of each biome and look in `sheets`, as a battle makes
 * them: the manager, what it holds by key, and a frame's pixels as it holds them now, hashed.
 */
export function bootTextures(pilot: LightPilot, sheets: readonly (readonly [BiomeId, Look])[] = []) {
  standInImageData();
  const { made, textures, scene } = standIn();
  paint(scene);
  pilot.unmade(textures);
  keepOutside(textures, pilot.bootKeys());
  for (const [biome, look] of sheets) lookSheets(scene, biome, look);
  const pixels = (key: string, frame?: string): string => hashOf(made.get(key)!.pixels(frame));
  return { manager: textures, made, pixels };
}

/** Every picture a battle at full shows under a boot key that is one picture (not a sheet), by key: the lit ones, and those painted by hand. */
export function shownPictures(): ReadonlyMap<string, { readonly w: number; readonly h: number; readonly rgba: Uint8ClampedArray }> {
  const shown = new Map<string, { w: number; h: number; rgba: Uint8ClampedArray }>();
  for (const [key, tex] of paintedTextures()) if (!tex.getFrameNames().length) shown.set(key, { w: tex.width, h: tex.height, rgba: tex.data });
  for (const [key, frames] of makeLitSet()) {
    const pic = frames.get(BASE_FRAME);
    if (pic) shown.set(key, pic);
  }
  return shown;
}
