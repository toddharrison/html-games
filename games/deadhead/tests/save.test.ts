// Saving (SPEC 4.7, 17.5): one slot, `deadhead/run`, with a schema and version; a resumed run carries on
// exactly as if it had never stopped; an older or foreign save is refused in plain words; a failed save is
// reported. Autosave points are marked by the sim.

import { describe, expect, it } from 'vitest';
import { say } from '../src/content/text/text.ts';
import { LETTERS_KEPT, emptyLetters, lettersOut, type DeskLayout } from '../src/ui/desk.ts';
import { DAY, LOG_KEEP } from '../src/content/tuning.ts';
import { LOG_SIZE, logHeight, logLinesAt, logMost, logStep } from '../src/ui/hud.ts';
import { LAYOUT_KEY, RUN_KEY, deleteRun, loadLayout, loadRun, saveLayout, saveRun, type Store } from '../src/platform/storage.ts';
import { hashValue } from '../src/sim/hash.ts';
import { SCHEMA, newGame } from '../src/sim/newGame.ts';
import { decodeSave, encodeSave } from '../src/sim/save.ts';
import { run, step } from '../src/sim/step.ts';
import { playFirstFlight } from '../src/tools/firstFlight.ts';

function memoryStore(): Store & { data: Record<string, string> } {
  const data: Record<string, string> = {};
  return {
    data,
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => {
      data[k] = v;
    },
    removeItem: (k) => {
      delete data[k];
    },
  };
}

describe('saves', () => {
  const play = playFirstFlight('saved', { helm: true, repair: true });

  it('store under deadhead/run with the schema and version', () => {
    const store = memoryStore();
    expect(saveRun(store, play.state, play.recorded, 'v0.1.0 test')).toBeNull();
    expect(Object.keys(store.data)).toEqual([RUN_KEY]);
    const r = JSON.parse(store.data[RUN_KEY]!);
    expect(r).toMatchObject({ game: 'deadhead', schema: SCHEMA, version: 'v0.1.0 test' });
    deleteRun(store);
    expect(loadRun(store)).toBeNull();
  });

  it('resume a run that carries on exactly as if it never stopped', () => {
    const half = playFirstFlight('resume', { helm: true, repair: false });
    const store = memoryStore();
    saveRun(store, half.state, half.recorded, 'v');
    const back = loadRun(store);
    expect(back?.ok).toBe(true);
    if (!back?.ok) return;
    expect(hashValue(back.state)).toBe(hashValue(half.state));
    for (let i = 0; i < 5000; i++) {
      step(back.state);
      step(half.state);
    }
    expect(hashValue(back.state)).toBe(hashValue(half.state));
    // And the record replays from the seed to the saved state.
    const again = run(newGame('resume'), back.recorded, half.recorded.at(-1)!.at);
    expect(again.tick).toBe(half.recorded.at(-1)!.at);
  });

  it('refuse other schemas and other files, in words', () => {
    const text = encodeSave(play.state, play.recorded, 'v9');
    const r = JSON.parse(text);
    expect(decodeSave(JSON.stringify({ ...r, schema: SCHEMA - 1 }))).toMatchObject({ ok: false, reason: 'save.older' });
    expect(decodeSave(JSON.stringify({ ...r, schema: SCHEMA + 1 }))).toMatchObject({ ok: false, reason: 'save.newer' });
    expect(decodeSave(JSON.stringify({ ...r, game: 'snowline' }))).toMatchObject({ ok: false, reason: 'save.notOurs' });
    expect(decodeSave('{not json')).toMatchObject({ ok: false, reason: 'save.notJson' });
    const older = decodeSave(JSON.stringify({ ...r, schema: SCHEMA - 1 }));
    if (older.ok) throw new Error('should refuse');
    expect(say(older.reason, older.slots)).toBe('the save is from an older version (v9) and cannot be carried on.');
  });

  it('report a failed save', () => {
    const full: Store = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {},
    };
    expect(saveRun(full, play.state, play.recorded, 'v')).toBe('save.storage');
    expect(saveRun(null, play.state, play.recorded, 'v')).toBe('save.storage');
  });

  it('are marked at undocking, an incident ending, docking, payday, customs at the berth (its paper and its end), and a receipt (put out, signed)', () => {
    expect(play.state.saveMarks).toBe(3 + 2 * play.state.tally.inspections + 2 * play.state.shoebox.length);
    const s = newGame('payday');
    s.time = 30 * DAY - 1;
    s.wait = 30 * DAY + 10;
    step(s);
    expect(s.saveMarks).toBe(1);
  });
});

describe("the screen's layout (SPEC 18.2, 18.6)", () => {
  it('starts with the desk laid fresh, the panels folded only in a narrow window, and keeps what is set', () => {
    const store = memoryStore();
    expect(loadLayout(store, false, 'r1')).toEqual({ left: false, right: false, log: false, logLines: 3, crew: false, slip: false, postNote: false, contracts: false, letter: -1, papers: {}, desk: { run: 'r1', things: {}, drawer: false } });
    expect(loadLayout(store, true, 'r1')).toMatchObject({ left: true, right: true });
    const l = loadLayout(store, true, 'r1');
    l.right = false;
    l.crew = true;
    l.slip = true;
    l.papers.chart = { x: 300, y: 120 };
    l.desk.things.slip = { where: 'bin', x: 4, y: 8, z: 3, binned: 5000 };
    l.desk.things['envelope-slip'] = { where: 'drawer', x: 40, y: 60, z: 2 };
    l.desk.things.logbook = { where: 'shelf', x: 0, y: 0, z: 0 };
    l.desk.drawer = true;
    saveLayout(store, l);
    expect(loadLayout(store, true, 'r1')).toEqual(l);
  });

  it('keeps her post: where each letter lies, which have gone out with the bin, and the one picked up', () => {
    const store = memoryStore();
    const l = loadLayout(store, false, 'r1');
    // Not yet laid: the desk lays it the first time it sees the run.
    expect(l.desk.letters).toBeUndefined();
    l.letter = 4;
    l.papers.letter = { x: 200, y: 90 };
    l.desk.letters = { 0: 'gone', 3: { where: 'drawer', x: 9, y: 12, z: 6 }, 4: { where: 'desk', x: 20, y: 110, z: 8 }, 5: { where: 'desk', x: 30, y: 150, z: 9, sealed: true }, 6: { where: 'bin', x: 1, y: 2, z: 10, binned: 7200 } };
    saveLayout(store, l);
    expect(loadLayout(store, false, 'r1')).toEqual(l);
    // Another run's desk has none of it, but the paper opens where it was left.
    const other = loadLayout(store, false, 'r2');
    expect(other.desk.letters).toBeUndefined();
    expect(other.letter).toBe(-1);
    expect(other.papers.letter).toEqual({ x: 200, y: 90 });
    // A broken letter is left out; the rest stand.
    store.setItem(LAYOUT_KEY, '{"letter": "two", "desk": {"run": "r1", "things": {}, "letters": {"1": {"where": "floor", "x": 1, "y": 1, "z": 1}, "x": "gone", "2": "gone", "3": {"where": "desk", "x": 5, "y": 6, "z": 7}}}}');
    const mended = loadLayout(store, false, 'r1');
    expect(mended.letter).toBe(-1);
    expect(mended.desk.letters).toEqual({ 2: 'gone', 3: { where: 'desk', x: 5, y: 6, z: 7 } });
  });
});

describe('her post on the desk (SPEC 18.6)', () => {
  const post = (...read: boolean[]) => read.map((r) => ({ read: r }));

  it('every letter she has picked up lies about; one still waiting at a port does not', () => {
    const L: DeskLayout = { run: 'r1', things: {}, letters: {}, drawer: false };
    expect(lettersOut(post(true, false, true), L)).toEqual([0, 2]);
    expect(lettersOut(post(true, true, true), L)).toEqual([0, 1, 2]);
  });

  it('a desk laid on a run already going keeps only the newest few; the rest have gone', () => {
    const L: DeskLayout = { run: 'r1', things: {}, drawer: false };
    const many = post(true, true, false, true, true, true, true);
    const out = lettersOut(many, L);
    expect(out).toHaveLength(LETTERS_KEPT);
    expect(out).toEqual([4, 5, 6]);
    expect(L.letters).toEqual({ 0: 'gone', 1: 'gone', 3: 'gone' });
    // Laid once: the one that was waiting, picked up later, lies on the desk with the rest.
    many[2]!.read = true;
    many.push({ read: true });
    expect(lettersOut(many, L)).toEqual([2, 4, 5, 6, 7]);
    // A new run's desk with nothing picked up yet has nothing gone.
    const fresh: DeskLayout = { run: 'r2', things: {}, drawer: false };
    expect(lettersOut(post(false), fresh)).toEqual([]);
    expect(fresh.letters).toEqual({});
  });

  it('a letter in the bin goes ashore when she next docks, and is gone for good', () => {
    const L: DeskLayout = { run: 'r1', things: {}, drawer: false, letters: { 0: { where: 'bin', x: 0, y: 0, z: 1, binned: 5000 }, 1: { where: 'desk', x: 0, y: 0, z: 2 }, 2: { where: 'drawer', x: 0, y: 0, z: 3 } } };
    // Under way, and at the berth she binned it at: still in the bin.
    expect(emptyLetters(L, null)).toBe(false);
    expect(emptyLetters(L, 4000)).toBe(false);
    expect(lettersOut(post(true, true, true), L)).toEqual([0, 1, 2]);
    // The next berth.
    expect(emptyLetters(L, 9000)).toBe(true);
    expect(L.letters![0]).toBe('gone');
    expect(lettersOut(post(true, true, true), L)).toEqual([1, 2]);
    expect(emptyLetters(L, 9000)).toBe(false);
  });

  it("lays another run's desk fresh, keeping the folds and where papers were left", () => {
    const store = memoryStore();
    const l = loadLayout(store, false, 'r1');
    l.left = true;
    l.crew = true;
    l.slip = true;
    l.papers.logbook = { x: 10, y: 20 };
    l.desk.things.logbook = { where: 'drawer', x: 1, y: 2, z: 3 };
    saveLayout(store, l);
    expect(loadLayout(store, false, 'r2')).toMatchObject({ left: true, crew: true, slip: false, papers: { logbook: { x: 10, y: 20 } }, desk: { run: 'r2', things: {} } });
  });

  it('keeps the size she gave the log, and takes a size that makes no sense as the usual one (the user, 2026-12-05)', () => {
    const store = memoryStore();
    const l = loadLayout(store, false, 'r1');
    l.logLines = 11;
    l.log = true;
    saveLayout(store, l);
    // Folded, her size is still kept for when it opens.
    expect(loadLayout(store, false, 'r1')).toMatchObject({ log: true, logLines: 11 });
    for (const bad of ['0', '-3', '2.5', '"tall"', String(LOG_KEEP + 1)]) {
      store.setItem(LAYOUT_KEY, `{"logLines": ${bad}}`);
      expect(loadLayout(store, false, 'r1').logLines, bad).toBe(LOG_SIZE.usual);
    }
  });

  it('the log steps up and down by its arrows, folds from its usual size, and a drag gives whole lines', () => {
    // As it has always opened: three lines in 124 px.
    expect(logHeight(LOG_SIZE.usual)).toBe(124);
    const most = logMost(768);
    expect(most).toBeGreaterThan(LOG_SIZE.usual);
    expect(logHeight(most)).toBeLessThanOrEqual(768 * LOG_SIZE.most);
    // A very tall window: never more lines than are kept; a tiny one: never fewer than it opens to.
    expect(logMost(10000)).toBe(LOG_KEEP);
    expect(logMost(100)).toBe(LOG_SIZE.usual);
    // Up from folded, up, up to the most and no further; down again, and down from the usual size folds it.
    expect(logStep(0, true, most)).toBe(LOG_SIZE.usual);
    expect(logStep(LOG_SIZE.usual, true, most)).toBe(LOG_SIZE.usual + LOG_SIZE.step);
    expect(logStep(most, true, most)).toBe(most);
    expect(logStep(most - 1, true, most)).toBe(most);
    expect(logStep(LOG_SIZE.usual + LOG_SIZE.step, false, most)).toBe(LOG_SIZE.usual);
    expect(logStep(LOG_SIZE.usual + 1, false, most)).toBe(LOG_SIZE.usual);
    expect(logStep(LOG_SIZE.usual, false, most)).toBe(0);
    expect(logStep(1, false, most)).toBe(0);
    // A size dragged to between the steps goes up to the usual size first.
    expect(logStep(1, true, most)).toBe(LOG_SIZE.usual);
    // A drag: the lines that fit the height, none (fold it) under half a line, never past the most.
    for (let n = 1; n <= most; n++) expect(logLinesAt(logHeight(n), most), String(n)).toBe(n);
    expect(logLinesAt(logHeight(1) - LOG_SIZE.line, most)).toBe(0);
    expect(logLinesAt(44, most)).toBe(0);
    expect(logLinesAt(5000, most)).toBe(most);
    for (const k of ['log.taller', 'log.shorter', 'log.grip', 'fold.log', 'unfold.log']) expect(say(k), k).not.toBe(k);
  });

  it('takes a broken layout as the default, field by field', () => {
    const store = memoryStore();
    store.setItem(
      LAYOUT_KEY,
      '{"left": true, "right": "no", "papers": {"chart": {"x": "far"}}, "desk": {"run": "r1", "things": {"slip": {"where": "floor", "x": 1, "y": 1, "z": 1}, "logbook": {"where": "drawer", "x": 5, "y": 6, "z": 7}}}}',
    );
    expect(loadLayout(store, false, 'r1')).toMatchObject({ left: true, right: false, papers: {}, desk: { things: { logbook: { where: 'drawer', x: 5, y: 6, z: 7 } } } });
    expect(loadLayout(store, false, 'r1').desk.things.slip).toBeUndefined();
    store.setItem(LAYOUT_KEY, 'not json');
    expect(loadLayout(store, false, 'r1').left).toBe(false);
  });
});
