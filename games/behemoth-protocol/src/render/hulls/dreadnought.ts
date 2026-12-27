import Phaser from 'phaser';
import { ARMOR_ARCS, type ArmorArc } from '../../content/chassis';
import type { WeaponId } from '../../content/weapons';
import { addonOf, fraction, hitched, treadIntegrity, type BehemothState } from '../../sim/behemoth';
import { ownDrive } from '../../sim/depot';
import { ecmSwitchedOn } from '../../sim/ecm';
import type { Arc } from '../../sim/events';
import { HitFlash, jolt, Plate, pulseGlow, radomeWorld, retexture, SHAKE_SECONDS, TreadPods, whiteOut } from './compositor';
import { belt } from '../depotProfile/kit';
import { down, fore, up, type Layout, type Pt } from '../depotProfile/layout';
import { Mask } from '../depotProfile/raster';
import { DIAG, levelOf } from '../depotProfile/style';
import type { Pose } from '../interp';
import { lightPilot } from '../light/lightSwitch';
import { behemoth as LIT } from '../lit/heights/behemoth';
import { dreadnought as LIT_DN } from '../lit/heights/dreadnought';
import { canvasTexture } from '../painter';
import { PAL } from '../palette';
import { BH, css, derive, makeStub, makeTreadSheet, makeTreadWreck, makeWear, pixelsOf, shape } from '../oldPictures/placeholder';
import { viewAngle, viewX, viewY } from '../../viewTransform';
import { kitImages, kitSchematic, paintKit } from './amphib';
import { GunRig } from './gunRig';
import type { Ground, HullArt, HullView, Muzzle, PieceArt, Schematic } from './types';

/**
 * The Dreadnought's art (SPEC §5.5, §11.2): a long, broad hull 1.4× the Class II's, drawn at the
 * same scale, on four tread pods (fore and aft down each side, each pod a tread set of its own),
 * with a barbette fore and aft for its two turrets, a casemate for each broadside mount, and the
 * reactor at the stern. Its textures (`dn_*`), battle view, the HUD's schematic, and the depot's
 * exploded view. Built as the Class II's is (render/hulls/class2.ts).
 */

/** Sizes: the hull (texture), a tread pod, the outboard pod, the turrets, and the plow. */
export const DN = {
  hull: { w: 84, h: 40 },
  /** One of the four pods: fore ones centered at +x, aft at −x, on each side at ±y. */
  pod: { w: 42, h: 13, x: 23, y: 21.5 },
  /** The outboard set: one long pod down each side. */
  outer: { w: 84, h: 9 },
  turret: { w: 28, h: 22 },
  plow: { w: 16, h: 58, x: 47 },
  /** Chevron seams across the hull (texture x at the spine): the outer two bound the rear and front plates. */
  seams: [16, 44, 72] as const,
  /** The reactor's housing, texture x (hull x −34). */
  reactor: 8,
};

function textures(scene: Phaser.Scene): void {
  const { w, h } = DN.hull;
  const cy = h / 2;
  // Hull: a long slab with a wedge prow and a chamfered stern, a barbette under each turret, a
  // casemate over each broadside mount, the reactor housing aft, and cyan conduits down both sides.
  canvasTexture(scene, 'dn_hull', w, h, (p) => {
    const halfW = (x: number) => (x < 3 ? cy - (3 - x) * 1.5 : x > 70 ? cy - (x - 70) * 0.85 : cy);
    shape(p, w, h, (x, y) => Math.abs(y + 0.5 - cy) <= halfW(x + 0.5), PAL.outline, (_x, y) => (y < cy ? PAL.steelMid : PAL.steel));
    const inside = (x: number, y: number) => Math.abs(y + 0.5 - cy) <= halfW(x + 0.5) - 1;

    // Spine ridge between the barbettes.
    for (let x = 14; x < w - 6; x++) {
      if (inside(x, cy - 1)) p.px(x, cy - 1, PAL.steelHi);
      if (inside(x, cy)) p.px(x, cy, PAL.steelMid);
    }
    // Chevron facet seams pointing forward, lit on their leading edge.
    for (const x0 of DN.seams) {
      for (let y = 1; y < h - 1; y++) {
        const x = Math.round(x0 - Math.abs(y + 0.5 - cy) * 0.7);
        if (!inside(x, y) || Math.abs(y + 0.5 - cy) < 1.5) continue;
        p.px(x, y, PAL.steelDark);
        if (inside(x + 1, y)) p.px(x + 1, y, PAL.steelHi);
      }
    }
    // Prow edges lit.
    for (let x = 71; x < w - 1; x++) {
      const top = Math.ceil(cy - halfW(x + 0.5));
      if (inside(x, top + 1)) p.px(x, top + 1, PAL.steelGlint);
    }
    // Power conduits down both sides, broken at the casemates.
    for (let x = 14; x < 74; x++) {
      if (x % 7 === 6) continue;
      p.px(x, 9, PAL.glowDim);
      p.px(x, h - 10, PAL.glowDim);
    }
    // Casemates: an armored box at each broadside mount (hull x 16, 2, −12, −28), on the hull's edge.
    for (const mx of [16, 2, -12, -28]) {
      const x = mx + w / 2 - 4;
      for (const y of [1, h - 7]) {
        p.rect(x, y, 9, 6, PAL.outline);
        p.rect(x + 1, y + 1, 7, 4, PAL.steelDark);
        p.rect(x + 1, y + 1, 7, 1, PAL.steelMid);
      }
    }
    // Barbettes: the rings the two turrets turn on (hull x 24 and −20).
    for (const mx of [24, -20]) {
      const x = mx + w / 2;
      p.disc(x, cy, 9.5, PAL.outline);
      p.disc(x, cy, 8.5, PAL.steelDark);
      p.disc(x, cy, 7, PAL.steelMid);
    }
    // Reactor housing with heat-sink fins, at the stern.
    p.disc(DN.reactor, cy, 5.5, PAL.outline);
    p.disc(DN.reactor, cy, 4.5, PAL.steelDark);
    for (let x = 3; x < 15; x += 2) {
      p.rect(x, 8, 1, 4, PAL.steelDark);
      p.rect(x, h - 12, 1, 4, PAL.steelDark);
    }
    // Sensor pods on the prow shoulders.
    for (const y of [cy - 7, cy + 6]) {
      p.disc(78, y + 0.5, 2, PAL.outline);
      p.disc(78, y + 0.5, 1.3, PAL.steelDark);
      p.px(79, y, PAL.glow);
    }
  });

  // The front and rear plates, cut out of the hull ahead of its front seam and behind its rear one;
  // the front split at the centerline (rows above the middle are the left half).
  const seam = (x0: number, y: number) => Math.round(x0 - Math.abs(y + 0.5 - cy) * 0.7);
  const front = (x: number, y: number) => x > seam(DN.seams[2], y);
  const rear = (x: number, y: number) => x < seam(DN.seams[0], y);
  const leftHalf = (y: number) => y + 0.5 < cy;
  derive(scene, 'dn_hull', 'dn_plate_frontLeft', (x, y, c) => (front(x, y) && leftHalf(y) ? css(c) : null));
  derive(scene, 'dn_hull', 'dn_plate_frontRight', (x, y, c) => (front(x, y) && !leftHalf(y) ? css(c) : null));
  derive(scene, 'dn_hull', 'dn_plate_rear', (x, y, c) => (rear(x, y) ? css(c) : null));
  const hull = pixelsOf(scene, 'dn_hull');
  const opaque = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && hull.data[(y * w + x) * 4 + 3]! > 0;
  const face = (x: number, y: number) => opaque(x, y) && opaque(x - 1, y) && opaque(x + 1, y) && opaque(x, y - 1) && opaque(x, y + 1);
  const frontFace = (x: number, y: number) => face(x, y) && x > seam(DN.seams[2], y) + 1;
  makeWear(scene, 'dn_wear_frontLeft', w, h, (x, y) => frontFace(x, y) && leftHalf(y), 3, 71);
  makeWear(scene, 'dn_wear_frontRight', w, h, (x, y) => frontFace(x, y) && !leftHalf(y), 3, 74);
  makeWear(scene, 'dn_wear_rear', w, h, (x, y) => face(x, y) && x < seam(DN.seams[0], y) - 1, 3, 72);

  // The tread pods, their wrecks, and the wear on each side's two skirts (the rows outside the hull).
  const { pod, outer } = DN;
  makeTreadSheet(scene, 'dn_tread', pod.w, pod.h, BH.tread.frames);
  makeTreadWreck(scene, 'dn_tread', pod.w, pod.h);
  makeTreadSheet(scene, 'dn_tread_outer', outer.w, outer.h, BH.tread.frames);
  makeTreadWreck(scene, 'dn_tread_outer', outer.w, outer.h);
  paintKit(scene, [pod.w, outer.w]);
  const span = 2 * (pod.x + pod.w / 2);
  const aftEnd = pod.w - 5;
  const foreStart = span - pod.w + 5;
  makeWear(scene, 'dn_wear_side', span, pod.h, (x, y) => ((x >= 5 && x < aftEnd) || (x >= foreStart && x < span - 5)) && y >= 4 && y <= 6, 5, 73);

  // The two turrets: the Class II's shape grown, with a rangefinder's ears at the back and a double slit.
  canvasTexture(scene, 'dn_turret', DN.turret.w, DN.turret.h, (p) => {
    const { w: tw, h: th } = DN.turret;
    const c = th / 2;
    const nose = tw - 10;
    const halfW = (x: number) => (x < 5 ? c - 5 + x : x > nose ? c - (x - nose) * 0.8 : c);
    shape(p, tw, th, (x, y) => Math.abs(y + 0.5 - c) <= halfW(x + 0.5), PAL.outline, (_x, y) => (y < c - 1 ? PAL.steelHi : y < c + 1 ? PAL.steelMid : PAL.steel));
    for (let y = 4; y < th - 4; y++) p.px(7, y, PAL.steelDark);
    p.rect(9, 4, 4, 2, PAL.steelDark);
    p.rect(9, th - 6, 4, 2, PAL.steelDark);
    // Rangefinder ears off the back corners.
    for (const y of [2, th - 3]) p.rect(3, y, 3, 1, PAL.steelDark);
    for (const y of [c - 4, c - 2, c + 1, c + 3]) p.rect(tw - 6, y, 1, 1, PAL.glow);
  });
  makeStub(scene, 'dn_turret', 81);

  // The plow: the Class II's chevron blade, as wide as this hull.
  canvasTexture(scene, 'dn_plow', DN.plow.w, DN.plow.h, (p) => {
    const { w: pw, h: ph } = DN.plow;
    const c = ph / 2;
    const fx = (y: number) => pw - 0.5 - Math.abs(y + 0.5 - c) * 0.38;
    const inside = (x: number, y: number) => x + 0.5 <= fx(y) && x + 0.5 >= fx(y) - 7;
    shape(p, pw, ph, inside, PAL.outline, (_x, y) => (y < c ? PAL.steelMid : PAL.steel));
    for (let y = 1; y < ph - 1; y++) {
      const ex = Math.floor(fx(y)) - 1;
      if (inside(ex, y)) p.px(ex, y, y < c ? PAL.steelGlint : PAL.steelHi);
      const sx = Math.floor(fx(y) - 4);
      if (inside(sx, y)) p.px(sx, y, y % 6 === 2 ? PAL.steelHi : PAL.steelDark);
    }
  });
  makeStub(scene, 'dn_plow', 82, Infinity, 0.2);
}

/** Which way each flank's parts sit across the hull. */
const SIDES = [-1, 1] as const;

/**
 * The Dreadnought in battle, from component sprites as the Class II is: four tread pods (each its
 * own set: a wrecked one sheds its track and stands bare while the others run), the hull, its
 * front and rear plates, the reactor glow, both turrets and the batteries (`GunRig`), and the
 * add-ons (outboard pods, plow, sponson housings, panels, radome, hitch). Hits shake and flash the
 * plate on their arc (a flank's two pods and its skirt wear together), and each plate wears. The
 * turrets are stacked aft over dorsal over fore (`STACK`), and what's drawn at a ring gun's muzzle
 * keeps to the stack (`uncover`).
 */
class DreadnoughtView implements HullView {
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
  private readonly hullFlash = new HitFlash();
  private hullShake = 0;
  private at: Pose | null = null;
  /** The rings' angles as last drawn (`drawnMuzzle`). */
  private rings: readonly number[] = [];

  constructor(scene: Phaser.Scene, b: BehemothState) {
    const { pod } = DN;
    // Fore and aft on each side; each its own drive set. A right-side pod is the left one mirrored.
    const sets = { '-1': { fore: 'treads', aft: 'treadsAL' }, '1': { fore: 'treadsFR', aft: 'treadsAR' } } as const;
    const inner = SIDES.flatMap((side) =>
      (['fore', 'aft'] as const).map((end) => ({
        side,
        set: sets[side][end],
        sprite: scene.add.sprite((end === 'fore' ? 1 : -1) * pod.x, side * pod.y, 'dn_tread', 0).setFlipY(side > 0),
      })),
    );
    const outerAt = b.chassis.addonMounts.outerTreads?.anchors[0]?.y;
    const outer =
      addonOf(b, 'outerTreads') && outerAt !== undefined ? SIDES.map((side) => scene.add.sprite(0, side * Math.abs(outerAt), 'dn_tread_outer', 0).setFlipY(side > 0)) : [];
    const specs = [
      ...inner.map(({ sprite, set }, i) => ({ sprite, key: 'dn_tread', set, shape: i % 2 === 0 ? 'a' : 'b' }) as const),
      ...outer.map((sprite, i) => ({ sprite, key: 'dn_tread_outer', set: 'outerTreads', shape: i === 0 ? 'b' : 'a' }) as const),
    ];
    this.pods = new TreadPods(scene, b, specs);
    // TreadPods places a pod's thrown track at its ends as if it were centered along the hull: move
    // each piece (two a pod, in pod order) to where its pod really sits.
    specs.forEach((spec, i) => this.pods.thrown.slice(2 * i, 2 * i + 2).forEach((t) => (t.x += spec.sprite.x)));
    const sideWear = SIDES.map((side) => scene.add.image(0, side * pod.y, 'dn_wear_side', 0).setFlipY(side > 0).setVisible(false));
    // The amphibious kit, on the outermost pods: fore and aft down each side, or the one long outboard pod.
    const kitPods = outer.length > 0 ? outer.map((p) => ({ x: p.x, y: p.y, w: DN.outer.w, h: DN.outer.h })) : inner.map(({ sprite: p }) => ({ x: p.x, y: p.y, w: pod.w, h: pod.h }));
    const kit = kitImages(scene, addonOf(b, 'amphibKit') ? kitPods : []);
    this.hull = scene.add.image(0, 0, 'dn_hull');
    const plate = (key: 'frontLeft' | 'frontRight' | 'rear') => scene.add.image(0, 0, `dn_plate_${key}`);
    const wear = (key: 'frontLeft' | 'frontRight' | 'rear') => scene.add.image(0, 0, `dn_wear_${key}`, 0).setVisible(false);
    const [rearPlate, rearWear] = [plate('rear'), wear('rear')];
    const [leftPlate, leftWear, rightPlate, rightWear] = [plate('frontLeft'), wear('frontLeft'), plate('frontRight'), wear('frontRight')];
    this.plow = addonOf(b, 'ramPlow') ? scene.add.image(DN.plow.x, 0, 'dn_plow') : null;
    const panelsAt = addonOf(b, 'blowoutPanels') ? (b.chassis.addonMounts.blowoutPanels?.anchors ?? []) : [];
    this.panels = panelsAt.map((p) => scene.add.image(p.x, p.y, 'bh_panel'));
    const radomeAt = addonOf(b, 'ecmSuite') ? b.chassis.addonMounts.ecmSuite?.anchors[0] : undefined;
    this.radome = radomeAt ? scene.add.image(radomeAt.x, radomeAt.y, 'bh_radome') : null;
    const hitchAt = b.trailer ? b.chassis.addonMounts[b.trailer.def.id]?.hitch : undefined;
    this.hitch = hitchAt ? scene.add.image(hitchAt.x - 1, hitchAt.y, 'bh_hitch').setOrigin(0, 0.5).setVisible(hitched(b) !== null) : null;
    const flank = (i: 0 | 1) => new Plate([...inner.filter((p) => p.side === SIDES[i]).map((p) => p.sprite), ...(outer[i] ? [outer[i]] : []), ...kit[i]], sideWear[i]!, 'y');
    this.plates = {
      frontLeft: new Plate([leftPlate], leftWear, 'x'),
      frontRight: new Plate([rightPlate], rightWear, 'x'),
      rear: new Plate([rearPlate], rearWear, 'x'),
      left: flank(0),
      right: flank(1),
    };
    this.plowPlate = this.plow ? new Plate([this.plow], null, 'x') : null;
    this.glow = scene.add.image(-DN.hull.w / 2 + DN.reactor + 0.5, 0, 'bh_glow').setBlendMode(Phaser.BlendModes.ADD);
    this.guns = new GunRig(scene, b, { fore: 'dn_turret', aft: 'dn_turret', dorsal: 'bh_turret_dorsal' }, LIT_DN.deck);
    const housings = b.hardpoints
      .filter((h) => h.slot.ring === undefined && b.chassis.addonMounts[h.slot.id as keyof typeof b.chassis.addonMounts]?.hardpoint?.id === h.slot.id)
      .map((h) => scene.add.image(h.slot.mount.x, h.slot.mount.y, 'bh_sponson'));
    // Under the light the deck stands higher than the Class II's, which the shared add-ons are pictured on: they ride up by
    // the difference, and the aft turret is carried over the dorsal ring's, which the gun rig raised over the fore one's.
    const light = lightPilot();
    if (light) {
      const lift = LIT_DN.deck - LIT.deck;
      for (const o of [...this.panels, ...housings, ...(this.radome ? [this.radome] : [])]) light.rides(o, lift);
      const aft = b.turrets.findIndex((t) => t.def.id === 'aft');
      if (aft >= 0) light.rides(this.guns.turrets[aft]!, lift + LIT.dorsal + LIT_DN.aftOver);
    }
    this.root = scene.add.container(viewX(b.x, b.y), viewY(b.x), [
      ...this.pods.thrown,
      ...outer,
      ...inner.map((p) => p.sprite),
      ...sideWear,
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
      ...(this.radome ? [this.radome] : []),
      ...housings,
      ...this.guns.ownMounts,
      // Stacked bottom to top (`STACK`): the fore, the dorsal ring's when it's fitted, the aft.
      ...b.turrets
        .map((t, i) => ({ rig: this.guns.turrets[i]!, level: stackLevel(t.def.id) }))
        .sort((p, q) => p.level - q.level)
        .map((r) => r.rig),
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

  update(b: BehemothState, at: Pose, rings: readonly number[], mounts: readonly number[], dt: number, time: number): void {
    this.root.setVisible(!b.destroyed);
    this.at = at;
    this.rings = rings;
    this.guns.update(b, at, rings, mounts, dt);
    if (b.destroyed) return;
    this.root.setPosition(viewX(at.x, at.y), viewY(at.x));
    this.root.rotation = viewAngle(at.heading);

    if (this.plow) retexture(this.plow, (addonOf(b, 'ramPlow')?.integrity?.hp ?? 0) > 0 ? 'dn_plow' : 'dn_plow_stub');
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

  /** A muzzle flash's place: moved out from under a higher turret, it's centered half a flash further, clear of the turret's edge. */
  muzzle(b: BehemothState, slot: string): Muzzle | null {
    const m = this.guns.muzzle(b, slot);
    const out = m && uncover(b, slot, m, b, b.turrets.map((t) => t.angle));
    if (!out?.covered) return out;
    return { ...out, x: out.x + Math.cos(out.angle) * FLASH_HALF, y: out.y + Math.sin(out.angle) * FLASH_HALF };
  }

  drawnMuzzle(b: BehemothState, slot: string): Muzzle | null {
    const m = this.guns.drawnMuzzle(b, slot);
    return m && this.at ? uncover(b, slot, m, this.at, this.rings) : m;
  }
}

/**
 * The turrets stacked bottom to top (the user's, Dec 9): the aft over the dorsal ring's, the dorsal
 * over the fore, and with no dorsal ring the aft over the fore. Each with its turret's size (w along
 * its guns, h across), which is what covers a lower ring's muzzle.
 */
const STACK: readonly { ring: string; w: number; h: number }[] = [
  { ring: 'fore', ...DN.turret },
  { ring: 'dorsal', ...BH.turretDorsal },
  { ring: 'aft', ...DN.turret },
];

/** Half the big muzzle flash's length (render/effects/effects.ts `muzzle`: the 9-px `flash` at 1.4×). */
const FLASH_HALF = 6.5;

/** A ring's place in `STACK` (−1: not stacked). */
function stackLevel(ring: string | undefined): number {
  return STACK.findIndex((s) => s.ring === ring);
}

/**
 * A ring gun's muzzle as the stack shows it. One lying under a turret stacked over its own ring is
 * moved out along its line to that turret's edge (`covered`: how far), so what's drawn at it (a
 * flash, a beam, a bolt) comes out from under the turret instead of over it. Any other muzzle is
 * returned as it is. `pose` and `rings` are where the hull and its rings stand.
 */
function uncover(b: BehemothState, slot: string, m: Muzzle, pose: { x: number; y: number; heading: number }, rings: readonly number[]): Muzzle {
  const own = stackLevel(b.hardpoints.find((h) => h.slot.id === slot)?.slot.ring);
  if (own < 0) return m;
  const c = Math.cos(pose.heading);
  const s = Math.sin(pose.heading);
  const over = b.turrets.flatMap((t, i) => {
    const level = stackLevel(t.def.id);
    if (level <= own) return [];
    const { w, h } = STACK[level]!;
    const { x, y } = t.def.pivot;
    return [{ x: pose.x + x * c - y * s, y: pose.y + x * s + y * c, angle: pose.heading + (rings[i] ?? t.angle), hw: w / 2, hh: h / 2 }];
  });
  // How far along `m`'s line from (x, y) to the edge of a turret it lies under; 0 if it isn't under it.
  const under = (o: (typeof over)[number], x: number, y: number): number => {
    const [oc, os] = [Math.cos(o.angle), Math.sin(o.angle)];
    const lx = (x - o.x) * oc + (y - o.y) * os;
    const ly = (y - o.y) * oc - (x - o.x) * os;
    if (Math.abs(lx) >= o.hw || Math.abs(ly) >= o.hh) return 0;
    const [dx, dy] = [Math.cos(m.angle - o.angle), Math.sin(m.angle - o.angle)];
    const to = (p: number, d: number, half: number) => (d > 1e-9 ? (half - p) / d : d < -1e-9 ? (-half - p) / d : Infinity);
    return Math.min(to(lx, dx, o.hw), to(ly, dy, o.hh)) + 0.01;
  };
  let { x, y } = m;
  let covered = 0;
  // Out from under one turret may be under the next (the fore's muzzle under the dorsal's and then the aft's).
  for (let k = 0; k < over.length; k++) {
    const d = over.map((o) => under(o, x, y)).find((v) => v > 0);
    if (d === undefined) break;
    x += Math.cos(m.angle) * d;
    y += Math.sin(m.angle) * d;
    covered += d;
  }
  return covered > 0 ? { ...m, x, y, covered } : m;
}

/**
 * The HUD's schematic: the hull 46 wide and 62 long (the panel has 88 for it and the trailer, so
 * it's drawn shorter than to scale), the four tread pods down its sides, the two turrets fore and
 * aft with the dorsal ring's place between them, a battery of four down each flank.
 */
const SCHEMATIC: Schematic = {
  body: [{ x: -3, y: 2, w: 42, h: 58 }],
  parts: {
    frontLeft: [{ x: -3, y: 0, w: 20, h: 2 }],
    frontRight: [{ x: 19, y: 0, w: 20, h: 2 }],
    rear: [{ x: -3, y: 60, w: 42, h: 2 }],
    left: [{ x: -5, y: 4, w: 2, h: 54 }],
    right: [{ x: 39, y: 4, w: 2, h: 54 }],
    treads: [{ x: -2, y: 5, w: 5, h: 25 }],
    treadsFR: [{ x: 33, y: 5, w: 5, h: 25 }],
    treadsAL: [{ x: -2, y: 32, w: 5, h: 25 }],
    treadsAR: [{ x: 33, y: 32, w: 5, h: 25 }],
    sensors: [{ x: 15, y: 3, w: 6, h: 3 }],
    fireControl: [{ x: 15, y: 21, w: 6, h: 2 }],
    magazine: [{ x: 14, y: 33, w: 8, h: 2 }],
    reactor: [{ x: 13, y: 50, w: 10, h: 7 }],
    ramPlow: [{ x: -3, y: -4, w: 42, h: 3 }],
    blowoutPanels: [
      { x: 11, y: 33, w: 2, h: 2 },
      { x: 23, y: 33, w: 2, h: 2 },
    ],
    outerTreads: [
      { x: -11, y: 5, w: 4, h: 52 },
      { x: 43, y: 5, w: 4, h: 52 },
    ],
    ecmSuite: [{ x: 6, y: 5, w: 3, h: 3 }],
    amphibKit: kitSchematic(-7, 42, 7, 57),
    turret: [{ x: 11, y: 8, w: 14, h: 11 }],
    aftTurret: [{ x: 11, y: 37, w: 14, h: 11 }],
    battL1: [{ x: 4, y: 16, w: 3, h: 3 }],
    battLM: [{ x: 4, y: 21, w: 4, h: 5 }],
    battL2: [{ x: 4, y: 28, w: 3, h: 3 }],
    battL3: [{ x: 4, y: 41, w: 3, h: 3 }],
    battR1: [{ x: 29, y: 16, w: 3, h: 3 }],
    battRM: [{ x: 28, y: 21, w: 4, h: 5 }],
    battR2: [{ x: 29, y: 28, w: 3, h: 3 }],
    battR3: [{ x: 29, y: 41, w: 3, h: 3 }],
    pd: [{ x: 27, y: 5, w: 3, h: 3 }],
    pdAft: [{ x: 5, y: 52, w: 3, h: 3 }],
    // The sponsons ride on the fore pods.
    sponsonL: [{ x: -2, y: 10, w: 5, h: 7 }],
    sponsonR: [{ x: 33, y: 10, w: 5, h: 7 }],
    dorsalRing: [{ x: 13, y: 25, w: 10, h: 6 }],
    coax: [{ x: 26, y: 9, w: 3, h: 4 }],
    twinTurret: [{ x: 18, y: 8, w: 7, h: 11 }],
  },
  refits: { twinTurret: { turret: [{ x: 11, y: 8, w: 7, h: 11 }] }, outerTreads: {
      // Over the outboard pods' outer edge, and the screws under their rear: outside them it would not fit the panel doubled.
      amphibKit: [
        { x: -11, y: 7, w: 1, h: 50 },
        { x: -11, y: 57, w: 3, h: 3 },
        { x: 46, y: 7, w: 1, h: 50 },
        { x: 44, y: 57, w: 3, h: 3 },
      ],
    },
  },
  trailer: { bar: { x: 17, y: 63, w: 2, h: 3 } },
};


/** A far-side (right) mount: lifted above the hull, its socket hidden in the hull's side. */
const far = (x: number, w: number) => ({
  box: { x, y: 72, w, h: w > 12 ? 9 : 7 },
  socket: { x: x + 1, y: 100, w: w - 2, h: 5 },
  hidden: true,
  axis: [[x + w / 2, 82], [x + w / 2, 99]] as [Pt, Pt],
  out: up,
});
/** A near-side (left) mount: dropped below the hull, its socket on the hull's side. */
const near = (x: number, w: number) => ({
  box: { x, y: 122, w, h: w > 12 ? 9 : 7 },
  socket: { x, y: 107, w, h: 5 },
  axis: [[x + w / 2, 121], [x + w / 2, 113]] as [Pt, Pt],
  out: down,
  slide: 2,
});

/**
 * The depot's exploded view: a deeper shell than the Class II's in the same span, the two
 * turrets high fore and aft with the dorsal ring on its pillar between them, the far battery
 * raised and the near one dropped below in matching columns, and the four tread sets as two rows
 * of belts (the far side's above the near side's), fore on the right.
 */
const LAYOUT: Layout = {
  hull: [
    [36, 118],
    [36, 100],
    [46, 90],
    [196, 90],
    [236, 104],
    [244, 110],
    [244, 118],
  ],
  armor: {
    rear: [
      [36, 118],
      [36, 100],
      [46, 90],
      [52, 90],
      [41, 101],
      [41, 118],
    ],
    frontLeft: [
      [196, 90],
      [236, 104],
      [244, 110],
      [244, 118],
      [240, 118],
      [240, 112],
      [234, 108],
      [194, 94],
    ],
    left: [
      [41, 114],
      [240, 114],
      [240, 118],
      [41, 118],
    ],
    right: [
      [44, 111],
      [190, 111],
    ],
    frontRight: [
      [198, 97],
      [232, 109],
    ],
  },
  pieces: {
    // The guns, high.
    aftTurret: { box: { x: 58, y: 40, w: 32, h: 16 }, socket: { x: 65, y: 88, w: 18, h: 3 }, axis: [[74, 57], [74, 87]], out: up },
    dorsalRing: { box: { x: 106, y: 32, w: 30, h: 14 }, socket: { x: 113, y: 88, w: 16, h: 3 }, axis: [[121, 53], [121, 87]], out: up },
    turret: { box: { x: 166, y: 40, w: 32, h: 16 }, socket: { x: 173, y: 88, w: 18, h: 3 }, axis: [[182, 57], [182, 87]], out: up },
    twinTurret: { box: { x: 170, y: 24, w: 26, h: 9 }, socket: { x: 173, y: 37, w: 20, h: 2 }, axis: [[183, 34], [183, 36]], out: up, slide: 3 },
    coax: { box: { x: 214, y: 50, w: 14, h: 7 }, socket: { x: 198, y: 51, w: 2, h: 5 }, axis: [[213, 53], [201, 53]], out: fore },
    // The deck kit and what's drawn out of the hull, low, between the far battery's mounts.
    reactor: {
      box: { x: 36, y: 62, w: 20, h: 22 },
      socket: { x: 40, y: 97, w: 16, h: 13 },
      hidden: true,
      axis: [[46, 85], [46, 96]],
      out: up,
      tag: { text: 'REACTOR', x: 33, y: 66, align: 'right' },
    },
    battR3: far(58, 12),
    magazine: {
      box: { x: 80, y: 66, w: 14, h: 16 },
      socket: { x: 82, y: 98, w: 12, h: 11 },
      hidden: true,
      axis: [[87, 83], [87, 97]],
      out: up,
      tag: { text: 'MAG', x: 87, y: 58, align: 'center' },
    },
    battR2: far(98, 12),
    battRM: far(128, 16),
    blowoutPanels: { box: { x: 148, y: 80, w: 14, h: 4 }, socket: { x: 148, y: 88, w: 14, h: 3 }, axis: [[155, 85], [155, 87]], out: up, slide: 3 },
    battR1: far(164, 12),
    ecmSuite: { box: { x: 186, y: 62, w: 12, h: 14 }, socket: { x: 189, y: 88, w: 6, h: 3 }, axis: [[192, 77], [192, 87]], out: up },
    sponsonR: far(202, 16),
    pd: { box: { x: 222, y: 70, w: 12, h: 8 }, socket: { x: 223, y: 99, w: 10, h: 3 }, axis: [[228, 79], [228, 98]], out: up },
    // Forward, beyond the nose.
    sensors: {
      box: { x: 258, y: 62, w: 14, h: 8 },
      socket: { x: 212, y: 97, w: 10, h: 3 },
      axis: [[257, 70], [223, 98]],
      out: [1, -1],
      slide: 3,
      tag: { text: 'SENSORS', x: 258, y: 53, align: 'left' },
    },
    fireControl: {
      box: { x: 258, y: 78, w: 16, h: 10 },
      socket: { x: 214, y: 104, w: 12, h: 7 },
      hidden: true,
      axis: [[257, 86], [227, 107]],
      out: [1, -1],
      slide: 3,
      tag: { text: 'FIRE CTL', x: 258, y: 91, align: 'left' },
    },
    ramPlow: { box: { x: 264, y: 116, w: 28, h: 44 }, socket: { x: 242, y: 111, w: 2, h: 6 }, axis: [[263, 117], [245, 114]], out: fore, slide: 2 },
    // The near side, dropped below.
    pdAft: { box: { x: 40, y: 122, w: 12, h: 8 }, socket: { x: 41, y: 107, w: 10, h: 5 }, axis: [[46, 121], [46, 113]], out: down, slide: 2 },
    battL3: near(58, 12),
    battL2: near(98, 12),
    battLM: near(128, 16),
    battL1: near(164, 12),
    sponsonL: near(202, 16),
    // The running gear: the four sets (drawn by `TREADS_PIECE`), the outboard pair below them.
    treads: { box: { x: 40, y: 134, w: 196, h: 16 }, socket: { x: 40, y: 118, w: 196, h: 1 }, axis: [[154, 133], [154, 119]], out: down, slide: 2 },
    outerTreads: { box: { x: 48, y: 152, w: 180, h: 14 }, socket: { x: 48, y: 150, w: 180, h: 1 }, axis: [[0, 0], [0, 0]], out: down, slide: 2 },
    amphibKit: { box: { x: 12, y: 152, w: 30, h: 14 }, socket: { x: 37, y: 139, w: 2, h: 6 }, axis: [[42, 158], [38, 146]], out: down, slide: 2 },
  },
  seams: [78, 150, 190],
  light: [237, 107],
  treadAxes: [],
  trailer: { bedY: 104, bedH: 8, beltY: 134, beltH: 14, lower: 78, upper: 52, bay: 20, hitch: 36 },
};

/** Where the treads' leaders run up to the hull, between the near side's mounts. */
const TREAD_LEADERS = [55, 86, 119, 189, 227];

/**
 * The four tread sets in the depot's profile, one piece (the depot's drive panel lists each set):
 * two rows of belts, the far side's above the near side's, aft on the left and fore on the right,
 * each in its own set's state.
 */
const TREADS_PIECE: PieceArt = {
  has: () => true,
  draw(pen, s, box, time) {
    for (const x of TREAD_LEADERS) pen.dashLine(x, box.y - 1, x, 119, DIAG.leader);
    const sets = ownDrive(s);
    const half = (box.w - 4) / 2;
    const row = (box.h - 2) / 2;
    // Own sets in order: left fore, right fore, left aft, right aft.
    const at = [
      { x: box.x + half + 4, y: box.y + row + 2 },
      { x: box.x + half + 4, y: box.y },
      { x: box.x, y: box.y + row + 2 },
      { x: box.x, y: box.y },
    ];
    const m = new Mask();
    sets.forEach((set, i) => {
      const p = at[i];
      if (!p) return;
      const b = { x: Math.round(p.x), y: p.y, w: Math.floor(half), h: row };
      belt(pen, b, levelOf(set.hp / set.def.hp), time);
      m.rect(b.x, b.y, b.w, b.h);
    });
    for (let i = 1; i < (s.grades.treads ?? 1); i++) pen.rect(box.x + box.w - 9 - 3 * i, box.y + 2, 2, 2, DIAG.bright);
    return m;
  },
};

export const DREADNOUGHT_ART: HullArt = {
  textures,
  view: (scene, b) => new DreadnoughtView(scene, b),
  schematic: SCHEMATIC,
  profile: { layout: LAYOUT, pieces: { treads: TREADS_PIECE } },
};
