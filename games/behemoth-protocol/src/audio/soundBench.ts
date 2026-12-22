import { bench, difference, everyStep, pauseCost, quantumFrame, same, seeded, type BenchResult, type Pcm } from '@html-games/sound';
import { Bake, barSeconds, hz, timeline, voicesOf, type Band, type MusicInput, type Shot } from '@html-games/sound/music';
import { CueLimiter, HOLDS, place, WEAPON_SOUNDS, type Cue, type EngineState, type HoldId, type SoundId } from './cues';
import { BAKE, BAKE_DEFAULT, BAKE_LIGHT, BAKE_VOICES, bakePiece, type BakeVoice } from './music/bake';
import { duckFor } from './music/duck';
import { BAND, BUS, PATCH } from './music/orchestra';
import { recordingFiles } from './music/recordings';
import { bandFor, battle, CRUISE_FRAC, DRIVE, IMMOBILIZED, REACTOR, recorded, regimentFire, scripted, SKIRMISH, standFire, type Sfx } from './music/render';
import type { Piece, VoiceId } from './music/score';
import { PIECES, SCORES } from './music/scores';
import { busiestPiece, IN_STAND } from './probe';
import { random } from './random';
import { Synth } from './synth';

/**
 * What the battle's sound costs to play (dev only; nothing in the game imports this). `npm run
 * bench:sound` loads it in headless Chrome: each scene is rendered offline the way the battle scene
 * plays it (cues placed and rate-limited each frame, as `BattleAudio.sound` does; the loops updated
 * each frame; the music's player ticked) and timed (packages/sound/src/bench.ts).
 *
 * The voice cap is as it is in play (voices are let go on the audio clock, which a render has too), so
 * the bench also counts what the cap costs: sounds refused, and sounds cut short for a louder one.
 */

/** A frame of the battle scene (s). */
const FRAME = 1 / 60;
const PIECE = PIECES.temperate;
const TAIL = 4;

interface Scene {
  name: string;
  seconds: number;
  machine: boolean;
  music: boolean;
  /** Every cue of the scene, by time. */
  cues: () => { t: number; cue: Cue }[];
  /** The music's piece and its bars: the skirmish's unless given. */
  piece?: Piece;
  inputs?: readonly MusicInput[];
  /** The hull's drive: cruising (`DRIVE`) unless given. */
  engine?: EngineState;
  /** A battle at one of its tiers (`TIERS`): the context at that rate, the music with those voices baked and its recordings. None: 44.1 kHz, every note live. */
  tier?: Tier;
}

interface Tier {
  name: string;
  rate: number;
  bake: readonly BakeVoice[];
}

/** The Behemoth's rotary guns firing without a break, each round landing a moment later downrange. */
function rotaries(guns: number, seconds: number): { t: number; cue: Cue }[] {
  const rng = seeded(11);
  const r = (lo: number, hi: number) => lo + rng() * (hi - lo);
  const out: { t: number; cue: Cue }[] = [];
  const reload = 0.07;
  for (let g = 0; g < guns; g++) {
    for (let t = 0.5 + (g * reload) / guns; t < seconds - 2; t += reload) {
      out.push({ t, cue: { ...WEAPON_SOUNDS.rotaryGun, x: 9, y: g % 2 ? 6 : -6 } });
      out.push({ t: t + 0.3, cue: { sound: 'impact', size: 0.4, x: r(100, 170), y: r(-40, 40) } });
    }
  }
  return out.sort((p, q) => p.t - q.t);
}

/**
 * More than the cap can hold: a blast every twentieth of a second for ten seconds, near and far, big and
 * small (each sounds for seconds), with the Behemoth's own main gun every two seconds and an alarm in the
 * middle. What the cap does then: the quiet far ones are refused or cut short, and the gun and the alarm sound.
 */
function barrage(): { t: number; cue: Cue }[] {
  const rng = seeded(13);
  const r = (lo: number, hi: number) => lo + rng() * (hi - lo);
  const out: { t: number; cue: Cue }[] = [];
  for (let t = 0.5; t < 10.5; t += 0.05) out.push({ t, cue: { sound: 'explosion', size: r(0.3, 1.2), x: r(60, 400), y: r(-150, 150) } });
  for (let t = 1; t < 10.5; t += 2) out.push({ t, cue: { sound: 'cannon', size: 0.8 } });
  out.push({ t: 5.5, cue: { sound: 'alarm', size: 1 } });
  return out.sort((p, q) => p.t - q.t);
}

/**
 * Each held sound used for a second, left for long enough to rest, and used for a second again: what
 * they cost while they are silent, and that one can be woken.
 */
const holdsUsed = (): { t: number; cue: Cue }[] =>
  (['beam', 'scrape', 'burn', 'flame'] as const).flatMap((sound, k) => [0.5, 12].flatMap((from) => Array.from({ length: 60 }, (_, i) => ({ t: from + k * 1.5 + i / 60, cue: { sound, size: 1, x: 40, y: 10 } })))).sort((p, q) => p.t - q.t);

/** A render's sound effects as the battle scene's cues. */
const cuesOf = (sfx: readonly Sfx[]) => sfx.map((e) => ({ t: e.t, cue: { sound: e.sound, size: e.size, x: e.x, y: e.y } }));
const skirmish = () => cuesOf(battle(barSeconds(PIECE)));
const SKIRMISH_SECONDS = Math.ceil(SKIRMISH.length * barSeconds(PIECE) + TAIL);
/** A full infantry regiment in reach and commanded (its fastest: 9.7 rounds a second), its rounds striking the hull. */
const regiment = (seconds: number) => cuesOf(regimentFire(seconds, true));

const SCENES: Scene[] = [
  { name: 'the machine idling', seconds: 20, machine: true, music: false, cues: () => [] },
  { name: 'idling after every hold was used', seconds: 20, machine: true, music: false, cues: holdsUsed },
  { name: 'one rotary gun', seconds: 20, machine: true, music: false, cues: () => rotaries(1, 20) },
  { name: 'two rotary guns', seconds: 20, machine: true, music: false, cues: () => rotaries(2, 20) },
  { name: 'a skirmish: effects', seconds: SKIRMISH_SECONDS, machine: true, music: false, cues: skirmish },
  { name: 'a skirmish: music', seconds: SKIRMISH_SECONDS, machine: false, music: true, cues: () => [] },
  { name: 'a skirmish: both', seconds: SKIRMISH_SECONDS, machine: true, music: true, cues: skirmish },
  // The skirmish again with two rotary guns never letting up: what the voice cap does to everything else.
  { name: 'a skirmish with two rotaries', seconds: SKIRMISH_SECONDS, machine: true, music: true, cues: () => [...skirmish(), ...rotaries(2, SKIRMISH_SECONDS)].sort((p, q) => p.t - q.t) },
  { name: 'a regiment commanded', seconds: 20, machine: true, music: false, cues: () => regiment(18) },
  // The skirmish with a regiment firing all through it: whether the rifles take anything from the rest.
  { name: 'a skirmish with a regiment', seconds: SKIRMISH_SECONDS, machine: true, music: true, cues: () => [...skirmish(), ...regiment(SKIRMISH_SECONDS - TAIL)].sort((p, q) => p.t - q.t) },
  { name: 'a barrage past the cap', seconds: 16, machine: true, music: false, cues: barrage },
];

/** The two ways a battle plays: above the lighter tier (the col legno baked, `BAKE_DEFAULT`) and on it (32 kHz, every struck voice baked, `BAKE_LIGHT`). The note says which are baked. No comma in a name: `--only` splits on them. */
const TIERS: Tier[] = [
  { name: 'at 44.1 kHz', rate: 44100, bake: BAKE_DEFAULT },
  { name: 'at 32 kHz', rate: 32000, bake: BAKE_LIGHT },
];

/**
 * The battle's sound as two contexts would play it, the music on one and the effects on the other: the
 * skirmish and the last stand (the busiest piece's, `IN_STAND`, as the sound check times it, with a hot fight
 * round the Immobilized hull: `standFire`), at each tier, as the effects alone and the music alone (each a
 * thread of its own; the music still ducked by the effects' cues, as across two contexts) and both (one
 * thread, as today). Read each pair against its `both`.
 */
export function twoThreads(): Scene[] {
  const stand = busiestPiece(IN_STAND);
  const standSeconds = Math.ceil(IN_STAND.length * barSeconds(stand) + TAIL);
  const battles: Omit<Scene, 'name' | 'machine' | 'music'>[] = [
    { seconds: SKIRMISH_SECONDS, cues: skirmish },
    { seconds: standSeconds, cues: () => cuesOf(standFire(IN_STAND.length * barSeconds(stand))), piece: stand, inputs: IN_STAND, engine: IMMOBILIZED },
  ];
  return battles.flatMap((b, i) =>
    TIERS.flatMap((tier) =>
      (
        [
          ['effects', true, false],
          ['music', false, true],
          ['both', true, true],
        ] as const
      ).map(([part, machine, music]) => ({ ...b, name: `two threads: ${i ? 'the last stand' : 'a skirmish'} ${tier.name}: ${part}`, machine, music, tier })),
    ),
  );
}

export async function time(scene: Scene, runs: number, pauseMs: number): Promise<BenchResult> {
  const piece = scene.piece ?? PIECE;
  const tier = scene.tier;
  // A tier's bake is made before the timing starts, at its rate, and every run plays its takes (as `where`'s rows).
  const band = scene.music && tier ? await bandFor(piece, tier.rate, tier.bake) : undefined;
  const recordings = scene.music && tier ? await recorded(piece, tier.rate) : undefined;
  return bench(
    scene.name,
    scene.seconds,
    (ctx, watch) => {
      const was = random.use(seeded(1));
      // A tier's music alone is the music's own context: no effects on it, only their ducks.
      const synth = scene.machine || !tier ? new Synth(ctx as unknown as AudioContext, ctx.destination) : null;
      if (scene.machine) synth!.startMachine();
      const music = scene.music ? scripted(ctx, ctx.destination, piece, scene.inputs ?? SKIRMISH, { band, recordings }) : null;
      const cues = scene.cues();
      const limiter = new CueLimiter();
      let next = 0;
      let asked = 0;
      let ducked = 0;
      const refused = new Map<string, number>();
      everyStep(
        ctx,
        FRAME,
        (t, dt) => {
          music?.tick(t);
          // What `BattleAudio.sound` does with a frame's cues.
          const frame: Cue[] = [];
          for (; next < cues.length && cues[next]!.t < t + dt; next++) frame.push(cues[next]!.cue);
          const items = frame.map((cue) => ({ cue, at: place({ x: 0, y: 0 }, cue) }));
          for (const { cue, at } of limiter.filter(items, t)) {
            if (HOLDS.has(cue.sound)) {
              synth?.hold(cue.sound as HoldId, at);
              continue;
            }
            if (synth) {
              const before = synth.voices.refused;
              synth.play(cue.sound as SoundId, cue.size, at, cue.signal);
              asked++;
              if (synth.voices.refused > before) refused.set(cue.sound, (refused.get(cue.sound) ?? 0) + 1);
            }
            const duck = duckFor(cue.sound as SoundId, cue.size, at);
            if (duck && music) {
              music.duck(duck);
              ducked++;
            }
          }
          if (scene.machine) synth!.update(scene.engine ?? DRIVE, false, CRUISE_FRAC, REACTOR);
        },
        { watch },
      );
      return () => {
        random.use(was);
        const lost = [...refused].sort((p, q) => q[1] - p[1]);
        const which = lost.length ? ` (${lost.map(([sound, n]) => `${sound} ${n}`).join(', ')})` : '';
        const heard = asked ? `${asked} sounds, ${synth!.voices.refused} refused at the cap${which}, ${synth!.voices.cut} cut short; ${synth!.voices.most} voices at most` : '';
        return tier && music ? `${tier.bake.join(', ')} baked, ${ducked} ducks${heard ? `; ${heard}` : ''}` : heard;
      };
    },
    { runs, pauseMs, rate: tier?.rate },
  );
}

/** Every scene, or those named. */
export async function run(runs = 3, only: readonly string[] = []): Promise<BenchResult[]> {
  const pauseMs = await pauseCost();
  const out: BenchResult[] = [];
  for (const scene of [...SCENES, ...twoThreads()]) if (!only.length || only.includes(scene.name)) out.push(await time(scene, runs, pauseMs));
  return out;
}

/** Sounds with silence after each, short and long, near and far: each is the last voice sounding when it goes. */
const LONE: [t: number, sound: SoundId, size: number, far: number][] = [
  [0.5, 'rotary', 0.5, 0],
  [2.5, 'machineGun', 0.3, 60],
  [4.5, 'explosion', 0.4, 150],
  [7, 'howitzer', 1, 200],
  [11.5, 'cannon', 0.5, 250],
];

async function lone(letGo: boolean): Promise<Float32Array[]> {
  const rate = 44100;
  const ctx = new OfflineAudioContext(2, rate * 16, rate);
  const was = random.use(seeded(3));
  const synth = new Synth(ctx as unknown as AudioContext, ctx.destination);
  // Never let go: the pool is never swept.
  if (!letGo) synth.voices.sweep = () => undefined;
  let next = 0;
  everyStep(ctx, FRAME, (t, dt) => {
    synth.voices.sweep(t);
    for (; next < LONE.length && LONE[next]![0] < t + dt; next++) {
      const [, sound, size, far] = LONE[next]!;
      synth.play(sound, size, place({ x: 0, y: 0 }, far ? { x: far, y: far * 0.3 } : {}));
    }
  });
  const buf = await ctx.startRendering();
  random.use(was);
  return [buf.getChannelData(0), buf.getChannelData(1)];
}

/**
 * Whether letting a voice go when its own sound has ended cuts anything that should still be heard
 * (its echoes coming back, its reverb): the same lone sounds rendered with every voice let go on time
 * and with none ever let go. They should be the same sound. (They weren't, until the echo delays were
 * held at two channels: a lone shot lost its echo.)
 */
export async function letGoCheck(): Promise<{ ok: boolean; line: string }> {
  const d = difference({ channels: await lone(true), rate: 44100 }, { channels: await lone(false), rate: 44100 });
  const ok = d.level < -120;
  return { ok, line: `Letting voices go ${ok ? 'cuts nothing' : 'CUTS SOMETHING'}: against never letting them go, the difference is ${d.level.toFixed(0)} dB beside ${d.of.toFixed(0)} dB.` };
}

/** A note alone on a context of its own (`seconds` long), as `play` plays it. */
async function loneNote(seconds: number, play: (ctx: OfflineAudioContext) => void): Promise<Pcm> {
  const rate = 44100;
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate);
  play(ctx);
  const buf = await ctx.startRendering();
  return { channels: [buf.getChannelData(0), buf.getChannelData(1)], rate };
}

/** The largest step from one sample to the next, either side, from `from` to `to` (s). */
function largestStep({ channels, rate }: Pcm, from = 0, to = Infinity): number {
  let most = 0;
  for (const x of channels) for (let i = Math.max(1, Math.floor(from * rate)); i < Math.min(x.length, to * rate); i++) most = Math.max(most, Math.abs(x[i]! - x[i - 1]!));
  return most;
}

const db = (x: number) => 20 * Math.log10(Math.max(x, 1e-9));

/**
 * The busiest piece's last stand, 8 bars, as played; or (`bakeAt`, in bars) with what a battle bakes (the
 * col legno) baked from that moment: the render waits there while the bake makes every take, and goes on with them.
 */
async function standChangeover(bakeAt?: number): Promise<Pcm> {
  const rate = 44100;
  const piece = busiestPiece(IN_STAND);
  const inputs = IN_STAND.slice(0, 8);
  const ctx = new OfflineAudioContext(2, Math.ceil((inputs.length * barSeconds(piece) + TAIL) * rate), rate);
  const recordings = await recorded(piece, rate);
  const roll = random.use(seeded(1));
  const baked = bakeAt === undefined ? null : bakePiece(piece, BAKE_DEFAULT, { seed: 1, rest: 0 });
  const music = scripted(ctx, ctx.destination, piece, inputs, { band: baked?.band, recordings });
  everyStep(ctx, FRAME, (t) => music.tick(t));
  if (baked) {
    // Between two of the steps' pauses (a browser refuses two on one quantum).
    const step = quantumFrame(FRAME, rate);
    const frame = Math.ceil((bakeAt! * barSeconds(piece) * rate) / step) * step + step / 2 - ((step / 2) % 128);
    void ctx.suspend(frame / rate).then(async () => {
      await baked.start(rate);
      void ctx.resume();
    });
  }
  const buf = await ctx.startRendering();
  random.use(roll);
  return { channels: [buf.getChannelData(0), buf.getChannelData(1)], rate };
}

/**
 * Whether a baked note is the live one (`?bake=`, `render:music -- --bake`), for every voice `BAKE`
 * allows: (a) at each dynamic, a note baked from the same dice as a live note, played at the same moment and level, against
 * that live note (the same sound: the difference 90 dB under it or more); (b, said, not judged) the same
 * at a moment between two samples, and at a touched level (6% over the baked one, the take scaled);
 * (c) the busiest piece's last stand changing from live to baked in its middle: no step from one sample to
 * the next larger than the live render's own largest, and two such renders the same.
 */
export async function bakeCheck(): Promise<{ ok: boolean; lines: string[] }> {
  const rate = 44100;
  const f = hz(45);
  const lines: string[] = [];
  let ok = true;
  // The note starts where a take's does: at the start of one of the browser's blocks of 128 samples.
  const on = (35 * 128) / rate;
  /** Samples into a block: where a live note may as well land. */
  const LATE = 58;
  for (const voice of BAKE_VOICES) for (const [i, dyn] of [0.4, 0.7, 1].entries()) {
    const play = BAND.instruments[voice];
    const { name, ring } = BAKE[voice];
    /** The live note against itself played `LATE` samples into a block (and moved back by as many), the same dice: dB under it. */
    const itself = async (seed: number, shot: Shot) => {
      const at = (t: number) => loneNote(ring + 0.2, (ctx) => random.during(seeded(seed), () => play(ctx, ctx.destination, { ...shot, t })));
      const [a, b] = [await at(shot.t), await at(shot.t + LATE / rate)];
      const d = difference({ rate, channels: a.channels.map((x) => x.subarray(0, x.length - LATE)) }, { rate, channels: b.channels.map((x) => x.subarray(LATE)) });
      return d.level - d.of;
    };
    const versus = async (seed: number, shot: Shot, bakedVel: number) => {
      const bake = new Bake(play, [{ f, dyn: shot.dyn, vel: bakedVel }], { takes: 1, ring, numbers: () => PATCH[voice], dice: random, seed, reach: BUS.touch, rest: 0 });
      await bake.start(rate);
      const live = await loneNote(ring + 0.2, (ctx) => random.during(seeded(seed), () => play(ctx, ctx.destination, shot)));
      const baked = await loneNote(ring + 0.2, (ctx) => bake.instrument(ctx, ctx.destination, shot));
      const d = difference(live, baked);
      return { under: d.level - d.of, d };
    };
    const vel = dyn * 0.8;
    const { under, d } = await versus(100 + i, { f, t: on, dur: 0.5, vel, dyn }, vel);
    const good = under <= -90;
    ok &&= good;
    const between = (await versus(100 + i, { f, t: on + 0.37 / rate, dur: 0.5, vel, dyn }, vel)).under;
    const touched = (await versus(100 + i, { f, t: on, dur: 0.5, vel: vel * 1.06, dyn }, vel)).under;
    const midBlock = (await versus(100 + i, { f, t: on + LATE / rate, dur: 0.5, vel, dyn }, vel)).under;
    const self = await itself(100 + i, { f, t: on, dur: 0.5, vel, dyn });
    lines.push(
      `A baked ${name} note at dynamic ${dyn} ${good ? 'is' : 'IS NOT'} the live one with the same dice: the difference is ${d.level.toFixed(0)} dB beside ${d.of.toFixed(0)} dB (${under.toFixed(0)} dB under it). Between two samples: ${between.toFixed(0)} dB under; at a level 6% over the baked one: ${touched.toFixed(0)} dB under; ${LATE} samples into a block: ${midBlock.toFixed(0)} dB under (the live note against itself there: ${self.toFixed(0)} dB under).`,
    );
  }
  const live = await standChangeover();
  const first = await standChangeover(4);
  const again = await standChangeover(4);
  const bar = barSeconds(busiestPiece(IN_STAND));
  const most = largestStep(live);
  const changed = largestStep(first);
  const near = (p: Pcm) => largestStep(p, 4 * bar - 0.25, 4 * bar + 0.75);
  const smooth = changed <= most;
  const repeats = same(difference(first, again));
  ok &&= smooth && repeats;
  lines.push(
    `The last stand going from live to baked at bar 5 ${smooth ? 'steps no further' : 'STEPS FURTHER'} than as played: its largest step from one sample to the next ${db(changed).toFixed(1)} dB against ${db(most).toFixed(1)} dB (around the change: ${db(near(first)).toFixed(1)} against ${db(near(live)).toFixed(1)}); two such renders ${repeats ? 'are the same' : 'DIFFER'}.`,
  );
  return { ok, lines };
}

/**
 * Where the music's cost goes: the skirmish's music with parts of the orchestra taken away (the hall,
 * the channels' inserts, the glue compressor), with no notes at all (what the bus costs to keep
 * running), and each voice's notes on their own with nothing after them. Read each row against the first.
 */
export async function musicParts(runs = 3): Promise<BenchResult[]> {
  const pauseMs = await pauseCost();
  const used = voicesOf(PIECE);
  const notes = timeline(PIECE, SKIRMISH).notes;
  const bare = Object.fromEntries(Object.entries(BAND.seats).map(([id, { insert: _, ...seat }]) => [id, seat])) as Band<VoiceId>['seats'];
  /** The band with only some voices' notes sounding (the rest are asked for and play nothing). */
  const only = (band: Band<VoiceId>, keep: (v: VoiceId) => boolean): Band<VoiceId> => ({
    ...band,
    instruments: Object.fromEntries(Object.entries(band.instruments).map(([id, play]) => [id, keep(id as VoiceId) ? play : () => undefined])) as Band<VoiceId>['instruments'],
  });
  const one = (name: string, band: Band<VoiceId>, keep: (v: VoiceId) => boolean = () => true, piece = PIECE) =>
    bench(
      name,
      SKIRMISH_SECONDS,
      (ctx, watch) => {
        const was = random.use(seeded(1));
        const music = scripted(ctx, ctx.destination, piece, SKIRMISH, { band: only(band, keep) });
        everyStep(ctx, FRAME, (t) => music.tick(t), { watch });
        return () => {
          random.use(was);
          return `${notes.filter((n) => keep(n.voice)).length} notes`;
        };
      },
      { runs, pauseMs },
    );
  const alone: Band<VoiceId> = { ...BAND, seats: bare, hall: undefined, glue: undefined };
  // A part that never plays for every voice the orchestra has: a channel each, as before a piece's own were all it got.
  const everyVoice = { ...PIECE, layers: { ...PIECE.layers, ...Object.fromEntries(Object.keys(BAND.seats).map((voice) => [`unused.${voice}`, { voice: voice as VoiceId, gain: 0, bars: [[]] }])) } };
  const out: BenchResult[] = [
    await one('the music, as played', BAND),
    await one('with a channel for every voice', BAND, undefined, everyVoice),
    await one('no notes: the bus alone', BAND, () => false),
    await one('no notes, a channel for every voice', BAND, () => false, everyVoice),
    await one('without the hall', { ...BAND, hall: undefined }),
    await one('without the inserts', { ...BAND, seats: bare }),
    await one('without the glue', { ...BAND, glue: undefined }),
    await one('the notes alone', alone),
  ];
  for (const voice of used) if (notes.some((n) => n.voice === voice)) out.push(await one(`the notes alone: ${voice}`, alone, (v) => v === voice));
  return out;
}

/** The two scenes the busiest pieces are measured in: 16 bars at the top level, and 16 of the last stand (`IN_STAND`, shared with the game's probe). */
export const AT_FULL: MusicInput[] = Array.from({ length: 16 }, () => ({ heat: 1, themes: [], ended: [] }));
export { busiestPiece, IN_STAND };

/**
 * One scene of a piece's music, timed: `bars` of `inputs` through `band` on a context at `rate`.
 * The sound check (soundCheck.ts) times a visitor's machine with this; the bench's own tables are made of it.
 */
export async function timed(
  name: string,
  piece: Piece,
  inputs: readonly MusicInput[],
  o: { band?: Band<VoiceId>; runs?: number; pauseMs?: number; rate?: number; note?: () => string } = {},
): Promise<BenchResult> {
  const recordings = await recorded(piece, o.rate);
  return bench(
    name,
    Math.ceil(inputs.length * barSeconds(piece) + TAIL),
    (ctx, watch) => {
      const roll = random.use(seeded(1));
      const music = scripted(ctx, ctx.destination, piece, inputs, { band: o.band, recordings });
      everyStep(ctx, FRAME, (t) => music.tick(t), { watch });
      return () => {
        random.use(roll);
        return o.note?.() ?? '';
      };
    },
    { runs: o.runs ?? 1, pauseMs: o.pauseMs, rate: o.rate },
  );
}

/**
 * Where the music's cost is now, and what three cheap changes would save (`npm run bench:sound -- --where`):
 * the busiest piece at the top level and in the last stand, as played; on a context at 32 and at 24 kHz;
 * without the hall, and with the hall's tail cut to half its length; its notes alone, and each voice's.
 * `only`: just the rows whose names hold one of these (a quiet second look at a few).
 */
export async function where(runs = 3, only: readonly string[] = []): Promise<BenchResult[]> {
  const pauseMs = await pauseCost();
  const out: BenchResult[] = [];
  const bare = Object.fromEntries(Object.entries(BAND.seats).map(([id, { insert: _, ...seat }]) => [id, seat])) as Band<VoiceId>['seats'];
  const alone: Band<VoiceId> = { ...BAND, seats: bare, hall: undefined, glue: undefined };
  /** The hall with only the first half of its tail (its level isn't matched: this is for the cost alone). */
  const shortHall: Band<VoiceId> = {
    ...BAND,
    hall: {
      ...BAND.hall!,
      impulse: (ctx) => {
        const whole = BAND.hall!.impulse(ctx);
        const half = ctx.createBuffer(whole.numberOfChannels, whole.length >> 1, whole.sampleRate);
        for (let c = 0; c < whole.numberOfChannels; c++) half.copyToChannel(whole.getChannelData(c).subarray(0, half.length), c);
        return half;
      },
    },
  };
  for (const [scene, inputs] of [
    ['at the top level', AT_FULL],
    ['in the last stand', IN_STAND],
  ] as const) {
    const piece = busiestPiece(inputs);
    const notes = timeline(piece, inputs).notes;
    const one = async (what: string, o: { band?: Band<VoiceId>; rate?: number; keep?: (v: VoiceId) => boolean; bake?: readonly BakeVoice[] } = {}): Promise<void> => {
      if (only.length && !only.some((part) => what.includes(part))) return;
      const keep = o.keep;
      // A bake is made before the timing starts, at the render's rate, and every run plays its takes.
      const band = o.bake ? await bandFor(piece, o.rate ?? 44100, o.bake) : (o.band ?? BAND);
      const played = keep ? ({ ...band, instruments: Object.fromEntries(Object.entries(band.instruments).map(([id, play]) => [id, keep(id as VoiceId) ? play : () => undefined])) } as Band<VoiceId>) : band;
      out.push(await timed(`${piece.id} ${scene}: ${what}`, piece, inputs, { band: played, runs, pauseMs, rate: o.rate, note: () => `${notes.filter((n) => !keep || keep(n.voice)).length} notes` }));
    };
    await one('as played');
    await one('at 32 kHz', { rate: 32000 });
    await one('the col legno baked', { bake: ['legno'] });
    await one('at 32 kHz, the col legno baked', { rate: 32000, bake: ['legno'] });
    // Each further voice beside the col legno, then all of them: read against 'the col legno baked'.
    for (const voice of BAKE_VOICES) if (voice !== 'legno' && notes.some((n) => n.voice === voice)) await one(`baked: the col legno and the ${BAKE[voice].name}`, { bake: ['legno', voice] });
    await one('baked: every struck voice', { bake: BAKE_VOICES });
    await one('at 32 kHz, baked: every struck voice', { rate: 32000, bake: BAKE_VOICES });
    await one('at 24 kHz', { rate: 24000 });
    await one('without the hall', { band: { ...BAND, hall: undefined } });
    await one("half the hall's tail", { band: shortHall });
    await one('the notes alone', { band: alone });
    await one('without the legno', { keep: (v) => v !== 'legno' });
    for (const voice of voicesOf(piece)) if (notes.some((n) => n.voice === voice)) await one(`the notes alone: ${voice}`, { band: alone, keep: (v) => v === voice });
  }
  return out;
}

/**
 * What `?bake` costs for each piece, at 44.1 and at 32 kHz: the notes and takes it makes, the memory they
 * hold, its own time with no rest between takes, and its time as a battle paces it (resting as long as each
 * take took). One line each, after `--where`'s table.
 */
export async function bakeCosts(): Promise<string[]> {
  const lines = ['Each voice baked, per piece (notes, takes, memory; its time with no rests, and as a battle paces it):'];
  for (const { piece } of SCORES) {
    for (const voice of BAKE_VOICES) for (const rate of [44100, 32000]) {
      const status = async (rest: number) => {
        const b = bakePiece(piece, [voice], { seed: 1, rest });
        await b.start(rate);
        return b.bakes[0]![1].status;
      };
      const work = await status(0);
      if (!work.notes) continue;
      const paced = await status(1);
      const mb = work.bytes / 1e6;
      lines.push(
        `  ${piece.id.padEnd(11)} ${voice.padEnd(8)} ${String(rate / 1000).padStart(4)} kHz  ${work.state}${work.error ? ` (${work.error})` : ''} ${String(work.notes).padStart(3)} notes ${String(work.takes).padStart(3)} takes ${mb.toFixed(1).padStart(5)} MB${mb > 20 ? ' (OVER 20 MB)' : ''}  ${(work.ms / 1000).toFixed(2)} s, paced ${(paced.ms / 1000).toFixed(2)} s`,
      );
    }
  }
  return lines;
}

/**
 * The music at its busiest, now and as it was (`npm run bench:sound -- --busiest`): for each scene, the
 * piece with the most notes in it now, played with its recordings, then the same piece from `before`
 * (the scores before the composer's revisions: the script brings in the test fixture, so the page needn't).
 */
export async function busiest(before: readonly { piece: Piece }[], runs = 1): Promise<BenchResult[]> {
  const pauseMs = await pauseCost();
  const out: BenchResult[] = [];
  for (const [scene, inputs] of [
    ['at the top level', AT_FULL],
    ['in the last stand', IN_STAND],
  ] as const) {
    const notes = (piece: Piece) => timeline(piece, inputs).notes.length;
    const now = busiestPiece(inputs);
    const was = before.find((s) => s.piece.id === now.id)!.piece;
    for (const [when, piece] of [
      ['before', was],
      ['now', now],
    ] as const) {
      const files = recordingFiles(piece).length;
      out.push(await timed(`${piece.id} ${scene}, ${when}`, piece, inputs, { runs, pauseMs, note: () => `${notes(piece)} notes${files ? `, ${files} recording${files > 1 ? 's' : ''}` : ''}` }));
    }
  }
  return out;
}
