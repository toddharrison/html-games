import { describe, expect, it } from 'vitest';
import { BIOME_IDS, type BiomeId } from '../../src/content/biomes';
import { ENEMIES, type EnemyId } from '../../src/content/enemies';
import { blocksChannel, floats, MATERIALS, type BoatMobility, type MaterialId, type UnitMobility } from '../../src/content/terrain';
import { BOATS, TERRAIN_GEN } from '../../src/content/tuning';
import { tailX } from '../../src/sim/ai/steer';
import { IDLE_COMMAND } from '../../src/sim/behemoth';
import { crossoversPast, cutOff, riverRun, riverSpot } from '../../src/sim/boat';
import { devDropSpan } from '../../src/sim/dev';
import { spawnEnemy } from '../../src/sim/enemies';
import type { Enemy } from '../../src/sim/entities';
import type { SimEvent } from '../../src/sim/events';
import { frameRight, inFrame } from '../../src/sim/frame';
import { entryPoint } from '../../src/sim/spawner';
import { Terrain } from '../../src/sim/terrain';
import { battleRiver, createWorld, stepWorld, type World } from '../../src/sim/world';

/**
 * A road bridge fallen into the river (SPEC §W4; `blocksChannel` and `floats` in content/terrain.ts,
 * `Terrain.speedAt`, sim/boat.ts, `shortOf` in sim/ai/patrol.ts, `devDropSpan` in sim/dev.ts): its
 * wreckage stops every boat for the rest of the battle, where a standing bridge and plain water do
 * not, and a footbridge's or a rail bridge's does not. A boat under it as it falls is lost; a patrol
 * boat that comes up to it holds short of it and stays there; a boat it cuts off from the hull for
 * good is not counted against the most afloat, and later boats come from the side that can reach
 * the hull. Everything that is not a boat finds it what it was. Over seeds and biomes, no layout
 * pinned. The boats themselves are tests/sim/boats.test.ts, patrolBoat.test.ts, and gunboat.test.ts.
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

/** The hull kept on the lane at cruise: over the bridges, never into the river. */
function drive(w: World): void {
  const b = w.behemoth;
  const lane = w.terrain.laneY(b.x + 3 * TS);
  stepWorld(w, { ...IDLE_COMMAND, steer: Math.abs(lane - b.y) < 3 ? 0 : lane > b.y ? 1 : -1, aimX: b.x + 200, aimY: b.y });
}

/** The tiles of the road bridge at a river battle's crossover. */
function deck(t: Terrain, crossover: number): { c: number; r: number }[] {
  const k = t.waterway()!.crossovers[crossover]!;
  const tiles: { c: number; r: number }[] = [];
  for (let c = Math.floor(k.col) - 10; c <= Math.floor(k.col) + 10; c++) for (let r = 0; r < ROWS; r++) if (ROAD.includes(t.tile(c, r)?.mat as MaterialId)) tiles.push({ c, r });
  return tiles;
}

/** The hull driven over the first crossover's bridge until its tail is `past` tiles beyond the bridge's column. */
function across(w: World, past: number): void {
  const k = w.terrain.waterway()!.crossovers[0]!;
  while (tailX(w.behemoth) <= (k.col + past + 0.5) * TS) drive(w);
}

/** A patrol boat the hull's fire can't sink, mid-river at a tile column. */
function launch(w: World, column: number, id: EnemyId = 'patrolBoat'): Enemy {
  const run = riverRun(w.terrain, ENEMIES[id], column)!;
  const e = spawnEnemy(w, id, (column + 0.5) * TS, ((run[0] + run[1] + 1) / 2) * TS);
  e.def = { ...e.def, hp: 1e6 };
  e.hp = 1e6;
  return e;
}

describe('what a fallen span is to a boat', () => {
  it("the wreck of a road bridge, girder or light, floats no boat of either draft; a footbridge's and a rail bridge's leave the water open, and so do a standing deck and plain water", () => {
    expect((Object.keys(MATERIALS) as MaterialId[]).filter((mat) => blocksChannel(mat))).toEqual(['bridge', 'lightBridge']);
    expect(blocksChannel(undefined)).toBe(false);
    for (const draft of DRAFTS) {
      for (const sunk of Object.keys(MATERIALS) as MaterialId[]) expect(floats(draft, 'water', undefined, sunk), `${draft} ${sunk}`).toBe(!ROAD.includes(sunk));
      expect(floats(draft, 'water')).toBe(true);
      for (const mat of ROAD) expect(floats(draft, mat, 'water'), mat).toBe(true);
    }
    expect(floats('shallowDraft', 'shallows', undefined, 'lightBridge')).toBe(false);
    expect(floats('shallowDraft', 'shallows', undefined, 'footbridge')).toBe(true);
  });

  it("over a river battle's ground: both drafts pass under the standing bridge at each crossover, and neither passes its wreck; no tile's material changes for it", () => {
    for (const biome of BIOME_IDS) {
      for (const seed of [1, 2, 3]) {
        const name = `${biome} seed ${seed}`;
        const t = new Terrain(seed, ROWS, { biome, approach: null, river: battleRiver() });
        t.ensure(0, (END + CHUNK) * TS);
        for (const crossover of [0, 1]) {
          const tiles = deck(t, crossover);
          expect(tiles.length, name).toBeGreaterThan(8);
          const wet = tiles.filter(({ c, r }) => t.tile(c, r)!.under === 'water');
          expect(wet.length, name).toBeGreaterThan(0);
          for (const { c, r } of wet) for (const draft of DRAFTS) expect(t.speedAt((c + 0.5) * TS, (r + 0.5) * TS, draft), name).toBe(1);
          const under = tiles.map(({ c, r }) => t.tile(c, r)!.under);
          const events: SimEvent[] = [];
          t.damage(tiles[0]!.c, tiles[0]!.r, Infinity, events);
          expect(events.some((ev) => ev.type === 'bridgeCollapse'), name).toBe(true);
          for (const [i, { c, r }] of tiles.entries()) {
            const tile = t.tile(c, r)!;
            // The whole span went, and lies in what was under it (water, shallows, the arctic's ice), as before this rule: a tile of that with the wreck named on it.
            expect(ROAD.includes(tile.sunk!), name).toBe(true);
            expect(tile.mat, name).toBe(under[i]);
            for (const draft of DRAFTS) expect(t.speedAt((c + 0.5) * TS, (r + 0.5) * TS, draft), `${name} column ${c} row ${r}`).toBe(0);
          }
        }
      }
    }
  });

  it('the wreckage lies bank to bank: no water a boat floats on leads past it, where the water under the standing bridge did', LONG, () => {
    for (const biome of BIOME_IDS) {
      for (const id of ['patrolBoat', 'gunboat'] as const) {
        const name = `${biome} ${id}`;
        const passes = (fallen: boolean): boolean => {
          const w = river(2, biome);
          const t = w.terrain;
          t.ensure(0, (END + CHUNK) * TS);
          const k = t.waterway()!.crossovers[0]!;
          if (fallen) t.damage(deck(t, 0)[0]!.c, deck(t, 0)[0]!.r, Infinity, []);
          const wet = (c: number, r: number) => t.speedAt((c + 0.5) * TS, (r + 0.5) * TS, ENEMIES[id].mobility) > 0;
          const start = { c: Math.floor(k.col) - 3, r: 0 };
          while (!wet(start.c, start.r)) start.r++;
          const reached = new Set<string>([`${start.c},${start.r}`]);
          // Everywhere a boat just short of the bridge can get to over water it floats on (a flood fill: the common move lets it onto no other tile).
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
        if (id === 'patrolBoat') expect(passes(false), name).toBe(true);
        expect(passes(true), name).toBe(false);
      }
    }
  });

  it('a fallen footbridge and a fallen rail bridge stop no boat', () => {
    for (const mat of ['footbridge', 'railBridge', 'bridge', 'lightBridge'] as MaterialId[]) {
      const t = new Terrain(1, ROWS);
      t.ensure(0, 2000);
      for (let c = 38; c <= 48; c++) for (let r = 6; r <= 12; r++) Object.assign(t.tile(c, r)!, { mat: 'water', state: 'intact', hp: MATERIALS.water.maxHp, under: undefined });
      for (let c = 40; c <= 46; c++) for (let r = 8; r <= 10; r++) Object.assign(t.tile(c, r)!, { mat, state: 'intact', hp: MATERIALS[mat].maxHp, under: 'water' });
      for (const draft of DRAFTS) expect(t.speedAt(43.5 * TS, 9.5 * TS, draft), mat).toBe(1);
      const events: SimEvent[] = [];
      for (let c = 40; c <= 46; c++) for (let r = 8; r <= 10; r++) t.damage(c, r, Infinity, events);
      for (let c = 40; c <= 46; c++) {
        for (let r = 8; r <= 10; r++) {
          const tile = t.tile(c, r)!;
          expect(tile.mat, mat).toBe('water');
          expect(tile.sunk, mat).toBe(mat);
          for (const draft of DRAFTS) expect(t.speedAt((c + 0.5) * TS, (r + 0.5) * TS, draft), mat).toBe(ROAD.includes(mat) ? 0 : 1);
        }
      }
    }
  });
});

describe('everything that is not a boat finds a fallen span what it was', () => {
  it('every other way of moving goes over its tiles at the speed of the same tiles with no wreckage on them', () => {
    for (const biome of BIOME_IDS) {
      const t = new Terrain(3, ROWS, { biome, approach: null, river: battleRiver() });
      t.ensure(0, (END + CHUNK) * TS);
      const tiles = deck(t, 0);
      t.damage(tiles[0]!.c, tiles[0]!.r, Infinity, []);
      for (const { c, r } of tiles) {
        const tile = t.tile(c, r)!;
        const sunk = tile.sunk;
        expect(sunk, biome).toBeDefined();
        const with_ = OTHERS.map((m) => t.speedAt((c + 0.5) * TS, (r + 0.5) * TS, m));
        delete tile.sunk;
        expect(OTHERS.map((m) => t.speedAt((c + 0.5) * TS, (r + 0.5) * TS, m)), biome).toEqual(with_);
        // And the boats would float there again: the wreckage alone is what stops them.
        expect(t.speedAt((c + 0.5) * TS, (r + 0.5) * TS, 'shallowDraft'), biome).toBe(tile.mat === 'water' || tile.mat === 'shallows' ? 1 : 0);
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
  const w = river(seed, biome, { mix: { lightTank: 1 } });
  across(w, 3);
  const k = w.terrain.waterway()!.crossovers[0]!;
  // Boats coming up the river astern, short of the bridge (and no further astern than a unit is kept).
  const held = Array.from({ length: boats }, (_, i) => launch(w, Math.floor(k.col) - 7 - i));
  const line = drop ? devDropSpan(w, 'behind') : '';
  w.behemoth.immobilized = true;
  return { w, held, line };
}

const idle = (w: World) => stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });

describe('a patrol boat that comes up to the wreckage holds short of it', () => {
  it('it stops on the water beside the wreckage, on its own side, and stays: a tile of travel at most over twenty seconds, never aground, never past', LONG, () => {
    let fired = 0;
    for (const biome of BIOME_IDS) {
      for (const seed of [1, 2]) {
        const name = `${biome} seed ${seed}`;
        const { w, held, line } = stranded(seed, biome, 1);
        expect(line, name).toMatch(/^Dropped the (girder|light) bridge \d+ behind: its wreckage blocks the river to boats$/);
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
        expect(cutOff(w, e.x, e.y), name).toBe(true);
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
        for (const e of held) if (!e.alive || !w.enemies.includes(e) || t.speedAt(e.x, e.y, e.def.mobility) !== 1 || crossoversPast(t, e.x, e.y) !== 0) throw new Error(`${biome}: a boat lost, aground, or past the wreckage`);
        if (i >= 60 * 14) travel += held.reduce((sum, e, n) => sum + Math.hypot(e.x - last[n]!.x, e.y - last[n]!.y), 0);
        last = held.map((e) => ({ x: e.x, y: e.y }));
      }
      expect(travel, biome).toBeLessThan(3 * TS);
      for (let a = 0; a < held.length; a++) for (let b = a + 1; b < held.length; b++) expect(Math.hypot(held[a]!.x - held[b]!.x, held[a]!.y - held[b]!.y), biome).toBeGreaterThan(BOAT.radius);
    }
  });

  it('with the span standing the same boats go under it and on to the hull', LONG, () => {
    for (const biome of BIOME_IDS) {
      const { w, held } = stranded(1, biome, 1, false);
      for (let i = 0; i < 60 * 20; i++) idle(w);
      expect(crossoversPast(w.terrain, held[0]!.x, held[0]!.y), biome).toBe(1);
      expect(cutOff(w, held[0]!.x, held[0]!.y), biome).toBe(false);
    }
  });
});

describe('a boat cut off from the hull for good no longer counts, and later boats come from the side that can reach it', () => {
  it('the most afloat counts only boats that can still reach the hull: with the cap of them stranded behind the wreckage another is made, ahead', () => {
    for (const biome of BIOME_IDS) {
      const ahead = (w: World) => riverSpot(w, BOAT, frameRight(w.frame) + 110);
      const open = stranded(2, biome, BOATS.afloat, false);
      const cut = stranded(2, biome, BOATS.afloat);
      expect(open.held.every((e) => !cutOff(open.w, e.x, e.y)), biome).toBe(true);
      for (const x of [open, cut]) expect(x.held.every((e) => x.w.enemies.includes(e)), biome).toBe(true);
      expect(ahead(open.w), biome).toBeNull();
      expect(cut.held.every((e) => cutOff(cut.w, e.x, e.y)), biome).toBe(true);
      const at = ahead(cut.w);
      expect(at, biome).not.toBeNull();
      expect(cutOff(cut.w, at!.x, at!.y), biome).toBe(false);
      // Boats on the hull's side of the wreckage count as ever.
      for (let i = 0; i < BOATS.afloat; i++) spawnEnemy(cut.w, 'patrolBoat', at!.x + i * 20, at!.y);
      expect(ahead(cut.w), biome).toBeNull();
    }
  });

  it('a boat that would come up the river from astern, behind the wreckage, comes down it from ahead instead; with the span standing, or once the hull is well past, it comes from astern', () => {
    for (const biome of BIOME_IDS) {
      for (const seed of [1, 2]) {
        const name = `${biome} seed ${seed}`;
        const open = stranded(seed, biome, 0, false).w;
        const astern = entryPoint(open, BOAT, 'behind')!;
        expect(astern.x, name).toBeLessThan(open.frame.left);
        const cut = stranded(seed, biome, 0).w;
        // No spot astern: where it would be made is behind the wreckage.
        expect(riverSpot(cut, BOAT, cut.frame.left - 110), name).toBeNull();
        const made = entryPoint(cut, BOAT, 'behind')!;
        expect(made, name).not.toBeNull();
        expect(made.x, name).toBeGreaterThan(frameRight(cut.frame));
        expect(cutOff(cut, made.x, made.y), name).toBe(false);
        // The same battle with the hull gone on a way: astern of it is past the wreckage now.
        const on = river(seed, biome);
        across(on, 3);
        devDropSpan(on, 'behind');
        for (let i = 0; i < 60 * 12; i++) drive(on);
        const later = entryPoint(on, BOAT, 'behind')!;
        expect(later.x, name).toBeLessThan(on.frame.left);
        expect(cutOff(on, later.x, later.y), name).toBe(false);
      }
    }
  });

  it("over whole river Assaults with the first span dropped behind the hull: no boat is made where it cannot reach the hull, boats still come, and never more than the cap of them can reach it", LONG, () => {
    let after = 0;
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
          let reach = 0;
          for (const e of w.enemies) {
            if (!e.def.boat || !e.alive) continue;
            if (w.terrain.speedAt(e.x, e.y, e.def.mobility) !== 1) throw new Error(`${name}: a ${e.def.id} aground at column ${col(e.x)} row ${col(e.y)}`);
            const cut = cutOff(w, e.x, e.y);
            if (e.def.boat.draft === 'shallow' && !cut) reach++;
            if (seen.has(e.id)) continue;
            seen.add(e.id);
            after++;
            if (cut) throw new Error(`${name}: a ${e.def.id} made behind the wreckage, at column ${col(e.x)}`);
            if (inFrame(w.frame, e)) throw new Error(`${name}: a ${e.def.id} made in view`);
          }
          if (reach > BOATS.afloat) throw new Error(`${name}: ${reach} boats afloat that can reach the hull`);
        }
      }
    }
    expect(after).toBeGreaterThan(10);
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
      expect(line, biome).toMatch(new RegExp(`^Dropped the ${kind} bridge \\d+ ahead: its wreckage blocks the river to boats$`));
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
      expect(devDropSpan(w, 'behind'), biome).toMatch(/^Dropped the (girder|light) bridge \d+ behind: its wreckage blocks the river to boats$/);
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
