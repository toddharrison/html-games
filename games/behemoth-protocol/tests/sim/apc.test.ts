import { describe, expect, it } from 'vitest';
import type { CarrierDef } from '../../src/content/behaviors';
import { DOCTRINE_IDS, DOCTRINES } from '../../src/content/doctrines';
import { ENCOUNTER, GUARD } from '../../src/content/tuning';
import { ENEMIES, type EnemyId } from '../../src/content/enemies';
import { kindAdvice, kindName, RECOGNITION } from '../../src/content/recognition';
import { WEAPONS } from '../../src/content/weapons';
import { demoCommand } from '../../src/input/demoBot';
import { dropPoint } from '../../src/sim/ai/carrier';
import { apcPrice, drawLoad, fieldApc, fitLoad, waveApc, type ApcLoad } from '../../src/sim/apc';
import { battleWorldOptions } from '../../src/sim/battleSetup';
import { hullBox, IDLE_COMMAND } from '../../src/sim/behemoth';
import { detonate } from '../../src/sim/detonation';
import { devApc, setInvulnerable } from '../../src/sim/dev';
import { battleForces, planDefenders, stepEncounter } from '../../src/sim/encounter';
import { destroyEnemy } from '../../src/sim/enemies';
import type { Enemy } from '../../src/sim/entities';
import type { SimEvent } from '../../src/sim/events';
import { fireBurst, igniteEnemy } from '../../src/sim/fire';
import { damageEnemy, fireBeam, shotSpec, stepProjectiles } from '../../src/sim/projectiles';
import { Rng } from '../../src/sim/rng';
import { newRun } from '../../src/sim/run';
import { drawUnit, liveThreat } from '../../src/sim/spawner';
import { blast } from '../../src/sim/trailer';
import { spawnProjectile, stepEnemyPointDefense } from '../../src/sim/weapons';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { hush } from './hush';

const OPTS = { seed: 1, frameWidth: 324, fieldRows: 21 };
const DEF = ENEMIES.apc;
const A = DEF.apc!;
const CARRIER = DEF.behavior as CarrierDef;
const INSIDE: readonly EnemyId[] = ['infantry', 'weaponsTeam', 'sappers'];
const RIDERS: readonly EnemyId[] = ['infantry', 'jumpTroops'];
const FULL: ApcLoad = { inside: ['infantry', 'sappers'], riders: 'jumpTroops' };

/** A hull on open ground with nothing else on it, its autos off, no extraction line, nothing able to hurt it. */
function world(seed = 1): World {
  const w = createWorld({ ...OPTS, seed, behemoth: newRun(seed, 'class2').behemoth });
  w.encounter.off = true;
  w.exitX = Infinity;
  w.enemies.length = 0;
  hush(w);
  setInvulnerable(w, true);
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

/** An APC with `load` ahead of the hull and off its line, in view. */
function apcAhead(w: World, load: ApcLoad = FULL, ahead = 150, across = 80): Enemy {
  return fieldApc(w, load, w.behemoth.x + ahead, w.behemoth.y + across);
}

const ridersOf = (w: World, e: Enemy) => w.enemies.filter((o) => o.alive && o.ai.carrier === e.id);
const insideKinds = (w: World, e: Enemy) => w.enemies.filter((o) => o !== e && o.alive && o.ai.carrier === undefined && INSIDE.includes(o.def.id));

describe('the APC: the unit', () => {
  it("a tracked, armored carrier the heavy tank's size, between the light and the heavy tank in speed; the gun truck's point defense", () => {
    expect(DEF.name).toBe('APC');
    expect(DEF.mobility).toBe('tracked');
    expect(DEF.facing).toBeDefined();
    expect(DEF.radius).toBe(ENEMIES.heavyTank.radius);
    expect(DEF.maxSpeed).toBeGreaterThan(ENEMIES.heavyTank.maxSpeed);
    expect(DEF.maxSpeed).toBeLessThan(ENEMIES.lightTank.maxSpeed);
    expect(DEF.pointDefense).toBe(ENEMIES.gunTruck.pointDefense);
    expect(WEAPONS[DEF.weapon!].role).toBe('auto');
    expect(DEF.spawn).toBe('objective');
    expect(DEF.notFirst).toBe(true);
    expect(DEF.callout).toEqual({ text: 'APC\nKill it before it unloads', per: 'first' });
  });

  it('Recognition places it among the field units, with its banner line', () => {
    expect(RECOGNITION.find((g) => g.id === 'field')!.kinds).toContain('apc');
    expect(kindName('apc')).toBe('APC');
    expect(kindAdvice('apc')).toBe('Kill it before it unloads');
  });
});

describe('its load', () => {
  const ALL = { infantry: 1, weaponsTeam: 1, sappers: 1, jumpTroops: 1, lightTank: 1 };

  it('inside: one or two teams of the squad, the heavy weapons team, and the sappers; on deck: a squad or a jump pair, or none (2000 draws)', () => {
    const rng = new Rng(11);
    const seen = new Set<string>();
    let second = 0;
    let riding = 0;
    for (let i = 0; i < 2000; i++) {
      const load = drawLoad(rng, ALL)!;
      expect(load.inside.length).toBeGreaterThanOrEqual(1);
      expect(load.inside.length).toBeLessThanOrEqual(A.seats);
      for (const id of load.inside) expect(INSIDE).toContain(id);
      if (load.riders) expect(RIDERS).toContain(load.riders);
      if (load.inside.length === 2) second++;
      if (load.riders) riding++;
      for (const id of load.inside) seen.add(`in:${id}`);
      seen.add(`deck:${load.riders}`);
      expect(apcPrice(load)).toBe(DEF.threat + [...load.inside, ...(load.riders ? [load.riders] : [])].reduce((t, id) => t + ENEMIES[id].threat, 0));
    }
    expect([...seen].sort()).toEqual(['deck:infantry', 'deck:jumpTroops', 'deck:null', 'in:infantry', 'in:sappers', 'in:weaponsTeam']);
    expect(Math.abs(second / 2000 - A.second)).toBeLessThan(0.04);
    expect(Math.abs(riding / 2000 - A.ride)).toBeLessThan(0.04);
  });

  it("only the kinds the battle's mix fields; none at all with nothing to put inside", () => {
    const rng = new Rng(3);
    for (let i = 0; i < 500; i++) {
      const load = drawLoad(rng, { infantry: 1, lightTank: 1 })!;
      expect(load.inside.every((id) => id === 'infantry')).toBe(true);
      expect(load.riders === null || load.riders === 'infantry').toBe(true);
    }
    expect(drawLoad(rng, { lightTank: 1, jumpTroops: 1 })).toBeNull();
  });

  it('cut to the room it has: the riders first, then the second team; none if it and one team cost more', () => {
    const load: ApcLoad = { inside: ['weaponsTeam', 'sappers'], riders: 'jumpTroops' };
    expect(fitLoad(load, 99)).toEqual(load);
    expect(fitLoad(load, apcPrice(load) - 0.01)).toEqual({ inside: ['weaponsTeam', 'sappers'], riders: null });
    expect(fitLoad(load, DEF.threat + 1.5)).toEqual({ inside: ['weaponsTeam'], riders: null });
    expect(fitLoad(load, DEF.threat + 1)).toBeNull();
  });
});

describe('buying', () => {
  it("by the doctrines that field infantry as a main arm, never the armored fist or the raiders; never drawn from a mix", () => {
    for (const id of DOCTRINE_IDS) {
      const mix = DOCTRINES[id].mix;
      if ((mix.apc ?? 0) > 0) expect(mix.infantry ?? 0).toBeGreaterThanOrEqual(1.5);
    }
    expect(DOCTRINES.entrenched.mix.apc).toBeGreaterThan(0);
    expect(DOCTRINES.combined.mix.apc).toBeGreaterThan(0);
    expect(DOCTRINES.longGuns.mix.apc).toBeGreaterThan(0);
    expect(DOCTRINES.armoredFist.mix.apc).toBeUndefined();
    expect(DOCTRINES.raiders.mix.apc).toBeUndefined();
    const rng = new Rng(5);
    for (let i = 0; i < 500; i++) expect(drawUnit(rng, { apc: 10, infantry: 1 }, 99)).toBe('infantry');
  });

  it('a post buys one with its load, paid from its units, never the whole post; a post that buys none is as it was (200 seeds)', () => {
    const forces = battleForces(12, 'entrenched', 'temperate', null);
    const { apc: _, ...without } = forces.mix;
    let bought = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const plain = planDefenders(seed, { ...forces, mix: without }, 0, 5000);
      expect(planDefenders(seed, { ...forces, mix: { ...without, apc: 0 } }, 0, 5000)).toEqual(plain);
      const some = planDefenders(seed, forces, 0, 5000);
      expect(some.map((p) => p.x)).toEqual(plain.map((p) => p.x));
      some.forEach((p, i) => {
        if (!p.apc) return expect(p).toEqual(plain[i]);
        bought++;
        expect(p.units.length).toBeGreaterThan(0);
        const cost = (units: readonly EnemyId[]) => units.reduce((t, id) => t + ENEMIES[id].threat, 0);
        // Paid for: the post with its APC and its load, its tower and its guards, within the largest share a post can have.
        const spent = cost(p.units) + (p.laser ? ENEMIES.laserTower.threat : 0) + apcPrice(p.apc) + (p.guards ?? 0) * ENEMIES[GUARD.unit].threat;
        expect(spent).toBeLessThanOrEqual(forces.threat * forces.postScale * ENCOUNTER.defenders.share[1] + 1e-9);
      });
    }
    expect(bought).toBeGreaterThan(50);
  }, 20_000);

  it('the post it comes with puts it on the field with its load when the frame reaches it', () => {
    const w = world(4);
    w.encounter.off = false;
    w.encounter.posts = [{ x: w.behemoth.x + 100, units: ['infantry'], apc: FULL }];
    w.mix = {};
    stepEncounter(w, 1 / 60);
    const e = w.enemies.find((o) => o.def.apc)!;
    expect(e.ai.apc!.inside).toEqual(FULL.inside);
    expect(ridersOf(w, e).map((r) => r.def.id)).toEqual(['jumpTroops', 'jumpTroops']);
  });

  it("an alert wave's troop of a kind it carries inside comes in one at its odds, paid from the queue (200 seeds)", () => {
    let came = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const w = createWorld({ ...OPTS, seed });
      w.mix = { infantry: 1, apc: 1 };
      const load = waveApc(w, 'infantry', 99);
      if (!load) continue;
      came++;
      expect(load.inside[0]).toBe('infantry');
      const e = w.enemies.find((o) => o.def.apc)!;
      expect(e.ai.apc!.inside).toEqual(load.inside);
    }
    expect(Math.abs(came / 200 - A.wave)).toBeLessThan(0.1);
    // Not a kind it carries inside, no APC in the mix, or no room: none.
    const w = world();
    w.mix = { lightTank: 1, jumpTroops: 1, apc: 1e9 };
    expect(waveApc(w, 'lightTank', 99)).toBeNull();
    expect(waveApc(w, 'jumpTroops', 99)).toBeNull();
    w.mix = { infantry: 1 };
    expect(waveApc(w, 'infantry', 99)).toBeNull();
    w.mix = { infantry: 1, apc: 1e9 };
    expect(waveApc(w, 'infantry', DEF.threat + 0.5)).toBeNull();
    // Through the clock: the queue pays the APC and its load, and the troop comes in it.
    const v = world(2);
    v.encounter.off = false;
    v.encounter.posts = [];
    v.mix = { infantry: 1, apc: 1e9 };
    Object.assign(v.encounter.alert, { next: 1e9, queue: 12, trickle: 0 });
    stepEncounter(v, 1 / 60);
    const e = v.enemies.find((o) => o.def.apc)!;
    expect(e.ai.apc!.inside[0]).toBe('infantry');
    expect(v.encounter.alert.queue).toBeCloseTo(12 - apcPrice({ inside: e.ai.apc!.inside, riders: ridersOf(v, e)[0]?.def.id ?? null }));
    // Those inside count against the cap.
    expect(liveThreat(v)).toBeCloseTo(12 - v.encounter.alert.queue);
  }, 20_000);

  it("never in a run's opening battle; in a later one, by the doctrine's odds", () => {
    const run = newRun(1, 'class2');
    expect(battleWorldOptions(run, 324, 21, { doctrine: 'entrenched' }).mix!.apc).toBeUndefined();
    run.battle = 1;
    expect(battleWorldOptions(run, 324, 21, { doctrine: 'entrenched' }).mix!.apc).toBe(DOCTRINES.entrenched.mix.apc);
  });
});

describe('the drop', () => {
  it('it makes for a point ahead of the hull and off its line, stops, its riders jump down and its teams come out of the rear, then it fires on the hull (8 seeds)', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const w = world(seed);
      const across = seed % 2 === 0 ? 80 : -80;
      const e = apcAhead(w, FULL, 190, across);
      const log: SimEvent[] = [];
      let firedBefore = 0;
      for (let i = 0; i < 60 * 20 && e.ai.apc!.phase !== 'fight'; i++) {
        steps(w, 1, log);
        firedBefore += of(log.splice(0), 'fire').filter((ev) => ev.owner === 'enemy' && ev.weapon === DEF.weapon).length;
      }
      expect(firedBefore).toBe(0);
      expect(e.ai.apc!.phase).toBe('fight');
      expect(e.ai.apc!.inside).toEqual([]);
      const out = w.enemies.filter((o) => o.alive && o !== e);
      expect(out.filter((o) => o.ai.carrier !== undefined)).toEqual([]);
      expect(out.map((o) => o.def.id).sort()).toEqual(['infantry', 'jumpTroops', 'jumpTroops', 'sappers']);
      // Fights from there: its autocannon on the hull.
      const later = steps(w, 60 * 6);
      expect(of(later, 'fire').some((ev) => ev.owner === 'enemy' && ev.weapon === DEF.weapon)).toBe(true);
    }
  }, 20_000);

  it("the stop: off the hull's line; its riders down beside it and in sight; its teams out of the rear, one after the other (8 seeds)", () => {
    for (let seed = 1; seed <= 8; seed++) {
      const w = world(seed);
      const e = apcAhead(w, FULL, 190, seed % 2 === 0 ? 80 : -80);
      const log: SimEvent[] = [];
      let down: Enemy[] = [];
      while (w.time < 20 && e.ai.apc!.phase !== 'fight') {
        if (of(steps(w, 1, log), 'apcDrop').length && !down.length) down = w.enemies.filter((o) => o.def.id === 'jumpTroops').map((o) => ({ ...o }));
      }
      const drop = of(log, 'apcDrop')[0]!;
      expect(drop.riders).toBe(2);
      // Stopped off the hull's line, clear of its side.
      expect(Math.abs(drop.y - w.behemoth.y)).toBeGreaterThan(hullBox(w.behemoth).hw + DEF.radius);
      // The riders down beside it and in sight, ready to fight.
      expect(down).toHaveLength(2);
      for (const r of down) {
        expect(Math.hypot(r.x - drop.x, r.y - drop.y)).toBeGreaterThan(DEF.radius);
        expect(r.hidden).toBe(false);
      }
      // The teams out of the rear, one after the other.
      const units = of(log, 'apcUnload');
      expect(units.map((u) => u.unit)).toEqual(FULL.inside);
      for (const u of units) {
        const back = (u.x - drop.x) * Math.cos(drop.heading) + (u.y - drop.y) * Math.sin(drop.heading);
        expect(back).toBeLessThan(-DEF.radius);
        expect(w.enemies.find((o) => o.id === u.team)!.def.id).toBe(u.unit);
      }
    }
  }, 20_000);

  it('it stops within its arrive distance of its drop point, ahead of the nose (8 seeds)', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const w = world(seed);
      const e = apcAhead(w, FULL, 190, seed % 2 === 0 ? 80 : -80);
      let stopAt: { x: number; y: number; px: number; py: number } | null = null;
      while (w.time < 20 && !stopAt) {
        steps(w, 1);
        if (e.ai.apc!.phase === 'halt') {
          const p = dropPoint(e, CARRIER, w);
          stopAt = { x: e.x, y: e.y, px: p.x, py: p.y };
        }
      }
      expect(stopAt).not.toBeNull();
      expect(Math.hypot(stopAt!.x - stopAt!.px, stopAt!.y - stopAt!.py)).toBeLessThanOrEqual(CARRIER.arrive + 1e-6);
      expect(stopAt!.px).toBeGreaterThan(w.behemoth.x + w.behemoth.chassis.length / 2);
    }
  }, 20_000);

  it('riders ride: carried on the deck, holding their fire, hidden only when it is', () => {
    const w = world(2);
    const e = apcAhead(w, { inside: ['infantry'], riders: 'infantry' }, 300, 80);
    const log = steps(w, 30);
    const [r] = ridersOf(w, e);
    expect(r).toBeDefined();
    expect(Math.hypot(r!.x - e.x, r!.y - e.y)).toBeLessThan(DEF.radius);
    expect(r!.hidden).toBe(e.hidden);
    expect(of(log, 'fire').filter((ev) => ev.owner === 'enemy')).toEqual([]);
  });

  it('devApc puts one on its run or unloading at once, with the load asked for or one drawn', () => {
    const w = world(3);
    w.mix = { infantry: 1 };
    expect(devApc(w, 'drop', FULL)).toMatch(/^APC unloading: Infantry squad \+ Sappers inside, Jump troops riding/);
    const e = w.enemies.find((o) => o.def.apc)!;
    const log = steps(w, 60 * 3);
    expect(of(log, 'apcDrop')).toHaveLength(1);
    expect(e.ai.apc!.phase).toBe('fight');
    expect(devApc(w, 'run')).toMatch(/^APC on its run: Infantry squad/);
  });
});

describe('what reaches who', () => {
  /** An APC with a squad inside and a squad riding, held where it is (enemies frozen). */
  function loaded(seed = 1): { w: World; e: Enemy; r: Enemy } {
    const w = world(seed);
    const e = apcAhead(w, { inside: ['infantry', 'sappers'], riders: 'infantry' }, 150, 80);
    w.dev.frozen = true;
    return { w, e, r: ridersOf(w, e)[0]! };
  }

  it("a bullet on the APC gives each rider its share; a shell's burst on the deck catches them as anyone", () => {
    const { w, e, r } = loaded();
    const spec = shotSpec(WEAPONS.apGuns);
    const hp = r.hp;
    spawnProjectile(w, 'player', WEAPONS.apGuns, e.x - 30, e.y, 0, { spreadMul: 0 });
    for (let i = 0; i < 30; i++) stepProjectiles(w, 1 / 60);
    expect(e.hp).toBeLessThan(DEF.hp);
    expect(r.hp).toBeCloseTo(hp - spec.damage * A.deckShare * (spec.vs?.infantry ?? 1));
    const before = r.hp;
    spawnProjectile(w, 'player', WEAPONS.heavyCannon, e.x - 30, e.y, 0, { spreadMul: 0, fuse: 30 });
    for (let i = 0; i < 30; i++) stepProjectiles(w, 1 / 60);
    expect(!r.alive || r.hp < before).toBe(true);
  });

  it('a beam on the APC gives its riders their share', () => {
    const { w, e, r } = loaded();
    const hp = r.hp;
    fireBeam(w, WEAPONS.heavyLaser, e.x - 40, e.y, 0);
    expect(r.hp).toBeLessThan(hp);
  });

  const HITS: [string, (w: World, e: Enemy) => void][] = [
    ['a bullet', (w, e) => void spawnProjectile(w, 'player', WEAPONS.apGuns, e.x - 30, e.y, 0, { spreadMul: 0 })],
    ['a cannon shell', (w, e) => void spawnProjectile(w, 'player', WEAPONS.heavyCannon, e.x - 30, e.y, 0, { spreadMul: 0, fuse: 30 })],
    ['a beam', (w, e) => void fireBeam(w, WEAPONS.heavyLaser, e.x - 30, e.y, 0)],
    ['splash', (w, e) => damageEnemy(w, e, shotSpec(WEAPONS.autocannon), 30, 'splash')],
    ['burning', (_, e) => igniteEnemy(e, shotSpec(WEAPONS.flamethrower), { dps: 50, duration: 3 })],
    ['fire on the ground', (w, e) => fireBurst(w, e.x, e.y, 20, { dps: 50, duration: 3 })],
    ['a plasma pool', (w, e) => void spawnProjectile(w, 'player', WEAPONS.plasmaThrower, e.x - 30, e.y, 0, { spreadMul: 0, fuse: 30 })],
    ['a blast', (w, e) => void blast(w, e.x, e.y, 60, 40, 'blast')],
    ['a mine going up', (w, e) => void w.blasts.push({ x: e.x, y: e.y, radius: 30, damage: 40, fuse: 0 })],
  ];

  it.each(HITS)('%s touches no one inside: they stay aboard, or, if it kills the APC, come out unhurt', (_, hit) => {
    const { w, e } = loaded();
    w.dev.frozen = false;
    // Held stopped where it is, short of unloading, so only the hit can let anyone out.
    e.ai.apc!.phase = 'halt';
    e.vx = e.vy = 5;
    const log: SimEvent[] = [];
    hit(w, e);
    for (let i = 0; i < 60 * 3; i++) {
      if (e.alive) {
        e.ai.apc!.phase = 'halt';
        e.vx = 5;
      }
      const before = log.length;
      steps(w, 1, log);
      // Out of a wreck the step it was destroyed, at full strength.
      for (const u of of(log.slice(before), 'apcUnload')) expect(w.enemies.find((o) => o.id === u.team)!.hp).toBe(ENEMIES[u.unit].hp);
    }
    if (e.alive) {
      expect(e.ai.apc!.inside).toEqual(['infantry', 'sappers']);
      expect(insideKinds(w, e)).toEqual([]);
      expect(of(log, 'apcUnload')).toEqual([]);
    } else expect(of(log, 'apcUnload').map((u) => u.unit)).toEqual(['infantry', 'sappers']);
  });

  it("the reactor's detonation: those inside die with the APC, and the riders thrown off are caught in it too", () => {
    const { w, e, r } = loaded();
    const b = w.behemoth;
    e.x = r.x = b.x + 60;
    e.y = r.y = b.y + 30;
    detonate(w);
    expect(e.alive).toBe(false);
    expect(r.alive).toBe(false);
    const lost = of(w.events, 'apcLost')[0]!;
    expect(lost).toMatchObject({ inside: 2, thrown: 1 });
    const log = steps(w, 2);
    expect(of(log, 'apcUnload')).toEqual([]);
    expect(insideKinds(w, e)).toEqual([]);
  });

  it('destroyed loaded: those inside are discharged round the wreck, unhurt, and fight on; the riders are thrown off alive', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const { w, e } = loaded(seed);
      w.dev.frozen = false;
      const riders = ridersOf(w, e);
      destroyEnemy(w, e, 'shot');
      expect(of(w.events, 'apcLost')[0]).toMatchObject({ inside: 0, thrown: 1 });
      for (const r of riders) {
        expect(r.alive).toBe(true);
        expect(r.ai.carrier).toBeUndefined();
        expect(Math.hypot(r.x - e.x, r.y - e.y)).toBeGreaterThan(DEF.radius);
      }
      // Out at the end of the step: the kinds they were, at full strength, each on a spot of its own, clear of the wreck.
      const log = steps(w, 1);
      const out = of(log, 'apcUnload');
      expect(out.map((u) => u.unit)).toEqual(['infantry', 'sappers']);
      const teams = out.map((u) => w.enemies.find((o) => o.id === u.team)!);
      for (const t of teams) {
        expect(t.alive).toBe(true);
        expect(t.def.id).not.toBe('apc');
        expect(Math.hypot(t.x - e.x, t.y - e.y)).toBeGreaterThan(DEF.radius);
      }
      expect(Math.hypot(teams[0]!.x - teams[1]!.x, teams[0]!.y - teams[1]!.y)).toBeGreaterThan(5);
      expect(teams.map((t) => t.hp)).toEqual([ENEMIES.infantry.hp, ENEMIES.sappers.hp]);
      expect(e.ai.apc!.inside).toEqual([]);
      // They fight on: the sappers with their charge, the squad firing on the hull.
      const later = steps(w, 60 * 6);
      expect(teams[1]!.ai.sap?.charge ?? true).toBe(true);
      expect(of(later, 'fire').some((ev) => ev.owner === 'enemy' && ev.weapon === ENEMIES.infantry.weapon)).toBe(true);
    }
  }, 20_000);

  it('a blast that destroys it: the riders thrown into it are caught, those inside come out after it, unhurt', () => {
    const { w, e, r } = loaded(2);
    w.dev.frozen = false;
    // The APC first (it's older), then the riders it threw into the blast.
    blast(w, e.x, e.y, 40, 200, 'shot');
    expect(e.alive).toBe(false);
    expect(r.alive).toBe(false);
    const out = of(steps(w, 1), 'apcUnload');
    expect(out.map((u) => w.enemies.find((o) => o.id === u.team)!.hp)).toEqual([ENEMIES.infantry.hp, ENEMIES.sappers.hp]);
  });
});

describe('its point defense', () => {
  it("takes on the hull's shells and missiles near it, never bullets or beams", () => {
    const tally = (weapon: keyof typeof WEAPONS) => {
      const w = world(5);
      const e = apcAhead(w, FULL, 150, 0);
      let n = 0;
      for (let k = 0; k < 40; k++) {
        w.projectiles.length = 0;
        e.ai.pdReload = 0;
        spawnProjectile(w, 'player', WEAPONS[weapon], e.x - 40, e.y, 0, { spreadMul: 0, ...(weapon === 'missileRack' ? { targetId: e.id, tx: e.x, ty: e.y } : {}) });
        stepEnemyPointDefense(w, 1 / 60);
        n += of(w.events, 'intercept').length;
        w.events.length = 0;
      }
      return n;
    };
    expect(tally('heavyCannon')).toBe(40);
    expect(tally('missileRack')).toBe(40);
    expect(tally('apGuns')).toBe(0);
    // A beam is never in flight to be taken on.
    const w = world(5);
    const e = apcAhead(w, FULL, 150, 0);
    fireBeam(w, WEAPONS.heavyLaser, e.x - 40, e.y, 0);
    stepEnemyPointDefense(w, 1 / 60);
    expect(of(w.events, 'intercept')).toEqual([]);
  });
});

describe('determinism', () => {
  /** An entrenched battle, the autopilot driving, for 60 s. */
  function battle(seed: number, mix: Partial<Record<EnemyId, number>>): { print: string; apcs: number } {
    const w = createWorld({ ...OPTS, seed, behemoth: newRun(seed, 'class2').behemoth, threat: 12, mix, postScale: 1, waveScale: 1, recipe: { biome: 'temperate', approach: null } });
    const apcs = new Set<number>();
    for (let i = 0; i < 60 * 60 && !w.behemoth.destroyed && w.extractedAt === null; i++) {
      stepWorld(w, demoCommand(w));
      for (const e of w.enemies) if (e.def.apc) apcs.add(e.id);
      w.events.length = 0;
    }
    return { print: JSON.stringify([w.tick, w.stats.kills, w.behemoth.x, w.behemoth.y, w.enemies.map((e) => [e.def.id, e.alive, e.x, e.y, e.hp])]), apcs: apcs.size };
  }

  it('the same seed plays the same with APCs in it; with its odds at 0, a battle plays as one with none in the mix', () => {
    const mix = { ...battleForces(12, 'entrenched', 'temperate', null).mix, apc: 1 };
    const { apc: _, ...without } = mix;
    const seed = [1, 2, 3, 4, 5].find((s) => planDefenders(s, { threat: 12, mix, postScale: 1, waveScale: 1 }, 0, 3000).some((p) => p.apc))!;
    const a = battle(seed, mix);
    expect(a.apcs).toBeGreaterThan(0);
    expect(battle(seed, mix).print).toBe(a.print);
    const none = battle(seed, without);
    expect(none.apcs).toBe(0);
    expect(battle(seed, { ...mix, apc: 0 }).print).toBe(none.print);
    expect(none.print).not.toBe(a.print);
  }, 60_000);
});

describe('an infantry regiment in the hold (SPEC §7.10, §7.12)', () => {
  const REGIMENT: ApcLoad = { inside: ['infantryRegiment'], riders: null };
  const tileOf = (w: World, e: Enemy) => `${Math.floor(e.x / w.terrain.tileSize)},${Math.floor(e.y / w.terrain.tileSize)}`;
  const riflemen = (w: World) => w.enemies.filter((o) => o.alive && o.def.regiment);

  it('fills the hold alone: rolled first on a stream of its own at its share; any other load is drawn as without it; too dear, or with no stream of its own, never (4000 draws)', () => {
    const mix = { ...DOCTRINES.entrenched.mix };
    const main = [new Rng(21), new Rng(21)];
    const own = new Rng(5);
    let regiments = 0;
    let riding = 0;
    const n = 4000;
    for (let i = 0; i < n; i++) {
      const load = drawLoad(main[0]!, mix, undefined, own)!;
      if (load.inside.includes('infantryRegiment')) {
        regiments++;
        expect(load.inside).toEqual(['infantryRegiment']);
        if (load.riders) riding++;
      } else expect(load).toEqual(drawLoad(main[1]!, mix));
    }
    const kinds = (Object.keys(A.inside) as EnemyId[]).filter((id) => (mix[id] ?? 0) > 0);
    expect(regiments / n).toBeCloseTo(A.inside.infantryRegiment! / kinds.reduce((t, id) => t + A.inside[id]!, 0), 1);
    expect(riding).toBeGreaterThan(0);
    expect(main[0]!.state).toBe(main[1]!.state);
    // No room for it and the APC: nothing rolled. No stream of its own (a dev lever's draw): never.
    const before = own.state;
    drawLoad(main[0]!, mix, undefined, own, apcPrice(REGIMENT) - 0.5);
    expect(own.state).toBe(before);
    for (let i = 0; i < 500; i++) expect(drawLoad(main[0]!, mix)!.inside).not.toContain('infantryRegiment');
    // A wave's regiment in an APC: alone in the hold.
    expect(drawLoad(main[0]!, mix, 'infantryRegiment')!.inside).toEqual(['infantryRegiment']);
  });

  it("posts' APCs carry one now and then; a battle whose APCs carry none plans as it did without it (200 seeds)", () => {
    const forces = battleForces(14, 'entrenched', 'temperate', null);
    const weight = A.inside.infantryRegiment;
    let carried = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const plan = planDefenders(seed, forces, 0, 5000);
      A.inside.infantryRegiment = 0;
      const before = planDefenders(seed, forces, 0, 5000);
      A.inside.infantryRegiment = weight;
      if (plan.some((p) => p.apc?.inside.includes('infantryRegiment'))) carried++;
      else expect(plan, `${seed}`).toEqual(before);
    }
    expect(carried).toBeGreaterThan(0);
  });

  it('comes down the ramp packed in one tile behind it, then fans out into its line (8 seeds)', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const w = world(seed);
      const e = apcAhead(w, REGIMENT, 190, seed % 2 === 0 ? 80 : -80);
      const log: SimEvent[] = [];
      while (w.time < 20 && of(log, 'apcUnload').length === 0) steps(w, 1, log);
      const u = of(log, 'apcUnload')[0]!;
      expect(u.unit).toBe('infantryRegiment');
      const men = riflemen(w);
      expect(men).toHaveLength(ENEMIES.infantryRegiment.regiment!.size);
      expect(new Set(men.map((m) => tileOf(w, m))).size).toBe(1);
      const back = (u.x - e.x) * Math.cos(e.heading) + (u.y - e.y) * Math.sin(e.heading);
      expect(back).toBeLessThan(-DEF.radius);
      const until = men[0]!.ai.fan!.until;
      while (w.time < until + 0.5) steps(w, 1);
      expect(new Set(men.map((m) => tileOf(w, m))).size).toBeGreaterThan(8);
      expect(men.every((m) => m.ai.fan === undefined)).toBe(true);
    }
  }, 20_000);

  it('destroyed with it inside: discharged packed round the wreck, then fans out; still one kill, at its last (8 seeds)', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const w = world(seed);
      const e = apcAhead(w, REGIMENT, 150, 80);
      steps(w, 1);
      destroyEnemy(w, e, 'shot');
      const log = steps(w, 1);
      expect(of(log, 'apcUnload').map((u) => u.unit)).toEqual(['infantryRegiment']);
      const men = riflemen(w);
      expect(men).toHaveLength(ENEMIES.infantryRegiment.regiment!.size);
      expect(new Set(men.map((m) => tileOf(w, m))).size).toBe(1);
      expect(men.every((m) => m.ai.fan !== undefined)).toBe(true);
      const kills = w.stats.kills;
      w.events.length = 0;
      for (const m of men) destroyEnemy(w, m, 'shot');
      expect(w.stats.kills).toBe(kills + 1);
      expect(of(w.events, 'enemyDestroyed').map((ev) => ev.enemy)).toEqual(['infantryRegiment']);
      expect(of(w.events, 'riflemanDown')).toHaveLength(men.length - 1);
    }
  });

  it('come down the ramp, still one kill, at the last', () => {
    const w = world(3);
    apcAhead(w, REGIMENT, 190, 80);
    const log: SimEvent[] = [];
    while (w.time < 20 && of(log, 'apcUnload').length === 0) steps(w, 1, log);
    const men = riflemen(w);
    const kills = w.stats.kills;
    w.events.length = 0;
    for (const m of men.slice(1)) destroyEnemy(w, m, 'shot');
    expect(w.stats.kills).toBe(kills);
    destroyEnemy(w, men[0]!, 'crushed');
    expect(w.stats.kills).toBe(kills + 1);
  });

  it('?apcload= names it alone in the hold, riders or not; never beside a team', async () => {
    const { parseApcLoad } = await import('../../src/config');
    expect(parseApcLoad('infantryRegiment')).toEqual(REGIMENT);
    expect(parseApcLoad('infantryRegiment/jumpTroops')).toEqual({ inside: ['infantryRegiment'], riders: 'jumpTroops' });
    expect(parseApcLoad('infantryRegiment,infantry')).toBeNull();
    expect(parseApcLoad('sappers,infantryRegiment')).toBeNull();
  });
});
