import { BOT_STYLE_IDS, BOT_STYLES, type BotStyleId } from '../content/botStyles';
import { CHASSIS, type ChassisId } from '../content/chassis';
import type { DifficultyId } from '../content/difficulties';
import { SECTOR_MAP, TERRAIN_GEN } from '../content/tuning';
import { NO_UPGRADES } from '../content/upgrades';
import { botDepotStep, botEventChoice, botRoute } from '../input/botRun';
import { botCommand } from '../input/demoBot';
import { battleWorldOptions } from '../sim/battleSetup';
import { applyAction, quote, type DepotAction } from '../sim/depot';
import { chooseEventOption } from '../sim/mapEvents';
import type { DirectiveId } from '../content/directives';
import { completeBattle, directiveFor, enterMapNode, leaveDepot, newRun, summarizeRun, unusedActionsWorth, type RunSummary } from '../sim/run';
import { createWorld, stepWorld } from '../sim/world';
import { newTally, tallyReport, tallyStep, type BenchTally } from './bench';

/**
 * The run bench (`npm run bench -- --runs N`, scripts/run-bench.mjs): a bot plays whole runs in the
 * bare sim, with no browser, rendering, or sound, from a new run through the map, battles, depots,
 * and events to the run's end. It plays only through the game's own functions, as the page does:
 * `enterMapNode` for the route `botRoute` picks; `battleWorldOptions` + `createWorld` + `stepWorld`
 * with `botCommand` every step, and `completeBattle` on extraction; `applyAction` (priced by
 * `quote`) for each `botDepotStep`, and `leaveDepot` when it's done; `chooseEventOption` for
 * `botEventChoice`; `summarizeRun` at the end. It has no rule of its own but the battle cap. A run is
 * a function of its seed, hull, style, difficulty, length, and cap. Pure: no Phaser, no DOM.
 */

/**
 * A real battle's field at the default resolution (576×324): the sim's frame runs along the screen's
 * height, and its rows across the battlefield column, `battleLayout`'s 60% of the width in whole
 * tiles (21). config.ts reads the page's URL, so the numbers are repeated here (a test holds them to it).
 */
export const RUN_FIELD = { frameWidth: 324, fieldRows: Math.floor((576 * 0.6) / TERRAIN_GEN.tileSize) };

/**
 * What ended a run: the Directive complete or failed (it survived to the end); destroyed after the
 * drive gave out (the last stand) or with the drive still working; a battle past the cap; or the
 * game refusing what the bot chose (or the bot choosing nothing, or never leaving a depot): a bug
 * in the bot.
 */
export type RunEnd = 'won' | 'failed' | 'drive' | 'reactor' | 'cutoff' | 'stuck';

/** Where salvage came from: kills, structures, and extraction bonuses; objective target shares; events' finds; parts taken off (resale); actions handed back. */
export type Income = 'battles' | 'objectives' | 'events' | 'sold' | 'traded';
export const INCOMES: readonly Income[] = ['battles', 'objectives', 'events', 'sold', 'traded'];
/** Where it went: depot actions by kind (an install net of the part it replaces sells back for), and events' costs and losses. */
export type Spend = 'repairs' | 'rearming' | 'guns' | 'kit' | 'upgrades' | 'events';
export const SPENDS: readonly Spend[] = ['repairs', 'rearming', 'guns', 'kit', 'upgrades', 'events'];

/** The class of what each depot action costs (handing an action back only ever pays). */
export const SPEND_OF: Record<Exclude<DepotAction['kind'], 'trade'>, Spend> = {
  repair: 'repairs',
  repairArmor: 'repairs',
  rearm: 'rearming',
  rearmAll: 'rearming',
  install: 'guns',
  borrow: 'guns',
  returnLoan: 'guns',
  keepLoan: 'guns',
  remove: 'guns',
  bind: 'guns',
  shell: 'guns',
  installAddon: 'kit',
  removeAddon: 'kit',
  installModule: 'kit',
  removeModule: 'kit',
  installGrade: 'upgrades',
  mod: 'upgrades',
};

export interface RunBenchOptions {
  seed: number;
  hull: ChassisId;
  style: BotStyleId;
  difficulty: DifficultyId;
  /** The run's length in sectors. */
  sectors: number;
  /** Sim seconds a battle may run before the run is cut off. */
  cap: number;
  /** The run's Directive (missing: the seed's own, as a practice run's). */
  directive?: DirectiveId;
}

export const RUN_BENCH_DEFAULTS: Omit<RunBenchOptions, 'seed' | 'hull' | 'style'> = { difficulty: 'normal', sectors: SECTOR_MAP.sectors, cap: 900 };

/** The most depot steps in one visit before the bot counts as stuck (free steps take no action). */
const MAX_DEPOT_STEPS = 200;

export interface RunResult extends RunBenchOptions {
  end: RunEnd;
  summary: RunSummary;
  income: Record<Income, number>;
  spent: Record<Spend, number>;
  /** Salvage in hand at the end, and the least it ever was. */
  left: number;
  lowest: number;
  /** Every depot action applied, in order, with its quoted price (negative: it paid out). */
  actions: { kind: DepotAction['kind']; salvage: number }[];
  /** What the game refused, when the run ended `stuck`. */
  stuck?: string;
  /** What the sappers and the guards came to, each battle fought (won, lost, or cut off), in order. */
  tallies: BenchTally[];
}

/** One whole run by the bot, from a new run (the hull's own loadout, the seed's Directive) to its end. */
export function benchRun(opts: Pick<RunBenchOptions, 'seed' | 'hull' | 'style'> & Partial<RunBenchOptions>): RunResult {
  const o = { ...RUN_BENCH_DEFAULTS, ...opts };
  let run = newRun(o.seed, o.hull, [], {}, [], NO_UPGRADES, o.directive ?? directiveFor(o.seed), o.difficulty, o.sectors);
  const income = Object.fromEntries(INCOMES.map((k) => [k, 0])) as Record<Income, number>;
  const spent = Object.fromEntries(SPENDS.map((k) => [k, 0])) as Record<Spend, number>;
  const actions: RunResult['actions'] = [];
  const tallies: BenchTally[] = [];
  let lowest = run.salvage;
  const done = (end: RunEnd, summary: RunSummary, stuck?: string): RunResult => ({
    ...o,
    end,
    summary,
    income,
    spent,
    left: run.salvage,
    lowest,
    actions,
    ...(stuck ? { stuck } : {}),
    tallies,
  });

  for (;;) {
    switch (run.next) {
      case 'won':
      case 'failed':
        return done(run.next, summarizeRun(run));
      case 'map': {
        const route = botRoute(run, o.style);
        const next = route && enterMapNode(run, route.pos);
        if (!next || next === run) return done('stuck', summarizeRun(run), route ? `route to ${route.pos.sector}/${route.pos.node}` : 'no route');
        run = next;
        break;
      }
      case 'event': {
        const choice = botEventChoice(run, o.style);
        const next = choice && chooseEventOption(run, choice.option);
        if (!next || next === run) return done('stuck', summarizeRun(run), choice ? `event option ${choice.option}` : 'no event choice');
        // An option's cost and an outcome's find or loss, net.
        const delta = next.salvage - run.salvage;
        if (delta > 0) income.events += delta;
        else spent.events -= delta;
        run = next;
        lowest = Math.min(lowest, run.salvage);
        break;
      }
      case 'depot': {
        for (let n = 0; ; n++) {
          const choice = botDepotStep(run, o.style);
          if (!choice) {
            income.traded += unusedActionsWorth(run);
            run = leaveDepot(run);
            break;
          }
          const a = choice.action;
          const q = quote(run, a);
          if (!q.ok || n >= MAX_DEPOT_STEPS) return done('stuck', summarizeRun(run), `depot ${a.kind}: ${q.ok ? 'never left' : q.reason}`);
          actions.push({ kind: a.kind, salvage: q.salvage });
          if (a.kind === 'trade') income.traded -= q.salvage;
          else if (q.salvage > 0) spent[SPEND_OF[a.kind]] += q.salvage;
          else income.sold -= q.salvage;
          run = applyAction(run, a);
          lowest = Math.min(lowest, run.salvage);
        }
        break;
      }
      case 'battle': {
        const w = createWorld(battleWorldOptions(run, RUN_FIELD.frameWidth, RUN_FIELD.fieldRows));
        const tally = newTally();
        tallies.push(tally);
        while (w.time < o.cap && !w.behemoth.destroyed && w.extractedAt === null) {
          stepWorld(w, botCommand(w, o.style));
          tallyStep(w, tally);
          w.events.length = 0;
        }
        if (w.behemoth.destroyed) {
          const stand = w.lastStand ? { time: w.lastStand.time, wave: w.lastStand.wave } : null;
          return done(stand ? 'drive' : 'reactor', summarizeRun(run, { stats: w.stats, time: w.time, stand }));
        }
        if (w.extractedAt === null) return done('cutoff', summarizeRun(run));
        const next = completeBattle(run, w);
        // Banked on extraction: kills, structures, and the bonus; the objective's shares apart.
        const share = next.lastBattle?.objective?.salvage ?? 0;
        income.objectives += share;
        income.battles += next.salvage - run.salvage - share;
        run = next;
        break;
      }
    }
  }
}

/** The runs a hull and style, styles in the Bot control's order and hulls in the Hull row's. */
function grouped(results: readonly RunResult[]) {
  return BOT_STYLE_IDS.flatMap((style) =>
    (Object.keys(CHASSIS) as ChassisId[]).map((hull) => ({ hull, style, rs: results.filter((r) => r.hull === hull && r.style === style) })),
  ).filter((g) => g.rs.length > 0);
}

/** The runs' tallies (`--tally`), a line a hull and style, means over every battle fought. */
export function runTallyReport(results: readonly RunResult[]): string {
  return tallyReport(grouped(results).map((g) => ({ name: `${CHASSIS[g.hull].name.padEnd(13)}${BOT_STYLES[g.style].name}`, tallies: g.rs.flatMap((r) => r.tallies) })));
}

/**
 * The run bench's tables, a line a hull and style (styles in the Bot control's order, hulls in the
 * Hull row's): how the runs ended, then where the salvage came from and went, means a run.
 */
export function runBenchReport(results: readonly RunResult[]): string {
  const pad = (v: string | number, n: number) => String(v).padEnd(n);
  const groups = grouped(results);
  const name = (g: (typeof groups)[number]) => `${pad(CHASSIS[g.hull].name, 13)}${pad(BOT_STYLES[g.style].name, 12)}`;
  const mean = (rs: readonly RunResult[], f: (r: RunResult) => number) => rs.reduce((t, r) => t + f(r), 0) / Math.max(1, rs.length);
  const total = (rec: Record<string, number>) => Object.values(rec).reduce((t, v) => t + v, 0);
  const lines = [
    'How the runs ended (counts), then battles won, sector reached, and kills (means a run):',
    `${pad('hull', 13)}${pad('style', 12)}${pad('runs', 6)}${pad('done', 6)}| ${pad('won', 5)}${pad('failed', 8)}${pad('drive', 7)}${pad('reactor', 9)}${pad('cutoff', 8)}${pad('stuck', 7)}| ${pad('battles', 9)}${pad('sector', 8)}kills`,
  ];
  for (const g of groups) {
    const n = (e: RunEnd) => g.rs.filter((r) => r.end === e).length;
    lines.push(
      `${name(g)}${pad(g.rs.length, 6)}${pad(n('won') + n('failed'), 6)}| ${pad(n('won'), 5)}${pad(n('failed'), 8)}${pad(n('drive'), 7)}${pad(n('reactor'), 9)}${pad(n('cutoff'), 8)}${pad(n('stuck'), 7)}| ${pad(mean(g.rs, (r) => r.summary.battles).toFixed(1), 9)}${pad(mean(g.rs, (r) => r.summary.reached).toFixed(1), 8)}${mean(g.rs, (r) => r.summary.kills).toFixed(0)}`,
    );
  }
  lines.push(
    '',
    'Salvage banked (means a run): earned, and from where | spent, and on what | left at the end:',
    `${pad('hull', 13)}${pad('style', 12)}${pad('earned', 8)}${INCOMES.map((k) => pad(k, k.length + 2)).join('')}| ${pad('spent', 7)}${SPENDS.map((k) => pad(k, k.length + 2)).join('')}| left`,
  );
  for (const g of groups) {
    const m = (f: (r: RunResult) => number) => Math.round(mean(g.rs, f));
    lines.push(
      `${name(g)}${pad(m((r) => total(r.income)), 8)}${INCOMES.map((k) => pad(m((r) => r.income[k]), k.length + 2)).join('')}| ${pad(m((r) => total(r.spent)), 7)}${SPENDS.map((k) => pad(m((r) => r.spent[k]), k.length + 2)).join('')}| ${m((r) => r.left)}`,
    );
  }
  lines.push(
    '',
    'done: lived to the run\'s end, won (the Directive complete) or failed. drive: destroyed in the last stand, the drive',
    'gone first. reactor: destroyed with the drive working. cutoff: a battle ran past the cap. stuck: the game refused the',
    'bot. battles: kills, structures, and extraction bonuses; objectives: target shares; sold: parts taken off; traded:',
    'actions handed back. guns and kit (add-ons, trailer modules) are net of what the part replaced sold back for; upgrades',
    'are grades and mods; events, an option\'s cost and an outcome\'s loss. A run lost in battle banks nothing from it.',
  );
  const stuck = results.filter((r) => r.end === 'stuck');
  if (stuck.length > 0) lines.push('', `Stuck:${stuck.map((r) => `${CHASSIS[r.hull].name} ${r.style} seed ${r.seed}: ${r.stuck}`).join('; ')}`);
  return lines.join('\n');
}
