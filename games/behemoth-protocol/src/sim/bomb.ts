import { hullBox } from './behemoth';
import { destroyEnemy } from './enemies';
import type { Enemy } from './entities';
import { distanceToBox } from './math';
import type { World } from './world';

/**
 * The bomb truck (SPEC §7.4, `EnemyDef.bomb`): a truck that drives at the hull and goes up against
 * it. Here: what the enemy step asks of it (the kind's row in sim/unitKinds.ts). Its run is its
 * behavior's (`charge`, sim/ai/charge.ts), the blast it leaves however it dies is `destroyEnemy`'s
 * (sim/enemies.ts), and what the bomb does to a hull it touches is `stepHazards`' (sim/hazards.ts).
 */

/**
 * A bomb truck that reaches the hull goes up against it (a moving hull runs it down first, in
 * collision.ts; this catches one driving into a stopped or slower hull, which it stops against
 * at its own radius, so a little slack). From `stepEnemies`, after the truck has moved: returns
 * whether it went up, which ends its step.
 */
export function againstHull(w: World, e: Enemy): boolean {
  if (distanceToBox(hullBox(w.behemoth), e.x, e.y) <= e.def.radius + 1) {
    destroyEnemy(w, e, 'crushed');
    return true;
  }
  return false;
}
