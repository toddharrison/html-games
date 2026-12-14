import { BIOMES } from '../content/biomes';
import { ARMOR_ARCS, CHASSIS, type ChassisId } from '../content/chassis';
import { DEFAULT_BOT_STYLE, type BotStyleId } from '../content/botStyles';
import { botCommand } from '../input/demoBot';
import { createDemoWorld, demoClip, demoLoadout, type DemoClip } from '../scenes/demo';
import { PURSUIT, TERRAIN_GEN } from '../content/tuning';
import { isRingMain, speedLimits, treadIntegrity, type BehemothState } from '../sim/behemoth';
import { SIM_DT } from '../sim/loop';
import { pursuitLead } from '../sim/monolith';
import { stepWorld } from '../sim/world';

/**
 * The autopilot bench (`npm run bench`, scripts/bench.mjs): plays battles with the autopilot in the
 * bare sim, with no browser, rendering, or sound, as fast as the CPU goes (a 90 s battle takes about
 * half a second). For tuning the autopilot and the battles it plays; use `npm run playtest` only to
 * see the real page. `runBench` plays one hull; `runBenchAll` plays every hull over the same battles,
 * for `benchAllReport` to compare. Pure: no Phaser, no DOM.
 *
 * With `mode: 'pursuit'` every battle is the clip's as a Pursuit (SPEC §4.4: the Monolith behind, its
 * command post ahead), fought on the real battlefield (`PURSUIT_BENCH.field`) for up to
 * `PURSUIT_BENCH.seconds`, and `pursuitReport` gives a line a hull.
 */

export interface BenchOptions {
  /** Battles to play: clip settings `first`, `first + 1`, … (biome, mode, approach, condition). */
  count: number;
  first: number;
  /** Seconds of battle each, at most (it stops sooner on extraction or destruction). */
  seconds: number;
  /** 'random': each clip's random attract-mode loadout; 'stock': the hull's starting loadout. */
  loadout: 'random' | 'stock';
  /** The hull played. */
  hull: ChassisId;
  /** The bot's play style. */
  style: BotStyleId;
  /** 'pursuit': every battle a Pursuit (`PURSUIT_BENCH`); null: each clip's own mode. */
  mode: 'pursuit' | null;
}

export interface BenchRow {
  clip: DemoClip;
  /** The main guns: every L gun, and the gun in each ring's main slot whatever its size (the Carrier's island). */
  guns: string;
  outcome: 'extracted' | 'destroyed' | 'running';
  seconds: number;
  /** Share of the way to the extraction line. */
  progress: number;
  treads: number;
  /** Share of armor left over every zone. */
  armor: number;
  kills: number;
  /** Steering reversals (left to right or back) a minute, and mean sideways speed. */
  reversals: number;
  sideways: number;
  /** A Pursuit's own measures; null in any other battle. */
  pursuit: PursuitStats | null;
}

/** What a Pursuit battle came to, its leads in seconds of the hull's cruise as it entered the battle (`PURSUIT.lead`'s and `ceiling`'s unit). */
export interface PursuitStats {
  /** The command post was destroyed (the Monolith with it). */
  post: boolean;
  /** The drive gave out at some point (with the Monolith alive the hull is then overrun, and destroyed). */
  immobilized: boolean;
  /** Seconds with the prow on the machine. */
  caught: number;
  /** The lowest lead from `PURSUIT_BENCH.settle` s in, while the Monolith lived (Infinity if it didn't then). */
  low: number;
  /** The lead summed over each step the Monolith lived, and those steps (for a mean over every battle's time). */
  leadSum: number;
  leadSteps: number;
}

const BENCH_DEFAULTS: BenchOptions = { count: 12, first: 0, seconds: 120, loadout: 'random', hull: 'class2', style: DEFAULT_BOT_STYLE, mode: null };

/** The attract mode's field: the default 576×324 screen, battlefield across the whole width. */
const FIELD = { frameWidth: 324, fieldRows: 36 };

/**
 * A Pursuit on the bench. `field`: the real battlefield at the default 576×324 screen (the run
 * bench's `RUN_FIELD`; 21 rows, 60% of the width), not the attract mode's 36, since the numbers are
 * for judging the mode. `seconds`: the default cap, long enough for a Dreadnought (5000 units at a
 * cruise of 25 is 200 s; carried at the Monolith's pace, 150) and for one that limps the last of the
 * way on a worn drive once the Monolith is gone (at 240, two in 24 were still going, 93% and 99% of
 * the way). `settle`: the lowest lead is taken from this far in, past the opening, where the lead
 * is 0.8 s on every hull.
 */
export const PURSUIT_BENCH = { field: { frameWidth: 324, fieldRows: Math.floor((576 * 0.6) / TERRAIN_GEN.tileSize) }, seconds: 300, settle: 10 };

export function runBench(opts: Partial<BenchOptions> = {}): BenchRow[] {
  const pursuit = opts.mode === 'pursuit';
  const o = { ...BENCH_DEFAULTS, ...(pursuit ? { seconds: PURSUIT_BENCH.seconds } : {}), ...opts };
  const field = pursuit ? PURSUIT_BENCH.field : FIELD;
  const rows: BenchRow[] = [];
  for (let i = o.first; i < o.first + o.count; i++) {
    const clip = demoClip(i, 7919 * (i + 1));
    // The hull played draws its own loadout from the clip's seed, whichever hull the attract mode gives the clip.
    const loadout = o.loadout === 'stock' ? { addons: [], bays: [], weapons: {} } : demoLoadout(clip.seed, o.hull);
    // A Pursuit is the clip's battle at its ordinary length (not a preview Breach's short strip).
    const played = { ...clip, ...(pursuit ? { mode: 'pursuit' as const, battleLength: undefined } : {}), loadout: { ...loadout, chassis: o.hull } };
    const w = createDemoWorld(played, field.frameWidth, field.fieldRows);
    const startX = w.behemoth.x;
    const cruise = speedLimits(w.behemoth).cruise;
    const p: PursuitStats | null = pursuit ? { post: false, immobilized: false, caught: 0, low: Infinity, leadSum: 0, leadSteps: 0 } : null;
    let last = 0;
    let reversals = 0;
    let sideways = 0;
    let steps = 0;
    while (steps * SIM_DT < o.seconds && !w.behemoth.destroyed && w.extractedAt === null) {
      const cmd = botCommand(w, o.style);
      if (cmd.steer !== 0 && last !== 0 && cmd.steer !== last) reversals++;
      if (cmd.steer !== 0) last = cmd.steer;
      stepWorld(w, cmd);
      w.events.length = 0;
      sideways += Math.abs(w.behemoth.vy);
      steps++;
      if (p) {
        const lead = pursuitLead(w);
        if (w.monolith?.caught) p.caught += SIM_DT;
        if (w.behemoth.immobilized) p.immobilized = true;
        if (lead !== null) {
          p.leadSum += lead / cruise;
          p.leadSteps++;
          if (steps * SIM_DT >= PURSUIT_BENCH.settle) p.low = Math.min(p.low, lead / cruise);
        }
      }
    }
    if (p) p.post = w.objective.command?.state === 'destroyed';
    const seconds = steps * SIM_DT;
    rows.push({
      clip: played,
      guns: w.behemoth.hardpoints.filter((h) => h.weapon && (h.slot.size === 'L' || isRingMain(h.slot))).map((h) => h.weapon!.short).join('+'),
      outcome: w.behemoth.destroyed ? 'destroyed' : w.extractedAt !== null ? 'extracted' : 'running',
      seconds,
      progress: Math.min(1, (w.behemoth.x - startX) / Math.max(1, w.exitX - startX)),
      treads: treadIntegrity(w.behemoth),
      armor: armorLeft(w.behemoth),
      kills: w.stats.kills,
      reversals: reversals / Math.max(1e-9, seconds / 60),
      sideways: sideways / Math.max(1, steps),
      pursuit: p,
    });
  }
  return rows;
}

/** Every hull, in the Hull row's order, over the same battles (`opts` but the hull, for each). */
export function runBenchAll(opts: Partial<Omit<BenchOptions, 'hull'>> = {}): { hull: ChassisId; rows: BenchRow[] }[] {
  return (Object.keys(CHASSIS) as ChassisId[]).map((hull) => ({ hull, rows: runBench({ ...opts, hull }) }));
}

function armorLeft(b: BehemothState): number {
  const hp = ARMOR_ARCS.reduce((t, arc) => t + b.armor[arc].hp, 0);
  const max = ARMOR_ARCS.reduce((t, arc) => t + b.armor[arc].max, 0);
  return max > 0 ? hp / max : 0;
}

/** The bench as a plain-text table, one battle a row, with means at the foot. */
export function benchReport(rows: readonly BenchRow[]): string {
  const pad = (v: string | number, n: number) => String(v).padEnd(n);
  const lines = [
    `${pad('#', 4)}${pad('biome', 11)}${pad('mode', 9)}${pad('guns', 22)}${pad('outcome', 11)}${pad('time', 7)}${pad('way', 6)}${pad('treads', 8)}${pad('armor', 7)}${pad('kills', 7)}${pad('rev/min', 9)}|vy|`,
  ];
  rows.forEach((r, i) => {
    lines.push(
      `${pad(i, 4)}${pad(BIOMES[r.clip.biome].name.split(' ')[0]!, 11)}${pad(r.clip.mode, 9)}${pad(r.guns.slice(0, 21), 22)}${pad(r.outcome, 11)}${pad(`${Math.round(r.seconds)}s`, 7)}${pad(`${Math.round(r.progress * 100)}%`, 6)}${pad(`${Math.round(r.treads * 100)}%`, 8)}${pad(`${Math.round(r.armor * 100)}%`, 7)}${pad(r.kills, 7)}${pad(r.reversals.toFixed(1), 9)}${r.sideways.toFixed(1)}`,
    );
  });
  const mean = (f: (r: BenchRow) => number) => rows.reduce((t, r) => t + f(r), 0) / Math.max(1, rows.length);
  const n = (o: BenchRow['outcome']) => rows.filter((r) => r.outcome === o).length;
  lines.push(
    '',
    `extracted ${n('extracted')}/${rows.length}, destroyed ${n('destroyed')}, still going ${n('running')}; mean way ${Math.round(mean((r) => r.progress) * 100)}%, treads ${Math.round(mean((r) => r.treads) * 100)}%, armor ${Math.round(mean((r) => r.armor) * 100)}%, kills ${mean((r) => r.kills).toFixed(1)}, rev/min ${mean((r) => r.reversals).toFixed(1)}, |vy| ${mean((r) => r.sideways).toFixed(1)}`,
  );
  return lines.join('\n');
}

/** Every hull's table under its name, then a line a hull comparing them over the same battles. */
export function benchAllReport(all: readonly { hull: ChassisId; rows: readonly BenchRow[] }[]): string {
  const pad = (v: string | number, n: number) => String(v).padEnd(n);
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const lines = all.flatMap(({ hull, rows }) => [`== ${CHASSIS[hull].name} ==`, benchReport(rows), '']);
  lines.push(`Hulls compared over the same ${all[0]?.rows.length ?? 0} battles:`);
  lines.push(`${pad('hull', 13)}${pad('extracted', 11)}${pad('destroyed', 11)}${pad('going', 7)}${pad('way', 6)}${pad('treads', 8)}${pad('armor', 7)}${pad('kills', 7)}${pad('rev/min', 9)}|vy|`);
  for (const { hull, rows } of all) {
    const mean = (f: (r: BenchRow) => number) => rows.reduce((t, r) => t + f(r), 0) / Math.max(1, rows.length);
    const n = (o: BenchRow['outcome']) => rows.filter((r) => r.outcome === o).length;
    lines.push(
      `${pad(CHASSIS[hull].name, 13)}${pad(`${n('extracted')}/${rows.length}`, 11)}${pad(n('destroyed'), 11)}${pad(n('running'), 7)}${pad(pct(mean((r) => r.progress)), 6)}${pad(pct(mean((r) => r.treads)), 8)}${pad(pct(mean((r) => r.armor)), 7)}${pad(mean((r) => r.kills).toFixed(1), 7)}${pad(mean((r) => r.reversals).toFixed(1), 9)}${mean((r) => r.sideways).toFixed(1)}`,
    );
  }
  return lines.join('\n');
}

/**
 * A Pursuit bench as a line a hull (`runBench` with `mode: 'pursuit'`), in the order given: battles;
 * how many had the post destroyed; extracted, destroyed, and still going at the cap; immobilized (the
 * drive gave out at some point, so with the Monolith alive the hull was then overrun: it is counted
 * under destroyed too); then means a battle of the seconds caught, the lowest lead (each battle's,
 * from `PURSUIT_BENCH.settle` s in), the lead over all the time the Monolith lived, treads, and armor.
 */
export function pursuitReport(all: readonly { hull: ChassisId; rows: readonly BenchRow[] }[]): string {
  const pad = (v: string | number, n: number) => String(v).padEnd(n);
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const lines = [
    `${pad('hull', 13)}${pad('battles', 9)}${pad('post', 6)}${pad('extracted', 11)}${pad('destroyed', 11)}${pad('going', 7)}${pad('immob', 7)}${pad('caught', 8)}${pad('low', 6)}${pad('lead', 6)}${pad('treads', 8)}armor`,
  ];
  for (const { hull, rows } of all) {
    const ps = rows.map((r) => r.pursuit!);
    const mean = (f: (r: BenchRow) => number) => rows.reduce((t, r) => t + f(r), 0) / Math.max(1, rows.length);
    const n = (o: BenchRow['outcome']) => rows.filter((r) => r.outcome === o).length;
    const lows = ps.filter((p) => p.low < Infinity);
    const low = lows.reduce((t, p) => t + p.low, 0) / Math.max(1, lows.length);
    const lead = ps.reduce((t, p) => t + p.leadSum, 0) / Math.max(1, ps.reduce((t, p) => t + p.leadSteps, 0));
    lines.push(
      `${pad(CHASSIS[hull].name, 13)}${pad(rows.length, 9)}${pad(ps.filter((p) => p.post).length, 6)}${pad(n('extracted'), 11)}${pad(n('destroyed'), 11)}${pad(n('running'), 7)}${pad(ps.filter((p) => p.immobilized).length, 7)}${pad(`${mean((r) => r.pursuit!.caught).toFixed(1)}s`, 8)}${pad(lows.length > 0 ? low.toFixed(1) : '-', 6)}${pad(lead.toFixed(1), 6)}${pad(pct(mean((r) => r.treads)), 8)}${pct(mean((r) => r.armor))}`,
    );
  }
  lines.push('', `Leads in seconds of the hull's cruise as it entered the battle (its entrance ends at a lead of ${PURSUIT.lead} s; its ceiling is ${PURSUIT.ceiling} s). low: each battle's lowest from ${PURSUIT_BENCH.settle} s in, the mean of those.`);
  return lines.join('\n');
}
