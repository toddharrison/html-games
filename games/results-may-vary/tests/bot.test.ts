// The bot (SPEC 18.9): it plays through commands only, so a run replays from its seed and record to the same state;
// it builds through the bench's build command (two cores, feeds, pairings), filling every source it fits, tops a
// device run dry up at the bench's tools, and takes a device apart for its sources when the stores have none; the
// learning bot never reads the laws; and runs on worker threads are the runs a serial loop gives. A few short runs
// on pinned seeds, each about half a second here (timeouts ten times that); the long ones are `npm run bot`.

import { describe, expect, it } from 'vitest';
import { playBots } from '../scripts/botPool.ts';
import { applyCommand, type Command } from '../src/sim/commands.ts';
import { applyFills, linesOf, sourcesOn } from '../src/sim/hook/lines.ts';
import type { Build, Fill } from '../src/sim/hook/types.ts';
import { newGame } from '../src/sim/newGame.ts';
import type { GameState } from '../src/sim/state.ts';
import { hashState, replay, step } from '../src/sim/step.ts';
import { drive, playBot, type BotOptions, type BotRun } from '../src/tools/bot.ts';
import { player } from '../src/tools/play.ts';
import { PINS } from '../src/tools/pins.ts';

const short = (mode: BotOptions['mode']): BotOptions => ({ mode, policy: 'bold', days: 2 });

/** Replay a run's record from its seed, shown the state just before each command is applied. */
function walk(r: BotRun, see: (s: GameState, cmd: Command) => void): void {
  const s = newGame({ seed: r.seed, applicant: '' });
  let i = 0;
  for (;;) {
    while (i < r.recorded.length && r.recorded[i]!.at === s.tick) {
      const { cmd } = r.recorded[i++]!;
      see(s, cmd);
      applyCommand(s, cmd);
    }
    if (s.tick >= r.tick) return;
    step(s);
  }
}

/** Every vial and pack on a build, and the grip's cell where it is on a line, full once these fills are made. */
function allFull(s: GameState, build: Build, fills: Fill[]): boolean {
  const made = applyFills(build, s.hook.sources, fills);
  const lines = linesOf(made.build, s.hook.pieces, made.sources);
  return sourcesOn(made.build, made.sources).every((x) => x.level >= x.holds || (x.source === null && !lines.some((l) => l.mounts.includes(x.mount))));
}

/** Two days of the damp pin, learning and reckless: it builds, runs devices dry, and runs short of vials. */
let dry: BotRun | null = null;
const dryRun = () => (dry ??= playBot(PINS.damp, { mode: 'learning', policy: 'reckless', days: 2 }));

describe('the bot', () => {
  for (const mode of ['learning', 'told'] as const) {
    it(`plays two days ${mode} through commands, the same twice, and its record replays to the same state`, () => {
      const seed = PINS.temperCore;
      const r = playBot(seed, short(mode));
      expect(r.inked.some((i) => i.role === 'core')).toBe(true);
      expect(r.recorded.every((x) => x.at <= r.tick)).toBe(true);
      expect(playBot(seed, short(mode)).hash).toBe(r.hash);
      expect(hashState(replay({ seed, applicant: '' }, r.recorded, r.tick))).toBe(r.hash);
    }, 10_000);
  }

  it('builds through the bench by the build command: learning, bold, in four days, a device of two cores, and a feed and a pairing inked', () => {
    const r = playBot(PINS.temperCore, { mode: 'learning', policy: 'bold', days: 4 });
    expect(r.recorded.filter((x) => x.cmd.c === 'build')).toHaveLength(r.built.length);
    expect(r.built.some((b) => b.cores === 2)).toBe(true);
    expect(r.inked.some((i) => i.role === 'feed')).toBe(true);
    expect(r.inked.some((i) => i.role === 'pairing')).toBe(true);
  }, 10_000);

  it('fills every source it fits as it builds, and counts the measures', () => {
    const r = dryRun();
    let builds = 0;
    let measures = 0;
    walk(r, (s, cmd) => {
      if (cmd.c !== 'build') return;
      builds++;
      expect(allFull(s, cmd.build, cmd.fills ?? [])).toBe(true);
      const before = s.hook.sources.reduce((a, x) => a + x.level, 0);
      measures += applyFills(cmd.build, s.hook.sources, cmd.fills ?? []).sources.reduce((a, x) => a + x.level, 0) - before;
    });
    expect(builds).toBe(r.built.length);
    expect(r.fills.built).toBeGreaterThan(0);
    expect(measures).toBeGreaterThan(0);
    expect(r.fills.measures).toBeGreaterThanOrEqual(measures);
  }, 10_000);

  it('tops a device run dry up at the bench with a fill of its own sources, and uses it again', () => {
    const r = dryRun();
    const filled: { n: number; at: number }[] = [];
    walk(r, (s, cmd) => {
      if (cmd.c !== 'fill') return;
      const d = s.hook.devices.find((x) => x.n === cmd.device)!;
      // A line on it gave nothing; the fills put every source on its lines back to full.
      expect(linesOf(d.build, s.hook.pieces, s.hook.sources).some((l) => l.level === 0)).toBe(true);
      expect(allFull(s, d.build, cmd.fills)).toBe(true);
      filled.push({ n: d.n, at: s.tick });
    });
    expect(filled.length).toBe(r.fills.again);
    expect(filled.length).toBeGreaterThan(0);
    const after = replay({ seed: r.seed, applicant: '' }, r.recorded, r.tick);
    expect(filled.some((f) => after.hook.trials.some((t) => t.device === f.n && t.firedAt > f.at))).toBe(true);
  }, 10_000);

  it('takes a device apart for its sources when the stores have none the build can use, and builds with them', () => {
    const r = dryRun();
    expect(r.fills.freed).toBeGreaterThan(0);
    let freed: number[] = [];
    let used = false;
    walk(r, (s, cmd) => {
      if (cmd.c === 'dismantle') freed = s.hook.sources.filter((x) => x.device === cmd.device).map((x) => x.id);
      if (cmd.c === 'build' && cmd.build.fitted.some((f) => f.source !== undefined && freed.includes(f.source))) used = true;
    });
    expect(used).toBe(true);
  }, 10_000);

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
  }, 10_000);

  it('gives on worker threads the runs a serial loop gives, in order', async () => {
    const jobs = [PINS.temperCore, PINS.harmCore].flatMap((seed) => (['learning', 'told'] as const).map((mode) => ({ seed, o: { mode, policy: 'reckless' as const, days: 1 } })));
    const pooled = await playBots(jobs, 2);
    const serial = jobs.map((j) => playBot(j.seed, j.o));
    expect(pooled.map((r) => [r.seed, r.o.mode])).toEqual(jobs.map((j) => [j.seed, j.o.mode]));
    expect(pooled.map((r) => r.hash)).toEqual(serial.map((r) => r.hash));
    expect(pooled.map((r) => r.recorded)).toEqual(serial.map((r) => r.recorded));
  }, 10000);
});
