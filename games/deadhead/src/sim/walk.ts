// Walking (SPEC 9.1): each step a person covers walking pace x the step's length along their path. At
// lapse pace a step is a minute, so a walk inside the ship ends within the step and its time is spent
// out of what the step would have given the task (SPEC 4.3).

import { WALK_MM_PER_DS } from '../content/tuning.ts';
import type { Plan } from './deck.ts';
import { findPath, moveCost } from './path.ts';
import type { GameState, Node, Person } from './state.ts';

/** Send a person to `to`. A person between two tiles finishes the move they are in first. False if there is no way. */
export function sendTo(plan: Plan, p: Person, to: Node): boolean {
  const mid = p.along > 0 && p.path.length > 0;
  const from = mid ? p.path[0]! : p.at;
  const rest = findPath(plan, from, to);
  if (!rest) return false;
  p.path = mid ? [from, ...rest] : rest;
  if (p.path.length === 0) p.along = 0;
  return true;
}

/** Stop walking at the next tile. */
export function halt(p: Person): void {
  p.path = p.along > 0 && p.path.length > 0 ? [p.path[0]!] : [];
}

/** Walk `dt` ds. Returns the ds left over once the path is done (0 if still walking). */
export function walk(p: Person, dt: number): number {
  let budget = dt * WALK_MM_PER_DS;
  while (budget > 0 && p.path.length > 0) {
    const next = p.path[0]!;
    const need = moveCost(p.at, next) - p.along;
    if (budget >= need) {
      budget -= need;
      p.at = next;
      p.along = 0;
      p.path.shift();
    } else {
      p.along += budget;
      budget = 0;
    }
  }
  return p.path.length > 0 ? 0 : Math.floor(budget / WALK_MM_PER_DS);
}

/** Every person walks, in ID order. Returns each person's leftover ds, by position in `s.people`. */
export function walkStep(s: GameState, dt: number): number[] {
  return s.people.map((p) => walk(p, dt));
}
