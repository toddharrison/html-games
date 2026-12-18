import { describe, expect, it, vi } from 'vitest';
import type { MusicInput } from '../../src/music/director.ts';
import type { Band, Shot } from '../../src/music/engine.ts';
import { recordingLoader } from '../../src/music/loader.ts';
import { MusicPlayer } from '../../src/music/player.ts';
import { fake, fakeContext, fakeParam } from '../fakeAudio.ts';
import type { Piece } from '../../src/music/score.ts';
import { PIECE, type TestVoice } from './piece.ts';

/** A player on a fake context whose instruments write down each note's voice and start. The piece's bar is 2 s. */
function stage(inputs: () => MusicInput | null, o: ConstructorParameters<typeof MusicPlayer<TestVoice>>[5] = {}, piece: Piece<TestVoice> = PIECE) {
  const fakes = fakeContext();
  const played: { voice: TestVoice; t: number }[] = [];
  /** The channel each note was played into, in the order of `played`. */
  const outs: AudioNode[] = [];
  const seat = { level: 1, pan: 0, wet: 0, loose: 0 };
  const band: Band<TestVoice> = {
    level: 1,
    seats: { drum: seat, strings: seat, brass: seat, cymbal: seat, choir: seat },
    instruments: Object.fromEntries((['drum', 'strings', 'brass', 'cymbal', 'choir'] as const).map((voice) => [voice, (_c: BaseAudioContext, out: AudioNode, n: Shot) => void (played.push({ voice, t: n.t }), outs.push(out))])) as Band<TestVoice>['instruments'],
    random: () => 0,
  };
  const player = new MusicPlayer(fakes.ctx, fakes.ctx.destination, band, piece, inputs, o);
  /** The downbeats played so far: the first of each bar's four pulse notes (nothing else in these tests plays the drum). */
  const downbeats = () =>
    played
      .filter((p) => p.voice === 'drum')
      .filter((_, i) => i % 4 === 0)
      .map((p) => p.t);
  return { ...fakes, player, played, outs, downbeats };
}

const calm = (): MusicInput => ({ heat: 0, themes: [] });

describe('MusicPlayer', () => {
  it('plans a bar once its downbeat is within the look-ahead, and not before', () => {
    const { player, downbeats } = stage(calm, { at: 0 });
    expect(downbeats()).toEqual([]);
    player.tick(0);
    expect(downbeats()).toEqual([0]);
    player.tick(1.69);
    expect(downbeats()).toEqual([0]);
    player.tick(1.71);
    expect(downbeats()).toEqual([0, 2]);
    // Ticked as often as you like, a bar is planned once.
    player.tick(1.72);
    player.tick(1.9);
    expect(downbeats()).toEqual([0, 2]);
  });

  it('keeps every downbeat a whole number of bars from the first, however late it is ticked', () => {
    const { player, downbeats } = stage(calm, { at: 0 });
    for (const t of [0, 1.75, 3.99, 5.71, 7.8]) player.tick(t);
    expect(downbeats()).toEqual([0, 2, 4, 6, 8]);
  });

  it('asks for the state once a bar and plays what the director plans from it', () => {
    const heats = [0, 0.2, 0.2];
    const asked: number[] = [];
    const { player, played } = stage(() => (asked.push(asked.length), { heat: heats[asked.length - 1] ?? 0, themes: [] }), { at: 0 });
    player.tick(0);
    expect(asked).toHaveLength(1);
    expect(new Set(played.map((p) => p.voice))).toEqual(new Set(['drum']));
    player.tick(1.8);
    expect(asked).toHaveLength(2);
    // Level 1 brings the strings in.
    expect(played.some((p) => p.voice === 'strings' && p.t === 2)).toBe(true);
    expect(player.last).toMatchObject({ input: { heat: 0.2 }, plan: { bar: 1, level: 1 } });
  });

  it('is over when its input says there is no next bar', () => {
    let bars = 2;
    const { player, downbeats } = stage(() => (bars-- > 0 ? calm() : null), { at: 0 });
    for (const t of [0, 1.8, 3.8, 5.8]) player.tick(t);
    expect(downbeats()).toEqual([0, 2]);
    expect(player.playing).toBe(false);
  });

  it('starts a moment from now unless told when', () => {
    const { raw, player, downbeats } = stage(calm);
    raw.currentTime = 0;
    player.tick();
    expect(downbeats()).toEqual([0.1]);
  });

  it('left behind by a slow timer, starts again on a fresh downbeat and does not cram bars in', () => {
    const { player, played } = stage(calm, { at: 0 });
    player.tick(0);
    const before = played.length;
    // The next downbeat (2 s) went by unplanned.
    player.tick(9);
    const starts = [...new Set(played.slice(before).map((p) => p.t))];
    expect(Math.min(...starts)).toBeCloseTo(9.05, 9);
    // One bar, not the three and a half that were missed.
    expect(played.length - before).toBe(4);
  });

  it('for a finale, stops planning, and plays the stinger after the silence', () => {
    const { raw, player, played } = stage(calm, { at: 0 });
    player.tick(0);
    raw.currentTime = 1;
    const before = played.length;
    player.finale('fanfare', 3);
    expect(player.playing).toBe(false);
    // The stinger's first bar: its brass and its cymbal, at the end of the silence.
    expect(played.slice(before)).toEqual([
      { voice: 'brass', t: 4 },
      { voice: 'cymbal', t: 4 },
    ]);
    player.tick(1.8);
    expect(played.length).toBe(before + 2);
  });

  it('with no such stinger, a finale is only the silence', () => {
    const { player, played } = stage(calm, { at: 0 });
    player.tick(0);
    const before = played.length;
    player.finale('missing', 3);
    expect(played.length).toBe(before);
    expect(player.playing).toBe(false);
  });

  it('plans no more bars once faded out', () => {
    const { player, downbeats } = stage(calm, { at: 0 });
    player.tick(0);
    player.fadeOut(3);
    player.tick(1.8);
    expect(downbeats()).toEqual([0]);
  });

  it('run ticks it from a timer, on the audio clock, until it is stopped', () => {
    vi.useFakeTimers();
    try {
      const { raw, player, downbeats } = stage(calm, { at: 0 });
      player.run(50);
      expect(downbeats()).toEqual([0]);
      // The timer fires, but the audio clock hasn't moved (a suspended context): nothing new.
      vi.advanceTimersByTime(500);
      expect(downbeats()).toEqual([0]);
      raw.currentTime = 1.8;
      vi.advanceTimersByTime(50);
      expect(downbeats()).toEqual([0, 2]);
      player.fadeOut(1);
      raw.currentTime = 3.8;
      vi.advanceTimersByTime(500);
      expect(downbeats()).toEqual([0, 2]);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("plays each bar at the tempo it is given, the next bar starting where that one's length ends", () => {
    const paces = [1, 1, 1.25, 1.25, 0.8];
    let bar = 0;
    const { player, played, downbeats } = stage(calm, { at: 0, pace: () => paces[bar++] ?? 1 });
    for (let t = 0; t < 9; t += 0.1) player.tick(t);
    // Two bars of 2 s, two of 1.6 s, then one of 2.5 s.
    expect(downbeats().map((t) => +t.toFixed(9))).toEqual([0, 2, 4, 5.6, 7.2]);
    expect(player.last!.pace).toBe(0.8);
    player.tick(9.5);
    expect(+downbeats()[5]!.toFixed(9)).toBe(9.7);
    // The beats inside a bar keep its tempo: the third bar's pulse is 0.4 s apart.
    const third = played.filter((p) => p.voice === 'drum').slice(8, 12).map((p) => +p.t.toFixed(9));
    expect(third).toEqual([4, 4.4, 4.8, 5.2]);
  });

  it('asks for the tempo exactly once a bar, and plays as written when there is none to ask', () => {
    let asked = 0;
    const { player } = stage(calm, { at: 0, pace: () => (asked++, 1) });
    for (const t of [0, 0.5, 1.8, 1.9, 3.8]) player.tick(t);
    expect(asked).toBe(3);
    const plain = stage(calm, { at: 0 });
    plain.player.tick(0);
    expect(plain.player.last!.pace).toBe(1);
  });

  it('tells of each bar as it is planned: what from, what plays, and when', () => {
    const told: { bar: number; level: number; start: number; seconds: number; pace: number }[] = [];
    const heats = [0, 0.5];
    let i = 0;
    const fakes = fakeContext();
    const seat = { level: 1, pan: 0, wet: 0, loose: 0 };
    const quiet = () => {};
    const b: Band<TestVoice> = { level: 1, seats: { drum: seat, strings: seat, brass: seat, cymbal: seat, choir: seat }, instruments: { drum: quiet, strings: quiet, brass: quiet, cymbal: quiet, choir: quiet }, random: () => 0 };
    const player = new MusicPlayer(fakes.ctx, fakes.ctx.destination, b, PIECE, () => ({ heat: heats[i++] ?? 0, themes: [] }), {
      at: 0,
      pace: () => 1.25,
      onBar: ({ plan, start, seconds, pace }) => told.push({ bar: plan.bar, level: plan.level, start, seconds, pace }),
    });
    player.tick(0);
    player.tick(1.5);
    expect(told).toEqual([
      { bar: 0, level: 0, start: 0, seconds: 1.6, pace: 1.25 },
      { bar: 1, level: 2, start: 1.6, seconds: 1.6, pace: 1.25 },
    ]);
  });

  it('plays only the notes it is told to (a mute, a solo)', () => {
    const { player, played } = stage(() => ({ heat: 0.5, themes: [] }), { at: 0, only: (n) => n.track !== 'pulse' });
    player.tick(0);
    expect(new Set(played.map((p) => p.voice))).toEqual(new Set(['strings', 'brass']));
  });

  it('reads the piece afresh for every bar: a tempo or a gain changed while it plays is heard from the next bar line', () => {
    const fakes = fakeContext();
    const starts: number[] = [];
    const levels: number[] = [];
    const seat = { level: 1, pan: 0, wet: 0, loose: 0 };
    const quiet = () => {};
    const b: Band<TestVoice> = {
      level: 1,
      touch: 0,
      seats: { drum: seat, strings: seat, brass: seat, cymbal: seat, choir: seat },
      instruments: { drum: (_c, _o, n) => void levels.push(n.vel), strings: quiet, brass: quiet, cymbal: quiet, choir: quiet },
      random: () => 0,
    };
    const piece = { ...PIECE, layers: { ...PIECE.layers, pulse: { ...PIECE.layers.pulse! } } };
    const player = new MusicPlayer(fakes.ctx, fakes.ctx.destination, b, piece, calm, { at: 0, onBar: (bar) => starts.push(bar.start) });
    player.tick(0);
    piece.tempo = 240;
    piece.layers.pulse.gain = 0.5;
    player.tick(1.8);
    player.tick(2.8);
    // A bar of 2 s as written, then bars of 1 s.
    expect(starts).toEqual([0, 2, 3]);
    expect(levels.slice(0, 4)).toEqual([0.7, 0.7, 0.7, 0.7]);
    expect(levels.slice(4, 8)).toEqual([0.35, 0.35, 0.35, 0.35]);
  });

  it('cues a stinger onto the next bar planned', () => {
    const { player } = stage(calm, { at: 0 });
    player.tick(0);
    player.cue('fanfare');
    player.tick(1.8);
    expect(player.last!.plan.stingers).toEqual([{ id: 'fanfare', bar: 0 }]);
    expect(player.last!.plan.layers).toEqual([]);
    expect(() => player.cue('missing')).toThrow(/no stinger "missing"/);
  });

  it('rebuilt, plays its next bars into a new engine and lets the old one ring out before taking it apart', () => {
    vi.useFakeTimers();
    try {
      const { player, outs, nodes } = stage(calm, { at: 0 });
      player.tick(0);
      const old = player.engine;
      player.setPaused(true);
      player.rebuild(8);
      expect(player.engine).not.toBe(old);
      player.tick(1.8);
      // The second bar's notes went to the new engine's channel, not the first's.
      expect(new Set(outs).size).toBe(2);
      // Paused when it was rebuilt: the new engine starts faded out too.
      const ramps = nodes.filter((n) => n.kind === 'gain').flatMap((n) => fakeParam(n.gain).calls.filter((c) => c[0] === 'linearRampToValueAtTime' && c[1] === 0));
      expect(ramps).toHaveLength(2);
      // The old one is still connected while it rings, and let go after.
      const connected = () => nodes.filter((n) => n.kind === 'gain' && n.to.includes(nodes[0]!)).length;
      expect(connected()).toBe(2);
      vi.advanceTimersByTime(8000);
      expect(connected()).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('makes channels only for the voices its piece uses', () => {
    const { player } = stage(calm, { at: 0 });
    // The piece has no part for the choir.
    expect(() => player.engine.playBar([{ voice: 'choir', beat: 0, dur: 1, pitch: 60, vel: 1, dyn: 1, track: 'x' }], 0, 0.5)).toThrow(/no channel for "choir"/);
  });

  it('fades a falling level\'s layers over the second half of their last bar', () => {
    const heats = [0.9, 0, 0, 0];
    let bar = 0;
    const { player, played, outs } = stage(() => ({ heat: heats[bar++] ?? 0, themes: [] }), { at: 0 });
    for (const t of [0, 1.75, 3.75, 5.75]) player.tick(t);
    // Bar 2 (from 4 s) is level 3's last: its own layer, `top` (the brass's one long G), goes through a fader.
    const faded = outs.filter((_, i) => played[i]!.t >= 4 && played[i]!.t < 6).filter((out) => fake(out).channelCountMode !== 'explicit');
    expect(faded).toHaveLength(1);
    expect(fakeParam(fake(faded[0]).gain).calls).toEqual([['setValueAtTime', 1, 5], ['linearRampToValueAtTime', 0, 6]]);
    // Nothing else is ever faded, and the bar after has no `top`.
    expect(outs.filter((out) => fake(out).channelCountMode !== 'explicit')).toHaveLength(1);
    expect(played.filter((p) => p.voice === 'brass' && p.t >= 6)).toHaveLength(2);
  });

  describe('a recording', () => {
    /** The test piece with a two-bar recording from level 1 up, made at the piece's own tempo (a bar of it is 2 s), its first downbeat half a second in. */
    const taped = (o: Partial<NonNullable<Piece['recordings']>[string]> = {}): Piece<TestVoice> => ({
      ...PIECE,
      levels: PIECE.levels.map((ids, i) => (i >= 1 ? [...ids, 'bed'] : ids)),
      recordings: { bed: { file: 'bed.wav', gain: 0.5, bars: 2, lead: 0.5, fadeIn: 1, fadeOut: 2, ...o } },
    });
    const sources = (nodes: { kind: string }[]) => nodes.filter((n) => n.kind === 'source').map((n) => fake(n));
    const run = (piece: Piece<TestVoice>, heats: number[], o: ConstructorParameters<typeof MusicPlayer<TestVoice>>[5] = {}) => {
      let bar = 0;
      const made = stage(() => ({ heat: heats[bar++] ?? heats.at(-1)!, themes: [] }), { at: 0, ...o }, piece);
      const buffer = made.ctx.createBuffer(2, 44100 * 6, 44100);
      return { ...made, buffer };
    };

    it('plays a bar of itself on every downbeat it is wanted for, coming round after its own bars', () => {
      const { player, nodes, ctx } = run(taped(), [0.2], { recordings: (file) => (file === 'bed.wav' ? buffer : undefined) });
      const buffer = ctx.createBuffer(2, 44100 * 6, 44100);
      for (const t of [0, 1.75, 3.75]) player.tick(t);
      expect(sources(nodes).map((n) => n.started)).toEqual([[[0, 0.5]], [[2, 2.5]], [[4, 0.5]]]);
      expect(sources(nodes).every((n) => fakeParam(n.playbackRate).value === 1)).toBe(true);
      // Its bars come round within the file, and only the first stretch starts with no seam before it.
      expect(sources(nodes).map((n) => [n.loop, n.loopStart, n.loopEnd])).toEqual([[true, 0.5, 4.5], [true, 0.5, 4.5], [true, 0.5, 4.5]]);
      expect(sources(nodes).map((n) => fakeParam(n.to[0]!.gain).calls[0])).toEqual([['setValueAtTime', 1, 0], ['setValueAtTime', 0, 2], ['setValueAtTime', 0, 4]]);
      // It came in with its fade on the first bar, and has not been touched since.
      const fader = sources(nodes)[0]!.to[0]!.to[0]!;
      expect(fakeParam(fader.gain).calls).toEqual([['setTargetAtTime', 0.5, 0, 0.25]]);
    });

    it('keeps time with a moved tempo by its speed, or keeps its pitch and its own speed', () => {
      const play = (keeps: 'time' | 'pitch' | undefined) => {
        const piece = taped({ ...(keeps ? { keeps } : {}), tempo: 100 });
        const { player, nodes, ctx } = run(piece, [0.2], { pace: () => 1.25, recordings: () => buffer });
        const buffer = ctx.createBuffer(2, 44100 * 6, 44100);
        player.tick(0);
        player.tick(1.5);
        return sources(nodes).map((n) => [(n.started as number[][])[0]!.map((v) => +v.toFixed(4)), +fakeParam(n.playbackRate).value.toFixed(4), +(n.lasting as number).toFixed(4)]);
      };
      // Recorded at 100, a bar of it is 2.4 s; the music's bar is 1.6 s (120 at 125%).
      expect(play(undefined)).toEqual([[[0, 0.5], 1.5, +((1.6 + 0.008) * 1.5).toFixed(4)], [[1.6, 2.9], 1.5, +((1.6 + 0.008) * 1.5).toFixed(4)]]);
      expect(play('pitch')).toEqual([[[0, 0.5], 1, 1.608], [[1.6, 2.9], 1, 1.608]]);
    });

    it('goes out with its fade when its level goes, plays on while it fades, and then rests', () => {
      // Level 1, then calm: a cooler bar, the level's last bar, level 0.
      const { player, nodes, ctx } = run(taped(), [0.2, 0, 0, 0, 0, 0.2], { recordings: () => buffer });
      const buffer = ctx.createBuffer(2, 44100 * 6, 44100);
      for (const t of [0, 1.75, 3.75, 5.75, 7.75, 9.75]) player.tick(t);
      const fader = sources(nodes)[0]!.to[0]!.to[0]!;
      expect(fakeParam(fader.gain).calls).toEqual([
        ['setTargetAtTime', 0.5, 0, 0.25],
        // The level's last bar, from 4 s: gone by the bar line, with the other parts.
        ['setValueAtTime', 0.5, 5],
        ['linearRampToValueAtTime', 0, 6],
        // Wanted again at 10 s.
        ['setTargetAtTime', 0.5, 10, 0.25],
      ]);
      // Nothing of it is played at level 0 (bars from 6 s and 8 s).
      expect(sources(nodes).map((n) => (n.started as number[][])[0]![0])).toEqual([0, 2, 4, 10]);
    });

    it('fades out over its own seconds when it is muted or a stinger silences it, and plays until it has', () => {
      let muted = false;
      const { player, nodes, ctx } = run(taped(), [0.2], { recordings: () => buffer, only: (part) => !(muted && part.track === 'bed') });
      const buffer = ctx.createBuffer(2, 44100 * 6, 44100);
      player.tick(0);
      muted = true;
      for (const t of [1.75, 3.75, 5.75, 7.75]) player.tick(t);
      const fader = sources(nodes)[0]!.to[0]!.to[0]!;
      expect(fakeParam(fader.gain).calls).toEqual([['setTargetAtTime', 0.5, 0, 0.25], ['setTargetAtTime', 0, 2, 0.5]]);
      // Out over 2 s from the bar at 2 s: it is played for twice that, then no more.
      expect(sources(nodes).map((n) => (n.started as number[][])[0]![0])).toEqual([0, 2, 4]);
    });

    it('leaves out a recording whose sound is not there, and takes it up when it is', () => {
      let have = false;
      const { player, nodes, ctx } = run(taped(), [0.2], { recordings: () => (have ? buffer : undefined) });
      const buffer = ctx.createBuffer(2, 44100 * 6, 44100);
      player.tick(0);
      expect(sources(nodes)).toHaveLength(0);
      have = true;
      player.tick(1.75);
      expect(sources(nodes).map((n) => n.started)).toEqual([[[2, 2.5]]]);
    });

    it('with a loader: a sound that arrives late joins on a later bar line, at that bar\'s stretch of the file', async () => {
      let arrive: (bytes: Uint8Array) => void = () => {};
      const asked: string[] = [];
      const loader = recordingLoader({ decodeAudioData: async () => buffer } as unknown as BaseAudioContext, (file) => (asked.push(file), new Promise((resolve) => (arrive = resolve))));
      const { player, nodes, ctx } = run(taped(), [0.2], { recordings: loader.sound });
      const buffer = ctx.createBuffer(2, 44100 * 6, 44100);
      // Nothing is fetched until the first bar that wants it.
      expect(asked).toEqual([]);
      player.tick(0);
      player.tick(1.75);
      expect(asked).toEqual(['bed.wav']);
      expect(sources(nodes)).toHaveLength(0);
      arrive(new Uint8Array(10).fill(1));
      await loader.ready(['bed.wav']);
      player.tick(3.75);
      player.tick(5.75);
      // Bar 2 (4 s) is the recording's bar 0 (two bars long): half a second in; bar 3 is its bar 1.
      expect(sources(nodes).map((n) => n.started)).toEqual([[[4, 0.5]], [[6, 2.5]]]);
      // It comes in with its fade, as on the first bar.
      expect(fakeParam(sources(nodes)[0]!.to[0]!.to[0]!.gain).calls).toEqual([['setTargetAtTime', 0.5, 0, 0.25]]);
      expect(asked).toEqual(['bed.wav']);
    });

    it('with a loader: a sound that never comes leaves the rest of the music as it was', async () => {
      const ticks = [0, 1.75, 3.75, 5.75];
      const plain = run(PIECE, [0.2]);
      for (const t of ticks) plain.player.tick(t);
      const loader = recordingLoader({ decodeAudioData: async () => ({}) } as unknown as BaseAudioContext, async () => {
        throw new Error('Failed to fetch');
      });
      const { player, played, nodes } = run(taped(), [0.2], { recordings: loader.sound });
      player.tick(0);
      await loader.ready(['bed.wav']);
      for (const t of ticks.slice(1)) player.tick(t);
      expect(loader.state('bed.wav')).toBe('failed');
      expect(sources(nodes)).toHaveLength(0);
      expect(played).toEqual(plain.played);
    });
  });
});
