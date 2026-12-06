// The music (SPEC 18.5): a few short tunes for a small band, played now and then in the background with long
// quiet between them. A guitar picked or strummed, a bass, someone whistling, a mouth organ. All of it is
// written here and nowhere else; none of it is anyone else's tune (SPEC 3).
//
// A tune is its parts, each a phrase of `phrase` bars in the sound package's notation (bars split by `|`; a
// pitch `G3`, a chord `G3+B3+D4`, a rest `.`, a tie `-`, `%` the bar again; `:beats` carried on to the next
// token, `*n` to repeat, `'` soft and `!` hard), and its form: which parts play in each pass through the
// phrase. The platform parses and plays it (platform/music.ts); nothing here is code.

export type MusicVoice = 'guitar' | 'bass' | 'whistle' | 'harp';

/** Where she is when a tune suits: alongside, or out on a lane. */
export type Mood = 'berth' | 'lane';

export interface TunePart {
  voice: MusicVoice;
  /** Its level in the tune's mix (a plain note is 0.7 of it). */
  gain: number;
  notes: string;
  /** Semitones up (down, if negative) from what is written: a line given to a lower voice. */
  shift?: number;
}

/** One pass through the phrase: who plays, and which bars of it (the whole phrase unless given). */
export interface TuneSection {
  play: string[];
  from?: number;
  to?: number;
}

export interface Tune {
  id: string;
  moods: Mood[];
  /** Beats a minute, and beats a bar. */
  tempo: number;
  beats: number;
  /** Bars in the phrase every part is written to. */
  phrase: number;
  parts: Record<string, TunePart>;
  form: TuneSection[];
}

/** When the band plays (seconds, each a range rolled in) *(tuning)*. */
export const MUSIC = {
  /** From the first touch of the page to the first tune. */
  first: [6, 14],
  /** The quiet between one tune's end and the next. */
  gap: [150, 330],
  /** The quiet after she casts off or ties up, before a tune that suits the new place. */
  moved: [20, 45],
  /** Seconds a tune takes to fall away when trouble starts, and when she casts off or ties up under it. */
  hushFade: 2.5,
  moveFade: 6,
  /** Seconds the last notes and the room are given to die away before the band is put down. */
  tail: 6,
} as const;

// The berth: a slow waltz in G. The guitar takes the low string on one and the chord on two and three.
const WALTZ_GUITAR = `G2:1 G3+B3+D4*2' | D3:1 G3+B3+D4*2' | C3:1 G3+C4+E4*2' | G2:1 G3+B3+D4*2' |
  G2:1 G3+B3+D4*2' | E2:1 G3+B3+E4*2' | D3:1 F#3+A3+D4*2' | A2:1 F#3+A3+C4*2' |
  G2:1 G3+B3+D4*2' | D3:1 G3+B3+D4*2' | C3:1 G3+C4+E4*2' | G2:1 G3+B3+D4*2' |
  A2:1 A3+C4+E4*2' | D3:1 F#3+A3+D4*2' | G2:1 G3+B3+D4*2' | G2:1 G3+B3+D4:2'`;
const WALTZ_BASS = `G2:3 | D2 | C2 | G2 | G2 | E2 | D2 | D2:2 F#2:1 |
  G2:3 | D2 | C2 | G2 | A2 | D2 | G2:2 D2:1 | G2:3`;
const WALTZ_AIR = `B5:2 D6:1 | B5:1 G5:2 | E5:2 G5:1 | D5:3 | G5:1 A5 B5 | G5:2 E5:1 | F#5:2 A5:1 | A5:2 .:1 |
  B5:2 D6:1 | B5:1 G5:2 | C6:2 A5:1 | B5:2 G5:1 | E5:1 A5 C6 | A5:2 F#5:1 | G5:3 | -:2 .:1`;
const WALTZ_REEDS = `B4+D5:3 | % | C5+E5:3 | B4+D5:3 | % | B4+E5:3 | A4+D5:3 | A4+C5:3 |
  B4+D5:3 | % | C5+E5:3 | B4+D5:3 | A4+C5:3 | A4+D5:3 | G4+B4:3 | -:3`;

// The lane: slow and alone, in A minor. The guitar picks each chord up and back down, a note at a time.
const LANE_GUITAR = `A2:0.5 E3' A3 C4' E4 C4' A3' E3' | % | F2:0.5 C3' F3 A3' C4 A3' F3' C3' | C3:0.5 G3' C4 E4' G4 E4' C4' G3' |
  D3:0.5 A3' D4 F4' A4 F4' D4' A3' | A2:0.5 E3' A3 C4' E4 C4' A3' E3' | E2:0.5 B2' E3 G#3' B3 G#3' E3' B2' | A2:0.5 E3' A3 C4' E4:2`;
const LANE_BASS = `A1:4 | % | F2:4 | C2:4 | D2:4 | A1:4 | E2:4 | A1:4`;
const LANE_AIR = `E5:3 A5:1 | C6:2 B5:1 A5 | A5:3 F5:1 | G5:2 E5 | F5:1 A5 D6:2 | C6:2 A5 | B5:3 G#5:1 | A5:4`;
const LANE_ANSWER = `.:2 A4:1 C5 | E5:3 D5:1 | C5:4 | .:1 E5 G5:2 | F5:2 E5:1 D5 | E5:2 C5 | B4:2 E5 | A4:4`;

// The trail: an easy amble in D with a flat seventh. Low string, chord, the other low string, chord.
const TRAIL_GUITAR = `D3:1 F#3+A3+D4' A2 F#3+A3+D4' | % | C3:1 G3+C4+E4' G2 G3+C4+E4' | G2:1 G3+B3+D4' D3 G3+B3+D4' |
  D3:1 F#3+A3+D4' A2 F#3+A3+D4' | % | C3:1 G3+C4+E4' G2 G3+B3+D4' | D3:1 F#3+A3+D4' A2:2`;
const TRAIL_BASS = `D2:2 A1 | % | C2:2 G2 | G2:2 D2 | D2:2 A1 | % | C2:2 G2 | D2:2 A1:1 D2`;
const TRAIL_AIR = `F#5:1.5 A5:0.5 A5:2 | B5:1 A5 F#5:2 | E5:1.5 G5:0.5 G5:2 | B5:1 G5 D5:2 |
  F#5:1 A5 D6:2 | C6:1 A5 F#5:2 | E5:1 G5 B5 G5 | A5:1 F#5 D5:2`;

export const TUNES: Tune[] = [
  {
    id: 'berth',
    moods: ['berth'],
    tempo: 96,
    beats: 3,
    phrase: 16,
    parts: {
      guitar: { voice: 'guitar', gain: 0.8, notes: WALTZ_GUITAR },
      bass: { voice: 'bass', gain: 0.7, notes: WALTZ_BASS },
      air: { voice: 'whistle', gain: 0.6, notes: WALTZ_AIR },
      reeds: { voice: 'harp', gain: 0.32, notes: WALTZ_REEDS },
    },
    form: [
      { play: ['guitar'], from: 8 },
      { play: ['guitar', 'bass', 'air'] },
      { play: ['guitar', 'bass', 'reeds'] },
      { play: ['guitar', 'bass', 'air', 'reeds'] },
      { play: ['guitar', 'bass'], from: 8 },
    ],
  },
  {
    id: 'lane',
    moods: ['lane'],
    tempo: 66,
    beats: 4,
    phrase: 8,
    parts: {
      guitar: { voice: 'guitar', gain: 0.8, notes: LANE_GUITAR },
      bass: { voice: 'bass', gain: 0.6, notes: LANE_BASS },
      air: { voice: 'whistle', gain: 0.6, notes: LANE_AIR },
      answer: { voice: 'harp', gain: 0.5, notes: LANE_ANSWER },
    },
    form: [
      { play: ['guitar'] },
      { play: ['guitar', 'bass', 'air'] },
      { play: ['guitar', 'bass', 'answer'] },
      { play: ['guitar', 'bass', 'air'] },
      { play: ['guitar', 'bass'], from: 4 },
    ],
  },
  {
    id: 'trail',
    moods: ['berth', 'lane'],
    tempo: 84,
    beats: 4,
    phrase: 8,
    parts: {
      guitar: { voice: 'guitar', gain: 0.8, notes: TRAIL_GUITAR },
      bass: { voice: 'bass', gain: 0.7, notes: TRAIL_BASS },
      reed: { voice: 'harp', gain: 0.5, notes: TRAIL_AIR, shift: -12 },
      air: { voice: 'whistle', gain: 0.55, notes: TRAIL_AIR },
    },
    form: [
      { play: ['guitar'], from: 4 },
      { play: ['guitar', 'bass', 'reed'] },
      { play: ['guitar', 'bass'] },
      { play: ['guitar', 'bass', 'air'] },
      { play: ['guitar', 'bass', 'reed', 'air'] },
      { play: ['guitar', 'bass'], from: 4 },
    ],
  },
];
