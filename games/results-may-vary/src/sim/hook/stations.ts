// Where the hook's work is done: the workbench and the console (fixtures), the test chamber (a room). "At" a
// station is `ScientistState.at`, set by the scientist when standing at its use cell and cleared on moving away.
//
// Station work runs on ticks the scientist is there (SPEC 7.3): hurt or unrested, every time is half as long again
// (work goes on two ticks in three); stooped (the driven body's `crawl`: too tall for the room, SPEC 7.1), half as
// long again too, and both at once multiply (four ticks in nine); badly hurt or worse, it doesn't go on at all.

import type { FixtureKind } from '../../content/fixtures.ts';
import { harmState } from '../harm.ts';
import type { GameState } from '../state.ts';
import type { Fixture, Room } from '../world.ts';

function fixtureOf(s: GameState, kind: FixtureKind): Fixture | null {
  return s.fixtures.find((f) => f.kind === kind) ?? null;
}

/** Is the scientist at the station of this kind? */
export function stationAt(s: GameState, kind: 'workbench' | 'console'): boolean {
  const f = fixtureOf(s, kind);
  return f !== null && s.scientist.at === f.id;
}

export function chamberRoom(s: GameState): Room | null {
  return s.rooms.find((r) => r.kind === 'chamber') ?? null;
}

/** Does station work go on this tick, by the scientist's state (see the header)? */
export function worksThisTick(s: GameState): boolean {
  const me = s.bodies[s.scientist.body]!;
  const st = harmState(me);
  if (st === 'badly' || st === 'down' || st === 'dead') return false;
  const slow = st === 'hurt' || s.clock.unrested;
  // Each slowing makes every time half as long again; both at once, both apply (2.25 times): 4 ticks in 9.
  return (!slow || s.tick % 3 !== 2) && (!me.crawl || Math.floor(s.tick / 3) % 3 !== 2);
}
