import type { OpenLight, OpenLine, Rgb, Sun } from '@html-games/light/webgl';
import type { TimeOfDay } from '../../config';
import { CONDITION, LIGHT } from '../../content/tuning';
import { hullToWorld, type BehemothState } from '../../sim/behemoth';
import type { Civilian } from '../../sim/civilians';
import type { Enemy, LaserLane } from '../../sim/entities';
import { hashSeed } from '../../sim/rng';
import { viewX, viewY } from '../../viewTransform';
import { FLAME_RAMP } from '../effects/flameField';
import { hullLampsOf } from '../lit';
import { revealed } from '../reveal';

/**
 * The battle's lights (SPEC §11.5 "The lights"), for the drawing only: the sun on its arc by the
 * time of day, and what the battle makes (an explosion, a muzzle flash, the heavy laser tower's
 * beam), each a light of its own colour for as long as the thing itself is drawn. Their numbers are `LIGHT` (content/tuning.ts).
 * Positions are the view's (game pixels, as the pictures are drawn); no Phaser here.
 */

/** The times a clear battle's seed can give it. */
export const DAY_TIMES = ['morning', 'noon', 'afternoon'] as const satisfies readonly TimeOfDay[];

/**
 * A clear battle's time of day, from its seed: a hash of the seed alone, so it takes nothing from
 * the streams the sim draws on and the battle plays the same whatever it comes to.
 */
export function timeOfDay(seed: number): (typeof DAY_TIMES)[number] {
  return DAY_TIMES[hashSeed(seed, 0x5a17) % DAY_TIMES.length]!;
}

const rgb = (c: readonly number[]): Rgb => [c[0] ?? 0, c[1] ?? 0, c[2] ?? 0];
const RAD = Math.PI / 180;

/**
 * Where the sun stands `along` degrees from the top of its arc (`LIGHT.arc`): its bearing, in
 * degrees clockwise from straight up the screen (90 is the right), and its height over the
 * horizon. The arc is a great circle through the horizon on the right, the point `noon` degrees up
 * due ahead, and the horizon on the left.
 */
export function onArc(along: number): { bearing: number; height: number } {
  const top = LIGHT.arc.noon * RAD;
  const a = along * RAD;
  // Toward the right of the screen, up it, and up off the ground.
  const [right, ahead, up] = [-Math.sin(a), Math.cos(a) * Math.cos(top), Math.cos(a) * Math.sin(top)];
  return { bearing: (Math.atan2(right, ahead) / RAD + 360) % 360, height: Math.asin(up) / RAD };
}

/** The sun (or the moon) at a time of day, as the light package takes it. */
export function sunOf(time: TimeOfDay): Sun {
  const s = LIGHT.sun[time];
  const at = onArc(s.along);
  return { bearing: at.bearing * RAD, elevation: at.height * RAD, color: rgb(s.color), strength: s.strength, sky: rgb(s.sky) };
}

const luma = (c: Rgb) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/**
 * A storm's light (SPEC §11.5 "Storms"; `LIGHT.storm`): `sun` and `least`, the battle's own time of
 * day's, dimmed and flattened by how stormy it is. `storm` is how far the battle is lit as a storm
 * (0 clear, 1 a storm: eased by the battle's light when the weather is switched live), `squall` how
 * hard it blows (0 between squalls, 1 at a squall's height). The sun keeps `sun` of its strength,
 * the sky is raised by the sun's light the cloud scatters (in the sun's colour, so the light keeps
 * the time of day's) until open ground takes `open` of the clear light (never lowered), the sun is
 * lifted `high` of the way to overhead (shorter shadows), the least light is `least` times its
 * own, and the sun's and the sky's colour lean `tint` of the way toward `haze` (the storm's own
 * colour, at their own brightness), each number between `LIGHT.storm.calm`'s and `squall`'s by
 * `squall`, and between the clear day's and that by `storm`. At `storm` 0, `sun` and `least` as
 * they are. Pure.
 */
export function overcast(sun: Sun, least: number, storm: number, squall: number, haze: Rgb): { sun: Sun; least: number } {
  if (storm <= 0) return { sun, least };
  const { calm, squall: height } = LIGHT.storm;
  /** A number of the storm's light, from the clear day's (`clear`) by how stormy it is. */
  const at = (k: keyof typeof calm, clear: number) => clear + (calm[k] + (height[k] - calm[k]) * squall - clear) * storm;
  const strength = sun.strength * at('sun', 1);
  const lc = luma(sun.color);
  const ls = luma(sun.sky);
  // What the cloud scatters of the sun into the sky, in the sun's colour, so the light keeps the time of day's: enough to bring open ground (the sky and the sun on level ground) to `open` of the clear light's.
  const fill = Math.max(0, (at('open', 1) * (ls + sun.strength * lc) - ls - strength * lc) / Math.max(lc, 1e-6));
  const t = at('tint', 0);
  const lean = (c: Rgb): Rgb => {
    const k = luma(c) / Math.max(luma(haze), 1e-6);
    return rgb([0, 1, 2].map((i) => c[i]! + (haze[i]! * k - c[i]!) * t));
  };
  const elevation = sun.elevation + (Math.PI / 2 - sun.elevation) * at('high', 0);
  return { sun: { bearing: sun.bearing, elevation, color: lean(sun.color), strength, sky: lean(rgb(sun.sky.map((c, i) => c + sun.color[i]! * fill))) }, least: least * at('least', 1) };
}

interface Lit {
  /** Its name from frame to frame (render/light/fade.ts). */
  key: string;
  light: OpenLight;
  age: number;
  /** Seconds at full strength, then seconds fading to nothing. */
  hold: number;
  fade: number;
}

/** An EMP pulse rolling out (`BattleLights.emp`). */
interface Pulse {
  n: number;
  x: number;
  y: number;
  radius: number;
  sweep: number;
  linger: number;
  age: number;
}

/** A light with its name (render/light/fade.ts). */
export interface Keyed {
  key: string;
  light: OpenLight;
}

/** `FLAME_RAMP`'s colour at `heat`, eased between its bands, and toward white past its hottest (a light's colour: 0 to 1 a channel). */
export function rampColor(heat: number): Rgb {
  const stops = [...FLAME_RAMP.map((s) => ({ heat: s.heat, c: [(s.color >> 16) & 0xff, (s.color >> 8) & 0xff, s.color & 0xff].map((v) => v / 255) })), { heat: 255, c: [1, 1, 1] }];
  if (heat <= stops[0]!.heat) return rgb(stops[0]!.c);
  const j = stops.findIndex((s) => s.heat >= heat);
  if (j < 0) return [1, 1, 1];
  const [a, b] = [stops[j - 1]!, stops[j]!];
  const t = (heat - a.heat) / (b.heat - a.heat);
  return rgb([0, 1, 2].map((i) => a.c[i]! + (b.c[i]! - a.c[i]!) * t));
}

/** The explosions, muzzle flashes, EMP pulses, and the detonation alight now: each added as its effect is drawn (render/effects/effects.ts, in sim coordinates), and gone when its time is up. */
export class BattleLights {
  private readonly lit: Lit[] = [];
  private readonly pulses: Pulse[] = [];
  private bang: { x: number; y: number; age: number } | null = null;
  /** The lightning strikes alight: where each came down, the legs it leapt along (view coordinates), and its age. */
  private strikes: { n: number; points: { x: number; y: number }[]; age: number }[] = [];
  private made = 0;

  /** An explosion of this blast radius, its fireball swelling for `seconds`. */
  blast(x: number, y: number, radius: number, seconds: number): void {
    const b = LIGHT.blast;
    const light = { x: viewX(x, y), y: viewY(x), z: b.z, color: rgb(b.color), strength: b.strength, add: b.add, reach: Math.max(b.min, radius * b.reach), shadows: true };
    this.lit.push({ key: `blast:${this.made++}`, light, age: 0, hold: seconds, fade: b.after });
  }

  /** A muzzle flash drawn for `seconds`: a main gun's, any other gun's, or a rifle's. */
  flash(x: number, y: number, size: 'big' | 'small' | 'rifle', seconds: number): void {
    const f = LIGHT.flash;
    const light = { x: viewX(x, y), y: viewY(x), z: f.z, color: rgb(f.color), strength: f[size].strength, add: f.add, reach: f[size].reach, shadows: true };
    this.lit.push({ key: `flash:${this.made++}`, light, age: 0, hold: seconds, fade: 0 });
  }

  /** An EMP pulse from (x, y) out to `radius`: its front crossing in `sweep` seconds, its edge left glowing `linger` seconds more (render/effects/effects.ts `EMP_FX`). */
  emp(x: number, y: number, radius: number, sweep: number, linger: number): void {
    this.pulses.push({ n: this.made++, x: viewX(x, y), y: viewY(x), radius, sweep, linger, age: 0 });
  }

  /** The reactor's detonation at the hull's last place. */
  detonation(x: number, y: number): void {
    this.bang = { x: viewX(x, y), y: viewY(x), age: 0 };
  }

  /** A lightning strike (sim coordinates): it came down at the first of `points`, and leapt on through the rest. */
  strike(points: readonly { x: number; y: number }[]): void {
    if (points.length > 0) this.strikes.push({ n: this.made++, points: points.map((p) => ({ x: viewX(p.x, p.y), y: viewY(p.x) })), age: 0 });
  }

  /** `dt` seconds on: what has had its time goes out. */
  step(dt: number): void {
    for (let i = this.lit.length - 1; i >= 0; i--) {
      const l = this.lit[i]!;
      l.age += dt;
      if (l.age >= l.hold + l.fade) this.lit.splice(i, 1);
    }
    for (let i = this.pulses.length - 1; i >= 0; i--) {
      const p = this.pulses[i]!;
      p.age += dt;
      if (p.age >= p.sweep + p.linger) this.pulses.splice(i, 1);
    }
    for (const k of this.strikes) k.age += dt;
    this.strikes = this.strikes.filter((k) => k.age < CONDITION.lightning.flash);
    if (this.bang) {
      this.bang.age += dt;
      if (this.bang.age >= LIGHT.detonation.hold + LIGHT.detonation.fall) this.bang = null;
    }
  }

  /** The explosions and flashes now with their names, the strongest first: a fading one at what is left of its strength. */
  keyed(): Keyed[] {
    return this.lit
      .map(({ key, light, age, hold, fade }) => ({ key, light: { ...light, strength: light.strength * (age <= hold ? 1 : 1 - (age - hold) / fade) } }))
      .sort((a, b) => b.light.strength - a.light.strength);
  }

  /** The lights now, the strongest first (the light package takes only so many): a fading one at what is left of its strength. */
  lights(): OpenLight[] {
    return this.keyed().map((k) => k.light);
  }

  /**
   * Each EMP pulse's light (`LIGHT.emp`): its lights round the ring's front, which goes out as the
   * picture's does (a quadratic ease out over `sweep`, from a twentieth of the radius), at full
   * while it crosses and going down smoothly with the edge it leaves over `linger`. Its coming in
   * is the fade's (render/light/fade.ts). The lights stand at fixed bearings, so each one moves
   * straight out.
   */
  empLights(): Keyed[] {
    const E = LIGHT.emp;
    return this.pulses.flatMap((p) => {
      const u = Math.min(1, p.age / p.sweep);
      const r = p.radius * (0.05 + 0.95 * (1 - (1 - u) * (1 - u)));
      const v = Math.max(0, (p.age - p.sweep) / p.linger);
      const left = 1 - v * v * (3 - 2 * v);
      const reach = Math.max(E.min, ((2 * Math.PI * r) / E.lights) * E.reach);
      return Array.from({ length: E.lights }, (_, i): Keyed => {
        const a = ((i + 0.5) / E.lights) * Math.PI * 2;
        return { key: `emp:${p.n}:${i}`, light: { x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r, z: E.z, color: rgb(E.color), strength: E.strength * left, add: E.add, reach, shadows: false } };
      });
    });
  }

  /**
   * The lightning strikes' light (SPEC §11.5 "Storms"; `LIGHT.strike`): each a white light with a
   * little blue `z` px over where it came down, throwing shadows, and each leg it leapt along a line
   * of light (`leap`, none); all as `strikeShare` has it, for the sim's flash and no longer.
   */
  strikeLights(): { lights: Keyed[]; lines: (OpenLine & { key: string })[] } {
    const S = LIGHT.strike;
    const lights: Keyed[] = [];
    const lines: (OpenLine & { key: string })[] = [];
    for (const k of this.strikes) {
      const share = strikeShare(k.age);
      const at = k.points[0]!;
      lights.push({ key: `strike:${k.n}`, light: { x: at.x, y: at.y, z: S.z, color: rgb(S.color), strength: S.strength * share, add: S.add, reach: S.reach, shadows: true } });
      const L = S.leap;
      for (let i = 1; i < k.points.length; i++) {
        const [a, b] = [k.points[i - 1]!, k.points[i]!];
        lines.push({ key: `strike:${k.n}:${i}`, x0: a.x, y0: a.y, x1: b.x, y1: b.y, z: L.z, color: rgb(S.color), strength: L.strength * share, add: L.add, reach: L.reach, shadows: false });
      }
    }
    return { lights, lines };
  }

  /**
   * The detonation's light (`LIGHT.detonation`): white-hot at `strength` for `hold` seconds, then
   * down over `fall` (a smooth ease, never a strobe) as it cools through the fireball's
   * colours from white to its dark red; null when it is out.
   */
  detonationLight(): Keyed | null {
    if (!this.bang) return null;
    const D = LIGHT.detonation;
    const u = Math.min(1, Math.max(0, (this.bang.age - D.hold) / D.fall));
    const heat = 255 - (255 - FLAME_RAMP[1]!.heat) * u;
    return { key: 'detonation', light: { x: this.bang.x, y: this.bang.y, z: D.z, color: rampColor(heat), strength: D.strength * (1 - u * u * (3 - 2 * u)), add: D.add, reach: D.reach, shadows: true } };
  }
}

/**
 * How much of a strike's light is left `age` seconds after it came down (`LIGHT.strike`): full for
 * `hold`, down to `dip` by `dipAt`, back up to `again` by `againAt` (one softer flicker), then down
 * to nothing, easing out, at the sim's flash's end (`CONDITION.lightning.flash`).
 */
export function strikeShare(age: number): number {
  const S = LIGHT.strike;
  const end = CONDITION.lightning.flash;
  const between = (t0: number, t1: number, a: number, b: number) => a + (b - a) * Math.min(1, Math.max(0, (age - t0) / Math.max(t1 - t0, 1e-6)));
  if (age < 0 || age >= end) return 0;
  if (age <= S.hold) return 1;
  if (age <= S.dipAt) return between(S.hold, S.dipAt, 1, S.dip);
  if (age <= S.againAt) return between(S.dipAt, S.againAt, S.dip, S.again);
  const u = (age - S.againAt) / Math.max(end - S.againAt, 1e-6);
  return S.again * (1 - u) * (1 - u);
}

/** The heavy laser towers' beams as lights along their length: each from its emitter to where it touches the ground now, while it burns. */
export function beamLines(lanes: readonly LaserLane[]): (OpenLine & { key: string })[] {
  const b = LIGHT.beam;
  const out: (OpenLine & { key: string })[] = [];
  for (const l of lanes) {
    if (l.done || l.phase !== 'beam') continue;
    const len = Math.hypot(l.x1 - l.sx, l.y1 - l.sy) || 1;
    const tx = l.sx + ((l.x1 - l.sx) * l.d) / len;
    const ty = l.sy + ((l.y1 - l.sy) * l.d) / len;
    // The lane runs straight out from the emitter, so `clear` further along it is still on the beam.
    const x0 = l.x0 + ((l.x1 - l.sx) * b.clear) / len;
    const y0 = l.y0 + ((l.y1 - l.sy) * b.clear) / len;
    out.push({ key: `tower:${l.id}`, x0: viewX(x0, y0), y0: viewY(x0), x1: viewX(tx, ty), y1: viewY(tx), z: b.z, color: rgb(b.color), strength: b.strength, add: b.add, reach: b.reach, shadows: true });
  }
  return out;
}

/** The dev console's test lights: eight that throw shadows, in a ring round a point of the view, each its own colour. */
export function testLights(x: number, y: number): OpenLight[] {
  const t = LIGHT.test;
  return Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * Math.PI * 2;
    const color: Rgb = [1, 0.75 + 0.25 * Math.cos(a * 2), 0.6 + 0.4 * Math.sin(a)];
    return { x: x + Math.cos(a) * t.ring, y: y + Math.sin(a) * t.ring, z: t.z, color, strength: t.strength, add: t.add, reach: t.reach, shadows: true };
  });
}

/**
 * The Behemoth's spotlights (`LIGHT.lamps`; SPEC §11.5 "Searchlights"), each a light that throws its
 * beam one way: two on the prow's shoulders along the hull's heading, one on the main turret's roof
 * along its aim. A lamp goes out with what carries it: all three with the hull (destroyed, or its
 * reactor dead: no power), the turret's with the turret (its ring's main slot destroyed, when the
 * turret is drawn a charred stub). No beam carries further than `sight` (how far the sim lets the
 * player see, from the hull's middle; null for no limit): the picture shows nothing the sim hides.
 *
 * Where the lamps sit is `LIGHT.lamps`' (the Class II's), but for a hull whose lit pictures say
 * its own places (`hullLampsOf`, render/lit/family.ts `hullLamps`): those go over `LIGHT.lamps`'.
 */
export function lampLights(b: BehemothState, sight: number | null): OpenLight[] {
  if (b.destroyed || b.reactor.hp <= 0) return [];
  const { color, strength, add } = LIGHT.lamps;
  const own = hullLampsOf(b.chassis.id);
  const prow = { ...LIGHT.lamps.prow, ...own?.prow };
  const turret = { ...LIGHT.lamps.turret, ...own?.turret };
  // A lamp at a point of the hull (x forward, y to the right), its beam `turn` radians clockwise of the hull's heading.
  const lamp = (at: { x: number; y: number }, turn: number, l: typeof prow | typeof turret): OpenLight => {
    const p = hullToWorld(b, at);
    return {
      x: viewX(p.x, p.y),
      y: viewY(p.x),
      z: l.z,
      color: rgb(color),
      strength,
      add,
      reach: Math.max(1, Math.min(l.reach, (sight ?? Infinity) - Math.hypot(at.x, at.y))),
      shadows: true,
      // Clockwise from up the screen, which is the sim's forward: the sim's own angle.
      spot: { bearing: b.heading + turn, spread: l.spread * RAD, edge: l.edge * RAD },
    };
  };
  const front = b.chassis.length / 2 - prow.inset;
  const lamps = [-1, 1].map((side) => lamp({ x: front, y: side * prow.side }, side * prow.splay * RAD, prow));
  const ring = b.turrets[0];
  const main = ring && b.hardpoints.find((h) => h.slot.id === ring.def.slot);
  if (ring && !(main && main.integrity.hp <= 0)) {
    const [c, s] = [Math.cos(ring.angle), Math.sin(ring.angle)];
    lamps.push(lamp({ x: ring.def.pivot.x + turret.forward * c - turret.side * s, y: ring.def.pivot.y + turret.forward * s + turret.side * c }, ring.angle, turret));
  }
  return lamps;
}

/**
 * The headlights of the enemy's vehicles (`LIGHT.headlights`; SPEC §11.5 "Headlights"): for each
 * living vehicle of a kind that has them, a pair of short beams ahead of it, turning as it turns. A
 * wreck has none, nor a vehicle the sim hides, nor one past `sight` from the hull (how far the sim
 * lets the player see; null for no limit): the picture gives away nothing the sim keeps dark. Each
 * pair is as strong as its vehicle is drawn (render/reveal.ts), so by night it comes up and goes
 * down with a vehicle the dark hid; its key and its place in the order are its own as ever.
 *
 * They come last for shadows: only `room` of them throw any (what is left of the cap on
 * shadow-throwing lights after the battle's own lights and the hull's spotlights), the vehicles
 * nearest the hull first; the rest light the ground without.
 */
export function headlights(enemies: readonly Enemy[], b: BehemothState, sight: number | null, room: number): OpenLight[] {
  return keyedHeadlights(enemies, b, sight, room).map((k) => k.light);
}

/** `headlights`, each with its name: its vehicle and its side. */
export function keyedHeadlights(enemies: readonly Enemy[], b: BehemothState, sight: number | null, room: number): Keyed[] {
  const { color, strength, add, reach, spread, edge } = LIGHT.headlights;
  const kinds: Partial<Record<string, { forward: number; side: number; z: number }>> = LIGHT.headlights.kinds;
  const far = (e: Enemy) => Math.hypot(e.x - b.x, e.y - b.y);
  return enemies
    .filter((e) => e.alive && revealed(e) > 0 && kinds[e.def.id] && (sight === null || far(e) <= sight))
    .sort((a, c) => far(a) - far(c))
    .flatMap((e) => {
      const at = kinds[e.def.id]!;
      const [c, s] = [Math.cos(e.heading), Math.sin(e.heading)];
      const shown = revealed(e);
      return [-1, 1].map((side): Keyed => {
        const [x, y] = [e.x + at.forward * c - side * at.side * s, e.y + at.forward * s + side * at.side * c];
        return { key: `head:${e.id}:${side}`, light: { x: viewX(x, y), y: viewY(x), z: at.z, color: rgb(color), strength: strength * shown, add, reach, shadows: room-- > 0, spot: { bearing: e.heading, spread: spread * RAD, edge: edge * RAD } } };
      });
    });
}

/**
 * The civilian traffic's headlights (`LIGHT.traffic`; SPEC §11.5 "Headlights"): a pair of short
 * beams ahead of each car under way (`World.civilians`, sim/civilians.ts: a car is in it only while
 * it drives; parked again, run down, got away, or left behind the frame, it is gone, and so are its
 * lamps), turning as it turns, at the sim's place, whatever its speed, so a car that slows at a
 * corner or stands a moment keeps them. A parked car is a tile and is never here. Only the `most`
 * nearest the hull are lit; none throws a shadow. The sim never hides a car, so no sight cuts them.
 */
export function trafficLights(civilians: readonly Civilian[], b: BehemothState): Keyed[] {
  const { color, strength, add, reach, spread, edge, forward, side: aside, z, most } = LIGHT.traffic;
  // The nearest few, kept in order as the list is gone through once: the frame grows with the cars lit, not the cars on the field.
  const near: { c: Civilian; d: number }[] = [];
  for (const c of most > 0 ? civilians : []) {
    const d = (c.x - b.x) ** 2 + (c.y - b.y) ** 2;
    if (near.length === most && d >= near[most - 1]!.d) continue;
    let i = near.length;
    while (i > 0 && near[i - 1]!.d > d) i--;
    near.splice(i, 0, { c, d });
    if (near.length > most) near.pop();
  }
  return near.flatMap(({ c }) => {
    const [cos, sin] = [Math.cos(c.heading), Math.sin(c.heading)];
    return [-1, 1].map((side): Keyed => {
      const [x, y] = [c.x + forward * cos - side * aside * sin, c.y + forward * sin + side * aside * cos];
      return { key: `car:${c.id}:${side}`, light: { x: viewX(x, y), y: viewY(x), z, color: rgb(color), strength, add, reach, shadows: false, spot: { bearing: c.heading, spread: spread * RAD, edge: edge * RAD } } };
    });
  });
}
