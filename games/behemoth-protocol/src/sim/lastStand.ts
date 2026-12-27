import { ENEMIES, type EnemyDef, type WaveSide } from '../content/enemies';
import { enemyAt } from '../content/enemyGens';
import { LAST_STAND } from '../content/tuning';
import { joinSiege, leaveSiege } from './ai/besiege';
import { revealRadius } from './behemoth';
import { spawnEnemy } from './enemies';
import { frameRight } from './frame';
import { drawUnit, entryPoint, liveThreat, mobileMix, rollGen } from './spawner';
import type { World } from './world';

/**
 * The Immobilized last stand (SPEC §5.1). When the treads give out, the camera stops, every unit
 * on the map converges (`besiege`), the frame eases to center the hull, and the defenders and alert clock
 * give way to escalating waves from every side, each sooner after the last (`waveInterval`). The Behemoth can
 * still fire everything, but nothing ends this except the reactor going up. In a Pursuit there is
 * none while the Monolith lives: it reaches the stopped hull and rolls over it.
 */

export interface LastStandState {
  /** Seconds since the Behemoth was Immobilized. */
  time: number;
  /** Waves sent so far. */
  wave: number;
  /** Seconds until the next wave. */
  nextWave: number;
}

/** Starts the last stand once the Behemoth is Immobilized, then sends the waves. */
export function stepLastStand(w: World, dt: number): void {
  const b = w.behemoth;
  if (b.destroyed) return;
  if (!w.lastStand) {
    if (!b.immobilized) return;
    // A Pursuit (SPEC §4.4): no last stand while the Monolith lives. It rolls over the stopped hull instead (`sim/monolith.ts`).
    if (w.monolith?.alive) return;
    w.lastStand = { time: 0, wave: 0, nextWave: LAST_STAND.firstWave };
    for (const e of w.enemies) if (e.alive) joinSiege(e, w);
    w.events.push({ type: 'lastStand' });
  }
  const ls = w.lastStand;
  ls.time += dt;
  ls.nextWave -= dt;
  if (ls.nextWave > 0) return;
  ls.wave++;
  ls.nextWave = waveInterval(ls.wave);
  const count = sendWave(w, waveBudget(ls.wave));
  w.events.push({ type: 'wave', wave: ls.wave, units: count });
}

/**
 * The drones got the treads turning again (SPEC §5.1): the waves stop, the camera follows the hull
 * again, the alert clock picks up where it stopped, and the besiegers go back to their usual behaviors.
 */
export function endLastStand(w: World): void {
  if (!w.lastStand) return;
  w.lastStand = null;
  for (const e of w.enemies) if (e.alive) leaveSiege(e, w);
}


/** Seconds from a given wave (1-based) to the next: each gap a share of the one before, down to a floor. */
export function waveInterval(wave: number): number {
  return Math.max(LAST_STAND.minInterval, LAST_STAND.interval * LAST_STAND.intervalRatio ** (wave - 1));
}

/** Threat a given wave brings (1-based). */
export function waveBudget(wave: number): number {
  return LAST_STAND.budget + LAST_STAND.budgetGrowth * (wave - 1);
}

/**
 * Spawns up to `budget` threat from the battle's mix (the defenders' doctrine), within the
 * live-threat ceiling, each unit's generation rolled on the waves' stream as it comes (SPEC §8.2a) and
 * paid at it. Returns units spawned.
 */
function sendWave(w: World, budget: number): number {
  let live = liveThreat(w);
  let count = 0;
  // Fixed positions don't come in waves: a battery is only ever found dug in.
  const mix = mobileMix(w.mix);
  // A few extra tries cover placements that come up empty.
  for (let tries = 0; tries < 40 && budget > 0; tries++) {
    const id = drawUnit(w.rng, mix, Math.min(budget, LAST_STAND.maxThreat - live), w.rareRng, w.regimentRng);
    if (!id) break;
    const def = ENEMIES[id];
    const at = wavePlacement(w, def);
    if (!at) continue;
    const gen = rollGen(w.gens, id, Math.min(budget, LAST_STAND.maxThreat - live));
    spawnEnemy(w, id, at.x, at.y, gen);
    const cost = enemyAt(id, gen).threat;
    budget -= cost;
    live += cost;
    count++;
  }
  return count;
}

/**
 * Troops infiltrate: they turn up already dug into concealing cover on screen, beyond the sensor
 * reveal radius, so they're hidden when they arrive (or come in from a side if there's no such
 * cover). Vehicles drive in from every side: beyond the top or bottom of the frame, or across
 * either edge of the field.
 */
export function wavePlacement(w: World, def: EnemyDef): { x: number; y: number } | null {
  if (def.canHide) {
    const spot = infiltrationSpot(w, def);
    if (spot) return spot;
  }
  const sides = Object.keys(LAST_STAND.sides) as WaveSide[];
  return entryPoint(w, def, w.rng.weighted(sides, (s) => LAST_STAND.sides[s])!);
}

function infiltrationSpot(w: World, def: EnemyDef): { x: number; y: number } | null {
  const t = w.terrain;
  const b = w.behemoth;
  const ts = t.tileSize;
  const minDist = revealRadius(b) + def.radius + LAST_STAND.infiltrateMargin;
  const c0 = Math.floor(w.frame.left / ts);
  const c1 = Math.floor(frameRight(w.frame) / ts);
  const tiles: { x: number; y: number }[] = [];
  for (let c = c0; c <= c1; c++) {
    for (let r = 0; r < t.rows; r++) {
      const x = (c + 0.5) * ts;
      const y = (r + 0.5) * ts;
      if (t.concealsAt(x, y) && Math.hypot(x - b.x, y - b.y) > minDist) tiles.push({ x, y });
    }
  }
  return tiles.length > 0 ? w.rng.pick(tiles) : null;
}
