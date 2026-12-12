// Drawing the cutaway (SPEC 19.1, 19.2): each frame, from the state, in layers from the rock out. Drawing never
// feeds back into the state. Each layer is its own file with the same arguments; this calls them in order.

import type { GameState } from '../sim/state.ts';
import { drawBodies } from './bodies.ts';
import type { Screen, View } from './camera.ts';
import { drawEffects } from './effects.ts';
import { drawFixtures } from './fixtures.ts';
import { drawHeld } from './held.ts';
import { drawOverlay } from './overlay.ts';
import { drawRooms } from './rooms.ts';
import { drawTerrain } from './terrain.ts';

export interface Frame {
  /** How far into the next tick, 0 to 1, for drawing between ticks. */
  alpha: number;
  /** Real milliseconds, for animation only. */
  now: number;
  /** Hold every animation (still screenshots). */
  still: boolean;
  /** The cell under the pointer, or null. */
  hover: { x: number; y: number } | null;
}

export function drawWorld(ctx: CanvasRenderingContext2D, s: GameState, view: View, screen: Screen, frame: Frame): void {
  ctx.clearRect(0, 0, screen.w, screen.h);
  drawTerrain(ctx, s, view, screen, frame);
  drawRooms(ctx, s, view, screen, frame);
  drawHeld(ctx, s, view, screen, frame);
  drawFixtures(ctx, s, view, screen, frame);
  drawBodies(ctx, s, view, screen, frame);
  drawEffects(ctx, s, view, screen, frame);
  drawOverlay(ctx, s, view, screen, frame);
}
