// Helpers shared by the trade's tests.

import { expect } from 'vitest';
import { applyCommand, ashore } from '../src/sim/commands.ts';
import { CAPTAIN } from '../src/sim/newGame.ts';
import type { GameState } from '../src/sim/state.ts';
import { step } from '../src/sim/step.ts';

/** Walk the captain to the airlock: port business is done ashore (SPEC 4.2). */
export function goAshore(s: GameState): void {
  expect(applyCommand(s, { c: 'man', who: CAPTAIN, station: 'lock' })).toBe(true);
  for (let i = 0; i < 5000 && !ashore(s); i++) step(s);
  expect(ashore(s)).toBe(true);
}
