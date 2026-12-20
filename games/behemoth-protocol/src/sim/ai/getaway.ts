import type { GetawayDef } from '../../content/behaviors';
import type { Enemy } from '../entities';
import type { World } from '../world';
import type { Goal } from './nav';

/**
 * A getaway (SPEC §7.9, the mobile command post; `GetawayDef`): it stays put until it pulls out
 * (`AiMemory.running`, set by `stepObjective`), then drives for a point `lookAhead` up the guaranteed
 * lane at `pace` × the hull's rated cruise, leaving the route there to `navigate` (fords, bridges,
 * the way round a town). No random draws.
 */
export function getaway(e: Enemy, d: GetawayDef, w: World): Goal | null {
  if (!e.ai.running) return null;
  const x = e.x + d.lookAhead;
  const y = Math.min(w.terrain.height - e.def.radius, Math.max(e.def.radius, w.terrain.laneY(x)));
  return { x, y, mode: 'speed', speed: Math.min(e.def.maxSpeed, d.pace * w.behemoth.chassis.speed.cruise), brake: true };
}
