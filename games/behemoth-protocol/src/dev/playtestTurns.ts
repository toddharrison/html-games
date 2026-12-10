/**
 * The autopilot playtest's hull turns (`npm run playtest`, scripts/playtest.mjs): each hull gets a
 * run in turn, in the order given (the Hull row's, `CHASSIS` order), round and round. A turn lasts
 * until its run ends or its even share of the playing time is up, whichever comes first; the next
 * turn starts then, with a full share of its own, so time a short run leaves goes to the turns
 * after it. With one hull, every turn is that hull's and runs to the end of the playtest.
 * Times are in any one unit (the script uses milliseconds on its own clock). Also the runs table
 * its closing summary ends with (`PlaytestRun`).
 */

import type { RunOutcome } from '../sim/run';
import { SPEND_OF, SPENDS, type RunEnd, type Spend } from './runBench';

export interface HullTurn {
  /** The turn's number, from 0 (a new run each). */
  n: number;
  hull: string;
  /** When the turn's share is up (never past the playtest's end). */
  end: number;
}

/**
 * The turn after `prev` (the first when null), starting at `now`: the next hull in order, with an even
 * share of the playing time from `begin` to `deadline`. Null once that time is up.
 */
export function nextTurn(hulls: readonly string[], prev: HullTurn | null, now: number, begin: number, deadline: number): HullTurn | null {
  if (now >= deadline) return null;
  const n = prev ? prev.n + 1 : 0;
  const share = (deadline - begin) / hulls.length;
  return { n, hull: hulls[n % hulls.length]!, end: Math.min(now + share, deadline) };
}

/** A turn is over when its run has ended or its share is up. */
export function turnOver(turn: HullTurn, now: number, runEnded: boolean): boolean {
  return runEnded || now >= turn.end;
}

/**
 * A run the playtest watched, in the run bench's terms (`dev/runBench.ts`) as far as the page tells
 * them: what the page's bot spent, read from its `[bot <style>] …` console lines (`readBotLine`), and
 * the run's figures from its summary line, or for a run cut short, from its save (`summarizeRun`).
 */
export interface PlaytestRun {
  hull: string;
  /** The run summary's outcome; null until its summary line (a run cut short never has one). */
  outcome: RunOutcome | null;
  /** Whether its last battle ended in the last stand (the drive gone first). */
  stand: boolean;
  battles: number;
  reached: number;
  sectors: number;
  kills: number;
  earned: number;
  /** Salvage spent, by the run bench's classes: each depot action's price, and events' costs and losses net of their finds. */
  spent: Record<Spend, number>;
}

export function newPlaytestRun(hull: string): PlaytestRun {
  return { hull, outcome: null, stand: false, battles: 0, reached: 0, sectors: 0, kills: 0, earned: 0, spent: Object.fromEntries(SPENDS.map((k) => [k, 0])) as Record<Spend, number> };
}

/**
 * Reads one browser console line into `run`: a depot action's price (`depot: <kind> … for N salvage,
 * …`; what pays out isn't spending), an event's salvage lines net (`event: … gave -30 salvage, …;`),
 * or the summary's figures (`summary: destroyed, 2 battles won, sector 1 of 3, 47 kills, 1210 salvage
 * earned`). Anything else, the bot's or not, is passed over.
 */
export function readBotLine(run: PlaytestRun, line: string): void {
  const depot = /^\[bot \w+\] depot: (\w+).*? for (-?\d+) salvage, \d+ actions?;/.exec(line);
  if (depot) {
    const kind = depot[1] as keyof typeof SPEND_OF;
    const salvage = Number(depot[2]);
    if (kind in SPEND_OF && salvage > 0) run.spent[SPEND_OF[kind]] += salvage;
    return;
  }
  const event = /^\[bot \w+\] event: .*? gave (.*); \d+ salvage left:/.exec(line);
  if (event) {
    const net = [...event[1]!.matchAll(/(?:^|, )([+-]\d+) salvage(?=, |$)/g)].reduce((t, m) => t + Number(m[1]), 0);
    if (net < 0) run.spent.events -= net;
    return;
  }
  const summary = /^\[bot \w+\] summary: (won|failed|destroyed), (\d+) battles? won, sector (\d+) of (\d+), (\d+) kills, (\d+) salvage earned/.exec(line);
  if (summary) {
    const [, outcome, battles, reached, sectors, kills, earned] = summary;
    Object.assign(run, { outcome, battles: Number(battles), reached: Number(reached), sectors: Number(sectors), kills: Number(kills), earned: Number(earned) });
  }
}

/** What ended a run: the run bench's causes as the page sees them (`RunEnd`), and `cut` for a run whose turn ran out first. */
export function runEnd(run: PlaytestRun): Exclude<RunEnd, 'cutoff' | 'stuck'> | 'cut' {
  if (run.outcome === null) return 'cut';
  if (run.outcome === 'destroyed') return run.stand ? 'drive' : 'reactor';
  return run.outcome;
}

/** The closing summary's runs table: a header, then a row a run in the order given, `name` naming each hull. */
export function runRows(runs: readonly PlaytestRun[], name: (hull: string) => string): string[][] {
  const total = (r: PlaytestRun) => SPENDS.reduce((t, k) => t + r.spent[k], 0);
  return [
    ['hull', 'ended', 'battles won', 'sector', 'kills', 'earned', 'spent', ...SPENDS],
    ...runs.map((r) => [name(r.hull), runEnd(r), r.battles, `${r.reached} of ${r.sectors}`, r.kills, r.earned, total(r), ...SPENDS.map((k) => r.spent[k])].map(String)),
  ];
}
