import Phaser from 'phaser';
import { ARMOR_ARCS, type ArmorArc } from '../../content/chassis';
import type { WeaponId } from '../../content/weapons';
import { addonOf, component, fraction, treadIntegrity, type BehemothState } from '../../sim/behemoth';
import { ownDrive } from '../../sim/depot';
import { ecmSwitchedOn } from '../../sim/ecm';
import type { Arc } from '../../sim/events';
import { HitFlash, jolt, Plate, pulseGlow, radomeWorld, retexture, SHAKE_SECONDS, whiteOut } from './compositor';
import { down, fore, up, type Layout } from '../depotProfile/layout';
import { Mask } from '../depotProfile/raster';
import { DIAG, levelOf, TONES } from '../depotProfile/style';
import type { Pose } from '../interp';
import { canvasTexture, type Painter } from '../painter';
import { PAL } from '../palette';
import { css, derive, makeWear, pixelsOf, shape } from '../oldPictures/placeholder';
import { viewAngle, viewX, viewY } from '../../viewTransform';
import { lightPilot } from '../light/lightSwitch';
import { strider as LIT } from '../lit/heights/strider';
import { behemoth as CLASS2 } from '../lit/heights/behemoth';
import { GunRig } from './gunRig';
import type { Ground, HullArt, HullView, Muzzle, PieceArt, Schematic } from './types';

/**
 * The Strider's art (SPEC §5.5, §11.2): a faceted pod slung between four jointed legs, one turret,
 * a deck bay's hatch on its back. The legs step with its ground speed in diagonal pairs and leave
 * footprints where they come down; a damaged leg shows scorched plating and an amber actuator, a
 * lost one hangs folded and charred against the body. It leaves no track marks.
 */

/** Sizes, in hull units (1 px each). */
export const ST = {
  /** The body: 40 long, 22 wide. */
  body: { w: 40, h: 22 },
  /** The deck bay's hatch, square, at the bay's pad. */
  hatch: 7,
  glowX: -17,
};

/**
 * The fore-left leg's sheet (the others are it mirrored): a box over hull x 9..27, y -22..-6. Its
 * sides are even and its corner on whole pixels, so it mirrors onto whole pixels about the hull's axes.
 */
export const LEG_SHEET = { x: 9, y: -22, w: 18, h: 16 };

/**
 * Hull-space joints of the fore-left leg: the hip on the body's knuckle, the knee up and out, the
 * foot planted ahead of it (within half a pixel of the sim's foot, `STRIDER`'s first anchor). Each is
 * a pixel's center, so the plates drawn round it are as wide either side and mirror onto pixel centers.
 */
export const HIP = { x: 12.5, y: -9.5 };
const KNEE = { x: 16.5, y: -17.5 };
const FOOT = { x: 19.5, y: -14.5 };

/**
 * The gait: a foot is planted for half its cycle (sliding back from +`STRIDE` to −`STRIDE` along the
 * hull, so it stays put on the ground) and swung forward through the other half. A cycle is
 * 4 × `STRIDE` units of ground; the diagonal pairs (fore-left with aft-right) are half a cycle apart.
 */
const STRIDE = 4;
const CYCLE = STRIDE * 4;
/** The foot's places along its stride, in sheet order, every 2 units. */
export const OFFSETS = [-4, -2, 0, 2, 4] as const;
/** Leg frames: offsets × lifted or planted × sound or damaged (under half). */
export const LEG_STATES = 2;
const DAMAGED = 0.5;
export const legFrame = (state: number, lifted: boolean, off: number) => (state * 2 + (lifted ? 1 : 0)) * OFFSETS.length + OFFSETS.indexOf(off as (typeof OFFSETS)[number]);

/** Each leg's corner, in `drive.sets` order (fore-left, fore-right, aft-left, aft-right), and its place in the gait. */
export const CORNERS = [
  { sx: 1, sy: -1, phase: 0 },
  { sx: 1, sy: 1, phase: 0.5 },
  { sx: -1, sy: -1, phase: 0.5 },
  { sx: -1, sy: 1, phase: 0 },
] as const;

type Corner = { sx: number; sy: number };

/** A point of the fore-left leg (hull units) at corner `c`: mirrored across the hull's axes. */
const atCorner = (c: Corner, p: { x: number; y: number }) => ({ x: c.sx * p.x, y: -c.sy * p.y });

/** The center of the body's hip knuckle at corner `c`, where that leg's hip is drawn. */
export const knuckle = (c: Corner) => atCorner(c, HIP);

/** Where corner `c`'s leg sprite sits (its center) and how it's flipped: the fore-left sheet's box mirrored to that corner. */
export function legPlace(c: Corner): { x: number; y: number; flipX: boolean; flipY: boolean } {
  const { x, y } = atCorner(c, { x: LEG_SHEET.x + LEG_SHEET.w / 2, y: LEG_SHEET.y + LEG_SHEET.h / 2 });
  return { x, y, flipX: c.sx < 0, flipY: c.sy > 0 };
}

/** The fore-left leg's joints at a place in its stride: lifted, the knee and foot rise out from the body. */
export function legJoints(lifted: boolean, off: number) {
  return {
    hip: HIP,
    knee: { x: KNEE.x + off * 0.5, y: KNEE.y - (lifted ? 2 : 0) },
    foot: { x: FOOT.x + off, y: FOOT.y - (lifted ? 1 : 0) },
  };
}

/** Where a foot is in its stride after `dist` units of ground: its offset along the hull, and whether it's in the air. */
function stride(dist: number, phase: number): { off: number; lifted: boolean } {
  const p = (((dist / CYCLE + phase) % 1) + 1) % 1;
  const lifted = p >= 0.5;
  const t = lifted ? (p - 0.5) * 2 : p * 2;
  const raw = lifted ? -STRIDE + 2 * STRIDE * t : STRIDE - 2 * STRIDE * t;
  return { off: Math.max(-4, Math.min(4, Math.round(raw / 2) * 2)), lifted };
}

/** Body texture rows inside the outline at column `x` (a pod: rounded at the stern, tapering to the head). */
export function halfW(x: number): number {
  const { w, h } = ST.body;
  const cy = h / 2;
  if (x < 6) return cy - (6 - x) * 1.1;
  if (x > 29) return cy - ((x - 29) * (cy - 3)) / (w - 29);
  return cy;
}

/** The chevron seam across the body at `x0` (texture x at the spine). */
export const seamAt = (x0: number, y: number) => Math.round(x0 - Math.abs(y + 0.5 - ST.body.h / 2) * 0.6);
export const SEAMS = [12, 21, 31] as const;
/** Rows of the body's edge the flank wear covers. */
export const FLANK_ROWS = 5;

function textures(scene: Phaser.Scene): void {
  const { w, h } = ST.body;
  const cy = h / 2;
  const hx = (x: number) => x + w / 2;
  const hy = (y: number) => y + cy;
  const body = (x: number, y: number) => Math.abs(y + 0.5 - cy) <= halfW(x + 0.5);
  canvasTexture(scene, 'st_hull', w, h, (p) => {
    shape(p, w, h, body, PAL.outline, (_x, y) => (y < cy ? PAL.steelMid : PAL.steel));
    const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && Math.abs(y + 0.5 - cy) <= halfW(x + 0.5) - 1;
    // Spine ridge.
    for (let x = 16; x < w - 3; x++) {
      if (inside(x, cy - 1)) p.px(x, cy - 1, PAL.steelHi);
      if (inside(x, cy)) p.px(x, cy, PAL.steelMid);
    }
    // Chevron facet seams, lit on the leading edge.
    for (const x0 of SEAMS) {
      for (let y = 1; y < h - 1; y++) {
        const x = seamAt(x0, y);
        if (!inside(x, y) || Math.abs(y + 0.5 - cy) < 1.5) continue;
        p.px(x, y, PAL.steelDark);
        if (inside(x + 1, y)) p.px(x + 1, y, PAL.steelHi);
      }
    }
    // The head's edge lit, and its sensor eyes.
    for (let x = 30; x < w - 1; x++) {
      const top = Math.ceil(cy - halfW(x + 0.5));
      if (inside(x, top + 1)) p.px(x, top + 1, PAL.steelGlint);
    }
    for (const y of [cy - 3, cy + 2]) {
      p.disc(hx(17), y + 0.5, 1.6, PAL.outline);
      p.px(hx(17), y, PAL.glow);
    }
    // The hip knuckles at the body's corners, where the legs hang.
    for (const c of CORNERS) {
      const k = knuckle(c);
      p.disc(hx(k.x), hy(k.y), 2.6, PAL.outline);
      p.disc(hx(k.x), hy(k.y), 1.8, PAL.steelDark);
      p.px(Math.floor(hx(k.x)), Math.floor(hy(k.y)), PAL.glowDim);
    }
    // The reactor's housing at the stern (its glow is a sprite), and the deck bay's well ahead of it.
    p.disc(hx(ST.glowX) + 0.5, cy, 3.2, PAL.outline);
    p.disc(hx(ST.glowX) + 0.5, cy, 2.4, PAL.steelDark);
    // Power conduits forward from the reactor to the hips and the head.
    for (let x = 6; x < 33; x++) {
      if (x % 6 === 5) continue;
      p.px(x, cy - 6, PAL.glowDim);
      p.px(x, cy + 5, PAL.glowDim);
    }
  });

  // The plates: the head ahead of the front seam (split at the centerline), the stern behind a
  // curved seam round the reactor.
  const front = (x: number, y: number) => x > seamAt(SEAMS[2], y);
  const rear = (x: number, y: number) => x < 7 - Math.abs(y + 0.5 - cy) * 0.3;
  const leftHalf = (y: number) => y + 0.5 < cy;
  derive(scene, 'st_hull', 'st_plate_frontLeft', (x, y, c) => (front(x, y) && leftHalf(y) ? css(c) : null));
  derive(scene, 'st_hull', 'st_plate_frontRight', (x, y, c) => (front(x, y) && !leftHalf(y) ? css(c) : null));
  derive(scene, 'st_hull', 'st_plate_rear', (x, y, c) => (rear(x, y) ? css(c) : null));
  const hull = pixelsOf(scene, 'st_hull');
  const opaque = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && hull.data[(y * w + x) * 4 + 3]! > 0;
  const face = (x: number, y: number) => opaque(x, y) && opaque(x - 1, y) && opaque(x + 1, y) && opaque(x, y - 1) && opaque(x, y + 1);
  makeWear(scene, 'st_wear_frontLeft', w, h, (x, y) => face(x, y) && x > seamAt(SEAMS[2], y) + 1 && leftHalf(y), 3, 51);
  makeWear(scene, 'st_wear_frontRight', w, h, (x, y) => face(x, y) && x > seamAt(SEAMS[2], y) + 1 && !leftHalf(y), 3, 54);
  makeWear(scene, 'st_wear_rear', w, h, (x, y) => face(x, y) && rear(x - 1, y), 3, 52);
  // The flanks' wear is along the body's edge between the hips (the right one is this flipped).
  makeWear(scene, 'st_wear_flank', w, FLANK_ROWS, (x, y) => x >= 9 && x < 30 && y >= 1 && y < FLANK_ROWS - 1, 4, 53);

  legTextures(scene);

  // The deck bay's hatch: an open well (empty), a lid with its module's light (full), charred (wrecked).
  const n = ST.hatch;
  const sheet = canvasTexture(scene, 'st_hatch', n * 3, n, (p) => {
    for (let f = 0; f < 3; f++) {
      p.ox = f * n;
      p.rect(0, 0, n, n, PAL.outline);
      if (f === 0) {
        p.rect(1, 1, n - 2, n - 2, PAL.hole);
        p.rect(1, 1, n - 2, 1, PAL.steelDark);
      } else if (f === 1) {
        p.rect(1, 1, n - 2, n - 2, PAL.steelMid);
        p.rect(1, 1, n - 2, 1, PAL.steelHi);
        p.rect(2, 3, n - 4, 1, PAL.glow);
      } else {
        p.rect(1, 1, n - 2, n - 2, PAL.ash);
        p.px(2, 2, PAL.hole);
        p.px(4, 4, PAL.hole);
        p.px(3, 5, PAL.ashLight);
      }
    }
  });
  for (let f = 0; f < 3; f++) sheet.add(f, 0, f * n, 0, n, n);

  // A footprint: a round pad and three toes ahead, pressed into the ground.
  canvasTexture(scene, 'st_foot', 5, 5, (p) => {
    const c = 'rgba(30,26,16,0.42)';
    p.rect(0, 1, 3, 3, c);
    p.px(3, 0, c);
    p.px(4, 2, c);
    p.px(3, 4, c);
  });
}

/**
 * A thick line between two texture points: every pixel whose center is within `r` of it, so a plate
 * and its outline drawn along the same line share a center line and the outline shows evenly on both sides.
 */
function limb(p: Painter, x0: number, y0: number, x1: number, y1: number, r: number, color: string): void {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
  for (let i = 0; i <= n; i++) p.disc(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, r, color);
}

/**
 * The fore-left leg's sheet: every place along its stride, planted (a shadow under the foot) and
 * lifted (the knee and foot raised, out from the body), sound and damaged (scorched plating, a bent
 * shin, the knee's actuator amber); and its wreck, folded up against the hip, charred.
 */
function legTextures(scene: Phaser.Scene): void {
  const { w, h } = LEG_SHEET;
  // Hull space to the sheet.
  const sheetAt = (q: { x: number; y: number }) => ({ x: q.x - LEG_SHEET.x, y: q.y - LEG_SHEET.y });
  const frames = LEG_STATES * 2 * OFFSETS.length;
  const sheet = canvasTexture(scene, 'st_leg', w * frames, h, (p) => {
    for (let state = 0; state < LEG_STATES; state++) {
      for (const lifted of [false, true]) {
        for (const off of OFFSETS) {
          p.ox = legFrame(state, lifted, off) * w;
          const j = legJoints(lifted, off);
          const [hip, knee, foot] = [sheetAt(j.hip), sheetAt(j.knee), sheetAt(j.foot)];
          // The damaged shin is bent at its middle.
          const mid = { x: (knee.x + foot.x) / 2 + (state ? 1 : 0), y: (knee.y + foot.y) / 2 + (state ? 1 : 0) };
          // Seen from above, lowest first: the shin and its foot, then the thigh over them and the
          // knee on top. A piece's outlines, then its plating over them on the same center lines.
          if (!lifted) p.disc(foot.x, foot.y, 2.9, 'rgba(0,0,0,0.35)');
          p.disc(foot.x, foot.y, 2.3, PAL.outline);
          limb(p, knee.x, knee.y, mid.x, mid.y, 1.5, PAL.outline);
          limb(p, mid.x, mid.y, foot.x, foot.y, 1.5, PAL.outline);
          limb(p, knee.x, knee.y, mid.x, mid.y, 0.5, PAL.steel);
          limb(p, mid.x, mid.y, foot.x, foot.y, 0.5, PAL.steel);
          p.disc(foot.x, foot.y, 1.5, lifted ? PAL.steelHi : PAL.steel);
          if (state) p.px(Math.floor(mid.x), Math.floor(mid.y), PAL.hole);
          limb(p, hip.x, hip.y, knee.x, knee.y, 2.1, PAL.outline);
          limb(p, hip.x, hip.y, knee.x, knee.y, 1.1, state ? PAL.steel : PAL.steelMid);
          if (state) p.px(Math.floor((hip.x + knee.x) / 2), Math.floor((hip.y + knee.y) / 2), PAL.ash);
          p.disc(knee.x, knee.y, 2.3, PAL.outline);
          p.disc(knee.x, knee.y, 1.5, lifted ? PAL.steelHi : PAL.steelMid);
          p.px(Math.floor(knee.x), Math.floor(knee.y), state ? PAL.amber : PAL.glow);
        }
      }
    }
  });
  for (let i = 0; i < frames; i++) sheet.add(i, 0, i * w, 0, w, h);

  // Lost: the leg folded up under the hip, the shin hanging back along the body, charred.
  canvasTexture(scene, 'st_leg_wreck', w, h, (p) => {
    const hip = sheetAt(HIP);
    const knee = sheetAt({ x: HIP.x + 3, y: HIP.y - 5 });
    const foot = sheetAt({ x: HIP.x - 1, y: HIP.y - 4 });
    limb(p, hip.x, hip.y, knee.x, knee.y, 2.1, PAL.outline);
    limb(p, knee.x, knee.y, foot.x, foot.y, 1.5, PAL.outline);
    limb(p, hip.x, hip.y, knee.x, knee.y, 1.1, PAL.ashLight);
    limb(p, knee.x, knee.y, foot.x, foot.y, 0.5, PAL.ash);
    p.px(Math.floor(knee.x), Math.floor(knee.y), PAL.hole);
    p.px(Math.floor(foot.x), Math.floor(foot.y), PAL.steelDark);
  });
}

/** A leg in battle: its sprite, its set, its corner. */
interface LegView {
  sprite: Phaser.GameObjects.Sprite;
  set: string;
  sx: number;
  sy: number;
  phase: number;
  /** In the air at the last `ground` call (a foot coming down leaves a print). */
  lifted: boolean;
}

/**
 * The Strider in battle (SPEC §11.2, §11.3): the legs, the body and its plates, the deck bay's
 * hatch, the reactor's glow, the guns (`GunRig`), and the add-ons it takes (sponson housings, blowout
 * panels, the ECM radome). A hit arc's plate shakes and flashes (the flanks' are the legs on that
 * side), armor wears with dents and scorch, a leg scorches as it's worn and folds up once it's lost.
 */
class StriderView implements HullView {
  readonly root: Phaser.GameObjects.Container;
  private readonly legs: LegView[];
  private readonly hatch: Phaser.GameObjects.Sprite | null;
  private readonly panels: Phaser.GameObjects.Image[];
  private readonly radome: Phaser.GameObjects.Image | null;
  private readonly hull: Phaser.GameObjects.Image;
  private readonly plates: Record<ArmorArc, Plate>;
  private readonly glow: Phaser.GameObjects.Image;
  private readonly guns: GunRig;

  private readonly hullFlash = new HitFlash();
  private hullShake = 0;
  private at: Pose | null = null;
  /** Ground covered, as drawn and as stepped in the sim (for footprints), and where the hull was for each. */
  private dist = 0;
  private last: { x: number; y: number };
  private walked = 0;
  private lastSim: { x: number; y: number };

  constructor(scene: Phaser.Scene, b: BehemothState) {
    this.legs = b.chassis.drive.sets.map((set, i) => {
      const c = CORNERS[i]!;
      const at = legPlace(c);
      const sprite = scene.add.sprite(at.x, at.y, 'st_leg', 0).setFlip(at.flipX, at.flipY);
      return { sprite, set: set.id, ...c, lifted: false };
    });
    const flankWear = [-1, 1].map((side) => scene.add.image(0, side * (ST.body.h / 2 - FLANK_ROWS / 2), 'st_wear_flank', 0).setFlipY(side > 0).setVisible(false));
    this.hull = scene.add.image(0, 0, 'st_hull');
    const plate = (key: 'frontLeft' | 'frontRight' | 'rear') => scene.add.image(0, 0, `st_plate_${key}`);
    const wear = (key: 'frontLeft' | 'frontRight' | 'rear') => scene.add.image(0, 0, `st_wear_${key}`, 0).setVisible(false);
    const [rearPlate, rearWear, leftPlate, leftWear, rightPlate, rightWear] = [plate('rear'), wear('rear'), plate('frontLeft'), wear('frontLeft'), plate('frontRight'), wear('frontRight')];
    const bay = b.chassis.deckBays?.[0];
    this.hatch = bay ? scene.add.sprite(bay.at.x, bay.at.y, 'st_hatch', 0) : null;
    const panelsAt = addonOf(b, 'blowoutPanels') ? (b.chassis.addonMounts.blowoutPanels?.anchors ?? []) : [];
    this.panels = panelsAt.map((p) => scene.add.image(p.x, p.y, 'bh_panel'));
    const radomeAt = addonOf(b, 'ecmSuite') ? b.chassis.addonMounts.ecmSuite?.anchors[0] : undefined;
    this.radome = radomeAt ? scene.add.image(radomeAt.x, radomeAt.y, 'bh_radome') : null;
    const side = (sy: number) => this.legs.filter((l) => l.sy === sy).map((l) => l.sprite);
    this.plates = {
      frontLeft: new Plate([leftPlate], leftWear, 'x'),
      frontRight: new Plate([rightPlate], rightWear, 'x'),
      rear: new Plate([rearPlate], rearWear, 'x'),
      left: new Plate(side(-1), flankWear[0]!, 'y'),
      right: new Plate(side(1), flankWear[1]!, 'y'),
    };
    this.glow = scene.add.image(ST.glowX, 0, 'bh_glow').setBlendMode(Phaser.BlendModes.ADD);
    this.guns = new GunRig(scene, b, undefined, LIT.deck);
    const housings = b.hardpoints
      .filter((hp) => hp.slot.ring === undefined && b.chassis.addonMounts[hp.slot.id as keyof typeof b.chassis.addonMounts]?.hardpoint?.id === hp.slot.id)
      .map((hp) => scene.add.image(hp.slot.mount.x, hp.slot.mount.y, 'bh_sponson'));
    // Under the light the shared add-ons (drawn for the Class II's deck) ride down or up to this hull's.
    const light = lightPilot();
    if (light) {
      const lift = LIT.deck - CLASS2.deck;
      for (const o of [...this.panels, ...(this.radome ? [this.radome] : []), ...housings]) light.rides(o, lift);
    }
    this.last = { x: b.x, y: b.y };
    this.lastSim = { x: b.x, y: b.y };
    this.root = scene.add.container(viewX(b.x, b.y), viewY(b.x), [
      // The legs hang from under the body.
      ...this.legs.map((l) => l.sprite),
      this.hull,
      ...flankWear,
      rearPlate,
      rearWear,
      leftPlate,
      leftWear,
      rightPlate,
      rightWear,
      ...(this.hatch ? [this.hatch] : []),
      ...this.panels,
      this.glow,
      ...(this.radome ? [this.radome] : []),
      ...housings,
      ...this.guns.ownMounts,
      ...this.guns.turrets,
      // The cupola, on the turret's roof.
      ...this.guns.raised,
    ]);
  }

  onFire(slot: string, weapon: WeaponId): void {
    this.guns.onFire(slot, weapon);
  }

  onHit(arc: Arc, dull: boolean): void {
    if (arc === 'top') {
      this.hullFlash.hit(dull);
      this.hullShake = SHAKE_SECONDS;
      return;
    }
    this.plates[arc].hit(dull);
  }

  /** No ram gear to take the jolt: the hull's shake is the hit's. */
  onRam(): void {}

  update(b: BehemothState, at: Pose, rings: readonly number[], mounts: readonly number[], dt: number, time: number): void {
    this.root.setVisible(!b.destroyed);
    this.at = at;
    this.guns.update(b, at, rings, mounts, dt);
    if (b.destroyed) return;
    this.root.setPosition(viewX(at.x, at.y), viewY(at.x));
    this.root.rotation = viewAngle(at.heading);

    // The legs step with the ground going by, each in its own state; a lost one hangs folded.
    this.dist += Math.hypot(at.x - this.last.x, at.y - this.last.y);
    this.last = { x: at.x, y: at.y };
    for (const l of this.legs) {
      const frac = fraction(component(b, l.set) ?? { hp: 0, max: 1 });
      retexture(l.sprite, frac > 0 ? 'st_leg' : 'st_leg_wreck');
      if (frac <= 0) continue;
      const s = stride(this.dist, l.phase);
      l.sprite.setFrame(legFrame(frac > DAMAGED ? 0 : 1, s.lifted, s.off));
    }

    if (this.hatch) {
      const bay = b.deck[0];
      this.hatch.setFrame(!bay ? 0 : bay.integrity.hp > 0 ? 1 : 2);
    }
    const panelsOn = (addonOf(b, 'blowoutPanels')?.integrity?.hp ?? 0) > 0;
    for (const p of this.panels) retexture(p, panelsOn ? 'bh_panel' : 'bh_panel_open');
    if (this.radome) {
      const intact = (addonOf(b, 'ecmSuite')?.integrity?.hp ?? 0) > 0;
      retexture(this.radome, !intact ? 'bh_radome_stub' : ecmSwitchedOn(b) && b.power.stored > 0 ? 'bh_radome' : 'bh_radome_off');
    }
    // On its last legs it staggers: the flanks judder.
    const judder = treadIntegrity(b) < 0.35 && b.vx > 1 && Math.random() < 0.25 ? 1 : 0;

    const fuse = b.reactorFuse;
    const strobe = fuse !== null && Math.floor(time * (fuse < 0.5 ? 20 : 8)) % 2 === 0;
    const hullFlash = this.hullFlash.step(dt);
    this.hullShake = Math.max(0, this.hullShake - dt);
    if (fuse !== null) this.hullShake = Math.max(this.hullShake, 0.05);
    const hullX = this.hullShake > 0 ? jolt() : 0;
    const allWhite = Math.max(hullFlash, strobe ? 1 : 0);
    whiteOut(this.hull, allWhite);
    this.hull.x = hullX;
    for (const arc of ARMOR_ARCS) this.plates[arc].update(fraction(b.armor[arc]), dt, hullX, allWhite, judder);
    pulseGlow(this.glow, b, time);
  }

  /** A footprint where each working foot comes down (spray in water, not a print), and a puff of dust off it. No tracks. */
  ground(b: BehemothState, _dt: number, g: Ground): void {
    this.walked += Math.hypot(b.x - this.lastSim.x, b.y - this.lastSim.y);
    this.lastSim = { x: b.x, y: b.y };
    const c = Math.cos(b.heading);
    const s = Math.sin(b.heading);
    for (const l of this.legs) {
      if ((component(b, l.set)?.hp ?? 0) <= 0) continue;
      const step = stride(this.walked, l.phase);
      const down = l.lifted && !step.lifted;
      l.lifted = step.lifted;
      if (!down) continue;
      const { x: fx, y: fy } = atCorner(l, legJoints(false, step.off).foot);
      const x = b.x + fx * c - fy * s;
      const y = b.y + fx * s + fy * c;
      if (g.wet(x, y)) {
        g.spray(x, y);
        continue;
      }
      g.mark(x, y, b.heading, 'st_foot');
      g.dust(x, y);
    }
  }

  radomeAt(): { x: number; y: number } | null {
    return radomeWorld(this.radome, this.at);
  }

  reactorAt(): { x: number; y: number } | null {
    return this.root.visible ? radomeWorld(this.glow, this.at) : null;
  }

  muzzle(b: BehemothState, slot: string): Muzzle | null {
    return this.guns.muzzle(b, slot);
  }

  drawnMuzzle(b: BehemothState, slot: string): Muzzle | null {
    return this.guns.drawnMuzzle(b, slot);
  }
}

/**
 * The HUD's schematic: the body 20 wide and 36 long, a leg bent out from each corner (thigh out to
 * the knee, shin to the foot), the armor as the body's rim, the deck bay behind the turret. No trailer.
 */
const SCHEMATIC: Schematic = {
  body: [{ x: 8, y: 8, w: 20, h: 36 }],
  parts: {
    frontLeft: [{ x: 10, y: 6, w: 7, h: 2 }],
    frontRight: [{ x: 19, y: 6, w: 7, h: 2 }],
    rear: [{ x: 10, y: 44, w: 16, h: 2 }],
    left: [{ x: 6, y: 10, w: 2, h: 32 }],
    right: [{ x: 28, y: 10, w: 2, h: 32 }],
    // The legs: a thigh out from the hip, a shin down to the foot.
    treads: [
      { x: 2, y: 12, w: 6, h: 2 },
      { x: 2, y: 4, w: 2, h: 8 },
    ],
    legFR: [
      { x: 28, y: 12, w: 6, h: 2 },
      { x: 32, y: 4, w: 2, h: 8 },
    ],
    legAL: [
      { x: 2, y: 36, w: 6, h: 2 },
      { x: 2, y: 38, w: 2, h: 8 },
    ],
    legAR: [
      { x: 28, y: 36, w: 6, h: 2 },
      { x: 32, y: 38, w: 2, h: 8 },
    ],
    sensors: [{ x: 15, y: 9, w: 6, h: 2 }],
    fireControl: [{ x: 15, y: 12, w: 6, h: 2 }],
    magazine: [{ x: 14, y: 28, w: 8, h: 2 }],
    reactor: [{ x: 14, y: 38, w: 8, h: 5 }],
    deck0: [{ x: 14, y: 31, w: 8, h: 6 }],
    blowoutPanels: [
      { x: 10, y: 33, w: 2, h: 3 },
      { x: 24, y: 33, w: 2, h: 3 },
    ],
    ecmSuite: [{ x: 10, y: 38, w: 3, h: 3 }],
    chin: [{ x: 14, y: 2, w: 8, h: 3 }],
    // The turret, notched at the back round the cupola on its roof.
    turret: [
      { x: 12, y: 16, w: 12, h: 5 },
      { x: 12, y: 21, w: 3, h: 5 },
      { x: 21, y: 21, w: 3, h: 5 },
    ],
    cupola: [{ x: 16, y: 22, w: 4, h: 4 }],
    pd: [{ x: 23, y: 38, w: 3, h: 3 }],
    flankL: [{ x: 9, y: 26, w: 3, h: 5 }],
    flankR: [{ x: 24, y: 26, w: 3, h: 5 }],
    sponsonL: [{ x: 3, y: 20, w: 5, h: 7 }],
    sponsonR: [{ x: 28, y: 20, w: 5, h: 7 }],
    coax: [{ x: 24, y: 17, w: 3, h: 4 }],
    twinTurret: [
      { x: 19, y: 16, w: 5, h: 5 },
      { x: 21, y: 21, w: 3, h: 5 },
    ],
  },
  refits: {
    twinTurret: {
      turret: [
        { x: 12, y: 16, w: 5, h: 5 },
        { x: 12, y: 21, w: 3, h: 5 },
      ],
    },
  },
  labels: { drive: 'Legs' },
};


/**
 * The depot's legs, dropped below the body in one piece: the four as jointed legs side on, the bow
 * to the right, the far side's (right) thinner behind the near side's, each in its own state.
 */
const LEGS_PIECE: PieceArt = {
  has: () => true,
  draw(pen, s, box, time) {
    const sets = ownDrive(s);
    const { x, y, w, h } = box;
    // In `drive.sets` order: fore-left (near), fore-right (far), aft-left (near), aft-right (far).
    // Each: hip, knee (up and out), foot; a far leg is drawn thinner, first. A corner's two legs
    // hang from one hip, as they do from the body's one knuckle at that corner.
    const legs = [
      { hip: [x + w - 48, y + 6], knee: [x + w - 30, y + 1], foot: [x + w - 20, y + h - 3], brush: 3 },
      { hip: [x + w - 48, y + 6], knee: [x + w - 40, y + 1], foot: [x + w - 34, y + h - 8], brush: 2 },
      { hip: [x + 48, y + 6], knee: [x + 30, y + 1], foot: [x + 20, y + h - 3], brush: 3 },
      { hip: [x + 48, y + 6], knee: [x + 40, y + 1], foot: [x + 34, y + h - 8], brush: 2 },
    ] as const;
    const whole = new Mask();
    for (const i of [1, 3, 0, 2]) {
      const set = sets[i];
      const leg = legs[i];
      if (!set || !leg) continue;
      const lv = levelOf(set.hp / set.def.hp);
      const [hx, hy] = leg.hip;
      const [kx, ky] = leg.knee;
      const [fx, fy] = leg.foot;
      const shape = (m: Mask) =>
        m
          .line(hx, hy, kx, ky, leg.brush)
          .line(kx, ky, fx, fy, leg.brush)
          .rect(fx - 3, fy, 7, 2);
      pen.part(shape(new Mask()), lv, time);
      shape(whole);
      if (lv !== 'destroyed') pen.rect(kx, ky, 1, 1, TONES[lv].mid);
    }
    for (let i = 1; i < (s.grades.treads ?? 1); i++) pen.rect(box.x + box.w - 9 - 3 * i, box.y - 3, 2, 2, DIAG.bright);
    return whole;
  },
};

/** The depot's exploded view (render/depotProfile/layout.ts says how a layout reads). */
const LAYOUT: Layout = {
  hull: [
    [50, 114],
    [50, 102],
    [56, 96],
    [198, 96],
    [220, 102],
    [228, 108],
    [228, 114],
  ],
  armor: {
    rear: [
      [50, 114],
      [50, 102],
      [56, 96],
      [62, 96],
      [55, 103],
      [55, 114],
    ],
    frontLeft: [
      [198, 96],
      [220, 102],
      [228, 108],
      [228, 114],
      [224, 114],
      [224, 110],
      [217, 105],
      [196, 100],
    ],
    left: [
      [55, 110],
      [224, 110],
      [224, 114],
      [55, 114],
    ],
    right: [
      [60, 107],
      [192, 107],
    ],
    frontRight: [
      [200, 100],
      [214, 104],
    ],
  },
  pieces: {
    // The gun, high, its second gun over it and the coax pulled forward off its cheek.
    turret: { box: { x: 136, y: 44, w: 32, h: 16 }, socket: { x: 140, y: 93, w: 24, h: 3 }, axis: [[152, 61], [152, 92]], out: up },
    twinTurret: { box: { x: 139, y: 24, w: 26, h: 9 }, socket: { x: 142, y: 37, w: 20, h: 2 }, axis: [[152, 34], [152, 36]], out: up, slide: 3 },
    coax: { box: { x: 214, y: 50, w: 14, h: 7 }, socket: { x: 168, y: 51, w: 2, h: 5 }, axis: [[213, 53], [171, 53]], out: fore },
    // The cupola, pulled aft off the turret's roof (the second gun has the room over it).
    cupola: { box: { x: 112, y: 46, w: 12, h: 8 }, socket: { x: 133, y: 48, w: 2, h: 5 }, axis: [[125, 50], [131, 50]], out: [-1, 0] },
    // The aft deck's kit, high over the stern: the point defense and the radome.
    pd: { box: { x: 60, y: 42, w: 12, h: 8 }, socket: { x: 61, y: 93, w: 10, h: 3 }, axis: [[66, 51], [66, 92]], out: up },
    ecmSuite: { box: { x: 76, y: 40, w: 12, h: 14 }, socket: { x: 79, y: 93, w: 6, h: 3 }, axis: [[82, 55], [82, 92]], out: up },
    // What's drawn out of the hull and the deck kit, low; the reactor out past the stern.
    reactor: {
      box: { x: 22, y: 64, w: 20, h: 22 },
      socket: { x: 52, y: 100, w: 14, h: 9 },
      hidden: true,
      axis: [[43, 76], [52, 99]],
      out: [-1, -1],
      tag: { text: 'REACTOR', x: 19, y: 68, align: 'right' },
    },
    magazine: {
      box: { x: 92, y: 66, w: 14, h: 16 },
      socket: { x: 94, y: 100, w: 12, h: 9 },
      hidden: true,
      axis: [[99, 83], [99, 99]],
      out: up,
      tag: { text: 'MAG', x: 99, y: 58, align: 'center' },
    },
    deck0: { box: { x: 110, y: 68, w: 16, h: 16 }, socket: { x: 112, y: 93, w: 12, h: 3 }, axis: [[118, 85], [118, 92]], out: up },
    flankR: {
      box: { x: 130, y: 76, w: 12, h: 7 },
      socket: { x: 131, y: 100, w: 10, h: 5 },
      hidden: true,
      axis: [[136, 84], [136, 99]],
      out: up,
      tag: { text: 'R', x: 136, y: 68, align: 'center' },
    },
    blowoutPanels: { box: { x: 160, y: 82, w: 14, h: 4 }, socket: { x: 160, y: 93, w: 14, h: 3 }, axis: [[167, 87], [167, 92]], out: up, slide: 3 },
    sponsonR: {
      box: { x: 178, y: 72, w: 16, h: 9 },
      socket: { x: 179, y: 100, w: 14, h: 5 },
      hidden: true,
      axis: [[186, 82], [186, 99]],
      out: up,
      tag: { text: 'RS', x: 186, y: 64, align: 'center' },
    },
    // Forward, beyond the head.
    sensors: {
      box: { x: 244, y: 64, w: 14, h: 8 },
      socket: { x: 204, y: 97, w: 10, h: 3 },
      axis: [[243, 72], [215, 98]],
      out: [1, -1],
      slide: 3,
      tag: { text: 'SENSORS', x: 244, y: 55, align: 'left' },
    },
    fireControl: {
      box: { x: 244, y: 80, w: 16, h: 10 },
      socket: { x: 206, y: 102, w: 12, h: 6 },
      hidden: true,
      axis: [[243, 88], [219, 104]],
      out: [1, -1],
      slide: 3,
      tag: { text: 'FIRE CTL', x: 244, y: 93, align: 'left' },
    },
    chin: { box: { x: 244, y: 104, w: 16, h: 9 }, socket: { x: 228, y: 106, w: 3, h: 5 }, axis: [[243, 108], [232, 108]], out: fore },
    // The near side's mounts, dropped below the body.
    flankL: {
      box: { x: 130, y: 120, w: 12, h: 7 },
      socket: { x: 130, y: 108, w: 12, h: 5 },
      axis: [[136, 119], [136, 114]],
      out: down,
      slide: 2,
      tag: { text: 'L', x: 127, y: 120, align: 'right' },
    },
    sponsonL: {
      box: { x: 178, y: 120, w: 16, h: 8 },
      socket: { x: 179, y: 108, w: 14, h: 5 },
      axis: [[186, 119], [186, 114]],
      out: down,
      slide: 2,
      tag: { text: 'LS', x: 175, y: 120, align: 'right' },
    },
    // The legs, dropped below.
    treads: {
      box: { x: 52, y: 132, w: 176, h: 30 },
      socket: { x: 52, y: 114, w: 176, h: 1 },
      axis: [[100, 131], [100, 116]],
      out: down,
      slide: 2,
      tag: { text: 'LEGS', x: 49, y: 139, align: 'right' },
    },
  },
  seams: [88, 128, 196],
  light: [222, 105],
  treadAxes: [],
  // Unused: it tows nothing.
  trailer: { bedY: 104, bedH: 8, beltY: 132, beltH: 14, lower: 78, upper: 52, bay: 20, hitch: 50 },
};

export const STRIDER_ART: HullArt = {
  textures,
  view: (scene, b) => new StriderView(scene, b),
  schematic: SCHEMATIC,
  profile: { layout: LAYOUT, pieces: { treads: LEGS_PIECE } },
};
