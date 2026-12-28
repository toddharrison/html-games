import type { Tile } from '../../sim/terrain';
import { dryWreck, tileFrame, type Around } from './tileFrames';

/**
 * A city's rail cutting, piece by piece (SPEC §4.6 "Bridges that fall in a city", part 2;
 * docs/features/03-city.md "Rail cuttings, drawn"): which picture of the look's cutting sheet each of
 * its tiles lays, worked out from the tiles alone, as the terrain view, the tests, and the contact
 * sheets' script all ask it. Pure and Phaser-free. The pictures are render/lit/terrain/cutting.ts's.
 *
 * A cutting runs across the field, a band of columns from one side of the field to the other: a
 * column is the cutting's if it holds its floor (`cutting`) or a bridge over it. The band's columns
 * are its shoulders (bare floor at its outer edges), its tracks (floor with the line's rails), and
 * the gravel between two tracks; its outer columns (`edge`) have its walls along their outer side,
 * inside the cutting's own tiles, since the sim's drop is the tile line and the street beside is left
 * as it is. A cutting at a district's end has no shoulder on that side: its outer column is a track,
 * and its wall is drawn narrower there, clear of the rail. Anything else in a cutting's column is
 * its level crossing: the crossing's road and rail keep their own pictures (the painted ground under
 * them is the floor's, and a ramp in the band's outer columns, a shoulder's or a track's at a
 * district's end: render/views/ground.ts), and the outer tiles beside a ramp have a wall along that
 * side too.
 */

/** Which side of the band a wall is on: its outer edge down the screen (`lo`, toward lower columns) or up it (`hi`). */
export type CutEdge = 'lo' | 'hi';
/** What a column of the cutting's floor is: a shoulder beside the line, a track, or the gravel between two tracks. */
export type CutKind = 'shoulder' | 'track' | 'gravel';
/** Kinds of bridge that cross a cutting, by the wreck they leave (`WreckKind`): a light road bridge's deck, a girder road bridge's slab. */
export const CUT_WRECKS = ['deck', 'slab'] as const;

/** A column of a cutting: what its floor is, and the side its wall is on if it is one of the band's outer columns. */
export interface CutColumn {
  kind: CutKind;
  edge: CutEdge | null;
}

/** Whether a tile is a cutting's own: its floor, or a bridge over it. */
const ofCut = (t: Tile | undefined): boolean => t?.mat === 'cutting' || t?.under === 'cutting';
/** Whether a tile is a deck over a cutting. */
const deckOver = (t: Tile): boolean => (t.mat === 'bridge' || t.mat === 'lightBridge') && t.under === 'cutting';

/**
 * A memo of the cutting's columns over a terrain (`tile`, `rows` tiles across): the column's
 * `CutColumn`, or null where it is no cutting's, or undefined where it (or a column beside it) is
 * not made yet. A cutting's tiles never stop being its own (its floor has nothing to crush or scar,
 * and a span that falls leaves floor), so what is known is kept.
 */
export function cuttingColumns(tile: (col: number, row: number) => Tile | undefined, rows: number): (col: number) => CutColumn | null | undefined {
  const cut = new Map<number, boolean>();
  const known = new Map<number, CutColumn | null>();
  const isCut = (col: number): boolean | undefined => {
    let v = cut.get(col);
    if (v !== undefined) return v;
    if (!tile(col, 0)) return undefined;
    v = false;
    for (let row = 0; row < rows && !v; row++) v = ofCut(tile(col, row));
    cut.set(col, v);
    return v;
  };
  return (col) => {
    const had = known.get(col);
    if (had !== undefined) return had;
    const here = isCut(col);
    if (here === undefined) return undefined;
    if (!here) {
      known.set(col, null);
      return null;
    }
    const [below, above] = [isCut(col - 1), isCut(col + 1)];
    if (below === undefined || above === undefined) return undefined;
    let track = false;
    for (let row = 0; row < rows && !track; row++) track = tile(col, row)?.art?.kind === 'rail';
    const edge: CutEdge | null = !below ? 'lo' : !above ? 'hi' : null;
    const out: CutColumn = { kind: track ? 'track' : edge ? 'shoulder' : 'gravel', edge };
    known.set(col, out);
    return out;
  };
}

/** The frames of the look's cutting sheet (render/lit/terrain/cutting.ts `cuttingSheet`), and their names. */
export const cutFrame = {
  /** A column's floor with no wall: under a deck, and the middle of the band. */
  floor: (kind: CutKind, v: number) => `cut.floor.${kind}.${v}`,
  /**
   * An outer column's floor with its wall along its outer side: its coping a low parapet over the
   * street (`abut` false), or flush with the street where a span stood and fell (`abut`); and beside
   * the crossing's ramp, a wall along that side too (`sides`: 1 left, 2 right).
   */
  wall: (kind: CutKind, edge: CutEdge, abut: boolean, sides: number, v: number) => `cut.wall.${kind}.${edge}.${abut ? 'a' : 'w'}.${sides}.${v}`,
  /** A deck's end over an outer column (`deck` its frame on the tile sheet, `frameName.bridge`): coming down to the street at the coping, solid over the wall. */
  end: (edge: CutEdge, deck: string) => `cut.end.${edge}.${deck}`,
  /** A fallen span's wreck on an outer column (`dry` its frame, `frameName.dryWreck`), kept off the wall. */
  wreck: (kind: CutKind, edge: CutEdge, dry: string) => `cut.wreck.${kind}.${edge}.${dry}`,
};

/** What a tile of a cutting lays from the cutting sheet (`cutLay`). */
export interface CutLay {
  /** Its own picture, in place of its frame on the tile sheet; null: its frame there (a deck in the span's middle). */
  tile: string | null;
  /** A floor laid under its picture, seen through a deck's holes and under its rail: under a deck. */
  under: string | null;
  /** What lies over it in place of anything else: a fallen span's wreck, kept off the wall on an outer column (the cutting sheet), else as anywhere (`dryWreck`, the wrecks' sheet). */
  over: string | null;
}

/**
 * What a tile in a cutting's column lays (`column`: `cuttingColumns`), or null for a tile that lays
 * what it always has (none of a cutting's, or its level crossing's road and rail, or a column not
 * known yet). `a` places it: a deck's frame is the span's edges (`tileFrame`), and a shoulder looks
 * at the tiles beside it for the crossing's ramp.
 */
export function cutLay(t: Tile, a: Around, column: (col: number) => CutColumn | null | undefined): CutLay | null {
  if (!ofCut(t)) return null;
  const k = column(a.col);
  if (!k) return null;
  const v = t.variant & 1;
  if (deckOver(t)) return { tile: k.edge ? cutFrame.end(k.edge, tileFrame(t, 0, a)) : null, under: cutFrame.floor(k.kind, v), over: null };
  const dry = dryWreck(t);
  if (!k.edge) return { tile: cutFrame.floor(k.kind, v), under: null, over: dry };
  // The crossing's ramp beside it: a tile of its column that is neither floor nor a bridge over it.
  const ramp = (row: number) => {
    const n = a.tile(a.col, row);
    return !!n && !ofCut(n);
  };
  const sides = (ramp(a.row - 1) ? 1 : 0) | (ramp(a.row + 1) ? 2 : 0);
  return { tile: cutFrame.wall(k.kind, k.edge, !!t.sunk, sides, v), under: null, over: dry && cutFrame.wreck(k.kind, k.edge, dry) };
}
