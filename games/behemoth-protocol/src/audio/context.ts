/**
 * The audio context the game plays through, made here and handed to Phaser (`audio.context` in
 * main.ts) so its output buffer and its sample rate can be chosen. Phaser's own is made with the browser's
 * default (`interactive`: the smallest buffer the device allows), which leaves a slow machine no room: the
 * music's busiest moments cost about three times its average (`npm run bench:sound`, "busiest 0.1 s"),
 * and on an old Intel Mac they overran it and the sound crackled (Dec 7, 2026). `playback` asks for a
 * larger buffer (Chrome: about 20 ms) that rides out a short peak, at the price of that much more delay
 * before a sound is heard. Safari ignores the hint.
 *
 * On a machine too slow for the music the context is opened at 32 kHz instead of the device's own rate
 * (FEATURES §13 "The slow-machine tier"): everything sounds the same but for what is above 16 kHz, and the
 * sound costs a third less. A short timed render at start (`probe` in probe.ts) decides; `?rate=` overrides it.
 */

import { verdict } from './soundCheck';

export const LATENCIES = ['interactive', 'balanced', 'playback'] as const;
export type Latency = (typeof LATENCIES)[number];

/** The game's choice: `?latency=` can change it to compare (FEATURES §1 "Practice URL parameters"). */
export const DEFAULT_LATENCY: Latency = 'playback';

/** The rate a slow machine plays at (Hz). */
export const LIGHT_RATE = 32000;

/** `?rate=`: the device's own rate, or 32 kHz; anything else (the default) lets the probe decide. */
export const RATES = ['device', '32000'] as const;
export type RateAsk = (typeof RATES)[number] | 'auto';

/**
 * The rate the context is to be opened at (`rate`; none is the device's own) and why: asked for in the URL,
 * or by the probe's reading (an estimate of the last stand's busiest tenth of a second, as a share of one
 * core; none if the probe failed).
 */
export type RateChoice = { rate?: number } & ({ by: 'asked' } | { by: 'probe'; reading?: number });

/**
 * What the context is opened at. Asked for, the probe isn't run. Otherwise 32 kHz where the probe reads
 * the machine as slow by the sound check's own limit (`LIMITS.slow`), and the device's own rate where it
 * doesn't, or where it fails.
 */
export async function chooseRate(ask: RateAsk, probe: () => Promise<number>): Promise<RateChoice> {
  if (ask === 'device') return { by: 'asked' };
  if (ask === '32000') return { by: 'asked', rate: LIGHT_RATE };
  const reading = await probe().catch(() => undefined);
  if (reading === undefined) return { by: 'probe' };
  return verdict(reading) === 'slow' ? { by: 'probe', reading, rate: LIGHT_RATE } : { by: 'probe', reading };
}

/** Each context made here, and the choice it was made from: for its debug line. */
const chosen = new WeakMap<BaseAudioContext, RateChoice>();

/**
 * A context asking for `latency` and the chosen rate, or undefined where none can be made (Phaser then
 * falls back to none). A browser that refuses the rate gets the context it would have had without one.
 */
export function makeAudioContext(latency: Latency, choice?: RateChoice, Context: typeof AudioContext | undefined = globalThis.AudioContext): AudioContext | undefined {
  if (typeof Context === 'undefined') return undefined;
  let ctx: AudioContext | undefined;
  if (choice?.rate) {
    try {
      ctx = new Context({ latencyHint: latency, sampleRate: choice.rate });
    } catch {
      // Refused: as if no rate had been asked for.
    }
  }
  try {
    ctx ??= new Context({ latencyHint: latency });
  } catch {
    return undefined;
  }
  if (choice) chosen.set(ctx, choice);
  return ctx;
}

/**
 * Whether the context was made for the slow-machine tier: the probe read the machine as slow, or `?rate=32000`
 * asked for it (so the tier can be heard on any machine). True even where the browser refused the rate:
 * the machine is as slow. What else the tier lightens reads this (the bake: `BAKE_LIGHT`).
 */
export function lightTier(ctx: BaseAudioContext): boolean {
  return chosen.get(ctx)?.rate !== undefined;
}

/** Why the context has its rate, for the debug overlay: `ASKED`, or `PROBE` and its reading and what it chose; `REFUSED` if the browser didn't give it. */
function rateWhy(ctx: BaseAudioContext, choice: RateChoice | undefined): string {
  if (!choice) return '';
  const refused = choice.rate && ctx.sampleRate !== choice.rate ? ' REFUSED' : '';
  if (choice.by === 'asked') return ` ASKED${refused}`;
  if (choice.reading === undefined) return ' PROBE FAILED';
  return ` PROBE ${Math.round(choice.reading * 100)}% ${choice.rate ? 'LIGHT' : 'FULL'}${refused}`;
}

/** For the debug overlay: what the context asked for and what the browser gave (ms from a sound's start to the speaker), and why its rate. */
export function latencyLine(ctx: AudioContext, asked: Latency): string {
  const ms = (s: number | undefined) => (s === undefined || !Number.isFinite(s) ? '-' : Math.round(s * 1000));
  return `AUDIO ${asked.toUpperCase()} BASE ${ms(ctx.baseLatency)}MS OUT ${ms(ctx.outputLatency)}MS ${ctx.sampleRate}HZ${rateWhy(ctx, chosen.get(ctx))}`;
}
