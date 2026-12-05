// Bots v2 and v3 (SPEC 17.7): plays through commands only, so its run replays from its seed to the same state.
// Both carry the first job (SPEC 4.5) to its port first.
// Bot v3 (the crew): a file of its own so the three bots run side by side. 45 days: past the first payday; its
// 75 took 75 s on the CI runner (2026-12-05), which is about five times slower than a laptop on the bots.

import { describe, expect, it } from 'vitest';
import { hashValue } from '../src/sim/hash.ts';
import { replay } from '../src/sim/step.ts';
import { botReport, playBot } from '../src/tools/bot.ts';

describe('the bot', () => {
  it('v3 signs on a crew, pays them at the table, and replays the same', () => {
    const r = playBot('bot-test', { maxDays: 45, crew: 2 });
    expect(r.state.tally.hired).toBeGreaterThanOrEqual(2);
    expect(r.state.first?.handed).toBe(true);
    expect(r.state.tally.spent.wages).toBeGreaterThan(0);
    expect(hashValue(replay('bot-test', r.recorded, r.state.tick))).toBe(hashValue(r.state));
    expect(botReport([r], { maxDays: 45, crew: 2 })).toContain('bot v3');
  }, 120000);
});
