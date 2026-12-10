import { MODES } from '../content/modes';
import { MASS } from '../content/tuning';
import Phaser from 'phaser';
import type { BattleLayout } from '../config';
import type { ArmorArc } from '../content/chassis';
import { isDroneBay } from '../content/trailer';
import { SHELL_TYPES, WEAPONS, type Binding } from '../content/weapons';
import {
  autoGroupFor,
  deckId,
  deckName,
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
import { hullArt, schematicMarks } from './hulls';
import type { Schematic } from './hulls/types';
import { hex, PAL } from './palette';
import { DAMAGE_LEVELS, damageLevel } from './statusFx';
import { usingPad } from '../input/gamepad';
import { objectivePercent } from '../sim/objective';
import { TRAIN_STRIP_SHOWN, TrainStrip } from './trainStrip';
import { charsIn, firstFit, fitRow, LINE_H } from './textLayout';
import { updateRow, updateText, uiRow, uiText, type TextRow, type TextStyle } from './uiText';

/**
 * Battle HUD in the side panels (SPEC §10). Left: speed, treads, reactor, power, the weapon strip
 * (grouped by binding, with reload, ammo, and on/off state), and control hints.
 * Right: the systems schematic (front up, every component colored by integrity), a component
 * readout, kills and distance, and the debug readout. Fixed to the screen.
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

/**
 * The schematic's place in the right panel: `SCH.at` is where its origin sits (its parts and boxes
 * are the hull's art, render/hulls/, inside `SCHEMATIC_BOX`), and the readout starts `SCH.h` below.
 */
const SCH = { w: 48, h: 88, at: { x: 6, y: 4 } };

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

/**
 * A row of the component readout: its name and value; `health` (0–1) where the value is just a
 * part's integrity (null for a row that says something else: drones, OFF, EMPTY), the `section` it
 * folds into when the readout is crowded, and for a drone bay's drones row, the bay's own row
 * (`of`) and the name it goes by when that row is folded (`alone`).
 */
export interface ReadoutRow {
  name: string;
  value: string;
  health: number | null;
  section: string;
  of?: number;
  alone?: string;
}

/** Integrity at and above which parts fold into their section's row, step by step as the readout crowds: whole parts first, then those still green, and so on. */
const FOLD_AT = [1, DAMAGE_LEVELS.amber + 0.001, DAMAGE_LEVELS.red + 0.001, DAMAGE_LEVELS.critical + 0.001, 0.001, 0];

/** A readout percentage: OFF once gone. */
const pct = (f: number) => (f > 0 ? `${Math.round(f * 100)}%` : 'OFF');

/**
 * The readout's rows in `room` lines. All of them as they are when they fit. When they don't (a
 * big hull's fullest fit), a section's healthy parts fold into one row at the section's first
 * ("Weapons x12  100%", its value the worst folded): the biggest section first, then the next, only
 * as many as it takes; whole parts first, then a level of damage at a time, so the parts in trouble
 * keep their own rows longest. Past that, the list is cut with a last row saying how many more.
 */
export function fitReadout(rows: readonly ReadoutRow[], room: number): [string, string][] {
  if (rows.length <= room) return rows.map((r) => [r.name, r.value]);
  /** The rows with these sections' parts at or above `at` folded. */
  const fold = (at: number, sections: ReadonlySet<string>): [string, string][] => {
    const group = (r: ReadoutRow) => r.health !== null && r.health >= at && sections.has(r.section);
    const out: [string, string][] = [];
    const placed = new Set<string>();
    rows.forEach((r) => {
      if (!group(r)) {
        const parent = r.of === undefined ? undefined : rows[r.of];
        out.push([parent && group(parent) ? (r.alone ?? r.name) : r.name, r.value]);
      } else if (!placed.has(r.section)) {
        placed.add(r.section);
        const folded = rows.filter((q) => q.section === r.section && group(q));
        out.push([`${r.section} x${folded.length}`, pct(Math.min(...folded.map((q) => q.health!)))]);
      }
    });
    return out;
  };
  let out = rows.map((r): [string, string] => [r.name, r.value]);
  for (const at of FOLD_AT) {
    // Sections with two or more parts to fold, the most first (folding one alone saves nothing).
    const counts = new Map<string, number>();
    for (const r of rows) if (r.health !== null && r.health >= at) counts.set(r.section, (counts.get(r.section) ?? 0) + 1);
    const order = [...counts].filter(([, n]) => n > 1).sort((x, y) => y[1] - x[1]);
    const sections = new Set<string>();
    for (const [section] of order) {
      sections.add(section);
      out = fold(at, sections);
      if (out.length <= room) return out;
    }
  }
  return [...out.slice(0, Math.max(0, room - 1)), [`+${out.length - room + 1} more`, '']];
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
  private readonly components: Phaser.GameObjects.BitmapText;
  private readonly componentValues: Phaser.GameObjects.BitmapText;
  private readonly stats: Phaser.GameObjects.BitmapText;
  /** Lines the stats have room for, down to the bottom of the panel, and the component readout above them. */
  private readonly statsRoom: number;
  private readonly readoutRoom: number;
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
  /** Schematic origin. */
  private readonly sx: number;
  private readonly sy = 16;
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
    this.sx = this.rx + Math.floor((this.rw - SCH.w) / 2);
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

    // The schematic is headed with the Behemoth's callsign.
    text(this.rx, 6, run.callsign, PAL.glow);
    const listY = this.sy + SCH.h + 8;
    const own = b.hardpoints.filter((h) => h.weapon && h.slot.position !== 'trailer' && h.slot.position !== 'deck').length;
    const addons = b.addons.filter((a) => a.integrity && a.def.kind !== 'trailer').length;
    // Each bay has a row (an empty deck bay too); a drone bay of any kind a second one for its drones.
    const bayRows = (bays: readonly (BayState | null)[], empty: number) => bays.reduce((n, bay) => n + (bay ? (isDroneBay(bay.def) ? 2 : 1) : empty), 0);
    const trailer = b.trailer ? 2 + bayRows(b.trailer.bays, 0) : 0;
    const readoutRows = 4 + own + addons + bayRows(b.deck, 1) + trailer;
    // The stats sit under the readout with room for all of them (the battle, where it's fought, the
    // tally). A readout too long for what's left folds its healthy parts (`fitReadout`); the
    // schematic above still shows each part.
    const statsLines = 1 + run.where.split('\n').length + (run.condition ? 1 : 0) + 3;
    this.readoutRoom = Math.max(1, Math.floor((height - 3 - statsLines * LINE_H - 10 - listY) / LINE_H));
    const statsY = listY + Math.min(readoutRows, this.readoutRoom) * LINE_H + 10;
    this.statsRoom = Math.max(1, Math.floor((height - 3 - statsY) / LINE_H));
    this.stats = text(this.rx, statsY, '', PAL.hudText, { lines: this.statsRoom });
    const listRoom = Math.max(1, Math.floor((statsY - 2 - listY) / LINE_H));
    this.components = text(this.rx, listY, '', PAL.hudDim, { lines: listRoom });
    this.componentValues = text(this.rx + this.rw, listY, '', PAL.hudText, { align: 'right', lines: listRoom });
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

    this.drawSchematic(b, w.revive);
    const toGo = Math.max(0, Math.ceil((w.exitX - b.x) / 10));
    const exit = w.extractedAt !== null ? 'Extracted' : `Exit ${toGo}m`;
    // The condition under where it's fought; a storm says when a squall is on.
    const squall = (w.condition?.squall ?? 0) > 0.3 ? ' - squall' : '';
    const where = [`Battle ${this.run.battle}`, ...this.run.where.split('\n'), ...(this.run.condition ? [`${this.run.condition}${squall}`] : [])];
    const tally = [`Kills ${w.stats.kills}`, `Salvage ${this.run.salvage + w.stats.salvage - pending}`, exit];
    const ls = w.lastStand;
    const stand = ls && !b.destroyed ? ['Last stand', `Wave ${ls.wave}  next ${Math.ceil(ls.nextWave)}s`, `Held ${Math.floor(ls.time)}s`] : [];
    // A big loadout's readout above leaves less room. What gives way, in order: the last stand's
    // blank line, then where it's fought a line at a time from the top (the weather goes last).
    const spaced = stand.length > 0 ? ['', ...stand] : [];
    const layouts = [[...where, ...tally, ...spaced], ...where.map((_, i) => [...where.slice(i), ...tally, ...stand]), [...tally, ...stand]];
    updateText(this.stats, (layouts.find((l) => l.length <= this.statsRoom) ?? layouts.at(-1)!).join('\n'));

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
    const clock = !ls && !b.destroyed && w.extractedAt === null && !w.encounter.off;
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

  private drawSchematic(b: BehemothState, revive: World['revive']): void {
    const g = this.g;
    const ox = this.sx + SCH.at.x;
    const oy = this.sy + SCH.at.y;
    const fill = (box: Box, color: number) => g.fillStyle(color).fillRect(ox + box.x, oy + box.y, box.w, box.h);
    const outline = (box: Box, color: number) => {
      const x = ox + box.x;
      const y = oy + box.y;
      g.fillStyle(color);
      g.fillRect(x, y, box.w, 1).fillRect(x, y + box.h - 1, box.w, 1);
      g.fillRect(x, y, 1, box.h).fillRect(x + box.w - 1, y, 1, box.h);
    };
    const color = (id: string, frac: number) => (this.flashes.has(id) ? 0xffffff : integrityColor(frac));

    // The hull's body, then each of its parts that the Behemoth has. The reactor blinks white
    // while the fuse burns.
    const art = this.schematic;
    for (const box of art.body) fill(box, hex(PAL.hudLine));
    const blinking = b.reactorFuse !== null && Math.floor(b.reactorFuse * 8) % 2 === 0;
    for (const m of schematicMarks(art, b)) {
      for (const box of m.boxes) {
        if (m.frac === null) outline(box, hex(PAL.hudDim));
        else fill(box, m.id === 'reactor' && blinking ? 0xffffff : color(m.id, m.frac));
      }
    }
    // An empty deck bay is outlined, as an empty slot is (the marks have only what's in one).
    b.deck.forEach((bay, i) => {
      if (!bay) for (const box of art.parts[deckId(i)] ?? []) outline(box, hex(PAL.hudDim));
    });

    // The trailer: its rim is the armor, its body the frame, and a box per bay. Once it's gone,
    // only a dim outline is left.
    const t = b.trailer;
    const towed = hitched(b);
    const T = art.trailer;
    if (t && towed && T) {
      fill(T.bar, color('trailer', fraction(t.frame)));
      fill(T.body, color('trailerArmor', fraction(t.armor)));
      const { x, y, w, h } = T.body;
      g.fillStyle(hex(PAL.hudBg)).fillRect(ox + x + 1, oy + y + 1, w - 2, h - 2);
      g.fillStyle(this.flashes.has('trailer') ? 0xffffff : integrityColor(fraction(t.frame)), 0.45).fillRect(ox + x + 1, oy + y + 1, w - 2, h - 2);
      t.bays.forEach((bay, i) => {
        const box = bayBox(T.bays, i, t.bays.length);
        if (bay) fill(box, color(`bay${i}`, fraction(bay.integrity)));
        else outline(box, hex(PAL.hudDim));
      });
    } else if (t && T) {
      outline(T.body, hex(PAL.hudLine));
    }

    // Readout: core components, installed hardpoints, add-ons with parts of their own, the deck
    // bays, the trailer, each under the hull's own name for it where it has one. The drive is one
    // row: what's left over the hull's own sets (an add-on set, the outboard pods, has its own row).
    const name = (id: string, fallback: string) => art.labels?.parts?.[id] ?? fallback;
    const own = treadSets(b).filter((d) => !b.addons.some((a) => a.def.id === d.id));
    const drive = own.reduce((n, d) => n + Math.max(0, d.integrity.hp), 0) / Math.max(1, own.reduce((n, d) => n + d.integrity.max, 0));
    const rows: ReadoutRow[] = [];
    const part = (n: string, health: number, section: string) => rows.push({ name: n, value: pct(health), health, section });
    part(name('reactor', 'Reactor'), fraction(b.reactor), 'Core');
    part(this.driveName, drive, 'Core');
    part(name('sensors', 'Sensors'), fraction(b.sensors), 'Core');
    part(name('fireControl', 'Fire ctrl'), fraction(b.fireControl), 'Core');
    part(name('magazine', 'Magazine'), fraction(b.magazine), 'Core');
    for (const h of b.hardpoints) if (h.weapon && h.slot.position !== 'trailer' && h.slot.position !== 'deck') part(name(h.slot.id, h.slot.name), fraction(h.integrity), 'Weapons');
    for (const a of b.addons) {
      if (!a.integrity || a.def.kind === 'trailer') continue;
      // The ECM suite reads OFF while its key keeps it off or the capacitor is dry (and keeps its row then).
      const off = a.def.kind === 'ecm' && a.integrity.hp > 0 && !(ecmSwitchedOn(b) && b.power.stored > 0);
      if (off) rows.push({ name: name(a.def.id, a.def.short), value: `${pct(fraction(a.integrity))} OFF`, health: null, section: 'Add-ons' });
      else part(name(a.def.id, a.def.short), fraction(a.integrity), 'Add-ons');
    }
    /** A module's row (under `label`), and a drone bay's second row for its drones (under `label` too when the first is folded). */
    const moduleRows = (bay: BayState, label: string, section: string) => {
      const of = rows.length;
      part(label, fraction(bay.integrity), section);
      const def = bay.def;
      let drones: string | null = null;
      if (def.kind === 'drones') {
        // Drones left and the repair pool, or the revive's progress while it's under way.
        const rev = revive && bay.integrity.hp > 0 ? `REV ${Math.floor((100 * revive.work) / def.revive.work)}%` : null;
        drones = rev ?? `${bay.loads}/${def.drones} ${Math.ceil(bay.pool)}HP`;
      } else if (def.kind === 'sentinels' || def.kind === 'hunters') {
        // Drones left, OFF while their key keeps them in, and a hunter bay's magazines.
        const off = !b.autoEnabled[(WEAPONS[def.gun].autoGroup ?? 1) - 1];
        const more = off ? ' OFF' : def.kind === 'hunters' ? ` ${bay.magazines}MAG` : '';
        drones = `${bay.loads}/${def.drones}${more}`;
      }
      if (drones !== null) rows.push({ name: ' drones', value: drones, health: null, section, of, alone: label });
    };
    // A deck bay is named by its number and what's in it ("D1 Drones"), or "Deck bay 1" when empty.
    b.deck.forEach((bay, i) => {
      if (bay) moduleRows(bay, `D${i + 1} ${bay.def.short}`, 'Deck');
      else rows.push({ name: deckName(i), value: 'EMPTY', health: null, section: 'Deck' });
    });
    if (t && towed) {
      part('Trailer', fraction(t.frame), 'Trailer');
      part('Tr armor', fraction(t.armor), 'Trailer');
      for (const bay of t.bays) if (bay) moduleRows(bay, bay.def.short, 'Trailer');
    } else if (t) {
      rows.push({ name: 'Trailer', value: t.status === 'jettisoned' ? 'DROPPED' : 'LOST', health: null, section: 'Trailer' });
    }
    // Each name gives way to its value, so a long one can't run under the numbers.
    const fitted = fitReadout(rows, this.readoutRoom).map(([name, value]) => fitRow(name, value, charsIn(this.rw)));
    updateText(this.components, fitted.map((r) => r[0]).join('\n'));
    updateText(this.componentValues, fitted.map((r) => r[1]).join('\n'));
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
