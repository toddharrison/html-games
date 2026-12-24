import type { OpenLight, OpenLine, Rgb } from '@html-games/light/webgl';
import { LIGHT } from '../../content/tuning';
import type { BehemothState } from '../../sim/behemoth';
import { damageLevel } from '../../sim/damageLevel';
import type { World } from '../../sim/world';
import { viewX, viewY } from '../../viewTransform';
import { glowShown, SPUTTER } from '../hulls/compositor';
import { revealed } from '../reveal';
import { burningParts } from '../effects/statusFx';
import type { BuildingLamps } from './litBuildings';
import type { SearchLamps } from './searchLamps';
import type { StreetLamps } from './streetLamps';
import type { Keyed } from './lights';

/**
 * The battle's lights that follow what a view drew this frame (SPEC §11.5 "The lights"): every
 * laser and energy beam, the reactor's glow, and the flames section 3 left unlit. The views say what
 * they drew (render/views/laserView.ts, render/effects/pinnedLines.ts, render/views/fireView.ts, render/views/monolithView.ts, the hull's
 * `reactorAt`) and the battle scene hands it to `BattleLight` once they have drawn; the light
 * follows the drawing and never changes it. No Phaser here, and no randomness: the same battle
 * gives the same lights frame for frame.
 */

/** A beam's kind, by what fires it: `LIGHT.beams`' entries. */
export type BeamKind = 'pulse' | 'beam' | 'heavy' | 'pd' | 'arc' | 'tesla';

/** A beam as drawn this frame: from its muzzle as drawn to where it ends, at the strength its picture is drawn at (0 to 1, its own hold and fade). Sim coordinates. */
export interface DrawnBeam {
  key: string;
  kind: BeamKind;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  strength: number;
}

/** What the views drew this frame that the light follows. Sim coordinates. */
export interface Drawn {
  beams: readonly DrawnBeam[];
  /** Where the reactor's glow is drawn; null while the hull is not. */
  reactor: { x: number; y: number } | null;
  /** The flamethrowers' streams, each from its nozzle as drawn (`hot`: an enemy's blue flame). */
  streams: readonly { slot: string; x: number; y: number; angle: number; reach: number; hot: boolean }[];
  /** The Monolith's wreck while its view burns it: where its flames come from, and the seconds left. */
  wreck: { x0: number; x1: number; y0: number; y1: number; left: number } | null;
  /** The battle's lamp posts, the picture's only; null where a battle has none to hand, as in the tests. */
  street: StreetLamps | null;
  /** The battle's lit buildings, the picture's only; null where a battle has none to hand, as in the tests. */
  buildings: BuildingLamps | null;
  /** The battle's searchlights, the picture's only (the Monolith's, a Breach wall's); null where a battle has none to hand, as in the tests. */
  search: SearchLamps | null;
}

/** Nothing drawn: a frame with none of it (and the tests that set none). */
export const NOTHING_DRAWN: Drawn = { beams: [], reactor: null, streams: [], wreck: null, street: null, buildings: null, search: null };

const rgb = (c: readonly number[]): Rgb => [c[0] ?? 0, c[1] ?? 0, c[2] ?? 0];

/**
 * Each beam as light (`LIGHT.beams`): a line from `clear` px out of its muzzle to where it ends,
 * of its kind's colour, reach, and strength times the picture's own, `z` px up (over the ground at
 * its muzzle: the battle's light adds that); and a light where it lands, wider and as strong again
 * there (`end`), so the beam is brightest where it lands. View coordinates.
 */
export function beamLights(beams: readonly DrawnBeam[]): { lines: { key: string; line: OpenLine }[]; ends: Keyed[] } {
  const B = LIGHT.beams;
  const lines: { key: string; line: OpenLine }[] = [];
  const ends: Keyed[] = [];
  for (const d of beams) {
    if (d.strength <= 0) continue;
    const k = B[d.kind];
    const len = Math.hypot(d.x1 - d.x0, d.y1 - d.y0) || 1;
    const clear = Math.min(B.clear, len / 2) / len;
    const [sx, sy] = [d.x0 + (d.x1 - d.x0) * clear, d.y0 + (d.y1 - d.y0) * clear];
    const strength = k.strength * d.strength;
    const line: OpenLine = { x0: viewX(sx, sy), y0: viewY(sx), x1: viewX(d.x1, d.y1), y1: viewY(d.x1), z: B.z, color: rgb(k.color), strength, add: k.add, reach: k.reach, shadows: true };
    lines.push({ key: d.key, line });
    ends.push({ key: `${d.key}:end`, light: { x: line.x1, y: line.y1, z: B.end.z, color: line.color, strength: strength * B.end.strength, add: k.add, reach: k.reach * B.end.reach, shadows: false } });
  }
  return { lines, ends };
}

/**
 * The reactor's glow as a light where it is drawn (`LIGHT.reactor`), following what the picture
 * shows from the sim's state (`glowShown`, render/hulls/compositor.ts): its strength the glow's alpha,
 * with its charge and slow pulse; while the reactor is badly hurt or the capacitor near dry, the
 * picture's random sputter taken at its mean (a steady dimming, never a flicker); while the fuse
 * burns, at full and `blaze` times as far, the picture's random swell taken at its middle. None
 * when the glow is not drawn (the hull destroyed). `z` over what stands there: the battle's light
 * adds it. View coordinates.
 */
export function reactorLight(b: BehemothState, at: { x: number; y: number } | null, time: number): OpenLight | null {
  if (!at) return null;
  const R = LIGHT.reactor;
  const g = glowShown(b, time);
  const alpha = g.blaze ? 1 : g.sputters ? g.alpha * (1 - SPUTTER.chance) + SPUTTER.alpha * SPUTTER.chance : g.alpha;
  return { x: viewX(at.x, at.y), y: viewY(at.x), z: R.z, color: rgb(R.color), strength: R.strength * alpha, add: R.add, reach: R.reach * (g.blaze ? R.blaze : 1), shadows: false };
}

/** A flame section 3 left unlit, as `FireLights` takes it: a light of its own, view coordinates, its size (`LIGHT.flames.size`), the share of it left (1 while it burns at full), and its colour. */
export interface Flame {
  key: string;
  x: number;
  y: number;
  size: number;
  left: number;
  color: Rgb;
  /** How much of what it burns on is drawn (render/reveal.ts; left out, 1): its light is that share of itself. */
  shown?: number;
}

/**
 * The flames section 3 left unlit (`LIGHT.flames`), from the sim's state and what the views drew:
 * (a) each enemy vehicle the sim has at critical damage, alive, not hidden (and not a burning unit,
 * which is lit as one), as much as it is drawn (render/reveal.ts); (b) each of the hull's parts the
 * drawing shows burning, at each place its flames come from (`burningParts`); (c) each flamethrower's stream, at the middle of its reach
 * from its nozzle as drawn, for as long as it is drawn (it is held between the licks that feed it,
 * so its light never beats with them), the enemy's in its blue; (d) the Monolith's wreck along its
 * face, three lights across it, going down over the last of its burn.
 */
export function flamesOf(w: World, drawn: Drawn): Flame[] {
  const FL = LIGHT.flames;
  const warm = rgb(FL.color);
  const out: Flame[] = [];
  const at = (key: string, x: number, y: number, size: number, left = 1, color = warm, shown = 1) => out.push({ key, x: viewX(x, y), y: viewY(x), size, left, color, shown });
  for (const e of w.enemies) {
    const shown = revealed(e);
    if (!e.alive || shown <= 0 || e.ai.under || e.burn || e.def.mobility === 'foot') continue;
    if (damageLevel(e.hp / e.def.hp) === 'critical') at(`vehicle:${e.id}`, e.x, e.y, FL.size.vehicle, 1, warm, shown);
  }
  for (const part of burningParts(w.behemoth)) part.at.forEach((p, i) => at(`part:${part.id}:${i}`, p.x, p.y, FL.size.part));
  for (const s of drawn.streams) at(`stream:${s.slot}`, s.x + (Math.cos(s.angle) * s.reach) / 2, s.y + (Math.sin(s.angle) * s.reach) / 2, FL.size.stream, 1, s.hot ? rgb(FL.hot) : warm);
  const wr = drawn.wreck;
  if (wr) for (let i = 0; i < 3; i++) at(`wreck:${i}`, (wr.x0 + wr.x1) / 2, wr.y0 + ((wr.y1 - wr.y0) * (i + 0.5)) / 3, FL.size.wreck, wr.left / FL.fall);
  return out;
}
