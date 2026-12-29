import { describe, expect, it } from 'vitest';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import { loadoutOf, partRows } from '../../src/dev/scenario';
import { loadMass } from '../../src/sim/behemoth';
import { practiceBehemoth, practiceRun } from '../../src/sim/practice';
import { createWorld } from '../../src/sim/world';

/**
 * `?mods=` (src/sim/practice.ts): a mod's part (the name before the dot) is one some hull takes mods on, or
 * the mod is dropped as an unknown id is, a name every object inherits among them; every part a hull takes
 * mods on is kept as it always was, on that hull or another.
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
});
