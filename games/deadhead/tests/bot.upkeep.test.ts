// Bots v2 and v3 (SPEC 17.7): plays through commands only, so its run replays from its seed to the same state.
// Both carry the first job (SPEC 4.5) to its port first.
// Bot v4 (upkeep): a file of its own so the three bots run side by side.

import { describe, expect, it } from 'vitest';
import { hashValue } from '../src/sim/hash.ts';
import { replay } from '../src/sim/step.ts';
import { botReport, playBot } from '../src/tools/bot.ts';
import { SMUGGLER } from '../src/tools/pinRules.ts';
import { PINS } from '../src/tools/pins.ts';

describe('the bot', () => {
  it('v4 keeps the ship (maintenance, spares, yards) and replays the same', () => {
    const r = playBot('bot-test', { maxDays: 75, crew: 2, upkeep: true });
    expect(r.recorded.some((x) => x.cmd.c === 'spares' || x.cmd.c === 'maintain' || x.cmd.c === 'plan')).toBe(true);
    expect(hashValue(replay('bot-test', r.recorded, r.state.tick))).toBe(hashValue(r.state));
    expect(botReport([r], { maxDays: 75, crew: 2, upkeep: true })).toContain('bot v4');
  }, 150000);

  // The smuggler (SPEC 17.7): a fence's load is taken only if all of it goes behind the panels. On the first pin
  // the fence at the start offers more than her 6 t of room (she once stowed 6 and declared the rest, banned where
  // it went); on the second she runs one that fits.
  it('the smuggler leaves a load too big for her compartments, and runs one that fits unseen', () => {
    const o = SMUGGLER;
    const charges = (r: ReturnType<typeof playBot>) => r.state.sheets.flatMap((sh) => sh.charges.map((c) => c.offence));
    const left = playBot(PINS.smugglerLeaves, o);
    expect(left.state.tally.smuggled).toBe(0);
    expect(left.recorded.some((x) => x.cmd.c === 'stow')).toBe(false);
    expect(charges(left)).toEqual([]);
    const ran = playBot(PINS.smugglerRuns, o);
    expect(ran.state.tally.smuggled).toBeGreaterThan(0);
    expect(ran.recorded.some((x) => x.cmd.c === 'stow')).toBe(true);
    expect(charges(ran)).toEqual([]);
  }, 60000);
});
