import type { MaterialId } from '../../content/terrain';
import { ROADS, type RoadStyle, type Setting, type TileArt } from '../../content/structures';
import { DIRECTIVE, TERRAIN_GEN } from '../../content/tuning';
import { hashSeed, Rng } from '../rng';
import { expected, gates, SALT, scaled } from './draws';
import type { Cutting } from './cuttings';
import { fortressFeature } from './fortress';
import { besideLane, laneAt } from './lane';
import { CHUNK, mixOf, scaleOf, type Resolved } from './recipe';
import { riverOf, type River } from './rivers';
import { ROAD_KNOT, roadKnots } from './roads';
import { boulevardRows, districtOf, layoutTown, layoutYard } from './settlements';
import { siteTown, waterwayLand } from './waterway';

/**
 * The features a chunk holds (forests, towns, rock, fields, works, defenses, roads), drawn from the
 * seed where their origin lies, and the cache of each chunk's features and river that painting a
 * column reads.
 */

interface ForestBlob {
  kind: 'forest';
  id: number;
  col: number;
  row: number;
  r: number;
}
export interface Town {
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
  /**
   * A district's line across the field run in a rail cutting (sim/terrain/cuttings.ts): its lots there
   * paint over everything, and the ground at either end of its level crossing (`crossing`, first and
   * last rows) is opened to the road, as the approach to a ford is.
   */
  cutting?: Cutting & { crossing: [number, number] };
  /** Every cell's lot, column by column (`dc * rows + dr`); null leaves the cell as it was. */
  lots: (Lot | null)[];
}
/** What a cell of a settlement or farmyard is, and how it's drawn. */
export interface Lot {
  mat: MaterialId;
  art?: TileArt;
  /** What a bridge is built over (a rail cutting's floor, `Tile.under`). */
  under?: MaterialId;
}
/**
 * A country road (cosmetic going): winding along the field through a chunk between knots (rows at
 * the chunk's first column and the next chunk's), or straight across it at a column.
 */
export interface Road {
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
export interface Block {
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
export interface Defense {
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
export type Feature = ForestBlob | Town | Rock | Patch | Oval | Block | Hedge | Defense | Road;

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
    const district = districtOf(ci, rows);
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
    // On a river battle a town stands at a crossing's bridge, or beside the river, never in it.
    if (rc.river) siteTown(seed, ci, town, rows, rc);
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
      // On a river battle the line covers the land on the hull's side: its wall ends at the bank,
      // with its gates on that land, and none is built where the river crosses the field.
      const span: [number, number] | null = rc.river ? waterwayLand(seed, col, rows, rc) : [0, rows];
      if (!span) return null;
      const wallGates = gates(r, r.int(f.gates[0], f.gates[1]), f.gateWidth, span[0], span[1]);
      const trapGates = gates(r, r.int(f.gates[0], f.gates[1]), f.gateWidth, span[0], span[1]);
      const bunkers: number[] = [];
      const nb = r.int(f.bunkers[0], f.bunkers[1]);
      for (let i = 0; i < nb; i++) bunkers.push(r.int(span[0] + 1, span[1] - 2));
      return { kind: 'fort', id, col, rows: span, gates: wallGates, trapGates, bunkers };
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

/** A chunk's features and river, as seen from a column being painted. */
export interface Neighbor {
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

export function reaching(neighbors: Neighbor[], col: number): Reaching {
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

export function neighborOf(seed: number, ci: number, rows: number, rc: Resolved): Neighbor {
  const fort = rc.fortress;
  // Everything of a river battle's river that shapes a chunk is in the key (its side, its crossovers, its end),
  // so a river battle and the same seed without it never share one.
  const river = rc.river ? `r${rc.river.spec.side ?? ''}/${rc.river.spec.crossovers.join('/')}/${rc.river.spec.end}` : '';
  // And a city's share of lines in a cutting, which the practice address can change. Its share of
  // overpasses is not: an overpass is painted over a column's lots (`overpassColumn`), outside the cache.
  const cut = rc.shapes ? `c${rc.shapes.share}` : '';
  // A fortress's whole spec (its gate widths shape its wall), and a rail line's rivers and crossovers (no river comes near one).
  const fortKey = fort ? `${fort.col}/${fort.guns}/${fort.gates}/${fort.gateWidth.join('-')}/${fort.keep ? 'k' : ''}` : '';
  const line = rc.line ? `l${rc.line.spec.rivers.join('/')}x${(rc.line.spec.crossovers ?? []).join('/')}` : '';
  const key = `${seed}|${rows}|${rc.biome.id}|${rc.approach?.id ?? ''}|${fortKey}|${line}${river}${cut}|${ci}`;
  let n = chunkCache.get(key);
  if (!n) {
    n = { ci, features: chunkFeatures(seed, ci, rows, rc), river: riverOf(seed, ci, rows, rc) };
    if (chunkCache.size >= CHUNK_CACHE_SIZE) chunkCache.delete(chunkCache.keys().next().value!);
    chunkCache.set(key, n);
  }
  return n;
}
