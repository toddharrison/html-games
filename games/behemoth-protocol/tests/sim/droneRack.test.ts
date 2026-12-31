import { describe, expect, it } from 'vitest';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import { DEPOT_MODULES, DEPOT_TRACKS } from '../../src/content/depot';
import { DEPOT, MASS, TRAILER_MINE } from '../../src/content/tuning';
import { isDroneBay, moduleLoads, TRAILER_MODULES, type ModuleId } from '../../src/content/trailer';
import { TRACKS, trackMax, type TrackId, type Upgrades } from '../../src/content/upgrades';
import { createBehemoth, IDLE_COMMAND, loadMass, type PlayerCommand } from '../../src/sim/behemoth';
import { devSpawn } from '../../src/sim/dev';
import { ammoMissing, applyAction, bayModule, openDepot, partKind, quote, tracksOf, type DepotState } from '../../src/sim/depot';
import { launchDrones, stepDrones } from '../../src/sim/drones';
import { newRun, restoreBehemoth, snapshotBehemoth, type RunState } from '../../src/sim/run';
import { wreckTrailer } from '../../src/sim/trailer';
import { fitChassis } from '../../src/sim/upgrades';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { hush } from './hush';

/**
 * The Drone rack (SPEC §5.5 "Drone bays", §5.6, §15 "The Drone rack (Dec 30)"): a mod on a drone bay of
 * any kind, on the trailer or in a deck bay, one drone more a level and the drone with it, three levels;
 * and the hunter bay back at two (the user, Dec 30, 2026).
 */

const OPTS = { seed: 1, frameWidth: 480, fieldRows: 21 };
const DT = 1 / 60;
const KINDS = ['droneBay', 'sentinelBay', 'hunterBay'] as const satisfies readonly ModuleId[];
const racks = (part: string, level: number): Upgrades => ({ grades: {}, mods: level > 0 ? { [part]: { rack: level } } : {} });

/** A run with one drone bay of `kind` racked to `level`: in a Class II's trailer's front bay, or a Carrier's first deck bay (with its hangar). */
function racked(kind: ModuleId, level: number, where: 'trailer' | 'deck'): RunState {
  return where === 'trailer'
    ? newRun(1, 'class2', ['trailer'], {}, [kind], racks('bay0', level))
    : newRun(1, 'carrier', [], {}, [], racks('deck0', level), undefined, undefined, undefined, [kind, null, null]);
}

/** A battle with nothing arriving and nothing of the hull's at work but its drones. */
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

/** Sends out every drone of the bay by its own rules: worn treads for repair drones, the dev launch for sentinels, prey in reach for hunters. */
function sendOut(w: World, kind: ModuleId): void {
  const b = w.behemoth;
  if (kind === 'droneBay') {
    b.treads.hp = b.treads.max / 2;
    steps(w, 1);
  } else if (kind === 'sentinelBay') launchDrones(w, 'sentinels');
  else {
    const e = devSpawn(w, 'lightTank', 'near')!;
    e.x = b.x + 120;
    e.y = b.y + 40;
    e.hidden = false;
    steps(w, 1);
  }
}

function atDepot(run: RunState, set: Partial<DepotState> = {}, salvage = 3000): RunState {
  return { ...run, battle: 1, next: 'depot', salvage, depot: { ...openDepot({ seed: run.seed, battle: 1 }, run.behemoth), ...set } };
}

const rack = (bay: string): Extract<import('../../src/sim/depot').DepotAction, { kind: 'mod' }> => ({ kind: 'mod', part: bay, track: 'rack' });
const resale = (price: number, condition = 1) => Math.floor(price * DEPOT.resale * condition);
const spent = (levels: number) => DEPOT_TRACKS.rack.slice(0, levels).reduce((a, b) => a + b, 0);

describe('drones in battle', () => {
  it(
    'a bay of each kind flies two, three, four, five by rack level on a trailer, and three to six from a Carrier hangar, every drone out drawing its power',
    () => {
      const flown: Record<string, number[]> = {};
      for (const where of ['trailer', 'deck'] as const) {
        for (const kind of KINDS) {
          flown[`${where} ${kind}`] = [0, 1, 2, 3].map((level) => {
            const w = world(racked(kind, level, where));
            const bay = where === 'trailer' ? w.behemoth.trailer!.bays[0]! : w.behemoth.deck[0]!;
            expect(bay.loads, `${where} ${kind} ${level}`).toBe(2 + (where === 'deck' ? 1 : 0) + level);
            sendOut(w, kind);
            const out = w.drones.filter((d) => d.alive && d.bay === 0);
            // Each one out draws its own power: nothing else in a drones' step draws any (their guns held).
            for (const d of out) d.cooldown = 1e9;
            const def = bay.def;
            if (!isDroneBay(def)) throw new Error('a drone bay');
            w.behemoth.power.stored = 1000;
            stepDrones(w, DT);
            expect(1000 - w.behemoth.power.stored, `${where} ${kind} ${level}`).toBeCloseTo(out.length * def.power * DT, 9);
            return out.length;
          });
        }
      }
      expect(flown).toEqual({
        'trailer droneBay': [2, 3, 4, 5],
        'trailer sentinelBay': [2, 3, 4, 5],
        'trailer hunterBay': [2, 3, 4, 5],
        'deck droneBay': [3, 4, 5, 6],
        'deck sentinelBay': [3, 4, 5, 6],
        'deck hunterBay': [3, 4, 5, 6],
      });
    },
    30_000,
  );

  it('a hunter bay with no rack flies two on a trailer and three from a Carrier hangar, as the others do', () => {
    expect(KINDS.map((k) => TRAILER_MODULES[k]).map((d) => (isDroneBay(d) ? d.drones : 0))).toEqual([2, 2, 2]);
    expect(newRun(1, 'carrier').behemoth.deck!.map((b) => b?.loads)).toEqual([3, 3, 3]);
    expect(newRun(1, 'class2', ['trailer'], {}, ['hunterBay']).behemoth.trailer!.bays[0]!.loads).toBe(2);
  });

  it('a hull built with racks in its upgrades has those bays full at the racked count', () => {
    const b = createBehemoth(CHASSIS.carrier, {}, 0, 0, [], [], { grades: {}, mods: { deck0: { rack: 3 } } });
    expect(b.deck.map((bay) => [moduleLoads(bay!.def), bay!.loads])).toEqual([
      [6, 6],
      [3, 3],
      [3, 3],
    ]);
    expect(newRun(1, 'carrier', [], {}, [], { grades: {}, mods: { deck0: { rack: 3 } } }).behemoth.deck![0]!.loads).toBe(6);
    expect(newRun(1, 'class2', ['trailer'], {}, ['sentinelBay'], racks('bay0', 3)).behemoth.trailer!.bays[0]!.loads).toBe(5);
  });

  it('a hull whose only mods are racks has exactly the chassis figures it has with none', () => {
    for (const id of Object.keys(CHASSIS) as ChassisId[]) {
      expect(fitChassis(CHASSIS[id], { grades: {}, mods: { bay0: { rack: 2 }, deck0: { rack: 3 } } }), id).toBe(CHASSIS[id]);
    }
  });
});

describe('the Drone rack at the depot', () => {
  it('goes on a drone bay of every kind, on the trailer and the deck, and on nothing else; a drone bay takes nothing else', () => {
    expect(TRACKS.rack).toMatchObject({ name: 'Drone rack', blurb: '+1 drone', mass: 3 });
    expect(trackMax('rack', DEPOT.maxModLevel)).toBe(3);
    expect(DEPOT_TRACKS.rack).toEqual([40, 60, 90]);
    for (const kind of KINDS) {
      const s = newRun(1, 'class2', ['trailer'], {}, [kind, 'missilePod']).behemoth;
      expect(partKind(s, 'bay0'), kind).toBe('droneBay');
      expect(tracksOf(s, 'bay0'), kind).toEqual(['rack']);
      // A pod takes none.
      expect(tracksOf(s, 'bay1'), kind).toEqual([]);
    }
    const carrier = newRun(1, 'carrier').behemoth;
    for (const id of ['deck0', 'deck1', 'deck2']) expect(tracksOf(carrier, id), id).toEqual(['rack']);
    // Only a drone bay takes it.
    const others = (Object.keys(TRACKS) as TrackId[]).filter((t) => t !== 'rack');
    for (const t of others) expect(TRACKS[t].on, t).not.toContain('droneBay');
    const plain = newRun(1, 'class2', ['trailer', 'ramPlow'], {}, ['ammoBunker', null]).behemoth;
    for (const id of ['treads', 'reactor', 'fireControl', 'turret', 'armor.front', 'ramPlow', 'trailer']) expect(tracksOf(plain, id), id).not.toContain('rack');
    // Another module, and an empty bay: refused.
    const run = atDepot(newRun(1, 'class2', ['trailer'], {}, ['auxGenerator', null]));
    expect(quote(run, rack('bay0'))).toEqual({ ok: false, reason: "Doesn't apply" });
    expect(quote(run, rack('bay1'))).toEqual({ ok: false, reason: "Doesn't apply" });
  });

  it('a level: its price and one action, 3 t at the towed share on a trailer, the bay flying one more and holding it; refused at three', () => {
    let run = atDepot(newRun(1, 'class2', ['trailer'], {}, ['hunterBay']));
    const actions = run.depot!.actions;
    for (let level = 0; level < 3; level++) {
      expect(quote(run, rack('bay0'))).toEqual({ ok: true, salvage: DEPOT_TRACKS.rack[level], actions: 1 });
      const mass = loadMass(restoreBehemoth(run.behemoth, 0, 0));
      run = applyAction(run, rack('bay0'));
      expect(loadMass(restoreBehemoth(run.behemoth, 0, 0)) - mass).toBeCloseTo(MASS.towed * TRACKS.rack.mass, 9);
      expect(run.behemoth.mods.bay0).toEqual({ rack: level + 1 });
      expect(bayModule(run.behemoth, 'bay0')).toMatchObject({ drones: 3 + level });
      expect(run.behemoth.trailer!.bays[0]!.loads).toBe(3 + level);
    }
    expect(run.salvage).toBe(3000 - 40 - 60 - 90);
    expect(run.depot!.actions).toBe(actions - 3);
    expect(quote(run, rack('bay0'))).toEqual({ ok: false, reason: 'Maxed' });
    // In battle, five out of five.
    expect(restoreBehemoth(run.behemoth, 0, 0).trailer!.bays[0]).toMatchObject({ loads: 5, def: { drones: 5 } });
  });

  it('on the deck, its tons weigh in full', () => {
    let run = atDepot(newRun(1, 'carrier'));
    const mass = loadMass(restoreBehemoth(run.behemoth, 0, 0));
    run = applyAction(run, rack('deck2'));
    expect(loadMass(restoreBehemoth(run.behemoth, 0, 0)) - mass).toBe(TRACKS.rack.mass);
    expect(run.behemoth.deck![2]).toMatchObject({ module: 'hunterBay', loads: 4 });
    expect(bayModule(run.behemoth, 'deck2')).toMatchObject({ drones: 4 });
  });

  it('a bay short of drones stays short by the same, and a rearm fills it to the new count at the price a drone', () => {
    const start = newRun(1, 'class2', ['trailer'], {}, ['droneBay']);
    start.behemoth.trailer!.bays[0]!.loads = 1;
    let run = applyAction(atDepot(start), rack('bay0'));
    expect(run.behemoth.trailer!.bays[0]!.loads).toBe(2);
    expect(ammoMissing(run.behemoth, 'bay0')).toBe(1);
    expect(quote(run, { kind: 'rearm', slot: 'bay0' })).toEqual({ ok: true, salvage: DEPOT.rearmBase + DEPOT_MODULES.droneBay.loadPrice!, actions: 1 });
    run = applyAction(run, { kind: 'rearm', slot: 'bay0' });
    expect(run.behemoth.trailer!.bays[0]!.loads).toBe(3);
  });
});

describe('the rack belongs to the bay', () => {
  /** At a depot, a trailer with a hunter bay racked twice and a sentinel bay racked once. */
  const fitted = (set: Partial<DepotState> = {}) => atDepot(newRun(1, 'class2', ['trailer'], {}, ['hunterBay', 'sentinelBay'], { grades: {}, mods: { bay0: { rack: 2 }, bay1: { rack: 1 } } }), set);

  it('taken out: its levels go, and they add to its resale, scaled by its condition', () => {
    let run = fitted();
    expect(quote(run, { kind: 'removeModule', bay: 0 })).toEqual({ ok: true, salvage: -resale(DEPOT_MODULES.hunterBay.price + spent(2)), actions: 0 });
    run.behemoth.trailer!.bays[0]!.hp = TRAILER_MODULES.hunterBay.hp / 2;
    expect(quote(run, { kind: 'removeModule', bay: 0 })).toEqual({ ok: true, salvage: -resale(DEPOT_MODULES.hunterBay.price + spent(2), 0.5), actions: 0 });
    run = applyAction(run, { kind: 'removeModule', bay: 0 });
    expect(run.behemoth.mods).toEqual({ bay1: { rack: 1 } });
  });

  it('swapped for another module: its levels go, and they come off the price; the new module flies its own count', () => {
    let run = fitted({ modules: [{ module: 'droneBay', sold: false }] });
    expect(quote(run, { kind: 'installModule', stock: 0, bay: 0 })).toEqual({ ok: true, salvage: DEPOT_MODULES.droneBay.price - resale(DEPOT_MODULES.hunterBay.price + spent(2)), actions: 1 });
    run = applyAction(run, { kind: 'installModule', stock: 0, bay: 0 });
    expect(run.behemoth.mods).toEqual({ bay1: { rack: 1 } });
    expect(run.behemoth.trailer!.bays[0]).toMatchObject({ module: 'droneBay', loads: 2 });
    expect(bayModule(run.behemoth, 'bay0')).toMatchObject({ drones: 2 });
  });

  it('carried off with the trailer: every bay’s levels go, and they add to its resale', () => {
    const bare = atDepot(newRun(1, 'class2', ['trailer'], {}, ['hunterBay', 'sentinelBay']));
    let run = fitted();
    const with_ = quote(run, { kind: 'removeAddon', addon: 'trailer' });
    const without = quote(bare, { kind: 'removeAddon', addon: 'trailer' });
    if (!with_.ok || !without.ok) throw new Error('both sell');
    const rackBack = resale(DEPOT_MODULES.hunterBay.price + spent(2)) - resale(DEPOT_MODULES.hunterBay.price) + resale(DEPOT_MODULES.sentinelBay.price + spent(1)) - resale(DEPOT_MODULES.sentinelBay.price);
    expect(without.salvage - with_.salvage).toBe(rackBack);
    run = applyAction(run, { kind: 'removeAddon', addon: 'trailer' });
    expect(run.behemoth.mods).toEqual({});
  });

  it('a bigger trailer bought: each bay keeps its levels, its drones, and its place', () => {
    let run = fitted({ addons: [{ addon: 'heavyTrailer', sold: false }] });
    run.behemoth.trailer!.bays[0]!.loads = 3;
    run = applyAction(run, { kind: 'installAddon', stock: 0 });
    expect(run.behemoth.addons.map((a) => a.id)).toEqual(['heavyTrailer']);
    expect(run.behemoth.mods).toEqual({ bay0: { rack: 2 }, bay1: { rack: 1 } });
    expect(run.behemoth.trailer!.bays.map((bay) => bay && [bay.module, bay.loads])).toEqual([['hunterBay', 3], ['sentinelBay', 3], null]);
    expect([bayModule(run.behemoth, 'bay0'), bayModule(run.behemoth, 'bay1')].map((d) => d && isDroneBay(d) && d.drones)).toEqual([4, 3]);
  });

  it('lost with the trailer in a battle, wrecked or jettisoned: the snapshot after it carries no rack for its bays, and the hull none of their tons; a deck bay keeps its own', () => {
    const upgrades: Upgrades = { grades: {}, mods: { bay0: { rack: 3 }, deck2: { rack: 1 } } };
    const towing = () => newRun(1, 'carrier', ['trailer'], {}, ['hunterBay', null], upgrades);
    // The same Carrier with no trailer, in the same quiet battle (its point defense off).
    const alone = loadMass(world(newRun(1, 'carrier', [], {}, [], { grades: {}, mods: { deck2: { rack: 1 } } })).behemoth);
    for (const how of ['wrecked', 'jettisoned'] as const) {
      const w = world(towing());
      if (how === 'wrecked') {
        wreckTrailer(w);
        steps(w, 1);
      } else steps(w, Math.ceil(TRAILER_MINE.jettisonHold * 60) + 1, { jettison: true });
      expect(w.behemoth.trailer!.status, how).toBe(how);
      expect(loadMass(w.behemoth), how).toBe(alone);
      const s = snapshotBehemoth(w.behemoth);
      expect(s.mods, how).toEqual({ deck2: { rack: 1 } });
      expect(loadMass(restoreBehemoth(s, 0, 0)), how).toBe(alone);
    }
    // Still in tow, it keeps them.
    expect(snapshotBehemoth(world(towing()).behemoth).mods).toEqual(upgrades.mods);
  });
});
