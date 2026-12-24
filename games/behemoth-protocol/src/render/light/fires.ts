import type { OpenLight, Rgb } from '@html-games/light/webgl';
import { LIGHT } from '../../content/tuning';
import { groundBox, hitched, trailerBox } from '../../sim/behemoth';
import { circleIntersectsBox, closestInBox } from '../../sim/math';
import { poolUnder } from '../../sim/pools';
import { hashSeed } from '../../sim/rng';
import type { World } from '../../sim/world';
import type { Flame } from './drawn';
import { viewX, viewY } from '../../viewTransform';
import { revealed } from '../reveal';

/**
 * What burns, as light (SPEC §11.5 "The lights"; `LIGHT.fire`, `LIGHT.plasma`), for the drawing
 * only: read off the sim's state each frame as the flames and the pools are (render/views/fireView.ts,
 * render/views/poolView.ts), and never anything the sim hides. No Phaser here.
 *
 * Each thing that burns has a part that comes up as it catches and goes down as it dies, kept here
 * after the sim has forgotten it. Fires near one another are gathered: every burning tile, and
 * every pool, in a square of the ground `LIGHT.fire.cell` px on a side is one light at their
 * middle, as big as what burns in it. The squares are fixed to the ground, so the view scrolling
 * changes nothing of them, and a fire joining or leaving one moves and changes its light only as
 * fast as the fire's own part comes up or goes down. What moves (a burning unit, a burning train
 * car, plasma on the hull's treads or the trailer) is a light of its own. Only what stands in the
 * height picture's area counts, coming in and going out as the view moves, the same way.
 *
 * Of those, at most `LIGHT.fire.most` of fire and `LIGHT.plasma.most` of plasma are handed on (so
 * a burning town never leaves a pool dark): the biggest of each, a light already handed keeping its
 * place against a newcomer until that one is `keep` times bigger. One coming into those few
 * or leaving them eases in or out (`slot`), so the bound never makes a light pop. Each breathes,
 * its strength alone (never its place), on its own time.
 *
 * What burns on a unit (its fire, a vehicle's critical flames) is as strong as the unit is drawn
 * (render/reveal.ts), its rank and its shadow's claim untouched. By night one the dark hid comes up
 * with it already alight (it burned in the dark: no catching again), and one it hides goes down
 * with it and is gone when it is; by day one the sim hides goes down where it was last seen.
 */

/** A fire or plasma light as handed to the layer, with the name it keeps from frame to frame. */
export interface FireLight extends OpenLight {
  key: string;
}

/** A pool's light goes down over the last share of its burn, as its picture fades (render/views/poolView.ts `FADE`). */
const POOL_FADE = 0.3;
/** A breath is three slow waves, each this fast (radians a second, at `pace` 1) and this big a share of it. */
const WAVES = [
  { rate: 1.1, share: 0.5 },
  { rate: 2.3, share: 0.3 },
  { rate: 4.7, share: 0.2 },
] as const;

type Kind = typeof LIGHT.fire | typeof LIGHT.plasma | typeof LIGHT.flames;

/** Fire's numbers, plasma's, or a flame's of what section 3 left unlit (`LIGHT.flames`: each its own colour). */
const kindOf = (x: { plasma: boolean; flame?: Rgb }): Kind => (x.flame ? LIGHT.flames : x.plasma ? LIGHT.plasma : LIGHT.fire);
/** Which few a light is counted among: fire, plasma, or the flames. */
const classOf = (x: { plasma: boolean; flame?: Rgb }): number => (x.flame ? 2 : x.plasma ? 1 : 0);

/** One thing that burns: a tile, a unit, a pool, the treads or the trailer over a pool, a train car. */
interface Burning {
  /** Where, in view px. */
  x: number;
  y: number;
  plasma: boolean;
  /** A light of its own (it moves), or gathered with what burns near it. */
  own: boolean;
  /** It lies on the ground (a pool), or stands as high as what burns there. */
  flat: boolean;
  /** A flame of what section 3 left unlit (render/light/drawn.ts `flamesOf`), and its colour. */
  flame?: Rgb;
  /** Its part of a light now, what it is going to, and the most it has been (how fast it comes and goes). */
  part: number;
  goal: number;
  most: number;
  /** How much of the unit it burns on is drawn (render/reveal.ts): 1 for what burns on the ground. */
  share: number;
  /** The frame it was last seen burning. */
  seen: number;
}

/**
 * What burns in one light, summed: its parts, their middle, how far they lie from it on average
 * (`off`: an average, not a root mean square, which would leap as a part comes in from nothing),
 * and how high they stand.
 */
interface Group {
  plasma: boolean;
  flame?: Rgb;
  /** Its unit's share (a light of its own), or 1. */
  share: number;
  w: number;
  x: number;
  y: number;
  off: number;
  h2: number;
}

/** A light handed on: where it is, how big, and how far into the few it has come. */
interface Shown {
  plasma: boolean;
  flame?: Rgb;
  /** 0 to 1: coming in or going out of the few handed on. */
  slot: number;
  /** How much of its unit is drawn, which its strength is that share of (1 for what burns on the ground). */
  share: number;
  x: number;
  y: number;
  z: number;
  reach: number;
  /** Its strength before its breath. */
  base: number;
  color: Rgb;
  /** Its breath's three waves: each one's speed and where in it it starts. */
  rates: number[];
  phases: number[];
}

/** How strong a light is for a sum `w` of what burns in it, and how far along toward its most (0 to 1). */
function gathered(k: Kind, w: number): { strength: number; t: number } {
  const t = 1 - Math.exp(-w / k.gather);
  return { strength: k.strength * t, t };
}

/** A name's own number, for its breath. */
function hashKey(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** A pool's light as its picture shows it: full until the last of its burn, then fading with it. */
function poolLeft(age: number, duration: number): number {
  const life = age / duration;
  return life > 1 - POOL_FADE ? Math.max(0, (1 - life) / POOL_FADE) : 1;
}

export class FireLights {
  /** The light's own clock (it holds while the battle is paused), and the frame count. */
  private time = 0;
  private frame = 0;
  private readonly burning = new Map<number | string, Burning>();
  private readonly shown = new Map<string, Shown>();

  /** Forget everything (the light is not worked at off): a fire is lit afresh, from nothing, when it comes back. */
  clear(): void {
    this.burning.clear();
    this.shown.clear();
  }

  /**
   * `dt` seconds on: what burns in the world now, and the lights for the height picture's `area`
   * (view px), the biggest first. `heightAt` and `groundAt` give the height, in px, of what stands at a point
   * of the view and of the ground there. `flames` are what section 3 left unlit (`LIGHT.flames`):
   * each a light of its own, at most `LIGHT.flames.most` of them, after fire's and plasma's, and
   * never throwing a shadow. The first `room` of the rest throw shadows (what is left of
   * the cap on shadow-throwing lights): which they are follows their size, never their breath.
   */
  lights(dt: number, w: World, area: { x: number; y: number; w: number; h: number }, heightAt: (x: number, y: number) => number, groundAt: (x: number, y: number) => number, room: number, flames: readonly Flame[] = []): FireLight[] {
    const F = LIGHT.fire;
    const P = LIGHT.plasma;
    this.time += dt;
    const frame = ++this.frame;
    const see = (key: number | string, x: number, y: number, size: number, left: number, plasma: boolean, own: boolean, flat = false, flame?: Rgb, share = 1) => {
      const goal = size * Math.min(1, left);
      let b = this.burning.get(key);
      // Coming up with a unit the dark hid, it is alight already.
      if (!b) this.burning.set(key, (b = { x, y, plasma, own, flat, ...(flame ? { flame } : {}), part: share < 1 ? goal : 0, goal: 0, most: 0, share, seen: frame }));
      b.x = x;
      b.y = y;
      b.goal = goal;
      b.most = Math.max(b.most, size);
      b.share = share;
      b.seen = frame;
    };

    // Burning tiles: one that burns itself by what it is; fuel on the ground and a wreck going down over their last seconds.
    const ts = w.terrain.tileSize;
    const sizes: Partial<Record<string, number>> = F.size;
    for (const [key, f] of w.fires) {
      const [sx, sy] = [(f.col + 0.5) * ts, (f.row + 0.5) * ts];
      const size = f.fuel === undefined ? (sizes[w.terrain.tile(f.col, f.row)?.mat ?? 'forest'] ?? F.size.forest) : f.smokes ? F.size.wreck : F.size.fuel;
      see(key, viewX(sx, sy), viewY(sx), size, f.fuel === undefined ? 1 : f.fuel / F.fall, false, false);
    }
    // Burning units the sim shows, as much as each is drawn.
    for (const e of w.enemies) {
      const shown = revealed(e);
      if (e.alive && shown > 0 && e.burn) see(`u${e.id}`, viewX(e.x, e.y), viewY(e.x), F.size.unit * e.def.radius, 1, false, true, false, undefined, shown);
    }
    // A wrecked train car while its fire burns (not one ploughed flat into the ground: render/views/trainView.ts draws none).
    for (const v of w.train?.vehicles ?? []) {
      if (v.alive || v.state === 'gone' || (v.burnsUntil ?? 0) <= w.time) continue;
      const t = w.terrain.tileAt(v.x, v.y);
      if (t && t.mat === 'wreck' && t.state === 'flattened') continue;
      see(`c${v.enemyId}`, viewX(v.x, v.y), viewY(v.x), F.size.train, (v.burnsUntil! - w.time) / F.fall, false, true);
    }
    // Plasma pools, and the plasma burning on the hull's treads and the trailer while they are over one (read off the state, so it does not beat with the pool's ticks).
    const b = w.behemoth;
    const tr = !b.destroyed && w.pools.length > 0 ? hitched(b) : null;
    for (const p of w.pools) {
      const left = poolLeft(p.age, p.pool.duration);
      see(`p${p.id}`, viewX(p.x, p.y), viewY(p.x), P.size.pool * p.pool.radius, left, true, false, true);
      if (!b.destroyed && poolUnder(b, p)) {
        const at = closestInBox(groundBox(b), p.x, p.y);
        see(`h${p.id}`, viewX(at.x, at.y), viewY(at.x), P.size.tread, left, true, true);
      }
      if (tr) {
        const box = trailerBox(tr);
        if (circleIntersectsBox(box, p.x, p.y, p.pool.radius)) {
          const at = closestInBox(box, p.x, p.y);
          see(`t${p.id}`, viewX(at.x, at.y), viewY(at.x), P.size.tread, left, true, true);
        }
      }
    }
    // What section 3 left unlit: each a light of its own, in its own colour.
    for (const f of flames) see(f.key, f.x, f.y, f.size, f.left, false, true, false, f.color, f.shown);

    // Each part toward its goal, at its own pace (none outside the area); gathered by the square it lies in.
    const groups = new Map<string, Group>();
    const members: [Burning, Group][] = [];
    const inside = (x: number, y: number) => x >= area.x && y >= area.y && x < area.x + area.w && y < area.y + area.h;
    for (const [key, t] of this.burning) {
      // Gone from sight while it went down with its unit (by night): gone with it, from as little as one step of the unit's share.
      if (t.seen !== frame && t.share < 1) {
        this.burning.delete(key);
        this.shown.delete(String(key));
        continue;
      }
      const k = kindOf(t);
      const goal = t.seen === frame && inside(t.x, t.y) ? t.goal : 0;
      t.part = goal > t.part ? Math.min(goal, t.part + (dt * t.most) / k.rise) : Math.max(goal, t.part - (dt * t.most) / k.fall);
      if (t.part <= 0) {
        if (t.seen !== frame) this.burning.delete(key);
        continue;
      }
      const name = t.own ? String(key) : `${t.plasma ? 'p' : 'f'}${Math.floor(t.x / F.cell)},${Math.floor(t.y / F.cell)}`;
      let g = groups.get(name);
      if (!g) groups.set(name, (g = { plasma: t.plasma, ...(t.flame ? { flame: t.flame } : {}), share: t.share, w: 0, x: 0, y: 0, off: 0, h2: 0 }));
      const h = t.flat ? groundAt(t.x, t.y) : heightAt(t.x, t.y);
      g.w += t.part;
      g.x += t.part * t.x;
      g.y += t.part * t.y;
      g.h2 += t.part * h * h;
      members.push([t, g]);
    }
    for (const g of groups.values()) [g.x, g.y] = [g.x / g.w, g.y / g.w];
    for (const [t, g] of members) g.off += t.part * Math.hypot(t.x - g.x, t.y - g.y);

    // The few handed on: the biggest of fire, of plasma, and of the flames, one already handed holding its place against a newcomer until it is `keep` times bigger.
    const ranked = [...groups].map(([name, g]) => ({ name, g, size: gathered(kindOf(g), g.w).strength * (this.shown.has(name) ? F.keep : 1) }));
    ranked.sort((a, c) => c.size - a.size || (a.name < c.name ? -1 : 1));
    const few = [F, P, LIGHT.flames].flatMap((k, c) => ranked.filter((r) => classOf(r.g) === c).slice(0, k.most));
    const wanted = new Set(few.map((r) => r.name));
    const held = [0, 0, 0];
    for (const [name, s] of this.shown) {
      if (!wanted.has(name)) s.slot -= dt / F.slot;
      if (s.slot <= 0) this.shown.delete(name);
      else held[classOf(s)]!++;
    }
    for (const { name, g } of few) {
      let s = this.shown.get(name);
      const k = kindOf(g);
      const { x, y } = g;
      const z = Math.sqrt(g.h2 / g.w) + k.z;
      if (!s) {
        if (held[classOf(g)]! >= k.most) continue;
        held[classOf(g)]!++;
        const h = hashKey(name);
        const rates = WAVES.map((wave, i) => wave.rate * (0.7 + (0.6 * (hashSeed(h, i) & 0xff)) / 255));
        const phases = WAVES.map((_, i) => ((hashSeed(h, i + 3) & 0xffff) / 0xffff) * Math.PI * 2);
        // One coming up with a unit the dark hid takes its place at once: its share eases it in.
        this.shown.set(name, (s = { plasma: g.plasma, ...(g.flame ? { flame: g.flame } : {}), slot: g.share < 1 ? 1 : 0, share: g.share, x, y, z, reach: 0, base: 0, color: [0, 0, 0], rates, phases }));
      }
      s.slot = Math.min(1, s.slot + dt / F.slot);
      s.share = g.share;
      const { strength, t } = gathered(k, g.w);
      s.x = x;
      s.y = y;
      s.z += Math.max(-F.climb * dt, Math.min(F.climb * dt, z - s.z));
      s.reach = k.reach + k.grow * Math.sqrt(g.w) + k.spread * (g.off / g.w);
      s.base = strength;
      // Fire toward amber as it grows; plasma its one violet; a flame its own.
      const mix = (i: number) => (g.flame ? g.flame[i]! : g.plasma ? P.color[i]! : F.color[i]! + (F.big[i]! - F.color[i]!) * t);
      s.color = [mix(0), mix(1), mix(2)];
    }

    // The biggest first, by their size alone, so which throw shadows never follows a breath; the flames after fire and plasma.
    const out = [...this.shown]
      .map(([key, s]) => ({ key, s, rank: s.base * s.slot }))
      .filter((l) => l.rank > 0)
      .sort((a, c) => +!!a.s.flame - +!!c.s.flame || c.rank - a.rank || (a.key < c.key ? -1 : 1));
    return out.map(({ key, s, rank }, i): FireLight => {
      const k = kindOf(s);
      const wave = WAVES.reduce((sum, wv, j) => sum + wv.share * Math.sin(this.time * k.pace * s.rates[j]! + s.phases[j]!), 0);
      return { key, x: s.x, y: s.y, z: s.z, color: s.color, strength: rank * (1 + k.breath * wave) * s.share, add: k.add, reach: s.reach, shadows: !s.flame && i < room };
    });
  }
}
