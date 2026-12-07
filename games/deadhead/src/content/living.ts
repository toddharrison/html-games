// A living sector (SPEC 7.1, 7.2, 14.2, 14.3, 5.5, M5a): contacts and trust, their jobs, bad ideas, salvage,
// rumours, stories, and the month's politics. Every number here is *(tuning)*, the builder's provisional values
// (SPEC 20, "made while building M5"): build as written, report the bot's numbers, change only when asked.

import type { PastId } from './crew.ts';
import type { Good } from './goods.ts';

/** Who a contact is to the captain (SPEC 7.2): read off their trade in the chronicle. */
export type ContactKind = 'broker' | 'lender' | 'fence' | 'fixer' | 'quartermaster' | 'clerk' | 'preacher' | 'doctor' | 'shipwright' | 'captain' | 'prospector';

/** What a contact can do for her, each opened by trust (SPEC 7.2). */
export type Offer = 'talk' | 'haul' | 'courier' | 'refugees' | 'war' | 'smuggle' | 'wreck' | 'report' | 'forge' | 'credit' | 'intro' | 'idea' | 'word';

/** SPEC 7.2: the kinds, the trades of the sector's people who are one, and what each offers. In this order. */
export const CONTACT_KINDS: Record<ContactKind, { trades: readonly string[]; offers: readonly Offer[] }> = {
  broker: { trades: ['merchant', 'broker'], offers: ['talk', 'haul', 'report', 'credit', 'intro'] },
  lender: { trades: ['banker'], offers: ['talk', 'credit', 'report', 'intro'] },
  fence: { trades: ['pirate', 'fence'], offers: ['talk', 'smuggle', 'forge', 'idea'] },
  fixer: { trades: ['politician'], offers: ['talk', 'courier', 'forge', 'idea', 'word', 'intro'] },
  quartermaster: { trades: ['officer', 'quartermaster'], offers: ['talk', 'war', 'intro'] },
  clerk: { trades: ['clerk'], offers: ['talk', 'courier', 'report', 'word'] },
  preacher: { trades: ['preacher'], offers: ['talk', 'refugees', 'intro'] },
  doctor: { trades: ['doctor'], offers: ['talk', 'refugees', 'intro'] },
  shipwright: { trades: ['engineer', 'shipwright'], offers: ['talk', 'wreck', 'intro'] },
  captain: { trades: ['captain'], offers: ['talk', 'wreck', 'haul', 'intro'] },
  prospector: { trades: ['prospector', 'settler'], offers: ['talk', 'wreck'] },
};
export const CONTACT_ORDER = Object.keys(CONTACT_KINDS) as ContactKind[];

/** SPEC 7.2: the trust each offer needs. */
export const OFFER_TRUST: Record<Offer, number> = {
  talk: 0, refugees: 10, haul: 15, courier: 15, war: 20, wreck: 20, smuggle: 25, report: 30, forge: 40, credit: 50, intro: 50, idea: 60, word: 70,
};

/** SPEC 7.2: trust, 0-100, and what moves it. */
export const TRUST = {
  /** Where it starts: the background's first contact, an introduction (plus a tenth of the introducer's), met at the bar. */
  start: { background: 40, introduced: 25, bar: 10 },
  /** A job of theirs done on time, late, failed; a bad idea seen through or not. */
  done: 8,
  late: 3,
  failed: -20,
  ideaDone: 15,
  ideaFailed: -30,
  /** Their people feel it: a friend or kin of theirs, a rival of theirs (the chronicle's links). */
  friend: 2,
  rival: -3,
  /** Their loan: a payment missed, paid off. */
  loanMissed: -15,
  loanPaid: 10,
  /** Burned (SPEC 7.2): fallen under this, they stop dealing; this share inform on her (a tip-off to the law where they are). */
  burnedBelow: 5,
  informPercent: 50,
  /**
   * A drink stood for someone at the bar (the user, 2026-12-05; tuning): its price a head; once a day each. It may
   * or may not work: the chance it warms them, percent, is `base`, `perTalking` a point of her Talking, and their
   * nature's (the pious don't drink, the proud and the stubborn aren't bought); working, `warm` trust, and never
   * past `cap`; one who won't be bought can take it `amiss`.
   */
  drink: {
    cost: 8, base: 45, perTalking: 5, least: 5, most: 90, warm: 3, cap: 40, amiss: -1,
    nature: { generous: 15, greedy: 10, reckless: 10, vain: 10, peaceable: 5, cautious: -10, shrewd: -10, stubborn: -15, proud: -15, pious: -100 } as Record<string, number>,
    /** Those who take a drink they didn't want as an insult. */
    touchy: ['pious', 'proud'] as string[],
  },
  /**
   * An hour passed with someone, as with a shipmate (the user, 2026-12-05; tuning): once a day each; `warm` trust,
   * never past `cap` (talk makes her fair company; work makes her trusted); they tell one thing more of themselves
   * (their nature, a piece of their life) for every `per` points of trust, the first for nothing.
   */
  chat: { warm: 1, cap: 30, per: 12 },
  /** Met at a table where someone already warm to her sits (`vouchAt` trust): this much warmer to start. */
  vouched: 8,
  vouchAt: 40,
  /** Sitting with them takes this long ashore; their jobs are turned over this often. */
  sitHours: 1,
  offerEveryDays: 10,
  /** An introduction, once in this many days a contact. */
  introEveryDays: 60,
  /** A market report: the fee, and the systems it covers (theirs and this many lanes out). */
  reportFee: 60,
  reportLanes: 1,
  /** A quiet word (SPEC 7.2): clears one open charge of at most this severity under their port, for a fee a point; once in this many days; it costs them trust. */
  wordMost: 3,
  wordFee: 150,
  wordEveryDays: 90,
  wordTrust: -5,
  /** A wreck told, once in this many days. */
  wreckEveryDays: 60,
} as const;

/** SPEC 7.1: what a contact's jobs pay over the board's, percent; tons from their own stores. */
export const CONTACT_JOBS = {
  haulBonus: 25,
  courierBonus: 40,
  warBonus: 50,
  /** A smuggled load pays this many times a haul's freight; its penalty is its goods at base price, twice. */
  smuggleTimes: 3,
  smuggleTons: [4, 10] as const,
  warTons: [8, 15] as const,
  warGoods: ['arms', 'medicine', 'fuel', 'rations'] as readonly Good[],
  /** Refugees pay this share of a fare, percent. */
  refugeePercent: 60,
  /** A contact's jobs stay on their table this many days. */
  lasts: 7,
} as const;

/**
 * SPEC 7.1: bad ideas, each from its cause in the chronicle, in steps; an event at each step's port. Pay is
 * `fee` plus `perDay` a day at cruise of the whole of it; the penalty a share of the pay.
 */
export const BAD_IDEAS = {
  /** An exile carried home, quietly: a person as cargo (the `noPeopleCargo` line). */
  lift: { from: ['fence', 'fixer'] as const, fee: 1500, perDay: 200, penaltyPercent: 50, steps: ['idea.lift.board', 'idea.lift.ashore'] },
  /** Food or medicine into a blockaded system, past the blockade. */
  blockade: { from: ['fence', 'fixer', 'quartermaster'] as const, fee: 1200, perDay: 250, penaltyPercent: 100, steps: ['idea.blockade.run'], tons: [8, 14] as const },
  /** A rival's books, fetched from their counting house. */
  grudge: { from: ['fixer', 'fence', 'broker'] as const, fee: 1000, perDay: 150, penaltyPercent: 30, steps: ['idea.grudge.ledger', 'idea.grudge.hand'] },
} as const;
export type BadIdea = keyof typeof BAD_IDEAS;
export const IDEA_ORDER = Object.keys(BAD_IDEAS) as BadIdea[];

/** SPEC 7.1 phase 1: salvage, an outing and an event. */
export const SALVAGE = {
  /** Hours at the wreck, besides the way there and back; the way to a wreck in open space or on a lane. */
  workHours: 6,
  openHours: 10,
  /** What a wreck yields new, by class: salvaged spares and tons of goods. */
  yields: { dray: [2, 8], whippet: [2, 3], bullock: [3, 14], sumpter: [3, 10], hackney: [2, 4], tun: [3, 12], mule: [2, 2], cutter: [3, 4], mastiff: [4, 6], palfrey: [2, 2], colony: [1, 6] } as Record<string, readonly [number, number]>,
  /** What years take: a hundredth a year, down to `least` percent; each time the history picked her over, half. */
  perYear: 1,
  least: 15,
  /** A warship's goods are arms; a colony ship's, machinery; the rest carried what their port made. */
  checks: { strip: 2, hold: 2 },
  /** A hurt from a bad try, harm. */
  hurt: 25,
  /** Seen stripping a living government's wreck where it holds a port: the chance, percent, by strictness. */
  seenBase: 10,
  seenPerStrict: 12,
} as const;

/** SPEC 14.2: rumours. */
export const RUMOUR = {
  /** A new one going round a day, chance in 100; at most this many going round; forgotten after this many days. */
  perDay: 70,
  most: 60,
  forgetDays: 120,
  /** The talk going round when the run starts: this many days of it. */
  startDays: 40,
  /** It reaches a port this many days a lane from where it started. */
  daysPerLane: 4,
  /** How it is told, percent: [as it is, exaggerated] (the rest wrong), by who tells it. A contact's as-it-is adds half their trust. */
  told: { bar: [45, 30], contact: [50, 15], crew: [60, 20], post: [60, 25], story: [0, 100] } as Record<string, readonly [number, number]>,
  /** An exaggerated price is this much more, percent. */
  exaggerate: [150, 200] as const,
  /** A drink at the bar: what it costs, how long it takes, a story's chance in 100. */
  drink: 10,
  drinkHours: 1,
  storyChance: 35,
  /** A price claim is right within this many percent. */
  within: 20,
  /** A former hand's postcard: chance in 100 a month each, if they bear no grudge. */
  postcard: 8,
  /** The notebook keeps this many. */
  kept: 40,
  /** Crew with the right past tell one in a talk. */
  pastSubjects: {
    veteran: 'patrol', deserter: 'patrol', exLaw: 'patrol', wanted: 'patrol', wreck: 'wreck', exCaptain: 'price', owes: 'work', informer: 'pirates',
  } as Partial<Record<PastId, Subject>>,
  /** A subject's weight when something is going round. */
  weights: { price: 4, patrol: 2, pirates: 2, wreck: 2, work: 2, politics: 2 } as Record<Subject, number>,
} as const;
export type Subject = 'price' | 'patrol' | 'pirates' | 'wreck' | 'work' | 'politics';
export const SUBJECTS: readonly Subject[] = ['price', 'patrol', 'pirates', 'wreck', 'work', 'politics'];

/** A hand with nothing to tell of their past tells a tale at a talk this often, in 100 (SPEC 14.3). */
export const TALK_STORY = 30;

/** SPEC 14.3: stories, the chronicle's famous entries told and grown in the telling. */
export const STORY = {
  /** Kinds of entry told, by the story they make. */
  kinds: {
    battle: 'battle', 'battle.system': 'battle', 'lost.accident': 'lost', 'lost.battle': 'lost', ranBlockade: 'blockade', taken: 'taken', deserted: 'deserted',
    'landing.company': 'landing', 'landing.congregation': 'landing', 'landing.compact': 'landing', 'landing.house': 'landing',
    // M5b (SPEC 16.3): an earlier run's captain, written into the chronicle when the sector rolls on.
    'captain.free': 'captain', 'captain.repossessed': 'captain', 'captain.sentenced': 'captain', 'captain.dead': 'captain',
    'captain.sold': 'captain', 'captain.sold.yard': 'captain',
  } as Record<string, string>,
  /** The number a tale turns on (ships in a fight, hands lost, settlers, runs), by the steps of telling (0-3). */
  numbers: { battle: [4, 9, 20, 60], lost: [8, 20, 45, 120], blockade: [1, 3, 7, 12], taken: [200, 600, 2000, 10000], deserted: [1, 2, 5, 9], landing: [1, 2, 3, 6], captain: [10, 30, 90, 400] } as Record<string, readonly number[]>,
  /** A tale of a captain from another sector (SPEC 16.3, a fresh start): told from far away, grown all the way, a share of the time. */
  talePercent: 25,
  /** One step of telling for this many years since, and one for each lane away; at most 3. */
  yearsPerStep: 40,
  /** A tale of a lost ship names her true system up to this step; past it, a neighbour's. */
  trueUpTo: 2,
  kept: 30,
} as const;

/**
 * SPEC 6.9.9: the history's yearly rules in play, a set in its own month (the others: the month's own step,
 * SPEC 5.5). And a rush: where a strike is made, a boom starts, or a place is founded, people come for `days`
 * and use `use`% more of `goods`.
 */
export const YEARLY: Readonly<Record<number, 'economy' | 'places' | 'polities' | 'orgs' | 'ships' | 'chance'>> = { 2: 'economy', 4: 'places', 6: 'polities', 8: 'orgs', 10: 'ships', 12: 'chance' };
export const RUSH = {
  days: 120,
  goods: ['rations', 'liquor', 'machinery', 'textiles', 'medicine', 'fuel'] as readonly Good[],
  use: 100,
  /** A new place's market opens with this share of its targets in stock, percent. */
  opens: 40,
} as const;

/** SPEC 5.5, 5.9: the month's politics, and a war economy at a front. */
export const LIVING_POLITICS = {
  /** The history's yearly odds, a twelfth a month (SPEC 5.2.6: one set of rules for a step of any length). */
  perYear: 12,
  /** A front (a war's goal's system, a blockade's, or a battle's in the last `frontDays`): people there use more of these, percent. */
  frontGoods: ['arms', 'medicine', 'fuel', 'rations'] as readonly Good[],
  frontUse: 60,
  frontDays: 90,
} as const;
