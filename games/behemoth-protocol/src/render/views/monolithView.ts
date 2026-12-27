import Phaser from 'phaser';
import { SCALE } from '../../content/tuning';
import type { MonolithState } from '../../sim/monolith';
import type { CommandState, MobileCommand } from '../../sim/objective';
import type { Effects } from '../effects/effects';
import { lampsShown, MONO, MONO_BAY, TREAD_RUN } from '../oldPictures/monolithArt';
import { lightPilot } from '../light/lightSwitch';
import { monolith as LIT_MONO } from '../lit/heights/monolith';
import { hex, PAL } from '../palette';
import { firstFit } from '../text/textLayout';
import { viewY } from '../../viewTransform';

/**
 * A Pursuit's Monolith on screen (SPEC §4.4): only ever its prow, one enormous tank across the
 * whole field at the frame's foot whenever it's inside the frame, covering everything behind its
 * line: a great tread down each edge of the field and its hull between them. The treads' links run
 * with the ground it covers, dust boils up off their fronts, and its
 * running lamps sweep from the middle out. Once it has destroyed itself it stands dark and burning
 * where it stopped until the hull leaves it behind. The sim's prow line is `MonolithState.x`;
 * render alone puts "behind" at the bottom of the screen.
 *
 * Also the pure parts the HUD and the scene use: the lead's readout and the post's, where the prow
 * sits in the frame, and when it counts as back in the frame.
 */

/**
 * Over the hull and its trailer (it rolls over a stopped one), under the night's veil (5.8) and the
 * fire, smoke, and dust over the field. Its lamps shine through the night, over the veil.
 */
const PROW_DEPTH = 5.5;
const LAMP_DEPTH = 5.9;

/**
 * The prow back in the frame (`prowInFrame`): once its teeth are `out` px under the foot it's out,
 * and it's back when `in` px of it show. `out` puts its line just past the sim's own edge for
 * giving the rear its room (`PURSUIT.frame.far`, 48 under the foot), so as the frame moves to and
 * from its rear anchor the prow is called neither out nor back. The battle opens with its teeth
 * 13 px in: in.
 */
const FRAME_EDGE = { out: 48, in: 12 };

/** Dust off the treads' fronts: seconds between puffs, the rolls a tread gets each time and the chance of each; now and then a clod. */
const DUST = { every: 0.05, rolls: 3, chance: 0.6, clod: 0.03 };

/** The wreck after its self-destruct: seconds it burns, then smolders; seconds between licks of fire and smoke. */
const WRECK = { burn: 9, every: 0.06 };

/** A bay standing open: its two warning lamps blink amber this many times a second. */
const BAY_BLINK = 5;

/** The lamps' sweep from the middle out: sweeps a second, and how long each lamp flares as it passes. */
const LAMP_SWEEP = { rate: 1.2, flare: 0.16 };

/** The lead readout's steps, as a share of the lead's ceiling: amber under `closing`, red under `close`. */
export const LEAD_STEPS = { closing: 0.5, close: 0.25 };

export type LeadLevel = 'clear' | 'closing' | 'close' | 'caught' | 'destroyed';

/** The color each step of the lead is shown in, the value and its bar. */
export const LEAD_COLOR: Record<LeadLevel, string> = { clear: PAL.good, closing: PAL.warn, close: PAL.bad, caught: PAL.bad, destroyed: PAL.glow };

export interface LeadReadout {
  label: string;
  value: string;
  level: LeadLevel;
  /** Its bar: the lead as a share of its ceiling. */
  fill: number;
}

/**
 * The HUD's lead (SPEC §10, the distance meter): in whole metres (`SCALE`), stepping up
 * through amber and red as it shrinks against its ceiling, CAUGHT when the prow is on the machine.
 * `lead` null: the Monolith has destroyed itself, and the readout ends with it.
 */
export function leadReadout(lead: number | null, ceiling: number, caught: boolean): LeadReadout {
  if (lead === null) return { label: 'Monolith', value: 'destroyed', level: 'destroyed', fill: 0 };
  if (caught) return { label: 'Lead', value: 'CAUGHT', level: 'caught', fill: 0 };
  const fill = Math.min(1, lead / ceiling);
  const level = fill < LEAD_STEPS.close ? 'close' : fill < LEAD_STEPS.closing ? 'closing' : 'clear';
  return { label: 'Lead', value: `${Math.ceil(lead / SCALE.unitsPerMetre)}m`, level, fill };
}

/** The post's state as its HUD row says it (a Decapitation post's words, but a post driven past is missed). */
const POST_WORDS: Record<CommandState, string> = { waiting: 'ahead', standing: 'standing', destroyed: 'destroyed', lost: 'missed' };

/**
 * A Pursuit's command post on the HUD: its state, and its name in full where the row has room (`chars`
 * across). The mobile one (`mobile`, every Pursuit's since Dec 22, 2026) in the words the Breach's
 * mobile post's row uses: parked or running while it stands, escaped if it got over the line first
 * (left behind or under the Monolith it is missed, as the static one).
 */
export function postReadout(state: CommandState, chars: number, mobile?: MobileCommand): { label: string; value: string; color: string } {
  let value = POST_WORDS[state];
  if (mobile && state === 'standing') value = mobile.state === 'running' ? 'running' : 'parked';
  if (mobile?.state === 'escaped' && state === 'lost') value = 'escaped';
  const color = state === 'destroyed' ? PAL.glow : state === 'lost' ? PAL.bad : PAL.amber;
  return { label: firstFit(mobile ? ['Mobile post', 'Post'] : ['Command post', 'Post'], chars - value.length - 1), value, color };
}

/**
 * The screen y (from the field's top) of the prow's teeth, its foremost pixels: the prow line at
 * `prowX` is `MONO.teeth` below them. `frameLeft` is the frame's trailing edge (the screen's
 * foot), `frameLen` its length. More than `frameLen`: wholly behind the frame.
 */
export function prowTop(prowX: number, frameLeft: number, frameLen: number): number {
  return frameLen - (prowX - frameLeft) - MONO.teeth;
}

/**
 * Whether the prow counts as in the frame, from where its teeth are (`prowTop`) and whether it
 * counted as in before (it does as the battle opens). It goes out only once it's well out of sight
 * and comes back only once it plainly shows, so a prow hovering at the foot isn't called back again
 * and again.
 */
export function prowInFrame(top: number, frameLen: number, was: boolean): boolean {
  return was ? top <= frameLen + FRAME_EDGE.out : top < frameLen - FRAME_EDGE.in;
}

export class MonolithView {
  private readonly body: Phaser.GameObjects.Image;
  /** The two treads, left then right: each its housing over its moving links. */
  private readonly treads: { housing: Phaser.GameObjects.Image; links: Phaser.GameObjects.TileSprite; x: number; linksX: number }[];
  private readonly lamps: Phaser.GameObjects.Graphics;
  /** The two bay mouths standing open (the lower sim y first), shown over their shut doors while the sim holds them open. */
  private readonly bays: Phaser.GameObjects.Image[];
  /** Where the hull's texture starts across the field (view x of its left edge). */
  private readonly left: number;
  /** The lamps between the treads at this field's width. */
  private readonly lit: readonly { x: number; y: number }[];
  /**
   * Whether the prow counts as in the frame, and whether it has been in it yet. A battle opens with
   * it under the frame's foot, running up (`MonolithState.enter`): out, and its first coming into
   * the frame is its entrance, not a return. A practice battle that opens on it opens with it in
   * (a far-off start goes out on the first look).
   */
  private inFrame: boolean;
  private arrived: boolean;
  private dustIn = 0;
  private wreckIn = 0;
  /** The battle's clock when it was first seen dead, for its wreck's fire. */
  private diedAt: number | null = null;

  /** @param entering the battle opens with the prow out of sight, making its entrance. */
  constructor(scene: Phaser.Scene, private readonly fieldW: number, entering = false) {
    this.inFrame = this.arrived = !entering;
    const t = MONO.tread;
    this.left = Math.round(fieldW / 2 - MONO.w / 2);
    this.lit = lampsShown(fieldW);
    this.body = scene.add.image(0, 0, 'mono_body').setOrigin(0, 0).setDepth(PROW_DEPTH).setVisible(false);
    // A tread at each edge of the field (the right one the left's texture flipped), its links' run under its housing.
    this.treads = [false, true].map((right) => ({
      housing: scene.add.image(0, 0, 'mono_tread').setOrigin(0, 0).setFlipX(right).setDepth(PROW_DEPTH + 0.02).setVisible(false),
      links: scene.add.tileSprite(0, 0, TREAD_RUN, MONO.h - t.front, 'mono_track').setOrigin(0, 0).setDepth(PROW_DEPTH + 0.01).setVisible(false),
      x: right ? fieldW - t.w : -t.margin,
      linksX: right ? fieldW - t.w + t.inner : t.outer,
    }));
    this.bays = MONO_BAY.at.map(() => scene.add.image(0, 0, 'mono_bay').setOrigin(0, 0).setDepth(PROW_DEPTH + 0.01).setVisible(false));
    this.lamps = scene.add.graphics().setDepth(LAMP_DEPTH).setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
    // Under the light it covers what it is over (the ground it razes, units under it, a caught hull's rear) and stands on its own foot, whatever the ground under it does.
    const light = lightPilot();
    for (const o of [this.body, ...this.treads.flatMap((t) => [t.housing, t.links]), ...this.bays]) {
      light?.covers(o);
      light?.rides(o, LIT_MONO.foot);
    }
  }

  /** True while the prow counts as in the frame (`prowInFrame`). */
  get seen(): boolean {
    return this.inFrame;
  }

  /**
   * Draws the prow with its line at `x` (the sim's, interpolated) against the frame's trailing edge
   * `frameLeft` (interpolated) and its length. Returns true on the frame it comes back into the
   * frame after being out of it.
   * @param time the battle's clock; @param dt this frame's seconds; @param fx where its dust and its wreck's fire go.
   */
  update(m: MonolithState, x: number, frameLeft: number, frameLen: number, time: number, dt: number, fx: Pick<Effects, 'treadDust' | 'plow' | 'flame' | 'heavySmoke' | 'ember'>): boolean {
    const top = prowTop(x, frameLeft, frameLen);
    const was = this.inFrame;
    this.inFrame = prowInFrame(top, frameLen, was);
    const back = !was && this.inFrame && this.arrived;
    this.arrived ||= this.inFrame;
    const shown = top < frameLen;
    this.body.setVisible(shown);
    this.lamps.setVisible(shown && m.alive);
    for (const t of this.treads) {
      t.housing.setVisible(shown);
      t.links.setVisible(shown);
    }
    this.bays.forEach((bay, i) => bay.setVisible(shown && m.doors[i]! > 0));
    if (!shown) return back;

    const y = viewY(x) - MONO.teeth;
    this.bays.forEach((bay, i) => bay.setPosition(this.bayX(i), y));
    this.body.setPosition(this.left, y);
    // The links along the top of each tread run forward with the machine as it comes on.
    for (const t of this.treads) {
      t.housing.setPosition(t.x, y);
      t.links.setPosition(t.linksX, y + MONO.tread.front);
      if (m.alive) t.links.tilePositionY = Math.round(x) % MONO.tread.link;
    }
    if (m.alive) {
      this.drawLamps(m, y, time);
      this.dust(x, dt, fx);
    } else {
      this.burn(m, time, dt, fx);
    }
    return back;
  }

  /** View x of bay mouth `i`'s left edge. */
  private bayX(i: number): number {
    return this.left + MONO.w / 2 + MONO_BAY.at[i]! - MONO_BAY.w / 2;
  }

  /** The running lamps, steady red, each flaring as a sweep from the middle passes it; and an open bay's two amber ones, blinking. */
  private drawLamps(m: MonolithState, y: number, time: number): void {
    const g = this.lamps.clear();
    if (Math.floor(time * BAY_BLINK * 2) % 2 === 0) {
      m.doors.forEach((open, i) => {
        if (open <= 0) return;
        for (const x of [this.bayX(i) - 4, this.bayX(i) + MONO_BAY.w + 2]) {
          g.fillStyle(hex(PAL.amber), 0.45).fillRect(x - 1, y + 4, 4, 4);
          g.fillStyle(hex(PAL.amber), 1).fillRect(x, y + 5, 2, 2);
        }
      });
    }
    const mid = MONO.w / 2;
    for (const l of this.lit) {
      const phase = (((time * LAMP_SWEEP.rate - Math.abs(l.x + 1 - mid) / mid) % 1) + 1) % 1;
      const flare = phase < LAMP_SWEEP.flare;
      const [x0, y0] = [this.left + l.x, y + l.y];
      g.fillStyle(hex(PAL.lamp), flare ? 0.55 : 0.25).fillRect(x0 - 1, y0 - 1, 4, 4);
      g.fillStyle(hex(flare ? PAL.lampHot : PAL.lamp), 1).fillRect(x0, y0, 2, 2);
    }
  }

  /** Dust thrown up off the fronts of the two treads (and now and then a clod of what they churn). */
  private dust(x: number, dt: number, fx: Pick<Effects, 'treadDust' | 'plow'>): void {
    this.dustIn -= dt;
    if (this.dustIn > 0) return;
    this.dustIn = DUST.every;
    for (const edge of [0, this.fieldW - MONO.tread.w]) {
      for (let i = 0; i < DUST.rolls; i++) {
        // Sim y is view x.
        const y = edge + Math.random() * MONO.tread.w;
        if (Math.random() < DUST.chance) fx.treadDust(x + 1, y);
        if (Math.random() < DUST.clod) fx.plow(x + 1, y, false);
      }
    }
  }

  /** The wreck: dark, its lamps out and treads still, burning along its face for a while and then smoking. */
  private burn(m: MonolithState, time: number, dt: number, fx: Pick<Effects, 'flame' | 'heavySmoke' | 'ember'>): void {
    if (this.diedAt === null) {
      this.diedAt = time;
      this.body.setTint(0x777777);
      for (const t of this.treads) {
        t.housing.setTint(0x777777);
        t.links.setTint(0x777777);
      }
      for (const bay of this.bays) bay.setTint(0x777777);
    }
    this.wreckIn -= dt;
    if (this.wreckIn > 0) return;
    this.wreckIn = WRECK.every;
    const burning = time - this.diedAt < WRECK.burn;
    // Somewhere along its face and its deck (sim: behind the line, across the field).
    const at = () => ({ x: m.x - Math.random() * 70, y: this.left + Math.random() * MONO.w });
    if (burning) {
      const p = at();
      fx.flame(p.x, p.y);
      if (Math.random() < 0.3) fx.ember(p.x, p.y);
    }
    if (Math.random() < (burning ? 0.7 : 0.25)) {
      const p = at();
      fx.heavySmoke(p.x, p.y);
    }
  }

  /**
   * The wreck's fire as its view burns it (`burn`), for its light (render/light/drawn.ts): where on
   * its face and deck its flames come from (sim coordinates) and the seconds of burning left; null
   * while it stands, and once it only smolders.
   */
  burningAt(m: MonolithState, time: number): { x0: number; x1: number; y0: number; y1: number; left: number } | null {
    if (this.diedAt === null || time - this.diedAt >= WRECK.burn) return null;
    return { x0: m.x - 70, x1: m.x, y0: this.left, y1: this.left + MONO.w, left: WRECK.burn - (time - this.diedAt) };
  }

  destroy(): void {
    this.body.destroy();
    for (const t of this.treads) {
      t.housing.destroy();
      t.links.destroy();
    }
    for (const bay of this.bays) bay.destroy();
    this.lamps.destroy();
  }
}
