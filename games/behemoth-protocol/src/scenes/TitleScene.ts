import Phaser from 'phaser';
import { RESOLUTION } from '../config';
import { CHAR_W, LINE_H, tableRows, wrapText } from '../render/text/textLayout';
import { below, updateText, uiText, type TextStyle } from '../render/text/uiText';
import { hex, PAL } from '../render/palette';
import { BIOME_IDS } from '../content/biomes';
import { ADDONS } from '../content/addons';
import { CHASSIS, type ChassisId } from '../content/chassis';
import { DEFAULT_DIFFICULTY, DIFFICULTIES, DIFFICULTY_IDS, difficultyBrief, type DifficultyId } from '../content/difficulties';
import { DIRECTIVES, DIRECTIVE_IDS, NO_EXTRACTION, type DirectiveId } from '../content/directives';
import { loadEndlessBest, type EndlessBest } from '../save/endless';
import { loadRun } from '../save/runSave';
import { loadScores } from '../save/scores';
import { SCORE, SECTOR_MAP } from '../content/tuning';
import { TRAILER_MODULES } from '../content/trailer';
import { armorName } from '../content/upgrades';
import { weaponShort } from '../content/weaponGens';
import type { ScoreEntry } from '../sim/scores';
import { newRun, runWhere, type RunState } from '../sim/run';
import { arsenalOf, hasNews, lockFor, resumedArsenal, type ServiceRecord } from '../sim/record';
import type { BaySnapshot } from '../sim/run';
import type { Survivor } from '../sim/survivors';
import type { CommendationId, Unlock } from '../content/commendations';
import { grouped } from './endless';
import { checkpoint, enterNode, randomSeed, startEndless, type RunContext } from './flow';
import { locksOpen, pageRecord, recordOverridden, releasedLocks, setLocksOpen } from './record';
import { phraseBanner, phraseKey } from './phrase';
import { pageSurvivors } from './recordHooks';
import { botDriving } from '../input/botSwitch';
import { fitCamera } from './screen';
import { keyLabel } from '../input/gamepad';
import { padMenu } from '../input/padMenu';
import { noticeOf } from '../render/light/lightChoice';
import { offBy } from '../render/light/lightSwitch';
import { CAPTION_MARGIN, DEMO, demoCaptionLines } from './demo';
import { VERSION } from '../version';

/** The gap the title's centered lines keep from the screen's sides. */
const MARGIN = 8;

/** How long the secret phrase's banner stays up (SPEC §9.1 "The secret phrase": "gone after a few seconds"). */
const BANNER_MS = 3000;

/** What the title's keys are bound on: the scene's keyboard, or a test's stand-in. */
interface KeySource {
  on(event: string, fn: (e: KeyboardEvent) => void): unknown;
}

/** Whether this visit has shown a title yet: the light's notice is on the first one only. */
let titled = false;

/** The hulls the run setup offers, in `CHASSIS` order: the Class II first, and the default (SPEC §5.5). */
export const HULL_CHOICES = Object.keys(CHASSIS) as ChassisId[];

/**
 * The run setup's list: the three Directives, then No extraction (SPEC §3.2), the endless run, at
 * this index; the settings' rows follow them (`SETUP_ENTRIES` is the Hull row's).
 */
export const NO_EXTRACTION_ENTRY = DIRECTIVE_IDS.length;
export const SETUP_ENTRIES = NO_EXTRACTION_ENTRY + 1;

/** The line under the run setup's rows: the hull, the difficulty's rules, and what the length means. */
export function setupSummary(hull: ChassisId, difficulty: DifficultyId, sectors: number): string {
  const length = sectors === 1 ? '1 sector: a short run' : sectors >= BIOME_IDS.length ? `${sectors} sectors: every biome, a long run` : `${sectors} sectors: the standard run`;
  return `${CHASSIS[hull].name}.  ${DIFFICULTIES[difficulty].name}: ${difficultyBrief(difficulty)}.  ${length}.`;
}

/** The line under the run setup's rows with No extraction chosen: the hull, and why the other two rows are dimmed. */
export function endlessSummary(hull: ChassisId): string {
  return `${CHASSIS[hull].name}.  ${NO_EXTRACTION.name}: difficulty and sectors don't apply; the defenders grow stronger as you go.`;
}

/** A machine the Select machine window offers (SPEC §3.2): a hull on its stock loadout, or a survivor as it was fitted. */
export type Machine = ChassisId | Survivor;

/** The window's line where the survivors would be, while there are none. */
export const NO_SURVIVORS = 'No survivors yet. A machine that comes through a run alive is kept here.';

/** A survivor's row in the window: its callsign and its hull ("Glasya-Labolas, Strider"). */
export function survivorName(s: Survivor): string {
  return `${s.callsign}, ${CHASSIS[s.behemoth.chassis].name}`;
}

/** The right of a survivor's row: how its run ended and the day, which tells two of one callsign and hull apart. */
export function survivorEnded(s: Survivor): string {
  return `Directive ${s.outcome === 'won' ? 'complete' : 'failed'} ${s.date}`;
}

/** The line under the window's list with a stock hull under the cursor. */
export function stockSummary(hull: ChassisId): string {
  return `${CHASSIS[hull].name}.  Stock loadout.`;
}

/** The line under the window's list with a survivor under the cursor: which it is, how and when its run ended, and how it rolls out. */
export function survivorSummary(s: Survivor): string {
  return `${survivorName(s)}.  ${survivorEnded(s)}.  As it was fitted, repaired and rearmed.`;
}

/**
 * A survivor's fit in the two lines a stock hull's blurb takes: its weapons by their short names
 * (each kind at each generation once, with how many; "Gen 3 cannon" above a weapon's first), how
 * many add-ons, what its trailer and its deck bays carry, an armor of a kind by its name, and its grades
 * and mods counted.
 */
export function survivorFit(s: Survivor): string {
  const b = s.behemoth;
  const counted = (names: string[]) => [...new Set(names)].map((n) => [n, names.filter((o) => o === n).length] as const).map(([n, k]) => (k > 1 ? `${n} x${k}` : n)).join(', ');
  const some = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
  const modules = (bays: readonly (BaySnapshot | null)[]) => counted(bays.flatMap((bay) => (bay ? [TRAILER_MODULES[bay.module].short] : []))) || 'empty';
  const addons = b.addons.filter((a) => ADDONS[a.id].kind !== 'trailer').length;
  // The core parts' grades and the armor's, as one grade over Gen 1 (SPEC §8.2a); a kind is named, not counted (§5.7).
  const armor = b.armorFit;
  const grades = Object.keys(b.grades).length + ((armor?.gen ?? 1) > 1 ? 1 : 0);
  const mods = Object.values(b.mods).reduce((n, tracks) => n + Object.values(tracks ?? {}).filter((level) => (level ?? 0) > 0).length, 0);
  const upgrades = [...(grades > 0 ? [some(grades, 'grade')] : []), ...(mods > 0 ? [some(mods, 'mod')] : [])].join(', ');
  return [
    counted(b.hardpoints.flatMap((h) => (h.weapon ? [weaponShort(h.weapon, h.gen)] : []))) || 'Unarmed',
    ...(addons > 0 ? [some(addons, 'add-on')] : []),
    ...(b.trailer ? [`Trailer: ${modules(b.trailer.bays)}`] : []),
    ...(b.deck?.some((bay) => bay) ? [`Deck: ${modules(b.deck)}`] : []),
    ...(armor?.kind ? [armorName(armor.gen, armor.kind)] : []),
    ...(upgrades ? [upgrades] : []),
  ]
    .map((part) => `${part}.`)
    .join('  ');
}

/** The Select machine window's key line. */
export function machineHint(): string {
  return [`${keyLabel('Enter', 'A')} - roll out`, 'Up/Down - machine', `${keyLabel('Esc', 'B')} - back`].join('    ');
}

/** What the run setup has chosen. `directive`: null for No extraction, which is not a Directive (its difficulty and length don't apply). */
export interface SetupChoice {
  hull: ChassisId;
  directive: DirectiveId | null;
  difficulty: DifficultyId;
  sectors: number;
}

/**
 * Why a run can't start on this setup (SPEC §9.1): the line of the first lock in the order the
 * setup lists them, the hull's, the Directive's, the difficulty's, then the run length's ("Locked.
 * Destroy 10 hovercraft: 4 of 10."); with No extraction, the hull's then its own; null when all are
 * open. A bot at the controls is never refused.
 */
export function startRefusal(record: ServiceRecord, c: SetupChoice, bot: boolean, released: readonly CommendationId[] = []): string | null {
  if (bot) return null;
  const lock = (choice: Unlock) => lockFor(record, choice, released);
  if (c.directive === null) return (lock({ hull: c.hull }) ?? lock({ noExtraction: true }))?.line ?? null;
  return (lock({ hull: c.hull }) ?? lock({ directive: c.directive }) ?? lock({ difficulty: c.difficulty }) ?? lock({ sectors: c.sectors }))?.line ?? null;
}

export type SetupKey = 'up' | 'down' | 'left' | 'right';

/**
 * Where a key takes the run setup's cursor, and the step it makes in the setting the cursor is on
 * (-1, 0, or 1). The rows: the list's lines (the Directives 0, 1, 2, and No extraction 3), then
 * Hull, Difficulty, and Sectors; `chosen` is the line chosen. On the list, up and down go round it
 * and right goes to Hull; on the settings, up and down move between them (up from Hull back to the
 * chosen line, down from the last nowhere) and left and right change the row's value. With No
 * extraction chosen, Difficulty and Sectors don't apply: the cursor never goes past Hull.
 */
export function setupCursor(focus: number, chosen: number, key: SetupKey): { focus: number; change: number } {
  const n = SETUP_ENTRIES;
  if (focus < n) {
    if (key === 'up' || key === 'down') return { focus: (focus + (key === 'up' ? n - 1 : 1)) % n, change: 0 };
    return { focus: key === 'right' ? n : focus, change: 0 };
  }
  if (key === 'up') return { focus: focus === n ? chosen : focus - 1, change: 0 };
  if (key === 'down') return { focus: Math.min(focus + 1, chosen === NO_EXTRACTION_ENTRY ? n : n + 2), change: 0 };
  return { focus, change: key === 'left' ? -1 : 1 };
}

/**
 * The run setup's key line, for where the cursor is: on the Directives, or on the settings. With No
 * extraction chosen (`endless`) the Hull row is the only setting, so up is the one way off it.
 */
export function setupHint(focus: number, endless = false): string {
  const enter = `${keyLabel('Enter', 'A')} - roll out`;
  const esc = `${keyLabel('Esc', 'B')} - back`;
  const keys =
    focus < SETUP_ENTRIES
      ? ['Up/Down - Directive', 'Right - settings']
      : endless
        ? ['Left/Right - change', 'Up - Directives']
        : ['Up/Down - setting', 'Left/Right - change', 'Up from Hull - Directives'];
  return [enter, ...keys, esc].join('    ');
}

/** A padlock, 5 × 5 pixels like a glyph: the mark beside a locked hull or Directive in the run setup. */
function drawLock(g: Phaser.GameObjects.Graphics, x: number, y: number): void {
  g.fillRect(x + 1, y, 3, 1).fillRect(x + 1, y + 1, 1, 1).fillRect(x + 3, y + 1, 1, 1).fillRect(x, y + 2, 5, 3);
}

/**
 * Title screen (SPEC §10): continue the saved run or start a new one. A new run starts with the run
 * setup: picking its Directive, its hull (SPEC §5.5), its difficulty, and its length in sectors
 * (SPEC §3); or No extraction, the endless run (SPEC §3.2), under the Directives, which takes a hull
 * and no difficulty or length (those rows are dimmed). Rolling out a Directive run while a run is
 * saved asks first, since it abandons that run (the safe answer under the cursor); an endless run is
 * never saved and leaves the saved run alone, so it asks nothing.
 *
 * Confirming No extraction opens the **Select machine** window in the setup's place (the user, Dec
 * 22, 2026; SPEC §3.2 "Survivors"): the open stock hulls, the cursor on the one the Hull row chose,
 * then the survivors kept (`pageSurvivors`), or a line saying there are none yet. Up and down go
 * round it, Enter rolls out as the machine under the cursor (a click on a row moves the cursor to it,
 * and on the row under the cursor rolls out), Esc goes back to the setup as it was.
 * The setup is two lists with a cursor (`setupCursor`): up and down go round the Directives, right
 * goes on to the three settings' rows, where up and down move between them (up from the first back
 * to the Directives) and left and right change the one the cursor is on. Everything can be clicked. The chosen hull's line (its `blurb`) sits under the rows. Behind it, the attract
 * mode (`DemoBattleScene`) plays short clips of the autopilot fighting in each biome.
 *
 * The service record (SPEC §9.1): an entry under the prompt opens it (`RecordScene`, over the
 * title, which sleeps meanwhile and wakes as it was), marked while the record has news. A hull, a
 * Directive, a difficulty, or a run length the record hasn't authorized is listed dimmed, with a
 * padlock; with the cursor on it, the line under the rows says what opens it, and a run can't be
 * started on it (`startRefusal`).
 */
export class TitleScene extends Phaser.Scene {
  private saved: RunState | null = null;
  /** The question over the saved run, asked as a Directive run rolls out: the answer under the cursor (0 keep it, 1 abandon it); null while not asked. */
  private abandoning: 0 | 1 | null = null;
  private prompt!: Phaser.GameObjects.BitmapText;
  /** The title's own lines, hidden while the run setup is up. */
  private titleText: Phaser.GameObjects.GameObject[] = [];
  /** The run setup: the Directive picker (null while it's closed) and its lines. */
  private choosing: number | null = null;
  private picker: Phaser.GameObjects.BitmapText[] = [];
  private orders!: Phaser.GameObjects.BitmapText;
  private pickerHint!: Phaser.GameObjects.BitmapText;
  /** The row the cursor is on: a Directive's line, then the hull's row, the difficulty's, and the length's. */
  private focus = 0;
  private cursor!: Phaser.GameObjects.BitmapText;
  /** The run setup's settings: each opens on its default (user's call, Nov 2026: Normal, three sectors; the Class II). */
  private hull: ChassisId = HULL_CHOICES[0]!;
  private difficulty: DifficultyId = DEFAULT_DIFFICULTY;
  private sectors: number = SECTOR_MAP.sectors;
  /** The settings' rows: each one's label and options, and the line under them that sums up what's chosen. */
  private rowLabels: Phaser.GameObjects.BitmapText[] = [];
  private levels: Phaser.GameObjects.BitmapText[] = [];
  private lengths: Phaser.GameObjects.BitmapText[] = [];
  private hulls: Phaser.GameObjects.BitmapText[] = [];
  /** The Select machine window: the row under its cursor in `machines` (null while it's closed), what it offers, and what it is drawn with. */
  private machine: number | null = null;
  private machines: Machine[] = [];
  private machineUi: Phaser.GameObjects.GameObject[] = [];
  /** A dev switch's sample survivors are on the page's list (`?survivors=`): a run as one counts for nothing. */
  private sampled = false;
  /** The chosen hull's line, under the rows. */
  private hullLine!: Phaser.GameObjects.BitmapText;
  private settingsBrief!: Phaser.GameObjects.BitmapText;
  /** The menu band's extension under the run setup, where it runs longer than the band. */
  private pickerBack!: Phaser.GameObjects.Rectangle;
  /** The padlocks beside the locked choices, and the dark plates under them and their names. */
  private lockMarks!: Phaser.GameObjects.Graphics;
  private lockPlates!: Phaser.GameObjects.Graphics;
  /** The service record's entry, under the prompt. */
  private recordEntry!: Phaser.GameObjects.BitmapText;
  /** Letters of the secret phrase typed so far on the title (`phraseKey`). */
  private typed = 0;
  /** The phrase's banner while it is up, and what takes it down. */
  private banner: Phaser.GameObjects.BitmapText[] = [];
  private bannerTimer: Phaser.Time.TimerEvent | null = null;

  constructor() {
    super('title');
  }

  create(): void {
    fitCamera(this);
    const { width, height } = RESOLUTION;
    const cx = width / 2;
    this.saved = loadRun();
    this.abandoning = null;
    this.choosing = null;
    this.machine = null;
    this.machineUi = [];
    this.picker = [];
    this.rowLabels = [];
    this.levels = [];
    this.lengths = [];
    this.hulls = [];
    this.focus = 0;
    this.typed = 0;
    this.banner = [];
    this.bannerTimer = null;
    this.hull = HULL_CHOICES[0]!;
    this.difficulty = DEFAULT_DIFFICULTY;
    this.sectors = SECTOR_MAP.sectors;
    // Centered lines, fitted to the screen: a long one wraps (or, with `lines`, is clipped).
    const text = (y: number, s: string, color: string, scale = 1, style: TextStyle = {}) =>
      uiText(this, cx, y, s, { color, scale, align: 'center', width: width - 2 * MARGIN, ...style });

    // The attract mode runs underneath, dimmed, with a darker band so the menu reads over it.
    this.scene.launch('demo');
    this.scene.bringToTop();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.scene.stop('demo'));
    this.add.rectangle(0, 0, width, height, hex(PAL.hudBg), 0.2).setOrigin(0, 0);
    this.add.rectangle(0, Math.round(height * 0.25), width, Math.round(height * 0.47), hex(PAL.hudBg), 0.5).setOrigin(0, 0);
    const top = Math.round(height * 0.28);
    this.titleText = [
      text(top, 'Behemoth', PAL.hudText, 5),
      text(top + 36, 'Protocol', PAL.glow, 3),
      this.add.rectangle(cx - 70, top + 62, 140, 1, hex(PAL.hudLine)).setOrigin(0, 0),
    ];
    this.prompt = text(Math.round(height * 0.62), '', PAL.hudText);
    // The service record's entry, under the prompt (placed by `refresh`, as the prompt's lines change).
    this.recordEntry = text(0, '', PAL.hudText, 1, { lines: 1 });
    this.recordEntry.setInteractive({ useHandCursor: true }).on('pointerdown', () => this.openRecord());
    this.scoreList(loadScores().slice(0, SCORE.shown), loadEndlessBest());
    // The build's version, bottom right (the attract mode's caption takes the top left).
    uiText(this, width - 6, height - 6, VERSION, { color: PAL.hudDim, align: 'right', valign: 'bottom' }).setDepth(10);
    this.lightNotice();

    // The run setup (SPEC §10): choose the Directive, then the difficulty and the run's length under its orders.
    // First the plates the locked choices sit on, so they're under the text.
    this.lockPlates = this.add.graphics().setVisible(false);
    this.picker.push(text(top, 'Choose your Directive', PAL.glow, 2));
    // The Directives, then No extraction (SPEC §3.2), listed as a Directive is.
    const entries = [...DIRECTIVE_IDS.map((id) => DIRECTIVES[id]), NO_EXTRACTION];
    entries.forEach((entry, i) => {
      // One line each, with room at the left for the cursor.
      const line = text(top + 22 + i * 12, `${i + 1}  ${entry.name} - ${entry.brief}`, PAL.hudDim, 1, { lines: 1, width: width - 2 * MARGIN - 6 * CHAR_W });
      line.setInteractive({ useHandCursor: true }).on('pointerdown', () => (this.choosing === i && this.focus === i ? this.startRun() : this.choose(i)));
      this.picker.push(line);
    });
    const ordersY = top + 22 + SETUP_ENTRIES * 12 + 8;
    this.orders = text(ordersY, '', PAL.hudText, 1, { width: this.ordersWidth() * CHAR_W });
    this.picker.push(this.orders);
    // The settings: three rows clear of the longest orders, their options in the same columns.
    const ordersLines = Math.max(...entries.map((e) => wrapText(e.orders, this.ordersWidth()).length));
    const rowY = ordersY + ordersLines * LINE_H + 7;
    const gap = 3 * CHAR_W;
    const rows: { label: string; options: string[]; into: Phaser.GameObjects.BitmapText[]; pick: (i: number) => void }[] = [
      { label: 'Hull', options: HULL_CHOICES.map((id) => CHASSIS[id].name), into: this.hulls, pick: (i) => this.setHull(HULL_CHOICES[i]!) },
      { label: 'Difficulty', options: DIFFICULTY_IDS.map((id) => DIFFICULTIES[id].name), into: this.levels, pick: (i) => this.setDifficulty(DIFFICULTY_IDS[i]!) },
      { label: 'Sectors', options: SECTOR_MAP.sectorChoices.map(String), into: this.lengths, pick: (i) => this.setSectors(SECTOR_MAP.sectorChoices[i]!) },
    ];
    const labelW = Math.max(...rows.map((r) => r.label.length)) * CHAR_W;
    const colW = Math.max(...rows.flatMap((r) => r.options.map((o) => o.length))) * CHAR_W;
    const cols = Math.max(...rows.map((r) => r.options.length));
    const rowX = cx - Math.round((labelW + cols * (gap + colW)) / 2);
    rows.forEach((row, r) => {
      const y = rowY + r * 9;
      const label = uiText(this, rowX, y, row.label, { color: PAL.hudDim });
      this.rowLabels.push(label);
      this.picker.push(label);
      row.options.forEach((option, i) => {
        const t = uiText(this, rowX + labelW + gap + i * (colW + gap), y, option, { color: PAL.hudDim });
        // The whole column is the target (a lone digit is four pixels wide).
        t.setInteractive({ hitArea: new Phaser.Geom.Rectangle(-gap / 2, -2, colW + gap, 9), hitAreaCallback: Phaser.Geom.Rectangle.Contains, useHandCursor: true });
        t.on('pointerdown', () => {
          // With No extraction chosen, only the hull can be changed.
          if (r > 0 && this.endless()) return;
          row.pick(i);
          this.setFocus(SETUP_ENTRIES + r);
        });
        row.into.push(t);
        this.picker.push(t);
      });
    });
    // The chosen hull's line (up to two), then the summary of all three.
    const hullY = rowY + rows.length * 9 + 2;
    this.hullLine = text(hullY, '', PAL.hudText, 1, { lines: 2 });
    this.picker.push(this.hullLine);
    const briefY = hullY + 2 * LINE_H + 2;
    this.settingsBrief = text(briefY, '', PAL.hudDim, 1, { lines: 1 });
    this.picker.push(this.settingsBrief);
    this.cursor = uiText(this, 0, 0, '>', { color: PAL.glow });
    this.picker.push(this.cursor);
    const hintY = Math.max(Math.round(height * 0.66), briefY + 11);
    this.pickerHint = text(hintY, '', PAL.hudText, 1, { lines: 1 });
    this.picker.push(this.pickerHint);
    // On a short screen the setup runs past the menu's band: more of it, behind the last lines.
    const bandEnd = Math.round(height * 0.25) + Math.round(height * 0.47);
    this.pickerBack = this.add.rectangle(0, bandEnd, width, Math.max(0, hintY + 12 - bandEnd), hex(PAL.hudBg), 0.5).setOrigin(0, 0).setDepth(-1).setVisible(false);
    this.lockMarks = this.add.graphics().setVisible(false);
    this.setHull(this.hull);
    this.setDifficulty(this.difficulty);
    this.setSectors(this.sectors);
    for (const p of this.picker) p.setVisible(false);
    this.refresh();

    const { go, back, fresh, record, press } = this.bindKeys(this.input.keyboard!);
    // Back from the record: the title as it was, its mark brought up to date.
    const woke = () => this.refresh();
    this.events.on(Phaser.Scenes.Events.WAKE, woke);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.events.off(Phaser.Scenes.Events.WAKE, woke));
    // The pad: A (or Start) as Enter, B as Esc, Y as N, X as R, the D-pad or left stick to choose.
    padMenu(
      this,
      { a: go, start: go, b: back, y: fresh, x: record, up: () => press('up'), down: () => press('down'), left: () => press('left'), right: () => press('right') },
      () => this.refresh(),
    );
  }

  /**
   * The title's keys, bound on `kb` (the keyboard hears a key's own binding first, then any key's),
   * and what the pad shares with them. The secret phrase (SPEC §9.1) listens to every key on the title
   * itself (`phraseKey`); R and N hold back while they carry it on, so typing it never leaves the title.
   */
  private bindKeys(kb: KeySource) {
    const go = () => (this.machine !== null ? this.rollOutMachine() : this.abandoning !== null ? this.answer() : this.choosing !== null ? this.startRun() : this.saved ? this.continueRun() : this.openPicker());
    kb.on('keydown-ENTER', go);
    kb.on('keydown-SPACE', go);
    kb.on('keydown-C', () => this.choosing === null && this.saved && this.continueRun());
    // Whether the title holds back what this key does, as the next letter of the phrase.
    const phrase = (e: KeyboardEvent) => this.onTitle() && phraseKey(this.typed, e.key).held;
    // A new run: the setup opens straight away, saved run or not (the question waits for a Directive run's roll-out).
    const fresh = () => this.choosing === null && this.openPicker();
    kb.on('keydown-N', (e) => phrase(e) || fresh());
    // The service record: from the title itself, not the run setup or the question over a saved run.
    const record = () => this.choosing === null && this.openRecord();
    kb.on('keydown-R', (e) => phrase(e) || record());
    kb.on('keydown', (e) => this.typePhrase(e.key));
    // Back: from the question to the setup as it was (the run kept); from the setup to the title.
    const back = () => {
      if (this.machine !== null) this.closeMachines();
      else if (this.abandoning !== null) this.abandoning = null;
      else this.choosing = null;
      this.refresh();
    };
    kb.on('keydown-ESC', back);
    // The cursor (`setupCursor`): a Directive's line it lands on is chosen; on a setting, left and right change it.
    const step = <T,>(list: readonly T[], at: T, d: number): T => list[(list.indexOf(at) + d + list.length) % list.length]!;
    const press = (key: SetupKey) => {
      if (this.choosing === null) return;
      // In the Select machine window, up and down go round its list.
      if (this.machine !== null) {
        if (key === 'up' || key === 'down') this.moveMachine(key === 'up' ? -1 : 1);
        return;
      }
      // On the question, any arrow moves between its two answers.
      if (this.abandoning !== null) {
        this.abandoning = this.abandoning === 0 ? 1 : 0;
        this.refresh();
        return;
      }
      const to = setupCursor(this.focus, this.choosing, key);
      if (to.focus < SETUP_ENTRIES) {
        if (to.focus !== this.focus) this.choose(to.focus);
      } else if (to.focus !== this.focus) this.setFocus(to.focus);
      if (to.change === 0) return;
      const row = to.focus - SETUP_ENTRIES;
      if (row === 0) this.setHull(step(HULL_CHOICES, this.hull, to.change));
      else if (row === 1) this.setDifficulty(step(DIFFICULTY_IDS, this.difficulty, to.change));
      else if (row === 2) this.setSectors(step<number>(SECTOR_MAP.sectorChoices, this.sectors, to.change));
    };
    for (const k of ['UP', 'W']) kb.on(`keydown-${k}`, () => press('up'));
    for (const k of ['DOWN', 'S']) kb.on(`keydown-${k}`, () => press('down'));
    for (const k of ['LEFT', 'A']) kb.on(`keydown-${k}`, () => press('left'));
    for (const k of ['RIGHT', 'D']) kb.on(`keydown-${k}`, () => press('right'));
    for (let i = 0; i < SETUP_ENTRIES; i++) kb.on(`keydown-${['ONE', 'TWO', 'THREE', 'FOUR', 'FIVE'][i]}`, () => this.choosing !== null && this.abandoning === null && this.machine === null && this.choose(i));
    return { go, back, fresh, record, press };
  }

  /** The title itself is up: no run setup, question, or Select machine window over it (the record puts it to sleep, and it hears nothing then). */
  private onTitle(): boolean {
    return this.choosing === null && this.abandoning === null && this.machine === null;
  }

  /**
   * A key toward the secret phrase (SPEC §9.1 "The secret phrase"), heard only on the title itself:
   * anywhere else it starts over. Whole, it opens every lock, or puts them back as earned, and says so.
   */
  private typePhrase(key: string): void {
    const step = this.onTitle() ? phraseKey(this.typed, key) : { typed: 0, whole: false };
    this.typed = step.typed;
    if (!step.whole) return;
    setLocksOpen(!locksOpen());
    this.showBanner(locksOpen());
  }

  /**
   * The phrase's banner: its two lines centered between the title's name and the prompt, in the
   * title's letters, for `BANNER_MS`; hidden with the title's own lines while the setup is up.
   */
  private showBanner(open: boolean): void {
    this.clearBanner();
    const { width, height } = RESOLUTION;
    // Just under the rule beneath "Protocol" (`create`'s `top` + 62).
    const y = Math.round(height * 0.28) + 67;
    const [head, line] = phraseBanner(open);
    const text = (at: number, s: string, color: string, scale: number) => uiText(this, width / 2, at, s, { color, scale, align: 'center', width: width - 2 * MARGIN, lines: 1 });
    this.banner = [text(y, head, PAL.glow, 2), text(y + 14, line, PAL.hudText, 1)];
    this.bannerTimer = this.time.delayedCall(BANNER_MS, () => this.clearBanner());
  }

  private clearBanner(): void {
    this.bannerTimer?.remove();
    this.bannerTimer = null;
    for (const t of this.banner) t.destroy();
    this.banner = [];
  }

  /**
   * Why the light is off, on the visit's first title, where the start's check put the page there by
   * itself (render/light/lightChoice.ts `noticeOf`; none where the address asked for a quality): top right,
   * on a dark backing as the attract mode's caption is, which it stands beside, above the menu's band
   * (clear of the run setup, the score list, and the version), for as long as the title is up.
   */
  private lightNotice(): void {
    const off = titled ? null : offBy();
    titled = true;
    const words = off && noticeOf(off);
    if (!words) return;
    const { width, height } = RESOLUTION;
    const right = width - CAPTION_MARGIN;
    const t = uiText(this, right, CAPTION_MARGIN, words, { color: PAL.hudText, align: 'right', width: width - Math.floor(width * DEMO.captionW) - 4 * CAPTION_MARGIN, lines: demoCaptionLines(height) }).setDepth(10);
    const pad = 3;
    this.add.rectangle(right - t.width - pad, CAPTION_MARGIN - pad, t.width + 2 * pad, t.height + 2 * pad, hex(PAL.hudBg), 0.6).setOrigin(0, 0).setDepth(9);
  }

  /**
   * The score list (user request, Nov 2026): the best finished runs under the menu, each by its
   * Behemoth's callsign, with how it ended and how far it got. Nothing until a run has ended. Under
   * it, one line for the endless best (SPEC §3.2), in the list's place when there is no list.
   */
  private scoreList(scores: readonly ScoreEntry[], best: EndlessBest | null): void {
    if (scores.length === 0 && !best) return;
    const { width, height } = RESOLUTION;
    const result: Record<ScoreEntry['outcome'], string> = { won: 'Complete', failed: 'Failed', destroyed: 'Destroyed' };
    // Columns as wide as what's in them (the place and the score right-aligned), so any callsign or score lines up.
    const lines = tableRows(
      [
        ['#', 'Behemoth', 'Score', 'Level', 'Result', 'Reached', 'Date'],
        ...scores.map((e, i) => [String(i + 1), e.callsign, e.score.toLocaleString('en-US'), DIFFICULTIES[e.difficulty].name, result[e.outcome], `Sector ${e.reached}/${e.sectors}`, e.date]),
      ],
      [0, 2],
    );
    const top = Math.round(height * 0.74);
    const rowH = 8;
    // Rows: "Top runs" and the table, when there are runs; then the endless best's line.
    const listRows = scores.length > 0 ? lines.length + 1 : 0;
    // Part of the title: it makes way for the run setup, which runs down into its space.
    this.titleText.push(this.add.rectangle(0, top - 4, width, (listRows + (best ? 1 : 0)) * rowH + 6, hex(PAL.hudBg), 0.6).setOrigin(0, 0));
    if (scores.length > 0) this.titleText.push(uiText(this, width / 2, top, 'Top runs', { color: PAL.glow, align: 'center' }));
    lines.forEach((line, i) => {
      // The header dim, the best run bright.
      const color = i === 0 ? PAL.hudDim : i === 1 ? PAL.amber : PAL.hudText;
      this.titleText.push(uiText(this, width / 2, top + (i + 1) * rowH + 2, line, { color, align: 'center' }));
    });
    if (!best) return;
    // One line, centered: its label in the list's heading colour, then the run.
    const label = 'Endless best';
    const run = [grouped(best.score), `${grouped(best.distance)} m`, best.callsign, CHASSIS[best.hull].name, best.date].join('  ');
    const y = listRows > 0 ? top + listRows * rowH + 2 : top;
    const left = Math.round(width / 2 - ((label.length + 3 + run.length) * CHAR_W) / 2);
    this.titleText.push(uiText(this, left, y, label, { color: PAL.glow }), uiText(this, left + (label.length + 3) * CHAR_W, y, run, { color: PAL.hudText }));
  }

  private openPicker(): void {
    this.choose(0);
  }

  private choose(i: number): void {
    this.choosing = i;
    this.tintChoices();
    updateText(this.orders, i === NO_EXTRACTION_ENTRY ? NO_EXTRACTION.orders : DIRECTIVES[DIRECTIVE_IDS[i]!].orders);
    this.setFocus(i);
    this.refresh();
  }

  /** No extraction is chosen: the endless run, with no difficulty or length. */
  private endless(): boolean {
    return this.choosing === NO_EXTRACTION_ENTRY;
  }

  /** Puts the cursor on a row: beside a list's line, or a setting's label (which lights up; with No extraction chosen, Difficulty's and Sectors' are dimmed). */
  private setFocus(row: number): void {
    this.focus = row;
    const setting = row - SETUP_ENTRIES;
    this.rowLabels.forEach((label, r) => label.setTint(hex(r === setting ? PAL.hudText : r > 0 && this.endless() ? PAL.steel : PAL.hudDim)));
    const line = setting >= 0 ? this.rowLabels[setting]! : this.picker[1 + row]!;
    // A setting's label is drawn from its left edge; a Directive's line is centered.
    const left = setting >= 0 ? line.x : line.x - line.width / 2;
    this.cursor.setPosition(Math.round(left) - 2 * CHAR_W, line.y);
    updateText(this.pickerHint, setupHint(row, this.endless()));
    this.describeSettings();
  }

  /** A choice's lock (`lockFor`); none while a bot is at the controls, which no lock stops. */
  private lockOf(choice: Unlock): { line: string } | null {
    return botDriving() ? null : lockFor(pageRecord(), choice, releasedLocks());
  }

  /**
   * Lights the chosen Directive, hull, difficulty, and run length and dims the rest. A locked one is marked with a padlock
   * and dimmed by its colour: darker than the others (`PAL.steel`), or, chosen, the lit colour's
   * dim. It sits on a dark plate, so it reads over whatever the attract mode shows behind it.
   */
  private tintChoices(): void {
    const g = this.lockMarks.clear().fillStyle(hex(PAL.hudDim));
    const plates = this.lockPlates.clear().fillStyle(hex(PAL.hudBg), 0.9);
    const mark = (t: Phaser.GameObjects.BitmapText, chosen: boolean, locked: boolean, lockX: number) => {
      t.setTint(hex(chosen ? (locked ? PAL.glowDim : PAL.glow) : locked ? PAL.steel : PAL.hudDim));
      if (!locked) return;
      const x = Math.round(lockX);
      const left = Math.min(x, t.x - t.originX * t.width);
      plates.fillRect(left - 2, t.y - 2, t.x - t.originX * t.width + t.width - left + 3, 9);
      drawLock(g, x, t.y);
    };
    // A Directive's padlock goes between its number and its name; a setting's in the gap before its column.
    for (let i = 0; i < SETUP_ENTRIES; i++) {
      const line = this.picker[1 + i]!;
      const id = DIRECTIVE_IDS[i];
      mark(line, this.choosing === i, !!this.lockOf(id ? { directive: id } : { noExtraction: true }), line.x - line.width / 2 + 5);
    }
    HULL_CHOICES.forEach((id, i) => mark(this.hulls[i]!, this.hull === id, !!this.lockOf({ hull: id }), this.hulls[i]!.x - 7));
    // No extraction has no difficulty or length: those rows are dimmed whole, none of them chosen or locked.
    if (this.endless()) {
      for (const t of [...this.levels, ...this.lengths]) t.setTint(hex(PAL.steel));
      return;
    }
    DIFFICULTY_IDS.forEach((id, i) => mark(this.levels[i]!, this.difficulty === id, !!this.lockOf({ difficulty: id }), this.levels[i]!.x - 7));
    SECTOR_MAP.sectorChoices.forEach((n, i) => mark(this.lengths[i]!, this.sectors === n, !!this.lockOf({ sectors: n }), this.lengths[i]!.x - 7));
  }

  /** Characters across the orders' lines. */
  private ordersWidth(): number {
    return Math.min(72, Math.floor((RESOLUTION.width - 48) / CHAR_W));
  }

  private setHull(id: ChassisId): void {
    this.hull = id;
    this.tintChoices();
    updateText(this.hullLine, CHASSIS[id].blurb);
    this.describeSettings();
  }

  private setDifficulty(id: DifficultyId): void {
    this.difficulty = id;
    this.tintChoices();
    this.describeSettings();
  }

  private setSectors(n: number): void {
    this.sectors = n;
    this.tintChoices();
    this.describeSettings();
  }

  /**
   * The line under the settings: what's chosen (`setupSummary`; with No extraction, `endlessSummary`),
   * or, with the cursor on a locked choice, what opens it; in red when a start on it has just been refused.
   */
  private describeSettings(refused = false): void {
    const setting = this.focus - SETUP_ENTRIES;
    const endless = this.endless();
    const directive = this.choosing === null || endless ? null : DIRECTIVE_IDS[this.choosing]!;
    const entry: Unlock | null = endless ? { noExtraction: true } : directive ? { directive } : null;
    const choice: Unlock | null = setting === 0 ? { hull: this.hull } : setting === 1 ? { difficulty: this.difficulty } : setting === 2 ? { sectors: this.sectors } : entry;
    const lock = choice && this.lockOf(choice);
    updateText(this.settingsBrief, lock?.line ?? (endless ? endlessSummary(this.hull) : setupSummary(this.hull, this.difficulty, this.sectors)));
    this.settingsBrief.setTint(hex(lock ? (refused ? PAL.bad : PAL.amber) : PAL.hudDim));
  }

  /** A start on a locked choice: the cursor goes to it (the first, in `startRefusal`'s order), its line turns red, and the screen shakes. */
  private refuse(): void {
    const chosen = this.choosing ?? 0;
    const rows = SETUP_ENTRIES;
    const entry: Unlock = this.endless() ? { noExtraction: true } : { directive: DIRECTIVE_IDS[chosen]! };
    this.setFocus(
      this.lockOf({ hull: this.hull }) ? rows : this.lockOf(entry) ? chosen : this.lockOf({ difficulty: this.difficulty }) ? rows + 1 : rows + 2,
    );
    this.describeSettings(true);
    this.cameras.main.shake(150, 0.006);
  }

  private refresh(): void {
    const asking = this.abandoning !== null;
    // The question over the saved run is asked on the title, the setup put by (kept as it was).
    // The Select machine window stands in the setup's place, the title put by too.
    const selecting = this.machine !== null;
    const picking = this.choosing !== null && !asking && !selecting;
    for (const o of [...this.titleText, ...this.banner]) (o as unknown as Phaser.GameObjects.Components.Visible).setVisible(!picking && !selecting);
    for (const p of this.picker) p.setVisible(picking);
    this.pickerBack.setVisible(picking);
    this.lockMarks.setVisible(picking);
    this.lockPlates.setVisible(picking);
    this.prompt.setVisible(!picking && !selecting);
    const s = this.saved;
    let lines: string[];
    const enter = keyLabel('Enter', 'A');
    const n = keyLabel('N', 'Y');
    const esc = keyLabel('Esc', 'B');
    updateText(this.pickerHint, setupHint(this.focus, this.endless()));
    if (!s) lines = [`${enter} - new run`];
    else if (asking) {
      // Two answers, the one under the cursor between marks (centered lines: the marks frame it); the safe one first, and under it when asked.
      const answers = ['Keep it', 'Abandon it and roll out'];
      lines = ['Abandon the saved run?', ...answers.map((a, i) => (this.abandoning === i ? `> ${a} <` : a)), `Up/Down - choose    ${enter} - answer    ${esc} - keep it`];
    } else {
      lines = [`${enter} - continue ${s.callsign} (${runWhere(s)}, ${DIFFICULTIES[s.difficulty].name}, ${s.salvage} salvage)`, `${n} - new run`];
    }
    updateText(this.prompt, lines.join('\n'));
    // The service record's entry, under the prompt's last line; amber, and saying so, while it has news.
    const news = hasNews(pageRecord());
    updateText(this.recordEntry, `${keyLabel('R', 'X')} - Service record${news ? ': new entries' : ''}`);
    this.recordEntry.setTint(hex(news ? PAL.amber : PAL.hudText)).setY(below(this.prompt, 4)).setVisible(!picking && !asking && !selecting);
  }

  /** Opens the service record over the title, which sleeps (and the attract mode with it) and wakes as it was. */
  private openRecord(): void {
    this.scene.sleep('demo');
    this.scene.launch('record');
    this.scene.sleep();
  }

  /**
   * Picks up the saved run, its arsenal brought in line with the locks as they stand (`resumedArsenal`,
   * SPEC §9.1 "The secret phrase"): every trial weapon open while every lock is, the trials back once
   * not. A dev switch's record is never what the run's weapons are taken back to.
   */
  private continueRun(): void {
    const run = this.saved;
    if (!run) return;
    const open = locksOpen();
    const arsenal = run.arsenal && (open || !recordOverridden()) ? resumedArsenal(run.arsenal, pageRecord(), run.behemoth.chassis, open) : run.arsenal;
    const ctx: RunContext = { run: arsenal === run.arsenal ? run : { ...run, arsenal }, persist: true };
    enterNode(this, ctx);
  }

  /**
   * Enter in the setup: refused on a locked choice; No extraction opens the Select machine window,
   * which rolls out into its endless run (never saved: a saved run is left alone); a Directive run
   * asks first over a saved run (`abandoning`), and otherwise rolls out.
   */
  private startRun(): void {
    const directive = this.endless() ? null : DIRECTIVE_IDS[this.choosing ?? 0]!;
    if (startRefusal(pageRecord(), { hull: this.hull, directive, difficulty: this.difficulty, sectors: this.sectors }, botDriving() !== null, releasedLocks())) {
      this.refuse();
      return;
    }
    if (!directive) {
      this.openMachines();
      return;
    }
    if (this.saved) {
      this.abandoning = 0;
      this.refresh();
      return;
    }
    this.rollOut(directive);
  }

  /**
   * Opens the Select machine window (SPEC §3.2): the open stock hulls, then the survivors this page
   * offers, the cursor on the hull the Hull row chose (a start on a locked one was refused before this).
   */
  private openMachines(): void {
    const { list, samples } = pageSurvivors();
    this.sampled = samples;
    const hulls = HULL_CHOICES.filter((id) => !this.lockOf({ hull: id }));
    this.machines = [...hulls, ...list];
    this.machine = Math.max(0, hulls.indexOf(this.hull));
    this.drawMachines();
    this.refresh();
  }

  /** Back to the setup, as it was. */
  private closeMachines(): void {
    this.machine = null;
    this.drawMachines();
  }

  /** The window's cursor `d` rows on, round its ends. */
  private moveMachine(d: number): void {
    if (this.machine === null) return;
    const n = this.machines.length;
    this.machine = (this.machine + d + n) % n;
    this.drawMachines();
  }

  /** A click on the window's row `i`: the cursor goes to it; on the row under the cursor, it rolls out. */
  private clickMachine(i: number): void {
    if (this.machine === i) this.rollOutMachine();
    else if (this.machine !== null) this.moveMachine(i - this.machine);
  }

  /**
   * Rolls out into an endless run as the machine under the window's cursor, on a fresh seed: a hull
   * on its stock loadout, or a survivor (a dev switch's sample one in a run that counts for nothing).
   */
  private rollOutMachine(): void {
    const m = this.machine === null ? undefined : this.machines[this.machine];
    if (m === undefined) return;
    startEndless(this, m, randomSeed(), typeof m === 'string' || !this.sampled);
  }

  /**
   * Draws the Select machine window afresh, or clears it away when it is closed: a panel like the
   * service record's confirm, in the middle of the screen. A row a machine, the one under the
   * cursor lit: the stock hulls, then *Survivors* and each survivor with how its run ended at the
   * right (or `NO_SURVIVORS`). Under the list, two lines on the machine under the cursor (a hull's
   * blurb, a survivor's fit) and one saying how it rolls out; then the keys. It is as tall as its
   * rows, with no scroll: six hulls and eight survivors take 207 of the 270 pixels at 480 × 270.
   */
  private drawMachines(): void {
    for (const o of this.machineUi) o.destroy();
    this.machineUi = [];
    if (this.machine === null) return;
    const { width, height } = RESOLUTION;
    const add = <T extends Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Depth>(o: T): T => {
      this.machineUi.push(o.setDepth(20));
      return o;
    };
    const text = (x: number, y: number, s: string, color: string, style: TextStyle = {}) => add(uiText(this, x, y, s, { color, ...style }));
    const hulls = this.machines.filter((m) => typeof m === 'string').length;
    const none = hulls === this.machines.length;
    const w = Math.min(440, width - 40);
    const pad = 8;
    const rowH = 9;
    const inner = w - 2 * pad;
    const x0 = Math.round((width - w) / 2);
    const left = x0 + pad + 2 * CHAR_W;
    // The title, the rows with the heading between them, the three lines on the machine, the keys.
    const h = pad + LINE_H + 5 + (this.machines.length + (none ? 1 : 0)) * rowH + (3 + LINE_H + 3) + 5 + 2 * LINE_H + 2 + LINE_H + 5 + LINE_H + pad;
    const y0 = Math.max(0, Math.round((height - h) / 2));
    // Over everything, and taking every click that misses a row.
    add(this.add.rectangle(0, 0, width, height, hex(PAL.hudBg), 0.85).setOrigin(0, 0).setInteractive());
    add(this.add.rectangle(x0, y0, w, h, hex(PAL.hudBg)).setOrigin(0, 0).setStrokeStyle(1, hex(PAL.hudDim)));
    let y = below(text(x0 + pad, y0 + pad, 'Select machine', PAL.glow), 5);
    const heading = () => (y = below(text(x0 + pad, y + 3, 'Survivors', PAL.amber), 3));
    this.machines.forEach((m, i) => {
      if (i === hulls) heading();
      const lit = i === this.machine;
      // The whole row is the target; the click is acted on after it, since acting on it redraws the row.
      const row = add(this.add.rectangle(x0 + 1, y - 1, w - 2, rowH, hex(PAL.hudDim), lit ? 0.25 : 0).setOrigin(0, 0));
      row.setInteractive({ useHandCursor: true }).on('pointerdown', () => this.time.delayedCall(0, () => this.clickMachine(i)));
      if (lit) text(x0 + pad, y, '>', PAL.glow);
      const ended = typeof m === 'string' ? '' : survivorEnded(m);
      text(left, y, typeof m === 'string' ? CHASSIS[m].name : survivorName(m), lit ? PAL.glow : PAL.hudText, { width: inner - 2 * CHAR_W - (ended.length + 2) * CHAR_W, lines: 1 });
      if (ended) text(x0 + w - pad, y, ended, PAL.hudDim, { align: 'right', lines: 1 });
      y += rowH;
    });
    if (none) {
      heading();
      text(left, y, NO_SURVIVORS, PAL.hudDim, { width: inner - 2 * CHAR_W, lines: 1 });
      y += rowH;
    }
    const m = this.machines[this.machine]!;
    y += 5;
    text(x0 + pad, y, typeof m === 'string' ? CHASSIS[m].blurb : survivorFit(m), PAL.hudText, { width: inner, lines: 2 });
    y += 2 * LINE_H + 2;
    text(x0 + pad, y, typeof m === 'string' ? stockSummary(m) : survivorSummary(m), PAL.hudDim, { width: inner, lines: 1 });
    y += LINE_H + 5;
    text(x0 + pad, y, machineHint(), PAL.hudText, { width: inner, lines: 1 });
  }

  /** The question's answer under the cursor: abandon the saved run and roll out, or keep it and go back to the setup. */
  private answer(): void {
    if (this.abandoning === 1) this.rollOut(DIRECTIVE_IDS[this.choosing ?? 0]!);
    else {
      this.abandoning = null;
      this.refresh();
    }
  }

  /** A new Directive run from the setup, saved straight away. */
  private rollOut(directive: DirectiveId): void {
    const seed = randomSeed();
    const run = newRun(seed, this.hull, [], {}, [], undefined, directive, this.difficulty, this.sectors);
    // What the record has open is what the run's depots sell (SPEC §9.2), every trial weapon with every lock open (§9.1); a bot has no locks.
    const ctx: RunContext = { run: botDriving() ? run : { ...run, arsenal: arsenalOf(pageRecord(), locksOpen()) }, persist: true };
    // Saved straight away, so the run exists from its first battle (and a stale save is replaced).
    checkpoint(ctx);
    enterNode(this, ctx);
  }
}
