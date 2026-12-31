import { ARMOR_ARCS, type ArmorArc, type CoreComponent, type DriveKind } from './chassis';
import { ARMOR_KIND } from './tuning';

/**
 * Component upgrades (SPEC §5.6). Two kinds:
 * - **Grades:** every core component comes in Gen 1 (what the chassis is built with), Gen 2, and
 *   Gen 3. A higher grade replaces the component outright: better, and heavier. Its stats are
 *   multipliers on the chassis' own Gen 1 numbers, so one table serves every chassis class.
 * - **Mods:** leveled tracks bought on one part (a hardpoint mount, an armor zone, a core
 *   component). Each level is one depot action. Mods on hull fixtures (mounts, armor) stay when a
 *   weapon is swapped; mods on a core component go with it when it's replaced.
 */

export type Gen = 1 | 2 | 3;
/** The grades a depot can sell (Gen 1 is what the chassis comes with). */
export type UpgradeGen = 2 | 3;

export interface GradeDef {
  /** Tons over the Gen 1 part (Gen 1 counts as part of the chassis). */
  mass: number;
  /** Integrity multiplier. */
  hp: number;
  blurb: string;
  /** The treads' grade on a hull with another drive: its blurb in that drive's words (`gradeBlurb`). */
  drives?: Partial<Record<DriveKind, string>>;
  /** Reactor: output, capacitor, and detonation (radius and damage) multipliers. */
  output?: number;
  capacitor?: number;
  blast?: number;
  /** Sensors: reveal radius and auto-weapon reach multipliers. */
  reveal?: number;
  reach?: number;
  /** Fire control: extra channels, the auto-fire spread multiplier, and the fire keys it offers (`FIRE_KEYS`, in order). */
  channels?: number;
  spread?: number;
  keys?: number;
  /** Magazine: cook-off damage multiplier, and the rounds every weapon it feeds carries, a multiplier on the weapon's own (`fullLoad`). */
  cookOff?: number;
  ammo?: number;
  /** Treads: mass capacity multiplier. */
  capacity?: number;
}

export const GRADES: Record<CoreComponent, Record<UpgradeGen, GradeDef>> = {
  reactor: {
    2: { mass: 15, hp: 1.15, output: 1.3, capacitor: 1.25, blast: 1.15, blurb: 'Hotter core: more power, a bigger blast.' },
    3: { mass: 30, hp: 1.3, output: 1.6, capacitor: 1.5, blast: 1.3, blurb: 'A star in a box. Feeds any energy build.' },
  },
  sensors: {
    2: { mass: 3, hp: 1.25, reveal: 1.3, reach: 1.1, blurb: 'Sees into cover sooner; autos reach farther.' },
    3: { mass: 6, hp: 1.5, reveal: 1.6, reach: 1.2, blurb: 'Nothing hides for long.' },
  },
  fireControl: {
    // A fire key a grade (the user, Dec 29, 2026: "improving fire control gives additional keys for fire mapping. let's use 1, 2, and 3").
    2: { mass: 4, hp: 1.25, channels: 1, spread: 0.8, keys: 1, blurb: 'Fire key 1, one more Auto channel, tighter auto fire.' },
    3: { mass: 8, hp: 1.5, channels: 2, spread: 0.6, keys: 2, blurb: 'Fire keys 1 and 2, two more Auto channels, much tighter fire.' },
  },
  magazine: {
    // More rounds for every weapon it feeds (the user, Dec 29, 2026: "improving magazines provides more ammo
    // storage for all ammo-based components"; ×1.25 and ×1.5 are the director's, provisional, SPEC §16 Q109).
    2: { mass: 8, hp: 1.5, cookOff: 0.7, ammo: 1.25, blurb: 'Armored racks: more rounds, tougher, a softer cook-off.' },
    3: { mass: 16, hp: 2, cookOff: 0.45, ammo: 1.5, blurb: 'Compartmented: half again the rounds, most of a cook-off contained.' },
  },
  // The treads' grade is the running gear of every tread set: outboard pods get the same
  // multipliers on their own integrity and capacity (user's call, Nov 2026).
  treads: {
    2: {
      mass: 10,
      hp: 1.2,
      capacity: 1.15,
      blurb: 'Wider links on every tread set: tougher, carry more.',
      drives: { legs: 'Stronger joints in every leg: tougher, carry more.', skirts: 'Thicker skirts on every section: tougher, carry more.' },
    },
    3: {
      mass: 20,
      hp: 1.4,
      capacity: 1.3,
      blurb: 'Heavy running gear for a heavy machine, every set.',
      drives: { legs: 'Heavy actuators for a heavy machine, every leg.', skirts: 'Bigger lift fans and heavy skirts, every section.' },
    },
  },
};

/** A grade's blurb on a hull whose drive is `drive`: the treads' in the words of its legs or skirts, the rest as written. */
export function gradeBlurb(g: GradeDef, drive: DriveKind): string {
  return g.drives?.[drive] ?? g.blurb;
}

export interface ArmorGradeDef {
  /** Multiplier on every armor zone's Gen 1 armor (Plate multiplies what this gives). */
  armor: number;
  /** Tons over the Gen 1 armor. */
  mass: number;
  price: number;
  /** Relative odds of a depot's armor offer being this grade (times the sector's odds for its generation). */
  weight: number;
  blurb: string;
}

/**
 * The armor's grades (SPEC §8.2a, provisional): one grade for every zone, as the treads' grade is
 * every set's. A depot sells at most one (`DEPOT.armorStock`); it arrives whole, and the old armor's
 * Plate goes with it. Gen 1 is the chassis' own: it multiplies, weighs, and costs nothing, so a Gen 1
 * armor of a kind (SPEC §5.7) costs only the kind's step (`ARMOR_KIND.price`); its weight is Gen 2's
 * and Gen 3's, so a kind's armor at a depot takes its grade by the sector's odds alone.
 */
export const ARMOR_GRADES: Record<Gen, ArmorGradeDef> = {
  1: { armor: 1, mass: 0, price: 0, weight: 2, blurb: "The chassis' own plate." },
  2: { armor: 1.25, mass: 12, price: 160, weight: 2, blurb: 'Thicker plate on every zone, nose to tail.' },
  3: { armor: 1.5, mass: 24, price: 280, weight: 2, blurb: 'Layered plate: half again the armor, everywhere.' },
};

/** Mod tracks. */
export type TrackId = 'harden' | 'traverse' | 'plate' | 'capacitor' | 'load' | 'channel' | 'breaker' | 'rack';

/**
 * The kinds of part a mod can go on: the reactor, a tread set (the chassis' own, or an add-on set
 * like the outboard pods), fire control, any other core component, a turret ring's main slot (the
 * ring itself), any other slot on a ring (a coax or a twin turret's second gun: no traverse of its
 * own), a hull mount that turns on its own, an armor zone, the ram plow, and a drone bay of any kind (on
 * the trailer or in a deck bay). The other modules and the other add-ons' own parts (panels, the
 * trailer frame) take none (yet).
 */
export type PartKind = 'reactor' | 'treads' | 'fireControl' | 'core' | 'ring' | 'coax' | 'mount' | 'armor' | 'plow' | 'droneBay';

export interface TrackDef {
  name: string;
  /** What it can go on. */
  on: readonly PartKind[];
  /** What one level does, for the depot. */
  blurb: string;
  /** Added to the stat's multiplier per level (+20% = 0.2); for `channel`, channels added per level; for `rack`, drones; unused by `breaker` (it's on or off). */
  per: number;
  /** Fire keys added per level (the Auto link's one, after the fire control's grade's). */
  keys?: number;
  /** Tons per level. */
  mass: number;
  /** Levels it goes up to; missing = `DEPOT.maxModLevel`. */
  max?: number;
}

/** In the order the depot lists them. */
export const TRACKS: Record<TrackId, TrackDef> = {
  harden: { name: 'Harden', on: ['reactor', 'treads', 'fireControl', 'core', 'ring', 'coax', 'mount', 'plow'], blurb: '+20% integrity', per: 0.2, mass: 2 },
  traverse: { name: 'Traverse', on: ['ring', 'mount'], blurb: '+25% traverse', per: 0.25, mass: 1 },
  plate: { name: 'Plate', on: ['armor'], blurb: '+20% armor', per: 0.2, mass: 4 },
  capacitor: { name: 'Cap bank', on: ['reactor'], blurb: '+20% capacitor', per: 0.2, mass: 3 },
  // Carry more without a second tread set: three levels add +24% (67 t on a Class II), well short
  // of outboard treads' +140 t (user's call, Nov 2026).
  load: { name: 'Load', on: ['treads'], blurb: '+8% load capacity', per: 0.08, mass: 3 },
  // A third weapon on Auto without waiting for a better fire control to turn up: always on offer,
  // one level, and dear (user's call, Nov 2026: "upgradable to 3 autos, but be expensive"). It's
  // on top of whatever the fire control's grade gives, and a fire key after the grade's (Dec 29, 2026).
  channel: { name: 'Auto link', on: ['fireControl'], blurb: '+1 Auto channel, +1 fire key', per: 1, keys: 1, mass: 4, max: 1 },
  // Teeth and a wedge on the ram plow (user's request, Nov 2026: "an upgrade to the plow that allows
  // the behemoth to crush rocks instead of being redirected left or right"). One level; it works
  // only while the blade holds, and each rock tile wears it (`OBSTACLE_CLASSES.rock`). Since Dec 22,
  // 2026 the blade also takes a building's whole ram, a fifth cheaper (`RAM.breaker`).
  breaker: { name: 'Breaker', on: ['plow'], blurb: 'crushes rock, shrugs off buildings', per: 1, mass: 6, max: 1 },
  // One drone more a level, the drone with it (the user, Dec 30, 2026: "upgrading the bay should
  // increase drone numbers", "+1 three steps"). The only track a drone bay takes. Its levels and its
  // tons go with the bay (`fitModule`): weighed with it, sold or lost with it.
  rack: { name: 'Drone rack', on: ['droneBay'], blurb: '+1 drone', per: 1, mass: 3, max: 3 },
};

/** Levels a track goes up to: its own cap, or `fallback` (`DEPOT.maxModLevel`). */
export function trackMax(track: TrackId, fallback: number): number {
  return TRACKS[track].max ?? fallback;
}

/**
 * The most levels a track can ever hold: `over` past the depot's cap for a track on the general
 * cap (an event's find, `EVENTS.overLimit`), and never past a cap of its own (the Auto link and
 * the Breaker are one level, and that's all there is of them).
 */
export function trackLimit(track: TrackId, fallback: number, over: number): number {
  return trackMax(track, fallback) + (TRACKS[track].max === undefined ? over : 0);
}

/** Grades fitted per core component (missing = Gen 1). */
export type Grades = Partial<Record<CoreComponent, UpgradeGen>>;
/** Mod levels by part id (a core component, a hardpoint slot, or `armorPart(arc)`), then track. */
export type Mods = Record<string, Partial<Record<TrackId, number>>>;

/**
 * The kinds of armor (SPEC §5.7 "The plain armor and three kinds"), each taking less from one kind of
 * damage (`ARMOR_KIND`). Composite, the plain armor every hull is built with, is not a kind: it is an
 * armor without one.
 */
export type ArmorKind = 'faceHardened' | 'reactive' | 'ablative';
export const ARMOR_KINDS: readonly ArmorKind[] = ['faceHardened', 'reactive', 'ablative'];

/**
 * The hull's armor as fitted (SPEC §8.2a, §5.7): a part of its own, not a core component, with its
 * grade and its kind (none: composite). Missing = the Gen 1 composite armor the chassis comes with;
 * a composite fit has no `kind` key at all, so a composite hull's state is as it was before kinds.
 */
export interface ArmorFit {
  gen: Gen;
  kind?: ArmorKind;
}

export interface Upgrades {
  grades: Grades;
  mods: Mods;
  /** The armor's grade and kind, when it is over Gen 1 or has a kind (`ARMOR_GRADES`, `ARMOR_KIND`); missing = Gen 1 composite. */
  armorFit?: ArmorFit;
}

export const NO_UPGRADES: Upgrades = { grades: {}, mods: {} };

/**
 * The part id an armor zone's mods are filed under. The two front halves share one, `armor.front`:
 * a Plate level thickens the whole glacis (user's call, Nov 2026; they were bought apart before).
 */
export function armorPart(arc: ArmorArc): string {
  return arc === 'frontLeft' || arc === 'frontRight' ? 'armor.front' : `armor.${arc}`;
}

/** The armor zones a part id covers (both halves for `armor.front`); empty for anything else. */
export function armorArcsOf(part: string): ArmorArc[] {
  return ARMOR_ARCS.filter((arc) => armorPart(arc) === part);
}

/** Every armor part id, in zone order (the front once). */
export const ARMOR_PARTS: readonly string[] = [...new Set(ARMOR_ARCS.map(armorPart))];

/** A core component's display name with its grade, e.g. "Gen 2 reactor". */
export function gradeName(gen: Gen, name: string): string {
  return `Gen ${gen} ${name.toLowerCase()}`;
}

/** A kind of armor as the player reads it, lower case: "face-hardened". */
export function armorKindWord(kind: ArmorKind): string {
  return kind === 'faceHardened' ? 'face-hardened' : kind;
}

/**
 * The armor's name with its grade and kind: composite as the armor is always named ("Gen 1 armor"),
 * a kind at Gen 1 by its kind alone ("Reactive armor"), above it both ("Gen 2 reactive armor").
 * Never the word "composite".
 */
export function armorName(gen: Gen, kind?: ArmorKind): string {
  if (!kind) return gradeName(gen, 'Armor');
  const word = armorKindWord(kind);
  return gen === 1 ? `${word[0]!.toUpperCase()}${word.slice(1)} armor` : `Gen ${gen} ${word} armor`;
}

/** What a kind of armor does, a line each, for the depot: worked out from `ARMOR_KIND`, never typed as figures. */
export function armorKindLines(kind: ArmorKind): string[] {
  const k = ARMOR_KIND.kinds[kind];
  const lines = [`Takes ${Math.round((1 - k.takes) * 100)}% less from ${k.against}`];
  if (kind === 'reactive') lines.push(`Catches ${ARMOR_KIND.catch === 0.5 ? 'half' : `${Math.round(ARMOR_KIND.catch * 100)}%`} of a rocket or missile that gets past the armor`);
  return lines;
}
