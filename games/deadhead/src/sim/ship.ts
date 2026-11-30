// Components, condition, and bands (SPEC 8.3, 8.4). What a weakened part does is in sim/upkeep.ts.

import type { ComponentId } from '../content/ships/format.ts';
import { BANDS, CONDITION_POINT, type Band } from '../content/tuning.ts';
import type { ComponentState, GameState } from './state.ts';

export function part(s: GameState, id: ComponentId): ComponentState {
  const c = s.ship.components.find((x) => x.id === id);
  if (!c) throw new Error(`no component ${id}`);
  return c;
}

/** Whole points of condition, 0-100. */
export function points(units: number): number {
  return Math.floor(units / CONDITION_POINT);
}

export function band(units: number): Band {
  const p = points(units);
  let out: Band = 'dead';
  for (const b of BANDS) if (p >= b.from) out = b.band;
  return out;
}

/** Lower a component's condition by `units`, not below 0. */
export function wear(c: ComponentState, units: number): void {
  c.condition = Math.max(0, c.condition - units);
}

