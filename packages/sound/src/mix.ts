// The end of the chain, and the layers of the mix that feed it.

export interface LimiterSpec {
  /** dB. */
  threshold: number;
  knee: number;
  ratio: number;
  /** Seconds (the browser's own, 0.003 and 0.25, unless given). */
  attack?: number;
  release?: number;
}

export interface Master {
  /** Everything goes in here. Its gain is the level before the limiter: the volume, or a fade for a pause. */
  input: GainNode;
  limiter: DynamicsCompressorNode;
  /** A fixed trim after the limiter. */
  output: GainNode;
  /** Eases the level to `level` over `tc` seconds (a time constant). */
  fade(level: number, tc: number): void;
}

/** A compressor set as described. */
export function compressor(ctx: BaseAudioContext, o: LimiterSpec): DynamicsCompressorNode {
  const c = ctx.createDynamicsCompressor();
  c.threshold.value = o.threshold;
  c.knee.value = o.knee;
  c.ratio.value = o.ratio;
  if (o.attack !== undefined) c.attack.value = o.attack;
  if (o.release !== undefined) c.release.value = o.release;
  return c;
}

/**
 * A level, a limiter, and a trim, into `to`. The limiter is there so that the loudest moments (a blast
 * on top of a blast, thunder on top of a fall) never clip, and to glue a busy mix together.
 */
export function master(ctx: BaseAudioContext, to: AudioNode, o: { level?: number; trim?: number; limiter: LimiterSpec }): Master {
  const input = ctx.createGain();
  input.gain.value = o.level ?? 1;
  const limiter = compressor(ctx, o.limiter);
  const output = ctx.createGain();
  output.gain.value = o.trim ?? 1;
  input.connect(limiter).connect(output).connect(to);
  return { input, limiter, output, fade: (level, tc) => void input.gain.setTargetAtTime(level, ctx.currentTime, tc) };
}

export interface Bus {
  /** Sounds of this layer go here. */
  out: GainNode;
  /** And what they send to the reverb goes here; null if the layer has none. */
  send: GainNode | null;
  /** The layer's volume: what goes straight out and what goes to the reverb follow it together. */
  set(level: number, tc?: number): void;
}

/**
 * A layer of the mix with its own volume (background, wildlife, the player's own sounds, music). Its
 * reverb send follows the same volume, so a layer turned down doesn't leave its echo behind.
 */
export function bus(ctx: BaseAudioContext, o: { to: AudioNode; reverb?: AudioNode; level?: number }): Bus {
  const out = ctx.createGain();
  out.gain.value = o.level ?? 1;
  out.connect(o.to);
  let send: GainNode | null = null;
  if (o.reverb) {
    send = ctx.createGain();
    send.gain.value = o.level ?? 1;
    send.connect(o.reverb);
  }
  return {
    out,
    send,
    set(level, tc = 0.1) {
      for (const g of [out, send]) g?.gain.setTargetAtTime(level, ctx.currentTime, tc);
    },
  };
}
