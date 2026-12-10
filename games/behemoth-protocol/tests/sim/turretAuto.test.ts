import { describe, expect, it } from 'vitest';
import { CHASSIS } from '../../src/content/chassis';
import { FIRE_CONTROL, RIPPLE_GAP } from '../../src/content/tuning';
import { WEAPONS, type Binding, type WeaponId } from '../../src/content/weapons';
import { parseRun, serializeRun } from '../../src/save/runSave';
import {
  allowedBindings,
  autoGroupFor,
  channelsUsed,
  firingBinding,
  IDLE_COMMAND,
  turretWorldAngle,
  type PlayerCommand,
  type TurretState,
} from '../../src/sim/behemoth';
import { applyAction, bindingOf, channelsOf, firesWithTurret, openDepot, quote, type DepotAction } from '../../src/sim/depot';
import { spawnEnemy } from '../../src/sim/enemies';
import type { Enemy } from '../../src/sim/entities';
import { SIM_DT } from '../../src/sim/loop';
import { angleDiff } from '../../src/sim/math';
import { practiceBehemoth } from '../../src/sim/practice';
import { newRun, restoreBehemoth, snapshotBehemoth, type RunState } from '../../src/sim/run';
import { createWorld, stepWorld, type World } from '../../src/sim/world';

/** The Dreadnought's turrets on Auto (SPEC §5.5 "The Dreadnought", §15 "The Dreadnought's turrets on Auto (Dec 9)"). */

const DN = CHASSIS.dreadnought;
/** The Auto link: a fourth channel. */
const LINK = { grades: {}, mods: { fireControl: { channel: 1 } } };

/** A quiet battle (no spawns, every auto group off) on a Dreadnought run. */
function battle(run: RunState = newRun(1, 'dreadnought')): World {
  const w = createWorld({ seed: 1, frameWidth: 480, fieldRows: 21, behemoth: run.behemoth });
  w.encounter.off = true;
  w.behemoth.autoEnabled.fill(false);
  return w;
}

/** The player-bound autos' group on (keys 1–4: group 4). */
function autosOn(w: World): void {
  w.behemoth.autoEnabled[FIRE_CONTROL.group - 1] = true;
}

/** Steps the world, returning each player shot's time, slot, and angle. */
function shots(w: World, seconds: number, cmd: Partial<PlayerCommand> = {}): { t: number; slot: string; angle: number }[] {
  const out: { t: number; slot: string; angle: number }[] = [];
  const b = w.behemoth;
  for (let i = 0; i < Math.round(seconds / SIM_DT); i++) {
    stepWorld(w, { ...IDLE_COMMAND, aimX: b.x + 150, aimY: b.y, ...cmd });
    for (const ev of w.events) if (ev.type === 'fire' && ev.owner === 'player' && ev.slot) out.push({ t: i * SIM_DT, slot: ev.slot, angle: ev.angle });
    w.events.length = 0;
  }
  return out;
}

const count = (fired: { slot: string }[], slot: string) => fired.filter((s) => s.slot === slot).length;

/** A target that holds still and never shoots back. */
function dummy(w: World, x: number, y: number): Enemy {
  const e = spawnEnemy(w, 'lightTank', x, y);
  e.def = { ...e.def, maxSpeed: 0, accel: 0, fireRange: 0, hp: 1e6 };
  e.hp = 1e6;
  e.vx = 0;
  return e;
}

const hp = (w: World, id: string) => w.behemoth.hardpoints.find((h) => h.slot.id === id)!;
const ring = (w: World, id: string) => w.behemoth.turrets.find((t) => t.def.id === id)!;
/** The ring's world bearing off the bearing from its pivot to (x, y). */
function offBearing(w: World, t: TurretState, x: number, y: number): number {
  const b = w.behemoth;
  const p = { x: b.x + t.def.pivot.x, y: b.y + t.def.pivot.y };
  return Math.abs(angleDiff(turretWorldAngle(b, t), Math.atan2(y - p.y, x - p.x)));
}

/** A run at a depot with money and actions to spare. */
function atDepot(run: RunState): RunState {
  return { ...run, battle: 1, next: 'depot', salvage: 50_000, depot: { ...openDepot({ seed: run.seed, battle: 1 }, run.behemoth), actions: 99, total: 99 } };
}
const bind = (slot: string, binding: Binding = 'auto'): DepotAction => ({ kind: 'bind', slot, binding });

describe('a turret on Auto in battle', () => {
  it('the aft turret engages a target astern while the fore turret follows the cursor ahead', () => {
    const w = battle();
    const b = w.behemoth;
    autosOn(w);
    const e = dummy(w, b.x - 180, b.y + 20);
    const aim = { aimX: b.x + 200, aimY: b.y - 60 };
    const fired = shots(w, 4, { ...aim, fireMain: true });
    const fore = ring(w, 'fore');
    const aft = ring(w, 'aft');
    // Two rings, two bearings: the fore on the cursor, the aft on its target.
    expect(offBearing(w, fore, aim.aimX, aim.aimY)).toBeLessThan(0.1);
    expect(offBearing(w, aft, e.x, e.y)).toBeLessThan(0.1);
    expect(Math.abs(angleDiff(turretWorldAngle(b, fore), turretWorldAngle(b, aft)))).toBeGreaterThan(2);
    expect(count(fired, 'turret')).toBeGreaterThan(0);
    const aftShots = fired.filter((s) => s.slot === 'aftTurret');
    expect(aftShots.length).toBeGreaterThan(0);
    // Fired astern, at the target.
    expect(Math.abs(angleDiff(aftShots.at(-1)!.angle, Math.PI))).toBeLessThan(0.4);
    expect(e.hp).toBeLessThan(1e6);
  });

  it('with nothing to shoot, each turns back to face its own end of the hull', () => {
    const w = battle(newRun(1, 'dreadnought', [], {}, [], LINK));
    autosOn(w);
    hp(w, 'turret').binding = 'auto';
    const fore = ring(w, 'fore');
    const aft = ring(w, 'aft');
    fore.angle = 2;
    aft.angle = -1;
    // The cursor off to the side changes nothing.
    shots(w, 5, { aimX: w.behemoth.x, aimY: w.behemoth.y + 200 });
    expect(Math.abs(angleDiff(fore.angle, 0))).toBeLessThan(1e-6);
    expect(Math.abs(angleDiff(aft.angle, Math.PI))).toBeLessThan(1e-6);
  });

  it('comes into battle already facing its own end', () => {
    expect(ring(battle(), 'aft').angle).toBeCloseTo(Math.PI);
    expect(ring(battle(), 'fore').angle).toBe(0);
  });

  it('group 4 toggled off: it holds its fire and faces its own end', () => {
    const w = battle();
    const b = w.behemoth;
    const e = dummy(w, b.x - 180, b.y + 20);
    expect(count(shots(w, 3), 'aftTurret')).toBe(0);
    expect(e.hp).toBe(1e6);
    expect(Math.abs(angleDiff(ring(w, 'aft').angle, Math.PI))).toBeLessThan(1e-6);
    // The toggle key turns it back on.
    shots(w, SIM_DT, { toggleAuto: FIRE_CONTROL.group });
    expect(count(shots(w, 3), 'aftTurret')).toBeGreaterThan(0);
  });

  it('fire control destroyed: it falls back to LMB, follows the cursor, and ripples with the fore turret', () => {
    const w = battle();
    const b = w.behemoth;
    autosOn(w);
    b.fireControl.hp = 0;
    expect(firingBinding(b, hp(w, 'aftTurret'))).toBe('lmb');
    const aim = { aimX: b.x + 2, aimY: b.y + 300 };
    expect(count(shots(w, 3, aim), 'aftTurret')).toBe(0);
    expect(offBearing(w, ring(w, 'aft'), aim.aimX, aim.aimY)).toBeLessThan(0.1);
    const fired = shots(w, 4, { ...aim, fireMain: true });
    expect(new Set(fired.slice(0, 2).map((s) => s.slot))).toEqual(new Set(['turret', 'aftTurret']));
    for (let i = 1; i < fired.length; i++) expect(fired[i]!.t - fired[i - 1]!.t).toBeGreaterThanOrEqual(RIPPLE_GAP - 1e-9);
  });

  it('every L gun the aft turret takes goes on Auto there, and fires itself at a target astern', () => {
    const L = (Object.keys(WEAPONS) as WeaponId[]).filter((id) => WEAPONS[id].size === 'L');
    expect(L.length).toBeGreaterThanOrEqual(7);
    for (const id of L) {
      const w = battle(newRun(1, 'dreadnought', [], { aftTurret: id }));
      const b = w.behemoth;
      expect(hp(w, 'aftTurret').binding, id).toBe('auto');
      autosOn(w);
      const e = dummy(w, b.x - 200, b.y + 30);
      expect(count(shots(w, 8), 'aftTurret'), id).toBeGreaterThan(0);
      expect(e.ai.targetedAt, id).toBeGreaterThan(0);
    }
  });
});

describe('the guns sharing an Auto turret', () => {
  /** A Dreadnought with the twin turret and a coax on the fore ring, both turrets on Auto (the Auto link's fourth channel). */
  function twin(): World {
    const run = newRun(1, 'dreadnought', ['twinTurret', 'coax'], { twinTurret: 'heavyCannon', coax: 'autocannon' }, [], LINK);
    const w = battle(run);
    hp(w, 'turret').binding = 'auto';
    return w;
  }

  it('fire with it at its target whatever their own binding, and take no channel', () => {
    const w = twin();
    const b = w.behemoth;
    expect(hp(w, 'twinTurret').binding).toBe('lmb');
    expect(hp(w, 'coax').binding).toBe('rmb');
    expect(firingBinding(b, hp(w, 'twinTurret'))).toBe('auto');
    expect(firingBinding(b, hp(w, 'coax'))).toBe('auto');
    expect(autoGroupFor(b, hp(w, 'coax'))).toBe(FIRE_CONTROL.group);
    expect(channelsUsed(b)).toBe(4);
    autosOn(w);
    const e = dummy(w, b.x + 160, b.y + 70);
    // No trigger held: all three go on their own, at the target.
    const fired = shots(w, 4, { aimX: b.x, aimY: b.y - 200 });
    for (const slot of ['turret', 'twinTurret', 'coax']) expect(count(fired, slot), slot).toBeGreaterThan(0);
    expect(offBearing(w, ring(w, 'fore'), e.x, e.y)).toBeLessThan(0.15);
  });

  it('back on a trigger, their own triggers apply again', () => {
    const w = twin();
    const b = w.behemoth;
    hp(w, 'turret').binding = 'lmb';
    autosOn(w);
    dummy(w, b.x + 160, b.y + 70);
    expect(firingBinding(b, hp(w, 'coax'))).toBe('rmb');
    expect(firingBinding(b, hp(w, 'twinTurret'))).toBe('lmb');
    const idle = shots(w, 2);
    expect(count(idle, 'turret') + count(idle, 'twinTurret') + count(idle, 'coax')).toBe(0);
    const rmb = shots(w, 2, { fireSecondary: true });
    expect(count(rmb, 'coax')).toBeGreaterThan(0);
    expect(count(rmb, 'turret') + count(rmb, 'twinTurret')).toBe(0);
    const lmb = shots(w, 3, { fireMain: true });
    expect(count(lmb, 'turret')).toBeGreaterThan(0);
    expect(count(lmb, 'twinTurret')).toBeGreaterThan(0);
    expect(count(lmb, 'coax')).toBe(0);
  });

  it('the depot says so on their panels', () => {
    let run = atDepot(newRun(1, 'dreadnought', ['twinTurret', 'coax'], { twinTurret: 'heavyCannon', coax: 'autocannon' }, [], LINK));
    expect(firesWithTurret(run.behemoth, 'coax')).toBe(false);
    run = applyAction(run, bind('turret'));
    expect(firesWithTurret(run.behemoth, 'coax')).toBe(true);
    expect(firesWithTurret(run.behemoth, 'twinTurret')).toBe(true);
    expect(firesWithTurret(run.behemoth, 'turret')).toBe(false);
    expect(channelsOf(run.behemoth)).toEqual({ used: 4, max: 4 });
  });
});

describe('channels: two a turret', () => {
  it('the stock hull: aft on Auto leaves one of three; the fore is refused', () => {
    const run = atDepot(newRun(3, 'dreadnought'));
    expect(bindingOf(run.behemoth, 'aftTurret')).toBe('auto');
    expect(bindingOf(run.behemoth, 'turret')).toBe('lmb');
    expect(channelsOf(run.behemoth)).toEqual({ used: 2, max: 3 });
    expect(quote(run, bind('turret'))).toEqual({ ok: false, reason: 'No channel' });
    // One channel is left for a battery gun.
    const one = applyAction(run, bind('battLM'));
    expect(channelsOf(one.behemoth)).toEqual({ used: 3, max: 3 });
    // Back on a trigger, the aft frees two.
    const off = applyAction(run, bind('aftTurret', 'lmb'));
    expect(channelsOf(off.behemoth)).toEqual({ used: 0, max: 3 });
    expect(off.behemoth.hardpoints.find((h) => h.slot === 'aftTurret')!.binding).toBeNull();
  });

  it('a fourth channel from the Auto link or a better fire control puts both on Auto, leaving none', () => {
    for (const upgrades of [LINK, { grades: { fireControl: 2 as const }, mods: {} }]) {
      let run = atDepot(newRun(3, 'dreadnought', [], {}, [], upgrades));
      expect(channelsOf(run.behemoth)).toEqual({ used: 2, max: 4 });
      expect(quote(run, bind('turret')).ok).toBe(true);
      run = applyAction(run, bind('turret'));
      expect(channelsOf(run.behemoth)).toEqual({ used: 4, max: 4 });
      expect(quote(run, bind('battLM'))).toEqual({ ok: false, reason: 'No channel' });
      // Into battle, both on Auto.
      const b = restoreBehemoth(run.behemoth, 0, 0);
      expect(firingBinding(b, b.hardpoints.find((h) => h.slot.id === 'turret')!)).toBe('auto');
      expect(channelsUsed(b)).toBe(4);
    }
  });

  it('Auto is free and takes no action, as every binding', () => {
    const run = atDepot(newRun(3, 'dreadnought', [], {}, [], LINK));
    expect(quote(run, bind('turret'))).toEqual({ ok: true, salvage: 0, actions: 0 });
  });
});

describe('the stock Dreadnought', () => {
  it('starts with the aft turret on Auto and the fore on LMB: two of three channels, through the run, snapshot, and save', () => {
    const run = newRun(1, 'dreadnought');
    expect(run.behemoth.hardpoints.find((h) => h.slot === 'aftTurret')!.binding).toBe('auto');
    expect(run.behemoth.hardpoints.find((h) => h.slot === 'turret')!.binding).toBeNull();
    expect(channelsOf(run.behemoth)).toEqual({ used: 2, max: 3 });
    const b = restoreBehemoth(run.behemoth, 0, 0);
    expect(b.hardpoints.find((h) => h.slot.id === 'aftTurret')!.binding).toBe('auto');
    expect(b.hardpoints.find((h) => h.slot.id === 'turret')!.binding).toBe('lmb');
    expect(snapshotBehemoth(b)).toEqual(run.behemoth);
    expect(parseRun(serializeRun(run))).toEqual(run);
  });

  it('in the practice readout, with no weapons or bindings asked', () => {
    const s = practiceBehemoth({ chassis: 'dreadnought', addons: [], bays: null, weapons: {}, shells: {}, grades: {}, mods: {} });
    expect(bindingOf(s, 'aftTurret')).toBe('auto');
    expect(bindingOf(s, 'turret')).toBe('lmb');
    expect(channelsOf(s)).toEqual({ used: 2, max: 3 });
  });

  it('says so in its data, not by hull id: its two turret slots, two channels each', () => {
    expect(DN.startBindings).toEqual({ aftTurret: 'auto' });
    const turrets = DN.hardpoints.filter((s) => s.autoChannels !== undefined).map((s) => [s.id, s.autoChannels]);
    expect(turrets).toEqual([
      ['turret', 2],
      ['aftTurret', 2],
    ]);
    expect(allowedBindings(WEAPONS.titanCannon, DN.hardpoints.find((s) => s.id === 'turret')!)).toContain('auto');
  });
});

describe('a gun swap at the depot', () => {
  it('a turret on Auto keeps it when its gun is swapped; an empty one takes the new gun on LMB', () => {
    let run = atDepot(newRun(3, 'dreadnought'));
    run.depot!.stock = [{ weapon: 'railgun', sold: false }, { weapon: 'heavyLaser', sold: false }];
    run = applyAction(run, { kind: 'install', slot: 'aftTurret', stock: 0 });
    expect(run.behemoth.hardpoints.find((h) => h.slot === 'aftTurret')!.weapon).toBe('railgun');
    expect(bindingOf(run.behemoth, 'aftTurret')).toBe('auto');
    run = applyAction(run, { kind: 'remove', slot: 'aftTurret' });
    run = applyAction(run, { kind: 'install', slot: 'aftTurret', stock: 1 });
    expect(bindingOf(run.behemoth, 'aftTurret')).toBe('lmb');
    expect(channelsOf(run.behemoth).used).toBe(0);
  });

  it('a turret on a trigger keeps its default; without the channels a swapped turret comes in on LMB', () => {
    let run = atDepot(newRun(3, 'dreadnought'));
    run.depot!.stock = [{ weapon: 'railgun', sold: false }, { weapon: 'heavyLaser', sold: false }];
    run = applyAction(run, { kind: 'bind', slot: 'turret', binding: 'rmb' });
    run = applyAction(run, { kind: 'install', slot: 'turret', stock: 0 });
    expect(bindingOf(run.behemoth, 'turret')).toBe('lmb');
    // More on Auto than the channels allow (as a fire control that lost its link could leave it): the swapped turret gives way.
    for (const slot of ['battLM', 'battRM']) run.behemoth.hardpoints.find((h) => h.slot === slot)!.binding = 'auto';
    run = applyAction(run, { kind: 'install', slot: 'aftTurret', stock: 1 });
    expect(bindingOf(run.behemoth, 'aftTurret')).toBe('lmb');
  });

  it('every other mount takes a new weapon on its default, as before', () => {
    let run = atDepot(newRun(3, 'dreadnought'));
    run = applyAction(run, bind('battLM'));
    run.depot!.stock = [{ weapon: 'rotaryGun', sold: false }];
    run = applyAction(run, { kind: 'install', slot: 'battLM', stock: 0 });
    expect(bindingOf(run.behemoth, 'battLM')).toBe('rmb');
  });
});
