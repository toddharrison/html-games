import type Phaser from 'phaser';
import type { BattleLayout } from '../../config';
import { SCALE } from '../../content/tuning';
import { START_X, type World } from '../../sim/world';
import { hex, PAL } from '../palette';
import { textWidth } from '../text/textLayout';
import { updateText, uiText } from '../text/uiText';

/**
 * The progress bar across the top of the battlefield (SPEC §10 "Progress bar", §15 "The progress
 * bar (Dec 22)"): a dim track the field's width that fills from the left as the hull drives from
 * where the battle began (`START_X`, where the hull starts and the battle's length is counted from)
 * to the extraction line, a brighter mark for the hull at the fill's end, and the metres left at
 * the right end. Part of the battle HUD (`Hud` makes it and draws it), so the title's attract
 * mode, which has no HUD, has none; neither has the endless run, which has no line.
 */

/** The right panel's `Exit Nm`: whole metres (`SCALE`) to the extraction line, rounded up, never below 0. */
export function exitMetres(w: World): number {
  return Math.max(0, Math.ceil((w.exitX - w.behemoth.x) / SCALE.unitsPerMetre));
}

/** How far along the battle is (0 at the start, 1 at the line and once extracted) and the metres left; null with no line (the endless run). */
export function progressReadout(w: World): { fill: number; metres: number } | null {
  if (!Number.isFinite(w.exitX)) return null;
  const fill = w.extractedAt !== null ? 1 : Math.max(0, Math.min(1, (w.behemoth.x - START_X) / (w.exitX - START_X)));
  return { fill, metres: exitMetres(w) };
}

/**
 * Inside the strip along the field's top edge that the arrows for what's ahead use (y 0 to 6) and
 * above the bot tag (y 8): the track and the metres share a centre with the arrows (y 3).
 */
const TRACK_Y = 2;
const TRACK_H = 3;
/** The hull's mark: two pixels wide, a pixel proud of the track above and below. */
const MARK_W = 2;
/** In from each side of the field, and between the track's end and the metres. */
const INSET = 2;
const GAP = 3;
/**
 * Over everything on the field, lit or not (the light at 5.75, the weather's veil and the
 * lightning flash up to 7.6, blasts up to 9), under the edge arrows (90), which draw over every
 * pixel of it, and under the rest of the HUD (100 and up).
 */
const DEPTH = 80;

export class ProgressBar {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly back: Phaser.GameObjects.Rectangle;
  private readonly metres: Phaser.GameObjects.BitmapText;
  /** The metres' room, set by the figure the battle starts with (the widest it will be: the hull never goes back). */
  private slot = -1;

  constructor(
    scene: Phaser.Scene,
    private readonly layout: BattleLayout,
  ) {
    const right = layout.fieldX + layout.fieldW - INSET;
    this.g = scene.add.graphics().setScrollFactor(0).setDepth(DEPTH);
    // A dark backing like the bot tag's, so the figure reads over snow or sand.
    this.back = scene.add.rectangle(right + 1, 0, 0, 7, hex(PAL.hudBg), 0.75).setOrigin(1, 0).setScrollFactor(0).setDepth(DEPTH).setVisible(false);
    this.metres = uiText(scene, right, TRACK_Y - 1, '', { color: PAL.hudText, align: 'right', width: layout.fieldW - 2 * INSET, lines: 1 })
      .setScrollFactor(0)
      .setDepth(DEPTH + 0.1)
      .setVisible(false);
  }

  update(w: World): void {
    const r = progressReadout(w);
    const g = this.g.clear();
    this.back.setVisible(!!r);
    this.metres.setVisible(!!r);
    if (!r) return;
    const label = `${r.metres}m`;
    if (this.slot < 0) {
      this.slot = textWidth(label);
      this.back.setSize(this.slot + 2, 7).setOrigin(1, 0);
    }
    updateText(this.metres, label);
    const x = this.layout.fieldX + INSET;
    const trackW = this.layout.fieldW - 2 * INSET - this.slot - GAP;
    const fillW = Math.round(trackW * r.fill);
    g.fillStyle(hex(PAL.hudLine)).fillRect(x, TRACK_Y, trackW, TRACK_H);
    g.fillStyle(hex(PAL.amber)).fillRect(x, TRACK_Y, fillW, TRACK_H);
    g.fillStyle(hex(PAL.amberHot)).fillRect(x + Math.max(0, Math.min(trackW - MARK_W, fillW - MARK_W)), TRACK_Y - 1, MARK_W, TRACK_H + 2);
  }
}
