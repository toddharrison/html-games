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
    ticks: 1903,
    to: 4,
    commands: [
      { at: 0, cmd: { c: 'speed', speed: 2 } },
      { at: 0, cmd: { c: 'depart', who: 1, to: 4 } },
      { at: 47, cmd: { c: 'pace', pace: 'lapse' } },
      { at: 542, cmd: { c: 'pause', on: false } },
      { at: 542, cmd: { c: 'repair', who: 1, component: 'drive' } },
      { at: 1210, cmd: { c: 'man', who: 1, station: 'helm' } },
      { at: 1378, cmd: { c: 'pace', pace: 'lapse' } },
    ],
    stateHash: '4d167150',
  },
  {
    // The same trip left to the autopilot: the captain walks to the mess once she is under way.
    name: 'first flight on the autopilot',
    seed: 'golden-1',
    ticks: 1790,
    to: 4,
    commands: [
      { at: 0, cmd: { c: 'speed', speed: 2 } },
      { at: 0, cmd: { c: 'depart', who: 1, to: 4 } },
      { at: 47, cmd: { c: 'walk', who: 1, to: { deck: 0, x: 10, y: 14 } } },
      { at: 47, cmd: { c: 'pace', pace: 'lapse' } },
      { at: 579, cmd: { c: 'pause', on: false } },
      { at: 579, cmd: { c: 'repair', who: 1, component: 'drive' } },
      { at: 1224, cmd: { c: 'pace', pace: 'lapse' } },
    ],
    stateHash: '8546bdf4',
  },
];

export function runGolden(g: Golden): { state: GameState; stateHash: string } {
  const state = replay(g.seed, g.commands, g.ticks);
  return { state, stateHash: hashValue(state) };
}
