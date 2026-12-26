import type { AlongsideDef } from '../../content/behaviors';
import { hullWidth } from '../behemoth';
import type { Enemy } from '../entities';
import type { World } from '../world';
import type { Goal } from './nav';
import { inFrame } from './steer';

/**
 * Alongside (the Scorcher, `AlongsideDef`): with its main gun's reload all but up, or a burst being
 * laid or fired, it runs in to its place alongside the hull on the flank it is on and holds there;
 * otherwise it sheers off wide on that flank while the gun recovers. It keeps no memory: the gun's
 * own clock says which. Every point moves with the hull and is kept in view.
 */
export function alongside(e: Enemy, d: AlongsideDef, w: World, _dt: number): Goal {
  const b = w.behemoth;
  const side = e.y < b.y ? -1 : 1;
  const flank = hullWidth(b) / 2;
  if (e.cooldown <= d.ready || e.windup > 0 || e.salvoLeft > 0) {
    const p = inFrame(e, w, b.x + d.abeam, b.y + side * (flank + d.gap));
    // Out on its flank, the hull is no obstacle to the last of its run in; on the hull's line (astern or ahead) it goes round.
    return { x: p.x, y: p.y, mode: 'pace', contact: Math.abs(e.y - b.y) > flank };
  }
  const p = inFrame(e, w, b.x - d.back, b.y + side * (flank + d.out));
  return { x: p.x, y: p.y, mode: 'pace' };
}
