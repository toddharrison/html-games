// The save (SPEC 4.7, 18.7): a run turned into one envelope and back exactly, a fresh one and runs from the scenes
// (a wall broken by a breakout, flaws dealt in the fever, inked pages); what the seed rebuilds left out and what
// play made kept, a field nobody has heard of included; and a save of another schema or game, or text that isn't a
// save, refused with a line from the text table.

import { describe, expect, it } from 'vitest';
import { TEXT } from '../src/content/text/index.ts';
import { madeCells } from '../src/sim/made.ts';
import { newGame } from '../src/sim/newGame.ts';
import { GAME, readSave, SCHEMA, writeSave, type Guesses, type Loaded } from '../src/sim/save.ts';
import type { GameState, Recorded } from '../src/sim/state.ts';
import { hashState, replay, step } from '../src/sim/step.ts';
import { player, refills } from '../src/tools/play.ts';
import { playScene } from '../src/tools/scenes.ts';

const VERSION = 'v0.1.0 test';
const GUESSES: Guesses = { 'brass-coil': 'growth', 'blue-lens': 'damp' };

function roundTrip(s: GameState, record: readonly Recorded[] = [], guesses: Guesses = {}): Loaded & { ok: true } {
  const loaded = readSave(writeSave(s, record, guesses, VERSION));
  if (!loaded.ok) throw new Error(`refused: ${loaded.key}`);
  return loaded;
}

/** The cells play changed: every index where the state's grid differs from the one its seed makes. */
function changedCells(s: GameState): number[] {
  const made = madeCells(s.setup.seed);
  return s.world.cells.flatMap((k, i) => (k === made[i] ? [] : [i]));
}

describe('a run round-trips through its save', () => {
  it('a fresh run: the same hash, record, guesses, and version', () => {
    const s = newGame({ seed: 'save-1', applicant: 'P. Okafor' });
    const record: Recorded[] = [{ at: 0, cmd: { c: 'speed', n: 2 } }];
    const loaded = roundTrip(s, record, GUESSES);
    expect(hashState(loaded.state)).toBe(hashState(s));
    expect(loaded.state).toEqual(s);
    expect(loaded.record).toEqual(record);
    expect(loaded.guesses).toEqual(GUESSES);
    expect(loaded.version).toBe(VERSION);
  });

  it('the test gone wrong: the broken wall comes back, cell for cell', () => {
    const r = playScene('wrong');
    const changed = changedCells(r.state);
    expect(changed.length).toBeGreaterThan(0);
    const loaded = roundTrip(r.state, r.recorded, GUESSES);
    expect(hashState(loaded.state)).toBe(hashState(r.state));
    for (const i of changed) expect(loaded.state.world.cells[i], `cell ${i}`).toBe(r.state.world.cells[i]);
    expect(changedCells(loaded.state)).toEqual(changed);
    // The record carried replays to the state saved.
    expect(hashState(replay(r.setup, loaded.record, loaded.state.tick))).toBe(hashState(loaded.state));
  });

  it('the notebook: the flaws dealt in the fever, the inked page, and the pieces built in or burned out come back', () => {
    const r = playScene('notebook');
    expect(r.state.laws.flaws.length).toBeGreaterThan(0);
    expect(r.state.known.kinds.some((k) => k.ink)).toBe(true);
    expect(r.state.hook.pieces.some((p) => p.ruined)).toBe(true);
    expect(r.state.hook.pieces.some((p) => p.device !== null && !p.ruined)).toBe(true);
    const loaded = roundTrip(r.state, r.recorded, GUESSES);
    expect(hashState(loaded.state)).toBe(hashState(r.state));
    expect(loaded.state.hook.pieces).toEqual(r.state.hook.pieces);
    expect(loaded.state.hook.devices).toEqual(r.state.hook.devices);
    expect(loaded.state.laws).toEqual(r.state.laws);
    expect(loaded.state.known).toEqual(r.state.known);
    expect(loaded.guesses).toEqual(GUESSES);
  });

  it('a device opened again, its work under way: the job, the sources, and each trial with the ends it fired with come back, and the run goes on as the one played on', () => {
    const s = newGame({ seed: 'save-3', applicant: '' });
    const p = player(s);
    const d = p.build(s.laws.cores.find((c) => c.principle === 'growth')!.look);
    p.mount();
    expect(p.trial(s.bodies.find((b) => b.species === 'rat' && b.place === 'rack')!.id, 2)).not.toBeNull();
    p.must({ c: 'unmount' });
    p.goUse('workbench');
    const fills = refills(s, d);
    expect(fills.length).toBeGreaterThan(0);
    p.must({ c: 'build', build: d.build, device: d.n, fills });
    for (let i = 0; i < 20; i++) step(s);
    expect(s.hook.bench).toMatchObject({ job: 'fever', device: d.n, reopened: true, done: 20 });
    expect(s.hook.trials[0]!.ends.length).toBeGreaterThan(0);
    const loaded = roundTrip(s, p.recorded);
    expect(loaded.state.hook).toEqual(s.hook);
    expect(loaded.state.known).toEqual(s.known);
    expect(hashState(loaded.state)).toBe(hashState(s));
    for (const run of [s, loaded.state]) for (let i = 0; i < 200; i++) step(run);
    expect(loaded.state.hook.bench).toBeNull();
    expect(hashState(loaded.state)).toBe(hashState(s));
  });

  it('carries a field it has never heard of, at the top, in the world, and in the deal', () => {
    const s = newGame({ seed: 'save-2', applicant: '' }) as GameState & { later?: unknown };
    s.later = { made: [1, 2, 3] };
    (s.world as unknown as Record<string, unknown>).later = 4;
    (s.laws as unknown as Record<string, unknown>).later = 'kept';
    const loaded = roundTrip(s);
    expect(loaded.state).toEqual(s);
    expect(hashState(loaded.state)).toBe(hashState(s));
  });
});

describe('what the seed rebuilds is left out', () => {
  it('no cells but those changed, no site, no dealt cores, modifiers, feeds, or pairings; the flaws kept', () => {
    const r = playScene('wrong');
    const text = writeSave(r.state, r.recorded, {}, VERSION);
    const env = JSON.parse(text) as Record<string, unknown> & { state: Record<string, Record<string, unknown>> };
    expect(env.game).toBe(GAME);
    expect(env.schema).toBe(SCHEMA);
    expect(env.version).toBe(VERSION);
    expect(Object.keys(env.state.world!).sort()).toEqual(['changed', 'h', 'rev', 'seaRow', 'w']);
    expect(env.state.world!.changed).toHaveLength(changedCells(r.state).length * 2);
    expect(Object.keys(env.state.laws!)).toEqual(['flaws']);
    // Well under the state: the grid alone is most of it.
    expect(text.length * 3).toBeLessThan(JSON.stringify(r.state).length);
  });
});

describe('a save that is not this schema or this game is refused', () => {
  const good = writeSave(newGame({ seed: 'save-3', applicant: '' }), [], {}, VERSION);
  const as = (patch: Record<string, unknown>) => JSON.stringify({ ...(JSON.parse(good) as object), ...patch });

  it('another schema, older or newer, naming the edition that wrote it', () => {
    expect(readSave(as({ schema: SCHEMA - 1, version: 'v0.0.9 old' }))).toEqual({ ok: false, key: 'save.refused.older', slots: { version: 'v0.0.9 old' } });
    expect(readSave(as({ schema: SCHEMA + 1, version: 'v9.0.0 new' }))).toEqual({ ok: false, key: 'save.refused.newer', slots: { version: 'v9.0.0 new' } });
  });

  it("another game's", () => {
    expect(readSave(as({ game: 'deadhead' }))).toEqual({ ok: false, key: 'save.refused.otherGame', slots: { game: 'deadhead' } });
  });

  it("text that isn't a save, or this game's header with no run under it", () => {
    for (const t of ['', 'a letter of complaint', '[]', '{"game":"results-may-vary"}', as({ state: null }), as({ record: {} }), as({ guesses: [] })]) {
      expect(readSave(t), t.slice(0, 60)).toEqual({ ok: false, key: 'save.refused.notSave', slots: {} });
    }
  });

  it('every refusal and failure has its line in the text table', () => {
    for (const key of ['save.refused.notSave', 'save.refused.otherGame', 'save.refused.older', 'save.refused.newer', 'save.failed', 'save.unreadable']) {
      expect(TEXT[key], key).toBeTruthy();
    }
  });
});
