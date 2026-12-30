import { describe, expect, it } from 'vitest';
import { ADDONS, type AddonId } from '../../src/content/addons';
import { CHASSIS } from '../../src/content/chassis';
import { DEPOT_ADDONS } from '../../src/content/depot';
import { TRACKS } from '../../src/content/upgrades';
import { WEAPONS, type Binding, type WeaponId } from '../../src/content/weapons';
import { parseRun, serializeRun } from '../../src/save/runSave';
import { addonOf, breaksRock, createBehemoth, IDLE_COMMAND, mountPosition, type PlayerCommand } from '../../src/sim/behemoth';
import { applyObstacle } from '../../src/sim/collision';
import { addonDef, applyAction, fits, loadOf, openDepot, quote, tracksOf } from '../../src/sim/depot';
import { spawnEnemy } from '../../src/sim/enemies';
import type { SimEvent } from '../../src/sim/events';
import { SIM_DT } from '../../src/sim/loop';
import { angleDiff } from '../../src/sim/math';
import { newRun, restoreBehemoth, type RunState } from '../../src/sim/run';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { hush } from './hush';

/**
 * The Lance (SPEC §5.5): no turret, seven forward guns that each swing to the cursor only inside
 * their own arc (narrow on the centerline, wider outward) and hold fire outside it; the prow, a ram
 * plow built in; the tail sponson, its own add-on.
 */

const LANCE = CHASSIS.lance;
const C2 = CHASSIS.class2;
const deg = (d: number) => (d * Math.PI) / 180;

/** A quiet battle on a Lance (no spawns, autos off), with these weapons over the stock loadout. */
function battle(weapons: Record<string, WeaponId> = {}, addons: AddonId[] = []): World {
  const w = createWorld({ seed: 1, frameWidth: 480, fieldRows: 16, behemoth: newRun(1, 'lance', addons, weapons).behemoth });
  w.encounter.off = true;
  hush(w);
  return w;
}

function bind(w: World, slot: string, binding: Binding): void {
  w.behemoth.hardpoints.find((h) => h.slot.id === slot)!.binding = binding;
}

/**
 * Steps the world for `seconds` with the cursor `d` units from `slot`'s mount, `angle` off the hull's
 * heading, holding `fire`. Returns how many shots `slot` fired, and its mount's last angle off the hull.
 */
function aimed(w: World, slot: string, angle: number, fire: Partial<PlayerCommand>, seconds = 2, d = 160): { shots: number; mount: number } {
  const b = w.behemoth;
  const h = b.hardpoints.find((q) => q.slot.id === slot)!;
  let shots = 0;
  for (let i = 0; i < Math.round(seconds / SIM_DT); i++) {
    const p = mountPosition(b, h);
    stepWorld(w, { ...IDLE_COMMAND, ...fire, aimX: p.x + Math.cos(b.heading + angle) * d, aimY: p.y + Math.sin(b.heading + angle) * d });
    shots += w.events.filter((e) => e.type === 'fire' && e.owner === 'player' && e.slot === slot).length;
    w.events.length = 0;
  }
  return { shots, mount: h.angle };
}

describe('the Lance (SPEC §5.5)', () => {
  it("is built to §5.5's ratios against the Class II: front ×1.5, flanks ×0.75, rear ×0.5, quicker ahead and into a turn, no turret", () => {
    expect(LANCE.armor.frontLeft / C2.armor.frontLeft).toBe(1.5);
    expect(LANCE.armor.frontRight / C2.armor.frontRight).toBe(1.5);
    expect(LANCE.armor.left / C2.armor.left).toBe(0.75);
    expect(LANCE.armor.right / C2.armor.right).toBe(0.75);
    expect(LANCE.armor.rear / C2.armor.rear).toBe(0.5);
    expect(LANCE.speed.cruise).toBeGreaterThan(C2.speed.cruise);
    expect(LANCE.lateral.accel).toBeGreaterThan(C2.lateral.accel);
    expect(LANCE.turrets).toEqual([]);
    // Seven guns forward, point defense all round on the aft deck.
    const forward = LANCE.hardpoints.filter((h) => h.arc.half < 90);
    expect(forward).toHaveLength(7);
    expect(LANCE.hardpoints.find((h) => h.id === 'pd')!.arc.half).toBe(180);
  });

  it('starts at 85–90% of its capacity, the prow included', () => {
    const load = loadOf(newRun(1, 'lance').behemoth);
    expect(load.mass / load.capacity).toBeGreaterThanOrEqual(0.85);
    expect(load.mass / load.capacity).toBeLessThanOrEqual(0.9);
    expect(load).toMatchObject({ mass: 365, capacity: 415 });
  });

  it('has medium mounts at its shoulders, with an autocannon in each, and the arc projector in its casemate (Dec 10, 2026)', () => {
    const sizes = Object.fromEntries(LANCE.hardpoints.map((h) => [h.id, h.size]));
    expect(sizes).toEqual({ casemate: 'L', faceL: 'M', faceR: 'M', bowL: 'S', bowR: 'S', shoulderL: 'M', shoulderR: 'M', pd: 'S' });
    expect(LANCE.loadout).toMatchObject({ casemate: 'arcProjector', shoulderL: 'autocannon', shoulderR: 'autocannon' });
    const run = newRun(1, 'lance');
    // A shoulder takes an M gun and no longer a small one; a bow is as it was.
    expect(fits(run.behemoth, 'shoulderL', 'beamLaser')).toBe(true);
    expect(fits(run.behemoth, 'shoulderR', 'pulseLaser')).toBe(false);
    expect(fits(run.behemoth, 'bowL', 'pulseLaser')).toBe(true);
    // The shoulders' autocannons fire with the left face's, on RMB; the casemate is the LMB gun.
    const b = restoreBehemoth(run.behemoth, 0, 0);
    const binding = (id: string) => b.hardpoints.find((h) => h.slot.id === id)!.binding;
    expect([binding('casemate'), binding('faceL'), binding('shoulderL'), binding('shoulderR')]).toEqual(['lmb', 'rmb', 'rmb', 'rmb']);
  });
});

describe("the Lance's guns: each tracks the cursor inside its own arc and holds fire outside it", () => {
  // The arcs widen from the centerline out (SPEC §5.5, Dec 9). Each left mount's edges (+ = right),
  // bearings inside them, and bearings outside past each edge; the right mounts mirror them.
  const KINDS: [kind: string, slot: string, edges: [number, number], inside: number[], outside: number[]][] = [
    ['casemate', 'casemate', [-15, 15], [-10, 0, 10], [-25, 25]],
    ['bow', 'bowL', [-46, 10], [-40, -10, 5], [-55, 18]],
    ['face', 'faceL', [-68, 20], [-60, -30, 15], [-78, 30]],
    ['shoulder', 'shoulderL', [-90, 10], [-85, -60, 5], [-100, 18]],
  ];
  const mirror = (slot: string) => slot.replace(/L$/, 'R');
  for (const [kind, left, edges, inside, outside] of KINDS) {
    for (const side of [-1, 1]) {
      // The casemate is on the centerline: its "right side" is its own mirror image.
      if (kind === 'casemate' && side > 0) continue;
      const slot = side < 0 ? left : mirror(left);
      const flip = (a: number) => (side < 0 ? a : 0 - a);
      it(`the ${slot} (${kind}): ${edges.map(flip).sort((a, b) => a - b).join(' to ')} deg`, () => {
        // Guns that fire straight down the line (the missile rack homes: it isn't held).
        const w = battle({ faceL: 'autocannon', faceR: 'autocannon' });
        bind(w, slot, 'lmb');
        const arc = LANCE.hardpoints.find((h) => h.id === slot)!.arc;
        expect([arc.center - arc.half, arc.center + arc.half]).toEqual(edges.map(flip).sort((a, b) => a - b));
        for (const out of outside.map(flip)) {
          const held = aimed(w, slot, deg(out), { fireMain: true });
          expect(held.shots, `${out} deg`).toBe(0);
          // Swung as far as it goes toward the cursor: the edge of its arc on that side.
          const edge = deg(arc.center + Math.sign(out - arc.center) * arc.half);
          expect(Math.abs(angleDiff(held.mount, edge)), `${out} deg`).toBeLessThan(0.02);
        }
        for (const a of inside.map(flip)) {
          const firing = aimed(w, slot, deg(a), { fireMain: true }, 3);
          expect(firing.shots, `${a} deg`).toBeGreaterThan(0);
          expect(Math.abs(angleDiff(firing.mount, deg(a))), `${a} deg`).toBeLessThan(0.1);
        }
      });
    }
  }

  it('bear on a far target 7 at a time dead ahead, 3 at 30 deg off either side, 2 at 60, 1 at 80, none at 100', () => {
    const FORWARD = ['casemate', 'faceL', 'faceR', 'bowL', 'bowR', 'shoulderL', 'shoulderR'];
    // A far target: its bearing is the same from every mount, so each gun is aimed from its own.
    const bearing = (off: number) =>
      FORWARD.filter((slot) => {
        const w = battle({ faceL: 'autocannon', faceR: 'autocannon' });
        bind(w, slot, 'lmb');
        return aimed(w, slot, deg(off), { fireMain: true }, 1.5).shots > 0;
      }).length;
    for (const [off, n] of [[0, 7], [30, 3], [60, 2], [80, 1], [100, 0]] as const) {
      expect(bearing(-off), `${off} deg left`).toBe(n);
      expect(bearing(off), `${off} deg right`).toBe(n);
    }
  }, 20000);

  it("all seven bear on a target on the hull's centerline, near or far: the bows and shoulders reach 10 deg across it", () => {
    const FORWARD = ['casemate', 'faceL', 'faceR', 'bowL', 'bowR', 'shoulderL', 'shoulderR'];
    for (const d of [80, 150, 300]) {
      const w = battle({ faceL: 'autocannon', faceR: 'autocannon' });
      const b = w.behemoth;
      for (const slot of FORWARD) bind(w, slot, 'lmb');
      // A tank held dead ahead of the hull's center, `d` out, the cursor on it.
      const tank = spawnEnemy(w, 'heavyTank', b.x + d, b.y);
      const fired = new Set<string>();
      for (let i = 0; i < Math.round(2 / SIM_DT); i++) {
        tank.x = b.x + Math.cos(b.heading) * d;
        tank.y = b.y + Math.sin(b.heading) * d;
        stepWorld(w, { ...IDLE_COMMAND, fireMain: true, aimX: tank.x, aimY: tank.y });
        for (const e of w.events) if (e.type === 'fire' && e.owner === 'player' && e.slot) fired.add(e.slot);
        w.events.length = 0;
      }
      expect(FORWARD.filter((slot) => fired.has(slot)), `${d} out`).toEqual(FORWARD);
    }
  });

  it('a lobbed round holds fire outside its arc too', () => {
    const w = battle({ faceR: 'thermobaric' });
    expect(aimed(w, 'faceR', deg(75), { fireSecondary: true }).shots).toBe(0);
    expect(aimed(w, 'faceR', deg(8), { fireSecondary: true }).shots).toBeGreaterThan(0);
  });

  it('a round launched straight up (the ballistic missile) and a rocket salvo hold fire outside the arc', () => {
    const w = battle({ casemate: 'ballisticMissile', faceL: 'rocketArtillery' }, []);
    expect(aimed(w, 'casemate', deg(40), { fireMain: true }, 2, 250).shots).toBe(0);
    expect(aimed(w, 'casemate', deg(5), { fireMain: true }, 2, 250).shots).toBe(1);
    expect(aimed(w, 'faceL', deg(-75), { fireMissile: true }, 2, 200).shots).toBe(0);
    expect(aimed(w, 'faceL', deg(-5), { fireMissile: true }, 2, 200).shots).toBeGreaterThan(0);
  });

  it('a homing missile fires wherever the cursor is: it leaves forward along its mount and homes on its lock', () => {
    const w = battle();
    const b = w.behemoth;
    const rack = b.hardpoints.find((h) => h.slot.id === 'faceR')!;
    expect(rack.weapon!.id).toBe('missileRack');
    // A tank well off to the right (~84°), outside the rack's arc (20° across to 68° out).
    const tank = spawnEnemy(w, 'heavyTank', b.x + 16, b.y + 150);
    const launched: SimEvent[] = [];
    for (let i = 0; i < 30; i++) {
      stepWorld(w, { ...IDLE_COMMAND, fireMissile: true, aimX: tank.x, aimY: tank.y });
      launched.push(...w.events.filter((e) => e.type === 'fire' && e.slot === 'faceR'));
      w.events.length = 0;
    }
    expect(launched.length).toBeGreaterThan(0);
    const first = launched[0] as Extract<SimEvent, { type: 'fire' }>;
    // Out of the rack forward (and the spread), before it has swung toward the tank's bearing.
    expect(Math.abs(angleDiff(b.heading, first.angle))).toBeLessThan(deg(20) + 0.2);
    const missiles = w.projectiles.filter((p) => p.owner === 'player' && p.kind === 'missile');
    expect(missiles.length).toBeGreaterThan(0);
    expect(missiles.every((p) => p.targetId === tank.id)).toBe(true);
  });
});

describe("the Lance's prow: the ram plow, built in", () => {
  it('rams from the start as a Class II with a plow does, and wears', () => {
    const lance = createBehemoth(LANCE, {}, 100, 128);
    const plowed = createBehemoth(C2, {}, 100, 128, ['ramPlow']);
    expect(addonOf(lance, 'ramPlow')!.integrity).toEqual({ hp: 80, max: 80 });
    for (const b of [lance, plowed]) applyObstacle(b, 'heavy', [], b.x + 32, b.y + 4);
    const blade = addonOf(lance, 'ramPlow')!.integrity!;
    expect(blade.hp).toBeLessThan(blade.max);
    // The same ram gear: the blade takes what a plowed Class II's takes at cruise (to the heavier
    // load's hair), and the front plates nothing.
    expect(blade.hp).toBeCloseTo(addonOf(plowed, 'ramPlow')!.integrity!.hp, 1);
    expect(lance.armor.frontRight.hp).toBe(lance.armor.frontRight.max);
    expect(lance.vx / LANCE.speed.cruise).toBeCloseTo(plowed.vx / C2.speed.cruise, 1);
  });

  it('takes Harden and the Breaker at the depot, and can be neither taken off nor sold', () => {
    const run0 = newRun(11, 'lance');
    expect(run0.behemoth.addons.map((a) => a.id)).toEqual(['ramPlow']);
    expect(tracksOf(run0.behemoth, 'ramPlow')).toEqual(['harden', 'breaker']);
    let run: RunState = { ...run0, battle: 1, next: 'depot', salvage: 3000, depot: openDepot({ seed: 11, battle: 1 }, run0.behemoth) };
    run = applyAction(applyAction(run, { kind: 'mod', part: 'ramPlow', track: 'breaker' }), { kind: 'mod', part: 'ramPlow', track: 'harden' });
    expect(addonDef(run.behemoth, 'ramPlow')).toMatchObject({ hp: Math.round(80 * (1 + TRACKS.harden.per)), breaksRock: true });
    expect(breaksRock(restoreBehemoth(run.behemoth, 0, 0))).toBe(true);
    expect(quote(run, { kind: 'removeAddon', addon: 'ramPlow' })).toEqual({ ok: false, reason: 'Built in' });
    expect(applyAction(run, { kind: 'removeAddon', addon: 'ramPlow' })).toBe(run);
    for (let key = 1; key < 60; key++) expect(openDepot({ seed: 3, battle: 1 }, run.behemoth, key, 2).addons.map((a) => a.addon)).not.toContain('ramPlow');
  });
});

describe('the tail sponson', () => {
  const offered = (chassis: 'lance' | 'class2') => {
    const seen = new Set<AddonId>();
    const s = newRun(3, chassis).behemoth;
    for (let key = 1; key < 200; key++) for (const a of openDepot({ seed: 3, battle: 1 }, s, key, key % 5).addons) seen.add(a.addon);
    return seen;
  };

  it('is offered to a Lance and never to a Class II; the flank sponsons, dorsal ring, coax, and twin turret never to a Lance', () => {
    const lance = offered('lance');
    expect(lance.has('tailSponson')).toBe(true);
    for (const id of ['sponsonL', 'sponsonR', 'dorsalRing', 'coax', 'twinTurret'] as AddonId[]) expect(lance.has(id), id).toBe(false);
    expect(offered('class2').has('tailSponson')).toBe(false);
    // Asked for anyway, none of them fits.
    expect(createBehemoth(LANCE, {}, 0, 0, ['sponsonL', 'sponsonR', 'dorsalRing', 'coax', 'twinTurret']).addons.map((a) => a.def.id)).toEqual(['ramPlow']);
  });

  it("fits only a Lance, arrives empty, takes an M gun, and the save keeps it", () => {
    const atDepot = (chassis: 'lance' | 'class2'): RunState => {
      const run = newRun(11, chassis);
      const depot = openDepot({ seed: run.seed, battle: 1 }, run.behemoth);
      depot.addons = [{ addon: 'tailSponson', sold: false }];
      depot.stock = [{ weapon: 'autocannon', sold: false }];
      return { ...run, battle: 1, next: 'depot', salvage: 2000, depot };
    };
    expect(quote(atDepot('class2'), { kind: 'installAddon', stock: 0 })).toEqual({ ok: false, reason: "Doesn't fit" });
    let run = atDepot('lance');
    expect(quote(run, { kind: 'installAddon', stock: 0 })).toEqual({ ok: true, salvage: DEPOT_ADDONS.tailSponson!.price, actions: 1 });
    run = applyAction(run, { kind: 'installAddon', stock: 0 });
    expect(run.behemoth.hardpoints.at(-1)).toMatchObject({ slot: 'tailSponson', weapon: null });
    expect(fits(run.behemoth, 'tailSponson', 'autocannon')).toBe(true);
    expect(fits(run.behemoth, 'tailSponson', 'heavyCannon')).toBe(false);
    expect(fits(run.behemoth, 'tailSponson', 'apGuns')).toBe(false);
    run = applyAction(run, { kind: 'install', slot: 'tailSponson', stock: 0 });
    expect(loadOf(run.behemoth).mass).toBe(loadOf(newRun(11, 'lance').behemoth).mass + ADDONS.tailSponson.mass + WEAPONS.autocannon.mass!);
    expect(parseRun(serializeRun(run))).toEqual(run);
    expect(restoreBehemoth(run.behemoth, 0, 0).hardpoints.find((h) => h.slot.id === 'tailSponson')!.weapon?.id).toBe('autocannon');
  });

  it('covers the rear half-circle', () => {
    const w = battle({ tailSponson: 'autocannon' }, ['tailSponson']);
    bind(w, 'tailSponson', 'rmb');
    expect(aimed(w, 'tailSponson', deg(10), { fireSecondary: true }).shots).toBe(0);
    expect(aimed(w, 'tailSponson', deg(60), { fireSecondary: true }).shots).toBe(0);
    for (const a of [180, 100, -100]) expect(aimed(w, 'tailSponson', deg(a), { fireSecondary: true }, 3).shots, `${a}°`).toBeGreaterThan(0);
  });
});

describe('a run on the Lance', () => {
  it('saves and loads, worn, upgraded, and refitted', () => {
    let run: RunState = { ...newRun(8, 'lance', ['tailSponson', 'trailer'], { tailSponson: 'rotaryGun' }), battle: 2, salvage: 3000, next: 'depot' };
    run = { ...run, depot: openDepot(run, run.behemoth) };
    run = applyAction(run, { kind: 'mod', part: 'ramPlow', track: 'harden' });
    run.behemoth.addons.find((a) => a.id === 'ramPlow')!.hp = 30;
    run.behemoth.armor.frontLeft = 40;
    run.behemoth.hardpoints.find((h) => h.slot === 'casemate')!.hp = 12;
    const loaded = parseRun(serializeRun(run))!;
    expect(loaded).toEqual(run);
    const b = restoreBehemoth(loaded.behemoth, 0, 0);
    expect(b.chassis.id).toBe('lance');
    expect(b.turrets).toEqual([]);
    expect(addonOf(b, 'ramPlow')!.integrity!.hp).toBe(30);
    expect(b.hardpoints.find((h) => h.slot.id === 'tailSponson')!.weapon?.id).toBe('rotaryGun');
  });
});
