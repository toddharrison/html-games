/**
 * The audio context the game plays through, made here and handed to Phaser (`audio.context` in
 * main.ts) so its output buffer can be chosen. Phaser's own is made with the browser's default
 * (`interactive`: the smallest buffer the device allows), which leaves a slow machine no room: the
 * music's busiest moments cost about three times its average (`npm run bench:sound`, "busiest 0.1 s"),
 * and on an old Intel Mac they overran it and the sound crackled (Dec 7, 2026). `playback` asks for a
 * larger buffer (Chrome: about 20 ms) that rides out a short peak, at the price of that much more delay
 * before a sound is heard. Safari ignores the hint.
 */

export const LATENCIES = ['interactive', 'balanced', 'playback'] as const;
export type Latency = (typeof LATENCIES)[number];

/** The game's choice: `?latency=` can change it to compare (FEATURES §1 "Practice URL parameters"). */
export const DEFAULT_LATENCY: Latency = 'playback';

/** A context asking for `latency`, or undefined where none can be made (Phaser then falls back to none). */
export function makeAudioContext(latency: Latency): AudioContext | undefined {
  if (typeof AudioContext === 'undefined') return undefined;
  try {
    return new AudioContext({ latencyHint: latency });
  } catch {
    return undefined;
  }
}

/** For the debug overlay: what the context asked for and what the browser gave (ms from a sound's start to the speaker). */
export function latencyLine(ctx: AudioContext, asked: Latency): string {
  const ms = (s: number | undefined) => (s === undefined || !Number.isFinite(s) ? '-' : Math.round(s * 1000));
  return `AUDIO ${asked.toUpperCase()} BASE ${ms(ctx.baseLatency)}MS OUT ${ms(ctx.outputLatency)}MS ${ctx.sampleRate}HZ`;
}
