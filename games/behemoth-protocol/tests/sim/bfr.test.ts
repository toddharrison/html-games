import { describe, expect, it } from 'vitest';
import type { EnemyId } from '../../src/content/enemies';
import type { MaterialId } from '../../src/content/terrain';
import type { ModuleId } from '../../src/content/trailer';
import { WEAPONS, type ShellSpec } from '../../src/content/weapons';
import { allowedBindings, IDLE_COMMAND, mountPosition, type HardpointState, type PlayerCommand } from '../../src/sim/behemoth';
import { launchDrones } from '../../src/sim/drones';
import { spawnEnemy } from '../../src/sim/enemies';
import type { Enemy } from '../../src/sim/entities';
import type { SimEvent } from '../../src/sim/events';
import { newRun } from '../../src/sim/run';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { hush } from './hush';

const SPEC = WEAPONS.bfr.projectile as ShellSpec;
const ROWS = 21;

/** A quiet battle on bare ground (no spawns, autos off, no missile rack sharing Space), towing these bays. */
function battle(bays: (ModuleId | null)[] = ['bfrCradle']): World {
  const w = createWorld({ seed: 1, frameWidth: 480, fieldRows: ROWS, behemoth: newRun(1, 'class2', ['trailer'], {}, bays).behemoth });
  w.encounter.off = true;
  hush(w);
  for (const h of w.behemoth.hardpoints) if (h.weapon?.id === 'missileRack') h.weapon = null;
  for (let c = 0; c < 90; c++) for (let r = 0; r < ROWS; r++) paint(w, c, r, 'ground');
  return w;
}

function paint(w: World, c: number, r: number, mat: MaterialId, hp = 0): void {
  const t = w.terrain.tile(c, r);
  if (t) Object.assign(t, { mat, state: 'intact', hp });
}

/** Steps with Space held as `fire` says (by step), aiming at `aim`; returns every event. */
function run(w: World, n: number, aim: { x: number; y: number }, fire: (i: number) => boolean = (i) => i === 0, cmd: Partial<PlayerCommand> = {}): SimEvent[][] {
  const out: SimEvent[][] = [];
  for (let i = 0; i < n; i++) {
    stepWorld(w, { ...IDLE_COMMAND, aimX: aim.x, aimY: aim.y, fireMissile: fire(i), ...cmd });
    out.push([...w.events]);
    w.events.length = 0;
  }
  return out;
}

const cradle = (w: World): HardpointState => w.behemoth.hardpoints.find((h) => h.weapon?.id === 'bfr')!;
const blasts = (evs: SimEvent[][]) => evs.flatMap((e, i) => e.filter((x) => x.type === 'explosion' && x.huge).map((x) => ({ ...(x as { x: number; y: number; radius: number }), step: i })));
const nose = (w: World) => w.behemoth.x + w.behemoth.chassis.length / 2;

/** A unit that holds still, holds fire, and has no facing armor, so a blast's damage reads as it is. */
function dummy(w: World, x: number, y: number, id: EnemyId = 'lightTank', hp = 1000): Enemy {
  const e = spawnEnemy(w, id, x, y);
  e.def = { ...e.def, maxSpeed: 0, accel: 0, fireRange: 0, hp, facing: undefined };
  e.hp = hp;
  e.vx = 0;
  e.vy = 0;
  return e;
}

describe('the BFR', () => {
  it('lights on its cradle for half a second on Space, then comes down where it was aimed 2.5 s after it leaves', () => {
    const w = battle();
    const b = w.behemoth;
    const aim = { x: nose(w) + 260, y: b.y + 40 };
    const evs = run(w, 200, aim);
    const lit = evs.flatMap((e, i) => e.filter((x) => x.type === 'ignition').map(() => i));
    expect(lit).toEqual([0]);
    const left = evs.findIndex((e) => e.some((x) => x.type === 'fire' && x.weapon === 'bfr'));
    // 0.5 s of ignition at 60 steps a second.
    expect(Math.abs(left - 30)).toBeLessThanOrEqual(1);
    const boom = blasts(evs);
    expect(boom).toHaveLength(1);
    expect(Math.abs(boom[0]!.step - left - 150)).toBeLessThanOrEqual(1);
    expect(boom[0]!.radius).toBe(SPEC.blastRadius);
    expect(Math.hypot(boom[0]!.x - aim.x, boom[0]!.y - aim.y)).toBeLessThan(6);
  });

  it('is one shot: Space held through the ignition and after it fires nothing more, and a second press does nothing', () => {
    const w = battle();
    const h = cradle(w);
    expect(h.ammo).toBe(1);
    const evs = run(w, 400, { x: nose(w) + 300, y: w.behemoth.y }, () => true);
    expect(evs.flat().filter((e) => e.type === 'ignition')).toHaveLength(1);
    expect(evs.flat().filter((e) => e.type === 'fire' && e.weapon === 'bfr')).toHaveLength(1);
    expect(h.ammo).toBe(0);
    expect(run(w, 60, { x: nose(w) + 300, y: w.behemoth.y }, (i) => i === 5).flat().some((e) => e.type === 'ignition')).toBe(false);
  });

  it("can't be put on Auto, and is bound to Space", () => {
    const h = cradle(battle());
    expect(allowedBindings(WEAPONS.bfr, h.slot)).not.toContain('auto');
    expect(h.binding).toBe('space');
  });

  it('320 at the middle falls to half at the edge of a 90 blast; nothing beyond it is touched', () => {
    const w = battle();
    const b = w.behemoth;
    const aim = { x: nose(w) + 300, y: b.y };
    const mid = dummy(w, aim.x, aim.y);
    const edge = dummy(w, aim.x, aim.y + SPEC.blastRadius + mid.def.radius - 1);
    const out = dummy(w, aim.x, aim.y + SPEC.blastRadius + mid.def.radius + 4);
    const evs = run(w, 1, aim);
    for (let i = 0; i < 200 && blasts(evs).length === 0; i++) evs.push(...run(w, 1, aim, () => false));
    expect(blasts(evs)).toHaveLength(1);
    // The landing point is aimed to within the rocket's spread, so the middle is near enough full.
    expect(1000 - mid.hp).toBeGreaterThan(SPEC.damage * 0.97);
    expect(1000 - edge.hp).toBeCloseTo(SPEC.damage * (1 - (0.5 * 89) / 90), -1);
    expect(out.hp).toBe(1000);
  });

  it('craters the open ground and wrecks the cover in its radius; rock stands', () => {
    const w = battle();
    const b = w.behemoth;
    const ts = w.terrain.tileSize;
    const aim = { x: (Math.floor((nose(w) + 300) / ts) + 0.5) * ts, y: (Math.floor(b.y / ts) + 0.5) * ts };
    const at = (dx: number, dy: number) => [Math.floor((aim.x + dx) / ts), Math.floor((aim.y + dy) / ts)] as const;
    const covers: [MaterialId, number, number, number][] = [
      ['building', 120, 0, 40],
      ['wall', 200, 60, 0],
      ['bunker', 360, -75, 0],
      ['bunker', 360, 0, -78],
    ];
    for (const [mat, hp, dx, dy] of covers) paint(w, ...at(dx, dy), mat, hp);
    paint(w, ...at(30, 30), 'rock');
    const evs = run(w, 1, aim);
    for (let i = 0; i < 200 && blasts(evs).length === 0; i++) evs.push(...run(w, 1, aim, () => false));
    expect(blasts(evs)).toHaveLength(1);
    for (const [, , dx, dy] of covers) expect(w.terrain.tile(...at(dx, dy))!.state).toBe('destroyed');
    expect(w.terrain.tile(...at(0, 0))!.mat).toBe('crater');
    expect(w.terrain.tile(...at(55, 55))!.mat).toBe('crater');
    expect(w.terrain.tile(...at(30, 30))!.mat).toBe('rock');
  });

  it('at cruise, a shot straight ahead 200 or more past the nose leaves the hull and trailer untouched; one short of that catches them', () => {
    const hits = (ahead: number) => {
      const w = battle();
      const b = w.behemoth;
      run(w, 180, { x: b.x + 200, y: b.y }, () => false);
      const evs = run(w, 260, { x: nose(w) + ahead, y: b.y });
      expect(blasts(evs)).toHaveLength(1);
      const all = evs.flat();
      return { hull: all.filter((e) => e.type === 'behemothHit').length, trailer: all.filter((e) => e.type === 'trailerHit').length };
    };
    expect(hits(200)).toEqual({ hull: 0, trailer: 0 });
    expect(hits(300)).toEqual({ hull: 0, trailer: 0 });
    // Dropped close in front of the cradle, it comes down on the whole machine.
    const close = hits(40);
    expect(close.hull).toBeGreaterThan(0);
    expect(close.trailer).toBeGreaterThan(0);
  }, 10000);

  it('hurts the hull and the trailer when they are inside it, on the armor facing it, and loses every drone in it', () => {
    const w = battle(['bfrCradle', 'sentinelBay']);
    const b = w.behemoth;
    hush(w, { weapons: ['pdLaser'], drones: true });
    launchDrones(w, 'sentinels');
    run(w, 60, { x: b.x + 200, y: b.y }, () => false);
    expect(w.drones.length).toBe(2);
    const armor = Object.values(b.armor).reduce((s, z) => s + z.hp, 0);
    const tArmor = b.trailer!.armor.hp;
    // Just past the cradle's least range: by the time it lands the machine has driven onto it.
    const m = mountPosition(b, cradle(w));
    const evs = run(w, 200, { x: m.x + SPEC.minRange, y: m.y });
    expect(blasts(evs)).toHaveLength(1);
    expect(Object.values(b.armor).reduce((s, z) => s + z.hp, 0)).toBeLessThan(armor);
    expect(b.trailer!.armor.hp).toBeLessThan(tArmor);
    expect(evs.flat().filter((e) => e.type === 'droneLost')).toHaveLength(2);
    expect(w.drones.filter((d) => d.alive)).toHaveLength(0);
  });

  it("enemy point defense can't stop it (the convoy's guns, the spider walker's laser), where it does stop a ballistic missile", () => {
    const shoot = (bays: ModuleId[]) => {
      const w = battle(bays);
      const b = w.behemoth;
      const aim = { x: nose(w) + 300, y: b.y };
      const guards = (['hauler', 'gunTruck', 'spiderWalker'] as const).map((id, i) => {
        const e = dummy(w, aim.x - 40 - 25 * i, aim.y + 6);
        e.def = { ...e.def, pointDefense: id === 'spiderWalker' ? 'walkerPdLaser' : 'convoyPd' };
        return e;
      });
      const evs = run(w, 260, aim, (i) => i === 0);
      return { guards, tries: evs.flat().filter((e) => e.type === 'intercept').length, blasts: evs.flat().filter((e) => e.type === 'explosion').length };
    };
    const bfr = shoot(['bfrCradle']);
    expect(bfr.tries).toBe(0);
    expect(bfr.blasts).toBeGreaterThan(0);
    // The same guns do take on a ballistic missile from an erector (so they were in a position to).
    expect(shoot(['missileErector']).tries).toBeGreaterThan(0);
  });

  it('lost with its bay while it burns: the rocket goes out, still aboard', () => {
    const w = battle();
    const h = cradle(w);
    run(w, 10, { x: nose(w) + 300, y: w.behemoth.y });
    expect(h.ignition).not.toBeNull();
    h.integrity.hp = 0;
    const evs = run(w, 60, { x: nose(w) + 300, y: w.behemoth.y }, () => false);
    expect(evs.flat().some((e) => e.type === 'fire')).toBe(false);
    expect(h.ammo).toBe(1);
  });
});
