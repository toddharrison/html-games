// Trouble in transit (SPEC 10.7, 15.1, 11.6), M4b: other ships on the scope, the chase, who comes alongside, text
// fights, and gear. Every number is *(tuning)*: the spec's where it gives one, the rest M4b's starting values
// (SPEC 20, "made while building M4b"), changed only when the user asks (SPEC 17.7).

/**
 * SPEC 10.7: how far off each class is seen, km, by sensors in good order with nobody at the console (the
 * alarm's range); a watch on the sensors doubles it, and adds `perPiloting`% a level of the watcher's Piloting.
 * As the sensors weaken the range falls with their performance (SPEC 8.3); dead, a ship is seen only when she
 * is `visual` km off. Made out (not "unknown") at `knownPercent` of the range she was seen at.
 */
export const SEEN = {
  at: { cutter: 160, whippet: 110, dray: 140, bullock: 200, sumpter: 180, hackney: 150, tun: 190, mule: 120, mastiff: 190, palfrey: 130 },
  perPiloting: 10,
  visual: 15,
  knownPercent: 50,
} as const;

/**
 * SPEC 10.7: speeds, km an hour. Ours: a Dray at cruise with the helm manned makes 100 (`ours` is the progress
 * rate that is); an overburn adds `overburn`%. Theirs by class. A contact comes on `eye` km off (they have seen
 * her), and is seen late (an incident, not planning time) if she is under `lateHours` from it when seen.
 */
export const SPEED = {
  ours: 11000,
  overburn: 25,
  of: { cutter: 160, whippet: 150, dray: 110, bullock: 80, sumpter: 95, hackney: 130, tun: 78, mule: 110, mastiff: 120, palfrey: 150 },
  eye: 250,
  lateHours: 1,
} as const;

/**
 * SPEC 8.9.1, 10.7 (item 11, tuning): the officers a patrol puts aboard and their Fighting, by the hull she is:
 * a cutter on any beat, a Mastiff where her government's war is fought. A band's raiders come in the fastest
 * hull it has taken that is faster than `raiderOver` km an hour (a Dray's); else in a boat of its own.
 */
export const PATROL = { cutter: { crew: 4, quality: 2 }, mastiff: { crew: 6, quality: 3 }, raiderOver: 110 } as const;

/**
 * SPEC 10.7: contacts come by the day, rolled each hour under way (never on the first trip). Per government
 * with a port in the system: `patrol` + `patrolPerStrict` a point of strictness, percent a day. Per living band
 * whose haven is in the system: `pirates`, a lane off `piratesNear`; on a lane crossing (the beacons, where
 * pirates wait) `onLane`% of that. A defaulted creditor based in the system: `collectors`. Hunted (8+) by an
 * authority over the system: `hunters`. Background traffic: `traders`.
 */
export const COMES = { patrol: 1, patrolPerStrict: 1, pirates: 2, piratesNear: 1, onLane: 150, collectors: 15, hunters: 20, traders: 30 } as const;

/**
 * SPEC 10.7: how long each kind keeps after her, hours, before they give up; the chase's range, km (inside it,
 * the last minutes in action pace); a hail to heave to gives `hailMinutes` before running is running. Pirates
 * pass an empty hull by. They stop for cargo put out of the hatch worth `dumpPercent`% of what they wanted.
 */
export const CHASE = {
  patience: { patrol: 4, pirate: 6, collector: 8, hunter: 12, trader: 3 },
  km: 5,
  hailMinutes: 2,
  dumpPercent: 50,
  /** A pilot at the helm in the chase (SPEC 10.7): a Piloting check of `difficulty` each minute; each one made gains `gainM` metres. */
  difficulty: 2,
  gainM: 400,
  /** An overburn (SPEC 10.7, 9.3): the drive wears `wearPerHour` points an hour while it lasts, and each minute has `faultPercent`% of a fault. */
  wearPerHour: 6,
  faultPercent: 3,
  /** Dumping cargo (SPEC 13.4): minutes a ton at the hatch, by the cargo gear. */
  dumpMinutes: 2,
} as const;

/**
 * Who comes aboard (SPEC 10.7, 15.1): their number and Fighting by kind (pirates more as their band is richer),
 * their nerve (0-100), and what they ask. Pirates want `pirateCash`% of her cash (at least `pirateLeast`) or her
 * cargo; hunters can be paid `hunterTimes` the fine to look the other way. A bluff (Talking against
 * `bluffAgainst`): pass, they go. Cargo handed over goes at its base price.
 */
export const BOARD = {
  crew: { patrol: 4, pirate: 3, collector: 2, hunter: 3, trader: 0 },
  quality: { patrol: 2, pirate: 2, collector: 2, hunter: 3, trader: 0 },
  pirateCash: 25,
  pirateLeast: 300,
  pirateWealthPerHand: 120,
  pirateMostHands: 3,
  hunterTimes: 2,
  bluffAgainst: { pirate: 2, collector: 1, hunter: 3, arrest: 4 },
};

/**
 * SPEC 15.1: a round of a text fight. Each side's strength is its best fighter's Fighting, plus one for each
 * fighter more than the other side has (at most `numbersMost`), plus `doorway` for the side defending a door (her
 * own ship, while they haven't gained ground). The chance to hurt them is a check (SPEC 11.2) with the difference
 * as the modifier, plus a weapon's bonus; the chance of being hurt is the same the other way, less nothing (a
 * vest lightens the wound instead). Each choice moves the odds: `press` (hit, hurt), `fallBack`; `talk` and `run`
 * are checks of their own (Talking, Piloting aboard, against `talk` and `run`).
 */
export const FIGHT = {
  numbersMost: 2,
  doorway: 1,
  press: { hit: 15, hurt: 15 },
  fallBack: { hit: -20, hurt: -25 },
  talk: { pirate: 2, collector: 1, hunter: 3, law: 3, thugs: 2 },
  run: 3,
  /** A free round's extra odds against her after a failed talk or run. */
  free: 10,
  /** A wound: harm `harm` (low-high), a vest takes `vest` off it (a step lighter, SPEC 11.6). Theirs are down at `downAt`, dead at 100. */
  harm: [30, 100] as const,
  vest: 30,
  downAt: 60,
  /** Their nerve: to start, by kind; lost a hit `perHit`, a fighter down `perDown`. They break at 0, or half down. */
  nerve: { pirate: 60, collector: 45, hunter: 70, law: 75, thugs: 40 },
  perHit: 5,
  perDown: 25,
  /** Ours: once one of ours is hurt, each hand still in it may break at `breakPercent`% − loyalty ÷ `loyaltyPer`, times the background's `nerve` (content/start.ts EDGES: the soldier's edge, SPEC 11.4). */
  breakPercent: 35,
  loyaltyPer: 4,
} as const;

/**
 * SPEC 11.6: gear, worn or carried by one person. Each kind is a bonus of +10% (quality 1) or +20% (2) to its
 * skill's checks (a vest instead takes a wound one step lighter); `arms` are under the law's carry rule (SPEC
 * 13.2): none at all where it says none, no long gun where arms must be concealed. Sold at an outfitter's in a
 * port of `size`+ (the better quality from `goodSize`), at `price` (quality 1, 2).
 */
export const GEAR = {
  sidearm: { skill: 'fighting', arms: true, long: false, price: [300, 700] },
  longGun: { skill: 'fighting', arms: true, long: true, price: [500, 1100] },
  blade: { skill: 'fighting', arms: false, long: false, price: [80, 200] },
  vest: { skill: '', arms: false, long: false, price: [400, 900] },
  toolRoll: { skill: 'mechanics', arms: false, long: false, price: [250, 600] },
  medKit: { skill: 'medicine', arms: false, long: false, price: [200, 500] },
  clothes: { skill: 'talking', arms: false, long: false, price: [300, 800] },
} as const;
export type GearKind = keyof typeof GEAR;
export const GEAR_KINDS = Object.keys(GEAR) as GearKind[];
/** `buyBack` (the user, 2026-12-05; tuning): what an outfitter pays for gear it would sell, percent of its price. */
export const OUTFITTER = { size: 2, goodSize: 4, bonus: [0, 10, 20], buyBack: 50 } as const;
