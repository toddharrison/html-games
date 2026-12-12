// The whole game as plain JSON (SPEC 18.3): no classes, Sets, or Maps; entities in id order. A run is its `Setup`
// and its record of `Recorded` commands (SPEC 18.5); `replay` in sim/step.ts plays one from the other.

import type { Body } from './body.ts';
import type { ClockState } from './clock.ts';
import type { Command } from './commands.ts';
import type { HookState, Known } from './hook/types.ts';
import type { Laws } from './laws.ts';
import type { Noise } from './noise.ts';
import type { Streams } from './rng.ts';
import type { ScientistState } from './scientist.ts';
import type { Fixture, Room, World } from './world.ts';

/** The grant application (SPEC 4.4): the reference number is the seed. */
export interface Setup {
  seed: string;
  /** As typed; blank means a name is generated. */
  applicant: string;
}

/**
 * How a run ended (SPEC 4.6), at this tick: the scientist killed, or fled (until the escape craft is built, the
 * application withdrawn from the notebook's inside cover: the `withdraw` command, provisional, Q65).
 */
export type Ending = { kind: 'killed' | 'fled'; tick: number };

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
  /**
   * In id order. Body 0 is always the scientist's own body. The body the player drives is `scientist.body`, the
   * one holding the scientist's mind (`mind === 0`): body 0, unless swapped (sim/body.ts `mind`).
   */
  bodies: Body[];
  scientist: ScientistState;
  hook: HookState;
  /** The deal. render/ and ui/ never read it. */
  laws: Laws;
  /** The notebook: what has been observed. */
  known: Known;
  /** The tick of the last incident; 0 at the start. */
  incidentAt: number;
  /** The sounds made this tick, emptied at the start of every step (sim/noise.ts). */
  noises: Noise[];
  /** How the run ended, or null while it goes on. */
  ending: Ending | null;
  /**
   * The dev panel's cheats on this run, in the order made (tools/cheats.ts); absent on a run with none, which is
   * the mark: a run with any is dev-touched. Kept here so the save carries them. Nothing in sim/ reads it.
   */
  cheats?: Cheated[];
}

/**
 * A cheat as made (dev server only): it changed state as no command may, so it is never in the record. Made at tick
 * `at`, after `after` recorded commands. The cheat itself is tools/cheats.ts's `Cheat`.
 */
export interface Cheated {
  at: number;
  after: number;
  cheat: { k: string };
}

/** A command applied at the boundary before tick `at + 1` (when `s.tick === at`). */
export interface Recorded {
  at: number;
  cmd: Command;
}
