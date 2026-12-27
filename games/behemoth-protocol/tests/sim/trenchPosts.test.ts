import { describe, expect, it } from 'vitest';
import { DOCTRINE_IDS, type DoctrineId } from '../../src/content/doctrines';
import { ENEMIES, type EnemyId } from '../../src/content/enemies';
import { MATERIALS, type MaterialId } from '../../src/content/terrain';
import { RUN, SPAWNER, TERRAIN_GEN, TRENCH } from '../../src/content/tuning';
import { loadDiscoveries, loadTrenchSeen, saveDiscoveries, saveTrenchSeen } from '../../src/save/discoveries';
import { battleWorldOptions } from '../../src/sim/battleSetup';
import type { DefenderPost } from '../../src/sim/encounter';
import { planDefenders } from '../../src/sim/encounter';
import { endlessWorldOptions } from '../../src/sim/endless';
import type { Enemy } from '../../src/sim/entities';
import { frameRight } from '../../src/sim/frame';
import { newRun } from '../../src/sim/run';
import { inTrench, startsInTrench } from '../../src/sim/trenches';
import { createWorld, START_X, stepWorld, type World, type WorldOptions } from '../../src/sim/world';
import { IDLE_COMMAND } from '../../src/sim/behemoth';

/** Trenches, section 2 (SPEC §4.5 "Where they are"): who digs, where, and the troops started in them. */

const TS = TERRAIN_GEN.tileSize;
const ROWS = 21;

/** A run at its opening battle (0) or a later one (3), on the same node and seed. */
const run = (seed: number, battle: number) => ({ ...newRun(seed), battle });

/** The posts a battle's options plan (the planner alone: no world, no terrain). */
function posts(o: WorldOptions): DefenderPost[] {
  return planDefenders(o.seed, { threat: o.threat!, mix: o.mix!, postScale: o.postScale ?? 1, waveScale: 1, ...(o.dig !== undefined ? { dig: o.dig } : {}) }, START_X, START_X + RUN.battleLength);
}

const holds = (p: DefenderPost) => p.units.some((id) => startsInTrench(ENEMIES[id]));

describe('who digs', () => {
  it('each doctrine at about its rate, a post at a time, over many seeds; only a post with troops that start in one', () => {
    const margin: Record<DoctrineId, number> = { entrenched: 0.05, combined: 0.07, longGuns: 0.1, armoredFist: 0, raiders: 0 };
    for (const doctrine of DOCTRINE_IDS) {
      let could = 0;
      let dug = 0;
      for (let seed = 1; seed <= 300; seed++) {
        for (const p of posts(battleWorldOptions(run(seed, 3), 324, ROWS, { doctrine }))) {
          if (p.trench) expect(holds(p)).toBe(true);
          if (!holds(p)) continue;
          could++;
          if (p.trench) dug++;
        }
      }
      const rate = TRENCH.dig[doctrine];
      if (rate === 0) expect(dug).toBe(0);
      else {
        expect(could).toBeGreaterThan(150);
        expect(Math.abs(dug / could - rate)).toBeLessThan(margin[doctrine]);
      }
    }
  }, 5_000);

  it('the armored fist and the raiders never; a run opening battle never, nor the endless run opening stretch', () => {
    expect(TRENCH.dig.armoredFist).toBe(0);
    expect(TRENCH.dig.raiders).toBe(0);
    for (let seed = 1; seed <= 40; seed++) {
      for (const doctrine of DOCTRINE_IDS) {
        const opening = battleWorldOptions(run(seed, 0), 324, ROWS, { doctrine, mode: 'breach' });
        expect('dig' in opening).toBe(false);
        expect(posts(opening).some((p) => p.trench)).toBe(false);
      }
    }
    for (let seed = 1; seed <= 20; seed++) {
      expect('dig' in endlessWorldOptions(seed, 'class2', 324, ROWS)).toBe(false);
      expect(createWorld(endlessWorldOptions(seed, 'class2', 324, ROWS)).encounter.posts.filter((p) => p.x < START_X + 5000).some((p) => p.trench)).toBe(false);
    }
  });

  it('?dig=every: every post that could dig does, whatever the doctrine, the opening battle and the endless start included; ?dig=none: nothing', () => {
    for (let seed = 1; seed <= 30; seed++) {
      for (const battle of [0, 3]) {
        const every = posts(battleWorldOptions(run(seed, battle), 324, ROWS, { doctrine: 'armoredFist', dig: 'every' }));
        for (const p of every) expect(p.trench === true).toBe(holds(p));
        expect(posts(battleWorldOptions(run(seed, battle), 324, ROWS, { doctrine: 'entrenched', dig: 'none' })).some((p) => p.trench)).toBe(false);
      }
      const endless = createWorld(endlessWorldOptions(seed, 'class2', 324, ROWS, { dig: 'every' }));
      for (const p of endless.encounter.posts) expect(p.trench === true).toBe(holds(p));
    }
  });

  it('?dig=none gives the options of the battle as it was; the roll is on its own stream, so posts that dig none are the posts they were', () => {
    let quiet = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const { dig, ...rest } = battleWorldOptions(run(seed, 3), 324, ROWS, { doctrine: 'combined' });
      expect(dig).toBe(TRENCH.dig.combined);
      expect(battleWorldOptions(run(seed, 3), 324, ROWS, { doctrine: 'combined', dig: 'none' })).toEqual(rest);
      const rolled = posts({ ...rest, dig: dig! });
      const plain = posts(rest);
      // Only the trench differs, post by post.
      expect(rolled.map(({ trench: _, ...p }) => p)).toEqual(plain);
      if (rolled.some((p) => p.trench)) continue;
      quiet++;
      // And a battle in which no post digs plays as it did, step for step.
      if (quiet <= 3) expect(played({ ...rest, dig: dig! })).toEqual(played(rest));
    }
    expect(quiet).toBeGreaterThan(3);
  }, 30_000);
});

/** What a battle came to after 20 s with the hull idling on: the main stream's state, every unit, and the hull. */
function played(o: WorldOptions): string {
  const w = createWorld(o);
  for (let i = 0; i < 60 * 20; i++) {
    stepWorld(w, IDLE_COMMAND);
    w.events.length = 0;
  }
  return JSON.stringify({ rng: w.rng.state, units: w.enemies.map((e) => [e.def.id, e.x, e.y, e.hp, e.hidden]), hull: [w.behemoth.x, w.behemoth.y], posts: w.encounter.posts.length });
}

/** A battle on open ground with one post ahead, holding `units`, its trench as asked, nothing else on the field. */
function postWorld(units: EnemyId[], trench: boolean): { w: World; post: DefenderPost } {
  const w = createWorld({ seed: 5, frameWidth: 324, fieldRows: ROWS, discovered: [] });
  const x = frameRight(w.frame) + SPAWNER.spawnDistance + 200;
  w.terrain.ensure(w.frame.left - 4 * TS, x + 40 * TS);
  for (let c = Math.floor(w.frame.left / TS) - 4; c < Math.floor(x / TS) + 40; c++) for (let r = 0; r < ROWS; r++) setTile(w, c, r, 'ground');
  // Two wood tiles beyond the post's line, so its sappers have cover to be found in (and a trench would be likelier).
  for (const r of [0, 1]) setTile(w, Math.floor(x / TS) + 3, r, 'forest');
  const post: DefenderPost = { x, units, ...(trench ? { trench: true as const } : {}) };
  w.encounter.posts = [post];
  w.encounter.alert.next = 1e9;
  return { w, post };
}

function setTile(w: World, col: number, row: number, mat: MaterialId): void {
  const t = w.terrain.tile(col, row)!;
  Object.assign(t, { mat, state: 'intact', hp: MATERIALS[mat].maxHp });
  delete t.art;
  delete t.links;
}

/** Steps until the post comes in, then once more; the units it put down. */
function comeIn(w: World): Enemy[] {
  while (w.encounter.posts.length > 0) stepWorld(w, IDLE_COMMAND);
  stepWorld(w, IDLE_COMMAND);
  return w.enemies;
}

/** Every trench tile on the field, by column and row. */
function trenchTiles(w: World): [number, number][] {
  const out: [number, number][] = [];
  const t = w.terrain;
  for (let c = Math.floor(w.frame.left / TS) - 4; c < Math.floor(frameRight(w.frame) / TS) + 80; c++) for (let r = 0; r < ROWS; r++) if (t.tile(c, r)?.mat === 'trench') out.push([c, r]);
  return out;
}

describe('a post that digs', () => {
  it('lies across the lane on the hull side of the post, as long as its squads need with some to spare, and its squads and teams start in it, hidden', () => {
    const { w, post } = postWorld(['infantry', 'weaponsTeam', 'infantry', 'sappers', 'lightTank'], true);
    const units = comeIn(w);
    const tiles = trenchTiles(w);
    const rows = new Set(tiles.map(([, r]) => r));
    // Three squads and teams: (3 - 1) × spacing + 1, and the spare past each end.
    expect(rows.size).toBe(2 * TRENCH.spacing + 1 + 2 * TRENCH.post.spare);
    expect(rows.has(Math.floor(w.terrain.laneY(tiles[0]![0] * TS) / TS))).toBe(true);
    expect(Math.max(...tiles.map(([c]) => (c + 1) * TS))).toBeLessThanOrEqual(post.x);
    expect(Math.min(...tiles.map(([c]) => c * TS))).toBeGreaterThan(frameRight(w.frame) - 60);
    const troops = units.filter((e) => startsInTrench(e.def));
    expect(troops.map((e) => e.def.id).sort()).toEqual(['infantry', 'infantry', 'weaponsTeam']);
    for (const e of troops) {
      expect(inTrench(w, e)).toBe(true);
      expect(e.hidden).toBe(true);
    }
    // The sappers are found in cover past it as before (the wood), never in the trench; the vehicle on open ground at the post's line.
    const sappers = units.find((e) => e.def.id === 'sappers')!;
    expect(inTrench(w, sappers)).toBe(false);
    expect(w.terrain.tileAt(sappers.x, sappers.y)!.mat).toBe('forest');
    const tank = units.find((e) => e.def.id === 'lightTank')!;
    expect(tank.x).toBeGreaterThan(Math.max(...troops.map((e) => e.x)));
  });

  it('the same post that does not dig puts its squads in cover and leaves the ground as it was', () => {
    const { w } = postWorld(['infantry', 'weaponsTeam', 'infantry', 'sappers'], false);
    const units = comeIn(w);
    expect(trenchTiles(w)).toEqual([]);
    for (const e of units) expect(w.terrain.tileAt(e.x, e.y)!.mat).toBe('forest');
  });

  it("a regiment musters on the tile on the lane, in the trench, and fans out along it; the trench as wide as its line", () => {
    const { w } = postWorld(['infantryRegiment'], true);
    const men = comeIn(w);
    expect(men).toHaveLength(ENEMIES.infantryRegiment.regiment!.size);
    for (const e of men) expect(inTrench(w, e)).toBe(true);
    // Packed on the trench's tile on the lane.
    const lane = w.terrain.laneY(men[0]!.x);
    for (const e of men) expect(Math.abs(e.y - lane)).toBeLessThanOrEqual(TS);
    const r = ENEMIES.infantryRegiment.regiment!;
    expect(new Set(trenchTiles(w).map(([, row]) => row)).size).toBe(Math.min(ROWS, Math.ceil(((r.size - 1) * r.spacing) / TS) + 1 + 2 * TRENCH.post.spare));
    for (let i = 0; i < 60 * 5; i++) stepWorld(w, IDLE_COMMAND);
    expect(men.filter((e) => e.alive && inTrench(w, e)).length).toBeGreaterThan(r.size / 2);
  });

  it('where the lane tile cannot be dug, it moves a column or more to one where it can', () => {
    const { w, post } = postWorld(['infantry'], true);
    const want = Math.floor((post.x - TRENCH.post.before * TS) / TS);
    // Two columns of shallows across the lane where the trench was wanted, and the column before it.
    const lane = Math.floor(w.terrain.laneY((want + 0.5) * TS) / TS);
    for (const c of [want - 1, want, want + 1]) setTile(w, c, lane, 'shallows');
    comeIn(w);
    const tiles = trenchTiles(w);
    expect(tiles.some(([, r]) => r === lane)).toBe(true);
    const squad = w.enemies.find((e) => e.def.id === 'infantry')!;
    expect(inTrench(w, squad)).toBe(true);
  });
});

describe('a Breach line', () => {
  /** A later Breach battle against `doctrine` whose line is held, and the post that holds it. */
  function held(doctrine: DoctrineId): { w: World; post: DefenderPost; seed: number } {
    for (let seed = 1; seed <= 100; seed++) {
      const w = createWorld({ ...battleWorldOptions(run(seed, 3), 324, ROWS, { doctrine, mode: 'breach' }), discovered: [] });
      const post = w.encounter.posts.find((p) => p.line !== undefined);
      if (post) return { w, post, seed };
    }
    throw new Error(`no Breach line held against ${doctrine} in 100 seeds`);
  }

  it('has its trench behind the wall, the field across, with the troops of the post nearest it in it, whatever the doctrine', () => {
    for (const doctrine of ['entrenched', 'armoredFist'] as const) {
      const { w, post } = held(doctrine);
      const wall = w.objective.fortress!.x;
      // (Alone on the field: no waves, and what came before it gone.)
      w.encounter.alert.next = 1e9;
      let fielded = 0;
      while (w.encounter.posts.includes(post)) {
        fielded = w.enemies.length;
        stepWorld(w, { ...IDLE_COMMAND, throttle: 1 });
        w.events.length = 0;
      }
      const behind = Math.floor(wall / TS) + TERRAIN_GEN.fortLine.bunkerBehind + 1;
      const tiles = trenchTiles(w).filter(([c]) => Math.abs(c - behind) <= TRENCH.kinks);
      expect(tiles.length).toBeGreaterThan(ROWS / 2);
      for (const [c] of tiles) expect(c * TS).toBeGreaterThan(wall);
      const troops = w.enemies.slice(fielded).filter((e) => startsInTrench(e.def));
      expect(troops.length).toBeGreaterThan(0);
      for (const e of troops) {
        expect(inTrench(w, e)).toBe(true);
        expect(e.x).toBeGreaterThan(wall);
      }
    }
  }, 30_000);

  it('none in an opening battle, nor with ?dig=none', () => {
    for (let seed = 1; seed <= 20; seed++) {
      for (const [battle, dig] of [[0, undefined], [3, 'none']] as const) {
        const w = createWorld(battleWorldOptions(run(seed, battle), 324, ROWS, { doctrine: 'entrenched', mode: 'breach', ...(dig ? { dig } : {}) }));
        expect(w.encounter.posts.some((p) => p.trench || p.line !== undefined)).toBe(false);
      }
    }
  });
});

describe('the banner, once ever', () => {
  function storage() {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
  }

  it('a trench seen is kept beside the kinds met, and neither drops the other', () => {
    const s = storage();
    expect(loadTrenchSeen(s)).toBe(false);
    saveDiscoveries(['infantry'], s);
    saveTrenchSeen(s);
    expect(loadTrenchSeen(s)).toBe(true);
    saveDiscoveries(['lightTank'], s);
    expect(loadTrenchSeen(s)).toBe(true);
    expect(loadDiscoveries(s)).toEqual(['infantry', 'lightTank']);
  });

  it('the first trench a player meets calls the banner; once it has, none does', () => {
    const { w } = postWorld(['infantry'], true);
    const log: string[] = [];
    for (let i = 0; i < 60 * 30; i++) {
      stepWorld(w, { ...IDLE_COMMAND, throttle: 1 });
      for (const e of w.events) log.push(e.type);
      w.events.length = 0;
    }
    expect(log.filter((t) => t === 'trenchSighted')).toHaveLength(1);
    const v = createWorld({ seed: 5, frameWidth: 324, fieldRows: ROWS, discovered: [], trenchSeen: true });
    expect(v.trenchCall).toBe('called');
  }, 20_000);
});
