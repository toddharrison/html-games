import { TERRAIN_GEN } from '../../content/tuning';
import { railRows } from './chunk';
import { cuttingOf } from './cuttings';
import { ART_SALT, cellNoise } from './draws';
import { neighborOf, type Lot } from './features';
import { cityRiver, cityShapes } from './lane';
import { CHUNK, type Resolved } from './recipe';
import { riverCenter, type River } from './rivers';
import { boulevardRows, districtHead, districtOf } from './settlements';

/**
 * A city's overpasses (SPEC §4.6 "Bridges that fall in a city", part 3): some of its main cross roads
 * (the two carriageways and their planted median at a district's head) do not meet the boulevard on
 * the level but rise on a ramp either side and cross it on a deck from curb to curb. Which roads do is
 * a hash of the seed and where the road is, never a draw, and the district's own layout is not
 * touched: the deck and the ramps are painted over it (`overpassColumn`, asked by the chunk's
 * painting), so a city with no overpass is what it was, and the lane never asks after one.
 *
 * Read from the tiles alone: a column is the overpass's if any tile of it is `overpass` or
 * `overpassRamp`, or a fallen deck (`road` with `Tile.sunk` `overpass`); its deck is those tiles over
 * the boulevard's rows, its ends at the curbs the deck tiles whose neighbour across the field is not
 * deck; a ramp is the run of `overpassRamp` tiles in a column beyond a curb, the one beside the curb
 * the highest, and how far up its rise a ramp tile is its place in that run from the street (the
 * first ramp tile from the street is 1 of the run's length + 1, the one beside the deck its length).
 */

/** A district's main road carried over the boulevard: its first and last columns (world). */
export interface Overpass {
  c0: number;
  c1: number;
}

/** Why a main road drawn to be an overpass meets the boulevard on the level after all. */
export type OverpassRefusal = 'outskirts' | 'riverBattle' | 'trainLine' | 'fortress' | 'river' | 'cutting' | 'held' | 'onLine' | 'line' | 'edge';

export const OVERPASS_REFUSALS: readonly OverpassRefusal[] = ['outskirts', 'riverBattle', 'trainLine', 'fortress', 'river', 'cutting', 'held', 'onLine', 'line', 'edge'];

/** How many columns a main road is (its two carriageways and the median between them). */
const MAIN_COLS = 3;

/**
 * What district `ci`'s main road is: `none` (not a city, or no main road there), `unpicked` (not drawn
 * to be an overpass: a hash of the seed and its column over `overShare`), a refusal, or the overpass
 * laid. Refused, in this order: in the outskirts; on a river battle, or beside an armored train's line;
 * within a chunk of a Breach fortress's wall; within reach of a river crossing the field (its water,
 * banks, and margin) or of a cutting (its columns and one more); within `city.bridgeFlat` columns of
 * either's middle, where the lane holds its row (a neighbouring district's included); where a train's
 * car stands on a line under it (`onLine`) or a line runs under a ramp or the deck, or just beyond a
 * ramp's foot (`line`); where a
 * ramp and a row of street beyond it do not fit in the field (`edge`).
 */
export function overpassVerdict(seed: number, ci: number, rows: number, rc: Resolved): 'none' | 'unpicked' | OverpassRefusal | Overpass {
  const m = rc.shapes;
  if (!m || ci < 0) return 'none';
  const f = districtOf(ci, rows);
  const head = districtHead(seed, ci, f);
  if (!head.main) return 'none';
  if (cellNoise(seed, f.col0, 0, ART_SALT.overpass) >= m.overShare) return 'unpicked';
  const city = TERRAIN_GEN.city;
  if (ci <= city.outskirts) return 'outskirts';
  if (rc.river) return 'riverBattle';
  if (rc.line) return 'trainLine';
  const c0 = f.col0;
  const c1 = c0 + MAIN_COLS - 1;
  const mid = (c0 + c1 + 1) / 2;
  if (rc.fortress && Math.abs(rc.fortress.col - mid) <= CHUNK + MAIN_COLS / 2) return 'fortress';
  const rivers = [ci - 2, ci - 1, ci, ci + 1].map((k) => cityRiver(seed, k, rows, rc)).filter((rv): rv is River => rv !== null);
  if (rivers.some((rv) => meets(rv, c0, c1, rows))) return 'river';
  const cuts = [ci - 1, ci, ci + 1].map((k) => cuttingOf(seed, k, rows, rc)).filter((c) => c !== null);
  if (cuts.some((cut) => c1 >= cut.c0 - 1 && c0 <= cut.c1 + 1)) return 'cutting';
  // The nearest of its columns within `bridgeFlat` of a held row's middle.
  const near = (at: number) => Math.max(0, Math.abs(at - mid) - MAIN_COLS / 2) <= city.bridgeFlat;
  if (rivers.some((rv) => near(rv.col)) || cuts.some((cut) => near(cut.mid))) return 'held';
  const ramp = city.overpass.ramp;
  const bands: [number, number][] = [];
  for (let c = c0; c <= c1; c++) {
    const band = boulevardRows(seed, c, rows, rc);
    if (!band) return 'none';
    bands.push([band[0] - ramp, band[1] + ramp]);
  }
  const under = (col: number, row: number) => col >= c0 && col <= c1 && row >= bands[col - c0]![0] && row <= bands[col - c0]![1];
  // A train's car standing on a line under it: three tiles along its line, about its middle.
  for (const k of [ci - 1, ci, ci + 1]) {
    for (const t of neighborOf(seed, k, rows, rc).features) {
      if (t.kind !== 'town' || !t.sidings) continue;
      for (const s of t.sidings) for (const d of [-1, 0, 1]) if (s.across ? under(s.col, s.row + d) : under(s.col + d, s.row)) return 'onLine';
    }
  }
  const rails = railRows(seed, ci, rows, rc);
  // A line along the field's rows (two tracks with gravel between), or its line across in the road's columns.
  const along = rails.length === 2 ? [rails[0]!, rails[0]! + 1, rails[1]!] : rails;
  if ([...head.railCols.keys()].some((dc) => dc < MAIN_COLS) || bands.some(([a, b]) => along.some((r) => r >= a - 1 && r <= b + 1))) return 'line';
  if (bands.some(([a, b]) => a - 1 < 0 || b + 1 > rows - 1)) return 'edge';
  return { c0, c1 };
}

/** District `ci`'s overpass, if its main road has one (`overpassVerdict`), remembered for the city's seed and field. */
export function overpassOf(seed: number, ci: number, rows: number, rc: Resolved): Overpass | null {
  if (!rc.shapes) return null;
  const m = cityShapes(seed, rows, rc);
  let ov = m.overpasses.get(ci);
  if (ov === undefined) {
    const v = overpassVerdict(seed, ci, rows, rc);
    m.overpasses.set(ci, (ov = typeof v === 'object' ? v : null));
  }
  return ov;
}

/**
 * The lots an overpass paints over a column of its road, row by row (null where it leaves the district's
 * own), or null for a column with none: its deck over the boulevard's rows, carrying the whole road,
 * the boulevard's road under it, its art and links kept (`under` road, the avenue's art); and its ramp
 * either side, `city.overpass.ramp` rows from each curb. The road goes on at street level beyond.
 */
export function overpassColumn(seed: number, col: number, rows: number, rc: Resolved): (Lot | null)[] | null {
  const ov = overpassOf(seed, Math.floor(col / CHUNK), rows, rc);
  if (!ov || col < ov.c0 || col > ov.c1) return null;
  const [a, b] = boulevardRows(seed, col, rows, rc)!;
  const ramp = TERRAIN_GEN.city.overpass.ramp;
  return Array.from({ length: rows }, (_, r): Lot | null => {
    if (r >= a && r <= b) return { mat: 'overpass', under: 'road', art: { kind: 'road', style: 'avenue' } };
    return r >= a - ramp && r <= b + ramp ? { mat: 'overpassRamp' } : null;
  });
}

/** Whether a river crossing the field comes within a column of columns [c0, c1] in any row: its water, its banks, or the margin beside them. */
function meets(rv: River, c0: number, c1: number, rows: number): boolean {
  const reach = rv.half + TERRAIN_GEN.riverMargin + 1;
  for (let r = 0; r < rows; r++) {
    const x = riverCenter(rv, r + 0.5, rows);
    if (x + reach > c0 && x - reach < c1 + 1) return true;
  }
  return false;
}
