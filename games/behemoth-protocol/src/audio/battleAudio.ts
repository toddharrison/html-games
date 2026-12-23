import Phaser from 'phaser';
import { stormy } from '../content/conditions';
import type { Latency, PieceId } from '../content/sound';
import type { PlayerCommand } from '../sim/behemoth';
import type { SimEvent } from '../sim/events';
import type { World } from '../sim/world';
import { AlarmWatch, CueLimiter, cuesFor, engineState, HOLDS, MonolithWatch, monolithSound, place, reactorState, trainSound, WaveHorn, WHISTLE_RUN, WhistleClock, type Cue, type CueContext, type HoldId, type Listener, type SoundId } from './cues';
import { clockGap, watchContext, type ContextWatch } from '@html-games/sound';
import { MusicPlayer, type MusicInput, type RecordingLoader } from '@html-games/sound/music';
import { duckFor } from './music/duck';
import { HeatGauge } from './music/heat';
import { bakeLine, bakePiece, bakeVoices, type PieceBake } from './music/bake';
import { BAND } from './music/orchestra';
import { PaceGauge } from './music/pace';
import { pieceRecordings, recordingStatus } from './music/recordings';
import type { Piece, VoiceId } from './music/score';
import { battlePiece, MONOLITH_DOWN } from './music/scores';
import { audioLines, lightTier, musicPlace, spread, type SoundHealth, type Spread } from './context';
import { deskPiece, deskRecordingBytes, deskSession, deskStatus } from './deskSession';
import { random } from './random';
import { Synth } from './synth';

/**
 * The battle's sound (SPEC §11.4): turns each frame's sim events into placed one-shots and keeps
 * the engine, treads, and reactor loops following the Behemoth's state. Heard from the Behemoth.
 * Trains have their own loops (wheels on the rails, an engine at work), and their engines whistle
 * now and then on the run (`WHISTLE_RUN`): the armored train's lead engine, and the nearest attack train's.
 * Also runs the music: the biome's piece, fed by a heat gauge, its tempo following the Behemoth's
 * speed (`PaceGauge`), ducking under the big sounds. The music is made on its own audio context where the game has
 * one (audio/context.ts `musicPlace`), else on the effects': nothing in the graph crosses between them, and what
 * ties them in time (the duck, the finale, the pause) is each one's "now" on its own clock, asked for together.
 * Render-side, like the effects; null when the browser has no Web Audio.
 */
/** Seconds the music takes to fade out after extraction. */
const MUSIC_OUTRO = 3;
/** The detonation: seconds of silence before the piece's `finale` stinger lands. */
const FINALE_DELAY = 3;
/** Seconds between readings of the music's clock against the effects' (the effects' clock). */
const GAP_EVERY = 1;

/**
 * What the page asks of a battle's sound, handed in by the scene that makes it from the page's
 * setup: nothing here reads the address.
 */
export interface SoundAsk {
  /** `?music=`: another piece by its id, or none (`off`); undefined, the battle's own. The piece is found where the music starts (`battlePiece`). */
  music: PieceId | 'off' | undefined;
  /** `?heat=`: the music's heat held at this; undefined, read off the battle. */
  heat: number | undefined;
  /** `?desk`: the piece as the sound desk last saved it. */
  desk: boolean;
  /** `?bake=` as written (null without it): the voices are worked out here (`bakeVoices`), where the music's context's tier is known. */
  bake: string | null;
  /** `?latency=`: the output buffer asked for, for the debug overlay's line. */
  latency: Latency;
}

export class BattleAudio {
  private readonly alarms = new AlarmWatch();
  private readonly limiter = new CueLimiter();
  private readonly waveHorn = new WaveHorn();
  private listener: Listener = { x: 0, y: 0 };
  private fuseStart: number | null = null;
  private readonly whistles = { main: new WhistleClock(WHISTLE_RUN.main), raid: new WhistleClock(WHISTLE_RUN.raid) };
  /** An engine was bearing down on the hull last frame (its danger signal sounds once, as that begins). */
  private warned = false;
  private readonly monolithWatch = new MonolithWatch();
  private dead = false;
  private paused = false;
  private music: MusicPlayer<VoiceId> | null = null;
  /** The playing piece's recordings (the wind), fetched and decoded as its music starts. */
  private recordings: { piece: Piece; loader: RecordingLoader } | null = null;
  private heat: HeatGauge | null = null;
  /** `?bake`: the piece's baked voices, rendered ahead as its music starts. */
  private bake: PieceBake | null = null;
  private readonly pace = new PaceGauge();
  /** Where the music is made: its own context (`musicPlace`), or the effects' (and the effects' from the moment its own won't start). */
  private place: { ctx: AudioContext; out: AudioNode };
  /** The piece and what it is fed, kept to make it again on the effects' context if its own won't start. */
  private score: { piece: Piece; read: () => MusicInput; bytes?: ReturnType<typeof deskRecordingBytes>; w: World } | null = null;
  /** What each context says of its own work over the battle, and the music's clock against the effects'. */
  private readonly watch: { effects: ContextWatch; music: ContextWatch | null };
  private gap: Spread | undefined;
  private nextGap = 0;

  private constructor(
    private readonly synth: Synth,
    private readonly out: AudioNode,
    private readonly asked: SoundAsk,
  ) {
    synth.startMachine();
    this.place = musicPlace(synth.ctx) ?? { ctx: synth.ctx, out };
    this.watch = { effects: watchContext(synth.ctx), music: this.place.ctx === synth.ctx ? null : watchContext(this.place.ctx) };
  }

  static create(scene: Phaser.Scene, asked: SoundAsk): BattleAudio | null {
    const sm = scene.sound;
    if (!(sm instanceof Phaser.Sound.WebAudioSoundManager)) return null;
    const audio = new BattleAudio(new Synth(sm.context, sm.destination), sm.destination, asked);
    // Nothing of the battle is left connected or running on either context.
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      audio.synth.destroy();
      audio.music?.destroy();
      audio.bake?.stop();
      audio.watch.effects.stop();
      audio.watch.music?.stop();
    });
    return audio;
  }

  /** The music starts with the first frame, once the battle's biome is known. */
  private startMusic(w: World): void {
    // Practice: `?music` picks another piece (or none), `?heat` holds the heat.
    const chosen = this.asked.music;
    // A Pursuit plays the Monolith's piece, whatever the biome.
    const shipped = battlePiece(chosen, Boolean(w.monolith), w.terrain.recipe.biome);
    // `?desk`: the piece as the sound desk last saved it (its settings went onto the tables at boot).
    const desk = this.asked.desk ? deskSession() : null;
    const piece = desk ? deskPiece(shipped, desk) : shipped;
    const heat = new HeatGauge((id) => id in piece.themes);
    this.heat = heat;
    if (chosen === 'off') return;
    const held = this.asked.heat;
    const read = held === undefined ? () => heat.read(w) : () => ({ ...heat.read(w), heat: w.lastStand ? 1 : held });
    // `?desk`: the desk's kept file of a name wins.
    this.score = { piece, read, ...(desk ? { bytes: deskRecordingBytes() } : {}), w };
    // The baked voices (the col legno; every struck voice on the slow-machine tier; `?bake=` to say) are rendered ahead, from now, at the music's context's own rate; each note plays live until its takes are ready.
    const bake = bakeVoices(this.asked.bake, lightTier(this.place.ctx));
    this.bake = bake.length ? bakePiece(piece, bake, { seed: Math.floor(random() * 2 ** 31) }) : null;
    this.playMusic();
    void this.bake?.start(this.place.ctx.sampleRate).then(() => {
      for (const [, b] of this.bake?.bakes ?? []) if (b.status.error) console.warn(`The music plays its notes live: the bake failed (${b.status.error}).`);
    });
  }

  /** The piece's player and its recordings, on the music's context. */
  private playMusic(): void {
    const { piece, read, bytes, w } = this.score!;
    const { ctx, out } = this.place;
    // Only this piece's sound files, from now, decoded on the context that plays them; the music doesn't wait for them.
    const recordings = pieceRecordings(ctx, piece, bytes);
    this.recordings = { piece, loader: recordings };
    // A timer ticks it, so its bars keep coming whatever the frame rate.
    this.music = new MusicPlayer(ctx, out, this.bake?.band ?? BAND, piece, read, {
      pace: () => this.pace.read(w.behemoth.chassis.speed, !!w.lastStand),
      recordings: recordings.sound,
    }).run();
    if (this.paused) this.music.setPaused(true);
  }

  /** The music's own context wouldn't start with the effects' (main.ts, `shareMusic`): the piece begins again on the effects'. */
  private shareMusic(): void {
    this.music?.destroy();
    this.watch.music?.stop();
    this.watch.music = null;
    this.gap = undefined;
    this.place = { ctx: this.synth.ctx, out: this.out };
    if (this.score) this.playMusic();
  }

  handle(events: readonly SimEvent[], w: World, wet: (x: number, y: number) => boolean): void {
    if (!this.heat) this.startMusic(w);
    if (this.place.ctx !== this.synth.ctx && !musicPlace(this.synth.ctx)) this.shareMusic();
    this.heat!.observe(events, w.time);
    const b = w.behemoth;
    this.pace.observe(b.vx, w.time);
    // The battlefield's middle is the screen's: the camera doesn't move sideways.
    if (!b.destroyed) this.listener = { x: b.x, y: b.y, center: w.terrain.height / 2 };
    const ctx: CueContext = { tileSize: w.terrain.tileSize, wet };
    const cues: Cue[] = [];
    for (const ev of events) {
      if (ev.type === 'wave' && !this.waveHorn.sounds(ev.units, w.time)) continue;
      cues.push(...cuesFor(ev, ctx));
      if (ev.type === 'componentDamaged') {
        const alarm = this.alarms.check(b, ev.component);
        if (alarm) cues.push(alarm);
      } else if (ev.type === 'reactorCritical') this.fuseStart = ev.fuse;
      else if (ev.type === 'extracted') this.music?.fadeOut(MUSIC_OUTRO);
      // The Monolith's fall: the score's one bright chord, on the next bar.
      else if (ev.type === 'monolithDestroyed') this.music?.cue(MONOLITH_DOWN);
      else if (ev.type === 'detonation') {
        this.dead = true;
        this.synth.stopMachine();
        // The music stops dead, and after a silence the finale lands.
        this.music?.finale('finale', FINALE_DELAY);
      }
    }
    this.sound(cues);
  }

  /** Places the cues for the listener and plays what the limiter lets through, ducking the music under the big ones. */
  private sound(cues: readonly Cue[]): void {
    const items = cues.map((cue) => ({ cue, at: place(this.listener, cue) }));
    for (const { cue, at } of this.limiter.filter(items, this.synth.ctx.currentTime)) {
      if (HOLDS.has(cue.sound)) {
        this.synth.hold(cue.sound as HoldId, at);
        continue;
      }
      this.synth.play(cue.sound as SoundId, cue.size, at, cue.signal);
      const duck = duckFor(cue.sound as SoundId, cue.size, at);
      if (duck) this.music?.duck(duck, this.duckAt());
    }
  }

  /**
   * On a context of its own the music's "now" may be heard up to an output buffer before the effects' (a buffer is
   * worked out a quantum at a time, and the two contexts' are not at the same quantum at every moment): the duck is
   * put that much later on the music's clock, so it lands with the sound that asks for it. None on one context.
   */
  private duckAt(): number | undefined {
    if (this.place.ctx === this.synth.ctx) return undefined;
    const gap = clockGap(this.synth.ctx, this.place.ctx);
    return gap !== undefined && gap < 0 ? this.place.ctx.currentTime - gap : undefined;
  }

  update(w: World, cmd: PlayerCommand, wet: (x: number, y: number) => boolean): void {
    const b = w.behemoth;
    const c = w.condition;
    this.synth.setWeather(c ? (stormy(c.id) ? 'storm' : 'night') : null, c?.squall ?? 0);
    // The trains roll on whatever has become of the Behemoth.
    const train = trainSound(w, this.listener);
    this.synth.setTrain(train);
    if (train) {
      const due: (Cue | null)[] = [this.whistles.main.tick(w.time, train.lead, random), this.whistles.raid.tick(w.time, train.raider, random)];
      const d = train.danger;
      if (d && !this.warned) due.push({ sound: d.raid ? 'raidWhistle' : 'trainWhistle', size: 1, x: d.x, y: d.y, carry: WHISTLE_RUN.main.carry, signal: 'danger' });
      this.warned = !!d;
      this.sound(due.filter((cue) => cue !== null));
    }
    // So does a Monolith.
    const monolith = monolithSound(w, this.listener);
    this.synth.setMonolith(monolith);
    this.sound(this.monolithWatch.check(monolith));
    this.readGap();
    if (this.dead) return;
    const cruiseFrac = b.chassis.speed.cruise / b.chassis.speed.top;
    this.synth.update(engineState(b, cmd), wet(b.x, b.y), cruiseFrac, reactorState(b, this.fuseStart));
  }

  /** Salvage reaching the hull (render-side: the motes land after the sim banks it). */
  pickup(amount: number): void {
    if (this.dead) return;
    this.sound([{ sound: 'pickup', size: Math.min(1, 0.4 + amount / 30) }]);
  }

  /** Now and then, the music's clock against the effects': how much later a sound started now on it is heard. */
  private readGap(): void {
    const now = this.synth.ctx.currentTime;
    if (!this.watch.music || now < this.nextGap) return;
    this.nextGap = now + GAP_EVERY;
    const gap = clockGap(this.synth.ctx, this.place.ctx);
    if (gap !== undefined) this.gap = spread(this.gap, gap);
  }

  /** What each context has said of its own work since the battle began (for the debug overlay and `?perf`). */
  health(): SoundHealth {
    return { effects: this.watch.effects.read(), music: this.watch.music?.read() ?? null, ...(this.gap ? { gap: this.gap } : {}) };
  }

  /** The debug overlay's AUDIO lines: each context's latency and rate, and what each says of its work. */
  audioStatus(): string[] {
    return audioLines(this.synth.ctx, this.asked.latency, this.health());
  }

  /** The music's state for the debug overlay. */
  musicStatus(): string | null {
    const m = this.music;
    if (!m) return null;
    if (!m.last) return 'MUSIC -';
    const { input, plan, pace } = m.last;
    const extra = [...input.themes, ...plan.stingers.map((s) => `[${s.id}]`)].join(' ');
    const recorded = this.recordings ? recordingStatus(this.recordings.piece, this.recordings.loader, plan.layers) : '';
    return `MUSIC L${plan.level}${plan.leaving.length ? ' FADE' : ''} HEAT ${input.heat.toFixed(2)} TEMPO ${Math.round(pace * 100)}%${m.playing ? '' : ' OFF'}${recorded}${extra ? ` ${extra}` : ''}${this.asked.desk ? ` ${deskStatus()}` : ''}`;
  }

  /** `?bake`'s state for the debug overlay, or null when nothing is baked. */
  bakeStatus(): string | null {
    return this.bake && bakeLine(this.bake.bakes);
  }

  setPaused(paused: boolean): void {
    if (paused === this.paused) return;
    this.paused = paused;
    this.synth.setPaused(paused);
    this.music?.setPaused(paused);
  }
}
