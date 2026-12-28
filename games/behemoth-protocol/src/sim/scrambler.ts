import { ENEMIES, type EnemyId } from '../content/enemies';
import type { Gen } from '../content/upgrades';
import type { PlayerCommand } from './behemoth';
import { ashore, keptAshore } from './banks';
import { spawnEnemy } from './enemies';
import type { Enemy } from './entities';
import { SIM_DT } from './loop';
import { holds, lineToHull, radarGround } from './radar';
import type { World } from './world';

/**
 * The scrambler (SPEC §7.15): an unarmed truck that takes a lock on the hull by the mobile radar's
 * rules for a track (`holds`, sim/radar.ts), and once the lock has been taken for its warning's time
 * (`ScramblerDef.warning`) without a break, switches the hull's driving inputs for as long as it holds
 * it: surge and brake, left and right. Here: the locks, the switch, and putting one down at a post.
 * Where it drives is the mobile radar's behavior with no gun to park by (`spotter`, sim/ai/radar.ts),
 * which keeps its spot in the radar's block (`AiMemory.radar.spot`). No random draws.
 */

/**
 * A scrambler's memory (`AiMemory.scrambler`): how long it has been taking its lock, unbroken (`lock`,
 * seconds; null while it has no line to the hull), and whether the lock has taken hold (`held`). Made by
 * `stepScramblers` as it first looks; a scrambler with no block has not looked yet and holds nothing.
 */
export interface ScramblerState {
  lock: number | null;
  held: boolean;
}

/**
 * Each scrambler's lock this step, and the switch that follows from them: a `scramblerLocking` as one
 * starts taking its lock (`first` on the battle's first, `World.scramblerLocked`), a `scramblerSwitch`
 * as the controls go from the player's own to switched, a `scramblerRelease` as they come back. A
 * break (no longer `holds`) ends a lock, taken or held, at once; the next is taken from the start.
 * Stepped at the head of the battle's step, before the hull moves, with the enemy frozen too.
 */
export function stepScramblers(w: World): void {
  let holder: Enemy | null = null;
  for (const e of w.enemies) {
    const def = e.def.scrambler;
    if (!def) continue;
    const s = (e.ai.scrambler ??= { lock: null, held: false });
    if (!holds(w, e)) {
      s.lock = null;
      s.held = false;
      continue;
    }
    if (s.lock === null) {
      s.lock = 0;
      w.events.push({ type: 'scramblerLocking', id: e.id, x: e.x, y: e.y, ...(w.scramblerLocked ? {} : { first: true as const }) });
      w.scramblerLocked = true;
    } else s.lock += SIM_DT;
    // (Half a step's allowance: the warning's time is a whole number of steps, and the sum of them may fall a hair short of it.)
    if (s.lock >= def.warning - SIM_DT / 2) {
      s.held = true;
      holder ??= e;
    }
  }
  if (holder && !w.switched) {
    w.switched = true;
    w.events.push({ type: 'scramblerSwitch', id: holder.id, x: holder.x, y: holder.y });
  } else if (!holder && w.switched) {
    w.switched = false;
    w.events.push({ type: 'scramblerRelease' });
  }
}

/** Whether the hull's driving inputs are switched this step: whether any scrambler holds a lock. */
export function controlsSwitched(w: World): boolean {
  return w.switched === true;
}

/**
 * The command as the hull takes it: while switched, surge is brake and brake surge (throttle negated),
 * left is right and right left (steer negated); the aim, the triggers, the auto toggle, jettison, and
 * the final protocol as given. Unswitched, the very command given.
 */
export function drivenCommand(w: World, cmd: PlayerCommand): PlayerCommand {
  if (!w.switched) return cmd;
  return { ...cmd, throttle: (0 - cmd.throttle) as PlayerCommand['throttle'], steer: (0 - cmd.steer) as PlayerCommand['steer'] };
}

/** For the art, the sound, and the autopilot: each live scrambler taking or holding a lock, its middle, the hull's middle (where its line runs to), whether the lock has taken hold, and the share of the warning done (1 once held). */
export function scramblerLocks(w: World): { id: number; x: number; y: number; tx: number; ty: number; held: boolean; progress: number }[] {
  const b = w.behemoth;
  const out: ReturnType<typeof scramblerLocks> = [];
  for (const e of w.enemies) {
    const s = e.ai.scrambler;
    if (!e.alive || !e.def.scrambler || !s || s.lock === null) continue;
    out.push({ id: e.id, x: e.x, y: e.y, tx: b.x, ty: b.y, held: s.held, progress: s.held ? 1 : Math.min(1, s.lock / e.def.scrambler.warning) });
  }
  return out;
}

/**
 * A battle's mix as its waves draw it, `World.mix`: without the scrambler, which only a post buys (its
 * weight is a post's chance, seen by the post planner alone). A mix without one is handed back as it is.
 */
export function withoutScrambler(mix: Partial<Record<EnemyId, number>>): Partial<Record<EnemyId, number>> {
  if (!('scrambler' in mix)) return mix;
  const { scrambler: _, ...rest } = mix;
  return rest;
}

/**
 * A scrambler put down off the hull's line at `x` (a post's line as it is met, or the dev lever's spot):
 * as far off it as it keeps (its spotter's `off`), on the side of `near` (the post's units' middle; the
 * hull's right with none), or else the other, up to 60 either way along it, on ground it drives on, the
 * first with a line to the hull, or else the first. On a river battle, on the land side only. Null with
 * no ground there. `gen`: its generation (SPEC §8.2a; missing, Gen 1).
 */
export function placeScrambler(w: World, x: number, near: readonly { y: number }[], gen?: Gen): Enemy | null {
  const def = ENEMIES.scrambler;
  const b = w.behemoth;
  const off = def.behavior.kind === 'spotter' ? def.behavior.off : 0;
  const side = near.length === 0 || near.reduce((t, u) => t + u.y, 0) / near.length >= b.y ? 1 : -1;
  const ashoreOnly = keptAshore(w.terrain, def);
  const spots = [0, 30, -30, 60, -60]
    .flatMap((dx) => [side, -side].map((s) => ({ x: x + dx, y: b.y + s * off })))
    .filter((p) => radarGround(w, def, p.x, p.y) && (!ashoreOnly || ashore(w.terrain, def, p.x, p.y)));
  const at = spots.find((p) => lineToHull(w, p.x, p.y)) ?? spots[0];
  return at ? spawnEnemy(w, def.id, at.x, at.y, gen) : null;
}
