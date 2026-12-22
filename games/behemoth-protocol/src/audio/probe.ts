import { seeded } from '@html-games/sound';
import { barSeconds, MusicEngine, timeline, voicesOf, type MusicInput } from '@html-games/sound/music';
import { BAND } from './music/orchestra';
import type { Piece } from './music/score';
import { LAST_STAND, SCORES } from './music/scores';
import { random } from './random';

/**
 * How hard this machine would work to play the music at its busiest, measured in a few tens of
 * milliseconds as the game starts (FEATURES §13 "The slow-machine tier"): the reading the game takes its
 * lighter sound by (`LIMITS.tier`; `chooseTier` in context.ts), and the sound check's fourth line.
 *
 * The sound check's first line (and the bench's) renders the busiest piece's whole last stand and times
 * its busiest tenth of a second: about ten seconds of work, far too long for a start. This renders the
 * same notes through the same orchestra, cut down to the moment of it with the most notes sounding: every
 * note sounding then struck at once, through the seats and their inserts, for a few hundredths of a second.
 * Not the hall: readying its impulse took a third of the probe's time, and it is a tenth of the music's cost
 * (the bench's "without the hall"). The time against the sound's is a share of one core like the sound
 * check's, but of another moment, so it is scaled to the sound check's by one number measured on the M5 Pro
 * (`SCALE`). On a machine of another kind the two may not keep the same ratio: the sound check page shows
 * both, so a visitor's result says how far.
 *
 * Seeded, so every run plays the same notes the same way; the best of `RUNS`, so one slow run (the first,
 * before the code is warm, or one the machine was busy for) doesn't count.
 */

/** The last stand, sixteen bars: the scene the sound check's first line times (and the bench's `--where`). */
export const IN_STAND: MusicInput[] = Array.from({ length: 16 }, () => ({ heat: 1, themes: [LAST_STAND], ended: [] }));

/** The piece with the most notes in a scene: the one whose music costs most there. */
export function busiestPiece(inputs: readonly MusicInput[]): Piece {
  const counts = SCORES.map((s) => ({ piece: s.piece, notes: timeline(s.piece, inputs).notes.length }));
  return counts.reduce((a, b) => (b.notes > a.notes ? b : a)).piece;
}

/** The render's rate: the sound check's, whatever the device's own. */
const RATE = 44100;
/** Seconds of sound a run renders. */
const SECONDS = 0.03;
const RUNS = 3;
/** How long past its written end a note is taken to be sounding (s): its ring. */
const RING = 1;
/**
 * The sound check's first line over this one's raw share, on the M5 Pro with nothing else busy (2026-12-18,
 * headless Chrome, nine page loads, the middle of each: 32.0% over 28.0%). See FEATURES §13 "The slow-machine
 * tier" for how it moved while the machine was busy.
 */
const SCALE = 1.15;

/** The notes sounding at the moment of the busiest piece's last stand that has the most, all struck on beat 0. */
function chord() {
  const piece = busiestPiece(IN_STAND);
  const beat = barSeconds(piece) / piece.beatsPerBar;
  const notes = timeline(piece, IN_STAND).notes;
  const spans = notes.map((n) => [n.beat * beat, (n.beat + n.dur) * beat + RING] as const);
  const starts = spans.map(([s]) => s).sort((a, b) => a - b);
  const ends = spans.map(([, e]) => e).sort((a, b) => a - b);
  let at = 0;
  let most = 0;
  let gone = 0;
  for (let i = 0; i < starts.length; i++) {
    const s = starts[i]!;
    if (starts[i + 1] === s) continue;
    while (ends[gone]! < s) gone++;
    if (i + 1 - gone > most) [most, at] = [i + 1 - gone, s];
  }
  const sounding = notes.filter((_, i) => spans[i]![0] <= at && spans[i]![1] >= at).map((n) => ({ ...n, beat: 0 }));
  return { piece, beat, sounding };
}

/**
 * The probe's reading: an estimate of the busiest piece's last stand's busiest tenth of a second at the full
 * rate, as a share of one core (0.35: about a third), in the sound check's own units. Browser only.
 */
export async function probe(): Promise<number> {
  const { piece, beat, sounding } = chord();
  const band = { ...BAND, hall: undefined };
  let best = Infinity;
  for (let k = 0; k < RUNS; k++) {
    const ctx = new OfflineAudioContext(2, Math.ceil(SECONDS * RATE), RATE);
    const roll = random.use(seeded(1));
    try {
      new MusicEngine(ctx, ctx.destination, band, voicesOf(piece)).playBar(sounding, 0, beat);
    } finally {
      random.use(roll);
    }
    const began = performance.now();
    await ctx.startRendering();
    best = Math.min(best, performance.now() - began);
  }
  return (best / (SECONDS * 1000)) * SCALE;
}
