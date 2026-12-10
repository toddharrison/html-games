import { describe, expect, it, vi } from 'vitest';
import type { DepotAction } from '../../src/sim/depot';
import type { RunState } from '../../src/sim/run';
import { BOT_STYLES } from '../../src/content/botStyles';
import { CHASSIS } from '../../src/content/chassis';
import { RUN } from '../../src/content/tuning';
import { battleLayout, RESOLUTION } from '../../src/config';
import { TILE } from '../../src/render/tileFrames';
import { runBench } from '../../src/dev/bench';
import { benchRun, INCOMES, RUN_FIELD, runBenchReport, SPEND_OF, SPENDS, type RunResult } from '../../src/dev/runBench';

/**
 * The books test spends whatever the run policy does: with `spender.on`, the depot step is this
 * file's own, which buys what it can (repairs, rearming, a gun) and hands an action back, so every
 * kind of entry is exercised. The other tests play the real policy.
 */
const spender = vi.hoisted(() => ({ on: false }));
vi.mock('../../src/input/botRun', async (original) => {
  const real = await original<typeof import('../../src/input/botRun')>();
  const { quote } = await import('../../src/sim/depot');
  const step = (run: RunState): { action: DepotAction; why: string } | null => {
    const d = run.depot!;
    const wants: DepotAction[] = [
      { kind: 'repair', component: 'treads' },
      { kind: 'repairArmor' },
      { kind: 'rearmAll' },
      ...(d.actions > 2 ? [{ kind: 'trade' } as const] : []),
      ...d.stock.flatMap((_, stock) => run.behemoth.hardpoints.map((h): DepotAction => ({ kind: 'install', slot: h.slot, stock }))),
    ];
    const action = wants.find((a) => quote(run, a).ok);
    return action ? { action, why: 'test' } : null;
  };
  return { ...real, botDepotStep: (run: RunState, style: Parameters<typeof real.botDepotStep>[1]) => (spender.on ? step(run) : real.botDepotStep(run, style)) };
});

/** A short run: one sector, battles cut off at 40 s, so it ends fast whatever the bot does. */
const SHORT = { sectors: 1, cap: 40 } as const;

const sum = (rec: Record<string, number>) => Object.values(rec).reduce((t, v) => t + v, 0);

describe('the run bench', () => {
  it('fights on the real battle field: the default resolution, 21 rows across', () => {
    const layout = battleLayout(RESOLUTION, TILE);
    expect(RUN_FIELD).toEqual({ frameWidth: RESOLUTION.height, fieldRows: layout.fieldTiles });
    expect(RUN_FIELD.fieldRows).toBe(21);
  });

  it('plays a short run to an end with a cause, and the table has a line a hull and style', { timeout: 30_000 }, () => {
    const a = benchRun({ seed: 3, hull: 'class2', style: 'standard', ...SHORT });
    const b = benchRun({ seed: 3, hull: 'lance', style: 'aggressive', ...SHORT });
    for (const r of [a, b]) {
      expect(['won', 'failed', 'drive', 'reactor', 'cutoff']).toContain(r.end);
      expect(r.summary.sectors).toBe(1);
    }
    const report = runBenchReport([a, b]);
    for (const r of [a, b]) {
      const lines = report.split('\n').filter((l) => l.startsWith(CHASSIS[r.hull].name.padEnd(13) + BOT_STYLES[r.style].name));
      // One in the ends table, one in the salvage table.
      expect(lines).toHaveLength(2);
      expect(lines[0]).toMatch(/^\S.*?\s1\s+[01]\s+\|/);
    }
  });

  it('is deterministic: the same seed, hull, style, difficulty, and length give the same run', { timeout: 30_000 }, () => {
    const opts = { seed: 11, hull: 'strider', style: 'cautious', difficulty: 'easy', ...SHORT } as const;
    const first = benchRun(opts);
    expect(benchRun(opts)).toEqual(first);
    expect(runBenchReport([benchRun(opts)])).toBe(runBenchReport([first]));
  });

  it('books add up: each class of spending is the quoted prices of the actions applied, and salvage never goes below zero', { timeout: 60_000 }, () => {
    spender.on = true;
    const runs: RunResult[] = (['class2', 'carrier'] as const).map((hull) => benchRun({ seed: 5, hull, style: 'standard', sectors: 1, cap: 300 }));
    spender.on = false;
    // The spender reached a depot and spent.
    expect(runs.some((r) => r.actions.some((a) => a.salvage > 0))).toBe(true);
    expect(runs.some((r) => r.income.traded > 0)).toBe(true);
    const report = runBenchReport(runs);
    for (const r of runs) {
      // What the table says went on each class (its salvage line, one run: the means are the run's).
      const line = report.split('\n').filter((l) => l.startsWith(CHASSIS[r.hull].name.padEnd(13)))[1]!;
      expect(line.split('|')[1]!.trim().split(/\s+/).map(Number)).toEqual([sum(r.spent), ...SPENDS.map((k) => r.spent[k])]);
      expect(r.lowest).toBeGreaterThanOrEqual(0);
      expect(r.left).toBeGreaterThanOrEqual(0);
      // Every salvage change is counted once: what came in less what went out is what's left.
      expect(RUN.startSalvage + sum(r.income) - sum(r.spent)).toBeCloseTo(r.left, 6);
      // The depot's share of each class is the quotes of the actions that cost something.
      for (const k of SPENDS.filter((s) => s !== 'events')) {
        const quoted = r.actions.filter((a) => a.kind !== 'trade' && a.salvage > 0 && SPEND_OF[a.kind] === k).reduce((t, a) => t + a.salvage, 0);
        expect(r.spent[k]).toBe(quoted);
      }
      const paidOut = r.actions.filter((a) => a.kind !== 'trade' && a.salvage < 0).reduce((t, a) => t - a.salvage, 0);
      expect(r.income.sold).toBe(paidOut);
      for (const k of INCOMES) expect(r.income[k]).toBeGreaterThanOrEqual(0);
    }
  });

  it('the battle bench with no style is the standard style', { timeout: 30_000 }, () => {
    expect(runBench({ count: 1, seconds: 3 })).toEqual(runBench({ count: 1, seconds: 3, style: 'standard' }));
  });
});
