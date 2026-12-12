// What each sound is (SPEC 19.6, 10.2): the recipes, built on `@html-games/sound`. Every one is made from scratch
// (no recordings), takes its rolls from the `random` it is given (the game's one `dice()`, platform/audio.ts), and
// builds into a `BaseAudioContext`, so the same graph plays live and renders offline (`npm run sounds`). Levels
// here are the recipes' own, measured to sit together; the mix is platform/audio.ts's. *(provisional)*: nobody has
// heard them yet.
//
// A core's hum (SPEC 10.2's words: low, high, in pulses, rising, a whine, a purr, and the rest of `HUMS`) is one or
// two oscillators, shaped by a slow oscillator on the level (`am`: pulses, a purr, a flutter, ticks) or on the pitch
// (`fm`: rising, falling, the whine's waver). A device fired is its core's hum swelling with the dose, then the
// discharge: longer, louder, and brighter the harder it is used.

import type { LiveSource, Random, Voice } from '@html-games/sound';
import type { HumId } from '../../content/looks.ts';

export interface HumRecipe {
  type: OscillatorType;
  f: number;
  /** Its own low-pass, Hz. */
  cutoff: number;
  /** Its level, so the ten sit together. */
  gain: number;
  /** A second oscillator at `ratio` × f, at `level` of the first. */
  second?: { ratio: number; level: number };
  /** The level swung between 1 − depth and 1 at `f` Hz, in the shape of `type`. */
  am?: { type: OscillatorType; f: number; depth: number };
  /** The pitch swung `cents` either way at `f` Hz (a sawtooth rises and drops back: a hum that keeps rising). */
  fm?: { type: OscillatorType; f: number; cents: number };
}

export const HUM_RECIPES: Readonly<Record<HumId, HumRecipe>> = {
  low: { type: 'sine', f: 62, cutoff: 500, gain: 0.45, second: { ratio: 2, level: 0.45 } },
  high: { type: 'sine', f: 740, cutoff: 3000, gain: 0.45, second: { ratio: 2.01, level: 0.15 } },
  pulses: { type: 'sawtooth', f: 120, cutoff: 700, gain: 1, am: { type: 'square', f: 2.5, depth: 0.95 } },
  rising: { type: 'triangle', f: 180, cutoff: 1500, gain: 0.6, fm: { type: 'sawtooth', f: 0.4, cents: 600 } },
  falling: { type: 'triangle', f: 260, cutoff: 1500, gain: 0.6, fm: { type: 'sawtooth', f: 0.4, cents: -600 } },
  whine: { type: 'sine', f: 2100, cutoff: 6000, gain: 0.45, fm: { type: 'sine', f: 5.5, cents: 25 } },
  purr: { type: 'sawtooth', f: 48, cutoff: 300, gain: 1, am: { type: 'sine', f: 24, depth: 0.8 } },
  drone: { type: 'sawtooth', f: 98, cutoff: 900, gain: 0.55, second: { ratio: 1.006, level: 0.9 } },
  flutter: { type: 'sine', f: 330, cutoff: 2000, gain: 0.7, am: { type: 'triangle', f: 11, depth: 0.7 } },
  tick: { type: 'sine', f: 150, cutoff: 900, gain: 0.8, am: { type: 'sawtooth', f: 4, depth: 0.85 } },
};

/** A core's hum, sounding until stopped: a source for a held `Layer`. Rolls nothing (its oscillators start in phase). */
export function humSource(ctx: BaseAudioContext, hum: HumId): LiveSource {
  const r = HUM_RECIPES[hum];
  const oscs: OscillatorNode[] = [];
  const osc = (type: OscillatorType, f: number) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = f;
    oscs.push(o);
    return o;
  };
  const gain = (v: number) => {
    const g = ctx.createGain();
    g.gain.value = v;
    return g;
  };
  const sum = gain(r.gain);
  const tones = [osc(r.type, r.f)];
  tones[0]!.connect(sum);
  if (r.second) {
    tones.push(osc(r.type, r.f * r.second.ratio));
    tones[1]!.connect(gain(r.second.level)).connect(sum);
  }
  if (r.fm) {
    const by = gain(r.fm.cents);
    osc(r.fm.type, r.fm.f).connect(by);
    for (const t of tones) by.connect(t.detune);
  }
  let node: AudioNode = sum;
  if (r.am) {
    const shaken = gain(1 - r.am.depth / 2);
    osc(r.am.type, r.am.f).connect(gain(r.am.depth / 2)).connect(shaken.gain);
    sum.connect(shaken);
    node = shaken;
  }
  for (const o of oscs) o.start();
  return {
    node,
    stop() {
      for (const o of oscs) {
        o.stop();
        o.disconnect();
      }
    },
  };
}

/** A device fired at `dose` (1–3): its core's hum swelling (longer and louder by the dose), then the discharge. */
export function fire(v: Voice, hum: HumId | null, dose: number): void {
  const r = hum ? HUM_RECIPES[hum] : null;
  const swell = [0.3, 0.5, 0.75][dose - 1]!;
  const f = Math.max(90, r?.f ?? 150);
  v.tone({ type: r?.type ?? 'sine', f, f1: f * (1.1 + 0.08 * dose), glide: swell, peak: (0.15 + 0.07 * dose) * (r ? Math.min(1, r.gain * 1.4) : 1), attack: swell, decay: 0.4, filter: { type: 'lowpass', f: (r?.cutoff ?? 1000) * 2 } });
  // The discharge: a buzzing crack, brighter and longer by the dose, and a thump under it.
  v.noise({ color: 'white', type: 'bandpass', f: 1200 + 500 * dose, q: 0.9, peak: 0.5 + 0.35 * dose, attack: 0.003, decay: 0.1 + 0.08 * dose, delay: swell, am: { f: 90, depth: 0.6 } });
  v.tone({ f: 75, f1: 40, glide: 0.25, peak: 0.15 * dose, attack: 0.003, decay: 0.25 + 0.1 * dose, delay: swell, dest: v.driven });
}

/** A bang flaw's report: a crack, a deep boom, and the rock giving it back a moment later. */
export function bang(v: Voice): void {
  v.noise({ color: 'white', type: 'highpass', f: 1500, peak: 0.7, attack: 0.0005, decay: 0.09, dest: v.driven });
  v.noise({ color: 'brown', type: 'lowpass', f: 1200, f1: 180, glide: 0.4, peak: 3, attack: 0.001, decay: 1.6, dest: v.driven });
  v.tone({ f: 60, f1: 28, glide: 0.35, peak: 0.8, attack: 0.002, decay: 0.8, dest: v.driven });
  v.noise({ color: 'brown', type: 'lowpass', f: 500, peak: 1.6, attack: 0.03, decay: 1.4, delay: 0.16 });
}

/** A subject through the chamber's wall: a long rumble, a thump, and pieces of it coming down. */
export function breakout(v: Voice, random: Random): void {
  v.noise({ color: 'brown', type: 'lowpass', f: 400, peak: 3, attack: 0.04, decay: 2.6, rough: 0.7 });
  v.tone({ f: 45, f1: 30, glide: 0.6, peak: 0.7, attack: 0.01, decay: 1.4, dest: v.driven });
  for (const [delay, f] of [[0, 1400], [0.14, 1000], [0.33, 1800], [0.6, 900], [0.95, 1200]] as const) {
    v.noise({ color: 'white', type: 'bandpass', f, q: 1.2, peak: 0.9, attack: 0.002, decay: 0.2, delay: delay + 0.05 * random() });
  }
}

/** A blow landing: a dull thump and the slap of it. */
export function blow(v: Voice): void {
  v.tone({ f: 110, f1: 48, glide: 0.09, peak: 0.9, attack: 0.002, decay: 0.28, dest: v.driven });
  v.noise({ color: 'brown', type: 'lowpass', f: 900, peak: 3, attack: 0.001, decay: 0.12 });
  v.noise({ color: 'white', type: 'bandpass', f: 2500, q: 1, peak: 0.25, attack: 0.0005, decay: 0.03 });
}

/** One click of the console's relays. */
export function relayClick(v: Voice): void {
  v.noise({ color: 'white', type: 'bandpass', f: 3200, q: 2.5, peak: 1.4, attack: 0.0005, decay: 0.018 });
  v.tone({ type: 'square', f: 1100, peak: 0.06, attack: 0.0005, decay: 0.012, filter: { type: 'lowpass', f: 3500 } });
}

/** The gap to the next relay's click, s: mostly a steady chatter, now and then a quick pair. */
export function relayGap(random: Random): number {
  return random() < 0.2 ? 0.03 + 0.03 * random() : 0.12 + 0.3 * random();
}
