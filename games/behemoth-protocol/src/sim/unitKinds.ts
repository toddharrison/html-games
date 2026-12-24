import type { EnemyDef } from '../content/enemies';
import type { Velocity } from './ai/nav';
import { stepApc, withoutRiders } from './apc';
import { againstHull } from './bomb';
import type { Enemy } from './entities';
import { mayFire, moveJump, settleJump } from './jumpTroops';
import { stepLaserTower } from './laser';
import { stepMask } from './mask';
import { crowds, firing, spread } from './regiment';
import { sapperCourse, stepSapper } from './sappers';
import { stepLid } from './trapdoor';
import type { World } from './world';

/**
 * The unit kinds, one table. A kind is a unit with rules of its own: an optional block on its
 * definition (`EnemyDef.sappers`, `.jump`, …, content/enemies.ts) and a file here in `sim/` that
 * holds the rules. This table names every kind and what each answers when shared code asks
 * (`UNIT_KINDS`: a row a kind, a hook a question). Shared code asks a unit's kinds through it
 * (`kindsOf`) and tests no kind's block itself; so far the enemy step does (`stepEnemies` and its
 * `moveEnemy`, sim/enemies.ts).
 *
 * **A new kind is a file and a row.** Its rules go in a file of its own, each one the step calls an
 * exported `function` there; its row goes in `UNIT_KINDS`, placed by the order below. A new optional
 * field on `EnemyDef` fails the typecheck until it is a row here or a line in `NOT_A_KIND` saying
 * why it is not a kind. A question no kind has been asked before is a new optional hook on
 * `KindHooks` and one line where it is asked: no row built before it changes.
 *
 * **The order, and why it must not move.** A battle is pinned by its seed: the seeded tests and
 * the bench replay it draw for draw. A hook may draw from the world's seeded streams or
 * step a clock of its unit's, so who is asked, and when, is part of the battle. As the enemy step
 * asks, each step:
 *
 * 1. With the Behemoth destroyed, each living unit's kinds are asked `hullGone` and nothing else is
 *    stepped (a soldier in the air comes down; everyone else holds).
 * 2. Otherwise the command jeeps at work are gathered once, before any unit is stepped.
 * 3. The units are walked in the live list's order. A unit added during the walk (an APC's teams
 *    let out) is reached by the same walk.
 * 4. For a unit, after the stunned and the carried have been passed over:
 *    - `moves`, each kind in the rows' order (jump before sappers); the first that says it moved
 *      ends the asking, and the common move is not made.
 *    - Else the common move: `course` in place of its behavior's (the first kind with one); then
 *      the keeping clear added to it, `clearOf` saying of whom; then each kind's `push` added after
 *      that, an addition of its own; then on each axis, x before y, `crowds` asked last, after the
 *      terrain and the hull.
 *    - `ends`: the first kind that says so ends the unit's step there.
 *    - `mayFire`: **the first kind on the unit with this hook decides, and the ones after it are not
 *      asked**, since asking steps them (a lid, a mask, an APC's run).
 *    - Only a unit found free to fire is asked its reload's pace (a jeep's, `reloadPace`); then
 *      `fires` (the first kind with one) in place of the common aim and fire.
 *
 * **One order serves every question: the rows', top to bottom.** No unit carries two blocks today,
 * so it shows only where two meet on a made-up unit; it is the chains the step had, written once
 * (trapdoor, masked, jump, APC, regiment for who may fire; jump before sappers for who moves itself).
 *
 * **The import ring.** This file and the kinds' files import each other round through
 * sim/enemies.ts, and that works because nothing runs as they load. So the table is built only
 * from `function` declarations (they exist before any file of the ring has run; a `const` arrow
 * would not), no file of the ring exports a constant built from another's export, and the table is
 * read only inside a call.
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
  lockOn: "the main gun's telegraph, in the common aim (`aimGun`, `breakLock`)",
  offscreen: 'a flag the common aim reads (`aimGun`)',
  notFirst: 'when it may be bought (`battleWorldOptions`)',
  rare: 'how it is bought (`drawUnit`, sim/spawner.ts)',
  ownStream: 'how it is bought (`drawUnit`, sim/spawner.ts)',
  theme: "the music's (`HeatGauge`)",
} as const satisfies Partial<Record<OptionalField, string>>;

/** A unit kind: every optional field of `EnemyDef` not in `NOT_A_KIND`, by the block's own name. */
export type UnitKind = Exclude<OptionalField, keyof typeof NOT_A_KIND>;

/** What a kind answers to shared code. Every hook is optional: a kind has only the ones it needs. */
export interface KindHooks {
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
  /** In the common move: whether its step to (x, y) is refused (it would crowd its own). */
  crowds?: (w: World, e: Enemy, x: number, y: number) => boolean;
  /** After it has moved: whether its step ends there. */
  ends?: (w: World, e: Enemy) => boolean;
  /** Whether it may aim and fire this step. Asking steps the kind's own clock, so it is asked once a step. */
  mayFire?: (w: World, e: Enemy, dt: number) => boolean;
  /** It aims and fires by its own rules, in place of the common aim and fire; its reload counts down at `pace`. */
  fires?: (w: World, e: Enemy, dt: number, pace: number) => void;
}

/**
 * Every kind's row, **in the order a unit's kinds are asked** (see the head of this file: the rows
 * are not in the alphabet's order, and must not be put in it). A kind the enemy step asks nothing
 * of has a row with no hook yet.
 */
export const UNIT_KINDS: Record<UnitKind, KindHooks> = {
  trapdoor: { mayFire: stepLid },
  masked: { mayFire: stepMask },
  jump: { hullGone: settleJump, moves: moveJump, mayFire },
  sappers: { moves: stepSapper, course: sapperCourse },
  apc: { clearOf: withoutRiders, mayFire: stepApc },
  regiment: { push: spread, crowds, mayFire: firing },
  laser: { fires: stepLaserTower },
  bomb: { ends: againstHull },
  radar: {},
  command: {},
  shield: {},
};

/** The rows of the kinds a unit's definition carries, in the order they are asked; none for most units. */
export function kindsOf(def: EnemyDef): KindHooks[] {
  const rows: KindHooks[] = [];
  for (const kind in UNIT_KINDS) if (def[kind as UnitKind]) rows.push(UNIT_KINDS[kind as UnitKind]);
  return rows;
}

/** A hook of the first of `kinds` that has it (the first decides: the ones after it are not asked); undefined if none has. */
export function firstHook<H extends keyof KindHooks>(kinds: readonly KindHooks[], hook: H): KindHooks[H] {
  for (const k of kinds) if (k[hook]) return k[hook];
  return undefined;
}
