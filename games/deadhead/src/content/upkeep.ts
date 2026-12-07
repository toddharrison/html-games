// Upkeep as data (SPEC 8.3-8.10): wear by use, the fault kinds of each component, tells, the four kinds of
// fixing, spares grades, hazards, being adrift, and the yard's prices. Every number is *(tuning)*: the spec
// gives the shape and few numbers, so these are M3's starting values (SPEC 20, M3's block), measured by the
// bot (SPEC 17.7) and changed only when the user asks.

import type { ComponentId, FixtureKind } from './ships/format.ts';

export const GRADES = ['new', 'used', 'salvaged'] as const;
export type Grade = (typeof GRADES)[number];

/**
 * SPEC 8.6: a spare's grade caps the condition a repair restores, and sets how often the part faults after
 * (percent of the band's odds); a repair brings `restore` points back.
 */
export const GRADE: Record<Grade, { cap: number; odds: number; restore: number }> = {
  new: { cap: 100, odds: 70, restore: 15 },
  used: { cap: 80, odds: 100, restore: 10 },
  salvaged: { cap: 60, odds: 150, restore: 6 },
};

/** SPEC 8.4: performance by band, percent: what a weakened part still gives. */
export const BAND_PERF = { good: 100, worn: 95, rough: 85, failing: 65, dead: 0 } as const;

/** SPEC 8.5: a fault's chance an hour in use, per 100,000, by band. Dead parts don't fault: they're dead. */
export const FAULT_ODDS = { good: 10, worn: 50, rough: 200, failing: 800, dead: 0 } as const;

/**
 * SPEC 8.4: wear in use, tenths of a point a day under way at cruise (the drive's 1 is M1b's 0.1 a day,
 * confirmed by the user), scaled by the class's upkeep and, for the drive train, the burn.
 */
export const WEAR_PER_DAY: Record<ComponentId, number> = {
  drive: 1, reactor: 2, power: 2, cooling: 3, fuel: 2, helm: 2, thrusters: 1, liftEngines: 0, airframe: 0, heatShield: 0,
  landingGear: 0, lifeSupport: 3, sensors: 2, comms: 2, dockingCollar: 0, hull: 1, cargoGear: 0,
};
/** The parts the burn strains (SPEC 10.2). */
export const DRIVE_TRAIN: ComponentId[] = ['drive', 'reactor', 'power', 'cooling', 'fuel'];

/** SPEC 8.3, 5.4: what each docking wears, tenths of a point, by the port's approach. */
export const APPROACH_WEAR: Record<'entry' | 'powered' | 'dock', Partial<Record<ComponentId, number>>> = {
  entry: { heatShield: 30, airframe: 10, liftEngines: 10, landingGear: 10, thrusters: 5 },
  powered: { liftEngines: 20, landingGear: 10, thrusters: 10 },
  dock: { dockingCollar: 10, thrusters: 5 },
};

/** SPEC 8.4: the ceiling falls a point for every this many days under way; a jury-rig takes `jury` more. */
export const CEILING = { daysPerPoint: 60, jury: 3, overhaul: 95 } as const;

/** The belly (SPEC 8.6): reached only landed or docked, never in flight. */
export const BELLY: ComponentId[] = ['heatShield', 'landingGear', 'liftEngines'];

/** What a fault does as it goes unfixed (SPEC 8.5): `fire` at the drive and reactor; `breach` lets the air out. */
export type Worse = 'stop' | 'fire' | 'breach';
export type Sense = 'sight' | 'sound' | 'smell';

export interface FaultKind {
  id: string;
  component: ComponentId;
  /** The fixture kinds it can name (SPEC 8.2); any of the component's if none. */
  at?: FixtureKind[];
  /** How the tell shows (SPEC 8.4, 18.5). */
  sense: Sense;
  /** SPEC 11.2. */
  difficulty: number;
  /** Seconds of a field fix at an ordinary pace (SPEC 4.3: 30-90 s). */
  work: number;
  /** The part's performance while it runs unfixed, percent. */
  perf: number;
  /** Extra wear while it runs, tenths of a point an hour. */
  wear: number;
  /** Minutes until it shuts the part down, and what happens then. */
  shutdown: number;
  worse: Worse;
}

export const FAULTS: FaultKind[] = [
  { id: 'coolantLine', component: 'drive', at: ['drive'], sense: 'smell', difficulty: 1, work: 60, perf: 50, wear: 120, shutdown: 5, worse: 'fire' },
  { id: 'dryBearing', component: 'drive', sense: 'sound', difficulty: 2, work: 75, perf: 60, wear: 90, shutdown: 8, worse: 'fire' },
  { id: 'stickingRelay', component: 'reactor', sense: 'sound', difficulty: 2, work: 60, perf: 60, wear: 60, shutdown: 8, worse: 'fire' },
  { id: 'weepingSeal', component: 'reactor', sense: 'smell', difficulty: 2, work: 90, perf: 70, wear: 90, shutdown: 6, worse: 'fire' },
  { id: 'scorchedBus', component: 'power', sense: 'smell', difficulty: 2, work: 60, perf: 60, wear: 60, shutdown: 6, worse: 'fire' },
  { id: 'weakBreaker', component: 'power', sense: 'sight', difficulty: 1, work: 30, perf: 75, wear: 30, shutdown: 15, worse: 'stop' },
  { id: 'knockingPump', component: 'cooling', sense: 'sound', difficulty: 2, work: 60, perf: 60, wear: 60, shutdown: 10, worse: 'stop' },
  { id: 'crackedFin', component: 'cooling', sense: 'sight', difficulty: 1, work: 45, perf: 70, wear: 40, shutdown: 20, worse: 'stop' },
  { id: 'seepingLine', component: 'fuel', sense: 'smell', difficulty: 1, work: 45, perf: 80, wear: 40, shutdown: 15, worse: 'stop' },
  { id: 'stickingValve', component: 'fuel', sense: 'sound', difficulty: 2, work: 60, perf: 60, wear: 40, shutdown: 12, worse: 'stop' },
  { id: 'wanderingGyro', component: 'helm', sense: 'sight', difficulty: 2, work: 60, perf: 70, wear: 30, shutdown: 20, worse: 'stop' },
  { id: 'slackServo', component: 'helm', sense: 'sound', difficulty: 1, work: 40, perf: 80, wear: 30, shutdown: 25, worse: 'stop' },
  { id: 'fouledNozzle', component: 'thrusters', sense: 'sight', difficulty: 1, work: 40, perf: 70, wear: 30, shutdown: 20, worse: 'stop' },
  { id: 'misfire', component: 'thrusters', sense: 'sound', difficulty: 2, work: 60, perf: 60, wear: 40, shutdown: 15, worse: 'stop' },
  { id: 'chippedFan', component: 'liftEngines', sense: 'sound', difficulty: 2, work: 75, perf: 70, wear: 40, shutdown: 20, worse: 'stop' },
  { id: 'crackedMount', component: 'liftEngines', sense: 'sight', difficulty: 3, work: 90, perf: 60, wear: 40, shutdown: 25, worse: 'stop' },
  { id: 'liftingPanel', component: 'airframe', sense: 'sight', difficulty: 1, work: 45, perf: 80, wear: 30, shutdown: 30, worse: 'stop' },
  { id: 'stiffHinge', component: 'airframe', at: ['elevon'], sense: 'sound', difficulty: 2, work: 60, perf: 70, wear: 30, shutdown: 30, worse: 'stop' },
  { id: 'crackedTile', component: 'heatShield', sense: 'sight', difficulty: 2, work: 75, perf: 70, wear: 30, shutdown: 30, worse: 'stop' },
  { id: 'leakingStrut', component: 'landingGear', sense: 'smell', difficulty: 2, work: 60, perf: 70, wear: 30, shutdown: 30, worse: 'stop' },
  { id: 'stickingLock', component: 'landingGear', sense: 'sound', difficulty: 1, work: 40, perf: 80, wear: 30, shutdown: 30, worse: 'stop' },
  { id: 'cloggedFilter', component: 'lifeSupport', sense: 'smell', difficulty: 1, work: 45, perf: 70, wear: 40, shutdown: 15, worse: 'stop' },
  { id: 'whiningPump', component: 'lifeSupport', sense: 'sound', difficulty: 2, work: 60, perf: 70, wear: 40, shutdown: 15, worse: 'stop' },
  { id: 'driftingArray', component: 'sensors', sense: 'sight', difficulty: 2, work: 60, perf: 60, wear: 30, shutdown: 30, worse: 'stop' },
  { id: 'looseFeed', component: 'comms', sense: 'sound', difficulty: 1, work: 30, perf: 70, wear: 30, shutdown: 30, worse: 'stop' },
  { id: 'cookedBoard', component: 'comms', at: ['console'], sense: 'smell', difficulty: 2, work: 75, perf: 50, wear: 40, shutdown: 20, worse: 'stop' },
  { id: 'perishedGasket', component: 'dockingCollar', sense: 'sight', difficulty: 1, work: 45, perf: 70, wear: 30, shutdown: 30, worse: 'stop' },
  { id: 'weepingSeam', component: 'hull', sense: 'sound', difficulty: 2, work: 60, perf: 80, wear: 60, shutdown: 10, worse: 'breach' },
  { id: 'slippingWinch', component: 'cargoGear', sense: 'sound', difficulty: 1, work: 40, perf: 70, wear: 30, shutdown: 30, worse: 'stop' },
  { id: 'hydraulicLeak', component: 'cargoGear', sense: 'smell', difficulty: 2, work: 60, perf: 60, wear: 30, shutdown: 25, worse: 'stop' },
];

/** An event's fault (SPEC 14.1) is like a fault of difficulty 2. */
export const EVENT_FAULT: Omit<FaultKind, 'id' | 'component'> = { sense: 'sight', difficulty: 2, work: 60, perf: 60, wear: 60, shutdown: 10, worse: 'stop' };

/**
 * SPEC 8.4: a tell comes this many hours before its fault. A mechanic on the engine board catches each
 * tell's hour with (board + 15 x Mechanics)%; anyone within `near` tiles of the fixture on its deck, `nearChance`%.
 * Caught, it is a small job: `smallWork` percent of the fault's work, a check one easier, no spare.
 */
export const TELL = { hours: [3, 12] as const, board: 20, perSkill: 15, near: 4, nearChance: 15, smallWork: 50 };

/** SPEC 8.6, 11.4: a jury-rig: work seconds, how long it holds (hours), the mechanic's edge, the ceiling it costs. */
export const JURY = { work: 30, holds: [6, 48] as const, edgePercent: 150, ceiling: CEILING.jury };

/** SPEC 8.6: maintenance raises a part a point an hour at an ordinary pace, up to its ceiling. */
export const MAINTAIN = { pointsPerHour: 1, findPerHour: 3 };

/** The bench (SPEC 8.2): two salvaged spares into one used, an hour's work. */
export const MAKE = { hours: 1, takes: 2 };
/**
 * SPEC 10.3, 18.6 (tuning): the accounts done at the desk take `hours`; they are due once `due` papers wait in the
 * shoebox, or any wait and the ledger is `staleDays` old.
 */
export const ACCOUNTS = { hours: 1, due: 6, staleDays: 14 };

/** Spares racks by class, units. */
export const RACKS = { whippet: 4, dray: 8, bullock: 14, sumpter: 10, hackney: 8, tun: 8, mule: 6, cutter: 6, mastiff: 12, palfrey: 5 } as const;

/**
 * Medical stores (SPEC 8.7, 11.5; tuning): packs the medicine cabinet holds by class, a pack's price at any dock
 * office, and what a treatment's chance loses with none aboard. A treatment uses one pack, taken or not.
 */
export const MEDICAL = { room: { whippet: 6, dray: 10, bullock: 16, sumpter: 12, hackney: 12, tun: 8, mule: 6, cutter: 10, mastiff: 14, palfrey: 8 }, price: 40, without: 30 } as const;

/**
 * Outside (SPEC 8.6): suiting up and stowing take `suit` s at the lockers; the lock cycles in `lock` s; on EVA
 * walking costs 3x and work goes at 60%; each minute out in flight, a `slip`% chance of a slip (harm, a log).
 */
/**
 * Livestock (SPEC 8.2, 7.1): fed and watered every `everyHours`, `minutes` and `minutesPerTon` at the tie-downs;
 * bawling for it after `dueHours`; a watch-bill block feeds them only `fedFor` hours or more since the last. Each day without, a lot is a day thinner, and `payPercent` a thin day is lost
 * from its worth (at most `payMost`); after `dieAfter` thin days, `diePercent` of a lot dies each day. (tuning)
 */
export const BEASTS = { everyHours: 24, dueHours: 18, fedFor: 6, minutes: 15, minutesPerTon: 1, payPercent: 10, payMost: 60, dieAfter: 2, diePercent: 10 };

/** SPEC 8.6: a spare is fetched from the racks before a repair that fits one, `seconds` to take it down. */
export const SPARE = { seconds: 10 };

export const EVA = { suit: 30, lock: 20, walkPercent: 300, workPercent: 60, slip: 1, slipHarm: 10 };

/**
 * Fire (SPEC 8.8), stepped once a game second in action pace: intensity 0-100 per tile. It grows, spreads to a
 * neighbour through open doors, burns air, harms people and parts, and dies without air. An extinguisher
 * knocks down the tiles round the person using it. Fire starts `after` minutes past a drive or reactor
 * fault's shutdown. A burning tile takes `airTenthsPerTile` tenths of a percent of its room's air a second.
 */
export const FIRE = { start: 30, grow: 1, spreadAt: 50, spread: 3, airTenthsPerTile: 2, dieBelowAir: 15, douse: 40, harmOn: 5, harmBeside: 1, partPerSecond: 1, after: 2 };

/**
 * Air (SPEC 8.8), percent by room, stepped each game second: a breach lets out `breach`% a second, a vent
 * `vent`%; open doors share air at `share`% of the difference; the plant tops a room up `plantTenths` tenths of a percent a second;
 * a dead plant lets every room fall over `deadHours`. Under `thin`% people are harmed `harm` a second.
 */
export const AIR = { breach: 2, vent: 12, share: 10, plantTenths: 2, deadHours: 12, thin: 25, harm: 2 };

/** Harm (SPEC 8.8): 0-100; down at 100; it heals `heal` an hour, `cot` on the cot; half of it comes off work rates. */
export const HARM = { down: 100, heal: 2, cot: 6, wake: 80, hungerDays: 2, hunger: 1 };

/**
 * Wounds (SPEC 11.5, M4) from harm: grazed from `grazed` (−1 to physical skills), wounded from `wounded` (walks
 * at `walkPercent`% of the time a tile, works at half), grave at 100 (down, dying in `dyingHours` unless
 * treated). Treating is `treatMinutes` beside them, a Medicine check of difficulty `wounded`/`grave` (`self` on
 * one's own wound at the cot); treated, a wound heals at `treatedPercent`%, and a grave one is `stable` (down, not dying). A doctor ashore (a port of size
 * `doctorSize`+) treats for `doctor` marks. A death: bonded crew (`bondedAt`+) lose `bondedMood` mood, the rest
 * `allMood`. *(tuning)*
 */
export const WOUNDS = {
  grazed: 1, wounded: 30, walkPercent: 160, dyingHours: 6, treatMinutes: 10,
  difficulty: { wounded: 1, grave: 3, self: 2 }, treatedPercent: 200, stable: 95, doctor: 300, doctorSize: 2,
  bondedAt: 30, bondedMood: -25, allMood: -10,
};
/** The skills a wound costs a level of (SPEC 11.5: physical). */
export const PHYSICAL = ['fighting', 'gunnery', 'piloting', 'mechanics'] as const;

/**
 * Adrift (SPEC 8.7): a tow comes in `hours` plus half the hours to the nearer port, and costs `base` plus `perHour`
 * for every hour of that trip; a passing ship comes each hour adrift at `passing`%, and sells fuel at `fuelPercent`
 * of the base price, enough to reach a port and `fuelSpare` more.
 */
export const ADRIFT = { hours: 6, base: 800, perHour: 40, passing: 5, fuelPercent: 300, fuelSpare: 10, passingTowPercent: 60 };

/** Out of rations (SPEC 8.7): mood falls this much a day, and fatigue an hour more; stale air takes `stale` a day. */
export const HUNGER = { mood: 20, fatigue: 1, stale: 5 };

/** Spares' prices (SPEC 8.10, 6.6): a yard sells every grade; the dock office's chandler used and salvaged. */
export const SPARE_PRICE: Record<Grade, number> = { new: 450, used: 200, salvaged: 70 };
export const CHANDLER_PERCENT = 120;

/**
 * The yard (SPEC 8.10): a repair is `repair` a point of difficulty plus a used part's price, done in `repairHours`;
 * bringing a part up to its ceiling `perPoint` a point, an hour per `pointsPerHour`; an overhaul (ceiling and
 * condition to CEILING.overhaul, a new part) `overhaulPerPoint` a point of ceiling below that plus `overhaulBase`,
 * a day plus an hour a point.
 */
export const YARD = { repair: 120, repairHours: 3, perPoint: 25, pointsPerHour: 5, overhaulBase: 400, overhaulPerPoint: 60, overhaulDays: 1 };

/** The ship's quirks (SPEC 8.11): each changes a number or a fault's odds. `odds` and `wear` are percent. */
export interface Quirk {
  id: string;
  /** What in her past gives it: a mark of this kind on the component, or her age past `age` years. */
  from: 'damage' | 'refit' | 'salvage' | 'age';
  components: ComponentId[];
  odds?: number;
  wear?: number;
  /** The drive's speed and fuel, percent. */
  speed?: number;
  fuel?: number;
}
export const QUIRKS: Quirk[] = [
  { id: 'runsHot', from: 'salvage', components: ['drive'], speed: 105, fuel: 110, wear: 130 },
  { id: 'neverTrusted', from: 'damage', components: ['reactor', 'power'], odds: 160 },
  { id: 'patchedOver', from: 'damage', components: ['hull', 'lifeSupport', 'drive', 'helm', 'sensors', 'comms', 'cargoGear'], odds: 140 },
  { id: 'wellFitted', from: 'refit', components: ['drive', 'reactor', 'lifeSupport', 'helm', 'sensors', 'comms', 'hull', 'cargoGear'], odds: 80 },
  { id: 'oddPart', from: 'salvage', components: ['reactor', 'lifeSupport', 'helm', 'sensors', 'comms', 'hull', 'cargoGear'], odds: 120, wear: 80 },
  { id: 'oldBones', from: 'age', components: ['airframe', 'landingGear'], odds: 130 },
];
/** A hull older than this has old bones (SPEC 8.11). */
export const OLD_AGE = 40;

/**
 * Things left aboard (SPEC 8.11), found during maintenance at the fixture they were left at: kinds, how many
 * a ship holds, and a stash's marks.
 */
export const FINDS = { kinds: ['stash', 'pages', 'name', 'spare'] as const, count: [2, 4] as const, stash: [60, 400] as const };
