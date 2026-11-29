import { dice } from '@html-games/sound';

/**
 * Every roll in the sound code (a shot's pitch and level, the noise, a section's ragged entries):
 * `Math.random` in play, seeded in an offline render (music/render.ts) so the same render comes out
 * the same twice. The sound's own randomness, apart from the sim's seeded RNG.
 */
export const random = dice();
