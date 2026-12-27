import Phaser from 'phaser';
import { ARMOR_ARCS, type ArmorArc } from '../../content/chassis';
import { CARRIER } from '../../content/hulls/carrier';
import { isDroneBay } from '../../content/trailer';
import { WEAPONS, type WeaponId } from '../../content/weapons';
import { addonOf, deckId, fraction, hitched, treadIntegrity, type BehemothState } from '../../sim/behemoth';
import { fittedChassis } from '../../sim/depot';
import { ecmSwitchedOn } from '../../sim/ecm';
import type { Drone } from '../../sim/entities';
import type { Arc } from '../../sim/events';
import { approach } from '../../sim/math';
import { HitFlash, jolt, Plate, pulseGlow, radomeWorld, retexture, SHAKE_SECONDS, TreadPods, whiteOut } from './compositor';
import { drawEmpty, drawWeapon } from '../depotProfile/kit';
import { down, fore, up, type Layout } from '../depotProfile/layout';
import { Mask } from '../depotProfile/raster';
import { DIAG, levelOf } from '../depotProfile/style';
import type { Pose } from '../interp';
import { lightPilot } from '../light/lightSwitch';
import { behemoth as LIT } from '../lit/heights/behemoth';
import { carrier as LIT_CV } from '../lit/heights/carrier';
import { canvasTexture } from '../painter';
import { PAL } from '../palette';
import { BH, css, derive, makeStub, makeWear, pixelsOf, shape, TR } from '../oldPictures/placeholder';
import { viewAngle, viewX, viewY } from '../../viewTransform';
import { kitImages, kitSchematic } from './amphib';
import { GunRig } from './gunRig';
import type { Ground, HullArt, HullView, Muzzle, PieceArt, Schematic } from './types';

/**
 * The Carrier's art (SPEC §5.5, §11.2): a flat deck on the Class II's two tread pods, three bay wells
 * down its left side under hinged hatches, the island turret on a barbette at its right edge, and the
 * reactor at the stern. Its textures (`cv_*`), battle view, the HUD's schematic, and the depot's
 * exploded view. Built as the Class II's is (render/hulls/class2.ts).
 */

/** Sizes: the deck (texture), the island's turret, a hatch door (half a bay well, hinged on its outer edge). */
const CV = {
  hull: { w: 62, h: 32 },
  island: { w: 16, h: 14 },
  hatch: { w: TR.module.w, h: TR.module.h / 2 },
  /** Chevron seams across the deck (texture x at the spine): the outer two bound the rear and front plates. */
  seams: [11, 31, 51] as const,
  /** The reactor's housing, texture x (hull x −26). */
  reactor: 5,
};

/** Hull space → the deck texture's pixels. */
const tx = (x: number) => x + CV.hull.w / 2;
const ty = (y: number) => y + CV.hull.h / 2;

/** Where the bay wells and the island's barbette sit on the deck, in hull space. */
const BAYS = CARRIER.deckBays!.map((d) => d.at);
const ISLAND = CARRIER.turrets[0]!.pivot;

function textures(scene: Phaser.Scene): void {
  const { w, h } = CV.hull;
  const cy = h / 2;
  // The deck: a flat slab, chamfered at the bow and a little at the stern corners.
  canvasTexture(scene, 'cv_hull', w, h, (p) => {
    const halfW = (x: number) => (x < 2 ? cy - (2 - x) * 1.5 : x > 52 ? cy - (x - 52) * 1.1 : cy);
    shape(p, w, h, (x, y) => Math.abs(y + 0.5 - cy) <= halfW(x + 0.5), PAL.outline, (_x, y) => (y < cy ? PAL.steelMid : PAL.steel));
    const inside = (x: number, y: number) => Math.abs(y + 0.5 - cy) <= halfW(x + 0.5) - 1;

    // Chevron seams across the deck, lit on their leading edge.
    for (const x0 of CV.seams) {
      for (let y = 1; y < h - 1; y++) {
        const x = Math.round(x0 - Math.abs(y + 0.5 - cy) * 0.7);
        if (!inside(x, y) || Math.abs(y + 0.5 - cy) < 1.5) continue;
        p.px(x, y, PAL.steelDark);
        if (inside(x + 1, y)) p.px(x + 1, y, PAL.steelHi);
      }
    }
    // The deck's run: a dashed line down the right of the bays, from the stern to the bow.
    for (let x = 9; x < w - 6; x++) if (x % 4 < 2 && inside(x, ty(2))) p.px(x, ty(2), PAL.steelHi);
    // Bow edges lit.
    for (let x = 53; x < w - 1; x++) {
      const top = Math.ceil(cy - halfW(x + 0.5));
      if (inside(x, top + 1)) p.px(x, top + 1, PAL.steelGlint);
    }
    // Conduits down both edges, broken at the seams.
    for (let x = 12; x < 52; x++) {
      if (x % 6 === 5) continue;
      p.px(x, 1, PAL.glowDim);
      p.px(x, h - 2, PAL.glowDim);
    }
    // The bay wells, a lip round each, with amber landing ticks at the deck's left edge.
    const { w: mw, h: mh } = TR.module;
    for (const b of BAYS) {
      const x0 = Math.round(tx(b.x) - mw / 2) - 1;
      const y0 = Math.round(ty(b.y) - mh / 2) - 1;
      p.rect(x0, y0, mw + 2, mh + 2, PAL.outline);
      p.rect(x0 + 1, y0 + 1, mw, mh, PAL.steelDark);
      p.rect(x0, y0 + mh + 2, mw + 2, 1, PAL.steelHi);
      for (const x of [x0 + 1, x0 + mw]) p.px(x, 2, PAL.amber);
    }
    // The island's barbette at the right edge.
    p.disc(tx(ISLAND.x), ty(ISLAND.y), 7.5, PAL.outline);
    p.disc(tx(ISLAND.x), ty(ISLAND.y), 6.5, PAL.steelDark);
    // Reactor housing with heat-sink fins, at the stern.
    p.disc(CV.reactor, cy, 5.5, PAL.outline);
    p.disc(CV.reactor, cy, 4.5, PAL.steelDark);
    for (let x = 2; x < 11; x += 2) {
      p.rect(x, 3, 1, 3, PAL.steelDark);
      p.rect(x, h - 6, 1, 3, PAL.steelDark);
    }
    // Sensor pods on the bow's shoulders.
    for (const y of [ty(-7), ty(7)]) {
      p.disc(tx(28), y + 0.5, 2, PAL.outline);
      p.disc(tx(28), y + 0.5, 1.3, PAL.steelDark);
      p.px(tx(28) + 1, y, PAL.glow);
    }
  });

  // The front and rear plates, cut out of the deck ahead of its front seam and behind its rear one;
  // the front split at the centerline (rows above the middle are the left half).
  const seam = (x0: number, y: number) => Math.round(x0 - Math.abs(y + 0.5 - cy) * 0.7);
  const front = (x: number, y: number) => x > seam(CV.seams[2], y);
  const rear = (x: number, y: number) => x < seam(CV.seams[0], y);
  const leftHalf = (y: number) => y + 0.5 < cy;
  derive(scene, 'cv_hull', 'cv_plate_frontLeft', (x, y, c) => (front(x, y) && leftHalf(y) ? css(c) : null));
  derive(scene, 'cv_hull', 'cv_plate_frontRight', (x, y, c) => (front(x, y) && !leftHalf(y) ? css(c) : null));
  derive(scene, 'cv_hull', 'cv_plate_rear', (x, y, c) => (rear(x, y) ? css(c) : null));
  const hull = pixelsOf(scene, 'cv_hull');
  const opaque = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && hull.data[(y * w + x) * 4 + 3]! > 0;
  const face = (x: number, y: number) => opaque(x, y) && opaque(x - 1, y) && opaque(x + 1, y) && opaque(x, y - 1) && opaque(x, y + 1);
  const frontFace = (x: number, y: number) => face(x, y) && x > seam(CV.seams[2], y) + 1;
  makeWear(scene, 'cv_wear_frontLeft', w, h, (x, y) => frontFace(x, y) && leftHalf(y), 3, 91);
  makeWear(scene, 'cv_wear_frontRight', w, h, (x, y) => frontFace(x, y) && !leftHalf(y), 3, 94);
  makeWear(scene, 'cv_wear_rear', w, h, (x, y) => face(x, y) && x < seam(CV.seams[0], y) - 1, 3, 92);

  // The island: an eight-sided armored cupola with a lit bridge band across its face and a mast
  // at its back; its gun sits on top (the gun rig draws it there).
  canvasTexture(scene, 'cv_island', CV.island.w, CV.island.h, (p) => {
    const { w: iw, h: ih } = CV.island;
    const cx = iw / 2;
    const c = ih / 2;
    const inside = (x: number, y: number) => {
      const dx = Math.abs(x + 0.5 - cx);
      const dy = Math.abs(y + 0.5 - c);
      return dx <= cx && dy <= c && dx + dy <= cx + c - 4;
    };
    shape(p, iw, ih, inside, PAL.outline, (_x, y) => (y < c - 1 ? PAL.steelHi : y < c + 1 ? PAL.steelMid : PAL.steel));
    // The bridge band round its face, lit.
    for (let y = 3; y < ih - 3; y++) if (inside(iw - 3, y)) p.px(iw - 3, y, y % 3 === 0 ? PAL.steelDark : PAL.glow);
    // The mast at its back, with a light.
    p.rect(2, c - 1, 3, 2, PAL.steelDark);
    p.px(2, c - 1, PAL.glowHot);
  });
  makeStub(scene, 'cv_island', 93);

  // A hatch door: plate with a hinge along its outer edge and hazard striping along the seam.
  canvasTexture(scene, 'cv_hatch', CV.hatch.w, CV.hatch.h, (p) => {
    const { w: hw, h: hh } = CV.hatch;
    p.rect(0, 0, hw, hh, PAL.outline);
    p.rect(1, 1, hw - 2, hh - 2, PAL.steelMid);
    p.rect(1, 1, hw - 2, 1, PAL.steelHi);
    for (let x = 1; x < hw - 1; x++) p.px(x, hh - 2, x % 4 < 2 ? PAL.amber : PAL.steelDark);
  });
}

/** How fast a hatch swings, open fraction a second. */
const HATCH_RATE = 3;

/** One deck bay in battle: its module in the well, and the two doors over it. */
interface BayView {
  module: Phaser.GameObjects.Image;
  doors: [Phaser.GameObjects.Image, Phaser.GameObjects.Image];
  /** 0 shut, 1 open. */
  open: number;
}

/**
 * The Carrier in battle, from component sprites as the Class II is: the tread pods, the deck, its
 * front and rear plates, the reactor glow, each deck bay's module in its well under two hatch doors,
 * the island turret and the other guns (`GunRig`), and the add-ons (outboard pods, plow, sponson
 * housings, panels, radome, hitch). A bay's hatch swings open while its drones are out and stays open
 * over a pod (which fires from the bay); a wrecked module chars and its doors are gone.
 */
class CarrierView implements HullView {
  readonly root: Phaser.GameObjects.Container;
  private readonly pods: TreadPods;
  private readonly plow: Phaser.GameObjects.Image | null;
  private readonly panels: Phaser.GameObjects.Image[];
  private readonly radome: Phaser.GameObjects.Image | null;
  private readonly hitch: Phaser.GameObjects.Image | null;
  private readonly hull: Phaser.GameObjects.Image;
  private readonly plates: Record<ArmorArc, Plate>;
  private readonly plowPlate: Plate | null;
  private readonly glow: Phaser.GameObjects.Image;
  private readonly guns: GunRig;
  private readonly bays: BayView[];
  private readonly hullFlash = new HitFlash();
  private hullShake = 0;
  private at: Pose | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    b: BehemothState,
  ) {
    const inner = [-1, 1].map((side) => scene.add.sprite(0, side * BH.treadOffset, 'bh_tread', 0).setFlipY(side > 0));
    const outerAt = b.chassis.addonMounts.outerTreads?.anchors[0]?.y;
    const outer =
      addonOf(b, 'outerTreads') && outerAt !== undefined
        ? [-1, 1].map((side) => scene.add.sprite(0, side * Math.abs(outerAt), 'bh_tread_outer', 0).setFlipY(side > 0))
        : [];
    this.pods = new TreadPods(scene, b, [
      ...inner.map((sprite, i) => ({ sprite, key: 'bh_tread', set: 'treads', shape: i === 0 ? 'a' : 'b' }) as const),
      ...outer.map((sprite, i) => ({ sprite, key: 'bh_tread_outer', set: 'outerTreads', shape: i === 0 ? 'b' : 'a' }) as const),
    ]);
    // The amphibious kit, on the outermost pods (the Class II's pictures: the pods are the same).
    const kitPods = outer.length > 0 ? outer.map((p) => ({ x: p.x, y: p.y, ...BH.outerTread })) : inner.map((p) => ({ x: p.x, y: p.y, w: BH.tread.w, h: BH.tread.h }));
    const kit = kitImages(scene, addonOf(b, 'amphibKit') ? kitPods : []);
    const sideWear = inner.map((t) => scene.add.image(0, t.y, 'bh_wear_side', 0).setFlipY(t.flipY).setVisible(false));
    this.hull = scene.add.image(0, 0, 'cv_hull');
    const plate = (key: 'frontLeft' | 'frontRight' | 'rear') => scene.add.image(0, 0, `cv_plate_${key}`);
    const wear = (key: 'frontLeft' | 'frontRight' | 'rear') => scene.add.image(0, 0, `cv_wear_${key}`, 0).setVisible(false);
    const [rearPlate, rearWear] = [plate('rear'), wear('rear')];
    const [leftPlate, leftWear, rightPlate, rightWear] = [plate('frontLeft'), wear('frontLeft'), plate('frontRight'), wear('frontRight')];
    // Each deck bay: its module (or the bare well) and two doors hinged on the well's long edges.
    const half = TR.module.h / 2;
    this.bays = (b.chassis.deckBays ?? []).map((def, i) => {
      const bay = b.deck[i];
      const module = scene.add.image(def.at.x, def.at.y, bay ? `tr_${bay.def.id}` : 'tr_empty');
      const left = scene.add.image(def.at.x, def.at.y - half, 'cv_hatch').setOrigin(0.5, 0);
      const right = scene.add.image(def.at.x, def.at.y + half, 'cv_hatch').setOrigin(0.5, 1).setFlipY(true);
      return { module, doors: [left, right], open: 0 };
    });
    this.plow = addonOf(b, 'ramPlow') ? scene.add.image(BH.plow.x, 0, 'bh_plow') : null;
    const panelsAt = addonOf(b, 'blowoutPanels') ? (b.chassis.addonMounts.blowoutPanels?.anchors ?? []) : [];
    this.panels = panelsAt.map((p) => scene.add.image(p.x, p.y, 'bh_panel'));
    const radomeAt = addonOf(b, 'ecmSuite') ? b.chassis.addonMounts.ecmSuite?.anchors[0] : undefined;
    this.radome = radomeAt ? scene.add.image(radomeAt.x, radomeAt.y, 'bh_radome') : null;
    const hitchAt = b.trailer ? b.chassis.addonMounts[b.trailer.def.id]?.hitch : undefined;
    this.hitch = hitchAt ? scene.add.image(hitchAt.x - 1, hitchAt.y, 'bh_hitch').setOrigin(0, 0.5).setVisible(hitched(b) !== null) : null;
    const flank = (i: 0 | 1) => new Plate([inner[i]!, ...(outer[i] ? [outer[i]] : []), ...kit[i]], sideWear[i]!, 'y');
    this.plates = {
      frontLeft: new Plate([leftPlate], leftWear, 'x'),
      frontRight: new Plate([rightPlate], rightWear, 'x'),
      rear: new Plate([rearPlate], rearWear, 'x'),
      left: flank(0),
      right: flank(1),
    };
    this.plowPlate = this.plow ? new Plate([this.plow], null, 'x') : null;
    this.glow = scene.add.image(-CV.hull.w / 2 + CV.reactor + 0.5, 0, 'bh_glow').setBlendMode(Phaser.BlendModes.ADD);
    this.guns = new GunRig(scene, b, { island: 'cv_island' }, LIT_CV.deck);
    const housings = b.hardpoints
      .filter((h) => h.slot.ring === undefined && b.chassis.addonMounts[h.slot.id as keyof typeof b.chassis.addonMounts]?.hardpoint?.id === h.slot.id)
      .map((h) => scene.add.image(h.slot.mount.x, h.slot.mount.y, 'bh_sponson'));
    // Under the light the deck stands lower than the Class II's, which the shared add-ons are pictured on: they ride down by
    // the difference. A module stands in its bay on the well's floor, and the island is raised off the deck into a tower.
    const light = lightPilot();
    if (light) {
      const lift = LIT_CV.deck - LIT.deck;
      for (const o of [...this.panels, ...housings, ...(this.radome ? [this.radome] : [])]) light.rides(o, lift);
      for (const v of this.bays) light.rides(v.module, LIT_CV.well);
      const island = b.turrets.findIndex((t) => t.def.id === 'island');
      if (island >= 0) light.rides(this.guns.turrets[island]!, lift + LIT_CV.islandRise);
    }
    this.root = scene.add.container(viewX(b.x, b.y), viewY(b.x), [
      ...this.pods.thrown,
      ...outer,
      inner[0]!,
      sideWear[0]!,
      inner[1]!,
      sideWear[1]!,
      ...kit[0],
      ...kit[1],
      ...(this.hitch ? [this.hitch] : []),
      this.hull,
      rearPlate,
      rearWear,
      leftPlate,
      leftWear,
      rightPlate,
      rightWear,
      ...this.bays.flatMap((v) => [v.module, ...v.doors]),
      ...(this.plow ? [this.plow] : []),
      ...this.panels,
      this.glow,
      ...(this.radome ? [this.radome] : []),
      ...housings,
      ...this.guns.ownMounts,
      ...this.guns.turrets,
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

  onRam(): void {
    this.plowPlate?.hit();
  }

  update(b: BehemothState, at: Pose, rings: readonly number[], mounts: readonly number[], dt: number, time: number, drones: readonly Drone[]): void {
    this.root.setVisible(!b.destroyed);
    this.at = at;
    this.guns.update(b, at, rings, mounts, dt);
    if (b.destroyed) return;
    this.root.setPosition(viewX(at.x, at.y), viewY(at.x));
    this.root.rotation = viewAngle(at.heading);

    if (this.plow) retexture(this.plow, (addonOf(b, 'ramPlow')?.integrity?.hp ?? 0) > 0 ? 'bh_plow' : 'bh_plow_stub');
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
    this.plowPlate?.update(1, dt, hullX, allWhite, judder);
    this.updateBays(b, drones, dt, hullX, allWhite);
    pulseGlow(this.glow, b, time);
  }

  /** Each bay's module as it stands (charred when wrecked, a spent cradle bare), and its hatch swinging toward open or shut. */
  private updateBays(b: BehemothState, drones: readonly Drone[], dt: number, hullX: number, white: number): void {
    // A drone's bay number counts the trailer's bays first.
    const first = b.trailer?.bays.length ?? 0;
    const out = drones.filter((d) => d.alive);
    this.bays.forEach((v, i) => {
      const bay = b.deck[i] ?? null;
      const at = b.chassis.deckBays![i]!.at;
      const key = bay ? `tr_${bay.def.id}` : 'tr_empty';
      const wrecked = bay !== null && bay.integrity.hp <= 0;
      const spent = bay?.def.kind === 'pod' && b.hardpoints.find((h) => h.slot.id === deckId(i))?.ammo === 0 && this.scene.textures.exists(`${key}_empty`);
      retexture(v.module, wrecked ? `${key}_stub` : spent ? `${key}_empty` : key);
      const open = bay !== null && !wrecked && (bay.def.kind === 'pod' || (isDroneBay(bay.def) && out.some((d) => d.bay === first + i)));
      v.open = approach(v.open, open ? 1 : 0, HATCH_RATE * dt);
      // Under the light an open door stands up on its hinge, and a shut one lies flush over its well.
      for (const d of v.doors) lightPilot()?.rides(d, LIT_CV.door * v.open);
      v.module.x = at.x + hullX;
      whiteOut(v.module, white);
      for (const d of v.doors) {
        d.setVisible(!wrecked);
        d.scaleY = 1 - 0.8 * v.open;
        d.x = at.x + hullX;
        whiteOut(d, white);
      }
    });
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

/**
 * The HUD's schematic: the Class II's outline (the same footprint), the three deck bays down the
 * left of the deck, the island at its right edge, the reactor at the stern.
 */
const SCHEMATIC: Schematic = {
  body: [{ x: 2, y: 2, w: 32, h: 52 }],
  parts: {
    frontLeft: [{ x: 4, y: 0, w: 13, h: 2 }],
    frontRight: [{ x: 19, y: 0, w: 13, h: 2 }],
    rear: [{ x: 4, y: 54, w: 28, h: 2 }],
    left: [{ x: 0, y: 4, w: 2, h: 48 }],
    right: [{ x: 34, y: 4, w: 2, h: 48 }],
    treads: [
      { x: 3, y: 5, w: 5, h: 46 },
      { x: 28, y: 5, w: 5, h: 46 },
    ],
    sensors: [{ x: 15, y: 3, w: 6, h: 2 }],
    fireControl: [{ x: 21, y: 29, w: 6, h: 2 }],
    magazine: [{ x: 22, y: 34, w: 5, h: 2 }],
    reactor: [{ x: 13, y: 47, w: 10, h: 6 }],
    ramPlow: [{ x: 2, y: -4, w: 32, h: 3 }],
    blowoutPanels: [
      { x: 21, y: 37, w: 2, h: 2 },
      { x: 25, y: 37, w: 2, h: 2 },
    ],
    outerTreads: [
      { x: -6, y: 5, w: 4, h: 46 },
      { x: 38, y: 5, w: 4, h: 46 },
    ],
    ecmSuite: [{ x: 24, y: 48, w: 3, h: 3 }],
    amphibKit: kitSchematic(-2, 37, 7, 51),
    // The deck bays, fore to aft down the left of the deck.
    deck0: [{ x: 9, y: 8, w: 10, h: 9 }],
    deck1: [{ x: 9, y: 22, w: 10, h: 9 }],
    deck2: [{ x: 9, y: 36, w: 10, h: 9 }],
    island: [{ x: 21, y: 18, w: 8, h: 8 }],
    flankL: [{ x: 9, y: 32, w: 3, h: 3 }],
    flankR: [{ x: 24, y: 42, w: 3, h: 4 }],
    pd: [{ x: 24, y: 6, w: 3, h: 3 }],
    pdAft: [{ x: 9, y: 47, w: 3, h: 3 }],
    sponsonL: [{ x: 3, y: 14, w: 5, h: 7 }],
    sponsonR: [{ x: 28, y: 8, w: 5, h: 7 }],
  },
  refits: { outerTreads: { amphibKit: kitSchematic(-8, 43, 7, 51) } },
  trailer: { bar: { x: 17, y: 57, w: 2, h: 3 } },
};


/**
 * The island in the depot's profile: its gun (or an empty mount) on the box, standing on the island's
 * tower down to the deck.
 */
const ISLAND_PIECE: PieceArt = {
  has: (s) => s.hardpoints.some((h) => h.slot === 'island'),
  draw(pen, s, box, time) {
    pen.structure(new Mask().rect(box.x + 6, box.y + box.h, box.w - 12, 8).rect(box.x + 3, box.y + box.h + 7, box.w - 6, 2), DIAG.hull);
    const h = s.hardpoints.find((q) => q.slot === 'island')!;
    const slot = fittedChassis(s).hardpoints.find((q) => q.id === 'island')!;
    return h.weapon ? drawWeapon(pen, WEAPONS[h.weapon], box, levelOf(h.hp / slot.hp), time) : drawEmpty(pen, box);
  },
};

/**
 * The depot's exploded view: a long flat deck in the Class II's span; the deck bays and the island
 * high (the island on its tower), the deck kit low, the near side's mounts dropped below, the sensors,
 * fire control, and plow forward, the treads below.
 */
const LAYOUT: Layout = {
  hull: [
    [36, 118],
    [36, 102],
    [42, 96],
    [206, 96],
    [234, 108],
    [240, 112],
    [240, 118],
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
      [206, 96],
      [234, 108],
      [240, 112],
      [240, 118],
      [236, 118],
      [236, 114],
      [230, 110],
      [204, 100],
    ],
    left: [
      [41, 114],
      [236, 114],
      [236, 118],
      [41, 118],
    ],
    right: [
      [44, 111],
      [200, 111],
    ],
    frontRight: [
      [208, 102],
      [228, 111],
    ],
  },
  pieces: {
    // High: the deck bays lifted out of their wells, the island on its tower between the middle and fore bays.
    deck2: { box: { x: 84, y: 32, w: 18, h: 18 }, socket: { x: 88, y: 94, w: 10, h: 3 }, axis: [[93, 51], [93, 93]], out: up },
    deck1: { box: { x: 116, y: 32, w: 18, h: 18 }, socket: { x: 132, y: 94, w: 10, h: 3 }, axis: [[125, 51], [137, 93]], out: up },
    island: { box: { x: 144, y: 36, w: 28, h: 12 }, socket: { x: 148, y: 94, w: 20, h: 3 }, axis: [[158, 58], [158, 93]], out: up },
    deck0: { box: { x: 190, y: 32, w: 18, h: 18 }, socket: { x: 192, y: 94, w: 10, h: 3 }, axis: [[199, 51], [197, 93]], out: up },
    // Low: the deck kit and what's drawn out of the hull.
    reactor: {
      box: { x: 36, y: 62, w: 20, h: 22 },
      socket: { x: 40, y: 101, w: 16, h: 12 },
      hidden: true,
      axis: [[46, 85], [46, 100]],
      out: up,
      tag: { text: 'REACTOR', x: 33, y: 66, align: 'right' },
    },
    ecmSuite: { box: { x: 60, y: 62, w: 12, h: 14 }, socket: { x: 63, y: 94, w: 6, h: 3 }, axis: [[66, 77], [66, 93]], out: up },
    magazine: {
      box: { x: 74, y: 66, w: 14, h: 16 },
      socket: { x: 75, y: 101, w: 12, h: 11 },
      hidden: true,
      axis: [[81, 83], [81, 100]],
      out: up,
      tag: { text: 'MAG', x: 81, y: 58, align: 'center' },
    },
    flankR: {
      box: { x: 97, y: 74, w: 12, h: 7 },
      socket: { x: 98, y: 100, w: 10, h: 5 },
      hidden: true,
      axis: [[103, 82], [103, 99]],
      out: up,
      tag: { text: 'R', x: 103, y: 66, align: 'center' },
    },
    blowoutPanels: { box: { x: 112, y: 80, w: 14, h: 4 }, socket: { x: 112, y: 94, w: 14, h: 3 }, axis: [[119, 85], [119, 93]], out: up, slide: 3 },
    sponsonR: {
      box: { x: 198, y: 70, w: 16, h: 9 },
      socket: { x: 199, y: 102, w: 14, h: 5 },
      hidden: true,
      axis: [[206, 80], [206, 101]],
      out: up,
      tag: { text: 'RS', x: 206, y: 62, align: 'center' },
    },
    pd: { box: { x: 224, y: 70, w: 12, h: 8 }, socket: { x: 225, y: 100, w: 10, h: 3 }, axis: [[230, 79], [230, 99]], out: up },
    // Forward, beyond the nose.
    sensors: {
      box: { x: 256, y: 62, w: 14, h: 8 },
      socket: { x: 206, y: 99, w: 10, h: 3 },
      axis: [[255, 70], [217, 100]],
      out: [1, -1],
      slide: 3,
      tag: { text: 'SENSORS', x: 256, y: 53, align: 'left' },
    },
    fireControl: {
      box: { x: 256, y: 78, w: 16, h: 10 },
      socket: { x: 212, y: 105, w: 12, h: 7 },
      hidden: true,
      axis: [[255, 86], [225, 108]],
      out: [1, -1],
      slide: 3,
      tag: { text: 'FIRE CTL', x: 256, y: 91, align: 'left' },
    },
    ramPlow: { box: { x: 264, y: 116, w: 28, h: 44 }, socket: { x: 238, y: 113, w: 2, h: 5 }, axis: [[263, 117], [241, 116]], out: fore, slide: 2 },
    // The near side's mounts, dropped below the hull.
    pdAft: { box: { x: 40, y: 122, w: 12, h: 8 }, socket: { x: 41, y: 107, w: 10, h: 5 }, axis: [[46, 121], [46, 113]], out: down, slide: 2 },
    flankL: {
      box: { x: 128, y: 122, w: 12, h: 7 },
      socket: { x: 128, y: 107, w: 12, h: 5 },
      axis: [[134, 121], [134, 113]],
      out: down,
      slide: 2,
      tag: { text: 'L', x: 125, y: 122, align: 'right' },
    },
    sponsonL: {
      box: { x: 188, y: 122, w: 16, h: 8 },
      socket: { x: 189, y: 107, w: 14, h: 5 },
      axis: [[196, 121], [196, 113]],
      out: down,
      slide: 2,
      tag: { text: 'LS', x: 185, y: 122, align: 'right' },
    },
    // The running gear, dropped below.
    treads: { box: { x: 40, y: 132, w: 196, h: 14 }, socket: { x: 40, y: 118, w: 196, h: 1 }, axis: [[0, 0], [0, 0]], out: down, slide: 2 },
    outerTreads: { box: { x: 48, y: 150, w: 180, h: 14 }, socket: { x: 48, y: 146, w: 180, h: 1 }, axis: [[0, 0], [0, 0]], out: down, slide: 2 },
    amphibKit: { box: { x: 12, y: 150, w: 30, h: 14 }, socket: { x: 37, y: 136, w: 2, h: 6 }, axis: [[42, 156], [38, 143]], out: down, slide: 2 },
  },
  seams: [70, 110, 176],
  light: [233, 109],
  treadAxes: [60, 100, 168, 228],
  trailer: { bedY: 104, bedH: 8, beltY: 132, beltH: 14, lower: 78, upper: 52, bay: 20, hitch: 36 },
};

export const CARRIER_ART: HullArt = {
  textures,
  view: (scene, b) => new CarrierView(scene, b),
  schematic: SCHEMATIC,
  profile: { layout: LAYOUT, pieces: { island: ISLAND_PIECE } },
};
