import { BOT_STYLES, DEFAULT_BOT_STYLE, type BotFighting, type BotStyleId } from '../content/botStyles';
import type { ArmorArc } from '../content/chassis';
import { SCRAMBLER, TERRAIN_GEN } from '../content/tuning';
import { isFireKey, type Binding, type FireKey, type WeaponDef } from '../content/weapons';
import { autoReach, baySites, defaultBindingFor, firingBinding, hitched, hullToWorld, hullWidth, IDLE_COMMAND, mountPosition, mountWorldAngle, ringOf, ringOnAuto, turretTraverseScale, type BehemothState, type HardpointState, type PlayerCommand } from '../sim/behemoth';
import { aloft, onHull, type Enemy } from '../sim/entities';
import { frameRight } from '../sim/frame';
import { angleDiff } from '../sim/math';
import { SIM_DT } from '../sim/loop';
import { roundRange } from '../sim/projectiles';
import { pursuitLead } from '../sim/monolith';
import { controlsSwitched } from '../sim/scrambler';
import { unitThreat } from '../sim/spawner';
import { legged } from '../sim/strider';
import { aimsByHull } from '../sim/weapons';
import type { World } from '../sim/world';
import { DRIVE, planLine, steerPlan, type DriveFacts, type LineFight } from './bot/drive';

/**
 * The autopilot: turns the battle into commands the way a player's input would, so the sim plays
 * itself. It drives the title's attract mode and headless playtests. It reads only what a player
 * could see: terrain in view, mines the sensors have swept, marked artillery zones, units not
 * hidden. Pure, no Phaser (its memory, the line it has picked and the switch as it has taken it in,
 * is kept per world, off the World).
 *
 * - Driving (`input/bot/drive.ts`): it scores lines across the field by what the hull would meet over
 *   the stretch ahead, at what this hull pays for it (read from its data), holds the line it's on,
 *   and changes it only when another is clearly better. It brakes into what it can't avoid and
 *   surges over a clear line, each as its play style says.
 * - Fighting: a battle mode's targets first, then whatever is most dangerous and nearest, with a
 *   clear line of fire preferred. Leads moving targets. Missiles for the big ones. A trigger is held
 *   only once the turrets that fire on it have come round onto the aim (`laid`): a ring's guns fire
 *   along wherever the ring faces, so holding it sooner throws rounds wide. What the fighting
 *   wants of the line goes into the same scores (`lineFight`): a target it steers onto or keeps its
 *   drones on; what it would run down; and, as its style weighs incoming fire, the guns it would pass
 *   in reach of, by how thin the side it would show them is. Each hull's way of fighting comes from
 *   its data, never its id:
 * - A hull with no turret (the Lance) aims by steering: it turns onto what is worth it (a battle
 *   mode's target, or a unit as threatening as its style turns for) and pulls its line toward that
 *   target's, so it comes into the forward arcs; anything else it leaves to whichever of its guns
 *   bears on it, holding its line, and between the shots of the guns it turned it serves those too.
 * - A turret on Auto (the Dreadnought's aft) fights what it's nearer than the cursor's turrets are:
 *   the cursor stays on the rest.
 * - A hull whose drones are its main weapon (hunters, and no L gun: the Carrier) keeps its target
 *   inside their reach and outside point-blank.
 * - In a Pursuit (SPEC §4.4) it keeps its lead, read off the HUD in seconds of its own rated cruise:
 *   under its style's `lead.surge` it surges for it over what it would only pay for (holding cruise
 *   into that, braking only for what it can't crush), and under `lead.press` it surges whatever is
 *   ahead. The command post is the mode's target like any other; with nothing aboard that could
 *   shoot it, it steers onto the post to plow it.
 * - A mobile command post that has pulled out (SPEC §7.9) is chased: it surges after it while it is
 *   far ahead (holding cruise into what it would pay for), then sits on its tail, its guns on the post's
 *   rear, braking to let it back in front rather than overrun it; it shoots it as any target. In a
 *   Pursuit it never brakes for it (the Monolith is behind), and with nothing aboard that could shoot
 *   it, it surges onto it to ram it again and again.
 * - A scrambler's switch (SPEC §7.15) it meets as a player does (`answered`): it reads only whether the
 *   controls are switched now, as the HUD shows it, and answers each change a reaction time late
 *   (`SCRAMBLER.botReaction`), driving the wrong way until then. Its fighting is untouched. It gives a
 *   scrambler the priority any unit of its threat gets, a mobile radar's.
 */

export const BOT = {
  /** Secondary weapons (autocannon) only open up this close. */
  secondaryRange: 200,
  /** Assumed round speed for leading a moving target (world units/s). */
  leadSpeed: 400,
  /**
   * With guns that need a lead and weapons that don't (lasers) on the triggers together, the one
   * cursor leads only once a gun is this close (s) to ready; until then it stays on the target.
   */
  leadWindow: 0.35,
  /**
   * A turret is laid on the aim when its facing is within this of it (radians: the sim's own measure
   * of a ring gun being on target), or within the target's own half-width as seen from the mount.
   */
  laid: 0.05,
  /** Missiles only for units this threatening, or a battle mode's targets. */
  missileThreat: 3,
  /**
   * A BFR on the trigger: Space is held back while it would come down within its blast's reach of
   * the stretch of lane the hull and the trailer could be anywhere on when it lands (from the
   * trailer's tail now to the nose at top speed), widened by how far the hull might wander aside.
   */
  bfrDrift: 30,
  /**
   * A hull with no turret (the Lance, SPEC §5.5): a target within this of dead ahead (radians, from
   * the hull's middle) is one it can turn its guns onto; and each unit a line runs off the line of the
   * target it turns onto costs `aimPull`, so the hull steers onto it.
   */
  aimCone: Math.PI / 3,
  aimPull: 0.08,
  /**
   * A Pursuit's command post it can't shoot: each unit a line runs off the post's costs this, so the
   * hull comes onto the post's line from any way off it (at `aimPull` it wouldn't move over for one
   * under about 80 units off, and a post off its line by more than its half-width is missed).
   */
  plowPull: 0.3,
  /** Turned onto a target, the cursor leaves it for what other guns bear on until a gun that bears on it is this close (s) to ready (time to lay back onto it). */
  relay: 0.5,
  /**
   * Incoming fire (`exposure`): it weighs the next this many seconds of travel along a line. A side
   * weighs its front plate over its own as built, `blind` times that where no gun of the hull's bears
   * out of it; a side weighing `thin` or more is a weak one, kept away from the guns.
   */
  fireHorizon: 4,
  thin: 2,
  blind: 2,
  /**
   * A hull whose drones are its main weapon: each unit its target's line lies outside `droneIn` of
   * their reach, or inside `pointBlank` of it, costs a line this.
   */
  dronePull: 0.15,
  droneIn: 0.9,
  pointBlank: 0.5,
  /**
   * A mobile command post on the run (SPEC §7.9): it surges after one more than `far` ahead of the
   * hull's nose, holds cruise inside that, and brakes inside `near`, or with the post level or behind,
   * so it stays on its tail, its guns on the post's rear, rather than overrunning it.
   */
  chase: { near: 40, far: 120 },
} as const;

/** The standard style's command: the title's preview, the weapon lab, and the tests. */
export function demoCommand(w: World): PlayerCommand {
  return botCommand(w, DEFAULT_BOT_STYLE);
}

/** The bot of play style `style` at the controls (`content/botStyles.ts`): its driving and fighting are the style's. */
export function botCommand(w: World, style: BotStyleId): PlayerCommand {
  const b = w.behemoth;
  const top = frameRight(w.frame);
  // Not a sapper team on its own hull, climbing or aboard (SPEC §7.5), nor a unit in the air (SPEC §7.7): nothing it fires can touch them.
  const seen = w.enemies.filter((e) => e.alive && !e.hidden && !onHull(e) && !aloft(e) && e.x > w.frame.left && e.x < top && e.y > 0 && e.y < w.terrain.height);
  const fight = BOT_STYLES[style].fight;
  const { target, onto } = pickTarget(w, seen, fight);
  const aiming = onto !== null;
  // A Pursuit's command post with no gun aboard that could shoot it: it steers onto the post to plow it.
  const plow = w.monolith && !b.hardpoints.some(shoots) ? seen.find((e) => e.objective && e.x > b.x) : undefined;

  const plan = planLine(w, style, lineFight(b, seen, target, onto ?? plow ?? null, onto ? BOT.aimPull : BOT.plowPull, fight));
  const steer = steerPlan(w, plan);

  // A convoy still ahead: run it down. Fortress guns ahead and in sight: slow down and shoot.
  const objectivesAhead = w.enemies.filter((e) => e.alive && e.objective && e.x > b.x);
  // A mobile command post on the run, anywhere in the frame or ahead of it.
  const nose = b.x + b.chassis.length / 2;
  const chasing = w.enemies.find((e) => e.alive && e.objective && e.ai.running && e.x > w.frame.left);
  const drive = BOT_STYLES[style].drive;
  let throttle: -1 | 0 | 1 = 0;
  // Something on its line ahead that it can't crush, or anything it pays for close ahead: no surging into
  // it, whatever it's after (what it meets costs it more the faster it goes).
  const walled = plan.worst >= DRIVE.cantCrush || plan.hard > 0 || plan.deck;
  // A Pursuit's lead, as the HUD shows it, in seconds of the hull's rated cruise (Infinity with no Monolith coming).
  const lead = pursuitLead(w);
  const leadFor = lead === null ? Infinity : lead / b.chassis.speed.cruise;
  // The prow close or on it: speed is the only way out, whatever it costs ahead.
  if (leadFor < drive.lead.press) throttle = 1;
  // The lead short: surge for it, holding cruise into what it pays for and braking only for what it can't crush.
  else if (leadFor < drive.lead.surge) throttle = plan.hard >= DRIVE.cantCrush ? -1 : walled ? 0 : 1;
  else if (plan.hard >= drive.brakeAt) throttle = -1;
  // An armored train outruns a cruise: surge the whole way up it, easing off only once level with the lead engine.
  else if ((w.objective.mode === 'chase' || w.objective.mode === 'intercept') && objectivesAhead.length > 0) throttle = walled ? 0 : 1;
  // A mobile command post that has pulled out (SPEC §7.9) runs slower than the hull's cruise: run it
  // down, surging while it is far ahead, then sit on its tail where the guns are on its rear, braking
  // to let it back out in front if the hull has come up level with it. In a Pursuit (the Monolith's
  // post) it never brakes for it, which would hand the Monolith its lead, and a hull with nothing to
  // shoot it surges into it to ram it.
  else if (chasing && w.monolith) throttle = (plow || chasing.x - nose >= BOT.chase.far) && !walled ? 1 : 0;
  else if (chasing) throttle = chasing.x - nose < BOT.chase.near ? -1 : chasing.x - nose < BOT.chase.far || walled ? 0 : 1;
  else if (w.objective.mode === 'breach' && objectivesAhead.some((e) => e.x < top)) throttle = -1;
  // Fighting from reach: a gun ahead just outside its own reach, and inside the hull's, is fought from there.
  else if (fight.standOff > 0 && seen.some((e) => standsOff(b, e, fight.standOff))) throttle = -1;
  // No surging up to a fortress: it would roll past the guns before it could knock them out.
  // A hull aiming by steering doesn't surge past what it's turned its guns onto.
  // Nor while it couldn't see far enough to get out of the way at top speed.
  else if (!plan.blind && !plan.deck && plan.total < drive.surgeBelow && (seen.length === 0 || (drive.surgeInSight && !aiming)) && !(w.objective.mode === 'breach' && objectivesAhead.length + (w.objective.fortress ? 1 : 0) > 0)) throttle = 1;

  const fireSecondary = target !== null && dist(b, target) < BOT.secondaryRange;
  // Nothing to shoot: knock down what's in the way.
  const aim = target ? aimAt(b, target, fireSecondary) : (plan.clear ?? { x: b.x + 200, y: b.y });
  // What it's shooting at is this big across: a unit, or the tile in its way.
  const size = target ? target.def.radius : TERRAIN_GEN.tileSize / 2;
  // Answering the switch: the opposite surge or brake and steer, so the hull does what it means.
  const flip = answered(w);
  const fire = {
    lmb: (target !== null || plan.clear !== null) && laid(b, 'lmb', aim, size),
    rmb: fireSecondary && laid(b, 'rmb', aim, size),
    space: target !== null && (target.objective || unitThreat(target) >= BOT.missileThreat) && !bfrOnUs(b, aim),
  };
  // A fire key is held while the trigger any weapon on it defaults to would be.
  const onKey = (key: FireKey) => b.hardpoints.some((h) => h.weapon && firingBinding(b, h) === key && fire[botBinding(b, h) as keyof typeof fire]);
  return {
    ...IDLE_COMMAND,
    throttle: flip ? ((0 - throttle) as typeof throttle) : throttle,
    steer: flip ? ((0 - steer) as typeof steer) : steer,
    aimX: aim.x,
    aimY: aim.y,
    fireMain: fire.lmb,
    fireSecondary: fire.rmb,
    fireMissile: fire.space,
    fireKey1: onKey('key1'),
    fireKey2: onKey('key2'),
    fireKey3: onKey('key3'),
  };
}

/**
 * What the bot takes a mount to be fired by: what fires it (`firingBinding`), except that a weapon on
 * a fire key is fired as on the trigger it defaults to, and one whose default is Auto as on RMB. The
 * bot never binds a key itself, so on a stock fit this is what fires it.
 */
function botBinding(b: BehemothState, h: HardpointState): Binding {
  const binding = firingBinding(b, h);
  if (!h.weapon || !isFireKey(binding)) return binding;
  const own = defaultBindingFor(h.weapon, h.slot);
  return own === 'auto' ? 'rmb' : own;
}

/**
 * The switch as the bot has taken it in (SPEC §7.15), kept per world off the World (as drive.ts keeps
 * its line): what the controls were last seen as (`seen`), the changes seen and not yet answered (when
 * each was seen, and what to), and what it drives by now (`acting`: switched or not).
 */
interface Reaction {
  seen: boolean;
  changes: { at: number; to: boolean }[];
  acting: boolean;
}

const reactions = new WeakMap<World, Reaction>();

/**
 * Whether the bot drives as if the controls were switched: a player's answer to a scrambler. It
 * reads only what the HUD shows, whether they are switched now (never a lock being taken, its clock,
 * or how long one has lasted), and acts on each change it sees `SCRAMBLER.botReaction` late, by the
 * sim's clock: a change that is undone before then is still answered, late, as a player's would be.
 * A battle whose controls were never switched has no memory here, and the answer is always no.
 */
function answered(w: World): boolean {
  const seen = controlsSwitched(w);
  let r = reactions.get(w);
  if (!r) {
    if (!seen) return false;
    reactions.set(w, (r = { seen: false, changes: [], acting: false }));
  }
  if (seen !== r.seen) {
    r.changes.push({ at: w.time, to: seen });
    r.seen = seen;
  }
  // (Half a step's allowance: the reaction is a whole number of steps, and their sum may fall a hair short of it.)
  while (r.changes.length > 0 && w.time - r.changes[0]!.at >= SCRAMBLER.botReaction - SIM_DT / 2) r.acting = r.changes.shift()!.to;
  return r.acting;
}

/**
 * Whether the bot's last command on `w` was its answer to the switch: its surge, brake, and steer the
 * opposite of what it means. Read, never changed, by the battle bench, which counts the steering the
 * bot means (a battle whose controls were never switched: never).
 */
export function answering(w: World): boolean {
  return reactions.get(w)?.acting ?? false;
}

/**
 * Whether trigger `trigger` may be held on `aim`, a thing `radius` across (the user's playtest, Dec 12,
 * 2026: "the bot fires from the turret as soon as an enemy appears on screen, not when the turret is
 * actually pointing at them"). A ring's guns fire along the ring's facing whether or not it has come
 * round to the cursor, so the trigger waits until every ring that can still turn, with a working gun
 * on this trigger, faces the aim: within `BOT.laid`, or within the target's half-width from there. A
 * trigger with no such ring is held at once: a mount that turns on its own holds its fire until its
 * barrel is on (the sim's rule), and a missile homes.
 */
function laid(b: BehemothState, trigger: 'lmb' | 'rmb', aim: { x: number; y: number }, radius: number): boolean {
  for (const h of b.hardpoints) {
    const ring = ringOf(b, h);
    if (!ring || !armed(h) || botBinding(b, h) !== trigger) continue;
    const kind = h.weapon.projectile.kind;
    if (kind === 'missile' || kind === 'pulse' || kind === 'intercept') continue;
    // A ring whose main slot is gone is stuck where it is: waiting for it would silence the trigger's other guns.
    if (turretTraverseScale(b, ring) === 0) continue;
    const p = mountPosition(b, h);
    const off = Math.abs(angleDiff(mountWorldAngle(b, h), Math.atan2(aim.y - p.y, aim.x - p.x)));
    if (off > Math.max(BOT.laid, Math.atan2(radius, Math.hypot(aim.x - p.x, aim.y - p.y)))) return false;
  }
  return true;
}

/**
 * Whether a BFR ready on Space, lit now at `aim`, could catch the hull or the trailer: where it
 * comes down (the aim, held to its range from the cradle) against the stretch of lane the machine
 * could be on when it lands, whatever it does with the throttle and the steering in between.
 */
function bfrOnUs(b: BehemothState, aim: { x: number; y: number }): boolean {
  const t = hitched(b);
  if (!t) return false;
  for (const h of b.hardpoints) {
    const spec = h.weapon?.projectile;
    if (spec?.kind !== 'shell' || !spec.hitsOwn || h.integrity.hp <= 0 || h.ammo === 0 || h.ignition || botBinding(b, h) !== 'space') continue;
    const p = mountPosition(b, h);
    const d = Math.hypot(aim.x - p.x, aim.y - p.y);
    const k = Math.min(Math.max(d, spec.minRange), spec.maxRange) / Math.max(1e-6, d);
    const [x, y] = [p.x + (aim.x - p.x) * k, p.y + (aim.y - p.y) * k];
    const time = (spec.ignition ?? 0) + (spec.flight ?? 0);
    const reach = spec.blastRadius;
    const nose = b.x + b.chassis.length / 2 + b.chassis.speed.top * time;
    const tail = t.x - t.def.width / 2;
    if (x > tail - reach && x < nose + reach && Math.abs(y - b.y) < reach + hullWidth(b) / 2 + BOT.bfrDrift) return true;
  }
  return false;
}

/** A unit the hull could turn its forward guns onto (`BOT.aimCone`). */
function ahead(b: BehemothState, e: Enemy): boolean {
  return e.x > b.x && Math.abs(Math.atan2(e.y - b.y, e.x - b.x)) <= BOT.aimCone;
}

/**
 * A battle mode's targets first; then the most dangerous for its distance, a clear shot preferred
 * (a hull on legs fires over low cover, so that's a clear shot to it). What a turret on Auto fights
 * is left to it while there's anything else. A hull that aims by steering turns onto what's worth it
 * (`onto`), and between the shots of the guns that bear on that, the cursor serves the ones that bear
 * on something else; with nothing worth turning for, it takes what the most of its guns bear on as it
 * is; failing that, it turns onto what's ahead.
 */
function pickTarget(w: World, seen: Enemy[], fight: BotFighting): { target: Enemy | null; onto: Enemy | null } {
  const b = w.behemoth;
  const objectives = seen.filter((e) => e.objective);
  let pool = objectives.length > 0 ? objectives : seen;
  // A battle mode's target gets every gun it can.
  const mine = pool.filter((e) => e.objective || !leftToAuto(b, e));
  if (mine.length > 0) pool = mine;
  if (!aimsByHull(b)) return { target: best(w, pool), onto: null };
  const before = pool.filter((e) => ahead(b, e));
  const worth = before.filter((e) => e.objective || unitThreat(e) >= fight.turnFor);
  if (worth.length > 0) {
    const onto = best(w, worth)!;
    const due = b.hardpoints.some((h) => onTrigger(b, h) && bears(b, h, onto) && h.cooldown <= BOT.relay);
    return { target: (!due && mostBorne(w, seen.filter((e) => e !== onto))) || onto, onto };
  }
  const borne = mostBorne(w, pool);
  if (borne) return { target: borne, onto: null };
  const onto = best(w, before);
  return { target: onto ?? best(w, pool), onto };
}

/** Of `pool`, the unit the most of the cursor's guns bear on now (by size), the nearest and most dangerous of those; null if none bears. */
function mostBorne(w: World, pool: Enemy[]): Enemy | null {
  const b = w.behemoth;
  let most = 0;
  let bearing: Enemy[] = [];
  for (const e of pool) {
    const n = b.hardpoints.reduce((t, h) => t + (onTrigger(b, h) && bears(b, h, e) ? SIZE_WEIGHT[h.slot.size] : 0), 0);
    if (n > most) [most, bearing] = [n, []];
    if (n === most && n > 0) bearing.push(e);
  }
  return best(w, bearing);
}

/** What a mount of each size counts for, choosing what the most guns bear on. */
const SIZE_WEIGHT = { S: 1, M: 2, L: 4 } as const;

/** Of `pool`, the most dangerous for its distance, a clear shot preferred (a hull on legs fires over low cover). */
function best(w: World, pool: Enemy[]): Enemy | null {
  const b = w.behemoth;
  let found: Enemy | null = null;
  let bestScore = Infinity;
  for (const e of pool) {
    const blocked = w.terrain.lineBlocked(b.x, b.y, e.x, e.y, legged(b)) ? 1.6 : 1;
    const score = (dist(b, e) * blocked) / (1 + 0.35 * unitThreat(e));
    if (score < bestScore) {
      found = e;
      bestScore = score;
    }
  }
  return found;
}

/** A gun aboard that works and has rounds (a trailer's pods aside). */
function armed(h: HardpointState): h is HardpointState & { weapon: WeaponDef } {
  return !!h.weapon && h.integrity.hp > 0 && h.ammo !== 0 && h.slot.position !== 'trailer';
}

/** A gun aboard that could hit a unit, on a trigger or on Auto (point defense and a pulse can't). */
function shoots(h: HardpointState): boolean {
  return armed(h) && h.weapon.projectile.kind !== 'intercept' && h.weapon.projectile.kind !== 'pulse';
}

/** A working gun the cursor fires (a trigger, not Auto). */
function onTrigger(b: BehemothState, h: HardpointState): h is HardpointState & { weapon: WeaponDef } {
  return armed(h) && botBinding(b, h) !== 'auto';
}

/** How far a gun's rounds reach; 0 for what isn't aimed at a point (missiles home, a pulse goes all round, point defense). */
function gunReach(weapon: WeaponDef): number {
  const spec = weapon.projectile;
  return spec.kind === 'missile' || spec.kind === 'pulse' || spec.kind === 'intercept' ? 0 : roundRange(spec);
}

/** Whether gun `h` bears on `e` now: within its reach and inside its arc (a turret's gun bears all round). */
function bears(b: BehemothState, h: HardpointState & { weapon: WeaponDef }, e: Enemy): boolean {
  const p = mountPosition(b, h);
  if (Math.hypot(e.x - p.x, e.y - p.y) - e.def.radius > gunReach(h.weapon)) return false;
  return inArc(b, h, Math.atan2(e.y - p.y, e.x - p.x));
}

/** Whether world bearing `a` from the mount lies inside its arc (as the sim's own rule: a ring's guns, and an arc of 180, all round). */
function inArc(b: BehemothState, h: HardpointState, a: number): boolean {
  if (h.slot.ring !== undefined || h.slot.arc.half >= 180) return true;
  return Math.abs(angleDiff((h.slot.arc.center * Math.PI) / 180, angleDiff(b.heading, a))) <= (h.slot.arc.half * Math.PI) / 180;
}

/**
 * Whether a turret on Auto fights `e` (SPEC §5.5 "The Dreadnought"): one whose gun is working
 * and in reach, has its pivot nearer `e` than every turret the cursor aims does.
 */
function leftToAuto(b: BehemothState, e: Enemy): boolean {
  let auto = Infinity;
  let cursor = Infinity;
  for (const t of b.turrets) {
    const main = b.hardpoints.find((h) => h.slot.id === t.def.slot);
    if (!main || !armed(main)) continue;
    const p = hullToWorld(b, t.def.pivot);
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    if (!ringOnAuto(b, t)) cursor = Math.min(cursor, d);
    else if (d - e.def.radius <= gunReach(main.weapon) * autoReach(b)) auto = Math.min(auto, d);
  }
  return auto < cursor;
}

/**
 * Whether to hold back from `e` (a style's `standOff`): an armed unit ahead, no more than `margin`
 * outside its own reach, that a gun on the cursor outreaches and reaches from here. Inside its reach
 * already, holding back would only keep the hull under its guns longer.
 */
function standsOff(b: BehemothState, e: Enemy, margin: number): boolean {
  const reach = unitReach(e);
  const d = dist(b, e) - e.def.radius;
  if (e.x <= b.x || e.def.threat <= 0 || reach <= 0 || d <= reach || d > reach + margin) return false;
  return b.hardpoints.some((h) => onTrigger(b, h) && gunReach(h.weapon) >= d && inArc(b, h, Math.atan2(e.y - b.y, e.x - b.x)));
}

/** The reach of a hull's hunter drones, where they're its main weapon (it carries no L gun); 0 otherwise. */
function droneReach(b: BehemothState): number {
  if (b.hardpoints.some((h) => h.slot.size === 'L' && armed(h))) return 0;
  let reach = 0;
  for (const { bay, live } of baySites(b)) if (live && bay?.def.kind === 'hunters' && bay.integrity.hp > 0 && bay.loads > 0) reach = Math.max(reach, bay.def.reach);
  return reach;
}

/** The farthest any gun of an enemy unit reaches; 0 for an unarmed one. */
function unitReach(e: Enemy): number {
  return Math.max(e.def.weapon ? e.def.fireRange : 0, ...(e.def.turrets ?? []).map((t) => t.fireRange));
}

/** Whether a working gun of the hull's bears out along `dir` from its heading (radians; point defense, missiles, and a pulse aside). */
function answers(b: BehemothState, dir: number): boolean {
  return b.hardpoints.some((h) => armed(h) && gunReach(h.weapon) > 0 && inArc(b, h, b.heading + dir));
}

/**
 * What each side the hull could show a unit's guns weighs (`exposure`): its front plate over that
 * side's, as built (at least 1), times `BOT.blind` where no gun of its bears out of that side now (the
 * Lance's rear, until a tail sponson covers it).
 */
function sideWeights(b: BehemothState): Record<ArmorArc, number> {
  const front = (b.armor.frontLeft.max + b.armor.frontRight.max) / 2;
  const weigh = (arc: ArmorArc, dir: number) => Math.max(1, front / Math.max(1e-6, b.armor[arc].max)) * (answers(b, dir) ? 1 : BOT.blind);
  return { frontLeft: weigh('frontLeft', 0), frontRight: weigh('frontRight', 0), left: weigh('left', -Math.PI / 2), right: weigh('right', Math.PI / 2), rear: weigh('rear', Math.PI) };
}

/**
 * What the fighting adds to each line's cost (`input/bot/drive.ts` `planLine`): for a target it turns
 * onto (or a post it means to plow), the pull onto its line, `pull` a unit off it; for a hull
 * fighting with drones, its target held between point-blank and their reach; for every armed unit in
 * sight, the fire it would take driving that line, as the style weighs it (`exposure`); for every
 * unit it would run down, what that costs the hull, less the style's `ram` for one it can crush.
 */
function lineFight(b: BehemothState, seen: Enemy[], target: Enemy | null, onto: Enemy | null, pull: number, fight: BotFighting): LineFight {
  // What it turns its guns onto it faces, and shoots before it gets there: neither its fire nor its bulk is a reason to keep off that line.
  const others = onto ? seen.filter((e) => e !== onto) : seen;
  const guns = fight.fire > 0 || fight.reach > 0 ? others.filter((e) => e.def.threat > 0 && unitReach(e) > 0) : [];
  const weights = sideWeights(b);
  const drones = target ? droneReach(b) : 0;
  return {
    follows: onto !== null,
    cost: (y, f) => {
      let c = 0;
      if (onto) c += pull * Math.abs(y - onto.y);
      if (drones > 0 && target) {
        const d = Math.abs(y - target.y);
        c += BOT.dronePull * (Math.max(0, d - drones * BOT.droneIn) + Math.max(0, drones * BOT.pointBlank - d));
      }
      for (const e of guns) c += exposure(b, f, weights, fight, e, y);
      for (const e of others) c += runDown(b, f, fight, e, y);
      return c;
    },
  };
}

/**
 * The fire a line takes from one unit over the next `BOT.fireHorizon` s: as the hull drives past it,
 * the unit is ahead (the front takes it), within 45° of abeam (a flank), or behind (the rear), by the
 * sim's own arcs; the share of the stretch spent inside the unit's reach on each, by that side's
 * weight, times the unit's threat.
 */
function exposure(b: BehemothState, f: DriveFacts, weights: Record<ArmorArc, number>, fight: BotFighting, e: Enemy, y: number): number {
  const reach = unitReach(e);
  const across = Math.max(0, Math.abs(e.y - y) - f.half);
  if (across >= reach) return 0;
  const inReach = Math.sqrt(reach * reach - across * across);
  const span = f.speed * BOT.fireHorizon;
  // Where the unit lies along the hull's line, from its middle: now, and at the end of the stretch.
  const [now, then] = [e.x - b.x, e.x - b.x - span];
  const part = (lo: number, hi: number) => Math.max(0, Math.min(hi, now, inReach) - Math.max(lo, then, -inReach));
  const right = e.y > y;
  // Each side by how much thinner than the front it is (`fire`), and any side at all (`reach`).
  const weigh = (arc: ArmorArc) => fight.fire * (weights[arc] >= BOT.thin ? weights[arc] - 1 : 0) + fight.reach;
  const front = part(across, Infinity) * weigh(right ? 'frontRight' : 'frontLeft');
  const flank = part(-across, across) * weigh(right ? 'right' : 'left');
  const rear = part(-Infinity, -across) * weigh('rear');
  return (unitThreat(e) * (front + flank + rear)) / span;
}

/**
 * What a line costs for a unit on it ahead (where it will be when the hull gets there, as it's
 * moving): what meeting its class costs this hull (as the ground does), less the style's `ram` a
 * threat point if the hull can crush it; a bomb truck as an explosive. A battle mode's target only
 * ever counts the `ram`, and a train's vehicles nothing (their own rules).
 */
function runDown(b: BehemothState, f: DriveFacts, fight: BotFighting, e: Enemy, y: number): number {
  if (e.train) return 0;
  const before = e.x - (b.x + b.chassis.length / 2);
  if (before <= 0 || before > f.reach) return 0;
  const met = e.y + e.vy * (before / Math.max(1, f.speed - e.vx));
  const near = 1 - Math.abs(y - met) / (f.half + e.def.radius);
  if (near <= 0) return 0;
  const cls = e.def.obstacle;
  const cost = e.def.bomb ? DRIVE.explosive : f.walls.has(cls) ? DRIVE.cantCrush : f.classCost[cls];
  const ram = !e.def.bomb && !e.def.ramDamage && !f.walls.has(cls) ? fight.ram * unitThreat(e) : 0;
  // What moves is priced only as something to run down: it won't be where it is by the time the hull gets there.
  const paid = e.objective || e.def.maxSpeed > 0 ? 0 : cost <= DRIVE.cheap ? cost * f.style.crush : cost;
  return near * (paid - ram);
}

/**
 * Where to point the cursor to hit a target. A round with a flight time is led; a beam, a slug, an
 * arc, or flame arrives at once, and a lead would point it ahead of a moving target (the laser
 * that played along a tank's leading edge), so it's pointed at the target itself. One cursor
 * serves every trigger, so with both kinds firing (`secondary`: RMB is held too) it leads only
 * while a gun that needs it is about to fire (`BOT.leadWindow`) and stays on the target between
 * shots. The main trigger's guns come first: the secondary's get their lead only when the main
 * trigger has nothing to aim.
 */
function aimAt(b: BehemothState, e: Enemy, secondary: boolean): { x: number; y: number } {
  const main = aimNeeds(b, 'lmb');
  const sec = secondary ? aimNeeds(b, 'rmb') : NO_NEEDS;
  if (!main.instant && !sec.instant) return lead(b, e);
  const due = main.led ? main.due : !main.instant && sec.due;
  return due ? lead(b, e) : { x: e.x, y: e.y };
}

const NO_NEEDS = { instant: false, led: false, due: false };

/**
 * What a trigger's working weapons ask of the cursor: `instant` (something on it arrives at once),
 * `led` (something needs a lead), and `due` (one of those is about ready to fire).
 */
function aimNeeds(b: BehemothState, trigger: 'lmb' | 'rmb'): { instant: boolean; led: boolean; due: boolean } {
  const needs = { ...NO_NEEDS };
  for (const h of b.hardpoints) {
    if (!h.weapon || h.integrity.hp <= 0 || h.ammo === 0 || botBinding(b, h) !== trigger) continue;
    const spec = h.weapon.projectile;
    // Point defense and the EMP aren't aimed with the cursor; a missile homes.
    if (spec.kind === 'intercept' || spec.kind === 'pulse' || spec.kind === 'missile') continue;
    if ('speed' in spec) {
      needs.led = true;
      needs.due ||= h.cooldown <= BOT.leadWindow;
    } else needs.instant = true;
  }
  return needs;
}

/** Where a round fired now would meet the target, if it holds its course. */
function lead(b: { x: number; y: number }, e: Enemy): { x: number; y: number } {
  const t = dist(b, e) / BOT.leadSpeed;
  return { x: e.x + e.vx * t, y: e.y + e.vy * t };
}

function dist(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
