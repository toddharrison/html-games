// One-off sounds placed in the valley (docs/spec/12-sound.md): animals' calls, birdsong, crickets,
// thunder, branches. Each plays a recording if one has been approved (platform/samples.ts), or else a
// synthesized stand-in. `o.gain` is how loud it arrives; `o.pan`, `o.dull`, and `o.verb` place it.

import { blip, bubble, burst, dest, filter, pick, rand, type Kit, type Placed } from './synth.ts';
import type { Samples } from './samples.ts';

export type Call = Placed & { gain: number };

/** Play a recording of `key` if there is one: true if it did. */
function recorded(kit: Kit, samples: Samples, key: string, o: Call): boolean {
  const buf = samples.get(key);
  if (!buf) return false;
  const ctx = kit.ctx;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = rand(0.95, 1.05);
  const g = ctx.createGain();
  g.gain.value = o.gain;
  let node: AudioNode = src.connect(g);
  if (o.dull) node = node.connect(filter(ctx, 'lowpass', o.dull));
  node.connect(dest(kit, o.pan ?? 0, o.verb ?? 0));
  src.start(Math.max(ctx.currentTime, o.at ?? 0));
  return true;
}

/** Whether there's a recording of `key` (so the caller can pace real calls differently). */
export const has = (samples: Samples, key: string): boolean => !!samples.get(key);

const t0 = (kit: Kit, o: Call) => Math.max(kit.ctx.currentTime, o.at ?? kit.ctx.currentTime);

/** A jay scolding: harsh, nasal, two to five times. */
export function jay(kit: Kit, samples: Samples, o: Call): void {
  if (recorded(kit, samples, 'jay', o)) return;
  const t = t0(kit, o);
  const n = 2 + Math.floor(rand(0, 4));
  const f = rand(1150, 1400);
  for (let k = 0; k < n; k++) {
    const at = t + k * rand(0.26, 0.34);
    blip(kit, { ...o, at, freq: f * 1.15, to: f * 0.92, gain: o.gain * 0.5, dur: 0.2, type: 'sawtooth', attack: 0.015, dull: Math.min(o.dull ?? 6000, 4500) });
    burst(kit, { ...o, at, type: 'bandpass', freq: f * 2, q: 3, gain: o.gain * 0.4, dur: 0.18, attack: 0.01 });
  }
}

/** A marmot's alarm: one to three sharp, high whistles. */
export function whistle(kit: Kit, samples: Samples, o: Call): void {
  if (recorded(kit, samples, 'whistle', o)) return;
  const t = t0(kit, o);
  const n = 1 + Math.floor(rand(0, 3));
  for (let k = 0; k < n; k++) blip(kit, { ...o, at: t + k * rand(0.5, 0.9), freq: rand(2700, 2900), to: rand(2300, 2450), gain: o.gain * 0.6, dur: 0.32, attack: 0.008, vibrato: 25 });
}

/** Something big in the brush: branches cracking, and now and then a low huff. */
export function bear(kit: Kit, samples: Samples, o: Call): void {
  if (recorded(kit, samples, 'bear', o)) {
    // Now and then the bear itself: a huff, a pop of the jaw.
    if (Math.random() < 0.3) recorded(kit, samples, 'growl', { ...o, at: t0(kit, o) + rand(1, 3), gain: o.gain * 0.8 });
    return;
  }
  const t = t0(kit, o);
  const cracks = 1 + Math.floor(rand(0, 3));
  for (let k = 0; k < cracks; k++) {
    const at = t + k * rand(0.08, 0.5);
    burst(kit, { ...o, at, type: 'bandpass', freq: rand(1400, 3200), q: 1.2, gain: o.gain * 0.9, dur: rand(0.02, 0.05) });
    burst(kit, { ...o, at, buf: kit.brown, type: 'lowpass', freq: 380, gain: o.gain * 0.6, dur: 0.08 });
    // The rustle of leaves after it.
    burst(kit, { ...o, at: at + 0.03, buf: kit.pink, type: 'highpass', freq: 1800, gain: o.gain * 0.25, dur: rand(0.2, 0.5), attack: 0.05 });
  }
  if (Math.random() < 0.3) burst(kit, { ...o, at: t + rand(0.6, 1.4), buf: kit.brown, type: 'lowpass', freq: 260, q: 2, gain: o.gain * 0.9, dur: 0.35, attack: 0.04 });
}

/** A bull elk's bugle: a low grunt rising into a long high whistle that slides down, then grunts. */
export function bugle(kit: Kit, samples: Samples, o: Call): void {
  if (recorded(kit, samples, 'bugle', o)) return;
  const ctx = kit.ctx;
  const t = t0(kit, o);
  const out = dest(kit, o.pan ?? 0, o.verb ?? 0.5);
  const lp = filter(ctx, 'lowpass', o.dull ?? 5000);
  lp.connect(out);
  const tone = (type: OscillatorType, mul: number, g: number) => {
    const osc = ctx.createOscillator();
    osc.type = type;
    const base = rand(0.92, 1.08);
    osc.frequency.setValueAtTime(240 * base * mul, t);
    osc.frequency.exponentialRampToValueAtTime(700 * base * mul, t + 0.5);
    osc.frequency.exponentialRampToValueAtTime(1500 * base * mul, t + 1.1);
    osc.frequency.linearRampToValueAtTime(1420 * base * mul, t + 2.2);
    osc.frequency.exponentialRampToValueAtTime(800 * base * mul, t + 2.9);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(o.gain * g * 0.4, t + 0.4);
    gain.gain.linearRampToValueAtTime(o.gain * g, t + 1.1);
    gain.gain.linearRampToValueAtTime(o.gain * g * 0.8, t + 2.3);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 3);
    osc.connect(gain).connect(lp);
    osc.start(t);
    osc.stop(t + 3.1);
  };
  tone('sine', 1, 0.5);
  tone('triangle', 2, 0.12);
  tone('sawtooth', 1, 0.05);
  // Breath through it.
  burst(kit, { ...o, at: t + 1, type: 'bandpass', freq: 1500, q: 2, gain: o.gain * 0.12, dur: 1.4, attack: 0.3 });
  for (let k = 0; k < 3 + Math.floor(rand(0, 3)); k++) blip(kit, { ...o, at: t + 3.1 + k * rand(0.25, 0.35), freq: rand(160, 200), to: 120, gain: o.gain * 0.35, dur: 0.18, type: 'sawtooth', dull: 900 });
}

/** Gnawing on wood: quick small scrapes in a run. */
export function gnaw(kit: Kit, samples: Samples, o: Call): void {
  if (recorded(kit, samples, 'gnaw', o)) return;
  const t = t0(kit, o);
  const n = 6 + Math.floor(rand(0, 10));
  for (let k = 0; k < n; k++) burst(kit, { ...o, at: t + k * rand(0.07, 0.1), type: 'bandpass', freq: rand(2200, 3400), q: 3, gain: o.gain * rand(0.5, 1), dur: 0.03 });
}

/** Something small scurrying through dry stuff. */
export function scurry(kit: Kit, samples: Samples, o: Call): void {
  if (recorded(kit, samples, 'scurry', o)) return;
  const t = t0(kit, o);
  const n = 3 + Math.floor(rand(0, 5));
  for (let k = 0; k < n; k++) burst(kit, { ...o, at: t + k * rand(0.04, 0.12), buf: kit.pink, type: 'highpass', freq: rand(2500, 4500), gain: o.gain * rand(0.4, 1), dur: rand(0.02, 0.06) });
}

/** Stones knocked loose, clattering down: quicker and smaller as they go. */
export function rockfall(kit: Kit, samples: Samples, o: Call): void {
  if (recorded(kit, samples, 'rockfall', o)) return;
  let at = t0(kit, o);
  let gap = rand(0.18, 0.3);
  const n = 4 + Math.floor(rand(0, 7));
  for (let k = 0; k < n; k++) {
    const g = o.gain * (1 - k / (n + 2)) * rand(0.6, 1);
    burst(kit, { ...o, at, type: 'bandpass', freq: rand(1200, 3600), q: 5, gain: g, dur: rand(0.02, 0.05) });
    if (Math.random() < 0.4) burst(kit, { ...o, at: at + 0.01, type: 'bandpass', freq: rand(600, 900), q: 4, gain: g * 0.5, dur: 0.04 });
    at += gap * rand(0.7, 1.2);
    gap *= 0.82;
  }
}

/** A fish rising: a plop and a few bubbles. */
export function rise(kit: Kit, samples: Samples, o: Call): void {
  if (recorded(kit, samples, 'rise', o)) return;
  const t = t0(kit, o);
  bubble(kit, { ...o, at: t, freq: rand(380, 650), gain: o.gain * 0.9 });
  burst(kit, { ...o, at: t, type: 'lowpass', freq: 2200, gain: o.gain * 0.4, dur: 0.06 });
  for (let k = 0; k < 2; k++) bubble(kit, { ...o, at: t + 0.05 + k * rand(0.03, 0.08), freq: rand(900, 1600), gain: o.gain * 0.3 });
}

/** A big fish thrashing up through the shallows. */
export function splash(kit: Kit, samples: Samples, o: Call): void {
  if (recorded(kit, samples, 'splash', o)) return;
  const t = t0(kit, o);
  burst(kit, { ...o, at: t, type: 'bandpass', freq: rand(1200, 2400), q: 0.6, gain: o.gain, dur: rand(0.12, 0.25), attack: 0.005 });
  burst(kit, { ...o, at: t + 0.05, type: 'highpass', freq: 3000, gain: o.gain * 0.4, dur: 0.2 });
  for (let k = 0; k < 4; k++) bubble(kit, { ...o, at: t + rand(0, 0.3), freq: rand(500, 1500), gain: o.gain * 0.4 });
}

/**
 * Small birds' songs: several kinds of phrase, so the forest sounds like several kinds of bird without
 * any one standing for a real species. `kind` keeps a bird singing its own phrase.
 */
export function bird(kit: Kit, samples: Samples, o: Call & { kind: number }): void {
  if (recorded(kit, samples, 'bird', o)) return;
  const t = t0(kit, o);
  const g = o.gain;
  switch (o.kind % 6) {
    case 0: {
      // Two clear notes, the second lower.
      const f = rand(3000, 3500);
      blip(kit, { ...o, at: t, freq: f, to: f * 0.98, gain: g, dur: 0.35, attack: 0.03 });
      blip(kit, { ...o, at: t + 0.42, freq: f * 0.84, to: f * 0.82, gain: g * 0.9, dur: 0.4, attack: 0.03 });
      break;
    }
    case 1: {
      // A fast trill, falling.
      const n = 8 + Math.floor(rand(0, 8));
      const f = rand(4500, 5500);
      for (let k = 0; k < n; k++) blip(kit, { ...o, at: t + k * 0.055, freq: f * (1 - k * 0.025), to: f * (1 - k * 0.025) * 0.85, gain: g * 0.6, dur: 0.04, attack: 0.004 });
      break;
    }
    case 2: {
      // A warble: wandering up and down.
      const ctx = kit.ctx;
      const osc = ctx.createOscillator();
      const f = rand(2600, 3400);
      osc.frequency.setValueAtTime(f, t);
      for (let k = 1; k <= 8; k++) osc.frequency.linearRampToValueAtTime(f * rand(0.8, 1.3), t + k * 0.09);
      const gg = ctx.createGain();
      gg.gain.setValueAtTime(0, t);
      gg.gain.linearRampToValueAtTime(g * 0.6, t + 0.05);
      gg.gain.linearRampToValueAtTime(g * 0.4, t + 0.6);
      gg.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
      osc.connect(gg).connect(dest(kit, o.pan ?? 0, o.verb ?? 0));
      osc.start(t);
      osc.stop(t + 0.85);
      break;
    }
    case 3: {
      // Chips: two to four quick downward ticks.
      const n = 2 + Math.floor(rand(0, 3));
      for (let k = 0; k < n; k++) blip(kit, { ...o, at: t + k * rand(0.12, 0.2), freq: rand(5500, 6500), to: 4000, gain: g * 0.5, dur: 0.03, attack: 0.002 });
      break;
    }
    case 4: {
      // A flute-like phrase in three notes, with a ring (dawn and dusk).
      const f = rand(1800, 2400);
      const steps = [1, 1.26, pick([1.5, 1.12])];
      steps.forEach((m, k) => {
        blip(kit, { ...o, at: t + k * 0.22, freq: f * m, gain: g * 0.6, dur: 0.3, attack: 0.02, verb: (o.verb ?? 0) + 0.3 });
        blip(kit, { ...o, at: t + k * 0.22, freq: f * m * 2.01, gain: g * 0.12, dur: 0.2, attack: 0.02 });
      });
      break;
    }
    default: {
      // A buzzy rising note.
      blip(kit, { ...o, at: t, freq: rand(3500, 4200), to: rand(6000, 7000), gain: g * 0.35, dur: 0.4, type: 'sawtooth', dull: 7000, vibrato: 400 });
      break;
    }
  }
}

/** A cricket's chirp: three quick pulses of one high note. */
export function cricket(kit: Kit, samples: Samples, o: Call & { freq: number }): void {
  if (recorded(kit, samples, 'cricket', o)) return;
  const t = t0(kit, o);
  for (let k = 0; k < 3; k++) blip(kit, { ...o, at: t + k * 0.045, freq: o.freq, gain: o.gain, dur: 0.022, attack: 0.003 });
}

/** Thunder: a crack if it's close, and a long rumble that rolls round the valley. */
export function thunder(kit: Kit, samples: Samples, o: Call & { near: boolean }): void {
  // Recorded: a close clap with its own long roll, loud and into the valley's echo; far off, darker.
  if (o.near ? recorded(kit, samples, 'thunder', { ...o, gain: o.gain * 2.6, verb: 0.5 }) : recorded(kit, samples, 'rumble', { ...o, gain: o.gain * 1.3, verb: 0.6, dull: 900 })) return;
  const t = t0(kit, o);
  if (o.near) {
    burst(kit, { ...o, at: t, type: 'highpass', freq: 1200, gain: o.gain * 0.8, dur: 0.25, attack: 0.002, verb: 0.6 });
    burst(kit, { ...o, at: t + 0.02, buf: kit.brown, type: 'lowpass', freq: 900, gain: o.gain * 1.2, dur: 0.6, verb: 0.6 });
  }
  // The roll: several swells, darker the farther it is.
  const swells = 3 + Math.floor(rand(0, 4));
  const cut = o.near ? 420 : rand(150, 300);
  let at = t + (o.near ? 0.15 : 0);
  for (let k = 0; k < swells; k++) {
    burst(kit, { ...o, at, buf: kit.brown, type: 'lowpass', freq: cut * rand(0.8, 1.3), q: 0.8, gain: o.gain * rand(0.5, 1) * (1 - k * 0.12), dur: rand(1.2, 2.6), attack: rand(0.1, 0.5), verb: 0.7 });
    at += rand(0.5, 1.4);
  }
}

/** Bare branches knocking together in the wind. */
export function knock(kit: Kit, o: Call): void {
  const t = t0(kit, o);
  const f = rand(350, 700);
  blip(kit, { ...o, at: t, freq: f, to: f * 0.8, gain: o.gain, dur: 0.06, attack: 0.002, type: 'triangle' });
  if (Math.random() < 0.5) blip(kit, { ...o, at: t + rand(0.08, 0.2), freq: f * 1.2, to: f, gain: o.gain * 0.7, dur: 0.05, attack: 0.002, type: 'triangle' });
}

/** A trunk creaking as the wind leans on it. */
export function creak(kit: Kit, o: Call): void {
  const ctx = kit.ctx;
  const t = t0(kit, o);
  const dur = rand(0.5, 1.2);
  const osc = ctx.createOscillator();
  osc.type = 'sawtooth';
  const f = rand(90, 160);
  osc.frequency.setValueAtTime(f, t);
  osc.frequency.linearRampToValueAtTime(f * rand(1.1, 1.4), t + dur);
  const bp = filter(ctx, 'bandpass', rand(600, 1100), 6);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(o.gain, t + dur * 0.3);
  g.gain.linearRampToValueAtTime(0, t + dur);
  osc.connect(bp).connect(g).connect(dest(kit, o.pan ?? 0, o.verb ?? 0.2));
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

/** A crackle from a fire. */
export function crackle(kit: Kit, o: Call): void {
  burst(kit, { ...o, type: 'bandpass', freq: rand(1800, 4200), q: 1.5, gain: o.gain * rand(0.4, 1.2), dur: rand(0.01, 0.05) });
  if (Math.random() < 0.15) burst(kit, { ...o, at: (o.at ?? kit.ctx.currentTime) + 0.01, type: 'bandpass', freq: rand(500, 900), q: 1, gain: o.gain * 0.8, dur: 0.06 });
}
