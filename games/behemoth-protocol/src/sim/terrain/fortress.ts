import { DIRECTIVE, TERRAIN_GEN } from '../../content/tuning';
import { Rng } from '../rng';
import { gates, inRanges } from './draws';
import type { Defense, Feature } from './features';
import type { FortressSpec } from './recipe';

/** A Breach fortress (SPEC §4.4): its wall, gates, gun positions, and command post pad. */

/** A fortress as generated: its wall column, gates, and the rows of each armed position. */
export interface FortressPlan {
  col: number;
  gates: [number, number][];
  /** [first, end) rows of each gap in the wall that holds a gun. */
  embrasures: [number, number][];
  /** The command post's pad: its first column and [first, end) rows; null without one. */
  keep: { col: number; rows: [number, number] } | null;
}

/**
 * Whether a cell is one of a Breach fortress's armed positions: the pit a gun stands in. Rock never
 * claims it (a gun on a rock tile couldn't be hit by anything fired straight), though it may stand
 * all round it: such a position gets a gun that lobs (`MODES.breach.fortress.howitzer`).
 */
export function inEmbrasure(f: Feature, col: number, row: number): boolean {
  return f.kind === 'fort' && !!f.embrasures && col === f.col && inRanges(f.embrasures, row);
}

/** Whether a cell is on a fortress's command post pad (Decapitation, SPEC §3). */
export function inKeep(f: Defense, col: number, row: number): boolean {
  const k = f.keep;
  return !!k && col >= k.col && col < k.col + DIRECTIVE.keep.cols && row >= k.rows[0] && row < k.rows[1];
}

/**
 * A Breach fortress (SPEC §4.4): a fortified line like any other (wall, gates, bunkers behind, a trap
 * belt in front), whose wall also holds `guns` armed positions, each in a two-row gap of its own;
 * a gate may open right beside a gun, which then covers it.
 */
export function fortressFeature(r: Rng, id: number, spec: FortressSpec, rows: number): Defense {
  const f = TERRAIN_GEN.fortLine;
  // The wall is laid out across the field as a sequence of guns (two rows each) and gates, with
  // stretches of wall between. Gates narrow, then guns drop, only if the field is too narrow for all of them.
  const widths = Array.from({ length: spec.gates }, () => r.int(spec.gateWidth[0], spec.gateWidth[1]));
  let guns = spec.guns;
  const used = () => 2 * guns + widths.reduce((a, b) => a + b, 0);
  while (used() > rows - 2 && widths.some((w) => w > 3)) widths[widths.indexOf(Math.max(...widths))]!--;
  while (used() > rows - 2 && guns > 1) guns--;
  // Each gate goes in its own slot between guns (or at an end).
  const slots = new Set<number>();
  while (slots.size < Math.min(widths.length, guns + 1)) slots.add(r.int(0, guns));
  const items: { gate: boolean; len: number }[] = [];
  let g = 0;
  for (let slot = 0; slot <= guns; slot++) {
    if (slots.has(slot)) items.push({ gate: true, len: widths[g++]! });
    if (slot < guns) items.push({ gate: false, len: 2 });
  }
  // The rows left over are wall, cut into a stretch before each item and one after the last.
  const spare = rows - items.reduce((a, it) => a + it.len, 0);
  const cuts = Array.from({ length: items.length }, () => r.int(0, spare)).sort((a, b) => a - b);
  const wallGates: [number, number][] = [];
  const embrasures: [number, number][] = [];
  let row = 0;
  items.forEach((it, i) => {
    row += cuts[i]! - (cuts[i - 1] ?? 0);
    (it.gate ? wallGates : embrasures).push([row, row + it.len]);
    row += it.len;
  });
  const trapGates = gates(r, r.int(f.gates[0], f.gates[1]), f.gateWidth, 0, rows);
  const bunkers: number[] = [];
  const nb = r.int(f.bunkers[0], f.bunkers[1]);
  for (let i = 0; i < nb; i++) bunkers.push(r.int(1, rows - 2));
  return { kind: 'fort', id, col: spec.col, rows: [0, rows], gates: wallGates, trapGates, bunkers, embrasures };
}
