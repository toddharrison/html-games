import { describe, expect, it } from 'vitest';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import { DOCTRINES } from '../../src/content/doctrines';
import { ENEMIES, type EnemyId } from '../../src/content/enemies';
import { RECOGNITION } from '../../src/content/recognition';
import type { MaterialId } from '../../src/content/terrain';
import { SCRAMBLER } from '../../src/content/tuning';
import { demoCommand } from '../../src/input/demoBot';
import { IDLE_COMMAND, speedLimits, type PlayerCommand } from '../../src/sim/behemoth';
import { battleWorldOptions } from '../../src/sim/battleSetup';
import { createCondition } from '../../src/sim/conditions';
import { devScrambler, devSquall } from '../../src/sim/dev';
import { battleForces, createEncounter, planDefenders, stepEncounter, type DefenderPost } from '../../src/sim/encounter';
import { endlessWorldOptions, stepSupplyLine } from '../../src/sim/endless';
import { spawnEnemy } from '../../src/sim/enemies';
import type { Enemy } from '../../src/sim/entities';
import type { SimEvent } from '../../src/sim/events';
import { frameRight } from '../../src/sim/frame';
import { newRun } from '../../src/sim/run';
import { controlsSwitched, drivenCommand, scramblerLocks } from '../../src/sim/scrambler';
import { cheapest, drawUnit } from '../../src/sim/spawner';
import { Rng } from '../../src/sim/rng';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { hush } from './hush';

const OPTS = { frameWidth: 324, fieldRows: 21 };
const DEF = ENEMIES.scrambler;
const RADAR = ENEMIES.mobileRadar;
const WARNING = DEF.scrambler!.warning;
const SPOT = DEF.behavior.kind === 'spotter' ? DEF.behavior : null!;
/** Steps in the warning. */
const WARN_STEPS = Math.round(WARNING * 60);

/** A quiet field (no posts, no waves), levelled to open ground, with a Behemoth that can't break or shoot. */
function world(seed = 1, hull: ChassisId = 'class2'): World {
  const w = createWorld({ ...OPTS, seed, behemoth: newRun(seed, hull).behemoth });
  w.encounter.off = true;
  const b = w.behemoth;
  b.reactor.hp = b.reactor.max = 1e9;
  b.treads.hp = b.treads.max = 1e9;
  for (const z of Object.values(b.armor)) z.hp = z.max = 1e9;
  hush(w);
  for (let c = 0; c < 200; c++) {
    for (let r = 0; r < w.terrain.rows; r++) {
      const t = w.terrain.tile(c, r);
      if (t) Object.assign(t, { mat: 'ground', state: 'intact', hp: 0 });
    }
  }
  return w;
}

/** Where a held scrambler is kept, off the hull's middle (inside the frame, outside the night's sight). */
const AHEAD = { dx: 150, dy: -120 };

/** A scrambler that holds still where it is put, and is put back there off the hull before each step (so the frame keeps it). */
function scrambler(w: World, at = AHEAD): Enemy {
  const e = spawnEnemy(w, 'scrambler', w.behemoth.x + at.dx, w.behemoth.y + at.dy);
  e.def = { ...e.def, maxSpeed: 0, accel: 0 };
  kept.set(e, at);
  return e;
}
const kept = new WeakMap<Enemy, { dx: number; dy: number }>();

/** `n` steps of `cmd` (the aim ahead), each held scrambler put back off the hull first; the events. */
function run(w: World, n: number, cmd: Partial<PlayerCommand> = {}, events: SimEvent[] = []): SimEvent[] {
  for (let i = 0; i < n; i++) {
    for (const e of w.enemies) {
      const at = kept.get(e);
      if (at) Object.assign(e, { x: w.behemoth.x + at.dx, y: w.behemoth.y + at.dy, vx: 0, vy: 0 });
    }
    stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y, ...cmd });
    events.push(...w.events);
    w.events.length = 0;
  }
  return events;
}

const types = (ev: SimEvent[]) => ev.filter((e) => e.type.startsWith('scrambler')).map((e) => e.type);

/** Tiles of `mat` on the line between the scrambler and the hull, a third and a half of the way. */
function across(w: World, e: Enemy, mat: MaterialId): void {
  const b = w.behemoth;
  for (const k of [0.33, 0.4, 0.5]) {
    const t = w.terrain.tileAt(e.x + (b.x - e.x) * k, e.y + (b.y - e.y) * k);
    if (t) Object.assign(t, { mat, state: 'intact', hp: 1e6 });
  }
}

/** A held scrambler on a quiet field, its lock taken hold. */
function held(seed = 1): { w: World; e: Enemy } {
  const w = world(seed);
  const e = scrambler(w);
  run(w, WARN_STEPS + 1);
  expect(controlsSwitched(w)).toBe(true);
  return { w, e };
}

describe('the scrambler: the unit', () => {
  it("the mobile radar's numbers, unarmed, no jammer, never drawn, never in the opening battle", () => {
    for (const k of ['hp', 'targetClass', 'facing', 'reverseSpeed', 'radius', 'obstacle', 'mobility', 'canHide', 'maxSpeed', 'accel', 'threat', 'salvage', 'spawn', 'notFirst'] as const) expect(DEF[k], k).toEqual(RADAR[k]);
    expect([DEF.hp, DEF.targetClass, DEF.radius, DEF.obstacle, DEF.maxSpeed, DEF.threat, DEF.salvage]).toEqual([40, 'light', 8, 'light', 50, 1.5, 8]);
    expect(DEF.name).toBe('Scrambler');
    expect(DEF.weapon).toBeNull();
    expect(DEF.ecm).toBeUndefined();
    expect(DEF.radar).toBeUndefined();
    expect(WARNING).toBe(1.5);
    expect(SCRAMBLER.botReaction).toBe(0.5);
  });

  it('first sight is the discovery, its two lines exactly; a field unit in the service record', () => {
    expect(DEF.callout).toEqual({ text: 'Scrambler\nSwitches your controls: kill it first', per: 'first' });
    expect(DEF.callout!.text.split('\n')[1]!.length).toBeLessThanOrEqual(38);
    expect(RECOGNITION.find((g) => g.id === 'field')!.kinds).toContain('scrambler');
    const w = world();
    w.discovered = [];
    spawnEnemy(w, 'scrambler', w.behemoth.x + 150, w.behemoth.y + 120);
    expect(run(w, 2).filter((e) => e.type === 'sighted').map((e) => (e as { enemy: string }).enemy)).toEqual(['scrambler']);
  });

  it('alone, it keeps pace well off the hull’s line ahead of it, its lock held', () => {
    const w = world();
    const b = w.behemoth;
    const e = spawnEnemy(w, 'scrambler', b.x + 120, b.y + 60);
    run(w, 8 * 60);
    expect(Math.abs(Math.abs(e.y - b.y) - SPOT.off)).toBeLessThan(15);
    expect(Math.abs(e.x - (b.x + SPOT.ahead))).toBeLessThan(25);
    expect(e.ai.scrambler?.held).toBe(true);
    // Its spot is the spotter's, in the radar's block; it holds no radar track.
    expect(e.ai.radar?.spot).toBeDefined();
    expect(e.ai.radar?.track).toBeUndefined();
  }, 10_000);
});

describe('the lock: by the mobile radar’s rules for a track', () => {
  it('taken alive, in the frame, with a line: the first flagged, the art reads it', () => {
    const w = world();
    const b = w.behemoth;
    const e = scrambler(w);
    const ev = run(w, 1);
    expect(ev.filter((x) => x.type === 'scramblerLocking')).toEqual([{ type: 'scramblerLocking', id: e.id, x: e.x, y: e.y, first: true }]);
    expect(scramblerLocks(w)).toEqual([{ id: e.id, x: e.x, y: e.y, tx: b.x, ty: b.y, held: false, progress: 0 }]);
    const e2 = scrambler(w, { dx: 150, dy: 120 });
    expect(run(w, 1).filter((x) => x.type === 'scramblerLocking')).toEqual([{ type: 'scramblerLocking', id: e2.id, x: e2.x, y: e2.y }]);
  });

  const none = (w: World) => {
    run(w, 2);
    return scramblerLocks(w).length === 0 && !w.enemies.some((e) => e.ai.scrambler?.lock != null);
  };

  it('none when dead, stunned, out of the frame, or with rock, a building, a wall, or a wreck between; a wood does not break it', () => {
    let w = world();
    scrambler(w).alive = false;
    expect(none(w)).toBe(true);
    w = world();
    scrambler(w).stunned = 5;
    expect(none(w)).toBe(true);
    w = world();
    scrambler(w, { dx: frameRight(w.frame) - w.behemoth.x + 40, dy: 0 });
    expect(none(w)).toBe(true);
    for (const mat of ['rock', 'building', 'wall', 'wreck'] as MaterialId[]) {
      w = world();
      across(w, scrambler(w), mat);
      expect(none(w), mat).toBe(true);
    }
    w = world();
    const e = scrambler(w);
    across(w, e, 'forest');
    run(w, 2);
    expect(e.ai.scrambler?.lock).not.toBeNull();
  });

  it('by night only within the enemy’s sight or while the muzzle flash marks the hull; in a squall only within its sight', () => {
    let w = world();
    w.condition = createCondition('night', 3);
    const far = scrambler(w);
    const near = scrambler(w, { dx: 90, dy: 50 });
    run(w, 2);
    expect(far.ai.scrambler?.lock).toBeNull();
    expect(near.ai.scrambler?.lock).not.toBeNull();
    w.condition!.flashAt = w.time;
    run(w, 1);
    expect(far.ai.scrambler?.lock).not.toBeNull();
    w = world();
    w.condition = createCondition('storm', 3);
    devSquall(w, 'now');
    const out = scrambler(w);
    const inside = scrambler(w, { dx: 90, dy: 30 });
    run(w, 2);
    expect(out.ai.scrambler?.lock).toBeNull();
    expect(inside.ai.scrambler?.lock).not.toBeNull();
  });

  it('none once the hull is destroyed or has extracted, and the controls come back', () => {
    let { w } = held();
    w.behemoth.destroyed = true;
    expect(types(run(w, 1))).toEqual(['scramblerRelease']);
    expect(scramblerLocks(w)).toEqual([]);
    ({ w } = held());
    w.extractedAt = w.time;
    expect(types(run(w, 1))).toEqual(['scramblerRelease']);
    expect(controlsSwitched(w)).toBe(false);
  });
});

describe('the warning', () => {
  it('no switch before 1.5 s of unbroken lock-taking; switched at it; progress rises over it', () => {
    const w = world();
    scrambler(w);
    const ev = run(w, 1);
    expect(types(ev)).toEqual(['scramblerLocking']);
    const seen: number[] = [];
    for (let i = 1; i < WARN_STEPS; i++) {
      expect(types(run(w, 1)), `step ${i}`).toEqual([]);
      expect(controlsSwitched(w)).toBe(false);
      seen.push(scramblerLocks(w)[0]!.progress);
    }
    expect(seen.every((p, i) => i === 0 || p > seen[i - 1]!)).toBe(true);
    expect(seen[Math.floor(WARN_STEPS / 2) - 1]).toBeCloseTo(0.5, 1);
    // The step 1.5 s after the lock began: switched, the controls with it.
    expect(types(run(w, 1))).toEqual(['scramblerSwitch']);
    expect(controlsSwitched(w)).toBe(true);
    expect(scramblerLocks(w)[0]).toMatchObject({ held: true, progress: 1 });
    expect(types(run(w, 60))).toEqual([]);
  });

  it('losing the line or the frame before then starts it again from nothing', () => {
    const w = world();
    const e = scrambler(w);
    run(w, WARN_STEPS - 10);
    across(w, e, 'building');
    run(w, 1);
    expect(scramblerLocks(w)).toEqual([]);
    across(w, e, 'ground');
    const ev = run(w, 1);
    expect(ev.filter((x) => x.type === 'scramblerLocking')).toEqual([{ type: 'scramblerLocking', id: e.id, x: e.x, y: e.y }]);
    expect(types(run(w, WARN_STEPS - 1))).toEqual([]);
    // Out of the frame, the same.
    kept.set(e, { dx: frameRight(w.frame) - w.behemoth.x + 40, dy: AHEAD.dy });
    run(w, 1);
    expect(scramblerLocks(w)).toEqual([]);
    kept.set(e, AHEAD);
    expect(types(run(w, WARN_STEPS))).toEqual(['scramblerLocking']);
    expect(types(run(w, 1))).toEqual(['scramblerSwitch']);
  });
});

describe('the switch', () => {
  /** The hull's speed and sideways speed after 2 s of `cmd`, from cruise and straight, switched or not. */
  function drive(cmd: Partial<PlayerCommand>, switched: boolean) {
    const { w, e } = held(4);
    if (!switched) w.enemies.splice(w.enemies.indexOf(e), 1);
    const b = w.behemoth;
    b.y = w.terrain.height / 2;
    b.vx = speedLimits(b).cruise;
    b.vy = 0;
    b.ay = 0;
    run(w, 1);
    expect(controlsSwitched(w)).toBe(switched);
    run(w, 2 * 60, cmd);
    return { vx: b.vx, vy: b.vy, lim: speedLimits(b) };
  }

  it('surge becomes brake and brake surge, left becomes right and right left; cruise and no steer as they were', () => {
    const cruise = drive({}, true);
    expect(cruise.vx).toBeCloseTo(cruise.lim.cruise, 6);
    expect(cruise.vy).toBe(0);
    expect(drive({}, false)).toEqual(cruise);
    const surge = drive({ throttle: 1 }, true);
    expect(surge.vx).toBeLessThan(cruise.lim.cruise - 1);
    expect(surge).toEqual(drive({ throttle: -1 }, false));
    const brake = drive({ throttle: -1 }, true);
    expect(brake.vx).toBeGreaterThan(cruise.lim.cruise + 1);
    expect(brake).toEqual(drive({ throttle: 1 }, false));
    const right = drive({ steer: 1 }, true);
    expect(right.vy).toBeLessThan(-1);
    expect(right).toEqual(drive({ steer: -1 }, false));
    const left = drive({ steer: -1 }, true);
    expect(left.vy).toBeGreaterThan(1);
    expect(left).toEqual(drive({ steer: 1 }, false));
  });

  it('the aim, the triggers, the fire keys, jettison, and the final protocol untouched; two holding switch once', () => {
    const { w } = held();
    const cmd: PlayerCommand = { throttle: 1, steer: -1, aimX: 123, aimY: 45, fireMain: true, fireSecondary: true, fireMissile: true, fireKey1: true, fireKey2: false, fireKey3: true, selfDestruct: true, jettison: true };
    expect(drivenCommand(w, cmd)).toEqual({ ...cmd, throttle: -1, steer: 1 });
    expect(drivenCommand(w, { ...cmd, throttle: 0, steer: 0 })).toEqual({ ...cmd, throttle: 0, steer: 0 });
    expect(Object.is(drivenCommand(w, { ...cmd, throttle: 0 }).throttle, 0)).toBe(true);
    // A second scrambler holding too: still switched once, not back.
    scrambler(w, { dx: 150, dy: 120 });
    run(w, WARN_STEPS + 1);
    expect(scramblerLocks(w).filter((l) => l.held)).toHaveLength(2);
    expect(drivenCommand(w, cmd)).toEqual({ ...cmd, throttle: -1, steer: 1 });
    // Not switched: the very command.
    const v = world();
    expect(drivenCommand(v, cmd)).toBe(cmd);
  });

  it('the hull never drops below its minimum speed nor reverses while switched', () => {
    const { w } = held();
    const b = w.behemoth;
    let least = Infinity;
    for (let i = 0; i < 10 * 60; i++) {
      run(w, 1, { throttle: 1 });
      least = Math.min(least, b.vx);
    }
    expect(controlsSwitched(w)).toBe(true);
    expect(least).toBeGreaterThan(0);
    expect(least).toBeGreaterThanOrEqual(speedLimits(b).min - 1e-9);
    expect(b.vx).toBeCloseTo(speedLimits(b).min, 6);
  }, 10_000);
});

describe('the return, at once', () => {
  it('killed, stunned by an EMP, out of the frame, or its line broken: the next step is the player’s own', () => {
    const ways: Record<string, (w: World, e: Enemy) => void> = {
      killed: (_, e) => void (e.alive = false),
      stunned: (_, e) => void (e.stunned = 3),
      'out of the frame': (w, e) => kept.set(e, { dx: frameRight(w.frame) - w.behemoth.x + 40, dy: AHEAD.dy }),
      'line broken': (w, e) => across(w, e, 'rock'),
    };
    for (const [way, lose] of Object.entries(ways)) {
      const { w, e } = held();
      lose(w, e);
      const ev = run(w, 1);
      expect(types(ev), way).toEqual(['scramblerRelease']);
      expect(controlsSwitched(w), way).toBe(false);
      expect(drivenCommand(w, { ...IDLE_COMMAND, throttle: 1 }).throttle, way).toBe(1);
    }
  });

  it('one that gets its line back takes the whole warning again', () => {
    const { w, e } = held();
    across(w, e, 'rock');
    run(w, 1);
    across(w, e, 'ground');
    const ev = run(w, WARN_STEPS);
    expect(types(ev)).toEqual(['scramblerLocking']);
    expect(ev.find((x) => x.type === 'scramblerLocking')).not.toHaveProperty('first');
    expect(controlsSwitched(w)).toBe(false);
    expect(types(run(w, 1))).toEqual(['scramblerSwitch']);
  });

  it('a second holding when the first is lost keeps the controls switched, with no release', () => {
    const { w, e } = held();
    scrambler(w, { dx: 150, dy: 120 });
    run(w, WARN_STEPS + 1);
    e.alive = false;
    expect(types(run(w, 2))).toEqual([]);
    expect(controlsSwitched(w)).toBe(true);
  });
});

describe('buying', () => {
  const cost = (units: readonly EnemyId[]) => units.reduce((t, id) => t + ENEMIES[id].threat, 0);

  it('its chance by doctrine: mobile raiders 0.25, entrenched 0.15, combined arms 0.1; none for the armored fist or the long guns', () => {
    expect(DOCTRINES.raiders.mix.scrambler).toBe(0.25);
    expect(DOCTRINES.entrenched.mix.scrambler).toBe(0.15);
    expect(DOCTRINES.combined.mix.scrambler).toBe(0.1);
    expect(DOCTRINES.armoredFist.mix.scrambler).toBeUndefined();
    expect(DOCTRINES.longGuns.mix.scrambler).toBeUndefined();
  });

  it('never drawn from a mix, whatever its weight; never in the waves’ mix', () => {
    const rng = new Rng(5);
    for (let i = 0; i < 300; i++) expect(drawUnit(rng, { scrambler: 10, infantry: 1 }, 99)).toBe('infantry');
    expect(cheapest({ scrambler: 10, heavyTank: 1 })).toBe(ENEMIES.heavyTank.threat);
    const w = createWorld({ ...OPTS, seed: 3, mix: battleForces(10, 'raiders', 'temperate', null).mix });
    expect(w.mix).not.toHaveProperty('scrambler');
    expect(w.mix.lightTank).toBe(DOCTRINES.raiders.mix.lightTank);
  });

  it("never in a run's opening battle nor the endless run's opening stretch; in a later one, by the doctrine's chance", () => {
    const run = newRun(1, 'class2');
    expect(battleWorldOptions(run, 324, 21, { doctrine: 'raiders' }).mix!.scrambler).toBeUndefined();
    run.battle = 1;
    expect(battleWorldOptions(run, 324, 21, { doctrine: 'raiders' }).mix!.scrambler).toBe(0.25);
    // The endless run: its opening stretch's posts buy none; past the first line, its waves' mix still carries none.
    let posts = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const w = createWorld(endlessWorldOptions(seed, 'class2', 324, 21));
      const first = w.encounter.posts.filter((p) => p.x < w.endless!.nextX);
      posts += first.length;
      expect(first.some((p) => p.scrambler), `seed ${seed}`).toBe(false);
      w.behemoth.x = w.endless!.nextX + 1;
      stepSupplyLine(w);
      expect(w.mix).not.toHaveProperty('scrambler');
    }
    expect(posts).toBeGreaterThan(40);
  }, 20_000);

  it('one a post at most, paid from it, never the whole of it; on its own stream, so a post that buys none plans as at chance 0', () => {
    const forces = battleForces(10, 'raiders', 'temperate', null);
    const plainMix = { ...forces.mix, scrambler: 0 };
    let bought = 0;
    let posts = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const plain = planDefenders(seed, { ...forces, mix: plainMix }, 0, 5000);
      const real = planDefenders(seed, forces, 0, 5000);
      const sure = planDefenders(seed, { ...forces, mix: { ...forces.mix, scrambler: 1 } }, 0, 5000);
      expect(plain.some((p) => p.scrambler)).toBe(false);
      for (const [i, q] of plain.entries()) {
        // At its real chance, a post that buys none is the post it was.
        if (!real[i]!.scrambler) expect(real[i]).toEqual(q);
        const p = sure[i]!;
        expect(p.x).toBe(q.x);
        posts++;
        if (!p.scrambler) {
          expect(p).toEqual(q);
          continue;
        }
        bought++;
        expect(p.units.length).toBeGreaterThan(0);
        expect(p.units[0]).toBe(q.units[0]);
        expect(cost(p.units) + DEF.threat).toBeLessThanOrEqual(cost(q.units) + cheapest(forces.mix) + DEF.threat);
      }
      expect(sure.length).toBe(plain.length);
    }
    expect(bought).toBeGreaterThan(posts / 2);
  }, 20_000);

  it('put down with its post when the post is met, off the hull’s line', () => {
    const w = world();
    w.encounter = createEncounter(1, { threat: 9, mix: { lightTank: 1, infantry: 1, scrambler: 1 }, postScale: 1, waveScale: 0 }, w.behemoth.x, w.exitX);
    const post = w.encounter.posts.find((p: DefenderPost) => p.scrambler)!;
    expect(post).toBeDefined();
    w.encounter.posts = [post];
    w.frame.left = post.x;
    stepEncounter(w, 1 / 60);
    const found = w.enemies.filter((e) => e.def.id === 'scrambler');
    expect(found).toHaveLength(1);
    expect(Math.abs(found[0]!.y - w.behemoth.y)).toBeCloseTo(SPOT.off, 0);
    expect(w.enemies.length).toBe(post.units.length + 1);
  });
});

describe('the lever', () => {
  it('devScrambler on every hull, frozen and not: one put down in view ahead, its lock started, held after the warning; each call adds one', () => {
    for (const hull of Object.keys(CHASSIS) as ChassisId[]) {
      for (const frozen of [true, false]) {
        const w = world(1, hull);
        w.dev.frozen = frozen;
        const line = devScrambler(w);
        expect(line, `${hull} ${frozen}`).toBe('Scrambler, taking its lock');
        expect(w.events.filter((e) => e.type === 'scramblerLocking')).toMatchObject([{ first: true }]);
        w.events.length = 0;
        const e = w.enemies.find((o) => o.def.id === 'scrambler')!;
        expect(Math.abs(Math.abs(e.y - w.behemoth.y) - SPOT.off)).toBeLessThan(1);
        const ev = run(w, WARN_STEPS);
        expect(types(ev), `${hull} ${frozen}`).toEqual(['scramblerSwitch']);
        expect(controlsSwitched(w)).toBe(true);
        devScrambler(w);
        const two = w.enemies.filter((o) => o.def.id === 'scrambler');
        expect(two).toHaveLength(2);
        expect(Math.hypot(two[0]!.x - two[1]!.x, two[0]!.y - two[1]!.y)).toBeGreaterThan(DEF.radius);
      }
    }
  }, 20_000);

  it("a put-down steps no other scrambler's lock: one taking its lock has what the battle's step gives it, and the new one holds after its warning's steps, not one early", () => {
    const w = world();
    const first = scrambler(w);
    run(w, 30);
    const before = first.ai.scrambler!.lock!;
    expect(before).toBeCloseTo(29 / 60, 9);
    expect(devScrambler(w)).toBe('Scrambler, taking its lock');
    expect(first.ai.scrambler!.lock).toBe(before);
    const added = w.enemies.find((e) => e.def.id === 'scrambler' && e !== first)!;
    expect(added.ai.scrambler).toEqual({ lock: 0, held: false });
    // Held where it was put, off the hull, as the first is.
    kept.set(added, { dx: added.x - w.behemoth.x, dy: added.y - w.behemoth.y });
    added.def = { ...added.def, maxSpeed: 0, accel: 0 };
    run(w, 1);
    expect(first.ai.scrambler!.lock).toBe(before + 1 / 60);
    expect(added.ai.scrambler!.lock).toBe(1 / 60);
    run(w, WARN_STEPS - 2);
    expect(added.ai.scrambler!.held).toBe(false);
    run(w, 1);
    expect(added.ai.scrambler!.held).toBe(true);
  });
});

describe('determinism', () => {
  /** A mobile raiders battle, the autopilot driving, for 60 s: its fingerprint, and when each lock began and each switch and return came. */
  function battle(seed: number, mix: Partial<Record<EnemyId, number>>) {
    const w = createWorld({ ...OPTS, seed, behemoth: newRun(seed, 'class2').behemoth, threat: 12, mix, recipe: { biome: 'temperate', approach: null } });
    const moments: string[] = [];
    const scramblers = new Set<number>();
    for (let i = 0; i < 60 * 60 && !w.behemoth.destroyed && w.extractedAt === null; i++) {
      stepWorld(w, demoCommand(w));
      for (const e of w.enemies) if (e.def.scrambler) scramblers.add(e.id);
      for (const ev of w.events) if (ev.type.startsWith('scrambler')) moments.push(`${w.tick} ${ev.type}`);
      w.events.length = 0;
    }
    const print = JSON.stringify([w.tick, w.stats.kills, w.behemoth.x, w.behemoth.y, w.enemies.map((e) => [e.def.id, e.alive, e.x, e.y, e.hp])]);
    return { print, moments, scramblers: scramblers.size };
  }

  it('the same seed and inputs twice give the same battle with scramblers in it; at chance 0, the battle with none in the mix', () => {
    const mix = battleForces(12, 'raiders', 'temperate', null).mix;
    const { scrambler: _, ...without } = mix;
    const a = battle(SEED, mix);
    expect(a.scramblers).toBeGreaterThan(0);
    expect(a.moments.some((m) => m.endsWith('scramblerSwitch'))).toBe(true);
    expect(battle(SEED, mix)).toEqual(a);
    const none = battle(SEED, without);
    expect(none.scramblers).toBe(0);
    expect(battle(SEED, { ...mix, scrambler: 0 }).print).toBe(none.print);
    expect(none.print).not.toBe(a.print);
  }, 60_000);
});

/** A raiders battle at threat 12 whose posts buy a scrambler that switches the controls in its first minute. */
const SEED = 1;
