import { describe, expect, it } from 'vitest';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import { COMMENDATION_IDS, COMMENDATION_ROWS, COMMENDATIONS, rowText, type CommendationId, type Unlock } from '../../src/content/commendations';
import { DIFFICULTIES, DIFFICULTY_IDS, type DifficultyId } from '../../src/content/difficulties';
import { DIRECTIVE_IDS, type DirectiveId } from '../../src/content/directives';
import { ENEMIES, type EnemyId } from '../../src/content/enemies';
import { kindAdvice, kindName, RECOGNITION, RECORD_KINDS, type RecordKind } from '../../src/content/recognition';
import { TRAIN_CARS } from '../../src/content/trainCars';
import { ENCOUNTER, SECTOR_MAP } from '../../src/content/tuning';
import { parseScores } from '../../src/save/scores';
import { DEPOT_WEAPONS } from '../../src/content/depot';
import { TRIAL_IDS, TRIALS } from '../../src/content/trials';
import type { WeaponId } from '../../src/content/weapons';
import { openDepot } from '../../src/sim/depot';
import type { Arsenal } from '../../src/sim/trials';
import { newRun } from '../../src/sim/run';
import {
  announceLines,
  applyDeed,
  creditFromOldSaves,
  earnedInRun,
  emptyRecord,
  erasedRecord,
  hasNews,
  identified,
  IDENTIFIES,
  IDENTIFY_THREAT,
  isEarned,
  isSeen,
  killsOf,
  lockFor,
  arsenalOf,
  resumedArsenal,
  markViewed,
  mergeRecords,
  progressOf,
  recordTotals,
  withCommendation,
  withEverything,
  type Deed,
  type ServiceRecord,
} from '../../src/sim/record';
import type { ScoreEntry } from '../../src/sim/scores';

const RUN = { run: 77 };
const ENEMY_IDS = Object.keys(ENEMIES) as EnemyId[];
const HULLS = Object.keys(CHASSIS) as ChassisId[];
/** Recognition's "The armored train": every car kind, the engine included. */
const TRAIN_KINDS = RECOGNITION.find((g) => g.id === 'train')!.kinds;
const NOT_TRAIN = RECORD_KINDS.filter((k) => !TRAIN_KINDS.includes(k));

/** The record after these deeds, and everything they earned, in order. */
function after(deeds: readonly Deed[], real: { run: number } | null = RUN, from: ServiceRecord = emptyRecord()): { record: ServiceRecord; earned: CommendationId[] } {
  let record = from;
  const earned: CommendationId[] = [];
  for (const deed of deeds) {
    const step = applyDeed(record, deed, real);
    record = step.record;
    earned.push(...step.earned);
  }
  return { record, earned };
}

const won = (directive: DirectiveId, sectors: number, difficulty: DifficultyId): Deed => ({ kind: 'runEnded', outcome: 'won', directive, sectors, difficulty });
/** Kinds seen in a battle at Normal. */
const sighted = (...kinds: RecordKind[]): Deed => ({ kind: 'sighted', kinds, difficulty: 'normal' });
const kills = (byKind: Partial<Record<RecordKind, number>>): Deed => ({ kind: 'kills', byKind });

/** For each commendation: deeds that come one short of it, then the deed that earns it. */
const CASES: Record<CommendationId, { short: Deed[]; then: Deed }> = {
  firstExtraction: { short: [{ kind: 'sectorReached', sector: 1 }, kills({ lightTank: 3 })], then: { kind: 'battleWon', mode: 'assault', taken: false } },
  objectiveTaken: { short: [{ kind: 'battleWon', mode: 'breach', taken: false }], then: { kind: 'battleWon', mode: 'breach', taken: true } },
  // Every kind but one train car, the cars met on several trains; then the last car.
  trainspotter: { short: [sighted(...NOT_TRAIN), sighted(...TRAIN_KINDS.slice(0, 6)), sighted(...TRAIN_KINDS.slice(4, 14))], then: sighted(TRAIN_KINDS[14]!) },
  skirtChaser: { short: [kills({ hovercraft: 9, lightTank: 40 })], then: kills({ hovercraft: 1 }) },
  deepStrike: { short: [{ kind: 'sectorReached', sector: 1 }, { kind: 'sectorReached', sector: 2 }], then: { kind: 'sectorReached', sector: 3 } },
  directiveComplete: {
    short: [
      { kind: 'runEnded', outcome: 'failed', directive: 'decapitation', sectors: 3, difficulty: 'hard' },
      { kind: 'runEnded', outcome: 'destroyed', directive: 'decapitation', sectors: 3, difficulty: 'hard' },
    ],
    then: won('decapitation', 1, 'easy'),
  },
  fullMeasure: { short: [won('decapitation', 5, 'easy'), won('interdiction', 1, 'easy')], then: won('breakthrough', 1, 'normal') },
  longCampaign: { short: [won('decapitation', 2, 'hard'), won('interdiction', 1, 'hard')], then: won('decapitation', 3, 'easy') },
  hardLine: { short: [won('decapitation', 5, 'normal'), won('decapitation', 5, 'easy')], then: won('decapitation', 1, 'hard') },
  hardCampaign: { short: [won('decapitation', 2, 'veryHard'), won('decapitation', 1, 'hard'), won('decapitation', 5, 'normal')], then: won('interdiction', 3, 'hard') },
  veryHardCampaign: { short: [won('decapitation', 2, 'impossible'), won('decapitation', 1, 'veryHard'), won('decapitation', 5, 'hard')], then: won('breakthrough', 3, 'veryHard') },
  // Two blasts of four are not a blast of five.
  partingGift: { short: [{ kind: 'detonation', kills: 4 }, { kind: 'detonation', kills: 4 }], then: { kind: 'detonation', kills: 5 } },
  endOfTheLine: { short: [{ kind: 'battleWon', mode: 'chase', taken: true }, { kind: 'battleWon', mode: 'pursuit', taken: true }], then: { kind: 'battleWon', mode: 'intercept', taken: false } },
  decapitation: { short: [won('interdiction', 3, 'hard'), won('breakthrough', 3, 'hard')], then: won('decapitation', 1, 'easy') },
  interdiction: { short: [won('decapitation', 3, 'hard'), won('breakthrough', 3, 'hard')], then: won('interdiction', 1, 'easy') },
  breakthrough: { short: [won('decapitation', 3, 'hard'), won('interdiction', 3, 'hard')], then: won('breakthrough', 1, 'easy') },
  fullRecognition: { short: [sighted(...RECORD_KINDS.slice(1))], then: sighted(RECORD_KINDS[0]!) },
  // Every kind's kills count, the train's cars and the Monolith among them.
  scrapMerchant: { short: [kills({ lightTank: 400, trainGunCar: 98, monolith: 1 })], then: kills({ infantry: 1 }) },
};

describe('the commendation table', () => {
  it('holds eighteen commendations in sixteen rows, each in one row, in the table order', () => {
    expect(COMMENDATION_IDS).toHaveLength(18);
    expect(COMMENDATION_ROWS).toHaveLength(16);
    expect(COMMENDATION_ROWS.flat()).toEqual(COMMENDATION_IDS);
    for (const id of COMMENDATION_IDS) expect(COMMENDATIONS[id].id).toBe(id);
  });

  it("the Directives share a row: their names, and the row's own deed", () => {
    expect(rowText(['decapitation', 'interdiction', 'breakthrough'])).toEqual({ name: 'Decapitation, Interdiction, Breakthrough', deed: 'Complete that Directive (one each)' });
    expect(rowText(['skirtChaser'])).toEqual({ name: 'Skirt chaser', deed: 'Destroy 10 hovercraft' });
    expect(COMMENDATION_ROWS.filter((row) => row.length > 1)).toEqual([['decapitation', 'interdiction', 'breakthrough']]);
  });

  it("a deed that names a number names its goal's", () => {
    for (const id of COMMENDATION_IDS) {
      const { deed, goal } = COMMENDATIONS[id];
      const named = deed.match(/\d+/)?.[0];
      if (named) expect(Number(named), id).toBe(goal.need);
    }
  });
});

describe('earning a commendation', () => {
  for (const id of COMMENDATION_IDS) {
    it(`${COMMENDATIONS[id].name}: ${COMMENDATIONS[id].deed}`, () => {
      const { short, then } = CASES[id];
      const before = after(short);
      expect(before.earned, 'one short').not.toContain(id);
      expect(isEarned(before.record, id)).toBe(false);
      const step = applyDeed(before.record, then, RUN);
      expect(step.earned).toContain(id);
      expect(isEarned(step.record, id)).toBe(true);
      // Stamped with its run, and returned once: the same deed again earns nothing more.
      expect(earnedInRun(step.record, RUN.run)).toContain(id);
      expect(earnedInRun(step.record, 78)).toEqual([]);
      const again = applyDeed(step.record, then, { run: 78 });
      expect(again.earned).not.toContain(id);
      expect(earnedInRun(again.record, RUN.run)).toContain(id);
      expect(again.record.earned.filter((e) => e.id === id)).toHaveLength(1);
    });

    it(`${COMMENDATIONS[id].name}: not outside a real run`, () => {
      const { short, then } = CASES[id];
      const practice = after([...short, then, then], null);
      expect(practice.earned).toEqual([]);
      expect(practice.record.earned).toEqual([]);
    });
  }

  it('outside a real run only a sighting changes the record', () => {
    const deeds: Deed[] = [
      kills({ hovercraft: 20 }),
      { kind: 'battleWon', mode: 'intercept', taken: true },
      { kind: 'detonation', kills: 9 },
      { kind: 'sectorReached', sector: 4 },
      won('decapitation', 3, 'hard'),
    ];
    const start = emptyRecord();
    for (const deed of deeds) expect(applyDeed(start, deed, null).record).toBe(start);
    const seen = applyDeed(start, sighted('hovercraft', 'monolith', 'trainEngine'), null);
    expect(seen.record).toEqual({ ...emptyRecord(), seen: ['hovercraft', 'monolith', 'trainEngine'] });
    expect(seen.earned).toEqual([]);
  });

  it('a sighting identifies at Normal or harder, and nothing at Easy, in a real run or not', () => {
    expect(IDENTIFIES).toEqual({ easy: false, normal: true, hard: true, veryHard: true, impossible: true });
    const at = (difficulty: DifficultyId): Deed => ({ kind: 'sighted', kinds: ['hovercraft', 'trainEngine'], difficulty });
    for (const real of [RUN, null]) {
      expect(applyDeed(emptyRecord(), at('easy'), real).record).toEqual(emptyRecord());
      expect(applyDeed(emptyRecord(), at('normal'), real).record.seen).toEqual(['hovercraft', 'trainEngine']);
      expect(applyDeed(emptyRecord(), at('hard'), real).record.seen).toEqual(['hovercraft', 'trainEngine']);
      expect(applyDeed(emptyRecord(), at('veryHard'), real).record.seen).toEqual(['hovercraft', 'trainEngine']);
    }
    // Seen at Easy first, it is identified the next time it is seen at Normal.
    const easy = applyDeed(emptyRecord(), at('easy'), RUN).record;
    expect(isSeen(easy, 'hovercraft')).toBe(false);
    expect(isSeen(applyDeed(easy, at('normal'), RUN).record, 'hovercraft')).toBe(true);
  });

  it('a deed that came to hold through sightings outside a real run is earned at the next real deed', () => {
    const practice = after([sighted(...TRAIN_KINDS)], null);
    expect(isEarned(practice.record, 'trainspotter')).toBe(false);
    const next = applyDeed(practice.record, kills({ lightTank: 1 }), { run: 5 });
    expect(next.earned).toEqual(['trainspotter']);
    expect(earnedInRun(next.record, 5)).toEqual(['trainspotter']);
  });

  it('several earned by one deed come in the table order, and a run lists what it earned in the order it did', () => {
    const first = applyDeed(emptyRecord(), { kind: 'battleWon', mode: 'intercept', taken: true }, { run: 3 });
    expect(first.earned).toEqual(['firstExtraction', 'objectiveTaken', 'endOfTheLine']);
    const end = applyDeed(first.record, won('interdiction', 3, 'hard'), { run: 3 });
    expect(end.earned).toEqual(['directiveComplete', 'fullMeasure', 'longCampaign', 'hardLine', 'hardCampaign', 'interdiction']);
    const other = applyDeed(end.record, { kind: 'detonation', kills: 6 }, { run: 4 });
    expect(earnedInRun(other.record, 3)).toEqual(['firstExtraction', 'objectiveTaken', 'endOfTheLine', 'directiveComplete', 'fullMeasure', 'longCampaign', 'hardLine', 'hardCampaign', 'interdiction']);
    expect(earnedInRun(other.record, 4)).toEqual(['partingGift']);
  });

  it('a lost run moves the record on: its kills, its blast, and the run itself count', () => {
    const { record, earned } = after([kills({ hovercraft: 10 }), { kind: 'detonation', kills: 5 }, kills({ infantry: 5 }), { kind: 'runEnded', outcome: 'destroyed', directive: 'decapitation', sectors: 3, difficulty: 'normal' }]);
    expect(earned).toEqual(['skirtChaser', 'partingGift']);
    expect(recordTotals(record)).toEqual({ runsFinished: 1, directivesComplete: 0, destroyed: 15 });
  });

  it('a deed that changes nothing gives the same record back', () => {
    const r = after([sighted('lightTank'), { kind: 'sectorReached', sector: 2 }, { kind: 'detonation', kills: 3 }]).record;
    for (const deed of [sighted('lightTank'), { kind: 'sectorReached', sector: 1 }, { kind: 'detonation', kills: 3 }, kills({}), kills({ lightTank: 0 })] satisfies Deed[]) expect(applyDeed(r, deed, RUN).record).toBe(r);
  });
});

describe('what the record counts', () => {
  it('kinds seen, once each, and kills by kind; the Monolith and the train cars are kinds', () => {
    const { record } = after([sighted('lightTank', 'lightTank', 'monolith'), sighted('trainAmmoCar', 'lightTank'), kills({ lightTank: 2, trainAmmoCar: 1 }), kills({ lightTank: 3, monolith: 1 })]);
    expect(record.seen).toEqual(['lightTank', 'monolith', 'trainAmmoCar']);
    expect(isSeen(record, 'monolith')).toBe(true);
    expect(isSeen(record, 'heavyTank')).toBe(false);
    expect(identified(record)).toEqual({ have: 3, of: RECORD_KINDS.length });
    expect([killsOf(record, 'lightTank'), killsOf(record, 'trainAmmoCar'), killsOf(record, 'monolith'), killsOf(record, 'heavyTank')]).toEqual([5, 1, 1, 0]);
    expect(recordTotals(record).destroyed).toBe(7);
  });

  it('the totals: runs finished however they ended, Directives complete, enemies destroyed', () => {
    const { record } = after([
      won('decapitation', 3, 'hard'),
      won('decapitation', 3, 'hard'),
      won('breakthrough', 2, 'easy'),
      { kind: 'runEnded', outcome: 'failed', directive: 'interdiction', sectors: 3, difficulty: 'normal' },
      { kind: 'runEnded', outcome: 'destroyed', directive: 'interdiction', sectors: 3, difficulty: 'normal' },
      kills({ infantry: 12 }),
    ]);
    expect(recordTotals(record)).toEqual({ runsFinished: 5, directivesComplete: 3, destroyed: 12 });
    expect(recordTotals(emptyRecord())).toEqual({ runsFinished: 0, directivesComplete: 0, destroyed: 0 });
  });

  it('progress for every deed that is a count, and none for the rest', () => {
    const counted = COMMENDATION_IDS.filter((id) => progressOf(emptyRecord(), id) !== null);
    expect(counted).toEqual(['trainspotter', 'skirtChaser', 'partingGift', 'fullRecognition', 'scrapMerchant']);
    expect(progressOf(emptyRecord(), 'trainspotter')).toEqual({ have: 0, need: 15 });
    expect(progressOf(emptyRecord(), 'skirtChaser')).toEqual({ have: 0, need: 10 });
    expect(progressOf(emptyRecord(), 'partingGift')).toEqual({ have: 0, need: 5 });
    expect(progressOf(emptyRecord(), 'fullRecognition')).toEqual({ have: 0, need: RECORD_KINDS.length });
    expect(progressOf(emptyRecord(), 'scrapMerchant')).toEqual({ have: 0, need: 500 });

    const { record } = after([sighted('lightTank', 'heavyTank', 'monolith', 'trainBoxcar'), kills({ hovercraft: 4, infantry: 30 })]);
    // Only the train's cars count toward Trainspotter.
    expect(progressOf(record, 'trainspotter')).toEqual({ have: 1, need: 15 });
    expect(progressOf(record, 'fullRecognition')).toEqual({ have: 4, need: RECORD_KINDS.length });
    expect(progressOf(record, 'skirtChaser')).toEqual({ have: 4, need: 10 });
    expect(progressOf(record, 'scrapMerchant')).toEqual({ have: 34, need: 500 });
  });

  it("Parting gift's progress is the best single detonation, not their sum", () => {
    const { record } = after([{ kind: 'detonation', kills: 2 }, { kind: 'detonation', kills: 4 }, { kind: 'detonation', kills: 3 }]);
    expect(progressOf(record, 'partingGift')).toEqual({ have: 4, need: 5 });
    expect(isEarned(record, 'partingGift')).toBe(false);
  });

  it('progress stops at what the deed asks, and one earned reads as complete', () => {
    const { record } = after([kills({ hovercraft: 25 }), { kind: 'detonation', kills: 11 }]);
    expect(progressOf(record, 'skirtChaser')).toEqual({ have: 10, need: 10 });
    expect(progressOf(record, 'partingGift')).toEqual({ have: 5, need: 5 });
    expect(progressOf(withCommendation(emptyRecord(), 'scrapMerchant', true), 'scrapMerchant')).toEqual({ have: 500, need: 500 });
  });
});

describe('Trainspotter: every car of the armored train', () => {
  it('counts the kinds of the group "The armored train", all fifteen, the engine included', () => {
    expect(TRAIN_KINDS).toHaveLength(15);
    expect(TRAIN_KINDS).toContain('trainEngine');
    expect([...TRAIN_KINDS].sort()).toEqual(Object.values(TRAIN_CARS).map((c) => c.enemy).sort());
  });

  it('is earned at 15 of 15, from cars met on several trains, and not at 14', () => {
    const trains = [TRAIN_KINDS.slice(0, 5), TRAIN_KINDS.slice(3, 9), TRAIN_KINDS.slice(8, 14)];
    const fourteen = after(trains.map((t) => sighted(...t))).record;
    expect(progressOf(fourteen, 'trainspotter')).toEqual({ have: 14, need: 15 });
    expect(isEarned(fourteen, 'trainspotter')).toBe(false);
    expect(lockFor(fourteen, { hull: 'strider' })!.line).toBe('Locked. Identify every car of the armored train: 14 of 15.');
    const step = applyDeed(fourteen, sighted(TRAIN_KINDS[14]!, 'trainEngine'), RUN);
    expect(step.earned).toEqual(['trainspotter']);
    expect(lockFor(step.record, { hull: 'strider' })).toBeNull();
  });

  it('the cars seen at Easy count for nothing', () => {
    const easy = applyDeed(emptyRecord(), { kind: 'sighted', kinds: TRAIN_KINDS, difficulty: 'easy' }, RUN);
    expect([easy.earned, progressOf(easy.record, 'trainspotter')]).toEqual([[], { have: 0, need: 15 }]);
  });
});

describe('locks in the run setup', () => {
  const opener = (choice: Unlock) =>
    COMMENDATION_IDS.filter((id) => {
      const opens = COMMENDATIONS[id].authorizes;
      return opens !== null && JSON.stringify(opens) === JSON.stringify(choice);
    });

  const heldBy = (choice: Unlock) => COMMENDATION_IDS.filter((id) => JSON.stringify(COMMENDATIONS[id].held) === JSON.stringify(choice));
  const HELD = COMMENDATION_IDS.filter((id) => COMMENDATIONS[id].held);

  it('every hull, Directive, difficulty, run length, and No extraction is open from the start, opened by exactly one commendation, or held back', () => {
    const empty = emptyRecord();
    const choices: Unlock[] = [
      ...HULLS.map((hull) => ({ hull })),
      ...DIRECTIVE_IDS.map((directive) => ({ directive })),
      ...DIFFICULTY_IDS.map((difficulty) => ({ difficulty })),
      ...SECTOR_MAP.sectorChoices.map((sectors) => ({ sectors })),
      { noExtraction: true },
    ];
    for (const choice of choices) {
      const by = opener(choice);
      const held = heldBy(choice);
      expect(by.length + held.length, JSON.stringify(choice)).toBeLessThanOrEqual(1);
      const lock = lockFor(empty, choice);
      if (held.length > 0) {
        // Held back: locked whatever is earned; only a dev switch's release opens it.
        expect(lock, JSON.stringify(choice)).toEqual({ commendation: held[0], line: 'Locked. Not yet authorized.' });
        expect(lockFor(withEverything(empty), choice)?.commendation).toBe(held[0]);
        expect(lockFor(empty, choice, [held[0]!])).toBeNull();
        continue;
      }
      if (by.length === 0) {
        expect(lock, JSON.stringify(choice)).toBeNull();
        continue;
      }
      // Locked until that one is earned, and by nothing else.
      expect(lock?.commendation).toBe(by[0]);
      expect(lockFor(withCommendation(empty, by[0]!, true), choice)).toBeNull();
      const others = COMMENDATION_IDS.filter((id) => id !== by[0]).reduce((r, id) => withCommendation(r, id, true), empty);
      expect(lockFor(others, choice)?.commendation).toBe(by[0]);
    }
  });

  it('the held list is exactly Interdiction and Breakthrough, behind First extraction and Deep strike, which authorize nothing now', () => {
    expect(HELD.map((id) => [id, COMMENDATIONS[id].held])).toEqual([
      ['firstExtraction', { directive: 'interdiction' }],
      ['deepStrike', { directive: 'breakthrough' }],
    ]);
    for (const id of HELD) expect(COMMENDATIONS[id].authorizes, id).toBeNull();
    // Each one released opens its own and not the other.
    expect(lockFor(emptyRecord(), { directive: 'interdiction' }, ['firstExtraction'])).toBeNull();
    expect(lockFor(emptyRecord(), { directive: 'breakthrough' }, ['firstExtraction'])?.commendation).toBe('deepStrike');
  });

  it('an empty record opens the Class II, Decapitation, Easy and Normal, and runs of 1 and 3 sectors; it locks the other five hulls, two Directives, Hard, Very hard, Impossible, and 5 sectors', () => {
    const empty = emptyRecord();
    expect(HULLS.filter((hull) => lockFor(empty, { hull }) === null)).toEqual(['class2']);
    expect(DIRECTIVE_IDS.filter((directive) => lockFor(empty, { directive }) === null)).toEqual(['decapitation']);
    expect(DIFFICULTY_IDS.filter((difficulty) => lockFor(empty, { difficulty }) === null)).toEqual(['easy', 'normal']);
    expect(HULLS.map((hull) => lockFor(empty, { hull })?.commendation ?? null)).toEqual([null, 'objectiveTaken', 'trainspotter', 'skirtChaser', 'hardLine', 'directiveComplete']);
    expect(DIRECTIVE_IDS.map((directive) => lockFor(empty, { directive })?.commendation ?? null)).toEqual([null, 'firstExtraction', 'deepStrike']);
    expect(DIFFICULTY_IDS.map((difficulty) => lockFor(empty, { difficulty })?.commendation ?? null)).toEqual([null, null, 'fullMeasure', 'hardCampaign', 'veryHardCampaign']);
    expect(SECTOR_MAP.sectorChoices).toEqual([1, 3, 5]);
    expect(SECTOR_MAP.sectorChoices.map((sectors) => lockFor(empty, { sectors })?.commendation ?? null)).toEqual([null, null, 'longCampaign']);
  });

  it('Full measure opens Hard; Long campaign opens five sectors; Hard line opens the Dreadnought, and Long campaign no longer does', () => {
    const normal = after([won('decapitation', 1, 'normal')]).record;
    expect(isEarned(normal, 'fullMeasure')).toBe(true);
    expect(lockFor(normal, { difficulty: 'hard' })).toBeNull();
    expect(lockFor(normal, { sectors: 5 })?.commendation).toBe('longCampaign');
    // At Easy a won Directive opens neither.
    const easy = after([won('decapitation', 1, 'easy')]).record;
    expect(lockFor(easy, { difficulty: 'hard' })?.commendation).toBe('fullMeasure');
    const long = after([won('decapitation', 3, 'easy')]).record;
    expect(isEarned(long, 'longCampaign')).toBe(true);
    expect(lockFor(long, { sectors: 5 })).toBeNull();
    expect(lockFor(long, { difficulty: 'hard' })?.commendation).toBe('fullMeasure');
    expect(lockFor(long, { hull: 'dreadnought' })?.commendation).toBe('hardLine');
    const hard = after([won('decapitation', 1, 'hard')]).record;
    expect(isEarned(hard, 'hardLine')).toBe(true);
    expect(isEarned(hard, 'fullMeasure')).toBe(true);
    expect(lockFor(hard, { hull: 'dreadnought' })).toBeNull();
    expect(lockFor(hard, { sectors: 5 })?.commendation).toBe('longCampaign');
    // One sector on Hard is short of Hard campaign: Very hard stays locked.
    expect(lockFor(hard, { difficulty: 'veryHard' })?.commendation).toBe('hardCampaign');
  });

  it('Hard campaign opens Very hard; a Very hard win meets every deed that asks for a difficulty', () => {
    const campaign = after([won('breakthrough', 3, 'hard')]).record;
    expect(isEarned(campaign, 'hardCampaign')).toBe(true);
    expect(lockFor(campaign, { difficulty: 'veryHard' })).toBeNull();
    const veryHard = after([won('decapitation', 3, 'veryHard')]);
    expect(veryHard.earned).toEqual(['directiveComplete', 'fullMeasure', 'longCampaign', 'hardLine', 'hardCampaign', 'veryHardCampaign', 'decapitation']);
    expect(after([won('decapitation', 1, 'veryHard')]).earned).toEqual(['directiveComplete', 'fullMeasure', 'hardLine', 'decapitation']);
    // Nothing below Hard counts toward it.
    expect(isEarned(after([won('decapitation', 5, 'normal')]).record, 'hardCampaign')).toBe(false);
  });

  it('only hulls, Directives, difficulties, run lengths, and No extraction are ever locked', () => {
    for (const id of COMMENDATION_IDS) {
      const opens = COMMENDATIONS[id].authorizes ?? COMMENDATIONS[id].held;
      if (!opens) continue;
      expect(Object.keys(opens), id).toHaveLength(1);
      if ('hull' in opens) expect(CHASSIS[opens.hull], id).toBeDefined();
      else if ('directive' in opens) expect(DIRECTIVE_IDS, id).toContain(opens.directive);
      else if ('difficulty' in opens) expect(DIFFICULTY_IDS, id).toContain(opens.difficulty);
      else if ('sectors' in opens) expect(SECTOR_MAP.sectorChoices, id).toContain(opens.sectors);
      else expect(opens, id).toEqual({ noExtraction: true });
    }
    expect(lockFor(withEverything(emptyRecord()), { noExtraction: true })).toBeNull();
    expect(withEverything(emptyRecord()).earned).toHaveLength(COMMENDATION_IDS.length);
    for (const hull of HULLS) expect(lockFor(withEverything(emptyRecord()), { hull })).toBeNull();
    // The held-back Directives open only with their release (`?record=all` releases both).
    for (const directive of DIRECTIVE_IDS) expect(lockFor(withEverything(emptyRecord()), { directive }, HELD)).toBeNull();
    for (const difficulty of DIFFICULTY_IDS) expect(lockFor(withEverything(emptyRecord()), { difficulty })).toBeNull();
    for (const sectors of SECTOR_MAP.sectorChoices) expect(lockFor(withEverything(emptyRecord()), { sectors })).toBeNull();
  });

  it("the lock line: the deed, and how far along where it's a count", () => {
    const empty = emptyRecord();
    expect(lockFor(empty, { hull: 'skimmer' })).toEqual({ commendation: 'skirtChaser', line: 'Locked. Destroy 10 hovercraft: 0 of 10.' });
    expect(lockFor(after([kills({ hovercraft: 4 })]).record, { hull: 'skimmer' })!.line).toBe('Locked. Destroy 10 hovercraft: 4 of 10.');
    expect(lockFor(after([sighted('lightTank', 'trainEngine', 'trainBoxcar')], null).record, { hull: 'strider' })!.line).toBe('Locked. Identify every car of the armored train: 2 of 15.');
    expect(lockFor(empty, { hull: 'lance' })!.line).toBe("Locked. Take a sector's objective.");
    expect(lockFor(empty, { hull: 'carrier' })!.line).toBe('Locked. Complete any Directive.');
    expect(lockFor(empty, { hull: 'dreadnought' })!.line).toBe('Locked. Complete a Directive on Hard or harder.');
    expect(lockFor(empty, { difficulty: 'hard' })!.line).toBe('Locked. Complete a Directive on Normal or harder.');
    expect(lockFor(empty, { difficulty: 'veryHard' })!.line).toBe('Locked. Complete a Directive of three sectors or more on Hard or harder.');
    expect(lockFor(empty, { sectors: 5 })!.line).toBe('Locked. Complete a Directive of three sectors or more.');
    expect(lockFor(empty, { directive: 'interdiction' })!.line).toBe('Locked. Not yet authorized.');
    expect(lockFor(after([{ kind: 'sectorReached', sector: 3 }]).record, { directive: 'breakthrough' })!.line).toBe('Locked. Not yet authorized.');
  });

  it('earning it opens the choice', () => {
    const { record } = after([kills({ hovercraft: 10 }), { kind: 'battleWon', mode: 'assault', taken: false }]);
    expect(lockFor(record, { hull: 'skimmer' })).toBeNull();
    expect(lockFor(record, { hull: 'lance' })).not.toBeNull();
    // First extraction earned in play opens nothing: Interdiction is held back.
    expect(isEarned(record, 'firstExtraction')).toBe(true);
    expect(lockFor(record, { directive: 'interdiction' })!.line).toBe('Locked. Not yet authorized.');
  });

  it('the banner: the name over what it opens, or over the deed when it opens nothing', () => {
    expect(announceLines('skirtChaser')).toEqual(['Commendation: Skirt chaser', 'Skimmer hull authorized']);
    expect(announceLines('firstExtraction')).toEqual(['Commendation: First extraction', 'Win a battle']);
    expect(announceLines('deepStrike')).toEqual(['Commendation: Deep strike', 'Reach the third sector of a run']);
    expect(announceLines('partingGift')).toEqual(['Commendation: Parting gift', 'Destroy 5 enemies with one reactor detonation']);
    expect(announceLines('decapitation')).toEqual(['Commendation: Decapitation', 'Complete the Decapitation Directive']);
    expect(announceLines('fullMeasure')).toEqual(['Commendation: Full measure', 'Hard difficulty authorized']);
    expect(announceLines('longCampaign')).toEqual(['Commendation: Long campaign', 'Five-sector runs authorized']);
    expect(announceLines('hardLine')).toEqual(['Commendation: Hard line', 'Dreadnought hull authorized']);
    expect(announceLines('hardCampaign')).toEqual(['Commendation: Hard campaign', 'Very hard difficulty authorized']);
    expect(announceLines('trainspotter')).toEqual(['Commendation: Trainspotter', 'Strider hull authorized']);
    expect(announceLines('scrapMerchant')).toEqual(['Commendation: Scrap merchant', 'No extraction authorized']);
  });
});

describe('No extraction, the endless run (SPEC §3.2)', () => {
  it('is locked on an empty record, by Scrap merchant alone, with its count', () => {
    expect(lockFor(emptyRecord(), { noExtraction: true })).toEqual({ commendation: 'scrapMerchant', line: 'Locked. Destroy 500 enemies in all: 0 of 500.' });
    expect(lockFor(after([kills({ lightTank: 312 })]).record, { noExtraction: true })!.line).toBe('Locked. Destroy 500 enemies in all: 312 of 500.');
    expect(COMMENDATION_IDS.filter((id) => JSON.stringify(COMMENDATIONS[id].authorizes ?? COMMENDATIONS[id].held) === '{"noExtraction":true}')).toEqual(['scrapMerchant']);
  });

  it('opens once Scrap merchant is earned: 500 enemies destroyed in all', () => {
    const short = after([kills({ lightTank: 499 })]).record;
    expect(lockFor(short, { noExtraction: true })).not.toBeNull();
    const step = applyDeed(short, kills({ infantry: 1 }), RUN);
    expect(step.earned).toEqual(['scrapMerchant']);
    expect(lockFor(step.record, { noExtraction: true })).toBeNull();
  });

  it("an endless run's end is a run finished and never a Directive complete", () => {
    const { record, earned } = after([kills({ heavyTank: 20 }), { kind: 'detonation', kills: 6 }, { kind: 'endlessEnded' }]);
    expect(recordTotals(record)).toEqual({ runsFinished: 1, directivesComplete: 0, destroyed: 20 });
    expect([record.complete, record.battles, record.objectives, record.deepest, record.bestBlast]).toEqual([[], 0, 0, 0, 6]);
    expect(earned).toEqual(['partingGift']);
    // Not outside a real run.
    expect(after([{ kind: 'endlessEnded' }], null).record).toEqual(emptyRecord());
  });

  it("identifies from Normal's opening battle threat, from the tables", () => {
    expect(IDENTIFY_THREAT).toBe(ENCOUNTER.baseThreat * DIFFICULTIES.normal.threat);
    expect(IDENTIFY_THREAT).toBeCloseTo(6.475, 10);
    // Easy's opening threat is short of it.
    expect(ENCOUNTER.baseThreat * DIFFICULTIES.easy.threat).toBeLessThan(IDENTIFY_THREAT);
  });
});

describe('Recognition', () => {
  it('lists every kind of the roster exactly once, and the Monolith', () => {
    expect([...RECORD_KINDS].sort()).toEqual([...ENEMY_IDS, 'monolith'].sort());
    expect(new Set(RECORD_KINDS).size).toBe(RECORD_KINDS.length);
    expect(RECORD_KINDS).toEqual(RECOGNITION.flatMap((g) => g.kinds));
    expect(RECORD_KINDS).toHaveLength(51);
  });

  it('groups them as the page does, each group in the roster order', () => {
    expect(RECOGNITION.map((g) => [g.name, g.kinds.length])).toEqual([['Field units', 23], ['Fixed defenses', 7], ['Biome units', 5], ['The armored train', 15], ['The Monolith', 1]]);
    const [field, fixed, biome, train, monolith] = RECOGNITION.map((g) => g.kinds as readonly string[]);
    for (const kinds of [field!, fixed!, biome!, train!]) expect(kinds).toEqual(ENEMY_IDS.filter((id) => kinds.includes(id)));
    const cars = Object.values(TRAIN_CARS).map((c) => c.enemy);
    expect([...train!].sort()).toEqual([...cars].sort());
    expect(biome).toEqual(ENEMY_IDS.filter((id) => ENEMIES[id].biome));
    // What is dug in and never moves is a fixed defense, unless it's a biome's own or a train's.
    expect(fixed).toEqual(ENEMY_IDS.filter((id) => ENEMIES[id].maxSpeed === 0 && !ENEMIES[id].biome && !cars.includes(id)));
    expect(monolith).toEqual(['monolith']);
  });

  it("names each kind, with its banner's line of advice where it has one", () => {
    expect([kindName('lightTank'), kindAdvice('lightTank')]).toEqual(['Light tank', 'Fast: they circle for your flanks']);
    expect([kindName('siegeTank'), kindAdvice('siegeTank')]).toEqual(['Siege tank', 'Go for its flanks']);
    expect([kindName('hedgeGun'), kindAdvice('hedgeGun')]).toEqual(['Hedge gun', 'They hide in the hedgerows']);
    expect([kindName('trainRailwayGun'), kindAdvice('trainRailwayGun')]).toEqual(['Railway gun', null]);
    expect([kindName('monolith'), kindAdvice('monolith')]).toEqual(['Monolith', null]);
    const cars = new Set<string>(Object.values(TRAIN_CARS).map((c) => c.enemy));
    for (const kind of RECORD_KINDS) {
      expect(kindName(kind), kind).not.toBe('');
      // Every unit with a banner has its advice; the train's cars and the Monolith have none.
      if (kind === 'monolith' || cars.has(kind)) expect(kindAdvice(kind), kind).toBeNull();
      else expect(kindAdvice(kind), kind).toBe(ENEMIES[kind].callout!.text.split('\n')[1]);
    }
  });
});

describe('what is new since the record was opened', () => {
  it('a record never opened is new; opened, it is new again with a kind identified or a commendation earned', () => {
    expect(hasNews(emptyRecord())).toBe(true);
    const opened = markViewed(after([sighted('lightTank'), kills({ lightTank: 1 })]).record);
    expect(hasNews(opened)).toBe(false);
    // Counts alone are not news.
    expect(hasNews(applyDeed(opened, kills({ lightTank: 5 }), RUN).record)).toBe(false);
    expect(hasNews(applyDeed(opened, sighted('lightTank'), null).record)).toBe(false);
    expect(hasNews(applyDeed(opened, sighted('heavyTank'), null).record)).toBe(true);
    const earned = applyDeed(opened, { kind: 'battleWon', mode: 'assault', taken: false }, RUN).record;
    expect(hasNews(earned)).toBe(true);
    expect(hasNews(markViewed(earned))).toBe(false);
  });
});

describe('the dev switches on a record', () => {
  it('everything: every kind identified and every commendation earned, over what the record holds', () => {
    const base = after([sighted('hovercraft'), kills({ hovercraft: 3 }), { kind: 'battleWon', mode: 'assault', taken: false }]).record;
    const all = withEverything(base);
    expect(identified(all)).toEqual({ have: RECORD_KINDS.length, of: RECORD_KINDS.length });
    for (const id of COMMENDATION_IDS) expect(isEarned(all, id), id).toBe(true);
    expect(killsOf(all, 'hovercraft')).toBe(3);
    // What a run had earned keeps its run; the rest have none.
    expect(earnedInRun(all, RUN.run)).toEqual(['firstExtraction']);
    expect(applyDeed(all, kills({ hovercraft: 10 }), RUN).earned).toEqual([]);
  });

  it('one commendation granted, and taken back', () => {
    const granted = withCommendation(emptyRecord(), 'skirtChaser', true);
    expect(isEarned(granted, 'skirtChaser')).toBe(true);
    expect(granted.earned).toEqual([{ id: 'skirtChaser', run: null }]);
    expect(withCommendation(granted, 'skirtChaser', true)).toBe(granted);
    expect(withCommendation(granted, 'skirtChaser', false)).toEqual(emptyRecord());
  });
});

describe('two copies of the record as one', () => {
  it('keeps every kind and commendation either holds and the larger of each count', () => {
    const base = after([sighted('lightTank'), kills({ lightTank: 5, infantry: 2 }), { kind: 'battleWon', mode: 'assault', taken: false }, won('decapitation', 3, 'hard')], { run: 1 }).record;
    const a = after([sighted('heavyTank'), kills({ lightTank: 5 }), { kind: 'detonation', kills: 2 }, won('decapitation', 3, 'hard'), won('breakthrough', 2, 'easy')], { run: 2 }, base).record;
    const b = after([sighted('hovercraft'), kills({ hovercraft: 10 }), { kind: 'battleWon', mode: 'chase', taken: true }, { kind: 'sectorReached', sector: 3 }], { run: 3 }, markViewed(base)).record;
    const m = mergeRecords(a, b);
    expect(m.seen).toEqual(['lightTank', 'heavyTank', 'hovercraft']);
    expect(m.kills).toEqual({ lightTank: 10, infantry: 2, hovercraft: 10 });
    expect([m.battles, m.battlesIn, m.objectives, m.bestBlast, m.deepest, m.runs]).toEqual([2, { assault: 1, chase: 1 }, 1, 2, 3, 3]);
    expect(m.complete).toEqual([
      { directive: 'decapitation', sectors: 3, difficulty: 'hard', runs: 2 },
      { directive: 'breakthrough', sectors: 2, difficulty: 'easy', runs: 1 },
    ]);
    expect(m.earned.map((e) => e.id).sort()).toEqual([...new Set([...a.earned, ...b.earned].map((e) => e.id))].sort());
    expect(earnedInRun(m, 1)).toEqual(earnedInRun(base, 1));
    expect(earnedInRun(m, 2)).toEqual(['breakthrough']);
    expect(earnedInRun(m, 3)).toEqual(['skirtChaser', 'objectiveTaken', 'deepStrike']);
    expect(m.viewed).toEqual(b.viewed);
    expect(hasNews(m)).toBe(true);
    // The same either way round, but for the order things are listed in.
    const w = mergeRecords(b, a);
    expect([w.kills, w.battles, w.battlesIn, w.objectives, w.bestBlast, w.deepest, w.runs, w.viewed]).toEqual([m.kills, m.battles, m.battlesIn, m.objectives, m.bestBlast, m.deepest, m.runs, m.viewed]);
    expect([...w.seen].sort()).toEqual([...m.seen].sort());
    // With itself, or with an empty one, it is itself.
    expect(mergeRecords(a, a)).toEqual(a);
    expect(mergeRecords(emptyRecord(), a)).toEqual(a);
    expect(mergeRecords(a, emptyRecord())).toEqual(a);
  });

  it('a copy erased since is the record: nothing from before the erasure comes back', () => {
    const full = after([sighted('lightTank'), kills({ hovercraft: 10 }), won('decapitation', 3, 'hard')]).record;
    const erased = erasedRecord(full);
    expect(erased).toEqual({ ...emptyRecord(), viewed: { kinds: 0, earned: 0, weapons: 0 }, erased: 1 });
    expect(hasNews(erased)).toBe(false);
    expect(mergeRecords(erased, full)).toBe(erased);
    expect(mergeRecords(full, erased)).toBe(erased);
    // What is done after it counts as on any record, and merges as before.
    const next = applyDeed(erased, kills({ hovercraft: 10 }), { run: 9 });
    expect(next.earned).toEqual(['skirtChaser']);
    expect(mergeRecords(erased, next.record)).toEqual(next.record);
    expect(erasedRecord(next.record).erased).toBe(2);
  });
});

describe('credit from the saves of a browser that has played before', () => {
  const entry = (over: Partial<ScoreEntry> = {}): ScoreEntry => ({ callsign: 'Belial', score: 1200, outcome: 'destroyed', reached: 1, sectors: 3, directive: 'decapitation', difficulty: 'normal', seed: 4, date: '2026-12-01', ...over });
  const wonRun = (over: Partial<ScoreEntry> = {}) => entry({ outcome: 'won', reached: over.sectors ?? 3, ...over });
  const FIRSTS = ENEMY_IDS.filter((id) => ENEMIES[id].callout?.per === 'first');
  const credit = (id: CommendationId, discovered: readonly EnemyId[], scores: readonly ScoreEntry[]) => isEarned(creditFromOldSaves(discovered, scores), id);

  it('no old saves: an empty record', () => {
    expect(creditFromOldSaves([], [])).toEqual(emptyRecord());
  });

  it('First extraction: any run that extracted from a battle for certain (it ended undestroyed, or got past sector 1)', () => {
    expect(credit('firstExtraction', [], [wonRun()])).toBe(true);
    expect(credit('firstExtraction', [], [entry({ outcome: 'failed', reached: 1, sectors: 1 })])).toBe(true);
    expect(credit('firstExtraction', [], [entry({ outcome: 'destroyed', reached: 2 })])).toBe(true);
    // Destroyed in its first sector: it may never have won a battle.
    expect(credit('firstExtraction', [], [entry({ outcome: 'destroyed', reached: 1 }), entry({ outcome: 'destroyed', reached: 1, score: 9000 })])).toBe(false);
  });

  it('Objective taken: only a won run (its last objective was taken); a missed or unknown one proves nothing', () => {
    expect(credit('objectiveTaken', [], [wonRun({ sectors: 1 })])).toBe(true);
    expect(credit('objectiveTaken', [], [entry({ outcome: 'failed', reached: 3 }), entry({ outcome: 'destroyed', reached: 3 })])).toBe(false);
  });

  it('Trainspotter: never (the discoveries save never held a train car)', () => {
    expect(credit('trainspotter', FIRSTS, [wonRun(), wonRun({ directive: 'interdiction' })])).toBe(false);
    expect(FIRSTS.filter((k) => TRAIN_KINDS.includes(k))).toEqual([]);
    expect(creditFromOldSaves(['lightTank', 'heavyTank', 'lightTank'], []).seen).toEqual(['lightTank', 'heavyTank']);
  });

  it('Skirt chaser: never (kills by kind were not kept)', () => {
    expect(credit('skirtChaser', ['hovercraft'], [wonRun({ score: 99999 }), wonRun({ directive: 'interdiction', sectors: 5 })])).toBe(false);
  });

  it('Deep strike: any run that reached its third sector, however it ended', () => {
    expect(credit('deepStrike', [], [entry({ outcome: 'destroyed', reached: 3, sectors: 4 })])).toBe(true);
    expect(credit('deepStrike', [], [wonRun({ sectors: 3 })])).toBe(true);
    expect(credit('deepStrike', [], [entry({ outcome: 'destroyed', reached: 2, sectors: 5 }), wonRun({ sectors: 2 })])).toBe(false);
  });

  it('Directive complete: any won run', () => {
    expect(credit('directiveComplete', [], [wonRun({ sectors: 1, difficulty: 'easy' })])).toBe(true);
    expect(credit('directiveComplete', [], [entry({ outcome: 'failed', reached: 3 }), entry({ outcome: 'destroyed', reached: 3 })])).toBe(false);
  });

  it('Full measure: a won run on Normal or Hard; a run saved before difficulties existed reads as Hard', () => {
    expect(credit('fullMeasure', [], [wonRun({ difficulty: 'normal' })])).toBe(true);
    expect(credit('fullMeasure', [], [wonRun({ difficulty: 'hard' })])).toBe(true);
    expect(credit('fullMeasure', [], [wonRun({ difficulty: 'easy', sectors: 5 }), entry({ difficulty: 'normal', reached: 3 })])).toBe(false);
    const { difficulty: _, ...old } = wonRun({ sectors: 1 });
    expect(credit('fullMeasure', [], parseScores(JSON.stringify({ version: 1, scores: [old] })))).toBe(true);
  });

  it('Hard campaign: a won run of three sectors or more on Hard (or saved before difficulties)', () => {
    expect(credit('hardCampaign', [], [wonRun({ sectors: 3, difficulty: 'hard' })])).toBe(true);
    expect(credit('hardCampaign', [], [wonRun({ sectors: 2, difficulty: 'hard' }), wonRun({ sectors: 5, difficulty: 'normal' }), entry({ difficulty: 'hard', reached: 3 })])).toBe(false);
    const { difficulty: _, ...old } = wonRun({ sectors: 3 });
    expect(credit('hardCampaign', [], parseScores(JSON.stringify({ version: 1, scores: [old] })))).toBe(true);
  });

  it('Long campaign: a won run of three sectors or more', () => {
    expect(credit('longCampaign', [], [wonRun({ sectors: 3 })])).toBe(true);
    expect(credit('longCampaign', [], [wonRun({ sectors: 5 })])).toBe(true);
    // Two short wins don't add up, and a long run that was lost isn't complete.
    expect(credit('longCampaign', [], [wonRun({ sectors: 2 }), wonRun({ sectors: 2 }), entry({ outcome: 'failed', reached: 5, sectors: 5 })])).toBe(false);
  });

  it('Parting gift: never (a detonation and its kills were not kept)', () => {
    expect(credit('partingGift', [], [entry({ outcome: 'destroyed', reached: 3, score: 99999 })])).toBe(false);
  });

  it('End of the line: never (no Directive is fought as an Intercept, and battle modes were not kept)', () => {
    expect(credit('endOfTheLine', [], [wonRun(), wonRun({ directive: 'interdiction' }), wonRun({ directive: 'breakthrough' })])).toBe(false);
    expect(creditFromOldSaves([], [wonRun(), wonRun({ directive: 'interdiction' })]).battlesIn).toEqual({});
  });

  for (const directive of DIRECTIVE_IDS) {
    it(`${COMMENDATIONS[directive].name}: a won run on that Directive, and no other`, () => {
      expect(credit(directive, [], [wonRun({ directive })])).toBe(true);
      expect(credit(directive, [], DIRECTIVE_IDS.filter((d) => d !== directive).map((d) => wonRun({ directive: d })))).toBe(false);
      expect(credit(directive, [], [entry({ directive, outcome: 'failed', reached: 3 })])).toBe(false);
    });
  }

  it('Hard line: a won run on Hard; a run saved before difficulties existed reads as Hard, as the score list reads it', () => {
    expect(credit('hardLine', [], [wonRun({ difficulty: 'hard' })])).toBe(true);
    expect(credit('hardLine', [], [wonRun({ difficulty: 'normal' }), wonRun({ difficulty: 'easy' }), entry({ difficulty: 'hard', reached: 3 })])).toBe(false);
    const { difficulty: _, ...old } = wonRun();
    const scores = parseScores(JSON.stringify({ version: 1, scores: [old] }));
    expect(scores[0]!.difficulty).toBe('hard');
    expect(credit('hardLine', [], scores)).toBe(true);
  });

  it('Full recognition: never (the discoveries save never held the train, the Monolith, or any unit with a banner of its own)', () => {
    expect(credit('fullRecognition', ENEMY_IDS, [wonRun()])).toBe(false);
    expect(identified(creditFromOldSaves(ENEMY_IDS, [])).have).toBe(RECORD_KINDS.length - 1);
    expect(FIRSTS).toHaveLength(27);
  });

  it('Scrap merchant: never (kills were not kept apart from the score)', () => {
    expect(credit('scrapMerchant', [], Array.from({ length: 10 }, () => wonRun({ score: 999999 })))).toBe(false);
  });

  it('the fullest old save earns eleven commendations and never the other six; nothing is granted beyond what it proves', () => {
    const scores = [...DIRECTIVE_IDS.map((directive) => wonRun({ directive, sectors: 5, difficulty: 'hard' })), entry({ outcome: 'failed', reached: 5, sectors: 5 }), entry({ outcome: 'destroyed', reached: 4, sectors: 5 })];
    // Every kind a discoveries save can hold: those with a first-sight banner.
    const r = creditFromOldSaves(FIRSTS, scores);
    expect(r.earned.map((e) => e.id)).toEqual(['firstExtraction', 'objectiveTaken', 'deepStrike', 'directiveComplete', 'fullMeasure', 'longCampaign', 'hardLine', 'hardCampaign', 'decapitation', 'interdiction', 'breakthrough']);
    // Credited with no run: no run's summary lists them.
    expect(r.earned.every((e) => e.run === null)).toBe(true);
    expect(earnedInRun(r, 4)).toEqual([]);
    expect(r.kills).toEqual({});
    expect(r.bestBlast).toBe(0);
    expect(r.battlesIn).toEqual({});
    expect(recordTotals(r)).toEqual({ runsFinished: 5, directivesComplete: 3, destroyed: 0 });
    // Battles: every sector behind the one reached, and the last one of a run that wasn't destroyed. Objectives: a won run's last.
    expect([r.battles, r.objectives, r.deepest]).toEqual([5 + 5 + 5 + 5 + 3, 3, 5]);
    expect(r.viewed).toBeNull();
    // What it lacked is still to earn, in a real run.
    expect(applyDeed(r, kills({ hovercraft: 10 }), RUN).earned).toEqual(['skirtChaser']);
  });

  it('an entry that says more than a run can is cut to what a run can: no sector reached past its last', () => {
    const r = creditFromOldSaves([], [entry({ outcome: 'destroyed', reached: 9, sectors: 2 })]);
    expect([r.deepest, r.battles]).toEqual([2, 1]);
    expect(isEarned(r, 'deepStrike')).toBe(false);
  });

  describe('what a 0.20 browser has on its first load', () => {
    const open = (r: ServiceRecord) => ({
      hulls: HULLS.filter((hull) => lockFor(r, { hull }) === null),
      directives: DIRECTIVE_IDS.filter((directive) => lockFor(r, { directive }) === null),
      difficulties: DIFFICULTY_IDS.filter((difficulty) => lockFor(r, { difficulty }) === null),
      sectors: SECTOR_MAP.sectorChoices.filter((sectors) => lockFor(r, { sectors }) === null),
    });

    it('never played: the Class II, Decapitation, Easy and Normal, 1 and 3 sectors', () => {
      expect(open(creditFromOldSaves([], []))).toEqual({ hulls: ['class2'], directives: ['decapitation'], difficulties: ['easy', 'normal'], sectors: [1, 3] });
    });

    it('ten discoveries and one won three-sector Hard run: everything but the Strider, the Skimmer, and the two held-back Directives', () => {
      const r = creditFromOldSaves(FIRSTS.slice(0, 10), [wonRun({ sectors: 3, difficulty: 'hard' })]);
      expect(open(r)).toEqual({ hulls: ['class2', 'lance', 'dreadnought', 'carrier'], directives: ['decapitation'], difficulties: ['easy', 'normal', 'hard', 'veryHard'], sectors: [1, 3, 5] });
      expect(r.earned.map((e) => e.id)).toEqual(['firstExtraction', 'objectiveTaken', 'deepStrike', 'directiveComplete', 'fullMeasure', 'longCampaign', 'hardLine', 'hardCampaign', 'decapitation']);
      expect(lockFor(r, { hull: 'skimmer' })!.line).toBe('Locked. Destroy 10 hovercraft: 0 of 10.');
      expect(lockFor(r, { hull: 'strider' })!.line).toBe('Locked. Identify every car of the armored train: 0 of 15.');
      expect(identified(r)).toEqual({ have: 10, of: 51 });
      expect(recordTotals(r)).toEqual({ runsFinished: 1, directivesComplete: 1, destroyed: 0 });
    });

    it('a won one-sector run on Normal: Hard opens, five sectors and the Dreadnought stay locked', () => {
      const r = creditFromOldSaves([], [wonRun({ sectors: 1, difficulty: 'normal' })]);
      expect(open(r)).toEqual({ hulls: ['class2', 'lance', 'carrier'], directives: ['decapitation'], difficulties: ['easy', 'normal', 'hard'], sectors: [1, 3] });
    });

    it('a won three-sector run on Easy: five sectors opens, Hard stays locked', () => {
      const r = creditFromOldSaves([], [wonRun({ sectors: 3, difficulty: 'easy' })]);
      expect(open(r)).toEqual({ hulls: ['class2', 'lance', 'carrier'], directives: ['decapitation'], difficulties: ['easy', 'normal'], sectors: [1, 3, 5] });
    });

    it('only lost runs: First extraction and Deep strike are credited as before, and open nothing', () => {
      const died = creditFromOldSaves(FIRSTS.slice(0, 6), [entry({ reached: 1 }), entry({ reached: 2 }), entry({ reached: 1 })]);
      expect(open(died)).toEqual({ hulls: ['class2'], directives: ['decapitation'], difficulties: ['easy', 'normal'], sectors: [1, 3] });
      expect(died.earned.map((e) => e.id)).toEqual(['firstExtraction']);
      expect(recordTotals(died)).toEqual({ runsFinished: 3, directivesComplete: 0, destroyed: 0 });
      const firstSector = creditFromOldSaves(FIRSTS.slice(0, 6), [entry({ reached: 1 }), entry({ reached: 1 })]);
      expect(firstSector.earned).toEqual([]);
      // A lost run that got to its third sector: Deep strike too, and still no Directive.
      const deep = creditFromOldSaves([], [entry({ reached: 3 })]);
      expect(deep.earned.map((e) => e.id)).toEqual(['firstExtraction', 'deepStrike']);
      expect(open(deep).directives).toEqual(['decapitation']);
    });
  });
});

describe('every lock open (SPEC §9.1 "The secret phrase")', () => {
  /** Every choice any commendation opens or holds back, from the table: a lock added to it is here too. */
  const LOCKED: Unlock[] = COMMENDATION_IDS.flatMap((id) => [COMMENDATIONS[id].authorizes, COMMENDATIONS[id].held].filter((u): u is Unlock => !!u));
  /** Records from nothing earned to everything, with the counts on the way. */
  const RECORDS: ServiceRecord[] = [
    emptyRecord(),
    after([kills({ hovercraft: 4 }), { kind: 'battleWon', mode: 'breach', taken: true }]).record,
    after([won('decapitation', 1, 'normal'), kills({ lightTank: 120 })]).record,
    withEverything(emptyRecord()),
  ];

  it('the table locks something: hulls, Directives, difficulties, a run length, and No extraction', () => {
    expect(LOCKED.length).toBeGreaterThanOrEqual(11);
    for (const kind of ['hull', 'directive', 'difficulty', 'sectors', 'noExtraction']) expect(LOCKED.some((u) => kind in u), kind).toBe(true);
  });

  it('opens every lock in the table, on any record, with every commendation released; with none, each reads as earned', () => {
    for (const record of RECORDS) {
      for (const choice of LOCKED) {
        expect(lockFor(record, choice, COMMENDATION_IDS), JSON.stringify(choice)).toBeNull();
        // Off again: what the record earned, the held-back two locked.
        const earned = lockFor(record, choice);
        const by = COMMENDATION_IDS.find((id) => JSON.stringify(COMMENDATIONS[id].authorizes) === JSON.stringify(choice));
        if (by) expect(earned === null, JSON.stringify(choice)).toBe(isEarned(record, by));
        else expect(earned?.line, JSON.stringify(choice)).toBe('Locked. Not yet authorized.');
      }
    }
  });

  it('awards nothing: the record is the same before and after its locks are read open', () => {
    for (const record of RECORDS) {
      const before = structuredClone(record);
      for (const choice of LOCKED) lockFor(record, choice, COMMENDATION_IDS);
      arsenalOf(record, true);
      resumedArsenal(arsenalOf(record), record, 'class2', true);
      expect(record).toEqual(before);
    }
  });

  it("a new run's depots may sell every weapon a depot sells, and the trials counted stay the record's; off, the record's own", () => {
    const record = { ...emptyRecord(), trials: { railgun: 2 }, authorized: [{ id: 'flakCannon' as WeaponId, run: 1 }] };
    const open = arsenalOf(record, true);
    expect(open.open).toEqual(expect.arrayContaining(Object.keys(DEPOT_WEAPONS)));
    for (const id of TRIAL_IDS) expect(open.open, id).toContain(id);
    expect(open.progress).toEqual({ railgun: 2 });
    expect(arsenalOf(record, false)).toEqual(arsenalOf(record));
    expect(arsenalOf(record).open).not.toContain('railgun');
  });

  describe("a run under way's arsenal, as it is picked up again", () => {
    // A run begun on a record with one trial passed, part way through another, and having passed one of its own.
    const record = { ...emptyRecord(), trials: { flakCannon: 6 }, authorized: [{ id: 'flakCannon' as WeaponId, run: 1 }] };
    const own = TRIAL_IDS.find((id) => id !== 'flakCannon' && id !== 'railgun')!;
    const started = arsenalOf(record);
    const run: Arsenal = { ...started, open: [...started.open, own], progress: { ...started.progress, railgun: 2, [own]: TRIALS[own]!.need } };

    it('opens every trial weapon, and gives back exactly the trials it had once the locks are back', () => {
      const opened = resumedArsenal(run, record, 'class2', true);
      for (const id of TRIAL_IDS) expect(opened.open, id).toContain(id);
      expect(opened.progress).toEqual(run.progress);
      const closed = resumedArsenal(opened, record, 'class2', false);
      expect([...closed.open].sort()).toEqual([...run.open].sort());
      expect(closed.progress).toEqual(run.progress);
      expect(closed.open).not.toContain('railgun');
      // The one it passed itself, and the record's, stay open.
      expect(closed.open).toContain(own);
      expect(closed.open).toContain('flakCannon');
    });

    it("keeps the guns its own hull came with, opened on a record that hasn't that hull", () => {
      const carried = Object.values(CHASSIS.lance.loadout).filter((w) => TRIALS[w]);
      expect(carried.length).toBeGreaterThan(0);
      const lance = { ...run, open: [...new Set([...run.open, ...carried])] };
      expect(lockFor(record, { hull: 'lance' })).not.toBeNull();
      for (const w of carried) expect(resumedArsenal(lance, record, 'lance', false).open).toContain(w);
    });

    it('keeps the ballistic missile launcher on a Skimmer run, which it no longer starts with, and not on another hull’s', () => {
      const skimmer = { ...run, open: [...run.open, 'ballisticMissile' as WeaponId] };
      expect(lockFor(record, { hull: 'skimmer' })).not.toBeNull();
      expect(resumedArsenal(skimmer, record, 'skimmer', false).open).toContain('ballisticMissile');
      expect(resumedArsenal(skimmer, record, 'class2', false).open).not.toContain('ballisticMissile');
    });

    it('the same arsenal back when nothing changes', () => {
      expect(resumedArsenal(run, record, 'class2', false)).toBe(run);
      const opened = resumedArsenal(run, record, 'class2', true);
      expect(resumedArsenal(opened, record, 'class2', true)).toBe(opened);
    });

    it('its next depot sells the trial weapons and lends none; closed again, it sells none of them and lends one', () => {
      const base = { ...newRun(5, 'class2'), arsenal: run };
      const depots = (arsenal: Arsenal) => Array.from({ length: 40 }, (_, key) => openDepot({ ...base, arsenal }, base.behemoth, key + 1, key % 5));
      const opened = depots(resumedArsenal(run, record, 'class2', true));
      expect(opened.some((d) => d.stock.some((i) => TRIAL_IDS.includes(i.weapon) && !run.open.includes(i.weapon)))).toBe(true);
      expect(opened.every((d) => !d.trial)).toBe(true);
      const closed = depots(resumedArsenal(resumedArsenal(run, record, 'class2', true), record, 'class2', false));
      for (const d of closed) for (const i of d.stock) expect(run.open, i.weapon).toContain(i.weapon);
      expect(closed.some((d) => d.trial)).toBe(true);
    });
  });
});
