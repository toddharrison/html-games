import Phaser from 'phaser';
import { ARMOR_ARCS, type ArmorArc } from '../../content/chassis';
import type { WeaponId } from '../../content/weapons';
import { addonOf, fraction, hitched, treadIntegrity, type BehemothState } from '../../sim/behemoth';
import { ecmSwitchedOn } from '../../sim/ecm';
import type { Arc } from '../../sim/events';
import { HitFlash, jolt, Plate, pulseGlow, radomeWorld, retexture, SHAKE_SECONDS, TreadPods, whiteOut } from './compositor';
import { down, fore, up, type Layout } from '../depotProfile/layout';
import type { Pose } from '../interp';
import { canvasTexture } from '../painter';
import { PAL } from '../palette';
import { BH, css, derive, makeWear, pixelsOf, shape } from '../oldPictures/placeholder';
import { viewAngle, viewX, viewY } from '../../viewTransform';
import { kitImages, kitSchematic, paintKit } from './amphib';
import { GunRig } from './gunRig';
import type { Ground, HullArt, HullView, Muzzle, Schematic } from './types';

/**
 * The Class II's art (SPEC §5.5, §11.2): a wedge-prowed hull of faceted chevron plating on two
 * tread pods, one turret. Its textures (`bh_hull`, the front and rear plates and their wear), its
 * battle view, the HUD's schematic, and the depot's exploded view. The nearest example for a new
 * hull's art; docs/features/14-hull-art.md says what each part is.
 */

function textures(scene: Phaser.Scene): void {
  const { w, h } = BH.hull;
  const cy = h / 2;
  // Hull: a wedge prow and faceted chevron plating around a central spine, with a reactor core
  // at the rear and thin glowing power conduits.
  canvasTexture(scene, 'bh_hull', w, h, (p) => {
    const halfW = (x: number) => (x < 3 ? cy - (3 - x) * 1.5 : x > 40 ? cy - (x - 40) * 0.55 : cy);
    shape(p, w, h, (x, y) => Math.abs(y + 0.5 - cy) <= halfW(x + 0.5), PAL.outline, (_x, y) => (y < cy ? PAL.steelMid : PAL.steel));
    const inside = (x: number, y: number) => Math.abs(y + 0.5 - cy) <= halfW(x + 0.5) - 1;

    // Spine ridge.
    for (let x = 14; x < w - 3; x++) {
      if (inside(x, cy - 1)) p.px(x, cy - 1, PAL.steelHi);
      if (inside(x, cy)) p.px(x, cy, PAL.steelMid);
    }
    // Chevron facet seams pointing forward; each seam is lit on its leading edge.
    for (const x0 of BH.seams) {
      for (let y = 1; y < h - 1; y++) {
        const x = Math.round(x0 - Math.abs(y + 0.5 - cy) * 0.7);
        if (!inside(x, y) || Math.abs(y + 0.5 - cy) < 1.5) continue;
        p.px(x, y, PAL.steelDark);
        if (inside(x + 1, y)) p.px(x + 1, y, PAL.steelHi);
      }
    }
    // Prow edge highlight.
    for (let x = 41; x < w - 1; x++) {
      const top = Math.ceil(cy - halfW(x + 0.5));
      if (inside(x, top + 1)) p.px(x, top + 1, PAL.steelGlint);
    }
    // Reactor core housing (the glow is a separate pulsing sprite) with heat-sink fins.
    p.disc(9, cy, 5.5, PAL.outline);
    p.disc(9, cy, 4.5, PAL.steelDark);
    for (let x = 3; x < 16; x += 2) {
      p.rect(x, 2, 1, 3, PAL.steelDark);
      p.rect(x, h - 5, 1, 3, PAL.steelDark);
    }
    // Power conduits running forward from the reactor.
    for (let x = 16; x < 44; x++) {
      if (x % 6 === 5) continue;
      p.px(x, 6, PAL.glowDim);
      p.px(x, h - 7, PAL.glowDim);
    }
    // Sensor pods on the prow shoulders (future auto-weapon mounts).
    for (const y of [5, h - 6]) {
      p.disc(46, y + 0.5, 2, PAL.outline);
      p.disc(46, y + 0.5, 1.3, PAL.steelDark);
      p.px(47, y, PAL.glow);
    }
  });

  // Front and rear armor plates: the hull ahead of its front seam and behind its rear seam, as
  // separate sprites so a hit on that arc can shake and flash just that plate. The front is split
  // at the centerline (texture rows above the middle are the left half).
  const seam = (x0: number, y: number) => Math.round(x0 - Math.abs(y + 0.5 - cy) * 0.7);
  const front = (x: number, y: number) => x > seam(BH.seams[2], y);
  const rear = (x: number, y: number) => x < seam(BH.seams[0], y);
  const leftHalf = (y: number) => y + 0.5 < cy;
  derive(scene, 'bh_hull', 'bh_plate_frontLeft', (x, y, c) => (front(x, y) && leftHalf(y) ? css(c) : null));
  derive(scene, 'bh_hull', 'bh_plate_frontRight', (x, y, c) => (front(x, y) && !leftHalf(y) ? css(c) : null));
  derive(scene, 'bh_hull', 'bh_plate_rear', (x, y, c) => (rear(x, y) ? css(c) : null));

  // Wear builds up on each plate's face (inside its outline); the flanks' is on the tread skirts
  // (`bh_wear_side`, shared with any hull on tread pods).
  const hull = pixelsOf(scene, 'bh_hull');
  const opaque = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && hull.data[(y * w + x) * 4 + 3]! > 0;
  const face = (x: number, y: number) => opaque(x, y) && opaque(x - 1, y) && opaque(x + 1, y) && opaque(x, y - 1) && opaque(x, y + 1);
  const frontFace = (x: number, y: number) => face(x, y) && x > seam(BH.seams[2], y) + 1;
  makeWear(scene, 'bh_wear_frontLeft', w, h, (x, y) => frontFace(x, y) && leftHalf(y), 3, 31);
  makeWear(scene, 'bh_wear_frontRight', w, h, (x, y) => frontFace(x, y) && !leftHalf(y), 3, 34);
  makeWear(scene, 'bh_wear_rear', w, h, (x, y) => face(x, y) && x < seam(BH.seams[0], y) - 1, 3, 32);
  // The amphibious kit on the stock and outboard pods (the Carrier's are these too).
  paintKit(scene, [BH.tread.w, BH.outerTread.w]);
}

/**
 * The Class II in battle, from independent component sprites (SPEC §11.2): tread pods, hull, front
 * and rear armor plates, reactor glow, the guns (`GunRig`), plus the add-ons (outboard pods, ram
 * plow, sponson housings, blowout panels, the ECM radome, the tow hitch), built for what's bolted
 * on at the start of the battle (add-ons only change at depots). Each part shows its own state
 * (SPEC §11.3): a hit arc's plate shakes and flashes, armor wears with dents and scorch marks,
 * barrels glow with heat, and destroyed weapons are charred stubs.
 */
class Class2View implements HullView {
  readonly root: Phaser.GameObjects.Container;
  private readonly pods: TreadPods;
  /** The ram plow, if fitted. */
  private readonly plow: Phaser.GameObjects.Image | null;
  /** Blowout panels, if fitted: plates that blow off when the magazine cooks off. */
  private readonly panels: Phaser.GameObjects.Image[];
  /** The ECM suite's radome, if fitted: its band lit while it works. */
  private readonly radome: Phaser.GameObjects.Image | null;
  /** The tow hitch off the rear, shown while a trailer is in tow (it's dropped with a jettison). */
  private readonly hitch: Phaser.GameObjects.Image | null;
  private readonly hull: Phaser.GameObjects.Image;
  /** One per armor arc; the flanks' are the tread pods. */
  private readonly plates: Record<ArmorArc, Plate>;
  /** The plow shakes and flashes when it rams something (fire never touches it). */
  private readonly plowPlate: Plate | null;
  private readonly glow: Phaser.GameObjects.Image;
  private readonly guns: GunRig;

  /** Hits from above shake and flash the whole hull. */
  private readonly hullFlash = new HitFlash();
  private hullShake = 0;
  /** The pose last drawn (for `radomeAt`). */
  private at: Pose | null = null;

  constructor(scene: Phaser.Scene, b: BehemothState) {
    // The bottom tread is the top one mirrored, so both show their links on the outer edge.
    const inner = [-1, 1].map((side) => scene.add.sprite(0, side * BH.treadOffset, 'bh_tread', 0).setFlipY(side > 0));
    const outerAt = b.chassis.addonMounts.outerTreads?.anchors[0]?.y;
    const outer =
      addonOf(b, 'outerTreads') && outerAt !== undefined
        ? [-1, 1].map((side) => scene.add.sprite(0, side * Math.abs(outerAt), 'bh_tread_outer', 0).setFlipY(side > 0))
        : [];
    // The thrown track's two shapes alternate, so neither the sides nor a pod and its neighbor match.
    this.pods = new TreadPods(scene, b, [
      ...inner.map((sprite, i) => ({ sprite, key: 'bh_tread', set: 'treads', shape: i === 0 ? 'a' : 'b' }) as const),
      ...outer.map((sprite, i) => ({ sprite, key: 'bh_tread_outer', set: 'outerTreads', shape: i === 0 ? 'b' : 'a' }) as const),
    ]);
    // The amphibious kit, on the outermost pods.
    const kitPods = outer.length > 0 ? outer.map((p) => ({ x: p.x, y: p.y, ...BH.outerTread })) : inner.map((p) => ({ x: p.x, y: p.y, w: BH.tread.w, h: BH.tread.h }));
    const kit = kitImages(scene, addonOf(b, 'amphibKit') ? kitPods : []);
    const sideWear = inner.map((t) => scene.add.image(0, t.y, 'bh_wear_side', 0).setFlipY(t.flipY).setVisible(false));
    this.hull = scene.add.image(0, 0, 'bh_hull');
    const plate = (key: 'frontLeft' | 'frontRight' | 'rear') => scene.add.image(0, 0, `bh_plate_${key}`);
    const wear = (key: 'frontLeft' | 'frontRight' | 'rear') => scene.add.image(0, 0, `bh_wear_${key}`, 0).setVisible(false);
    const [rearPlate, rearWear] = [plate('rear'), wear('rear')];
    const [leftPlate, leftWear, rightPlate, rightWear] = [plate('frontLeft'), wear('frontLeft'), plate('frontRight'), wear('frontRight')];
    this.plow = addonOf(b, 'ramPlow') ? scene.add.image(BH.plow.x, 0, 'bh_plow') : null;
    const panelsAt = addonOf(b, 'blowoutPanels') ? (b.chassis.addonMounts.blowoutPanels?.anchors ?? []) : [];
    this.panels = panelsAt.map((p) => scene.add.image(p.x, p.y, 'bh_panel'));
    const radomeAt = addonOf(b, 'ecmSuite') ? b.chassis.addonMounts.ecmSuite?.anchors[0] : undefined;
    this.radome = radomeAt ? scene.add.image(radomeAt.x, radomeAt.y, 'bh_radome') : null;
    // Its point (the pin) on the trailer's hitch; its base runs forward under the rear plate.
    const hitchAt = b.trailer ? b.chassis.addonMounts[b.trailer.def.id]?.hitch : undefined;
    this.hitch = hitchAt ? scene.add.image(hitchAt.x - 1, hitchAt.y, 'bh_hitch').setOrigin(0, 0.5).setVisible(hitched(b) !== null) : null;
    // Parts sit at their own offset across the hull; the plate shakes them all together.
    const flank = (i: 0 | 1) => new Plate([inner[i]!, ...(outer[i] ? [outer[i]] : []), ...kit[i]], sideWear[i]!, 'y');
    this.plates = {
      frontLeft: new Plate([leftPlate], leftWear, 'x'),
      frontRight: new Plate([rightPlate], rightWear, 'x'),
      rear: new Plate([rearPlate], rearWear, 'x'),
      left: flank(0),
      right: flank(1),
    };
    this.plowPlate = this.plow ? new Plate([this.plow], null, 'x') : null;
    this.glow = scene.add.image(-BH.hull.w / 2 + 9.5, 0, 'bh_glow').setBlendMode(Phaser.BlendModes.ADD);
    this.guns = new GunRig(scene, b);
    // Sponson housings sit under whatever their slot carries (or nothing). Turret rings need none.
    const housings = b.hardpoints
      .filter((h) => h.slot.ring === undefined && b.chassis.addonMounts[h.slot.id as keyof typeof b.chassis.addonMounts]?.hardpoint?.id === h.slot.id)
      .map((h) => scene.add.image(h.slot.mount.x, h.slot.mount.y, 'bh_sponson'));
    this.root = scene.add.container(viewX(b.x, b.y), viewY(b.x), [
      // Thrown track lies on the ground, under everything.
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
      ...(this.plow ? [this.plow] : []),
      ...this.panels,
      this.glow,
      // Under the sponson housings, which overlap its collar.
      ...(this.radome ? [this.radome] : []),
      ...housings,
      ...this.guns.ownMounts,
      // Main ring first: the dorsal ring is raised to fire over it, so it draws on top.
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

  /** The plow, if fitted, takes the jolt. */
  onRam(): void {
    this.plowPlate?.hit();
  }

  update(b: BehemothState, at: Pose, rings: readonly number[], mounts: readonly number[], dt: number, time: number): void {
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

    // Reactor critical: the hull strobes white-hot, faster as the fuse burns down.
    const fuse = b.reactorFuse;
    const strobe = fuse !== null && Math.floor(time * (fuse < 0.5 ? 20 : 8)) % 2 === 0;
    const hullFlash = this.hullFlash.step(dt);
    this.hullShake = Math.max(0, this.hullShake - dt);
    if (fuse !== null) this.hullShake = Math.max(this.hullShake, 0.05);
    const hullX = this.hullShake > 0 ? jolt() : 0;
    const allWhite = Math.max(hullFlash, strobe ? 1 : 0);
    whiteOut(this.hull, allWhite);
    this.hull.x = hullX;

    // Each armor arc: its plate shakes 1 px and flashes white when hit, and wears as it's worn down.
    for (const arc of ARMOR_ARCS) this.plates[arc].update(fraction(b.armor[arc]), dt, hullX, allWhite, judder);
    this.plowPlate?.update(1, dt, hullX, allWhite, judder);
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

/**
 * The HUD's schematic: the bare hull 36 wide and 56 long with the trailer below, and the add-ons
 * round it (the outboard pods out to the sides, the plow over the front armor).
 */
const SCHEMATIC: Schematic = {
  body: [{ x: 2, y: 2, w: 32, h: 52 }],
  parts: {
    // The front halves meet at the centerline, with a 2 px seam between them.
    frontLeft: [{ x: 4, y: 0, w: 13, h: 2 }],
    frontRight: [{ x: 19, y: 0, w: 13, h: 2 }],
    rear: [{ x: 4, y: 54, w: 28, h: 2 }],
    left: [{ x: 0, y: 4, w: 2, h: 48 }],
    right: [{ x: 34, y: 4, w: 2, h: 48 }],
    treads: [
      { x: 3, y: 5, w: 5, h: 46 },
      { x: 28, y: 5, w: 5, h: 46 },
    ],
    sensors: [{ x: 15, y: 4, w: 6, h: 3 }],
    // Amidships between the prow mount and the turret.
    fireControl: [{ x: 15, y: 13, w: 6, h: 2 }],
    // Deep in the hull between the spine mount and the reactor.
    magazine: [{ x: 14, y: 41, w: 8, h: 2 }],
    reactor: [{ x: 13, y: 44, w: 10, h: 7 }],
    // The add-ons' own parts: the plow ahead of the front armor, the panels either side of the
    // magazine, the outboard pods outside the hull, the radome on the front-left deck.
    ramPlow: [{ x: 2, y: -4, w: 32, h: 3 }],
    blowoutPanels: [
      { x: 11, y: 41, w: 2, h: 2 },
      { x: 23, y: 41, w: 2, h: 2 },
    ],
    outerTreads: [
      { x: -6, y: 5, w: 4, h: 46 },
      { x: 38, y: 5, w: 4, h: 46 },
    ],
    ecmSuite: [{ x: 8, y: 9, w: 3, h: 3 }],
    // The amphibious kit's floats outside the treads, its screws at their rear (outside the outboard pods while they're fitted).
    amphibKit: kitSchematic(-2, 37, 7, 51),
    // The mounts. The sponsons ride on the treads.
    prow: [{ x: 12, y: 9, w: 12, h: 3 }],
    turret: [{ x: 12, y: 16, w: 12, h: 10 }],
    flankL: [{ x: 9, y: 29, w: 3, h: 7 }],
    flankR: [{ x: 24, y: 29, w: 3, h: 7 }],
    spine: [{ x: 15, y: 36, w: 6, h: 5 }],
    pd: [{ x: 25, y: 9, w: 3, h: 3 }],
    sponsonL: [{ x: 3, y: 14, w: 5, h: 7 }],
    sponsonR: [{ x: 28, y: 14, w: 5, h: 7 }],
    // Between the flank mounts, behind the main turret.
    dorsalRing: [{ x: 13, y: 28, w: 10, h: 6 }],
    // On the turret's right cheek.
    coax: [{ x: 24, y: 17, w: 3, h: 4 }],
    twinTurret: [{ x: 19, y: 16, w: 5, h: 10 }],
  },
  // A twin turret: the two main guns share the turret's box, the first on the left.
  refits: { twinTurret: { turret: [{ x: 12, y: 16, w: 5, h: 10 }] }, outerTreads: { amphibKit: kitSchematic(-8, 43, 7, 51) } },
  trailer: { bar: { x: 17, y: 57, w: 2, h: 3 } },
};


/** The depot's exploded view (render/depotProfile/layout.ts says how a layout reads). */
const LAYOUT: Layout = {
  hull: [
    [36, 118],
    [36, 104],
    [46, 94],
    [176, 94],
    [232, 106],
    [240, 112],
    [240, 118],
  ],
  armor: {
    rear: [
      [36, 118],
      [36, 104],
      [46, 94],
      [52, 94],
      [41, 105],
      [41, 118],
    ],
    frontLeft: [
      [176, 94],
      [232, 106],
      [240, 112],
      [240, 118],
      [236, 118],
      [236, 114],
      [230, 110],
      [174, 98],
    ],
    left: [
      [41, 114],
      [236, 114],
      [236, 118],
      [41, 118],
    ],
    right: [
      [44, 111],
      [170, 111],
    ],
    frontRight: [
      [178, 100],
      [226, 110],
    ],
  },
  pieces: {
    // The guns, high: the dorsal ring aft on its pillar, the turret forward of the middle with
    // its second gun over it and the coax pulled forward off its cheek.
    dorsalRing: { box: { x: 58, y: 36, w: 30, h: 14 }, socket: { x: 64, y: 92, w: 18, h: 3 }, axis: [[73, 57], [73, 91]], out: up },
    turret: { box: { x: 142, y: 40, w: 32, h: 16 }, socket: { x: 146, y: 92, w: 24, h: 3 }, axis: [[158, 57], [158, 91]], out: up },
    twinTurret: { box: { x: 146, y: 24, w: 26, h: 9 }, socket: { x: 149, y: 37, w: 20, h: 2 }, axis: [[159, 34], [159, 36]], out: up, slide: 3 },
    coax: { box: { x: 226, y: 50, w: 14, h: 7 }, socket: { x: 174, y: 51, w: 2, h: 5 }, axis: [[225, 53], [177, 53]], out: fore },
    // The deck kit and what's drawn out of the hull, low.
    reactor: {
      box: { x: 36, y: 62, w: 20, h: 22 },
      socket: { x: 40, y: 101, w: 16, h: 12 },
      hidden: true,
      axis: [[46, 85], [46, 100]],
      out: up,
      tag: { text: 'REACTOR', x: 33, y: 66, align: 'right' },
    },
    magazine: {
      box: { x: 78, y: 66, w: 14, h: 16 },
      socket: { x: 80, y: 101, w: 12, h: 11 },
      hidden: true,
      axis: [[85, 83], [85, 100]],
      out: up,
      tag: { text: 'MAG', x: 85, y: 58, align: 'center' },
    },
    spine: { box: { x: 96, y: 70, w: 16, h: 9 }, socket: { x: 97, y: 92, w: 14, h: 3 }, axis: [[104, 80], [104, 91]], out: up },
    flankR: {
      box: { x: 128, y: 74, w: 12, h: 7 },
      socket: { x: 129, y: 100, w: 10, h: 5 },
      hidden: true,
      axis: [[134, 82], [134, 99]],
      out: up,
      tag: { text: 'R', x: 134, y: 66, align: 'center' },
    },
    blowoutPanels: { box: { x: 162, y: 80, w: 14, h: 4 }, socket: { x: 162, y: 92, w: 14, h: 3 }, axis: [[169, 85], [169, 91]], out: up, slide: 3 },
    ecmSuite: { box: { x: 178, y: 62, w: 12, h: 14 }, socket: { x: 181, y: 92, w: 6, h: 3 }, axis: [[184, 77], [184, 91]], out: up },
    sponsonR: {
      box: { x: 192, y: 70, w: 16, h: 9 },
      socket: { x: 194, y: 102, w: 14, h: 5 },
      hidden: true,
      axis: [[200, 80], [200, 101]],
      out: up,
      tag: { text: 'RS', x: 200, y: 62, align: 'center' },
    },
    pd: { box: { x: 224, y: 70, w: 12, h: 8 }, socket: { x: 225, y: 98, w: 10, h: 3 }, axis: [[230, 79], [230, 97]], out: up },
    // Forward, beyond the nose.
    sensors: {
      box: { x: 256, y: 62, w: 14, h: 8 },
      socket: { x: 206, y: 97, w: 10, h: 3 },
      axis: [[255, 70], [217, 98]],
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
    prow: { box: { x: 256, y: 103, w: 16, h: 9 }, socket: { x: 237, y: 105, w: 3, h: 6 }, axis: [[255, 108], [241, 108]], out: fore },
    ramPlow: { box: { x: 264, y: 116, w: 28, h: 44 }, socket: { x: 238, y: 113, w: 2, h: 5 }, axis: [[263, 117], [241, 116]], out: fore, slide: 2 },
    // The near side's mounts, dropped below the hull.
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
    // The amphibious kit, dropped below the treads' rear end.
    amphibKit: { box: { x: 12, y: 150, w: 30, h: 14 }, socket: { x: 37, y: 136, w: 2, h: 6 }, axis: [[42, 156], [38, 143]], out: down, slide: 2 },
  },
  seams: [66, 112, 160],
  light: [233, 109],
  treadAxes: [60, 100, 168, 228],
  trailer: { bedY: 104, bedH: 8, beltY: 132, beltH: 14, lower: 78, upper: 52, bay: 20, hitch: 36 },
};

export const CLASS2_ART: HullArt = {
  textures,
  view: (scene, b) => new Class2View(scene, b),
  schematic: SCHEMATIC,
  profile: { layout: LAYOUT },
};
