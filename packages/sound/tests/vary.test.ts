import { describe, expect, it } from 'vitest';
import { levelSpread, pitchSpread, Spacing } from '../src/vary.ts';

describe('pitchSpread', () => {
  it('is even in semitones: up and down are equally likely to the ear', () => {
    expect(pitchSpread(0.5, 2)).toBe(1);
    expect(pitchSpread(1, 12)).toBeCloseTo(2, 9);
    expect(pitchSpread(0, 12)).toBeCloseTo(0.5, 9);
    expect(pitchSpread(0.75, 2) * pitchSpread(0.25, 2)).toBeCloseTo(1, 9);
    expect(pitchSpread(0.9, 0)).toBe(1);
  });
});

describe('levelSpread', () => {
  it('is a fraction either way', () => {
    expect(levelSpread(0.5, 0.18)).toBe(1);
    expect(levelSpread(1, 0.18)).toBeCloseTo(1.18, 9);
    expect(levelSpread(0, 0.18)).toBeCloseTo(0.82, 9);
  });
});

describe('Spacing', () => {
  it('keeps two starts of one sound a gap apart, each sound by its own gap', () => {
    const s = new Spacing({ rotary: 0.03, alarm: 1.2 });
    expect(s.allow('rotary', 0)).toBe(true);
    expect(s.allow('rotary', 0.02)).toBe(false);
    expect(s.allow('alarm', 0.02)).toBe(true);
    expect(s.allow('rotary', 0.031)).toBe(true);
    expect(s.allow('alarm', 1)).toBe(false);
    expect(s.allow('alarm', 1.3)).toBe(true);
  });

  it('counts from the last one let through, not the last one asked for', () => {
    const s = new Spacing({ shot: 0.1 });
    expect(s.allow('shot', 0)).toBe(true);
    expect(s.allow('shot', 0.06)).toBe(false);
    expect(s.allow('shot', 0.11)).toBe(true);
  });
});
