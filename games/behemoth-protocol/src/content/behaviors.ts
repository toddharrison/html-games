import type { EnemyId } from './enemies';
/**
 * Enemy behaviors (SPEC §7): where a unit wants to be on the battlefield, as reusable pieces with
 * their own settings. A unit's `EnemyDef.behavior` is one of these, built by the presets below with
 * the unit's own numbers; the sim's step functions (`sim/ai/`) read nothing but the def. Shared
 * steering knobs (how hard units chase a moving point, how they keep in frame) are in
 * `tuning.ts` (`STEER`).
 *
 * Each preset makes a fresh copy, so every unit's settings are its own: the dev console's tweaks
 * edit `ENEMIES.<id>.behavior.*` per unit.
 */

/** A spot on a circle round the Behemoth: the preferred distance band, and how fast the spot drifts round it (rad/s). */
export interface Orbit {
  minRange: number;
  maxRange: number;
  angularSpeed: number;
}

/** How often a behavior rethinks its plan (seconds, a roll in this range), and the chance it switches sides when it does. */
export interface Replan {
  every: readonly [number, number];
  flip: number;
}

/**
 * The last stand (SPEC §5.1): once the Behemoth is Immobilized the unit drops its usual behavior and
 * closes to a ring this far from the hull (`besiege`), from any side, its spot drifting round at
 * `angularSpeed`. Troops that hide dig into cover on the ring within `coverReach` of where they are.
 */
export interface SiegeDef {
  minRange: number;
  maxRange: number;
  angularSpeed: number;
  coverReach: number;
}

/**
 * A weave on top of the behavior (SPEC §7.4 ski troops): a sideways jink of `speed` units/s that
 * flips every `flip` seconds, which throws off a lead. While it weaves the Behemoth's automatic
 * weapons can't track it (`EVASION`). Inside `clearance` of the hull it skis straight off it instead.
 */
export interface WeaveDef {
  speed: number;
  flip: readonly [number, number];
  clearance: number;
}

/** Settings every behavior has. */
interface Common {
  /**
   * How far inside the frame's trailing edge (fraction of the frame's length) it holds when behind
   * the Behemoth (SPEC §7 fairness rules: rear attackers stay in view).
   */
  rearInset: number;
  /** Its last-stand ring; null = it keeps its own behavior (a convoy runs on, a bomb truck was closing in already). */
  siege: SiegeDef | null;
  weave?: WeaveDef;
  /** Dodging the hull's fire (`DodgeDef`; hovercraft), whatever role the battle gives it. */
  dodge?: DodgeDef;
  /** Hurt (under `AI.hurt.share` of its HP), it holds this much farther from the hull (goals that move with it only). */
  fallBack?: number;
}

/**
 * Circles the Behemoth at range (light tanks, hovercraft, ski troops), matching its forward speed,
 * now and then changing direction and distance. It aims `lead` seconds of the hull's travel ahead.
 */
export interface SkirmisherDef extends Common {
  kind: 'skirmisher';
  orbit: Orbit;
  replan: Replan;
  lead: number;
}

/**
 * Keeps a spot ahead of the Behemoth within `arc` degrees of straight ahead, drifting across the
 * arc and falling back as it advances (heavy tanks hold close and straight ahead; missile launchers
 * far off and to the side). Beside or behind the hull it drives up a lane `laneGap` clear of the
 * hull's side, steering at least `laneStep` ahead of itself.
 */
export interface HoldAheadDef extends Common {
  kind: 'holdAhead';
  orbit: Orbit;
  arc: number;
  replan: Replan;
  laneGap: number;
  laneStep: number;
}

/**
 * Walks to the best cover within `reach` beside the Behemoth's path and holds there as it passes
 * (infantry). It wants to be between `laneClear` beyond the hull's side and `laneReach` × its fire
 * range off the path; cover scores worse by `inPath` per unit inside that band, `farOff` per unit
 * beyond it, and `behind` per unit behind the hull. It looks again every `recheck` seconds.
 */
export interface AmbusherDef extends Common {
  kind: 'ambusher';
  reach: number;
  recheck: number;
  laneClear: number;
  laneReach: number;
  score: { inPath: number; farOff: number; behind: number };
}

/**
 * A rifleman of an infantry regiment's skirmish line (SPEC §7.12, `sim/ai/skirmishLine.ts`): he holds
 * where he stands and fires for `hold` seconds, then, if he is out of place, rushes up to `rush`
 * toward his place (giving up after `rushTime` s) and holds again, in cover within `cover` of where
 * the rush ends if there is any. His place keeps his side of the hull's path, `laneClear` beyond its
 * side and no more than `stand` × his reach off it, and no more than `ahead` in front of its middle
 * (behind it, as far forward as a rush takes him). Within `warn` seconds of the hull's treads, in its
 * path or nearer it than `laneClear` beyond its side, he scatters out of that lane, on his side if
 * there is room and on the other if not.
 */
export interface SkirmishLineDef extends Common {
  kind: 'skirmishLine';
  hold: readonly [number, number];
  rush: number;
  rushTime: number;
  cover: number;
  laneClear: number;
  stand: number;
  ahead: number;
  warn: number;
}

/** Never moves; only its turrets turn (fortress guns, batteries, hedge guns, trapdoor teams). */
export interface FixedDef extends Common {
  kind: 'fixed';
}

/**
 * Drives up the guaranteed lane for the far end at the convoy's pace (SPEC §4.4 Chase), steering
 * for a point `lookAhead` up the lane, slowing as it's damaged. With no convoy pace set it drives at
 * `idlePace` × its top speed. How the convoy holds together and reacts to the Behemoth is the
 * Chase mode's (`MODES.chase.convoy`: column, alarm, spread, sprint, triage).
 *
 * `mines` (a mine layer): it lays only with the hull within `range` behind it, and then steers onto
 * the line the hull will be on when it gets there (at most `lead` s ahead), so its mines land in the
 * hull's path.
 */
export interface ConvoyDef extends Common {
  kind: 'convoy';
  lookAhead: number;
  idlePace: number;
  mines?: { range: number; lead: number };
  /**
   * Bridges over fords (user's playtest, Dec 6, 2026: "convoy should prefer to use bridges"): a route
   * pays `wade` more for each tile of river it wades, so it goes round by a bridge in reach; and with
   * the river just ahead it heads for the far bank (up to `farBank` tiles on), so the route chooses
   * between the ford and a bridge rather than ending in the water.
   */
  wade: number;
  farBank: number;
  /**
   * In a city, the main road (user's playtest, Dec 6, 2026: "should stick to the main route, not use
   * side streets"): its goal is kept on the boulevard (however the convoy spreads, pulls aside, or
   * lays mines), and a route pays `mainRoad` more for each tile off it.
   */
  mainRoad: number;
}

/** Drives flat out at where the Behemoth will be, leading it by at most `maxLead` s of its travel (SPEC §7.4 bomb truck). */
export interface ChargeDef extends Common {
  kind: 'charge';
  maxLead: number;
}

/**
 * Works round behind the Behemoth and holds there (SPEC §7.4 spider walker), `hold` behind its tail
 * (the trailer's, when one is in tow), a little off to one side (`across` × the lane's half-width),
 * well inside the frame. It keeps `sideGap` clear of the hull's side while it works round; met
 * ahead, it first steps `stepAside` beyond that lane and lets the hull go by.
 */
export interface StalkerDef extends Common {
  kind: 'stalker';
  hold: { minRange: number; maxRange: number };
  replan: Replan;
  sideGap: number;
  stepAside: number;
  across: number;
}

/**
 * Screens the battle's targets (SPEC §4.4 Chase escorts): holds between the Behemoth and the target
 * nearest it, `standoff` out from the target toward the hull (never past halfway), `spread` to its
 * own side of that line, keeping pace with the target. Given to a unit by the battle as its role
 * (`Enemy.role`); once there's nothing left to screen, the unit goes back to its own behavior.
 */
export interface ScreenDef extends Common {
  kind: 'screen';
  standoff: number;
  spread: number;
  /**
   * Peeling off (user's playtest, Dec 6, 2026: convoy escorts "should mainly be fast hovercraft that
   * peel off to attack the behemoth"): screen for `screen` s (a range; the first rolled from 0, so a
   * screen doesn't go all at once), then run the unit's own behavior for `attack` s (a hovercraft's
   * raid on the rear), then screen again. Null: screens until there's nothing left to screen.
   */
  peel: { screen: readonly [number, number]; attack: readonly [number, number] } | null;
  /**
   * Joining (user's playtest, Dec 6, 2026: "hovercraft zooming up should take pot shots at the
   * behemoth"): one that comes in to join the screen (`ai.joining`) first makes a pass up the hull's
   * side, `out` off it and on to `ahead` of its middle, shooting as it goes, for at most `max` s,
   * then takes its place. Null: straight to its place.
   */
  join: { out: number; ahead: number; max: number } | null;
  /**
   * The units that make the joining pass (hovercraft); the rest just screen, as their own AI would
   * (user's playtest, Dec 6, 2026: the tanks "should not be faster and more maneuverable than they
   * were before. keep their AI as it was"). Dodging is the unit's own (`Common.dodge`).
   */
  nimble: readonly EnemyId[];
}

/**
 * Dodging (user's playtest, Dec 6, 2026: convoy escorts "should move around to avoid fire"): a round
 * of the Behemoth's that will hit it in the next `look` s (its path within `margin` of the unit's
 * edge, or a shell's burst catching it) is seen `chance` of the time (rolled once a round); seen,
 * the unit sidesteps across the round's path, away from it, at `speed` until it has gone by (at
 * least `hold` s, a range), and won't flinch again for `rest` s.
 */
export interface DodgeDef {
  look: number;
  margin: number;
  chance: number;
  speed: number;
  hold: readonly [number, number];
  rest: number;
  /**
   * The sidestep keeps `keep` of the unit's course. Out of a main gun's round it skids hard, with
   * `thrust` × its acceleration and `boost` × its top speed (a hover skirt kicked sideways): enough
   * to clear a cannon shell's burst most times (user's playtest, Dec 6, 2026: "hovercraft should try
   * to dodge enough not to get hit by the main cannon"). A main gun's round is rolled for even in the
   * middle of a sidestep, and seen `bigChance` of the time ("their dodge is good, but shouldn't be
   * 100% successful").
   */
  bigChance: number;
  keep: number;
  thrust: number;
  boost: number;
  /**
   * Jinking while it's aimed at, not only fired on (user's playtest, Dec 6, 2026: "hovercraft should
   * dodge more evasively, when being targeted not just fired on"): with the player's cursor within
   * `aim` of its edge, or one of the hull's automatic weapons on it, it jinks across the hull's line
   * of fire at `speed`, flipping every `flip` s (a range), until `linger` s after it's no longer
   * aimed at.
   */
  jink: { aim: number; speed: number; flip: readonly [number, number]; linger: number };
}

/**
 * Hit-and-run from the rear (SPEC §7 hovercraft): a cycle of three steps, each in view.
 * - stage: hold wide off its side of the hull, `stage.out` beyond the hull's side and `stage.ahead`
 *   of its middle (rolled each time), for `stage.wait` s;
 * - run: a pass across the rear quarter, firing as it goes: in from its side toward a point
 *   `run.depth` behind the tail (the trailer's, when one is in tow) and `run.lane` past the hull's
 *   line; it ends once it has crossed the hull's line behind the tail, after `run.max` s, or as soon
 *   as it has lost `run.flinch` of its HP on the way in;
 * - break: on across, sprinting out to `break.out` beyond the far side of the hull, `break.ahead` of
 *   its middle, for at most `break.max` s, then stage again there, or back on the first side `flip`
 *   of the time.
 * A point counts as reached within `arrive`. When it stages or breaks it rides deep water within
 * `water` of its point if there is any (nothing on tracks can follow it there).
 */
export interface RaiderDef extends Common {
  kind: 'raider';
  stage: { out: readonly [number, number]; ahead: readonly [number, number]; wait: readonly [number, number] };
  run: { depth: number; lane: number; max: number; flinch: number };
  break: { out: number; ahead: number; max: number };
  arrive: number;
  flip: number;
  water: number;
}

/**
 * Guard duty (SPEC §7.6: a gun truck posted with a field battery, or behind a Breach wall), given by
 * the battle as a role. Of the units in `wards` within `roam` of its post (`ai.anchor`), it covers
 * the one nearest the hull, standing `behind` beyond it on the line from the hull, so what is fired
 * at that unit passes over it (its point defense takes it on) and the unit stands between it and the
 * hull. Parked, it turns so its gun bears on the hull. With nothing left to cover (destroyed, or
 * more than `leftBehind` behind the hull's middle) it takes `after` for good and comes for the hull.
 */
export interface GuardDef extends Common {
  kind: 'guard';
  wards: readonly EnemyId[];
  roam: number;
  behind: number;
  leftBehind: number;
  after: SkirmisherDef;
}

/**
 * A spotter (SPEC §7.8, the mobile radar): it keeps a line to the hull for the guns it serves
 * (`EnemyDef.radar`). Beside the nearest of them within its reach (not more than `leftBehind` behind
 * the hull's middle) it parks within `park` of it, on its side away from the hull's line; with none,
 * it keeps pace `off` from the hull's line, `ahead` of its middle. Every `recheck` s it looks for a
 * spot round that point with a clear line to the hull, if the one it holds has none. It runs once the
 * hull is within `run`, until it is beyond `safe`: away from the hull, leaning `lean` ahead (1: as
 * much ahead as away). Unarmed, it may leave the frame.
 */
export interface SpotterDef extends Common {
  kind: 'spotter';
  park: number;
  leftBehind: number;
  off: number;
  ahead: number;
  run: number;
  safe: number;
  lean: number;
  recheck: number;
}

/**
 * A commander (SPEC §7.13, the command jeep; its command is `EnemyDef.command`'s, sim/command.ts). It
 * keeps behind its units: every `recheck` s it finds the thickest knot of the armed units within
 * `gather` of it (not more than `leftBehind` behind the hull's middle), those within `within` × its
 * radius of one of them, and holds beyond their middle on the line from the hull, `back` beyond it or
 * as far as puts it `stand` from the hull, but never more than `within` × its radius, so they stay in
 * its reach. It keeps `inset` inside the frame's leading edge once its units are inside it. With no
 * units it keeps pace `off` from the hull's line, `ahead` of its middle. It runs once the hull is
 * within `run`, until it is beyond `safe`: away from the hull, leaning `lean` ahead. Unarmed, it
 * never rams, and may leave the frame running.
 */
export interface CommanderDef extends Common {
  kind: 'commander';
  stand: number;
  back: number;
  within: number;
  gather: number;
  leftBehind: number;
  inset: number;
  run: number;
  safe: number;
  lean: number;
  recheck: number;
  off: number;
  ahead: number;
}

/**
 * A troop carrier (SPEC §7.10, the APC; its load and its drop are `EnemyDef.apc`'s, sim/apc.ts). On
 * its run it makes for its drop point, `ahead` beyond the hull's nose and `out` beyond its side, on
 * the side it came in on (the other where there's no room), keeping pace with it; within `arrive`
 * of it, on screen, it stops there to unload, and so it does wherever it is once it has been `late`
 * s on screen without getting there, or has fallen back level with the hull's nose (it can't get
 * ahead of it now). Unloaded, it fights from the hull's flank, holding `flank`
 * beyond its side and `abeam` ahead of its middle, keeping pace.
 */
export interface CarrierDef extends Common {
  kind: 'carrier';
  ahead: number;
  out: number;
  arrive: number;
  late: number;
  flank: number;
  abeam: number;
}

/**
 * Runs from the hull (SPEC §7.9, the mobile command post). It waits where it was put until it has
 * the hull in sight within `sight` (on screen, with a line to it, by the rules units fire by), is
 * hit, or the hull comes through the Breach wall it waits behind (`stepObjective` decides, and sets
 * `AiMemory.running`). Then it drives up the field, steering for a point `lookAhead` up the
 * guaranteed lane, at `pace` × the hull's rated cruise (its own top speed the cap), and never
 * turns to fight.
 */
export interface GetawayDef extends Common {
  kind: 'getaway';
  pace: number;
  lookAhead: number;
  sight: number;
}

/**
 * A boat on the hull's flank (SPEC §W4, the patrol boat; `sim/ai/patrol.ts`). It holds a place on the
 * water beside the hull and takes two in turn, each kept in view:
 * - abeam: `abeam.ahead` of the hull's middle, in the middle of the water it floats on there, or
 *   along that water's edge nearest the hull once the hull is more than `reach` × its gun's range
 *   from the middle. It stays `abeam.spell` s (a range), and its gun is laid on the hull.
 * - astern: `astern.behind` behind the tail (the trailer's, when one is in tow), on the water nearest
 *   the hull's line there, for `astern.spell` s; its gun goes for what is behind the hull then (a
 *   drone that is out, the trailer, the rear armor).
 * A spell counts down while it is within 2 × `arrive` of its place, and at `adrift` × that pace while
 * it is not (so a boat that can't get there still takes its turn). The places are the river's own, by
 * the hull's place along it: it does not move off for a hull that wades in. More than `far` from its
 * place it drives for it flat out along the water; nearer, it keeps the hull's pace and closes in. A
 * second boat wanting the same place holds `spacing` further along (ahead of the first abeam, behind
 * it astern), a third as much again. On water that is no river battle's river (a pond the dev lever
 * put it on) it stays where it is.
 */
export interface PatrolDef extends Common {
  kind: 'patrol';
  abeam: { ahead: number; spell: readonly [number, number] };
  astern: { behind: number; spell: readonly [number, number] };
  reach: number;
  arrive: number;
  adrift: number;
  far: number;
  spacing: number;
}

/**
 * A boat that holds a stretch of the river (SPEC §W4, the gunboat; `sim/ai/holdStretch.ts`): the
 * deep water between two bars it cannot pass (a ford, a shoal), less `BOATS.stretch.margin` at each
 * end. It waits where it was put, mid-channel, until the hull comes up; from `lead` before the hull's
 * middle is level with it, its place is `lead` ahead of that middle, mid-channel, and it goes down
 * the river beside the hull for as long as its stretch and its speed allow. It never comes back up
 * the river, and it stops at the end of its stretch and is left behind. It does not move off for a
 * hull that wades in: while the hull's middle is on the river's water, or on a deck over it, it holds
 * where it is. Round a hull stopped for its last stand it closes to the point of its stretch
 * nearest that place, up the river too. A fallen span between it and its place holds it where it
 * is while its wreck blocks boats. On water that is no river battle's deep water (a lake the dev lever put it on) it stays put.
 */
export interface HoldStretchDef extends Common {
  kind: 'holdStretch';
  lead: number;
}

/**
 * Sits in the hull's way (the Hedgehog; `sim/ai/blocker.ts`). While the hull's nose is short of it,
 * it makes for the ground the hull will drive over at its own place along the field (the hull's line
 * where the hull will be when it gets there, by its present course, looking at most `lead` s ahead)
 * and stops there. Once the nose has reached it, it turns and plods after the hull's tail flat out.
 * It never backs away, seeks no cover, keeps no face toward the hull, and never flees: the hull and
 * its path are no obstacle to it, so it goes where it means to and is run down there or passed.
 */
export interface BlockerDef extends Common {
  kind: 'blocker';
  lead: number;
}

/**
 * Burns the hull from alongside (the Scorcher; `sim/ai/alongside.ts`): with its main gun's reload all
 * but up (`ready` s or less left) or a burst being laid or fired, it runs in to its place alongside
 * the hull on the flank it is on, `gap` beyond the hull's side, `abeam` ahead of its middle, and holds
 * there; the rest of the time (the projector recovering) it sheers off to `out` beyond the hull's side,
 * `back` behind its middle, where it is a harder target, keeping pace. Every point is kept in view.
 */
export interface AlongsideDef extends Common {
  kind: 'alongside';
  gap: number;
  abeam: number;
  out: number;
  back: number;
  ready: number;
}

export type BehaviorDef = SkirmisherDef | HoldAheadDef | AmbusherDef | SkirmishLineDef | FixedDef | ConvoyDef | ChargeDef | StalkerDef | ScreenDef | RaiderDef | GuardDef | SpotterDef | CommanderDef | CarrierDef | GetawayDef | PatrolDef | HoldStretchDef | BlockerDef | AlongsideDef;
export type BehaviorKind = BehaviorDef['kind'];

/** A behavior's settings: the unit's own numbers, with the preset's defaults for anything it leaves out. */
type Opts<D extends BehaviorDef, Required extends keyof D> = Pick<D, Required> & Partial<Omit<D, 'kind' | Required>>;

/** A preferred distance band for a behavior that has one (the orbit or the hold), for its first roll; 0 otherwise. */
export function behaviorBand(b: BehaviorDef): { minRange: number; maxRange: number } {
  switch (b.kind) {
    case 'skirmisher':
    case 'holdAhead':
      return b.orbit;
    case 'stalker':
      return b.hold;
    case 'ambusher':
      return { minRange: 0, maxRange: b.reach };
    default:
      return { minRange: 0, maxRange: 0 };
  }
}

export function skirmisher(o: Opts<SkirmisherDef, 'orbit' | 'siege' | 'rearInset'>): SkirmisherDef {
  return { kind: 'skirmisher', lead: 0.6, ...o, replan: o.replan ?? { every: [3, 7], flip: 0.4 } };
}

export function holdAhead(o: Opts<HoldAheadDef, 'orbit' | 'arc' | 'siege' | 'rearInset'>): HoldAheadDef {
  return { kind: 'holdAhead', laneGap: 14, laneStep: 40, ...o, replan: o.replan ?? { every: [4, 8], flip: 0.5 } };
}

export function ambusher(o: Opts<AmbusherDef, 'reach' | 'siege'>): AmbusherDef {
  return {
    kind: 'ambusher',
    rearInset: 0,
    recheck: 1,
    laneClear: 18,
    laneReach: 0.7,
    ...o,
    score: o.score ?? { inPath: 3, farOff: 2, behind: 2 },
  };
}

export function skirmishLine(o: Opts<SkirmishLineDef, 'siege'>): SkirmishLineDef {
  return { kind: 'skirmishLine', rearInset: 0, hold: [2.5, 5], rush: 30, rushTime: 2.5, cover: 16, laneClear: 14, stand: 0.85, ahead: 100, warn: 2, ...o };
}

export function fixed(): FixedDef {
  return { kind: 'fixed', rearInset: 0, siege: null };
}

export function convoy(o: Partial<Omit<ConvoyDef, 'kind'>> = {}): ConvoyDef {
  return { kind: 'convoy', rearInset: 0, siege: null, lookAhead: 60, idlePace: 0.6, wade: 8, farBank: 12, mainRoad: 3, ...o };
}

export function getaway(o: Omit<GetawayDef, 'kind' | 'rearInset' | 'siege'>): GetawayDef {
  return { kind: 'getaway', rearInset: 0, siege: null, ...o };
}

export function charge(o: Partial<Omit<ChargeDef, 'kind'>> = {}): ChargeDef {
  return { kind: 'charge', rearInset: 0, siege: null, maxLead: 1.5, ...o };
}

export function raider(o: Opts<RaiderDef, 'siege' | 'rearInset'>): RaiderDef {
  return {
    kind: 'raider',
    arrive: 16,
    flip: 0.2,
    water: 64,
    ...o,
    stage: o.stage ?? { out: [70, 110], ahead: [-10, 50], wait: [1.5, 3] },
    run: o.run ?? { depth: 30, lane: 50, max: 4, flinch: 0.25 },
    break: o.break ?? { out: 130, ahead: 20, max: 2.5 },
  };
}

/** A role, not a unit's own behavior: the unit's own `rearInset`, last-stand ring, and weave still apply. */
export function screen(o: Partial<Omit<ScreenDef, 'kind'>> = {}): ScreenDef {
  return { kind: 'screen', rearInset: 0, siege: null, standoff: 45, spread: 24, peel: null, join: null, nimble: [], ...o };
}

/** No last-stand ring: unarmed, it keeps its line and its distance from a stopped hull too. */
export function spotter(o: Omit<SpotterDef, 'kind' | 'rearInset' | 'siege'>): SpotterDef {
  return { kind: 'spotter', rearInset: 0, siege: null, ...o };
}

/** No last-stand ring: unarmed, it keeps behind its units and its distance from a stopped hull too. */
export function commander(o: Omit<CommanderDef, 'kind' | 'rearInset' | 'siege'>): CommanderDef {
  return { kind: 'commander', rearInset: 0, siege: null, ...o };
}

/** No last-stand ring: against a stopped hull it unloads and fights as against a moving one (its points are the hull's). */
export function carrier(o: Omit<CarrierDef, 'kind' | 'rearInset' | 'siege'>): CarrierDef {
  return { kind: 'carrier', rearInset: 0.2, siege: null, ...o };
}

/** No last-stand ring: a ring on land is no use to a boat, and its places beside a stopped hull are the same two. */
export function patrol(o: Omit<PatrolDef, 'kind' | 'siege'>): PatrolDef {
  return { kind: 'patrol', siege: null, ...o };
}

/** No last-stand ring: its stretch is all the water it has, and it closes on a stopped hull along that. */
export function holdStretch(o: Omit<HoldStretchDef, 'kind' | 'siege'>): HoldStretchDef {
  return { kind: 'holdStretch', siege: null, ...o };
}

export function blocker(o: Opts<BlockerDef, 'lead' | 'siege'>): BlockerDef {
  return { kind: 'blocker', rearInset: 0, ...o };
}

/** No last-stand ring: its places are the hull's, so it runs in on a stopped hull as on a moving one. */
export function alongside(o: Opts<AlongsideDef, 'gap' | 'abeam' | 'out' | 'back' | 'ready'>): AlongsideDef {
  return { kind: 'alongside', rearInset: 0.12, siege: null, ...o };
}

export function stalker(o: Opts<StalkerDef, 'hold' | 'siege' | 'rearInset'>): StalkerDef {
  return { kind: 'stalker', sideGap: 30, stepAside: 10, across: 0.5, ...o, replan: o.replan ?? { every: [4, 8], flip: 0.35 } };
}
