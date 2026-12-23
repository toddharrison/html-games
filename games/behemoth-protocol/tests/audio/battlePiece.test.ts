import { describe, expect, it } from 'vitest';
import { battlePiece, JUGGERNAUT, PIECES, SCORES } from '../../src/audio/music/scores';
import { BIOME_IDS } from '../../src/content/biomes';
import { BIOME_PIECES, MONOLITH_PIECE, PIECE_IDS } from '../../src/content/sound';
import { paramValue } from '../../src/params';

const music = (s: string) => paramValue('music', new URLSearchParams(s));

describe("the pieces' ids (content/sound.ts) and audio/'s pieces", () => {
  it("agree: each biome's piece, the Monolith's, and their order", () => {
    for (const biome of BIOME_IDS) expect(PIECES[biome].id, biome).toBe(BIOME_PIECES[biome]);
    expect(Object.keys(BIOME_PIECES)).toEqual(Object.keys(PIECES));
    expect(JUGGERNAUT.id).toBe(MONOLITH_PIECE);
    expect(SCORES.map((s) => s.piece.id)).toEqual(PIECE_IDS);
  });
});

describe("the piece a battle plays (battlePiece, where the battle's sound starts its music)", () => {
  it('asked for by id, that piece, whatever the biome and in a Pursuit too', () => {
    for (const id of PIECE_IDS) {
      const piece = SCORES.find((s) => s.piece.id === id)!.piece;
      for (const biome of BIOME_IDS) for (const pursuit of [false, true]) expect(battlePiece(id, pursuit, biome), `${id} ${biome} ${pursuit}`).toBe(piece);
    }
  });

  it("asked for by a biome's name, that biome's piece, as before the row gave an id", () => {
    for (const biome of BIOME_IDS) for (const where of BIOME_IDS) expect(battlePiece(music(`music=${biome}`), false, where)).toBe(PIECES[biome]);
    expect(battlePiece(music('music=arctic'), true, 'desert')).toBe(PIECES.arctic);
  });

  it("asked for nothing, or for something it doesn't know (an inherited name too): the biome's own, or the Monolith's in a Pursuit", () => {
    for (const s of ['', 'music', 'music=', 'music=kazoo', 'music=constructor', 'music=__proto__', 'music=toString']) {
      for (const biome of BIOME_IDS) {
        expect(battlePiece(music(s), false, biome), `${s} ${biome}`).toBe(PIECES[biome]);
        expect(battlePiece(music(s), true, biome), `${s} ${biome}`).toBe(JUGGERNAUT);
      }
    }
  });

  it("off: none is heard, and the one it would have played is still the battle's (its heat gauge reads its themes)", () => {
    expect(music('music=off')).toBe('off');
    for (const biome of BIOME_IDS) {
      expect(battlePiece('off', false, biome)).toBe(PIECES[biome]);
      expect(battlePiece('off', true, biome)).toBe(JUGGERNAUT);
    }
  });
});
