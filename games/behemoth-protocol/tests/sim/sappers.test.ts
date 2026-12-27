import { describe, expect, it } from 'vitest';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import { DOCTRINES, DOCTRINE_IDS } from '../../src/content/doctrines';
import { ENEMIES } from '../../src/content/enemies';
import { kindAdvice, kindName, RECOGNITION } from '../../src/content/recognition';
import { MATERIALS } from '../../src/content/terrain';
import { TRAILER_MODULES, type HunterBayModule, type ModuleId } from '../../src/content/trailer';
import { TERRAIN_BLAST } from '../../src/content/tuning';
import { NO_UPGRADES, type UpgradeGen } from '../../src/content/upgrades';
import { WEAPONS, withShell, type WeaponDef, type WeaponId } from '../../src/content/weapons';
import { battleWorldOptions } from '../../src/sim/battleSetup';
import { component, damageComponent, hullBox, IDLE_COMMAND, revealRadius, treadSets, type ArmorArc, type ComponentId, type PlayerCommand } from '../../src/sim/behemoth';
import { concealed } from '../../src/sim/concealment';
import { demoCommand } from '../../src/input/demoBot';
import { devExtract, devSappers } from '../../src/sim/dev';
import { spawnEnemy } from '../../src/sim/enemies';
import { aboard, onHull, sealed, type Enemy } from '../../src/sim/entities';
import type { SimEvent } from '../../src/sim/events';
import { frameRight } from '../../src/sim/frame';
import { closestInBox, distanceToBox, pointInBox, toBox } from '../../src/sim/math';
import { shootArc } from '../../src/sim/arc';
import { fireBurst, igniteEnemy, shootFlame } from '../../src/sim/fire';
import { coverProtection, damageEnemy, fireBeam, roundSpec, shotSpec, stepProjectiles } from '../../src/sim/projectiles';
import { shootRail } from '../../src/sim/rail';
import { newRun } from '../../src/sim/run';
import { hideWaiting, sapperMarks, sapperTargetKind, shieldFacing, shieldUp } from '../../src/sim/sappers';
import { mobileMix } from '../../src/sim/spawner';
import { blast } from '../../src/sim/trailer';
import { spawnProjectile } from '../../src/sim/weapons';
import { createWorld, stepWorld, type World } from '../../src/sim/world';

const OPTS = { seed: 1, frameWidth: 324, fieldRows: 21 };
const DEF = ENEMIES.sappers;
const S = DEF.sappers!;
const HULLS = Object.keys(CHASSIS) as ChassisId[];
const SHELL = roundSpec(WEAPONS.autocannon);
const HUNTERS = TRAILER_MODULES.hunterBay as HunterBayModule;
const BRAKE: Partial<PlayerCommand> = { throttle: -1 };

/** A hull on open ground with nothing else on the field and its autos off. */
function world(chassis: ChassisId = 'class2', bays: (ModuleId | null)[] = [], reactor?: UpgradeGen): World {
  const upgrades = reactor ? { grades: { reactor }, mods: {} } : NO_UPGRADES;
  const w = createWorld({ ...OPTS, behemoth: newRun(1, chassis, bays.length > 0 ? ['trailer'] : [], {}, bays, upgrades).behemoth });
  w.encounter.off = true;
  w.enemies.length = 0;
  w.behemoth.autoEnabled.fill(false);
  for (let c = 0; c < 200; c++) {
    for (let r = 0; r < w.terrain.rows; r++) {
      const t = w.terrain.tile(c, r);
      if (t) Object.assign(t, { mat: 'ground', state: 'intact', hp: 0 });
    }
  }
  return w;
}

function steps(w: World, n: number, cmd: Partial<PlayerCommand> = {}, log: SimEvent[] = []): SimEvent[] {
  for (let i = 0; i < n; i++) {
    stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y, ...cmd });
    log.push(...w.events);
    w.events.length = 0;
  }
  return log;
}

/** Steps until `done` (or `n` steps), returning the events. */
function until(w: World, done: (log: SimEvent[]) => boolean, n: number, cmd: Partial<PlayerCommand> = {}): SimEvent[] {
  const log: SimEvent[] = [];
  for (let i = 0; i < n && !done(log); i++) steps(w, 1, cmd, log);
  return log;
}

const has = (log: SimEvent[], type: SimEvent['type']) => log.some((ev) => ev.type === type);
const of = <T extends SimEvent['type']>(log: SimEvent[], type: T) => log.filter((ev): ev is Extract<SimEvent, { type: T }> => ev.type === type);

/** A team this far ahead of the hull's center and this far across its line, waiting there (already at its post, wherever the frame is). */
function team(w: World, ahead: number, across: number): Enemy {
  const e = spawnEnemy(w, 'sappers', w.behemoth.x + ahead, w.behemoth.y + across);
  e.ai.sap = { phase: 'wait', charge: true, t: 0, hx: 0, hy: 0, target: null };
  return e;
}
/** The team the dev lever just put down. */
const last = (w: World): Enemy => w.enemies[w.enemies.length - 1]!;
const phase = (e: Enemy) => e.ai.sap?.phase;
const hp = (w: World, id: ComponentId) => component(w.behemoth, id)!.hp;
const arcs = (w: World) => (Object.keys(w.behemoth.armor) as ArmorArc[]).map((a) => w.behemoth.armor[a].hp);
/** The hull braked to its slowest. */
function slow(w: World): World {
  steps(w, 60 * 4, BRAKE);
  return w;
}
/** A wood (standing forest, or `mat`) over these tiles ahead of the hull and across its line, in world units. */
function wood(w: World, ahead: [number, number], across: [number, number], mat: 'forest' | 'building' | 'ground' = 'forest'): void {
  const b = w.behemoth;
  const size = w.terrain.height / w.terrain.rows;
  for (let x = b.x + ahead[0]; x <= b.x + ahead[1]; x += size) {
    for (let y = b.y + across[0]; y <= b.y + across[1]; y += size) {
      const t = w.terrain.tile(Math.floor(x / size), Math.floor(y / size));
      if (t) Object.assign(t, { mat, state: 'intact', hp: mat === 'ground' ? 0 : MATERIALS[mat].maxHp });
    }
  }
}

describe('sappers: the unit', () => {
  it('is a team on foot with one charge and no gun: infantry, hiding in cover, crushed like any squad', () => {
    expect(DEF.id).toBe('sappers');
    expect(DEF.name).toBe('Sappers');
    expect(DEF.targetClass).toBe('infantry');
    expect(DEF.mobility).toBe('foot');
    expect(DEF.canHide).toBe(true);
    expect(DEF.obstacle).toBe(ENEMIES.infantry.obstacle);
    expect(DEF.weapon).toBeNull();
    expect(DEF.behavior.kind).toBe('ambusher');
    // The boarding speed is one number for every hull; the team sprints for the hull and walks otherwise.
    expect(S.boardSpeed).toBe(25);
    expect(DEF.maxSpeed).toBe(26);
    expect(S.walk).toBe(ENEMIES.infantry.maxSpeed);
  });

  it('is called out the first time it is met, in two lines, and listed with the field units', () => {
    expect(DEF.callout?.per).toBe('first');
    const lines = DEF.callout!.text.split('\n');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe('Sappers');
    expect(lines[1]).toMatch(/slow/i);
    expect(DEF.callout!.text).not.toContain('!');
    expect(RECOGNITION.find((g) => g.id === 'field')!.kinds).toContain('sappers');
    expect(kindName('sappers')).toBe('Sappers');
    expect(kindAdvice('sappers')).toBe(lines[1]);
  });

  it('is bought by every doctrine that fields infantry, at a fraction of its weight, and joins the last stand', () => {
    for (const id of DOCTRINE_IDS) {
      const mix = DOCTRINES[id].mix;
      expect((mix.sappers ?? 0) > 0, id).toBe((mix.infantry ?? 0) > 0);
      if (mix.sappers) expect(mix.sappers).toBeLessThan(mix.infantry! / 2);
    }
    expect(mobileMix(DOCTRINES.combined.mix).sappers).toBeGreaterThan(0);
  });

  it('is never in a run’s opening battle; later battles, and a practice mix, field it', () => {
    let later = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const run = newRun(seed);
      expect(battleWorldOptions(run, 324, 21).mix?.sappers, `seed ${seed}`).toBeUndefined();
      // Any doctrine on the opening battle: still none.
      for (const d of DOCTRINE_IDS) expect(battleWorldOptions(run, 324, 21, { doctrine: d }).mix?.sappers).toBeUndefined();
      expect(battleWorldOptions(run, 324, 21, { mix: { sappers: 1 } }).mix).toEqual({ sappers: 1 });
      run.battle = 1;
      for (const d of DOCTRINE_IDS) {
        const mix = battleWorldOptions(run, 324, 21, { doctrine: d }).mix!;
        expect((mix.sappers ?? 0) > 0, `${d} ${seed}`).toBe((mix.infantry ?? 0) > 0);
        if (mix.sappers) later++;
      }
    }
    expect(later).toBeGreaterThan(0);
  });
});

describe('sappers: boarding', () => {
  it('climb a hull moving slower than the boarding speed, and go aboard after the climb', () => {
    const w = slow(world());
    expect(w.behemoth.vx).toBeLessThan(S.boardSpeed);
    const e = team(w, 0, hullBox(w.behemoth).hw + 4);
    expect(has(until(w, (l) => has(l, 'sapperClimb'), 60 * 2, BRAKE), 'sapperClimb')).toBe(true);
    expect(onHull(e)).toBe(true);
    expect(aboard(e)).toBe(false);
    // The climb takes its time.
    const t0 = w.time;
    const log = until(w, (l) => has(l, 'boarded'), 60 * 4, BRAKE);
    expect(w.time - t0).toBeCloseTo(S.climb, 1);
    expect(of(log, 'boarded')[0]!.id).toBe(e.id);
    expect(aboard(e)).toBe(true);
    expect(sapperTargetKind(w.behemoth, e.ai.sap!.target!)).not.toBeNull();
  });

  it('leave a hull at cruise alone: nobody climbs', () => {
    const w = world();
    steps(w, 60);
    expect(w.behemoth.vx).toBeGreaterThan(S.boardSpeed);
    const e = team(w, 0, hullBox(w.behemoth).hw + 4);
    const log = steps(w, 60 * 3);
    expect(has(log, 'sapperClimb')).toBe(false);
    expect(onHull(e)).toBe(false);
    expect(e.alive).toBe(true);
  });

  it('fall away, alive and on the ground with the charge, when the hull passes the boarding speed mid-climb', () => {
    const w = slow(world());
    const e = team(w, 0, hullBox(w.behemoth).hw + 4);
    until(w, (l) => has(l, 'sapperClimb'), 60 * 2, BRAKE);
    expect(phase(e)).toBe('climb');
    // Nothing touches it while it climbs.
    expect(sealed(e)).toBe(true);
    damageEnemy(w, e, SHELL, 100, 'top');
    expect(e.hp).toBe(DEF.hp);
    w.behemoth.vx = S.boardSpeed + 1;
    const log = steps(w, 2, { throttle: 1 });
    expect(has(log, 'sapperFell')).toBe(true);
    expect(has(log, 'boarded')).toBe(false);
    expect(e.alive).toBe(true);
    expect(onHull(e)).toBe(false);
    expect(e.ai.sap!.charge).toBe(true);
    expect(distanceToBox(hullBox(w.behemoth), e.x, e.y)).toBeGreaterThan(DEF.radius);
    // Shaken off, it is on the ground again: anything hits it.
    expect(sealed(e)).toBe(false);
    damageEnemy(w, e, SHELL, 100, 'top');
    expect(e.alive).toBe(false);
  });

  it('a climbing team can’t be hurt: with the hull’s guns firing at it, it gets aboard', () => {
    const w = slow(world());
    w.behemoth.autoEnabled.fill(true);
    devSappers(w, 'climb');
    const e = last(w);
    damageEnemy(w, e, SHELL, 100, 'top');
    expect(e.hp).toBe(DEF.hp);
    const log = until(w, (l) => has(l, 'boarded'), 60 * 3, { ...BRAKE, aimX: e.x, aimY: e.y, fireMain: true, fireSecondary: true });
    expect(has(log, 'boarded')).toBe(true);
    expect(e.hp).toBe(DEF.hp);
  });

  it('board the Immobilized hull, from wherever they are', () => {
    const w = world();
    const b = w.behemoth;
    for (const t of treadSets(b)) damageComponent(b, t.id, 1e6, w.events, 'none');
    expect(b.immobilized).toBe(true);
    const e = team(w, 160, 90);
    const log = until(w, (l) => has(l, 'chargeSet'), 60 * 40);
    expect(of(log, 'boarded').map((ev) => ev.id)).toEqual([e.id]);
    expect(has(log, 'chargeSet')).toBe(true);
  });

  it('speeding up never shakes a team off once it is aboard: it sets its charge and jumps clear', () => {
    const w = world();
    devSappers(w, 'aboard', 'turret');
    const e = last(w);
    const log = until(w, (l) => has(l, 'sapperClear'), 60 * 20, { throttle: 1 });
    expect(w.behemoth.vx).toBeGreaterThan(S.boardSpeed * 2);
    expect(has(log, 'sapperFell')).toBe(false);
    expect(of(log, 'chargeSet')[0]).toMatchObject({ id: e.id, component: 'turret', fuse: S.fuse });
    // On the ground again, clear of the hull, a target like any squad.
    expect(onHull(e)).toBe(false);
    expect(sealed(e)).toBe(false);
    expect(distanceToBox(hullBox(w.behemoth), e.x, e.y)).toBeGreaterThanOrEqual(S.clear);
    expect(e.alive).toBe(true);
    damageEnemy(w, e, SHELL, 100, 'top');
    expect(e.alive).toBe(false);
  });

  it('a team has one charge: once it is set they never climb again', () => {
    const w = slow(world());
    devSappers(w, 'set');
    const e = last(w);
    expect(phase(e)).toBe('spent');
    expect(e.ai.sap!.charge).toBe(false);
    const log = steps(w, 60 * 12, BRAKE);
    expect(has(log, 'sapperClimb')).toBe(false);
    expect(of(log, 'chargeBlast')).toHaveLength(1);
  });

  it('pick the main gun most often, then a mount or the sensors, seldom the reactor, and nothing else', () => {
    // A hull with deck bays and a trailer in tow, and one mount shot away.
    const w = world('carrier', ['hunterBay', 'sentinelBay']);
    w.dev.frozen = true;
    const b = w.behemoth;
    const gone = b.hardpoints.find((h) => sapperTargetKind(b, h.slot.id) === 'mount')!;
    damageComponent(b, gone.slot.id, 1e6, w.events, 'none');
    const tally = { main: 0, mount: 0, sensors: 0, reactor: 0 };
    for (let i = 0; i < 600; i++) {
      devSappers(w, 'aboard');
      const target = last(w).ai.sap!.target!;
      expect(target).not.toBe(gone.slot.id);
      tally[sapperTargetKind(b, target)!]++;
      w.enemies.length = 0;
    }
    expect(tally.main).toBeGreaterThan(tally.mount);
    expect(tally.main).toBeGreaterThan(tally.sensors);
    expect(tally.mount).toBeGreaterThan(tally.reactor);
    expect(tally.sensors).toBeGreaterThan(tally.reactor);
    expect(tally.reactor).toBeGreaterThan(0);
    // Trailer parts, deck bays, and empty slots are not targets.
    for (const h of b.hardpoints) {
      if (h.slot.position === 'trailer' || h.slot.position === 'deck' || !h.weapon) expect(sapperTargetKind(b, h.slot.id), h.slot.id).toBeNull();
    }
    for (const id of ['trailer', 'treads', 'magazine', 'fireControl']) expect(sapperTargetKind(b, id)).toBeNull();
  });
});

describe('sappers: aboard', () => {
  it.each(['aboard', 'climb'] as const)('are out of reach of every weapon, blast, fire, and tread, and of their own side’s fire: %s', (state) => {
    const w = slow(world());
    w.behemoth.autoEnabled.fill(true);
    devSappers(w, state, 'reactor');
    const e = last(w);
    w.dev.frozen = true;
    expect(sealed(e)).toBe(true);
    // A beam, a slug, an arc, a flame through where they stand; a fireball on them; set alight.
    const from = { x: e.x - 30, y: e.y };
    fireBeam(w, WEAPONS.heavyLaser, from.x, from.y, 0);
    shootRail(w, WEAPONS.railgun, from.x, from.y, 0, { spreadMul: 0, slot: 'turret' });
    shootArc(w, WEAPONS.arcProjector, from.x, from.y, 0, { spreadMul: 0, slot: 'turret' });
    shootFlame(w, WEAPONS.flamethrower, e.x - 10, e.y, 0, 'flankL');
    fireBurst(w, e.x, e.y, 20, { dps: 50, duration: 3 });
    igniteEnemy(e, shotSpec(WEAPONS.flamethrower), { dps: 50, duration: 3 });
    damageEnemy(w, e, SHELL, 100, 'top');
    damageEnemy(w, e, SHELL, 100, 'splash');
    damageEnemy(w, e, SHELL, 100, 'top', 'trailer');
    damageEnemy(w, e, SHELL, 100, 'top', 'friendly');
    blast(w, e.x, e.y, 60, 500, 'blast');
    blast(w, e.x, e.y, 60, 500, 'hazard');
    // Rounds of both sides through where they stand: a shell, a missile, the enemy's cannon.
    for (const id of ['autocannon', 'heavyCannon', 'missileRack'] as WeaponId[]) {
      spawnProjectile(w, 'player', WEAPONS[id], e.x - 30, e.y, 0, { spreadMul: 0 });
    }
    spawnProjectile(w, 'enemy', WEAPONS[ENEMIES.heavyTank.weapon!], e.x + 60, e.y, Math.PI, { spreadMul: 0 });
    // The hull's own guns, aimed at them with the trigger down, and its autos on; the treads under them.
    const log = steps(w, 60 * 3, { ...BRAKE, aimX: e.x, aimY: e.y, fireMain: true, fireSecondary: true, fireMissile: true });
    expect(e.hp).toBe(DEF.hp);
    expect(e.alive).toBe(true);
    expect(pointInBox(hullBox(w.behemoth), e.x, e.y)).toBe(true);
    expect(has(log, 'enemyDestroyed')).toBe(false);
  });

  it('ride with the hull', () => {
    const w = world();
    devSappers(w, 'aboard', 'reactor');
    const e = last(w);
    w.dev.frozen = true;
    const at = toBox(hullBox(w.behemoth), e.x, e.y);
    steps(w, 60 * 3, { throttle: 1, steer: 1 });
    const now = toBox(hullBox(w.behemoth), e.x, e.y);
    expect(now.u).toBeCloseTo(at.u, 4);
    expect(now.v).toBeCloseTo(at.v, 4);
  });

  it('a hunter drone’s round is the one thing that reaches them: hunters take a boarder before any other prey, and its kill is a kill', () => {
    const w = slow(world('class2', ['hunterBay']));
    w.dev.frozen = true;
    // (The drones fly on the hull's Auto keys.)
    w.behemoth.autoEnabled.fill(true);
    // Prey on the ground, out where the hunters already are.
    const squad = spawnEnemy(w, 'infantry', w.behemoth.x + 90, w.behemoth.y + 60);
    squad.hp = 1e6;
    steps(w, 30, BRAKE);
    expect(w.drones).toHaveLength(HUNTERS.drones);
    expect(w.drones.every((d) => d.targetId === squad.id)).toBe(true);
    devSappers(w, 'aboard', 'reactor');
    const e = last(w);
    steps(w, 2, BRAKE);
    expect(w.drones.every((d) => d.targetId === e.id)).toBe(true);
    const armor = arcs(w);
    const drones = w.drones.map((d) => d.hp);
    const log = until(w, () => !e.alive, 60 * 20, BRAKE);
    expect(e.alive).toBe(false);
    expect(of(log, 'enemyDestroyed').find((ev) => ev.id === e.id)).toMatchObject({ enemy: 'sappers', cause: 'shot' });
    // Their rounds hit the boarder and nothing of the player's own.
    expect(arcs(w)).toEqual(armor);
    expect(w.drones.map((d) => d.hp)).toEqual(drones);
    expect(hp(w, 'reactor')).toBe(w.behemoth.reactor.max);
    // And back to the squad.
    steps(w, 5, BRAKE);
    expect(w.drones.every((d) => d.targetId === squad.id)).toBe(true);
  });

  it('a hunter drone leaves a climbing team be: it neither goes for it nor hurts it with a round, and takes it once it is aboard', () => {
    const w = slow(world('class2', ['hunterBay']));
    w.behemoth.autoEnabled.fill(true);
    const squad = spawnEnemy(w, 'infantry', w.behemoth.x + 90, w.behemoth.y + 60);
    squad.hp = 1e6;
    steps(w, 30, BRAKE);
    devSappers(w, 'climb');
    const e = last(w);
    w.dev.frozen = true;
    steps(w, 30, BRAKE);
    expect(w.drones.length).toBeGreaterThan(0);
    expect(w.drones.some((d) => d.targetId === e.id)).toBe(false);
    // A hunter's round straight through where it climbs.
    const p = spawnProjectile(w, 'player', WEAPONS.hunterGun, e.x - 20, e.y, 0, { spreadMul: 0 });
    p.hunter = true;
    steps(w, 30, BRAKE);
    expect(e.hp).toBe(DEF.hp);
    // Over the rail: now it is the hunters' first prey, and their rounds reach it.
    w.dev.frozen = false;
    until(w, (l) => has(l, 'boarded'), 60 * 3, BRAKE);
    expect(aboard(e)).toBe(true);
    steps(w, 2, BRAKE);
    expect(w.drones.every((d) => d.targetId === e.id)).toBe(true);
    until(w, () => !e.alive, 60 * 20, BRAKE);
    expect(e.alive).toBe(false);
  });

  it('killed before the charge is set, the team and the charge are gone', () => {
    const w = slow(world());
    devSappers(w, 'aboard', 'turret');
    const e = last(w);
    steps(w, 60, BRAKE);
    damageEnemy(w, e, SHELL, 100, 'top', 'shot', 'hunter');
    expect(e.alive).toBe(false);
    const log = steps(w, 60 * 20, BRAKE);
    expect(has(log, 'chargeSet')).toBe(false);
    expect(has(log, 'chargeBlast')).toBe(false);
    expect(w.hullCharges).toHaveLength(0);
    expect(hp(w, 'turret')).toBe(component(w.behemoth, 'turret')!.max);
  });

  it('once set, the charge goes off whatever becomes of the team', () => {
    const w = slow(world());
    devSappers(w, 'set', 'turret');
    damageEnemy(w, last(w), SHELL, 100, 'top');
    expect(last(w).alive).toBe(false);
    const log = steps(w, Math.ceil(S.fuse * 60) + 2, BRAKE);
    expect(of(log, 'chargeBlast')).toHaveLength(1);
    expect(hp(w, 'turret')).toBe(component(w.behemoth, 'turret')!.max * (1 - S.mainShare));
  });

  it('go up with the hull when the reactor does, and a set charge with them', () => {
    const w = slow(world());
    devSappers(w, 'aboard', 'turret');
    const e = last(w);
    devSappers(w, 'set', 'prow');
    damageComponent(w.behemoth, 'reactor', 1e6, w.events, 'none');
    const log = until(w, () => w.behemoth.destroyed, 60 * 10, BRAKE);
    steps(w, 60 * 6, BRAKE, log);
    expect(w.behemoth.destroyed).toBe(true);
    expect(of(log, 'enemyDestroyed').find((ev) => ev.id === e.id)).toMatchObject({ enemy: 'sappers', cause: 'blast' });
    expect(w.hullCharges).toHaveLength(0);
    expect(has(log, 'chargeBlast')).toBe(false);
  });

  it('with the battle won nothing more is set or goes off', () => {
    const w = slow(world());
    devSappers(w, 'aboard', 'turret');
    devSappers(w, 'set', 'prow');
    devSappers(w, 'laid');
    devExtract(w);
    w.events.length = 0;
    const log = steps(w, 60 * 20, BRAKE);
    expect(w.extractedAt).not.toBeNull();
    expect(has(log, 'chargeSet') || has(log, 'chargeBlast') || has(log, 'chargeFired')).toBe(false);
    expect(hp(w, 'prow')).toBe(component(w.behemoth, 'prow')!.max);
  });

  it('the autopilot never aims at a team aboard', () => {
    const w = slow(world());
    w.behemoth.autoEnabled.fill(true);
    w.dev.frozen = true;
    devSappers(w, 'aboard', 'reactor');
    const e = last(w);
    for (let i = 0; i < 60 * 3; i++) {
      const cmd = demoCommand(w);
      expect(cmd.fireMain || cmd.fireSecondary || cmd.fireMissile).toBe(false);
      expect(Math.hypot(cmd.aimX - e.x, cmd.aimY - e.y)).toBeGreaterThan(DEF.radius);
      stepWorld(w, cmd);
      expect(w.events.some((ev) => ev.type === 'fire' && ev.owner === 'player')).toBe(false);
      w.events.length = 0;
    }
    expect(e.hp).toBe(DEF.hp);
    // On the ground it is a target like any other.
    const g = team(w, 70, 60);
    for (let i = 0; i < 60 * 5 && g.alive; i++) {
      stepWorld(w, demoCommand(w));
      w.events.length = 0;
    }
    expect(g.alive).toBe(false);
  });

  it('marks what it is working on for the schematic: the charge being set, then its fuse', () => {
    const w = slow(world());
    expect(sapperMarks(w)).toEqual([]);
    devSappers(w, 'aboard', 'turret');
    expect(sapperMarks(w)).toEqual([{ component: 'turret', setting: 0 }]);
    until(w, () => phase(last(w)) === 'set', 60 * 10, BRAKE);
    steps(w, Math.round((S.set * 60) / 2), BRAKE);
    const mark = sapperMarks(w)[0] as { component: string; setting: number };
    expect(mark.component).toBe('turret');
    expect(mark.setting).toBeGreaterThan(0.4);
    expect(mark.setting).toBeLessThan(0.6);
    until(w, (l) => has(l, 'chargeSet'), 60 * 10, BRAKE);
    const set = sapperMarks(w);
    expect(set).toHaveLength(1);
    expect(set[0]).toMatchObject({ component: 'turret' });
    expect((set[0] as { fuse: number }).fuse).toBeGreaterThan(0.9);
    steps(w, Math.round((S.fuse * 60) / 2), BRAKE);
    expect((sapperMarks(w)[0] as { fuse: number }).fuse).toBeCloseTo(0.5, 1);
    steps(w, Math.round((S.fuse * 60) / 2) + 5, BRAKE);
    expect(sapperMarks(w)).toEqual([]);
  });
});

describe('sappers: the charge on the hull', () => {
  it('strikes its component directly, past the armor: a small mount wrecked, about half of a main turret', () => {
    for (const hull of HULLS) {
      const probe = world(hull);
      const ids: ComponentId[] = [...probe.behemoth.hardpoints.map((h) => h.slot.id), 'sensors', 'reactor'];
      for (const id of ids) {
        const kind = sapperTargetKind(probe.behemoth, id);
        if (!kind) continue;
        const w = world(hull);
        const before = hp(w, id);
        const armor = arcs(w);
        const others = ids.filter((o) => o !== id).map((o) => hp(w, o));
        expect(devSappers(w, 'set', id)).toBe(`Charge set on ${id}, ${S.fuse} s`);
        const log = steps(w, Math.ceil(S.fuse * 60) + 2);
        const left = Math.max(0, before - (kind === 'main' ? before * S.mainShare : S.damage[kind]));
        expect(hp(w, id), `${hull} ${id}`).toBeCloseTo(left);
        expect(arcs(w), `${hull} ${id}`).toEqual(armor);
        expect(ids.filter((o) => o !== id).map((o) => hp(w, o))).toEqual(others);
        expect(of(log, 'chargeBlast')).toEqual([expect.objectContaining({ component: id, destroyed: left === 0 })]);
        if (kind === 'mount' && w.behemoth.hardpoints.find((h) => h.slot.id === id)!.slot.size === 'S') expect(left, `${hull} ${id}`).toBe(0);
        if (kind === 'main') expect(left / before).toBe(0.5);
      }
    }
  });

  it('never destroys a healthy reactor on its own: every hull, every grade', () => {
    for (const hull of HULLS) {
      for (const grade of [undefined, 2, 3] as const) {
        const w = world(hull, [], grade);
        const b = w.behemoth;
        devSappers(w, 'set', 'reactor');
        const log = steps(w, Math.ceil(S.fuse * 60) + 2);
        expect(of(log, 'chargeBlast')).toHaveLength(1);
        expect(b.reactor.hp, `${hull} gen ${grade ?? 1}`).toBeGreaterThan(b.reactor.max * b.chassis.reactor.criticalAt);
        expect(b.destroyed).toBe(false);
        expect(has(log, 'reactorCritical')).toBe(false);
      }
    }
  });
});

describe('sappers: the charge on the ground', () => {
  it('is laid on the line of a hull too fast to board, and fired by hand when the hull is over it', () => {
    const w = world();
    steps(w, 60);
    const b = w.behemoth;
    const e = team(w, 220, 40);
    const log = until(w, (l) => has(l, 'chargeFired'), 60 * 12);
    expect(has(log, 'sapperClimb')).toBe(false);
    const laid = of(log, 'chargeLaid')[0]!;
    expect(laid.id).toBe(e.id);
    expect(Math.abs(laid.y - b.y)).toBeLessThanOrEqual(DEF.radius + 1);
    const fired = of(log, 'chargeFired')[0]!;
    expect(fired).toMatchObject({ charge: laid.charge, by: 'hand', radius: S.ground.radius });
    expect(pointInBox(hullBox(b), fired.x, fired.y)).toBe(true);
    // The team is back from it, alive; the treads took it as they take a mine, harder.
    expect(e.alive).toBe(true);
    expect(Math.hypot(e.x - fired.x, e.y - fired.y)).toBeGreaterThan(S.ground.radius);
    expect(b.treads.max - b.treads.hp).toBeCloseTo(S.ground.damage * TERRAIN_BLAST.under);
    expect(S.ground.damage).toBeGreaterThan(30);
    steps(w, 1);
    expect(w.charges).toHaveLength(0);
    expect(phase(e)).toBe('spent');
  });

  it("is called (the banner and the radio) only the first time in a battle; a later one shows by its mark alone; a new battle calls its first again", () => {
    for (const battle of [world(), world()]) {
      steps(battle, 60);
      devSappers(battle, 'laid');
      const first = of(battle.events, 'chargeLaid');
      battle.events.length = 0;
      devSappers(battle, 'laid');
      const second = of(battle.events, 'chargeLaid');
      expect(first).toHaveLength(1);
      expect(first[0]!.first).toBe(true);
      expect(second).toHaveLength(1);
      expect(second[0]!.first).toBeUndefined();
      // Both lie marked on the ground.
      expect(battle.charges.filter((c) => c.alive && !c.dead)).toHaveLength(2);
    }
  });

  it('is not fired while the hull is beside it, only over it', () => {
    const w = world();
    steps(w, 60);
    devSappers(w, 'laid');
    const charge = w.charges[0]!;
    // The hull swings wide of it.
    const log = until(w, () => w.behemoth.x - charge.x > 80, 60 * 20, { steer: 1 });
    expect(Math.abs(w.behemoth.y - charge.y)).toBeGreaterThan(hullBox(w.behemoth).hw);
    expect(has(log, 'chargeFired')).toBe(false);
    expect(w.behemoth.treads.hp).toBe(w.behemoth.treads.max);
  });

  it('goes off where it lies when a round of the player’s reaches it, hurting a team near it', () => {
    const w = world();
    steps(w, 60);
    expect(devSappers(w, 'laid')).toMatch(/^Charge laid \d+ ahead$/);
    const e = last(w);
    const charge = w.charges[0]!;
    expect(charge).toMatchObject({ team: e.id, dead: false, off: null });
    // An enemy round does nothing to it.
    spawnProjectile(w, 'enemy', WEAPONS[ENEMIES.heavyTank.weapon!], charge.x + 40, charge.y, Math.PI, { spreadMul: 0 });
    expect(has(steps(w, 10), 'chargeFired')).toBe(false);
    spawnProjectile(w, 'player', WEAPONS.autocannon, charge.x - 40, charge.y, 0, { spreadMul: 0 });
    const log = until(w, (l) => has(l, 'chargeFired'), 60);
    expect(of(log, 'chargeFired')[0]).toMatchObject({ charge: charge.id, by: 'shot' });
    // The team hadn't got clear of it yet.
    expect(e.alive).toBe(false);
    expect(of(log, 'enemyDestroyed')[0]).toMatchObject({ id: e.id, enemy: 'sappers' });
    expect(w.behemoth.treads.hp).toBe(w.behemoth.treads.max);
  });

  it('is dead with its team: it never goes off, driven over or shot', () => {
    const w = world();
    steps(w, 60);
    devSappers(w, 'laid');
    const charge = w.charges[0]!;
    damageEnemy(w, last(w), SHELL, 100, 'top');
    const log = steps(w, 2);
    expect(of(log, 'chargeDead')).toEqual([expect.objectContaining({ charge: charge.id })]);
    expect(charge.dead).toBe(true);
    spawnProjectile(w, 'player', WEAPONS.autocannon, charge.x - 40, charge.y, 0, { spreadMul: 0 });
    steps(w, 60 * 8, {}, log);
    expect(w.behemoth.x).toBeGreaterThan(charge.x);
    expect(has(log, 'chargeFired')).toBe(false);
    expect(w.behemoth.treads.hp).toBe(w.behemoth.treads.max);
  });

  it('a team shot while it still carries the charge takes it with it', () => {
    const w = world();
    steps(w, 60);
    const e = team(w, 220, 40);
    until(w, () => phase(e) === 'lay', 60 * 6);
    expect(phase(e)).toBe('lay');
    damageEnemy(w, e, SHELL, 100, 'top');
    const log = steps(w, 60 * 8);
    expect(has(log, 'chargeLaid')).toBe(false);
    expect(has(log, 'chargeFired')).toBe(false);
    expect(w.charges).toHaveLength(0);
  });
});

describe('sappers: waiting in cover', () => {
  it('hide in a wood as infantry do: unseen and not shot at, holding still', () => {
    const w = world();
    w.behemoth.autoEnabled.fill(true);
    wood(w, [280, 340], [48, 96]);
    const e = team(w, 310, 70);
    const squad = spawnEnemy(w, 'infantry', e.x, e.y);
    expect(concealed(w, e)).toBe(true);
    expect(concealed(w, e)).toBe(concealed(w, squad));
    squad.alive = false;
    const log = steps(w, 60 * 2, BRAKE);
    expect(e.hidden).toBe(true);
    expect(phase(e)).toBe('wait');
    // It holds still in the trees, and nothing of the hull's fires at it.
    expect(w.terrain.concealsAt(e.x, e.y)).toBe(true);
    expect(log.some((ev) => ev.type === 'fire' && ev.owner === 'player')).toBe(false);
  });

  it('are not found by the hull\u2019s sensors, as other hidden troops are: a hull passing close by sees and shoots nothing', () => {
    // Too far ahead of a fast hull to run for it yet, and well inside the sensors' reach of a squad.
    const w = world('class2', ['hunterBay']);
    steps(w, 60);
    w.behemoth.autoEnabled.fill(true);
    wood(w, [40, 200], [32, 64]);
    const e = team(w, 60, 48);
    const squad = spawnEnemy(w, 'infantry', e.x + 16, e.y);
    w.dev.frozen = true;
    expect(Math.hypot(e.x - w.behemoth.x, e.y - w.behemoth.y)).toBeLessThan(revealRadius(w.behemoth));
    const log = steps(w, 2);
    // The squad beside it is found as it always was; the team is not.
    expect(concealed(w, squad)).toBe(false);
    expect(squad.hidden).toBe(false);
    expect(e.hidden).toBe(true);
    squad.alive = false;
    // The hull drives right by with its Auto guns on, hunters out, and the autopilot at the triggers: nothing fires.
    for (let i = 0; i < 60 * 3; i++) {
      stepWorld(w, { ...demoCommand(w), throttle: 0, steer: 0 });
      log.push(...w.events);
      w.events.length = 0;
      expect(e.hidden).toBe(true);
    }
    expect(w.behemoth.x).toBeGreaterThan(e.x);
    expect(log.some((ev) => ev.type === 'fire' && ev.owner === 'player')).toBe(false);
    expect(w.drones).toHaveLength(0);
    expect(e.hp).toBe(DEF.hp);
  });

  it('are given away by a hit, by losing the trees over them, and by breaking cover', () => {
    const near = () => {
      const w = slow(world());
      wood(w, [40, 200], [32, 64]);
      const e = team(w, 150, 48);
      steps(w, 2, BRAKE);
      expect(e.hidden).toBe(true);
      return { w, e };
    };
    // A hit (a stray round, a blast) shows them for a while.
    const hit = near();
    hit.e.hp = 1e6;
    damageEnemy(hit.w, hit.e, SHELL, 1, 'splash');
    steps(hit.w, 1, BRAKE);
    expect(hit.e.hidden).toBe(false);
    // The wood cut down or burned off them.
    const bare = near();
    wood(bare.w, [40, 200], [32, 64], 'ground');
    steps(bare.w, 1, BRAKE);
    expect(bare.e.hidden).toBe(false);
    // Breaking cover: unseen while they run through the trees, seen the moment they are out of them.
    const run = near();
    until(run.w, () => phase(run.e) !== 'wait', 60 * 20, BRAKE);
    expect(phase(run.e)).toBe('board');
    let inTrees = 0;
    for (let i = 0; i < 60 * 5 && phase(run.e) === 'board'; i++) {
      steps(run.w, 1, BRAKE);
      if (phase(run.e) !== 'board') break;
      const trees = run.w.terrain.concealsAt(run.e.x, run.e.y);
      expect(run.e.hidden).toBe(trees);
      if (trees) inTrees++;
    }
    expect(inTrees).toBeGreaterThan(0);
    // At the hull's side, climbing, they are in plain sight whatever they are standing over.
    expect(phase(run.e)).toBe('climb');
    steps(run.w, 1, BRAKE);
    expect(run.e.hidden).toBe(false);
    // And with the charge gone they hide only as any troops do.
    const spent = near();
    spent.e.ai.sap!.charge = false;
    spent.e.ai.sap!.phase = 'spent';
    spent.w.dev.frozen = true;
    steps(spent.w, 1, BRAKE);
    expect(spent.e.hidden).toBe(concealed(spent.w, spent.e));
  });

  it('fielded ahead of the frame, take their post in the wood nearest the hull\u2019s line; infantry stay where they were put', () => {
    const w = world();
    const b = w.behemoth;
    const edge = frameRight(w.frame) - b.x;
    // A wood far off the line, where they are put; one beside the line; and one on the line itself.
    wood(w, [edge + 60, edge + 100], [112, 144]);
    wood(w, [edge + 30, edge + 70], [48, 80]);
    wood(w, [edge + 100, edge + 140], [-8, 8]);
    const e = spawnEnemy(w, 'sappers', b.x + edge + 80, b.y + 128);
    const squad = spawnEnemy(w, 'infantry', b.x + edge + 80, b.y + 128);
    const was = { x: squad.x, y: squad.y };
    steps(w, 1);
    const lat = Math.abs(e.y - b.y);
    expect(lat).toBeGreaterThanOrEqual(hullBox(b).hw + 10);
    expect(lat).toBeLessThan(64);
    expect(e.x).toBeGreaterThan(frameRight(w.frame));
    expect(w.terrain.concealsAt(e.x, e.y)).toBe(true);
    expect(e.hidden).toBe(true);
    expect(Math.hypot(squad.x - was.x, squad.y - was.y)).toBeLessThan(1);
    // And there it stays until the hull comes.
    const at = { x: e.x, y: e.y };
    steps(w, 60 * 2);
    expect(phase(e)).toBe('wait');
    expect(Math.hypot(e.x - at.x, e.y - at.y)).toBeLessThan(8);
    // From there its run reaches the hull: the charge goes down on its line and off under it.
    const log = until(w, (l) => has(l, 'chargeFired'), 60 * 20);
    expect(of(log, 'chargeLaid').map((ev) => ev.id)).toEqual([e.id]);
    expect(of(log, 'chargeFired')[0]).toMatchObject({ by: 'hand' });
  });

  it('take a wood before a building, a building when there is no wood, and stay put with no cover their run could reach the hull from', () => {
    const post = (set: (w: World, edge: number) => void) => {
      const w = world();
      const edge = frameRight(w.frame) - w.behemoth.x;
      set(w, edge);
      const e = spawnEnemy(w, 'sappers', w.behemoth.x + edge + 80, w.behemoth.y + 150);
      steps(w, 1);
      return { w, e, lat: Math.abs(e.y - w.behemoth.y) };
    };
    const tile = (r: { w: World; e: Enemy }) => r.w.terrain.tile(Math.floor(r.e.x / r.w.terrain.tileSize), Math.floor(r.e.y / r.w.terrain.tileSize))!.mat;
    // A building nearer the line than the wood: the wood all the same.
    const both = post((w, edge) => {
      wood(w, [edge + 40, edge + 60], [32, 48], 'building');
      wood(w, [edge + 90, edge + 120], [80, 100]);
    });
    expect(tile(both)).toBe('forest');
    const built = post((w, edge) => wood(w, [edge + 40, edge + 60], [32, 48], 'building'));
    expect(tile(built)).toBe('building');
    expect(built.e.hidden).toBe(true);
    // Only a wood out at the field's edge, further than its run: it stays where it was put.
    const far = post((w, edge) => wood(w, [edge + 40, edge + 120], [144, 160]));
    expect(far.lat).toBeCloseTo(150, 0);
    // Put down on screen it is not moved: it walks, as before.
    const w = world();
    wood(w, [140, 180], [48, 80]);
    const seen = spawnEnemy(w, 'sappers', w.behemoth.x + 100, w.behemoth.y + 120);
    steps(w, 1);
    expect(Math.hypot(seen.x - (w.behemoth.x + 100), seen.y - (w.behemoth.y + 120))).toBeLessThan(40);
  });

  it('make for a wood in reach to wait in, rather than open ground', () => {
    const w = world();
    wood(w, [300, 340], [64, 96]);
    const e = team(w, 280, 60);
    expect(w.terrain.concealsAt(e.x, e.y)).toBe(false);
    steps(w, 60 * 3, BRAKE);
    expect(phase(e)).toBe('wait');
    expect(w.terrain.concealsAt(e.x, e.y)).toBe(true);
  });

  it('break cover for a slow hull only when the sprint will bring them to its side, and get aboard', () => {
    const w = slow(world());
    wood(w, [280, 340], [48, 96]);
    const e = team(w, 310, 64);
    const log: SimEvent[] = [];
    let broke: number | null = null;
    for (let i = 0; i < 60 * 40 && !has(log, 'boarded'); i++) {
      steps(w, 1, BRAKE, log);
      if (broke === null && phase(e) !== 'wait') broke = toBox(hullBox(w.behemoth), e.x, e.y).u;
      // Until then it is still in the trees.
      if (broke === null) expect(w.terrain.concealsAt(e.x, e.y)).toBe(true);
    }
    // Not from far off: the hull was nearly level with them.
    expect(broke).not.toBeNull();
    expect(broke!).toBeLessThan(hullBox(w.behemoth).hl + S.boardSpeed * 3);
    expect(broke!).toBeGreaterThan(0);
    expect(of(log, 'boarded').map((ev) => ev.id)).toEqual([e.id]);
  });

  it('break cover for a fast hull when the charge can be on its line in time, and not before', () => {
    const w = world();
    steps(w, 60);
    wood(w, [380, 440], [48, 96]);
    const e = team(w, 410, 64);
    const b = w.behemoth;
    const log: SimEvent[] = [];
    let lead: number | null = null;
    for (let i = 0; i < 60 * 20 && !has(log, 'chargeFired'); i++) {
      steps(w, 1, {}, log);
      if (lead === null && phase(e) !== 'wait') lead = (toBox(hullBox(b), e.x, e.y).u - hullBox(b).hl) / b.vx;
      if (lead === null) expect(w.terrain.concealsAt(e.x, e.y)).toBe(true);
    }
    // The run onto the line, the laying, and the warning it leaves: no sooner than that.
    const run = 64 / DEF.maxSpeed + S.ground.lay;
    expect(lead).not.toBeNull();
    expect(lead!).toBeLessThanOrEqual(run + S.ground.warn + 0.2);
    expect(lead!).toBeGreaterThan(run);
    expect(of(log, 'chargeFired')[0]).toMatchObject({ by: 'hand' });
  });

  it('let a hull go by that will pass out of reach: a fast one too far off its line, a slow one already past', () => {
    for (const [cmd, ahead] of [[{}, 240], [BRAKE, -160]] as const) {
      const w = world();
      steps(w, 60 * 4, cmd);
      wood(w, [ahead - 40, ahead + 40], [128, 160]);
      const e = team(w, ahead, 144);
      const log: SimEvent[] = [];
      for (let i = 0; i < 60 * 30 && toBox(hullBox(w.behemoth), e.x, e.y).u > -300; i++) {
        steps(w, 1, cmd, log);
        expect(phase(e)).toBe('wait');
        expect(w.terrain.concealsAt(e.x, e.y)).toBe(true);
      }
      expect(toBox(hullBox(w.behemoth), e.x, e.y).u).toBeLessThanOrEqual(-300);
      expect(has(log, 'chargeLaid') || has(log, 'sapperClimb')).toBe(false);
      expect(e.ai.sap!.charge).toBe(true);
    }
  });
});

describe('sappers: the shield bearer', () => {
  /** A team on open ground this far ahead of the hull and across its line, running the way `heading` points, with hit points to spare. */
  function running(w: World, ahead: number, across: number, heading: number): Enemy {
    const e = team(w, ahead, across);
    Object.assign(e.ai.sap!, { phase: 'board' });
    e.heading = heading;
    e.hp = 1000;
    return e;
  }
  /** What one round of `weapon`, fired from (x, y) straight at the team, takes off it; `log` gets the events. */
  function hit(w: World, e: Enemy, weapon: WeaponDef, x: number, y: number, log: SimEvent[] = []): number {
    const before = e.hp;
    spawnProjectile(w, 'player', weapon, x, y, Math.atan2(e.y - y, e.x - x), { spreadMul: 0 });
    for (let i = 0; i < 60 && w.projectiles.some((p) => p.alive); i++) {
      stepProjectiles(w, 1 / 60);
      log.push(...w.events);
      w.events.length = 0;
    }
    return before - e.hp;
  }
  /** (x, y) `d` from the team, the way `angle` points. */
  const off = (e: Enemy, angle: number, d = 40) => [e.x + Math.cos(angle) * d, e.y + Math.sin(angle) * d] as const;
  /** A point on the hull, `u` along it and `v` across it from its middle. */
  const onHullAt = (w: World, u: number, v: number) => {
    const b = w.behemoth;
    const c = Math.cos(b.heading);
    const s = Math.sin(b.heading);
    return [b.x + u * c - v * s, b.y + u * s + v * c] as const;
  };
  /** The share of a weapon's bullet that gets through the shield when it meets it: an M gun's, or the small guns'. */
  const through = (weapon: WeaponDef) => (weapon.size === 'M' ? S.shield.medium : S.shield.small);
  const full = (weapon: WeaponDef) => {
    const spec = roundSpec(weapon);
    return spec.damage * (spec.vs?.infantry ?? 1);
  };
  /** The way from the team to the hull's middle. */
  const toHull = (w: World, e: Enemy) => Math.atan2(w.behemoth.y - e.y, w.behemoth.x - e.x);
  const HULL_ARMS: WeaponDef[] = [WEAPONS.apGuns, WEAPONS.rotaryGun, WEAPONS.autocannon];
  const SMALL_ARMS: WeaponDef[] = [...HULL_ARMS, WEAPONS.hunterGun];
  /** Running straight across the hull's path, to its right. */
  const ACROSS = Math.PI / 2;

  it('a team running across the hull’s front takes a tenth of a small gun’s bullet and a quarter of a medium gun’s from the hull, and it rings off the shield', () => {
    expect(S.shield).toEqual({ small: 0.1, medium: 0.25 });
    expect(HULL_ARMS.map(through)).toEqual([0.1, 0.25, 0.25]);
    // A hunter drone's gun has no size: it goes with the small guns.
    expect(through(WEAPONS.hunterGun)).toBe(0.1);
    for (const weapon of HULL_ARMS) {
      for (const [u, v] of [[20, 10], [0, -10], [-25, 0]]) {
        const w = world();
        const e = running(w, 70, 40, ACROSS);
        const log: SimEvent[] = [];
        expect(hit(w, e, weapon, ...onHullAt(w, u!, v!), log)).toBeCloseTo(full(weapon) * through(weapon), 6);
        expect(has(log, 'shieldBlock')).toBe(true);
        expect(has(log, 'impact')).toBe(false);
      }
    }
  });

  it('faces the hull whichever way the team runs: at it, away from it, along it', () => {
    for (const heading of [Math.PI, 0, -ACROSS, Math.PI * 0.75]) {
      const w = world();
      const e = running(w, 70, 40, heading);
      expect(hit(w, e, WEAPONS.autocannon, ...onHullAt(w, 10, 5))).toBeCloseTo(full(WEAPONS.autocannon) * through(WEAPONS.autocannon), 6);
    }
  });

  it('a long hull close by: a round from its far end meets the shield too', () => {
    const w = world('dreadnought');
    const box = hullBox(w.behemoth);
    // Pacing the hull at its side, near the nose, as a team closing to climb does.
    const e = running(w, box.hl - 4, box.hw + 9, 0);
    for (const weapon of HULL_ARMS) {
      for (const u of [-box.hl + 3, -box.hl / 2]) {
        expect(hit(w, e, weapon, ...onHullAt(w, u, box.hw - 6))).toBeCloseTo(full(weapon) * through(weapon), 6);
        e.hp = 1000;
      }
    }
    // Grazing, with the guns' spread (doubled): every round from the far end that hits rings off the shield.
    for (let i = 0; i < 200; i++) {
      const [x, y] = onHullAt(w, -box.hl + 3, box.hw - 2);
      spawnProjectile(w, 'player', WEAPONS.apGuns, x, y, Math.atan2(e.y - y, e.x - x), { spreadMul: 2 });
    }
    const log: SimEvent[] = [];
    for (let i = 0; i < 60; i++) {
      stepProjectiles(w, 1 / 60);
      log.push(...w.events);
      w.events.length = 0;
    }
    const rang = of(log, 'shieldBlock').length;
    expect(rang).toBeGreaterThan(20);
    expect(1000 - e.hp).toBeCloseTo(rang * full(WEAPONS.apGuns) * through(WEAPONS.apGuns), 6);
  });

  it('a bullet from the far side of the team, or from beside it, gets past: full damage', () => {
    for (const weapon of SMALL_ARMS) {
      for (const turn of [Math.PI, Math.PI * 0.6, -Math.PI * 0.6]) {
        const w = world();
        const e = running(w, 70, 40, ACROSS);
        const log: SimEvent[] = [];
        expect(hit(w, e, weapon, ...off(e, toHull(w, e) + turn), log)).toBeCloseTo(full(weapon), 6);
        expect(has(log, 'shieldBlock')).toBe(false);
      }
    }
  });

  it('a hunter drone’s round meets it only from the hull’s side of the team', () => {
    const met = through(WEAPONS.hunterGun);
    for (const [turn, share] of [[0, met], [0.4 * Math.PI, met], [-0.4 * Math.PI, met], [0.6 * Math.PI, 1], [Math.PI, 1]] as const) {
      const w = world();
      const e = running(w, 70, 40, ACROSS);
      const at = closestInBox(hullBox(w.behemoth), e.x, e.y);
      expect(hit(w, e, WEAPONS.hunterGun, ...off(e, Math.atan2(at.y - e.y, at.x - e.x) + turn, 30))).toBeCloseTo(full(WEAPONS.hunterGun) * share, 6);
    }
  });

  it('is up the whole run: onto the hull’s line, falling back, and with the charge gone', () => {
    for (const phase of ['lay', 'stand', 'spent'] as const) {
      const w = world();
      const e = running(w, 70, 40, -ACROSS);
      Object.assign(e.ai.sap!, { phase, charge: phase === 'lay' });
      expect(hit(w, e, WEAPONS.autocannon, ...onHullAt(w, 10, 0))).toBeCloseTo(full(WEAPONS.autocannon) * through(WEAPONS.autocannon), 6);
    }
  });

  it('is not up for a team hidden in the trees: full damage from the hull', () => {
    for (const weapon of [WEAPONS.rotaryGun, WEAPONS.autocannon]) {
      const w = world();
      wood(w, [50, 90], [20, 60]);
      const e = team(w, 70, 40);
      e.hp = 1000;
      hideWaiting(w);
      expect(e.hidden).toBe(true);
      expect(hit(w, e, weapon, ...onHullAt(w, 10, 5))).toBeCloseTo(full(weapon) * (1 - coverProtection(w, e)), 6);
    }
  });

  it('is not up on the hull’s side, where nothing reaches the team anyway', () => {
    for (const weapon of [WEAPONS.rotaryGun, WEAPONS.autocannon]) {
      const w = slow(world());
      w.dev.frozen = true;
      devSappers(w, 'climb');
      const e = last(w);
      expect(shieldUp(e)).toBe(false);
      expect(hit(w, e, weapon, ...off(e, w.behemoth.heading))).toBe(0);
    }
  });

  it('stops none of a cannon shell, a missile, or a blast from the hull', () => {
    const cannon = WEAPONS.heavyCannon;
    for (const weapon of [cannon, withShell(cannon, 'ap'), WEAPONS.titanCannon, WEAPONS.missileRack, WEAPONS.bunkerBuster]) {
      const w = world();
      const e = running(w, 70, 40, ACROSS);
      const log: SimEvent[] = [];
      expect(hit(w, e, weapon, ...onHullAt(w, 0, 0), log)).toBeCloseTo(full(weapon), 6);
      expect(has(log, 'shieldBlock')).toBe(false);
    }
    // A canister's pellets are a main gun's: every one that hits does its full share.
    const w = world();
    const e = running(w, 70, 40, ACROSS);
    const pellet = full(withShell(cannon, 'canister'));
    const dealt = hit(w, e, withShell(cannon, 'canister'), ...onHullAt(w, 0, 0));
    expect(dealt).toBeGreaterThan(0);
    expect(dealt / pellet).toBeCloseTo(Math.round(dealt / pellet), 6);
    // A blast between the team and the hull takes as much off it as one beyond it.
    const blastAt = (turn: number) => {
      const w = world();
      const e = running(w, 70, 40, ACROSS);
      blast(w, ...off(e, toHull(w, e) + turn, 10), 30, 40, 'blast');
      return 1000 - e.hp;
    };
    expect(blastAt(0)).toBeGreaterThan(0);
    expect(blastAt(0)).toBe(blastAt(Math.PI));
  });

  it('turns to the hull for the drawing too: wherever the team is, its shield faces the nearest of the hull', () => {
    const w = world();
    const b = w.behemoth;
    const box = hullBox(b);
    expect(shieldFacing(w, running(w, 70, 0, ACROSS))).toBeCloseTo(Math.PI + b.heading, 6);
    expect(shieldFacing(w, running(w, 0, 40, 0))).toBeCloseTo(b.heading - Math.PI / 2, 6);
    const e = running(w, 70, 40, 0);
    expect(shieldUp(e)).toBe(true);
    const at = closestInBox(box, e.x, e.y);
    expect(shieldFacing(w, e)).toBeCloseTo(Math.atan2(at.y - e.y, at.x - e.x), 6);
    e.hidden = true;
    expect(shieldUp(e)).toBe(false);
  });
});

describe('sappers: the dev lever and the whole battle', () => {
  it('devSappers puts a team in each state on every hull', () => {
    for (const hull of HULLS) {
      const w = world(hull);
      w.dev.frozen = true;
      const b = w.behemoth;
      expect(devSappers(w, 'climb')).toBe('Sappers climbing the hull');
      expect(phase(last(w))).toBe('climb');
      expect(onHull(last(w))).toBe(true);
      expect(aboard(last(w))).toBe(false);

      const main = b.hardpoints.find((h) => sapperTargetKind(b, h.slot.id) === 'main')!.slot.id;
      expect(devSappers(w, 'aboard', main)).toBe(`Sappers aboard, going for ${main}`);
      expect(aboard(last(w))).toBe(true);
      expect(devSappers(w, 'aboard')).toMatch(/^Sappers aboard, going for \w+$/);
      expect(sapperTargetKind(b, last(w).ai.sap!.target!)).not.toBeNull();

      expect(devSappers(w, 'set')).toBe(`Charge set on ${main}, ${S.fuse} s`);
      expect(w.hullCharges).toHaveLength(1);
      expect(w.hullCharges[0]).toMatchObject({ component: main, fuse: S.fuse });
      expect(onHull(last(w))).toBe(false);
      expect(phase(last(w))).toBe('spent');

      expect(devSappers(w, 'laid')).toMatch(/^Charge laid \d+ ahead$/);
      expect(w.charges).toHaveLength(1);
      const at = toBox(hullBox(b), w.charges[0]!.x, w.charges[0]!.y);
      expect(at.u).toBeGreaterThan(hullBox(b).hl);
      expect(at.v).toBeCloseTo(0);
      expect(phase(last(w))).toBe('stand');

      expect(devSappers(w, 'aboard', 'treads')).toBe("Sappers don't go for treads");
      expect(w.enemies).toHaveLength(5);
      // Every team it put on the hull is on the hull.
      for (const e of w.enemies) if (onHull(e)) expect(distanceToBox(hullBox(b), e.x, e.y)).toBeLessThan(1);
    }
  });

  it('a mix with sappers at a weight of zero is the battle with none', () => {
    const battle = (zero: boolean) => {
      const { sappers: _, ...none } = createWorld({ ...OPTS, seed: 5 }).mix;
      const w = createWorld({ ...OPTS, seed: 5, threat: 9, mix: zero ? { ...none, sappers: 0 } : none });
      steps(w, 60 * 60, { fireMain: true });
      return JSON.stringify({ r: w.rng.state, x: w.behemoth.x, k: w.stats, e: w.enemies.map((e) => [e.def.id, e.x, e.y, e.hp]) });
    };
    expect(battle(true)).toBe(battle(false));
    expect(battle(true)).not.toContain('sappers');
  });

  it('plays the same battle twice from the same seed and inputs', () => {
    const script = (seed: number) => {
      const w = createWorld({ ...OPTS, seed, mix: { sappers: 2, infantry: 2, lightTank: 1 }, threat: 9, behemoth: newRun(seed, 'class2', ['trailer'], {}, ['hunterBay']).behemoth });
      const seen = new Set<string>();
      for (let i = 0; i < 60 * 90 && !w.behemoth.destroyed; i++) {
        if (i === 0) w.behemoth.autoEnabled.fill(false);
        if (i === 60 * 45) w.behemoth.autoEnabled.fill(true);
        const leg = Math.floor(i / 300) % 4;
        stepWorld(w, { ...IDLE_COMMAND, throttle: leg === 3 ? 1 : -1, steer: i % 600 < 40 ? 1 : i % 600 > 560 ? -1 : 0, aimX: w.behemoth.x + 150, aimY: w.behemoth.y + Math.sin(i / 50) * 80, fireMain: i % 90 < 5 });
        for (const ev of w.events) if (ev.type === 'boarded' || ev.type === 'chargeBlast' || ev.type === 'chargeLaid' || ev.type === 'chargeFired' || ev.type === 'sapperClimb') seen.add(ev.type);
        w.events.length = 0;
      }
      const b = w.behemoth;
      return { seen, state: JSON.stringify({ x: b.x, y: b.y, vx: b.vx, t: b.treads.hp, a: b.armor, k: w.stats, e: w.enemies.map((e) => [e.def.id, e.x, e.y, e.hp, e.ai.sap?.phase]), c: w.charges, h: w.hullCharges, r: w.rng.state }) };
    };
    const a = script(27);
    const b = script(27);
    expect(a.state).toBe(b.state);
    // Sappers were in it, and did all of it: aboard with a charge gone off on the hull, and one laid and fired
    // (between two battles: since auto shots fall short, Dec 20, no one seed of 20 to 59 does it all in one).
    expect([...new Set([...a.seen, ...script(31).seen])].sort()).toEqual(['boarded', 'chargeBlast', 'chargeFired', 'chargeLaid', 'sapperClimb']);
    expect(a.state).not.toBe(script(28).state);
  }, 30000);
});
