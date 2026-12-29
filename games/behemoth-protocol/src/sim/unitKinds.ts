import type { EnemyDef, GunTarget, Served } from '../content/enemies';
import type { Velocity } from './ai/nav';
import { apcDestroyed, insideThreat, riding, stepApc, withoutRiders } from './apc';
import { bearsOn, boatSpeed, boatTarget, goesDown, underDeck, wreckAhead } from './boat';
import { againstHull, goesUp, ownFire, runDown, worthPulse } from './bomb';
import { commandEnds, pacing } from './command';
import type { Enemy } from './entities';
import type { KillCause } from './events';
import type { Box } from './math';
import { fieldPair, halfPair, mayFire, moveJump, settleJump } from './jumpTroops';
import { stepLaserTower } from './laser';
import { maskOn, stepMask } from './mask';
import { served } from './radar';
import { crowds, fallen, firing, lastLeft, muster, oneHit, share, spread, toFringe } from './regiment';
import { boarding, sapperCourse, stepSapper, unspent } from './sappers';
import { shieldStop } from './shield';
import { lidDown, stepLid, underSand, unfound } from './trapdoor';
import type { World } from './world';

/**
 * The unit kinds, one table. A kind is a unit with rules of its own: an optional block on its
 * definition (`EnemyDef.sappers`, `.jump`, …, content/enemies.ts) and a file here in `sim/` that
 * holds the rules. This table names every kind and what each answers when shared code asks
 * (`UNIT_KINDS`: a row a kind, a hook a question). Shared code asks through it and tests no kind's
 * block itself; so far: the file that holds the spawn, the destroy, and the enemy step, all of it
 * (`spawnEnemy` with `makeEnemy`, `destroyEnemy`, `stepEnemies` with `moveEnemy` and `fireRound`,
 * sim/enemies.ts); the landing of a hit (`damageEnemy`, sim/projectiles.ts); whether a unit is out of
 * reach (`sealed`, sim/entities.ts); the hull's rounds, laser, and slugs where a shield's plate
 * may stop them (sim/projectiles.ts, sim/rail.ts); a unit run down (`crushUnder`, sim/collision.ts);
 * the reactor's detonation (`detonate`, sim/detonation.ts); whether an EMP pulse on Auto is worth
 * its power (`pulseWorth`, sim/emp.ts); a unit's threat and the live enemies' (`unitThreat`,
 * `liveThreat`, sim/spawner.ts); whether a unit is hidden (`concealed`, sim/concealment.ts); and whom
 * a unit keeps clear of (`separation`, sim/ai/nav.ts).
 *
 * **Two sorts of hook.** The first is a question about a unit of the kind's own (`OwnHooks`): it is
 * asked of the kinds on that unit's definition (`kindsOf`, `firstHook`). The second is what a kind
 * gives the units round it, whatever their kinds (`RoundHooks`: a jeep's pace, a radar's aid, a ride on
 * an APC's deck), or sets in the way of the hull's fire (a shield's plate): it is asked of the table
 * about any unit or any shot (`anyKind`).
 *
 * **A new kind is a file and a row.** Its rules go in a file of its own, each one shared code calls an
 * exported `function` there; its row goes in `UNIT_KINDS`, placed by the order below. A new optional
 * field on `EnemyDef` fails the typecheck until it is a row here or a line in `NOT_A_KIND` saying
 * why it is not a kind. A question no kind has been asked before is a new optional hook on
 * `OwnHooks` or `RoundHooks` and one line where it is asked: no row built before it changes.
 *
 * **The order, and why it must not move.** A battle is pinned by its seed: the seeded tests and
 * the bench replay it draw for draw. A hook may draw from the world's seeded streams or
 * step a clock of its unit's, so who is asked, and when, is part of the battle. As the enemy step
 * asks, each step:
 *
 * 1. With the Behemoth destroyed, each living unit's kinds are asked `hullGone` and nothing else is
 *    stepped (a soldier in the air comes down; everyone else holds).
 * 2. Otherwise `paces` is asked of the table once, before any unit is stepped: the command jeeps at
 *    work are gathered then, and not again that step.
 * 3. The units are walked in the live list's order. A unit added during the walk (an APC's teams
 *    let out) is reached by the same walk.
 * 4. For a unit, after the stunned have been passed over, and then the carried (`carries`, asked of
 *    the table about every unit that is not stunned):
 *    - `moves`, each kind in the rows' order (jump before sappers); the first that says it moved
 *      ends the asking, and the common move is not made.
 *    - Else the common move: `course` in place of its behavior's (the first kind with one); then
 *      the keeping clear added to it, `clearOf` saying of whom; then each kind's `push` added after
 *      that, an addition of its own; then `topSpeed` in place of its definition's (the first kind
 *      with one); then, by a hull at a stop in the last stand only, `boards` (each kind in the rows'
 *      order, the first that says so answering); then on each axis, x before y, `crowds` asked
 *      last, after the terrain and the hull.
 *    - `ends`: the first kind that says so ends the unit's step there.
 *    - `mayFire`: **the first kind on the unit with this hook decides, and the ones after it are not
 *      asked**, since asking steps them (a lid, a mask, an APC's run).
 *    - Only a unit found free to fire is asked its reload's pace (of what `paces` gave back); then
 *      `fires` (the first kind with one) in place of the common aim and fire. The common aim asks
 *      `aims` (the first kind with one) what the main gun goes for, in place of its definition's.
 *    - As each round leaves a gun, `aids` is asked of the table about the unit firing.
 *
 * As a unit is bought (`spawnEnemy`): `fields`, of the first kind with one, in place of the one unit
 * (it draws: a regiment's line and pack, and every unit it makes its own cooldowns and orbit). As
 * each unit is made (`makeEnemy`): `starts`, each kind in the rows' order, after its record is built
 * and its draws are made, before it is put on the field.
 *
 * As a unit dies (`destroyEnemy`): `uncounted` first, before anything is counted (the first kind that
 * says so ends it there); then the kill is counted and its event raised; then `dies`, each kind in
 * the rows' order; then the common rules (the wreck's fire, unless a kind says it `sinks`, each kind
 * in the rows' order until one says so, asked only of a vehicle not crushed or lost to the ground;
 * the salvage, the objective, the train); then `leaves`, each kind in the rows' order (an APC before
 * a jeep).
 *
 * As a hit lands on a unit (`damageEnemy`, sim/projectiles.ts): `ignores` first, each kind in the
 * rows' order (the first that says so ends the hit there, and nothing after is asked); then whether
 * the unit is sealed; then `takes`, of the first kind with one, in place of the common figure, whose
 * factors are then not worked out (a direct hit's `facingHit` is raised in working them out). When
 * the hit has left it nothing and it was not dead already: `scores`, of the first kind with one, and
 * a field trial counts the kill or not; then the unit is destroyed (so `scores` is asked before
 * `uncounted`, which takes a rifleman off the count `scores` reads).
 *
 * Whether a unit is sealed (`sealed`, sim/entities.ts, asked there and by everything that aims or
 * reaches): its own tests first (in a tunnel, on the hull, in the air), then `seals`, each kind in
 * the rows' order until one says so.
 *
 * The hull's fire asks `stops` of the table: a round in flight every time it moves (several times a
 * step for a fast one; never a lobbed shell), a laser and a slug once as each fires, before anything
 * else along its line.
 *
 * Three more places ask a unit's own kinds, each kind in the rows' order until one says so. Under the
 * hull's box or its trailer's (`crushUnder`, sim/collision.ts): `passes`, of a unit the box is over,
 * asked first (one that says so is passed over, as a unit on the hull or in the air is); then
 * `spares`, after the walker's feet have had theirs and the ones too big to crush are rammed; so
 * never under a walker but of a unit too heavy to step over. In the reactor's detonation (`detonate`, sim/detonation.ts): `succumbs`, of every living
 * unit not inside the full reach, in the live list's order, before its distance is tried against
 * the fringe (so of units far beyond it too). As an EMP on Auto weighs a pulse (`pulseWorth`,
 * sim/emp.ts, every step its emitter is ready and has the power): `merits`, of each unit a pulse can
 * knock out that is in reach and not knocked out already, in the live list's order; the first that
 * says so ends the asking.
 *
 * A unit's own threat (`unitThreat`, sim/spawner.ts, asked by the sum below, the autopilot, and the
 * music): `weighs`, of the first kind with one, in place of its kind's figure. The live enemies'
 * threat (`liveThreat`, sim/spawner.ts, read by the alert clock and the last stand's waves) is a sum
 * over the live list in its order, and of each living unit that is not a train's or the brake's
 * tank: `threatens`, each kind in the rows' order until one says no (the unit adds nothing then, and
 * nothing more is asked of it); then `counts`, of the first kind with one, in place of its own
 * threat (so `weighs` is not asked of it then); then `holds`, of the first kind with one, added to
 * that figure before the figure goes on the sum.
 *
 * Whether a unit is hidden (`concealed`, sim/concealment.ts, as each unit is made and of every living
 * unit each step): `hides`, of the first kind with one, asked first and in place of the common rule.
 * As a unit keeps clear of the others in the common move (`separation`, sim/ai/nav.ts): `cedes`, of
 * every other living unit it is handed (`clearOf` says which), near or far, in the live list's
 * order, each kind in the rows' order until one says so, before the two helpers that pass over a
 * team on the hull and a soldier in the air.
 *
 * **One order serves every question: the rows', top to bottom.** No unit carries two blocks today,
 * so it shows only where two meet on a made-up unit; it is the chains the step had, written once
 * (trapdoor, masked, jump, APC, regiment for who may fire; jump before sappers for who moves itself).
 * A hook of the second sort is the first row's that has one, and the rows after it are not asked; no
 * two rows have the same one today.
 *
 * **The import ring.** This file and the kinds' files import each other round through
 * sim/enemies.ts, and since `sealed` asks the table sim/entities.ts is in the ring too (it imports
 * `kindsOf` from here, its one import that is not a type); sim/emp.ts is in it as well. That works
 * because nothing runs as they load. So the table is built only from `function` declarations (they exist before any file of the
 * ring has run; a `const` arrow would not), no file of the ring exports a constant built from
 * another's export, and the table is read only inside a call.
 */

/** The optional fields of a unit's definition. */
type OptionalField = { [K in keyof EnemyDef]-?: {} extends Pick<EnemyDef, K> ? K : never }[keyof EnemyDef];

/**
 * The optional fields of `EnemyDef` that are not kinds, each with why: a setting the common rules
 * read, with no rules or state of its own. A field here has no row in `UNIT_KINDS` (the typecheck
 * refuses one in both, and one in neither).
 */
export const NOT_A_KIND = {
  facing: 'armor by the side struck: a table of numbers any vehicle has, read where a hit lands (`damageEnemy`)',
  target: 'what the main gun shoots at: the common aim reads it (`gunTarget`)',
  minRange: "a limit on the main gun's aim: the common aim reads it (`aimGun`)",
  turrets: 'more guns of the common sort: the common aim and fire lays each (`aimAndFire`)',
  ramDamage: "too big to crush: a number the collision's own rule reads (`ramBig`, sim/collision.ts)",
  callout: "the banner's words when it is first seen (`sight`)",
  crossfire: "an arc on the main gun's traverse: the common aim reads it (`aimGun`)",
  tailGun: "an arc on the main gun's traverse: the common aim reads it (`aimGun`)",
  pointDefense: "a gun against the hull's rounds, stepped for every unit that has one (`stepEnemyPointDefense`, sim/weapons.ts)",
  ecm: "a jammer several units carry (the hauler, the mobile radar), read where a missile is steered (`jam`, sim/projectiles.ts)",
  biome: 'where it is fielded, not what it does',
  allRound: 'armor the same on every face: a flag read where a hit lands and its face is told (`facingMultiplier`, `hitFacing`)',
  spin: "a turn of the whole hull while a mount has a target: the common aim makes it (`aimAndFire`) and the common steering leaves the heading to it then (`steerHull`)",
  explodes: "a blast queued as it dies, of the sort explosive terrain makes: the common rules of a death read it (`destroyEnemy`)",
  lockOn: "the main gun's telegraph, in the common aim (`aimGun`, `breakLock`)",
  offscreen: 'a flag the common aim reads (`aimGun`)',
  notFirst: 'when it may be bought (`battleWorldOptions`)',
  rare: 'how it is bought (`drawUnit`, sim/spawner.ts)',
  ownStream: 'how it is bought (`drawUnit`, sim/spawner.ts)',
  theme: "the music's (`HeatGauge`)",
  gen: "its generation: figures stepped on a copy of the row, read as any unit's are (`enemyAt`, content/enemyGens.ts)",
} as const satisfies Partial<Record<OptionalField, string>>;

/** A unit kind: every optional field of `EnemyDef` not in `NOT_A_KIND`, by the block's own name. */
export type UnitKind = Exclude<OptionalField, keyof typeof NOT_A_KIND>;

/**
 * What a kind answers about a unit of its own (the first sort of hook): asked of the kinds on that
 * unit's definition. Every hook is optional: a kind has only the ones it needs.
 */
export interface OwnHooks {
  /**
   * As one is bought: what that puts on the field, in place of the one unit. `make` makes one unit
   * of it at a spot (and makes that unit's draws). Returns the unit the buyer is handed.
   */
  fields?: (w: World, def: EnemyDef, x: number, y: number, make: (x: number, y: number) => Enemy) => Enemy;
  /** As each unit is made: what it starts with, set before it is on the field. */
  starts?: (w: World, e: Enemy) => void;
  /** With the Behemoth destroyed: what the unit still does (nothing else is stepped then). */
  hullGone?: (w: World, e: Enemy, dt: number) => void;
  /** It moves itself this step, in place of the common move: true if it did (false: the common move takes it). */
  moves?: (w: World, e: Enemy, dt: number) => boolean;
  /** In the common move: where it means to go, in place of its behavior's step. */
  course?: (w: World, e: Enemy, dt: number) => Velocity;
  /** In the common move: whom it keeps clear of, as the world with only those units in it. */
  clearOf?: (w: World, e: Enemy) => World;
  /** In the common move: a push added to its course, after the keeping clear. */
  push?: (w: World, e: Enemy) => Velocity;
  /** In the common move: its top speed now, in place of its definition's `maxSpeed` (the ground still slows it). */
  topSpeed?: (w: World, e: Enemy) => number;
  /**
   * In the common move, by a hull at a stop in the last stand: whether it is making for the hull's
   * side to board it, so walks up to the side (any other unit is kept off the whole footprint).
   */
  boards?: (w: World, e: Enemy) => boolean;
  /** In the common move: whether its step to (x, y) is refused (it would crowd its own). */
  crowds?: (w: World, e: Enemy, x: number, y: number) => boolean;
  /** After it has moved: whether its step ends there. */
  ends?: (w: World, e: Enemy) => boolean;
  /** Whether it may aim and fire this step. Asking steps the kind's own clock, so it is asked once a step. */
  mayFire?: (w: World, e: Enemy, dt: number) => boolean;
  /** It aims and fires by its own rules, in place of the common aim and fire; its reload counts down at `pace`. */
  fires?: (w: World, e: Enemy, dt: number, pace: number) => void;
  /** In the common aim: what its main gun goes for now, in place of its definition's `target`. It is handed no world: it must change nothing. */
  aims?: (e: Enemy) => GunTarget;
  /**
   * Whether it has sealed itself off now, out of reach of everything but the treads (`sealed`,
   * sim/entities.ts). It is handed no world: `sealed` has none.
   */
  seals?: (e: Enemy) => boolean;
  /** As a hit lands on it, asked first: whether a hit from this cause does it nothing. */
  ignores?: (w: World, e: Enemy, cause: KillCause) => boolean;
  /**
   * As a hit lands on it: what a hit of `amount` deals it, in place of the common figure (the
   * amount by its class's, its armor's, and its cover's factors).
   */
  takes?: (w: World, e: Enemy, amount: number) => number;
  /**
   * As a hit destroys it (it was not dead already): whether a field trial may count the kill
   * (`trialKill`, sim/trials.ts). Asked before its death is (`uncounted`), and it must change nothing.
   */
  scores?: (w: World, e: Enemy) => boolean;
  /**
   * As it dies: whether its death is no kill, so that it is counted nowhere, pays nothing, and
   * nothing more follows it. Asked before anything is counted, and once a death: asking may count it.
   */
  uncounted?: (w: World, e: Enemy, cause: KillCause) => boolean;
  /** A kill: what its death sets off, once the kill is counted and its event raised, before its wreck burns and its salvage is paid. */
  dies?: (w: World, e: Enemy, cause: KillCause) => void;
  /** A kill of a vehicle, not crushed or lost to the ground: whether it goes down where it died, so that no wreck of it burns there. */
  sinks?: (w: World, e: Enemy) => boolean;
  /** A kill: what it leaves behind, after everything common to a kill (the wreck's fire, the salvage, the objective, the train). */
  leaves?: (w: World, e: Enemy, cause: KillCause) => void;
  /** Under the hull's box or its trailer's (`box`): whether the box passes over it untouched (`crushUnder`, sim/collision.ts). */
  passes?: (w: World, e: Enemy, box: Box) => boolean;
  /**
   * Under the hull's box or its trailer's, small enough to crush: whether running it down costs
   * nothing, so that it is destroyed with no obstacle paid for (`crushUnder`, sim/collision.ts).
   */
  spares?: (w: World, e: Enemy) => boolean;
  /**
   * In the reactor's detonation, beyond its full reach: whether the fringe kills it outright, in
   * place of the falling-off damage (`detonate`, sim/detonation.ts).
   */
  succumbs?: (w: World, e: Enemy) => boolean;
  /** In reach of an EMP emitter on Auto, and working: whether it alone is worth a pulse (`pulseWorth`, sim/emp.ts). */
  merits?: (w: World, e: Enemy) => boolean;
  /**
   * Its own threat, in place of its kind's figure (`unitThreat`, sim/spawner.ts). It is handed no
   * world: `unitThreat` has none.
   */
  weighs?: (e: Enemy) => number;
  /** In the live enemies' threat (`liveThreat`, sim/spawner.ts): whether it counts at all (a kind with no say counts). */
  threatens?: (e: Enemy) => boolean;
  /** In the live enemies' threat: what it counts, in place of its own threat (so `weighs` is not asked then). */
  counts?: (e: Enemy) => number;
  /** In the live enemies' threat: what is added to its figure for what it holds that is not yet a unit on the field. */
  holds?: (e: Enemy) => number;
  /** Whether it is hidden now, in place of the common rule of cover and smoke (`concealed`, sim/concealment.ts). */
  hides?: (w: World, e: Enemy) => boolean;
  /**
   * Whether the units round it need not keep clear of it (`separation`, sim/ai/nav.ts). It is handed
   * no world: the one `separation` has may hold only some of the units (`clearOf`).
   */
  cedes?: (e: Enemy) => boolean;
}

/**
 * What a kind gives the units round it (the second sort of hook): asked of the table about any unit,
 * whatever that unit's own kinds (`anyKind`). Every hook is optional.
 */
export interface RoundHooks {
  /**
   * Asked once a step, before any unit is stepped: its units at work are gathered then, and what it
   * returns gives any unit's reload pace under them for the rest of that step (×; 1 for a unit it
   * gives nothing).
   */
  paces?: (w: World) => (e: Enemy) => number;
  /** Whether it carries this unit: the enemy step passes a carried unit over (it neither moves itself nor fires), but for its first sighting. */
  carries?: (w: World, e: Enemy) => boolean;
  /** What it does for this unit's fire as a round leaves its gun; null for nothing. */
  aids?: (w: World, e: Enemy) => Served | null;
  /**
   * Where a flat shot of the hull's from (x0, y0) to (x1, y1) is stopped by what this kind sets in its
   * way, as a share of the way (0–1); null if nothing of its is.
   */
  stops?: (w: World, x0: number, y0: number, x1: number, y1: number) => number | null;
}

/** A kind's row: its hooks, of both sorts. */
export interface KindHooks extends OwnHooks, RoundHooks {}

/**
 * Every kind's row, **in the order a unit's kinds are asked** (see the head of this file: the rows
 * are not in the alphabet's order, and must not be put in it). A kind shared code asks nothing of
 * has a row with no hook (the scrambler).
 */
export const UNIT_KINDS: Record<UnitKind, KindHooks> = {
  trapdoor: { mayFire: stepLid, seals: lidDown, hides: unfound, cedes: underSand },
  masked: { starts: maskOn, mayFire: stepMask },
  jump: { fields: fieldPair, hullGone: settleJump, moves: moveJump, mayFire, counts: halfPair },
  sappers: { moves: stepSapper, course: sapperCourse, boards: boarding, threatens: unspent },
  apc: { clearOf: withoutRiders, mayFire: stepApc, leaves: apcDestroyed, holds: insideThreat, carries: riding },
  regiment: { fields: muster, push: spread, crowds, mayFire: firing, takes: oneHit, scores: lastLeft, uncounted: fallen, succumbs: toFringe, weighs: share },
  laser: { fires: stepLaserTower },
  bomb: { ends: againstHull, ignores: ownFire, dies: goesUp, spares: runDown, merits: worthPulse },
  radar: { aids: served },
  command: { leaves: commandEnds, paces: pacing },
  shield: { stops: shieldStop },
  boat: { topSpeed: boatSpeed, crowds: wreckAhead, aims: boatTarget, mayFire: bearsOn, sinks: goesDown, passes: underDeck },
  // Shared code asks it nothing: its lock and the switch are stepped by the battle's step itself (`stepScramblers`, sim/scrambler.ts).
  scrambler: {},
};

/** What `kindsOf` has answered, by definition (read only inside `kindsOf`; built from no other file's export). */
const rowsOf = new WeakMap<EnemyDef, KindHooks[]>();

/**
 * The rows of the kinds a unit's definition carries, in the order they are asked; none for most
 * units. The answer is kept by the definition (it is asked several times a step of every unit, by
 * `sealed`), so the caller must not change the list, and a block put on a definition after it was
 * first asked about is not seen: a made-up unit is a new definition.
 */
export function kindsOf(def: EnemyDef): KindHooks[] {
  let rows = rowsOf.get(def);
  if (!rows) {
    rows = [];
    for (const kind in UNIT_KINDS) if (def[kind as UnitKind]) rows.push(UNIT_KINDS[kind as UnitKind]);
    rowsOf.set(def, rows);
  }
  return rows;
}

/** A hook of the first of `kinds` that has it (the first decides: the ones after it are not asked); undefined if none has. */
export function firstHook<H extends keyof OwnHooks>(kinds: readonly KindHooks[], hook: H): OwnHooks[H] {
  for (const k of kinds) if (k[hook]) return k[hook];
  return undefined;
}

/**
 * A hook of the second sort, for a question asked about any unit: the first row's that has it, in
 * the rows' order (the rows after it are not asked); undefined if no row has. The table is read
 * each time it is asked, and nothing is kept.
 */
export function anyKind<H extends keyof RoundHooks>(hook: H): RoundHooks[H] {
  for (const kind in UNIT_KINDS) {
    const h = UNIT_KINDS[kind as UnitKind][hook];
    if (h) return h;
  }
  return undefined;
}
