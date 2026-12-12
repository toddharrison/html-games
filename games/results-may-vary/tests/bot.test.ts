// The bot (SPEC 18.9): it plays through commands only, so a run replays from its seed and record to the same state;
// it builds through the bench's build command (two cores, feeds, pairings); the learning bot never reads the laws;
// and runs on worker threads are the runs a serial loop gives. A few short
// runs on pinned seeds; the long ones are `npm run bot`.

import { describe, expect, it } from 'vitest';
import { playBots } from '../scripts/botPool.ts';
import { newGame } from '../src/sim/newGame.ts';
import { hashState, replay } from '../src/sim/step.ts';
import { drive, playBot, type BotOptions } from '../src/tools/bot.ts';
import { player } from '../src/tools/play.ts';
import { PINS } from '../src/tools/pins.ts';

const short = (mode: BotOptions['mode']): BotOptions => ({ mode, policy: 'bold', days: 2 });

describe('the bot', () => {
  for (const mode of ['learning', 'told'] as const) {
    it(`plays two days ${mode} through commands, the same twice, and its record replays to the same state`, () => {
      const seed = PINS.temperCore;
      const r = playBot(seed, short(mode));
      expect(r.inked.some((i) => i.role === 'core')).toBe(true);
      expect(r.recorded.every((x) => x.at <= r.tick)).toBe(true);
      expect(playBot(seed, short(mode)).hash).toBe(r.hash);
      expect(hashState(replay({ seed, applicant: '' }, r.recorded, r.tick))).toBe(r.hash);
    }, 2000);
  }

  it('builds through the bench by the build command: learning, bold, in four days, a device of two cores, and a feed and a pairing inked', () => {
    const r = playBot(PINS.temperCore, { mode: 'learning', policy: 'bold', days: 4 });
    expect(r.recorded.filter((x) => x.cmd.c === 'build')).toHaveLength(r.built.length);
    expect(r.built.some((b) => b.cores === 2)).toBe(true);
    expect(r.inked.some((i) => i.role === 'feed')).toBe(true);
    expect(r.inked.some((i) => i.role === 'pairing')).toBe(true);
  }, 2000);

  it('reads the laws from tools/ only when told, and plays the same with them watched', () => {
    /** Run the bot with every read of `laws` from a file in src/tools/ counted. */
    const watched = (o: BotOptions) => {
      const p = player(newGame({ seed: PINS.temperCore, applicant: '' }));
      const laws = p.s.laws;
      let reads = 0;
      Object.defineProperty(p.s, 'laws', {
        enumerable: true,
        configurable: true,
        get() {
          // The frame that read it: 0 is the message, 1 this getter.
          if (/src\/tools\//.test(new Error().stack!.split('\n')[2] ?? '')) reads++;
          return laws;
        },
      });
      drive(p, o);
      return { reads, hash: hashState(p.s) };
    };
    const learning = watched(short('learning'));
    expect(learning.reads).toBe(0);
    expect(learning.hash).toBe(playBot(PINS.temperCore, short('learning')).hash);
    expect(watched(short('told')).reads).toBeGreaterThan(0);
  }, 2000);

  it('gives on worker threads the runs a serial loop gives, in order', async () => {
    const jobs = [PINS.temperCore, PINS.harmCore].flatMap((seed) => (['learning', 'told'] as const).map((mode) => ({ seed, o: { mode, policy: 'reckless' as const, days: 1 } })));
    const pooled = await playBots(jobs, 2);
    const serial = jobs.map((j) => playBot(j.seed, j.o));
    expect(pooled.map((r) => [r.seed, r.o.mode])).toEqual(jobs.map((j) => [j.seed, j.o.mode]));
    expect(pooled.map((r) => r.hash)).toEqual(serial.map((r) => r.hash));
    expect(pooled.map((r) => r.recorded)).toEqual(serial.map((r) => r.recorded));
  }, 10000);
});
