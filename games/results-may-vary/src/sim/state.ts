// The whole game as plain JSON (SPEC 18.3): no classes, Sets, or Maps; entities in id order. A run is its `Setup`
// and its record of `Recorded` commands (SPEC 18.5); `replay` in sim/step.ts plays one from the other.

import type { Body } from './body.ts';
import type { ClockState } from './clock.ts';
import type { Command } from './commands.ts';
import type { HookState, Known } from './hook/types.ts';
import type { Laws } from './laws.ts';
import type { Streams } from './rng.ts';
import type { ScientistState } from './scientist.ts';
import type { Fixture, Room, World } from './world.ts';

/** The grant application (SPEC 4.4): the reference number is the seed. */
export interface Setup {
  seed: string;
  /** As typed; blank means a name is generated. */
  applicant: string;
}

export interface GameState {
  setup: Setup;
  /** The applicant's name as used: as typed, or generated. */
  applicant: string;
  tick: number;
  clock: ClockState;
  rng: Streams;
  world: World;
  rooms: Room[];
  fixtures: Fixture[];
  /** In id order; body 0 is the scientist. */
  bodies: Body[];
  scientist: ScientistState;
  hook: HookState;
  /** The deal. render/ and ui/ never read it. */
  laws: Laws;
  /** The notebook: what has been observed. */
  known: Known;
  /** The tick of the last incident; 0 at the start. */
  incidentAt: number;
}

/** A command applied at the boundary before tick `at + 1` (when `s.tick === at`). */
export interface Recorded {
  at: number;
  cmd: Command;
}
