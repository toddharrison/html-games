import { describe, expect, it } from 'vitest';
import { ADDONS, type AddonId } from '../../src/content/addons';
import { CHASSIS } from '../../src/content/chassis';
import { DEPOT_ADDONS } from '../../src/content/depot';
import { MATERIALS, type MaterialId } from '../../src/content/terrain';
import { RIPPLE_GAP, TERRAIN_GEN } from '../../src/content/tuning';
import { WEAPONS } from '../../src/content/weapons';
import {
  createBehemoth,
  damageComponent,
  IDLE_COMMAND,
  loadMass,
  massCapacity,
  speedLimits,
  stepTurrets,
  treadSets,
  turretWorldAngle,
  type BehemothState,
  type PlayerCommand,
} from '../../src/sim/behemoth';
import { applyObstacle } from '../../src/sim/collision';
import { applyAction, channelsOf, openDepot, quote, type DepotAction } from '../../src/sim/depot';
import type { SimEvent } from '../../src/sim/events';
import { SIM_DT } from '../../src/sim/loop';
import { angleDiff } from '../../src/sim/math';
import { newRun, restoreBehemoth, type RunState } from '../../src/sim/run';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { hush } from './hush';

/** The Dreadnought (SPEC §5.5): two rings, broadside batteries, three channels, four tread sets, and the obstacle table shifted. */

const DN = CHASSIS.dreadnought;
const C2 = CHASSIS.class2;
const TS = TERRAIN_GEN.tileSize;

/** A quiet battle (no spawns, autos off) on a Dreadnought run. */
function battle(run: RunState = newRun(1, 'dreadnought')): World {
  const w = createWorld({ seed: 1, frameWidth: 480, fieldRows: 21, behemoth: run.behemoth });
  w.encounter.off = true;
  hush(w);
  return w;
}

/** The same with both turrets on LMB (the stock hull's aft turret comes on Auto, SPEC §5.5). */
function onLmb(): World {
  const w = battle();
  w.behemoth.hardpoints.find((h) => h.slot.id === 'aftTurret')!.binding = 'lmb';
  return w;
}

/** Steps the world, returning each player shot's time, slot, and angle. */
function shots(w: World, seconds: number, cmd: (t: number) => Partial<PlayerCommand>): { t: number; slot: string; angle: number }[] {
  const out: { t: number; slot: string; angle: number }[] = [];
  const b = w.behemoth;
  for (let i = 0; i < Math.round(seconds / SIM_DT); i++) {
    const t = i * SIM_DT;
    stepWorld(w, { ...IDLE_COMMAND, aimX: b.x + 150, aimY: b.y, ...cmd(t) });
    for (const ev of w.events) if (ev.type === 'fire' && ev.owner === 'player' && ev.slot) out.push({ t, slot: ev.slot, angle: ev.angle });
    w.events.length = 0;
  }
  return out;
}

/** A run at a depot with money and actions to spare. */
function atDepot(run: RunState): RunState {
  return { ...run, battle: 1, next: 'depot', salvage: 50_000, depot: { ...openDepot({ seed: run.seed, battle: 1 }, run.behemoth), actions: 99, total: 99 } };
}

/** Every add-on but the Lance's own. */
const ADDON_IDS = (Object.keys(ADDONS) as AddonId[]).filter((id) => (id as string) !== 'tailSponson');

describe('the two main turrets', () => {
  it('turn toward the cursor independently, each at its own rate', () => {
    const b = createBehemoth(DN, {}, 500, 200);
    const [fore, aft] = b.turrets;
    expect([fore!.def.id, aft!.def.id]).toEqual(['fore', 'aft']);
    expect(fore!.def.traverseDegPerSec).not.toBe(aft!.def.traverseDegPerSec);
    // A target abeam: half a second in, each has turned as far as its own rate allows.
    for (let i = 0; i < 30; i++) stepTurrets(b, b.x, b.y + 300, SIM_DT);
    expect(fore!.angle).toBeCloseTo((fore!.def.traverseDegPerSec * Math.PI) / 180 / 2, 5);
    expect(aft!.angle).toBeCloseTo((aft!.def.traverseDegPerSec * Math.PI) / 180 / 2, 5);
    // A point beside the hull between the two rings: the fore turret looks back over its shoulder,
    // the aft one forward, each from its own pivot.
    for (let i = 0; i < 300; i++) stepTurrets(b, b.x + 2, b.y + 40, SIM_DT);
    expect(fore!.angle).toBeGreaterThan(Math.PI / 2 + 0.3);
    expect(aft!.angle).toBeLessThan(Math.PI / 2 - 0.3);
  });

  it('each fires along its own facing', () => {
    const w = onLmb();
    const b = w.behemoth;
    const fired = shots(w, 6, () => ({ fireMain: true, aimX: b.x + 2, aimY: b.y + 60 }));
    const fore = fired.filter((s) => s.slot === 'turret');
    const aft = fired.filter((s) => s.slot === 'aftTurret');
    expect(fore.length).toBeGreaterThan(0);
    expect(aft.length).toBeGreaterThan(0);
    // By now each ring has settled on the cursor from its own pivot: two different bearings.
    const [foreRing, aftRing] = b.turrets;
    const foreAt = turretWorldAngle(b, foreRing!);
    const aftAt = turretWorldAngle(b, aftRing!);
    expect(Math.abs(angleDiff(foreAt, aftAt))).toBeGreaterThan(0.6);
    expect(Math.abs(angleDiff(fore.at(-1)!.angle, foreAt))).toBeLessThan(0.15);
    expect(Math.abs(angleDiff(aft.at(-1)!.angle, aftAt))).toBeLessThan(0.15);
  });

  it('ripple on one trigger: the two L guns fire in turn, never closer than the ripple gap', () => {
    const fired = shots(onLmb(), 8, () => ({ fireMain: true }));
    expect(fired.slice(0, 2).map((s) => s.slot)).toEqual(['turret', 'aftTurret']);
    expect(fired[1]!.t - fired[0]!.t).toBeCloseTo(RIPPLE_GAP, 1);
    for (let i = 1; i < fired.length; i++) expect(fired[i]!.t - fired[i - 1]!.t).toBeGreaterThanOrEqual(RIPPLE_GAP - 1e-9);
    // Each click fires the other gun.
    const clicks = shots(onLmb(), 12.5, (t) => ({ fireMain: t % 4 < SIM_DT / 2 }));
    expect(clicks.map((s) => s.slot)).toEqual(['turret', 'aftTurret', 'turret', 'aftTurret']);
  });
});

describe('fire control', () => {
  it('has three channels: three weapons the player puts on Auto, and no fourth', () => {
    let run = atDepot(newRun(3, 'dreadnought', ['sponsonL', 'sponsonR'], { sponsonL: 'flakCannon', sponsonR: 'flakCannon' }));
    // The aft turret comes on Auto (two channels): put it on LMB to free them.
    run = applyAction(run, { kind: 'bind', slot: 'aftTurret', binding: 'lmb' });
    expect(channelsOf(run.behemoth)).toEqual({ used: 0, max: 3 });
    const bind = (slot: string): DepotAction => ({ kind: 'bind', slot, binding: 'auto' });
    for (const slot of ['battLM', 'battRM', 'sponsonL']) run = applyAction(run, bind(slot));
    expect(channelsOf(run.behemoth)).toEqual({ used: 3, max: 3 });
    expect(quote(run, bind('sponsonR'))).toEqual({ ok: false, reason: 'No channel' });
  });
});

describe('its bulk', () => {
  it('stands by §5.5’s ratios to the Class II', () => {
    const cap = DN.drive.sets.reduce((n, s) => n + s.capacity, 0);
    expect(cap / C2.massCapacity).toBeCloseTo(1.8, 1);
    expect(DN.armor.left / C2.armor.left).toBeCloseTo(1.6, 1);
    expect(DN.armor.rear / C2.armor.rear).toBeCloseTo(1.6, 1);
    expect(DN.reactor.output / C2.reactor.output).toBeCloseTo(1.4, 1);
    expect(DN.reactor.capacitor / C2.reactor.capacitor).toBeCloseTo(1.4, 1);
    expect(DN.length / C2.length).toBeCloseTo(1.4, 1);
    expect(DN.width / C2.width).toBeCloseTo(1.4, 1);
    expect(DN.speed.cruise / C2.speed.cruise).toBeCloseTo(0.7, 1);
    expect(DN.lateral.maxSpeed / C2.lateral.maxSpeed).toBeCloseTo(0.6, 1);
    expect(DN.fireControl.channels).toBe(3);
  });

  it('starts with 85–90% of its capacity: two main guns, a battery down each flank, two point defenses', () => {
    const b = newRun(1, 'dreadnought').behemoth;
    const load = b.hardpoints.reduce((n, h) => n + (h.weapon ? WEAPONS[h.weapon].mass! : 0), 0);
    const share = load / massCapacity(createBehemoth(DN, {}, 0, 0));
    expect(share).toBeGreaterThanOrEqual(0.85);
    expect(share).toBeLessThanOrEqual(0.9);
    expect(b.hardpoints.filter((h) => h.weapon).length).toBe(12);
    expect(b.hardpoints.filter((h) => h.slot.startsWith('battL')).map((h) => h.slot)).toEqual(['battL1', 'battLM', 'battL2', 'battL3']);
  });

  it('runs on four tread sets: one lost slows it, all lost is Immobilized', () => {
    const b = restoreBehemoth(newRun(1, 'dreadnought').behemoth, 100, 200);
    expect(treadSets(b).map((t) => t.id)).toEqual(['treads', 'treadsFR', 'treadsAL', 'treadsAR']);
    const cruise = speedLimits(b).cruise;
    const events: SimEvent[] = [];
    damageComponent(b, 'treadsAL', 1000, events, 'none');
    expect(speedLimits(b).cruise).toBeLessThan(cruise);
    expect(b.immobilized).toBe(false);
    for (const id of ['treads', 'treadsFR']) damageComponent(b, id, 1000, events, 'none');
    expect(b.immobilized).toBe(false);
    damageComponent(b, 'treadsAR', 1000, events, 'none');
    expect(b.immobilized).toBe(true);
    expect(events.filter((e) => e.type === 'immobilized')).toHaveLength(1);
  });

  it('a medium obstacle costs it what a light one costs a Class II (and a heavy one, a heavy one)', () => {
    /** What meeting `cls` at cruise takes off: speed (as a share), front armor, and treads over every set. */
    const cost = (b: BehemothState, cls: 'light' | 'medium' | 'heavy') => {
      const armor = b.armor.frontRight.hp;
      const treads = treadSets(b).reduce((n, t) => n + t.integrity.hp, 0);
      const vx = b.vx;
      applyObstacle(b, cls, [], b.x + b.chassis.length / 2, b.y + 4);
      return { speed: +(b.vx / vx).toFixed(6), armor: +(armor - b.armor.frontRight.hp).toFixed(6), treads: +(treads - treadSets(b).reduce((n, t) => n + t.integrity.hp, 0)).toFixed(6) };
    };
    const dn = () => createBehemoth(DN, {}, 100, 200);
    const c2 = () => createBehemoth(C2, {}, 100, 200);
    expect(cost(dn(), 'medium')).toEqual(cost(c2(), 'light'));
    expect(cost(dn(), 'heavy')).toEqual(cost(c2(), 'heavy'));
    expect(cost(dn(), 'medium')).not.toEqual(cost(c2(), 'medium'));
  });
});

describe('add-ons', () => {
  it('every one is offered at its depots', () => {
    const s = newRun(1, 'dreadnought').behemoth;
    const seen = new Set<AddonId>();
    for (let key = 1; key <= 200; key++) for (const a of openDepot({ seed: 9, battle: key }, s, key, 4).addons) seen.add(a.addon);
    const sold = ADDON_IDS.filter((id) => DEPOT_ADDONS[id]);
    expect([...seen].sort()).toEqual(sold.sort());
  });

  it('every one fits, bought at a depot or all at once', () => {
    for (const addon of ADDON_IDS.filter((id) => DEPOT_ADDONS[id])) {
      const run = atDepot(newRun(1, 'dreadnought'));
      run.depot!.addons = [{ addon, sold: false }];
      expect(quote(run, { kind: 'installAddon', stock: 0 }).ok, addon).toBe(true);
      expect(applyAction(run, { kind: 'installAddon', stock: 0 }).behemoth.addons.map((a) => a.id)).toContain(addon);
    }
    const trailers = ADDON_IDS.filter((id) => ADDONS[id].kind === 'trailer');
    const rest = ADDON_IDS.filter((id) => ADDONS[id].kind !== 'trailer');
    for (const trailer of trailers) {
      const b = createBehemoth(DN, {}, 0, 0, [...rest, trailer]);
      expect(b.addons.map((a) => a.def.id).sort()).toEqual([...rest, trailer].sort());
    }
  });

  it('the dorsal ring is a third ring, the twin turret goes on the fore ring, the outboard pods are a fifth set', () => {
    const b = createBehemoth(DN, { twinTurret: WEAPONS.heavyCannon }, 0, 0, ['dorsalRing', 'twinTurret', 'coax', 'outerTreads']);
    expect(b.turrets.map((t) => t.def.id)).toEqual(['fore', 'aft', 'dorsal']);
    const ring = (slot: string) => b.hardpoints.find((h) => h.slot.id === slot)!.slot.ring;
    expect([ring('turret'), ring('twinTurret'), ring('coax'), ring('aftTurret'), ring('dorsalRing')]).toEqual(['fore', 'fore', 'fore', 'aft', 'dorsal']);
    // The twin turret puts the two fore guns either side of the centerline.
    expect(b.hardpoints.find((h) => h.slot.id === 'turret')!.slot.mount.y).toBeLessThan(0);
    expect(treadSets(b).map((t) => t.id)).toEqual(['treads', 'treadsFR', 'treadsAL', 'treadsAR', 'outerTreads']);
    const outer = ADDONS.outerTreads;
    expect(massCapacity(b)).toBe(DN.drive.sets.reduce((n, s) => n + s.capacity, 0) + (outer.kind === 'treads' ? outer.capacity : NaN));
  });
});

describe('its weight', () => {
  /** A stock Dreadnought or Class II in a quiet field, a block of `mat` over water ahead of it. */
  function crossing(chassis: 'dreadnought' | 'class2', mat: MaterialId): World {
    const w = battle(newRun(1, chassis));
    const b = w.behemoth;
    const c0 = Math.floor(b.x / TS) + 6;
    const r = Math.floor(b.y / TS);
    for (let c = c0; c <= c0 + 8; c++) for (let row = r - 4; row <= r + 4; row++) Object.assign(w.terrain.tile(c, row)!, { mat, state: 'intact', hp: MATERIALS[mat].maxHp, under: 'water' });
    return w;
  }
  const broke = (w: World, seconds: number) => {
    let out = false;
    for (let i = 0; i < seconds / SIM_DT && !out; i++) {
      stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });
      out = w.events.some((e) => e.type === 'bridgeCollapse' || (e.type === 'tileChanged' && e.mat === 'thinIce' && e.state === 'destroyed'));
      w.events.length = 0;
    }
    return out;
  };

  it('a girder bridge a Class II crosses comes down under it, by the bridges’ own limit', () => {
    expect(loadMass(battle().behemoth)).toBeGreaterThan(MATERIALS.bridge.bearing!.limit);
    expect(loadMass(battle(newRun(1, 'class2')).behemoth)).toBeLessThan(MATERIALS.bridge.bearing!.limit);
    expect(broke(crossing('dreadnought', 'bridge'), 4)).toBe(true);
    expect(broke(crossing('class2', 'bridge'), 4)).toBe(false);
  });

  it('thin ice cracks under it faster than under a Class II', () => {
    const time = (chassis: 'dreadnought' | 'class2') => {
      const w = crossing(chassis, 'thinIce');
      const t0 = w.time;
      broke(w, 6);
      return w.time - t0;
    };
    expect(time('dreadnought')).toBeLessThan(time('class2'));
  });
});
