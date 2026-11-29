import { describe, expect, it } from 'vitest';
import { timeline } from '../../src/music/director.ts';
import { vlq, writeMidi, type GmVoice } from '../../src/music/midi.ts';
import { PIECE, type TestVoice } from './piece.ts';

const GM: Record<TestVoice, GmVoice> = { drum: { drum: 38 }, strings: { program: 48 }, brass: { program: 61 }, cymbal: { drum: 49 }, choir: { program: 52 } };

describe('MIDI export', () => {
  it('writes variable-length quantities', () => {
    expect(vlq(0)).toEqual([0]);
    expect(vlq(127)).toEqual([127]);
    expect(vlq(128)).toEqual([0x81, 0]);
    expect(vlq(0x3fff)).toEqual([0xff, 0x7f]);
  });

  it('writes a type 1 file with a conductor track and one track per part', () => {
    const { notes } = timeline(PIECE, [
      { heat: 0.9, themes: [] },
      { heat: 0.9, themes: ['giant'] },
    ]);
    const bytes = writeMidi(notes, PIECE, GM);
    const tracks = new Set(notes.map((n) => n.track)).size;
    expect(String.fromCharCode(...bytes.subarray(0, 4))).toBe('MThd');
    expect([...bytes.subarray(8, 12)]).toEqual([0, 1, 0, tracks + 1]);
    const read = readMidi(bytes);
    expect(read.tracks).toBe(tracks + 1);
    expect(read.ons).toBe(notes.length);
    expect(read.unmatched).toBe(0);
  });

  it('gives a melodic voice its program and puts a drum on channel 10 at its key', () => {
    const { notes } = timeline(PIECE, [{ heat: 0.2, themes: [] }]);
    const bytes = [...writeMidi(notes, PIECE, GM)];
    const has = (seq: number[]) => bytes.some((_, i) => seq.every((b, j) => bytes[i + j] === b));
    expect(has([0xc0, 48])).toBe(true); // the strings, on the first melodic channel
    expect(has([0x99, 38])).toBe(true); // the drum's key, on channel 10
  });

  it('writes an eighth-note meter as n/8, with the tempo in quarters', () => {
    const bytes = writeMidi([], { tempo: 264, beatsPerBar: 9, beatUnit: 8 }, GM);
    const at = (seq: number[]) => bytes.findIndex((_, i) => seq.every((b, j) => bytes[i + j] === b));
    const sig = at([0xff, 0x58, 4]);
    expect([...bytes.subarray(sig + 3, sig + 7)]).toEqual([9, 3, 12, 8]);
    const t = at([0xff, 0x51, 3]);
    const us = (bytes[t + 3]! << 16) | (bytes[t + 4]! << 8) | bytes[t + 5]!;
    expect(60e6 / us).toBeCloseTo(264 / 2, 1);
  });
});

/** Walks a MIDI file's tracks: counts note-ons and the ones left without a note-off. */
function readMidi(bytes: Uint8Array): { tracks: number; ons: number; unmatched: number } {
  let at = 14;
  let tracks = 0;
  let ons = 0;
  const open = new Map<number, number>();
  const vlqAt = () => {
    let v = 0;
    let b: number;
    do {
      b = bytes[at++]!;
      v = (v << 7) | (b & 0x7f);
    } while (b & 0x80);
    return v;
  };
  while (at < bytes.length) {
    expect(String.fromCharCode(...bytes.subarray(at, at + 4))).toBe('MTrk');
    const len = (bytes[at + 4]! << 24) | (bytes[at + 5]! << 16) | (bytes[at + 6]! << 8) | bytes[at + 7]!;
    const end = at + 8 + len;
    at += 8;
    tracks++;
    while (at < end) {
      vlqAt();
      const status = bytes[at++]!;
      if (status === 0xff) {
        at++;
        const len = vlqAt(); // read first: `at += vlqAt()` would add to the old `at`
        at += len;
      } else if ((status & 0xf0) === 0xc0) {
        at++;
      } else {
        const key = ((status & 0x0f) << 8) | bytes[at]!;
        if ((status & 0xf0) === 0x90) {
          ons++;
          open.set(key, (open.get(key) ?? 0) + 1);
        } else {
          expect(status & 0xf0).toBe(0x80);
          open.set(key, (open.get(key) ?? 0) - 1);
        }
        at += 2;
      }
    }
    expect(at).toBe(end);
  }
  return { tracks, ons, unmatched: [...open.values()].reduce((a, b) => a + Math.abs(b), 0) };
}
