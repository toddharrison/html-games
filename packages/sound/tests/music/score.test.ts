import { describe, expect, it } from 'vitest';
import { barSeconds, midi, parse, transpose, voicesOf } from '../../src/music/score.ts';
import { PIECE } from './piece.ts';

describe('notation', () => {
  it('names pitches in MIDI numbers', () => {
    expect(midi('C4')).toBe(60);
    expect(midi('A4')).toBe(69);
    expect(midi('Eb3')).toBe(51);
    expect(midi('F#2')).toBe(42);
    expect(midi('C-1')).toBe(0);
    expect(() => midi('H2')).toThrow();
  });

  it('lays tokens end to end, carrying the last duration', () => {
    const [bar] = parse("C3:1/3! C3' C3' D3:1 .:2 E3:1", 5);
    expect(bar!.map((n) => [n.pitch, +n.beat.toFixed(3), +n.dur.toFixed(3), n.vel])).toEqual([
      [48, 0, 0.333, 1],
      [48, 0.333, 0.333, 0.4],
      [48, 0.667, 0.333, 0.4],
      [50, 1, 1, 0.7],
      [52, 4, 1, 0.7],
    ]);
  });

  it('reads chords, repeats, ties across bar lines, and bar repeats', () => {
    const bars = parse('C3+G3:3 -:2 | -:1 D3:1/2*8 | %', 5);
    expect(bars[0]!.map((n) => [n.pitch, n.dur])).toEqual([
      [48, 6],
      [55, 6],
    ]);
    expect(bars[1]!).toHaveLength(8);
    expect(bars[1]![7]!.beat).toBe(4.5);
    expect(bars[2]).toEqual(bars[1]);
    expect(bars[2]).not.toBe(bars[1]);
  });

  it('rejects a bar that does not fill the meter', () => {
    expect(() => parse('C3:4 | C3:5', 5)).toThrow(/bar 1: 4 beats, not 5/);
    expect(() => parse('C3:5 | C3:6', 5)).toThrow(/bar 2/);
    expect(() => parse('%', 5)).toThrow();
    expect(() => parse('C3:x', 5)).toThrow();
  });

  it('transposes', () => {
    expect(transpose(parse('C3:5', 5), 12)[0]![0]!.pitch).toBe(60);
  });
});

describe('a piece', () => {
  it('lasts a bar for its meter at its tempo', () => {
    expect(barSeconds({ tempo: 120, beatsPerBar: 4 })).toBe(2);
    expect(barSeconds({ tempo: 138, beatsPerBar: 5 })).toBeCloseTo(2.174, 3);
  });

  it('names every voice its layers and its stingers call on, once each', () => {
    expect(voicesOf(PIECE).sort()).toEqual(['brass', 'cymbal', 'drum', 'strings']);
  });
});
