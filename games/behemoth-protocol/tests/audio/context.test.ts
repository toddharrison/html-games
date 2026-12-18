import { describe, expect, it } from 'vitest';
import { chooseRate, latencyLine, LIGHT_RATE, lightTier, makeAudioContext, type RateChoice } from '../../src/audio/context';
import { LIMITS } from '../../src/audio/soundCheck';

/** A stand-in for the browser's AudioContext: what it was asked for, at the device's rate unless given one; `refuse` throws on any rate. */
function fakeContext(o: { device?: number; refuse?: boolean } = {}) {
  const made: AudioContextOptions[] = [];
  class Fake {
    sampleRate: number;
    baseLatency = 0.021;
    outputLatency = 0;
    constructor(opts: AudioContextOptions) {
      if (o.refuse && opts.sampleRate !== undefined) throw new DOMException('no such rate', 'NotSupportedError');
      made.push(opts);
      this.sampleRate = opts.sampleRate ?? o.device ?? 48000;
    }
  }
  return { Context: Fake as unknown as typeof AudioContext, made };
}

const never = () => Promise.reject(new Error('the probe ran'));

describe('choosing the sample rate', () => {
  it('takes what the URL asks for without running the probe', async () => {
    await expect(chooseRate('device', never)).resolves.toEqual({ by: 'asked' });
    await expect(chooseRate('32000', never)).resolves.toEqual({ by: 'asked', rate: LIGHT_RATE });
  });

  it("lets the probe decide by default: 32 kHz from the sound check's slow limit on, the device's own below it", async () => {
    await expect(chooseRate('auto', async () => 0.35)).resolves.toEqual({ by: 'probe', reading: 0.35 });
    await expect(chooseRate('auto', async () => LIMITS.slow - 0.001)).resolves.toEqual({ by: 'probe', reading: LIMITS.slow - 0.001 });
    await expect(chooseRate('auto', async () => LIMITS.slow)).resolves.toEqual({ by: 'probe', reading: LIMITS.slow, rate: LIGHT_RATE });
    await expect(chooseRate('auto', async () => 1.6)).resolves.toEqual({ by: 'probe', reading: 1.6, rate: LIGHT_RATE });
  });

  it('reads the limit from LIMITS, so a new limit moves it', async () => {
    const was = LIMITS.slow;
    try {
      LIMITS.slow = 0.3;
      await expect(chooseRate('auto', async () => 0.35)).resolves.toEqual({ by: 'probe', reading: 0.35, rate: LIGHT_RATE });
    } finally {
      LIMITS.slow = was;
    }
  });

  it("keeps the device's own rate if the probe fails", async () => {
    await expect(chooseRate('auto', never)).resolves.toEqual({ by: 'probe' });
  });
});

describe('making the context', () => {
  it('knows a context made for the slow-machine tier: chosen by the probe or asked for, even refused, and no other', () => {
    const light = (choice: RateChoice | undefined, o = {}) => lightTier(makeAudioContext('playback', choice, fakeContext(o).Context)!);
    expect(light({ by: 'probe', reading: 0.9, rate: LIGHT_RATE })).toBe(true);
    expect(light({ by: 'asked', rate: LIGHT_RATE })).toBe(true);
    expect(light({ by: 'probe', reading: 0.9, rate: LIGHT_RATE }, { refuse: true })).toBe(true);
    expect(light({ by: 'probe', reading: 0.35 })).toBe(false);
    expect(light({ by: 'asked' })).toBe(false);
    expect(light({ by: 'probe' })).toBe(false);
    expect(light(undefined)).toBe(false);
  });

  it("asks for no rate unless one was chosen: the context made as it was before the tier", () => {
    const { Context, made } = fakeContext();
    makeAudioContext('playback', { by: 'probe', reading: 0.35 }, Context);
    makeAudioContext('playback', undefined, Context);
    expect(made).toEqual([{ latencyHint: 'playback' }, { latencyHint: 'playback' }]);
  });

  it('asks for 32 kHz when chosen', () => {
    const { Context, made } = fakeContext();
    expect(makeAudioContext('playback', { by: 'asked', rate: LIGHT_RATE }, Context)?.sampleRate).toBe(32000);
    expect(made).toEqual([{ latencyHint: 'playback', sampleRate: 32000 }]);
  });

  it('falls back to the context it would have made, without an error, where the browser refuses the rate', () => {
    const { Context, made } = fakeContext({ refuse: true, device: 44100 });
    const ctx = makeAudioContext('balanced', { by: 'probe', reading: 0.9, rate: LIGHT_RATE }, Context);
    expect(ctx?.sampleRate).toBe(44100);
    expect(made).toEqual([{ latencyHint: 'balanced' }]);
  });

  it('makes none where there is no AudioContext', () => {
    expect(makeAudioContext('playback', undefined, undefined)).toBeUndefined();
  });
});

describe("the debug overlay's AUDIO line", () => {
  const line = (choice: RateChoice | undefined, o: { device?: number; refuse?: boolean } = {}) => latencyLine(makeAudioContext('playback', choice, fakeContext(o).Context)!, 'playback');

  it('says the rate was asked for', () => {
    expect(line({ by: 'asked', rate: LIGHT_RATE })).toBe('AUDIO PLAYBACK BASE 21MS OUT 0MS 32000HZ ASKED');
    expect(line({ by: 'asked' }, { device: 44100 })).toBe('AUDIO PLAYBACK BASE 21MS OUT 0MS 44100HZ ASKED');
  });

  it("says the probe's reading and what it chose", () => {
    expect(line({ by: 'probe', reading: 0.354 }, { device: 44100 })).toBe('AUDIO PLAYBACK BASE 21MS OUT 0MS 44100HZ PROBE 35% FULL');
    expect(line({ by: 'probe', reading: 0.82, rate: LIGHT_RATE })).toBe('AUDIO PLAYBACK BASE 21MS OUT 0MS 32000HZ PROBE 82% LIGHT');
    expect(line({ by: 'probe' })).toBe('AUDIO PLAYBACK BASE 21MS OUT 0MS 48000HZ PROBE FAILED');
  });

  it('says when the browser refused the rate', () => {
    expect(line({ by: 'probe', reading: 0.82, rate: LIGHT_RATE }, { refuse: true })).toBe('AUDIO PLAYBACK BASE 21MS OUT 0MS 48000HZ PROBE 82% LIGHT REFUSED');
  });

  it('says only the latency and rate of a context made without a choice', () => {
    expect(line(undefined)).toBe('AUDIO PLAYBACK BASE 21MS OUT 0MS 48000HZ');
  });
});
