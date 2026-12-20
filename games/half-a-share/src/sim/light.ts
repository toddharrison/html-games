// The light this turn (SPEC 9.1, 13.7): every lit flame, in a hand, on a hook, or on the floor, the light the crystal
// holds, and the level's own glows, through the light package's field. Worked out from the state, never kept in it.
// What a flame gives follows from its kind, where it is, how it is held and trimmed, how far into its last stretch
// it is (content/flames.ts), and how far a take has shrunk it (sim/draw.ts); each flame is its own source. The
// creatures' and the cast's own lights join them (sim/creatures.ts, sim/cast.ts).

import { type Beam, lightField, type LightField, type LightSource, visibleFrom } from '@html-games/light';
import { DRAW } from '../content/draw.ts';
import { BURN, FLOOR, FUEL, GUTTER, HEIGHT, HOOD, HOOK, type Shade, SLIT, WICK } from '../content/flames.ts';
import { FLAMES, GLOWS, SEE } from '../content/light.ts';
import { ITEMS } from '../content/items.ts';
import { KINDS } from '../content/deep.ts';
import { SEEING } from '../content/party.ts';
import type { Body, Item, Trim, Where } from './body.ts';
import { castLights } from './cast.ts';
import { creatureLights } from './creatures.ts';
import { glowSources, lightGrid } from './deep/light.ts';
import { type Draught, draughtAt } from './draught.ts';
import type { GameState } from './state.ts';

export type FlameName = 'torch' | 'lantern' | 'candle';

/** A flame burning this turn: the source it gives the field, and how it is, for the page and the rules. */
export interface Flame extends LightSource {
  item: number;
  kind: FlameName;
  at: Where;
  trim: Trim;
  /** How far into its last stretch: 0 not yet, to 100 at its very end. */
  gutter: number;
  /** How far it is shrunk now by what was taken from it (SPEC 9.7): 0 to 100. Its `power` and `radius` have it in them. */
  shrunk: number;
  /** The draught where it is, and whether it is out of it (a lantern's glass, or set down). */
  draught: Draught;
  sheltered: boolean;
}

/** The flame an item is when lit, or null. */
export function flameOf(it: Item): FlameName | null {
  return (ITEMS[it.kind] as { flame?: FlameName }).flame ?? null;
}

/** Fuel (in `BURN` units) over which a flame of this kind gutters: its last stretch. */
export function stretchOf(kind: FlameName): number {
  return Math.floor((FUEL[kind] * BURN * GUTTER.share) / 100);
}

/** How far a flame with this much life left is into its last stretch: 0 to 100. */
export function gutterOf(kind: FlameName, life: number): number {
  const st = stretchOf(kind);
  return life >= st ? 0 : Math.floor(((st - Math.max(0, life)) * 100) / st);
}

/**
 * The light a flame gives, before shadows: by its kind (`FLAMES`), where it is (held at its height, on the hook, or
 * set down), a lantern's hood and wick, its last stretch, and how far it is `shrunk` by a take (its power less that
 * percent, its reach coming in toward `DRAW.radius`). A slit is a beam the way (fx, fy).
 */
export function flameGives(kind: FlameName, on: 'hand' | 'hook' | 'floor', trim: Trim, gutter: number, fx: number, fy: number, shrunk = 0): { power: number; radius: number; beam?: Beam } {
  let power: number = FLAMES[kind].power;
  let radius: number = FLAMES[kind].radius;
  const shade = (k: Shade) => {
    power = Math.floor((power * k.power) / 100);
    radius = Math.floor((radius * k.radius) / 100);
  };
  shade(on === 'hand' ? HEIGHT[trim.height] : on === 'hook' ? HOOK : FLOOR);
  if (kind === 'lantern') {
    shade(WICK[trim.wick]);
    shade(HOOD[trim.hood]);
  }
  shade({ power: 100 - Math.floor((gutter * (100 - GUTTER.power)) / 100), radius: 100 - Math.floor((gutter * (100 - GUTTER.radius)) / 100) });
  if (shrunk > 0) shade({ power: 100 - shrunk, radius: 100 - Math.floor((shrunk * (100 - DRAW.radius)) / 100) });
  if (power <= 0) return { power: 0, radius: 0 };
  radius = Math.max(1, radius);
  if (kind === 'lantern' && trim.hood === 'slit') return { power, radius, beam: { dx: fx === 0 && fy === 0 ? 1 : fx, dy: fy, ...SLIT } };
  return { power, radius };
}

/** Every flame burning, wherever it is (a held or hooked one where its holder stands), with what it gives. */
export function flames(s: GameState): Flame[] {
  const out: Flame[] = [];
  for (const it of s.items) {
    const kind = flameOf(it);
    if (!it.lit || !kind || !it.trim) continue;
    if (it.at.on === 'belt' || it.at.on === 'pack') continue;
    const holder = it.at.on === 'floor' ? null : s.bodies[it.at.body]!;
    const x = holder ? holder.x : (it.at as { x: number }).x;
    const y = holder ? holder.y : (it.at as { y: number }).y;
    const gutter = gutterOf(kind, it.life ?? 0);
    const shrunk = it.shrunk ?? 0;
    const gives = flameGives(kind, it.at.on, it.trim, gutter, holder ? holder.fx : it.trim.fx, holder ? holder.fy : it.trim.fy, shrunk);
    out.push({ item: it.id, kind, x, y, ...gives, at: it.at, trim: it.trim, gutter, shrunk, draught: draughtAt(s, x, y), sheltered: kind === 'lantern' || it.at.on === 'floor' });
  }
  return out;
}

/** The light the crystal gives back (SPEC 8.7): a source before its front, as strong as what it holds; null when empty. */
export function crystalLight(s: GameState): LightSource | null {
  if (s.crystal <= 0) return null;
  return { x: s.level.crystalFront.x, y: s.level.crystalFront.y, power: s.crystal, radius: GLOWS.held.radius };
}

/** The light field this turn. */
export function fieldOf(s: GameState): LightField {
  const held = crystalLight(s);
  return lightField(lightGrid(s.level), [...flames(s), ...(held ? [held] : []), ...glowSources(s.level), ...creatureLights(s), ...castLights(s)]);
}

/** The tiles in a body's line of sight, lit or not: 1 in sight, 0 behind rock. Symmetric, as light is. */
export function sightOf(s: GameState, body: number): Uint8Array {
  const b = s.bodies[body]!;
  return visibleFrom(lightGrid(s.level), b.x, b.y, s.level.w + s.level.h);
}

/** Can a body see this tile: is it lit, with no rock between? (SPEC 2.2: nothing is known outside a light.) */
export function seen(field: LightField, sight: Uint8Array, i: number): boolean {
  return sight[i] === 1 && field.total[i]! >= SEE;
}

/** How well a body sees (SPEC 7.9, 10.2): well, poorly, or not at all. */
export type Seeing = 'well' | 'poorly' | 'none';

/**
 * How well a body at (x, y), looking the way (fx, fy), sees where it is and what is before it, by this turn's field:
 * not at all when its own tile is under `SEE`; well when its own tile and the `SEEING.ahead` tiles before it (as far
 * as rock lets it look) all have `SEEING.well` or more; poorly otherwise. Any body: the party's pace reads it, and the
 * fight rule will (item 11).
 */
export function seeingFrom(s: GameState, field: LightField, x: number, y: number, fx: number, fy: number): Seeing {
  const l = s.level;
  let least = field.total[y * l.w + x]!;
  if (least < SEE) return 'none';
  for (let k = 1; k <= SEEING.ahead && (fx !== 0 || fy !== 0); k++) {
    const ax = x + fx * k;
    const ay = y + fy * k;
    if (ax < 0 || ay < 0 || ax >= l.w || ay >= l.h || KINDS[l.kind[ay * l.w + ax]!]!.opaque) break;
    least = Math.min(least, field.total[ay * l.w + ax]!);
  }
  return least >= SEEING.well ? 'well' : 'poorly';
}

/** How well a body sees now, the way it faces. */
export function seeing(s: GameState, field: LightField, b: Body): Seeing {
  return seeingFrom(s, field, b.x, b.y, b.fx, b.fy);
}
