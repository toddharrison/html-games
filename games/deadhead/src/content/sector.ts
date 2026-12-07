// The sector's numbers (SPEC 5). Those the spec marks *(tuning)* are as written there; the rest are M1a's
// starting values, listed in docs/FEATURES.md, and change only when the user asks (SPEC 17.7).

export const GEOGRAPHY = {
  /** SPEC 5.1, by the setup's size (SPEC 4.5). */
  systems: { small: [4, 5], standard: [5, 8], large: [8, 10] } as Record<string, readonly [number, number]>,
  map: { w: 1000, h: 700, margin: 80, apart: 190 },
  /** SPEC 5.1 (tuning): lanes per system, and a crossing's days at cruise. */
  lanes: [1, 3] as const,
  laneDays: [8, 20] as const,
  /** A lane longer than this many times a system's shortest lane isn't added as an extra. */
  extraLaneStretch: 16,
  /** Chance in 10 that a system with room for another lane gets one. */
  extraLaneChance: 5,
  bodies: [3, 7] as const,
  /** Bodies sit on orbits out to this radius; beacons sit just beyond. */
  orbit: [180, 950] as const,
  beacon: 1100,
  /** SPEC 5.1 (tuning): 0.5-6 days between places in a system, as hours, from the distance across. */
  hours: [12, 144] as const,
  hoursAcross: 2200,
  /** Body kinds and world qualities, weights out of 100. */
  kind: { world: 55, moon: 25, belt: 20 },
  quality: { fair: 22, marginal: 33, hostile: 45 },
  /** Reserves: arable is farms the ground holds; ore, ice, and gas are years of a size-1 works. */
  arable: { fair: [4, 8], marginal: [1, 3], hostile: [0, 0] } as Record<string, readonly [number, number]>,
  ore: { world: [0, 220], moon: [40, 260], belt: [120, 420], disc: [100, 360], cluster: [120, 380], comets: [0, 40] } as Record<string, readonly [number, number]>,
  ice: { world: [0, 60], moon: [60, 300], belt: [40, 200], disc: [80, 300], cluster: [20, 120], comets: [200, 500] } as Record<string, readonly [number, number]>,
  /** Chance in 100 that a body has air enough to fly in (SPEC 5.4: ships land). Gas giants always do. (M1a) */
  atmosphere: { fair: 100, marginal: 85, hostile: 40, moon: 8, belt: 0, disc: 0, cluster: 0, comets: 0 } as Record<string, number>,
  /** Hostile worlds are gas giants more often than not; gas is fuel's source. */
  gasChance: 60,
  gas: [200, 600] as const,
};

/** History (SPEC 5.2). */
export const HISTORY = {
  /** The landing. */
  settlers: [1800, 2600] as const,
  /** People a body holds, by kind (stations by role below). */
  capacity: { fair: 70000, marginal: 16000, hostile: 4000, moon: 5000, belt: 3000, disc: 3000, cluster: 3000, comets: 2000 } as Record<string, number>,
  stationCapacity: { hub: 12000, depot: 2500, customs: 1500, yard: 6000, platform: 3000, haven: 1500, town: 3000 } as Record<string, number>,
  /** A new place has room for this many, and builds room for more each year, up to what its ground holds. */
  roomStart: 1500,
  roomPerYear: 120,
  /** Growth a year, per thousand, fed and with room; hunger's loss a year per thousand. */
  growth: 32,
  hungerLoss: 90,
  /** A place is crowded past this share of its room, percent; colonies come from crowding. */
  crowded: 70,
  /** Chance in 100 a year that a crowded place sends out a colony, by how settled the sector is. */
  colonyChance: { sparse: 9, standard: 14, crowded: 20 } as Record<string, number>,
  /** Years between one place's colonies. */
  colonyGap: 6,
  /** Settlers a colony takes from its parent, percent. */
  colonyShare: 12,
  /** Chance in 100 a year of a survey per charted system with bodies unsurveyed. */
  survey: 25,
  /** Chance in 100 a year of charting each uncharted lane out of a settled system. */
  chart: 14,
  /** Chance in 100 a year that a find is worked by a new mine, works, or platform. */
  workFind: 5,
  /** Wealth a year per industry size, and the share that decays. */
  industryIncome: 40,
  tradeIncomePerLane: 25,
  wealthKeep: 85,
  /** Size of a place by people (SPEC 5.4: 1-5). (M1a) */
  sizes: [0, 900, 4000, 14000, 45000],
  /** Mood falls with distance from the owner's capital, a point a year per lane past the first. */
  neglect: 1,
  /** Mood drifts back toward this. */
  moodRest: 10,
};

export const PEOPLE = {
  /** Death a year, per thousand, from this age, rising by `deathRise` per year past it. */
  deathFrom: 52,
  deathRise: 7,
  oldest: 96,
  /** Couples have children until the younger is this old; one in `childEvery` years. */
  childUntil: 42,
  childEvery: 5,
  maxChildren: 3,
  /** Chance in 100 a year an unmarried adult of a family of note marries. */
  marry: 18,
  /** Age a new person of note is when they first appear. */
  newAge: [24, 46] as const,
  heirAge: 18,
  /** Elected offices' terms, years. */
  term: 8,
};

export const POLITICS = {
  /** Upkeep a year per point of navy. */
  navyUpkeep: 6,
  /** Chance in 100 a year a polity with money builds navy, and how much. */
  build: 40,
  buildCost: 80,
  /** Debt past this many years' income raises taxes. */
  taxHigh: 22,
  taxLow: 6,
  /** Chance in 100 a year a polity acts on a law. */
  legislate: 18,
  /**
   * The card tables (SPEC 5.3, 7.7): a law on gaming stands this many years before it can change again; a
   * congregation this strong whose liquor ban has stood `afterLiquor` years has the tables shut too; a rising
   * crushed within `afterRising` years shuts them. No roll: each change follows its cause.
   */
  gaming: { years: 8, congregation: 30, afterLiquor: 4, afterRising: 3 },
  /** Mood below this, with people enough, may rise. */
  riseMood: -50,
  risePop: 3000,
  riseChance: 10,
  /** Relation's yearly drift between neighbours, and between the rest. */
  borderFriction: 3,
  /** Relations below this may bring incidents, and below the next, war. */
  incidentBelow: -10,
  incidentChance: 8,
  warBelow: -45,
  warChance: { peaceful: 3, mixed: 8, warTorn: 16 } as Record<string, number>,
  /** Battles a year in a war. */
  battles: [1, 2] as const,
  /** Years before a war may end; chance in 100 a year after that. */
  warMin: 2,
  peaceChance: 30,
  /** How many years of history the setup's state at the start may add at most (SPEC 4.5). */
  extraYears: 40,
};

export const ORGS = {
  /** Wealth a place needs before a lender opens there. */
  lenderWealth: 2200,
  lenderPop: 6000,
  maxLenders: 4,
  /** Chance in 100 a year of a company forming at a place with a fresh find or works. */
  company: 3,
  congregation: 3,
  union: 20,
  band: 18,
  /** Most of each kind alive at once. */
  most: { company: 6, congregation: 3, union: 3, band: 3, lender: 4 } as Record<string, number>,
  /** Chance in 100 a year a band raids. */
  raid: 55,
  /** A merchant ship's owner makes this much a good year; loans are repaid out of it. */
  shipIncome: 30,
  /** A year's payment on a ship's loan at most, and how far in the red an owner goes before the lender takes her. */
  loanPayment: 40,
  /** Interest a year on a ship's loan, percent, and years of missed interest before repossession. */
  loanInterest: 8,
  missesToLose: 3,
  shipPrice: { dray: 260, whippet: 200, bullock: 420, sumpter: 340, hackney: 320, tun: 360, mule: 240, colony: 600, cutter: 300, mastiff: 460, palfrey: 280 } as Record<string, number>,
  /**
   * A lender's lot (SPEC 8.11, tuning): the hulls it keeps at its base for the masters it expects. It sells only
   * what it holds beyond these, buys a hull that comes up for sale within `lotReach` lanes when it is short and
   * has `lotPurse` over her price, and lets one older than `lotOldest` years go whatever it holds.
   */
  lenderLot: 3,
  lotReach: 2,
  lotPurse: 100,
  lotOldest: 50,
};

export const SHIPS = {
  /** Merchant ships of note a place of this many people keeps. */
  perPeople: 15000,
  maxMerchants: 22,
  /** Chance in 1000 a year of an accident, plus this per year of age past twenty, minus for a recent refit. */
  accident: 30,
  accidentAge: 2,
  /** Chance in 100 that an accident loses her. */
  lostInAccident: 12,
  /** Years before a hull is old enough to be scrapped, and chance in 100 a year after. */
  scrapAge: 70,
  scrap: 12,
  /** Years between refits an owner with money gets. */
  refitEvery: 15,
  /**
   * What a yard is asked for (SPEC 8.9.1, 5.2.2): each class's weight where the port's trade has a cause for it.
   * A Dray and a Whippet always; a Bullock more, and a Sumpter at all, where a lane of `longLane` days or more
   * leaves the system; a Tun where fuel or ice is made in the system or a depot is kept; a Hackney where people are leaving a
   * crowded place or coming to a capital; a Mule at a yard with none, where a hull was lost by accident within a
   * lane of it in the last `muleYears`. One Tun, one Hackney to a port; one Mule to a yard.
   */
  asks: { dray: 40, whippet: 24, bullock: 10, bullockLong: 16, sumpter: 26, tun: 18, hackney: 16, mule: 40 },
  longLane: 15,
  muleYears: 12,
  /**
   * What a government builds for itself, and when it lets one go (SPEC 8.9.1, 5.2.2; all tuning). A cutter for
   * each `cutterNavy` of its navy and one over, in a war, with none, or with smuggling in its space in the last
   * `smugglingYears` (one year in `cutterOneIn`). A Mastiff for each `mastiffNavy`, at most `mastiffs`, in a war
   * or with a neighbour it stands at `threat` or worse with (one year in `mastiffOneIn`). One Palfrey at the
   * capital, once the government is `palfreyAfter` years old (one year in `palfreyOneIn`). Struck off as surplus:
   * within `peaceYears` of a war's end, what it holds beyond one cutter (one year in `peaceOneIn`); in debt, the
   * same and its Palfrey (`debtOneIn`); and any hull of `surplusAge` years (`yearsOneIn`). Never in a war.
   */
  navy: {
    cutterNavy: 40, smugglingYears: 6, cutterOneIn: 3,
    mastiffNavy: 30, mastiffs: 2, threat: -25, mastiffOneIn: 4,
    palfreyAfter: 8, palfreyOneIn: 5,
    peaceYears: 2, peaceOneIn: 2, debtOneIn: 5, surplusAge: 30, yearsOneIn: 10,
  },
};

/** Points of condition a year of age takes off each part of a ship (tenths), for her starting state (SPEC 8.11). */
export const PART_AGEING: Record<string, number> = {
  drive: 6,
  hull: 5,
  cargoGear: 5,
  reactor: 4,
  lifeSupport: 4,
  helm: 3,
  sensors: 3,
  comms: 3,
  // M1s: the components the ship design pass added (SPEC 8.3).
  power: 4,
  cooling: 4,
  fuel: 5,
  thrusters: 5,
  liftEngines: 5,
  airframe: 4,
  heatShield: 6,
  landingGear: 5,
  dockingCollar: 4,
};
/** Each owner who had her without a refit took this much off every part. */
export const OWNER_WEAR = 2;

/** SPEC 7.3 (tuning): the Free and Clear principal, which is the price on the bill of sale of a hull of the usual years. */
export const SHIP_PRICE = 100000;

/**
 * SPEC 8.11 (the user, 2026-12-05): the hull a lender offers. One of `youngest` to `oldest` years where it has
 * one, at the price on its books. Any other is priced by her survey: `pointPercent` percent of her book price for
 * each point her parts' mean condition stands above or below `usual` (what a hull of the usual years surveys
 * at), to the nearest `round`, never under `least` or over `most` percent of the book. *(tuning)*
 */
export const START_HULL = { youngest: 20, oldest: 45, usual: 72, pointPercent: 1, round: 500, least: 60, most: 130 };

/**
 * SPEC 8.10, 8.11 (Q77): a used hull's book price, the price on a lender's books: `part` of `of` her class's price
 * new, to the nearest `round`. A Dray's is 100,000, a Whippet's 58,500, a Bullock's 175,000. *(tuning)*
 */
export const USED_BOOK = { part: 5, of: 6, round: 500 };

/** Polity kinds (SPEC 5.3): what each starts with. Strictness and corruption are 0-5 before history. */
export const POLITY_KINDS: Record<string, {
  strictness: number;
  corruption: number;
  tax: number;
  succession: 'heir' | 'election' | 'board' | 'officer' | 'elders' | 'appointed';
  /** Goods not legal from its founding; every other good is legal. */
  goods: Record<string, 'licensed' | 'banned'>;
  arms: 'open' | 'concealed' | 'none';
  guns: 'free' | 'permit' | 'forbidden';
  /** SPEC 5.3, 7.7: the card tables at its founding. The history shuts and opens them after (`POLITICS.gaming`). */
  gaming: 'legal' | 'banned';
}> = {
  federation: { strictness: 2, corruption: 2, tax: 12, succession: 'election', goods: { narcotics: 'banned', arms: 'licensed' }, arms: 'concealed', guns: 'permit', gaming: 'legal' },
  league: { strictness: 1, corruption: 2, tax: 8, succession: 'election', goods: { narcotics: 'licensed' }, arms: 'open', guns: 'free', gaming: 'legal' },
  charter: { strictness: 3, corruption: 2, tax: 15, succession: 'board', goods: { narcotics: 'banned', arms: 'licensed' }, arms: 'none', guns: 'permit', gaming: 'legal' },
  junta: { strictness: 4, corruption: 3, tax: 16, succession: 'officer', goods: { arms: 'banned', narcotics: 'banned', liquor: 'licensed' }, arms: 'none', guns: 'forbidden', gaming: 'banned' },
  congregation: { strictness: 4, corruption: 1, tax: 10, succession: 'elders', goods: { liquor: 'banned', narcotics: 'banned', luxuries: 'licensed' }, arms: 'concealed', guns: 'permit', gaming: 'banned' },
  house: { strictness: 3, corruption: 3, tax: 14, succession: 'heir', goods: { luxuries: 'licensed', arms: 'licensed', narcotics: 'banned' }, arms: 'concealed', guns: 'permit', gaming: 'legal' },
  commune: { strictness: 2, corruption: 1, tax: 18, succession: 'election', goods: { luxuries: 'licensed', arms: 'licensed' }, arms: 'open', guns: 'permit', gaming: 'legal' },
  protectorate: { strictness: 3, corruption: 3, tax: 12, succession: 'appointed', goods: { arms: 'banned', narcotics: 'banned', medicine: 'licensed' }, arms: 'none', guns: 'forbidden', gaming: 'legal' },
};

/** What a landing's expedition was, and the polity it makes (SPEC 5.2.3: one founding landing). */
export const EXPEDITIONS = [
  { kind: 'company', polity: 'charter' },
  { kind: 'congregation', polity: 'congregation' },
  { kind: 'compact', polity: 'federation' },
  { kind: 'house', polity: 'house' },
  { kind: 'compact', polity: 'commune' },
] as const;

export const TRAITS = [
  'ambitious', 'cautious', 'cruel', 'generous', 'greedy', 'honest', 'pious', 'proud', 'reckless',
  'shrewd', 'stubborn', 'warlike', 'peaceable', 'loyal', 'vain', 'brave',
] as const;

/** Traits that can't go together. */
export const OPPOSED: [string, string][] = [
  ['cautious', 'reckless'], ['cruel', 'generous'], ['greedy', 'generous'], ['warlike', 'peaceable'], ['honest', 'greedy'], ['brave', 'cautious'],
];

/** SPEC 5.5 (tuning): the monthly step in play. 0-2 notable events a month; the rest M1b's starting values. */
export const MONTHLY = {
  events: [0, 2] as const,
  /** Relations drift a point either way a month, and harder between hostile neighbours. */
  hostileDrift: 1,
  /** Chance in 10,000 a month, per year past PEOPLE.deathFrom, that a person of note dies of age (about the history's yearly rate). */
  deathPerYearPast: 6,
  /** A strike stops a works for this many days. */
  strikeDays: [10, 30] as const,
  /** Goods a tariff may be put on: not arms or narcotics, which are a matter of law, not duty. */
  tariffGoods: ['liquor', 'luxuries', 'livestock', 'electronics', 'textiles', 'machinery'] as const,
  /** A crackdown never bans what a place can't do without, licensed or not (a duty on fuel is one thing; no fuel is another). */
  necessities: ['fuel', 'medicine', 'machinery', 'rations', 'grain', 'ice', 'ship parts', 'metals', 'chemicals', 'ore'] as readonly string[],
  /** The card tables' law (SPEC 5.3, 7.7) stands this many years before a month's politics may turn it over. */
  gamingYears: 2,
};
