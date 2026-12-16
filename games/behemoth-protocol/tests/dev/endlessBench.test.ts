import { describe, expect, it } from 'vitest';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import { ENDLESS } from '../../src/content/tuning';
import { ENDLESS_BENCH, endlessReport, runEndlessBench, runEndlessBenchAll } from '../../src/dev/endlessBench';
import { RUN_FIELD } from '../../src/dev/runBench';

/**
 * The endless bench (`npm run bench -- --endless`): the autopilot drives No extraction runs to the
 * detonation, a line a hull. It is a module of its own, so the battle bench and the run bench are
 * what they were without the flag (`tests/input/demoBot.test.ts`, `tests/dev/runBench.test.ts`).
 */

const HULLS = Object.keys(CHASSIS) as ChassisId[];

describe('the endless bench', () => {
  it('plays every hull over the same seeds on the real field, and gives a line a hull with every column', { timeout: 60_000 }, () => {
    expect(ENDLESS_BENCH.field).toEqual(RUN_FIELD);
    const all = runEndlessBenchAll({ count: 2, seconds: 15 });
    expect(all.map((a) => a.hull)).toEqual(HULLS);
    for (const { rows } of all) {
      expect(rows.map((r) => r.seed)).toEqual([7919, 15838]);
      for (const r of rows) {
        // Stopped by the cap, a little way out.
        expect(r.ended).toBe('cap');
        expect(r.seconds).toBeCloseTo(15, 1);
        expect(r.score.distance).toBeGreaterThan(20);
        expect(r.score.total).toBe(r.score.distance + r.kills * ENDLESS.kill + r.blastKills * ENDLESS.blastKill);
      }
    }
    const [head, ...rest] = endlessReport(all).split('\n');
    expect(head!.split(/\s{2,}/)).toEqual(['hull', 'runs', 'dist', 'best', 'lines', 'kills', 'blast', 'kills m', 'blast m', 'score', 'best', 'reactor', 'drive', 'cap']);
    expect(rest).toHaveLength(HULLS.length);
    rest.forEach((line, i) => {
      expect(line.startsWith(CHASSIS[HULLS[i]!].name)).toBe(true);
      // Runs, distance, best, then lines, kills, and blast kills to a tenth, then whole metres and counts.
      const cells = line.slice(13).trim().split(/\s+/);
      expect(cells).toEqual(['2', ...Array(2).fill(expect.stringMatching(/^\d+$/)), ...Array(3).fill(expect.stringMatching(/^\d+\.\d$/)), ...Array(4).fill(expect.stringMatching(/^\d+$/)), '0', '0', '2']);
    });
    // One hull by name plays its rows as in the every-hull run.
    expect(runEndlessBench({ count: 2, seconds: 15, hull: 'skimmer' })).toEqual(all[HULLS.indexOf('skimmer')]!.rows);
  });

  it('drives a run to the detonation and scores its three parts; the same options, the same table', { timeout: 120_000 }, () => {
    // Far up the ramp, where a stock hull doesn't last.
    const once = () => runEndlessBench({ count: 2, hull: 'lance', line: 30 });
    const rows = once();
    for (const r of rows) {
      expect(['reactor', 'drive']).toContain(r.ended);
      expect(r.seconds).toBeLessThan(ENDLESS_BENCH.seconds);
      // A start line's distance is in the score; the lines counted are those crossed.
      expect(r.score.distance).toBeGreaterThanOrEqual((30 + r.lines) * 500);
      expect(r.score.distance).toBeLessThan((31 + r.lines) * 500);
      expect(r.score.kills).toBe(r.kills * ENDLESS.kill);
      expect(r.score.blast).toBe(r.blastKills * ENDLESS.blastKill);
      expect(r.kills).toBeGreaterThanOrEqual(r.blastKills);
      expect(r.score.total).toBe(r.score.distance + r.score.kills + r.score.blast);
    }
    expect(rows.some((r) => r.kills > 0)).toBe(true);
    const report = endlessReport([{ hull: 'lance', rows }]);
    expect(endlessReport([{ hull: 'lance', rows: once() }])).toBe(report);
    expect(report.split('\n')[1]!.trim().split(/\s+/).slice(-3)).toEqual([String(rows.filter((r) => r.ended === 'reactor').length), String(rows.filter((r) => r.ended === 'drive').length), '0']);
  });
});
