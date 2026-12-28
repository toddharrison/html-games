import { SETTLEMENTS, STRUCTURES, TREES, weighted, type OpenLot, type RoadStyle, type Setting, type StructureId, type TreeId } from '../../content/structures';
import { TERRAIN_GEN } from '../../content/tuning';
import { hashSeed, Rng } from '../rng';
import { railRows } from './chunk';
import { ART_SALT, cellNoise } from './draws';
import { cuttingOf, type Cutting } from './cuttings';
import { neighborOf, reaching, type Block, type Lot, type Town } from './features';
import { laneAt } from './lane';
import { CHUNK, DEFAULT_RECIPE, resolve, type Resolved, type TerrainRecipe } from './recipe';

/**
 * Villages, towns, the city's districts and its boulevard, and farmyards (SPEC §4.6 "Settlements"):
 * each laid out lot by lot on a stream of its own.
 */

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
export function treeOf(rc: Resolved, u: number): TreeId {
  return weighted(TREES[rc.biome.id], u);
}

/**
 * A settlement's lots (SPEC §4.6 "Settlements"), on a stream of its own: streets cut it into blocks
 * (and a city's avenue runs through along the lane), landmarks go in the biggest block they fit,
 * and the rest is packed with the biome's structures and open lots, each where its footprint fits.
 */
export function layoutTown(seed: number, ci: number, f: Town, fieldRows: number, rc: Resolved): (Lot | null)[] {
  const head = f.district ? districtHead(seed, ci, f) : null;
  const rng = head?.rng ?? new Rng(hashSeed(seed, ci, f.id, ART_SALT.town));
  const g = TERRAIN_GEN.settlement;
  const kind = g[f.setting];
  const plan = SETTLEMENTS[rc.biome.id][f.setting];
  const city = TERRAIN_GEN.city;
  const cross = head?.cross ?? streetLines(rng, f.cols, kind.blockCols);
  const along = f.district ? cityStreets(seed, f.rows) : streetLines(rng, f.rows, kind.blockRows);
  const main = head?.main ?? false;
  const rails = f.district ? railRows(seed, ci, fieldRows, rc) : [];
  // A line along the field with two tracks has gravel between them.
  const between = rails.length === 2 ? rails[0]! + 1 : -1;
  const railCols = head?.railCols ?? new Map<number, 'rail' | 'ballast'>();
  // The line across the field may run in a cutting (sim/terrain/cuttings.ts): its columns, the line's
  // and a shoulder of floor either side, are the cutting's, and blocks stop at them.
  const cut = f.district && f.setting === 'city' ? cuttingOf(seed, ci, fieldRows, rc) : null;
  const cutCols = new Set<number>();
  if (cut) {
    for (let c = cut.c0; c <= cut.c1; c++) cutCols.add(c - f.col0);
    for (const dc of cutCols) cross.add(dc);
  }
  const xing = cut ? levelCrossing(seed, cut, along, rails, fieldRows, rc) : null;
  if (cut && xing) f.cutting = { ...cut, crossing: xing };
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
      // A cutting: the level crossing's road and track, the boulevard's girder bridge as wide as it
      // is, a light bridge where a street along the field meets it, and its floor everywhere else (a
      // line along the field is cut by it, as by a river).
      if (cutCols.has(dc)) {
        const track = line === 'rail';
        const onBoulevard = band && k >= 0 && k < width;
        if (xing && row >= xing[0] && row <= xing[1]) lots[at(dc, dr)] = track ? { mat: 'rail', art: { kind: 'rail', across: true } } : street('street', false);
        else if (onBoulevard) lots[at(dc, dr)] = { mat: 'bridge', under: 'cutting' };
        else if (along.has(dr) && !rails.includes(row) && k !== -1 && k !== width) lots[at(dc, dr)] = { mat: 'lightBridge', under: 'cutting' };
        else lots[at(dc, dr)] = track ? { mat: 'cutting', art: { kind: 'rail', across: true } } : { mat: 'cutting' };
      }
      // A rail line along the field keeps its bed: nothing is built on it (`paintColumn` lays it).
      else if (rails.includes(row)) lots[at(dc, dr)] = null;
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
        if ([dc, dc + 1, dc + 2].every((c) => clearOf(c, dr) && !railCols.has(c) && !cutCols.has(c))) group.push({ col: f.col0 + dc + 1, row: f.row0 + dr, across: false });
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
      // None on a line in a cutting (drawn all the same, so the rest of the layout keeps its draws).
      if (spots.length > 0) {
        const s = { col: f.col0 + dc, row: f.row0 + rng.pick(spots) + 1, across: true };
        if (!cut) sidings.push(s);
      }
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

/** A city's district: a chunk long, edge to edge, its first the outskirts (a town's houses). */
export function districtOf(ci: number, rows: number): Town {
  return { kind: 'town', id: 100, col0: ci * CHUNK, row0: 0, cols: CHUNK, rows, setting: ci <= TERRAIN_GEN.city.outskirts ? 'town' : 'city', district: true, lots: [] };
}

/**
 * The head of a district's stream: its cross streets (one at its head, so every district is cut off
 * from the last by a side road, and more inside it), whether the first is a main road (two tiles of
 * road with a planted median between), and its line across the field, if any, in place of a cross
 * street (one track, or two with gravel between; by column from the district's head). Nothing here
 * reads the lane, so where a line across runs is known before the lane is (`cuttingOf`, which the lane holds at).
 */
export function districtHead(seed: number, ci: number, f: Town): { rng: Rng; cross: Set<number>; main: boolean; railCols: Map<number, 'rail' | 'ballast'> } {
  const rng = new Rng(hashSeed(seed, ci, f.id, ART_SALT.town));
  const city = TERRAIN_GEN.city;
  const cross = new Set([0, ...[...streetLines(rng, f.cols - 1, city.blockCols)].map((dc) => dc + 1)]);
  const main = !cross.has(1) && !cross.has(2) && !cross.has(3) && rng.chance(city.mainCross);
  if (main) cross.add(1).add(2);
  const railCols = new Map<number, 'rail' | 'ballast'>();
  if (f.setting === 'city' && rng.chance(city.crossRail)) {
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
  return { rng, cross, main, railCols };
}

/**
 * A cutting's level crossing, its first and last rows: `city.cutting.crossing` rows (wide enough for
 * any hull) over a street along the field (`along`), the street farthest from the boulevard, every
 * row clear of the boulevard and its pavement and off a line along the field. With no street like
 * that (none has been seen), the rows like that farthest from the boulevard.
 */
function levelCrossing(seed: number, cut: Cutting, along: Set<number>, rails: number[], rows: number, rc: Resolved): [number, number] {
  const n = TERRAIN_GEN.city.cutting.crossing;
  const band = boulevardRows(seed, cut.c0, rows, rc)!;
  const lane = laneAt(seed, cut.mid, rows, rc);
  const clear = (r: number) => r >= 0 && r < rows && (r < band[0] - 1 || r > band[1] + 1) && !rails.includes(r);
  const off = (r: number) => Math.abs(r + 0.5 - lane);
  let best: { a: number; score: number } | null = null;
  for (let a = 0; a + n <= rows; a++) {
    const rs = Array.from({ length: n }, (_, i) => a + i);
    if (!rs.every(clear)) continue;
    // Over a street, the farthest street and the window most nearly centered on it; else (scored below any street) the window's own distance.
    const street = rs.filter((r) => along.has(r)).sort((x, y) => off(y) - off(x))[0];
    const score = street !== undefined ? 1000 + off(street) * 10 - Math.abs(a + (n - 1) / 2 - street) : off(a + (n - 1) / 2);
    if (!best || score > best.score) best = { a, score };
  }
  const a = best?.a ?? (lane < rows / 2 ? rows - n : 0);
  return [a, a + n - 1];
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
export function avenueWidth(seed: number, col: number, rc: Resolved): number {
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
export function boulevardRows(seed: number, col: number, rows: number, rc: Resolved): [number, number] | null {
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
export function layoutYard(seed: number, ci: number, f: Block): Block['yard'] | null {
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

/** A settlement's lot at a cell, or null outside it (or an open yard). */
export function townLot(f: Town, col: number, row: number): Lot | null {
  const dc = col - f.col0;
  const dr = row - f.row0;
  if (dc < 0 || dr < 0 || dc >= f.cols || dr >= f.rows) return null;
  return f.lots[dc * f.rows + dr] ?? null;
}

/** A farmyard's lot at a cell, or null outside it. */
export function yardLot(f: Block, col: number, row: number): Lot | null {
  const y = f.yard;
  if (!y) return null;
  const dc = col - y.col0;
  const dr = row - y.row0;
  if (dc < 0 || dr < 0 || dc >= y.cols || dr >= y.rows) return null;
  return y.lots[dc * y.rows + dr] ?? null;
}

/**
 * Which settlement, if any, laid a cell out as one of its buildings (SPEC §4.6 "Settlements"): the
 * setting (village, town, or city) of the last settlement to paint the cell, if what it put there is
 * a structure; null for a cell no settlement built on (a farm's yard, a station, a works, open land).
 * Read only: it hands out what the generator already decided, from the same cached features, and
 * changes no tile, roll, or order (render/light/litBuildings.ts reads it for which buildings may be lit).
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
