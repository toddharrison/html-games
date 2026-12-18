import { describe, expect, it } from 'vitest';
import { explain, outOf, partWords, peakOf, peakWords, preview, rangeFor, shown, waveScale, words } from '../../src/desk/view.ts';
import { Director } from '../../src/music/director.ts';
import { layer, type Piece } from '../../src/music/score.ts';
import { PIECE, type TestVoice } from '../music/piece.ts';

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

  describe('why a part is out', () => {
    /** Two themes over the test piece: the siege tank's arrival silences its own march, the last stand's silences the tank's, and each theme takes another's layer out. */
    const TWO: Piece<TestVoice> = {
      ...PIECE,
      layers: { ...PIECE.layers, 'siegeTank.march': layer('drum', 1, 'C2:1*4', 4), 'lastStand.drums': layer('drum', 1, 'C2:2*2', 4) },
      levels: PIECE.levels.map((ids, i) => (i === 2 ? [...ids, 'wind'] : ids)),
      recordings: { wind: { file: 'wind.mp3', gain: 1, bars: 4 } },
      stingers: {
        ...PIECE.stingers,
        siegeTank: { parts: [layer('brass', 1, 'C3:4!', 4)], mutes: ['siegeTank.march'] },
        siegeTankDown: { parts: [layer('brass', 1, 'C4:4!', 4)], mutes: ['lastStand.drums'] },
        lastStand: { parts: [layer('brass', 1, 'G3:4!', 4)], mutes: ['siegeTank.march', 'wind'] },
      },
      themes: {
        siegeTank: { stinger: 'siegeTank', resolve: 'siegeTankDown', layers: ['siegeTank.march'], replaces: ['lastStand.drums'], floor: 1 },
        lastStand: { stinger: 'lastStand', resolve: 'lastStand', layers: ['lastStand.drums'], replaces: ['brass'], floor: 2 },
      },
    };
    const bars = (inputs: { heat: number; themes: string[]; ended?: string[] }[]) => {
      const d = new Director(TWO);
      return inputs.map((input) => outOf(TWO, input, d.next(input)));
    };

    it('names the stinger that silences a part, and the theme that plays in its place', () => {
      const [arrives, held, last, both] = bars([
        { heat: 0.5, themes: ['siegeTank'] },
        { heat: 0.5, themes: ['siegeTank'] },
        { heat: 0.5, themes: ['siegeTank', 'lastStand'] },
        { heat: 0.5, themes: ['siegeTank', 'lastStand'] },
      ]);
      expect(arrives).toEqual([{ part: 'siegeTank.march', why: 'silenced while the siege tank stinger plays' }]);
      expect(held).toEqual([]);
      // The last stand's stinger over the tank: its march and the level's recording silenced; the level's brass, and the last stand's own drums (the tank's theme replaces them), out.
      expect(last).toEqual([
        { part: 'brass', why: 'replaced while last stand is present' },
        { part: 'wind', why: 'silenced while the last stand stinger plays' },
        { part: 'siegeTank.march', why: 'silenced while the last stand stinger plays' },
        { part: 'lastStand.drums', why: 'replaced while siege tank is present' },
      ]);
      expect(both).toEqual([
        { part: 'brass', why: 'replaced while last stand is present' },
        { part: 'lastStand.drums', why: 'replaced while siege tank is present' },
      ]);
    });

    it('holds a theme\'s layer out after the theme that replaced it is gone, for as long as its stinger silences it', () => {
      const out = bars([
        { heat: 0.5, themes: ['siegeTank', 'lastStand'] },
        { heat: 0.5, themes: ['lastStand'], ended: ['siegeTank'] },
        { heat: 0.5, themes: ['lastStand'] },
      ]);
      expect(out[1]).toEqual([
        { part: 'brass', why: 'replaced while last stand is present' },
        { part: 'lastStand.drums', why: 'silenced while the siege tank down stinger plays' },
      ]);
      expect(out[2]).toEqual([{ part: 'brass', why: 'replaced while last stand is present' }]);
    });
  });

  it("draws a recording's waveform to its own peak, and says how loud it is in words", () => {
    const sound = (...channels: number[][]) => ({ numberOfChannels: channels.length, getChannelData: (c: number) => Float32Array.from(channels[c]!) });
    // A quiet file, its loudest sample in its second channel (about -30 dB).
    const quiet = peakOf(sound([0.01, -0.02, 0.005], [0, -0.0316, 0.01]));
    expect(quiet).toBeCloseTo(0.0316, 6);
    expect(waveScale(quiet) * quiet).toBeCloseTo(1, 6);
    expect(peakWords(quiet)).toBe('it peaks at -30 dB');
    expect(peakWords(0.5)).toBe('it peaks at -6 dB');
    expect(peakWords(1)).toBe('it peaks at 0 dB, at full scale');
    // A silent file: no dividing by nothing, and a flat line.
    const silent = peakOf(sound([0, 0, 0]));
    expect(silent).toBe(0);
    expect(waveScale(silent)).toBe(1);
    expect(peakWords(silent)).toBe('it is silent');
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
