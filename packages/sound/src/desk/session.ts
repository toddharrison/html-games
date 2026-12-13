// A desk's session: what someone working on a game's music has changed, as data. The settings moved
// (`settings.ts`), and for each piece the parts given new notes, another voice, another gain, or
// other levels to play at. It is what the desk keeps between visits, what it saves to a file to send,
// and what a game reads to play a battle with the changes in (`revise`).
//
// A part's notes are kept in the score's notation: what comes in from a MIDI file is read against the
// piece as shipped (`readPieceMidi`) and only what differs is kept, so a session says what changed and
// can be put into the scores by hand.
//
// Pure: no audio, and storage only where it is handed in.

import type { PieceRead } from '../music/exchange.ts';
import { layout } from '../music/exchange.ts';
import { parse, type Layer, type Piece } from '../music/score.ts';
import type { Overrides, Settings } from './settings.ts';

/** What is changed about one part: a layer by its name, or a stinger's part as `stinger.n`. */
export interface PartEdit {
  gain?: number;
  voice?: string;
  /** Its bars, in the score's notation. */
  notation?: string;
  /** For a layer: the intensity levels it plays at. */
  levels?: number[];
}

export interface PieceEdit {
  tempo?: number;
  /** The heat at which each level above the first begins. */
  thresholds?: number[];
  parts?: Record<string, PartEdit>;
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

export const emptySession = (game: string): DeskSession => ({ version: 1, game, settings: {}, pieces: {}, notes: '' });

/** Whether a session changes nothing. */
export function isEmpty(s: DeskSession): boolean {
  return Object.keys(s.settings).length === 0 && Object.values(s.pieces).every(pieceUntouched) && !s.notes.trim();
}

const pieceUntouched = (e: PieceEdit): boolean => e.tempo === undefined && e.thresholds === undefined && Object.keys(e.parts ?? {}).length === 0;

/** A part of a stinger by the name the director gives it (`siegeTank.0`), if the piece has it. */
function stingerPart<Voice extends string>(piece: Piece<Voice>, name: string): { id: string; index: number } | null {
  const m = /^(.*)\.(\d+)$/.exec(name);
  if (!m) return null;
  const index = Number(m[2]);
  return piece.stingers[m[1]!]?.parts[index] ? { id: m[1]!, index } : null;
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
    if (stinger) {
      out.stingers[stinger.id]!.parts[stinger.index] = part;
      continue;
    }
    if (!was && (!part.voice || !part.bars.length)) {
      said(`${name}: a part new to the score needs a voice and notes; it is left out`);
      continue;
    }
    out.layers[name] = part;
    // A new layer is heard at every level until it is given its own.
    const levels = e.levels ?? (was ? undefined : out.levels.map((_, i) => i));
    if (levels) {
      out.levels = out.levels.map((ids, level) => {
        const without = ids.filter((id) => id !== name);
        return levels.includes(level) ? [...without, name] : without;
      });
    }
  }
  return out;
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
 * earlier file said. What a file can't carry (a part's gain, the levels it plays at) is kept.
 */
export function takeRead(edit: PieceEdit | undefined, read: PieceRead): Taken {
  const parts: Record<string, PartEdit> = {};
  const kept = (name: string): PartEdit => {
    const { gain, levels } = edit?.parts?.[name] ?? {};
    return { ...(gain !== undefined ? { gain } : {}), ...(levels !== undefined ? { levels } : {}) };
  };
  const out: Taken = { edit: { ...(edit?.thresholds ? { thresholds: edit.thresholds } : {}) }, taken: [], restored: [], left: [] };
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

/**
 * What a session changes, in words, for whoever puts it into the game: each piece's parts against the
 * score as shipped, then each setting against its default. `settings` is the game's, with the session's
 * overrides applied (or not: a setting's default is read from it either way).
 */
export function report<Voice extends string>(session: DeskSession, pieces: Record<string, Piece<Voice>>, settings?: Settings, labels: Record<string, string> = {}): string {
  const lines: string[] = [];
  for (const [id, edit] of Object.entries(session.pieces)) {
    const piece = pieces[id];
    if (!piece || pieceUntouched(edit)) continue;
    lines.push(`${piece.id}`);
    if (edit.tempo !== undefined) lines.push(`  tempo ${num(piece.tempo)} -> ${num(edit.tempo)}`);
    if (edit.thresholds) lines.push(`  thresholds ${piece.thresholds.map(num).join(' / ')} -> ${edit.thresholds.map(num).join(' / ')}`);
    const parts = layout(piece).parts;
    for (const [name, e] of Object.entries(edit.parts ?? {})) {
      const was = parts.find((p) => p.name === name);
      const said: string[] = [];
      if (!was) said.push('new');
      if (e.voice !== undefined) said.push(was ? `voice ${was.voice} -> ${e.voice}` : `voice ${e.voice}`);
      if (e.gain !== undefined) said.push(was ? `gain ${num(was.gain)} -> ${num(e.gain)}` : `gain ${num(e.gain)}`);
      if (e.levels) {
        const before = piece.levels.flatMap((ids, level) => (ids.includes(name) ? [level] : []));
        said.push(was ? `plays at ${levelsText(before)} -> ${levelsText(e.levels)}` : `plays at ${levelsText(e.levels)}`);
      }
      if (e.notation !== undefined) said.push('new notes:');
      lines.push(`  ${name}: ${said.join('; ')}`);
      if (e.notation !== undefined) for (const bar of e.notation.split(' | ')) lines.push(`      ${bar} |`);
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
  if (session.notes.trim()) lines.push('Notes', ...session.notes.trim().split('\n').map((l) => `  ${l}`), '');
  return lines.length ? lines.join('\n') : 'Nothing is changed.\n';
}
