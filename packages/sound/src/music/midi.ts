// Standard MIDI File export (type 1), so a score can be opened in GarageBand, MuseScore, or any DAW.
// One track per layer or stinger part, with a General MIDI stand-in for each of the game's voices.

import type { NoteEvent } from './director.ts';
import type { Piece } from './score.ts';

/** A voice's General MIDI stand-in: a program (0-based) or, for drums, the channel-10 key. */
export type GmVoice = { program: number } | { drum: number };

const PPQ = 480;
/** Every channel but 10 (index 9), which General MIDI keeps for drums. */
const MELODIC = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15];

/** A variable-length quantity, as MIDI writes delta times. */
export function vlq(n: number): number[] {
  const bytes = [n & 0x7f];
  while ((n >>= 7) > 0) bytes.unshift((n & 0x7f) | 0x80);
  return bytes;
}

const u32 = (n: number) => [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
const u16 = (n: number) => [(n >> 8) & 0xff, n & 0xff];
const text = (s: string) => [...new TextEncoder().encode(s)];

function chunk(type: string, body: number[]): number[] {
  return [...text(type), ...u32(body.length), ...body];
}

function trackChunk(events: { tick: number; bytes: number[] }[]): number[] {
  events.sort((a, b) => a.tick - b.tick);
  const body: number[] = [];
  let last = 0;
  for (const e of events) {
    body.push(...vlq(e.tick - last), ...e.bytes);
    last = e.tick;
  }
  body.push(0, 0xff, 0x2f, 0); // end of track
  return chunk('MTrk', body);
}

/** The notes' `beat` positions and the piece's tempo are in its beats, which are eighths when `beatUnit` is 8. */
export function writeMidi<Voice extends string>(notes: readonly NoteEvent<Voice>[], piece: Pick<Piece, 'tempo' | 'beatsPerBar' | 'beatUnit'>, gm: Record<Voice, GmVoice>): Uint8Array {
  const beatUnit = piece.beatUnit ?? 4;
  const quarters = 4 / beatUnit;
  const conductor = trackChunk([
    { tick: 0, bytes: [0xff, 0x51, 3, ...u32(Math.round(60e6 / (piece.tempo * quarters))).slice(1)] },
    // n/4 or n/8 time, a click every beat.
    { tick: 0, bytes: [0xff, 0x58, 4, piece.beatsPerBar, Math.log2(beatUnit), 24 * quarters, 8] },
  ]);
  const tracks = new Map<string, NoteEvent<Voice>[]>();
  for (const n of notes) tracks.set(n.track, [...(tracks.get(n.track) ?? []), n]);

  const chunks: number[][] = [conductor];
  let nextChannel = 0;
  for (const [name, list] of tracks) {
    const stand = gm[list[0]!.voice];
    const drum = 'drum' in stand;
    const ch = drum ? 9 : MELODIC[nextChannel++ % MELODIC.length]!;
    const events: { tick: number; bytes: number[] }[] = [{ tick: 0, bytes: [0xff, 0x03, ...vlq(name.length), ...text(name)] }];
    if (!drum) events.push({ tick: 0, bytes: [0xc0 | ch, stand.program] });
    for (const n of list) {
      const key = drum ? stand.drum : n.pitch;
      const on = Math.round(n.beat * quarters * PPQ);
      // Drum hits get a short fixed length; offs sort before ons at the same tick.
      const off = Math.max(on + 1, Math.round((n.beat * quarters + (drum ? 0.25 : n.dur * quarters)) * PPQ) - 1);
      // A note's level is its gain; velocity is closer to loudness, so take the square root.
      const vel = Math.max(1, Math.min(127, Math.round(Math.sqrt(n.vel) * 127)));
      events.push({ tick: on, bytes: [0x90 | ch, key, vel] }, { tick: off, bytes: [0x80 | ch, key, 0] });
    }
    chunks.push(trackChunk(events));
  }
  const header = chunk('MThd', [...u16(1), ...u16(chunks.length), ...u16(PPQ)]);
  return new Uint8Array([...header, ...chunks.flat()]);
}

// ---------------------------------------------------------------------------------------------
// A MIDI file as data, both ways: what a piece's parts are written as for a DAW (`exchange.ts`), and
// what a DAW's own export of them is read back from.
// ---------------------------------------------------------------------------------------------

export interface MidiNote {
  /** Where it starts and how long it lasts, in ticks (`MidiFile.ppq` to a quarter note). */
  tick: number;
  ticks: number;
  pitch: number;
  /** 1–127. */
  velocity: number;
}

export interface MidiTrack {
  name: string;
  notes: MidiNote[];
}

export interface MidiFile {
  /** Ticks to a quarter note. */
  ppq: number;
  /** Quarter notes a minute, at the start. */
  tempo: number;
  /** The time signature at the start: `numerator` beats of a `denominator`th note. */
  numerator: number;
  denominator: number;
  markers: { tick: number; name: string }[];
  /** The tracks that have a name or a note, in the file's order (a track of tempo alone isn't one). */
  tracks: MidiTrack[];
  /** Tempos and time signatures set after the start. A piece has one of each: a reader should say so if there are more. */
  changes?: number;
}

/** A type 1 file of named tracks, every note at its own pitch and length, all on channel 1. */
export function encodeMidi(file: MidiFile): Uint8Array {
  const conductor = trackChunk([
    { tick: 0, bytes: [0xff, 0x51, 3, ...u32(Math.round(60e6 / file.tempo)).slice(1)] },
    // A click every beat.
    { tick: 0, bytes: [0xff, 0x58, 4, file.numerator, Math.log2(file.denominator), (24 * 4) / file.denominator, 8] },
    ...file.markers.map((m) => ({ tick: m.tick, bytes: [0xff, 0x06, ...vlq(text(m.name).length), ...text(m.name)] })),
  ]);
  const chunks = [conductor];
  for (const track of file.tracks) {
    // Ends before starts at the same tick, so a note struck again as it ends isn't cut off.
    const events: { tick: number; bytes: number[] }[] = [];
    for (const n of track.notes) events.push({ tick: n.tick + Math.max(1, n.ticks), bytes: [0x80, n.pitch, 0] });
    for (const n of track.notes) events.push({ tick: n.tick, bytes: [0x90, n.pitch, Math.max(1, Math.min(127, Math.round(n.velocity)))] });
    chunks.push(trackChunk([{ tick: 0, bytes: [0xff, 0x03, ...vlq(text(track.name).length), ...text(track.name)] }, ...events]));
  }
  const header = chunk('MThd', [...u16(1), ...u16(chunks.length), ...u16(file.ppq)]);
  return new Uint8Array([...header, ...chunks.flat()]);
}

/**
 * Reads a standard MIDI file (type 0 or 1): each track's name and its notes, and the tempo, time
 * signature, and markers wherever in the file they are. Everything else (controllers, pitch bend,
 * program changes, channels) is passed over: the games' instruments answer to notes alone.
 */
export function readMidi(bytes: Uint8Array): MidiFile {
  const str = (from: number, to: number) => new TextDecoder().decode(bytes.subarray(from, to));
  const u = (at: number, n: number) => {
    let v = 0;
    for (let i = 0; i < n; i++) v = v * 256 + bytes[at + i]!;
    return v;
  };
  if (bytes.length < 14 || str(0, 4) !== 'MThd') throw new Error('not a MIDI file');
  const division = u(12, 2);
  if (division & 0x8000) throw new Error('a MIDI file timed in frames, not beats, has no bars to read');
  const file: MidiFile = { ppq: division, tempo: 120, numerator: 4, denominator: 4, markers: [], tracks: [], changes: 0 };
  let tempoSet = false;
  let meterSet = false;

  let at = 8 + u(4, 4);
  while (at + 8 <= bytes.length) {
    const type = str(at, at + 4);
    const end = Math.min(bytes.length, at + 8 + u(at + 4, 4));
    at += 8;
    if (type !== 'MTrk') {
      at = end;
      continue;
    }
    const track: MidiTrack = { name: '', notes: [] };
    let named = false;
    let tick = 0;
    let status = 0;
    /** Notes begun and not yet ended, by channel and pitch, oldest first. */
    const open = new Map<number, MidiNote[]>();
    const varLen = () => {
      let v = 0;
      let b: number;
      do {
        b = bytes[at++]!;
        v = v * 128 + (b & 0x7f);
      } while (b & 0x80 && at < end);
      return v;
    };
    while (at < end) {
      tick += varLen();
      let first = bytes[at++]!;
      if (first === 0xff) {
        const kind = bytes[at++]!;
        const len = varLen();
        if (kind === 0x03 && !named) {
          track.name = str(at, at + len).trim();
          named = true;
        } else if (kind === 0x06) {
          file.markers.push({ tick, name: str(at, at + len).trim() });
        } else if (kind === 0x51 && len === 3) {
          if (tick === 0 && !tempoSet) file.tempo = 60e6 / u(at, 3);
          else file.changes!++;
          tempoSet = true;
        } else if (kind === 0x58 && len >= 2) {
          if (tick === 0 && !meterSet) [file.numerator, file.denominator] = [bytes[at]!, 2 ** bytes[at + 1]!];
          else file.changes!++;
          meterSet = true;
        }
        at += len;
        continue;
      }
      if (first === 0xf0 || first === 0xf7) {
        const len = varLen();
        at += len;
        continue;
      }
      // Running status: a data byte here means the last status again.
      if (first & 0x80) status = first;
      else at--;
      first = status;
      const kind = first & 0xf0;
      const key = ((first & 0x0f) << 8) | bytes[at]!;
      if (kind === 0x90 && bytes[at + 1]! > 0) {
        const note: MidiNote = { tick, ticks: 0, pitch: bytes[at]!, velocity: bytes[at + 1]! };
        track.notes.push(note);
        open.set(key, [...(open.get(key) ?? []), note]);
      } else if (kind === 0x80 || kind === 0x90) {
        const note = open.get(key)?.shift();
        if (note) note.ticks = tick - note.tick;
      }
      at += kind === 0xc0 || kind === 0xd0 ? 1 : 2;
    }
    // A note never ended lasts to the end of its track.
    for (const list of open.values()) for (const note of list) note.ticks = tick - note.tick;
    track.notes.sort((a, b) => a.tick - b.tick || a.pitch - b.pitch);
    if (track.name || track.notes.length) file.tracks.push(track);
    at = end;
  }
  file.markers.sort((a, b) => a.tick - b.tick);
  return file;
}
