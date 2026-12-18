// A desk's session: what someone working on a game's music has changed, as data. The settings moved
// (`settings.ts`), and for each piece the parts given new notes, another voice, another gain, or
// other levels and themes to play in, what its stingers silence, and the recordings that play along.
// It is what the desk keeps between visits, what it saves to a file to send, and what a game reads to
// play a battle with the changes in (`revise`).
//
// A part's notes are kept in the score's notation: what comes in from a MIDI file is read against the
// piece as shipped (`readPieceMidi`) and only what differs is kept, so a session says what changed and
// can be put into the scores by hand.
//
// Pure: no audio, and storage only where it is handed in.

import type { PieceRead } from '../music/exchange.ts';
import { layout } from '../music/exchange.ts';
import { parse, RECORDING_FADE, type Layer, type Note, type Piece, type Recording } from '../music/score.ts';
import type { Overrides, Settings } from './settings.ts';

/** What is changed about one part: a layer by its name, or a stinger's part as `stinger.n`. */
export interface PartEdit {
  gain?: number;
  voice?: string;
  /** Its bars, in the score's notation. */
  notation?: string;
  /** For a layer: the intensity levels it plays at. */
  levels?: number[];
  /** For a layer: the themes it is one of the layers of (it plays while each is present). */
  themes?: string[];
}

/** What a sound file is, for whoever puts it into the game: enough to know the right file was sent. */
export interface FileFacts {
  bytes: number;
  seconds: number;
  channels: number;
  /** Of the file's bytes, in hex. */
  sha256?: string;
}

/** A recording changed, or (with a `file` and `bars`) one new to the piece. */
export interface RecordingEdit extends Partial<Recording> {
  levels?: number[];
  themes?: string[];
  facts?: FileFacts;
}

export interface PieceEdit {
  tempo?: number;
  /** The heat at which each level above the first begins. */
  thresholds?: number[];
  parts?: Record<string, PartEdit>;
  /** By stinger: the layers and recordings it silences while it plays. */
  stingers?: Record<string, { mutes: string[] }>;
  /** By the name the levels and themes know each by. */
  recordings?: Record<string, RecordingEdit>;
}

export interface DeskSession {
  version: 1;
  /** The game's slug. */
  game: string;
  settings: Overrides;
  /** By piece id. */
  pieces: Record<string, PieceEdit>;
  /** What the files can't say, in the composer's words. */
  notes: string;
}

/** The gain a part new to the score plays at until it is given one. */
export const NEW_PART_GAIN = 0.3;
/** The gain a recording new to the piece plays at until it is given one. */
export const NEW_RECORDING_GAIN = 0.5;

export const emptySession = (game: string): DeskSession => ({ version: 1, game, settings: {}, pieces: {}, notes: '' });

/** Whether a session changes nothing. */
export function isEmpty(s: DeskSession): boolean {
  return Object.keys(s.settings).length === 0 && Object.values(s.pieces).every(pieceUntouched) && !s.notes.trim();
}

const none = (o: object | undefined): boolean => Object.keys(o ?? {}).length === 0;
const pieceUntouched = (e: PieceEdit): boolean => e.tempo === undefined && e.thresholds === undefined && none(e.parts) && none(e.stingers) && none(e.recordings);

/**
 * A part of a stinger by the name the director gives it (`siegeTank.0`): one the piece has, or the next
 * one it would have (a part new to the stinger).
 */
function stingerPart<Voice extends string>(piece: Piece<Voice>, name: string): { id: string; index: number } | null {
  const m = /^(.*)\.(\d+)$/.exec(name);
  if (!m) return null;
  const index = Number(m[2]);
  const stinger = piece.stingers[m[1]!];
  return stinger && index <= stinger.parts.length ? { id: m[1]!, index } : null;
}

const sameSet = (a: readonly (string | number)[], b: readonly (string | number)[]) => a.length === b.length && a.every((x) => b.includes(x));

/** The levels a layer or a recording plays at, and the themes it is a layer of. */
export function placeOf(piece: Pick<Piece, 'levels' | 'themes'>, name: string): { levels: number[]; themes: string[] } {
  return {
    levels: piece.levels.flatMap((ids, level) => (ids.includes(name) ? [level] : [])),
    themes: Object.entries(piece.themes).flatMap(([id, t]) => (t.layers.includes(name) ? [id] : [])),
  };
}

/** Puts a layer or a recording at these levels and in these themes (each left as it is where undefined). */
function place<Voice extends string>(piece: Piece<Voice>, name: string, levels: readonly number[] | undefined, themes: readonly string[] | undefined): void {
  if (levels) {
    piece.levels = piece.levels.map((ids, level) => {
      const without = ids.filter((id) => id !== name);
      return levels.includes(level) ? [...without, name] : without;
    });
  }
  if (themes) {
    for (const [id, theme] of Object.entries(piece.themes)) {
      const without = theme.layers.filter((l) => l !== name);
      theme.layers = themes.includes(id) ? [...without, name] : without;
    }
  }
}

/**
 * A piece with a session's changes in: a new piece, the one given left as it was (their unchanged bars
 * are shared, so neither's notes may be changed in place). A change that can't be made (notation that
 * doesn't fill its bars, a voice the band doesn't have, a new part with no notes) is left out and said
 * in `problems`, and the rest still applies.
 */
export function revise<Voice extends string>(
  piece: Piece<Voice>,
  edit: PieceEdit | undefined,
  o: { voices?: readonly string[]; problems?: string[] } = {},
): Piece<Voice> {
  const problems = o.problems ?? [];
  const out: Piece<Voice> = {
    ...piece,
    layers: Object.fromEntries(Object.entries(piece.layers).map(([id, l]) => [id, { ...l }])),
    levels: piece.levels.map((ids) => [...ids]),
    thresholds: [...piece.thresholds],
    stingers: Object.fromEntries(Object.entries(piece.stingers).map(([id, s]) => [id, { mutes: [...s.mutes], parts: s.parts.map((p) => ({ ...p })) }])),
    themes: Object.fromEntries(Object.entries(piece.themes).map(([id, t]) => [id, { ...t, layers: [...t.layers], replaces: [...t.replaces] }])),
    ...(piece.recordings ? { recordings: Object.fromEntries(Object.entries(piece.recordings).map(([id, r]) => [id, { ...r }])) } : {}),
  };
  if (!edit) return out;
  const said = (what: string) => problems.push(`${piece.id}: ${what}`);

  if (edit.tempo !== undefined) {
    if (edit.tempo > 0 && Number.isFinite(edit.tempo)) out.tempo = edit.tempo;
    else said(`a tempo of ${edit.tempo} can't be played`);
  }
  if (edit.thresholds !== undefined) {
    if (edit.thresholds.length === piece.thresholds.length && edit.thresholds.every((t) => Number.isFinite(t))) out.thresholds = [...edit.thresholds];
    else said(`${edit.thresholds.length} thresholds for ${piece.thresholds.length + 1} levels`);
  }

  for (const [name, e] of Object.entries(edit.parts ?? {})) {
    const stinger = stingerPart(out, name);
    const was: Layer<Voice> | undefined = out.layers[name] ?? (stinger ? out.stingers[stinger.id]!.parts[stinger.index] : undefined);
    const part: Layer<Voice> = was ? { ...was } : { voice: '' as Voice, gain: NEW_PART_GAIN, bars: [] };
    if (e.voice !== undefined) {
      if (!o.voices || o.voices.includes(e.voice)) part.voice = e.voice as Voice;
      else said(`${name}: the band has no "${e.voice}"${was ? `; it stays on ${was.voice}` : ''}`);
    }
    if (e.gain !== undefined) {
      if (e.gain >= 0 && Number.isFinite(e.gain)) part.gain = e.gain;
      else said(`${name}: a gain of ${e.gain}`);
    }
    if (e.notation !== undefined) {
      try {
        part.bars = parse(e.notation, piece.beatsPerBar);
      } catch (err) {
        said(`${name}: its notes can't be read (${(err as Error).message})${was ? '; the score\'s are played' : ''}`);
      }
    }
    if (!was && (!part.voice || !part.bars.length)) {
      said(`${name}: a part new to the score needs a voice and notes; it is left out`);
      continue;
    }
    if (stinger) {
      out.stingers[stinger.id]!.parts[stinger.index] = part;
      continue;
    }
    if (out.recordings?.[name]) {
      said(`${name}: a recording has this name; the part is left out`);
      continue;
    }
    out.layers[name] = part;
    // A new layer is heard at every level until it is given its own, or a theme to play in instead.
    place(out, name, e.levels ?? (was || e.themes?.length ? undefined : out.levels.map((_, i) => i)), e.themes);
  }

  for (const [name, e] of Object.entries(edit.recordings ?? {})) {
    const { levels, themes, facts: _facts, ...fields } = e;
    const was = out.recordings?.[name];
    const r = { gain: NEW_RECORDING_GAIN, ...was, ...fields } as Recording;
    if (out.layers[name]) {
      said(`${name}: a part has this name; the recording is left out`);
      continue;
    }
    if (!r.file || !(r.bars >= 1) || !(r.gain >= 0) || (r.tempo !== undefined && !(r.tempo > 0))) {
      said(`${name}: a recording needs its file, the bars it holds, and a tempo it can be played at; it is left out`);
      continue;
    }
    (out.recordings ??= {})[name] = r;
    place(out, name, levels ?? (was || themes?.length ? undefined : out.levels.map((_, i) => i)), themes);
  }

  // Last, so that a stinger can silence a part or a recording that is new.
  for (const [id, { mutes }] of Object.entries(edit.stingers ?? {})) {
    const stinger = out.stingers[id];
    if (!stinger) {
      said(`no stinger "${id}"`);
      continue;
    }
    const known = mutes.filter((l) => out.layers[l] || out.recordings?.[l]);
    if (known.length < mutes.length) said(`${id}: it can't silence ${mutes.filter((l) => !known.includes(l)).join(', ')} (not in the piece)`);
    stinger.mutes = known;
  }
  return out;
}

/** Bars as something to compare: each note's numbers, a bar's notes in any order. */
const barsKey = (bars: readonly (readonly Note[])[]) =>
  bars.map((bar) => bar.map((n) => [n.beat, n.dur, n.pitch, n.vel].map((v) => +v.toFixed(6)).join(',')).sort().join(' ')).join(' | ');

/** Whether notation gives these notes, however it is written. */
function sameNotes(notation: string, bars: readonly (readonly Note[])[], beatsPerBar: number): boolean {
  try {
    return barsKey(parse(notation, beatsPerBar)) === barsKey(bars);
  } catch {
    return false;
  }
}

/**
 * A piece's edit with what the piece as it ships already has taken out: a part's notes that parse to
 * the notes it has, a voice, gain, levels, or themes it has, a recording's numbers it has (the file's
 * facts alone are not a change), a stinger's silences as they are, the tempo and thresholds it has.
 * What is left is what truly differs, and plays as the whole edit did.
 */
export function settleEdit<Voice extends string>(piece: Piece<Voice>, edit: PieceEdit): PieceEdit {
  const out: PieceEdit = {};
  if (edit.tempo !== undefined && edit.tempo !== piece.tempo) out.tempo = edit.tempo;
  if (edit.thresholds && !(edit.thresholds.length === piece.thresholds.length && edit.thresholds.every((t, i) => t === piece.thresholds[i]))) out.thresholds = edit.thresholds;

  const parts: Record<string, PartEdit> = {};
  for (const [name, e] of Object.entries(edit.parts ?? {})) {
    const stinger = stingerPart(piece, name);
    const was = piece.layers[name] ?? (stinger ? piece.stingers[stinger.id]!.parts[stinger.index] : undefined);
    if (!was) {
      parts[name] = e;
      continue;
    }
    const kept: PartEdit = { ...e };
    if (kept.voice === was.voice) delete kept.voice;
    if (kept.gain === was.gain) delete kept.gain;
    if (kept.notation !== undefined && sameNotes(kept.notation, was.bars, piece.beatsPerBar)) delete kept.notation;
    const at = placeOf(piece, name);
    if (kept.levels && sameSet(kept.levels, at.levels)) delete kept.levels;
    if (kept.themes && sameSet(kept.themes, at.themes)) delete kept.themes;
    for (const k of Object.keys(kept) as (keyof PartEdit)[]) if (kept[k] === undefined) delete kept[k];
    if (Object.keys(kept).length) parts[name] = kept;
  }
  if (Object.keys(parts).length) out.parts = parts;

  const stingers: Record<string, { mutes: string[] }> = {};
  for (const [id, s] of Object.entries(edit.stingers ?? {})) {
    const was = piece.stingers[id];
    if (!was || !sameSet(s.mutes, was.mutes)) stingers[id] = s;
  }
  if (Object.keys(stingers).length) out.stingers = stingers;

  const recordings: Record<string, RecordingEdit> = {};
  for (const [name, e] of Object.entries(edit.recordings ?? {})) {
    const was = piece.recordings?.[name];
    if (!was) {
      recordings[name] = e;
      continue;
    }
    const { levels, themes, facts, ...fields } = e;
    // Each number as it is heard: one the score leaves out is its default.
    const unless: Partial<Recording> = { lead: 0, fadeIn: RECORDING_FADE, fadeOut: RECORDING_FADE, keeps: 'time', tempo: piece.tempo };
    const kept: RecordingEdit = {};
    for (const [k, v] of Object.entries(fields) as [keyof Recording, unknown][]) if (v !== undefined && v !== (was[k] ?? unless[k])) Object.assign(kept, { [k]: v });
    const at = placeOf(piece, name);
    if (levels && !sameSet(levels, at.levels)) kept.levels = levels;
    if (themes && !sameSet(themes, at.themes)) kept.themes = themes;
    if (Object.keys(kept).length) recordings[name] = facts ? { ...kept, facts } : kept;
  }
  if (Object.keys(recordings).length) out.recordings = recordings;
  return out;
}

/**
 * A session read against the pieces as they now ship (`settleEdit` for each piece it names that is
 * among them): what the scores have taken in is no longer a change, so it is neither listed nor
 * played twice. Its settings and notes are kept as they are.
 */
export function settle<Voice extends string>(session: DeskSession, pieces: Record<string, Piece<Voice>>): DeskSession {
  const out: Record<string, PieceEdit> = {};
  for (const [id, edit] of Object.entries(session.pieces)) {
    const e = pieces[id] ? settleEdit(pieces[id], edit) : edit;
    if (!pieceUntouched(e)) out[id] = e;
  }
  return { ...session, pieces: out };
}

/** What taking a file in did to a piece's edit. */
export interface Taken {
  edit: PieceEdit;
  /** The parts whose notes or voice are now the file's. */
  taken: string[];
  /** The parts that are back as the score has them (the file's are the same). */
  restored: string[];
  /** Changed parts the file's notes couldn't be kept for (`read.problems` says why of each). */
  left: string[];
}

/**
 * A MIDI file that came back, taken into a piece's edit. The file was read against the piece as shipped
 * (`readPieceMidi`), and it is the whole truth about notes, voices, and tempo: a part it changes is
 * the file's, a part it has as the score does (or doesn't have at all) is the score's again, whatever an
 * earlier file said. What a file can't carry (a part's gain, the levels and themes it plays in, what a
 * stinger silences, the recordings) is kept.
 */
export function takeRead(edit: PieceEdit | undefined, read: PieceRead): Taken {
  const parts: Record<string, PartEdit> = {};
  const kept = (name: string): PartEdit => {
    const { gain, levels, themes } = edit?.parts?.[name] ?? {};
    return { ...(gain !== undefined ? { gain } : {}), ...(levels !== undefined ? { levels } : {}), ...(themes !== undefined ? { themes } : {}) };
  };
  // What no MIDI file carries stays: the thresholds, what the stingers silence, the recordings.
  const out: Taken = {
    edit: { ...(edit?.thresholds ? { thresholds: edit.thresholds } : {}), ...(edit?.stingers ? { stingers: edit.stingers } : {}), ...(edit?.recordings ? { recordings: edit.recordings } : {}) },
    taken: [],
    restored: [],
    left: [],
  };
  if (read.tempo !== undefined) out.edit.tempo = read.tempo;

  for (const p of read.parts) {
    const e = kept(p.name);
    const had = edit?.parts?.[p.name];
    if (p.changed && p.notation === undefined) {
      out.left.push(p.name);
    } else if (p.changed || p.revoiced) {
      if (p.changed) e.notation = p.notation;
      if (p.revoiced || !p.was) e.voice = p.voice;
      // A part new to the score with no voice in its track's name can't be played.
      if (p.was || p.voice) out.taken.push(p.name);
      else out.left.push(p.name);
    } else if (had?.notation !== undefined || had?.voice !== undefined) {
      out.restored.push(p.name);
    }
    if (Object.keys(e).length && (p.was || e.voice)) parts[p.name] = e;
  }
  // A part the file has no track for is the score's own.
  for (const name of read.missing) {
    const e = kept(name);
    const had = edit?.parts?.[name];
    if (had?.notation !== undefined || had?.voice !== undefined) out.restored.push(name);
    if (Object.keys(e).length) parts[name] = e;
  }
  // A part that was new in an earlier file and is in neither this file nor the score is gone, with whatever it was given.
  const seen = new Set([...read.parts.map((p) => p.name), ...read.missing]);
  for (const name of Object.keys(edit?.parts ?? {})) if (!seen.has(name)) out.restored.push(name);
  if (Object.keys(parts).length) out.edit.parts = parts;
  return out;
}

/** A session from what was saved (a file, or the browser's storage). Throws, saying why, for something that isn't one. */
export function readSession(saved: unknown, game: string): DeskSession {
  if (!saved || typeof saved !== 'object') throw new Error('not a sound desk session');
  const s = saved as Partial<DeskSession>;
  if (s.version !== 1) throw new Error(`a session of version ${String(s.version)}: this desk reads version 1`);
  if (s.game !== game) throw new Error(`a session for "${String(s.game)}", not ${game}`);
  const object = (v: unknown) => (v && typeof v === 'object' ? v : {});
  return { version: 1, game, settings: object(s.settings) as Overrides, pieces: object(s.pieces) as Record<string, PieceEdit>, notes: typeof s.notes === 'string' ? s.notes : '' };
}

/** The key a game's session is kept under in the browser's storage (namespaced by its slug, as every game's keys are). */
export const sessionKey = (game: string): string => `${game}/sound-desk`;

/** The browser's storage, or undefined where there is none (Node) or it is blocked. */
export function browserStorage(): Storage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

/** The session a browser has kept for a game, or null: none, storage blocked, or not readable. */
export function storedSession(game: string, storage: Pick<Storage, 'getItem'> | undefined = browserStorage()): DeskSession | null {
  try {
    const raw = storage?.getItem(sessionKey(game));
    return raw ? readSession(JSON.parse(raw), game) : null;
  } catch {
    return null;
  }
}

const levelsText = (levels: readonly number[]) => (levels.length ? `level${levels.length > 1 ? 's' : ''} ${[...levels].sort((a, b) => a - b).join(', ')}` : 'no level');
const num = (v: number) => String(+v.toFixed(4));
const placeText = (at: { levels: readonly number[]; themes: readonly string[] }) => [levelsText(at.levels), ...at.themes.map((t) => `while ${t} is present`)].join(', ');

/** A size in bytes as a person reads it. */
export const sizeText = (bytes: number): string => (bytes >= 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} kB`);

/** Every sound file a session's recordings play, once each: what has to travel with the session. */
export function filesOf(session: DeskSession): { file: string; facts?: FileFacts; pieces: string[] }[] {
  const out = new Map<string, { file: string; facts?: FileFacts; pieces: string[] }>();
  for (const [piece, edit] of Object.entries(session.pieces)) {
    for (const r of Object.values(edit.recordings ?? {})) {
      if (!r.file) continue;
      const had = out.get(r.file) ?? { file: r.file, ...(r.facts ? { facts: r.facts } : {}), pieces: [] };
      if (!had.pieces.includes(piece)) had.pieces.push(piece);
      out.set(r.file, had);
    }
  }
  return [...out.values()];
}

/**
 * What a session changes, in words, for whoever puts it into the game: each piece's parts against the
 * score as shipped, what its stingers silence, its recordings with every number that places them, then
 * each setting against its default, and last the sound files that have to come with it. What the
 * pieces as they ship already have is left out (`settle`). `settings` is
 * the game's, with the session's overrides applied (or not: a setting's default is read from it either way).
 */
export function report<Voice extends string>(given: DeskSession, pieces: Record<string, Piece<Voice>>, settings?: Settings, labels: Record<string, string> = {}): string {
  // Only what still differs from the scores as they ship.
  const session = settle(given, pieces);
  const lines: string[] = [];
  for (const [id, edit] of Object.entries(session.pieces)) {
    const piece = pieces[id];
    if (!piece || pieceUntouched(edit)) continue;
    const revised = revise(piece, edit);
    lines.push(`${piece.id}`);
    if (edit.tempo !== undefined) lines.push(`  tempo ${num(piece.tempo)} -> ${num(edit.tempo)}`);
    if (edit.thresholds) lines.push(`  thresholds ${piece.thresholds.map(num).join(' / ')} -> ${edit.thresholds.map(num).join(' / ')}`);
    const parts = layout(piece).parts;
    for (const [name, e] of Object.entries(edit.parts ?? {})) {
      const was = parts.find((p) => p.name === name);
      const stinger = stingerPart(piece, name);
      const said: string[] = [];
      if (!was) said.push(stinger ? `new, a part of the stinger ${stinger.id}` : 'new, a layer');
      if (e.voice !== undefined) said.push(was ? `voice ${was.voice} -> ${e.voice}` : `voice ${e.voice}`);
      if (e.gain !== undefined) said.push(was ? `gain ${num(was.gain)} -> ${num(e.gain)}` : `gain ${num(e.gain)}`);
      else if (!was) said.push(`gain ${num(NEW_PART_GAIN)} (not set)`);
      if (!stinger) {
        const before = placeOf(piece, name);
        const now = placeOf(revised, name);
        if (!was) said.push(`plays at ${placeText(now)}`);
        else if (!sameSet(before.levels, now.levels) || !sameSet(before.themes, now.themes)) said.push(`plays at ${placeText(before)} -> ${placeText(now)}`);
      }
      if (e.notation !== undefined) said.push('new notes:');
      lines.push(`  ${name}: ${said.join('; ')}`);
      if (e.notation !== undefined) for (const bar of e.notation.split(' | ')) lines.push(`      ${bar} |`);
    }
    for (const [stinger, { mutes }] of Object.entries(edit.stingers ?? {})) {
      const was = piece.stingers[stinger]?.mutes ?? [];
      lines.push(`  stinger ${stinger}: while it plays, silent: ${was.join(', ') || 'nothing'} -> ${mutes.join(', ') || 'nothing'}`);
    }
    for (const [name, e] of Object.entries(edit.recordings ?? {})) {
      const was = piece.recordings?.[name];
      const r = revised.recordings?.[name];
      if (!r) {
        lines.push(`  recording ${name}: can't be played as it is (it needs its file and the bars it holds)`);
        continue;
      }
      const own = (piece.beatsPerBar * 60) / (r.tempo ?? revised.tempo);
      lines.push(`  recording ${name}${was ? '' : ' (new)'}: file ${r.file}`);
      if (e.facts) lines.push(`      the file: ${sizeText(e.facts.bytes)} (${e.facts.bytes} bytes), ${num(e.facts.seconds)} s, ${e.facts.channels} channel${e.facts.channels > 1 ? 's' : ''}${e.facts.sha256 ? `, sha256 ${e.facts.sha256}` : ''}`);
      lines.push(
        `      gain ${num(r.gain)}; ${r.bars} bar${r.bars > 1 ? 's' : ''} recorded at ${num(r.tempo ?? revised.tempo)} beats a minute (${num(own)} s a bar, ${num(own * r.bars)} s in all); its first downbeat ${num(r.lead ?? 0)} s into the file`,
        `      comes in over ${num(r.fadeIn ?? RECORDING_FADE)} s, goes out over ${num(r.fadeOut ?? RECORDING_FADE)} s; when the tempo moves it keeps ${r.keeps === 'pitch' ? 'its pitch (each bar starts on the downbeat at its own speed)' : 'time (its speed and pitch follow the tempo)'}`,
        `      plays at ${placeText(placeOf(revised, name))}`,
      );
    }
    lines.push('');
  }
  for (const [table, paths] of Object.entries(session.settings)) {
    const changed = Object.entries(paths);
    if (!changed.length) continue;
    lines.push(labels[table] ?? table);
    for (const [path, value] of changed) {
      const def = settings?.defaultOf(table, path);
      lines.push(`  ${path}: ${def === undefined ? '' : `${typeof def === 'number' ? num(def) : def} -> `}${typeof value === 'number' ? num(value) : value}`);
    }
    lines.push('');
  }
  const files = filesOf(session);
  if (files.length) {
    lines.push('Sound files that go with this (the recordings above play them)');
    for (const f of files) lines.push(`  ${f.file}${f.facts ? `: ${sizeText(f.facts.bytes)}, ${num(f.facts.seconds)} s` : ''} (${f.pieces.join(', ')})`);
    lines.push('');
  }
  if (session.notes.trim()) lines.push('Notes', ...session.notes.trim().split('\n').map((l) => `  ${l}`), '');
  return lines.length ? lines.join('\n') : 'Nothing is changed.\n';
}
