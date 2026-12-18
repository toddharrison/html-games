import { barSeconds, Director, timeline, voicesOf, writeMidi, type MusicInput } from '@html-games/sound/music';
import { describe, expect, it } from 'vitest';
import { duckFor } from '../../src/audio/music/duck';
import { BAND, GM } from '../../src/audio/music/orchestra';
import type { Piece } from '../../src/audio/music/score';
import { ADVANCE, JUGGERNAUT, LAST_STAND, MONOLITH_DOWN, PIECES, SCORES } from '../../src/audio/music/scores';

const calm: MusicInput = { heat: 0, themes: [] };
const at = (heat: number, themes: string[] = [], ended: string[] = []): MusicInput => ({ heat, themes, ended });

describe('scores', () => {
  const pieces: Piece[] = SCORES.map((s) => s.piece);

  it('every biome has a piece of its own, and the Monolith has one more', () => {
    expect(new Set(pieces.map((p) => p.id)).size).toBe(pieces.length);
    expect(pieces).toEqual([...Object.values(PIECES), JUGGERNAUT]);
  });

  for (const piece of pieces) {
    it(`${piece.id}: every name it uses exists, and every layer loops in step`, () => {
      const phrase = Math.max(...Object.values(piece.layers).map((l) => l.bars.length));
      for (const l of Object.values(piece.layers)) expect(phrase % l.bars.length).toBe(0);
      expect(piece.levels).toHaveLength(piece.thresholds.length + 1);
      // A level may name a recording as well as a layer.
      for (const level of piece.levels) for (const id of level) expect(piece.layers[id] ?? piece.recordings?.[id], id).toBeDefined();
      for (const theme of Object.values(piece.themes)) {
        for (const id of [...theme.layers, ...theme.replaces]) expect(piece.layers[id], id).toBeDefined();
        for (const id of [theme.stinger, theme.resolve]) if (id) expect(piece.stingers[id], id).toBeDefined();
        expect(theme.floor).toBeLessThan(piece.levels.length);
      }
      for (const s of Object.values(piece.stingers)) for (const id of s.mutes) expect(piece.layers[id], id).toBeDefined();
    });

    it(`${piece.id}: 16 bars (the theme, then the climb), and the siege tank's march over strings of its own`, () => {
      expect(Math.max(...Object.values(piece.layers).map((l) => l.bars.length))).toBe(16);
      expect(piece.layers['siegeTank.ground']!.voice).toBe('strings');
      expect(piece.themes.siegeTank!.layers).toContain('siegeTank.ground');
      expect(piece.themes.siegeTank!.replaces).toEqual(expect.arrayContaining(['ground', 'bass']));
    });

    it(`${piece.id}: a crash on the bar it reaches full intensity`, () => {
      const { plans } = timeline(piece, [calm, at(0.9), at(0.9), calm, calm, calm, at(0.9)]);
      expect(plans.map((p) => p.stingers.map((s) => s.id))).toEqual([[], ['arrival'], [], [], [], [], ['arrival']]);
      expect(piece.stingers.arrival!.parts.map((p) => p.voice)).toEqual(['cymbal']);
    });

    it(`${piece.id}: bars of 2–3 s, so a change in the fight is heard within one`, () => {
      expect(barSeconds(piece)).toBeGreaterThan(2);
      expect(barSeconds(piece)).toBeLessThan(3);
    });

    it(`${piece.id}: the siege tank's theme, stingers, and finale, each a bar long`, () => {
      expect(piece.themes.siegeTank).toMatchObject({ stinger: 'siegeTank', resolve: 'siegeTankDown' });
      for (const id of ['siegeTank', 'siegeTankDown', 'finale']) {
        for (const p of piece.stingers[id]!.parts) expect(p.bars, id).toHaveLength(1);
      }
      const { plans } = timeline(piece, [at(0.9, ['siegeTank']), at(0.9, ['siegeTank'])]);
      expect(plans[1]!.layers).toEqual(expect.arrayContaining(piece.themes.siegeTank!.layers));
      for (const id of piece.themes.siegeTank!.replaces) expect(plans[1]!.layers).not.toContain(id);
    });

    it(`${piece.id}: each level adds to the one below`, () => {
      piece.levels.slice(1).forEach((level, i) => {
        for (const id of piece.levels[i]!) expect(level).toContain(id);
      });
    });
  }

  it('advance: 5/4 at 138, a bar lasting about 2.17 s', () => {
    expect(barSeconds(ADVANCE)).toBeCloseTo(2.174, 3);
  });

  it("juggernaut: Mars's rhythm in every bar of the wood, the Monolith's two footfalls from the first level, and its theme's leap falling back to the tritone", () => {
    const strokes = (bar: readonly { beat: number }[]) => bar.map((n) => +n.beat.toFixed(3));
    // A triplet, two beats, two eighths, a beat (in octaves: two notes to a stroke).
    const rhythm = [0, 0.333, 0.667, 1, 2, 3, 3.5, 4];
    for (const bar of JUGGERNAUT.layers.pulse!.bars.slice(0, 7)) expect([...new Set(strokes(bar))]).toEqual(rhythm);
    expect(JUGGERNAUT.levels[0]).toContain('stamp');
    for (const bar of JUGGERNAUT.layers.stamp!.bars) expect([...new Set(strokes(bar))].slice(0, 2)).toEqual([0, 3]);
    const theme = JUGGERNAUT.layers.horns!.bars.slice(0, 3).flat().map((n) => n.pitch);
    expect([theme[1]! - theme[0]!, theme[2]! - theme[0]!]).toEqual([8, 6]);
    // Slower than Advance, and lower.
    expect(barSeconds(JUGGERNAUT)).toBeGreaterThan(barSeconds(ADVANCE));
    expect(JUGGERNAUT.layers.pulse!.bars[0]![0]!.pitch).toBeLessThan(ADVANCE.layers.pulse!.bars[0]![0]!.pitch);
  });

  it("every piece has the chord the Monolith's fall is marked with", () => {
    for (const piece of pieces) expect(piece.stingers[MONOLITH_DOWN], piece.id).toBeDefined();
  });
});

describe('the director on a battle score', () => {
  const piece = ADVANCE;

  it('a big enemy brings its stinger on the next bar, then its layers in place of the ones it replaces', () => {
    const d = new Director(piece);
    d.next(calm);
    const arrive = d.next(at(0, ['siegeTank']));
    expect(arrive.stingers).toEqual([{ id: 'siegeTank', bar: 0 }]);
    expect(arrive.level).toBe(piece.themes.siegeTank!.floor);
    expect(arrive.layers).not.toContain('brass'); // muted by the stinger
    const fight = d.next(at(0, ['siegeTank']));
    expect(fight.stingers).toEqual([]);
    expect(fight.layers).toEqual(expect.arrayContaining(['siegeTank.march', 'siegeTank.treads', 'pulse']));
    expect(fight.layers).not.toContain('timpani');
    const down = d.next(at(0, [], ['siegeTank']));
    expect(down.stingers).toEqual([{ id: 'siegeTankDown', bar: 0 }]);
    expect(down.layers).not.toContain('siegeTank.march');
    expect(down.layers).not.toContain('ground'); // the resolution has the stage
  });
});

describe('the last stand', () => {
  const stand = at(1, [LAST_STAND]);
  /** The layer that carries a piece's melody: the full-length one at the melody's gain among those the third level adds. */
  const melodyOf = (piece: Piece) =>
    piece.levels[2]!.filter((id) => !piece.levels[1]!.includes(id)).find((id) => piece.layers[id]?.bars.length === 16 && piece.layers[id]!.gain === 0.5)!;

  for (const { piece } of SCORES) {
    it(`${piece.id}: a charge of its own theme, blended in over a bar`, () => {
      const theme = piece.themes[LAST_STAND]!;
      expect(theme).toMatchObject({ stinger: LAST_STAND, floor: piece.levels.length - 1 });
      for (const p of piece.stingers[LAST_STAND]!.parts) expect(p.bars).toHaveLength(1);
      const d = new Director(piece);
      d.next(at(0.9));
      // The bar it begins: the stinger, the gallop and the drums already under it, the melody and the fanfare held back.
      const first = d.next(stand);
      expect(first.stingers).toEqual([{ id: LAST_STAND, bar: 0 }]);
      expect(first.layers).toEqual(expect.arrayContaining(['lastStand.gallop', 'lastStand.drums', 'lastStand.snare']));
      expect(first.layers).not.toContain('pulse');
      expect(first.layers).not.toContain('lastStand.fanfare');
      // The next: the fanfare over whatever carries the melody, which is back unless the composer gave its place to the fanfare.
      const second = d.next(stand);
      expect(second.stingers).toEqual([]);
      expect(second.layers).toEqual(expect.arrayContaining(['lastStand.fanfare', 'lastStand.fanfare.low', 'ground']));
      expect(second.layers.includes(melodyOf(piece))).toBe(!theme.replaces.includes(melodyOf(piece)));
      for (const id of theme.replaces) expect(second.layers).not.toContain(id);
      expect(second.level).toBe(piece.levels.length - 1);
    });

    it(`${piece.id}: the gallop is busier than the ostinato it replaces, and the brass's fanfare follows the melody, the trombones under it`, () => {
      const strokes = (id: string) => piece.layers[id]!.bars[0]!.length;
      expect(strokes('lastStand.gallop')).toBeGreaterThan(strokes('pulse'));
      const melody = piece.layers[melodyOf(piece)]!;
      const fanfare = piece.layers['lastStand.fanfare']!;
      const low = piece.layers['lastStand.fanfare.low']!;
      expect([fanfare.voice, low.voice]).toEqual(['brass', 'lowBrass']);
      // In three bars of four at least, it opens on the melody's note.
      const opens = fanfare.bars.filter((bar, i) => bar[0] && melody.bars[i]![0] && bar[0].pitch % 12 === melody.bars[i]![0]!.pitch % 12).length;
      expect(opens).toBeGreaterThanOrEqual(12);
      // The trombones about an octave under it.
      const mean = (l: typeof low) => l.bars.flat().reduce((a, n) => a + n.pitch, 0) / l.bars.flat().length;
      expect(mean(fanfare) - mean(low)).toBeGreaterThan(11);
    });
  }
});

describe('the orchestra', () => {
  it('has a seat, an instrument, and a MIDI stand-in for every voice the scores call on', () => {
    for (const { piece } of SCORES) {
      for (const voice of voicesOf(piece)) {
        expect(BAND.seats[voice], voice).toBeDefined();
        expect(BAND.instruments[voice], voice).toBeTypeOf('function');
        expect(GM[voice], voice).toBeDefined();
      }
    }
  });

  it('writes a MIDI file of a score, a track for each part', () => {
    const { notes } = timeline(ADVANCE, [at(0.9), at(0.9, ['siegeTank'])]);
    const bytes = writeMidi(notes, ADVANCE, GM);
    expect(String.fromCharCode(...bytes.subarray(0, 4))).toBe('MThd');
    expect([...bytes.subarray(8, 12)]).toEqual([0, 1, 0, new Set(notes.map((n) => n.track)).size + 1]);
  });
});

describe('ducking under the sound effects', () => {
  const onBoard = { gain: 1, pan: 0, distance: 0 };
  const far = { gain: 0.3, pan: 0.4, distance: 400 };

  it('ducks under big sounds by how loud they land', () => {
    expect(duckFor('cannon', 0.8, onBoard)!.depth).toBeCloseTo(0.36);
    expect(duckFor('explosion', 1, far)!.depth).toBeCloseTo(0.15);
    expect(duckFor('detonation', 2, onBoard)).toEqual({ depth: 1, hold: 4 });
  });

  it('leaves the music alone for small, far, or steady sounds', () => {
    expect(duckFor('cannon', 0.3, far)).toBeNull(); // a light tank's shot across the field
    expect(duckFor('rotary', 1, onBoard)).toBeNull(); // the AP guns would make it pump
    expect(duckFor('pickup', 1, onBoard)).toBeNull();
  });

  it('cab warnings always duck it, and hold it down long enough to be heard', () => {
    for (const s of ['alarm', 'missileWarning', 'lockOn'] as const) {
      const d = duckFor(s, 1, onBoard)!;
      expect(d.depth).toBeGreaterThanOrEqual(0.45);
      expect(d.hold).toBeGreaterThanOrEqual(0.8);
    }
  });
});
