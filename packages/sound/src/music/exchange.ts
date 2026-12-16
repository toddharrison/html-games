// A piece out to a DAW and back: its parts as a MIDI file a composer can open, play through the
// games' own instruments (the Bandstand plugin, `plugin/`), change, and export, and that file read back
// as parts in the score's notation, with what changed.
//
// A piece isn't a tune from start to end: it is looping layers the game stacks by how hot things are,
// and stingers it drops on a downbeat. So the file lays them out side by side instead: the loop first,
// every layer on its own track, then each stinger in bars of its own, a bar's rest between.
//
// - A track is named `part (voice)`: `pulse (legno)`, `siegeTank.0 (brass)`. The name is how a file
//   that comes back is matched to the score, so it has to survive the DAW; a changed voice in the
//   brackets is read as the part moved to that voice.
// - Every note is at its own pitch and length, and its velocity is its dynamic (`velocityOf`): 80 a
//   ghost, 106 plain, 125 and up an accent. The part's gain isn't in the file (it is a setting of the
//   plugin on that track), so a level changed in the DAW's mixer doesn't come back either.
// - What a file can't say (a new part's gain, the level a layer comes in at, what a stinger silences)
//   stays the score's.
//
// Pure: no Web Audio and no Node here.

import { encodeMidi, readMidi, type MidiNote } from './midi.ts';
import { dynamicOf, notate, pitchName, rebar, velocityOf, type Note, type Piece } from './score.ts';

/** One part of a piece as a track: a layer, or one of a stinger's parts. */
export interface Part<Voice extends string = string> {
  /** A layer's name, or a stinger's part as `stinger.n` (the director's own name for it). */
  name: string;
  voice: Voice;
  gain: number;
  kind: 'layer' | 'stinger';
  /** The section its bars are in. */
  section: string;
  /** When the game plays it, in words. */
  when: string;
  /** Its bars as the score has them, each note in the bar it starts in. A layer loops on them. */
  bars: Note[][];
  /** Seconds its commonest note lasts: for an instrument shaped by a note's length, which a keyboard can't know. */
  seconds: number;
}

/** A run of bars in the file: the loop, or one stinger. */
export interface Section {
  name: string;
  /** Its first bar, from 0, and how many it has. */
  bar: number;
  bars: number;
}

export interface Layout<Voice extends string = string> {
  sections: Section[];
  parts: Part<Voice>[];
  /** Bars in the whole file. */
  bars: number;
}

/** The section every layer is in. */
export const LOOP = 'loop';
/** Ticks to a quarter note in a file written here: every third, sixth, and thirty-second lands on a tick. */
const PPQ = 960;
/** The finest steps to a beat a played note is moved to: every half, third, quarter, sixth, eighth, and twelfth is on one. */
const GRID = 24;
const NEAR = 1e-4;

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/** A note within this many of the file's ticks of a grid's line was put there by a DAW's own snap, or written by `pieceMidi`. */
const DRAWN_TICKS = 0.6;
/** How far a played note's start, and its end, may be from a line and still be meant for it (beats). */
const START_SLACK = 1 / 32;
const END_SLACK = 1 / 16;

/**
 * A time in beats moved to the grid. One that is on a line already (of twenty-fourths, or of
 * thirty-seconds: within `drawn` beats of one) stays there. One that was played is moved to the coarsest
 * line within `slack` of it: the beat before the half beat, the half before the third, down to a
 * twenty-fourth.
 */
function snap(beat: number, slack: number, drawn: number): number {
  for (const steps of [GRID, 32]) {
    const line = Math.round(beat * steps) / steps;
    if (Math.abs(line - beat) <= drawn) return line;
  }
  for (const steps of [1, 2, 3, 4, 6, 8, 12]) {
    const line = Math.round(beat * steps) / steps;
    if (Math.abs(line - beat) <= slack) return line;
  }
  return Math.round(beat * GRID) / GRID;
}

function commonest(bars: readonly (readonly Note[])[]): number {
  const count = new Map<number, number>();
  for (const n of bars.flat()) count.set(Math.round(n.dur * 1000), (count.get(Math.round(n.dur * 1000)) ?? 0) + 1);
  let best = 0;
  let most = 0;
  for (const [dur, times] of count) if (times > most) [best, most] = [dur, times];
  return best / 1000;
}

/** A track's name for a part, and the part and voice a track's name gives. */
export function trackName(part: { name: string; voice: string }): string {
  return `${part.name} (${part.voice})`;
}

export function readTrackName(name: string): { name: string; voice?: string } {
  const m = /^(.*?)\s*\(\s*([^()\s]+)[^()]*\)\s*$/.exec(name.trim());
  return m ? { name: m[1]!.trim(), voice: m[2]! } : { name: name.trim() };
}

/** Where everything in a piece goes in its file. */
export function layout<Voice extends string>(piece: Piece<Voice>): Layout<Voice> {
  const B = piece.beatsPerBar;
  const beat = 60 / piece.tempo;
  const layerNames = Object.keys(piece.layers);
  const lengths = layerNames.map((id) => piece.layers[id]!.bars.length);
  // Long enough for every layer to come round a whole number of times.
  const loop = lengths.reduce((a, b) => (a * b) / gcd(a, b), 1);
  if (loop > 128) throw new Error(`${piece.id}: its layers don't come round together within 128 bars`);

  const parts: Part<Voice>[] = [];
  const seen = new Set<string>();
  const layer = (id: string, when: string) => {
    const l = piece.layers[id];
    if (!l || seen.has(id)) return;
    seen.add(id);
    parts.push({ name: id, voice: l.voice, gain: l.gain, kind: 'layer', section: LOOP, when, bars: rebar(l.bars, B), seconds: commonest(l.bars) * beat });
  };
  piece.levels.forEach((ids, level) => ids.forEach((id) => layer(id, level === 0 ? 'always' : `from level ${level}`)));
  for (const [id, theme] of Object.entries(piece.themes)) theme.layers.forEach((l) => layer(l, `while ${id} is present`));
  layerNames.forEach((id) => layer(id, 'never (in no level and no theme)'));

  const sections: Section[] = [{ name: LOOP, bar: 0, bars: loop }];
  let bar = loop + 1;
  const cue = (id: string): string => {
    const arrives = Object.entries(piece.themes).filter(([, t]) => t.stinger === id);
    const ends = Object.entries(piece.themes).filter(([, t]) => t.resolve === id);
    const rises = Object.entries(piece.rises ?? {}).filter(([, s]) => s === id);
    const said = [...arrives.map(([t]) => `as ${t} arrives`), ...ends.map(([t]) => `as ${t} ends`), ...rises.map(([level]) => `on reaching level ${level}`)];
    return said.length ? said.join(', ') : 'when the game calls for it';
  };
  for (const [id, stinger] of Object.entries(piece.stingers)) {
    const bars = Math.max(1, ...stinger.parts.map((p) => p.bars.length));
    sections.push({ name: id, bar, bars });
    stinger.parts.forEach((p, i) => {
      parts.push({ name: `${id}.${i}`, voice: p.voice, gain: p.gain, kind: 'stinger', section: id, when: cue(id), bars: rebar(p.bars, B), seconds: commonest(p.bars) * beat });
    });
    bar += bars + 1;
  }
  return { sections, parts, bars: bar - 1 };
}

/** A piece as a MIDI file for a DAW: a named track for every part, the loop and then each stinger, a marker on each. */
export function pieceMidi<Voice extends string>(piece: Piece<Voice>): Uint8Array {
  const B = piece.beatsPerBar;
  const unit = piece.beatUnit ?? 4;
  const beatTicks = (PPQ * 4) / unit;
  const { sections, parts } = layout(piece);
  return encodeMidi({
    ppq: PPQ,
    tempo: (piece.tempo * 4) / unit,
    numerator: B,
    denominator: unit,
    markers: sections.map((s) => ({ tick: Math.round(s.bar * B * beatTicks), name: s.name === LOOP ? `${piece.id}: the loop` : `stinger: ${s.name}` })),
    tracks: parts.map((part) => {
      const section = sections.find((s) => s.name === part.section)!;
      const notes: MidiNote[] = [];
      // A layer comes round as often as the loop has room for; a stinger plays once.
      const rounds = part.kind === 'layer' ? section.bars / part.bars.length : 1;
      for (let round = 0; round < rounds; round++) {
        part.bars.forEach((bar, i) => {
          const start = (section.bar + round * part.bars.length + i) * B;
          for (const n of bar) {
            notes.push({ tick: Math.round((start + n.beat) * beatTicks), ticks: Math.max(1, Math.round(n.dur * beatTicks)), pitch: n.pitch, velocity: velocityOf(n.vel) });
          }
        });
      }
      return { name: trackName(part), notes };
    }),
  });
}

/** A part as a file that came back has it. */
export interface PartRead<Voice extends string = string> {
  name: string;
  /** Its voice: the track's name's, if it gave one, else the score's; for a track new to the score with neither, the one it was given. */
  voice: Voice | string;
  /** The score's part of that name; undefined for a track the score has no part for. */
  was?: Part<Voice>;
  /** A layer, or (`stinger.n`) a part of a stinger: for a new track, by the bars its notes are in. */
  kind: 'layer' | 'stinger';
  /** Its track's own name, where the part's isn't it (a new part of a stinger is named by the stinger). */
  track?: string;
  /** True if its notes differ from the score's (or it is new). */
  changed: boolean;
  /** True if its track's name gives another voice than the score's. */
  revoiced: boolean;
  /** Its bars: a layer's cut down to what it loops on. */
  bars: Note[][];
  /** Those bars in the score's notation; undefined if they can't be written, and `problems` says why. */
  notation?: string;
}

export interface PieceRead<Voice extends string = string> {
  /** The file's tempo in the piece's beats a minute, if it isn't the piece's. */
  tempo?: number;
  parts: PartRead<Voice>[];
  /** The score's parts the file has no track for: left as they are. */
  missing: string[];
  /** What was put right to make a part of a played line, part by part: for the composer to know of. */
  tidied: string[];
  /** What couldn't be read as it was meant: each needs a person. */
  problems: string[];
}

/** What a file is read with, beyond the piece. */
export interface ReadOptions {
  /** The band's voices. With them, a track new to the score always gets one: its name's if the band has it, else the one its name is nearest, else `fallback`. */
  voices?: readonly string[];
  /** The voice a new track plays on when its name says none (the band's first unless given). */
  fallback?: string;
}

interface Line {
  start: number;
  end: number;
  pitches: number[];
  velocity: number;
}

const keyOf = (bars: readonly (readonly Note[])[]) =>
  JSON.stringify(bars.map((bar) => [...bar].sort((a, b) => a.beat - b.beat || a.pitch - b.pitch).map((n) => [Math.round(n.beat * GRID * 4), Math.round(n.dur * GRID * 4), n.pitch, Math.round(n.vel * 1e4)])));

/** The fewest bars a layer of these loops on. */
function period(bars: Note[][]): Note[][] {
  for (let p = 1; p < bars.length; p++) {
    if (bars.length % p) continue;
    const first = keyOf(bars.slice(0, p));
    let same = true;
    for (let at = p; at < bars.length && same; at += p) same = keyOf(bars.slice(at, at + p)) === first;
    if (same) return bars.slice(0, p);
  }
  return bars;
}

const plain = (s: string) => s.toLowerCase().replace(/[^a-z\d]/g, '');

/** The voice a track's name says: one of `voices` written in it (`Low Brass 2` is lowBrass), the longest if several are. */
export function voiceNamed(track: string, voices: readonly string[]): string | undefined {
  const name = plain(track);
  return [...voices].sort((a, b) => b.length - a.length).find((v) => plain(v) && name.includes(plain(v)));
}

/**
 * Reads a piece's MIDI file as it came back from a DAW, against the piece as the score has it.
 *
 * Each track is matched to a part by its name. Its notes are moved to the grid (`snap`: a drawn note
 * stays where it is, a played one goes to the line it was meant for), and made one line, since that is
 * what a part is: notes struck together become a chord of one
 * length and one dynamic, and a note still sounding when the next begins is ended there. `tidied`
 * counts what that changed; `problems` lists what it couldn't keep.
 *
 * A track the score has no part for is new. What it has in the loop's bars is a new layer of its name;
 * what it has in a stinger's bars is a new part of that stinger, named as the director names them
 * (`stinger.n`, after the ones the score has, in the file's order).
 */
export function readPieceMidi<Voice extends string>(bytes: Uint8Array, piece: Piece<Voice>, o: ReadOptions = {}): PieceRead<Voice> {
  const file = readMidi(bytes);
  const B = piece.beatsPerBar;
  const unit = piece.beatUnit ?? 4;
  const beatTicks = (file.ppq * 4) / unit;
  const beatSeconds = 60 / piece.tempo;
  const drawn = DRAWN_TICKS / beatTicks;
  const { sections, parts } = layout(piece);
  const out: PieceRead<Voice> = { parts: [], missing: [], tidied: [], problems: [] };

  if (file.numerator !== B || file.denominator !== unit) {
    out.problems.push(`the file is in ${file.numerator}/${file.denominator}, the piece in ${B}/${unit}: its bars can't be read against the score's`);
    return out;
  }
  const tempo = (file.tempo * unit) / 4;
  if (Math.abs(tempo - piece.tempo) > 0.05) out.tempo = +tempo.toFixed(2);
  if (file.changes) out.problems.push(`the file changes tempo or meter ${file.changes} time${file.changes > 1 ? 's' : ''} after its start: a piece has one of each, and only the first was read`);

  const barOf = (beat: number) => `bar ${Math.floor(beat / B + NEAR) + 1}`;
  const spanOf = (s: Section) => `${s.name === LOOP ? 'the loop' : s.name}, bar${s.bars > 1 ? `s ${s.bar + 1} to ${s.bar + s.bars}` : ` ${s.bar + 1}`}`;
  interface Placed {
    start: number;
    end: number;
    pitch: number;
    velocity: number;
    /** How far it was moved to its line (beats); 0 for one drawn there. */
    moved: number;
  }
  /** A track's notes on the grid. */
  const placed = (notes: readonly MidiNote[]): Placed[] =>
    notes.map((n) => {
      const raw = n.tick / beatTicks;
      const start = snap(raw, START_SLACK, drawn);
      const end = Math.max(start + 1 / 32, snap((n.tick + n.ticks) / beatTicks, END_SLACK, drawn));
      return { start, end, pitch: n.pitch, velocity: n.velocity, moved: Math.abs(raw - start) > drawn ? Math.abs(raw - start) : 0 };
    });
  const within = (n: Placed, s: Section) => n.start >= s.bar * B - NEAR && n.start < (s.bar + s.bars) * B - NEAR;

  /** One part from the notes that start in its section's bars. */
  const part = (name: string, voice: string, section: Section, was: Part<Voice> | undefined, notes: Placed[], track?: string): void => {
    const from = section.bar * B;
    const to = (section.bar + section.bars) * B;
    const said = (what: string) => `${name}: ${what}`;
    const moved = notes.filter((n) => n.moved);
    if (moved.length) out.tidied.push(said(`${moved.length} note${moved.length > 1 ? 's' : ''} moved onto the grid, the furthest by ${(Math.max(...moved.map((n) => n.moved)) * beatSeconds * 1000).toFixed(0)} ms`));

    // One line: chords of one length and one dynamic, each ending by the time the next begins.
    const lines: Line[] = [];
    let evened = 0;
    for (const n of [...notes].sort((a, b) => a.start - b.start || a.pitch - b.pitch)) {
      const last = lines.at(-1);
      if (last && Math.abs(last.start - n.start) < NEAR) {
        if (last.pitches.includes(n.pitch)) continue;
        if (Math.abs(last.end - n.end) > NEAR || last.velocity !== n.velocity) evened++;
        last.pitches.push(n.pitch);
        last.end = Math.max(last.end, n.end);
        last.velocity = Math.max(last.velocity, n.velocity);
      } else {
        lines.push({ start: n.start, end: n.end, pitches: [n.pitch], velocity: n.velocity });
      }
    }
    if (evened) out.tidied.push(said(`${evened} note${evened > 1 ? 's' : ''} of chords given their chord's longest length and loudest velocity`));
    let ended = 0;
    lines.forEach((line, i) => {
      const next = lines[i + 1];
      const stop = Math.min(next ? next.start : to, to);
      if (line.end <= stop + NEAR) return;
      const cut = line.end - stop;
      // A legato overlap is a player's touch. A note held on under others is a second line.
      if (next && stop < to && cut * beatSeconds > 0.1 && cut > (line.end - line.start) / 4) {
        out.problems.push(said(`${barOf(line.start)}: ${line.pitches.map(pitchName).join('+')} is held for ${+(cut).toFixed(2)} beats under what follows it; a part is one line, so it was ended there (a second line needs a track of its own)`));
      } else {
        ended++;
      }
      line.end = stop;
    });
    if (ended) out.tidied.push(said(`${ended} note${ended > 1 ? 's' : ''} ended where the next began, or at the end of ${section.name === LOOP ? 'the loop' : 'the stinger'}`));

    const all: Note[][] = Array.from({ length: section.bars }, () => []);
    for (const line of lines) {
      const bar = Math.floor((line.start - from) / B + NEAR);
      for (const pitch of line.pitches) all[bar]!.push({ beat: Math.max(0, line.start - from - bar * B), dur: line.end - line.start, pitch, vel: dynamicOf(line.velocity) });
    }

    // Against the score: a layer's bars as often as the loop has them.
    const kind = was?.kind ?? (section.name === LOOP ? 'layer' : 'stinger');
    const wasAll = was ? Array.from({ length: section.bars }, (_, i) => (was.kind === 'layer' ? was.bars[i % was.bars.length]! : (was.bars[i] ?? []))) : undefined;
    const changed = !wasAll || keyOf(all) !== keyOf(wasAll);
    const bars = !changed ? was!.bars : kind === 'layer' ? period(all) : all;
    const read: PartRead<Voice> = { name, voice, was, kind, changed, revoiced: !!was && voice !== was.voice, bars };
    if (track !== undefined && track !== name) read.track = track;
    try {
      read.notation = notate(bars, B);
    } catch (e) {
      out.problems.push(said(`can't be written as notation: ${(e as Error).message}`));
    }
    out.parts.push(read);
  };

  const seen = new Set<string>();
  /** The next part of each stinger that a new track would be. */
  const next = new Map<string, number>();
  for (const track of file.tracks) {
    const named = readTrackName(track.name);
    const was = parts.find((p) => p.name === named.name);
    // A track of no notes that is none of the score's is the DAW's own (a tempo track, a folder).
    if (!was && !track.notes.length) continue;
    if (seen.has(named.name)) {
      out.problems.push(`${named.name}: two tracks have this name; only the first was read`);
      continue;
    }
    seen.add(named.name);
    const notes = placed(track.notes);

    if (was) {
      const section = sections.find((s) => s.name === was.section)!;
      const mine = notes.filter((n) => within(n, section));
      const outside = notes.length - mine.length;
      if (outside) out.problems.push(`${named.name}: ${outside} note${outside > 1 ? 's' : ''} outside its own bars (${spanOf(section)}) ${outside > 1 ? 'were' : 'was'} left out`);
      part(named.name, named.voice ?? was.voice, section, was, mine);
      continue;
    }

    // New to the score: a voice for it, then a part for each section it has notes in.
    const title = named.name || 'a track with no name';
    let voice = named.voice ?? '';
    if (o.voices) {
      if (!o.voices.includes(voice)) {
        const guess = voiceNamed(track.name, o.voices);
        const given = guess ?? o.fallback ?? o.voices[0] ?? '';
        out.tidied.push(`${title}: a new track${voice ? `, and the band has no "${voice}"` : ' with no voice in its name'}; it plays on ${given}${guess ? ' (from its name)' : ''} until you choose another`);
        voice = given;
      }
    } else if (!voice) {
      out.problems.push(`${title}: a new track with no voice in its name: name it "part (voice)"`);
    }
    let left = notes;
    for (const section of sections) {
      const mine = left.filter((n) => within(n, section));
      if (!mine.length) continue;
      left = left.filter((n) => !mine.includes(n));
      if (section.name === LOOP) {
        part(named.name, voice, section, undefined, mine);
      } else {
        const index = next.get(section.name) ?? piece.stingers[section.name]!.parts.length;
        next.set(section.name, index + 1);
        part(`${section.name}.${index}`, voice, section, undefined, mine, named.name);
      }
    }
    if (left.length) out.problems.push(`${title}: ${left.length} note${left.length > 1 ? 's' : ''} in the bars of rest between sections ${left.length > 1 ? 'were' : 'was'} left out (${[...new Set(left.map((n) => barOf(n.start)))].slice(0, 6).join(', ')})`);
  }
  out.missing = parts.filter((p) => !seen.has(p.name)).map((p) => p.name);
  return out;
}

/** A piece's name as a title: its id with a capital. */
export function titleOf(piece: Pick<Piece, 'id'>): string {
  return piece.id.charAt(0).toUpperCase() + piece.id.slice(1);
}

/** A piece's parts as a table of text: its tracks, what plays each, at what gain, when, and in which bars of the file. */
export function partsTable<Voice extends string>(piece: Piece<Voice>): string {
  const { sections, parts } = layout(piece);
  const rows = parts.map((p) => {
    const s = sections.find((x) => x.name === p.section)!;
    const span = s.bars > 1 ? `${s.bar + 1}-${s.bar + s.bars}` : `${s.bar + 1}`;
    const bars = p.kind === 'layer' && p.bars.length < s.bars ? `${span} (${p.bars.length} bar${p.bars.length > 1 ? 's' : ''}, repeated)` : span;
    return [trackName(p), p.voice, p.gain.toFixed(2), bars, p.when];
  });
  const head = ['Track', 'Voice', 'Part gain', 'Bars', 'The game plays it'];
  const width = head.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i]!.length)));
  const line = (r: string[]) => r.map((c, i) => c.padEnd(width[i]!)).join('  ').trimEnd();
  return [line(head), line(width.map((w) => '-'.repeat(w))), ...rows.map(line)].join('\n');
}

/**
 * A band's parts as C++ for the plugin (`snd::Part` in `plugin/src/dsp/Band.h`): every part of every
 * piece with its voice, its gain, and its note length, so a track is set up by picking its part. A game
 * writes this to a file its band includes, and a test of its own keeps the file in step with its scores.
 */
export function bandParts(pieces: readonly Piece[], source: string): string {
  const q = (s: string) => `"${s.replace(/[\\"]/g, '\\$&')}"`;
  const f = (x: number) => `${Number.isInteger(x) ? x.toFixed(1) : +x.toFixed(4)}f`;
  const rows = pieces.flatMap((piece) => layout(piece).parts.map((p) => `    {${q(titleOf(piece))}, ${q(p.name)}, ${q(p.voice)}, ${f(p.gain)}, ${f(+p.seconds.toFixed(2))}, ${p.kind === 'stinger'}},`));
  return [`// Written by ${source} from the game's scores: don't edit it by hand.`, '// Each part of each piece: its piece, its name, its voice, its gain, the seconds its commonest note lasts, and whether it is a stinger\'s.', ...rows, ''].join('\n');
}
