import { describe, expect, it } from 'vitest';
import { BIOME_IDS, type BiomeId } from '../../src/content/biomes';
import { ENEMIES, type EnemyDef, type EnemyId } from '../../src/content/enemies';
import { MODES, type BattleModeId } from '../../src/content/modes';
import { floats, MATERIALS, type BoatMobility, type MaterialId } from '../../src/content/terrain';
import { BOATS, TERRAIN_GEN } from '../../src/content/tuning';
import { IDLE_COMMAND, hullBox } from '../../src/sim/behemoth';
import { groundMix, riverRun, riverSpot, waterNear } from '../../src/sim/boat';
import { devSpawn } from '../../src/sim/dev';
import { endlessWorldOptions } from '../../src/sim/endless';
import { spawnEnemy } from '../../src/sim/enemies';
import type { Enemy } from '../../src/sim/entities';
import { frameRight, inFrame } from '../../src/sim/frame';
import { circleIntersectsBox } from '../../src/sim/math';
import { Terrain } from '../../src/sim/terrain';
import { resolve } from '../../src/sim/terrain/recipe';
import { waterwayKinds, WATER } from '../../src/sim/terrain/waterway';
import { battleRiver, createWorld, stepWorld, type World } from '../../src/sim/world';

/**
 * Boats (SPEC §W4, sim/boat.ts): units that move on water only, by a draft. What each draft floats
 * on, over the ground of many river battles; a deep draft stopped where a shallow one passes; where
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

/** Whether the tile under a unit is water its draft floats on. */
function afloat(w: World, e: Enemy): boolean {
  const tile = w.terrain.tileAt(e.x, e.y);
  return !!tile && floats(e.def.mobility as BoatMobility, tile.mat, tile.under);
}

describe('what a boat floats on', () => {
  it('a shallow draft: water and shallows, open or under a deck; a deep draft: deep water only; neither on anything else', () => {
    for (const mat of Object.keys(MATERIALS) as MaterialId[]) {
      expect(floats('shallowDraft', mat), mat).toBe(mat === 'water' || mat === 'shallows');
      expect(floats('deepDraft', mat), mat).toBe(mat === 'water');
    }
    // A deck is what it is built over.
    for (const deck of ['bridge', 'lightBridge', 'footbridge'] as MaterialId[]) {
      expect(floats('shallowDraft', deck, 'water')).toBe(true);
      expect(floats('shallowDraft', deck, 'shallows')).toBe(true);
      expect(floats('deepDraft', deck, 'water')).toBe(true);
      expect(floats('deepDraft', deck, 'shallows')).toBe(false);
      expect(floats('shallowDraft', deck, 'ground')).toBe(false);
    }
  });

  it("a boat's mobility is its draft's, and what comes by water is a boat", () => {
    for (const def of Object.values(ENEMIES)) {
      const mobility = def.boat ? `${def.boat.draft}Draft` : null;
      expect(def.mobility === 'shallowDraft' || def.mobility === 'deepDraft' ? def.mobility : null, def.id).toBe(mobility);
      expect(def.spawn === 'water', def.id).toBe(def.boat !== undefined);
    }
  });

  it("over a river battle's ground each draft moves at full speed on its water and not at all off it; the arctic's ice is land to both", () => {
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
          if (shallow !== (water === 'water' || water === 'shallows' ? 1 : 0) || deep !== (water === 'water' ? 1 : 0)) throw new Error(`${name}: column ${col} row ${row} (${tile.mat} over ${tile.under}): shallow ${shallow}, deep ${deep}`);
          if (biome === 'arctic' && (tile.mat === 'ice' || tile.mat === 'thinIce')) ice++;
        }
      }
      // Off the field's sides there is no water.
      for (const mobility of DRAFTS) expect([t.speedAt(100, -8, mobility), t.speedAt(100, ROWS * TS + 8, mobility)], name).toEqual([0, 0]);
    }
    expect(ice).toBeGreaterThan(1000);
  });

  it('the river is one water to a shallow draft from its first column to past the extraction line, under both bridges', () => {
    for (const { t, name } of grounds()) {
      let before: [number, number] | null = null;
      let decks = 0;
      for (let col = 0; col < END; col++) {
        const run = riverRun(t, BOAT, col);
        if (!run) throw new Error(`${name}: no water for a shallow draft at column ${col}`);
        // It can be followed from one column to the next: the two runs share a row.
        if (before && (run[0] > before[1] || run[1] < before[0])) throw new Error(`${name}: the water breaks between columns ${col - 1} and ${col}`);
        before = run;
        for (let row = run[0]; row <= run[1]; row++) if (t.tile(col, row)!.under) decks++;
      }
      expect(decks, name).toBeGreaterThan(0);
    }
  });

  it('a deep draft has no water at a ford or a shoal, and the shallow draft has; every reach has one', () => {
    const rc = (t: Terrain) => resolve(t.recipe);
    for (const { t, name } of grounds()) {
      const plan = t.waterway()!;
      // A shoal is shallow from bank to bank for its whole length.
      for (const shoal of plan.shoals) {
        for (let col = shoal.cols[0]; col < shoal.cols[1]; col++) {
          expect(riverRun(t, DEEP, col), `${name} shoal column ${col}`).toBeNull();
          expect(riverRun(t, BOAT, col), `${name} shoal column ${col}`).not.toBeNull();
        }
      }
      // So is a ford: its rows are no water to a deep draft.
      let fords = 0;
      for (let col = 0; col < END; col++) {
        const kinds = waterwayKinds(t.seed, col, ROWS, rc(t));
        for (let row = 0; row < ROWS; row++) {
          if (kinds[row] !== WATER.ford) continue;
          fords++;
          expect(t.speedAt((col + 0.5) * TS, (row + 0.5) * TS, 'deepDraft'), `${name} ford ${col},${row}`).toBe(0);
        }
      }
      expect(fords, name).toBeGreaterThan(0);
      // And it does float somewhere: the deep channel between them.
      let deep = 0;
      for (let col = 0; col < END; col++) if (riverRun(t, DEEP, col)) deep++;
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

describe('a deep draft is stopped where a shallow draft passes', () => {
  it('on its way down the river after the hull, the deep boat ends at the first ford or shoal and the shallow one goes on past it', { timeout: 120_000 }, () => {
    let stopped = 0;
    for (const biome of BIOME_IDS) {
      for (const seed of [1, 2, 3]) {
        const name = `${biome} seed ${seed}`;
        const w = battle(seed, biome, true);
        w.encounter.off = true;
        w.behemoth.autoEnabled.fill(false);
        w.behemoth.invulnerable = true;
        const t = w.terrain;
        t.ensure(0, (END + CHUNK) * TS);
        // Both start on the deep channel ahead of the hull; the bar is the first column after it with no deep water.
        let col = Math.floor(w.behemoth.x / TS) + 4;
        while (!riverRun(t, DEEP, col)) col++;
        const run = riverRun(t, DEEP, col)!;
        let bar = col;
        while (riverRun(t, DEEP, bar)) bar++;
        const at = { x: (col + 0.5) * TS, y: (Math.floor((run[0] + run[1]) / 2) + 0.5) * TS };
        const deep = spawnEnemy(w, BOAT.id, at.x, at.y);
        deep.def = { ...DEEP, hp: 1e6 };
        const shallow = spawnEnemy(w, BOAT.id, at.x, at.y + (run[1] > run[0] ? TS : 0));
        shallow.def = { ...BOAT, hp: 1e6 };
        let reach = { deep: deep.x, shallow: shallow.x };
        while (w.behemoth.x < (bar + 30) * TS && w.extractedAt === null) {
          drive(w);
          for (const e of [deep, shallow]) {
            if (!w.enemies.includes(e)) continue;
            if (!e.alive) throw new Error(`${name}: a boat was lost with the hull on its lane`);
            if (!afloat(w, e)) throw new Error(`${name}: the ${e === deep ? 'deep' : 'shallow'} draft is on ${w.terrain.tileAt(e.x, e.y)?.mat} at column ${Math.floor(e.x / TS)}`);
          }
          reach = { deep: Math.max(reach.deep, deep.x), shallow: Math.max(reach.shallow, shallow.x) };
        }
        expect(reach.deep, name).toBeLessThan(bar * TS);
        expect(reach.shallow, name).toBeGreaterThan((bar + 12) * TS);
        if (reach.deep > (bar - 3) * TS) stopped++;
      }
    }
    // It went down the channel as far as it could, most of the time (its place may stop short of the bar).
    expect(stopped).toBeGreaterThanOrEqual(8);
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
