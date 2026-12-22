import { describe, expect, it } from 'vitest';
import { MusicEngine, SEAM, type Band, type Shot } from '../../src/music/engine.ts';
import { echo, ensemble, eq } from '../../src/music/inserts.ts';
import { hz } from '../../src/music/patch.ts';
import type { NoteEvent } from '../../src/music/director.ts';
import { fake, fakeContext, fakeParam } from '../fakeAudio.ts';
import type { TestVoice } from './piece.ts';

const VOICES: TestVoice[] = ['drum', 'strings', 'brass', 'cymbal', 'choir'];

/** A band whose instruments only write down what they were asked to play. */
function band(o: Partial<Band<TestVoice>> = {}) {
  const played: { voice: TestVoice; out: unknown; note: Shot }[] = [];
  const seat = { level: 0.5, pan: 0, wet: 0.5, loose: 0.01 };
  const b: Band<TestVoice> = {
    level: 0.34,
    seats: { drum: { ...seat, loose: 0 }, strings: { ...seat, insert: ensemble(0.6) }, brass: { ...seat, insert: eq(['peaking', 1250, 4, 1.4]) }, cymbal: seat, choir: { ...seat, insert: ensemble(0.5) } },
    instruments: Object.fromEntries(VOICES.map((voice) => [voice, (_ctx: BaseAudioContext, out: AudioNode, note: Shot) => void played.push({ voice, out, note })])) as Band<TestVoice>['instruments'],
    random: () => 0.5,
    ...o,
  };
  return { band: b, played };
}

const note = (voice: TestVoice, beat: number, o: Partial<NoteEvent<TestVoice>> = {}): NoteEvent<TestVoice> => ({ voice, beat, dur: 1, pitch: 69, vel: 0.5, dyn: 0.7, track: voice, ...o });
const count = (nodes: { kind: string }[], kind: string) => nodes.filter((n) => n.kind === kind).length;

describe('MusicEngine', () => {
  it('gives every voice of the band a channel, unless told which will play', () => {
    const all = fakeContext();
    new MusicEngine(all.ctx, all.ctx.destination, band().band);
    // Two ensembles, three swept delay lines each.
    expect(count(all.nodes, 'delay')).toBe(6);
    expect(count(all.nodes, 'panner')).toBe(5 + 6);

    const some = fakeContext();
    new MusicEngine(some.ctx, some.ctx.destination, band().band, ['drum', 'strings']);
    expect(count(some.nodes, 'delay')).toBe(3);
    expect(count(some.nodes, 'panner')).toBe(2 + 3);
  });

  it('holds each channel at two channels, whatever a voice plays into it', () => {
    const { ctx } = fakeContext();
    const { band: b, played } = band();
    const engine = new MusicEngine(ctx, ctx.destination, b);
    engine.playBar([note('drum', 0)], 0, 0.5);
    expect(fake(played[0]!.out)).toMatchObject({ kind: 'gain', channelCount: 2, channelCountMode: 'explicit' });
    expect(fakeParam(fake(played[0]!.out).gain).value).toBe(0.5);
  });

  it('builds only what the band asks for: no hall, low cut, or glue unless given', () => {
    const dry = fakeContext();
    new MusicEngine(dry.ctx, dry.ctx.destination, band().band, ['drum']);
    expect(count(dry.nodes, 'convolver') + count(dry.nodes, 'compressor') + count(dry.nodes, 'biquad')).toBe(0);

    const full = fakeContext();
    const impulse = full.ctx.createBuffer(2, 100, 44100);
    new MusicEngine(full.ctx, full.ctx.destination, band({ hall: { impulse: () => impulse, wet: 0.5 }, lowCut: 90, glue: { threshold: -16, knee: 8, ratio: 3 } }).band, ['drum']);
    expect(count(full.nodes, 'convolver')).toBe(1);
    expect(count(full.nodes, 'compressor')).toBe(1);
    // The low cut is two stages.
    expect(full.nodes.filter((n) => n.kind === 'biquad' && n.type === 'highpass')).toHaveLength(2);
    expect(fake(full.nodes.find((n) => n.kind === 'convolver')).buffer).toBe(impulse);
  });

  it("plays a bar's notes at their beats from the downbeat, in Hz, each a little off by a roll", () => {
    const { ctx } = fakeContext();
    const { band: b, played } = band();
    const engine = new MusicEngine(ctx, ctx.destination, b);
    engine.playBar([note('drum', 0), note('strings', 2, { dur: 2, pitch: 57, slur: -2 })], 10, 0.5);
    expect(played.map((p) => p.voice)).toEqual(['drum', 'strings']);
    // The drum's seat is tight; the strings' is loose by up to 0.01 s (the roll is 0.5).
    expect(played[0]!.note).toMatchObject({ f: 440, t: 10, dur: 0.5, dyn: 0.7 });
    expect(played[1]!.note.t).toBeCloseTo(11.005, 9);
    expect(played[1]!.note).toMatchObject({ f: hz(57), dur: 1, slur: -2 });
    // A roll of 0.5 is the middle of 0.94 to 1.06.
    expect(played[0]!.note.vel).toBeCloseTo(0.5, 9);
  });

  it("varies each note's level by the band's touch, and not at all when it is none", () => {
    const high = () => 1;
    const one = fakeContext();
    const loud = band({ random: high });
    new MusicEngine(one.ctx, one.ctx.destination, loud.band, ['drum']).playBar([note('drum', 0)], 0, 0.5);
    expect(loud.played[0]!.note.vel).toBeCloseTo(0.5 * 1.06, 9);
    const two = fakeContext();
    const exact = band({ random: high, touch: 0 });
    new MusicEngine(two.ctx, two.ctx.destination, exact.band, ['drum']).playBar([note('drum', 0)], 0, 0.5);
    expect(exact.played[0]!.note.vel).toBe(0.5);
  });

  it('an echo insert feeds a delay back into itself, held at two channels, beside the part itself', () => {
    const { ctx, nodes } = fakeContext();
    const input = fake(ctx.createGain());
    const out = fake(echo(0.4, 0.35, 0.4)(ctx, input as unknown as AudioNode, []));
    const delay = nodes.find((n) => n.kind === 'delay')!;
    expect(delay).toMatchObject({ channelCount: 2, channelCountMode: 'explicit' });
    expect(fakeParam(delay.delayTime).value).toBe(0.4);
    // The part goes straight on, and into the delay; the delay goes on (at its mix) and back into itself (at its feedback).
    expect(input.to).toEqual(expect.arrayContaining([out, delay]));
    const [again, wet] = delay.to;
    expect(fakeParam(again!.gain).value).toBe(0.35);
    expect(again!.to).toEqual([delay]);
    expect(fakeParam(wet!.gain).value).toBe(0.4);
    expect(wet!.to).toEqual([out]);
  });

  it('says so when asked for a voice it was made without', () => {
    const { ctx } = fakeContext();
    const engine = new MusicEngine(ctx, ctx.destination, band().band, ['drum']);
    expect(() => engine.playBar([note('brass', 0)], 0, 0.5)).toThrow(/no channel for "brass"/);
  });

  /** The duck's gain: the one the engine connects to where it plays out. */
  const ducker = (nodes: ReturnType<typeof fakeContext>['nodes'], destination: unknown) => fakeParam(nodes.find((n) => n.kind === 'gain' && n.to.includes(fake(destination)))!.gain);

  it('ducks under a sound, a deeper or longer duck taking over a shallower one', () => {
    const { ctx, raw, nodes, destination } = fakeContext();
    const engine = new MusicEngine(ctx, ctx.destination, band().band, ['drum']);
    const gain = ducker(nodes, destination);
    const targets = () => gain.calls.filter((c) => c[0] === 'setTargetAtTime');
    engine.duck({ depth: 0.5, hold: 1 });
    expect(targets()).toEqual([
      ['setTargetAtTime', 0.5, 0, 0.015],
      ['setTargetAtTime', 1, 1, 0.4],
    ]);
    // A shallower, shorter one while it is down changes nothing.
    raw.currentTime = 0.2;
    engine.duck({ depth: 0.2, hold: 0.3 });
    expect(targets()).toHaveLength(2);
    // A shallower one that lasts longer keeps the depth and holds it for longer.
    engine.duck({ depth: 0.2, hold: 2 });
    expect(targets().slice(2)).toEqual([
      ['setTargetAtTime', 0.5, 0.2, 0.015],
      ['setTargetAtTime', 1, 2.2, 0.4],
    ]);
    // Once it has come back, a new duck starts from its own depth.
    raw.currentTime = 5;
    engine.duck({ depth: 0.3, hold: 0.5 });
    expect(targets().slice(4)).toEqual([
      ['setTargetAtTime', 0.7, 5, 0.015],
      ['setTargetAtTime', 1, 5.5, 0.4],
    ]);
  });

  it('ducks from a moment ahead when asked, the gain left on its curve until then; a moment past is now', () => {
    const { ctx, raw, nodes, destination } = fakeContext();
    const engine = new MusicEngine(ctx, ctx.destination, band().band, ['drum']);
    const gain = ducker(nodes, destination);
    raw.currentTime = 2;
    engine.duck({ depth: 0.5, hold: 1 }, 2.01);
    expect(gain.calls).toEqual([
      ['cancelScheduledValues', 2.01],
      ['setTargetAtTime', 0.5, 2.01, 0.015],
      ['setTargetAtTime', 1, 3.01, 0.4],
    ]);
    // Asked for a moment already gone: from now, anchored as ever.
    raw.currentTime = 5;
    engine.duck({ depth: 0.5, hold: 1 }, 4.99);
    expect(gain.calls.slice(3)).toEqual([
      ['cancelScheduledValues', 5],
      ['setValueAtTime', 1, 5],
      ['setTargetAtTime', 0.5, 5, 0.015],
      ['setTargetAtTime', 1, 6, 0.4],
    ]);
  });

  it('ducks at the pace the band gives', () => {
    const { ctx, nodes, destination } = fakeContext();
    const engine = new MusicEngine(ctx, ctx.destination, band({ duck: { attack: 0.05, release: 1 } }).band, ['drum']);
    engine.duck({ depth: 0.5, hold: 1 });
    expect(ducker(nodes, destination).calls.filter((c) => c[0] === 'setTargetAtTime').map((c) => c[3])).toEqual([0.05, 1]);
  });

  it('after a silence for a finale, comes back at its level and is never ducked again', () => {
    const { ctx, raw, nodes, destination } = fakeContext();
    const engine = new MusicEngine(ctx, ctx.destination, band().band, ['drum']);
    const gain = ducker(nodes, destination);
    const master = fakeParam(nodes.find((n) => n.kind === 'gain' && n.to.some((d) => d.gain === (gain as unknown)))!.gain);
    raw.currentTime = 2;
    engine.silenceUntil(5);
    expect(master.calls.slice(-2)).toEqual([
      ['setTargetAtTime', 0, 2, 0.03],
      ['setValueAtTime', 0.34, 5],
    ]);
    const before = gain.calls.length;
    engine.duck({ depth: 1, hold: 4 });
    expect(gain.calls).toHaveLength(before);
  });

  it('fades to a share of its own level', () => {
    const { ctx, raw, nodes, destination } = fakeContext();
    const engine = new MusicEngine(ctx, ctx.destination, band().band, ['drum']);
    const gain = ducker(nodes, destination);
    const master = fakeParam(nodes.find((n) => n.kind === 'gain' && n.to.some((d) => d.gain === (gain as unknown)))!.gain);
    expect(master.value).toBe(0.34);
    raw.currentTime = 1;
    engine.fade(0.5, 2);
    expect(master.calls.at(-1)).toEqual(['linearRampToValueAtTime', 0.17, 3]);
  });

  it('retunes to the band as it stands: the bus, the hall, the low cut, the glue, and each seat, eased over', () => {
    const { ctx, raw, nodes, destination } = fakeContext();
    const hall = { impulse: (c: BaseAudioContext) => c.createBuffer(2, 10, 44100), wet: 0.5 };
    const { band: b, played } = band({ hall, lowCut: 90, glue: { threshold: -16, knee: 8, ratio: 3, attack: 0.008, release: 0.3 } });
    const engine = new MusicEngine(ctx, ctx.destination, b, ['drum']);
    engine.playBar([note('drum', 0)], 0, 0.5);
    const input = fake(played[0]!.out);
    const pan = input.to[0]!;
    const send = pan.to.find((n) => n.kind === 'gain' && n.to.some((d) => d.kind === 'convolver'))!;
    const gain = ducker(nodes, destination);
    const master = fakeParam(nodes.find((n) => n.kind === 'gain' && n.to.some((d) => d.gain === (gain as unknown)))!.gain);
    const glue = nodes.find((n) => n.kind === 'compressor')!;
    const cuts = nodes.filter((n) => n.kind === 'biquad' && n.type === 'highpass');
    const wet = nodes.find((n) => n.kind === 'convolver')!.to[0]!;

    b.level = 0.5;
    b.seats.drum = { level: 0.8, pan: -0.3, wet: 0.2, loose: 0 };
    hall.wet = 0.7;
    b.lowCut = 120;
    b.glue!.threshold = -10;
    b.glue!.ratio = 4;
    raw.currentTime = 2;
    engine.retune();
    const eased = (p: unknown) => fakeParam(p).calls.at(-1);
    expect(eased(master)).toEqual(['setTargetAtTime', 0.5, 2, 0.03]);
    expect(eased(input.gain)).toEqual(['setTargetAtTime', 0.8, 2, 0.03]);
    expect(eased(pan.pan)).toEqual(['setTargetAtTime', -0.3, 2, 0.03]);
    expect(eased(send.gain)).toEqual(['setTargetAtTime', 0.2, 2, 0.03]);
    expect(eased(wet.gain)).toEqual(['setTargetAtTime', 0.7, 2, 0.03]);
    expect(cuts).toHaveLength(2);
    expect(cuts.map((c) => eased(c.frequency))).toEqual([
      ['setTargetAtTime', 120, 2, 0.03],
      ['setTargetAtTime', 120, 2, 0.03],
    ]);
    expect(eased(glue.threshold)).toEqual(['setTargetAtTime', -10, 2, 0.03]);
    expect(eased(glue.ratio)).toEqual(['setTargetAtTime', 4, 2, 0.03]);
  });

  it('retuned while faded, keeps the fade: its level is a share of the band\'s, and a fade under way is left to finish', () => {
    const { ctx, raw, nodes, destination } = fakeContext();
    const { band: b } = band();
    const engine = new MusicEngine(ctx, ctx.destination, b, ['drum']);
    const gain = ducker(nodes, destination);
    const master = fakeParam(nodes.find((n) => n.kind === 'gain' && n.to.some((d) => d.gain === (gain as unknown)))!.gain);
    engine.fade(0.5, 2);
    b.level = 1;
    raw.currentTime = 1;
    const during = master.calls.length;
    engine.retune();
    expect(master.calls).toHaveLength(during);
    raw.currentTime = 3;
    engine.retune();
    expect(master.calls.at(-1)).toEqual(['setTargetAtTime', 0.5, 3, 0.03]);
  });

  it("stops its inserts' LFOs when it is taken apart", () => {
    const { ctx, nodes } = fakeContext();
    const engine = new MusicEngine(ctx, ctx.destination, band().band, ['strings']);
    const lfos = nodes.filter((n) => n.kind === 'oscillator');
    expect(lfos).toHaveLength(6);
    engine.destroy();
    expect(lfos.every((n) => (n.stopAt as unknown[]).length === 1)).toBe(true);
  });

  it('fades the notes of a leaving layer on a fader of their own, and leaves the rest on the channel', () => {
    const { ctx } = fakeContext();
    const { band: b, played } = band();
    const engine = new MusicEngine(ctx, ctx.destination, b, ['drum', 'brass']);
    engine.playBar([note('drum', 0), note('brass', 0, { fades: true }), note('brass', 2, { fades: true }), note('drum', 1, { fades: true })], 10, 0.5, { from: 11, to: 12 });
    const [drum, brassA, brassB, drumFading] = played.map((p) => fake(p.out));
    // One fader for the bar's leaving notes of a voice, into that voice's channel.
    expect(brassA).toBe(brassB);
    expect(fakeParam(brassA!.gain).calls).toEqual([['setValueAtTime', 1, 11], ['linearRampToValueAtTime', 0, 12]]);
    expect(drumFading).not.toBe(drum);
    expect(drumFading!.to).toEqual([drum]);
    expect(drum!.channelCountMode).toBe('explicit');
    // With no fade given, a note marked as fading plays as any other.
    engine.playBar([note('brass', 0, { fades: true })], 20, 0.5);
    expect(fake(played.at(-1)!.out)).toBe(brassA!.to[0]);
  });

  it('plays a stretch of a recording through its own fader, crossfaded at each end, for its length in the recording\'s own seconds', () => {
    const { ctx, nodes } = fakeContext();
    const engine = new MusicEngine(ctx, ctx.destination, band().band, ['drum']);
    const buffer = ctx.createBuffer(2, 44100 * 8, 44100);
    engine.recordingLevel('bed', 0.5, 10, 2);
    engine.playRecording('bed', buffer, { start: 10, seconds: 2, offset: 4, rate: 1.25 });
    const source = nodes.find((n) => n.kind === 'source')!;
    expect(source.started).toEqual([[10, 4]]);
    expect(source.lasting).toBeCloseTo((2 + SEAM) * 1.25);
    expect(fakeParam(source.playbackRate).value).toBe(1.25);
    const seam = source.to[0]!;
    expect(fakeParam(seam.gain).calls).toEqual([['setValueAtTime', 0, 10], ['linearRampToValueAtTime', 1, 10 + SEAM], ['setValueAtTime', 1, 12], ['linearRampToValueAtTime', 0, 12 + SEAM]]);
    const fader = seam.to[0]!;
    // Silent until told to come in, then eased: all but there when its seconds are up.
    expect(fakeParam(fader.gain).value).toBe(0);
    expect(fakeParam(fader.gain).calls).toEqual([['setTargetAtTime', 0.5, 10, 0.5]]);
    // The next stretch uses the same fader.
    engine.playRecording('bed', buffer, { start: 12, seconds: 2, offset: 6, rate: 1.25 });
    expect(nodes.filter((n) => n.kind === 'source')[1]!.to[0]!.to[0]).toBe(fader);
    expect(source.loop).toBe(false);
    // A stretch past the recording's end plays nothing.
    engine.playRecording('bed', buffer, { start: 14, seconds: 2, offset: 8, rate: 1 });
    expect(count(nodes, 'source')).toBe(2);
    // Told the bars that come round, it goes on from their start when it runs past their end.
    engine.playRecording('bed', buffer, { start: 16, seconds: 2, offset: 4.5, rate: 1, loop: { from: 0.5, to: 6.5 } });
    const looped = nodes.filter((n) => n.kind === 'source')[2]!;
    expect([looped.loop, looped.loopStart, looped.loopEnd]).toEqual([true, 0.5, 6.5]);
    // Not when the file is shorter than the bars it is said to hold.
    engine.playRecording('bed', buffer, { start: 18, seconds: 2, offset: 4.5, rate: 1, loop: { from: 0.5, to: 9 } });
    expect(nodes.filter((n) => n.kind === 'source')[3]!.loop).toBe(false);
  });

  it('a recording falls with its level to nothing on the bar line, and stops with a finale\'s silence', () => {
    const { ctx, nodes } = fakeContext();
    const engine = new MusicEngine(ctx, ctx.destination, band().band, ['drum']);
    const buffer = ctx.createBuffer(1, 44100 * 8, 44100);
    engine.recordingLevel('bed', 0.5, 0, 0);
    engine.playRecording('bed', buffer, { start: 0, seconds: 2, offset: 0, rate: 1, fresh: true });
    engine.recordingFall('bed', 1, 2);
    const source = nodes.find((n) => n.kind === 'source')!;
    // Coming in from nothing, its first sound is whole: no seam to come in over.
    expect(fakeParam(source.to[0]!.gain).calls).toEqual([['setValueAtTime', 1, 0], ['setValueAtTime', 1, 2], ['linearRampToValueAtTime', 0, 2 + SEAM]]);
    expect(fakeParam(source.to[0]!.to[0]!.gain).calls).toEqual([['setValueAtTime', 0.5, 0], ['setValueAtTime', 0.5, 1], ['linearRampToValueAtTime', 0, 2]]);
    engine.silenceUntil(3);
    expect(source.stopAt).toEqual([0.2]);
  });
});
