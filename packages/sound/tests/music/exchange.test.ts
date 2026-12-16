import { describe, expect, it } from 'vitest';
import { bandParts, layout, LOOP, partsTable, pieceMidi, readPieceMidi, readTrackName, voiceNamed, trackName } from '../../src/music/exchange.ts';
import { encodeMidi, readMidi, type MidiFile } from '../../src/music/midi.ts';
import { dynamicOf, notate, parse, rebar, velocityOf, type Note } from '../../src/music/score.ts';
import { PIECE } from './piece.ts';

const flat = (bars: readonly (readonly Note[])[]) =>
  bars.map((bar) => [...bar].sort((a, b) => a.beat - b.beat || a.pitch - b.pitch).map((n) => [+n.beat.toFixed(4), +n.dur.toFixed(4), n.pitch, +n.vel.toFixed(4)]));

describe('dynamics as velocities', () => {
  it('gives the three written dynamics their own velocities, and everything else its square', () => {
    expect([velocityOf(0.4), velocityOf(0.7), velocityOf(1)]).toEqual([80, 106, 127]);
    expect([dynamicOf(80), dynamicOf(106), dynamicOf(127), dynamicOf(125)]).toEqual([0.4, 0.7, 1, 1]);
    expect(dynamicOf(96)).toBeCloseTo((96 / 127) ** 2, 6);
    for (let v = 2; v <= 127; v++) expect(dynamicOf(v)).toBeGreaterThanOrEqual(dynamicOf(v - 1));
    for (let v = 1; v < 125; v++) expect(velocityOf(dynamicOf(v))).toBe(v);
  });

  it('reads a velocity in the notation', () => {
    const [bar] = parse("C3:1@96 C3@80 C3@127 C3:1/2*2@50", 4);
    expect(bar!.map((n) => +n.vel.toFixed(4))).toEqual([+((96 / 127) ** 2).toFixed(4), 0.4, 1, +((50 / 127) ** 2).toFixed(4), +((50 / 127) ** 2).toFixed(4)]);
    expect(() => parse('C3:4@0', 4)).toThrow(/velocity/);
    expect(() => parse('C3:4@128', 4)).toThrow(/velocity/);
  });
});

describe('writing notation', () => {
  const round = (src: string, beats: number) => {
    const bars = parse(src, beats);
    const text = notate(bars, beats);
    expect(flat(parse(text, beats))).toEqual(flat(bars));
    return text;
  };

  it('writes back what it reads', () => {
    expect(round("C3:1/3! C3' C3' D3:1 .:2 E3:1", 5)).toBe("C3:1/3! C3' C3' D3:1 .:2 E3:1");
    expect(round('C3+G3:3 -:2 | -:1 D3:1/2*8 | %', 5)).toBe('C3+G3:5 | -:1 D3:0.5*8 | %');
    expect(round('C3:1@96 D3:1.5@33 .:0.5 E3:1', 4)).toBe('C3:1@96 D3:1.5@33 .:0.5 E3:1');
    // A bar says its first length even when it is the last bar's; three of a kind are written out, four counted.
    expect(round('C3:1*4 | C3:1 D3:1/3*3 C3:2', 4)).toBe('C3:1*4 | C3:1 D3:1/3 D3 D3 C3:2');
    expect(round('C2:1/6*18 C2:1!', 4)).toBe('C2:1/6*18 C2:1!');
  });

  it('ties a note over as many bars as it lasts, and rests where nothing sounds', () => {
    expect(round('.:3 C3:1 | -:4 | -:2 .:2 | .:4', 4)).toBe('.:3 C3:1 | -:4 | -:2 . | .:4');
  });

  it('puts a note written past its bar in the bar it starts in', () => {
    const bars: Note[][] = [[{ beat: 0, dur: 4, pitch: 60, vel: 0.7 }, { beat: 4, dur: 2, pitch: 62, vel: 1 }], []];
    expect(rebar(bars, 4)[1]).toEqual([{ beat: 0, dur: 2, pitch: 62, vel: 1 }]);
    expect(notate(bars, 4)).toBe('C4:4 | D4:2! .');
  });

  it('refuses what a single line of notation cannot hold, naming the bar', () => {
    const n = (beat: number, dur: number, pitch: number, vel = 0.7): Note => ({ beat, dur, pitch, vel });
    expect(() => notate([[n(0, 4, 60)], [n(0, 3, 60), n(1, 1, 64)]], 4)).toThrow(/bar 2: E4 starts at beat 2 while the note before it still sounds/);
    expect(() => notate([[n(0, 6, 60)], [n(1, 1, 64), n(2, 2, 65)]], 4)).toThrow(/bar 2: E4 .* held over from bar 1/);
    expect(() => notate([[n(0, 2, 60), n(0, 1, 64), n(2, 2, 65)]], 4)).toThrow(/bar 1: the chord at beat 1 has notes of different lengths/);
    expect(() => notate([[n(0, 4, 60), n(0, 4, 64, 1)]], 4)).toThrow(/different dynamics/);
    expect(() => notate([[n(0, 5, 60)]], 4)).toThrow(/bar 1: its last note runs 1 beats past/);
    expect(() => notate([[n(0, 0.3371, 60), n(1, 3, 60)]], 4)).toThrow(/on no grid/);
  });
});

describe('a MIDI file as data', () => {
  const file: MidiFile = {
    ppq: 960,
    tempo: 132,
    numerator: 9,
    denominator: 8,
    markers: [{ tick: 0, name: 'the loop' }, { tick: 9 * 480 * 17, name: 'stinger: giant' }],
    tracks: [
      { name: 'pulse (drum)', notes: [{ tick: 0, ticks: 480, pitch: 36, velocity: 127 }, { tick: 480, ticks: 480, pitch: 36, velocity: 80 }] },
      { name: 'ground (strings)', notes: [{ tick: 0, ticks: 4320, pitch: 48, velocity: 106 }, { tick: 0, ticks: 4320, pitch: 55, velocity: 106 }] },
    ],
  };

  it('reads back what it writes', () => {
    const read = readMidi(encodeMidi(file));
    expect(read.changes).toBe(0);
    expect({ ...read, tempo: +read.tempo.toFixed(3), changes: undefined }).toEqual({ ...file, changes: undefined });
  });

  it('reads running status, a note-on of no velocity as a note-off, and passes over what is not a note', () => {
    const track = [
      ...[0, 0xff, 0x03, 2, 0x68, 0x69], // named "hi"
      ...[0, 0xb0, 7, 100], // a controller
      ...[0, 0xc0, 5], // a program change
      ...[0, 0x90, 60, 100], // C4 on
      ...[0x60, 64, 90], // E4 on, running status
      ...[0x60, 60, 0], // C4 off, as a note-on of no velocity
      ...[0, 0xe0, 0, 64], // pitch bend
      ...[0x60, 0x80, 64, 0], // E4 off
      ...[0, 0xff, 0x2f, 0],
    ];
    const bytes = new Uint8Array([...[0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0, 0x60], ...[0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, track.length], ...track]);
    const read = readMidi(bytes);
    expect(read.ppq).toBe(96);
    expect(read.tracks).toEqual([{ name: 'hi', notes: [{ tick: 0, ticks: 192, pitch: 60, velocity: 100 }, { tick: 96, ticks: 192, pitch: 64, velocity: 90 }] }]);
    expect(() => readMidi(new Uint8Array(20))).toThrow(/not a MIDI file/);
  });
});

describe('a piece out to a DAW and back', () => {
  it('lays the loop out first, long enough for every layer, then each stinger after a bar of rest', () => {
    const { sections, parts, bars } = layout(PIECE);
    expect(sections).toEqual([
      { name: LOOP, bar: 0, bars: 2 },
      { name: 'giant', bar: 3, bars: 1 },
      { name: 'giantDown', bar: 5, bars: 1 },
      { name: 'arrival', bar: 7, bars: 1 },
      { name: 'fanfare', bar: 9, bars: 2 },
    ]);
    expect(bars).toBe(11);
    expect(parts.map((p) => p.name)).toEqual(['pulse', 'ground', 'brass', 'top', 'giant.march', 'giant.0', 'giantDown.0', 'arrival.0', 'fanfare.0', 'fanfare.1']);
    expect(parts.find((p) => p.name === 'ground')!.when).toBe('from level 1');
    expect(parts.find((p) => p.name === 'giant.march')!.when).toBe('while giant is present');
    expect(parts.find((p) => p.name === 'giantDown.0')!.when).toBe('as giant ends');
    expect(parts.find((p) => p.name === 'arrival.0')!.when).toBe('on reaching level 3');
    // A half-second quarter note at 120.
    expect(parts.find((p) => p.name === 'pulse')!.seconds).toBe(0.5);
  });

  it('names a track by its part and voice, and reads the name back however the DAW spaced it', () => {
    expect(trackName({ name: 'giant.0', voice: 'brass' })).toBe('giant.0 (brass)');
    expect(readTrackName(' giant.0  ( brass ) ')).toEqual({ name: 'giant.0', voice: 'brass' });
    expect(readTrackName('pulse')).toEqual({ name: 'pulse' });
  });

  it('comes back unchanged when nothing was changed, whatever the DAW counts a quarter note in', () => {
    const back = readPieceMidi(pieceMidi(PIECE), PIECE);
    expect(back.parts.map((p) => p.name)).toEqual(layout(PIECE).parts.map((p) => p.name));
    expect(back.parts.filter((p) => p.changed || p.revoiced)).toEqual([]);
    expect([back.missing, back.tidied, back.problems, back.tempo]).toEqual([[], [], [], undefined]);
    expect(back.parts.find((p) => p.name === 'ground')!.notation).toBe('C3:4 | D3:4');

    const file = readMidi(pieceMidi(PIECE));
    const coarse = { ...file, ppq: 96, markers: [], tracks: file.tracks.map((t) => ({ ...t, notes: t.notes.map((n) => ({ ...n, tick: n.tick / 10, ticks: n.ticks / 10 })) })) };
    expect(readPieceMidi(encodeMidi(coarse), PIECE).parts.filter((p) => p.changed)).toEqual([]);
  });

  /** The piece's file with one track's notes replaced, or a track added or taken away. */
  const edited = (change: (file: MidiFile) => void): Uint8Array => {
    const file = readMidi(pieceMidi(PIECE));
    change(file);
    return encodeMidi(file);
  };
  const track = (file: MidiFile, name: string) => file.tracks.find((t) => readTrackName(t.name).name === name)!;
  const Q = 960;

  it('reads a changed part as notation, cut down to what it loops on', () => {
    const back = readPieceMidi(
      edited((f) => {
        // The two-bar ground, now the same bar twice with a played velocity.
        track(f, 'ground').notes = [0, 1].map((bar) => ({ tick: bar * 4 * Q, ticks: 4 * Q, pitch: 50, velocity: 91 }));
      }),
      PIECE,
    );
    const ground = back.parts.find((p) => p.name === 'ground')!;
    expect(ground.changed).toBe(true);
    expect(ground.notation).toBe('D3:4@91');
    expect(back.parts.filter((p) => p.changed).map((p) => p.name)).toEqual(['ground']);
    expect(back.problems).toEqual([]);
  });

  it('moves played notes to the grid and ends each where the next begins, saying how many', () => {
    const back = readPieceMidi(
      edited((f) => {
        // Brass: G3 for two beats then C4 for two, played a little early and late, and overlapped.
        track(f, 'brass').notes = [
          { tick: 0, ticks: 2 * Q + 60, pitch: 55, velocity: 106 },
          { tick: 2 * Q + 14, ticks: 2 * Q - 30, pitch: 60, velocity: 106 },
          { tick: 4 * Q - 11, ticks: 2 * Q + 60, pitch: 55, velocity: 106 },
          { tick: 6 * Q, ticks: 2 * Q, pitch: 60, velocity: 106 },
        ];
      }),
      PIECE,
    );
    expect(back.parts.find((p) => p.name === 'brass')!.changed).toBe(false);
    expect(back.tidied).toEqual(['brass: 2 notes moved onto the grid, the furthest by 7 ms', 'brass: 1 note ended where the next began, or at the end of the loop']);
    expect(back.problems).toEqual([]);
  });

  it('keeps a drawn note where it is, and moves a played one to the line it was meant for', () => {
    const at = (beats: number[], lengths: number[]) =>
      readPieceMidi(edited((f) => (track(f, 'top').notes = beats.map((b, i) => ({ tick: Math.round(b * Q), ticks: Math.round(lengths[i]! * Q), pitch: 67, velocity: 106 })))), PIECE)
        .parts.find((p) => p.name === 'top')!
        .bars.flat()
        .map((n) => [+n.beat.toFixed(4), +n.dur.toFixed(4)]);
    // Drawn: a dotted sixteenth, a thirty-second, a note a twenty-fourth before the beat.
    expect(at([0, 1, 2 - 1 / 24], [0.375, 1 / 32, 1 / 24])).toEqual([[0, 0.375], [1, 0.0313], [1.9583, 0.0417]]);
    // Played: a triplet a little early, each note a little long or short.
    expect(at([0.02, 0.31, 0.68, 1.01], [0.29, 0.3, 0.36, 2.95])).toEqual([[0, 0.3333], [0.3333, 0.3333], [0.6667, 0.3333], [1, 3]]);
  });

  it('says so when a note is held under the ones after it, or a chord is uneven', () => {
    const back = readPieceMidi(
      edited((f) => {
        track(f, 'top').notes = [
          { tick: 0, ticks: 8 * Q, pitch: 67, velocity: 106 },
          { tick: 2 * Q, ticks: 2 * Q, pitch: 72, velocity: 106 },
          { tick: 4 * Q, ticks: 4 * Q, pitch: 60, velocity: 100 },
          { tick: 4 * Q, ticks: 2 * Q, pitch: 64, velocity: 90 },
        ];
      }),
      PIECE,
    );
    expect(back.problems).toEqual(['top: bar 1: G4 is held for 6 beats under what follows it; a part is one line, so it was ended there (a second line needs a track of its own)']);
    expect(back.tidied).toEqual(["top: 1 note of chords given their chord's longest length and loudest velocity"]);
    expect(back.parts.find((p) => p.name === 'top')!.notation).toBe('G4:2 C5 | C4+E4:4@100');
  });

  it('leaves out notes outside a part\'s own bars, and says so', () => {
    const back = readPieceMidi(edited((f) => track(f, 'giant.0').notes.push({ tick: 0, ticks: Q, pitch: 60, velocity: 106 })), PIECE);
    expect(back.problems).toEqual(['giant.0: 1 note outside its own bars (giant, bar 4) was left out']);
    expect(back.parts.find((p) => p.name === 'giant.0')!.changed).toBe(false);
  });

  it('reads a renamed voice, a new track, a missing one, and a new tempo', () => {
    const back = readPieceMidi(
      edited((f) => {
        f.tempo = 126;
        track(f, 'top').name = 'top (choir)';
        f.tracks = f.tracks.filter((t) => readTrackName(t.name).name !== 'pulse');
        f.tracks.push({ name: 'counter (strings)', notes: [{ tick: 0, ticks: 4 * Q, pitch: 64, velocity: 106 }, { tick: 4 * Q, ticks: 4 * Q, pitch: 65, velocity: 106 }] });
        f.tracks.push({ name: 'unnamed', notes: [{ tick: 0, ticks: Q, pitch: 64, velocity: 106 }] });
        f.tracks.push({ name: 'Master', notes: [] });
      }),
      PIECE,
    );
    expect(back.tempo).toBe(126);
    expect(back.missing).toEqual(['pulse']);
    const top = back.parts.find((p) => p.name === 'top')!;
    expect([top.voice, top.revoiced, top.changed]).toEqual(['choir', true, false]);
    const counter = back.parts.find((p) => p.name === 'counter')!;
    expect([counter.voice, counter.was, counter.changed, counter.notation]).toEqual(['strings', undefined, true, 'E4:4 | F4:4']);
    expect(back.parts.some((p) => p.name === 'Master')).toBe(false);
    expect(back.problems).toEqual(['unnamed: a new track with no voice in its name: name it "part (voice)"']);
  });

  it('gives a new track a voice when told the band\'s: its name\'s, the one its name is nearest, or the fallback', () => {
    const voices = ['drum', 'strings', 'brass', 'cymbal', 'choir'];
    const one = (name: string) => ({ name, notes: [{ tick: 0, ticks: 4 * Q, pitch: 64, velocity: 106 }] });
    const back = readPieceMidi(
      edited((f) => f.tracks.push(one('counter (strings)'), one('Track 12'), one('Brass 2 take'), one('pad (synth)'), one('Choir Ahs (new)'))),
      PIECE,
      { voices, fallback: 'strings' },
    );
    const voice = (name: string) => back.parts.find((p) => p.name === name)!.voice;
    expect([voice('counter'), voice('Track 12'), voice('Brass 2 take'), voice('pad'), voice('Choir Ahs')]).toEqual(['strings', 'strings', 'brass', 'strings', 'choir']);
    // None is a problem: each is read, and what it was given is said.
    expect(back.problems).toEqual([]);
    expect(back.tidied).toEqual([
      'Track 12: a new track with no voice in its name; it plays on strings until you choose another',
      'Brass 2 take: a new track with no voice in its name; it plays on brass (from its name) until you choose another',
      'pad: a new track, and the band has no "synth"; it plays on strings until you choose another',
      'Choir Ahs: a new track, and the band has no "new"; it plays on choir (from its name) until you choose another',
    ]);
    expect(back.parts.filter((p) => !p.was).every((p) => p.kind === 'layer' && p.notation === 'E4:4 | .:4')).toBe(true);
    expect(voiceNamed('Low Brass 2', ['brass', 'lowBrass'])).toBe('lowBrass');
  });

  it('reads what a new track has in a stinger\'s bars as new parts of that stinger, in the file\'s order', () => {
    const back = readPieceMidi(
      edited((f) => {
        // The loop is bars 1 and 2; the giant's stinger is bar 4, the fanfare bars 10 and 11; bar 3 is rest.
        f.tracks.push({ name: 'hit (cymbal)', notes: [{ tick: 3 * 4 * Q, ticks: 4 * Q, pitch: 64, velocity: 127 }, { tick: 10 * 4 * Q, ticks: 2 * Q, pitch: 64, velocity: 106 }] });
        f.tracks.push({ name: 'roll (drum)', notes: [{ tick: 0, ticks: Q, pitch: 36, velocity: 106 }, { tick: 3 * 4 * Q, ticks: Q, pitch: 36, velocity: 106 }, { tick: 2 * 4 * Q, ticks: Q, pitch: 36, velocity: 106 }] });
      }),
      PIECE,
      { voices: ['drum', 'strings', 'brass', 'cymbal', 'choir'] },
    );
    const fresh = back.parts.filter((p) => !p.was).map((p) => [p.name, p.kind, p.voice, p.track, p.notation]);
    expect(fresh).toEqual([
      ['giant.1', 'stinger', 'cymbal', 'hit', 'E4:4!'],
      ['fanfare.2', 'stinger', 'cymbal', 'hit', '.:4 | E4:2 .'],
      ['roll', 'layer', 'drum', undefined, 'C2:1 .:3 | .:4'],
      ['giant.2', 'stinger', 'drum', 'roll', 'C2:1 .:3'],
    ]);
    expect(back.problems).toEqual(['roll: 1 note in the bars of rest between sections was left out (bar 3)']);
  });

  it('will not read a file in another meter', () => {
    const back = readPieceMidi(edited((f) => (f.numerator = 3)), PIECE);
    expect(back.parts).toEqual([]);
    expect(back.problems[0]).toMatch(/the file is in 3\/4, the piece in 4\/4/);
  });

  it('lists the parts as a table and as the plugin\'s C++', () => {
    const table = partsTable(PIECE).split('\n');
    expect(table[0]).toMatch(/^Track +Voice +Part gain +Bars +The game plays it$/);
    expect(table[2]).toMatch(/^pulse \(drum\) +drum +1\.00 +1-2 \(1 bar, repeated\) +always$/);
    expect(table.at(-1)).toMatch(/^fanfare\.1 \(cymbal\) +cymbal +1\.00 +10-11 +when the game calls for it$/);
    const cpp = bandParts([PIECE], 'a test').split('\n');
    expect(cpp[0]).toBe("// Written by a test from the game's scores: don't edit it by hand.");
    expect(cpp[2]).toBe('    {"Test", "pulse", "drum", 1.0f, 0.5f, false},');
    expect(cpp).toContain('    {"Test", "giant.0", "brass", 1.0f, 2.0f, true},');
  });
});
