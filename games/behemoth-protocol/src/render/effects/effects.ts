import Phaser from 'phaser';
import type { FlameLayer } from './flameLayer';
import type { BattleLights } from '../light/lights';
import { underLight } from '../light/order';
import { lightPilot, litSky } from '../light/lightSwitch';
import { hex, PAL } from '../palette';
import type { StatusEmitter } from './statusFx';
import { viewAngle, viewX, viewY } from '../../viewTransform';

/**
 * Chunky particle effects: explosions, muzzle flashes, debris, dust, smoke. Render-only.
 * Public methods take sim coordinates and map them to the view. Anything that burns (a fireball,
 * a blast's flash of flame, a burning part) goes to the flame layer (`flameLayer.ts`), so all fire
 * in the game is the same stuff; particles are for what flies: sparks, debris, dust, embers.
 */

type Emitter = Phaser.GameObjects.Particles.ParticleEmitter;

const FIRE_RAMP = [0xffffff, 0xfff0b0, 0xffb347, 0xe0602a, 0x8a2e1c, 0x2a2220];
/** The same steps in the blue flame's colours (`HOT_RAMP`, flameField.ts): a Scorcher's fuel going up. */
const HOT_FIRE_RAMP = [0xffffff, 0xeafcff, 0x52b8ff, 0x2060dc, 0x14205e, 0x2a2220];

/**
 * The EMP pulse's look (`empRing`): milliseconds for the front to cross its reach, and for the
 * wash and the glowing edge to fade after it; forks of ground lightning; and the depth of what
 * lies on the ground (over decals and pools, under the units).
 */
const EMP_FX = { sweep: 420, linger: 800, forks: 10, groundDepth: 2.2 };

/**
 * The BFR's blast (`bfrBlast`): milliseconds for the ring to cross the ground to the blast's edge,
 * and for the smoke column to be fed (it then stands while its puffs, up to `columnLife`, fade).
 */
const BFR_FX = { sweep: 520, feed: 3200, columnLife: 6500 };

/** A boat going down (`sink`): how long it takes, how small it is when gone, the bubbles over it, and its depth (a wreck's). */
const SINK = { ms: 1400, scale: 0.7, bubbles: 3, depth: 2 };

/**
 * The Monolith's self-destruct (`monolithBlast`; SPEC §4.4): far bigger than anything else in the
 * game, the reactor's detonation included (its flash 250 ms, its shake 900 ms at 14 px).
 * - `flash`, `shakeMs`, `shakePx`: the camera's white flash and shake when the prow is in the frame;
 *   `felt*` when it isn't (nothing to see, but the ground still jumps).
 * - Rows of blasts across the whole prow, from its middle out to both edges: `across` in a row,
 *   each row this far back from the prow line (world units, `rows`), `step` ms from one blast to
 *   the next out from the middle, `rowGap` ms from one row to the next.
 * - `reach`: the shockwave's radius (world units) from the prow's middle, past both edges of the widest field.
 * - `feed`: ms the wall of black smoke over the wreck is fed.
 */
export const MONOLITH_BLAST = {
  flash: 600,
  shakeMs: 1800,
  shakePx: 20,
  feltFlash: 400,
  feltShakeMs: 1300,
  feltShakePx: 10,
  across: 9,
  rows: [6, 40, 85],
  step: 70,
  rowGap: 240,
  reach: 320,
  feed: 4200,
};

export class Effects implements StatusEmitter {
  private readonly fire: Emitter;
  /** The burning fragments of a blue fireball (`fireball`'s `hot`). */
  private readonly hotFire: Emitter;
  private readonly smoke: Emitter;
  private readonly debris: Emitter;
  private readonly sparkBurst: Emitter;
  private readonly dust: Emitter;
  private readonly leaves: Emitter;
  private readonly trail: Emitter;
  private readonly spray: Emitter;
  private readonly plasma: Emitter;
  private readonly blackSmoke: Emitter;
  private readonly embers: Emitter;
  private readonly arcs: Emitter;
  private readonly column: Emitter;

  /** @param lights what is told of each explosion, muzzle flash, EMP pulse, and the detonation, to light the field by it (render/light/lights.ts) */
  constructor(
    private readonly scene: Phaser.Scene,
    private readonly flames: FlameLayer,
    private readonly lights?: BattleLights,
  ) {
    // Burning fragments thrown out of a blast: small, fast, gone quickly. The fireball itself is the flame layer's.
    this.fire = scene.add
      .particles(0, 0, 'px2', {
        emitting: false,
        lifespan: { min: 160, max: 420 },
        speed: { min: 30, max: 110 },
        scale: { start: 1, end: 0.5 },
        color: FIRE_RAMP,
        colorEase: 'quad.out',
      })
      .setDepth(7.1);
    this.hotFire = scene.add
      .particles(0, 0, 'px2', {
        emitting: false,
        lifespan: { min: 160, max: 420 },
        speed: { min: 30, max: 110 },
        scale: { start: 1, end: 0.5 },
        color: HOT_FIRE_RAMP,
        colorEase: 'quad.out',
      })
      .setDepth(7.1);
    this.smoke = scene.add
      .particles(0, 0, 'puff', {
        emitting: false,
        lifespan: { min: 700, max: 1500 },
        speed: { min: 3, max: 16 },
        scale: { start: 0.8, end: 2 },
        alpha: { start: 0.55, end: 0 },
        tint: [0x3a3632, 0x4a4540, 0x2c2a27],
        accelerationY: 4,
      })
      .setDepth(8);
    this.debris = scene.add
      .particles(0, 0, 'px2', {
        emitting: false,
        lifespan: { min: 250, max: 600 },
        speed: { min: 30, max: 110 },
        scale: { start: 1, end: 0.5 },
        tint: [hex(PAL.rubbleDark), hex(PAL.steelDark), hex(PAL.outline), hex(PAL.rubble)],
      })
      .setDepth(7);
    this.sparkBurst = scene.add
      .particles(0, 0, 'px', {
        emitting: false,
        lifespan: { min: 80, max: 220 },
        speed: { min: 40, max: 140 },
        color: [0xffffff, 0xffe080, 0xff8030],
        blendMode: Phaser.BlendModes.ADD,
      })
      .setDepth(7);
    this.dust = scene.add
      .particles(0, 0, 'puff', {
        emitting: false,
        lifespan: { min: 400, max: 900 },
        speed: { min: 5, max: 30 },
        scale: { start: 0.6, end: 1.6 },
        alpha: { start: 0.5, end: 0 },
        tint: [hex(PAL.dirt), hex(PAL.rubble), 0x8a7d60],
      })
      .setDepth(6.5);
    this.leaves = scene.add
      .particles(0, 0, 'px2', {
        emitting: false,
        lifespan: { min: 250, max: 600 },
        speed: { min: 15, max: 60 },
        tint: [hex(PAL.canopy), hex(PAL.canopyLight), hex(PAL.trunk)],
      })
      .setDepth(6.5);
    this.trail = scene.add
      .particles(0, 0, 'px2', {
        emitting: false,
        lifespan: { min: 250, max: 450 },
        speed: { min: 0, max: 6 },
        scale: { start: 1, end: 0.5 },
        alpha: { start: 0.7, end: 0 },
        color: [0xfff0b0, 0x8a8478, 0x4a4540],
      })
      .setDepth(5.5);
    // Water thrown up by shells and churned by treads.
    this.spray = scene.add
      .particles(0, 0, 'px2', {
        emitting: false,
        lifespan: { min: 200, max: 500 },
        speed: { min: 10, max: 50 },
        scale: { start: 1.2, end: 0.4 },
        alpha: { start: 0.9, end: 0 },
        tint: [hex(PAL.foam), 0xffffff, hex(PAL.waterLight)],
      })
      .setDepth(6.5);
    // Plasma: violet droplets and sparks, from splashing globs and burning pools.
    this.plasma = scene.add
      .particles(0, 0, 'px2', {
        emitting: false,
        lifespan: { min: 150, max: 420 },
        speed: { min: 8, max: 60 },
        scale: { start: 1.1, end: 0.3 },
        color: [hex(PAL.plasmaHot), hex(PAL.plasma), hex(PAL.plasmaDim)],
        colorEase: 'quad.out',
        blendMode: Phaser.BlendModes.ADD,
      })
      .setDepth(7);
    // Electric crackle off a unit knocked out by an EMP: quick blue-white sparks.
    this.arcs = scene.add
      .particles(0, 0, 'px', {
        emitting: false,
        lifespan: { min: 60, max: 180 },
        speed: { min: 15, max: 70 },
        color: [hex(PAL.glowHot), hex(PAL.glow), hex(PAL.glowDim)],
        blendMode: Phaser.BlendModes.ADD,
      })
      .setDepth(7.5);
    this.blackSmoke = this.makeBlackSmoke();
    this.embers = this.makeEmbers();
    // The BFR's standing column: big, dark, slow puffs that billow up the screen and hang for seconds.
    this.column = scene.add
      .particles(0, 0, 'puff', {
        emitting: false,
        lifespan: { min: BFR_FX.columnLife * 0.55, max: BFR_FX.columnLife },
        speed: { min: 1, max: 7 },
        scale: { start: 4, end: 15 },
        alpha: { start: 0.9, end: 0, ease: 'quad.in' },
        // Dark at its heart, its billows' tops catching the light.
        tint: [0x24211e, 0x33302e, 0x403d3a, 0x5e5a55, 0x6e6a64],
        accelerationY: -2.5,
      })
      // With the flame layer's smoke: over the enemy's units, never over the Behemoth and its trailer.
      .setDepth(4.3);

    // By night and in a storm with the light worked, what is drawn over the light and neither glows nor warns (smoke
    // and dust, debris, leaves, spray) goes just under it, lit by the moon or the storm's overcast and by what is alight,
    // so none of it reads as lit by a clear day; on a clear day and at off, where it was. The column and the missiles'
    // trails are under the light already.
    const byNight = [this.smoke, this.blackSmoke, this.debris, this.dust, this.leaves, this.spray].map((e) => ({ e, day: e.depth }));
    const sit = () => {
      const sky = litSky();
      const under = sky?.time === 'night' || (sky?.storm ?? 0) > 0;
      for (const { e, day } of byNight) {
        const depth = under ? underLight(day) : day;
        if (e.depth !== depth) e.setDepth(depth);
      }
    };
    scene.events.on(Phaser.Scenes.Events.POST_UPDATE, sit);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.events.off(Phaser.Scenes.Events.POST_UPDATE, sit));
  }

  /** Thick black smoke from a badly damaged part: bigger, darker, slower to clear than `smoke`. */
  private makeBlackSmoke(): Emitter {
    return this.scene.add
      .particles(0, 0, 'puff', {
        emitting: false,
        lifespan: { min: 1100, max: 2200 },
        speed: { min: 2, max: 10 },
        scale: { start: 1, end: 2.8 },
        alpha: { start: 0.7, end: 0 },
        tint: [0x1c1a18, 0x24211e, 0x302c28],
        accelerationY: 6,
      })
      .setDepth(8.1);
  }

  /** Glowing bits carried up off a fire (up the screen, as the flames rise), wandering as they go. */
  private makeEmbers(): Emitter {
    return this.scene.add
      .particles(0, 0, 'px', {
        emitting: false,
        lifespan: { min: 500, max: 1300 },
        speed: { min: 12, max: 38 },
        angle: { min: -125, max: -55 },
        accelerationX: { min: -30, max: 30 },
        alpha: { start: 1, end: 0 },
        color: [0xfff0b0, 0xffb347, 0xe0602a],
        blendMode: Phaser.BlendModes.ADD,
      })
      .setDepth(8.2);
  }

  /** A shell or blast landing in water: a fountain of spray, no fireball. */
  splash(x: number, y: number, radius: number): void {
    [x, y] = [viewX(x, y), viewY(x)];
    this.spray.explode(Math.round(10 * Math.max(1, radius / 18)), x, y);
  }

  /**
   * A boat going down in deep water (SPEC §W4): its burnt hull (`key`, turned to `heading`, sim
   * radians) lies where it died, among the wrecks, and settles under, shrinking and fading into the
   * water over `SINK.ms`, as bubbles break over it; then it is gone, and nothing is left. A bigger
   * boat (`size`, `EnemyArt.afloat.sink`) takes `size` times as long, with as many times the bubbles.
   */
  sink(key: string, x: number, y: number, heading: number, size = 1): void {
    [x, y] = [viewX(x, y), viewY(x)];
    const [ms, bubbles] = [SINK.ms * size, Math.round(SINK.bubbles * size)];
    const hull = this.scene.add.image(x, y, key).setRotation(viewAngle(heading)).setDepth(SINK.depth);
    // Going down under a bridge's deck, it stays on the water.
    lightPilot()?.afloat(hull);
    this.scene.tweens.add({ targets: hull, scale: SINK.scale, alpha: 0, duration: ms, ease: 'quad.in', onComplete: () => hull.destroy() });
    for (let i = 1; i <= bubbles; i++) this.scene.time.delayedCall((i * ms) / (bubbles + 1), () => this.spray.explode(2, x, y));
  }

  /** The treads churning through a river. */
  wake(x: number, y: number): void {
    [x, y] = [viewX(x, y), viewY(x)];
    this.spray.explode(2, x, y);
  }

  explosion(x: number, y: number, radius: number): void {
    const seconds = 0.16 + radius * 0.004;
    this.flames.burst(x, y, Math.max(3, radius * 0.42), seconds);
    this.lights?.blast(x, y, radius, seconds);
    [x, y] = [viewX(x, y), viewY(x)];
    const k = radius / 18;
    this.fire.explode(Math.round(7 * k), x, y);
    this.debris.explode(Math.round(10 * k), x, y);
    this.smoke.explode(Math.round(6 * k), x, y);
    this.sparkBurst.explode(8, x, y);
    this.ring(x, y, radius);
  }

  bigExplosion(x: number, y: number): void {
    this.flames.burst(x, y, 11, 0.3);
    this.lights?.blast(x, y, 22, 0.3);
    [x, y] = [viewX(x, y), viewY(x)];
    this.fire.explode(12, x, y);
    this.debris.explode(18, x, y);
    this.smoke.explode(10, x, y);
    this.sparkBurst.explode(14, x, y);
    this.ring(x, y, 22);
  }

  /**
   * The magazine cooking off inside the hull (sim coordinates; user's playtest, Dec 6, 2026: "cook
   * off didn't trigger": the one blast read as an ordinary hit). A white flash and a shockwave at the
   * magazine, the main blast, then the rounds going up one after another across the hull (`pops`,
   * points on it), each a burst of fire, sparks, and black smoke, over about a second and a half.
   */
  cookOff(x: number, y: number, pops: readonly { x: number; y: number }[]): void {
    const [vx, vy] = [viewX(x, y), viewY(x)];
    const flash = this.scene.add.circle(vx, vy, 10, 0xffffff, 1).setDepth(9).setBlendMode(Phaser.BlendModes.ADD);
    this.scene.tweens.add({ targets: flash, scale: 3, alpha: 0, duration: 260, ease: 'quad.out', onComplete: () => flash.destroy() });
    this.shockwave(vx, vy, 46);
    this.bigExplosion(x, y);
    this.blackSmoke.explode(10, vx, vy);
    pops.forEach((p, i) => {
      this.scene.time.delayedCall(120 + i * 140 + Math.random() * 90, () => {
        const [px, py] = [viewX(p.x, p.y), viewY(p.x)];
        this.flames.burst(p.x, p.y, 5 + Math.random() * 4, 0.25);
        this.fire.explode(8, px, py);
        this.sparkBurst.explode(10, px, py);
        this.blackSmoke.explode(3, px, py);
        this.ring(px, py, 8 + Math.random() * 8);
      });
    });
  }

  /**
   * Reactor detonation: the single biggest effect in the game (SPEC §11.3). A shockwave ring out
   * to the blast radius, a chunky fireball, debris, and chained cook-offs across the blast zone.
   */
  detonation(x: number, y: number, radius: number): void {
    const vx = viewX(x, y);
    const vy = viewY(x);
    this.lights?.detonation(x, y);
    this.flames.burst(x, y, radius * 0.45, 1.1);
    this.fire.explode(60, vx, vy);
    this.debris.explode(60, vx, vy);
    this.smoke.explode(30, vx, vy);
    this.sparkBurst.explode(40, vx, vy);
    this.shockwave(vx, vy, radius);

    // Secondary explosions: ammo and weapons cooking off near the hull, then fires across the zone.
    for (let i = 0; i < 14; i++) {
      this.scene.time.delayedCall(80 + i * 70 + Math.random() * 60, () => {
        const a = Math.random() * Math.PI * 2;
        const d = (i < 5 ? 0.15 : 0.6) * radius * Math.random();
        const ex = vx + Math.cos(a) * d;
        const ey = vy + Math.sin(a) * d;
        // View → sim: x = -view y, y = view x.
        this.flames.burst(-ey, ex, 7 + Math.random() * 6, 0.35);
        this.fire.explode(8, ex, ey);
        this.smoke.explode(5, ex, ey);
        this.ring(ex, ey, 10 + Math.random() * 10);
      });
    }
  }

  /** The BFR's motor lit on its cradle (once a frame while it burns), at its tail: a lick of flame and smoke rolling off. */
  ignite(x: number, y: number): void {
    this.flames.spot(x, y, 1.5 + Math.random() * 1.5, 200);
    if (Math.random() < 0.5) this.flames.smoke(x - 4, y + (Math.random() - 0.5) * 12, 6, 140);
    [x, y] = [viewX(x, y), viewY(x)];
    if (Math.random() < 0.8) this.smoke.explode(1, x + (Math.random() - 0.5) * 12, y + 2 + Math.random() * 8);
    if (Math.random() < 0.15) this.blackSmoke.explode(1, x, y + 6);
    if (Math.random() < 0.4) this.sparkBurst.explode(1, x, y + 2);
  }

  /** The BFR leaving its cradle: a burst of flame under it and a cloud of smoke thrown out round the trailer. */
  bfrLaunch(x: number, y: number): void {
    this.flames.burst(x - 6, y, 9, 0.35);
    this.flames.smoke(x - 6, y, 14, 220);
    [x, y] = [viewX(x, y), viewY(x)];
    this.smoke.explode(18, x, y + 4);
    this.blackSmoke.explode(6, x, y + 4);
    this.dust.explode(14, x, y);
    this.sparkBurst.explode(12, x, y);
    this.ring(x, y, 26);
  }

  /** Exhaust behind the BFR in flight: a thick trail, fire at its tail. */
  bfrTrail(x: number, y: number, angle: number): void {
    const [tx, ty] = [x - Math.cos(angle) * 7, y - Math.sin(angle) * 7];
    this.flames.spot(tx, ty, 2.5, 230);
    const [vx, vy] = [viewX(tx, ty), viewY(tx)];
    this.trail.explode(3, vx, vy);
    if (Math.random() < 0.35) this.smoke.explode(1, vx, vy);
  }

  /**
   * The BFR's blast (SPEC §6; the biggest thing short of the reactor's detonation, and below it:
   * no flash over the whole screen). A white flash the blast's size, a fireball, a ring across the
   * ground to the blast's edge throwing up dust as it goes, debris and secondary bursts over the
   * zone, then a column of black smoke fed for a few seconds that stands for several more.
   */
  bfrBlast(x: number, y: number, radius: number): void {
    const { scene } = this;
    const ADD = Phaser.BlendModes.ADD;
    const [cx, cy] = [viewX(x, y), viewY(x)];
    const { sweep } = BFR_FX;

    const flash = scene.add.circle(cx, cy, radius, 0xffffff, 1).setDepth(9).setBlendMode(ADD).setScale(0.35);
    scene.tweens.add({ targets: flash, scale: 1.15, alpha: 0, duration: 320, ease: 'quad.out', onComplete: () => flash.destroy() });
    this.flames.burst(x, y, radius * 0.38, 0.9);
    this.shockwave(cx, cy, radius);
    this.fire.explode(45, cx, cy);
    this.debris.explode(50, cx, cy);
    this.sparkBurst.explode(30, cx, cy);
    this.smoke.explode(20, cx, cy);

    // The ring across the ground: a scorched wash under the units and a front rolling out over it.
    const wash = scene.add.circle(cx, cy, radius, 0xffb347, 0.3).setDepth(EMP_FX.groundDepth).setBlendMode(ADD).setScale(0.05);
    scene.tweens.add({ targets: wash, scale: 1, duration: sweep, ease: 'quad.out' });
    scene.tweens.add({ targets: wash, alpha: 0, duration: 700, delay: sweep * 0.7, ease: 'quad.in', onComplete: () => wash.destroy() });
    for (const [delay, width, color, alpha] of [[0, 4, 0xffffff, 1], [90, 3, 0xffb347, 0.8]] as const) {
      const front = scene.add.circle(cx, cy, radius).setStrokeStyle(width, color, alpha).setDepth(EMP_FX.groundDepth + 0.1).setScale(0.05).setVisible(false);
      scene.tweens.add({ targets: front, scale: 1, alpha: 0.15, duration: sweep, delay, ease: 'quad.out', onStart: () => front.setVisible(true), onComplete: () => front.destroy() });
    }
    for (const f of [0.3, 0.6, 0.85, 1]) {
      scene.time.delayedCall(sweep * f * 0.75, () => {
        const r = radius * f;
        const n = Math.round(r / 4);
        for (let k = 0; k < n; k++) {
          const a = Math.random() * Math.PI * 2;
          this.dust.explode(1, cx + Math.cos(a) * r, cy + Math.sin(a) * r);
        }
      });
    }

    // Secondary bursts over the zone. View to sim: x = -view y, y = view x.
    for (let i = 0; i < 9; i++) {
      scene.time.delayedCall(90 + i * 85 + Math.random() * 60, () => {
        const a = Math.random() * Math.PI * 2;
        const d = radius * (0.2 + 0.5 * Math.random());
        const [ex, ey] = [cx + Math.cos(a) * d, cy + Math.sin(a) * d];
        this.flames.burst(-ey, ex, 6 + Math.random() * 5, 0.3);
        this.fire.explode(6, ex, ey);
        this.smoke.explode(3, ex, ey);
        this.ring(ex, ey, 10 + Math.random() * 8);
      });
    }

    // The column: fed from the fireball's heart, leaning a little as it goes.
    const feeds = Math.round(BFR_FX.feed / 60);
    for (let i = 0; i < feeds; i++) {
      scene.time.delayedCall(250 + i * 60, () => {
        const spread = radius * 0.4 * (1 - (0.5 * i) / feeds);
        this.column.explode(3, cx + (Math.random() - 0.5) * spread, cy + (Math.random() - 0.5) * spread - i * 0.1);
        if (i % 2 === 0) this.flames.smoke(x + (Math.random() - 0.5) * spread, y + (Math.random() - 0.5) * spread, radius * 0.22, 255);
        if (i < feeds / 3) this.flames.spot(x + (Math.random() - 0.5) * radius * 0.3, y + (Math.random() - 0.5) * radius * 0.3, 6, 210);
        if (Math.random() < 0.4) this.embers.explode(2, cx, cy);
      });
    }
  }

  /**
   * The Monolith destroying itself, its prow line at sim `x` across a field `width` wide
   * (`MONOLITH_BLAST`): a white flash and a shockwave out past both edges of the field from its
   * middle, rows of blasts rippling out along the prow and back into the hull, a shower of plate,
   * then a wall of black smoke fed over the wreck for seconds. The camera's flash and shake are the
   * scene's.
   */
  monolithBlast(x: number, width: number): void {
    const { scene } = this;
    const B = MONOLITH_BLAST;
    const ADD = Phaser.BlendModes.ADD;
    const [cx, cy] = [viewX(x, width / 2), viewY(x)];

    const flash = scene.add.circle(cx, cy, B.reach, 0xffffff, 1).setDepth(9).setBlendMode(ADD).setScale(0.25);
    scene.tweens.add({ targets: flash, scale: 1.1, alpha: 0, duration: 700, ease: 'quad.out', onComplete: () => flash.destroy() });
    this.shockwave(cx, cy, B.reach);
    scene.time.delayedCall(B.rowGap, () => this.shockwave(cx, cy, B.reach * 0.7));
    this.debris.explode(80, cx, cy);
    this.sparkBurst.explode(50, cx, cy);

    // The rows of blasts, each rippling out from the middle to both edges. View to sim: x = -view y, y = view x.
    const mid = (B.across - 1) / 2;
    B.rows.forEach((back, r) => {
      for (let i = 0; i < B.across; i++) {
        scene.time.delayedCall(r * B.rowGap + Math.abs(i - mid) * B.step + Math.random() * 50, () => {
          const sx = x - back - Math.random() * 12;
          const sy = (i / (B.across - 1)) * width + (Math.random() - 0.5) * 16;
          const [ex, ey] = [viewX(sx, sy), viewY(sx)];
          this.flames.burst(sx, sy, (r === 0 ? 20 : 15) + Math.random() * 8, 0.7);
          this.fire.explode(14, ex, ey);
          this.debris.explode(14, ex, ey);
          this.smoke.explode(6, ex, ey);
          this.sparkBurst.explode(10, ex, ey);
          this.ring(ex, ey, 26 + Math.random() * 14);
        });
      }
    });

    // The wall of smoke over the wreck, across the whole prow, with embers lifting out of it.
    const feeds = Math.round(B.feed / 80);
    for (let i = 0; i < feeds; i++) {
      scene.time.delayedCall(300 + i * 80, () => {
        for (let k = 0; k < 3; k++) {
          const sx = x - Math.random() * 90;
          const sy = Math.random() * width;
          this.blackSmoke.explode(2, viewX(sx, sy), viewY(sx));
        }
        if (i < feeds / 2 && Math.random() < 0.6) this.embers.explode(3, cx + (Math.random() - 0.5) * width, cy + Math.random() * 40);
      });
    }
  }

  impact(x: number, y: number): void {
    [x, y] = [viewX(x, y), viewY(x)];
    this.sparkBurst.explode(5, x, y);
    this.dust.explode(1, x, y);
  }

  /** A bullet fallen short into the ground (an auto shot, `FIRE_CONTROL.short`): a kick of dirt, no sparks. */
  groundHit(x: number, y: number): void {
    this.dust.explode(3, viewX(x, y), viewY(x));
  }

  /**
   * A direct hit on a vehicle's flank or rear (SPEC §7): a hot flash and a spray of sparks on top
   * of the usual impact, bigger from behind, so players learn where the thin armor is.
   */
  weakSpot(x: number, y: number, rear: boolean): void {
    [x, y] = [viewX(x, y), viewY(x)];
    this.sparkBurst.explode(rear ? 12 : 6, x, y);
    if (!rear) return;
    this.fire.explode(3, x, y);
    const flash = this.scene.add.image(x, y, 'flash').setRotation(Math.random() * Math.PI * 2).setDepth(7.5).setScale(0.5);
    flash.setTint(hex(PAL.glowHot)).setTintMode(Phaser.TintModes.FILL).setBlendMode(Phaser.BlendModes.ADD);
    this.scene.time.delayedCall(50, () => flash.destroy());
  }

  muzzle(x: number, y: number, angle: number, big: boolean): void {
    const ms = big ? 70 : 40;
    this.lights?.flash(x, y, big ? 'big' : 'small', ms / 1000);
    [x, y] = [viewX(x, y), viewY(x)];
    angle = viewAngle(angle);
    const flash = this.scene.add.image(x, y, 'flash').setRotation(angle).setDepth(7).setScale(big ? 1.4 : 0.6);
    this.scene.time.delayedCall(ms, () => flash.destroy());
    if (big) {
      this.smoke.explode(4, x + Math.cos(angle) * 4, y + Math.sin(angle) * 4);
      this.sparkBurst.explode(4, x, y);
    }
  }

  /** A rifle's shot (SPEC §7.12): a pinprick of flash at the muzzle, there and gone, so a line of them reads as a crackle. */
  riflePop(x: number, y: number, angle: number): void {
    this.lights?.flash(x, y, 'rifle', 0.03);
    [x, y] = [viewX(x, y), viewY(x)];
    const flash = this.scene.add.image(x, y, 'flash').setRotation(viewAngle(angle)).setDepth(7).setScale(0.3);
    this.scene.time.delayedCall(30, () => flash.destroy());
  }

  buildingCollapse(x: number, y: number): void {
    [x, y] = [viewX(x, y), viewY(x)];
    this.dust.explode(8, x, y);
    this.debris.explode(10, x, y);
  }

  forestFlattened(x: number, y: number): void {
    [x, y] = [viewX(x, y), viewY(x)];
    this.leaves.explode(4, x, y);
  }

  /** Trees burnt or blasted down to a clearing: a last flare, cinders, and smoke. */
  forestBurnt(x: number, y: number): void {
    this.flames.burst(x, y, 5, 0.25);
    [x, y] = [viewX(x, y), viewY(x)];
    this.leaves.explode(5, x, y);
    this.embers.explode(4, x, y);
    this.smoke.explode(2, x, y);
  }

  /**
   * A magazine cook-off venting through blowout panels: a jet of flame and smoke straight up out
   * of the deck (seen from above, a tall fire burst), with sparks.
   */
  vent(x: number, y: number): void {
    const [sx, sy] = [x, y];
    this.flames.burst(sx, sy, 9, 0.5);
    [x, y] = [viewX(x, y), viewY(x)];
    this.fire.explode(20, x, y);
    this.smoke.explode(16, x, y);
    this.sparkBurst.explode(16, x, y);
    this.scene.time.delayedCall(120, () => {
      this.flames.burst(sx, sy, 7, 0.4);
      this.fire.explode(10, x, y);
    });
    this.scene.time.delayedCall(260, () => this.smoke.explode(10, x, y));
  }

  /** Armor grinding along rock. */
  scrape(x: number, y: number): void {
    [x, y] = [viewX(x, y), viewY(x)];
    this.sparkBurst.explode(3, x, y);
    if (Math.random() < 0.4) this.dust.explode(1, x, y);
  }

  plow(x: number, y: number, heavy: boolean): void {
    [x, y] = [viewX(x, y), viewY(x)];
    this.dust.explode(heavy ? 10 : 5, x, y);
    this.debris.explode(heavy ? 12 : 6, x, y);
  }

  /**
   * A gun's point-defense burst (a ballistic `intercept`): a few tracer rounds streaking from the
   * mount at (x0, y0) to the round at (x1, y1), a small muzzle flash, and a burst there on a hit.
   */
  tracers(x0: number, y0: number, x1: number, y1: number, hit: boolean): void {
    const { scene } = this;
    const [ax, ay] = [viewX(x0, y0), viewY(x0)];
    const [bx, by] = [viewX(x1, y1), viewY(x1)];
    const d = Math.hypot(bx - ax, by - ay);
    if (d < 1) return;
    const [ux, uy] = [(bx - ax) / d, (by - ay) / d];
    const flash = scene.add.image(ax, ay, 'flash').setRotation(Math.atan2(uy, ux)).setDepth(7).setScale(0.4);
    scene.time.delayedCall(40, () => flash.destroy());
    const flight = Math.max(40, d * 1.2);
    for (let k = 0; k < 3; k++) {
      // Each round a little off the line, as a burst spreads.
      const jx = (Math.random() - 0.5) * 3;
      const jy = (Math.random() - 0.5) * 3;
      const tracer = scene.add
        .line(0, 0, 0, 0, ux * 3, uy * 3, hex(k === 0 ? PAL.amberHot : PAL.amber))
        .setOrigin(0, 0)
        .setLineWidth(1)
        .setDepth(7.5)
        .setPosition(ax, ay)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setVisible(false);
      scene.tweens.add({
        targets: tracer,
        x: bx + jx,
        y: by + jy,
        duration: flight,
        delay: k * 45,
        onStart: () => tracer.setVisible(true),
        onComplete: () => tracer.destroy(),
      });
    }
    if (hit) scene.time.delayedCall(flight, () => this.airburst(bx, by));
  }

  /** A round a point-defense laser shot down (sim coordinates): the burst in the air. Its line is `PinnedLines`'. */
  airburstAt(x: number, y: number): void {
    this.airburst(viewX(x, y), viewY(x));
  }

  /**
   * A round shot down in the air (screen coordinates): a small burst above the field, a hot flash and
   * a quick ring, burning fragments and sparks, and a puff of dark smoke left hanging where it was.
   */
  private airburst(x: number, y: number): void {
    const { scene } = this;
    const core = scene.add.circle(x, y, 4, 0xfff0b0, 1).setDepth(8.6).setBlendMode(Phaser.BlendModes.ADD);
    scene.tweens.add({ targets: core, scale: 1.8, alpha: 0, duration: 140, ease: 'quad.out', onComplete: () => core.destroy() });
    const ring = scene.add.circle(x, y, 9).setStrokeStyle(1, 0xffe080, 0.9).setDepth(8.6).setScale(0.2);
    scene.tweens.add({ targets: ring, scale: 1, alpha: 0, duration: 220, ease: 'quad.out', onComplete: () => ring.destroy() });
    this.fire.explode(6, x, y);
    this.sparkBurst.explode(8, x, y);
    this.smoke.explode(2, x, y);
  }

  /** Where a laser strikes (sim coordinates): sparks, and a lick of fire from a heavy one. */
  laserSpark(simX: number, simY: number, sparks: number, heavy: boolean): void {
    const [x, y] = [viewX(simX, simY), viewY(simX)];
    this.sparkBurst.explode(sparks, x, y);
    if (heavy) this.flames.burst(simX, simY, 3.5, 0.12);
  }

  /** A plasma glob splashing: violet droplets and a quick ring. */
  plasmaBurst(x: number, y: number, radius: number): void {
    [x, y] = [viewX(x, y), viewY(x)];
    this.plasma.explode(10 + Math.round(radius), x, y);
    const ring = this.scene.add.circle(x, y, radius * 0.4).setStrokeStyle(1, hex(PAL.plasmaHot), 0.9).setDepth(7);
    this.scene.tweens.add({ targets: ring, scale: 2.5, alpha: 0, duration: 200, onComplete: () => ring.destroy() });
  }

  /** A spark off a burning plasma pool. */
  plasmaSpark(x: number, y: number): void {
    this.plasma.emitParticleAt(viewX(x, y), viewY(x));
  }

  /** Plasma eating at the treads or the trailer where they're over a pool. */
  plasmaBurn(x: number, y: number): void {
    this.flame(x, y);
    [x, y] = [viewX(x, y), viewY(x)];
    this.plasma.explode(3, x, y);
  }

  /** Exhaust behind a flying missile. */
  missileTrail(x: number, y: number): void {
    this.trail.emitParticleAt(viewX(x, y), viewY(x));
  }

  /**
   * A round striking the Behemoth: sparks and chips of plating, more the harder it hits; a heavy
   * hit throws a puff of smoke too.
   */
  hullHit(x: number, y: number, damage: number): void {
    [x, y] = [viewX(x, y), viewY(x)];
    this.sparkBurst.explode(Math.min(16, 5 + Math.round(damage * 0.8)), x, y);
    this.debris.explode(Math.min(8, 1 + Math.round(damage / 3)), x, y);
    if (damage >= 8) this.smoke.explode(1, x, y);
    this.dust.explode(1, x, y);
  }

  /** A damaged component shorting out. */
  sparks(x: number, y: number): void {
    [x, y] = [viewX(x, y), viewY(x)];
    this.sparkBurst.explode(3 + Math.floor(Math.random() * 4), x, y);
  }

  /**
   * A burning component: a lick of flame where it sits (called many times a second while it burns).
   * `hot`: the blue flame of an enemy's projector, where it plays on the hull.
   */
  flame(x: number, y: number, hot = false): void {
    this.flames.spot(x, y, 1.3 + Math.random() * 1.3, 190 + Math.random() * 65, hot);
    this.flames.spot(x + (Math.random() - 0.5) * 3, y + (Math.random() - 0.5) * 3, 1 + Math.random(), 150 + Math.random() * 80, hot);
  }

  /** Where a railgun or coilgun slug went through a unit or wall (sim coordinates): sparks, and chips from a railgun's. Its flash and wake are `RailView`'s. */
  railHits(hits: readonly { x: number; y: number }[], heavy: boolean): void {
    for (const h of hits) {
      const [x, y] = [viewX(h.x, h.y), viewY(h.x)];
      this.sparkBurst.explode(heavy ? 8 : 3, x, y);
      if (heavy) this.debris.explode(4, x, y);
    }
  }

  /** Crackles where lightning struck (sim coordinates). The bolt itself is `PinnedLines`'. */
  arcSparks(points: readonly { x: number; y: number }[], heavy: boolean): void {
    for (const p of points) this.arcs.explode(heavy ? 6 : 2, viewX(p.x, p.y), viewY(p.x));
  }

  /**
   * A fireball (a thermobaric or incendiary burst, fuel going up): a rolling ball of flame over the whole blast, then smoke.
   * `hot`: in the blue flame's colours (a Scorcher's fuel going up): its ball, its burning fragments, and its flash; the
   * debris, sparks, embers, and smoke as any fireball's.
   */
  fireball(x: number, y: number, radius: number, hot = false): void {
    this.flames.burst(x, y, radius * 0.8, 0.55, hot);
    [x, y] = [viewX(x, y), viewY(x)];
    (hot ? this.hotFire : this.fire).explode(8 + Math.round(radius * 0.4), x, y);
    this.debris.explode(4, x, y);
    this.sparkBurst.explode(8, x, y);
    this.embers.explode(6 + Math.round(radius * 0.3), x, y);
    const flash = this.scene.add.circle(x, y, radius, hex(hot ? PAL.torchHot : PAL.ember), 0.35).setDepth(7).setBlendMode(Phaser.BlendModes.ADD).setScale(0.3);
    this.scene.tweens.add({ targets: flash, scale: 1, alpha: 0, duration: 320, ease: 'quad.out', onComplete: () => flash.destroy() });
  }

  /** A crackle of electricity: a unit knocked out by an EMP. */
  arc(x: number, y: number): void {
    [x, y] = [viewX(x, y), viewY(x)];
    this.arcs.explode(2 + Math.floor(Math.random() * 3), x, y);
  }

  /**
   * An EMP pulse rolling out over the ground from (x, y) to `radius` (user's call, Nov 2026: the
   * old thin ring was easy to miss). A charged wash floods the whole reach under the units, a
   * bright wavefront rolls out with two echoes behind it, forks of lightning crawl out along the
   * ground, sparks jump along the front as it passes, and the edge of its reach is left glowing
   * for a moment, so where it got to is plain.
   */
  empRing(x: number, y: number, radius: number): void {
    const [cx, cy] = [viewX(x, y), viewY(x)];
    const { scene } = this;
    const ADD = Phaser.BlendModes.ADD;
    const { sweep, linger } = EMP_FX;
    // Its light rolls out with the front and goes with the edge it leaves (lit at 0.8 of the sweep, fading from 120 ms after over `linger`).
    this.lights?.emp(x, y, radius, sweep / 1000, (linger + 120 - 0.2 * sweep) / 1000);

    // The wash: on the ground, under the units, spreading with the front and fading after it.
    const wash = scene.add.circle(cx, cy, radius, hex(PAL.glow), 0.36).setDepth(EMP_FX.groundDepth).setBlendMode(ADD).setScale(0.05);
    scene.tweens.add({ targets: wash, scale: 1, duration: sweep, ease: 'quad.out' });
    scene.tweens.add({ targets: wash, alpha: 0, duration: linger, delay: sweep * 0.6, ease: 'quad.in', onComplete: () => wash.destroy() });

    // The wavefront, and two echoes following it out.
    for (const [delay, width, color, alpha] of [[0, 5, PAL.white, 1], [70, 3, PAL.glow, 0.95], [150, 2, PAL.glowDim, 0.85]] as const) {
      const ring = scene.add.circle(cx, cy, radius).setStrokeStyle(width, hex(color), alpha).setDepth(7.5).setScale(0.05).setVisible(false);
      scene.tweens.add({ targets: ring, scale: 1, alpha: 0, duration: sweep, delay, ease: 'quad.out', onStart: () => ring.setVisible(true), onComplete: () => ring.destroy() });
    }
    // The discharge at the emitter.
    const flash = scene.add.circle(cx, cy, radius * 0.3, hex(PAL.glowHot), 0.75).setDepth(7.4).setBlendMode(ADD).setScale(0.3);
    scene.tweens.add({ targets: flash, scale: 1.5, alpha: 0, duration: 260, ease: 'quad.out', onComplete: () => flash.destroy() });

    // Forks of lightning crawling out along the ground, redrawn as they reach farther.
    const forks = scene.add.graphics().setDepth(EMP_FX.groundDepth + 0.1).setBlendMode(ADD);
    const base = Math.random() * Math.PI * 2;
    const drawForks = (reach: number) => {
      forks.clear();
      for (let i = 0; i < EMP_FX.forks; i++) {
        const a = base + ((i + (Math.random() - 0.5) * 0.5) / EMP_FX.forks) * Math.PI * 2;
        const end = radius * reach * (0.75 + 0.25 * Math.random());
        const path: [number, number][] = [];
        for (let r = 6; r <= end; r += 9) {
          const jag = (Math.random() - 0.5) * 9;
          path.push([cx + Math.cos(a) * r - Math.sin(a) * jag, cy + Math.sin(a) * r + Math.cos(a) * jag]);
        }
        if (path.length < 2) continue;
        for (const [width, color, alpha] of [[3, PAL.glowDim, 0.7], [1, PAL.white, 1]] as const) {
          forks.lineStyle(width, hex(color), alpha);
          forks.beginPath();
          forks.moveTo(path[0]![0], path[0]![1]);
          for (const [px, py] of path.slice(1)) forks.lineTo(px, py);
          forks.strokePath();
        }
      }
    };
    [0.4, 0.7, 1, 1].forEach((reach, i) => scene.time.delayedCall((i * sweep) / 4, () => forks.active && drawForks(reach)));
    scene.tweens.add({ targets: forks, alpha: 0, duration: 240, delay: sweep, ease: 'quad.in', onComplete: () => forks.destroy() });

    // Sparks jumping along the front as it passes.
    for (const f of [0.35, 0.7, 1]) {
      scene.time.delayedCall(sweep * f * 0.8, () => {
        const r = radius * f;
        const n = Math.max(6, Math.round(r / 5));
        for (let k = 0; k < n; k++) {
          const a = Math.random() * Math.PI * 2;
          this.arcs.explode(2, cx + Math.cos(a) * r, cy + Math.sin(a) * r);
        }
      });
    }

    // Its reach, left glowing on the ground: a broken ring that flickers out.
    const edge = scene.add.graphics().setDepth(EMP_FX.groundDepth + 0.05).setBlendMode(ADD).setAlpha(0);
    const dashes = Math.max(12, Math.round(radius / 4));
    edge.lineStyle(2, hex(PAL.glow), 0.9);
    for (let i = 0; i < dashes; i++) {
      const a0 = (i / dashes) * Math.PI * 2;
      edge.beginPath();
      edge.arc(cx, cy, radius, a0, a0 + (Math.PI * 2 * 0.6) / dashes);
      edge.strokePath();
    }
    scene.tweens.add({ targets: edge, alpha: 1, duration: 60, delay: sweep * 0.8 });
    scene.tweens.add({ targets: edge, alpha: 0, duration: linger, delay: sweep * 0.8 + 120, ease: 'bounce.in', onComplete: () => edge.destroy() });
  }

  /**
   * ECM breaking a missile's lock (`jammed`): a thin ring off the jammer at (x0, y0), a flickering
   * dashed line from it to the missile at (x, y), and a crackle on the missile. `root` gives the
   * jammer's point as drawn each frame (the Behemoth's own radome drives on while it shows), or
   * null once it's gone.
   */
  jam(x0: number, y0: number, x: number, y: number, root: () => { x: number; y: number } | null = () => null): void {
    const { scene } = this;
    let from = { x: x0, y: y0 };
    const [bx, by] = [viewX(x, y), viewY(x)];
    const ring = scene.add.circle(0, 0, 14).setStrokeStyle(1, hex(PAL.glow), 0.9).setDepth(7.5).setScale(0.3).setBlendMode(Phaser.BlendModes.ADD);
    const line = scene.add.graphics().setDepth(7.4).setBlendMode(Phaser.BlendModes.ADD);
    const draw = () => {
      from = root() ?? from;
      const [ax, ay] = [viewX(from.x, from.y), viewY(from.x)];
      ring.setPosition(ax, ay);
      line.clear().lineStyle(1, hex(PAL.glowDim), 0.9);
      const d = Math.hypot(bx - ax, by - ay);
      for (let s = 0; s < d; s += 6) {
        const t0 = s / d;
        const t1 = Math.min(1, (s + 3) / d);
        line.lineBetween(ax + (bx - ax) * t0, ay + (by - ay) * t0, ax + (bx - ax) * t1, ay + (by - ay) * t1);
      }
    };
    draw();
    scene.tweens.add({ targets: ring, scale: 1, alpha: 0, duration: 320, ease: 'quad.out', onUpdate: draw, onComplete: () => ring.destroy() });
    scene.tweens.add({ targets: line, alpha: 0, duration: 220, ease: 'stepped', easeParams: [3], onComplete: () => line.destroy() });
    this.arcs.explode(3, bx, by);
  }

  /** A badly damaged part pouring black smoke. */
  heavySmoke(x: number, y: number): void {
    [x, y] = [viewX(x, y), viewY(x)];
    this.blackSmoke.explode(1, x, y);
  }

  /** Embers lifting off a fire. */
  ember(x: number, y: number): void {
    [x, y] = [viewX(x, y), viewY(x)];
    this.embers.explode(1 + Math.floor(Math.random() * 2), x, y);
  }

  smokePuff(x: number, y: number): void {
    [x, y] = [viewX(x, y), viewY(x)];
    this.smoke.explode(1, x, y);
  }

  treadDust(x: number, y: number): void {
    [x, y] = [viewX(x, y), viewY(x)];
    this.dust.explode(1, x, y);
  }

  private shockwave(x: number, y: number, radius: number): void {
    const ring = this.scene.add.circle(x, y, radius).setStrokeStyle(3, 0xffffff, 1).setDepth(9).setScale(0.05);
    const core = this.scene.add.circle(x, y, radius * 0.45, 0xfff0b0, 0.9).setDepth(8.5).setBlendMode(Phaser.BlendModes.ADD);
    this.scene.tweens.add({ targets: ring, scale: 1, alpha: 0.2, duration: 450, ease: 'quad.out', onComplete: () => ring.destroy() });
    this.scene.tweens.add({ targets: core, scale: 1.3, alpha: 0, duration: 700, ease: 'quad.out', onComplete: () => core.destroy() });
  }

  private ring(x: number, y: number, radius: number): void {
    const ring = this.scene.add.circle(x, y, radius * 0.4).setStrokeStyle(1, 0xfff0b0, 0.9).setDepth(7);
    this.scene.tweens.add({
      targets: ring,
      scale: 2.5,
      alpha: 0,
      duration: 180,
      onComplete: () => ring.destroy(),
    });
  }
}
