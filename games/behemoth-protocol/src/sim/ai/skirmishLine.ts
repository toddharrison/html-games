import type { SkirmishLineDef } from '../../content/behaviors';
import { STEER } from '../../content/tuning';
import { hullWidth } from '../behemoth';
import type { Enemy } from '../entities';
import { clamp } from '../math';
import { coverNear } from '../regiment';
import { inTrench } from '../trenches';
import type { World } from '../world';
import type { Goal } from './nav';

/** A rush ends once he is this near where it was going (a little past `goTo`'s stop, so the push of the others can't hold him short). */
const ARRIVED = STEER.arrived + 1;
/** A place nearer than this to where he stands is where he stands: he holds on. */
const IN_PLACE = 6;
/** Scattering, he goes past at most this many riflemen already standing where he would (each a `gap` farther out). */
const SCATTER_PAST = 4;

/**
 * A rifleman of an infantry regiment's skirmish line (SPEC §7.12, `SkirmishLineDef`): fanned out from
 * the pack the regiment arrived in, he holds where he stands and fires; after each spell of it, out of place, he rushes a short way toward his place
 * (`AiMemory.rushing`: no fire on the way), into cover there if there is any, and holds again. In the
 * hull's path ahead of it, he scatters out of it at once. He never closes on the hull to board it or
 * charge it: his place is off its path. In a trench he holds it (SPEC §4.5 "Trenches"): no rush, and
 * no scattering, since nothing of the hull's crushes him there; passed, he is left behind in it.
 */
export function skirmishLine(e: Enemy, d: SkirmishLineDef, w: World, dt: number): Goal {
  const ai = e.ai;
  // Holds where he stands for a spell, firing.
  const hold = () => {
    ai.rushing = false;
    ai.anchor = { x: e.x, y: e.y };
    ai.retargetIn = w.rng.range(...d.hold);
  };
  // Fanning out of the pack (`fanOut`): to his place in the line, at the pace that gets him there as
  // the others get to theirs; there (or out of time), he holds and fires as the line does.
  const fan = ai.fan;
  if (fan && (w.time >= fan.until || Math.hypot(fan.x - e.x, fan.y - e.y) <= ARRIVED)) {
    delete ai.fan;
    hold();
  }
  const dug = inTrench(w, e);
  const away = dug ? null : scatter(e, d, w);
  if (away) {
    ai.rushing = true;
    ai.anchor = away;
    ai.retargetIn = d.rushTime;
    return { x: away.x, y: away.y, mode: 'arrive' };
  }
  if (ai.fan) {
    ai.rushing = true;
    return { x: ai.fan.x, y: ai.fan.y, mode: 'speed', speed: Math.min(e.def.maxSpeed, Math.hypot(ai.fan.x - e.x, ai.fan.y - e.y) / (ai.fan.until - w.time)) };
  }
  if (!ai.anchor) {
    ai.anchor = { x: e.x, y: e.y };
    ai.rushing = false;
  }
  ai.retargetIn -= dt;
  if (ai.rushing) {
    if (ai.retargetIn <= 0 || Math.hypot(ai.anchor.x - e.x, ai.anchor.y - e.y) <= ARRIVED) {
      hold();
    }
  } else if (ai.retargetIn <= 0) {
    const to = dug ? null : bound(e, d, w);
    ai.retargetIn = to ? d.rushTime : w.rng.range(...d.hold);
    if (to) {
      ai.anchor = to;
      ai.rushing = true;
    }
  }
  return { x: ai.anchor.x, y: ai.anchor.y, mode: 'arrive' };
}

/**
 * Where his next rush ends, or null if he is in place. His place: on his side of the hull's path,
 * `laneClear` beyond its side and no more than `stand` × his reach off it, no more than `ahead` in
 * front of its middle and within that reach of it; behind it, as far forward as he can get. The rush
 * goes `rush` at most toward it, and ends in cover within `cover` of that if there is any.
 */
function bound(e: Enemy, d: SkirmishLineDef, w: World): { x: number; y: number } | null {
  const b = w.behemoth;
  const reach = e.def.fireRange * d.stand;
  const side = Math.sign(e.y - b.y) || e.ai.orbitDir;
  const near = hullWidth(b) / 2 + d.laneClear;
  const lat = clamp(Math.abs(e.y - b.y), near, Math.max(near, reach));
  const along = e.x - b.x;
  const most = Math.min(d.ahead, Math.sqrt(Math.max(0, reach * reach - lat * lat)));
  const px = b.x + Math.min(along < 0 ? along + d.rush : along, most);
  const py = clamp(b.y + side * lat, e.def.radius, w.terrain.height - e.def.radius);
  const dx = px - e.x;
  const dy = py - e.y;
  const dist = Math.hypot(dx, dy);
  if (dist < IN_PLACE) return null;
  const k = Math.min(1, d.rush / dist);
  const to = { x: e.x + dx * k, y: e.y + dy * k };
  return coverNear(w, to.x, to.y, d.cover, (x, y) => Math.abs(y - b.y) >= near && w.terrain.speedAt(x, y, e.def.mobility) > 0) ?? to;
}

/**
 * Out of the hull's lane: if he is in it (nearer where its line will be when it gets to him than
 * `laneClear` beyond its side: in its path, or where a mate getting out of its path needs to go),
 * ahead of its tail and no more than `warn` seconds of its travel ahead of its nose, the spot half a
 * `gap` beyond the lane and `laneClear` ahead of him, on his side if there is ground there and on the
 * other if there is only ground there. Null if he isn't in its way.
 */
function scatter(e: Enemy, d: SkirmishLineDef, w: World): { x: number; y: number } | null {
  const b = w.behemoth;
  if (b.destroyed) return null;
  const length = b.chassis.length;
  const before = e.x - (b.x + length / 2);
  if (e.x < b.x - length / 2 || before > Math.max(0, b.vx) * d.warn + e.def.radius) return null;
  const y = b.y + b.vy * (Math.max(0, before) / Math.max(1, b.vx));
  const lane = hullWidth(b) / 2 + d.laneClear;
  if (Math.abs(e.y - y) >= lane) return null;
  const gap = e.def.regiment?.gap ?? 0;
  const out = lane + gap / 2;
  const r = e.def.radius;
  const room = (s: number) => {
    const at = y + s * out;
    return at >= r && at <= w.terrain.height - r && w.terrain.speedAt(e.x, at, e.def.mobility) > 0;
  };
  let side = Math.sign(e.y - y) || e.ai.orbitDir;
  if (!room(side) && room(-side)) side = -side;
  // Away from the treads as well as out of their way (so a rifleman beside him in the line is passed,
  // not run into), and past any already standing there, so the line's spacing doesn't hold him in the path.
  const x = e.x + d.laneClear;
  let to = y + side * out;
  for (let k = 0; k < SCATTER_PAST && w.enemies.some((o) => o !== e && o.alive && o.def.regiment && Math.hypot(o.x - x, o.y - to) < gap); k++) to += side * gap;
  return { x, y: clamp(to, r, w.terrain.height - r) };
}
