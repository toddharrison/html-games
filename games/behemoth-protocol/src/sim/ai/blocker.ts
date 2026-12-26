import type { BlockerDef } from '../../content/behaviors';
import type { Enemy } from '../entities';
import type { World } from '../world';
import type { Goal } from './nav';
import { tailX } from './steer';

/**
 * Blocker (the Hedgehog, `BlockerDef`): while the hull's nose is short of it, it makes for the hull's
 * line where the hull will be when it reaches the blocker's place along the field, and stops there;
 * once the nose has reached it, it plods after the hull's tail flat out. The hull is no obstacle to
 * it either way (`contact`): it is run down where it sits, or passed and left behind.
 */
export function blocker(e: Enemy, d: BlockerDef, w: World, _dt: number): Goal {
  const b = w.behemoth;
  if (e.x > b.x + b.chassis.length / 2) {
    const t = Math.min(d.lead, (e.x - b.x) / Math.max(1, b.vx));
    return { x: e.x, y: b.y + b.vy * t, mode: 'arrive', contact: true };
  }
  return { x: tailX(b), y: b.y, mode: 'speed', contact: true };
}
