import { MATERIALS } from '../content/terrain';
import { PURSUIT } from '../content/tuning';
import { applyHit, damageComponent, hitched, mobile, speedLimits, towedFootprint, type BehemothState } from './behemoth';
import { destroyEnemy } from './enemies';
import { TIMER_SLACK } from './loop';
import { clamp } from './math';
import { objectiveLost } from './objective';
import { Rng, hashSeed } from './rng';
import { hitTrailer } from './trailer';
import type { World } from './world';

/**
 * The Monolith (SPEC §4.4 "Pursuit"): the enemy's land fortress, wider than the field, coming on
 * behind the hull for the whole of a Pursuit battle. The sim knows only its prow, a line across the
 * field at `x`: everything behind that line is under it and gone. It is not a unit: it isn't in
 * `World.enemies`, rounds pass it by, and nothing targets it. Guns don't kill it; its command post
 * does (`sim/objective.ts`), and then it destroys itself.
 *
 * - **Its pace** is a share (`PURSUIT.pace`) of the cruise the hull has as the battle begins, read
 *   from the hull's own speed limits (drive wear and load counted), and never changes after: what
 *   costs the hull speed during the battle costs lead.
 * - **The lead** (`pursuitLead`) is the distance from the prow to the rearmost point of the hull, or
 *   of its trailer in tow. It has a **ceiling**: at it the Monolith keeps the hull's own speed.
 * - **Caught** (no lead left): the prow holds at the machine's rear, grinds on it in bites
 *   (`PURSUIT.grind`: the trailer first, then the rear arc and the drive), and shoves the hull on at
 *   its own pace. It never rolls over a hull that can still drive: getting the speed up gets away.
 * - **A hull that can't drive** (Immobilized, or its reactor already going) is rolled over: there's
 *   no last stand while the Monolith lives (`sim/lastStand.ts`). The prow goes on to the hull's
 *   middle and crushes the reactor, and the reactor's own detonation ends it.
 * - **What it rolls over is gone:** units behind the prow drop out of the battle (no kill, no
 *   salvage; the command post counts as lost), jettisoned trailers too, whatever burns or lies on
 *   the ground (fires, their smoke, plasma pools, oil), and the ground is razed (what stands is
 *   knocked down for no salvage, rock is flattened; water, bridges, ice, and anything explosive are
 *   left as they are).
 * - **The frame** makes room for it (`near`): while the prow is in the frame or just under its foot,
 *   the frame gives the rear the room it gives any threat behind the hull (`threatBehind` in
 *   world.ts), so a caught machine has the prow plainly in view. Further off, the frame takes no
 *   notice of it.
 *
 * "Behind" is lower x: the sim assumes no camera.
 */

export interface MonolithState {
  /** The prow's world x (sim +x is forward): everything at a lower x is under it. */
  x: number;
  /** Its own speed (world units/s): fixed as the battle begins, at a share of the hull's cruise then. */
  pace: number;
  /** The most the lead can be (world units): at it the Monolith keeps the hull's speed. Fixed with the pace. */
  ceiling: number;
  /** False once it has destroyed itself (its command post fell): it stands where it stopped, and does nothing more. */
  alive: boolean;
  /** True while the prow is on the hull or its trailer: it grinds and shoves (or, on a hull that can't drive, rolls over). */
  caught: boolean;
  /**
   * True while the prow is in the frame or close under its foot (`PURSUIT.frame`): the frame gives
   * the rear its room. False once it's well out of the frame, and once it has destroyed itself.
   */
  near: boolean;
  /** Seconds until the grind may bite again. */
  grindIn: number;
  /** The last terrain column razed under it. */
  flat: number;
  /** Where a bite lands inside the machine: its own stream, so being caught never shifts the battle's combat draws. */
  rng: Rng;
}

/** The rearmost point (world x) of the turned hull, or of its trailer in tow. */
function rearOf(b: BehemothState): number {
  return towedFootprint(b).x0;
}

/**
 * The Monolith as a Pursuit battle begins: its pace and ceiling from the cruise the hull has now,
 * its prow the starting lead behind the machine. `over`: a practice battle's own starting lead
 * (world units) and pace share.
 */
export function createMonolith(w: World, over: { lead?: number; pace?: number } = {}): MonolithState {
  const b = w.behemoth;
  const cruise = speedLimits(b).cruise;
  const ceiling = PURSUIT.ceiling * cruise;
  const x = rearOf(b) - clamp(over.lead ?? PURSUIT.lead * cruise, 0, ceiling);
  return {
    x,
    pace: (over.pace ?? PURSUIT.pace) * cruise,
    ceiling,
    alive: true,
    caught: false,
    near: false,
    grindIn: 0,
    flat: Math.floor(x / w.terrain.tileSize) - 1,
    rng: new Rng(hashSeed(w.seed, 0x4d07)),
  };
}

/**
 * The lead: the distance from the prow to the rearmost point of the hull, or of its trailer when
 * one is in tow (0 while caught). Null when there is no Monolith, or it has destroyed itself.
 */
export function pursuitLead(w: World): number | null {
  const m = w.monolith;
  return m?.alive ? Math.max(0, rearOf(w.behemoth) - m.x) : null;
}

/** Advances the Monolith one step, after the hull and its trailer have moved. */
export function stepMonolith(w: World, dt: number): void {
  const m = w.monolith;
  if (!m?.alive) return;
  const b = w.behemoth;
  // The battle is over once the hull is out or gone: it comes no further.
  if (b.destroyed || w.extractedAt !== null) {
    m.caught = false;
    return;
  }
  m.grindIn = Math.max(0, m.grindIn - dt);
  const rear = rearOf(b);
  // At the ceiling it keeps the hull's pace.
  m.x = Math.max(m.x + m.pace * dt, rear - m.ceiling);
  m.caught = m.x >= rear;
  if (m.caught) {
    if (mobile(b)) {
      // It holds at the rear of a hull that can still drive, and carries it on.
      m.x = rear;
      b.vx = Math.max(b.vx, m.pace * PURSUIT.shove);
    } else if (m.x >= b.x) {
      // Over a hull that can't: as far as its middle, where the reactor goes under it.
      m.x = b.x;
      damageComponent(b, 'reactor', b.reactor.hp, w.events);
    }
    if (m.grindIn <= TIMER_SLACK) {
      m.grindIn = PURSUIT.grind.every;
      grind(w, m);
    }
  }
  overrun(w, m);
  // In or at the frame (as the last step left it), with a wider edge to leave by than to come in by.
  m.near = w.frame.left - m.x <= (m.near ? PURSUIT.frame.far : PURSUIT.frame.near);
}

/** One bite of the grind: on the trailer in tow, or else on the hull's rear arc and its drive. */
function grind(w: World, m: MonolithState): void {
  const b = w.behemoth;
  const g = PURSUIT.grind;
  const bite = g.damage * g.every;
  // Where it lands: on the machine's tail just ahead of the prow line (never past the hull's middle).
  const at = m.x + g.ahead;
  const t = hitched(b);
  if (t) hitTrailer(b, t, bite, m.rng, w.events, at, t.y);
  else applyHit(b, 'rear', bite, m.rng, w.events, Math.min(at, b.x), b.y, { target: 'treads', bypass: g.drive });
}

/** What the prow has passed is gone: units, jettisoned trailers, what burned or lay on the ground, and what stood on it. */
function overrun(w: World, m: MonolithState): void {
  for (const e of w.enemies) {
    if (!e.alive || e.x >= m.x) continue;
    // The command post under it is a post missed; anything else just drops out (no kill, no salvage).
    if (e.objective) objectiveLost(w, e);
    else e.alive = false;
  }
  for (const mine of w.mines) if (mine.x < m.x) mine.alive = false;
  w.pools = w.pools.filter((p) => p.x >= m.x);
  w.spills = w.spills.filter((s) => s.x >= m.x);
  const t = w.terrain;
  // Fire and smoke go out in every column the prow has reached, so none shows behind its line.
  const reached = Math.floor(m.x / t.tileSize);
  for (const [key, f] of w.fires) if (f.col <= reached) w.fires.delete(key);
  // Smoke has only its key (`fireKey`: the column × 4096, plus the row).
  for (const key of w.smoke.keys()) if (Math.floor(key / 4096) <= reached) w.smoke.delete(key);
  // Every column the prow line has entered: what stands in it goes down as the prow's teeth meet it, ahead of the line, not under the prow.
  while (m.flat < reached) {
    m.flat++;
    for (let r = 0; r < t.rows; r++) {
      const tile = t.tile(m.flat, r);
      if (!tile) continue;
      const def = MATERIALS[tile.mat];
      // It fords water and leaves a bridge or ice standing; what would go up under it is buried instead.
      if (def.bearing || def.explodes) continue;
      if (t.obstacleAt(m.flat, r) === 'immovable') t.smash(m.flat, r, w.events);
      else if (def.maxHp > 0) t.damage(m.flat, r, tile.hp, w.events, false);
    }
  }
}

/**
 * The Monolith destroys itself (its command post fell; or the dev console's lever): it stops where
 * it is, and every enemy unit within `PURSUIT.blast` ahead of its prow goes up with it (kills like
 * any the ground makes: counted, and paid). The hull is never hurt. From here the lead is null and
 * an Immobilized hull makes the ordinary last stand.
 */
export function destroyMonolith(w: World): void {
  const m = w.monolith;
  if (!m?.alive) return;
  m.alive = false;
  m.caught = false;
  m.near = false;
  for (const e of w.enemies) if (e.alive && e.x < m.x + PURSUIT.blast) destroyEnemy(w, e, 'hazard');
  w.events.push({ type: 'monolithDestroyed', x: m.x, y: w.terrain.height / 2 });
}
