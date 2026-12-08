import type { ChassisId } from '../../content/chassis';
import type { Box } from './raster';

/**
 * The profile's drawing: where the shell sits and where each piece hangs when the machine is taken
 * apart, local to the profile's origin (front to the right). Pieces on top of the hull lift
 * straight up in two tiers (the guns high, the deck kit and what's drawn out of the hull low);
 * the near side's mounts drop below the hull and the far side's rise above it (an exploded
 * drawing's convention: toward you is down, away is up), with their sockets solid on the near
 * side and dashed where they're hidden; the treads drop below; the plow, the prow gun, the
 * sensors, and the fire control go forward; the trailer's modules lift off its bed in a
 * staggered fan. Nothing overlaps anything (tests/render/depotProfile.test.ts).
 */

export type Pt = readonly [number, number];

export interface Piece {
  /** Where the piece is drawn and clicked (a weapon's housing: its barrel runs on to the right). */
  box: Box;
  /** Where it goes: on the deck, the hull's side, the turret, or inside the hull. */
  socket: Box;
  /** The socket is out of sight (the far side, or inside the hull): drawn dashed. */
  hidden?: boolean;
  /** Its axis, from the piece to the socket. */
  axis: [Pt, Pt];
  /** Which way is out: a picked piece slides this way. */
  out: Pt;
  /** How far a picked piece slides (where there's little room, less). */
  slide?: number;
  /** A tag beside it. */
  tag?: { text: string; x: number; y: number; align: 'left' | 'center' | 'right' };
}

interface Layout {
  hull: Pt[];
  /** A plate per armor zone on the shell; the far side's are hidden, so they're lines drawn dashed. */
  armor: Record<'rear' | 'frontLeft' | 'left', Pt[]> & Record<'right' | 'frontRight', [Pt, Pt]>;
  /** The pieces, by part id (hardpoint slots, core components, add-ons). */
  pieces: Record<string, Piece>;
  /** The shell's panel seams (x), clear of its sockets, and its running light on the nose. */
  seams: number[];
  light: Pt;
  /** Where the treads' axes run up to the hull, clear of the near side's guns. */
  treadAxes: number[];
  /** The trailer: its bed's row, its belt's, and where its tow bar meets the hull. */
  trailer: { bedY: number; bedH: number; beltY: number; beltH: number; lower: number; upper: number; bay: number; hitch: number };
}

const up: Pt = [0, -1];
const down: Pt = [0, 1];
const fore: Pt = [1, 0];

const LAYOUTS: Record<ChassisId, Layout> = {
  class2: {
    hull: [
      [36, 118],
      [36, 104],
      [46, 94],
      [176, 94],
      [232, 106],
      [240, 112],
      [240, 118],
    ],
    armor: {
      rear: [
        [36, 118],
        [36, 104],
        [46, 94],
        [52, 94],
        [41, 105],
        [41, 118],
      ],
      frontLeft: [
        [176, 94],
        [232, 106],
        [240, 112],
        [240, 118],
        [236, 118],
        [236, 114],
        [230, 110],
        [174, 98],
      ],
      left: [
        [41, 114],
        [236, 114],
        [236, 118],
        [41, 118],
      ],
      right: [
        [44, 111],
        [170, 111],
      ],
      frontRight: [
        [178, 100],
        [226, 110],
      ],
    },
    pieces: {
      // The guns, high: the dorsal ring aft on its pillar, the turret forward of the middle with
      // its second gun over it and the coax pulled forward off its cheek.
      dorsalRing: { box: { x: 58, y: 36, w: 30, h: 14 }, socket: { x: 64, y: 92, w: 18, h: 3 }, axis: [[73, 57], [73, 91]], out: up },
      turret: { box: { x: 142, y: 40, w: 32, h: 16 }, socket: { x: 146, y: 92, w: 24, h: 3 }, axis: [[158, 57], [158, 91]], out: up },
      twinTurret: { box: { x: 146, y: 24, w: 26, h: 9 }, socket: { x: 149, y: 37, w: 20, h: 2 }, axis: [[159, 34], [159, 36]], out: up, slide: 3 },
      coax: { box: { x: 226, y: 50, w: 14, h: 7 }, socket: { x: 174, y: 51, w: 2, h: 5 }, axis: [[225, 53], [177, 53]], out: fore },
      // The deck kit and what's drawn out of the hull, low.
      reactor: {
        box: { x: 36, y: 62, w: 20, h: 22 },
        socket: { x: 40, y: 101, w: 16, h: 12 },
        hidden: true,
        axis: [[46, 85], [46, 100]],
        out: up,
        tag: { text: 'REACTOR', x: 33, y: 66, align: 'right' },
      },
      magazine: {
        box: { x: 78, y: 66, w: 14, h: 16 },
        socket: { x: 80, y: 101, w: 12, h: 11 },
        hidden: true,
        axis: [[85, 83], [85, 100]],
        out: up,
        tag: { text: 'MAG', x: 85, y: 58, align: 'center' },
      },
      spine: { box: { x: 96, y: 70, w: 16, h: 9 }, socket: { x: 97, y: 92, w: 14, h: 3 }, axis: [[104, 80], [104, 91]], out: up },
      flankR: {
        box: { x: 128, y: 74, w: 12, h: 7 },
        socket: { x: 129, y: 100, w: 10, h: 5 },
        hidden: true,
        axis: [[134, 82], [134, 99]],
        out: up,
        tag: { text: 'R', x: 134, y: 66, align: 'center' },
      },
      blowoutPanels: { box: { x: 162, y: 80, w: 14, h: 4 }, socket: { x: 162, y: 92, w: 14, h: 3 }, axis: [[169, 85], [169, 91]], out: up, slide: 3 },
      ecmSuite: { box: { x: 178, y: 62, w: 12, h: 14 }, socket: { x: 181, y: 92, w: 6, h: 3 }, axis: [[184, 77], [184, 91]], out: up },
      sponsonR: {
        box: { x: 192, y: 70, w: 16, h: 9 },
        socket: { x: 194, y: 102, w: 14, h: 5 },
        hidden: true,
        axis: [[200, 80], [200, 101]],
        out: up,
        tag: { text: 'RS', x: 200, y: 62, align: 'center' },
      },
      pd: { box: { x: 224, y: 70, w: 12, h: 8 }, socket: { x: 225, y: 98, w: 10, h: 3 }, axis: [[230, 79], [230, 97]], out: up },
      // Forward, beyond the nose.
      sensors: {
        box: { x: 256, y: 62, w: 14, h: 8 },
        socket: { x: 206, y: 97, w: 10, h: 3 },
        axis: [[255, 70], [217, 98]],
        out: [1, -1],
        slide: 3,
        tag: { text: 'SENSORS', x: 256, y: 53, align: 'left' },
      },
      fireControl: {
        box: { x: 256, y: 78, w: 16, h: 10 },
        socket: { x: 212, y: 105, w: 12, h: 7 },
        hidden: true,
        axis: [[255, 86], [225, 108]],
        out: [1, -1],
        slide: 3,
        tag: { text: 'FIRE CTL', x: 256, y: 91, align: 'left' },
      },
      prow: { box: { x: 256, y: 103, w: 16, h: 9 }, socket: { x: 237, y: 105, w: 3, h: 6 }, axis: [[255, 108], [241, 108]], out: fore },
      ramPlow: { box: { x: 264, y: 116, w: 28, h: 44 }, socket: { x: 238, y: 113, w: 2, h: 5 }, axis: [[263, 117], [241, 116]], out: fore, slide: 2 },
      // The near side's mounts, dropped below the hull.
      flankL: {
        box: { x: 128, y: 122, w: 12, h: 7 },
        socket: { x: 128, y: 107, w: 12, h: 5 },
        axis: [[134, 121], [134, 113]],
        out: down,
        slide: 2,
        tag: { text: 'L', x: 125, y: 122, align: 'right' },
      },
      sponsonL: {
        box: { x: 188, y: 122, w: 16, h: 8 },
        socket: { x: 189, y: 107, w: 14, h: 5 },
        axis: [[196, 121], [196, 113]],
        out: down,
        slide: 2,
        tag: { text: 'LS', x: 185, y: 122, align: 'right' },
      },
      // The running gear, dropped below.
      treads: { box: { x: 40, y: 132, w: 196, h: 14 }, socket: { x: 40, y: 118, w: 196, h: 1 }, axis: [[0, 0], [0, 0]], out: down, slide: 2 },
      outerTreads: { box: { x: 48, y: 150, w: 180, h: 14 }, socket: { x: 48, y: 146, w: 180, h: 1 }, axis: [[0, 0], [0, 0]], out: down, slide: 2 },
    },
    seams: [66, 112, 160],
    light: [233, 109],
    treadAxes: [60, 100, 168, 228],
    trailer: { bedY: 104, bedH: 8, beltY: 132, beltH: 14, lower: 78, upper: 52, bay: 20, hitch: 36 },
  },
};

export function layoutOf(chassis: ChassisId): Layout {
  return LAYOUTS[chassis];
}

/** Bay centers along the trailer's bed, front (right) first: spread to keep a staggered fan clear. */
const BAY_CENTERS: Record<number, number[]> = { 1: [-8], 2: [-6, -30], 3: [-4, -19, -34], 4: [0, -15, -30, -44] };

/**
 * The trailer laid out for `n` bays: its bed with a socket per bay, its belt dropped below, and each
 * module lifted off its socket, the front one low and the next high in turn, so every axis runs
 * clear down a gap.
 */
export function trailerLayout(T: Layout['trailer'], n: number): { bed: Box; belt: Box; bays: { box: Box; socket: Box; axis: [Pt, Pt] }[] } {
  const centers = BAY_CENTERS[n] ?? BAY_CENTERS[4]!;
  const left = Math.min(...centers) - 10;
  const right = Math.max(...centers) + 10;
  const bed = { x: left, y: T.bedY, w: right - left, h: T.bedH };
  const belt = { x: left + 2, y: T.beltY, w: right - left - 4, h: T.beltH };
  const stagger = n > 2;
  const bays = centers.map((c, i) => {
    const y = stagger && i % 2 === 1 ? T.upper : T.lower;
    return {
      box: { x: c - T.bay / 2, y, w: T.bay, h: T.bay },
      socket: { x: c - 7, y: T.bedY - 2, w: 14, h: 3 },
      axis: [[c, y + T.bay + 1], [c, T.bedY - 3]] as [Pt, Pt],
    };
  });
  return { bed, belt, bays };
}
