import { describe, expect, it } from 'vitest';
import { emptySession, filesOf, isEmpty, NEW_RECORDING_GAIN, placeOf, readSession, report, revise, sessionKey, settle, storedSession, takeRead, type DeskSession } from '../../src/desk/session.ts';
import { Settings } from '../../src/desk/settings.ts';
import { barEvents, Director, timeline } from '../../src/music/director.ts';
import { pieceMidi, readPieceMidi } from '../../src/music/exchange.ts';
import { layer, parse, type Piece } from '../../src/music/score.ts';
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

describe('a session beyond the notes', () => {
  it('puts a layer among a theme\'s own, and takes it out', () => {
    const out = revise(PIECE, { parts: { top: { themes: ['giant'] }, 'giant.march': { themes: [] } } }, { voices: VOICES });
    expect(out.themes.giant!.layers).toEqual(['top']);
    expect(PIECE.themes.giant!.layers).toEqual(['giant.march']);
    // Its levels are left as they were.
    expect(placeOf(out, 'top')).toEqual({ levels: [3], themes: ['giant'] });
    // With the giant there, at a level that hasn't got it, it plays.
    expect(new Director(out).next({ heat: 0.2, themes: ['giant'] }).layers).toContain('top');
  });

  it('a new part given only a theme plays in that theme and at no level', () => {
    const out = revise(PIECE, { parts: { drums: { voice: 'drum', notation: 'C2:1*4', themes: ['giant'] } } }, { voices: VOICES });
    expect(placeOf(out, 'drums')).toEqual({ levels: [], themes: ['giant'] });
  });

  it('adds a part new to a stinger after the ones it has', () => {
    const problems: string[] = [];
    const out = revise(PIECE, { parts: { 'giant.1': { voice: 'cymbal', notation: 'E4:4!', gain: 0.4 }, 'giant.3': { voice: 'cymbal', notation: 'E4:4!' } } }, { voices: VOICES, problems });
    expect(out.stingers.giant!.parts).toHaveLength(2);
    expect(out.stingers.giant!.parts[1]).toEqual({ voice: 'cymbal', gain: 0.4, bars: parse('E4:4!', 4) });
    expect(PIECE.stingers.giant!.parts).toHaveLength(1);
    // One past the next is not a part of the stinger: it would be a layer of that name, at every level.
    expect(out.layers['giant.3']).toBeDefined();
    expect(problems).toEqual([]);
  });

  it('changes what a stinger silences, a new part or a recording among them', () => {
    const problems: string[] = [];
    const out = revise(
      PIECE,
      { parts: { counter: { voice: 'strings', notation: 'E4:4' } }, recordings: { bed: { file: 'bed.wav', bars: 2 } }, stingers: { giant: { mutes: ['pulse', 'counter', 'bed', 'gone'] }, arrival: { mutes: ['top'] }, nope: { mutes: [] } } },
      { voices: VOICES, problems },
    );
    expect(out.stingers.giant!.mutes).toEqual(['pulse', 'counter', 'bed']);
    expect(out.stingers.arrival!.mutes).toEqual(['top']);
    expect(PIECE.stingers.giant!.mutes).toEqual(['brass']);
    expect(problems).toEqual(["test: giant: it can't silence gone (not in the piece)", 'test: no stinger "nope"']);
    const d = new Director(out);
    d.next({ heat: 0.5, themes: [] });
    expect(d.next({ heat: 0.5, themes: ['giant'] }).layers).toEqual(['brass', 'giant.march']);
  });

  it('adds a recording at every level until it has its own, and changes one it has', () => {
    const out = revise(PIECE, { recordings: { bed: { file: 'bed.wav', bars: 4, tempo: 118, facts: { bytes: 10, seconds: 8, channels: 2 } } } });
    expect(out.recordings).toEqual({ bed: { file: 'bed.wav', gain: NEW_RECORDING_GAIN, bars: 4, tempo: 118 } });
    expect(placeOf(out, 'bed')).toEqual({ levels: [0, 1, 2, 3], themes: [] });
    expect(PIECE.recordings).toBeUndefined();

    const shipped = { ...PIECE, recordings: { bed: { file: 'bed.wav', gain: 0.4, bars: 2 } }, levels: PIECE.levels.map((ids, i) => (i === 3 ? [...ids, 'bed'] : ids)) };
    const again = revise(shipped, { recordings: { bed: { gain: 0.7, keeps: 'pitch', levels: [2, 3], themes: ['giant'] } } });
    expect(again.recordings!.bed).toEqual({ file: 'bed.wav', gain: 0.7, bars: 2, keeps: 'pitch' });
    expect(placeOf(again, 'bed')).toEqual({ levels: [2, 3], themes: ['giant'] });
    expect(shipped.recordings.bed.gain).toBe(0.4);
  });

  it('leaves out a recording it cannot play, or one with a part\'s name, and says so', () => {
    const problems: string[] = [];
    const out = revise(PIECE, { recordings: { bed: { file: 'bed.wav' }, slow: { file: 'slow.wav', bars: 2, tempo: 0 }, pulse: { file: 'pulse.wav', bars: 1 } } }, { problems });
    expect(out.recordings).toBeUndefined();
    expect(problems).toHaveLength(3);
    expect(problems[2]).toBe('test: pulse: a part has this name; the recording is left out');
  });

  it('a MIDI file taken in keeps the themes, the silences, and the recordings', () => {
    const edit = { parts: { ground: { themes: ['giant'], gain: 0.4 } }, stingers: { giant: { mutes: [] } }, recordings: { bed: { file: 'bed.wav', bars: 2 } } };
    const taken = takeRead(edit, readPieceMidi(pieceMidi(PIECE), PIECE));
    expect(taken.edit).toEqual(edit);
  });

  it('is not empty with only a silence or a recording changed', () => {
    expect(isEmpty({ ...emptySession('g'), pieces: { test: { stingers: { giant: { mutes: [] } } } } })).toBe(false);
    expect(isEmpty({ ...emptySession('g'), pieces: { test: { recordings: { bed: { file: 'bed.wav', bars: 2 } } } } })).toBe(false);
  });

  it('says everything that places a recording, what goes where, and which sound files go with it', () => {
    const session: DeskSession = {
      ...emptySession('test-game'),
      pieces: {
        test: {
          parts: { counter: { voice: 'strings', notation: 'E4:4', themes: ['giant'] }, 'giant.1': { voice: 'cymbal', notation: 'E4:4!' }, top: { themes: ['giant'] } },
          stingers: { giant: { mutes: [] } },
          recordings: { bed: { file: 'Bed v2.wav', bars: 4, tempo: 100, lead: 0.25, fadeOut: 4, keeps: 'pitch', levels: [2, 3], facts: { bytes: 4_233_644, seconds: 9.85, channels: 2, sha256: 'abc123' } } },
        },
      },
    };
    expect(filesOf(session)).toEqual([{ file: 'Bed v2.wav', facts: session.pieces.test!.recordings!.bed!.facts, pieces: ['test'] }]);
    expect(report(session, { test: PIECE }).split('\n')).toEqual([
      'test',
      '  counter: new, a layer; voice strings; gain 0.3 (not set); plays at no level, while giant is present; new notes:',
      '      E4:4 |',
      '  giant.1: new, a part of the stinger giant; voice cymbal; gain 0.3 (not set); new notes:',
      '      E4:4! |',
      '  top: plays at level 3 -> level 3, while giant is present',
      '  stinger giant: while it plays, silent: brass -> nothing',
      '  recording bed (new): file Bed v2.wav',
      '      the file: 4.2 MB (4233644 bytes), 9.85 s, 2 channels, sha256 abc123',
      '      gain 0.5; 4 bars recorded at 100 beats a minute (2.4 s a bar, 9.6 s in all); its first downbeat 0.25 s into the file',
      '      comes in over 2 s, goes out over 4 s; when the tempo moves it keeps its pitch (each bar starts on the downbeat at its own speed)',
      '      plays at levels 2, 3',
      '',
      'Sound files that go with this (the recordings above play them)',
      '  Bed v2.wav: 4.2 MB, 9.85 s (test)',
      '',
    ]);
  });
});

describe('a session read against the score as it now ships', () => {
  /** What a session made against the test piece asked for, now in the score itself, written another way. */
  const SHIPPED: Piece<TestVoice> = {
    ...PIECE,
    layers: { ...PIECE.layers, ground: layer('strings', 0.5, 'C3:2 E3 | D3:4', 4), counter: layer('strings', 0.4, 'E4:1 E4 E4 E4', 4) },
    levels: PIECE.levels.map((ids, i) => (i >= 2 ? [...ids, 'bed'] : ids)),
    stingers: { ...PIECE.stingers, giant: { ...PIECE.stingers.giant!, mutes: ['brass', 'counter'] } },
    themes: { giant: { ...PIECE.themes.giant!, layers: ['giant.march', 'counter'] } },
    recordings: { bed: { file: 'Bed v2.wav', gain: 0.5, bars: 4, tempo: 100, lead: 0, fadeOut: 2 } },
  };
  /** The session as it was saved, before the score took it in. */
  const SAVED: DeskSession = {
    ...emptySession('test-game'),
    pieces: {
      test: {
        parts: { ground: { notation: 'C3:2 E3:2 | D3:4' }, counter: { voice: 'strings', gain: 0.4, notation: 'E4:1*4', themes: ['giant'] } },
        stingers: { giant: { mutes: ['counter', 'brass'] } },
        recordings: { bed: { file: 'Bed v2.wav', gain: 0.5, bars: 4, tempo: 100, levels: [2, 3], facts: { bytes: 4_233_644, seconds: 9.85, channels: 2, sha256: 'abc123' } } },
      },
    },
    notes: 'The bed is for the hot bars.',
  };
  const inputs = [0.5, 0.8, 0.8, 0.2, 0.2, 0.2].map((heat, i) => ({ heat, themes: i >= 2 && i < 4 ? ['giant'] : [] }));

  it('was a change against the score it was made on', () => {
    expect(report(SAVED, { test: PIECE })).toContain('counter: new, a layer');
    expect(timeline(revise(PIECE, SAVED.pieces.test), inputs)).not.toEqual(timeline(PIECE, inputs));
  });

  it('lists nothing and plays the score once when the score has every change, keeping its notes', () => {
    const settled = settle(SAVED, { test: SHIPPED });
    expect(settled.pieces).toEqual({});
    expect(settled.notes).toBe(SAVED.notes);
    expect(report(SAVED, { test: SHIPPED })).toBe('Notes\n  The bed is for the hot bars.\n');
    // Played with the session or without it, the same bars, and no part or recording twice.
    const revised = revise(SHIPPED, SAVED.pieces.test);
    expect(timeline(revised, inputs)).toEqual(timeline(SHIPPED, inputs));
    expect(revised.themes.giant!.layers).toEqual(['giant.march', 'counter']);
    expect(Object.keys(revised.recordings!)).toEqual(['bed']);
    expect(filesOf(settled)).toEqual([]);
  });

  it('still lists and plays a real difference among them, and only it', () => {
    const one: DeskSession = structuredClone(SAVED);
    one.pieces.test!.parts!.ground!.gain = 0.6;
    one.pieces.test!.recordings!.bed!.fadeIn = 4;
    expect(settle(one, { test: SHIPPED }).pieces).toEqual({ test: { parts: { ground: { gain: 0.6 } }, recordings: { bed: { fadeIn: 4, facts: SAVED.pieces.test!.recordings!.bed!.facts } } } });
    const said = report(one, { test: SHIPPED }).split('\n');
    expect(said.slice(0, 2)).toEqual(['test', '  ground: gain 0.5 -> 0.6']);
    expect(said).toContain('      comes in over 4 s, goes out over 2 s; when the tempo moves it keeps time (its speed and pitch follow the tempo)');
    expect(said.filter((l) => l.includes('counter'))).toEqual([]);
    const revised = revise(SHIPPED, one.pieces.test);
    expect(revised.layers.ground!.gain).toBe(0.6);
    expect(revised.recordings!.bed!.fadeIn).toBe(4);
  });

  it('opens a version 1 session saved before, and keeps what it changes', () => {
    const before = JSON.parse('{"version":1,"game":"test-game","settings":{"seats":{"brass.pan":-0.4}},"pieces":{"test":{"tempo":96,"parts":{"ground":{"gain":0.8}}}},"notes":""}');
    const read = readSession(before, 'test-game');
    expect(settle(read, { test: PIECE })).toEqual(before);
    expect(report(read, { test: PIECE })).toContain('ground: gain 0.5 -> 0.8');
  });
});
