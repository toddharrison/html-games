// The words and the arithmetic of the sound check (soundcheck.html; FEATURES §1 "Sound check"): a page
// anyone can open that times this machine playing the game's sound at its busiest. Pure: the page (src/soundCheck.ts)
// does the timing, with the bench's own staging. `LIMITS.tier` is where the game takes its lighter sound
// (audio/context.ts), and the page concludes by the sound the game will pick, a thread at a time.

import type { ContextHealth } from '@html-games/sound';
import { smallLines, type SmallFigures, type SmallId } from './smallTimings';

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

/** A scene the page could not time here, and why, in plain words (`MISSED`). */
export interface Missed {
  what: string;
  missed: string;
}

export type Scene = Timing | Missed;

export const timedHere = (s: Scene | undefined): s is Timing => s !== undefined && 'peak' in s;

/** Why something was not measured, as the result says it. */
export const MISSED = {
  /** Firefox has no `suspend` on an offline context: the bench's scenes pause their render every frame to play the next frame's sounds. */
  noPause: "this browser can't pause a render, which this timing needs",
  /** A pause asked for that never came back, or a render that ran on through it. */
  noReturn: 'this browser does not come back from a pause in a render, which this timing needs',
  after: 'an earlier timing did not come back, so the page did not try this one',
  late: (seconds: number) => `it did not finish within ${seconds} s, so the page went on without it`,
  failed: (why: string) => `it failed here (${why})`,
};

export type Verdict = 'room' | 'close' | 'slow';

/** The game's two sounds: full, and the lighter sound a slow machine gets (32 kHz, every struck voice baked). */
export type Tier = 'full' | 'light';

/**
 * Shares of one core, at a thread's busiest tenth of a second (timed offline). One table, three limits for two jobs:
 * - `close` and `slow` are the page's verdict on how a sound will play: a live battle adds the browser's own work on
 *   top, and has to finish every few milliseconds in time, so they sit well under the whole of a core. Provisional:
 *   no slow machine had been measured against what it sounds like. Applied to each thread the game plays its sound on.
 * - `tier` is where the game takes its lighter sound, by its quick check's estimate of the last stand's music at its
 *   busiest at start (`chooseTier` in audio/context.ts, audio/probe.ts). **Provisional** (the director's call, Dec 21,
 *   until the user has heard it and a playtester has reported): two playtesters' machines read 54% and 65% by the
 *   quick check, under the old limit (then `slow`, 70%), and crackled or broke up at full; this Mac reads about 32%.
 */
export const LIMITS = { close: 0.4, slow: 0.7, tier: 0.45 };

export const verdict = (peak: number): Verdict => (peak >= LIMITS.slow ? 'slow' : peak >= LIMITS.close ? 'close' : 'room');

/** The sound the game picks by its quick check's reading. */
export const tierOf = (reading: number): Tier => (reading >= LIMITS.tier ? 'light' : 'full');

const percent = (x: number) => `${(x * 100).toFixed(1)}%`;

/** A scene's line: "The last stand: 18.6% of one core, 32.8% at its busiest"; one not timed: "The last stand: not measured: …". */
export const timingLine = (t: Scene): string => (timedHere(t) ? `${t.what}: ${percent(t.share)} of one core, ${percent(t.peak)} at its busiest` : `${t.what}: not measured: ${t.missed}`);

const TIER_NAME: Record<Tier, string> = { full: 'full quality', light: 'a lighter sound quality (32 kHz)' };

/** The game's own quick check at start (audio/probe.ts) and the sound it would pick by it (`LIMITS.tier`). */
export const probeLine = (reading: number): string => `The game's quick check at start: ${percent(reading)} at its busiest. This computer would play the game at ${TIER_NAME[tierOf(reading)]}.`;

/** The quick check not measured: the game plays full, as it does when its check fails. */
export const probeMissedLine = (why: string): string => `The game's quick check at start: not measured: ${why}. The game would play at full quality, as it does when its check fails.`;

/** The music and the effects of the last stand as the game will play them on this machine's sound, each a thread of its own, and both on one where the game would have one. */
export interface OnTier {
  tier: Tier;
  music: Scene;
  effects: Scene;
  /** Timed only where the game would play both on one context. */
  both?: Scene;
}

/** What each of the three is called: as the bench's `two threads: the last stand …` rows play them (`twoThreads` in soundBench.ts). */
export function onTierWhat(tier: Tier): { music: string; effects: string; both: string } {
  const how = tier === 'full' ? 'full quality, timed at 44.1 kHz, the bench\'s rate; the col legno baked' : 'the lighter sound: 32 kHz, every struck voice baked';
  const rate = tier === 'full' ? '44.1 kHz' : '32 kHz';
  return {
    music: `The music as the game will play it here (${how}), the last stand`,
    effects: `The sound effects of the last stand's fight as the game will play them here (the machine running, at ${rate})`,
    both: 'The music and the effects together on one thread, timed together',
  };
}

/** How many contexts the game would play its sound on here: two (the music on its own, the default) unless the page found a second can't be had. */
export type Contexts = 'two' | 'one';

/** What the verdict was judged on: each thread apart, one of them alone (the other not measured), both timed together, or both bounded by adding their busiest. */
export type Judged =
  | { by: 'threads'; worse: 'music' | 'effects'; peak: number; other: number }
  | { by: 'alone'; thread: 'music' | 'effects'; peak: number }
  | { by: 'together' | 'added'; peak: number };

/**
 * The verdict on the sound the game will pick (by the quick check's reading; none: full, as when it fails) and what it
 * rests on. Two contexts: the page's limits on the music's busiest and the effects' apart, the worse naming it. One:
 * on the two timed together, or, where that was not measured, on the music's busiest and the effects' added (an upper
 * bound: their busiest moments need not be one moment). Only what was measured counts; with nothing to judge on, none.
 */
export function judge(onTier: OnTier | undefined, contexts: Contexts, reading?: number): { tier: Tier; verdict?: Verdict; judged?: Judged } {
  const tier = reading === undefined ? 'full' : tierOf(reading);
  if (!onTier) return { tier };
  const { music, effects, both } = onTier;
  let judged: Judged | undefined;
  if (contexts === 'one' && timedHere(both)) judged = { by: 'together', peak: both.peak };
  else if (timedHere(music) && timedHere(effects)) {
    if (contexts === 'one') judged = { by: 'added', peak: music.peak + effects.peak };
    else {
      const worse = effects.peak > music.peak ? 'effects' : 'music';
      judged = { by: 'threads', worse, peak: Math.max(music.peak, effects.peak), other: Math.min(music.peak, effects.peak) };
    }
  } else if (timedHere(music)) judged = { by: 'alone', thread: 'music', peak: music.peak };
  else if (timedHere(effects)) judged = { by: 'alone', thread: 'effects', peak: effects.peak };
  return judged ? { tier, verdict: verdict(judged.peak), judged } : { tier };
}

const THREAD = { music: "the music's", effects: "the effects'" };

/** The verdict's words: the sound the game will pick here, what to expect of it, and what that was judged on. */
export function verdictWords(tier: Tier, said: Verdict, judged: Judged): string {
  const who = judged.by === 'threads' ? judged.worse : judged.by === 'alone' ? judged.thread : 'both';
  const sound = who === 'music' ? 'the music' : who === 'effects' ? 'the sound effects' : 'the sound';
  const expect =
    said === 'room'
      ? ', and its sound should play cleanly.'
      : said === 'close'
        ? tier === 'full'
          ? `, and ${sound} may crackle in the busiest moments of a battle.`
          : `, and ${sound} may still crackle when a battle is at its hottest.`
        : tier === 'full'
          ? `, but this computer is too slow for it: expect ${sound} to crackle or break up when a battle is at its hottest.`
          : `, but even that is too much for this computer: expect ${sound} to crackle or break up when a battle is at its hottest.`;
  const on =
    judged.by === 'threads'
      ? `Judged a thread at a time, as the game plays the music and the effects on two: ${THREAD[judged.worse]} ${percent(judged.peak)} at its busiest, ${THREAD[judged.worse === 'music' ? 'effects' : 'music']} ${percent(judged.other)}.`
      : judged.by === 'alone'
        ? `Judged on ${THREAD[judged.thread]} thread alone, ${percent(judged.peak)} at its busiest: ${THREAD[judged.thread === 'music' ? 'effects' : 'music']} could not be measured here.`
        : judged.by === 'together'
          ? `Judged on one thread, as this browser would play the music and the effects together: ${percent(judged.peak)} at its busiest, the two timed together.`
          : `Judged on one thread, as this browser would play the music and the effects together: at most ${percent(judged.peak)} at its busiest, the music's busiest and the effects' added (they were not timed together).`;
  return `The game will play at ${TIER_NAME[tier]} on this computer${expect} ${on}`;
}

/** The verdict where nothing it needs was measured: what the page can still say (the quick check and the sound the game will pick). */
export function cannotJudgeWords(why: string, reading?: number): string {
  const pick = reading === undefined ? 'its quick check could not be measured either, so the game would play at full quality, as it does when its check fails' : `the game's quick check at start read ${percent(reading)}, so the game will play at ${TIER_NAME[tierOf(reading)]}`;
  return `This page can't judge the sound on this browser: ${why}. All it can say: ${pick}.`;
}

/**
 * The pause the busiest figures take off (`pauseCost`) and its spread. A busiest tenth of a second is whole stretches
 * of the render between its pauses, each a frame of the battle (768 samples at 44.1 kHz: 6 of them make the window,
 * 104.5 ms), and each stretch's time has the middle pause taken off; so pauses that run long add their excess to it.
 */
const WINDOW = { stretches: 6, ms: (6 * 768) / 44.1 };

/** The `q`th quantile of sorted figures (0.5: the middle; 0.9: nine in ten at or under it). */
const quantile = (sorted: readonly number[], q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]!;

/** The pause's line: what is taken off, the spread of `hops` (each pause timed, ms), and what that spread could move a busiest figure by (points). */
export function hopLine(pauseMs: number, hops: readonly number[]): string {
  const s = [...hops].sort((a, b) => a - b);
  if (!s.length) return `The pause the busiest figures take off: ${pauseMs.toFixed(2)} ms a pause; its spread not measured.`;
  const mid = quantile(s, 0.5);
  const high = quantile(s, 0.9);
  const points = (100 * WINDOW.stretches * (high - mid)) / WINDOW.ms;
  return `The pause the busiest figures take off: ${pauseMs.toFixed(2)} ms a pause; of ${s.length} pauses timed, the middle ${mid.toFixed(2)} ms, 9 in 10 under ${high.toFixed(2)} ms, the longest ${s.at(-1)!.toFixed(2)} ms: pauses that long could move a busiest figure by about ${points.toFixed(1)} points.`;
}

/** A sample rate as a player reads it: "44.1 kHz", "48 kHz". */
const kHz = (hz: number): string => `${+(hz / 1000).toFixed(1)} kHz`;

/** The rates: the device's own, and what the game would open its sound at here (`makeAudioContext`, audio/context.ts), with its sound's name. */
export const outputLine = (device: number, rate: number, tier: Tier): string =>
  `Sound output: the device runs at ${kHz(device)}; the game would open its sound at ${kHz(rate)} (${tier === 'full' ? 'full quality' : 'the lighter sound quality'}).`;

/** A live context's buffer: base and output latency (s), as the browser says them. */
interface Buffer {
  rate: number;
  base?: number;
  output?: number;
}

/**
 * What the page's own silent live contexts said, made as the game makes them (`makeAudioContexts`) and closed before
 * the result: the device's rate, the effects' context (the game's first) and the music's own, whether the second
 * could be had, what this browser offers of a context's own readings, and what each said over the stretch it ran.
 */
export interface Live {
  device: number;
  tier: Tier;
  effects: Buffer;
  /** `running`: made, and it ran; `unmade`: the browser would not make it; `silent`: made, but it would not start; `untried`: made, but the first would not start here, so its start could not be tried. */
  second: 'running' | 'unmade' | 'silent' | 'untried';
  music?: Buffer;
  offered: { playbackStats: boolean; renderCapacity: boolean };
  /** What each said over the stretch both ran (`watchContext`); none where the first never ran. */
  health?: { effects: ContextHealth; music?: ContextHealth };
}

/** The contexts the game would play on here, by the page's live reading (two unless a second was found not to be had). */
export const contextsOf = (live: Pick<Live, 'second'> | null | undefined): Contexts => (live && (live.second === 'unmade' || live.second === 'silent') ? 'one' : 'two');

const msOf = (s: number | undefined) => (s === undefined || !Number.isFinite(s) ? '?' : `${Math.round(s * 1000)}`);
const bufferWords = (b: Buffer) => `${msOf(b.base)} ms and ${msOf(b.output)} ms to the speaker`;

const SECOND: Record<Live['second'], string> = {
  running: 'a second context was had and ran, so the game would play the music and the effects on two threads',
  unmade: 'this browser would not make a second context, so the game would play the music and the effects on one',
  silent: "a second context was made but would not start, so the game would put the music on the effects' context, one thread",
  untried: "this browser would not start a context from this page (the game starts its sound on a click in it), so whether a second would start could not be tried",
};

/** A context's own word over the stretch: its clock against the wall's, and the browser's counts where it gives them. */
function healthWords(h: ContextHealth): string {
  const said = [`fell ${Math.round(h.clock.short * 1000)} ms short`];
  if (h.dropouts) said.push(`ran dry ${h.dropouts.events} times (${Math.round(h.dropouts.seconds * 1000)} ms)`);
  if (h.load) said.push(`its load ${Math.round(h.load.mean * 100)}% on average, ${Math.round(h.load.peak * 100)}% at most`);
  return said.join(', ');
}

/** The live lines: the rates (the first edition's line), then the contexts and what they said. Null: the browser made no context. */
export function liveLines(live: Live | null): string[] {
  if (!live) return ['Live sound: this browser made no audio context, so the game would play no sound here.'];
  const buffers = `the effects' context ${bufferWords(live.effects)}${live.music ? `, the music's ${kHz(live.music.rate)}, ${bufferWords(live.music)}` : ''}`;
  const offers = [live.offered.playbackStats ? 'counts dropouts (playbackStats)' : 'counts no dropouts', live.offered.renderCapacity ? 'gives a load (renderCapacity)' : 'gives no load reading'].join(' and ');
  const lines = [outputLine(live.device, live.effects.rate, live.tier), `Live contexts (silent, opened and closed by the page): ${SECOND[live.second]}; buffers: ${buffers}; this browser ${offers}.`];
  const h = live.health;
  if (h) lines.push(`Over ${h.effects.clock.wall.toFixed(1)} s, against the wall's clock: the effects' context ${healthWords(h.effects)}${h.music ? `; the music's ${healthWords(h.music)}` : ''}.`);
  return lines;
}

/** Everything a run gathered. Each part left out where the run did not get to it. */
export interface Check {
  /** The first edition's three scenes. */
  scenes: Scene[];
  /** The quick check's reading, or why it was not measured. */
  probe?: number | string;
  onTier?: OnTier;
  /** The pause the busiest figures take off and each pause timed (ms), or why not measured. */
  hops?: { pauseMs: number; hops: number[] } | string;
  small?: { figures: SmallFigures; missed: Partial<Record<SmallId, string>> };
  /** Null: the browser made no context. */
  live?: Live | null;
  /** How long the whole run took (s). */
  seconds?: number;
  /** Why the run stopped before its end, where something outside a step's own limit went wrong. */
  stopped?: string;
}

/** The verdict as the page shows it, with its colour's name (`none` where it can't judge). */
export function verdictOf(check: Check): { text: string; verdict: Verdict | 'none' } {
  const reading = typeof check.probe === 'number' ? check.probe : undefined;
  const said = judge(check.onTier, contextsOf(check.live), reading);
  if (said.verdict && said.judged) return { text: verdictWords(said.tier, said.verdict, said.judged), verdict: said.verdict };
  const first = [check.onTier?.music, check.onTier?.effects].find((s): s is Missed => s !== undefined && !timedHere(s));
  return { text: cannotJudgeWords(first ? `neither the music's thread nor the effects' could be measured (${first.missed})` : 'the music and the effects were not timed', reading), verdict: 'none' };
}

/**
 * What a visitor copies and sends back: the verdict first, then the first edition's lines in their own words (the
 * three scenes and the quick check), then the sound as the game will play it here, the pause, the small timings,
 * enough about the machine to know it by, and the live contexts last.
 */
export function resultText(check: Check, about: { version: string; threads?: number; memory?: number; agent: string }): string {
  const { onTier, hops, small } = check;
  return [
    `Behemoth Protocol sound check, ${about.version}`,
    `Verdict: ${verdictOf(check).text}`,
    ...check.scenes.map(timingLine),
    ...(check.probe === undefined ? [] : [typeof check.probe === 'number' ? probeLine(check.probe) : probeMissedLine(check.probe)]),
    ...(onTier ? [onTier.music, onTier.effects, ...(onTier.both ? [onTier.both] : [])].map(timingLine) : []),
    ...(hops === undefined ? [] : [typeof hops === 'string' ? `The pause the busiest figures take off: not measured: ${hops}.` : hopLine(hops.pauseMs, hops.hops)]),
    ...(small ? smallLines(small.figures, about.agent, small.missed) : []),
    ...(check.stopped === undefined ? [] : [`The check stopped early (${check.stopped}): what is above is what it measured before that.`]),
    `Machine: ${about.threads ?? '?'} threads${about.memory ? `, ${about.memory} GB or more of memory` : ''}; ${about.agent}`,
    ...(check.live === undefined ? [] : liveLines(check.live)),
    ...(check.seconds === undefined ? [] : [`The check took ${check.seconds} s.`]),
  ].join('\n');
}
