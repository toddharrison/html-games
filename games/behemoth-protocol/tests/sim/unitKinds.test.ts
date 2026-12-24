import { afterEach, describe, expect, it, vi } from 'vitest';
import { ENEMIES, type EnemyDef, type EnemyId } from '../../src/content/enemies';
import enemiesSource from '../../src/content/enemies.ts?raw';
import { spawnEnemy, stepEnemies } from '../../src/sim/enemies';
import { aloft, type Enemy } from '../../src/sim/entities';
import { holdJump } from '../../src/sim/jumpTroops';
import { SIM_DT } from '../../src/sim/loop';
import { kindsOf, NOT_A_KIND, UNIT_KINDS, type KindHooks, type UnitKind } from '../../src/sim/unitKinds';
import { createWorld, type World } from '../../src/sim/world';

/**
 * The unit kinds' table (sim/unitKinds.ts): it and the not-a-kind list cover the unit definition's
 * optional fields between them, its rows are in the order the enemy step asks in, and the step
 * reaches a unit's kinds through it, each hook where the written order says.
 */

/** The rows, in the order they are asked. */
const ORDER: UnitKind[] = ['trapdoor', 'masked', 'jump', 'sappers', 'apc', 'regiment', 'laser', 'bomb', 'radar', 'command', 'shield'];

/** Each row's hooks, and the function of the kind's own file each one is. */
const HOOKS: Record<UnitKind, Partial<Record<keyof KindHooks, string>>> = {
  trapdoor: { mayFire: 'trapdoor.stepLid' },
  masked: { mayFire: 'mask.stepMask' },
  jump: { hullGone: 'jumpTroops.settleJump', moves: 'jumpTroops.moveJump', mayFire: 'jumpTroops.mayFire' },
  sappers: { moves: 'sappers.stepSapper', course: 'sappers.sapperCourse' },
  apc: { clearOf: 'apc.withoutRiders', mayFire: 'apc.stepApc' },
  regiment: { push: 'regiment.spread', crowds: 'regiment.crowds', mayFire: 'regiment.firing' },
  laser: { fires: 'laser.stepLaserTower' },
  bomb: { ends: 'bomb.againstHull' },
  radar: {},
  command: {},
  shield: {},
};

/** The one unit that carries each kind's block. */
const UNIT = Object.fromEntries(ORDER.map((k) => [k, Object.values(ENEMIES).find((d) => d[k])!.id])) as Record<UnitKind, EnemyId>;

/** An open field with nothing on it but what a test puts there, the hull's guns quiet. */
function field(): World {
  const w = createWorld({ seed: 1, frameWidth: 324, fieldRows: 21 });
  w.encounter.off = true;
  w.behemoth.autoEnabled.fill(false);
  for (let c = 0; c < 120; c++) {
    for (let r = 0; r < w.terrain.rows; r++) {
      const t = w.terrain.tile(c, r);
      if (t) Object.assign(t, { mat: 'ground', state: 'intact', hp: 0 });
    }
  }
  w.enemies = [];
  return w;
}

/** A unit ahead of the hull and off its line. */
const put = (w: World, id: EnemyId): Enemy => spawnEnemy(w, id, w.behemoth.x + 140, w.behemoth.y + 50);

/** A light tank made to carry the blocks of `kinds` (no unit carries two; this one is for the order). */
function unitOf(w: World, kinds: readonly UnitKind[]): Enemy {
  const e = put(w, 'lightTank');
  e.def = { ...e.def, ...Object.fromEntries(kinds.map((k) => [k, ENEMIES[UNIT[k]][k]])) } as EnemyDef;
  return e;
}

type Hook = keyof KindHooks;
type AnyHook = (...args: unknown[]) => unknown;
const real = Object.fromEntries(ORDER.map((k) => [k, { ...UNIT_KINDS[k] }])) as Record<UnitKind, KindHooks>;

/**
 * Every hook in the table wrapped for a test: each call is written to the list returned, as
 * `kind.hook`, and answered by `answer` if one is given (the kind's own code is not run then),
 * else by the real hook.
 */
function listen(answer?: (hook: Hook, kind: UnitKind, args: unknown[]) => unknown): string[] {
  const log: string[] = [];
  for (const k of ORDER) {
    for (const h of Object.keys(real[k]) as Hook[]) {
      const fn = real[k][h] as AnyHook;
      (UNIT_KINDS[k] as Record<Hook, AnyHook>)[h] = (...args) => {
        log.push(`${k}.${h}`);
        return answer ? answer(h, k, args) : fn(...args);
      };
    }
  }
  return log;
}

afterEach(() => {
  for (const k of ORDER) Object.assign(UNIT_KINDS[k], real[k]);
});

/** Answers that let the step run on through every question: nobody moves itself, ends its step, or holds fire. */
const through = (hook: Hook, _kind: UnitKind, args: unknown[]): unknown => {
  switch (hook) {
    case 'course':
      return { vx: 6, vy: 4 };
    case 'clearOf':
      return args[0];
    case 'push':
      return { vx: 0, vy: 0 };
    case 'mayFire':
      return true;
    case 'moves':
    case 'crowds':
    case 'ends':
      return false;
    default:
      return undefined;
  }
};

describe('the table and the not-a-kind list', () => {
  const start = enemiesSource.indexOf('export interface EnemyDef {');
  const optional = Array.from(enemiesSource.slice(start, enemiesSource.indexOf('\n}\n', start)).matchAll(/^ {2}([a-zA-Z]+)\?:/gm), (m) => m[1]!).sort();

  it("cover the unit definition's optional fields between them, and no field is in both", () => {
    expect(optional.length).toBeGreaterThan(25);
    expect([...Object.keys(UNIT_KINDS), ...Object.keys(NOT_A_KIND)].sort()).toEqual(optional);
    expect(Object.keys(UNIT_KINDS).filter((k) => k in NOT_A_KIND)).toEqual([]);
  });

  it('every field that is not a kind says why', () => {
    for (const [field, words] of Object.entries(NOT_A_KIND)) expect(words.trim().length, field).toBeGreaterThan(5);
  });

  it('the eleven kinds are its rows, in the order they are asked', () => {
    expect(Object.keys(UNIT_KINDS)).toEqual(ORDER);
  });

  it("each row's hooks are these, and a kind the step asks nothing of has a row with none", () => {
    expect(Object.fromEntries(ORDER.map((k) => [k, Object.keys(UNIT_KINDS[k]).sort()]))).toEqual(Object.fromEntries(ORDER.map((k) => [k, Object.keys(HOOKS[k]).sort()])));
  });

  it("a unit's kinds are the rows of the blocks its definition carries, in the table's order", () => {
    for (const k of ORDER) expect(kindsOf(ENEMIES[UNIT[k]]), k).toEqual([UNIT_KINDS[k]]);
    expect(kindsOf(ENEMIES.lightTank)).toEqual([]);
    const all = { ...ENEMIES.lightTank, ...Object.fromEntries([...ORDER].reverse().map((k) => [k, ENEMIES[UNIT[k]][k]])) } as EnemyDef;
    expect(kindsOf(all)).toEqual(ORDER.map((k) => UNIT_KINDS[k]));
  });
});

describe('the enemy step asks through the table', () => {
  it('in the written order: moving itself, the common move (course, keeping clear, push, crowding on each axis), ending, firing', () => {
    const w = field();
    unitOf(w, ORDER);
    const log = listen(through);
    stepEnemies(w, SIM_DT);
    expect(log).toEqual(['jump.moves', 'sappers.moves', 'sappers.course', 'apc.clearOf', 'regiment.push', 'regiment.crowds', 'regiment.crowds', 'bomb.ends', 'trapdoor.mayFire', 'laser.fires']);
  });

  it('the first kind that says it moved ends the asking, and the common move is not made', () => {
    const w = field();
    const e = unitOf(w, ORDER);
    const at = { x: e.x, y: e.y };
    const log = listen((hook, kind, args) => (hook === 'moves' ? kind === 'jump' : through(hook, kind, args)));
    stepEnemies(w, SIM_DT);
    expect(log).toEqual(['jump.moves', 'bomb.ends', 'trapdoor.mayFire', 'laser.fires']);
    expect({ x: e.x, y: e.y }).toEqual(at);
  });

  it('a kind that ends the step is the last asked', () => {
    const w = field();
    unitOf(w, ORDER);
    const log = listen((hook, kind, args) => (hook === 'ends' ? true : through(hook, kind, args)));
    stepEnemies(w, SIM_DT);
    expect(log.slice(-2)).toEqual(['regiment.crowds', 'bomb.ends']);
  });

  it('whether it may fire: the first of its kinds with a say decides, and the ones after it are not asked', () => {
    const say: UnitKind[] = ['trapdoor', 'masked', 'jump', 'apc', 'regiment'];
    for (let i = 0; i < say.length; i++) {
      for (const ready of [false, true]) {
        const w = field();
        unitOf(w, [...say.slice(i), 'laser']);
        const log = listen((hook, kind, args) => (hook === 'mayFire' ? ready : through(hook, kind, args)));
        stepEnemies(w, SIM_DT);
        expect(log.filter((l) => l.endsWith('.mayFire') || l.endsWith('.fires')), `${say[i]} ${ready}`).toEqual(ready ? [`${say[i]}.mayFire`, 'laser.fires'] : [`${say[i]}.mayFire`]);
        for (const k of ORDER) Object.assign(UNIT_KINDS[k], real[k]);
      }
    }
  });

  it("reaches a unit's own kind and no other's", () => {
    const reached: Record<UnitKind, string[]> = {
      trapdoor: ['trapdoor.mayFire'],
      masked: ['masked.mayFire'],
      jump: ['jump.mayFire', 'jump.moves'],
      sappers: ['sappers.course', 'sappers.moves'],
      apc: ['apc.clearOf', 'apc.mayFire'],
      regiment: ['regiment.crowds', 'regiment.mayFire', 'regiment.push'],
      laser: ['laser.fires'],
      bomb: ['bomb.ends'],
      radar: [],
      command: [],
      shield: [],
    };
    for (const k of ORDER) {
      const w = field();
      put(w, UNIT[k]);
      const log = listen();
      stepEnemies(w, SIM_DT);
      expect([...new Set(log)].sort(), k).toEqual(reached[k]);
      for (const o of ORDER) Object.assign(UNIT_KINDS[o], real[o]);
    }
  });

  it('a unit of no kind is asked nothing', () => {
    const w = field();
    put(w, 'lightTank');
    const log = listen();
    stepEnemies(w, SIM_DT);
    expect(log).toEqual([]);
  });

  it('with the Behemoth destroyed only a unit in the air is stepped: it comes down, and nobody else moves', () => {
    const w = field();
    const up = put(w, 'jumpTroops');
    const down = w.enemies.find((e) => e !== up)!;
    const tank = spawnEnemy(w, 'lightTank', w.behemoth.x + 100, w.behemoth.y - 60);
    holdJump(w, up, 'air');
    holdJump(w, up, null);
    expect(aloft(up)).toBe(true);
    w.behemoth.destroyed = true;
    const was = { tank: { x: tank.x, y: tank.y, cooldown: tank.cooldown }, down: { ...down.ai.jump! } };
    const log = listen();
    for (let i = 0; i < 60 * 2 && aloft(up); i++) stepEnemies(w, SIM_DT);
    expect(aloft(up)).toBe(false);
    expect(new Set(log)).toEqual(new Set(['jump.hullGone']));
    expect({ x: tank.x, y: tank.y, cooldown: tank.cooldown }).toEqual(was.tank);
    expect(down.ai.jump).toEqual(was.down);
  });
});

describe('the import ring', () => {
  /** The files of the battle's ring the table reaches, each of which may be the first one loaded. */
  const RING = {
    unitKinds: () => import('../../src/sim/unitKinds'),
    enemies: () => import('../../src/sim/enemies'),
    world: () => import('../../src/sim/world'),
    projectiles: () => import('../../src/sim/projectiles'),
    weapons: () => import('../../src/sim/weapons'),
    ai: () => import('../../src/sim/ai'),
    trapdoor: () => import('../../src/sim/trapdoor'),
    mask: () => import('../../src/sim/mask'),
    jumpTroops: () => import('../../src/sim/jumpTroops'),
    sappers: () => import('../../src/sim/sappers'),
    apc: () => import('../../src/sim/apc'),
    regiment: () => import('../../src/sim/regiment'),
    laser: () => import('../../src/sim/laser'),
    bomb: () => import('../../src/sim/bomb'),
  };

  it.each(Object.keys(RING) as (keyof typeof RING)[])('the table is whole whichever file is loaded first: %s', { timeout: 30_000 }, async (first) => {
    vi.resetModules();
    await RING[first]();
    const table = (await RING.unitKinds()).UNIT_KINDS;
    for (const k of ORDER) {
      for (const [hook, name] of Object.entries(HOOKS[k])) {
        const [file, fn] = name.split('.') as [keyof typeof RING, string];
        const made = ((await RING[file]()) as unknown as Record<string, unknown>)[fn];
        expect(typeof made, name).toBe('function');
        expect(table[k][hook as Hook], `${k}.${hook}`).toBe(made);
      }
    }
  });
});
