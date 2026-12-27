import { ENEMIES, type EnemyDef, type EnemyId } from '../content/enemies';
import { MATERIALS } from '../content/terrain';
import { PURSUIT, SPAWNER } from '../content/tuning';
import { WEAPONS } from '../content/weapons';
import { applyHit, damageComponent, hitched, hullWidth, lateralLimit, mobile, speedLimits, towedFootprint, type BehemothState } from './behemoth';
import { destroyEnemy, spawnEnemy } from './enemies';
import { aloft } from './entities';
import { TIMER_SLACK } from './loop';
import { clamp } from './math';
import { objectiveLost } from './objective';
import { Rng, hashSeed } from './rng';
import { hitTrailer } from './trailer';
import { spawnProjectile } from './weapons';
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
 * - **Its batteries** (`PURSUIT.battery`) mark zones on the ground where the hull is headed and
 *   shell them (`World.barrages`, the field battery's zones: the bot, the enemy's own drivers, the
 *   screen, and the sound already read them). The warning a mark gives is the hull's own: the time
 *   this hull needs to slide clear of it (`warning`). Silent while the prow is on the machine.
 * - **Its heavy rocket** (`PURSUIT.rocket`): from time to time one big round, marked the same way
 *   with a larger zone (`Barrage.heavy`) and a longer warning. It and the batteries take turns.
 * - **Its entrance** (`PURSUIT.enter`): a battle opens with the prow under the frame's foot, and it
 *   runs up on the hull until the lead is the opening one, then keeps its own pace.
 * - **Its bays** (`PURSUIT.bays`) open two mouths in its bow and roll a fast unit out of each, and a
 *   rear alert wave's units come out the same way (`bayEntry`). A unit under the prow with time
 *   left on its `Enemy.bay` is on its way out, not rolled over.
 * - **The frame** makes room for it (`near`): while the prow is in the frame or just under its foot,
 *   the frame gives the rear the room it gives any threat behind the hull (`threatBehind` in
 *   world.ts), so a caught machine has the prow plainly in view. Further off, the frame takes no
 *   notice of it.
 *
 * "Behind" is lower x: the sim assumes no camera.
 */

/** A practice battle's own Monolith: its starting lead (world units; given, there is no entrance), its pace as a share of the hull's cruise, and the seconds between its volleys, its bays' releases, and its rockets (0: none). */
export interface MonolithSetup {
  lead?: number;
  pace?: number;
  battery?: number;
  bays?: number;
  rocket?: number;
}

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
  /**
   * Its entrance: the lead it began at and the one it runs up to (world units), and the seconds
   * still to go. Null once it's in, and in a practice battle given its own lead.
   */
  enter: { from: number; to: number; left: number } | null;
  /** Seconds until the grind may bite again. */
  grindIn: number;
  /** The last terrain column razed under it. */
  flat: number;
  /** Where a bite lands inside the machine: its own stream, so being caught never shifts the battle's combat draws. */
  rng: Rng;
  /** Its batteries: seconds between volleys (Infinity: it has none), and until the next. */
  volleyEvery: number;
  volleyIn: number;
  /** The warning a mark gives this hull (s, from the mark to its first round): fixed with the pace, from the hull's sideways speed. */
  warning: number;
  /** Rounds of a volley still to fire: when (sim time), and the zone each falls in. */
  shots: { at: number; x: number; y: number }[];
  /** Its heavy rocket: seconds between them (Infinity: none), until the next, and the warning its mark gives this hull (s). */
  rocketEvery: number;
  rocketIn: number;
  rocketWarning: number;
  /** Sim time until which a volley's marks, and a rocket's, are down: the other holds its fire till then. */
  volleyUntil: number;
  rocketUntil: number;
  /** Its bays: seconds between releases (Infinity: none), and until the next opens its doors. */
  bayEvery: number;
  bayIn: number;
  /** Seconds until the release whose doors are open rolls out; 0 with none pending. */
  releaseIn: number;
  /** Seconds each mouth's doors stay open yet (the lower-y mouth first). */
  doors: [number, number];
  /** Where its volleys fall and what its bays send: their own stream, apart from the bites'. */
  arms: Rng;
}

/** The rearmost point (world x) of the turned hull, or of its trailer in tow. */
function rearOf(b: BehemothState): number {
  return towedFootprint(b).x0;
}

/**
 * The Monolith as a Pursuit battle begins: its pace and ceiling from the cruise the hull has now,
 * its prow well behind, under the foot of the frame, about to run up to the opening lead
 * (`PURSUIT.enter`). `over`: a practice battle's own; with a starting lead it begins
 * there, with no entrance.
 */
export function createMonolith(w: World, over: MonolithSetup = {}): MonolithState {
  const b = w.behemoth;
  const cruise = speedLimits(b).cruise;
  const ceiling = PURSUIT.ceiling * cruise;
  const rear = rearOf(b);
  const to = clamp(over.lead ?? PURSUIT.lead * cruise, 0, ceiling);
  // Its entrance begins further back, out of sight under the frame's foot.
  const from = over.lead === undefined ? clamp(PURSUIT.enter.lead * cruise, to, ceiling) : to;
  const x = rear - from;
  // 0 from a practice battle: none (its clock never runs down).
  const every = (n: number | undefined, own: number) => (n === undefined ? own : n > 0 ? n : Infinity);
  const first = (own: number, each: number) => (isFinite(each) ? Math.min(own, each) : Infinity);
  const volleyEvery = every(over.battery, PURSUIT.battery.every);
  const bayEvery = every(over.bays, PURSUIT.bays.every);
  const rocketEvery = every(over.rocket, PURSUIT.rocket.every);
  return {
    x,
    pace: (over.pace ?? PURSUIT.pace) * cruise,
    ceiling,
    alive: true,
    caught: false,
    near: false,
    enter: from > to ? { from, to, left: PURSUIT.enter.over } : null,
    grindIn: 0,
    flat: Math.floor(x / w.terrain.tileSize) - 1,
    rng: new Rng(hashSeed(w.seed, 0x4d07)),
    volleyEvery,
    volleyIn: first(PURSUIT.battery.first, volleyEvery),
    warning: Math.max(PURSUIT.battery.least, clearTime(b, PURSUIT.battery.radius) * PURSUIT.battery.margin),
    shots: [],
    rocketEvery,
    rocketIn: first(PURSUIT.rocket.first, rocketEvery),
    rocketWarning: Math.max(PURSUIT.rocket.least, clearTime(b, PURSUIT.rocket.radius) * PURSUIT.rocket.margin),
    volleyUntil: 0,
    rocketUntil: 0,
    bayEvery,
    bayIn: first(PURSUIT.bays.first, bayEvery),
    releaseIn: 0,
    doors: [0, 0],
    arms: new Rng(hashSeed(w.seed, 0x4d08)),
  };
}

/**
 * How long this hull takes to slide sideways clear of a mark of `radius` it sits in the middle of
 * (s): the radius and half its own width, from its sideways speed, acceleration, and jerk as they
 * are now. What a battery's warning is sized from (SPEC §4.4, rule 4).
 */
export function clearTime(b: BehemothState, radius: number): number {
  const { accel, jerk } = b.chassis.lateral;
  const v = lateralLimit(b);
  const d = radius + hullWidth(b) / 2;
  const ramp = (v * v) / (2 * accel);
  return (d <= ramp ? Math.sqrt((2 * d) / accel) : v / accel + (d - ramp) / v) + accel / jerk;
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
  let least = rear - m.ceiling;
  if (m.enter) {
    // Its entrance: the lead runs down to the opening one whatever the hull does, fast at first and easing in.
    const e = m.enter;
    e.left -= dt;
    const togo = clamp(e.left / PURSUIT.enter.over, 0, 1);
    least = Math.max(least, rear - (e.to + (e.from - e.to) * togo * togo));
    if (e.left <= TIMER_SLACK) m.enter = null;
  }
  m.x = Math.max(m.x + m.pace * dt, least);
  m.caught = m.x >= rear;
  if (m.caught) {
    if (mobile(b)) {
      // It holds at the rear of a hull that can still drive, and carries it on.
      m.x = rear;
      b.vx = Math.max(b.vx, m.pace * PURSUIT.shove);
    } else if (m.x >= b.x) {
      // Over a hull that can't: as far as its middle, where the reactor goes under it.
      m.x = b.x;
      damageComponent(b, 'reactor', b.reactor.hp, w.events, 'none');
    }
    if (m.grindIn <= TIMER_SLACK) {
      m.grindIn = PURSUIT.grind.every;
      grind(w, m);
    }
  }
  stepGuns(w, m, dt);
  stepBays(w, m, dt);
  overrun(w, m);
  // In or at the frame (as the last step left it), with a wider edge to leave by than to come in by; and all through its entrance.
  m.near = !!m.enter || w.frame.left - m.x <= (m.near ? PURSUIT.frame.far : PURSUIT.frame.near);
}

/** One bite of the grind: on the trailer in tow, or else on the hull's rear arc and its drive. A grind is no kind an armor changes (none). */
function grind(w: World, m: MonolithState): void {
  const b = w.behemoth;
  const g = PURSUIT.grind;
  const bite = g.damage * g.every;
  // Where it lands: on the machine's tail just ahead of the prow line (never past the hull's middle).
  const at = m.x + g.ahead;
  const t = hitched(b);
  if (t) hitTrailer(b, t, bite, m.rng, w.events, at, t.y, 'none');
  else applyHit(b, 'rear', bite, m.rng, w.events, Math.min(at, b.x), b.y, 'none', { target: 'treads', bypass: g.drive });
}

/**
 * Its guns: a volley or a heavy rocket when one is due, and the rounds of the volley in the air.
 * They hold their fire while the prow is on the machine and on a hull that can't drive (it's under
 * their guns), and try again a second later. The two take turns: neither marks the ground while
 * the other's mark is down, and with both waiting the one that has waited longer goes first, so
 * there is one thing to clear at a time and neither is ever starved.
 */
function stepGuns(w: World, m: MonolithState, dt: number): void {
  m.volleyIn -= dt;
  m.rocketIn -= dt;
  const volleyDue = m.volleyIn <= TIMER_SLACK;
  const rocketDue = m.rocketIn <= TIMER_SLACK;
  if (m.caught || !mobile(w.behemoth)) {
    if (volleyDue) m.volleyIn = 1;
    if (rocketDue) m.rocketIn = 1;
  } else if (rocketDue && (!volleyDue || m.rocketIn < m.volleyIn)) {
    if (w.time >= m.volleyUntil) {
      m.rocketIn = m.rocketEvery;
      rocket(w, m);
    }
  } else if (volleyDue && w.time >= m.rocketUntil) {
    m.volleyIn = m.volleyEvery;
    volley(w, m);
  }
  if (m.shots.length === 0) return;
  const B = PURSUIT.battery;
  const due = m.shots.filter((s) => s.at <= w.time + TIMER_SLACK);
  m.shots = m.shots.filter((s) => s.at > w.time + TIMER_SLACK);
  for (const s of due) {
    // From the gun on that side of its deck, to somewhere in the zone, landing a warning from now.
    const gx = m.x - B.back;
    const gy = w.terrain.height / 2 + (s.y < w.terrain.height / 2 ? -B.spread : B.spread);
    const a = m.arms.range(0, Math.PI * 2);
    const r = B.radius * Math.sqrt(m.arms.next());
    const [tx, ty] = [s.x + Math.cos(a) * r, s.y + Math.sin(a) * r];
    const reach = Math.max(1, Math.hypot(tx - gx, ty - gy));
    spawnProjectile(w, 'enemy', WEAPONS.monolithShells, gx, gy, Math.atan2(ty - gy, tx - gx), { fuse: reach, speed: reach / m.warning, tx, ty, rng: m.arms });
  }
}

/**
 * A volley: the zones marked on the ground (`World.barrages`) and their rounds queued. The first
 * zone is where the hull will be, on its present course and speed, when the middle of the volley
 * lands; the rest stand beside it on one side, never the side that would leave the hull no lane.
 */
function volley(w: World, m: MonolithState): void {
  const B = PURSUIT.battery;
  const b = w.behemoth;
  const h = w.terrain.height;
  const tail = (B.rounds - 1) * B.interval;
  m.volleyUntil = w.time + m.warning + tail;
  const lead = m.warning + tail / 2;
  const x = b.x + b.vx * lead;
  const y = clamp(b.y + b.vy * lead, 0, h);
  // The side the other marks go: the hull keeps a lane its own width on the far side of the first.
  const lane = hullWidth(b) + 8;
  let side = m.arms.sign();
  if ((side > 0 ? y - B.radius : h - y - B.radius) < lane) side = side > 0 ? -1 : 1;
  for (let i = 0; i < B.marks; i++) {
    const zy = y + side * i * (2 * B.radius + B.gap);
    // A mark wholly off the field isn't laid.
    if (zy < -B.radius || zy > h + B.radius) continue;
    w.barrages.push({ x, y: zy, radius: B.radius, from: w.time, lands: w.time + m.warning, until: w.time + m.warning + tail });
    w.events.push({ type: 'barrage', x, y: zy, radius: B.radius, flight: m.warning });
    for (let k = 0; k < B.rounds; k++) m.shots.push({ at: w.time + k * B.interval, x, y: zy });
  }
}

/**
 * A heavy rocket: its mark goes down where the hull will be, on its present course and speed, as
 * it lands, and the rocket leaves the deck to land there on time.
 */
function rocket(w: World, m: MonolithState): void {
  const R = PURSUIT.rocket;
  const b = w.behemoth;
  const flight = m.rocketWarning;
  const h = w.terrain.height;
  const x = b.x + b.vx * flight;
  const y = clamp(b.y + b.vy * flight, 0, h);
  m.rocketUntil = w.time + flight;
  w.barrages.push({ x, y, radius: R.radius, from: w.time, lands: w.time + flight, until: w.time + flight, heavy: true });
  w.events.push({ type: 'barrage', x, y, radius: R.radius, flight, heavy: true });
  const gx = m.x - R.back;
  const gy = h / 2;
  const reach = Math.max(1, Math.hypot(x - gx, y - gy));
  spawnProjectile(w, 'enemy', WEAPONS.monolithRocket, gx, gy, Math.atan2(y - gy, x - gx), { fuse: reach, speed: reach / flight, tx: x, ty: y, rng: m.arms });
}

/** The two bay mouths in its bow: their places across the field (world y), the lower first. */
export function bayMouths(w: World): [number, number] {
  const mid = w.terrain.height / 2;
  return [mid - PURSUIT.bays.offset, mid + PURSUIT.bays.offset];
}

/** Whether a unit is fast enough to get clear of the prow once it's out of a bay. */
function outruns(m: MonolithState, def: EnemyDef): boolean {
  return def.maxSpeed >= m.pace * PURSUIT.bays.outrun;
}

/**
 * Where a unit of `def` starts in mouth `i`: under the prow, its nose at the line. With the prow
 * far behind the frame it starts where anything from behind does (`SPAWNER.spawnDistance` under
 * the frame's foot, in the mouth's lane): it has already run up, and a unit further back than that
 * is dropped as left behind. Null if the hull or its trailer is in the way, or the ground there is
 * nothing it can cross (what stood on it is razed, but the Monolith fords water a tank can't).
 */
function mouthSpot(w: World, m: MonolithState, def: EnemyDef, i: 0 | 1): { x: number; y: number } | null {
  const y = bayMouths(w)[i];
  const r = def.radius;
  const x = Math.max(m.x - r - 2, w.frame.left - SPAWNER.spawnDistance);
  if (w.terrain.speedAt(x, y, def.mobility) === 0) return null;
  const f = towedFootprint(w.behemoth);
  if (f.x0 < m.x + 2 * r + 4 && y > f.y0 - r - 4 && y < f.y1 + r + 4) return null;
  return { x, y };
}

/**
 * Where a unit coming in from behind enters a Pursuit (`spawner.ts`): out of a bay, on a side
 * drawn from the battle's stream. Null for a unit too slow to get clear of the prow, or with both
 * mouths blocked.
 */
export function bayEntry(w: World, def: EnemyDef): { x: number; y: number } | null {
  const m = w.monolith;
  if (!m?.alive || !outruns(m, def)) return null;
  const first = w.rng.chance(0.5) ? 0 : 1;
  return mouthSpot(w, m, def, first) ?? mouthSpot(w, m, def, first === 0 ? 1 : 0);
}

/**
 * The bays: their doors, the units on their way out from under the prow (a wave's too), and its
 * own releases, a unit from each mouth when one is due and fewer than `max` of its units live.
 */
function stepBays(w: World, m: MonolithState, dt: number): void {
  const B = PURSUIT.bays;
  m.doors = [Math.max(0, m.doors[0] - dt), Math.max(0, m.doors[1] - dt)];
  let out = 0;
  for (const e of w.enemies) {
    if (!e.alive || e.bay === undefined) continue;
    out++;
    if (e.bay <= 0) continue;
    // Clear of the prow: out. Until then its mouth's doors stay open over it.
    if (e.x - e.def.radius >= m.x) e.bay = 0;
    else {
      e.bay = Math.max(0, e.bay - dt);
      const i = e.y < w.terrain.height / 2 ? 0 : 1;
      m.doors[i] = Math.max(m.doors[i], B.hold);
    }
  }
  if (m.releaseIn > 0) {
    m.releaseIn -= dt;
    if (m.releaseIn <= TIMER_SLACK) {
      m.releaseIn = 0;
      release(w, m);
    }
  }
  m.bayIn -= dt;
  if (m.bayIn > TIMER_SLACK) return;
  // Full: it looks again shortly.
  if (out >= B.max) {
    m.bayIn = 2;
    return;
  }
  m.bayIn = m.bayEvery;
  m.releaseIn = B.warn;
  m.doors = [B.warn + B.hold, B.warn + B.hold];
}

/** A release: one unit out of each mouth that's clear, drawn from the bays' mix among those that can outrun it. */
function release(w: World, m: MonolithState): void {
  const ids = (Object.keys(PURSUIT.bays.mix) as EnemyId[]).filter((id) => outruns(m, ENEMIES[id]));
  for (const i of [0, 1] as const) {
    const id = m.arms.weighted(ids, (k) => PURSUIT.bays.mix[k] ?? 0);
    if (!id) continue;
    const at = mouthSpot(w, m, ENEMIES[id], i);
    // One that starts ahead of the prow (it's far behind the frame) is the bays' all the same.
    if (at) spawnEnemy(w, id, at.x, at.y).bay ??= 0;
  }
}

/** What the prow has passed is gone: units, jettisoned trailers, what burned or lay on the ground, and what stood on it. */
function overrun(w: World, m: MonolithState): void {
  for (const e of w.enemies) {
    // (A unit still rolling out of a bay isn't under it yet, nor is one in the air over it.)
    if (!e.alive || e.x >= m.x || (e.bay ?? 0) > 0 || aloft(e)) continue;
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
  m.shots = [];
  m.doors = [0, 0];
  // (A unit in the air rides out its blast, SPEC §7.7.)
  for (const e of w.enemies) if (e.alive && !aloft(e) && e.x < m.x + PURSUIT.blast) destroyEnemy(w, e, 'hazard');
  w.events.push({ type: 'monolithDestroyed', x: m.x, y: w.terrain.height / 2 });
}
