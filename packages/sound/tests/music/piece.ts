// A small piece for the music tests: four levels, a theme with its stinger and resolution, an arrival
// on reaching the top level, and a stinger two bars long.

import { layer, type Piece } from '../../src/music/score.ts';

export type TestVoice = 'drum' | 'strings' | 'brass' | 'cymbal' | 'choir';

export const PIECE: Piece<TestVoice> = {
  id: 'test',
  tempo: 120,
  beatsPerBar: 4,
  layers: {
    pulse: layer('drum', 1, 'C2:1*4', 4),
    ground: layer('strings', 0.5, 'C3:4 | D3:4', 4),
    brass: layer('brass', 0.8, 'G3:2 C4:2', 4),
    top: layer('brass', 0.6, 'G4:4', 4),
    'giant.march': layer('drum', 1, 'C2:1/2*8', 4),
  },
  levels: [['pulse'], ['pulse', 'ground'], ['pulse', 'ground', 'brass'], ['pulse', 'ground', 'brass', 'top']],
  thresholds: [0.15, 0.4, 0.7],
  stingers: {
    giant: { parts: [layer('brass', 1, 'C3:4!', 4)], mutes: ['brass'] },
    giantDown: { parts: [layer('brass', 1, 'C4:4!', 4)], mutes: ['ground'] },
    arrival: { parts: [layer('cymbal', 1, 'E4:4!', 4)], mutes: [] },
    fanfare: { parts: [layer('brass', 1, 'C4:4 | G4:4', 4), layer('cymbal', 1, 'E4:4!', 4)], mutes: ['pulse'] },
  },
  themes: { giant: { stinger: 'giant', resolve: 'giantDown', layers: ['giant.march'], replaces: ['ground'], floor: 1 } },
  rises: { 3: 'arrival' },
};
