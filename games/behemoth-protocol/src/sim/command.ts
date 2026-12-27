import { ENEMIES, type EnemyId } from '../content/enemies';
import type { Gen } from '../content/upgrades';
import type { Enemy } from './entities';
import { inFrame } from './frame';
import { Rng, hashSeed } from './rng';
import { spawnEnemy } from './enemies';
import { ashore, keptAshore, landNear } from './banks';
import { rollGen } from './spawner';
import type { World } from './world';

/**
 * The command jeep (SPEC §7.13; its numbers are `EnemyDef.command`): an unarmed jeep whose armed
 * units within its radius reload faster. Here: which units it commands, how much faster, and putting
 * one down behind its units (a post's, a wave's). Where it drives is its behavior (`commander`,
 * sim/ai/command.ts). No random draws but a wave's own roll: a battle's other rolls are the same with
 * it in, and a unit commanded draws what it would draw anyway (its reload's jitter on `w.rng`, as
 * ever), only counting it down faster.
 */

/** The salts of the jeep's own streams: each post's (with the post's index), and each alert wave's (with the wave's number). */
export const JEEP_SALT = { posts: 0xc0e1, waves: 0xc0e2 };

/** Whether a kind is one a jeep commands: armed (a gun of its own or a turret), and not a jeep. A train's kinds are never in a mix. */
export function commandsKind(id: EnemyId): boolean {
  const d = ENEMIES[id];
  return !d.command && (d.weapon !== null || (d.turrets?.length ?? 0) > 0);
}

/** Whether a unit is one a jeep commands: alive, armed, not a train's (the Monolith is no unit), not riding an APC's deck. */
export function commandable(e: Enemy): boolean {
  return e.alive && !e.train && e.ai.carrier === undefined && !e.def.command && (e.weapon !== null || e.guns.length > 0);
}

/** The jeeps commanding now: alive, not stunned, on screen and on the field. */
export function commanders(w: World): Enemy[] {
  return w.enemies.filter((j) => j.def.command && j.alive && !j.stunned && inFrame(w.frame, j) && j.y >= 0 && j.y <= w.terrain.height);
}

/** The jeep commanding a unit (the first of `jeeps` within its radius of it), or null. Two don't add up. */
export function commandedBy(jeeps: readonly Enemy[], e: Enemy): Enemy | null {
  if (!commandable(e)) return null;
  return jeeps.find((j) => Math.hypot(j.x - e.x, j.y - e.y) <= j.def.command!.radius) ?? null;
}

/** How fast a unit's reload counts down this step: 1 / (1 − the cut) commanded (`commandedBy` of `jeeps`), else 1. */
export function reloadPace(jeeps: readonly Enemy[], e: Enemy): number {
  const j = jeeps.length > 0 ? commandedBy(jeeps, e) : null;
  return j ? 1 / (1 - j.def.command!.cut) : 1;
}

/**
 * What the jeeps give the units round them this step (SPEC §7.13; from `stepEnemies`, the kind's row
 * in sim/unitKinds.ts): asked once, before any unit is stepped, it gathers the jeeps at work then
 * (`commanders`), and what it returns is any unit's reload pace under them (`reloadPace`) for the
 * rest of the step.
 */
export function pacing(w: World): (e: Enemy) => number {
  const jeeps = commanders(w);
  return (e) => reloadPace(jeeps, e);
}

/** A command jeep's command ends with it (SPEC §7.13): called on the banner and the radio. From `destroyEnemy`, the last thing a kill does. */
export function commandEnds(w: World, e: Enemy): void {
  w.events.push({ type: 'commandLost', id: e.id, x: e.x, y: e.y });
}

/** Whether a unit is commanded now. */
export function commanded(w: World, e: Enemy): boolean {
  return commandedBy(commanders(w), e) !== null;
}

/**
 * A jeep put down behind `units` (a post's, a wave's unit; at least one): `back` beyond their middle
 * on the line from the hull, or across that line a step at a time either way, on ground it drives on
 * (a ford too); else at their middle the same way; else where the first of them stands. So a post or
 * a wave that pays for one always fields it. On a river battle it cannot cross the channel, so every
 * place it is put is on the land side (`ashore`, sim/banks.ts), and in place of where the first of them
 * stands (a post of boats alone: on the water) it is on the land nearest their middle (`landNear`).
 * `gen`: its generation (SPEC §8.2a; missing, Gen 1).
 */
export function placeJeep(w: World, units: readonly { x: number; y: number }[], gen?: Gen): Enemy {
  const def = ENEMIES.commandJeep;
  const d = def.behavior;
  const back = d.kind === 'commander' ? d.back : 0;
  const b = w.behemoth;
  const t = w.terrain;
  const cx = units.reduce((s, u) => s + u.x, 0) / units.length;
  const cy = units.reduce((s, u) => s + u.y, 0) / units.length;
  const dist = Math.hypot(cx - b.x, cy - b.y) || 1;
  const ux = (cx - b.x) / dist;
  const uy = (cy - b.y) / dist;
  const ashoreOnly = keptAshore(t, def);
  for (const along of [back, 0]) {
    for (const k of [0, 1, -1, 2, -2]) {
      const x = cx + ux * along - uy * k * back * 0.5;
      const y = cy + uy * along + ux * k * back * 0.5;
      if (y >= def.radius && y <= t.height - def.radius && t.speedAt(x, y, def.mobility) > 0 && (!ashoreOnly || ashore(t, def, x, y))) return spawnEnemy(w, def.id, x, y, gen);
    }
  }
  const at = (ashoreOnly && landNear(t, def, cx, cy)) || units[0]!;
  return spawnEnemy(w, def.id, at.x, at.y, gen);
}

/**
 * A unit an alert wave sent: the wave's first that a jeep would command rolls once for one, at
 * `CommandDef.wave` × the jeep's weight in the battle's mix, on a stream of the wave's own (so a
 * battle that buys none draws as it did), if there's `room` (threat) for it and no live jeep already
 * reaches the unit. Put down behind the unit, its generation rolled on the waves' stream (SPEC §8.2a).
 * Returns the jeep bought, for the wave to pay.
 */
export function waveJeep(w: World, unit: Enemy, room: number): Enemy | null {
  const def = ENEMIES.commandJeep;
  const odds = (w.mix[def.id] ?? 0) * def.command!.wave;
  const a = w.encounter.alert;
  if (odds <= 0 || a.jeep === a.wave || room < def.threat || !commandable(unit)) return null;
  if (w.enemies.some((j) => j.alive && j.def.command && Math.hypot(j.x - unit.x, j.y - unit.y) <= j.def.command.radius)) return null;
  a.jeep = a.wave;
  return new Rng(hashSeed(w.seed, JEEP_SALT.waves, a.wave)).chance(odds) ? placeJeep(w, [unit], rollGen(w.gens, def.id, room)) : null;
}
