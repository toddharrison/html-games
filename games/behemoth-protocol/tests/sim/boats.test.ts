import { describe, expect, it } from 'vitest';
import { BIOME_IDS, type BiomeId } from '../../src/content/biomes';
import { ENEMIES, type EnemyDef, type EnemyId } from '../../src/content/enemies';
import { MODES, type BattleModeId } from '../../src/content/modes';
import { draftSpeed, floats, hoverable, MATERIALS, skiable, walkerSpeed, type BoatMobility, type MaterialId, type MobilityId } from '../../src/content/terrain';
import { BOATS, SKI, TERRAIN_GEN, WALKER } from '../../src/content/tuning';
import { IDLE_COMMAND, hullBox } from '../../src/sim/behemoth';
import { boatSpeed, groundMix, riverRun, riverSpot, waterNear } from '../../src/sim/boat';
import { devSpawn } from '../../src/sim/dev';
import { endlessWorldOptions } from '../../src/sim/endless';
import { spawnEnemy } from '../../src/sim/enemies';
import type { Enemy } from '../../src/sim/entities';
import { frameRight, inFrame } from '../../src/sim/frame';
import { SIM_DT } from '../../src/sim/loop';
import { circleIntersectsBox } from '../../src/sim/math';
import { Terrain } from '../../src/sim/terrain';
import { resolve } from '../../src/sim/terrain/recipe';
import { waterwayKinds, WATER } from '../../src/sim/terrain/waterway';
import { battleRiver, createWorld, stepWorld, type World } from '../../src/sim/world';
import { hush } from './hush';

/**
 * Boats (SPEC §W4, sim/boat.ts): units that move on water only, by a draft. What each draft floats
 * on and how fast, over the ground of many river battles; a deep draft slowed where a shallow one is
 * not, and going on; every unit that is no boat moving as it did; where
 * boats are made (posts, waves, the last stand, the dev lever) and how many at once; and that a
 * battle with no river has none, whatever its mix says. Properties over seeds, no layout pinned.
 * The patrol boat itself is tests/sim/patrolBoat.test.ts.
 */

const TS = TERRAIN_GEN.tileSize;
const CHUNK = TERRAIN_GEN.chunkCols;
const ROWS = 21;
const END = battleRiver().end;
const BOAT = ENEMIES.patrolBoat;
/** The patrol boat with a deep draft, so the two drafts are told apart by nothing else (the gunboat itself is tests/sim/gunboat.test.ts). */
const DEEP: EnemyDef = { ...BOAT, mobility: 'deepDraft', boat: { ...BOAT.boat!, draft: 'deep' } };
const DRAFTS: BoatMobility[] = ['shallowDraft', 'deepDraft'];

/** A river battle's ground, laid from the first column to a chunk past the extraction line. */
function ground(seed: number, biome: BiomeId): Terrain {
  const t = new Terrain(seed, ROWS, { biome, approach: null, river: battleRiver() });
  t.ensure(0, (END + CHUNK) * TS);
  return t;
}

/** Six seeds a biome, built once. */
let built: { t: Terrain; name: string; biome: BiomeId }[] | null = null;
function grounds() {
  built ??= BIOME_IDS.flatMap((biome) => [1, 2, 3, 4, 5, 6].map((seed) => ({ t: ground(seed, biome), name: `${biome} seed ${seed}`, biome })));
  return built;
}

/** A battle as the game makes it, on a river or not. */
function battle(seed: number, biome: BiomeId, river: boolean, extra: Partial<Parameters<typeof createWorld>[0]> = {}): World {
  return createWorld({ seed, frameWidth: 324, fieldRows: ROWS, recipe: { biome, approach: null }, ...(river ? { river: 'on' as const } : {}), ...extra });
}

/** The hull kept on the lane at full throttle: over the bridges, never into the river. */
function drive(w: World): void {
  const b = w.behemoth;
  const lane = w.terrain.laneY(b.x + 3 * TS);
  stepWorld(w, { ...IDLE_COMMAND, throttle: 1, steer: Math.abs(lane - b.y) < 3 ? 0 : lane > b.y ? 1 : -1, aimX: b.x + 200, aimY: b.y });
}

/** Whether the tile under a unit is water a boat floats on. */
function afloat(w: World, e: Enemy): boolean {
  const tile = w.terrain.tileAt(e.x, e.y);
  return !!tile && floats(tile.mat, tile.under);
}

describe('what a boat floats on', () => {
  it('both drafts: water and shallows, open or under a deck, and nothing else; a deep draft at full speed on deep water and at `BOATS.shallows` on shallows', () => {
    for (const mat of Object.keys(MATERIALS) as MaterialId[]) {
      const wet = mat === 'water' || mat === 'shallows';
      expect(floats(mat), mat).toBe(wet);
      expect(draftSpeed('shallowDraft', mat), mat).toBe(wet ? 1 : 0);
      expect(draftSpeed('deepDraft', mat), mat).toBe(mat === 'water' ? 1 : mat === 'shallows' ? BOATS.shallows : 0);
    }
    expect(BOATS.shallows).toBeGreaterThan(0);
    expect(BOATS.shallows).toBeLessThan(1);
    // A deck is what it is built over.
    for (const deck of ['bridge', 'lightBridge', 'footbridge'] as MaterialId[]) {
      expect(draftSpeed('shallowDraft', deck, 'water')).toBe(1);
      expect(draftSpeed('shallowDraft', deck, 'shallows')).toBe(1);
      expect(draftSpeed('deepDraft', deck, 'water')).toBe(1);
      expect(draftSpeed('deepDraft', deck, 'shallows')).toBe(BOATS.shallows);
      for (const draft of DRAFTS) expect(draftSpeed(draft, deck, 'ground')).toBe(0);
    }
  });

  it("a unit that is no boat moves on every material, state, and deck as the material's table says, as before boats", () => {
    const t = new Terrain(1, ROWS, { biome: 'temperate', approach: null });
    t.ensure(0, 20 * TS);
    const tile = t.tile(5, 5)!;
    const [x, y] = [5.5 * TS, 5.5 * TS];
    for (const mat of Object.keys(MATERIALS) as MaterialId[]) {
      const table = MATERIALS[mat].speed;
      for (const state of Object.keys(table.tracked) as (keyof typeof table.tracked)[]) {
        for (const under of [undefined, 'water', 'shallows', 'ground'] as (MaterialId | undefined)[]) {
          Object.assign(tile, { mat, state });
          if (under) tile.under = under;
          else delete tile.under;
          const at = `${mat} ${state} over ${under}`;
          for (const m of Object.keys(table) as MobilityId[]) expect(t.speedAt(x, y, m), `${at} ${m}`).toBe(table[m][state]);
          expect(t.speedAt(x, y, 'hover'), at).toBe(hoverable(mat) ? 1 : table.tracked[state]);
          expect(t.speedAt(x, y, 'ski'), at).toBe(skiable(mat) ? 1 : table.foot[state] * SKI.offSnow);
          expect(t.speedAt(x, y, 'walker'), at).toBe(walkerSpeed(mat, state, WALKER.climb));
        }
      }
    }
  });

  it("a boat's mobility is its draft's, and what comes by water is a boat", () => {
    for (const def of Object.values(ENEMIES)) {
      const mobility = def.boat ? `${def.boat.draft}Draft` : null;
      expect(def.mobility === 'shallowDraft' || def.mobility === 'deepDraft' ? def.mobility : null, def.id).toBe(mobility);
      expect(def.spawn === 'water', def.id).toBe(def.boat !== undefined);
    }
  });

  it("over a river battle's ground: a shallow draft at full speed on all its water, a deep draft at full speed on deep water and at `BOATS.shallows` on shallows, neither off it; the arctic's ice is land to both", { timeout: 30_000 }, () => {
    let ice = 0;
    for (const { t, name, biome } of grounds()) {
      for (let col = 0; col < END; col++) {
        for (let row = 0; row < ROWS; row++) {
          const tile = t.tile(col, row)!;
          const water = tile.under ?? tile.mat;
          const x = (col + 0.5) * TS;
          const y = (row + 0.5) * TS;
          const shallow = t.speedAt(x, y, 'shallowDraft');
          const deep = t.speedAt(x, y, 'deepDraft');
          if (shallow !== (water === 'water' || water === 'shallows' ? 1 : 0) || deep !== (water === 'water' ? 1 : water === 'shallows' ? BOATS.shallows : 0)) throw new Error(`${name}: column ${col} row ${row} (${tile.mat} over ${tile.under}): shallow ${shallow}, deep ${deep}`);
          if (biome === 'arctic' && (tile.mat === 'ice' || tile.mat === 'thinIce')) ice++;
        }
      }
      // Off the field's sides there is no water.
      for (const mobility of DRAFTS) expect([t.speedAt(100, -8, mobility), t.speedAt(100, ROWS * TS + 8, mobility)], name).toEqual([0, 0]);
    }
    expect(ice).toBeGreaterThan(1000);
  });

  it('the river is one water to either draft from its first column to past the extraction line, under both bridges', () => {
    for (const { t, name } of grounds()) {
      let before: [number, number] | null = null;
      let decks = 0;
      for (let col = 0; col < END; col++) {
        const run = riverRun(t, BOAT, col);
        if (!run) throw new Error(`${name}: no water for a shallow draft at column ${col}`);
        // The deep draft has the same water, column by column.
        expect(riverRun(t, DEEP, col), `${name} column ${col}`).toEqual(run);
        // It can be followed from one column to the next: the two runs share a row.
        if (before && (run[0] > before[1] || run[1] < before[0])) throw new Error(`${name}: the water breaks between columns ${col - 1} and ${col}`);
        before = run;
        for (let row = run[0]; row <= run[1]; row++) if (t.tile(col, row)!.under) decks++;
      }
      expect(decks, name).toBeGreaterThan(0);
    }
  });

  it('a deep draft is slowed to `BOATS.shallows` from bank to bank at a ford or a shoal, where the shallow draft is not; every reach has one', { timeout: 10_000 }, () => {
    const rc = (t: Terrain) => resolve(t.recipe);
    for (const { t, name } of grounds()) {
      const plan = t.waterway()!;
      // A shoal is shallow from bank to bank for its whole length: no deep water in it, and the deep draft floats on all of it, slowed.
      for (const shoal of plan.shoals) {
        for (let col = shoal.cols[0]; col < shoal.cols[1]; col++) {
          expect(riverRun(t, DEEP, col, true), `${name} shoal column ${col}`).toBeNull();
          const run = riverRun(t, DEEP, col)!;
          expect(run, `${name} shoal column ${col}`).toEqual(riverRun(t, BOAT, col));
          for (let row = run[0]; row <= run[1]; row++) {
            expect(t.speedAt((col + 0.5) * TS, (row + 0.5) * TS, 'deepDraft'), `${name} shoal ${col},${row}`).toBe(BOATS.shallows);
            expect(t.speedAt((col + 0.5) * TS, (row + 0.5) * TS, 'shallowDraft'), `${name} shoal ${col},${row}`).toBe(1);
          }
        }
      }
      // So is a ford.
      let fords = 0;
      for (let col = 0; col < END; col++) {
        const kinds = waterwayKinds(t.seed, col, ROWS, rc(t));
        for (let row = 0; row < ROWS; row++) {
          if (kinds[row] !== WATER.ford) continue;
          fords++;
          expect(t.speedAt((col + 0.5) * TS, (row + 0.5) * TS, 'deepDraft'), `${name} ford ${col},${row}`).toBe(BOATS.shallows);
          expect(t.speedAt((col + 0.5) * TS, (row + 0.5) * TS, 'shallowDraft'), `${name} ford ${col},${row}`).toBe(1);
        }
      }
      expect(fords, name).toBeGreaterThan(0);
      // Most of the river has deep water, where it goes at its full speed.
      let deep = 0;
      for (let col = 0; col < END; col++) if (riverRun(t, DEEP, col, true)) deep++;
      expect(deep, name).toBeGreaterThan(END / 2);
    }
  });

  it('a battle with no river has no river water for a boat, whatever lakes and streams it has', () => {
    for (const biome of BIOME_IDS) {
      const t = new Terrain(3, ROWS, { biome, approach: null });
      t.ensure(0, 120 * TS);
      for (let col = 0; col < 120; col++) expect(riverRun(t, BOAT, col), biome).toBeNull();
    }
  });
});

describe('a deep draft goes on over the bar where a shallow draft does, slowed on it', () => {
  it('on its way down the river after the hull, the deep boat crosses the first ford or shoal at no more than `BOATS.shallows` of its speed and goes on past it with the shallow one', { timeout: 120_000 }, () => {
    let slowed = 0;
    for (const biome of BIOME_IDS) {
      for (const seed of [1, 2, 3]) {
        const name = `${biome} seed ${seed}`;
        const w = battle(seed, biome, true);
        w.encounter.off = true;
        hush(w);
        w.behemoth.invulnerable = true;
        const t = w.terrain;
        t.ensure(0, (END + CHUNK) * TS);
        // Both start on the deep channel ahead of the hull; the bar is the first column after it with no deep water.
        let col = Math.floor(w.behemoth.x / TS) + 4;
        while (!riverRun(t, DEEP, col, true)) col++;
        const run = riverRun(t, DEEP, col, true)!;
        let bar = col;
        while (riverRun(t, DEEP, bar, true)) bar++;
        const at = { x: (col + 0.5) * TS, y: (Math.floor((run[0] + run[1]) / 2) + 0.5) * TS };
        const deep = spawnEnemy(w, BOAT.id, at.x, at.y);
        deep.def = { ...DEEP, hp: 1e6 };
        const shallow = spawnEnemy(w, BOAT.id, at.x, at.y + (run[1] > run[0] ? TS : 0));
        shallow.def = { ...BOAT, hp: 1e6 };
        const top = boatSpeed(w, deep);
        let reach = { deep: deep.x, shallow: shallow.x };
        let fastest = 0;
        while (w.behemoth.x < (bar + 30) * TS && w.extractedAt === null) {
          const from = { x: deep.x, y: deep.y, pace: t.speedAt(deep.x, deep.y, 'deepDraft') };
          drive(w);
          for (const e of [deep, shallow]) {
            if (!w.enemies.includes(e)) continue;
            if (!e.alive) throw new Error(`${name}: a boat was lost with the hull on its lane`);
            if (!afloat(w, e)) throw new Error(`${name}: the ${e === deep ? 'deep' : 'shallow'} draft is on ${w.terrain.tileAt(e.x, e.y)?.mat} at column ${Math.floor(e.x / TS)}`);
          }
          // Over shallows, from one step to the next, the deep draft goes no faster than its share there.
          if (from.pace < 1 && t.speedAt(deep.x, deep.y, 'deepDraft') < 1) fastest = Math.max(fastest, Math.hypot(deep.x - from.x, deep.y - from.y) / SIM_DT);
          reach = { deep: Math.max(reach.deep, deep.x), shallow: Math.max(reach.shallow, shallow.x) };
        }
        // (A boat sliding along a bank, its way ahead shut, swerves by a step of its acceleration after its speed is capped: the common move's.)
        expect(fastest, name).toBeLessThanOrEqual(top * BOATS.shallows + deep.def.accel * SIM_DT + 1e-6);
        if (fastest > top * BOATS.shallows * 0.9) slowed++;
        expect(reach.deep, name).toBeGreaterThan((bar + 12) * TS);
        expect(reach.shallow, name).toBeGreaterThan((bar + 12) * TS);
      }
    }
    // It went over the shallows at their pace, not held up short of it.
    expect(slowed).toBeGreaterThanOrEqual(12);
  });
});

describe("a river battle's defenders have boats, and no other battle's", () => {
  const drawn = (mix: Partial<Record<EnemyId, number>>) => (Object.keys(mix) as EnemyId[]).filter((id) => ENEMIES[id].spawn !== 'objective' && !ENEMIES[id].rare && !ENEMIES[id].ownStream && !ENEMIES[id].boat);

  it("a river battle's mix has the patrol boat at its share of what the mix draws, in every biome; the same battle without the river has none", () => {
    for (const biome of BIOME_IDS) {
      const river = battle(4, biome, true);
      const plain = battle(4, biome, false);
      expect('patrolBoat' in plain.mix, biome).toBe(false);
      const sum = drawn(plain.mix).reduce((total, id) => total + plain.mix[id]!, 0);
      expect(river.mix.patrolBoat, biome).toBeCloseTo(BOATS.mix.patrolBoat! * sum, 9);
      expect({ ...river.mix, patrolBoat: undefined }, biome).toEqual({ ...plain.mix, patrolBoat: undefined });
    }
  });

  it('a mix that names the boat keeps its own weight on a river battle, and loses the boat on any other', () => {
    const mix = { lightTank: 2, patrolBoat: 5 };
    expect(battle(1, 'temperate', true, { mix }).mix).toEqual(mix);
    expect(battle(1, 'temperate', false, { mix }).mix).toEqual({ lightTank: 2 });
    expect(battle(1, 'temperate', true, { mix: { lightTank: 2 } }).mix).toEqual({ lightTank: 2, patrolBoat: BOATS.mix.patrolBoat! * 2 });
  });

  it('a mix the ground changes nothing of is handed back as it is', () => {
    const mix = { lightTank: 2, infantry: 1 };
    expect(groundMix(mix, false)).toBe(mix);
    const named = { lightTank: 2, patrolBoat: 1 };
    expect(groundMix(named, true)).toEqual(named);
  });

  it('no mode but an Assault has a boat in its mix, with ?river asked for and with a mix that names one; nor has an endless run', () => {
    for (const mode of Object.keys(MODES) as BattleModeId[]) {
      for (const mix of [undefined, { lightTank: 1, patrolBoat: 9 }]) {
        const w = createWorld({ seed: 3, frameWidth: 324, fieldRows: ROWS, objective: { mode, strength: 'normal' }, river: 'on', ...(mix ? { mix } : {}) });
        expect('patrolBoat' in w.mix, mode).toBe(mode === 'assault');
        expect(w.encounter.posts.some((p) => p.units.some((id) => ENEMIES[id].boat)) && mode !== 'assault', mode).toBe(false);
      }
    }
    const endless = createWorld({ ...endlessWorldOptions(3, 'class2', 324, ROWS), river: 'on' });
    expect('patrolBoat' in endless.mix).toBe(false);
  });

  it('a battle without the river plays through with no boat made and nothing of a boat on any unit, even with a mix that asks for boats only', { timeout: 120_000 }, () => {
    for (const mode of Object.keys(MODES) as BattleModeId[]) {
      for (const mix of [undefined, { patrolBoat: 1 }, { lightTank: 1, patrolBoat: 9 }]) {
        const w = createWorld({ seed: 5, frameWidth: 324, fieldRows: ROWS, objective: { mode, strength: 'normal' }, ...(mix ? { mix } : {}) });
        w.behemoth.invulnerable = true;
        for (let i = 0; i < 60 * 40; i++) {
          stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });
          for (const e of w.enemies) if (e.def.boat || 'boat' in e.ai) throw new Error(`${mode}: a ${e.def.id} with a boat's memory or block`);
        }
        expect(Object.keys(w.mix), mode).not.toContain('patrolBoat');
      }
    }
  });

  it('a unit that is no boat has none of its memory on a river battle either', { timeout: 60_000 }, () => {
    const w = battle(2, 'temperate', true);
    w.behemoth.invulnerable = true;
    let others = 0;
    for (let i = 0; i < 60 * 60; i++) {
      drive(w);
      for (const e of w.enemies) {
        if (e.def.boat) continue;
        others++;
        if ('boat' in e.ai) throw new Error(`a ${e.def.id} with a boat's memory`);
      }
    }
    expect(others).toBeGreaterThan(0);
  });
});

describe('where boats are made', () => {
  it("a river battle's posts and waves make boats on the river's water only, beyond the frame, never more than the cap at once; and a boat is never off its water", { timeout: 240_000 }, () => {
    let made = 0;
    let most = 0;
    const ends = { ahead: 0, astern: 0 };
    for (const biome of BIOME_IDS) {
      for (const seed of [1, 2, 3, 4]) {
        const name = `${biome} seed ${seed}`;
        const w = battle(seed, biome, true);
        w.behemoth.invulnerable = true;
        const seen = new Set<number>();
        for (let i = 0; i < 60 * 200 && w.extractedAt === null; i++) {
          drive(w);
          let now = 0;
          for (const e of w.enemies) {
            if (!e.def.boat || !e.alive) continue;
            // The cap is the shallow drafts' (a gunboat is one to a stretch instead: tests/sim/gunboat.test.ts).
            if (e.def.boat.draft === 'shallow') now++;
            if (!afloat(w, e)) throw new Error(`${name}: a boat on ${w.terrain.tileAt(e.x, e.y)?.mat} at column ${Math.floor(e.x / TS)} row ${Math.floor(e.y / TS)}`);
            if (seen.has(e.id)) continue;
            seen.add(e.id);
            made++;
            // Made on the river itself, out of view: ahead of the frame or astern of it.
            const run = riverRun(w.terrain, e.def, Math.floor(e.x / TS));
            const row = Math.floor(e.y / TS);
            if (!run || row < run[0] || row > run[1]) throw new Error(`${name}: a boat made off the river at column ${Math.floor(e.x / TS)} row ${row}`);
            if (inFrame(w.frame, e)) throw new Error(`${name}: a boat made in view`);
            ends[e.x > w.behemoth.x ? 'ahead' : 'astern']++;
          }
          if (now > BOATS.afloat) throw new Error(`${name}: ${now} boats afloat`);
          most = Math.max(most, now);
        }
      }
    }
    expect(made).toBeGreaterThan(20);
    expect(most).toBeGreaterThanOrEqual(2);
    expect(ends.ahead).toBeGreaterThan(0);
  });

  it('`riverSpot` gives water of the river at the column asked for or just past it, nothing with the cap afloat, and nothing on a battle with no river', () => {
    for (const biome of BIOME_IDS) {
      const w = battle(2, biome, true);
      w.encounter.off = true;
      for (const x of [w.behemoth.x + 300, w.behemoth.x + 500, w.frame.left - 110]) {
        const at = riverSpot(w, BOAT, x)!;
        expect(at, biome).not.toBeNull();
        expect(at.x - x, biome).toBeGreaterThan(-TS);
        expect(at.x - x, biome).toBeLessThan(8 * TS);
        expect(w.terrain.speedAt(at.x, at.y, BOAT.mobility), biome).toBe(1);
        const run = riverRun(w.terrain, BOAT, Math.floor(at.x / TS))!;
        expect(Math.floor(at.y / TS), biome).toBeGreaterThanOrEqual(run[0]);
        expect(Math.floor(at.y / TS), biome).toBeLessThanOrEqual(run[1]);
      }
      for (let i = 0; i < BOATS.afloat; i++) {
        const at = riverSpot(w, BOAT, w.behemoth.x + 300)!;
        spawnEnemy(w, BOAT.id, at.x, at.y);
      }
      expect(riverSpot(w, BOAT, w.behemoth.x + 300), biome).toBeNull();
      expect(riverSpot(battle(2, biome, false), BOAT, w.behemoth.x + 300), biome).toBeNull();
    }
  });

  it("the last stand's waves bring boats by the river only, from ahead or astern", { timeout: 120_000 }, () => {
    let made = 0;
    for (const biome of BIOME_IDS) {
      for (const seed of [1, 2]) {
        const name = `${biome} seed ${seed}`;
        const w = battle(seed, biome, true, { mix: { patrolBoat: 3, lightTank: 1 } });
        w.encounter.off = true;
        w.behemoth.invulnerable = true;
        for (let i = 0; i < 60 * 4; i++) drive(w);
        w.behemoth.immobilized = true;
        const seen = new Set<number>();
        for (let i = 0; i < 60 * 90; i++) {
          stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });
          for (const e of w.enemies) {
            if (!e.def.boat || !e.alive) continue;
            if (!afloat(w, e)) throw new Error(`${name}: a boat on ${w.terrain.tileAt(e.x, e.y)?.mat}`);
            if (seen.has(e.id)) continue;
            seen.add(e.id);
            made++;
            if (inFrame(w.frame, e)) throw new Error(`${name}: a boat made in view`);
          }
        }
        expect(w.lastStand, name).not.toBeNull();
      }
    }
    expect(made).toBeGreaterThan(5);
  });
});

describe('the dev lever and ?spawn (`devSpawn`)', () => {
  it('on a river battle a boat from any side is put on water it floats on; "near" is in view, clear of the hull, and a second is not on the first', () => {
    for (const biome of BIOME_IDS) {
      for (const seed of [1, 2, 3]) {
        const name = `${biome} seed ${seed}`;
        const w = battle(seed, biome, true);
        w.encounter.off = true;
        for (const side of ['ahead', 'behind', 'left', 'right', 'auto', 'near', 'near'] as const) {
          const e = devSpawn(w, 'patrolBoat', side)!;
          expect(e, `${name} ${side}`).not.toBeNull();
          expect(afloat(w, e), `${name} ${side}`).toBe(true);
          if (side !== 'near') continue;
          expect(inFrame(w.frame, e), name).toBe(true);
          expect(circleIntersectsBox(hullBox(w.behemoth), e.x, e.y, e.def.radius), name).toBe(false);
          expect(w.enemies.filter((o) => o !== e && Math.hypot(o.x - e.x, o.y - e.y) < 1), name).toEqual([]);
        }
        // The lever is not held to the cap the battle's own boats are.
        expect(w.enemies.filter((e) => e.def.boat).length, name).toBeGreaterThan(BOATS.afloat);
      }
    }
  });

  it('with no water in view there is no boat (null, which the console reports as no water in view), and with a pond in view it floats there', () => {
    const w = createWorld({ seed: 1, frameWidth: 324, fieldRows: ROWS });
    w.encounter.off = true;
    const last = Math.floor((frameRight(w.frame) + 400) / TS);
    const set = (c: number, r: number, mat: MaterialId) => Object.assign(w.terrain.tile(c, r)!, { mat, state: 'intact', hp: MATERIALS[mat].maxHp, under: undefined });
    for (let c = 0; c <= last; c++) for (let r = 0; r < ROWS; r++) set(c, r, 'ground');
    for (const side of ['near', 'auto', 'ahead', 'behind', 'left', 'right'] as const) expect(devSpawn(w, 'patrolBoat', side), side).toBeNull();
    expect(w.enemies).toEqual([]);
    // A pond well off the hull's line, in view.
    const col = Math.floor((w.behemoth.x + 120) / TS);
    for (const [c, r] of [[col, 3], [col + 1, 3], [col, 4]] as const) set(c, r, 'water');
    const e = devSpawn(w, 'patrolBoat', 'near')!;
    expect(e).not.toBeNull();
    expect(w.terrain.tileAt(e.x, e.y)!.mat).toBe('water');
    // And out of view there is none for it, however near.
    expect(waterNear(w, BOAT, frameRight(w.frame) + 60, 3.5 * TS, 40)).toBeNull();
    // It floats where it was put, and the battle runs on: no river to follow, it holds its water.
    for (let i = 0; i < 60 * 5; i++) {
      stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });
      if (w.enemies.includes(e) && w.terrain.tileAt(e.x, e.y)!.mat !== 'water') throw new Error('the boat left its pond');
    }
  });
});

describe('`?boats=none` (`WorldOptions.boats`)', () => {
  const LONG = { timeout: 240_000 };
  const boats = (ids: readonly EnemyId[]) => ids.filter((id) => ENEMIES[id].boat);

  /** The battle driven on its lane to the extraction line: how many boats were made in it. */
  function boatsMade(w: World): number {
    w.behemoth.invulnerable = true;
    const seen = new Set<number>();
    for (let i = 0; i < 60 * 200 && w.extractedAt === null; i++) {
      drive(w);
      for (const e of w.enemies) if (e.def.boat) seen.add(e.id);
    }
    expect(w.extractedAt).not.toBeNull();
    return seen.size;
  }

  it('a river battle with it fields no patrol boat and no gunboat at its posts or in its waves, whatever the mix; the same battle without it has its boats', LONG, () => {
    const cases: [BiomeId, number, Partial<Record<EnemyId, number>> | undefined][] = [
      ['temperate', 1, undefined],
      ['desert', 2, undefined],
      ['arctic', 3, { lightTank: 2, patrolBoat: 5, gunboat: 3 }],
      ['temperate', 4, { patrolBoat: 1 }],
    ];
    for (const [biome, seed, mix] of cases) {
      const name = `${biome} seed ${seed}${mix ? ' ' + JSON.stringify(mix) : ''}`;
      const own = battle(seed, biome, true, mix ? { mix } : {});
      const asked = battle(seed, biome, true, { boats: 'none', ...(mix ? { mix } : {}) });
      // Its mix is the same battle's without the boats, and no post buys one.
      expect(boats(Object.keys(own.mix) as EnemyId[]), name).not.toEqual([]);
      const { patrolBoat: _p, gunboat: _g, ...rest } = own.mix;
      expect(asked.mix, name).toEqual(rest);
      expect(boats(asked.encounter.posts.flatMap((p) => p.units)), name).toEqual([]);
      expect(boatsMade(asked), name).toBe(0);
    }
    // The first, without it, makes its boats as it always has.
    expect(boatsMade(battle(1, 'temperate', true))).toBeGreaterThan(0);
  });

  it("nor in a river battle's last stand, with a mix of boats", { timeout: 120_000 }, () => {
    const w = battle(1, 'temperate', true, { boats: 'none', mix: { patrolBoat: 3, lightTank: 1 } });
    w.encounter.off = true;
    w.behemoth.invulnerable = true;
    for (let i = 0; i < 60 * 4; i++) drive(w);
    w.behemoth.immobilized = true;
    let made = 0;
    for (let i = 0; i < 60 * 90; i++) {
      stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });
      if (w.enemies.some((e) => e.def.boat)) throw new Error('a boat in the last stand');
      made = Math.max(made, w.enemies.length);
    }
    expect(w.lastStand).not.toBeNull();
    expect(made).toBeGreaterThan(0);
  });

  it('the dev lever and ?spawn still put a boat on its river', () => {
    const w = battle(2, 'temperate', true, { boats: 'none' });
    w.encounter.off = true;
    expect(devSpawn(w, 'patrolBoat', 'near')).not.toBeNull();
    expect(devSpawn(w, 'gunboat', 'ahead')).not.toBeNull();
  });

  it('on a battle without a river it changes nothing: the same world, step for step, in every mode', { timeout: 120_000 }, () => {
    const seen = (w: World) => w.enemies.map((e) => [e.id, e.def.id, e.x, e.y, e.hp]);
    for (const mode of Object.keys(MODES) as BattleModeId[]) {
      for (const mix of [undefined, { lightTank: 1, patrolBoat: 9 }]) {
        const opts = { seed: 2, frameWidth: 324, fieldRows: ROWS, recipe: { biome: 'temperate' as const, approach: null }, objective: { mode, strength: 'normal' as const }, ...(mix ? { mix } : {}) };
        const plain = createWorld(opts);
        const asked = createWorld({ ...opts, boats: 'none' });
        expect(asked.encounter.posts, mode).toEqual(plain.encounter.posts);
        expect(asked.mix, mode).toEqual(plain.mix);
        for (const w of [plain, asked]) w.behemoth.invulnerable = true;
        for (let i = 0; i < 60 * 30; i++) {
          for (const w of [plain, asked]) stepWorld(w, { ...IDLE_COMMAND, throttle: 1, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });
          if (i % 60 === 0) expect(seen(asked), `${mode} step ${i}`).toEqual(seen(plain));
        }
        expect(seen(asked), mode).toEqual(seen(plain));
        expect([asked.behemoth.x, asked.behemoth.y, asked.rng.next()], mode).toEqual([plain.behemoth.x, plain.behemoth.y, plain.rng.next()]);
      }
    }
  });
});
