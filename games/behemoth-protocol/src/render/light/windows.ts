import type { Rgb } from '@html-games/light/webgl';
import { LIGHT } from '../../content/tuning';
import type { BuildingLamps, LitBuilding } from './litBuildings';
import { Pools, type Pool } from './pools';

/**
 * The lit buildings' light (SPEC §11.5 "The lights" *Lit buildings*; docs/features/12-lit-buildings.md
 * "Lit buildings"): every outlet of every lit building the battle holds (render/light/litBuildings.ts,
 * which places them and puts them out) is a cheap pool (render/light/pools.ts), in a picture of their
 * own laid into the light picture beside the streetlights' (render/light/pilot.ts `pooled`). Never a
 * full light: nothing is handed to the layer, nothing takes a place in the fade or a shadow. A
 * building put out falls, every pool together, over `LIGHT.building.fall` seconds. Whether the kind
 * is lit (`Lamps.on('building')`) eases the whole picture in and out over the fade's length and costs
 * nothing a pool. Steady: a pool held is worked once, and again only as rows come into view. Nothing
 * here asks the time, the weather, or a lever. No Phaser, no randomness.
 */

/** A building the light holds: its pools, and how far alight it is. */
interface Lit {
  building: LitBuilding;
  pools: [string, Pool][];
  /** Its lights wanted: false once it is put out. */
  on: boolean;
  /** How far alight, 0 to 1, falling over `LIGHT.building.fall` once it is not `on`. */
  level: number;
}

/** Game pixels of the pools' picture past the light picture on every side (as the streetlights'). */
const POOL_MARGIN = 8;

const rgb = (c: readonly number[]): Rgb => [c[0] ?? 0, c[1] ?? 0, c[2] ?? 0];

/** The battle's lit buildings' pools. */
export class BuildingLights {
  /** Their pools, a view's picture of them (null until a battle with a lit building is first lit). */
  pools: Pools | null = null;
  /** How far the kind is lit, 0 to 1: the pools' picture is laid at this much of itself. */
  shown = 0;
  private readonly held = new Map<string, Lit>();
  /** Buildings whose pools' share is on its way (just come, or going out). */
  private readonly moving = new Set<Lit>();
  private version = -1;
  private from: BuildingLamps | null = null;
  private first = true;

  constructor(
    /** The light picture's size, game pixels: the pools' picture is it and a margin. */
    private readonly size: { w: number; h: number },
  ) {}

  /** Everything forgotten (the light not worked, at off): the next frame starts where it is wanted. */
  clear(): void {
    this.held.clear();
    this.moving.clear();
    this.pools?.clear();
    this.version = -1;
    this.from = null;
    this.shown = 0;
    this.first = true;
  }

  /** One frame, `dt` on: the buildings as `lamps` holds them, lit or not (`lit`: the one answer for the kind). */
  step(dt: number, lamps: BuildingLamps | null, lit: boolean): void {
    const want = lit ? 1 : 0;
    const fade = dt / LIGHT.fade.seconds;
    this.shown = this.first ? want : want > this.shown ? Math.min(want, this.shown + fade) : Math.max(want, this.shown - fade);
    this.first = false;
    if (this.shown <= 0 || !lamps) {
      // Out, or no buildings: nothing is worked, and what was held is let go (lit again, it is taken up afresh).
      if (this.held.size || this.from) this.clear();
      return;
    }
    if (lamps !== this.from || lamps.version !== this.version) this.sync(lamps);
    for (const l of this.moving) if (!l.on) l.level = Math.max(0, l.level - dt / LIGHT.building.fall);
  }

  /** The pools' picture over the light picture with its corner at (x, y) of the world, and each building on its way given its share. */
  settle(x: number, y: number): void {
    if (this.shown <= 0 || !this.from) return;
    const pools = (this.pools ??= new Pools(this.size.w + 2 * POOL_MARGIN, this.size.h + 2 * POOL_MARGIN));
    const kept = x - pools.x0 >= 0 && x - pools.x0 <= 2 * POOL_MARGIN;
    pools.view(kept ? pools.x0 : x - POOL_MARGIN, y - POOL_MARGIN);
    for (const l of this.moving) {
      for (const [key, pool] of l.pools) pools.set(key, l.level > 0 ? pool : null, l.level);
      if (l.on ? l.level >= 1 : l.level <= 0) {
        this.moving.delete(l);
        if (!l.on) this.held.delete(l.building.key);
      }
    }
  }

  /** The buildings brought up to what `lamps` holds: new lit ones taken up, dropped ones let go, ones put out going out. */
  private sync(lamps: BuildingLamps): void {
    const seen = new Set<string>();
    for (const b of lamps.buildings) {
      seen.add(b.key);
      const was = this.held.get(b.key);
      if (was) {
        if (!b.lit && was.on) {
          was.on = false;
          this.moving.add(was);
        }
        continue;
      }
      if (!b.lit) continue;
      const B = LIGHT.building;
      const pools = b.outlets.map((o): [string, Pool] => {
        const P = b.lantern ? B.lantern : B[o.sort];
        return [o.key, { x: o.x, y: o.y, z: P.z, reach: P.reach, color: rgb(P.color), strength: P.strength, add: P.add, clip: o.clip }];
      });
      const l: Lit = { building: b, pools, on: true, level: 1 };
      this.held.set(b.key, l);
      this.moving.add(l);
    }
    for (const [key, l] of this.held) {
      if (seen.has(key)) continue;
      this.held.delete(key);
      this.moving.delete(l);
      for (const [k] of l.pools) this.pools?.set(k, null);
    }
    this.from = lamps;
    this.version = lamps.version;
  }
}
