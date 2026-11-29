import { describe, expect, it } from 'vitest';
import { seeded } from '../src/random.ts';
import { Voice, type VoiceKit } from '../src/voice.ts';
import { fake, fakeContext, fakeParam, type FakeNode } from './fakeAudio.ts';

type Colour = 'white' | 'pink' | 'brown' | 'crackle';

function setup(seed = 1, o: { pitch?: number; near?: number; width?: number; wide?: boolean } = {}) {
  const f = fakeContext();
  const buffer = (seconds: number) => f.ctx.createBuffer(1, 44100 * seconds, 44100);
  const kit: VoiceKit<Colour> = { ctx: f.ctx, random: seeded(seed), noise: { white: buffer(2), pink: buffer(2), brown: buffer(2), crackle: buffer(4) }, drive: new Float32Array(8) };
  const out = f.raw.createGain();
  const wide = o.wide === false ? null : f.raw.createGain();
  const made = f.nodes.length;
  const v = new Voice(kit, 10, out as unknown as AudioNode, { wide: wide as unknown as AudioNode | null, pitch: o.pitch, near: o.near, width: o.width });
  const fresh = (kind: string) => f.nodes.slice(made).filter((n) => n.kind === kind);
  return { f, kit, out, wide, v, fresh };
}

/** The nodes that feed `n`. */
const into = (all: FakeNode[], n: unknown) => all.filter((x) => x.to.includes(n as FakeNode));

describe('Voice', () => {
  it('makes a layer of noise: a looping source through its filter and its envelope, out', () => {
    const { f, kit, out, v, fresh } = setup(1);
    v.noise({ color: 'pink', type: 'bandpass', f: 500, peak: 2, attack: 0.002, decay: 0.3 });
    const [src] = fresh('source');
    const [filter] = fresh('biquad');
    const gain = filter!.to[0]!;
    expect(src!.buffer).toBe(kit.noise.pink);
    expect(src!.loop).toBe(true);
    expect(src!.to).toEqual([filter]);
    expect(filter!.type).toBe('bandpass');
    expect(fakeParam(filter!.Q).value).toBe(1);
    expect(fakeParam(filter!.frequency).calls).toEqual([['setValueAtTime', 500, 10]]);
    expect(gain.to).toEqual([out]);
    // The level: anchored at nothing, up to the peak, then falling 60 dB over the decay.
    expect(fakeParam(gain.gain).value).toBe(0);
    expect(fakeParam(gain.gain).calls).toEqual([
      ['setValueAtTime', 0, 10],
      ['linearRampToValueAtTime', 2, 10.002],
      ['setTargetAtTime', 0, 10.002, 0.3 / 6.9],
    ]);
    // Two rolls, in this order: how fast it plays (near 1), and where in the buffer it starts.
    const r = seeded(1);
    expect(fakeParam(src!.playbackRate).value).toBe(1 * (1 + (r() * 2 - 1) * 0.03));
    expect(src!.started).toEqual([[10, r() * 2]]);
    expect(src!.stopAt).toEqual([10.002 + 0.3 * 1.05]);
    expect(v.end).toBe(10.002 + 0.3 * 1.05);
    expect(f.nodes.filter((n) => n.kind === 'shaper')).toHaveLength(0);
  });

  it('is white, unfiltered, with a 1 ms attack, unless it says', () => {
    const { kit, v, fresh } = setup(2);
    v.noise({ peak: 1, decay: 0.1 });
    const [src] = fresh('source');
    expect(src!.buffer).toBe(kit.noise.white);
    expect(fresh('biquad')).toHaveLength(0);
    expect(fakeParam(src!.to[0]!.gain).calls[1]).toEqual(['linearRampToValueAtTime', 1, 10.001]);
  });

  it('starts a layer late by its delay, and remembers when the last one ends', () => {
    const { v, fresh } = setup(3);
    v.noise({ peak: 1, decay: 1 });
    v.noise({ peak: 1, attack: 0, decay: 0.5, delay: 2 });
    v.noise({ peak: 1, decay: 0.1 });
    expect((fresh('source')[1]!.started as number[][])[0]![0]).toBe(12);
    // No attack is quicker than half a millisecond.
    expect(v.end).toBe(12 + 0.0005 + 0.5 * 1.05);
  });

  it('glides a filter, and keeps every frequency within what the sample rate can carry', () => {
    const { f, v } = setup(4);
    const dest = f.raw.createGain();
    const lp = fake(v.filter({ f: 3000, f1: 200, glide: 0.4 }, 11, dest as unknown as AudioNode));
    expect(lp.type).toBe('lowpass');
    expect(fakeParam(lp.Q).value).toBe(0.7);
    expect(fakeParam(lp.frequency).calls).toEqual([['setValueAtTime', 3000, 11], ['exponentialRampToValueAtTime', 200, 11.4]]);
    expect(lp.to).toEqual([dest]);
    const high = fake(v.filter({ f: 90000, f1: 1 }, 11, dest as unknown as AudioNode));
    expect(fakeParam(high.frequency).calls).toEqual([['setValueAtTime', 44100 * 0.45, 11], ['exponentialRampToValueAtTime', 20, 11.2]]);
  });

  it('makes a layer of tone, gliding and filtered if asked, with no rolls', () => {
    const { kit, out, v, fresh } = setup(5);
    v.tone({ type: 'sawtooth', f: 100, f1: 40, glide: 0.25, peak: 0.5, decay: 0.4, filter: { f: 800 } });
    const [osc] = fresh('oscillator');
    expect(osc!.type).toBe('sawtooth');
    expect(fakeParam(osc!.frequency).calls).toEqual([['setValueAtTime', 100, 10], ['exponentialRampToValueAtTime', 40, 10.25]]);
    const [filter] = fresh('biquad');
    expect(osc!.to).toEqual([filter]);
    expect(filter!.to[0]!.to).toEqual([out]);
    expect(osc!.started).toEqual([10]);
    expect(osc!.stopAt).toEqual([10.001 + 0.4 * 1.05]);
    expect(kit.random()).toBe(seeded(5)());
    v.tone({ f: 50, peak: 1, decay: 0.1 });
    expect(fresh('oscillator')[1]!.type).toBe('sine');
  });

  it('scales every frequency and noise rate by the play\'s pitch', () => {
    const { v, fresh } = setup(6, { pitch: 1.5 });
    v.noise({ f: 1000, rate: 1, peak: 1, decay: 0.1, am: { f: 30, depth: 0.5 } });
    v.tone({ f: 200, f1: 100, peak: 1, decay: 0.1 });
    expect(fakeParam(fresh('source')[0]!.playbackRate).value).toBe(1.5);
    expect(fakeParam(fresh('biquad')[0]!.frequency).calls[0]).toEqual(['setValueAtTime', 1500, 10]);
    const [chop, osc] = fresh('oscillator');
    expect(fakeParam(chop!.frequency).value).toBe(45);
    expect(fakeParam(osc!.frequency).calls).toEqual([['setValueAtTime', 300, 10], ['exponentialRampToValueAtTime', 150, 10.2]]);
  });

  it('rings struck metal: a tone for each partial, each a little off by a roll, the higher ones quieter and shorter', () => {
    const { v, fresh } = setup(7);
    v.modes(100, [1, 2.08, 3.47], 0.3, 1.2, 0.05);
    const oscs = fresh('oscillator');
    expect(oscs).toHaveLength(3);
    const r = seeded(7);
    oscs.forEach((osc, i) => {
      expect(fakeParam(osc.frequency).calls[0]).toEqual(['setValueAtTime', 100 * [1, 2.08, 3.47][i]! * (1 + (r() * 2 - 1) * 0.015), 10.05]);
      const gain = osc.to[0]!;
      expect(fakeParam(gain.gain).calls[1]).toEqual(['linearRampToValueAtTime', (0.3 * 0.9) / (1 + i * 0.6), 10.05 + 0.0008]);
      expect(fakeParam(gain.gain).calls[2]![3]).toBe(1.2 / (1 + i * 0.45) / 6.9);
    });
  });

  it('leaves out a partial too high to sound, but still rolls for it', () => {
    const { kit, v, fresh } = setup(8);
    v.modes(9000, [1, 2, 3], 0.3, 1);
    expect(fresh('oscillator')).toHaveLength(2);
    const r = seeded(8);
    r(), r(), r();
    expect(kit.random()).toBe(r());
  });

  it('shares one soft-clipper between the layers sent to it', () => {
    const { kit, out, v, fresh } = setup(9);
    v.noise({ peak: 1, decay: 0.1, dest: v.driven });
    v.tone({ f: 60, peak: 1, decay: 0.1, dest: v.driven });
    const [shaper] = fresh('shaper');
    expect(fresh('shaper')).toHaveLength(1);
    expect(shaper!.curve).toBe(kit.drive);
    expect(shaper!.oversample).toBe('2x');
    const trim = shaper!.to[0]!;
    expect(fakeParam(trim.gain).value).toBe(0.8);
    expect(trim.to).toEqual([out]);
    expect(into(fresh('gain'), shaper)).toHaveLength(2);
  });

  it('spreads a wide layer: a second, unrelated copy added to one ear and taken from the other', () => {
    const { wide, out, v, fresh } = setup(10);
    v.noise({ color: 'brown', f: 300, peak: 1, decay: 0.5, wide: 0.7 });
    const sources = fresh('source');
    expect(sources).toHaveLength(2);
    // Its own rolls: another rate, another place in the buffer.
    expect((sources[1]!.started as number[][])[0]![1]).not.toBe((sources[0]!.started as number[][])[0]![1]);
    const [merger] = fresh('merger');
    expect(merger!.to).toEqual([wide]);
    const second = sources[1]!.to[0]!.to[0]!;
    expect(fakeParam(second.gain).calls[1]).toEqual(['linearRampToValueAtTime', 1 * 0.7 * 0.8, 10.001]);
    const side = second.to[0]!;
    const flip = side.to[1]!;
    expect(side.to[0]).toBe(merger);
    expect(fakeParam(flip.gain).value).toBe(-1);
    expect(flip.to).toEqual([merger]);
    // The first copy goes where it always did.
    expect(sources[0]!.to[0]!.to[0]!.to).toEqual([out]);
  });

  it('does not spread a far sound, a narrow mix, or a voice with nowhere wide to go: no second copy, no rolls for one', () => {
    for (const o of [{ near: 0.05 }, { width: 0 }, { wide: false }]) {
      const { kit, v, fresh } = setup(11, o);
      v.noise({ peak: 1, decay: 0.5, wide: 0.7 });
      expect(fresh('source')).toHaveLength(1);
      const r = seeded(11);
      r(), r();
      expect(kit.random()).toBe(r());
    }
  });

  it('chops a layer at a rate, or shakes it at random (rolled before the layer\'s own rolls)', () => {
    const { kit, v, fresh } = setup(12);
    v.tone({ f: 100, peak: 1, decay: 0.2, am: { f: 50, depth: 0.6 } });
    const [chop, osc] = fresh('oscillator');
    expect(chop!.type).toBe('square');
    const by = chop!.to[0]!;
    expect(fakeParam(by.gain).value).toBe(0.3);
    const shaken = osc!.to[0]!.to[0]!;
    expect(by.to).toEqual([shaken.gain]);
    expect(fakeParam(shaken.gain).value).toBe(0.7);
    expect(chop!.stopAt).toEqual(osc!.stopAt);

    v.noise({ peak: 1, decay: 0.2, rough: 0.6 });
    const [shaker, src] = fresh('source');
    expect(shaker!.buffer).toBe(kit.noise.brown);
    expect(fakeParam(shaker!.playbackRate).value).toBe(0.45);
    expect(fakeParam(shaker!.to[0]!.gain).value).toBe(0.6);
    const r = seeded(12);
    expect(shaker!.started).toEqual([[10, r()]]);
    expect(fakeParam(src!.playbackRate).value).toBe(1 + (r() * 2 - 1) * 0.03);
  });
});
