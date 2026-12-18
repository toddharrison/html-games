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
// - A recording's sound file is kept beside it (`recordings.ts`); a shipped piece's come from the game
//   (`DeskContent.recordingFile`), a kept file of the same name winning. Each is fetched and decoded the
//   first time the piece on the stands wants it (`recordingLoader`). The session and its files leave
//   together as one archive (`bundle`), with the list of what changed.
// - A session is read against the pieces as they ship (`settle`): what a score has taken in since is no
//   longer a change.
//
// Live only: it makes its own `AudioContext`, on the first click that needs one.

import { barEvents, type MusicInput, type NoteEvent } from '../music/director.ts';
import { MusicEngine, type Duck } from '../music/engine.ts';
import { layout, pieceMidi, readPieceMidi, type PieceRead } from '../music/exchange.ts';
import { recordingLoader, type RecordingLoader } from '../music/loader.ts';
import { MusicPlayer, type PlannedBar } from '../music/player.ts';
import { barSeconds, parse, voicesOf, type Piece } from '../music/score.ts';
import type { DeskContent, DeskPiece, DeskScript, DeskTable } from './content.ts';
import { browserRecordings, memoryRecordings, recordingName, sha256, type RecordingStore } from './recordings.ts';
import {
  browserStorage,
  emptySession,
  filesOf,
  isEmpty,
  NEW_RECORDING_GAIN,
  placeOf,
  readSession,
  report,
  revise,
  sessionKey,
  settle,
  settleEdit,
  storedSession,
  takeRead,
  type DeskSession,
  type PartEdit,
  type PieceEdit,
  type RecordingEdit,
  type Taken,
} from './session.ts';
import { Settings, type SettingValue } from './settings.ts';
import { db } from '../stats.ts';
import { unzip, zip, type ZipEntry } from '../zip.ts';

/** What changed, for whoever draws the desk. */
export type Change = 'piece' | 'parts' | 'settings' | 'fight' | 'play' | 'bar' | 'session';

/** Bars of the past the desk remembers, for its timeline. */
export const HISTORY = 96;
/** Seconds after the last change to something built once before the new engine is made. */
const REBUILD_AFTER = 0.25;
/** Seconds a one-off (an audition, a stinger alone) is left to ring before its engine is taken apart. */
const RING = 8;

/** A sound file by its name: what a browser can decode. */
export const SOUND_FILE = /\.(wav|wave|mp3|ogg|oga|opus|flac|m4a|aac)$/i;
/** In the archive a desk sends: the session, the list of what changed, and the folder its sound files are in. */
const BUNDLE = { session: 'session.json', report: 'what-changed.txt', recordings: 'recordings/', midi: 'midi/' };

const sameSet = (a: readonly (string | number)[], b: readonly (string | number)[]) => a.length === b.length && a.every((x) => b.includes(x));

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
  private readonly kept: RecordingStore;
  /** The sounds of the files brought in on this page, decoded, by file: played before anything kept or shipped. */
  private readonly taken = new Map<string, AudioBuffer>();
  /** Everything else, kept or shipped, fetched and decoded when first wanted. Made again when what is kept changes. */
  private loading: RecordingLoader | null = null;
  /** The files the session names that this browser has no sound for. */
  readonly missing = new Set<string>();
  /** Files a recording of the piece plays that couldn't be had or decoded, and why: the piece plays without them. */
  readonly lost = new Map<string, string>();
  private readonly listeners: ((what: Change) => void)[] = [];
  private analyser: AnalyserNode | null = null;
  private scope: Float32Array<ArrayBuffer> | null = null;
  private ended: string[] = [];
  private bumped = 0;
  private bumpedAt = 0;
  private rebuildAt: number | null = null;
  private voicing = '';

  constructor(content: DeskContent<Voice>, storage: Storage | undefined = browserStorage(), recordings: RecordingStore = browserRecordings(content.slug) ?? memoryRecordings()) {
    this.content = content;
    this.storage = storage;
    this.kept = recordings;
    this.voices = Object.keys(content.band.seats) as Voice[];
    this.settings = new Settings(Object.fromEntries(content.tables.map((t) => [t.id, t.root])));
    this.session = settle(storedSession(content.slug, storage) ?? emptySession(content.slug), this.scores);
    this.settings.apply(this.session.settings);
    this.session.settings = this.settings.overrides();
    this.pieceId = content.pieces[0]!.id;
    this.live = {} as Piece<Voice>;
    this.refresh();
    this.save();
    void this.findRecordings();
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

  /** Every piece as the game ships it, by id. */
  private get scores(): Record<string, Piece<Voice>> {
    return Object.fromEntries(this.content.pieces.map((p) => [p.id, p.piece]));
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
    const revised = revise(this.shipped.piece, this.session.pieces[this.pieceId], { voices: this.voices, problems: this.problems });
    // What the piece no longer has (its last recording taken out) goes too.
    for (const key of Object.keys(this.live) as (keyof Piece<Voice>)[]) if (!(key in revised)) delete this.live[key];
    Object.assign(this.live, revised);
    // A voice the engine has no channel for yet needs a new engine.
    const was = this.voicing;
    this.voicing = [...voicesOf(this.live)].sort().join(' ');
    if (this.player && this.voicing !== was) this.player.rebuild();
    this.loadPiece();
  }

  /** Changes a part: its gain, its voice, the levels it plays at. A value that is the score's own is no longer a change. */
  editPart(name: string, change: Partial<PartEdit>): void {
    const was = layout(this.shipped.piece).parts.find((p) => p.name === name);
    const e: PartEdit = { ...this.edit.parts?.[name], ...change };
    const { levels, themes } = placeOf(this.shipped.piece, name);
    if (was && e.gain === was.gain) delete e.gain;
    if (was && e.voice === was.voice) delete e.voice;
    if (was && e.levels && sameSet(e.levels, levels)) delete e.levels;
    if (was && e.themes && sameSet(e.themes, themes)) delete e.themes;
    for (const k of Object.keys(e) as (keyof PartEdit)[]) if (e[k] === undefined) delete e[k];
    const parts = { ...this.edit.parts };
    if (Object.keys(e).length) parts[name] = e;
    else delete parts[name];
    this.setEdit({ ...this.edit, parts });
    this.tell('parts');
  }

  /** What a stinger silences while it plays; `undefined` (or the score's own list) puts the score's back. */
  editStinger(id: string, mutes: string[] | undefined): void {
    const was = this.shipped.piece.stingers[id];
    if (!was) return;
    const stingers = { ...this.edit.stingers };
    if (mutes === undefined || sameSet(mutes, was.mutes)) delete stingers[id];
    else stingers[id] = { mutes };
    this.setEdit({ ...this.edit, stingers });
    this.tell('parts');
  }

  // The recordings.

  /** A recording's sound, once it has been decoded. Asking starts it loading: only what the piece on the stands plays is asked for. */
  recording(file: string): AudioBuffer | undefined {
    return this.taken.get(file) ?? this.loader()?.sound(file);
  }

  /**
   * What fetches and decodes the recordings, made the first time one is wanted. Before there is sound a
   * context of its own decodes (a browser allows one before a click), so a piece's recordings are drawn
   * as soon as it is on the stands; null where there is neither (Node).
   */
  private loader(): RecordingLoader | null {
    if (!this.loading) {
      const ctx = this.ctx ?? (typeof OfflineAudioContext === 'undefined' ? null : new OfflineAudioContext(2, 1, 48000));
      if (!ctx) return null;
      this.loading = recordingLoader(
        ctx,
        // The desk's own copy first (a session's), else the game's.
        async (file) => (await this.kept.get(file).catch(() => undefined)) ?? this.content.recordingFile?.(file),
        (file, why) => {
          if (this.taken.has(file)) return;
          this.lost.set(file, why);
          this.tell('parts');
        },
      );
    }
    return this.loading;
  }

  /** Starts loading the sound files of the piece on the stands that aren't yet, and redraws once they are in. */
  private loadPiece(): void {
    const files = Object.values(this.live.recordings ?? {})
      .map((r) => r.file)
      .filter((f) => !this.taken.has(f));
    if (!files.length) return;
    const loader = this.loader();
    const fresh = files.filter((f) => loader?.state(f) === undefined);
    if (loader && fresh.length) void loader.ready(fresh).then(() => this.tell('parts'));
  }

  /** Which of the session's files this browser has no sound for; then the piece's are loaded. */
  private async findRecordings(): Promise<void> {
    const wanted = filesOf(this.session).map((f) => f.file);
    let have: string[] = [];
    try {
      have = await this.kept.files();
    } catch {
      // No store to ask: what is decoded is all there is.
    }
    this.missing.clear();
    for (const file of wanted) if (!have.includes(file) && !this.taken.has(file)) this.missing.add(file);
    this.loadPiece();
    this.tell('parts');
  }

  private async decode(bytes: Uint8Array): Promise<AudioBuffer> {
    // A copy: decoding takes the bytes it is given away.
    return this.wake(false).decodeAudioData(bytes.slice().buffer);
  }

  /**
   * Brings a sound file in as a recording of the piece on the stands. A file of a name the piece
   * already plays takes that recording's place, its settings kept (a new take). A new one is given the
   * piece's tempo, as many bars as its length holds at it, and every level; all of them can be changed.
   * Throws if the browser can't decode it. Returns the recording's name.
   */
  async takeRecording(file: string, bytes: Uint8Array): Promise<string> {
    const buffer = await this.decode(bytes);
    this.taken.set(file, buffer);
    this.missing.delete(file);
    this.lost.delete(file);
    try {
      await this.kept.put(file, bytes);
    } catch {
      // Not kept (the store is full or blocked): it plays until the page is closed.
    }
    const hash = await sha256(bytes);
    const facts = { bytes: bytes.length, seconds: +buffer.duration.toFixed(4), channels: buffer.numberOfChannels, ...(hash ? { sha256: hash } : {}) };
    const recordings = { ...this.edit.recordings };
    const had = Object.entries(this.live.recordings ?? {}).find(([, r]) => r.file === file)?.[0];
    const name = had ?? recordingName(file, (n) => n in this.live.layers || n in (this.live.recordings ?? {}));
    const tempo = this.live.tempo;
    recordings[name] = had ? { ...recordings[name], facts } : { file, gain: NEW_RECORDING_GAIN, tempo, bars: Math.max(1, Math.round(buffer.duration / barSeconds(this.live))), facts };
    this.setEdit({ ...this.edit, recordings });
    this.tell('parts');
    return name;
  }

  /** Changes a recording: any of its numbers, the levels and themes it plays in. */
  editRecording(name: string, change: Partial<RecordingEdit>): void {
    const was = this.edit.recordings?.[name] ?? {};
    const e: RecordingEdit = { ...was, ...change };
    for (const k of Object.keys(e) as (keyof RecordingEdit)[]) if (e[k] === undefined) delete e[k];
    this.setEdit({ ...this.edit, recordings: { ...this.edit.recordings, [name]: e } });
    this.tell('parts');
  }

  /** Takes a recording the session added out of the piece; its sound file goes too if nothing else plays it. */
  removeRecording(name: string): void {
    const file = this.edit.recordings?.[name]?.file;
    const recordings = { ...this.edit.recordings };
    delete recordings[name];
    // A stinger told to silence it no longer can.
    const stingers = Object.fromEntries(Object.entries(this.edit.stingers ?? {}).map(([id, s]) => [id, { mutes: s.mutes.filter((l) => l !== name) }]));
    this.muted.delete(name);
    this.solo.delete(name);
    this.setEdit({ ...this.edit, recordings, stingers });
    for (const id of Object.keys(stingers)) this.editStinger(id, this.edit.stingers?.[id]?.mutes);
    if (file && !filesOf(this.session).some((f) => f.file === file)) {
      this.taken.delete(file);
      this.missing.delete(file);
      void this.kept.delete(file).catch(() => {});
    }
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

  /** The piece, or one part or recording of it, back as the score has it. */
  resetPiece(part?: string): void {
    if (part === undefined) this.setEdit({});
    else {
      const parts = { ...this.edit.parts };
      const recordings = { ...this.edit.recordings };
      delete parts[part];
      delete recordings[part];
      this.setEdit({ ...this.edit, parts, recordings });
    }
    this.tell('parts');
  }

  private setEdit(given: PieceEdit): void {
    // What the score already has is no change.
    const e = settleEdit(this.shipped.piece, given);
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
    // A track new to the score always gets a voice, so it is on the stands to be given another.
    const read = readPieceMidi(bytes, this.shipped.piece, { voices: this.voices, fallback: this.content.newVoice });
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
    return report(this.session, this.scores, this.settings, Object.fromEntries(this.content.tables.map((t) => [t.id, t.label])));
  }

  /** Takes a saved session's text in place of this one. Throws, saying why, if it isn't one. Returns the settings it named that the game no longer has. */
  load(text: string): string[] {
    const session = settle(readSession(JSON.parse(text), this.content.slug), this.scores);
    const dropped = this.settings.apply(session.settings);
    this.session = { ...session, settings: this.settings.overrides() };
    this.afterLoad();
    return dropped;
  }

  /**
   * Everything to send, as one archive: the session, what it changes in words (with every number
   * that places a recording), each recording's sound file, and each changed piece as a MIDI file.
   */
  async bundle(): Promise<Uint8Array> {
    const text = (s: string) => new TextEncoder().encode(s);
    const entries: ZipEntry[] = [
      { name: BUNDLE.session, data: text(this.file()) },
      { name: BUNDLE.report, data: text(this.report()) },
    ];
    for (const { file } of filesOf(this.session)) {
      const bytes = await this.kept.get(file).catch(() => undefined);
      if (bytes) entries.push({ name: `${BUNDLE.recordings}${file}`, data: bytes });
    }
    for (const p of this.content.pieces) {
      if (!this.session.pieces[p.id]) continue;
      entries.push({ name: `${BUNDLE.midi}${p.id}.mid`, data: pieceMidi(revise(p.piece, this.session.pieces[p.id], { voices: this.voices })) });
    }
    return zip(entries);
  }

  /**
   * Opens an archive a desk sent (`bundle`) in place of what is here: its sound files, then its session.
   * Throws, saying why, if it holds no session. Returns the settings it named that the game no longer has.
   */
  async openBundle(archive: Uint8Array): Promise<string[]> {
    const entries = await unzip(archive);
    const session = entries.find((e) => e.name === BUNDLE.session || e.name.endsWith(`/${BUNDLE.session}`));
    if (!session) throw new Error(`no ${BUNDLE.session} in it: not an archive this desk saved`);
    // Read first, so a session that isn't this game's leaves everything as it was.
    const text = new TextDecoder().decode(session.data);
    readSession(JSON.parse(text), this.content.slug);
    for (const e of entries) {
      const file = /(?:^|\/)recordings\/([^/]+)$/.exec(e.name)?.[1];
      if (!file) continue;
      // Decoded again from what is kept, once the session is in.
      this.taken.delete(file);
      await this.kept.put(file, e.data).catch(() => {});
    }
    this.loading = null;
    this.lost.clear();
    return this.load(text);
  }

  /** Everything back as the game ships it. */
  resetAll(): void {
    const files = filesOf(this.session).map((f) => f.file);
    this.settings.reset();
    this.session = emptySession(this.content.slug);
    this.taken.clear();
    this.loading = null;
    this.lost.clear();
    for (const file of files) void this.kept.delete(file).catch(() => {});
    this.afterLoad();
  }

  private afterLoad(): void {
    this.refresh();
    this.player?.engine.retune();
    if (this.ctx) this.rebuildAt = this.ctx.currentTime;
    this.save();
    this.tell('session');
    void this.findRecordings();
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

  /**
   * Makes the sound, if there is none yet. Needs a click or a key behind it: a browser allows no sound
   * before one. `start` false only makes it, to decode a sound file with (a file dropped on the page).
   */
  wake(start = true): AudioContext {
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
      void this.findRecordings();
    }
    this.loadPiece();
    if (start && this.ctx.state === 'suspended') void this.ctx.resume();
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
      only: (part) => this.sounds(part.track),
      recordings: (file) => this.recording(file),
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
      barEvents(this.live, { bar: 0, level: 0, layers: [], stingers: [{ id, bar }], leaving: [] }).map((n) => ({ ...n, beat: n.beat + bar * this.live.beatsPerBar })),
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
    const notes = Array.from({ length: bars }, (_, bar) => barEvents(piece, { bar, level: 0, layers: ['solo'], stingers: [], leaving: [] }).map((n) => ({ ...n, beat: n.beat + bar * 4 }))).flat();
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
