import { afterEach, describe, expect, it, vi } from 'vitest';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import { DIFFICULTY_IDS, type DifficultyId } from '../../src/content/difficulties';
import { DIRECTIVE_IDS } from '../../src/content/directives';
import { RECOGNITION } from '../../src/content/recognition';
import { SECTOR_MAP } from '../../src/content/tuning';
import { pageSetup } from '../../src/config';
import { RECORD_KEY, RECORD_VERSION, saveRecord, storedRecord } from '../../src/save/record';
import type { StorageLike } from '../../src/save/store';
import { applyDeed, emptyRecord, hasNews, isEarned, lockFor, markViewed, type Deed, type ServiceRecord } from '../../src/sim/record';

/**
 * Commendations credited as the record loads (the user, Dec 27, 2026: "credit commendations on load"):
 * whatever a saved record already proves is earned before the title shows, quietly, with no run.
 */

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

/** A record file as an older build wrote it: these completions, these commendations earned (in run 5), and opened since. */
function olderFile(s: StorageLike, complete: { sectors: number; difficulty: DifficultyId }[], earned: string[]): void {
  s.setItem(
    RECORD_KEY,
    JSON.stringify({
      version: RECORD_VERSION,
      seen: [],
      battles: 3,
      objectives: 3,
      deepest: 3,
      runs: complete.length,
      complete: complete.map((c) => ({ directive: 'decapitation', ...c, runs: 1 })),
      earned: earned.map((id) => ({ id, run: 5 })),
      viewed: { kinds: 0, earned: earned.length, weapons: 0 },
    }),
  );
}

const HULLS = Object.keys(CHASSIS) as ChassisId[];
const locked = (r: ServiceRecord) => [
  ...HULLS.filter((hull) => lockFor(r, { hull })),
  ...DIRECTIVE_IDS.filter((directive) => lockFor(r, { directive })),
  ...DIFFICULTY_IDS.filter((difficulty) => lockFor(r, { difficulty })),
  ...SECTOR_MAP.sectorChoices.filter((sectors) => lockFor(r, { sectors })),
  ...(lockFor(r, { noExtraction: true }) ? ['noExtraction'] : []),
];
const EVERY_LOCK = ['lance', 'strider', 'skimmer', 'dreadnought', 'carrier', 'interdiction', 'breakthrough', 'hard', 'veryHard', 'impossible', 5, 'noExtraction'];
const BEFORE_IMPOSSIBLE = ['directiveComplete', 'fullMeasure', 'longCampaign', 'hardLine', 'hardCampaign', 'decapitation', 'objectiveTaken', 'firstExtraction', 'deepStrike'];

describe('the record loaded (scenes/record.ts): what it proves is credited', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  async function open(search: string, storage: StorageLike) {
    vi.resetModules();
    vi.stubGlobal('localStorage', storage);
    (await import('../../src/scenes/page')).openPage(pageSetup(new URLSearchParams(search)));
    return await import('../../src/scenes/record');
  }

  it('an older record with three sectors won on Very hard loads with Very hard campaign earned and Impossible open, written back once', async () => {
    const s = memory();
    olderFile(s, [{ sectors: 3, difficulty: 'veryHard' }], BEFORE_IMPOSSIBLE);
    s.writes.length = 0;
    const page = await open('', s);
    const r = page.pageRecord();
    expect(r.earned.at(-1)).toEqual({ id: 'veryHardCampaign', run: null });
    expect(r.earned.filter((e) => e.id === 'veryHardCampaign')).toHaveLength(1);
    expect(lockFor(r, { difficulty: 'impossible' })).toBeNull();
    // Quietly: the title's mark says there is something new in the record.
    expect(hasNews(r)).toBe(true);
    // Written back as it loads, so the file holds it too.
    expect(s.writes).toEqual([RECORD_KEY]);
    expect(isEarned(storedRecord(s)!, 'veryHardCampaign')).toBe(true);
  });

  it('the same for an older deed: three sectors won on Hard, and nothing earned, loads with Hard campaign and the rest it proves', async () => {
    const s = memory();
    olderFile(s, [{ sectors: 3, difficulty: 'hard' }], []);
    const r = (await open('', s)).pageRecord();
    expect(r.earned).toEqual(['firstExtraction', 'objectiveTaken', 'deepStrike', 'directiveComplete', 'fullMeasure', 'longCampaign', 'hardLine', 'hardCampaign', 'decapitation'].map((id) => ({ id, run: null })));
    expect(lockFor(r, { difficulty: 'veryHard' })).toBeNull();
    expect(lockFor(r, { difficulty: 'impossible' })).not.toBeNull();
  });

  it('a record that proves nothing new gains nothing, and nothing is written', async () => {
    const s = memory();
    const played = markViewed([{ kind: 'kills', byKind: { lightTank: 3 } } as Deed, { kind: 'sectorReached', sector: 1 } as Deed].reduce((r, d) => applyDeed(r, d, { run: 2 }).record, emptyRecord()));
    saveRecord(played, s);
    s.writes.length = 0;
    expect((await open('', s)).pageRecord()).toEqual(played);
    expect(s.writes).toEqual([]);
  });

  it('loading twice gives the same record, and the second load writes nothing', async () => {
    const s = memory();
    olderFile(s, [{ sectors: 3, difficulty: 'veryHard' }], []);
    const first = (await open('', s)).pageRecord();
    s.writes.length = 0;
    const second = (await open('', s)).pageRecord();
    expect(second).toEqual(first);
    expect(s.writes).toEqual([]);
  });

  it('a practice or bot run proves nothing on load: its deeds were never counted, and its sightings wait for a real deed', async () => {
    const s = memory();
    const train = RECOGNITION.find((g) => g.id === 'train')!.kinds;
    const deeds: Deed[] = [
      { kind: 'battleWon', mode: 'breach', taken: true },
      { kind: 'kills', byKind: { hovercraft: 20 } },
      { kind: 'runEnded', outcome: 'won', directive: 'decapitation', sectors: 3, difficulty: 'veryHard' },
      { kind: 'sighted', kinds: train, difficulty: 'normal' },
    ];
    saveRecord(deeds.reduce((r, d) => applyDeed(r, d, null).record, emptyRecord()), s);
    s.writes.length = 0;
    const r = (await open('', s)).pageRecord();
    expect(r.seen).toEqual([...train]);
    expect(r.earned).toEqual([]);
    expect(locked(r)).toEqual(EVERY_LOCK);
    expect(s.writes).toEqual([]);
  });

  it('?record=fresh is locked whatever the saved record proves, and writes nothing; a commendation taken back stays taken back', async () => {
    const s = memory();
    olderFile(s, [{ sectors: 3, difficulty: 'veryHard' }], []);
    s.writes.length = 0;
    const fresh = (await open('?record=fresh', s)).pageRecord();
    expect(fresh.earned).toEqual([]);
    expect(locked(fresh)).toEqual(EVERY_LOCK);
    const back = (await open('?commend=-veryHardCampaign', s)).pageRecord();
    expect(isEarned(back, 'veryHardCampaign')).toBe(false);
    expect(isEarned(back, 'hardCampaign')).toBe(true);
    expect(s.writes).toEqual([]);
  });
});
