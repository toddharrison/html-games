import { aloft, type Enemy } from '../../sim/entities';
import { clamp } from '../../sim/math';
import { revealed } from '../reveal';

/**
 * Jump troops as drawn (SPEC §7.7; the textures are `makeJumpTroops` in render/oldPictures/placeholder.ts): each soldier
 * on its own, standing on its shadow on the ground, and in the air risen off it, a little larger, its
 * jets flaring. Height is `altitude(e)` (0 on the ground, 1 at the top of a leap), so the figure is
 * always drawn where the sim has it and only its shadow moves off: point defense's line, a hunter's
 * rounds, and the hit flash all land on the figure.
 */

/**
 * A soldier in the air is drawn over the hull (its root, 5) and boarders on it (5.6), since a leap
 * can carry it over the hull; under the night's and a storm's veil (5.8), so it is lit as the hull is
 * (past sight it is hidden like any unit); and under the drones (7), so a hunter is seen over it.
 */
export const AIR_DEPTH = 5.7;

/**
 * The look's numbers. `shadow`: the figure's own silhouette, dark, turned as it is: where it sits from
 * the figure (game px, screen space: down and to the right, as the drones' and the buildings' fall) on
 * the ground and at the top of a leap, its depth on the ground (just under the units, 3) and in the
 * air (over the hull, with its drones' shadows), its alpha, and how much it shrinks at the top.
 * `apexScale`: the figure at the top of a leap. `flicker`: seconds a jet frame is held.
 */
export const JUMP_LOOK = {
  shadow: { ground: { x: 1, y: 1 }, top: { x: 7, y: 10 }, depth: { ground: 2.95, air: 5.2 }, alpha: 0.5, shrink: 0.2 },
  apexScale: 1.35,
  flicker: 0.06,
};

/** A soldier's markers (its off-screen arrow, a lock bracket) while it is in the air, where nothing of the hull's but point defense reaches it. */
const MARKER_DIM = 0.35;

/** How a jump trooper is drawn now: its frame, its scale and depth; its shadow's offset (game px), scale, and depth. */
export interface JumpLook {
  key: string;
  scale: number;
  depth: number;
  shadow: { x: number; y: number; scale: number; depth: number };
}

/** `up`: in the air (`aloft`); `height`: `altitude` (0–1); `clock`: the view's seconds, for the jets' flicker. */
export function jumpLook(up: boolean, height: number, clock: number): JumpLook {
  const h = up ? clamp(height, 0, 1) : 0;
  const { ground, top, depth, shrink } = JUMP_LOOK.shadow;
  const shadow = { x: ground.x + (top.x - ground.x) * h, y: ground.y + (top.y - ground.y) * h, scale: 1 - shrink * h, depth: up ? depth.air : depth.ground };
  if (!up) return { key: 'jt_ground', scale: 1, depth: 3, shadow };
  const frame = Math.floor(clock / JUMP_LOOK.flicker) % 2 === 0 ? 'a' : 'b';
  return { key: `jt_air_${frame}`, scale: 1 + (JUMP_LOOK.apexScale - 1) * h, depth: AIR_DEPTH, shadow };
}

/** How strongly a unit's markers (its off-screen arrow, a lock bracket) are drawn: as much as the unit is (render/reveal.ts), dimmed while it is in the air. */
export function markerAlpha(e: Enemy): number {
  return (aloft(e) ? MARKER_DIM : 1) * revealed(e);
}
