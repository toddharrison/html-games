// Where a sound is: how loud, how dull with distance, how far left or right, and how much of it goes to
// each shared effect (the land's reverb, its echoes, a room). A channel is the short chain that places
// one sound, or one held sound that moves: level, then a low-pass, then the pan, into a bus.
//
// Only the stages asked for are made: a one-shot that needs no level or filter of its own is a pan alone.

export interface SendSpec {
  to: AudioNode;
  level: number;
  /** Taken before the pan (a room the listener is inside hears no left or right); after it unless set. */
  beforePan?: boolean;
}

export interface ChannelSpec {
  /** The sound's level. With none, no gain is made. */
  level?: number;
  /** A low-pass for distance (Hz): air takes the highs. With none, no filter is made. */
  cutoff?: number;
  /** The low-pass's Q (the browser's own, 1, unless given). */
  q?: number;
  /** -1 left to 1 right. */
  pan: number;
  sends?: readonly SendSpec[];
  /** A second way in that skips the pan, at the same level: for a layer spread across both ears. */
  wide?: boolean;
}

export interface Channel {
  /** Connect the sound here: the first stage there is. */
  input: AudioNode;
  level: GainNode | null;
  filter: BiquadFilterNode | null;
  pan: StereoPannerNode;
  /** One gain for each send, in the order asked. */
  sends: GainNode[];
  wide: GainNode | null;
  /** Moves the sound, eased over `tc` seconds (a time constant): only what is given changes. */
  move(o: { level?: number; cutoff?: number; pan?: number }, tc: number): void;
  /** Disconnects everything the channel made. Only once its own sound has ended: see CLAUDE.md on tails. */
  release(): void;
}

/** A placed channel into `out`. */
export function channel(ctx: BaseAudioContext, out: AudioNode, o: ChannelSpec): Channel {
  let level: GainNode | null = null;
  if (o.level !== undefined) {
    level = ctx.createGain();
    level.gain.value = o.level;
  }
  let filter: BiquadFilterNode | null = null;
  if (o.cutoff !== undefined) {
    filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = o.cutoff;
    if (o.q !== undefined) filter.Q.value = o.q;
  }
  const pan = ctx.createStereoPanner();
  pan.pan.value = o.pan;
  if (level && filter) level.connect(filter);
  (filter ?? level)?.connect(pan);
  pan.connect(out);
  const beforePan = filter ?? level;
  const sends = (o.sends ?? []).map((s) => {
    const g = ctx.createGain();
    g.gain.value = s.level;
    (s.beforePan && beforePan ? beforePan : pan).connect(g).connect(s.to);
    return g;
  });
  let wide: GainNode | null = null;
  if (o.wide) {
    wide = ctx.createGain();
    wide.gain.value = o.level ?? 1;
    wide.connect(out);
  }
  return {
    input: level ?? filter ?? pan,
    level,
    filter,
    pan,
    sends,
    wide,
    move(to, tc) {
      const now = ctx.currentTime;
      if (to.level !== undefined) {
        level?.gain.setTargetAtTime(to.level, now, tc);
        wide?.gain.setTargetAtTime(to.level, now, tc);
      }
      if (to.cutoff !== undefined) filter?.frequency.setTargetAtTime(to.cutoff, now, tc);
      if (to.pan !== undefined) pan.pan.setTargetAtTime(to.pan, now, tc);
    },
    release() {
      for (const n of [level, filter, pan, ...sends, wide]) n?.disconnect();
    },
  };
}
