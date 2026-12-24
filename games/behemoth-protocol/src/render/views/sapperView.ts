import type Phaser from 'phaser';
import type { ChassisId } from '../../content/chassis';
import type { SapperState } from '../../sim/entities';
import { clamp } from '../../sim/math';
import type { World } from '../../sim/world';
import { viewAngle, viewX, viewY } from '../../viewTransform';
import type { Box } from '../depotProfile/raster';
import type { Pose } from '../interp';
import { MINE_RING, mineRing } from './mineView';
import { lightPilot } from '../light/lightSwitch';
import { behemoth } from '../lit/heights/behemoth';
import { carrier } from '../lit/heights/carrier';
import { dreadnought } from '../lit/heights/dreadnought';
import { lance } from '../lit/heights/lance';
import { skimmer } from '../lit/heights/skimmer';
import { strider } from '../lit/heights/strider';
import { hex, PAL } from '../palette';
import { hullToSim } from '../effects/statusFx';

/**
 * Sappers as drawn (SPEC §7.5; the textures are `makeSappers` in render/oldPictures/placeholder.ts): the team on the
 * ground with its charge, climbing the hull's side, crossing its deck, and working at a component;
 * the charge set on the hull with its lamp blinking down the fuse; and the charge laid on the
 * ground, marked with the swept mine's ring at the size of its blast.
 */

/**
 * A team on the hull is drawn over the hull (its root, 5), its drones' shadows (5.2), and the
 * Monolith's prow (5.5); under the night's and a storm's veil (5.8), so it is lit as the hull is;
 * and under the drones (7), so a hunter is seen coming down on it.
 */
export const BOARDER_DEPTH = 5.6;
/** A set charge on the deck: just under the team. */
const HULL_CHARGE_DEPTH = 5.55;
/** A laid charge on the ground: over the scorch and wrecks (1.5, 2), under the units (3). */
const GROUND_CHARGE_DEPTH = 2.5;
/** The laid charge's rings: with the swept mines' (`MineRings`), over the veil. */
const RING_DEPTH = 5.85;
/** Where the climbing figures' origin sits along them (1: all of them off the hull's side) as the climb starts and as it ends. */
const CLIMB_ORIGIN = { start: 1, end: 0.35 };
/** Seconds a climbing frame is held: the figures scramble between two. */
const SCRAMBLE = 0.15;
/** A laid charge's arming lamp: on for a share of each period (s). */
const GROUND_LAMP = { period: 0.8, on: 0.3 };
/** A set charge's lamp blinks this fast (s a blink) with its fuse full, and this fast at its end. */
const FUSE_LAMP = { full: 0.6, end: 0.12 };
/** The faint ring at a laid charge's full blast. */
const BLAST_EDGE_ALPHA = 0.3;

/** How a sapper team is drawn now: its texture, its origin along it (the climb), its turn from its heading, and its depth. */
export interface SapperLook {
  key: string;
  originX: number;
  turn: number;
  depth: number;
}

/**
 * The frame for a team with `soldiers` standing (`clock`: the view's seconds, for the climb's
 * scramble; `climb`: the climb's length, `SapperDef.climb`). On the ground it carries its charge
 * until it has set or laid it (`sap_N`, then `sapx_N`); climbing, the figures face in from the side
 * they came up (+y is the hull's right) and come up over the edge as the climb runs down; on the
 * deck it crosses with its charge and then kneels at the component with it (`sap_set_N`).
 */
export function sapperLook(s: SapperState | undefined, soldiers: number, clock: number, climb: number): SapperLook {
  const ground: SapperLook = { key: `${s && !s.charge ? 'sapx_' : 'sap_'}${soldiers}`, originX: 0.5, turn: 0, depth: 3 };
  switch (s?.phase) {
    case 'climb': {
      const done = clamp(1 - s.t / climb, 0, 1);
      const frame = Math.floor(clock / SCRAMBLE) % 2 === 0 ? 'a' : 'b';
      return {
        key: `sap_climb_${soldiers}_${frame}`,
        originX: CLIMB_ORIGIN.start + (CLIMB_ORIGIN.end - CLIMB_ORIGIN.start) * done,
        turn: s.hy >= 0 ? -Math.PI / 2 : Math.PI / 2,
        depth: BOARDER_DEPTH,
      };
    }
    case 'deck':
      return { ...ground, depth: BOARDER_DEPTH };
    case 'set':
      return { key: `sap_set_${soldiers}`, originX: 0.5, turn: 0, depth: BOARDER_DEPTH };
    default:
      return ground;
  }
}

/**
 * Under the light, how high a boarder rides each hull (render/light/pilot.ts `rides`;
 * docs/features/12-light-pilot.md "A thing that rides"): every sapper frame and the charge are drawn
 * standing on nothing. On the deck it stands at the hull's `deck` (where its guns sit; the
 * Carrier's sunk bay wells hold their modules nearly flush, so a team at one stands on the deck);
 * climbing, against the `side` it comes up: a tread pod's top run, the Lance's face at its edge
 * (its pods sit under the stern), the Strider's body at its underside (it has legs, no track), the
 * Skimmer's skirt at the rail it hangs from.
 */
export const BOARDING: Record<ChassisId, { deck: number; side: number }> = {
  class2: { deck: behemoth.deck, side: behemoth.track },
  lance: { deck: lance.deck, side: lance.edge },
  strider: { deck: strider.deck, side: strider.belly },
  skimmer: { deck: skimmer.deck, side: skimmer.hang },
  dreadnought: { deck: dreadnought.deck, side: dreadnought.track },
  carrier: { deck: carrier.deck, side: behemoth.track },
};

/** How high a team rides the `chassis` it is on (`BOARDING`); undefined off the hull. */
export function boarderRide(s: SapperState | undefined, chassis: ChassisId): number | undefined {
  const on = BOARDING[chassis];
  return s?.phase === 'climb' ? on.side : s?.phase === 'deck' || s?.phase === 'set' ? on.deck : undefined;
}

/** A laid charge's warning ring at `time`: the swept mine's pulse (`mineRing`), swelling out to the charge's blast `radius` instead of a tile's edge. */
export function chargeRing(time: number, id: number, radius: number): { r: number; alpha: number } {
  const { r, alpha } = mineRing(time, id, 0);
  return { r: (r * radius) / MINE_RING.r1, alpha };
}

/**
 * The schematic's fuse round a part: the pixels of the rim of `box`, clockwise from its top-left
 * corner, as many as `left` (the share of the fuse left, 0–1) of the way round. It burns back toward
 * the corner it started from; its last pixel is the spark.
 */
export function fuseTrail(box: Box, left: number): { x: number; y: number }[] {
  const { x, y, w, h } = box;
  const rim: { x: number; y: number }[] = [];
  for (let i = 0; i < w; i++) rim.push({ x: x + i, y });
  for (let j = 1; j < h; j++) rim.push({ x: x + w - 1, y: y + j });
  for (let i = w - 2; i >= 0 && h > 1; i--) rim.push({ x: x + i, y: y + h - 1 });
  for (let j = h - 2; j >= 1 && w > 1; j--) rim.push({ x, y: y + j });
  return rim.slice(0, Math.round(clamp(left, 0, 1) * rim.length));
}

/** The charges: one laid on the ground, with its rings; one set on the hull, its lamp blinking faster as the fuse runs down. */
export class ChargeViews {
  private readonly ground = new Map<number, Phaser.GameObjects.Image>();
  private readonly onHull: Phaser.GameObjects.Image[] = [];
  private readonly rings: Phaser.GameObjects.Graphics;

  constructor(private readonly scene: Phaser.Scene) {
    this.rings = scene.add.graphics().setDepth(RING_DEPTH);
  }

  /** `hull`: the hull's pose as drawn this frame. */
  update(w: World, hull: Pose, time: number): void {
    const g = this.rings;
    g.clear();
    const color = hex(PAL.enemyHi);
    const live = new Set<number>();
    for (const c of w.charges) {
      if (!c.alive) continue;
      live.add(c.id);
      let img = this.ground.get(c.id);
      if (!img) {
        img = this.scene.add.image(0, 0, 'sap_charge').setDepth(GROUND_CHARGE_DEPTH);
        this.ground.set(c.id, img);
      }
      const x = viewX(c.x, c.y);
      const y = viewY(c.x);
      // A dead one (its team gone) is inert: its lamp out, no ring.
      const lit = (time + c.id * 0.13) % GROUND_LAMP.period < GROUND_LAMP.period * GROUND_LAMP.on;
      img.setPosition(x, y).setTexture(c.dead ? 'sap_charge_dead' : lit ? 'sap_charge_lit' : 'sap_charge');
      if (c.dead) continue;
      const ring = chargeRing(time, c.id, c.radius);
      g.lineStyle(1, color, ring.alpha).strokeCircle(x, y, ring.r);
      g.lineStyle(1, color, BLAST_EDGE_ALPHA).strokeCircle(x, y, c.radius);
    }
    for (const [id, img] of this.ground) {
      if (live.has(id)) continue;
      img.destroy();
      this.ground.delete(id);
    }

    const set = w.behemoth.destroyed ? [] : w.hullCharges;
    while (this.onHull.length < set.length) {
      const img = this.scene.add.image(0, 0, 'sap_charge').setDepth(HULL_CHARGE_DEPTH);
      // Under the light it stands on the deck of the hull it is set on.
      lightPilot()?.rides(img, BOARDING[w.behemoth.chassis.id].deck);
      this.onHull.push(img);
    }
    this.onHull.forEach((img, i) => {
      const c = set[i];
      img.setVisible(!!c);
      if (!c) return;
      const at = hullToSim(hull, { x: c.hx, y: c.hy });
      const blink = FUSE_LAMP.end + (FUSE_LAMP.full - FUSE_LAMP.end) * clamp(c.fuse / c.total, 0, 1);
      img
        .setPosition(viewX(at.x, at.y), viewY(at.x))
        .setRotation(viewAngle(hull.heading))
        .setTexture(time % blink < blink / 2 ? 'sap_charge_lit' : 'sap_charge');
    });
  }
}
