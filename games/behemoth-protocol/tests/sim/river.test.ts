import { describe, expect, it } from 'vitest';
import { APPROACH_IDS, type ApproachId } from '../../src/content/approaches';
import { BIOME_IDS, type BiomeId } from '../../src/content/biomes';
import { MODES, type BattleModeId } from '../../src/content/modes';
import { TERRAIN_GEN } from '../../src/content/tuning';
import { endlessWorldOptions } from '../../src/sim/endless';
import { aloft, onHull } from '../../src/sim/entities';
import { IDLE_COMMAND } from '../../src/sim/behemoth';
import { chunkRiver, Terrain, type TerrainRecipe, type WaterwayPlan } from '../../src/sim/terrain';
import { neighborOf } from '../../src/sim/terrain/features';
import { resolve } from '../../src/sim/terrain/recipe';
import { battleRiver, createWorld, START_X, stepWorld } from '../../src/sim/world';

/**
 * A river battle's river (SPEC §W3): a waterway the whole length of the field, off to one side,
 * crossing to the other at two crossovers. Properties over many seeds, never a pinned layout (the
 * deploy's runner may differ from this machine in the last bits of floating maths).
 */

const TS = TERRAIN_GEN.tileSize;
const CHUNK = TERRAIN_GEN.chunkCols;
const G = TERRAIN_GEN.waterway;
const ROWS = 21;
const SEEDS = 30;
/** An Assault's river, and its last column (the extraction line's). */
const SPEC = battleRiver();
const END = SPEC.end;
const APPROACH_LIST: (ApproachId | null)[] = [null, ...APPROACH_IDS];

interface Field {
  t: Terrain;
  plan: WaterwayPlan;
  name: string;
  biome: BiomeId;
  approach: ApproachId | null;
}

/** A river battle's terrain, laid from the first column to a chunk past the extraction line. */
function river(seed: number, biome: BiomeId, approach: ApproachId | null, spec = SPEC): Field {
  const t = new Terrain(seed, ROWS, { biome, approach, river: spec });
  t.ensure(0, (END + CHUNK) * TS);
  return { t, plan: t.waterway()!, name: `seed ${seed} ${biome} ${approach ?? 'mix'}`, biome, approach };
}

/** 30 seeds a biome, the approach turning through the biome's own mix and the five; built once for all the tests. */
let built: Field[] | null = null;
function all(): Field[] {
  if (built) return built;
  built = [];
  for (const [b, biome] of BIOME_IDS.entries()) for (let seed = 1; seed <= SEEDS; seed++) built.push(river(seed, biome, APPROACH_LIST[(seed + b) % APPROACH_LIST.length]!));
  return built;
}
/**
 * The fields whose river can be read off the tiles alone: every biome but the arctic, whose bank
 * strip is ice, as a frozen lake beside it is. (The arctic's river is held to the same shape by
 * "the arctic's river is the same river" below.)
 */
const fields = () => all().filter((f) => f.biome !== 'arctic');

const WET = new Set(['water', 'shallows', 'bridge', 'lightBridge']);
const isDeck = (mat: string) => mat === 'bridge' || mat === 'lightBridge';
/** Whether a tile is the river's: water, shallows, or a bridge over either. */
const wet = ({ t }: Field, col: number, row: number) => WET.has(t.tile(col, row)?.mat ?? 'ground');
/** The river's rows at a column, first and last (the widest run of river tiles). */
function banks(f: Field, col: number): [number, number] {
  let best: [number, number] = [-1, -2];
  for (let row = 0; row < ROWS; row++) {
    if (!wet(f, col, row)) continue;
    let end = row;
    while (end + 1 < ROWS && wet(f, col, end + 1)) end++;
    if (end - row > best[1] - best[0]) best = [row, end];
    row = end;
  }
  return best;
}
const nearCrossover = (plan: WaterwayPlan, col: number, by = G.crossover.taper) => plan.crossovers.some((k) => Math.abs(col + 0.5 - k.col) <= by);
const inShoal = (plan: WaterwayPlan, col: number) => plan.shoals.some((s) => col >= s.cols[0] - G.shoal.tail && col < s.cols[1] + G.shoal.tail);
const laneRow = (t: Terrain, col: number) => Math.floor(t.laneY((col + 0.5) * TS) / TS);
const sideAt = (t: Terrain, col: number) => t.waterwaySideAt((col + 0.5) * TS);

describe("a river battle's river (SPEC §W3)", () => {
  it('runs unbroken from the first column to past the extraction line, inside the field', { timeout: 60_000 }, () => {
    for (const f of fields()) {
      let prev = banks(f, 0);
      for (let col = 0; col < END + CHUNK; col++) {
        const where = `${f.name} col ${col}`;
        const [a, b] = banks(f, col);
        expect(b, where).toBeGreaterThanOrEqual(a);
        // It carries on from the column before: the two share a row.
        expect(a <= prev[1] && b >= prev[0], where).toBe(true);
        // And never comes within its least far bank of either edge of the field.
        for (let row = 0; row < G.farBank[0]; row++) {
          expect(wet(f, col, row), where).toBe(false);
          expect(wet(f, col, ROWS - 1 - row), where).toBe(false);
        }
        prev = [a, b];
      }
    }
  });

  it('keeps its widths along every reach: the river, its channel, the strip along each bank, the far bank, and the land side', { timeout: 60_000 }, () => {
    let wide = 0;
    let narrow = 0;
    for (const f of fields()) {
      for (let col = 0; col <= END; col++) {
        if (nearCrossover(f.plan, col)) continue;
        const where = `${f.name} col ${col}`;
        const [a, b] = banks(f, col);
        const low = sideAt(f.t, col) < 0;
        const width = b - a + 1;
        expect(width, where).toBeGreaterThanOrEqual(5);
        expect(width, where).toBeLessThanOrEqual(6);
        if (width === 6) wide++;
        else narrow++;
        const far = low ? a : ROWS - 1 - b;
        expect(far, where).toBeGreaterThanOrEqual(2);
        expect(far, where).toBeLessThanOrEqual(3);
        const land = low ? ROWS - 1 - b : a;
        expect(land, where).toBeGreaterThanOrEqual(12);
        expect(land, where).toBeLessThanOrEqual(14);
        if (inShoal(f.plan, col)) continue;
        // Shallows along each bank (one tile; two where the bank steps a row in the next column, so
        // no deep tile has land beside it), and one unbroken channel of 3 to 4 between.
        expect(f.t.tile(col, a)!.mat, where).toBe('shallows');
        expect(f.t.tile(col, b)!.mat, where).toBe('shallows');
        const deep: number[] = [];
        for (let row = a; row <= b; row++) if (f.t.tile(col, row)!.mat === 'water') deep.push(row);
        expect(deep.length, where).toBeGreaterThanOrEqual(3);
        expect(deep.length, where).toBeLessThanOrEqual(4);
        expect(deep.at(-1)! - deep[0]!, where).toBe(deep.length - 1);
        for (const row of deep) for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) if (col + dc >= 0) expect(wet(f, col + dc, row + dr), `${where} row ${row}: deep water beside land`).toBe(true);
      }
    }
    // It wanders: both widths are common.
    expect(wide).toBeGreaterThan(narrow / 10);
    expect(narrow).toBeGreaterThan(wide / 10);
  });

  it('bends slowly: a bank steps one row at a time, holds its row, does not step straight back, and the steps are spread along each reach', { timeout: 60_000 }, () => {
    const most = Math.max(G.step[1], G.back);
    for (const f of fields()) {
      // A reach's columns are those outside its crossovers' tapers; `from` is its first.
      let from = -1;
      let prev: [number, number] = [0, 0];
      let last: ({ col: number; dir: number } | null)[] = [null, null];
      let steps: number[] = [];
      const closeReach = (end: number, lastReach: boolean) => {
        const where = `${f.name} the reach from col ${from}`;
        expect(steps.length, where).toBeGreaterThanOrEqual(3);
        // The wander starts soon, never rests longer than a hold allows, and runs to the level stretch before a crossover.
        expect(steps[0]! - from, where).toBeLessThanOrEqual(G.step[1] + 1);
        for (let i = 1; i < steps.length; i++) expect(steps[i]! - steps[i - 1]!, where).toBeLessThanOrEqual(most);
        expect(end - steps.at(-1)!, where).toBeLessThanOrEqual(lastReach ? most : most + G.back);
      };
      for (let col = 0; col <= END; col++) {
        const [a, b] = banks(f, col);
        if (nearCrossover(f.plan, col)) {
          if (from >= 0) closeReach(col, false);
          from = -1;
          // Into a crossover and out of it the river runs level, at its narrowest with its least far bank (clear of the run across the field).
          if (!nearCrossover(f.plan, col, G.crossover.run / 2 + G.width[0])) {
            expect(b - a + 1, `${f.name} col ${col}`).toBe(G.width[0]);
            expect(sideAt(f.t, col) < 0 ? a : ROWS - 1 - b, `${f.name} col ${col}`).toBe(G.farBank[0]);
          }
          continue;
        }
        // The far bank's row, then the near bank's.
        const rows: [number, number] = sideAt(f.t, col) < 0 ? [a, b] : [b, a];
        if (from < 0) {
          from = col;
          last = [null, null];
          steps = [];
        } else {
          for (const bank of [0, 1] as const) {
            const d = rows[bank] - prev[bank];
            if (d === 0) continue;
            const where = `${f.name} col ${col} ${bank ? 'near' : 'far'} bank`;
            expect(Math.abs(d), where).toBe(1);
            const was = last[bank];
            if (was) expect(col - was.col, where).toBeGreaterThanOrEqual(d === was.dir ? G.step[0] : G.back);
            last[bank] = { col, dir: d };
            if (steps.at(-1) !== col) steps.push(col);
          }
        }
        prev = rows;
      }
      closeReach(END, true);
    }
  });

  it('crosses the field twice, at about 30% and 65% of the way, and runs down the other side after each', { timeout: 60_000 }, () => {
    const sides = new Set<number>();
    for (const f of fields()) {
      expect(f.plan.crossovers.length, f.name).toBe(2);
      sides.add(f.plan.side);
      const share = f.plan.crossovers.map((k) => (k.col * TS - START_X) / (END * TS - START_X));
      expect(Math.abs(share[0]! - 0.3), f.name).toBeLessThan(0.02);
      expect(Math.abs(share[1]! - 0.65), f.name).toBeLessThan(0.02);
      // The tiles change sides with it: a reach lies wholly in its own half of the field.
      const starts = [G.crossover.taper, ...f.plan.crossovers.map((k) => Math.ceil(k.col) + G.crossover.taper)];
      starts.forEach((col, i) => {
        const side = i % 2 === 0 ? f.plan.side : -f.plan.side;
        expect(sideAt(f.t, col), `${f.name} reach ${i}`).toBe(side);
        const [a, b] = banks(f, col);
        expect(side < 0 ? b < ROWS / 2 : a > ROWS / 2, `${f.name} reach ${i}: rows ${a}-${b}`).toBe(true);
      });
    }
    // The side it starts down is the seed's: both come up.
    expect(sides.size).toBe(2);
  });

  it('has a road bridge on the lane at each crossover, with the water under it', { timeout: 60_000 }, () => {
    const kinds = new Set<string>();
    for (const f of fields()) {
      for (const k of f.plan.crossovers) {
        const where = `${f.name} crossover at ${k.col}`;
        kinds.add(k.bridge.mat);
        const [r0, r1] = k.bridge.rows;
        // As today's bridges: three rows, a girder bridge or a light one; in a city, a girder bridge as wide as the boulevard.
        if (f.approach === 'urban') {
          expect(k.bridge.mat, where).toBe('bridge');
          expect(r1 - r0, where).toBeGreaterThanOrEqual(TERRAIN_GEN.city.boulevard[0]);
          expect(r1 - r0, where).toBeLessThanOrEqual(TERRAIN_GEN.city.boulevard[1]);
        } else expect(r1 - r0, where).toBe(TERRAIN_GEN.bridgeWidth);
        // The lane's centre is on it, and it is deck from bank to bank: no water in its rows.
        const lane = laneRow(f.t, Math.floor(k.col));
        expect(lane >= r0 && lane < r1, `${where}: lane row ${lane}, bridge rows ${r0}-${r1 - 1}`).toBe(true);
        let deck = 0;
        for (let col = Math.floor(k.col) - G.crossover.flat; col <= Math.floor(k.col) + G.crossover.flat; col++) {
          for (let row = r0; row < r1; row++) {
            const tile = f.t.tile(col, row)!;
            expect(tile.mat === 'water' || tile.mat === 'shallows', `${where} col ${col} row ${row}: ${tile.mat}`).toBe(false);
            if (tile.mat !== k.bridge.mat) continue;
            deck++;
            expect(['water', 'shallows', 'ice'], `${where}: under ${tile.under}`).toContain(tile.under);
          }
        }
        // (5.6 tiles of water to cross on three rows, at the least.)
        expect(deck, where).toBeGreaterThanOrEqual(4 * (r1 - r0));
        // The crossing is no longer than one of today's rivers: on the lane's row, at most 7 tiles of deck.
        let run = 0;
        for (let col = Math.floor(k.col) - G.crossover.flat; col <= Math.floor(k.col) + G.crossover.flat; col++) if (isDeck(f.t.tile(col, lane)!.mat)) run++;
        expect(run, where).toBeGreaterThanOrEqual(4);
        expect(run, where).toBeLessThanOrEqual(7);
      }
    }
    expect([...kinds].sort()).toEqual(['bridge', 'lightBridge']);
  });

  it('has a ford at each bend of a crossover: the reach is shallow all the way across there', { timeout: 60_000 }, () => {
    for (const f of fields()) {
      for (const k of f.plan.crossovers) {
        expect(k.fords.length, f.name).toBe(2);
        expect(k.fords[0]!.side, f.name).toBe(-k.fords[1]!.side);
        for (const ford of k.fords) {
          expect(ford.cols[1] - ford.cols[0], f.name).toBe(G.crossover.bar);
          for (let col = ford.cols[0]; col < ford.cols[1]; col++) {
            // The reach at its narrowest: land for its least far bank, then shallows from bank to bank.
            for (let i = 0; i < G.farBank[0] + G.width[0]; i++) {
              const row = ford.side < 0 ? i : ROWS - 1 - i;
              const mat = f.t.tile(col, row)!.mat;
              if (i < G.farBank[0]) expect(WET.has(mat), `${f.name} ford col ${col} row ${row}: ${mat}`).toBe(false);
              else expect(mat, `${f.name} ford col ${col} row ${row}`).toBe('shallows');
            }
          }
        }
      }
    }
  });

  it('has a shoal in each of its three reaches, shallow all the way across', { timeout: 60_000 }, () => {
    const inside = new Set<number>();
    for (const f of fields()) {
      expect(f.plan.shoals.length, f.name).toBe(3);
      const edges = [0, ...f.plan.crossovers.map((k) => k.col), END];
      f.plan.shoals.forEach((s, i) => {
        const where = `${f.name} shoal ${i} cols ${s.cols}`;
        inside.add(s.inside);
        // In its own reach, clear of the crossovers and of the start.
        expect(s.cols[0], where).toBeGreaterThanOrEqual(i === 0 ? TERRAIN_GEN.clearStartCols : edges[i]! + G.crossover.taper);
        expect(s.cols[1], where).toBeLessThanOrEqual(i === 2 ? END : edges[i + 1]! - G.crossover.taper);
        expect(s.cols[1] - s.cols[0], where).toBeGreaterThanOrEqual(G.shoal.cols[0]);
        expect(s.cols[1] - s.cols[0], where).toBeLessThanOrEqual(G.shoal.cols[1]);
        for (let col = s.cols[0]; col < s.cols[1]; col++) {
          const [a, b] = banks(f, col);
          for (let row = a; row <= b; row++) expect(f.t.tile(col, row)!.mat, `${where} col ${col} row ${row}`).toBe('shallows');
        }
        // Deep water again past its bar, both ways.
        for (const col of [s.cols[0] - G.shoal.tail - 1, s.cols[1] + G.shoal.tail]) {
          const [a, b] = banks(f, col);
          expect(f.t.tile(col, Math.floor((a + b) / 2))!.mat, `${where} col ${col}`).toBe('water');
        }
      });
    }
    // Its bar lies along the inside of the bend, which is either bank.
    expect(inside.size).toBe(2);
  });

  it('keeps the lane on the land side, a few rows off the near bank, changing sides with the river, its centre never in the water', { timeout: 60_000 }, () => {
    for (const f of fields()) {
      for (let col = 0; col <= END; col++) {
        const where = `${f.name} col ${col}`;
        const lane = f.t.laneY((col + 0.5) * TS) / TS;
        const mat = f.t.tile(col, Math.floor(lane))!.mat;
        expect(mat, where).not.toBe('water');
        expect(mat, where).not.toBe('shallows');
        if (nearCrossover(f.plan, col, G.crossover.flat + G.crossover.ease)) continue;
        const [a, b] = banks(f, col);
        const low = sideAt(f.t, col) < 0;
        // Its centre is 3.5 to 8 tiles from the bank's tiles: its edge is never over the water, and never far from it.
        const off = low ? lane - (b + 1) : a - lane;
        expect(off, where).toBeGreaterThanOrEqual(TERRAIN_GEN.laneWidth / 2);
        expect(off, where).toBeLessThanOrEqual(G.laneGap[1] + 1.5);
        // And the whole lane is on the field.
        expect(lane, where).toBeGreaterThanOrEqual(TERRAIN_GEN.laneWidth / 2);
        expect(lane, where).toBeLessThanOrEqual(ROWS - TERRAIN_GEN.laneWidth / 2);
      }
      // It never jumps: under a row a column, the whole way.
      for (let col = 1; col <= END; col++) expect(Math.abs(f.t.laneY((col + 0.5) * TS) - f.t.laneY((col - 0.5) * TS)) / TS, `${f.name} col ${col}`).toBeLessThan(0.75);
    }
  });

  it('is the only river: no river crosses the field on a river battle', { timeout: 60_000 }, () => {
    let without = 0;
    for (const biome of BIOME_IDS) {
      for (const approach of APPROACH_LIST) {
        for (let seed = 1; seed <= 6; seed++) {
          const recipe: TerrainRecipe = { biome, approach };
          for (let ci = 0; ci <= END / CHUNK + 1; ci++) {
            expect(chunkRiver(seed, ci, ROWS, { ...recipe, river: SPEC }), `${biome} ${approach} seed ${seed} chunk ${ci}`).toBeNull();
            if (chunkRiver(seed, ci, ROWS, recipe)) without++;
          }
        }
      }
    }
    // (The same seeds without it have their crossing rivers.)
    expect(without).toBeGreaterThan(500);
  });

  it('keeps rock off the river, its far bank, the ground between it and the lane, and the whole of a crossover', { timeout: 60_000 }, () => {
    let rock = 0;
    for (let seed = 1; seed <= SEEDS; seed++) {
      // Passes, where rock is thickest, in every biome.
      const f = river(seed, BIOME_IDS[seed % BIOME_IDS.length]!, 'pass');
      for (let col = 0; col <= END; col++) {
        const where = `${f.name} col ${col}`;
        const lane = f.t.laneY((col + 0.5) * TS) / TS;
        const low = sideAt(f.t, col) < 0;
        for (let row = 0; row < ROWS; row++) {
          if (f.t.tile(col, row)!.mat !== 'rock') continue;
          rock++;
          // A hull-wide way, clear of rock, from every ford, shoal, and bridge to the lane: none stands
          // anywhere round a crossover, nor on the river's side of the lane's far edge.
          expect(nearCrossover(f.plan, col), `${where} row ${row}: rock at a crossover`).toBe(false);
          expect((low ? row + 0.5 - lane : lane - row - 0.5) >= TERRAIN_GEN.laneWidth / 2, `${where} row ${row}: rock between the lane (${lane.toFixed(1)}) and the river`).toBe(true);
        }
      }
    }
    expect(rock).toBeGreaterThan(5000);
  });

  it('is a real river in every biome, and the same seed without it keeps its wadis and its ice', { timeout: 60_000 }, () => {
    const count = (t: Terrain) => {
      const n: Record<string, number> = {};
      for (let col = 0; col <= END; col++) for (let row = 0; row < ROWS; row++) n[t.tile(col, row)!.mat] = (n[t.tile(col, row)!.mat] ?? 0) + 1;
      return n;
    };
    for (const f of all()) {
      const n = count(f.t);
      const where = `${f.name}: ${JSON.stringify(n)}`;
      // Open water down the channel in every biome, never a dry bed or thin ice in its place.
      expect(n.water ?? 0, where).toBeGreaterThan(700);
      expect(n.wadi ?? 0, where).toBe(0);
      // Shallows along the banks (the arctic's banks are ice, its fords and shoals open shallows).
      if (f.biome === 'arctic') {
        expect(n.shallows ?? 0, where).toBeGreaterThan(150);
        expect(n.shallows ?? 0, where).toBeLessThan(500);
        expect(n.ice ?? 0, where).toBeGreaterThan(400);
      } else expect(n.shallows ?? 0, where).toBeGreaterThan(650);
    }
    // Without the option the desert's rivers are dry and the arctic's frozen, and neither has open water.
    let wadi = 0;
    let thin = 0;
    for (let seed = 1; seed <= SEEDS; seed++) {
      for (const biome of ['desert', 'arctic'] as const) {
        const t = new Terrain(seed, ROWS, { biome, approach: null });
        t.ensure(0, (END + CHUNK) * TS);
        expect(t.waterway()).toBeNull();
        const n = count(t);
        expect((n.water ?? 0) + (n.shallows ?? 0), `seed ${seed} ${biome}`).toBe(0);
        wadi += n.wadi ?? 0;
        thin += n.thinIce ?? 0;
      }
    }
    expect(wadi).toBeGreaterThan(1000);
    expect(thin).toBeGreaterThan(1000);
  });

  it("the arctic's river is the same river: ice along each bank, open water down the channel, open shallows over every ford and shoal", { timeout: 60_000 }, () => {
    let fords = 0;
    for (const f of all().filter((x) => x.biome === 'arctic')) {
      // The same seed's river on temperate ground, tile for tile.
      const twin = river(f.t.seed, 'temperate', f.approach);
      const forded = (col: number) => inShoal(f.plan, col) || nearCrossover(f.plan, col);
      for (let col = 0; col <= END; col++) {
        for (let row = 0; row < ROWS; row++) {
          const where = `${f.name} col ${col} row ${row}`;
          const mine = f.t.tile(col, row)!;
          const its = twin.t.tile(col, row)!;
          if (its.mat === 'water') expect(mine.mat, where).toBe('water');
          else if (isDeck(its.mat)) {
            expect(mine.mat, where).toBe(its.mat);
            expect(mine.under, where).toBe(its.under === 'water' ? 'water' : 'ice');
          } else if (its.mat === 'shallows') {
            // Ice for the strip along a bank; open shallows only where there is a ford or a shoal.
            expect(['ice', 'shallows'], where).toContain(mine.mat);
            if (mine.mat === 'shallows') {
              fords++;
              expect(forded(col), where).toBe(true);
            } else if (!forded(col)) expect(mine.mat, where).toBe('ice');
          } else {
            expect(mine.mat, where).not.toBe('water');
            expect(mine.mat, where).not.toBe('shallows');
          }
        }
      }
      // Every ford and shoal is open shallows bank to bank.
      for (const cols of [...f.plan.shoals.map((s) => s.cols), ...f.plan.crossovers.flatMap((k) => k.fords.map((x) => x.cols))]) {
        for (let col = cols[0]; col < cols[1]; col++) {
          let shallows = 0;
          for (let row = 0; row < ROWS; row++) if (f.t.tile(col, row)!.mat === 'shallows') shallows++;
          expect(shallows, `${f.name} col ${col}`).toBeGreaterThanOrEqual(G.width[0]);
        }
      }
    }
    expect(fords).toBeGreaterThan(3000);
  });

  it('leaves nothing built in the water: works and fuel stand on the land side beyond the lane, and a fortified line ends at the bank', { timeout: 60_000 }, () => {
    let works = 0;
    let walls = 0;
    for (const f of fields()) {
      if (f.approach === 'urban') continue; // a city is built up to both banks
      for (let col = 0; col <= END; col++) {
        const low = sideAt(f.t, col) < 0;
        const lane = f.t.laneY((col + 0.5) * TS) / TS;
        for (let row = 0; row < ROWS; row++) {
          const mat = f.t.tile(col, row)!.mat;
          const beyond = low ? row + 0.5 > lane : row + 0.5 < lane;
          if (mat === 'factory' || mat === 'fuelTank' || mat === 'derrick') {
            works++;
            expect(beyond, `${f.name} col ${col} row ${row}: ${mat}`).toBe(true);
          }
          if (mat === 'wall' && !beyond) {
            // A wall on the river's side of the lane is on the land: never on the far bank.
            walls++;
            const [a, b] = banks(f, col);
            expect(low ? row > b : row < a, `${f.name} col ${col} row ${row}: wall on the far bank`).toBe(true);
          }
        }
      }
    }
    expect(works).toBeGreaterThan(100);
    expect(walls).toBeGreaterThan(20);
  });

  it('is the same river whenever and in whatever order it is laid, and runs on behind the start', { timeout: 60_000 }, () => {
    const recipe: TerrainRecipe = { biome: 'temperate', approach: null, river: SPEC };
    const chunks = Math.ceil(END / CHUNK) + 1;
    for (let seed = 1; seed <= SEEDS; seed++) {
      const a = new Terrain(seed, ROWS, recipe);
      const b = new Terrain(seed, ROWS, recipe);
      // A third is asked for its bridges, fords, and shoals before a tile of it is laid.
      const c = new Terrain(seed, ROWS, recipe);
      c.waterway();
      a.ensure(-CHUNK * TS, chunks * CHUNK * TS - 1);
      for (let ci = chunks - 1; ci >= -1; ci--) b.ensure(ci * CHUNK * TS, (ci + 1) * CHUNK * TS - 1);
      c.ensure(-CHUNK * TS, chunks * CHUNK * TS - 1);
      const column = (t: Terrain, col: number) => JSON.stringify(Array.from({ length: ROWS }, (_, row) => t.tile(col, row)));
      for (let col = -CHUNK; col < chunks * CHUNK; col++) {
        expect(column(b, col), `seed ${seed} col ${col}`).toBe(column(a, col));
        expect(column(c, col), `seed ${seed} col ${col}, the plan asked first`).toBe(column(a, col));
      }
      expect(a.tile(-3, 4)!.mat === 'water' || a.tile(-3, ROWS - 5)!.mat === 'water', `seed ${seed}`).toBe(true);
    }
  });

  it("keeps dunes off the desert river's banks: none within two tiles of the river, and dune fields further off as they fell", { timeout: 60_000 }, () => {
    let dunes = 0;
    for (const f of all()) {
      if (f.biome !== 'desert') continue;
      for (let col = 0; col <= END; col++) {
        for (let row = 0; row < ROWS; row++) {
          if (f.t.tile(col, row)!.mat !== 'dune') continue;
          dunes++;
          for (let dc = -G.bankClear; dc <= G.bankClear; dc++) for (let dr = -G.bankClear; dr <= G.bankClear; dr++) expect(wet(f, col + dc, row + dr), `${f.name} col ${col} row ${row}: a dune by the river`).toBe(false);
        }
      }
    }
    expect(dunes).toBeGreaterThan(500);
  });
});

describe('the river option (`createWorld`, `?river`)', () => {
  const world = (seed: number, river: 'on' | 'left' | 'right' | undefined, mode: BattleModeId = 'assault') =>
    createWorld({ seed, frameWidth: 324, fieldRows: ROWS, objective: { mode, strength: 'normal' }, ...(river ? { river } : {}) });

  it('puts an Assault on a river, its side the seed\'s or the one asked for; the hull starts in the lane', () => {
    const sides = new Set<number>();
    for (let seed = 1; seed <= 12; seed++) {
      const w = world(seed, 'on');
      const plan = w.terrain.waterway();
      expect(plan, `seed ${seed}`).not.toBeNull();
      sides.add(plan!.side);
      expect(w.behemoth.y).toBe(w.terrain.laneY(START_X));
      // On dry land, on the side away from the river.
      expect(w.terrain.tileAt(w.behemoth.x, w.behemoth.y)!.mat).toBe('ground');
      expect(Math.sign(w.behemoth.y - w.terrain.height / 2)).toBe(-plan!.side);
      // Left is the low rows (screen x is the sim's row), right the high.
      expect(world(seed, 'left').terrain.waterway()!.side).toBe(-1);
      expect(world(seed, 'right').terrain.waterway()!.side).toBe(1);
      // Its crossovers are 30% and 65% of the way to this battle's extraction line.
      expect(plan!.crossovers.map((k) => k.col)).toEqual(battleRiver('on', w.exitX).crossovers);
      expect(world(seed, undefined).terrain.waterway()).toBeNull();
    }
    expect(sides.size).toBe(2);
  });

  it('is ignored by every other mode and by an endless run; a battle never has a rail line and a river', () => {
    for (const mode of Object.keys(MODES) as BattleModeId[]) {
      const w = world(3, 'on', mode);
      expect(w.terrain.waterway() !== null, mode).toBe(mode === 'assault');
      if (mode !== 'assault') expect(w.terrain.recipe.river, mode).toBeUndefined();
      if (MODES[mode].train) expect(w.terrain.hasLine, mode).toBe(true);
    }
    const endless = createWorld({ ...endlessWorldOptions(3, 'class2', 324, ROWS), river: 'on' });
    expect(endless.terrain.waterway()).toBeNull();
    // A recipe given both has the line and no river.
    const both = new Terrain(3, ROWS, { biome: 'temperate', approach: null, line: { rivers: [] }, river: SPEC });
    expect(both.hasLine).toBe(true);
    expect(both.waterway()).toBeNull();
  });

  it('never makes a ground unit in water it cannot enter', { timeout: 120_000 }, () => {
    let made = 0;
    let tracked = 0;
    for (const [i, biome] of BIOME_IDS.entries()) {
      for (const seed of [1 + i, 11 + i]) {
        const w = createWorld({ seed, frameWidth: 324, fieldRows: ROWS, recipe: { biome, approach: null }, river: 'on' });
        const seen = new Set<number>();
        // The hull held on cruise up the lane and out of harm, so the whole battle's posts and waves come on.
        for (let step = 0; step < 60 * 70 && w.extractedAt === null; step++) {
          const b = w.behemoth;
          for (const a of Object.values(b.armor)) a.hp = a.max;
          b.y = w.terrain.laneY(b.x);
          stepWorld(w, { ...IDLE_COMMAND, aimX: b.x + 200, aimY: b.y });
          for (const e of w.enemies) {
            if (seen.has(e.id) || !e.alive || aloft(e) || onHull(e) || e.ai.carrier !== undefined || e.y < 0 || e.y >= w.terrain.height) continue;
            seen.add(e.id);
            if (!w.terrain.tileAt(e.x, e.y)) continue;
            made++;
            if (e.def.mobility === 'tracked') tracked++;
            expect(w.terrain.speedAt(e.x, e.y, e.def.mobility), `${biome} seed ${seed}: ${e.def.id} made on ${w.terrain.tileAt(e.x, e.y)!.mat}`).toBeGreaterThan(0);
          }
          w.events.length = 0;
        }
      }
    }
    expect(made).toBeGreaterThan(80);
    expect(tracked).toBeGreaterThan(30);
  });
});

describe("the terrain's chunk cache on a river battle", () => {
  const plain: TerrainRecipe = { biome: 'temperate', approach: null };
  const withRiver: TerrainRecipe = { ...plain, river: SPEC };
  const tiles = (seed: number, recipe: TerrainRecipe) => {
    const t = new Terrain(seed, ROWS, recipe);
    t.ensure(0, 10 * CHUNK * TS - 1);
    const out: string[] = [];
    for (let col = 0; col < 10 * CHUNK; col++) for (let row = 0; row < ROWS; row++) out.push(JSON.stringify(t.tile(col, row)));
    return out.join('\n');
  };
  /** Other seeds' chunks, enough of them to push everything else out of the cache (it holds 96). */
  const flush = () => {
    for (let ci = 0; ci < 100; ci++) neighborOf(999, ci, ROWS, resolve(plain));
  };

  it('never hands a river battle and the same seed without it the same chunk, whichever is built first', { timeout: 60_000 }, () => {
    for (const [seed, first] of [[41, withRiver], [42, plain]] as const) {
      const second = first === plain ? withRiver : plain;
      flush();
      const a = tiles(seed, first);
      const b = tiles(seed, second);
      expect(a).not.toBe(b);
      for (let ci = 0; ci < 10; ci++) expect(neighborOf(seed, ci, ROWS, resolve(first)), `seed ${seed} chunk ${ci}`).not.toBe(neighborOf(seed, ci, ROWS, resolve(second)));
      // Each is what it is when built alone, with nothing of the other's in the cache.
      flush();
      expect(tiles(seed, second)).toBe(b);
      flush();
      expect(tiles(seed, first)).toBe(a);
    }
  });

  it('keys a chunk by the whole option: its side, its crossovers, and its end', () => {
    const at = (river: TerrainRecipe['river']) => neighborOf(43, 3, ROWS, resolve({ ...plain, river }));
    const base = at(SPEC);
    expect(at({ ...SPEC })).toBe(base);
    expect(at({ ...SPEC, side: -1 })).not.toBe(base);
    expect(at({ ...SPEC, side: 1 })).not.toBe(at({ ...SPEC, side: -1 }));
    expect(at({ ...SPEC, crossovers: [SPEC.crossovers[0]! + 1, SPEC.crossovers[1]!] })).not.toBe(base);
    expect(at({ ...SPEC, end: SPEC.end + 1 })).not.toBe(base);
  });
});
