import { describe, expect, it } from 'vitest';
import { BIOME_IDS, type BiomeId } from '../../src/content/biomes';
import { ENEMIES, type EnemyId } from '../../src/content/enemies';
import { blocksChannel, floats, MATERIALS, type BoatMobility, type MaterialId, type UnitMobility } from '../../src/content/terrain';
import { BOATS, TERRAIN_GEN } from '../../src/content/tuning';
import { tailX } from '../../src/sim/ai/steer';
import { IDLE_COMMAND } from '../../src/sim/behemoth';
import { crossoversPast, leash, riverRun, riverSpot, wreckAhead, wreckBetween, wreckShut } from '../../src/sim/boat';
import { devDropSpan } from '../../src/sim/dev';
import { spawnEnemy } from '../../src/sim/enemies';
import type { Enemy } from '../../src/sim/entities';
import type { SimEvent } from '../../src/sim/events';
import { frameRight, inFrame } from '../../src/sim/frame';
import { newRun } from '../../src/sim/run';
import { entryPoint } from '../../src/sim/spawner';
import { Terrain } from '../../src/sim/terrain';
import { battleRiver, createWorld, stepWorld, type World } from '../../src/sim/world';

/**
 * A road bridge fallen into the river (SPEC §W4; the user's ruling of Dec 25, 2026: it blocks boats
 * while it is on the screen and for a short while after; `blocksChannel` in content/terrain.ts,
 * `wreckShut`, `wreckAhead`, `wreckBetween`, `underSpan`, `leash` in sim/boat.ts, `shortOf` in
 * sim/ai/patrol.ts, `devDropSpan` in sim/dev.ts): its wreckage blocks every boat from wherever it
 * lies ahead, through the view, until it is more than `BOATS.wreck.open` behind the view, then none;
 * a footbridge's or a rail bridge's never does. A boat under it as it falls is lost; a patrol boat
 * that comes up to it holds short of it until it opens, then goes on through and catches the hull
 * up, kept meanwhile further behind the view than other units. Where and whether later boats are
 * made, and the most afloat, are what they were. Everything that is not a boat finds it what it
 * was. Over seeds and biomes, no layout pinned. The boats themselves are tests/sim/boats.test.ts,
 * patrolBoat.test.ts, and gunboat.test.ts.
 */

const TS = TERRAIN_GEN.tileSize;
const CHUNK = TERRAIN_GEN.chunkCols;
const ROWS = 21;
const END = battleRiver().end;
const BOAT = ENEMIES.patrolBoat;
const DRAFTS: BoatMobility[] = ['shallowDraft', 'deepDraft'];
const OTHERS: UnitMobility[] = ['tracked', 'foot', 'hover', 'ski', 'walker'];
const ROAD: MaterialId[] = ['bridge', 'lightBridge'];
const LONG = { timeout: 240_000 };
const col = (x: number) => Math.floor(x / TS);

/** A river Assault with nothing on it but what a test puts there: the hull's guns quiet, and nothing that hits it harms it. */
function river(seed: number, biome: BiomeId, extra: Partial<Parameters<typeof createWorld>[0]> = {}): World {
  const w = createWorld({ seed, frameWidth: 324, fieldRows: ROWS, recipe: { biome, approach: null }, river: 'on', ...extra });
  w.encounter.off = true;
  w.behemoth.autoEnabled.fill(false);
  w.behemoth.invulnerable = true;
  return w;
}

/** The hull kept on the lane, at cruise or (`throttle` 1) flat out: over the bridges, never into the river. */
function drive(w: World, throttle: 0 | 1 = 0): void {
  const b = w.behemoth;
  const lane = w.terrain.laneY(b.x + 3 * TS);
  stepWorld(w, { ...IDLE_COMMAND, throttle, steer: Math.abs(lane - b.y) < 3 ? 0 : lane > b.y ? 1 : -1, aimX: b.x + 200, aimY: b.y });
}

/** The tiles of the road bridge at a river battle's crossover. */
function deck(t: Terrain, crossover: number): { c: number; r: number }[] {
  const k = t.waterway()!.crossovers[crossover]!;
  const tiles: { c: number; r: number }[] = [];
  for (let c = Math.floor(k.col) - 10; c <= Math.floor(k.col) + 10; c++) for (let r = 0; r < ROWS; r++) if (ROAD.includes(t.tile(c, r)?.mat as MaterialId)) tiles.push({ c, r });
  return tiles;
}

/** The hull driven over the first crossover's bridge until its tail is `past` tiles beyond the bridge's column. */
function across(w: World, past: number, throttle: 0 | 1 = 0): void {
  const k = w.terrain.waterway()!.crossovers[0]!;
  while (tailX(w.behemoth) <= (k.col + past + 0.5) * TS) drive(w, throttle);
}

/** The tiles of a crossover's fallen road bridge, its wreck. */
function wreck(t: Terrain, crossover: number): { c: number; r: number }[] {
  const k = t.waterway()!.crossovers[crossover]!;
  const tiles: { c: number; r: number }[] = [];
  for (let c = Math.floor(k.col) - 10; c <= Math.floor(k.col) + 10; c++) for (let r = 0; r < ROWS; r++) if (ROAD.includes(t.tile(c, r)?.sunk as MaterialId)) tiles.push({ c, r });
  return tiles;
}

/** Whether any of a crossover's wreck blocks boats now. */
const shut = (w: World, crossover = 0) => wreck(w.terrain, crossover).some(({ c, r }) => wreckShut(w, c, r));
/** Whether a boat's middle is on wreckage that blocks now. */
const inShut = (w: World, e: Enemy) => wreckShut(w, col(e.x), col(e.y));

/** A patrol boat the hull's fire can't sink, mid-river at a tile column. */
function launch(w: World, column: number, id: EnemyId = 'patrolBoat'): Enemy {
  const run = riverRun(w.terrain, ENEMIES[id], column)!;
  const e = spawnEnemy(w, id, (column + 0.5) * TS, ((run[0] + run[1] + 1) / 2) * TS);
  e.def = { ...e.def, hp: 1e6 };
  e.hp = 1e6;
  return e;
}

describe('what a fallen span is to a boat', () => {
  it("the terrain floats a boat on a fallen span's water as on any: only a road bridge's wreck, girder or light, can block a boat, and that is the boat's own rule", () => {
    expect((Object.keys(MATERIALS) as MaterialId[]).filter((mat) => blocksChannel(mat))).toEqual(['bridge', 'lightBridge']);
    expect(blocksChannel(undefined)).toBe(false);
    for (const draft of DRAFTS) {
      expect(floats(draft, 'water')).toBe(true);
      for (const mat of ROAD) expect(floats(draft, mat, 'water'), mat).toBe(true);
    }
  });

  it("over a river battle's ground: both drafts pass under the standing bridge; its wreck blocks both while it is ahead or in view, and until it is more than `open` behind the view, then neither; no tile's material changes for it", () => {
    for (const biome of BIOME_IDS) {
      for (const seed of [1, 2, 3]) {
        const name = `${biome} seed ${seed}`;
        const w = river(seed, biome);
        const t = w.terrain;
        t.ensure(0, (END + CHUNK) * TS);
        for (const crossover of [0, 1]) {
          const tiles = deck(t, crossover);
          expect(tiles.length, name).toBeGreaterThan(8);
          const wet = tiles.filter(({ c, r }) => t.tile(c, r)!.under === 'water');
          expect(wet.length, name).toBeGreaterThan(0);
          for (const { c, r } of wet) for (const draft of DRAFTS) expect(t.speedAt((c + 0.5) * TS, (r + 0.5) * TS, draft), name).toBe(1);
          for (const { c, r } of tiles) expect(wreckShut(w, c, r), name).toBe(false);
          const under = tiles.map(({ c, r }) => t.tile(c, r)!.under);
          const events: SimEvent[] = [];
          t.damage(tiles[0]!.c, tiles[0]!.r, Infinity, events);
          expect(events.some((ev) => ev.type === 'bridgeCollapse'), name).toBe(true);
          const left = w.frame.left;
          for (const [i, { c, r }] of tiles.entries()) {
            const tile = t.tile(c, r)!;
            // The whole span went, and lies in what was under it (water, shallows, the arctic's ice), a tile of that with the wreck named on it.
            expect(ROAD.includes(tile.sunk!), name).toBe(true);
            expect(tile.mat, name).toBe(under[i]);
            for (const draft of DRAFTS) expect(t.speedAt((c + 0.5) * TS, (r + 0.5) * TS, draft), name).toBe(tile.mat === 'water' || (draft === 'shallowDraft' && tile.mat === 'shallows') ? 1 : 0);
            // Ahead of the view, in it, and behind it up to `open`: it blocks. Further behind: it does not.
            expect(wreckShut(w, c, r), `${name} column ${c} row ${r}`).toBe(true);
            w.frame.left = (c + 1) * TS + BOATS.wreck.open - 1;
            expect(wreckShut(w, c, r), name).toBe(true);
            w.frame.left = (c + 1) * TS + BOATS.wreck.open;
            expect(wreckShut(w, c, r), name).toBe(false);
            w.frame.left = left;
          }
        }
      }
    }
  });

  it('the wreckage lies bank to bank: while it blocks, no water a boat may move on leads past it; once it is well behind the view the river is whole again', LONG, () => {
    for (const biome of BIOME_IDS) {
      for (const id of ['patrolBoat', 'gunboat'] as const) {
        const name = `${biome} ${id}`;
        const passes = (fallen: boolean, opened = false): boolean => {
          const w = river(2, biome);
          const t = w.terrain;
          t.ensure(0, (END + CHUNK) * TS);
          const k = t.waterway()!.crossovers[0]!;
          if (fallen) t.damage(deck(t, 0)[0]!.c, deck(t, 0)[0]!.r, Infinity, []);
          if (opened) w.frame.left = (k.col + 20) * TS + BOATS.wreck.open;
          const wet = (c: number, r: number) => t.speedAt((c + 0.5) * TS, (r + 0.5) * TS, ENEMIES[id].mobility) > 0 && !wreckShut(w, c, r);
          const start = { c: Math.floor(k.col) - 3, r: 0 };
          while (!wet(start.c, start.r)) start.r++;
          const reached = new Set<string>([`${start.c},${start.r}`]);
          // Everywhere a boat just short of the bridge can get to over water it may move on (a flood fill).
          const queue = [start];
          while (queue.length > 0) {
            const at = queue.pop()!;
            for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
              const next = { c: at.c + dc, r: at.r + dr };
              if (next.r < 0 || next.r >= ROWS || next.c < 0 || next.c > END || reached.has(`${next.c},${next.r}`) || !wet(next.c, next.r)) continue;
              reached.add(`${next.c},${next.r}`);
              queue.push(next);
            }
          }
          return [...reached].some((key) => Number(key.split(',')[0]) > k.col + 12);
        };
        // A gunboat's stretch under the bridge ends at the fords either side, so it never gets far in any case: the shallow draft is the proof.
        if (id === 'patrolBoat') {
          expect(passes(false), name).toBe(true);
          expect(passes(true, true), name).toBe(true);
        }
        expect(passes(true), name).toBe(false);
      }
    }
  });

  it('a fallen footbridge or rail bridge blocks no boat, ever; a fallen road bridge does while it is near the view', () => {
    for (const mat of ['footbridge', 'railBridge', 'bridge', 'lightBridge'] as MaterialId[]) {
      const w = createWorld({ seed: 1, frameWidth: 324, fieldRows: ROWS });
      w.encounter.off = true;
      const t = w.terrain;
      const c0 = col(w.behemoth.x) + 10;
      for (let c = c0 - 2; c <= c0 + 8; c++) for (let r = 6; r <= 12; r++) Object.assign(t.tile(c, r)!, { mat: 'water', state: 'intact', hp: MATERIALS.water.maxHp, under: undefined });
      for (let c = c0; c <= c0 + 6; c++) for (let r = 8; r <= 10; r++) Object.assign(t.tile(c, r)!, { mat, state: 'intact', hp: MATERIALS[mat].maxHp, under: 'water' });
      for (const draft of DRAFTS) expect(t.speedAt((c0 + 3.5) * TS, 9.5 * TS, draft), mat).toBe(1);
      for (let c = c0; c <= c0 + 6; c++) for (let r = 8; r <= 10; r++) t.damage(c, r, Infinity, []);
      for (let c = c0; c <= c0 + 6; c++) {
        for (let r = 8; r <= 10; r++) {
          const tile = t.tile(c, r)!;
          expect([tile.mat, tile.sunk], mat).toEqual(['water', mat]);
          for (const draft of DRAFTS) expect(t.speedAt((c + 0.5) * TS, (r + 0.5) * TS, draft), mat).toBe(1);
          expect(wreckShut(w, c, r), mat).toBe(ROAD.includes(mat));
        }
      }
    }
  });
});

describe('everything that is not a boat finds a fallen span what it was', () => {
  it('every way of moving, a boat\'s too, goes over its tiles at the speed of the same tiles with no wreckage on them, as far as the terrain says', () => {
    for (const biome of BIOME_IDS) {
      const t = new Terrain(3, ROWS, { biome, approach: null, river: battleRiver() });
      t.ensure(0, (END + CHUNK) * TS);
      const tiles = deck(t, 0);
      t.damage(tiles[0]!.c, tiles[0]!.r, Infinity, []);
      for (const { c, r } of tiles) {
        const tile = t.tile(c, r)!;
        const sunk = tile.sunk;
        expect(sunk, biome).toBeDefined();
        // Nor does the terrain ask it of a boat: what it does to one is the boat's own rule (`wreckAhead`).
        const all = [...OTHERS, ...DRAFTS];
        const with_ = all.map((m) => t.speedAt((c + 0.5) * TS, (r + 0.5) * TS, m));
        delete tile.sunk;
        expect(all.map((m) => t.speedAt((c + 0.5) * TS, (r + 0.5) * TS, m)), biome).toEqual(with_);
        tile.sunk = sunk!;
      }
    }
  });

  it('the hull fords it, and a tank, troops, and a hovercraft move at it, exactly as over the same water with the wreckage taken away', LONG, () => {
    for (const biome of ['temperate', 'arctic', 'desert'] as const) {
      /** The battle played with the first span down from the start, the hull driving its lane straight into where the bridge was. */
      const play = (cleared: boolean) => {
        const w = river(4, biome);
        const t = w.terrain;
        const k = t.waterway()!.crossovers[0]!;
        t.ensure(0, (k.col + 40) * TS);
        const tiles = deck(t, 0);
        t.damage(tiles[0]!.c, tiles[0]!.r, Infinity, []);
        if (cleared) for (const { c, r } of tiles) delete t.tile(c, r)!.sunk;
        while (w.behemoth.x < (k.col - 14) * TS) drive(w);
        const at = { x: (k.col - 6) * TS, y: w.terrain.laneY((k.col - 6) * TS) };
        const units = (['lightTank', 'infantry', 'hovercraft'] as const).map((id, i) => spawnEnemy(w, id, at.x + i * 14, at.y + (i - 1) * 20));
        for (let i = 0; i < 60 * 25; i++) drive(w);
        const b = w.behemoth;
        return { hull: [b.x, b.y, b.vx, b.treads.hp, ...b.drive.map((d) => d.hp)], units: units.map((e) => [e.alive, e.x, e.y]), waded: b.x > (k.col + 2) * TS };
      };
      const fallen = play(false);
      expect(fallen, biome).toEqual(play(true));
      expect(fallen.waded, biome).toBe(true);
    }
  });
});

describe('a boat under a span as it falls is lost with it', () => {
  it("by the rule for a unit on ground that gave way: destroyed by the hazard, a kill to the hull's credit, its salvage paid, nothing burning; exactly what a tank up on the span gets", () => {
    for (const biome of BIOME_IDS) {
      for (const seed of [1, 2]) {
        const name = `${biome} seed ${seed}`;
        const w = river(seed, biome);
        const t = w.terrain;
        const k = t.waterway()!.crossovers[0]!;
        t.ensure(0, (k.col + 20) * TS);
        const wet = deck(t, 0).filter(({ c, r }) => t.tile(c, r)!.under === 'water');
        expect(wet.length, name).toBeGreaterThanOrEqual(3);
        const ids = ['patrolBoat', 'gunboat', 'heavyTank'] as const;
        const units = ids.map((id, i) => spawnEnemy(w, id, (wet[i]!.c + 0.5) * TS, (wet[i]!.r + 0.5) * TS));
        // One on open water beside the bridge is not under it.
        const beside = launch(w, Math.floor(k.col) - 12);
        w.events.length = 0;
        t.damage(wet[0]!.c, wet[0]!.r, Infinity, w.events);
        stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });
        expect(units.map((e) => e.alive), name).toEqual([false, false, false]);
        expect(beside.alive, name).toBe(true);
        const lost = w.events.filter((ev): ev is Extract<SimEvent, { type: 'enemyDestroyed' }> => ev.type === 'enemyDestroyed');
        expect(lost.map((ev) => `${ev.enemy} ${ev.cause}`).sort(), name).toEqual(ids.map((id) => `${id} hazard`).sort());
        const paid = w.events.filter((ev): ev is Extract<SimEvent, { type: 'salvage' }> => ev.type === 'salvage' && ev.source === 'unit').map((ev) => ev.amount);
        expect(paid.sort((a, b) => a - b), name).toEqual(ids.map((id) => ENEMIES[id].salvage).sort((a, b) => a - b));
        expect(w.stats.kills, name).toBe(3);
        expect(w.fires.size, name).toBe(0);
      }
    }
  });
});

/** A river Assault with the hull just over the first bridge, the span dropped behind it, and the hull stopped there for good. */
function stranded(seed: number, biome: BiomeId, boats: number, drop = true): { w: World; held: Enemy[]; line: string } {
  // No boat of the battle's own (a mix that names a boat has only those it names), so the boats held are the test's alone.
  const w = river(seed, biome, { mix: { lightTank: 1, patrolBoat: 0 } });
  across(w, 3);
  const k = w.terrain.waterway()!.crossovers[0]!;
  // Boats coming up the river astern, short of the bridge (and no further astern than a unit is kept).
  const held = Array.from({ length: boats }, (_, i) => launch(w, Math.floor(k.col) - 7 - i));
  const line = drop ? devDropSpan(w, 'behind') : '';
  w.behemoth.immobilized = true;
  return { w, held, line };
}

const idle = (w: World) => stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });

describe('a patrol boat that comes up to the wreckage holds short of it while it blocks (the hull stopped just past it: the wreck stays in view)', () => {
  it('it stops on the water beside the wreckage, on its own side, and stays: a tile of travel at most over twenty seconds, never aground, never on it, never past', LONG, () => {
    let fired = 0;
    for (const biome of BIOME_IDS) {
      for (const seed of [1, 2]) {
        const name = `${biome} seed ${seed}`;
        const { w, held, line } = stranded(seed, biome, 1);
        expect(line, name).toMatch(/^Dropped the (girder|light) bridge \d+ behind: it blocks boats until well behind the view$/);
        const e = held[0]!;
        const t = w.terrain;
        const k = t.waterway()!.crossovers[0]!;
        let travel = 0;
        let last = { x: e.x, y: e.y };
        for (let i = 0; i < 60 * 30; i++) {
          idle(w);
          if (!w.enemies.includes(e) || !e.alive) throw new Error(`${name}: the boat was lost`);
          if (t.speedAt(e.x, e.y, e.def.mobility) !== 1) throw new Error(`${name}: aground at column ${col(e.x)} row ${col(e.y)}`);
          if (crossoversPast(t, e.x, e.y) !== 0) throw new Error(`${name}: it got past the wreckage`);
          if (inShut(w, e)) throw new Error(`${name}: on the wreckage`);
          // After ten seconds to come up and settle, how far it moves at all.
          if (i >= 60 * 10) travel += Math.hypot(e.x - last.x, e.y - last.y);
          last = { x: e.x, y: e.y };
          fired += w.events.filter((ev) => ev.type === 'fire' && ev.owner === 'enemy' && Math.hypot(ev.x - e.x, ev.y - e.y) < 20).length;
          w.events.length = 0;
        }
        expect(travel, name).toBeLessThan(TS);
        // Beside the wreckage: within the crossover's run of the bridge, `clear` rows off its deck.
        expect(Math.abs(e.x / TS - k.col), name).toBeLessThan(TERRAIN_GEN.waterway.crossover.run + 1);
        const off = Math.min(Math.abs(col(e.y) - (k.bridge.rows[0] - BOATS.wreck.clear)), Math.abs(col(e.y) - (k.bridge.rows[1] - 1 + BOATS.wreck.clear)));
        expect(off, name).toBe(0);
        // The hull stopped just past it, so the wreck is in view and blocks still.
        expect(shut(w), name).toBe(true);
      }
    }
    // And fires on while the hull is in its range and it is in view.
    expect(fired).toBeGreaterThan(10);
  });

  it('three of them hold in a line along it, apart, none moving back and forth', LONG, () => {
    for (const biome of BIOME_IDS) {
      const { w, held } = stranded(3, biome, 3);
      const t = w.terrain;
      let travel = 0;
      let last = held.map((e) => ({ x: e.x, y: e.y }));
      for (let i = 0; i < 60 * 30; i++) {
        idle(w);
        w.events.length = 0;
        for (const e of held) if (!e.alive || !w.enemies.includes(e) || t.speedAt(e.x, e.y, e.def.mobility) !== 1 || crossoversPast(t, e.x, e.y) !== 0 || inShut(w, e)) throw new Error(`${biome}: a boat lost, aground, on the wreckage, or past it`);
        if (i >= 60 * 14) travel += held.reduce((sum, e, n) => sum + Math.hypot(e.x - last[n]!.x, e.y - last[n]!.y), 0);
        last = held.map((e) => ({ x: e.x, y: e.y }));
      }
      expect(travel, biome).toBeLessThan(3 * TS);
      for (let a = 0; a < held.length; a++) for (let b = a + 1; b < held.length; b++) expect(Math.hypot(held[a]!.x - held[b]!.x, held[a]!.y - held[b]!.y), biome).toBeGreaterThan(BOAT.radius);
    }
  });

  it('through its astern spells too: it never leaves its place for one astern of the hull on its own side of the wreckage and comes back', LONG, () => {
    let astern = 0;
    for (const biome of BIOME_IDS) {
      const { w, held } = stranded(1, biome, 2);
      let travel = 0;
      let last = held.map((e) => ({ x: e.x, y: e.y }));
      for (let i = 0; i < 60 * 60; i++) {
        idle(w);
        w.events.length = 0;
        if (i >= 60 * 14) travel += held.reduce((sum, e, n) => sum + Math.hypot(e.x - last[n]!.x, e.y - last[n]!.y), 0);
        last = held.map((e) => ({ x: e.x, y: e.y }));
        if (i % 60 === 0) astern += held.filter((e) => e.ai.boat?.station === 'astern').length;
      }
      expect(travel, biome).toBeLessThan(2 * TS);
      expect(shut(w), biome).toBe(true);
    }
    // Their spells turned while they were held.
    expect(astern).toBeGreaterThan(10);
  });

  it('with the span standing the same boats go under it and on to the hull', LONG, () => {
    for (const biome of BIOME_IDS) {
      const { w, held } = stranded(1, biome, 1, false);
      for (let i = 0; i < 60 * 20; i++) idle(w);
      expect(crossoversPast(w.terrain, held[0]!.x, held[0]!.y), biome).toBe(1);
    }
  });
});

describe('once the wreck is well behind the view it blocks no boat', () => {
  /** Two boats coming up the river astern as the hull's tail comes off the first bridge, the span dropped behind it 3 tiles on, and the hull driven on. */
  function dropped(seed: number, biome: BiomeId, hull: 'class2' | 'skimmer', throttle: 0 | 1): { w: World; boats: Enemy[] } {
    const w = river(seed, biome, { behemoth: newRun(seed, hull).behemoth });
    across(w, 0, throttle);
    const k = w.terrain.waterway()!.crossovers[0]!;
    const boats = [launch(w, Math.floor(k.col) - 7), launch(w, Math.floor(k.col) - 9)];
    across(w, 3, throttle);
    expect(devDropSpan(w, 'behind'), `${biome} seed ${seed}`).toMatch(/^Dropped/);
    return { w, boats };
  }

  it('the boats held at it go through once it opens and come back within range of the hull, beside a Class II at cruise and a Skimmer flat out; none is dropped from the battle meanwhile, and none is ever on wreckage that blocks', LONG, () => {
    let wereHeld = 0;
    for (const [hull, throttle] of [['class2', 0], ['skimmer', 1]] as const) {
      for (const biome of BIOME_IDS) {
        for (const seed of [1, 2]) {
          const name = `${hull} ${biome} seed ${seed}`;
          const { w, boats } = dropped(seed, biome, hull, throttle);
          const t = w.terrain;
          const back = boats.map(() => false);
          const held = boats.map(() => false);
          for (let i = 0; i < 60 * 60 && back.includes(false); i++) {
            drive(w, throttle);
            w.events.length = 0;
            const blocks = shut(w);
            for (const [n, e] of boats.entries()) {
              if (back[n]) continue;
              if (!e.alive || !w.enemies.includes(e)) throw new Error(`${name}: boat ${n} ${e.alive ? 'dropped from the battle' : 'lost'} before it was back`);
              if (inShut(w, e)) throw new Error(`${name}: boat ${n} on wreckage that blocks, at column ${col(e.x)} row ${col(e.y)}`);
              const past = crossoversPast(t, e.x, e.y) > 0;
              if (blocks && past && !held[n] && i > 0) throw new Error(`${name}: boat ${n} got past the wreckage while it blocked`);
              if (blocks && !past) held[n] = true;
              if (past && !blocks && Math.hypot(e.x - w.behemoth.x, e.y - w.behemoth.y) < e.def.fireRange) back[n] = true;
            }
          }
          expect(back, name).toEqual([true, true]);
          wereHeld += held.filter(Boolean).length;
        }
      }
    }
    // Most were behind the wreck as it fell (a boat already under the bridge's run may be past it).
    expect(wereHeld).toBeGreaterThan(30);
  });

  it('a boat that comes up the river from astern once the wreck is well behind the view goes through it as through open water, never held', LONG, () => {
    for (const biome of BIOME_IDS) {
      for (const seed of [1, 2]) {
        const name = `${biome} seed ${seed}`;
        const { w, boats } = dropped(seed, biome, 'class2', 0);
        for (const e of boats) e.alive = false;
        while (shut(w)) drive(w);
        const k = w.terrain.waterway()!.crossovers[0]!;
        const e = launch(w, Math.floor(k.col) - 9);
        let through = false;
        for (let i = 0; i < 60 * 40 && !through; i++) {
          drive(w);
          w.events.length = 0;
          if (!w.enemies.includes(e)) throw new Error(`${name}: dropped from the battle`);
          if (wreckBetween(w, e.x, e.y, w.behemoth.x, w.behemoth.y) >= 0) throw new Error(`${name}: held at a wreck already behind the view`);
          through = crossoversPast(w.terrain, e.x, e.y) > 0 && Math.hypot(e.x - w.behemoth.x, e.y - w.behemoth.y) < e.def.fireRange;
        }
        expect(through, name).toBe(true);
      }
    }
  });

  it('wreckage ahead of the view blocks too: a boat beyond a span dropped ahead keeps to its side of it while the hull comes up', LONG, () => {
    for (const biome of BIOME_IDS) {
      const w = river(1, biome);
      const t = w.terrain;
      const k = t.waterway()!.crossovers[0]!;
      while (w.behemoth.x < (k.col - 30) * TS) drive(w);
      expect(devDropSpan(w, 'ahead'), biome).toMatch(/^Dropped/);
      // Beyond it, on the next reach, wanting to come down to the hull.
      const e = launch(w, Math.floor(k.col) + 10);
      for (let i = 0; i < 60 * 10; i++) {
        drive(w);
        w.events.length = 0;
        if (!e.alive || inShut(w, e) || crossoversPast(t, e.x, e.y) !== 1) throw new Error(`${biome}: the boat came through wreckage ahead, or is lost`);
      }
      expect(shut(w), biome).toBe(true);
    }
  });

  it('a boat on wreckage as it comes to block again (the last stand brings the view back) is not shut in: it moves off; one beside it may not move on', LONG, () => {
    for (const biome of BIOME_IDS) {
      const w = river(2, biome);
      const t = w.terrain;
      const k = t.waterway()!.crossovers[0]!;
      across(w, 3);
      const tiles = deck(t, 0);
      t.damage(tiles[0]!.c, tiles[0]!.r, Infinity, []);
      // A step for the span to finish falling, so the boat put on it after is not lost with it.
      idle(w);
      const wet = wreck(t, 0).filter(({ c, r }) => t.speedAt((c + 0.5) * TS, (r + 0.5) * TS, 'shallowDraft') === 1);
      const mid = wet[Math.floor(wet.length / 2)]!;
      const e = spawnEnemy(w, 'patrolBoat', (mid.c + 0.5) * TS, (mid.r + 0.5) * TS);
      expect(inShut(w, e), biome).toBe(true);
      // It moves freely, any way.
      for (const [dx, dy] of [[8, 0], [-8, 0], [0, 8], [0, -8]] as const) expect(wreckAhead(w, e, e.x + dx, e.y + dy), biome).toBe(false);
      // One on open water just short of the wreck may not move onto it.
      const row = k.bridge.rows[0] - BOATS.wreck.clear;
      const beside = { x: (mid.c + 0.5) * TS, y: (row + 0.5) * TS };
      const o = spawnEnemy(w, 'patrolBoat', beside.x, beside.y);
      expect(inShut(w, o), biome).toBe(false);
      expect(wreckAhead(w, o, o.x, o.y + 2 * TS), biome).toBe(true);
      o.alive = false;
      // Left to its behavior, the first comes off the wreckage within a few seconds and keeps off it.
      w.encounter.off = true;
      w.behemoth.immobilized = true;
      let off = -1;
      for (let i = 0; i < 60 * 10; i++) {
        idle(w);
        if (off < 0 && !inShut(w, e)) off = i;
        if (off >= 0 && inShut(w, e)) throw new Error(`${biome}: back onto the wreckage`);
      }
      expect(off, biome).toBeGreaterThanOrEqual(0);
      expect(off, biome).toBeLessThan(60 * 5);
    }
  });

  it('a boat that outruns the hull is kept `leash` further behind the view than other units; a gunboat and every other unit are dropped where they were', () => {
    const w = river(1, 'temperate');
    for (let i = 0; i < 60 * 20; i++) drive(w);
    const x = w.frame.left - 200 - 0.6 * BOATS.leash;
    const units = (['patrolBoat', 'gunboat', 'lightTank'] as const).map((id, i) => spawnEnemy(w, id, x, 4 * TS + i * 30));
    expect(units.map(leash)).toEqual([BOATS.leash, 0, 0]);
    drive(w);
    expect(units.map((e) => w.enemies.includes(e))).toEqual([true, false, false]);
    // The ground is kept as far back as that.
    expect(w.terrain.tileAt(x, 4 * TS), 'ground under it').toBeDefined();
    units[0]!.x = w.frame.left - 200 - BOATS.leash - 1;
    drive(w);
    expect(w.enemies.includes(units[0]!)).toBe(false);
  });
});

describe('a fallen span changes nothing about where or whether later boats are made, or how they are counted', () => {
  it('boats held at the wreckage count against the most afloat as any boat does; a wave\'s boat from astern comes up the river behind it as before any span fell', () => {
    for (const biome of BIOME_IDS) {
      const ahead = (w: World) => riverSpot(w, BOAT, frameRight(w.frame) + 110);
      const open = stranded(2, biome, BOATS.afloat, false);
      const cut = stranded(2, biome, BOATS.afloat);
      for (const x of [open, cut]) {
        expect(x.held.every((e) => x.w.enemies.includes(e)), biome).toBe(true);
        expect(ahead(x.w), biome).toBeNull();
      }
      for (const seed of [1, 2]) {
        const a = stranded(seed, biome, 0, false).w;
        const b = stranded(seed, biome, 0).w;
        const before = entryPoint(a, BOAT, 'behind')!;
        expect(before.x, biome).toBeLessThan(a.frame.left);
        expect(entryPoint(b, BOAT, 'behind'), biome).toEqual(before);
        expect(b.rng.next(), biome).toBe(a.rng.next());
      }
    }
  });

  it('over whole river Assaults with the first span dropped behind the hull: boats still come from both ways, never more than the cap afloat, and none is ever on wreckage that blocks', LONG, () => {
    let after = 0;
    let astern = 0;
    for (const biome of BIOME_IDS) {
      for (const seed of [1, 2]) {
        const name = `${biome} seed ${seed}`;
        const w = createWorld({ seed, frameWidth: 324, fieldRows: ROWS, recipe: { biome, approach: null }, river: 'on', mix: { patrolBoat: 3, gunboat: 1, lightTank: 1 } });
        w.behemoth.invulnerable = true;
        across(w, 3);
        expect(devDropSpan(w, 'behind'), name).toMatch(/^Dropped/);
        const seen = new Set(w.enemies.map((e) => e.id));
        for (let i = 0; i < 60 * 200 && w.extractedAt === null; i++) {
          drive(w);
          w.events.length = 0;
          let afloat = 0;
          for (const e of w.enemies) {
            if (!e.def.boat || !e.alive) continue;
            if (w.terrain.speedAt(e.x, e.y, e.def.mobility) !== 1) throw new Error(`${name}: a ${e.def.id} aground at column ${col(e.x)} row ${col(e.y)}`);
            if (inShut(w, e)) throw new Error(`${name}: a ${e.def.id} on wreckage that blocks, at column ${col(e.x)}`);
            if (e.def.boat.draft === 'shallow') afloat++;
            if (seen.has(e.id)) continue;
            seen.add(e.id);
            after++;
            if (e.x < w.behemoth.x) astern++;
            if (inFrame(w.frame, e)) throw new Error(`${name}: a ${e.def.id} made in view`);
          }
          if (afloat > BOATS.afloat) throw new Error(`${name}: ${afloat} boats afloat`);
        }
      }
    }
    expect(after).toBeGreaterThan(10);
    expect(astern).toBeGreaterThan(0);
  });
});

describe('the dev lever that brings a span down (`devDropSpan`)', () => {
  it('ahead: the nearest standing road bridge within its reach falls whole into its river, and it says which and how far; with none in reach it says so', () => {
    for (const biome of BIOME_IDS) {
      const w = river(1, biome);
      const t = w.terrain;
      const k = t.waterway()!.crossovers[0]!;
      // From the start the first bridge is out of its reach, and nothing is behind.
      expect(devDropSpan(w, 'ahead'), biome).toBe('No standing road bridge ahead');
      expect(devDropSpan(w, 'behind'), biome).toBe('No standing road bridge behind');
      while (w.behemoth.x < (k.col - 30) * TS) drive(w);
      const tiles = deck(t, 0);
      const kind = t.tile(tiles[0]!.c, tiles[0]!.r)!.mat === 'bridge' ? 'girder' : 'light';
      w.events.length = 0;
      const line = devDropSpan(w, 'ahead');
      expect(line, biome).toMatch(new RegExp(`^Dropped the ${kind} bridge \\d+ ahead: it blocks boats until well behind the view$`));
      expect(Number(line.match(/\d+/)![0]), biome).toBeGreaterThan(20 * TS);
      expect(Number(line.match(/\d+/)![0]), biome).toBeLessThan(40 * TS);
      expect(w.events.filter((ev) => ev.type === 'bridgeCollapse'), biome).toHaveLength(1);
      expect(deck(t, 0), biome).toEqual([]);
      for (const { c, r } of tiles) expect(ROAD.includes(t.tile(c, r)!.sunk!), biome).toBe(true);
      // The second bridge is far out of reach: nothing more to drop from here.
      expect(devDropSpan(w, 'ahead'), biome).toBe('No standing road bridge ahead');
    }
  });

  it('behind: the bridge the hull has just crossed, and nothing ahead of the hull is touched', () => {
    for (const biome of BIOME_IDS) {
      const w = river(2, biome);
      across(w, 3);
      const t = w.terrain;
      const tiles = deck(t, 0);
      expect(tiles.length, biome).toBeGreaterThan(0);
      expect(devDropSpan(w, 'behind'), biome).toMatch(/^Dropped the (girder|light) bridge \d+ behind: it blocks boats until well behind the view$/);
      expect(deck(t, 0), biome).toEqual([]);
      expect(devDropSpan(w, 'behind'), biome).toBe('No standing road bridge behind');
    }
  });

  it('on a field with no bridge it says there is none, either way, and changes nothing', () => {
    const w = createWorld({ seed: 1, frameWidth: 324, fieldRows: ROWS });
    w.encounter.off = true;
    w.terrain.ensure(0, w.behemoth.x + 1400);
    for (let c = 0; c <= col(w.behemoth.x + 1400); c++) for (let r = 0; r < ROWS; r++) Object.assign(w.terrain.tile(c, r)!, { mat: 'ground', state: 'intact', hp: MATERIALS.ground.maxHp, under: undefined });
    w.events.length = 0;
    expect(devDropSpan(w, 'ahead')).toBe('No standing road bridge ahead');
    expect(devDropSpan(w, 'behind')).toBe('No standing road bridge behind');
    expect(w.events).toEqual([]);
    // A footbridge is no road bridge: the lever leaves it standing.
    const c0 = col(w.behemoth.x) + 10;
    for (let r = 8; r <= 10; r++) Object.assign(w.terrain.tile(c0, r)!, { mat: 'footbridge', state: 'intact', hp: MATERIALS.footbridge.maxHp, under: 'water' });
    expect(devDropSpan(w, 'ahead')).toBe('No standing road bridge ahead');
    expect(w.terrain.tile(c0, 9)!.mat).toBe('footbridge');
  });
});
