// The light this turn (SPEC 9.1, 13.7): every lit flame, in a hand or on the floor, and the level's own glows, through
// the light package's field. Worked out from the state, never kept in it.

import { lightField, type LightField, type LightSource, visibleFrom } from '@html-games/light';
import { FLAMES, SEE } from '../content/light.ts';
import { ITEMS } from '../content/items.ts';
import { glowSources, lightGrid } from './deep/light.ts';
import type { GameState } from './state.ts';

export interface Flame extends LightSource {
  item: number;
  kind: keyof typeof FLAMES;
}

/** Every flame burning: where it is (a held one where its holder stands), its power and reach. */
export function flames(s: GameState): Flame[] {
  const out: Flame[] = [];
  for (const it of s.items) {
    const f = ITEMS[it.kind] as { flame?: keyof typeof FLAMES };
    if (!it.lit || !f.flame) continue;
    const at = it.at.on === 'floor' ? it.at : s.bodies[it.at.body]!;
    const k = FLAMES[f.flame];
    out.push({ item: it.id, kind: f.flame, x: at.x, y: at.y, power: k.power, radius: k.radius });
  }
  return out;
}

/** The light field this turn. */
export function fieldOf(s: GameState): LightField {
  return lightField(lightGrid(s.level), [...flames(s), ...glowSources(s.level)]);
}

/** The tiles in a body's line of sight, lit or not: 1 in sight, 0 behind rock. Symmetric, as light is. */
export function sightOf(s: GameState, body: number): Uint8Array {
  const b = s.bodies[body]!;
  return visibleFrom(lightGrid(s.level), b.x, b.y, s.level.w + s.level.h);
}

/** Can a body see this tile: is it lit, with no rock between? (SPEC 2.2: nothing is known outside a light.) */
export function seen(field: LightField, sight: Uint8Array, i: number): boolean {
  return sight[i] === 1 && field.total[i]! >= SEE;
}
