import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SkirmishLineDef } from '../../src/content/behaviors';
import { DOCTRINE_IDS, DOCTRINES } from '../../src/content/doctrines';
import { ENEMIES, type EnemyId } from '../../src/content/enemies';
import { kindAdvice, kindName, RECOGNITION } from '../../src/content/recognition';
import type { ModuleId } from '../../src/content/trailer';
import { GUARD } from '../../src/content/tuning';
import { WEAPONS } from '../../src/content/weapons';
import { battleWorldOptions } from '../../src/sim/battleSetup';
import { damageComponent, hullBox, hullWidth, IDLE_COMMAND } from '../../src/sim/behemoth';
import { detonate } from '../../src/sim/detonation';
import { devRegiment, setInvulnerable } from '../../src/sim/dev';
import { battleForces, planDefenders } from '../../src/sim/encounter';
import { destroyEnemy, gunTarget, spawnEnemy } from '../../src/sim/enemies';
import type { Drone, Enemy } from '../../src/sim/entities';
import type { SimEvent } from '../../src/sim/events';
import { fireBurst } from '../../src/sim/fire';
import { distanceToBox } from '../../src/sim/math';
import { damageEnemy, stepProjectiles } from '../../src/sim/projectiles';
import { Rng } from '../../src/sim/rng';
import { newRun } from '../../src/sim/run';
import { drawUnit, liveThreat, unitThreat } from '../../src/sim/spawner';
import { blast } from '../../src/sim/trailer';
import { spawnProjectile } from '../../src/sim/weapons';
import { createWorld, stepWorld, type World } from '../../src/sim/world';

/** The infantry regiment (SPEC §7.12): sixteen soft riflemen bought as one, one kill at the last of them. */

const OPTS = { seed: 1, frameWidth: 324, fieldRows: 21 };
const DEF = ENEMIES.infantryRegiment;
const R = DEF.regiment!;
const LINE = DEF.behavior as SkirmishLineDef;
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];

/** A hull on open ground with nothing else on it, its autos off, no extraction line; unhurt unless `hurt`; towing a trailer with `bays` if any. */
function world(seed = 1, hurt = false, bays: ModuleId[] = []): World {
  const w = createWorld({ ...OPTS, seed, behemoth: (bays.length > 0 ? newRun(seed, 'class2', ['trailer'], {}, bays) : newRun(seed, 'class2')).behemoth });
  w.encounter.off = true;
  w.exitX = Infinity;
  w.enemies.length = 0;
  w.behemoth.autoEnabled.fill(false);
  if (!hurt) setInvulnerable(w, true);
  w.terrain.ensure(0, 600 * w.terrain.tileSize);
  for (let c = 0; c < 600; c++) {
    for (let r = 0; r < w.terrain.rows; r++) {
      const t = w.terrain.tile(c, r);
      if (t) Object.assign(t, { mat: 'ground', state: 'intact', hp: 0 });
    }
  }
  return w;
}

function steps(w: World, n: number, log: SimEvent[] = []): SimEvent[] {
  for (let i = 0; i < n; i++) {
    stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });
    log.push(...w.events);
    w.events.length = 0;
  }
  return log;
}

const of = <T extends SimEvent['type']>(log: SimEvent[], type: T) => log.filter((ev): ev is Extract<SimEvent, { type: T }> => ev.type === type);

/** A regiment bought at (x, y) as it arrives, packed: its riflemen, the first first. */
function packed(w: World, x: number, y: number): Enemy[] {
  const first = spawnEnemy(w, 'infantryRegiment', x, y);
  return w.enemies.filter((e) => e.ai.regiment === first.ai.regiment);
}

/** A regiment bought at (x, y), already fanned out: each rifleman put at his place in its line, holding there. */
function regiment(w: World, x: number, y: number): Enemy[] {
  const men = packed(w, x, y);
  for (const e of men) {
    e.x = e.ai.fan!.x;
    e.y = e.ai.fan!.y;
    delete e.ai.fan;
    e.ai.rushing = false;
  }
  return men;
}

/** Every tile the living riflemen stand in. */
const tilesOf = (w: World, men: readonly Enemy[]) => new Set(men.filter((e) => e.alive).map((e) => `${Math.floor(e.x / w.terrain.tileSize)},${Math.floor(e.y / w.terrain.tileSize)}`));

/** Living riflemen's nearest pair, apart. */
function closest(w: World): number {
  const men = w.enemies.filter((e) => e.alive && e.def.regiment);
  let min = Infinity;
  for (let i = 0; i < men.length; i++) for (let j = i + 1; j < men.length; j++) min = Math.min(min, Math.hypot(men[i]!.x - men[j]!.x, men[i]!.y - men[j]!.y));
  return min;
}

/** Every rifleman but `keep` put far ahead out of everyone's way, spaced along a line, so a test has the few it wants. */
function park(w: World, men: Enemy[], keep: number): Enemy[] {
  men.slice(keep).forEach((e, i) => {
    e.x = w.behemoth.x + 2000 + i * 30;
    e.y = 40;
  });
  return men.slice(0, keep);
}

describe('the infantry regiment: the unit', () => {
  it('sixteen riflemen on foot, soft, a squad’s reach or a little more; very little a round; very minimal pay', () => {
    expect(DEF.name).toBe('Infantry regiment');
    expect(R.size).toBe(16);
    expect(DEF.mobility).toBe('foot');
    expect(DEF.targetClass).toBe('infantry');
    expect(DEF.facing).toBeUndefined();
    expect(DEF.radius).toBeLessThan(ENEMIES.infantry.radius);
    expect(DEF.fireRange).toBeGreaterThanOrEqual(ENEMIES.infantry.fireRange);
    expect(DEF.fireRange).toBeLessThanOrEqual(ENEMIES.infantry.fireRange * 1.25);
    expect(DEF.weapon).toBe('rifle');
    const rifle = WEAPONS.rifle.projectile;
    expect(rifle.kind).toBe('bullet');
    if (rifle.kind === 'bullet') {
      expect(rifle.damage).toBeLessThan(1);
      expect(rifle.range).toBeGreaterThan(DEF.fireRange);
    }
    expect(DEF.salvage).toBeLessThanOrEqual(ENEMIES.infantry.salvage);
    expect(DEF.notFirst).toBeUndefined();
    expect(DEF.rare).toBeUndefined();
    expect(DEF.ownStream).toBe(true);
    expect(DEF.callout?.per).toBe('first');
  });

  it('Recognition places it among the field units, with its banner line', () => {
    expect(RECOGNITION.find((g) => g.id === 'field')!.kinds).toContain('infantryRegiment');
    expect(kindName('infantryRegiment')).toBe('Infantry regiment');
    expect(kindAdvice('infantryRegiment')).toBe(DEF.callout!.text.split('\n')[1]);
  });
});

describe('one bought is sixteen', () => {
  it('they arrive packed in one tile, and fan out together into a spaced line within the fan-out; spaced from then on (8 seeds)', () => {
    for (const seed of SEEDS) {
      const w = world(seed);
      const b = w.behemoth;
      // Far enough ahead that the hull doesn't reach the line before they are in it.
      const men = packed(w, b.x + 400, b.y + 20);
      expect(men).toHaveLength(R.size);
      expect(tilesOf(w, men).size).toBe(1);
      expect(closest(w)).toBeLessThan(R.gap);
      const until = men[0]!.ai.fan!.until;
      expect(men.every((e) => e.ai.fan!.until === until && e.ai.rushing)).toBe(true);
      // As long as the end men need at a walk, and no less than the regiment's `fan`.
      const far = Math.max(...men.map((e) => Math.hypot(e.ai.fan!.x - e.x, e.ai.fan!.y - e.y)));
      expect(until - w.time).toBeCloseTo(Math.max(R.fan, far / DEF.maxSpeed), 6);
      expect(until - w.time).toBeLessThan(8);
      const log: SimEvent[] = [];
      while (w.time < until + 0.25) steps(w, 1, log);
      expect(men.every((e) => e.ai.fan === undefined)).toBe(true);
      expect(closest(w)).toBeGreaterThanOrEqual(R.gap - 1e-9);
      const ys = men.map((e) => e.y);
      expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(R.spacing * (R.size - 3));
      for (let i = 0; i < 60 * 8; i++) {
        steps(w, 1);
        expect(closest(w), `${seed} ${i}`).toBeGreaterThanOrEqual(R.gap - 1e-9);
      }
    }
  }, 30000);

  it('they open fire as they fan out, not once they are in the line (user, Dec 20, 2026; 8 seeds)', () => {
    for (const seed of SEEDS) {
      const w = world(seed);
      const b = w.behemoth;
      // Packed in reach of the hull: they fire while still fanning out.
      const men = packed(w, b.x + 110, b.y + 60);
      const until = men[0]!.ai.fan!.until;
      const log: SimEvent[] = [];
      while (w.time < until - 0.5) steps(w, 1, log);
      expect(of(log, 'fire').filter((ev) => ev.weapon === 'rifle').length, `${seed}`).toBeGreaterThan(0);
    }
  }, 30000);

  it('sixteen separate bodies in a line across the field, spaced, sharing one regiment; at its price once on the alert clock', () => {
    for (const seed of SEEDS) {
      const w = world(seed);
      const men = regiment(w, w.behemoth.x + 200, w.behemoth.y);
      expect(men).toHaveLength(R.size);
      expect(new Set(men.map((e) => e.id)).size).toBe(R.size);
      expect(men.every((e) => e.alive && e.def.id === 'infantryRegiment')).toBe(true);
      expect(men[0]!.ai.regiment).toEqual({ id: men[0]!.id, left: R.size });
      expect(closest(w)).toBeGreaterThanOrEqual(R.gap);
      const ys = men.map((e) => e.y);
      expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(R.spacing * (R.size - 2));
      expect(liveThreat(w)).toBeCloseTo(DEF.threat, 10);
      for (const e of men) expect(unitThreat(e)).toBeCloseTo(DEF.threat / R.size, 10);
      destroyEnemy(w, men[0]!, 'shot');
      expect(liveThreat(w)).toBeCloseTo((DEF.threat * (R.size - 1)) / R.size, 10);
    }
  });

  it('an alert wave pays its price once for the whole line, never for part of it', () => {
    const w = createWorld({ ...OPTS, seed: 3, mix: { infantryRegiment: 1 }, threat: 30 });
    w.enemies.length = 0;
    w.encounter.posts.length = 0;
    // A queue short of its price buys none; its price buys one, all sixteen.
    Object.assign(w.encounter.alert, { next: 1e9, queue: DEF.threat - 0.01, trickle: 0 });
    steps(w, 2);
    expect(w.enemies.filter((e) => e.alive)).toHaveLength(0);
    Object.assign(w.encounter.alert, { queue: DEF.threat, trickle: 0 });
    steps(w, 2);
    expect(w.encounter.alert.queue).toBe(0);
    expect(w.enemies.filter((e) => e.alive && e.def.regiment)).toHaveLength(R.size);
  });

  it('a draw on its own stream at its weight’s share; any other draw is what the mix gives without it, and the rare units’ stream is untouched', () => {
    const mix = { ...DOCTRINES.entrenched.mix };
    const { infantryRegiment: _, ...none } = mix;
    const main = [new Rng(7), new Rng(7)];
    const rare = [new Rng(9), new Rng(9)];
    const own = new Rng(13);
    let regiments = 0;
    const n = 4000;
    for (let i = 0; i < n; i++) {
      const id = drawUnit(main[0]!, mix, 9, rare[0], own);
      if (id === 'infantryRegiment') regiments++;
      else expect(id).toBe(drawUnit(main[1]!, none, 9, rare[1]));
    }
    const drawable = (Object.keys(mix) as EnemyId[]).filter((id) => ENEMIES[id].spawn !== 'objective');
    const total = drawable.reduce((t, id) => t + (mix[id] ?? 0), 0);
    expect(regiments / n).toBeCloseTo(mix.infantryRegiment! / total, 2);
    expect(rare[0]!.state).toBe(rare[1]!.state);
    // Too dear for the room: nothing rolled for it. With no stream of its own (a refill), never drawn.
    const before = own.state;
    drawUnit(main[0]!, mix, DEF.threat - 0.5, rare[0], own);
    expect(own.state).toBe(before);
    const rng = new Rng(5);
    for (let i = 0; i < 500; i++) expect(drawUnit(rng, { infantryRegiment: 10, infantry: 1 }, 99)).toBe('infantry');
  });

  it('by the doctrines that field infantry as a main arm; never the armored fist or the raiders', () => {
    for (const id of DOCTRINE_IDS) if ((DOCTRINES[id].mix.infantryRegiment ?? 0) > 0) expect(DOCTRINES[id].mix.infantry ?? 0).toBeGreaterThanOrEqual(1.5);
    for (const id of ['entrenched', 'combined', 'longGuns'] as const) expect(DOCTRINES[id].mix.infantryRegiment).toBeGreaterThan(0);
    expect(DOCTRINES.armoredFist.mix.infantryRegiment).toBeUndefined();
    expect(DOCTRINES.raiders.mix.infantryRegiment).toBeUndefined();
  });

  it('a run’s opening battle can field one: some seeds’ opening plans buy one', () => {
    let bought = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const run = newRun(seed);
      const opts = battleWorldOptions(run, 324, 21, { doctrine: 'entrenched' });
      expect(opts.mix?.infantryRegiment).toBe(DOCTRINES.entrenched.mix.infantryRegiment);
      const posts = planDefenders(opts.seed, { threat: opts.threat!, mix: opts.mix!, postScale: 1, waveScale: 1 }, 0, 5000);
      if (posts.some((p) => p.units.includes('infantryRegiment'))) bought++;
    }
    expect(bought).toBeGreaterThan(0);
  });
});

describe('a battle that buys none is as it was', () => {
  it('posts: a plan with no regiment in it is the plan with its weight at zero, with nothing bought beside a post to give one up for (300 seeds, three doctrines)', () => {
    // A regiment a post draws and then gives up for a tower, an APC, a guard, or a radar beside it
    // (as it gives up any last-drawn unit) leaves the post's main stream where its own draw did: those off here.
    const chance = GUARD.battery.chance;
    GUARD.battery.chance = 0;
    try {
      let some = 0;
      for (const doctrine of ['entrenched', 'combined', 'longGuns'] as const) {
        const forces = battleForces(12, doctrine, 'temperate', null);
        const mix = { ...forces.mix, laserTower: 0, apc: 0, mobileRadar: 0 };
        for (let seed = 1; seed <= 100; seed++) {
          const zero = planDefenders(seed, { ...forces, mix: { ...mix, infantryRegiment: 0 } }, 0, 5000);
          const plan = planDefenders(seed, { ...forces, mix }, 0, 5000);
          if (plan.some((p) => p.units.includes('infantryRegiment'))) some++;
          else expect(plan, `${doctrine} ${seed}`).toEqual(zero);
        }
      }
      expect(some).toBeGreaterThan(0);
    } finally {
      GUARD.battery.chance = chance;
    }
  });

  it('waves and posts in play: a battle that fields none plays step for step as with its weight at zero (16 seeds)', () => {
    const battle = (seed: number, zero: boolean) => {
      const mix = { ...DOCTRINES.entrenched.mix, ...(zero ? { infantryRegiment: 0 } : {}) };
      const w = createWorld({ ...OPTS, seed, threat: 12, mix });
      const posts = JSON.stringify(w.encounter.posts);
      let fielded = posts.includes('infantryRegiment');
      for (let i = 0; i < 60 * 50; i++) {
        stepWorld(w, { ...IDLE_COMMAND, fireMain: true, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });
        w.events.length = 0;
        fielded ||= w.enemies.some((e) => e.def.regiment);
      }
      return { fielded, posts, key: JSON.stringify({ r: w.rng.state, x: w.behemoth.x, k: w.stats, e: w.enemies.map((e) => [e.def.id, e.x, e.y, e.hp]) }) };
    };
    let same = 0;
    for (let seed = 1; seed <= 16; seed++) {
      const a = battle(seed, false);
      const b = battle(seed, true);
      // Fielded one, or drew one a post then gave up for something beside it (the test above).
      if (a.fielded || a.posts !== b.posts) continue;
      expect(a.key, `${seed}`).toBe(b.key);
      same++;
    }
    expect(same).toBeGreaterThanOrEqual(4);
  }, 60000);

  it('the last stand’s waves: with none bought they are what they were with its weight at zero (16 seeds)', () => {
    const stand = (seed: number, zero: boolean) => {
      const mix = { ...DOCTRINES.entrenched.mix, ...(zero ? { infantryRegiment: 0 } : {}) };
      const w = createWorld({ ...OPTS, seed, threat: 12, mix });
      w.encounter.off = true;
      for (let i = 0; i < 60; i++) stepWorld(w, IDLE_COMMAND);
      damageComponent(w.behemoth, 'treads', 1e6, w.events);
      let fielded = false;
      for (let i = 0; i < 60 * 30; i++) {
        stepWorld(w, IDLE_COMMAND);
        w.events.length = 0;
        fielded ||= w.enemies.some((e) => e.def.regiment);
      }
      return { fielded, key: JSON.stringify({ r: w.rng.state, e: w.enemies.map((e) => [e.def.id, e.x, e.y, e.hp]) }) };
    };
    let same = 0;
    for (let seed = 1; seed <= 16; seed++) {
      const a = stand(seed, false);
      if (a.fielded) continue;
      expect(a.key, `${seed}`).toBe(stand(seed, true).key);
      same++;
    }
    expect(same).toBeGreaterThanOrEqual(4);
  }, 60000);
});

describe('any hit kills one', () => {
  it('an AP bullet, a heavy shell’s direct hit, a drone’s round, fire, the trailer’s blast, a ram: each kills the one it reaches, in cover or not', () => {
    const w = world();
    const b = w.behemoth;
    const men = park(w, regiment(w, b.x + 150, b.y), 6);
    men.forEach((e, i) => {
      e.x = b.x + 150 + i * 40;
      e.y = b.y + 90;
    });
    const [ap, shell, drone, fire, trailer, tiny] = men as [Enemy, Enemy, Enemy, Enemy, Enemy, Enemy];
    w.dev.frozen = true;
    // An AP bullet, fired straight at him from close by (×0.1 against heavy armor, 2 a round: one is enough).
    spawnProjectile(w, 'player', WEAPONS.apGuns, ap.x - 20, ap.y, 0);
    // A heavy cannon's armor-piercing shot (no blast: the direct hit alone).
    spawnProjectile(w, 'player', { ...WEAPONS.heavyCannon, projectile: WEAPONS.heavyCannon.shells!.ap! }, shell.x - 30, shell.y, 0);
    // A hunter drone's round.
    spawnProjectile(w, 'player', WEAPONS.hunterGun, drone.x - 20, drone.y, 0);
    for (let i = 0; i < 30; i++) stepProjectiles(w, 1 / 60);
    expect([ap.alive, shell.alive, drone.alive]).toEqual([false, false, false]);
    // A lick of fire.
    fireBurst(w, fire.x, fire.y, 4, { dps: 0.5, duration: 3 });
    for (let i = 0; i < 60; i++) steps(w, 1);
    expect(fire.alive).toBe(false);
    // The trailer going up (the smallest of them, a blast of 30), its edge reaching him at half.
    blast(w, trailer.x + 14, trailer.y, 14, 30, 'trailer');
    expect(trailer.alive).toBe(false);
    // The smallest hit there is.
    damageEnemy(w, tiny, WEAPONS.apGuns.projectile as never, 1e-6, 'splash');
    expect(tiny.alive).toBe(false);
  });

  it('the treads crush one in their way that can’t get out of it', () => {
    const w = world();
    const b = w.behemoth;
    const [man] = park(w, regiment(w, b.x + 150, b.y), 1);
    const box = hullBox(b);
    man!.x = b.x + box.hl - 1;
    man!.y = b.y;
    const log = steps(w, 1);
    expect(man!.alive).toBe(false);
    expect(of(log, 'riflemanDown')[0]?.cause).toBe('crushed');
  });

  it('packed, a burst takes the lot; spread, a few (8 seeds)', () => {
    const he = WEAPONS.heavyCannon.projectile;
    const burst = (w: World, at: { x: number; y: number }) => {
      w.dev.frozen = true;
      spawnProjectile(w, 'player', WEAPONS.heavyCannon, at.x - 100, at.y, 0, { fuse: 100 });
      for (let i = 0; i < 40; i++) stepProjectiles(w, 1 / 60);
    };
    expect(he.kind).toBe('shell');
    for (const seed of SEEDS) {
      const w = world(seed);
      const b = w.behemoth;
      const men = packed(w, b.x + 200, b.y + 60);
      const mid = { x: men.reduce((t, e) => t + e.x, 0) / men.length, y: men.reduce((t, e) => t + e.y, 0) / men.length };
      burst(w, mid);
      expect(men.filter((e) => !e.alive).length).toBeGreaterThanOrEqual(14);
      // In its line (two ranks, 12 apart across and 8 between the ranks, since Dec 20): on a man, him and
      // at most his two neighbors; between two, both and at most one more either side.
      const v = world(seed);
      const line = regiment(v, v.behemoth.x + 200, v.behemoth.y + 60);
      burst(v, { x: line[8]!.x, y: line[8]!.y });
      const hit = line.filter((e) => !e.alive);
      expect(hit).toContain(line[8]);
      expect(hit.length, `${seed}`).toBeLessThanOrEqual(3);
      const u = world(seed);
      const other = regiment(u, u.behemoth.x + 200, u.behemoth.y + 60);
      burst(u, { x: (other[4]!.x + other[5]!.x) / 2, y: (other[4]!.y + other[5]!.y) / 2 });
      const both = other.filter((e) => !e.alive);
      expect(both).toEqual(expect.arrayContaining([other[4], other[5]]));
      expect(both.length, `${seed}`).toBeLessThanOrEqual(4);
    }
  });

  it('a burst kills each one within its radius and none spread outside it', () => {
    for (const seed of SEEDS) {
      const w = world(seed);
      const b = w.behemoth;
      const men = park(w, regiment(w, b.x + 150, b.y), 6);
      const at = { x: b.x + 180, y: b.y + 60 };
      const he = WEAPONS.heavyCannon.projectile;
      const r = he.kind === 'shell' ? he.blastRadius : 0;
      // Across the shell's line, either side of where it bursts: within the radius (his body's edge inside it) or past it.
      const offsets = [8, -12, r - 1, r + DEF.radius + 2, -(r + DEF.radius + 6), r + DEF.radius + 14];
      men.forEach((e, i) => {
        e.x = at.x;
        e.y = at.y + offsets[i]!;
      });
      w.dev.frozen = true;
      spawnProjectile(w, 'player', WEAPONS.heavyCannon, at.x - 100, at.y, 0, { fuse: 100 });
      for (let i = 0; i < 40; i++) stepProjectiles(w, 1 / 60);
      expect(men.map((e) => e.alive)).toEqual([false, false, false, true, true, true]);
    }
  });
});

describe('one kill, at the last', () => {
  it('fifteen dead count nothing and pay nothing; the sixteenth is one kill and its little salvage', () => {
    const w = world();
    const men = regiment(w, w.behemoth.x + 200, w.behemoth.y);
    const log: SimEvent[] = [];
    for (const e of men.slice(0, -1)) {
      damageEnemy(w, e, WEAPONS.apGuns.projectile as never, 2, 'splash');
      log.push(...w.events);
      w.events.length = 0;
    }
    expect(w.stats).toMatchObject({ kills: 0, salvage: 0, blastKills: 0 });
    expect(of(log, 'enemyDestroyed')).toHaveLength(0);
    expect(of(log, 'riflemanDown')).toHaveLength(R.size - 1);
    destroyEnemy(w, men.at(-1)!, 'shot');
    log.push(...w.events);
    expect(w.stats.kills).toBe(1);
    expect(w.stats.salvage).toBeCloseTo(DEF.salvage, 5);
    expect(of(log, 'enemyDestroyed').map((ev) => ev.enemy)).toEqual(['infantryRegiment']);
  });

  it('a regiment left partly alive counts nothing', () => {
    const w = world();
    const men = regiment(w, w.behemoth.x + 200, w.behemoth.y);
    for (const e of men.slice(1)) destroyEnemy(w, e, 'shot');
    expect(w.stats.kills).toBe(0);
    expect(men[0]!.ai.regiment!.left).toBe(1);
  });

  it('the reactor’s detonation: part of a regiment counts nothing; one that takes the last counts one blast kill', () => {
    const w = world(1, true);
    const b = w.behemoth;
    const part = regiment(w, b.x + 150, b.y);
    for (const e of part.slice(1)) {
      e.x = b.x + 20;
      e.y += 0;
    }
    // One of the first regiment far off; a second regiment all in the blast.
    part[0]!.x = b.x + 3000;
    const whole = regiment(w, b.x + 3000, b.y);
    for (const e of whole) e.x = b.x + 30;
    detonate(w);
    expect(part.slice(1).every((e) => !e.alive)).toBe(true);
    expect(whole.every((e) => !e.alive)).toBe(true);
    expect(part[0]!.alive).toBe(true);
    expect(w.stats.blastKills).toBe(1);
    expect(w.stats.kills).toBe(1);
    expect(w.stats.blastBest).toBe('infantryRegiment');
    expect(of(w.events, 'detonation')[0]!.kills).toBe(1);
  });

  it('the laser tower’s beam taking the last is no kill and no pay', () => {
    const w = world();
    const men = regiment(w, w.behemoth.x + 200, w.behemoth.y);
    for (const e of men.slice(0, -1)) destroyEnemy(w, e, 'shot');
    damageEnemy(w, men.at(-1)!, WEAPONS.towerLaser.projectile as never, 40, 'splash', 'laser');
    expect(w.stats).toMatchObject({ kills: 0, salvage: 0 });
    expect(of(w.events, 'enemyBurned').map((ev) => ev.enemy)).toEqual(['infantryRegiment']);
    expect(of(w.events, 'enemyDestroyed')).toHaveLength(0);
  });
});

describe('the record hears one kill', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('its kills by kind: one regiment, whatever its sixteen did', async () => {
    vi.resetModules();
    vi.stubGlobal('window', { location: { search: '' } });
    vi.stubGlobal('localStorage', undefined);
    const { BattleRecord } = await import('../../src/scenes/recordHooks');
    const { pageRecord } = await import('../../src/scenes/record');
    const w = world();
    const men = regiment(w, w.behemoth.x + 200, w.behemoth.y);
    const b = new BattleRecord(7, 'normal');
    for (const e of men) {
      w.events.length = 0;
      destroyEnemy(w, e, 'shot');
      b.frame(w, true, false);
    }
    b.extracted('assault', newRun(7));
    expect(pageRecord().kills).toEqual({ infantryRegiment: 1 });
  });
});

describe('the line in the field', () => {
  it('spacing holds once fanned out: two riflemen the gap apart never come nearer, and two nearer never come nearer still, through their rushes and their scatter (8 seeds)', () => {
    for (const seed of SEEDS) {
      // The battle's own ground, cover and all, the hull driving through the line and on.
      const w = createWorld({ ...OPTS, seed, behemoth: newRun(seed, 'class2').behemoth });
      w.encounter.off = true;
      w.exitX = Infinity;
      w.enemies.length = 0;
      w.behemoth.autoEnabled.fill(false);
      setInvulnerable(w, true);
      devRegiment(w, 'near');
      const until = w.enemies[0]!.ai.fan!.until;
      const apart = () => {
        const men = w.enemies.filter((e) => e.alive && e.def.regiment);
        const d = new Map<string, number>();
        for (const a of men) for (const c of men) if (a.id < c.id) d.set(`${a.id}/${c.id}`, Math.hypot(a.x - c.x, a.y - c.y));
        return d;
      };
      let rushes = 0;
      let was = apart();
      for (let i = 0; i < 60 * 15; i++) {
        steps(w, 1);
        const now = apart();
        if (w.time > until) {
          rushes += w.enemies.filter((e) => e.alive && e.ai.rushing).length;
          for (const [k, d] of now) if (was.has(k)) expect(d, `${seed} ${i} ${k}`).toBeGreaterThanOrEqual(Math.min(R.gap, was.get(k)!) - 1e-6);
        }
        was = now;
      }
      expect(rushes).toBeGreaterThan(0);
    }
  }, 30000);

  it('they neither board nor charge: those in the hull’s path get out of it, and the treads take none on open ground (8 seeds)', () => {
    for (const seed of SEEDS) {
      const w = world(seed);
      devRegiment(w, 'near');
      const b = w.behemoth;
      const log: SimEvent[] = [];
      let inPath = 0;
      for (let i = 0; i < 60 * 12; i++) {
        steps(w, 1, log);
        for (const e of w.enemies) {
          if (!e.alive) continue;
          // Never against the hull.
          expect(distanceToBox(hullBox(b), e.x, e.y)).toBeGreaterThan(0);
          if (e.x > b.x && Math.abs(e.y - b.y) < hullWidth(b) / 2) inPath++;
        }
      }
      // Some stood in its path (the line crosses it), and none was run down.
      expect(inPath).toBeGreaterThan(0);
      expect([...of(log, 'riflemanDown'), ...of(log, 'enemyDestroyed')].filter((ev) => ev.cause === 'crushed')).toEqual([]);
    }
  }, 30000);

  it('they hold their fire on a rush, and rush only a short way', () => {
    const w = world(4);
    devRegiment(w, 'near');
    const from = new Map<number, { x: number; y: number }>();
    for (let i = 0; i < 60 * 12; i++) {
      // On a rush, not fanning out of the pack (they fire on that).
      const before = new Map(w.enemies.map((e) => [e.id, e.ai.rushing && !e.ai.fan]));
      const log = steps(w, 1);
      for (const ev of of(log, 'fire')) {
        // The rifleman nearest the muzzle (since Dec 20 a neighbor may stand within 5 of it too).
        const near = w.enemies.filter((u) => u.alive && Math.hypot(u.x - ev.x, u.y - ev.y) < 5);
        const e = near.sort((p, q) => Math.hypot(p.x - ev.x, p.y - ev.y) - Math.hypot(q.x - ev.x, q.y - ev.y))[0];
        if (e) expect(before.get(e.id)).not.toBe(true);
      }
      for (const e of w.enemies) {
        // The fan-out from the pack is its own way, longer than a rush.
        if (e.ai.fan) continue;
        if (e.ai.rushing && !from.has(e.id)) from.set(e.id, { x: e.x, y: e.y });
        if (!e.ai.rushing) from.delete(e.id);
        const f = from.get(e.id);
        if (f && e.alive) expect(Math.hypot(e.x - f.x, e.y - f.y)).toBeLessThan(LINE.rush + LINE.laneClear + 40);
      }
    }
  });
});

describe('their rifles', () => {
  it('fire at the hull often, the rounds striking its armor by the arc they come from; nothing else is fired', () => {
    for (const seed of SEEDS.slice(0, 4)) {
      const w = world(seed);
      const b = w.behemoth;
      const men = park(w, regiment(w, b.x + 150, b.y), 6);
      // Six off its right side, level with it, where the hull drives past them.
      men.forEach((e, i) => {
        e.x = b.x + 40 + i * 20;
        e.y = b.y + 80;
      });
      const log = steps(w, 60 * 3);
      const shots = of(log, 'fire').filter((ev) => ev.owner === 'enemy');
      expect(shots.length).toBeGreaterThanOrEqual(6);
      expect(new Set(shots.map((ev) => ev.weapon))).toEqual(new Set(['rifle']));
      const arcs = of(log, 'behemothHit').map((ev) => ev.arc);
      expect(arcs.length).toBeGreaterThan(0);
      for (const arc of arcs) expect(['right', 'frontRight', 'rear']).toContain(arc);
      for (const ev of of(log, 'behemothHit')) expect(ev.damage).toBeCloseTo((WEAPONS.rifle.projectile as { damage: number }).damage, 10);
    }
  });

  it('a drone in reach is shot at before the hull; one out of reach is not', () => {
    const w = world();
    const at = { x: w.behemoth.x + 100, y: w.behemoth.y + 100 };
    const drone: Drone = { id: 999, bay: 0, x: at.x + 60, y: at.y, heading: 0, hp: 10, radius: 3, task: 'guard', target: null, spot: 0, working: false, alive: true };
    w.drones.push(drone);
    expect(gunTarget(w, at, 'drone', DEF.fireRange)).toMatchObject({ x: drone.x, y: drone.y });
    drone.x = at.x + DEF.fireRange + 10;
    expect(gunTarget(w, at, 'drone', DEF.fireRange)).toMatchObject({ x: w.behemoth.x, y: w.behemoth.y });
  });

  it('their rounds hit a drone hovering in reach', () => {
    const w = world(1, false, ['sentinelBay']);
    const b = w.behemoth;
    const men = park(w, regiment(w, b.x + 150, b.y), 4);
    men.forEach((e, i) => {
      e.x = b.x + 120 + i * 15;
      e.y = b.y + 100;
    });
    const drone: Drone = { id: 999, bay: 0, x: b.x + 140, y: b.y + 40, heading: 0, hp: 100, radius: 3, task: 'guard', target: null, spot: 0, working: false, alive: true };
    w.drones.push(drone);
    for (let i = 0; i < 60 * 4; i++) {
      // Held where it is, as a sentinel on its circle.
      drone.x = b.x + 140;
      drone.y = b.y + 40;
      steps(w, 1);
    }
    expect(drone.hp).toBeLessThan(100);
  });
});
