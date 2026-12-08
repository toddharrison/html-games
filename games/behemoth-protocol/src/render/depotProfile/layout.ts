import type { Box } from './raster';

/**
 * The profile's drawing: where the shell sits and where each piece hangs when the machine is taken
 * apart, local to the profile's origin (front to the right). Each hull's layout is in its art
 * (render/hulls/<hull>.ts, `HullArt.profile.layout`); this file is their shape, and the trailer's
 * row. On the Class II, pieces on top of the hull lift straight up in two tiers (the guns high, the deck kit and what's drawn out of the hull low);
 * the near side's mounts drop below the hull and the far side's rise above it (an exploded
 * drawing's convention: toward you is down, away is up), with their sockets solid on the near
 * side and dashed where they're hidden; the treads drop below; the plow, the prow gun, the
 * sensors, and the fire control go forward; the trailer's modules lift off its bed in a
 * staggered fan. Nothing overlaps anything (tests/render/depotProfile.test.ts).
 */

export type Pt = readonly [number, number];

/** The directions a mount's axis points in the profile (up the screen, down it, toward the bow). */
export const up: Pt = [0, -1];
export const down: Pt = [0, 1];
export const fore: Pt = [1, 0];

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

export interface Layout {
  hull: Pt[];
  /** A plate per armor zone on the shell; the far side's are hidden, so they're lines drawn dashed. */
  armor: Record<'rear' | 'frontLeft' | 'left', Pt[]> & Record<'right' | 'frontRight', [Pt, Pt]>;
  /**
   * The pieces, by part id (hardpoint slots, core components, add-ons, deck bays `deck<i>`, and any
   * piece the hull draws itself). A deck bay's piece is drawn as its module (or an empty bay) unless
   * the hull draws it itself.
   */
  pieces: Record<string, Piece>;
  /** The shell's panel seams (x), clear of its sockets, and its running light on the nose. */
  seams: number[];
  light: Pt;
  /** Where the treads' axes run up to the hull, clear of the near side's guns. */
  treadAxes: number[];
  /** The trailer: its bed's row, its belt's, and where its tow bar meets the hull. */
  trailer: { bedY: number; bedH: number; beltY: number; beltH: number; lower: number; upper: number; bay: number; hitch: number };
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
