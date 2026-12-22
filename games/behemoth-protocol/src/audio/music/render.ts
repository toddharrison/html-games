import { encodeWav, everyStep, rmsDb, seeded, toBase64 } from '@html-games/sound';
import { barSeconds, layer, MusicPlayer, recordingLoader, timeline, writeMidi, type MusicInput, type RecordingLoader } from '@html-games/sound/music';
import { CHASSIS } from '../../content/chassis';
import { ENEMIES } from '../../content/enemies';
import { ENEMY } from '../../content/tuning';
import { WEAPONS, type BulletSpec } from '../../content/weapons';
import { busiestPiece, IN_STAND } from '../probe';
import { random } from '../random';
import { CueLimiter, MONOLITH_SOUND, place, TUNNEL_SOUND, WEAPON_SOUNDS, WHISTLE_SIGNALS, type EngineState, type HoldId, type Placement, type ReactorState, type SoundId, type WhistleSignal } from '../cues';
import { Synth } from '../synth';
import { duckFor } from './duck';
import { bakePiece, type BakeVoice } from './bake';
import { BAND, GM } from './orchestra';
import { PACE, PaceGauge } from './pace';
import { recordingFiles, shippedRecording } from './recordings';
import type { Piece, VoiceId } from './score';
import { LAST_STAND, SCORES } from './scores';

/**
 * Offline renders for listening outside the game (dev only; nothing in the game imports this:
 * the render page does, and the sound desk takes its auditions and scripted fights from here).
 * `npm run render:music` loads it in headless Chrome and writes each piece's WAV and MIDI.
 */

/**
 * The renders' sample rate unless another is asked for (`renderAll`'s `rate`: what a 32 kHz context sounds
 * like). The steps a render pauses at are times, as at this rate, moved on to the other rate's quanta.
 */
const SAMPLE_RATE = 44100;
const TAIL_SECONDS = 4;

const bars = (n: number, heat: number, themes: string[] = [], ended: string[] = []): MusicInput[] =>
  Array.from({ length: n }, (_, i) => ({ heat, themes, ended: i === 0 ? ended : [] }));

/**
 * The demo run, for listening: half the piece at each of the lower levels (the theme at level 0,
 * the climb at level 1), then right through at each of the upper two, then a siege tank arrives
 * and is killed, and the fight cools.
 */
export const DEMO: MusicInput[] = [
  ...bars(8, 0.05),
  ...bars(8, 0.2),
  ...bars(16, 0.4),
  ...bars(16, 0.8),
  ...bars(12, 0.8, ['siegeTank']),
  ...bars(4, 0.35, [], ['siegeTank']),
  // Long enough to come all the way down: a level falls on the third cooler bar, after the bar its parts fade in.
  ...bars(7, 0.05),
];

/** The battle render's run (`battle` follows it bar for bar): a short fight that builds level by level to a siege tank. */
export const SKIRMISH: MusicInput[] = [
  ...bars(4, 0.05),
  ...bars(4, 0.2),
  ...bars(4, 0.4),
  ...bars(4, 0.8),
  ...bars(12, 0.8, ['siegeTank']),
  ...bars(4, 0.35, [], ['siegeTank']),
  ...bars(4, 0.05),
];

export interface Render {
  name: string;
  /** base64 */
  wav: string;
  /** base64 */
  mid?: string;
  /** One line per bar: its level, layers, and stingers. */
  log: string[];
}

/**
 * The player a render ticks: the piece through the game's orchestra, its first downbeat at the render's
 * start, fed a scripted run of bars and over when they run out. Its first bar is planned at once.
 * `recordings`: the piece's recordings' sounds (`recorded`), or none.
 */
export function scripted(
  ctx: OfflineAudioContext,
  out: AudioNode,
  piece: Piece,
  inputs: readonly MusicInput[],
  o: { band?: typeof BAND; pace?: () => number; recordings?: (file: string) => AudioBuffer | undefined } = {},
): MusicPlayer<VoiceId> {
  let bar = 0;
  const player = new MusicPlayer(ctx, out, o.band ?? BAND, piece, () => inputs[bar++] ?? null, { at: 0, pace: o.pace, recordings: o.recordings });
  player.tick(0);
  return player;
}

/** The shipped recordings, decoded once for every render on a context of their own (one renders a sound another decoded), one for each rate. */
const decoded = new Map<number, RecordingLoader>();

/**
 * A piece's recordings, fetched and decoded before its bar 1, so a render has them from its start as a
 * battle has them once they arrive. One that can't be had is a page error, and the render script fails.
 * Decoded at the render's `rate`, as a battle decodes them at its context's.
 */
export async function recorded(piece: Piece, rate = SAMPLE_RATE): Promise<(file: string) => AudioBuffer | undefined> {
  let loader = decoded.get(rate);
  if (!loader) decoded.set(rate, (loader = recordingLoader(new OfflineAudioContext(2, 1, rate), shippedRecording, (file, why) => console.error(`recording ${file}: ${why}`))));
  await loader.ready(recordingFiles(piece));
  return loader.sound;
}

/** The seed a render's bake rolls its takes from: the same takes every time. */
const BAKE_SEED = 1;

/**
 * The band a render plays a piece with: the game's, or (`bake`: `render:music -- --bake`) with those
 * voices rendered ahead at the render's rate, every take made before bar 1, so the whole render plays
 * them and two renders are the same. A bake that fails is a page error, and the render script fails.
 */
export async function bandFor(piece: Piece, rate: number, bake: readonly BakeVoice[]): Promise<typeof BAND> {
  if (!bake.length) return BAND;
  const baked = bakePiece(piece, bake, { seed: BAKE_SEED, rest: 0 });
  await baked.start(rate);
  for (const [voice, b] of baked.bakes) if (b.status.state !== 'ready') throw new Error(`${piece.id}: the ${voice} bake ${b.status.state}: ${b.status.error ?? ''}`);
  return baked.band;
}

/** How often a render of music alone ticks its player (s): as the game's timer does. */
const TICK = 0.05;

async function render(name: string, piece: Piece, inputs: readonly MusicInput[], rate: number, bake: readonly BakeVoice[]): Promise<Render> {
  const { plans, notes } = timeline(piece, inputs);
  const bar = barSeconds(piece);
  const ctx = new OfflineAudioContext(2, Math.ceil((plans.length * bar + TAIL_SECONDS) * rate), rate);
  const player = scripted(ctx, ctx.destination, piece, inputs, { band: await bandFor(piece, rate, bake), recordings: await recorded(piece, rate) });
  everyStep(ctx, TICK, (t) => player.tick(t));
  const audio = await ctx.startRendering();
  const log = plans.map(
    (p) => `${String(p.bar + 1).padStart(2)} L${p.level} ${p.layers.join(' ')}${p.stingers.map((s) => ` [${s.id}]`).join('')}${p.leaving.length ? ` (fading out: ${p.leaving.join(' ')})` : ''}`,
  );
  const data = [audio.getChannelData(0), audio.getChannelData(1)];
  return { name, wav: toBase64(encodeWav(data, audio.sampleRate)), mid: toBase64(writeMidi(notes, piece, GM)), log };
}

/** Each voice alone, in its register: two bars (4/4 at `AUDITION_TEMPO`), then a bar to ring out. */
export const AUDITION: Record<VoiceId, string> = {
  legno: "C3:1/3! C3' C3' C3:1 C3:1/2 C3' C3:1! | G2:1/2! G2' G3 G2' G2! G2' G3 G2'",
  strings: 'C3+G3+C4:4 | C3+Ab3+Db4+F4:2 G4:1 C5:1',
  tremolo: 'C4+G4:4 | C4+Gb4:4',
  basses: 'C3:1! G2:1 Ab2:1 Bb2:1 | C3:2! G2:2',
  brass: 'G3:3! C4:1 | D4:1 Eb4:1 F4:2!',
  lowBrass: 'C3+C4:3! Gb2+Gb3:1 | G2+G3:4',
  horn: '.:3 G3:1/3 G3 G3 | C4:2! Bb3:1 G3:1',
  timpani: 'C3:1! G2:1 C3:1/3! C3 C3 C3:1! | G2:1/6*12 C3:2!',
  snare: "D2:1/3! D2' D2' D2:1 D2:1/2' D2' D2:1! | D2:1/6*18 D2:1!",
  tamtam: 'E3:4! | .:4',
  cymbal: "E4:2! E4:2' | .:4",
  swell: '.:2 E4:2 | .:4',
  bells: 'B5:1/2! E5 C6 F5 .:2 | Bb3:4!',
  choir: 'B4:3! G4:1 | A4:2 B4:2',
  anvil: "D5:1! D5:1 D5:1/2' D5' D5:1! | .:4",
  reed: 'A4:1.5! Bb4:1/2 A4 G4 F#4 G4 | F#4:2 G4:1/2 A4 Bb4 C5',
};
export const AUDITION_TEMPO = 96;
/** Bars each voice gets: two to play, one to ring. */
const SLOT = 3;

/** Every instrument in turn, alone in the hall, for judging (and comparing) the sounds themselves. */
async function renderVoices(rate: number, bake: readonly BakeVoice[]): Promise<Render> {
  const ids = Object.keys(AUDITION) as VoiceId[];
  const rest = (n: number) => Array.from({ length: n }, () => '.:4');
  // A piece with a part per voice, each silent but for its own slot.
  const piece: Piece = {
    id: 'voices',
    tempo: AUDITION_TEMPO,
    beatsPerBar: 4,
    layers: Object.fromEntries(
      ids.map((voice, i) => [voice, layer(voice, 1, [...rest(i * SLOT), AUDITION[voice], ...rest((ids.length - i) * SLOT - 2)].join(' | '), 4)]),
    ),
    levels: [ids],
    thresholds: [],
    stingers: {},
    themes: {},
  };
  const inputs = bars(ids.length * SLOT, 0);
  const bar = barSeconds(piece);
  const ctx = new OfflineAudioContext(2, Math.ceil((inputs.length * bar + TAIL_SECONDS) * rate), rate);
  const player = scripted(ctx, ctx.destination, piece, inputs, { band: await bandFor(piece, rate, bake) });
  everyStep(ctx, TICK, (t) => player.tick(t));
  const audio = await ctx.startRendering();
  const log = ids.map((voice, i) => `${(i * SLOT * bar).toFixed(1).padStart(6)} s  ${voice}`);
  return { name: 'voices', wav: toBase64(encodeWav([audio.getChannelData(0), audio.getChannelData(1)], audio.sampleRate)), log };
}

/** The speeds the tempo renders drive at: the Class II's rated ones. */
const RATED = CHASSIS.class2.speed;

/** A drive for a tempo render: the bars, and the hull's speed at each moment. */
interface Drive {
  name: string;
  inputs: MusicInput[];
  speed: (t: number) => number;
  /** The bar the last stand begins on (Immobilized), if it does. */
  standFrom?: number;
  /** The detonation: this many seconds after the last bar begins the music stops dead, and the finale follows the silence. */
  detonate?: number;
}

/** Straight lines between (time, speed) points: a throttle held, eased over a few seconds. */
const through =
  (...points: [t: number, speed: number][]) =>
  (t: number): number => {
    const next = points.findIndex(([at]) => at > t);
    if (next <= 0) return points[next < 0 ? points.length - 1 : 0]![1];
    const [t0, v0] = points[next - 1]!;
    const [t1, v1] = points[next]!;
    return v0 + ((v1 - v0) * (t - t0)) / (t1 - t0);
  };

/**
 * The tempo following the Behemoth's speed (`PaceGauge`), for listening: each piece held at its rated
 * minimum, cruise, and top speeds (half the piece with the melody in, half at full intensity), and a
 * drive that surges, brakes, and comes back to cruise.
 */
function drives(): Drive[] {
  const steady = [...bars(8, 0.4), ...bars(8, 0.8)];
  return [
    { name: 'tempo-slow', inputs: steady, speed: () => RATED.min },
    { name: 'tempo-cruise', inputs: steady, speed: () => RATED.cruise },
    { name: 'tempo-fast', inputs: steady, speed: () => RATED.top },
    { name: 'tempo-drive', inputs: bars(30, 0.5), speed: through([0, RATED.cruise], [8, RATED.cruise], [12, RATED.top], [28, RATED.top], [34, RATED.min], [52, RATED.min], [56, RATED.cruise]) },
  ];
}

/** Seconds of silence between the detonation and the finale (as `BattleAudio` has it). */
const FINALE_DELAY = 3;

/**
 * The last stand, for listening: a hot fight limping on worn treads for six bars, then Immobilized:
 * the piece's charge (`lastStand` in scores.ts) blended in and climbing in tempo for eighteen bars,
 * the detonation cutting it dead, and the finale after the silence.
 */
const LAST_STAND_DRIVE: Drive = {
  name: 'laststand',
  inputs: [...bars(6, 0.8), ...bars(18, 1, [LAST_STAND])],
  speed: through([0, RATED.cruise], [4, RATED.min], [12, RATED.min], [14, 0]),
  standFrom: 6,
  detonate: 1.5,
};

async function renderTempo(piece: Piece, drive: Drive, rate: number, bake: readonly BakeVoice[]): Promise<Render> {
  const bar = barSeconds(piece);
  const ctx = new OfflineAudioContext(2, Math.ceil(((drive.inputs.length * bar) / PACE.slow + FINALE_DELAY + bar + TAIL_SECONDS) * rate), rate);
  const { plans } = timeline(piece, drive.inputs);
  const gauge = new PaceGauge();
  const log: string[] = [];
  let now = 0;
  // Where the next bar begins: each bar's length is the written one over its tempo.
  let at = 0;
  const pace = () => {
    const plan = plans[log.length]!;
    const p = gauge.read(RATED, drive.standFrom !== undefined && plan.bar >= drive.standFrom);
    const what = `L${plan.level}${plan.stingers.map((s) => ` [${s.id}]`).join('')}${plan.layers.some((l) => l.startsWith(LAST_STAND)) ? ' the last stand' : ''}`;
    log.push(`${String(plan.bar + 1).padStart(2)}  ${at.toFixed(1).padStart(5)} s  speed ${drive.speed(now).toFixed(0).padStart(2)}  tempo ${(p * 100).toFixed(1).padStart(5)}% (${(piece.tempo * p).toFixed(0)} bpm)  ${what}`);
    at += bar / p;
    return p;
  };
  gauge.observe(drive.speed(0), 0);
  const player = scripted(ctx, ctx.destination, piece, drive.inputs, { band: await bandFor(piece, rate, bake), pace, recordings: await recorded(piece, rate) });
  let end: number | null = null;
  everyStep(ctx, TICK, (t) => {
    now = t;
    gauge.observe(drive.speed(t), t);
    player.tick(t);
    // Every bar is planned and the last has been going for a moment: the reactor goes.
    if (drive.detonate !== undefined && end === null && log.length === plans.length && t >= at - bar / PACE.lastStand + drive.detonate) {
      player.finale('finale', FINALE_DELAY);
      end = t + FINALE_DELAY + bar;
      log.push(`    ${t.toFixed(1).padStart(5)} s  the detonation: silence, then the finale at ${(t + FINALE_DELAY).toFixed(1)} s`);
    }
  });
  const audio = await ctx.startRendering();
  // The slowest it could have gone left room at the end: keep the music and its ring.
  const frames = Math.min(audio.length, Math.ceil(((end ?? at) + TAIL_SECONDS) * rate));
  const data = [audio.getChannelData(0).subarray(0, frames), audio.getChannelData(1).subarray(0, frames)];
  return { name: `${piece.id}-${drive.name}`, wav: toBase64(encodeWav(data, audio.sampleRate)), log };
}

/**
 * The sound effects alone (`sounds`), the instruments alone (`voices`), then every piece: its demo
 * and the scripted battle (and its music and its effects alone); then the busiest piece's last stand
 * with a fight round the Immobilized hull (`<piece>-laststand-battle`, and its two parts). `only` stops
 * short: the battles are slow, and a change to one sound or one voice only needs its audition. `tempo`
 * and `laststand` render something else: every piece at the tempos the Behemoth's speed gives it
 * (`drives`), and every piece's last stand. `rate`: the sample rate
 * they are rendered at (`render:music -- --rate 32000`). `bake`: the music with those voices played
 * from takes made before it starts (`render:music -- --bake`; `bandFor`). None: every note live.
 */
export async function renderAll(only?: 'sounds' | 'voices' | 'demos' | 'tempo' | 'laststand', rate = SAMPLE_RATE, bake: readonly BakeVoice[] = []): Promise<Render[]> {
  if (only === 'tempo' || only === 'laststand') {
    const out: Render[] = [];
    for (const { piece } of SCORES) for (const drive of only === 'tempo' ? drives() : [LAST_STAND_DRIVE]) out.push(await repeatable(() => renderTempo(piece, drive, rate, bake)));
    return out;
  }
  if (only === 'sounds') return [await repeatable(() => renderSounds(rate))];
  const out: Render[] = [await repeatable(() => renderSounds(rate)), await repeatable(() => renderVoices(rate, bake))];
  if (only === 'voices') return out.slice(1);
  for (const { piece } of SCORES) {
    out.push(await repeatable(() => render(`${piece.id}-demo`, piece, DEMO, rate, bake)));
    if (!only) out.push(...(await repeatable(() => renderBattle(`${piece.id}-battle`, piece, SKIRMISH, battle(barSeconds(piece)), DRIVE, rate, bake))));
  }
  if (!only) {
    // The busiest piece's last stand as the sound check and the bench time it, with a battle's effects beside it.
    const stand = busiestPiece(IN_STAND);
    out.push(...(await repeatable(() => renderBattle(`${stand.id}-laststand-battle`, stand, IN_STAND, standFire(IN_STAND.length * barSeconds(stand)), IMMOBILIZED, rate, bake))));
  }
  return out;
}

/**
 * Each render rolls the same seeded run of numbers from its start (`random`: every shot's pitch and
 * level, the noise, the players' timing), so it comes out the same every time, whichever others are
 * rendered with it. A render that differs from the last one is a change in the sound
 * (`node ../../packages/sound/scripts/compare.mjs before/ after/`).
 */
async function repeatable<T>(fn: () => Promise<T>): Promise<T> {
  const was = random.use(seeded(1));
  try {
    return await fn();
  } finally {
    random.use(was);
  }
}

/** A sound effect at a time in the scripted battle; no position = on board the Behemoth. */
export interface Sfx {
  t: number;
  sound: SoundId;
  size: number;
  x?: number;
  y?: number;
}

/** How often each kind of action happens (per second) over a stretch of the battle. */
interface Activity {
  enemyShots: number;
  autos: number;
  mainGun: number;
  blasts: number;
  kills: number;
  missiles: number;
}

/** The skirmish's hottest stretch (its bars 13 to 16), and the last stand's fight (`standFire`). */
const HOTTEST: Activity = { enemyShots: 0.7, autos: 0.5, mainGun: 0.25, blasts: 0.3, kills: 0.15, missiles: 0.08 };

/**
 * A fight's sound effects, rolled from `rng` into `out`: `at`, one at a time and place; `stretch`, each
 * kind of action at its rate (`Activity`) from one time to another. Positions are sim units from the
 * Behemoth (+x ahead).
 */
function fight(rng: () => number, out: Sfx[]) {
  const r = (lo: number, hi: number) => lo + rng() * (hi - lo);
  const at = (t: number, sound: SoundId, size: number, x?: number, y?: number) => out.push({ t, sound, size, x, y });
  const ahead = (near = 120, far = 320): [number, number] => [r(near, far), r(-150, 150)];
  const stretch = (from: number, to: number, a: Activity) => {
    const each = (rate: number, fn: (t: number) => void) => {
      for (let t = from + r(0, 1 / rate); rate > 0 && t < to; t += r(0.5, 1.5) / rate) fn(t);
    };
    each(a.enemyShots, (t) => {
      const [x, y] = ahead(160, 340);
      at(t, 'cannon', r(0.3, 0.55), x, y);
      if (rng() < 0.35) at(t + 0.3, 'hullHit', r(0.3, 0.5));
      else at(t + 0.3, 'impact', 0.3, r(30, 80), r(-60, 60));
    });
    each(a.autos, (t) => {
      if (rng() < 0.5) for (let i = 0; i < 6; i++) at(t + i * 0.08, 'machineGun', 0.3);
      else for (let i = 0; i < 3; i++) at(t + i * 0.25, 'autocannon', 0.6);
    });
    each(a.mainGun, (t) => {
      at(t, 'cannon', 0.8);
      const [x, y] = ahead();
      at(t + 0.5, 'explosion', r(0.5, 0.7), x, y);
      if (rng() < 0.4) at(t + 0.6, 'vehicleKill', 0.7, x, y);
    });
    each(a.blasts, (t) => at(t, 'explosion', r(0.5, 1), ...ahead()));
    each(a.kills, (t) => at(t, 'vehicleKill', 0.7, ...ahead()));
    each(a.missiles, (t) => {
      for (let i = 0; i < 4; i++) at(t + i * 0.15, 'missile', 0.6);
      const [x, y] = ahead(200, 300);
      for (let i = 0; i < 4; i++) at(t + 1.2 + i * 0.15, 'explosion', 0.6, x + r(-20, 20), y + r(-20, 20));
    });
  };
  return { at, stretch };
}

/**
 * A battle's worth of real sound effects that follows `SKIRMISH`'s story bar for bar: a quiet
 * approach, the fight building, a siege tank (its gun every 5 s, a critical alarm), its death,
 * and the fight dying down.
 */
export function battle(bar: number): Sfx[] {
  const rng = seeded(7);
  const out: Sfx[] = [];
  const { at, stretch } = fight(rng, out);
  const b = (n: number) => n * bar;
  const quiet = { enemyShots: 0.15, autos: 0.1, mainGun: 0, blasts: 0, kills: 0, missiles: 0 };
  const hot = { enemyShots: 0.5, autos: 0.4, mainGun: 0.25, blasts: 0.2, kills: 0.1, missiles: 0.05 };
  stretch(0, b(4), quiet);
  stretch(b(4), b(8), { enemyShots: 0.3, autos: 0.25, mainGun: 0.1, blasts: 0.1, kills: 0, missiles: 0 });
  stretch(b(8), b(12), hot);
  stretch(b(12), b(16), HOTTEST);
  // The siege tank: sighted (the radio call), its big gun every 5 s, a component goes critical.
  stretch(b(16), b(28), hot);
  at(b(16) + 0.3, 'radio', 1);
  for (let t = b(16) + 2; t < b(28) - 1; t += 5) {
    at(t, 'howitzer', 0.95, 220, 30);
    if (rng() < 0.6) at(t + 0.4, 'hullHit', 0.9);
    else at(t + 0.4, 'impact', 0.6, 50, 10);
  }
  at(b(22) + 0.4, 'alarm', 1);
  // It goes down.
  at(b(28), 'vehicleKill', 1, 180, 20);
  at(b(28) + 0.05, 'explosion', 1.2, 180, 20);
  stretch(b(28) + 1, b(32), { enemyShots: 0.3, autos: 0.3, mainGun: 0.1, blasts: 0.1, kills: 0, missiles: 0 });
  stretch(b(32), b(36), quiet);
  return out.sort((p, q) => p.t - q.t);
}

/**
 * The last stand's sound effects for `seconds`: the hull Immobilized (its call, and the reactor's alarm
 * a second after), the fight round it at the skirmish's hottest all through, and a siege tank's gun
 * every 5 s, each striking the hull.
 */
export function standFire(seconds: number): Sfx[] {
  const out: Sfx[] = [];
  const { at, stretch } = fight(seeded(19), out);
  at(0.1, 'immobilized', 1);
  at(1, 'alarm', 1);
  stretch(0, seconds, HOTTEST);
  for (let t = 3; t < seconds - 1; t += 5) {
    at(t, 'howitzer', 0.95, 220, 30);
    at(t + 0.4, 'hullHit', 0.9);
  }
  return out.sort((p, q) => p.t - q.t);
}

/**
 * A full infantry regiment's rifle fire (SPEC §7.12) as the sim has it with all sixteen in reach: the
 * riflemen spread along both sides of the hull's path, 20 to 100 ahead and 34 to 110 to the side, each
 * firing every `reload × jitter + aim + 0.1` s (the 0.1 brings it to the 7.7 rounds a second the sim
 * measures; `commanded`, the reload cut by a command jeep's share: 9.7), from a random point of the first.
 * Each round's report where it was fired and its strike on the hull's near side when it gets there
 * (nearly all of them hit). Every one, before the limiter.
 */
export function regimentFire(seconds: number, commanded = false, seed = 17): Sfx[] {
  const roll = seeded(seed);
  const [lo, hi] = ENEMY.reloadJitter;
  const reload = WEAPONS.rifle.reload * (commanded ? 1 - ENEMIES.commandJeep.command!.cut : 1);
  const period = () => reload * (lo + roll() * (hi - lo)) + ENEMIES.infantryRegiment.aimTime + 0.1;
  const out: Sfx[] = [];
  for (let i = 0; i < 16; i++) {
    const side = i % 2 ? 1 : -1;
    const x = 20 + roll() * 80;
    const y = side * (34 + roll() * 76);
    const flight = Math.hypot(x, y) / (WEAPONS.rifle.projectile as BulletSpec).speed;
    for (let t = roll() * period(); t < seconds; t += period()) {
      out.push({ t, sound: 'rifle', size: WEAPON_SOUNDS.rifle.size, x, y });
      out.push({ t: t + flight, sound: 'rifleHit', size: 1, x: roll() * 20 - 10, y: side * 12 });
    }
  }
  return out.sort((p, q) => p.t - q.t);
}

/** What a battle plays of these, heard from the hull at 0, 0: through the limiter a frame (1/60 s) at a time. */
export function heard(shots: readonly Sfx[]): Sfx[] {
  const limiter = new CueLimiter();
  const out: Sfx[] = [];
  for (let i = 0; i < shots.length; ) {
    const frame = Math.floor(shots[i]!.t * 60);
    const items: { cue: Sfx; at: Placement }[] = [];
    for (; i < shots.length && Math.floor(shots[i]!.t * 60) === frame; i++) items.push({ cue: shots[i]!, at: place({ x: 0, y: 0 }, shots[i]!) });
    for (const { cue } of limiter.filter(items, frame / 60)) out.push(cue);
  }
  return out;
}

export const DRIVE: EngineState = { speed: 0.6, load: 0.5, treadWear: 0.1, running: true };
/** The hull in its last stand: stopped dead, the treads gone, the engine out (as `engineState` has it). */
export const IMMOBILIZED: EngineState = { speed: 0, load: 0, treadWear: 1, running: false };
export const REACTOR: ReactorState = { charge: 0.8, damage: 0.1, meltdown: 0 };
export const CRUISE_FRAC = 0.6;
/** How often the battle steps (frames, a multiple of the 128-frame render quantum: ~46 ms). */
const STEP = 128 * 16;

/** The window after a sound's start that's measured against the music under it (s). */
const ONSET = 0.15;

/**
 * A scripted battle through the game's own sound effects (`Synth`) with the music ducking under it,
 * rendered as stems in one pass: the sound effects on channels 1–2, the music on 3–4. The render
 * pauses every step to fire that step's sounds and update the engine loop, as the battle scene would
 * each frame. Writes their sum (`name`), and reports how far each kind of sound stands above the music
 * in the moment it lands; and each stem alone (`name-music`, `name-effects`): what a context of the
 * music's own and one of the effects' would make, fed the same calls with the same dice. (Two renders
 * of their own would roll other dice, and couldn't be compared with this one sample by sample.)
 */
async function renderBattle(name: string, piece: Piece, inputs: readonly MusicInput[], sfx: Sfx[], engine: EngineState, rate: number, bake: readonly BakeVoice[]): Promise<Render[]> {
  const ctx = new OfflineAudioContext(4, Math.ceil((inputs.length * barSeconds(piece) + TAIL_SECONDS) * rate), rate);
  const merge = ctx.createChannelMerger(4);
  merge.connect(ctx.destination);
  ctx.destination.channelCount = 4;
  ctx.destination.channelInterpretation = 'discrete';
  const stem = (first: number) => {
    const input = ctx.createGain();
    const split = ctx.createChannelSplitter(2);
    input.connect(split);
    split.connect(merge, 0, first);
    split.connect(merge, 1, first + 1);
    return input;
  };
  const synth = new Synth(ctx as unknown as AudioContext, stem(0));
  synth.startMachine();
  // Bars are planned a little ahead as the render steps, as they are in the game.
  const music = scripted(ctx, stem(2), piece, inputs, { band: await bandFor(piece, rate, bake), recordings: await recorded(piece, rate) });
  let next = 0;
  everyStep(ctx, STEP / SAMPLE_RATE, (t, dt) => {
    music.tick(t);
    synth.update(engine, false, CRUISE_FRAC, REACTOR);
    for (; next < sfx.length && sfx[next]!.t < t + dt; next++) {
      const e = sfx[next]!;
      e.t = t; // when it actually played
      const placed = place({ x: 0, y: 0 }, e);
      synth.play(e.sound, e.size, placed);
      const duck = duckFor(e.sound, e.size, placed);
      if (duck) music.duck(duck);
    }
  });
  const audio = await ctx.startRendering();
  const ch = [0, 1, 2, 3].map((c) => audio.getChannelData(c));
  const fx = [ch[0]!, ch[1]!];
  const mu = [ch[2]!, ch[3]!];
  const sum = [0, 1].map((c) => fx[c]!.map((v, i) => v + mu[c]![i]!));
  const part = (what: string, data: Float32Array[]): Render => ({
    name: `${name}-${what}`,
    wav: toBase64(encodeWav(data, audio.sampleRate)),
    log: [`The ${what} alone of ${name}, from the same pass: what its own context would make.`],
  });
  return [{ name, wav: toBase64(encodeWav(sum, audio.sampleRate)), log: audibility(sfx, fx, mu, audio.sampleRate) }, part('music', mu), part('effects', fx)];
}

/** One entry of the sound effects' audition: a sound (or a burst of it), its size, how far off, and how long it gets. */
interface Take {
  name: string;
  sound: SoundId;
  size: number;
  /** Sim units ahead of the Behemoth; missing = on board. */
  far?: number;
  /** Shots in the burst and seconds between them. */
  burst?: [count: number, every: number];
  seconds: number;
  /** What a whistle says. */
  signal?: WhistleSignal;
  /** Shots at their own times (from the take's start) and places, in place of `far` and `burst`. */
  fire?: Sfx[];
}

const take = (name: string, sound: SoundId, size: number, seconds: number, far?: number, burst?: [number, number]): Take => ({ name, sound, size, seconds, far, burst });
const whistle = (sound: 'trainWhistle' | 'raidWhistle', signal: WhistleSignal, far: number): Take => ({
  name: `${sound}: ${signal}`,
  sound,
  size: 1,
  seconds: WHISTLE_SIGNALS[signal].reduce((a, blast) => a + blast + 0.45, 2),
  far,
  signal,
});

/** A regiment's rifles for `seconds`, and their rounds on the hull, as a battle plays them: what passes the limiter. */
const regiment = (name: string, seconds: number, commanded: boolean): Take => ({ name, sound: 'rifle', size: WEAPON_SOUNDS.rifle.size, seconds: seconds + 1.5, fire: heard(regimentFire(seconds, commanded)) });

/** Every one-shot at the sizes and distances the game plays it, each alone. */
const TAKES: Take[] = [
  take('cannon: own main gun', 'cannon', 0.8, 3.5, 20),
  take('cannon: light tank, mid', 'cannon', 0.3, 2.5, 200),
  take('cannon: heavy tank, far', 'cannon', 0.55, 3, 350),
  take('howitzer: own', 'howitzer', 1, 4.5, 20),
  take('howitzer: battery, far', 'howitzer', 1, 4.5, 400),
  take('autocannon: own', 'autocannon', 0.6, 2, 20, [3, 0.25]),
  take('autocannon: flak', 'autocannon', 0.9, 2, 20),
  take('autocannon: tower, mid', 'autocannon', 0.4, 2, 220, [3, 0.25]),
  take('rotary: own burst', 'rotary', 0.5, 2, 20, [10, 0.05]),
  take('machineGun: AP burst', 'machineGun', 0.3, 2, 20, [8, 0.08]),
  take('machineGun: point defense', 'machineGun', 0.25, 2, 20, [8, 0.06]),
  take('rifle: one, mid', 'rifle', WEAPON_SOUNDS.rifle.size, 2, 90),
  regiment('rifle: a full regiment, 5 s', 5, false),
  regiment('rifle: a full regiment commanded, 5 s', 5, true),
  take('rifleHit: a rifle round on the hull', 'rifleHit', 1, 1, 10),
  take('mortar', 'mortar', 0.7, 2, 20),
  take('missile: rack', 'missile', 0.6, 3, 20),
  take('missile: ballistic', 'missile', 1.4, 3.5, 20),
  take('missile: enemy launcher, far', 'missile', 0.5, 3, 300),
  take('rocket: infantry, mid', 'rocket', 0.4, 2, 180),
  take('pulseLaser', 'pulseLaser', 0.45, 1.5, 20, [3, 0.2]),
  take('heavyLaser', 'heavyLaser', 1, 4, 20),
  take('plasmaShot', 'plasmaShot', 0.7, 2, 20),
  take('airburst', 'airburst', 0.4, 1.5, 100),
  take('explosion: small, mid', 'explosion', 0.5, 4, 180),
  take('explosion: big, close', 'explosion', 1.2, 6, 60),
  take('plasmaSplash', 'plasmaSplash', 0.6, 4, 150),
  take('splash', 'splash', 0.8, 3, 150),
  take('impact', 'impact', 0.4, 1.5, 60, [3, 0.3]),
  take('pierce: rear', 'pierce', 1, 1.5, 150),
  take('ricochet', 'ricochet', 0.5, 2.5, 150, [4, 0.5]),
  take('hullHit: light', 'hullHit', 0.4, 2.5, 10),
  take('hullHit: heavy', 'hullHit', 1.2, 3.5, 10),
  take('vehicleKill', 'vehicleKill', 0.85, 5, 150),
  take('crush', 'crush', 1, 2, 20),
  take('wood', 'wood', 1, 2, 40),
  take('collapse', 'collapse', 1, 4, 100),
  take('ram', 'ram', 1, 2.5, 25),
  take('clank: reload', 'clank', 0.4, 2),
  take('clank: jettison', 'clank', 1, 2.5),
  take('droneLost', 'droneLost', 0.3, 2.5, 80),
  take('revive', 'revive', 1, 3),
  take('componentBlown', 'componentBlown', 1, 4),
  take('immobilized', 'immobilized', 1, 3.5),
  take('alarm: reactor', 'alarm', 1, 1.5),
  take('alarm: component', 'alarm', 0.6, 1.5),
  take('missileWarning', 'missileWarning', 1, 1.2),
  take('lockOn', 'lockOn', 1, 1.5, 200),
  take('incoming', 'incoming', 1.6, 2.5, 200),
  take('horn', 'horn', 1, 5),
  take('radio', 'radio', 1, 1.5),
  take('pickup', 'pickup', 0.6, 1, undefined, [3, 0.15]),
  take('emp', 'emp', 1, 3, 20),
  take('railgun', 'railgun', 1, 3, 20),
  take('coilgun', 'railgun', 0.45, 2, 20),
  take('arc: projector', 'arc', 1, 2.5, 20),
  take('arc: tesla', 'arc', 0.35, 1.5, 20, [3, 0.25]),
  take('thunder', 'thunder', 1, 6, 300),
  whistle('trainWhistle', 'depart', 600),
  whistle('trainWhistle', 'run', 400),
  whistle('trainWhistle', 'crossing', 400),
  whistle('trainWhistle', 'long', 250),
  whistle('trainWhistle', 'toot', 400),
  whistle('trainWhistle', 'danger', 60),
  whistle('raidWhistle', 'raid', 300),
  whistle('raidWhistle', 'toot', 150),
  whistle('raidWhistle', 'run', 150),
  whistle('raidWhistle', 'danger', 60),
  take('derail', 'derail', 1, 3, 150),
  take('trainBrakes', 'trainBrakes', 1, 5, 200),
  take('couplings: struck', 'couplings', 0.7, 2.5, 60),
  take('couplings: a long train left standing', 'couplings', 1, 3, 200),
  take('steam: an engine destroyed', 'steam', 1, 5, 150),
  take('monolithHorn: its prow comes into the frame', 'monolithHorn', 1, 5, 90),
  take('klaxon: its bays open', 'klaxon', 1, 3, 90),
  take('monolithFall: it destroys itself, a field behind', 'monolithFall', 1, 9, 300),
  take('heavyRocket: leaving its deck, a field behind', 'heavyRocket', 1, 4.5, 300),
  take('heavyInbound: on a Class II (3.4 s), its mark where cruise puts it', 'heavyInbound', 3.4, 4.5, 125),
  take('heavyInbound: on a Dreadnought (5.7 s)', 'heavyInbound', 5.7, 6.8, 125),
  take('laserLock: a heavy laser tower lays its lane (2 s)', 'laserLock', 2, 3),
  take('laserBeam: its beam strikes and rakes (1 s), 60 off', 'laserBeam', 1, 4, 60),
  take('detonation', 'detonation', 2, 10),
];

const HOLD_TAKES: HoldId[] = ['beam', 'scrape', 'burn', 'flame'];
const HOLD_SECONDS = 2;
/** The drive: idling, pulling away, cruising, flat out, on wrecked treads, then fording. Three seconds each. */
const DRIVES: [name: string, state: EngineState, wet: boolean][] = [
  ['engine: crawling', { speed: 0.15, load: 0.2, treadWear: 0, running: true }, false],
  ['engine: pulling away', { speed: 0.35, load: 1, treadWear: 0, running: true }, false],
  ['engine: cruise', { speed: 0.6, load: 0.5, treadWear: 0.1, running: true }, false],
  ['engine: flat out', { speed: 1, load: 0.9, treadWear: 0.1, running: true }, false],
  ['engine: wrecked treads', { speed: 0.4, load: 0.7, treadWear: 0.9, running: true }, false],
  ['engine: fording', { speed: 0.5, load: 0.7, treadWear: 0.1, running: true }, true],
];
const DRIVE_SECONDS = 3;
const MELTDOWN_SECONDS = 5;
/** A train (its wheels and its nearest engine): how fast it rolls, how hard the engine works, how far off, and whether it's in a tunnel. Four seconds each. */
const TRAINS: [name: string, roll: number, work: number, far: number, under: boolean][] = [
  ['train: alongside, full pace', 1, 1, 110, false],
  ['train: alongside, slowed', 0.5, 0.5, 110, false],
  ['train: across the field', 1, 1, 260, false],
  ['train: in a tunnel', 1, 1, 110, true],
  ['train: coasting cars, no engine', 0.6, 0, 110, false],
];
const TRAIN_SECONDS = 4;
/** A Monolith: how far behind its prow is, and whether it has the hull. Four seconds each; then it destroys itself and its loop fades. */
const MONOLITHS: [name: string, far: number, grind: boolean][] = [
  ['monolith: at the ceiling of the lead', 2000, false],
  ['monolith: half the lead gone', 300, false],
  ['monolith: at the heels', 40, false],
  ['monolith: it has the hull', 20, true],
];
const MONOLITH_SECONDS = 4;

/**
 * Every sound effect in turn, alone, through the game's `Synth`: the one-shots (`TAKES`), the held
 * sounds, the drive at each of its states, and the reactor running up to a meltdown. For judging
 * (and comparing) the sounds themselves; start times in the `.txt`.
 */
async function renderSounds(rate: number): Promise<Render> {
  const total = TAKES.reduce((a, t) => a + t.seconds, 0) + HOLD_TAKES.length * (HOLD_SECONDS + 1) + DRIVES.length * DRIVE_SECONDS + MELTDOWN_SECONDS + TRAINS.length * TRAIN_SECONDS + MONOLITHS.length * MONOLITH_SECONDS + 5;
  const ctx = new OfflineAudioContext(2, Math.ceil(total * rate), rate);
  const synth = new Synth(ctx as unknown as AudioContext, ctx.destination);
  // What happens when: one-shots as (time, play), and what to keep doing over a span.
  const shots: { t: number; go: () => void }[] = [];
  const spans: { from: number; to: number; each: () => void }[] = [];
  const log: string[] = [];
  let at = 0.1;
  const mark = (name: string) => log.push(`${at.toFixed(1).padStart(6)} s  ${name}`);
  for (const k of TAKES) {
    mark(`${k.name} (${k.sound} ${k.size}${k.fire ? `, ${k.fire.length} shots` : k.far === undefined ? ', on board' : `, ${k.far} off`})`);
    for (const f of k.fire ?? []) shots.push({ t: at + f.t, go: () => synth.play(f.sound, f.size, place({ x: 0, y: 0 }, f)) });
    const [count, every] = k.fire ? [0, 0] : (k.burst ?? [1, 0]);
    const placed = place({ x: 0, y: 0 }, k.far === undefined ? {} : { x: k.far, y: k.far * 0.3 });
    for (let i = 0; i < count; i++) shots.push({ t: at + i * every, go: () => synth.play(k.sound, k.size, placed, k.signal) });
    at += k.seconds;
  }
  for (const id of HOLD_TAKES) {
    mark(`${id} (held)`);
    const placed = place({ x: 0, y: 0 }, { x: 30, y: 10 });
    spans.push({ from: at, to: at + HOLD_SECONDS, each: () => synth.hold(id, placed) });
    at += HOLD_SECONDS + 1;
  }
  const quiet: ReactorState = { charge: 0.8, damage: 0, meltdown: 0 };
  shots.push({ t: at, go: () => synth.startMachine() });
  for (const [name, state, wet] of DRIVES) {
    mark(name);
    spans.push({ from: at, to: at + DRIVE_SECONDS, each: () => synth.update(state, wet, CRUISE_FRAC, quiet) });
    at += DRIVE_SECONDS;
  }
  mark('reactor: meltdown');
  const from = at;
  spans.push({
    from,
    to: at + MELTDOWN_SECONDS,
    each: () => synth.update(DRIVES[0]![1], false, CRUISE_FRAC, { charge: 0.8, damage: 0.6, meltdown: Math.min(1, (ctx.currentTime - from) / (MELTDOWN_SECONDS - 1)) }),
  });
  at += MELTDOWN_SECONDS;
  shots.push({ t: at, go: () => synth.stopMachine() });
  at += 1;
  for (const [name, roll, work, far, under] of TRAINS) {
    mark(name);
    const heard = place({ x: 0, y: 0 }, { x: far * 0.3, y: far });
    if (under) {
      heard.gain *= TUNNEL_SOUND.gain;
      heard.distance += TUNNEL_SOUND.muffle;
    }
    spans.push({ from: at, to: at + TRAIN_SECONDS, each: () => synth.setTrain({ roll, rolling: heard, work, engine: heard, lead: null, raider: null, danger: null }) });
    at += TRAIN_SECONDS;
  }
  const stood = { gain: 0, pan: 0, distance: 0 };
  // A step after the last span: in the span's own last step the span would run after it, and the train would roll on.
  const after = (2 * 128 * 4) / SAMPLE_RATE;
  shots.push({ t: at + after, go: () => synth.setTrain({ roll: 0, rolling: stood, work: 0, engine: stood, lead: null, raider: null, danger: null }) });
  at += 1;
  for (const [name, far, grind] of MONOLITHS) {
    mark(name);
    const heard = { ...place({ x: 0, y: 0 }, { x: -far, y: 0, carry: MONOLITH_SOUND.carry }), pan: 0 };
    spans.push({ from: at, to: at + MONOLITH_SECONDS, each: () => synth.setMonolith({ x: -far, y: 0, at: heard, grind, near: far < 200, bays: false }) });
    at += MONOLITH_SECONDS;
  }
  shots.push({ t: at + after, go: () => synth.setMonolith(null) });
  shots.sort((a, b) => a.t - b.t);

  let next = 0;
  everyStep(ctx, (128 * 4) / SAMPLE_RATE, (t, dt) => {
    // The held sounds fade when nothing triggers them (the game calls this every frame).
    synth.update({ speed: 0, load: 0, treadWear: 0, running: false }, false, CRUISE_FRAC, quiet);
    for (; next < shots.length && shots[next]!.t < t + dt; next++) shots[next]!.go();
    for (const s of spans) if (t >= s.from && t < s.to) s.each();
  });
  const audio = await ctx.startRendering();
  return { name: 'sounds', wav: toBase64(encodeWav([audio.getChannelData(0), audio.getChannelData(1)], audio.sampleRate)), log };
}

/** For each kind of sound: how far above the (ducked) music it lands, over its first `ONSET`. */
function audibility(sfx: readonly Sfx[], fx: Float32Array[], mu: Float32Array[], sr: number): string[] {
  const by = new Map<string, number[]>();
  const under: string[] = [];
  for (const e of sfx) {
    const from = Math.round(e.t * sr);
    const to = Math.min(fx[0]!.length, from + Math.round(ONSET * sr));
    const key = e.x === undefined ? `${e.sound} (on board)` : e.sound;
    const margin = rmsDb(fx, from, to) - rmsDb(mu, from, to);
    by.set(key, [...(by.get(key) ?? []), margin]);
    if (margin < 0) under.push(`  ${e.t.toFixed(2).padStart(6)} s  ${key} ${margin.toFixed(1)} dB`);
  }
  const lines = [...by].map(([key, v]) => {
    v.sort((a, b) => a - b);
    const f = (n: number) => n.toFixed(1).padStart(6);
    return `${key.padEnd(22)} ${String(v.length).padStart(3)}  worst ${f(v[0]!)}  median ${f(v[Math.floor(v.length / 2)]!)} dB`;
  });
  return [
    `Sound effects over the music in each sound's first ${ONSET * 1000} ms (sound, count, worst, median):`,
    ...lines.sort(),
    `Under the music (${under.length} of ${sfx.length}):`,
    ...under,
  ];
}
