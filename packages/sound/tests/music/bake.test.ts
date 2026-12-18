import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dice, seeded } from '../../src/random.ts';
import { Bake, type BakeNote, type BakeOptions } from '../../src/music/bake.ts';
import type { Instrument } from '../../src/music/engine.ts';
import { fake, fakeContext } from '../fakeAudio.ts';

/** A buffer that keeps its samples, with what a take needs of one. */
function buffer(channels: number, length: number, sampleRate: number) {
  const data = Array.from({ length: channels }, () => new Float32Array(length));
  return {
    numberOfChannels: channels,
    length,
    sampleRate,
    duration: length / sampleRate,
    getChannelData: (c: number) => data[c]!,
    copyToChannel: (x: Float32Array, c: number) => data[c]!.set(x),
  };
}

/**
 * An offline context with no sound engine: its render is a buffer whose first `sounding` frames hold the
 * first roll the note made (so a take can be told by its dice), then silence. `fail` makes it refuse;
 * `spread`: the right side is quieter than the left (an instrument that sits to one side).
 */
const offline = { sounding: 100, fail: false, made: 0, spread: false };
class FakeOffline {
  readonly length: number;
  readonly sampleRate: number;
  readonly marks: number[] = [];
  constructor(_channels: number, length: number, rate: number) {
    const { createBuffer: _, ...raw } = fakeContext(rate).raw;
    Object.assign(this, raw);
    this.length = length;
    this.sampleRate = rate;
    offline.made++;
  }
  createBuffer(channels: number, length: number, rate: number) {
    return buffer(channels, length, rate);
  }
  startRendering() {
    if (offline.fail) return Promise.reject(new Error('no audio here'));
    const out = buffer(2, this.length, this.sampleRate);
    for (let c = 0; c < 2; c++) out.getChannelData(c).fill((this.marks[0] ?? 1) * (offline.spread && c ? 0.5 : 1), 0, offline.sounding);
    return Promise.resolve(out);
  }
}

beforeEach(() => {
  offline.sounding = 100;
  offline.fail = false;
  offline.made = 0;
  offline.spread = false;
  vi.stubGlobal('OfflineAudioContext', FakeOffline);
});
afterEach(() => vi.unstubAllGlobals());

const roll = dice();
/** The table the instrument reads, as a game's would be. */
const PATCH = { decay: 0.2 };
/** Each live note it played (into a context of the game's, not a bake's), and each note it was asked for at all. */
let live: number[] = [];
const instrument: Instrument = (ctx, out, shot) => {
  const mark = roll();
  if (ctx instanceof FakeOffline) ctx.marks.push(mark + 1);
  else live.push(shot.t);
  const o = ctx.createOscillator();
  o.connect(out);
  o.start(shot.t);
  o.stop(shot.t + PATCH.decay);
};

const NOTES: BakeNote[] = [
  { f: 110, dyn: 1, vel: 0.8 },
  { f: 110, dyn: 0.4, vel: 0.32 },
  { f: 220, dyn: 1, vel: 0.8 },
];
const options = (o: Partial<BakeOptions> = {}): BakeOptions => ({ takes: 3, ring: 0.3, numbers: () => PATCH, dice: roll, seed: 5, reach: 0.06, rest: 0, ...o });
const RATE = 44100;
const shot = (f: number, dyn: number, vel: number, t = 1) => ({ f, t, dur: 0.5, vel, dyn });

/** Plays a note on a fresh live context: the buffer it played and the level it scaled it to, or null if it played live. */
function play(bake: Bake, f: number, dyn: number, vel: number, rate = RATE) {
  const { ctx, nodes } = fakeContext(rate);
  bake.instrument(ctx, ctx.destination, shot(f, dyn, vel));
  const source = nodes.find((n) => n.kind === 'source');
  if (!source) return null;
  const level = fake(source.to[0]);
  return { buffer: source.buffer as ReturnType<typeof buffer>, scale: (level.gain as { value: number }).value, started: source.started, to: level.to[0] };
}

describe('Bake', () => {
  beforeEach(() => {
    live = [];
    PATCH.decay = 0.2;
  });

  it('plays a note live until its takes are ready, and from its takes after', async () => {
    const bake = new Bake(instrument, NOTES, options());
    expect(play(bake, 110, 1, 0.8)).toBeNull();
    expect(live).toEqual([1]);
    expect(bake.status.state).toBe('pending');
    await bake.start(RATE);
    const p = play(bake, 110, 1, 0.8)!;
    expect(live).toEqual([1]);
    // At the note's own moment, into the channel it was given, at its level.
    expect(p.started).toEqual([[1, 0]]);
    expect(p.scale).toBe(1);
    expect(p.to?.kind).toBe('destination');
    expect(bake.status.state).toBe('ready');
  });

  it('is ready note by note: a note whose takes are made plays them while the rest are still live', async () => {
    let release!: () => void;
    const held = new Promise<void>((go) => (release = go));
    let renders = 0;
    const was = FakeOffline.prototype.startRendering;
    vi.spyOn(FakeOffline.prototype, 'startRendering').mockImplementation(function (this: FakeOffline) {
      // The fourth take (the second note's first) waits.
      return ++renders === 4 ? held.then(() => was.call(this)) : was.call(this);
    });
    const bake = new Bake(instrument, NOTES, options());
    const done = bake.start(RATE);
    await vi.waitFor(() => expect(bake.status.baked).toBe(1));
    expect(play(bake, 110, 1, 0.8)).not.toBeNull();
    expect(play(bake, 110, 0.4, 0.32)).toBeNull();
    expect(play(bake, 220, 1, 0.8)).toBeNull();
    release();
    await done;
    expect(play(bake, 110, 0.4, 0.32)).not.toBeNull();
    expect(play(bake, 220, 1, 0.8)).not.toBeNull();
  });

  it('makes each take from its own seed, and never plays the same take twice running for a note', async () => {
    const bake = new Bake(instrument, NOTES, options());
    await bake.start(RATE);
    // Three takes of the first note, each its own sound.
    const firsts = new Set<number>();
    const order: number[] = [];
    for (let i = 0; i < 300; i++) {
      const p = play(bake, 110, 1, 0.8)!;
      const mark = p.buffer.getChannelData(0)[0]!;
      firsts.add(mark);
      order.push(mark);
    }
    expect(firsts.size).toBe(3);
    for (let i = 1; i < order.length; i++) expect(order[i]).not.toBe(order[i - 1]);
    // Another note's last take is its own: it doesn't hold the first note back.
    expect(play(bake, 220, 1, 0.8)).not.toBeNull();
  });

  it('scales a take to a touched level within its reach, and plays live beyond it', async () => {
    const bake = new Bake(instrument, NOTES, options());
    await bake.start(RATE);
    expect(play(bake, 110, 1, 0.8 * 1.06)!.scale).toBeCloseTo(1.06, 9);
    expect(play(bake, 110, 1, 0.8 * 0.94)!.scale).toBeCloseTo(0.94, 9);
    expect(play(bake, 110, 1, 0.8 * 1.2)).toBeNull();
    // A pitch or a dynamic it wasn't asked for, or another context's rate, plays live.
    expect(play(bake, 330, 1, 0.8)).toBeNull();
    expect(play(bake, 110, 0.7, 0.56)).toBeNull();
    expect(play(bake, 110, 1, 0.8, 32000)).toBeNull();
  });

  it('rolls each take with the seed it says, and leaves the dice as they were', async () => {
    let fromBefore = 0;
    roll.use(() => (fromBefore++, 0.5));
    try {
      const bake = new Bake(instrument, NOTES, options({ seed: 9 }));
      await bake.start(RATE);
      expect(fromBefore).toBe(0);
      // The second note's takes are the fourth to sixth seeds.
      const marks = new Set(Array.from({ length: 6 }, () => play(bake, 110, 0.4, 0.32)!.buffer.getChannelData(0)[0]));
      expect(marks).toEqual(new Set([12, 13, 14].map((s) => seeded(s)() + 1).map((m) => Math.fround(m))));
    } finally {
      roll.use(null);
    }
  });

  it('plays live throughout when the bake fails', async () => {
    offline.fail = true;
    const bake = new Bake(instrument, NOTES, options());
    await bake.start(RATE);
    expect(bake.status.state).toBe('failed');
    expect(bake.status.error).toBe('no audio here');
    expect(play(bake, 110, 1, 0.8)).toBeNull();
    expect(bake.status.bytes).toBe(0);
  });

  it("fails a bake whose take is still sounding at the end of its ring (it wouldn't be the whole note)", async () => {
    offline.sounding = Math.ceil(0.3 * RATE);
    const bake = new Bake(instrument, NOTES, options());
    await bake.start(RATE);
    expect(bake.status.state).toBe('failed');
    expect(play(bake, 110, 1, 0.8)).toBeNull();
  });

  it('never plays an old take once one of the numbers it was made from has changed', async () => {
    const bake = new Bake(instrument, NOTES, options());
    await bake.start(RATE);
    expect(play(bake, 110, 1, 0.8)).not.toBeNull();
    PATCH.decay = 0.25;
    expect(play(bake, 110, 1, 0.8)).toBeNull();
    expect(bake.status.state).toBe('stale');
    // Put back, it is still live: the takes were let go.
    PATCH.decay = 0.2;
    expect(play(bake, 110, 1, 0.8)).toBeNull();
  });

  it('says how many notes and takes it made, the memory they hold, and how long it took', async () => {
    const bake = new Bake(instrument, [...NOTES, NOTES[0]!], options());
    expect(bake.status).toMatchObject({ state: 'pending', notes: 3, baked: 0, takes: 0, bytes: 0, ms: 0 });
    await bake.start(RATE);
    expect(offline.made).toBe(9);
    // Each take cut at the end of its ring: 100 frames, four bytes a sample, and one channel (both sides were the same).
    expect(bake.status).toMatchObject({ state: 'ready', notes: 3, baked: 3, takes: 9, bytes: 9 * 100 * 4 });
    expect(bake.status.ms).toBeGreaterThanOrEqual(0);
  });

  it('keeps both sides of a take whose sides differ', async () => {
    offline.spread = true;
    const bake = new Bake(instrument, NOTES, options());
    await bake.start(RATE);
    expect(bake.status).toMatchObject({ state: 'ready', takes: 9, bytes: 9 * 100 * 2 * 4 });
  });

  it('rests between takes unless told not to', async () => {
    const timer = vi.spyOn(globalThis, 'setTimeout');
    await new Bake(instrument, NOTES, options({ rest: undefined })).start(RATE);
    expect(timer).toHaveBeenCalledTimes(9);
    timer.mockClear();
    await new Bake(instrument, NOTES, options({ rest: 0 })).start(RATE);
    expect(timer).not.toHaveBeenCalled();
  });

  it('makes no more takes once stopped', async () => {
    const bake = new Bake(instrument, NOTES, options());
    bake.stop();
    await bake.start(RATE);
    expect(offline.made).toBe(0);
    expect(bake.status.state).toBe('pending');
    expect(play(bake, 110, 1, 0.8)).toBeNull();
  });

  it('names no game and no voice', () => {
    const source = readFileSync(new URL('../../src/music/bake.ts', import.meta.url), 'utf8').toLowerCase();
    for (const word of ['behemoth', 'snowline', 'legno', 'strings', 'brass', 'timpani']) expect(source).not.toContain(word);
  });
});
