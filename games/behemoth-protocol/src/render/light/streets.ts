import type { OpenLight, Rgb } from '@html-games/light/webgl';
import { LIGHT } from '../../content/tuning';
import type { MonolithState } from '../../sim/monolith';
import { hashSeed } from '../../sim/rng';
import { viewX, viewY } from '../../viewTransform';
import type { StreetLamp, StreetLamps } from './streetLamps';
import { underMonolith } from './lamps';
import { Pools, type Pool } from './pools';

/**
 * The streetlights (SPEC §11.5 "The lights" *Streetlights*; docs/features/12-streetlights.md
 * "Streetlights"): the lamps of the battle's posts (render/light/streetLamps.ts, which places and fells
 * them), by night. Every standing working lamp (and in the wasteland, every one still alight) is a
 * cheap pool on the ground (render/light/pools.ts); the `LIGHT.street.full` nearest the hull are
 * also full lights, handed to the layer through the battle's fade, so what passes under them is lit
 * from above and throws a shadow. While a lamp's full light holds `place` of itself (the fade's
 * ease, 0 to 1), its pool holds the rest, `1 − place`: on bare road the two are the same light, so
 * the change between them is not seen. A felled lamp, and one the Monolith's body covers, goes out
 * over `LIGHT.street.fall` seconds, full or cheap; the wasteland's alight ones flicker, each in its
 * own time. Whether the kind is lit (`Lamps.on('street')`) eases the whole picture in and out over
 * the fade's length and costs nothing a lamp. Nothing here asks the time, the weather, or a lever.
 * No Phaser, no randomness: the flicker is the lamp's key, the battle's seed, and its clock.
 */

/** A lamp the light holds: its post, where its light hangs in the view, and how far it is alight. */
interface Lamp {
  post: StreetLamp;
  x: number;
  y: number;
  pool: Pool;
  /** One of the wasteland's that still light: it flickers. */
  sick: boolean;
  /** Its own name's number, for its flicker. */
  hash: number;
  /** Standing and not under the Monolith's body: its light is wanted. */
  on: boolean;
  /** How far alight it is, 0 to 1, falling over `LIGHT.street.fall` once it is not `on`. */
  level: number;
  /** Its level times its flicker now. */
  now: number;
}

/** Rows of the view a bucket of lamps holds (for the nearest to the hull, and the Monolith's prow). */
const CELL = 64;
/** Game pixels of the pools' picture past the light picture on every side, so a shaking camera works nothing again. */
const POOL_MARGIN = 8;

const rgb = (c: readonly number[]): Rgb => [c[0] ?? 0, c[1] ?? 0, c[2] ?? 0];

function hashKey(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * How bright a flickering lamp is at `t` seconds, 0 to 1, for its number `h` (its key's, with the
 * battle's seed) (`LIGHT.street.flicker`). Its time is cut into spans of its own length (`cell` s,
 * three quarters to five quarters of it by lamp, and started at a place of its own); each span, by
 * its number, holds steady, dips and comes back (smoothly, by `depth`), or stutters: one to three
 * moments out (`out` s, `gap` s apart at half), then catches again over `catch` s. Never a stutter
 * in a span after one in either of the two before it, so no more than three outs come within a
 * second and none are evenly spaced: never a regular blink and never a strobe.
 */
export function flicker(h: number, t: number): number {
  const F = LIGHT.street.flicker;
  const [depth0, depth1] = [F.depth[0]!, F.depth[1]!];
  const [out0, out1] = [F.out[0]!, F.out[1]!];
  const [gap0, gap1] = [F.gap[0]!, F.gap[1]!];
  const u = (...k: number[]) => (hashSeed(h, ...k) & 0xffff) / 0xffff;
  const len = F.cell * (0.75 + 0.5 * u(1));
  const tt = t + len * 8 * u(2);
  const n = Math.floor(tt / len);
  const s = tt - n * len;
  const stutters = (m: number) => u(3, m) < F.stutter;
  const kind = stutters(n) && !stutters(n - 1) && !stutters(n - 2) ? 'stutter' : u(3, n) < F.stutter + F.dip ? 'dip' : 'hold';
  if (kind === 'hold') return 1;
  if (kind === 'dip') {
    const depth = depth0 + (depth1 - depth0) * u(4, n);
    const k = Math.sin((Math.PI * s) / len);
    return 1 - depth * k * k;
  }
  const outs = 1 + (hashSeed(h, 5, n) % 3);
  const spans: number[] = [];
  for (let i = 0; i < outs; i++) {
    spans.push(out0 + (out1 - out0) * u(6, n, i));
    if (i < outs - 1) spans.push(gap0 + (gap1 - gap0) * u(7, n, i));
  }
  const all = spans.reduce((a, b) => a + b, 0) + F.catch;
  let at = s - Math.max(0, len - all) * u(8, n);
  if (at < 0) return 1;
  for (let i = 0; i < spans.length; i++) {
    if (at < spans[i]!) return i % 2 === 0 ? 0 : 0.5;
    at -= spans[i]!;
  }
  if (at >= F.catch) return 1;
  const k = at / F.catch;
  return 0.3 + 0.7 * k * k * (3 - 2 * k);
}

/** The battle's streetlights: the lamps it holds, their pools, and the full lights they offer. */
export class StreetLights {
  /** The cheap pools, a view's picture of them (null until a battle with posts is first lit). */
  pools: Pools | null = null;
  /** How far the kind is lit, 0 to 1: the pools are laid at this much of themselves, the full lights handed at it. */
  shown = 0;
  /** The lamps offered as full lights this frame, nearest the hull first. */
  full: string[] = [];
  private readonly lamps = new Map<string, Lamp>();
  private readonly cells = new Map<number, Lamp[]>();
  /** Lamps whose level is on its way down (or the full lights' and the flickers', whose pool share follows each frame). */
  private readonly moving = new Set<Lamp>();
  private readonly flickers = new Set<Lamp>();
  private version = -1;
  private from: StreetLamps | null = null;
  private first = true;

  constructor(
    /** The light picture's size, game pixels: the pools' picture is it and a margin. */
    private readonly size: { w: number; h: number },
  ) {}

  /** Everything forgotten (the light not worked, at off): the next frame starts where it is wanted. */
  clear(): void {
    this.lamps.clear();
    this.cells.clear();
    this.moving.clear();
    this.flickers.clear();
    this.pools?.clear();
    this.version = -1;
    this.from = null;
    this.full = [];
    this.shown = 0;
    this.first = true;
  }

  /**
   * One frame, `dt` on: the posts as `street` holds them, lit or not (`lit`: the one answer for the
   * kind), the hull at (hx, hy) of the view, the Monolith, the battle's seed and clock. Gives the full
   * lights to offer, the nearest the hull first, each with its key (none once the kind is out).
   */
  step(dt: number, street: StreetLamps | null, lit: boolean, hx: number, hy: number, monolith: MonolithState | null, fieldW: number, seed: number, time: number): { key: string; light: OpenLight }[] {
    const want = lit ? 1 : 0;
    this.shown = this.first ? want : want > this.shown ? Math.min(want, this.shown + dt / LIGHT.fade.seconds) : Math.max(want, this.shown - dt / LIGHT.fade.seconds);
    this.first = false;
    if (this.shown <= 0 || !street) {
      // Out, or no posts: nothing is worked, and what was held is let go (lit again, it is taken up afresh).
      if (this.lamps.size || this.from) this.clear();
      return [];
    }
    if (street !== this.from || street.version !== this.version) this.sync(street, seed);
    // What the Monolith's body has come over goes out: only the lamps by its prow line are looked at.
    if (monolith) {
      const line = viewY(monolith.x);
      for (let c = Math.floor((line - 8) / CELL); c <= Math.floor((line + CELL) / CELL); c++) {
        for (const l of this.cells.get(c) ?? []) if (l.on && underMonolith(monolith, fieldW, l.x, l.y)) this.out(l);
      }
    }
    for (const l of this.moving) {
      if (!l.on) l.level = Math.max(0, l.level - dt / LIGHT.street.fall);
      l.now = l.level;
    }
    for (const l of this.flickers) l.now = l.level * flicker(l.hash, time);
    // The nearest few to the hull still alight, by the buckets outward from its own.
    const most = LIGHT.street.full;
    const near: { l: Lamp; d: number }[] = [];
    const c0 = Math.floor(hy / CELL);
    const far = Math.ceil(this.size.h / CELL);
    for (let k = 0; k <= far && most > 0; k++) {
      if (near.length === most && (k - 1) * CELL > Math.sqrt(near[most - 1]!.d)) break;
      for (const c of k === 0 ? [c0] : [c0 - k, c0 + k]) {
        for (const l of this.cells.get(c) ?? []) {
          if (l.level <= 0) continue;
          const d = (l.x - hx) ** 2 + (l.y - hy) ** 2;
          if (near.length === most && d >= near[most - 1]!.d) continue;
          let i = near.length;
          while (i > 0 && (near[i - 1]!.d > d || (near[i - 1]!.d === d && near[i - 1]!.l.post.key > l.post.key))) i--;
          near.splice(i, 0, { l, d });
          if (near.length > most) near.pop();
        }
      }
    }
    // The full lights' pools follow their place each frame, as do those that were full last frame.
    for (const key of this.full) {
      const l = this.lamps.get(key);
      if (l) this.moving.add(l);
    }
    this.full = near.map(({ l }) => l.post.key);
    for (const { l } of near) this.moving.add(l);
    return near.map(({ l }) => {
      const s = l.sick ? LIGHT.street.sick : LIGHT.street;
      return { key: l.post.key, light: { x: l.x, y: l.y, z: l.post.z, color: rgb(s.color), strength: s.strength * l.now * this.shown, add: s.add, reach: LIGHT.street.reach, shadows: true } };
    });
  }

  /**
   * After the fade has handed the full lights: each lamp whose share may have moved gets its pool at
   * its level less what its full light holds (`place`: its place as handed, 0 for one not handed),
   * in the pools' picture over the light picture with its corner at (x, y) of the world (the
   * picture keeps its columns while the light picture's stay within its margin). A lamp settled out
   * is let go.
   */
  settle(x: number, y: number, place: (key: string) => number): void {
    if (this.shown <= 0 || !this.from) return;
    const pools = (this.pools ??= new Pools(this.size.w + 2 * POOL_MARGIN, this.size.h + 2 * POOL_MARGIN));
    const kept = x - pools.x0 >= 0 && x - pools.x0 <= 2 * POOL_MARGIN;
    pools.view(kept ? pools.x0 : x - POOL_MARGIN, y - POOL_MARGIN);
    for (const l of [...this.moving, ...this.flickers]) {
      const p = place(l.post.key);
      pools.set(l.post.key, l.pool, l.now * (1 - p));
      if (l.on ? l.level >= 1 && p <= 0 && !this.full.includes(l.post.key) : l.level <= 0 && p <= 0) {
        this.moving.delete(l);
        if (!l.on) {
          pools.set(l.post.key, null);
          this.flickers.delete(l);
        }
      }
    }
  }

  /** The lamps brought up to what `street` holds: new posts taken up (a dead one never), dropped ones let go, felled ones going out. */
  private sync(street: StreetLamps, seed: number): void {
    const seen = new Set<string>();
    for (const post of street.lamps) {
      if (post.alight === 'dead') continue;
      seen.add(post.key);
      const was = this.lamps.get(post.key);
      if (was) {
        was.post = post;
        if (!post.standing && was.on) this.out(was);
        continue;
      }
      const sick = post.alight === 'flicker';
      const s = sick ? LIGHT.street.sick : LIGHT.street;
      const [x, y] = [viewX(post.x, post.y), viewY(post.x)];
      const level = post.standing ? 1 : 0;
      const l: Lamp = { post, x, y, sick, hash: hashSeed(seed, hashKey(post.key)), on: post.standing, level, now: level, pool: { x, y, z: post.z, reach: LIGHT.street.reach, color: rgb(s.color), strength: s.strength, add: s.add } };
      if (level <= 0) continue;
      this.lamps.set(post.key, l);
      const c = Math.floor(y / CELL);
      let cell = this.cells.get(c);
      if (!cell) this.cells.set(c, (cell = []));
      cell.push(l);
      if (sick) this.flickers.add(l);
      else this.moving.add(l);
    }
    for (const [key, l] of this.lamps) {
      if (seen.has(key)) continue;
      this.lamps.delete(key);
      const cell = this.cells.get(Math.floor(l.y / CELL));
      cell?.splice(cell.indexOf(l), 1);
      this.moving.delete(l);
      this.flickers.delete(l);
      this.pools?.set(key, null);
    }
    this.from = street;
    this.version = street.version;
  }

  /** A lamp's light no longer wanted: it falls from where it is. */
  private out(l: Lamp): void {
    l.on = false;
    this.moving.add(l);
  }
}
