import { describe, expect, it } from 'vitest';
import { channel } from '../src/place.ts';
import { fake, fakeContext, fakeParam } from './fakeAudio.ts';

describe('channel', () => {
  it('is only a pan into the bus when that is all that is asked', () => {
    const f = fakeContext();
    const out = f.raw.createGain();
    const made = f.nodes.length;
    const ch = channel(f.ctx, out as unknown as AudioNode, { pan: -0.4 });
    expect(f.nodes.length - made).toBe(1);
    expect(ch.input).toBe(ch.pan);
    expect(ch.level).toBeNull();
    expect(ch.filter).toBeNull();
    expect(ch.wide).toBeNull();
    expect(ch.sends).toEqual([]);
    expect(fakeParam(ch.pan.pan).value).toBe(-0.4);
    expect(fake(ch.pan).to).toEqual([out]);
  });

  it('runs level, then the distance low-pass, then the pan', () => {
    const f = fakeContext();
    const out = f.raw.createGain();
    const ch = channel(f.ctx, out as unknown as AudioNode, { level: 0.7, cutoff: 5000, q: 0.7, pan: 0.2 });
    expect(ch.input).toBe(ch.level);
    expect(fakeParam(ch.level!.gain).value).toBe(0.7);
    expect(fake(ch.level).to).toEqual([ch.filter]);
    expect(fake(ch.filter).type).toBe('lowpass');
    expect(fakeParam(ch.filter!.frequency).value).toBe(5000);
    expect(fakeParam(ch.filter!.Q).value).toBe(0.7);
    expect(fake(ch.filter).to).toEqual([ch.pan]);
    expect(fake(ch.pan).to).toEqual([out]);
  });

  it("leaves the filter's Q as the browser makes it unless told", () => {
    const f = fakeContext();
    const ch = channel(f.ctx, f.raw.createGain() as unknown as AudioNode, { cutoff: 900, pan: 0 });
    expect(ch.input).toBe(ch.filter);
    expect(fakeParam(ch.filter!.Q).value).toBe(1);
  });

  it('sends from after the pan, or from before it, each through its own gain', () => {
    const f = fakeContext();
    const out = f.raw.createGain();
    const reverb = f.raw.createGain();
    const cab = f.raw.createGain();
    const ch = channel(f.ctx, out as unknown as AudioNode, {
      level: 1,
      cutoff: 8000,
      pan: 0,
      sends: [
        { to: reverb as unknown as AudioNode, level: 0.3 },
        { to: cab as unknown as AudioNode, level: 0.2, beforePan: true },
      ],
    });
    expect(ch.sends).toHaveLength(2);
    expect(fakeParam(ch.sends[0]!.gain).value).toBe(0.3);
    expect(fake(ch.sends[0]).to).toEqual([reverb]);
    expect(fake(ch.sends[1]).to).toEqual([cab]);
    // The pan feeds the bus first, then the send taken after it; the filter feeds the pan, then the send taken before it.
    expect(fake(ch.pan).to).toEqual([out, ch.sends[0]]);
    expect(fake(ch.filter).to).toEqual([ch.pan, ch.sends[1]]);
  });

  it('has a second way in that skips the pan, for what spreads across both ears', () => {
    const f = fakeContext();
    const out = f.raw.createGain();
    const ch = channel(f.ctx, out as unknown as AudioNode, { level: 0.5, pan: 1, wide: true });
    expect(fakeParam(ch.wide!.gain).value).toBe(0.5);
    expect(fake(ch.wide).to).toEqual([out]);
  });

  it('lets go of everything it made', () => {
    const f = fakeContext();
    const out = f.raw.createGain();
    const reverb = f.raw.createGain();
    const made = f.nodes.length;
    const ch = channel(f.ctx, out as unknown as AudioNode, { level: 1, cutoff: 8000, pan: 0, wide: true, sends: [{ to: reverb as unknown as AudioNode, level: 0.3 }] });
    ch.release();
    for (const n of f.nodes.slice(made)) expect(n.to).toEqual([]);
  });

  it('can be moved after it is made, smoothly', () => {
    const f = fakeContext();
    f.raw.currentTime = 2;
    const ch = channel(f.ctx, f.raw.createGain() as unknown as AudioNode, { level: 1, cutoff: 8000, pan: 0 });
    ch.move({ level: 0.5, cutoff: 2000, pan: -1 }, 0.03);
    expect(fakeParam(ch.level!.gain).calls).toEqual([['setTargetAtTime', 0.5, 2, 0.03]]);
    expect(fakeParam(ch.filter!.frequency).calls).toEqual([['setTargetAtTime', 2000, 2, 0.03]]);
    expect(fakeParam(ch.pan.pan).calls).toEqual([['setTargetAtTime', -1, 2, 0.03]]);
    // Only what's given moves.
    ch.move({ pan: 1 }, 0.1);
    expect(fakeParam(ch.level!.gain).calls).toHaveLength(1);
    expect(fakeParam(ch.pan.pan).calls).toHaveLength(2);
  });
});
