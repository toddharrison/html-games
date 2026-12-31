import { describe, expect, it } from 'vitest';
import { ENDLESS } from '../../src/content/tuning';
import { parseRun, RUN_SAVE_VERSION, readBehemoth } from '../../src/save/runSave';
import type { StorageLike } from '../../src/save/store';
import { keepSurvivor, loadSurvivors, SURVIVORS_KEY, SURVIVORS_VERSION } from '../../src/save/survivors';
import { newRun, type BehemothSnapshot } from '../../src/sim/run';
import { sampleSurvivors, type Survivor } from '../../src/sim/survivors';

/** The survivors' save (SPEC §3.2 "Survivors"): the eight latest, each fit in the run save's own form and brought forward as a run is. */

function memory(): StorageLike & { data: Map<string, string>; writes: string[] } {
  const data = new Map<string, string>();
  const writes: string[] = [];
  return {
    data,
    writes,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      writes.push(k);
      data.set(k, v);
    },
    removeItem: (k) => {
      writes.push(k);
      data.delete(k);
    },
  };
}

/** A survivor of run `seed`: a stock hull unless a Behemoth is given. */
const survivor = (seed: number, over: Partial<Survivor> = {}): Survivor => ({ callsign: 'Belial', seed, date: '2026-12-22', outcome: 'won', behemoth: newRun(seed, 'class2').behemoth, ...over });

/** The file as stored, with these entries (each as written at the current run save version unless it says otherwise). */
function stored(s: ReturnType<typeof memory>, entries: unknown[], version: unknown = SURVIVORS_VERSION): void {
  s.data.set(SURVIVORS_KEY, JSON.stringify({ version, survivors: entries }));
}
const entry = (v: Survivor, fit: unknown = RUN_SAVE_VERSION) => ({ ...v, fit });

describe('the survivors kept', () => {
  it('are kept under their own namespaced key, versioned, each entry with the run save version its fit was written at', () => {
    expect(SURVIVORS_KEY).toBe('behemoth-protocol/survivors');
    expect(ENDLESS.survivors).toBe(8);
    const s = memory();
    expect(keepSurvivor(survivor(5), s)).toBe(true);
    expect([...s.data.keys()]).toEqual([SURVIVORS_KEY]);
    expect(JSON.parse(s.data.get(SURVIVORS_KEY)!)).toEqual({ version: 1, survivors: [{ ...survivor(5), fit: RUN_SAVE_VERSION }] });
  });

  it('come back exactly as kept, whatever the fit: every sample, damage and all', () => {
    const s = memory();
    const all = sampleSurvivors(8);
    for (const v of [...all].reverse()) keepSurvivor(v, s);
    expect(loadSurvivors(s)).toEqual(all);
    // And again: loading changes nothing.
    s.writes.length = 0;
    expect(loadSurvivors(s)).toEqual(all);
    expect(s.writes).toEqual([]);
  });

  it('the newest first; the ninth pushes the oldest off', () => {
    const s = memory();
    for (let seed = 1; seed <= 8; seed++) keepSurvivor(survivor(seed), s);
    expect(loadSurvivors(s).map((v) => v.seed)).toEqual([8, 7, 6, 5, 4, 3, 2, 1]);
    keepSurvivor(survivor(9, { callsign: 'Asmoday', outcome: 'failed' }), s);
    const list = loadSurvivors(s);
    expect(list.map((v) => v.seed)).toEqual([9, 8, 7, 6, 5, 4, 3, 2]);
    expect(list[0]).toEqual(survivor(9, { callsign: 'Asmoday', outcome: 'failed' }));
    expect(list).toHaveLength(ENDLESS.survivors);
  });

  it('one a run: kept again, a run replaces its own entry at the head, and pushes nothing off', () => {
    const s = memory();
    for (let seed = 1; seed <= 8; seed++) keepSurvivor(survivor(seed), s);
    keepSurvivor(survivor(3, { date: '2026-12-23' }), s);
    const list = loadSurvivors(s);
    expect(list.map((v) => v.seed)).toEqual([3, 8, 7, 6, 5, 4, 2, 1]);
    expect(list[0]!.date).toBe('2026-12-23');
  });

  it('none in a new browser; a missing or blocked storage reads as none and never throws', () => {
    expect(loadSurvivors(memory())).toEqual([]);
    expect(loadSurvivors(null)).toEqual([]);
    expect(keepSurvivor(survivor(1), null)).toBe(false);
    const blocked: StorageLike = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('full');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    };
    expect(loadSurvivors(blocked)).toEqual([]);
    expect(() => keepSurvivor(survivor(1), blocked)).not.toThrow();
    expect(keepSurvivor(survivor(1), blocked)).toBe(false);
  });

  it('a broken or unknown file reads as none, and the next one kept starts the list again', () => {
    const s = memory();
    for (const text of ['', 'not json', 'null', '7', '[]', '{}', '{"version":1}', '{"version":1,"survivors":{}}', JSON.stringify({ version: 2, survivors: [entry(survivor(1))] }), JSON.stringify({ survivors: [entry(survivor(1))] })]) {
      s.data.set(SURVIVORS_KEY, text);
      expect(loadSurvivors(s), text).toEqual([]);
    }
    keepSurvivor(survivor(4), s);
    expect(loadSurvivors(s)).toEqual([survivor(4)]);
  });

  it('an entry that can not be read is left out alone: the rest load, in order', () => {
    const good = [survivor(1), survivor(2, { callsign: 'Astaroth', behemoth: sampleSurvivors(1)[0]!.behemoth }), survivor(3)];
    const withFit = (change: (b: BehemothSnapshot) => unknown) => entry({ ...survivor(50), behemoth: change(structuredClone(newRun(50, 'strider').behemoth)) as BehemothSnapshot });
    const bad: unknown[] = [
      null,
      7,
      'Belial',
      [],
      {},
      // The entry's own fields.
      { ...entry(survivor(50)), callsign: 5 },
      { ...entry(survivor(50)), seed: '50' },
      { ...entry(survivor(50)), seed: null },
      { ...entry(survivor(50)), date: 20261222 },
      { ...entry(survivor(50)), outcome: 'destroyed' },
      { ...entry(survivor(50)), behemoth: undefined },
      { ...entry(survivor(50)), behemoth: 'strider' },
      // The version its fit was written at: missing, not a version, or one from a later build.
      { ...survivor(50) },
      entry(survivor(50), '18'),
      entry(survivor(50), 0),
      entry(survivor(50), 1.5),
      entry(survivor(50), RUN_SAVE_VERSION + 1),
      // The fit, by the run save's own checks: a hull, a weapon, an add-on, or a module this build doesn't know, or a part that isn't a number.
      withFit((b) => ({ ...b, chassis: 'mammoth' })),
      withFit((b) => ({ ...b, hardpoints: b.hardpoints.map((h, i) => (i === 0 ? { ...h, weapon: 'deathRay' } : h)) })),
      withFit((b) => ({ ...b, hardpoints: b.hardpoints.map((h, i) => (i === 0 ? { ...h, binding: 'pedal' } : h)) })),
      withFit((b) => ({ ...b, hardpoints: 'none' })),
      withFit((b) => ({ ...b, addons: [{ id: 'wings', hp: 10 }] })),
      withFit((b) => ({ ...b, addons: [{ id: 'trailer', hp: 10 }] })),
      withFit((b) => ({ ...b, deck: [{ module: 'hangar', hp: 1, loads: null }] })),
      withFit((b) => ({ ...b, reactor: 'hot' })),
      withFit((b) => ({ ...b, armor: { ...b.armor, rear: null } })),
      withFit((b) => ({ ...b, grades: { reactor: 9 } })),
      withFit((b) => ({ ...b, mods: { turret: { traverse: 99 } } })),
    ];
    for (const b of bad) {
      const s = memory();
      stored(s, [entry(good[0]!), b, entry(good[1]!), entry(good[2]!)]);
      expect(loadSurvivors(s), JSON.stringify(b)?.slice(0, 120)).toEqual(good);
    }
    // All of them at once, between the good ones; and the next one kept writes the list without them.
    const s = memory();
    stored(s, [...bad.slice(0, 14), entry(good[0]!), ...bad.slice(14), entry(good[1]!), entry(good[2]!)]);
    expect(loadSurvivors(s)).toEqual(good);
    keepSurvivor(survivor(4), s);
    expect(JSON.parse(s.data.get(SURVIVORS_KEY)!).survivors).toHaveLength(4);
    expect(loadSurvivors(s)).toEqual([survivor(4), ...good]);
  });

  it('a list longer than is kept (a hand-edited file) loads its first eight', () => {
    const s = memory();
    stored(s, Array.from({ length: 12 }, (_, i) => entry(survivor(i + 1))));
    expect(loadSurvivors(s).map((v) => v.seed)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });
});

describe('a fit written by an older run save', () => {
  /** What the run save makes of a run with this Behemoth saved at `version`. */
  const asRun = (version: number, behemoth: unknown, hull: 'strider' | 'class2' | 'carrier') => parseRun(JSON.stringify({ version, run: { ...newRun(9, hull), behemoth } }))!.behemoth;

  it('version 17: a Strider gains its cupola, empty and whole, as a saved run does', () => {
    const old = structuredClone(newRun(9, 'strider').behemoth);
    old.hardpoints = old.hardpoints.filter((h) => h.slot !== 'cupola');
    old.hardpoints.find((h) => h.slot === 'flankL')!.hp = 3;
    const s = memory();
    stored(s, [entry(survivor(9, { behemoth: old }), 17)]);
    const [loaded] = loadSurvivors(s);
    expect(loaded!.behemoth).toEqual(asRun(17, old, 'strider'));
    expect(loaded!.behemoth.hardpoints.find((h) => h.slot === 'cupola')).toMatchObject({ weapon: null, ammo: null, binding: null, shell: null });
    expect(loaded!.behemoth.hardpoints.find((h) => h.slot === 'flankL')!.hp).toBe(3);
    // Written at the current version, it stays as it is.
    stored(s, [entry(survivor(9, { behemoth: old }))]);
    expect(loadSurvivors(s)[0]!.behemoth.hardpoints.some((h) => h.slot === 'cupola')).toBe(false);
  });

  it("versions 17 and 18: a hunter bay keeps the drones it held, its store dropped; version 19's five come down to two, as a saved run's do", () => {
    const towed = structuredClone(newRun(9, 'class2', ['trailer'], {}, ['hunterBay', null]).behemoth);
    const decked = structuredClone(newRun(9, 'carrier', [], {}, [], undefined, undefined, undefined, undefined, ['hunterBay']).behemoth);
    // As 0.38 wrote them: one of two drones out of the trailer's, three of three in the hangar's, and each store.
    const old = (b: BehemothSnapshot, at: 'trailer' | 'deck', loads: number, magazines: number) => {
      const o = JSON.parse(JSON.stringify(b));
      Object.assign(at === 'trailer' ? o.trailer.bays[0] : o.deck[0], { loads, magazines });
      return o as BehemothSnapshot;
    };
    const s = memory();
    // As 0.38.x wrote one on Dec 29: five of five in the trailer's bay, no store.
    const at19 = JSON.parse(JSON.stringify(towed)) as BehemothSnapshot;
    at19.trailer!.bays[0]!.loads = 5;
    stored(s, [
      entry(survivor(1, { behemoth: old(towed, 'trailer', 1, 3) }), 18),
      entry(survivor(2, { behemoth: old(decked, 'deck', 3, 10) }), 18),
      entry(survivor(3, { behemoth: old(decked, 'deck', 1, 40) }), 17),
      entry(survivor(5, { behemoth: at19 }), 19),
    ]);
    const [a, b, c, d] = loadSurvivors(s);
    expect(a!.behemoth.trailer!.bays[0]).toEqual({ module: 'hunterBay', hp: 35, loads: 1 });
    expect(b!.behemoth.deck![0]).toEqual({ module: 'hunterBay', hp: 35, loads: 3 });
    expect(c!.behemoth.deck![0]).toEqual({ module: 'hunterBay', hp: 35, loads: 1 });
    expect(d!.behemoth.trailer!.bays[0]).toEqual({ module: 'hunterBay', hp: 35, loads: 2 });
    expect(a!.behemoth).toEqual(asRun(18, old(towed, 'trailer', 1, 3), 'class2'));
    // Kept again, the list is written at the current version.
    keepSurvivor(survivor(4), s);
    expect(JSON.parse(s.data.get(SURVIVORS_KEY)!).survivors.map((e: { fit: number }) => e.fit)).toEqual([RUN_SAVE_VERSION, RUN_SAVE_VERSION, RUN_SAVE_VERSION, RUN_SAVE_VERSION, RUN_SAVE_VERSION]);
    expect(loadSurvivors(s)[1]!.behemoth.trailer!.bays[0]!.loads).toBe(1);
  });

  it('every older version: a Behemoth alone is brought forward exactly as the same Behemoth in a saved run, and never throws', () => {
    // A Class II as each early version could have written it: fields of later versions missing.
    const now = newRun(9, 'class2').behemoth;
    const { addons: _a, trailer: _t, grades: _g, mods: _m, fireControl: _f, magazine: _mag, ...v1 } = structuredClone(now);
    const { frontLeft: _fl, frontRight: _fr, ...sides } = now.armor;
    const early = { ...v1, hardpoints: v1.hardpoints.map(({ binding: _b, shell: _s, ...h }) => h), armor: { ...sides, front: 60 } };
    for (let v = 1; v <= RUN_SAVE_VERSION; v++) {
      for (const b of [early, now]) {
        const alone = readBehemoth(v, structuredClone(b));
        const inRun = parseRun(JSON.stringify({ version: v, run: { ...newRun(9, 'class2'), behemoth: b } }))?.behemoth ?? null;
        expect(alone, `version ${v}`).toEqual(inRun);
      }
    }
    expect(readBehemoth(1, early)).not.toBeNull();
    for (const junk of [null, undefined, 7, 'x', [], {}]) for (let v = 0; v <= RUN_SAVE_VERSION + 1; v++) expect(readBehemoth(v, junk)).toBeNull();
  });
});
