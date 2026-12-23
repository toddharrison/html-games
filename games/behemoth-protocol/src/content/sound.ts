/**
 * The sound's choices by name, which the URL params read (`?music=`, `?latency=`, `?rate=`) without
 * reaching into `audio/`: the pieces' ids, the output buffers, and the sample rates that can be asked
 * for. What each one is lives in `audio/`: the pieces in `audio/music/scores.ts` (`battlePiece` finds
 * one by its id), the buffers and the rates in `audio/context.ts`.
 */

import type { BiomeId } from './biomes';

/** Each biome's piece, by its id, in the order the mission builder lists them (`PIECES` in audio/music/scores.ts is the pieces). */
export const BIOME_PIECES = {
  temperate: 'advance',
  arctic: 'whiteout',
  industrial: 'foundry',
  desert: 'mirage',
  wasteland: 'ashes',
} as const satisfies Record<BiomeId, string>;

/** The Monolith's piece, which a Pursuit plays whatever the biome (`JUGGERNAUT`). */
export const MONOLITH_PIECE = 'juggernaut';

export type PieceId = (typeof BIOME_PIECES)[BiomeId] | typeof MONOLITH_PIECE;

/** Every piece's id: each biome's, then the Monolith's (the order of `SCORES`). */
export const PIECE_IDS: readonly PieceId[] = [...Object.values(BIOME_PIECES), MONOLITH_PIECE];

/** The output buffers the sound's context can be asked for (`latencyHint`). */
export const LATENCIES = ['interactive', 'balanced', 'playback'] as const;
export type Latency = (typeof LATENCIES)[number];

/** The game's choice: `?latency=` can change it to compare (FEATURES §1 "Practice URL parameters"). */
export const DEFAULT_LATENCY: Latency = 'playback';

/** `?rate=`: the full sound (the device's own rate, at most `MAX_RATE`), or 32 kHz; anything else (the default) lets the probe decide. */
export const RATES = ['device', '32000'] as const;
export type RateAsk = (typeof RATES)[number] | 'auto';
