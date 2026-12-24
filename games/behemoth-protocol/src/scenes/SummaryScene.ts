import Phaser from 'phaser';
import { RESOLUTION } from '../config';
import { BIOMES } from '../content/biomes';
import { CALLSIGNS } from '../content/callsigns';
import { COMMENDATIONS } from '../content/commendations';
import { DIFFICULTIES } from '../content/difficulties';
import { CHASSIS } from '../content/chassis';
import { conditionName } from '../content/conditions';
import { DIRECTIVES, NO_EXTRACTION } from '../content/directives';
import { ENEMIES } from '../content/enemies';
import { charsIn, fitText } from '../render/text/textLayout';
import { below, updateText, uiRow, uiText, type TextStyle } from '../render/text/uiText';
import { hex, PAL } from '../render/palette';
import { announceLines, trialLines } from '../sim/record';
import { ENDLESS } from '../content/tuning';
import { clock, type RunSummary } from '../sim/run';
import { runScore } from '../sim/scores';
import { grouped, type EndlessSummary } from './endless';
import type { EndlessSummaryData, SummaryData } from './flow';
import { fitCamera } from './screen';
import { keyLabel } from '../input/gamepad';
import { padMenu } from '../input/padMenu';
import { BotPace, botLine, botLog } from '../input/botSwitch';

/**
 * The run summary (SPEC §5.1, §10): how the run ended (the Directive complete or failed, or the
 * reactor gone), each sector's objective, the run's totals, for a destroyed run, the final blast
 * with a still frame of the moment, and the commendations the run earned for the service record
 * (SPEC §9.1). The run save is already gone; Enter returns to the title. An endless run (SPEC §3.2)
 * has a layout of its own beside it: the hull and how far it got, the score's parts, the endless best.
 */
export class SummaryScene extends Phaser.Scene {
  private summaryData!: SummaryData | EndlessSummaryData;
  /** The key hint at the foot; while a playtest bot drives (dev, `input/botSwitch.ts`), that it's going on to the title. */
  private hint: Phaser.GameObjects.BitmapText | null = null;
  private botPace = new BotPace();

  constructor() {
    super('summary');
  }

  init(data: SummaryData | EndlessSummaryData): void {
    this.summaryData = data;
    this.hint = null;
    this.botPace = new BotPace();
  }

  override update(_time: number, deltaMs: number): void {
    // The bot can be handed the controls, or lose them, at any moment (the dev console).
    if (this.hint) updateText(this.hint, hintText());
    // A pause on the summary, then on to the title as the player's key goes.
    if (this.botPace.due(deltaMs / 1000)) {
      const data = this.summaryData;
      if (data.endless) {
        const e = data.endless;
        botLog('summary', `endless, ${e.distance} m, ${e.lines} supply ${e.lines === 1 ? 'line' : 'lines'}, ${e.kills} kills, score ${e.score.total}${e.best.beaten ? ', a new best' : ''}`);
      } else {
        const s = data.summary;
        botLog('summary', `${s.outcome}, ${s.battles} ${s.battles === 1 ? 'battle' : 'battles'} won, sector ${s.reached} of ${s.sectors}, ${s.kills} kills, ${s.earned} salvage earned`);
      }
      this.scene.start('title');
    }
  }

  create(): void {
    fitCamera(this);
    const { width, height } = RESOLUTION;
    const data = this.summaryData;
    this.add.rectangle(0, 0, width, height, hex(PAL.hudBg)).setOrigin(0, 0);
    const cx = width / 2;
    const pad = 16;
    const centered: TextStyle = { align: 'center', width: width - 2 * pad };

    // The verdict, and who it was.
    const [head, color] = data.endless ? (['Reactor detonated', PAL.bad] as const) : headline(data.summary);
    const callsign = data.endless ? data.endless.callsign : data.summary.callsign;
    let y = below(this.text(cx, 12, head, color, { ...centered, scale: 3 }), 5);
    y = below(this.text(cx, y, data.endless ? `${callsign} is lost ${grouped(data.endless.distance)} m out` : verdict(data.summary), PAL.hudText, centered), 3);
    const note = CALLSIGNS.find((c) => c.name === callsign)?.note;
    if (note) y = below(this.text(cx, y, `${callsign}: ${note}`, PAL.hudDim, centered), 3);
    const rule = Math.max(60, y + 2);
    this.add.rectangle(cx - 90, rule, 180, 1, hex(PAL.hudLine)).setOrigin(0, 0);

    const shot = data.shot && this.textures.exists(data.shot) ? data.shot : null;
    const cols = shot ? 3 : 2;
    const colW = Math.floor((width - pad * (cols + 1)) / cols);
    const colX = (i: number) => pad + i * (colW + pad);
    const top = rule + 10;
    const lx = colX(0);
    const mx = colX(1);
    const [leftEnd, midEnd] = data.endless ? this.endlessColumns(data.endless, lx, mx, top, colW) : this.runColumns(data, lx, mx, top, colW);

    // The commendations the run earned, and the weapons it had authorized, under whichever of the two columns ends higher. Each is its
    // name over what it opened (or its deed); those that don't fit above the hint are counted.
    const earned = [...(data.earned ?? []).map((id) => [COMMENDATIONS[id].name, announceLines(id)[1]] as const), ...(data.authorized ?? []).map((id) => trialLines(id))];
    if (earned.length > 0) {
      const [x, end] = midEnd <= leftEnd ? [mx, midEnd] : [lx, leftEnd];
      const foot = height - 18;
      y = end + 6;
      // Field trials passed are listed under them, or alone.
      this.text(x, y, data.earned?.length ? 'Commendations' : 'Field trials', PAL.glow, { width: colW, lines: 1 });
      y += 11;
      for (let i = 0; i < earned.length; i++) {
        const [name, opened] = earned[i]!;
        const tall = (1 + fitText(opened, charsIn(colW - 8), 2).length) * 7 + 4;
        const more = i < earned.length - 1 ? 9 : 0;
        if (y + tall + more > foot) {
          this.text(x, y, `+${earned.length - i} more: see the Service record`, PAL.hudDim, { width: colW, lines: 1 });
          break;
        }
        y = below(this.text(x, y, name, PAL.amber, { width: colW, lines: 1 }), 0);
        y = below(this.text(x + 8, y, opened, PAL.hudText, { width: colW - 8, lines: 2 }), 4);
      }
    }

    // The moment the reactor went, framed like a recon still.
    if (shot) {
      const rx = colX(2);
      const img = this.add.image(rx, top, shot).setOrigin(0, 0);
      const maxH = height - top - 28;
      const k = Math.min(colW / img.width, maxH / img.height);
      img.setDisplaySize(Math.floor(img.width * k), Math.floor(img.height * k));
      const g = this.add.graphics();
      g.lineStyle(1, hex(PAL.hudLine), 1).strokeRect(rx - 1.5, top - 1.5, img.displayWidth + 3, img.displayHeight + 3);
      const caption = data.endless ? `Detonation at ${grouped(data.endless.distance)} m` : `Detonation, sector ${data.summary.reached}`;
      this.text(rx, top + img.displayHeight + 4, caption, PAL.hudDim, { width: colW, lines: 1 });
    }

    this.hint = this.text(cx, height - 14, hintText(), PAL.hudText, { align: 'center' });
    const kb = this.input.keyboard!;
    const leave = () => this.scene.start('title');
    kb.once('keydown-ENTER', leave);
    kb.once('keydown-SPACE', leave);
    kb.once('keydown-ESC', leave);
    // The hint follows the device in use (and a bot at the controls) in `update`.
    padMenu(this, { a: leave, b: leave, start: leave });
  }

  /** Text fitted to its box (render/text/uiText.ts): with a `width` it wraps, and what's under it moves down. */
  private text(x: number, y: number, str: string, color: string = PAL.hudText, style: TextStyle = {}): Phaser.GameObjects.BitmapText {
    return uiText(this, x, y, str, { color, ...style });
  }

  /** A label at the left of a column and its value at the right, on one line; the y of the line under it. */
  private row(x: number, y: number, w: number, label: string, value: string, c: string = PAL.hudText): number {
    uiRow(this, x, y, w, label, value, c);
    return y + 9;
  }

  /** A Directive run's two columns: the Directive and each sector's objective; the totals and the final blast. Where each ends. */
  private runColumns(data: SummaryData, lx: number, mx: number, top: number, colW: number): [number, number] {
    const s = data.summary;
    const def = DIRECTIVES[s.directive];
    let y = top;
    const row = (x: number, label: string, value: string, c?: string) => (y = this.row(x, y, colW, label, value, c));

    // The Directive and each sector's objective.
    row(lx, 'Directive', def.name, PAL.glow);
    y = below(this.text(lx, y, def.brief, PAL.hudDim, { width: colW }), 7);
    s.biomes.forEach((biome, i) => {
      const name = i === s.sectors - 1 ? def.final : def.objective;
      const taken = s.objectives[i];
      const here = i === s.reached - 1 && taken === undefined;
      let result: string;
      let rc: string;
      if (taken === true) [result, rc] = [`${name}: taken`, PAL.glow];
      else if (taken === false) [result, rc] = [`${name}: missed`, PAL.amber];
      else if (here) [result, rc] = s.outcome === 'destroyed' ? ['Lost in this sector', PAL.bad] : [`${name}: missed`, PAL.amber];
      else [result, rc] = ['Not reached', PAL.hudDim];
      y = below(this.text(lx, y, `Sector ${i + 1}  ${BIOMES[biome].name}`, i < s.reached ? PAL.hudText : PAL.hudDim, { width: colW }));
      y = below(this.text(lx + 8, y, result, rc, { width: colW - 8 }), 6);
    });
    const leftEnd = y;

    // The run's totals, and the final blast.
    y = top;
    row(mx, 'Sectors reached', `${s.reached} of ${s.sectors}`);
    row(mx, 'Battles won', String(s.battles));
    row(mx, 'Kills', String(s.kills));
    row(mx, 'Salvage earned', String(s.earned), PAL.amber);
    row(mx, 'Time in battle', clock(s.time));
    row(mx, 'Difficulty', DIFFICULTIES[s.difficulty].name);
    row(mx, 'Seed', String(s.seed), PAL.hudDim);
    y += 4;
    // The score list (on the title): this run's score and its place, if it made it.
    const rank = data.rank;
    row(mx, 'Score', runScore(s).toLocaleString('en-US'), PAL.glow);
    if (rank) row(mx, '', rank === 1 ? 'Best run yet' : `#${rank} on the list`, rank === 1 ? PAL.glowHot : PAL.amber);
    if (s.blast) y = this.blastRows(s.blast, mx, y, colW);
    return [leftEnd, y];
  }

  /**
   * An endless run's two columns (SPEC §3.2): the hull and how far it got; the score's three parts and
   * its total, the endless best (beaten, short of it, or not offered), and the final blast. Where each ends.
   */
  private endlessColumns(e: EndlessSummary, lx: number, mx: number, top: number, colW: number): [number, number] {
    let y = top;
    const row = (x: number, label: string, value: string, c?: string) => (y = this.row(x, y, colW, label, value, c));

    // The run: the hull, the ground, how far, how long.
    row(lx, 'Hull', CHASSIS[e.hull].name, PAL.glow);
    y = below(this.text(lx, y, NO_EXTRACTION.brief, PAL.hudDim, { width: colW }), 7);
    row(lx, 'Ground', BIOMES[e.biome].name);
    if (e.condition) row(lx, 'Weather', conditionName(e.condition, e.biome));
    row(lx, 'Distance', `${grouped(e.distance)} m`);
    row(lx, 'Supply lines', e.startLine > 0 ? `${e.lines}, from line ${e.startLine}` : String(e.lines));
    row(lx, 'Kills', grouped(e.kills));
    row(lx, 'Time in battle', clock(e.time));
    row(lx, 'Seed', String(e.seed), PAL.hudDim);
    const leftEnd = y;

    // The score, part by part, and the endless best.
    y = top;
    const sc = e.score;
    row(mx, 'Distance', `${grouped(sc.distance)} m`);
    row(mx, `Salvage ${grouped(e.salvage)} x ${ENDLESS.salvage}`, `${grouped(sc.salvage)} m`);
    row(mx, `Blast kills ${grouped(e.blast.kills)} x ${ENDLESS.blastKill}`, `${grouped(sc.blast)} m`);
    y += 4;
    row(mx, 'Score', grouped(sc.total), PAL.glow);
    const b = e.best;
    const old = b.previous ? grouped(b.previous.score) : 'none';
    if (!b.counted) {
      row(mx, 'Endless best', old, PAL.hudDim);
      row(mx, '', 'Practice run: not kept', PAL.hudDim);
    } else if (b.beaten) {
      row(mx, '', 'New endless best', PAL.glowHot);
      row(mx, 'Old best', old, PAL.hudDim);
    } else {
      row(mx, 'Endless best', old);
      row(mx, '', 'Not beaten', PAL.amber);
    }
    y = this.blastRows(e.blast, mx, y, colW);
    return [leftEnd, y];
  }

  /** The final blast's lines under a column's totals; the y under them. */
  private blastRows(b: NonNullable<RunSummary['blast']>, x: number, y: number, colW: number): number {
    y += 8;
    this.text(x, y, 'The final blast', PAL.bad, { width: colW, lines: 1 });
    y += 11;
    y = this.row(x, y, colW, 'Destroyed in it', String(b.kills), b.kills > 0 ? PAL.amber : PAL.hudText);
    y = this.row(x, y, colW, 'Biggest', b.best ? ENEMIES[b.best].name : 'Nothing');
    if (b.stand) y = this.row(x, y, colW, 'Last stand', `${Math.floor(b.stand.time)}s, ${b.stand.waves} ${b.stand.waves === 1 ? 'wave' : 'waves'}`);
    return y;
  }
}

/** The line at the foot: the key back to the title, or the bot at the controls going there. */
function hintText(): string {
  return botLine('On to the title') || `${keyLabel('Enter', 'A')} - title`;
}

function headline(s: RunSummary): [string, string] {
  switch (s.outcome) {
    case 'won':
      return ['Directive complete', PAL.glow];
    case 'failed':
      return ['Directive failed', PAL.amber];
    case 'destroyed':
      return ['Reactor detonated', PAL.bad];
  }
}

/** One line on how it ended, in the Directive's terms. */
function verdict(s: RunSummary): string {
  const def = DIRECTIVES[s.directive];
  switch (s.outcome) {
    case 'won':
      return `${s.callsign} carried out its orders: the ${def.final.toLowerCase()} is taken`;
    case 'failed':
      return `${s.callsign} survived, but the ${def.final.toLowerCase()} was not taken`;
    case 'destroyed':
      return `${s.callsign} is lost`;
  }
}
