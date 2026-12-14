import { bandParts, layout, notate, parse, pieceMidi, readPieceMidi, rebar, type Note } from '@html-games/sound/music';
import { describe, expect, it } from 'vitest';
// The file as text: the tests are typed for the page, not for Node.
import partsInc from '../../band/Parts.inc?raw';
import type { Piece } from '../../src/audio/music/score';
import { SCORES } from '../../src/audio/music/scores';

/** The battle music out to a composer's DAW and back (FEATURES §13, "Out to a DAW and back"). */
describe('the scores out to a DAW and back', () => {
  const pieces: Piece[] = SCORES.map((s) => s.piece);
  const flat = (bars: readonly (readonly Note[])[], beats: number) =>
    rebar(bars, beats).map((bar) => [...bar].sort((a, b) => a.beat - b.beat || a.pitch - b.pitch).map((n) => [+n.beat.toFixed(4), +n.dur.toFixed(4), n.pitch, +n.vel.toFixed(4)]));

  for (const piece of pieces) {
    it(`${piece.id}: every part can be written as notation that reads back as itself`, () => {
      for (const part of layout(piece).parts) {
        const text = notate(part.bars, piece.beatsPerBar);
        expect(flat(parse(text, piece.beatsPerBar), piece.beatsPerBar), `${part.name}: ${text}`).toEqual(flat(part.bars, piece.beatsPerBar));
      }
    });

    it(`${piece.id}: its MIDI file reads back as the score, nothing changed and nothing put right`, () => {
      const back = readPieceMidi(pieceMidi(piece), piece);
      expect(back.parts).toHaveLength(layout(piece).parts.length);
      expect(back.parts.filter((p) => p.changed || p.revoiced).map((p) => p.name)).toEqual([]);
      expect([back.tempo, back.missing, back.tidied, back.problems]).toEqual([undefined, [], [], []]);
    });
  }

  it("the plugin's list of parts (band/Parts.inc) is the scores': run `npm run band:parts` after changing a score", () => {
    expect(partsInc).toBe(bandParts(pieces, '`npm run band:parts` (games/behemoth-protocol)'));
  });
});
