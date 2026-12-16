import { describe, expect, it, vi } from 'vitest';
import { CHASSIS } from '../../src/content/chassis';
import { DIFFICULTIES, DIFFICULTY_IDS } from '../../src/content/difficulties';
import { SECTOR_MAP } from '../../src/content/tuning';
import { DIRECTIVE_IDS, DIRECTIVES, NO_EXTRACTION } from '../../src/content/directives';
import { difficultyFromUrl, directiveFromUrl, loadoutFromUrl, sectorsFromUrl } from '../../src/config';
import { PARAM_DEFS } from '../../src/params';
import { endlessSummary, HULL_CHOICES, NO_EXTRACTION_ENTRY, SETUP_ENTRIES, setupCursor, setupHint, setupSummary, startRefusal, type SetupKey } from '../../src/scenes/TitleScene';
import { practiceRun } from '../../src/sim/practice';
import { emptyRecord, lockFor, withCommendation, withEverything } from '../../src/sim/record';
import { setDevice } from '../../src/input/gamepad';
import { wrapText } from '../../src/render/textLayout';
import { checkpoint, enterNode, startEndless } from '../../src/scenes/flow';
import { setCommendation } from '../../src/scenes/record';
import { TitleScene } from '../../src/scenes/TitleScene';
import { newRun, type RunState } from '../../src/sim/run';

/** The title's run setup (SPEC §10, §5.5): what of the hull choice is text and order, not drawing. */

vi.mock('phaser', () => ({ default: { Scene: class {}, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 } } }));
// What rolling out starts, watched (the title's own decisions are what is tested).
vi.mock('../../src/scenes/flow', () => ({ startEndless: vi.fn(), checkpoint: vi.fn(), enterNode: vi.fn(), randomSeed: () => 42 }));

describe('the run setup’s hull choice', () => {
  it('lists all six hulls, the Class II first (the one it opens on)', () => {
    expect(HULL_CHOICES).toEqual(['class2', 'lance', 'strider', 'skimmer', 'dreadnought', 'carrier']);
    expect(HULL_CHOICES[0]).toBe('class2');
  });

  it('gives every hull a line of its own, a line or two long on the narrowest screen', () => {
    const lines = HULL_CHOICES.map((id) => CHASSIS[id].blurb);
    expect(new Set(lines).size).toBe(HULL_CHOICES.length);
    // 480 wide less the margins, at 4 px a character: two lines' worth.
    for (const line of lines) expect(line.length).toBeLessThanOrEqual(2 * 116);
  });

  it('names the hull chosen in the summary, with the difficulty and the length', () => {
    for (const id of HULL_CHOICES) {
      for (const d of DIFFICULTY_IDS) {
        for (const n of SECTOR_MAP.sectorChoices) {
          const s = setupSummary(id, d, n);
          expect(s.startsWith(`${CHASSIS[id].name}.  ${DIFFICULTIES[d].name}: `)).toBe(true);
          expect(s).toContain(`${n} sector`);
        }
      }
    }
    expect(setupSummary('dreadnought', 'normal', 3)).toMatch(/^Dreadnought\. {2}Normal: .*\. {2}3 sectors: the standard run\.$/);
  });
});

describe('locks in the run setup (SPEC §9.1)', () => {
  it('starts an empty record only on the Class II and Decapitation', () => {
    for (const hull of HULL_CHOICES) {
      for (const directive of DIRECTIVE_IDS) {
        const refused = startRefusal(emptyRecord(), { hull, directive, difficulty: 'normal', sectors: 3 }, false);
        if (hull === 'class2' && directive === 'decapitation') expect(refused).toBeNull();
        else expect(refused).toMatch(/^Locked\. .+\.$/);
      }
    }
  });

  it("refuses a locked hull and a locked Directive with the deed's line, the hull's first", () => {
    expect(startRefusal(emptyRecord(), { hull: 'lance', directive: 'decapitation', difficulty: 'normal', sectors: 3 }, false)).toBe("Locked. Take a sector's objective.");
    expect(startRefusal(emptyRecord(), { hull: 'skimmer', directive: 'decapitation', difficulty: 'normal', sectors: 3 }, false)).toBe('Locked. Destroy 10 hovercraft: 0 of 10.');
    expect(startRefusal({ ...emptyRecord(), kills: { hovercraft: 4 } }, { hull: 'skimmer', directive: 'decapitation', difficulty: 'normal', sectors: 3 }, false)).toBe('Locked. Destroy 10 hovercraft: 4 of 10.');
    expect(startRefusal(emptyRecord(), { hull: 'class2', directive: 'interdiction', difficulty: 'normal', sectors: 3 }, false)).toBe('Locked. Not yet authorized.');
    expect(startRefusal(emptyRecord(), { hull: 'lance', directive: 'breakthrough', difficulty: 'normal', sectors: 3 }, false)).toBe("Locked. Take a sector's objective.");
  });

  it('refuses the held-back Directives whatever is earned, unless a dev switch released them', () => {
    const all = withEverything(emptyRecord());
    expect(startRefusal(all, { hull: 'class2', directive: 'interdiction', difficulty: 'normal', sectors: 3 }, false)).toBe('Locked. Not yet authorized.');
    expect(startRefusal(all, { hull: 'class2', directive: 'breakthrough', difficulty: 'normal', sectors: 3 }, false)).toBe('Locked. Not yet authorized.');
    expect(startRefusal(all, { hull: 'class2', directive: 'interdiction', difficulty: 'normal', sectors: 3 }, false, ['firstExtraction'])).toBeNull();
    expect(startRefusal(all, { hull: 'class2', directive: 'breakthrough', difficulty: 'normal', sectors: 3 }, false, ['firstExtraction'])).toBe('Locked. Not yet authorized.');
    // A bot is never refused.
    expect(startRefusal(emptyRecord(), { hull: 'class2', directive: 'breakthrough', difficulty: 'normal', sectors: 3 }, true)).toBeNull();
  });

  it('allows one once its commendation is earned', () => {
    expect(startRefusal(withCommendation(emptyRecord(), 'objectiveTaken', true), { hull: 'lance', directive: 'decapitation', difficulty: 'normal', sectors: 3 }, false)).toBeNull();
    // The hull open, the Directive not: still refused, for the Directive.
    expect(startRefusal(withCommendation(emptyRecord(), 'objectiveTaken', true), { hull: 'lance', directive: 'breakthrough', difficulty: 'normal', sectors: 3 }, false)).toBe('Locked. Not yet authorized.');
    // Everything earned, and the held-back two released (as ?record=all does): every start allowed.
    for (const hull of HULL_CHOICES) for (const directive of DIRECTIVE_IDS) expect(startRefusal(withEverything(emptyRecord()), { hull, directive, difficulty: 'normal', sectors: 3 }, false, ['firstExtraction', 'deepStrike'])).toBeNull();
  });

  it('locks Hard on an empty record and refuses a start on it; Easy and Normal are open; Full measure opens Hard', () => {
    expect(startRefusal(emptyRecord(), { hull: 'class2', directive: 'decapitation', difficulty: 'hard', sectors: 3 }, false)).toBe('Locked. Complete a Directive on Normal or harder.');
    expect(startRefusal(emptyRecord(), { hull: 'class2', directive: 'decapitation', difficulty: 'easy', sectors: 3 }, false)).toBeNull();
    expect(startRefusal(emptyRecord(), { hull: 'class2', directive: 'decapitation', difficulty: 'normal', sectors: 3 }, false)).toBeNull();
    // The hull's lock first, then the Directive's, then the difficulty's.
    expect(startRefusal(emptyRecord(), { hull: 'lance', directive: 'interdiction', difficulty: 'hard', sectors: 3 }, false)).toBe("Locked. Take a sector's objective.");
    expect(startRefusal(emptyRecord(), { hull: 'class2', directive: 'interdiction', difficulty: 'hard', sectors: 3 }, false)).toBe('Locked. Not yet authorized.');
    expect(startRefusal(withCommendation(emptyRecord(), 'fullMeasure', true), { hull: 'class2', directive: 'decapitation', difficulty: 'hard', sectors: 3 }, false)).toBeNull();
    expect(startRefusal(emptyRecord(), { hull: 'class2', directive: 'decapitation', difficulty: 'hard', sectors: 3 }, true)).toBeNull();
  });

  it('locks Very hard on an empty record and refuses a start on it; Hard campaign opens it, and Hard does not', () => {
    const at = { hull: 'class2' as const, directive: 'decapitation' as const, difficulty: 'veryHard' as const, sectors: 3 };
    expect(startRefusal(emptyRecord(), at, false)).toBe('Locked. Complete a Directive of three sectors or more on Hard or harder.');
    expect(startRefusal(withCommendation(emptyRecord(), 'fullMeasure', true), at, false)).toBe('Locked. Complete a Directive of three sectors or more on Hard or harder.');
    expect(startRefusal(withCommendation(emptyRecord(), 'hardCampaign', true), at, false)).toBeNull();
    expect(startRefusal(emptyRecord(), at, true)).toBeNull();
  });

  it('locks five sectors on an empty record and refuses a start on it; 1 and 3 are open; Long campaign opens it', () => {
    const at = (sectors: number, difficulty: 'normal' | 'hard' = 'normal') => ({ hull: 'class2' as const, directive: 'decapitation' as const, difficulty, sectors });
    expect(startRefusal(emptyRecord(), at(5), false)).toBe('Locked. Complete a Directive of three sectors or more.');
    expect(startRefusal(emptyRecord(), at(1), false)).toBeNull();
    expect(startRefusal(emptyRecord(), at(3), false)).toBeNull();
    // The difficulty's lock before the run length's.
    expect(startRefusal(emptyRecord(), at(5, 'hard'), false)).toBe('Locked. Complete a Directive on Normal or harder.');
    expect(startRefusal(withCommendation(emptyRecord(), 'longCampaign', true), at(5), false)).toBeNull();
    expect(startRefusal(emptyRecord(), at(5), true)).toBeNull();
    expect(SECTOR_MAP.sectors).toBe(3);
  });

  it('never refuses a bot at the controls', () => {
    for (const hull of HULL_CHOICES) for (const directive of DIRECTIVE_IDS) for (const d of DIFFICULTY_IDS) for (const sectors of SECTOR_MAP.sectorChoices) expect(startRefusal(emptyRecord(), { hull, directive, difficulty: d, sectors }, true)).toBeNull();
  });

  it('leaves practice runs alone: the URL names the hull and the Directive, and they skip the title', () => {
    for (const hull of HULL_CHOICES) {
      for (const directive of DIRECTIVE_IDS) {
        const p = new URLSearchParams(`chassis=${hull}&directive=${directive}`);
        const run = practiceRun(3, loadoutFromUrl(p), { directive: directiveFromUrl(p) });
        expect(run.behemoth.chassis).toBe(hull);
        expect(run.directive).toBe(directive);
      }
    }
    // Very hard and five sectors too (`?difficulty=veryHard&sectors=5`), on an empty record.
    const p = new URLSearchParams('difficulty=veryHard&sectors=5');
    expect(lockFor(emptyRecord(), { difficulty: 'hard' })).not.toBeNull();
    expect(lockFor(emptyRecord(), { sectors: 5 })).not.toBeNull();
    const run = practiceRun(3, loadoutFromUrl(p), { difficulty: difficultyFromUrl(p), sectors: sectorsFromUrl(p) });
    expect([run.difficulty, run.map.sectors.length]).toEqual(['veryHard', 5]);
    expect(lockFor(emptyRecord(), { difficulty: 'veryHard' })).not.toBeNull();
    // All of them make a practice run, which goes straight to battle and never meets the setup's locks.
    for (const key of ['chassis', 'directive', 'difficulty', 'sectors']) expect(PARAM_DEFS.find((d) => d.key === key)?.practice).toBe(true);
  });
});

describe('the run setup’s cursor', () => {
  // The list's lines: the three Directives and No extraction.
  const N = SETUP_ENTRIES;
  const [HULL, DIFFICULTY, SECTORS] = [N, N + 1, N + 2];
  /** Where these keys take the cursor from the first Directive's line, choosing each Directive it lands on. */
  const walk = (keys: SetupKey[], from = 0) => {
    let focus = from;
    let chosen = from;
    const changes: number[] = [];
    for (const key of keys) {
      const to = setupCursor(focus, chosen, key);
      focus = to.focus;
      if (focus < N) chosen = focus;
      if (to.change) changes.push(to.change);
    }
    return { focus, chosen, changes };
  };

  it('on the list, up and down go round its four lines and never leave it; left does nothing', () => {
    expect(N).toBe(4);
    expect(walk(['down']).focus).toBe(1);
    expect(walk(['down', 'down', 'down']).focus).toBe(3);
    expect(walk(['down', 'down', 'down', 'down']).focus).toBe(0);
    expect(walk(['up']).focus).toBe(3);
    expect(walk(['up', 'up', 'up', 'up', 'up']).focus).toBe(3);
    for (let d = 0; d < N; d++) expect(setupCursor(d, d, 'left')).toEqual({ focus: d, change: 0 });
  });

  it('right on a Directive keeps it chosen and goes to the Hull row', () => {
    for (let d = 0; d < N; d++) expect(walk(['right'], d)).toEqual({ focus: HULL, chosen: d, changes: [] });
  });

  it('on the settings, up and down move between the rows; up from Hull is the chosen Directive; down from Sectors stays', () => {
    expect(walk(['down', 'right', 'down']).focus).toBe(DIFFICULTY);
    expect(walk(['right', 'down', 'down']).focus).toBe(SECTORS);
    expect(walk(['right', 'down', 'down', 'down', 'down']).focus).toBe(SECTORS);
    expect(walk(['right', 'down', 'down', 'up']).focus).toBe(DIFFICULTY);
    expect(walk(['down', 'down', 'right', 'down', 'up', 'up'])).toEqual({ focus: 2, chosen: 2, changes: [] });
    expect(walk(['down', 'down', 'down', 'right', 'up'])).toEqual({ focus: NO_EXTRACTION_ENTRY, chosen: NO_EXTRACTION_ENTRY, changes: [] });
    expect(setupCursor(HULL, 1, 'up')).toEqual({ focus: 1, change: 0 });
  });

  it('left and right change the row the cursor is on, and leave it there', () => {
    for (const row of [HULL, DIFFICULTY, SECTORS]) {
      expect(setupCursor(row, 0, 'left')).toEqual({ focus: row, change: -1 });
      expect(setupCursor(row, 0, 'right')).toEqual({ focus: row, change: 1 });
    }
    // The playtest bot's way to a hull: right to the row, then right along it.
    expect(walk(['right', 'right', 'right']).changes).toEqual([1, 1]);
  });

  it('the key line says what the keys do where the cursor is, and fits the narrowest screen', () => {
    for (const device of ['keys', 'pad'] as const) {
      setDevice(device);
      const list = setupHint(0);
      const rows = setupHint(HULL);
      expect(list).toContain('Up/Down - Directive');
      expect(list).toContain('Right - settings');
      expect(rows).toContain('Left/Right - change');
      expect(rows).toContain('Up from Hull - Directives');
      for (let f = 0; f <= SECTORS; f++) expect(setupHint(f).length, setupHint(f)).toBeLessThanOrEqual(116);
    }
    setDevice('keys');
    expect(setupHint(0)).toBe('Enter - roll out    Up/Down - Directive    Right - settings    Esc - back');
    expect(setupHint(NO_EXTRACTION_ENTRY)).toBe(setupHint(0));
    expect(setupHint(HULL)).toBe(setupHint(DIFFICULTY));
    expect(setupHint(DIFFICULTY)).toBe('Enter - roll out    Up/Down - setting    Left/Right - change    Up from Hull - Directives    Esc - back');
  });
});

describe('No extraction in the run setup (SPEC §3.2)', () => {
  const HULL = SETUP_ENTRIES;
  const at = (over: Partial<Parameters<typeof startRefusal>[1]> = {}) => ({ hull: 'class2' as const, directive: null, difficulty: 'normal' as const, sectors: 3, ...over });

  it('is the fourth line of the list, under the three Directives, and no Directive', () => {
    expect(DIRECTIVE_IDS).toEqual(['decapitation', 'interdiction', 'breakthrough']);
    expect([NO_EXTRACTION_ENTRY, SETUP_ENTRIES]).toEqual([3, 4]);
    expect(Object.values(DIRECTIVES).map((d) => d.name)).not.toContain(NO_EXTRACTION.name);
    expect(NO_EXTRACTION.name).toBe('No extraction');
    // Its line, as a Directive's, fits the narrowest screen beside the cursor; its orders take no more lines than the longest Directive's.
    expect(`4  ${NO_EXTRACTION.name} - ${NO_EXTRACTION.brief}`.length).toBeLessThanOrEqual(116 - 6);
    const lines = (orders: string) => wrapText(orders, 72).length;
    expect(lines(NO_EXTRACTION.orders)).toBeLessThanOrEqual(Math.max(...DIRECTIVE_IDS.map((id) => lines(DIRECTIVES[id].orders))));
    // The game's voice: no exclamation marks.
    expect(`${NO_EXTRACTION.brief} ${NO_EXTRACTION.orders}`).not.toContain('!');
  });

  it('chosen, the cursor goes to the Hull row and no further: Difficulty and Sectors are passed over', () => {
    const c = NO_EXTRACTION_ENTRY;
    expect(setupCursor(c, c, 'right')).toEqual({ focus: HULL, change: 0 });
    expect(setupCursor(HULL, c, 'down')).toEqual({ focus: HULL, change: 0 });
    expect(setupCursor(HULL, c, 'up')).toEqual({ focus: c, change: 0 });
    // The hull still changes.
    expect(setupCursor(HULL, c, 'left')).toEqual({ focus: HULL, change: -1 });
    expect(setupCursor(HULL, c, 'right')).toEqual({ focus: HULL, change: 1 });
    // A Directive chosen, they are there as before.
    expect(setupCursor(HULL, 0, 'down')).toEqual({ focus: HULL + 1, change: 0 });
  });

  it('the line under the rows names the hull and says the difficulty and length do not apply, on the narrowest screen', () => {
    expect(endlessSummary('dreadnought')).toBe("Dreadnought.  No extraction: difficulty and sectors don't apply; the defenders grow stronger as you go.");
    for (const hull of HULL_CHOICES) {
      expect(endlessSummary(hull).startsWith(`${CHASSIS[hull].name}.  `)).toBe(true);
      expect(endlessSummary(hull).length).toBeLessThanOrEqual(116);
    }
  });

  it("is locked until Scrap merchant, and refused with its deed's line", () => {
    expect(startRefusal(emptyRecord(), at(), false)).toBe('Locked. Destroy 500 enemies in all: 0 of 500.');
    expect(startRefusal({ ...emptyRecord(), kills: { lightTank: 120, hovercraft: 3 } }, at(), false)).toBe('Locked. Destroy 500 enemies in all: 123 of 500.');
    expect(startRefusal(withCommendation(emptyRecord(), 'scrapMerchant', true), at(), false)).toBeNull();
    // Earned by its deed, in play.
    expect(startRefusal({ ...emptyRecord(), kills: { infantry: 500 }, earned: [{ id: 'scrapMerchant', run: 3 }] }, at(), false)).toBeNull();
  });

  it("refuses a locked hull first, then No extraction's own lock", () => {
    expect(startRefusal(emptyRecord(), at({ hull: 'skimmer' }), false)).toBe('Locked. Destroy 10 hovercraft: 0 of 10.');
    expect(startRefusal(withCommendation(emptyRecord(), 'scrapMerchant', true), at({ hull: 'lance' }), false)).toBe("Locked. Take a sector's objective.");
    expect(startRefusal(withCommendation(emptyRecord(), 'skirtChaser', true), at({ hull: 'skimmer' }), false)).toBe('Locked. Destroy 500 enemies in all: 0 of 500.');
  });

  it('the difficulty and length locks do not apply to it', () => {
    const open = withCommendation(emptyRecord(), 'scrapMerchant', true);
    for (const difficulty of DIFFICULTY_IDS) for (const sectors of SECTOR_MAP.sectorChoices) expect(startRefusal(open, at({ difficulty, sectors }), false)).toBeNull();
    expect(lockFor(open, { difficulty: 'veryHard' })).not.toBeNull();
    expect(lockFor(open, { sectors: 5 })).not.toBeNull();
  });

  it('never refuses a bot', () => {
    for (const hull of HULL_CHOICES) expect(startRefusal(emptyRecord(), at({ hull }), true)).toBeNull();
  });
});

describe('rolling out over a saved run (the user, Dec 15: an endless run "doesn\u2019t mess with the existing save")', () => {
  /** The title with the setup open on this line of its list, a run saved or not; its drawing left out. */
  function title(saved: RunState | null, line: number) {
    vi.mocked(startEndless).mockClear();
    vi.mocked(checkpoint).mockClear();
    vi.mocked(enterNode).mockClear();
    // The page's record (no storage here): No extraction open.
    setCommendation('scrapMerchant', true);
    const t = new TitleScene() as unknown as { saved: RunState | null; choosing: number | null; focus: number; abandoning: 0 | 1 | null; hull: string; refresh: () => void; refuse: () => void; startRun: () => void; answer: () => void };
    Object.assign(t, { saved, choosing: line, focus: line, refresh: vi.fn(), refuse: vi.fn() });
    return t;
  }
  const SAVED = newRun(5, 'class2', [], {}, [], undefined, 'decapitation', 'normal', 3);

  it('No extraction rolls straight out into its endless run on the chosen hull, asking nothing and saving nothing', () => {
    for (const saved of [SAVED, null]) {
      const t = title(saved, NO_EXTRACTION_ENTRY);
      t.startRun();
      expect(t.abandoning).toBeNull();
      expect(vi.mocked(startEndless).mock.calls.map((c) => [c[1], c[2]])).toEqual([['class2', 42]]);
      expect(checkpoint).not.toHaveBeenCalled();
      expect(enterNode).not.toHaveBeenCalled();
    }
  });

  it('a Directive with a run saved asks first, the safe answer under the cursor; keeping it goes back to the setup as it was', () => {
    const t = title(SAVED, 0);
    t.startRun();
    expect(t.abandoning).toBe(0);
    expect([checkpoint, enterNode, startEndless].map((f) => vi.mocked(f).mock.calls.length)).toEqual([0, 0, 0]);
    t.answer();
    expect([t.abandoning, t.choosing]).toEqual([null, 0]);
    expect([checkpoint, enterNode].map((f) => vi.mocked(f).mock.calls.length)).toEqual([0, 0]);
  });

  it('only a yes replaces the saved run: the new Directive run is saved and entered', () => {
    const t = title(SAVED, 0);
    t.startRun();
    t.abandoning = 1;
    t.answer();
    expect(vi.mocked(checkpoint).mock.calls).toHaveLength(1);
    const ctx = vi.mocked(checkpoint).mock.calls[0]![0];
    expect([ctx.persist, ctx.run.directive, ctx.run.seed, ctx.endless]).toEqual([true, 'decapitation', 42, undefined]);
    expect(vi.mocked(enterNode).mock.calls[0]![1]).toBe(ctx);
  });

  it('with no run saved a Directive rolls out at once', () => {
    const t = title(null, 0);
    t.startRun();
    expect(t.abandoning).toBeNull();
    expect([checkpoint, enterNode, startEndless].map((f) => vi.mocked(f).mock.calls.length)).toEqual([1, 1, 0]);
  });

  it('a refused start asks nothing and starts nothing', () => {
    const t = title(SAVED, NO_EXTRACTION_ENTRY);
    t.hull = 'skimmer';
    t.startRun();
    expect(t.refuse).toHaveBeenCalled();
    expect([t.abandoning, vi.mocked(startEndless).mock.calls.length]).toEqual([null, 0]);
  });
});
