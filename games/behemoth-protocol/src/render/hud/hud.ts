import { MODES } from '../../content/modes';
import { MASS, SCALE } from '../../content/tuning';
import Phaser from 'phaser';
import type { BattleLayout } from '../../config';
import type { ArmorArc } from '../../content/chassis';
import { isDroneBay } from '../../content/trailer';
import { SHELL_TYPES, WEAPONS, type Binding } from '../../content/weapons';
import { genOf, weaponShort } from '../../content/weaponGens';
import {
  autoGroupFor,
  deckId,
  firingBinding,
  fraction,
  feltLoad,
  hitched,
  liftOf,
  massCapacity,
  powerOutput,
  reloadScale,
  speedLimits,
  treadIntegrity,
  type BayState,
  type BehemothState,
  type ComponentId,
  type HardpointState,
} from '../../sim/behemoth';
import { ecmSwitchedOn } from '../../sim/ecm';
import { poolUnder } from '../../sim/pools';
import { feedingInto } from '../../sim/trailer';
import { clock } from '../../sim/run';
import { endlessDistance } from '../../sim/endless';
import { sapperMarks } from '../../sim/sappers';
import type { World } from '../../sim/world';
import type { DirectiveGoal } from '../../content/directives';
import { boundsOf, hullArt, SCHEMATIC_MID, schematicBoxes, schematicMarks, schematicScale, trailerBoxes } from '../hulls';
import type { Schematic } from '../hulls/types';
import { HudSchematic } from './hudSchematic';
import { hex, PAL } from '../palette';
import { damageLevel } from '../../sim/damageLevel';
import { usingPad } from '../../input/gamepad';
import { objectivePercent } from '../../sim/objective';
import { pursuitLead } from '../../sim/monolith';
import { LEAD_COLOR, leadReadout, postReadout } from '../views/monolithView';
import { TRAIN_STRIP_SHOWN, TrainStrip } from './trainStrip';
import { exitMetres, ProgressBar } from './progressBar';
import { firstFit, GLYPH_H, LINE_H } from '../text/textLayout';
import { updateRow, updateText, uiRow, uiText, type TextRow, type TextStyle } from '../text/uiText';

/**
 * Battle HUD in the side panels (SPEC §10). Left: speed, treads, reactor, power, the weapon strip
 * (grouped by binding, with reload, ammo, and on/off state), and control hints.
 * Right: the machine itself, front up and as big as the panel takes, every part lit by its
 * integrity (`HudSchematic`); at the foot the status rows (drones, ECM) over the battle's tally.
 * Fixed to the screen.
 */

function integrityColor(f: number): number {
  const level = damageLevel(f);
  if (level === 'destroyed') return hex(PAL.hudLine);
  if (level === 'ok') return hex(PAL.good);
  if (level === 'amber') return hex(PAL.warn);
  return hex(PAL.bad);
}

/** Over the drive's capacity by more than a lift carries: the speed row's OVERLOAD (SPEC §5.3). */
const overloaded = (b: BehemothState) => feltLoad(b) > massCapacity(b);

type Fixed = Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.ScrollFactor & Phaser.GameObjects.Components.Depth;

/** The top of the schematic in the right panel, under the callsign. */
const SCH_TOP = 17;

/** The least room between the machine and the foot of the panel (the tally gives up lines to keep it). */
const FOOT_GAP = 7;
/** Between the status rows and the tally under them. */
const STATUS_GAP = 4;

const FLASH_TIME = 0.15;

/** The middle of the message at the top of the field (`message`). */
const TOP_MESSAGE_Y = 28;
/** The most lines a message at the top of the field holds: the last stand with the drones at work (its call, the work's bar, the final protocol's line, the hold's bar). */
export const TOP_MESSAGE_LINES = 4;
/** How tall a message's backing is for `lines` lines of text (`message`: the text, and 4 px over and under it). */
export const messageHeight = (lines: number): number => (lines - 1) * LINE_H + GLYPH_H + 8;
/** Where the message at the top of the field reaches, for `lines` lines: its backing's top and bottom. */
export const topMessageSpan = (lines: number): { top: number; bottom: number } => ({ top: TOP_MESSAGE_Y - messageHeight(lines) / 2, bottom: TOP_MESSAGE_Y + messageHeight(lines) / 2 });
/**
 * The scrambler's warning (SPEC §7.15; `scrambler`): one line in a backing of its own (`top`, `h`),
 * centred across the field, 3 px under the message at the top at its tallest, so the banner (top or
 * middle), the warning, the dev readout at the foot, and the panels all read at once.
 */
export const SCRAMBLER_LINE = { top: topMessageSpan(TOP_MESSAGE_LINES).bottom + 3, h: GLYPH_H + 6 };

/** The room a Pursuit's lead row and its bar take in the left panel, above the alert clock. */
const LEAD_ROW = 9;

const BINDING_ORDER: Binding[] = ['lmb', 'rmb', 'space', 'auto'];
const TRIGGER_KEY: Record<Exclude<Binding, 'auto'>, string> = { lmb: 'LMB', rmb: 'RMB', space: 'SPC' };
/** The pad's triggers for the same bindings, and its D-pad arrows for the auto groups 1–4. */
const PAD_TRIGGER: Record<Exclude<Binding, 'auto'>, string> = { lmb: 'RT', rmb: 'LT', space: 'RB' };
const PAD_AUTO = ['', 'D^', 'D>', 'DV', 'D<'];

/** The strip's key for a mount: its trigger, or its toggle group on Auto (as the pad names it, if in use). */
function stripKey(b: BehemothState, h: HardpointState): string {
  const binding = firingBinding(b, h);
  const pad = usingPad();
  if (binding === 'auto') {
    const group = autoGroupFor(b, h);
    return pad ? PAD_AUTO[group]! : String(group);
  }
  return (pad ? PAD_TRIGGER : TRIGGER_KEY)[binding];
}

/** One row of the weapon strip: identical weapons on the same binding are grouped. */
interface WeaponRow {
  mounts: HardpointState[];
  /** Weapon name and count; the key in front can change (fire control lost: back to a trigger). */
  name: string;
  /** The key and name at the left, the status at the right; the name gives way to the status. */
  text: TextRow;
  y: number;
}

/**
 * The weapon strip's rows: one per trigger or auto group, identical weapons grouped together. A gun's
 * generation and shell are part of what it is, so a Gen 3 cannon and a Gen 1 one on the same trigger,
 * or two on different shells, are rows of their own.
 */
export function stripGroups(b: BehemothState): HardpointState[][] {
  const rows: HardpointState[][] = [];
  for (const binding of BINDING_ORDER) {
    const groups = new Map<string, HardpointState[]>();
    for (const h of b.hardpoints) {
      // A gun on a turret that's on Auto lists among the autos, whatever its own binding.
      if (!h.weapon || (firingBinding(b, h) === 'auto' ? 'auto' : h.binding) !== binding) continue;
      const key = `${h.weapon.id}:${genOf(h.weapon)}:${h.shell ?? ''}`;
      groups.set(key, [...(groups.get(key) ?? []), h]);
    }
    // Autos list in toggle-key order.
    rows.push(...[...groups.values()].sort((x, y) => autoGroupFor(b, x[0]!) - autoGroupFor(b, y[0]!)));
  }
  return rows;
}

/**
 * A strip row's name: the weapon's short name at its generation, its shell, and how many. The strip is
 * narrow, so a generation is written short here alone ("G3 cannon", where everywhere else has "Gen 3 cannon").
 */
export function stripName(mounts: readonly HardpointState[]): string {
  const w = mounts[0]!.weapon!;
  const shell = mounts[0]!.shell;
  return `${weaponShort(w.id, genOf(w)).replace(/^Gen /, 'G')}${shell ? ` ${SHELL_TYPES[shell].short}` : ''}${mounts.length > 1 ? ` x${mounts.length}` : ''}`;
}

/** Top of the weapon strip in the left panel, and the spacing between rows: `ROW_H` with room, down to `ROW_MIN` when a big loadout crowds it. */
const STRIP_Y = 96;
const ROW_H = 17;
const ROW_MIN = 10;

export class Hud {
  private readonly g: Phaser.GameObjects.Graphics;
  /** The left panel's readouts: a label and its value. */
  private readonly speed: TextRow;
  private readonly treads: TextRow;
  private readonly reactor: TextRow;
  private readonly power: TextRow;
  private readonly rows: WeaponRow[] = [];
  /** The weapon strip's row spacing, and where a row's reload bar sits under its text. */
  private readonly rowH: number;
  private readonly rowBar: number;
  /** Under the machine as drawn: the foot of the panel stays below it. */
  /** Where the report starts, under the machine as drawn. */
  private readonly machineBottom: number;
  /** The status rows at the foot (drones, ECM, a trailer gone), over the tally. */
  private readonly status: TextRow[] = [];
  private readonly stats: Phaser.GameObjects.BitmapText;
  /** The key hints at the bottom left: keyboard and mouse, or the pad's. */
  private readonly keyHints: Phaser.GameObjects.BitmapText;
  private readonly padHints: Phaser.GameObjects.BitmapText;
  /** False when a big loadout's weapon strip needs the hints' room. */
  private readonly hintsShown: boolean;
  /** The alert clock's readout in the left panel, above the key hints. */
  private readonly alert: TextRow;
  private readonly alertY: number;
  /** The battle mode's objective (SPEC §4.4): targets destroyed out of all, and lost, above the alert clock. */
  private readonly objective: TextRow;
  /** A sector's objective battle (SPEC §3): the Directive's ask, above the mode's objective. */
  private readonly directive: TextRow;
  /**
   * A Pursuit's lead (SPEC §4.4, §10's distance meter), with its bar, just above the alert clock;
   * the mode's objective row above it then tracks the command post. Null in any other mode.
   */
  private readonly lead: TextRow | null;
  private readonly center: Phaser.GameObjects.BitmapText;
  private readonly centerBg: Phaser.GameObjects.Rectangle;
  private readonly debug: Phaser.GameObjects.BitmapText;
  /** The scrambler's warning and its backing (`SCRAMBLER_LINE`). */
  private readonly warning: Phaser.GameObjects.BitmapText;
  private readonly warningBg: Phaser.GameObjects.Rectangle;
  private readonly midMessageY: number;
  private readonly topMessageY = TOP_MESSAGE_Y;
  /** Left panel content box. */
  private readonly lx: number;
  private readonly lw: number;
  /** Right panel content box. */
  private readonly rx: number;
  private readonly rw: number;
  /** The schematic's origin on screen, and the pixels its unit is drawn as. */
  private readonly sx: number;
  private readonly sy: number;
  private readonly scale: number;
  /** The hull's drawing (render/hulls/), and its name for the drive as a whole. */
  private readonly schematic: Schematic;
  private readonly display: HudSchematic;
  private readonly driveName: string;
  /** Remaining highlight time per component id or armor arc, after a hit, and whether it is a hit the armor bore (drawn grey, `HIT_FLASH`). */
  private readonly flashes = new Map<string, { left: number; dull: boolean }>();

  /** The run so far: this battle's number, salvage banked before it, and where it's fought (biome, approach). */
  private readonly run: HudRun;
  private readonly scene: Phaser.Scene;
  private readonly layout: BattleLayout;
  /** An Intercept's train strip (SPEC §T13), made once the train exists. */
  private strip: TrainStrip | null = null;
  /** Across the top of the battlefield: how far to the extraction line (SPEC §10). */
  private readonly progress: ProgressBar;

  constructor(scene: Phaser.Scene, layout: BattleLayout, b: BehemothState, run: HudRun) {
    this.run = run;
    this.scene = scene;
    this.layout = layout;
    const { width, height, fieldX, fieldW } = layout;
    const fixed = <T extends Fixed>(o: T) => o.setScrollFactor(0).setDepth(100);
    const rightX = fieldX + fieldW;
    this.lx = 6;
    this.lw = fieldX - 12;
    this.rx = rightX + 6;
    this.rw = width - rightX - 12;
    // Every text is fitted to its panel (render/text/uiText.ts): nothing runs out over the battlefield or off the screen.
    const text = (x: number, y: number, s: string, color: string = PAL.hudText, style: TextStyle = {}) =>
      fixed(uiText(scene, x, y, s, { color, width: x < fieldX ? this.lw : this.rw, wrap: false, ...style }));
    /** A label at the left of the left panel and its value at the right, on one line. */
    const row = (y: number, label: string, labelColor: string = PAL.hudDim): TextRow => {
      const r = uiRow(scene, this.lx, y, this.lw, label, '', PAL.hudText, labelColor);
      fixed(r.label);
      fixed(r.value);
      return r;
    };

    // Panel backgrounds cover anything that spills past the battlefield's sides.
    fixed(scene.add.rectangle(0, 0, fieldX, height, hex(PAL.hudBg)).setOrigin(0, 0));
    fixed(scene.add.rectangle(rightX, 0, width - rightX, height, hex(PAL.hudBg)).setOrigin(0, 0));
    fixed(scene.add.rectangle(fieldX - 1, 0, 1, height, hex(PAL.hudLine)).setOrigin(0, 0));
    fixed(scene.add.rectangle(rightX, 0, 1, height, hex(PAL.hudLine)).setOrigin(0, 0));
    this.g = fixed(scene.add.graphics());

    // Over the tread capacity the label turns into a warning: that's why it's slow (SPEC §5.3).
    const over = overloaded(b);
    this.speed = row(6, over ? 'Overload' : 'Speed', over ? PAL.warn : PAL.hudDim);
    this.schematic = hullArt(b.chassis.id).schematic;
    this.driveName = this.schematic.labels?.drive ?? 'Treads';
    this.treads = row(26, this.driveName);
    this.reactor = row(46, 'Reactor');
    this.power = row(66, 'Power');

    const groupsByBinding = stripGroups(b);

    // Key hints for the keyboard and mouse, or the pad's (the same number of lines), whichever
    // was used last. Laid out first: the weapon strip takes the room that's left above them.
    const hints = ['W/S  speed', 'A/D  steer', 'LMB RMB SPC  fire', '1-4  autos on/off', 'X    final protocol'];
    const padHints = ['LS   speed, steer', 'RS   aim  R3 recenter', 'RT LT RB  fire', 'D-pad autos on/off', 'X    final protocol'];
    if (b.trailer) {
      hints.push('Q    jettison trailer');
      padHints.push('LB   jettison trailer');
    }
    hints.push('ESC pause  R retry');
    padHints.push('START pause BACK mute');
    // The strip's rows can close up to `ROW_MIN` apart. A loadout too big even for that (a small
    // screen) takes the hints' room: the weapons' states matter more than the reminder of the keys.
    // A Pursuit's lead takes a row (and its bar) above the alert clock.
    const stripEnd = (hintsTop: number) => hintsTop - 22 - 23 - 3 - (run.pursuit ? LEAD_ROW : 0);
    const withHints = height - 5 - hints.length * LINE_H;
    this.hintsShown = stripEnd(withHints) - STRIP_Y >= groupsByBinding.length * ROW_MIN;
    const hintsY = this.hintsShown ? withHints : height + 8;
    this.keyHints = text(this.lx, hintsY, hints.join('\n'), PAL.hudDim).setVisible(this.hintsShown);
    this.padHints = text(this.lx, hintsY, padHints.join('\n'), PAL.hudDim).setVisible(false);
    this.alertY = hintsY - 22;
    this.alert = row(this.alertY, 'Alert');
    this.lead = run.pursuit ? row(this.alertY - 14, 'Lead') : null;
    this.objective = row(this.alertY - 14 - (run.pursuit ? LEAD_ROW : 0), '');
    this.directive = row(this.objective.label.y - 9, '');
    for (const r of [this.objective, this.directive]) {
      r.label.setVisible(false);
      r.value.setVisible(false);
    }

    text(this.lx, STRIP_Y - 10, 'Weapons', PAL.hudDim);
    // The rows share the room down to the Directive's line: closer together when there are many.
    const stripRoom = stripEnd(hintsY) - STRIP_Y;
    this.rowH = Math.max(ROW_MIN, Math.min(ROW_H, Math.floor(stripRoom / Math.max(1, groupsByBinding.length))));
    this.rowBar = this.rowH >= 12 ? 8 : 6;
    for (const mounts of groupsByBinding) {
      const y = STRIP_Y + this.rows.length * this.rowH;
      this.rows.push({ mounts, name: stripName(mounts), text: row(y, '', PAL.hudText), y });
    }

    // The right panel is headed with the Behemoth's callsign, over the machine itself: drawn at
    // twice its boxes where the hull's whole drawing fits the panel over the tally.
    text(this.rx, 6, run.callsign, PAL.glow);
    const art = this.schematic;
    const panelW = width - rightX;
    const statsLines = 1 + run.where.split('\n').length + (run.condition ? 1 : 0) + 3;
    const under = FOOT_GAP + (statsLines + 3) * LINE_H + STATUS_GAP + 3;
    this.scale = schematicScale(art, panelW, height - SCH_TOP - under);
    this.sx = rightX + Math.floor(panelW / 2) - SCHEMATIC_MID * this.scale;
    this.sy = SCH_TOP - boundsOf(schematicBoxes(art)).y * this.scale;
    this.display = new HudSchematic(art, this.scale);
    // What this machine draws: a hull without its trailer is shorter.
    const drawn = boundsOf([
      ...art.body,
      ...schematicMarks(art, b).flatMap((m) => m.boxes),
      ...b.deck.flatMap((_, i) => art.parts[deckId(i)] ?? []),
      ...(b.trailer && art.trailer ? [trailerBoxes(art.trailer.bar, b.trailer.bays.length).body] : []),
    ]);
    this.machineBottom = this.sy + (drawn.y + drawn.h) * this.scale;
    // A row each for the weapon on trial, the ECM suite, and every bay of drones, or one for a trailer that's gone.
    const droneBays = [...b.deck, ...(b.trailer?.bays ?? [])].filter((bay) => bay && isDroneBay(bay.def)).length;
    const ecm = b.addons.some((a) => a.def.kind === 'ecm' && a.integrity) ? 1 : 0;
    for (let i = 0; i < ecm + droneBays + (b.trailer ? 1 : 0) + (run.trial ? 1 : 0); i++) {
      const r = uiRow(scene, this.rx, 0, this.rw, '', '', PAL.hudText, PAL.hudDim);
      fixed(r.label);
      fixed(r.value);
      this.status.push(r);
    }
    this.stats = text(this.rx, 0, '', PAL.hudText);
    // The debug readout (dev) goes over the foot of the battlefield, clear of both panels.
    this.debug = text(fieldX + 4, height - 4, '', PAL.hudDim, { valign: 'bottom', width: fieldW - 8 }).setVisible(false);

    const cx = fieldX + fieldW / 2;
    this.midMessageY = height / 2;
    this.centerBg = fixed(scene.add.rectangle(cx, height / 2, 10, 13, hex(PAL.hudBg), 0.85)).setVisible(false);
    // A line too long for the field wraps inside it.
    this.center = text(cx, height / 2, '', PAL.hudText, { align: 'center', valign: 'middle', width: fieldW - 24, wrap: true });
    this.warningBg = fixed(scene.add.rectangle(cx, SCRAMBLER_LINE.top, 10, SCRAMBLER_LINE.h, hex(PAL.hudBg), 0.85)).setOrigin(0.5, 0).setVisible(false);
    this.warning = text(cx, SCRAMBLER_LINE.top + 3, '', PAL.scrambler, { align: 'center', width: fieldW - 24, lines: 1 }).setVisible(false);
    this.progress = new ProgressBar(scene, layout);
  }

  /** Highlight a component (id) or armor arc on the schematic after a hit; `dull`, a hit the armor bore, grey (never dimming a white one still showing). */
  flash(id: ComponentId | ArmorArc, dull = false): void {
    const was = this.flashes.get(id);
    this.flashes.set(id, { left: FLASH_TIME, dull: dull && (was?.dull ?? true) });
  }

  /** `pending`: salvage earned but still flying to the hull (counted once it lands). */
  update(w: World, dt: number, pending = 0): void {
    const b = w.behemoth;
    const g = this.g;
    g.clear();
    const pad = usingPad();
    this.keyHints.setVisible(this.hintsShown && !pad);
    this.padHints.setVisible(this.hintsShown && pad);
    for (const [id, f] of this.flashes) {
      if (f.left - dt <= 0) this.flashes.delete(id);
      else f.left -= dt;
    }

    const bar = (y: number, frac: number, color: number) => {
      g.fillStyle(hex(PAL.hudLine)).fillRect(this.lx, y, this.lw, 3);
      g.fillStyle(color).fillRect(this.lx, y, Math.round(this.lw * Math.max(0, Math.min(1, frac))), 3);
    };

    // Speed: bar scaled to the fastest top speed (healthy, unloaded); ticks at the current
    // (tread- and mass-scaled) min/cruise/top.
    const full = b.chassis.speed.top * (1 + MASS.underload);
    const lim = speedLimits(b);
    bar(14, b.vx / full, hex(PAL.amber));
    g.fillStyle(hex(PAL.hudText));
    for (const v of [lim.min, lim.cruise, lim.top]) g.fillRect(this.lx + Math.round((this.lw * v) / full), 13, 1, 5);
    // What's underfoot: WADE in the shallows or DRIFT in snow (held to cruise), FORD in deep water
    // (min speed, tread wear), ICE when the treads are sliding.
    const label = b.wading.label;
    const deep = b.wading.min > 0.05;
    updateText(this.speed.value, `${label ? `${label} ` : ''}${Math.round(b.vx)}`).setTint(hex(deep || label === 'ICE' ? PAL.warn : PAL.hudText));
    // A hull with lift is over by what its lift can't carry, which reactor damage and a lost section
    // change mid-battle: its label follows. Every other hull's is set once, at the start.
    if (b.chassis.lift) {
      const over = overloaded(b);
      updateText(this.speed.label, over ? 'Overload' : 'Speed').setTint(hex(over ? PAL.warn : PAL.hudDim));
    }

    const ti = treadIntegrity(b);
    bar(34, ti, integrityColor(ti));
    // BURN while plasma is eating at the treads (the hull hides the pool under it).
    const burning = w.pools.some((p) => poolUnder(b, p));
    updateText(this.treads.value, `${burning ? 'BURN ' : ''}${Math.round(ti * 100)}%`).setTint(hex(burning ? PAL.bad : PAL.hudText));

    const ri = fraction(b.reactor);
    bar(54, ri, integrityColor(ri));
    updateText(this.reactor.value, `${Math.round(ri * 100)}%`);

    bar(74, b.power.stored / b.power.max, hex(PAL.glow));
    // The rate is what reaches the capacitor: a lift's draw (SPEC §5.5) comes off first, and LIFT says how much.
    const draw = liftOf(b).draw;
    const rate = `${Math.floor(b.power.stored)} +${Math.max(0, powerOutput(b) - draw).toFixed(0)}/S`;
    updateRow(this.power, 'Power', draw > 0 ? `${rate} LIFT ${Math.max(1, Math.round(draw))}` : rate);

    for (const row of this.rows) this.drawWeaponRow(b, row, bar);

    this.display.draw(g, this.sx, this.sy, b, w.drones, w.time, this.flashes, sapperMarks(w));
    this.updateReadouts(w, pending);

    // The objective (SPEC §4.4): the targets destroyed, amber while some are still out there.
    const o = w.objective;
    const names = MODES[o.mode].target;
    const showObjective = o.total > 0 && !!names && !b.destroyed;
    this.objective.label.setVisible(showObjective);
    this.objective.value.setVisible(showObjective);
    if (showObjective && w.monolith && o.command) {
      // A Pursuit's one target: the command post, by its state, as a Decapitation post's row says it.
      const r = postReadout(o.command.state, this.objective.chars, o.command.mobile);
      updateRow(this.objective, r.label, r.value).value.setTint(hex(r.color));
    } else if (showObjective) {
      const open = o.total - o.destroyed - o.lost;
      const mode = MODES[o.mode].name;
      const lost = o.lost > 0 ? ` -${o.lost}` : '';
      // The count names its targets when there's room beside the mode's name.
      const count = firstFit([`${o.destroyed}/${o.total} ${names[1]} ${objectivePercent(o)}%${lost}`, `${o.destroyed}/${o.total} ${objectivePercent(o)}%${lost}`], this.objective.chars - mode.length - 1);
      updateRow(this.objective, mode, count);
      this.objective.value.setTint(hex(open === 0 ? (o.destroyed === o.total ? PAL.glow : PAL.hudDim) : PAL.amber));
    }

    this.updateDirective(w);
    this.updateLead(w, bar);

    if (TRAIN_STRIP_SHOWN && w.train && !this.strip) this.strip = new TrainStrip(this.scene, this.layout, w.train, w.terrain.lineSide);
    this.strip?.update(w, w.time);
    this.progress.update(w);

    // The alert clock (SPEC §10): the next reinforcement wave, a bar filling toward it.
    const alert = w.encounter.alert;
    const clock = !w.lastStand && !b.destroyed && w.extractedAt === null && !w.encounter.off;
    this.alert.label.setVisible(clock);
    this.alert.value.setVisible(clock);
    if (clock && alert.cut) {
      // A command post destroyed: no more waves this battle.
      updateRow(this.alert, 'Alert', 'Cut off').value.setTint(hex(PAL.glow));
    } else if (clock) {
      updateRow(this.alert, 'Alert', `Wave ${alert.wave + 1} ${Math.ceil(alert.next)}s`).value.setTint(hex(alert.next < 5 ? PAL.warn : PAL.hudText));
      bar(this.alertY + 8, 1 - alert.next / alert.span, hex(alert.next < 5 ? PAL.warn : PAL.amber));
    }
  }

  /**
   * A Pursuit's lead: in meters, green, then amber, then red as it shrinks against its ceiling, its
   * bar the share of the ceiling it has; CAUGHT blinking while the prow is on the machine. Once the
   * Monolith has destroyed itself the row says so instead, with no bar.
   */
  private updateLead(w: World, bar: (y: number, frac: number, color: number) => void): void {
    const m = w.monolith;
    if (!this.lead || !m) return;
    const show = !w.behemoth.destroyed;
    const r = leadReadout(pursuitLead(w), m.ceiling, m.caught);
    const color = hex(LEAD_COLOR[r.level]);
    updateRow(this.lead, r.label, r.value).value.setTint(color);
    this.lead.label.setVisible(show);
    this.lead.value.setVisible(show && (r.level !== 'caught' || Math.floor(w.time * 4) % 2 === 0));
    if (show && r.level !== 'destroyed') bar(this.lead.label.y + 8, r.fill, color);
  }

  /** The Directive's ask in a sector's objective battle (SPEC §3): the command post, haulers stopped, or par. */
  private updateDirective(w: World): void {
    const d = this.run.directive;
    // In a Pursuit the mode's own row is the command post's (`postReadout`): one row, not two.
    const show = !!d && !w.behemoth.destroyed && !(d.goal.kind === 'command' && w.monolith);
    this.directive.label.setVisible(show);
    this.directive.value.setVisible(show);
    if (!d || !show) return;
    const o = w.objective;
    // Above the mode's target count, or in its place when there's none (Breakthrough).
    const y = this.objective.label.visible ? this.objective.label.y - 9 : this.alertY - 14;
    this.directive.label.setY(y);
    this.directive.value.setY(y);
    let label: string;
    let value: string;
    let color: string;
    switch (d.goal.kind) {
      case 'command': {
        const state = o.command?.state ?? 'waiting';
        const mobile = o.command?.mobile;
        // The mobile post (SPEC §7.9): parked behind its wall, then running, and escaped if it got over the line.
        label = mobile ? 'Mobile post' : 'Command post';
        value = { waiting: 'ahead', standing: mobile ? (mobile.state === 'running' ? 'running' : 'parked') : 'standing', destroyed: 'destroyed', lost: mobile?.state === 'escaped' ? 'escaped' : 'bypassed' }[state];
        color = state === 'destroyed' ? PAL.glow : state === 'lost' ? PAL.bad : PAL.amber;
        break;
      }
      case 'share': {
        const need = d.need ?? o.total;
        label = 'Stopped';
        value = `${o.destroyed}/${need} needed`;
        color = o.destroyed >= need ? PAL.glow : PAL.amber;
        break;
      }
      case 'par': {
        const par = d.par ?? 0;
        const left = par - (w.extractedAt ?? w.time);
        label = 'Par';
        value = left >= 0 ? `${clock(left)} left` : 'over par';
        color = left < 0 ? PAL.bad : left < 30 ? PAL.warn : PAL.amber;
        if (w.extractedAt !== null && left >= 0) color = PAL.glow;
        break;
      }
    }
    updateRow(this.directive, label, value).value.setTint(hex(color));
  }

  private drawWeaponRow(b: BehemothState, row: WeaponRow, bar: (y: number, frac: number, color: number) => void): void {
    const weapon = row.mounts[0]!.weapon!;
    const auto = firingBinding(b, row.mounts[0]!) === 'auto';
    // A pod goes with its trailer.
    const attached = (h: HardpointState) => h.slot.position !== 'trailer' || hitched(b) !== null;
    const live = row.mounts.filter((h) => h.integrity.hp > 0 && attached(h));
    const enabled = !auto || b.autoEnabled[autoGroupFor(b, row.mounts[0]!) - 1]!;
    const ammo = row.mounts.reduce((n, h) => n + (h.ammo ?? 0), 0);
    const hasAmmo = row.mounts.every((h) => h.ammo === null) || ammo > 0;
    const reloading = live.some((h) => feedingInto(b, h.slot.id) !== null);

    let status = '';
    let tint: string = PAL.hudText;
    if (live.length === 0) [status, tint] = row.mounts.every((h) => !attached(h)) ? ['LOST', PAL.hudDim] : ['DOWN', PAL.bad];
    else if (!hasAmmo && reloading) [status, tint] = ['RELOAD', PAL.amber];
    else if (!enabled) [status, tint] = ['OFF', PAL.hudDim];
    else if (!hasAmmo) [status, tint] = ['EMPTY', PAL.warn];
    else if (weapon.power && b.power.stored < weapon.power) [status, tint] = ['NO PWR', PAL.warn];
    else if (weapon.ammo !== undefined) status = String(ammo);
    else if (auto) status = 'ON';
    updateRow(row.text, `${stripKey(b, row.mounts[0]!).padEnd(4)}${row.name}`, status);
    row.text.value.setTint(hex(tint));
    row.text.label.setTint(hex(live.length === 0 || !enabled ? PAL.hudDim : PAL.hudText));

    // Reload bar: the readiest live mount in the group.
    let ready = 0;
    for (const h of live) {
      const reload = weapon.reload * reloadScale(h);
      ready = Math.max(ready, h.salvo ? 0 : 1 - h.cooldown / reload);
    }
    const usable = live.length > 0 && enabled && hasAmmo;
    bar(row.y + this.rowBar, usable ? ready : 0, ready >= 1 ? hex(PAL.good) : hex(PAL.hudDim));
  }

  /**
   * What isn't a part's health, as rows of a name, a value, and the value's color: the ECM suite
   * (ON, OFF while its key keeps it off or the capacitor is dry, DOWN), each bay of drones (how
   * many are left, and what they carry), and a trailer that's gone.
   */
  private statusRows(b: BehemothState, revive: World['revive']): [name: string, value: string, color: string][] {
    const rows: [string, string, string][] = [];
    for (const a of b.addons) {
      if (a.def.kind !== 'ecm' || !a.integrity) continue;
      const on = ecmSwitchedOn(b) && b.power.stored > 0;
      const label = a.def.short;
      rows.push(a.integrity.hp <= 0 ? [label, 'DOWN', PAL.bad] : on ? [label, 'ON', PAL.hudText] : [label, 'OFF', PAL.hudDim]);
    }
    const drones = (bay: BayState, label: string) => {
      const def = bay.def;
      if (def.kind === 'drones') {
        // Drones left and the repair pool, or the revive's progress while it's under way.
        const rev = revive && bay.integrity.hp > 0 ? `REV ${Math.floor((100 * revive.work) / def.revive.work)}%` : null;
        rows.push([label, rev ?? `${bay.loads}/${def.drones} ${Math.ceil(bay.pool)}HP`, PAL.hudText]);
      } else if (def.kind === 'sentinels' || def.kind === 'hunters') {
        // Drones left, OFF while their key keeps them in, and a hunter bay's magazines.
        const off = !b.autoEnabled[(WEAPONS[def.gun].autoGroup ?? 1) - 1];
        const more = off ? ' OFF' : def.kind === 'hunters' ? ` ${bay.magazines}MAG` : '';
        rows.push([label, `${bay.loads}/${def.drones}${more}`, off ? PAL.hudDim : PAL.hudText]);
      }
    };
    b.deck.forEach((bay, i) => {
      if (bay) drones(bay, `D${i + 1} ${bay.def.short}`);
    });
    const t = b.trailer;
    if (t && hitched(b)) {
      for (const bay of t.bays) if (bay) drones(bay, bay.def.short);
    } else if (t) {
      rows.push(['Trailer', t.status === 'jettisoned' ? 'DROPPED' : 'LOST', PAL.hudDim]);
    }
    return rows;
  }

  /**
   * The right panel under the machine: at its foot, the tally (the battle, where it's fought, kills,
   * salvage, the exit, the last stand; an endless run's own, `endlessTally`) under the status rows. `pending`: salvage still flying to the hull.
   */
  private updateReadouts(w: World, pending: number): void {
    const b = w.behemoth;
    // The condition under where it's fought; a storm says when a squall is on.
    const squall = (w.condition?.squall ?? 0) > 0.3 ? ' - squall' : '';
    const where = [w.endless ? 'No extraction' : `Battle ${this.run.battle}`, ...this.run.where.split('\n'), ...(this.run.condition ? [`${this.run.condition}${squall}`] : [])];
    let tally: string[];
    if (w.endless) tally = endlessTally(w, pending);
    else {
      tally = [`Kills ${w.stats.kills}`, `Salvage ${this.run.salvage + w.stats.salvage - pending}`, w.extractedAt !== null ? 'Extracted' : `Exit ${exitMetres(w)}m`];
    }
    const ls = w.lastStand;
    const stand = ls && !b.destroyed ? ['Last stand', `Wave ${ls.wave}  next ${Math.ceil(ls.nextWave)}s`, `Held ${Math.floor(ls.time)}s`] : [];

    const status = [...trialRow(w), ...this.statusRows(b, w.revive)].slice(0, this.status.length);
    const statusH = status.length > 0 ? status.length * LINE_H + STATUS_GAP : 0;
    /** Where the foot starts with this many lines of tally. */
    const footTop = (lines: number) => this.layout.height - 3 - lines * LINE_H - statusH;
    // A tall machine leaves the foot less room. What gives way to keep the foot clear of it, in
    // order: the last stand's blank line, then where it's fought a line at a time from the top
    // (the weather goes last).
    const spaced = stand.length > 0 ? ['', ...stand] : [];
    const layouts = [[...where, ...tally, ...spaced], ...where.map((_, i) => [...where.slice(i), ...tally, ...stand]), [...tally, ...stand]];
    const lines = layouts.find((l) => footTop(l.length) >= this.machineBottom + FOOT_GAP) ?? layouts.at(-1)!;
    const top = footTop(lines.length);
    this.status.forEach((r, i) => {
      const row = status[i];
      r.label.setVisible(!!row).setY(top + i * LINE_H);
      r.value.setVisible(!!row).setY(top + i * LINE_H);
      if (row) updateRow(r, row[0], row[1]).value.setTint(hex(row[2]));
    });
    updateText(this.stats, lines.join('\n')).setY(top + statusH);
  }

  /**
   * The message over the battlefield, or null for none. `top` places it near the top of the
   * field instead of the middle (the last stand: the stopped Behemoth sits mid-screen).
   */
  message(text: string | null, top = false): void {
    if (!text) {
      this.center.setVisible(false);
      this.centerBg.setVisible(false);
      return;
    }
    const y = top ? this.topMessageY : this.midMessageY;
    this.center.setY(y);
    this.centerBg.setY(y);
    updateText(this.center, text).setVisible(true);
    const bounds = this.center.getTextBounds().local;
    this.centerBg.setSize(bounds.width + 10, bounds.height + 8).setOrigin(0.5, 0.5).setVisible(true);
  }

  /** The scrambler's warning over the field (`scramblerWarning`, scenes/battleBanner.ts), in its magenta; null for none. */
  scrambler(text: string | null): void {
    this.warning.setVisible(text !== null);
    this.warningBg.setVisible(text !== null);
    if (text === null) return;
    updateText(this.warning, text);
    this.warningBg.setSize(this.warning.width + 8, SCRAMBLER_LINE.h).setOrigin(0.5, 0);
  }

  /** The dev readout, over the foot of the battlefield; a line longer than the field is clipped. */
  setDebug(lines: string[] | null): void {
    this.debug.setVisible(lines !== null);
    if (lines) updateText(this.debug, lines.join('\n'));
  }
}

/** The weapon on trial (SPEC §9.2) as a status row: its name and its count, or that it's passed; none without one. */
export function trialRow(w: Pick<World, 'trial'>): [name: string, value: string, color: string][] {
  const t = w.trial;
  if (!t) return [];
  const passed = t.have >= t.need;
  return [[`Trial ${WEAPONS[t.weapon].short}`, passed ? 'PASSED' : `${t.have}/${t.need}`, passed ? PAL.glow : PAL.amber]];
}

/**
 * An endless run's tally (SPEC §3.2), in place of a battle's kills, salvage, and exit: the salvage
 * earned (what scores, where kills don't; `pending`, still flying to the hull, counted when it lands),
 * the distance covered, and the next supply line's number and how far off it is.
 */
export function endlessTally(w: World, pending: number): string[] {
  const e = w.endless!;
  const toGo = Math.max(0, Math.ceil((e.nextX - w.behemoth.x) / SCALE.unitsPerMetre));
  return [`Salvage ${(w.stats.salvage - pending).toLocaleString('en-US')}`, `Distance ${endlessDistance(w).toLocaleString('en-US')}m`, `Line ${e.line + 1} in ${toGo}m`];
}

/** What the HUD knows about the run: this battle's number, salvage banked, where it's fought, the callsign, and a sector objective's Directive ask. */
export interface HudRun {
  battle: number;
  salvage: number;
  where: string;
  callsign: string;
  /** Set only in a sector's objective battle (SPEC §3): the goal, its par (seconds), and targets it needs. */
  directive?: { goal: DirectiveGoal; par: number | null; need: number | null };
  /** The battle's condition as named for its biome (SPEC §4.6: Night, Sandstorm, …); absent when clear. */
  condition?: string;
  /** A weapon is on field trial (SPEC §9.2): a status row for its count. */
  trial?: boolean;
  /** A Pursuit (SPEC §4.4): the left panel gives a row to the lead. */
  pursuit?: boolean;
}
