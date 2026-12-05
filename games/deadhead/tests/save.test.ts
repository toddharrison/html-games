// Saving (SPEC 4.7, 17.5): one slot, `deadhead/run`, with a schema and version; a resumed run carries on
// exactly as if it had never stopped; an older or foreign save is refused in plain words; a failed save is
// reported. Autosave points are marked by the sim.

import { describe, expect, it } from 'vitest';
import { say } from '../src/content/text/text.ts';
import { DAY } from '../src/content/tuning.ts';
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
    expect(loadLayout(store, false, 'r1')).toEqual({ left: false, right: false, log: false, crew: false, slip: false, postNote: false, contracts: false, papers: {}, desk: { run: 'r1', things: {}, drawer: false } });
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
