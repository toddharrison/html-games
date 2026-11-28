// The generated valley (SPEC 6.1). A World is rebuilt from the seed and never saved, so it may use typed
// arrays; it is not part of GameState. What changes during play (the rockslide, a felled tree) will be
// kept in GameState as differences from it.

import { BASE_STEP_TICKS, CLIMB_PER_TICK, FORD_STEP_TICKS, LOG_STEP_TICKS, MAP_SIZE, MAX_CLIMB_TICKS, SCRAMBLE_MAX, SCRAMBLE_TICKS } from '../content/balance.ts';
import { F, FEATURES, FLAG, T, TERRAIN } from '../content/terrain.ts';

export interface Point {
  x: number;
  y: number;
}

export type PatchRole = 'safe' | 'lookalike' | 'berries' | 'plant' | 'herb';

/** A patch of one plant or herb. `thing` indexes PLANTS (or REMEDIES for herbs). */
export interface Patch {
  role: PatchRole;
  thing: number;
  center: Point;
  tiles: Point[];
}

export interface Territory {
  animal: 'bear' | 'elk' | 'cougar' | 'marmot';
  x: number;
  y: number;
  r: number;
}

export interface Bridge {
  x: number;
  y: number;
  dx: number;
  dy: number;
  len: number;
}

export interface Landmark {
  kind: 'waterfall' | 'snag' | 'bones' | 'avalanche' | 'tarn' | 'arch' | 'beaver-dam' | 'carcass';
  x: number;
  y: number;
}

export interface World {
  /** The seed asked for. */
  seed: string;
  /** The seed that generated a valid valley: `seed`, or `seed~N` after N failed tries (SPEC 6.3 step 8). */
  genSeed: string;
  attempts: number;
  /** Why each earlier try failed. */
  failures: string[];
  size: number;
  /** Elevation, 0–255 across the valley. */
  elev: Uint8Array;
  band: Uint8Array;
  terrain: Uint8Array;
  feature: Uint8Array;
  /** Which plant, herb, or stone a feature is. */
  data: Uint8Array;
  water: Uint8Array;
  flags: Uint8Array;
  start: Point;
  crash: Point;
  overhang: { rock: Point; shelter: Point };
  sparkOutcrop: Point;
  decoyOutcrop: Point;
  outcrops: { stone: number; at: Point }[];
  mouth: Point;
  streams: { a: Point[]; b: Point[] };
  wreck: Point;
  slideGap: Point[];
  slidePath: Point[];
  knoll: Point;
  /** Every viewpoint; the signal knoll is first, and the one that shows the wreckage second. */
  viewpoints: Point[];
  patches: Patch[];
  territories: Territory[];
  midden: Point;
  /** Where each water source's cause would be (lake, near stream, far stream); only the foul one has it. */
  waterCauseSites: Point[];
  landmarks: Landmark[];
  /** What lies loose on each tile (content/loose.ts, SPEC 6.7). */
  loose: Uint8Array;
  /** Whose game trail each tile is (TRAIL_BY: 0 none, 1 elk, 2 bear, 3 cougar), from worldgen layTrails. */
  trails: Uint8Array;
  /**
   * Each game trail's route as its bend points (tile indices), in order: the straight runs it was laid
   * along. For drawing it as one line; which tiles show a worn path is `FLAG.trail`.
   */
  trailLines: number[][];
  /** Fallen trees across the streams: the first stream tile, the way across (4-way), and how many stream tiles (worldgen bridges.ts). */
  bridges: Bridge[];
  /** Years since the forest on each tile last burned (255: older than that; 0: no forest), from its fire history (SPEC 6.3). */
  age: Uint8Array;
}

export const SIZE = MAP_SIZE;

export function idx(x: number, y: number): number {
  return y * SIZE + x;
}

export function inBounds(x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < SIZE && y < SIZE;
}

/** Can the survivor stand on tile `i`? (The rockslide's gap opens in M5; until then it is cliff.) */
export function passableAt(w: World, i: number): boolean {
  return TERRAIN[w.terrain[i]!]!.passable && !FEATURES[w.feature[i]!]!.blocks;
}

export function passable(w: World, x: number, y: number): boolean {
  return inBounds(x, y) && passableAt(w, idx(x, y));
}

/** A fixed hash of a tile and a salt, 0–1: integer arithmetic only, the same on every machine. */
function tileHash(x: number, y: number, s: number): number {
  let h = (x * 374761393 + y * 668265263 + s * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * How big the rock on a tile is, 0–3: a boulder mostly small (bigger where rock crowds round it), an
 * outcrop a crag of 2 or 3. The renderer draws them this size, and the survivor can scramble over a
 * boulder of `SCRAMBLE_MAX` or less (2026-11-28). -1 where there's no boulder or outcrop.
 */
export function rockSize(w: World, x: number, y: number): number {
  const i = idx(x, y);
  const f = w.feature[i];
  if (f !== F.boulder && f !== F.outcrop) return -1;
  let near = 0;
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (!inBounds(nx, ny)) continue;
      const n2 = idx(nx, ny);
      const nf = w.feature[n2];
      if (nf === F.boulder || nf === F.outcrop || nf === F.overhang || w.terrain[n2] === T.cliff) near++;
    }
  const r = tileHash(x, y, 74);
  let size = f === F.boulder ? (r < 0.4 ? 0 : r < 0.75 ? 1 : r < 0.93 ? 2 : 3) : near >= 3 ? 3 : 2;
  if (f === F.boulder && near >= 3 && size < 3) size++;
  return Math.max(0, Math.min(3, size));
}

/** A small boulder on open ground: the survivor can scramble over it, slowly (animals go round). */
export function scrambleAt(w: World, x: number, y: number): boolean {
  if (!inBounds(x, y)) return false;
  const i = idx(x, y);
  return w.feature[i] === F.boulder && TERRAIN[w.terrain[i]!]!.passable && rockSize(w, x, y) <= SCRAMBLE_MAX;
}

/** Ticks a step from one tile to a neighbour takes (SPEC 5.2): ground, feature, and climb. */
export function stepTicks(w: World, from: number, to: number): number {
  let ticks = TERRAIN[w.terrain[to]!]!.stepTicks + FEATURES[w.feature[to]!]!.extraTicks;
  // Scrambling over a small boulder (only the survivor goes there: `canEnter`).
  if (w.feature[to] === F.boulder) ticks += SCRAMBLE_TICKS;
  if (w.flags[to]! & FLAG.trail) ticks = Math.min(ticks, BASE_STEP_TICKS);
  // A fallen tree across a stream: careful steps, but no wading.
  if (w.flags[to]! & FLAG.bridge) ticks = LOG_STEP_TICKS;
  // Gravel shallows: ankle-deep over firm gravel, quicker than wading.
  else if (w.flags[to]! & FLAG.ford) ticks = Math.min(ticks, FORD_STEP_TICKS);
  const climb = w.elev[to]! - w.elev[from]!;
  if (climb > 0) ticks += Math.min(MAX_CLIMB_TICKS, Math.floor(climb / CLIMB_PER_TICK));
  return Math.max(BASE_STEP_TICKS, ticks);
}
