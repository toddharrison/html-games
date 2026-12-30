import { describe, expect, it } from 'vitest';
import type { BiomeId } from '../../src/content/biomes';
import { TRAIN_CARS } from '../../src/content/trainCars';
import { TERRAIN_GEN, TRAIN } from '../../src/content/tuning';
import { IDLE_COMMAND } from '../../src/sim/behemoth';
import { destroyEnemy } from '../../src/sim/enemies';
import { Terrain } from '../../src/sim/terrain';
import { digTrench } from '../../src/sim/trenches';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { hush } from './hush';

/**
 * A span fallen onto a dry bed (a wadi) or bank ice lies there for the rest of the battle (`Tile.sunk`,
 * no crater under it). Nothing that turns a tile into something else takes its wreck away: a trench is
 * never dug across it, and a train car's wreckage is never strewn onto it (`Terrain.strew` refuses a tile
 * with a fallen span's wreck on it).
 */

const ROWS = 21;
const TS = TERRAIN_GEN.tileSize;
const CHUNK = TERRAIN_GEN.chunkCols;

/** A quiet battle: no posts, no waves, no escorts; the hull can't break and holds its fire. */
function quiet(w: World): World {
  w.encounter.posts = [];
  w.encounter.alert.next = 1e9;
  w.encounter.off = true;
  w.enemies = w.enemies.filter((e) => e.train);
  w.behemoth.invulnerable = true;
  hush(w);
  return w;
}

/** A city in `biome` whose river has the boulevard's girder bridge, shot out: the world and the span's fallen tiles. */
function fallenCityBridge(biome: BiomeId): { w: World; fallen: [number, number][] } {
  for (let seed = 1; seed <= 80; seed++) {
    const w = quiet(createWorld({ seed, frameWidth: 324, fieldRows: ROWS, recipe: { biome, approach: 'urban' } }));
    for (let ci = 2; ci <= 6; ci++) {
      w.terrain.ensure(0, (ci + 3) * CHUNK * TS);
      const rv = w.terrain.riversNear(ci * CHUNK * TS, (ci + 1) * CHUNK * TS - 1).find((x) => Math.floor(x.col / CHUNK) === ci && x.bridge?.mat === 'bridge');
      if (!rv) continue;
      const col = Math.floor(rv.col);
      const row = rv.bridge!.rows[0];
      let c = col - 14;
      while (c < col + 14 && w.terrain.tile(c, row)?.mat !== 'bridge') c++;
      w.terrain.damage(c, row, 1e9, []);
      const fallen: [number, number][] = [];
      for (let cc = col - 14; cc <= col + 14; cc++) for (let r = 0; r < ROWS; r++) if (w.terrain.tile(cc, r)?.sunk === 'bridge') fallen.push([cc, r]);
      if (fallen.length) return { w, fallen };
    }
  }
  throw new Error(`no ${biome} city with a girder bridge`);
}

describe('a trench dug across a fallen span on a dry bed or bank ice', () => {
  it('leaves every tile of the span and its wreck as they were: a trench is dug only in open ground with nothing under it, never a wadi, ice, or water', () => {
    for (const biome of ['desert', 'arctic'] as const) {
      const { w, fallen } = fallenCityBridge(biome);
      const t = w.terrain;
      const mats = new Set(fallen.map(([c, r]) => t.tile(c, r)!.mat));
      // What the span fell onto: the desert's dry bed; the arctic's bank ice, and the water under its thin ice.
      expect([...mats].sort(), biome).toEqual(biome === 'desert' ? ['wadi'] : ['ice', 'water']);
      const before = fallen.map(([c, r]) => JSON.stringify(t.tile(c, r)));
      const dug: string[] = [];
      // Every column the span lies in, the trench across the whole field there (it kinks a column aside now and then).
      for (const c of new Set(fallen.map(([c]) => c))) for (const [dc, dr] of digTrench(t, c, 0, ROWS - 1, w.events)) dug.push(`${dc},${dr}`);
      expect(dug.length, `${biome}: the trenches were dug, beside the span`).toBeGreaterThan(0);
      for (const [c, r] of fallen) expect(dug, `${biome} ${c},${r}`).not.toContain(`${c},${r}`);
      expect(fallen.map(([c, r]) => JSON.stringify(t.tile(c, r))), biome).toEqual(before);
    }
  });
});

describe("a train car's wreck thrown toward a fallen rail bridge's dry bed", () => {
  // A car's wreck lands at the car's middle, thrown `TRAIN.derail.scatter` sideways (`jackknife`,
  // sim/train.ts). Coming up to a break in its track, a car is at least half its length short of the
  // break's first column (the front one goes into the river there, lost, and so does each after it), so
  // its wreck lands two columns short or more. But a rail bridge's span may reach two columns further back
  // on the other track's rows than on the car's own (the banks slant), and the scatter can throw a wreck
  // there. `strew` takes only open, drivable ground bearing nothing and with no fallen span on it, so the
  // span's tile refuses it and stays a wadi with the span's wreck on it, as any tile `strew` refuses is
  // left: the car's hulk lies over it all the same, and its fuel burns there.
  it('leaves the span on every tile in a desert Intercept: the bridge shot out before the armored train comes, and a car destroyed by the hull as it comes up to the break', { timeout: 120_000 }, () => {
    const battle = (seed: number) => createWorld({ seed, frameWidth: 324, fieldRows: ROWS, recipe: { biome: 'desert', approach: null }, objective: { mode: 'intercept', strength: 'normal' } });
    const half = Math.min(...Object.values(TRAIN_CARS).map((c) => c.length)) / 2;
    // Where a span on the armored train's track (track 0) reaches a row the scatter can throw to, two columns or more short of the break.
    const cases: { seed: number; col: number }[] = [];
    for (let seed = 1; seed <= 100; seed++) {
      // The battle's own terrain built again (its seed and its line are the battle's), every span dropped in turn.
      const made = battle(seed).terrain;
      const t = new Terrain(made.seed, ROWS, made.recipe);
      t.ensure(0, 680 * TS);
      for (let c0 = CHUNK * 4; c0 < 660; c0++) {
        const r0 = Array.from({ length: ROWS }, (_, r) => r).find((r) => t.tile(c0, r)?.mat === 'railBridge');
        if (r0 === undefined) continue;
        t.damage(c0, r0, 1e9, []);
        const fallen: [number, number][] = [];
        for (let c = c0; c < c0 + 40; c++) for (let r = 0; r < ROWS; r++) if (t.tile(c, r)?.sunk === 'railBridge') fallen.push([c, r]);
        const cut = fallen.map(([c]) => c).filter((c) => t.lineCut(c, 0));
        if (cut.length) {
          const x0 = Math.min(...cut);
          // The furthest a car's middle comes: half its length short of the break.
          const last = Math.floor((x0 * TS - half) / TS);
          for (const [c, r] of fallen) {
            const y = t.trackY((c + 0.5) * TS, 0);
            if (c <= last && r >= Math.floor((y - TRAIN.derail.scatter[1]) / TS) && r <= Math.floor((y + TRAIN.derail.scatter[1]) / TS)) {
              cases.push({ seed, col: x0 });
              break;
            }
          }
        }
        c0 = Math.max(...fallen.map(([c]) => c));
      }
    }
    expect(cases.length).toBeGreaterThan(0);
    const refused: number[] = [];
    for (const { seed, col } of cases) {
      const w = quiet(battle(seed));
      w.train!.raid = null;
      const t = w.terrain;
      t.ensure(0, (col + 40) * TS);
      const r0 = Array.from({ length: ROWS }, (_, r) => r).find((r) => t.tile(col, r)?.mat === 'railBridge')!;
      t.damage(col, r0, 1e9, w.events);
      if (!t.lineCut(col, 0)) continue;
      // Every tile the span fell onto, as it lies there.
      const span: { c: number; r: number; was: string }[] = [];
      for (let c = col - 4; c < col + 40; c++) for (let r = 0; r < ROWS; r++) if (t.tile(c, r)?.sunk) span.push({ c, r, was: JSON.stringify(t.tile(c, r)) });
      // The car whose middle first comes into the column two short of the break, destroyed by the hull's fire.
      for (let i = 0; i < 60 * 240; i++) {
        const b = w.behemoth;
        b.y = t.laneY(b.x);
        stepWorld(w, { ...IDLE_COMMAND, aimX: b.x + 200, aimY: b.y });
        w.events.length = 0;
        const tr = w.train!;
        const v = tr.vehicles.find((q) => q.alive && q.state === 'coupled' && q.x >= (col - 2) * TS && q.x < col * TS);
        if (!v) continue;
        const e = w.enemies.find((u) => u.id === v.enemyId && u.alive)!;
        destroyEnemy(w, e, 'shot');
        if (span.some(({ c, r }) => c === Math.floor(v.x / TS) && r === Math.floor(v.y / TS))) refused.push(seed);
        break;
      }
      // What follows piles up behind it and burns; the span lies as it fell, tile for tile.
      for (let i = 0; i < 60 * 10; i++) {
        const b = w.behemoth;
        b.y = t.laneY(b.x);
        stepWorld(w, { ...IDLE_COMMAND, aimX: b.x + 200, aimY: b.y });
        w.events.length = 0;
      }
      for (const { c, r, was } of span) expect(JSON.stringify(t.tile(c, r)), `seed ${seed} ${c},${r}`).toBe(was);
    }
    // On this machine 2 of the 5 cases throw the wreck onto the span (seeds 74 and 83: toward the far
    // track, onto the span's tile there); the deploy's runner may differ in a case or two.
    expect(refused.length).toBeGreaterThan(0);
  });
});
