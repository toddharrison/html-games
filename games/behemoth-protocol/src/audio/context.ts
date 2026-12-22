/**
 * The audio context the game plays through, made here and handed to Phaser (`audio.context` in
 * main.ts) so its output buffer and its sample rate can be chosen. Phaser's own is made with the browser's
 * default (`interactive`: the smallest buffer the device allows), which leaves a slow machine no room: the
 * music's busiest moments cost about three times its average (`npm run bench:sound`, "busiest 0.1 s"),
 * and on an old Intel Mac they overran it and the sound crackled (Dec 7, 2026). `playback` asks for a
 * larger buffer (Chrome: about 20 ms) that rides out a short peak, at the price of that much more delay
 * before a sound is heard. Safari ignores the hint.
 *
 * On a machine too slow for the music the context is opened at 32 kHz (FEATURES §13 "The slow-machine tier"):
 * everything sounds the same but for what is above 16 kHz, and the sound costs a third less. A short timed render at
 * start (`probe` in probe.ts) decides; `?rate=` overrides it. On any tier the sound is never worked above 48 kHz
 * (`MAX_RATE`): a context made with no rate runs at the output device's own, which may be 96 or 192 kHz.
 *
 * The battle's music is made on a context of its own, beside the effects' (`makeAudioContexts`; FEATURES §13 "The music
 * on a context of its own"), so each is worked on its own thread in Chrome and Edge: a machine whose one sound thread
 * filled at the busiest moments has a dozen more sitting idle. Both are made by the same choice, at the same rate and
 * buffer; `?contexts=one` puts both on one, as before.
 */

import type { ContextHealth } from '@html-games/sound';
import { LIMITS, tierOf, type Tier } from './soundCheck';

export const LATENCIES = ['interactive', 'balanced', 'playback'] as const;
export type Latency = (typeof LATENCIES)[number];

/** The game's choice: `?latency=` can change it to compare (FEATURES §1 "Practice URL parameters"). */
export const DEFAULT_LATENCY: Latency = 'playback';

/** The rate a slow machine plays at (Hz). */
export const LIGHT_RATE = 32000;

/** The most the sound is ever worked at (Hz): a device set higher (96, 192 kHz) is asked for this instead. */
export const MAX_RATE = 48000;

/** `?rate=`: the full sound (the device's own rate, at most `MAX_RATE`), or 32 kHz; anything else (the default) lets the probe decide. */
export const RATES = ['device', '32000'] as const;
export type RateAsk = (typeof RATES)[number] | 'auto';

/**
 * The sound the context is made for and why: asked for in the URL, or by the probe's reading (an estimate of the
 * last stand's busiest tenth of a second, as a share of one core; none if the probe failed).
 */
export type TierChoice = { tier: Tier } & ({ by: 'asked' } | { by: 'probe'; reading?: number });

/**
 * The sound to make the context for. Asked for, the probe isn't run. Otherwise the lighter sound where the probe
 * reads `LIMITS.tier` or more, and full below it, or where it fails.
 */
export async function chooseTier(ask: RateAsk, probe: () => Promise<number>): Promise<TierChoice> {
  if (ask === 'device') return { by: 'asked', tier: 'full' };
  if (ask === '32000') return { by: 'asked', tier: 'light' };
  const reading = await probe().catch(() => undefined);
  if (reading === undefined) return { by: 'probe', tier: 'full' };
  return { by: 'probe', reading, tier: tierOf(reading) };
}

/**
 * The rate to ask for, for a sound on a device running at `device` Hz; none: make the context at the device's own.
 * Full: none, or `MAX_RATE` on a device above it. Lighter: 32 kHz, or none on a device already at or under it (a
 * headset in its call mode, 16 or 24 kHz): it never asks above the device's own rate.
 */
export function rateFor(tier: Tier, device: number): number | undefined {
  if (tier === 'light') return device > LIGHT_RATE ? LIGHT_RATE : undefined;
  return device > MAX_RATE ? MAX_RATE : undefined;
}

/** How a context was made: the choice, the device's own rate, and the rate asked for first (none: none asked). */
interface Made {
  choice: TierChoice;
  device: number;
  asked?: number;
}

/** Each context made here, and how: for `lightTier`, its debug line, and the performance report. */
const chosen = new WeakMap<BaseAudioContext, Made>();

/**
 * A context asking for `latency`, made for the chosen sound, or undefined where none can be made (Phaser then
 * falls back to none). The device's own rate is learnt from a context made with no rate (as the game made it before
 * the cap): kept where no other rate is to be asked, else closed once one at the asked rate is made. A browser that
 * refuses the lighter sound's rate gets the full sound's; one that refuses that keeps the first, silently. Callable
 * again for another context: each call learns the device's rate afresh.
 */
export function makeAudioContext(latency: Latency, choice: TierChoice, Context: typeof AudioContext | undefined = globalThis.AudioContext): AudioContext | undefined {
  if (typeof Context === 'undefined') return undefined;
  let ctx: AudioContext;
  try {
    ctx = new Context({ latencyHint: latency });
  } catch {
    return undefined;
  }
  const device = ctx.sampleRate;
  const asked = rateFor(choice.tier, device);
  for (const rate of new Set([asked, rateFor('full', device)])) {
    if (rate === undefined) continue;
    try {
      const other = new Context({ latencyHint: latency, sampleRate: rate });
      void ctx.close();
      ctx = other;
      break;
    } catch {
      // Refused: the next rate, or the device's own.
    }
  }
  chosen.set(ctx, { choice, device, ...(asked === undefined ? {} : { asked }) });
  return ctx;
}

/**
 * Whether the context was made for the slow-machine tier: the probe read the machine as slow, or `?rate=32000`
 * asked for it (so the tier can be heard on any machine). True even where the browser refused the rate or the
 * device runs at or under it: the machine is as slow. Never from the cap's 48 kHz. What else the tier lightens reads
 * this (the bake: `BAKE_LIGHT`).
 */
export function lightTier(ctx: BaseAudioContext): boolean {
  return chosen.get(ctx)?.choice.tier === 'light';
}

/** What the context was made for and what it is: for the performance report (`?perf`, src/perf/report.ts `soundLines`). Null for a context not made here. */
export interface SoundFacts {
  choice: TierChoice;
  /** `LIMITS.tier`, the probe's limit. */
  limit: number;
  device: number;
  asked?: number;
  rate: number;
  /** Seconds, as the context says. */
  base?: number;
  output?: number;
  /** The music's own context beside this one, its rate and buffer; or why the music is made on this one. None for a context made alone (the sound check's). */
  music?: { rate: number; asked?: number; base?: number; output?: number } | { shared: SharedWhy };
}

export function soundFacts(ctx: AudioContext): SoundFacts | null {
  const made = chosen.get(ctx);
  if (!made) return null;
  const m = music.get(ctx);
  const own = m && 'place' in m ? m.place.ctx : null;
  const asked = own ? chosen.get(own)?.asked : undefined;
  return {
    ...made,
    limit: LIMITS.tier,
    rate: ctx.sampleRate,
    base: ctx.baseLatency,
    output: ctx.outputLatency,
    ...(own ? { music: { rate: own.sampleRate, ...(asked === undefined ? {} : { asked }), base: own.baseLatency, output: own.outputLatency } } : m && 'shared' in m ? { music: { shared: m.shared } } : {}),
  };
}

/** `?contexts=`: the music on a context of its own, apart from the effects (`two`, the default), or both on one, as before Dec 21 (`one`). */
export type ContextCount = 'two' | 'one';

/** Why the music is made on the effects' context: asked for (`?contexts=one`), no second context to be had (`unmade`), or the second would not start with the first (`silent`). */
export type SharedWhy = 'asked' | 'unmade' | 'silent';

/** Where the music is made when it has a context of its own: the context, and the gain on it that stands for Phaser's mute and volume (audio/mute.ts `followMute`). */
export interface MusicPlace {
  ctx: AudioContext;
  out: GainNode;
}

/** Each effects' context made by `makeAudioContexts`, with the music's beside it, or why there is none. */
const music = new WeakMap<BaseAudioContext, { place: MusicPlace } | { shared: SharedWhy }>();

/**
 * The game's contexts: the effects' (Phaser's), and, unless `count` is `one`, the music's own beside it, each made by
 * `makeAudioContext` from the same latency and choice, so at the same rate and buffer unless a browser refuses one its
 * rate (the debug line says so). A browser that won't make the second: the music is made on the effects', silently.
 * Undefined where not even the first can be made.
 */
export function makeAudioContexts(latency: Latency, choice: TierChoice, count: ContextCount, Context: typeof AudioContext | undefined = globalThis.AudioContext): { effects: AudioContext; music: MusicPlace | null } | undefined {
  const effects = makeAudioContext(latency, choice, Context);
  if (!effects) return undefined;
  const own = count === 'two' ? makeAudioContext(latency, choice, Context) : undefined;
  const place = own ? { ctx: own, out: own.createGain() } : null;
  place?.out.connect(place.ctx.destination);
  music.set(effects, place ? { place } : { shared: count === 'one' ? 'asked' : 'unmade' });
  return { effects, music: place };
}

/** Where the music beside `effects` is made: its own context, or null for on `effects` itself (as before; and for a context not made here). */
export function musicPlace(effects: BaseAudioContext): MusicPlace | null {
  const m = music.get(effects);
  return m && 'place' in m ? m.place : null;
}

/** The music's own context would not start with the effects' (`follow`'s `onStuck`): it is closed, and the music is made on the effects' from now. */
export function shareMusic(effects: BaseAudioContext): void {
  const place = musicPlace(effects);
  if (!place) return;
  music.set(effects, { shared: 'silent' });
  void place.ctx.close();
}

/** Least, most, first, and last of a reading sampled over a stretch (the music's clock against the effects'). */
export interface Spread {
  first: number;
  last: number;
  min: number;
  max: number;
}

export function spread(s: Spread | undefined, x: number): Spread {
  return s ? { first: s.first, last: x, min: Math.min(s.min, x), max: Math.max(s.max, x) } : { first: x, last: x, min: x, max: x };
}

/** What each context has said of its own work over a battle (`watchContext`), and the music's clock against the effects'. */
export interface SoundHealth {
  effects: ContextHealth;
  /** Null where the music is made on the effects' context. */
  music: ContextHealth | null;
  /** How much later a sound started now on the music's context is heard than one started now on the effects' (s), sampled over the battle (`clockGap`). */
  gap?: Spread;
}

/** `REFUSED` if the browser didn't give the rate asked for, `CAPPED` if the device runs above `MAX_RATE` and the sound is at it. */
function rateFlags(ctx: BaseAudioContext, made: Made): string {
  const refused = made.asked && ctx.sampleRate !== made.asked ? ' REFUSED' : '';
  const capped = made.device > MAX_RATE && ctx.sampleRate === MAX_RATE ? ' CAPPED' : '';
  return `${refused}${capped}`;
}

/**
 * Why the context has its rate, for the debug overlay: `ASKED` or `PROBE` and its reading, then the sound (`FULL`,
 * `LIGHT`); `PROBE FAILED` (full); then its `rateFlags`.
 */
function rateWhy(ctx: BaseAudioContext, made: Made | undefined): string {
  if (!made) return '';
  const { choice } = made;
  const tier = choice.tier === 'light' ? 'LIGHT' : 'FULL';
  const why = choice.by === 'asked' ? `ASKED ${tier}` : choice.reading === undefined ? 'PROBE FAILED' : `PROBE ${(choice.reading * 100).toFixed(1)}% ${tier}`;
  return ` ${why}${rateFlags(ctx, made)}`;
}

const ms = (s: number | undefined) => (s === undefined || !Number.isFinite(s) ? '-' : Math.round(s * 1000));

/** A context's buffer as the browser gave it (ms from a sound's start to the speaker) and its rate. */
const buffer = (ctx: AudioContext) => `BASE ${ms(ctx.baseLatency)}MS OUT ${ms(ctx.outputLatency)}MS ${ctx.sampleRate}HZ`;

/** For the debug overlay: what the context asked for and what the browser gave, and why its rate. */
export function latencyLine(ctx: AudioContext, asked: Latency): string {
  return `AUDIO ${asked.toUpperCase()} ${buffer(ctx)}${rateWhy(ctx, chosen.get(ctx))}`;
}

const SHARED: Record<SharedWhy, string> = { asked: 'ASKED', unmade: 'NO SECOND CONTEXT', silent: 'SECOND WOULD NOT START' };

/** A context's own word on its work: the browser's dropouts where it counts them, else how far its clock fell short; its load where it gives one (mean/peak). */
function healthPart(h: ContextHealth): string {
  const said = h.dropouts ? `DROPS ${h.dropouts.events} ${ms(h.dropouts.seconds)}MS` : `CLOCK SHORT ${ms(h.clock.short)}MS`;
  return h.load ? `${said} LOAD ${Math.round(h.load.mean * 100)}/${Math.round(h.load.peak * 100)}%` : said;
}

/**
 * The debug overlay's AUDIO lines. Two contexts: the effects' (`FX`: the latency asked for, its buffer and rate, why
 * its rate), the music's own (its buffer and rate, its own `REFUSED` or `CAPPED`, and `GAP`: how much later a sound
 * started now on it is heard than one on the effects', ms), then what each says of its own work over the battle. One:
 * the line as before, why the music shares it (`SHARED: ASKED`, `NO SECOND CONTEXT`, `SECOND WOULD NOT START`), and
 * what it says of its work. A context not made here: its line alone.
 */
export function audioLines(effects: AudioContext, asked: Latency, health?: SoundHealth): string[] {
  const m = music.get(effects);
  if (!m) return [latencyLine(effects, asked)];
  if ('shared' in m) return [latencyLine(effects, asked), `AUDIO MUSIC SHARED: ${SHARED[m.shared]}`, ...(health ? [`AUDIO ${healthPart(health.effects)}`] : [])];
  const own = m.place.ctx;
  const made = chosen.get(own);
  const g = health?.gap && +(health.gap.last * 1000).toFixed(1);
  const gap = g === undefined ? '' : ` GAP ${g > 0 ? '+' : ''}${g.toFixed(1)}MS`;
  return [
    `AUDIO FX ${asked.toUpperCase()} ${buffer(effects)}${rateWhy(effects, chosen.get(effects))}`,
    `AUDIO MUSIC OWN ${buffer(own)}${made ? rateFlags(own, made) : ''}${gap}`,
    ...(health ? [`AUDIO FX ${healthPart(health.effects)}${health.music ? ` MUSIC ${healthPart(health.music)}` : ''}`] : []),
  ];
}
