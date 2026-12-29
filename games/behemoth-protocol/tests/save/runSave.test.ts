import { describe, expect, it } from 'vitest';
import { clearRun, loadRun, parseRun, readBehemoth, RUN_SAVE_KEY, RUN_SAVE_VERSION, saveRun, serializeRun, type StorageLike } from '../../src/save/runSave';
import { enterMapNode, newRun, restoreBehemoth } from '../../src/sim/run';
import { generateMap, setRivers } from '../../src/sim/sectorMap';
import { CHASSIS } from '../../src/content/chassis';
import { DEPOT } from '../../src/content/tuning';
import { ARMOR_KINDS } from '../../src/content/upgrades';
import { applyAction, openDepot, quote } from '../../src/sim/depot';
import { weaponAt } from '../../src/content/weaponGens';
import { WEAPONS } from '../../src/content/weapons';
import { practiceTrial } from '../../src/sim/practice';

function memory(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

describe('run save', () => {
  it('round-trips a run', () => {
    const run = { ...newRun(7), battle: 2, salvage: 140, next: 'depot' as const };
    run.behemoth.treads = 33;
    const store = memory();
    expect(saveRun(run, store)).toBe(true);
    expect(loadRun(store)).toEqual(run);
  });

  it('round-trips a run partway up the map', () => {
    let run = enterMapNode(newRun(12), { sector: 0, node: 0 });
    run = { ...run, next: 'map', cache: 1, battle: 1 };
    run = enterMapNode(run, { sector: 0, node: run.map.sectors[0]!.nodes[0]!.next[0]! });
    expect(parseRun(serializeRun(run))).toEqual(run);
  });

  it('migrates a version 8 save onto a fresh map from its seed, keeping the Behemoth', () => {
    const { map: _m, at: _a, path: _p, cache: _c, ...old } = { ...newRun(21), battle: 3, salvage: 90, next: 'battle' as const };
    old.behemoth.treads = 40;
    const loaded = parseRun(JSON.stringify({ version: 8, run: old }))!;
    expect(loaded).toMatchObject({ next: 'map', at: null, path: [], cache: 0, battle: 3, salvage: 90, depot: null });
    expect(loaded.map).toEqual(generateMap(21, loaded.directive));
    expect(loaded.behemoth.treads).toBe(40);
    const atDepot = parseRun(JSON.stringify({ version: 8, run: { ...old, next: 'depot', depot: { actions: 2, stock: [], addons: [], modules: [], grades: [] } } }))!;
    expect(atDepot.next).toBe('depot');
    expect(atDepot.depot).toMatchObject({ actions: 2, total: 3 });
  });

  it('a run saved before river battles were on the map loads with none; one with them round-trips; a river not true is refused', () => {
    const rivers = (run: { map: { sectors: { nodes: { battle: { river?: true } | null }[] }[] } }) => run.map.sectors.flatMap((s) => s.nodes).filter((n) => n.battle?.river).length;
    const run = newRun(21);
    setRivers(run.map, 'all');
    expect(rivers(run)).toBeGreaterThan(0);
    expect(parseRun(serializeRun(run))).toEqual(run);
    // The same save as written before this build: no `river` key on any node, at the same version.
    const old = parseRun(serializeRun(run).replaceAll('"river":true,', '').replaceAll(',"river":true', ''))!;
    expect(old).not.toBeNull();
    expect(rivers(old)).toBe(0);
    for (const bad of [false, 'yes', 1, null]) {
      const file = JSON.parse(serializeRun(run));
      file.run.map.sectors.flatMap((s: { nodes: unknown[] }) => s.nodes).find((n: { battle: { river?: unknown } | null }) => n.battle?.river).battle.river = bad;
      expect(parseRun(JSON.stringify(file))).toBeNull();
    }
  });

  it("a run saved before the armor's count by kind loads with none; one with it round-trips; a bad count is refused", () => {
    const report = { battle: 1, kills: 4, salvage: 30, bonus: 20, time: 61 };
    const before = { ...newRun(9), battle: 1, lastBattle: report };
    // A save as written before this build: no `armorTaken` on the report, at the same version.
    expect(RUN_SAVE_VERSION).toBe(18);
    expect(parseRun(serializeRun(before))!.lastBattle).not.toHaveProperty('armorTaken');
    const run = { ...before, lastBattle: { ...report, armorTaken: { kinetic: 88.25, blast: 31, heat: 0, none: 11.5 } } };
    expect(parseRun(serializeRun(run))).toEqual(run);
    for (const bad of [{ kinetic: -1, blast: 0, heat: 0, none: 0 }, { kinetic: 1, blast: 0, heat: 0 }, { kinetic: 1, blast: '2', heat: 0, none: 0 }, 5, null]) {
      const file = JSON.parse(serializeRun(run));
      file.run.lastBattle.armorTaken = bad;
      expect(parseRun(JSON.stringify(file)), JSON.stringify(bad)).toBeNull();
    }
  });

  it('migrates a version 9 save: the callsign its seed draws', () => {
    const { callsign: _c, ...old } = newRun(33);
    const loaded = parseRun(JSON.stringify({ version: 9, run: old }))!;
    expect(loaded.callsign).toBe(newRun(33).callsign);
  });

  it('rejects a broken map or a battle with no node', () => {
    const bad = (edit: (run: Record<string, any>) => void) => {
      const file = JSON.parse(serializeRun(enterMapNode(newRun(3), { sector: 0, node: 0 })));
      edit(file.run);
      return parseRun(JSON.stringify(file));
    };
    expect(bad(() => {})).not.toBeNull();
    expect(bad((r) => (r.map.sectors[0].biome = 'moon'))).toBeNull();
    expect(bad((r) => (r.map.sectors[0].nodes[0].next = [99]))).toBeNull();
    expect(bad((r) => (r.map.sectors[0].nodes[0].battle.doctrine = 'zerg'))).toBeNull();
    expect(bad((r) => (r.at = { sector: 9, node: 0 }))).toBeNull();
    expect(bad((r) => (r.at = null))).toBeNull();
    expect(bad((r) => (r.next = 'lunch'))).toBeNull();
  });

  it('round-trips a run with the Dec 7 parts: the ECM suite, both combat drone bays, and the BFR cradle', () => {
    const run = { ...newRun(9, 'class2', ['ecmSuite', 'superTrailer'], {}, ['sentinelBay', 'hunterBay', 'bfrCradle', 'droneBay']), next: 'depot' as const };
    const bays = run.behemoth.trailer!.bays;
    bays[0]!.loads = 1;
    bays[1]!.loads = 0;
    bays[1]!.magazines = 3;
    run.behemoth.hardpoints.find((h) => h.slot === 'bay2')!.ammo = 0;
    run.behemoth.addons.find((a) => a.id === 'ecmSuite')!.hp = 12;
    const loaded = parseRun(serializeRun(run))!;
    expect(loaded).toEqual(run);
    // And the battle gets them as saved.
    const b = restoreBehemoth(loaded.behemoth, 0, 0);
    expect(b.trailer!.bays.map((bay) => bay && [bay.loads, bay.magazines])).toEqual([[1, 0], [0, 3], [0, 0], [2, 0]]);
    expect(b.hardpoints.find((h) => h.slot.id === 'bay2')!.ammo).toBe(0);
    expect(b.addons.find((a) => a.def.id === 'ecmSuite')!.integrity!.hp).toBe(12);
  });

  it('loads a version 16 save from 0.13.x, made before the Dec 7 parts (no new field in it)', () => {
    // A worn hull towing a drone bay and a bunker, at a depot: as 0.13.1 wrote it.
    const run = { ...newRun(16, 'class2', ['trailer', 'blowoutPanels'], {}, ['droneBay', 'ammoBunker']), battle: 2, salvage: 210, next: 'depot' as const };
    run.behemoth.trailer!.bays[0]!.loads = 1;
    run.behemoth.treads = 50;
    run.depot = { actions: 5, total: 5, stock: [{ weapon: 'autocannon', sold: false }], addons: [{ addon: 'ramPlow', sold: false }], modules: [{ module: 'missilePod', sold: false }], grades: [] };
    const text = JSON.stringify({ version: 16, run });
    for (const word of ['magazines', 'ecmSuite', 'sentinelBay', 'hunterBay', 'bfrCradle', '"bfr"']) expect(text).not.toContain(word);
    expect(parseRun(text)).toEqual(run);
  });

  it("loads a version 17 Dreadnought from 0.14.1 with both turrets on LMB, though a new one's aft turret comes on Auto", () => {
    // As 0.14.1 wrote it: every binding at its default, so null.
    const run = { ...newRun(17, 'dreadnought'), battle: 1, next: 'map' as const };
    for (const h of run.behemoth.hardpoints) h.binding = null;
    const loaded = parseRun(JSON.stringify({ version: 17, run }))!;
    expect(loaded).toEqual(run);
    const b = restoreBehemoth(loaded.behemoth, 0, 0);
    const binding = (id: string) => b.hardpoints.find((h) => h.slot.id === id)!.binding;
    expect([binding('turret'), binding('aftTurret')]).toEqual(['lmb', 'lmb']);
    // A run started now carries the aft turret's Auto through its own save.
    const fresh = newRun(17, 'dreadnought');
    expect(restoreBehemoth(parseRun(serializeRun(fresh))!.behemoth, 0, 0).hardpoints.find((h) => h.slot.id === 'aftTurret')!.binding).toBe('auto');
  });

  it('a hunter bay saved without its magazine count comes back with a full store', () => {
    const run = newRun(9, 'class2', ['trailer'], {}, ['hunterBay', null]);
    delete run.behemoth.trailer!.bays[0]!.magazines;
    const loaded = parseRun(serializeRun(run))!;
    expect(restoreBehemoth(loaded.behemoth, 0, 0).trailer!.bays[0]!.magazines).toBe(40);
  });

  it('loads a Skimmer run saved with the ballistic missile launcher in its turret (its start until Dec 26, 2026) with the launcher, at version 18', () => {
    // As the game wrote a stock Skimmer's run before the siege howitzer: the launcher, a few missiles fired.
    const old = { ...newRun(5, 'skimmer', [], { turret: 'ballisticMissile' }), battle: 2, next: 'map' as const };
    old.behemoth.hardpoints.find((h) => h.slot === 'turret')!.ammo = 3;
    const text = serializeRun(old);
    expect(JSON.parse(text).version).toBe(18);
    const loaded = parseRun(text)!;
    expect(loaded).toEqual(old);
    const turret = restoreBehemoth(loaded.behemoth, 0, 0).hardpoints.find((h) => h.slot.id === 'turret')!;
    expect(turret.weapon!.id).toBe('ballisticMissile');
    expect(turret.ammo).toBe(3);
    // A new one starts with the siege howitzer.
    expect(newRun(5, 'skimmer').behemoth.hardpoints.find((h) => h.slot === 'turret')!.weapon).toBe('siegeHowitzer');
  });

  describe('a Skimmer run saved before its skirts were 37.5 a section (Dec 26, 2026)', () => {
    /** As the game wrote it with 25 a section (`whole` with its mods), with no `skirts`: one whole, one at 20, one at 0.5, one lost. */
    const before = (mods = {}, whole = 25) => {
      const run = { ...newRun(5, 'skimmer'), battle: 2, next: 'map' as const };
      run.behemoth.treads = whole;
      run.behemoth.drive = [20, 0.5, 0];
      run.behemoth.mods = mods;
      return JSON.stringify({ version: 18, run });
    };
    const sections = (text: string) => {
      const b = restoreBehemoth(parseRun(text)!.behemoth, 0, 0);
      return [b.treads, ...b.drive].map((i) => [i.hp, i.max]);
    };

    it('writes the figure a section has now beside the run, at version 18', () => {
      const file = JSON.parse(serializeRun(newRun(5, 'skimmer')));
      expect(file.version).toBe(18);
      expect(file.skirts).toBe(37.5);
    });

    it('loads each section at the share of its whole it had: 25 as 37.5, 20 as 30, 0.5 as 0.75, a lost one lost', () => {
      expect(sections(before())).toEqual([[37.5, 37.5], [30, 37.5], [0.75, 37.5], [0, 37.5]]);
    });

    it('carries Harden on the skirts through at the same share (35 a section with Harden 2 then, 53 now)', () => {
      expect(sections(before({ treads: { harden: 2 } }, 35))).toEqual([[53, 53], [(20 * 53) / 35, 53], [(0.5 * 53) / 35, 53], [0, 53]]);
    });

    it('scales once: loaded and saved again, by either way of writing, it loads as it was loaded', () => {
      const loaded = parseRun(before())!;
      expect(parseRun(serializeRun(loaded))).toEqual(loaded);
      const store = memory();
      expect(saveRun(loaded, store)).toBe(true);
      expect(JSON.parse(store.data.get(RUN_SAVE_KEY)!).skirts).toBe(37.5);
      expect(loadRun(store)).toEqual(loaded);
    });

    it('loads a save that has the figure as written, and any other hull as written', () => {
      const now = { ...newRun(5, 'skimmer'), battle: 2, next: 'map' as const };
      now.behemoth.drive = [20, 0.5, 0];
      expect(parseRun(serializeRun(now))).toEqual(now);
      const strider = { ...newRun(5, 'strider'), battle: 2, next: 'map' as const };
      strider.behemoth.drive = [20, 0.5, 0];
      expect(parseRun(JSON.stringify({ version: 18, run: strider }))).toEqual(strider);
    });
  });

  it('migrates a version 17 save: a Strider and a Skimmer gain the cupola, empty, where the hull has it', () => {
    for (const hull of ['strider', 'skimmer'] as const) {
      const now = { ...newRun(5, hull), battle: 1, next: 'map' as const };
      // As 0.15.0 wrote it: no cupola, a heavy cannon in the turret, and a worn flank gun.
      const old = structuredClone(now);
      old.behemoth.hardpoints = old.behemoth.hardpoints.filter((h) => h.slot !== 'cupola');
      old.behemoth.hardpoints.find((h) => h.slot === 'turret')!.weapon = 'heavyCannon';
      old.behemoth.hardpoints.find((h) => h.slot === 'flankL')!.hp = 12;
      const loaded = parseRun(JSON.stringify({ version: 17, run: old }))!;
      expect(loaded.behemoth.hardpoints.map((h) => h.slot)).toEqual(now.behemoth.hardpoints.map((h) => h.slot));
      const cupola = CHASSIS[hull].hardpoints.find((s) => s.id === 'cupola')!;
      expect(loaded.behemoth.hardpoints.find((h) => h.slot === 'cupola')).toEqual({ slot: 'cupola', weapon: null, hp: cupola.hp, ammo: null, binding: null, shell: null });
      // What it had, it keeps.
      expect(loaded.behemoth.hardpoints.find((h) => h.slot === 'turret')!.weapon).toBe('heavyCannon');
      expect(loaded.behemoth.hardpoints.find((h) => h.slot === 'flankL')!.hp).toBe(12);
      const b = restoreBehemoth(loaded.behemoth, 0, 0);
      expect(b.hardpoints.find((h) => h.slot.id === 'cupola')!.weapon).toBeNull();
    }
  });

  it("migrates a version 17 save: a hunter bay's store keeps its share of four times the size, on a trailer and in a deck bay", () => {
    const towed = { ...newRun(9, 'class2', ['trailer'], {}, ['hunterBay', null]), battle: 1, next: 'map' as const };
    towed.behemoth.trailer!.bays[0]!.magazines = 3;
    expect(parseRun(JSON.stringify({ version: 17, run: towed }))!.behemoth.trailer!.bays[0]!.magazines).toBe(12);
    const decked = { ...newRun(9, 'carrier', [], {}, [], undefined, undefined, undefined, undefined, ['hunterBay']), battle: 1, next: 'map' as const };
    decked.behemoth.deck![0]!.magazines = 10;
    expect(parseRun(JSON.stringify({ version: 17, run: decked }))!.behemoth.deck![0]!.magazines).toBe(40);
    // A save written now is read as it is.
    expect(parseRun(serializeRun(towed))!.behemoth.trailer!.bays[0]!.magazines).toBe(3);
  });

  it('migrates a version 17 save: a Lance keeps the pulse lasers on its shoulders, which are M mounts now', () => {
    const run = { ...newRun(5, 'lance'), battle: 1, next: 'map' as const };
    for (const id of ['shoulderL', 'shoulderR']) run.behemoth.hardpoints.find((h) => h.slot === id)!.weapon = 'pulseLaser';
    const loaded = parseRun(JSON.stringify({ version: 17, run }))!;
    expect(loaded).toEqual(run);
    const b = restoreBehemoth(loaded.behemoth, 0, 0);
    expect(b.hardpoints.find((h) => h.slot.id === 'shoulderL')!.weapon?.id).toBe('pulseLaser');
  });

  it('round-trips a run in a depot after buying two actions: its actions, salvage, and next price', () => {
    const start = { ...newRun(4), battle: 1, salvage: 500, next: 'depot' as const };
    const spent = { ...start, depot: { ...openDepot(start), actions: 0 } };
    const run = applyAction(applyAction(spent, { kind: 'buyAction' }), { kind: 'buyAction' });
    const store = memory();
    expect(saveRun(run, store)).toBe(true);
    const loaded = loadRun(store)!;
    expect(loaded).toEqual(run);
    expect(loaded.depot!.actions).toBe(2);
    expect(loaded.salvage).toBe(500 - 60 - 90);
    expect(quote(loaded, { kind: 'buyAction' })).toMatchObject({ ok: true, salvage: 120 });
    // A negative count is a broken save.
    expect(parseRun(JSON.stringify({ version: 18, run: { ...run, depot: { ...run.depot, bought: -1 } } }))).toBeNull();
  });

  it('loads a version 18 depot save written before actions could be bought, with none bought', () => {
    const start = { ...newRun(4), battle: 1, salvage: 300, next: 'depot' as const };
    const run = { ...start, depot: openDepot(start) };
    const text = JSON.stringify({ version: 18, run });
    expect(text).not.toContain('bought');
    const loaded = parseRun(text)!;
    expect(loaded).toEqual(run);
    expect(quote(loaded, { kind: 'buyAction' })).toMatchObject({ ok: true, salvage: DEPOT.actionPrice });
    expect(DEPOT.actionPrice).toBe(60);
    // And one away from a depot.
    expect(parseRun(JSON.stringify({ version: 18, run: { ...start, next: 'map' } }))).toEqual({ ...start, next: 'map' });
  });

  it('clearing removes it', () => {
    const store = memory();
    saveRun(newRun(1), store);
    clearRun(store);
    expect(loadRun(store)).toBeNull();
  });

  it('migrates a version 15 save: the last event decided is forgotten (its options were renumbered)', () => {
    const run = { ...newRun(4), lastEvent: { id: 'dump' as const, option: 1, outcome: 0 } };
    const loaded = parseRun(JSON.stringify({ version: 15, run }))!;
    expect(loaded.lastEvent).toBeNull();
    expect(loaded.map).toEqual(run.map);
    // This version's own saves keep theirs.
    expect(parseRun(serializeRun(run))!.lastEvent).toEqual(run.lastEvent);
  });

  it('rejects other versions, garbage, and malformed runs', () => {
    expect(parseRun('not json')).toBeNull();
    expect(parseRun(JSON.stringify({ version: 999, run: newRun(1) }))).toBeNull();
    const bad = JSON.parse(serializeRun(newRun(1)));
    bad.run.behemoth.hardpoints[0].weapon = 'noSuchGun';
    expect(parseRun(JSON.stringify(bad))).toBeNull();
    const noArmor = JSON.parse(serializeRun(newRun(1)));
    delete noArmor.run.behemoth.armor.rear;
    expect(parseRun(JSON.stringify(noArmor))).toBeNull();
  });

  it('migrates a version 4 save: the single front zone splits into two halves, same share each', () => {
    const run = newRun(1);
    const { frontLeft: _l, frontRight: _r, ...rest } = run.behemoth.armor;
    const v4 = { version: 4, run: { ...run, behemoth: { ...run.behemoth, armor: { ...rest, front: 90 } } } };
    const loaded = parseRun(JSON.stringify(v4));
    const half = CHASSIS.class2.armor.frontLeft * 0.75;
    expect(loaded?.behemoth.armor).toEqual({ ...rest, frontLeft: half, frontRight: half });
  });

  it('migrates a version 4 armored prow to the ram plow, fitted or for sale', () => {
    const run = newRun(1);
    const { frontLeft: _l, frontRight: _r, ...rest } = run.behemoth.armor;
    const behemoth = { ...run.behemoth, armor: { ...rest, front: 120 }, addons: [{ id: 'armoredProw', hp: 30 }] };
    const depot = { actions: 3, stock: [], addons: [{ addon: 'armoredProw', sold: false }], modules: [] };
    const loaded = parseRun(JSON.stringify({ version: 4, run: { ...run, next: 'depot', behemoth, depot } }));
    expect(loaded?.behemoth.addons).toEqual([{ id: 'ramPlow', hp: 30 }]);
    expect(loaded?.depot?.addons).toEqual([{ addon: 'ramPlow', sold: false }]);
  });

  it('migrates a version 5 save: every gun on its default shell', () => {
    const run = newRun(1);
    const hardpoints = run.behemoth.hardpoints.map(({ shell: _s, ...h }) => h);
    const loaded = parseRun(JSON.stringify({ version: 5, run: { ...run, behemoth: { ...run.behemoth, hardpoints } } }));
    expect(loaded?.behemoth.hardpoints.every((h) => h.shell === null)).toBe(true);
  });

  it('keeps a chosen shell and rejects an unknown one', () => {
    const run = newRun(1);
    run.behemoth.hardpoints.find((h) => h.slot === 'turret')!.shell = 'ap';
    expect(parseRun(serializeRun(run))?.behemoth.hardpoints.find((h) => h.slot === 'turret')?.shell).toBe('ap');
    const bad = JSON.parse(serializeRun(run));
    bad.run.behemoth.hardpoints[0].shell = 'nuke';
    expect(parseRun(JSON.stringify(bad))).toBeNull();
  });

  it('survives storage that throws or is missing', () => {
    const broken: StorageLike = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    };
    expect(saveRun(newRun(1), broken)).toBe(false);
    expect(loadRun(broken)).toBeNull();
    expect(() => clearRun(broken)).not.toThrow();
    expect(saveRun(newRun(1), null)).toBe(false);
    expect(loadRun(null)).toBeNull();
  });

  it('uses a namespaced key', () => {
    const store = memory();
    saveRun(newRun(1), store);
    expect([...store.data.keys()]).toEqual([RUN_SAVE_KEY]);
  });
});

describe("the armor's grade in the run save (Dec 27, 2026)", () => {
  /** A run at a depot, its depot's armor offer taken out: a v18 file as the game wrote it before the armor's grade. */
  const before = () => {
    const run = { ...newRun(4), battle: 1, salvage: 300, next: 'depot' as const };
    const { armorOffer: _, ...depot } = openDepot({ seed: run.seed, battle: 1 }, run.behemoth);
    return { ...run, depot };
  };

  it('a v18 file from before it loads with Gen 1 armor and no armor for sale, and the version stays 18', () => {
    const text = JSON.stringify({ version: 18, run: before(), skirts: 37.5 });
    expect(text).not.toContain('armorFit');
    expect(text).not.toContain('armorOffer');
    const loaded = parseRun(text)!;
    expect(loaded).not.toBeNull();
    expect(loaded.behemoth.armorFit).toBeUndefined();
    expect(loaded.depot!.armorOffer).toBeUndefined();
    expect(restoreBehemoth(loaded.behemoth, 0, 0).armor.rear.max).toBe(CHASSIS.class2.armor.rear);
    expect(RUN_SAVE_VERSION).toBe(18);
    expect(JSON.parse(serializeRun(loaded)).version).toBe(18);
  });

  it('an older version, through the migrations, loads with Gen 1 armor', () => {
    const { map: _m, at: _a, path: _p, cache: _c, ...old } = { ...newRun(21), battle: 3, salvage: 90, next: 'depot' as const };
    const loaded = parseRun(JSON.stringify({ version: 8, run: { ...old, depot: { actions: 2, stock: [], addons: [], modules: [], grades: [] } } }))!;
    expect(loaded.behemoth.armorFit).toBeUndefined();
    expect(loaded.depot!.armorOffer).toBeUndefined();
    expect(restoreBehemoth(loaded.behemoth, 0, 0).armor.frontLeft.max).toBe(CHASSIS.class2.armor.frontLeft);
  });

  it('round-trips the grade and an armor offer, sold or not', () => {
    for (const sold of [false, true]) {
      const run = before();
      run.behemoth.armorFit = { gen: 2 };
      const withOffer = { ...run, depot: { ...run.depot, armorOffer: { gen: 3 as const, sold } } };
      const loaded = parseRun(serializeRun(withOffer))!;
      expect(loaded).toEqual(withOffer);
      expect(restoreBehemoth(loaded.behemoth, 0, 0).armor.rear.max).toBe(Math.round(CHASSIS.class2.armor.rear * 1.25));
    }
  });

  it('refuses a bad grade or a bad offer', () => {
    for (const gen of [1, 4, '2', null]) {
      const bad = JSON.parse(serializeRun(before()));
      bad.run.behemoth.armorFit = { gen };
      expect(parseRun(JSON.stringify(bad))).toBeNull();
      const offer = JSON.parse(serializeRun(before()));
      offer.run.depot.armorOffer = { gen, sold: false };
      expect(parseRun(JSON.stringify(offer))).toBeNull();
    }
    const unsold = JSON.parse(serializeRun(before()));
    unsold.run.depot.armorOffer = { gen: 2 };
    expect(parseRun(JSON.stringify(unsold))).toBeNull();
  });

  it("a survivor's fit carries the grade, and a bad one is refused", () => {
    const b = { ...newRun(6).behemoth, armorFit: { gen: 3 as const } };
    expect(readBehemoth(RUN_SAVE_VERSION, JSON.parse(JSON.stringify(b)))).toEqual(b);
    expect(readBehemoth(RUN_SAVE_VERSION, { ...b, armorFit: { gen: 5 } })).toBeNull();
  });
});

describe("the armor's kind in the run save (Dec 27, 2026)", () => {
  /** A run at a depot with no armor offer: a v18 file as the released game (0.36.0) and section 1 wrote it, with no kind anywhere. */
  const before = () => {
    const run = { ...newRun(4), battle: 1, salvage: 300, next: 'depot' as const };
    const { armorOffer: _, ...depot } = openDepot({ seed: run.seed, battle: 1 }, run.behemoth);
    return { ...run, depot };
  };

  it('round-trips each kind on the hull at Gen 1 and Gen 2, and on a depot\'s offer', () => {
    for (const kind of ARMOR_KINDS) {
      for (const gen of [1, 2] as const) {
        const run = before();
        run.behemoth.armorFit = { gen, kind };
        const offered = { ...run, depot: { ...run.depot, armorOffer: { gen: (3 - gen) as 1 | 2, kind, sold: false } } };
        const loaded = parseRun(serializeRun(offered))!;
        expect(loaded).toEqual(offered);
        expect(restoreBehemoth(loaded.behemoth, 0, 0).upgrades.armorFit).toEqual({ gen, kind });
      }
    }
  });

  it('carries the fields as written: a Gen 1 reactive hull, and a depot offering Gen 2 ablative armor', () => {
    const run = before();
    run.behemoth.armorFit = { gen: 1, kind: 'reactive' };
    const text = serializeRun({ ...run, depot: { ...run.depot, armorOffer: { gen: 2, kind: 'ablative', sold: false } } });
    expect(text).toContain('"armorFit":{"gen":1,"kind":"reactive"}');
    expect(text).toContain('"armorOffer":{"gen":2,"kind":"ablative","sold":false}');
  });

  it('a v18 file with no kind anywhere loads as composite: no fit at Gen 1, no kind key over it', () => {
    const plain = JSON.stringify({ version: 18, run: before(), skirts: 37.5 });
    expect(plain).not.toContain('armorFit');
    expect('armorFit' in parseRun(plain)!.behemoth).toBe(false);
    const graded = before();
    graded.behemoth.armorFit = { gen: 2 };
    const loaded = parseRun(JSON.stringify({ version: 18, run: { ...graded, depot: { ...graded.depot, armorOffer: { gen: 3, sold: false } } }, skirts: 37.5 }))!;
    expect('kind' in loaded.behemoth.armorFit!).toBe(false);
    expect('kind' in loaded.depot!.armorOffer!).toBe(false);
  });

  it('refuses a bad kind, and a Gen 1 fit or offer without one', () => {
    for (const fit of [{ gen: 1, kind: 'composite' }, { gen: 2, kind: 'kazoo' }, { gen: 1, kind: null }, { gen: 4, kind: 'reactive' }, { gen: 1 }]) {
      const bad = JSON.parse(serializeRun(before()));
      bad.run.behemoth.armorFit = fit;
      expect(parseRun(JSON.stringify(bad)), JSON.stringify(fit)).toBeNull();
      const offer = JSON.parse(serializeRun(before()));
      offer.run.depot.armorOffer = { ...fit, sold: false };
      expect(parseRun(JSON.stringify(offer)), JSON.stringify(fit)).toBeNull();
    }
  });

  it("a survivor's fit carries the kind, and a bad one is refused", () => {
    const b = { ...newRun(6).behemoth, armorFit: { gen: 1 as const, kind: 'faceHardened' as const } };
    expect(readBehemoth(RUN_SAVE_VERSION, JSON.parse(JSON.stringify(b)))).toEqual(b);
    expect(readBehemoth(RUN_SAVE_VERSION, { ...b, armorFit: { gen: 1, kind: 'plate' } })).toBeNull();
  });
});

describe("weapons' generations in the run save (Dec 27, 2026)", () => {
  /** A run at a depot: a v18 file as the game wrote it before weapon generations (no weapon or stock item has one). */
  const before = () => {
    const run = { ...newRun(4), battle: 1, salvage: 300, next: 'depot' as const };
    const depot = openDepot({ seed: run.seed, battle: 1 }, run.behemoth);
    return { ...run, depot: { ...depot, stock: depot.stock.map(({ weapon, sold }) => ({ weapon, sold })) } };
  };
  const slot = (run: { behemoth: { hardpoints: { slot: string }[] } }, id: string) => run.behemoth.hardpoints.find((h) => h.slot === id)! as { slot: string; gen?: number; weapon: string | null };

  it('a v18 file from before loads with every weapon at its first generation and none on any stock item, the version still 18', () => {
    const old = before();
    expect([...old.behemoth.hardpoints, ...old.depot.stock].some((x) => 'gen' in x)).toBe(false);
    const text = JSON.stringify({ version: 18, run: old, skirts: 37.5 });
    const loaded = parseRun(text)!;
    expect(loaded).not.toBeNull();
    expect(loaded.behemoth.hardpoints.some((h) => 'gen' in h)).toBe(false);
    expect(loaded.depot!.stock.some((i) => 'gen' in i)).toBe(false);
    expect(restoreBehemoth(loaded.behemoth, 0, 0).hardpoints.find((h) => h.slot.id === 'turret')!.weapon).toBe(WEAPONS.heavyCannon);
    expect(JSON.parse(serializeRun(loaded)).version).toBe(18);
  });

  it('round-trips generations fitted, held for a loan, and in the stock', () => {
    const run = before();
    slot(run, 'turret').gen = 3;
    slot(run, 'spine').gen = 2;
    const withStock = { ...run, depot: { ...run.depot, stock: [{ weapon: 'railgun' as const, gen: 3 as const, sold: false }, { weapon: 'autocannon' as const, sold: true }] } };
    const loaded = parseRun(serializeRun(withStock))!;
    expect(loaded).toEqual(withStock);
    expect(restoreBehemoth(loaded.behemoth, 0, 0).hardpoints.find((h) => h.slot.id === 'turret')!.weapon).toBe(weaponAt('heavyCannon', 3));
    // A loan holding a Gen 2 gun.
    const lent = practiceTrial({ ...before(), arsenal: undefined }, 'railgun', 999);
    const held = { ...lent, loan: { ...lent.loan!, held: { ...lent.loan!.held, gen: 2 as const } } };
    expect(parseRun(serializeRun(held))).toEqual(held);
  });

  it('refuses a generation the weapon does not come in, or one on an empty slot or a bad stock item', () => {
    for (const [id, gen] of [['turret', 1], ['turret', 4], ['turret', '3'], ['turret', null]] as const) {
      const bad = JSON.parse(serializeRun(before()));
      bad.run.behemoth.hardpoints.find((h: { slot: string }) => h.slot === id).gen = gen;
      // The heavy cannon has Gen 1: 1 is allowed (its first), the rest are not.
      expect(parseRun(JSON.stringify(bad)) === null, `${id} ${gen}`).toBe(gen !== 1);
    }
    // A unique type comes in Gen 1 to 3 since Dec 28, 2026 (its Gen 1 was refused before), and a saved Gen 3 one (one
    // step then) loads as Gen 3, now two steps: the save keeps the number, not the strength.
    for (const gen of [1, 2, 3]) {
      const titan = JSON.parse(serializeRun(before()));
      Object.assign(titan.run.behemoth.hardpoints.find((h: { slot: string }) => h.slot === 'turret'), { weapon: 'titanCannon', gen });
      expect(parseRun(JSON.stringify(titan))?.behemoth.hardpoints.find((h) => h.slot === 'turret')?.gen, `${gen}`).toBe(gen);
    }
    const empty = JSON.parse(serializeRun(before()));
    Object.assign(empty.run.behemoth.hardpoints.find((h: { slot: string }) => h.slot === 'prow'), { weapon: null, ammo: null, gen: 2 });
    expect(parseRun(JSON.stringify(empty))).toBeNull();
    for (const item of [{ weapon: 'railgun', gen: 4, sold: false }, { weapon: 'autocannon', gen: 5, sold: false }, { weapon: 'bfr', gen: 2, sold: false }]) {
      const bad = JSON.parse(serializeRun(before()));
      bad.run.depot.stock = [item];
      expect(parseRun(JSON.stringify(bad)), JSON.stringify(item)).toBeNull();
    }
  });

  it("a survivor's fit carries its weapons' generations, and a bad one is refused", () => {
    const b = structuredClone(newRun(6).behemoth);
    b.hardpoints.find((h) => h.slot === 'turret')!.gen = 3;
    expect(readBehemoth(RUN_SAVE_VERSION, JSON.parse(JSON.stringify(b)))).toEqual(b);
    const bad = structuredClone(b);
    (bad.hardpoints.find((h) => h.slot === 'turret')! as { gen: unknown }).gen = 7;
    expect(readBehemoth(RUN_SAVE_VERSION, bad)).toBeNull();
  });
});
