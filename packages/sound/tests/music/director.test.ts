import { describe, expect, it } from 'vitest';
import { barEvents, barRecordings, Director, HOLD_BARS, levelFor, timeline, type MusicInput } from '../../src/music/director.ts';
import { layer, type Piece } from '../../src/music/score.ts';
import { PIECE } from './piece.ts';

const calm: MusicInput = { heat: 0, themes: [] };
const at = (heat: number, themes: string[] = [], ended: string[] = []): MusicInput => ({ heat, themes, ended });

describe('director', () => {
  it('maps heat to levels by the thresholds', () => {
    expect(levelFor(0, [0.15, 0.4, 0.7])).toBe(0);
    expect(levelFor(0.4, [0.15, 0.4, 0.7])).toBe(2);
    expect(levelFor(1, [0.15, 0.4, 0.7])).toBe(3);
  });

  it('rises at once and falls a level at a time after the hold', () => {
    const d = new Director(PIECE);
    expect(d.next(calm).level).toBe(0);
    expect(d.next(at(0.9)).level).toBe(3);
    // A cooler bar, the bar the level's own layers fade in, and then the level below.
    const plans = Array.from({ length: (HOLD_BARS + 1) * 3 + 1 }, () => d.next(calm));
    expect(plans.map((p) => p.level)).toEqual([3, 3, 2, 2, 2, 1, 1, 1, 0, 0]);
    expect(plans.map((p) => p.leaving)).toEqual([[], ['top'], [], [], ['brass'], [], [], ['ground'], [], []]);
  });

  it('a level about to fall plays its last bar whole, and only the layers the level below lacks are leaving', () => {
    const d = new Director(PIECE);
    d.next(at(0.9));
    d.next(calm);
    const last = d.next(calm);
    expect(last.layers).toEqual(['pulse', 'ground', 'brass', 'top']);
    expect(last.leaving).toEqual(['top']);
    const notes = barEvents(PIECE, last);
    expect(notes.filter((n) => n.fades).map((n) => n.track)).toEqual(['top']);
    expect(notes.filter((n) => !n.fades).length).toBeGreaterThan(0);
  });

  it('heat that comes back during the fade keeps the level, and the count starts again', () => {
    const d = new Director(PIECE);
    d.next(at(0.9));
    d.next(calm);
    expect(d.next(calm).leaving).toEqual(['top']);
    const back = d.next(at(0.9));
    expect([back.level, back.leaving]).toEqual([3, []]);
    expect([d.next(calm), d.next(calm), d.next(calm)].map((p) => [p.level, p.leaving.length])).toEqual([[3, 0], [3, 1], [2, 0]]);
  });

  it('a layer a theme has replaced or a stinger has silenced is not among the leaving', () => {
    const d = new Director(PIECE);
    d.next(at(0.2, ['giant']));
    d.next(at(0, ['giant']));
    // Level 1's own layer is `ground`, which the giant's march has taken the place of. Its floor is 1, so nothing falls.
    expect(d.next(at(0, ['giant'])).leaving).toEqual([]);
    const e = new Director(PIECE);
    e.next(at(0.5));
    e.next(calm);
    e.cue('giant');
    // The giant's stinger silences the brass, which is what level 2 would have faded.
    expect(e.next(calm).leaving).toEqual([]);
  });

  it('a recording among a level\'s layers has no notes, and is named as playing', () => {
    const taped: Piece = { ...PIECE, recordings: { bed: { file: 'bed.wav', gain: 0.5, bars: 2 } }, levels: PIECE.levels.map((ids, i) => (i >= 1 ? [...ids, 'bed'] : ids)) };
    const d = new Director(taped);
    const plan = d.next(at(0.2));
    expect(plan.layers).toContain('bed');
    expect(barEvents(taped, plan).some((n) => n.track === 'bed')).toBe(false);
    expect(barRecordings(taped, plan)).toEqual(['bed']);
    expect(barRecordings(taped, d.next(calm))).toEqual(['bed']);
    // It leaves with its level, as a layer does.
    expect(d.next(calm).leaving).toEqual(['ground', 'bed']);
  });

  it('a brief lull does not drop the level', () => {
    const d = new Director(PIECE);
    d.next(at(0.9));
    expect(d.next(calm).level).toBe(3);
    expect(d.next(at(0.9)).level).toBe(3);
    expect(d.next(calm).level).toBe(3);
  });

  it('plays the stinger for the level it climbs to, on the bar it gets there, each time', () => {
    const { plans } = timeline(PIECE, [calm, at(0.9), at(0.9), calm, calm, calm, at(0.9)]);
    expect(plans.map((p) => p.stingers.map((s) => s.id))).toEqual([[], ['arrival'], [], [], [], [], ['arrival']]);
  });

  it('a theme brings its stinger on the next bar, then its layers in place of the ones it replaces', () => {
    const d = new Director(PIECE);
    d.next(at(0.5));
    const arrive = d.next(at(0.5, ['giant']));
    expect(arrive.stingers).toEqual([{ id: 'giant', bar: 0 }]);
    expect(arrive.layers).not.toContain('brass'); // muted by the stinger
    const stay = d.next(at(0.5, ['giant']));
    expect(stay.stingers).toEqual([]);
    expect(stay.layers).toEqual(expect.arrayContaining(['pulse', 'brass', 'giant.march']));
    expect(stay.layers).not.toContain('ground');
    const down = d.next(at(0.5, [], ['giant']));
    expect(down.stingers).toEqual([{ id: 'giantDown', bar: 0 }]);
    expect(down.layers).not.toContain('giant.march');
    expect(down.layers).not.toContain('ground'); // the resolution has the stage
  });

  it("a theme's replaced layers are out while it is present, another present theme's layers too, in either order, never its own", () => {
    const piece: Piece = {
      ...PIECE,
      layers: { ...PIECE.layers, 'raid.drums': layer('drum', 1, 'C2:2 C2:2', 4) },
      themes: {
        // The raid's drums give way to the giant's march; the raid takes the giant's march out.
        giant: { ...PIECE.themes.giant!, replaces: ['ground', 'raid.drums'] },
        raid: { layers: ['raid.drums', 'giant.march'], replaces: ['brass'], floor: 1 },
      },
    };
    for (const order of [['giant', 'raid'], ['raid', 'giant']]) {
      const d = new Director(piece);
      d.next(at(0.5, order));
      const both = d.next(at(0.5, order));
      expect(both.layers, order.join(' then ')).not.toContain('raid.drums');
      expect(both.layers, order.join(' then ')).not.toContain('ground');
      expect(both.layers, order.join(' then ')).not.toContain('brass');
      // The raid lists the march as its own as well, and the giant doesn't replace it: it plays.
      expect(both.layers, order.join(' then ')).toContain('giant.march');
    }
    // A theme alone never takes out its own layers, even one it names in its replaces.
    const self: Piece = { ...piece, themes: { raid: { layers: ['raid.drums'], replaces: ['raid.drums', 'brass'], floor: 1 } } };
    const d = new Director(self);
    d.next(at(0.5, ['raid']));
    expect(d.next(at(0.5, ['raid'])).layers).toEqual(['pulse', 'ground', 'raid.drums']);
  });

  it('a theme holds the music at its floor, at least', () => {
    const d = new Director(PIECE);
    expect(d.next(at(0, ['giant'])).level).toBe(1);
  });

  it('a theme left behind with no end just drops its layers, with no resolution', () => {
    const d = new Director(PIECE);
    d.next(at(0, ['giant']));
    d.next(at(0, ['giant']));
    const gone = d.next(calm);
    expect(gone.stingers).toEqual([]);
    expect(gone.layers).not.toContain('giant.march');
  });

  it('ignores names with no theme', () => {
    const d = new Director(PIECE);
    expect(d.next(at(0, ['nobody']))).toMatchObject({ level: 0, stingers: [], leaving: [] });
  });

  it('plays a stinger bar by bar until its longest part is done, muting what it mutes throughout', () => {
    const piece: Piece = { ...PIECE, rises: { 1: 'fanfare' } };
    const { plans } = timeline(piece, [at(0.2), at(0.2), at(0.2)]);
    expect(plans.map((p) => p.stingers)).toEqual([[{ id: 'fanfare', bar: 0 }], [{ id: 'fanfare', bar: 1 }], []]);
    expect(plans.map((p) => p.layers.includes('pulse'))).toEqual([false, false, true]);
    // Its second part is only a bar long: silent in the second bar.
    expect(barEvents(piece, plans[1]!).filter((n) => n.track.startsWith('fanfare')).map((n) => n.track)).toEqual(['fanfare.0']);
  });

  it('plays a stinger it is cued for on the next bar, silencing what the stinger mutes', () => {
    const d = new Director(PIECE);
    d.next(at(0.5));
    d.cue('giantDown');
    const plan = d.next(at(0.5));
    expect(plan.stingers).toEqual([{ id: 'giantDown', bar: 0 }]);
    expect(plan.layers).toEqual(['pulse', 'brass']);
    expect(d.next(at(0.5)).stingers).toEqual([]);
  });

  it('says so when a piece names a stinger or a layer it does not have', () => {
    const d = new Director({ ...PIECE, rises: { 1: 'missing' } });
    expect(() => d.next(at(0.2))).toThrow(/no stinger "missing"/);
    expect(() => barEvents(PIECE, { bar: 0, level: 0, layers: ['missing'], stingers: [], leaving: [] })).toThrow(/no layer "missing"/);
  });

  it('plays layers by bar number, with velocities scaled by the part gain', () => {
    const p: Piece = {
      id: 't',
      tempo: 120,
      beatsPerBar: 4,
      layers: { a: layer('legno', 0.5, 'C3:4 | D3:4', 4) },
      levels: [['a']],
      thresholds: [],
      stingers: {},
      themes: {},
    };
    const second = barEvents(p, { bar: 3, level: 0, layers: ['a'], stingers: [], leaving: [] });
    expect(second).toEqual([{ beat: 0, dur: 4, pitch: 50, vel: 0.35, dyn: 0.7, slur: -2, track: 'a', voice: 'legno' }]);
    const { notes } = timeline(p, [calm, calm, calm]);
    expect(notes.map((n) => [n.beat, n.pitch])).toEqual([
      [0, 48],
      [4, 50],
      [8, 48],
    ]);
  });
});

describe('phrasing', () => {
  const line = (src: string, beatsPerBar = 4): Piece => ({
    id: 't',
    tempo: 120,
    beatsPerBar,
    layers: { a: layer('brass', 0.5, src, beatsPerBar) },
    levels: [['a']],
    thresholds: [],
    stingers: {},
    themes: {},
  });
  const slurs = (p: Piece, bar: number) => barEvents(p, { bar, level: 0, layers: ['a'], stingers: [], leaving: [] }).map((n) => n.slur);

  it("a note's dynamic is its own, whatever its part's gain", () => {
    const [accent, plain, ghost] = barEvents(line("C4:1! D4:1 .:1 E4:1'"), { bar: 0, level: 0, layers: ['a'], stingers: [], leaving: [] });
    expect([accent!.dyn, plain!.dyn, ghost!.dyn]).toEqual([1, 0.7, 0.4]);
    expect(accent!.vel).toBe(0.5);
  });

  it('slurs a note that follows straight on from another pitch, by the interval it came from', () => {
    expect(slurs(line('C4:1 D4:1 C4:1 G4:1'), 0)).toEqual([undefined, -2, 2, -7]);
  });

  it('starts afresh on an accent, after a rest, on a repeated pitch, and in or after a chord', () => {
    expect(slurs(line('C4:1 D4:1! .:1 E4:1'), 0)).toEqual([undefined, undefined, undefined]);
    expect(slurs(line('C4:1 C4:1 C4+E4:1 D4:1'), 0)).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });

  it('slurs across a bar line, from a note that ends on it or is tied over it', () => {
    const p = line('C4:2 E4:2 | D4:4 | -:2 F4:2 | C4:4');
    expect(slurs(p, 1)).toEqual([2]);
    expect(slurs(p, 2)).toEqual([-3]);
    // The piece's first bar has nothing before it; the loop's first bar does.
    expect(slurs(p, 0)).toEqual([undefined, -4]);
    expect(slurs(p, 4)).toEqual([undefined, -4]); // C4 after C4: the same pitch
    expect(slurs(line('C4:4 | D4:4'), 2)).toEqual([2]);
  });
});
