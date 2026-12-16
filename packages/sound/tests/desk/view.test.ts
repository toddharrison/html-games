import { describe, expect, it } from 'vitest';
import { explain, preview, partWords, rangeFor, shown, words } from '../../src/desk/view.ts';
import { Director } from '../../src/music/director.ts';
import { PIECE } from '../music/piece.ts';

describe('the desk\'s view', () => {
  it('writes ids as words', () => {
    expect(words('siegeTank')).toBe('Siege tank');
    expect(words('siegeTank.march')).toBe('Siege tank march');
    expect(words('lowBrass')).toBe('Low brass');
    expect(words('pulse')).toBe('Pulse');
  });

  it("names a part under its group's heading without the group's name", () => {
    expect(partWords('siegeTank.march', 'siegeTank')).toBe('March');
    expect(partWords('arrival.0', 'arrival')).toBe('Part 1');
    expect(partWords('ground', 'siegeTank')).toBe('Ground');
    expect(partWords('siegeTank.march')).toBe('Siege tank march');
  });

  it('says why a bar is at its level', () => {
    const d = new Director(PIECE);
    const say = (heat: number, themes: string[] = []) => {
      const input = { heat, themes };
      return explain(PIECE, input, d.next(input));
    };
    expect(say(0.05)).toBe('Level 0: the heat (0.05) is under 0.15.');
    expect(say(0.5)).toBe('Level 2: the heat (0.50) has reached 0.40.');
    // Cooler, and held for now.
    expect(say(0.05)).toMatch(/^Level 2, on its way down: the heat \(0\.05\) asks for level 0/);
    expect(say(0.05)).toBe("Level 2, for the last bar: the heat (0.05) asks for level 0, so brass fades out over this bar's second half, and the next is at level 1.");
    expect(say(0.05)).toMatch(/^Level 1, on its way down/);
    expect(say(0.05, ['giant'])).toBe('Level 1: giant holds it there, whatever the heat (0.05).');
  });

  it('previews what a director starting now would play', () => {
    expect(preview(PIECE, 0.5, []).layers).toEqual(['pulse', 'ground', 'brass']);
    expect(preview(PIECE, 0, ['giant']).layers).toEqual(['pulse', 'giant.march']);
  });

  it('gives a setting a slider range: the table\'s own, or one from its default', () => {
    const table = { ranges: { pan: [-1, 1], 'hall.low': [0.2, 8, 0.1] } as const };
    expect(rangeFor(table, 'brass.pan', 0.2)).toEqual([-1, 1, 0.01]);
    expect(rangeFor(table, 'hall.low', 2.6)).toEqual([0.2, 8, 0.1]);
    expect(rangeFor({}, 'attack', 0.035)).toEqual([0, 0.14, 0.0005]);
    expect(rangeFor({}, 'f', 260)).toEqual([0, 1040, 5]);
    expect(rangeFor({}, 'threshold', -16)).toEqual([-64, 0, 0.2]);
    expect(rangeFor({}, 'x', 0)).toEqual([0, 1, 0.01]);
  });

  it('shows a value to its step\'s places', () => {
    expect(shown(0.123456, 0.01)).toBe('0.12');
    expect(shown(260, 5)).toBe('260');
    expect(shown(0.035, 0.0001)).toBe('0.035');
  });
});
