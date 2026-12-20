// Taking from a flame (SPEC 9.7): one rule for anything that takes light from a flame, a wick's draw and a creature
// that eats flame alike. What can be taken is the light of a flame falling on the taker where they stand, by the
// sim's own light: each burning flame's direct light on that tile (none through rock, none from a lantern shut dark,
// from a slit only in its beam; never the bounce, so nothing round a corner), by how the flame is held (content/draw.ts
// `REACH`). Glow-worms, the day, and the light the crystal holds are not flame. A take shrinks each flame by what was
// taken from it and spends its life; one shrunk past what it can bear goes out, keeping the life it has. A flame
// comes back in `tickFlames` (sim/flames.ts). Numbers: content/draw.ts.

import { addDirect } from '@html-games/light';
import { DRAW, REACH } from '../content/draw.ts';
import { creatureOf } from './creatures.ts';
import { lightGrid } from './deep/light.ts';
import { out } from './flames.ts';
import { type Flame, flameGives, flames } from './light.ts';
import type { GameState } from './state.ts';

/** What a take got: `took` in the units of `drawable` (light), and from each flame its part, and whether that put it out. */
export interface Took {
  took: number;
  from: { item: number; took: number; out: boolean }[];
}

/** Each burning flame whose light can be taken at (x, y), with how much of it, in item order. */
function inReach(s: GameState, x: number, y: number): { flame: Flame; light: number }[] {
  const l = s.level;
  const grid = lightGrid(l);
  const found: { flame: Flame; light: number }[] = [];
  for (const flame of flames(s)) {
    const into = new Int32Array(l.w * l.h);
    addDirect(grid, flame, into);
    const how = flame.at.on === 'hand' ? flame.trim.height : flame.at.on === 'hook' ? 'hook' : 'floor';
    const light = Math.floor((into[y * l.w + x]! * REACH[how]) / 100);
    if (light > 0) found.push({ flame, light });
  }
  return found;
}

/** The flame light falling on that tile now that could be taken there (light units, as the field's). */
export function drawable(s: GameState, x: number, y: number): number {
  let n = 0;
  for (const f of inReach(s, x, y)) n += f.light;
  return n;
}

/**
 * Take `share` percent of each flame's light falling on (x, y), each flame giving in its share; `by` is the taker's
 * body. A flame shrinks by what was taken of it, as a percent of what it gives at full (at least a point: nothing is
 * taken without the flame showing it), and loses `DRAW.life` of burning a point. Shrunk past `DRAW.bears` it goes
 * out: drawn out by a person, eaten by a creature.
 */
export function takeFrom(s: GameState, x: number, y: number, share: number, by: number): Took {
  const got: Took = { took: 0, from: [] };
  for (const { flame, light } of inReach(s, x, y)) {
    const took = Math.floor((light * share) / 100);
    if (took <= 0) continue;
    const it = s.items[flame.item]!;
    const full = flameGives(flame.kind, flame.at.on as 'hand' | 'hook' | 'floor', flame.trim, flame.gutter, 1, 0).power;
    const points = Math.max(1, Math.floor((took * 200 + full) / (full * 2)));
    it.shrunk = Math.min(100, flame.shrunk + points);
    it.taken = s.turn;
    it.life = Math.max(0, (it.life ?? 0) - points * DRAW.life);
    const gone = it.shrunk > DRAW.bears;
    if (gone) out(s, it, creatureOf(s, by) ? 'eaten' : 'drawn');
    got.took += took;
    got.from.push({ item: it.id, took, out: gone });
  }
  return got;
}
