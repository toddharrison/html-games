import Phaser from 'phaser';
import { component, fraction, groundFootprint, type BehemothState, type ComponentId } from '../../sim/behemoth';
import type { Pose } from '../interp';
import { meetsGround } from '../light/heights';
import { lightPilot } from '../light/lightSwitch';
import { THROWN } from '../oldPictures/placeholder';
import { armorStage, heatColor, HEAT_VISIBLE } from '../effects/statusFx';
import type { Ground } from './types';
import { viewAngle, viewX, viewY } from '../../viewTransform';
import { HIT_FLASH } from '../../content/tuning';

/**
 * The pieces a hull's battle view is composed of (SPEC §11.2, §11.3), shared by every hull's art in
 * render/hulls/: plates that shake, flash, and wear; tread pods that run, wreck, and shed their
 * track; the reactor's glow; and the ground marks. The guns are `GunRig` (render/hulls/gunRig.ts).
 */

type Part = Phaser.GameObjects.Image | Phaser.GameObjects.Sprite;

/**
 * Says to the light what of a hull meets the ground: its ground box (sim/behemoth.ts `groundFootprint`,
 * what the sim finds on a bridge), narrower than its picture, so a hull the sim has beside a deck is
 * not lifted onto it by its picture's overhang (render/light/heights.ts `meetsGround`).
 */
export function meetGround(root: object, b: BehemothState): void {
  const fp = groundFootprint(b);
  meetsGround(root, (fp.y1 - fp.y0) / 2);
}

export const SHAKE_SECONDS = 0.12;
export const FLASH_SECONDS = 0.06;

/** The grey of a flash at `strength` (0 to 1; 1 is white): the plate's screen tint, the HUD's part (`HIT_FLASH`). */
export const flashGrey = (strength: number): number => Math.round(255 * strength) * 0x010101;

/**
 * A hit's flash on a part at `strength` (`HitFlash.step`): 1 fills it white; between 0 and 1 (a hit
 * the armor bore, `HIT_FLASH.dull`) screens it with that grey, so each pixel goes that share of the
 * way to white; 0 puts back its own colors.
 */
export function whiteOut(img: Part, strength: number): void {
  if (strength >= 1) img.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
  else if (strength > 0) img.setTint(flashGrey(strength)).setTintMode(Phaser.TintModes.SCREEN);
  else img.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
}

/**
 * A hit's flash, for `FLASH_SECONDS`: white, or dull (`HIT_FLASH.dull`) for a hit the armor bore. A
 * dull hit never dims a plain flash still showing; a plain hit lights a dull one white.
 */
export class HitFlash {
  private left = 0;
  private dull = false;

  hit(dull: boolean): void {
    this.dull = dull && (this.left <= 0 || this.dull);
    this.left = FLASH_SECONDS;
  }

  /** Counts down by `dt`; the flash's strength this frame for `whiteOut` (0: none). */
  step(dt: number): number {
    this.left = Math.max(0, this.left - dt);
    return this.left <= 0 ? 0 : this.dull ? HIT_FLASH.dull : 1;
  }
}

/** Swap a texture only when it changes (setTexture also resets the frame and size). */
export function retexture(img: Phaser.GameObjects.Image, key: string): void {
  if (img.texture.key !== key) img.setTexture(key);
}

/** Show a heat glow overlay for a heat level (0..1). */
export function showHeat(img: Phaser.GameObjects.Image, heat: number): void {
  img.setVisible(heat > HEAT_VISIBLE);
  if (heat > HEAT_VISIBLE) img.setTint(heatColor(heat)).setAlpha(Math.min(0.9, 0.3 + heat));
}

/** A shake's one-pixel jolt, either way. */
export const jolt = (): number => (Math.random() < 0.5 ? -1 : 1);

/**
 * An armor arc's plate: the sprites that shake and flash together when that arc is hit, and its
 * dents and scorch marks (a sheet of `ARMOR_STAGES` frames) as its integrity drops.
 */
export class Plate {
  /** Each part's rest position in the hull. */
  private readonly rest: { x: number; y: number }[];
  /** The wear overlay's rest position across the hull (it sits at 0 along it). */
  private readonly y: number;
  private shake = 0;
  private readonly flash = new HitFlash();

  /**
   * @param wear dents and scorch marks (none on the plow, which shows its stub).
   * @param axis it shakes along the hull (front, rear) or across it (the flank tread pods).
   */
  constructor(
    private readonly parts: Part[],
    private readonly wear: Phaser.GameObjects.Image | null,
    private readonly axis: 'x' | 'y',
  ) {
    this.rest = parts.map((p) => ({ x: p.x, y: p.y }));
    this.y = wear?.y ?? 0;
  }

  /** @param dull a hit the armor bore: a duller flash (`HitFlash`). */
  hit(dull = false): void {
    this.shake = SHAKE_SECONDS;
    this.flash.hit(dull);
  }

  /**
   * @param integrity what's left of it (0..1), for its wear.
   * @param hullX the whole hull's shake this frame, which the plate rides.
   * @param white the whole hull's flash this frame (a hit from above, the reactor's strobe), at its strength for `whiteOut`.
   * @param judder badly damaged treads shake a flank plate across the hull (0 or 1 px).
   */
  update(integrity: number, dt: number, hullX: number, white: number, judder: number): void {
    this.shake = Math.max(0, this.shake - dt);
    const lit = Math.max(white, this.flash.step(dt));
    let dx = hullX;
    let dy = 0;
    if (this.shake > 0) this.axis === 'x' ? (dx += jolt()) : (dy += jolt());
    if (this.axis === 'y') dy += (this.y < 0 ? -1 : 1) * judder;
    const stage = armorStage(integrity);
    this.wear?.setVisible(stage > 0).setPosition(dx, this.y + dy);
    if (stage > 0) this.wear?.setFrame(stage - 1);
    for (const [i, part] of this.parts.entries()) {
      part.setPosition(this.rest[i]!.x + dx, this.rest[i]!.y + dy);
      whiteOut(part, lit);
    }
    if (this.wear) whiteOut(this.wear, lit);
  }
}

/** The reactor's glow sputters: a frame in `chance` drops to `alpha` while the reactor is badly hurt or the capacitor runs dry. */
export const SPUTTER = { chance: 0.15, alpha: 0.2 };

/**
 * What the reactor's glow shows from the sim's state: its alpha with the capacitor's charge and a
 * slow pulse, whether it sputters (badly hurt, or the capacitor near dry), and the blaze while the
 * reactor's fuse burns. Shared by the picture (`pulseGlow`, which rolls the sputter and the blaze's
 * swell) and its light (render/light/drawn.ts `reactorLight`, which takes neither roll).
 */
export function glowShown(b: BehemothState, time: number): { alpha: number; sputters: boolean; blaze: boolean } {
  const charge = b.power.max > 0 ? b.power.stored / b.power.max : 0;
  return { alpha: 0.35 + 0.35 * charge + 0.15 * Math.sin(time * 2.5), sputters: fraction(b.reactor) < 0.3 || charge < 0.1, blaze: b.reactorFuse !== null };
}

/**
 * The reactor's glow: pulses with the capacitor's charge, flickers when the reactor is badly hurt
 * or the capacitor runs dry, blazes when it's going.
 */
export function pulseGlow(glow: Phaser.GameObjects.Image, b: BehemothState, time: number): void {
  const g = glowShown(b, time);
  const sputter = g.sputters && Math.random() < SPUTTER.chance;
  if (g.blaze) glow.setScale(1.5 + Math.random()).setAlpha(1);
  else glow.setScale(1).setAlpha(sputter ? SPUTTER.alpha : g.alpha);
}

/** Sim position of the ECM radome sprite (hull space) for the pose last drawn; null without either. */
export function radomeWorld(radome: { x: number; y: number } | null, at: Pose | null): { x: number; y: number } | null {
  if (!radome || !at) return null;
  const c = Math.cos(at.heading);
  const s = Math.sin(at.heading);
  return { x: at.x + radome.x * c - radome.y * s, y: at.y + radome.x * s + radome.y * c };
}

/** A tread pod for `TreadPods`: its sprite (a `<key>` sheet, with a `<key>_wreck`), placed in the hull. */
export interface PodSpec {
  sprite: Phaser.GameObjects.Sprite;
  key: string;
  /** The drive set it belongs to (wrecked with it). */
  set: ComponentId;
  /** Which of the two thrown-track shapes it drops, so neighbours and the sides don't mirror. */
  shape: 'a' | 'b';
}

/**
 * A wrecked pod's track coming off (`THROWN.shed`): how much is laid on the ground behind and the
 * last place a section went; `done` once it's all off, `inPlace` if the rest dropped beside the pod.
 */
interface Shed {
  laid: number;
  last: { x: number; y: number } | null;
  done: boolean;
  inPlace: boolean;
  links: Phaser.GameObjects.Image[];
}

const freshShed = (): Shed => ({ laid: 0, last: null, done: false, inPlace: false, links: [] });

interface Pod extends PodSpec {
  /** The pieces drawn beside it when the track drops where it is (`bh_track_trail_*`, `bh_track_curl_*`). */
  thrown: Phaser.GameObjects.Image[];
  side: number;
  /** Where the track leaves the rear sprocket, in hull space. */
  sprocket: { x: number; y: number };
  /** Where the back of the pod sits in the hull (track marks and dust come off it). */
  rear: { x: number; y: number };
  shed: Shed;
}

/** Track marks every this many px of travel. */
const MARK_SPACING = 3;
/** Dust off each pod every this many seconds at cruise. */
const DUST_EVERY = 0.18;

/**
 * Tread pods (each drawn for the top side, a bottom one flipped): the links run with ground
 * distance; a wrecked set's pods shed their track as the hull drives on, then stand bare, and a
 * hull stopped first drops it beside them. Working pods leave track marks and kick up dust (spray
 * in water). Their positions are the hull's to set (the flank plates shake them).
 */
export class TreadPods {
  /** Each pod's thrown track: on the ground, under everything else in the hull's container. */
  readonly thrown: Phaser.GameObjects.Image[];
  private readonly pods: Pod[];
  private dist = 0;
  private lastX: number;
  private lastY: number;
  /** Ground marks: distance since the last row was stamped, and where the hull was. */
  private sinceMark = 0;
  private markX: number | null = null;
  private markY = 0;
  private dustTimer = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    b: BehemothState,
    specs: PodSpec[],
  ) {
    this.pods = specs.map((spec): Pod => {
      const t = spec.sprite;
      const side = t.flipY ? 1 : -1;
      // Where the track runs, at the pod's outer edge: links in its outer rows (1 to 3).
      const y = t.y + side * (t.height / 2 - 2);
      // Drawn for the top side; the bottom side's is mirrored about where it meets the pod.
      const piece = (key: 'trail' | 'curl', x: number) => {
        const d = THROWN[key];
        return scene.add
          .image(x, y, `bh_track_${key}_${spec.shape}`)
          .setOrigin((d.at.x + 0.5) / d.w, (d.at.y + 0.5) / d.h)
          .setScale(1, -side)
          .setVisible(false);
      };
      return {
        ...spec,
        thrown: [piece('trail', -t.width / 2 + 1), piece('curl', t.width / 2 - 1)],
        side,
        sprocket: { x: -t.width / 2 + 1, y },
        rear: { x: -t.width / 2 + 2, y: t.y },
        shed: freshShed(),
      };
    });
    this.thrown = this.pods.flatMap((p) => p.thrown);
    this.lastX = b.x;
    this.lastY = b.y;
  }

  /** Whether a pod's drive set is wrecked. */
  private wrecked(b: BehemothState, pod: Pod): boolean {
    return (component(b, pod.set)?.hp ?? 1) <= 0;
  }

  update(b: BehemothState, at: Pose, frames: number): void {
    // Links advance with ground distance, so their animation speed matches ground speed.
    this.dist += Math.hypot(at.x - this.lastX, at.y - this.lastY);
    this.lastX = at.x;
    this.lastY = at.y;
    const frame = Math.floor(this.dist) % frames;
    // A wrecked set sheds its track: while the hull drives on, the links keep running round the
    // wheels and spin off the back, left lying on the ground behind; then the pods stand bare. If the
    // hull is stopped (immobilized) the rest drops where it is, beside the pod.
    const moving = Math.hypot(b.vx, b.vy) > 1;
    for (const pod of this.pods) {
      const wrecked = this.wrecked(b, pod);
      if (!wrecked) pod.shed = freshShed();
      else if (!pod.shed.done) this.shed(pod, at, moving);
      const bare = wrecked && pod.shed.done;
      retexture(pod.sprite, bare ? `${pod.key}_wreck` : pod.key);
      if (!bare) pod.sprite.setFrame(frame);
      for (const t of pod.thrown) t.setVisible(bare && pod.shed.inPlace);
    }
  }

  /** Lay the next of a wrecked pod's track on the ground behind it, as the sprocket moves on (`THROWN.shed`). */
  private shed(pod: Pod, at: Pose, moving: boolean): void {
    const s = pod.shed;
    const g = THROWN.shed;
    if (!moving) {
      s.done = true;
      s.inPlace = s.laid < pod.sprite.width * g.length * 0.5;
      return;
    }
    const c = Math.cos(at.heading);
    const sn = Math.sin(at.heading);
    const p = { x: at.x + pod.sprocket.x * c - pod.sprocket.y * sn, y: at.y + pod.sprocket.x * sn + pod.sprocket.y * c };
    if (!s.last) {
      s.last = p;
      return;
    }
    const total = pod.sprite.width * g.length;
    let { x: lx, y: ly } = s.last;
    let d = Math.hypot(p.x - lx, p.y - ly);
    while (d >= g.step && s.laid < total) {
      const ux: number = (p.x - lx) / d;
      const uy: number = (p.y - ly) / d;
      lx += ux * g.step;
      ly += uy * g.step;
      s.laid += g.step;
      d -= g.step;
      // Where it broke apart: a gap of a link or two.
      const gap = Math.abs(s.laid - total * g.breakAt) < g.step * 1.5;
      if (gap) continue;
      const off = g.wander * Math.sin(s.laid / 9 + pod.side);
      const x = lx - uy * off;
      const y = ly + ux * off;
      const link = this.scene.add.image(viewX(x, y), viewY(x), 'bh_track_laid').setRotation(viewAngle(Math.atan2(uy, ux))).setDepth(1.5);
      // It never moves again: its heights are worked once and kept.
      lightPilot()!.still(link, false);
      s.links.push(link);
    }
    s.last = { x: lx, y: ly };
    if (s.laid >= total) s.done = true;
  }

  /** Rear of each working pod in sim space (a wrecked set's pods leave no marks, dust, or wake). */
  private rears(b: BehemothState): { x: number; y: number }[] {
    const c = Math.cos(b.heading);
    const s = Math.sin(b.heading);
    return this.pods.filter((p) => !this.wrecked(b, p)).map(({ rear: { x: lx, y: ly } }) => ({ x: b.x + lx * c - ly * s, y: b.y + lx * s + ly * c }));
  }

  /** Track marks behind the working pods (none in water), and dust off them (spray in water). */
  ground(b: BehemothState, dt: number, g: Ground): void {
    if (this.markX !== null) this.sinceMark += Math.hypot(b.x - this.markX, b.y - this.markY);
    this.markX = b.x;
    this.markY = b.y;
    while (this.sinceMark >= MARK_SPACING) {
      this.sinceMark -= MARK_SPACING;
      for (const p of this.rears(b)) if (!g.wet(p.x, p.y)) g.mark(p.x, p.y, b.heading, 'trackmark');
    }
    this.dustTimer -= dt * (b.vx / b.chassis.speed.cruise);
    if (b.vx > 1 && this.dustTimer <= 0) {
      this.dustTimer = DUST_EVERY;
      for (const r of this.rears(b)) (g.wet(r.x, r.y) ? g.spray(r.x, r.y) : g.dust(r.x, r.y));
    }
  }
}

/** Ring buffer of decals on the ground (track marks, footprints), under everything. */
export class GroundMarks {
  private readonly pool: Phaser.GameObjects.Image[] = [];
  private next = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly capacity: number,
  ) {}

  stamp(x: number, y: number, heading: number, key: string): void {
    let img = this.pool[this.next];
    if (!img) {
      img = this.scene.add.image(x, y, key).setDepth(1);
      this.pool[this.next] = img;
    }
    retexture(img, key);
    img.setPosition(viewX(x, y), viewY(x)).setRotation(viewAngle(heading));
    this.next = (this.next + 1) % this.capacity;
  }
}
