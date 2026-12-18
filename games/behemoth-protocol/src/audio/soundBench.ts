import { bench, difference, everyStep, pauseCost, seeded, type BenchResult } from '@html-games/sound';
import { barSeconds, timeline, voicesOf, type Band, type MusicInput } from '@html-games/sound/music';
import { CueLimiter, HOLDS, place, WEAPON_SOUNDS, type Cue, type HoldId, type SoundId } from './cues';
import { duckFor } from './music/duck';
import { BAND } from './music/orchestra';
import { recordingFiles } from './music/recordings';
import { battle, CRUISE_FRAC, DRIVE, REACTOR, recorded, scripted, SKIRMISH } from './music/render';
import type { Piece, VoiceId } from './music/score';
import { LAST_STAND, PIECES, SCORES } from './music/scores';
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

const skirmish = () => battle(barSeconds(PIECE)).map((e) => ({ t: e.t, cue: { sound: e.sound, size: e.size, x: e.x, y: e.y } }));
const SKIRMISH_SECONDS = Math.ceil(SKIRMISH.length * barSeconds(PIECE) + TAIL);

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
  { name: 'a barrage past the cap', seconds: 16, machine: true, music: false, cues: barrage },
];

function time(scene: Scene, runs: number, pauseMs: number): Promise<BenchResult> {
  return bench(
    scene.name,
    scene.seconds,
    (ctx, watch) => {
      const was = random.use(seeded(1));
      const synth = new Synth(ctx as unknown as AudioContext, ctx.destination);
      if (scene.machine) synth.startMachine();
      const music = scene.music ? scripted(ctx, ctx.destination, PIECE, SKIRMISH) : null;
      const cues = scene.cues();
      const limiter = new CueLimiter();
      let next = 0;
      let asked = 0;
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
              synth.hold(cue.sound as HoldId, at);
              continue;
            }
            const before = synth.voices.refused;
            synth.play(cue.sound as SoundId, cue.size, at, cue.signal);
            asked++;
            if (synth.voices.refused > before) refused.set(cue.sound, (refused.get(cue.sound) ?? 0) + 1);
            const duck = duckFor(cue.sound as SoundId, cue.size, at);
            if (duck) music?.duck(duck);
          }
          if (scene.machine) synth.update(DRIVE, false, CRUISE_FRAC, REACTOR);
        },
        { watch },
      );
      return () => {
        random.use(was);
        const lost = [...refused].sort((p, q) => q[1] - p[1]);
        const which = lost.length ? ` (${lost.map(([sound, n]) => `${sound} ${n}`).join(', ')})` : '';
        return asked ? `${asked} sounds, ${synth.voices.refused} refused at the cap${which}, ${synth.voices.cut} cut short; ${synth.voices.most} voices at most` : '';
      };
    },
    { runs, pauseMs },
  );
}

/** Every scene, or those named. */
export async function run(runs = 3, only: readonly string[] = []): Promise<BenchResult[]> {
  const pauseMs = await pauseCost();
  const out: BenchResult[] = [];
  for (const scene of SCENES) if (!only.length || only.includes(scene.name)) out.push(await time(scene, runs, pauseMs));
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

/** The two scenes the busiest pieces are measured in: 16 bars at the top level, and 16 of the last stand. */
export const AT_FULL: MusicInput[] = Array.from({ length: 16 }, () => ({ heat: 1, themes: [], ended: [] }));
export const IN_STAND: MusicInput[] = Array.from({ length: 16 }, () => ({ heat: 1, themes: [LAST_STAND], ended: [] }));

/** The piece with the most notes in a scene: the one whose music costs most there. */
export const busiestPiece = (inputs: readonly MusicInput[]): Piece => SCORES.map((s) => s.piece).reduce((a, b) => (timeline(b, inputs).notes.length > timeline(a, inputs).notes.length ? b : a));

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
  const recordings = await recorded(piece);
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
    const one = async (what: string, o: { band?: Band<VoiceId>; rate?: number; keep?: (v: VoiceId) => boolean } = {}): Promise<void> => {
      if (only.length && !only.some((part) => what.includes(part))) return;
      const keep = o.keep;
      const band = o.band ?? BAND;
      const played = keep ? ({ ...band, instruments: Object.fromEntries(Object.entries(band.instruments).map(([id, play]) => [id, keep(id as VoiceId) ? play : () => undefined])) } as Band<VoiceId>) : band;
      out.push(await timed(`${piece.id} ${scene}: ${what}`, piece, inputs, { band: played, runs, pauseMs, rate: o.rate, note: () => `${notes.filter((n) => !keep || keep(n.voice)).length} notes` }));
    };
    await one('as played');
    await one('at 32 kHz', { rate: 32000 });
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
