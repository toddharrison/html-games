// Music as data: a piece is a set of looping layers written in a compact text notation, plus stingers
// (one-off phrases on a downbeat) and themes (the music of something that is present: its stinger when
// it arrives, its own layers while it stays, a resolution when it ends). Pure: no Web Audio here, so a
// game's scores are tested like any other content.
//
// Notation, one string per layer, bars split by `|`, tokens by spaces:
// - a pitch (`C3`, `Eb4`, `F#2`), a chord (`C3+G3+C4`), a rest (`.`), a tie (`-`, holds the last
//   notes on), or `%` alone in a bar (repeat the previous bar);
// - then optionally `:dur` in beats (`1`, `1/3`, `0.5`; defaults to the previous token's), `*n` to
//   repeat the token n times, and a dynamic: `!` (accent), `'` (ghost), or `@v`, a MIDI velocity from 1
//   to 127 for anything between (`dynamicOf`).
// Every bar must add up to the meter; the parser throws otherwise. `notate` writes notation back from
// notes, so music that comes in as MIDI can be kept as a score.
//
// `Voice` is the game's own list of instrument names: the package knows a voice only as a name.

export interface Note {
  /** Start, in beats from the bar's downbeat. */
  beat: number;
  /** Length in beats; may run past the bar line (ties). */
  dur: number;
  /** MIDI note number (60 = middle C). */
  pitch: number;
  /** 0–1. */
  vel: number;
}

/** A looping part: bar `n` of the piece plays `bars[n % bars.length]`. */
export interface Layer<Voice extends string = string> {
  voice: Voice;
  gain: number;
  bars: Note[][];
}

/** A one-off phrase that starts on a downbeat; its parts play together, bar by bar. */
export interface Stinger<Voice extends string = string> {
  parts: Layer<Voice>[];
  /** Layers silenced while it plays. */
  mutes: string[];
}

/** The music of something present: a stinger when it arrives, its own layers while it stays, a resolution. */
export interface Theme {
  stinger?: string;
  resolve?: string;
  layers: string[];
  /** Layers its own layers take the place of. */
  replaces: string[];
  /** The intensity level it holds the music at, at least. */
  floor: number;
}

/**
 * A recording that plays along with the bars: a background track, kept in step with the layers. Bar `n`
 * of the piece plays its bar `n % bars`, started on the downbeat. It is named in `levels`, in a theme's
 * `layers` and `replaces`, and in a stinger's `mutes` as a layer is, and comes in and goes out with a fade
 * where a layer starts and stops.
 */
export interface Recording {
  /** The game's name for the sound file. */
  file: string;
  gain: number;
  /** The bars it holds: it comes round after them. */
  bars: number;
  /** The tempo it was recorded at, in the piece's beats a minute; the piece's own unless given. */
  tempo?: number;
  /** Seconds into the file of its first downbeat (0 unless given). */
  lead?: number;
  /** Seconds it takes to come in, and to go out (`RECORDING_FADE` each unless given). */
  fadeIn?: number;
  fadeOut?: number;
  /**
   * What it keeps when a bar isn't the length it was recorded at (the game moved the tempo). `time` (unless
   * given): it is played faster or slower so each of its bars fills the bar, and its pitch moves with its
   * speed. `pitch`: it plays at its own speed and each bar starts on the downbeat, so a quicker bar loses
   * its end and a slower one hears the next bar's start twice: for a wash, not for a rhythm.
   */
  keeps?: 'time' | 'pitch';
}

/** Seconds a recording takes to come in or go out unless it says. */
export const RECORDING_FADE = 2;

export interface Piece<Voice extends string = string> {
  id: string;
  /** Beats a minute. */
  tempo: number;
  beatsPerBar: number;
  /** The note value of a beat (4, a quarter, unless it says 8), for the MIDI file's time signature. */
  beatUnit?: 4 | 8;
  layers: Record<string, Layer<Voice>>;
  /** The layers at each intensity level, quietest first. */
  levels: string[][];
  /** The heat (0–1) at which each level above the first begins. */
  thresholds: number[];
  stingers: Record<string, Stinger<Voice>>;
  themes: Record<string, Theme>;
  /** A stinger for the bar the music climbs to a level (by level): an arrival, such as a cymbal crash. */
  rises?: Record<number, string>;
  /** Recordings that play along, by the name the levels and themes know each by (never a layer's name). */
  recordings?: Record<string, Recording>;
}

const VEL = { normal: 0.7, accent: 1, ghost: 0.4 };
const EPS = 1e-6;
const PITCH_CLASS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const PITCH_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const TOKEN = /^([^:*!'@]+)(?::([\d./]+))?(?:\*(\d+))?(?:([!'])|@(\d+))?$/;

/** The MIDI velocities the three written dynamics go by: a ghost, a plain note, an accent. */
const GHOST_KEY = 80;
const PLAIN_KEY = 106;
/** From here up a velocity is an accent: 127 steps can land one a hair under. */
const ACCENT_KEY = 125;

/**
 * A MIDI velocity (1–127) as a note's dynamic (0–1): its square, so velocity follows loudness, with the
 * three written dynamics at their own velocities (80 a ghost, 106 a plain note, 125 and up an accent).
 */
export function dynamicOf(velocity: number): number {
  const v = Math.max(1, Math.min(127, Math.round(velocity)));
  if (v >= ACCENT_KEY) return VEL.accent;
  if (v === PLAIN_KEY) return VEL.normal;
  if (v === GHOST_KEY) return VEL.ghost;
  return (v / 127) ** 2;
}

/** A dynamic (0–1) as the MIDI velocity that plays it: the inverse of `dynamicOf`. */
export function velocityOf(dynamic: number): number {
  return Math.max(1, Math.min(127, Math.round(Math.sqrt(Math.max(0, dynamic)) * 127)));
}

/** `C4` → 60, `Eb3` → 51, `F#2` → 42. */
export function midi(name: string): number {
  const m = /^([A-G])(#|b)?(-?\d)$/.exec(name);
  if (!m) throw new Error(`bad pitch "${name}"`);
  const acc = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
  return 12 * (Number(m[3]) + 1) + PITCH_CLASS[m[1]!]! + acc;
}

function duration(src: string): number {
  const [n, d] = src.split('/');
  const v = d === undefined ? Number(n) : Number(n) / Number(d);
  if (!(v > 0)) throw new Error(`bad duration "${src}"`);
  return v;
}

/** Parses one layer's notation into bars of notes. */
export function parse(src: string, beatsPerBar: number): Note[][] {
  const bars: Note[][] = [];
  let dur = 1;
  let held: Note[] = [];
  src.split('|').forEach((barSrc, i) => {
    const tokens = barSrc.trim().split(/\s+/).filter(Boolean);
    if (tokens.length === 1 && tokens[0] === '%') {
      const prev = bars[i - 1];
      if (!prev) throw new Error(`bar ${i + 1}: % with no bar before it`);
      bars.push(prev.map((n) => ({ ...n })));
      held = [];
      return;
    }
    const bar: Note[] = [];
    let beat = 0;
    for (const token of tokens) {
      const m = TOKEN.exec(token);
      if (!m) throw new Error(`bar ${i + 1}: bad token "${token}"`);
      const [, head, durSrc, times, mark, key] = m;
      if (durSrc) dur = duration(durSrc);
      if (key !== undefined && !(Number(key) >= 1 && Number(key) <= 127)) throw new Error(`bar ${i + 1}: bad velocity "${token}"`);
      const vel = key !== undefined ? dynamicOf(Number(key)) : mark === '!' ? VEL.accent : mark === "'" ? VEL.ghost : VEL.normal;
      for (let k = 0; k < Number(times ?? 1); k++) {
        if (head === '-') {
          for (const n of held) n.dur += dur;
        } else if (head === '.') {
          held = [];
        } else {
          held = head!.split('+').map((p) => ({ beat, dur, pitch: midi(p), vel }));
          bar.push(...held);
        }
        beat += dur;
      }
    }
    if (Math.abs(beat - beatsPerBar) > EPS) throw new Error(`bar ${i + 1}: ${+beat.toFixed(3)} beats, not ${beatsPerBar}`);
    bars.push(bar);
  });
  return bars;
}

/** 60 → `C4`, 51 → `Eb3`: a pitch as the notation names it. */
export function pitchName(pitch: number): string {
  return `${PITCH_NAMES[((pitch % 12) + 12) % 12]}${Math.floor(pitch / 12) - 1}`;
}

/** A length in beats as the notation writes it: `2`, `1.5`, `1/3`. Throws if it is on no grid the notation has. */
function durationText(beats: number): string {
  for (const d of [1, 2, 4, 8, 3, 6, 12, 16, 24, 32, 48, 5, 10, 7, 9, 96]) {
    const n = Math.round(beats * d);
    if (n < 1 || Math.abs(beats * d - n) > 1e-4) continue;
    if (d === 1) return String(n);
    // Halves, quarters, and eighths read best as decimals; anything else as a fraction.
    return d <= 8 && (d & (d - 1)) === 0 ? String(n / d) : `${n}/${d}`;
  }
  throw new Error(`${+beats.toFixed(4)} beats is on no grid`);
}

function markOf(vel: number): string {
  if (Math.abs(vel - VEL.accent) < EPS) return '!';
  if (Math.abs(vel - VEL.ghost) < EPS) return "'";
  if (Math.abs(vel - VEL.normal) < EPS) return '';
  const key = velocityOf(vel);
  if (Math.abs(dynamicOf(key) - vel) > 1e-4) throw new Error(`a dynamic of ${+vel.toFixed(4)} is no MIDI velocity`);
  return `@${key}`;
}

/** Closer than this, two times are one: looser than `EPS`, for beats that are sums of thirds. */
const NEAR = 1e-4;
const same = (a: number, b: number) => Math.abs(a - b) < NEAR;

/** Each note in the bar it starts in: a bar's notes may be written past its end (a figure built over a tied note). */
export function rebar(bars: readonly (readonly Note[])[], beatsPerBar: number): Note[][] {
  const out: Note[][] = bars.map(() => []);
  bars.forEach((bar, i) => {
    for (const n of bar) {
      const over = Math.floor((n.beat + NEAR) / beatsPerBar);
      if (i + over >= bars.length) throw new Error(`bar ${i + 1}: a note starts past the part's last bar`);
      out[i + over]!.push({ ...n, beat: Math.max(0, n.beat - over * beatsPerBar) });
    }
  });
  return out;
}

/**
 * Writes bars of notes as notation: the inverse of `parse` (`parse(notate(bars, n), n)` is `bars`, its
 * chords' notes in order of pitch). A part is one line: notes that start together are a chord and
 * must end together at one dynamic, and nothing may start while something else still sounds. It
 * throws, naming the bar, for notes the notation can't hold.
 */
export function notate(written: readonly (readonly Note[])[], beatsPerBar: number): string {
  const bars = rebar(written, beatsPerBar);
  /** What sounds through each stretch of each bar: a chord's start, more of what came before, or nothing. */
  interface Token {
    head: string;
    dur: number;
    mark: string;
  }
  const out: Token[][] = bars.map(() => []);
  /** Beats of the note before still to come at the start of the bar being written. */
  let carry = 0;
  /** The bar that note began in. */
  let from = 0;
  bars.forEach((bar, i) => {
    const at = (what: string) => new Error(`bar ${i + 1}: ${what}`);
    const tokens = out[i]!;
    let beat = 0;
    if (carry > NEAR) {
      const part = Math.min(carry, beatsPerBar);
      tokens.push({ head: '-', dur: part, mark: '' });
      beat = part;
      carry -= part;
    }
    const starts = [...new Set(bar.map((n) => Math.round(n.beat * 1e4) / 1e4))].sort((a, b) => a - b);
    for (const start of starts) {
      const chord = bar.filter((n) => same(n.beat, start)).sort((a, b) => a.pitch - b.pitch);
      const first = chord[0]!;
      if (start < beat - NEAR) throw at(`${pitchName(first.pitch)} starts at beat ${+(start + 1).toFixed(3)} while ${tokens.at(-1)?.head === '-' ? `a note held over from bar ${from + 1}` : 'the note before it'} still sounds`);
      if (chord.some((n) => !same(n.dur, first.dur))) throw at(`the chord at beat ${+(start + 1).toFixed(3)} has notes of different lengths`);
      if (chord.some((n) => !same(n.vel, first.vel))) throw at(`the chord at beat ${+(start + 1).toFixed(3)} has notes at different dynamics`);
      if (chord.some((n, k) => k > 0 && n.pitch === chord[k - 1]!.pitch)) throw at(`${pitchName(first.pitch)} twice at beat ${+(start + 1).toFixed(3)}`);
      if (start > beat + NEAR) tokens.push({ head: '.', dur: start - beat, mark: '' });
      const inBar = Math.min(first.dur, beatsPerBar - start);
      tokens.push({ head: chord.map((n) => pitchName(n.pitch)).join('+'), dur: inBar, mark: markOf(first.vel) });
      beat = start + inBar;
      carry = first.dur - inBar;
      from = i;
    }
    if (beat < beatsPerBar - NEAR) tokens.push({ head: '.', dur: beatsPerBar - beat, mark: '' });
  });
  // A tie needs a bar to be written in: nothing can be held past the last one.
  if (carry > NEAR) throw new Error(`bar ${from + 1}: its last note runs ${+carry.toFixed(3)} beats past the part's last bar`);

  const equal = (a: readonly Note[], b: readonly Note[]) =>
    a.length === b.length && a.every((n, k) => same(n.beat, b[k]!.beat) && same(n.dur, b[k]!.dur) && n.pitch === b[k]!.pitch && same(n.vel, b[k]!.vel));
  const crosses = (bar: readonly Note[]) => bar.some((n) => n.beat + n.dur > beatsPerBar + NEAR);
  return out
    .map((tokens, i) => {
      // `%` copies the bar before, and nothing can be tied out of it or into it.
      if (i > 0 && bars[i]!.length && equal(bars[i]!, bars[i - 1]!) && !crosses(bars[i - 1]!) && tokens[0]?.head !== '-') return '%';
      const words: string[] = [];
      // Each bar says its first length, so it reads alone: a length carries on only within the bar.
      let dur = -1;
      for (let k = 0; k < tokens.length; ) {
        const t = tokens[k]!;
        let run = 1;
        while (k + run < tokens.length && tokens[k + run]!.head === t.head && same(tokens[k + run]!.dur, t.dur) && tokens[k + run]!.mark === t.mark) run++;
        // A long run of one stroke is written once with a count (a triplet is clearer written out).
        if (run < 4) run = 1;
        const length = same(t.dur, dur) ? '' : `:${durationText(t.dur)}`;
        dur = t.dur;
        words.push(`${t.head}${length}${run > 1 ? `*${run}` : ''}${t.mark}`);
        k += run;
      }
      return words.join(' ');
    })
    .join(' | ');
}

/** Shifts every note by `semis` semitones. */
export function transpose(bars: Note[][], semis: number): Note[][] {
  return bars.map((bar) => bar.map((n) => ({ ...n, pitch: n.pitch + semis })));
}

/** A layer from notation. */
export function layer<Voice extends string>(voice: Voice, gain: number, src: string, beatsPerBar: number): Layer<Voice> {
  return { voice, gain, bars: parse(src, beatsPerBar) };
}

/** Seconds per bar. */
export function barSeconds(piece: Pick<Piece, 'tempo' | 'beatsPerBar'>): number {
  return (piece.beatsPerBar * 60) / piece.tempo;
}

/** Every voice a piece can call on: its layers' and its stingers'. */
export function voicesOf<Voice extends string>(piece: Pick<Piece<Voice>, 'layers' | 'stingers'>): Voice[] {
  const parts = [...Object.values(piece.layers), ...Object.values(piece.stingers).flatMap((s) => s.parts)];
  return [...new Set(parts.map((p) => p.voice))];
}
