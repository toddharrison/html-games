import { ENEMIES, type EnemyId } from '../content/enemies';
import { enemyAt, enemyGenOf } from '../content/enemyGens';
import { CHASER } from '../content/tuning';
import { mobile, speedLimits, type PlayerCommand } from './behemoth';
import { spawnEnemy } from './enemies';
import { ashore, keptAshore } from './banks';
import type { Enemy } from './entities';
import { hashSeed, Rng } from './rng';
import type { World } from './world';

/**
 * The siege tank that catches a braking hull (SPEC §7.14; `CHASER` has the numbers). A battle keeps
 * a count of seconds on the brake: it rises while the brake is held, falls while the hull rolls at
 * its present cruise or faster, and holds between. Full, a warning goes up naming the kind, and a
 * tank of it drives on behind the hull `CHASER.warning` s later: an ordinary unit of its kind but
 * for its role (a stalker's hold behind the tail), its pace (held under the hull's cruise), and that
 * it is outside the threat budget (`Enemy.chaser`). Left behind out of the frame it is gone and the
 * count is half full; killed, the count empties and the next fill is shorter. One at a time: while
 * one is warned of or on the field the count stands still. Never in a Pursuit, after extraction, or
 * in the last stand (one already on the field stays and fights there).
 *
 * Until the count fills it draws nothing and touches nothing but itself, so a battle where it never
 * fills plays as it did without it. Its own draws (where the tank enters, its kind) are on a stream
 * of its own off the battle seed.
 */

export interface ChaserState {
  /** Switched off for this battle (`?chaser=off`, a test's world); `CHASER.on` false switches it off everywhere. */
  off: boolean;
  /** Seconds on the brake toward `fillTime`. */
  count: number;
  /** The fill from empty before any kill (`?chaser=short`); null: `CHASER.fill`. */
  base: number | null;
  /** Tanks killed since the battle (or the endless run's last supply line) began: each shortens the fill. */
  kills: number;
  /** A warning up: the kind coming and the seconds until it drives on; null with none. */
  warning: { kind: EnemyId; left: number } | null;
  /** The tank on the field (unit `id`) and the seconds it has been wholly out of the frame; null with none. */
  tank: { id: number; unseen: number } | null;
  /** Where it enters and what kind it is. */
  rng: Rng;
}

export function createChaser(seed: number): ChaserState {
  return { off: false, count: 0, base: null, kills: 0, warning: null, tank: null, rng: new Rng(hashSeed(seed, 0xb4a3)) };
}

/** Seconds on the brake that fill the count now: the base, three quarters of it after each kill, never under the floor (or the base, if that is shorter). */
export function fillTime(c: ChaserState): number {
  const base = c.base ?? CHASER.fill;
  return Math.max(Math.min(CHASER.floor, base), base * CHASER.shrink ** c.kills);
}

/** The count's step and the tank's, after everything else has moved and fired (`stepWorld`, before the dead are cleared). */
export function stepChaser(w: World, cmd: PlayerCommand, dt: number): void {
  const c = w.chaser;
  if (c.tank) followTank(w, c, dt);
  const b = w.behemoth;
  if (c.off || !CHASER.on || w.monolith || b.destroyed) return;
  if (c.warning) {
    // No new tank once extracted or in the last stand: a warning under way then is called off.
    if (w.lastStand || w.extractedAt !== null) c.warning = null;
    else if ((c.warning.left -= dt) <= 0) arrive(w, c);
    return;
  }
  if (c.tank || w.lastStand || w.extractedAt !== null || !mobile(b)) return;
  if (cmd.throttle < 0) c.count += dt;
  else if (b.vx >= speedLimits(b).cruise * CHASER.atCruise) c.count = Math.max(0, c.count - CHASER.fall * dt);
  if (c.count >= fillTime(c)) warn(w);
}

/** The count full: the warning goes up, naming the kind (the first a siege tank; from the first kill on, an even draw). */
export function warn(w: World, kind?: EnemyId): void {
  const c = w.chaser;
  const k = kind ?? (c.kills > 0 ? c.rng.pick(CHASER.kinds) : CHASER.first);
  c.warning = { kind: k, left: CHASER.warning };
  w.events.push({ type: 'chaserWarning', enemy: k });
}

/** An empty count and no escalation, as a new battle starts: an endless run's supply line (SPEC §3.2). A warning up, or a tank on the field, stays. */
export function resetChaser(w: World): void {
  w.chaser.count = 0;
  w.chaser.kills = 0;
}

/** The tank drives on at the frame's foot behind the hull, front toward it; with no ground for it there, it tries again next step. */
function arrive(w: World, c: ChaserState): void {
  const kind = c.warning!.kind;
  const at = entry(w, kind);
  if (!at) return;
  const b = w.behemoth;
  const e = spawnEnemy(w, kind, at.x, at.y);
  e.chaser = true;
  e.role = CHASER.role;
  // Its hold is rolled from the role's band on its first step, not the kind's own.
  e.ai.retargetIn = 0;
  pace(w, e);
  e.vx = Math.min(b.vx, e.def.maxSpeed);
  e.heading = 0;
  c.warning = null;
  c.tank = { id: e.id, unseen: 0 };
  w.events.push({ type: 'chaserArrived', id: e.id, enemy: kind, x: e.x, y: e.y });
}

/**
 * Where it drives on: `CHASER.enterBelow` below the frame's foot, on ground it can drive, as near
 * the hull's line as there is some, a tile at a time out to either side (the first side drawn). On a
 * river battle it cannot cross the channel, so only the land side counts (`ashore`, sim/banks.ts).
 */
function entry(w: World, kind: EnemyId): { x: number; y: number } | null {
  const t = w.terrain;
  const def = ENEMIES[kind];
  const x = w.frame.left - CHASER.enterBelow;
  const lo = def.radius + 4;
  const hi = t.height - def.radius - 4;
  const side = w.chaser.rng.sign();
  const ashoreOnly = keptAshore(t, def);
  for (let k = 0; k * t.tileSize <= t.height; k++) {
    for (const s of k === 0 ? [1] : [side, -side]) {
      const y = w.behemoth.y + s * k * t.tileSize;
      if (y < lo || y > hi) continue;
      if (t.speedAt(x, y, def.mobility) > 0 && (!ashoreOnly || ashore(t, def, x, y))) return { x, y };
    }
  }
  return null;
}

/**
 * Its kind's def with the top speed held to `CHASER.pace` × the hull's present cruise (its own where
 * that is less), so every way it moves keeps to it, and the role's inset from the frame's foot in place
 * of its kind's (which is for holding ahead). Remade each step from `ENEMIES` (at its generation,
 * `enemyAt`), so the dev console's edits to its kind reach it. With the hull stopped (the last stand) it has its own speed.
 */
function pace(w: World, e: Enemy): void {
  const own = enemyAt(e.def.id, enemyGenOf(e.def));
  const b = w.behemoth;
  const maxSpeed = mobile(b) ? Math.min(own.maxSpeed, CHASER.pace * speedLimits(b).cruise) : own.maxSpeed;
  e.def = { ...own, maxSpeed, behavior: { ...own.behavior, rearInset: CHASER.role.rearInset } };
}

/** The tank on the field: dead, it was killed (the reprieve, and the next sooner); out of the frame long enough, or far enough, it is left behind. */
function followTank(w: World, c: ChaserState, dt: number): void {
  const tank = c.tank!;
  const e = w.enemies.find((u) => u.id === tank.id);
  if (!e) {
    // Taken off the field by something else (it never should be): as if left behind, with no event.
    c.tank = null;
    c.count = CHASER.restart * fillTime(c);
    return;
  }
  if (!e.alive) {
    c.tank = null;
    c.count = 0;
    c.kills++;
    w.events.push({ type: 'chaserGone', id: e.id, enemy: e.def.id, how: 'killed' });
    return;
  }
  pace(w, e);
  // In the last stand it stays and fights, however the frame moves.
  if (w.lastStand) return;
  const f = w.frame;
  tank.unseen = e.x + e.def.radius < f.left ? tank.unseen + dt : 0;
  if (tank.unseen < CHASER.goneAfter && e.x > f.left - CHASER.dropAt) return;
  // Gone: off the field with no salvage and no kill (`stepWorld` clears it with the dead).
  e.alive = false;
  c.tank = null;
  c.count = CHASER.restart * fillTime(c);
  w.events.push({ type: 'chaserGone', id: e.id, enemy: e.def.id, how: 'left' });
}
