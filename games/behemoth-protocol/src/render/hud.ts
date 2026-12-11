import { MODES } from '../content/modes';
import { MASS } from '../content/tuning';
import Phaser from 'phaser';
import type { BattleLayout } from '../config';
import type { ArmorArc } from '../content/chassis';
import { isDroneBay } from '../content/trailer';
import { SHELL_TYPES, WEAPONS, type Binding } from '../content/weapons';
import {
  autoGroupFor,
  bayId,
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
  treadSets,
  type BayState,
  type BehemothState,
  type ComponentId,
  type HardpointState,
} from '../sim/behemoth';
import { ecmSwitchedOn } from '../sim/ecm';
import { poolUnder } from '../sim/pools';
import { feedingInto } from '../sim/trailer';
import { clock } from '../sim/run';
import type { World } from '../sim/world';
import type { DirectiveGoal } from '../content/directives';
import type { Box } from './depotProfile/raster';
import { boundsOf, hullArt, SCHEMATIC_MID, schematicBoxes, schematicMarks, schematicScale } from './hulls';
import type { Schematic } from './hulls/types';
import { hex, PAL } from './palette';
import { damageLevel } from './statusFx';
import { usingPad } from '../input/gamepad';
import { objectivePercent } from '../sim/objective';
import { TRAIN_STRIP_SHOWN, TrainStrip } from './trainStrip';
import { firstFit, LINE_H } from './textLayout';
import { updateRow, updateText, uiRow, uiText, type TextRow, type TextStyle } from './uiText';

/**
 * Battle HUD in the side panels (SPEC §10). Left: speed, treads, reactor, power, the weapon strip
 * (grouped by binding, with reload, ammo, and on/off state), and control hints.
 * Right: the machine itself, front up and as big as the panel takes, every part lit by its
 * integrity; under it the damage report, which names only what's hurt; at the foot the status rows
 * (drones, ECM) over the battle's tally. Fixed to the screen.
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

/**
 * The damage report under the schematic: the gap above it (and under it, to the panel's foot), its
 * rows' spacing, the bar at the right of each row, and the rows it always has room for (the tally
 * at the foot gives up lines before the report has fewer).
 */
const REPORT_GAP = 7;
const REPORT_PITCH = LINE_H;
const REPORT_BAR = 26;
const REPORT_MIN = 6;
/** Between the status rows and the tally under them. */
const STATUS_GAP = 4;
/** How dark a plate's lower and right edges are shaded where the schematic is drawn big, so neighbours read apart. */
const PLATE_EDGE = 0.3;
/** A part at its last (`critical`) blinks this many times a second. */
const CRITICAL_BLINK = 3;

/** Bay `i` of `count` on the schematic: the bays share the trailer's strip, so a longer trailer's are slimmer. */
function bayBox(bays: Box, i: number, count: number): Box {
  const { x, y, w, h } = bays;
  const gap = count > 3 ? 1 : 2;
  const each = Math.floor((h - (count - 1) * gap) / count);
  return { x, y: y + i * (each + gap), w, h: each };
}

const FLASH_TIME = 0.15;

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

/** A part as the damage report knows it: its name, its integrity (0–1), and the ids a hit on it flashes (`Hud.flash`). */
export interface ReportPart {
  name: string;
  health: number;
  ids: readonly string[];
}

/**
 * The damage report's rows in `room` lines: the parts the schematic shows amber or worse, in the
 * machine's own order, so rows don't trade places as the damage moves about. When there are more
 * than fit, the last line says how many are left out (`more`), and the rows go to the parts still
 * working, the worst first: those are the ones that can yet be lost. What's already gone gives way
 * first (the schematic shows it as a hole).
 */
export function damageReport(parts: readonly ReportPart[], room: number): { rows: ReportPart[]; more: number } {
  const hurt = parts.filter((p) => damageLevel(p.health) !== 'ok');
  if (hurt.length <= room) return { rows: hurt, more: 0 };
  const keep = Math.max(0, room - 1);
  const urgency = (p: ReportPart) => (p.health > 0 ? p.health : 2);
  const kept = new Set([...hurt].sort((x, y) => urgency(x) - urgency(y)).slice(0, keep));
  return { rows: hurt.filter((p) => kept.has(p)), more: hurt.length - keep };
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
  /** The damage report's rows, top down: a part's name, and DOWN at the right once it's gone (a bar till then). */
  private readonly report: { label: Phaser.GameObjects.BitmapText; value: Phaser.GameObjects.BitmapText }[] = [];
  /** What the report says while nothing is hurt. */
  private readonly nominal: Phaser.GameObjects.BitmapText;
  /** Where the report starts, under the machine as drawn. */
  private readonly reportY: number;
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
  private readonly center: Phaser.GameObjects.BitmapText;
  private readonly centerBg: Phaser.GameObjects.Rectangle;
  private readonly debug: Phaser.GameObjects.BitmapText;
  private readonly midMessageY: number;
  private readonly topMessageY = 28;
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
  private readonly driveName: string;
  /** Remaining highlight time per component id or armor arc, after a hit. */
  private readonly flashes = new Map<string, number>();

  /** The run so far: this battle's number, salvage banked before it, and where it's fought (biome, approach). */
  private readonly run: HudRun;
  private readonly scene: Phaser.Scene;
  private readonly layout: BattleLayout;
  /** An Intercept's train strip (SPEC §T13), made once the train exists. */
  private strip: TrainStrip | null = null;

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
    // Every text is fitted to its panel (render/uiText.ts): nothing runs out over the battlefield or off the screen.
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

    // Weapon strip: one row per trigger or auto group, identical weapons grouped together.
    const groupsByBinding: HardpointState[][] = [];
    for (const binding of BINDING_ORDER) {
      const groups = new Map<string, HardpointState[]>();
      for (const h of b.hardpoints) {
        // A gun on a turret that's on Auto lists among the autos, whatever its own binding.
        if (!h.weapon || (firingBinding(b, h) === 'auto' ? 'auto' : h.binding) !== binding) continue;
        // A gun's shell is part of what it is: different shells get their own rows.
        const key = `${h.weapon.id}:${h.shell ?? ''}`;
        groups.set(key, [...(groups.get(key) ?? []), h]);
      }
      // Autos list in toggle-key order.
      const ordered = [...groups.values()].sort((x, y) => autoGroupFor(b, x[0]!) - autoGroupFor(b, y[0]!));
      groupsByBinding.push(...ordered);
    }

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
    const stripEnd = (hintsTop: number) => hintsTop - 22 - 23 - 3;
    const withHints = height - 5 - hints.length * LINE_H;
    this.hintsShown = stripEnd(withHints) - STRIP_Y >= groupsByBinding.length * ROW_MIN;
    const hintsY = this.hintsShown ? withHints : height + 8;
    this.keyHints = text(this.lx, hintsY, hints.join('\n'), PAL.hudDim).setVisible(this.hintsShown);
    this.padHints = text(this.lx, hintsY, padHints.join('\n'), PAL.hudDim).setVisible(false);
    this.alertY = hintsY - 22;
    this.alert = row(this.alertY, 'Alert');
    this.objective = row(this.alertY - 14, '');
    this.directive = row(this.alertY - 23, '');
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
      const w = mounts[0]!.weapon!;
      const shell = mounts[0]!.shell;
      const name = `${w.short}${shell ? ` ${SHELL_TYPES[shell].short}` : ''}${mounts.length > 1 ? ` x${mounts.length}` : ''}`;
      const y = STRIP_Y + this.rows.length * this.rowH;
      this.rows.push({ mounts, name, text: row(y, '', PAL.hudText), y });
    }

    // The right panel is headed with the Behemoth's callsign, over the machine itself: drawn at
    // twice its boxes where the hull's whole drawing fits the panel, the report, and the tally.
    text(this.rx, 6, run.callsign, PAL.glow);
    const art = this.schematic;
    const panelW = width - rightX;
    const statsLines = 1 + run.where.split('\n').length + (run.condition ? 1 : 0) + 3;
    const under = 2 * REPORT_GAP + REPORT_MIN * REPORT_PITCH + (statsLines + 3) * LINE_H + STATUS_GAP + 3;
    this.scale = schematicScale(art, panelW, height - SCH_TOP - under);
    this.sx = rightX + Math.floor(panelW / 2) - SCHEMATIC_MID * this.scale;
    this.sy = SCH_TOP - boundsOf(schematicBoxes(art)).y * this.scale;
    // The report starts under what this machine draws: a hull without its trailer is shorter.
    const drawn = boundsOf([
      ...art.body,
      ...schematicMarks(art, b).flatMap((m) => m.boxes),
      ...b.deck.flatMap((_, i) => art.parts[deckId(i)] ?? []),
      ...(b.trailer && art.trailer ? [art.trailer.body] : []),
    ]);
    this.reportY = this.sy + (drawn.y + drawn.h) * this.scale + REPORT_GAP;
    const rows = Math.max(1, Math.floor((height - 3 - this.reportY) / REPORT_PITCH));
    for (let i = 0; i < rows; i++) {
      const y = this.reportY + i * REPORT_PITCH;
      this.report.push({
        label: text(this.rx, y, '', PAL.hudText, { width: this.rw - REPORT_BAR - 4, lines: 1 }),
        value: text(this.rx + this.rw, y, '', PAL.bad, { align: 'right', width: REPORT_BAR, lines: 1 }),
      });
    }
    this.nominal = text(this.rx, this.reportY, 'All systems nominal', PAL.hudDim);
    // A row each for the ECM suite and every bay of drones, or one for a trailer that's gone.
    const droneBays = [...b.deck, ...(b.trailer?.bays ?? [])].filter((bay) => bay && isDroneBay(bay.def)).length;
    const ecm = b.addons.some((a) => a.def.kind === 'ecm' && a.integrity) ? 1 : 0;
    for (let i = 0; i < ecm + droneBays + (b.trailer ? 1 : 0); i++) {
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
  }

  /** Highlight a component (id) or armor arc on the schematic after a hit. */
  flash(id: ComponentId | ArmorArc): void {
    this.flashes.set(id, FLASH_TIME);
  }

  /** `pending`: salvage earned but still flying to the hull (counted once it lands). */
  update(w: World, dt: number, pending = 0): void {
    const b = w.behemoth;
    const g = this.g;
    g.clear();
    const pad = usingPad();
    this.keyHints.setVisible(this.hintsShown && !pad);
    this.padHints.setVisible(this.hintsShown && pad);
    for (const [id, t] of this.flashes) {
      if (t - dt <= 0) this.flashes.delete(id);
      else this.flashes.set(id, t - dt);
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

    this.drawSchematic(b, w.time);
    this.updateReadouts(w, pending);

    // The objective (SPEC §4.4): the targets destroyed, amber while some are still out there.
    const o = w.objective;
    const names = MODES[o.mode].target;
    const showObjective = o.total > 0 && !!names && !b.destroyed;
    this.objective.label.setVisible(showObjective);
    this.objective.value.setVisible(showObjective);
    if (showObjective) {
      const open = o.total - o.destroyed - o.lost;
      const mode = MODES[o.mode].name;
      const lost = o.lost > 0 ? ` -${o.lost}` : '';
      // The count names its targets when there's room beside the mode's name.
      const count = firstFit([`${o.destroyed}/${o.total} ${names[1]} ${objectivePercent(o)}%${lost}`, `${o.destroyed}/${o.total} ${objectivePercent(o)}%${lost}`], this.objective.chars - mode.length - 1);
      updateRow(this.objective, mode, count);
      this.objective.value.setTint(hex(open === 0 ? (o.destroyed === o.total ? PAL.glow : PAL.hudDim) : PAL.amber));
    }

    this.updateDirective(w);

    if (TRAIN_STRIP_SHOWN && w.train && !this.strip) this.strip = new TrainStrip(this.scene, this.layout, w.train, w.terrain.lineSide);
    this.strip?.update(w, w.time);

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

  /** The Directive's ask in a sector's objective battle (SPEC §3): the command post, haulers stopped, or par. */
  private updateDirective(w: World): void {
    const d = this.run.directive;
    const show = !!d && !w.behemoth.destroyed;
    this.directive.label.setVisible(show);
    this.directive.value.setVisible(show);
    if (!d || !show) return;
    const o = w.objective;
    // Above the mode's target count, or in its place when there's none (Breakthrough).
    const y = this.objective.label.visible ? this.alertY - 23 : this.alertY - 14;
    this.directive.label.setY(y);
    this.directive.value.setY(y);
    let label: string;
    let value: string;
    let color: string;
    switch (d.goal.kind) {
      case 'command': {
        const state = o.command?.state ?? 'waiting';
        label = 'Command post';
        value = { waiting: 'ahead', standing: 'standing', destroyed: 'destroyed', lost: 'bypassed' }[state];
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

  /** The machine in the right panel: its body, then every part it has, lit by its integrity. */
  private drawSchematic(b: BehemothState, time: number): void {
    const g = this.g;
    const s = this.scale;
    const rect = (box: Box) => [this.sx + box.x * s, this.sy + box.y * s, box.w * s, box.h * s] as const;
    const outline = (box: Box, color: number) => {
      const [x, y, w, h] = rect(box);
      g.fillStyle(color);
      g.fillRect(x, y, w, 1).fillRect(x, y + h - 1, w, 1);
      g.fillRect(x, y, 1, h).fillRect(x + w - 1, y, 1, h);
    };
    /** A plate lit in `color`. Drawn big, its lower and right edges are shaded. */
    const plate = (box: Box, color: number) => {
      const [x, y, w, h] = rect(box);
      g.fillStyle(color).fillRect(x, y, w, h);
      if (s > 1) g.fillStyle(0x000000, PLATE_EDGE).fillRect(x, y + h - 1, w, 1).fillRect(x + w - 1, y, 1, h - 1);
    };
    // A part by its integrity: white for a moment after a hit, blinking at its last, and once
    // it's gone a dark hole with a dead rim, so what's lost still shows where it was.
    const blink = Math.floor(time * CRITICAL_BLINK * 2) % 2 === 1;
    const part = (id: string, box: Box, frac: number) => {
      const level = damageLevel(frac);
      if (this.flashes.has(id)) plate(box, 0xffffff);
      else if (level === 'destroyed') {
        g.fillStyle(hex(PAL.hudBg)).fillRect(...rect(box));
        outline(box, hex(PAL.hudDead));
      } else plate(box, level === 'critical' && blink ? hex(PAL.hudDead) : integrityColor(frac));
    };

    // The hull's body, then each of its parts that the Behemoth has. The reactor blinks white
    // while the fuse burns.
    const art = this.schematic;
    for (const box of art.body) g.fillStyle(hex(PAL.hudLine)).fillRect(...rect(box));
    const fuse = b.reactorFuse !== null && Math.floor(b.reactorFuse * 8) % 2 === 0;
    for (const m of schematicMarks(art, b)) {
      for (const box of m.boxes) {
        if (m.frac === null) outline(box, hex(PAL.hudDim));
        else if (m.id === 'reactor' && fuse) plate(box, 0xffffff);
        else part(m.id, box, m.frac);
      }
    }
    // An empty deck bay is outlined, as an empty slot is (the marks have only what's in one).
    b.deck.forEach((bay, i) => {
      if (!bay) for (const box of art.parts[deckId(i)] ?? []) outline(box, hex(PAL.hudDim));
    });

    // The trailer: its rim is the armor, its body the frame, and a box per bay. Once it's gone,
    // only a dim outline is left.
    const t = b.trailer;
    const T = art.trailer;
    if (t && hitched(b) && T) {
      const frame = fraction(t.frame);
      part('trailer', T.bar, frame);
      part('trailerArmor', T.body, fraction(t.armor));
      const [x, y, w, h] = rect(T.body);
      g.fillStyle(hex(PAL.hudBg)).fillRect(x + s, y + s, w - 2 * s, h - 2 * s);
      g.fillStyle(this.flashes.has('trailer') ? 0xffffff : integrityColor(frame), 0.45).fillRect(x + s, y + s, w - 2 * s, h - 2 * s);
      t.bays.forEach((bay, i) => {
        const box = bayBox(T.bays, i, t.bays.length);
        if (bay) part(bayId(i), box, fraction(bay.integrity));
        else outline(box, hex(PAL.hudDim));
      });
    } else if (t && T) {
      outline(T.body, hex(PAL.hudLine));
    }
  }

  /**
   * Every part the damage report can name, in the machine's order: the core, the mounts, add-ons
   * with parts of their own, the deck bays, the trailer; each under the hull's own name for it
   * where it has one. The drive is one part: what's left over the hull's own sets (an add-on set,
   * the outboard pods, is its own). Armor isn't named: the schematic's rim shows where it is.
   */
  private reportParts(b: BehemothState): ReportPart[] {
    const name = (id: string, fallback: string) => this.schematic.labels?.parts?.[id] ?? fallback;
    const parts: ReportPart[] = [];
    const part = (n: string, health: number, ...ids: string[]) => parts.push({ name: n, health, ids });
    const own = treadSets(b).filter((d) => !b.addons.some((a) => a.def.id === d.id));
    const drive = own.reduce((n, d) => n + Math.max(0, d.integrity.hp), 0) / Math.max(1, own.reduce((n, d) => n + d.integrity.max, 0));
    part(name('reactor', 'Reactor'), fraction(b.reactor), 'reactor');
    part(this.driveName, drive, ...own.map((d) => d.id));
    part(name('sensors', 'Sensors'), fraction(b.sensors), 'sensors');
    part(name('fireControl', 'Fire control'), fraction(b.fireControl), 'fireControl');
    part(name('magazine', 'Magazine'), fraction(b.magazine), 'magazine');
    for (const h of b.hardpoints) {
      if (h.weapon && h.slot.position !== 'trailer' && h.slot.position !== 'deck') part(name(h.slot.id, h.slot.name), fraction(h.integrity), h.slot.id);
    }
    for (const a of b.addons) if (a.integrity && a.def.kind !== 'trailer') part(name(a.def.id, a.def.short), fraction(a.integrity), a.def.id);
    // A deck bay is named by its number and what's in it ("D1 Drones").
    b.deck.forEach((bay, i) => {
      if (bay) part(`D${i + 1} ${bay.def.short}`, fraction(bay.integrity), deckId(i));
    });
    const t = hitched(b);
    if (t) {
      part('Trailer frame', fraction(t.frame), 'trailer');
      part('Trailer armor', fraction(t.armor), 'trailerArmor');
      t.bays.forEach((bay, i) => {
        if (bay) part(bay.def.short, fraction(bay.integrity), bayId(i));
      });
    }
    return parts;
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
      const label = this.schematic.labels?.parts?.[a.def.id] ?? a.def.short;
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
   * The right panel under the machine. At the foot, the tally (the battle, where it's fought, kills,
   * salvage, the exit, the last stand) under the status rows; between that and the machine, the
   * damage report, with a bar by each hurt part. `pending`: salvage still flying to the hull.
   */
  private updateReadouts(w: World, pending: number): void {
    const b = w.behemoth;
    const g = this.g;
    const toGo = Math.max(0, Math.ceil((w.exitX - b.x) / 10));
    const exit = w.extractedAt !== null ? 'Extracted' : `Exit ${toGo}m`;
    // The condition under where it's fought; a storm says when a squall is on.
    const squall = (w.condition?.squall ?? 0) > 0.3 ? ' - squall' : '';
    const where = [`Battle ${this.run.battle}`, ...this.run.where.split('\n'), ...(this.run.condition ? [`${this.run.condition}${squall}`] : [])];
    const tally = [`Kills ${w.stats.kills}`, `Salvage ${this.run.salvage + w.stats.salvage - pending}`, exit];
    const ls = w.lastStand;
    const stand = ls && !b.destroyed ? ['Last stand', `Wave ${ls.wave}  next ${Math.ceil(ls.nextWave)}s`, `Held ${Math.floor(ls.time)}s`] : [];

    const status = this.statusRows(b, w.revive).slice(0, this.status.length);
    const statusH = status.length > 0 ? status.length * LINE_H + STATUS_GAP : 0;
    /** Where the foot starts with this many lines of tally, and the report rows that leaves over it. */
    const footTop = (lines: number) => this.layout.height - 3 - lines * LINE_H - statusH;
    const room = (lines: number) => Math.floor((footTop(lines) - REPORT_GAP - this.reportY) / REPORT_PITCH);
    // A tall machine leaves the foot less room. What gives way to keep the report its rows, in
    // order: the last stand's blank line, then where it's fought a line at a time from the top
    // (the weather goes last).
    const spaced = stand.length > 0 ? ['', ...stand] : [];
    const layouts = [[...where, ...tally, ...spaced], ...where.map((_, i) => [...where.slice(i), ...tally, ...stand]), [...tally, ...stand]];
    const lines = layouts.find((l) => room(l.length) >= REPORT_MIN) ?? layouts.at(-1)!;
    const top = footTop(lines.length);
    this.status.forEach((r, i) => {
      const row = status[i];
      r.label.setVisible(!!row).setY(top + i * LINE_H);
      r.value.setVisible(!!row).setY(top + i * LINE_H);
      if (row) updateRow(r, row[0], row[1]).value.setTint(hex(row[2]));
    });
    updateText(this.stats, lines.join('\n')).setY(top + statusH);

    const { rows, more } = damageReport(this.reportParts(b), Math.max(1, Math.min(this.report.length, room(lines.length))));
    this.nominal.setVisible(rows.length === 0 && more === 0);
    this.report.forEach((r, i) => {
      const p = rows[i];
      const last = !p && i === rows.length && more > 0;
      r.label.setVisible(!!p || last);
      r.value.setVisible(!!p);
      if (last) updateText(r.label, rows.length > 0 ? `+${more} more` : `${more} damaged`).setTint(hex(PAL.hudDim));
      if (!p) return;
      // A hit lights the name with its plate; a part that's gone says so where its bar was.
      const gone = p.health <= 0;
      const hit = p.ids.some((id) => this.flashes.has(id));
      updateText(r.label, p.name).setTint(hit ? 0xffffff : gone ? hex(PAL.hudDim) : integrityColor(p.health));
      updateText(r.value, gone ? 'DOWN' : '');
      if (gone) return;
      const x = this.rx + this.rw - REPORT_BAR;
      g.fillStyle(hex(PAL.hudLine)).fillRect(x, r.label.y + 1, REPORT_BAR, 3);
      g.fillStyle(integrityColor(p.health)).fillRect(x, r.label.y + 1, Math.max(1, Math.round(REPORT_BAR * p.health)), 3);
    });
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

  /** The dev readout, over the foot of the battlefield; a line longer than the field is clipped. */
  setDebug(lines: string[] | null): void {
    this.debug.setVisible(lines !== null);
    if (lines) updateText(this.debug, lines.join('\n'));
  }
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
}
