import { noiseBuffer, seeded } from '@html-games/sound';
import { BAND } from './music/orchestra';
import { random } from './random';

// The sound check's small timings (soundcheck.html; FEATURES §1 "Sound check"): a few tiny offline renders, each
// one kind of work the music does, timed on a visitor's machine and set against this Mac's, so a result shows which
// kind of work is out of line where a machine's busiest moments cost it far more than its average would say. The
// table, the arithmetic, and the words are pure (first); the renders that time them need a browser (last).

/** The timings, in the order they run and are said. */
export const SMALL = ['oscillators', 'detune', 'filters', 'ramps', 'convolver', 'silence', 'floor'] as const;
export type SmallId = (typeof SMALL)[number];

/** Each timing's figure: ms, the best of `TRIES` in each of `ROUNDS`. One not measured is left out. */
export type SmallFigures = Partial<Record<SmallId, number>>;

/** How each is said in the result. The first is the plain one: this machine's overall speed is read from it. */
export const SMALL_WORDS: Record<SmallId, string> = {
  oscillators: 'oscillators',
  detune: 'their pitch moving',
  filters: 'filters',
  ramps: 'their cutoffs moving',
  convolver: "the hall's convolver",
  silence: 'a tail into silence',
  floor: 'the same over a floor 120 dB down',
};

/**
 * This Mac's figures (ms), the reference every visitor's are set against. Measured on the M5 Pro (18 threads) on
 * 2026-12-22, in headless Chromium 155 on the dev server: five loads of `soundcheck.html?run` one after another, the
 * timings in their place at the end of the run (`behemoth-perf/sound/snd3/reference.mjs`), the middle of the five for
 * each. Nothing else of ours running; the load average 2.6 to 3.9, the run itself and Spotlight's indexer on one core
 * of eighteen each. The five agreed within 4%.
 */
export const REFERENCE: { date: string; machine: string; figures: Record<SmallId, number> } = {
  date: 'Dec 22',
  machine: 'the M5 Pro',
  figures: { oscillators: 14.5, detune: 44.7, filters: 17.3, ramps: 80.6, convolver: 30.3, silence: 40.2, floor: 40.1 },
};

/**
 * Whether a user agent is Chrome's engine, which the reference was measured in: Chrome, and the browsers built on it
 * that say so in theirs (Edge, Opera, Brave, Samsung Internet). Chrome on an iPhone or iPad is Safari's engine and
 * says `CriOS`, so it is not.
 */
const onChrome = (agent: string): boolean => /\bChrom(e|ium)\//.test(agent);

/** A timing is out of line where it is this many times further from this Mac's than the plain one is. Provisional: no machine has been measured yet. */
export const OUT_OF_LINE = 1.5;

/** Each measured figure over this Mac's: 2 is twice as long. */
export function ratios(figures: SmallFigures): SmallFigures {
  const out: SmallFigures = {};
  for (const id of SMALL) {
    const f = figures[id];
    if (f !== undefined) out[id] = f / REFERENCE.figures[id];
  }
  return out;
}

/** The timings whose ratio is `OUT_OF_LINE` times the plain one's or more, each with how many times it is. None without the plain one. */
export function outOfLine(r: SmallFigures): { id: SmallId; times: number }[] {
  const overall = r.oscillators;
  if (overall === undefined) return [];
  return SMALL.filter((id) => id !== 'oscillators' && r[id] !== undefined && r[id]! / overall >= OUT_OF_LINE).map((id) => ({ id, times: r[id]! / overall }));
}

const ms = (x: number) => (x >= 10 ? x.toFixed(1) : x.toFixed(2));
const times = (x: number) => `×${x.toFixed(1)}`;

/**
 * The result's two lines: each timing's figure and its ratio to this Mac's; then this machine's overall speed (the
 * plain one's ratio) and which timings are out of line with it. `agent`: the browser's user agent; on one not Chrome's
 * engine the first line says this Mac's figures were timed in Chrome. `missed`: why a timing has no figure.
 */
export function smallLines(figures: SmallFigures, agent: string, missed: Partial<Record<SmallId, string>> = {}): string[] {
  const r = ratios(figures);
  const parts = SMALL.map((id) => {
    const f = figures[id];
    if (f === undefined) return `${SMALL_WORDS[id]} not measured (${missed[id] ?? 'not run'})`;
    return `${SMALL_WORDS[id]} ${ms(f)}${r[id] === undefined ? '' : ` ${times(r[id]!)}`}`;
  });
  const first = `Small timings (ms, the best of ${TRIES * ROUNDS} in ${ROUNDS} rounds; then × ${REFERENCE.machine}'s of ${REFERENCE.date}${onChrome(agent) ? '' : ', timed in Chrome'}): ${parts.join('; ')}.`;
  if (r.oscillators === undefined) return [first, 'Against this machine\'s overall speed: not known, as the plain timing (the oscillators) was not measured.'];
  const odd = outOfLine(r);
  const said = odd.length
    ? `out of line, ${odd.map((o) => `${SMALL_WORDS[o.id]} (${o.times.toFixed(1)} times what that speed would say)`).join(', ')}`
    : `none out of line (each within ${OUT_OF_LINE} times of it)`;
  return [first, `Against this machine's overall speed (${times(r.oscillators)} ${REFERENCE.machine}'s time, by the oscillators): ${said}.`];
}

// ---- The renders (browser only) ----

/** Each render's rate, whatever the device's: so they read against this Mac's. */
const RATE = 44100;
/** Each is rendered this many times and the quickest kept: a slow first try (cold code) or a busy moment doesn't count. */
export const TRIES = 3;
/**
 * The whole set is run this many times over and each timing's quickest kept: in a browser that times nothing before
 * them (one that can't pause a render) the first round comes cold, and on this Mac the oscillators read a fifth slow
 * in it, which would set every other ratio against a wrong overall speed.
 */
export const ROUNDS = 2;
const SECONDS = 2;
/** How many oscillators, filters, and tails each render has. */
const MANY = 64;

/** A seeded noise source, as long as the render, started at once. */
function noise(ctx: OfflineAudioContext): AudioBufferSourceNode {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx, 'white', { seconds: SECONDS, random });
  src.start(0);
  return src;
}

/** `MANY` sawtooths at fixed pitches, summed; with `moving`, one vibrato (5.5 Hz, 12 cents) into every one's detune, so each works its pitch out every sample. */
function oscillators(ctx: OfflineAudioContext, moving: boolean): void {
  const sum = ctx.createGain();
  sum.gain.value = 1 / MANY;
  sum.connect(ctx.destination);
  const depth = ctx.createGain();
  depth.gain.value = 12;
  if (moving) {
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 5.5;
    lfo.connect(depth);
    lfo.start(0);
  }
  for (let i = 0; i < MANY; i++) {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = 55 * 2 ** (i / 12);
    if (moving) depth.connect(o.detune);
    o.connect(sum);
    o.start(0);
  }
}

/** One noise through `MANY` low-pass filters side by side; with `moving`, each cutoff sweeping two octaves up over the whole render, so its coefficients are worked out every sample. */
function filters(ctx: OfflineAudioContext, moving: boolean): void {
  const src = noise(ctx);
  const sum = ctx.createGain();
  sum.gain.value = 1 / MANY;
  sum.connect(ctx.destination);
  for (let i = 0; i < MANY; i++) {
    const f = ctx.createBiquadFilter();
    const at = 200 * 2 ** (i / 16);
    f.frequency.value = at;
    f.Q.value = 2;
    if (moving) {
      f.frequency.setValueAtTime(at, 0);
      f.frequency.exponentialRampToValueAtTime(at * 4, SECONDS);
    }
    src.connect(f).connect(sum);
  }
}

/** One noise through one convolver with the music's hall (`BAND.hall`, its impulse made before the render, seeded). */
function convolver(ctx: OfflineAudioContext): void {
  const c = ctx.createConvolver();
  c.buffer = BAND.hall!.impulse(ctx);
  noise(ctx).connect(c).connect(ctx.destination);
}

/** The smallest normal number a float holds: below it, numbers are denormal, which some processors are slow with. */
const SMALLEST_NORMAL = 1.18e-38;

/**
 * `MANY` feedback loops (a sum into a low-pass filter into a 10 ms delay, 0.9 of it back: about 90 dB a second), each
 * struck once at the start 40 dB above the smallest normal number and left to ring away: so the render spends most of
 * its length (from about 0.45 s) where a long tail's last stretch is, the loops' numbers decaying through the denormal
 * range (140 dB more) into silence. With `floor`,
 * the same with noise 120 dB down fed in all through, which holds every number well clear of that range.
 */
function tails(ctx: OfflineAudioContext, floor: boolean): void {
  const out = ctx.createGain();
  out.connect(ctx.destination);
  const strike = ctx.createBuffer(1, SECONDS * RATE, RATE);
  const d = strike.getChannelData(0);
  for (let i = 0; i < 128; i++) d[i] = (random() * 2 - 1) * SMALLEST_NORMAL * 100;
  if (floor) for (let i = 128; i < d.length; i++) d[i] = (random() * 2 - 1) * 1e-6;
  for (let i = 0; i < MANY; i++) {
    const src = ctx.createBufferSource();
    src.buffer = strike;
    const sum = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.frequency.value = 2000 + 50 * i;
    const delay = ctx.createDelay(0.1);
    delay.delayTime.value = 0.01;
    const back = ctx.createGain();
    back.gain.value = 0.9;
    src.connect(sum).connect(lp).connect(delay).connect(back).connect(sum);
    lp.connect(out);
    src.start(0);
  }
}

const STAGES: Record<SmallId, (ctx: OfflineAudioContext) => void> = {
  oscillators: (ctx) => oscillators(ctx, false),
  detune: (ctx) => oscillators(ctx, true),
  filters: (ctx) => filters(ctx, false),
  ramps: (ctx) => filters(ctx, true),
  convolver,
  silence: (ctx) => tails(ctx, false),
  floor: (ctx) => tails(ctx, true),
};

/** One small timing: its render made (seeded) and timed `TRIES` times, the quickest (ms). Nothing in it pauses the render. Browser only. */
export async function smallTiming(id: SmallId): Promise<number> {
  let best = Infinity;
  for (let k = 0; k < TRIES; k++) {
    const ctx = new OfflineAudioContext(2, SECONDS * RATE, RATE);
    random.during(seeded(1), () => STAGES[id](ctx));
    const began = performance.now();
    await ctx.startRendering();
    best = Math.min(best, performance.now() - began);
  }
  return best;
}
