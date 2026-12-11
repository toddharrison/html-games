// Commands (SPEC 18.5): the only way anything outside the sim changes the game. Plain data, applied at a tick
// boundary; one that can't be carried out is refused, changes nothing, and isn't recorded. Each goes to its owner.

import { applyClock } from './clock.ts';
import { applyHook } from './hook/index.ts';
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
  /** Start a build at the workbench: one core and up to two modifiers, by component kind. */
  | { c: 'build'; core: string; mods: string[] }
  /** Take up device `device` (its number) lying on the workbench, into the empty hand. */
  | { c: 'pickup'; device: number }
  /** Set the device in hand down on the workbench. */
  | { c: 'putdown' }
  | { c: 'recharge' }
  | { c: 'mount' }
  | { c: 'unmount' }
  | { c: 'load'; body: number }
  | { c: 'dose'; n: 1 | 2 | 3 }
  | { c: 'trial' }
  | { c: 'release' };

/** Send a command to its owner. True if it applied. */
export function applyCommand(s: GameState, cmd: Command): boolean {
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
    case 'pickup':
    case 'putdown':
    case 'recharge':
    case 'mount':
    case 'unmount':
    case 'load':
    case 'dose':
    case 'trial':
    case 'release':
      return applyHook(s, cmd);
  }
}
