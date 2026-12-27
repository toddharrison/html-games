import { describe, expect, it } from 'vitest';
import { COMMENDATION_IDS, COMMENDATIONS } from '../../src/content/commendations';
import { DIFFICULTIES, DIFFICULTY_IDS, difficultyBrief, type DifficultyId } from '../../src/content/difficulties';
import type { DirectiveId } from '../../src/content/directives';
import { isPractice, loadoutFrom } from '../../src/config';
import { selectOptions } from '../../src/dev/scenario';
import { paramDef, paramValue, paramValues } from '../../src/params';
import { parseRecord, RECORD_VERSION } from '../../src/save/record';
import { parseRun, serializeRun } from '../../src/save/runSave';
import { parseScores, SCORES_VERSION } from '../../src/save/scores';
import { practiceRun } from '../../src/sim/practice';
import { applyDeed, creditFromOldSaves, emptyRecord, isEarned, lockFor, withCommendation, type Deed, type ServiceRecord } from '../../src/sim/record';
import { battleThreat, currentBattle, enterMapNode, newRun, salvageGain, salvageScale, type RunState } from '../../src/sim/run';
import type { ScoreEntry } from '../../src/sim/scores';
import { objectiveNode, reachable } from '../../src/sim/sectorMap';

/** Impossible (SPEC §3 "Difficulty", §9.1, §15 "Impossible (Dec 27)", §16 Q106): the fifth difficulty, opened by Very hard. */

const RUN = { run: 41 };
const LOCK_LINE = 'Locked. Complete a Directive of three sectors or more on Very hard or harder.';

/** A run on `difficulty`, standing at the first battle reachable `steps` nodes in. */
function runAt(difficulty: DifficultyId, seed = 3, steps = 1): RunState {
  let run = newRun(seed, 'class2', [], {}, [], undefined, undefined, difficulty);
  for (let i = 0; i < steps; i++) run = enterMapNode(run, reachable(run.map, run.at ?? null)[0]!);
  return run;
}

const won = (directive: DirectiveId, sectors: number, difficulty: DifficultyId): Deed => ({ kind: 'runEnded', outcome: 'won', directive, sectors, difficulty });

function after(deeds: readonly Deed[], from: ServiceRecord = emptyRecord()): { record: ServiceRecord; earned: string[] } {
  let record = from;
  const earned: string[] = [];
  for (const deed of deeds) {
    const step = applyDeed(record, deed, RUN);
    record = step.record;
    earned.push(...step.earned);
  }
  return { record, earned };
}

describe('Impossible in the table', () => {
  it('is the fifth difficulty, listed last: Hard with 35% more threat and Hard’s salvage', () => {
    expect(DIFFICULTY_IDS).toEqual(['easy', 'normal', 'hard', 'veryHard', 'impossible']);
    expect(DIFFICULTIES.impossible).toEqual({ id: 'impossible', name: 'Impossible', salvage: 1, threat: 1.35, finalMode: true });
    expect(difficultyBrief('impossible')).toBe('defenders +35%');
  });

  it('leaves Easy to Very hard as they were: their numbers and their lines', () => {
    expect(DIFFICULTIES.easy).toEqual({ id: 'easy', name: 'Easy', salvage: 1.25, threat: 0.85, finalMode: false });
    expect(DIFFICULTIES.normal).toEqual({ id: 'normal', name: 'Normal', salvage: 1.125, threat: 0.925, finalMode: true });
    expect(DIFFICULTIES.hard).toEqual({ id: 'hard', name: 'Hard', salvage: 1, threat: 1, finalMode: true });
    expect(DIFFICULTIES.veryHard).toEqual({ id: 'veryHard', name: 'Very hard', salvage: 1, threat: 1.15, finalMode: true });
    expect(DIFFICULTY_IDS.slice(0, 4)).toEqual(['easy', 'normal', 'hard', 'veryHard']);
    expect(['easy', 'normal', 'hard', 'veryHard'].map((d) => difficultyBrief(d as DifficultyId))).toEqual([
      'defenders -15%, salvage +25%',
      'defenders -7.5%, salvage +12.5%',
      'the enemy at full strength, salvage at its bare worth',
      'defenders +15%',
    ]);
  });
});

describe('a run on Impossible', () => {
  it('meets 1.35 times Hard’s threat at the same node, and is paid Hard’s salvage', () => {
    for (const seed of [3, 4, 5, 6]) {
      for (const steps of [1, 2, 3]) {
        const hard = runAt('hard', seed, steps);
        const run = runAt('impossible', seed, steps);
        expect(currentBattle(run)).toEqual(currentBattle(hard));
        expect(battleThreat(run)).toBeCloseTo(battleThreat(hard) * 1.35, 10);
        expect(salvageScale(run)).toBe(salvageScale(hard));
        expect(salvageGain(run, 25)).toBe(25);
        expect(salvageGain(run, 137)).toBe(salvageGain(hard, 137));
      }
    }
  });

  it('gives Easy to Very hard the threat and salvage they gave at the same node', () => {
    const was: Record<Exclude<DifficultyId, 'impossible'>, { threat: number; salvage: number }> = {
      easy: { threat: 0.85, salvage: 1.25 },
      normal: { threat: 0.925, salvage: 1.125 },
      hard: { threat: 1, salvage: 1 },
      veryHard: { threat: 1.15, salvage: 1 },
    };
    for (const seed of [3, 4, 5]) {
      for (const steps of [1, 2, 3]) {
        const node = currentBattle(runAt('hard', seed, steps)).threat;
        for (const [d, { threat, salvage }] of Object.entries(was) as [DifficultyId, { threat: number; salvage: number }][]) {
          const run = runAt(d, seed, steps);
          expect(battleThreat(run), `${d} ${seed} ${steps}`).toBe(node * threat);
          expect(salvageScale(run)).toBe(salvage);
        }
      }
    }
  });

  it('meets the Monolith at the end of Decapitation, as on Normal and harder', () => {
    for (const sectors of [1, 3, 5]) {
      const run = newRun(6, 'class2', [], {}, [], undefined, 'decapitation', 'impossible', sectors);
      expect(objectiveNode(run.map, sectors - 1)!.battle!.mode).toBe('pursuit');
      // The same map as Hard's, node for node.
      expect(run.map).toEqual(newRun(6, 'class2', [], {}, [], undefined, 'decapitation', 'hard', sectors).map);
    }
  });

  it('identifies what it sights, in a real run or not', () => {
    for (const real of [RUN, null]) {
      const r = applyDeed(emptyRecord(), { kind: 'sighted', kinds: ['hovercraft', 'trainEngine'], difficulty: 'impossible' }, real).record;
      expect(r.seen).toEqual(['hovercraft', 'trainEngine']);
    }
  });

  it('saved, loads as it was; and its score is kept', () => {
    const run = runAt('impossible', 9, 1);
    const back = parseRun(serializeRun(run));
    expect(back).toEqual(run);
    expect(back!.difficulty).toBe('impossible');
    const entry: ScoreEntry = { callsign: 'Abaddon', score: 1234, outcome: 'won', reached: 3, sectors: 3, directive: 'decapitation', difficulty: 'impossible', seed: 9, date: '2026-12-27' };
    expect(parseScores(JSON.stringify({ version: SCORES_VERSION, scores: [entry] }))).toEqual([entry]);
  });
});

describe('the lock: Very hard campaign', () => {
  it('is locked on a fresh record, and on one with only Hard campaign, with its deed as the line', () => {
    expect(lockFor(emptyRecord(), { difficulty: 'impossible' })).toEqual({ commendation: 'veryHardCampaign', line: LOCK_LINE });
    const hardCampaign = withCommendation(emptyRecord(), 'hardCampaign', true);
    expect(lockFor(hardCampaign, { difficulty: 'veryHard' })).toBeNull();
    expect(lockFor(hardCampaign, { difficulty: 'impossible' })).toEqual({ commendation: 'veryHardCampaign', line: LOCK_LINE });
    // Earned by play, too: a three-sector Directive on Hard opens Very hard and not Impossible.
    const onHard = after([won('decapitation', 3, 'hard')]);
    expect(onHard.earned).toContain('hardCampaign');
    expect(onHard.earned).not.toContain('veryHardCampaign');
    expect(lockFor(onHard.record, { difficulty: 'impossible' })?.commendation).toBe('veryHardCampaign');
  });

  it('is earned by a Directive of three sectors or more complete on Very hard, and opens Impossible', () => {
    for (const sectors of [3, 5]) {
      const { record, earned } = after([won('decapitation', sectors, 'veryHard')]);
      expect(earned).toContain('veryHardCampaign');
      expect(lockFor(record, { difficulty: 'impossible' })).toBeNull();
    }
    expect(COMMENDATIONS.veryHardCampaign).toEqual({
      id: 'veryHardCampaign',
      name: 'Very hard campaign',
      deed: 'Complete a Directive of three sectors or more on Very hard or harder',
      authorizes: { difficulty: 'impossible' },
      goal: { counts: 'directives', need: 1, minSectors: 3, minDifficulty: 'veryHard' },
    });
    // Listed after Hard campaign.
    expect(COMMENDATION_IDS.indexOf('veryHardCampaign')).toBe(COMMENDATION_IDS.indexOf('hardCampaign') + 1);
  });

  it('is not earned by one sector on Very hard, nor by three on Hard', () => {
    const short = after([won('decapitation', 1, 'veryHard'), won('decapitation', 2, 'veryHard'), won('decapitation', 5, 'hard')]);
    expect(short.earned).not.toContain('veryHardCampaign');
    expect(lockFor(short.record, { difficulty: 'impossible' })).not.toBeNull();
  });

  it('is earned by three sectors on Impossible, with every deed that asks for a difficulty', () => {
    const { record, earned } = after([won('decapitation', 3, 'impossible')]);
    expect(earned).toEqual(['directiveComplete', 'fullMeasure', 'longCampaign', 'hardLine', 'hardCampaign', 'veryHardCampaign', 'decapitation']);
    expect(lockFor(record, { difficulty: 'impossible' })).toBeNull();
  });

  it('meets a deed that asks for Hard on Impossible', () => {
    const { record, earned } = after([won('decapitation', 1, 'impossible')]);
    expect(earned).toEqual(['directiveComplete', 'fullMeasure', 'hardLine', 'decapitation']);
    expect(isEarned(record, 'hardLine')).toBe(true);
    expect(lockFor(record, { hull: 'dreadnought' })).toBeNull();
  });

  it('opens to the secret phrase (every commendation released), awarding nothing', () => {
    expect(lockFor(emptyRecord(), { difficulty: 'impossible' }, COMMENDATION_IDS)).toBeNull();
    expect(lockFor(emptyRecord(), { difficulty: 'impossible' }, [])).not.toBeNull();
  });

  it('is credited from the old saves as the others are: a score list with three sectors won on Very hard earns it', () => {
    const entry = (sectors: number, difficulty: DifficultyId): ScoreEntry => ({ callsign: 'Abaddon', score: 1000, outcome: 'won', reached: sectors, sectors, directive: 'decapitation', difficulty, seed: 1, date: '2026-12-01' });
    expect(isEarned(creditFromOldSaves([], [entry(3, 'veryHard')]), 'veryHardCampaign')).toBe(true);
    expect(isEarned(creditFromOldSaves([], [entry(3, 'impossible')]), 'veryHardCampaign')).toBe(true);
    expect(isEarned(creditFromOldSaves([], [entry(1, 'veryHard'), entry(5, 'hard')]), 'veryHardCampaign')).toBe(false);
  });

  it('a record file from before it, that already holds three sectors won on Very hard, earns it at the next real deed (the page credits it as it loads first: tests/save/recordLoad.test.ts)', () => {
    const file = {
      version: RECORD_VERSION,
      seen: [],
      complete: [{ directive: 'decapitation', sectors: 3, difficulty: 'veryHard', runs: 1 }],
      earned: ['directiveComplete', 'fullMeasure', 'longCampaign', 'hardLine', 'hardCampaign', 'decapitation'].map((id) => ({ id, run: 5 })),
    };
    const old = parseRecord(JSON.stringify(file))!;
    expect(isEarned(old, 'veryHardCampaign')).toBe(false);
    expect(lockFor(old, { difficulty: 'impossible' })).not.toBeNull();
    expect(applyDeed(old, { kind: 'sectorReached', sector: 1 }, null).earned).toEqual([]);
    const next = applyDeed(old, { kind: 'sectorReached', sector: 1 }, RUN);
    expect(next.earned).toEqual(['veryHardCampaign']);
    expect(lockFor(next.record, { difficulty: 'impossible' })).toBeNull();
    // And a completion on Impossible is read back from a record file.
    const onImpossible = parseRecord(JSON.stringify({ ...file, complete: [{ directive: 'decapitation', sectors: 3, difficulty: 'impossible', runs: 2 }] }))!;
    expect(onImpossible.complete).toEqual([{ directive: 'decapitation', sectors: 3, difficulty: 'impossible', runs: 2 }]);
  });
});

describe('Impossible from the mission builder and the address', () => {
  it('is offered by the builder’s Difficulty and read from ?difficulty=impossible, making a practice run on it', () => {
    const input = paramDef('difficulty')!.input;
    if (input.kind !== 'select') throw new Error('?difficulty is not a select');
    expect(selectOptions(input).map(([v]) => v)).toContain('impossible');
    const p = new URLSearchParams('difficulty=impossible&sectors=3');
    expect(paramValue('difficulty', p)).toBe('impossible');
    expect(isPractice(p)).toBe(true);
    // Locked on this record, and the address goes round the lock.
    expect(lockFor(emptyRecord(), { difficulty: 'impossible' })).not.toBeNull();
    const run = practiceRun(3, loadoutFrom(paramValues(p)), { difficulty: paramValue('difficulty', p), sectors: paramValue('sectors', p) });
    expect([run.difficulty, run.map.sectors.length]).toEqual(['impossible', 3]);
  });
});
