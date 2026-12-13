import { describe, expect, it } from 'vitest';
import type { DeskContent } from '../../src/desk/content.ts';
import { Desk, type Change } from '../../src/desk/desk.ts';
import { revise, sessionKey } from '../../src/desk/session.ts';
import type { Band } from '../../src/music/engine.ts';
import { pieceMidi, readPieceMidi } from '../../src/music/exchange.ts';
import { parse } from '../../src/music/score.ts';
import { PIECE, type TestVoice } from '../music/piece.ts';

const VOICES: TestVoice[] = ['drum', 'strings', 'brass', 'cymbal', 'choir'];

/** A desk over the test piece (and a second, faster one), a band of silent instruments, and storage that is a map. */
function desk(saved?: string) {
  const seats = { strings: { level: 0.18, pan: 0 }, brass: { level: 0.26, pan: 0.2 } };
  const hall = { low: 2.6 };
  const seat = { level: 1, pan: 0, wet: 0, loose: 0 };
  const band: Band<TestVoice> = {
    level: 1,
    seats: Object.fromEntries(VOICES.map((v) => [v, seat])) as Band<TestVoice>['seats'],
    instruments: Object.fromEntries(VOICES.map((v) => [v, () => {}])) as unknown as Band<TestVoice>['instruments'],
    random: () => 0,
  };
  const content: DeskContent<TestVoice> = {
    slug: 'test-game',
    title: 'Test',
    pieces: [
      { id: 'test', label: 'Test', piece: PIECE },
      { id: 'second', label: 'Second', piece: { ...PIECE, id: 'second', tempo: 150 } },
    ],
    band,
    tables: [
      { id: 'seats', label: 'Seats', root: seats, takes: 'retune' },
      { id: 'hall', label: 'Hall', root: hall, takes: 'rebuild' },
    ],
  };
  const store = new Map<string, string>(saved ? [[sessionKey('test-game'), saved]] : []);
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) } as unknown as Storage;
  const d = new Desk(content, storage);
  const told: Change[] = [];
  d.on((what) => told.push(what));
  const kept = () => (store.has(sessionKey('test-game')) ? JSON.parse(store.get(sessionKey('test-game'))!) : null);
  return { d, seats, hall, told, kept, store };
}

describe('the desk', () => {
  it('starts with the first piece as shipped, on a copy the piece itself never sees', () => {
    const { d, kept } = desk();
    expect(d.pieceId).toBe('test');
    expect(d.live).toEqual(PIECE);
    expect(d.live).not.toBe(PIECE);
    expect(kept()).toBeNull();
  });

  it("changes a part in the working piece, keeps it in the browser, and drops a change that is the score's own value", () => {
    const { d, kept, told } = desk();
    const live = d.live;
    d.editPart('ground', { gain: 0.8, voice: 'choir' });
    // The same object the player holds, with the change in.
    expect(d.live).toBe(live);
    expect(live.layers.ground).toMatchObject({ gain: 0.8, voice: 'choir' });
    expect(PIECE.layers.ground).toMatchObject({ gain: 0.5, voice: 'strings' });
    expect(kept().pieces).toEqual({ test: { parts: { ground: { gain: 0.8, voice: 'choir' } } } });
    expect(told).toEqual(['parts']);
    d.editPart('ground', { gain: 0.5 });
    expect(kept().pieces).toEqual({ test: { parts: { ground: { voice: 'choir' } } } });
    d.editPart('ground', { voice: 'strings' });
    expect(kept()).toBeNull();
    expect(d.live).toEqual(PIECE);
  });

  it('moves a layer between levels, and back', () => {
    const { d, kept } = desk();
    d.editPart('brass', { levels: [3] });
    expect(d.live.levels.map((ids) => ids.includes('brass'))).toEqual([false, false, false, true]);
    d.editPart('brass', { levels: [3, 2] });
    expect(kept()).toBeNull();
    expect(d.live.levels).toEqual(PIECE.levels);
  });

  it("changes a piece's tempo and thresholds, and puts a part or the whole piece back", () => {
    const { d, kept } = desk();
    d.editPiece({ tempo: 96 });
    d.editPiece({ thresholds: [0.1, 0.4, 0.7] });
    d.editPart('top', { gain: 0.9 });
    expect(d.live.tempo).toBe(96);
    expect(d.live.thresholds).toEqual([0.1, 0.4, 0.7]);
    d.editPiece({ tempo: undefined });
    expect(d.live.tempo).toBe(120);
    d.resetPiece('top');
    expect(kept().pieces).toEqual({ test: { thresholds: [0.1, 0.4, 0.7] } });
    d.resetPiece();
    expect(kept()).toBeNull();
    expect(d.live).toEqual(PIECE);
  });

  it('keeps each piece its own changes', () => {
    const { d, kept } = desk();
    d.editPart('ground', { gain: 0.8 });
    d.select('second');
    expect(d.live.id).toBe('second');
    expect(d.live.tempo).toBe(150);
    expect(d.live.layers.ground!.gain).toBe(0.5);
    d.editPiece({ tempo: 140 });
    d.select('test');
    expect(d.live.layers.ground!.gain).toBe(0.8);
    expect(d.live.tempo).toBe(120);
    expect(Object.keys(kept().pieces).sort()).toEqual(['second', 'test']);
  });

  it('changes a setting in its table, keeps it, and resets it', () => {
    const { d, seats, hall, kept, told } = desk();
    d.setting('seats', 'brass.pan', -0.5);
    d.setting('hall', 'low', 4);
    expect(seats.brass.pan).toBe(-0.5);
    expect(hall.low).toBe(4);
    expect(kept().settings).toEqual({ seats: { 'brass.pan': -0.5 }, hall: { low: 4 } });
    expect(told).toEqual(['settings', 'settings']);
    // Not a setting: nothing changes and nothing is said.
    d.setting('seats', 'brass.gone', 1);
    expect(told).toHaveLength(2);
    d.resetSettings('seats', 'brass.pan');
    expect(seats.brass.pan).toBe(0.2);
    d.resetSettings();
    expect(hall.low).toBe(2.6);
    expect(kept()).toBeNull();
  });

  it('comes back as it was left: the saved session is on the tables and in the pieces', () => {
    const first = desk();
    first.d.setting('seats', 'strings.level', 0.3);
    first.d.editPart('ground', { gain: 0.8 });
    first.d.setNotes('More strings.');
    const again = desk(first.store.get(sessionKey('test-game')));
    expect(again.seats.strings.level).toBe(0.3);
    expect(again.d.live.layers.ground!.gain).toBe(0.8);
    expect(again.d.session.notes).toBe('More strings.');
  });

  it('saves to a file\'s text and opens one in place of what it has, naming settings the game no longer has', () => {
    const from = desk();
    from.d.setting('seats', 'brass.pan', -0.5);
    from.d.editPart('ground', { gain: 0.8 });
    const text = from.d.file();
    const into = desk();
    into.d.setting('hall', 'low', 9);
    expect(into.d.load(text)).toEqual([]);
    expect(into.seats.brass.pan).toBe(-0.5);
    expect(into.hall.low).toBe(2.6);
    expect(into.d.live.layers.ground!.gain).toBe(0.8);
    expect(into.told.at(-1)).toBe('session');
    const old = JSON.parse(text);
    old.settings.seats['brass.reverb'] = 1;
    expect(into.d.load(JSON.stringify(old))).toEqual(['seats: brass.reverb']);
    expect(() => into.d.load('{"version":1,"game":"other"}')).toThrow(/other/);
    expect(() => into.d.load('not json')).toThrow();
    // A file that couldn't be read leaves what was there.
    expect(into.seats.brass.pan).toBe(-0.5);
    into.d.resetAll();
    expect(into.seats.brass.pan).toBe(0.2);
    expect(into.d.live).toEqual(PIECE);
    expect(into.kept()).toBeNull();
  });

  it('brings a MIDI file in: the piece its name says, the changed parts played, the report of what was read', () => {
    const { d, kept } = desk();
    d.editPart('brass', { gain: 0.6 });
    const second = d.content.pieces[1]!.piece;
    const changed = revise(second, { parts: { brass: { notation: 'G3:1 A3:1 C4:2' }, counter: { voice: 'choir', notation: 'A3:4' } } }, { voices: VOICES });
    const got = d.importMidi(pieceMidi(changed), 'Second-v2.mid');
    expect(got.piece).toBe('second');
    expect(d.pieceId).toBe('second');
    expect(got.taken!.taken.sort()).toEqual(['brass', 'counter']);
    expect(got.problems).toEqual([]);
    expect(d.live.layers.brass!.bars).toEqual(parse('G3:1 A3:1 C4:2', 4));
    expect(d.live.layers.counter).toMatchObject({ voice: 'choir', gain: 0.3 });
    // The other piece's own change is untouched.
    expect(kept().pieces.test).toEqual({ parts: { brass: { gain: 0.6 } } });
    // What the desk holds can be written out and reads back as itself.
    expect(readPieceMidi(d.midi(), d.live).parts.every((p) => !p.changed)).toBe(true);
  });

  it('takes nothing from a file in another meter, and leaves the piece as it was', () => {
    const { d } = desk();
    d.editPart('ground', { gain: 0.8 });
    const waltz = { ...PIECE, beatsPerBar: 3, layers: { pulse: { voice: 'drum' as const, gain: 1, bars: parse('C2:1*3', 3) } }, levels: [['pulse']], thresholds: [], stingers: {}, themes: {}, rises: {} };
    const got = d.importMidi(pieceMidi(waltz), 'test.mid');
    expect(got.taken).toBeNull();
    expect(got.read.problems.join(' ')).toMatch(/3\/4/);
    expect(d.live.layers.ground!.gain).toBe(0.8);
  });

  it('holds the heat, adds what events bump it by, and tells the fight', () => {
    const { d, told } = desk();
    d.setHeat(0.3);
    d.addHeat(0.25);
    expect(d.heatNow).toBeCloseTo(0.55);
    d.addHeat(2);
    expect(d.heatNow).toBe(1);
    d.setTheme('giant', true);
    expect([...d.present]).toEqual(['giant']);
    d.endTheme('giant');
    expect([...d.present]).toEqual([]);
    d.endTheme('giant');
    expect(told).toEqual(['fight', 'fight', 'fight', 'fight', 'fight']);
  });

  it('mutes and solos for listening only: a solo silences everything else', () => {
    const { d, kept } = desk();
    d.toggle('muted', 'ground');
    expect(d.sounds('ground')).toBe(false);
    expect(d.sounds('pulse')).toBe(true);
    d.toggle('solo', 'brass');
    expect(d.sounds('pulse')).toBe(false);
    expect(d.sounds('brass')).toBe(true);
    d.toggle('solo', 'brass');
    d.toggle('muted', 'ground');
    expect(d.sounds('ground')).toBe(true);
    expect(kept()).toBeNull();
  });

  it('says in words what it has changed', () => {
    const { d } = desk();
    expect(d.report()).toBe('Nothing is changed.\n');
    d.editPart('ground', { gain: 0.8 });
    d.setting('seats', 'brass.pan', -0.5);
    expect(d.report()).toContain('ground: gain 0.5 -> 0.8');
    expect(d.report()).toContain('Seats\n  brass.pan: 0.2 -> -0.5');
  });
});
