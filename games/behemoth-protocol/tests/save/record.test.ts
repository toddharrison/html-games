import { afterEach, describe, expect, it, vi } from 'vitest';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import { COMMENDATION_IDS, type CommendationId } from '../../src/content/commendations';
import { DIFFICULTY_IDS } from '../../src/content/difficulties';
import { SECTOR_MAP } from '../../src/content/tuning';
import { DIRECTIVE_IDS } from '../../src/content/directives';
import { RECORD_KINDS } from '../../src/content/recognition';
import { DISCOVERIES_KEY, loadDiscoveries, saveDiscoveries } from '../../src/save/discoveries';
import { ENDLESS_KEY, loadEndlessBest, offerEndlessBest } from '../../src/save/endless';
import { eraseSaves, loadLocksOpen, loadRecord, LOCKS_OPEN_KEY, parseRecord, RECORD_KEY, RECORD_VERSION, saveLocksOpen, saveRecord, storedRecord } from '../../src/save/record';
import { loadRun, RUN_SAVE_KEY, saveRun } from '../../src/save/runSave';
import { loadScores, recordScore, SCORES_KEY } from '../../src/save/scores';
import type { StorageLike } from '../../src/save/store';
import { keepSurvivor, loadSurvivors, SURVIVORS_KEY } from '../../src/save/survivors';
import { sampleSurvivors } from '../../src/sim/survivors';
import { applyDeed, creditFromOldSaves, emptyRecord, hasNews, identified, isEarned, killsOf, lockFor, markViewed, recordTotals, type Deed, type ServiceRecord } from '../../src/sim/record';
import { newRun, summarizeRun } from '../../src/sim/run';
import { pageSetup } from '../../src/config';

const MUTE_KEY = 'behemoth-protocol/muted';
const HULLS = Object.keys(CHASSIS) as ChassisId[];

function memory(): StorageLike & { data: Map<string, string>; writes: string[] } {
  const data = new Map<string, string>();
  const writes: string[] = [];
  return {
    data,
    writes,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      writes.push(k);
      data.set(k, v);
    },
    removeItem: (k) => {
      writes.push(k);
      data.delete(k);
    },
  };
}

function after(deeds: readonly Deed[], run: number | null = 7, from: ServiceRecord = emptyRecord()): ServiceRecord {
  return deeds.reduce((r, deed) => applyDeed(r, deed, run === null ? null : { run }).record, from);
}

/** A record with something in every field. */
function played(): ServiceRecord {
  return markViewed(
    after([
      { kind: 'sighted', kinds: ['lightTank', 'hovercraft', 'monolith', 'trainEngine'], difficulty: 'normal' },
      { kind: 'kills', byKind: { lightTank: 12, hovercraft: 10, trainEngine: 1 } },
      { kind: 'battleWon', mode: 'breach', taken: true },
      { kind: 'battleWon', mode: 'intercept', taken: false },
      { kind: 'sectorReached', sector: 3 },
      { kind: 'detonation', kills: 6 },
      { kind: 'runEnded', outcome: 'won', directive: 'decapitation', sectors: 3, difficulty: 'hard' },
      { kind: 'runEnded', outcome: 'destroyed', directive: 'interdiction', sectors: 2, difficulty: 'easy' },
    ]),
  );
}

/** A browser as 0.20 left it: discoveries, a score list with a won run, and no record. */
function oldBrowser() {
  const s = memory();
  saveDiscoveries(['lightTank', 'heavyTank', 'infantry'], s);
  recordScore({ ...summarizeRun({ ...newRun(7), next: 'won' }), difficulty: 'hard' }, s, '2026-12-01');
  return s;
}

/** What is locked on this record, with these commendations released (a page's `releasedLocks`). */
const locked = (r: ServiceRecord, released: readonly CommendationId[] = []) => [
  ...HULLS.filter((hull) => lockFor(r, { hull }, released)),
  ...DIRECTIVE_IDS.filter((directive) => lockFor(r, { directive }, released)),
  ...DIFFICULTY_IDS.filter((difficulty) => lockFor(r, { difficulty }, released)),
  ...SECTOR_MAP.sectorChoices.filter((sectors) => lockFor(r, { sectors }, released)),
  ...(lockFor(r, { noExtraction: true }, released) ? ['noExtraction'] : []),
];
const EVERY_LOCK = ['lance', 'strider', 'skimmer', 'dreadnought', 'carrier', 'interdiction', 'breakthrough', 'hard', 'veryHard', 'impossible', 5, 'noExtraction'];

describe('the service record save', () => {
  it('saves to its own namespaced, versioned key and reads back what it wrote', () => {
    const s = memory();
    expect(RECORD_KEY).toBe('behemoth-protocol/record');
    const r = played();
    saveRecord(r, s);
    expect([...s.data.keys()]).toEqual([RECORD_KEY]);
    expect(JSON.parse(s.data.get(RECORD_KEY)!).version).toBe(RECORD_VERSION);
    expect(loadRecord(s)).toEqual(r);
    expect(storedRecord(s)).toEqual(r);
    expect(parseRecord(s.data.get(RECORD_KEY)!)).toEqual(r);
    // An empty record is a record too.
    const e = memory();
    saveRecord(emptyRecord(), e);
    expect(loadRecord(e)).toEqual(emptyRecord());
  });

  it('a broken or unknown file is no record', () => {
    for (const text of ['not json', '', 'null', '7', '[]', '{}', JSON.stringify({ version: 99, seen: ['lightTank'] })]) expect(parseRecord(text), text).toBeNull();
    const s = memory();
    s.data.set(RECORD_KEY, '{"version":1,"seen":[');
    expect(storedRecord(s)).toBeNull();
    expect(loadRecord(s)).toEqual(emptyRecord());
  });

  it('a missing file in a new browser reads as an empty record, and reading writes nothing', () => {
    const s = memory();
    expect(loadRecord(s)).toEqual(emptyRecord());
    expect(storedRecord(s)).toBeNull();
    expect(s.writes).toEqual([]);
  });

  it('a missing or broken file in a browser that has played is made from its old saves, which are left as they were', () => {
    const s = oldBrowser();
    const before = new Map(s.data);
    s.writes.length = 0;
    const made = loadRecord(s);
    expect(made).toEqual(creditFromOldSaves(loadDiscoveries(s), loadScores(s)));
    expect(made.seen).toEqual(['lightTank', 'heavyTank', 'infantry']);
    expect(isEarned(made, 'directiveComplete')).toBe(true);
    expect(isEarned(made, 'hardLine')).toBe(true);
    expect(recordTotals(made)).toEqual({ runsFinished: 1, directivesComplete: 1, destroyed: 0 });
    s.data.set(RECORD_KEY, 'garbage');
    expect(loadRecord(s)).toEqual(made);
    s.data.delete(RECORD_KEY);
    expect(s.data).toEqual(before);
    // Once it is saved it is the record: a later change to the score list credits nothing more.
    s.writes.length = 0;
    saveRecord(made, s);
    expect(s.writes).toEqual([RECORD_KEY]);
    recordScore({ ...summarizeRun({ ...newRun(8), next: 'won' }), directive: 'breakthrough' }, s, '2026-12-02');
    expect(loadRecord(s)).toEqual(made);
    expect(s.data.get(DISCOVERIES_KEY)).toBe(before.get(DISCOVERIES_KEY));
  });

  it('drops unknown kinds and commendations, and reads a bad count as none', () => {
    const file = {
      version: 1,
      seen: ['lightTank', 'dragon', 'monolith', 'lightTank', 7, 'toString'],
      kills: { lightTank: 4, dragon: 9, heavyTank: -3, infantry: 2.5, hovercraft: '6', toString: 2 },
      battles: 3,
      battlesIn: { breach: 2, picnic: 5, chase: 'x' },
      objectives: -1,
      bestBlast: 'many',
      deepest: 2,
      runs: null,
      complete: [
        { directive: 'decapitation', sectors: 3, difficulty: 'hard', runs: 2 },
        { directive: 'decapitation', sectors: 3, difficulty: 'hard', runs: 9 },
        { directive: 'siege', sectors: 3, difficulty: 'hard', runs: 1 },
        { directive: 'interdiction', sectors: 3, difficulty: 'brutal', runs: 1 },
        { directive: 'interdiction', sectors: 0, difficulty: 'easy', runs: 1 },
        null,
      ],
      // `threatLibrary`: the Strider's commendation as first built, gone since.
      earned: [{ id: 'skirtChaser', run: 12 }, { id: 'medalOfHonor', run: 3 }, { id: 'threatLibrary', run: 4 }, { id: 'skirtChaser', run: 13 }, { id: 'hardLine' }, { id: 'constructor', run: 1 }, 'firstExtraction', null],
      // Field trials: an unknown weapon, one open from the start, and a repeat are dropped.
      trials: { railgun: 2, flakCannon: -1, heavyCannon: 3, raygun: 4 },
      authorized: [{ id: 'swarmPod', run: 12 }, { id: 'swarmPod', run: 13 }, { id: 'heavyCannon', run: 1 }, { id: 'raygun' }, null],
      viewed: { kinds: 40, earned: 1, weapons: 9 },
      erased: 2,
      extra: true,
    };
    expect(parseRecord(JSON.stringify(file))).toEqual({
      seen: ['lightTank', 'monolith'],
      kills: { lightTank: 4 },
      battles: 3,
      battlesIn: { breach: 2 },
      objectives: 0,
      bestBlast: 0,
      deepest: 2,
      runs: 0,
      complete: [{ directive: 'decapitation', sectors: 3, difficulty: 'hard', runs: 2 }],
      earned: [{ id: 'skirtChaser', run: 12 }, { id: 'hardLine', run: null }],
      trials: { railgun: 2 },
      authorized: [{ id: 'swarmPod', run: 12 }],
      viewed: { kinds: 2, earned: 1, weapons: 1 },
      erased: 2,
    });
    // A version 1 file with nothing else in it is an empty record.
    expect(parseRecord('{"version":1}')).toEqual(emptyRecord());
  });

  it("saving merges with what is stored: another tab's progress is never lost", () => {
    const s = memory();
    const base = after([{ kind: 'sighted', kinds: ['lightTank'], difficulty: 'normal' }, { kind: 'kills', byKind: { lightTank: 5 } }]);
    saveRecord(base, s);
    // Two tabs each start from it; each adds its own and saves.
    const one = after([{ kind: 'sighted', kinds: ['heavyTank'], difficulty: 'normal' }, { kind: 'kills', byKind: { hovercraft: 10 } }], 1, base);
    const two = markViewed(after([{ kind: 'sighted', kinds: ['infantry'], difficulty: 'normal' }, { kind: 'battleWon', mode: 'assault', taken: true }, { kind: 'detonation', kills: 5 }], 2, base));
    saveRecord(one, s);
    saveRecord(two, s);
    const both = loadRecord(s);
    expect(both.seen).toEqual(['lightTank', 'heavyTank', 'infantry']);
    expect(both.kills).toEqual({ lightTank: 5, hovercraft: 10 });
    expect([both.battles, both.objectives, both.bestBlast]).toEqual([1, 1, 5]);
    expect(both.earned).toEqual([
      { id: 'skirtChaser', run: 1 },
      { id: 'firstExtraction', run: 2 },
      { id: 'objectiveTaken', run: 2 },
      { id: 'partingGift', run: 2 },
    ]);
    // Saving an older copy over it takes nothing away.
    saveRecord(base, s);
    saveRecord(emptyRecord(), s);
    expect(loadRecord(s)).toEqual(both);
  });

  it('the discoveries save is read only when the record is made: a kind discovered since (first seen at Easy) is not identified, and that save is never rewritten', () => {
    const s = memory();
    saveRecord(after([{ kind: 'sighted', kinds: ['monolith'], difficulty: 'normal' }]), s);
    saveDiscoveries(['lightTank'], s);
    const text = s.data.get(DISCOVERIES_KEY);
    s.writes.length = 0;
    expect(loadRecord(s).seen).toEqual(['monolith']);
    saveRecord(loadRecord(s), s);
    expect(storedRecord(s)!.seen).toEqual(['monolith']);
    expect(s.writes).toEqual([RECORD_KEY]);
    expect(s.data.get(DISCOVERIES_KEY)).toBe(text);
  });

  it('no storage reads as an empty record and never throws', () => {
    expect(loadRecord(null)).toEqual(emptyRecord());
    expect(storedRecord(null)).toBeNull();
    expect(() => saveRecord(played(), null)).not.toThrow();
    expect(eraseSaves(null)).toEqual({ ...emptyRecord(), viewed: { kinds: 0, earned: 0, weapons: 0 }, erased: 1 });
    // Storage that throws (blocked, or full) is no storage.
    const blocked: StorageLike = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('full');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    };
    expect(loadRecord(blocked)).toEqual(emptyRecord());
    expect(() => saveRecord(played(), blocked)).not.toThrow();
    expect(() => eraseSaves(blocked)).not.toThrow();
  });
});

describe('every lock open, kept beside the record (SPEC §9.1 "The secret phrase")', () => {
  it('is a key of its own, true while open and gone while not', () => {
    const s = memory();
    expect(LOCKS_OPEN_KEY).toBe('behemoth-protocol/locksOpen');
    saveLocksOpen(true, s);
    expect(s.data.get(LOCKS_OPEN_KEY)).toBe('true');
    expect(loadLocksOpen(s)).toBe(true);
    saveLocksOpen(false, s);
    expect(s.data.has(LOCKS_OPEN_KEY)).toBe(false);
    expect(loadLocksOpen(s)).toBe(false);
  });

  it('no key (a new browser, or one from before it), a broken one, or no storage reads as closed, and never throws', () => {
    expect(loadLocksOpen(memory())).toBe(false);
    expect(loadLocksOpen(oldBrowser())).toBe(false);
    for (const text of ['not json', '', '1', '"true"', 'false', '{}', '{"open":true}']) {
      const s = memory();
      s.data.set(LOCKS_OPEN_KEY, text);
      expect(loadLocksOpen(s), text).toBe(false);
    }
    expect(loadLocksOpen(null)).toBe(false);
    expect(() => saveLocksOpen(true, null)).not.toThrow();
  });

  it('leaves the record file and the run save as they were, so an older build reads both as before', () => {
    const s = oldBrowser();
    saveRecord(played(), s);
    saveRun(newRun(11), s);
    const before = new Map(s.data);
    saveLocksOpen(true, s);
    saveLocksOpen(false, s);
    saveLocksOpen(true, s);
    expect(new Map([...s.data].filter(([k]) => k !== LOCKS_OPEN_KEY))).toEqual(before);
    expect(JSON.parse(s.data.get(RECORD_KEY)!).version).toBe(RECORD_VERSION);
  });
});

describe('starting over (erasing the record)', () => {
  /** A browser with a record, discoveries, scores, an endless best, survivors, a run under way, and mute set. */
  function fullBrowser() {
    const s = oldBrowser();
    saveRecord(played(), s);
    saveRun(newRun(11), s);
    for (const v of sampleSurvivors(3)) keepSurvivor(v, s);
    offerEndlessBest({ score: 4210, distance: 2100, callsign: 'Belial', hull: 'class2', seed: 11, date: '2026-12-15' }, s);
    saveLocksOpen(true, s);
    s.data.set(MUTE_KEY, '1');
    return s;
  }

  it('empties the record, the discoveries, the score list, the endless best, and the survivors, ends the run under way, and keeps settings', () => {
    const s = fullBrowser();
    expect(loadSurvivors(s)).toHaveLength(3);
    expect(locked(loadRecord(s))).not.toEqual(EVERY_LOCK);
    expect(loadRun(s)).not.toBeNull();
    expect(loadEndlessBest(s)).not.toBeNull();
    const left = eraseSaves(s);
    expect(left).toEqual({ ...emptyRecord(), viewed: { kinds: 0, earned: 0, weapons: 0 }, erased: 1 });
    const r = loadRecord(s);
    expect(r).toEqual(left);
    expect(identified(r).have).toBe(0);
    expect(r.earned).toEqual([]);
    expect(recordTotals(r)).toEqual({ runsFinished: 0, directivesComplete: 0, destroyed: 0 });
    expect(locked(r)).toEqual(EVERY_LOCK);
    expect(lockFor(r, { hull: 'class2' })).toBeNull();
    expect(lockFor(r, { directive: 'decapitation' })).toBeNull();
    // First-sight banners come again, the score list is empty, and there is no run to continue.
    expect(loadDiscoveries(s)).toEqual([]);
    expect(loadScores(s)).toEqual([]);
    expect(loadEndlessBest(s)).toBeNull();
    expect(loadSurvivors(s)).toEqual([]);
    expect(loadRun(s)).toBeNull();
    // Every lock open (SPEC §9.1 "The secret phrase") goes with it.
    expect(loadLocksOpen(s)).toBe(false);
    expect([s.data.has(DISCOVERIES_KEY), s.data.has(SCORES_KEY), s.data.has(ENDLESS_KEY), s.data.has(SURVIVORS_KEY), s.data.has(RUN_SAVE_KEY)]).toEqual([false, false, false, false, false]);
    // What isn't progress stays.
    expect(s.data.get(MUTE_KEY)).toBe('1');
    expect([...s.data.keys()].sort()).toEqual([MUTE_KEY, RECORD_KEY].sort());
  });

  it('stays empty across reloads, and is never credited again from older saves', () => {
    // No record file yet, only what 0.20 left: erased, the record isn't made from them, now or on any later load.
    const s = oldBrowser();
    eraseSaves(s);
    const empty = { ...emptyRecord(), viewed: { kinds: 0, earned: 0, weapons: 0 }, erased: 1 };
    expect(loadRecord(s)).toEqual(empty);
    expect(loadRecord(s)).toEqual(empty);
    // A score list that comes back (a tab still open on an older build ends a run) credits nothing: the record has its file.
    s.data.set(SCORES_KEY, oldBrowser().data.get(SCORES_KEY)!);
    expect(loadRecord(s)).toEqual(empty);
    expect(locked(loadRecord(s))).toEqual(EVERY_LOCK);
    // A kind discovered after the erasure is identified by its sighting at Normal or Hard, not by the discoveries save.
    saveDiscoveries(['hovercraft'], s);
    expect(loadRecord(s)).toEqual(empty);
  });

  it("another tab's copy from before the erasure can't bring it back", () => {
    const s = fullBrowser();
    const stale = loadRecord(s);
    eraseSaves(s);
    saveRecord(stale, s);
    expect(loadRecord(s)).toEqual({ ...emptyRecord(), viewed: { kinds: 0, earned: 0, weapons: 0 }, erased: 1 });
  });

  it('what is done after it is recorded as on any record', () => {
    const s = fullBrowser();
    const start = eraseSaves(s);
    const step = applyDeed(start, { kind: 'kills', byKind: { hovercraft: 10 } }, { run: 31 });
    expect(step.earned).toEqual(['skirtChaser']);
    saveRecord(step.record, s);
    const r = loadRecord(s);
    expect(killsOf(r, 'hovercraft')).toBe(10);
    expect(r.earned).toEqual([{ id: 'skirtChaser', run: 31 }]);
    expect(lockFor(r, { hull: 'skimmer' })).toBeNull();
    expect(hasNews(r)).toBe(true);
    // Erased again, it is empty again.
    expect(eraseSaves(s).erased).toBe(2);
    expect(loadRecord(s).earned).toEqual([]);
  });
});

describe("the page's record (scenes/record.ts)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  /** A page opened at this URL (its setup, handed down as main.ts hands it) over this storage (null: a browser with none). */
  async function open(search: string, storage: StorageLike | null) {
    vi.resetModules();
    vi.stubGlobal('localStorage', storage ?? undefined);
    const setup = pageSetup(new URLSearchParams(search));
    (await import('../../src/scenes/page')).openPage(setup);
    return { ...(await import('../../src/scenes/record')), setup };
  }

  it('is loaded once, and a deed is saved as it is noted', async () => {
    const s = oldBrowser();
    const page = await open('', s);
    expect(page.recordOverridden()).toBe(false);
    const first = page.pageRecord();
    expect(first).toEqual(creditFromOldSaves(['lightTank', 'heavyTank', 'infantry'], loadScores(s)));
    expect(page.pageRecord()).toBe(first);
    // Made from the old saves, it is kept at once: it is made once.
    expect(storedRecord(s)).toEqual(first);
    expect(page.noteDeed({ kind: 'kills', byKind: { hovercraft: 10 } }, { run: 5 })).toEqual(['skirtChaser']);
    expect(killsOf(page.pageRecord(), 'hovercraft')).toBe(10);
    expect(storedRecord(s)).toEqual(page.pageRecord());
    // The next page has it.
    const next = await open('', s);
    expect(next.pageRecord()).toEqual(page.pageRecord());
    expect(next.noteDeed({ kind: 'kills', byKind: { hovercraft: 1 } }, { run: 6 })).toEqual([]);
  });

  it('outside a real run only a sighting is noted, and nothing unchanged is written', async () => {
    const s = memory();
    const page = await open('', s);
    page.pageRecord();
    s.writes.length = 0;
    expect(page.noteDeed({ kind: 'kills', byKind: { hovercraft: 30 } }, null)).toEqual([]);
    expect(page.noteDeed({ kind: 'battleWon', mode: 'intercept', taken: true }, null)).toEqual([]);
    expect(s.writes).toEqual([]);
    expect(page.pageRecord()).toEqual(emptyRecord());
    expect(page.noteDeed({ kind: 'sighted', kinds: ['lightTank'], difficulty: 'normal' }, null)).toEqual([]);
    expect(storedRecord(s)!.seen).toEqual(['lightTank']);
    s.writes.length = 0;
    page.noteDeed({ kind: 'sighted', kinds: ['lightTank'], difficulty: 'normal' }, null);
    expect(s.writes).toEqual([]);
  });

  it("adds to what another tab has saved since the page loaded: neither tab's counts are lost", async () => {
    const s = memory();
    saveRecord(after([{ kind: 'kills', byKind: { hovercraft: 4 } }]), s);
    const page = await open('', s);
    expect(killsOf(page.pageRecord(), 'hovercraft')).toBe(4);
    // Another tab destroys three more and identifies a kind.
    saveRecord(after([{ kind: 'sighted', kinds: ['infantry'], difficulty: 'normal' }, { kind: 'kills', byKind: { hovercraft: 3 } }], 2, storedRecord(s)!), s);
    expect(page.noteDeed({ kind: 'kills', byKind: { hovercraft: 3 } }, { run: 3 })).toEqual(['skirtChaser']);
    expect(killsOf(page.pageRecord(), 'hovercraft')).toBe(10);
    expect(page.pageRecord().seen).toEqual(['infantry']);
    expect(storedRecord(s)).toEqual(page.pageRecord());
  });

  it('opening the record is remembered', async () => {
    const s = memory();
    const page = await open('', s);
    page.noteDeed({ kind: 'sighted', kinds: ['lightTank'], difficulty: 'normal' }, null);
    expect(hasNews(page.pageRecord())).toBe(true);
    page.markRecordViewed();
    expect(hasNews(page.pageRecord())).toBe(false);
    expect(hasNews((await open('', s)).pageRecord())).toBe(false);
  });

  it('a browser with no storage keeps the record for the life of the page', async () => {
    const page = await open('', null);
    expect(page.pageRecord()).toEqual(emptyRecord());
    expect(page.noteDeed({ kind: 'sighted', kinds: ['lightTank'], difficulty: 'normal' }, null)).toEqual([]);
    expect(page.noteDeed({ kind: 'battleWon', mode: 'assault', taken: true }, { run: 1 })).toEqual(['firstExtraction', 'objectiveTaken']);
    page.markRecordViewed();
    expect(page.pageRecord().seen).toEqual(['lightTank']);
    expect(lockFor(page.pageRecord(), { hull: 'lance' })).toBeNull();
    expect(hasNews(page.pageRecord())).toBe(false);
    page.eraseRecord();
    expect(page.pageRecord().earned).toEqual([]);
  });

  it('erasing it empties the page and the browser, and the next deed is recorded as usual', async () => {
    const s = oldBrowser();
    saveRecord(played(), s);
    saveRun(newRun(11), s);
    s.data.set(MUTE_KEY, '1');
    const page = await open('', s);
    expect(page.pageRecord().earned.length).toBeGreaterThan(0);
    page.eraseRecord();
    expect(page.pageRecord()).toEqual({ ...emptyRecord(), viewed: { kinds: 0, earned: 0, weapons: 0 }, erased: 1 });
    expect(locked(page.pageRecord())).toEqual(EVERY_LOCK);
    expect(hasNews(page.pageRecord())).toBe(false);
    expect([loadDiscoveries(s), loadScores(s), loadRun(s)]).toEqual([[], [], null]);
    expect(s.data.get(MUTE_KEY)).toBe('1');
    // Reloaded, it is still empty and locked.
    const next = await open('', s);
    expect(next.pageRecord()).toEqual(page.pageRecord());
    expect(locked(next.pageRecord())).toEqual(EVERY_LOCK);
    expect(next.noteDeed({ kind: 'battleWon', mode: 'assault', taken: false }, { run: 40 })).toEqual(['firstExtraction']);
    expect(storedRecord(s)!.earned).toEqual([{ id: 'firstExtraction', run: 40 }]);
    expect((await open('', s)).pageRecord().battles).toBe(1);
  });

  it("a page open since before another tab erased the record doesn't bring it back", async () => {
    const s = memory();
    saveRecord(played(), s);
    const page = await open('', s);
    expect(page.pageRecord()).toEqual(played());
    eraseSaves(s);
    expect(page.noteDeed({ kind: 'kills', byKind: { lightTank: 1 } }, { run: 50 })).toEqual([]);
    expect(page.pageRecord()).toEqual({ ...emptyRecord(), kills: { lightTank: 1 }, viewed: { kinds: 0, earned: 0, weapons: 0 }, erased: 1 });
    expect(storedRecord(s)).toEqual(page.pageRecord());
  });

  describe('the dev switches', () => {
    it("?record= and ?commend= don't make a practice run: the page keeps the title", async () => {
      const page = await open('?record=all&commend=skirtChaser,-deepStrike', memory());
      expect(page.setup.practice).toBe(false);
      expect(page.setup.values.terrain).toBe(false);
      expect(page.setup.values.record).toBe('all');
      expect(page.setup.values.commend).toEqual({ grant: ['skirtChaser'], revoke: ['deepStrike'] });
      // A practice param beside them still makes one.
      expect((await open('?record=fresh&mode=chase', memory())).setup.practice).toBe(true);
    });

    it('?record=all: everything identified and earned over the saved record, and nothing written', async () => {
      const s = memory();
      saveRecord(after([{ kind: 'kills', byKind: { hovercraft: 4 } }]), s);
      const text = s.data.get(RECORD_KEY);
      s.writes.length = 0;
      const page = await open('?record=all', s);
      expect(page.recordOverridden()).toBe(true);
      const r = page.pageRecord();
      expect(identified(r)).toEqual({ have: RECORD_KINDS.length, of: RECORD_KINDS.length });
      for (const id of COMMENDATION_IDS) expect(isEarned(r, id), id).toBe(true);
      // The held-back Directives too: ?record=all releases both.
      expect(page.releasedLocks()).toEqual(['firstExtraction', 'deepStrike']);
      expect(locked(r, page.releasedLocks())).toEqual([]);
      expect(killsOf(r, 'hovercraft')).toBe(4);
      expect(hasNews(r)).toBe(true);
      // Whatever the page does, the saved record is as it was.
      expect(page.noteDeed({ kind: 'kills', byKind: { hovercraft: 20 } }, { run: 1 })).toEqual([]);
      page.noteDeed({ kind: 'sighted', kinds: ['lightTank'], difficulty: 'normal' }, null);
      page.markRecordViewed();
      expect(hasNews(page.pageRecord())).toBe(false);
      expect(killsOf(page.pageRecord(), 'hovercraft')).toBe(24);
      expect(s.writes).toEqual([]);
      expect(s.data.get(RECORD_KEY)).toBe(text);
    });

    it('?record=fresh: an empty record that fills and earns as a new player would, and nothing written', async () => {
      const s = oldBrowser();
      saveRecord(played(), s);
      s.writes.length = 0;
      const page = await open('?record=fresh', s);
      expect(page.recordOverridden()).toBe(true);
      expect(page.pageRecord()).toEqual(emptyRecord());
      expect(locked(page.pageRecord())).toEqual(EVERY_LOCK);
      expect(page.noteDeed({ kind: 'battleWon', mode: 'assault', taken: false }, { run: 9 })).toEqual(['firstExtraction']);
      // Earned in play, it opens nothing: Interdiction is held back.
      expect(page.releasedLocks()).toEqual([]);
      expect(lockFor(page.pageRecord(), { directive: 'interdiction' }, page.releasedLocks())!.line).toBe('Locked. Not yet authorized.');
      expect(s.writes).toEqual([]);
      expect(storedRecord(s)).toEqual(played());
    });

    it('?commend= grants and takes back over the saved record; one taken back is not earned again on that page', async () => {
      const s = memory();
      const saved = after([{ kind: 'battleWon', mode: 'assault', taken: false }]);
      saveRecord(saved, s);
      s.writes.length = 0;
      const page = await open('?commend=skirtChaser,-firstExtraction,nonsense', s);
      expect(page.recordOverridden()).toBe(true);
      expect(page.pageRecord().earned).toEqual([{ id: 'skirtChaser', run: null }]);
      expect(lockFor(page.pageRecord(), { hull: 'skimmer' })).toBeNull();
      expect(lockFor(page.pageRecord(), { directive: 'interdiction' }, page.releasedLocks())!.line).toBe('Locked. Not yet authorized.');
      // Its deed still holds (a battle was won), but it stays taken back while other deeds are earned.
      expect(page.noteDeed({ kind: 'battleWon', mode: 'breach', taken: true }, { run: 2 })).toEqual(['objectiveTaken']);
      expect(isEarned(page.pageRecord(), 'firstExtraction')).toBe(false);
      expect(s.writes).toEqual([]);
      expect(storedRecord(s)).toEqual(saved);
      // Over ?record= too.
      const fresh = await open('?record=fresh&commend=trainspotter', s);
      expect(fresh.pageRecord().earned).toEqual([{ id: 'trainspotter', run: null }]);
      // The old id is no commendation.
      expect((await open('?commend=threatLibrary', s)).recordOverridden()).toBe(false);
      const all = await open('?record=all&commend=-skirtChaser', s);
      expect(locked(all.pageRecord(), all.releasedLocks())).toEqual(['skimmer']);
      // Granting a held-back Directive's commendation releases that Directive alone; taking it back holds it again.
      const one = await open('?commend=firstExtraction', s);
      expect(one.releasedLocks()).toEqual(['firstExtraction']);
      expect(locked(one.pageRecord(), one.releasedLocks()).filter((c) => c === 'interdiction' || c === 'breakthrough')).toEqual(['breakthrough']);
      expect((await open('?record=all&commend=-deepStrike', s)).releasedLocks()).toEqual(['firstExtraction']);
      // A URL that names no known commendation switches nothing.
      expect((await open('?commend=nonsense', s)).recordOverridden()).toBe(false);
    });

    it('setCommendation grants and takes back for the life of the page, and from then on nothing is saved', async () => {
      const s = memory();
      const page = await open('', s);
      page.noteDeed({ kind: 'sighted', kinds: ['lightTank'], difficulty: 'normal' }, null);
      s.writes.length = 0;
      page.setCommendation('longCampaign', true);
      expect(page.recordOverridden()).toBe(true);
      // The console's grant of a held-back Directive's commendation releases it; taking it back holds it again.
      page.setCommendation('deepStrike', true);
      expect(page.releasedLocks()).toEqual(['deepStrike']);
      page.setCommendation('deepStrike', false);
      expect(page.releasedLocks()).toEqual([]);
      expect(lockFor(page.pageRecord(), { sectors: 5 })).toBeNull();
      page.setCommendation('longCampaign', false);
      expect(lockFor(page.pageRecord(), { sectors: 5 })).not.toBeNull();
      expect(page.noteDeed({ kind: 'runEnded', outcome: 'won', directive: 'decapitation', sectors: 3, difficulty: 'hard' }, { run: 4 })).toEqual(['directiveComplete', 'fullMeasure', 'hardLine', 'hardCampaign', 'decapitation']);
      expect(lockFor(page.pageRecord(), { hull: 'dreadnought' })).toBeNull();
      // Granted again, it can be had again.
      page.setCommendation('longCampaign', true);
      expect(isEarned(page.pageRecord(), 'longCampaign')).toBe(true);
      expect(s.writes).toEqual([]);
      expect(storedRecord(s)!.earned).toEqual([]);
    });

    it("erasing with a switch on empties the page's record only: nothing saved is touched, and a reload has it back", async () => {
      const s = oldBrowser();
      saveRecord(played(), s);
      saveRun(newRun(11), s);
      for (const v of sampleSurvivors(2)) keepSurvivor(v, s);
      const before = new Map(s.data);
      s.writes.length = 0;
      const page = await open('?record=all', s);
      page.eraseRecord();
      expect(loadSurvivors(s)).toEqual([...sampleSurvivors(2)].reverse());
      expect(page.pageRecord().seen).toEqual([]);
      expect(page.pageRecord().earned).toEqual([]);
      expect(locked(page.pageRecord(), page.releasedLocks())).toEqual(EVERY_LOCK);
      expect(page.recordOverridden()).toBe(true);
      // It fills again as an erased record would, still unsaved.
      expect(page.noteDeed({ kind: 'battleWon', mode: 'assault', taken: false }, { run: 3 })).toEqual(['firstExtraction']);
      expect(s.writes).toEqual([]);
      expect(s.data).toEqual(before);
      expect(loadRun(s)).not.toBeNull();
      expect(loadScores(s)).toHaveLength(1);
      const again = await open('?record=all', s);
      expect(locked(again.pageRecord(), again.releasedLocks())).toEqual([]);
      expect((await open('', s)).pageRecord()).toEqual(loadRecord(s));
    });
  });
});

describe('every lock open on the page (scenes/record.ts, SPEC §9.1 "The secret phrase")', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  async function open(search: string, storage: StorageLike | null) {
    vi.resetModules();
    vi.stubGlobal('localStorage', storage ?? undefined);
    const setup = pageSetup(new URLSearchParams(search));
    (await import('../../src/scenes/page')).openPage(setup);
    return { ...(await import('../../src/scenes/record')), setup };
  }

  it('opens every lock and awards nothing: the record, its file, and the run save stay as they were; it is kept for the next visit, and closed again the same way', async () => {
    const s = oldBrowser();
    saveRecord(played(), s);
    saveRun(newRun(11), s);
    const page = await open('', s);
    expect(page.locksOpen()).toBe(false);
    const earned = locked(page.pageRecord(), page.releasedLocks());
    expect(earned.length).toBeGreaterThan(0);
    const record = structuredClone(page.pageRecord());
    const stored = new Map(s.data);
    s.writes.length = 0;
    page.setLocksOpen(true);
    expect(page.releasedLocks()).toEqual(COMMENDATION_IDS);
    expect(locked(page.pageRecord(), page.releasedLocks())).toEqual([]);
    // Commendations, counts, kinds identified, trials, and weapons authorized: as earned.
    expect(page.pageRecord()).toEqual(record);
    expect(s.writes).toEqual([LOCKS_OPEN_KEY]);
    expect(new Map([...s.data].filter(([k]) => k !== LOCKS_OPEN_KEY))).toEqual(stored);
    // The next visit has it open.
    const next = await open('', s);
    expect(next.locksOpen()).toBe(true);
    expect(locked(next.pageRecord(), next.releasedLocks())).toEqual([]);
    expect(next.pageRecord()).toEqual(record);
    next.setLocksOpen(false);
    expect(locked(next.pageRecord(), next.releasedLocks())).toEqual(earned);
    expect(s.data.has(LOCKS_OPEN_KEY)).toBe(false);
    expect((await open('', s)).locksOpen()).toBe(false);
  });

  it('?locks=open and ?locks=earned set it for the page whatever the browser keeps, which is neither read nor written; neither makes a practice run', async () => {
    const s = memory();
    saveLocksOpen(true, s);
    s.writes.length = 0;
    const earned = await open('?locks=earned', s);
    expect(earned.setup.practice).toBe(false);
    expect(earned.locksOpen()).toBe(false);
    expect(earned.releasedLocks()).toEqual([]);
    earned.setLocksOpen(true);
    expect(earned.locksOpen()).toBe(true);
    earned.setLocksOpen(false);
    const forced = await open('?locks=open', memory());
    expect(forced.locksOpen()).toBe(true);
    expect(forced.releasedLocks()).toEqual(COMMENDATION_IDS);
    // (The page made the browser its record file from its old saves, as any first page does.)
    expect(s.writes.filter((k) => k === LOCKS_OPEN_KEY)).toEqual([]);
    expect(loadLocksOpen(s)).toBe(true);
    expect((await open('?locks=sideways', s)).setup.values.locks).toBeUndefined();
  });

  it('erasing the record closes it, on the page and in the browser; with a record dev switch on, on the page only', async () => {
    const s = oldBrowser();
    saveLocksOpen(true, s);
    const page = await open('', s);
    expect(page.locksOpen()).toBe(true);
    page.eraseRecord();
    expect(page.locksOpen()).toBe(false);
    expect(page.releasedLocks()).toEqual([]);
    expect(loadLocksOpen(s)).toBe(false);
    expect((await open('', s)).locksOpen()).toBe(false);
    // A dev switch's erase touches nothing saved.
    saveLocksOpen(true, s);
    const switched = await open('?record=all', s);
    switched.eraseRecord();
    expect(switched.locksOpen()).toBe(false);
    expect(loadLocksOpen(s)).toBe(true);
  });

  it('a browser with no storage has it closed, and keeps it for the life of the page once typed', async () => {
    const page = await open('', null);
    expect(page.locksOpen()).toBe(false);
    page.setLocksOpen(true);
    expect(page.locksOpen()).toBe(true);
    expect(locked(page.pageRecord(), page.releasedLocks())).toEqual([]);
  });
});
