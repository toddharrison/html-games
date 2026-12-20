import { CHASSIS, type ChassisId } from '../content/chassis';
import { DEFAULT_BOT_STYLE } from '../content/botStyles';
import { botCommand } from '../input/demoBot';
import { endlessDistance, endlessScore, endlessWorldOptions, type EndlessScore } from '../sim/endless';
import { SIM_DT } from '../sim/loop';
import { createWorld, stepWorld } from '../sim/world';
import { PURSUIT_BENCH } from './bench';

/**
 * The endless bench (`npm run bench -- --endless`, scripts/bench.mjs): the autopilot drives No
 * extraction runs (SPEC §3.2, `sim/endless.ts`) in the bare sim until the reactor goes up, to say how
 * far each hull gets and what its score is made of. Each run is a real one: the hull's stock
 * loadout, the biome and condition its seed draws, on the real battlefield. Pure: no Phaser, no DOM.
 */

export interface EndlessBenchOptions {
  /** Runs to play, each on its own seed (its own biome and condition). */
  count: number;
  /** Seconds of battle each, at most: a run still going then is stopped and counted under `cap`. */
  seconds: number;
  /** The hull played. */
  hull: ChassisId;
  /** The supply line every run starts at (0: a real run's start). */
  line: number;
}

/** What ended a run: the reactor with the drive still working, the reactor after the drive gave out (the last stand), or the bench's cap. */
export type EndlessEnd = 'reactor' | 'drive' | 'cap';

export interface EndlessBenchRow {
  seed: number;
  ended: EndlessEnd;
  seconds: number;
  /** Supply lines crossed (not counting a start line). */
  lines: number;
  kills: number;
  /** Salvage banked in the run (`BattleStats.salvage`). */
  salvage: number;
  blastKills: number;
  /** The run's score, in metres: its distance (a start line's included), its salvage's worth, its blast kills' worth, and their sum. */
  score: EndlessScore;
}

/** The real battlefield (the run bench's `RUN_FIELD`), and the default cap: an hour of battle a run, past where the bot has taken a stock hull (a run that reaches it is counted under `cap`). */
export const ENDLESS_BENCH = { field: PURSUIT_BENCH.field, seconds: 3600 };

const DEFAULTS: EndlessBenchOptions = { count: 6, seconds: ENDLESS_BENCH.seconds, hull: 'class2', line: 0 };

export function runEndlessBench(opts: Partial<EndlessBenchOptions> = {}): EndlessBenchRow[] {
  const o = { ...DEFAULTS, ...opts };
  const rows: EndlessBenchRow[] = [];
  for (let i = 0; i < o.count; i++) {
    // The battle bench's seeds, so run `i` is the same ground for every hull.
    const seed = 7919 * (i + 1);
    const w = createWorld(endlessWorldOptions(seed, o.hull, ENDLESS_BENCH.field.frameWidth, ENDLESS_BENCH.field.fieldRows, { startLine: o.line }));
    let steps = 0;
    while (steps * SIM_DT < o.seconds && !w.behemoth.destroyed) {
      stepWorld(w, botCommand(w, DEFAULT_BOT_STYLE));
      w.events.length = 0;
      steps++;
    }
    const b = w.behemoth;
    rows.push({
      seed,
      ended: !b.destroyed ? 'cap' : b.immobilized ? 'drive' : 'reactor',
      seconds: steps * SIM_DT,
      lines: w.endless!.line - w.endless!.startLine,
      kills: w.stats.kills,
      salvage: w.stats.salvage,
      blastKills: w.stats.blastKills,
      score: endlessScore({ distance: endlessDistance(w), salvage: w.stats.salvage, blastKills: w.stats.blastKills }),
    });
  }
  return rows;
}

/** Every hull, in the Hull row's order, over the same seeds (`opts` but the hull, for each). */
export function runEndlessBenchAll(opts: Partial<Omit<EndlessBenchOptions, 'hull'>> = {}): { hull: ChassisId; rows: EndlessBenchRow[] }[] {
  return (Object.keys(CHASSIS) as ChassisId[]).map((hull) => ({ hull, rows: runEndlessBench({ ...opts, hull }) }));
}

/**
 * A line a hull, in the order given: runs; the mean and the best distance (m); means a run of the
 * lines crossed, the kills, the salvage banked, and the final blast's kills; the mean score's parts in
 * metres (the distance is the first column again, so only the salvage's and the blast's are repeated)
 * and the mean and best score; the mean score's shares (whole percent: distance, salvage, blast); then
 * how many runs ended each way (`EndlessEnd`).
 */
export function endlessReport(all: readonly { hull: ChassisId; rows: readonly EndlessBenchRow[] }[]): string {
  const pad = (v: string | number, n: number) => String(v).padEnd(n);
  const lines = [
    `${pad('hull', 13)}${pad('runs', 6)}${pad('dist', 7)}${pad('best', 7)}${pad('lines', 7)}${pad('kills', 7)}${pad('salvage', 9)}${pad('blast', 7)}${pad('salvage m', 11)}${pad('blast m', 9)}${pad('score', 7)}${pad('best', 7)}${pad('dist %', 8)}${pad('salv %', 8)}${pad('blast %', 9)}${pad('reactor', 9)}${pad('drive', 7)}cap`,
  ];
  for (const { hull, rows } of all) {
    const mean = (f: (r: EndlessBenchRow) => number) => rows.reduce((t, r) => t + f(r), 0) / Math.max(1, rows.length);
    const best = (f: (r: EndlessBenchRow) => number) => Math.max(0, ...rows.map(f));
    const n = (e: EndlessEnd) => rows.filter((r) => r.ended === e).length;
    const total = mean((r) => r.score.total);
    const share = (f: (r: EndlessBenchRow) => number) => Math.round((100 * mean(f)) / Math.max(1, total));
    lines.push(
      `${pad(CHASSIS[hull].name, 13)}${pad(rows.length, 6)}${pad(Math.round(mean((r) => r.score.distance)), 7)}${pad(best((r) => r.score.distance), 7)}${pad(mean((r) => r.lines).toFixed(1), 7)}${pad(mean((r) => r.kills).toFixed(1), 7)}${pad(mean((r) => r.salvage).toFixed(1), 9)}${pad(mean((r) => r.blastKills).toFixed(1), 7)}${pad(Math.round(mean((r) => r.score.salvage)), 11)}${pad(Math.round(mean((r) => r.score.blast)), 9)}${pad(Math.round(total), 7)}${pad(best((r) => r.score.total), 7)}${pad(share((r) => r.score.distance), 8)}${pad(share((r) => r.score.salvage), 8)}${pad(share((r) => r.score.blast), 9)}${pad(n('reactor'), 9)}${pad(n('drive'), 7)}${n('cap')}`,
    );
  }
  return lines.join('\n');
}
