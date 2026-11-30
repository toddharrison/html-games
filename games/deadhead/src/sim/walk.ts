// Walking (SPEC 9.1): each step a person covers walking pace x the step's length along their path. At
// lapse pace a step is a minute, so a walk inside the ship ends within the step and its time is spent
// out of what the step would have given the task (SPEC 4.3).

import { woundedPercent } from './wounds.ts';
import { WALK_MM_PER_DS } from '../content/tuning.ts';
import { EVA } from '../content/upkeep.ts';
import { isOutside, type Plan } from './deck.ts';
import { findPath, moveCost } from './path.ts';
import type { GameState, Node, Walker } from './state.ts';

/** Send a person to `to`. A person between two tiles finishes the move they are in first. False if there is no way. */
export function sendTo(plan: Plan, p: Walker, to: Node, out = false): boolean {
  const mid = p.along > 0 && p.path.length > 0;
  const from = mid ? p.path[0]! : p.at;
  // Someone already outside can only come back in by the outside way.
  const rest = findPath(plan, from, to, out || isOutside(plan, from));
  if (!rest) return false;
  p.path = mid ? [from, ...rest] : rest;
  if (p.path.length === 0) p.along = 0;
  return true;
}

/** Stop walking at the next tile. */
export function halt(p: Walker): void {
  p.path = p.along > 0 && p.path.length > 0 ? [p.path[0]!] : [];
}

/**
 * Walk `dt` ds. Returns the ds left over once the path is done (0 if still walking). On EVA in flight (`eva`),
 * outside steps are slower; `slow` percent is a wound's (SPEC 11.5): the time a tile takes.
 */
export function walk(p: Walker, dt: number, plan?: Plan, eva = false, slow = 100): number {
  if (p.path.length === 0) return dt;
  let budget = Math.floor((dt * WALK_MM_PER_DS * 100) / slow);
  while (budget > 0 && p.path.length > 0) {
    const next = p.path[0]!;
    const base = moveCost(p.at, next, plan);
    const need = (eva && plan && (isOutside(plan, p.at) || isOutside(plan, next)) ? Math.floor((base * EVA.walkPercent) / 100) : base) - p.along;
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
  return p.path.length > 0 ? 0 : Math.floor((budget * slow) / (100 * WALK_MM_PER_DS));
}

/** Every person walks, in ID order. Returns each person's leftover ds, by position in `s.people`. */
export function walkStep(s: GameState, dt: number, plan?: Plan): number[] {
  const eva = s.flight !== null;
  return s.people.map((p) => walk(p, dt, plan, eva, woundedPercent(p)));
}
