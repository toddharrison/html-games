import { describe, expect, it, vi } from 'vitest';
import { WEAPONS } from '../../src/content/weapons';
import { weaponAt } from '../../src/content/weaponGens';
import { benchReport, mainGuns, runBench } from '../../src/dev/bench';
import { createWorld, type World } from '../../src/sim/world';
import { newRun } from '../../src/sim/run';

/**
 * The battle bench's columns (src/dev/bench.ts `runBench`, `benchReport`): `rev/min` counts the
 * steering the bot means, so a scrambler's switch and the bot's answer to it are no reversal
 * (docs/features/01-autopilot.md "The autopilot under a scrambler"); the guns name a generation past
 * the first as the HUD's strip does.
 */

/** Each command the bot gave while `log.on`: its steer, whether it was the bot's answer to the switch, and whether the controls were switched. */
const log = vi.hoisted(() => ({ on: false, steps: [] as { steer: number; answering: boolean; switched: boolean }[] }));
vi.mock('../../src/input/demoBot', async (original) => {
  const real = await original<typeof import('../../src/input/demoBot')>();
  const { controlsSwitched } = await import('../../src/sim/scrambler');
  return {
    ...real,
    botCommand: (w: World, style: Parameters<typeof real.botCommand>[1]) => {
      const cmd = real.botCommand(w, style);
      if (log.on) log.steps.push({ steer: cmd.steer, answering: real.answering(w), switched: controlsSwitched(w) });
      return cmd;
    },
  };
});

/** Reversals (left to right or back) in a run of steers, a zero holding the last. */
function reversalsOf(steers: readonly number[]): number {
  let [n, last] = [0, 0];
  for (const s of steers) {
    if (s !== 0 && last !== 0 && s !== last) n++;
    if (s !== 0) last = s;
  }
  return n;
}

/** One battle of the bench, with what the bot commanded at each step. */
function logged(opts: Parameters<typeof runBench>[0]) {
  log.steps = [];
  log.on = true;
  try {
    const [row] = runBench({ count: 1, ...opts });
    return { row: row!, steps: log.steps };
  } finally {
    log.on = false;
  }
}

describe('the battle bench’s rev/min', () => {
  it('on a battle whose controls are never switched, is what it was: the bot’s own steering', { timeout: 30_000 }, () => {
    // Pinned before the change (Dec 29, 2026): clip 1's first 10 s, one reversal.
    const { row, steps } = logged({ first: 1, seconds: 10 });
    expect(row.reversals).toBe(6);
    expect(steps.some((s) => s.answering || s.switched)).toBe(false);
    expect(row.reversals).toBe(reversalsOf(steps.map((s) => s.steer)) / (row.seconds / 60));
  });

  it('in a battle where a scrambler switches the controls, the switch and the bot’s answer add no reversal', { timeout: 60_000 }, () => {
    // Mobile raiders field scramblers: on this machine each of these battles has its controls switched and answered,
    // and the first three had reversals counted for the answer alone (the deploy's runner may play them otherwise, so several).
    const battles = [
      { first: 12, threat: 15 },
      { first: 14, threat: 15 },
      { first: 20, threat: 25 },
      { first: 1, threat: 25 },
    ];
    let differ = 0;
    for (const { first, threat } of battles) {
      const { row, steps } = logged({ first, seconds: 60, doctrine: 'raiders', threat });
      // What it counts: the steer the bot means, an answer given as its opposite taken back.
      const meant = steps.map((s) => (s.answering ? -s.steer : s.steer));
      expect(row.reversals).toBeCloseTo(reversalsOf(meant) / (row.seconds / 60), 9);
      // The steering it asked for, the old count, differs where an answer turned on or off while it steered.
      if (reversalsOf(steps.map((s) => s.steer)) !== reversalsOf(meant)) differ++;
    }
    expect(differ).toBeGreaterThan(0);
  });
});

describe('the battle bench’s guns', () => {
  /** A hull with its L guns at a generation. */
  const hull = (chassis: 'class2' | 'dreadnought', gen: 1 | 2 | 3) => {
    const b = createWorld({ seed: 1, frameWidth: 324, fieldRows: 21, behemoth: newRun(1, chassis).behemoth }).behemoth;
    return {
      ...b,
      hardpoints: b.hardpoints.map((h) => (h.weapon && h.slot.size === 'L' ? { ...h, weapon: weaponAt(h.weapon.id, gen) } : h)),
    };
  };

  it('names a gun past its first generation as the HUD’s strip does, a Gen 1 gun as before', () => {
    const plain = hull('class2', 1);
    const names = plain.hardpoints.filter((h) => h.weapon && h.slot.size === 'L').map((h) => WEAPONS[h.weapon!.id].short);
    expect(names.length).toBeGreaterThan(0);
    expect(mainGuns(plain)).toBe(names.join('+'));
    expect(mainGuns(hull('class2', 3))).toBe(names.map((n) => `G3 ${n.toLowerCase()}`).join('+'));
    expect(mainGuns(hull('class2', 2))).toBe(names.map((n) => `G2 ${n.toLowerCase()}`).join('+'));
  });

  it('keeps the column’s width in the table', { timeout: 30_000 }, () => {
    const [row] = runBench({ count: 1, seconds: 2 });
    const wide = { ...row!, guns: mainGuns(hull('dreadnought', 3)) };
    const [head, line] = benchReport([wide]).split('\n');
    expect(line!.indexOf(wide.outcome)).toBe(head!.indexOf('outcome'));
  });
});
