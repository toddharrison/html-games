import Phaser from 'phaser';
import type { WeaponId } from '../../content/weapons';
import { mountPosition, mountWorldAngle, type BehemothState, type HardpointState } from '../../sim/behemoth';
import { retexture, showHeat } from './compositor';
import type { Pose } from '../interp';
import { lightPilot } from '../light/lightSwitch';
import { behemoth as LIT } from '../lit/heights/behemoth';
import { BH, MOUNT_ART, TURRET_ART, TURRET_BARREL } from '../oldPictures/placeholder';
import { BarrelHeat } from '../effects/statusFx';
import type { Muzzle } from './types';

/** A main gun's barrel out of a turret, and its heat glow. */
interface Barrel {
  /** The hardpoint slot it's the gun of. */
  slot: string;
  img: Phaser.GameObjects.Image;
  heat: Phaser.GameObjects.Image;
  /** Barrel texture (its stub is `<key>_stub`). */
  key: string;
  /** Where its root sits along the rig at rest (recoil pulls it back from here). */
  x: number;
  recoil: number;
}

/** A turret ring's sprites: the turret and a barrel per main gun on it (the ring's own slot, and a twin turret's second gun). */
interface Ring {
  rig: Phaser.GameObjects.Container;
  turret: Phaser.GameObjects.Image;
  barrels: Barrel[];
  /** Turret texture (its stub is `<key>_stub`). */
  key: string;
}

/** A weapon on its own mount, or on a ring beside its main gun (a coax). */
interface Mount {
  index: number;
  img: Phaser.GameObjects.Image;
  /** Heat glow over the barrel; null for weapons that don't heat. */
  heat: Phaser.GameObjects.Image | null;
  weapon: WeaponId;
  /** On a turret ring (coax): drawn in the ring's rig, which turns it. */
  onRing: boolean;
}

/**
 * A Behemoth's guns, built from its turret rings and hardpoints whatever their number (none
 * included): each ring's turret with a barrel out of it for every L gun on it (recoil, heat, a
 * charred stub when destroyed; the turret chars once every gun on it is wrecked), the ring's other
 * guns (a coax, or an M main gun) on the turret, and every other hull weapon on its own mount,
 * turning to its angle. Trailer and deck-bay pods are the trailer's and the hull's to draw. The
 * hull adds `ownMounts`, then `turrets`, then `raised` to its container, over its body.
 */
export class GunRig {
  /** Own-mount weapons (not on a ring) and their heat glows, in draw order. */
  readonly ownMounts: Phaser.GameObjects.Image[];
  /** One container per turret ring, in `b.turrets` order: the main ring first, so a raised ring draws over it. */
  readonly turrets: Phaser.GameObjects.Container[];
  /** Own-mount weapons that sit on a turret's roof (a cupola), and their heat glows: drawn over the turrets. */
  readonly raised: Phaser.GameObjects.Image[];
  private readonly rings: Ring[];
  private readonly mounts: Mount[] = [];
  private readonly heat = new BarrelHeat();
  /** What was last drawn: the interpolated pose, ring angles, and own-mount angles (for `drawnMuzzle`). */
  private drawn: { at: Pose; rings: readonly number[]; mounts: readonly number[] } | null = null;

  /**
   * @param turretArt turret texture by ring id (each with a `_stub`); a ring not listed gets `bh_turret`, and one with two L guns `bh_turret_twin`.
   * @param deck under the light, how high this hull's deck stands where its guns sit, in game pixels over the ground: the shared
   *   turrets, barrels, and mounts are pictured standing on the Class II's (render/lit/heights/behemoth.ts), and ride by the difference.
   */
  constructor(scene: Phaser.Scene, b: BehemothState, turretArt: Partial<Record<string, string>> = TURRET_ART, deck: number = LIT.deck) {
    this.rings = b.turrets.map((t) => {
      // Every L slot on the ring holds a main gun, drawn as a barrel out of the turret from where
      // the slot sits (a twin turret's two lie either side of the centerline).
      const guns = b.hardpoints.filter((h) => h.slot.ring === t.def.id && h.slot.size === 'L');
      const barrels: Barrel[] = guns.flatMap((h) => {
        if (!h.weapon) return [];
        const key = TURRET_BARREL[h.weapon.id]?.key ?? 'bh_barrel';
        const x = BH.barrelRoot + h.slot.mount.x - t.def.pivot.x;
        const y = h.slot.mount.y - t.def.pivot.y;
        const img = scene.add.image(x, y, key).setOrigin(0, 0.5);
        const heat = scene.add.image(x, y, `${key}_heat`).setOrigin(0, 0.5).setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
        return [{ slot: h.slot.id, img, heat, key, x, recoil: 0 }];
      });
      const turretKey = guns.length > 1 ? 'bh_turret_twin' : (turretArt[t.def.id] ?? 'bh_turret');
      const turret = scene.add.image(0, 0, turretKey);
      const rig = scene.add.container(t.def.pivot.x, t.def.pivot.y, [...barrels.flatMap((g) => [g.img, g.heat]), turret]);
      return { rig, turret, barrels, key: turretKey };
    });
    b.hardpoints.forEach((h, index) => {
      // A turret's main guns are its barrels; pods are drawn with the trailer, or with the deck bay they sit in.
      if (!h.weapon || h.slot.position === 'trailer' || h.slot.position === 'deck' || (h.slot.ring !== undefined && h.slot.size === 'L')) return;
      // Other ring slots (a coax, or a ring's M main gun: the Carrier's island) sit on the turret,
      // placed relative to its pivot, and turn with it.
      const ringIndex = b.turrets.findIndex((t) => t.def.id === h.slot.ring);
      const pivot = ringIndex >= 0 ? b.turrets[ringIndex]!.def.pivot : { x: 0, y: 0 };
      const art = MOUNT_ART[h.weapon.id];
      const key = `wpn_${h.weapon.id}`;
      const at = (k: string) => scene.add.image(h.slot.mount.x - pivot.x, h.slot.mount.y - pivot.y, k).setOrigin(art?.pivotX ?? 0.5, 0.5);
      const img = at(key);
      const heat = scene.textures.exists(`${key}_heat`) ? at(`${key}_heat`).setBlendMode(Phaser.BlendModes.ADD).setVisible(false) : null;
      if (ringIndex >= 0) this.rings[ringIndex]!.rig.add(heat ? [img, heat] : [img]);
      this.mounts.push({ index, img, heat, weapon: h.weapon.id, onRing: ringIndex >= 0 });
    });
    // An own mount at a ring's pivot is on that turret's roof (a cupola): it's drawn over the turret.
    const onRoof = (m: Mount) => {
      const at = b.hardpoints[m.index]!.slot.mount;
      return b.turrets.some((t) => t.def.pivot.x === at.x && t.def.pivot.y === at.y);
    };
    const own = (raised: boolean) => this.mounts.filter((m) => !m.onRing && onRoof(m) === raised).flatMap((m) => (m.heat ? [m.img, m.heat] : [m.img]));
    this.ownMounts = own(false);
    this.raised = own(true);
    this.turrets = this.rings.map((r) => r.rig);
    // Under the light: everything rides the hull's deck; the dorsal ring is raised over the main one;
    // a gun on a turret (a coax on its cheek, a cupola on its roof) stands on the turret's roof; and a
    // barrel's root, drawn under its turret, stands nothing there, so it throws no shadow on its own turret.
    const light = lightPilot();
    if (light) {
      const lift = deck - LIT.deck;
      const onTurret = LIT.turretTop - LIT.deck;
      this.rings.forEach((r, i) => light.rides(r.rig, lift + (b.turrets[i]!.def.slot === 'dorsalRing' ? LIT.dorsal : 0)));
      for (const r of this.rings) for (const g of r.barrels) light.drawnUnder(g.img, r.turret);
      for (const m of this.mounts) light.rides(m.img, m.onRing ? onTurret : lift + (onRoof(m) ? onTurret : 0));
    }
  }

  /** A player weapon fired from `slot`: a turret's main gun recoils, and the barrel heats up. */
  onFire(slot: string, weapon: WeaponId): void {
    for (const r of this.rings) for (const g of r.barrels) if (g.slot === slot) g.recoil = 1;
    this.heat.onFire(slot, weapon);
  }

  /** Arguments as `HullView.update`'s. Call it every frame, before giving up on a destroyed hull: it keeps what was drawn. */
  update(b: BehemothState, at: Pose, rings: readonly number[], mounts: readonly number[], dt: number): void {
    this.drawn = { at, rings, mounts };
    if (b.destroyed) return;
    this.heat.step(dt);
    // Destroyed weapons are charred stubs; working ones glow with heat under sustained fire.
    // A ring with no gun on it shows a whole turret and no barrel; the turret chars once every
    // gun it carries is wrecked (on a ring with no barrel, once its main gun is: the island).
    for (const [i, r] of this.rings.entries()) {
      r.rig.rotation = rings[i] ?? 0;
      const main = b.hardpoints.find((hp) => hp.slot.id === b.turrets[i]!.def.slot);
      let wrecked = r.barrels.length > 0 || (main?.weapon != null && main.integrity.hp <= 0);
      for (const g of r.barrels) {
        const dead = (b.hardpoints.find((hp) => hp.slot.id === g.slot)?.integrity.hp ?? 0) <= 0;
        wrecked &&= dead;
        retexture(g.img, dead ? `${g.key}_stub` : g.key);
        showHeat(g.heat, dead ? 0 : this.heat.get(g.slot));
        // Barrel recoil: snaps back, eases forward.
        g.recoil = Math.max(0, g.recoil - dt / 0.4);
        g.img.x = g.x - 5 * g.recoil * g.recoil;
        g.heat.x = g.img.x;
      }
      retexture(r.turret, wrecked ? `${r.key}_stub` : r.key);
    }
    for (const m of this.mounts) {
      const h = b.hardpoints[m.index]!;
      const dead = h.integrity.hp <= 0;
      // A ring mount turns with its rig.
      const angle = m.onRing ? 0 : (mounts[m.index] ?? h.angle);
      m.img.rotation = angle;
      retexture(m.img, dead ? `wpn_${m.weapon}_stub` : `wpn_${m.weapon}`);
      if (m.heat) {
        m.heat.rotation = angle;
        showHeat(m.heat, dead ? 0 : this.heat.get(h.slot.id));
      }
    }
  }

  /** `HullView.muzzle`: the tip of a ring gun's drawn barrel, at the sim's pose. */
  muzzle(b: BehemothState, slot: string): Muzzle | null {
    const h = b.hardpoints.find((hp) => hp.slot.id === slot);
    const ring = h && b.turrets.find((t) => t.def.id === h.slot.ring);
    if (!h || !ring) return null;
    const p = mountPosition(b, h);
    const angle = b.heading + ring.angle;
    const len = BH.barrelRoot + (h.weapon ? (TURRET_BARREL[h.weapon.id]?.w ?? BH.barrel.w) : BH.barrel.w);
    return { x: p.x + Math.cos(angle) * len, y: p.y + Math.sin(angle) * len, angle };
  }

  /**
   * `HullView.drawnMuzzle`: as last drawn (the interpolated hull, rings, and mounts). A ring gun's
   * muzzle is the tip of its drawn barrel; any other, its weapon's `muzzle`.
   */
  drawnMuzzle(b: BehemothState, slot: string): Muzzle | null {
    const i = b.hardpoints.findIndex((hp) => hp.slot.id === slot);
    const h = b.hardpoints[i];
    if (!h?.weapon || !this.drawn) return null;
    const { at, rings, mounts } = this.drawn;
    const posed: BehemothState = { ...b, x: at.x, y: at.y, heading: at.heading, turrets: b.turrets.map((t, j) => ({ ...t, angle: rings[j] ?? t.angle })) };
    const ph: HardpointState = { ...h, angle: mounts[i] ?? h.angle };
    const p = mountPosition(posed, ph);
    const angle = mountWorldAngle(posed, ph);
    const barrel = h.slot.ring !== undefined ? TURRET_BARREL[h.weapon.id] : undefined;
    const len = barrel ? BH.barrelRoot + barrel.w : h.weapon.muzzle;
    return { x: p.x + Math.cos(angle) * len, y: p.y + Math.sin(angle) * len, angle };
  }
}
