import Phaser from 'phaser';
import type { EnemyDef } from '../../content/enemies';
import { WEAPONS } from '../../content/weapons';
import { gunPivot, muzzleAt, telegraph } from '../../sim/enemies';
import { aloft, onHull, type Enemy, type EnemyGun, type Projectile } from '../../sim/entities';
import { shieldFacing, shieldUp } from '../../sim/sappers';
import { inTrench } from '../../sim/trenches';
import type { World } from '../../sim/world';
import { pose, type Interp } from '../interp';
import { JUMP_LOOK } from './jumpView';
import { drawsOf, firstDraw, type KindDraws } from './kindDraws';
import { lightPilot, lightQuality } from '../light/lightSwitch';
import { trainRide } from '../lit/heights/trains';
import { trench } from '../lit/heights/trenches';
import { apc, pdRide } from '../lit/heights/vehicles';
import { byNight, COVER_FADE, coveredShare, onFade, revealed } from '../reveal';
import { ENEMY_ART, INFANTRY, PD_MOUNT, type EnemyArt } from '../oldPictures/placeholder';
import { viewAngle, viewX, viewY } from '../../viewTransform';

/** Sprites for enemies and projectiles, kept in sync with sim entities by id. */

/** Units are drawn at depth 3, their turrets just over that; troops riding a train car or an APC go over both. */
const RIDER_DEPTH = 3.2;
/** A unit's generation bars go over every unit, so none is drawn over by its own turret or the next unit. */
const BARS_DEPTH = 3.25;
/** How far a unit's generation bars sit from the middle of its picture, up and to the left on screen, past half its longest side (px). */
const BARS_CLEAR = 3;

/** The picture of a unit's generation bars (SPEC §8.2a): one bar at Gen 2, two at Gen 3; none at Gen 1. */
export function genBarsKey(def: EnemyDef): string | null {
  return def.gen !== undefined && def.gen > 1 ? `gen_bars_${def.gen}` : null;
}
/** How dark a tall emplacement's shadow lies on the ground (`EnemyArt.tall`). */
const TALL_SHADOW_ALPHA = 0.5;
/** A boat (`EnemyArt.afloat`) is under way, with its bow wave and wake, at this speed or more (world units a second). */
const UNDER_WAY = 4;
/** How much of a boat shows under a bridge's deck: it is dimmed there, so it reads as under the span and not on the road. */
const UNDER_DECK = 0.45;
/** A boat's wake lies on the water just under the boat. */
const WAKE_DEPTH = 2.95;
/**
 * Where the light is not worked (quality off), troops standing in a trench are drawn in the ditch's
 * shade, multiplied by this: a picture lit once can't be lowered, and the light, where it is worked,
 * lowers them instead (`trench.troops`, `rideOf`) and throws the bank's shadow over them.
 */
const TRENCH_SHADE = 0x787884;

/**
 * Whether a unit is troops on foot standing on a rail cutting's floor (as `inTrench` asks of a
 * trench): where the light is not worked they are drawn in the trench's shade, down there; where it
 * is, the floor is low of itself and they stand on it with no ride.
 */
function onCuttingFloor(w: World, e: Enemy): boolean {
  return e.def.mobility === 'foot' && !e.ai.riding && e.ai.carrier === undefined && !onHull(e) && !aloft(e) && w.terrain.tileAt(e.x, e.y)?.mat === 'cutting';
}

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
 * `rides`; docs/features/12-light-pilot.md "A thing that rides"): troops riding an APC's deck or a train car's roof,
 * or lower, troops standing in a trench (`inTrench`: heads and weapons over its bank); and
 * what its kind says in place of that (`rides`, render/views/kindDraws.ts: a sapper team climbing
 * the hull's side or on its deck, a jump trooper in the air).
 */
function rideOf(e: Enemy, w: World, deck: boolean, kinds: readonly KindDraws[]): number {
  const on = deck ? apc.deck : e.ai.riding ? roofOf(e, w) : inTrench(w, e) ? trench.troops : 0;
  return firstDraw(kinds, 'rides')?.(e, w, on) ?? on;
}

class EnemyView {
  readonly body: Phaser.GameObjects.Image;
  /** Null for infantry, whose whole squad turns to face the target. */
  readonly turret: Phaser.GameObjects.Image | null;
  /** Aim telegraph: glows at the muzzle while the unit lines up a shot. */
  private readonly glint: Phaser.GameObjects.Image;
  /** Troops riding a train car: the sandbagged nest they're in, made the first time they're seen riding. */
  private nest: Phaser.GameObjects.Image | null = null;
  /** A unit above Gen 1: its generation's bars (`genBarsKey`), made only for one, and made again if its generation is set after the view (`toGen`). */
  private bars: Phaser.GameObjects.Image | null = null;
  /** A unit drawn by a look of its own (jump troops, by their height): its kind's `looks` (render/views/kindDraws.ts), kept as the view is made. */
  private readonly looks: KindDraws['looks'];
  /** A unit that leaves the ground (jump troops): its shadow (its own silhouette, made by its kind's `made`), which it rises off in the air. Shown only where the light is not worked (at off): the light throws the figure's own. */
  private readonly shadow: Phaser.GameObjects.Image | null;
  /** A tall emplacement (`EnemyArt.tall`): the pylon its turret stands on, and its long shadow. */
  private readonly column: Phaser.GameObjects.Image | null;
  private readonly tallShadow: Phaser.GameObjects.Image | null;
  /** A boat's wake (`EnemyArt.afloat`), behind its stern, shown while it is under way. */
  private readonly wake: Phaser.GameObjects.Image | null;
  /** Its point-defense mount (`EnemyArt.pd`), turned to where the gun last laid. */
  private readonly pd: Phaser.GameObjects.Image | null;
  /** The tip of its point-defense gun as last drawn (sim coordinates), where its laser's line starts. */
  pdMuzzle: { x: number; y: number } | null = null;
  /** Extra turrets (SPEC §7 siege tank), each with its own glint, in `def.turrets` order. */
  private readonly extra: { img: Phaser.GameObjects.Image; glint: Phaser.GameObjects.Image }[];
  /** Last sim heading, so the wreck can be oriented after the entity is gone. */
  heading: number;
  /** The angle a kind that turns its turret by its own rule keeps for it (`turns`, render/views/kindDraws.ts: a mobile radar's dish), sim radians: the view turns it, the sim has no aim for it. */
  private turretAngle: number;
  private lastHp: number;
  private flash = 0;
  /** Seconds this view has run, for a charging bomb truck's strobe. */
  private clock = 0;
  /** World units walked, for a walker's leg frames and a boat's wake. */
  private walked = 0;
  /** 0 = hidden, 1 = fully visible: for a unit cover hid it fades between the two by its own times, for one on the fade (by night, what a squall hid) it is the unit's share (render/reveal.ts). */
  private visibility: number;
  private wasHidden: boolean;

  constructor(scene: Phaser.Scene, e: Enemy) {
    const art = ENEMY_ART[e.def.id];
    const kinds = drawsOf(e.def);
    this.body = scene.add.image(0, 0, art.body).setDepth(3);
    this.shadow = firstDraw(kinds, 'made')?.(scene, art, this.body) ?? null;
    this.looks = firstDraw(kinds, 'looks');
    this.turret = art.turret ? scene.add.image(0, 0, art.turret.key).setOrigin(art.turret.pivotX / art.turret.w, 0.5).setDepth(3.1) : null;
    const tall = tallOf(art);
    this.column = tall ? scene.add.image(0, 0, tall.column).setOrigin(0.5, 1).setDepth(3.05) : null;
    this.tallShadow = tall ? scene.add.image(0, 0, tall.shadow).setDepth(2.95).setAlpha(TALL_SHADOW_ALPHA) : null;
    if (tall && this.tallShadow) this.tallShadow.setOrigin(tall.foot / this.tallShadow.width, tall.foot / this.tallShadow.height);
    this.wake = art.afloat ? scene.add.image(0, 0, art.afloat.wake[0]!).setOrigin(1, 0.5).setDepth(WAKE_DEPTH).setVisible(false) : null;
    this.glint = scene.add.image(0, 0, 'glint').setDepth(6.5).setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
    this.pd = art.pd && e.def.pointDefense ? scene.add.image(0, 0, art.pd.key ?? 'pd_mount').setOrigin((PD_MOUNT.pivotX + 0.5) / PD_MOUNT.w, 0.5).setDepth(3.12) : null;
    // Under the light, a point-defense mount stands on whatever carries it, and a unit that never moves is worked once and kept (render/light/pilot.ts).
    if (this.pd) lightPilot()?.rides(this.pd, pdRide[e.def.id as keyof typeof pdRide] ?? 0);
    if (e.def.maxSpeed === 0) lightPilot()?.still(this.body, false);
    this.extra = (art.extra ?? []).map((t) => ({
      img: scene.add.image(0, 0, t.key).setOrigin(t.pivotX / t.w, 0.5).setDepth(3.05),
      glint: scene.add.image(0, 0, 'glint').setDepth(6.5).setBlendMode(Phaser.BlendModes.ADD).setVisible(false),
    }));
    // A boat passes under a bridge's deck: it and all it carries stand on the water, never on the deck over it.
    if (art.afloat) for (const o of [this.body, this.turret, this.wake, this.pd, ...this.extra.map((t) => t.img)]) if (o) lightPilot()?.afloat(o);
    this.heading = e.heading;
    this.turretAngle = e.heading;
    this.lastHp = e.hp;
    this.visibility = e.hidden ? 0 : 1;
    this.wasHidden = e.hidden;
  }

  update(e: Enemy, w: World, ip: Interp, dt: number): void {
    const kinds = drawsOf(e.def);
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
    // A boat under way has a bow wave and a wake behind its stern, its foam churning as it goes; at rest, neither.
    // Under a bridge's deck (a tile with something under it) it is dimmed.
    const afloat = ENEMY_ART[e.def.id].afloat;
    const speed = afloat ? Math.hypot(e.vx, e.vy) : 0;
    const underWay = speed >= UNDER_WAY;
    const shade = afloat && w.terrain.tileAt(e.x, e.y)?.under !== undefined ? UNDER_DECK : 1;
    if (afloat) {
      this.walked += speed * dt;
      this.body.setTexture(underWay ? afloat.way : ENEMY_ART[e.def.id].body);
      const [sx, sy] = [at.x - Math.cos(at.heading) * afloat.stern, at.y - Math.sin(at.heading) * afloat.stern];
      this.wake!.setTexture(afloat.wake[Math.floor(this.walked / afloat.stride) % afloat.wake.length]!)
        .setPosition(viewX(sx, sy), viewY(sx))
        .setRotation(viewAngle(at.heading));
    }
    const lid = ENEMY_ART[e.def.id].lid;
    // A masked unit is drawn as what it pretends to be, its guns out of sight, until its cover comes off (its kind's `covers`).
    const covered = firstDraw(kinds, 'covers')?.(e, this.body) ?? false;
    // An APC unloading has its ramp down (SPEC §7.10).
    const ramp = ENEMY_ART[e.def.id].ramp;
    if (ramp) this.body.setTexture(e.ai.apc?.phase === 'drop' ? ramp : ENEMY_ART[e.def.id].body);
    // Troops on a train car's roof are drawn over it and its turrets, in a sandbagged nest that
    // turns with the car. Down off it, the nest stays behind (gone).
    // Troops riding an APC's deck are drawn over it the same way, with no nest.
    const deck = e.ai.carrier !== undefined;
    this.body.setDepth(e.ai.riding || deck ? RIDER_DEPTH : 3);
    const ride = rideOf(e, w, deck, kinds);
    lightPilot()?.rides(this.body, ride);
    const bars = genBarsKey(e.def);
    if (bars !== (this.bars?.texture.key ?? null)) {
      this.bars?.destroy();
      this.bars = bars ? this.body.scene.add.image(0, 0, bars).setDepth(BARS_DEPTH) : null;
    }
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
      const shut = (e.ai.trapdoor?.lid ?? 'shut') === 'shut';
      this.body.setTexture(shut ? lid.shut : lid.open).setPosition(x, y).setRotation(shut ? 0 : viewAngle(at.turret));
    } else if (this.turret) {
      this.body.setPosition(x, y).setRotation(viewAngle(at.heading));
      // A tall emplacement's turret stands on its pylon, up the screen, its shadow thrown down and to the right.
      const lift = tallOf(ENEMY_ART[e.def.id])?.lift ?? 0;
      this.turret.setPosition(x, y - lift).setRotation(viewAngle(at.turret));
      this.column?.setPosition(x, y);
      this.tallShadow?.setPosition(x, y);
      // A turret its kind turns by its own rule (a radar's dish).
      const turns = firstDraw(kinds, 'turns');
      if (turns) this.turretAngle = turns(this.turret, this.turretAngle, e, w, at, dt);
    } else if (this.looks) {
      // Drawn by its kind's own look (a jump trooper, by its height).
      this.looks(this.body, this.shadow, e, at, x, y, this.clock, deck, RIDER_DEPTH);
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
      // A squad drawn by its kind's own look (a sapper team, by what it's doing).
      const squadLook = firstDraw(kinds, 'squad');
      if (squadLook) squadLook(this.body, e, left, this.clock, x, y, facing);
      else this.body.setTexture(`${squad.prefix}${left}`).setPosition(x, y).setRotation(viewAngle(facing));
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
    // Its generation's bars beside it, clear of its picture whichever way it faces, at the height it rides.
    if (this.bars) {
      const off = Math.round(Math.max(this.body.width, this.body.height) * 0.36) + BARS_CLEAR;
      this.bars.setPosition(this.body.x - off, this.body.y - off);
      lightPilot()?.rides(this.bars, ride);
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
    // Under a standing overpass's deck the sim hides it, and the deck's picture, drawn over it, covers it: its own
    // pictures go on as they went in (never faded out at the deck's edge), and coming out is no spotting.
    const underDeck = !!e.ai.deck;
    // Being hit flashes white, and so does being spotted out of cover (what the dark or a squall hid fades in, with no snap of white).
    if (e.hp < this.lastHp || (!eased && this.wasHidden && !e.hidden)) this.flash = 0.06;
    this.lastHp = e.hp;
    if (!underDeck) this.wasHidden = e.hidden;
    this.flash = Math.max(0, this.flash - dt);
    this.clock += dt;
    // A bomb truck on its run strobes white like a Behemoth on its reactor fuse (SPEC §7.4), faster
    // in the last stretch (its kind's `strobes`).
    // A train's vehicle abandoned behind a wreck strobes the same way while its scuttling charge counts down (SPEC §7.3).
    const strobe = (kinds.some((k) => k.strobes?.(e)) || !!e.train) && !!e.ai.charging && Math.floor(this.clock * (e.ai.bomb?.close ? 20 : 8)) % 2 === 0;
    // Concealed units melt into the trees, and pop out quickly when spotted; by night, and out of a squall, they come and go with their share.
    const fade = e.hidden ? -dt / COVER_FADE.out : dt / COVER_FADE.in;
    this.visibility = eased ? coveredShare(e) : underDeck ? this.visibility : Phaser.Math.Clamp(this.visibility + fade, 0, 1);
    const shaded = lightQuality() === 'off' && (inTrench(w, e) || onCuttingFloor(w, e));
    // The bars go with it (and are hidden with its guns while a masked unit is drawn as what it pretends to be).
    for (const img of [this.body, ...(this.turret ? [this.turret] : []), ...(this.column ? [this.column] : []), ...(this.pd ? [this.pd] : []), ...this.extra.map((v) => v.img), ...(this.bars ? [this.bars] : [])]) {
      if (this.flash > 0 || strobe) img.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
      else if (shaded) img.setTint(TRENCH_SHADE).setTintMode(Phaser.TintModes.MULTIPLY);
      else img.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
      img.setAlpha(this.visibility * shade).setVisible(this.visibility > 0 && !buried && !(covered && img !== this.body));
    }
    this.wake?.setAlpha(this.visibility * shade).setVisible(underWay && this.visibility > 0 && !buried);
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
    this.bars?.destroy();
    this.shadow?.destroy();
    this.column?.destroy();
    this.tallShadow?.destroy();
    this.turret?.destroy();
    this.pd?.destroy();
    this.wake?.destroy();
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
