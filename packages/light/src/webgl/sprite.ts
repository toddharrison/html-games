// A small picture of something standing in the world (a face looking out, a portrait, an item card), lit by the
// lights the layer draws the world with. Each light reaches it as the sim's field says it reaches the thing's tile
// (shadowcasting, the beam, the falloff), in its own colour and flicker, from its side as the thing faces; the bounce
// comes from all round; and what the sim calls dark is black, what it calls lit keeps the layer's least light. The
// picture's height and gloss per pixel shape it as the relief shapes the ground; what is marked metal takes a light's
// brightness but sheds its tint. Worked on the CPU a whole pixel at a time, so pixel art stays pixel art; no WebGL
// here, so it is tested in Node.

import { type Bounce, BOUNCE, type LightField } from '../field.ts';
import type { LightGrid } from '../grid.ts';
import { FLOOR, type LayerLight, LEAST, SHADE, type Share, type ShareCache, shareOf } from './prep.ts';

/** The picture: as the viewer sees the thing, its front to them. */
export interface Sprite {
  w: number;
  h: number;
  /** RGBA, as `getImageData` gives it. */
  rgba: ArrayLike<number>;
  /** Per pixel, how far it stands toward the viewer, in the picture's own pixels; 0 where nothing is. */
  height: ArrayLike<number>;
  /** Per pixel, 0 dry to 1 wet or polished. */
  gloss: ArrayLike<number>;
  /** Per pixel, non-zero where it catches light even when almost none falls (an eye). */
  glint: ArrayLike<number>;
  /**
   * Per pixel, 0 to 1: how much of a light's tint it sheds, as polished metal does (steel by firelight stays grey). At
   * 1 it takes each light's brightness and none of its colour; at 0, or left out, it takes both, as anything else.
   * Its shine stays the light's own colour.
   */
  metal?: ArrayLike<number>;
}

/** Where the thing stands and which way it faces. */
export interface SpriteStand {
  /** In tiles, as a light's: a tile's centre is (x + 0.5, y + 0.5). */
  x: number;
  y: number;
  /** The height over the floor, in tiles, of what the picture shows (a face, about 0.8). */
  z: number;
  /** Which way it faces in the world, in tiles. The picture's left is its right. */
  facing: { dx: number; dy: number };
}

/** The world it is lit by: as the layer's frame has it. */
export interface SpriteLighting {
  grid: LightGrid;
  /** The sim's field for this turn. */
  field: LightField;
  /** The frame's lights, flicker included, as the game hands them to the layer. */
  lights: readonly LayerLight[];
  see: number;
  exposure: number;
  /** As the layer's (default `FLOOR`). */
  floor?: number;
  /** As the layer's (default `SHADE`). */
  shade?: readonly [number, number, number];
  /** The bounce the sim's field used (default BOUNCE). */
  bounce?: Bounce;
  /** The least strength of a glint pixel, lit or dark, as a share of its own colour (default 0.25; 0 for none). */
  glint?: number;
  /** Each light's reach, kept from frame to frame; it changes only as a light moves to another tile. One a grid. */
  cache?: ShareCache;
}

/** A surface turned square to a light takes this much of it; the front, with the light at 45°, about the field's own. */
const DIRECT = 1.5;

/** The share's light on tile `i` (its tiles are in order), as [direct, bounce]. */
function onTile(s: Share, i: number): [number, number] {
  let lo = 0;
  let hi = s.tiles.length - 1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    const t = s.tiles[m]!;
    if (t === i) return [s.direct[m]!, s.bounce[m]!];
    if (t < i) lo = m + 1;
    else hi = m - 1;
  }
  return [0, 0];
}

/** The composite's filmic curve and the turn to the screen's colour (shaders.ts COMPOSITE), to 0–255. */
function toScreen(v: number): number {
  const x = v * 0.92;
  const f = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
  return Math.round(255 * Math.min(1, Math.max(0, f)) ** (1 / 2.2));
}

/** `sprite` lit as it stands at `at` in `world`: RGBA, the same size, each pixel one colour, its alpha untouched. */
export function lightSprite(sprite: Sprite, at: SpriteStand, world: SpriteLighting): Uint8ClampedArray {
  const { w, h } = sprite;
  const out = new Uint8ClampedArray(w * h * 4);
  const g = world.grid;
  const tx = Math.floor(at.x);
  const ty = Math.floor(at.y);
  const i = ty * g.w + tx;
  const inGrid = tx >= 0 && ty >= 0 && tx < g.w && ty < g.h;
  const total = inGrid ? world.field.total[i]! : 0;
  const lit = total > 0 && total >= world.see;
  const floor = world.floor ?? FLOOR;
  const shade = world.shade ?? SHADE;
  const glint = world.glint ?? 0.25;

  // The picture's axes in the world: right is the thing's left, down is down, out is the way it faces.
  const fm = Math.hypot(at.facing.dx, at.facing.dy) || 1;
  const fx = at.facing.dx / fm;
  const fy = at.facing.dy / fm;
  // Each light that reaches the tile directly: its way in the picture's axes, its softness, its strength in colour.
  const direct: { lx: number; ly: number; lz: number; wrap: number; rgb: [number, number, number] }[] = [];
  const round: [number, number, number] = [0, 0, 0];
  const least: [number, number, number] = [0, 0, 0];
  let left = total;
  if (lit) {
    for (const l of world.lights) {
      if (l.power <= 0 || l.radius <= 0) continue;
      const [d, b] = onTile(shareOf(g, l, world.bounce ?? BOUNCE, world.cache), i);
      left -= d + b;
      const k = (l.flicker ?? 1) / world.exposure;
      // The bounce in the light's colour, from all round (and a soft glow is all from all round).
      const open = (l.soft ? d + b : b) * k;
      for (let c = 0; c < 3; c++) {
        round[c] = round[c]! + open * l.color[c]!;
        // The layer's least light for the tile (prep.ts tileLight).
        if (!l.soft) least[c] = least[c]! + ((d * floor) / world.exposure) * 0.5 * (l.color[c]! + shade[c]!);
      }
      if (l.soft || d <= 0) continue;
      const vx = l.x - at.x;
      const vy = l.y - at.y;
      const vz = (l.z ?? 0.9) - at.z;
      const flat = Math.hypot(vx, vy);
      const len = Math.hypot(flat, vz);
      const [lx, ly, lz] = len < 1e-3 ? [0, 0, 1] : [(vx * fy - vy * fx) / len, -vz / len, (vx * fx + vy * fy) / len];
      // Further out, the light that is left is redder (as the shader's).
      const far = 1 + (0.55 * flat) / l.radius;
      direct.push({ lx, ly, lz, wrap: Math.min(0.5, (l.size ?? 0.1) / Math.max(len, 0.1)), rgb: [0, 1, 2].map((c) => l.color[c]! ** far * d * k) as [number, number, number] });
    }
    const rest = (Math.max(0, left) * floor) / world.exposure;
    for (let c = 0; c < 3; c++) least[c] = Math.max(least[c]! + rest * shade[c]!, LEAST * shade[c]!);
  }

  const height = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : sprite.height[y * w + x]!);
  const metal = sprite.metal;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      const a = sprite.rgba[p * 4 + 3]!;
      out[p * 4 + 3] = a;
      if (a === 0) continue;
      const shines = (sprite.glint[p] ?? 0) !== 0;
      if (!lit && !shines) continue;
      // Which way the pixel faces, from the slope of its height (as the relief's).
      const gx = (height(x + 1, y) - height(x - 1, y)) / 2;
      const gy = (height(x, y + 1) - height(x, y - 1)) / 2;
      const n = Math.hypot(gx, gy, 1);
      const nx = -gx / n;
      const ny = -gy / n;
      const nz = 1 / n;
      const gl = sprite.gloss[p] ?? 0;
      const L = [0, 0, 0];
      const over = [0, 0, 0];
      if (lit) {
        const all = 0.6 + 0.4 * nz;
        for (let c = 0; c < 3; c++) L[c] = round[c]! * all;
        for (const d of direct) {
          const dot = nx * d.lx + ny * d.ly + nz * d.lz;
          const on = (DIRECT * Math.max(0, dot + d.wrap)) / (1 + d.wrap);
          // Shine, as the ground's: a broad gleam when damp, small and hard when wet.
          let shine = 0;
          if (gl > 0) {
            const hm = Math.hypot(d.lx, d.ly, d.lz + 1) || 1;
            const nh = Math.max(0, (nx * d.lx + ny * d.ly + nz * (d.lz + 1)) / hm);
            shine = gl * gl * nh ** (6 + 64 * gl) * 0.6;
          }
          for (let c = 0; c < 3; c++) {
            L[c] = L[c]! + d.rgb[c]! * on;
            over[c] = over[c]! + d.rgb[c]! * shine;
          }
        }
        // Metal takes the light's brightness (its luminance) and sheds as much of its tint as it is marked.
        const m = metal ? metal[p]! : 0;
        if (m > 0) {
          const lum = 0.2126 * L[0]! + 0.7152 * L[1]! + 0.0722 * L[2]!;
          for (let c = 0; c < 3; c++) L[c] = L[c]! + (lum - L[c]!) * m;
        }
        for (let c = 0; c < 3; c++) L[c] = Math.max(L[c]!, least[c]!);
      }
      for (let c = 0; c < 3; c++) {
        const albedo = (sprite.rgba[p * 4 + c]! / 255) ** 2.2;
        out[p * 4 + c] = toScreen(albedo * (shines ? Math.max(L[c]!, glint) : L[c]!) + over[c]!);
      }
    }
  }
  return out;
}
