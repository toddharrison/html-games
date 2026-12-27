import { describe, expect, it, vi } from 'vitest';
import { CHASSIS } from '../../src/content/chassis';
import { DIFFICULTIES, DIFFICULTY_IDS } from '../../src/content/difficulties';
import { SECTOR_MAP } from '../../src/content/tuning';
import { DIRECTIVE_IDS, DIRECTIVES, NO_EXTRACTION } from '../../src/content/directives';
import { loadoutFrom } from '../../src/config';
import { PARAM_DEFS, paramValue, paramValues } from '../../src/params';
import { endlessSummary, HULL_CHOICES, machineHint, NO_EXTRACTION_ENTRY, NO_SURVIVORS, SETUP_ENTRIES, setupCursor, setupHint, setupSummary, startRefusal, stockSummary, survivorEnded, survivorFit, survivorName, survivorSummary, type Machine, type SetupKey } from '../../src/scenes/TitleScene';
import { practiceRun } from '../../src/sim/practice';
import { gensOf } from '../../src/content/weaponGens';
import { emptyRecord, lockFor, withCommendation, withEverything } from '../../src/sim/record';
import { setDevice } from '../../src/input/gamepad';
import { wrapText } from '../../src/render/text/textLayout';
import { checkpoint, enterNode, startEndless } from '../../src/scenes/flow';
import { pageSurvivors } from '../../src/scenes/recordHooks';
import { sampleSurvivors } from '../../src/sim/survivors';
import { locksOpen, pageRecord, releasedLocks, setCommendation } from '../../src/scenes/record';
import { PHRASE } from '../../src/scenes/phrase';
import { COMMENDATION_IDS } from '../../src/content/commendations';
import { TitleScene } from '../../src/scenes/TitleScene';
import { newRun, type RunState } from '../../src/sim/run';

/** The title's run setup (SPEC §10, §5.5): what of the hull choice is text and order, not drawing. */

vi.mock('phaser', () => ({ default: { Scene: class {}, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 } } }));
// What rolling out starts, watched (the title's own decisions are what is tested).
vi.mock('../../src/scenes/flow', () => ({ startEndless: vi.fn(), checkpoint: vi.fn(), enterNode: vi.fn(), randomSeed: () => 42 }));
// The page's survivors: none, unless a test puts some there.
vi.mock('../../src/scenes/recordHooks', () => ({ pageSurvivors: vi.fn(() => ({ list: [], samples: false })) }));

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
        const run = practiceRun(3, loadoutFrom(paramValues(p)), { directive: paramValue('directive', p) });
        expect(run.behemoth.chassis).toBe(hull);
        expect(run.directive).toBe(directive);
      }
    }
    // Very hard and five sectors too (`?difficulty=veryHard&sectors=5`), on an empty record.
    const p = new URLSearchParams('difficulty=veryHard&sectors=5');
    expect(lockFor(emptyRecord(), { difficulty: 'hard' })).not.toBeNull();
    expect(lockFor(emptyRecord(), { sectors: 5 })).not.toBeNull();
    const run = practiceRun(3, loadoutFrom(paramValues(p)), { difficulty: paramValue('difficulty', p), sectors: paramValue('sectors', p) });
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

/** The title with the setup open on this line of its list, a run saved or not; its drawing left out. */
function title(saved: RunState | null, line: number) {
  vi.mocked(startEndless).mockClear();
  vi.mocked(checkpoint).mockClear();
  vi.mocked(enterNode).mockClear();
  // The page's record (no storage here): No extraction open.
  setCommendation('scrapMerchant', true);
  vi.mocked(pageSurvivors).mockReturnValue({ list: [], samples: false });
  const t = new TitleScene() as unknown as {
    saved: RunState | null;
    choosing: number | null;
    focus: number;
    abandoning: 0 | 1 | null;
    hull: string;
    machine: number | null;
    machines: Machine[];
    refresh: () => void;
    refuse: () => void;
    drawMachines: () => void;
    startRun: () => void;
    answer: () => void;
    moveMachine: (d: number) => void;
    clickMachine: (i: number) => void;
    rollOutMachine: () => void;
    closeMachines: () => void;
  };
  Object.assign(t, { saved, choosing: line, focus: line, refresh: vi.fn(), refuse: vi.fn(), drawMachines: vi.fn() });
  return t;
}

describe('rolling out over a saved run (the user, Dec 15: an endless run "doesn\u2019t mess with the existing save")', () => {
  const SAVED = newRun(5, 'class2', [], {}, [], undefined, 'decapitation', 'normal', 3);

  it('No extraction opens the Select machine window, and from it rolls out into its endless run on the chosen hull, asking nothing and saving nothing', () => {
    for (const saved of [SAVED, null]) {
      const t = title(saved, NO_EXTRACTION_ENTRY);
      t.startRun();
      expect(t.abandoning).toBeNull();
      expect(t.machine).toBe(0);
      expect(startEndless).not.toHaveBeenCalled();
      t.rollOutMachine();
      expect(vi.mocked(startEndless).mock.calls.map((c) => c.slice(1))).toEqual([['class2', 42, true]]);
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
    expect([t.abandoning, t.machine, vi.mocked(startEndless).mock.calls.length]).toEqual([null, null, 0]);
  });
});

describe('the Select machine window (the user, Dec 22: "it should open the select machine window when you select endless run"; SPEC §3.2 "Survivors")', () => {
  /** The title with No extraction chosen and open, the Hull row on `hull`, and these survivors on the page's list. */
  function setup(survivors = 0, samples = true, hull = 'class2') {
    const t = title(null, NO_EXTRACTION_ENTRY);
    vi.mocked(pageSurvivors).mockReturnValue({ list: sampleSurvivors(survivors), samples });
    t.hull = hull;
    return t;
  }
  const rolledOut = () => vi.mocked(startEndless).mock.calls.map((c) => c.slice(1));

  it('with no survivors it still opens: the open stock hulls alone, the cursor on the one the Hull row chose', () => {
    // Only the Class II is open on this record.
    const t = setup(0);
    t.startRun();
    expect(t.machines).toEqual(['class2']);
    expect(t.machine).toBe(0);
    // With another hull open, they are listed in the Hull row's order, and the cursor starts on the row's choice.
    setCommendation('skirtChaser', true);
    const u = setup(0, false, 'skimmer');
    u.startRun();
    setCommendation('skirtChaser', false);
    expect(u.machines).toEqual(['class2', 'skimmer']);
    expect(u.machine).toBe(1);
  });

  it('lists the survivors under the hulls, the newest first, whatever hull each is (a locked one too)', () => {
    const t = setup(8);
    t.startRun();
    expect(t.machines).toEqual(['class2', ...sampleSurvivors(8)]);
    expect(t.machine).toBe(0);
    // Survivors on hulls this record has locked are offered all the same.
    expect(sampleSurvivors(8).some((s) => lockFor(withCommendation(emptyRecord(), 'scrapMerchant', true), { hull: s.behemoth.chassis }))).toBe(true);
  });

  it('up and down go round the list; Enter (and the pad\u2019s A) rolls out as the machine under the cursor, on a fresh seed', () => {
    const t = setup(3);
    t.startRun();
    t.moveMachine(-1);
    expect(t.machine).toBe(3);
    t.moveMachine(1);
    expect(t.machine).toBe(0);
    t.moveMachine(1);
    t.moveMachine(1);
    expect(t.machine).toBe(2);
    expect(startEndless).not.toHaveBeenCalled();
    t.rollOutMachine();
    // The second survivor, as the dev switch's sample it is: a run that counts for nothing.
    expect(rolledOut()).toEqual([[sampleSurvivors(3)[1], 42, false]]);
  });

  it('a kept survivor rolls out in a real run; a stock hull always does, sample survivors on the page or not', () => {
    for (const samples of [true, false]) {
      const t = setup(3, samples);
      t.startRun();
      t.rollOutMachine();
      t.moveMachine(1);
      t.rollOutMachine();
      expect(rolledOut()).toEqual([['class2', 42, true], [sampleSurvivors(3)[0], 42, !samples]]);
    }
  });

  it('a click on a row moves the cursor to it; a click on the row under the cursor rolls out', () => {
    const t = setup(8);
    t.startRun();
    t.clickMachine(8);
    expect(t.machine).toBe(8);
    expect(startEndless).not.toHaveBeenCalled();
    t.clickMachine(5);
    expect(t.machine).toBe(5);
    t.clickMachine(5);
    expect(rolledOut()).toEqual([[sampleSurvivors(8)[4], 42, false]]);
  });

  it('every machine on it can be reached and rolled out, by the keys and by a click', () => {
    const t = setup(8);
    t.startRun();
    for (let i = 0; i < t.machines.length; i++) {
      t.rollOutMachine();
      t.moveMachine(1);
    }
    expect(t.machine).toBe(0);
    for (let i = t.machines.length - 1; i >= 0; i--) {
      t.clickMachine(i);
      t.clickMachine(i);
    }
    expect(rolledOut().map((c) => c[0])).toEqual([...t.machines, ...[...t.machines].reverse()]);
  });

  it('back closes it and leaves the setup as it was: nothing rolled out, the hull and the line chosen unchanged', () => {
    const t = setup(3);
    t.startRun();
    t.moveMachine(1);
    t.closeMachines();
    expect([t.machine, t.choosing, t.focus, t.hull, t.abandoning]).toEqual([null, NO_EXTRACTION_ENTRY, NO_EXTRACTION_ENTRY, 'class2', null]);
    expect(startEndless).not.toHaveBeenCalled();
    // Closed, its keys do nothing.
    t.moveMachine(1);
    t.clickMachine(2);
    t.rollOutMachine();
    expect(t.machine).toBeNull();
    expect(startEndless).not.toHaveBeenCalled();
    // Opened again, it starts from the Hull row's hull.
    t.startRun();
    expect(t.machine).toBe(0);
  });

  it('No extraction locked: confirming it is refused and nothing opens, survivors kept or not', () => {
    const t = setup(8);
    setCommendation('scrapMerchant', false);
    t.startRun();
    expect(t.refuse).toHaveBeenCalled();
    expect(t.machine).toBeNull();
    expect(startEndless).not.toHaveBeenCalled();
  });

  it('a Directive never opens it', () => {
    const t = setup(8);
    t.choosing = 0;
    t.startRun();
    expect(t.machine).toBeNull();
    expect(checkpoint).toHaveBeenCalledTimes(1);
  });

  it('its lines fit the window on the narrowest screen: a survivor\u2019s row, its summary, its fit in two lines, the line for none, the keys', () => {
    // The window is 440 wide at 480, 8 in at each side: 106 characters; a row is 2 further in.
    const all = sampleSurvivors(8);
    expect(survivorName(all[0]!)).toBe('Glasya-Labolas, Dreadnought');
    expect(survivorEnded(all[0]!)).toBe('Directive complete 2026-12-22');
    expect(survivorEnded(all[1]!)).toBe('Directive failed 2026-12-21');
    expect(survivorSummary(all[0]!)).toBe('Glasya-Labolas, Dreadnought.  Directive complete 2026-12-22.  As it was fitted, repaired and rearmed.');
    expect(survivorSummary(all[1]!)).toBe('Marchosias, Strider.  Directive failed 2026-12-21.  As it was fitted, repaired and rearmed.');
    for (const s of all) {
      expect(survivorName(s).length + 2 + survivorEnded(s).length).toBeLessThanOrEqual(104);
      expect(survivorSummary(s).length).toBeLessThanOrEqual(106);
      expect(wrapText(survivorFit(s), 106).length, survivorFit(s)).toBeLessThanOrEqual(2);
    }
    // Two of one callsign and hull are told apart by the day at the right of their rows.
    expect(survivorName(all[7]!)).toBe(survivorName(all[0]!));
    expect(survivorEnded(all[7]!)).not.toBe(survivorEnded(all[0]!));
    expect(NO_SURVIVORS).toBe('No survivors yet. A machine that comes through a run alive is kept here.');
    expect(NO_SURVIVORS.length).toBeLessThanOrEqual(104);
    for (const hull of HULL_CHOICES) {
      expect(wrapText(CHASSIS[hull].blurb, 106).length).toBeLessThanOrEqual(2);
      expect(stockSummary(hull)).toBe(`${CHASSIS[hull].name}.  Stock loadout.`);
    }
    for (const device of ['keys', 'pad'] as const) {
      setDevice(device);
      expect(machineHint().length).toBeLessThanOrEqual(106);
    }
    setDevice('keys');
    expect(machineHint()).toBe('Enter - roll out    Up/Down - machine    Esc - back');
  });

  it('a survivor\u2019s fit names its weapons once each with how many, and counts the rest', () => {
    const [dreadnought, strider, carrier, stock] = sampleSurvivors(4);
    expect(survivorFit(stock!)).toBe('Cannon, Autocannon, AP guns x2, Missiles, PD laser.');
    expect(survivorFit(strider!)).toMatch(/^Hvy laser, .*\. {2}4 add-ons\. {2}Deck: Drones\. {2}1 grade, 1 mod\.$/);
    expect(survivorFit(carrier!)).toMatch(/\. {2}4 add-ons\. {2}Trailer: Bunker, Msl pod, Drones\. {2}Deck: Drones, Hunters, Sentinels\. {2}2 grades, 1 mod\.$/);
    expect(survivorFit(dreadnought!)).toMatch(/^Titan, .*\. {2}7 add-ons\. {2}Trailer: Bunker, Drones, Hunters, Msl pod\. {2}3 grades, 3 mods\.$/);
  });

  it('a survivor\u2019s fit counts the armor\u2019s grade as one grade beside the core parts\u2019 (SPEC §8.2a)', () => {
    const stock = sampleSurvivors(4)[3]!;
    const armored = { ...stock, behemoth: { ...stock.behemoth, armorFit: { gen: 3 as const } } };
    expect(survivorFit(armored)).toBe('Cannon, Autocannon, AP guns x2, Missiles, PD laser.  1 grade.');
    const both = { ...armored, behemoth: { ...armored.behemoth, grades: { reactor: 2 as const } } };
    expect(survivorFit(both)).toBe('Cannon, Autocannon, AP guns x2, Missiles, PD laser.  2 grades.');
  });

  it('a survivor\u2019s fit names a weapon above its first generation at it, each generation of a kind once, and still fits its two lines (SPEC §8.2a)', () => {
    const stock = sampleSurvivors(4)[3]!;
    const hardpoints = stock.behemoth.hardpoints.map((h) => (h.slot === 'turret' || h.slot === 'flankR' ? { ...h, gen: 3 as const } : h));
    expect(survivorFit({ ...stock, behemoth: { ...stock.behemoth, hardpoints } })).toBe('Gen 3 cannon, Autocannon, AP guns, Gen 3 AP guns, Missiles, PD laser.');
    // Every survivor's every weapon at Gen 3 (none on the trailer's pods, which have no generations).
    for (const s of sampleSurvivors(8)) {
      const all = s.behemoth.hardpoints.map((h) => (h.weapon && gensOf(h.weapon).includes(3) ? { ...h, gen: 3 as const } : h));
      const fit = survivorFit({ ...s, behemoth: { ...s.behemoth, hardpoints: all } });
      expect(fit).toMatch(/^Gen 3 /);
      expect(wrapText(fit, 106).length, fit).toBeLessThanOrEqual(2);
    }
  });
});

describe('the secret phrase on the title (SPEC §9.1 "The secret phrase"), typed through the title\u2019s own key bindings', () => {
  const SAVED = newRun(5, 'class2', [], {}, [], undefined, 'decapitation', 'normal', 3);

  /** The title itself (no setup, question, or window), its keys bound on a stand-in keyboard, and what would leave it watched. */
  function typing(choosing: number | null = null) {
    const t = title(SAVED, 0) as ReturnType<typeof title> & Record<string, unknown>;
    const watched = { openRecord: vi.fn(), openPicker: vi.fn(), continueRun: vi.fn(), showBanner: vi.fn() };
    Object.assign(t, { choosing, focus: 0 }, watched);
    const bound = new Map<string, ((e: KeyboardEvent) => void)[]>();
    (t.bindKeys as (kb: unknown) => unknown).call(t, { on: (event: string, fn: (e: KeyboardEvent) => void) => bound.set(event, [...(bound.get(event) ?? []), fn]) });
    /** Keys as Phaser hands them on: a key's own binding first ("keydown-R"), then any key's. */
    const type = (...keys: string[]) => {
      for (const key of keys) {
        const e = { key } as KeyboardEvent;
        for (const fn of [...(bound.get(`keydown-${key.toUpperCase()}`) ?? []), ...(bound.get('keydown') ?? [])]) fn(e);
      }
    };
    return { t, type, ...watched };
  }
  const left = () => [checkpoint, enterNode, startEndless].map((f) => vi.mocked(f).mock.calls.length);

  it('the whole phrase opens every lock and stays on the title: no run, no record, no setup, nothing erased; typed again, the locks are back', () => {
    expect(locksOpen()).toBe(false);
    const { t, type, openRecord, openPicker, continueRun, showBanner } = typing();
    const record = structuredClone(pageRecord());
    type(...PHRASE);
    expect(locksOpen()).toBe(true);
    expect(releasedLocks()).toEqual(COMMENDATION_IDS);
    expect(showBanner.mock.calls).toEqual([[true]]);
    // R (twice) and N are letters of it: neither opened anything.
    expect([openRecord, openPicker, continueRun].map((f) => f.mock.calls.length)).toEqual([0, 0, 0]);
    expect(left()).toEqual([0, 0, 0]);
    expect([t.choosing, t.abandoning, t.machine, t.saved]).toEqual([null, null, null, SAVED]);
    expect(pageRecord()).toEqual(record);
    // Again, in capitals with Shift held for each: closed, and still on the title.
    type(...[...PHRASE.toUpperCase()].flatMap((k) => ['Shift', k]));
    expect(locksOpen()).toBe(false);
    expect(releasedLocks()).toEqual([]);
    expect(showBanner.mock.calls).toEqual([[true], [false]]);
    expect([openRecord, openPicker, continueRun].map((f) => f.mock.calls.length)).toEqual([0, 0, 0]);
    expect(left()).toEqual([0, 0, 0]);
    expect(pageRecord()).toEqual(record);
  });

  it('an R or an N that is not the next letter does what it always did', () => {
    const { type, openRecord, openPicker } = typing();
    // R after "a" alone opens the record; N after "allyou" (R was next) opens the setup.
    type('a', 'r');
    expect(openRecord).toHaveBeenCalledTimes(1);
    type('a', 'l', 'l', 'y', 'o', 'u', 'n');
    expect(openPicker).toHaveBeenCalledTimes(1);
    type('r', 'n');
    expect([openRecord.mock.calls.length, openPicker.mock.calls.length]).toEqual([2, 2]);
    expect(locksOpen()).toBe(false);
  });

  it('a wrong key starts it over, and an "a" starts it again at one', () => {
    const { type, showBanner } = typing();
    type(...'allyourbasearXebelongtous');
    type(...'allyourbaseare1belongtous');
    type('a', 'l', 'l', 'ArrowUp', ...'yourbasearebelongtous');
    expect(locksOpen()).toBe(false);
    type(...'aallyourbasearebelongtous');
    expect(locksOpen()).toBe(true);
    // The second "a" of "basea" is wrong where "r" comes next: it starts again at one.
    type(...'allyourbaseaallyourbasearebelongtous');
    expect(locksOpen()).toBe(false);
    expect(showBanner.mock.calls).toEqual([[true], [false]]);
  });

  it('is heard only on the title itself: not in the run setup, its question, or the Select machine window', () => {
    for (const over of [{ choosing: 0 }, { choosing: 0, abandoning: 0 }, { choosing: NO_EXTRACTION_ENTRY, machine: 0 }]) {
      const { t, type, showBanner } = typing(over.choosing);
      Object.assign(t, over, { refresh: vi.fn(), choose: vi.fn(), setFocus: vi.fn(), moveMachine: vi.fn(), setHull: vi.fn() });
      type(...PHRASE);
      expect(locksOpen()).toBe(false);
      expect(showBanner).not.toHaveBeenCalled();
    }
  });
});
