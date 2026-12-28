import type Phaser from 'phaser';
import type { WeaponId } from '../../content/weapons';
import type { BehemothState } from '../../sim/behemoth';
import type { Drone } from '../../sim/entities';
import type { Arc } from '../../sim/events';
import type { BehemothSnapshot } from '../../sim/run';
import type { Layout } from '../depotProfile/layout';
import type { Box, Mask } from '../depotProfile/raster';
import type { Pen } from '../depotProfile/style';
import type { Pose } from '../interp';

/**
 * A hull's art (SPEC §11.2): everything that draws one chassis, registered by chassis id in
 * `hulls/index.ts`. One file per hull; docs/features/14-hull-art.md says how to write one.
 */
export interface HullArt {
  /**
   * Paints its own pictures that have no lit one, once at boot (the Strider's footprint, the Lance's empty heat mask);
   * none for a hull with none. Every other picture of it is a lit one (render/lit/), put in by the light pilot.
   */
  textures?(scene: Phaser.Scene): void;
  /** Builds its battle view for a Behemoth (add-ons and the trailer are fixed for the battle). */
  view(scene: Phaser.Scene, b: BehemothState): HullView;
  /** The HUD's drawing of it. */
  schematic: Schematic;
  /** The depot's exploded view of it. */
  profile: HullProfile;
}

/** A muzzle in sim space, and the way it points. */
export interface Muzzle {
  x: number;
  y: number;
  angle: number;
  /**
   * How far this was moved out along `angle` from the barrel's tip, which lies under a turret drawn
   * over the gun's own (the Dreadnought's stack); missing elsewhere. A beam drawn from it is that
   * much shorter, so it still ends where it struck.
   */
  covered?: number;
}

/** What the battle scene drives: the Behemoth composed of component sprites, showing its own state (SPEC §11.3). */
export interface HullView {
  readonly root: Phaser.GameObjects.Container;
  /** A player weapon fired from `slot` (recoil, heat). */
  onFire(slot: string, weapon: WeaponId): void;
  /** A hit on an arc (a plate shakes and flashes); 'top' is the whole hull. `dull`: one the armor bore, a duller flash (`HitFlash`). */
  onHit(arc: Arc, dull: boolean): void;
  /** Rammed something solid. */
  onRam(): void;
  /**
   * Once a frame. `at` is the interpolated pose; `rings` each turret ring's interpolated angle
   * relative to the hull (in `b.turrets` order); `mounts` each own-mount weapon's (in `b.hardpoints` order);
   * `drones` the battle's drones that are out.
   */
  update(b: BehemothState, at: Pose, rings: readonly number[], mounts: readonly number[], dt: number, time: number, drones: readonly Drone[]): void;
  /** Once a frame after `update`, while the hull stands: what it leaves on the ground and throws up from it. */
  ground(b: BehemothState, dt: number, ground: Ground): void;
  /** Sim position of the ECM radome as last drawn; null without one. */
  radomeAt(): { x: number; y: number } | null;
  /** Sim position of the reactor's glow as last drawn (its light, render/light/drawn.ts); null while the hull is not drawn (destroyed). */
  reactorAt(): { x: number; y: number } | null;
  /** The muzzle of the turret gun in `slot` at the sim's pose (muzzle flashes); null if `slot` isn't on a ring. */
  muzzle(b: BehemothState, slot: string): Muzzle | null;
  /** The muzzle of the weapon in `slot` as last drawn (beams stay on the barrel between sim steps). */
  drawnMuzzle(b: BehemothState, slot: string): Muzzle | null;
}

/** The ground under the hull, as the battle scene lends it to `HullView.ground`. Sim coordinates. */
export interface Ground {
  /** Whether a point is in a river (shallows or deep water). */
  wet(x: number, y: number): boolean;
  /** Stamps a decal on the ground (a track mark, a footprint) along `heading`; the oldest are reused. */
  mark(x: number, y: number, heading: number, key: string): void;
  /** A puff of dust kicked up. */
  dust(x: number, y: number): void;
  /** Spray thrown up from water. */
  spray(x: number, y: number): void;
}

/**
 * The HUD's schematic of a hull, front up, in boxes local to the schematic's origin. Every box lies
 * inside `SCHEMATIC_BOX` (hulls/index.ts). The HUD draws the body, then each part in `parts` order.
 */
export interface Schematic {
  /** The hull's body, in the HUD's line color, under the parts. */
  body: readonly Box[];
  /**
   * Each part's boxes, by part id: an armor arc, a drive set, a core component, a hardpoint slot,
   * an add-on with a part of its own, a deck bay (`deck0`..`deck2`). A part the Behemoth has is
   * filled by its integrity (an empty slot outlined); one it doesn't have isn't drawn.
   */
  parts: Readonly<Record<string, readonly Box[]>>;
  /** Boxes that replace others while a part is fitted, by that part's id (the twin turret splits the turret's box). */
  refits?: Readonly<Record<string, Readonly<Record<string, readonly Box[]>>>>;
  /** The trailer under the hull, if this hull can tow one: its tow bar. The bed under the bar is laid out by `trailerBoxes` (hulls/index.ts), the same on every hull. */
  trailer?: { bar: Box };
  /** The drive's name on the HUD where "Treads" won't do. */
  labels?: { drive?: string };
}

/** The depot's exploded view of a hull. */
export interface HullProfile {
  /** Where the shell sits and where every piece hangs, by part id. */
  layout: Layout;
  /**
   * Pieces the profile doesn't know how to draw (legs, skirts, a deck bay's hatch), or ones this
   * hull draws its own way, by part id: each needs a piece in `layout` too.
   */
  pieces?: Readonly<Record<string, PieceArt>>;
}

/** A piece a hull draws itself in the depot's profile. */
export interface PieceArt {
  /** Whether the machine has it (it's drawn and clickable only then). */
  has(s: BehemothSnapshot): boolean;
  /** Draws it in `box` (with `levelOf`, `TONES`, and `pen.part` from depotProfile/style.ts) and returns its shape, which lights when it's picked. */
  draw(pen: Pen, s: BehemothSnapshot, box: Box, time: number): Mask;
}
