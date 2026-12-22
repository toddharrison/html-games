// The words and the arithmetic of the sound check (soundcheck.html; FEATURES §1 "Sound check"): a page
// anyone can open that times this machine playing the music at its busiest. Pure: the page (src/soundCheck.ts)
// does the timing, with the bench's own staging. `LIMITS.tier` is where the game takes its lighter sound
// (audio/context.ts), and the page concludes by the sound the game will pick.

/**
 * One scene, timed: the audio thread's share of one core over the scene, and over its busiest tenth of a second;
 * `rate`, the sample rate it was rendered at where it was not the full rate's (the last stand at 32 kHz).
 */
export interface Timing {
  what: string;
  share: number;
  peak: number;
  rate?: number;
}

export type Verdict = 'room' | 'close' | 'slow';

/** The game's two sounds: full, and the lighter sound a slow machine gets (32 kHz, every struck voice baked). */
export type Tier = 'full' | 'light';

/**
 * Shares of one core, by the last stand's busiest tenth of a second (the music alone, timed offline). One table,
 * three limits for two jobs:
 * - `close` and `slow` are the page's verdict on how a sound will play: a live battle adds its sound effects and
 *   the browser's own work on top, and has to finish every few milliseconds in time, so they sit well under the
 *   whole of a core. Provisional: no slow machine had been measured against what it sounds like.
 * - `tier` is where the game takes its lighter sound, by its quick check's estimate of the same number at start
 *   (`chooseTier` in audio/context.ts, audio/probe.ts). **Provisional** (the director's call, Dec 21, until the user
 *   has heard it and a playtester has reported): two playtesters' machines read 54% and 65% by the quick check,
 *   under the old limit (then `slow`, 70%), and crackled or broke up at full; this Mac reads about 32%.
 */
export const LIMITS = { close: 0.4, slow: 0.7, tier: 0.45 };

export const verdict = (peak: number): Verdict => (peak >= LIMITS.slow ? 'slow' : peak >= LIMITS.close ? 'close' : 'room');

/** The sound the game picks by its quick check's reading. */
export const tierOf = (reading: number): Tier => (reading >= LIMITS.tier ? 'light' : 'full');

/** The page's conclusion: the sound the game will pick here, named as `probeLine` names it (the test checks), and how the music will play in it. */
export const CONCLUSION_WORDS: Record<Tier, Record<Verdict, string>> = {
  full: {
    room: 'The game will play at full quality on this computer, and the music should play cleanly.',
    close: 'The game will play at full quality on this computer, and the music may crackle in the busiest moments of a battle.',
    slow: 'The game will play at full quality on this computer, but this computer is too slow for it: expect the music to crackle or break up when a battle is at its hottest.',
  },
  light: {
    room: 'The game will play at a lighter sound quality (32 kHz) on this computer, and the music should play cleanly.',
    close: 'The game will play at a lighter sound quality (32 kHz) on this computer, and the music may still crackle when a battle is at its hottest.',
    slow: 'The game will play at a lighter sound quality (32 kHz) on this computer, but even that is too much for this computer: expect the music to crackle or break up when a battle is at its hottest.',
  },
};

/**
 * What the page concludes from the quick check's reading (none: the game plays full, as when its check fails)
 * and the scenes: the sound the game will pick, and the verdict on the busiest moment of the last stand as that
 * sound plays it (the first scene at the full rate, or the first at another rate: the last stand at 32 kHz).
 * Undefined where that scene was not timed.
 */
export function conclusion(timings: readonly Timing[], reading?: number): { tier: Tier; verdict: Verdict } | undefined {
  const tier = reading === undefined ? 'full' : tierOf(reading);
  const stand = timings.find((t) => (t.rate === undefined) === (tier === 'full'));
  return stand && { tier, verdict: verdict(stand.peak) };
}

const percent = (x: number) => `${(x * 100).toFixed(1)}%`;

/** A scene's line: "The last stand: 18.6% of one core, 32.8% at its busiest". */
export const timingLine = (t: Timing): string => `${t.what}: ${percent(t.share)} of one core, ${percent(t.peak)} at its busiest`;

/** The game's own quick check at start (audio/probe.ts) and the sound it would pick by it (`LIMITS.tier`). */
export const probeLine = (reading: number): string => `The game's quick check at start: ${percent(reading)} at its busiest. This computer would play the game at ${tierOf(reading) === 'full' ? 'full quality' : 'a lighter sound quality (32 kHz)'}.`;

/** A sample rate as a player reads it: "44.1 kHz", "48 kHz". */
const kHz = (hz: number): string => `${+(hz / 1000).toFixed(1)} kHz`;

/** The rates: the device's own, and what the game would open its sound at here (`makeAudioContext`, audio/context.ts), with its sound's name. */
export const outputLine = (device: number, rate: number, tier: Tier): string =>
  `Sound output: the device runs at ${kHz(device)}; the game would open its sound at ${kHz(rate)} (${tier === 'full' ? 'full quality' : 'the lighter sound quality'}).`;

/**
 * What a visitor copies and sends back: the numbers, the probe's line, the conclusion (`Verdict:`), and enough about
 * the machine to know it by, with the rates last (`output`: none where the browser has no audio context).
 */
export function resultText(
  timings: readonly Timing[],
  about: { version: string; threads?: number; memory?: number; agent: string },
  probe?: number,
  output?: { device: number; rate: number },
): string {
  const said = conclusion(timings, probe);
  return [
    `Behemoth Protocol sound check, ${about.version}`,
    ...timings.map(timingLine),
    ...(probe === undefined ? [] : [probeLine(probe)]),
    ...(said ? [`Verdict: ${CONCLUSION_WORDS[said.tier][said.verdict]}`] : []),
    `Machine: ${about.threads ?? '?'} threads${about.memory ? `, ${about.memory} GB or more of memory` : ''}; ${about.agent}`,
    ...(output ? [outputLine(output.device, output.rate, probe === undefined ? 'full' : tierOf(probe))] : []),
  ].join('\n');
}
