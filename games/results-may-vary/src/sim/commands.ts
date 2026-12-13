// Commands (SPEC 18.5): the only way anything outside the sim changes the game. Plain data, applied at a tick
// boundary; one that can't be carried out is refused, changes nothing, and isn't recorded. Each goes to its owner.

import { applyClock } from './clock.ts';
import { applyHook } from './hook/index.ts';
import type { Build, Fill } from './hook/types.ts';
import { applyScientist } from './scientist.ts';
import type { GameState } from './state.ts';

export type Command =
  /** A walk key held: west (-1) or east (1). */
  | { c: 'move'; dir: -1 | 1 }
  /** A climb key held: up (-1) or down (1). */
  | { c: 'climb'; dir: -1 | 1 }
  /** The keys let go. */
  | { c: 'stop' }
  /** Walk to a cell by the shortest way, then use fixture `use` if given. */
  | { c: 'goto'; x: number; y: number; use?: number }
  /** Use a fixture; without one, what is in front. */
  | { c: 'use'; fixture?: number }
  | { c: 'speed'; n: 1 | 2 | 4 }
  /**
   * Close the case at the workbench: the whole arrangement, checked in the sim, and the fills made at the tools while
   * it was out (they land at once, their time added to the fever's); the fever follows. `device`: that device, in hand
   * or lying on the bench, opened again and closed as arranged now (it keeps its number, page, tallies, and flaws).
   */
  | { c: 'build'; build: Build; device?: number; fills?: Fill[] }
  /**
   * Sources filled at the tools, the case put away unclosed: worked at the bench a measure at a time. `device`: the
   * device, in hand or lying on the bench, whose own sources and grip's cell the fills may name.
   */
  | { c: 'fill'; fills: Fill[]; device?: number }
  /** Switch an emitter on or off: the one given, else the one in hand, else one lying in reach. */
  | { c: 'switch'; device?: number }
  /** Take up device `device` (its number) lying on the workbench, into the empty hand. */
  | { c: 'pickup'; device: number }
  /** Set the device in hand down on the workbench. */
  | { c: 'putdown' }
  /** Take device `device` lying on the workbench apart: its pieces back to the stores. */
  | { c: 'dismantle'; device: number }
  /** Take up, into the empty hand, a device lying in reach or a body (a click on it); neither: what is at the feet (G). */
  | { c: 'take'; device?: number; body?: number }
  /** Set down what is in hand where the scientist stands (G). */
  | { c: 'drop' }
  /** Set the device in hand down where device `device` lies in reach, and take that one up. */
  | { c: 'exchange'; device: number }
  /** Turn the carried device's dial to `n`, or one on (R). */
  | { c: 'dial'; n?: 1 | 2 | 3 }
  /** Fire the carried device: at a cell pointed at, at the scientist, or at what is in front (F). */
  | { c: 'fire'; at?: { x: number; y: number } | 'self' }
  | { c: 'mount' }
  | { c: 'unmount' }
  /** Load a body from the rack or the pen, or the one in hand, as the chamber's subject. */
  | { c: 'load'; body: number }
  | { c: 'dose'; n: 1 | 2 | 3 }
  | { c: 'trial' }
  | { c: 'release' }
  /** Open the chamber's door and let the subject out loose: only one that fits neither its rack nor the pen. */
  | { c: 'letOut' }
  /** Withdraw the application (SPEC 4.6, provisional, Q65): the run ends as fled, the escape craft's stand-in. */
  | { c: 'withdraw' };

/** Send a command to its owner. True if it applied. Once the run has ended, every command is refused. */
export function applyCommand(s: GameState, cmd: Command): boolean {
  if (s.ending) return false;
  switch (cmd.c) {
    case 'move':
    case 'climb':
    case 'stop':
    case 'goto':
    case 'use':
      return applyScientist(s, cmd);
    case 'speed':
      return applyClock(s, cmd);
    case 'build':
    case 'fill':
    case 'pickup':
    case 'putdown':
    case 'dismantle':
    case 'switch':
    case 'take':
    case 'drop':
    case 'exchange':
    case 'dial':
    case 'fire':
    case 'mount':
    case 'unmount':
    case 'load':
    case 'dose':
    case 'trial':
    case 'release':
    case 'letOut':
      return applyHook(s, cmd);
    case 'withdraw':
      // As a death ends it (sim/harm.ts): the keys, the walk, and the station let go.
      s.ending = { kind: 'fled', tick: s.tick };
      s.scientist.drive = null;
      s.scientist.walk = null;
      s.scientist.at = null;
      return true;
  }
}
