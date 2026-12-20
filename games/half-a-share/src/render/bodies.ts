// Bodies from above, unlit (the light layer lights them), in whole art pixels so they stay crisp whichever way they
// face: legs that stride, shoulders, a pack with its roll, a hooded head, what each hand holds, and a lantern on the
// belt's hook; the party of three each in a look of their own (SPEC 7.9). Fear shows on the body (SPEC 6.5): shaking,
// the figure trembles, and a flame in its hand swings. Down, it lies. Wounds show at their place, small and dark red
// (bound, a binding over them); a weak arm hangs, a hurt leg limps (SPEC 10.5). The creatures in the same style: the
// tapper pale and flat on eight thin legs, two feelers twice its length tapping ahead of it; the snuff-moth grey and
// dusty, its wings beating, fluttering about the flame it feeds on. A blow is drawn as a lunge and a flinch (the view
// passes each body's `Nudge`). Nobody stands stock still: standing, each breathes, and now and then shifts its weight,
// looks about, or does what it does by habit, in its own time (`idleOf`). Nobody the hireling can't see is drawn, nor
// anyone gone up out of the Deep.

import type { LightField } from '@html-games/light';
import { GRADE, type Place } from '../content/body.ts';
import { CAST_LOOK, FIGHT_LOOK, FLAME_LOOK, IDLE } from '../content/light.ts';
import { CREATURES } from '../content/creatures.ts';
import { FIGURES } from '../content/faces/colours.ts';
import type { Who } from '../content/party.ts';
import { type Body, fearShown, handWeak, inHand, type Item, strideDone, worst } from '../sim/body.ts';
import { type Creature, creatureOf } from '../sim/creatures.ts';
import { draughtAt } from '../sim/draught.ts';
import { flameOf, gutterOf, seen } from '../sim/light.ts';
import { memberOf } from '../sim/party.ts';
import type { GameState } from '../sim/state.ts';
import { airWayAt } from './air.ts';
import type { FlameAt, Window } from './glow.ts';
import { noise, rollAt } from './noise.ts';

/** Where a body is drawn, in tiles (its centre), `alpha` of the way into the next turn. */
export function drawnAt(s: GameState, b: Body, alpha: number): { x: number; y: number } {
  const k = strideDone(s, b, alpha);
  return { x: b.px + (b.x - b.px) * k + 0.5, y: b.py + (b.y - b.py) * k + 0.5 };
}

/** The way a body faces, as a unit vector (zero if it faces nowhere). */
const facing = (b: Body) => {
  const n = Math.hypot(b.fx, b.fy) || 1;
  return { fx: b.fx / n, fy: b.fy / n };
};

/** Where a hand is, in tiles: out to its side and a little ahead. Hand 0 is the left. */
export function handAt(s: GameState, b: Body, hand: 0 | 1, alpha: number): { x: number; y: number } {
  const at = drawnAt(s, b, alpha);
  const { fx, fy } = facing(b);
  const side = hand === 0 ? 1 : -1;
  return { x: at.x + fx * 0.34 + fy * 0.25 * side, y: at.y + fy * 0.34 - fx * 0.25 * side };
}

/** Where the belt's hook is, in tiles: at the right hip, a little back. */
export function hookAt(s: GameState, b: Body, alpha: number): { x: number; y: number } {
  const at = drawnAt(s, b, alpha);
  const { fx, fy } = facing(b);
  const { side, back } = FLAME_LOOK.hook;
  return { x: at.x - fx * back - fy * side, y: at.y - fy * back + fx * side };
}

/**
 * Every flame alight, where its fire is drawn and how: a lantern's wick and hood, how far it gutters, the air it
 * feels, and a held one swinging in shaking hands (not for someone who asks for less motion). The air (SPEC 12.1):
 * the draught where it is (set down, half of it); carried, the wind of its carrying, behind the step while the step
 * is under way (`FLAME_LOOK.trail`); drawn on, a lean toward whoever draws (SPEC 9.7). A lantern's glass keeps all
 * of it out. Its smoke goes with the draught alone.
 */
export function flamesAt(s: GameState, alpha: number, t: number, calm: boolean): FlameAt[] {
  const out: FlameAt[] = [];
  for (const it of s.items) {
    const kind = flameOf(it);
    if (!it.lit || !kind || !it.trim || it.at.on === 'belt' || it.at.on === 'pack') continue;
    const holder = it.at.on === 'floor' ? null : s.bodies[it.at.body]!;
    const at = it.at.on === 'floor' ? { x: it.at.x + 0.5, y: it.at.y + 0.5 } : it.at.on === 'hand' ? handAt(s, holder!, it.at.hand, alpha) : hookAt(s, holder!, alpha);
    const shaken = it.at.on === 'hand' && fearShown(holder!) >= 2;
    if (shaken && !calm) {
      at.x += (noise(t * 0.003, it.id * 5 + 1) - 0.5) * 2 * FLAME_LOOK.shaking.swing;
      at.y += (noise(t * 0.003, it.id * 5 + 2) - 0.5) * 2 * FLAME_LOOK.shaking.swing;
    }
    // The draught's strength where it is (the sim's), the way the air runs there as the drawing has it (smooth along
    // the gallery); behind glass, none; set down, half.
    const d = holder ? draughtAt(s, holder.x, holder.y) : draughtAt(s, (it.at as { x: number }).x, (it.at as { y: number }).y);
    const glass = kind === 'lantern';
    const k = glass ? 0 : (d.strength * (holder ? 1 : 0.5)) / 100;
    const way = k === 0 ? null : airWayAt(s, at.x, at.y);
    const wind = way ? { x: way.x * k, y: way.y * k } : { x: 0, y: 0 };
    const air = { ...wind };
    // Carried, the wind of its own carrying while the step is under way: behind the step, faster for a longer one.
    if (holder && !glass && strideDone(s, holder, alpha) < 1) {
      air.x -= ((holder.x - holder.px) / holder.stride) * FLAME_LOOK.trail;
      air.y -= ((holder.y - holder.py) / holder.stride) * FLAME_LOOK.trail;
    }
    // Drawn on, it leans toward whoever draws (SPEC 9.7), as a draught would lean it.
    const draw = s.cast.drawing;
    if (draw && draw.items.includes(it.id) && !glass) {
      const to = drawnAt(s, s.bodies[draw.by]!, alpha);
      const n = Math.hypot(to.x - at.x, to.y - at.y) || 1;
      air.x += ((to.x - at.x) / n) * CAST_LOOK.lean;
      air.y += ((to.y - at.y) / n) * CAST_LOOK.lean;
    }
    out.push({
      id: it.id,
      kind,
      ...at,
      holder: holder?.id ?? null,
      size: kind === 'lantern' ? FLAME_LOOK.wick[it.trim.wick] : 1,
      shrunk: it.shrunk ?? 0,
      wind,
      air,
      gutter: Math.max(gutterOf(kind, it.life ?? 0), shaken ? FLAME_LOOK.shaking.gutter : 0),
      hood: kind === 'lantern' ? it.trim.hood : 'open',
      shaken,
    });
  }
  return out;
}

type Colour = readonly number[] | null;
type RGB = readonly number[];

const shade = (c: RGB, k: number): RGB => c.map((v) => v * k);
/** How far a point is inside an oval (under 1 inside). */
const round = (x: number, y: number, cx: number, cy: number, rx: number, ry: number) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
/** How far a point is from a line from a to b, and how far along it (0 to 1) its nearest point is. */
function across(x: number, y: number, ax: number, ay: number, bx: number, by: number): { d: number; k: number } {
  const dx = bx - ax;
  const dy = by - ay;
  const k = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return { d: Math.hypot(x - ax - dx * k, y - ay - dy * k), k };
}

/**
 * How a person looks from above, in tiles of their own (x ahead, y to their right; the left is negative): their head,
 * what they wear or carry outside the coat (over the arms), the coat's colour and size, where the arms hang, and a
 * hand always out to what the figure carries. Every look has the same arms and boots and the same stride.
 */
interface Look {
  head(x: number, y: number): Colour;
  /** What they wear or carry, `habit` (0 to 1) of the way through what they do with it by habit. */
  gear(x: number, y: number, habit: number): Colour;
  coat: RGB;
  /** How far ahead the coat's middle sits (back is negative), half its length front to back, and half its width. */
  back: number;
  long: number;
  wide: number;
  /** How far out to the side the arms hang. */
  arm: number;
  holds: readonly [boolean, boolean];
  /** Where the left hand goes by habit, at its fullest (ahead and out), if it goes anywhere. */
  hand?: readonly [number, number];
}

export const SKIN: number[] = [...FIGURES.skin];
export const BOOT = [44, 36, 32];
export const EDGE: number[] = [...FIGURES.edge];
export const STEEL = [178, 178, 174];
/** Drawn a little bigger than life, to be read at a glance (SPEC 12.1). */
const BIG = 1.22;

// The hireling: a blue wool coat that goes dark by flame and stands off ground that goes gold; a hood; the pack and
// its roll on the back.
export const COAT = [58, 70, 92];
export const HOOD = [78, 90, 112];
export const PACK = [128, 72, 44];
export const ROLL = [184, 164, 124];
const HIRELING: Look = {
  head(x, y) {
    const r = round(x, y, 0.04, 0, 0.145, 0.135);
    return r >= 1 ? null : x > 0.1 ? SKIN : r < 0.45 ? HOOD : shade(HOOD, 0.82);
  },
  gear(x, y, habit) {
    // By habit, the pack eased on the shoulders.
    x -= IDLE.habit.pack[0] * habit;
    y -= IDLE.habit.pack[1] * habit;
    if (Math.abs(y) < 0.15 && x > -0.33 && x < -0.06) return x < -0.25 ? ROLL : Math.abs(y) > 0.11 ? shade(PACK, 0.75) : PACK;
    return null;
  },
  coat: COAT,
  back: -0.02,
  long: 0.15,
  wide: 0.27,
  arm: 0.21,
  holds: [false, false],
};

// The party (SPEC 7.9), told apart from each other and from the hireling at a glance, by flame, by shape first: no pack
// and no hood on any of them. Aldith: bareheaded, dark-haired, a faded red coat, a long sword in its scabbard slung back
// from the left hip, its hilt and guard bright.
const ALDITH: Look = {
  head(x, y) {
    const r = round(x, y, 0.04, 0, 0.14, 0.13);
    return r >= 1 ? null : x > 0.11 ? SKIN : r < 0.5 ? FIGURES.hair.aldith[0] : FIGURES.hair.aldith[1];
  },
  gear(x, y) {
    if (Math.abs(x - 0.03) < 0.03 && Math.abs(y + 0.3) < 0.08) return STEEL;
    if (Math.abs(y + 0.3) < 0.03 && x > 0.03 && x < 0.15) return x > 0.12 ? STEEL : [92, 66, 46];
    const s = across(x, y, 0, -0.3, -0.44, -0.37);
    if (s.d < 0.035) return s.k > 0.9 ? STEEL : [132, 100, 66];
    return null;
  },
  coat: FIGURES.coat.aldith,
  back: -0.03,
  long: 0.16,
  wide: 0.26,
  arm: 0.21,
  holds: [false, false],
  // By habit, her hand to the hilt.
  hand: IDLE.habit.hilt,
};

// Bram: broad, in dull green; a steel cap bright on the crown; a round shield on the left arm, its iron rim and boss.
const BRAM: Look = {
  head(x, y) {
    const r = round(x, y, 0.03, 0, 0.165, 0.16);
    if (r >= 1) return null;
    if (x > 0.15) return SKIN;
    return r > 0.7 ? [104, 106, 112] : round(x, y, 0.07, 0.04, 0.08, 0.07) < 1 ? FIGURES.steel[1] : FIGURES.steel[0];
  },
  gear(x, y, habit) {
    // By habit, the shield settled on the arm.
    x -= IDLE.habit.shield[0] * habit;
    y -= IDLE.habit.shield[1] * habit;
    const r = round(x, y, 0.06, -0.35, 0.16, 0.16);
    if (r >= 1) return null;
    return r > 0.62 ? [96, 96, 102] : r < 0.08 ? [196, 196, 198] : [150, 112, 66];
  },
  coat: FIGURES.coat.bram,
  back: -0.02,
  long: 0.17,
  wide: 0.32,
  arm: 0.26,
  holds: [false, false],
};

// Ivaine: slight, fair-haired with a braid down the back, a long blue-grey coat paler and greyer than the hireling's
// blue and longer behind, a staff in the right hand reaching out ahead, a book at the left hip.
const IVAINE: Look = {
  head(x, y) {
    const r = round(x, y, 0.04, 0, 0.13, 0.12);
    if (r < 1) return x > 0.1 ? SKIN : r < 0.5 ? FIGURES.hair.ivaine[0] : FIGURES.hair.ivaine[1];
    return round(x, y, -0.13, 0, 0.07, 0.04) < 1 ? FIGURES.hair.ivaine[1] : null;
  },
  gear(x, y, habit) {
    // By habit, the staff turned about her hand.
    const a = -IDLE.habit.staff * habit;
    const [ux, uy] = [x - 0.24, y - 0.21];
    const s = across(0.24 + ux * Math.cos(a) - uy * Math.sin(a), 0.21 + ux * Math.sin(a) + uy * Math.cos(a), -0.18, 0.23, 0.38, 0.2);
    if (s.d < 0.035) return s.k > 0.88 ? [204, 184, 128] : [136, 100, 62];
    if (x > -0.12 && x < 0.02 && Math.abs(y + 0.27) < 0.05) return x > -0.02 ? [222, 210, 176] : [122, 46, 40];
    return null;
  },
  coat: FIGURES.coat.ivaine,
  back: -0.09,
  long: 0.24,
  wide: 0.24,
  arm: 0.2,
  holds: [false, true],
};

/** Each of the party's look, by who they are in the sim's roster (SPEC 7.9); everyone else has the hireling's. */
export const LOOKS: Record<Who, Look> = { aldith: ALDITH, bram: BRAM, ivaine: IVAINE };

/** What hurts show in a figure: a weak arm hangs (left, right), a hurt leg swings less (left, right). */
interface Hurts {
  hang: readonly [boolean, boolean];
  limp: readonly [boolean, boolean];
}
const WHOLE: Hurts = { hang: [false, false], limp: [false, false] };

/**
 * A body's idle movement this frame (SPEC 12.1, "nobody stands stock still"): its breath, 0 to 1 of the deepest; how
 * far it sways over its feet to its right (own tiles; the left negative); how far its head turns to its right
 * (radians); and how far through its habit it is, 0 to 1.
 */
export interface Idle {
  breath: number;
  sway: number;
  turn: number;
  habit: number;
}
export const STILL: Idle = { breath: 0, sway: 0, turn: 0, habit: 0 };

/** How a body breathes, by the sim's measures of it: once every so many ms, and how deep (1 at rest). */
export function breathOf(b: Body): { every: number; deep: number } {
  const { every, winded, fear, cold } = IDLE.breath;
  const f = fearShown(b);
  const pace = (1 + fear.pace * f) * (b.winded ? winded.pace : 1);
  return { every: every / pace, deep: (1 - fear.deep * f) * (b.winded ? winded.deep : 1) * (b.cold ? cold : 1) };
}

/**
 * How a body moves at time `t` (ms) while it isn't stepping: each in its own time, by its id. On its feet it
 * breathes and, once in several seconds, sways, looks about, or does its habit; down, or a tapper, it only breathes;
 * a moth is as its wings have it; the dead are still. Still for someone who asks for less motion and in a held picture (`calm`).
 */
export function idleOf(s: GameState, b: Body, alpha: number, t: number, calm: boolean): Idle {
  const c = creatureOf(s, b.id);
  if (calm || b.dead || c?.kind === 'moth' || strideDone(s, b, alpha) < 1) return { ...STILL };
  const own = (k: number) => rollAt(b.id, 0, k);
  const { every, deep } = breathOf(b);
  const beat = every * (1 + IDLE.breath.spread * (2 * own(40) - 1));
  const breath = deep * (0.5 - 0.5 * Math.cos((2 * Math.PI * t) / beat + 2 * Math.PI * own(41)));
  if (b.down || c) return { ...STILL, breath };
  const { lasts, sway, look, shares } = IDLE.shift;
  const span = IDLE.shift.every * (1 + IDLE.shift.spread * (2 * own(42) - 1));
  const u = t / span + own(43);
  const n = Math.floor(u);
  const into = ((u - n) * span) / lasts;
  if (into >= 1) return { ...STILL, breath };
  const k = Math.sin(Math.PI * into) ** 2;
  const what = rollAt(n, b.id, 44);
  const side = rollAt(n, b.id, 45) < 0.5 ? -1 : 1;
  if (what < shares.sway) return { ...STILL, breath, sway: side * sway * k };
  if (what < shares.sway + shares.look) return { ...STILL, breath, turn: side * look * k };
  return { ...STILL, breath, habit: k };
}

/**
 * The figure's colour at a point of its own (tiles; x ahead, y to its right), or null outside it, as it stands this
 * frame (`idle`): its coat and shoulders swelling with its breath, its head and body swaying over its feet and the
 * hands that hold things, its head turned, its habit.
 */
function figure(look: Look, x: number, y: number, swing: number, reach: readonly [boolean, boolean], hurts: Hurts = WHOLE, idle: Idle = STILL): Colour {
  const swell = idle.breath * IDLE.breath.swell;
  const by = y - idle.sway;
  const [c, sn] = [Math.cos(idle.turn), Math.sin(idle.turn)];
  const head = look.head(0.04 + (x - 0.04) * c + by * sn, by * c - (x - 0.04) * sn);
  if (head) return head;
  const gear = look.gear(x, by, idle.habit);
  if (gear) return gear;
  for (const side of [-1, 1] as const) {
    // An arm out to what it holds, or swinging at the side; a weak one hangs still, a little back and in. One at the
    // side goes with the shoulders; the left goes where the habit takes it.
    const hand = side === -1 ? 0 : 1;
    const hang = hurts.hang[hand];
    const out = !hang && (reach[hand] || look.holds[hand]);
    const habit = hand === 0 && !hang && !out && look.hand ? look.hand : [0, 0];
    const ahead = (hang ? -0.03 : out ? 0.24 : 0.02 + 0.08 * swing * side) + habit[0]! * idle.habit;
    const dx = x - Math.max(0, Math.min(ahead, x));
    const dy = (out ? y : by) - side * ((hang ? look.arm - 0.015 : look.arm) + swell * 0.6 + habit[1]! * idle.habit);
    if (dx * dx + dy * dy < 0.0046) return x > ahead - 0.06 ? SKIN : shade(look.coat, 0.86);
  }
  if (round(x, by, look.back, 0, look.long, look.wide + swell) < 1) return look.coat;
  for (const side of [-1, 1] as const) {
    const k = hurts.limp[side === -1 ? 0 : 1] ? FIGHT_LOOK.limp.swing : 1;
    if (round(x, y, 0.15 * swing * side * k, side * 0.1, 0.12, 0.06) < 1) return BOOT;
  }
  return null;
}

/** Where a wound shows on a person, in their own tiles (x ahead, y to the right). */
function woundAt(look: Look, place: Place): [number, number] {
  switch (place) {
    case 'head':
      return [0.03, 0.05];
    case 'leftArm':
      return [0.04, -look.arm];
    case 'rightArm':
      return [0.04, look.arm];
    case 'leftLeg':
      return [look.back - look.long * 0.7, -0.12];
    case 'rightLeg':
      return [look.back - look.long * 0.7, 0.12];
    default:
      return [look.back - 0.03, 0.07];
  }
}

// ---- The creatures ----

/** Lines, for legs and feelers: is a point within `w` of the path through these points? */
function onPath(x: number, y: number, pts: readonly (readonly [number, number])[], w: number): boolean {
  for (let i = 1; i < pts.length; i++) if (across(x, y, pts[i - 1]![0], pts[i - 1]![1], pts[i]![0], pts[i]![1]).d < w) return true;
  return false;
}

const TAPPER = { shell: [208, 202, 184], back: [182, 176, 158], leg: [176, 168, 150], feeler: [214, 208, 192] } as const;

/**
 * The tapper's eight legs (four a side: where each meets the body, its knee, and its foot, `side` 1 the right) and two
 * feelers, in its own tiles. `step` swings the legs in alternate fours; `tap` (each feeler's) moves its tip; `curl` 0
 * standing, 1 lying with its legs drawn in. A wounded feeler is drawn short.
 */
function tapperLines(step: number, tap: readonly [number, number], curl: number, short: boolean): { legs: [number, number][][]; feelers: [number, number][][] } {
  const ROOTS = [0.12, 0.07, 0.02, -0.03];
  const KNEE = [0.13, 0.05, -0.06, -0.14];
  const FOOT = [0.28, 0.1, -0.13, -0.32];
  const legs: [number, number][][] = [];
  const reach = 1 - 0.55 * curl;
  for (const side of [-1, 1]) {
    ROOTS.forEach((r, i) => {
      const go = (i + (side === 1 ? 1 : 0)) % 2 === 0 ? step : -step;
      legs.push([
        [r, side * 0.08],
        [r + KNEE[i]! * reach, side * (0.08 + 0.22 * reach)],
        [r + (FOOT[i]! + go * 0.06) * reach, side * (0.08 + 0.33 * reach)],
      ]);
    });
  }
  // Each feeler splays out ahead and bends back in toward its tip, which taps.
  const feelers: [number, number][][] = [];
  for (const side of [-1, 1]) {
    const k = (side === -1 && short ? 0.4 : 1) * (1 - 0.4 * curl);
    const t = tap[side === -1 ? 0 : 1];
    feelers.push([
      [0.17, side * 0.03],
      [0.17 + 0.32 * k, side * (0.03 + 0.17 * k)],
      [0.17 + 0.68 * k, side * (0.03 + 0.3 * k)],
      [0.17 + (0.95 + 0.05 * t) * k, side * (0.03 + (0.3 + 0.08 * t) * k)],
    ]);
  }
  return { legs, feelers };
}

/** The tapper's body alone: what the dark line goes round (its legs and feelers are too thin to bear one). */
function tapperBody(x: number, y: number): Colour {
  if (round(x, y, 0.07, 0, 0.11, 0.1) < 1) return TAPPER.shell;
  if (round(x, y, -0.14, 0, 0.15, 0.09) < 1) return Math.floor((x + 0.3) / 0.05) % 2 === 0 ? TAPPER.back : TAPPER.shell;
  return null;
}

/** The tapper at a point of its own: flat, pale, its back faintly banded, on thin legs, its feelers paler still. */
function tapper(x: number, y: number, lines: ReturnType<typeof tapperLines>): Colour {
  const body = tapperBody(x, y);
  if (body) return body;
  for (const f of lines.feelers) if (onPath(x, y, f, 0.024)) return TAPPER.feeler;
  for (const l of lines.legs) if (onPath(x, y, l, 0.028)) return TAPPER.leg;
  return null;
}

// Dark enough that, lit by the very flame it feeds on, it stands out against the floor round that flame as a shape
// with its dark line, not a tint; the dust on its wings the lighter flecks.
const MOTH = { body: [38, 34, 30], wing: [92, 88, 82], band: [64, 60, 56], dust: [150, 142, 130] } as const;

/** Which side of the line a to b a point is (the sign of the cross product). */
const sideOf = (x: number, y: number, ax: number, ay: number, bx: number, by: number) => (bx - ax) * (y - ay) - (by - ay) * (x - ax);

/**
 * The snuff-moth at a point of its own: a furred body, two short feathered horns, and on each side a forewing swept
 * back to a broad tip over a smaller round hindwing, `open` 0 to 1 across; the wings dark, dusted paler toward their
 * outer edge, so the shape reads against lit floor.
 */
function moth(x: number, y: number, open: number, dust: number): Colour {
  if (round(x, y, -0.01, 0, 0.11, 0.035) < 1) return MOTH.body;
  if (onPath(x, y, [[0.08, -0.02], [0.15, -0.07]], 0.02) || onPath(x, y, [[0.08, 0.02], [0.15, 0.07]], 0.02)) return MOTH.body;
  const w = Math.max(0.25, open);
  for (const side of [-1, 1]) {
    const yy = y * side;
    // The forewing: a triangle from the body's front, out to its tip, back to its trailing corner.
    const [ax, ay, bx, by, cx, cy] = [0.07, 0.02, 0.0, 0.24 * w, -0.13, 0.17 * w];
    const s1 = sideOf(x, yy, ax, ay, bx, by);
    const s2 = sideOf(x, yy, bx, by, cx, cy);
    const s3 = sideOf(x, yy, cx, cy, ax, ay);
    const fore = (s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0);
    const hind = round(x, yy, -0.09, 0.08 * w, 0.06, 0.08 * w) < 1;
    if (fore || hind) {
      // A dusty pale fleck along each forewing's edge, a dark band inside it, the rest dark grey, a fleck of dust here and there.
      const out = yy / (0.24 * w);
      if (fore && out > 0.84) return dust < 0.5 ? MOTH.wing : MOTH.dust;
      if (fore && out > 0.55) return MOTH.band;
      return dust > 0.9 ? MOTH.dust : MOTH.wing;
    }
  }
  return null;
}

/** Where a wound shows on a creature, in its own tiles. */
function creatureWoundAt(kind: Creature['kind'], place: Place): [number, number] {
  if (kind === 'moth') return place === 'wings' ? [-0.03, -0.12] : [0, 0];
  return place === 'feelers' ? [0.35, -0.08] : place === 'legs' ? [0.12, 0.28] : [-0.12, 0.03];
}

/**
 * Where a creature is drawn, in tiles: the moths feeding on a flame flutter round it (`fires`, where each is drawn),
 * spaced round it `FIGHT_LOOK.moth.ring` out; one on the wing about its tile; a tapper where it stands or steps. Calm: still.
 */
export function creatureAt(s: GameState, b: Body, c: Creature, fires: readonly FlameAt[], alpha: number, t: number, calm: boolean): { x: number; y: number } {
  const at = drawnAt(s, b, alpha);
  if (c.kind !== 'moth' || b.down || b.dead) return at;
  const on = c.on >= 0 ? fires.find((f) => f.id === c.on) : undefined;
  if (!on) {
    const a = (calm ? 0 : t * 0.004) + b.id * 2.1;
    return { x: at.x + Math.cos(a) * 0.12, y: at.y + Math.sin(a) * 0.08 };
  }
  // Those on one flame spaced round it where the floor shows them, each its own: a held flame's on its far side from
  // the one holding it, fanned out and swaying; one set down, all the way round, turning slowly.
  const mates = s.creatures.filter((o) => o.on === c.on && o.kind === 'moth' && !s.bodies[o.body]!.down && !s.bodies[o.body]!.dead);
  const i = Math.max(0, mates.indexOf(c));
  const n = Math.max(1, mates.length);
  const a = on.holder !== null ? fanned(s, on, i, n, alpha, calm ? 0 : 0.4 * (noise(t * 0.0015, on.id * 7 + 3) - 0.5) * 2) : (calm ? 0 : t * 0.002) + (i * 2 * Math.PI) / n;
  const wob = calm ? 1 : 0.85 + 0.15 * noise(t * 0.002, b.id * 13 + 1);
  return { x: on.x + Math.cos(a) * FIGHT_LOOK.moth.ring * wob, y: on.y + Math.sin(a) * FIGHT_LOOK.moth.ring * 0.85 * wob };
}

/**
 * The way (radians) the `i`th of `n` moths on a held flame is from it: spread evenly over the fan on the flame's far
 * side from its holder (turned by `sway`), leaving out the tongue the air draws the flame into and anyone else
 * standing by it. Where those take much of the fan it widens, never round behind the flame toward the holder.
 */
function fanned(s: GameState, f: FlameAt, i: number, n: number, alpha: number, sway: number): number {
  const h = drawnAt(s, s.bodies[f.holder!]!, alpha);
  const mid = Math.atan2(f.y - h.y, f.x - h.x) + sway;
  const blow = Math.hypot(f.air.x, f.air.y);
  const clear: { a: number; by: number }[] = [];
  if (blow > 0.05) clear.push({ a: Math.atan2(f.air.y, f.air.x), by: FIGHT_LOOK.moth.tongue * Math.min(1, blow * 2) });
  for (const o of s.bodies) {
    if (o.id === f.holder || o.dead || creatureOf(s, o.id)) continue;
    const p = drawnAt(s, o, alpha);
    if (Math.hypot(p.x - f.x, p.y - f.y) < FIGHT_LOOK.moth.near) clear.push({ a: Math.atan2(p.y - f.y, p.x - f.x), by: FIGHT_LOOK.moth.body });
  }
  const off = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  const STEPS = 48;
  for (const keep of [clear, clear.slice(0, blow > 0.05 ? 1 : 0)]) {
    for (let half = FIGHT_LOOK.moth.fan / 2; half <= FIGHT_LOOK.moth.widest + 1e-9; half += 0.1) {
      const free: number[] = [];
      for (let k = 0; k <= STEPS; k++) {
        const a = mid - half + (2 * half * k) / STEPS;
        if (keep.every((x) => off(a, x.a) >= x.by)) free.push(a);
      }
      if (free.length * ((2 * half) / STEPS) >= FIGHT_LOOK.moth.fan * 0.75 || (half + 0.1 > FIGHT_LOOK.moth.widest && free.length)) {
        return free[n > 1 ? Math.round((i * (free.length - 1)) / (n - 1)) : Math.floor(free.length / 2)]!;
      }
    }
  }
  return mid;
}

/** Where a staff's head (or else the right hand) is, in tiles: what a wick draws a flame's light to. */
export function staffHead(s: GameState, b: Body, alpha: number): { x: number; y: number } {
  const m = memberOf(s, b.id);
  if (m?.who !== 'ivaine' || b.down) return handAt(s, b, 1, alpha);
  const at = drawnAt(s, b, alpha);
  const { fx, fy } = facing(b);
  // The staff's tip in Ivaine's own tiles (her look's `gear`), drawn a little bigger than life.
  const [a, r] = [0.38 * BIG, 0.2 * BIG];
  return { x: at.x + a * fx - r * fy, y: at.y + a * fy + r * fx };
}

/**
 * The bodies drawn this frame, with their shadows in the light and their rings in the shallows: the hireling always;
 * anyone else only while the hireling can see them (SPEC 2.2: lit, and no rock between), judged on the tile they stand
 * on or, mid-stride, either tile of the step, so they walk into the dark and out of it rather than blink at its edge.
 */
export function shownBodies(s: GameState, field: LightField, sight: Uint8Array, alpha: number): Body[] {
  const w = s.level.w;
  return s.bodies.filter(
    (b) =>
      b.id === s.hireling.body ||
      (!memberOf(s, b.id)?.up && (seen(field, sight, b.y * w + b.x) || (strideDone(s, b, alpha) < 1 && seen(field, sight, b.py * w + b.px)))),
  );
}

/** How far a body is drawn off where it stands this frame (tiles): a blow's lunge, or a flinch from one. */
export interface Nudge {
  body: number;
  x: number;
  y: number;
}

/** What drawing a body takes of a canvas. */
type Pen = Pick<CanvasRenderingContext2D, 'fillStyle' | 'fillRect'>;

/** What is held, along the way its holder faces. */
function drawHeld(g: Pen, it: Item, x: number, y: number, fx: number, fy: number, v: Window): void {
  const px = Math.round(x * v.per - v.x0);
  const py = Math.round(y * v.per - v.y0);
  if (it.kind === 'torch') {
    // The shaft, back from the fire toward the hand.
    g.fillStyle = '#6a4728';
    for (let k = 0; k < 4; k++) g.fillRect(Math.round(px - fx * k), Math.round(py - fy * k) + 1, 1, 1);
    g.fillStyle = '#2a1d14';
    g.fillRect(px, py, 1, 1);
  } else if (it.kind === 'lantern') {
    // Shut, its shutters show dark.
    g.fillStyle = it.trim?.hood === 'dark' ? '#3e3222' : '#6e5a38';
    g.fillRect(px - 1, py - 2, 3, 4);
  } else if (it.kind === 'candle') {
    g.fillStyle = '#e0d4b4';
    g.fillRect(px, py, 1, 2);
  } else {
    g.fillStyle = it.kind === 'knife' ? '#b8b8b4' : '#a08a66';
    g.fillRect(px - 1, py - 1, 2, 2);
  }
}

/**
 * The order bodies are drawn in (SPEC 12.1): whatever lies on the floor (dead or down, creature or person) first, then
 * everyone on their feet, then whatever is on the wing (by `s`'s creatures; without it, nothing is); within each, as
 * given. What is overhead goes over them all (render/overhead.ts).
 */
export function inDrawOrder(bodies: readonly Body[], s?: GameState): Body[] {
  const lying = (b: Body) => b.down || b.dead;
  const flying = (b: Body) => {
    const c = s && creatureOf(s, b.id);
    return !!c && CREATURES[c.kind].flies;
  };
  return [...bodies.filter(lying), ...bodies.filter((b) => !lying(b) && !flying(b)), ...bodies.filter((b) => !lying(b) && flying(b))];
}

/**
 * Draw these bodies, and what lies on the floor, onto the scene: each moved by its `nudges` (a blow's lunge or
 * flinch), a moth where `creatureAt` puts it about the flames as drawn (`fires`), each standing body as it idles
 * (`idleOf`), all still for someone who asks for less motion (`calm`). Each wound is a mark at its place. Every pixel
 * drawn is marked in `under` (one a pixel of the canvas), for what hangs overhead to be seen through there.
 */
export function drawBodies(
  canvas: CanvasRenderingContext2D,
  s: GameState,
  bodies: readonly Body[],
  v: Window,
  alpha: number,
  t: number,
  nudges: readonly Nudge[],
  fires: readonly FlameAt[],
  calm: boolean,
  under?: Uint8Array,
): void {
  const W = canvas.canvas.width;
  const H = canvas.canvas.height;
  const g: Pen = {
    get fillStyle() {
      return canvas.fillStyle;
    },
    set fillStyle(c) {
      canvas.fillStyle = c;
    },
    fillRect(x, y, w, h) {
      canvas.fillRect(x, y, w, h);
      if (!under) return;
      for (let py = Math.max(0, y); py < Math.min(H, y + h); py++) for (let px = Math.max(0, x); px < Math.min(W, x + w); px++) under[py * W + px] = 1;
    },
  };
  for (const it of s.items) if (it.at.on === 'floor') drawHeld(g, it, it.at.x + 0.5, it.at.y + 0.5, 0.7, -0.7, v);
  // Each with what is theirs (held things, wounds, the hook), so a standing figure's are over the fallen too.
  for (const b of inDrawOrder(bodies, s)) {
    const c = creatureOf(s, b.id);
    const member = memberOf(s, b.id);
    const who = member ? LOOKS[member.who] : HIRELING;
    const at = c ? creatureAt(s, b, c, fires, alpha, t, calm) : drawnAt(s, b, alpha);
    const push = nudges.find((n) => n.body === b.id);
    if (push) {
      at.x += push.x;
      at.y += push.y;
    }
    // Idling, breathing through a blow but never swaying or looking about in it.
    const idle = idleOf(s, b, alpha, t, calm);
    if (push) Object.assign(idle, { sway: 0, turn: 0, habit: 0 });
    const fear = fearShown(b);
    if (fear >= 2 && !b.dead) {
      // Each to their own trembling.
      at.x += (noise(t * 0.03, 3 + b.id * 11) - 0.5) * 0.06 * fear;
      at.y += (noise(t * 0.03, 8 + b.id * 11) - 0.5) * 0.05 * fear;
    }
    // A moth round a flame flies round it, facing the way it goes.
    const circling = c?.kind === 'moth' && !b.down && !b.dead ? fires.find((f) => f.id === c.on) : undefined;
    const [hx, hy] = circling ? [circling.y - at.y, at.x - circling.x] : [b.fx, b.fy];
    const n = Math.hypot(hx, hy) || 1;
    const fx = hx / n;
    const fy = hy / n;
    const done = strideDone(s, b, alpha);
    // One foot, then the other.
    const swing = done < 1 ? Math.sin(done * Math.PI) * ((b.x + b.y) % 2 === 0 ? 1 : -1) : 0;
    const held = [inHand(s, b.id, 0), inHand(s, b.id, 1)] as const;
    let paint: (x: number, y: number) => Colour;
    /** What the dark line goes round, if not the whole of it. */
    let edged: ((x: number, y: number) => Colour) | null = null;
    let R = 12;
    if (c?.kind === 'tapper') {
      const tap = (k: number) => (calm || b.down || b.dead ? 0 : noise(t * 0.005, b.id * 7 + k) * 2 - 1);
      const lines = tapperLines(swing, [tap(0), tap(3)], b.down || b.dead ? 1 : idle.breath * IDLE.tapper, worst(b, 'feelers') >= GRADE.wound);
      paint = (x, y) => tapper(x, y, lines);
      edged = tapperBody;
      R = 26;
    } else if (c?.kind === 'moth') {
      // Wings beating; lying, spread flat and still.
      const open = b.down || b.dead || calm ? 1 : 0.3 + 0.7 * Math.abs(Math.sin(t * 0.03 + b.id));
      paint = (x, y) => moth(x, y, open, rollAt(Math.round(x * 60), Math.round(y * 60), 31));
      R = 9;
    } else if (b.down) {
      // Lying, it is the same figure at its length.
      paint = (x, y) => figure(who, x * 0.62, y * 1.1, 0.9, [true, true], WHOLE, idle);
    } else {
      const hurts: Hurts = {
        hang: [handWeak(b, 0), handWeak(b, 1)],
        limp: [worst(b, 'leftLeg') >= GRADE.wound, worst(b, 'rightLeg') >= GRADE.wound],
      };
      // A hurt leg: the body dips toward it as it takes the weight.
      const dip = (hurts.limp[1] ? 1 : 0) - (hurts.limp[0] ? 1 : 0);
      if (dip !== 0) {
        at.x -= fy * dip * FIGHT_LOOK.limp.dip * Math.abs(swing);
        at.y += fx * dip * FIGHT_LOOK.limp.dip * Math.abs(swing);
      }
      paint = (x, y) => figure(who, x, y, swing, [held[0] !== null, held[1] !== null], hurts, idle);
    }
    if (!c) {
      for (const h of [0, 1] as const) {
        const it = held[h];
        const p = handAt(s, b, h, alpha);
        if (it && !b.down) drawHeld(g, it, p.x, p.y, fx, fy, v);
      }
    }
    const mx = Math.round(at.x * v.per - v.x0);
    const my = Math.round(at.y * v.per - v.y0);
    const inTiles = (f: (x: number, y: number) => Colour) => (px: number, py: number): Colour => {
      const x = (px + 0.5) / v.per / BIG;
      const y = (py + 0.5) / v.per / BIG;
      return f(x * fx + y * fy, y * fx - x * fy);
    };
    const look = inTiles(paint);
    const rim = edged ? inTiles(edged) : look;
    const k = b.dead ? 0.55 : 1;
    const dot = (px: number, py: number, c: RGB) => {
      g.fillStyle = `rgb(${Math.round(c[0]! * k)},${Math.round(c[1]! * k)},${Math.round(c[2]! * k)})`;
      g.fillRect(px, py, 1, 1);
    };
    for (let py = -R; py < R; py++) {
      for (let px = -R; px < R; px++) {
        let c = look(px, py);
        // A dark line round it, so it reads against any floor.
        if (!c && (rim(px + 1, py) || rim(px - 1, py) || rim(px, py + 1) || rim(px, py - 1))) c = EDGE;
        if (c) dot(mx + px, my + py, c);
      }
    }
    // Each wound at its place: a dark red mark, bigger as it is worse; a binding over a bound one.
    for (const w of b.wounds) {
      let [a, r] = c ? creatureWoundAt(c.kind, w.place) : woundAt(who, w.place);
      if (!c && b.down) [a, r] = [a / 0.62, r / 1.1];
      const wx = mx + Math.floor((a * fx - r * fy) * v.per * BIG);
      const wy = my + Math.floor((a * fy + r * fx) * v.per * BIG);
      const cells = w.grade === GRADE.graze ? 1 : w.grade === GRADE.wound ? 2 : 4;
      for (let i = 0; i < cells; i++) dot(wx + (i % 2), wy + (i >> 1), w.bound && i > 0 ? FIGHT_LOOK.bound : FIGHT_LOOK.wound);
    }
    const hooked = s.items.find((it) => it.at.on === 'hook' && it.at.body === b.id);
    if (hooked && !b.down) {
      const p = hookAt(s, b, alpha);
      drawHeld(g, hooked, p.x, p.y, fx, fy, v);
    }
  }
}
