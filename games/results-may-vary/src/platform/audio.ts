// The lab's sound (SPEC 19.6), on `@html-games/sound`: the page plays what sim/hearing.ts says reaches the
// scientist's ear, and nothing else. Held sounds (each hum, the relays) are layers kept by their key, eased to the
// level, side, and dullness heard, and resting when silent; one-shots are layered voices in a pool, placed once.
// One `dice()` rolls everything (seeded in an offline render, so a render repeats); time is the audio clock.
//
// Live: no context until the player's first click or key (a browser starts one only then), and none while the
// Sound switch is off; quiet while the page is hidden. The switch's setting is kept in `results-may-vary/settings`.
// Offline: `renderSound` renders one sound from a seed, for `npm run sounds` (scripts/sounds.mjs).

import { makeStore } from '@html-games/core/platform';
import { channel, dice, Drift, encodeWav, Every, Layer, master, noiseBuffer, quietWhenHidden, seeded, toBase64, Voice, Voices, everyStep, type VoiceKit } from '@html-games/sound';
import type { HumId } from '../content/looks.ts';
import type { Heard } from '../sim/hearing.ts';
import { bang, blow, breakout, fire, HUM_RECIPES, humSource, relayClick, relayGap } from './sound/recipes.ts';

/** The one source of the sound's randomness (packages/sound/CLAUDE.md). */
export const roll = dice();

/** The mix *(provisional)*: the master's level, and each part's at full hearing (1,000). */
const MIX = { master: 0.8, hum: 0.12, relays: 0.5, once: 0.7 } as const;
/** The most one-shots sounding at once. */
const VOICES = 16;
/** Seconds ahead of the audio clock a one-shot is started, so a late frame doesn't clip its front. */
const LEAD = 0.02;

/** How loud a level heard (0–1,000) is played: its square root, so it falls 6 dB a doubling of distance past the reach. */
const amp = (level: number) => Math.sqrt(Math.max(0, level) / 1000);
/** The low-pass for how much the rock between has dulled it (0–1,000): 16 kHz in the open to 250 Hz through the most. */
const cutoffOf = (muffle: number) => 16000 * Math.pow(250 / 16000, Math.min(1000, muffle) / 1000);

/** A soft-clipping curve for the voices' loud layers. */
function driveCurve(k: number): Float32Array<ArrayBuffer> {
  const n = 1024;
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    c[i] = Math.tanh(k * x) / Math.tanh(k);
  }
  return c;
}

function lowpass(ctx: BaseAudioContext, f: number): BiquadFilterNode {
  const node = ctx.createBiquadFilter();
  node.type = 'lowpass';
  node.frequency.value = f;
  return node;
}

interface LabSound {
  /** Every frame: the held sounds heard now. `now` and `dt` in seconds of the audio clock. */
  update(held: Heard[], now: number, dt: number): void;
  /** A one-shot heard, at `at` on the audio clock. */
  play(h: Heard, at: number): void;
  fade(level: number): void;
}

/** The lab's sound, built into `out`. */
function labSound(ctx: BaseAudioContext, out: AudioNode): LabSound {
  const m = master(ctx, out, { level: MIX.master, limiter: { threshold: -8, knee: 6, ratio: 8 } });
  const kit: VoiceKit<'white' | 'brown'> = {
    ctx,
    random: roll,
    noise: { white: noiseBuffer(ctx, 'white', { seconds: 2, random: roll }), brown: noiseBuffer(ctx, 'brown', { seconds: 2, random: roll }) },
    drive: driveCurve(2.2),
  };
  const pool = new Voices(VOICES);
  // A hum for each key heard, made when first heard; each wanders a little so none holds still.
  const hums = new Map<string, { layer: Layer; drift: Drift }>();
  const humFor = (key: string, hum: HumId) => {
    let h = hums.get(key);
    if (!h) {
      const layer = new Layer(ctx, m.input, () => humSource(ctx, hum), { filters: [lowpass(ctx, HUM_RECIPES[hum].cutoff), lowpass(ctx, 16000)] });
      h = { layer, drift: new Drift(roll, 0.8, 1, [0.8, 2.5], 0.6) };
      hums.set(key, h);
    }
    return h;
  };
  // The relays: clicks on the audio clock while heard, through one placed channel.
  // Each click has a gain of its own into the channel, let go once it is over.
  const relays = channel(ctx, m.input, { level: 0, cutoff: 16000, pan: 0 });
  const clicks = new Every(roll);
  let sounding: { end: number; node: GainNode }[] = [];
  const click = (at: number) => {
    const node = ctx.createGain();
    node.connect(relays.input);
    const v = new Voice(kit, at, node);
    relayClick(v);
    sounding.push({ end: v.end, node });
  };

  return {
    update(held, now, dt) {
      pool.sweep(now);
      sounding = sounding.filter((c) => now < c.end + 0.1 || (c.node.disconnect(), false));
      const heard = new Set<string>();
      for (const h of held) {
        if (h.kind !== 'hum' || !h.hum) continue;
        heard.add(h.key);
        const { layer, drift } = humFor(h.key, h.hum);
        layer.set(MIX.hum * amp(h.level) * drift.step(now, dt), 0.15);
        layer.panTo(h.pan / 1000, 0.15);
        layer.tune(1, cutoffOf(h.muffle), 0.15);
      }
      for (const [key, h] of hums) if (!heard.has(key)) h.layer.set(0, 0.2);
      const r = held.find((h) => h.kind === 'relays');
      if (r) {
        relays.move({ level: MIX.relays * amp(r.level), cutoff: cutoffOf(r.muffle), pan: r.pan / 1000 }, 0.1);
        clicks.run(now, () => relayGap(roll), click);
      } else {
        relays.move({ level: 0 }, 0.1);
        clicks.stop();
      }
    },
    play(h, at) {
      // Into a placed channel of its own, let go when it is over.
      if (!pool.room(ctx.currentTime, h.level)) return;
      const ch = channel(ctx, m.input, { level: MIX.once * amp(h.level), cutoff: cutoffOf(h.muffle), pan: h.pan / 1000 });
      const v = new Voice(kit, at, ch.input);
      if (h.kind === 'fire') fire(v, h.hum, h.dose);
      else if (h.kind === 'bang') bang(v);
      else if (h.kind === 'breakout') breakout(v, roll);
      else if (h.kind === 'blow') blow(v);
      pool.add({ end: v.end, weight: h.level, release: () => ch.release(), cut: () => ch.move({ level: 0 }, 0.003) });
    },
    fade(level) {
      m.fade(level * MIX.master, 0.08);
    },
  };
}

/** The settings kept for the page (SPEC 18.7's key prefix). */
const store = makeStore('results-may-vary');
interface Settings {
  sound?: boolean;
}

export interface LiveSound {
  /** Every frame: the held sounds heard now and the one-shots heard since the last frame. */
  update(held: Heard[], once: Heard[]): void;
  on(): boolean;
  setOn(on: boolean): void;
}

let live: LiveSound | null = null;

/** The page's sound, one for the page however many runs it starts: begun on the first click or key, if the switch is on. */
export function liveSound(doc: Document): LiveSound {
  return (live ??= pageSound(doc));
}

function pageSound(doc: Document): LiveSound {
  let on = store.get<Settings>('settings', {}).sound ?? true;
  let touched = false;
  let ctx: AudioContext | null = null;
  let sound: LabSound | null = null;
  let last = 0;
  const start = () => {
    if (ctx || !on || !touched || typeof AudioContext === 'undefined') return;
    try {
      ctx = new AudioContext();
      sound = labSound(ctx, ctx.destination);
      quietWhenHidden(ctx);
      last = ctx.currentTime;
    } catch {
      ctx = null;
      sound = null;
    }
  };
  const touch = () => {
    touched = true;
    start();
    doc.removeEventListener('pointerdown', touch, true);
    doc.removeEventListener('keydown', touch, true);
  };
  doc.addEventListener('pointerdown', touch, true);
  doc.addEventListener('keydown', touch, true);
  return {
    update(held, once) {
      if (!ctx || !sound || !on) return;
      const now = ctx.currentTime;
      sound.update(held, now, Math.max(0, now - last));
      for (const h of once) sound.play(h, now + LEAD);
      last = now;
    },
    on: () => on,
    setOn(next) {
      on = next;
      store.set('settings', { ...store.get<Settings>('settings', {}), sound: next });
      if (!ctx) return start();
      sound?.fade(next ? 1 : 0);
      // Off, the context stops once it has faded (no cost while off); on, it starts again.
      if (next) void ctx.resume();
      else setTimeout(() => void (!on && ctx?.suspend()), 200);
    },
  };
}

/**
 * One sound rendered offline from `seed`, as a WAV in base64: a held sound (a hum, the relays) heard for `hold`
 * seconds and let go, or a one-shot at 0.05 s, with `seconds` in all. The same samples every time for one seed.
 * For `npm run sounds`; nothing in play uses it.
 */
export async function renderSound(h: Heard, seconds: number, hold: number, seed: number): Promise<string> {
  const rate = 44100;
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate);
  const was = roll.use(seeded(seed));
  try {
    const sound = labSound(ctx, ctx.destination);
    if (h.held) everyStep(ctx, 0.05, (t, dt) => sound.update(t < hold ? [h] : [], t, dt));
    else {
      sound.play(h, 0.05);
      everyStep(ctx, 0.05, (t, dt) => sound.update([], t, dt));
    }
    const buf = await ctx.startRendering();
    const channels = [buf.getChannelData(0), buf.getChannelData(1)];
    return toBase64(encodeWav(channels, rate));
  } finally {
    roll.use(was);
  }
}
