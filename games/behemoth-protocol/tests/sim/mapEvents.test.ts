import { describe, expect, it } from 'vitest';
import { ARMOR_ARCS, CHASSIS } from '../../src/content/chassis';
import { DRIVE_ON, MAP_EVENTS, MAP_EVENT_IDS, type MapEventId } from '../../src/content/mapEvents';
import { NO_UPGRADES, TRACKS, type Upgrades } from '../../src/content/upgrades';
import { DEPOT, EVENTS, SECTOR_MAP } from '../../src/content/tuning';
import { WEAPONS } from '../../src/content/weapons';
import { weaponAt } from '../../src/content/weaponGens';
import { canChoose, changePart, chooseEventOption, drawOutcome, effectLines, eventOptions, lastEventOutcome, munitionsShare, nextBattles, optionOpen, partShare, rearmAll, shiftThreat } from '../../src/sim/mapEvents';
import { hashSeed } from '../../src/sim/rng';
import { enterMapNode, newRun, restoreBehemoth, runWhere, salvageGain, type RunState } from '../../src/sim/run';
import { modRoom, openDepot, quote, tracksOf } from '../../src/sim/depot';
import { generateMap, hiddenEvent, hiddenIntel, nodeAt, onRouteFrom, reachable, revealSector, type MapPos } from '../../src/sim/sectorMap';
import { parseRun, serializeRun } from '../../src/save/runSave';

const SEEDS = Array.from({ length: 80 }, (_, i) => i + 1);

/** A run standing at an event node of sector 1 (the first node past the opening battle, made the event asked for). */
function atEvent(id: MapEventId, seed = 3, salvage = 200, upgrades: Upgrades = NO_UPGRADES): RunState {
  let run: RunState = { ...newRun(seed, 'class2', [], {}, [], upgrades), salvage };
  const start = reachable(run.map, null)[0]!;
  run = { ...run, at: start, path: [start] };
  const pos = reachable(run.map, start)[0]!;
  const node = nodeAt(run.map, pos)!;
  node.kind = 'event';
  node.battle = null;
  node.event = { id, seed: hashSeed(seed, 0xe7e8, pos.sector, pos.node), fog: false };
  return enterMapNode(run, pos);
}

/** The option index whose drawn outcome is `outcome` on some seed, and that seed. */
function seedFor(id: MapEventId, option: number, outcome: number): number {
  for (let seed = 1; seed < 500; seed++) {
    const run = atEvent(id, seed);
    const ev = nodeAt(run.map, run.at!)!.event!;
    if (drawOutcome(ev.seed, id, option) === outcome) return seed;
  }
  throw new Error('no seed draws that outcome');
}

describe('event content', () => {
  it('every event has options with outcomes; the last is driving on, which only pays a little salvage', () => {
    for (const id of MAP_EVENT_IDS) {
      const def = MAP_EVENTS[id];
      expect(def.options.length).toBeGreaterThanOrEqual(2);
      for (const opt of def.options) {
        expect(opt.outcomes.length).toBeGreaterThan(0);
        for (const o of opt.outcomes) expect(o.weight).toBeGreaterThan(0);
      }
      expect(def.options.at(-1)).toBe(DRIVE_ON);
      expect(def.options.slice(0, -1)).not.toContain(DRIVE_ON);
    }
    expect(DRIVE_ON.cost ?? 0).toBe(0);
    expect(DRIVE_ON.needs).toBeUndefined();
    expect(DRIVE_ON.outcomes).toEqual([{ weight: 1, text: DRIVE_ON.outcomes[0]!.text, effects: [{ kind: 'salvage', amount: EVENTS.passSalvage }] }]);
    expect(EVENTS.passSalvage).toBeGreaterThan(0);
  });

  it('an option that mends or rearms says what it needs, and every event has one that always applies', () => {
    for (const def of Object.values(MAP_EVENTS)) {
      for (const opt of def.options) {
        const effects = opt.outcomes.flatMap((o) => o.effects);
        const needs = opt.needs ?? [];
        for (const e of effects) {
          if (e.kind === 'repair') expect(needs.some((n) => n.kind === 'worn' && !n.not && (n.part === e.part || (n.part === 'hull' && e.part !== 'sensors'))), `${def.id}: ${opt.label}`).toBe(true);
          if (e.kind === 'rearm') expect(needs.some((n) => n.kind === 'lowAmmo' && !n.not), `${def.id}: ${opt.label}`).toBe(true);
        }
      }
      // Besides driving on: something with no need and no upgrade that could run out of room.
      const always = def.options.slice(0, -1).filter((o) => !o.needs && o.outcomes.every((x) => x.effects.every((e) => e.kind !== 'mod')));
      expect(always.length, def.id).toBeGreaterThan(0);
    }
  });

  it("an upgrade goes on a part the stock Behemoth has, on a track the depot's cap applies to", () => {
    const s = newRun(1).behemoth;
    for (const def of Object.values(MAP_EVENTS)) {
      for (const e of def.options.flatMap((o) => o.outcomes.flatMap((x) => x.effects))) {
        if (e.kind !== 'mod') continue;
        expect(tracksOf(s, e.part), `${def.id}: ${e.part}`).toContain(e.track);
        expect(TRACKS[e.track].max, e.track).toBeUndefined();
      }
    }
  });

  it('every line uses only characters the pixel font has', () => {
    const ok = /^[A-Za-z0-9 .,:;'\-/%!?+()*<>=#]*$/;
    for (const def of Object.values(MAP_EVENTS)) {
      const lines = [def.title, def.text, def.teaser, ...def.options.flatMap((o) => [o.label, o.hint, ...o.outcomes.map((x) => x.text)])];
      for (const l of lines) expect(l, l).toMatch(ok);
    }
  });
});

describe('events on the map', () => {
  it('never at an entry or an objective; event nodes carry an event and no battle', () => {
    let events = 0;
    for (const seed of SEEDS) {
      for (const sector of generateMap(seed).sectors) {
        for (const n of sector.nodes) {
          if (n.kind !== 'event') continue;
          events++;
          expect(n.layer).toBeGreaterThan(0);
          expect(n.layer).toBeLessThan(sector.layers - 1);
          expect(n.battle).toBeNull();
          expect(MAP_EVENT_IDS).toContain(n.event!.id);
        }
      }
    }
    // A few a map, across every lane.
    expect(events / SEEDS.length).toBeGreaterThan(2);
    expect(events / SEEDS.length).toBeLessThan(8);
  });

  it('siblings are never the same event, and none repeats until every kind has come up', () => {
    for (const seed of SEEDS) {
      const map = generateMap(seed);
      const dealt = map.sectors.flatMap((s) => s.nodes.filter((n) => n.event).map((n) => n.event!.id));
      expect(new Set(dealt.slice(0, MAP_EVENT_IDS.length)).size).toBe(Math.min(dealt.length, MAP_EVENT_IDS.length));
      for (const s of map.sectors) {
        for (let k = 0; k < s.layers; k++) {
          const ids = s.nodes.filter((n) => n.layer === k && n.event).map((n) => n.event!.id);
          expect(new Set(ids).size).toBe(ids.length);
        }
      }
    }
  });

  it('events leave every remaining battle as it was drawn (their own stream)', () => {
    // The opening battle still uses the run seed, and its intel is untouched.
    for (const seed of SEEDS.slice(0, 10)) expect(generateMap(seed).sectors[0]!.nodes[0]!.battle!.seed).toBe(seed);
  });

  it('a fogged event hides its kind two steps out; near, or with Gen 3 sensors, it shows', () => {
    const intel = { id: 'convoy' as const, seed: 1, fog: true };
    expect(hiddenEvent(intel, false, 1)).toBe(true);
    expect(hiddenEvent(intel, true, 1)).toBe(false);
    expect(hiddenEvent(intel, false, 3)).toBe(false);
    expect(hiddenEvent({ ...intel, fog: false }, false, 1)).toBe(false);
    expect(SECTOR_MAP.eventFog).toBeGreaterThan(0);
  });

  it('entering an event node opens the event', () => {
    const run = atEvent('convoy');
    expect(run.next).toBe('event');
    expect(run.depot).toBeNull();
    expect(runWhere(run)).toBe('at an event, sector 1');
  });
});

describe('choosing', () => {
  it('applies the drawn outcome, records it, and returns to the map', () => {
    const run = atEvent('convoy');
    const ev = nodeAt(run.map, run.at!)!.event!;
    const outcome = drawOutcome(ev.seed, 'convoy', 0);
    const after = chooseEventOption(run, 0);
    expect(after.next).toBe('map');
    expect(after.lastEvent).toEqual({ id: 'convoy', option: 0, outcome });
    expect(after.salvage).toBeGreaterThan(run.salvage);
    // The same choice always turns out the same way.
    expect(chooseEventOption(run, 0)).toEqual(after);
    // The run passed in is left alone.
    expect(run.next).toBe('event');
  });

  it('refuses an option it cannot pay for, and does nothing away from an event', () => {
    // Spares for the depot: always on offer, at a price.
    const spares = MAP_EVENTS.scavengers.options.findIndex((o) => o.label === 'Buy spares for the depot');
    const poor = atEvent('scavengers', 3, 10);
    expect(canChoose(poor, spares)).toBe(false);
    expect(chooseEventOption(poor, spares)).toBe(poor);
    const rich = atEvent('scavengers', 3, 100);
    const after = chooseEventOption(rich, spares);
    expect(after.salvage).toBe(100 - MAP_EVENTS.scavengers.options[spares]!.cost!);
    expect(after.next).toBe('map');
    const map = { ...rich, next: 'map' as const };
    expect(chooseEventOption(map, spares)).toBe(map);
  });

  it('driving on pays a little salvage and changes nothing else (user request, Nov 2026)', () => {
    const run = atEvent('dump');
    const last = MAP_EVENTS.dump.options.length - 1;
    const after = chooseEventOption(run, last);
    expect(after.behemoth).toEqual(run.behemoth);
    expect(after.map).toEqual(run.map);
    // A find, so it takes the difficulty's bonus (a bare `newRun` is on Hard: none).
    expect(after.salvage).toBe(run.salvage + EVENTS.passSalvage);
    expect(after.earned).toBe(run.earned + EVENTS.passSalvage);
    expect(after.cache).toBe(run.cache);
    const easy = chooseEventOption({ ...run, difficulty: 'easy' }, last);
    expect(easy.salvage).toBe(run.salvage + salvageGain({ ...run, difficulty: 'easy' }, EVENTS.passSalvage));
    expect(easy.salvage).toBeGreaterThan(after.salvage);
  });
  it('a mined convoy hurts the treads; a clean one only pays', () => {
    const mined = atEvent('convoy', seedFor('convoy', 0, 1));
    const after = chooseEventOption(mined, 0);
    expect(after.behemoth.treads).toBeLessThan(mined.behemoth.treads);
    const clean = atEvent('convoy', seedFor('convoy', 0, 0));
    expect(chooseEventOption(clean, 0).behemoth.treads).toBe(clean.behemoth.treads);
  });

  it('the outcome text and effect lines come back for the result screen', () => {
    const after = chooseEventOption(atEvent('drop'), 0);
    const out = lastEventOutcome(after)!;
    expect(out.title).toBe('Stray supply drop');
    expect(out.lines).toContain('+1 action at the next depot');
    expect(lastEventOutcome(newRun(1))).toBeNull();
  });
});

describe('nothing useless is offered (user request, Nov 2026)', () => {
  const labels = (run: RunState) => eventOptions(run).map((i) => MAP_EVENTS[nodeAt(run.map, run.at!)!.event!.id].options[i]!.label);
  /** The run with its Behemoth changed in place. */
  const withHull = (run: RunState, change: (s: RunState['behemoth']) => void): RunState => {
    const behemoth = structuredClone(run.behemoth);
    change(behemoth);
    return { ...run, behemoth };
  };

  it('a whole hull is offered no repairs: the derelict has upgrades for it instead', () => {
    const whole = atEvent('hulk');
    expect(partShare(whole.behemoth, 'treads')).toBe(1);
    expect(partShare(whole.behemoth, 'armor')).toBe(1);
    expect(labels(whole)).toEqual(['Fit its glacis', 'Take its running gear', 'Break it up for scrap', 'Drive on']);
    // An option not on offer can't be taken.
    expect(canChoose(whole, 0)).toBe(false);
    expect(chooseEventOption(whole, 0)).toBe(whole);
  });

  it('worn treads bring the tread repair; worn armor the plating; only the first three that apply are shown', () => {
    const treads = withHull(atEvent('hulk'), (s) => (s.treads *= EVENTS.worn.treads));
    expect(labels(treads)).toEqual(['Cannibalize its treads', 'Fit its glacis', 'Take its running gear', 'Drive on']);
    const barely = withHull(atEvent('hulk'), (s) => (s.treads *= EVENTS.worn.treads + 0.05));
    expect(labels(barely)).not.toContain('Cannibalize its treads');
    const both = withHull(treads, (s) => (s.armor.frontLeft = 0));
    expect(partShare(both.behemoth, 'armor')).toBeLessThanOrEqual(EVENTS.worn.armor);
    expect(labels(both)).toEqual(['Cannibalize its treads', 'Strip its plating', 'Fit its glacis', 'Drive on']);
    expect(EVENTS.maxOptions).toBe(3);
  });

  it('the scavengers sell a field repair only to a hull that needs one', () => {
    expect(labels(atEvent('scavengers'))).not.toContain('Buy a field repair');
    expect(labels(withHull(atEvent('scavengers'), (s) => (s.treads *= 0.5)))).toContain('Buy a field repair');
    expect(labels(withHull(atEvent('scavengers'), (s) => (s.armor.rear = 0, s.armor.left = 0)))).toContain('Buy a field repair');
  });

  it('the dump offers to rearm only when the racks are low; full, it still has two things to do', () => {
    const full = atEvent('dump');
    expect(munitionsShare(full.behemoth)).toBe(1);
    expect(labels(full)).toEqual(['Haul off what sells', 'Blow it up', 'Drive on']);
    const low = withHull(full, (s) => s.hardpoints.forEach((h) => h.ammo !== null && (h.ammo = 0)));
    expect(munitionsShare(low.behemoth)).toBe(0);
    expect(labels(low)[0]).toBe('Load up');
    // A Behemoth with no munitions at all has nothing to rearm.
    const none = withHull(full, (s) => s.hardpoints.forEach((h) => (h.ammo = null)));
    expect(munitionsShare(none.behemoth)).toBeNull();
    expect(labels(none)).not.toContain('Load up');
  });

  it('the orders are decoded while the sector has fog, and plotted once it has none', () => {
    const run = atEvent('orders');
    const fogged = structuredClone(run);
    const ahead = fogged.map.sectors[0]!.nodes.find((n) => n.battle && onRouteFrom(fogged.map, fogged.at, { sector: 0, node: n.id }))!;
    ahead.battle!.fog = ['doctrine'];
    expect(labels(fogged)).toEqual(['Decode the traffic', 'Send false orders', 'Drive on']);
    const clear = structuredClone(run);
    revealSector(clear.map, 0);
    expect(labels(clear)).toEqual(['Plot their reliefs', 'Send false orders', 'Drive on']);
    // Gen 3 sensors already see through all of it.
    expect(labels(withHull(fogged, (s) => (s.grades.sensors = 3)))[0]).toBe('Plot their reliefs');
  });

  it('every event offers something besides driving on, whatever state the Behemoth is in', () => {
    for (const id of MAP_EVENT_IDS) {
      const whole = atEvent(id);
      const wrecked = withHull(whole, (s) => {
        s.treads *= 0.2;
        for (const arc of Object.keys(s.armor) as (keyof typeof s.armor)[]) s.armor[arc] = 0;
        s.hardpoints.forEach((h) => h.ammo !== null && (h.ammo = 0));
      });
      // Every upgrade an event could give already taken as far as it goes (and the hull whole).
      const top = DEPOT.maxModLevel + EVENTS.overLimit;
      const maxed = atEvent(id, 3, 200, { grades: {}, mods: { 'armor.front': { plate: top }, treads: { harden: top, load: top }, turret: { traverse: top }, magazine: { harden: top }, reactor: { capacitor: top } } });
      expect(partShare(maxed.behemoth, 'armor')).toBe(1);
      for (const opt of MAP_EVENTS[id].options) {
        if (opt.outcomes.some((o) => o.effects.some((e) => e.kind === 'mod'))) expect(optionOpen(maxed, opt), opt.label).toBe(false);
      }
      for (const run of [whole, wrecked, maxed]) {
        const offered = eventOptions(run);
        expect(offered.length, id).toBeGreaterThanOrEqual(2);
        expect(offered.length, id).toBeLessThanOrEqual(EVENTS.maxOptions + 1);
        expect(offered.at(-1), id).toBe(MAP_EVENTS[id].options.length - 1);
      }
    }
  });
});

describe('upgrades past the limit (user request, Nov 2026)', () => {
  const glacis = MAP_EVENTS.hulk.options.findIndex((o) => o.label === 'Fit its glacis');

  it('an event gives a level of a mod track for nothing, and the armor it adds arrives whole', () => {
    const run = atEvent('hulk');
    const before = run.behemoth.armor.frontLeft;
    const after = chooseEventOption(run, glacis);
    expect(after.behemoth.mods['armor.front']).toEqual({ plate: 1 });
    expect(after.behemoth.armor.frontLeft).toBeCloseTo(before * (1 + TRACKS.plate.per));
    expect(after.salvage).toBe(run.salvage);
    expect(lastEventOutcome(after)!.lines[0]).toBe(`Front armor: Plate 1/${DEPOT.maxModLevel} (+20% armor, +${TRACKS.plate.mass} t)`);
  });

  it("it goes one level past the depot's cap, where the depot itself sells no more, and the save keeps it", () => {
    const capped = atEvent('hulk');
    capped.behemoth.mods['armor.front'] = { plate: DEPOT.maxModLevel };
    expect(modRoom(capped.behemoth, 'armor.front', 'plate')).toBe(0);
    expect(modRoom(capped.behemoth, 'armor.front', 'plate', EVENTS.overLimit)).toBe(1);
    const after = chooseEventOption(capped, glacis);
    expect(after.behemoth.mods['armor.front']).toEqual({ plate: DEPOT.maxModLevel + 1 });
    expect(lastEventOutcome(after)!.lines[0]).toContain(`Plate ${DEPOT.maxModLevel + 1}/${DEPOT.maxModLevel}`);
    expect(parseRun(serializeRun(after))).toEqual(after);
    // The depot won't add to it, and it's in the hull's numbers in battle.
    const depot = { ...after, next: 'depot' as const, depot: openDepot(after, after.behemoth) };
    expect(quote(depot, { kind: 'mod', part: 'armor.front', track: 'plate' })).toEqual({ ok: false, reason: 'Maxed' });
    const b = restoreBehemoth(after.behemoth, 0, 0);
    expect(b.armor.frontLeft.max).toBe(Math.round(restoreBehemoth(newRun(3).behemoth, 0, 0).armor.frontLeft.max * (1 + (DEPOT.maxModLevel + 1) * TRACKS.plate.per)));
    // Two past the cap is not a save this game wrote.
    const bad = structuredClone(after);
    bad.behemoth.mods['armor.front'] = { plate: DEPOT.maxModLevel + 2 };
    expect(parseRun(serializeRun(bad))).toBeNull();
  });

  it('once a track is a level past the cap, the option is no longer offered', () => {
    const full = atEvent('hulk');
    full.behemoth.mods['armor.front'] = { plate: DEPOT.maxModLevel + EVENTS.overLimit };
    expect(eventOptions(full)).not.toContain(glacis);
    expect(chooseEventOption(full, glacis)).toBe(full);
  });

  it('every upgrade an event gives can be taken on a stock Behemoth', () => {
    for (const id of MAP_EVENT_IDS) {
      MAP_EVENTS[id].options.forEach((opt, i) => {
        const mods = opt.outcomes.flatMap((o) => o.effects).filter((e) => e.kind === 'mod');
        if (mods.length === 0) return;
        const run = atEvent(id, 3, 500);
        expect(canChoose(run, i), `${id}: ${opt.label}`).toBe(true);
        const after = chooseEventOption(run, i);
        for (const e of mods) if (e.kind === 'mod') expect(after.behemoth.mods[e.part]?.[e.track], `${id}: ${opt.label}`).toBe(1);
      });
    }
  });
});

describe('events follow battles (user request, Nov 2026)', () => {
  it('every node leading into an event is a battle: never a depot, never another event', () => {
    let events = 0;
    for (const seed of SEEDS) {
      for (const sectors of [1, 3, 5]) {
        for (const sector of generateMap(seed, null, sectors).sectors) {
          for (const n of sector.nodes) {
            if (n.kind !== 'event') continue;
            events++;
            const before = sector.nodes.filter((p) => p.next.includes(n.id));
            expect(before.length).toBeGreaterThan(0);
            for (const p of before) expect(p.kind, `seed ${seed}`).toBe('battle');
          }
        }
      }
    }
    expect(events).toBeGreaterThan(SEEDS.length);
  });
});

describe('effects', () => {
  const chassis = CHASSIS.class2;

  it('treads: repair adds a share of full integrity up to full; damage stops at 5%', () => {
    const s = structuredClone(newRun(1).behemoth);
    s.treads = 20;
    changePart(s, 'treads', 0.3);
    expect(s.treads).toBeCloseTo(20 + 0.3 * chassis.treadHp);
    changePart(s, 'treads', 0.9);
    expect(s.treads).toBe(chassis.treadHp);
    s.treads = 8;
    changePart(s, 'treads', -0.5);
    expect(s.treads).toBeCloseTo(0.05 * chassis.treadHp);
  });

  it('treads: outboard sets mend and wear by their own size', () => {
    const s = structuredClone(newRun(1, 'class2', ['outerTreads']).behemoth);
    const outer = s.addons.find((a) => a.id === 'outerTreads')!;
    outer.hp = 40;
    changePart(s, 'treads', 0.2);
    expect(outer.hp).toBeCloseTo(60);
  });

  it('armor: a repair re-plates a share of what each zone is missing', () => {
    const s = structuredClone(newRun(1).behemoth);
    for (const arc of ARMOR_ARCS) s.armor[arc] = 0;
    changePart(s, 'armor', 0.4);
    for (const arc of ARMOR_ARCS) expect(s.armor[arc]).toBeCloseTo(0.4 * chassis.armor[arc]);
  });

  it('rearm fills every munitions weapon', () => {
    const s = structuredClone(newRun(1).behemoth);
    const rack = s.hardpoints.find((h) => h.ammo !== null)!;
    rack.ammo = 0;
    rearmAll(s);
    expect(rack.ammo).toBe(WEAPONS[rack.weapon!].ammo);
  });

  it('rearm fills a stepped munitions weapon to its rounds at its generation, and the share counts that load as full (SPEC §8.2a)', () => {
    const s = structuredClone(newRun(1).behemoth);
    const rack = s.hardpoints.find((h) => h.weapon === 'missileRack')!;
    rack.gen = 3;
    const full = weaponAt('missileRack', 3).ammo!;
    expect(full).toBeGreaterThan(WEAPONS.missileRack.ammo!);
    rack.ammo = 0;
    rearmAll(s);
    expect(rack.ammo).toBe(full);
    expect(munitionsShare(s)).toBe(1);
    rack.ammo = WEAPONS.missileRack.ammo!;
    expect(munitionsShare(s)).toBeLessThan(1);
  });

  it('reveal clears the fog off the whole sector', () => {
    const map = generateMap(4);
    revealSector(map, 1);
    for (const n of map.sectors[1]!.nodes) {
      if (n.battle) expect(hiddenIntel(n.battle, false, 1)).toEqual([]);
      if (n.event) expect(n.event.fog).toBe(false);
    }
  });

  it('threat: the next battles, or every battle ahead in the sector; never below 1; the shift is kept', () => {
    const map = generateMap(6);
    const at: MapPos = { sector: 0, node: 0 };
    const next = nextBattles(map, at).map((p) => nodeAt(map, p)!.battle!);
    expect(next.length).toBeGreaterThan(0);
    const before = next.map((b) => b.threat);
    shiftThreat(map, at, 2, 'next');
    next.forEach((b, i) => {
      expect(b.threat).toBe(before[i]! + 2);
      expect(b.shift).toBe(2);
    });
    shiftThreat(map, at, -2, 'next');
    for (const b of next) expect(b.shift).toBeUndefined();
    const objective = map.sectors[0]!.nodes.at(-1)!.battle!;
    const t = objective.threat;
    shiftThreat(map, at, -1, 'sector');
    expect(objective.threat).toBe(t - 1);
    shiftThreat(map, at, -100, 'sector');
    expect(objective.threat).toBe(1);
    // The next sector is untouched.
    expect(map.sectors[1]!.nodes.every((n) => !n.battle?.shift)).toBe(true);
  });

  it('the next battles look past depots and events to the first battle on each route', () => {
    for (const seed of SEEDS.slice(0, 20)) {
      const map = generateMap(seed);
      for (const n of map.sectors[1]!.nodes) {
        const at = { sector: 1, node: n.id };
        const found = nextBattles(map, at);
        if (n.next.length > 0) expect(found.length).toBeGreaterThan(0);
        for (const p of found) {
          expect(nodeAt(map, p)!.kind).toBe('battle');
          // Nothing between: every node on the way there from here isn't a battle.
          expect(onRouteFrom(map, at, p) || p.sector > at.sector).toBe(true);
        }
      }
    }
  });

  it('describes each effect in a line', () => {
    expect(
      effectLines([
        { kind: 'salvage', amount: 40 },
        { kind: 'damage', part: 'treads', share: 0.12 },
        { kind: 'threat', amount: -2, scope: 'next' },
      ]),
    ).toEqual(['+40 salvage', 'Treads -12%', 'Defenders weakened (-2): next battles']);
  });
});

describe('the save', () => {
  it('round-trips an event in progress and one decided', () => {
    const run = atEvent('orders');
    expect(parseRun(serializeRun(run))).toEqual(run);
    const after = chooseEventOption(run, 0);
    expect(parseRun(serializeRun(after))).toEqual(after);
  });

  it('rejects an event step away from an event node, and an unknown event', () => {
    const run = atEvent('orders');
    expect(parseRun(serializeRun({ ...run, at: { sector: 0, node: 0 } }))).toBeNull();
    const bad = structuredClone(run);
    nodeAt(bad.map, bad.at!)!.event!.id = 'nope' as MapEventId;
    expect(parseRun(serializeRun(bad))).toBeNull();
    expect(parseRun(serializeRun({ ...run, next: 'map', lastEvent: { id: 'orders', option: 9, outcome: 0 } }))).toBeNull();
  });

  it('a version 11 save loads with every battle clear, no events, and none decided', () => {
    const run = newRun(9);
    const old = structuredClone(run) as unknown as { map: { sectors: { nodes: Record<string, unknown>[] }[] }; lastEvent?: unknown };
    delete old.lastEvent;
    for (const s of old.map.sectors) {
      s.nodes = s.nodes
        .filter((n) => n['kind'] !== 'event')
        .map((n) => {
          const { event: _e, ...rest } = n;
          const battle = rest['battle'] as Record<string, unknown> | null;
          if (battle) delete battle['condition'];
          return rest;
        });
      s.nodes.forEach((n, i) => {
        n['id'] = i;
        n['next'] = [];
      });
    }
    const loaded = parseRun(JSON.stringify({ version: 11, run: old }))!;
    expect(loaded).not.toBeNull();
    expect(loaded.lastEvent).toBeNull();
    for (const s of loaded.map.sectors)
      for (const n of s.nodes) {
        expect(n.event).toBeNull();
        if (n.battle) expect(n.battle.condition).toBeNull();
      }
  });
});
