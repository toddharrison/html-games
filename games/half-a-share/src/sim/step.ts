// The turn (SPEC 5.1) and playing a run from its record (SPEC 13.4). Commands are applied only between turns, never
// inside one.

import { hashValue } from '@html-games/core';
import { tickBody } from './body.ts';
import { applyCommand, playLight } from './commands.ts';
import { tickCreatures } from './creatures.ts';
import { tickEnd } from './end.ts';
import { finishBinding } from './fight.ts';
import { finishTask, tickFlames, tickLight } from './flames.ts';
import { skillOf } from './hireling.ts';
import { newGame } from './newGame.ts';
import { playKeep, playStand, tickParty } from './party.ts';
import type { GameState, Recorded, Setup } from './state.ts';
import { playOrder } from './walk.ts';

/**
 * One turn: last turn's events cleared; every body (in id order) that is free plays its standing order on a step;
 * every flame burns, and one drawn on comes back; the crystal drinks the light, and the dark frightens; the creatures
 * move by that light (sim/creatures.ts); the party walks by it, and gives and settles its orders (sim/party.ts); every
 * body's turn passes (it bleeds, comes round, its action goes on, its breath and fear move), and an action done lands
 * (a wound bound, a flame lit, a lantern filled); the ending (the hireling dead); then the count. Once the expedition
 * has ended, nothing: the turn doesn't pass.
 */
export function step(s: GameState): void {
  if (s.end) return;
  s.events = [];
  for (const b of s.bodies) {
    if (b.order?.o === 'light') playLight(s, b);
    else if (b.order?.o === 'keep') playKeep(s, b);
    else if (b.order?.o === 'stand') playStand(s, b);
    else playOrder(s, b, skillOf(s, b.id, 'packing'));
  }
  tickFlames(s);
  const field = tickLight(s);
  tickCreatures(s, field);
  tickParty(s, field);
  for (const b of s.bodies) {
    tickBody(s, b);
    finishBinding(s, b);
    finishTask(s, b);
  }
  tickEnd(s);
  s.turn++;
}

/**
 * Apply each recorded command at its turn and step until `turns`, or the expedition's end. The record must be in turn
 * order. A command recorded at turn t is applied when `s.turn === t`, before step t + 1; one recorded at `turns` is
 * applied too.
 */
export function run(s: GameState, record: readonly Recorded[], turns: number): GameState {
  let next = 0;
  while (next < record.length && record[next]!.at < s.turn) next++;
  while (s.turn < turns && !s.end) {
    while (next < record.length && record[next]!.at === s.turn) applyCommand(s, record[next++]!.cmd);
    step(s);
  }
  while (next < record.length && record[next]!.at === s.turn) applyCommand(s, record[next++]!.cmd);
  return s;
}

/** A whole run from its setup. */
export function replay(setup: Setup, record: readonly Recorded[], turns: number): GameState {
  return run(newGame(setup), record, turns);
}

/** The state's hash (golden replays, and checks that two runs went the same way). */
export function hashState(s: GameState): string {
  return hashValue(s);
}
