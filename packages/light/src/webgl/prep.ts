// What the light layer uploads a frame, worked out on the CPU from the same grid and the sim's field: for each tile,
// the light that isn't traced (each light's bounce in its colour, and soft glows), the least a tile the sim calls lit
// is drawn with, and whether the sim says it is lit and in sight. No WebGL here, so it is tested in Node.

import { addDirect, bounceOf, type Bounce, BOUNCE, type Beam, type LightField } from '../field.ts';
import type { LightGrid } from '../grid.ts';
import type { Relief } from './relief.ts';

/** A light as the layer draws it. */
export interface LayerLight {
  /** Where the flame is, in tiles; a tile's centre is (x + 0.5, y + 0.5). May be between centres as it moves. */
  x: number;
  y: number;
  /** Its height over the floor, in tiles (default 0.9): low, it rakes the ground and throws long shadows. */
  z?: number;
  /** The flame's own radius in tiles (default 0.1): the wider, the softer its shadows. */
  size?: number;
  /** Linear colour, 0 to 1 each. */
  color: readonly [number, number, number];
  /** In the game's units, as for the sim's field. */
  power: number;
  /** In tiles, as for the sim's field. */
  radius: number;
  /** This frame's flicker, multiplied in (1 is steady). */
  flicker?: number;
  beam?: Beam;
  /** A beam cut hard at its edge, as by a shutter's slit (default: soft at its rim, as a lens's). */
  sharp?: boolean;
  /** How strong the glow round the flame itself is (default 1; 0 for light with no flame to see). */
  halo?: number;
  /** A faint glow spread over tiles, lit from the field alone: no shadow pass, so there may be many. */
  soft?: boolean;
}

/** The tile a light stands on, as the sim would count it. */
export function tileOf(l: LayerLight): [number, number] {
  return [Math.floor(l.x), Math.floor(l.y)];
}

/** One light's tiles: which (in order), and its direct and bounced light on each, in the game's units. */
export interface Share {
  tiles: Int32Array;
  direct: Int32Array;
  bounce: Int32Array;
}

/** Each light's share kept between frames: it changes only as the light moves to another tile. One for each grid. */
export type ShareCache = Map<string, Share>;

/** A light's share, from the cache if it has it. */
export function shareOf(g: LightGrid, l: LayerLight, b: Bounce, cache: ShareCache | undefined): Share {
  const [x, y] = tileOf(l);
  const m = l.beam;
  const key = `${x},${y},${l.power},${l.radius},${b.keep},${b.steps},${m ? `${m.dx},${m.dy},${m.num},${m.den}` : ''}`;
  const had = cache?.get(key);
  if (had) return had;
  const n = g.w * g.h;
  const direct = new Int32Array(n);
  addDirect(g, m ? { x, y, power: l.power, radius: l.radius, beam: m } : { x, y, power: l.power, radius: l.radius }, direct);
  const bounce = bounceOf(g, direct, b);
  const tiles: number[] = [];
  for (let i = 0; i < n; i++) if (direct[i]! > 0 || bounce[i]! > 0) tiles.push(i);
  const share = { tiles: Int32Array.from(tiles), direct: Int32Array.from(tiles, (i) => direct[i]!), bounce: Int32Array.from(tiles, (i) => bounce[i]!) };
  if (cache) {
    // A beam that swings makes a new one every turn of the wrist.
    if (cache.size > 400) cache.clear();
    cache.set(key, share);
  }
  return share;
}

export interface TileLightOptions {
  see: number;
  exposure: number;
  /** The share of the sim's own brightness a lit tile never falls under. */
  floor: number;
  /** The colour of that least light, mixed half and half with the light's own: what the eye makes of near-dark. */
  shade: readonly [number, number, number];
  /** Per tile, non-zero where the viewer can see it; without it, everything lit is in sight. */
  sight?: ArrayLike<number> | null;
  bounce?: Bounce;
  cache?: ShareCache;
}

/** The layer's defaults for `floor` and `shade`. */
export const FLOOR = 0.3;
export const SHADE = [0.5, 0.56, 0.7] as const;

/** The least a lit tile is drawn with however dim it is: dark, but not black. */
export const LEAST = 0.02;

/** Floats a tile in `tileLight`'s arrays. */
export const TILE_FLOATS = 8;

/**
 * Eight floats a tile. 0–2: the untraced light's colour. 3: 1 where the sim's total is at least `see` and the tile is
 * in sight, else 0; the layer multiplies by it, so what the sim calls dark is never drawn lit. 4–6: the least light a
 * lit tile is drawn with, so what it calls lit is never drawn dark. 7: 1 where the tile is in sight, lit or not (for
 * what glows of itself).
 */
export function tileLight(g: LightGrid, field: LightField, lights: readonly LayerLight[], o: TileLightOptions): Float32Array {
  const n = g.w * g.h;
  const out = new Float32Array(n * TILE_FLOATS);
  const left = Float32Array.from(field.total);
  for (const l of lights) {
    if (l.power <= 0 || l.radius <= 0) continue;
    const s = shareOf(g, l, o.bounce ?? BOUNCE, o.cache);
    const k = (l.flicker ?? 1) / o.exposure;
    for (let t = 0; t < s.tiles.length; t++) {
      const i = s.tiles[t]!;
      const d = s.direct[t]!;
      const b = s.bounce[t]!;
      left[i] = left[i]! - d - b;
      const j = i * TILE_FLOATS;
      const open = (l.soft ? d + b : b) * k;
      const least = (l.soft ? 0 : d) * (o.floor / o.exposure);
      for (let c = 0; c < 3; c++) {
        out[j + c] = out[j + c]! + open * l.color[c]!;
        out[j + 4 + c] = out[j + 4 + c]! + least * 0.5 * (l.color[c]! + o.shade[c]!);
      }
    }
  }
  for (let i = 0; i < n; i++) {
    const j = i * TILE_FLOATS;
    const t = field.total[i]!;
    const seen = !o.sight || (o.sight[i] ?? 0) !== 0;
    // What the sim counts and the page didn't list as a light.
    const rest = (Math.max(0, left[i]!) * o.floor) / o.exposure;
    const lit = seen && t > 0 && t >= o.see;
    for (let c = 0; c < 3; c++) {
      const v = out[j + 4 + c]! + rest * o.shade[c]!;
      out[j + 4 + c] = lit ? Math.max(v, LEAST * o.shade[c]!) : v;
    }
    out[j + 3] = lit ? 1 : 0;
    out[j + 7] = seen ? 1 : 0;
  }
  return out;
}

/**
 * Per tile, 0–255: how near standing water it is (a relief's gloss over 0.9), fading over two tiles. Light off the
 * water plays on what is there.
 */
export function nearWater(w: number, h: number, r: Relief | null): Uint8Array {
  const out = new Uint8Array(w * h);
  if (!r) return out;
  const has = new Float32Array(w * h);
  const p = r.ppt;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let n = 0;
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) if (r.data[(Math.floor((y + (j + 0.5) / 4) * p) * r.w + Math.floor((x + (i + 0.5) / 4) * p)) * 4 + 3]! > 229) n++;
      has[y * w + x] = n / 16;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let best = 0;
      for (let j = -2; j <= 2; j++) {
        for (let i = -2; i <= 2; i++) {
          const nx = x + i;
          const ny = y + j;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          best = Math.max(best, has[ny * w + nx]! * Math.max(0, 1 - Math.sqrt(i * i + j * j) / 2.6));
        }
      }
      out[y * w + x] = Math.round(best * 255);
    }
  }
  return out;
}
