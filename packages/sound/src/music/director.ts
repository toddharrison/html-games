// The music director: once a bar, just before its downbeat, turns the game's state into that bar's
// plan (which layers play, which stingers start). Every change lands on a bar line, so layers stay in
// step: they all loop on the same bar count.
//
// Intensity rises at once and falls one level at a time, only after the heat has stayed low for
// `HOLD_BARS`, so the music doesn't flap with every lull.

import type { Note, Piece } from './score.ts';

/** What the music hears from the game, read once a bar. */
export interface MusicInput {
  /** 0–1: how hot things are. */
  heat: number;
  /** What is present now that has a theme in the piece (a big enemy on the field). Names with no theme are ignored. */
  themes: readonly string[];
  /** Of those gone since the last bar, the ones that came to an end (were destroyed): only those play a theme's resolution, not ones left behind. */
  ended?: readonly string[];
}

export interface StingerPlay {
  id: string;
  /** Which of the stinger's bars plays. */
  bar: number;
}

export interface BarPlan {
  bar: number;
  level: number;
  layers: string[];
  stingers: StingerPlay[];
}

/** One note to play, `beat` counted from the bar's downbeat, `vel` already scaled by its part's gain. */
export interface NoteEvent<Voice extends string = string> extends Note {
  track: string;
  voice: Voice;
  /** The note's own dynamic, before its part's gain (0.4 ghost, 0.7 plain, 1 accent): its tone follows this. */
  dyn: number;
  /**
   * Slurred: it starts as the note before it in its part ends, on another pitch, unaccented, so
   * it's played without a new attack. The number is how far away that note was, in semitones
   * (positive: it was higher), for voices that slide.
   */
  slur?: number;
}

/** Bars the heat must stay below the current level before the music drops a level. */
export const HOLD_BARS = 2;

export class Director {
  private readonly piece: Piece;
  private bar = 0;
  private level = 0;
  private lowFor = 0;
  private present: string[] = [];
  private playing: StingerPlay[] = [];

  constructor(piece: Piece) {
    this.piece = piece;
  }

  next(input: MusicInput): BarPlan {
    const { piece } = this;
    const themes = input.themes.filter((id) => piece.themes[id]);
    for (const id of themes) if (!this.present.includes(id)) this.start(piece.themes[id]!.stinger);
    for (const id of this.present) if (!themes.includes(id) && input.ended?.includes(id)) this.start(piece.themes[id]!.resolve);
    this.present = themes;

    const floor = Math.max(0, ...themes.map((id) => piece.themes[id]!.floor));
    const target = Math.max(floor, levelFor(input.heat, piece.thresholds));
    if (target > this.level) {
      this.level = target;
      this.lowFor = 0;
      this.start(piece.rises?.[target]);
    } else if (target < this.level && ++this.lowFor >= HOLD_BARS) {
      this.level--;
      this.lowFor = 0;
    } else if (target === this.level) {
      this.lowFor = 0;
    }

    let layers = [...piece.levels[this.level]!];
    for (const id of themes) {
      const theme = piece.themes[id]!;
      layers = layers.filter((l) => !theme.replaces.includes(l));
      for (const l of theme.layers) if (!layers.includes(l)) layers.push(l);
    }
    const stingers = this.playing;
    const muted = new Set(stingers.flatMap((s) => piece.stingers[s.id]!.mutes));
    layers = layers.filter((l) => !muted.has(l));

    const plan: BarPlan = { bar: this.bar++, level: this.level, layers, stingers };
    this.playing = stingers.map((s) => ({ id: s.id, bar: s.bar + 1 })).filter((s) => piece.stingers[s.id]!.parts.some((p) => s.bar < p.bars.length));
    return plan;
  }

  /** Starts a stinger on the next bar planned: a cue of the game's own, apart from the themes' and the levels'. */
  cue(id: string): void {
    this.start(id);
  }

  private start(id: string | undefined): void {
    if (!id) return;
    if (!this.piece.stingers[id]) throw new Error(`${this.piece.id}: no stinger "${id}"`);
    this.playing.push({ id, bar: 0 });
  }
}

/** The intensity level for a heat: how many thresholds it has reached. */
export function levelFor(heat: number, thresholds: readonly number[]): number {
  return thresholds.filter((t) => heat >= t).length;
}

/** The notes a bar plan plays. Layers loop over the piece's bar count; stingers play their own bar. */
export function barEvents<Voice extends string>(piece: Piece<Voice>, plan: BarPlan): NoteEvent<Voice>[] {
  const out: NoteEvent<Voice>[] = [];
  const add = (track: string, part: { voice: Voice; gain: number }, notes: Note[] | undefined, before: Note[] | undefined) => {
    for (const n of notes ?? []) {
      const e: NoteEvent<Voice> = { ...n, vel: n.vel * part.gain, dyn: n.vel, track, voice: part.voice };
      const from = slurredFrom(n, notes!, before, piece.beatsPerBar);
      if (from !== undefined) e.slur = from;
      out.push(e);
    }
  };
  for (const id of plan.layers) {
    const l = piece.layers[id];
    if (!l) throw new Error(`${piece.id}: no layer "${id}"`);
    const at = plan.bar % l.bars.length;
    // The bar before it in the loop (none before the piece's first bar).
    add(id, l, l.bars[at], plan.bar > 0 ? l.bars[(at + l.bars.length - 1) % l.bars.length] : undefined);
  }
  for (const s of plan.stingers) {
    piece.stingers[s.id]!.parts.forEach((p, i) => add(`${s.id}.${i}`, p, p.bars[s.bar], p.bars[s.bar - 1]));
  }
  return out;
}

const ACCENT = 1;
const TOUCHING = 1e-3;

/**
 * Whether `n` is slurred from the note before it in its part (see `NoteEvent.slur`), and from how
 * far. Only a single line slurs: a note of a chord, or one after a chord, starts afresh.
 */
function slurredFrom(n: Note, bar: readonly Note[], before: readonly Note[] | undefined, beatsPerBar: number): number | undefined {
  if (n.vel >= ACCENT) return undefined;
  const ending: Note[] = [];
  let alone = true;
  for (const o of bar) {
    if (o === n) continue;
    if (Math.abs(o.beat - n.beat) < TOUCHING) alone = false;
    else if (Math.abs(o.beat + o.dur - n.beat) < TOUCHING) ending.push(o);
  }
  for (const o of before ?? []) if (Math.abs(o.beat + o.dur - beatsPerBar - n.beat) < TOUCHING) ending.push(o);
  if (!alone || ending.length !== 1 || ending[0]!.pitch === n.pitch) return undefined;
  return ending[0]!.pitch - n.pitch;
}

/** A scripted run of bars (for offline renders and MIDI export): plans and their notes, `beat` from bar 0. */
export function timeline<Voice extends string>(piece: Piece<Voice>, inputs: readonly MusicInput[]): { plans: BarPlan[]; notes: NoteEvent<Voice>[] } {
  const director = new Director(piece);
  const plans = inputs.map((input) => director.next(input));
  const notes = plans.flatMap((plan) => barEvents(piece, plan).map((n) => ({ ...n, beat: n.beat + plan.bar * piece.beatsPerBar })));
  return { plans, notes };
}
