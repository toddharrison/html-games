// A Web Audio graph that only keeps what was built: the nodes, what each connects to, and what was set
// and scheduled on each parameter. Node has no Web Audio, so the tests check that the right graph is
// made; what it sounds like is checked by seeded renders in a browser (scripts/compare.mjs).

export interface FakeParam {
  value: number;
  calls: [method: string, ...args: number[]][];
}

export interface FakeNode {
  kind: string;
  to: FakeNode[];
  [key: string]: unknown;
}

function param(value: number): FakeParam & Record<string, unknown> {
  const p: FakeParam & Record<string, unknown> = { value, calls: [] };
  for (const m of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'setTargetAtTime', 'cancelScheduledValues']) {
    p[m] = (...args: number[]) => {
      p.calls.push([m, ...args]);
      return p;
    };
  }
  return p;
}

export function fakeContext(sampleRate = 44100) {
  const nodes: FakeNode[] = [];
  const node = (kind: string, extra: Record<string, unknown> = {}): FakeNode => {
    const n: FakeNode = {
      kind,
      to: [],
      channelCount: 2,
      channelCountMode: 'max',
      connect(dest: FakeNode) {
        n.to.push(dest);
        return dest;
      },
      disconnect() {
        n.to.length = 0;
      },
      ...extra,
    };
    nodes.push(n);
    return n;
  };
  const destination = node('destination');
  const ctx = {
    sampleRate,
    currentTime: 0,
    destination,
    createGain: () => node('gain', { gain: param(1) }),
    createBiquadFilter: () => node('biquad', { type: 'lowpass', frequency: param(350), Q: param(1), gain: param(0) }),
    createStereoPanner: () => node('panner', { pan: param(0) }),
    createDynamicsCompressor: () => node('compressor', { threshold: param(-24), knee: param(30), ratio: param(12), attack: param(0.003), release: param(0.25) }),
    createBufferSource: () => {
      const n = node('source', { buffer: null, loop: false, loopStart: 0, loopEnd: 0, playbackRate: param(1), started: [] as number[][], stopped: 0, stopAt: [] as (number | undefined)[] });
      n.start = (when = 0, offset = 0, duration?: number) => {
        (n.started as number[][]).push([when, offset]);
        // The length asked for, where one was (a stretch of a recording).
        if (duration !== undefined) n.lasting = duration;
      };
      n.stop = (when?: number) => {
        n.stopped = (n.stopped as number) + 1;
        (n.stopAt as (number | undefined)[]).push(when);
      };
      return n;
    },
    createOscillator: () => {
      const n = node('oscillator', { type: 'sine', frequency: param(440), detune: param(0), wave: null, started: [] as (number | undefined)[], stopAt: [] as (number | undefined)[] });
      n.setPeriodicWave = (w: unknown) => void (n.wave = w);
      n.start = (when?: number) => void (n.started as (number | undefined)[]).push(when);
      n.stop = (when?: number) => void (n.stopAt as (number | undefined)[]).push(when);
      return n;
    },
    createWaveShaper: () => node('shaper', { curve: null, oversample: 'none' }),
    createChannelMerger: () => node('merger'),
    createChannelSplitter: () => node('splitter'),
    createConvolver: () => node('convolver', { buffer: null }),
    createDelay: () => node('delay', { delayTime: param(0) }),
    createPeriodicWave: (real: Float32Array, imag: Float32Array) => ({ real, imag }),
    createBuffer: (channels: number, length: number, rate: number) => {
      const data = Array.from({ length: channels }, () => new Float32Array(length));
      return { numberOfChannels: channels, length, sampleRate: rate, duration: length / rate, getChannelData: (c: number) => data[c]! };
    },
  };
  return { ctx: ctx as unknown as BaseAudioContext, raw: ctx, nodes, destination };
}

/** The node as the fake keeps it. */
export const fake = (n: unknown): FakeNode => n as FakeNode;
/** A parameter as the fake keeps it. */
export const fakeParam = (p: unknown): FakeParam => p as FakeParam;
