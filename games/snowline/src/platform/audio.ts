// Sound (SPEC 12.3, docs/spec/12-sound.md): the valley as the kid hears it, synthesized with WebAudio
// (recordings, once approved, in their place: platform/samples.ts). What can be heard comes from the
// simulation (`sim/hearing.ts`); platform/ambience.ts plays it. Every sim event passes through `event`
// for the effects (platform/effects.ts), thunder after lightning, and the music at moments that matter.
// The mix is in layers, each with its own volume in the settings (`PARTS`): the background (weather, water,
// a fire), wildlife, the kid's own sounds, and music. The browser only allows sound after a key or click,
// so `start` is called on the first one. `render` plays a moment offline into a buffer, for `npm run listen`.

import { FLIGHT_MINUTES } from '../content/arc.ts';
import { MIN } from '../content/balance.ts';
import { flightNow } from '../sim/arc.ts';
import type { Hearing } from '../sim/hearing.ts';
import type { GameState, SimEvent } from '../sim/state.ts';
import { settings } from '../ui/dom.ts';
import { Ambience } from './ambience.ts';
import { effect } from './effects.ts';
import { playPiece } from './music.ts';
import { Samples } from './samples.ts';
import { filter, Layer, looped, makeVerb, noiseBuffers, rand, textures, type Kit } from './synth.ts';
import { TUNE } from './tune.ts';

/** Above this game speed (asleep, hours passing in seconds) the valley goes quiet. */
const QUIET_ABOVE = 20;

/** The layers of the mix, each with its own volume (0–1) in the settings. */
/** The music is off for now (2026-11-28, the user: "disable all music for now"); true plays the pieces again. */
const MUSIC_ON = false;

export const PARTS = ['bed', 'life', 'acts', 'music'] as const;
export type Part = (typeof PARTS)[number];

export class Sound {
  private ctx: BaseAudioContext | null = null;
  private master: GainNode | null = null;
  /** The kid's own sounds (steps, work, what happens to them) play here. */
  private kit: Kit | null = null;
  private buses: Partial<Record<Part, GainNode[]>> = {};
  private ambience: Ambience | null = null;
  private drone: Layer | null = null;
  private recordedPlane = false;
  /** The bus everything ambient goes through: snow on the ground softens it. */
  private soft: BiquadFilterNode | null = null;
  private softGain: GainNode | null = null;
  private readonly samples = new Samples();
  /** Resolves when the recordings are decoded and the ambience is built on them. */
  private ready: Promise<void> = Promise.resolve();
  /** Pieces already played this run (each plays once). */
  private played = new Set<string>();
  muted = settings.get<boolean>('muted', false);
  volume = settings.get<number>('volume', 0.8);
  /** How loud each layer is. (Music used to be a switch: off there is 0 here.) */
  levels: Record<Part, number> = { bed: 1, life: 1, acts: 1, music: settings.get<boolean>('music', true) ? 1 : 0, ...settings.get<Partial<Record<Part, number>>>('levels', {}) };

  /** Create the audio graph (on the first key or click), or on a context given (offline). */
  start(given?: BaseAudioContext): void {
    if (this.ctx && !given) return;
    try {
      const ctx = given ?? new AudioContext();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.muted && !given ? 0 : this.volume;
      // A gentle limiter, so thunder and a fall together never clip.
      const limit = ctx.createDynamicsCompressor();
      limit.threshold.value = -10;
      limit.knee.value = 8;
      limit.ratio.value = 4;
      this.master.connect(limit).connect(ctx.destination);
      this.soft = filter(ctx, 'lowpass', 18000, 0.5);
      this.softGain = ctx.createGain();
      // The top end taken down a little all the time: the user found everything too harsh.
      this.soft.connect(filter(ctx, 'highshelf', 4500, 0.7, -3.5)).connect(this.softGain).connect(this.master);
      const verb = makeVerb(ctx, this.soft);
      const sources = { ctx, ...noiseBuffers(ctx), ...textures(ctx) };
      // A layer of the mix: what's sent straight out and what's sent into the echo both follow its volume.
      const bus = (part: Part, to: AudioNode): Kit => {
        const out = ctx.createGain();
        const send = ctx.createGain();
        out.gain.value = send.gain.value = this.levels[part];
        out.connect(to);
        send.connect(verb);
        this.buses[part] = [out, send];
        return { ...sources, out, verb: send };
      };
      this.kit = bus('acts', this.soft);
      const bed = bus('bed', this.soft);
      const life = bus('life', this.soft);
      bus('music', this.master);
      // The ambience is built when the recordings are in (a moment), so each voice knows whether it has one.
      const acts = this.kit;
      this.ready = this.samples.load(ctx).then(() => {
        this.ambience = new Ambience(bed, life, this.samples);
        // The search aircraft: a recorded propeller plane, duller the farther off it is; or a low drone.
        const plane = this.samples.loop('plane');
        this.recordedPlane = !!plane;
        this.drone = plane ? new Layer(acts, looped(acts, plane), [filter(ctx, 'lowpass', 600)], 0, 0.25) : new Layer(acts, looped(acts, acts.brown), [filter(ctx, 'bandpass', 110, 6)]);
      });
    } catch {
      this.ctx = null;
    }
  }

  setMuted(m: boolean): void {
    this.muted = m;
    settings.set('muted', m);
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : this.volume, this.ctx.currentTime, 0.1);
  }

  setVolume(v: number): void {
    this.volume = v;
    settings.set('volume', v);
    if (this.master && this.ctx && !this.muted) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.1);
  }

  setLevel(part: Part, v: number): void {
    this.levels[part] = v;
    settings.set('levels', this.levels);
    if (this.ctx) for (const g of this.buses[part] ?? []) g.gain.setTargetAtTime(v, this.ctx.currentTime, 0.1);
  }

  /** A new run: every piece may play again. */
  newRun(): void {
    this.played.clear();
  }

  /** Every frame: the valley as the kid hears it now (`heard`), or quiet (menus, asleep, the run over). */
  update(s: GameState | null, speed: number, heard: Hearing | null): void {
    const ctx = this.ctx;
    if (!ctx || !this.ambience) return;
    const quiet = !s || s.over || speed > QUIET_ABOVE;
    const asleep = !!s?.sleep && !s.sleep.awake;
    const h = quiet ? null : heard;
    this.ambience.update(h);
    // Snow on the ground and falling softens everything; asleep, the world is far away.
    const soft = h?.beds.softened ?? 0;
    this.soft!.frequency.setTargetAtTime(18000 - 15000 * soft - (asleep ? 12000 : 0), ctx.currentTime, 0.8);
    this.softGain!.gain.setTargetAtTime((1 - 0.35 * soft) * (asleep ? 0.5 : 1), ctx.currentTime, 0.8);
    // An aircraft comes from far off, passes over, and goes: 0.2 at each end of its pass, 1 overhead.
    const flight = s && !quiet ? flightNow(s) : null;
    // (An early search flight never comes over: it's only ever a far drone past the ridges.)
    const pass = flight ? 1 - Math.abs((s!.tick - flight.t) / (FLIGHT_MINUTES * MIN) - 0.5) * 1.6 : 0;
    const over = TUNE.plane || (flight && !flight.late ? Math.min(0.3, pass * 0.3) : pass);
    if (this.drone) {
      this.drone.set(over * (this.recordedPlane ? 0.5 * over : 0.06), 1.5);
      if (this.recordedPlane) this.drone.tune(0, 350 + 3500 * over * over, 1.5);
    }
  }

  /** A sim event: the effects, thunder after lightning, and music at the moments that matter. */
  event(e: SimEvent, s?: GameState): void {
    const ctx = this.ctx;
    const kit = this.kit;
    if (!ctx || !kit) return;
    // A strike close by cracks at once; any other flash rumbles in after a moment.
    if (e.type === 'lightning') this.ambience?.lightning(e.near ? 0.12 : rand(0.3, 3));
    effect(kit, e);
    const piece =
      e.type === 'fire-lit' && s && (s.memory['fires-lit'] ?? 0) <= 1 ? 'fire' : e.type === 'viewpoint' ? 'view' : e.type === 'snow' ? 'snow' : e.type === 'over' && e.kind === 'rescue' ? 'rescue' : '';
    if (MUSIC_ON && piece && !this.played.has(piece) && this.levels.music > 0) {
      this.played.add(piece);
      playPiece(ctx, this.buses.music![0]!, piece);
    }
  }

  /**
   * Play a moment offline (npm run listen): `seconds` of what the kid hears at `s`, held still, into a
   * stereo buffer. The hearing is worked out by the caller (it doesn't change while the state is held).
   */
  static async render(s: GameState, heard: Hearing, seconds: number, events: { at: number; e: SimEvent }[] = []): Promise<AudioBuffer> {
    const rate = 44100;
    const ctx = new OfflineAudioContext(2, Math.ceil(rate * seconds), rate);
    const sound = new Sound();
    sound.muted = false;
    sound.volume = 0.8;
    sound.levels = { bed: 1, life: 1, acts: 1, music: 1 };
    sound.start(ctx);
    await sound.ready;
    const step = 1 / 30;
    for (let t = 0; t < seconds; t += step) {
      const at = t;
      void ctx.suspend(at).then(() => {
        sound.update(s, 1, heard);
        for (const x of events) if (x.at >= at && x.at < at + step) sound.event(x.e, s);
        void ctx.resume();
      });
    }
    return ctx.startRendering();
  }
}
