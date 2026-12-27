import type { CarrierDef } from '../content/behaviors';
import { ENEMIES, type EnemyDef, type EnemyId } from '../content/enemies';
import { enemyAt, enemyGenOf } from '../content/enemyGens';
import type { Gen } from '../content/upgrades';
import type { RoundSpec } from '../content/weapons';
import { dropPoint } from './ai/carrier';
import { spawnEnemy } from './enemies';
import type { Enemy } from './entities';
import { inFrame } from './frame';
import { damageEnemy } from './projectiles';
import { hashSeed, Rng } from './rng';
import { entryPoint, rollGen } from './spawner';
import type { World } from './world';

/**
 * The APC (SPEC §7.10, `EnemyDef.apc`): a tracked carrier with teams inside and riders on its deck.
 *
 * - **Bought** with its load (`drawLoad`, `fitLoad`, `apcPrice`): by a defenders' post, on a stream
 *   of its own (`apcPost` in sim/encounter.ts), and by an alert wave for a troop of a kind it carries
 *   inside (`waveApc`), so a battle that buys none draws as it did. Never drawn from a mix.
 * - **Inside** (`ApcState.inside`): kinds, not units. Nothing on the field reaches them; they come
 *   out of the rear ramp when it unloads, or spill out round the wreck, unhurt, when it is destroyed
 *   (`apcDestroyed`, `discharge`), but for the reactor's detonation, which takes them with it. An
 *   infantry regiment fills the hold alone, and comes out packed in one tile (`spawnEnemy`), then fans out.
 * - **Riders** (`Enemy.ai.carrier`): ordinary units carried on its deck (`carry`), out of sight
 *   when it is (`concealRiders`), holding their fire. Splash on the deck catches them as anyone;
 *   a round without a blast on the APC gives each a share of its damage (`hitDeck`). They jump
 *   down when it unloads, and are thrown off, alive, when it is destroyed.
 * - **The run** (`stepApc`, with the `carrier` behavior, sim/ai/carrier.ts): to its drop point,
 *   a stop, the riders down and the teams out, then the fight at the hull's flank.
 */

/** What an APC carries: the teams inside, by kind, and the squad or pair riding its deck (null: none). */
export interface ApcLoad {
  inside: EnemyId[];
  riders: EnemyId | null;
  /** The generation of the APC and everyone it carries, one purchase (SPEC §8.2a); missing = Gen 1. */
  gen?: Gen;
}

/** An APC's whole price: its own threat and its load's, at its generation. */
export function apcPrice(load: ApcLoad): number {
  return ['apc' as EnemyId, ...load.inside, ...(load.riders ? [load.riders] : [])].reduce((t, id) => t + enemyAt(id, load.gen).threat, 0);
}

/** The kinds of `table` that `mix` fields. */
function fielded(table: Partial<Record<EnemyId, number>>, mix: Partial<Record<EnemyId, number>>): EnemyId[] {
  return (Object.keys(table) as EnemyId[]).filter((id) => (table[id] ?? 0) > 0 && (mix[id] ?? 0) > 0);
}

/**
 * A load drawn on `rng` from the kinds the battle's mix fields (`ApcDef`'s weights): one team inside
 * (`first`, if one is aboard already: a wave's troop), a second `second` of the time, and riders
 * `ride` of the time. Null if the mix fields none of the kinds that ride inside. An infantry regiment
 * (SPEC §7.12) fills the hold alone: as `first`, or rolled for before anything else on `own`, a
 * stream of its own, at its weight's share of all the kinds inside, if it and the APC cost no more
 * than `room` (its riders then drawn on `own` too). Not bought, or with no `own`, the load is drawn
 * from the teams on `rng` exactly as it would be without it.
 */
export function drawLoad(rng: Rng, mix: Partial<Record<EnemyId, number>>, first?: EnemyId, own?: Rng, room = Infinity): ApcLoad | null {
  const a = ENEMIES.apc.apc!;
  const weight = (id: EnemyId) => a.inside[id]!;
  const sum = (ids: EnemyId[]) => ids.reduce((t, id) => t + weight(id), 0);
  const kinds = fielded(a.inside, mix);
  const whole = kinds.filter((id) => ENEMIES[id].regiment);
  const inner = kinds.filter((id) => !ENEMIES[id].regiment);
  const deck = fielded(a.riders, mix);
  const ridersOn = (r: Rng) => (deck.length > 0 && r.chance(a.ride) ? r.weighted(deck, (id) => a.riders[id]!)! : null);
  if (first && ENEMIES[first].regiment) return { inside: [first], riders: ridersOn(rng) };
  const fits = whole.filter((id) => apcPrice({ inside: [id], riders: null }) <= room + 1e-9);
  if (!first && own && fits.length > 0 && own.chance(sum(fits) / sum([...fits, ...inner]))) return { inside: [own.weighted(fits, weight)!], riders: ridersOn(own) };
  const lead = first ?? rng.weighted(inner, weight);
  if (!lead) return null;
  const inside = [lead];
  while (inside.length < a.seats && inner.length > 0 && rng.chance(a.second)) inside.push(rng.weighted(inner, weight)!);
  return { inside, riders: ridersOn(rng) };
}

/** The load cut down until it and the APC cost no more than `room`: the riders first, then the last teams; null if the APC and one team don't fit. */
export function fitLoad(load: ApcLoad, room: number): ApcLoad | null {
  let l = load;
  if (apcPrice(l) > room + 1e-9 && l.riders) l = { ...l, riders: null };
  while (apcPrice(l) > room + 1e-9 && l.inside.length > 1) l = { ...l, inside: l.inside.slice(0, -1) };
  return apcPrice(l) <= room + 1e-9 ? l : null;
}

/** An APC put down at (x, y) with its load: the teams inside, the riders on its deck, all at the load's generation. */
export function fieldApc(w: World, load: ApcLoad, x: number, y: number): Enemy {
  const e = spawnEnemy(w, 'apc', x, y, load.gen);
  const b = w.behemoth;
  e.ai.apc = { phase: 'run', t: 0, inside: [...load.inside], riders: [], side: y > b.y ? 1 : y < b.y ? -1 : e.ai.orbitDir, seen: 0 };
  if (load.riders) {
    const from = w.enemies.length;
    spawnEnemy(w, load.riders, x, y, load.gen);
    for (const r of w.enemies.slice(from)) {
      r.ai.carrier = e.id;
      e.ai.apc.riders.push(r.id);
    }
  }
  carry(w, e);
  return e;
}

/**
 * A troop an alert wave drew (`id`, not yet put down) may come in an APC (SPEC §7.10): one of a kind
 * it carries inside does at `ApcDef.wave` × the APC's weight in the battle's mix, rolled on a stream
 * of its own (so a battle that buys none draws as it did), as the first team of a load drawn there,
 * cut to `room` (threat). It drives in from ahead (from a side it would mostly come in level with the
 * hull or behind it, too late to get ahead), its generation and its load's rolled on the waves' stream
 * once it can (SPEC §8.2a). Returns the load it came with, its generation on it, for the wave to pay;
 * null when it doesn't.
 */
export function waveApc(w: World, id: EnemyId, room: number): ApcLoad | null {
  const a = ENEMIES.apc.apc!;
  const odds = (w.mix.apc ?? 0) * a.wave;
  if (odds <= 0 || !((a.inside[id] ?? 0) > 0)) return null;
  const rng = new Rng(hashSeed(w.seed, 0xa9c1, w.nextId));
  if (!rng.chance(odds)) return null;
  const load = fitLoad(drawLoad(rng, w.mix, id)!, room);
  if (!load) return null;
  const at = entryPoint(w, ENEMIES.apc, 'ahead');
  if (!at) return null;
  const gen = rollGen(w.gens, (g) => apcPrice({ ...load, gen: g }), room);
  const bought = gen > 1 ? { ...load, gen } : load;
  fieldApc(w, bought, at.x, at.y);
  return bought;
}

/** Its riders still on its deck (the dead and the gone dropped from its list). */
function ridersOf(w: World, e: Enemy): Enemy[] {
  const s = e.ai.apc;
  if (!s) return [];
  const riders = s.riders.flatMap((id) => w.enemies.find((o) => o.id === id && o.alive && o.ai.carrier === e.id) ?? []);
  s.riders = riders.map((r) => r.id);
  return riders;
}

/** Puts its riders on its deck where `ApcDef.deck` says, moving and facing as it does. */
function carry(w: World, e: Enemy): void {
  const deck = e.def.apc!.deck;
  const riders = ridersOf(w, e);
  const c = Math.cos(e.heading);
  const s = Math.sin(e.heading);
  riders.forEach((r, i) => {
    const across = (i - (riders.length - 1) / 2) * deck.spacing;
    r.x = e.x + c * deck.x - s * across;
    r.y = e.y + s * deck.x + c * across;
    r.heading = r.turret = e.heading;
    r.vx = e.vx;
    r.vy = e.vy;
    r.windup = 0;
    r.salvoLeft = 0;
  });
}

/** Ground a soldier stands on at (x, y), inside the field. */
function footing(w: World, def: EnemyDef, x: number, y: number): boolean {
  return y > def.radius && y < w.terrain.height - def.radius && w.terrain.speedAt(x, y, def.mobility) > 0;
}

/** The first of these spots round the APC (hull space) a unit of `def` can stand on; the APC's own spot if none. */
function spotBy(w: World, e: Enemy, def: EnemyDef, spots: readonly { x: number; y: number }[]): { x: number; y: number } {
  const c = Math.cos(e.heading);
  const s = Math.sin(e.heading);
  for (const p of spots) {
    const at = { x: e.x + c * p.x - s * p.y, y: e.y + s * p.x + c * p.y };
    if (footing(w, def, at.x, at.y)) return at;
  }
  return { x: e.x, y: e.y };
}

/** A unit down on the ground at `at`, in sight `ApcDef.show` s. */
function setDown(e: Enemy, r: Enemy, at: { x: number; y: number }): void {
  r.x = at.x;
  r.y = at.y;
  r.vx = 0;
  r.vy = 0;
  r.exposed = Math.max(r.exposed, e.def.apc!.show);
}

/**
 * Its riders off the deck onto the ground beside it, the first on the side away from the hull, the
 * next on the other, and so on (the other side, or behind, if that's no ground). Jump troops land
 * ready to leap, one after the other. Returns how many got down.
 */
function dropRiders(w: World, e: Enemy): number {
  const riders = ridersOf(w, e);
  const s = e.ai.apc!;
  s.riders = [];
  const away = s.side * (Math.sign(Math.cos(e.heading)) || 1);
  riders.forEach((r, i) => {
    delete r.ai.carrier;
    const side = i % 2 === 0 ? away : -away;
    const off = e.def.radius + r.def.radius + 2;
    setDown(e, r, spotBy(w, e, r.def, [{ x: 0, y: side * off }, { x: 0, y: -side * off }, { x: -off, y: 0 }]));
    const j = r.ai.jump;
    if (j && r.def.jump) Object.assign(j, { phase: 'ground', t: (i % 2) * r.def.jump.air, down: r.def.jump.ready, fromX: r.x, fromY: r.y, toX: r.x, toY: r.y, side: 0 });
  });
  return riders.length;
}

/** The next team out of the rear ramp, onto the ground behind it (beside it, if that's no ground), facing back. */
function unload(w: World, e: Enemy): void {
  const kind = e.ai.apc!.inside.shift()!;
  const def = ENEMIES[kind];
  const back = e.def.apc!.back + def.radius;
  const off = e.def.radius + def.radius + 2;
  const team = letOut(w, e, kind, [{ x: -back, y: 0 }, { x: -back, y: off }, { x: -back, y: -off }, { x: 0, y: off }, { x: 0, y: -off }]);
  team.heading = team.turret = e.heading + Math.PI;
}

/** A team of `kind` let out of the APC onto the first of `spots` (hull space) it can stand on, in sight a while, of the APC's generation. */
function letOut(w: World, e: Enemy, kind: EnemyId, spots: readonly { x: number; y: number }[]): Enemy {
  const at = spotBy(w, e, ENEMIES[kind], spots);
  const team = spawnEnemy(w, kind, at.x, at.y, enemyGenOf(e.def));
  setDown(e, team, at);
  w.events.push({ type: 'apcUnload', id: e.id, unit: kind, team: team.id, x: at.x, y: at.y });
  return team;
}

/** Under this speed (units/s) it counts as stopped, and the ramp can come down. */
const STOPPED = 2;

/**
 * Whether a unit, of any kind, is riding an APC's deck (from `stepEnemies`, asked of every unit: the
 * kind's row in sim/unitKinds.ts). One that is is carried by it and holds its fire (`carry`), so the
 * enemy step passes it over.
 */
export function riding(_w: World, e: Enemy): boolean {
  return e.ai.carrier !== undefined;
}

/** Whom an APC keeps clear of (from `moveEnemy`, the kind's row in sim/unitKinds.ts): everyone but the riders on its own deck, as the world without them. */
export function withoutRiders(w: World, e: Enemy): World {
  return { ...w, enemies: w.enemies.filter((o) => o.ai.carrier !== e.id) };
}

/**
 * An APC's step (from `stepEnemies`, after it has moved): on its run, whether it has reached its drop
 * point (`dropPoint`, within `arrive`, on screen), run out of time on screen (`late`), or fallen back
 * level with the hull's nose (a straggler that can't get ahead of it now); stopping;
 * stopped, the riders jump down at once, the ramp comes down in `ramp` s and a team comes out every
 * `each` s; then it fights. Its riders are carried. Returns whether it may aim and fire: only once
 * it has unloaded.
 */
export function stepApc(w: World, e: Enemy, dt: number): boolean {
  const s = e.ai.apc;
  if (!s) return true;
  const a = e.def.apc!;
  const d = e.def.behavior as CarrierDef;
  switch (s.phase) {
    case 'run': {
      if (!inFrame(w.frame, e)) break;
      s.seen += dt;
      const p = dropPoint(e, d, w);
      const b = w.behemoth;
      if (Math.hypot(p.x - e.x, p.y - e.y) <= d.arrive || s.seen >= d.late || e.x <= b.x + b.chassis.length / 2) s.phase = 'halt';
      break;
    }
    case 'halt':
      if (Math.hypot(e.vx, e.vy) >= STOPPED) break;
      e.vx = 0;
      e.vy = 0;
      s.phase = 'drop';
      s.t = 0;
      w.events.push({ type: 'apcDrop', id: e.id, x: e.x, y: e.y, heading: e.heading, riders: dropRiders(w, e) });
      break;
    case 'drop':
      // Held where it stopped: its troops getting down about it don't shove it round.
      e.vx = 0;
      e.vy = 0;
      s.t += dt;
      if (s.t < a.ramp) break;
      if (s.inside.length === 0) {
        s.phase = 'fight';
        break;
      }
      unload(w, e);
      s.t = a.ramp - a.each;
      break;
    case 'fight':
      break;
  }
  carry(w, e);
  return s.phase === 'fight';
}

/**
 * A round without a blast struck the APC (a bullet, solid shot, a beam): each rider on its deck takes
 * `deckShare` of its damage, as splash. (One with a blast catches them in it, as it would anyone.)
 */
export function hitDeck(w: World, e: Enemy, spec: RoundSpec, amount: number): void {
  if (!e.def.apc) return;
  for (const r of ridersOf(w, e)) damageEnemy(w, r, spec, amount * e.def.apc.deckShare, 'splash');
}

/**
 * The APC is destroyed (from `destroyEnemy`, the kind's row in sim/unitKinds.ts, after everything
 * common to a kill): the riders are thrown off its deck alive (what killed it may still catch
 * them). The teams inside stay aboard the wreck for now, to be discharged at the end of the step
 * (`dischargeWrecks`), past whatever destroyed it, so they come out unhurt. Only the reactor's
 * detonation (the one thing that destroys the hull) takes them with it.
 */
export function apcDestroyed(w: World, e: Enemy): void {
  const s = e.ai.apc;
  if (!s) return;
  const lost = w.behemoth.destroyed ? s.inside.length : 0;
  if (lost > 0) s.inside = [];
  const thrown = dropRiders(w, e);
  if (lost > 0 || thrown > 0) w.events.push({ type: 'apcLost', id: e.id, x: e.x, y: e.y, inside: lost, thrown });
}

/** A wreck's teams out round it, each on a spot of its own: behind it, ahead of it, then off its corners and sides. */
function discharge(w: World, e: Enemy): void {
  const s = e.ai.apc!;
  s.inside.forEach((kind, i) => {
    const def = ENEMIES[kind];
    const back = e.def.apc!.back + def.radius;
    const off = e.def.radius + def.radius + 2;
    const ring = [{ x: -back, y: 0 }, { x: back, y: 0 }, { x: -back, y: off }, { x: back, y: -off }, { x: -back, y: -off }, { x: back, y: off }];
    letOut(w, e, kind, [...ring.slice(i), ...ring.slice(0, i)]);
  });
  s.inside = [];
}

/**
 * What an APC's teams inside cost the battle (for the alert clock's cap: they are on the field, if not
 * yet out). What it holds, added to its own threat (from `liveThreat`, sim/spawner.ts: the kind's row
 * in sim/unitKinds.ts).
 */
export function insideThreat(e: Enemy): number {
  return e.ai.apc?.inside.reduce((t, id) => t + enemyAt(id, enemyGenOf(e.def)).threat, 0) ?? 0;
}

/**
 * A wreck destroyed this step discharges the teams it still holds (`apcDestroyed`), at the end of
 * the step after every hit of it, so nothing that hit the APC touches them.
 */
export function dischargeWrecks(w: World): void {
  for (const e of w.enemies) if (!e.alive && e.ai.apc && e.ai.apc.inside.length > 0) discharge(w, e);
}

/** Riders are seen when their APC is, and not when it isn't (after the concealment step). */
export function concealRiders(w: World): void {
  for (const r of w.enemies) {
    if (!r.alive || r.ai.carrier === undefined) continue;
    const e = w.enemies.find((o) => o.id === r.ai.carrier);
    if (e) r.hidden = e.hidden;
  }
}
