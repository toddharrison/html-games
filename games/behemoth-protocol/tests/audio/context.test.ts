import { describe, expect, it } from 'vitest';
import { audioLines, chooseTier, latencyLine, LIGHT_RATE, lightTier, makeAudioContext, makeAudioContexts, MAX_RATE, musicPlace, rateFor, shareMusic, soundFacts, spread, type SoundHealth, type TierChoice } from '../../src/audio/context';
import { LIMITS } from '../../src/audio/soundCheck';

/**
 * A stand-in for the browser's AudioContext: what it was asked for, at the device's rate unless given one; `refuse`
 * throws on any rate asked for (true) or on those listed. `open` counts the contexts made and not closed.
 */
function fakeContext(o: { device?: number; refuse?: boolean | number[]; makes?: number } = {}) {
  const made: AudioContextOptions[] = [];
  let open = 0;
  class Fake {
    sampleRate: number;
    baseLatency = 0.021;
    outputLatency = 0;
    destination = { kind: 'destination' };
    constructor(opts: AudioContextOptions) {
      const r = opts.sampleRate;
      if (r !== undefined && (o.refuse === true || (Array.isArray(o.refuse) && o.refuse.includes(r)))) throw new DOMException('no such rate', 'NotSupportedError');
      // `makes`: a browser that makes no more than that many, the ones made to learn the device's rate among them.
      if (o.makes !== undefined && made.length >= o.makes) throw new DOMException('no more', 'NotSupportedError');
      made.push(opts);
      open++;
      this.sampleRate = r ?? o.device ?? 48000;
    }
    close() {
      open--;
      return Promise.resolve();
    }
    createGain() {
      const g = { to: null as unknown, connect: (d: unknown) => ((g.to = d), d) };
      return g;
    }
  }
  return { Context: Fake as unknown as typeof AudioContext, made, open: () => open };
}

const never = () => Promise.reject(new Error('the probe ran'));
const DEVICES = [44100, 48000, 96000, 192000];
const under = LIMITS.tier - 0.001;

describe('choosing the sound', () => {
  it('takes what the URL asks for without running the probe', async () => {
    await expect(chooseTier('device', never)).resolves.toEqual({ by: 'asked', tier: 'full' });
    await expect(chooseTier('32000', never)).resolves.toEqual({ by: 'asked', tier: 'light' });
  });

  it('lets the probe decide by default: the lighter sound from the limit on, full below it', async () => {
    expect(LIMITS.tier).toBe(0.45);
    await expect(chooseTier('auto', async () => 0.322)).resolves.toEqual({ by: 'probe', reading: 0.322, tier: 'full' });
    await expect(chooseTier('auto', async () => under)).resolves.toEqual({ by: 'probe', reading: under, tier: 'full' });
    await expect(chooseTier('auto', async () => LIMITS.tier)).resolves.toEqual({ by: 'probe', reading: LIMITS.tier, tier: 'light' });
    // The two playtesters' machines (Dec 21): 54.0% and 65.2%.
    await expect(chooseTier('auto', async () => 0.54)).resolves.toEqual({ by: 'probe', reading: 0.54, tier: 'light' });
    await expect(chooseTier('auto', async () => 0.652)).resolves.toEqual({ by: 'probe', reading: 0.652, tier: 'light' });
  });

  it('reads the limit from LIMITS.tier, so a new limit moves it, and not from the verdict limits', async () => {
    const was = { ...LIMITS };
    try {
      LIMITS.tier = 0.3;
      await expect(chooseTier('auto', async () => 0.35)).resolves.toEqual({ by: 'probe', reading: 0.35, tier: 'light' });
      LIMITS.tier = was.tier;
      LIMITS.slow = 0.3;
      LIMITS.close = 0.2;
      await expect(chooseTier('auto', async () => 0.35)).resolves.toEqual({ by: 'probe', reading: 0.35, tier: 'full' });
    } finally {
      Object.assign(LIMITS, was);
    }
  });

  it('plays full if the probe fails', async () => {
    await expect(chooseTier('auto', never)).resolves.toEqual({ by: 'probe', tier: 'full' });
  });
});

describe('the rate to ask for', () => {
  it('on the full sound: none at 48 kHz or under, 48 kHz above it', () => {
    expect(DEVICES.map((d) => rateFor('full', d))).toEqual([undefined, undefined, MAX_RATE, MAX_RATE]);
    expect(MAX_RATE).toBe(48000);
  });

  it('on the lighter sound: 32 kHz, but never above the device: none on a device at or under it', () => {
    expect(DEVICES.map((d) => rateFor('light', d))).toEqual([LIGHT_RATE, LIGHT_RATE, LIGHT_RATE, LIGHT_RATE]);
    expect(rateFor('light', 16000)).toBeUndefined();
    expect(rateFor('light', 24000)).toBeUndefined();
    expect(rateFor('light', 32000)).toBeUndefined();
  });
});

describe('making the context', () => {
  const make = async (reading: number | (() => Promise<number>), device: number, refuse?: boolean | number[]) => {
    const fake = fakeContext({ device, refuse });
    const choice = await chooseTier('auto', typeof reading === 'number' ? async () => reading : reading);
    const ctx = makeAudioContext('playback', choice, fake.Context)!;
    return { ctx, asked: fake.made.map((m) => m.sampleRate).filter((r) => r !== undefined), open: fake.open() };
  };

  it('at 44.9%, full: nothing asked at 44.1 and 48 kHz, 48 kHz asked at 96 and 192; never the tier', async () => {
    for (const [device, asked, rate] of [
      [44100, [], 44100],
      [48000, [], 48000],
      [96000, [48000], 48000],
      [192000, [48000], 48000],
    ] as const) {
      const r = await make(0.449, device);
      expect([device, r.asked, r.ctx.sampleRate, lightTier(r.ctx), r.open]).toEqual([device, asked, rate, false, 1]);
    }
  });

  it('at 45%, the lighter sound: 32 kHz asked at all four; the tier', async () => {
    for (const device of DEVICES) {
      const r = await make(LIMITS.tier, device);
      expect([device, r.asked, r.ctx.sampleRate, lightTier(r.ctx), r.open]).toEqual([device, [LIGHT_RATE], LIGHT_RATE, true, 1]);
    }
  });

  it('on the lighter sound, a device at 16 kHz asks nothing and plays at its own rate, still the tier', async () => {
    const r = await make(0.8, 16000);
    expect([r.asked, r.ctx.sampleRate, lightTier(r.ctx), r.open]).toEqual([[], 16000, true, 1]);
  });

  it('a probe that fails is the full sound, capped', async () => {
    const r = await make(never, 192000);
    expect([r.asked, r.ctx.sampleRate, lightTier(r.ctx)]).toEqual([[48000], 48000, false]);
  });

  it('?rate=device and ?rate=32000 never run the probe and obey the cap', async () => {
    for (const [ask, device, rate, light] of [
      ['device', 44100, 44100, false],
      ['device', 192000, 48000, false],
      ['32000', 44100, 32000, true],
      ['32000', 192000, 32000, true],
      ['32000', 16000, 16000, true],
    ] as const) {
      const fake = fakeContext({ device });
      const ctx = makeAudioContext('playback', await chooseTier(ask, never), fake.Context)!;
      expect([ask, device, ctx.sampleRate, lightTier(ctx), fake.open()]).toEqual([ask, device, rate, light, 1]);
    }
  });

  it("asks for no rate on the full sound at 48 kHz or under: the context made as it was before the tier", () => {
    const { Context, made } = fakeContext();
    makeAudioContext('playback', { by: 'probe', reading: 0.35, tier: 'full' }, Context);
    makeAudioContext('playback', { by: 'asked', tier: 'full' }, Context);
    expect(made).toEqual([{ latencyHint: 'playback' }, { latencyHint: 'playback' }]);
  });

  it('learns the device from a context with no rate, then makes the one asked for and closes the first', () => {
    const { Context, made, open } = fakeContext({ device: 44100 });
    expect(makeAudioContext('playback', { by: 'asked', tier: 'light' }, Context)?.sampleRate).toBe(32000);
    expect(made).toEqual([{ latencyHint: 'playback' }, { latencyHint: 'playback', sampleRate: 32000 }]);
    expect(open()).toBe(1);
  });
});

describe('refusals', () => {
  it("48 kHz refused on a 192 kHz device: the device's own context, without an error", () => {
    const fake = fakeContext({ device: 192000, refuse: true });
    const ctx = makeAudioContext('balanced', { by: 'probe', reading: 0.3, tier: 'full' }, fake.Context)!;
    expect([ctx.sampleRate, lightTier(ctx), fake.open()]).toEqual([192000, false, 1]);
    expect(fake.made).toEqual([{ latencyHint: 'balanced' }]);
  });

  it('32 kHz refused: what the full sound would have made, still the tier', () => {
    for (const [device, rate] of [
      [44100, 44100],
      [48000, 48000],
      [96000, 48000],
      [192000, 48000],
    ] as const) {
      const fake = fakeContext({ device, refuse: [LIGHT_RATE] });
      const ctx = makeAudioContext('playback', { by: 'probe', reading: 0.8, tier: 'light' }, fake.Context)!;
      expect([device, ctx.sampleRate, lightTier(ctx), fake.open()]).toEqual([device, rate, true, 1]);
    }
  });

  it("both refused on a 192 kHz device: the device's own, still the tier", () => {
    const fake = fakeContext({ device: 192000, refuse: true });
    const ctx = makeAudioContext('playback', { by: 'asked', tier: 'light' }, fake.Context)!;
    expect([ctx.sampleRate, lightTier(ctx), fake.open()]).toEqual([192000, true, 1]);
  });

  it('makes none where there is no AudioContext', () => {
    expect(makeAudioContext('playback', { by: 'asked', tier: 'full' }, undefined)).toBeUndefined();
  });
});

describe('what the performance report is handed', () => {
  it('the choice, the limit, the device, the rate asked and given, and the buffer', () => {
    const ctx = makeAudioContext('playback', { by: 'probe', reading: 0.3, tier: 'full' }, fakeContext({ device: 96000 }).Context)!;
    expect(soundFacts(ctx)).toEqual({ choice: { by: 'probe', reading: 0.3, tier: 'full' }, limit: LIMITS.tier, device: 96000, asked: 48000, rate: 48000, base: 0.021, output: 0 });
    const plain = new (fakeContext().Context)({ latencyHint: 'playback' });
    expect(soundFacts(plain)).toBeNull();
  });
});

describe("the debug overlay's AUDIO line", () => {
  const line = (choice: TierChoice, o: { device?: number; refuse?: boolean | number[] } = {}) => latencyLine(makeAudioContext('playback', choice, fakeContext(o).Context)!, 'playback');

  it('says the sound was asked for, and which', () => {
    expect(line({ by: 'asked', tier: 'light' })).toBe('AUDIO PLAYBACK BASE 21MS OUT 0MS 32000HZ ASKED LIGHT');
    expect(line({ by: 'asked', tier: 'full' }, { device: 44100 })).toBe('AUDIO PLAYBACK BASE 21MS OUT 0MS 44100HZ ASKED FULL');
  });

  it("says the probe's reading, to a tenth, and what it chose, agreeing with the limit", () => {
    expect(line({ by: 'probe', reading: 0.354, tier: 'full' }, { device: 44100 })).toBe('AUDIO PLAYBACK BASE 21MS OUT 0MS 44100HZ PROBE 35.4% FULL');
    expect(line({ by: 'probe', reading: 0.449, tier: 'full' })).toBe('AUDIO PLAYBACK BASE 21MS OUT 0MS 48000HZ PROBE 44.9% FULL');
    expect(line({ by: 'probe', reading: 0.82, tier: 'light' })).toBe('AUDIO PLAYBACK BASE 21MS OUT 0MS 32000HZ PROBE 82.0% LIGHT');
    expect(line({ by: 'probe', tier: 'full' })).toBe('AUDIO PLAYBACK BASE 21MS OUT 0MS 48000HZ PROBE FAILED');
  });

  it('says when the full sound was capped at 48 kHz', () => {
    expect(line({ by: 'probe', reading: 0.322, tier: 'full' }, { device: 192000 })).toBe('AUDIO PLAYBACK BASE 21MS OUT 0MS 48000HZ PROBE 32.2% FULL CAPPED');
    expect(line({ by: 'probe', tier: 'full' }, { device: 96000 })).toBe('AUDIO PLAYBACK BASE 21MS OUT 0MS 48000HZ PROBE FAILED CAPPED');
    expect(line({ by: 'asked', tier: 'full' }, { device: 96000 })).toBe('AUDIO PLAYBACK BASE 21MS OUT 0MS 48000HZ ASKED FULL CAPPED');
  });

  it('says when the browser refused the rate', () => {
    expect(line({ by: 'probe', reading: 0.82, tier: 'light' }, { refuse: true })).toBe('AUDIO PLAYBACK BASE 21MS OUT 0MS 48000HZ PROBE 82.0% LIGHT REFUSED');
    expect(line({ by: 'probe', reading: 0.82, tier: 'light' }, { device: 192000, refuse: [LIGHT_RATE] })).toBe('AUDIO PLAYBACK BASE 21MS OUT 0MS 48000HZ PROBE 82.0% LIGHT REFUSED CAPPED');
    expect(line({ by: 'probe', reading: 0.3, tier: 'full' }, { device: 192000, refuse: true })).toBe('AUDIO PLAYBACK BASE 21MS OUT 0MS 192000HZ PROBE 30.0% FULL REFUSED');
  });

  it('says only the latency and rate of a context not made here', () => {
    expect(latencyLine(new (fakeContext().Context)({ latencyHint: 'playback' }), 'playback')).toBe('AUDIO PLAYBACK BASE 21MS OUT 0MS 48000HZ');
  });
});

describe('the music on a context of its own', () => {
  const made = (count: 'two' | 'one', choice: TierChoice, o: { device?: number; refuse?: boolean | number[]; makes?: number } = {}) => {
    const fake = fakeContext(o);
    const sound = makeAudioContexts('playback', choice, count, fake.Context)!;
    return { ...sound, fake };
  };

  it('makes two by default: the effects\' and the music\'s, each asked for the same latency and rate, both on the same tier', () => {
    for (const [choice, device, rate] of [
      [{ by: 'probe', reading: 0.322, tier: 'full' }, 48000, 48000],
      [{ by: 'probe', reading: 0.652, tier: 'light' }, 48000, LIGHT_RATE],
      [{ by: 'asked', tier: 'full' }, 192000, MAX_RATE],
      [{ by: 'asked', tier: 'light' }, 44100, LIGHT_RATE],
    ] as const) {
      const { effects, music, fake } = made('two', choice, { device });
      expect(music).not.toBeNull();
      expect([effects.sampleRate, music!.ctx.sampleRate]).toEqual([rate, rate]);
      expect(lightTier(music!.ctx)).toBe(lightTier(effects));
      expect(lightTier(effects)).toBe(choice.tier === 'light');
      // Every context asked for the same buffer; the ones made at the device's own rate to learn it are closed.
      expect(new Set(fake.made.map((m) => m.latencyHint))).toEqual(new Set(['playback']));
      expect(fake.open()).toBe(2);
      expect(musicPlace(effects)).toBe(music);
    }
  });

  it("plays the music into a gain of its own on its context (where mute and volume follow Phaser's), into that context's output", () => {
    const { music } = made('two', { by: 'asked', tier: 'full' });
    expect((music!.out as unknown as { to: unknown }).to).toBe(music!.ctx.destination);
  });

  it('makes one by ?contexts=one: the music on the effects\' context, as before', () => {
    const { effects, music, fake } = made('one', { by: 'probe', reading: 0.322, tier: 'full' });
    expect(music).toBeNull();
    expect(musicPlace(effects)).toBeNull();
    expect(fake.open()).toBe(1);
  });

  it('makes one where the browser will not make a second, silently', () => {
    // The lighter sound's effects take two: one at the device's own rate to learn it, then one at 32 kHz.
    const { effects, music, fake } = made('two', { by: 'probe', reading: 0.652, tier: 'light' }, { makes: 2 });
    expect([music, musicPlace(effects), effects.sampleRate, lightTier(effects), fake.open()]).toEqual([null, null, LIGHT_RATE, true, 1]);
  });

  it('gives the music back to the effects\' context when its own will not start, and closes its own', () => {
    const { effects, music, fake } = made('two', { by: 'asked', tier: 'full' });
    shareMusic(effects);
    expect([musicPlace(effects), fake.open()]).toEqual([null, 1]);
    expect(music!.ctx).toBeDefined();
    expect(soundFacts(effects)!.music).toEqual({ shared: 'silent' });
  });

  it("hands the performance report the music's own rate and buffer, or why it shares", () => {
    const two = made('two', { by: 'probe', reading: 0.3, tier: 'full' }, { device: 96000 });
    expect(soundFacts(two.effects)!.music).toEqual({ rate: 48000, asked: 48000, base: 0.021, output: 0 });
    expect(soundFacts(made('two', { by: 'asked', tier: 'full' }).effects)!.music).toEqual({ rate: 48000, base: 0.021, output: 0 });
    expect(soundFacts(made('one', { by: 'asked', tier: 'full' }).effects)!.music).toEqual({ shared: 'asked' });
    expect(soundFacts(made('two', { by: 'asked', tier: 'full' }, { makes: 1 }).effects)!.music).toEqual({ shared: 'unmade' });
    // The sound check's, made alone: nothing said of the music.
    expect(soundFacts(makeAudioContext('playback', { by: 'asked', tier: 'full' }, fakeContext().Context)!)).not.toHaveProperty('music');
  });

  it('keeps the least, most, first, and last of a reading over a stretch', () => {
    const s = [0.004, 0.002, 0.007, 0.005].reduce<ReturnType<typeof spread> | undefined>((acc, x) => spread(acc, x), undefined);
    expect(s).toEqual({ first: 0.004, last: 0.005, min: 0.002, max: 0.007 });
  });
});

describe("the debug overlay's AUDIO lines", () => {
  const clock = { wall: 30, short: 0 };
  const quiet: SoundHealth['effects'] = { clock };
  const counted: SoundHealth['effects'] = { dropouts: { events: 3, seconds: 0.0124 }, clock: { wall: 30, short: 0.012 } };
  const loaded: SoundHealth['effects'] = { load: { mean: 0.124, peak: 0.61, late: 0 }, clock };
  const gap = { first: 0.0003, last: 0.0004, min: 0.0002, max: 0.0006 };

  it('for two: the effects\' line, the music\'s own with the gap between them, then what each says of its work', () => {
    const { effects } = makeAudioContexts('playback', { by: 'probe', reading: 0.322, tier: 'full' }, 'two', fakeContext().Context)!;
    expect(audioLines(effects, 'playback')).toEqual(['AUDIO FX PLAYBACK BASE 21MS OUT 0MS 48000HZ PROBE 32.2% FULL', 'AUDIO MUSIC OWN BASE 21MS OUT 0MS 48000HZ']);
    expect(audioLines(effects, 'playback', { effects: quiet, music: quiet, gap })).toEqual([
      'AUDIO FX PLAYBACK BASE 21MS OUT 0MS 48000HZ PROBE 32.2% FULL',
      'AUDIO MUSIC OWN BASE 21MS OUT 0MS 48000HZ GAP +0.4MS',
      'AUDIO FX CLOCK SHORT 0MS MUSIC CLOCK SHORT 0MS',
    ]);
    // A gap that rounds to nothing has no sign.
    expect(audioLines(effects, 'playback', { effects: quiet, music: quiet, gap: { ...gap, last: -0.00001 } })[1]).toBe('AUDIO MUSIC OWN BASE 21MS OUT 0MS 48000HZ GAP 0.0MS');
    // Where the browser counts its dropouts (Chrome's `playbackStats`), and where it gives its load (`renderCapacity`).
    expect(audioLines(effects, 'playback', { effects: counted, music: loaded, gap: { ...gap, last: -0.0021 } }).slice(1)).toEqual(['AUDIO MUSIC OWN BASE 21MS OUT 0MS 48000HZ GAP -2.1MS', 'AUDIO FX DROPS 3 12MS MUSIC CLOCK SHORT 0MS LOAD 12/61%']);
  });

  it("for two, each one's own refusal or cap", () => {
    const { effects } = makeAudioContexts('playback', { by: 'probe', reading: 0.82, tier: 'light' }, 'two', fakeContext({ device: 192000, refuse: [LIGHT_RATE] }).Context)!;
    expect(audioLines(effects, 'playback')).toEqual(['AUDIO FX PLAYBACK BASE 21MS OUT 0MS 48000HZ PROBE 82.0% LIGHT REFUSED CAPPED', 'AUDIO MUSIC OWN BASE 21MS OUT 0MS 48000HZ REFUSED CAPPED']);
  });

  it('for one by the param: the line as before, that the music shares it and why, and what it says of its work', () => {
    const { effects } = makeAudioContexts('playback', { by: 'probe', reading: 0.322, tier: 'full' }, 'one', fakeContext().Context)!;
    expect(audioLines(effects, 'playback')).toEqual(['AUDIO PLAYBACK BASE 21MS OUT 0MS 48000HZ PROBE 32.2% FULL', 'AUDIO MUSIC SHARED: ASKED']);
    expect(audioLines(effects, 'playback', { effects: counted, music: null })[2]).toBe('AUDIO DROPS 3 12MS');
  });

  it('for one by refusal: no second to be had, or a second that would not start', () => {
    const unmade = makeAudioContexts('playback', { by: 'asked', tier: 'full' }, 'two', fakeContext({ makes: 1 }).Context)!;
    expect(audioLines(unmade.effects, 'playback', { effects: quiet, music: null })).toEqual(['AUDIO PLAYBACK BASE 21MS OUT 0MS 48000HZ ASKED FULL', 'AUDIO MUSIC SHARED: NO SECOND CONTEXT', 'AUDIO CLOCK SHORT 0MS']);
    const silent = makeAudioContexts('playback', { by: 'asked', tier: 'full' }, 'two', fakeContext().Context)!;
    shareMusic(silent.effects);
    expect(audioLines(silent.effects, 'playback', { effects: loaded, music: null }).slice(1)).toEqual(['AUDIO MUSIC SHARED: SECOND WOULD NOT START', 'AUDIO CLOCK SHORT 0MS LOAD 12/61%']);
  });

  it('for a context not made here, its line alone', () => {
    expect(audioLines(new (fakeContext().Context)({ latencyHint: 'playback' }), 'playback', { effects: quiet, music: null })).toEqual(['AUDIO PLAYBACK BASE 21MS OUT 0MS 48000HZ']);
  });

  it("keeps every line within the overlay's width at the default resolution: 82 characters (576: a field of 21 tiles, less its margins)", () => {
    const worst = makeAudioContexts('interactive', { by: 'probe', reading: 0.822, tier: 'light' }, 'two', fakeContext({ device: 192000, refuse: [LIGHT_RATE] }).Context)!;
    for (const c of [worst.effects, musicPlace(worst.effects)!.ctx]) Object.assign(c, { baseLatency: 0.123, outputLatency: 0.234 });
    // More than a battle gives: both readings at once, a dropout a second for a quarter of an hour.
    const heavy: SoundHealth['effects'] = { dropouts: { events: 999, seconds: 9.999 }, load: { mean: 0.999, peak: 1.5, late: 0.5 }, clock };
    for (const line of audioLines(worst.effects, 'interactive', { effects: heavy, music: heavy, gap: { ...gap, last: -0.0123 } })) expect(line.length, line).toBeLessThanOrEqual(82);
  });
});
