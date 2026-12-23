import { APPROACHES, type ApproachDef, type ApproachId } from '../content/approaches';
import { BIOMES, type BiomeDef, type BiomeId, type MixKey } from '../content/biomes';
import { hoverable, isLine, MATERIALS, skiable, walkerSpeed, type MaterialId, type TileState, type UnitMobility } from '../content/terrain';
import type { EnemyId } from '../content/enemies';
import type { ObstacleClass } from '../content/obstacles';
import { ROADS, SETTLEMENTS, STRUCTURES, TREES, HALL_STYLES, weighted, type OpenLot, type RoadStyle, type Setting, type StructureId, type TileArt, type TreeId } from '../content/structures';
import { BEARING, DIRECTIVE, SKI, TERRAIN_GEN, WALKER } from '../content/tuning';
import type { SimEvent } from './events';
import type { Rect } from './math';
import { hashSeed, Rng } from './rng';

/**
 * Destructible tile grid (SPEC §4.5), generated in chunks ahead of the frame and dropped behind it.
 * Each chunk is generated purely from (seed, recipe, chunk index), so the same seed always produces
 * the same battlefield regardless of how fast the player drives or what order chunks are generated
 * in. The recipe is a biome (SPEC §4.6) × an approach (SPEC §3.1).
 */

export interface Tile {
  mat: MaterialId;
  state: TileState;
  hp: number;
  /** Cosmetic variant (0..3) for the renderer. */
  variant: number;
  /** What a bridge is built over: the tile it falls back to once it's down. */
  under?: MaterialId;
  /**
   * The bridge that fell into this water (cosmetic): its wreckage is drawn in the river (user's
   * playtest, Dec 6, 2026: "bridge wreckage should show in the river").
   */
  sunk?: MaterialId;
  /** A hidden tile (a mine) the Behemoth's sensors have swept: drawn from now on. */
  seen?: boolean;
  /** What it's drawn as (cosmetic, content/structures.ts): a structure's piece, a tree species, a road's surface. */
  art?: TileArt;
  /**
   * Roads and walls (cosmetic): which neighbors they join, as `LINK` bits, so they're drawn running
   * the right way.
   */
  links?: number;
}

/**
 * Whether a tile stops direct fire and blocks a line of fire: its material does in its state, unless
 * it's a low or open structure (`StructureDef.open`) or a building holed to `damaged`
 * (`MaterialDef.openWhenDamaged`). Rounds pass those like trees (SPEC §4.6 "Settlements"). `over`:
 * the line runs to or from a hull that stands tall (the Strider, SPEC §5.5), so it passes low cover
 * (`lowCover`) too.
 */
export function stopsShots(t: Tile, over = false): boolean {
  const m = MATERIALS[t.mat];
  if (!m.blocksShots[t.state]) return false;
  if (t.state === 'damaged' && m.openWhenDamaged) return false;
  if (over && lowCover(t)) return false;
  return !(t.art?.kind === 'structure' && STRUCTURES[t.art.id].open);
}

/** Cover a tall hull fires over, and is fired at over (SPEC §5.5): a low material (`MaterialDef.low`) that isn't drawn as a tall structure. */
function lowCover(t: Tile): boolean {
  return !!MATERIALS[t.mat].low && !(t.art?.kind === 'structure' && STRUCTURES[t.art.id].tall);
}

/** `Tile.links` bits: the neighbor ahead (col + 1), to the right (row + 1), behind, to the left. */
export const LINK = { fwd: 1, right: 2, back: 4, left: 8 } as const;
/**
 * `Tile.links` bits for a tile of an armored train's track (`lineLinks`): the track steps a row to
 * the right or left in the column ahead of this one, or stepped in from one in the column behind.
 * The gravel between the two tracks has them too: it bends with them.
 */
export const BEND = { aheadRight: 16, aheadLeft: 32, behindRight: 64, behindLeft: 128 } as const;

/** What a battle's terrain is built from. A null approach is the biome's own balanced mix. */
export interface TerrainRecipe {
  biome: BiomeId;
  approach: ApproachId | null;
  /** A Breach battle's fortress (SPEC §4.4): a fortified line forced at this column. */
  fortress?: FortressSpec;
  /** An Intercept battle's rail line (SPEC §4.4): a hardened double track the whole length of the field. */
  line?: RailLineSpec;
}

/** What an armored train's line needs beyond the seed (its course is `TERRAIN_GEN.railLine`'s). */
export interface RailLineSpec {
  /** Chunks that get a river, and so a rail bridge, whatever the biome rolls. */
  rivers: readonly number[];
  /**
   * Columns where the line crosses to the other side of the field (`railLine.crossover`), diving
   * under the lane on the way. No river comes near one.
   */
  crossovers?: readonly number[];
}

/** Where a Breach fortress stands and how many armed positions its wall holds. */
export interface FortressSpec {
  /** The wall's column. */
  col: number;
  guns: number;
  gates: number;
  gateWidth: readonly [number, number];
  /** Decapitation (SPEC §3): a paved pad behind the bunkers for the command post. */
  keep?: boolean;
}

/** A fortress as generated: its wall column, gates, and the rows of each armed position. */
export interface FortressPlan {
  col: number;
  gates: [number, number][];
  /** [first, end) rows of each gap in the wall that holds a gun. */
  embrasures: [number, number][];
  /** The command post's pad: its first column and [first, end) rows; null without one. */
  keep: { col: number; rows: [number, number] } | null;
}

export const DEFAULT_RECIPE: TerrainRecipe = { biome: 'temperate', approach: null };

/** A blast queued by explosive terrain (SPEC §4.6), set off after its fuse. */
export interface TerrainBlast {
  x: number;
  y: number;
  radius: number;
  damage: number;
  fuse: number;
  /** A bomb truck's bomb (SPEC §7.4): hits the hull far harder at contact (`BOMB`). */
  bomb?: boolean;
  /** Fuel going up (SPEC §6 "Fire"): it throws fire over part of its blast. */
  fire?: boolean;
  /** It spills a slick of oil this wide (a radius) as it goes (`MaterialDef.explodes.oil`). */
  oil?: number;
}

const TS = TERRAIN_GEN.tileSize;
const CHUNK = TERRAIN_GEN.chunkCols;

/** The recipe's content looked up once. */
interface Resolved {
  biome: BiomeDef;
  approach: ApproachDef | null;
  fortress: FortressSpec | null;
  /** The rail line, with its course remembered by column for the seed and field it was last asked for. */
  line: { spec: RailLineSpec; seed: number; rows: number; memo: Map<number, number> } | null;
  /** A city's rivers by chunk, as `riverShape` drew them (the lane holds straight across each one): remembered for the seed and field last asked for. */
  shapes: { seed: number; rows: number; memo: Map<number, River | null> } | null;
}

/** A crossover's tunnel: the columns the line is underground for. */
interface Tunnel {
  c0: number;
  c1: number;
}

function resolve(r: TerrainRecipe): Resolved {
  return {
    biome: BIOMES[r.biome],
    approach: r.approach ? APPROACHES[r.approach] : null,
    fortress: r.fortress ?? null,
    line: r.line ? { spec: r.line, seed: NaN, rows: 0, memo: new Map() } : null,
    shapes: r.approach && APPROACHES[r.approach].district ? { seed: NaN, rows: 0, memo: new Map() } : null,
  };
}

function scaleOf(rc: Resolved, key: MixKey): number {
  return rc.approach?.scale[key] ?? 1;
}

/** A single-number mix entry scaled by the approach. */
function mixOf(rc: Resolved, key: Exclude<MixKey, 'forests' | 'rock'>): number {
  return rc.biome.mix[key] * scaleOf(rc, key) + (rc.approach?.add?.[key] ?? 0);
}

/** A whole count with `e` expected: its fraction is the chance of one more. */
function expected(rng: Rng, e: number): number {
  const k = Math.floor(e);
  return k + (rng.chance(e - k) ? 1 : 0);
}

/** A drawn count scaled (draws nothing more when the scale is 1, so the baseline keeps its layout). */
function scaled(rng: Rng, n: number, scale: number): number {
  return scale === 1 ? n : expected(rng, n * scale);
}

interface ForestBlob {
  kind: 'forest';
  id: number;
  col: number;
  row: number;
  r: number;
}
interface Town {
  kind: 'town';
  id: number;
  col0: number;
  row0: number;
  cols: number;
  rows: number;
  setting: Setting;
  /** A district of a city that covers the whole field (`ApproachDef.district`): a chunk long, edge to edge. */
  district?: boolean;
  /**
   * The armored train's cars standing on a district's rail lines (tile of the car's middle; `across`:
   * on a line across the field). `pair`: which of the two standing together on a line along the
   * field it is (both placed and both kept), so the two are one of each kind (`parkedCars`).
   */
  sidings?: { col: number; row: number; across: boolean; pair?: 0 | 1 }[];
  /** Every cell's lot, column by column (`dc * rows + dr`); null leaves the cell as it was. */
  lots: (Lot | null)[];
}
/** What a cell of a settlement or farmyard is, and how it's drawn. */
interface Lot {
  mat: MaterialId;
  art?: TileArt;
}
/**
 * A country road (cosmetic going): winding along the field through a chunk between knots (rows at
 * the chunk's first column and the next chunk's), or straight across it at a column.
 */
interface Road {
  kind: 'road';
  id: number;
  /** The chunk's first column (it paints only its own chunk). */
  col0: number;
  /** The first knot's column, and the knots' rows (null: a road across the field). */
  knotCol: number;
  knots: [number, number] | null;
  cross: { col: number; rows: [number, number] } | null;
  width: 1 | 2;
  style: RoadStyle;
  /** Share of its tiles with a car left on it. */
  cars: number;
}
/** A rock outcrop (a = b) or ridge: a capsule from a to b, in tile units. */
interface Rock {
  kind: 'rock';
  id: number;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  r: number;
}
/** A round patch: crater fields, minefields, wreck fields. */
interface Patch {
  kind: 'craters' | 'mines' | 'wrecks';
  id: number;
  col: number;
  row: number;
  r: number;
}
/** An oval: frozen lakes, snowdrifts, dunes, blast sites (radii along and across the field). */
interface Oval {
  kind: 'lake' | 'drift' | 'dune' | 'blast';
  id: number;
  col: number;
  row: number;
  rx: number;
  ry: number;
}
/**
 * A rectangle of tiles: crop fields, factory compounds, tank farms (`cols` × `rows` of tanks),
 * oilfields.
 */
interface Block {
  kind: 'farm' | 'factory' | 'tanks' | 'oilfield';
  id: number;
  col0: number;
  row0: number;
  cols: number;
  rows: number;
  /** Farms: boxed in by hedgerows. Factories: inside a compound wall. */
  walled: boolean;
  /** Farms: the farmyard (house, barn, silos) in a corner, and its lots by `dc * rows + dr`. */
  yard?: { col0: number; row0: number; cols: number; rows: number; lots: Lot[] };
}
/** A straight hedgerow, across the field (along the rows) or along it (along the columns). */
interface Hedge {
  kind: 'hedge';
  id: number;
  col: number;
  row: number;
  len: number;
  across: boolean;
}
/**
 * Defenses across the field at a column. A fortified line is a wall with gates, bunkers behind it,
 * and a belt of tank traps in front with its own gates; a trap line is the belt alone, over part of
 * the field.
 */
interface Defense {
  kind: 'fort' | 'traps';
  id: number;
  col: number;
  /** Rows covered: [first, end). */
  rows: [number, number];
  /** Wall gates (fort) or belt gates (traps), [first, end) rows. */
  gates: [number, number][];
  /** Fort: the trap belt's gates. */
  trapGates: [number, number][];
  /** Fort: rows of the bunkers behind the wall. */
  bunkers: number[];
  /** A Breach fortress: gaps in the wall, [first, end) rows, each holding a gun. */
  embrasures?: [number, number][];
  /** A Breach fortress's command post pad (Decapitation): first column and [first, end) rows. */
  keep?: { col: number; rows: [number, number] };
}
type Feature = ForestBlob | Town | Rock | Patch | Oval | Block | Hedge | Defense | Road;

/** Deterministic [0,1) value for a cell, independent of generation order. */
function cellNoise(seed: number, col: number, row: number, salt: number): number {
  return hashSeed(seed, col, row, salt) / 4294967296;
}

/** Random streams for the feature kinds added after M1, so each leaves the others' layouts alone. */
const SALT = {
  craters: 0xc7a1,
  mines: 0x313e,
  fort: 0xf047,
  fortress: 0xf0e7,
  traps: 0x7a95,
  hedge: 0x4ed9,
  farm: 0xfa53,
  lake: 0x1a4e,
  drift: 0xd51f,
  factory: 0xfac7,
  tanks: 0x7a4c,
  dune: 0xd0e5,
  oilfield: 0x0115,
  wrecks: 0x3ec7,
  blast: 0xb1a5,
  crossRoad: 0xc40d,
  /** What a city's standing car is (`parkedCars`): a hash, not a stream. */
  standing: 0x57a2,
} as const;

/** Streams for cosmetic layout (SPEC §4.6 "Settlements"), apart from the ones that place features. */
const ART_SALT = { town: 0x70a1, yard: 0xfa7d, road: 0x40ad, footbridge: 0xf0b1, trees: 0x7ee5, hall: 0x4a1e, fallback: 0x5f1b, cityRows: 0xc17e, boulevard: 0xb1d0 } as const;

/** `n` gates spread over [a, b), each in its own stretch, so two never merge. */
function gates(rng: Rng, n: number, width: readonly [number, number], a: number, b: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const w = rng.int(width[0], width[1]);
    const s0 = a + Math.floor((i * (b - a)) / n);
    const s1 = a + Math.floor(((i + 1) * (b - a)) / n);
    const r0 = rng.int(s0, Math.max(s0, s1 - w));
    out.push([r0, Math.min(b, r0 + w)]);
  }
  return out;
}

const inRanges = (ranges: [number, number][], row: number) => ranges.some(([a, b]) => row >= a && row < b);

/** Features whose origin lies in chunk `ci`. They may spill into neighboring chunks. */
function chunkFeatures(seed: number, ci: number, rows: number, rc: Resolved): Feature[] {
  const rng = new Rng(hashSeed(seed, ci, 0xfea7));
  const g = TERRAIN_GEN;
  const mix = rc.biome.mix;
  const out: Feature[] = [];
  const baseCol = ci * CHUNK;
  const forestSize = rc.approach?.forestSize ?? 1;

  // Forests, towns, then rock, on the original stream in the original order (the temperate
  // baseline keeps the layouts it had before biomes).
  const blobs = scaled(rng, rng.int(mix.forests[0], mix.forests[1]), scaleOf(rc, 'forests'));
  for (let i = 0; i < blobs; i++) {
    out.push({
      kind: 'forest',
      id: i,
      col: baseCol + rng.range(0, CHUNK),
      row: rng.range(0, rows),
      r: rng.range(g.forestBlobRadius[0], g.forestBlobRadius[1]) * forestSize,
    });
  }
  // A city is one district to a chunk, edge to edge, in place of the biome's scattered towns: a
  // town's low houses on the outskirts, the city proper after.
  if (rc.approach?.district && ci > 0) {
    const district: Town = { kind: 'town', id: 100, col0: baseCol, row0: 0, cols: CHUNK, rows, setting: ci <= g.city.outskirts ? 'town' : 'city', district: true, lots: [] };
    district.lots = layoutTown(seed, ci, district, rows, rc);
    out.push(district);
  }
  const towns = rc.approach?.district ? 0 : expected(rng, mixOf(rc, 'towns'));
  for (let i = 0; i < towns; i++) {
    const cols = rng.int(g.townCols[0], g.townCols[1]);
    const trows = Math.min(rows, rng.int(g.townRows[0], g.townRows[1]));
    const town: Town = {
      kind: 'town',
      id: 100 + i,
      col0: baseCol + rng.int(0, CHUNK - 1),
      row0: rng.int(0, Math.max(0, rows - trows)),
      cols,
      rows: trows,
      setting: cols * trows < g.settlement.townArea ? 'village' : 'town',
      lots: [],
    };
    town.lots = layoutTown(seed, ci, town, rows, rc);
    out.push(town);
  }
  const rocks = scaled(rng, rng.int(mix.rock[0], mix.rock[1]), scaleOf(rc, 'rock'));
  for (let i = 0; i < rocks; i++) {
    const ax = baseCol + rng.range(0, CHUNK);
    const ay = rng.range(0, rows);
    if (rng.chance(g.ridgeChance)) {
      const len = rng.range(g.ridgeLength[0], g.ridgeLength[1]);
      const slope = rng.range(-g.ridgeSlope, g.ridgeSlope);
      const dx = len / Math.hypot(1, slope);
      out.push({ kind: 'rock', id: 200 + i, ax, ay, bx: ax + dx, by: ay + dx * slope, r: rng.range(g.ridgeRadius[0], g.ridgeRadius[1]) });
    } else {
      out.push({ kind: 'rock', id: 200 + i, ax, ay, bx: ax, by: ay, r: rng.range(g.outcropRadius[0], g.outcropRadius[1]) });
    }
  }

  // Everything else, each kind on a stream of its own.
  const each = (kind: keyof typeof SALT, e: number, make: (r: Rng, id: number) => Feature | null) => {
    const r = new Rng(hashSeed(seed, ci, SALT[kind]));
    const n = expected(r, e);
    for (let i = 0; i < n; i++) {
      const f = make(r, 300 + out.length);
      if (f) out.push(f);
    }
  };
  const anyCol = (r: Rng) => baseCol + r.range(0, CHUNK);
  const defended = ci >= g.firstDefenseChunk;

  each('farm', mixOf(rc, 'farms'), (r, id) => {
    const cols = r.int(g.farm.cols[0], g.farm.cols[1]);
    const frows = Math.min(rows, r.int(g.farm.rows[0], g.farm.rows[1]));
    const farm: Block = { kind: 'farm', id, col0: baseCol + r.int(0, CHUNK - 1), row0: r.int(0, rows - frows), cols, rows: frows, walled: r.chance(g.farm.hedged) };
    const yard = layoutYard(seed, ci, farm);
    if (yard) farm.yard = yard;
    return farm;
  });
  each('craters', mixOf(rc, 'craterFields'), (r, id) => ({ kind: 'craters', id, col: anyCol(r), row: r.range(0, rows), r: r.range(g.craterField.radius[0], g.craterField.radius[1]) }));
  each('hedge', mixOf(rc, 'hedgerows'), (r, id) => {
    const across = r.chance(0.5);
    const len = r.int(g.hedgerow.length[0], g.hedgerow.length[1]);
    return { kind: 'hedge', id, col: baseCol + r.int(0, CHUNK - 1), row: r.int(0, rows - 1), len, across };
  });
  // Factory compounds and tank farms stand beside the guaranteed lane, never across it: a whole
  // compound of halls (or a farm of tanks waiting to go up) in the only way forward would leave
  // nothing to do but grind through it.
  each('factory', mixOf(rc, 'factories'), (r, id) => {
    const size = rc.approach?.factorySize ?? 1;
    const cols = Math.round(r.int(g.factory.cols[0], g.factory.cols[1]) * size);
    const frows = Math.min(rows - 4, Math.round(r.int(g.factory.rows[0], g.factory.rows[1]) * size));
    const col0 = baseCol + r.int(0, CHUNK - 1);
    const ring = 2;
    const row0 = besideLane(seed, rows, rc, r, col0 - ring, col0 + cols + ring, frows + 2 * ring);
    return row0 === null ? null : { kind: 'factory', id, col0, row0: row0 + ring, cols, rows: frows, walled: r.chance(g.factory.walled) };
  });
  each('tanks', mixOf(rc, 'tankFarms'), (r, id) => {
    const cols = r.int(g.tankFarm.cols[0], g.tankFarm.cols[1]);
    const trows = r.int(g.tankFarm.rows[0], g.tankFarm.rows[1]);
    const col0 = baseCol + r.int(0, CHUNK - 1);
    const row0 = besideLane(seed, rows, rc, r, col0, col0 + 2 * cols, 2 * trows - 1);
    return row0 === null ? null : { kind: 'tanks', id, col0, row0, cols, rows: trows, walled: false };
  });
  each('drift', mixOf(rc, 'snowdrifts'), (r, id) => {
    const rx = r.range(g.snowdrift.radius[0], g.snowdrift.radius[1]);
    return { kind: 'drift', id, col: anyCol(r), row: r.range(0, rows), rx, ry: rx * g.snowdrift.stretch };
  });
  each('lake', mixOf(rc, 'lakes'), (r, id) => {
    const rad = r.range(g.lake.radius[0], g.lake.radius[1]);
    return { kind: 'lake', id, col: anyCol(r), row: r.range(0, rows), rx: rad * r.range(0.8, 1.2), ry: rad * r.range(0.9, 1.5) };
  });
  each('dune', mixOf(rc, 'dunes'), (r, id) => ({
    kind: 'dune',
    id,
    col: anyCol(r),
    row: r.range(0, rows),
    rx: r.range(g.dune.along[0], g.dune.along[1]),
    ry: r.range(g.dune.across[0], g.dune.across[1]),
  }));
  each('oilfield', mixOf(rc, 'oilfields'), (r, id) => {
    const size = r.int(g.oilfield.size[0], g.oilfield.size[1]);
    const col0 = baseCol + r.int(0, CHUNK - 1);
    const row0 = besideLane(seed, rows, rc, r, col0, col0 + size, size);
    return row0 === null ? null : { kind: 'oilfield', id, col0, row0, cols: size, rows: size, walled: false };
  });
  each('wrecks', mixOf(rc, 'wrecks'), (r, id) => ({ kind: 'wrecks', id, col: anyCol(r), row: r.range(0, rows), r: r.range(g.wreckField.radius[0], g.wreckField.radius[1]) }));
  each('blast', mixOf(rc, 'blastSites'), (r, id) => {
    const rad = r.range(g.blastSite.radius[0], g.blastSite.radius[1]);
    return { kind: 'blast', id, col: anyCol(r), row: r.range(0, rows), rx: rad, ry: rad * r.range(0.85, 1.2) };
  });
  const fortress = rc.fortress;
  if (fortress && Math.floor(fortress.col / CHUNK) === ci) {
    const fort = fortressFeature(new Rng(hashSeed(seed, ci, SALT.fortress)), 900, fortress, rows);
    if (fortress.keep) {
      // The command post's pad sits in the guaranteed lane (no rock there), behind the bunkers.
      const k = DIRECTIVE.keep;
      const col = fortress.col + TERRAIN_GEN.fortLine.bunkerBehind + k.behind;
      const mid = laneAt(seed, col + k.cols / 2, rows, rc);
      const first = Math.max(0, Math.min(rows - k.rows, Math.round(mid - k.rows / 2)));
      fort.keep = { col, rows: [first, first + k.rows] };
    }
    out.push(fort);
  }
  // Defenses never stand where a river crosses nearby (it would cut them apart).
  const riverNear = () => [ci - 1, ci, ci + 1].some((c) => riverOf(seed, c, rows, rc) !== null);
  if (defended) {
    each('fort', mixOf(rc, 'fortLines'), (r, id) => {
      if (riverNear()) return null;
      const f = g.fortLine;
      const col = baseCol + r.int(f.trapsAhead + 1, CHUNK - f.bunkerBehind - 1);
      const wallGates = gates(r, r.int(f.gates[0], f.gates[1]), f.gateWidth, 0, rows);
      const trapGates = gates(r, r.int(f.gates[0], f.gates[1]), f.gateWidth, 0, rows);
      const bunkers: number[] = [];
      const nb = r.int(f.bunkers[0], f.bunkers[1]);
      for (let i = 0; i < nb; i++) bunkers.push(r.int(1, rows - 2));
      return { kind: 'fort', id, col, rows: [0, rows], gates: wallGates, trapGates, bunkers };
    });
    each('traps', mixOf(rc, 'trapLines'), (r, id) => {
      const t = g.trapLine;
      const len = Math.min(rows, r.int(t.length[0], t.length[1]));
      const row0 = r.int(0, rows - len);
      const col = baseCol + r.int(0, CHUNK - 2);
      const open = gates(r, r.int(t.gates[0], t.gates[1]), [t.gateWidth, t.gateWidth], row0, row0 + len);
      // In a city the defenders keep their main road open: a gate on the boulevard, on the lane
      // (the user, Dec 6, 2026: the convoy "should stick to the main route, not use side streets").
      if (boulevardRows(seed, col, rows, rc)) {
        const g0 = Math.round(laneAt(seed, col + 1, rows, rc) - t.gateWidth / 2);
        open.push([g0, g0 + t.gateWidth]);
      }
      return { kind: 'traps', id, col, rows: [row0, row0 + len], gates: open, trapGates: [], bunkers: [] };
    });
    each('mines', mixOf(rc, 'minefields'), (r, id) => ({ kind: 'mines', id, col: anyCol(r), row: r.range(0, rows), r: r.range(g.minefield.radius[0], g.minefield.radius[1]) }));
  }
  // Country roads last, so the features above keep their ids (and with them their layouts).
  const road = ROADS[rc.biome.id];
  const at = roadKnots(seed, ci, rows, rc);
  if (at) out.push({ kind: 'road', id: 300 + out.length, col0: baseCol, knotCol: at.k * ROAD_KNOT, knots: at.knots, cross: null, width: road.width, style: road.style, cars: road.cars });
  each('crossRoad', mixOf(rc, 'crossRoads'), (r, id) => {
    const col = baseCol + r.int(1, CHUNK - 2);
    let span: [number, number] = [0, rows];
    if (r.chance(0.5)) {
      const len = r.int(g.road.crossMin, rows - 3);
      span = r.chance(0.5) ? [0, len] : [rows - len, rows];
    }
    return { kind: 'road', id, col0: col, knotCol: col, knots: null, cross: { col, rows: span }, width: 1, style: road.style, cars: road.cars };
  });
  return out;
}

/** Columns between the winding road's knots. */
const ROAD_KNOT = TERRAIN_GEN.road.knotChunks * CHUNK;

/** Whether the stretch between knots `k` and `k + 1` has a country road (the same all along a stretch). */
function roadHas(seed: number, k: number, rc: Resolved): boolean {
  const stretch = Math.floor((k * TERRAIN_GEN.road.knotChunks) / TERRAIN_GEN.road.stretch);
  return cellNoise(seed, stretch, 0, ART_SALT.road) < Math.min(1, mixOf(rc, 'roads'));
}

/**
 * The country road's row at knot `k` (column `k * ROAD_KNOT`): within `swing` of mid-field with a
 * road either side; past a side of the field where it comes in or leaves.
 */
function roadKnot(seed: number, k: number, rows: number, rc: Resolved): number {
  if (roadHas(seed, k - 1, rc) && roadHas(seed, k, rc)) return rows / 2 + (cellNoise(seed, k, 1, ART_SALT.road) * 2 - 1) * TERRAIN_GEN.road.swing;
  return cellNoise(seed, k, 2, ART_SALT.road) < 0.5 ? -2 : rows + 1;
}

/** The knots either side of a chunk's stretch of road, and the column of the first. */
function roadKnots(seed: number, ci: number, rows: number, rc: Resolved): { k: number; knots: [number, number] } | null {
  const k = Math.floor((ci * CHUNK) / ROAD_KNOT);
  return roadHas(seed, k, rc) ? { k, knots: [roadKnot(seed, k, rows, rc), roadKnot(seed, k + 1, rows, rc)] } : null;
}

/** The winding road's center row at a (fractional) column (eased between the knots). */
function roadCenterAt(knotCol: number, [a, b]: [number, number], col: number): number {
  const t = Math.max(0, Math.min(1, (col - knotCol) / ROAD_KNOT));
  return a + ((b - a) * (1 - Math.cos(Math.PI * t))) / 2;
}

/** Whether a country road covers a cell. Each column covers the rows to the next one's, so it never breaks. */
function onRoad(f: Road, col: number, row: number): boolean {
  if (f.cross) return col === f.cross.col && row >= f.cross.rows[0] && row < f.cross.rows[1];
  if (col < f.col0 || col >= f.col0 + CHUNK) return false;
  const y0 = roadCenterAt(f.knotCol, f.knots!, col);
  const y1 = roadCenterAt(f.knotCol, f.knots!, col + 1);
  const pad = (f.width - 1) / 2;
  return row >= Math.round(Math.min(y0, y1) - pad) && row <= Math.round(Math.max(y0, y1) + pad);
}

/** The row a chunk's winding road crosses a column at, or null (none, or off the field). */
function roadRowAt(seed: number, col: number, rows: number, rc: Resolved): number | null {
  const ci = Math.floor(col / CHUNK);
  const at = roadKnots(seed, ci, rows, rc);
  if (!at) return null;
  const row = Math.round(roadCenterAt(at.k * ROAD_KNOT, at.knots, col + 0.5) - 0.5);
  return row >= 0 && row < rows ? row : null;
}

/** Splits [0, n) into blocks of a drawn size with one-tile streets between them: the streets. */
function streetLines(rng: Rng, n: number, size: readonly [number, number]): Set<number> {
  const out = new Set<number>();
  if (n < size[0] + 2) return out;
  for (let i = rng.int(size[0], size[1]); i < n - 1; i += 1 + rng.int(size[0], size[1])) out.add(i);
  return out;
}

/** [start, end) runs of [0, n) between the streets. */
function blockRuns(n: number, streets: Set<number>): [number, number][] {
  const out: [number, number][] = [];
  let a = 0;
  for (let i = 0; i <= n; i++) {
    if (i === n || streets.has(i)) {
      if (i > a) out.push([a, i]);
      a = i + 1;
    }
  }
  return out;
}

const street = (style: RoadStyle, car: boolean): Lot => ({ mat: car ? 'car' : 'road', art: { kind: 'road', style } });

/** A tree species from a biome's mix. */
function treeOf(rc: Resolved, u: number): TreeId {
  return weighted(TREES[rc.biome.id], u);
}

/**
 * A settlement's lots (SPEC §4.6 "Settlements"), on a stream of its own: streets cut it into blocks
 * (and a city's avenue runs through along the lane), landmarks go in the biggest block they fit,
 * and the rest is packed with the biome's structures and open lots, each where its footprint fits.
 */
function layoutTown(seed: number, ci: number, f: Town, fieldRows: number, rc: Resolved): (Lot | null)[] {
  const rng = new Rng(hashSeed(seed, ci, f.id, ART_SALT.town));
  const g = TERRAIN_GEN.settlement;
  const kind = g[f.setting];
  const plan = SETTLEMENTS[rc.biome.id][f.setting];
  const city = TERRAIN_GEN.city;
  // A district's streets: a cross street at its head (so every district is cut off from the last
  // by a side road) and more inside it, and the city's own rows for the streets along the field.
  const cross = f.district ? new Set([0, ...[...streetLines(rng, f.cols - 1, city.blockCols)].map((dc) => dc + 1)]) : streetLines(rng, f.cols, kind.blockCols);
  const along = f.district ? cityStreets(seed, f.rows) : streetLines(rng, f.rows, kind.blockRows);
  // Its first cross street is sometimes a main road: two tiles of road with a planted median between.
  const main = f.district && !cross.has(1) && !cross.has(2) && !cross.has(3) && rng.chance(city.mainCross);
  if (main) cross.add(1).add(2);
  const rails = f.district ? railRows(seed, ci, fieldRows, rc) : [];
  // A line along the field with two tracks has gravel between them.
  const between = rails.length === 2 ? rails[0]! + 1 : -1;
  // A line across the field takes the place of a cross street: one track, or two with gravel between.
  const railCols = new Map<number, 'rail' | 'ballast'>();
  if (f.district && f.setting === 'city' && rng.chance(city.crossRail)) {
    const spots = [...cross].filter((dc) => dc >= 4 && dc + 2 < f.cols);
    if (spots.length > 0) {
      const c = rng.pick(spots);
      railCols.set(c, 'rail');
      if (rng.chance(city.twinRail)) {
        railCols.set(c + 1, 'ballast').set(c + 2, 'rail');
        cross.add(c + 1).add(c + 2);
      }
    }
  }
  const lots: (Lot | null | undefined)[] = new Array(f.cols * f.rows).fill(undefined);
  const at = (dc: number, dr: number) => dc * f.rows + dr;
  const LAWN: Lot = { mat: 'ground', art: { kind: 'lawn' } };
  /** A street tree: a wood's tile, standing in mown grass. */
  const tree = (): Lot => ({ mat: 'forest', art: { kind: 'tree', species: rc.biome.id === 'desert' ? 'palm' : treeOf(rc, rng.next()), lawn: true } });
  /** Planting in a regular rhythm: a tree on every other tile (`k`), grass between. */
  const planted = (k: number): Lot => (k % 2 === 0 ? tree() : LAWN);
  const lanes: number[] = [];
  const avenues: number[] = [];
  // A median only where it runs at least two tiles between cross streets (a lone tile reads as a planter in the road).
  const run = (dc: number) => {
    let n = 1;
    for (let c = dc - 1; c >= 0 && !cross.has(c) && !railCols.has(c); c--) n++;
    for (let c = dc + 1; c < f.cols && !cross.has(c) && !railCols.has(c); c++) n++;
    return n;
  };
  for (let dc = 0; dc < f.cols; dc++) {
    const col = f.col0 + dc;
    lanes[dc] = laneAt(seed, col + 0.5, fieldRows, rc);
    const band = boulevardRows(seed, col, fieldRows, rc);
    const width = (avenues[dc] = band ? band[1] - band[0] + 1 : 0);
    const line = railCols.get(dc);
    // Its cross-section, by width (`boulevardPlan`): which of its rows are median, and whether it has verges.
    const plan = boulevardPlan(width);
    const green = f.district && !cross.has(dc) && run(dc) >= 2;
    for (let dr = 0; dr < f.rows; dr++) {
      const row = f.row0 + dr;
      const k = band ? row - band[0] : -1;
      // A rail line along the field keeps its bed: nothing is built on it (`paintColumn` lays it).
      if (rails.includes(row)) lots[at(dc, dr)] = null;
      else if (line === 'rail') lots[at(dc, dr)] = { mat: 'rail', art: { kind: 'rail', across: true } };
      else if (row === between && !cross.has(dc)) lots[at(dc, dr)] = { mat: 'ballast' };
      else if (band && k >= 0 && k < width) {
        // The boulevard: a planted median down the middle where it's broad, a planted verge along
        // each curb where it's broadest, and cars parked at the curbs otherwise. Both stop at
        // every cross street.
        const curb = k === 0 || k === width - 1;
        if (green && plan.median.includes(k)) lots[at(dc, dr)] = planted(col + k);
        else if (green && plan.verge && curb) lots[at(dc, dr)] = planted(col + 1);
        else lots[at(dc, dr)] = street('avenue', curb && !plan.verge && rng.chance(city.edgeCars));
      } else if (line === 'ballast') lots[at(dc, dr)] = { mat: 'ballast' };
      else if (main && dc === 1 && !along.has(dr)) lots[at(dc, dr)] = planted(dr);
      // A street along the field that would run right beside the boulevard is its pavement instead
      // (two roads side by side read as one road with two sets of markings).
      else if (band && !cross.has(dc) && along.has(dr) && (k === -1 || k === width)) lots[at(dc, dr)] = street('plaza', false);
      else if (cross.has(dc) || along.has(dr)) lots[at(dc, dr)] = street(main && dc <= 2 ? 'cross' : 'street', !(cross.has(dc) && along.has(dr)) && rng.chance(kind.cars));
    }
    // A strip one tile deep between the boulevard and a street (or the field's edge) is pavement,
    // not a row of one-tile houses.
    if (f.district && band) {
      for (const [dr, out] of [[band[0] - 1 - f.row0, -1], [band[1] + 1 - f.row0, 1]] as const) {
        if (dr < 0 || dr >= f.rows || lots[at(dc, dr)] !== undefined) continue;
        const beyond = dr + out;
        if (beyond < 0 || beyond >= f.rows || lots[at(dc, beyond)] !== undefined || along.has(beyond)) lots[at(dc, dr)] = street('plaza', false);
      }
    }
  }
  /** Whether a run of cells keeps `city.volatileClear` rows clear of the lane's edge: where explosives may stand. */
  const offLane = (dc0: number, dc1: number, dr0: number, dr1: number) => {
    const clear = TERRAIN_GEN.laneWidth / 2 + city.volatileClear;
    for (let dc = dc0; dc < dc1; dc++) for (const dr of [dr0, dr1 - 1]) if (Math.abs(f.row0 + dr + 0.5 - lanes[dc]!) < clear) return false;
    return true;
  };
  // The train's cars standing on the district's lines, off the boulevard.
  if (f.district && f.setting === 'city') {
    const sidings: NonNullable<Town['sidings']> = [];
    const clearOf = (dc: number, dr: number) => Math.abs(f.row0 + dr + 0.5 - lanes[dc]!) >= avenues[dc]! / 2 + 1;
    if (rails.length > 0 && rng.chance(city.siding)) {
      const dr = rng.pick(rails) - f.row0;
      const dc0 = rng.int(3, f.cols - 7);
      const n = rng.int(1, 2);
      const group: NonNullable<Town['sidings']> = [];
      for (let k = 0; k < n; k++) {
        const dc = dc0 + k * 3;
        if ([dc, dc + 1, dc + 2].every((c) => clearOf(c, dr) && !railCols.has(c))) group.push({ col: f.col0 + dc + 1, row: f.row0 + dr, across: false });
      }
      // Two placed and both kept stand together: one of each kind. No draw: the layout's stream is untouched.
      if (group.length === 2) group.forEach((s, k) => (s.pair = k as 0 | 1));
      sidings.push(...group);
    }
    const lines = [...railCols].filter(([, kind]) => kind === 'rail').map(([dc]) => dc);
    if (lines.length > 0 && rng.chance(city.siding)) {
      const dc = rng.pick(lines);
      const spots: number[] = [];
      for (let dr = 1; dr + 2 < f.rows; dr++) if ([dr, dr + 1, dr + 2].every((r) => clearOf(dc, r) && !rails.includes(f.row0 + r))) spots.push(dr);
      if (spots.length > 0) sidings.push({ col: f.col0 + dc, row: f.row0 + rng.pick(spots) + 1, across: true });
    }
    f.sidings = sidings;
  }
  const fits = (dc: number, dr: number, cols: number, rows: number, b: [number, number, number, number]) => {
    if (dc + cols > b[1] || dr + rows > b[3]) return false;
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) if (lots[at(dc + i, dr + j)] !== undefined) return false;
    return true;
  };
  let placed = 0;
  const place = (id: StructureId, dc: number, dr: number) => {
    const d = STRUCTURES[id];
    const style = rng.int(0, d.styles - 1);
    const uid = hashSeed(seed, ci, f.id, placed++);
    for (let i = 0; i < d.cols; i++) {
      for (let j = 0; j < d.rows; j++) {
        lots[at(dc + i, dr + j)] = { mat: d.mat ?? 'building', art: { kind: 'structure', id, style, cols: d.cols, rows: d.rows, dc: i, dr: j, uid } };
      }
    }
  };
  // Blocks: [c0, c1, r0, r1), biggest first for landmarks.
  const blocks: [number, number, number, number][] = [];
  for (const [c0, c1] of blockRuns(f.cols, cross)) for (const [r0, r1] of blockRuns(f.rows, along)) blocks.push([c0, c1, r0, r1]);
  // A city gives some whole blocks over to a park, a paved square, or a car park.
  if (f.district && f.setting === 'city') {
    for (const b of blocks) {
      const u = rng.next();
      const open: OpenLot | 'fuel' | null =
        u < city.park ? 'park' : u < city.park + city.square ? 'plaza' : u < city.park + city.square + city.carPark ? 'lot' : u < city.park + city.square + city.carPark + city.fuelYard ? 'fuel' : null;
      if (!open || (open === 'fuel' && !offLane(b[0], b[1], b[2], b[3]))) continue;
      for (let dc = b[0]; dc < b[1]; dc++) {
        for (let dr = b[2]; dr < b[3]; dr++) {
          if (lots[at(dc, dr)] !== undefined) continue;
          const inner = dc > b[0] && dc < b[1] - 1 && dr > b[2] && dr < b[3] - 1;
          // A fuel yard: tanks two apart on paving, so one going up takes the rest (as in a tank farm).
          if (open === 'fuel') lots[at(dc, dr)] = (dc - b[0]) % 2 === 0 && (dr - b[2]) % 2 === 0 ? { mat: 'fuelTank' } : street('lot', false);
          // A square is planted inside its paving.
          else lots[at(dc, dr)] = open === 'plaza' && inner ? planted(dc + dr) : openLot(open, rc, rng);
        }
      }
    }
  }
  const bySize = [...blocks].sort((a, b) => (b[1] - b[0]) * (b[3] - b[2]) - (a[1] - a[0]) * (a[3] - a[2]));
  for (const [id, chance] of Object.entries(plan.landmarks ?? {}) as [StructureId, number][]) {
    if (!rng.chance(chance)) continue;
    const d = STRUCTURES[id];
    found: for (const b of bySize) {
      // Centered in the block where it can be (a landmark faces its square).
      const dc = b[0] + Math.floor((b[1] - b[0] - d.cols) / 2);
      const dr = b[2] + Math.floor((b[3] - b[2] - d.rows) / 2);
      for (const [c, r] of [[dc, dr], [b[0], b[2]]] as const) {
        if (fits(c, r, d.cols, d.rows, b)) {
          place(id, c, r);
          break found;
        }
      }
    }
  }
  for (const b of blocks) {
    for (let dc = b[0]; dc < b[1]; dc++) {
      for (let dr = b[2]; dr < b[3]; dr++) {
        if (lots[at(dc, dr)] !== undefined) continue;
        const options: Partial<Record<StructureId | OpenLot, number>> = {};
        for (const [k, w] of Object.entries(plan.lots) as [StructureId | OpenLot, number][]) {
          const d = k in STRUCTURES ? STRUCTURES[k as StructureId] : null;
          // Weights are shares of the built-up area: a big structure wins wherever it fits.
          if (!d) options[k] = w;
          // An explosive one only where it stands clear of the lane.
          else if (fits(dc, dr, d.cols, d.rows, b) && (!d.mat || offLane(dc, dc + d.cols, dr, dr + d.rows))) options[k] = w * d.cols * d.rows;
        }
        const pick = weighted(options, rng.next());
        if (pick in STRUCTURES) {
          place(pick as StructureId, dc, dr);
          continue;
        }
        lots[at(dc, dr)] = openLot(pick as OpenLot, rc, rng);
      }
    }
  }
  return lots.map((l) => l ?? null);
}

/** An unbuilt lot: a park's tree, a car park's bay (maybe with a car in it), a square's paving, a garden, or nothing. */
function openLot(open: OpenLot, rc: Resolved, rng: Rng): Lot | null {
  if (open === 'park') return { mat: 'forest', art: { kind: 'tree', species: rc.biome.id === 'desert' ? 'palm' : treeOf(rc, rng.next()) } };
  if (open === 'lot') return street('lot', rng.chance(TERRAIN_GEN.settlement.lotCars));
  if (open === 'plaza') return street('plaza', false);
  return open === 'garden' ? { mat: 'farmland' } : null;
}

/** The rows of a city's streets along the field: the same the whole way, so they run on from district to district. */
function cityStreets(seed: number, rows: number): Set<number> {
  return streetLines(new Rng(hashSeed(seed, rows, ART_SALT.cityRows)), rows, TERRAIN_GEN.city.blockRows);
}

/**
 * How wide the road down the lane is at a column (whole tiles; 0 outside a city): a city's
 * boulevard keeps one width through a district and changes at the cross street at the district's
 * head, `city.narrow` of them at its narrowest and the rest spread up to its broadest.
 */
function avenueWidth(seed: number, col: number, rc: Resolved): number {
  if (!rc.approach?.district) return 0;
  const c = TERRAIN_GEN.city;
  const [lo, hi] = c.boulevard;
  const u = cellNoise(seed, Math.floor(col / CHUNK), 0, ART_SALT.boulevard);
  return u < c.narrow ? lo : Math.min(hi, lo + 1 + Math.floor(((u - c.narrow) / (1 - c.narrow)) * (hi - lo)));
}

/**
 * The rows the boulevard covers at a column, first and last (null outside a city): its width,
 * about the lane's center, on whole rows, so both its curbs step together as the lane drifts.
 */
function boulevardRows(seed: number, col: number, rows: number, rc: Resolved): [number, number] | null {
  const w = avenueWidth(seed, col, rc);
  if (w === 0) return null;
  const lo = Math.max(0, Math.min(rows - w, Math.round(laneAt(seed, col + 0.5, rows, rc) - w / 2)));
  return [lo, lo + w - 1];
}

/**
 * A boulevard's cross-section by its width, as rows counted from its first: 5 is two lanes, a
 * median, two lanes; 6 has a median two tiles wide; 7 has a planted verge along each curb as well.
 * At 4 it's road from curb to curb ("just big enough").
 */
function boulevardPlan(width: number): { median: number[]; verge: boolean } {
  if (width >= 7) return { median: [3], verge: true };
  if (width === 6) return { median: [2, 3], verge: false };
  return { median: width === 5 ? [2] : [], verge: false };
}

/**
 * A farm's yard (SPEC §4.6 "Settlements"), on a stream of its own: in a corner inside the hedges,
 * a barn, the farmhouse, maybe a silo, on open ground (the crops stop short of them). Null if the field is too small for one.
 */
function layoutYard(seed: number, ci: number, f: Block): Block['yard'] | null {
  const g = TERRAIN_GEN.farm;
  const rng = new Rng(hashSeed(seed, ci, f.id, ART_SALT.yard));
  const cols = 3;
  const rows = Math.min(3, f.rows - 2);
  if (!rng.chance(g.yard) || f.cols < cols + 2 || rows < 2) return null;
  const col0 = rng.chance(0.5) ? f.col0 + 1 : f.col0 + f.cols - 1 - cols;
  const row0 = rng.chance(0.5) ? f.row0 + 1 : f.row0 + f.rows - 1 - rows;
  const lots: (Lot | undefined)[] = new Array(cols * rows).fill(undefined);
  const at = (dc: number, dr: number) => dc * rows + dr;
  let placed = 0;
  const put = (id: StructureId, dc: number, dr: number) => {
    const d = STRUCTURES[id];
    const style = rng.int(0, d.styles - 1);
    const uid = hashSeed(seed, ci, f.id, ART_SALT.yard, placed++);
    for (let i = 0; i < d.cols; i++) for (let j = 0; j < d.rows; j++) lots[at(dc + i, dr + j)] = { mat: 'building', art: { kind: 'structure', id, style, cols: d.cols, rows: d.rows, dc: i, dr: j, uid } };
  };
  const free = (id: StructureId): [number, number][] => {
    const d = STRUCTURES[id];
    const out: [number, number][] = [];
    for (let dc = 0; dc + d.cols <= cols; dc++) {
      for (let dr = 0; dr + d.rows <= rows; dr++) {
        let ok = true;
        for (let i = 0; i < d.cols; i++) for (let j = 0; j < d.rows; j++) if (lots[at(dc + i, dr + j)]) ok = false;
        if (ok) out.push([dc, dr]);
      }
    }
    return out;
  };
  for (const id of ['barn', 'farmhouse', ...(rng.chance(g.silos) ? (['silo'] as const) : [])] as StructureId[]) {
    const spots = free(id);
    if (spots.length) put(id, ...spots[rng.int(0, spots.length - 1)]!);
  }
  return { col0, row0, cols, rows, lots: lots.map((l) => l ?? { mat: 'ground' }) };
}

/**
 * Whether a cell is one of a Breach fortress's armed positions: the pit a gun stands in. Rock never
 * claims it (a gun on a rock tile couldn't be hit by anything fired straight), though it may stand
 * all round it: such a position gets a gun that lobs (`MODES.breach.fortress.howitzer`).
 */
function inEmbrasure(f: Feature, col: number, row: number): boolean {
  return f.kind === 'fort' && !!f.embrasures && col === f.col && inRanges(f.embrasures, row);
}

/** Whether a cell is on a fortress's command post pad (Decapitation, SPEC §3). */
function inKeep(f: Defense, col: number, row: number): boolean {
  const k = f.keep;
  return !!k && col >= k.col && col < k.col + DIRECTIVE.keep.cols && row >= k.rows[0] && row < k.rows[1];
}

/**
 * A Breach fortress (SPEC §4.4): a fortified line like any other (wall, gates, bunkers behind, a trap
 * belt in front), whose wall also holds `guns` armed positions, each in a two-row gap of its own;
 * a gate may open right beside a gun, which then covers it.
 */
function fortressFeature(r: Rng, id: number, spec: FortressSpec, rows: number): Defense {
  const f = TERRAIN_GEN.fortLine;
  // The wall is laid out across the field as a sequence of guns (two rows each) and gates, with
  // stretches of wall between. Gates narrow, then guns drop, only if the field is too narrow for all of them.
  const widths = Array.from({ length: spec.gates }, () => r.int(spec.gateWidth[0], spec.gateWidth[1]));
  let guns = spec.guns;
  const used = () => 2 * guns + widths.reduce((a, b) => a + b, 0);
  while (used() > rows - 2 && widths.some((w) => w > 3)) widths[widths.indexOf(Math.max(...widths))]!--;
  while (used() > rows - 2 && guns > 1) guns--;
  // Each gate goes in its own slot between guns (or at an end).
  const slots = new Set<number>();
  while (slots.size < Math.min(widths.length, guns + 1)) slots.add(r.int(0, guns));
  const items: { gate: boolean; len: number }[] = [];
  let g = 0;
  for (let slot = 0; slot <= guns; slot++) {
    if (slots.has(slot)) items.push({ gate: true, len: widths[g++]! });
    if (slot < guns) items.push({ gate: false, len: 2 });
  }
  // The rows left over are wall, cut into a stretch before each item and one after the last.
  const spare = rows - items.reduce((a, it) => a + it.len, 0);
  const cuts = Array.from({ length: items.length }, () => r.int(0, spare)).sort((a, b) => a - b);
  const wallGates: [number, number][] = [];
  const embrasures: [number, number][] = [];
  let row = 0;
  items.forEach((it, i) => {
    row += cuts[i]! - (cuts[i - 1] ?? 0);
    (it.gate ? wallGates : embrasures).push([row, row + it.len]);
    row += it.len;
  });
  const trapGates = gates(r, r.int(f.gates[0], f.gates[1]), f.gateWidth, 0, rows);
  const bunkers: number[] = [];
  const nb = r.int(f.bunkers[0], f.bunkers[1]);
  for (let i = 0; i < nb; i++) bunkers.push(r.int(1, rows - 2));
  return { kind: 'fort', id, col: spec.col, rows: [0, rows], gates: wallGates, trapGates, bunkers, embrasures };
}

/**
 * Center row of the guaranteed lane at a column (SPEC §4.2: there is always a way forward).
 * Linear between per-knot hashed offsets, so it depends only on (seed, col) and drifts at most
 * 2 × amplitude / knot spacing rows per column, well within the Behemoth's steering.
 */
export function laneCenter(seed: number, col: number, rows: number, amplitude: number = TERRAIN_GEN.laneAmplitude): number {
  const g = TERRAIN_GEN;
  const amp = Math.max(0, Math.min(amplitude, (rows - g.laneWidth) / 2));
  const k = Math.floor(col / g.laneKnotCols);
  const t = col / g.laneKnotCols - k;
  const knot = (i: number) => (cellNoise(seed, i, 0, 0x1a7e) * 2 - 1) * amp;
  return rows / 2 + knot(k) + (knot(k + 1) - knot(k)) * t;
}

/**
 * The lane's center for a recipe: `laneCenter`, pushed over to the wide side of an armored train's
 * line where there is one, so the way forward never runs down the track.
 */
function laneAt(seed: number, col: number, rows: number, rc: Resolved): number {
  const base = laneCenter(seed, col, rows, rc.approach?.laneAmplitude);
  // (An armored train's battle has its own rule for the lane, city or not.)
  if (!rc.line) return rc.shapes ? heldAtRivers(seed, col, rows, rc, base) : base;
  const g = TERRAIN_GEN;
  const line = lineAt(seed, Math.floor(col), rows, rc);
  const half = g.laneWidth / 2;
  // Above the line while it's on the low rows, below it on the high ones; through a crossover it
  // slides from one to the other, and crosses the line where the line is underground.
  const above = Math.min(rows - half, Math.max(base, line + g.railLine.laneGap));
  const below = Math.max(half, Math.min(base, line - g.railLine.laneGap));
  return above + ((below - above) * (lineLean(seed, col, rc) + 1)) / 2;
}

/**
 * A city's lane holds its row across a river (SPEC §4.6): for `city.bridgeFlat` columns either
 * side of the river's middle it stays where it is there, so the boulevard runs straight onto its
 * bridge and off it, and it eases back to its own course no faster than `city.bridgeSlope` rows a
 * column. (As an armored train's line does at its bridges, `lineAt`.)
 */
function heldAtRivers(seed: number, col: number, rows: number, rc: Resolved, base: number): number {
  const m = rc.shapes!;
  if (m.seed !== seed || m.rows !== rows) {
    m.seed = seed;
    m.rows = rows;
    m.memo.clear();
  }
  const c = TERRAIN_GEN.city;
  let lane = base;
  let nearest = Infinity;
  const ci = Math.floor(col / CHUNK);
  for (let k = ci - 2; k <= ci + 2; k++) {
    let rv = m.memo.get(k);
    if (rv === undefined) m.memo.set(k, (rv = k < 0 ? null : riverShape(seed, k, rows, rc)));
    if (!rv) continue;
    const d = Math.abs(col - rv.col);
    if (d >= nearest) continue;
    nearest = d;
    const held = laneCenter(seed, rv.col, rows, rc.approach?.laneAmplitude);
    const give = Math.max(0, d - c.bridgeFlat) * c.bridgeSlope;
    lane = held + Math.max(-give, Math.min(give, base - held));
  }
  return lane;
}

/** Which side of the field an armored train's line starts down: -1 the low rows, 1 the high. */
function lineSide(seed: number): 1 | -1 {
  return hashSeed(seed, 0x11e5) & 1 ? 1 : -1;
}

/**
 * Where the line is across the field at a column: -1 on its low-row course, 1 on its high-row one,
 * and in between through a crossover (`RailLineSpec.crossovers`), where it runs straight from one
 * to the other over `railLine.crossover.cols` columns.
 */
function lineLean(seed: number, col: number, rc: Resolved): number {
  let lean: number = lineSide(seed);
  const half = TERRAIN_GEN.railLine.crossover.cols / 2;
  for (const x of rc.line?.spec.crossovers ?? []) {
    if (col >= x + half) lean = -lean;
    else if (col > x - half) return lean * (1 - (col - (x - half)) / half);
  }
  return lean;
}

/** Which side of the field the line is on at a column (-1 the low rows, 1 the high): its narrow side there. */
function lineSideAt(seed: number, col: number, rc: Resolved): 1 | -1 {
  return lineLean(seed, col + 0.5, rc) < 0 ? -1 : 1;
}

/**
 * The tunnel a column is in, or null: the middle of a crossover (`railLine.crossover.under` of
 * the way either side of its center), where the line passes under the lane. `c0`..`c1` are its
 * columns; a portal stands over the line for `crossover.portal` columns at each end, and between
 * them the ground over it is whatever the battlefield has there.
 */
function tunnelAt(col: number, rc: Resolved): Tunnel | null {
  const g = TERRAIN_GEN.railLine.crossover;
  const reach = (g.cols / 2) * g.under;
  for (const x of rc.line?.spec.crossovers ?? []) {
    // The columns whose centers are within `reach` of it.
    if (Math.abs(col + 0.5 - x) < reach) return { c0: Math.floor(x - reach - 0.5) + 1, c1: Math.ceil(x + reach - 0.5) - 1 };
  }
  return null;
}

/**
 * The line's own course (a fractional row) at a column, before rivers level it: its mean row plus a
 * wander between knots, level through the station at the start.
 */
function lineBase(seed: number, col: number, rows: number, rc: Resolved): number {
  const g = TERRAIN_GEN.railLine;
  // Its two courses and its knots sit on tile centers, so between two knots the course crosses each
  // row boundary once (a course hovering on a boundary would jog the track back and forth).
  const low = Math.floor(rows * g.meanRow) + 0.5;
  const high = Math.floor(rows * (1 - g.meanRow)) + 0.5;
  const mean = (low + high) / 2 + (lineLean(seed, col, rc) * (high - low)) / 2;
  const k = Math.floor(col / g.knotCols);
  const t = col / g.knotCols - k;
  // No wander through the station, or into and out of a crossover (it runs straight across).
  const level = (c: number) => c <= g.levelCols || (rc.line?.spec.crossovers ?? []).some((x) => Math.abs(c - x) <= g.crossover.cols / 2 + g.knotCols);
  const knot = (i: number) => (level(i * g.knotCols) ? 0 : Math.round((cellNoise(seed, i, 1, 0x11e5) * 2 - 1) * g.wander));
  return Math.max(g.edge + 0.5, Math.min(rows - g.edge - 0.5, mean + knot(k) + (knot(k + 1) - knot(k)) * t));
}

/** Where the line meets a river: the column of the river's center there, and the line's row (a tile's center). */
function lineCrossing(seed: number, rv: River, rows: number, rc: Resolved): { col: number; row: number } {
  const col = riverCenter(rv, lineBase(seed, rv.col, rows, rc), rows);
  return { col, row: Math.floor(lineBase(seed, col, rows, rc)) + 0.5 };
}

/**
 * The line's course at a column (a fractional row; its tile is the floor): its own course, held
 * level `riverFlat` columns either side of each river it crosses (its bridge), and bending back to
 * its own course from there. The nearest river has the last word.
 */
function lineAt(seed: number, col: number, rows: number, rc: Resolved): number {
  const L = rc.line!;
  if (L.seed !== seed || L.rows !== rows) {
    L.seed = seed;
    L.rows = rows;
    L.memo.clear();
  }
  const known = L.memo.get(col);
  if (known !== undefined) return known;
  const g = TERRAIN_GEN.railLine;
  let v = lineBase(seed, col + 0.5, rows, rc);
  const ci = Math.floor(col / CHUNK);
  const near: { d: number; row: number }[] = [];
  for (let c = ci - 2; c <= ci + 2; c++) {
    const rv = riverShape(seed, c, rows, rc);
    if (!rv) continue;
    const x = lineCrossing(seed, rv, rows, rc);
    near.push({ d: Math.abs(col + 0.5 - x.col), row: x.row });
  }
  near.sort((a, b) => b.d - a.d);
  for (const n of near) {
    const cone = Math.max(0, n.d - g.riverFlat) * g.riverSlope;
    v = Math.max(n.row - cone, Math.min(n.row + cone, v));
  }
  L.memo.set(col, v);
  return v;
}

/** The row of the train's track tile at a column (the line's second track is `lineSpan` away). */
function lineRowOf(seed: number, col: number, rows: number, rc: Resolved): number {
  return Math.floor(lineAt(seed, col, rows, rc));
}

/**
 * The rows the whole line takes up at a column, beside a track row `row` (inclusive): the train's
 * track, the gravel, and the second track `railLine.twin` rows off on the narrow side there.
 */
function lineSpan(seed: number, col: number, row: number, rc: Resolved): [number, number] {
  const other = row + lineSideAt(seed, col, rc) * TERRAIN_GEN.railLine.twin;
  return [Math.min(row, other), Math.max(row, other)];
}

/**
 * What the line paints in a column: the rows of the train's track (one, or the run that joins it
 * to the column behind where two rivers' level stretches meet), and whether the station's platforms
 * and building stand beside the line here.
 */
function lineColumn(seed: number, col: number, rows: number, rc: Resolved): { row: number; lo: number; hi: number; side: 1 | -1; platform: boolean; hall: boolean } {
  const st = TERRAIN_GEN.railLine.station;
  const row = lineRowOf(seed, col, rows, rc);
  const prev = lineRowOf(seed, col - 1, rows, rc);
  const lo = row - prev >= 2 ? prev + 1 : row;
  const hi = prev - row >= 2 ? prev - 1 : row;
  const at = col - st.col;
  return { row, lo, hi, side: lineSideAt(seed, col, rc), platform: at >= 0 && at < st.cols, hall: at >= 2 && at < st.cols - 2 && at % st.gap !== 0 };
}

/**
 * How a line tile is drawn (`Tile.links`), on either track: a bridge tile that carries rails, or
 * which way the track bends into the next row ahead and out of the one behind (`BEND`).
 */
function lineLinks(seed: number, col: number, row: number, rows: number, rc: Resolved, mat: MaterialId): number {
  const r = lineRowOf(seed, col, rows, rc);
  const [a, b] = lineSpan(seed, col, r, rc);
  if (row < a || row > b) return 0;
  // A span's deck carries rails down its two edges; the gravel between the tracks bends with them.
  if (mat === 'railBridge') return row === a || row === b ? LINK.fwd : 0;
  const next = lineRowOf(seed, col + 1, rows, rc);
  const prev = lineRowOf(seed, col - 1, rows, rc);
  return (next === r + 1 ? BEND.aheadRight : next === r - 1 ? BEND.aheadLeft : 0) | (prev === r + 1 ? BEND.behindRight : prev === r - 1 ? BEND.behindLeft : 0);
}

/** What the railbed (the tile either side of the line) leaves as it is; anything else is cleared to open ground. */
const RAILBED_KEEPS: ReadonlySet<MaterialId> = new Set(['ground', 'road', 'farmland', 'crater', 'shallows', 'water', 'ice', 'thinIce', 'wadi', 'glass', 'railBridge', 'footbridge', 'track', 'tunnel']);

/**
 * A first row for a block `height` rows tall over columns [c0, c1] that keeps clear of the lane
 * (wherever it wanders over those columns), on a side picked at random; null if neither side has
 * room.
 */
function besideLane(seed: number, rows: number, rc: Resolved, rng: Rng, c0: number, c1: number, height: number): number | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (let c = c0; c <= c1; c++) {
    const lc = laneAt(seed, c + 0.5, rows, rc);
    lo = Math.min(lo, lc - TERRAIN_GEN.laneWidth / 2);
    hi = Math.max(hi, lc + TERRAIN_GEN.laneWidth / 2);
  }
  const above = Math.floor(lo) - height; // last first-row that fits before the lane
  const below = Math.ceil(hi); // first first-row past it
  const sides: [number, number][] = [];
  if (above >= 0) sides.push([0, above]);
  if (below + height <= rows) sides.push([below, rows - height]);
  if (sides.length === 0) return null;
  const [a, b] = sides[rng.int(0, sides.length - 1)]!;
  return rng.int(a, b);
}

function inLane(seed: number, col: number, row: number, rows: number, rc: Resolved): boolean {
  return Math.abs(row + 0.5 - laneAt(seed, col + 0.5, rows, rc)) < TERRAIN_GEN.laneWidth / 2;
}

/** Distance from point p to segment ab. */
function segmentDistance(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

const SOFT: ReadonlySet<MaterialId> = new Set(['ground', 'farmland']);
/**
 * What rock (outcrops, ridges, cliffs) never claims: towns and industrial buildings. Everything else
 * it paints over, so rock keeps the shape it would have on open ground (holes cut by rails or
 * defenses would leave notches a hull gets wedged in).
 */
const ROCK_SPARES: ReadonlySet<MaterialId> = new Set(['building', 'road', 'car', 'factory', 'fuelTank', 'fuelStation']);
/** What a country road runs over (it goes round everything else; rock, rivers, and towns paint over it). */
const ROAD_CLAIMS: ReadonlySet<MaterialId> = new Set(['ground', 'farmland', 'forest', 'hedgerow']);
const LAKE_CLAIMS: ReadonlySet<MaterialId> = new Set(['ground', 'forest', 'farmland', 'crater', 'snowdrift']);

/**
 * What a feature paints over a cell that currently holds `cur`, or null if it leaves the cell alone
 * (outside it, or a material it doesn't claim).
 */
function featurePaint(seed: number, ci: number, f: Feature, col: number, row: number, cur: MaterialId): MaterialId | null {
  const noise = cellNoise(seed, col, row, ci * 1000 + f.id);
  switch (f.kind) {
    case 'forest': {
      if (!SOFT.has(cur)) return null;
      const d = Math.hypot(col + 0.5 - f.col, row + 0.5 - f.row) / f.r;
      return d < 1 && noise > d * d * 0.85 ? 'forest' : null;
    }
    case 'rock': {
      if (ROCK_SPARES.has(cur)) return null;
      const d = segmentDistance(col + 0.5, row + 0.5, f.ax, f.ay, f.bx, f.by);
      // Mostly solid with a slightly ragged edge.
      return d < f.r * (0.8 + 0.4 * noise) ? 'rock' : null;
    }
    case 'town':
      return townLot(f, col, row)?.mat ?? null;
    case 'road': {
      if (!ROAD_CLAIMS.has(cur) || !onRoad(f, col, row)) return null;
      return noise < f.cars ? 'car' : 'road';
    }
    case 'craters': {
      if (!SOFT.has(cur) && cur !== 'forest') return null;
      const d = Math.hypot(col + 0.5 - f.col, row + 0.5 - f.row) / f.r;
      return d < 1 && noise < TERRAIN_GEN.craterField.density * (1 - d * 0.5) ? 'crater' : null;
    }
    case 'mines': {
      // Open ground only: a hidden mine is drawn as plain ground, so on crops it would show.
      if (cur !== 'ground') return null;
      const d = Math.hypot(col + 0.5 - f.col, row + 0.5 - f.row) / f.r;
      return d < 1 && noise < TERRAIN_GEN.minefield.density ? 'mine' : null;
    }
    case 'lake': {
      if (!LAKE_CLAIMS.has(cur)) return null;
      const d = Math.hypot((col + 0.5 - f.col) / f.rx, (row + 0.5 - f.row) / f.ry) + (noise - 0.5) * 0.25;
      if (d >= 1) return null;
      return d < TERRAIN_GEN.lake.core ? 'thinIce' : 'ice';
    }
    case 'dune': {
      // Long ridges blown across the field, ragged along their crests.
      if (cur !== 'ground') return null;
      const d = Math.hypot((col + 0.5 - f.col) / f.rx, (row + 0.5 - f.row) / f.ry);
      return d < 1 && noise > d * d * 0.5 ? 'dune' : null;
    }
    case 'blast': {
      // Whatever stood here is gone: glass at the heart, craters around it.
      const d = Math.hypot((col + 0.5 - f.col) / f.rx, (row + 0.5 - f.row) / f.ry) + (noise - 0.5) * 0.2;
      if (d >= 1) return null;
      if (d < TERRAIN_GEN.blastSite.core) return 'glass';
      return noise < 0.55 ? 'crater' : 'ground';
    }
    case 'wrecks': {
      if (!SOFT.has(cur) && cur !== 'crater') return null;
      const d = Math.hypot(col + 0.5 - f.col, row + 0.5 - f.row) / f.r;
      return d < 1 && noise < TERRAIN_GEN.wreckField.density ? 'wreck' : null;
    }
    case 'oilfield': {
      // Derricks on a loose grid, three tiles apart: each goes up on its own (a blast falls just
      // short of the next), unlike a tank farm.
      const dc = col - f.col0;
      const dr = row - f.row0;
      if (dc < 0 || dr < 0 || dc >= f.cols || dr >= f.rows || cur !== 'ground') return null;
      return dc % 3 === 1 && dr % 3 === 1 && noise < 0.8 ? 'derrick' : null;
    }
    case 'drift': {
      if (cur !== 'ground') return null;
      const d = Math.hypot((col + 0.5 - f.col) / f.rx, (row + 0.5 - f.row) / f.ry);
      return d < 1 && noise > d * d * 0.7 ? 'snowdrift' : null;
    }
    case 'hedge': {
      if (!SOFT.has(cur)) return null;
      const on = f.across ? col === f.col && row >= f.row && row < f.row + f.len : row === f.row && col >= f.col && col < f.col + f.len;
      return on && noise >= TERRAIN_GEN.hedgerow.gap ? 'hedgerow' : null;
    }
    case 'farm': {
      const dc = col - f.col0;
      const dr = row - f.row0;
      if (dc < 0 || dr < 0 || dc >= f.cols || dr >= f.rows || !SOFT.has(cur)) return null;
      const edge = dc === 0 || dr === 0 || dc === f.cols - 1 || dr === f.rows - 1;
      const yard = yardLot(f, col, row);
      if (yard) return yard.mat;
      return f.walled && edge && noise >= TERRAIN_GEN.farm.gap ? 'hedgerow' : 'farmland';
    }
    case 'factory': {
      // The hall, a road around it, and (walled) a compound wall with a gate front and back.
      const dc = col - f.col0;
      const dr = row - f.row0;
      const ring = f.walled ? 2 : 1;
      if (dc < -ring || dr < -ring || dc >= f.cols + ring || dr >= f.rows + ring) return null;
      if (dc >= 0 && dr >= 0 && dc < f.cols && dr < f.rows) return 'factory';
      const outer = dc === -2 || dr === -2 || dc === f.cols + 1 || dr === f.rows + 1;
      const gate = (dc === -2 || dc === f.cols + 1) && Math.abs(dr - (f.rows - 1) / 2) <= 1.5;
      return outer && !gate ? 'wall' : 'road';
    }
    case 'tanks': {
      const dc = col - f.col0;
      const dr = row - f.row0;
      if (dc < 0 || dr < 0 || dc >= 2 * f.cols - 1 || dr >= 2 * f.rows - 1) return null;
      return dc % 2 === 0 && dr % 2 === 0 ? 'fuelTank' : 'road';
    }
    case 'fort': {
      const g = TERRAIN_GEN.fortLine;
      if (col === f.col && f.embrasures && inRanges(f.embrasures, row)) return 'ground';
      if (col === f.col) return inRanges(f.gates, row) ? (cur === 'forest' || SOFT.has(cur) ? null : 'ground') : 'wall';
      if (col === f.col + g.bunkerBehind) return f.bunkers.includes(row) ? 'bunker' : null;
      // The command post's pad: paved, clearing whatever stood there.
      if (inKeep(f, col, row)) return 'road';
      if (col === f.col - g.trapsAhead || col === f.col - g.trapsAhead - 1) return (col + row) % 2 === 0 && !inRanges(f.trapGates, row) ? 'tankTrap' : null;
      return null;
    }
    case 'traps': {
      if (col !== f.col && col !== f.col + 1) return null;
      if (row < f.rows[0] || row >= f.rows[1]) return null;
      return (col + row) % 2 === 0 && !inRanges(f.gates, row) ? 'tankTrap' : null;
    }
  }
}

/** A settlement's lot at a cell, or null outside it (or an open yard). */
function townLot(f: Town, col: number, row: number): Lot | null {
  const dc = col - f.col0;
  const dr = row - f.row0;
  if (dc < 0 || dr < 0 || dc >= f.cols || dr >= f.rows) return null;
  return f.lots[dc * f.rows + dr] ?? null;
}

/** A farmyard's lot at a cell, or null outside it. */
function yardLot(f: Block, col: number, row: number): Lot | null {
  const y = f.yard;
  if (!y) return null;
  const dc = col - y.col0;
  const dr = row - y.row0;
  if (dc < 0 || dr < 0 || dc >= y.cols || dr >= y.rows) return null;
  return y.lots[dc * y.rows + dr] ?? null;
}

/**
 * How a feature draws a cell it just painted `mat` (cosmetic, SPEC §4.6 "Settlements"): a
 * structure's piece, a tree species, a road's surface; undefined for the plain look.
 */
function featureArt(seed: number, ci: number, f: Feature, col: number, row: number, mat: MaterialId, rc: Resolved): TileArt | undefined {
  switch (f.kind) {
    case 'town':
      return townLot(f, col, row)?.art;
    case 'farm':
      return yardLot(f, col, row)?.art;
    case 'road':
      return { kind: 'road', style: f.style };
    case 'forest': {
      // A wood is mostly one species, with others mixed in.
      const own = treeOf(rc, cellNoise(seed, ci, f.id, ART_SALT.trees));
      const species = cellNoise(seed, col, row, ART_SALT.trees) < 0.75 ? own : treeOf(rc, cellNoise(seed, col, row, ART_SALT.trees + 1));
      return { kind: 'tree', species };
    }
    case 'factory': {
      if (mat !== 'factory') return undefined;
      const style = hashSeed(seed, ci, f.id, ART_SALT.hall) % HALL_STYLES;
      return { kind: 'hall', style, cols: f.cols, rows: f.rows, dc: col - f.col0, dr: row - f.row0 };
    }
    default:
      return undefined;
  }
}

/**
 * A river crossing the whole field (SPEC §4.5), in tile units: shallows along both banks, a deep
 * channel between, fords (row ranges) that are shallow all the way across, and maybe a bridge.
 */
export interface River {
  /** Center column at the middle of the field. */
  col: number;
  amp: number;
  freq: number;
  phase: number;
  /** Columns the center shifts per row away from the middle of the field. */
  slant: number;
  /** Half the bank-to-bank width, and the width of the shallows along each bank. */
  half: number;
  bank: number;
  /** [first, end) rows of each ford. */
  fords: [number, number][];
  /** A bridge across it (rows it spans, and which kind), or null. */
  bridge: { rows: [number, number]; mat: MaterialId } | null;
  /** Rows of its footbridges (one row wide; troops only). */
  footbridges: number[];
  /** What it's made of (the biome's): the shallows and fords, and the channel. */
  shallows: MaterialId;
  channel: MaterialId;
}

/** Center column of a river at a (fractional) row. */
export function riverCenter(rv: River, row: number, rows: number): number {
  return rv.col + rv.amp * Math.sin(row * rv.freq + rv.phase) + rv.slant * (row - rows / 2);
}

/** Whether chunk `ci` rolled a river (before suppressing neighbors). */
function riverRoll(seed: number, ci: number, chance: number): boolean {
  return ci >= TERRAIN_GEN.riverFirstChunk && cellNoise(seed, ci, 0, 0x51fe) < chance;
}

/**
 * Whether chunk `ci` has a river: it rolled one and the chunk before doesn't have one. Worked out
 * forward from the first chunk that can have one, so a run of rolls alternates (river, none, river)
 * rather than suppressing itself.
 */
function hasRiver(seed: number, ci: number, rc: Resolved): boolean {
  const chance = Math.min(TERRAIN_GEN.riverMaxChance, mixOf(rc, 'rivers'));
  // An armored train's line forces a river in some chunks (it always crosses a bridge, SPEC §4.4).
  const forced = rc.line?.spec.rivers;
  // And none near a crossover: the line can't run level over a bridge while it's crossing the field.
  const clear = TERRAIN_GEN.railLine.crossover.cols / 2 + TERRAIN_GEN.railLine.riverFlat + CHUNK;
  const barred = (c: number) => (rc.line?.spec.crossovers ?? []).some((x) => (c + 1) * CHUNK > x - clear && c * CHUNK < x + clear);
  let prev = false;
  for (let c = TERRAIN_GEN.riverFirstChunk; c <= ci; c++) prev = !prev && !barred(c) && (riverRoll(seed, c, chance) || (forced?.includes(c) ?? false));
  return prev;
}

/**
 * The river whose center lies in chunk `ci`, or null. Drawn on its own random stream, so rivers
 * don't change the other features. Never in two neighboring chunks: a river spans at most about
 * 8 columns either side of its center, so rivers in chunks two apart never touch.
 */
export function chunkRiver(seed: number, ci: number, rows: number, recipe: TerrainRecipe = DEFAULT_RECIPE): River | null {
  return riverOf(seed, ci, rows, resolve(recipe));
}

/** A river's course and fords, before its bridges: what an armored train's line plans its crossing from. */
function riverShape(seed: number, ci: number, rows: number, rc: Resolved): River | null {
  if (!hasRiver(seed, ci, rc)) return null;
  const g = TERRAIN_GEN;
  const rng = new Rng(hashSeed(seed, ci, 0x7177));
  const rv: River = {
    col: ci * CHUNK + rng.range(3, CHUNK - 3),
    amp: rng.range(g.riverMeander[0], g.riverMeander[1]),
    freq: rng.range(g.riverMeanderFreq[0], g.riverMeanderFreq[1]),
    phase: rng.range(0, Math.PI * 2),
    slant: rng.range(-g.riverSlant, g.riverSlant),
    half: rng.range(g.riverHalfWidth[0], g.riverHalfWidth[1]),
    bank: rng.range(g.riverBank[0], g.riverBank[1]),
    fords: [],
    bridge: null,
    footbridges: [],
    shallows: rc.biome.river.shallows,
    channel: rc.biome.river.channel,
  };
  rv.fords = gates(rng, rng.int(g.fordsPerRiver[0], g.fordsPerRiver[1]), g.fordWidth, 0, rows);
  return rv;
}

/**
 * An armored train's line crosses the river on a rail bridge: a span as wide as the line, a track
 * down each edge. Fords keep a row clear of it, and the wide side (the Behemoth's) always has one.
 */
function lineBridge(seed: number, rv: River, rows: number, rc: Resolved): void {
  const width = TERRAIN_GEN.railLine.fordWidth;
  const x = lineCrossing(seed, rv, rows, rc);
  const [lo, hi] = lineSpan(seed, Math.floor(x.col), Math.floor(x.row), rc);
  rv.bridge = { rows: [lo, hi + 1], mat: 'railBridge' };
  rv.fords = rv.fords.filter(([a, b]) => b <= lo - 1 || a >= hi + 2);
  const side = lineSideAt(seed, Math.floor(x.col), rc);
  if (rv.fords.some(([a, b]) => (side < 0 ? a > hi + 1 : b < lo))) return;
  const want = Math.round(laneAt(seed, x.col, rows, rc) - width / 2);
  const a = side < 0 ? Math.max(hi + 3, Math.min(rows - width, want)) : Math.min(lo - 1 - width, Math.max(0, want));
  rv.fords.push([a, a + width]);
}

/** A river's crossings the Behemoth can use: its fords, and its bridge. */
function crossingsOf(rv: River): [number, number][] {
  return rv.bridge ? [...rv.fords, rv.bridge.rows] : rv.fords;
}

/**
 * The center row of a crossing's approach at a column (SPEC §4.2): the crossing's own middle row at
 * the bank, moving over to the lane's at up to `crossing.slope` rows a column. Null more than
 * `crossing.run` columns past the bank's margin (and inside the margin it's just the crossing's rows).
 */
function approachCenter(seed: number, rv: River, mid: number, col: number, rows: number, rc: Resolved): number | null {
  const g = TERRAIN_GEN.crossing;
  const d = Math.abs(col - riverCenter(rv, mid, rows)) - rv.half - TERRAIN_GEN.riverMargin;
  if (d > g.run) return null;
  const reach = g.slope * Math.max(0, d);
  return mid + Math.max(-reach, Math.min(reach, laneAt(seed, col, rows, rc) - mid));
}

/**
 * Whether a cell is on the approach to one of these rivers' crossings: ground rock never covers
 * (features, cliffs, and dead-end filling alike), so every ford and bridge leads to the lane.
 */
function inApproach(seed: number, rivers: River[], col: number, row: number, rows: number, rc: Resolved): boolean {
  const g = TERRAIN_GEN.crossing;
  for (const rv of rivers) {
    for (const [a, b] of crossingsOf(rv)) {
      const center = approachCenter(seed, rv, (a + b) / 2, col + 0.5, rows, rc);
      if (center !== null && Math.abs(row + 0.5 - center) < Math.max(b - a, g.width) / 2) return true;
    }
  }
  return false;
}

/** Whether a crossing with its middle at row `mid` joins the lane on both banks: its approach lies inside the lane within its run. */
function joinsLane(seed: number, rv: River, mid: number, rows: number, rc: Resolved): boolean {
  const g = TERRAIN_GEN.crossing;
  const slack = Math.max(0, (TERRAIN_GEN.laneWidth - g.width) / 2);
  const edge = rv.half + TERRAIN_GEN.riverMargin;
  const c0 = riverCenter(rv, mid, rows);
  return [-1, 1].every((side) => {
    for (let d = 0; d <= g.run; d++) if (Math.abs(laneAt(seed, c0 + side * (edge + d), rows, rc) - mid) <= g.slope * d + slack) return true;
    return false;
  });
}

/**
 * The lane's own ford (SPEC §4.2): every river is shallow all the way across where the way forward
 * meets it. It stands in for whichever of the seed's fords was nearest; each of the others moves to
 * the nearest rows where it's clear of the rest and its approach joins the lane (or goes, if there
 * are none).
 */
function laneFord(seed: number, rv: River, rows: number, rc: Resolved, w: number = TERRAIN_GEN.crossing.laneFord): [number, number] {
  // Where the lane meets the river: the river slants and meanders, so look once more at the row found.
  let lane = laneAt(seed, rv.col, rows, rc);
  lane = laneAt(seed, riverCenter(rv, lane, rows), rows, rc);
  const a = Math.max(0, Math.min(rows - w, Math.round(lane - w / 2)));
  const placed: [number, number][] = [[a, a + w]];
  const off = ([x, y]: [number, number]) => Math.abs((x + y) / 2 - lane);
  const others = rv.fords.slice().sort((p, q) => off(p) - off(q)).slice(1);
  for (const [x, y] of others) {
    const fits = (r0: number) =>
      r0 >= 0 && r0 + (y - x) <= rows && placed.every(([p, q]) => r0 >= q + 1 || r0 + (y - x) <= p - 1) && joinsLane(seed, rv, r0 + (y - x) / 2, rows, rc);
    // Outward from where the seed drew it, a row at a time, toward the lane first.
    const toward = Math.sign(lane - (x + y) / 2) || 1;
    for (let d = 0; d < rows; d++) {
      const r0 = [x + toward * d, x - toward * d].find(fits);
      if (r0 === undefined) continue;
      placed.push([r0, r0 + (y - x)]);
      break;
    }
  }
  const own = placed[0]!;
  rv.fords = placed.sort((p, q) => p[0] - q[0]);
  return own;
}

/**
 * A city's river (user's call, Nov 2026: "should have bridges in the city"): the boulevard crosses
 * on a road bridge as wide as it is there, in place of the lane's ford. One ford is kept somewhere
 * else, so tracked units still have a way over if the bridge comes down.
 */
function boulevardBridge(seed: number, rv: River, rows: number, rc: Resolved): void {
  const width = avenueWidth(seed, Math.floor(rv.col), rc);
  // A river the seed gave one ford gets a second to keep (drawn at an edge; it moves in to where it joins the lane).
  if (rv.fords.length < 2) rv.fords.push([0, TERRAIN_GEN.fordWidth[0]]);
  const span = laneFord(seed, rv, rows, rc, width);
  rv.fords = rv.fords.filter((f) => f !== span);
  rv.bridge = { rows: span, mat: 'bridge' };
}

function riverOf(seed: number, ci: number, rows: number, rc: Resolved): River | null {
  const rv = riverShape(seed, ci, rows, rc);
  if (!rv) return null;
  const g = TERRAIN_GEN;
  // The bridge, on a stream of its own, clear of the fords by a row.
  const brng = new Rng(hashSeed(seed, ci, 0xb81d));
  if (rc.line) lineBridge(seed, rv, rows, rc);
  else if (rc.approach?.district) boulevardBridge(seed, rv, rows, rc);
  else {
    laneFord(seed, rv, rows, rc);
    if (brng.chance(Math.min(1, mixOf(rc, 'bridges')))) {
      const w = g.bridgeWidth;
      // Anywhere clear of the fords by a row, where its road leads back to the way forward.
      const spots: number[] = [];
      for (let r0 = 1; r0 <= rows - w - 1; r0++) {
        if (!rv.fords.some(([a, b]) => r0 < b + 1 && r0 + w > a - 1) && joinsLane(seed, rv, r0 + w / 2, rows, rc)) spots.push(r0);
      }
      if (spots.length > 0) {
        const r0 = brng.pick(spots);
        rv.bridge = { rows: [r0, r0 + w], mat: brng.chance(g.lightBridgeShare) ? 'lightBridge' : 'bridge' };
      }
    }
  }
  // Footbridges over open water, on a stream of their own, clear of the fords, the bridge, and each
  // other. A country road that reaches the river crosses it on one.
  if (rv.channel === 'water') {
    const frng = new Rng(hashSeed(seed, ci, ART_SALT.footbridge));
    const clear = (r: number) =>
      r >= 1 &&
      r < rows - 1 &&
      !rv.fords.some(([a, b]) => r >= a - 1 && r < b + 1) &&
      !(rv.bridge && r >= rv.bridge.rows[0] - 1 && r < rv.bridge.rows[1] + 1) &&
      !rv.footbridges.some((x) => Math.abs(x - r) < 3);
    const road = roadRowAt(seed, Math.floor(rv.col), rows, rc);
    if (road !== null && clear(road)) rv.footbridges.push(road);
    const n = expected(frng, mixOf(rc, 'footbridges'));
    for (let i = 0, attempts = 0; i < n && attempts < 12; attempts++) {
      const r = frng.int(1, rows - 2);
      if (!clear(r)) continue;
      rv.footbridges.push(r);
      i++;
    }
  }
  return rv;
}

/** A chunk's features and river, as seen from a column being painted. */
interface Neighbor {
  ci: number;
  features: Feature[];
  river: River | null;
}

/** Columns a feature can paint (inclusive, padded), so a column only looks at the ones that reach it. */
function colSpan(f: Feature): [number, number] {
  const g = TERRAIN_GEN;
  switch (f.kind) {
    case 'forest':
    case 'craters':
    case 'mines':
    case 'wrecks':
      return [f.col - f.r - 1, f.col + f.r + 1];
    case 'rock': {
      const r = f.r * 1.2 + 1;
      return [Math.min(f.ax, f.bx) - r, Math.max(f.ax, f.bx) + r];
    }
    case 'lake':
    case 'drift':
    case 'dune':
    case 'blast':
      return [f.col - f.rx * 1.3 - 1, f.col + f.rx * 1.3 + 1];
    case 'town':
    case 'farm':
    case 'oilfield':
      return [f.col0, f.col0 + f.cols];
    case 'road':
      return f.cross ? [f.cross.col, f.cross.col] : [f.col0, f.col0 + CHUNK];
    case 'factory':
      return [f.col0 - 2, f.col0 + f.cols + 2];
    case 'tanks':
      return [f.col0, f.col0 + 2 * f.cols];
    case 'hedge':
      return f.across ? [f.col, f.col] : [f.col, f.col + f.len];
    case 'fort':
      return [f.col - g.fortLine.trapsAhead - 1, f.keep ? f.keep.col + DIRECTIVE.keep.cols - 1 : f.col + g.fortLine.bunkerBehind];
    case 'traps':
      return [f.col, f.col + 1];
  }
}

/** The features of every neighbor that reach a column, by paint pass. */
type Reaching = Map<Feature['kind'], { ci: number; f: Feature }[]>;

function reaching(neighbors: Neighbor[], col: number): Reaching {
  const out: Reaching = new Map();
  for (const n of neighbors) {
    for (const f of n.features) {
      const [a, b] = colSpan(f);
      if (col < a || col > b) continue;
      let list = out.get(f.kind);
      if (!list) out.set(f.kind, (list = []));
      list.push({ ci: n.ci, f });
    }
  }
  return out;
}

/**
 * Chunks' features and rivers, cached: painting a chunk reads its neighbors', and the world asks for
 * rivers every step. Pure functions of (seed, recipe, chunk), so caching changes nothing.
 */
const chunkCache = new Map<string, Neighbor>();
const CHUNK_CACHE_SIZE = 96;

function neighborOf(seed: number, ci: number, rows: number, rc: Resolved): Neighbor {
  const fort = rc.fortress;
  const key = `${seed}|${rows}|${rc.biome.id}|${rc.approach?.id ?? ''}|${fort ? `${fort.col}/${fort.guns}/${fort.gates}/${fort.keep ? 'k' : ''}` : ''}|${rc.line ? `l${rc.line.spec.rivers.join('/')}` : ''}|${ci}`;
  let n = chunkCache.get(key);
  if (!n) {
    n = { ci, features: chunkFeatures(seed, ci, rows, rc), river: riverOf(seed, ci, rows, rc) };
    if (chunkCache.size >= CHUNK_CACHE_SIZE) chunkCache.delete(chunkCache.keys().next().value!);
    chunkCache.set(key, n);
  }
  return n;
}

/**
 * What a river does to a cell: shallows or deep water; 'approach' (open ground leading into a
 * ford or onto a bridge) or 'margin' (rock-free ground along the rest of the bank); or null outside
 * it. Materials are generic here ('shallows', 'water'); `paintColumn` maps them to the river's own.
 */
function riverPaint(seed: number, rv: River, col: number, row: number, rows: number): 'water' | 'shallows' | 'approach' | 'margin' | null {
  const d = Math.abs(col + 0.5 - riverCenter(rv, row + 0.5, rows));
  const ford = inRanges(rv.fords, row);
  const bridge = rv.bridge !== null && row >= rv.bridge.rows[0] && row < rv.bridge.rows[1];
  // Ragged banks; the channel's edge wobbles less, so it stays unbroken outside the fords.
  const n = cellNoise(seed, col, row, 0x5a1d) - 0.5;
  if (d >= rv.half + n * 0.6) return d < rv.half + TERRAIN_GEN.riverMargin ? (ford || bridge ? 'approach' : 'margin') : null;
  return !ford && d < rv.half - rv.bank + n * 0.3 ? 'water' : 'shallows';
}

/**
 * Whether a river itself covers a cell: its water, its shallows, or the approach to a ford or a
 * bridge. Dead-end filling never turns these to rock. The rest of the bank (the margin, which rock
 * outcrops keep off) it may: a pocket between the bank and a cliff is a dead end like any other,
 * and left open it boxed a hull in at the field's edge (Dec 2026).
 */
function inRiver(seed: number, neighbors: Neighbor[], col: number, row: number, rows: number): boolean {
  return neighbors.some((n) => {
    const paint = n.river && riverPaint(seed, n.river, col, row, rows);
    return !!paint && paint !== 'margin';
  });
}

/** Passable (non-rock) runs of a column, as [start, end) row ranges. */
function openRuns(column: MaterialId[]): [number, number][] {
  const runs: [number, number][] = [];
  let r = 0;
  while (r < column.length) {
    if (column[r] === 'rock') {
      r++;
      continue;
    }
    const start = r;
    while (r < column.length && column[r] !== 'rock') r++;
    runs.push([start, r]);
  }
  return runs;
}

/**
 * Fills dead ends (SPEC §4.2: always a way forward). A passable run survives only if it opens onto
 * a gap at least `rockMinGap` tiles wide in the rock of the next few columns (merged, since a hull
 * spans several columns at once and can be squeezed between outcrops a few columns apart).
 * Otherwise a hull driving up it would be wedged against rock, so it becomes rock and the outcrop
 * reads as one face to slide around. Narrow gaps next to the field edge fill the same way.
 */
function fillDeadEnds(column: MaterialId[], ahead: MaterialId[][], lane: (row: number) => boolean): void {
  if (!column.includes('rock')) return;
  const merged = column.map((_, r) => (ahead.some((c) => c[r] === 'rock') ? 'rock' : 'ground'));
  const gaps = openRuns(merged);
  const need = TERRAIN_GEN.rockMinGap;
  for (const [a, b] of openRuns(column)) {
    if (gaps.some(([c, d]) => Math.min(b, d) - Math.max(a, c) >= need)) continue;
    for (let r = a; r < b; r++) if (!lane(r)) column[r] = 'rock';
  }
}

/**
 * Mountain pass cliffs (SPEC §3.1): how deep (tiles) the rock reaches in from one field edge at a
 * column, wandering between knots.
 */
function cliffDepth(seed: number, col: number, side: 0 | 1, range: readonly [number, number]): number {
  const k = TERRAIN_GEN.cliffKnotCols;
  const i = Math.floor(col / k);
  const t = col / k - i;
  const knot = (j: number) => range[0] + (range[1] - range[0]) * cellNoise(seed, j, side, 0xc11f);
  return knot(i) + (knot(i + 1) - knot(i)) * t;
}

/** Rows of the rail lines through a chunk (the same all along a stretch of chunks), if any. */
function railRows(seed: number, ci: number, rows: number, rc: Resolved): number[] {
  const g = TERRAIN_GEN;
  const rng = new Rng(hashSeed(seed, Math.floor(ci / g.railStretch), 0x4a11));
  if (!rng.chance(Math.min(1, mixOf(rc, 'rails')))) return [];
  // Anywhere across the field; in a city, along one edge of it, clear of the boulevard wherever it wanders
  // (a line inside the boulevard took half its width for rail bed).
  const row = rc.approach?.district ? (rng.chance(0.5) ? 1 : rows - 4) : rng.int(3, rows - 6);
  return rng.int(g.railTracks[0], g.railTracks[1]) === 2 ? [row, row + 2] : [row];
}

/** Order features are painted in: later passes paint over earlier ones where they claim the cell. */
const PASSES = ['farm', 'forest', 'craters', 'hedge', 'road', 'town', 'factory', 'tanks', 'oilfield', 'drift', 'dune', 'lake', 'wrecks', 'blast', 'fort', 'traps', 'mines'] as const;

/** Structures an old battlefield leaves standing damaged or in rubble (`BiomeDef.ruins`). */
const RUINABLE: ReadonlySet<MaterialId> = new Set(['building', 'factory', 'wall', 'bunker', 'car']);

interface Painted {
  mats: MaterialId[];
  /** What a bridge tile is built over. */
  under: (MaterialId | undefined)[];
  /** How each cell is drawn (from the feature that painted it, if nothing painted over it since). */
  art: (TileArt | undefined)[];
}

/** Raw material of every cell in a column, before dead ends are filled. */
function paintColumn(seed: number, col: number, rows: number, neighbors: Neighbor[], rc: Resolved, crossers: River[]): Painted {
  const out: Painted = { mats: [], under: [], art: [] };
  const rails = col >= TERRAIN_GEN.clearStartCols ? railRows(seed, Math.floor(col / CHUNK), rows, rc) : [];
  const cliffs = rc.approach?.cliffs;
  const reach = reaching(neighbors, col);
  const rivers = neighbors.filter((n) => n.river);
  const line = rc.line ? lineColumn(seed, col, rows, rc) : null;
  const span = line ? lineSpan(seed, col, line.row, rc) : null;
  const tunnel = line ? tunnelAt(col, rc) : null;
  // A city's boulevard down the lane: no building stands on it, whatever painted one there.
  const avenue = boulevardRows(seed, col, rows, rc);
  // A portal's columns: the tunnel's first and last few.
  const portal = tunnel !== null && Math.min(col - tunnel.c0, tunnel.c1 - col) < TERRAIN_GEN.railLine.crossover.portal;
  for (let row = 0; row < rows; row++) {
    let mat: MaterialId = 'ground';
    let under: MaterialId | undefined;
    let art: TileArt | undefined;
    let abutment = false;
    if (col >= TERRAIN_GEN.clearStartCols) {
      let owner: { ci: number; f: Feature } | null = null;
      for (const pass of PASSES) {
        for (const { ci, f } of reach.get(pass) ?? []) {
          const paint = featurePaint(seed, ci, f, col, row, mat);
          if (paint) {
            mat = paint;
            owner = { ci, f };
          }
        }
      }
      const featured = mat;
      art = owner ? featureArt(seed, owner.ci, owner.f, col, row, mat, rc) : undefined;
      // Rock goes over a country road as if it were open ground (a road through an outcrop would
      // leave a notch a hull could wedge in).
      const track = owner?.f.kind === 'road';
      // Rails run under everything but a command post's pad (Decapitation).
      if (rails.includes(row) && !(reach.get('fort') ?? []).some(({ f }) => f.kind === 'fort' && inKeep(f, col, row))) mat = 'rail';
      if (avenue && mat === 'building' && row >= avenue[0] && row <= avenue[1]) mat = 'road';
      // Rivers paint over everything; rock only claims open ground, and never the guaranteed lane
      // or a river and its banks.
      // (Over a tunnel the land is the land's: rock and all, up to its portals.)
      let rockOk =
        !inLane(seed, col, row, rows, rc) &&
        !(line && (!tunnel || portal) && row >= span![0] - TERRAIN_GEN.railLine.rockClear && row <= span![1] + TERRAIN_GEN.railLine.rockClear) &&
        // Nor the approach to a ford or a bridge: every crossing leads to the lane.
        !inApproach(seed, crossers, col, row, rows, rc) &&
        // Nor a Breach fortress's gun positions.
        !(reach.get('fort') ?? []).some(({ f }) => inEmbrasure(f, col, row));
      for (const n of rivers) {
        const rv = n.river;
        const paint = rv && riverPaint(seed, rv, col, row, rows);
        if (!paint) continue;
        rockOk = false;
        const onBridge = rv.bridge !== null && row >= rv.bridge.rows[0] && row < rv.bridge.rows[1];
        if (paint === 'approach') {
          // Open ground leads into a ford or onto a bridge, so tracked units can reach it.
          if (MATERIALS[mat].speed.tracked.intact === 0) mat = 'road';
          if (onBridge) {
            // A city's bridge is the boulevard's: its ends are paved as the boulevard is.
            if (mat !== 'road' && rc.approach?.district) abutment = true;
            mat = 'road';
          }
        } else if (paint !== 'margin') {
          const water = paint === 'water' ? rv.channel : rv.shallows;
          if (onBridge) {
            mat = rv.bridge!.mat;
            under = water;
          } else if (rv.footbridges.includes(row)) {
            mat = 'footbridge';
            under = water;
          } else {
            mat = water;
            under = undefined;
          }
        }
      }
      if (rockOk) {
        if (cliffs) {
          const n = cellNoise(seed, col, row, 0xc1a) * 0.8 - 0.4;
          const top = cliffDepth(seed, col, 0, cliffs) + n;
          const bottom = cliffDepth(seed, col, 1, cliffs) + n;
          if (row + 0.5 < top || rows - row - 0.5 < bottom) mat = 'rock';
        }
        for (const { ci, f } of reach.get('rock') ?? []) {
          const paint = featurePaint(seed, ci, f, col, row, track && mat === featured ? 'ground' : mat);
          if (paint) mat = paint;
        }
      }
      if (mat !== featured) art = abutment && mat === 'road' ? { kind: 'road', style: 'avenue' } : undefined;
    }
    if (line) {
      // The line runs through everything, from the first column: its two tracks with gravel between
      // them, the railbed either side cleared to open ground, and at the start a station (a platform
      // either side, a building on the narrow side).
      const twin = line.side * TERRAIN_GEN.railLine.twin;
      const lo = Math.min(line.lo, line.lo + twin);
      const hi = Math.max(line.hi, line.hi + twin);
      const d = row < lo ? row - lo : row > hi ? row - hi : 0;
      const depth = d * line.side;
      const was = mat;
      if (portal && Math.abs(d) <= 1) {
        // Underground through a crossover: a portal over the line at each end of the tunnel.
        mat = 'tunnel';
      } else if (!tunnel && d === 0) {
        const railed = (row >= line.lo && row <= line.hi) || (row >= line.lo + twin && row <= line.hi + twin);
        if (mat !== 'railBridge') mat = railed ? 'track' : 'ballast';
      } else if (!tunnel && Math.abs(d) === 1) {
        if (line.platform) mat = 'road';
        else if (!RAILBED_KEEPS.has(mat)) mat = 'ground';
      } else if (!tunnel && line.hall && depth >= 2 && depth <= 1 + TERRAIN_GEN.railLine.station.depth) {
        mat = 'building';
      } else {
        // The line's service road, down the lane on the wide side: a track with a cleared verge,
        // fording every river it meets, so a hull at full speed isn't torn up by scenery the whole way.
        // It runs over a tunnel as over any ground; whatever else the land has there stands over the line.
        const off = Math.abs(row + 0.5 - laneAt(seed, col + 0.5, rows, rc));
        if (off < TERRAIN_GEN.railLine.serviceRoad / 2) {
          if (mat === 'water') mat = 'shallows';
          else if (!RAILBED_KEEPS.has(mat)) mat = 'ground';
        }
        if (off < 0.5 && (mat === 'ground' || mat === 'farmland')) mat = 'road';
      }
      if (mat !== was) {
        art = undefined;
        if (mat !== 'railBridge') under = undefined;
      }
    }
    out.mats.push(mat);
    out.under.push(under);
    out.art.push(art);
  }
  return out;
}

/**
 * One chunk of the battlefield. Features spill at most one chunk, so chunk `ci` is painted from
 * the features of its neighbors. Dead-end filling looks one chunk further ahead and works back
 * from there (each column depends on the filled column after it); the lookahead is cut off at a
 * chunk, which only matters for a chain of dead ends longer than that.
 */
export function generateChunk(seed: number, ci: number, rows: number, recipe: TerrainRecipe = DEFAULT_RECIPE): Tile[][] {
  const rc = resolve(recipe);
  const neighbors = [ci - 1, ci, ci + 1, ci + 2].map((c) => neighborOf(seed, c, rows, rc));
  // Rivers whose crossings' approaches can reach the columns painted here: a chunk further each
  // way than their water does. (An armored train's battle has its service road instead.)
  const crossers = rc.line ? [] : [ci - 2, ci - 1, ci, ci + 1, ci + 2, ci + 3].flatMap((c) => neighborOf(seed, c, rows, rc).river ?? []);
  const first = ci * CHUNK;
  const k = TERRAIN_GEN.rockLookahead;
  // Filled columns after the one being processed, nearest first.
  const ahead: MaterialId[][] = [];
  for (let col = first + 2 * CHUNK + k - 1; col >= first + 2 * CHUNK; col--) ahead.unshift(paintColumn(seed, col, rows, neighbors, rc, crossers).mats);
  const cols: Painted[] = [];
  // Every column painted, for checking structures' footprints and linking roads across the chunk's
  // edges: a few behind it (raw: dead ends aren't filled there) and the ones ahead.
  const painted = new Map<number, Painted>();
  for (let col = first - MAX_FOOTPRINT; col < first; col++) painted.set(col, paintColumn(seed, col, rows, neighbors, rc, crossers));
  for (let col = first + 2 * CHUNK - 1; col >= first; col--) {
    const p = paintColumn(seed, col, rows, neighbors, rc, crossers);
    const span = rc.line ? lineSpan(seed, col, lineRowOf(seed, col, rows, rc), rc) : null;
    const railbed = (row: number) => span !== null && row >= span[0] - TERRAIN_GEN.railLine.rockClear && row <= span[1] + TERRAIN_GEN.railLine.rockClear;
    const pit = (row: number) => rc.fortress?.col === col && neighbors.some((n) => n.features.some((f) => inEmbrasure(f, col, row)));
    fillDeadEnds(p.mats, ahead, (row) => inLane(seed, col, row, rows, rc) || inRiver(seed, neighbors, col, row, rows) || railbed(row) || inApproach(seed, crossers, col, row, rows, rc) || pit(row));
    if (col < first + CHUNK) cols[col - first] = p;
    painted.set(col, p);
    ahead.unshift(p.mats);
    ahead.length = k;
  }
  const whole = new Map<number, boolean>();
  const matAt = (col: number, row: number) => painted.get(col)?.mats[row];
  return cols.map((p, i) =>
    p.mats.map((mat, row) => {
      const col = first + i;
      const t: Tile = { mat, state: 'intact', hp: MATERIALS[mat].maxHp, variant: hashSeed(seed, col, row) & 3 };
      const under = p.under[row];
      if (under) t.under = under;
      // Dead-end filling may have turned the cell to rock since it was drawn.
      const art = artFits(p.art[row], mat);
      if (art?.kind === 'structure' && !footprintWhole(art, col, row, painted, whole)) {
        t.art = fallbackArt(seed, art, col, row);
        // What's left of an explosive building something cut through is an ordinary one.
        if (mat !== 'building') Object.assign(t, { mat: 'building', hp: MATERIALS.building.maxHp });
      } else if (art) t.art = art;
      const links = rc.line && isLine(mat) ? lineLinks(seed, col, row, rows, rc, mat) : linksOf(mat, col, row, rows, matAt);
      if (links !== null) t.links = links;
      const ruins = rc.biome.ruins;
      if (ruins && RUINABLE.has(mat)) {
        const n = cellNoise(seed, first + i, row, 0x7a1d);
        if (n < ruins.destroyed) Object.assign(t, { state: 'destroyed', hp: 0 });
        else if (n < ruins.destroyed + ruins.damaged) Object.assign(t, { state: 'damaged', hp: MATERIALS[mat].maxHp * MATERIALS[mat].damagedAt });
      }
      return t;
    }),
  );
}

/** A cell's art if it still suits its material (rock may have filled the cell since). */
function artFits(art: TileArt | undefined, mat: MaterialId): TileArt | undefined {
  if (!art) return undefined;
  const ok =
    art.kind === 'structure' ? mat === 'building' || mat === STRUCTURES[art.id].mat : art.kind === 'hall' ? mat === 'factory' : art.kind === 'tree' ? mat === 'forest' : art.kind === 'rail' ? mat === 'rail' : art.kind === 'lawn' ? mat === 'ground' : mat === 'road' || mat === 'car';
  return ok ? art : undefined;
}

/** The longest side of any structure's footprint, in tiles. */
const MAX_FOOTPRINT = Math.max(...Object.values(STRUCTURES).map((d) => Math.max(d.cols, d.rows)));

/**
 * Whether every tile of a structure's footprint came out as that structure: a river, a rail line,
 * or anything else painted over part of it cuts it, and its pieces then stand as small buildings of
 * their own. Worked out the same from every tile of the footprint, so they all agree.
 */
function footprintWhole(art: Extract<TileArt, { kind: 'structure' }>, col: number, row: number, painted: Map<number, Painted>, memo: Map<number, boolean>): boolean {
  const known = memo.get(art.uid);
  if (known !== undefined) return known;
  const c0 = col - art.dc;
  const r0 = row - art.dr;
  let ok = true;
  for (let i = 0; i < art.cols && ok; i++) {
    const p = painted.get(c0 + i);
    for (let j = 0; j < art.rows && ok; j++) {
      const a = p?.art[r0 + j];
      ok = !!p && a?.kind === 'structure' && a.uid === art.uid && a.dc === i && a.dr === j && p.mats[r0 + j] === (STRUCTURES[art.id].mat ?? 'building');
    }
  }
  memo.set(art.uid, ok);
  return ok;
}

function fallbackArt(seed: number, art: Extract<TileArt, { kind: 'structure' }>, col: number, row: number): TileArt {
  const id = STRUCTURES[art.id].fallback;
  const h = hashSeed(seed, col, row, ART_SALT.fallback);
  return { kind: 'structure', id, style: h % STRUCTURES[id].styles, cols: 1, rows: 1, dc: 0, dr: 0, uid: h };
}

/**
 * Which settlement, if any, laid a cell out as one of its buildings (SPEC §4.6 "Settlements"): the
 * setting (village, town, or city) of the last settlement to paint the cell, if what it put there is
 * a structure; null for a cell no settlement built on (a farm's yard, a station, a works, open land).
 * Read only: it hands out what the generator already decided, from the same cached features, and
 * changes no tile, roll, or order (render/litBuildings.ts reads it for which buildings may be lit).
 */
export function settlementAt(seed: number, col: number, row: number, rows: number, recipe: TerrainRecipe = DEFAULT_RECIPE): Setting | null {
  const rc = resolve(recipe);
  const ci = Math.floor(col / CHUNK);
  let last: { f: Town; lot: Lot } | null = null;
  for (const { f } of reaching([ci - 1, ci, ci + 1, ci + 2].map((c) => neighborOf(seed, c, rows, rc)), col).get('town') ?? []) {
    const lot = townLot(f as Town, col, row);
    if (lot) last = { f: f as Town, lot };
  }
  return last?.lot.art?.kind === 'structure' ? last.f.setting : null;
}

/** What roads and cars join up with: each other and bridges. */
const ROAD_LINKS: ReadonlySet<MaterialId> = new Set(['road', 'car', 'bridge', 'lightBridge']);

/**
 * `LINK` bits for a road or wall tile (null for anything else). Roads and walls run on off the
 * sides of the field, and a road joins the road it meets across a rail line (a level crossing:
 * no curb is drawn along the track).
 */
function linksOf(mat: MaterialId, col: number, row: number, rows: number, matAt: (c: number, r: number) => MaterialId | undefined): number | null {
  const road = mat === 'road' || mat === 'car';
  if (!road && mat !== 'wall') return null;
  const joins = (dc: number, dr: number) => {
    if (row + dr < 0 || row + dr >= rows) return true;
    let m = matAt(col + dc, row + dr);
    if (!road) return m === 'wall';
    // Over the rails (up to two tracks and the gravel between) to the road on the far side.
    for (let k = 2; k <= 4 && (m === 'rail' || m === 'ballast'); k++) m = row + dr * k < 0 || row + dr * k >= rows ? 'road' : matAt(col + dc * k, row + dr * k);
    return m !== undefined && ROAD_LINKS.has(m);
  };
  return (joins(1, 0) ? LINK.fwd : 0) | (joins(-1, 0) ? LINK.back : 0) | (joins(0, 1) ? LINK.right : 0) | (joins(0, -1) ? LINK.left : 0);
}

/** Salvage from one tile knocked down, at its center. */
export interface SalvageDrop {
  x: number;
  y: number;
  amount: number;
}

/** What a footprint has under it (SPEC §4.5 water, §4.6 drifts and ice): see `Terrain.groundAt`. */
export interface Underfoot {
  /** Area share under each kind of speed cap. */
  cruise: number;
  min: number;
  /** Area-weighted tread wear per 100 units driven. */
  wear: number;
  /** Area-weighted traction (1 = full). */
  grip: number;
  /** The HUD's speed tag for what it's in (FORD, WADE, DRIFT, ICE), or null on firm ground. */
  label: string | null;
}

/** Below this traction the HUD tags the speed ICE. */
const SLIPPERY = 0.75;

export class Terrain {
  readonly tileSize = TS;
  readonly height: number;
  private readonly rc: Resolved;
  private readonly chunks = new Map<number, Tile[][]>();
  private readonly rivers = new Map<number, River | null>();
  /** Salvage from razed tiles not yet banked by the world (`takeSalvageDrops`): where, and how much. */
  private drops: SalvageDrop[] = [];
  /** Explosive tiles set off and not yet handed to the world (`takeBlasts`). */
  private blasts: TerrainBlast[] = [];
  /** Tiles that turned into another material (a bridge into water) since the last `takeBroken`. */
  private broken: [number, number][] = [];
  /** Where and how far the last `reveal` swept. */
  private swept = '';
  /** Columns where an armored train's line has been broken (kept after their chunk is dropped). */
  private readonly cuts = new Set<number>();
  /** The same for the line's second track. */
  private readonly cuts2 = new Set<number>();
  /**
   * Set by an armored train (`sim/train.ts`): columns it stands over. Line tiles there take no
   * damage, so fire aimed at the train never breaks the track under it (SPEC §4.4).
   */
  shield: ((col: number) => boolean) | null = null;

  constructor(
    readonly seed: number,
    readonly rows: number,
    readonly recipe: TerrainRecipe = DEFAULT_RECIPE,
  ) {
    this.height = rows * TS;
    this.rc = resolve(recipe);
  }

  /** Whether anyone lives here (SPEC §4.6): not in a land long since ruined. Its parked cars may have drivers (sim/civilians.ts). */
  get inhabited(): boolean {
    return !this.rc.biome.ruins;
  }

  /**
   * The armored train's cars standing on the rail lines of chunk `ci` (a city's sidings;
   * sim/sidings.ts): where each one's middle is, which way it lies, and what it is (SPEC §4.6 "Rail",
   * §15 "City rail guns lob (Dec 22)", §16 Q89). Each is `TERRAIN_GEN.city.standing`'s howitzer car
   * by a draw of its share, else its gun car; a pair standing together is one of each, a draw
   * picking which. The draws are hashes of the terrain's seed and where the car stands (its tile; a
   * pair's by its chunk and line), with a salt of their own, so nothing else moves with them.
   */
  parkedCars(ci: number): { x: number; y: number; heading: number; unit: EnemyId }[] {
    const g = TERRAIN_GEN.city.standing;
    const out: { x: number; y: number; heading: number; unit: EnemyId }[] = [];
    for (const f of neighborOf(this.seed, ci, this.rows, this.rc).features) {
      if (f.kind !== 'town') continue;
      for (const s of f.sidings ?? []) {
        const lobs = s.pair !== undefined ? (hashSeed(this.seed, ci, s.row, SALT.standing) & 1) === s.pair : cellNoise(this.seed, s.col, s.row, SALT.standing) < g.howitzers;
        out.push({ x: (s.col + 0.5) * TS, y: (s.row + 0.5) * TS, heading: s.across ? Math.PI / 2 : 0, unit: lobs ? g.howitzer : g.gun });
      }
    }
    return out;
  }

  /** A parked car drives off: its tile is the road it stood on again. False if there's no whole car there. */
  unpark(col: number, row: number): boolean {
    const t = this.tile(col, row);
    if (!t || t.mat !== 'car' || t.state !== 'intact') return false;
    t.mat = 'road';
    t.hp = MATERIALS.road.maxHp;
    return true;
  }

  /** A car stops on a road tile and stays: the reverse of `unpark`. False if it isn't open road. */
  park(col: number, row: number): boolean {
    const t = this.tile(col, row);
    if (!t || t.mat !== 'road' || t.state !== 'intact') return false;
    t.mat = 'car';
    t.hp = MATERIALS.car.maxHp;
    return true;
  }

  /** Make sure every column overlapping world x in [x0, x1] exists. */
  ensure(x0: number, x1: number): void {
    const c0 = Math.floor(Math.floor(x0 / TS) / CHUNK);
    const c1 = Math.floor(Math.floor(x1 / TS) / CHUNK);
    for (let ci = c0; ci <= c1; ci++) {
      if (!this.chunks.has(ci)) this.chunks.set(ci, generateChunk(this.seed, ci, this.rows, this.recipe));
    }
  }

  /** Drop chunks lying entirely left of world x. */
  prune(x: number): void {
    const keepFrom = Math.floor(Math.floor(x / TS) / CHUNK);
    for (const ci of this.chunks.keys()) if (ci < keepFrom) this.chunks.delete(ci);
    for (const ci of this.rivers.keys()) if (ci < keepFrom - 1) this.rivers.delete(ci);
  }

  /** Rivers that may cover any column in world x [x0, x1]. */
  riversNear(x0: number, x1: number): River[] {
    const out: River[] = [];
    const c0 = Math.floor(Math.floor(x0 / TS) / CHUNK) - 1;
    const c1 = Math.floor(Math.floor(x1 / TS) / CHUNK) + 1;
    for (let ci = c0; ci <= c1; ci++) {
      if (!this.rivers.has(ci)) this.rivers.set(ci, neighborOf(this.seed, ci, this.rows, this.rc).river);
      const rv = this.rivers.get(ci);
      if (rv) out.push(rv);
    }
    return out;
  }

  /**
   * Where tracked units can get across a river right now, as [first, end) rows: its fords, and its
   * bridge while it stands.
   */
  crossings(rv: River): [number, number][] {
    const out = [...rv.fords];
    if (rv.bridge) {
      const [a, b] = rv.bridge.rows;
      const mid = Math.floor((a + b) / 2);
      const t = this.tile(Math.floor(riverCenter(rv, mid + 0.5, this.rows)), mid);
      if (t?.mat === rv.bridge.mat) out.push(rv.bridge.rows);
    }
    return out;
  }

  /**
   * What a footprint is driving through (SPEC §4.5 water, §4.6 drifts and ice): the area share
   * under each kind of speed cap, the tread wear, the traction, and the HUD's tag.
   */
  groundAt(fp: Rect): Underfoot {
    const out: Underfoot = { cruise: 0, min: 0, wear: 0, grip: 1, label: null };
    const area = (fp.x1 - fp.x0) * (fp.y1 - fp.y0);
    if (area <= 0) return out;
    let tag: { label: string; share: number; deep: boolean } | null = null;
    let slip: { label: string; share: number } | null = null;
    for (let c = Math.floor(fp.x0 / TS); c * TS < fp.x1; c++) {
      for (let r = Math.max(0, Math.floor(fp.y0 / TS)); r < this.rows && r * TS < fp.y1; r++) {
        const t = this.tile(c, r);
        if (!t) continue;
        const def = MATERIALS[t.mat];
        if (!def.wading && def.grip === undefined) continue;
        const ox = Math.min(fp.x1, (c + 1) * TS) - Math.max(fp.x0, c * TS);
        const oy = Math.min(fp.y1, (r + 1) * TS) - Math.max(fp.y0, r * TS);
        const share = (ox * oy) / area;
        if (def.grip !== undefined) {
          out.grip -= share * (1 - def.grip);
          if (def.slipTag && (!slip || share > slip.share)) slip = { label: def.slipTag, share };
        }
        const wade = def.wading;
        if (!wade) continue;
        out[wade.cap] += share;
        out.wear += share * wade.wear;
        // Deep water names the tag over anything shallow; otherwise the biggest share does.
        const deep = wade.cap === 'min';
        if (!tag || (deep && !tag.deep) || (deep === tag.deep && share > tag.share)) tag = { label: wade.label, share, deep };
      }
    }
    if (out.min > 0.05 || out.cruise > 0.05) out.label = tag?.label ?? null;
    else if (out.grip < SLIPPERY) out.label = slip?.label ?? null;
    return out;
  }

  get chunkCount(): number {
    return this.chunks.size;
  }

  tile(col: number, row: number): Tile | undefined {
    if (row < 0 || row >= this.rows) return undefined;
    const ci = Math.floor(col / CHUNK);
    return this.chunks.get(ci)?.[col - ci * CHUNK]?.[row];
  }

  tileAt(x: number, y: number): Tile | undefined {
    return this.tile(Math.floor(x / TS), Math.floor(y / TS));
  }

  /** The Breach fortress as generated (wall column, gates, gun positions); null if there's none. */
  fortress(): FortressPlan | null {
    const spec = this.rc.fortress;
    if (!spec) return null;
    const f = neighborOf(this.seed, Math.floor(spec.col / CHUNK), this.rows, this.rc).features.find((x) => x.kind === 'fort' && x.embrasures);
    return f && f.kind === 'fort' ? { col: f.col, gates: f.gates, embrasures: f.embrasures ?? [], keep: f.keep ?? null } : null;
  }

  /** An armored train's line runs the length of this battlefield (SPEC §4.4 Intercept). */
  get hasLine(): boolean {
    return this.rc.line !== null;
  }

  /** The row of the train's track tile at a column (the nearer of the line's two to mid-field); null without a line. */
  lineRow(col: number): number | null {
    return this.rc.line ? lineRowOf(this.seed, col, this.rows, this.rc) : null;
  }

  /**
   * World y of the line at world x, for what runs on it: the track's row, eased over
   * `railLine.smooth` columns where it steps to the next, so a train swings across rather than jumps.
   */
  lineY(x: number): number {
    const w = TERRAIN_GEN.railLine.smooth * TS;
    const x0 = x - w / 2;
    const x1 = x + w / 2;
    let sum = 0;
    for (let c = Math.floor(x0 / TS); c * TS < x1; c++) {
      const span = Math.min(x1, (c + 1) * TS) - Math.max(x0, c * TS);
      sum += span * (lineRowOf(this.seed, c, this.rows, this.rc) + 0.5) * TS;
    }
    return sum / w;
  }

  /** Which side of the field the line starts down (-1 the low rows, 1 the high): the other is the wide side. */
  get lineSide(): 1 | -1 {
    return lineSide(this.seed);
  }

  /** Which side of the field the line is on at world x (it changes sides at a crossover): the other is the wide side there. */
  lineSideAt(x: number): 1 | -1 {
    return lineSideAt(this.seed, Math.floor(x / TS), this.rc);
  }

  /**
   * World y of one of the line's two tracks at world x: 0 the armored train's (`lineY`), 1 the
   * second, `railLine.twin` rows off on the line's narrow side. Under a crossover's tunnel the
   * second track passes from one side of the first to the other.
   */
  trackY(x: number, track: 0 | 1): number {
    const y = this.lineY(x);
    if (track === 0) return y;
    const g = TERRAIN_GEN.railLine;
    const lean = lineLean(this.seed, x / TS, this.rc) / g.crossover.under;
    return y + Math.max(-1, Math.min(1, lean)) * g.twin * TS;
  }

  /** Whether the line is underground at world x (a crossover's tunnel): what's on it there can't be seen or reached. */
  underground(x: number): boolean {
    return tunnelAt(Math.floor(x / TS), this.rc) !== null;
  }

  /** Whether one of the line's tracks is broken at a column: cratered, or its bridge down. */
  lineCut(col: number, track: 0 | 1 = 0): boolean {
    return (track === 0 ? this.cuts : this.cuts2).has(col);
  }

  /**
   * A city's main road at world x: the world y of the boulevard's first and last rows' outer edges
   * (null where there's none: outside a city). It runs down the lane; nothing is built on it.
   */
  mainRoad(x: number): [number, number] | null {
    const band = boulevardRows(this.seed, Math.floor(x / TS), this.rows, this.rc);
    return band ? [band[0] * TS, (band[1] + 1) * TS] : null;
  }

  /** World y of the guaranteed lane's center at world x (SPEC §4.2): rock-free, the way forward. */
  laneY(x: number): number {
    return laneAt(this.seed, x / TS, this.rows, this.rc) * TS;
  }

  /**
   * A mine dropped on open ground (a convoy's mine layer, SPEC §4.4 Chase): laid in plain sight,
   * so it's drawn swept. Only on bare ground (`road`: or on a road, where a train's mine flinger
   * throws them, onto its line's service road); returns whether one was laid.
   */
  layMine(col: number, row: number, events: SimEvent[], road = false): boolean {
    const t = this.tile(col, row);
    if (!t || !(t.mat === 'ground' || (road && t.mat === 'road')) || t.state !== 'intact') return false;
    this.turnInto(col, row, t, 'mine', 'intact', events);
    t.seen = true;
    return true;
  }

  /**
   * An EMP pulse over the tiles within `radius` of a point (SPEC §6 EMP emitter): whatever a pulse
   * kills (`MaterialDef.empTo`: a mine, swept or not) turns into what's left of it without going
   * off. Returns how many it killed; each pushes a `mineFried`.
   */
  pulse(x: number, y: number, radius: number, events: SimEvent[]): number {
    const r2 = radius * radius;
    let killed = 0;
    for (let c = Math.floor((x - radius) / TS); c <= Math.floor((x + radius) / TS); c++) {
      for (let r = Math.max(0, Math.floor((y - radius) / TS)); r <= Math.min(this.rows - 1, Math.floor((y + radius) / TS)); r++) {
        const t = this.tile(c, r);
        const to = t && t.state === 'intact' ? MATERIALS[t.mat].empTo : undefined;
        if (!t || !to) continue;
        const cx = (c + 0.5) * TS;
        const cy = (r + 0.5) * TS;
        if ((cx - x) * (cx - x) + (cy - y) * (cy - y) > r2) continue;
        t.mat = to;
        t.hp = MATERIALS[to].maxHp;
        delete t.seen;
        events.push({ type: 'mineFried', x: cx, y: cy });
        killed++;
      }
    }
    return killed;
  }

  obstacleAt(col: number, row: number): ObstacleClass {
    const t = this.tile(col, row);
    return t ? MATERIALS[t.mat].obstacle[t.state] : 'none';
  }

  /** Whether the tile at a point stops direct fire (`stopsShots`; `over`: a tall hull's line, which passes low cover). */
  blocksShotAt(x: number, y: number, over = false): boolean {
    const t = this.tileAt(x, y);
    return t ? stopsShots(t, over) : false;
  }

  /** Movement speed multiplier at a point for a mobility type (0 = impassable). */
  speedAt(x: number, y: number, mobility: UnitMobility): number {
    const t = this.tileAt(x, y);
    if (!t) return 1;
    if (mobility === 'hover') return hoverable(t.mat) ? 1 : MATERIALS[t.mat].speed.tracked[t.state];
    if (mobility === 'ski') return skiable(t.mat) ? 1 : MATERIALS[t.mat].speed.foot[t.state] * SKI.offSnow;
    if (mobility === 'walker') return walkerSpeed(t.mat, t.state, WALKER.climb);
    return MATERIALS[t.mat].speed[mobility][t.state];
  }

  /** Whether a tile gives infantry cover. */
  isCover(col: number, row: number): boolean {
    const t = this.tile(col, row);
    return t ? MATERIALS[t.mat].cover[t.state] : false;
  }

  /** Share of damage a unit on foot avoids at a point (SPEC §4.5 cover; 0 = none). */
  protectionAt(x: number, y: number): number {
    const t = this.tileAt(x, y);
    return t ? MATERIALS[t.mat].protection[t.state] : 0;
  }

  /** Protection of a tile (see `protectionAt`). */
  protection(col: number, row: number): number {
    const t = this.tile(col, row);
    return t ? MATERIALS[t.mat].protection[t.state] : 0;
  }

  /** Whether a tile stops direct fire (`stopsShots`). */
  blocksShot(col: number, row: number): boolean {
    const t = this.tile(col, row);
    return t ? stopsShots(t) : false;
  }

  /** Whether units that can hide are concealed at a point (forest). */
  concealsAt(x: number, y: number): boolean {
    const t = this.tileAt(x, y);
    return t ? MATERIALS[t.mat].conceals[t.state] : false;
  }

  /**
   * True if a straight shot from (x0,y0) to (x1,y1) would hit something that blocks fire. The
   * shooter's own tile never does: a garrison fires out of the building it's in. `over`: one end is a
   * hull that stands tall (the Strider, SPEC §5.5), so low cover doesn't block it.
   */
  lineBlocked(x0: number, y0: number, x1: number, y1: number, over = false): boolean {
    const len = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.ceil(len / (TS / 2));
    const c0 = Math.floor(x0 / TS);
    const r0 = Math.floor(y0 / TS);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const x = x0 + (x1 - x0) * t;
      const y = y0 + (y1 - y0) * t;
      if (Math.floor(x / TS) === c0 && Math.floor(y / TS) === r0) continue;
      if (this.blocksShotAt(x, y, over)) return true;
    }
    return false;
  }

  /**
   * Salvage earned by knocking tiles down since the last call (SPEC §8.1: buildings pay a little).
   * The world banks it every step.
   */
  takeSalvage(): number {
    return this.takeSalvageDrops().reduce((sum, d) => sum + d.amount, 0);
  }

  /** The same, tile by tile (world point of each tile's center), for the pickup the renderer shows. */
  takeSalvageDrops(): SalvageDrop[] {
    const d = this.drops;
    this.drops = [];
    return d;
  }

  /** Explosive tiles set off since the last call (SPEC §4.6); the world sets them off after their fuse. */
  takeBlasts(): TerrainBlast[] {
    const b = this.blasts;
    this.blasts = [];
    return b;
  }

  /** Tiles that turned into another material since the last call (the world drowns what's on them). */
  takeBroken(): [number, number][] {
    const b = this.broken;
    this.broken = [];
    return b;
  }

  /**
   * Weapons damage. Moves the tile through intact → damaged → destroyed. `credit` = knocking it
   * down pays salvage (false for enemy fire). Open ground hit hard enough is left a crater.
   */
  damage(col: number, row: number, amount: number, events: SimEvent[], credit = true, spareSpans = false): void {
    const t = this.tile(col, row);
    if (!t) return;
    const def = MATERIALS[t.mat];
    // A city's railway gun's shells leave every bridge standing (SPEC §4.6 "Rail", §16 Q91).
    if (spareSpans && def.bearing?.give === 'span') return;
    // An armored train's line: enemy fire never breaks it, and nothing does under the train.
    if (isLine(t.mat) && (!credit || this.shielded(col, row, t.mat))) return;
    if (def.maxHp <= 0) {
      if (def.scars !== undefined && amount >= def.scars) this.turnInto(col, row, t, 'crater', 'destroyed', events);
      return;
    }
    if (t.state === 'destroyed' || t.state === 'flattened') return;
    t.hp = Math.max(0, t.hp - amount);
    const next: TileState = t.hp <= 0 ? 'destroyed' : t.hp <= def.maxHp * def.damagedAt ? 'damaged' : 'intact';
    if (next === t.state) return;
    if (next === 'destroyed') {
      // A bridge comes down as a whole.
      if (def.bearing?.give === 'span') this.collapse(col, row, events);
      else this.knockDown(col, row, t, 'destroyed', events, credit);
    } else {
      t.state = next;
      events.push({ type: 'tileChanged', col, row, state: next, mat: t.mat });
    }
  }

  /** A line tile the train stands over, or any tile of a bridge span it's on (a span falls whole). */
  private shielded(col: number, row: number, mat: MaterialId): boolean {
    const shield = this.shield;
    if (!shield) return false;
    if (shield(col)) return true;
    if (mat !== 'railBridge') return false;
    for (const step of [1, -1]) {
      for (let c = col + step; this.tile(c, row)?.mat === 'railBridge'; c += step) if (shield(c)) return true;
    }
    return false;
  }

  /**
   * Wreckage comes to rest on a tile (a derailed train car, SPEC §7.3): open, dry ground becomes a
   * wreck, an obstacle like any other. Returns whether it did.
   */
  strew(col: number, row: number, events: SimEvent[]): boolean {
    const t = this.tile(col, row);
    if (!t || MATERIALS[t.mat].obstacle[t.state] !== 'none' || MATERIALS[t.mat].speed.tracked[t.state] <= 0 || MATERIALS[t.mat].bearing) return false;
    this.turnInto(col, row, t, 'wreck', 'intact', events);
    return true;
  }

  /**
   * The Behemoth drove over this tile. Returns the obstacle class it hit (before flattening).
   * Immovable tiles can't be crushed (collision deflects off them instead): they report 'none'.
   */
  crush(col: number, row: number, events: SimEvent[]): ObstacleClass {
    const t = this.tile(col, row);
    if (!t) return 'none';
    const cls = MATERIALS[t.mat].obstacle[t.state];
    if (cls === 'none' || cls === 'immovable') return 'none';
    this.knockDown(col, row, t, 'flattened', events, true);
    return cls;
  }

  /**
   * An immovable tile broken under the nose and driven flat, there and then (a plow with the
   * Breaker upgrade, SPEC §4.2). Returns whether there was one to break.
   */
  smash(col: number, row: number, events: SimEvent[]): boolean {
    const t = this.tile(col, row);
    if (!t || this.obstacleAt(col, row) !== 'immovable') return false;
    t.state = 'flattened';
    events.push({ type: 'tileChanged', col, row, state: 'flattened', mat: t.mat });
    return true;
  }

  /** Grinds an immovable tile down to rubble (the deflection failsafe when boxed in both ways). */
  crumble(col: number, row: number, events: SimEvent[]): void {
    const t = this.tile(col, row);
    if (!t || this.obstacleAt(col, row) !== 'immovable') return;
    t.state = 'destroyed';
    events.push({ type: 'tileChanged', col, row, state: 'destroyed', mat: t.mat });
  }

  /**
   * The Behemoth's weight on the tiles under its ground box (SPEC §4.5 bridge limits, §4.6 thin
   * ice). Over a bridge's limit, the whole span comes down; over thin ice's, the ice cracks, faster
   * the heavier it is, until it gives way. Returns how many spans collapsed hard enough to jolt the
   * hull (a footbridge doesn't).
   */
  bear(fp: Rect, mass: number, dt: number, events: SimEvent[]): number {
    let spans = 0;
    for (let c = Math.floor(fp.x0 / TS); c * TS < fp.x1; c++) {
      for (let r = Math.max(0, Math.floor(fp.y0 / TS)); r < this.rows && r * TS < fp.y1; r++) {
        const t = this.tile(c, r);
        const bearing = t && MATERIALS[t.mat].bearing;
        if (!t || !bearing || mass <= bearing.limit || (t.state !== 'intact' && t.state !== 'damaged')) continue;
        if (bearing.give === 'span') {
          this.collapse(c, r, events);
          if (!bearing.quiet) spans++;
        } else {
          this.damage(c, r, BEARING.crackRate * (mass / bearing.limit - 1) * dt, events, false);
        }
      }
    }
    return spans;
  }

  /**
   * Sweeps hidden tiles (mines) within `radius` of a point: they're drawn from now on. Only sweeps
   * again once the point moves into another tile or the radius changes (chunks are generated well
   * beyond any sensor reach, so nothing new turns up in between).
   */
  reveal(x: number, y: number, radius: number): void {
    const key = `${Math.floor(x / TS)},${Math.floor(y / TS)},${radius}`;
    if (key === this.swept) return;
    this.swept = key;
    const r2 = radius * radius;
    for (let c = Math.floor((x - radius) / TS); c <= Math.floor((x + radius) / TS); c++) {
      for (let r = Math.max(0, Math.floor((y - radius) / TS)); r <= Math.min(this.rows - 1, Math.floor((y + radius) / TS)); r++) {
        const t = this.tile(c, r);
        if (!t || t.seen || !MATERIALS[t.mat].hidden) continue;
        const dx = (c + 0.5) * TS - x;
        const dy = (r + 0.5) * TS - y;
        if (dx * dx + dy * dy <= r2) t.seen = true;
      }
    }
  }

  /** Brings a bridge down: every standing tile of the span connected to (col, row). */
  private collapse(col: number, row: number, events: SimEvent[]): void {
    const start = this.tile(col, row);
    if (!start) return;
    const mat = start.mat;
    const standingAt = (c: number, r: number) => {
      const t = this.tile(c, r);
      return t && t.mat === mat && (t.state === 'intact' || t.state === 'damaged') ? t : null;
    };
    const queue: [number, number][] = [[col, row]];
    const seen = new Set<string>();
    let sx = 0;
    let sy = 0;
    let n = 0;
    while (queue.length) {
      const [c, r] = queue.pop()!;
      const key = `${c},${r}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const t = standingAt(c, r);
      if (!t) continue;
      this.knockDown(c, r, t, 'destroyed', events, false);
      sx += c;
      sy += r;
      n++;
      queue.push([c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]);
    }
    if (n > 0) events.push({ type: 'bridgeCollapse', x: (sx / n + 0.5) * TS, y: (sy / n + 0.5) * TS, tiles: n, mat });
  }

  /**
   * A tile knocked down (destroyed or crushed): pays out (`credit`), goes up if it's explosive, and
   * turns into what it breaks to, if anything.
   */
  private knockDown(col: number, row: number, t: Tile, state: 'destroyed' | 'flattened', events: SimEvent[], credit: boolean): void {
    const def = MATERIALS[t.mat];
    if (credit) this.razed(col, row, t, t.state);
    if (def.explodes) this.blasts.push({ x: (col + 0.5) * TS, y: (row + 0.5) * TS, ...def.explodes });
    const next = def.breaksTo === 'under' ? t.under : def.breaksTo;
    if (next) {
      const was = t.mat;
      this.turnInto(col, row, t, next, state, events);
      // A bridge falls into its river: its wreckage lies there.
      if (def.breaksTo === 'under') t.sunk = was;
      return;
    }
    t.state = state;
    t.hp = 0;
    events.push({ type: 'tileChanged', col, row, state, mat: t.mat });
  }

  /** Replaces a tile with another material, fresh; the event names the one that was there. */
  private turnInto(col: number, row: number, t: Tile, mat: MaterialId, state: TileState, events: SimEvent[]): void {
    const was = t.mat;
    // Each track is cut on its own (the gravel between them can go, and nothing minds).
    if (isLine(was) && this.rc.line) {
      const line = lineColumn(this.seed, col, this.rows, this.rc);
      const twin = line.side * TERRAIN_GEN.railLine.twin;
      if (row >= line.lo && row <= line.hi) this.cuts.add(col);
      if (row >= line.lo + twin && row <= line.hi + twin) this.cuts2.add(col);
    }
    t.mat = mat;
    t.state = 'intact';
    t.hp = MATERIALS[mat].maxHp;
    delete t.under;
    delete t.seen;
    delete t.sunk;
    this.broken.push([col, row]);
    events.push({ type: 'tileChanged', col, row, state, mat: was });
  }

  /** Pays out a tile's salvage when it's knocked down from standing. */
  private razed(col: number, row: number, t: Tile, from: TileState): void {
    const amount = from === 'intact' || from === 'damaged' ? (MATERIALS[t.mat].salvage ?? 0) : 0;
    if (amount > 0) this.drops.push({ x: (col + 0.5) * TS, y: (row + 0.5) * TS, amount });
  }
}
