import { afterEach, describe, expect, it } from 'vitest';
import { ADDONS, type AddonId } from '../../src/content/addons';
import { CHASSIS, type ChassisDef, type ChassisId } from '../../src/content/chassis';
import { DEPOT_MODULES } from '../../src/content/depot';
import { DEPOT, TRAILER_MINE } from '../../src/content/tuning';
import { moduleBlurb, TRAILER_MODULES, type DroneBayModule, type HunterBayModule, type ModuleId } from '../../src/content/trailer';
import { WEAPONS, type WeaponId } from '../../src/content/weapons';
import { loadoutFrom } from '../../src/config';
import { paramValues } from '../../src/params';
import { parseRun, serializeRun } from '../../src/save/runSave';
import bootSource from '../../src/scenes/BootScene.ts?raw';
import {
  capacitorSize,
  component,
  damageComponent,
  hullToWorld,
  IDLE_COMMAND,
  loadMass,
  powerOutput,
  reactorOutput,
  soak,
  type PlayerCommand,
} from '../../src/sim/behemoth';
import { applyAction, openDepot, quote, type DepotAction } from '../../src/sim/depot';
import { devMissileSalvo, devSpawn } from '../../src/sim/dev';
import { launchDrones } from '../../src/sim/drones';
import { practiceRun } from '../../src/sim/practice';
import { newRun, restoreBehemoth, snapshotBehemoth, type RunState } from '../../src/sim/run';
import { wreckTrailer } from '../../src/sim/trailer';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { hush } from './hush';

/** Deck bays (SPEC §5.5 "Deck bays"), on the Carrier's and the Strider's placeholders. */

const OPTS = { seed: 1, frameWidth: 480, fieldRows: 21 };
const D = TRAILER_MODULES.droneBay as DroneBayModule;
const H = TRAILER_MODULES.hunterBay as HunterBayModule;

function run(chassis: ChassisId, deck?: (ModuleId | null)[], bays: (ModuleId | null)[] = [], addons: AddonId[] = bays.length > 0 ? ['trailer'] : [], weapons: Record<string, WeaponId> = {}): RunState {
  return newRun(1, chassis, addons, weapons, bays, undefined, undefined, undefined, undefined, deck);
}

/** A battle with nothing arriving and nothing of the hull's at work but its drones (`hush`). */
function world(r: RunState): World {
  const w = createWorld({ ...OPTS, behemoth: r.behemoth });
  w.encounter.off = true;
  w.enemies.length = 0;
  w.dev.frozen = true;
  hush(w, { drones: true });
  for (const h of w.behemoth.hardpoints) if (h.weapon?.projectile.kind === 'intercept') h.weapon = null;
  return w;
}

function steps(w: World, n: number, cmd: Partial<PlayerCommand> = {}) {
  for (let i = 0; i < n; i++) stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y, ...cmd });
}

const events = (w: World, type: string) => w.events.filter((e) => e.type === type);
const pad = (w: World, i: number) => hullToWorld(w.behemoth, CHASSIS[w.behemoth.chassis.id].deckBays![i]!.at);
/** The trailer's bays come first in a drone's numbering, then the deck bays. */
const deckDrones = (w: World, i: number) => w.drones.filter((d) => d.bay === (w.behemoth.trailer?.bays.length ?? 0) + i);

describe('deck bays on the placeholders', () => {
  it('the Carrier has three, with hangars, starting with a repair, a sentinel, and a hunter bay; the Strider one, empty', () => {
    const carrier = run('carrier').behemoth;
    expect(carrier.deck!.map((b) => b?.module)).toEqual(['droneBay', 'sentinelBay', 'hunterBay']);
    // One drone more than a trailer's bay flies: three repair drones, three sentinels, three hunters.
    expect(carrier.deck!.map((b) => b?.loads)).toEqual([3, 3, 3]);
    expect(run('strider').behemoth.deck).toEqual([null]);
    expect(run('class2').behemoth.deck).toBeUndefined();
  });

  it('a deck module weighs in full, behind the armor, and what gets through the armor can reach it', () => {
    const w = world(run('carrier'));
    const b = w.behemoth;
    const empty = world(run('carrier', [null, null, null])).behemoth;
    expect(loadMass(b) - loadMass(empty)).toBe(3 * D.mass);
    expect(component(b, 'deck1')).toBe(b.deck[1]!.integrity);
    // The armor takes it first; once it's gone, a share of what comes through the flank lands on the deck modules.
    soak(b, 'left', 1, w.rng, w.events, 'heat');
    expect(events(w, 'componentDamaged')).toHaveLength(0);
    b.armor.left.hp = 0;
    for (let i = 0; i < 400; i++) soak(b, 'left', 0.01, w.rng, w.events, 'heat');
    const hits = (id: string) => events(w, 'componentDamaged').filter((e) => 'component' in e && e.component === id).length;
    expect(hits('deck1')).toBeGreaterThan(0);
    // The fore bay isn't reached from behind.
    w.events.length = 0;
    b.armor.rear.hp = 0;
    for (let i = 0; i < 400; i++) soak(b, 'rear', 0.01, w.rng, w.events, 'heat');
    expect(hits('deck0')).toBe(0);
    expect(hits('deck2')).toBeGreaterThan(0);
  });
});

describe('drones from a deck bay', () => {
  it('fly three from a hangar deck bay, two from the Strider\'s and from a trailer, launching from and landing on the pad', () => {
    const carrier = world(run('carrier', [null, 'sentinelBay', null], ['sentinelBay']));
    devMissileSalvo(carrier, 1);
    steps(carrier, 1);
    expect(deckDrones(carrier, 1)).toHaveLength(3);
    expect(carrier.drones.filter((d) => d.bay === 0)).toHaveLength(2);
    // Off the deck bay's pad (one step's flight from it).
    for (const d of deckDrones(carrier, 1)) expect(Math.hypot(d.x - pad(carrier, 1).x, d.y - pad(carrier, 1).y)).toBeLessThan(5);

    const strider = world(run('strider', ['sentinelBay']));
    devMissileSalvo(strider, 1);
    steps(strider, 1);
    expect(strider.drones).toHaveLength(2);

    // With nothing left to shoot they go home after their idle time, land on the pad, and are docked again.
    carrier.projectiles.length = 0;
    const idle = TRAILER_MODULES.sentinelBay.kind === 'sentinels' ? TRAILER_MODULES.sentinelBay.idle : 0;
    let landed = false;
    for (let i = 0; i < 60 * (idle + 5) && !landed; i++) {
      const before = deckDrones(carrier, 1).map((d) => ({ x: d.x, y: d.y }));
      steps(carrier, 1);
      if (deckDrones(carrier, 1).length === 0) {
        landed = true;
        // The last of them was over the pad when it docked.
        const p = pad(carrier, 1);
        expect(before.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 10)).toBe(true);
      }
    }
    expect(landed).toBe(true);
    expect(carrier.behemoth.deck[1]!.loads).toBe(3);
  });

  it('hunters go out three at a time from a hangar', () => {
    const w = world(run('carrier', [null, null, 'hunterBay']));
    const e = devSpawn(w, 'lightTank', 'near')!;
    e.x = w.behemoth.x + 120;
    e.y = w.behemoth.y + 40;
    e.hidden = false;
    steps(w, 1);
    expect(deckDrones(w, 2)).toHaveLength(3);
    expect(w.drones.every((d) => d.task === 'hunt')).toBe(true);
  });

  it('repair drones revive an Immobilized hull from a deck bay', () => {
    const w = world(run('carrier'));
    damageComponent(w.behemoth, 'treads', 999, w.events, 'none');
    steps(w, 1);
    expect(events(w, 'reviveStarted')).toHaveLength(1);
    expect(deckDrones(w, 0)).toHaveLength(3);
    for (let t = 0; t < 60 * 20 && w.behemoth.immobilized; t++) steps(w, 1);
    expect(w.behemoth.immobilized).toBe(false);
    expect(w.revived).toBe(true);
  });

  it('a wrecked deck module loses its drones', () => {
    const w = world(run('carrier'));
    launchDrones(w, 'sentinels');
    expect(deckDrones(w, 1).length).toBeGreaterThan(0);
    damageComponent(w.behemoth, 'deck1', 999, w.events, 'none');
    steps(w, 1);
    expect(deckDrones(w, 1)).toHaveLength(0);
    expect(w.behemoth.deck[1]!.loads).toBe(0);
  });
});

describe('other modules in a deck bay', () => {
  it('a pod fires from the deck bay', () => {
    const w = world(run('carrier', ['missilePod', null, null]));
    const b = w.behemoth;
    const pod = b.hardpoints.find((h) => h.slot.id === 'deck0')!;
    expect(pod.slot.position).toBe('deck');
    expect(pod.weapon?.id).toBe('podMissiles');
    steps(w, 30, { fireMissile: true, aimX: b.x + 300 });
    const fired = w.projectiles.filter((p) => p.weapon.id === 'podMissiles');
    expect(fired.length).toBeGreaterThan(0);
  });

  it('a bunker feeds a hull weapon that runs dry', () => {
    // A missile rack on the island: the Carrier's own guns use no ammo.
    const w = world(run('carrier', ['ammoBunker', null, null], [], [], { island: 'missileRack' }));
    const b = w.behemoth;
    const rack = b.hardpoints.find((h) => h.weapon?.id === 'missileRack')!;
    rack.ammo = 0;
    steps(w, 2);
    expect(b.deck[0]!.feeding?.slot).toBe(rack.slot.id);
    steps(w, 60 * 5);
    expect(rack.ammo).toBe(WEAPONS.missileRack.ammo);
    expect(events(w, 'reloaded')).toHaveLength(1);
  });

  it('a generator adds its power and capacitor', () => {
    const b = world(run('strider', ['auxGenerator'])).behemoth;
    const gen = TRAILER_MODULES.auxGenerator;
    if (gen.kind !== 'generator') throw new Error('a generator');
    expect(powerOutput(b)).toBeCloseTo(reactorOutput(b) + gen.output);
    expect(capacitorSize(b)).toBe(b.chassis.reactor.capacitor + gen.capacitor);
  });
});

describe('the trailer and the deck bays', () => {
  it('a Carrier towing a trailer works both sets of bays', () => {
    const w = world(run('carrier', [null, 'sentinelBay', null], ['sentinelBay', 'ammoBunker'], ['trailer'], { island: 'missileRack' }));
    devMissileSalvo(w, 1);
    steps(w, 1);
    expect(w.drones).toHaveLength(2 + 3);
    const rack = w.behemoth.hardpoints.find((h) => h.weapon?.id === 'missileRack')!;
    rack.ammo = 0;
    steps(w, 2);
    expect(w.behemoth.trailer!.bays[1]!.feeding?.slot).toBe(rack.slot.id);
  });

  it('losing the trailer takes nothing from the deck bays: wrecked or jettisoned', () => {
    for (const how of ['wrecked', 'jettisoned'] as const) {
      const w = world(run('carrier', [null, 'sentinelBay', null], ['sentinelBay']));
      if (how === 'wrecked') {
        wreckTrailer(w);
        steps(w, 1);
      } else {
        // Out when it's cut loose (a jettison has no blast to catch them).
        devMissileSalvo(w, 1);
        steps(w, Math.ceil(TRAILER_MINE.jettisonHold * 60) + 1, { jettison: true });
      }
      expect(w.behemoth.trailer!.status).toBe(how);
      expect(w.drones.filter((d) => d.bay === 0)).toHaveLength(0);
      expect(w.behemoth.deck[1]).toMatchObject({ loads: 3, integrity: { hp: TRAILER_MODULES.sentinelBay.hp } });
      w.projectiles.length = 0;
      devMissileSalvo(w, 1);
      steps(w, 60);
      expect(deckDrones(w, 1)).toHaveLength(3);
      expect(snapshotBehemoth(w.behemoth).deck![1]).toMatchObject({ module: 'sentinelBay', loads: 3 });
    }
  });
});

describe('deck bays at the depot', () => {
  /** A Carrier at a depot with these modules for sale, and salvage to spend; towing a trailer with a sentinel bay. */
  function atDepot(modules: ModuleId[]): RunState {
    const r = run('carrier', undefined, ['sentinelBay']);
    r.depot = { ...openDepot(r, r.behemoth), modules: modules.map((module) => ({ module, sold: false })) };
    r.salvage = 5000;
    return r;
  }

  it('install and swap as a trailer bay: priced the same, the old module selling back', () => {
    const r = atDepot(['missilePod']);
    const deck = quote(r, { kind: 'installModule', stock: 0, bay: 'deck1' });
    const trailer = quote(r, { kind: 'installModule', stock: 0, bay: 0 });
    expect(deck).toEqual(trailer);
    expect(deck).toMatchObject({ ok: true, salvage: DEPOT_MODULES.missilePod.price - Math.floor(DEPOT_MODULES.sentinelBay.price * DEPOT.resale) });
    const after = applyAction(r, { kind: 'installModule', stock: 0, bay: 'deck1' });
    expect(after.behemoth.deck![1]!.module).toBe('missilePod');
    expect(after.behemoth.hardpoints.find((h) => h.slot === 'deck1')).toMatchObject({ weapon: 'podMissiles', ammo: WEAPONS.podMissiles.ammo });
    // Swapped again for a hunter bay: the pod's hardpoint goes, and the hangar's six drones come (one over its five).
    const again = applyAction({ ...after, depot: { ...after.depot!, modules: [{ module: 'hunterBay', sold: false }] } }, { kind: 'installModule', stock: 0, bay: 'deck1' });
    expect(again.behemoth.hardpoints.find((h) => h.slot === 'deck1')).toBeUndefined();
    expect(again.behemoth.deck![1]).toEqual({ module: 'hunterBay', hp: H.hp, loads: H.drones + 1 });
  });

  it('empty as a trailer bay, and refuse what a trailer bay refuses', () => {
    const r = atDepot(['missilePod']);
    const out = quote(r, { kind: 'removeModule', bay: 'deck0' });
    expect(out).toEqual(quote(r, { kind: 'removeModule', bay: 0 }) && { ok: true, salvage: -Math.floor(DEPOT_MODULES.droneBay.price * DEPOT.resale), actions: 0 });
    const emptied = applyAction(r, { kind: 'removeModule', bay: 'deck0' });
    expect(emptied.behemoth.deck![0]).toBeNull();
    expect(quote(emptied, { kind: 'removeModule', bay: 'deck0' })).toEqual({ ok: false, reason: 'Empty' });
    expect(quote(r, { kind: 'installModule', stock: 0, bay: 'deck3' })).toEqual({ ok: false, reason: 'No such bay' });
    const sold = applyAction(r, { kind: 'installModule', stock: 0, bay: 'deck0' });
    expect(quote(sold, { kind: 'installModule', stock: 0, bay: 'deck2' })).toEqual({ ok: false, reason: 'Sold' });
    // A Class II has no deck bays.
    const c2 = newRun(1, 'class2', ['trailer'], {}, []);
    c2.depot = { ...openDepot(c2, c2.behemoth), modules: [{ module: 'missilePod', sold: false }] };
    c2.salvage = 5000;
    expect(quote(c2, { kind: 'installModule', stock: 0, bay: 'deck0' })).toEqual({ ok: false, reason: 'No such bay' });
  });

  it('repair a deck module, rearm its hunters, and replace its lost drones, priced as a trailer bay', () => {
    const r = atDepot([]);
    const s = r.behemoth;
    s.deck![1]!.hp = 10;
    s.trailer!.bays[0]!.hp = 10;
    const repair = (id: string): DepotAction => ({ kind: 'repair', component: id });
    expect(quote(r, repair('deck1'))).toEqual(quote(r, repair('bay0')));
    expect(applyAction(r, repair('deck1')).behemoth.deck![1]!.hp).toBe(TRAILER_MODULES.sentinelBay.hp);

    s.deck![2]!.loads = 1;
    const rearm = quote(r, { kind: 'rearm', slot: 'deck2' });
    expect(rearm).toEqual({ ok: true, salvage: DEPOT.rearmBase + 2 * DEPOT_MODULES.hunterBay.loadPrice!, actions: 1 });
    expect(applyAction(r, { kind: 'rearm', slot: 'deck2' }).behemoth.deck![2]).toMatchObject({ loads: 3 });

    s.deck![0]!.loads = 0;
    expect(quote(r, { kind: 'rearm', slot: 'deck0' })).toEqual({ ok: true, salvage: DEPOT.rearmBase + 3 * DEPOT_MODULES.droneBay.loadPrice!, actions: 1 });
    expect(applyAction(r, { kind: 'rearm', slot: 'deck0' }).behemoth.deck![0]!.loads).toBe(3);
  });

  it('offers modules to a hull with a deck bay, and none to one with no bay of either kind', () => {
    const depots = (chassis: ChassisId) => Array.from({ length: 12 }, (_, key) => openDepot({ seed: 3, battle: 1 }, run(chassis).behemoth, key));
    // A Class II with no trailer sees modules only where a trailer is for sale.
    for (const d of depots('class2')) if (!d.addons.some((a) => ADDONS[a.addon].kind === 'trailer')) expect(d.modules).toEqual([]);
    for (const hull of ['carrier', 'strider'] as const) expect(depots(hull).every((d) => d.modules.length > 0)).toBe(true);
  });
});

describe('the run save', () => {
  it('round trips deck modules: damage, drones lost', () => {
    const r = run('carrier', ['droneBay', 'missilePod', 'hunterBay']);
    const w = world(r);
    const b = w.behemoth;
    b.deck[0]!.integrity.hp = 12;
    b.deck[0]!.loads = 1;
    b.deck[2]!.loads = 2;
    const pod = b.hardpoints.find((h) => h.slot.id === 'deck1')!;
    pod.integrity.hp = 20;
    pod.ammo = 1;
    const saved = { ...r, behemoth: snapshotBehemoth(b) };
    const loaded = parseRun(serializeRun(saved))!;
    expect(loaded).toEqual(saved);
    const back = restoreBehemoth(loaded.behemoth, 0, 0);
    expect(back.deck[0]).toMatchObject({ loads: 1, integrity: { hp: 12 } });
    expect(back.deck[2]).toMatchObject({ loads: 2 });
    expect(back.deck[1]!.integrity).toBe(back.hardpoints.find((h) => h.slot.id === 'deck1')!.integrity);
    expect(back.hardpoints.find((h) => h.slot.id === 'deck1')).toMatchObject({ ammo: 1, integrity: { hp: 20 } });
  });

  it('a save without the deck bays (older) loads with every deck bay empty', () => {
    const r = run('carrier');
    delete r.behemoth.deck;
    const loaded = parseRun(serializeRun(r))!;
    expect(loaded).not.toBeNull();
    expect(restoreBehemoth(loaded.behemoth, 0, 0).deck).toEqual([null, null, null]);
    const w = world(loaded);
    steps(w, 30);
    expect(w.behemoth.destroyed).toBe(false);
  });

  it('refuses a deck bay holding something that is not a module', () => {
    const r = run('carrier');
    const text = serializeRun(r).replace('"module":"sentinelBay"', '"module":"nonsense"');
    expect(parseRun(text)).toBeNull();
  });
});

describe('a traverse mod on a hull with no turret ring (the Lance: its mounts lay even a gun that does not turn)', () => {
  it('is sold for the casemate, and lays it faster', () => {
    const at = (r: RunState): RunState => ({ ...r, battle: 1, next: 'depot', salvage: 5000, depot: openDepot({ seed: r.seed, battle: 1 }, r.behemoth) });
    const plain = at(newRun(1, 'lance'));
    expect(WEAPONS.heavyCannon.traverseDegPerSec).toBe(0);
    expect(quote(plain, { kind: 'mod', part: 'casemate', track: 'traverse' }).ok).toBe(true);
    const modded = applyAction(plain, { kind: 'mod', part: 'casemate', track: 'traverse' });
    // The cursor 12° off the bow (inside its 15° arc) for a tenth of a second: the modded casemate has swung further.
    const swing = (r: RunState): number => {
      const w = createWorld({ ...OPTS, behemoth: r.behemoth });
      w.encounter.off = true;
      const b = w.behemoth;
      const h = b.hardpoints.find((q) => q.slot.id === 'casemate')!;
      const off = (12 * Math.PI) / 180;
      for (let i = 0; i < 6; i++) stepWorld(w, { ...IDLE_COMMAND, aimX: b.x + Math.cos(b.heading + off) * 200, aimY: b.y + Math.sin(b.heading + off) * 200 });
      return Math.abs(h.angle);
    };
    expect(swing(modded)).toBeGreaterThan(swing(plain) * 1.05);
    // A hull with a ring still refuses it for a gun that doesn't turn.
    expect(quote(at(newRun(11)), { kind: 'mod', part: 'spine', track: 'traverse' })).toEqual({ ok: false, reason: 'Fixed weapon' });
  });
});

describe("the modules' words", () => {
  it('name no drone count (a hangar flies more than a trailer bay), and speak of the drive a hull has', () => {
    for (const m of Object.values(TRAILER_MODULES)) expect(m.blurb, m.id).not.toMatch(/\b(one|two|three|four|\d+) (\w+ )?drones\b/i);
    expect(moduleBlurb(D, 'treads')).toBe('Drones patch the treads, and revive you once a battle.');
    expect(moduleBlurb(D, 'legs')).toMatch(/patch the legs/);
    expect(moduleBlurb(D, 'skirts')).toMatch(/patch the skirts/);
  });
});

describe('the practice param', () => {
  it('?deck= fills the deck bays of the run a practice URL starts (- empties one; without it, the hull\'s own)', () => {
    const deck = (q: string) => practiceRun(3, loadoutFrom(paramValues(new URLSearchParams(q)))).behemoth.deck?.map((b) => b?.module ?? null);
    expect(deck('chassis=carrier&deck=missilePod,-,hunterBay')).toEqual(['missilePod', null, 'hunterBay']);
    expect(deck('chassis=carrier')).toEqual(['droneBay', 'sentinelBay', 'hunterBay']);
    expect(deck('chassis=strider&deck=ammoBunker')).toEqual(['ammoBunker']);
    // The boot scene (Phaser, not run here) builds its practice run from the same reading of the URL.
    expect(bootSource).toMatch(/\{[^}]*\bloadout\b[^}]*\} = page\(\);[\s\S]*practiceRun\(\s*seed,\s*loadout,/);
  });
});

describe('repair drones on a hull with several drive sets of its own', () => {
  const saved = CHASSIS.carrier;
  afterEach(() => {
    CHASSIS.carrier = saved;
  });

  it('hover over the set they mend, not the first', () => {
    const first = saved.drive.sets[0]!;
    const other = { ...first, id: 'legB', name: 'Leg B', anchors: [{ x: -20, y: -18 }] };
    CHASSIS.carrier = { ...saved, drive: { ...saved.drive, sets: [first, other] } } as ChassisDef;
    const w = world(run('carrier'));
    damageComponent(w.behemoth, 'legB', 50, w.events, 'none');
    steps(w, 60 * 2);
    const working = w.drones.filter((d) => d.target === 'legB');
    expect(working.length).toBeGreaterThan(0);
    // Over the leg's anchor, a little outboard of it.
    const spot = hullToWorld(w.behemoth, { x: -20, y: -22 });
    for (const d of working) expect(Math.hypot(d.x - spot.x, d.y - spot.y)).toBeLessThan(2);
  });
});
