import { describe, expect, it } from 'vitest';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import { loadoutOf, partRows } from '../../src/dev/scenario';
import { loadMass } from '../../src/sim/behemoth';
import { practiceBehemoth, practiceRun } from '../../src/sim/practice';
import { createWorld } from '../../src/sim/world';

/**
 * `?mods=` (src/sim/practice.ts): a mod's part (the name before the dot) is one some hull takes mods on, or
 * the mod is dropped as an unknown id is, a name every object inherits among them; every part a hull takes
 * mods on is kept as it always was, on that hull or another. A track its part doesn't take on the hull built
 * is dropped (Dec 29, 2026), so it doesn't weigh.
 */

const q = (s: string) => new URLSearchParams(s);

/** The hull's mass in a battle, built from the address. */
const mass = (s: string) => loadMass(createWorld({ seed: 1, frameWidth: 324, fieldRows: 21, behemoth: practiceRun(9, loadoutOf(q(s))).behemoth }).behemoth);

describe('?mods= and its parts', () => {
  it('drops a mod on an unknown part or a name every object inherits, beside a real part’s mod that is kept', () => {
    for (const part of ['kazoo', '__proto__', 'constructor', 'toString', 'hasOwnProperty', 'valueOf']) {
      const s = `mods=${part}.harden:3,turret.traverse:2`;
      const b = practiceBehemoth(loadoutOf(q(s)));
      expect(b.mods, part).toStrictEqual({ turret: { traverse: 2 } });
      expect(Object.getPrototypeOf(b.mods), part).toBe(Object.prototype);
      expect(practiceRun(9, loadoutOf(q(s))).behemoth.mods, part).toStrictEqual({ turret: { traverse: 2 } });
      expect(mass(s), part).toBe(mass('mods=turret.traverse:2'));
    }
  });

  it('keeps every part a hull takes mods on, on every hull with every add-on it fits, and one named on another hull', () => {
    const hulls = Object.keys(CHASSIS) as ChassisId[];
    const rows = (hull: ChassisId) => partRows(q(`chassis=${hull}&addons=all`));
    for (const hull of hulls) {
      const mods = Object.fromEntries(rows(hull).map((r) => [r.id, { [r.tracks[0]!.id]: 1 }]));
      expect(Object.keys(mods).length, hull).toBeGreaterThan(10);
      const s = `chassis=${hull}&addons=all&mods=${Object.entries(mods).map(([part, t]) => `${part}.${Object.keys(t)[0]}:1`).join(',')}`;
      expect(practiceBehemoth(loadoutOf(q(s))).mods, hull).toStrictEqual(mods);
    }
    // A part of another hull's, kept as a key as it always was.
    const own = new Set(rows('class2').map((r) => r.id));
    const other = hulls.flatMap((h) => rows(h)).find((r) => !own.has(r.id))!;
    expect(other).toBeDefined();
    const key = { [other.id]: { [other.tracks[0]!.id]: 2 } };
    expect(practiceBehemoth(loadoutOf(q(`mods=${other.id}.${other.tracks[0]!.id}:2`))).mods).toStrictEqual(key);
  });

  it("drops a track its part doesn't take, beside one it does, and the hull weighs as without it", () => {
    for (const [stray, why] of [
      ['reactor.traverse:3', 'a core part has no traverse'],
      ['turret.plate:2', 'Plate is the armor’s'],
      ['armor.front.harden:2', 'the armor takes Plate only'],
      ['treads.capacitor:1', 'the Cap bank is the reactor’s'],
      ['fireControl.load:2', 'Load is the treads’'],
      ['prow.breaker:1', 'the Breaker is a plow’s'],
    ] as const) {
      const s = `mods=${stray},turret.traverse:2`;
      expect(practiceBehemoth(loadoutOf(q(s))).mods, why).toStrictEqual({ turret: { traverse: 2 } });
      expect(practiceRun(9, loadoutOf(q(s))).behemoth.mods, why).toStrictEqual({ turret: { traverse: 2 } });
      expect(mass(s), why).toBe(mass('mods=turret.traverse:2'));
    }
    // A part with a track it takes and one it doesn't keeps the first.
    expect(practiceBehemoth(loadoutOf(q('mods=reactor.capacitor:2,reactor.plate:3,reactor.harden:1'))).mods).toStrictEqual({ reactor: { capacitor: 2, harden: 1 } });
    // An add-on's part takes its own tracks once the add-on is fitted: a plow the Breaker, never Load.
    expect(practiceBehemoth(loadoutOf(q('addons=ramPlow&mods=ramPlow.breaker:1,ramPlow.load:2'))).mods).toStrictEqual({ ramPlow: { breaker: 1 } });
  });
});
