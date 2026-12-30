import { describe, expect, it } from 'vitest';
import { DOCTRINE_IDS, DOCTRINES } from '../../src/content/doctrines';
import { ENEMIES, type EnemyId } from '../../src/content/enemies';
import { kindAdvice, RECOGNITION } from '../../src/content/recognition';
import { demoCommand } from '../../src/input/demoBot';
import { hullBox, IDLE_COMMAND } from '../../src/sim/behemoth';
import { battleWorldOptions } from '../../src/sim/battleSetup';
import { commandable, commanded, commandedBy, commanders, commandsKind, placeJeep, reloadPace, waveJeep } from '../../src/sim/command';
import { devJeep } from '../../src/sim/dev';
import { stun } from '../../src/sim/emp';
import { battleForces, createEncounter, planDefenders, stepEncounter } from '../../src/sim/encounter';
import { planStretch } from '../../src/sim/endless';
import { destroyEnemy, spawnEnemy } from '../../src/sim/enemies';
import type { Enemy } from '../../src/sim/entities';
import type { SimEvent } from '../../src/sim/events';
import { newRun } from '../../src/sim/run';
import { cheapest, drawUnit } from '../../src/sim/spawner';
import { Rng } from '../../src/sim/rng';
import { distanceToBox } from '../../src/sim/math';
import { SIM_DT } from '../../src/sim/loop';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { hush } from './hush';

const OPTS = { frameWidth: 324, fieldRows: 21 };
const DEF = ENEMIES.commandJeep;
const CMD = DEF.command!;
const PACE = 1 / (1 - CMD.cut);
const MOVE = DEF.behavior.kind === 'commander' ? DEF.behavior : null!;

/** A quiet field (no posts, no waves), levelled to open ground, with a Behemoth that can't break or shoot. */
function world(seed = 1): World {
  const w = createWorld({ ...OPTS, seed, behemoth: newRun(seed, 'class2').behemoth });
  w.encounter.off = true;
  const b = w.behemoth;
  b.invulnerable = true;
  hush(w);
  for (let c = 0; c < 200; c++) {
    for (let r = 0; r < w.terrain.rows; r++) {
      const t = w.terrain.tile(c, r);
      if (t) Object.assign(t, { mat: 'ground', state: 'intact', hp: 0 });
    }
  }
  return w;
}

function run(w: World, n: number, events: SimEvent[] = []): SimEvent[] {
  for (let i = 0; i < n; i++) {
    stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });
    events.push(...w.events);
    w.events.length = 0;
  }
  return events;
}

/** Held where it stands: its own copy of its def, unable to move. */
function pin(e: Enemy): Enemy {
  e.def = { ...e.def, maxSpeed: 0, accel: 0 };
  return e;
}

/** A jeep held at (x, y). */
const jeepAt = (w: World, x: number, y: number) => pin(spawnEnemy(w, 'commandJeep', x, y));

describe('the command jeep: the unit', () => {
  it('an unarmed, fast, light wheeled vehicle with facing armor, crushed as a light vehicle; first sight is a discovery; a field unit in Recognition', () => {
    expect(DEF.name).toBe('Command jeep');
    expect(DEF.weapon).toBeNull();
    expect(DEF.turrets).toBeUndefined();
    expect(DEF.targetClass).toBe('light');
    expect(DEF.facing).toBeDefined();
    expect(DEF.obstacle).toBe('light');
    expect(DEF.hp).toBeLessThan(ENEMIES.lightTank.hp);
    expect(DEF.maxSpeed).toBeGreaterThan(ENEMIES.lightTank.maxSpeed);
    expect(DEF.spawn).toBe('objective');
    expect(DEF.notFirst).toBe(true);
    expect(DEF.callout?.per).toBe('first');
    const [name, advice] = DEF.callout!.text.split('\n');
    expect(name).toBe('Command jeep');
    expect(advice!.length).toBeLessThanOrEqual(38);
    expect(kindAdvice('commandJeep')).toBe(advice);
    expect(RECOGNITION.find((g) => g.id === 'field')!.kinds).toContain('commandJeep');
    // About half the frame's length, a quarter off the reload.
    expect(CMD.radius).toBeGreaterThan(OPTS.frameWidth * 0.4);
    expect(CMD.radius).toBeLessThan(OPTS.frameWidth * 0.6);
    expect(CMD.cut).toBe(0.25);
  });

  it('one kill and its salvage when it dies, credited as any unit; its death is called', () => {
    const w = world();
    const b = w.behemoth;
    const j = jeepAt(w, b.x + 150, b.y + 60);
    destroyEnemy(w, j, 'shot');
    expect(w.stats.kills).toBe(1);
    expect(w.stats.salvage).toBe(Math.round(DEF.salvage * w.salvageScale));
    expect(w.events.filter((ev) => ev.type === 'enemyDestroyed' && ev.enemy === 'commandJeep')).toHaveLength(1);
    expect(w.events.filter((ev) => ev.type === 'commandLost' && ev.id === j.id)).toHaveLength(1);
  });

  it('commands the armed: guns, vehicles, troops, a rifleman of a regiment; not itself, an unarmed unit, a train’s vehicle, or a rider on an APC’s deck', () => {
    for (const id of ['gunEmplacement', 'artillery', 'laserTower', 'lightTank', 'apc', 'infantry', 'weaponsTeam', 'infantryRegiment', 'jumpTroops'] as EnemyId[]) expect(commandsKind(id), id).toBe(true);
    for (const id of ['commandJeep', 'mobileRadar', 'sappers', 'hauler', 'bombTruck', 'commandPost'] as EnemyId[]) expect(commandsKind(id), id).toBe(false);
    const w = world();
    const b = w.behemoth;
    const j = jeepAt(w, b.x + 150, b.y + 60);
    const car = spawnEnemy(w, 'trainGunCar', b.x + 150, b.y + 30);
    car.train = true;
    const rider = spawnEnemy(w, 'infantry', b.x + 160, b.y + 40);
    rider.ai.carrier = 1;
    spawnEnemy(w, 'infantryRegiment', b.x + 150, b.y);
    const men = w.enemies.filter((e) => e.def.regiment);
    expect(men).toHaveLength(16);
    const jeeps = commanders(w);
    expect(jeeps).toEqual([j]);
    for (const e of [j, car, rider]) expect(reloadPace(jeeps, e)).toBe(1);
    const inReach = men.filter((m) => Math.hypot(m.x - j.x, m.y - j.y) <= CMD.radius);
    expect(inReach.length).toBeGreaterThan(8);
    for (const m of men) expect(reloadPace(jeeps, m)).toBe(inReach.includes(m) ? PACE : 1);
  });

  it("the Monolith's guns are not commanded: its volley clock runs as it does without a jeep", () => {
    const w = createWorld({ ...OPTS, seed: 1, objective: { mode: 'pursuit', strength: 'normal', monolith: { battery: 1, bays: 0, rocket: 0 } } });
    w.encounter.off = true;
    w.behemoth.invulnerable = true;
    const m = w.monolith!;
    const j = jeepAt(w, m.x + 40, w.behemoth.y);
    j.x = Math.max(j.x, w.frame.left + 20);
    const before = m.volleyIn;
    stepWorld(w, IDLE_COMMAND);
    expect(m.volleyIn).toBeCloseTo(before - SIM_DT, 9);
  });
});

/**
 * A gun of `kind` close to the hull, held in place, with a jeep `inside` its radius or outside it (the
 * jeep always put down, the same draws), for `seconds`: each reload, the seconds from a shot to the
 * next aim beginning against the reload it rolled; and each warning, the steps of every aim from its
 * start to its shot, and what each lock and zone said.
 */
function fire(kind: EnemyId, inside: boolean, seconds = 30) {
  const w = world(3);
  const b = w.behemoth;
  const gun = pin(spawnEnemy(w, kind, b.x + 110, b.y - 60));
  gun.turret = Math.atan2(b.y - gun.y, b.x - gun.x);
  // Inside: 72 off; outside: 180 off, on screen and on the field either way.
  jeepAt(w, gun.x + 60, inside ? gun.y - 40 : gun.y + 170);
  const reloads: number[] = [];
  const aims: number[] = [];
  const said: string[] = [];
  const lanes: { time: number; steps: number }[] = [];
  let shot: { at: number; rolled: number } | null = null;
  let aiming = 0;
  for (let i = 0; i < seconds * 60; i++) {
    b.vx = b.vy = 0;
    const wasAiming = gun.windup > 0;
    stepWorld(w, { ...IDLE_COMMAND, aimX: b.x + 200, aimY: b.y });
    if (gun.windup > 0) {
      if (!wasAiming && shot) reloads.push((w.time - shot.at) / shot.rolled);
      aiming++;
    }
    for (const ev of w.events) {
      if (ev.type === 'lockOn') said.push(`lock ${ev.time}`);
      if (ev.type === 'barrage') said.push(`zone ${ev.radius} ${ev.flight}`);
      // A lane's warning is its aim and the rake's start (geometry, which moves with the hull): what counts is that it lasts as laid, no less than the aim.
      if (ev.type === 'laserLane') lanes.push({ time: ev.time, steps: 0 });
      // The first round after an aim (a volley's others come with no aim before them).
      if (((ev.type === 'fire' && ev.owner === 'enemy') || ev.type === 'barrage' || ev.type === 'laserBeam') && aiming > 0) {
        aims.push(aiming);
        aiming = 0;
        shot = { at: w.time, rolled: gun.cooldown };
      }
    }
    const lane = lanes[lanes.length - 1];
    if (lane && w.lanes.some((l) => l.id === gun.id && l.phase === 'aim')) lane.steps++;
    w.events.length = 0;
  }
  return { reloads, aims: [...new Set(aims)], said: [...new Set(said)], lanes };
}

describe('the command: a quarter off the reload, in reach and not outside it', () => {
  it('a gun inside its radius reloads in three quarters of the time it rolled; outside, in the whole', () => {
    for (const kind of ['gunEmplacement', 'heavyTank', 'weaponsTeam'] as EnemyId[]) {
      const near = fire(kind, true, 45);
      const far = fire(kind, false, 45);
      expect(near.reloads.length, kind).toBeGreaterThan(2);
      expect(far.reloads.length, kind).toBeGreaterThan(2);
      // Within a step or two of the share of what was rolled (the next aim waits for the turret to come on too).
      for (const r of near.reloads) expect(r, kind).toBeCloseTo(1 - CMD.cut, 1);
      for (const r of far.reloads) expect(r, kind).toBeCloseTo(1, 1);
      // So it fires more often.
      expect(near.reloads.length, kind).toBeGreaterThanOrEqual(far.reloads.length);
    }
  }, 20_000);

  it('no warning is shorter: an aim, a glint, a lock, a zone, the targeting laser last as long', () => {
    for (const kind of ['gunEmplacement', 'weaponsTeam', 'missileLauncher', 'artillery'] as EnemyId[]) {
      const near = fire(kind, true, 40);
      const far = fire(kind, false, 40);
      expect(near.aims.length, kind).toBeGreaterThan(0);
      expect(near.aims, kind).toEqual(far.aims);
      expect(near.said, kind).toEqual(far.said);
    }
    // The laser tower's targeting laser: up as long as it was laid for, never less than the aim, commanded or not; and laid more often commanded.
    const near = fire('laserTower', true, 90);
    const far = fire('laserTower', false, 90);
    expect(near.lanes.length).toBeGreaterThan(far.lanes.length);
    // (The last of each may be cut off by the end of the run.)
    for (const l of [...near.lanes.slice(0, -1), ...far.lanes.slice(0, -1)]) {
      expect(l.time).toBeGreaterThanOrEqual(ENEMIES.laserTower.aimTime);
      expect(Math.abs(l.steps - l.time * 60)).toBeLessThanOrEqual(1);
    }
  }, 30_000);

  it('two jeeps don’t stack: a unit in reach of both reloads as fast as with one', () => {
    const w = world();
    const b = w.behemoth;
    const gun = pin(spawnEnemy(w, 'gunEmplacement', b.x + 120, b.y - 60));
    jeepAt(w, gun.x + 40, gun.y);
    expect(reloadPace(commanders(w), gun)).toBe(PACE);
    jeepAt(w, gun.x + 20, gun.y - 30);
    expect(commanders(w)).toHaveLength(2);
    expect(reloadPace(commanders(w), gun)).toBe(PACE);
    gun.cooldown = 1;
    run(w, 1);
    expect(gun.cooldown).toBeCloseTo(1 - SIM_DT * PACE, 9);
  });

  it('the command ends the step the jeep dies, and while it is stunned or off screen', () => {
    const w = world();
    const b = w.behemoth;
    const gun = pin(spawnEnemy(w, 'gunEmplacement', b.x + 120, b.y - 60));
    const j = jeepAt(w, gun.x + 40, gun.y);
    expect(commanded(w, gun)).toBe(true);
    gun.cooldown = 5;
    run(w, 1);
    expect(gun.cooldown).toBeCloseTo(5 - SIM_DT * PACE, 9);
    stun(j, 1);
    expect(commanded(w, gun)).toBe(false);
    delete j.stunned;
    j.x = w.frame.left + w.frame.config.width + 40;
    expect(commanded(w, gun)).toBe(false);
    j.x = gun.x + 40;
    expect(commanded(w, gun)).toBe(true);
    destroyEnemy(w, j, 'shot');
    expect(commanded(w, gun)).toBe(false);
    expect(w.events.filter((e) => e.type === 'commandLost')).toHaveLength(1);
    const c = gun.cooldown;
    run(w, 1);
    expect(gun.cooldown).toBeCloseTo(c - SIM_DT, 9);
  });

  it('the cut at 0 is no command: the pace is 1 exactly', () => {
    const w = world();
    const b = w.behemoth;
    const gun = pin(spawnEnemy(w, 'gunEmplacement', b.x + 120, b.y - 60));
    const j = jeepAt(w, gun.x + 40, gun.y);
    j.def = { ...j.def, command: { ...CMD, cut: 0 } };
    expect(reloadPace(commanders(w), gun)).toBe(1);
  });
});

describe('how it moves', () => {
  it('keeps behind its units, farther from the hull than their middle, with them in its reach; it never rams (8 seeds)', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const w = world(seed);
      const b = w.behemoth;
      expect(devJeep(w, 'guns')).toMatch(/commanding 3$/);
      const j = w.enemies.find((e) => e.def.command)!;
      const units = w.enemies.filter((e) => e !== j && commandable(e)).map(pin);
      // The hull held back, so the units stay ahead of it.
      const ev: SimEvent[] = [];
      let closest = Infinity;
      for (let i = 0; i < 4 * 60; i++) {
        b.vx = b.vy = 0;
        run(w, 1, ev);
        closest = Math.min(closest, distanceToBox(hullBox(b), j.x, j.y));
      }
      expect(j.alive, `seed ${seed}`).toBe(true);
      expect(closest, `seed ${seed}`).toBeGreaterThan(MOVE.run);
      const mx = units.reduce((t, u) => t + u.x, 0) / units.length;
      const my = units.reduce((t, u) => t + u.y, 0) / units.length;
      expect(Math.hypot(j.x - b.x, j.y - b.y), `seed ${seed}`).toBeGreaterThan(Math.hypot(mx - b.x, my - b.y));
      expect(units.filter((u) => commandedBy(commanders(w), u) === j).length, `seed ${seed}`).toBeGreaterThanOrEqual(2);
      expect(ev.some((e) => e.type === 'enemyDestroyed'), `seed ${seed}`).toBe(false);
    }
  }, 20_000);

  it('runs when the hull closes, away and ahead, and is never run down by a hull driving at it (8 seeds)', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const w = world(seed);
      const b = w.behemoth;
      const j = spawnEnemy(w, 'commandJeep', b.x + MOVE.run - 20, b.y);
      run(w, 1);
      expect(j.ai.fleeing, `seed ${seed}`).toBe(true);
      const ev: SimEvent[] = [];
      let closest = Infinity;
      for (let i = 0; i < 8 * 60; i++) {
        run(w, 1, ev);
        closest = Math.min(closest, distanceToBox(hullBox(b), j.x, j.y));
      }
      expect(j.alive, `seed ${seed}`).toBe(true);
      expect(closest, `seed ${seed}`).toBeGreaterThan(j.def.radius);
      expect(ev.some((e) => e.type === 'enemyDestroyed'), `seed ${seed}`).toBe(false);
      expect(Math.hypot(j.x - b.x, j.y - b.y), `seed ${seed}`).toBeGreaterThan(MOVE.run);
    }
  }, 20_000);

  it('devJeep: behind guns, behind a regiment, or alone, in view; each call adds one', () => {
    const w = world();
    expect(devJeep(w, 'guns')).toBe('Command jeep behind 3 units, commanding 3');
    expect(devJeep(w, 'regiment')).toMatch(/^Command jeep behind 16 units, commanding \d+$/);
    expect(devJeep(w, 'alone')).toBe('Command jeep alone');
    const jeeps = w.enemies.filter((e) => e.def.command);
    expect(jeeps).toHaveLength(3);
    for (const j of jeeps) expect(commanders(w)).toContain(j);
  });
});

describe('buying', () => {
  const COMBINED = battleForces(10, 'combined', 'temperate', null);
  const cost = (units: readonly EnemyId[]) => units.reduce((t, id) => t + ENEMIES[id].threat, 0);

  it('every doctrine, mostly combined arms and the armored fist; never drawn from a mix', () => {
    for (const id of DOCTRINE_IDS) expect(DOCTRINES[id].mix.commandJeep, id).toBeGreaterThan(0);
    for (const id of ['entrenched', 'raiders', 'longGuns'] as const) {
      expect(DOCTRINES.combined.mix.commandJeep!).toBeGreaterThan(DOCTRINES[id].mix.commandJeep!);
      expect(DOCTRINES.armoredFist.mix.commandJeep!).toBeGreaterThan(DOCTRINES[id].mix.commandJeep!);
    }
    const rng = new Rng(5);
    for (let i = 0; i < 500; i++) expect(drawUnit(rng, { commandJeep: 10, infantry: 1 }, 99)).toBe('infantry');
    expect(cheapest({ commandJeep: 10, heavyTank: 1 })).toBe(ENEMIES.heavyTank.threat);
  });

  it('one to a post at most, only with a unit for it to command, paid from the post; a post that buys none is as it was (200 seeds)', () => {
    // The mix as it was when this was written, without the Hedgehog, the Scorcher, and the scrambler: with a Hedgehog (threat 3) in it, a
    // plain post's radar can give up a unit dearer than itself to fit, leaving more unspent than the bound below allows for; a scrambler is another purchase beside the post.
    const { hedgehog: _h, scorcher: _s, scrambler: _c, ...mix } = COMBINED.mix;
    const plainMix = { ...mix, commandJeep: 0 };
    let bought = 0;
    let posts = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const plain = planDefenders(seed, { ...COMBINED, mix: plainMix }, 0, 5000);
      const sure = planDefenders(seed, { ...COMBINED, mix: { ...mix, commandJeep: 1 } }, 0, 5000);
      expect(plain.some((p) => p.jeep)).toBe(false);
      expect(sure.map((p) => p.x)).toEqual(plain.map((p) => p.x));
      sure.forEach((p, i) => {
        const q = plain[i]!;
        posts++;
        if (!q.units.some(commandsKind)) expect(p).toEqual(q);
        if (!p.jeep) return expect(p).toEqual(q);
        bought++;
        expect(p.units.some(commandsKind)).toBe(true);
        // Paid from the post: it brings no more than it would have, the jeep counted.
        expect(cost(p.units) + DEF.threat).toBeLessThanOrEqual(cost(q.units) + cheapest(COMBINED.mix) + (q.guards ?? 0) * ENEMIES.gunTruck.threat + (q.radar ? ENEMIES.mobileRadar.threat : 0));
      });
    }
    expect(bought).toBeGreaterThan(posts / 3);
  });

  it('put down behind the units of its post when the post is met', () => {
    const w = world();
    w.encounter = createEncounter(1, { threat: 9, mix: { heavyTank: 1, infantry: 1, commandJeep: 1 }, postScale: 1, waveScale: 0 }, w.behemoth.x, w.exitX);
    const post = w.encounter.posts.find((p) => p.jeep)!;
    w.encounter.posts = [post];
    w.frame.left = post.x;
    stepEncounter(w, 1 / 60);
    const jeeps = w.enemies.filter((e) => e.def.command);
    expect(jeeps).toHaveLength(1);
    const units = w.enemies.filter((e) => commandable(e));
    const mx = units.reduce((t, u) => t + u.x, 0) / units.length;
    expect(jeeps[0]!.x).toBeGreaterThan(mx);
  });

  it("a wave's first unit it would command rolls once for one, at half a post's odds, paid from the queue; one a wave", () => {
    let bought = 0;
    for (let i = 0; i < 200; i++) {
      const w = world(100 + i);
      w.mix = { lightTank: 1, commandJeep: 1 };
      w.encounter.alert.wave = 1;
      const tank = spawnEnemy(w, 'lightTank', w.behemoth.x + 200, w.behemoth.y - 80);
      const j = waveJeep(w, tank, 99);
      // Once a wave, bought or not.
      expect(waveJeep(w, spawnEnemy(w, 'lightTank', w.behemoth.x + 200, w.behemoth.y + 80), 99)).toBeNull();
      if (j) bought++;
    }
    expect(bought / 200).toBeGreaterThan(CMD.wave - 0.1);
    expect(bought / 200).toBeLessThan(CMD.wave + 0.1);
    // Odds 0, a unit it wouldn't command, too little room: none, and the wave's roll is still to come.
    const w = world();
    w.mix = { lightTank: 1 };
    expect(waveJeep(w, spawnEnemy(w, 'lightTank', w.behemoth.x + 200, w.behemoth.y), 99)).toBeNull();
    w.mix = { lightTank: 1, sappers: 1, commandJeep: 1e9 };
    expect(waveJeep(w, spawnEnemy(w, 'sappers', w.behemoth.x + 200, w.behemoth.y), 99)).toBeNull();
    expect(waveJeep(w, spawnEnemy(w, 'lightTank', w.behemoth.x + 200, w.behemoth.y), DEF.threat - 0.01)).toBeNull();
    expect(w.encounter.alert.jeep).toBeUndefined();
    // Paid: the wave brings that much less.
    const paid = (odds: number) => {
      const v = world(2);
      v.encounter.off = false;
      v.encounter.posts = [];
      v.mix = { lightTank: 1, commandJeep: odds };
      Object.assign(v.encounter.alert, { wave: 1, next: 1e9, queue: 6, trickle: 0 });
      stepEncounter(v, 1 / 60);
      return { queue: v.encounter.alert.queue, jeeps: v.enemies.filter((e) => e.def.command).length };
    };
    expect(paid(0)).toEqual({ queue: 6 - ENEMIES.lightTank.threat, jeeps: 0 });
    expect(paid(1 / CMD.wave)).toEqual({ queue: 6 - ENEMIES.lightTank.threat - DEF.threat, jeeps: 1 });
  }, 10_000);

  it("never in a run's opening battle nor the endless run's opening stretch; in a later one, by the doctrine's odds", () => {
    const r = newRun(1, 'class2');
    expect(battleWorldOptions(r, 324, 21, { doctrine: 'combined' }).mix!.commandJeep).toBeUndefined();
    r.battle = 1;
    expect(battleWorldOptions(r, 324, 21, { doctrine: 'combined' }).mix!.commandJeep).toBeGreaterThan(0);
    let opening = 0;
    let later = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const w = world(seed);
      const jeeps = (line: number) => {
        w.encounter.posts = [];
        planStretch(w, line, 1000);
        return w.encounter.posts.filter((p) => p.jeep).length;
      };
      opening += jeeps(0);
      later += jeeps(4);
    }
    expect(opening).toBe(0);
    expect(later).toBeGreaterThan(0);
  });

  it('placeJeep: behind the units, away from the hull', () => {
    const w = world();
    const b = w.behemoth;
    const j = placeJeep(w, [{ x: b.x + 150, y: b.y + 40 }]);
    expect(Math.hypot(j.x - b.x, j.y - b.y)).toBeGreaterThan(Math.hypot(150, 40));
  });
});

describe('determinism', () => {
  /** A combined arms battle, the autopilot driving, for 60 s: what it fields of jeeps, and a print of how it went. */
  function battle(seed: number, mix: Partial<Record<EnemyId, number>>): { print: string; jeeps: number } {
    const w = createWorld({ ...OPTS, seed, behemoth: newRun(seed, 'class2').behemoth, threat: 10, mix, postScale: 1, waveScale: 1, recipe: { biome: 'temperate', approach: null } });
    const jeeps = new Set<number>();
    for (let i = 0; i < 60 * 60 && !w.behemoth.destroyed && w.extractedAt === null; i++) {
      stepWorld(w, demoCommand(w));
      for (const e of w.enemies) if (e.def.command) jeeps.add(e.id);
      w.events.length = 0;
    }
    const print = JSON.stringify([w.tick, w.stats.kills, w.rng.state, w.behemoth.x, w.behemoth.y, w.enemies.map((e) => [e.def.id, e.alive, e.x, e.y, e.hp])]);
    return { print, jeeps: jeeps.size };
  }

  it('a battle that buys no jeep plays step for step as one with its weight at 0, posts and waves (8 seeds)', () => {
    const mix = battleForces(10, 'combined', 'temperate', null).mix;
    let without = 0;
    let fielded = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const a = battle(seed, mix);
      const zero = battle(seed, { ...mix, commandJeep: 0 });
      expect(zero.jeeps).toBe(0);
      if (a.jeeps > 0) {
        fielded++;
        continue;
      }
      without++;
      expect(a.print, `seed ${seed}`).toBe(zero.print);
    }
    expect(without).toBeGreaterThan(0);
    expect(without + fielded).toBe(8);
  }, 120_000);
});

