import Phaser from 'phaser';
import { ARMOR_ARCS, type ArmorArc } from '../../content/chassis';
import type { WeaponId } from '../../content/weapons';
import { addonOf, fraction, hitched, treadIntegrity, type BehemothState } from '../../sim/behemoth';
import { ecmSwitchedOn } from '../../sim/ecm';
import type { Arc } from '../../sim/events';
import { HitFlash, jolt, Plate, pulseGlow, radomeWorld, retexture, SHAKE_SECONDS, TreadPods, whiteOut } from './compositor';
import { levelOf, TONES } from '../depotProfile/style';
import { down, fore, up, type Layout } from '../depotProfile/layout';
import { Mask } from '../depotProfile/raster';
import type { Pose } from '../interp';
import { canvasTexture } from '../painter';
import { PAL } from '../palette';
import { BH, css, derive, makeHeatMask, makeStub, makeTreadSheet, makeTreadWreck, makeWear, pixelsOf, shape, TURRET_BARREL } from '../oldPictures/placeholder';
import { addonDef } from '../../sim/depot';
import { viewAngle, viewX, viewY } from '../../viewTransform';
import { lightPilot } from '../light/lightSwitch';
import { lance as LIT } from '../lit/heights/lance';
import { behemoth as CLASS2 } from '../lit/heights/behemoth';
import { kitImages, kitSchematic, paintKit } from './amphib';
import { GunRig } from './gunRig';
import type { Ground, HullArt, HullView, Muzzle, Schematic } from './types';

/**
 * The Lance's art (SPEC §5.5, §11.2): seen from above, one triangle. A broad stern, and two long
 * straight faces from its corners to a point at the prow, split down a lit ridge; the guns ride the
 * faces and the casemate sits on the centerline; the tread pods are tucked under the stern, showing
 * only where they run out behind it. Its textures (`ln_*`), its battle view, the HUD's schematic,
 * and the depot's exploded view.
 */

/** The hull texture: 64 long (x = hull x + 32), the stern 41 across, the nose a point. */
export const HULL = { w: 64, h: 42, stern: 20.5 };
/**
 * Where the faces' front plates begin (texture x): ahead of it a face is its front plate, behind it
 * (back to the stern band) its flank plate. At hull x 0, by the face mounts.
 */
export const FRONT = 32;
/** The stern band, the rear plate (texture x below this). */
export const STERN = 4;
/** The tread pods: short, under the stern, running out a little behind it. */
export const TREAD = { w: 24, h: 11, x: -27, y: 9.5 };
/** The outboard pods (add-on): outriggers beside the stern's corners. */
export const OUTER = { w: 24, h: 8, x: -24 };
/** The prow's blade over the nose; `x` is its center along the hull. */
export const PROW = { w: 15, h: 14, x: 26.5 };
/** The casemate's housing; `x` is its center (the gun's pivot is at 12, near its front). */
export const CASEMATE = { w: 14, h: 12, x: 9 };

/** Half the hull's width at texture column x (a pixel's center): straight faces from the stern's corners to the nose. */
export function halfW(x: number): number {
  const face = (HULL.stern * (HULL.w - x)) / HULL.w;
  return x < 1.5 ? Math.min(face, HULL.stern - (1.5 - x) * 2) : face;
}

function textures(scene: Phaser.Scene): void {
  const { w, h } = HULL;
  const cy = h / 2;
  const inHull = (x: number, y: number) => Math.abs(y + 0.5 - cy) <= halfW(x + 0.5);
  const inside = (x: number, y: number) => Math.abs(y + 0.5 - cy) <= halfW(x + 0.5) - 1;
  const upper = (y: number) => y + 0.5 < cy;
  canvasTexture(scene, 'ln_hull', w, h, (p) => {
    // Lit from the top of the screen: the left face brighter, the right one in shade, a ridge between.
    shape(p, w, h, inHull, PAL.outline, (_x, y) => (upper(y) ? PAL.steelMid : PAL.steel));
    for (let x = STERN; x < w; x++) {
      for (let y = 0; y < h; y++) if (inside(x, y) && upper(y) && x > 12) p.px(x, y, PAL.steelHi);
      if (x > 12 && inside(x, cy - 1)) p.px(x, cy - 1, PAL.steelGlint);
      if (x > 12 && inside(x, cy)) p.px(x, cy, PAL.steelDark);
    }
    // A plate seam three in from each face, lit on its inner side, the length of the hull.
    for (let x = STERN + 1; x < w - 6; x++) {
      const off = Math.round(halfW(x + 0.5) - 3);
      if (off < 2) continue;
      p.px(x, Math.floor(cy - off), PAL.steelDark);
      p.px(x, Math.floor(cy - off) + 1, PAL.steelGlint);
      p.px(x, Math.floor(cy + off), PAL.steelDark);
    }
    // Seams across each face where the front plate meets the flank plate, and the stern band's edge.
    for (const x0 of [FRONT, STERN]) {
      for (let y = 1; y < h - 1; y++) {
        if (!inside(x0, y) || (x0 === FRONT && Math.abs(y + 0.5 - cy) < halfW(x0 + 0.5) - 5)) continue;
        p.px(x0, y, PAL.steelDark);
        if (inside(x0 + 1, y)) p.px(x0 + 1, y, PAL.steelGlint);
      }
    }
    // The aft deck between the faces: a flat panel, vents either side of the spine.
    for (let x = STERN + 2; x < 13; x++) for (let y = 0; y < h; y++) if (inside(x, y) && Math.abs(y + 0.5 - cy) < halfW(x + 0.5) - 4) p.px(x, y, upper(y) ? PAL.steelMid : PAL.steel);
    for (let x = 6; x < 18; x += 3) for (const y of [cy - 9, cy - 8, cy + 7, cy + 8]) if (inside(x, y)) p.px(x, y, PAL.steelDark);
    // The reactor's housing aft (its glow is a sprite).
    p.disc(11, cy, 5.5, PAL.outline);
    p.disc(11, cy, 4.5, PAL.steelDark);
    // Power conduits up each face inside its seam, from the reactor to the prow.
    for (let x = 16; x < w - 8; x++) {
      if (x % 6 === 5) continue;
      const off = Math.round(halfW(x + 0.5) - 5);
      if (off < 2) continue;
      p.px(x, Math.floor(cy - off), PAL.glowDim);
      p.px(x, Math.floor(cy + off), PAL.glowDim);
    }
    // The left face's edge catches the light.
    for (let x = 1; x < w - 1; x++) {
      const top = Math.ceil(cy - halfW(x + 0.5));
      if (inside(x, top + 1)) p.px(x, top + 1, PAL.steelGlint);
    }
    // Sensor eyes either side of the ridge, behind the prow.
    for (const y of [cy - 3, cy + 2]) {
      p.px(w - 16, y, PAL.glow);
      p.px(w - 17, y, PAL.glowDim);
    }
  });

  // The plates: each face's front plate (ahead of FRONT), each face's flank plate (the strip along
  // the face behind it), and the stern band.
  const strip = (x: number, y: number) => Math.abs(y + 0.5 - cy) >= halfW(x + 0.5) - 5;
  const front = (x: number) => x > FRONT;
  const flank = (x: number, y: number) => x >= STERN && x <= FRONT && strip(x, y);
  derive(scene, 'ln_hull', 'ln_plate_frontLeft', (x, y, c) => (front(x) && upper(y) ? css(c) : null));
  derive(scene, 'ln_hull', 'ln_plate_frontRight', (x, y, c) => (front(x) && !upper(y) ? css(c) : null));
  derive(scene, 'ln_hull', 'ln_plate_left', (x, y, c) => (flank(x, y) && upper(y) ? css(c) : null));
  derive(scene, 'ln_hull', 'ln_plate_right', (x, y, c) => (flank(x, y) && !upper(y) ? css(c) : null));
  derive(scene, 'ln_hull', 'ln_plate_rear', (x, _y, c) => (x < STERN ? css(c) : null));

  // Wear on each plate's face.
  const hull = pixelsOf(scene, 'ln_hull');
  const opaque = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && hull.data[(y * w + x) * 4 + 3]! > 0;
  const face = (x: number, y: number) => opaque(x, y) && opaque(x - 1, y) && opaque(x + 1, y) && opaque(x, y - 1) && opaque(x, y + 1);
  makeWear(scene, 'ln_wear_frontLeft', w, h, (x, y) => face(x, y) && x > FRONT + 1 && upper(y), 5, 41);
  makeWear(scene, 'ln_wear_frontRight', w, h, (x, y) => face(x, y) && x > FRONT + 1 && !upper(y), 5, 44);
  makeWear(scene, 'ln_wear_left', w, h, (x, y) => face(x, y) && flank(x, y) && x > STERN && upper(y), 3, 45);
  makeWear(scene, 'ln_wear_right', w, h, (x, y) => face(x, y) && flank(x, y) && x > STERN && !upper(y), 3, 46);
  makeWear(scene, 'ln_wear_rear', w, h, (x, y) => face(x, y) && x < STERN, 2, 42);

  // Its tread pods and their wreck, and the outboard pods'.
  makeTreadSheet(scene, 'ln_tread', TREAD.w, TREAD.h, BH.tread.frames);
  makeTreadWreck(scene, 'ln_tread', TREAD.w, TREAD.h);
  makeTreadSheet(scene, 'ln_tread_outer', OUTER.w, OUTER.h, BH.tread.frames);
  makeTreadWreck(scene, 'ln_tread_outer', OUTER.w, OUTER.h);
  paintKit(scene, [TREAD.w, OUTER.w]);

  // The prow: a heavy chevron blade over the nose, its edge lit, riveted along its back.
  canvasTexture(scene, 'ln_prow', PROW.w, PROW.h, (p) => {
    const c = PROW.h / 2;
    // A shade outside the faces' slope, so the blade sits over the hull's edge.
    const reach = (x: number) => 0.8 + (PROW.w - x) * (HULL.stern / HULL.w) + 0.6;
    const blade = (x: number, y: number) => {
      const d = Math.abs(y + 0.5 - c);
      return d <= reach(x + 0.5) && d >= reach(x + 0.5) - 2.6;
    };
    shape(p, PROW.w, PROW.h, blade, PAL.outline, (x, y) => (Math.abs(y + 0.5 - c) >= reach(x + 0.5) - 1.2 ? PAL.steelGlint : y < c ? PAL.steelMid : PAL.steelDark));
    for (const x of [2, 6, 10]) {
      const d = Math.round(reach(x + 0.5) - 2);
      if (blade(x, c - d - 1)) p.px(x, c - d - 1, PAL.steelHi);
      if (blade(x, c + d)) p.px(x, c + d, PAL.steelHi);
    }
  });
  makeStub(scene, 'ln_prow', 71, Infinity, 0.25);

  // The casemate: a low faceted housing, the gun's port at its front.
  canvasTexture(scene, 'ln_casemate', CASEMATE.w, CASEMATE.h, (p) => {
    const cw = CASEMATE.w;
    const ch = CASEMATE.h / 2;
    const half = (x: number) => (x < 3 ? ch - 3 + x : x > cw - 5 ? ch - (x - (cw - 5)) : ch);
    shape(p, cw, CASEMATE.h, (x, y) => Math.abs(y + 0.5 - ch) <= half(x + 0.5), PAL.outline, (_x, y) => (y < ch - 1 ? PAL.steelHi : y < ch + 1 ? PAL.steelMid : PAL.steel));
    for (let y = 3; y < CASEMATE.h - 3; y++) p.px(4, y, PAL.steelDark);
    p.rect(cw - 4, ch - 2, 2, 4, PAL.outline);
    p.px(2, ch - 3, PAL.glow);
    p.px(2, ch + 2, PAL.glow);
  });

  // Any main gun on a mount of its own (the casemate): its turret barrel, run out from the pivot at
  // the middle of the texture (`GunRig` turns own mounts round their middle), with its stub and heat.
  Object.entries(TURRET_BARREL).forEach(([id, barrel], i) => {
    const key = `wpn_${id}`;
    if (!barrel || scene.textures.exists(key)) return;
    const half = barrel.w + 2;
    const src = pixelsOf(scene, barrel.key);
    canvasTexture(scene, key, half * 2, barrel.h, (p) => {
      for (let y = 0; y < barrel.h; y++) {
        for (let x = 0; x < barrel.w; x++) {
          const k = (y * barrel.w + x) * 4;
          if (src.data[k + 3] === 0) continue;
          p.px(half + 2 + x, y, css([src.data[k]!, src.data[k + 1]!, src.data[k + 2]!, src.data[k + 3]!]));
        }
      }
      // The mantlet round the pivot.
      p.rect(half - 2, 0, 4, barrel.h, PAL.outline);
      p.rect(half - 1, 1, 2, barrel.h - 2, PAL.steelMid);
    });
    makeStub(scene, key, 72 + i, half + 2 + barrel.stub);
    makeHeatMask(scene, key, half * 2, half + 2 + barrel.heatFrom);
  });
}

/**
 * The Lance in battle, from component sprites (SPEC §11.2): two short tread pods under the stern,
 * the triangle, its plates (each face's front and flank plates, the stern band), the prow, the
 * casemate's housing, the reactor's glow, the guns (`GunRig`, every one on its own mount), and the
 * add-ons it takes (outboard pods as outriggers at the stern's corners, the tail sponson's housing,
 * blowout panels, the ECM radome, the hitch). Each plate shakes, flashes, and wears on its own; the
 * prow chars when it's spent.
 */
class LanceView implements HullView {
  readonly root: Phaser.GameObjects.Container;
  private readonly pods: TreadPods;
  private readonly prow: Phaser.GameObjects.Image;
  private readonly prowPlate: Plate;
  private readonly panels: Phaser.GameObjects.Image[];
  private readonly radome: Phaser.GameObjects.Image | null;
  private readonly hitch: Phaser.GameObjects.Image | null;
  private readonly hull: Phaser.GameObjects.Image;
  private readonly plates: Record<ArmorArc, Plate>;
  private readonly glow: Phaser.GameObjects.Image;
  private readonly guns: GunRig;
  private readonly hullFlash = new HitFlash();
  private hullShake = 0;
  private at: Pose | null = null;

  constructor(scene: Phaser.Scene, b: BehemothState) {
    const inner = [-1, 1].map((side) => scene.add.sprite(TREAD.x, side * TREAD.y, 'ln_tread', 0).setFlipY(side > 0));
    const outerAt = b.chassis.addonMounts.outerTreads?.anchors[0]?.y;
    const outer =
      addonOf(b, 'outerTreads') && outerAt !== undefined
        ? [-1, 1].map((side) => scene.add.sprite(OUTER.x, side * Math.abs(outerAt), 'ln_tread_outer', 0).setFlipY(side > 0))
        : [];
    this.pods = new TreadPods(scene, b, [
      ...inner.map((sprite, i) => ({ sprite, key: 'ln_tread', set: 'treads', shape: i === 0 ? 'a' : 'b' }) as const),
      ...outer.map((sprite, i) => ({ sprite, key: 'ln_tread_outer', set: 'outerTreads', shape: i === 0 ? 'b' : 'a' }) as const),
    ]);
    // The amphibious kit, on the outermost pods: on the stock pods only what runs out behind the stern shows.
    const kitPods = outer.length > 0 ? outer.map((p) => ({ x: p.x, y: p.y, w: OUTER.w, h: OUTER.h })) : inner.map((p) => ({ x: p.x, y: p.y, w: TREAD.w, h: TREAD.h }));
    const kit = kitImages(scene, addonOf(b, 'amphibKit') ? kitPods : []);
    this.hull = scene.add.image(0, 0, 'ln_hull');
    // Each armor arc's plate and its wear, all cut from the hull's texture.
    const plate = (arc: ArmorArc) => [scene.add.image(0, 0, `ln_plate_${arc}`), scene.add.image(0, 0, `ln_wear_${arc}`, 0).setVisible(false)] as const;
    const parts = Object.fromEntries(ARMOR_ARCS.map((arc) => [arc, plate(arc)])) as Record<ArmorArc, ReturnType<typeof plate>>;
    this.prow = scene.add.image(PROW.x, 0, 'ln_prow');
    const casemate = scene.add.image(CASEMATE.x, 0, 'ln_casemate');
    const panelsAt = addonOf(b, 'blowoutPanels') ? (b.chassis.addonMounts.blowoutPanels?.anchors ?? []) : [];
    this.panels = panelsAt.map((p) => scene.add.image(p.x, p.y, 'bh_panel'));
    const radomeAt = addonOf(b, 'ecmSuite') ? b.chassis.addonMounts.ecmSuite?.anchors[0] : undefined;
    this.radome = radomeAt ? scene.add.image(radomeAt.x, radomeAt.y, 'bh_radome') : null;
    const hitchAt = b.trailer ? b.chassis.addonMounts[b.trailer.def.id]?.hitch : undefined;
    this.hitch = hitchAt ? scene.add.image(hitchAt.x - 1, hitchAt.y, 'bh_hitch').setOrigin(0, 0.5).setVisible(hitched(b) !== null) : null;
    // A flank's plate is the strip along the back of its face, and the pods under it.
    const flank = (arc: 'left' | 'right', i: 0 | 1) => new Plate([parts[arc][0], inner[i]!, ...(outer[i] ? [outer[i]] : []), ...kit[i]], parts[arc][1], 'y');
    this.plates = {
      frontLeft: new Plate([parts.frontLeft[0]], parts.frontLeft[1], 'x'),
      frontRight: new Plate([parts.frontRight[0]], parts.frontRight[1], 'x'),
      rear: new Plate([parts.rear[0]], parts.rear[1], 'x'),
      left: flank('left', 0),
      right: flank('right', 1),
    };
    this.prowPlate = new Plate([this.prow], null, 'x');
    this.glow = scene.add.image(-21, 0, 'bh_glow').setBlendMode(Phaser.BlendModes.ADD);
    this.guns = new GunRig(scene, b, undefined, LIT.deck);
    // The tail sponson's housing, under whatever it carries.
    const sponson = b.chassis.addonMounts.tailSponson?.anchors[0];
    const housing = sponson && addonOf(b, 'tailSponson') ? [scene.add.image(sponson.x, sponson.y, 'bh_sponson').setRotation(Math.PI / 2)] : [];
    // Under the light the shared add-ons (drawn for the Class II's deck) ride down or up to this hull's.
    const light = lightPilot();
    if (light) {
      const lift = LIT.deck - CLASS2.deck;
      for (const o of [...this.panels, ...(this.radome ? [this.radome] : []), ...housing, ...(this.hitch ? [this.hitch] : [])]) light.rides(o, lift);
    }
    this.root = scene.add.container(viewX(b.x, b.y), viewY(b.x), [
      ...this.pods.thrown,
      ...outer,
      ...inner,
      ...kit[0],
      ...kit[1],
      ...(this.hitch ? [this.hitch] : []),
      this.hull,
      ...ARMOR_ARCS.flatMap((arc) => parts[arc]),
      this.prow,
      ...this.panels,
      this.glow,
      ...(this.radome ? [this.radome] : []),
      ...housing,
      casemate,
      ...this.guns.ownMounts,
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

  /** The prow takes the jolt. */
  onRam(): void {
    this.prowPlate.hit();
  }

  update(b: BehemothState, at: Pose, rings: readonly number[], mounts: readonly number[], dt: number, time: number): void {
    this.root.setVisible(!b.destroyed);
    this.at = at;
    this.guns.update(b, at, rings, mounts, dt);
    if (b.destroyed) return;
    this.root.setPosition(viewX(at.x, at.y), viewY(at.x));
    this.root.rotation = viewAngle(at.heading);

    retexture(this.prow, (addonOf(b, 'ramPlow')?.integrity?.hp ?? 0) > 0 ? 'ln_prow' : 'ln_prow_stub');
    const panelsOn = (addonOf(b, 'blowoutPanels')?.integrity?.hp ?? 0) > 0;
    for (const p of this.panels) retexture(p, panelsOn ? 'bh_panel' : 'bh_panel_open');
    if (this.radome) {
      const intact = (addonOf(b, 'ecmSuite')?.integrity?.hp ?? 0) > 0;
      retexture(this.radome, !intact ? 'bh_radome_stub' : ecmSwitchedOn(b) && b.power.stored > 0 ? 'bh_radome' : 'bh_radome_off');
    }
    this.hitch?.setVisible(hitched(b) !== null);
    this.pods.update(b, at, BH.tread.frames);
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
    this.prowPlate.update(1, dt, hullX, allWhite, judder);
    pulseGlow(this.glow, b, time);
  }

  ground(b: BehemothState, dt: number, ground: Ground): void {
    this.pods.ground(b, dt, ground);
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

/** The triangle in nine steps from the nose to the stern: step i is rows 6i..6i+6, half-width 2 + 2i. */
const STEPS = [0, 1, 2, 3, 4, 5, 6, 7, 8];
const half = (i: number) => 2 + 2 * i;

/**
 * The HUD's schematic: the triangle, 36 across the stern and 56 long, the trailer below. Each face's
 * front plate runs down its edge to the face mounts, its flank plate on from there to the stern.
 */
const SCHEMATIC: Schematic = {
  body: STEPS.map((i) => ({ x: 18 - half(i), y: 6 * i, w: 2 * half(i), h: 6 })),
  parts: {
    treads: [
      { x: 5, y: 41, w: 4, h: 15 },
      { x: 27, y: 41, w: 4, h: 15 },
    ],
    frontLeft: STEPS.slice(0, 5).map((i) => ({ x: 18 - half(i), y: 6 * i, w: 2, h: 6 })),
    frontRight: STEPS.slice(0, 5).map((i) => ({ x: 16 + half(i), y: 6 * i, w: 2, h: 6 })),
    left: STEPS.slice(5).map((i) => ({ x: 18 - half(i), y: 6 * i, w: 2, h: 6 })),
    right: STEPS.slice(5).map((i) => ({ x: 16 + half(i), y: 6 * i, w: 2, h: 6 })),
    rear: [{ x: 2, y: 54, w: 32, h: 2 }],
    sensors: [{ x: 16, y: 6, w: 4, h: 3 }],
    fireControl: [{ x: 15, y: 22, w: 6, h: 2 }],
    magazine: [{ x: 14, y: 37, w: 8, h: 2 }],
    reactor: [{ x: 13, y: 42, w: 10, h: 7 }],
    // The prow over the nose.
    ramPlow: [
      { x: 16, y: -4, w: 4, h: 2 },
      { x: 14, y: -2, w: 8, h: 2 },
    ],
    blowoutPanels: [
      { x: 11, y: 37, w: 2, h: 2 },
      { x: 23, y: 37, w: 2, h: 2 },
    ],
    // Outriggers at the stern's corners.
    outerTreads: [
      { x: -6, y: 41, w: 4, h: 15 },
      { x: 38, y: 41, w: 4, h: 15 },
    ],
    ecmSuite: [{ x: 24, y: 43, w: 3, h: 3 }],
    amphibKit: kitSchematic(-2, 37, 43, 56),
    // The guns: the casemate on the centerline, the bows and faces and shoulders down the two faces.
    casemate: [{ x: 15, y: 11, w: 6, h: 8 }],
    bowL: [{ x: 12, y: 14, w: 3, h: 3 }],
    bowR: [{ x: 21, y: 14, w: 3, h: 3 }],
    faceL: [{ x: 10, y: 25, w: 4, h: 5 }],
    faceR: [{ x: 22, y: 25, w: 4, h: 5 }],
    shoulderL: [{ x: 8, y: 31, w: 4, h: 5 }],
    shoulderR: [{ x: 24, y: 31, w: 4, h: 5 }],
    pd: [{ x: 9, y: 43, w: 3, h: 3 }],
    tailSponson: [{ x: 14, y: 50, w: 8, h: 4 }],
  },
  refits: { outerTreads: { amphibKit: kitSchematic(-8, 43, 43, 56) } },
  trailer: { bar: { x: 17, y: 57, w: 2, h: 3 } },
};


/**
 * The depot's exploded view: a low aft deck, then the long glacis sloping down to the nose. The guns
 * of the far face rise high with the casemate, the deck kit and the core parts lift low, the near
 * face's guns drop below the hull, the prow and the sensors go forward, and the tail sponson goes up
 * and back over the trailer.
 */
const LAYOUT: Layout = {
  hull: [
    [36, 118],
    [36, 102],
    [42, 96],
    [110, 96],
    [236, 114],
    [242, 118],
  ],
  armor: {
    rear: [
      [36, 118],
      [36, 102],
      [42, 96],
      [48, 96],
      [41, 103],
      [41, 118],
    ],
    frontLeft: [
      [110, 96],
      [236, 114],
      [242, 118],
      [206, 118],
      [206, 114],
      [110, 100],
    ],
    left: [
      [41, 114],
      [202, 114],
      [202, 118],
      [41, 118],
    ],
    right: [
      [44, 111],
      [180, 111],
    ],
    frontRight: [
      [114, 100],
      [220, 112],
    ],
  },
  pieces: {
    // High: the tail sponson up and back, the point defense, the far face's guns, the casemate.
    tailSponson: { box: { x: 14, y: 28, w: 16, h: 9 }, socket: { x: 40, y: 96, w: 10, h: 3 }, axis: [[31, 37], [44, 95]], out: [-1, -1], slide: 3 },
    pd: { box: { x: 62, y: 32, w: 12, h: 8 }, socket: { x: 70, y: 94, w: 8, h: 3 }, axis: [[68, 41], [74, 93]], out: up },
    shoulderR: {
      box: { x: 104, y: 36, w: 16, h: 9 },
      socket: { x: 113, y: 101, w: 12, h: 5 },
      hidden: true,
      axis: [[114, 46], [119, 100]],
      out: up,
      tag: { text: 'R', x: 112, y: 28, align: 'center' },
    },
    faceR: {
      box: { x: 136, y: 30, w: 16, h: 9 },
      socket: { x: 138, y: 103, w: 12, h: 5 },
      hidden: true,
      axis: [[144, 40], [144, 102]],
      out: up,
      tag: { text: 'R', x: 144, y: 22, align: 'center' },
    },
    casemate: { box: { x: 168, y: 30, w: 32, h: 16 }, socket: { x: 178, y: 105, w: 16, h: 3 }, axis: [[186, 47], [186, 104]], out: up },
    // Low: the core parts and the deck kit.
    reactor: {
      box: { x: 44, y: 62, w: 20, h: 22 },
      socket: { x: 58, y: 101, w: 16, h: 11 },
      hidden: true,
      axis: [[54, 85], [64, 100]],
      out: up,
      tag: { text: 'REACTOR', x: 54, y: 53, align: 'center' },
    },
    ecmSuite: { box: { x: 78, y: 60, w: 12, h: 14 }, socket: { x: 82, y: 94, w: 6, h: 3 }, axis: [[84, 75], [85, 93]], out: up },
    magazine: {
      box: { x: 96, y: 62, w: 14, h: 16 },
      socket: { x: 98, y: 101, w: 12, h: 10 },
      hidden: true,
      axis: [[103, 79], [104, 100]],
      out: up,
      tag: { text: 'MAG', x: 103, y: 53, align: 'center' },
    },
    blowoutPanels: { box: { x: 124, y: 80, w: 14, h: 4 }, socket: { x: 122, y: 97, w: 12, h: 3 }, axis: [[131, 85], [128, 96]], out: up, slide: 3 },
    fireControl: {
      box: { x: 150, y: 64, w: 16, h: 10 },
      socket: { x: 150, y: 104, w: 12, h: 7 },
      hidden: true,
      axis: [[158, 75], [156, 103]],
      out: up,
      tag: { text: 'FIRE CTL', x: 158, y: 55, align: 'center' },
    },
    bowR: {
      box: { x: 200, y: 74, w: 12, h: 7 },
      socket: { x: 199, y: 111, w: 10, h: 4 },
      hidden: true,
      axis: [[206, 82], [204, 110]],
      out: up,
      tag: { text: 'R', x: 206, y: 66, align: 'center' },
    },
    // Forward, beyond the nose.
    sensors: {
      box: { x: 256, y: 62, w: 14, h: 8 },
      socket: { x: 214, y: 110, w: 10, h: 3 },
      axis: [[255, 70], [222, 109]],
      out: [1, -1],
      slide: 3,
      tag: { text: 'SENSORS', x: 256, y: 53, align: 'left' },
    },
    ramPlow: { box: { x: 252, y: 98, w: 30, h: 20 }, socket: { x: 240, y: 114, w: 3, h: 4 }, axis: [[251, 112], [243, 115]], out: fore, slide: 2 },
    // The near face's guns, dropped below the hull.
    shoulderL: {
      box: { x: 102, y: 122, w: 16, h: 8 },
      socket: { x: 113, y: 110, w: 12, h: 5 },
      axis: [[114, 121], [118, 115]],
      out: down,
      slide: 2,
      tag: { text: 'L', x: 99, y: 122, align: 'right' },
    },
    faceL: {
      box: { x: 134, y: 122, w: 16, h: 8 },
      socket: { x: 136, y: 110, w: 12, h: 5 },
      axis: [[142, 121], [142, 115]],
      out: down,
      slide: 2,
      tag: { text: 'L', x: 131, y: 122, align: 'right' },
    },
    bowL: {
      box: { x: 196, y: 121, w: 12, h: 7 },
      socket: { x: 197, y: 113, w: 10, h: 4 },
      axis: [[202, 120], [202, 117]],
      out: down,
      slide: 2,
      tag: { text: 'L', x: 193, y: 121, align: 'right' },
    },
    // The running gear: two short pods under the stern and shoulders.
    treads: { box: { x: 40, y: 132, w: 148, h: 14 }, socket: { x: 40, y: 118, w: 148, h: 1 }, axis: [[0, 0], [0, 0]], out: down, slide: 2 },
    outerTreads: { box: { x: 48, y: 150, w: 132, h: 14 }, socket: { x: 48, y: 146, w: 132, h: 1 }, axis: [[0, 0], [0, 0]], out: down, slide: 2 },
    amphibKit: { box: { x: 12, y: 150, w: 30, h: 14 }, socket: { x: 37, y: 136, w: 2, h: 6 }, axis: [[42, 156], [38, 143]], out: down, slide: 2 },
  },
  seams: [66, 96],
  light: [232, 114],
  treadAxes: [56, 96, 166, 182],
  trailer: { bedY: 104, bedH: 8, beltY: 132, beltH: 14, lower: 78, upper: 52, bay: 20, hitch: 36 },
};

export const LANCE_ART: HullArt = {
  textures,
  view: (scene, b) => new LanceView(scene, b),
  schematic: SCHEMATIC,
  profile: {
    layout: LAYOUT,
    pieces: {
      // The prow, built in: a ram blade on its push frame, drawn its own way (the plow is a dozer blade).
      ramPlow: {
        has: (s) => s.addons.some((a) => a.id === 'ramPlow'),
        draw: (pen, s, b, time) => {
          const a = s.addons.find((q) => q.id === 'ramPlow');
          const lv = levelOf(a?.hp != null ? a.hp / (addonDef(s, 'ramPlow') as { hp: number }).hp : 0);
          const { x, y } = b;
          const m = new Mask()
            .poly([
              [x + 6, y + 2],
              [x + 14, y + 2],
              [x + 29, y + 15],
              [x + 29, y + 17],
              [x + 14, y + 18],
              [x + 6, y + 18],
              [x + 10, y + 10],
            ])
            .line(x, y + 6, x + 8, y + 7, 2)
            .line(x, y + 15, x + 8, y + 14, 2);
          pen.part(m, lv, time);
          if (lv !== 'destroyed') for (const rx of [12, 17, 22]) pen.rect(x + rx, y + 9 + Math.floor((rx - 12) / 3), 2, 2, TONES[lv].mid);
          return m;
        },
      },
    },
  },
};
