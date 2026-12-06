// The ship's sound (SPEC 18.5), on @html-games/sound: the platform plays what sim/hearing.ts says is heard. One
// `dice()` rolls everything (seeded in an offline render, so a render repeats). Held sounds rest when silent
// (`Layer`), every level move is eased, nothing holds still (`Drift`). The same graph plays live and renders
// offline, since it takes a BaseAudioContext. Muted (no context, or the page never touched) it does nothing,
// so the tour and the headless tests are untouched.

import { dice, Drift, everyStep, Layer, Loop, master, noiseBuffer, seeded, type LiveSource } from '@html-games/sound';
import { MUSIC, TUNES } from '../content/music.ts';
import type { Hearing } from '../sim/hearing.ts';
import { musicBox, playTune, tuneSeconds, type MusicBox } from './music.ts';

/** The one source of the sound's randomness (packages/sound/CLAUDE.md). */
export const roll = dice();

export interface ShipSound {
  /** Move every layer to what is heard now; `now` and `dt` in seconds of the audio clock. */
  update(h: Hearing, now: number, dt: number): void;
}

/** An oscillator as a live source. */
function tone(ctx: BaseAudioContext, type: OscillatorType, freq: number): LiveSource & { node: OscillatorNode } {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.value = freq;
  o.start();
  return { node: o, stop: () => { o.stop(); o.disconnect(); } };
}

function filter(ctx: BaseAudioContext, type: BiquadFilterType, freq: number, q = 0.7): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  return f;
}

/** Build the ship's sound into `out`. */
function shipSound(ctx: BaseAudioContext, out: AudioNode): ShipSound {
  const m = master(ctx, out, { level: 0.8, limiter: { threshold: -10, knee: 6, ratio: 8 } });
  const pink = noiseBuffer(ctx, 'pink', { seconds: 6, random: roll, fold: 0.5 });
  const brown = noiseBuffer(ctx, 'brown', { seconds: 6, random: roll, fold: 0.5 });
  const white = noiseBuffer(ctx, 'white', { seconds: 4, random: roll, fold: 0.5 });
  const loop = (b: AudioBuffer, rate = 1) => {
    const l = new Loop(ctx, b, roll, rate);
    return () => l.start();
  };
  // The drive: a low saw for the hum, a rougher detuned one under it as it wears, the rumble of the bells.
  const hum = new Layer(ctx, m.input, () => tone(ctx, 'sawtooth', 48), { filters: [filter(ctx, 'lowpass', 220)] });
  const grit = new Layer(ctx, m.input, () => tone(ctx, 'square', 51), { filters: [filter(ctx, 'bandpass', 180, 2)] });
  const rumble = new Layer(ctx, m.input, loop(brown), { filters: [filter(ctx, 'lowpass', 160)] });
  const fans = new Layer(ctx, m.input, loop(pink), { filters: [filter(ctx, 'bandpass', 900, 0.8)], pan: -0.2 });
  const stutter = new Layer(ctx, m.input, loop(brown, 1.4), { filters: [filter(ctx, 'bandpass', 300, 3)], pan: 0.15 });
  const knock = new Layer(ctx, m.input, () => tone(ctx, 'triangle', 90), { filters: [filter(ctx, 'lowpass', 400)], pan: 0.3 });
  const fire = new Layer(ctx, m.input, loop(white, 0.7), { filters: [filter(ctx, 'bandpass', 2400, 0.6)] });
  const hiss = new Layer(ctx, m.input, loop(white, 1.3), { filters: [filter(ctx, 'highpass', 3500)] });
  const alarm = new Layer(ctx, m.input, () => tone(ctx, 'square', 660), { filters: [filter(ctx, 'lowpass', 1800)] });
  const port = new Layer(ctx, m.input, loop(pink, 0.5), { filters: [filter(ctx, 'lowpass', 500)] });
  // The scope's ping (M4b): a pure tone, a short blip; quicker as the contact comes on.
  const PING_LENGTH = 0.09;
  const ping = new Layer(ctx, m.input, () => tone(ctx, 'sine', 1320), { filters: [filter(ctx, 'bandpass', 1320, 4)], pan: 0.25 });
  // A fight: cracks of noise, irregular (a wandering gate), off to one side.
  const shots = new Layer(ctx, m.input, loop(white, 1.1), { filters: [filter(ctx, 'bandpass', 1800, 1.2)], pan: -0.3 });
  const volley = new Drift(roll, 0, 1, [0.04, 0.25], 0.02);
  const wobble = new Drift(roll, 0.85, 1.15, [0.3, 1.2], 0.25);
  const crackle = new Drift(roll, 0.2, 1, [0.05, 0.3], 0.04);
  const wheeze = new Drift(roll, 0.6, 1, [1.5, 4], 1.2);
  let nextPing = 0;
  let pingEnd = 0;
  let pingLevel = 0;
  return {
    update(h, now, dt) {
      const w = wobble.step(now, dt);
      const k = (n: number) => n / 1000;
      hum.set(0.05 * k(h.hum.level));
      hum.tune(0, 160 + 120 * k(h.hum.pitch));
      // The hum roughens as the drive weakens (SPEC 18.5): the grit comes up, and wobbles.
      grit.set(0.035 * k(h.hum.level) * k(h.hum.rough) * w);
      rumble.set(0.06 * k(h.hum.level));
      fans.set(0.025 * k(h.fans.level) * (h.fans.stale ? wheeze.step(now, dt) : 1));
      fans.tune(0, 900 - 400 * k(h.fans.stale));
      // The reactor's stutter: bursts of grit, gated by a fast wandering value.
      stutter.set(0.04 * k(h.stutter) * (crackle.step(now, dt) > 0.6 ? 1 : 0.1), 0.03);
      // A knock somewhere: a thump about once a second.
      knock.set(h.knock ? 0.05 * k(h.knock) * ((now % 1.1) < 0.08 ? 1 : 0) : 0, 0.01);
      fire.set(0.06 * k(h.fire) * crackle.step(now, dt), 0.05);
      hiss.set(0.05 * k(h.hiss));
      // The alarm: two tones a second, while there is trouble (SPEC 9.5).
      alarm.set(h.alarm ? ((now % 1) < 0.25 ? 0.03 : 0) : 0, 0.01);
      port.set(h.docked ? 0.02 : 0, 1);
      // A blip every 1.2-3 s by how near the contact is: kept on its own beat (the next one an interval after the
      // last), so a contact closing in quickens it without the rhythm jumping, and every blip the same length.
      const every = 3 - 1.8 * k(h.ping);
      if (!h.ping) nextPing = now;
      else if (now >= nextPing) {
        pingEnd = now + PING_LENGTH;
        pingLevel = 0.02 * (0.5 + k(h.ping) / 2);
        nextPing = now - nextPing < every ? nextPing + every : now + every;
      }
      ping.set(h.ping && now < pingEnd ? pingLevel : 0, 0.005);
      shots.set(h.shots ? (volley.step(now, dt) > 0.8 ? 0.07 * k(h.shots) : 0) : 0, 0.004);
    },
  };
}

/**
 * The live sound: an AudioContext made on the first touch of the page (browsers start one only then), quiet
 * while the page is hidden. `mute` keeps it off for good (the tour, a player who turns it off).
 */
export function liveSound(doc: Document): { update(h: Hearing): void; setMuted(m: boolean): void; setMusic(on: boolean): void } {
  let ctx: AudioContext | null = null;
  let sound: ShipSound | null = null;
  let band: MusicBox | null = null;
  let last = 0;
  let muted = false;
  let music = true;
  const start = () => {
    if (ctx || muted || typeof AudioContext === 'undefined') return;
    ctx = new AudioContext();
    sound = shipSound(ctx, ctx.destination);
    // The band beside it, at its own level (platform/music.ts), on the same dice.
    band = musicBox(ctx, ctx.destination, roll);
    band.setOn(music);
    doc.addEventListener('visibilitychange', () => void (doc.hidden ? ctx?.suspend() : ctx?.resume()));
  };
  doc.addEventListener('pointerdown', start, { once: true });
  doc.addEventListener('keydown', start, { once: true });
  return {
    update(h) {
      if (!ctx || !sound || muted) return;
      const now = ctx.currentTime;
      sound.update(h, now, Math.max(0, now - last));
      band?.update(h.music, now);
      last = now;
    },
    setMuted(m) {
      muted = m;
      if (m) void ctx?.suspend();
      else void ctx?.resume();
    },
    setMusic(on) {
      music = on;
      band?.setOn(on);
    },
  };
}

/**
 * A seeded offline render of the ship's sound (SPEC 18.5): `seconds` of what is heard, the same samples every time
 * for the same seed. For the tour and the dev panel; nothing in play uses it.
 */
export async function renderShip(h: Hearing, seconds: number, seed: number): Promise<AudioBuffer> {
  const rate = 44100;
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate);
  const was = roll.use(seeded(seed));
  try {
    const sound = shipSound(ctx, ctx.destination);
    everyStep(ctx, 0.05, (t, dt) => sound.update(h, t, dt));
    return await ctx.startRendering();
  } finally {
    roll.use(was);
  }
}

/**
 * A seeded offline render of one tune, start to finish and its last notes dying away (SPEC 18.5): the same
 * samples every time for the same seed. For `npm run music` and the dev panel; nothing in play uses it.
 */
export async function renderTune(id: string, seed: number): Promise<AudioBuffer | null> {
  const tune = TUNES.find((t) => t.id === id);
  if (!tune) return null;
  const rate = 44100;
  const ctx = new OfflineAudioContext(2, Math.ceil((0.1 + tuneSeconds(tune) + MUSIC.tail) * rate), rate);
  const was = roll.use(seeded(seed));
  try {
    const playing = playTune(ctx, ctx.destination, tune, roll, 0.1);
    playing.tick(0);
    everyStep(ctx, 0.05, (t) => playing.tick(t));
    return await ctx.startRendering();
  } finally {
    roll.use(was);
  }
}
