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
import { completeBattle, directiveFor, enterMapNode, leaveDepot, newRun, summarizeRun, unusedActionsWorth, type RunState, type RunSummary } from '../sim/run';
import { objectiveNode } from '../sim/sectorMap';
import { isCommandPost } from '../sim/objective';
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
/** Where it went: depot actions by kind (an install net of the part it replaces sells back for), actions bought, and events' costs and losses. */
export type Spend = 'repairs' | 'rearming' | 'guns' | 'kit' | 'upgrades' | 'actions' | 'events';
export const SPENDS: readonly Spend[] = ['repairs', 'rearming', 'guns', 'kit', 'upgrades', 'actions', 'events'];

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
  buyAction: 'actions',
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
    'are grades and mods; actions: actions bought at depots; events, an option\'s cost and an outcome\'s loss. A run lost in',
    'battle banks nothing from it.',
  );
  const stuck = results.filter((r) => r.end === 'stuck');
  if (stuck.length > 0) lines.push('', `Stuck:${stuck.map((r) => `${CHASSIS[r.hull].name} ${r.style} seed ${r.seed}: ${r.stuck}`).join('; ')}`);
  return lines.join('\n');
}

/** A Decapitation objective's command post in one battle of `benchPost`: what became of it, and when. */
export interface PostResult {
  seed: number;
  hull: ChassisId;
  post: 'mobile' | 'static';
  /** Destroyed; got away over the extraction line; left behind; or still standing when the battle ended (the hull destroyed, or cut off). */
  fate: 'killed' | 'escaped' | 'bypassed' | 'standing';
  /** How the battle ended for the hull. */
  end: 'extracted' | 'destroyed' | 'cutoff';
  /** Sim seconds the mobile post pulled out, and the post died; null if it never did. */
  pulled: number | null;
  killed: number | null;
}

/**
 * The command post bench (`npm run bench -- --posts N`, scripts/bench.mjs; SPEC §7.9): a Decapitation
 * run of seed `seed` on Normal, straight into its first sector's objective battle with the hull's own
 * loadout, fought by the bot of `style` with the post forced `post` (mobile or static), so the two are
 * the same battle but for the post. Pure.
 */
export function benchPost(o: { seed: number; hull: ChassisId; style: BotStyleId; post: 'mobile' | 'static'; cap: number }): PostResult {
  const fresh = newRun(o.seed, o.hull, [], {}, [], NO_UPGRADES, 'decapitation', RUN_BENCH_DEFAULTS.difficulty, RUN_BENCH_DEFAULTS.sectors);
  const at = { sector: 0, node: objectiveNode(fresh.map, 0)!.id };
  const run: RunState = { ...fresh, at, path: [at], next: 'battle' };
  const w = createWorld(battleWorldOptions(run, RUN_FIELD.frameWidth, RUN_FIELD.fieldRows, { post: o.post }));
  let pulled: number | null = null;
  let killed: number | null = null;
  while (w.time < o.cap && !w.behemoth.destroyed && w.extractedAt === null) {
    stepWorld(w, botCommand(w, o.style));
    for (const ev of w.events) {
      if (ev.type === 'postRunning' && ev.objective) pulled = w.time;
      if (ev.type === 'objective' && ev.what === 'destroyed' && isCommandPost(ev.enemy)) killed = w.time;
    }
    w.events.length = 0;
  }
  const c = w.objective.command;
  const fate = c?.state === 'destroyed' ? 'killed' : c?.state === 'lost' ? (c.mobile?.state === 'escaped' ? 'escaped' : 'bypassed') : 'standing';
  return { seed: o.seed, hull: o.hull, post: o.post, fate, end: w.behemoth.destroyed ? 'destroyed' : w.extractedAt !== null ? 'extracted' : 'cutoff', pulled, killed };
}

/**
 * The command post bench's table, a line a hull (in the Hull row's order): the mobile post's battles,
 * caught, escaped, bypassed, still standing at the battle's end, the hull destroyed, the catch rate,
 * and the seconds from its pull-out to its death (mean, shortest, longest); then the static post's
 * kills and the hull destroyed, over the same battles.
 */
export function postReport(results: readonly PostResult[]): string {
  const pad = (v: string | number, n: number) => String(v).padEnd(n);
  const lines = [
    'The mobile command post against the static one, the same battles (counts; chase: seconds from pull-out to kill):',
    `${pad('hull', 13)}${pad('battles', 9)}| ${pad('caught', 8)}${pad('escaped', 9)}${pad('bypassed', 10)}${pad('standing', 10)}${pad('hull lost', 11)}${pad('caught %', 10)}${pad('chase s', 9)}${pad('range', 10)}| ${pad('static killed', 15)}${pad('hull lost', 11)}killed %`,
  ];
  for (const hull of Object.keys(CHASSIS) as ChassisId[]) {
    const mobile = results.filter((r) => r.hull === hull && r.post === 'mobile');
    const fixed = results.filter((r) => r.hull === hull && r.post === 'static');
    if (mobile.length + fixed.length === 0) continue;
    const n = (rs: readonly PostResult[], f: (r: PostResult) => boolean) => rs.filter(f).length;
    const chases = mobile.filter((r) => r.pulled !== null && r.killed !== null).map((r) => r.killed! - r.pulled!);
    const pct = (k: number, of: number) => (of > 0 ? `${Math.round((100 * k) / of)}%` : '-');
    const caught = n(mobile, (r) => r.fate === 'killed');
    const killed = n(fixed, (r) => r.fate === 'killed');
    lines.push(
      `${pad(CHASSIS[hull].name, 13)}${pad(mobile.length, 9)}| ${pad(caught, 8)}${pad(n(mobile, (r) => r.fate === 'escaped'), 9)}${pad(n(mobile, (r) => r.fate === 'bypassed'), 10)}${pad(n(mobile, (r) => r.fate === 'standing'), 10)}${pad(n(mobile, (r) => r.end === 'destroyed'), 11)}${pad(pct(caught, mobile.length), 10)}${pad(chases.length > 0 ? (chases.reduce((t, s) => t + s, 0) / chases.length).toFixed(1) : '-', 9)}${pad(chases.length > 0 ? `${Math.min(...chases).toFixed(0)}-${Math.max(...chases).toFixed(0)}` : '-', 10)}| ${pad(killed, 15)}${pad(n(fixed, (r) => r.end === 'destroyed'), 11)}${pct(killed, fixed.length)}`,
    );
  }
  lines.push(
    '',
    "Each seed's Decapitation run on Normal, straight into its first objective battle, the hull's own loadout, fought twice: the post",
    'mobile, then static. standing: the battle ended (the hull destroyed, or cut off) with the post still there. A post killed after',
    'the hull was lost counts as caught only if it died first.',
  );
  return lines.join('\n');
}
