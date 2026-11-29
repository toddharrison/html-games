import type * as music from '@html-games/sound/music';

/**
 * The battle music's voices, and its scores' types in terms of them (SPEC §11.4 "Music"). The
 * notation, the director, and the player are the sound package's (`@html-games/sound/music`); what
 * each voice sounds like is in `orchestra.ts`, and the pieces are in `scores.ts`.
 */

export type VoiceId =
  | 'legno'
  | 'strings'
  | 'tremolo'
  | 'basses'
  | 'brass'
  | 'lowBrass'
  | 'horn'
  | 'timpani'
  | 'snare'
  | 'tamtam'
  | 'cymbal'
  | 'swell'
  | 'bells'
  | 'choir'
  | 'anvil'
  | 'reed';

export type Layer = music.Layer<VoiceId>;
export type Stinger = music.Stinger<VoiceId>;
export type Piece = music.Piece<VoiceId>;
export type { Theme } from '@html-games/sound/music';
