import { bench, difference, everyStep, pauseCost, seeded, type BenchResult } from '@html-games/sound';
import { CueLimiter, HOLDS, place, WEAPON_SOUNDS, type Cue, type HoldId, type SoundId } from './cues';
import { barEvents, timeline } from './music/director';
import { duckFor } from './music/duck';
import { MusicEngine } from './music/engine';
import { battle, CRUISE_FRAC, DRIVE, REACTOR, SKIRMISH } from './music/render';
import { barSeconds } from './music/score';
import { PIECES } from './music/scores';
import { random } from './random';
import { Synth } from './synth';

/**
 * What the battle's sound costs to play (dev only; nothing in the game imports this). `npm run
 * bench:sound` loads it in headless Chrome: each scene is rendered offline the way the battle scene
 * plays it (cues placed and rate-limited each frame, as `BattleAudio.sound` does; the loops updated
 * each frame; music planned a bar ahead) and timed (packages/sound/src/bench.ts).
 *
 * Unlike the listening renders (music/render.ts), the voice cap is live here: a voice is freed when
 * its time is up on the render's own clock, as a wall-clock timer frees it in play. So the bench also
 * counts what the cap costs: sounds asked for and refused.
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

const skirmish = () => battle(barSeconds(PIECE)).map((e) => ({ t: e.t, cue: { sound: e.sound, size: e.size, x: e.x, y: e.y } }));
const SKIRMISH_SECONDS = Math.ceil(SKIRMISH.length * barSeconds(PIECE) + TAIL);

const SCENES: Scene[] = [
  { name: 'the machine idling', seconds: 20, machine: true, music: false, cues: () => [] },
  { name: 'one rotary gun', seconds: 20, machine: true, music: false, cues: () => rotaries(1, 20) },
  { name: 'two rotary guns', seconds: 20, machine: true, music: false, cues: () => rotaries(2, 20) },
  { name: 'a skirmish: effects', seconds: SKIRMISH_SECONDS, machine: true, music: false, cues: skirmish },
  { name: 'a skirmish: music', seconds: SKIRMISH_SECONDS, machine: false, music: true, cues: () => [] },
  { name: 'a skirmish: both', seconds: SKIRMISH_SECONDS, machine: true, music: true, cues: skirmish },
  // The skirmish again with two rotary guns never letting up: what the voice cap does to everything else.
  { name: 'a skirmish with two rotaries', seconds: SKIRMISH_SECONDS, machine: true, music: true, cues: () => [...skirmish(), ...rotaries(2, SKIRMISH_SECONDS)].sort((p, q) => p.t - q.t) },
];

/**
 * The battle's synth on a render: it reads as running (a paused offline context doesn't), and each voice
 * is let go when its time is up on the render's own clock, as a wall-clock timer lets it go in play
 * (`tick` at every step). Or, for the check, never let go.
 */
function stage(ctx: OfflineAudioContext, letGo = true): { synth: Synth; tick(t: number): void } {
  const synth = new Synth(ctx as unknown as AudioContext, ctx.destination);
  Object.defineProperty(synth, 'running', { get: () => true });
  const due: { at: number; fn: () => void }[] = [];
  synth.after = (seconds, fn) => void (letGo && due.push({ at: ctx.currentTime + seconds, fn }));
  const tick = (t: number) => {
    for (let i = due.length - 1; i >= 0; i--) if (due[i]!.at <= t) due.splice(i, 1)[0]!.fn();
  };
  return { synth, tick };
}

function time(scene: Scene, runs: number, pauseMs: number): Promise<BenchResult> {
  return bench(
    scene.name,
    scene.seconds,
    (ctx, watch) => {
      const was = random.use(seeded(1));
      const { synth, tick } = stage(ctx);
      const voices = synth as unknown as { voices: number };
      if (scene.machine) synth.startMachine();
      const music = scene.music ? new MusicEngine(ctx, ctx.destination) : null;
      const { plans } = timeline(PIECE, SKIRMISH);
      const bar = barSeconds(PIECE);
      let planned = 0;
      const plan = (until: number) => {
        for (; music && planned < plans.length && planned * bar < until; planned++) music.playBar(barEvents(PIECE, plans[planned]!), planned * bar, bar / PIECE.beatsPerBar);
      };
      plan(0.3);
      const cues = scene.cues();
      const limiter = new CueLimiter();
      let next = 0;
      let asked = 0;
      let most = 0;
      const refused = new Map<string, number>();
      everyStep(
        ctx,
        FRAME,
        (t, dt) => {
          tick(t);
          plan(t + 0.3);
          // What `BattleAudio.sound` does with a frame's cues.
          const frame: Cue[] = [];
          for (; next < cues.length && cues[next]!.t < t + dt; next++) frame.push(cues[next]!.cue);
          const items = frame.map((cue) => ({ cue, at: place({ x: 0, y: 0 }, cue) }));
          for (const { cue, at } of limiter.filter(items, t)) {
            if (HOLDS.has(cue.sound)) {
              synth.hold(cue.sound as HoldId, at);
              continue;
            }
            const before = voices.voices;
            synth.play(cue.sound as SoundId, cue.size, at, cue.signal);
            asked++;
            if (voices.voices === before) refused.set(cue.sound, (refused.get(cue.sound) ?? 0) + 1);
            most = Math.max(most, voices.voices);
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
        return asked ? `${asked} sounds, ${lost.reduce((n, [, k]) => n + k, 0)} refused at the cap${which}; ${most} voices at most` : '';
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
  const { synth, tick } = stage(ctx, letGo);
  let next = 0;
  everyStep(ctx, FRAME, (t, dt) => {
    tick(t);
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
