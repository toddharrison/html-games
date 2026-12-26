import type { HoldStretchDef } from '../../content/behaviors';
import { BOATS } from '../../content/tuning';
import { riverRun, stretchAt, wreckBetween } from '../boat';
import type { Enemy } from '../entities';
import type { World } from '../world';
import type { Goal } from './nav';

/**
 * A boat that holds a stretch of the river (SPEC §W4, the gunboat; `HoldStretchDef`): the deep water
 * between two bars, which is all the water it has. It waits where it was put until the hull comes
 * up, then goes down the river beside it, mid-channel, for as long as its stretch and its speed
 * allow, and stops at the end of its stretch as the hull goes on. While the hull is in the river, or
 * over it on a bridge, it holds where it is: it does not move off for a hull that wades out to it.
 * Its place is worked out from where it is and where the hull is: it keeps no memory, and makes no draw.
 */
export function holdStretch(e: Enemy, d: HoldStretchDef, w: World, _dt: number): Goal | null {
  const t = w.terrain;
  const ts = t.tileSize;
  // No stretch under it (a lake the dev lever put it on): it stays where it is.
  const stretch = stretchAt(t, Math.floor(e.x / ts));
  if (!stretch) return null;
  const head = (stretch[0] + BOATS.stretch.margin + 0.5) * ts;
  const end = (stretch[1] - BOATS.stretch.margin + 0.5) * ts;
  const b = w.behemoth;
  if (t.speedAt(b.x, b.y, 'shallowDraft') > 0) return null;
  const beside = b.x + d.lead;
  // Never back up the river, but toward a hull that has stopped for good.
  const x = Math.max(w.lastStand ? Math.min(head, e.x) : e.x, Math.min(beside, end));
  // Waiting, or at the end of its stretch, it lies still: a unit is made with the hull's way on it, which
  // would swing its stern to the hull; at rest it keeps the bow it was made with toward the hull coming on.
  if (x === e.x) {
    e.vx = 0;
    e.vy = 0;
    return null;
  }
  const run = riverRun(t, e.def, Math.floor(x / ts));
  if (!run) return null;
  const y = ((run[0] + run[1] + 1) / 2) * ts;
  // A span fallen into its stretch between it and its place: it keeps to its own side of the wreckage while it blocks.
  if (wreckBetween(w, e.x, e.y, x, y) >= 0) return null;
  // Beside a hull under way its place moves with the hull; at the end of its stretch it is a place to stop at.
  return { x, y, mode: beside < end ? 'pace' : 'arrive' };
}
