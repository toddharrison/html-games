import { Bake, hz, type Band, type BakeNote, type BakeStatus } from '@html-games/sound/music';
import { random } from '../random';
import { BAND, BUS, PATCH } from './orchestra';
import type { Piece, VoiceId } from './score';

/**
 * The voices whose notes may be rendered ahead and played from memory (`?bake=`; FEATURES §13 "The col
 * legno, baked"), and how: its name in the builder, the takes made of each note (it rolls dice in every
 * note, so one take would sound stamped), and the seconds one of its notes sounds before it has rung down
 * to nothing (-140 dB), with room to spare (a take still sounding then fails the bake: live throughout).
 * The sound package's `Bake` does the work; this says what.
 *
 * Only struck voices: each one's sound follows its pitch, its dynamic, and its level, never a note's
 * length or a slur (the bake can't follow those). The col legno alone makes 14 to 19 points of the music's
 * busiest tenth of a second; its notes ring down to nothing by 0.29 s at the most (its lowest note,
 * accented, at 44.1 and at 32 kHz), so half a second. The timpani, the snare, and the anvil are far
 * cheaper live (FEATURES §13 "The struck voices, baked" has what each saves and holds). The timpani has
 * one take: its notes are long (three takes held 33 to 54 MB a piece), and all it rolls is where its
 * mallet's two short bursts of noise start, so one stroke is not told from the next.
 */
export const BAKE = {
  legno: { name: 'col legno', takes: 3, ring: 0.5 },
  timpani: { name: 'timpani', takes: 1, ring: 2 },
  snare: { name: 'snare', takes: 3, ring: 0.4 },
  anvil: { name: 'anvil', takes: 3, ring: 1.5 },
} as const satisfies Partial<Record<VoiceId, { name: string; takes: number; ring: number }>>;

export type BakeVoice = keyof typeof BAKE;
export const BAKE_VOICES = Object.keys(BAKE) as BakeVoice[];
/** The voices a battle bakes unless `?bake=` says otherwise: the col legno (the user's call, Dec 18, having heard it). */
export const BAKE_DEFAULT: readonly BakeVoice[] = ['legno'];
/**
 * And on the slow-machine tier (`lightTier` in audio/context.ts; the user, Dec 18): every voice the table
 * allows. The others save little and a baked timpani or snare is a little less varied, which a machine
 * that would otherwise crackle can spare.
 */
export const BAKE_LIGHT: readonly BakeVoice[] = BAKE_VOICES;

/**
 * The voices `?bake=` (or `render:music -- --bake=`) asks for: a list, comma-separated, of those `BAKE`
 * allows, `all` of them, or `none`; not given at all (`null`), `BAKE_DEFAULT`, or `BAKE_LIGHT` on the
 * slow-machine tier (`light`).
 */
export function bakeVoices(asked: string | null, light = false): BakeVoice[] {
  if (asked === null) return [...(light ? BAKE_LIGHT : BAKE_DEFAULT)];
  const names = asked.split(',');
  return BAKE_VOICES.filter((v) => names.includes(v) || names.includes('all'));
}

/**
 * Every note of `voice` the piece can play, as the score gives it: every layer (each level's, then every
 * theme's: the siege tank, the last stand) and every stinger (the finale among them), at its part's gain.
 * The levels come first, quietest first, so what a battle opens with is baked first.
 */
export function pieceNotes(piece: Piece, voice: VoiceId): BakeNote[] {
  const layers = [...new Set([...piece.levels.flat(), ...Object.keys(piece.layers)])].flatMap((id) => piece.layers[id] ?? []);
  const parts = [...layers, ...Object.values(piece.stingers).flatMap((s) => s.parts)].filter((p) => p.voice === voice);
  return parts.flatMap((p) => p.bars.flat().map((n) => ({ f: hz(n.pitch), dyn: n.vel, vel: n.vel * p.gain })));
}

/** A piece's bake: the band to play it with (the baked voices' notes from memory once ready), and its state. */
export interface PieceBake {
  band: Band<VoiceId>;
  bakes: readonly (readonly [BakeVoice, Bake])[];
  /** Bakes every voice in turn at the playing context's rate. Never rejects. */
  start(rate: number): Promise<void>;
  stop(): void;
}

/**
 * The bake of `voices` in `piece`. `seed`: the first take's (a render gives a fixed one, a battle rolls one);
 * `rest`: the bake's rest between takes against their own time (a render's is 0). A voice's numbers are its
 * `PATCH` entry: change one while it plays and its notes play live (never an old take).
 */
export function bakePiece(piece: Piece, voices: readonly BakeVoice[], o: { seed: number; rest?: number }): PieceBake {
  const bakes = voices.map((voice) => {
    const { takes, ring } = BAKE[voice];
    return [voice, new Bake(BAND.instruments[voice], pieceNotes(piece, voice), { takes, ring, numbers: () => PATCH[voice], dice: random, seed: o.seed, reach: BUS.touch, rest: o.rest })] as const;
  });
  const instruments = { ...BAND.instruments, ...Object.fromEntries(bakes.map(([voice, bake]) => [voice, bake.instrument])) };
  // The band as it is, its getters (what the desk changes) included, but for the baked voices.
  const band = Object.defineProperties({}, { ...Object.getOwnPropertyDescriptors(BAND), instruments: { value: instruments, enumerable: true } }) as Band<VoiceId>;
  let stopped = false;
  return {
    band,
    bakes,
    async start(rate) {
      for (const [, bake] of bakes) if (!stopped) await bake.start(rate);
    },
    stop() {
      stopped = true;
      for (const [, bake] of bakes) bake.stop();
    },
  };
}

/** The debug overlay's lines, one a baked voice: pending (notes made of those asked), ready (notes, takes, memory, time), failed or stale (both: live). */
export function bakeLine(bakes: PieceBake['bakes']): string {
  const one = (voice: BakeVoice, s: BakeStatus) => {
    const name = voice.toUpperCase();
    if (s.state === 'pending') return `${name} PENDING ${s.baked}/${s.notes}`;
    if (s.state === 'ready') return `${name} READY ${s.notes} NOTES ${s.takes} TAKES ${(s.bytes / 1e6).toFixed(1)}MB ${(s.ms / 1000).toFixed(1)}S`;
    return `${name} ${s.state === 'failed' ? 'FAILED' : 'STALE'} (LIVE)`;
  };
  return bakes.map(([voice, bake]) => `BAKE ${one(voice, bake.status)}`).join('\n');
}
