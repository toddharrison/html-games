import { describe, expect, it, vi } from 'vitest';
import { BIOME_IDS, type BiomeId } from '../../src/content/biomes';
import type { ApproachId } from '../../src/content/approaches';
import type { SimEvent } from '../../src/sim/events';
import { newRun } from '../../src/sim/run';
import { createWorld } from '../../src/sim/world';
import { HEIGHTS } from '../../src/render/lit/heights';
import { levelOf, levelTop, LOWEST, RockHeights, TALLEST } from '../../src/render/views/rockHeights';

/** How tall each tile of rock is drawn (render/views/rockHeights.ts): a look worked out from the rock as generated and the battle's seed. */

// The heights' registry reaches the old art's measurements, which live beside its Phaser code; nothing here draws.
vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

const ROWS = 21;
const COLS = 96;
const APPROACHES: (ApproachId | null)[] = [null, 'plain', 'forest', 'river', 'pass'];

const rule = (seed: number, biome: BiomeId, approach: ApproachId | null) => new RockHeights(seed, ROWS, { biome, approach });

/** Every tile's height over the first `COLS` columns, column by column. */
const heights = (h: RockHeights) => Array.from({ length: COLS * ROWS }, (_, i) => h.heightAt(Math.floor(i / ROWS), i % ROWS));

/** The masses (4-connected pieces of rock) wholly inside the first `cols` columns: each its tiles. */
function masses(h: RockHeights, cols = COLS): [number, number][][] {
  const seen = new Set<number>();
  const out: [number, number][][] = [];
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < ROWS; r++) {
      if (seen.has(c * ROWS + r) || !h.isRock(c, r)) continue;
      const tiles: [number, number][] = [];
      const stack: [number, number][] = [[c, r]];
      seen.add(c * ROWS + r);
      let cut = false;
      while (stack.length) {
        const [x, y] = stack.pop()!;
        tiles.push([x, y]);
        for (const [nx, ny] of [
          [x + 1, y],
          [x - 1, y],
          [x, y + 1],
          [x, y - 1],
        ] as const) {
          if (ny < 0 || ny >= ROWS || !h.isRock(nx, ny)) continue;
          if (nx < 0 || nx >= cols) {
            cut = true;
            continue;
          }
          if (seen.has(nx * ROWS + ny)) continue;
          seen.add(nx * ROWS + ny);
          stack.push([nx, ny]);
        }
      }
      if (!cut) out.push(tiles);
    }
  }
  return out;
}

/** Fields enough to judge by: every biome, the biome's own mix and the approaches with rock, a few seeds each. */
const FIELDS = BIOME_IDS.flatMap((biome) => APPROACHES.flatMap((approach) => [11, 12, 13].map((seed) => ({ biome, approach, seed, h: rule(seed * 7919 + 3, biome, approach) }))));

describe('rock at different heights', { timeout: 180_000 }, () => {
  it('gives the same heights for the same seed, tile for tile, made twice, and others for another seed', () => {
    const a = heights(rule(41, 'temperate', 'pass'));
    expect(heights(rule(41, 'temperate', 'pass'))).toEqual(a);
    expect(a.filter((z) => z > 0).length).toBeGreaterThan(200);
    const b = heights(rule(42, 'temperate', 'pass'));
    expect(b).not.toEqual(a);
  });

  it('gives a tile the same height however little of the field has been worked out, in whatever order, and after rock round it is crumbled', () => {
    const w = createWorld({ frameWidth: 324, fieldRows: ROWS, seed: 9, behemoth: newRun(9, 'class2').behemoth, recipe: { biome: 'arctic', approach: 'pass' } });
    const t = w.terrain;
    const whole = new RockHeights(t.seed, t.rows, t.recipe);
    const all = heights(whole);
    // A tile as a battle first sees it, with nothing else of the field worked out: a fresh rule asked for it alone, from the far end back.
    for (let i = all.length - 1; i >= 0; i -= 5) expect(new RockHeights(t.seed, t.rows, t.recipe).heightAt(Math.floor(i / ROWS), i % ROWS), `tile ${i}`).toBe(all[i]);
    // The battle's grid crumbles every other rock tile, and drops the chunks behind: nothing it holds is read.
    t.ensure(0, COLS * t.tileSize);
    const events: SimEvent[] = [];
    for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) if ((c + r) % 2 && t.tile(c, r)?.mat === 'rock') t.crumble(c, r, events);
    expect(events.length).toBeGreaterThan(50);
    t.prune(COLS * t.tileSize);
    expect(heights(new RockHeights(t.seed, t.rows, t.recipe))).toEqual(all);
  });

  it('draws two masses of the same size on one field differently (over many fields)', () => {
    let [pairs, unlike] = [0, 0];
    for (const { h } of FIELDS) {
      const bySize = new Map<number, string[]>();
      for (const m of masses(h, 4 * COLS)) {
        if (m.length < 2) continue;
        const look = m.map(([c, r]) => h.levelAt(c, r)).sort((a, b) => a - b).join('');
        bySize.set(m.length, [...(bySize.get(m.length) ?? []), look]);
      }
      for (const looks of bySize.values()) {
        for (let i = 0; i < looks.length; i++) {
          for (let j = i + 1; j < looks.length; j++) {
            pairs++;
            if (looks[i] !== looks[j]) unlike++;
          }
        }
      }
    }
    expect(pairs).toBeGreaterThan(30);
    expect(unlike / pairs).toBeGreaterThan(0.8);
  });

  it('breaks a mass up from tile to tile: inside a mass of a dozen tiles or more, three neighbours in five or more differ, one in four or more by two heights', () => {
    const d = [0, 0, 0];
    for (const { h } of FIELDS) {
      for (const m of masses(h, 4 * COLS)) {
        if (m.length < 12) continue;
        const inside = new Set(m.map(([c, r]) => c * ROWS + r));
        for (const [c, r] of m) {
          for (const [nc, nr] of [
            [c + 1, r],
            [c, r + 1],
          ] as const)
            if (inside.has(nc * ROWS + nr)) d[Math.min(2, Math.abs(h.levelAt(c, r) - h.levelAt(nc, nr)))]!++;
        }
      }
    }
    const all = d[0]! + d[1]! + d[2]!;
    expect(all).toBeGreaterThan(5000);
    expect((d[1]! + d[2]!) / all).toBeGreaterThan(0.6);
    expect(d[2]! / all).toBeGreaterThan(0.25);
  });

  it('is rough as rock is, not a pattern by tile: no tile is more like the tile two, three, or more along than like the one beside it', () => {
    // Along the field and across it, the share of rock tiles drawn at the same height as the rock tile `k` along: a checkerboard or a repeat would make some k past 1 the likeliest.
    for (const [dc, dr] of [
      [1, 0],
      [0, 1],
    ] as const) {
      const same = (k: number) => {
        let [n, like] = [0, 0];
        for (const { h } of FIELDS) {
          for (let c = 0; c < COLS; c++) {
            for (let r = 0; r < ROWS; r++) {
              const [nc, nr] = [c + k * dc, r + k * dr];
              if (nr >= ROWS || !h.isRock(c, r) || !h.isRock(nc, nr)) continue;
              n++;
              if (h.levelAt(c, r) === h.levelAt(nc, nr)) like++;
            }
          }
        }
        return like / n;
      };
      // A mass's edges are alike in depth, so tiles a few apart across a narrow mass are a little more alike than neighbours; a pattern by tile would be far more.
      // Across the field only a few tiles along: further across lie the other side's walls and masses, alike for reasons of their own.
      const beside = same(1);
      for (let k = 2; k <= (dc ? 8 : 4); k++) expect(same(k), `${dc},${dr} at ${k}`).toBeLessThan(beside + 0.08);
    }
  });

  it('raises a mass a little to its middle on the whole, and rises and dips along a ridge’s crest', () => {
    let [ridges, crested] = [0, 0];
    const byDepth = [0, 0, 0, 0].map(() => [0, 0]);
    for (const { h } of FIELDS) {
      for (let c = 0; c < COLS; c++) {
        for (let r = 1; r < ROWS - 1; r++) {
          if (!h.isRock(c, r)) continue;
          const k = h.depth(c, r);
          byDepth[k]![0]! += h.levelAt(c, r);
          byDepth[k]![1]!++;
        }
      }
      // A ridge: a long thin mass clear of the field's edges. Its crest, the tallest of each column, is not level.
      for (const m of masses(h, 4 * COLS)) {
        const cols = new Map<number, number[]>();
        for (const [c, r] of m) cols.set(c, [...(cols.get(c) ?? []), r]);
        const thin = [...cols.values()].every((rs) => rs.length <= 2);
        if (cols.size < 5 || !thin || m.some(([, r]) => r === 0 || r === ROWS - 1)) continue;
        ridges++;
        const crest = [...cols].map(([c, rs]) => Math.max(...rs.map((r) => h.heightAt(c, r))));
        if (Math.max(...crest) - Math.min(...crest) > 0.25) crested++;
      }
    }
    const mean = (k: number) => byDepth[k]![0]! / byDepth[k]![1]!;
    expect(mean(2)).toBeGreaterThan(mean(1));
    expect(mean(3)).toBeGreaterThan(mean(2));
    expect(ridges).toBeGreaterThan(10);
    expect(crested / ridges).toBeGreaterThan(0.8);
  });

  it('gives each mass a stature: of the masses free of the field’s edge with five tiles or more some low, most middling, and about one in six to eight tall; small outcrops low to middling; and rock no lower than it was', () => {
    const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
    const big = { low: 0, middling: 0, tall: 0 };
    const [smallTops, tops] = [new Set<number>(), [] as number[]];
    const fields = BIOME_IDS.flatMap((biome) => APPROACHES.filter((a) => a !== 'pass').flatMap((approach) => Array.from({ length: 10 }, (_, k) => rule(k * 104729 + 17, biome, approach))));
    for (const h of fields) {
      for (const m of masses(h, 4 * COLS)) {
        const levels = m.map(([c, r]) => h.levelAt(c, r));
        tops.push(...levels);
        if (m.some(([, r]) => r === 0 || r === ROWS - 1)) continue;
        if (m.length <= 4) {
          // A small outcrop: drawn no taller than the rock was.
          expect(Math.max(...levels)).toBeLessThanOrEqual(2);
          smallTops.add(Math.max(...levels));
          continue;
        }
        // A mass's stature: the mean of the heights its tiles are drawn at (0 the lowest, 5 the tallest).
        const mean = levels.reduce((a, l) => a + l, 0) / levels.length;
        if (mean >= 3.2) big.tall++;
        else if (mean < 1.5) big.low++;
        else big.middling++;
      }
    }
    const all = big.low + big.middling + big.tall;
    expect(all).toBeGreaterThan(200);
    expect(big.low / all).toBeGreaterThan(0.05);
    expect(big.middling / all).toBeGreaterThan(0.5);
    expect(big.tall / all).toBeGreaterThan(1 / 9);
    expect(big.tall / all).toBeLessThan(1 / 5);
    // Small outcrops are not all one height.
    expect(smallTops.size).toBeGreaterThan(1);
    // The middle tile of the rock stands at the height the rock had (the middle height).
    expect(median(tops)).toBe(2);
  });

  it('stands a pass’s walls tall in their faces to the lane, with peaks and notches along them', () => {
    const [faces, steps] = [[] as number[], [0, 0]];
    for (const { h } of FIELDS.filter(({ approach }) => approach === 'pass')) {
      for (let c = 0; c < COLS; c++) {
        for (let r = 1; r < ROWS - 1; r++) {
          if (!h.isRock(c, r) || h.depth(c, r) !== 1 || !h.runsToEdge(c, r)) continue;
          faces.push(h.levelAt(c, r));
          // Along the face: the next column's face tile on the same side, where there is one.
          if (h.isRock(c + 1, r) && h.depth(c + 1, r) === 1 && h.runsToEdge(c + 1, r)) {
            steps[1]!++;
            if (Math.abs(h.levelAt(c + 1, r) - h.levelAt(c, r)) >= 2) steps[0]!++;
          }
        }
      }
    }
    expect(faces.length).toBeGreaterThan(500);
    // Taller than the rock was, at the middle of the face.
    expect([...faces].sort((a, b) => a - b)[Math.floor(faces.length / 2)]).toBeGreaterThanOrEqual(3);
    // Peaks and notches: a step of two heights or more from a face tile to the next along it is common.
    expect(steps[0]! / steps[1]!).toBeGreaterThan(0.2);
  });

  it('keeps every height in the range, in every biome and approach, and draws every one of them somewhere', () => {
    expect([LOWEST, TALLEST]).toEqual([levelTop(0), levelTop(HEIGHTS.rock.levels.length - 1)]);
    expect(LOWEST).toBeGreaterThan(2);
    expect(TALLEST).toBeLessThan(11.5);
    const used = new Set<number>();
    for (const { biome, approach, h } of FIELDS) {
      for (const z of heights(h)) {
        if (!z) continue;
        expect(z, `${biome} ${approach}`).toBeGreaterThanOrEqual(LOWEST);
        expect(z, `${biome} ${approach}`).toBeLessThanOrEqual(TALLEST);
        used.add(levelOf(z));
      }
    }
    expect([...used].sort()).toEqual(HEIGHTS.rock.levels.map((_, l) => l));
  });
});
