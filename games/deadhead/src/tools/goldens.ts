// Golden replays (SPEC 17.4): a seed and a recorded command list, run to a tick, must give this state
// hash. When a change to the sim moves a hash on purpose, the test prints the new one: check the change is
// meant, then paste it here. The command lists were recorded from `playFirstFlight` (tools/firstFlight.ts).

import { hashValue } from '../sim/hash.ts';
import type { GameState, Recorded } from '../sim/state.ts';
import { replay } from '../sim/step.ts';

export interface Golden {
  name: string;
  seed: string;
  ticks: number;
  /** The port she should end docked at. */
  to: number;
  commands: Recorded[];
  stateHash: string;
}

export const GOLDENS: Golden[] = [
  {
    // Cast off at the helm for the nearest port, lapse, the drive's fault, walk down and repair it, back to
    // the helm, lapse to the dock. The run is on the preset form, so its sector is the default 200 years.
    name: 'first flight at the helm',
    seed: 'golden-1',
    ticks: 2307,
    to: 4,
    commands: [
      { at: 0, cmd: { c: 'speed', speed: 2 } },
      { at: 0, cmd: { c: 'depart', who: 1, to: 4 } },
      { at: 80, cmd: { c: 'pace', pace: 'lapse' } },
      { at: 455, cmd: { c: 'pause', on: false } },
      { at: 455, cmd: { c: 'repair', who: 1, component: 'drive' } },
      { at: 1679, cmd: { c: 'man', who: 1, station: 'helm' } },
      { at: 1903, cmd: { c: 'pace', pace: 'lapse' } },
    ],
    stateHash: '9e648655',
  },
  {
    // The same trip left to the autopilot: the captain walks to the galley once she is under way.
    name: 'first flight on the autopilot',
    seed: 'golden-1',
    ticks: 2065,
    to: 4,
    commands: [
      { at: 0, cmd: { c: 'speed', speed: 2 } },
      { at: 0, cmd: { c: 'depart', who: 1, to: 4 } },
      { at: 80, cmd: { c: 'walk', who: 1, to: { deck: 0, x: 7, y: 22 } } },
      { at: 80, cmd: { c: 'pace', pace: 'lapse' } },
      { at: 492, cmd: { c: 'pause', on: false } },
      { at: 492, cmd: { c: 'repair', who: 1, component: 'drive' } },
      { at: 1619, cmd: { c: 'pace', pace: 'lapse' } },
    ],
    stateHash: '2d67f086',
  },
];

export function runGolden(g: Golden): { state: GameState; stateHash: string } {
  const state = replay(g.seed, g.commands, g.ticks);
  return { state, stateHash: hashValue(state) };
}
