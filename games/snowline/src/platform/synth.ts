// Building blocks for the synthesized sound (docs/spec/12-sound.md): noise of three colours, textures made
// of thousands of small events (water's bubbles, raindrops), filters, and short bursts and tones placed
// left or right with a little of the valley's echo.
// Everything takes a BaseAudioContext, so the same graph plays live or renders offline (npm run listen).
// The randomness here is the platform's own (Math.random): it never reaches the simulation.

export interface Kit {
  ctx: BaseAudioContext;
  white: AudioBuffer;
  pink: AudioBuffer;
  brown: AudioBuffer;
  /**
   * Synthesized water: small bubbles ringing. A few at a time (`trickle`), and so many, so softly, that
   * they run together (`riffle`). (Streams play a recording when there is one: platform/samples.ts.)
   */
  trickle: AudioBuffer;
  riffle: AudioBuffer;
  /** Rain as drops: many small ones, and fewer heavy ones. */
  drops: AudioBuffer;
  plops: AudioBuffer;
  /** Where sounds go: straight out, and into the echo. Each layer of the mix has its own (audio.ts). */
  out: AudioNode;
  verb: AudioNode;
}

export const rand = (a: number, b: number) => a + Math.random() * (b - a);
export const pick = <T>(xs: readonly T[]): T => xs[Math.floor(Math.random() * xs.length)]!;
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/**
 * White, pink, and brown noise, in stereo (the two sides differ, so a bed has width). Each is a different
 * length and several seconds long, and the ends are folded into each other, so no loop can be heard.
 */
export function noiseBuffers(ctx: BaseAudioContext): { white: AudioBuffer; pink: AudioBuffer; brown: AudioBuffer } {
  const rate = ctx.sampleRate;
  const fold = 2048;
  const make = (seconds: number, colour: 'white' | 'pink' | 'brown') => {
    const n = Math.floor(rate * seconds);
    const buf = ctx.createBuffer(2, n, rate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      const over = new Float32Array(fold);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
      for (let i = 0; i < n + fold; i++) {
        const x = Math.random() * 2 - 1;
        let v = x;
        if (colour === 'pink') {
          // Paul Kellet's pink filter.
          b0 = 0.99886 * b0 + x * 0.0555179;
          b1 = 0.99332 * b1 + x * 0.0750759;
          b2 = 0.969 * b2 + x * 0.153852;
          b3 = 0.8665 * b3 + x * 0.3104856;
          b4 = 0.55 * b4 + x * 0.5329522;
          b5 = -0.7616 * b5 - x * 0.016898;
          v = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + x * 0.5362) * 0.11;
          b6 = x * 0.115926;
        } else if (colour === 'brown') {
          last = (last + 0.02 * x) / 1.02;
          v = last * 3.5;
        }
        if (i < n) d[i] = v;
        else over[i - n] = v;
      }
      // The run past the end fades out as the start fades in.
      for (let i = 0; i < fold; i++) d[i] = d[i]! * Math.sqrt(i / fold) + over[i]! * Math.sqrt(1 - i / fold);
    }
    return buf;
  };
  return { white: make(5, 'white'), pink: make(7, 'pink'), brown: make(9, 'brown') };
}

// ---- Textures: sounds made of many small events, added up once into a loop ----

const SINE = new Float32Array(4096);
for (let i = 0; i < 4096; i++) SINE[i] = Math.sin((i / 4096) * 2 * Math.PI);

/**
 * Add one ringing event to a stereo loop (it wraps round the end, so the loop has no seam): a sine at
 * `freq` dying away at `decay` a second, its pitch rising by `rise` a second (a bubble's does as it
 * nears the surface). `soft` seconds of fade-in takes the tick off its start.
 */
function ring(L: Float32Array, R: Float32Array, rate: number, at: number, freq: number, amp: number, pan: number, decay: number, rise: number, soft = 0): void {
  const n = L.length;
  const len = Math.min(n, Math.floor(rate * Math.min(0.5, 5.5 / decay)));
  const gl = amp * Math.sqrt(0.5 * (1 - pan));
  const gr = amp * Math.sqrt(0.5 * (1 + pan));
  const fall = Math.exp(-decay / rate);
  const grow = 1 + rise / rate;
  let inc = (freq / rate) * 4096;
  let env = 1;
  let ph = 0;
  let i = Math.floor(at * rate) % n;
  const fade = Math.floor(soft * rate);
  for (let j = 0; j < len; j++) {
    const v = SINE[ph & 4095]! * (j < fade ? (env * j) / fade : env);
    L[i] = L[i]! + v * gl;
    R[i] = R[i]! + v * gr;
    ph += inc;
    inc *= grow;
    env *= fall;
    if (++i === n) i = 0;
  }
}

/** Bring a loop to a known loudness, so the mix levels mean the same for every texture. */
function level(buf: AudioBuffer, rms: number): AudioBuffer {
  let sum = 0;
  for (let ch = 0; ch < 2; ch++) for (const v of buf.getChannelData(ch)) sum += v * v;
  const k = rms / Math.sqrt(sum / (2 * buf.length) || 1);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < d.length; i++) d[i] = d[i]! * k;
  }
  return buf;
}

/**
 * Running water: bubbles (after van den Doel's model of liquid sounds). Each rings at a pitch set by its
 * size and dies away faster the higher it is, and they come in little runs, a few close together in
 * time, pitch, and place. `runs` a second, each of up to `most` bubbles, between `lo` and `hi` Hz,
 * leaning low by `lean`. `few` is how far a few loud ones stand out from the rest (1 hardly, 3 a lot).
 */
function water(ctx: BaseAudioContext, seconds: number, o: { runs: number; most: number; lo: number; hi: number; lean: number; gap: [number, number]; few: number; soft: number; rise: number }): AudioBuffer {
  const rate = ctx.sampleRate;
  const buf = ctx.createBuffer(2, Math.floor(rate * seconds), rate);
  const L = buf.getChannelData(0);
  const R = buf.getChannelData(1);
  const count = Math.floor(o.runs * seconds);
  for (let k = 0; k < count; k++) {
    let at = Math.random() * seconds;
    let f = o.lo * Math.pow(o.hi / o.lo, Math.pow(Math.random(), o.lean));
    const pan = rand(-0.9, 0.9);
    const loud = Math.pow(Math.random(), o.few);
    const step = rand(0.96, 1.1);
    const m = 1 + Math.floor(Math.random() * Math.random() * o.most);
    for (let b = 0; b < m; b++) {
      const decay = 0.043 * f + 0.0014 * f * Math.sqrt(f);
      // Higher bubbles die sooner, so they need more of a start to be heard at all.
      ring(L, R, rate, at, f, loud * rand(0.5, 1) * Math.pow(decay, 0.35), clamp(pan + rand(-0.15, 0.15), -1, 1), decay, o.rise * decay, o.soft);
      at += rand(o.gap[0], o.gap[1]);
      f = clamp(f * step * rand(0.94, 1.06), o.lo, o.hi);
    }
  }
  return level(buf, 0.1);
}

/**
 * Rain: drops landing, each a soft tap, higher or lower by its size. So many that they mat together; `few`
 * is how far the close ones stand out (sharp, loud drops crackle like static: keep it low).
 */
function rainfall(ctx: BaseAudioContext, seconds: number, o: { each: number; lo: number; hi: number; ring: [number, number]; few: number; soft: number }): AudioBuffer {
  const rate = ctx.sampleRate;
  const buf = ctx.createBuffer(2, Math.floor(rate * seconds), rate);
  const L = buf.getChannelData(0);
  const R = buf.getChannelData(1);
  const count = Math.floor(o.each * seconds);
  for (let k = 0; k < count; k++) {
    const f = o.lo * Math.pow(o.hi / o.lo, Math.random());
    // Small drops tick high and are gone at once: they need more of a start to count beside the taps.
    ring(L, R, rate, Math.random() * seconds, f, Math.pow(Math.random(), o.few) * Math.sqrt(f / 1000), rand(-1, 1), f * rand(o.ring[0], o.ring[1]), 0, o.soft);
  }
  return level(buf, 0.1);
}

/** The textures: made once when the sound starts (a few tens of milliseconds). */
export function textures(ctx: BaseAudioContext): { trickle: AudioBuffer; riffle: AudioBuffer; drops: AudioBuffer; plops: AudioBuffer } {
  return {
    // A bubble whose pitch climbs as it rings is a chirp: the sparse ones, heard one at a time, barely climb.
    trickle: water(ctx, 11, { runs: 7, most: 6, lo: 380, hi: 2000, lean: 1.3, gap: [0.012, 0.07], few: 1.6, soft: 0.002, rise: 0.015 }),
    riffle: water(ctx, 7, { runs: 330, most: 6, lo: 240, hi: 3200, lean: 1.1, gap: [0.004, 0.04], few: 1.2, soft: 0.002, rise: 0.1 }),
    drops: rainfall(ctx, 6, { each: 8000, lo: 300, hi: 4200, ring: [0.45, 1.5], few: 1.2, soft: 0.001 }),
    plops: rainfall(ctx, 8, { each: 90, lo: 180, hi: 900, ring: [0.25, 0.7], few: 1.6, soft: 0.003 }),
  };
}

/** The valley's echo: a convolver with a decaying stereo tail, with a delay before it (the far side of the valley). */
export function makeVerb(ctx: BaseAudioContext, out: AudioNode): AudioNode {
  const len = Math.floor(ctx.sampleRate * 2.6);
  const ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / ctx.sampleRate;
      // Darker as it goes: each reflection off rock and trees loses its highs.
      const k = 0.15 + 0.6 * (1 - t / 2.6);
      lp = lp + k * (Math.random() * 2 - 1 - lp);
      d[i] = lp * (1 - t / 2.6) * (1 - t / 2.6) * (t < 0.01 ? t / 0.01 : 1);
    }
  }
  const conv = ctx.createConvolver();
  conv.buffer = ir;
  const pre = ctx.createDelay(1);
  pre.delayTime.value = 0.09;
  const g = ctx.createGain();
  g.gain.value = 0.5;
  pre.connect(conv).connect(g).connect(out);
  return pre;
}

export function filter(ctx: BaseAudioContext, type: BiquadFilterType, freq: number, q = 0.7, gainDb = 0): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  f.gain.value = gainDb;
  return f;
}

/** A looping noise or texture, started at a random place. `rate` plays it faster and higher, or slower and lower. */
export function looped(kit: Kit, buf: AudioBuffer, rate = 1): AudioBufferSourceNode {
  const src = kit.ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  src.playbackRate.value = rate;
  src.start(kit.ctx.currentTime, Math.random() * (buf.duration - 0.5));
  return src;
}

/** Where a short sound goes: panned, with some of it into the echo (more for far things). */
export function dest(kit: Kit, pan: number, verb: number): AudioNode {
  const p = kit.ctx.createStereoPanner();
  p.pan.value = clamp(pan, -1, 1);
  p.connect(kit.out);
  if (verb > 0) {
    const s = kit.ctx.createGain();
    s.gain.value = verb;
    p.connect(s).connect(kit.verb);
  }
  return p;
}

export interface Placed {
  at?: number;
  pan?: number;
  verb?: number;
  /** A lowpass for distance (Hz); none if absent. */
  dull?: number;
}

function placed(kit: Kit, o: Placed): AudioNode {
  const d = dest(kit, o.pan ?? 0, o.verb ?? 0);
  if (!o.dull) return d;
  const f = filter(kit.ctx, 'lowpass', o.dull);
  f.connect(d);
  return f;
}

/** A burst of filtered noise. */
export function burst(kit: Kit, o: Placed & { buf?: AudioBuffer; type: BiquadFilterType; freq: number; q?: number; gain: number; dur: number; sweep?: number; attack?: number }): void {
  const ctx = kit.ctx;
  const t = Math.max(ctx.currentTime, o.at ?? ctx.currentTime);
  const src = ctx.createBufferSource();
  src.buffer = o.buf ?? kit.white;
  src.loop = true;
  const f = filter(ctx, o.type, o.freq, o.q ?? 1);
  if (o.sweep) f.frequency.exponentialRampToValueAtTime(o.sweep, t + o.dur);
  const g = ctx.createGain();
  const a = o.attack ?? 0.002;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.gain), t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + o.dur);
  src.connect(f).connect(g).connect(placed(kit, o));
  src.start(t, Math.random() * 3.5, a + o.dur + 0.05);
}

/** A tone, gliding from `freq` to `to`. */
export function blip(kit: Kit, o: Placed & { freq: number; to?: number; gain: number; dur: number; type?: OscillatorType; attack?: number; vibrato?: number }): void {
  const ctx = kit.ctx;
  const t = Math.max(ctx.currentTime, o.at ?? ctx.currentTime);
  const osc = ctx.createOscillator();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(o.freq, t);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + o.dur);
  if (o.vibrato) {
    const lfo = ctx.createOscillator();
    lfo.frequency.value = rand(5, 8);
    const depth = ctx.createGain();
    depth.gain.value = o.vibrato;
    lfo.connect(depth).connect(osc.frequency);
    lfo.start(t);
    lfo.stop(t + o.dur + 0.05);
  }
  const g = ctx.createGain();
  const a = o.attack ?? 0.01;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(o.gain, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(a + 0.01, o.dur));
  osc.connect(g).connect(placed(kit, o));
  osc.start(t);
  osc.stop(t + o.dur + 0.05);
}

/** A bubble: a short sine rising in pitch as it rings down, the sound of water's babble and drips. */
export function bubble(kit: Kit, o: Placed & { freq: number; gain: number }): void {
  const dur = clamp(9 / o.freq, 0.006, 0.05);
  blip(kit, { ...o, to: o.freq * rand(1.4, 2.2), dur: dur * 2.5, attack: 0.001 });
}

/** A held tone or noise whose level is set by hand: a loop through filters into a gain and a panner. */
export class Layer {
  readonly gain: GainNode;
  readonly pan: StereoPannerNode;
  readonly filters: BiquadFilterNode[];
  private readonly kit: Kit;

  constructor(kit: Kit, src: AudioNode, filters: BiquadFilterNode[], pan = 0, verb = 0) {
    this.kit = kit;
    this.filters = filters;
    const ctx = kit.ctx;
    this.gain = ctx.createGain();
    this.gain.gain.value = 0;
    this.pan = ctx.createStereoPanner();
    this.pan.pan.value = pan;
    let node: AudioNode = src;
    for (const f of filters) node = node.connect(f);
    node.connect(this.gain).connect(this.pan).connect(kit.out);
    if (verb > 0) {
      const s = ctx.createGain();
      s.gain.value = verb;
      this.pan.connect(s).connect(kit.verb);
    }
  }

  set(v: number, tc = 0.5): void {
    this.gain.gain.setTargetAtTime(Math.max(0, v), this.kit.ctx.currentTime, tc);
  }

  panTo(p: number, tc = 0.6): void {
    this.pan.pan.setTargetAtTime(clamp(p, -1, 1), this.kit.ctx.currentTime, tc);
  }

  /** Move the n-th filter's frequency. */
  tune(n: number, freq: number, tc = 0.4, at?: number): void {
    this.filters[n]?.frequency.setTargetAtTime(freq, at ?? this.kit.ctx.currentTime, tc);
  }
}

/** East–west from a compass point (0 north, clockwise; -1 here): how far left or right to place it. */
const EAST = [0, 0.7, 1, 0.7, 0, -0.7, -1, -0.7] as const;
export function panOf(dir: number, dist: number): number {
  if (dir < 0) return 0;
  return EAST[dir]! * 0.85 * clamp(dist / 3, 0.35, 1);
}

/**
 * A slowly wandering value in 0–1 (gusts, swells): heads for a new random target every so often, eased.
 * `step` it with the time passed.
 */
export class Drift {
  v: number;
  private target: number;
  private next = 0;
  private readonly lo: number;
  private readonly hi: number;
  private readonly every: [number, number];
  private readonly ease: number;

  constructor(lo: number, hi: number, every: [number, number], ease: number) {
    this.lo = lo;
    this.hi = hi;
    this.every = every;
    this.ease = ease;
    this.v = rand(lo, hi);
    this.target = this.v;
  }

  step(now: number, dt: number): number {
    if (now >= this.next) {
      this.target = rand(this.lo, this.hi);
      this.next = now + rand(this.every[0], this.every[1]);
    }
    this.v += (this.target - this.v) * clamp(dt / this.ease, 0, 1);
    return this.v;
  }
}

/**
 * Wind never holds still: a slow swell (the air rising and dying over many seconds), quicker flurries on
 * it, and the buffeting within those. 0 in a lull, 1 at the top of a gust.
 */
export class Gusts {
  private readonly swell = new Drift(0.03, 1, [3, 10], 2.2);
  private readonly flurry = new Drift(0, 1, [0.5, 2.2], 0.5);
  private readonly buffet = new Drift(0.6, 1, [0.08, 0.4], 0.1);

  step(now: number, dt: number): number {
    return this.swell.step(now, dt) * (0.35 + 0.65 * this.flurry.step(now, dt)) * this.buffet.step(now, dt);
  }
}
