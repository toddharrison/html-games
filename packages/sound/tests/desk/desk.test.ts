import { describe, expect, it, vi } from 'vitest';
import type { DeskContent } from '../../src/desk/content.ts';
import { Desk, type Change } from '../../src/desk/desk.ts';
import { memoryRecordings, type RecordingStore } from '../../src/desk/recordings.ts';
import { revise, sessionKey } from '../../src/desk/session.ts';
import type { Band } from '../../src/music/engine.ts';
import { layout, pieceMidi, readPieceMidi } from '../../src/music/exchange.ts';
import { encodeMidi, readMidi } from '../../src/music/midi.ts';
import { unzip } from '../../src/zip.ts';
import { parse } from '../../src/music/score.ts';
import { fakeContext } from '../fakeAudio.ts';
import { PIECE, type TestVoice } from '../music/piece.ts';

const VOICES: TestVoice[] = ['drum', 'strings', 'brass', 'cymbal', 'choir'];

/** A desk over the test piece (and a second, faster one), a band of silent instruments, and storage that is a map. */
function desk(saved?: string, more: Partial<DeskContent<TestVoice>> = {}, recordings?: RecordingStore) {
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
  const d = new Desk({ ...content, ...more }, storage, recordings);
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

  it('puts a MIDI track new to the score on the stands whatever it is called, on a voice that can then be changed', () => {
    const { d } = desk();
    const file = readMidi(pieceMidi(PIECE));
    const Q = file.ppq;
    file.tracks.push({ name: 'Track 9', notes: [{ tick: 0, ticks: 4 * Q, pitch: 64, velocity: 106 }] });
    file.tracks.push({ name: 'Choir pad', notes: [{ tick: 3 * 4 * Q, ticks: 4 * Q, pitch: 60, velocity: 106 }] });
    const got = d.importMidi(encodeMidi(file), 'test.mid');
    expect(got.read.problems).toEqual([]);
    expect(got.problems).toEqual([]);
    expect(got.taken!.taken).toEqual(['Track 9', 'giant.1']);
    // The band's first voice, unless the game names another; the choir from its track's name.
    expect(d.live.layers['Track 9']).toMatchObject({ voice: 'drum', gain: 0.3 });
    expect(d.live.stingers.giant!.parts[1]).toMatchObject({ voice: 'choir' });
    expect(layout(d.live).parts.map((p) => p.name)).toEqual(expect.arrayContaining(['Track 9', 'giant.1']));
    d.editPart('Track 9', { voice: 'strings', levels: [], themes: ['giant'] });
    d.editPart('giant.1', { voice: 'cymbal', gain: 0.5 });
    expect(d.live.layers['Track 9']!.voice).toBe('strings');
    expect(d.live.themes.giant!.layers).toEqual(['giant.march', 'Track 9']);
    expect(d.live.levels.flat()).not.toContain('Track 9');
    expect(d.live.stingers.giant!.parts[1]).toMatchObject({ voice: 'cymbal', gain: 0.5 });
    // Taken out again, the piece is the score's.
    d.resetPiece('Track 9');
    d.resetPiece('giant.1');
    expect(d.live).toEqual(PIECE);
  });

  it('puts a part of the score among a theme\'s layers, and its own themes are no change', () => {
    const { d, kept } = desk();
    d.editPart('top', { themes: ['giant'] });
    expect(kept().pieces.test).toEqual({ parts: { top: { themes: ['giant'] } } });
    d.editPart('top', { themes: [] });
    expect(kept()).toBeNull();
    d.editPart('giant.march', { themes: ['giant'] });
    expect(kept()).toBeNull();
  });

  it('changes what a stinger silences, and the score\'s own list is no change', () => {
    const { d, kept, told } = desk();
    d.editStinger('giant', ['brass', 'pulse']);
    expect(d.live.stingers.giant!.mutes).toEqual(['brass', 'pulse']);
    expect(kept().pieces.test).toEqual({ stingers: { giant: { mutes: ['brass', 'pulse'] } } });
    expect(told).toContain('parts');
    d.editStinger('giant', ['brass']);
    expect(kept()).toBeNull();
    d.editStinger('giant', []);
    d.editStinger('giant', undefined);
    expect(d.live.stingers.giant!.mutes).toEqual(['brass']);
  });

  /** A desk with sound enough to decode a file: a second of sound to every thousand bytes. */
  function taping(saved?: string) {
    const made = desk(saved);
    const decodeAudioData = async (bytes: ArrayBuffer) => ({ duration: bytes.byteLength / 1000, sampleRate: 48000, numberOfChannels: 2 });
    made.d.ctx = { currentTime: 0, state: 'running', decodeAudioData } as unknown as AudioContext;
    return made;
  }

  it('brings a sound file in as a recording: as many bars as it holds at the piece\'s tempo, at every level, its file kept', async () => {
    const { d, kept } = taping();
    // The test piece's bar is 2 s: 8.1 s is four bars.
    const name = await d.takeRecording('Low Drone v2.wav', new Uint8Array(8100));
    expect(name).toBe('lowDroneV2');
    expect(d.live.recordings).toEqual({ lowDroneV2: { file: 'Low Drone v2.wav', gain: 0.5, tempo: 120, bars: 4 } });
    expect(d.live.levels.every((ids) => ids.includes('lowDroneV2'))).toBe(true);
    expect(d.recording('Low Drone v2.wav')).toMatchObject({ duration: 8.1 });
    expect(kept().pieces.test.recordings.lowDroneV2.facts).toMatchObject({ bytes: 8100, seconds: 8.1, channels: 2 });
    expect(kept().pieces.test.recordings.lowDroneV2.facts.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect([...d.missing]).toEqual([]);

    d.editRecording(name, { levels: [2, 3], themes: ['giant'], fadeIn: 0.5, keeps: 'pitch', lead: 0.1 });
    expect(d.live.recordings!.lowDroneV2).toMatchObject({ fadeIn: 0.5, keeps: 'pitch', lead: 0.1 });
    expect(d.live.levels.map((ids) => ids.includes(name))).toEqual([false, false, true, true]);
    expect(d.live.themes.giant!.layers).toContain(name);
    d.editStinger('fanfare', ['pulse', name]);

    // The same file again is a new take of the same recording: its settings stay.
    expect(await d.takeRecording('Low Drone v2.wav', new Uint8Array(9000))).toBe(name);
    expect(d.live.recordings!.lowDroneV2).toMatchObject({ bars: 4, keeps: 'pitch' });
    expect(kept().pieces.test.recordings.lowDroneV2.facts.bytes).toBe(9000);
    // A second file gets a name of its own, never a part's.
    expect(await d.takeRecording('pulse.mp3', new Uint8Array(2000))).toBe('pulse2');

    d.removeRecording(name);
    expect(Object.keys(d.live.recordings!)).toEqual(['pulse2']);
    expect(d.live.levels.flat()).not.toContain(name);
    expect(d.live.stingers.fanfare!.mutes).toEqual(['pulse']);
    expect(d.recording('Low Drone v2.wav')).toBeUndefined();
    d.removeRecording('pulse2');
    expect(kept()).toBeNull();
    expect(d.live).toEqual(PIECE);
  });

  it('refuses a sound file the browser cannot decode, and changes nothing', async () => {
    const { d, kept } = taping();
    (d.ctx as unknown as { decodeAudioData: unknown }).decodeAudioData = async () => {
      throw new Error('Unable to decode audio data');
    };
    await expect(d.takeRecording('notes.wav', new Uint8Array(10))).rejects.toThrow('Unable to decode');
    expect(kept()).toBeNull();
  });

  it('sends everything as one archive, and another desk opens it with the sound files in', async () => {
    const { d } = taping();
    await d.takeRecording('bed.wav', new Uint8Array(4000).fill(7));
    d.editPart('ground', { gain: 0.8 });
    d.setting('seats', 'brass.pan', -0.3);
    d.setNotes('The bed is for the quiet bars.');
    const archive = await d.bundle();
    const names = (await unzip(archive)).map((e) => e.name);
    expect(names).toEqual(['session.json', 'what-changed.txt', 'recordings/bed.wav', 'midi/test.mid']);
    const said = new TextDecoder().decode((await unzip(archive))[1]!.data);
    expect(said).toContain('recording bed (new): file bed.wav');
    expect(said).toContain('Sound files that go with this');

    const other = taping();
    await other.d.openBundle(archive);
    expect(other.d.live.recordings).toEqual(d.live.recordings);
    expect(other.d.live.layers.ground!.gain).toBe(0.8);
    expect(other.seats.brass.pan).toBe(-0.3);
    expect(other.d.session.notes).toBe('The bed is for the quiet bars.');
    await vi.waitFor(() => expect(other.d.recording('bed.wav')).toMatchObject({ duration: 4 }));
    expect([...other.d.missing]).toEqual([]);
  });

  it('knows which sound files a session names that this browser has not got', async () => {
    const { d } = taping();
    await d.takeRecording('bed.wav', new Uint8Array(4000));
    // The session alone, opened where the file never was.
    const other = taping();
    other.d.load(d.file());
    await vi.waitFor(() => expect([...other.d.missing]).toEqual(['bed.wav']));
    expect(other.d.live.recordings!.bed).toMatchObject({ file: 'bed.wav' });
    // Dropped on that desk, it is the recording's sound.
    expect(await other.d.takeRecording('bed.wav', new Uint8Array(4000))).toBe('bed');
    expect([...other.d.missing]).toEqual([]);
    await expect(other.d.openBundle(new TextEncoder().encode('nope'))).rejects.toThrow('not a zip archive');
  });

  describe('a recording that ships in a piece', () => {
    const windy = { ...PIECE, id: 'windy', levels: PIECE.levels.map((ids) => [...ids, 'wind']), recordings: { wind: { file: 'Wind LOOP.mp3', gain: 1, bars: 2 } } };
    const other = { ...PIECE, id: 'other', levels: PIECE.levels.map((ids) => [...ids, 'gust']), recordings: { gust: { file: 'Gust.mp3', gain: 1, bars: 2 } } };
    /** A desk whose game ships the wind's file (three seconds of it) and not the gust's, with sound that decodes a second to every thousand bytes. */
    function shipping(recordings?: RecordingStore) {
      const fetched: string[] = [];
      const made = desk(
        undefined,
        {
          pieces: [
            { id: 'test', label: 'Test', piece: PIECE },
            { id: 'windy', label: 'Windy', piece: windy },
            { id: 'other', label: 'Other', piece: other },
          ],
          recordingFile: async (file) => (fetched.push(file), file === 'Wind LOOP.mp3' ? new Uint8Array(3000).fill(1).buffer : undefined),
        },
        recordings,
      );
      const fakes = fakeContext();
      Object.assign(fakes.raw, { state: 'running', decodeAudioData: async (b: ArrayBuffer) => fakes.ctx.createBuffer(2, Math.round((b.byteLength / 1000) * 44100), 44100) });
      made.d.ctx = fakes.ctx as AudioContext;
      made.d.out = fakes.ctx.createGain() as GainNode;
      return { ...made, fakes, fetched };
    }

    it('is fetched for the piece on the stands only, decoded, and played with no session', async () => {
      const { d, fakes, fetched, kept } = shipping();
      expect(fetched).toEqual([]);
      d.select('windy');
      await vi.waitFor(() => expect(d.recording('Wind LOOP.mp3')).toMatchObject({ duration: 3 }));
      expect(fetched).toEqual(['Wind LOOP.mp3']);
      d.play();
      const sources = fakes.nodes.filter((n) => n.kind === 'source' && n.buffer === d.recording('Wind LOOP.mp3'));
      expect(sources).toHaveLength(1);
      d.stop();
      // Nothing of it is a change.
      expect(kept()).toBeNull();
      expect(d.report()).toBe('Nothing is changed.\n');
      expect([...d.missing]).toEqual([]);
      // A file the game hasn't got is said, and the piece plays without it.
      d.select('other');
      await vi.waitFor(() => expect(d.lost.get('Gust.mp3')).toBe('there is no such file'));
      expect(fetched).toEqual(['Wind LOOP.mp3', 'Gust.mp3']);
      expect(() => d.play()).not.toThrow();
      d.stop();
    });

    it('is played from the desk\'s own copy when it keeps a file of the same name', async () => {
      const store = memoryRecordings();
      await store.put('Wind LOOP.mp3', new Uint8Array(5000).fill(1));
      const { d, fetched } = shipping(store);
      d.select('windy');
      await vi.waitFor(() => expect(d.recording('Wind LOOP.mp3')).toMatchObject({ duration: 5 }));
      expect(fetched).toEqual([]);
    });

    it('opens a session whose changes the score now has with nothing changed, and keeps it so', () => {
      const saved = JSON.stringify({
        version: 1,
        game: 'test-game',
        settings: {},
        pieces: { test: { parts: { brass: { notation: 'G3:2 C4' } }, recordings: { wind: { file: 'Wind LOOP.mp3', gain: 1, bars: 2, facts: { bytes: 3000, seconds: 3, channels: 2 } } } }, second: { tempo: 150 } },
        notes: 'Windier.',
      });
      const made = desk(saved, { pieces: [{ id: 'test', label: 'Test', piece: { ...PIECE, levels: windy.levels, recordings: windy.recordings } }, { id: 'second', label: 'Second', piece: { ...PIECE, id: 'second', tempo: 150 } }] });
      expect(made.d.session.pieces).toEqual({});
      expect(made.kept()).toEqual({ version: 1, game: 'test-game', settings: {}, pieces: {}, notes: 'Windier.' });
      expect(Object.keys(made.d.live.recordings!)).toEqual(['wind']);
      expect(made.d.report()).toBe('Notes\n  Windier.\n');
    });

    it('takes a shipped recording back as the score has it', () => {
      const { d, kept } = shipping();
      d.select('windy');
      d.editRecording('wind', { gain: 0.5, levels: [2, 3] });
      expect(kept().pieces.windy).toEqual({ recordings: { wind: { gain: 0.5, levels: [2, 3] } } });
      d.editRecording('wind', { gain: 1 });
      expect(kept().pieces.windy).toEqual({ recordings: { wind: { levels: [2, 3] } } });
      d.resetPiece('wind');
      expect(kept()).toBeNull();
      expect(d.live).toEqual(windy);
    });
  });
});
