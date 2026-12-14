import { describe, expect, it } from 'vitest';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import { benchReport, pursuitReport, PURSUIT_BENCH, runBench, runBenchAll } from '../../src/dev/bench';

/**
 * The battle bench's Pursuit (`npm run bench -- --mode pursuit`): every battle its clip's as a
 * Pursuit, a line a hull. With no Pursuit asked for, the bench is what it was: the clips' own modes
 * on the attract field (here), and its tables as `tests/input/demoBot.test.ts` "the bench on every
 * hull" holds them.
 */

const HULLS = Object.keys(CHASSIS) as ChassisId[];

describe('the Pursuit bench', () => {
  it('plays every battle as a Pursuit on the real field, and gives a line a hull with every column', { timeout: 60_000 }, () => {
    const all = runBenchAll({ count: 2, seconds: 12, mode: 'pursuit' });
    expect(all.map((a) => a.hull)).toEqual(HULLS);
    for (const { rows } of all)
      for (const r of rows) {
        expect(r.clip.mode).toBe('pursuit');
        expect(r.clip.battleLength).toBeUndefined();
        expect(r.pursuit).not.toBeNull();
        // From the opening's 0.8 s, past the settling time: a lowest lead, and a lead over the time the Monolith lived.
        expect(r.pursuit!.leadSteps).toBeGreaterThan(0);
        expect(r.pursuit!.low).toBeLessThan(Infinity);
      }
    const report = pursuitReport(all);
    const [head, ...rest] = report.split('\n');
    expect(head!.split(/\s+/)).toEqual(['hull', 'battles', 'post', 'extracted', 'destroyed', 'going', 'immob', 'caught', 'low', 'lead', 'treads', 'armor']);
    const lines = rest.slice(0, HULLS.length);
    lines.forEach((line, i) => {
      expect(line.startsWith(CHASSIS[HULLS[i]!].name)).toBe(true);
      // Battles, then post, extracted, destroyed, going, immob, then caught (s), low, lead, treads, armor.
      expect(line.slice(13).trim().split(/\s+/)).toEqual([expect.stringMatching(/^2$/), ...Array(5).fill(expect.stringMatching(/^\d$/)), expect.stringMatching(/^\d+\.\ds$/), expect.stringMatching(/^\d+\.\d$/), expect.stringMatching(/^\d+\.\d$/), expect.stringMatching(/^\d+%$/), expect.stringMatching(/^\d+%$/)]);
    });
    expect(report).toContain('Leads in seconds of the hull');
    // One hull by name plays its rows as in the every-hull run.
    expect(runBench({ count: 2, seconds: 12, mode: 'pursuit', hull: 'skimmer' })).toEqual(all[3]!.rows);
  });

  it('gives the same table for the same options', { timeout: 30_000 }, () => {
    const once = () => pursuitReport([{ hull: 'dreadnought', rows: runBench({ count: 2, seconds: 15, mode: 'pursuit', hull: 'dreadnought', loadout: 'stock' }) }]);
    expect(once()).toBe(once());
  });

  it('caps a Pursuit at its own default; with no Pursuit asked for, plays the clips as before', { timeout: 30_000 }, () => {
    expect(PURSUIT_BENCH.seconds).toBeGreaterThan(200);
    expect(PURSUIT_BENCH.field.fieldRows).toBe(21);
    const plain = runBench({ count: 3, seconds: 2 });
    expect(plain.map((r) => r.clip.mode)).toEqual(['assault', 'chase', 'breach']);
    expect(plain.every((r) => r.pursuit === null)).toBe(true);
    expect(benchReport(plain)).not.toContain('pursuit');
  });
});
