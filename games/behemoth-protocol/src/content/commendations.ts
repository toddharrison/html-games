import type { ChassisId } from './chassis';
import type { DifficultyId } from './difficulties';
import type { DirectiveId } from './directives';
import type { BattleModeId } from './modes';
import type { RecognitionGroupId, RecordKind } from './recognition';

/**
 * Commendations (SPEC §9.1): the service record's deeds, and the hull, Directive, difficulty, run
 * length, or No extraction each one opens in the run setup. Milestones only, no currency. A deed's words, its number,
 * and what it opens are all here: `sim/record.ts` reads a goal as data and knows no commendation by
 * name. A choice that no commendation authorizes or holds back is open from the start.
 */

export type CommendationId =
  | 'firstExtraction'
  | 'objectiveTaken'
  | 'trainspotter'
  | 'skirtChaser'
  | 'deepStrike'
  | 'directiveComplete'
  | 'fullMeasure'
  | 'longCampaign'
  | 'hardLine'
  | 'hardCampaign'
  | 'veryHardCampaign'
  | 'partingGift'
  | 'endOfTheLine'
  | 'decapitation'
  | 'interdiction'
  | 'breakthrough'
  | 'fullRecognition'
  | 'scrapMerchant';

/**
 * What a deed counts, and how many it takes (`need`). Everything but a sighting is counted in real
 * runs only. A goal that needs more than one of something shows its progress ("4 of 10"); a sector
 * reached is a place, not a count, and shows none.
 */
export type CommendationGoal =
  /** Battles won (the extraction line reached): any, or those of one mode. */
  | { counts: 'battles'; need: number; mode?: BattleModeId }
  /** Sector objectives taken. */
  | { counts: 'objectives'; need: number }
  /** Kinds of enemy identified, of every group or of one of Recognition's; 'all': every kind there. */
  | { counts: 'kinds'; need: number | 'all'; group?: RecognitionGroupId }
  /** Enemies destroyed: of one kind, or of every kind together. */
  | { counts: 'kills'; need: number; kind?: RecordKind }
  /** Enemies destroyed by one reactor detonation: the best one counts, they don't add up. */
  | { counts: 'blast'; need: number }
  /** The farthest sector any run has reached (1-based). */
  | { counts: 'sector'; need: number }
  /** Directives complete: any, or only that Directive, runs of at least that many sectors, or at that difficulty or a harder one. */
  | { counts: 'directives'; need: number; directive?: DirectiveId; minSectors?: number; minDifficulty?: DifficultyId };

/**
 * What a commendation can open in the run setup: a hull, a Directive, a difficulty, a run length (in
 * sectors), or the endless run, the Directive list's fourth entry (`noExtraction`, SPEC §3.2).
 */
export type Unlock = { hull: ChassisId } | { directive: DirectiveId } | { difficulty: DifficultyId } | { sectors: number } | { noExtraction: true };

export interface CommendationDef {
  id: CommendationId;
  name: string;
  /** What it asks, in the record's words. */
  deed: string;
  /** The choice it opens in the run setup; null: the record only. */
  authorizes: Unlock | null;
  /**
   * The choice it is to open, held back until the user has played it (SPEC §9.1 "Held back"):
   * locked meanwhile, with no deed to open it. To give it back, make it `authorizes` and drop this.
   */
  held?: Unlock;
  goal: CommendationGoal;
}

export const COMMENDATIONS: Record<CommendationId, CommendationDef> = {
  firstExtraction: { id: 'firstExtraction', name: 'First extraction', deed: 'Win a battle', authorizes: null, held: { directive: 'interdiction' }, goal: { counts: 'battles', need: 1 } },
  objectiveTaken: { id: 'objectiveTaken', name: 'Objective taken', deed: "Take a sector's objective", authorizes: { hull: 'lance' }, goal: { counts: 'objectives', need: 1 } },
  trainspotter: { id: 'trainspotter', name: 'Trainspotter', deed: 'Identify every car of the armored train', authorizes: { hull: 'strider' }, goal: { counts: 'kinds', need: 'all', group: 'train' } },
  skirtChaser: { id: 'skirtChaser', name: 'Skirt chaser', deed: 'Destroy 10 hovercraft', authorizes: { hull: 'skimmer' }, goal: { counts: 'kills', need: 10, kind: 'hovercraft' } },
  deepStrike: { id: 'deepStrike', name: 'Deep strike', deed: 'Reach the third sector of a run', authorizes: null, held: { directive: 'breakthrough' }, goal: { counts: 'sector', need: 3 } },
  directiveComplete: { id: 'directiveComplete', name: 'Directive complete', deed: 'Complete any Directive', authorizes: { hull: 'carrier' }, goal: { counts: 'directives', need: 1 } },
  fullMeasure: { id: 'fullMeasure', name: 'Full measure', deed: 'Complete a Directive on Normal or harder', authorizes: { difficulty: 'hard' }, goal: { counts: 'directives', need: 1, minDifficulty: 'normal' } },
  longCampaign: { id: 'longCampaign', name: 'Long campaign', deed: 'Complete a Directive of three sectors or more', authorizes: { sectors: 5 }, goal: { counts: 'directives', need: 1, minSectors: 3 } },
  hardLine: { id: 'hardLine', name: 'Hard line', deed: 'Complete a Directive on Hard or harder', authorizes: { hull: 'dreadnought' }, goal: { counts: 'directives', need: 1, minDifficulty: 'hard' } },
  hardCampaign: {
    id: 'hardCampaign',
    name: 'Hard campaign',
    deed: 'Complete a Directive of three sectors or more on Hard or harder',
    authorizes: { difficulty: 'veryHard' },
    goal: { counts: 'directives', need: 1, minSectors: 3, minDifficulty: 'hard' },
  },
  veryHardCampaign: {
    id: 'veryHardCampaign',
    name: 'Very hard campaign',
    deed: 'Complete a Directive of three sectors or more on Very hard or harder',
    authorizes: { difficulty: 'impossible' },
    goal: { counts: 'directives', need: 1, minSectors: 3, minDifficulty: 'veryHard' },
  },
  partingGift: { id: 'partingGift', name: 'Parting gift', deed: 'Destroy 5 enemies with one reactor detonation', authorizes: null, goal: { counts: 'blast', need: 5 } },
  endOfTheLine: { id: 'endOfTheLine', name: 'End of the line', deed: 'Win an Intercept', authorizes: null, goal: { counts: 'battles', need: 1, mode: 'intercept' } },
  decapitation: { id: 'decapitation', name: 'Decapitation', deed: 'Complete the Decapitation Directive', authorizes: null, goal: { counts: 'directives', need: 1, directive: 'decapitation' } },
  interdiction: { id: 'interdiction', name: 'Interdiction', deed: 'Complete the Interdiction Directive', authorizes: null, goal: { counts: 'directives', need: 1, directive: 'interdiction' } },
  breakthrough: { id: 'breakthrough', name: 'Breakthrough', deed: 'Complete the Breakthrough Directive', authorizes: null, goal: { counts: 'directives', need: 1, directive: 'breakthrough' } },
  fullRecognition: { id: 'fullRecognition', name: 'Full recognition', deed: 'Identify every kind of enemy', authorizes: null, goal: { counts: 'kinds', need: 'all' } },
  scrapMerchant: { id: 'scrapMerchant', name: 'Scrap merchant', deed: 'Destroy 500 enemies in all', authorizes: { noExtraction: true }, goal: { counts: 'kills', need: 500 } },
};

/** Every commendation, in the table's order. */
export const COMMENDATION_IDS = Object.keys(COMMENDATIONS) as CommendationId[];

/** The page's rows, in order: one commendation each, but for the three Directives', which share one. */
export const COMMENDATION_ROWS: readonly (readonly CommendationId[])[] = [
  ['firstExtraction'],
  ['objectiveTaken'],
  ['trainspotter'],
  ['skirtChaser'],
  ['deepStrike'],
  ['directiveComplete'],
  ['fullMeasure'],
  ['longCampaign'],
  ['hardLine'],
  ['hardCampaign'],
  ['veryHardCampaign'],
  ['partingGift'],
  ['endOfTheLine'],
  ['decapitation', 'interdiction', 'breakthrough'],
  ['fullRecognition'],
  ['scrapMerchant'],
];

/** The deed of a row that several commendations share, as the page words it. */
const SHARED_DEED = 'Complete that Directive (one each)';

/** A row's name and deed on the page: its commendation's own, or, for a shared row, their names and the deed they share. */
export function rowText(row: readonly CommendationId[]): { name: string; deed: string } {
  const defs = row.map((id) => COMMENDATIONS[id]);
  return { name: defs.map((d) => d.name).join(', '), deed: defs.length === 1 ? defs[0]!.deed : SHARED_DEED };
}
