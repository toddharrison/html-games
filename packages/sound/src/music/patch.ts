// What an instrument is patched together from: the small pieces a game's voices are built out of, one
// note at a time. Each takes times on the audio clock, so a note is fully scheduled when it's made.

/** MIDI note number to Hz (69, the A above middle C, is 440). */
export const hz = (pitch: number): number => 440 * 2 ** ((pitch - 69) / 12);

const waves = new WeakMap<BaseAudioContext, Map<string, PeriodicWave>>();

/** A waveform made once per audio context, under `key`: `amp(n)` gives harmonic n's cosine and sine parts. */
export function wave(ctx: BaseAudioContext, key: string, harmonics: number, amp: (n: number) => readonly [cos: number, sin: number]): PeriodicWave {
  let made = waves.get(ctx);
  if (!made) waves.set(ctx, (made = new Map()));
  let w = made.get(key);
  if (!w) {
    const real = new Float32Array(harmonics + 1);
    const imag = new Float32Array(harmonics + 1);
    for (let n = 1; n <= harmonics; n++) [real[n], imag[n]] = amp(n);
    made.set(key, (w = ctx.createPeriodicWave(real, imag)));
  }
  return w;
}

/** A sine starting `turn` of a cycle in (for LFOs that must stay apart). */
export const phased = (ctx: BaseAudioContext, turn: number): PeriodicWave => wave(ctx, `phase${turn}`, 1, () => [Math.sin(2 * Math.PI * turn), Math.cos(2 * Math.PI * turn)]);

export function osc(ctx: BaseAudioContext, type: OscillatorType, f: number, detune = 0): OscillatorNode {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.value = f;
  o.detune.value = detune;
  return o;
}

export function filter(ctx: BaseAudioContext, type: BiquadFilterType, f: number, q = 0.7): BiquadFilterNode {
  const b = ctx.createBiquadFilter();
  b.type = type;
  b.frequency.value = f;
  b.Q.value = q;
  return b;
}

/** A gain that jumps to `peak` over `attack` and decays exponentially to silence by `t + decay`. */
export function hit(ctx: BaseAudioContext, t: number, peak: number, attack: number, decay: number): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0003, t + decay);
  return g;
}

/**
 * Vibrato that blooms once a note has settled, as a player's does: an LFO whose depth (cents)
 * opens between `from` and `full` seconds in. Connect the result to each oscillator's `detune`.
 */
export function vibrato(ctx: BaseAudioContext, t: number, stop: number, rate: number, cents: number, from: number, full: number): GainNode {
  const lfo = osc(ctx, 'sine', rate);
  const depth = ctx.createGain();
  depth.gain.value = 0;
  depth.gain.setValueAtTime(0, t + from);
  depth.gain.linearRampToValueAtTime(cents, t + full);
  lfo.connect(depth);
  lfo.start(t);
  lfo.stop(stop);
  return depth;
}

/** Sets an oscillator's detune (cents), gliding in from the last note when slurred, or scooping up into pitch. */
export function tune(o: OscillatorNode, t: number, cents: number, from: number, glide: number): void {
  o.detune.setValueAtTime(cents + from, t);
  o.detune.linearRampToValueAtTime(cents, t + glide);
}
