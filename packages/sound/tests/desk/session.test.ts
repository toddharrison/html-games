import { describe, expect, it } from 'vitest';
import { emptySession, isEmpty, readSession, report, revise, sessionKey, storedSession, takeRead, type DeskSession } from '../../src/desk/session.ts';
import { Settings } from '../../src/desk/settings.ts';
import { barEvents, Director } from '../../src/music/director.ts';
import { pieceMidi, readPieceMidi } from '../../src/music/exchange.ts';
import { layer, parse } from '../../src/music/score.ts';
import { PIECE, type TestVoice } from '../music/piece.ts';

const VOICES: TestVoice[] = ['drum', 'strings', 'brass', 'cymbal', 'choir'];

describe('revise', () => {
  it('gives the piece back, copied, when nothing is changed', () => {
    const out = revise(PIECE, undefined);
    expect(out).toEqual(PIECE);
    expect(out).not.toBe(PIECE);
    expect(out.layers).not.toBe(PIECE.layers);
    expect(out.levels[0]).not.toBe(PIECE.levels[0]);
  });

  it('changes a layer\'s gain, voice, and notes, and leaves the piece it was given alone', () => {
    const out = revise(PIECE, { tempo: 96, parts: { ground: { gain: 0.8, voice: 'choir', notation: 'E3:4 | F3:2 G3:2' } } }, { voices: VOICES });
    expect(out.tempo).toBe(96);
    expect(out.layers.ground).toEqual({ voice: 'choir', gain: 0.8, bars: parse('E3:4 | F3:2 G3:2', 4) });
    expect(PIECE.layers.ground!.voice).toBe('strings');
    expect(PIECE.tempo).toBe(120);
    // What plays is the changed part.
    const notes = barEvents(out, new Director(out).next({ heat: 0.2, themes: [] }));
    expect(notes.filter((n) => n.track === 'ground').map((n) => [n.voice, n.pitch, n.vel])).toEqual([['choir', 52, 0.7 * 0.8]]);
  });

  it('changes a stinger\'s part by the director\'s name for it', () => {
    const out = revise(PIECE, { parts: { 'fanfare.1': { gain: 0.5, notation: 'E4:2! E4:2' } } });
    expect(out.stingers.fanfare!.parts[1]).toEqual({ voice: 'cymbal', gain: 0.5, bars: parse('E4:2! E4:2', 4) });
    expect(out.stingers.fanfare!.parts[0]).toEqual(PIECE.stingers.fanfare!.parts[0]);
    expect(PIECE.stingers.fanfare!.parts[1]!.gain).toBe(1);
  });

  it('moves a layer to the levels it is given', () => {
    const out = revise(PIECE, { parts: { brass: { levels: [1, 3] } } });
    expect(out.levels).toEqual([['pulse'], ['pulse', 'ground', 'brass'], ['pulse', 'ground'], ['pulse', 'ground', 'top', 'brass']]);
  });

  it('adds a part new to the score as a layer, at every level until it has its own', () => {
    const out = revise(PIECE, { parts: { counter: { voice: 'choir', notation: 'A3:4' } } }, { voices: VOICES });
    expect(out.layers.counter).toEqual({ voice: 'choir', gain: 0.3, bars: parse('A3:4', 4) });
    expect(out.levels.every((ids) => ids.includes('counter'))).toBe(true);
    const placed = revise(PIECE, { parts: { counter: { voice: 'choir', gain: 0.5, notation: 'A3:4', levels: [3] } } }, { voices: VOICES });
    expect(placed.levels.map((ids) => ids.includes('counter'))).toEqual([false, false, false, true]);
    expect(placed.layers.counter!.gain).toBe(0.5);
  });

  it('leaves out what it cannot play, says so, and applies the rest', () => {
    const problems: string[] = [];
    const out = revise(
      PIECE,
      { tempo: 0, thresholds: [0.1], parts: { ground: { voice: 'kazoo', gain: 0.4 }, brass: { notation: 'G3:2 C4:1' }, extra: { voice: 'choir' } } },
      { voices: VOICES, problems },
    );
    expect(out.tempo).toBe(120);
    expect(out.thresholds).toEqual(PIECE.thresholds);
    expect(out.layers.ground).toEqual({ ...PIECE.layers.ground!, gain: 0.4 });
    expect(out.layers.brass).toEqual(PIECE.layers.brass);
    expect(out.layers.extra).toBeUndefined();
    expect(problems).toHaveLength(5);
    expect(problems.join('\n')).toMatch(/kazoo/);
    expect(problems.join('\n')).toMatch(/brass: its notes can't be read \(bar 1: 3 beats, not 4\)/);
  });
});

describe('takeRead', () => {
  /** The piece's file with these changes made to it, as a DAW would send it back. */
  const file = (change: Parameters<typeof revise>[1]) => readPieceMidi(pieceMidi(revise(PIECE, change, { voices: VOICES })), PIECE);

  it('takes the parts a file changes, and nothing else', () => {
    const { edit, taken, restored, left } = takeRead(undefined, file({ parts: { brass: { notation: 'G3:1 A3:1 C4:2' } } }));
    expect(taken).toEqual(['brass']);
    expect(restored).toEqual([]);
    expect(left).toEqual([]);
    expect(edit).toEqual({ parts: { brass: { notation: 'G3:1 A3 C4:2' } } });
    expect(revise(PIECE, edit).layers.brass!.bars).toEqual(parse('G3:1 A3:1 C4:2', 4));
  });

  it('takes the file\'s tempo, a part moved to another voice, and a part new to the score', () => {
    const read = file({ tempo: 132, parts: { ground: { voice: 'choir' }, counter: { voice: 'choir', notation: 'A3:4' } } });
    const { edit, taken } = takeRead(undefined, read);
    expect(taken.sort()).toEqual(['counter', 'ground']);
    expect(edit.tempo).toBe(132);
    expect(edit.parts).toEqual({ ground: { voice: 'choir' }, counter: { voice: 'choir', notation: 'A3:4' } });
  });

  it('is the whole truth about notes: a later file as the score has a part puts the score\'s back, and keeps its gain and levels', () => {
    const first = takeRead({ thresholds: [0.1, 0.2, 0.3], parts: { brass: { gain: 0.5, levels: [3] } } }, file({ tempo: 100, parts: { brass: { notation: 'G3:4' }, counter: { voice: 'choir', notation: 'A3:4' } } }));
    expect(first.edit.parts!.brass).toEqual({ gain: 0.5, levels: [3], notation: 'G3:4' });
    const second = takeRead(first.edit, file(undefined));
    expect(second.restored.sort()).toEqual(['brass', 'counter']);
    expect(second.taken).toEqual([]);
    expect(second.edit).toEqual({ thresholds: [0.1, 0.2, 0.3], parts: { brass: { gain: 0.5, levels: [3] } } });
  });
});

describe('a session', () => {
  const session: DeskSession = { version: 1, game: 'test-game', settings: { seats: { 'brass.pan': -0.4 } }, pieces: { test: { tempo: 96, parts: { ground: { gain: 0.8 }, brass: { notation: 'G3:4', levels: [3] } } } }, notes: 'Brass alone at the top.' };

  it('is empty until something is changed', () => {
    expect(isEmpty(emptySession('test-game'))).toBe(true);
    expect(isEmpty({ ...emptySession('test-game'), pieces: { test: {} } })).toBe(true);
    expect(isEmpty(session)).toBe(false);
    expect(isEmpty({ ...emptySession('test-game'), notes: 'x' })).toBe(false);
  });

  it('reads back from its own text, and refuses what is not one', () => {
    expect(readSession(JSON.parse(JSON.stringify(session)), 'test-game')).toEqual(session);
    expect(() => readSession({ ...session, game: 'other' }, 'test-game')).toThrow(/other/);
    expect(() => readSession({ ...session, version: 2 }, 'test-game')).toThrow(/version 2/);
    expect(() => readSession('nope', 'test-game')).toThrow();
    expect(readSession({ version: 1, game: 'test-game' }, 'test-game')).toEqual(emptySession('test-game'));
  });

  it('is found in storage under the game\'s own key, or not at all', () => {
    const store = new Map([[sessionKey('test-game'), JSON.stringify(session)]]);
    const storage = { getItem: (k: string) => store.get(k) ?? null };
    expect(sessionKey('test-game')).toBe('test-game/sound-desk');
    expect(storedSession('test-game', storage)).toEqual(session);
    expect(storedSession('other-game', storage)).toBeNull();
    store.set(sessionKey('test-game'), '{not json');
    expect(storedSession('test-game', storage)).toBeNull();
    expect(storedSession('test-game', undefined)).toBeNull();
  });

  it('says what it changes against the score and the defaults', () => {
    const settings = new Settings({ seats: { brass: { pan: 0.2 } } });
    const text = report(session, { test: PIECE }, settings, { seats: 'Seats' });
    expect(text).toContain('tempo 120 -> 96');
    expect(text).toContain('ground: gain 0.5 -> 0.8');
    expect(text).toContain('brass: plays at levels 2, 3 -> level 3; new notes:');
    expect(text).toContain('      G3:4 |');
    expect(text).toContain('Seats\n  brass.pan: 0.2 -> -0.4');
    expect(text).toContain('Brass alone at the top.');
    expect(report(emptySession('test-game'), { test: PIECE })).toBe('Nothing is changed.\n');
  });

  it('keeps a layer written with the helper playable through a round trip of every change at once', () => {
    const edit = { parts: { top: { voice: 'choir', gain: 0.4, notation: 'C5:2 D5:2 | E5:4', levels: [2, 3] } } };
    const out = revise(PIECE, edit, { voices: VOICES });
    expect(out.layers.top).toEqual(layer('choir', 0.4, 'C5:2 D5:2 | E5:4', 4));
    expect(out.levels[2]).toContain('top');
  });
});
