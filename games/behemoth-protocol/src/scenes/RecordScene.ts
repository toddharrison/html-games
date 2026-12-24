import Phaser from 'phaser';
import { RESOLUTION } from '../config';
import { COMMENDATION_ROWS } from '../content/commendations';
import { ENEMIES } from '../content/enemies';
import type { RecordKind } from '../content/recognition';
import { TRIAL_IDS } from '../content/trials';
import { keyLabel } from '../input/gamepad';
import { WheelRows } from '../input/listScroll';
import { padMenu } from '../input/padMenu';
import { MONO } from '../render/oldPictures/monolithArt';
import { outsideKey } from '../render/light/lightSwitch';
import { hex, PAL } from '../render/palette';
import { ENEMY_ART, PD_MOUNT } from '../render/oldPictures/placeholder';
import { arsenalLine, commendationLine, groupLine, kindLine, lastFirst, PAGE_HEIGHTS, RECOGNITION_ROWS, recordFrame, ROW_H, rowsShown, SPRITE_W, totalsLine, trialLine } from '../render/text/recordLayout';
import { CHAR_W, LINE_H } from '../render/text/textLayout';
import { below, uiText, type TextStyle } from '../render/text/uiText';
import { arsenalOf, identified, isSeen } from '../sim/record';
import { eraseRecord, markRecordViewed, pageRecord, recordOverridden } from './record';
import { fitCamera } from './screen';

type Page = 'recognition' | 'commendations' | 'trials';

const PAGES: readonly { id: Page; name: string }[] = [
  { id: 'recognition', name: 'Recognition' },
  { id: 'commendations', name: 'Commendations' },
  { id: 'trials', name: 'Field trials' },
];

/** What erasing the record takes with it, as the confirm says it (SPEC §9.1 "Starting over"). */
const ERASE_QUESTION = 'Erase the record?';
const ERASE_WARNING = 'Every commendation, count, identification, and field trial is lost. Everything it opened locks again. The score list and the survivors are cleared, and the run under way ends.';
/** Said under the warning while a dev switch (`?record=`, `?commend=`) is on: then nothing saved is touched. */
const ERASE_DEV_NOTE = "Dev switch on: only this page's record is emptied. Nothing saved is touched.";

/** The flat colour an unseen kind's sprite is filled with: a dark silhouette on the screen's dark ground. */
const SILHOUETTE = PAL.hudLine;

/**
 * The service record (SPEC §9.1), opened from the title, which sleeps under it. A header of totals;
 * three pages, Recognition (every kind of enemy, its sprite or a dark silhouette), Commendations
 * (the deeds, lit when earned), and Field trials (the weapons opened by using them), switched by left/right, a click on a tab, or the pad; each list
 * scrolls a row at a time by up/down, the wheel, or the pad, and a page at a time by Page Up/Down.
 * Esc, B, or the Back button wakes the title as it was. *Erase record* (X, or its button) asks
 * first, with *Keep the record* under the cursor; erased, the way back starts the title afresh, so
 * it reads the score list and the run save again. The text and the layout are `render/text/recordLayout.ts`.
 */
export class RecordScene extends Phaser.Scene {
  private page: Page = 'recognition';
  /** Each page's first row shown. */
  private first: Record<Page, number> = { recognition: 0, commendations: 0, trials: 0 };
  /** The erase confirm, while it's up: the answer under the cursor (0: keep the record, 1: erase it). */
  private asking: 0 | 1 | null = null;
  /** The record was erased here: the title is started afresh on the way back. */
  private erased = false;
  private wheel = new WheelRows();
  /** Everything drawn, rebuilt on every change. */
  private ui: Phaser.GameObjects.GameObject[] = [];

  constructor() {
    super('record');
  }

  init(): void {
    this.page = 'recognition';
    this.first = { recognition: 0, commendations: 0, trials: 0 };
    this.asking = null;
    this.erased = false;
    this.wheel = new WheelRows();
    this.ui = [];
  }

  create(): void {
    fitCamera(this);
    markRecordViewed();
    this.add.rectangle(0, 0, RESOLUTION.width, RESOLUTION.height, hex(PAL.hudBg)).setOrigin(0, 0);

    const kb = this.input.keyboard!;
    const keys = (names: string[], fn: () => void) => names.forEach((k) => kb.on(`keydown-${k}`, fn));
    keys(['ESC', 'BACKSPACE'], () => (this.asking !== null ? this.answer(0) : this.back()));
    keys(['ENTER', 'SPACE'], () => this.asking !== null && this.answer(this.asking));
    keys(['X'], () => this.ask());
    keys(['UP', 'W'], () => this.move(-1));
    keys(['DOWN', 'S'], () => this.move(1));
    keys(['LEFT', 'A'], () => this.turn(-1));
    keys(['RIGHT', 'D', 'TAB'], () => this.turn(1));
    keys(['PAGE_UP'], () => this.scroll(-this.pageRows()));
    keys(['PAGE_DOWN'], () => this.scroll(this.pageRows()));
    keys(['HOME'], () => this.scroll(-Infinity));
    keys(['END'], () => this.scroll(Infinity));
    this.input.on('wheel', (p: Phaser.Input.Pointer, _over: unknown, _dx: number, dy: number) => {
      if (this.asking !== null) return;
      const rows = this.wheel.step(dy, (p.event as WheelEvent).deltaMode);
      if (rows !== 0) this.scroll(rows);
    });
    // The pad: the D-pad or left stick scrolls (up/down) and turns the page (left/right), B goes
    // back, X erases; in the confirm, any direction moves between the answers and A gives it.
    padMenu(
      this,
      {
        a: () => this.asking !== null && this.answer(this.asking),
        b: () => (this.asking !== null ? this.answer(0) : this.back()),
        x: () => this.ask(),
        up: () => this.move(-1),
        down: () => this.move(1),
        left: () => this.turn(-1),
        right: () => this.turn(1),
      },
      () => this.draw(),
    );
    this.draw();
  }

  /** Up or down: a row of the list, or the other answer in the confirm. */
  private move(d: number): void {
    if (this.asking !== null) this.pick(this.asking === 0 ? 1 : 0);
    else this.scroll(d);
  }

  /** Left or right: the next page, or the other answer in the confirm. */
  private turn(d: number): void {
    if (this.asking !== null) {
      this.move(d);
      return;
    }
    const i = PAGES.findIndex((p) => p.id === this.page);
    this.show(PAGES[(i + d + PAGES.length) % PAGES.length]!.id);
  }

  private show(page: Page): void {
    if (this.asking !== null || page === this.page) return;
    this.page = page;
    this.draw();
  }

  /** Moves the list by `rows` (+ is down), never past either end. */
  private scroll(rows: number): void {
    if (this.asking !== null) return;
    const last = lastFirst(PAGE_HEIGHTS[this.page], this.frame().list.h);
    const next = Math.max(0, Math.min(last, this.first[this.page] + rows));
    if (next === this.first[this.page]) return;
    this.first[this.page] = next;
    this.draw();
  }

  /** Rows a Page Up or Down moves: all but one of those on screen, so one stays in view. */
  private pageRows(): number {
    return Math.max(1, rowsShown(PAGE_HEIGHTS[this.page], this.first[this.page], this.frame().list.h) - 1);
  }

  private frame() {
    return recordFrame(RESOLUTION.width, RESOLUTION.height);
  }

  private ask(): void {
    if (this.asking !== null) return;
    this.asking = 0;
    this.draw();
  }

  private pick(answer: 0 | 1): void {
    this.asking = answer;
    this.draw();
  }

  /** The confirm's answer: 0 keeps the record, 1 erases it (`eraseRecord`). */
  private answer(answer: 0 | 1): void {
    this.asking = null;
    if (answer === 1) {
      eraseRecord();
      this.erased = true;
      this.first = { recognition: 0, commendations: 0, trials: 0 };
    }
    this.draw();
  }

  /** To the title: woken as it was, or, after an erase, started afresh (no scores, no run to continue). */
  private back(): void {
    if (this.erased) {
      this.scene.start('title');
      return;
    }
    this.scene.wake('demo');
    this.scene.wake('title');
    this.scene.stop();
  }

  private text(x: number, y: number, s: string, color: string = PAL.hudText, style: TextStyle = {}): Phaser.GameObjects.BitmapText {
    const t = uiText(this, x, y, s, { color, ...style });
    this.ui.push(t);
    return t;
  }

  /**
   * A button in the depot's look: a filled bar with its label. `lit`: drawn as the one chosen (a
   * page's tab, the answer under the cursor). Clicks are deferred a tick: they redraw, and this with it.
   */
  private button(x: number, y: number, label: string, lit: boolean, onClick: () => void, color: string = PAL.hudText): number {
    const w = label.length * CHAR_W + 5;
    const bg = this.add.rectangle(x, y, w, 11, hex(lit ? PAL.hudDim : PAL.hudLine), lit ? 0.6 : 1).setOrigin(0, 0);
    bg.setInteractive({ useHandCursor: true });
    bg.on('pointerover', () => bg.setFillStyle(hex(PAL.hudDim), 0.8));
    bg.on('pointerout', () => bg.setFillStyle(hex(lit ? PAL.hudDim : PAL.hudLine), lit ? 0.6 : 1));
    bg.on('pointerdown', () => this.time.delayedCall(0, onClick));
    this.ui.push(bg);
    this.text(x + 3, y + 3, label, lit ? PAL.glow : color);
    return w;
  }

  private draw(): void {
    for (const o of this.ui) o.destroy();
    this.ui = [];
    const { width } = RESOLUTION;
    const f = this.frame();
    const record = pageRecord();
    const rule = (y: number) => this.ui.push(this.add.rectangle(f.margin, y, width - 2 * f.margin, 1, hex(PAL.hudLine)).setOrigin(0, 0));

    // The header: the title, and the totals at the right of the same band.
    const title = this.text(f.margin, f.titleY, 'Service record', PAL.glow, { scale: 2 });
    this.text(width - f.margin, f.totalsY, totalsLine(record), PAL.hudText, { align: 'right', width: width - 2 * f.margin - title.width - 3 * CHAR_W, lines: 1 });
    rule(f.headRule);

    // The pages' tabs, and the page's count at the right.
    let x = f.margin;
    for (const p of PAGES) x += this.button(x, f.tabsY, p.name, p.id === this.page, () => this.show(p.id), PAL.hudDim) + 4;
    const n = identified(record);
    const count = { recognition: `Identified ${n.have} of ${n.of}`, commendations: null, trials: arsenalLine(arsenalOf(record)) }[this.page];
    if (count) {
      this.text(width - f.margin, f.tabsY + 3, count, PAL.hudText, { align: 'right', width: width - x - f.margin, lines: 1 });
    }
    rule(f.tabsRule);

    // The list, from its first row shown, as many rows as fit; the erase confirm takes its place.
    if (this.asking === null) {
      const heights = PAGE_HEIGHTS[this.page];
      const first = this.first[this.page];
      const shown = rowsShown(heights, first, f.list.h);
      let y = f.list.y;
      for (let i = first; i < first + shown; i++) {
        if (this.page === 'recognition') this.recognitionRow(i, y);
        else if (this.page === 'commendations') this.commendationRow(i, y);
        else this.trialRow(i, y);
        y += heights[i]!;
      }
      this.gutter(heights.length, first, shown);
    }

    // The footer: back at the left, erase at the right, the keys (or what just happened) between.
    rule(f.footerY - 3);
    const backW = this.button(f.margin, f.footerY, `${keyLabel('Esc', 'B')} - back`, false, () => this.back());
    const erase = 'X - erase record';
    const eraseW = erase.length * CHAR_W + 5;
    this.button(width - f.margin - eraseW, f.footerY, erase, false, () => this.ask(), PAL.hudDim);
    const hint = this.erased ? 'Record erased.' : 'Left/Right - page    Up/Down - scroll';
    this.text(width / 2, f.footerY + 3, hint, this.erased ? PAL.amber : PAL.hudDim, { align: 'center', width: width - 2 * f.margin - 2 * Math.max(backW, eraseW) - 8, lines: 1 });

    if (this.asking !== null) this.confirm(this.asking);
  }

  /** A row of the Recognition page: a group's heading, or a kind with its sprite (or silhouette). */
  private recognitionRow(i: number, y: number): void {
    const f = this.frame();
    const row = RECOGNITION_ROWS[i]!;
    if ('group' in row) {
      const t = this.text(f.margin, y + 4, groupLine(pageRecord(), row.group), PAL.glow);
      this.ui.push(this.add.rectangle(f.margin + t.width + 2 * CHAR_W, y + 6, f.list.w - t.width - 2 * CHAR_W, 1, hex(PAL.hudLine)).setOrigin(0, 0));
      return;
    }
    const record = pageRecord();
    const seen = isSeen(record, row.kind);
    this.ui.push(this.add.rectangle(f.margin, y, f.list.w, ROW_H.kind - 1, hex(PAL.hudLine), 0.35).setOrigin(0, 0));
    this.sprite(row.kind, f.margin, y, seen);
    const line = kindLine(record, row.kind);
    const tx = f.kindText.x;
    const textW = f.list.x + f.list.w - tx - 3;
    const top = y + (line.advice ? 4 : 8);
    this.text(tx, top, line.name, seen ? PAL.hudText : PAL.hudDim, { width: textW, lines: 1 });
    if (line.destroyed) this.text(tx + textW, top, line.destroyed, PAL.hudDim, { align: 'right', width: textW, lines: 1 });
    if (line.advice) this.text(tx, top + LINE_H + 2, line.advice, PAL.hudDim, { width: textW, lines: 1 });
  }

  /**
   * A kind's sprite in the box at the left of its row, as it's drawn in battle (its body, turrets,
   * and point defense, unturned: nose to the right), shrunk by a whole factor if it's too big; the
   * Monolith by its bow. Unseen, every part is filled flat dark: a silhouette. In the pictures kept
   * for the screens outside the battle (`outsideKey`), lit once by the fixed light from the upper
   * left at every quality: a battle's own are lit pictures, flat with no light on them, and the
   * title's attract battle has them in under the same keys.
   */
  private sprite(kind: RecordKind, x: number, y: number, seen: boolean): void {
    const boxH = ROW_H.kind;
    const parts: Phaser.GameObjects.Image[] = [];
    const image = (px: number, py: number, key: string) => this.add.image(px, py, outsideKey(this.textures, key));
    if (kind === 'monolith') {
      // Its bow: the teeth, and the glacis with its lamps, the middle of it as wide as the box.
      const cut = (MONO.w - SPRITE_W) / 2;
      parts.push(image(x - cut, y, 'mono_body').setOrigin(0, 0).setCrop(cut, 0, SPRITE_W, boxH - 1));
      this.ui.push(parts[0]!);
    } else {
      const art = ENEMY_ART[kind];
      const def = ENEMIES[kind];
      const at = (px: number, py: number, key: string, pivotX: number, w: number) => image(px, py, key).setOrigin(pivotX / w, 0.5);
      // A trapdoor team shown up out of its pit, not as the lid it hides under.
      parts.push(image(0, 0, art.lid?.open ?? art.body));
      if (art.turret) parts.push(at(0, 0, art.turret.key, art.turret.pivotX, art.turret.w));
      (art.extra ?? []).forEach((t, k) => {
        const p = def.turrets?.[k]?.pivot ?? { x: 0, y: 0 };
        parts.push(at(p.x, p.y, t.key, t.pivotX, t.w));
      });
      if (art.pd && def.pointDefense) parts.push(at(art.pd.x, 0, art.pd.key ?? 'pd_mount', PD_MOUNT.pivotX + 0.5, PD_MOUNT.w));
      const unit = this.add.container(0, 0, parts);
      const b = unit.getBounds();
      const scale = 1 / Math.ceil(Math.max(1, b.width / SPRITE_W, b.height / boxH));
      unit.setScale(scale).setPosition(Math.round(x + SPRITE_W / 2 - b.centerX * scale), Math.round(y + boxH / 2 - b.centerY * scale));
      this.ui.push(unit);
    }
    if (!seen) for (const p of parts) p.setTint(hex(SILHOUETTE)).setTintMode(Phaser.TintModes.FILL);
  }

  /** A row of the Commendations page: a mark and a name for each (lit when earned), the deed, and what it authorizes. */
  private commendationRow(i: number, y: number): void {
    const f = this.frame();
    const line = commendationLine(pageRecord(), COMMENDATION_ROWS[i]!);
    const right = f.list.x + f.list.w - 3;
    const textW = right - f.commendText.x;
    let x = f.margin + 2;
    for (const n of line.names) {
      this.mark(x, y + 3, n.earned);
      const t = this.text(x + 7, y + 3, n.text, n.earned ? PAL.glow : PAL.hudDim, { lines: 1 });
      x = Math.round(t.x + t.width) + 3 * CHAR_W;
    }
    if (line.status) this.text(right, y + 3, line.status, line.earned ? PAL.amber : PAL.hudDim, { align: 'right', width: textW, lines: 1 });
    const y2 = y + 3 + LINE_H + 2;
    const color = line.earned ? PAL.hudText : PAL.hudDim;
    this.text(f.commendText.x, y2, line.deed, color, { width: textW, lines: 1 });
    this.text(right, y2, line.authorizes, color, { align: 'right', width: textW, lines: 1 });
  }

  /** A row of the Field trials page (SPEC §9.2): a weapon, how its trial stands, and the goal (or, once open, what it's for). */
  private trialRow(i: number, y: number): void {
    const f = this.frame();
    const line = trialLine(arsenalOf(pageRecord()), TRIAL_IDS[i]!);
    const right = f.list.x + f.list.w - 3;
    const textW = right - f.commendText.x;
    const y2 = y + 3 + LINE_H + 2;
    this.mark(f.margin + 2, y + 3, line.open);
    this.text(f.commendText.x, y + 3, line.name, line.open ? PAL.glow : PAL.hudDim, { lines: 1 });
    this.text(right, y + 3, line.status, line.open ? PAL.amber : PAL.hudDim, { align: 'right', width: textW, lines: 1 });
    const size = this.text(right, y2, line.size, PAL.hudDim, { align: 'right', width: textW, lines: 1 });
    this.text(f.commendText.x, y2, line.text, line.open ? PAL.hudText : PAL.hudDim, { width: textW - size.width - 2 * CHAR_W, lines: 1 });
  }

  /** A row's mark: filled amber when done, an empty box when not. */
  private mark(x: number, y: number, done: boolean): void {
    const mark = this.add.rectangle(x, y, 5, 5, hex(PAL.amber), done ? 1 : 0).setOrigin(0, 0);
    if (!done) mark.setStrokeStyle(1, hex(PAL.hudDim));
    this.ui.push(mark);
  }

  /** The scroll gutter right of the list: a thumb on a track, where the window is in the list; nothing while it all fits. */
  private gutter(total: number, first: number, shown: number): void {
    if (shown >= total) return;
    const f = this.frame();
    const x = f.gutter.x + Math.floor(f.gutter.w / 2);
    this.ui.push(this.add.rectangle(x, f.list.y, 1, f.list.h, hex(PAL.hudLine)).setOrigin(0.5, 0));
    const thumbH = Math.max(4, Math.round((f.list.h * shown) / total));
    const thumbY = f.list.y + Math.round(((f.list.h - thumbH) * first) / Math.max(1, total - shown));
    this.ui.push(this.add.rectangle(f.gutter.x, thumbY, f.gutter.w, thumbH, hex(PAL.hudDim)).setOrigin(0, 0));
  }

  /** The erase confirm, over the page: what goes, and the two answers, `answer` under the cursor. */
  private confirm(answer: 0 | 1): void {
    const { width, height } = RESOLUTION;
    this.ui.push(this.add.rectangle(0, 0, width, height, hex(PAL.hudBg), 0.85).setOrigin(0, 0).setInteractive());
    const w = Math.min(300, width - 40);
    const x0 = Math.round((width - w) / 2);
    const pad = 8;
    const panel = this.add.rectangle(x0, 0, w, 0, hex(PAL.hudBg)).setOrigin(0, 0).setStrokeStyle(1, hex(PAL.hudDim));
    this.ui.push(panel);
    const inner = w - 2 * pad;
    const y0 = Math.round(height * 0.28);
    let y = below(this.text(x0 + pad, y0 + pad, ERASE_QUESTION, PAL.amber), 5);
    y = below(this.text(x0 + pad, y, ERASE_WARNING, PAL.hudText, { width: inner }), 5);
    if (recordOverridden()) y = below(this.text(x0 + pad, y, ERASE_DEV_NOTE, PAL.hudDim, { width: inner }), 5);
    y += 2;
    const answers = ['Keep the record', 'Erase it'];
    answers.forEach((label, k) => {
      const bx = x0 + pad + 2 * CHAR_W;
      this.button(bx, y, label, k === answer, () => this.answer(k as 0 | 1), k === 1 ? PAL.bad : PAL.hudText);
      if (k === answer) this.text(x0 + pad, y + 3, '>', PAL.glow);
      y += 14;
    });
    const hint = `${keyLabel('Enter', 'A')} - answer    ${keyLabel('Esc', 'B')} - keep it`;
    y = below(this.text(x0 + pad, y + 1, hint, PAL.hudDim, { width: inner, lines: 1 }), pad);
    // Sized once its text is in: drawn first, it sits under it.
    panel.setPosition(x0, y0).setSize(w, y - y0);
  }
}
