import type { AddonId } from '../content/addons';
import { isDroneBay, type DroneBayModule, type HunterBayModule, type ModuleDef, type SentinelBayModule } from '../content/trailer';
import { DRONE_FLIGHT } from '../content/tuning';
import { WEAPONS } from '../content/weapons';
import {
  baySites,
  component,
  fraction,
  hitched,
  hullToWorld,
  treadSets,
  type BaySite,
  type BayState,
  type BehemothState,
  type ComponentId,
} from './behemoth';
import { aboard, allocId, reachedBy, sealed, type Drone, type Enemy, type Projectile } from './entities';
import { frameRight } from './frame';
import { endLastStand } from './lastStand';
import { TIMER_SLACK } from './loop';
import { legged } from './strider';
import { spawnProjectile, stoppable } from './weapons';
import type { World } from './world';

/**
 * The drones (SPEC §5.5 "Drone bays"): three kinds of the same small machine, each from a bay of its
 * own, on the trailer or in one of the hull's deck bays (`baySites`: a drone's `bay` numbers them),
 * draining power the whole time they're out. Rounds that reach a drone hit it
 * instead of the hull, and blasts catch them; a lost drone stays lost until a depot.
 *
 * - **Repair drones** (SPEC §5.1 tread recovery): a drone bay launches its drones when a tread set
 *   is worn; they hover over the set's pods and patch it from the bay's per-battle pool. Once a
 *   battle, if the Behemoth is Immobilized, every drone swarms the treads; if enough work gets done
 *   before they're all shot down, the treads turn again and the last stand is over.
 * - **Sentinels**: out while there's anything to shoot down (an enemy round in the air, an enemy in
 *   view), circling the hull and trailer and lasering rounds out of the air, missiles first.
 * - **Hunters**: out after the nearest enemy near the hull, circling it and shooting it with a light
 *   gun; home to rearm from the bay's store when a magazine is spent.
 *
 * The combat drones' rolls come from `World.droneRng`, so a battle without them draws as before.
 */

type DroneBay = BayState & { def: DroneBayModule };
type SentinelBay = BayState & { def: SentinelBayModule };
type HunterBay = BayState & { def: HunterBayModule };

/** Working repair drone bays in bays that work (a hitched trailer's, the deck's), with their bay number. */
function droneBays(sites: readonly BaySite[]): [number, DroneBay][] {
  return sites.flatMap((site, i) => (site.live && site.bay?.def.kind === 'drones' && site.bay.integrity.hp > 0 ? [[i, site.bay as DroneBay] as [number, DroneBay]] : []));
}

/** Hull-space points over a drive set (one of the hull's own, or an add-on's pods), where drones work on it. */
function setAnchors(b: BehemothState, id: ComponentId): { x: number; y: number }[] {
  const own = b.chassis.drive.sets.find((set) => set.id === id);
  if (own) return own.anchors;
  return b.chassis.addonMounts[id as AddonId]?.anchors ?? b.chassis.anchors.treads;
}

/** Drones hover this far outboard of a pod's anchor, over its outer edge, where flank fire lands. */
const OUTBOARD = 4;

/** Where a drone works: one of its set's anchor points, spread by its spot number. */
function workSpot(b: BehemothState, d: Drone): { x: number; y: number } {
  const anchors = setAnchors(b, d.target ?? 'treads');
  // Start mid-hull and alternate sides, so the first two drones split left and right.
  const a = anchors[(d.spot + 2) % anchors.length]!;
  return hullToWorld(b, { x: a.x, y: a.y + Math.sign(a.y) * OUTBOARD });
}

/**
 * The tread set drones should patch: the most worn one below `below` of its integrity. A set that's
 * gone counts too (patching it brings its capacity back).
 */
function repairTarget(b: BehemothState, below: number): ComponentId | null {
  let best: { id: ComponentId; f: number } | null = null;
  for (const s of treadSets(b)) {
    const f = fraction(s.integrity);
    if (f < below && (!best || f < best.f)) best = { id: s.id, f };
  }
  return best?.id ?? null;
}

export function stepDrones(w: World, dt: number): void {
  const b = w.behemoth;
  const sites = baySites(b);
  // Drones whose bay is gone (wrecked, cut loose, or the Behemoth with it) go down.
  for (const d of w.drones) {
    const site = sites[d.bay];
    const bay = site?.live ? site.bay : null;
    if (d.alive && (!bay || !isDroneBay(bay.def) || bay.integrity.hp <= 0)) loseDrone(w, d);
  }
  // A wrecked bay takes its docked drones with it.
  for (const { bay, live } of sites) {
    if (!live || !bay || !isDroneBay(bay.def) || bay.integrity.hp > 0) continue;
    bay.loads = 0;
    if (bay.rack) bay.rack.length = 0;
  }
  const bays = droneBays(sites);
  stepRevive(w, bays);

  for (const [i, bay] of bays) {
    const out = w.drones.filter((d) => d.alive && d.bay === i);
    let task: Drone['task'] = 'return';
    let target: ComponentId | null = null;
    if (w.revive) {
      task = 'revive';
      target = 'treads';
    } else if (!b.immobilized && bay.pool > 0) {
      // Once out, they keep at it until the set is whole; they only launch for real wear.
      target = repairTarget(b, out.length > 0 ? 1 : bay.def.launchBelow);
      if (target) task = 'repair';
    }
    for (const d of out) {
      d.task = task;
      d.target = target;
    }
    if (target) for (let k = out.length; k < bay.loads; k++) launch(w, sites[i]!, i, bay.def, { task, target, spot: w.drones.filter((d) => d.alive).length });
  }
  sites.forEach((site, i) => {
    const bay = site.bay;
    if (!site.live || !bay || bay.integrity.hp <= 0) return;
    if (bay.def.kind === 'sentinels') tasksSentinels(w, site, i, bay as SentinelBay, dt);
    else if (bay.def.kind === 'hunters') tasksHunters(w, site, i, bay as HunterBay, dt);
  });

  for (const d of w.drones) {
    if (!d.alive) continue;
    const site = sites[d.bay]!;
    const def = site.bay!.def;
    if (def.kind === 'sentinels') flySentinel(w, site, d, def, dt);
    else if (def.kind === 'hunters') flyHunter(w, site, d, def, dt);
    else flyDrone(w, site, d, dt);
  }
  w.drones = w.drones.filter((d) => d.alive);

  const reviver = bays[0]?.[1];
  if (w.revive && reviver && w.revive.work >= reviver.def.revive.work) finishRevive(w, reviver.def);
}

/** Starts, or calls off, the once-a-battle revive. */
function stepRevive(w: World, bays: [number, DroneBay][]): void {
  const b = w.behemoth;
  const wanted = b.immobilized && !w.revived && !b.destroyed && b.reactorFuse === null && w.extractedAt === null;
  const drones = bays.reduce((sum, [, bay]) => sum + bay.loads, 0);
  if (wanted && !w.revive && drones > 0) {
    w.revive = { work: 0 };
    w.events.push({ type: 'reviveStarted' });
  } else if (w.revive && (!wanted || drones === 0)) {
    w.revive = null;
    if (wanted) w.events.push({ type: 'reviveFailed' });
  }
}

/** A drone out of bay `i` (`site`), from the bay's pad. */
function launch(w: World, site: BaySite, i: number, def: DroneDef, init: Pick<Drone, 'task' | 'target' | 'spot'> & Partial<Drone>): void {
  const at = site.pad();
  w.drones.push({
    id: allocId(w),
    bay: i,
    x: at.x,
    y: at.y,
    heading: site.heading(),
    hp: def.droneHp,
    radius: def.radius,
    working: false,
    alive: true,
    ...init,
  });
}

type DroneDef = DroneBayModule | SentinelBayModule | HunterBayModule;

/** Step toward `goal` at the drone's speed; true once it's there. */
function approach(d: Drone, goal: { x: number; y: number }, step: number): boolean {
  const dx = goal.x - d.x;
  const dy = goal.y - d.y;
  const dist = Math.hypot(dx, dy);
  if (dist <= step) {
    d.x = goal.x;
    d.y = goal.y;
    return true;
  }
  d.x += (dx / dist) * step;
  d.y += (dy / dist) * step;
  d.heading = Math.atan2(dy, dx);
  return false;
}

/** Every drone out of the bay draws power; false (and nothing drawn) with the capacitor dry. */
function drawPower(b: BehemothState, def: DroneDef, dt: number): boolean {
  const drain = def.power * dt;
  if (b.power.stored < drain) return false;
  b.power.stored -= drain;
  return true;
}

/** Fly toward the work spot (or home), drain power, and work once there. */
function flyDrone(w: World, site: BaySite, d: Drone, dt: number): void {
  const b = w.behemoth;
  const bay = site.bay as DroneBay;
  const there = approach(d, d.task === 'return' ? site.pad() : workSpot(b, d), bay.def.speed * dt);
  d.working = false;
  if (d.task === 'return') {
    // Home: docked again (it's still the bay's; it just isn't flying).
    if (there) d.alive = false;
    return;
  }
  // With the capacitor dry it hovers, idle.
  const powered = drawPower(b, bay.def, dt);
  if (!there || !powered) return;
  d.heading = b.heading;
  if (d.task === 'revive') {
    if (w.revive) w.revive.work += dt;
    d.working = true;
    return;
  }
  const set = d.target ? component(b, d.target) : null;
  if (!set) return;
  const amount = Math.min(bay.def.repairRate * dt, bay.pool, set.max - set.hp);
  if (amount <= 0) return;
  set.hp += amount;
  bay.pool -= amount;
  d.working = true;
}

/** The auto group (key) whose switch keeps a combat bay's drones out: its gun's. */
function switchedOn(b: BehemothState, def: SentinelBayModule | HunterBayModule): boolean {
  return b.autoEnabled[(WEAPONS[def.gun].autoGroup ?? 1) - 1] === true;
}

/** The lowest place on the circle none of the bay's drones out holds (so a pair flies opposite each other). */
function freeSpot(w: World, i: number): number {
  let spot = 0;
  while (w.drones.some((d) => d.alive && d.bay === i && d.spot === spot)) spot++;
  return spot;
}

/** A point on a circle that turns with the battle's clock: `spot` of `count` places round it. */
function circling(w: World, def: DroneDef, spot: number, radius: number): number {
  return (w.time * def.speed * DRONE_FLIGHT.orbitPace) / radius + (spot * 2 * Math.PI) / def.drones;
}

// --- Sentinels -------------------------------------------------------------------------------

/**
 * Something for the sentinels to do: an enemy round they could stop in the air, or an enemy in view
 * (a unit hidden in cover doesn't count).
 */
function sentinelWork(w: World): boolean {
  if (w.projectiles.some(stoppable)) return true;
  const right = frameRight(w.frame);
  return w.enemies.some((e) => e.alive && !e.hidden && e.x >= w.frame.left && e.x <= right);
}

/** Launch, keep out, or send home a sentinel bay's drones. */
function tasksSentinels(w: World, site: BaySite, i: number, bay: SentinelBay, dt: number): void {
  const on = switchedOn(w.behemoth, bay.def);
  const busy = on && sentinelWork(w);
  const out = w.drones.filter((d) => d.alive && d.bay === i);
  for (const d of out) {
    if (!on) d.task = 'return';
    else if (busy) {
      d.task = 'guard';
      d.idle = 0;
    } else if (d.task === 'guard') {
      // Nothing to do for a while: home.
      d.idle = (d.idle ?? 0) + dt;
      if (d.idle >= bay.def.idle) d.task = 'return';
    }
  }
  if (busy) for (let k = out.length; k < bay.loads; k++) launchSentinel(w, site, i, bay.def);
}

function launchSentinel(w: World, site: BaySite, i: number, def: SentinelBayModule): void {
  launch(w, site, i, def, { task: 'guard', target: null, spot: freeSpot(w, i), cooldown: 0, idle: 0 });
}

/**
 * Where a sentinel circles: round the machine, `orbit` out from its spine. The circle is stretched
 * along the line from the trailer's middle to the hull's, so it takes in both; with no trailer in
 * tow (a deck bay's sentinels), it's a circle round the hull's middle.
 */
function sentinelSpot(w: World, d: Drone, def: SentinelBayModule): { x: number; y: number } {
  const b = w.behemoth;
  const t = hitched(b) ?? b;
  const mx = (b.x + t.x) / 2;
  const my = (b.y + t.y) / 2;
  const axis = t === b ? b.heading : Math.atan2(b.y - t.y, b.x - t.x);
  const along = Math.hypot(b.x - t.x, b.y - t.y) / 2 + def.orbit;
  const a = circling(w, def, d.spot, def.orbit);
  const lx = Math.cos(a) * along;
  const ly = Math.sin(a) * def.orbit;
  const c = Math.cos(axis);
  const s = Math.sin(axis);
  return { x: mx + lx * c - ly * s, y: my + lx * s + ly * c };
}

/** Fly the circle (or home), drain power, and laser the most dangerous round in reach. */
function flySentinel(w: World, site: BaySite, d: Drone, def: SentinelBayModule, dt: number): void {
  const b = w.behemoth;
  const there = approach(d, d.task === 'return' ? site.pad() : sentinelSpot(w, d, def), def.speed * dt);
  d.working = false;
  if (d.task === 'return') {
    if (there) d.alive = false;
    return;
  }
  d.cooldown = Math.max(0, (d.cooldown ?? 0) - dt);
  // With the capacitor dry it circles without firing.
  if (!drawPower(b, def, dt) || d.cooldown > TIMER_SLACK) return;
  const gun = WEAPONS[def.gun];
  const spec = gun.projectile;
  if (spec.kind !== 'intercept' || b.power.stored < (gun.power ?? 0)) return;
  const target = sentinelTarget(w, d, spec.range);
  if (!target) return;
  b.power.stored -= gun.power ?? 0;
  d.cooldown = gun.reload;
  d.idle = 0;
  const hit = w.droneRng.chance(spec.chance[target.kind === 'missile' ? 'missile' : 'shell']);
  if (hit) target.alive = false;
  w.events.push({ type: 'intercept', weapon: gun.id, x0: d.x, y0: d.y, x: target.x, y: target.y, hit });
}

/**
 * The round a sentinel takes on: one it can stop within `reach` of itself that's still closing on
 * the hull or the trailer in tow, missiles first, then the nearest.
 */
function sentinelTarget(w: World, d: Drone, reach: number): Projectile | null {
  const b = w.behemoth;
  const t = hitched(b) ?? b;
  let best: Projectile | null = null;
  let bestScore = Infinity;
  for (const q of w.projectiles) {
    if (!stoppable(q)) continue;
    const dist = Math.hypot(q.x - d.x, q.y - d.y);
    if (dist > reach) continue;
    const closing = (b.x - q.x) * q.vx + (b.y - q.y) * q.vy > 0 || (t.x - q.x) * q.vx + (t.y - q.y) * q.vy > 0;
    if (!closing) continue;
    const score = dist - (q.kind === 'missile' ? 1000 : 0);
    if (score < bestScore) {
      best = q;
      bestScore = score;
    }
  }
  return best;
}

// --- Hunters ---------------------------------------------------------------------------------

/**
 * A hunter bay's docked guns: one per drone in the bay, each loaded from the store when the battle
 * opens while the store lasts. `magazines` counts every magazine not yet emptied, the ones in the
 * drones' guns included.
 */
function rackOf(bay: HunterBay, out: number): { bursts: number; wait: number }[] {
  if (!bay.rack) {
    const docked = Math.max(0, bay.loads - out);
    bay.rack = Array.from({ length: docked }, (_, k) => ({ bursts: k < bay.magazines ? bay.def.bursts : 0, wait: 0 }));
  }
  return bay.rack;
}

/**
 * Whether a unit is still fair game for a hunter: alive, not hidden or shut away (a unit in the air
 * is fair game: its rounds reach it, SPEC §7.7), and within the bay's reach of the hull's middle.
 * (The clear line is only asked for when a target is picked: a hunter on its prey keeps after it
 * round cover, holding fire until it has a line again.)
 */
function huntable(w: World, def: HunterBayModule, e: Enemy): boolean {
  const b = w.behemoth;
  // A sapper team aboard the hull is always in reach, and a hunter's round is all that can touch it (SPEC §7.5).
  if (aboard(e)) return e.alive;
  return e.alive && !e.hidden && (!sealed(e) || reachedBy(e, 'hunter')) && Math.hypot(e.x - b.x, e.y - b.y) - e.def.radius <= def.reach;
}

/**
 * The unit hunters go out for: the nearest fair game to the hull's middle with a clear line from
 * there. From a hull on legs low cover isn't in the way: its rounds pass over it (SPEC §5.5).
 */
function huntTarget(w: World, def: HunterBayModule): Enemy | null {
  const b = w.behemoth;
  // Boarders before any other prey (SPEC §7.5).
  const boarder = w.enemies.find((e) => e.alive && aboard(e));
  if (boarder) return boarder;
  const near = w.enemies
    .filter((e) => huntable(w, def, e))
    .map((e) => ({ e, d: Math.hypot(e.x - b.x, e.y - b.y) - e.def.radius }))
    .sort((p, q) => p.d - q.d);
  return near.find(({ e }) => !w.terrain.lineBlocked(b.x, b.y, e.x, e.y, legged(b)))?.e ?? null;
}

/** Rearm the docked guns, then launch, retarget, or send home a hunter bay's drones. */
function tasksHunters(w: World, site: BaySite, i: number, bay: HunterBay, dt: number): void {
  const def = bay.def;
  const out = w.drones.filter((d) => d.alive && d.bay === i);
  const rack = rackOf(bay, out.length);
  // A magazine is loaded into an empty gun while the store has one no other gun holds.
  let held = out.filter((d) => (d.bursts ?? 0) > 0).length + rack.filter((g) => g.bursts > 0 || g.wait > 0).length;
  for (const g of rack) {
    if (g.bursts > 0) continue;
    if (g.wait > 0) {
      g.wait -= dt;
      if (g.wait <= TIMER_SLACK) {
        g.wait = 0;
        g.bursts = def.bursts;
      }
    } else if (bay.magazines > held) {
      held++;
      g.wait = def.rearm;
    }
  }

  const on = switchedOn(w.behemoth, def);
  // Picked once a step, and only if a drone needs it.
  let prey: Enemy | null | undefined;
  const pick = () => (prey === undefined ? (prey = huntTarget(w, def)) : prey);
  // With a team aboard the hull, a hunter drops whatever else it was after.
  const boarded = w.enemies.some((e) => e.alive && aboard(e));
  for (const d of out) {
    const current = d.targetId != null ? w.enemies.find((e) => e.id === d.targetId) : undefined;
    const e = !on || (d.bursts ?? 0) <= 0 ? null : current && huntable(w, def, current) && (!boarded || aboard(current)) ? current : pick();
    d.targetId = e?.id ?? null;
    d.task = e ? 'hunt' : 'return';
  }
  const target = on && rack.some((g) => g.bursts > 0) ? pick() : null;
  if (target) launchHunters(w, site, i, def, rack, target);
}

/** Every docked hunter with a loaded gun, out after `prey`. Returns how many went. */
function launchHunters(w: World, site: BaySite, i: number, def: HunterBayModule, rack: NonNullable<BayState['rack']>, prey: Enemy): number {
  let n = 0;
  for (let k = rack.length - 1; k >= 0; k--) {
    const g = rack[k]!;
    if (g.bursts <= 0) continue;
    rack.splice(k, 1);
    launch(w, site, i, def, { task: 'hunt', target: null, spot: freeSpot(w, i), cooldown: 0, bursts: g.bursts, targetId: prey.id });
    n++;
  }
  return n;
}

/**
 * Dev console: every docked sentinel, or every docked hunter with a loaded gun (when there's prey in
 * reach), out now. They carry on by their own rules after. Returns how many went.
 */
export function launchDrones(w: World, kind: 'sentinels' | 'hunters'): number {
  let n = 0;
  baySites(w.behemoth).forEach((site, i) => {
    const bay = site.bay;
    if (!site.live || !bay || bay.def.kind !== kind || bay.integrity.hp <= 0) return;
    const out = w.drones.filter((d) => d.alive && d.bay === i).length;
    if (bay.def.kind === 'sentinels') {
      for (let k = out; k < bay.loads; k++, n++) launchSentinel(w, site, i, bay.def);
      return;
    }
    const prey = huntTarget(w, bay.def);
    if (prey) n += launchHunters(w, site, i, bay.def, rackOf(bay as HunterBay, out), prey);
  });
  return n;
}

/** Fly to the prey's circle (or home), drain power, and fire a burst at it when there's a line. */
function flyHunter(w: World, site: BaySite, d: Drone, def: HunterBayModule, dt: number): void {
  const b = w.behemoth;
  const e = d.task === 'hunt' ? w.enemies.find((u) => u.id === d.targetId) : undefined;
  let goal = site.pad();
  if (e) {
    const a = circling(w, def, d.spot, def.orbit);
    goal = { x: e.x + Math.cos(a) * def.orbit, y: e.y + Math.sin(a) * def.orbit };
  }
  const there = approach(d, goal, def.speed * dt);
  d.working = false;
  if (!e) {
    // Home: docked, its gun back in the rack (to be reloaded if it's empty).
    if (there) {
      d.alive = false;
      (site.bay as HunterBay).rack?.push({ bursts: d.bursts ?? 0, wait: 0 });
    }
    return;
  }
  d.cooldown = Math.max(0, (d.cooldown ?? 0) - dt);
  if (!drawPower(b, def, dt) || d.cooldown > TIMER_SLACK) return;
  const gun = WEAPONS[def.gun];
  const spec = gun.projectile;
  if (spec.kind !== 'bullet') return;
  const dist = Math.hypot(e.x - d.x, e.y - d.y);
  // Every player round passes low cover while the hull is legged (SPEC §5.5), a drone's too.
  if (dist - e.def.radius > spec.range || w.terrain.lineBlocked(d.x, d.y, e.x, e.y, legged(b))) return;
  // Lead it by the round's flight.
  const lead = dist / spec.speed;
  const angle = Math.atan2(e.y + e.vy * lead - d.y, e.x + e.vx * lead - d.x);
  d.heading = angle;
  const fired = w.projectiles.length;
  spawnProjectile(w, 'player', gun, d.x + Math.cos(angle) * gun.muzzle, d.y + Math.sin(angle) * gun.muzzle, angle, { rng: w.droneRng });
  // A hunter's rounds are the one thing that hits a sapper team aboard the hull (SPEC §7.5).
  for (let i = fired; i < w.projectiles.length; i++) w.projectiles[i]!.hunter = true;
  d.cooldown = gun.reload;
  d.bursts = (d.bursts ?? 0) - 1;
  if (d.bursts > 0) return;
  // The magazine is spent: home to rearm.
  const bay = site.bay as HunterBay;
  bay.magazines = Math.max(0, bay.magazines - 1);
  d.task = 'return';
  d.targetId = null;
}

/** The treads turn again: the chassis' own set comes back at the revive's share and the stand ends. */
function finishRevive(w: World, def: DroneBayModule): void {
  const b = w.behemoth;
  const treads = component(b, 'treads')!;
  treads.hp = Math.max(treads.hp, treads.max * def.revive.fraction);
  b.immobilized = false;
  w.revived = true;
  w.revive = null;
  endLastStand(w);
  w.events.push({ type: 'revived', x: b.x, y: b.y });
}

function loseDrone(w: World, d: Drone): void {
  if (!d.alive) return;
  d.alive = false;
  const bay = baySites(w.behemoth)[d.bay]?.bay;
  if (bay && isDroneBay(bay.def)) {
    bay.loads = Math.max(0, bay.loads - 1);
    // A hunter's magazine goes down with it.
    if (bay.def.kind === 'hunters' && (d.bursts ?? 0) > 0) bay.magazines = Math.max(0, bay.magazines - 1);
  }
  w.events.push({ type: 'droneLost', x: d.x, y: d.y });
}

/** The drone a point is on, if any (enemy rounds hit drones before the hull). */
export function droneAt(w: World, x: number, y: number): Drone | undefined {
  return w.drones.find((d) => d.alive && Math.hypot(x - d.x, y - d.y) <= d.radius);
}

export function damageDrone(w: World, d: Drone, amount: number): void {
  d.hp -= amount;
  if (d.hp <= 0) loseDrone(w, d);
}

/** A blast catches every drone in reach. */
export function blastDrones(w: World, x: number, y: number, radius: number, damage: number): void {
  for (const d of w.drones) if (d.alive && Math.hypot(d.x - x, d.y - y) <= radius + d.radius) damageDrone(w, d, damage);
}

/**
 * An enemy round bursting (an artillery shell coming down, a round with a blast going off on the
 * hull or the trailer): it catches the sentinels and hunters in reach. Repair drones keep the hits
 * they always took (rounds that reach them, terrain blasts: `blastDrones`).
 */
export function burstOnDrones(w: World, x: number, y: number, radius: number, damage: number): void {
  if (w.drones.length === 0) return;
  const sites = baySites(w.behemoth);
  for (const d of w.drones) {
    const kind = sites[d.bay]?.bay?.def.kind;
    if (d.alive && kind !== 'drones' && Math.hypot(d.x - x, d.y - y) <= radius + d.radius) damageDrone(w, d, damage);
  }
}

/** What kind of drone it is: its bay's kind (repair drones, sentinels, hunters); null once the bay is gone. */
export function droneKind(b: BehemothState, d: Drone): ModuleDef['kind'] | null {
  return baySites(b)[d.bay]?.bay?.def.kind ?? null;
}
