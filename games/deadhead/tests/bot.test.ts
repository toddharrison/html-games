// Bots v2 and v3 (SPEC 17.7): plays through commands only, so its run replays from its seed to the same state.
// Both carry the first job (SPEC 4.5) to its port first.

import { describe, expect, it } from 'vitest';
import { hashValue } from '../src/sim/hash.ts';
import { replay } from '../src/sim/step.ts';
import { botReport, playBot } from '../src/tools/bot.ts';

describe('the bot', () => {
  it('plays a few months through commands, and its record replays to the same state', () => {
    const r = playBot('bot-test', { maxDays: 75 });
    expect(r.days).toBeGreaterThanOrEqual(60);
    expect(r.state.tally.trips).toBeGreaterThan(0);
    expect(r.state.first?.handed).toBe(true);
    expect(r.recorded.find((x) => x.cmd.c === 'depart')?.cmd).toMatchObject({ to: r.state.first!.job.to });
    expect(hashValue(replay('bot-test', r.recorded, r.state.tick))).toBe(hashValue(r.state));
    const text = botReport([r], { maxDays: 75 });
    expect(text).toContain('Endings:');
    expect(text).toContain('bot-test');
  }, 30000);

  it('v3 signs on a crew, pays them at the table, and replays the same', () => {
    const r = playBot('bot-test', { maxDays: 75, crew: 2 });
    expect(r.state.tally.hired).toBeGreaterThanOrEqual(2);
    expect(r.state.first?.handed).toBe(true);
    expect(r.state.tally.spent.wages).toBeGreaterThan(0);
    expect(hashValue(replay('bot-test', r.recorded, r.state.tick))).toBe(hashValue(r.state));
    expect(botReport([r], { maxDays: 75, crew: 2 })).toContain('bot v3');
  }, 30000);

  it('v4 keeps the ship (maintenance, spares, yards) and replays the same', () => {
    const r = playBot('bot-test', { maxDays: 75, crew: 2, upkeep: true });
    expect(r.recorded.some((x) => x.cmd.c === 'spares' || x.cmd.c === 'maintain' || x.cmd.c === 'plan')).toBe(true);
    expect(hashValue(replay('bot-test', r.recorded, r.state.tick))).toBe(hashValue(r.state));
    expect(botReport([r], { maxDays: 75, crew: 2, upkeep: true })).toContain('bot v4');
  }, 30000);
});
