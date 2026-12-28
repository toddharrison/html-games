import { isLine, MATERIALS, type MaterialId } from '../../content/terrain';
import { STRUCTURES, type TileArt } from '../../content/structures';
import { TERRAIN_GEN } from '../../content/tuning';
import { hashSeed, Rng } from '../rng';
import { ART_SALT, cellNoise } from './draws';
import { featureArt, featurePaint } from './featurePaint';
import { neighborOf, reaching, type Feature, type Lot, type Neighbor, type Town } from './features';
import { inEmbrasure, inKeep } from './fortress';
import { inLane, laneAt } from './lane';
import { lineColumn, lineLinks, lineRowOf, lineSpan, RAILBED_KEEPS, tunnelAt } from './railLine';
import { CHUNK, DEFAULT_RECIPE, mixOf, resolve, type Resolved, type TerrainRecipe } from './recipe';
import { overpassColumn } from './overpasses';
import { inApproach, inRiver, riverPaint, type River } from './rivers';
import { boulevardRows, townLot } from './settlements';
import { LINK, type Tile } from './tile';
import { WATER, waterwayKeeps, waterwayKinds, waterwayNear, waterwayPlan } from './waterway';

/**
 * A chunk's painting: every column painted from its neighbors' features, rivers, and lines, dead
 * ends filled, and each tile's art and links settled.
 */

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
export function railRows(seed: number, ci: number, rows: number, rc: Resolved): number[] {
  const g = TERRAIN_GEN;
  const rng = new Rng(hashSeed(seed, Math.floor(ci / g.railStretch), 0x4a11));
  if (!rng.chance(Math.min(1, mixOf(rc, 'rails')))) return [];
  // Anywhere across the field; in a city, along one edge of it, clear of the boulevard wherever it wanders
  // (a line inside the boulevard took half its width for rail bed).
  const row = rc.approach?.district ? (rng.chance(0.5) ? 1 : rows - 4) : rng.int(3, rows - 6);
  return rng.int(g.railTracks[0], g.railTracks[1]) === 2 ? [row, row + 2] : [row];
}

/**
 * A cell of a reaching district's rail cutting (its lot there); at either end of its level crossing,
 * 'ramp' (the ground there is opened to the road, so the crossing always leads somewhere); else null.
 */
function cuttingLot(reach: ReturnType<typeof reaching>, col: number, row: number): Lot | 'ramp' | null {
  for (const { f } of reach.get('town') ?? []) {
    const cut = f.kind === 'town' ? f.cutting : undefined;
    if (!cut) continue;
    if (col >= cut.c0 && col <= cut.c1) return townLot(f as Town, col, row);
    if ((col === cut.c0 - 1 || col === cut.c1 + 1) && row >= cut.crossing[0] && row <= cut.crossing[1]) return 'ramp';
  }
  return null;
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

/** Whether a cell's ground is closed to tracked units as it stands (a building, a wall, rock). */
const closed = (mat: MaterialId) => MATERIALS[mat].speed.tracked.intact === 0;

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
  // A river battle's river: what it is in each row here, the crossover this column is near enough
  // to for the bridge's road through a town (`xing`), and whether the bridge itself is here (`deck`).
  const water = rc.river ? waterwayKinds(seed, col, rows, rc) : null;
  const xing = rc.river ? waterwayPlan(seed, rows, rc).crossovers.find((k) => Math.abs(col + 0.5 - k.col) < TERRAIN_GEN.waterway.crossover.flat + TERRAIN_GEN.waterway.crossover.road) : undefined;
  const deck = xing !== undefined && Math.abs(col + 0.5 - xing.col) < TERRAIN_GEN.waterway.crossover.flat;
  // A city's overpass in this column: its deck and ramps, painted over the district's own lots (sim/terrain/overpasses.ts).
  const over = rc.shapes && col >= TERRAIN_GEN.clearStartCols ? overpassColumn(seed, col, rows, rc) : null;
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
      // A city's rail cutting paints over every feature laid there (no river comes near one): its
      // floor, its bridges with the floor under them, its level crossing (sim/terrain/cuttings.ts).
      const lot = cuttingLot(reach, col, row);
      const cut = lot === 'ramp' ? null : lot;
      if (cut) {
        mat = cut.mat;
        under = cut.under;
      }
      const ramp = lot === 'ramp' && closed(mat);
      if (ramp) mat = 'road';
      // So does an overpass (no river, cutting, or line comes near one): its deck over the boulevard, the road under it, and its ramps.
      const ov = over?.[row];
      if (ov) {
        mat = ov.mat;
        under = ov.under;
      }
      const featured = mat;
      art = ov ? ov.art : cut ? cut.art : ramp ? { kind: 'road', style: 'street' } : owner ? featureArt(seed, owner.ci, owner.f, col, row, mat, rc) : undefined;
      // Rock goes over a country road as if it were open ground (a road through an outcrop would
      // leave a notch a hull could wedge in).
      const track = owner?.f.kind === 'road';
      // Rails run under everything but a command post's pad (Decapitation), and a cutting, which cuts a line along the field as a river does.
      if (!cut && !ov && rails.includes(row) && !(reach.get('fort') ?? []).some(({ f }) => f.kind === 'fort' && inKeep(f, col, row))) mat = 'rail';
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
        !(reach.get('fort') ?? []).some(({ f }) => inEmbrasure(f, col, row)) &&
        // Nor a river battle's river, its far bank, the ground between it and the lane, or a crossover.
        !(rc.river && waterwayKeeps(seed, col, row, rows, rc));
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
    if (water) {
      // The river runs through everything, from the first column (SPEC §W3), and wins its bed: its
      // bank strip, its channel, its fords. At a crossover the lane's rows are a road bridge and
      // the road that leads onto it.
      const kind = water[row]!;
      const was = mat;
      const onRoad = xing !== undefined && row >= xing.bridge.rows[0] && row < xing.bridge.rows[1];
      // On a ford's bank: within the margin of one, up or down the column.
      const fordBank = () => Array.from({ length: TERRAIN_GEN.riverMargin }, (_, k) => k + 1).some((k) => water[row - k] === WATER.ford || water[row + k] === WATER.ford);
      if (kind !== WATER.none) {
        const made = rc.biome.waterway[kind === WATER.bank ? 'bank' : kind === WATER.ford ? 'ford' : 'channel'];
        mat = onRoad && deck ? xing.bridge.mat : made;
        under = onRoad && deck ? made : undefined;
      } else if (onRoad && deck) {
        mat = 'road';
      } else if (closed(mat) && (onRoad || fordBank())) {
        // The bridge's road is a town's main street, and a ford's banks are open, so tracked units can reach it.
        mat = 'road';
      } else if (mat === 'dune' && waterwayNear(seed, col, row, rows, rc, TERRAIN_GEN.waterway.bankClear)) {
        // No dune stands on the river's bank: a desert river's bank is green (SPEC §W2), and sand does not drift over it.
        mat = 'ground';
      }
      if (mat !== was) art = rc.approach?.district && mat === 'road' && onRoad && deck ? { kind: 'road', style: 'avenue' } : undefined;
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
    const kept = (row: number) => !!rc.river && waterwayKeeps(seed, col, row, rows, rc);
    fillDeadEnds(p.mats, ahead, (row) => inLane(seed, col, row, rows, rc) || inRiver(seed, neighbors, col, row, rows) || railbed(row) || inApproach(seed, crossers, col, row, rows, rc) || pit(row) || kept(row));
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
    art.kind === 'structure' ? mat === 'building' || mat === STRUCTURES[art.id].mat : art.kind === 'hall' ? mat === 'factory' : art.kind === 'tree' ? mat === 'forest' : art.kind === 'rail' ? mat === 'rail' || mat === 'cutting' : art.kind === 'lawn' ? mat === 'ground' : mat === 'road' || mat === 'car' || mat === 'overpass';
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

/** What roads and cars join up with: each other and bridges (an overpass's deck carries the boulevard's own road under it). */
const ROAD_LINKS: ReadonlySet<MaterialId> = new Set(['road', 'car', 'bridge', 'lightBridge', 'overpass']);

/**
 * `LINK` bits for a road or wall tile (null for anything else). Roads and walls run on off the
 * sides of the field, and a road joins the road it meets across a rail line (a level crossing:
 * no curb is drawn along the track). An overpass's deck has the boulevard's links under it: its
 * curbs where the ramps begin.
 */
function linksOf(mat: MaterialId, col: number, row: number, rows: number, matAt: (c: number, r: number) => MaterialId | undefined): number | null {
  const road = mat === 'road' || mat === 'car' || mat === 'overpass';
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
