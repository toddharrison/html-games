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
    // The first job (SPEC 4.5): plot the course for the contract's port, cast off at the helm, lapse, the drive's
    // fault, walk down by the racks for a spare and repair it, back to the helm, lapse to the dock, customs (the declaration signed
    // with everything ticked, and the inspectors who look at a new master's first cargo), and ashore through the
    // airlock, where the cargo is signed for and its receipt signed into the shoebox. The captain, never relieved at the helm, comes in worn out.
    // The run is on the preset form, so its sector is the default 200 years.
    name: 'first job at the helm',
    seed: 'golden-1',
    ticks: 4448,
    to: 0,
    commands: [
      { at: 0, cmd: { c: 'speed', speed: 2 } },
      { at: 0, cmd: { c: 'plot', to: 0, burn: 'cruise' } },
      { at: 0, cmd: { c: 'depart', who: 1, to: 0 } },
      { at: 47, cmd: { c: 'pace', pace: 'lapse' } },
      { at: 1256, cmd: { c: 'pause', on: false } },
      { at: 1256, cmd: { c: 'repair', who: 1, component: 'drive' } },
      { at: 2247, cmd: { c: 'man', who: 1, station: 'helm' } },
      { at: 2459, cmd: { c: 'pace', pace: 'lapse' } },
      { at: 3791, cmd: { c: 'declare', goods: ['metals'], answer: 'comply' } },
      { at: 4324, cmd: { c: 'man', who: 1, station: 'lock' } },
      { at: 4448, cmd: { c: 'signDelivery' } },
    ],
    stateHash: '4602ffdc',
  },
  {
    // The same trip left to the autopilot: the captain walks to the mess once she is under way, drops asleep
    // where she stands on the approach, and is woken by coming in (SPEC 10.6).
    name: 'first job on the autopilot',
    seed: 'golden-1',
    ticks: 4545,
    to: 0,
    commands: [
      { at: 0, cmd: { c: 'speed', speed: 2 } },
      { at: 0, cmd: { c: 'plot', to: 0, burn: 'cruise' } },
      { at: 0, cmd: { c: 'depart', who: 1, to: 0 } },
      { at: 47, cmd: { c: 'walk', who: 1, to: { deck: 0, x: 10, y: 14 } } },
      { at: 47, cmd: { c: 'pace', pace: 'lapse' } },
      { at: 1364, cmd: { c: 'pause', on: false } },
      { at: 1364, cmd: { c: 'repair', who: 1, component: 'drive' } },
      { at: 2377, cmd: { c: 'pace', pace: 'lapse' } },
      { at: 3792, cmd: { c: 'declare', goods: ['metals'], answer: 'comply' } },
      { at: 4325, cmd: { c: 'man', who: 1, station: 'lock' } },
      { at: 4545, cmd: { c: 'signDelivery' } },
    ],
    stateHash: 'eb2f83e2',
  },
];

export function runGolden(g: Golden): { state: GameState; stateHash: string } {
  const state = replay(g.seed, g.commands, g.ticks);
  return { state, stateHash: hashValue(state) };
}
