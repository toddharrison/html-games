import Phaser from 'phaser';
import { WEAPONS } from '../../content/weapons';
import { gunPivot, muzzleAt, telegraph } from '../../sim/enemies';
import { aloft, altitude, type Enemy, type EnemyGun, type Projectile } from '../../sim/entities';
import { masked } from '../../sim/mask';
import { clamp } from '../../sim/math';
import { shieldFacing, shieldUp } from '../../sim/sappers';
import type { World } from '../../sim/world';
import { pose, type Interp } from '../interp';
import { JUMP_LOOK, jumpLook } from './jumpView';
import { lightPilot, lightQuality } from '../light/lightSwitch';
import { jumpTrooper } from '../lit/heights/troops';
import { trainRide } from '../lit/heights/trains';
import { apc, pdRide } from '../lit/heights/vehicles';
import { dishTurn } from './radarView';
import { byNight, COVER_FADE, onFade, revealed } from '../reveal';
import { boarderRide, sapperLook } from './sapperView';
import { ENEMY_ART, INFANTRY, JUMP_TROOPER, PD_MOUNT, type EnemyArt } from '../oldPictures/placeholder';
import { viewAngle, viewX, viewY } from '../../viewTransform';

/** Sprites for enemies and projectiles, kept in sync with sim entities by id. */

/** Units are drawn at depth 3, their turrets just over that; troops riding a train car or an APC go over both. */
const RIDER_DEPTH = 3.2;
/** How dark a tall emplacement's shadow lies on the ground (`EnemyArt.tall`). */
const TALL_SHADOW_ALPHA = 0.5;

/**
 * How a tall emplacement is stood up the screen (`EnemyArt.tall`). With the lit pictures in (every
 * quality since stage 3; `lightPilot()`) it isn't: the tower is drawn from straight above, its head
 * on its base, with no column and no painted shadow (the light throws its shadow at full and low;
 * at off the picture lit once shades it), so this is undefined.
 */
const tallOf = (art: EnemyArt): EnemyArt['tall'] => (lightPilot() ? undefined : art.tall);

/** How high the roof is that troops riding a train stand on: that of the car whose riders they are (0 if it is not found). */
function roofOf(e: Enemy, w: World): number {
  const car = w.train?.vehicles.find((v) => v.riders?.includes(e.id))?.car.id;
  return (trainRide as Readonly<Record<string, number>>)[car ?? ''] ?? 0;
}

/**
 * Under the light pilot, how much higher than its picture says a unit stands (render/light/pilot.ts
 * `rides`; docs/features/12-light-pilot.md "A thing that rides"): troops riding an APC's deck or a train car's roof; a
 * sapper team climbing the hull's side or on its deck, by the hull it is on (`boarderRide`); a jump
 * trooper in the air, whose picture stands at the top of a leap, lowered by how far short of it he is.
 */
function rideOf(e: Enemy, w: World, deck: boolean): number {
  const on = deck ? apc.deck : e.ai.riding ? roofOf(e, w) : 0;
  if (e.def.sappers) return boarderRide(e.ai.sap, w.behemoth.chassis.id) ?? on;
  if (e.def.jump && aloft(e)) return on + jumpTrooper.air * (clamp(altitude(e), 0, 1) - 1);
  return on;
}

class EnemyView {
  readonly body: Phaser.GameObjects.Image;
  /** Null for infantry, whose whole squad turns to face the target. */
  readonly turret: Phaser.GameObjects.Image | null;
  /** Aim telegraph: glows at the muzzle while the unit lines up a shot. */
  private readonly glint: Phaser.GameObjects.Image;
  /** Troops riding a train car: the sandbagged nest they're in, made the first time they're seen riding. */
  private nest: Phaser.GameObjects.Image | null = null;
  /** Jump troops: drawn by their height (`jumpLook`). */
  private readonly jumps: boolean;
  /** A unit that leaves the ground (jump troops): its shadow (its own silhouette), which it rises off in the air. Shown only where the light is not worked (at off): the light throws the figure's own. */
  private readonly shadow: Phaser.GameObjects.Image | null;
  /** A tall emplacement (`EnemyArt.tall`): the pylon its turret stands on, and its long shadow. */
  private readonly column: Phaser.GameObjects.Image | null;
  private readonly tallShadow: Phaser.GameObjects.Image | null;
  /** Its point-defense mount (`EnemyArt.pd`), turned to where the gun last laid. */
  private readonly pd: Phaser.GameObjects.Image | null;
  /** The tip of its point-defense gun as last drawn (sim coordinates), where its laser's line starts. */
  pdMuzzle: { x: number; y: number } | null = null;
  /** Extra turrets (SPEC §7 siege tank), each with its own glint, in `def.turrets` order. */
  private readonly extra: { img: Phaser.GameObjects.Image; glint: Phaser.GameObjects.Image }[];
  /** Last sim heading, so the wreck can be oriented after the entity is gone. */
  heading: number;
  /** A mobile radar's dish (sim radians): the view turns it, the sim has no aim for it (render/views/radarView.ts). */
  private dish: number;
  private lastHp: number;
  private flash = 0;
  /** Seconds this view has run, for a charging bomb truck's strobe. */
  private clock = 0;
  /** World units walked, for a walker's leg frames. */
  private walked = 0;
  /** 0 = hidden, 1 = fully visible: for a unit cover hid it fades between the two by its own times, for one on the fade (by night, what a squall hid) it is the unit's share (render/reveal.ts). */
  private visibility: number;
  private wasHidden: boolean;

  constructor(scene: Phaser.Scene, e: Enemy) {
    const art = ENEMY_ART[e.def.id];
    this.body = scene.add.image(0, 0, art.body).setDepth(3);
    // A jump trooper turns about its body, not the middle of a frame with room for its jets' flames.
    if (e.def.jump) this.body.setOrigin(JUMP_TROOPER.cx / JUMP_TROOPER.w, 0.5);
    this.jumps = !!e.def.jump;
    this.shadow = e.def.jump ? scene.add.image(0, 0, art.body).setOrigin(this.body.originX, 0.5).setTint(0x000000).setTintMode(Phaser.TintModes.FILL) : null;
    this.turret = art.turret ? scene.add.image(0, 0, art.turret.key).setOrigin(art.turret.pivotX / art.turret.w, 0.5).setDepth(3.1) : null;
    const tall = tallOf(art);
    this.column = tall ? scene.add.image(0, 0, tall.column).setOrigin(0.5, 1).setDepth(3.05) : null;
    this.tallShadow = tall ? scene.add.image(0, 0, tall.shadow).setDepth(2.95).setAlpha(TALL_SHADOW_ALPHA) : null;
    if (tall && this.tallShadow) this.tallShadow.setOrigin(tall.foot / this.tallShadow.width, tall.foot / this.tallShadow.height);
    this.glint = scene.add.image(0, 0, 'glint').setDepth(6.5).setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
    this.pd = art.pd && e.def.pointDefense ? scene.add.image(0, 0, art.pd.key ?? 'pd_mount').setOrigin((PD_MOUNT.pivotX + 0.5) / PD_MOUNT.w, 0.5).setDepth(3.12) : null;
    // Under the light, a point-defense mount stands on whatever carries it, and a unit that never moves is worked once and kept (render/light/pilot.ts).
    if (this.pd) lightPilot()?.rides(this.pd, pdRide[e.def.id as keyof typeof pdRide] ?? 0);
    if (e.def.maxSpeed === 0) lightPilot()?.still(this.body, false);
    this.extra = (art.extra ?? []).map((t) => ({
      img: scene.add.image(0, 0, t.key).setOrigin(t.pivotX / t.w, 0.5).setDepth(3.05),
      glint: scene.add.image(0, 0, 'glint').setDepth(6.5).setBlendMode(Phaser.BlendModes.ADD).setVisible(false),
    }));
    this.heading = e.heading;
    this.dish = e.heading;
    this.lastHp = e.hp;
    this.visibility = e.hidden ? 0 : 1;
    this.wasHidden = e.hidden;
  }

  update(e: Enemy, w: World, ip: Interp, dt: number): void {
    const at = pose(ip, e, e.turret);
    // How much of it is drawn (render/reveal.ts): on the fade (by night, what a squall hid) eased, else as the sim says. What goes with it (its nest, its glints) follows it.
    const shown = revealed(e);
    const eased = onFade(e);
    // A train's vehicle in a tunnel is under the ground: by day and in a storm gone at once, by night gone with its share.
    const buried = !!e.ai.under && !byNight(w);
    // A warning is never taken away: a unit the sim hides while it lines up a shot (a rider on a hidden carrier) shows its glint whole, as before; one coming into sight brings its glint up with it.
    const tell = e.hidden ? 1 : shown;
    const x = viewX(at.x, at.y);
    const y = viewY(at.x);
    this.heading = e.heading;
    // Legs step through their frames as it walks, and hold their pose when it stops.
    const gait = ENEMY_ART[e.def.id].gait;
    if (gait) {
      this.walked += Math.hypot(e.vx, e.vy) * dt;
      this.body.setTexture(gait.frames[Math.floor(this.walked / gait.stride) % gait.frames.length]!);
    }
    const lid = ENEMY_ART[e.def.id].lid;
    // A masked unit is drawn as what it pretends to be, its guns out of sight, until its cover comes off.
    const mask = ENEMY_ART[e.def.id].masked;
    const covered = !!mask && masked(e);
    if (mask) this.body.setTexture(covered ? mask : ENEMY_ART[e.def.id].body);
    // An APC unloading has its ramp down (SPEC §7.10).
    const ramp = ENEMY_ART[e.def.id].ramp;
    if (ramp) this.body.setTexture(e.ai.apc?.phase === 'drop' ? ramp : ENEMY_ART[e.def.id].body);
    // Troops on a train car's roof are drawn over it and its turrets, in a sandbagged nest that
    // turns with the car. Down off it, the nest stays behind (gone).
    // Troops riding an APC's deck are drawn over it the same way, with no nest.
    const deck = e.ai.carrier !== undefined;
    this.body.setDepth(e.ai.riding || deck ? RIDER_DEPTH : 3);
    lightPilot()?.rides(this.body, rideOf(e, w, deck));
    if (e.ai.riding) {
      this.nest ??= this.body.scene.add.image(0, 0, 'rider_nest').setDepth(RIDER_DEPTH - 0.05);
      this.nest.setPosition(x, y).setRotation(viewAngle(at.heading)).setAlpha(shown).setVisible(!buried && shown > 0);
      lightPilot()?.rides(this.nest, roofOf(e, w));
    } else if (this.nest) {
      this.nest.destroy();
      this.nest = null;
    }
    if (lid) {
      // A trapdoor: the lid while it's down, the open pit (turned to its target) while it's up.
      const shut = (e.ai.lid ?? 'shut') === 'shut';
      this.body.setTexture(shut ? lid.shut : lid.open).setPosition(x, y).setRotation(shut ? 0 : viewAngle(at.turret));
    } else if (this.turret) {
      this.body.setPosition(x, y).setRotation(viewAngle(at.heading));
      // A tall emplacement's turret stands on its pylon, up the screen, its shadow thrown down and to the right.
      const lift = tallOf(ENEMY_ART[e.def.id])?.lift ?? 0;
      this.turret.setPosition(x, y - lift).setRotation(viewAngle(at.turret));
      this.column?.setPosition(x, y);
      this.tallShadow?.setPosition(x, y);
      if (e.def.radar) {
        // A radar's dish (SPEC §7.8): on the hull while it tracks, sweeping round otherwise; still while it's stunned.
        const b = w.behemoth;
        this.dish = dishTurn(this.dish, e.ai.track ? Math.atan2(b.y - at.y, b.x - at.x) : null, e.stunned ? 0 : dt);
        this.turret.setRotation(viewAngle(this.dish));
      }
    } else if (this.jumps) {
      // A jump trooper (SPEC §7.7), drawn by its height: in the air its shadow falls away from it, its
      // jets flare, and it grows a little to the top of the leap; it faces the way it leaps, and on the
      // ground the way its launcher points.
      const up = aloft(e);
      const look = jumpLook(up, altitude(e), this.clock);
      this.body.setTexture(look.key).setScale(look.scale).setDepth(deck ? RIDER_DEPTH : look.depth).setPosition(x, y).setRotation(viewAngle(up ? at.heading : at.turret));
      this.shadow
        ?.setPosition(Math.round(x + look.shadow.x), Math.round(y + look.shadow.y))
        .setRotation(this.body.rotation)
        .setScale(look.shadow.scale)
        .setDepth(look.shadow.depth);
    } else if (e.def.mobility !== 'foot') {
      // An unarmed vehicle (convoy): just the hull; a lamp on it blinks (the command jeep's mast), but not while it's stunned.
      const blink = ENEMY_ART[e.def.id].blink;
      if (blink) this.body.setTexture(!e.stunned && (w.time + e.id * 0.13) % blink.period < blink.period * blink.on ? blink.lit : ENEMY_ART[e.def.id].body);
      this.body.setPosition(x, y).setRotation(viewAngle(at.heading));
    } else {
      // A squad thins out as it takes casualties.
      const squad = ENEMY_ART[e.def.id].squad ?? { prefix: 'inf_', soldiers: INFANTRY.soldiers };
      const left = Math.max(1, Math.ceil((e.hp / e.def.hp) * squad.soldiers));
      // A sapper team with its shield up turns it to the hull, wherever it runs (SPEC §7.5).
      const facing = shieldUp(e) ? shieldFacing(w, e) : squad.faceCourse ? at.heading : at.turret;
      if (e.def.sappers) {
        // A sapper team: drawn by what it's doing, on the ground or on the hull (SPEC §7.5).
        const look = sapperLook(e.ai.sap, left, this.clock, e.def.sappers.climb);
        this.body.setTexture(look.key).setOrigin(look.originX, 0.5).setDepth(look.depth).setPosition(x, y).setRotation(viewAngle(facing + look.turn));
      } else this.body.setTexture(`${squad.prefix}${left}`).setPosition(x, y).setRotation(viewAngle(facing));
    }
    const pd = ENEMY_ART[e.def.id].pd;
    if (this.pd && pd) {
      const px = at.x + Math.cos(at.heading) * pd.x;
      const py = at.y + Math.sin(at.heading) * pd.x;
      const aim = e.ai.pdAim ?? at.heading;
      this.pd.setPosition(viewX(px, py), viewY(px)).setRotation(viewAngle(aim));
      const muzzle = WEAPONS[e.def.pointDefense!].muzzle;
      this.pdMuzzle = { x: px + Math.cos(aim) * muzzle, y: py + Math.sin(aim) * muzzle };
    }
    // Telegraph: the glint grows and brightens as the shot approaches.
    showGlint(this.glint, e, e.def.aimTime, at.x, at.y, at.turret, tell, tallOf(ENEMY_ART[e.def.id])?.lift);
    // Extra turrets ride the hull at their pivots (their angles aren't interpolated).
    e.guns.forEach((g, i) => {
      const v = this.extra[i];
      if (!v) return;
      const p = gunPivot(at, g.def.pivot);
      v.img.setPosition(viewX(p.x, p.y), viewY(p.x)).setRotation(viewAngle(g.turret));
      showGlint(v.glint, g, g.def.aimTime, p.x, p.y, g.turret, tell);
    });
    // Being hit flashes white, and so does being spotted out of cover (what the dark or a squall hid fades in, with no snap of white).
    if (e.hp < this.lastHp || (!eased && this.wasHidden && !e.hidden)) this.flash = 0.06;
    this.lastHp = e.hp;
    this.wasHidden = e.hidden;
    this.flash = Math.max(0, this.flash - dt);
    this.clock += dt;
    // A bomb truck on its run strobes white like a Behemoth on its reactor fuse (SPEC §7.4), faster
    // in the last stretch.
    // A train's vehicle abandoned behind a wreck strobes the same way while its scuttling charge counts down (SPEC §7.3).
    const strobe = (!!e.def.bomb || !!e.train) && !!e.ai.charging && Math.floor(this.clock * (e.ai.close ? 20 : 8)) % 2 === 0;
    // Concealed units melt into the trees, and pop out quickly when spotted; by night, and out of a squall, they come and go with their share.
    const fade = e.hidden ? -dt / COVER_FADE.out : dt / COVER_FADE.in;
    this.visibility = eased ? shown : Phaser.Math.Clamp(this.visibility + fade, 0, 1);
    for (const img of [this.body, ...(this.turret ? [this.turret] : []), ...(this.column ? [this.column] : []), ...(this.pd ? [this.pd] : []), ...this.extra.map((v) => v.img)]) {
      if (this.flash > 0 || strobe) img.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
      else img.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
      img.setAlpha(this.visibility).setVisible(this.visibility > 0 && !buried && !(covered && img !== this.body));
    }
    this.shadow?.setAlpha(JUMP_LOOK.shadow.alpha * this.visibility).setVisible(this.visibility > 0 && !buried && lightQuality() === 'off');
    this.tallShadow?.setAlpha(TALL_SHADOW_ALPHA * this.visibility).setVisible(this.visibility > 0);
    if (e.ai.under) {
      this.glint.setVisible(false);
      for (const v of this.extra) v.glint.setVisible(false);
    }
  }

  destroy(): void {
    this.body.destroy();
    this.nest?.destroy();
    this.shadow?.destroy();
    this.column?.destroy();
    this.tallShadow?.destroy();
    this.turret?.destroy();
    this.pd?.destroy();
    this.glint.destroy();
    for (const v of this.extra) {
      v.img.destroy();
      v.glint.destroy();
    }
  }
}

/**
 * A gun's telegraph at the muzzle its next round leaves from (`telegraph`): grows and brightens as
 * the shot approaches; hidden otherwise. A gun of several barrels (the twin siege tank's) shows it at
 * each barrel in turn, before each round, at `shown` of its strength: a unit coming into sight
 * brings it up with it (render/reveal.ts; its first is small), but a unit the sim hides while it
 * lines up a shot shows it whole, as before.
 */
function showGlint(glint: Phaser.GameObjects.Image, g: EnemyGun, aimTime: number, x: number, y: number, turret: number, shown: number, lift = 0): void {
  const t = telegraph(g, aimTime);
  if (!t || !g.weapon || shown <= 0) {
    glint.setVisible(false);
    return;
  }
  const m = muzzleAt({ x, y }, turret, g.weapon, t.barrel);
  glint
    .setPosition(viewX(m.x, m.y), viewY(m.x) - lift)
    .setScale(t.progress < 0.5 ? 1 : 2)
    .setAlpha((0.5 + 0.5 * t.progress) * shown)
    .setVisible(true);
}

function roundTexture(p: Projectile): string {
  // An armor-piercing round from a main gun reads as a shell, not a bullet; canister pellets are bullets.
  if (p.weapon.id === 'rifle') return 'rifleRound';
  if (p.kind === 'bullet') return p.weapon.size === 'L' && !(p.weapon.projectile.kind === 'bullet' && p.weapon.projectile.pellets) ? 'shell' : 'bullet';
  if (p.kind === 'missile') return p.owner === 'enemy' ? 'emissile' : p.weapon.projectile.kind === 'missile' && p.weapon.projectile.swarm ? 'swarmMissile' : 'missile';
  if (p.kind === 'shell' && p.weapon.projectile.kind === 'shell' && p.weapon.projectile.pool) return 'plasma';
  if (p.kind === 'shell' && p.weapon.projectile.kind === 'shell' && p.weapon.projectile.look) return p.weapon.projectile.look;
  return p.owner === 'player' ? 'shell' : 'eshell';
}

export class UnitViews {
  private readonly enemies = new Map<number, EnemyView>();
  private readonly shells = new Map<number, Phaser.GameObjects.Image>();
  private readonly decals: { img: Phaser.GameObjects.Image; simX: number }[] = [];

  constructor(private readonly scene: Phaser.Scene) {}

  /** Where unit `id`'s point-defense gun was last drawn (null: none, or not drawn). */
  pdMuzzle(id: number): { x: number; y: number } | null {
    return this.enemies.get(id)?.pdMuzzle ?? null;
  }

  /** @param cullBehind sim x behind which decals are dropped. */
  update(w: World, ip: Interp, dt: number, cullBehind: number): void {
    const liveE = new Set<number>();
    for (const e of w.enemies) {
      if (!e.alive) continue;
      liveE.add(e.id);
      let v = this.enemies.get(e.id);
      if (!v) {
        v = new EnemyView(this.scene, e);
        this.enemies.set(e.id, v);
      }
      v.update(e, w, ip, dt);
    }
    for (const [id, v] of this.enemies) {
      if (!liveE.has(id)) {
        v.destroy();
        this.enemies.delete(id);
      }
    }

    const liveP = new Set<number>();
    for (const p of w.projectiles) {
      if (!p.alive) continue;
      liveP.add(p.id);
      let img = this.shells.get(p.id);
      if (!img) {
        img = this.scene.add.image(0, 0, roundTexture(p)).setDepth(6);
        this.shells.set(p.id, img);
      }
      const at = pose(ip, p);
      img.setPosition(viewX(at.x, at.y), viewY(at.x)).setRotation(viewAngle(Math.atan2(p.vy, p.vx)));
      // Lobbed shells swell toward the top of their arc, so they read as flying over things.
      const spec = p.weapon.projectile;
      if (spec.kind === 'shell' && spec.lobbed) img.setScale(1 + 1.2 * Math.sin(Math.PI * Math.min(1, p.traveled / Math.max(1, p.fuse))));
    }
    for (const [id, img] of this.shells) {
      if (!liveP.has(id)) {
        img.destroy();
        this.shells.delete(id);
      }
    }

    // Wrecks and scorch marks scroll away and are dropped once well off-screen.
    for (let i = this.decals.length - 1; i >= 0; i--) {
      const d = this.decals[i]!;
      if (d.simX < cullBehind) {
        d.img.destroy();
        this.decals.splice(i, 1);
      }
    }
  }

  /** Ground decal at a sim position; `heading` is a sim angle. */
  addDecal(key: string, x: number, y: number, heading: number, depth: number, scale = 1): void {
    const img = this.scene.add.image(viewX(x, y), viewY(x), key).setRotation(viewAngle(heading)).setDepth(depth).setScale(scale);
    // A wreck never moves: under the light it is worked once and kept.
    lightPilot()?.still(img, false);
    this.decals.push({ img, simX: x });
  }

  /** Sim heading of an enemy whose view still exists (for orienting its wreck). */
  enemyHeading(id: number): number {
    return this.enemies.get(id)?.heading ?? 0;
  }
}
