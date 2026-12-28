import type { EnemyDef, JumpDef } from '../content/enemies';
import { RAM } from '../content/tuning';
import { hitched, hullBox, mobile, trailerBox, type BehemothState } from './behemoth';
import { aloft, type Enemy, type JumpState } from './entities';
import { angleDiff, circleIntersectsRect, distanceToBox, toBox, type Box } from './math';
import { trainBodies } from './train';
import type { World } from './world';

/**
 * Jump troops (SPEC §7.7, `EnemyDef.jump`): two soldiers in powered armor with jump jets, fielded
 * together (`fieldPair` puts the second beside the first and `pairUp` links them). Each is its own
 * unit: its own position, health, and kill.
 *
 * - **On the ground** (`ground`) a soldier stands: it turns and fires the one rocket its landing
 *   readied (the unit's weapon, through `aimAndFire`), and only while it stands off the hull's bow
 *   (`mayFire`), so the rocket strikes a flank or the rear. After `ground` s it leaps again, once its
 *   partner is down: the two never leave the ground together, so one goes up as the other comes down.
 * - **A leap** (`air`, `Enemy.air` set) lasts `air` s and reaches up to `leap` units, over water,
 *   walls, wreckage, rock, rail, and buildings. It comes down beside the hull as the hull will be then
 *   (`landing`), on ground a soldier on foot stands on, clear of the hull, its trailer, and a train
 *   (`standable`). A spot gone bad on the way (the hull or a train come onto it) is traded for the
 *   nearest good one. A soldier still ahead of the hull and more than a leap from its spot waits for
 *   the hull to come to it.
 * - **Leaping clear:** a soldier the hull (or its trailer) is about to run down leaps at once if its
 *   jets are ready (`ready` s after a landing, and its partner down); otherwise the treads take it.
 *
 * In the air nothing reaches it but the hull's point defense, a hunter drone's round, and the
 * reactor's detonation (`aloft`, `sealed`, `reachedBy` in `sim/entities.ts`).
 */

const DEG = Math.PI / 180;

function fresh(e: Enemy, partner: number, t: number): JumpState {
  return { phase: 'ground', t, down: e.def.jump!.ready, fromX: e.x, fromY: e.y, toX: e.x, toY: e.y, partner, side: 0 };
}

/** Two soldiers fielded as one unit: each knows the other, and the second waits a leap longer before its first, so they take turns from the start. */
export function pairUp(a: Enemy, b: Enemy): void {
  const d = a.def.jump!;
  a.ai.jump = fresh(a, b.id, d.ready);
  b.ai.jump = fresh(b, a.id, d.ready + d.air);
}

/**
 * Jump troops come as a pair (SPEC §7.7): the second beside the first, on ground it can stand on.
 * What buying one puts on the field (from `spawnEnemy`, the kind's row in sim/unitKinds.ts); `make`
 * makes one soldier at a spot. Returns the first.
 */
export function fieldPair(w: World, def: EnemyDef, x: number, y: number, make: (x: number, y: number) => Enemy): Enemy {
  const e = make(x, y);
  const jump = def.jump!;
  const t = w.terrain;
  const r = e.def.radius;
  const dy = [jump.gap, -jump.gap].find((d) => y + d > r && y + d < t.height - r && t.speedAt(x, y + d, e.def.mobility) > 0 && !t.underDeck(x, y + d)) ?? 0;
  pairUp(e, make(x, y + dy));
  return e;
}

/** A box (the hull's, its trailer's) moved on `lead` s at the hull's speed. */
function boxAt(b: BehemothState, box: Box, lead: number): Box {
  return { ...box, x: box.x + b.vx * lead, y: box.y + b.vy * lead };
}

/**
 * Whether a soldier can come down at (x, y) `lead` s from now: on the field, on ground a soldier on
 * foot stands on (not deep water, a wall, rock, or a building's inside), clear of the hull's, its
 * trailer's, and a train's footprint as they will be then, and not on ground a Monolith has taken.
 */
export function standable(w: World, def: EnemyDef, x: number, y: number, lead: number): boolean {
  const t = w.terrain;
  const r = def.radius;
  if (y < r || y > t.height - r) return false;
  const tile = t.tileAt(x, y);
  // Nor under (or onto) an overpass's deck.
  if (!tile || tile.mat === 'water' || t.speedAt(x, y, def.mobility) <= 0 || t.underDeck(x, y)) return false;
  const pad = r * RAM.crushRadius + def.jump!.clear;
  const b = w.behemoth;
  if (!b.destroyed) {
    if (distanceToBox(boxAt(b, hullBox(b), lead), x, y) < pad) return false;
    const tr = hitched(b);
    if (tr && distanceToBox(boxAt(b, trailerBox(tr), lead), x, y) < pad) return false;
  }
  if (trainBodies(w).some((body) => circleIntersectsRect(x, y, pad + body.speed * lead, body.rect))) return false;
  const m = w.monolith;
  return !(m?.alive && x < m.x + pad);
}

/** The rings searched round a spot for ground to stand on: the spot, then 8 ways at each distance. */
const RINGS = [8, 16, 24, 32];

/** The nearest standable spot to (x, y) on the rings round it that `ok` allows, or null. */
export function nearest(w: World, def: EnemyDef, x: number, y: number, lead: number, ok: (x: number, y: number) => boolean = () => true): { x: number; y: number } | null {
  if (ok(x, y) && standable(w, def, x, y, lead)) return { x, y };
  for (const r of RINGS) {
    for (let k = 0; k < 8; k++) {
      const at = { x: x + Math.cos((k * Math.PI) / 4) * r, y: y + Math.sin((k * Math.PI) / 4) * r };
      if (ok(at.x, at.y) && standable(w, def, at.x, at.y, lead)) return at;
    }
  }
  return null;
}

/**
 * Where a leap from here comes down: beside the hull as it will be when it lands, `ahead` of its
 * half-length forward of its middle (its mirror behind, if it already stands by that spot: a stopped
 * hull) and `out` from its side, no nearer the frame's trailing edge than `inset`; as far toward
 * that as a leap reaches, and the nearest ground it can stand on round there, never past the nose.
 * Its own side of the hull first, then the other (the leap takes it over). Null if there is nowhere,
 * or it is still ahead of the hull and more than a leap from its spot: it waits for the hull.
 */
function landing(w: World, e: Enemy, s: JumpState, d: JumpDef): { x: number; y: number } | null {
  const b = w.behemoth;
  const box = boxAt(b, hullBox(b), d.air);
  const trailing = w.frame.left + b.vx * d.air + d.inset;
  const ahead = toBox(hullBox(b), e.x, e.y).u > box.hl;
  for (const side of [s.side, -s.side] as (1 | -1)[]) {
    const at = (u: number) => ({ x: box.x + u * box.c - side * (box.hw + d.out) * box.s, y: box.y + u * box.s + side * (box.hw + d.out) * box.c });
    let want = at(d.ahead * box.hl);
    if (Math.hypot(want.x - e.x, want.y - e.y) < d.out / 2) want = at(-d.ahead * box.hl);
    want.x = Math.max(want.x, trailing);
    const far = Math.hypot(want.x - e.x, want.y - e.y);
    if (ahead && far > d.leap) return null;
    const k = far > d.leap ? d.leap / far : 1;
    const aim = { x: e.x + (want.x - e.x) * k, y: e.y + (want.y - e.y) * k };
    const spot = nearest(w, e.def, aim.x, aim.y, d.air, (x, y) => Math.hypot(x - e.x, y - e.y) <= d.leap && toBox(box, x, y).u <= box.hl);
    if (spot) {
      s.side = side;
      return spot;
    }
  }
  return null;
}

/** The hull (or its trailer) is about to run it down: on it within `warn` s at the speed it is going. */
function underfoot(w: World, e: Enemy, d: JumpDef): boolean {
  const b = w.behemoth;
  if (!mobile(b)) return false;
  const pad = e.def.radius * RAM.crushRadius;
  const tr = hitched(b);
  const boxes = tr ? [hullBox(b), trailerBox(tr)] : [hullBox(b)];
  return boxes.some((box) => distanceToBox(box, e.x, e.y) <= pad || distanceToBox(boxAt(b, box, d.warn), e.x, e.y) <= pad);
}

/** Its partner is in the air (a dead or gone one no longer counts: it is on its own from then on). */
function partnerUp(w: World, s: JumpState): boolean {
  if (s.partner === null) return false;
  const p = w.enemies.find((o) => o.id === s.partner && o.alive);
  if (!p) s.partner = null;
  return !!p && aloft(p);
}

function takeOff(w: World, e: Enemy, s: JumpState, to: { x: number; y: number }): void {
  const d = e.def.jump!;
  Object.assign(s, { phase: 'air', t: d.air, fromX: e.x, fromY: e.y, toX: to.x, toY: to.y });
  e.air = 0;
  // Never a shot from the air: whatever it was lining up is dropped.
  e.windup = 0;
  e.salvoLeft = 0;
  if (to.x !== e.x || to.y !== e.y) e.heading = Math.atan2(to.y - e.y, to.x - e.x);
  w.events.push({ type: 'jumpTakeOff', id: e.id, x: e.x, y: e.y, toX: to.x, toY: to.y, time: d.air });
}

function land(w: World, e: Enemy, s: JumpState): void {
  delete e.air;
  e.x = s.toX;
  e.y = s.toY;
  e.vx = 0;
  e.vy = 0;
  Object.assign(s, { phase: 'ground', t: e.def.jump!.ground, down: 0 });
  // One rocket a landing: it's ready again.
  e.cooldown = 0;
  w.events.push({ type: 'jumpLand', id: e.id, x: e.x, y: e.y });
}

/** On a leap: on toward where it comes down (somewhere near it, if that has gone bad), its height rising and falling. */
function fly(w: World, e: Enemy, s: JumpState, d: JumpDef, dt: number): void {
  const b = w.behemoth;
  if (s.hold === 'air') {
    // Held at the top of its leap, keeping its place beside the hull.
    e.x += b.vx * dt;
    e.y += b.vy * dt;
    Object.assign(s, { fromX: s.fromX + b.vx * dt, fromY: s.fromY + b.vy * dt, toX: s.toX + b.vx * dt, toY: s.toY + b.vy * dt });
    e.vx = b.vx;
    e.vy = b.vy;
    e.air = 1;
    return;
  }
  if (!standable(w, e.def, s.toX, s.toY, s.t)) {
    const to = nearest(w, e.def, s.toX, s.toY, s.t);
    if (to) Object.assign(s, { toX: to.x, toY: to.y });
  }
  const left = Math.max(s.t, dt);
  e.vx = (s.toX - e.x) / left;
  e.vy = (s.toY - e.y) / left;
  e.x += e.vx * dt;
  e.y += e.vy * dt;
  s.t -= dt;
  if (s.t <= 1e-9) return land(w, e, s);
  const p = 1 - s.t / d.air;
  e.air = 4 * p * (1 - p);
}

/**
 * A soldier's step (from `stepEnemies`, in place of walking): on with its leap, or standing, and
 * leaping again when its time is up and its partner is down, or at once to get clear of the hull.
 * With the hull gone or the battle won it leaps no more (one in the air comes down).
 */
export function stepJump(w: World, e: Enemy, dt: number): void {
  const d = e.def.jump!;
  const s = e.ai.jump!;
  if (s.phase === 'air') return fly(w, e, s, d, dt);
  e.vx = 0;
  e.vy = 0;
  s.t -= dt;
  s.down += dt;
  const b = w.behemoth;
  if (s.hold || b.destroyed || w.extractedAt !== null || partnerUp(w, s)) return;
  if (s.side === 0) {
    const v = toBox(hullBox(b), e.x, e.y).v;
    s.side = v > 0 ? 1 : v < 0 ? -1 : e.ai.orbitDir;
  }
  if (s.t > 0 && !(s.down >= d.ready && underfoot(w, e, d))) return;
  const to = landing(w, e, s, d);
  if (to) takeOff(w, e, s, to);
}

/** A soldier moves itself (from `stepEnemies`, the kind's row in sim/unitKinds.ts): its own step, and never the common move after it. */
export function moveJump(w: World, e: Enemy, dt: number): true {
  stepJump(w, e, dt);
  return true;
}

/** With the Behemoth destroyed (from `stepEnemies`, when nothing else is stepped): a soldier in the air comes down; one on the ground holds where it is. */
export function settleJump(w: World, e: Enemy, dt: number): void {
  if (aloft(e)) stepJump(w, e, dt);
}

/**
 * Whether a soldier may aim and fire now (SPEC §7.7): only on the ground, and only standing at least
 * `abaft` off the hull's bow, so its rocket strikes a flank or the rear. Otherwise whatever it was
 * lining up is dropped.
 */
export function mayFire(w: World, e: Enemy): boolean {
  const b = w.behemoth;
  if (!aloft(e) && Math.abs(angleDiff(b.heading, Math.atan2(e.y - b.y, e.x - b.x))) >= e.def.jump!.abaft * DEG) return true;
  e.windup = 0;
  e.salvoLeft = 0;
  return false;
}

/**
 * A jump trooper is half his pair's price (SPEC §7.7), so a lone survivor counts half. What a
 * soldier counts in the live enemies' threat, in place of his own (from `liveThreat`,
 * sim/spawner.ts: the kind's row in sim/unitKinds.ts).
 */
export function halfPair(e: Enemy): number {
  return e.def.threat / 2;
}

/**
 * Dev (`devJumpTroops`): a soldier held at the top of a leap where it is (`air`), or brought down where
 * it is and held on the ground (`ground`), until let go (`null`), when it carries on as before.
 */
export function holdJump(w: World, e: Enemy, hold: 'air' | 'ground' | null): void {
  const s = e.ai.jump!;
  const d = e.def.jump!;
  if (hold === 'air') {
    if (!aloft(e)) Object.assign(s, { fromX: e.x, fromY: e.y, toX: e.x, toY: e.y });
    Object.assign(s, { phase: 'air', t: d.air / 2 });
    e.air = 1;
    e.windup = 0;
    e.salvoLeft = 0;
  } else if (hold === 'ground' && aloft(e)) {
    Object.assign(s, { toX: e.x, toY: e.y });
    land(w, e, s);
  }
  if (hold) s.hold = hold;
  else delete s.hold;
}
