// Helpers shared by the trade's tests.

import { expect } from 'vitest';
import { applyCommand, ashore } from '../src/sim/commands.ts';
import { CAPTAIN, newGame } from '../src/sim/newGame.ts';
import { makeHand } from '../src/sim/crew.ts';
import type { GameState } from '../src/sim/state.ts';
import { step } from '../src/sim/step.ts';

/** Walk the captain to the airlock: port business is done ashore (SPEC 4.2). */
export function goAshore(s: GameState): void {
  expect(applyCommand(s, { c: 'man', who: CAPTAIN, station: 'lock' })).toBe(true);
  for (let i = 0; i < 5000 && !ashore(s); i++) step(s);
  expect(ashore(s)).toBe(true);
}

/** A run docked at its start with `n` hands signed on from the hall (more drawn if the hall is short). */
export function crewed(seed: string, n: number, terms: 'wage' | 'share' = 'wage'): GameState {
  const s = newGame(seed);
  goAshore(s);
  while (s.hall.length < n) s.hall.push(makeHand(s, s.ship.docked!));
  for (const h of s.hall.slice(0, n)) expect(applyCommand(s, { c: 'hire', hand: h.id, terms })).toBe(true);
  return s;
}

/**
 * A ship that won't fault on its own (SPEC 8.5) for a test about something else: every part held as if by a
 * jury-rig that won't give out in the test's time, which keeps the fault rolls off it. A test shortcut only.
 */
export function quietShip(s: GameState): GameState {
  for (const c of s.ship.components) {
    c.jury = s.time + 1e12;
    c.juryKind = 'event';
  }
  return s;
}
