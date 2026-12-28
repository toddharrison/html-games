import { isWet } from '../content/terrain';
import { ENEMIES, type EnemyDef, type Served } from '../content/enemies';
import type { Gen } from '../content/upgrades';
import { enemyCanSee } from './conditions';
import { spawnEnemy } from './enemies';
import { ashore, keptAshore } from './banks';
import type { Enemy } from './entities';
import { inFrame } from './frame';
import { Rng, hashSeed } from './rng';
import { rollGen } from './spawner';
import { legged } from './strider';
import type { World } from './world';

/**
 * The mobile radar (SPEC §7.8): an unarmed truck that holds a track on the hull while it has a line
 * to it, so the guns it serves (`EnemyDef.radar`) shoot straighter. Its jammer is the convoy hauler's
 * (`EnemyDef.ecm`, `jam` in projectiles.ts), and where it drives is its behavior (`spotter`,
 * sim/ai/radar.ts). Here: the track, what it does for a gun, and putting one down beside a gun.
 */

/**
 * A mobile radar's memory (`AiMemory.radar`): it holds a track on the hull this step (`track`); and
 * where it stands, off the point it keeps to (`spot`): the gun it serves (`of`, its id), or its place
 * by the hull (`of` 0). Made by whichever writes first: `placeRadar` as it is put down beside a gun,
 * `stepRadars`, or its behavior (`spotter`, sim/ai/radar.ts). A unit with no block holds no track.
 */
export interface RadarState {
  track?: boolean;
  spot?: { dx: number; dy: number; of: number };
}

/** Whether the hull is in a clear line from (x, y), as direct fire needs one: rock, buildings, and walls break it (woods don't stop a round, so they don't); a hull up on legs is seen over low cover. */
export function lineToHull(w: World, x: number, y: number): boolean {
  const b = w.behemoth;
  return !w.terrain.lineBlocked(x, y, b.x, b.y, legged(b));
}

/**
 * Whether a radar holds a track now: alive, not stunned, on screen, and seeing the hull, by the rules
 * a unit opens fire by (a clear line, and in the dark or a squall within the enemy's sight). None once
 * the hull is destroyed or has extracted. A scrambler takes its lock by the same rule (`stepScramblers`, sim/scrambler.ts).
 */
export function holds(w: World, e: Enemy): boolean {
  if (!e.alive || e.stunned || w.behemoth.destroyed || w.extractedAt !== null) return false;
  if (!inFrame(w.frame, e) || e.y < 0 || e.y > w.terrain.height) return false;
  return enemyCanSee(w, e) && lineToHull(w, e.x, e.y);
}

/** Each radar's track this step (`AiMemory.radar.track`), and a `radarTrack` event as one gains it. Stepped with the enemy frozen too: the dish still looks. */
export function stepRadars(w: World): void {
  for (const e of w.enemies) {
    if (!e.def.radar) continue;
    const track = holds(w, e);
    if (track && !e.ai.radar?.track) {
      w.events.push({ type: 'radarTrack', id: e.id, x: e.x, y: e.y, ...(w.radarTracked ? {} : { first: true as const }) });
      w.radarTracked = true;
    }
    (e.ai.radar ??= {}).track = track;
  }
}

/**
 * What a track does for this unit's fire just now: its kind's entry in a radar's `serves`, if a live
 * radar holding a track is within that radar's `reach` of it; else null. Several radars don't add up.
 * Asked of any unit as a round leaves its gun (from `fireRound`, the kind's row in sim/unitKinds.ts).
 */
export function served(w: World, e: Enemy): Served | null {
  for (const r of w.enemies) {
    const radar = r.def.radar;
    const s = radar?.serves[e.def.id];
    if (s && r.alive && r.ai.radar?.track && Math.hypot(r.x - e.x, r.y - e.y) <= radar!.reach) return s;
  }
  return null;
}

/** For the art: each radar holding a track, the dish (the unit's middle), and the point on the hull its trace runs to (the hull's middle). */
export function radarTracks(w: World): { id: number; x: number; y: number; tx: number; ty: number }[] {
  const b = w.behemoth;
  return w.enemies.filter((e) => e.alive && e.ai.radar?.track).map((e) => ({ id: e.id, x: e.x, y: e.y, tx: b.x, ty: b.y }));
}

/** Whether a unit at (x, y) is on ground a radar drives on, inside the field, out of the water. */
export function radarGround(w: World, def: EnemyDef, x: number, y: number): boolean {
  const t = w.terrain;
  if (y < def.radius || y > t.height - def.radius) return false;
  const tile = t.tileAt(x, y);
  return t.speedAt(x, y, def.mobility) > 0 && !(tile && isWet(tile.mat));
}

/**
 * Spots `park` round a gun, nearest first to the side away from the hull's line (as offsets from it):
 * where a radar parks by it (`spotter`), the first with ground under it and a line to the hull.
 */
export function parkSpots(w: World, gun: { x: number; y: number }, park: number): { dx: number; dy: number }[] {
  const away = gun.y >= w.behemoth.y ? Math.PI / 2 : -Math.PI / 2;
  return [0, 1, -1, 2, -2, 3, -3, 4].map((k) => ({ dx: Math.cos(away + (k * Math.PI) / 4) * park, dy: Math.sin(away + (k * Math.PI) / 4) * park }));
}

/**
 * A radar put down beside a gun it serves (a post's, a wave's, the dev lever's): where it would park, a
 * line to the hull if it can. Null with no ground round the gun. On a river battle it cannot cross the
 * channel, so only a spot on the land side counts (`ashore`, sim/banks.ts). `gen`: its generation (SPEC §8.2a; missing, Gen 1).
 */
export function placeRadar(w: World, gun: Enemy, gen?: Gen): Enemy | null {
  const def = ENEMIES.mobileRadar;
  const b = def.behavior;
  const park = b.kind === 'spotter' ? b.park : 0;
  const ashoreOnly = keptAshore(w.terrain, def);
  const spots = parkSpots(w, gun, park).filter((s) => radarGround(w, def, gun.x + s.dx, gun.y + s.dy) && (!ashoreOnly || ashore(w.terrain, def, gun.x + s.dx, gun.y + s.dy)));
  const s = spots.find((o) => lineToHull(w, gun.x + o.dx, gun.y + o.dy)) ?? spots[0];
  if (!s) return null;
  const e = spawnEnemy(w, def.id, gun.x + s.dx, gun.y + s.dy, gen);
  e.vx = 0;
  (e.ai.radar ??= {}).spot = { ...s, of: gun.id };
  return e;
}

/**
 * A gun an alert wave sent: one it serves buys a radar beside it at `RadarDef.wave` × the radar's
 * weight in the battle's mix (rolled on a stream of the gun's own, so a battle that buys none draws
 * as it did), if there's `room` (threat) for it and no live radar already serves it. Returns the
 * radar bought, its generation rolled on the waves' stream (SPEC §8.2a), for the wave to pay.
 */
export function waveRadar(w: World, gun: Enemy, room: number): Enemy | null {
  const def = ENEMIES.mobileRadar;
  const radar = def.radar!;
  const odds = (w.mix[def.id] ?? 0) * radar.wave;
  if (odds <= 0 || !radar.serves[gun.def.id] || room < def.threat) return null;
  if (w.enemies.some((r) => r.alive && r.def.radar && Math.hypot(r.x - gun.x, r.y - gun.y) <= r.def.radar.reach)) return null;
  if (!new Rng(hashSeed(w.seed, 0x4ad1, gun.id)).chance(odds)) return null;
  return placeRadar(w, gun, rollGen(w.gens, def.id, room));
}
