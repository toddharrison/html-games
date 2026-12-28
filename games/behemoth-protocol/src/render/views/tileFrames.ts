import type { BiomeId } from '../../content/biomes';
import { HALL_STYLES, ROAD_STYLES, SPARSE_TREES, STRUCTURES, structuresOf, TREE_IDS, type RoadStyle, type StructureId, type TileArt, type TreeId } from '../../content/structures';
import { isWet, MATERIALS, type MaterialId } from '../../content/terrain';
import { TERRAIN_GEN } from '../../content/tuning';
import { hashSeed } from '../../sim/rng';
import { BEND, LINK, type Tile } from '../../sim/terrain';
import { cornersOf, SOFT_FRAMES, softFrame } from './softEdges';

/**
 * Terrain frame names (Phaser-free, so tests can check them): which frame of a biome's tile and
 * overlay sheets (render/oldPictures/tileArt.ts) draws a tile in its current state, and every name each sheet
 * has. The sheets are built from the same name builders.
 */

export const TILE = TERRAIN_GEN.tileSize;

/** Trees run over (`forest_flattened…`, render/oldPictures/tileArt.ts `fallenTrees`): four ways they lie, so a crushed wood doesn't repeat. */
function flattenedWood(t: Tile): TileFrame {
  const v = t.variant & 3;
  return v === 0 ? 'forest_flattened' : (`forest_flattened${v}` as TileFrame);
}

export const TILE_FRAMES = [
  // Open ground is painted under the tiles (render/views/ground.ts), dunes and snowdrifts with it; their tile is see-through.
  'clear',
  'road0',
  'road1',
  'forest_floor',
  'forest_floor_burnt',
  'forest_floor_burnt1',
  'forest_destroyed',
  'forest_destroyed1',
  'forest_flattened',
  'forest_flattened1',
  'forest_flattened2',
  'forest_flattened3',
  'building_intact0',
  'building_intact1',
  'building_damaged0',
  'building_damaged1',
  'building_destroyed',
  'building_flattened',
  'rock_base',
  'rock_rubble',
  'water0',
  'water1',
  'shallows0',
  'shallows1',
  'tankTrap_intact',
  'tankTrap_damaged',
  'tankTrap_down',
  'wall_intact',
  'wall_damaged',
  'bunker_intact',
  'bunker_damaged',
  'bunker_destroyed',
  'bunker_flattened',
  'wall_destroyed',
  'wall_flattened',
  'mine',
  'hedge_floor',
  'lawn',
  'farm0',
  'farm1',
  'farm_flattened',
  'ice0',
  'ice1',
  'thinIce_intact',
  'thinIce_damaged',
  'factory_intact0',
  'factory_intact1',
  'factory_damaged',
  'factory_destroyed',
  'tank_pad',
  'rail',
  'rail_torn',
  'rail_across',
  'rail_across_torn',
  'track',
  'ballast',
  'tunnel_in',
  'tunnel_out',
  'tunnel_cap',
  'wadi0',
  'wadi1',
  'derrick_pad',
  'wreck_intact0',
  'wreck_intact1',
  'wreck_damaged',
  'wreck_destroyed',
  'wreck_flattened',
  'sunk_girder0',
  'sunk_girder1',
  'sunk_girder2',
  'sunk_girder3',
  'sunk_plank0',
  'sunk_plank1',
  'sunk_plank2',
  'sunk_plank3',
  'glass0',
  'glass1',
] as const;

export type TileFrame = (typeof TILE_FRAMES)[number];

function hallFrame(a: Extract<TileArt, { kind: 'hall' }>, damaged: boolean): string {
  const x = a.dr === 0 ? 0 : a.dr === a.rows - 1 ? 2 : 1;
  const y = a.dc === a.cols - 1 ? 0 : a.dc === 0 ? 2 : 1;
  return frameName.hall(a.style, x, y, damaged);
}

function roadFrame(t: Tile): string {
  if (t.links === undefined) return `road${t.variant & 1}`;
  const style = t.art?.kind === 'road' ? t.art.style : 'street';
  return frameName.road(style, t.links, t.variant & 1);
}

/** Where a tile is, for tiles drawn by what's round them (craters, bridge edges): its place, the terrain's seed, and a way to look at other tiles. */
export interface Around {
  seed: number;
  col: number;
  row: number;
  /** Undefined off the field or where nothing is generated yet. */
  tile(col: number, row: number): Tile | undefined;
}

/** Crater sizes, in tiles across: a shell hole, and two sizes of big round crater. */
export const CRATER_SIZES = [1, 2, 3] as const;
/** Variants drawn of each size. */
export const CRATER_VARIANTS = { 1: 4, 2: 2, 3: 2 } as const;
/** Share of the 3×3 and 2×2 blocks of cratered ground that are drawn as one crater (the rest break into smaller ones). */
const CRATER_ODDS = { 3: 0.7, 2: 0.85 } as const;

/** Whether every tile of the `size`×`size` block at (c0, r0) is crater. */
function allCrater(a: Around, c0: number, r0: number, size: number): boolean {
  for (let c = c0; c < c0 + size; c++) for (let r = r0; r < r0 + size; r++) if (a.tile(c, r)?.mat !== 'crater') return false;
  return true;
}

/** The corner of the 3×3 crater a tile is part of, or null. Blocks sit on a grid of threes, shifted by the seed. */
function bigCrater(a: Around, col: number, row: number): [number, number] | null {
  const ox = hashSeed(a.seed, 0xc3a1) % 3;
  const oy = hashSeed(a.seed, 0xc3a2) % 3;
  const c0 = Math.floor((col + ox) / 3) * 3 - ox;
  const r0 = Math.floor((row + oy) / 3) * 3 - oy;
  if (hashSeed(a.seed, c0, r0, 0xc3a3) / 0x100000000 >= CRATER_ODDS[3]) return null;
  return allCrater(a, c0, r0, 3) ? [c0, r0] : null;
}

/**
 * The corner of the 2×2 crater a tile is part of, or null. Blocks sit on a grid of twos; `shift`
 * (0 or 1) picks which of two grids, a tile apart each way. A block on the second grid gives way to
 * any on the first; either gives way to a big crater.
 */
function midCrater(a: Around, col: number, row: number, shift: 0 | 1): [number, number] | null {
  const c0 = Math.floor((col + shift) / 2) * 2 - shift;
  const r0 = Math.floor((row + shift) / 2) * 2 - shift;
  if (hashSeed(a.seed, c0, r0, 0xc2a1 + shift) / 0x100000000 >= CRATER_ODDS[2] || !allCrater(a, c0, r0, 2)) return null;
  for (let c = c0; c < c0 + 2; c++) {
    for (let r = r0; r < r0 + 2; r++) if (bigCrater(a, c, r) || (shift === 1 && midCrater(a, c, r, 0))) return null;
  }
  return [c0, r0];
}

/**
 * Which crater a crater tile is drawn as part of (SPEC §4.5): cratered ground is packed with round
 * craters of three sizes. Where a 3×3 block of it lines up (and the seed's roll allows) it's one big
 * crater; failing that a 2×2 block is a middling one; what's left are single shell holes. So a
 * field of craters, or the ground under a big blast, is a mix of big and small ones. Returns the
 * size, which piece of it this tile is (`dc` ahead, `dr` to the right of its corner), and a variant.
 */
export function craterPiece(a: Around, variant: number): { size: 1 | 2 | 3; dc: number; dr: number; v: number } {
  const big = bigCrater(a, a.col, a.row);
  if (big) return { size: 3, dc: a.col - big[0], dr: a.row - big[1], v: hashSeed(a.seed, big[0], big[1]) % CRATER_VARIANTS[3] };
  const mid = midCrater(a, a.col, a.row, 0) ?? midCrater(a, a.col, a.row, 1);
  if (mid) return { size: 2, dc: a.col - mid[0], dr: a.row - mid[1], v: hashSeed(a.seed, mid[0], mid[1]) % CRATER_VARIANTS[2] };
  return { size: 1, dc: 0, dr: 0, v: variant % CRATER_VARIANTS[1] };
}

/**
 * Variants drawn of each piece of a trench (SPEC §4.5 "Trenches"): its zigzag one way or the other
 * (`v & 1`), and on top of that from 2 a duckboard along its floor (2) or sandbags on its bank (3).
 */
export const TRENCH_VARIANTS = 4;

/** Which sides of a trench tile run on into more trench (`LINK` bits: 1 ahead, 2 right, 4 behind, 8 left), from the tiles round it. */
export function trenchLinks(a: Around): number {
  const dug = (c: number, r: number) => a.tile(c, r)?.mat === 'trench';
  return (dug(a.col + 1, a.row) ? LINK.fwd : 0) | (dug(a.col, a.row + 1) ? LINK.right : 0) | (dug(a.col - 1, a.row) ? LINK.back : 0) | (dug(a.col, a.row - 1) ? LINK.left : 0);
}

/** Half the width of a trench's ditch, in pixels, from its centreline to the top of its wall. */
const DITCH = 3.5;

/**
 * Where pixel (x, y) of a trench's tile lies (screen pixels, ahead up): how far it is from the
 * ditch's centreline (`d`; under `DITCH`, in the ditch), and which side of it, from -1 (straight
 * ahead of it, up the screen) to 1 (straight behind it: the side the hull comes from, where the spoil
 * was thrown up into a bank). The centreline runs from the tile's middle out to the middle of each
 * side it links through (`trenchLinks`), a stretch across the field zigzagging a pixel and a half
 * one way or the other by the variant, so pieces meet at their sides' middles whatever their
 * variants; an end stops round at the middle, and a tile with no trench beside it is a short ditch
 * across.
 */
function trenchPixel(links: number, v: number, x: number, y: number): { d: number; side: number } {
  const c = TILE / 2;
  const z = v & 1 ? 1.5 : -1.5;
  const line: [number, number][][] = [];
  if (links & LINK.left) line.push([[c, c], [c / 2, c + z], [0, c]]);
  if (links & LINK.right) line.push([[c, c], [c + c / 2, c - z], [TILE, c]]);
  if (links & LINK.fwd) line.push([[c, c], [c, 0]]);
  if (links & LINK.back) line.push([[c, c], [c, TILE]]);
  if (!links) line.push([[3, c], [c, c + z], [TILE - 3, c]]);
  const [px, py] = [x + 0.5, y + 0.5];
  let best = { d: Infinity, side: 0 };
  for (const run of line) {
    for (let i = 1; i < run.length; i++) {
      const [[ax, ay], [bx, by]] = [run[i - 1]!, run[i]!];
      const [dx, dy] = [bx - ax, by - ay];
      const s = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
      const [qx, qy] = [ax + s * dx, ay + s * dy];
      const d = Math.hypot(px - qx, py - qy);
      if (d < best.d) best = { d, side: d > 0 ? (py - qy) / d : 0 };
    }
  }
  return best;
}

/**
 * A part of a trench's picture: the ditch's `floor`, its far wall in its own `shade`, the bank's
 * inner `face` up from the floor, its `crest`, its outer `slope` down to the ground, the low `lip`
 * of the parados along the far side and the ditch's ends, and a `fleck` of thrown earth on the ground
 * round it; on some pieces a duckboard's `board` and the `gap` between its slats, and a sandbag's
 * `bag` and the `seam` between two.
 */
export type TrenchPart = 'floor' | 'shade' | 'face' | 'crest' | 'slope' | 'lip' | 'fleck' | 'board' | 'gap' | 'bag' | 'seam';

const ease = (t: number) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

/**
 * What pixel (x, y) of a trench piece (`frameName.trench`) is, or null where the ground shows
 * through, and how far up it stands (`up`, 0 at the ground's own level to 1 at the crest) of the
 * bank (`bank`) or of the parados. `roll` is the pixel's own roll (0 to 1) for a ragged edge and
 * the earth thrown out round it. Both the old picture (render/oldPictures/tileArt.ts) and the lit one
 * (render/lit/terrain/trenches.ts) are drawn from it, so they have the same pixels.
 */
export function trenchPart(links: number, v: number, x: number, y: number, roll: number): { part: TrenchPart; up: number; bank: boolean } | null {
  const { d, side } = trenchPixel(links, v, x, y);
  const behind = side > 0.3;
  const [floor, crest] = [DITCH - 1, DITCH + 1];
  // The bank's inner face rises from the floor to the crest; its outer slope falls to the ground over three pixels.
  const bankUp = d < crest ? ease((d - floor) / (crest - floor)) : 1 - ease((d - crest) / 3);
  // The parados: a low lip a pixel and a half wide, its top just past the ditch's edge.
  const lipUp = d < DITCH + 0.5 ? ease((d - floor) / 1.5) : 1 - ease((d - DITCH - 0.5) / 1.5);
  let out: { part: TrenchPart; up: number; bank: boolean } | null;
  if (d < floor) out = { part: 'floor', up: 0, bank: false };
  else if (behind && d < DITCH + 4) {
    const part = d < DITCH + 0.5 ? 'face' : d < crest + 1 ? 'crest' : 'slope';
    // The slope's foot is ragged.
    out = d > DITCH + 3 && roll >= 0.5 ? null : { part, up: bankUp, bank: true };
  } else if (!behind && d < DITCH + 2) out = d < DITCH ? { part: 'shade', up: lipUp, bank: false } : d > DITCH + 1.2 && roll >= 0.6 ? null : { part: 'lip', up: lipUp, bank: false };
  else out = d < DITCH + 5.5 && roll < 0.12 ? { part: 'fleck', up: 0, bank: false } : null;
  if (!out) return null;
  const across = !(links & (LINK.fwd | LINK.back)) || Math.abs(x + 0.5 - TILE / 2) >= 3;
  // A duckboard down the floor of the stretch across the field, its slats across the ditch.
  if (v === 2 && out.part === 'floor' && across) return { ...out, part: x % 3 === 2 ? 'gap' : 'board' };
  // Two sandbags on the crest at the left of the piece, a seam between them.
  if (v === 3 && out.bank && d >= DITCH + 0.3 && d < DITCH + 2.3 && x >= 2 && x <= 8) return { ...out, part: x === 5 ? 'seam' : 'bag' };
  return out;
}

/**
 * Which sides of a bridge tile are the span's edge (the deck ends there, over the water): 1 left,
 * 2 right. Not where the deck runs on into more of itself, or into the road at its abutments.
 */
function bridgeEdges(t: Tile, a: Around | undefined): number {
  if (!a) return 0;
  const open = (m: Tile['mat'] | undefined) => m !== t.mat && m !== 'road' && m !== 'car';
  return (open(a.tile(a.col, a.row - 1)?.mat) ? 1 : 0) | (open(a.tile(a.col, a.row + 1)?.mat) ? 2 : 0);
}

/**
 * A tile where a track or a one-tile road steps sideways (SPEC §4.4): which way it comes in from the
 * column behind and goes out to the one ahead (-1 left, 0 straight, 1 right), or null if it runs
 * straight. Such a tile is drawn by an overlay wider than itself (`frameName.bend`), so the curve
 * runs on unbroken from tile to tile; its own frame is left clear.
 * - An armored train's track and the gravel beside it: from `Tile.links` (`BEND`).
 * - A plain road one tile wide (the line's service road): from the road tiles round it.
 */
function bendOf(t: Tile, a: Around | undefined): [number, number] | null {
  if (t.mat === 'track' || t.mat === 'ballast') {
    const links = t.links ?? 0;
    const into = links & BEND.behindRight ? 1 : links & BEND.behindLeft ? -1 : 0;
    const out = links & BEND.aheadRight ? 1 : links & BEND.aheadLeft ? -1 : 0;
    return into || out ? [into, out] : null;
  }
  if (t.mat !== 'road' || t.art || !a) return null;
  const road = (c: number, r: number) => a.tile(c, r)?.mat === 'road';
  const side = (dc: number): number => {
    if (road(a.col + dc, a.row)) return 0;
    for (const dr of [1, -1]) if (road(a.col + dc, a.row + dr) && !road(a.col, a.row + dr)) return dr;
    return 0;
  };
  const into = side(-1);
  const out = side(1);
  return into || out ? [into, out] : null;
}

/**
 * Which frame of a tile sheet represents a tile in its current state. `shimmer` (0/1) flips water
 * between its two frames, so rivers ripple. A mine the sensors haven't swept looks like open ground.
 * `around` places the tile, for those drawn by what's round them (craters, bridge edges); without
 * it they draw as if alone.
 */
/** A water, wood, or hedge frame with its odd-one-out corners rounded (render/views/softEdges.ts). */
function rounded(frame: string, around: Around | undefined): string {
  return around ? softFrame(frame, cornersOf(around.tile, around.col, around.row).mask) : frame;
}

export function tileFrame(t: Tile, shimmer: number, around?: Around): string {
  const v1 = t.variant & 1;
  const standing = t.state === 'intact' || t.state === 'damaged';
  const damaged = t.state === 'damaged';
  const art = t.art;
  switch (t.mat) {
    case 'ground':
      // Mown grass (a city's planting); any other open ground is the painted ground under the tiles.
      return art?.kind === 'lawn' ? 'lawn' : 'clear';
    case 'road':
      if (bendOf(t, around)) return 'clear';
      return roadFrame(t);
    case 'car':
      return roadFrame(t);
    case 'footbridge':
      return frameName.footbridge(t.under === 'shallows', damaged);
    case 'forest':
      // Thin species (palms, scrub, snags) stand on the open ground.
      // A street tree stands in mown grass.
      if (standing && art?.kind === 'tree' && art.lawn) return 'lawn';
      if (standing && art?.kind === 'tree' && SPARSE_TREES.has(art.species)) return 'clear';
      if (t.state === 'intact') return rounded('forest_floor', around);
      if (t.state === 'damaged') return v1 ? 'forest_floor_burnt1' : 'forest_floor_burnt';
      if (t.state === 'destroyed') return v1 ? 'forest_destroyed1' : 'forest_destroyed';
      return flattenedWood(t);
    case 'building':
    case 'fuelStation':
      if (standing && art?.kind === 'structure') return frameName.structure(art.id, art.style, art.dc, art.dr, damaged);
      return standing ? (`building_${t.state}${v1}` as TileFrame) : (`building_${t.state}` as TileFrame);
    case 'rock':
      // Intact rock is the gravel base under a boulder overlay; flattened rubble is plain dirt.
      if (t.state === 'destroyed') return 'rock_rubble';
      return t.state === 'flattened' ? 'building_flattened' : 'rock_base';
    case 'shallows':
    case 'water':
      // The water is painted in the ground layer (render/views/ground.ts); its tile is the ripples, or the
      // wreckage of a bridge that fell into it: a road bridge's deck in slabs or lengths, a rail bridge's girders, or a footbridge's planks.
      if (t.sunk) return `sunk_${wreckKind(t.sunk)}${t.variant & 3}`;
      return `${t.mat}${v1 ^ shimmer}` as TileFrame;
    case 'crater': {
      const p = around ? craterPiece(around, t.variant) : { size: 1, dc: 0, dr: 0, v: t.variant % CRATER_VARIANTS[1] };
      return frameName.crater(p.size, p.v, p.dc, p.dr);
    }
    case 'trench':
      return frameName.trench(around ? trenchLinks(around) : 0, t.variant % TRENCH_VARIANTS);
    case 'tankTrap':
      return standing ? (`tankTrap_${t.state}` as TileFrame) : 'tankTrap_down';
    case 'wall':
      if (standing && t.links !== undefined) return frameName.wall(t.links, damaged);
      return `wall_${t.state}` as TileFrame;
    case 'bunker':
      return `bunker_${t.state}` as TileFrame;
    case 'mine':
      return t.seen ? 'mine' : 'clear';
    case 'bridge':
    case 'lightBridge':
      return frameName.bridge(t.mat === 'lightBridge', bridgeEdges(t, around), damaged);
    case 'hedgerow':
      if (t.state === 'intact' || t.state === 'damaged') return rounded('hedge_floor', around);
      return t.state === 'flattened' ? flattenedWood(t) : (`forest_${t.state}` as TileFrame);
    case 'farmland':
      return t.state === 'flattened' ? 'farm_flattened' : (`farm${v1}` as TileFrame);
    case 'ice':
      return rounded(`ice${v1}`, around);
    case 'thinIce':
      return rounded(t.state === 'damaged' ? 'thinIce_damaged' : 'thinIce_intact', around);
    case 'snowdrift':
    case 'dune':
      // Blown snow and sand are painted into the ground (render/views/ground.ts): ridges that run on from tile to tile.
      return 'clear';
    case 'factory':
      if (standing && art?.kind === 'hall') return hallFrame(art, damaged);
      if (t.state === 'intact') return `factory_intact${v1}` as TileFrame;
      if (t.state === 'damaged') return 'factory_damaged';
      return t.state === 'destroyed' ? 'factory_destroyed' : 'building_flattened';
    case 'fuelTank':
      return 'tank_pad';
    case 'rail':
      // A line across the field (a city's, `TileArt` `rail`) has its rails the other way.
      if (art?.kind === 'rail' && art.across) return t.state === 'flattened' ? 'rail_across_torn' : 'rail_across';
      return t.state === 'flattened' ? 'rail_torn' : 'rail';
    case 'track':
      return bendOf(t, around) ? 'clear' : 'track';
    case 'ballast':
      return bendOf(t, around) ? 'clear' : 'ballast';
    case 'tunnel': {
      // A mouth where the line runs into the roof (behind this tile) or out of it (ahead).
      const railed = (m: Tile['mat'] | undefined) => m === 'track' || m === 'ballast';
      if (around && railed(around.tile(around.col - 1, around.row)?.mat)) return 'tunnel_in';
      if (around && railed(around.tile(around.col + 1, around.row)?.mat)) return 'tunnel_out';
      // The rest of the portal: its headwall's top and wings.
      return 'tunnel_cap';
    }
    case 'railBridge':
      return frameName.railBridge(bridgeEdges(t, around), !!t.links, damaged);
    case 'wadi':
      return `wadi${v1}` as TileFrame;
    case 'derrick':
      return 'derrick_pad';
    case 'wreck':
      if (t.state === 'intact') return `wreck_intact${v1}` as TileFrame;
      if (t.state === 'damaged') return 'wreck_damaged';
      return t.state === 'destroyed' ? 'wreck_destroyed' : 'wreck_flattened';
    case 'glass':
      return `glass${v1}` as TileFrame;
    case 'cutting':
      // A rail cutting's floor has no frame on the tile sheet: the terrain view lays its piece from the
      // look's cutting sheet in its place (render/views/cuttingPieces.ts `cutLay`), whatever its state.
      return 'clear';
    case 'overpass':
      // A stand-in until the overpass is drawn: its deck is the cross road it carries; holed, worn paving.
      return damaged ? 'road1' : acrossFrame(t, around);
    case 'overpassRamp':
      // The same stand-in: its ramps are the road they carry, rubble once knocked down.
      return standing ? acrossFrame(t, around) : (`building_${t.state}` as TileFrame);
  }
}

/**
 * The overpass's stand-in picture (until it is drawn): a tile of its deck or a ramp as the main road
 * they carry, across the field (a city's `cross` road), joined to the overpass's columns beside it,
 * so the road reads as one, the width of its three columns, running unbroken over the boulevard.
 */
function acrossFrame(t: Tile, a: Around | undefined): string {
  const part = (dc: number) => {
    const m = a?.tile(a.col + dc, a.row)?.mat;
    return m === 'overpass' || m === 'overpassRamp';
  };
  return frameName.road('cross', LINK.left | LINK.right | (part(1) ? LINK.fwd : 0) | (part(-1) ? LINK.back : 0), t.variant & 1);
}

/**
 * Raised overlays drawn over a tile, bigger than a tile so neighbors merge organically: tree clumps
 * over forest, hedges over hedgerows, boulders over rock, fuel tanks on their pads.
 */
export const CLUMP = 22;
export const CLUMP_FRAMES = ['clump0', 'clump1', 'clump_damaged', 'boulder0', 'boulder1', 'hedge0', 'hedge1', 'tank0', 'tank_damaged', 'derrick0', 'derrick_damaged'] as const;
export type ClumpFrame = (typeof CLUMP_FRAMES)[number];

const CAR_STATE = { intact: 0, damaged: 1, destroyed: 2, flattened: 3 } as const;

/** Cars park along their street (nose up on a street running up the screen), and in a car park's bays. */
function carFrame(t: Tile): string {
  const links = t.links ?? 0;
  const lot = t.art?.kind === 'road' && t.art.style === 'lot';
  const along = (links & 5) !== 0 && (links & 10) === 0;
  const across = (links & 10) !== 0 && (links & 5) === 0;
  const vertical = lot || along || (!across && (t.variant & 2) === 0);
  return frameName.car(vertical, t.variant & 3, CAR_STATE[t.state]);
}

/** What bends: an armored train's track, the gravel between its two tracks, a one-tile road. */
export type BendKind = 'track' | 'ballast' | 'road';

/** How wide a bend's overlay is: the tile and half a tile either side of it. */
export const BEND_W = TILE * 2;

/** Raised overlays: tree clumps (by species), hedges, boulders, fuel tanks, derricks, parked cars; and the curve of a track or road where it steps sideways (`bendOf`). */
export function tileOverlay(t: Tile, around?: Around): string | null {
  const standing = t.state === 'intact' || t.state === 'damaged';
  switch (t.mat) {
    case 'track':
    case 'ballast':
    case 'road': {
      const bend = bendOf(t, around);
      return bend ? frameName.bend(t.mat, bend[0], bend[1]) : null;
    }
    case 'rock':
      return standing ? (t.variant & 1 ? 'boulder1' : 'boulder0') : null;
    case 'car':
      return carFrame(t);
    case 'forest':
      if (t.state === 'intact' && t.art?.kind === 'tree') return frameName.tree(t.art.species, t.variant & 1);
      if (t.state === 'intact') return t.variant & 1 ? 'clump1' : 'clump0';
      return t.state === 'damaged' ? 'clump_damaged' : null;
    case 'hedgerow':
      if (t.state === 'intact') return t.variant & 1 ? 'hedge1' : 'hedge0';
      return t.state === 'damaged' ? 'clump_damaged' : null;
    case 'fuelTank':
      return t.state === 'intact' ? 'tank0' : t.state === 'damaged' ? 'tank_damaged' : null;
    case 'derrick':
      return t.state === 'intact' ? 'derrick0' : t.state === 'damaged' ? 'derrick_damaged' : null;
    default:
      return null;
  }
}


/**
 * What a fallen bridge's wreck is drawn as, by the bridge (`Tile.sunk`): a light road bridge's lengths
 * of deck, a girder road bridge's slabs (an overpass's too, for now), a rail bridge's slab and girders, a footbridge's planks.
 */
export type WreckKind = 'deck' | 'slab' | 'girder' | 'plank';
export const WRECK_KINDS: readonly WreckKind[] = ['deck', 'slab', 'girder', 'plank'];

function wreckKind(sunk: MaterialId): WreckKind {
  if (sunk === 'lightBridge') return 'deck';
  if (sunk === 'bridge' || sunk === 'overpass') return 'slab';
  return MATERIALS[sunk].debris === 'metal' ? 'girder' : 'plank';
}

/**
 * A bridge's wreck lying on ground that is not wet (a wadi's bed, solid ice; whatever a span fell
 * onto that `isWet` says is dry), or null: drawn over that ground's own frame, which shows between
 * its panels (`frameName.dryWreck`, on the look's own sheet of them, render/lit/terrain/roads.ts
 * `wrecksFor`). A wreck in water is the water tile's own frame (`tileFrame`).
 */
export function dryWreck(t: Tile): string | null {
  return t.sunk && !isWet(t.mat) ? frameName.dryWreck(wreckKind(t.sunk), t.variant & 3) : null;
}

/** Settlement frame names (SPEC §4.6 "Settlements"); each takes `.d` once damaged. `Tile.links` bits are screen directions too (ahead is up). */
export const frameName = {
  /** A piece of a structure's footprint. */
  structure: (id: StructureId, style: number, dc: number, dr: number, damaged: boolean) => `s.${id}.${style}.${dc}.${dr}${damaged ? '.d' : ''}`,
  /** A factory hall's nine-slice (x, y: 0–2 across and down the screen). */
  hall: (style: number, x: number, y: number, damaged: boolean) => `h.${style}.${x}.${y}${damaged ? '.d' : ''}`,
  road: (style: RoadStyle, links: number, v: number) => `r.${style}.${links}.${v}`,
  wall: (links: number, damaged: boolean) => `w.${links}${damaged ? '.d' : ''}`,
  footbridge: (shallows: boolean, damaged: boolean) => `fb.${shallows ? 's' : 'w'}${damaged ? '.d' : ''}`,
  /** A piece of a round crater `size` tiles across (`craterPiece`): `dc` ahead, `dr` right of its corner. */
  crater: (size: number, v: number, dc: number, dr: number) => `cr.${size}.${v}.${dc}.${dr}`,
  /** A bridge deck (girder or light), by which sides are the span's edge (1 left, 2 right). */
  bridge: (light: boolean, edges: number, damaged: boolean) => `b.${light ? 'l' : 'g'}.${edges}${damaged ? '.d' : ''}`,
  /** A rail bridge's deck (SPEC §4.4), by its span edges, and whether this tile carries the rails. */
  railBridge: (edges: number, rails: boolean, damaged: boolean) => `rb.${edges}${rails ? '.r' : ''}${damaged ? '.d' : ''}`,
  tree: (species: TreeId, v: number) => `t.${species}.${v}`,
  /** The curve of a track or road through a tile where it steps sideways (`bendOf`): in from behind, out ahead (-1 left, 1 right). On the overlay sheet, `BEND_W` wide. */
  bend: (kind: BendKind, into: number, out: number) => `bend.${kind}.${into}.${out}`,
  /** Parked cars: nose up or across, a variant, and the state (0 intact, 1 damaged, 2 burnt out, 3 crushed). */
  car: (vertical: boolean, v: number, state: number) => `c.${vertical ? 'v' : 'h'}.${v}.${state}`,
  /**
   * A light road bridge's wreck in the river (the river's section 3): lengths of its deck, by the tile's variant (0–3).
   * Not in `TILE_FRAMES`, so that it goes last on the sheet and no frame there moves.
   */
  sunkDeck: (v: number) => `sunk_deck${v}`,
  /** A girder road bridge's wreck in the river (the river's section 3): slabs of its deck and its girders, by the tile's variant; as `sunkDeck`, not in `TILE_FRAMES`. */
  sunkSlab: (v: number) => `sunk_slab${v}`,
  /** A bridge's wreck lying on dry or frozen ground (`dryWreck`), by its kind and the tile's variant (0–3): on a sheet of its own, never the tile sheet. */
  dryWreck: (kind: WreckKind, v: number) => `dry_${kind}${v}`,
  /** A piece of a trench (SPEC §4.5 "Trenches"), by the trench tiles beside it (`trenchLinks`) and its variant; as `sunkDeck`, not in `TILE_FRAMES`, so it goes after every other frame on the sheet. */
  trench: (links: number, v: number) => `tr.${links}.${v}`,
};

/** Every bend there is a frame for: each way in and out but straight through. */
export const BENDS: readonly [BendKind, number, number][] = (['track', 'ballast', 'road'] as const).flatMap((kind) =>
  [-1, 0, 1].flatMap((into) => [-1, 0, 1].filter((out) => into || out).map((out) => [kind, into, out] as [BendKind, number, number])),
);

/** Every frame name on a biome's tile sheet and its overlay sheet. */
export function sheetFrameNames(biome: BiomeId): { tiles: Set<string>; clumps: Set<string> } {
  const tiles = new Set<string>(TILE_FRAMES);
  for (const style of ROAD_STYLES) for (let links = 0; links < 16; links++) for (let v = 0; v < 2; v++) tiles.add(frameName.road(style, links, v));
  for (let links = 0; links < 16; links++) for (const d of [false, true]) tiles.add(frameName.wall(links, d));
  for (const sh of [false, true]) for (const d of [false, true]) tiles.add(frameName.footbridge(sh, d));
  for (const size of CRATER_SIZES) {
    for (let v = 0; v < CRATER_VARIANTS[size]; v++) for (let dc = 0; dc < size; dc++) for (let dr = 0; dr < size; dr++) tiles.add(frameName.crater(size, v, dc, dr));
  }
  for (const light of [false, true]) for (let edges = 0; edges < 4; edges++) for (const d of [false, true]) tiles.add(frameName.bridge(light, edges, d));
  for (let edges = 0; edges < 4; edges++) for (const rails of [false, true]) for (const d of [false, true]) tiles.add(frameName.railBridge(edges, rails, d));
  for (let v = 0; v < 4; v++) tiles.add(frameName.sunkDeck(v)).add(frameName.sunkSlab(v));
  for (let links = 0; links < 16; links++) for (let v = 0; v < TRENCH_VARIANTS; v++) tiles.add(frameName.trench(links, v));
  for (const id of structuresOf(biome)) {
    const def = STRUCTURES[id];
    for (let style = 0; style < def.styles; style++) {
      for (let dc = 0; dc < def.cols; dc++) for (let dr = 0; dr < def.rows; dr++) for (const d of [false, true]) tiles.add(frameName.structure(id, style, dc, dr, d));
    }
  }
  for (let style = 0; style < HALL_STYLES; style++) for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) for (const d of [false, true]) tiles.add(frameName.hall(style, x, y, d));
  for (const name of SOFT_FRAMES) for (let mask = 1; mask < 16; mask++) tiles.add(softFrame(name, mask));
  const clumps = new Set<string>(CLUMP_FRAMES);
  for (const species of TREE_IDS) for (let v = 0; v < 2; v++) clumps.add(frameName.tree(species, v));
  for (const [kind, into, out] of BENDS) clumps.add(frameName.bend(kind, into, out));
  for (const vertical of [true, false]) for (let v = 0; v < 4; v++) for (let state = 0; state < 4; state++) clumps.add(frameName.car(vertical, v, state));
  return { tiles, clumps };
}
