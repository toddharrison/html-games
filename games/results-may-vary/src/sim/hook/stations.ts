// Where the hook's work is done: the workbench and the console (fixtures), the test chamber (a room). "At" a
// station is `ScientistState.at`, set by the scientist when standing at its use cell and cleared on moving away.

import type { FixtureKind } from '../../content/fixtures.ts';
import type { GameState } from '../state.ts';
import type { Fixture, Room } from '../world.ts';

export function fixtureOf(s: GameState, kind: FixtureKind): Fixture | null {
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
