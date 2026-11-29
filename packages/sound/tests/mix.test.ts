import { describe, expect, it } from 'vitest';
import { bus, master } from '../src/mix.ts';
import { fake, fakeContext, fakeParam } from './fakeAudio.ts';

describe('master', () => {
  it('is a level, a limiter, and a trim, into where the sound goes', () => {
    const f = fakeContext();
    const m = master(f.ctx, f.ctx.destination, { level: 0.8, trim: 0.9, limiter: { threshold: -16, knee: 8, ratio: 5, attack: 0.004, release: 0.25 } });
    expect(fakeParam(m.input.gain).value).toBe(0.8);
    expect(fake(m.input).to).toEqual([m.limiter]);
    expect(fake(m.limiter).to).toEqual([m.output]);
    expect(fake(m.output).to).toEqual([f.destination]);
    expect(fakeParam(m.output.gain).value).toBe(0.9);
    const l = m.limiter;
    expect([l.threshold, l.knee, l.ratio, l.attack, l.release].map((p) => fakeParam(p).value)).toEqual([-16, 8, 5, 0.004, 0.25]);
  });

  it("leaves the limiter's attack and release as the browser makes them unless told, and the levels at 1", () => {
    const f = fakeContext();
    const m = master(f.ctx, f.ctx.destination, { limiter: { threshold: -10, knee: 8, ratio: 4 } });
    expect([m.limiter.attack, m.limiter.release].map((p) => fakeParam(p).value)).toEqual([0.003, 0.25]);
    expect(fakeParam(m.input.gain).value).toBe(1);
    expect(fakeParam(m.output.gain).value).toBe(1);
  });

  it('fades smoothly', () => {
    const f = fakeContext();
    f.raw.currentTime = 3;
    const m = master(f.ctx, f.ctx.destination, { limiter: { threshold: -10, knee: 8, ratio: 4 } });
    m.fade(0, 0.1);
    expect(fakeParam(m.input.gain).calls).toEqual([['setTargetAtTime', 0, 3, 0.1]]);
  });
});

describe('bus', () => {
  it('is a layer of the mix: what goes straight out and what goes to the reverb follow one level', () => {
    const f = fakeContext();
    const to = f.raw.createGain();
    const reverb = f.raw.createGain();
    const b = bus(f.ctx, { to: to as unknown as AudioNode, reverb: reverb as unknown as AudioNode, level: 0.6 });
    expect(fake(b.out).to).toEqual([to]);
    expect(fake(b.send).to).toEqual([reverb]);
    expect(fakeParam(b.out.gain).value).toBe(0.6);
    expect(fakeParam(b.send!.gain).value).toBe(0.6);
    f.raw.currentTime = 1;
    b.set(0.2, 0.1);
    expect(fakeParam(b.out.gain).calls).toEqual([['setTargetAtTime', 0.2, 1, 0.1]]);
    expect(fakeParam(b.send!.gain).calls).toEqual([['setTargetAtTime', 0.2, 1, 0.1]]);
  });

  it('has no send when there is no reverb to send to', () => {
    const f = fakeContext();
    const b = bus(f.ctx, { to: f.raw.createGain() as unknown as AudioNode });
    expect(b.send).toBeNull();
    expect(fakeParam(b.out.gain).value).toBe(1);
    b.set(0.5);
    expect(fakeParam(b.out.gain).calls).toHaveLength(1);
  });
});
