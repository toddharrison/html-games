import Phaser from 'phaser';
import { stormy } from '../content/conditions';
import type { PlayerCommand } from '../sim/behemoth';
import type { SimEvent } from '../sim/events';
import type { World } from '../sim/world';
import { AlarmWatch, CueLimiter, cuesFor, engineState, HOLDS, MonolithWatch, monolithSound, place, reactorState, trainSound, WaveHorn, WHISTLE_RUN, WhistleClock, type Cue, type CueContext, type HoldId, type Listener, type SoundId } from './cues';
import { MusicPlayer, type RecordingLoader } from '@html-games/sound/music';
import { duckFor } from './music/duck';
import { HeatGauge } from './music/heat';
import { bakeLine, bakePiece, type PieceBake } from './music/bake';
import { BAND } from './music/orchestra';
import { PaceGauge } from './music/pace';
import { pieceRecordings, recordingStatus } from './music/recordings';
import type { Piece, VoiceId } from './music/score';
import { JUGGERNAUT, MONOLITH_DOWN, PIECES } from './music/scores';
import { bakeFromUrl, deskFromUrl, heatFromUrl, latencyFromUrl, musicFromUrl } from '../config';
import { latencyLine, lightTier } from './context';
import { deskPiece, deskRecordingBytes, deskSession, deskStatus } from './deskSession';
import { random } from './random';
import { Synth } from './synth';

/**
 * The battle's sound (SPEC §11.4): turns each frame's sim events into placed one-shots and keeps
 * the engine, treads, and reactor loops following the Behemoth's state. Heard from the Behemoth.
 * Trains have their own loops (wheels on the rails, an engine at work), and their engines whistle
 * now and then on the run (`WHISTLE_RUN`): the armored train's lead engine, and the nearest attack train's.
 * Also runs the music: the biome's piece, fed by a heat gauge, its tempo following the Behemoth's
 * speed (`PaceGauge`), ducking under the big sounds.
 * Render-side, like the effects; null when the browser has no Web Audio.
 */
/** Seconds the music takes to fade out after extraction. */
const MUSIC_OUTRO = 3;
/** The detonation: seconds of silence before the piece's `finale` stinger lands. */
const FINALE_DELAY = 3;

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

  private constructor(
    private readonly synth: Synth,
    private readonly out: AudioNode,
  ) {
    synth.startMachine();
  }

  static create(scene: Phaser.Scene): BattleAudio | null {
    const sm = scene.sound;
    if (!(sm instanceof Phaser.Sound.WebAudioSoundManager)) return null;
    const audio = new BattleAudio(new Synth(sm.context, sm.destination), sm.destination);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      audio.synth.destroy();
      audio.music?.destroy();
      audio.bake?.stop();
    });
    return audio;
  }

  /** The music starts with the first frame, once the battle's biome is known. */
  private startMusic(w: World): void {
    // Practice: `?music` picks another piece (or none), `?heat` holds the heat.
    const chosen = musicFromUrl();
    // A Pursuit plays the Monolith's piece, whatever the biome.
    const shipped = chosen && chosen !== 'off' ? chosen : w.monolith ? JUGGERNAUT : PIECES[w.terrain.recipe.biome];
    // `?desk`: the piece as the sound desk last saved it (its settings went onto the tables at boot).
    const desk = deskFromUrl() ? deskSession() : null;
    const piece = desk ? deskPiece(shipped, desk) : shipped;
    const heat = new HeatGauge((id) => id in piece.themes);
    this.heat = heat;
    if (chosen === 'off') return;
    const held = heatFromUrl();
    const read = held === undefined ? () => heat.read(w) : () => ({ ...heat.read(w), heat: w.lastStand ? 1 : held });
    // Only this piece's sound files, from now; the music doesn't wait for them. `?desk`: the desk's kept file of a name wins.
    const recordings = pieceRecordings(this.synth.ctx, piece, desk ? deskRecordingBytes() : undefined);
    this.recordings = { piece, loader: recordings };
    // The baked voices (the col legno; every struck voice on the slow-machine tier; `?bake=` to say) are rendered ahead, from now, at the context's own rate; each note plays live until its takes are ready.
    const bake = bakeFromUrl(undefined, lightTier(this.synth.ctx));
    this.bake = bake.length ? bakePiece(piece, bake, { seed: Math.floor(random() * 2 ** 31) }) : null;
    // A timer ticks it, so its bars keep coming whatever the frame rate.
    this.music = new MusicPlayer(this.synth.ctx, this.out, this.bake?.band ?? BAND, piece, read, {
      pace: () => this.pace.read(w.behemoth.chassis.speed, !!w.lastStand),
      recordings: recordings.sound,
    }).run();
    if (this.paused) this.music.setPaused(true);
    void this.bake?.start(this.synth.ctx.sampleRate).then(() => {
      for (const [, b] of this.bake?.bakes ?? []) if (b.status.error) console.warn(`The music plays its notes live: the bake failed (${b.status.error}).`);
    });
  }

  handle(events: readonly SimEvent[], w: World, wet: (x: number, y: number) => boolean): void {
    if (!this.heat) this.startMusic(w);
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
      if (duck) this.music?.duck(duck);
    }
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
    if (this.dead) return;
    const cruiseFrac = b.chassis.speed.cruise / b.chassis.speed.top;
    this.synth.update(engineState(b, cmd), wet(b.x, b.y), cruiseFrac, reactorState(b, this.fuseStart));
  }

  /** Salvage reaching the hull (render-side: the motes land after the sim banks it). */
  pickup(amount: number): void {
    if (this.dead) return;
    this.sound([{ sound: 'pickup', size: Math.min(1, 0.4 + amount / 30) }]);
  }

  /** The output's latency for the debug overlay: what was asked for, and what the browser gave. */
  latencyStatus(): string {
    return latencyLine(this.synth.ctx, latencyFromUrl());
  }

  /** The music's state for the debug overlay. */
  musicStatus(): string | null {
    const m = this.music;
    if (!m) return null;
    if (!m.last) return 'MUSIC -';
    const { input, plan, pace } = m.last;
    const extra = [...input.themes, ...plan.stingers.map((s) => `[${s.id}]`)].join(' ');
    const recorded = this.recordings ? recordingStatus(this.recordings.piece, this.recordings.loader, plan.layers) : '';
    return `MUSIC L${plan.level}${plan.leaving.length ? ' FADE' : ''} HEAT ${input.heat.toFixed(2)} TEMPO ${Math.round(pace * 100)}%${m.playing ? '' : ' OFF'}${recorded}${extra ? ` ${extra}` : ''}${deskFromUrl() ? ` ${deskStatus()}` : ''}`;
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
