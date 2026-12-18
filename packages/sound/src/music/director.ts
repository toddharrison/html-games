// The music director: once a bar, just before its downbeat, turns the game's state into that bar's
// plan (which layers play, which stingers start). Every change lands on a bar line, so layers stay in
// step: they all loop on the same bar count.
//
// Intensity rises at once and falls one level at a time, only after the heat has stayed low for
// `HOLD_BARS`, so the music doesn't flap with every lull. A fall is played out, not cut: the level is
// held for one bar more, in which the layers that are going fade away (`BarPlan.leaving`).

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
  /** Of `layers`, the ones on their last bar: the level falls on the next, and they fade out toward this one's end. */
  leaving: string[];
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
  /** Its layer is leaving (`BarPlan.leaving`): it fades out with the bar. */
  fades?: true;
}

/** Bars the heat must stay below the current level before the music starts down a level: the last of them is the bar the leaving layers fade in. */
export const HOLD_BARS = 2;
/** How far through its last bar a leaving layer still plays in full: from there it fades, to nothing on the bar line. */
export const FADE_FROM = 0.5;

export class Director {
  private readonly piece: Piece;
  private bar = 0;
  private level = 0;
  private lowFor = 0;
  /** The bar just planned was the level's last: its layers were told to fade. */
  private fading = false;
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
    // The level's own layers a fall would take away, before it is known whether this bar is its last.
    let leaving: string[] = [];
    if (target > this.level) {
      this.level = target;
      this.lowFor = 0;
      this.fading = false;
      this.start(piece.rises?.[target]);
    } else if (target === this.level) {
      // Back up to where it is, even during the fade: nothing falls.
      this.lowFor = 0;
      this.fading = false;
    } else if (this.fading) {
      // The fade has been played: down a level, and the count starts again.
      this.level--;
      this.lowFor = 0;
      this.fading = false;
    } else if (++this.lowFor >= HOLD_BARS) {
      this.fading = true;
      const below = piece.levels[this.level - 1]!;
      leaving = piece.levels[this.level]!.filter((l) => !below.includes(l));
    }

    // A layer a present theme replaces is out, whichever present theme brings it and in whatever order
    // the themes are listed: a theme's layers too, but never by its own `replaces`.
    const replaced = (l: string, own?: string) => themes.some((id) => id !== own && piece.themes[id]!.replaces.includes(l));
    let layers = piece.levels[this.level]!.filter((l) => !replaced(l));
    for (const id of themes) for (const l of piece.themes[id]!.layers) if (!layers.includes(l) && !replaced(l, id)) layers.push(l);
    const stingers = this.playing;
    const muted = new Set(stingers.flatMap((s) => piece.stingers[s.id]!.mutes));
    layers = layers.filter((l) => !muted.has(l));

    const plan: BarPlan = { bar: this.bar++, level: this.level, layers, stingers, leaving: leaving.filter((l) => layers.includes(l)) };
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

/**
 * The notes a bar plan plays. Layers loop over the piece's bar count; stingers play their own bar. A
 * recording among the plan's layers has no notes: `barRecordings` names those.
 */
export function barEvents<Voice extends string>(piece: Piece<Voice>, plan: BarPlan): NoteEvent<Voice>[] {
  const out: NoteEvent<Voice>[] = [];
  const add = (track: string, part: { voice: Voice; gain: number }, notes: Note[] | undefined, before: Note[] | undefined, fades = false) => {
    for (const n of notes ?? []) {
      const e: NoteEvent<Voice> = { ...n, vel: n.vel * part.gain, dyn: n.vel, track, voice: part.voice };
      const from = slurredFrom(n, notes!, before, piece.beatsPerBar);
      if (from !== undefined) e.slur = from;
      if (fades) e.fades = true;
      out.push(e);
    }
  };
  for (const id of plan.layers) {
    const l = piece.layers[id];
    if (!l) {
      if (piece.recordings?.[id]) continue;
      throw new Error(`${piece.id}: no layer "${id}"`);
    }
    // A layer with no bars yet (a part being written) plays nothing.
    if (!l.bars.length) continue;
    const at = plan.bar % l.bars.length;
    // The bar before it in the loop (none before the piece's first bar).
    add(id, l, l.bars[at], plan.bar > 0 ? l.bars[(at + l.bars.length - 1) % l.bars.length] : undefined, plan.leaving.includes(id));
  }
  for (const s of plan.stingers) {
    piece.stingers[s.id]!.parts.forEach((p, i) => add(`${s.id}.${i}`, p, p.bars[s.bar], p.bars[s.bar - 1]));
  }
  return out;
}

/** The recordings a bar plan has playing: those of the piece's that are among its layers. */
export function barRecordings(piece: Pick<Piece, 'recordings'>, plan: Pick<BarPlan, 'layers'>): string[] {
  return plan.layers.filter((id) => piece.recordings?.[id]);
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
