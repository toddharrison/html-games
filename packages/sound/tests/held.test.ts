import { describe, expect, it } from 'vitest';
import { Drift, Gusts, Layer, Loop } from '../src/held.ts';
import { seeded } from '../src/random.ts';
import { fake, fakeContext, fakeParam } from './fakeAudio.ts';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

describe('Drift', () => {
  it("wanders exactly as Snowline's did", () => {
    // As the game made it (platform/synth.ts `Drift`, at d13f845).
    const reference = (random: () => number, lo: number, hi: number, every: [number, number], ease: number) => {
      const rand = (a: number, b: number) => a + random() * (b - a);
      let v = rand(lo, hi);
      let target = v;
      let next = 0;
      return (now: number, dt: number) => {
        if (now >= next) {
          target = rand(lo, hi);
          next = now + rand(every[0], every[1]);
        }
        v += (target - v) * clamp(dt / ease, 0, 1);
        return v;
      };
    };
    const want = reference(seeded(1), 0.03, 1, [3, 10], 2.2);
    const d = new Drift(seeded(1), 0.03, 1, [3, 10], 2.2);
    for (let now = 0; now < 60; now += 1 / 30) {
      expect(d.step(now, 1 / 30)).toBe(want(now, 1 / 30));
      expect(d.v).toBeGreaterThanOrEqual(0.03);
      expect(d.v).toBeLessThanOrEqual(1);
    }
  });

  it('heads for each new target over its ease, never jumping', () => {
    const d = new Drift(seeded(2), 0, 1, [1, 2], 0.5);
    let last = d.v;
    for (let now = 0; now < 30; now += 0.01) {
      const v = d.step(now, 0.01);
      expect(Math.abs(v - last)).toBeLessThanOrEqual(0.02 + 1e-9);
      last = v;
    }
  });
});

describe('Gusts', () => {
  it("blows exactly as Snowline's did: a swell, flurries on it, and buffeting", () => {
    const random = seeded(3);
    const swell = new Drift(random, 0.03, 1, [3, 10], 2.2);
    const flurry = new Drift(random, 0, 1, [0.5, 2.2], 0.5);
    const buffet = new Drift(random, 0.6, 1, [0.08, 0.4], 0.1);
    const g = new Gusts(seeded(3));
    for (let now = 0; now < 30; now += 1 / 30) {
      const want = swell.step(now, 1 / 30) * (0.35 + 0.65 * flurry.step(now, 1 / 30)) * buffet.step(now, 1 / 30);
      const got = g.step(now, 1 / 30);
      expect(got).toBe(want);
      expect(got).toBeGreaterThanOrEqual(0);
      expect(got).toBeLessThanOrEqual(1);
    }
  });
});

describe('Loop', () => {
  const buffer = (seconds: number) => fakeContext().ctx.createBuffer(2, 44100 * seconds, 44100);

  it('starts somewhere in the buffer, by a roll, as a looping source at its rate', () => {
    const f = fakeContext();
    f.raw.currentTime = 4;
    const buf = buffer(7);
    const loop = new Loop(f.ctx, buf, seeded(4), 1.2);
    const live = loop.start();
    const src = fake(live.node);
    expect(src.buffer).toBe(buf);
    expect(src.loop).toBe(true);
    expect(fakeParam(src.playbackRate).value).toBe(1.2);
    expect(src.started).toEqual([[4, seeded(4)() * 6.5]]);
  });

  it('started again later, picks up where it would have been by then', () => {
    const f = fakeContext();
    f.raw.currentTime = 4;
    const loop = new Loop(f.ctx, buffer(7), () => 0.5, 2);
    loop.start().stop();
    f.raw.currentTime = 5.5;
    const [when, offset] = (fake(loop.start().node).started as number[][])[0]!;
    expect(when).toBe(5.5);
    // 3.25 s in, plus 1.5 s at twice the speed.
    expect(offset).toBeCloseTo(6.25, 9);
    f.raw.currentTime = 6;
    expect((fake(loop.start().node).started as number[][])[0]![1]).toBeCloseTo(0.25, 9);
  });

  it('stopping it stops the source and lets it go', () => {
    const f = fakeContext();
    const loop = new Loop(f.ctx, buffer(3), seeded(5));
    const live = loop.start();
    const gain = f.raw.createGain();
    (live.node as unknown as { connect(n: unknown): void }).connect(gain);
    live.stop();
    expect(fake(live.node).stopped).toBe(1);
    expect(fake(live.node).to).toEqual([]);
  });

  it('can be played faster or slower: the source that is playing eases to it, and the next one starts at it', () => {
    const f = fakeContext();
    f.raw.currentTime = 1;
    const loop = new Loop(f.ctx, buffer(3), seeded(6));
    const live = loop.start();
    loop.tune(0.7, 0.5, live);
    expect(fakeParam(fake(live.node).playbackRate).calls).toEqual([['setTargetAtTime', 0.7, 1, 0.5]]);
    loop.tune(0.6, 0.5, null);
    expect(fakeParam(fake(loop.start().node).playbackRate).value).toBe(0.6);
  });
});

describe('Layer', () => {
  const setup = (rests = true) => {
    const f = fakeContext();
    const out = f.raw.createGain();
    const verb = f.raw.createGain();
    const filter = f.raw.createBiquadFilter();
    const made: { node: unknown; stop(): void; stopped: boolean }[] = [];
    const make = () => {
      const live = { node: f.raw.createBufferSource(), stopped: false, stop: () => void (live.stopped = true) };
      made.push(live);
      return live as unknown as { node: AudioNode; stop(): void };
    };
    const layer = new Layer(f.ctx, out as unknown as AudioNode, make, { filters: [filter as unknown as BiquadFilterNode], pan: -0.3, sends: [{ to: verb as unknown as AudioNode, level: 0.2 }], rests });
    return { f, out, verb, filter, made, layer };
  };

  it('is a source through its filters into a level and a pan, with its sends', () => {
    const { out, verb, filter, layer } = setup(false);
    expect(fake(layer.live!.node).to).toEqual([filter]);
    expect(fake(filter).to).toEqual([layer.gain]);
    expect(fakeParam(layer.gain.gain).value).toBe(0);
    expect(fake(layer.gain).to).toEqual([layer.pan]);
    expect(fakeParam(layer.pan.pan).value).toBe(-0.3);
    expect(fake(layer.pan).to[0]).toBe(out);
    expect(fake(fake(layer.pan).to[1]).to).toEqual([verb]);
  });

  it('makes its source at once (so its rolls are rolled where they always were), and is born resting', () => {
    const { made, layer } = setup();
    expect(made).toHaveLength(1);
    expect(made[0]!.stopped).toBe(true);
    expect(layer.live).toBeNull();
  });

  it('wakes when it is asked to sound, and stays awake while it does', () => {
    const { f, made, filter, layer } = setup();
    f.raw.currentTime = 2;
    layer.set(0.5, 0.3);
    expect(made).toHaveLength(2);
    expect(layer.live).toBe(made[1]);
    expect(fake(layer.live!.node).to).toEqual([filter]);
    expect(fakeParam(layer.gain.gain).calls).toEqual([['setTargetAtTime', 0.5, 2, 0.3]]);
    for (let t = 2; t < 30; t += 0.1) {
      f.raw.currentTime = t;
      layer.set(0.5, 0.3);
    }
    expect(made).toHaveLength(2);
    expect(made[1]!.stopped).toBe(false);
  });

  it('rests only once its fade to nothing is done, and wakes again when asked', () => {
    const { f, made, layer } = setup();
    layer.set(0.5, 0.3);
    f.raw.currentTime = 1;
    layer.set(0, 0.5);
    // Five seconds to fade (ten time constants): still there just before.
    f.raw.currentTime = 5.9;
    layer.set(0, 0.5);
    expect(layer.live).not.toBeNull();
    f.raw.currentTime = 6.01;
    layer.set(0, 0.5);
    expect(layer.live).toBeNull();
    expect(made[1]!.stopped).toBe(true);
    layer.set(0.2, 0.5);
    expect(made).toHaveLength(3);
    expect(layer.live).toBe(made[2]);
  });

  it('starts its fade again if it sounded in between', () => {
    const { f, layer } = setup();
    layer.set(0.5, 0.5);
    f.raw.currentTime = 1;
    layer.set(0, 0.5);
    f.raw.currentTime = 4;
    layer.set(0.3, 0.5);
    f.raw.currentTime = 5;
    layer.set(0, 0.5);
    f.raw.currentTime = 9;
    layer.set(0, 0.5);
    expect(layer.live).not.toBeNull();
    f.raw.currentTime = 10.1;
    layer.set(0, 0.5);
    expect(layer.live).toBeNull();
  });

  it('never rests when told not to', () => {
    const { f, made, layer } = setup(false);
    expect(layer.live).toBe(made[0]);
    for (let t = 0; t < 60; t += 1) {
      f.raw.currentTime = t;
      layer.set(0, 0.5);
    }
    expect(made).toHaveLength(1);
    expect(made[0]!.stopped).toBe(false);
  });

  it('holds what is below nothing at nothing, and eases its pan and its filters', () => {
    const { f, filter, layer } = setup(false);
    f.raw.currentTime = 3;
    layer.set(-0.2);
    expect(fakeParam(layer.gain.gain).calls).toEqual([['setTargetAtTime', 0, 3, 0.5]]);
    layer.panTo(4);
    expect(fakeParam(layer.pan.pan).calls).toEqual([['setTargetAtTime', 1, 3, 0.6]]);
    layer.tune(0, 900);
    layer.tune(0, 700, 0.8, 5);
    layer.tune(3, 100);
    expect(fakeParam(fake(filter).frequency).calls).toEqual([['setTargetAtTime', 900, 3, 0.4], ['setTargetAtTime', 700, 5, 0.8]]);
  });
});
