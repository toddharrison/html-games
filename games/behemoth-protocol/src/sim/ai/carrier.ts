import type { CarrierDef } from '../../content/behaviors';
import { hullWidth } from '../behemoth';
import type { Enemy } from '../entities';
import type { World } from '../world';
import type { Goal } from './nav';
import { inFrame } from './steer';

/**
 * A troop carrier (SPEC §7.10, the APC; `CarrierDef`): on its run it makes for its drop point and
 * keeps pace with it; stopped to unload it stays put (null); unloaded it holds off the hull's flank.
 * Where it is in that is its own module's (`ApcState`, sim/apc.ts). No random draws.
 */
export function carrier(e: Enemy, d: CarrierDef, w: World): Goal | null {
  const phase = e.ai.apc?.phase ?? 'fight';
  if (phase === 'halt' || phase === 'drop') return null;
  const p = phase === 'run' ? dropPoint(e, d, w) : sidePoint(w, e.def.radius, side(e, w), d.abeam, d.flank);
  if (e.ai.apc) e.ai.apc.side = p.side;
  const at = inFrame(e, w, p.x, p.y);
  return { x: at.x, y: at.y, mode: 'pace' };
}

/** Where it means to unload: `ahead` beyond the hull's nose and `out` beyond its side, on its side (`sidePoint`). */
export function dropPoint(e: Enemy, d: CarrierDef, w: World): { x: number; y: number; side: 1 | -1 } {
  return sidePoint(w, e.def.radius, side(e, w), w.behemoth.chassis.length / 2 + d.ahead, d.out);
}

function side(e: Enemy, w: World): 1 | -1 {
  return e.ai.apc?.side ?? (e.y >= w.behemoth.y ? 1 : -1);
}

/**
 * A point `along` ahead of the hull's middle and `off` beyond its side, on `side` of it (+1 its
 * right), or on the other where that has no room for a unit of radius `r` in the field; with the
 * side it is on.
 */
export function sidePoint(w: World, r: number, side: 1 | -1, along: number, off: number): { x: number; y: number; side: 1 | -1 } {
  const b = w.behemoth;
  const out = hullWidth(b) / 2 + off;
  const fits = (k: number) => b.y + k * out >= r && b.y + k * out <= w.terrain.height - r;
  const s = !fits(side) && fits(-side) ? (side === 1 ? -1 : 1) : side;
  return { x: b.x + along, y: b.y + s * out, side: s };
}
