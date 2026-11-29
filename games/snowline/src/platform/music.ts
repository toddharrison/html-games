// Music (SPEC 12.3): a few short, quiet pieces that play once, at moments that matter: the first fire,
// the first wide view from high ground, the first snow, and rescue. Nothing loops under ordinary play,
// and the game works without them. Each is a slow line of soft notes over a held low note, the line
// played through a simple echo so it hangs in the air.
//
// The notation, the bus, and the player are the sound package's (`@html-games/sound/music`); the pieces
// and the two voices are here. A piece is one long bar, played once.

import { barSeconds, echo, hz, layer, midi, MusicPlayer, osc, type Band, type Instrument, type Piece } from '@html-games/sound/music';
import { random } from './synth.ts';

type MusicVoice = 'line' | 'drone';

/** A note's level at its loudest: the line's, and the held note's under it. */
const LINE = 0.045;
const DRONE = 0.03;
/** Seconds the last note, the echo, and the held note are given to die away before a piece is taken apart. */
const TAIL = 8;

/** A soft note: a triangle wave that speaks quickly and fades for a while after its beat is over. `tune`: see `Tuned`. */
const line = (tune: number): Instrument => (ctx, out, { f, t, dur, vel }) => {
  const o = osc(ctx, 'triangle', f * tune);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vel, t + 0.05);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur * 1.4);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + dur * 1.5);
};

/** The held low note: it swells in and then falls away the whole length of the piece. */
const drone = (tune: number): Instrument => (ctx, out, { f, t, dur, vel }) => {
  const o = osc(ctx, 'sine', f * tune);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vel, t + 1.5);
  g.gain.linearRampToValueAtTime(0, t + dur + 1.5);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + dur + 1.6);
};

/**
 * A piece and its tuning. The pieces were written from a root in whole Hz (196, 220, 294), a hair off
 * the notation's concert pitch for two of them, and the echo makes a note's level depend on its exact
 * pitch: so each is played at the pitch it was written at, `tune` times the notation's.
 */
interface Tuned {
  score: Piece<MusicVoice>;
  tune: number;
}

/**
 * A piece from its line and the note held under it. `beat`: a beat's length in seconds. `beats`: how
 * many the line runs to. `root`: the Hz its first-named note, `from`, was written at.
 */
function piece(id: string, beat: number, beats: number, root: number, from: string, notes: string, held: string): Tuned {
  const score: Piece<MusicVoice> = {
    id,
    tempo: 60 / beat,
    beatsPerBar: beats,
    // A plain note is 0.7 in the notation: the gains bring it to the levels above.
    layers: { line: layer('line', LINE / 0.7, notes, beats), drone: layer('drone', DRONE / 0.7, `${held}:${beats}`, beats) },
    levels: [['line', 'drone']],
    thresholds: [],
    stingers: {},
    themes: {},
  };
  return { score, tune: root / hz(midi(from)) };
}

const PIECES: Record<string, Tuned> = {
  // Warm, rising: something has changed.
  fire: piece('fire', 0.55, 13, 196, 'G3', 'G3:1 B3 D4:2 E4:1 D4 G4:3 F#4:1 D4:3', 'G2'),
  // Open, wide intervals: the whole valley laid out.
  view: piece('view', 0.6, 17, 220, 'A3', 'A3:2 E4 A4 B4:1 C#5:3 B4:1 F#4:2 A4:4', 'A2'),
  // Sparse and high, falling: the season is turning.
  snow: piece('snow', 0.7, 14, 294, 'D4', 'D5:2 .:1 B4:2 A4 .:1 F#4:2 E4:4', 'D3'),
  // Home.
  rescue: piece('rescue', 0.5, 14, 196, 'G3', 'G3:1 B3 D4 G4:2 F#4:1 G4 B4:2 A4:1 G4:4', 'G2'),
};

/** The two voices, dry but for the line's echo (three quarters of a beat behind it). */
const band = (beat: number, tune: number): Band<MusicVoice> => ({
  level: 1,
  seats: { line: { level: 1, pan: 0, wet: 0, loose: 0, insert: echo(beat * 0.75, 0.35, 0.4) }, drone: { level: 1, pan: 0, wet: 0, loose: 0 } },
  instruments: { line: line(tune), drone: drone(tune) },
  // Every note as written.
  touch: 0,
  random,
});

/** A piece that is playing: when it will have died away (on the audio clock), and how to take it apart then. */
export interface Playing {
  until: number;
  stop(): void;
}

/** Plays a piece once, from a moment from now. */
export function playPiece(ctx: BaseAudioContext, out: AudioNode, name: string): Playing | null {
  const p = PIECES[name];
  if (!p) return null;
  const { score, tune } = p;
  let bars = 1;
  const player = new MusicPlayer(ctx, out, band(60 / score.tempo, tune), score, () => (bars-- > 0 ? { heat: 0, themes: [] } : null));
  // Its one bar is planned at once: nothing needs to tick it again.
  player.tick();
  return { until: ctx.currentTime + 0.1 + barSeconds(score) + TAIL, stop: () => player.engine.destroy() };
}
