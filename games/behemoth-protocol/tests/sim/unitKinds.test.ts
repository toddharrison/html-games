import { afterEach, describe, expect, it, vi } from 'vitest';
import { ENEMIES, type EnemyDef, type EnemyId } from '../../src/content/enemies';
import enemiesSource from '../../src/content/enemies.ts?raw';
import { WEAPONS } from '../../src/content/weapons';
import { fieldApc } from '../../src/sim/apc';
import { destroyEnemy, spawnEnemy, stepEnemies } from '../../src/sim/enemies';
import { aloft, sealed, type Enemy } from '../../src/sim/entities';
import { holdJump } from '../../src/sim/jumpTroops';
import { SIM_DT } from '../../src/sim/loop';
import { coverProtection, damageEnemy, damageMultiplier, fireBeam, roundRange, shotSpec, stepProjectiles } from '../../src/sim/projectiles';
import { shootRail } from '../../src/sim/rail';
import { boarding } from '../../src/sim/sappers';
import { spawnProjectile } from '../../src/sim/weapons';
import { anyKind, kindsOf, NOT_A_KIND, UNIT_KINDS, type KindHooks, type RoundHooks, type UnitKind } from '../../src/sim/unitKinds';
import { createWorld, type World } from '../../src/sim/world';

/**
 * The unit kinds' table (sim/unitKinds.ts): it and the not-a-kind list cover the unit definition's
 * optional fields between them, its rows are in the order the enemy step asks in, and the step
 * reaches a unit's kinds through it, each hook where the written order says. So do a unit bought, a
 * unit made, a unit destroyed, a unit hit, and the helper that says a unit is sealed; and what a kind
 * gives the units round it, or sets in the way of the hull's fire, is asked of the whole table.
 */

/** The rows, in the order they are asked. */
const ORDER: UnitKind[] = ['trapdoor', 'masked', 'jump', 'sappers', 'apc', 'regiment', 'laser', 'bomb', 'radar', 'command', 'shield'];

/** Each row's hooks, and the function of the kind's own file each one is. */
const HOOKS: Record<UnitKind, Partial<Record<keyof KindHooks, string>>> = {
  trapdoor: { mayFire: 'trapdoor.stepLid', seals: 'trapdoor.lidDown' },
  masked: { starts: 'mask.maskOn', mayFire: 'mask.stepMask' },
  jump: { fields: 'jumpTroops.fieldPair', hullGone: 'jumpTroops.settleJump', moves: 'jumpTroops.moveJump', mayFire: 'jumpTroops.mayFire' },
  sappers: { moves: 'sappers.stepSapper', course: 'sappers.sapperCourse', boards: 'sappers.boarding' },
  apc: { clearOf: 'apc.withoutRiders', mayFire: 'apc.stepApc', leaves: 'apc.apcDestroyed', carries: 'apc.riding' },
  regiment: { fields: 'regiment.muster', push: 'regiment.spread', crowds: 'regiment.crowds', mayFire: 'regiment.firing', takes: 'regiment.oneHit', uncounted: 'regiment.fallen' },
  laser: { fires: 'laser.stepLaserTower' },
  bomb: { ends: 'bomb.againstHull', ignores: 'bomb.ownFire', dies: 'bomb.goesUp' },
  radar: { aids: 'radar.served' },
  command: { leaves: 'command.commandEnds', paces: 'command.pacing' },
  shield: { stops: 'shield.shieldStop' },
};

/** The hooks asked of the whole table about any unit (the second sort): `listen` leaves them as they are, and `listenRound` wraps them. */
const ROUND: (keyof RoundHooks)[] = ['paces', 'carries', 'aids', 'stops'];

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
      if ((ROUND as Hook[]).includes(h)) continue;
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

  it('by a hull at a stop in the last stand, and only then, the common move asks whether the unit is boarding: after its course is made, before the crowding', () => {
    const w = field();
    unitOf(w, ORDER);
    const log = listen(through);
    stepEnemies(w, SIM_DT);
    expect(log).not.toContain('sappers.boards');
    w.lastStand = { time: 0, wave: 0, nextWave: 60 };
    stepEnemies(w, SIM_DT);
    expect(log).not.toContain('sappers.boards');
    log.length = 0;
    w.behemoth.vx = 0;
    stepEnemies(w, SIM_DT);
    expect(log).toEqual(['jump.moves', 'sappers.moves', 'sappers.course', 'apc.clearOf', 'regiment.push', 'sappers.boards', 'regiment.crowds', 'regiment.crowds', 'bomb.ends', 'trapdoor.mayFire', 'laser.fires']);
  });

  it("the kind's own answer: a sapper team running for the hull's side is boarding, and one waiting is not", () => {
    const w = field();
    const team = put(w, UNIT.sappers);
    expect(boarding(w, team)).toBe(false);
    team.ai.sap = { phase: 'wait', charge: true, t: 0, hx: 0, hy: 0, target: null };
    expect(boarding(w, team)).toBe(false);
    team.ai.sap.phase = 'board';
    expect(boarding(w, team)).toBe(true);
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

describe('a unit bought and a unit made ask through the table', () => {
  it('buying one asks its kind what that puts on the field, and each unit made what it starts with', () => {
    const asked: Record<UnitKind, string[]> = { trapdoor: [], masked: ['masked.starts'], jump: ['jump.fields'], sappers: [], apc: [], regiment: ['regiment.fields'], laser: [], bomb: [], radar: [], command: [], shield: [] };
    for (const k of ORDER) {
      const w = field();
      const log = listen();
      const e = put(w, UNIT[k]);
      expect(log, k).toEqual(asked[k]);
      expect(w.enemies.every((o) => o.def.id === UNIT[k]), k).toBe(true);
      expect(e, k).toBe(w.enemies[0]);
      expect(w.enemies, k).toHaveLength(k === 'regiment' ? ENEMIES[UNIT.regiment].regiment!.size : k === 'jump' ? 2 : 1);
      for (const o of ORDER) Object.assign(UNIT_KINDS[o], real[o]);
    }
  });

  it("the kinds' own answers: a regiment's riflemen share one regiment, a pair of jump troops know each other, a masked unit has its cover on", () => {
    const w = field();
    const first = put(w, UNIT.regiment);
    expect(w.enemies.every((m) => m.ai.regiment === first.ai.regiment)).toBe(true);
    expect(first.ai.regiment).toEqual({ id: first.id, left: w.enemies.length });
    w.enemies = [];
    const a = put(w, UNIT.jump);
    const b = w.enemies[1]!;
    expect([a.ai.jump!.partner, b.ai.jump!.partner]).toEqual([b.id, a.id]);
    expect(Math.abs(b.y - a.y)).toBe(ENEMIES[UNIT.jump].jump!.gap);
    w.enemies = [];
    expect(put(w, UNIT.masked).ai.masked).toBe(true);
    expect(put(w, 'lightTank').ai.masked).toBeUndefined();
  });

  it('`fields` is handed a maker of one unit of its kind at a spot, and the buyer is handed what it returns', () => {
    const w = field();
    const log = listen((hook, kind, args) => {
      if (hook !== 'fields') return through(hook, kind, args);
      const [, def, x, y, make] = args as [World, EnemyDef, number, number, (x: number, y: number) => Enemy];
      expect(def).toBe(ENEMIES[UNIT.jump]);
      make(x, y);
      return make(x + 20, y - 8);
    });
    const at = { x: w.behemoth.x + 140, y: w.behemoth.y + 50 };
    const e = put(w, UNIT.jump);
    expect(log).toEqual(['jump.fields']);
    expect(w.enemies.map((o) => [o.def.id, o.x, o.y])).toEqual([[UNIT.jump, at.x, at.y], [UNIT.jump, at.x + 20, at.y - 8]]);
    expect(e).toBe(w.enemies[1]);
    // The kind's own code was not run: nobody paired them.
    expect(w.enemies.map((o) => o.ai.jump)).toEqual([undefined, undefined]);
  });

  it("`starts` is asked of every unit made, each kind in the rows' order, before the unit is on the field", () => {
    const w = field();
    const seen: string[] = [];
    const mark = (kind: UnitKind) => (world: World, e: Enemy) => void seen.push(`${kind} ${e.def.id} ${world.enemies.includes(e) ? 'fielded' : 'not yet'}`);
    // The one unit with two say-sos at its making: a masked unit, given a second on a row above its own and one below.
    UNIT_KINDS.trapdoor.starts = mark('trapdoor');
    UNIT_KINDS.masked.starts = mark('masked');
    UNIT_KINDS.shield.starts = mark('shield');
    try {
      const was = ENEMIES[UNIT.masked];
      const def = { ...was, trapdoor: ENEMIES[UNIT.trapdoor].trapdoor, shield: ENEMIES[UNIT.shield].shield } as EnemyDef;
      (ENEMIES as Record<EnemyId, EnemyDef>)[UNIT.masked] = def;
      try {
        put(w, UNIT.masked);
        put(w, 'lightTank');
      } finally {
        (ENEMIES as Record<EnemyId, EnemyDef>)[UNIT.masked] = was;
      }
    } finally {
      delete UNIT_KINDS.trapdoor.starts;
      delete UNIT_KINDS.shield.starts;
    }
    expect(seen).toEqual(['trapdoor', 'masked', 'shield'].map((k) => `${k} ${UNIT.masked} not yet`));
  });
});

describe('a unit destroyed asks through the table', () => {
  /** What had happened by the time each hook of a death was asked: the kills counted and the events raised. */
  function dying(w: World, noKill = false): { log: string[]; when: Record<string, { kills: number; events: string[] }> } {
    const when: Record<string, { kills: number; events: string[] }> = {};
    const log = listen((hook, kind, args) => {
      if (hook !== 'uncounted' && hook !== 'dies' && hook !== 'leaves') return through(hook, kind, args);
      when[`${kind}.${hook}`] = { kills: w.stats.kills, events: w.events.map((ev) => ev.type) };
      return hook === 'uncounted' ? noKill : undefined;
    });
    return { log, when };
  }

  it('in the written order: whether it is no kill, before anything is counted; what its death sets off, before the salvage; what it leaves, last', () => {
    const w = field();
    const e = unitOf(w, ORDER);
    w.events.length = 0;
    const { log, when } = dying(w);
    destroyEnemy(w, e, 'shot');
    expect(log).toEqual(['regiment.uncounted', 'bomb.dies', 'apc.leaves', 'command.leaves']);
    expect(when['regiment.uncounted']).toEqual({ kills: 0, events: [] });
    expect(when['bomb.dies']).toEqual({ kills: 1, events: ['enemyDestroyed'] });
    const all = w.events.map((ev) => ev.type);
    expect(all).toContain('salvage');
    expect(when['apc.leaves']!.events).toEqual(all);
    expect(when['command.leaves']!.events).toEqual(all);
    expect(e.alive).toBe(false);
  });

  it('a death its kind says is no kill ends there: nothing counted, nothing raised, nobody else asked', () => {
    const w = field();
    const e = unitOf(w, ORDER);
    w.events.length = 0;
    const { log } = dying(w, true);
    destroyEnemy(w, e, 'shot');
    expect(log).toEqual(['regiment.uncounted']);
    expect([e.alive, w.stats.kills, w.stats.salvage, w.events, w.blasts]).toEqual([false, 0, 0, [], []]);
  });

  it('a unit already dead asks nothing, and a unit of no kind asks nothing', () => {
    const w = field();
    const e = unitOf(w, ORDER);
    const tank = put(w, 'lightTank');
    destroyEnemy(w, e, 'shot');
    const { log } = dying(w);
    destroyEnemy(w, e, 'shot');
    destroyEnemy(w, tank, 'shot');
    expect(log).toEqual([]);
    expect(w.stats.kills).toBe(2);
  });

  it("the kinds' own answers: a rifleman before the last is no kill and the last is one", () => {
    const w = field();
    put(w, UNIT.regiment);
    const men = [...w.enemies];
    w.events.length = 0;
    for (const m of men.slice(0, -1)) destroyEnemy(w, m, 'crushed');
    expect(w.events.map((ev) => ev.type)).toEqual(men.slice(0, -1).map(() => 'riflemanDown'));
    expect(w.events[0]).toEqual({ type: 'riflemanDown', id: men[0]!.id, x: men[0]!.x, y: men[0]!.y, cause: 'crushed' });
    expect([w.stats.kills, w.stats.salvage]).toEqual([0, 0]);
    w.events.length = 0;
    destroyEnemy(w, men.at(-1)!, 'crushed');
    expect(w.events.map((ev) => ev.type)).toContain('enemyDestroyed');
    expect(w.events.map((ev) => ev.type)).not.toContain('riflemanDown');
    expect(w.stats.kills).toBe(1);
  });

  it("the kinds' own answers: a bomb truck leaves its bomb, an APC's riders are thrown off after its salvage, a jeep's command is the last thing lost", () => {
    const w = field();
    const truck = put(w, UNIT.bomb);
    destroyEnemy(w, truck, 'shot');
    const bomb = ENEMIES[UNIT.bomb].bomb!;
    expect(w.blasts).toEqual([{ x: truck.x, y: truck.y, radius: bomb.radius, damage: bomb.damage, fuse: 0, bomb: true }]);

    w.events.length = 0;
    const apc = fieldApc(w, { inside: ['infantry'], riders: 'infantry' }, w.behemoth.x + 150, w.behemoth.y - 60);
    const riders = w.enemies.filter((o) => o.ai.carrier === apc.id);
    expect(riders.length).toBeGreaterThan(0);
    destroyEnemy(w, apc, 'shot');
    const types = w.events.map((ev) => ev.type);
    expect(types.at(-1)).toBe('apcLost');
    expect(types.indexOf('salvage')).toBeGreaterThan(types.indexOf('enemyDestroyed'));
    expect(types.indexOf('apcLost')).toBeGreaterThan(types.indexOf('salvage'));
    expect(riders.map((r) => [r.alive, r.ai.carrier])).toEqual(riders.map(() => [true, undefined]));

    w.events.length = 0;
    const jeep = put(w, UNIT.command);
    destroyEnemy(w, jeep, 'laser');
    expect(w.events.map((ev) => ev.type).slice(0, 1)).toEqual(['enemyBurned']);
    expect(w.events.at(-1)).toEqual({ type: 'commandLost', id: jeep.id, x: jeep.x, y: jeep.y });
  });
});

describe('a unit hit asks through the table', () => {
  const SHELL = shotSpec(WEAPONS.heavyCannon);

  /** Answers for a hit: the cause does it something, it is not sealed, and a hit deals it 3; `over` in place of any of them. */
  const struck =
    (over: Partial<Record<Hook, unknown>> = {}) =>
    (hook: Hook, kind: UnitKind, args: unknown[]): unknown =>
      hook in over ? over[hook] : hook === 'ignores' || hook === 'seals' ? false : hook === 'takes' ? 3 : through(hook, kind, args);

  it('in the written order: whether the cause does it nothing, whether it is sealed, what the hit deals it', () => {
    const w = field();
    const e = unitOf(w, ORDER);
    const hp = e.hp;
    const asked: unknown[][] = [];
    const log = listen((hook, kind, args) => {
      asked.push(args.slice(1));
      return struck()(hook, kind, args);
    });
    damageEnemy(w, e, SHELL, 5, 'splash', 'hazard');
    expect(log).toEqual(['bomb.ignores', 'trapdoor.seals', 'regiment.takes']);
    expect(asked).toEqual([[e, 'hazard'], [], [e, 5]]);
    expect(e.hp).toBe(hp - 3);
  });

  it('a cause its kind says does it nothing ends the hit there: nothing more is asked, and nothing is dealt', () => {
    const w = field();
    const e = unitOf(w, ORDER);
    const was = [e.hp, e.exposed];
    const log = listen(struck({ ignores: true }));
    damageEnemy(w, e, SHELL, 5, 'splash');
    expect(log).toEqual(['bomb.ignores']);
    expect([e.hp, e.exposed]).toEqual(was);
  });

  it('a unit its kind has sealed off is dealt nothing, and what a hit deals it is not asked', () => {
    const w = field();
    const e = unitOf(w, ORDER);
    const was = [e.hp, e.exposed];
    const log = listen(struck({ seals: true }));
    damageEnemy(w, e, SHELL, 5, 'splash');
    expect(log).toEqual(['bomb.ignores', 'trapdoor.seals']);
    expect([e.hp, e.exposed]).toEqual(was);
  });

  it('a unit of no kind is asked nothing, and is dealt the common figure: the amount by its class, its armor, and its cover', () => {
    const w = field();
    const tank = put(w, 'lightTank');
    const hp = tank.hp;
    const log = listen();
    damageEnemy(w, tank, SHELL, 5, 'top');
    expect(log).toEqual([]);
    expect(tank.hp).toBe(hp - 5 * damageMultiplier(SHELL, 'light') * ENEMIES.lightTank.facing!.rear);
  });

  it("the kinds' own answers: enemy fire and a tower's beam never set a bomb truck off; the hull's fire and a bolt do; a tank takes them all", () => {
    const w = field();
    const truck = put(w, UNIT.bomb);
    const tank = spawnEnemy(w, 'lightTank', w.behemoth.x + 100, w.behemoth.y - 60);
    for (const [cause, harmed] of [['friendly', false], ['laser', false], ['shot', true], ['hazard', true]] as const) {
      const hp = truck.hp;
      damageEnemy(w, truck, SHELL, 1, 'top', cause);
      expect(truck.hp < hp, cause).toBe(harmed);
      const armor = tank.hp;
      damageEnemy(w, tank, SHELL, 1, 'top', cause);
      expect(tank.hp, cause).toBeLessThan(armor);
    }
  });

  it("the kinds' own answers: any hit at all kills a rifleman, whatever its class or his cover, and a hit of no amount leaves him as he was", () => {
    const w = field();
    put(w, UNIT.regiment);
    const [open, covered] = w.enemies as [Enemy, Enemy];
    // They arrive packed in one tile: the second is stood three tiles on, among trees.
    const ts = w.terrain.tileSize;
    covered.x += 3 * ts;
    Object.assign(w.terrain.tile(Math.floor(covered.x / ts), Math.floor(covered.y / ts))!, { mat: 'forest', state: 'intact', hp: 30 });
    expect([coverProtection(w, open), coverProtection(w, covered) > 0]).toEqual([0, true]);
    // A round at its worst against infantry.
    const worst = shotSpec(WEAPONS.heavyCannon);
    expect(damageMultiplier(worst, 'infantry')).toBeLessThan(1);
    for (const man of [open, covered]) {
      const hp = man.hp;
      damageEnemy(w, man, worst, 0, 'splash');
      expect([man.alive, man.hp]).toEqual([true, hp]);
      damageEnemy(w, man, worst, 1e-6, 'splash');
      expect([man.alive, man.hp]).toEqual([false, 0]);
    }
  });

  it("the kinds' own answers: a trapdoor team is sealed with its lid shut or lifting and open to a hit with it open or lingering; a lid means nothing on another unit", () => {
    const w = field();
    const team = put(w, UNIT.trapdoor);
    expect(sealed(team)).toBe(true);
    for (const [lid, shut] of [['shut', true], ['lifting', true], ['open', false], ['lingering', false]] as const) {
      team.ai.lid = lid;
      expect(sealed(team), lid).toBe(shut);
      const hp = team.hp;
      damageEnemy(w, team, SHELL, 0.5, 'splash');
      expect(team.hp < hp, lid).toBe(!shut);
    }
    const tank = spawnEnemy(w, 'lightTank', w.behemoth.x + 100, w.behemoth.y - 60);
    tank.ai.lid = 'shut';
    expect(sealed(tank)).toBe(false);
  });

  it("`sealed` asks the unit's kinds, in the rows' order until one says so, after its own tests (in a tunnel, on the hull, in the air)", () => {
    const w = field();
    const e = unitOf(w, ['trapdoor', 'shield']);
    let lid = false;
    const log = listen((hook, kind, args) => (hook === 'seals' ? lid : through(hook, kind, args)));
    // A second kind with a say, on a row below the trapdoor's.
    UNIT_KINDS.shield.seals = () => {
      log.push('shield.seals');
      return true;
    };
    try {
      expect(sealed(e)).toBe(true);
      expect(log).toEqual(['trapdoor.seals', 'shield.seals']);
      log.length = 0;
      lid = true;
      expect(sealed(e)).toBe(true);
      expect(log).toEqual(['trapdoor.seals']);
      log.length = 0;
      e.ai.under = true;
      expect(sealed(e)).toBe(true);
      expect(sealed(put(w, 'lightTank'))).toBe(false);
      expect(log).toEqual([]);
    } finally {
      delete UNIT_KINDS.shield.seals;
    }
  });
});

describe('what a kind gives the units round it is asked of the whole table', () => {
  /**
   * The hooks of the second sort wrapped for a test, each call written to `log` as `kind.hook`, and
   * answered by `answer` if it gives one (not undefined), else by the real hook. A pace asked of
   * what `paces` gave back is written as `pace <unit's id>`.
   */
  function listenRound(log: string[], answer?: (hook: keyof RoundHooks, args: unknown[]) => unknown): void {
    for (const k of ORDER) {
      for (const h of ROUND) {
        const fn = real[k][h] as AnyHook | undefined;
        if (!fn) continue;
        (UNIT_KINDS[k] as Record<Hook, AnyHook>)[h] = (...args) => {
          log.push(`${k}.${h}`);
          const out = answer?.(h, args) ?? fn(...args);
          if (h !== 'paces') return out;
          return (e: Enemy) => {
            log.push(`pace ${e.id}`);
            return (out as (e: Enemy) => number)(e);
          };
        };
      }
    }
  }

  it("`anyKind` gives the first row's hook, in the rows' order, and nothing for a hook no row has", () => {
    expect(anyKind('paces')).toBe(UNIT_KINDS.command.paces);
    expect(anyKind('carries')).toBe(UNIT_KINDS.apc.carries);
    expect(anyKind('aids')).toBe(UNIT_KINDS.radar.aids);
    const mine = (): null => null;
    UNIT_KINDS.sappers.aids = mine;
    try {
      expect(anyKind('aids')).toBe(mine);
    } finally {
      delete UNIT_KINDS.sappers.aids;
    }
    delete UNIT_KINDS.radar.aids;
    expect(anyKind('aids')).toBeUndefined();
  });

  it('the pace is asked for once a step, before any unit is stepped, then of each unit found free to fire; and every unit not stunned is asked after for a carrier', () => {
    const w = field();
    const a = put(w, 'lightTank');
    spawnEnemy(w, UNIT.trapdoor, w.behemoth.x + 120, w.behemoth.y - 50);
    const out = spawnEnemy(w, 'lightTank', w.behemoth.x + 100, w.behemoth.y + 80);
    out.stunned = 1;
    const b = spawnEnemy(w, 'lightTank', w.behemoth.x + 160, w.behemoth.y - 80);
    const log = listen();
    listenRound(log);
    stepEnemies(w, SIM_DT);
    expect(log).toEqual(['command.paces', 'apc.carries', `pace ${a.id}`, 'apc.carries', 'trapdoor.mayFire', 'apc.carries', `pace ${b.id}`]);
  });

  it("the pace a kind gives is the pace a unit's reload counts down at, and 1 where no kind gives one", () => {
    for (const pace of [3, undefined]) {
      const w = field();
      const tank = put(w, 'lightTank');
      tank.cooldown = 5;
      if (pace) listenRound([], (hook) => (hook === 'paces' ? () => pace : undefined));
      else delete UNIT_KINDS.command.paces;
      stepEnemies(w, SIM_DT);
      expect(tank.cooldown).toBe(5 - SIM_DT * (pace ?? 1));
      for (const k of ORDER) Object.assign(UNIT_KINDS[k], real[k]);
    }
  });

  it('a unit a kind carries is passed over, whatever its own kind, but for its first sighting', () => {
    const w = field();
    const carried = put(w, 'lightTank');
    const free = spawnEnemy(w, 'lightTank', w.behemoth.x + 160, w.behemoth.y - 80);
    for (const e of [carried, free]) Object.assign(e, { cooldown: 5, vx: 0, vy: 0 });
    const was = { x: carried.x, y: carried.y };
    const log = listen();
    listenRound(log, (hook, args) => (hook === 'carries' ? args[1] === carried : undefined));
    stepEnemies(w, SIM_DT);
    expect(log.filter((l) => l !== 'apc.carries')).toEqual(['command.paces', `pace ${free.id}`]);
    expect([carried.x, carried.y, carried.vx, carried.vy, carried.cooldown]).toEqual([was.x, was.y, 0, 0, 5]);
    expect(free.cooldown).toBeLessThan(5);
    expect([carried.ai.sighted, free.ai.sighted]).toEqual([true, true]);
  });

  it("as each round leaves a gun every kind's aid is asked for, about the unit firing", () => {
    const w = field();
    const tank = put(w, 'lightTank');
    tank.cooldown = 0;
    const log: string[] = [];
    const about: unknown[] = [];
    listenRound(log, (hook, args) => {
      if (hook === 'aids') about.push(args[1]);
      return undefined;
    });
    for (let i = 0; i < 60 * 10 && about.length === 0; i++) stepEnemies(w, SIM_DT);
    const rounds = w.events.filter((ev) => ev.type === 'fire' && ev.owner === 'enemy').length;
    expect(rounds).toBeGreaterThan(0);
    expect(log.filter((l) => l === 'radar.aids')).toHaveLength(rounds);
    expect(about).toEqual(Array.from({ length: rounds }, () => tank));
  });

  it("a plate in the way is asked for by the hull's laser and its slug once as each fires, and by a round in flight every time it moves; never by a lobbed shell", () => {
    const w = field();
    const b = w.behemoth;
    const log: string[] = [];
    const lines: number[][] = [];
    listenRound(log, (hook, args) => {
      if (hook === 'stops') lines.push(args.slice(1) as number[]);
      return undefined;
    });
    expect(anyKind('stops')).toBe(UNIT_KINDS.shield.stops);

    const reach = roundRange(shotSpec(WEAPONS.beamLaser));
    fireBeam(w, WEAPONS.beamLaser, b.x, b.y, 0);
    expect(log).toEqual(['shield.stops']);
    expect(lines[0]).toEqual([b.x, b.y, b.x + reach, b.y]);

    shootRail(w, WEAPONS.coilgun, b.x, b.y, 0, { slot: 'turret' });
    expect(log).toEqual(['shield.stops', 'shield.stops']);
    expect(lines[1]!.slice(0, 2)).toEqual([b.x, b.y]);
    expect(Math.hypot(lines[1]![2]! - b.x, lines[1]![3]! - b.y)).toBeCloseTo(roundRange(shotSpec(WEAPONS.coilgun)), 6);

    log.length = lines.length = 0;
    const shot = spawnProjectile(w, 'player', WEAPONS.rotaryGun, b.x, b.y - 100, 0);
    const from = [shot.x, shot.y];
    stepProjectiles(w, SIM_DT);
    const moves = Math.ceil((Math.hypot(shot.vx, shot.vy) * SIM_DT) / 4);
    expect(moves).toBeGreaterThan(1);
    expect(log).toEqual(Array.from({ length: moves }, () => 'shield.stops'));
    expect(lines[0]![0]).toBeCloseTo(from[0]!, 9);
    expect(lines[0]![1]).toBeCloseTo(from[1]!, 9);
    for (let i = 1; i < moves; i++) expect(lines[i]!.slice(0, 2)).toEqual(lines[i - 1]!.slice(2));
    expect(lines.at(-1)!.slice(2)).toEqual([shot.x, shot.y]);

    shot.alive = false;
    log.length = 0;
    const lobbed = spawnProjectile(w, 'player', WEAPONS.mortar, b.x, b.y - 100, 0);
    stepProjectiles(w, SIM_DT);
    expect(lobbed.alive).toBe(true);
    expect(log).toEqual([]);
  });

  it('a shot is stopped where the answer says, and with no row answering nothing stops it', () => {
    const w = field();
    const b = w.behemoth;
    listenRound([], (hook) => (hook === 'stops' ? 0.5 : undefined));
    const reach = roundRange(shotSpec(WEAPONS.beamLaser));
    expect(fireBeam(w, WEAPONS.beamLaser, b.x, b.y, 0)).toEqual({ x: b.x + reach / 2, y: b.y, hit: true });
    expect(w.events).toEqual([{ type: 'shieldBlock', x: b.x + reach / 2, y: b.y }]);
    const shot = spawnProjectile(w, 'player', WEAPONS.rotaryGun, b.x, b.y - 100, 0);
    stepProjectiles(w, SIM_DT);
    expect(shot.alive).toBe(false);
    expect(w.events.filter((ev) => ev.type === 'shieldBlock')).toHaveLength(2);

    for (const k of ORDER) Object.assign(UNIT_KINDS[k], real[k]);
    delete UNIT_KINDS.shield.stops;
    w.events.length = 0;
    expect(fireBeam(w, WEAPONS.beamLaser, b.x, b.y, 0)).toEqual({ x: b.x + reach, y: b.y, hit: false });
    const free = spawnProjectile(w, 'player', WEAPONS.rotaryGun, b.x, b.y - 100, 0);
    stepProjectiles(w, SIM_DT);
    expect(free.alive).toBe(true);
    expect(w.events.filter((ev) => ev.type === 'shieldBlock')).toEqual([]);
  });

  it("the kind's own answer: a shield car's plate, out on its arm, stops the laser short of the car", () => {
    const w = field();
    const b = w.behemoth;
    const car = spawnEnemy(w, UNIT.shield, b.x + 150, b.y);
    car.turret = Math.PI;
    const hp = car.hp;
    const end = fireBeam(w, WEAPONS.beamLaser, b.x, b.y, 0);
    expect(end.hit).toBe(true);
    expect(end.x).toBeCloseTo(car.x - ENEMIES[UNIT.shield].shield!.reach, 9);
    expect(car.hp).toBe(hp);
    expect(w.events.some((ev) => ev.type === 'shieldBlock')).toBe(true);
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
    radar: () => import('../../src/sim/radar'),
    command: () => import('../../src/sim/command'),
    shield: () => import('../../src/sim/shield'),
    entities: () => import('../../src/sim/entities'),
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
