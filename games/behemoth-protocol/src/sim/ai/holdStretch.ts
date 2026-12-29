import type { HoldStretchDef } from '../../content/behaviors';
import { riverRun, wreckBetween } from '../boat';
import type { Enemy } from '../entities';
import type { World } from '../world';
import type { Goal } from './nav';

/**
 * A boat made in a stretch of the river's deep water (SPEC §W4, the gunboat; `HoldStretchDef`). It
 * waits where it was put until the hull comes up, then goes down the river beside it, mid-channel,
 * and on after it over the fords and shoals (slowed there by the terrain, `BOATS.shallows`) for as
 * long as it is in the battle. On deep water it is a little faster than a hull at cruise, so it
 * keeps its place beside it; over a bar, or with the hull on its surge, it falls behind, and once
 * far enough behind the view it is dropped as any unit is. It never goes back up the river but
 * toward a hull stopped for its last stand. While the hull is in the river, or over it on a bridge,
 * it holds where it is: it does not move off for a hull that wades out to it. Its place is worked
 * out from where it is and where the hull is: it keeps no memory, and makes no draw.
 */
export function holdStretch(e: Enemy, d: HoldStretchDef, w: World, _dt: number): Goal | null {
  const t = w.terrain;
  const b = w.behemoth;
  if (t.speedAt(b.x, b.y, 'shallowDraft') > 0) return null;
  const beside = b.x + d.lead;
  // Never back up the river, but toward a hull that has stopped for good.
  const x = w.lastStand ? beside : Math.max(e.x, beside);
  // Waiting, it lies still: a unit is made with the hull's way on it, which would swing its stern to the
  // hull; at rest it keeps the bow it was made with toward the hull coming on.
  if (x === e.x) {
    e.vx = 0;
    e.vy = 0;
    return null;
  }
  // Mid-channel where there is deep water; over a ford or a shoal, the middle of the river. No river
  // there (a lake the dev lever put it on, on a battle with no river): it stays where it is.
  const col = Math.floor(x / t.tileSize);
  const run = riverRun(t, e.def, col, true) ?? riverRun(t, e.def, col);
  if (!run) return null;
  const y = ((run[0] + run[1] + 1) / 2) * t.tileSize;
  // A span fallen into the river between it and its place: it keeps to its own side of the wreckage while it blocks.
  if (wreckBetween(w, e.x, e.y, x, y) >= 0) return null;
  // Beside a hull under way its place moves with the hull.
  return { x, y, mode: 'pace' };
}
