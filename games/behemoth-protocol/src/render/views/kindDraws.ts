import Phaser from 'phaser';
import type { EnemyDef } from '../../content/enemies';
import { aloft, altitude, type Enemy } from '../../sim/entities';
import { masked } from '../../sim/mask';
import { clamp } from '../../sim/math';
import type { UnitKind } from '../../sim/unitKinds';
import type { World } from '../../sim/world';
import { viewAngle } from '../../viewTransform';
import type { Pose } from '../interp';
import { jumpTrooper } from '../lit/heights/troops';
import { ENEMY_ART, JUMP_TROOPER, type EnemyArt } from '../oldPictures/placeholder';
import { jumpLook } from './jumpView';
import { dishTurn } from './radarView';
import { mastTurn } from './scramblerView';
import { boarderRide, sapperLook } from './sapperView';

/**
 * The unit kinds as drawn, one table: what a kind draws that a plain unit does not (`KIND_DRAWS`: a
 * row a kind, a hook a question the units' view asks, render/views/unitViews.ts). The drawing side's
 * twin of the sim's table (sim/unitKinds.ts `UNIT_KINDS`), keyed by the same names (`UnitKind`): the
 * sim may not import the drawing side, so what a kind draws cannot sit on the sim's rows. The units'
 * view asks a unit's kinds here and tests no kind's block itself.
 *
 * **Every kind is a row here or a line of `DRAWN_AS_ANY`**, saying why it draws as any unit does,
 * and the typecheck holds it: a new kind on `EnemyDef` (a row of the sim's table) in neither fails,
 * and so does one in both. A kind that draws in a way of its own gets a row whose hooks are its
 * drawing rules, each a `function` declaration below (as the sim's rows point at theirs; nothing
 * here imports the units' view, so there is no import ring, but the idiom is kept).
 *
 * **The rows are in the sim's rows' order** (masked, jump, sappers, bomb, radar, scrambler), and a hook is the
 * first of a unit's rows that has it: no unit carries two kinds today, so the order shows only on a
 * made-up unit. A test holds the order to the sim's.
 *
 * Where each is asked (render/views/unitViews.ts), as often as the test it stands for was: `made`
 * once, as the view is made, right after the body; `looks` kept then, and asked each frame in the
 * chain of looks, after a lid and a turret and before a vehicle and a squad; `covers` each frame,
 * after the walker's gait; `rides` each frame the light pilot is told how high the body rides;
 * `turns` each frame, after the common turret's turn; `squad` each frame, in a squad's look on foot;
 * `strobes` each frame, before the fade.
 */
export interface KindDraws {
  /**
   * As its view is made, right after its body: the body's own origin, and a shadow of its own,
   * given back (the view keeps it, fades it with the unit at off, and destroys it with the view).
   */
  made?(scene: Phaser.Scene, art: EnemyArt, body: Phaser.GameObjects.Image): Phaser.GameObjects.Image;
  /**
   * Under the light pilot, how much higher than its picture says it stands, handed what it stands
   * on (`on`: an APC's deck, a train car's roof, else 0), in place of `on`.
   */
  rides?(e: Enemy, w: World, on: number): number;
  /**
   * Its body (and its shadow, if `made` gave one) drawn by its own look in place of the common one,
   * for a unit with no lid and no turret (`deck`: riding an APC's deck, drawn at `riderDepth`).
   */
  looks?(body: Phaser.GameObjects.Image, shadow: Phaser.GameObjects.Image | null, e: Enemy, at: Pose, x: number, y: number, clock: number, deck: boolean, riderDepth: number): void;
  /** A squad on foot drawn by its own look, in place of a frame by how many are left (`left`), turned by `facing`. */
  squad?(body: Phaser.GameObjects.Image, e: Enemy, left: number, clock: number, x: number, y: number, facing: number): void;
  /** Its turret turned again by a rule of its own, after the common turn: handed the angle the view keeps for it (sim radians) and giving it back. */
  turns?(turret: Phaser.GameObjects.Image, angle: number, e: Enemy, w: World, at: Pose, dt: number): number;
  /** Whether it strobes white while on its run (`AiMemory.charging`, faster with `bomb.close`). */
  strobes?(e: Enemy): boolean;
  /** Its body drawn as its cover or as itself; whether the cover is on (then every part but the body is out of sight). */
  covers?(e: Enemy, body: Phaser.GameObjects.Image): boolean;
}

/**
 * The kinds that draw as any unit does, each with why: what they look like is their art's, read for
 * any unit whose art has it (`EnemyArt`, render/oldPictures/placeholder.ts), or a view of their own.
 */
export const DRAWN_AS_ANY = {
  trapdoor: "its lid and its pit are its art's (`EnemyArt.lid`), drawn for any unit whose art has one",
  apc: "its ramp is its art's (`EnemyArt.ramp`); its riders are units on a deck, as any rider is",
  regiment: "a rifleman is a squad of one (`EnemyArt.squad`), drawn as any squad",
  laser: "its tower is a picture from straight above (render/lit/enemies.ts), turned as any unit; a train's laser car is a car's picture with its emitter as its turret, turned as any turret; its lane is render/views/laserLanes.ts",
  command: "its mast lamp is its art's (`EnemyArt.blink`); its rank is render/views/commandView.ts",
  shield: 'its arm and plate are its turret, turned as any turret',
  boat: "its bow wave, its wake, its dimming under a bridge's deck, and its going down in deep water are its art's (`EnemyArt.afloat`), drawn for any unit whose art has one",
} as const satisfies Partial<Record<UnitKind, string>>;

/** A kind with a row here: every kind not in `DRAWN_AS_ANY`. */
type DrawnKind = Exclude<UnitKind, keyof typeof DRAWN_AS_ANY>;

// --- The masked unit (sim/mask.ts) -------------------------------------------------------------

/** A masked unit (an armored train's ambush car, SPEC §T21): its cover body while the mask is on. */
function underCover(e: Enemy, body: Phaser.GameObjects.Image): boolean {
  // A masked unit is drawn as what it pretends to be, its guns out of sight, until its cover comes off.
  const mask = ENEMY_ART[e.def.id].masked;
  const covered = !!mask && masked(e);
  if (mask) body.setTexture(covered ? mask : ENEMY_ART[e.def.id].body);
  return covered;
}

// --- Jump troops (sim/jumpTroops.ts; their look is render/views/jumpView.ts) -------------------

/** A soldier turns about his own body, and has a shadow (his own silhouette), which he rises off in the air: shown only where the light is not worked (at off), since the light throws the figure's own. */
function jumpMade(scene: Phaser.Scene, art: EnemyArt, body: Phaser.GameObjects.Image): Phaser.GameObjects.Image {
  // A jump trooper turns about its body, not the middle of a frame with room for its jets' flames.
  body.setOrigin(JUMP_TROOPER.cx / JUMP_TROOPER.w, 0.5);
  return scene.add.image(0, 0, art.body).setOrigin(body.originX, 0.5).setTint(0x000000).setTintMode(Phaser.TintModes.FILL);
}

/** A soldier in the air: his picture stands at the top of a leap, lowered by how far short of it he is. */
function jumpRide(e: Enemy, _w: World, on: number): number {
  if (aloft(e)) return on + jumpTrooper.air * (clamp(altitude(e), 0, 1) - 1);
  return on;
}

/** A soldier drawn by his height (`jumpLook`). */
function jumpDrawn(body: Phaser.GameObjects.Image, shadow: Phaser.GameObjects.Image | null, e: Enemy, at: Pose, x: number, y: number, clock: number, deck: boolean, riderDepth: number): void {
  // A jump trooper (SPEC §7.7), drawn by its height: in the air its shadow falls away from it, its
  // jets flare, and it grows a little to the top of the leap; it faces the way it leaps, and on the
  // ground the way its launcher points.
  const up = aloft(e);
  const look = jumpLook(up, altitude(e), clock);
  body.setTexture(look.key).setScale(look.scale).setDepth(deck ? riderDepth : look.depth).setPosition(x, y).setRotation(viewAngle(up ? at.heading : at.turret));
  shadow
    ?.setPosition(Math.round(x + look.shadow.x), Math.round(y + look.shadow.y))
    .setRotation(body.rotation)
    .setScale(look.shadow.scale)
    .setDepth(look.shadow.depth);
}

// --- Sappers (sim/sappers.ts; their look is render/views/sapperView.ts) -----------------------

/** A team climbing the hull's side or on its deck rides as high as the hull it is on (`boarderRide`); off the hull, as anything else. */
function sapperRide(e: Enemy, w: World, on: number): number {
  return boarderRide(e.ai.sap, w.behemoth.chassis.id) ?? on;
}

/** A team drawn by what it is doing (`sapperLook`). */
function sapperDrawn(body: Phaser.GameObjects.Image, e: Enemy, left: number, clock: number, x: number, y: number, facing: number): void {
  // A sapper team: drawn by what it's doing, on the ground or on the hull (SPEC §7.5).
  const look = sapperLook(e.ai.sap, left, clock, e.def.sappers!.climb);
  body.setTexture(look.key).setOrigin(look.originX, 0.5).setDepth(look.depth).setPosition(x, y).setRotation(viewAngle(facing + look.turn));
}

// --- The bomb truck (sim/bomb.ts) ---------------------------------------------------------------

/**
 * A bomb truck on its run strobes white like a Behemoth on its reactor fuse (SPEC §7.4), faster in
 * the last stretch: the units' view times the strobe, which a train's abandoned vehicle shares, so
 * this says only that the kind is one that strobes, whatever it is handed.
 */
function bombStrobes(_e: Enemy): boolean {
  return true;
}

// --- The mobile radar (sim/radar.ts; its trace is render/views/radarView.ts) ---------------------

/** Its dish, the turret of its art, turned by `dishTurn`. */
function radarDish(turret: Phaser.GameObjects.Image, dish: number, e: Enemy, w: World, at: Pose, dt: number): number {
  // A radar's dish (SPEC §7.8): on the hull while it tracks, sweeping round otherwise; still while it's stunned.
  const b = w.behemoth;
  dish = dishTurn(dish, e.ai.radar?.track ? Math.atan2(b.y - at.y, b.x - at.x) : null, e.stunned ? 0 : dt);
  turret.setRotation(viewAngle(dish));
  return dish;
}

// --- The scrambler (sim/scrambler.ts; its line is render/views/scramblerView.ts) ---------------

/** Its mast's crossed bars, the turret of its art, turned by `mastTurn`. */
function scramblerMast(turret: Phaser.GameObjects.Image, angle: number, e: Enemy, _w: World, _at: Pose, dt: number): number {
  // Faster while it takes or holds a lock (SPEC §7.15); still while it's stunned.
  angle = mastTurn(angle, (e.ai.scrambler?.lock ?? null) !== null, e.stunned ? 0 : dt);
  turret.setRotation(viewAngle(angle));
  return angle;
}

/** Every kind that draws in a way of its own, in the sim's rows' order (see the head of this file). */
export const KIND_DRAWS: Record<DrawnKind, KindDraws> = {
  masked: { covers: underCover },
  jump: { made: jumpMade, rides: jumpRide, looks: jumpDrawn },
  sappers: { rides: sapperRide, squad: sapperDrawn },
  bomb: { strobes: bombStrobes },
  radar: { turns: radarDish },
  scrambler: { turns: scramblerMast },
};

/** The rows of the kinds a unit's definition carries, in the table's order; none for most units. */
export function drawsOf(def: EnemyDef): KindDraws[] {
  const rows: KindDraws[] = [];
  for (const kind in KIND_DRAWS) if (def[kind as DrawnKind]) rows.push(KIND_DRAWS[kind as DrawnKind]);
  return rows;
}

/** A hook of the first of `rows` that has it (the ones after it are not asked); undefined if none has. */
export function firstDraw<H extends keyof KindDraws>(rows: readonly KindDraws[], hook: H): KindDraws[H] {
  for (const r of rows) if (r[hook]) return r[hook];
  return undefined;
}
