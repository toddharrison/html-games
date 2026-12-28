import type { BiomeId } from '../../../content/biomes';
import { Rng } from '../../../sim/rng';
import { lookPalette, type Look, type Pal } from '../../looks';
import { PAL } from '../../palette';
import { CUT_WRECKS, cutFrame, type CutEdge, type CutKind } from '../../views/cuttingPieces';
import { frameName, TILE } from '../../views/tileFrames';
import type { LitFamily } from '../family';
import { HEIGHTS } from '../heights';
import { paint, type LitPainter, type LitPicture } from '../picture';
import { deck, wrecksFor } from './roads';

/**
 * A city's rail cutting as lit pictures (SPEC §4.6 "Bridges that fall in a city", part 2, §11.5), in
 * every biome and look, on a look's sheet of its own (`cuttingSheet`; no old picture stands behind
 * any of them, and render/oldPictures/ takes nothing new): the floor of each kind of column (a
 * shoulder's packed earth and cinders, a track's ballast, sleepers, and rails, the gravel between two
 * tracks); an outer column's floor with its wall along its outer side, and beside the level
 * crossing's ramp along that side too; a girder or light road bridge's deck ending over an outer
 * column; and a fallen span's wreck there, kept off the wall. Which tile lays which is
 * render/views/cuttingPieces.ts `cutLay`.
 *
 * **Depth is the painted ground's**: under the cutting, its bridges, and its crossing's middle it lies
 * at 0, the lowest there is, so the floor is as far below the street as the street stands over still
 * water (`HEIGHTS.cutting.street`, 1.6). **The wall** is seen from above as a bank or a trench's face
 * is: a concrete coping, a low parapet over the street, then a battered face of dressed stone a few
 * pixels wide coming down to the floor, so a sun up the screen lights the near wall's face and leaves
 * the far one's dark, and the far wall's shadow lies along the floor. Colour and height only: no lit
 * edge, dark rim, or shade is painted. **A deck's end** is the river's deck, pixel for pixel in colour,
 * brought down at its outer edge to the street's height at the coping (a short hump, as a road bridge
 * over a railway has), solid over the wall, open under it past the wall, over the floor.
 */

const K = HEIGHTS.cutting;
const D = HEIGHTS.bridgeDeck;
const T = TILE;

/** A wall's coping and battered face across, in pixels: on a shoulder; on a track at the band's edge (a cutting at a district's end), narrower, clear of the rail. */
const WALL: Record<'shoulder' | 'track', { coping: number; batter: number }> = { shoulder: { coping: 2, batter: 4 }, track: { coping: 1, batter: 2 } };
/** Over how many pixels in from the coping a deck's end rises from the street to its height over the floor. */
const RISE = 8;
/** How far a deck's end is solid over the wall, in pixels from its outer edge. */
const ABUTMENT = WALL.shoulder.coping + WALL.shoulder.batter;

const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
/** How far pixel (x, y) is in from a column's outer edge (pixels to its middle). */
const inFrom = (edge: CutEdge, y: number) => (edge === 'lo' ? T - 1 - y : y) + 0.5;

/** A biome and look's sheet of a cutting's pictures (`cutPieces`; the light pilot puts them on a texture of this key). */
export const cuttingSheet = (sheet: string): string => `lit_cutting_${sheet}`;

const KINDS: readonly CutKind[] = ['shoulder', 'track', 'gravel'];

/** A column's floor with nothing on it: the track at the city line's heights and in its manner (render/lit/terrain/hazards.ts `rails` across the field), with soil washed in. */
function floor(p: LitPainter, kind: CutKind, v: number, pal: Pal): void {
  const rng = new Rng(8200 + KINDS.indexOf(kind) * 10 + v);
  if (kind === 'shoulder') {
    // Packed earth and cinders, and the ground's own colour (grass, snow, sand, ash) come in here and there.
    p.rect(0, 0, T, T, pal.dirt, K.floor);
    p.speckle(rng, 0, 0, T, T, 34, pal.gravel);
    p.speckle(rng, 0, 0, T, T, 16, pal.dirtDark);
    for (let i = 0; i < 7; i++) p.px(rng.int(0, T - 1), rng.int(0, T - 1), pal.grass, K.weed);
    return;
  }
  p.rect(0, 0, T, T, pal.gravel, K.floor);
  p.speckle(rng, 0, 0, T, T, kind === 'track' ? 14 : 22, pal.stoneDark);
  if (kind === 'gravel') p.speckle(rng, 0, 0, T, T, 11, pal.stone);
  p.speckle(rng, 0, 0, T, T, 8, pal.dirt);
  if (kind === 'track') {
    for (let x = 1; x < T; x += 4) p.rect(x, 2, 2, 12, PAL.sleeper, K.sleeper);
    for (const y of [4, 11]) p.rect(0, y, T, 1, PAL.railSteel, K.rail);
  }
}

/** What of a wall a pixel `d` in from its line is, retaining ground at `retain` and its coping at `top`: the coping, its battered face, or nothing. */
function wallAt(d: number, retain: number, top: number, w: { coping: number; batter: number }): { face: boolean; z: number } | null {
  if (d < w.coping) return { face: false, z: top };
  if (d < w.coping + w.batter) return { face: true, z: K.floor + ((retain - K.floor) * (w.coping + w.batter - d)) / w.batter };
  return null;
}

/** The street's road surface down a ramp of the crossing, `d` pixels in from the cutting's outer edge: the street's at the edge, the floor's at the inner, with no step (the painted ground's ramp under its road, render/views/ground.ts). */
const rampAt = (d: number) => (K.street - HEIGHTS.road.surface) * (1 - smooth(d / T)) + HEIGHTS.road.surface;

/** How often an upright joint comes along a course of the wall's face, in pixels (a tile holds two), and how far one course's are set along from the next's. */
const STONE = 8;
const STAGGER = STONE / 2;

/**
 * What a pixel of a wall's battered face is, `k` pixels down it from the coping (0 the face's top)
 * and `along` it, on a face `batter` pixels across: dressed stone in courses running along the wall,
 * each a flat stone tone, a dark joint between two courses and upright joints set half a stone
 * along from one course to the next; at the foot, a few pixels of grime (`grimy`).
 */
export function faceAt(k: number, along: number, batter: number, grimy: boolean, pal: Pal): string {
  // A face of four: a course of one, the joint, a course of two; a narrow face of two is one course.
  const course = batter >= 4 ? (k === 0 ? 0 : k === 1 ? -1 : 1) : 0;
  if (course < 0) return pal.stoneDark;
  if (k === batter - 1 && grimy) return pal.dirt;
  return (along + course * STAGGER) % STONE === STONE - 2 ? pal.stoneDark : pal.stone;
}

/** An outer column's floor with its wall (`cutFrame.wall`). */
function walled(kind: 'shoulder' | 'track', edge: CutEdge, abut: boolean, sides: number, v: number, pal: Pal): LitPicture {
  const w = WALL[kind];
  const rng = new Rng(8300 + (kind === 'track' ? 100 : 0) + (edge === 'hi' ? 10 : 0) + v);
  const lift = abut ? 0 : K.parapet;
  return paint(T, T, (p) => {
    floor(p, kind, v, pal);
    for (let y = 0; y < T; y++) {
      for (let x = 0; x < T; x++) {
        const grimy = rng.next() < 0.2;
        const d = inFrom(edge, y);
        let best = wallAt(d, K.street, K.street + lift, w);
        // Along a pixel of it (the wall's own run, for its joints), and how far in from the wall's line it is.
        let along = x;
        let depth = d;
        for (const bit of [1, 2] as const) {
          if (!(sides & bit)) continue;
          const e = (bit === 1 ? x : T - 1 - x) + 0.5;
          const side = wallAt(e, rampAt(d), rampAt(d) + lift, w);
          if (side && (!best || side.z > best.z)) [best, along, depth] = [side, y, e];
        }
        if (!best) continue;
        // The coping: a row of cap stones in the pale concrete, a joint between two caps (one unbroken line along the wall).
        if (!best.face) p.px(x, y, along % 4 === 3 ? pal.concrete : pal.concreteHi, best.z);
        else p.px(x, y, faceAt(Math.floor(depth) - w.coping, along, w.batter, grimy, pal), best.z);
      }
    }
  });
}

/** A deck's end over an outer column (`cutFrame.end`): the river's deck (`frameName.bridge`), brought down to the street at its outer edge, solid over the wall. */
function end(edge: CutEdge, light: boolean, edges: number, damaged: boolean, pal: Pal): LitPicture {
  // The river's deck, from the same seed as the roads' sheet draws it.
  const src = deck(light, damaged, edges, false, pal, new Rng(6900 + (light ? 1 : 0)));
  const top = light ? D.light.top : D.girder.top;
  const height = new Float32Array(src.height);
  const under = new Float32Array(src.under!);
  for (let y = 0; y < T; y++) {
    const d = inFrom(edge, y);
    const low = (top - K.street) * (1 - smooth(d / RISE));
    for (let x = 0; x < T; x++) {
      const i = y * T + x;
      if (src.rgba[i * 4 + 3] === 0) continue;
      height[i] = src.height[i]! - low;
      under[i] = d < ABUTMENT ? 0 : Math.max(0, under[i]! - low);
    }
  }
  return { w: T, h: T, rgba: src.rgba, height, under };
}

/** A fallen span's wreck on an outer column (`cutFrame.wreck`): the wreck on dry ground, with nothing of it over the wall. */
function keptOff(kind: 'shoulder' | 'track', edge: CutEdge, src: LitPicture): LitPicture {
  const wall = WALL[kind].coping + WALL[kind].batter;
  const rgba = new Uint8ClampedArray(src.rgba);
  const height = new Float32Array(src.height);
  for (let y = 0; y < T; y++) {
    if (inFrom(edge, y) >= wall) continue;
    rgba.fill(0, y * T * 4, (y + 1) * T * 4);
    height.fill(0, y * T, (y + 1) * T);
  }
  return { w: T, h: T, rgba, height };
}

const made = new Map<string, ReadonlyMap<string, LitPicture>>();

/** A biome and look's pictures of a cutting (`cuttingSheet`), by their frames (`cutFrame`): made the first time they are asked for, and kept. */
export function cutPieces(biome: BiomeId, look: Look): ReadonlyMap<string, LitPicture> {
  const id = `${biome}_${look.id}`;
  const had = made.get(id);
  if (had) return had;
  const pal = lookPalette(biome, look);
  const wrecks = wrecksFor(biome, look);
  const frames = new Map<string, LitPicture>();
  for (const kind of KINDS) for (const v of [0, 1]) frames.set(cutFrame.floor(kind, v), paint(T, T, (p) => floor(p, kind, v, pal)));
  for (const kind of ['shoulder', 'track'] as const) {
    for (const edge of ['lo', 'hi'] as const) {
      for (const abut of [false, true]) for (let sides = 0; sides < 4; sides++) for (const v of [0, 1]) frames.set(cutFrame.wall(kind, edge, abut, sides, v), walled(kind, edge, abut, sides, v, pal));
    }
  }
  for (const edge of ['lo', 'hi'] as const) {
    for (const light of [false, true]) for (let edges = 0; edges < 4; edges++) for (const d of [false, true]) frames.set(cutFrame.end(edge, frameName.bridge(light, edges, d)), end(edge, light, edges, d, pal));
  }
  for (const kind of ['shoulder', 'track'] as const) {
    for (const edge of ['lo', 'hi'] as const) {
      for (const w of CUT_WRECKS) for (let v = 0; v < 4; v++) frames.set(cutFrame.wreck(kind, edge, frameName.dryWreck(w, v)), keptOff(kind, edge, wrecks.get(frameName.dryWreck(w, v))!));
    }
  }
  made.set(id, frames);
  return frames;
}

export const FAMILY: LitFamily = {
  id: 'cutting',
  title: 'Rail cuttings',
  // Every piece is a tile that joins its neighbours.
  own: (biome, look) => [{ key: cuttingSheet(`${biome}_${look.id}`), frames: cutPieces(biome, look), edges: 'repeat' }],
  pending: [],
  exempt: {},
};
