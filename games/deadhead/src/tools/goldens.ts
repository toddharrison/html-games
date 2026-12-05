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
    // airlock, where the cargo is signed for and its receipt signed into the shoebox. The captain, never relieved at the helm, drops asleep on the way and sleeps
    // through the docking. The run is on the preset form, so its sector is the default 200 years.
    name: 'first job at the helm',
    seed: 'golden-1',
    ticks: 3789,
    to: 5,
    commands: [
      { at: 0, cmd: { c: 'speed', speed: 2 } },
      { at: 0, cmd: { c: 'plot', to: 5, burn: 'cruise' } },
      { at: 0, cmd: { c: 'depart', who: 1, to: 5 } },
      { at: 47, cmd: { c: 'pace', pace: 'lapse' } },
      { at: 1282, cmd: { c: 'pause', on: false } },
      { at: 1282, cmd: { c: 'repair', who: 1, component: 'drive' } },
      { at: 2273, cmd: { c: 'man', who: 1, station: 'helm' } },
      { at: 2485, cmd: { c: 'pace', pace: 'lapse' } },
      { at: 3785, cmd: { c: 'declare', goods: ['metals'], answer: 'comply' } },
      { at: 3787, cmd: { c: 'man', who: 1, station: 'lock' } },
      { at: 3788, cmd: { c: 'signDelivery' } },
    ],
    stateHash: 'e8ab3791',
  },
  {
    // The same trip left to the autopilot: the captain walks to the mess once she is under way.
    name: 'first job on the autopilot',
    seed: 'golden-1',
    ticks: 4475,
    to: 5,
    commands: [
      { at: 0, cmd: { c: 'speed', speed: 2 } },
      { at: 0, cmd: { c: 'plot', to: 5, burn: 'cruise' } },
      { at: 0, cmd: { c: 'depart', who: 1, to: 5 } },
      { at: 47, cmd: { c: 'walk', who: 1, to: { deck: 0, x: 10, y: 14 } } },
      { at: 47, cmd: { c: 'pace', pace: 'lapse' } },
      { at: 1393, cmd: { c: 'pause', on: false } },
      { at: 1393, cmd: { c: 'repair', who: 1, component: 'drive' } },
      { at: 2406, cmd: { c: 'pace', pace: 'lapse' } },
      { at: 3787, cmd: { c: 'declare', goods: ['metals'], answer: 'comply' } },
      { at: 4254, cmd: { c: 'man', who: 1, station: 'lock' } },
      { at: 4474, cmd: { c: 'signDelivery' } },
    ],
    stateHash: '90c7e51c',
  },
];

export function runGolden(g: Golden): { state: GameState; stateHash: string } {
  const state = replay(g.seed, g.commands, g.ticks);
  return { state, stateHash: hashValue(state) };
}
