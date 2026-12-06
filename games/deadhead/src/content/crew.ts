// Crew as data (SPEC 12.1, 12.2): temperaments, lines, pasts, wants, and looks. Adding one is adding a row;
// the words are in content/text/crew.ts. A trait changes what happens (pillar 2.4): every one sets at least
// two of the numbers below, each read by a different system, and the events and banter cast by them too.
// Every number here is M2's starting value *(tuning)* unless the spec gives it.

import type { Good } from './goods.ts';
import type { SKILLS } from './start.ts';

type Skill = (typeof SKILLS)[number];

export const TRAIT_IDS = [
  'dutiful', 'lazy', 'proud', 'superstitious', 'tightFisted', 'generous', 'talkative', 'sullen', 'reckless', 'cautious', 'devout', 'cynical',
  'sentimental', 'vain', 'honest', 'lightFingered', 'hotTempered', 'steady', 'curious', 'homesick', 'drinker', 'gambler', 'neat', 'slovenly',
] as const;
export type TraitId = (typeof TRAIT_IDS)[number];

/** What a trait does. Percent fields are 100 when absent; point fields 0. */
export interface TraitData {
  /** SPEC 9.4 initiative: their delay in dealing with trouble in their trade, percent of the usual. */
  initiative?: number;
  /** ...and the chance, percent, they leave it to someone else until told. */
  skips?: number;
  /** SPEC 9.4 refusal: points added to the mood and loyalty under which they refuse an order. */
  refuse?: number;
  /** SPEC 12.4: how they like to be paid, and percent added to what they ask. */
  prefers?: 'wage' | 'share';
  ask?: number;
  /** SPEC 12.4: extra mood and loyalty lost at each missed payday. */
  unpaid?: number;
  /** SPEC 12.3 mood: a standing lean, a day ashore, a day of hot meals, a crowded ship. */
  mood?: number;
  shore?: number;
  meals?: number;
  crowd?: number;
  /** SPEC 12.3 loyalty: points a month aboard. */
  loyalty?: number;
  /** SPEC 11.3: experience earned, percent. */
  learn?: number;
  /** SPEC 10.6: fatigue gathered awake, percent. */
  tire?: number;
  /** SPEC 12.6: how often they speak, percent. */
  talk?: number;
  /** SPEC 12.3: traits they rub against (bonds fall a little each day they share the ship). */
  clash?: readonly TraitId[];
}

export const TRAITS: Record<TraitId, TraitData> = {
  dutiful: { initiative: 30, refuse: -20, loyalty: 1 },
  lazy: { initiative: 400, skips: 50, learn: 70 },
  proud: { refuse: 15, ask: 15, clash: ['vain'] },
  superstitious: { talk: 130, mood: -2, clash: ['cynical'] },
  tightFisted: { prefers: 'wage', unpaid: 8, ask: 10 },
  generous: { ask: -10, unpaid: -3, clash: ['tightFisted'] },
  talkative: { talk: 250, mood: 3, clash: ['sullen'] },
  sullen: { talk: 30, mood: -6, refuse: 5 },
  reckless: { prefers: 'share', initiative: 60, clash: ['cautious'] },
  cautious: { prefers: 'wage', initiative: 120, clash: ['reckless'] },
  devout: { mood: 2, clash: ['cynical'] },
  cynical: { loyalty: -1, mood: -2, clash: ['devout', 'sentimental'] },
  sentimental: { meals: 4, loyalty: 1 },
  vain: { ask: 15, refuse: 10, clash: ['slovenly'] },
  honest: { loyalty: 1, clash: ['lightFingered'] },
  lightFingered: { ask: -5, clash: ['honest'] },
  hotTempered: { refuse: 10, mood: -2, clash: ['hotTempered', 'proud'] },
  steady: { tire: 90, initiative: 70, refuse: -10 },
  curious: { learn: 150, talk: 130 },
  homesick: { mood: -4, loyalty: -1 },
  drinker: { shore: 8, tire: 110 },
  gambler: { prefers: 'share', shore: 6 },
  neat: { crowd: 4, meals: 2, clash: ['slovenly'] },
  slovenly: { crowd: -2, learn: 90, clash: ['neat', 'vain'] },
};

/** SPEC 12.2 lines: what they won't do. `goods` are cargo they won't carry or deal in. */
export const LINE_IDS = ['noPeopleCargo', 'noFiringOnLaw', 'noNarcotics', 'noAbandon', 'noGovernment', 'noRobbingPoor', 'keepsWord', 'noLivestock'] as const;
export type LineId = (typeof LINE_IDS)[number];
export const LINES: Record<LineId, { goods?: readonly Good[] }> = {
  // No system carries people as cargo (M5) or fires on anyone (M4b) yet; the line is held and waits.
  noPeopleCargo: {},
  noFiringOnLaw: {},
  noNarcotics: { goods: ['narcotics'] },
  noAbandon: {},
  noGovernment: {},
  noRobbingPoor: {},
  keepsWord: {},
  noLivestock: { goods: ['livestock'] },
};

/**
 * SPEC 12.2 pasts: a hook into the chronicle. `needs` is what the sector must hold for it; `gap` is whether
 * it leaves a gap in the service book's dates (else a struck-out line, or nothing at all).
 */
export const PAST_IDS = ['veteran', 'deserter', 'wanted', 'owes', 'exLaw', 'heir', 'doctor', 'congregation', 'wreck', 'informer', 'twin', 'exCaptain'] as const;
export type PastId = (typeof PAST_IDS)[number];
export const PASTS: Record<PastId, { needs: 'war' | 'polity' | 'person' | 'house' | 'plague' | 'congregation' | 'wreck' | 'pirate' | 'ship'; book: 'gap' | 'struck' | 'none' }> = {
  veteran: { needs: 'war', book: 'none' },
  deserter: { needs: 'war', book: 'gap' },
  wanted: { needs: 'polity', book: 'gap' },
  owes: { needs: 'person', book: 'none' },
  exLaw: { needs: 'polity', book: 'struck' },
  heir: { needs: 'house', book: 'gap' },
  doctor: { needs: 'plague', book: 'struck' },
  congregation: { needs: 'congregation', book: 'gap' },
  wreck: { needs: 'wreck', book: 'none' },
  informer: { needs: 'polity', book: 'struck' },
  twin: { needs: 'pirate', book: 'none' },
  exCaptain: { needs: 'ship', book: 'struck' },
};

/** SPEC 12.2 wants: what they are saving or staying for. A sum is marks; `content` is how it ends well. */
export const WANT_IDS = ['bar', 'debt', 'passage', 'shipOwn', 'home', 'findPerson', 'learn', 'seeAll', 'family', 'berth'] as const;
export type WantId = (typeof WANT_IDS)[number];
export const WANTS: Record<WantId, { prefers?: 'wage' | 'share'; sum?: readonly [number, number]; content: 'saved' | 'atPlace' | 'skill' | 'systems' | 'never' }> = {
  bar: { prefers: 'wage', sum: [4000, 8000], content: 'saved' },
  debt: { prefers: 'wage', sum: [1500, 4000], content: 'saved' },
  passage: { prefers: 'wage', sum: [1000, 2500], content: 'saved' },
  shipOwn: { prefers: 'share', sum: [30000, 60000], content: 'saved' },
  home: { content: 'atPlace' },
  findPerson: { content: 'atPlace' },
  learn: { content: 'skill' },
  seeAll: { prefers: 'share', content: 'systems' },
  family: { prefers: 'wage', content: 'never' },
  berth: { content: 'never' },
};

/** Systems a "see the sector" hand wants to have seen; a "learn" hand's level. */
export const SEE_SYSTEMS = 5;
export const LEARN_TO = 3;

/** What a hand is by trade, and the skill it makes strong (SPEC 12.1). Weights for a draw. */
export const TRADES: { trade: string; skill: Skill; weight: number }[] = [
  { trade: 'mechanic', skill: 'mechanics', weight: 30 },
  { trade: 'pilot', skill: 'piloting', weight: 25 },
  { trade: 'cook', skill: 'cooking', weight: 15 },
  { trade: 'medic', skill: 'medicine', weight: 10 },
  { trade: 'hand', skill: 'fighting', weight: 10 },
  { trade: 'talker', skill: 'talking', weight: 10 },
];

/**
 * A portrait (SPEC 12.5's CV): drawn in code from these, and told in words from the same choices. Each is an
 * index into the list; the text is `look.<part>.<i>`.
 */
export const LOOK = { build: 5, skin: 6, hair: 7, hairTone: 5, mark: 7, wear: 6 } as const;

/** SPEC 12.4 (tuning): asking wage 300 + 150 x the two best skills; share 4-12%. */
export const PAY = {
  wageBase: 300,
  wagePerSkill: 150,
  shareLeast: 4,
  shareMost: 12,
  /** A share is the two best skills plus this, kept in bounds. */
  shareFrom: 3,
  /** Terms they don't prefer cost this much more, percent (M2). */
  otherTerms: 20,
  /** Haggling (SPEC 12.5): a Talking check at this difficulty takes this much off, percent. */
  haggleDifficulty: 2,
  haggleOff: 15,
  /** Name as an employer (SPEC 7.5) moves asks: percent per 10 points below 0, and off per 10 above. */
  namePerTen: 3,
  /** A raise asked or given, percent. */
  raise: 10,
};

/** SPEC 12.5 (tuning): the hiring hall. */
export const HALL = {
  /** Candidates are the port's size, give or take one, 1-6; one fewer or more by the captain's name. */
  least: 1,
  most: 6,
  /** The board turns over this often in port, days. */
  turnsDays: 3,
  /** A port this size or more is a decent place to be put ashore (a clean discharge, SPEC 12.5). */
  decentSize: 3,
  /** Service book lines: ships served, 1-4. */
  serviceMost: 4,
};

/** SPEC 12.3 (tuning): mood and loyalty start, the daily step, and what moves them. */
export const MOOD = {
  start: [55, 70] as const,
  loyaltyStart: [35, 50] as const,
  /** The level mood is drawn toward each day before its causes, and the share of the gap closed a day, percent. */
  base: 60,
  pull: 34,
  hotMeal: 8,
  coldMeal: -4,
  tired: -10,
  owed: -12,
  shore: 4,
  crowded: -5,
  friend: 5,
  friction: -5,
  /** Their want in sight (at the place, close to the sum). */
  want: 6,
  /** Loyalty: a month aboard, a payday paid, a payday missed, a talk, a raise. */
  monthAboard: 1,
  paid: 2,
  missed: -8,
  missedMood: -15,
  /** Being passed over at payday while another is paid. */
  passedOver: -6,
  talk: 5,
  raise: 8,
  /** A line crossed (SPEC 12.2): mood and loyalty lost. */
  lineMood: -15,
  lineLoyalty: -6,
  /** Loyal is this or more; a bad mood is this or less (SPEC 12.3's table). */
  loyal: 60,
  bad: 30,
  /** Quitting: mood at or under this and loyalty under `loyal` means they leave at the next port. */
  quit: 20,
  /** Friends at least this bond leave together, if not loyal. */
  leaveTogether: 50,
};

/** SPEC 12.3 (tuning): bonds, -100 to 100. */
export const BOND = {
  friend: 30,
  friction: -30,
  /** A day sharing the ship: clashing traits, a trait in common, a watch stood together. */
  clash: -2,
  shared: 1,
  watch: 1,
};

/** SPEC 9.4 (tuning): initiative and refusal. */
export const ORDERS = {
  /** The usual delay before a hand deals with trouble in their trade, ds; a sleeper hears the alarm this much later. */
  initiativeDs: 200,
  wakeDs: 300,
  /** The skill that makes a fault their trade. */
  tradeSkill: 2,
  /** They refuse an order when mood + loyalty is under this (plus their traits' `refuse`). */
  refuseUnder: 50,
};

/** SPEC 10.6 (tuning): fatigue per hour; rest at the table recovers a little (M2). */
export const FATIGUE = {
  awake: 4,
  hardWork: 6,
  asleep: 8,
  rest: 2,
  tired: 70,
  exhausted: 90,
  out: 100,
  /** At exhausted, the chance an hour of nodding off on watch, percent; they wake below this. */
  nod: 25,
  wakeBelow: 60,
  /** A command can't wake someone who has dropped at 100 until they are under this. */
  outUntil: 95,
};

/** SPEC 11.3 (tuning): experience in hours of work; a level costs more than the last. */
export const LEARN = {
  /** Hours to go from level n to n + 1: (n + 1) x this. A working hand (2) reaches 3 in about six months of 8 h days. */
  levelHours: 480,
  /** A check: this many hours plus this a point of difficulty, double for a failure. */
  checkHours: 10,
  checkPerDifficulty: 10,
  /** Training beside someone at least a level better, percent. */
  taught: 200,
};

/** SPEC 11.2 (tuning, M2): a repair's difficulty by fault, and the help of a second pair of hands. */
export const REPAIR = {
  difficulty: { coolantLine: 1, event: 2 } as Record<string, number>,
  help: 10,
};

/** SPEC 12.3, 10.3: a talk takes this long sitting together (action pace, real time), and once a day each. */
/**
 * SPEC 12.3: a talk asked for. `ds`: how long they sit. `everyDays`: one a day with each, in port or out.
 * Opening up (the user, 2026-12-05; tuning): nothing more than the hiring hall told for the first `aboardDays`
 * aboard; after each thing told, `restDays` (by how many they have told) before the next. From `warm` loyalty, a
 * third sooner.
 */
export const TALK = { ds: 300, everyDays: 1, aboardDays: 2, restDays: [3, 5, 8, 12], warm: 70 };

/** SPEC 12.6: banter (M2). A roll for a quiet line every so often in lapse, percent; bubbles last this many ticks. */
export const BANTER = { everyHours: 3, quiet: 35, bubbleTicks: 200, said: 12 };
