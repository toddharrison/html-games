// The bot's seeds on worker threads (scripts/botPool.ts, SPEC 17.7): the same runs as one after another.

import { describe, expect, it } from 'vitest';
import { hashValue } from '../src/sim/hash.ts';
import { botReport, playBot } from '../src/tools/bot.ts';
import { playBots } from '../scripts/botPool.ts';

describe('the bot in parallel', () => {
  it('gives every seed the state, record, and report a serial run gives, in seed order', async () => {
    const seeds = ['pool-1', 'pool-2', 'pool-3'];
    const o = { maxDays: 40, crew: 1 };
    const par = await playBots(seeds, o, 2);
    const one = seeds.map((x) => playBot(x, o));
    expect(par.map((r) => r.seed)).toEqual(seeds);
    expect(par.map((r) => hashValue(r.state))).toEqual(one.map((r) => hashValue(r.state)));
    expect(par.map((r) => r.recorded)).toEqual(one.map((r) => r.recorded));
    expect(botReport(par, o)).toBe(botReport(one, o));
  }, 120000);
});
