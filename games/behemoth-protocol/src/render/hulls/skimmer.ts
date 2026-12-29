import Phaser from 'phaser';
import { ARMOR_ARCS, type ArmorArc } from '../../content/chassis';
import type { WeaponId } from '../../content/weapons';
import { addonOf, component, fraction, mobile, treadIntegrity, type BehemothState } from '../../sim/behemoth';
import { ownDrive } from '../../sim/depot';
import { ecmSwitchedOn } from '../../sim/ecm';
import type { Arc } from '../../sim/events';
import { HitFlash, jolt, meetGround, Plate, pulseGlow, radomeWorld, retexture, SHAKE_SECONDS, whiteOut } from './compositor';
import { down, up, type Layout } from '../depotProfile/layout';
import { Mask } from '../depotProfile/raster';
import { DIAG, levelOf, TONES } from '../depotProfile/style';
import type { Pose } from '../interp';
import { viewAngle, viewX, viewY } from '../../viewTransform';
import { lightPilot } from '../light/lightSwitch';
import { skimmer as LIT } from '../lit/heights/skimmer';
import { behemoth as CLASS2 } from '../lit/heights/behemoth';
import { GunRig } from './gunRig';
import type { Ground, HullArt, HullView, Muzzle, PieceArt, Schematic } from './types';

/**
 * The Skimmer's art (SPEC §5.5, §11.2): a low, round-cornered deck riding inside a ring of rubber
 * skirt in four sections, two ducted lift fans at the stern with the reactor between them, one
 * turret. The skirts flutter as it goes, tear as they're hit, and hang slack and charred when a
 * section is gone; it throws spray off water and dust off land, and leaves no tracks.
 */

/** Sizes, in hull units (1 px each). The hull is 58 × 36: the deck, and the skirt 3 px round it. */
export const SK = {
  deck: { w: 52, h: 30 },
  /** A quarter of the skirt ring (drawn fore-left; the others are it mirrored), and its frames. */
  skirt: { w: 29, h: 18, frames: 3 },
  /** A lift fan's blades (11 px across), and where the two fans sit. */
  fan: { size: 11, frames: 4, x: -19, y: 9 },
  /** The reactor, between the fans. */
  glowX: -21,
};

/** Each skirt section's quarter, in `drive.sets` order: which way it's mirrored from the fore-left one. */
const QUARTERS = [
  { sx: 1, sy: -1 },
  { sx: 1, sy: 1 },
  { sx: -1, sy: -1 },
  { sx: -1, sy: 1 },
] as const;

/** Skirt frames: flutter frames per state, healthy, torn (under the amber line), shredded (under the red). */
export const SKIRT_STATES = 3;
const TORN = 0.6;
const SHREDDED = 0.3;

/** The chevron seams across the deck (texture x at the spine); the outer two bound the plates. */
export const SEAMS = [14, 26, 38] as const;
export const seamAt = (x0: number, y: number) => Math.round(x0 - Math.abs(y + 0.5 - SK.deck.h / 2) * 0.6);
/** Rows of the deck's edge the flank wear covers. */
export const FLANK_ROWS = 6;

/** Points on each skirt section's hem (fore-left's; the others are mirrored) that spray and dust come off, in turn. */
const HEM: readonly [number, number][] = [
  [25, 13],
  [14, 18],
  [3, 18],
];
/** Spray or dust off each working section every this many seconds at cruise. */
const PUFF_EVERY = 0.16;

/** A skirt section in battle: its sprite, its set, and where it sits. */
interface SkirtView {
  sprite: Phaser.GameObjects.Sprite;
  set: string;
  sx: number;
  sy: number;
}

/**
 * The Skimmer in battle (SPEC §11.2, §11.3): the skirt sections, the deck and its plates, the fans
 * and the reactor's glow, the guns (`GunRig`), and the add-ons it takes (sponson housings, blowout
 * panels, the ECM radome). A hit arc's plate shakes and flashes (the flanks' are the skirts on that
 * side), armor wears with dents and scorch, a skirt section tears as it's worn and hangs slack once
 * it's gone, and the fans stop when the hull is Immobilized.
 */
class SkimmerView implements HullView {
  readonly root: Phaser.GameObjects.Container;
  private readonly skirts: SkirtView[];
  private readonly fans: Phaser.GameObjects.Sprite[];
  private readonly panels: Phaser.GameObjects.Image[];
  private readonly radome: Phaser.GameObjects.Image | null;
  private readonly hull: Phaser.GameObjects.Image;
  private readonly plates: Record<ArmorArc, Plate>;
  private readonly glow: Phaser.GameObjects.Image;
  private readonly guns: GunRig;

  private readonly hullFlash = new HitFlash();
  private hullShake = 0;
  private at: Pose | null = null;
  /** Ground covered (the skirts' flutter), and where the hull was. */
  private dist = 0;
  private lastX: number;
  private lastY: number;
  /** The fans' turn, in frames. */
  private spin = 0;
  private puff = 0;
  /** Which hem point each section throws from next. */
  private turn = 0;

  constructor(scene: Phaser.Scene, b: BehemothState) {
    const { w, h } = SK.skirt;
    this.skirts = b.chassis.drive.sets.map((set, i) => {
      const q = QUARTERS[i]!;
      const sprite = scene.add.sprite((q.sx * w) / 2, (q.sy * h) / 2, 'sk_skirt', 0).setFlip(q.sx < 0, q.sy > 0);
      return { sprite, set: set.id, ...q };
    });
    const flankWear = [-1, 1].map((side) => scene.add.image(0, side * (SK.deck.h / 2 - FLANK_ROWS / 2), 'sk_wear_flank', 0).setFlipY(side > 0).setVisible(false));
    this.hull = scene.add.image(0, 0, 'sk_hull');
    const plate = (key: 'frontLeft' | 'frontRight' | 'rear') => scene.add.image(0, 0, `sk_plate_${key}`);
    const wear = (key: 'frontLeft' | 'frontRight' | 'rear') => scene.add.image(0, 0, `sk_wear_${key}`, 0).setVisible(false);
    const [rearPlate, rearWear, leftPlate, leftWear, rightPlate, rightWear] = [plate('rear'), wear('rear'), plate('frontLeft'), wear('frontLeft'), plate('frontRight'), wear('frontRight')];
    this.fans = [-1, 1].map((side) => scene.add.sprite(SK.fan.x, side * SK.fan.y, 'sk_fan', 0));
    const panelsAt = addonOf(b, 'blowoutPanels') ? (b.chassis.addonMounts.blowoutPanels?.anchors ?? []) : [];
    this.panels = panelsAt.map((p) => scene.add.image(p.x, p.y, 'bh_panel'));
    const radomeAt = addonOf(b, 'ecmSuite') ? b.chassis.addonMounts.ecmSuite?.anchors[0] : undefined;
    this.radome = radomeAt ? scene.add.image(radomeAt.x, radomeAt.y, 'bh_radome') : null;
    const side = (sy: number) => this.skirts.filter((s) => s.sy === sy).map((s) => s.sprite);
    this.plates = {
      frontLeft: new Plate([leftPlate], leftWear, 'x'),
      frontRight: new Plate([rightPlate], rightWear, 'x'),
      rear: new Plate([rearPlate, ...this.fans], rearWear, 'x'),
      left: new Plate(side(-1), flankWear[0]!, 'y'),
      right: new Plate(side(1), flankWear[1]!, 'y'),
    };
    this.glow = scene.add.image(SK.glowX, 0, 'bh_glow').setBlendMode(Phaser.BlendModes.ADD);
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
    this.lastX = b.x;
    this.lastY = b.y;
    this.root = scene.add.container(viewX(b.x, b.y), viewY(b.x), [
      ...this.skirts.map((s) => s.sprite),
      this.hull,
      ...flankWear,
      rearPlate,
      rearWear,
      ...this.fans,
      leftPlate,
      leftWear,
      rightPlate,
      rightWear,
      ...this.panels,
      this.glow,
      ...(this.radome ? [this.radome] : []),
      ...housings,
      ...this.guns.ownMounts,
      ...this.guns.turrets,
      // The cupola, on the turret's roof.
      ...this.guns.raised,
    ]);
    meetGround(this.root, b);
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

    // The skirts flutter with the ground going by; each shows its own state.
    this.dist += Math.hypot(at.x - this.lastX, at.y - this.lastY);
    this.lastX = at.x;
    this.lastY = at.y;
    const flutter = Math.floor(this.dist / 2) % SK.skirt.frames;
    for (const s of this.skirts) {
      const frac = fraction(component(b, s.set) ?? { hp: 0, max: 1 });
      retexture(s.sprite, frac > 0 ? 'sk_skirt' : 'sk_skirt_wreck');
      if (frac > 0) s.sprite.setFrame((frac > TORN ? 0 : frac > SHREDDED ? 1 : 2) * SK.skirt.frames + flutter);
    }
    // The fans turn while it's under way, faster the faster it goes; they stop when it settles.
    if (mobile(b)) this.spin += dt * (14 + b.vx * 0.3);
    for (const f of this.fans) f.setFrame(Math.floor(this.spin) % SK.fan.frames);

    const panelsOn = (addonOf(b, 'blowoutPanels')?.integrity?.hp ?? 0) > 0;
    for (const p of this.panels) retexture(p, panelsOn ? 'bh_panel' : 'bh_panel_open');
    if (this.radome) {
      const intact = (addonOf(b, 'ecmSuite')?.integrity?.hp ?? 0) > 0;
      retexture(this.radome, !intact ? 'bh_radome_stub' : ecmSwitchedOn(b) && b.power.stored > 0 ? 'bh_radome' : 'bh_radome_off');
    }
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

  /** Spray off water and dust off land from round each working section's hem, and a wash astern. No tracks. */
  ground(b: BehemothState, dt: number, g: Ground): void {
    this.puff -= dt * (Math.hypot(b.vx, b.vy) / b.chassis.speed.cruise);
    if (b.vx <= 1 || this.puff > 0) return;
    this.puff = PUFF_EVERY;
    const c = Math.cos(b.heading);
    const s = Math.sin(b.heading);
    const world = (lx: number, ly: number) => ({ x: b.x + lx * c - ly * s, y: b.y + lx * s + ly * c });
    let astern = false;
    for (const sk of this.skirts) {
      if ((component(b, sk.set)?.hp ?? 0) <= 0) continue;
      if (sk.sx < 0) astern = true;
      // Water sheets off the whole hem; on land, dust comes off a point of it in turn.
      const [hx, hy] = HEM[this.turn % HEM.length]!;
      const at = world(sk.sx * hx, sk.sy * hy);
      if (!g.wet(at.x, at.y)) {
        g.dust(at.x, at.y);
        continue;
      }
      for (const [px, py] of HEM) {
        const p = world(sk.sx * px, sk.sy * py);
        g.spray(p.x, p.y);
      }
    }
    // The fans' wash astern.
    if (astern) {
      const at = world(-SK.skirt.w - 1, (this.turn % 3) * 6 - 6);
      if (g.wet(at.x, at.y)) g.spray(at.x, at.y);
      else g.dust(at.x, at.y);
    }
    this.turn++;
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
 * The HUD's schematic: the deck 28 wide and 46 long inside the skirt ring (each section a corner of
 * it), the armor as the deck's rim, the mounts and core parts on it. No trailer.
 */
const SCHEMATIC: Schematic = {
  body: [{ x: 4, y: 2, w: 28, h: 46 }],
  parts: {
    frontLeft: [{ x: 6, y: 3, w: 11, h: 2 }],
    frontRight: [{ x: 19, y: 3, w: 11, h: 2 }],
    rear: [{ x: 6, y: 45, w: 24, h: 2 }],
    left: [{ x: 5, y: 6, w: 2, h: 38 }],
    right: [{ x: 29, y: 6, w: 2, h: 38 }],
    // The skirt ring, a section a corner: its front or back edge and its side.
    treads: [
      { x: 4, y: 0, w: 13, h: 2 },
      { x: 2, y: 2, w: 2, h: 22 },
    ],
    skirtFR: [
      { x: 19, y: 0, w: 13, h: 2 },
      { x: 32, y: 2, w: 2, h: 22 },
    ],
    skirtAL: [
      { x: 2, y: 26, w: 2, h: 22 },
      { x: 4, y: 48, w: 13, h: 2 },
    ],
    skirtAR: [
      { x: 32, y: 26, w: 2, h: 22 },
      { x: 19, y: 48, w: 13, h: 2 },
    ],
    sensors: [{ x: 15, y: 6, w: 6, h: 2 }],
    fireControl: [{ x: 15, y: 9, w: 6, h: 2 }],
    magazine: [{ x: 14, y: 34, w: 8, h: 2 }],
    reactor: [{ x: 14, y: 38, w: 8, h: 6 }],
    blowoutPanels: [
      { x: 11, y: 34, w: 2, h: 2 },
      { x: 23, y: 34, w: 2, h: 2 },
    ],
    ecmSuite: [{ x: 9, y: 8, w: 3, h: 3 }],
    // The turret, notched at the back round the cupola on its roof.
    turret: [
      { x: 12, y: 12, w: 12, h: 5 },
      { x: 12, y: 17, w: 3, h: 5 },
      { x: 21, y: 17, w: 3, h: 5 },
    ],
    cupola: [{ x: 16, y: 18, w: 4, h: 4 }],
    pd: [{ x: 24, y: 8, w: 3, h: 3 }],
    flankL: [{ x: 9, y: 25, w: 3, h: 6 }],
    flankR: [{ x: 24, y: 25, w: 3, h: 6 }],
    spine: [{ x: 15, y: 27, w: 6, h: 5 }],
    // The sponsons ride on the skirts' shoulders; the coax on the turret's right cheek.
    sponsonL: [{ x: 2, y: 12, w: 5, h: 7 }],
    sponsonR: [{ x: 29, y: 12, w: 5, h: 7 }],
    coax: [{ x: 24, y: 13, w: 3, h: 4 }],
  },
  labels: { drive: 'Skirts' },
};


/**
 * The depot's skirts, dropped below the hull in one piece: the four sections as two rows of bags,
 * the far side's (right) above the near side's (left), the bow to the right, each in its own state.
 */
const SKIRTS_PIECE: PieceArt = {
  has: () => true,
  draw(pen, s, box, time) {
    const sets = ownDrive(s);
    const w = (box.w - 4) / 2;
    const h = (box.h - 4) / 2;
    // In `drive.sets` order: fore-left, fore-right, aft-left, aft-right.
    const at = [
      [1, 1],
      [1, 0],
      [0, 1],
      [0, 0],
    ] as const;
    const whole = new Mask();
    sets.forEach(({ def, hp }, i) => {
      const [col, row] = at[i] ?? [0, 0];
      const x = box.x + col * (w + 4);
      const y = box.y + row * (h + 4);
      const lv = levelOf(hp / def.hp);
      const bag = (m: Mask) => m.rect(x, y, w, h - 2).rect(x + 2, y + h - 2, w - 4, 2);
      pen.part(bag(new Mask()), lv, time);
      bag(whole);
      if (lv === 'destroyed') return;
      for (let fx = x + 4; fx < x + w - 3; fx += 4) pen.rect(fx, y + 2, 1, h - 5, TONES[lv].mid);
    });
    for (let i = 1; i < (s.grades.treads ?? 1); i++) pen.rect(box.x + box.w - 9 - 3 * i, box.y - 3, 2, 2, DIAG.bright);
    return whole;
  },
};

/** The depot's exploded view (render/depotProfile/layout.ts says how a layout reads). */
const LAYOUT: Layout = {
  hull: [
    [46, 114],
    [46, 102],
    [52, 96],
    [200, 96],
    [222, 102],
    [230, 108],
    [230, 114],
  ],
  armor: {
    rear: [
      [46, 114],
      [46, 102],
      [52, 96],
      [58, 96],
      [51, 103],
      [51, 114],
    ],
    frontLeft: [
      [200, 96],
      [222, 102],
      [230, 108],
      [230, 114],
      [226, 114],
      [226, 110],
      [219, 105],
      [198, 100],
    ],
    left: [
      [51, 110],
      [226, 110],
      [226, 114],
      [51, 114],
    ],
    right: [
      [56, 107],
      [192, 107],
    ],
    frontRight: [
      [202, 100],
      [216, 104],
    ],
  },
  pieces: {
    // The gun, high, its coax pulled forward off its cheek past the barrel.
    turret: { box: { x: 134, y: 44, w: 32, h: 16 }, socket: { x: 138, y: 93, w: 24, h: 3 }, axis: [[150, 61], [150, 92]], out: up },
    coax: { box: { x: 214, y: 50, w: 14, h: 7 }, socket: { x: 166, y: 51, w: 2, h: 5 }, axis: [[213, 53], [169, 53]], out: [1, 0] },
    // The cupola, lifted off the turret's roof.
    cupola: { box: { x: 144, y: 26, w: 12, h: 8 }, socket: { x: 145, y: 40, w: 10, h: 2 }, axis: [[150, 35], [150, 39]], out: up, slide: 3 },
    // The deck kit and what's drawn out of the hull, low.
    reactor: {
      box: { x: 50, y: 64, w: 20, h: 22 },
      socket: { x: 52, y: 100, w: 16, h: 9 },
      hidden: true,
      axis: [[60, 87], [60, 99]],
      out: up,
      tag: { text: 'REACTOR', x: 47, y: 68, align: 'right' },
    },
    magazine: {
      box: { x: 84, y: 68, w: 14, h: 16 },
      socket: { x: 86, y: 100, w: 12, h: 9 },
      hidden: true,
      axis: [[91, 85], [91, 99]],
      out: up,
      tag: { text: 'MAG', x: 91, y: 60, align: 'center' },
    },
    spine: { box: { x: 102, y: 72, w: 16, h: 9 }, socket: { x: 103, y: 93, w: 14, h: 3 }, axis: [[110, 82], [110, 92]], out: up },
    flankR: {
      box: { x: 122, y: 76, w: 12, h: 7 },
      socket: { x: 123, y: 100, w: 10, h: 5 },
      hidden: true,
      axis: [[128, 84], [128, 99]],
      out: up,
      tag: { text: 'R', x: 128, y: 68, align: 'center' },
    },
    blowoutPanels: { box: { x: 156, y: 82, w: 14, h: 4 }, socket: { x: 156, y: 93, w: 14, h: 3 }, axis: [[163, 87], [163, 92]], out: up, slide: 3 },
    sponsonR: {
      box: { x: 174, y: 72, w: 16, h: 9 },
      socket: { x: 175, y: 100, w: 14, h: 5 },
      hidden: true,
      axis: [[182, 82], [182, 99]],
      out: up,
      tag: { text: 'RS', x: 182, y: 64, align: 'center' },
    },
    ecmSuite: { box: { x: 194, y: 64, w: 12, h: 14 }, socket: { x: 197, y: 93, w: 6, h: 3 }, axis: [[200, 79], [200, 92]], out: up },
    pd: { box: { x: 210, y: 72, w: 12, h: 8 }, socket: { x: 211, y: 96, w: 10, h: 3 }, axis: [[216, 81], [216, 95]], out: up },
    // Forward, beyond the bow.
    sensors: {
      box: { x: 244, y: 64, w: 14, h: 8 },
      socket: { x: 200, y: 97, w: 10, h: 3 },
      axis: [[243, 72], [211, 98]],
      out: [1, -1],
      slide: 3,
      tag: { text: 'SENSORS', x: 244, y: 55, align: 'left' },
    },
    fireControl: {
      box: { x: 244, y: 80, w: 16, h: 10 },
      socket: { x: 204, y: 102, w: 12, h: 6 },
      hidden: true,
      axis: [[243, 88], [217, 104]],
      out: [1, -1],
      slide: 3,
      tag: { text: 'FIRE CTL', x: 244, y: 93, align: 'left' },
    },
    // The near side's mounts, dropped below the hull.
    flankL: {
      box: { x: 122, y: 120, w: 12, h: 7 },
      socket: { x: 122, y: 108, w: 12, h: 5 },
      axis: [[128, 119], [128, 114]],
      out: down,
      slide: 2,
      tag: { text: 'L', x: 119, y: 120, align: 'right' },
    },
    sponsonL: {
      box: { x: 174, y: 120, w: 16, h: 8 },
      socket: { x: 175, y: 108, w: 14, h: 5 },
      axis: [[182, 119], [182, 114]],
      out: down,
      slide: 2,
      tag: { text: 'LS', x: 171, y: 120, align: 'right' },
    },
    // The skirts, dropped below.
    treads: {
      box: { x: 48, y: 132, w: 180, h: 22 },
      socket: { x: 48, y: 114, w: 180, h: 1 },
      axis: [[150, 131], [150, 116]],
      out: down,
      slide: 2,
      tag: { text: 'SKIRTS', x: 45, y: 139, align: 'right' },
    },
  },
  seams: [76, 120, 194],
  light: [222, 105],
  treadAxes: [],
  // Unused: it tows nothing.
  trailer: { bedY: 104, bedH: 8, beltY: 132, beltH: 14, lower: 78, upper: 52, bay: 20, hitch: 46 },
};

export const SKIMMER_ART: HullArt = {
  view: (scene, b) => new SkimmerView(scene, b),
  schematic: SCHEMATIC,
  profile: { layout: LAYOUT, pieces: { treads: SKIRTS_PIECE } },
};
