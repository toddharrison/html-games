import type { Tile } from '../../sim/terrain';
import { dryWreck, type Around } from './tileFrames';

/**
 * A city's overpass, piece by piece (SPEC §4.6 "Bridges that fall in a city", part 3;
 * docs/features/03-city.md "An overpass, drawn"): which picture of the look's overpass sheet each of
 * its tiles lays, worked out from the tiles alone, as the terrain view, the tests, and the contact
 * sheets' script all ask it. Pure and Phaser-free. The pictures are render/lit/terrain/overpass.ts's.
 *
 * An overpass is three columns of a district's main road across the field: a carriageway (`lo`, the
 * one the hull meets first, down the screen), the median (`mid`), and a carriageway (`hi`). In each
 * column its deck spans the boulevard's road rows (`overpass`, or once fallen `road` with `sunk`
 * 'overpass'), and a ramp of three rows rises to it on either side (`overpassRamp`), the west ramp
 * (`w`, toward lower rows, left on the screen) and the east one (`e`). The deck's rows follow the
 * boulevard column by column, so one column's ramps and deck can sit a row off its neighbour's: each
 * column rises on its own, and where its road stands higher than its neighbour's at their shared
 * edge a low wall drops to the lower one (`OvColumn.deck`, the offsets in a frame's name).
 *
 * The deck's end tile (its row at the boulevard's curb) holds the abutment over its pavement strip,
 * so the deck lands on solid ground at the curb whatever is left of the ramp beside it, and a span
 * that falls leaves the abutment standing with its broken end there, the panels lying inside the
 * curbs. The deck itself is drawn over the units under it (`OvLay.over`, the terrain view's deck
 * depth), the boulevard's own road at the tile's place beneath (its frame on the tile sheet).
 */

/**
 * An overpass's deck: over every part of the enemy's ground units under it (3 to 3.25) and the street
 * posts (3.5); under the fire smoke (4.19), the trailer (4.5), the hull (5), and everything aloft.
 * The light stands what is drawn under it in its open air and what is drawn over it on top
 * (render/light/pilot.ts, `'over'`; the terrain view draws it here, `OvLay.over`).
 */
export const DECK_DEPTH = 3.6;

/** Which of the overpass's three columns: the carriageway down the screen, the median, the carriageway up it. */
export type OvRole = 'lo' | 'mid' | 'hi';
/** Which side of the deck a ramp or a deck's end is on: toward lower rows (`w`, left on the screen) or higher (`e`). */
export type OvSide = 'w' | 'e';
/** How many rows each ramp is (`TERRAIN_GEN.city.overpass.ramp`, as the tiles show it: the pictures rise over this many). */
export const RAMP_ROWS = 3;

/** A column of an overpass: which of its three it is, and the rows its deck spans (first and last). */
export interface OvColumn {
  role: OvRole;
  deck: readonly [number, number];
}

/** Whether a tile is an overpass's deck, standing or fallen. */
const deckTile = (t: Tile | undefined): boolean => t?.mat === 'overpass' || t?.sunk === 'overpass';
/** Whether a tile is an overpass's: its deck, standing or fallen, or a ramp in any state. */
const ofOverpass = (t: Tile | undefined): boolean => deckTile(t) || t?.mat === 'overpassRamp';
/** Whether a ramp tile still stands (not shot down or plowed to rubble). */
const standing = (t: Tile | undefined): boolean => t?.mat === 'overpassRamp' && (t.state === 'intact' || t.state === 'damaged');

/**
 * A memo of the overpass's columns over a terrain (`tile`, `rows` tiles across): the column's
 * `OvColumn`, or null where it is no overpass's, or undefined where it (or a column beside it) is not
 * made yet. An overpass's tiles never stop being its own (a deck that falls stays its road with the
 * span in it, a ramp knocked down stays a ramp's rubble), so what is known is kept.
 */
export function overpassColumns(tile: (col: number, row: number) => Tile | undefined, rows: number): (col: number) => OvColumn | null | undefined {
  const deck = new Map<number, readonly [number, number] | null>();
  const known = new Map<number, OvColumn | null>();
  const deckOf = (col: number): readonly [number, number] | null | undefined => {
    if (deck.has(col)) return deck.get(col);
    if (!tile(col, 0)) return undefined;
    let [a, b, any] = [rows, -1, false];
    for (let row = 0; row < rows; row++) {
      const t = tile(col, row);
      any ||= ofOverpass(t);
      if (deckTile(t)) [a, b] = [Math.min(a, row), Math.max(b, row)];
    }
    const v = any && b >= 0 ? ([a, b] as const) : null;
    deck.set(col, v);
    return v;
  };
  return (col) => {
    const had = known.get(col);
    if (had !== undefined) return had;
    const here = deckOf(col);
    if (here === undefined) return undefined;
    if (!here) {
      known.set(col, null);
      return null;
    }
    const [below, above] = [deckOf(col - 1), deckOf(col + 1)];
    if (below === undefined || above === undefined) return undefined;
    const out: OvColumn = { role: !below ? 'lo' : !above ? 'hi' : 'mid', deck: here };
    known.set(col, out);
    return out;
  };
}

/**
 * How a column's road stands beside its neighbour's at one of its two inner edges, by how many rows
 * the neighbour's rise is ahead of its own (-1: a row behind, so lower; 1: a row ahead, so higher;
 * 0: level with it), or `x` where that edge is the overpass's outer side. Low edge first (toward the
 * column below), then high.
 */
export type OvOffsets = `${'x' | '-' | '0' | '+'}${'x' | '-' | '0' | '+'}`;

/** The offsets each role can have: an outer edge is `x`. */
export function offsetsOf(role: OvRole): OvOffsets[] {
  const ks = ['-', '0', '+'] as const;
  if (role === 'lo') return ks.map((k) => `x${k}` as OvOffsets);
  if (role === 'hi') return ks.map((k) => `${k}x` as OvOffsets);
  return ks.flatMap((a) => ks.map((b) => `${a}${b}` as OvOffsets));
}

/** The kinds of fallen panels an overpass leaves (`frameName.dryWreck`): section 1's slabs, by the tile's variant. */
export const OV_WRECK = 'slab';

/** The frames of the look's overpass sheet (render/lit/terrain/overpass.ts `overpassSheet`), and their names. */
export const ovFrame = {
  /** The deck over the boulevard, away from its ends: whole (`v` 0, 1) or damaged, holed through (`d0` to `d3`). */
  deck: (role: OvRole, s: string) => `ov.deck.${role}.${s}`,
  /** The deck's end at a curb, the abutment under its pavement strip: whole (`i`) or damaged (`d0`, `d1`); a low wall along an inner edge where the neighbour's ramp beside it is lower. */
  end: (role: OvRole, side: OvSide, k: OvOffsets, s: string) => `ov.end.${role}.${side}.${k}.${s}`,
  /** A ramp tile, `p` rows up from the street (0 the foot), standing: whole (`i`) or damaged (`d`); a low wall along an inner edge where it stands over its neighbour. */
  ramp: (role: OvRole, side: OvSide, p: number, k: OvOffsets, s: 'i' | 'd') => `ov.ramp.${role}.${side}.${p}.${k}.${s}`,
  /**
   * A ramp shot down (`x`) or plowed and crushed (`f`): broken embankment and rubble, heaped up
   * against what still stands beside it along the row (`foot`: the ramp tile toward the street;
   * `deck`: the one toward the deck, or the deck's abutment), so no road ends in the air.
   */
  rubble: (role: OvRole, side: OvSide, p: number, s: 'x' | 'f', foot: boolean, deck: boolean) => `ov.rubble.${role}.${side}.${p}.${s}.${foot ? 1 : 0}${deck ? 1 : 0}`,
  /** A fallen span at the deck's end: the panels (`dry` their frame on the wrecks' sheet) kept inside the curb, the abutment standing with its broken end. */
  fall: (role: OvRole, side: OvSide, dry: string) => `ov.fall.${role}.${side}.${dry}`,
};

/** What a tile of an overpass lays (`ovLay`). */
export interface OvLay {
  /** Its own picture in place of its frame on the tile sheet (a ramp); null: its frame there (the deck's: the boulevard's road under it). */
  tile: string | null;
  /** The deck's picture over it, drawn over the units under the deck and under the hull (the terrain view's deck depth); null: none. */
  over: string | null;
  /** What lies on it in place of anything else: a fallen span's panels, kept inside the curb with the abutment at the deck's end (the overpass sheet), else as anywhere (`dryWreck`, the wrecks' sheet). */
  wreck: string | null;
  /** Whether `wreck` stands on the ground (the abutment's broken end with it) rather than lying on it as the panels do. */
  stands: boolean;
}

/**
 * What a tile in an overpass's column lays (`column`: `overpassColumns`), or null for a tile that lays
 * what it always has (none of the overpass's, or a column not known yet). `a` places it.
 */
export function ovLay(t: Tile, a: Around, column: (col: number) => OvColumn | null | undefined): OvLay | null {
  if (!ofOverpass(t)) return null;
  const k = column(a.col);
  if (!k) return null;
  const [d0, d1] = k.deck;
  const side: OvSide = a.row <= (d0 + d1) / 2 ? 'w' : 'e';
  // How many rows past the outer end of its own ramp's foot a row is, counted toward the deck: 0 the foot, RAMP_ROWS the deck's end.
  const place = (deck: readonly [number, number], row: number) => (side === 'w' ? row - (deck[0] - RAMP_ROWS) : deck[1] + RAMP_ROWS - row);
  const p = place(k.deck, a.row);
  // Each inner edge's neighbour: how many rows its rise is ahead of this column's (-1, 0, 1), or `x` on the outer side.
  const edge = (dc: number): 'x' | '-' | '0' | '+' => {
    const n = column(a.col + dc);
    if (!n) return 'x';
    const ahead = Math.max(-1, Math.min(1, place(n.deck, a.row) - p));
    return ahead < 0 ? '-' : ahead > 0 ? '+' : '0';
  };
  const offsets = `${edge(-1)}${edge(1)}` as OvOffsets;
  const v = t.variant;
  if (t.mat === 'overpass') {
    const damaged = t.state === 'damaged';
    const end = a.row === d0 || a.row === d1;
    if (!end) return { tile: null, over: ovFrame.deck(k.role, damaged ? `d${v & 3}` : `${v & 1}`), wreck: null, stands: false };
    // At the deck's end a neighbour's ramp a row ahead is deck here too, level with it: only one a row behind is lower.
    const lower = offsets.replace(/\+/g, '0') as OvOffsets;
    return { tile: null, over: ovFrame.end(k.role, side, lower, damaged ? `d${v & 1}` : 'i'), wreck: null, stands: false };
  }
  if (t.mat === 'overpassRamp') {
    if (standing(t)) return { tile: ovFrame.ramp(k.role, side, p, offsets, t.state === 'damaged' ? 'd' : 'i'), over: null, wreck: null, stands: false };
    const out = side === 'w' ? -1 : 1;
    const foot = p > 0 && standing(a.tile(a.col, a.row + out));
    const deck = p === RAMP_ROWS - 1 || standing(a.tile(a.col, a.row - out));
    return { tile: ovFrame.rubble(k.role, side, p, t.state === 'destroyed' ? 'x' : 'f', foot, deck), over: null, wreck: null, stands: false };
  }
  // A fallen span: at the deck's end the panels kept inside the curb and the abutment's broken end; elsewhere the panels as anywhere.
  const dry = dryWreck(t);
  if ((a.row === d0 || a.row === d1) && dry) return { tile: null, over: null, wreck: ovFrame.fall(k.role, side, dry), stands: true };
  return { tile: null, over: null, wreck: dry, stands: false };
}
