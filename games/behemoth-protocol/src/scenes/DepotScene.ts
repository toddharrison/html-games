import { DEPOT, MASS, WADING } from '../content/tuning';
import Phaser from 'phaser';
import { RESOLUTION } from '../config';
import { ADDONS, type AddonDef } from '../content/addons';
import { ARC_NAMES, ARMOR_ARCS, CHASSIS, type ChassisDef, type CoreComponent, type DriveKind, type DriveSetDef, type HardpointSlotDef } from '../content/chassis';
import { DEPOT_ADDONS, DEPOT_GRADES, DEPOT_MODULES } from '../content/depot';
import { isDroneBay, moduleBlurb, moduleLoads, TRAILER_MODULES, type ModuleDef } from '../content/trailer';
import { ARMOR_GRADES, ARMOR_PARTS, armorArcsOf, armorKindLines, armorKindWord, armorName, GRADES, gradeBlurb, gradeName, trackMax, TRACKS, type Gen, type TrackId } from '../content/upgrades';
import { TRIALS } from '../content/trials';
import { firstGen, genOf, weaponAt, weaponName, weaponPrice, weaponShort } from '../content/weaponGens';
import { defaultBinding, isFireKey, SHELL_TYPES, shellsOf, WEAPONS, withShell, type Binding, type WeaponDef, type WeaponId } from '../content/weapons';
import { integrityColor } from '../render/hud/cutaway';
import { drawProfile, onHull, PROFILE_BOX, PROFILE_ORIGIN, type ProfileLabel, type ProfilePart } from '../render/depotProfile';
import { CHAR_W, charsIn, clipText, firstFit, fitRow, inline, LINE_H, wrapParts, wrapText } from '../render/text/textLayout';
import { loanWarning, priceText, WARNING_CHOICES, warningLayout, type WarningChoice } from '../render/text/loanWarning';
import { below, updateText, uiText, type TextStyle } from '../render/text/uiText';
import { hex, PAL } from '../render/palette';
import { allowedBindings, bayId, bayIndex, bayName, channelCost, deckId, deckIndex, deckName, defaultBindingFor, fireKeysOf, isRingMain, usesChannel } from '../sim/behemoth';
import {
  actionPrice,
  addonDef,
  ammoMissing,
  applyAction,
  areaMissing,
  areaOf,
  armorMissing,
  armorPrice,
  bayModule,
  bayPart,
  bindingOf,
  builtIn,
  channelsOf,
  damageOf,
  driveAreas,
  firesWithTurret,
  fits,
  fittedChassis,
  fullAmmo,
  loadOf,
  quote,
  shellOf,
  hasAsGood,
  ownDrive,
  slotsOf,
  spentIds,
  tracksOf,
  trailerDef,
  type DepotAction,
  type DepotArmorItem,
  type Load,
} from '../sim/depot';
import { isOpen, loanPassed } from '../sim/trials';
import { leaveDepot, unusedActionsWorth, type BehemothSnapshot, type RunState } from '../sim/run';
import { sectorLine } from './depotHeader';
import { checkpoint, enterNode, type RunContext } from './flow';
import { fitCamera } from './screen';
import { keyLabel, usingPad } from '../input/gamepad';
import { clampScroll, WheelRows } from '../input/listScroll';
import { PadCursor } from '../input/padCursor';
import { padMenu } from '../input/padMenu';
import { BotPace, botDriving, botLine, botLog } from '../input/botSwitch';
import { botDepotStep } from '../input/botRun';

/**
 * The depot between battles (SPEC §8.2): an exploded view of the Behemoth (render/depotProfile/)
 * with every part clickable. Selecting a part shows what can be done to it (repair, rearm, remove,
 * install from the stock); selecting a stock item shows where it fits. Each action is saved
 * straight away and can be undone until the Behemoth rolls out.
 */

type Selection =
  | { kind: 'part'; id: string }
  | { kind: 'stock'; index: number }
  | { kind: 'addon'; index: number }
  | { kind: 'module'; index: number }
  | { kind: 'grade'; index: number }
  /** The armor's grade for sale (SPEC §8.2a). */
  | { kind: 'armorGrade' }
  /** The weapon the depot offers on trial (SPEC §9.2). */
  | { kind: 'trial' }
  | null;

const CORE_INFO: Record<CoreComponent, [string, string]> = {
  treads: ['Treads', 'Speed and agility. All sets at zero: Immobilized.'],
  sensors: ['Sensors', 'Auto-weapon reach and the hidden-unit reveal radius.'],
  fireControl: ['Fire control', 'Accuracy on Auto, a channel for each weapon you put on Auto, and fire keys from Gen 2. Destroyed: weapons on Auto or a key go back to their trigger; built-in autos fire wilder.'],
  reactor: ['Reactor', 'Power output. Destroyed: the reactor detonates.'],
  magazine: ['Magazine', 'Holds the hull\'s missiles and shells. Destroyed with rounds in it: it cooks off inside the hull, and every round is lost.'],
};

/** A core component's name on this hull: the treads go by its drive's ("Legs", "Skirts"). */
function coreName(chassis: ChassisDef, comp: CoreComponent): string {
  return comp === 'treads' ? chassis.drive.noun : CORE_INFO[comp][0];
}

/** The role a weapon plays on each trigger. */
const ROLE_NAME: Record<Binding, string> = { lmb: 'Main', rmb: 'Secondary', space: 'Missile', key1: 'Key 1', key2: 'Key 2', key3: 'Key 3', auto: 'Auto' };
const KEY_BINDING_NAME: Record<Binding, string> = { lmb: 'LMB', rmb: 'RMB', space: 'SPC', key1: '1', key2: '2', key3: '3', auto: 'Auto' };
const PAD_BINDING_NAME: Record<Binding, string> = { lmb: 'RT', rmb: 'LT', space: 'RB', key1: 'D^', key2: 'D>', key3: 'DV', auto: 'Auto' };

/** A trigger's name: its mouse button or key, or its pad trigger once the pad is in use. */
function bindingName(b: Binding): string {
  return (usingPad() ? PAD_BINDING_NAME : KEY_BINDING_NAME)[b];
}

/** The bindings on the binding row's first line, each in its own column; the fire keys go on a second line under them, in the same group. */
const HAND_BINDINGS: readonly Binding[] = ['lmb', 'rmb', 'space', 'auto'];

/**
 * A weapon's role, by its default trigger: "Main (LMB)". In a slot, the slot's default, which can
 * differ from the weapon's own (the Carrier's island makes an autocannon its main gun, on LMB; a
 * coax puts an auto weapon on RMB).
 */
export function roleName(weapon: WeaponDef, slot?: HardpointSlotDef): string {
  const b = slot ? defaultBindingFor(weapon, slot) : defaultBinding(weapon);
  if (b === 'auto') return ROLE_NAME[b];
  return `${ROLE_NAME[b]} (${b === 'space' && !usingPad() ? 'Space' : bindingName(b)})`;
}

/** What the depot is opened with: the run, and for a practice depot the sector its stock was drawn for (0 for sector 1), which its header names beside the sector it stands in (`sectorLine`). */
export type DepotContext = RunContext & { sector?: number };

export class DepotScene extends Phaser.Scene {
  private ctx!: DepotContext;
  private history: RunState[] = [];
  private selection: Selection = null;
  private hover: string | null = null;
  private confirmLeave = false;
  /**
   * The warning before a passed trial's weapon goes back (`loanWarning`), while it's up: the answer
   * chosen (Enter gives it); null while it's down. Its buttons' boxes, to mark the one chosen.
   */
  private warning: WarningChoice | null = null;
  private warningBoxes: Partial<Record<WarningChoice, Phaser.GameObjects.Rectangle>> = {};
  /** How tight the selection's panel is drawn (`fitPanel`): 0 in full, 1 without the part's description, 2 without its mount's line too. */
  private tight = 0;
  /** While the selection's panel is being drawn: `over` is set when something in it passes the panel's foot. */
  private measuring = false;
  private over = false;
  private gone = false;
  private g!: Phaser.GameObjects.Graphics;
  private parts: ProfilePart[] = [];
  /** The profile's text, kept until it says something different. */
  private labels: Phaser.GameObjects.BitmapText[] = [];
  private labelKey = '';
  /** When the depot opened: the profile's clock starts there. */
  private opened = 0;
  /** Panel text and buttons, rebuilt on every change. */
  private ui: Phaser.GameObjects.GameObject[] = [];
  /** Mass and cruise readout; buttons that change the load preview their effect on it. */
  private loadText: Phaser.GameObjects.BitmapText | null = null;
  /** The For sale list's first shown row, when it has more rows than fit above the bottom edge. */
  private stockScroll = 0;
  /** Rows in the For sale list, and how many fit; set each time it's drawn. */
  private stockRows = { total: 0, visible: 0 };
  /** The For sale list's area, where the mouse wheel scrolls it. */
  private stockArea = { x: 0, y: 0, w: 0, h: 0 };
  private wheel = new WheelRows();
  /** The panel right of the profile: as wide as it was drawn for, or what the screen leaves it. */
  private readonly panel = { x: 362, w: Math.min(202, RESOLUTION.width - 362 - 12) };
  /**
   * A playtest bot at the controls (dev, `input/botSwitch.ts`): its pause; the action it has put on
   * screen, waiting to be taken (as JSON); why it chose it; whether the depot refused one (it rolls
   * out then); and the line under the footer that says so, with the rows it was drawn on.
   */
  private botPace = new BotPace();
  private botShown: string | null = null;
  private botWhy: string | null = null;
  private botRefused = false;
  private botText: Phaser.GameObjects.BitmapText | null = null;
  private botTextRows = 0;

  constructor() {
    super('depot');
  }

  init(data: DepotContext): void {
    this.ctx = data;
    this.history = [];
    this.selection = null;
    this.hover = null;
    this.confirmLeave = false;
    this.warning = null;
    this.warningBoxes = {};
    this.gone = false;
    this.stockScroll = 0;
    this.wheel = new WheelRows();
    this.labels = [];
    this.labelKey = '';
    this.botPace = new BotPace();
    this.botShown = null;
    this.botWhy = null;
    this.botRefused = false;
    this.botText = null;
    this.botTextRows = 0;
  }

  create(): void {
    fitCamera(this);
    const { width, height } = RESOLUTION;
    this.add.rectangle(0, 0, width, height, hex(PAL.hudBg)).setOrigin(0, 0);
    this.add.rectangle(this.panel.x - 6, 40, 1, height - 48, hex(PAL.hudLine)).setOrigin(0, 0);
    this.g = this.add.graphics();
    this.opened = this.time.now;
    // A lent weapon to settle, or one still on trial, is the first thing shown.
    if (this.run.loan) this.selection = { kind: 'part', id: this.run.loan.slot };

    // Under the warning the depot takes no input: its panel's buttons are the only thing to point at.
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (this.warning !== null) return;
      const id = this.partAt(p.worldX, p.worldY);
      if (id !== this.hover) {
        this.hover = id;
        this.drawMachine();
      }
    });
    this.input.on('pointerdown', (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (over.length > 0 || this.warning !== null) return;
      const id = this.partAt(p.worldX, p.worldY);
      if (id) this.select({ kind: 'part', id });
    });
    this.input.on('wheel', (p: Phaser.Input.Pointer, _over: unknown, _dx: number, dy: number) => {
      const a = this.stockArea;
      if (this.warning !== null) return;
      if (p.worldX < a.x || p.worldX > a.x + a.w || p.worldY < a.y || p.worldY > a.y + a.h) return;
      const rows = this.wheel.step(dy, (p.event as WheelEvent).deltaMode);
      if (rows !== 0) this.scrollStock(rows);
    });
    const kb = this.input.keyboard!;
    // Under the warning: Enter gives the answer chosen, Esc stays, the arrows and Tab choose.
    kb.on('keydown-ENTER', () => (this.warning !== null ? this.answer(this.warning) : this.leave()));
    kb.on('keydown-Z', () => this.undo());
    kb.on('keydown-BACKSPACE', () => this.undo());
    kb.on('keydown-ESC', () => (this.warning !== null ? this.answer('stay') : this.select(null)));
    for (const [key, d] of [['LEFT', -1], ['UP', -1], ['RIGHT', 1], ['DOWN', 1], ['TAB', 1]] as const) kb.on(`keydown-${key}`, () => this.moveWarning(d));
    // The pad: a cursor (left stick, D-pad jumps between buttons and parts, A clicks), the right
    // stick scrolls the For sale list, B clears the selection, Y undoes, Start rolls out. Under the
    // warning the cursor jumps between its buttons, B and Back stay, and Start gives the answer chosen.
    new PadCursor(this, () => this.clickTargets(), (rows) => this.scrollStock(rows));
    padMenu(
      this,
      {
        b: () => (this.warning !== null ? this.answer('stay') : this.select(null)),
        back: () => this.warning !== null && this.answer('stay'),
        y: () => this.undo(),
        start: () => (this.warning !== null ? this.answer(this.warning) : this.leave()),
      },
      () => this.refresh(),
    );
    this.refresh();
  }

  override update(_time: number, deltaMs: number): void {
    // The profile animates (its scan line, the reactor's beat, a fit's ghost).
    this.drawMachine();
    // The bot can be handed the controls, or lose them, at any moment (the dev console); a reason
    // that needs more rows than the footer left it moves the footer up.
    if (this.botRows() !== this.botTextRows) this.refresh();
    else if (this.botText) updateText(this.botText, botLine(this.botWhy));
    if (this.botPace.due(deltaMs / 1000)) this.botStep();
  }

  private get run(): RunState {
    return this.ctx.run;
  }

  private partAt(x: number, y: number): string | null {
    for (const p of this.parts) {
      const bx = PROFILE_ORIGIN.x + p.box.x;
      const by = PROFILE_ORIGIN.y + p.box.y;
      if (x >= bx - 2 && x <= bx + p.box.w + 2 && y >= by - 2 && y <= by + p.box.h + 2) return p.id;
    }
    return onHull(this.run.behemoth, x - PROFILE_ORIGIN.x, y - PROFILE_ORIGIN.y) ? 'armor' : null;
  }

  /** Centers of everything the pad cursor can jump to: the panel's buttons and the profile's parts. */
  private clickTargets(): { x: number; y: number }[] {
    const out: { x: number; y: number }[] = [];
    if (this.warning !== null) {
      for (const b of Object.values(this.warningBoxes)) out.push({ x: b.getBounds().centerX, y: b.getBounds().centerY });
      return out;
    }
    for (const o of this.ui) {
      if (!(o instanceof Phaser.GameObjects.Rectangle) || !o.input?.enabled) continue;
      const b = o.getBounds();
      out.push({ x: b.centerX, y: b.centerY });
    }
    for (const p of this.parts) out.push({ x: PROFILE_ORIGIN.x + p.box.x + p.box.w / 2, y: PROFILE_ORIGIN.y + p.box.y + p.box.h / 2 });
    return out;
  }

  /** Moves the For sale list by `rows` (+ is down); nothing when it all fits or it's at the end. */
  private scrollStock(rows: number): void {
    if (this.warning !== null) return;
    const next = clampScroll(this.stockScroll + rows, this.stockRows.total, this.stockRows.visible);
    if (next === this.stockScroll) return;
    this.stockScroll = next;
    this.refresh();
  }

  private select(sel: Selection): void {
    this.selection = sel;
    this.confirmLeave = false;
    this.refresh();
  }

  private act(action: DepotAction): void {
    const next = applyAction(this.run, action);
    if (next === this.run) return;
    this.history.push(this.run);
    this.ctx = { ...this.ctx, run: next };
    checkpoint(this.ctx);
    // After an install the stock item is gone; follow it onto the Behemoth.
    if (action.kind === 'install') this.selection = { kind: 'part', id: action.slot };
    if (action.kind === 'installAddon') this.selection = { kind: 'part', id: next.depot!.addons[action.stock]!.addon };
    if (action.kind === 'installModule') this.selection = { kind: 'part', id: typeof action.bay === 'number' ? bayId(action.bay) : action.bay };
    if (action.kind === 'installGrade') this.selection = { kind: 'part', id: 'armor' in action ? 'armor' : this.run.depot!.grades[action.stock]!.component };
    if (action.kind === 'removeAddon') this.selection = null;
    if (action.kind === 'borrow') this.selection = { kind: 'part', id: action.slot };
    this.confirmLeave = false;
    this.refresh();
  }

  private undo(): void {
    if (this.warning !== null) return;
    const prev = this.history.pop();
    if (!prev) return;
    this.ctx = { ...this.ctx, run: prev };
    checkpoint(this.ctx);
    this.confirmLeave = false;
    this.refresh();
  }

  /**
   * Asked to roll out (Roll out, Enter, Start): first what unused actions trade in for, then, with a
   * passed trial's weapon neither kept nor handed back, the warning that it goes back (opening on
   * Stay in depot); otherwise it rolls out.
   */
  private leave(): void {
    if (this.gone || this.warning !== null) return;
    if ((this.run.depot?.actions ?? 0) > 0 && !this.confirmLeave) {
      this.confirmLeave = true;
      this.refresh();
      return;
    }
    if (loanWarning(this.run)) {
      this.warning = 'stay';
      this.refresh();
      return;
    }
    this.rollOut();
  }

  /** Leaves the depot (`leaveDepot`: a passed loan not kept goes back, unused actions trade in). */
  private rollOut(): void {
    this.gone = true;
    // A practice depot's sector is its own: the run goes on without it.
    const { sector: _, ...ctx } = this.ctx;
    this.ctx = { ...ctx, run: leaveDepot(this.run) };
    checkpoint(this.ctx);
    enterNode(this, this.ctx);
  }

  /**
   * The warning's answer: keep the weapon as the depot's own Keep it does, then roll out (refused
   * while the salvage is short); hand it back by rolling out, as rolling out always did; or stay,
   * the depot as it was with the lent weapon's mount selected.
   */
  private answer(choice: WarningChoice): void {
    if (this.warning === null || this.gone) return;
    if (choice === 'stay') {
      this.warning = null;
      this.select({ kind: 'part', id: this.run.loan!.slot });
      return;
    }
    if (choice === 'keep') {
      const kept = applyAction(this.run, { kind: 'keepLoan' });
      if (kept === this.run) return;
      this.ctx = { ...this.ctx, run: kept };
    }
    this.warning = null;
    this.rollOut();
  }

  /** The warning's answer chosen moves `d` along its buttons (passing over Keep it while it can't be had); nothing while it's down. */
  private moveWarning(d: -1 | 1): void {
    if (this.warning === null) return;
    const open = WARNING_CHOICES.filter((c) => c !== 'keep' || loanWarning(this.run)?.canKeep);
    this.chooseWarning(open[(open.indexOf(this.warning) + d + open.length) % open.length]!);
  }

  /** Marks `choice` as the warning's answer chosen (the pointer over a button chooses it too). */
  private chooseWarning(choice: WarningChoice): void {
    this.warning = choice;
    for (const [c, box] of Object.entries(this.warningBoxes)) {
      if (c === choice) box.setStrokeStyle(1, hex(PAL.glow));
      else box.setStrokeStyle();
    }
  }

  /**
   * A playtest bot's next move, a pause apart. Each action `botDepotStep` picks is first shown (the
   * part or stock item it acts on selected, so its panel and price are on screen), then taken through
   * `act`, as its button's click is. When it's done it rolls out through `leave`, as Enter does:
   * twice while actions are left, the first time showing what they trade in for.
   */
  private botStep(): void {
    // The warning before a passed trial's weapon goes back: the bot hands it back, as rolling out did before it.
    if (this.warning !== null) {
      botLog('depot', `hands back the ${this.run.loan!.weapon} at the warning: rolls out`);
      this.answer('handBack');
      return;
    }
    let step = this.botRefused ? null : botDepotStep(this.run, botDriving()!);
    const q = step && quote(this.run, step.action);
    if (step && q && !q.ok) {
      botLog('depot', `can't ${botActionText(this.run, step.action)} (${q.reason}): rolls out`);
      this.botRefused = true;
      step = null;
    }
    if (!step || !q?.ok) {
      const left = this.run.depot?.actions ?? 0;
      if (left > 0 && !this.confirmLeave) {
        this.botWhy = 'Rolls out';
        this.leave();
        return;
      }
      botLog('depot', `rolls out with ${left} ${left === 1 ? 'action' : 'actions'} unused for +${unusedActionsWorth(this.run)} salvage, ${this.run.salvage + unusedActionsWorth(this.run)} salvage on hand`);
      this.leave();
      return;
    }
    const key = JSON.stringify(step.action);
    if (this.botShown !== key) {
      this.botShown = key;
      this.botWhy = step.why;
      const sel = botSelection(step.action);
      if (sel === undefined) this.refresh();
      else this.select(sel);
      return;
    }
    const what = botActionText(this.run, step.action);
    this.botShown = null;
    this.act(step.action);
    const actions = this.run.depot?.actions ?? 0;
    botLog('depot', `${what} for ${q.salvage} salvage, ${q.actions} ${q.actions === 1 ? 'action' : 'actions'}; ${this.run.salvage} salvage and ${actions} ${actions === 1 ? 'action' : 'actions'} left: ${step.why}`);
  }

  // -------------------------------------------------------------------------------------------

  private refresh(): void {
    for (const o of this.ui) o.destroy();
    this.ui = [];
    this.loadText = null;
    // The profile's labels outlive a redraw: any the warning hid come back (it hides them again while it's up).
    for (const t of this.labels) t.setVisible(true);
    this.drawMachine();
    this.drawHeader();
    this.drawStock();
    this.fitPanel();
    this.drawFooter();
    if (this.warning !== null) this.drawWarning();
  }

  /**
   * The warning before a passed trial's weapon goes back (`render/text/loanWarning.ts`), over the
   * depot dimmed behind it, in the depot's own buttons. The dimming takes every click meant for the
   * depot under it. Drawn above the profile's labels, which are rebuilt on their own.
   */
  private drawWarning(): void {
    const words = loanWarning(this.run);
    if (!words) return;
    const { width, height } = RESOLUTION;
    const hint = `${keyLabel('Left/Right', 'D-pad')} - choose    ${keyLabel('Enter', 'A')} - answer    ${keyLabel('Esc', 'B')} - stay`;
    const l = warningLayout(words, width, height, hint);
    const start = this.ui.length;
    // The depot's text the panel covers can't be seen: hidden, so none of it reads as under the warning's (the text audit).
    const covered = new Phaser.Geom.Rectangle(l.panel.x, l.panel.y, l.panel.w, l.panel.h);
    for (const t of [...this.ui, ...this.labels]) if (t instanceof Phaser.GameObjects.BitmapText && Phaser.Geom.Intersects.RectangleToRectangle(covered, t.getBounds())) t.setVisible(false);
    this.ui.push(this.add.rectangle(0, 0, width, height, hex(PAL.hudBg), 0.85).setOrigin(0, 0).setInteractive());
    this.ui.push(this.add.rectangle(l.panel.x, l.panel.y, l.panel.w, l.panel.h, hex(PAL.hudBg)).setOrigin(0, 0).setStrokeStyle(1, hex(PAL.hudDim)));
    for (const r of l.rows) this.text(r.x, r.y, r.text, r.color, { width: r.width, lines: r.lines });
    this.warningBoxes = {};
    for (const b of l.buttons) {
      // `button` puts its box first in `ui`.
      const at = this.ui.length;
      this.button(b.x, b.y, b.w, b.label, b.right, b.enabled, () => this.answer(b.choice));
      if (!b.enabled) continue;
      const box = this.ui[at] as Phaser.GameObjects.Rectangle;
      box.on('pointerover', () => this.chooseWarning(b.choice));
      this.warningBoxes[b.choice] = box;
    }
    this.chooseWarning(this.warning!);
    for (const o of this.ui.slice(start)) (o as unknown as Phaser.GameObjects.Components.Depth).setDepth(10);
  }

  /**
   * Draws the selection's panel so it ends above the footer. A part with everything on it (a spent,
   * damaged weapon on a mount that takes upgrades) is taller than the smallest screen's panel, so the
   * panel is drawn again tighter while a button or a line of it runs past the foot: first without the
   * part's description (what a weapon, module, add-on, or core part is for), then without the line
   * that says what kind of mount it is on. The figures and every button stay. What still doesn't fit
   * after that is cut at the foot, as it was.
   */
  private fitPanel(): void {
    const start = this.ui.length;
    for (this.tight = 0; ; this.tight++) {
      this.over = false;
      this.measuring = true;
      this.drawPanel();
      this.measuring = false;
      if (!this.over || this.tight >= 2) return;
      for (const o of this.ui.splice(start)) o.destroy();
    }
  }

  /** Slots the selected stock weapon fits (or the bays, for a module). */
  private fitting(): Set<string> {
    const sel = this.selection;
    if (sel?.kind === 'grade') {
      const item = this.run.depot?.grades[sel.index];
      return new Set(item && !item.sold ? [item.component] : []);
    }
    if (sel?.kind === 'module') return new Set(bayIds(this.run.behemoth));
    const offer = this.run.depot?.trial;
    const item = sel?.kind === 'stock' ? this.run.depot?.stock[sel.index] : sel?.kind === 'trial' && offer ? { weapon: offer.weapon, sold: offer.taken } : undefined;
    if (!item || item.sold) return new Set<string>();
    return new Set(this.run.behemoth.hardpoints.filter((h) => fits(this.run.behemoth, h.slot, item.weapon)).map((h) => h.slot));
  }

  private drawMachine(): void {
    this.g.clear();
    const sel = this.selection?.kind === 'part' ? this.selection.id : null;
    const time = (this.time.now - this.opened) / 1000;
    const drawn = drawProfile(this.g, this.run.behemoth, PROFILE_ORIGIN.x, PROFILE_ORIGIN.y, { selected: sel, hover: this.hover, fits: this.fitting(), time });
    this.parts = drawn.parts;
    this.showLabels(drawn.labels);
  }

  /** The profile's labels, through uiText; rebuilt only when they change. */
  private showLabels(labels: readonly ProfileLabel[]): void {
    const key = JSON.stringify(labels);
    if (key === this.labelKey) return;
    this.labelKey = key;
    for (const t of this.labels) t.destroy();
    this.labels = labels.map((l) => uiText(this, PROFILE_ORIGIN.x + l.x, PROFILE_ORIGIN.y + l.y, l.text, { color: l.color, align: l.align }));
  }

  /**
   * Text fitted to its box (render/text/uiText.ts): with a `width` it wraps, and without one it's
   * clipped at the screen's edge. Anything that can run long goes through `para`.
   */
  private text(x: number, y: number, s: string, color: string = PAL.hudText, style: TextStyle = {}): Phaser.GameObjects.BitmapText {
    const t = uiText(this, x, y, s, { color, ...style });
    this.ui.push(t);
    return t;
  }

  /**
   * A paragraph in the panel: wrapped from `x` to the panel's right edge. Returns the y under it
   * (`gap` pixels clear), so what follows moves down with however many lines it took. It stops at
   * the panel's foot: on a screen too short for everything, the last lines are cut, not drawn over
   * the footer.
   */
  private para(x: number, y: number, s: string, color: string = PAL.hudDim, gap = 2, style: TextStyle = {}): number {
    const scale = style.scale ?? 1;
    const width = style.width ?? this.panel.x + this.panel.w - x;
    const lines = Math.floor((this.panelFoot() + 2 - y) / (LINE_H * scale));
    if (this.measuring && wrapText(s, charsIn(width, scale)).length > lines) this.over = true;
    if (lines < 1) return y;
    return below(this.text(x, y, s, color, { width, lines, ...style }), gap);
  }

  /** Where the panel's content ends: above the footer's buttons, and the warning over them while it's asking about unused actions. */
  private panelFoot(): number {
    if (!this.confirmLeave) return this.footerTop() - 3;
    // While a bot drives, the warning's own rows (its line lifts the footer into the panel's way); one row's room otherwise, as it always was.
    const rows = botLine(this.botWhy) ? wrapText(this.leaveWarning(), charsIn(this.panel.w)).length : 1;
    return this.footerTop() - 7 - rows * LINE_H;
  }

  /** Over the footer's buttons while it's asking about unused actions. */
  private leaveWarning(): string {
    const left = this.run.depot?.actions ?? 0;
    return `${left} ${left === 1 ? 'action' : 'actions'} unused: traded in for ${unusedActionsWorth(this.run)} salvage. ${keyLabel('Enter', 'Start')} again to roll out.`;
  }

  /** The footer's buttons: over the bottom edge, and over the bot's line while a bot drives (it wraps to as many rows as its reason needs, up to three). */
  private footerTop(): number {
    return RESOLUTION.height - 30 - Math.max(0, this.botRows() - 1) * LINE_H;
  }

  /** Rows the bot's line under the footer takes; none while the player drives. */
  private botRows(): number {
    const line = botLine(this.botWhy);
    return line ? Math.min(3, wrapText(line, charsIn(this.panel.w)).length) : 0;
  }

  /** A line of figures: as `para`, but it only breaks between figures (`sep` joins them). */
  private figures(x: number, y: number, parts: readonly string[], gap = 2, sep = '  '): number {
    return this.para(x, y, wrapParts(parts, charsIn(this.panel.x + this.panel.w - x), sep).join('\n'), PAL.hudDim, gap);
  }

  /**
   * A clickable row: label on the left, `right` (a price or a reason) on the right. `preview` shows
   * that Behemoth's load in the readout while the pointer is over it.
   */
  private button(
    x: number,
    y: number,
    w: number,
    label: string,
    right: string,
    enabled: boolean,
    onClick: () => void,
    preview?: BehemothSnapshot,
    /** Still clickable, but drawn greyed out (a weapon for sale that's already fitted). */
    dim = false,
  ): number {
    const live = enabled && !dim;
    const alpha = live ? 1 : 0.4;
    if (this.measuring && y + 11 > this.panelFoot()) this.over = true;
    const bg = this.add.rectangle(x, y, w, 11, hex(PAL.hudLine), alpha).setOrigin(0, 0);
    this.ui.push(bg);
    // The two share the button: a reason too long to sit beside the label is said shorter, and
    // past that the label is clipped, so they never run into each other or out of the button.
    const chars = charsIn(w - 6);
    if (label.length + 1 + right.length > chars) right = SHORT_REASON[right] ?? right;
    const [l, r] = fitRow(label, right, chars);
    this.text(x + 3, y + 3, l, live ? PAL.hudText : PAL.hudDim);
    this.text(x + w - 3, y + 3, r, live ? PAL.amber : PAL.hudDim, { align: 'right' });
    if (enabled) {
      bg.setInteractive({ useHandCursor: true });
      bg.on('pointerover', () => {
        bg.setFillStyle(hex(PAL.hudDim), alpha);
        if (preview) this.showLoad(preview);
      });
      bg.on('pointerout', () => {
        bg.setFillStyle(hex(PAL.hudLine), alpha);
        if (preview) this.showLoad();
      });
      // Deferred a tick: the click rebuilds the panel, and this button with it.
      bg.on('pointerdown', () => this.time.delayedCall(0, onClick));
    }
    return y + 13;
  }

  /**
   * A button for a depot action, priced (or greyed out with the reason it can't be done). Actions
   * that change the load add the change in mass to the label and preview the new load on hover.
   * `short`: say the reason the short way (a list of long labels, where some would have to anyway).
   */
  private actionButton(x: number, y: number, w: number, label: string, action: DepotAction, short = false): number {
    const q = quote(this.run, action);
    if (q.ok && q.partial !== undefined) label = this.partialLabel(label, action, q.partial);
    const right = q.ok ? priceText(q.salvage) : short ? (SHORT_REASON[q.reason] ?? q.reason) : q.reason;
    let preview: BehemothSnapshot | undefined;
    if (LOAD_ACTIONS.has(action.kind)) {
      // Preview with salvage and actions to spare, so a refit you can't afford yet still shows.
      const after = applyAction({ ...this.run, salvage: Infinity, depot: this.run.depot && { ...this.run.depot, actions: Infinity } }, action);
      if (after.behemoth !== this.run.behemoth) {
        preview = after.behemoth;
        // Towed mass counts at a share, so tons can come out fractional: show whole ones.
        const delta = Math.round(loadOf(preview).mass) - Math.round(loadOf(this.run.behemoth).mass);
        if (delta !== 0) label += ` ${delta > 0 ? '+' : ''}${delta}t`;
      }
    }
    return this.button(x, y, w, label, right, q.ok, () => this.act(action), q.ok ? preview : undefined);
  }

  /**
   * On the panel of anything that takes ammo (rounds, loads, or drones): its own rearm (`label`)
   * while it has something spent, and under it Rearm all, the whole machine's in one action, while
   * anything else is spent too. Neither with nothing spent.
   */
  private rearmButtons(x: number, y: number, w: number, id: string, label: string): number {
    const spent = spentIds(this.run.behemoth);
    if (spent.includes(id)) y = this.actionButton(x, y, w, label, { kind: 'rearm', slot: id });
    if (spent.some((other) => other !== id)) y = this.actionButton(x, y, w, 'Rearm all', { kind: 'rearmAll' });
    return y;
  }

  /** A drive, outboard tread, or armor repair the salvage only covers partway: say how far it gets. */
  private partialLabel(label: string, action: DepotAction, points: number): string {
    if (action.kind === 'repairArmor') return `Re-plate ${Math.floor((points / armorMissing(this.run.behemoth)) * 100)}% of the damage`;
    if (action.kind !== 'repair') return label;
    // A drive area: how far its sets get, together.
    const after = applyAction(this.run, action).behemoth;
    const area = areaOf(after, action.component);
    if (area) {
      const max = area.sets.reduce((sum, d) => sum + d.def.hp, 0);
      return `${label} to ${Math.floor((1 - areaMissing(area) / max) * 100)}%`;
    }
    const d = damageOf(after, action.component);
    return d ? `${label} to ${Math.floor((1 - d.missing / d.max) * 100)}%` : label;
  }

  /**
   * Load against capacity, a lift's draw while it carries any (the Skimmer's, SPEC §5.5; at the
   * reactor as it is), and the cruise speed it gives; with `preview`, before and after. Amber while
   * over by more than a lift carries.
   */
  private showLoad(preview?: BehemothSnapshot): void {
    const t = this.loadText;
    if (!t) return;
    const now = loadOf(this.run.behemoth);
    const next = preview ? loadOf(preview) : now;
    const arrow = (a: number, b: number) => (Math.round(a) === Math.round(b) ? String(Math.round(a)) : `${Math.round(a)}>${Math.round(b)}`);
    // A draw under a power a second still reads as one: the lift is working.
    const draw = (l: Load) => (l.lift.draw > 0 ? Math.max(1, l.lift.draw) : 0);
    const lift = now.lift.draw > 0 || next.lift.draw > 0 ? `  Lift ${arrow(draw(now), draw(next))}/s` : '';
    updateText(t, `Load ${arrow(now.mass, next.mass)}/${arrow(now.capacity, next.capacity)}t${lift}  Cruise ${arrow(now.cruise, next.cruise)}`);
    t.setTint(hex(next.felt > next.capacity ? PAL.warn : PAL.hudDim));
  }

  private drawHeader(): void {
    const run = this.run;
    const right = RESOLUTION.width - 12;
    const left = run.depot?.actions ?? 0;
    // Pips end at the right edge, so a depot with more actions (caches, or actions bought) grows leftward.
    const total = (run.depot?.total ?? DEPOT.actions) + (run.depot?.bought ?? 0);
    const pipsX = right - (total * 8 - 2);
    const actions = this.text(pipsX - 4, 19, 'Actions', PAL.hudText, { align: 'right' });
    for (let i = 0; i < total; i++) {
      const pip = this.add.rectangle(pipsX + i * 8, 19, 6, 6, hex(i < left ? PAL.glow : PAL.hudLine)).setOrigin(0, 0);
      this.ui.push(pip);
    }
    this.text(right, 10, `Salvage ${run.salvage}`, PAL.amber, { align: 'right' });
    this.text(14, 10, 'Depot', PAL.glow, { scale: 2 });
    // The callsign has the room up to the action pips; the two lines under it, the header's width.
    this.text(60, 17, run.callsign, PAL.hudText, { width: pipsX - 4 - actions.width - 8 - 60, lines: 1 });
    const line: TextStyle = { width: right - 14, lines: 1 };
    const r = run.lastBattle;
    if (r) {
      const time = `${Math.floor(r.time / 60)}:${String(Math.floor(r.time % 60)).padStart(2, '0')}`;
      this.text(14, 28, `Battle ${r.battle} won in ${time}   ${r.kills} kills   +${r.salvage} salvage, +${r.bonus} for extraction`, PAL.hudDim, line);
    }
    this.text(14, 37, sectorLine(run, this.ctx.sector), PAL.hudDim, line);
  }

  /**
   * Everything for sale, a row each. When there are more rows than fit above the bottom edge, the
   * list scrolls (wheel, the gutter's arrows, or the pad's right stick) and a gutter on the right
   * shows where the window is.
   */
  private drawStock(): void {
    const depot = this.run.depot;
    if (!depot) return;
    const y0 = PROFILE_ORIGIN.y + PROFILE_BOX.y + PROFILE_BOX.h + 2;
    const heading = this.text(14, y0, 'For sale', PAL.hudDim);
    this.loadText = this.text(314, y0, '', PAL.hudDim, { align: 'right', width: 314 - 14 - heading.width - 2 * CHAR_W, lines: 1 });
    this.showLoad();
    const rows: { label: string; price: number | string; sold: boolean; dim?: boolean; onClick: () => void }[] = [];
    // The weapon on trial heads the list while it's on offer (SPEC §9.2).
    const offer = depot.trial;
    if (offer && !offer.taken) {
      const w = WEAPONS[offer.weapon];
      const name = clipText(`${this.selection?.kind === 'trial' ? '> ' : ''}${w.name}`, 23);
      rows.push({ label: `${name.padEnd(24)}${w.size}  ${`${w.mass ?? 0}t`.padStart(4)}  on trial`, price: 'Loan', sold: false, onClick: () => this.select({ kind: 'trial' }) });
    }
    depot.stock.forEach((item, i) => {
      const w = weaponAt(item.weapon, item.gen);
      const selected = this.selection?.kind === 'stock' && this.selection.index === i;
      // A name is clipped to its column, so the columns after it stay in line; a better make's that would be cut short is its short name.
      const name = clipText(`${selected ? '> ' : ''}${stockName(item.weapon, item.gen)}`, 23);
      // One the Behemoth already carries (at this generation or a better one) is greyed out and says so, so it isn't bought twice by mistake.
      const fitted = this.run.behemoth.hardpoints.some((h) => hasAsGood(h, item.weapon, item.gen));
      const label = `${name.padEnd(24)}${w.size}  ${`${w.mass ?? 0}t`.padStart(4)}  ${fitted ? 'fitted' : bindingName(defaultBinding(w))}`;
      rows.push({ label, price: weaponPrice(item.weapon, item.gen), sold: item.sold, dim: fitted, onClick: () => this.select({ kind: 'stock', index: i }) });
    });
    depot.addons.forEach((item, i) => {
      const a = ADDONS[item.addon];
      const selected = this.selection?.kind === 'addon' && this.selection.index === i;
      const name = clipText(`${selected ? '> ' : ''}${a.name}`, 26);
      const label = `${name.padEnd(27)}${`${a.mass}t`.padStart(4)}  add-on`;
      rows.push({ label, price: DEPOT_ADDONS[item.addon]?.price ?? 0, sold: item.sold, onClick: () => this.select({ kind: 'addon', index: i }) });
    });
    depot.modules.forEach((item, i) => {
      const m = TRAILER_MODULES[item.module];
      const selected = this.selection?.kind === 'module' && this.selection.index === i;
      const name = clipText(`${selected ? '> ' : ''}${m.name}`, 26);
      const label = `${name.padEnd(27)}${`${m.mass}t`.padStart(4)}  module`;
      rows.push({ label, price: DEPOT_MODULES[item.module].price, sold: item.sold, onClick: () => this.select({ kind: 'module', index: i }) });
    });
    depot.grades.forEach((item, i) => {
      const g = GRADES[item.component][item.gen];
      const selected = this.selection?.kind === 'grade' && this.selection.index === i;
      const name = clipText(`${selected ? '> ' : ''}${gradeName(item.gen, coreName(CHASSIS[this.run.behemoth.chassis], item.component))}`, 25);
      const label = `${name.padEnd(26)}${`+${g.mass}t`.padStart(5)}  upgrade`;
      rows.push({ label, price: DEPOT_GRADES[item.component][item.gen].price, sold: item.sold, onClick: () => this.select({ kind: 'grade', index: i }) });
    });
    // The armor after the core parts' grades. Its name is never clipped: the longest, selected ("> Gen 3
    // face-hardened armor", 27), puts its tons a column further right.
    const armor = depot.armorOffer;
    if (armor) {
      const name = `${this.selection?.kind === 'armorGrade' ? '> ' : ''}${armorName(armor.gen, armor.kind)}`;
      rows.push({ label: `${name.padEnd(26)}${`+${ARMOR_GRADES[armor.gen].mass}t`.padStart(5)}  upgrade`, price: armorPrice(armor.gen, armor.kind), sold: armor.sold, onClick: () => this.select({ kind: 'armorGrade' }) });
    }

    const x = 14;
    const w = 300;
    const top = y0 + 9;
    const bottom = RESOLUTION.height - STOCK_MARGIN;
    const visible = Math.max(1, Math.floor((bottom - top + STOCK_ROW - 11) / STOCK_ROW));
    const scrolls = rows.length > visible;
    this.stockRows = { total: rows.length, visible };
    this.stockScroll = clampScroll(this.stockScroll, rows.length, visible);
    this.stockArea = { x, y: top, w, h: bottom - top };
    const rowW = scrolls ? w - STOCK_GUTTER - 2 : w;
    const first = scrolls ? this.stockScroll : 0;
    rows.slice(first, first + visible).forEach((r, i) => {
      this.button(x, top + i * STOCK_ROW, rowW, r.label, r.sold ? 'Sold' : String(r.price), !r.sold, r.onClick, undefined, r.dim);
    });
    if (scrolls) this.stockGutter(x + w - STOCK_GUTTER, top, visible);
  }

  /**
   * The For sale list's scroll gutter: an up arrow on the first row, a down arrow on the last (each
   * dimmed at its end), and a thumb on the track between them showing which rows are in view.
   */
  private stockGutter(x: number, top: number, visible: number): void {
    const { total } = this.stockRows;
    const scroll = this.stockScroll;
    const lastY = top + (visible - 1) * STOCK_ROW;
    this.button(x, top, STOCK_GUTTER, '^', '', scroll > 0, () => this.scrollStock(-1));
    this.button(x, lastY, STOCK_GUTTER, 'v', '', scroll + visible < total, () => this.scrollStock(1));
    const trackY = top + 13;
    const trackH = lastY - 2 - trackY;
    if (trackH < 4) return;
    const track = this.add.rectangle(x + STOCK_GUTTER / 2, trackY, 1, trackH, hex(PAL.hudLine)).setOrigin(0.5, 0);
    const thumbH = Math.max(3, Math.round((trackH * visible) / total));
    const thumbY = trackY + Math.round(((trackH - thumbH) * scroll) / (total - visible));
    const thumb = this.add.rectangle(x + 2, thumbY, STOCK_GUTTER - 4, thumbH, hex(PAL.hudDim)).setOrigin(0, 0);
    this.ui.push(track, thumb);
  }

  private drawPanel(): void {
    const { x, w } = this.panel;
    let y = 46;
    const sel = this.selection;
    const run = this.run;
    const s = run.behemoth;
    const c = fittedChassis(s);

    if (!sel) {
      y = this.para(x, y, 'Click a part of the Behemoth (the hull for its armor) to repair, rearm, or refit it, or a weapon for sale to see where it fits.', PAL.hudDim, 9);
      this.para(
        x,
        y,
        `Each repair, rearm, install, add-on, or upgrade uses one of the ${DEPOT.actions} depot actions. A repair restores the part fully; ${CHASSIS[this.run.behemoth.chassis].drive.noun.toLowerCase()} and armor can be patched partway. Rearm all reloads everything spent in one action. Parts sell for up to ${Math.round(DEPOT.resale * 100)}%. Every part upgrades up to ${DEPOT.maxModLevel} times; better core parts turn up for sale. An unused action trades in for ${DEPOT.actionSalvage} salvage, here or as you roll out. Salvage buys one more for ${DEPOT.actionPrice}, then dearer. ${keyLabel('Z', 'Y')} undoes.`,
      );
      return;
    }

    if (sel.kind === 'addon') {
      const item = run.depot?.addons[sel.index];
      if (!item) return;
      const def = addonDef(s, item.addon);
      y = this.addonInfo(x, y, def, `${DEPOT_ADDONS[item.addon]?.price ?? 0} salvage`);
      y += 4;
      // A bigger trailer takes over from the one in tow.
      const towed = def.kind === 'trailer' ? trailerDef(s) : null;
      if (towed) y = this.para(x, y, `Replaces the ${towed.name.toLowerCase()}: its modules move across, and the old frame sells back.`, PAL.hudDim, 4);
      this.actionButton(x, y, w, towed ? `Swap in the ${def.name.toLowerCase()}` : `Bolt on the ${inline(def.name)}`, { kind: 'installAddon', stock: sel.index });
      return;
    }

    if (sel.kind === 'module') {
      const item = run.depot?.modules[sel.index];
      if (!item) return;
      const def = TRAILER_MODULES[item.module];
      y = this.moduleInfo(x, y, def, `${DEPOT_MODULES[item.module].price} salvage`, 'sale');
      y += 4;
      // The deck bays first, then the trailer's.
      const bays = bayIds(s);
      if (bays.length === 0) {
        this.para(x, y, 'Needs a trailer to go in.');
        return;
      }
      this.choices(
        x,
        y,
        w,
        'Install in',
        bays.map((id) => {
          const name = bayLabel(s, id);
          const bay = bayPart(s, id);
          return { label: bay ? `${name} (replaces ${TRAILER_MODULES[bay.module].short})` : `${name} (empty)`, action: { kind: 'installModule', stock: sel.index, bay: id } };
        }),
      );
      return;
    }

    if (sel.kind === 'grade') {
      const item = run.depot?.grades[sel.index];
      if (!item) return;
      const g = GRADES[item.component][item.gen];
      const name = coreName(c, item.component);
      y = this.para(x, y, gradeName(item.gen, name), PAL.glow);
      y = this.para(x, y, gradeBlurb(g, c.drive.kind), PAL.hudText);
      y = this.figures(x, y, [`Core component, +${g.mass} t over Gen 1`, `${DEPOT_GRADES[item.component][item.gen].price} salvage`], 2, '   ');
      const after = fittedChassis({ ...s, grades: { ...s.grades, [item.component]: item.gen }, mods: { ...s.mods, [item.component]: {} } });
      // The treads' grade is every set's: an outboard set's capacity changes with it.
      const sets = item.component === 'treads' ? s.addons.map((a) => [addonDef(s, a.id), addonDef({ ...s, grades: { ...s.grades, treads: item.gen } }, a.id)] as const) : [];
      const outboard = sets.flatMap(([now, next]) => (now.kind === 'treads' && next.kind === 'treads' ? [`${now.short.toLowerCase()} ${now.capacity}>${next.capacity}t`] : []));
      y = this.figures(x, y, [...coreStats(c, after, item.component), ...outboard], 6);
      const fitted = s.grades[item.component] ?? 1;
      const mods = s.mods[item.component] && Object.keys(s.mods[item.component]!).length > 0 ? ' and its upgrades' : '';
      y = this.para(x, y, `Arrives whole. The ${gradeName(fitted, name)}${mods} sells back.`, PAL.hudDim, 6);
      this.actionButton(x, y, w, `Replace the ${gradeName(fitted, name)}`, { kind: 'installGrade', stock: sel.index });
      return;
    }

    if (sel.kind === 'armorGrade') {
      const item = run.depot?.armorOffer;
      if (!item) return;
      const g = ARMOR_GRADES[item.gen];
      y = this.para(x, y, armorName(item.gen, item.kind), PAL.glow);
      // An armor of a kind says what it does in place of the grade's blurb (Gen 1's is "the chassis' own plate"); what its grade adds is in the zones' figures.
      for (const line of item.kind ? armorKindLines(item.kind) : [g.blurb]) y = this.para(x, y, line, PAL.hudText);
      y = this.figures(x, y, [`Every zone, +${g.mass} t over Gen 1`, `${armorPrice(item.gen, item.kind)} salvage`], 2, '   ');
      // Every zone as it is now (its Plate on it) against the new armor whole, without the Plate.
      const plated = ARMOR_PARTS.some((part) => (s.mods[part]?.plate ?? 0) > 0);
      const after = fittedChassis({ ...s, armorFit: { gen: item.gen }, mods: Object.fromEntries(Object.entries(s.mods).filter(([part]) => !ARMOR_PARTS.includes(part))) });
      y = this.figures(x, y, ARMOR_ARCS.map((arc) => `${ARC_NAMES[arc]} ${c.armor[arc]}>${after.armor[arc]}`), 6);
      const fitted = armorName(s.armorFit?.gen ?? 1, s.armorFit?.kind);
      const warnings = armorWarnings(s, item);
      y = this.para(x, y, plated ? `Arrives whole. The ${fitted} and its Plate sell back.` : `Arrives whole. The ${fitted} sells back.`, PAL.hudDim, warnings.length > 0 ? 2 : 6);
      warnings.forEach((line, i) => (y = this.para(x, y, line, PAL.amber, i === warnings.length - 1 ? 6 : 2)));
      this.actionButton(x, y, w, `Replace the ${fitted}`, { kind: 'installGrade', armor: true });
      return;
    }

    if (sel.kind === 'trial') {
      const offer = run.depot?.trial;
      if (!offer || offer.taken) return;
      const weapon = WEAPONS[offer.weapon];
      y = this.weaponInfo(x, y, weapon, `${weapon.size} hardpoint   on loan, no action`);
      y = this.trialInfo(x, y, offer.weapon);
      y = this.para(x, y, this.tight < 1 ? 'A loan, not yours to keep. Meet the goal, and at the next depot buy it at half price or hand it back. The depot holds the gun it replaces until then.' : 'A loan: after the goal, buy it or hand it back.', PAL.hudText, 4);
      this.choices(
        x,
        y,
        w,
        'Carry it on',
        slotsOf(s)
          .filter((slot) => fits(s, slot.id, offer.weapon))
          .map((slot) => {
            const cur = s.hardpoints.find((h) => h.slot === slot.id);
            return { label: cur?.weapon ? `${slot.name} (for ${weaponShort(cur.weapon, cur.gen)})` : `${slot.name} (empty)`, action: { kind: 'borrow', slot: slot.id } };
          }),
      );
      return;
    }

    if (sel.kind === 'stock') {
      const item = run.depot?.stock[sel.index];
      if (!item) return;
      const weapon = weaponAt(item.weapon, item.gen);
      y = this.weaponInfo(x, y, weapon, `${weapon.size} hardpoint   ${weaponPrice(item.weapon, item.gen)} salvage`);
      y += 4;
      const slots = slotsOf(s).filter((slot) => fits(s, slot.id, item.weapon));
      if (slots.length === 0) {
        this.para(x, y, 'No hardpoint of this size.');
        return;
      }
      this.choices(
        x,
        y,
        w,
        'Install on',
        slots.map((slot) => {
          const cur = s.hardpoints.find((h) => h.slot === slot.id);
          const label = hasAsGood(cur, item.weapon, item.gen) ? `${slot.name} (has one)` : cur?.weapon ? `${slot.name} (replaces ${weaponShort(cur.weapon, cur.gen)})` : `${slot.name} (empty)`;
          return { label, action: { kind: 'install', slot: slot.id, stock: sel.index } };
        }),
      );
      return;
    }

    // Any of the hull's own drive sets opens the drive's panel (its grade and upgrades are all of theirs).
    const id = ownDrive(s).some((d) => d.def.id === sel.id) ? 'treads' : sel.id;
    if (id === 'armor') {
      this.text(x, y, 'Armor', PAL.hudText, { scale: 2 });
      this.text(x + w, y + 4, `Gen ${s.armorFit?.gen ?? 1}`, PAL.glow, { align: 'right' });
      y += 16;
      // An armor of a kind by its name under the title (beside it, a kind's name won't fit at 480 wide), and what it does
      // in place of what any armor does (with both, the Replace with under them was cut off at 480 wide).
      const kind = s.armorFit?.kind;
      if (kind) y = this.para(x, y, armorName(s.armorFit!.gen, kind), PAL.glow, this.tight < 1 ? 2 : 4);
      const together = s.trailer ? 'All zones and the trailer re-plate together.' : 'All zones re-plate together.';
      const about = kind ? armorKindLines(kind) : [`Absorbs hits before they reach the parts behind it. ${together}`];
      if (this.tight < 1) about.forEach((line, i) => (y = this.para(x, y, line, PAL.hudDim, i === about.length - 1 ? 4 : 2)));
      // Each zone can be plated thicker (an action a level); the two front halves take one plate.
      for (const part of ARMOR_PARTS) {
        const arcs = armorArcsOf(part);
        arcs.forEach((arc, i) => {
          const f = s.armor[arc] / c.armor[arc];
          this.text(x, y + 3 + i * 8, ARC_NAMES[arc], PAL.hudDim);
          this.text(x + 80, y + 3 + i * 8, `${Math.round(f * 100)}%`, integrityColor(f), { align: 'right' });
        });
        this.modButton(x + 86, y + ((arcs.length - 1) * 8) / 2, w - 86, part, 'plate');
        y += 13 + (arcs.length - 1) * 8;
      }
      const tdef = trailerDef(s);
      if (s.trailer && tdef) {
        const f = s.trailer.armor / tdef.armor;
        this.text(x, y, 'trailer', PAL.hudDim);
        this.text(x + 80, y, `${Math.round(f * 100)}%`, integrityColor(f), { align: 'right' });
        y += 8;
      }
      y = this.para(x, y, `Plate: ${TRACKS.plate.blurb} a level, ${TRACKS.plate.mass} t`, PAL.hudDim, 5);
      y = this.actionButton(x, y, w, 'Re-plate all zones', { kind: 'repairArmor' });
      const offer = run.depot?.armorOffer;
      // As the offer's own panel says it, before the choice buys it: the Plate goes with the old armor, and a plain one gives a kind up.
      const live = offer && !offer.sold ? offer : null;
      for (const line of live ? armorWarnings(s, live) : []) y = this.para(x, y + 2, line, PAL.amber, 0);
      this.choices(x, y + 2, w, 'Replace with', live ? [{ label: armorName(live.gen, live.kind), action: { kind: 'installGrade', armor: true } }] : []);
      return;
    }

    if (id in CORE_INFO) {
      const comp = id as CoreComponent;
      const name = coreName(c, comp);
      // The name has the panel's width less the grade's corner.
      const gen = this.text(x + w, y + 4, `Gen ${s.grades[comp] ?? 1}`, PAL.glow, { align: 'right' });
      y = this.para(x, y, name, PAL.hudText, 2, { scale: 2, width: w - gen.width - 2 * CHAR_W });
      if (this.tight < 1) y = this.para(x, y, CORE_INFO[comp][1], PAL.hudDim, 5);
      y = this.figures(x, y, coreStats(c, c, comp), 1);
      const areas = comp === 'treads' && ownDrive(s).length > 1 ? driveAreas(s) : [];
      if (areas.length > 0) {
        // A hull with several drive sets of its own: each set's integrity (under its area's name where
        // there's more than one), and a repair an area.
        for (const area of areas) {
          if (areas.length > 1) {
            this.text(x, y, area.name, PAL.hudText);
            y += 9;
          }
          // Room for "Right fore skirt" and "Offline" side by side.
          for (const set of area.sets) y = this.integrityLine(x, y, set.hp / set.def.hp, set.def.name, 100);
          y += 2;
          y = this.actionButton(x, y, w, `Repair ${area.name.toLowerCase()}`, { kind: 'repair', component: area.sets[0]!.def.id });
          y += 2;
        }
      } else {
        const d = damageOf(s, id)!;
        y = this.integrityLine(x, y, 1 - d.missing / d.max);
        y += 4;
        y = this.actionButton(x, y, w, `Repair ${name.toLowerCase()}`, { kind: 'repair', component: id });
      }
      y = this.modRow(x, y, w, id);
      const grades = (run.depot?.grades ?? []).map((item, i) => ({ item, i })).filter(({ item }) => !item.sold && item.component === comp);
      this.choices(x, y + 4, w, 'Replace with', grades.map(({ item, i }) => ({ label: gradeName(item.gen, name), action: { kind: 'installGrade', stock: i } })));
      return;
    }

    if ((bayIndex(id) !== null && s.trailer) || deckIndex(id) !== null) {
      this.bayPanel(x, y, w, id);
      return;
    }

    const addon = s.addons.find((a) => a.id === id);
    // The amphibious kit has nothing to repair or upgrade: what it does, and its removal.
    if (addon && ADDONS[addon.id].kind === 'amphib') {
      const def = ADDONS[addon.id];
      y = this.para(x, y, def.name, PAL.hudText, 2, { scale: 2 });
      y = this.addonInfo(x, y, def, null, false);
      this.actionButton(x, y + 4, w, `Remove ${inline(def.name)}`, { kind: 'removeAddon', addon: addon.id });
      return;
    }
    if (addon && ADDONS[addon.id].kind !== 'mount') {
      const def = addonDef(s, addon.id);
      const d = damageOf(s, id)!;
      y = this.para(x, y, def.name, PAL.hudText, 2, { scale: 2 });
      y = this.addonInfo(x, y, def, null, false);
      y = this.integrityLine(x, y, 1 - d.missing / d.max, def.kind === 'trailer' ? 'Frame' : 'Integrity');
      if (def.kind === 'trailer' && s.trailer) {
        const f = s.trailer.armor / def.armor;
        this.text(x, y, 'Armor', PAL.hudDim);
        this.text(x + 80, y, `${Math.round(f * 100)}%`, integrityColor(f), { align: 'right' });
        y += 8;
        y = this.para(x, y, 'Re-plates with the hull (click the hull).', PAL.hudDim, 1);
      }
      y += 4;
      y = this.actionButton(x, y, w, `Repair ${def.kind === 'trailer' ? 'frame' : inline(def.name)}`, { kind: 'repair', component: id });
      // A tread set takes the upgrades the main treads take; the plow, Harden and the Breaker.
      y = this.modRow(x, y, w, id);
      const scraps = def.kind === 'trailer' && s.trailer?.bays.some((b) => b) ? ' (and modules)' : '';
      if (builtIn(s, addon.id)) this.para(x, y + 2, 'Built into the hull.', PAL.hudDim);
      else this.actionButton(x, y, w, `Remove ${inline(def.name)}${scraps}`, { kind: 'removeAddon', addon: addon.id });
      return;
    }

    const slot = slotsOf(s).find((h) => h.id === id);
    const h = s.hardpoints.find((hp) => hp.slot === id);
    if (!slot || !h) return;
    y = this.para(x, y, slot.name, PAL.hudText, 2, { scale: 2 });
    if (this.tight < 2) y = this.para(x, y, `${slot.size} hardpoint, ${mountDesc(slot)}`, PAL.hudDim, 5);
    else y += 3;
    if (h.weapon) {
      const weapon = weaponAt(h.weapon, h.gen);
      // Stats are for the shell it's loaded with.
      y = this.weaponInfo(x, y, withShell(weapon, shellOf(s, id)), null, slot);
      const lent = run.loan?.slot === id ? run.loan : null;
      if (lent) y = this.trialInfo(x, y, lent.weapon);
      y = this.integrityLine(x, y, h.hp / slot.hp);
      // Its full load is the magazine's grade's (`fullAmmo`).
      const full = fullAmmo(s, id);
      if (h.ammo !== null && full !== null) {
        this.text(x, y, 'Shots', PAL.hudDim);
        this.text(x + 80, y, `${h.ammo}/${full}`, h.ammo === 0 ? PAL.bad : PAL.hudText, { align: 'right' });
        y += 8;
      }
      y += 2;
      y = this.bindingRow(x, y, w, slot, weapon);
      y = this.shellRow(x, y, w, slot, weapon);
      y += 4;
      // The panel's title already names the make.
      y = this.actionButton(x, y, w, `Repair ${shortInline(h.weapon)}`, { kind: 'repair', component: id });
      if (ammoMissing(s, id) !== null) y = this.rearmButtons(x, y, w, id, 'Rearm');
      if (lent) {
        const held = lent.held.weapon && shortInline(lent.held.weapon, lent.held.gen);
        if (loanPassed(run)) y = this.actionButton(x, y, w, `Keep it${held ? `, sell the ${held}` : ''}`, { kind: 'keepLoan' });
        y = this.actionButton(x, y, w, held ? `Hand back for the ${held}` : 'Hand it back', { kind: 'returnLoan' });
      } else y = this.actionButton(x, y, w, 'Remove', { kind: 'remove', slot: id });
    } else {
      this.text(x, y, 'Empty', PAL.hudDim);
      y += 12;
    }
    // The mount's upgrades stay with it whatever weapon it carries (out of room, a lent gun is settled before they show).
    if (this.tight < 2 || run.loan?.slot !== id || !loanPassed(run)) y = this.modRow(x, y, w, id);
    if (addon && !builtIn(s, addon.id)) {
      const loses = h.weapon ? ` (with ${shortInline(h.weapon, h.gen)})` : '';
      y = this.actionButton(x, y, w, `Remove ${ADDONS[addon.id].short.toLowerCase()}${loses}`, { kind: 'removeAddon', addon: addon.id });
    }

    // Nothing goes over a lent weapon: it is handed back or kept first.
    const stock = run.loan?.slot === id ? [] : (run.depot?.stock ?? []);
    const options = stock.map((item, i) => ({ item, i })).filter(({ item }) => !item.sold && fits(s, id, item.weapon));
    this.choices(x, y + 4, w, 'Install', options.map(({ item, i }) => ({ label: weaponName(item.weapon, item.gen), action: { kind: 'install', slot: id, stock: i } })));
  }

  /**
   * A headed list of action buttons at the foot of the panel (what could be installed here): as
   * many as fit above the footer, then a line saying how many more there are. They're all in the
   * For sale list, where selecting one shows where it goes.
   */
  private choices(x: number, y: number, w: number, title: string, items: { label: string; action: DepotAction }[]): void {
    if (items.length === 0) return;
    const foot = this.panelFoot();
    const note = LINE_H + 2;
    // A button is 11 tall with 2 under it (the last needs none).
    const fit = (room: number) => Math.max(0, Math.floor((room + 2) / 13));
    let shown = fit(foot - (y + 10));
    if (shown < items.length) shown = Math.min(shown, fit(foot - (y + 10) - note));
    if (shown > 0) {
      this.text(x, y, title, PAL.hudDim);
      y += 10;
      for (const item of items.slice(0, shown)) y = this.actionButton(x, y, w, item.label, item.action, true);
    }
    const more = items.length - shown;
    if (more > 0 && y + LINE_H <= foot + 2) this.text(x, y, shown > 0 ? `+${more} more in the For sale list` : `${title}: ${more} in the For sale list`, PAL.hudDim, { width: w, lines: 1 });
  }

  /**
   * A part's mod tracks (SPEC §5.6): two half-width buttons a row, each buying the next level, with
   * what a level does underneath. Nothing for a part that takes no mods.
   */
  private modRow(x: number, y: number, w: number, part: string): number {
    const tracks = tracksOf(this.run.behemoth, part);
    if (tracks.length === 0) return y;
    y += 4;
    const half = Math.floor((w - 2) / 2);
    tracks.forEach((track, i) => this.modButton(x + (i % 2) * (half + 2), y + Math.floor(i / 2) * 13, half, part, track));
    y += 13 * Math.ceil(tracks.length / 2);
    const levels = tracks.map((t) => `${TRACKS[t].blurb} ${TRACKS[t].mass}t`);
    return this.figures(x, y, [`A level: ${levels[0]!}`, ...levels.slice(1)], 2, ', ');
  }

  /** The next level of one mod track; short reasons, so it fits half a row. Hover previews the load. */
  private modButton(x: number, y: number, w: number, part: string, track: TrackId): void {
    const action: DepotAction = { kind: 'mod', part, track };
    const q = quote(this.run, action);
    const level = this.run.behemoth.mods[part]?.[track] ?? 0;
    const label = `${TRACKS[track].name} ${level}/${trackMax(track, DEPOT.maxModLevel)}`;
    const right = q.ok ? String(q.salvage) : q.reason;
    const preview = q.ok ? applyAction(this.run, action).behemoth : undefined;
    this.button(x, y, w, label, right, q.ok, () => this.act(action), preview);
  }

  /**
   * What fires the weapon (SPEC §5.2): a button per binding it allows, the current one lit, and under
   * them, in the same "Fires on" group with no label of their own, the fire keys the fitted fire
   * control offers (§5.6). Free, no action. Putting a weapon on Auto
   * that isn't Auto by default takes a fire-control channel. A key the fire control doesn't offer (or
   * any key while it's destroyed) says what fires the weapon instead.
   */
  private bindingRow(x: number, y: number, w: number, slot: HardpointSlotDef, weapon: WeaponDef): number {
    const s = this.run.behemoth;
    const current = bindingOf(s, slot.id);
    const allowed = allowedBindings(weapon, slot);
    const keys = fireKeysOf(fittedChassis(s));
    this.text(x, y + 3, 'Fires on', PAL.hudDim);
    HAND_BINDINGS.forEach((binding, i) => {
      if (allowed.includes(binding)) this.choice(x, y, w, i, bindingName(binding), binding === current, { kind: 'bind', slot: slot.id, binding });
    });
    y += 13;
    const offered = keys.filter((key) => allowed.includes(key));
    if (offered.length > 0) {
      offered.forEach((key, i) => this.choice(x, y, w, i, bindingName(key), key === current, { kind: 'bind', slot: slot.id, binding: key }));
      y += 13;
    }
    const fallback = bindingName(defaultBindingFor(weapon, slot));
    if (current && isFireKey(current) && !keys.includes(current)) {
      y = this.para(x, y, `${usingPad() ? bindingName(current) : `Key ${bindingName(current)}`} not on this fire control: fires on ${fallback}`, PAL.warn, 1);
    } else if (current && isFireKey(current) && s.fireControl <= 0) {
      y = this.para(x, y, `Fire ctrl offline: fires on ${fallback}`, PAL.warn, 1);
    } else if (allowed.includes('auto') && usesChannel(weapon, slot, 'auto')) {
      // Channels matter only for weapons that can go on Auto without being Auto by default.
      const ch = channelsOf(s);
      const cost = channelCost(weapon, slot, 'auto');
      const offline = s.fireControl <= 0 && current === 'auto' ? '  fire ctrl offline' : '';
      // A turret on Auto takes more than one.
      const takes = cost > 1 ? `  a turret takes ${cost}` : '';
      const note = `Auto channels used ${ch.used}/${ch.max}${takes}${offline}`;
      y = this.para(x, y, note, ch.used + cost > ch.max && current !== 'auto' ? PAL.warn : PAL.hudDim, 1);
    } else if (current !== defaultBindingFor(weapon, slot)) {
      y = this.para(x, y, `Default ${fallback}`, PAL.hudDim, 1);
    }
    // A coax or second gun on a turret that's on Auto fires with it; its own binding waits for the turret's trigger.
    if (firesWithTurret(s, slot.id)) y = this.para(x, y, 'Fires with the turret while it is on Auto', PAL.hudDim, 1);
    return y;
  }

  /**
   * The shell a main gun is loaded with (SPEC §6.2): a button per shell it takes, the current one
   * lit, and what that shell is for. Free, no action. Nothing for a gun with no choice.
   */
  private shellRow(x: number, y: number, w: number, slot: HardpointSlotDef, weapon: WeaponDef): number {
    const shells = shellsOf(weapon);
    if (shells.length < 2) return y;
    const current = shellOf(this.run.behemoth, slot.id);
    this.text(x, y + 3, 'Shell', PAL.hudDim);
    shells.forEach((shell, i) => this.choice(x, y, w, i, SHELL_TYPES[shell].short, shell === current, { kind: 'shell', slot: slot.id, shell }));
    y += 13;
    if (current) y = this.para(x, y, SHELL_TYPES[current].blurb, PAL.hudDim, 1);
    return y;
  }

  /**
   * Button `i` of a row of up to four free choices after a 40 px label (bindings, shells): the
   * current one lit, ones the depot won't take dimmed.
   */
  private choice(x: number, y: number, w: number, i: number, label: string, on: boolean, action: DepotAction): void {
    const q = quote(this.run, action);
    const bw = Math.floor((w - 40 - 3 * 2) / 4);
    if (this.measuring && y + 11 > this.panelFoot()) this.over = true;
    const cx = x + 40 + i * (bw + 2);
    const bg = this.add.rectangle(cx, y, bw, 11, hex(on ? PAL.glowDim : PAL.hudLine), on || q.ok ? 1 : 0.4).setOrigin(0, 0);
    this.ui.push(bg);
    this.text(cx + bw / 2, y + 3, label, on ? PAL.hudBg : q.ok ? PAL.hudText : PAL.hudDim, { align: 'center', width: bw - 2, lines: 1 });
    if (!q.ok) return;
    bg.setInteractive({ useHandCursor: true });
    bg.on('pointerover', () => bg.setFillStyle(hex(PAL.hudDim)));
    bg.on('pointerout', () => bg.setFillStyle(hex(PAL.hudLine)));
    bg.on('pointerdown', () => this.time.delayedCall(0, () => this.act(action)));
  }

  /** Weapon name, what it's for, and its role and stats. `slot`: where it's mounted, for its role there; none for one for sale. */
  private weaponInfo(x: number, y: number, weapon: WeaponDef, sub: string | null, slot?: HardpointSlotDef): number {
    y = this.para(x, y, weaponName(weapon.id, genOf(weapon)), PAL.glow);
    if (weapon.blurb && this.tight < 1) y = this.para(x, y, weapon.blurb, PAL.hudText);
    y = this.para(x, y, `${roleName(weapon, slot)}, ${weapon.category}, ${weapon.mass ?? 0} t${sub ? `\n${sub}` : ''}`);
    return this.figures(x, y, weaponStats(weapon), 4);
  }

  /** A weapon's field trial (SPEC §9.2): its goal and how far along it is, with a line of advice; or that it is passed. */
  private trialInfo(x: number, y: number, weapon: WeaponId): number {
    const def = TRIALS[weapon];
    if (!def) return y;
    if (isOpen(this.run.arsenal, weapon)) {
      y = this.para(x, y, `Field trial passed: ${inline(WEAPONS[weapon].name)} authorized.`, PAL.amber);
      return this.tight < 1 ? this.para(x, y, 'It was a loan: buy it at half price, or hand it back. Roll out without buying and it goes back.', PAL.hudText, 4) : y + 2;
    }
    const have = this.run.arsenal?.progress[weapon] ?? 0;
    y = this.para(x, y, `Field trial: ${inline(def.ask)}${have > 0 ? ` (${have} of ${def.need})` : ''}.`, PAL.amber);
    return this.tight < 2 ? this.para(x, y, def.advice, PAL.hudDim, 4) : y + 2;
  }

  /** A bay (a trailer's or a deck bay, by component id): its module (repair, rearm, take out), or what could go in it. */
  private bayPanel(x: number, y: number, w: number, id: string): void {
    const s = this.run.behemoth;
    const part = bayPart(s, id);
    y = this.para(x, y, bayLabel(s, id), PAL.hudText, 2, { scale: 2 });
    const k = deckIndex(id);
    const hangar = k === null ? undefined : CHASSIS[s.chassis].deckBays?.[k]?.hangar;
    if (hangar) y = this.para(x, y, `Hangar: a drone bay here flies ${hangar.extra === 1 ? 'one drone' : `${hangar.extra} drones`} more.`, PAL.hudDim, 4);
    if (part) {
      const def = bayModule(s, id)!;
      y = this.moduleInfo(x, y, def, null, k === null ? 'trailer' : 'deck');
      const d = damageOf(s, id);
      if (d) y = this.integrityLine(x, y, 1 - d.missing / d.max);
      const pod = s.hardpoints.find((h) => h.slot === id);
      const full = pod?.weapon ? WEAPONS[pod.weapon].ammo : undefined;
      const loads = moduleLoads(def);
      const [stock, max] = loads !== null ? [part.loads ?? 0, loads] : [pod?.ammo ?? null, full ?? null];
      if (stock !== null && max !== null) {
        this.text(x, y, def.kind === 'bunker' ? 'Loads' : isDroneBay(def) ? 'Drones' : 'Ammo', PAL.hudDim);
        this.text(x + 80, y, `${stock}/${max}`, stock === 0 ? PAL.bad : PAL.hudText, { align: 'right' });
        y += 8;
      }
      const podSlot = pod?.weapon ? slotsOf(s).find((sl) => sl.id === id) : undefined;
      if (pod?.weapon && podSlot) {
        y += 2;
        y = this.bindingRow(x, y, w, podSlot, WEAPONS[pod.weapon]);
      }
      y += 4;
      y = this.actionButton(x, y, w, `Repair ${def.short.toLowerCase()}`, { kind: 'repair', component: id });
      if (ammoMissing(s, id) !== null) y = this.rearmButtons(x, y, w, id, isDroneBay(def) ? 'Replace drones' : 'Rearm');
      // A drone bay's Drone rack; it goes with the module.
      y = this.modRow(x, y, w, id);
      y = this.actionButton(x, y, w, `Take out ${def.short.toLowerCase()}`, { kind: 'removeModule', bay: id });
    } else {
      y = this.para(x, y, 'Empty. A module for sale goes in here.', PAL.hudDim, 5);
    }
    const modules = this.run.depot?.modules ?? [];
    const options = modules.map((item, i) => ({ item, i })).filter(({ item }) => !item.sold);
    this.choices(x, y + 4, w, 'Install', options.map(({ item, i }) => ({ label: TRAILER_MODULES[item.module].name, action: { kind: 'installModule', stock: i, bay: id } })));
  }

  /** Module name, what it's for, and what it does: in a trailer bay, in a deck bay, or for sale (to go in either). */
  private moduleInfo(x: number, y: number, def: ModuleDef, sub: string | null, where: 'trailer' | 'deck' | 'sale'): number {
    const c = CHASSIS[this.run.behemoth.chassis];
    y = this.para(x, y, def.name, PAL.glow);
    if (this.tight < 1) y = this.para(x, y, moduleBlurb(def, c.drive.kind), PAL.hudText);
    // On a hull with deck bays a module isn't the trailer's alone.
    const trailer = where === 'trailer' || (where === 'sale' && !c.deckBays?.length);
    y = this.figures(x, y, [`${trailer ? 'Trailer module' : 'Module'}, ${def.mass} t`, sub ?? ''], 2, '   ');
    // For sale, what a hangar deck bay would fly too.
    const hangar = where === 'sale' ? Math.max(0, ...(c.deckBays ?? []).map((d) => d.hangar?.extra ?? 0)) : 0;
    return this.figures(x, y, moduleStats(def, c.drive.kind, hangar), 4);
  }

  /** Add-on name (unless the panel's title already says it), what it's for, and what it does. */
  private addonInfo(x: number, y: number, def: AddonDef, sub: string | null, named = true): number {
    if (named) y = this.para(x, y, def.name, PAL.glow);
    if (this.tight < 1) y = this.para(x, y, def.blurb, PAL.hudText);
    y = this.figures(x, y, [`Add-on, ${def.mass} t`, sub ?? ''], 2, '   ');
    return this.figures(x, y, addonStats(def, CHASSIS[this.run.behemoth.chassis]), 4);
  }

  /** A part's integrity, its percent ending `right` along (further for a long label: a drive set's name). */
  private integrityLine(x: number, y: number, f: number, label = 'Integrity', right = 80): number {
    this.text(x, y, label, PAL.hudDim);
    this.text(x + right, y, f > 0 ? `${Math.round(f * 100)}%` : 'Offline', integrityColor(f), { align: 'right' });
    return y + 8;
  }

  private drawFooter(): void {
    const { x, w } = this.panel;
    const y = this.footerTop();
    // Over the buttons, growing upward if it has to wrap.
    if (this.confirmLeave) this.text(x, y - 5, this.leaveWarning(), PAL.warn, { width: w, valign: 'bottom' });
    // Undo, trade an action in, buy one, roll out. Undo and Roll out are as wide as their words; Trade
    // takes the longest of its labels that leaves Buy room for a third purchase's price, and Buy the
    // rest. The keys are said in the help paragraph and the roll-out warning.
    const gap = 3;
    const room = (s: string) => s.length * CHAR_W + 5;
    const undoW = room('Undo');
    const outW = room('Roll out');
    const rest = w - 3 * gap - undoW - outW;
    const tradeRight = `+${DEPOT.actionSalvage}`;
    const buyRoom = room(`-${DEPOT.actionPrice + 2 * DEPOT.actionPriceStep}`);
    const tradeLabel = ['Trade action', 'Trade'].find((l) => room(`${l} ${tradeRight}`) + buyRoom <= rest) ?? '';
    const tradeW = room(tradeLabel ? `${tradeLabel} ${tradeRight}` : tradeRight);
    const buyW = rest - tradeW;
    this.button(x, y, undoW, 'Undo', '', this.history.length > 0, () => this.undo());
    // An action handed back for salvage; rolling out does it for every action still left.
    const trade = quote(this.run, { kind: 'trade' });
    this.button(x + undoW + gap, y, tradeW, tradeLabel, tradeRight, trade.ok, () => this.act({ kind: 'trade' }));
    // One more action for salvage, dearer for each bought here. Refused, it says why (shorter where it
    // must); where not even that fits (the smallest screen), the price, greyed.
    const buy = quote(this.run, { kind: 'buyAction' });
    const price = this.run.depot ? `-${actionPrice(this.run.depot)}` : '';
    const buyChars = charsIn(buyW - 6);
    const buyRight = buy.ok ? price : ([buy.reason, SHORT_REASON[buy.reason]].find((r) => r !== undefined && r.length <= buyChars) ?? price);
    const buyLabel = firstFit(['Buy action', 'Buy', ''], buyChars - buyRight.length - 1);
    this.button(x + undoW + gap + tradeW + gap, y, buyW, buyLabel, buyRight, buy.ok, () => this.act({ kind: 'buyAction' }));
    this.button(x + w - outW, y, outW, 'Roll out', '', true, () => this.leave());
    // Under the buttons while a bot drives: it's the bot, and why it chose what's on screen.
    const bot = botLine(this.botWhy);
    this.botTextRows = this.botRows();
    this.botText = bot ? this.text(x, y + 16, bot, PAL.amber, { width: w, lines: this.botTextRows }) : null;
  }
}

/** What a bot's depot action puts on screen: the part it acts on, or the stock item; undefined to leave the selection as it is (Rearm all, a trade, a purchase). */
function botSelection(a: DepotAction): Selection | undefined {
  switch (a.kind) {
    case 'repair':
      return { kind: 'part', id: a.component };
    case 'repairArmor':
      return { kind: 'part', id: 'armor' };
    case 'rearm':
    case 'remove':
    case 'bind':
    case 'shell':
    case 'borrow':
      return { kind: 'part', id: a.slot };
    case 'removeAddon':
      return { kind: 'part', id: a.addon };
    case 'removeModule':
      return { kind: 'part', id: typeof a.bay === 'number' ? bayId(a.bay) : a.bay };
    case 'mod':
      return { kind: 'part', id: ARMOR_PARTS.includes(a.part) ? 'armor' : a.part };
    case 'install':
      return { kind: 'stock', index: a.stock };
    case 'installAddon':
      return { kind: 'addon', index: a.stock };
    case 'installModule':
      return { kind: 'module', index: a.stock };
    case 'installGrade':
      return 'armor' in a ? { kind: 'armorGrade' } : { kind: 'grade', index: a.stock };
    case 'rearmAll':
    case 'returnLoan':
    case 'keepLoan':
    case 'trade':
    case 'buyAction':
      return undefined;
  }
}

/**
 * The amber lines before an armor is bought over the one fitted (SPEC §8.2a, §5.7): its Plate goes with
 * the old armor, and a plain armor gives a kind up.
 */
function armorWarnings(s: BehemothSnapshot, offer: DepotArmorItem): string[] {
  const lost = offer.kind ? undefined : s.armorFit?.kind;
  return [
    ...(ARMOR_PARTS.some((part) => (s.mods[part]?.plate ?? 0) > 0) ? ['Its Plate goes with it and must be bought again.'] : []),
    ...(lost ? [`Plain armor: the ${armorKindWord(lost)} is lost.`] : []),
  ];
}

/** A bot's depot action for its log line, by its kind first: `install railgun turret`, `repair legFR`, `mod armor.front plate`. */
function botActionText(run: RunState, a: DepotAction): string {
  const d = run.depot;
  const { kind, ...rest } = a;
  let item: string | undefined;
  if (a.kind === 'install') item = d?.stock[a.stock]?.weapon;
  if (a.kind === 'installAddon') item = d?.addons[a.stock]?.addon;
  if (a.kind === 'installModule') item = d?.modules[a.stock]?.module;
  if (a.kind === 'installGrade') item = 'armor' in a ? d?.armorOffer && `armor gen ${d.armorOffer.gen}${d.armorOffer.kind ? ` ${armorKindWord(d.armorOffer.kind)}` : ''}` : d?.grades[a.stock] && `${d.grades[a.stock]!.component} gen ${d.grades[a.stock]!.gen}`;
  const where = Object.entries(rest).flatMap(([k, v]) => (k === 'stock' || k === 'armor' ? [] : [String(v)]));
  return [kind, ...(item ? [item] : []), ...where].join(' ');
}

/** Stock list row spacing. */
const STOCK_ROW = 12;
/** Room the stock list leaves below its last row. */
const STOCK_MARGIN = 4;
/** Width of the stock list's scroll gutter (arrows and thumb), when it scrolls. */
const STOCK_GUTTER = 9;

/** Actions whose buttons preview the change in load. */
const LOAD_ACTIONS = new Set<DepotAction['kind']>(['install', 'remove', 'installAddon', 'removeAddon', 'repair', 'installModule', 'removeModule', 'installGrade', 'borrow', 'returnLoan']);

/** Reasons a button says shorter when the whole one won't fit beside its label. */
const SHORT_REASON: Record<string, string> = { 'Not enough salvage': 'Salvage', 'No actions left': 'No actions', 'Fixed weapon': 'Fixed', Maxed: 'Max' };

/**
 * What a core component does on chassis `now`, or how it changes on `next` (a different grade),
 * a figure each: "output 10>16/s".
 */
function coreStats(now: ChassisDef, next: ChassisDef, comp: CoreComponent): string[] {
  const n = (a: number, b: number, unit = '') => {
    const f = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));
    return a === b ? `${f(a)}${unit}` : `${f(a)}>${f(b)}${unit}`;
  };
  const pct = (a: number | undefined, b: number | undefined) => n(Math.round((a ?? 1) * 100), Math.round((b ?? 1) * 100), '%');
  // The panel for the part itself shows its integrity on a line of its own.
  const hp = (a: number, b: number) => (now === next ? '' : `integrity ${n(a, b)}`);
  switch (comp) {
    case 'reactor':
      return [`output ${n(now.reactor.output, next.reactor.output, '/s')}`, `cap ${n(now.reactor.capacitor, next.reactor.capacitor)}`, hp(now.reactor.hp, next.reactor.hp)];
    case 'sensors':
      return [`reveal ${n(Math.round(now.revealRadius), Math.round(next.revealRadius))}`, `reach ${pct(now.sensorReach, next.sensorReach)}`, hp(now.sensorsHp, next.sensorsHp)];
    case 'fireControl':
      return [
        `channels ${n(now.fireControl.channels, next.fireControl.channels)}`,
        `fire keys ${n(now.fireControl.keys ?? 0, next.fireControl.keys ?? 0)}`,
        `spread ${pct(now.fireControl.spread, next.fireControl.spread)}`,
        hp(now.fireControl.hp, next.fireControl.hp),
      ];
    case 'magazine':
      return [`ammo ${pct(now.magazine.ammo, next.magazine.ammo)}`, `cook-off ${pct(now.magazine.cookOff, next.magazine.cookOff)}`, hp(now.magazine.hp, next.magazine.hp)];
    case 'treads': {
      // Over every one of the hull's own drive sets.
      const sum = (c: ChassisDef, f: (d: DriveSetDef) => number) => c.drive.sets.reduce((t, d) => t + f(d), 0);
      return [`capacity ${n(sum(now, (d) => d.capacity), sum(next, (d) => d.capacity), 't')}`, hp(sum(now, (d) => d.hp), sum(next, (d) => d.hp))];
    }
  }
}

/** What an add-on does, a figure each. */
function addonStats(def: AddonDef, c: ChassisDef): string[] {
  const slot = c.addonMounts[def.id]?.hardpoint;
  switch (def.kind) {
    case 'plow':
      return [`Takes ${def.hp} ram damage (not fire)`, `ram ${Math.round(def.ram * 100)}%`, ...(def.breaksRock ? ['crushes rock', 'buildings -20%, all on the blade'] : [])];
    case 'panels':
      return ['Spares the hull from a cook-off once; repair to re-arm'];
    case 'ecm':
      return [`Throws ${Math.round(def.chance * 100)}% of missiles homing on you off their lock`, `-${def.power} power/s`];
    case 'treads':
      return [`+${def.capacity} t capacity`, `+${def.hp} tread hp`, 'wider hull'];
    case 'amphib': {
      const pct = `${Math.round(WADING.amphib * 100)}%`;
      return ['deep water: no tread wear', `deep: ${pct} min to cruise`, `shallow: ${pct} cruise to top`];
    }
    case 'mount':
      return [slot ? `${slot.size} hardpoint, ${mountDesc(slot)}` : 'hardpoint'];
    case 'trailer':
      return [`${def.armor} armor`, `${def.bays.length} bays`, `treads feel ${Math.round(MASS.towed * 100)}%`];
  }
}

/** Every bay a module can go in, by component id: the hull's deck bays, then the trailer's in tow. */
function bayIds(s: BehemothSnapshot): string[] {
  return [...(CHASSIS[s.chassis].deckBays ?? []).map((_, i) => deckId(i)), ...(s.trailer?.bays ?? []).map((_, i) => bayId(i))];
}

/** A bay's name: "Deck bay 1", or the trailer's "Front bay", "Rear bay", ... */
function bayLabel(s: BehemothSnapshot, id: string): string {
  const k = deckIndex(id);
  return k !== null ? deckName(k) : bayName(bayIndex(id) ?? 0, s.trailer?.bays.length);
}

/** A drive's own word for one of its sets, inside a figure ("tread hp"). */
const DRIVE_WORD: Record<DriveKind, string> = { treads: 'tread', legs: 'leg', skirts: 'skirt' };

/** What a module does, a figure each; a drone bay's count in a hangar too, if one flies more (`hangar`: the drones it adds). */
function moduleStats(def: ModuleDef, drive: DriveKind, hangar: number): string[] {
  const drones = isDroneBay(def) ? (hangar > 0 ? `${def.drones} drones, ${def.drones + hangar} in a hangar` : `${def.drones} drones`) : '';
  switch (def.kind) {
    case 'pod': {
      const w = WEAPONS[def.weapon];
      // One big round (the BFR): what it does when it lands.
      if (w.ammo === 1 && w.projectile.kind === 'shell') return ['1 shot', `dmg ${w.projectile.damage}`, `blast ${w.projectile.blastRadius}`, `range ${w.projectile.maxRange}`, 'on Space by default'];
      return [`salvos of ${w.salvo?.count ?? 1}`, `${w.ammo ?? 0} shots`, 'on Space by default'];
    }
    case 'bunker':
      return [`${def.loads} full loads`, `${def.reload}s to pass one forward`];
    case 'generator':
      return [`+${def.output} power/s`, `+${def.capacitor} capacitor`];
    case 'drones':
      return [drones, `${def.pool} ${DRIVE_WORD[drive]} hp a battle`, `-${def.power} power/s each`];
    case 'sentinels':
      return [drones, 'shoot down missiles and shells', `-${def.power} power/s each`];
    case 'hunters':
      return [drones, 'never run dry', `-${def.power} power/s each`];
  }
}

/** Where a mount fires, in words. */
export function mountDesc(slot: HardpointSlotDef): string {
  // A ring's main slot is a turret whatever its size (the Carrier's island), as a second L gun on it
  // is; any other slot on a ring is a coax.
  if (slot.ring !== undefined) return slot.size === 'L' || isRingMain(slot) ? 'turret, fires all round' : 'coax, fires where the turret points';
  if (slot.arc.half >= 180) return 'fires all round';
  const { center, half } = slot.arc;
  if (slot.position === 'front' && center === 0) return `fires forward (+-${half} deg)`;
  const side = center < 0 ? 'left' : 'right';
  // An arc that reaches across the centerline out to its own side (the Lance's faces).
  if (slot.position === 'front' && half > Math.abs(center)) return `fires ahead and out to the ${side} (${half - Math.abs(center)} deg ${center < 0 ? 'right' : 'left'} to ${Math.abs(center) + half} deg ${side})`;
  // A one-sided arc (the Lance's bow and shoulders): from dead ahead out to its own side (+y is right).
  if (slot.position === 'front') return `fires ahead and out to the ${side} (${Math.max(0, Math.abs(center) - half)} to ${Math.abs(center) + half} deg)`;
  return `fires to the ${slot.position}`;
}

/**
 * A weapon's name in the For sale list's name column: its name, but a better make's short name where
 * its name would not fit whole (with the room a selected row's marker takes), so the generation and
 * the weapon always show ("Gen 3 ballistic", not "Gen 3 ballistic missi.."). A first generation's
 * name is as it always was, clipped by the column.
 */
function stockName(id: WeaponId, gen?: Gen): string {
  const name = weaponName(id, gen);
  return gen !== undefined && gen > firstGen(id) && name.length > STOCK_NAME ? weaponShort(id, gen) : name;
}

/** The For sale list's name column, less a selected row's marker. */
const STOCK_NAME = 21;

/** A weapon's short name inside a sentence: lower case, with a better make's "Gen" kept as a grade's is ("Repair Gen 2 cannon"). */
function shortInline(id: WeaponId, gen?: Gen): string {
  return gen !== undefined && gen > firstGen(id) ? weaponShort(id, gen) : WEAPONS[id].short.toLowerCase();
}

/** A weapon's figures: damage, rate, range, and ammo or power. */
function weaponStats(w: WeaponDef): string[] {
  const p = w.projectile;
  const parts: string[] = [];
  if (p.kind === 'intercept') {
    parts.push(`hit ${Math.round(p.chance.missile * 100)}% vs missiles`, `range ${p.range}`);
    // What a better make of point defense steps (SPEC §8.2a): how fast it fires.
    if (genOf(w) > firstGen(w.id)) parts.push(`reload ${w.reload}s`);
  } else if (p.kind === 'pulse') {
    parts.push(`stuns ${p.stun}s`, `reach ${p.radius}`, `reload ${w.reload}s`);
  } else {
    const pellets = p.kind === 'bullet' ? p.pellets : undefined;
    const n = w.salvo ? `${w.salvo.count}x` : pellets ? `${pellets}x` : '';
    parts.push(`dmg ${n}${p.damage}`);
    if ((p.kind === 'shell' || p.kind === 'missile') && p.blastRadius > 0) parts.push(`blast ${p.blastRadius}`);
    parts.push(`reload ${w.reload}s`, `range ${p.kind === 'shell' ? p.maxRange : p.range}`);
    if (p.kind === 'shell' && p.pool) parts.push(`burns ${p.pool.dps}/s ${p.pool.duration}s`);
    if (p.kind === 'flame') parts.push(`burns ${p.burn.dps}/s ${p.burn.duration}s`);
    if (p.kind === 'shell' && p.incendiary) parts.push(`burns ${p.incendiary.dps}/s ${p.incendiary.duration}s`);
    if (p.kind === 'rail') parts.push(`pierces, -${Math.round((1 - p.falloff) * 100)}% each`);
    if (p.kind === 'arc') parts.push(`leaps ${p.jumps}`);
  }
  if (w.ammo !== undefined) parts.push(`${w.ammo} shots`);
  if (w.power !== undefined) parts.push(`power ${w.power}`);
  return parts;
}
