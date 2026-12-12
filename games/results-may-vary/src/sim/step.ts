// The tick (SPEC 18.4) and playing a run from its record (SPEC 18.5). Commands are applied only at tick
// boundaries, never inside a step.

import { hashValue } from '@html-games/core';
import { applyCommand } from './commands.ts';
import { tickClock } from './clock.ts';
import { tickFights } from './fight.ts';
import { tickHarm } from './harm.ts';
import { tickHook } from './hook/index.ts';
import { newGame } from './newGame.ts';
import { tickScientist } from './scientist.ts';
import type { GameState, Recorded, Setup } from './state.ts';
import { tickBodies, tickPosture } from './walk.ts';

/**
 * One tick: the last tick's noises cleared, then the scientist, the bodies, a fight's exchange, mending, the hook,
 * every body's posture (`crawl`), the clock, and the count. So after a step `noises` holds what sounded in that tick.
 */
export function step(s: GameState): void {
  s.noises = [];
  tickScientist(s);
  tickBodies(s);
  tickFights(s);
  tickHarm(s);
  tickHook(s);
  tickPosture(s);
  tickClock(s);
  s.tick++;
}

/**
 * Apply each recorded command at its tick and step until `ticks`. The record must be in tick order. A command
 * recorded at tick t is applied when `s.tick === t`, before step t + 1; one recorded at `ticks` is applied too.
 */
export function run(s: GameState, record: readonly Recorded[], ticks: number): GameState {
  let next = 0;
  while (next < record.length && record[next]!.at < s.tick) next++;
  while (s.tick < ticks) {
    while (next < record.length && record[next]!.at === s.tick) applyCommand(s, record[next++]!.cmd);
    step(s);
  }
  while (next < record.length && record[next]!.at === s.tick) applyCommand(s, record[next++]!.cmd);
  return s;
}

/** A whole run from its setup. */
export function replay(setup: Setup, record: readonly Recorded[], ticks: number): GameState {
  return run(newGame(setup), record, ticks);
}

/** The state's hash (golden replays, and checks that two runs went the same way). */
export function hashState(s: GameState): string {
  return hashValue(s);
}
