// The sound desk: a game's music on the stands, played by the game's own player and director, with the
// fight in the desk's hands (how hot it is, what is on the field, what happens next) and every setting
// of the sound open to change while it plays. This is the desk without its page: what is playing, what
// has been changed, and the session that keeps it (`ui.ts` draws it).
//
// - The piece being worked on is a copy of the game's (`revise`), changed in place, so the player hears a
//   change at the next bar line.
// - A setting is changed in the game's own table. What reads the table for every note hears it at once;
//   the engine eases to a seat or bus setting (`retune`); what is built once takes a new engine from the
//   next bar (`rebuild`), a moment after the last change so a dragged slider doesn't make one per pixel.
// - The session (`session.ts`) is kept in the browser after every change, and is what a file holds.
//
// Live only: it makes its own `AudioContext`, on the first click that needs one.

import { barEvents, type MusicInput, type NoteEvent } from '../music/director.ts';
import { MusicEngine, type Duck } from '../music/engine.ts';
import { layout, pieceMidi, readPieceMidi, type PieceRead } from '../music/exchange.ts';
import { MusicPlayer, type PlannedBar } from '../music/player.ts';
import { barSeconds, parse, voicesOf, type Piece } from '../music/score.ts';
import type { DeskContent, DeskPiece, DeskScript, DeskTable } from './content.ts';
import { browserStorage, emptySession, isEmpty, readSession, report, revise, sessionKey, storedSession, takeRead, type DeskSession, type PartEdit, type PieceEdit, type Taken } from './session.ts';
import { Settings, type SettingValue } from './settings.ts';
import { db } from '../stats.ts';

/** What changed, for whoever draws the desk. */
export type Change = 'piece' | 'parts' | 'settings' | 'fight' | 'play' | 'bar' | 'session';

/** Bars of the past the desk remembers, for its timeline. */
export const HISTORY = 96;
/** Seconds after the last change to something built once before the new engine is made. */
const REBUILD_AFTER = 0.25;
/** Seconds a one-off (an audition, a stinger alone) is left to ring before its engine is taken apart. */
const RING = 8;

/** What bringing a MIDI file in did. */
export interface Imported<Voice extends string> {
  piece: string;
  read: PieceRead<Voice>;
  /** Null if nothing of the file could be read against the piece (another meter): nothing was changed. */
  taken: Taken | null;
  /** What the piece then couldn't play (`revise`). */
  problems: string[];
}

export class Desk<Voice extends string> {
  readonly content: DeskContent<Voice>;
  readonly settings: Settings;
  session: DeskSession;
  /** The piece on the stands. */
  pieceId: string;
  /** It as the player reads it: one object for the desk's life, its contents replaced as the session changes. */
  readonly live: Piece<Voice>;
  /** What of the session the piece couldn't play. */
  problems: string[] = [];

  /** The heat held by hand, before bumps. */
  heat = 0;
  /** What is on the field that has a theme. */
  readonly present = new Set<string>();
  /** The desk's own tempo against the written one, for a game with no pace of its own. */
  tempo = 1;
  /** Listening only: neither is part of the session. */
  readonly muted = new Set<string>();
  readonly solo = new Set<string>();
  /** Paused as the game pauses: faded, its bars going on underneath. Set by `pause`. */
  paused = false;

  ctx: AudioContext | null = null;
  /** Everything the desk plays goes here (the listening volume), the game's own sounds included. */
  out: GainNode | null = null;
  player: MusicPlayer<Voice> | null = null;
  /** The bars planned since Play, oldest first, the newest perhaps not yet sounding. */
  readonly history: PlannedBar[] = [];
  /** The scripted run under way, and how far in it is. */
  script: { def: DeskScript<Voice>; bar: number; frame: ((seconds: number) => void) | null } | null = null;

  private readonly voices: readonly Voice[];
  private readonly storage: Storage | undefined;
  private readonly listeners: ((what: Change) => void)[] = [];
  private analyser: AnalyserNode | null = null;
  private scope: Float32Array<ArrayBuffer> | null = null;
  private ended: string[] = [];
  private bumped = 0;
  private bumpedAt = 0;
  private rebuildAt: number | null = null;
  private voicing = '';

  constructor(content: DeskContent<Voice>, storage: Storage | undefined = browserStorage()) {
    this.content = content;
    this.storage = storage;
    this.voices = Object.keys(content.band.seats) as Voice[];
    this.settings = new Settings(Object.fromEntries(content.tables.map((t) => [t.id, t.root])));
    this.session = storedSession(content.slug, storage) ?? emptySession(content.slug);
    this.settings.apply(this.session.settings);
    this.session.settings = this.settings.overrides();
    this.pieceId = content.pieces[0]!.id;
    this.live = {} as Piece<Voice>;
    this.refresh();
  }

  on(listener: (what: Change) => void): void {
    this.listeners.push(listener);
  }

  private tell(what: Change): void {
    for (const l of this.listeners) l(what);
  }

  // The piece.

  get shipped(): DeskPiece<Voice> {
    return this.content.pieces.find((p) => p.id === this.pieceId)!;
  }

  get edit(): PieceEdit {
    return this.session.pieces[this.pieceId] ?? {};
  }

  /** Puts another piece on the stands. If one was playing, the new one starts. */
  select(id: string): void {
    if (id === this.pieceId || !this.content.pieces.some((p) => p.id === id)) return;
    const playing = this.playing;
    this.stop();
    this.pieceId = id;
    this.muted.clear();
    this.solo.clear();
    this.refresh();
    for (const theme of [...this.present]) if (!this.live.themes[theme]) this.present.delete(theme);
    this.tell('piece');
    if (playing) this.play();
  }

  /** The working piece again from the piece as shipped and the session. */
  private refresh(): void {
    this.problems = [];
    Object.assign(this.live, revise(this.shipped.piece, this.session.pieces[this.pieceId], { voices: this.voices, problems: this.problems }));
    // A voice the engine has no channel for yet needs a new engine.
    const was = this.voicing;
    this.voicing = [...voicesOf(this.live)].sort().join(' ');
    if (this.player && this.voicing !== was) this.player.rebuild();
  }

  /** Changes a part: its gain, its voice, the levels it plays at. A value that is the score's own is no longer a change. */
  editPart(name: string, change: Partial<PartEdit>): void {
    const was = layout(this.shipped.piece).parts.find((p) => p.name === name);
    const e: PartEdit = { ...this.edit.parts?.[name], ...change };
    const levels = this.shipped.piece.levels.flatMap((ids, level) => (ids.includes(name) ? [level] : []));
    if (was && e.gain === was.gain) delete e.gain;
    if (was && e.voice === was.voice) delete e.voice;
    if (was && e.levels && e.levels.length === levels.length && e.levels.every((l) => levels.includes(l))) delete e.levels;
    for (const k of Object.keys(e) as (keyof PartEdit)[]) if (e[k] === undefined) delete e[k];
    const parts = { ...this.edit.parts };
    if (Object.keys(e).length) parts[name] = e;
    else delete parts[name];
    this.setEdit({ ...this.edit, parts });
    this.tell('parts');
  }

  /** Changes the piece's tempo or its thresholds; `undefined` puts the score's back. */
  editPiece(change: Pick<PieceEdit, 'tempo' | 'thresholds'>): void {
    const e: PieceEdit = { ...this.edit, ...change };
    const piece = this.shipped.piece;
    if (e.tempo === undefined || e.tempo === piece.tempo) delete e.tempo;
    if (e.thresholds === undefined || e.thresholds.every((t, i) => t === piece.thresholds[i])) delete e.thresholds;
    this.setEdit(e);
    this.tell('parts');
  }

  /** The piece, or one part of it, back as the score has it. */
  resetPiece(part?: string): void {
    if (part === undefined) this.setEdit({});
    else {
      const parts = { ...this.edit.parts };
      delete parts[part];
      this.setEdit({ ...this.edit, parts });
    }
    this.tell('parts');
  }

  private setEdit(e: PieceEdit): void {
    if (e.parts && Object.keys(e.parts).length === 0) delete e.parts;
    if (Object.keys(e).length) this.session.pieces[this.pieceId] = e;
    else delete this.session.pieces[this.pieceId];
    this.refresh();
    this.save();
  }

  /**
   * Brings in a MIDI file that came back from a DAW. It is read against the piece its name names
   * (`advance.mid`), or the one on the stands, as shipped; that piece is put on the stands.
   */
  importMidi(bytes: Uint8Array, fileName = ''): Imported<Voice> {
    const named = this.content.pieces.find((p) => fileName.toLowerCase().includes(p.id.toLowerCase()));
    if (named) this.select(named.id);
    const read = readPieceMidi(bytes, this.shipped.piece);
    // Nothing read at all (the file is in another meter): the piece is left as it is.
    const taken = read.parts.length ? takeRead(this.edit, read) : null;
    if (taken) {
      this.setEdit(taken.edit);
      this.tell('parts');
    }
    return { piece: this.pieceId, read, taken, problems: [...this.problems] };
  }

  /** The piece as it stands, as a MIDI file laid out for a DAW. */
  midi(): Uint8Array {
    return pieceMidi(this.live);
  }

  // The settings.

  table(id: string): DeskTable | undefined {
    return this.content.tables.find((t) => t.id === id);
  }

  /** Changes a setting, and has it heard. */
  setting(table: string, path: string, value: SettingValue): void {
    if (!this.settings.set(table, path, value)) return;
    this.heard(this.table(table)?.takes);
    this.session.settings = this.settings.overrides();
    this.save();
    this.tell('settings');
  }

  /** A setting, a table, or every setting back to the game's own. */
  resetSettings(table?: string, path?: string): void {
    this.settings.reset(table, path);
    for (const t of this.content.tables) if (!table || t.id === table) this.heard(t.takes);
    this.session.settings = this.settings.overrides();
    this.save();
    this.tell('settings');
  }

  private heard(takes: DeskTable['takes']): void {
    if (takes === 'retune' || takes === 'rebuild') this.player?.engine.retune();
    if (takes === 'rebuild' && this.ctx) this.rebuildAt = this.ctx.currentTime + REBUILD_AFTER;
  }

  // The session.

  private save(): void {
    try {
      if (isEmpty(this.session)) this.storage?.removeItem(sessionKey(this.content.slug));
      else this.storage?.setItem(sessionKey(this.content.slug), JSON.stringify(this.session));
    } catch {
      // Storage full or blocked: the changes still hold while the page is open.
    }
  }

  setNotes(notes: string): void {
    this.session.notes = notes;
    this.save();
  }

  /** The session as a file's text. */
  file(): string {
    return `${JSON.stringify(this.session, null, 2)}\n`;
  }

  /** What the session changes, in words. */
  report(): string {
    return report(this.session, Object.fromEntries(this.content.pieces.map((p) => [p.id, p.piece])), this.settings, Object.fromEntries(this.content.tables.map((t) => [t.id, t.label])));
  }

  /** Takes a saved session's text in place of this one. Throws, saying why, if it isn't one. Returns the settings it named that the game no longer has. */
  load(text: string): string[] {
    const session = readSession(JSON.parse(text), this.content.slug);
    const dropped = this.settings.apply(session.settings);
    this.session = { ...session, settings: this.settings.overrides() };
    this.afterLoad();
    return dropped;
  }

  /** Everything back as the game ships it. */
  resetAll(): void {
    this.settings.reset();
    this.session = emptySession(this.content.slug);
    this.afterLoad();
  }

  private afterLoad(): void {
    this.refresh();
    this.player?.engine.retune();
    if (this.ctx) this.rebuildAt = this.ctx.currentTime;
    this.save();
    this.tell('session');
  }

  // The fight.

  private clock(): number {
    return this.ctx?.currentTime ?? 0;
  }

  /** The bump on top of the held heat, as it has settled by now. */
  private bump(): number {
    const { decay } = this.content.bumps?.() ?? { decay: 5 };
    const now = this.clock();
    if (now > this.bumpedAt) this.bumped *= Math.exp(-(now - this.bumpedAt) / decay);
    this.bumpedAt = now;
    return this.bumped;
  }

  /** The heat the director is told: what is held, and what the bumps add while they last. */
  get heatNow(): number {
    return Math.min(1, this.heat + this.bump());
  }

  setHeat(heat: number): void {
    this.heat = Math.min(1, Math.max(0, heat));
    this.tell('fight');
  }

  /** Something happened: the heat jumps by this much and settles back. */
  addHeat(by: number): void {
    const { most } = this.content.bumps?.() ?? { most: 1 };
    this.bumped = Math.min(most, this.bump() + by);
    this.tell('fight');
  }

  /** What has a theme arrives, or is left behind (no resolution). */
  setTheme(id: string, present: boolean): void {
    if (present) this.present.add(id);
    else this.present.delete(id);
    this.tell('fight');
  }

  /** What has a theme comes to its end: its resolution plays. */
  endTheme(id: string): void {
    if (!this.present.delete(id)) return;
    this.ended.push(id);
    this.tell('fight');
  }

  setTempo(tempo: number): void {
    this.tempo = tempo;
    this.tell('fight');
  }

  private input(): MusicInput | null {
    const s = this.script;
    if (s) {
      const scripted = s.def.inputs[s.bar++];
      if (scripted) {
        // The desk's own controls follow the run, so it carries on from where the run leaves it.
        this.heat = scripted.heat;
        this.bumped = 0;
        this.present.clear();
        for (const id of scripted.themes) this.present.add(id);
        this.ended = [];
        this.tell('fight');
        return scripted;
      }
      this.script = null;
      this.tell('play');
    }
    const ended = this.ended;
    this.ended = [];
    return { heat: this.heatNow, themes: [...this.present], ended };
  }

  // Playing.

  /** Makes the sound, if there is none yet. Needs a click or a key behind it: a browser allows no sound before one. */
  wake(): AudioContext {
    if (!this.ctx) {
      // A larger output buffer: this is for listening, not for playing against.
      this.ctx = new AudioContext({ latencyHint: 'playback' });
      this.out = this.ctx.createGain();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 2048;
      this.scope = new Float32Array(this.analyser.fftSize);
      this.out.connect(this.ctx.destination);
      this.out.connect(this.analyser);
      this.content.start?.(this);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  get playing(): boolean {
    return !!this.player?.playing;
  }

  /** From the top: a new director, at the heat and with the themes the desk holds now. */
  play(script?: string): void {
    this.stop();
    const ctx = this.wake();
    const def = script === undefined ? undefined : this.content.scripts?.find((s) => s.id === script);
    this.script = def ? { def, bar: 0, frame: def.start?.(this) ?? null } : null;
    this.history.length = 0;
    this.ended = [];
    this.paused = false;
    this.player = new MusicPlayer(ctx, this.out!, this.content.band, this.live, () => this.input(), {
      pace: () => this.content.pace?.(this) ?? this.tempo,
      onBar: (bar) => {
        this.history.push(bar);
        if (this.history.length > HISTORY) this.history.shift();
        this.tell('bar');
      },
      only: (note) => this.sounds(note.track),
    }).run();
    this.tell('play');
  }

  stop(): void {
    this.player?.destroy();
    this.player = null;
    this.script = null;
    this.rebuildAt = null;
    this.tell('play');
  }

  /** As the game's pause: the music fades, its bars go on underneath. */
  pause(paused: boolean): void {
    this.paused = paused;
    this.player?.setPaused(paused);
    this.tell('play');
  }

  /** Whether a part is heard, by the desk's mutes and solos. */
  sounds(track: string): boolean {
    return this.solo.size ? this.solo.has(track) : !this.muted.has(track);
  }

  toggle(which: 'muted' | 'solo', track: string): void {
    const set = this[which];
    if (!set.delete(track)) set.add(track);
    this.tell('parts');
  }

  /** A stinger: on the next bar line if the piece is playing (its layers silenced as the game would), else at once and alone. */
  stinger(id: string): void {
    const stinger = this.live.stingers[id];
    if (!stinger) return;
    if (this.player?.playing) return this.player.cue(id);
    const bars = Math.max(1, ...stinger.parts.map((p) => p.bars.length));
    const notes = Array.from({ length: bars }, (_, bar) =>
      barEvents(this.live, { bar: 0, level: 0, layers: [], stingers: [{ id, bar }] }).map((n) => ({ ...n, beat: n.beat + bar * this.live.beatsPerBar })),
    ).flat();
    this.oneOff(notes, barSeconds(this.live) / this.live.beatsPerBar, bars * barSeconds(this.live));
  }

  /** A voice alone, playing the game's audition phrase for it. False if the game has none. */
  audition(voice: Voice): boolean {
    const phrase = this.content.audition?.phrases[voice];
    if (!phrase) return false;
    const tempo = this.content.audition!.tempo;
    const piece: Piece<Voice> = { id: 'audition', tempo, beatsPerBar: 4, layers: { solo: { voice, gain: 1, bars: parse(phrase, 4) } }, levels: [['solo']], thresholds: [], stingers: {}, themes: {} };
    const bars = piece.layers.solo!.bars.length;
    const notes = Array.from({ length: bars }, (_, bar) => barEvents(piece, { bar, level: 0, layers: ['solo'], stingers: [] }).map((n) => ({ ...n, beat: n.beat + bar * 4 }))).flat();
    this.oneOff(notes, 60 / tempo, bars * barSeconds(piece));
    return true;
  }

  /** Notes played through an engine of their own, which is taken apart once they have rung out. */
  private oneOff(notes: NoteEvent<Voice>[], beatSeconds: number, seconds: number): void {
    const ctx = this.wake();
    const engine = new MusicEngine(ctx, this.out!, this.content.band, new Set(notes.map((n) => n.voice)));
    engine.playBar(notes, ctx.currentTime + 0.06, beatSeconds);
    setTimeout(() => engine.destroy(), (seconds + RING) * 1000);
  }

  /** As a game ends a piece on a silence and a last stinger. */
  finale(stinger: string, delay: number): void {
    this.player?.finale(stinger, delay);
    this.script = null;
    this.tell('play');
  }

  fadeOut(seconds: number): void {
    this.player?.fadeOut(seconds);
    this.script = null;
    this.tell('play');
  }

  duck(d: Duck): void {
    this.player?.duck(d);
  }

  setVolume(volume: number): void {
    this.out?.gain.setTargetAtTime(volume, this.clock(), 0.03);
  }

  /** The bar sounding now, and how far through it the music is (0–1); null when nothing has sounded yet. */
  sounding(): { bar: PlannedBar; through: number } | null {
    const now = this.clock();
    for (let i = this.history.length - 1; i >= 0; i--) {
      const bar = this.history[i]!;
      if (bar.start <= now) return { bar, through: Math.min(1, (now - bar.start) / bar.seconds) };
    }
    return null;
  }

  /** The output's level over the last few hundredths of a second: its peak and its RMS, in dB. */
  level(): { peak: number; rms: number } | null {
    if (!this.analyser || !this.scope) return null;
    this.analyser.getFloatTimeDomainData(this.scope);
    let peak = 0;
    let sum = 0;
    for (const v of this.scope) {
      peak = Math.max(peak, Math.abs(v));
      sum += v * v;
    }
    return { peak: db(peak), rms: db(Math.sqrt(sum / this.scope.length)) };
  }

  /** Every frame, from whatever draws the desk. */
  frame(): void {
    const now = this.clock();
    if (this.rebuildAt !== null && now >= this.rebuildAt) {
      this.rebuildAt = null;
      this.player?.rebuild();
    }
    const first = this.history[0];
    if (this.script?.frame && first) this.script.frame(now - first.start);
    this.content.frame?.(this);
  }
}
