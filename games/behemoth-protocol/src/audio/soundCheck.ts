// The words and the arithmetic of the sound check (soundcheck.html; FEATURES §1 "Sound check"): a page
// anyone can open that times this machine playing the music at its busiest. Pure: the page (src/soundCheck.ts)
// does the timing, with the bench's own staging.

/** One scene, timed: the audio thread's share of one core over the scene, and over its busiest tenth of a second. */
export interface Timing {
  what: string;
  share: number;
  peak: number;
}

export type Verdict = 'room' | 'close' | 'slow';

/**
 * Where a machine stops being safe, by the last stand's busiest tenth of a second (the music alone, timed
 * offline). A live battle adds its sound effects and the browser's own work on top, and has to finish every
 * few milliseconds in time, so the lines sit well under the whole of a core. Provisional: no slow machine has
 * been measured against what it sounds like.
 */
export const LIMITS = { close: 0.4, slow: 0.7 };

export const verdict = (peak: number): Verdict => (peak >= LIMITS.slow ? 'slow' : peak >= LIMITS.close ? 'close' : 'room');

export const VERDICT_WORDS: Record<Verdict, string> = {
  room: 'This computer has room to spare: the music should play cleanly.',
  close: 'This computer is close to its limit: the music may crackle in the busiest moments of a battle.',
  slow: 'This computer is too slow for the music as it is now: expect it to crackle or break up when a battle is at its hottest.',
};

const percent = (x: number) => `${(x * 100).toFixed(1)}%`;

/** A scene's line: "The last stand: 18.6% of one core, 32.8% at its busiest". */
export const timingLine = (t: Timing): string => `${t.what}: ${percent(t.share)} of one core, ${percent(t.peak)} at its busiest`;

/** What a visitor copies and sends back: the numbers, the verdict, and enough about the machine to know it by. */
export function resultText(timings: readonly Timing[], about: { version: string; threads?: number; memory?: number; agent: string }): string {
  const first = timings[0];
  return [
    `Behemoth Protocol sound check, ${about.version}`,
    ...timings.map(timingLine),
    ...(first ? [`Verdict: ${VERDICT_WORDS[verdict(first.peak)]}`] : []),
    `Machine: ${about.threads ?? '?'} threads${about.memory ? `, ${about.memory} GB or more of memory` : ''}; ${about.agent}`,
  ].join('\n');
}
