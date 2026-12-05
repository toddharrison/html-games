// Bots v2 and v3 (SPEC 17.7): plays through commands only, so its run replays from its seed to the same state.
// Both carry the first job (SPEC 4.5) to its port first.
// Bot v4 (upkeep): a file of its own so the three bots run side by side.

import { describe, expect, it } from 'vitest';
import { hashValue } from '../src/sim/hash.ts';
import { replay } from '../src/sim/step.ts';
import { botReport, playBot } from '../src/tools/bot.ts';

describe('the bot', () => {
  it('v4 keeps the ship (maintenance, spares, yards) and replays the same', () => {
    const r = playBot('bot-test', { maxDays: 75, crew: 2, upkeep: true });
    expect(r.recorded.some((x) => x.cmd.c === 'spares' || x.cmd.c === 'maintain' || x.cmd.c === 'plan')).toBe(true);
    expect(hashValue(replay('bot-test', r.recorded, r.state.tick))).toBe(hashValue(r.state));
    expect(botReport([r], { maxDays: 75, crew: 2, upkeep: true })).toContain('bot v4');
  }, 60000);
});
