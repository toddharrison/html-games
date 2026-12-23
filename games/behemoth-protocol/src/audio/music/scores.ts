import type { BiomeId } from '../../content/biomes';
import type { PieceId } from '../../content/sound';
import { layer, parse, transpose } from '@html-games/sound/music';
import type { Layer, Piece, Stinger, Theme, VoiceId } from './score';

/**
 * The scores (SPEC §11.4 "Music"). Mars-inspired, not a transcription: an odd or lopsided meter,
 * a hammered ostinato, chords clashing over a pedal, brass in tritones, a relentless build. One
 * piece per biome and one for the Monolith, each in its own key, meter, and tempo, with its own
 * colour:
 *
 * | Where | Piece | Meter, tempo | Key | Its colour |
 * |---|---|---|---|---|
 * | Temperate | *Advance* | 5/4 (3+2), 138 | C | col legno and brass: the baseline |
 * | Arctic | *Whiteout* | 6/4 (3+3), 132 | E Phrygian | bells glinting from the start, a wordless choir, the wind |
 * | Industrial | *Foundry* | 7/4 (2+2+3), 176 | G | an anvil, a grinding machine ostinato, the snare |
 * | Desert | *Mirage* | 9/8 (2+2+2+3), 264 | D Phrygian dominant | a double reed snaking over a frame drum, the wind |
 * | Wasteland | *Ashes* | 4/4 (3+3+2), 88 | B♭ minor | a dirge: a tolling bell, the choir, low brass, the wind |
 * | A Pursuit | *Juggernaut* | 5/4 (3+2), 126 | A | the rhythm never broken, low brass footfalls, a theme of semitones and tritones |
 *
 * Each is 16 bars over its pedal, in two halves.
 * - **The theme** (bars 1–8): the harmony leaves home for the chord a semitone up (the clash Mars
 *   is built on), wanders, reaches the tritone (the darkest), and turns home.
 * - **The climb** (bars 9–16): the bass walks, the theme's opening is taken up step by step to the
 *   piece's highest note, and it breaks on the tritone, where everyone hammers the ostinato's
 *   rhythm (bar 15) before the turn home.
 *
 * Intensity adds layers in four levels, in much the same way in every piece:
 * 0. the ostinato in octaves over a shiver of tremolo strings (plus the piece's bells, and in three
 *    pieces a recording of the wind, which plays at every level);
 * 1. the string chords, the drums, and the bass;
 * 2. the melody, the snare, and an answering voice in the melody's long notes (horn calls, as
 *    Mars's brass answer each other);
 * 3. the melody doubled above and harmonised below (*Advance* and *Whiteout* double the harmony
 *    above too: `harmony high`), the tam-tam, and cymbals: a roll swelling into each half, a crash
 *    on the climb.
 *
 * The siege tank's stingers are the same in every piece, in that piece's key and meter
 * (`siegeTank`); so is the last stand's stinger and its snare (`lastStand`). Their layers are each
 * piece's own since the composer's first revisions (Dec 2026): his march, treads, alarm, gallop,
 * drums, and fanfare where he wrote them, the ones made here where he didn't.
 *
 * His notes on them are rules of the music, said as data on each piece:
 * - the siege tank's own layers (the march, the treads, the alarm) wait for its arrival stinger to
 *   end, and the last stand's stinger silences them while it plays (`siegeTank`, `piece`);
 * - `harmony high` is out wherever `high` is (it is one of the piece's `melodic` layers);
 * - the last stand takes out one level layer of its own in four pieces (its `replaces`);
 * - while the siege tank and the last stand are both present, the siege tank's theme takes out the
 *   last stand's layers he named, and the siege tank's fall keeps them out until its stinger ends
 *   (`stand`).
 */

/** The heat at which each level above the first begins (calibrated on *Advance* with the bot). */
const THRESHOLDS = [0.12, 0.3, 0.55];

/** Bars in a piece. */
const FORM = 16;

/** A piece's parts, all in its meter: `L` from one string, `S` silent but for the bars given (numbered from 1). */
function parts(beatsPerBar: number) {
  const L = (voice: VoiceId, gain: number, src: string | readonly string[]): Layer =>
    layer(voice, gain, typeof src === 'string' ? src : src.join(' | '), beatsPerBar);
  const S = (voice: VoiceId, gain: number, bars: Record<number, string>, length = FORM): Layer =>
    L(
      voice,
      gain,
      Array.from({ length }, (_, i) => bars[i + 1] ?? `.:${beatsPerBar}`),
    );
  return { L, S };
}

/** Bars 1–8 of the string chords: what the siege tank's march was first written against. */
const THEME_BARS = 8;

/**
 * The siege tank's music, for a piece `key` semitones from C (written in C, then transposed).
 * - `groups`: how the piece's bar divides (in beats): the stingers hammer on it, and where a piece
 *   has no march or treads of its own, the march made here stamps a long note and a short one (the
 *   short one as long as the last group) and the treads accent each group.
 * - `pulse`: the piece's beat in quarter notes' worth of its own beats (2 when the beat is an
 *   eighth), so the stingers' hammering keeps the same speed in every piece.
 * - `melodic`: the piece's melody layers, which its stinger and its fall's silence and its theme replaces.
 * - `drum`: the piece's drum layer, which the treads replace.
 * - `ground`: the strings that play while it is present (`siegeTank.ground`), in place of the
 *   piece's own `ground` and `bass`.
 * - `parts`: the piece's own layers for it (the composer's): each takes the place of the one made
 *   here of its name, and any other (the alarm) is added.
 * - `stand`: the last stand's layers that give way to it while both are present, and stay out
 *   through its fall's stinger (the composer's note): they come back on the bar after it.
 *
 * Its own layers (all but the ground: `own`) are silent while its arrival stinger plays, and while
 * the last stand's does (`piece`).
 */
function siegeTank(
  key: number,
  groups: readonly number[],
  o: { melodic: readonly string[]; drum: string; ground: Layer; parts?: Record<string, Layer>; stand: readonly string[]; pulse?: number },
): { layers: Record<string, Layer>; own: string[]; stingers: Record<string, Stinger>; theme: Theme } {
  const { melodic } = o;
  const B = groups.reduce((a, b) => a + b, 0);
  const C = (voice: VoiceId, gain: number, src: string): Layer => ({ voice, gain, bars: transpose(parse(src, B), key) });
  const u = o.pulse ?? 1;
  const short = groups[groups.length - 1]!;
  const long = B - short;
  const half = short / 2;
  // The arrival: a chord hammered (a triplet, a beat, a rest), then held to the bar line.
  const hammer = (x: string) => `${x}:${u}/3! ${x} ${x} ${x}:${u}! .:${u} ${x}:${B - 3 * u}!`;
  // The treads: eighths grinding between the root and the fifth below, an accent on each group.
  const eighth = u / 2;
  const starts = new Set(groups.map((_, i) => groups.slice(0, i).reduce((a, b) => a + b, 0)));
  const treads = Array.from({ length: B / eighth }, (_, i) => {
    const note = i % 2 === 0 ? 'C3' : 'G2';
    const mark = starts.has(i * eighth) ? '!' : i % 2 === 0 ? '' : "'";
    return `${note}:${eighth}${mark}`;
  }).join(' ');
  const own: Record<string, Layer> = {
    // Low brass stamping out tritones in octaves.
    'siegeTank.march': C(
      'lowBrass',
      0.6,
      [
        `C3+C4:${long}! Gb2+Gb3:${short}`,
        `G2+G3:${B}`,
        `Ab2+Ab3:${long}! Db3+Db4:${short}`,
        `C3+C4:${B}`,
        `Bb2+Bb3:${long}! E2+E3:${short}`,
        `F2+F3:${B}`,
        `Gb2+Gb3:${long}! C3+C4:${short}`,
        `Db3+Db4:${long} B2+B3:${half} D3+D4:${half}`,
      ].join(' | '),
    ),
    'siegeTank.treads': C('timpani', 0.38, treads),
    ...o.parts,
  };
  return {
    layers: { ...own, 'siegeTank.ground': o.ground },
    own: Object.keys(own),
    stingers: {
      // The chord a semitone up hammered over the pedal's root and fifth.
      siegeTank: {
        mutes: [...melodic, ...Object.keys(own)],
        parts: [
          C('brass', 0.75, hammer('C3+G3+Db4+F4+Ab4')),
          C('lowBrass', 0.7, hammer('C2+C3')),
          C('timpani', 0.6, `C3:${u}/3! C3 C3 C3:${u}! G2:${u}/6*6 C3:${B - 3 * u}!`),
          C('tamtam', 0.6, `E3:${B}!`),
        ],
      },
      // After the detonation's silence: the clash hammered one last time, landing on a bare open fifth.
      finale: {
        mutes: [],
        parts: [
          C('brass', 0.8, `Db3+Ab3+Db4+F4:${u}/3! Db3+Ab3+Db4+F4 Db3+Ab3+Db4+F4 C3+G3+C4+G4:${B - u}!`),
          C('lowBrass', 0.75, `Db2+Db3:${u}/3! Db2+Db3 Db2+Db3 C2+C3:${B - u}!`),
          C('strings', 0.35, `.:${u} C3+G3+C4+G4+C5:${B - u}`),
          C('timpani', 0.7, `G2:${u}/3! G2 G2 C3:${B - u}!`),
          C('tamtam', 0.7, `.:${u} E3:${B - u}!`),
          C('cymbal', 0.45, `.:${u} E4:${B - u}!`),
        ],
      },
      // The one bright chord in the score: the major chord on the root, when the siege tank goes down.
      siegeTankDown: {
        mutes: ['ground', ...melodic, ...o.stand],
        parts: [
          C('brass', 0.7, `C3+G3+C4+E4+G4:${u}/3! C3+G3+C4+E4+G4' C3+G3+C4+E4+G4' C3+G3+C4+E4+G4:${B - u}!`),
          C('timpani', 0.6, `C3:${u}/3! C3' C3' C3:${B - u}!`),
          C('tamtam', 0.5, `E3:${B}!`),
          C('cymbal', 0.4, `E4:${B}!`),
        ],
      },
    },
    theme: {
      stinger: 'siegeTank',
      resolve: 'siegeTankDown',
      layers: [...Object.keys(own), 'siegeTank.ground'],
      replaces: [...melodic, o.drum, 'ground', 'bass', ...o.stand],
      floor: 2,
    },
  };
}

/** The theme the last stand's music goes by, in every piece: present for as long as the stand lasts (`HeatGauge`). */
export const LAST_STAND = 'lastStand';

/**
 * The last stand's music (the user, Nov 29, 2026: a variation of each piece's theme, blended in,
 * "high energy and exciting"), for a piece `key` semitones from C. The piece goes on from the bar
 * it had reached, as a charge:
 * - its ostinato becomes a gallop, the drums pound every beat and a snare drives between them, each
 *   accenting the piece's own `groups`;
 * - its melody is taken up by the brass as a fanfare, trombones an octave under, over whatever was
 *   carrying it (the choir still sings, the reed still snakes);
 * - a crash marks every other bar.
 *
 * It is blended in over a bar. The stinger (a rolled cymbal and a drum roll swelling under a brass
 * call) takes the melody out while the gallop starts under it, and the fanfare lands on the next
 * downbeat. The tempo climbs with it (`PACE.lastStand`).
 *
 * `pulse`: as for the siege tank. `melodic`: the piece's melody layers, which the stinger silences.
 * `replaces`: the layers it takes out: those the gallop, the drums, and the snare take the place of,
 * and in four pieces a level layer the composer had cut out of the stand. `parts`: the piece's own
 * layers for it (each piece has its own gallop and fanfare since the composer's revisions); the drums
 * and the crash are made here where a piece has none of its own, the snare in every piece.
 */
function lastStand(
  key: number,
  groups: readonly number[],
  o: { melodic: readonly string[]; replaces: readonly string[]; parts: Record<string, Layer>; pulse?: number },
): { layers: Record<string, Layer>; stinger: Stinger; theme: Theme } {
  const B = groups.reduce((a, b) => a + b, 0);
  const C = (voice: VoiceId, gain: number, src: string): Layer => ({ voice, gain, bars: transpose(parse(src, B), key) });
  const u = o.pulse ?? 1;
  // A bar's worth of a figure: `cell(first)` for every beat of every group (`first`: it opens a group), and a single note for what is left of a group.
  const bar = (cell: (first: boolean) => string, rest: (len: number) => string) =>
    groups
      .map((g) => {
        const cells = Math.floor(g / u + 1e-6);
        const left = g - cells * u;
        return [...Array.from({ length: cells }, (_, i) => cell(i === 0)), ...(left > 1e-6 ? [rest(left)] : [])].join(' ');
      })
      .join(' ');
  const crash = `E4:${B}!`;
  const layers: Record<string, Layer> = {
    'lastStand.drums': C(
      'timpani',
      0.4,
      bar(
        (first) => (first ? `C3:${u}!` : `G2:${u}`),
        (len) => `G2:${len}'`,
      ),
    ),
    'lastStand.snare': C(
      'snare',
      0.3,
      bar(
        (first) => `D2:${u}/2${first ? '!' : ''} D2:${u}/2'`,
        (len) => `D2:${len}'`,
      ),
    ),
    'lastStand.crash': layer('cymbal', 0.3, Array.from({ length: FORM }, (_, i) => (i % 2 === 0 && i % 8 !== 0 ? crash : `.:${B}`)).join(' | '), B),
    ...o.parts,
  };
  // The roll: quiet, then full, then three strokes into the downbeat.
  const roll = `C3:${u}/6*${Math.round((6 * (B - 2 * u)) / u)}' C3:${u}/6*6 C3:${u}/3! C3 C3`;
  return {
    layers,
    stinger: {
      mutes: [...o.melodic, 'lastStand.fanfare', 'lastStand.fanfare.low'],
      parts: [
        C('swell', 0.4, `E4:${B}`),
        C('timpani', 0.5, roll),
        C('lowBrass', 0.6, bar((first) => (first ? `C2+C3:${u}!` : `.:${u}`), (len) => `.:${len}`)),
        // The call: up the fifth and the octave, into the fanfare.
        C('brass', 0.6, `.:${B - u} G3:${u}/3! C4! G4!`),
        C('tamtam', 0.5, `E3:${B}!`),
      ],
    },
    theme: { stinger: LAST_STAND, layers: Object.keys(layers), replaces: [...o.replaces], floor: THRESHOLDS.length },
  };
}

/**
 * A piece from its own layers and levels, with the siege tank's theme, the last stand's, and the
 * arrival at the top level added. The last stand's stinger silences the siege tank's own layers while
 * it plays (the composer's note).
 */
function piece(p: Omit<Piece, 'thresholds' | 'stingers' | 'themes' | 'rises'>, tank: ReturnType<typeof siegeTank>, stand: ReturnType<typeof lastStand>): Piece {
  return {
    ...p,
    layers: { ...p.layers, ...tank.layers, ...stand.layers },
    thresholds: THRESHOLDS,
    stingers: {
      ...tank.stingers,
      [LAST_STAND]: { ...stand.stinger, mutes: [...stand.stinger.mutes, ...tank.own] },
      // Reaching full intensity: a crash on that downbeat.
      arrival: { mutes: [], parts: [layer('cymbal', 0.45, `E4:${p.beatsPerBar}!`, p.beatsPerBar)] },
    },
    themes: { siegeTank: tank.theme, [LAST_STAND]: stand.theme },
    rises: { [p.levels.length - 1]: 'arrival' },
  };
}

/** The four levels, from each one's new layers. */
function stack(...added: string[][]): string[][] {
  return added.map((_, i) => added.slice(0, i + 1).flat());
}

/** Bars of a part: `n` of `bar`. */
const times = (n: number, bar: string): string[] => Array.from({ length: n }, () => bar);


/**
 * **Advance** (temperate). The theme: over a C pedal the harmony steps C5 → Db/C → Bb/C → Gb/C and
 * turns home through G/C. The climb: Fm/C → Ab/C, the theme's rising fourth taken up twice to a
 * high Db over Db/C, breaking on Gb/C. The ostinato groups each bar 3 + 2, accents on beats 1 and 4.
 */
export const ADVANCE: Piece = (() => {
  const { L, S } = parts(5);
  // The ostinato's rhythm, hammered on any note.
  const hammer = (x: string) => `${x}:1/3! ${x}' ${x}' ${x}:1 ${x}:1/2 ${x}' ${x}:1! ${x}:1`;
  // The ostinato in octaves: some bars open on four sixteenths (`RUN`), some end in eighths.
  const OSTINATO = hammer('C2+C3');
  const RUN = "C2+C3:0.25! C2+C3' C2+C3' C2+C3' C2+C3:1 C2+C3:0.5 C2+C3' C2+C3:1! C2+C3";
  const EIGHTHS = "C2+C3:1/3! C2+C3' C2+C3' C2+C3:1 C2+C3:0.5 C2+C3' C2+C3:1! C2+C3:0.5 C2+C3'";
  const TURN = "C2+C3:1/3! C2+C3' C2+C3' C2+C3:1 C2+C3:0.5 C2+C3' C2+C3! C2+C3' C2+C3 C2+C3'";
  const PICKUP = "C2+C3:1/3! C2+C3' C2+C3' C2+C3:1 C2+C3:0.5 C2+C3' C2+C3:1/3! C2+C3*5";
  const ground = L('strings', 0.22, [
    'C3+G3+C4:5',
    '-:5',
    'C3+Ab3+Db4+F4:5',
    '-:5',
    'C3+Bb3+D4+F4:5',
    '-:5',
    'C3+Bb3+Db4+Gb4:5',
    '-:3 D3+B3+D4+G4:2',
    'C3+Ab3+C4+F4:5',
    '-:5',
    'C3+Ab3+C4+Eb4:5',
    '-:5',
    'Db3+Ab3+Db4+F4:5',
    'Db3+Bb3+Db4+Gb4:5',
    '-:5',
    'D3+B3+D4+G4:5',
  ]);
  const SNARE = "D2:1/3! D2' D2' .:2 D2:1/2' D2' D2:1!";
  const SNARE_TURN = "D2:1/3! D2' D2' .:1 D2:1/2' D2' D2:1/2' D2' D2:1!";
  const SNARE_ROLL = "D2:1/3! D2' D2' .:1 D2:1/6*18";
  // The siege tank's alarm: the basses blaring the root in octaves, every other bar.
  const ALARM = 'C2+C3+C4:1.25! .:0.25 C1+C2+C3:1.25! .:0.25 C2+C3+C4:1.5! .:0.5';
  const MARCH = [
    'C3+C4:3! Gb2+Gb3:2',
    'G2+G3:5',
    'Ab2+Ab3:3! Db3+Db4:2',
    'C3+C4:5',
    'Bb2+Bb3:3! E2+E3:2',
    'F2+F3:5',
    'Gb2+Gb3:3! C3+C4:2',
  ];
  // The last stand's strings: each chord struck three times, every other bar.
  const strike = (x: string) => `${x}:0.75! . ${x}! . ${x}! .:1.25`;
  // A horn call in thirds: a triplet of staccato strokes on the upbeat, landing on the bar.
  const call = (x: string) => `.:4 ${x}:1/6 . ${x} . ${x} .`;
  const land = (x: string) => `${x}:2! .:3`;
  const GALLOP = "C2+C3:0.5! C2+C3:0.25' C2+C3' C2+C3:0.5 C2+C3:0.25' C2+C3' C2+C3:0.5 C2+C3:0.25' C2+C3' C2+C3:0.5! C2+C3:0.25' C2+C3' C2+C3:0.5 C2+C3:0.25' C2+C3'";
  const GALLOP_TURN = "C2+C3:0.5! C2+C3:0.25' C2+C3' C2+C3:0.5 C2+C3:0.25' C2+C3' C2+C3:0.5 C2+C3:0.25' C2+C3' C2+C3:0.5! C2+C3:0.25' C2+C3' C2+C3 C2+C3 C2+C3' C2+C3'";
  const melodic = ['brass', 'answer', 'high', 'harmony high', 'harmony'];
  return piece(
    {
      id: 'advance',
      tempo: 138,
      beatsPerBar: 5,
      layers: {
        pulse: L('legno', 0.8, [RUN, OSTINATO, EIGHTHS, TURN, OSTINATO, OSTINATO, "C2+C3:0.25! C2+C3' C2+C3' C2+C3' C2+C3:1 C2+C3:0.5 C2+C3' C2+C3:1! C2+C3:0.5 C2+C3'", PICKUP, RUN, EIGHTHS, RUN, OSTINATO, TURN, OSTINATO, "C2+C3:0.25! C2+C3' C2+C3' C2+C3' C2+C3:1 C2+C3 C2+C3! C2+C3:0.5 C2+C3'", PICKUP]),
        drone: S('tremolo', 0.15, { 1: 'C3+G3:5', 2: '-:5', 5: 'C3+Bb3:5', 6: '-:4 .:1', 7: 'C3+Gb3:5', 8: '-:3 .:2', 9: 'C3+Ab3:5', 10: '-:5', 13: 'C3+Ab3:4 .:1', 14: 'C3+Gb3:5', 15: '-:5' }),
        ground,
        timpani: L('timpani', 0.45, [
          'C3:3! G2:2',
          "C3:5'",
          'C3:3! G2:2',
          "C3:5'",
          'C3:3! G2:2',
          "C3:5'",
          'C3:3! G2:2',
          'C3:3 G2:1/3! G2 G2 G2:1!',
          'C3:3! C3:2',
          "C3:5'",
          'C3:3! C3:2',
          "C3:5'",
          'Db3:3! G2:2',
          'Gb2:3! Gb2:2',
          hammer('Gb2'),
          'G2:3! G2:1/3 G2 G2 G2:0.5 G2',
        ]),
        // Cellos and basses: the chord's root, two strokes a bar, in octaves through the climb.
        bass: L('basses', 0.22, [
          'C2:2.75! .:0.25 C2:1.75 .:0.25',
          'C2:3 .:2',
          'Db2:2.75! .:0.25 Db2:1.75 .:0.25',
          'Db2:3 .:2',
          'Bb1:2.75! .:0.25 Bb1:1.75 .:0.25',
          'Bb1:3 .:2',
          'Gb2:2.75! .:0.25 Gb2:1.75 .:0.25',
          'Gb2:3 G1+G2:2',
          'F1+F2:2.75! .:0.25 F1+F2:1.75 .:0.25',
          'F1+F2:3 G1+G2:2',
          'Ab1+Ab2:2.75! .:0.25 Ab1+Ab2:1.75 .:0.25',
          'Ab1+Ab2:4.75 .:0.25',
          'Ab1+Ab2:2.75! .:0.25 Ab1+Ab2:2',
          'Gb1+Gb2:2.75! .:0.25 Gb1+Gb2:1.75 .:0.25',
          'Gb1+Gb2:0.75! .:0.25 Gb1+Gb2:0.75 .:1.25 Gb1+Gb2:0.75! .:0.25 Gb1+Gb2:0.75! .:0.25',
          'G1+G2:2.75! .:0.25 G1+G2:0.75 .:0.25 B2:0.75 .:0.25',
        ]),
        snare: L('snare', 0.35, [
          ...times(3, SNARE),
          SNARE_TURN,
          ...times(3, SNARE),
          SNARE_ROLL,
          ...times(3, SNARE),
          SNARE_TURN,
          ...times(2, SNARE),
          "D2:1/3! D2' D2' D2:1! D2:1/2 D2' D2:1! D2:1!",
          SNARE_ROLL,
        ]),
        // The melody: its long notes accented, the rest a shade under, each phrase breathing before the next.
        brass: L('brass', 0.5, [
          'G3:3! C4:2!',
          '-:1.5 .:0.5 D4:1@116 Eb4:2@116',
          'F4:3! Eb4:1@116 Db4@116',
          'C4:3.5@116 .:0.5 Db4:1@116',
          'D4:3! C4:1@116 Bb3@116',
          'F3:2.5@116 .:0.5 Bb3:1/3@116 C4@116 D4@116 F4:1@116',
          'Gb4:3! F4:1@116 Db4@116',
          'C4:2.5@116 .:0.5 B3@116 . D4@116 .',
          'C4:3! F4:2@116',
          '-:1.5 .:0.5 G4:1@116 Ab4:2@116',
          'Eb4:3! Ab4:2@116',
          '-:1.5 .:0.5 Bb4:1@116 C5:2@116',
          'Db5:3! C5:1@116 Ab4@116',
          'Gb4:2.5@116 .:0.5 Ab4:1@116 Bb4:0.75@116 .:0.25',
          'Gb4:1/6! . Gb4@90 . Gb4@90 . Gb4:0.5 . Gb4 . F4:1! Db4@116',
          'D4:2.5! .:0.5 B3:1@116 G3:0.5@116 .',
        ]),
        // Horn calls in thirds in the melody's long notes: a triplet on the upbeat, landing on the bar.
        answer: S('horn', 0.3, {
          3: '.:4 Db3+F3:1/3 Db3+F3 Db3+F3',
          4: 'F3+Ab3:3! .:2',
          5: '.:4 D3+F3:1/3 D3+F3 D3+F3',
          6: 'F3+Bb3:3! .:2',
          7: '.:4 Gb3+Bb3:1/3 Gb3+Bb3 Gb3+Bb3',
          8: 'Db3+Gb3:3! .:2',
          9: '.:4 F3+Ab3:1/3 F3+Ab3 F3+Ab3',
          10: 'Ab3+C4:3! .:2',
          11: '.:4 Eb3+C4:1/3 Eb3+C4 Eb3+C4',
          12: 'Ab3+Eb4:3! .:2',
          13: '.:4 Db4+F4:1/3 Db4+F4 Db4+F4',
          14: 'Gb3+Db4:3! .:2',
          15: hammer('Gb3'),
          16: 'G3:3! .:2',
        }),
        // The strings an octave over the melody.
        high: L('strings', 0.3, [
          'G4:3! C5:2@115',
          '-:2 D5:1@115 Eb5:2@115',
          'F5:3! Eb5:1@115 Db5@115',
          'C5:4@115 Db5:1@115',
          'D5:3! C5:1@115 Bb4@115',
          'F4:3@115 Bb4:1/3! C5! D5! F5:1!',
          'Gb5:3! F5:1@115 Db5@115',
          'C5:3@115 B4:1@115 D5@115',
          'C5:3! F5:2@115',
          '-:2 G5:1@115 Ab5:2@115',
          'Eb5:3! Ab5:2@115',
          '-:2 Bb5:1@115 C6:2@115',
          'Db6:3! C6:1@115 Ab5@115',
          'Gb5:3@115 Ab5:1@115 Bb5@115',
          'Gb5:5/6! .:1/6 Gb5:5/6! .:1/6 Gb5:1! F5! Db5!',
          'D5:3! B4:1@115 G4@115',
        ]),
        // The strings an octave over the trombones' harmony, softer.
        'harmony high': L('strings', 0.3, [
          'Eb4:3 G4:2@99',
          '-:2 Bb4:1@99 C5:2@99',
          'Db5:3 Ab4:1@99 F4@99',
          'Ab4:5@99',
          'Bb4:3 F4:2@99',
          'Bb3:3@99 F4:1 Bb4',
          'Db5:3 Bb4:1@99 Ab4@99',
          'Bb4:3@99 G4:1@99 B4@99',
          'Ab4:3 C5:2@99',
          '-:2 Eb5:1@99 F5:2@99',
          'C5:3 Eb5:2@99',
          '-:3 Ab5:2@99',
          'Ab5:3 Ab5:1@99 F5@99',
          'Db5:3@99 F5:1@99 Gb5@99',
          'Db5:5/6 .:1/6 Db5:5/6 .:1/6 Db5:1 C5 Bb4',
          'B4:3 G4:1@99 D4@99',
        ]),
        // Trombones under the melody: thirds and fourths, and a tritone where the harmony has one.
        harmony: L('lowBrass', 0.22, [
          'Eb3:3@116 G3:2@116',
          '-:1.5 .:0.5 Bb3:1@116 C4:2@116',
          'Db4:3@116 C4:1@116 Ab3:0.5@116 .',
          'Ab3:4.5@116 .:0.5',
          'Bb3:3@116 A3:1@116 G3@116',
          'D3:2.5@116 .:0.5 G3:1/3@116 A3@116 Bb3@116 D4:1@116',
          'Db4:4@116 Bb3:1@116',
          'Gb3:2.5@116 .:0.5 G3@116 . B3@116 .',
          'Ab3:3@116 C4:2@116',
          '-:1.5 .:0.5 Eb4:1@116 F4:2@116',
          'C4:3@116 Eb4:2@116',
          '-:1.5 .:0.5 G4:1@116 Ab4:1.5@116 .:0.5',
          'Ab4:4@116 F4:1@116',
          'Db4:2.5@116 .:0.5 Eb4:1@116 Gb4:0.75@116 .:0.25',
          'C4:1/6! . C4@90 . C4@90 . C4:0.5@116 . C4@116 . C4:1! Bb3@116',
          'B3:2.5@116 .:0.5 G3:1@116 D3:0.5@116 .',
        ]),
        tamtam: S('tamtam', 0.4, { 1: 'E3:5!' }),
        swell: S('swell', 0.3, { 8: '.:3 E4:2', 16: '.:2 E4:3' }),
        cymbal: S('cymbal', 0.3, { 9: 'E4:5!' }),
      },
      levels: stack(['pulse', 'drone'], ['ground', 'timpani', 'bass'], ['snare', 'brass', 'answer'], ['high', 'harmony high', 'harmony', 'tamtam', 'swell', 'cymbal']),
    },
    siegeTank(0, [3, 2], {
      melodic,
      drum: 'timpani',
      // The strings stay on the theme's chords under the march.
      ground: { ...ground, bars: ground.bars.slice(0, THEME_BARS) },
      parts: {
        'siegeTank.alarm': S('basses', 0.48, { 2: ALARM, 4: ALARM, 6: ALARM, 8: 'Db2+Db3+Db4:1.25! .:0.25 Db1+Db2+Db3:1.25! .:0.25 D2+D3+D4:1.5! .:0.5' }, 8),
        'siegeTank.march': L('lowBrass', 0.6, [...MARCH, 'Db3+Db4:3 B2+B3:1 D3+D4', ...MARCH, 'Db3+Db4:3 D3+D4:1 B2+B3']),
        'siegeTank.treads': L('timpani', 0.38, [
          ...times(2, "C3:0.5! G2' C3 G2' C3 G2' C3! G2' C3 G2'"),
          ...times(2, "C3:0.5! Ab2' C3 Ab2' C3 Ab2' C3! Ab2' C3 Ab2'"),
          ...times(2, "Bb2:0.5! F2' Bb2 F2' Bb2 F2' Bb2! F2' Bb2 F2'"),
          "C3:0.5! Gb2' C3 Gb2' C3 Gb2' C3! Gb2' C3 Gb2'",
          "C3:0.5! Gb2' C3 Gb2' C3 Gb2' D3! G2' D3 G2'",
        ]),
      },
      stand: ['lastStand.drums', 'lastStand.fanfare', 'lastStand.fanfare.low', 'lastStand.strings'],
    }),
    lastStand(0, [3, 2], {
      melodic,
      // The brass gives its melody up to the fanfare (the composer).
      replaces: ['pulse', 'timpani', 'snare', 'answer', 'brass'],
      parts: {
        'lastStand.strings': S('strings', 0.4, {
          1: strike('C2+G2+C4+G4+C5'),
          3: strike('C2+Ab2+C4+Ab4+Db5+F5'),
          5: strike('C2+Bb2+C4+Bb4+D5+F5'),
          7: strike('C2+Bb2+C4+Bb4+Db5+Gb5'),
          9: strike('C2+Ab2+C4+Ab4+C5+F5'),
          11: strike('C2+Ab2+C4+Ab4+C5+Eb5'),
          13: strike('C2+Ab2+C4+Ab4+Db5+F5'),
          14: strike('C2+Bb2+C4+Bb4+Db5+Gb5'),
          16: strike('C2+B2+C4+B4+D5+G5'),
        }),
        'lastStand.answer': S('horn', 0.3, {
          1: call('Eb3+G3'),
          2: land('G3+C4'),
          3: call('Db3+F3'),
          4: land('F3+Ab3'),
          5: call('D3+F3'),
          6: land('F3+Bb3'),
          7: call('Db3+Gb3'),
          8: land('Gb3+Bb3'),
          9: call('F3+Ab3'),
          10: land('Ab3+C4'),
          11: call('Eb3+Ab3'),
          12: land('Ab3+C4'),
          14: call('Bb3+Db4'),
          15: land('Db4+Gb4'),
        }),
        'lastStand.gallop': L('legno', 0.8, [GALLOP, GALLOP_TURN, GALLOP, GALLOP_TURN, ...times(3, GALLOP), GALLOP_TURN]),
        'lastStand.fanfare': L('brass', 0.5, [
          'G3:1/6! . G3 . G3 . G3:0.5 . G3:1/6 . G3 . G3 . C4:1 D4',
          'Eb4:5/6 .:1/6 Eb4 . Eb4 . Eb4 . D4:1 Eb4:5/6 .:1/6 Eb4 . Eb4 . Eb4 .',
          'F4:1/6! . F4 . F4 . F4:0.5 . F4:1/6 . F4 . F4 . Eb4:1 Db4',
          'C4:1 C4:5/6 .:1/6 C4 . C4 . C4 . C4:1 Db4',
          'D4:1/6! . D4 . D4 . D4:0.5 . D4:1/6 . D4 . D4 . C4:1 Bb3',
          'F3:1/6! . F3! . F3! . F3:0.5! . F3:1/6! . F3! . F3! . Bb3:1/3 C4 D4 F4 Gb4 Ab4',
          'Gb4:1/6! . Gb4 . Gb4 . Gb4:0.5 . Gb4:1/6 . Gb4 . Gb4 . F4:1 Db4',
          'C4:1/6! . C4 . C4 . C4:0.5 . C4:1/6 . C4 . C4 . B3:1 D4',
          'C4:1/6! . C4 . C4 . C4:0.5 . C4:1/6 . C4 . C4 . F4:1 G4',
          'Ab4:5/6 .:1/6 Ab4 . Ab4 . Ab4 . G4:1 F4:5/6 .:1/6 F4 . F4 . F4 .',
          'Eb4:1/6! . Eb4 . Eb4 . Eb4:0.5 . Eb4:1/6 . Eb4 . Eb4 . Ab4:1 Bb4',
          'Ab4:5/6 .:1/6 Ab4 . Ab4 . Ab4 . Bb4:1 C5:5/6 .:1/6 C5 . C5 . C5 .',
          'Db5:1/6! . Db5 . Db5 . Db5:0.5 . Db5:1/6 . Db5 . Db5 . C5:1 Ab4',
          'Gb4:1/6! . Gb4 . Gb4 . Gb4:0.5 . Gb4:1/6 . Gb4 . Gb4 . Ab4:1 Bb4',
          'Gb4:1/6! . Gb4 . Gb4 . Gb4:0.5 . Gb4:1/6 . Gb4 . Gb4 . F4:1! Db4',
          'D4:1! D4:5/6 .:1/6 D4 . D4 . D4 . B3:1 G3',
        ]),
        // Trombones under the fanfare: its line an octave down, with a counterline of their own in places.
        'lastStand.fanfare.low': L('lowBrass', 0.3, [
          'G2:1! G2:5/6 .:1/6 G2 . G2 . G2 . Eb3:1 D3',
          'C3:5/6 .:1/6 C3 . C3 . C3 . D3:1 Eb3:5/6 .:1/6 Eb3 . Eb3 . Eb3 .',
          'F3:1! F3:5/6 .:1/6 F3 . F3 . F3 . Eb3:1 Db3',
          'C3:1 F3 C3:5/6 .:1/6 C3 . C3 . C3 . Db3:1',
          'D3:1! D3:5/6 .:1/6 D3 . D3 . D3 . C3:1 Bb2',
          'F2:1/6! . F2! . F2! . F2:5/6! .:1/6 F2! . F2! . F2! . Bb2:1/3 C3 D3 Ab3 Gb3 F3',
          'Gb3:1! Gb3:5/6 .:1/6 Gb3 . Gb3 . Gb3 . F3:1 Db3',
          'C3:1 C3:5/6 .:1/6 C3 . C3 . C3 . G2:1 B2',
          'C3:1! C3:5/6 .:1/6 C3 . C3 . C3 . Ab2:1 C3',
          'F3:5/6 .:1/6 F3 . F3 . F3 . G3:1 Ab3:5/6 .:1/6 Ab3 . Ab3 . Ab3 .',
          'Ab3:1! Ab3:5/6 .:1/6 Ab3 . Ab3 . Ab3 . Ab3:1 Eb3',
          'C4:5/6 .:1/6 C4 . C4 . C4 . Bb3:1 C4:5/6 .:1/6 C4 . C4 . C4 .',
          'Db4:1! Db4:5/6 .:1/6 Db4 . Db4 . Db4 . C4:1 Ab3',
          'Gb3:1 Gb3:5/6 .:1/6 Gb3 . Gb3 . Gb3 . Ab3:1 Bb3',
          'Gb3:1/6! . Gb3 . Gb3 . Gb3:0.5 . Gb3:1/6 . Gb3 . Gb3 . F3:1! Db3',
          'D3:1! G3:5/6 .:1/6 G3 . G3 . G3 . D3:1 G2',
        ]),
      },
    }),
  );
})();

/**
 * **Whiteout** (arctic): slower and heavier, a 6/4 tread of 3 + 3 over an E pedal, with the wind
 * blowing under it all (a recording). Glass bells glint over the ostinato even when it's calm, in
 * arpeggios; a wordless choir carries the melody, horns an octave under it and rising through the
 * chords beneath. The theme: E minor → F/E (the Phrygian semitone) → D/E (cold, bright) → Bb/E (the
 * tritone) → B/E. The climb: C/E (sun on the ice) → Am/E → F/E, breaking on Bb/E. No snare: the
 * cold is quiet.
 */
export const WHITEOUT: Piece = (() => {
  const { L, S } = parts(6);
  const OSTINATO = "E2+E3:1! E2+E3:0.5' E2+E3' E2+E3:1 E2+E3! E2+E3:0.5' E2+E3' E2+E3:1";
  const TURN = "E2+E3:1! E2+E3:0.5' E2+E3' E2+E3:1 E2+E3! E2+E3' E2+E3";
  const PICKUP = "E2+E3:1! E2+E3:0.5' E2+E3' E2+E3:1 E2+E3:1/3! E2+E3*5 E2+E3! E2+E3 E2+E3";
  const melody = L('choir', 0.5, [
    'B4:3! G4',
    '-:2 A4 B4',
    'C5:4! B4:1 A4',
    'F4:4 E4:1 F4',
    'F#4:3! A4',
    'D5:4 C#5:1 A4',
    'Bb4:4! A4:1 G4',
    'F4:3 E4:1 D#4 F#4',
    'G4:3! C5',
    '-:2 D5 E5:1 F#5',
    'E5:4! D5:1 C5',
    'A4:4 B4:1 C5',
    'C5:3! A4',
    'D5:4! Bb4:1 F4',
    'E4:3! Bb4',
    'B4:3! F#4:1 D#4 F#4',
  ]);
  // The siege tank's alarm: the basses blaring the root in octaves, every other bar.
  const ALARM = 'E2+E3+E4:2.5! .:0.5 E1+E2+E3:2.5! .:0.5';
  const fanfare = L('brass', 0.5, [
    'B4:1! B4 B4:1/6 . B4 . B4 . G4:1 G4 G4:1/6 . G4 . G4 .',
    'G4:1 G4:1/6 . G4 . G4 . A4:1 A4:1/6 . A4 . A4 . B4:1 B4:1/6 . B4 . B4 .',
    'C5:1! C5 C5 C5:1/6 . C5 . C5 . B4:1 A4',
    'F4:1 F4 F4 F4:1/6 . F4 . F4 . E4:1 F4',
    'F#4:1! F#4 F#4:1/6 . F#4 . F#4 . A4:1 A4 A4:1/6 . A4 . A4 .',
    'D5:1 D5 D5 D5:1/6 . D5 . D5 . C#5:1 A4',
    'Bb4:1! Bb4 Bb4 Bb4:1/6 . Bb4 . Bb4 . A4:1 G4',
    'F4:1 F4 F4:1/6 . F4 . F4 . E4:1 D#4 F#4',
    'G4:1! G4 G4:1/6 . G4 . G4 . C5:1 C5 C5:1/6 . C5 . C5 .',
    'C5:1 C5:1/6 . C5 . C5 . D5:1 D5:1/6 . D5 . D5 . E5:1 F#5',
    'E5:1! E5 E5 E5:1/6 . E5 . E5 . D5:1 C5',
    'A4:1 A4 A4 A4:1/6 . A4 . A4 . B4:1 C5',
    'C5:1! C5 C5:1/6 . C5 . C5 . A4:1 A4 A4:1/6 . A4 . A4 .',
    'D5:1! D5 D5 D5:1/6 . D5 . D5 . Bb4:1 F4',
    'E4:1! E4 E4:1/6 . E4 . E4 . Bb4:1 Bb4 Bb4:1/6 . Bb4 . Bb4 .',
    'B4:1! B4 B4:1/6 . B4 . B4 . F#4:1 D#4 F#4:1/6 . F#4 . F#4 .',
  ]);
  const melodic = ['choir', 'horns', 'answer', 'high', 'harmony high', 'harmony'];
  return piece(
    {
      id: 'whiteout',
      tempo: 132,
      beatsPerBar: 6,
      layers: {
        pulse: L('legno', 0.8, [...times(3, OSTINATO), TURN, ...times(3, OSTINATO), PICKUP, OSTINATO, TURN, OSTINATO, TURN, ...times(3, OSTINATO), PICKUP]),
        glint: L('bells', 0.35, [
          'B5:0.5! E5 G5 B4 .:4',
          '.:6',
          'C6:0.5! F5 A5 C5 .:4',
          '.:6',
          'D6:0.5! F#5 A5 D5 .:4',
          '.:6',
          'Bb5:0.5! E5 F5 Bb4 .:4',
          '.:3 B5:0.5 E5 F#5 B4 .:1',
          'E6:0.5! C6 G5 C6 G5 E5 .:3',
          '.:6',
          'E6:0.5! C6 A5 C6 A5 E5 .:3',
          '.:6',
          'C6:0.5! A5 F5 A5 F5 C5 .:3',
          'Bb5:0.5! F5 D5 F5 D5 Bb4 .:3',
          '.:3 Bb5:0.5 E5 F5 D5 .:1',
          'B5:0.5 D#5 F#5 B4 .:1 D#6:0.5 F#5 B5 D#5 F#5 B4',
        ]),
        drone: S('tremolo', 0.15, { 1: 'E4+B4:6', 2: '-:6', 5: 'E4+A4:6', 6: '-:6', 9: 'E4+G4:6', 10: '-:6', 14: 'E4+Bb4:6', 15: '-:6' }),
        ground: L('strings', 0.22, [
          'E3+B3+E4+G4:6',
          '-:6',
          'E3+A3+C4+F4:6',
          '-:6',
          'E3+A3+D4+F#4:6',
          '-:6',
          'F3+Bb3+D4+F4:6',
          '-:3 D#3+B3+D#4+F#4',
          'E3+G3+C4+E4:6',
          '-:6',
          'E3+A3+C4+E4:6',
          '-:6',
          'F3+A3+C4+F4:6',
          'F3+Bb3+D4+F4:6',
          '-:6',
          'F#3+B3+D#4+F#4:6',
        ]),
        timpani: L('timpani', 0.45, [
          'E3:3! B2',
          "E3:6'",
          'E3:3! C3',
          "E3:4' E3:1' E3@96",
          'E3:3! A2',
          "E3:6'",
          'F3:3! Bb2',
          'F3:3 B2:1/3! B2 B2 B2:1! B2!',
          'E3:3! E3',
          "E3:6'",
          'E3:3! E3',
          "E3:6'",
          'F3:3! F3',
          ...times(2, 'F3:3! Bb2'),
          'B2:3! B2:1/3! B2 B2 B2:1! B2!',
        ]),
        // Cellos and basses walking under the chords from the first bar.
        bass: L('basses', 0.22, [
          'E3:3! E3:2.5@105 .:0.5',
          'F#3:3@105 G3@105',
          'C3:3! C3:2.5@105 .:0.5',
          'B2:3@105 A2@105',
          'D3:3! D3:2.5@105 .:0.5',
          'C3:3@105 B2@105',
          'Bb2:3! Bb2:2.5 .:0.5',
          'Bb2:3 B2',
          'C3:3! C3:2.5 .:0.5',
          'C3:6',
          'A2:3! A2:2.5 .:0.5',
          'A2:3 G2',
          'F2:3! F2',
          ...times(2, 'Bb2:3! Bb2:2.5 .:0.5'),
          'B2:3! B2:2.5 .:0.5',
        ]),
        choir: melody,
        horns: { voice: 'horn', gain: 0.35, bars: transpose(melody.bars, -12) },
        // A horn climbing through each chord under the choir's long note, every note accented.
        answer: L('horn', 0.28, [
          '.:1 E3! G3! B3:3!',
          '.:6',
          '.:1 F3! A3! C4:3!',
          '.:1 C4! A3! F3:3!',
          '.:1 D3! F#3! A3:3!',
          '.:6',
          '.:1 D3! F3! Bb3:3!',
          '.:1 F3! D3! B2! D#3! F#3!',
          '.:1 E3! G3! C4:3!',
          '.:6',
          '.:1 E3! A3! C4:3!',
          '.:1 C4! A3! E3:3!',
          '.:1 F3! A3! C4:3!',
          '.:1 F3! Bb3! D4:3!',
          '.:1 D4! Bb3! F3:3!',
          '.:1 B2! D#3! F#3! B3:2!',
        ]),
        // The strings two octaves over the choir's melody.
        high: L('strings', 0.3, [
          'B5:3! G5',
          '-:2 A5 B5',
          'C6:4! B5:1 A5',
          'F5:4 E5:1 F5',
          'F#5:3! A5',
          'D6:4 C#6:1 A5',
          'Bb5:4! A5:1 F5',
          'F5:3 E5:1 D#5:2',
          'G5:3! C6',
          '-:2 D6 E6:1 F#6',
          'E6:4! D6:1 C6',
          'A5:4 B5:1 C6',
          'C6:4! A5:2',
          'D6:4! Bb5:1 F5',
          'E5:3! Bb5',
          'B5:3! F#5:1 D#5 F#5',
        ]),
        // The choir's second voice an octave up, barely there.
        'harmony high': L('choir', 0.3, [
          'G5:3@50 .:1 E5:2@50',
          '-:4 G5:2@50',
          'A5:4@50 G5:1@50 F5@50',
          'C5:6@50',
          'D5:4@50 F#5:2@50',
          'A5:5@50 F#5:1@50',
          'F5:5@50 D5:1@50',
          '-:3 B4@50',
          'E5:4@50 G5:2@50',
          '-:4 C6:2@50',
          '-:4 B5:1@50 A5@50',
          'E5:3@50 G5@50',
          'A5:3@50 .:1 F5:2@50',
          'Bb5:3@50 F5:2@50 D5:1@50',
          'Bb4:3@50 E5@50',
          'F#5:3@50 D#5:1@50 B4:2@50',
        ]),
        // The choir's second voice.
        harmony: L('choir', 0.28, [
          'G4:3@110 .:1 E4:2@110',
          '-:4 G4:2@110',
          'A4:4@110 G4:1@110 F4@110',
          'C4:6@110',
          'D4:4@110 F#4:2@110',
          'A4:5@110 F#4:1@110',
          'F4:5@110 D4:1@110',
          '-:3 B3@110',
          'E4:4@110 G4:2@110',
          '-:4 C5:2@110',
          '-:4 B4:1@110 A4@110',
          'E4:3@110 G4@110',
          'A4:3@110 .:1 F4:2@110',
          'Bb4:3@110 F4:2@110 D4:1@110',
          'Bb3:3@110 E4@110',
          'F#4:3@110 D#4:1@110 B3:2@110',
        ]),
        tamtam: S('tamtam', 0.4, { 1: 'E3:6!' }),
        swell: S('swell', 0.3, { 8: '.:3 E4:3', 16: '.:3 E4:3' }),
        cymbal: S('cymbal', 0.3, { 9: 'E4:6!' }),
      },
      // The wind (the composer's recording), in step with the bars at every level.
      recordings: { behemothWhiteoutWINDLOOP: { file: 'Behemoth Whiteout WIND LOOP.mp3', gain: 1.25, bars: 16, tempo: 132 } },
      levels: stack(['pulse', 'glint', 'drone', 'behemothWhiteoutWINDLOOP'], ['ground', 'timpani', 'bass'], ['choir', 'horns', 'answer'], ['high', 'harmony high', 'harmony', 'tamtam', 'swell', 'cymbal']),
    },
    siegeTank(4, [3, 3], {
      melodic,
      drum: 'timpani',
      // The strings under the march: the piece's chords, voiced over the pedal.
      ground: L('strings', 0.22, [
        'E3+B3+E4+G4:6',
        '-:6',
        'E3+A3+C4+F4:6',
        '-:6',
        'E3+A3+D4+F#4:6',
        '-:6',
        'E3+Bb3+D4+F4:6',
        '-:3 B3+D#4+F#4',
        'E3+C4+E4+G4:6',
        '-:6',
        'E3+A3+C4+E4:6',
        '-:6',
        'F3+A3+C4+F4:6',
        'F3+Bb3+D4+F4:6',
        '-:6',
        'F#3+B3+D#4+F#4:6',
      ]),
      parts: {
        'siegeTank.alarm': S('basses', 0.4, {
          2: ALARM,
          4: ALARM,
          6: ALARM,
          8: 'F2+F3+F4:2.5! .:0.5 F#1+F#2+F#3:2.5! .:0.5',
          10: ALARM,
          12: ALARM,
          14: 'F2+F3+F4:2.5! .:0.5 F1+F2+F3:2.5! .:0.5',
          16: 'F#2+F#3+F#4:2.5! .:0.5 F#1+F#2+F#3:2.5! .:0.5',
        }),
        'siegeTank.march': L('lowBrass', 0.6, [
          'E3+E4:3! Bb2+Bb3',
          'B2+B3:6',
          'C3+C4:3! F3+F4',
          'E3+E4:6',
          'D3+D4:3! Ab2+Ab3',
          'A2+A3:6',
          'Bb2+Bb3:3! E3+E4',
          'F3+F4:3 D#3+D#4:1.5 F#3+F#4',
          'E3+E4:3! B2+B3',
          'C3+C4:6',
          'C3+C4:3! F3+F4',
          'E3+E4:6',
          'C3+C4:3! A2+A3',
          'Bb2+Bb3:6',
          'Bb2+Bb3:3! E3+E4',
          'F#3+F#4:3 D#3+D#4:1.5 F#3+F#4',
        ]),
      },
      stand: ['lastStand.drums', 'lastStand.fanfare', 'lastStand.fanfare.low'],
    }),
    lastStand(4, [3, 3], {
      melodic,
      replaces: ['pulse', 'timpani', 'answer'],
      parts: {
        'lastStand.gallop': L('legno', 0.8, "E2+E3:0.5! E2+E3:0.25' E2+E3' E2+E3:0.5 E2+E3:0.25' E2+E3' E2+E3:0.5 E2+E3:0.25' E2+E3' E2+E3:0.5! E2+E3:0.25' E2+E3' E2+E3:0.5 E2+E3:0.25' E2+E3' E2+E3:0.5 E2+E3:0.25' E2+E3'"),
        // The root on each group, the chord's fifth between.
        'lastStand.drums': L('timpani', 0.4, [
          ...times(2, 'E3:1! B2 B2 E3! B2 B2'),
          ...times(2, 'F3:1! C3 C3 F3! C3 C3'),
          ...times(2, 'E3:1! A2 A2 E3! A2 A2'),
          'F3:1! Bb2 Bb2 F3! Bb2 Bb2',
          'F3:1! Bb2 Bb2 F#3! B2 B2',
          ...times(2, 'E3:1! C3 C3 E3! C3 C3'),
          ...times(2, 'E3:1! A2 A2 E3! A2 A2'),
          'F3:1! C3 C3 F3! C3 C3',
          ...times(2, 'F3:1! Bb2 Bb2 F3! Bb2 Bb2'),
          'D#3:1! B2 B2 D#3! B2 B2',
        ]),
        'lastStand.fanfare': fanfare,
        'lastStand.fanfare.low': { voice: 'lowBrass', gain: 0.3, bars: transpose(fanfare.bars, -12) },
      },
    }),
  );
})();

/**
 * **Foundry** (industrial): fast and mechanical, 7/4 in 2 + 2 + 3. The ostinato is a machine,
 * eighths in octaves jumping up the octave with a grinding Ab at the end of each bar; an anvil
 * strikes the groups from the second level, and trombones stamp in the melody's long notes. The
 * theme: open fifths on G → Ab/G → F/G → Db/G (the tritone) → D/G. The climb: Gm7 → C/G (the furnace
 * door opens) → Eb/G, breaking on Db/G in stabs with silence between. The brass melody is angular,
 * the snare drives.
 */
export const FOUNDRY: Piece = (() => {
  const { L, S } = parts(7);
  const OSTINATO = "G1+G2:0.5! G1+G2' G2+G3 G1+G2' G1+G2! G1+G2' G2+G3 G1+G2' G1+G2! G1+G2' G2+G3 G1+G2' Ab1+Ab2 G1+G2'";
  // The break: stabs on the groups, silence between.
  const stabs = (x: string) => `${x}:1! .:1 ${x}:1! .:1 ${x}:1/2! ${x}' ${x}:1! .:1`;
  // Trombones stamping in the melody's long notes: two quick strokes and a held chord.
  const stamp = (x: string) => `.:4 ${x}:0.25! . ${x}@100 . ${x}:2!`;
  const ground = L('strings', 0.22, [
    'G2+D3+G3:7',
    '-:7',
    'G2+Ab3+C4+Eb4:7',
    '-:7',
    'G2+A3+C4+F4:7',
    '-:7',
    'G2+Ab3+Db4+F4:7',
    '-:4 G2+A3+D4+F#4:3',
    'G2+Bb3+D4+F4:7',
    '-:7',
    'G2+G3+C4+E4:7',
    '-:7',
    'G2+Bb3+Eb4+G4:7',
    'G2+Ab3+Db4+F4:7',
    '-:7',
    'G2+A3+D4+F#4:7',
  ]);
  const SNARE = "D2:1/2! D2' .:1 D2:1/2! D2' .:1 D2:1/2! D2' D2' D2' .:1";
  const SNARE_TURN = "D2:1/2! D2' .:1 D2:1/2! D2' .:1 D2:1/2! D2' D2' D2' D2! D2'";
  const SNARE_ROLL = "D2:1/2! D2' .:1 D2:1/2! D2' .:1 D2:1/6*18";
  // The siege tank's alarm: a low blast, then the basses stuttering in octaves.
  const BLAST = 'G0+G1+G2:4! .:3';
  const STUTTER = 'G1+G2+G3:0.5! .:1 G0+G1+G2:0.5! .:1 G1+G2+G3:0.5! .:1 G0+G1+G2:0.5! .:1 G1+G2+G3:0.5! .';
  // The same, its chord cut short.
  const clipped = (x: string) => `.:4 ${x}:0.25! . ${x}@100 . ${x}:1! .`;
  const fanfare = L('brass', 0.5, [
    'D3:0.5! . D3:1/3 D3 D3 G3:0.5 . G3:1/3 G3 G3 Bb3:1.5 .:0.5 Bb3:1/3 Bb3 Bb3',
    'A3:0.5 . A3:1/3 A3 A3 G3:1 F3 G3:1.5 .:0.5 D3:1/3 D3 D3',
    'Eb3:0.5! . Eb3:1/3 Eb3 Eb3 Ab3:0.5 . Ab3:1/3 Ab3 Ab3 C4:1.5 .:0.5 C4:1/3 C4 C4',
    'Ab3:0.5 . Ab3:1/3 Ab3 Ab3 G3:1 F3 G3:1.5 .:0.5 Ab3:1/3 Ab3 Ab3',
    'A3:0.5! . A3:1/3 A3 A3 C4:0.5 . C4:1/3 C4 C4 F4:1.5 .:0.5 F4:1/3 F4 F4',
    'G4:0.5 . G4:1/3 G4 G4 F4:1 Eb4 C4:1.5 .:0.5 A3:1/3 A3 A3',
    'Ab3:0.5! . Ab3:1/3 Ab3 Ab3 Db4:0.5 . Eb4:1/3 Eb4 Eb4 F4:1.5 .:0.5 F4:1/3 F4 F4',
    'Db4:0.5 . Db4:1/3 Db4 Db4 Ab3:1 Eb4 D4:1.5 .:0.5 A3:1/3 A3 A3',
    'D3:0.5! . D3:1/3 D3 D3 G3:0.5 . G3:1/3 G3 G3 Bb3:1.5 .:0.5 Bb3:1/3 Bb3 Bb3',
    'A3:0.5 . A3:1/3 A3 A3 G3:1 F3 G3:1.5 .:0.5 D4:1/3 D4 D4',
    'C4:0.5! . C4:1/3 C4 C4 G3:0.5 . G3:1/3 G3 G3 C4:1.5 .:0.5 C4:1/3 C4 C4',
    'D4:0.5 . D4:1/3 D4 D4 C4:1 Bb3 G3:1.5 .:0.5 A3:1/3 A3 A3',
    'Bb3:0.5! . Bb3:1/3 Bb3 Bb3 C4:0.5 . C4:1/3 C4 C4 Bb3:1.5 .:0.5 Eb4:1/3 Eb4 Eb4',
    'F4:0.5 . F4:1/3 F4 F4 Eb4:0.5 . Db4:1/3 Db4 Db4 Ab3:1.5 .:0.5 Eb4:1/3 Eb4 Eb4',
    "Db4:0.5! . Db4:1/3! Db4! Db4! Db4:1! . Db4:0.5! Db4' Db4:1! Db4:1/3! Db4! Db4!",
    'D4:1.5! .:0.5 D4:1/3 D4 D4 Bb3:0.5 . A3:1/3 A3 A3 F#3:0.5 . Eb3:1/3 Eb3 Eb3',
  ]);
  const DRUMS = (x: string) => `G2:1! ${x} G2! ${x} G2! ${x} ${x}`;
  const melodic = ['brass', 'answer', 'high', 'harmony'];
  return piece(
    {
      id: 'foundry',
      tempo: 176,
      beatsPerBar: 7,
      layers: {
        pulse: L('legno', 0.75, [
          ...times(7, OSTINATO),
          "G1+G2:0.5! G1+G2' G2+G3 G1+G2' G1+G2! G1+G2' G2+G3 G1+G2' G1+G2:1/3! G1+G2*5 G1+G2:0.5! Ab1+Ab2!",
          ...times(7, OSTINATO),
          "G1+G2:0.5! G1+G2' G2+G3 G1+G2' G1+G2! G1+G2' G2+D3 G1+G2' G1+G2:1/3! G1+G2*5 G1+G2:0.5! Ab1+Ab2!",
        ]),
        // The machine's whine: the grinding semitone, then the tritone.
        drone: S('tremolo', 0.15, { 3: 'G3+Ab3:7', 4: '-:7', 9: 'G3+D4:7', 10: '-:7', 14: 'G3+Db4:7', 15: '-:7' }),
        hammer: L('anvil', 0.5, [...times(14, "D5:2! D5 D5:1! . D5:0.5' D5'"), "D5:2! D5 D5:1! D5! D5:0.5' D5'", "D5:2! .:1 D5:2 D5:1! D5:0.5' D5'"]),
        ground,
        timpani: L('timpani', 0.45, [
          'G2:2! G2:2 D3:3',
          "G2:7'",
          'G2:2! G2:2 G2:3',
          "G2:7'",
          'G2:2! G2:2 D3:3',
          "G2:7'",
          'G2:2! G2:2 G2:3',
          'G2:4 D3:1/3! D3 D3 D3:1! D3:1!',
          'G2:2! G2:2 D3:3',
          "G2:7'",
          'G2:2! G2:2 G2:3',
          "G2:7'",
          'G2:2! G2:2 G2:3',
          'G2:2! G2:2 G2:3',
          stabs('G2'),
          'D3:4! D3:1/3! D3 D3 D3:1! D3:1!',
        ]),
        // Cellos and basses: the chord's root, from the first bar, in octaves through the climb.
        bass: L('basses', 0.22, [
          'G2:7!',
          '.:4 G2:3',
          'Ab2:7!',
          '.:4 Ab2:3',
          'A2:7!',
          '.:4 A2:3',
          'Db3:1.5! .:0.5 Db3:1.5 .:0.5 Db3:2.5 .:0.5',
          'Db3:4 D2+D3:3',
          'Bb1+Bb2:3.5! .:0.5 Bb1+Bb2:2.5 .:0.5',
          'Bb1+Bb2:4 D2+D3:3',
          'C2+C3:3.5! .:0.5 C2+C3:2.5 .:0.5',
          'C2+C3:4 D2+D3:3',
          'Eb2+Eb3:3.5! .:0.5 Eb2+Eb3:2.5 .:0.5',
          'Db2+Db3:3.5! .:0.5 Db2+Db3:2.5 .:0.5',
          "Db2+Db3:1.5! .:0.5 Db2+Db3:1.5! .:0.5 Db2+Db3! Db2+Db3' Db2+Db3:1! .",
          'D2+D3:2.5! .:0.5 D2+D3:3 .:1',
        ]),
        snare: L('snare', 0.4, [
          ...times(3, SNARE),
          SNARE_TURN,
          ...times(3, SNARE),
          SNARE_ROLL,
          ...times(3, SNARE),
          SNARE_TURN,
          ...times(2, SNARE),
          stabs('D2'),
          SNARE_ROLL,
        ]),
        brass: L('brass', 0.5, [
          'D3:2! G3 Bb3:3',
          'A3:2 G3:1 F3 G3:2 D3:1',
          'Eb3:2! Ab3 C4:3',
          'Ab3:2 G3:1 F3 G3:2 Ab3:1',
          'A3:2! C4 F4:3',
          'G4:2 F4:1 Eb4 C4:2 A3:1',
          'Ab3:2! Db4:1 Eb4 F4:2.5 .:0.5',
          'Db4:2! Ab3:1 Eb4 D4:2.5 .:0.5',
          'D3:2! G3 Bb3:3',
          'A3:2 G3:1 F3 G3:2 D4:1',
          'C4:2! G3 C4:3',
          'D4:2 C4:1 Bb3 G3:3',
          'Bb3:2! C4 Bb3 Eb4:1',
          'F4:2 Eb4:1 Db4 Ab3:2 Eb4:1',
          "Db4:1! . Db4! . Db4:0.25! . Db4' . Db4:1! .",
          'D4:3! Bb3:1 A3 F#3 Eb3',
        ]),
        answer: S('lowBrass', 0.3, {
          2: stamp('G2+D3'),
          4: stamp('Ab2+Eb3'),
          6: stamp('C3+F3'),
          8: stamp('D3+A3'),
          10: stamp('G2+D3'),
          12: stamp('G2+C3'),
          14: stamp('Ab2+Db3'),
        }),
        // The strings an octave over the melody.
        high: L('strings', 0.3, [
          'D4:2! G4 Bb4:3',
          'A4:2 G4:1 F4 G4:2 D4:1',
          'Eb4:2! Ab4 C5:3',
          'Ab4:2 G4:1 F4 G4:2 Ab4:1',
          'A4:2! C5 F5:3',
          'G5:2 F5:1 Eb5 C5:2 A4:1',
          'Ab4:2! Db5:1 Eb5 F5:2.5 .:0.5',
          'Db5:2! Ab4:1 Eb5 D5:2.5 .:0.5',
          'D4:2! G4 Bb4:3',
          'A4:2 G4:1 F4 G4:2 .:1',
          'C5:2! G4 C5:3',
          'D5:2 C5:1 Bb4 G4:3',
          'Bb4:2! C5 Bb4 Eb5:1',
          'F5:2 Eb5:1 Db5 Ab4:2 Eb5:1',
          'Db5:1! . Db5! . Db5:0.5! . Db5:1! .',
          'D5:3! Bb4:1 A4 F#4 Eb4',
        ]),
        harmony: L('lowBrass', 0.22, [
          'Bb2:2 D3 G3:3',
          'F3:2 D3:4 .:1',
          'C3:2 Eb3 Ab3:3',
          'Eb3:3 C3:1 Eb3:3',
          'F3:2 A3 C4:3',
          'C4:4 A3:2 .:1',
          'F3:2 Ab3 Db4:2.5 .:0.5',
          'Ab3:2 Db3 F#3 A2:1',
          'Bb2:2 D3 G3:3',
          'D3:2 Bb2:1 A2 Bb2:2 D3:1',
          'G3:2 E3 G3:3',
          'E3:3 D3:1 E3:3',
          'Eb3:2 Bb3 G3:3',
          'Db4:2 Ab3 F3:3',
          "G3:1! . G3! . G3:0.5! G3' G3:1! .",
          'A3:3 F#3:1 D3 Bb2 A2',
        ]),
        tamtam: S('tamtam', 0.4, { 1: 'E3:7!', 5: 'E3:7!', 13: 'E3:7!' }),
        swell: S('swell', 0.3, { 8: '.:4 E4:3', 16: '.:4 E4:3' }),
        cymbal: S('cymbal', 0.3, { 9: 'E4:7!' }),
      },
      levels: stack(['pulse', 'drone'], ['hammer', 'ground', 'timpani', 'bass'], ['snare', 'brass', 'answer'], ['high', 'harmony', 'tamtam', 'swell', 'cymbal']),
    },
    siegeTank(-5, [2, 2, 3], {
      melodic,
      drum: 'timpani',
      // The strings stay on the theme's chords under the march.
      ground: { ...ground, bars: ground.bars.slice(0, THEME_BARS) },
      parts: {
        'siegeTank.Alarm': L('basses', 0.43, [BLAST, STUTTER, BLAST, STUTTER, BLAST, STUTTER, BLAST, 'Ab1+Ab2+Ab3:0.5! .:1 Ab0+Ab1+Ab2:0.5! .:1 Ab1+Ab2+Ab3:0.5! .:1 A0+A1+A2:0.5! .:1 A1+A2+A3:0.5! .']),
        // The march: octaves through the theme, then filled out with the fifth through the climb.
        'siegeTank.march': L('lowBrass', 0.6, [
          'G2+G3:4! Db2+Db3:3',
          'D2+D3:7',
          'Eb2+Eb3:4! Ab2+Ab3:3',
          'G2+G3:7',
          'F2+F3:4! B1+B2:3',
          'C2+C3:7',
          'Db2+Db3:4! G2+G3:3',
          'Ab2+Ab3:4 F#2+F#3:1.5 A2+A3',
          'G2+G3+D4+G4:4! Db2+Db3+Ab3+Db4:3',
          'D2+D3+G3+D4:7',
          'Eb2+Eb3+Bb3+Eb4:4! Ab2+Ab3+Eb4+Ab4:3',
          'G2+G3+D4+G4:7',
          'F2+F3+C4+F4:4! B1+B2+F#3+B3:3',
          'C2+C3+F3+C4:7',
          'Db2+Db3+Ab3+Db4:4! G2+G3+D4+G4:3',
          'Ab2+Ab3+Eb4+Ab4:4 F#2+F#3+Db4+F#4:1.5 A2+A3+E4+A4',
        ]),
      },
      stand: ['lastStand.drums', 'lastStand.fanfare', 'lastStand.fanfare.low', 'lastStand.answer', 'lastStand.fanfare.harmony'],
    }),
    lastStand(-5, [2, 2, 3], {
      melodic,
      // The brass gives its melody up to the fanfare (the composer).
      replaces: ['pulse', 'timpani', 'snare', 'answer', 'brass'],
      parts: {
        // Trombones stamping triads in the fanfare's long notes.
        'lastStand.answer': S('lowBrass', 0.4, {
          2: clipped('D3+D4+G4'),
          4: stamp('Eb3+Eb4+Ab4'),
          6: stamp('F3+F4+C5'),
          8: clipped('A3+A4+D5'),
          10: clipped('D3+D4+G4'),
          12: stamp('E3+C4+G4'),
          14: clipped('Db3+Db4+Ab4'),
        }),
        'lastStand.gallop': L(
          'legno',
          0.8,
          "G1+G2:0.5! G1+G2:0.25' G1+G2' G1+G2:0.5 G1+G2:0.25' G1+G2' G1+G2:0.5! G1+G2:0.25' G1+G2' G1+G2:0.5 G1+G2:0.25' G1+G2' G1+G2:0.5! G1+G2:0.25' G1+G2' G1+G2:0.5 G1+G2:0.25' G1+G2' G1+G2:0.5 G1+G2:0.25' G1+G2'",
        ),
        // The root on each group, the chord's fifth (or its root) between.
        'lastStand.drums': L('timpani', 0.4, [
          ...times(2, DRUMS('D2')),
          ...times(2, DRUMS('Eb2')),
          ...times(2, DRUMS('F2')),
          DRUMS('Db2'),
          'G2:1! Db2 G2! Db2 G2! D2 D2',
          ...times(2, DRUMS('D2')),
          ...times(2, DRUMS('E2')),
          DRUMS('Eb2'),
          ...times(2, DRUMS('Db2')),
          DRUMS('D2'),
        ]),
        'lastStand.fanfare': fanfare,
        // Trumpets in long notes over the fanfare: its harmony, softer.
        'lastStand.fanfare.harmony': L('brass', 0.4, [
          'Bb3:2@90 D4@90 G4@90 .:1',
          'F4:2@90 D4:1@90 C4@90 D4:2@90 .:1',
          'C4:2@90 Eb4@90 Ab4@90 .:1',
          'Eb4:3@90 F4:1@90 Eb4:2@90 .:1',
          'F4:2@90 A4@90 C5@90 .:1',
          'C5:4@90 A4:2@90 .:1',
          'F4:2@90 Ab4@90 Db5@90 .:1',
          'Ab4:2@90 Db5@90 A4@90 .:1',
          'Bb3:2@90 D4@90 G4@90 .:1',
          'F4:2@90 D4:1@90 C4@90 D4:1.5@90 .:0.5 A4:1@90',
          'G4:2@90 E4@90 G4@90 .:1',
          'E4:3@90 D4:1@90 E4:2@90 .:1',
          'Eb4:2@90 Bb4@90 G4@90 .:1',
          'Db5:2@90 Ab4@90 F4@90 .:1',
          'G4:1@111 . G4@111 . G4:0.5@111 G4@64 G4:1@111 .',
          'A4:3@90 F#4:2@90 D4:1@90 .',
        ]),
        'lastStand.fanfare.low': { voice: 'lowBrass', gain: 0.3, bars: transpose(fanfare.bars, -12) },
        // A crash in bars 3, 5, and 7 of every eight, not at full strength.
        'lastStand.crash': S('cymbal', 0.3, { 3: 'E4:7@110', 5: 'E4:7@110', 7: 'E4:7@110' }, 8),
      },
    }),
  );
})();

/**
 * **Mirage** (desert): 9/8 in 2 + 2 + 2 + 3 (the beat is an eighth), D Phrygian dominant, with the
 * wind blowing under it all (a recording). A frame drum (the timpani, tuned up) under a double reed
 * that snakes and ornaments, a second reed an octave down echoing each turn of it; horns double it
 * an octave down at the top. One line and its shadow, never chords: no harmony voice here. The
 * theme: D → Eb/D → Gm/D → Ab/D (the tritone) → A/D. The climb: Cm/D → Gm/D → Eb/D, the drum
 * breaking into a dance, breaking on Ab/D.
 */
export const MIRAGE: Piece = (() => {
  const { L, S } = parts(9);
  const OSTINATO = "D2+D3:1! D2+D3:0.5' D2+D3' D2+D3:1! D2+D3' D2+D3! D2+D3:0.5' D2+D3' D2+D3:1! D2+D3' D2+D3'";
  const melody = L('reed', 0.5, [
    'A4:3! Bb4:1 A4 G4 F#4 G4:2',
    'F#4:4 .:2 F#4:0.5 G4 A4 Bb4 C5 D5',
    'Eb5:3! D5:1 Eb5 D5 C5 Bb4 A4',
    'G4:4 .:3 G4:0.5 A4 Bb4 C5',
    'D5:3! C5:0.5 Bb4 A4:2 G4 A4:1',
    'Bb4:3! A4:0.5 G4 F#4:2 D4:1 Eb4 G4',
    'Ab4:3! Bb4:1 C5 D5 C5 Bb4:2',
    'Ab4:4 .:2 F#4:0.5 G4 A4 Bb4 C5 D5',
    'Eb5:3! D5:1 C5 Bb4 A4 Bb4:2',
    'A4:4 .:2 Eb4:0.5 F#4 G4 A4 Bb4 C5',
    'D5:3! C5:1 D5 C5 Bb4 A4:2',
    'G4:4 .:3 G4:0.5 A4 Bb4 C5',
    'D5:3! C5:0.5 Bb4 A4:2 G4 A4:1',
    'Bb4:3! A4:0.5 G4 F#4:2 Eb4:1 G4 Bb4',
    'C5:3! Bb4:0.5 Ab4 G4:3 Ab4:0.5 Bb4 C5 D5',
    'E5:3! C#5:1 Bb4:2 A4:3',
  ]);
  // The frame drum's dance through the climb: the tonic on the groups, the octave over the chord's note between.
  const dance = (x: string) => `D3:2! ${x}:1' ${x}' D3:2! ${x}:1' ${x}' D3!`;
  const turn = (x: string) => `D3:5! .:1 D3! ${x}' D3!`;
  const SNARE = 'D2:1! . D2:0.5@95 D2@95 D2:1! . D2:0.5@95 D2@95 .:1 D2! D2:0.5@95 D2@95';
  const SNARE_ROLL = 'D2:1! . D2:0.5@95 D2@95 D2:1! . D2:1/3*12';
  // The siege tank's alarm: the basses blaring the root, three strokes and a long one, every other bar.
  const ALARM = 'D2+D3+D4:0.75! .:0.25 D1+D2+D3:0.75! .:0.25 D2+D3+D4:0.75! .:0.25 D1+D2+D3:6!';
  const treads = (x: string) => `D3:1! ${x}' D3! ${x}' D3! ${x}' D3! ${x}' D3`;
  const DRUMS = (x: string) => `D3:2*4! ${x}:1'`;
  const melodic = ['reed', 'answer', 'horns'];
  return piece(
    {
      id: 'mirage',
      tempo: 264,
      beatsPerBar: 9,
      beatUnit: 8,
      layers: {
        pulse: L('legno', 0.75, [
          ...times(3, OSTINATO),
          "D2+D3:1! D2+D3:0.5' D2+D3' D2+D3:1! D2+D3' D2+D3! D2+D3:0.5' D2+D3' D2+D3:1! D2+D3:0.5*4'",
          ...times(3, OSTINATO),
          "D2+D3:1! D2+D3:0.5' D2+D3' D2+D3:1! D2+D3' D2+D3! D2+D3:0.5' D2+D3' D2+D3! D2+D3*5",
        ]),
        // Heat haze.
        drone: S('tremolo', 0.15, { 1: 'D4+A4:9', 2: '-:9', 5: 'D4+G4:9', 6: '-:9', 9: 'D4+G4:9', 10: '-:9', 15: 'D4+Ab4:9' }),
        ground: L('strings', 0.22, [
          'D3+A3+D4+F#4:9',
          '-:9',
          'D3+Bb3+Eb4+G4:9',
          '-:9',
          'D3+G3+Bb3+D4:9',
          '-:9',
          'D3+Ab3+C4+Eb4:9',
          '-:6 A3+C#4+E4:3',
          'D3+G3+C4+Eb4:9',
          '-:9',
          'D3+G3+Bb3+D4:9',
          '-:9',
          'Eb3+G3+Bb3+Eb4:9',
          '-:9',
          'Eb3+Ab3+C4+Eb4:9',
          'E3+A3+C#4+E4:9',
        ]),
        drum: L('timpani', 0.4, [
          "D3:2! A2 D3! A2:1 A2' A2'",
          "D3:8' C3:1",
          "D3:2! D4' D3! D4:1' D4' D4'",
          "D3:8' C3:1",
          "D3:2! A2 D3! A2:1 A2' A2'",
          "D3:8' C3:1",
          "D3:2! C4' D3! C4:1' C4' C4'",
          'D3:6 A2:2/3! A2 A2 A2:1!',
          dance('Eb4'),
          turn('Eb4'),
          dance('D4'),
          turn('D4'),
          dance('Eb4'),
          turn('Eb4'),
          dance('Eb4'),
          'D3:6! A2:2/3! A2 A2 A2:1!',
        ]),
        // Cellos and basses in octaves: the chord's root held, and again on the last group.
        bass: L('basses', 0.22, [
          'D1+D2:9!',
          '-:2 .:4 D1+D2:3!',
          'Eb1+Eb2:9!',
          '-:2 .:4 Eb1+Eb2:3!',
          'D1+D2:9!',
          '-:2 .:4 G1+G2:3!',
          'Ab1+Ab2:9!',
          '-:2 .:4 A1+A2:3!',
          'C2+C3:9!',
          '-:2 .:4 Bb1+Bb2:3!',
          'G1+G2:9!',
          '-:2 .:4 G1+G2:3!',
          'Eb1+Eb2:9!',
          '-:2 .:4 Eb1+Eb2:3!',
          'Ab1+Ab2:9!',
          'A1+A2:5! .:1 A1+A2:3!',
        ]),
        snare: L('snare', 0.3, [...times(7, SNARE), SNARE_ROLL, ...times(6, SNARE), 'D2:2! D2! D2! D2:1! D2:0.5@95 D2@95 D2:1!', SNARE_ROLL]),
        reed: melody,
        // The second reed: each turn of the melody again, an octave down, in its long notes.
        answer: L('reed', 0.3, [
          'A3:6 .:3',
          'A3:1! Bb3 A3 G3 F#3 G3 A3:3',
          'Bb3:6 .:3',
          'Eb4:1! F4 Eb4 D4 C4 Bb3 C4:3',
          'Bb3:3 .:1 D4! C4:0.5 Bb3 A3:1 G3:2',
          '-:3 .:1 Bb3! A3:0.5 G3 F#3:1 Bb3 D4',
          'C4:6 .:3',
          'C4:1! D4 C4 Bb3 Ab3 G3 A3:2 Bb3:1',
          'C4:6 .:3',
          'C4:1! D4 Eb4 D4 C4 Bb3 C4:3',
          'Bb3:6 .:3',
          'D4:1! C4 Bb3 A3 Bb3 C4 D4:3',
          'Eb4:5! D4:0.5 C4 Bb3:1 A3 C4',
          'Bb3:5! A3:0.5 Bb3 C4:1 Bb3:2',
          'C4:3! .:6',
          '.:1 A3! Bb3 A3 G3 F#3 G3 A3 Bb3',
        ]),
        horns: { voice: 'horn', gain: 0.35, bars: transpose(melody.bars, -12) },
        tamtam: S('tamtam', 0.4, { 1: 'E3:9!' }),
        swell: S('swell', 0.3, { 8: '.:5 E4:4', 16: '.:5 E4:4' }),
        cymbal: S('cymbal', 0.3, { 9: 'E4:9!' }),
      },
      // The wind (the composer's recording), in step with the bars at every level.
      recordings: { behemothMirageWindLOOP: { file: 'Behemoth Mirage Wind LOOP.mp3', gain: 1.25, bars: 16, tempo: 264 } },
      levels: stack(['pulse', 'drone', 'behemothMirageWindLOOP'], ['ground', 'drum', 'bass'], ['snare', 'reed', 'answer'], ['horns', 'tamtam', 'swell', 'cymbal']),
    },
    siegeTank(2, [2, 2, 2, 3], {
      melodic,
      drum: 'drum',
      // The strings under the march: the theme's chords twice over.
      ground: L('strings', 0.22, [
        'D3+A3+D4+F#4:9',
        '-:9',
        'D3+Bb3+Eb4+G4:9',
        '-:9',
        'D3+G3+Bb3+D4:9',
        '-:9',
        'D3+Ab3+C4+Eb4:9',
        '-:6 D3+A3+C#4+E4:3',
        'D3+A3+D4+F#4:9',
        '-:9',
        'D3+Bb3+D4+G4:9',
        '-:9',
        'D3+G3+Bb3+Eb4:9',
        '-:9',
        'D3+Ab3+C4+Eb4:9',
        '-:6 D3+A3+C#4+E4:3',
      ]),
      parts: {
        'siegeTank.alarm': S('basses', 0.4, { 2: ALARM, 4: ALARM, 6: ALARM, 8: 'Eb2+Eb3+Eb4:0.75! .:0.25 Eb1+Eb2+Eb3:0.75! .:0.25 Eb2+Eb3+Eb4:0.75! .:0.25 Eb1+Eb2+Eb3:3! E1+E2+E3!' }, 8),
        'siegeTank.march': L('lowBrass', 0.6, [
          'D3+D4:6! Ab2+Ab3:3',
          'A2+A3:9',
          'Bb2+Bb3:6! Eb3+Eb4:3',
          'D3+D4:9',
          'C3+C4:6! F#2+F#3:3',
          'G2+G3:9',
          'Ab2+Ab3:6! D3+D4:3',
          'Eb3+Eb4:6 C#3+C#4:1 E3+E4 C#3+C#4',
        ]),
        // The treads: the tonic on every beat, the chord's root as ghosts between.
        'siegeTank.treads': L('timpani', 0.38, [
          ...times(6, treads('A2')),
          treads('Ab2'),
          "D3:1! Ab2' D3! Ab2' D3! Ab2' D3! A2' D3",
          ...times(2, treads('A2')),
          ...times(2, treads('G2')),
          ...times(2, treads('Bb2')),
          treads('Ab2'),
          "D3:1! Ab2' D3! Ab2' D3! Ab2' D3! A2' D3",
        ]),
      },
      stand: ['lastStand.drums', 'lastStand.fanfare', 'lastStand.fanfare.low'],
      pulse: 2,
    }),
    lastStand(2, [2, 2, 2, 3], {
      melodic,
      replaces: ['pulse', 'drum', 'snare', 'answer'],
      parts: {
        'lastStand.gallop': L('legno', 0.8, [
          "D2+D3:1! D2+D3:0.5' D2+D3' D2+D3:1! D2+D3:0.5' D2+D3' D2+D3:1! D2+D3:0.5' D2+D3' D2+D3:1! D2+D3:0.5' D2+D3' D2+D3:1",
          "D2+D3:1! D2+D3:0.5' D2+D3' D2+D3:1! D2+D3:0.5' D2+D3' D2+D3:1! D2+D3:0.5' D2+D3' D2+D3:1! D2+D3:0.5' D2+D3' D2+D3 D2+D3",
        ]),
        // The tonic on each group, the chord's root as a ghost at the end.
        'lastStand.drums': L('timpani', 0.4, [
          ...times(4, DRUMS('A2')),
          ...times(2, DRUMS('G2')),
          DRUMS('Ab2'),
          ...times(3, DRUMS('A2')),
          ...times(2, DRUMS('G2')),
          ...times(2, DRUMS('A2')),
          DRUMS('Ab2'),
          DRUMS('A2'),
        ]),
        // The fanfare is the reed's melody itself, in the brass, and the trombones an octave under.
        'lastStand.fanfare': { voice: 'brass', gain: 0.5, bars: melody.bars },
        'lastStand.fanfare.low': { voice: 'lowBrass', gain: 0.3, bars: transpose(melody.bars, -12) },
      },
      pulse: 2,
    }),
  );
})();

/**
 * **Ashes** (blasted wasteland): the aftermath, a slow dirge in 4/4 that limps 3 + 3 + 2 (in
 * eighths), B♭ minor, with the wind blowing over the ash (a recording). A deep bell tolls each
 * chord's root even when it's calm; the choir laments, low brass under it, a lone horn calling a
 * rising fourth in each long note, and at the top the brass takes the melody. The theme: Bbm →
 * B/Bb (the semitone) → Gb/Bb → E/Bb (the tritone) → F/Bb. The climb: Ebm/Bb → Bbm7 → Gb/Bb, the
 * lament reaching its high Db, breaking on E/Bb.
 */
export const ASHES: Piece = (() => {
  const { L, S } = parts(4);
  const OSTINATO = "Bb2:1/2! Bb2' . Bb2! Bb2' . Bb2! .";
  const PICKUP = "Bb2:1/2! Bb2' . Bb2! Bb2' . Bb2:1/6! Bb2 Bb2 Bb2 Bb2 Bb2";
  // The siege tank's alarm: the basses blaring in octaves, every other bar.
  const alarm = (x: string, y: string, z: string) => `${x}:1.25! .:0.25 ${y}:1.25! .:0.25 ${z}:0.75! .:0.25`;
  const ALARM = alarm('Bb1+Bb2+Bb3', 'Bb0+Bb1+Bb2', 'Bb1+Bb2+Bb3');
  const treads = (x: string, y = x) => `Bb2:0.5! ${x}' Bb2 ${x}! Bb2 ${y}' Bb2! ${y}'`;
  // The gallop: some bars end in a sixteenth and three quick strokes (`TURN`), some in a plain eighth (`SHORT`).
  const GALLOP = "Bb1+Bb2:0.5! Bb1+Bb2:0.25' Bb1+Bb2' Bb1+Bb2:0.5 Bb1+Bb2! Bb1+Bb2:0.25' Bb1+Bb2' Bb1+Bb2:0.5 Bb1+Bb2! Bb1+Bb2:0.25' Bb1+Bb2'";
  const TURN = "Bb1+Bb2:0.5! Bb1+Bb2:0.25' Bb1+Bb2' Bb1+Bb2:0.5 Bb1+Bb2! Bb1+Bb2:0.25' Bb1+Bb2' Bb1+Bb2:0.5 Bb1+Bb2:0.25! Bb1+Bb2! Bb1+Bb2' Bb1+Bb2'";
  const SHORT = "Bb1+Bb2:0.5! Bb1+Bb2:0.25' Bb1+Bb2' Bb1+Bb2:0.5 Bb1+Bb2! Bb1+Bb2:0.25' Bb1+Bb2' Bb1+Bb2:0.5 Bb1+Bb2! Bb1+Bb2'";
  // The drums: the root on the beat, the fifth or the chord's note as a ghost between.
  const drums = (x: string, y: string) => `${x}:1! ${y}:0.5' ${x}:1! ${y}:0.5' ${x}:1!`;
  const fanfare = L('brass', 0.5, [
    'F4:1! F4:0.75 .:0.25 F4:1/6 . F4 . F4 . Gb4:1',
    'F4:1 Eb4:1/6 . Eb4 . Eb4 . Eb4:1 Db4',
    'B3:1! B3:0.75 .:0.25 B3:1/6 . B3 . B3 . Db4:1',
    'B3:0.75 .:0.25 B3:1/6 . B3 . B3 . Bb3:1 B3',
    'Db4:1! Db4:0.75 .:0.25 Db4:1/6 . Db4 . Db4 . Eb4:1',
    'Gb4:1 F4:1/6 . F4 . F4 . F4:1 Eb4',
    'E4:1! E4:1/6 . E4 . E4 . G#4:0.75 .:0.25 G#4:1/6 . G#4 . G#4 .',
    'B4:0.75 .:0.25 B4:1/6 . B4 . B4 . A4:1 F4',
    'Bb4:1! Bb4:0.75 .:0.25 Bb4:1/6 . Bb4 . Bb4 . Gb4:1',
    'Eb4:1 F4:1/6 . F4 . F4 . F4:1 Gb4',
    'G#4:1! G#4:0.75 .:0.25 G#4:1/6 . G#4 . G#4 . F4:1',
    'Db4:0.75 .:0.25 Db4:1/6 . Db4 . Db4 . F4:1 G#4',
    'Bb4:1! Bb4:0.75 .:0.25 Bb4:1/6 . Bb4 . Bb4 . Db5:1',
    'B4:1! G#4:1/6 . G#4 . G#4 . G#4:1 Gb4:1/6 . Gb4 . Gb4 .',
    'E4:1! E4 G#4:1/6 . G#4 . G#4 . B4:1',
    'C5:1! A4:1/6 . A4 . A4 . A4:1 Gb4',
  ]);
  const melodic = ['choir', 'horns', 'answer', 'brass', 'harmony'];
  return piece(
    {
      id: 'ashes',
      tempo: 88,
      beatsPerBar: 4,
      layers: {
        pulse: L('legno', 0.8, [...times(7, OSTINATO), PICKUP]),
        toll: L('bells', 0.45, [
          'Bb3:4!',
          '.:4',
          'B3:4!',
          '.:4',
          'Gb3:4!',
          '.:4',
          'E3:4!',
          '.:2 F3:2',
          'Eb3:4!',
          '.:4',
          'Db3:4!',
          '.:4',
          'Gb3:4!',
          'E3:4!',
          '.:4',
          '.:2 F3:2',
        ]),
        // The ash's own shiver.
        drone: S('tremolo', 0.15, { 1: 'Bb3+F4:4', 2: '-:4', 5: 'Bb3+Gb4:4', 6: '-:4', 9: 'Bb3+Eb4:4', 10: '-:4', 14: 'Bb3+E4:4', 15: '-:4' }),
        ground: L('strings', 0.22, [
          'F3+Bb3+Db4:4',
          '-:4',
          'Gb3+B3+Eb4:4',
          '-:4',
          'Gb3+Bb3+Db4:4',
          '-:4',
          'E3+G#3+B3:4',
          '-:2 F3+A3+C4',
          'Gb3+Bb3+Eb4:4',
          '-:4',
          'F3+G#3+Db4:4',
          '-:4',
          'Gb3+Bb3+Db4:4',
          'E3+G#3+B3:4',
          '-:4',
          'F3+A3+C4:4',
        ]),
        timpani: L('timpani', 0.45, [
          'Bb2:2! F3:1.5 Bb2:0.5@96',
          "Bb2:4'",
          'B2:2! B2:1.5 B2:0.5@96',
          "B2:4'",
          'Bb2:2! Bb2',
          "Bb2:4'",
          'B2:2! E3:1.5 B2:0.5@96',
          'B2:2 F3:1/3! F3 F3 F3:1!',
          'Bb2:2! Bb2:1.5 Bb2:0.5@96',
          "Bb2:4'",
          'G#2:2! F3:1.5 G#2:0.5@96',
          "G#2:4'",
          'Bb2:2! Bb2:1.5 Bb2:0.5@96',
          'B2:2! E3:1.5 B2:0.5@96',
          'B2:1.5! B2! B2:1!',
          'C3:2 F3:1/3! F3 F3 F3:1!',
        ]),
        // Cellos and basses: the chord's root, deep, from the first bar.
        bass: L('basses', 0.22, [
          'Bb1:4!',
          '-:2 .',
          'B1:4!',
          '-:2 .',
          'Gb1:4!',
          '-:2 .',
          'E1:2! E1+E2!',
          '-:2 F1+F2!',
          'Eb1+Eb2:4!',
          '-:2 .',
          'Db1+Db2:4!',
          'Bb0+Bb1:2! .',
          'Gb1+Gb2:4!',
          'E1+E2:4!',
          '-:2 .',
          'F1+F2:4!',
        ]),
        choir: L('choir', 0.5, [
          'F4:3! Gb4:1',
          'F4:1 Eb4:2 Db4:1',
          'B3:3! Db4:1',
          'B3:2 Bb3:1 B3',
          'Db4:3! Eb4:1',
          'Gb4:1 F4:2 Eb4:1',
          'E4:2! G#4',
          'B4:2 A4:1 F4',
          'Bb4:3! Gb4:1',
          'Eb4:1 F4:2 Gb4:1',
          'G#4:3! F4:1',
          'Db4:2 F4:1 G#4',
          'Bb4:3! Db5:1',
          'B4:1! G#4:2 Gb4:1',
          'E4:2! G#4:1 B4',
          'C5:1! A4:2 Gb4:1',
        ]),
        // Low brass an octave under the choir.
        horns: L('lowBrass', 0.35, [
          'F3:3! Gb3:1',
          'F3:1 Eb3:2 Db3:1',
          'B2:3! Db3:1',
          'B2:2 Bb2:1 B2',
          'Db3:3! Eb3:1',
          'Gb3:1 F3:2 Eb3:1',
          'E3:2! G#3',
          'B3:2 A3:1 F3',
          'Bb3:3! Gb3:1',
          'Eb3:1 F3:2 Gb3:1',
          'G#3:3! F3:1',
          'Db3:2 Eb3:1 F3',
          'Bb3:3! Db4:1',
          'B3:1! G#3:2 Gb3:1',
          'E3:3! G#3:1',
          'C4:1! A3:2 Gb3:1',
        ]),
        // A lone horn: a rising fourth in each of the melody's long notes.
        answer: S('horn', 0.3, {
          1: '.:1 F3:1 Bb3:2',
          3: '.:1 F#3:1 B3:2',
          5: '.:1 Db3:1 Gb3:2',
          7: '.:1 B2:1 E3:2',
          9: '.:1 Bb3:1 Eb4:2',
          11: '.:1 Ab3:1 Db4:2',
          13: '.:1 Db3:1 Gb3:2',
          15: '.:1 B2:1 E3:2',
        }),
        // The brass takes the melody at the top, each note a little detached.
        brass: L('brass', 0.4, [
          'F4:3! Gb4:1',
          'F4:1 Eb4:1.5 .:0.5 Db4:1',
          'B3:3! Db4:1',
          'B3:1.5 .:0.5 Bb3:1 B3',
          'Db4:3! Eb4:1',
          'Gb4:1 F4:1.5 .:0.5 Eb4:1',
          'E4:1.75! .:0.25 G#4:1.75 .:0.25',
          'B4:1.5 .:0.5 A4:1 F4',
          'Bb4:3! Gb4:1',
          'Eb4:1 F4:1.5 .:0.5 Gb4:1',
          'G#4:3! F4:1',
          'Db4:1.5 .:0.5 F4:1 G#4',
          'Bb4:3! Db5:1',
          'B4:1! G#4:1.5 .:0.5 Gb4:1',
          'E4:2! G#4:0.5 . B4:1',
          'C5:1! A4:2 Gb4:1',
        ]),
        // The choir's second voice.
        harmony: L('choir', 0.28, [
          'Db4:3 Eb4:1',
          'Db4:2 Bb3:1 F3',
          'Eb3:2 Gb3',
          'G#3:2 Gb3:1 G#3',
          'Bb3:4',
          'Db4:2 C4:1 Bb3',
          'B3:2 E4:1 Gb4',
          'G#4:2 F4:1 C4',
          'Gb4:2 F4:1 Eb4',
          'Bb3:2 Db4:1 Eb4',
          'F4:2 Db4:1 C4',
          'Bb3:2 C4:1 Db4',
          'Gb4:2 G#4:1 Bb4',
          'G#4:1 B3 E4:2',
          'B3:1 G#3 B3 E4',
          'A4:1 F4 Eb4 C4',
        ]),
        tamtam: S('tamtam', 0.4, { 1: 'E3:4!', 5: 'E3:4!', 13: 'E3:4!' }),
        swell: S('swell', 0.3, { 8: '.:2 E4:2', 16: '.:2 E4:2' }),
        cymbal: S('cymbal', 0.3, { 9: 'E4:4!' }),
      },
      // The wind (the composer's recording), in step with the bars at every level.
      recordings: { behemothAshesWindLOOP: { file: 'Behemoth Ashes Wind LOOP.mp3', gain: 1.25, bars: 16, tempo: 88 } },
      levels: stack(['pulse', 'toll', 'drone', 'behemothAshesWindLOOP'], ['ground', 'timpani', 'bass'], ['choir', 'horns', 'answer'], ['brass', 'harmony', 'tamtam', 'swell', 'cymbal']),
    },
    siegeTank(-2, [1.5, 1.5, 1], {
      melodic,
      drum: 'timpani',
      // The strings under the march: the theme's chords over the pedal, all sixteen bars.
      ground: L('strings', 0.22, [
        'Bb2+F3+Bb3+Db4:4',
        '-:4',
        'Bb2+Gb3+B3+Eb4:4',
        '-:4',
        'Bb2+Gb3+Bb3+Db4:4',
        '-:4',
        'Bb2+E3+G#3+B3:4',
        '-:2 Bb2+F3+A3+C4',
        'Bb2+Gb3+Bb3+Eb4:4',
        '-:4',
        'Bb2+F3+Bb3+Db4:4',
        '-:4',
        'Bb2+Gb3+Bb3+Db4:4',
        'Bb2+E3+G#3+B3:4',
        '-:4',
        '-:2 Bb2+F3+A3+C4',
      ]),
      parts: {
        'siegeTank.alarm': S('basses', 0.45, {
          2: ALARM,
          4: ALARM,
          6: ALARM,
          8: alarm('B1+B2+B3', 'B0+B1+B2', 'C2+C3+C4'),
          10: ALARM,
          12: ALARM,
          14: alarm('B1+B2+B3', 'B0+B1+B2', 'B1+B2+B3'),
          16: alarm('B1+B2+B3', 'B0+B1+B2', 'C2+C3+C4'),
        }),
        // The march: octaves through the theme, three octaves through the climb.
        'siegeTank.march': L('lowBrass', 0.6, [
          'Bb2+Bb3:3! E2+E3:1',
          'F2+F3:4',
          'Gb2+Gb3:3! Db3+Db4:1',
          'B2+B3:4',
          'Gb2+Gb3:3! C2+C3:1',
          'Db2+Db3:4',
          'E2+E3:3! Bb2+Bb3:1',
          'B2+B3:2 A2+A3:1.5 C3+C4:0.5',
          'Bb2+Bb3:3! F2+F3+F4:1',
          'Gb2+Gb3+Gb4:4',
          'F2+F3+F4:3! B2+B3+B4:1',
          'Bb2+Bb3+Bb4:4',
          'Gb2+Gb3+Gb4:3! Eb2+Eb3+Eb4:1',
          'E2+E3+E4:4',
          'G#2+G#3+G#4:3! Bb2+Bb3+Bb4:1',
          'B2+B3+B4:2 A2+A3+A4:1.5 C3+C4:0.5',
        ]),
        // The treads: the pedal on the beat, the chord's root between.
        'siegeTank.treads': L('timpani', 0.38, [
          ...times(4, treads('F2')),
          ...times(2, treads('Gb2')),
          treads('E2'),
          treads('E2', 'F2'),
          ...times(2, treads('Gb2')),
          ...times(2, treads('F2')),
          treads('Gb2'),
          ...times(2, treads('E2')),
          treads('E2', 'F2'),
        ]),
      },
      stand: ['lastStand.drums', 'lastStand.fanfare', 'lastStand.fanfare.low'],
    }),
    lastStand(-2, [1.5, 1.5, 1], {
      melodic,
      // The brass at the top is cut out of the stand (the composer).
      replaces: ['pulse', 'timpani', 'answer', 'brass'],
      parts: {
        'lastStand.gallop': L('legno', 0.8, [GALLOP, TURN, GALLOP, SHORT, GALLOP, TURN, ...times(3, GALLOP), TURN, GALLOP, SHORT, ...times(3, GALLOP), TURN]),
        'lastStand.drums': L('timpani', 0.4, [
          ...times(2, drums('Bb2', 'F2')),
          ...times(2, drums('B2', 'Gb2')),
          ...times(2, drums('Bb2', 'Gb2')),
          drums('B2', 'E2'),
          "B2:1! E2:0.5' B2:1! F2:0.5' C3:1!",
          ...times(2, drums('Bb2', 'Gb2')),
          ...times(2, drums('G#2', 'F2')),
          drums('Bb2', 'Gb2'),
          ...times(2, drums('B2', 'E2')),
          drums('C3', 'F2'),
        ]),
        'lastStand.fanfare': fanfare,
        'lastStand.fanfare.low': { voice: 'lowBrass', gain: 0.3, bars: transpose(fanfare.bars, -12) },
      },
    }),
  );
})();

/**
 * **Juggernaut** (a Pursuit, whatever the biome: the Monolith's own piece). The closest of the six
 * to Mars (the user, Dec 14, 2026: "closer to mars bringer of war", "and it should be sinister"):
 * 5/4, the hammered rhythm itself (a triplet, two beats, two eighths, a beat) and never broken, on
 * an A pedal, slower and lower than *Advance*. From the first bar the low brass stamp the
 * Monolith's two footfalls, a long stride and a short one (3 + 2). The theme is in long notes, horns
 * and trombones in octaves: it leaps a minor sixth and falls back to the tritone above where it began
 * (A, F, E♭), and does it again from each place it comes to rest. Trumpets call across its long notes in triplets. The theme: A5 →
 * B/A → Bb/A → Eb/A (the tritone) → E/A. The climb: Dm/A → F/A → Bb/A, taken up to a high D,
 * breaking on Eb/A, where everyone hammers the rhythm. At the top an anvil clanks on its footfalls:
 * it is on you.
 */
export const JUGGERNAUT: Piece = (() => {
  const { L, S } = parts(5);
  // The rhythm, hammered on any note.
  const hammer = (x: string) => `${x}:1/3! ${x}' ${x}' ${x}:1! ${x}:1 ${x}:1/2' ${x}' ${x}:1!`;
  // Its footfalls: the long stride, then the short one, heavier.
  const STAMP = 'A2:1 .:2 A2+A3:1! .:1';
  const STAMP_TURN = 'A2:1 .:2 A2+A3:1! A2+A3:1!';
  const SNARE_ROLL = "D2:1/3! D2' D2' D2:1! D2:1 D2:1/6*12";
  // The bass: the chord's root, two strokes a bar.
  const root = (x: string) => `${x}:2.75! .:0.25 ${x}:1.75 .:0.25`;
  // A call: a triplet of staccato strokes on the upbeat.
  const call = (x: string) => `.:4 ${x}:1/6 . ${x} . ${x} .`;
  // The last stand's drums: the pedal on each group, the chord's root between.
  const drums = (x: string) => `A2:1! ${x} ${x} A2! ${x}`;
  const fanfare = L('brass', 0.5, [
    'A3:1! A3 A3:0.75 .:0.25 A3:1/6 . E3 . A3 . C4 . A3 . B3 .',
    'C4:0.75 .:0.25 C4:1/6 . C4 . C4 . F4:1 F4:0.75 .:0.25 F4:1/6 . F4 . F4 .',
    'Eb4:1! Eb4 Eb4 Eb4:0.75 .:0.25 Eb4:1/6 . Eb4 . Eb4 .',
    'B3:0.75 .:0.25 B3:1/6 . B3 . B3 . F4:0.75 .:0.25 F4:1/6 . Eb4 . F4 . Gb4 . Eb4 . B3 .',
    'D4:1! D4 D4 D4:0.75 .:0.25 D4:1/6 . D4 . D4 .',
    'Bb3:1 Bb3:0.75 .:0.25 Bb3:1/6 . Bb3 . Bb3 . G4:0.75 .:0.25 G4:1/6 . G4 . G4 .',
    'A4:0.75! .:0.25 A4:1/6 . A4 . A4 . G4:1 G4:0.75 .:0.25 G4:1/6 . A4 . G4 .',
    'F4:1/6 . G4 . F4 . Eb4:0.75 .:0.25 Eb4:1/6 . Eb4 . Eb4 . E4:0.75! .:0.25 E4:1/6 . E4 . E4 .',
    'D4:1! D4:0.75 .:0.25 D4:1/6 . D4 . D4 . B4:0.75 .:0.25 B4:1/6 . B4 . B4 .',
    'A4:1! A4 A4 A4:0.75 .:0.25 A4:1/6 . A4 . G4 .',
    'F4:1! F4:0.75 .:0.25 F4:1/6 . F4 . F4 . C#5:0.75 .:0.25 C#5:1/6 . C#5 . C#5 .',
    'C5:1! C5 C5 C5:0.75 .:0.25 C5:1/6 . Bb4 . C5 .',
    'D5:1! D5:0.75 .:0.25 D5:1/6 . D5 . D5 . C5:1 Bb4:1/6 . Bb4 . Bb4 .',
    'Bb4:1 Bb4:0.75 .:0.25 Bb4:1/6 . G4 . Bb4 . G4 . Eb4 . Bb3 . Eb4:0.75 .:0.25',
    'Eb4:1/6! . Eb4@90 . Eb4@90 . Eb4:0.75! .:0.25 Eb4:0.5 . Eb4:0.25@90 . Eb4@90 . Eb4:1!',
    'E4:1! E4:0.75 .:0.25 E4:1/6 . E4 . E4 . B3:0.75 .:0.25 B3:1/6 . B3 . B3 .',
  ]);
  return piece(
    {
      id: 'juggernaut',
      tempo: 126,
      beatsPerBar: 5,
      layers: {
        pulse: L('legno', 0.6, [...times(7, hammer('A1+A2')), "A1+A2:1/3! A1+A2' A1+A2' A1+A2:1! A1+A2 A1+A2:1/3! A1+A2*5"]),
        stamp: L('lowBrass', 0.12, [...times(7, STAMP), STAMP_TURN]),
        drone: S('tremolo', 0.15, { 1: 'A3+E4:5', 2: '-:5', 7: 'Bb3+Eb4:5', 8: '-:3 .:2', 11: 'A3+F4:5', 12: '-:5', 14: 'Bb3+Eb4:5', 15: '-:5' }),
        // The strings with the pedal inside each chord, rubbing against it.
        ground: L('strings', 0.22, [
          'E2+A2+E3+A3:5',
          '-:5',
          'Gb2+A2+Gb3+B3+Eb4:5',
          '-:5',
          'F2+A2+F3+Bb3+D4:5',
          '-:5',
          'G2+A2+G3+Bb3+Eb4:5',
          '-:3 G#2+A2+G#3+B3+E4:2',
          'F2+A2+F3+A3+D4:5',
          '-:5',
          'F2+A2+F3+A3+C4:5',
          '-:5',
          'F2+A2+F3+Bb3+D4:5',
          'G2+A2+G3+Bb3+Eb4:5',
          '-:5',
          'G#2+A2+G#3+B3+E4:5',
        ]),
        // The timpani hammer with the wood, as in Mars: every other bar while the theme is laid out, every bar of the climb.
        timpani: L('timpani', 0.24, [
          hammer('A2'),
          "A2:5'",
          hammer('A2'),
          "A2:5'",
          hammer('A2'),
          "A2:5'",
          hammer('Eb3'),
          'A2:2 Eb3:1 E3:1/3! E3 E3 E3:1!',
          ...times(5, hammer('A2')),
          hammer('Eb3'),
          hammer('Eb3'),
          'E3:3! E3:1/3 E3 E3 E3:0.5 E3',
        ]),
        bass: L('basses', 0.22, [
          ...times(2, root('A1')),
          ...times(2, root('B1')),
          ...times(2, root('Bb1')),
          root('Eb2'),
          'Eb2:2.75! .:0.25 E2:1.75! .:0.25',
          root('D2'),
          'D2:3 E2:2',
          root('F2'),
          'F2:5',
          'Bb2:2.75! .:0.25 Bb2:2',
          root('Eb2'),
          'Eb2:0.75! .:0.25 Eb2:1! . Eb2:0.25@110 . Eb2@110 . Eb2:1!',
          'E2:2.75! .:0.25 E2:1 B1',
        ]),
        // The snare has the rhythm too.
        snare: L('snare', 0.18, [...times(7, hammer('D2')), SNARE_ROLL, ...times(7, hammer('D2')), SNARE_ROLL]),
        horns: L('horn', 0.5, [
          'A3:5!',
          '-:2 F4:3',
          'Eb4:5!',
          '-:2 F4 Gb4:1',
          'D4:5!',
          '-:3 G4:2',
          'A4:2! G4:3',
          '-:1 Eb4:2 E4!',
          'D4:3! B4:2',
          'A4:5!',
          'F4:3! C#5:2',
          'C5:5!',
          'D5:3! C5:1 Bb4:0.75 .:0.25',
          'Bb4:3 G4:1 Eb4:0.75 .:0.25',
          'Eb4:1/6! . Eb4@91 . Eb4@91 . Eb4:0.75! .:0.25 Eb4:0.75 .:0.25 Eb4@91 . Eb4@91 . Eb4:1!',
          'E4:3! B3:2',
        ]),
        // Trombones an octave under the horns.
        low: L('lowBrass', 0.18, [
          'A2:5!',
          '-:2 F3:3',
          'Eb3:5!',
          '-:2 F3 Gb3:1',
          'D3:5!',
          '-:3 G3:2',
          'A3:2! G3:3',
          '-:1 Eb3:2 E3!',
          'D3:3! B3:2',
          'A3:5!',
          'F3:3! C#4:2',
          'C4:5!',
          'D4:3! C4:1 Bb3:0.75 .:0.25',
          'Bb3:3 G3:1 Eb3:0.75 .:0.25',
          "Eb3:1/6! . Eb3' . Eb3' . Eb3:0.75! .:0.25 Eb3:0.75 .:0.25 Eb3' . Eb3' . Eb3:1!",
          'E3:3! B2:2',
        ]),
        // Trumpets calling in pairs across the theme's long notes: a triplet on the upbeat, landing on the bar.
        answer: S('brass', 0.25, {
          3: call('B3+F4'),
          4: 'Gb3+B3:3! .:2',
          5: call('Bb3+D4'),
          6: 'F3+Bb3:3! .:2',
          7: call('Bb3+Eb4'),
          8: 'G3+Bb3:3! E3+B3:2!',
          9: call('D4+F4'),
          10: 'A3+D4:3! .:2',
          11: call('A4+C5'),
          12: 'F4+A4:3! .:2',
          13: call('D4+F4'),
          14: 'Bb3+Eb4:3! .:2',
          15: 'C4+A4:1/6! . C4+A4@92 . C4+A4@92 . C4+A4:0.75! .:0.25 C4+A4:0.75 .:0.25 C4+A4@92 . C4+A4@92 . C4+A4:0.5! .',
          16: 'B3+G#4:3! .:2',
        }),
        // The strings an octave over the horns.
        high: L('strings', 0.3, [
          'A4:5!',
          '-:2 F5:3',
          'Eb5:5!',
          '-:2 F5 Gb5:1',
          'D5:5!',
          '-:3 G5:2',
          'A5:2! G5:3',
          '-:1 Eb5:2 E5!',
          'D5:3! B5:2',
          'A5:5!',
          'F5:3! C#6:2',
          'C6:5!',
          'D6:3! C6:1 Bb5:0.75 .:0.25',
          'Bb5:3 G5:1 Eb5:0.75 .:0.25',
          'Eb5:1.75! .:0.25 Eb5:1.75 .:0.25 Eb5:1!',
          'E5:3! B4:2',
        ]),
        // Steel on steel, on its footfalls.
        clank: L('anvil', 0.5, "D5:1! .:2 D5:1! D5:1/2' D5'"),
        tamtam: S('tamtam', 0.4, { 1: 'E3:5!', 13: 'E3:5!' }),
        swell: S('swell', 0.3, { 8: '.:3 E4:2', 16: '.:2 E4:3' }),
        cymbal: S('cymbal', 0.3, { 9: 'E4:5!' }),
      },
      levels: stack(['pulse', 'stamp', 'drone'], ['ground', 'timpani', 'bass'], ['snare', 'horns', 'low', 'answer'], ['high', 'clank', 'tamtam', 'swell', 'cymbal']),
    },
    siegeTank(-3, [3, 2], {
      melodic: ['stamp', 'horns', 'low', 'answer', 'high'],
      drum: 'timpani',
      // The strings under the march, on the theme's first chords as they were before the composer
      // voiced the ground anew (he left this part as it was).
      ground: L('strings', 0.22, ['A2+E3+A3:5', '-:5', 'A2+F3+Bb3+D4:5', '-:5', 'A2+G3+Bb3+D4:5', '-:5', 'A2+G3+Bb3+Eb4:5', '-:3 A2+G#3+B3+E4:2']),
      parts: {
        // The alarm: bells ringing in octaves, the second bar thinner.
        'siegeTank.alarm': L('bells', 0.4, [
          'A4+A5+A6:1/3@110 . A3+A4+A5@110 . A4+A5+A6@110 . A3+A4+A5@110 . A4+A5+A6@110 . A3+A4+A5@110 . A4+A5+A6:0.25@110 . A3+A4+A5@110 .',
          'A4+A5:1/3@110 . A3+A4@110 . A4+A5@110 . A3+A4@110 . A4+A5@110 . A3+A4@110 . A4+A5:0.25@110 . A3+A4@110 .',
        ]),
      },
      stand: ['lastStand.drums', 'lastStand.fanfare', 'lastStand.fanfare.low', 'lastStand.answer'],
    }),
    lastStand(-3, [3, 2], {
      melodic: ['horns', 'low', 'answer', 'high'],
      // The trombones' octave is cut out of the stand (the composer).
      replaces: ['pulse', 'timpani', 'snare', 'answer', 'low'],
      parts: {
        'lastStand.gallop': L('legno', 0.8, "A1+A2:0.5! A1+A2:0.25' A1+A2' A1+A2:0.5 A1+A2:0.25' A1+A2' A1+A2:0.5 A1+A2:0.25' A1+A2' A1+A2:0.5! A1+A2:0.25' A1+A2' A1+A2:0.5 A1+A2:0.25' A1+A2'"),
        'lastStand.drums': L('timpani', 0.4, [
          ...times(2, drums('E2')),
          ...times(2, drums('Gb2')),
          ...times(2, drums('F2')),
          drums('Eb2'),
          'A2:1! Eb2 Eb2 A2! E2',
          ...times(5, drums('F2')),
          ...times(2, drums('Eb2')),
          drums('E2'),
        ]),
        'lastStand.fanfare': fanfare,
        'lastStand.fanfare.low': { voice: 'lowBrass', gain: 0.3, bars: transpose(fanfare.bars, -12) },
        // Trombones answering the trumpets' calls in triads.
        'lastStand.answer': S('lowBrass', 0.4, {
          3: call('Eb4+F4+B4'),
          4: 'B3+Eb4+Gb4:3! .:2',
          5: call('D4+F4+Bb4'),
          6: 'Bb3+D4+F4:3! .:2',
          7: '.:4 Eb4+G4+Bb4:1/6 . Eb4+A4+Bb4 . Eb4+G4+Bb4 .',
          8: 'Bb3+Eb4+G4:3! B3+E4:2!',
          9: call('F4+A4+D5'),
          10: 'D4+F4+A4:3! .:2',
          11: call('A4+C5+F5'),
          12: 'F4+A4+C5:3! .:2',
          13: call('F4+Bb4+D5'),
          14: 'Eb4+G4+Bb4:3! .:2',
          15: 'A4+C5:1/6! . A4+C5@92 . A4+C5@92 . A4+C5:0.75! .:0.25 A4+C5:0.75 .:0.25 A4+C5@92 . A4+D5@92 . A4+C5:0.5! .',
          16: 'G#4+B4:3! .:2',
        }),
      },
    }),
  );
})();

/** Each biome's piece. */
export const PIECES: Record<BiomeId, Piece> = {
  temperate: ADVANCE,
  arctic: WHITEOUT,
  industrial: FOUNDRY,
  desert: MIRAGE,
  wasteland: ASHES,
};

/** Every piece, with where it plays: each biome's, then the Monolith's, which a Pursuit plays whatever the biome. */
export const SCORES: readonly { piece: Piece; where: string }[] = [
  ...Object.entries(PIECES).map(([biome, piece]) => ({ piece, where: `the ${biome} biome` })),
  { piece: JUGGERNAUT, where: 'a Pursuit' },
];

/**
 * The piece a battle plays: the one asked for by its id (`?music=`, content/sound.ts `PIECE_IDS`), else the
 * Monolith's in a Pursuit, else the biome's own. Asked for `off`, the one it would have played (its heat gauge
 * reads that piece's themes; nothing is heard).
 */
export function battlePiece(asked: PieceId | 'off' | undefined, pursuit: boolean, biome: BiomeId): Piece {
  if (asked !== undefined && asked !== 'off') return SCORES.find((s) => s.piece.id === asked)!.piece;
  return pursuit ? JUGGERNAUT : PIECES[biome];
}

/** The stinger for the Monolith destroying itself: the score's one bright chord, the siege tank's (every piece has it). */
export const MONOLITH_DOWN = 'siegeTankDown';
