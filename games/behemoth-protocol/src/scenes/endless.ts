import type { BiomeId } from '../content/biomes';
import type { ChassisId } from '../content/chassis';
import type { ConditionId } from '../content/conditions';
import { DOCTRINES } from '../content/doctrines';
import { ENDLESS, SCALE } from '../content/tuning';
import { loadEndlessBest, offerEndlessBest, type EndlessBest } from '../save/endless';
import type { StorageLike } from '../save/store';
import { endlessDistance, endlessScore, type EndlessScore } from '../sim/endless';
import type { SimEvent } from '../sim/events';
import type { RunSummary } from '../sim/run';
import type { World } from '../sim/world';

/**
 * An endless run's words and its end (No extraction, SPEC §3.2): the banner at a supply line, the
 * death message's last line, and what the detonation sums up and offers to the endless best. No
 * Phaser, so tests can drive it.
 */

/** Metres, or a score, as the summary and the title write them (`5,818`). */
export const grouped = (n: number): string => n.toLocaleString('en-US');

/** The banner as a supply line is crossed: its number, what it gave, and the doctrine ahead. */
export function supplyLineCall(ev: Extract<SimEvent, { type: 'supplyLine' }>): string {
  const parts = ev.repaired === 1 ? 'part' : 'parts';
  const gave =
    ev.rearmed > 0 && ev.repaired > 0
      ? `Rearmed, ${ev.repaired} ${parts} repaired`
      : ev.rearmed > 0
        ? 'Rearmed, nothing to repair'
        : ev.repaired > 0
          ? `${ev.repaired} ${parts} repaired, racks already full`
          : 'Nothing needed';
  return `Supply line ${ev.line}\n${gave}\nAhead: ${DOCTRINES[ev.doctrine].name.toLowerCase()}`;
}

/** The death message's line on how far it got, in place of a run's battles won. */
export function endlessRunLine(w: World): string {
  const lines = w.endless ? w.endless.line - w.endless.startLine : 0;
  return `Run over at ${grouped(endlessDistance(w))} m, ${lines} supply ${lines === 1 ? 'line' : 'lines'} crossed`;
}

/** What the endless summary shows (SPEC §3.2 "The score", "The record"). */
export interface EndlessSummary {
  callsign: string;
  hull: ChassisId;
  biome: BiomeId;
  condition: ConditionId | null;
  seed: number;
  /** Whole metres from the run's start (a start line's distance included). */
  distance: number;
  /** The line the run started at, and the lines crossed in it. */
  startLine: number;
  lines: number;
  kills: number;
  /** Salvage banked in the run: what scores in the kills' place. */
  salvage: number;
  /** Seconds in battle. */
  time: number;
  /** The final blast, as a run summary has it. */
  blast: NonNullable<RunSummary['blast']>;
  score: EndlessScore;
  /**
   * The endless best: `counted` (the run was a real one at every moment: from the title, no bot, no
   * dev switch), so it was offered; `beaten`, it is the best now; `previous`, the best before it
   * (for a run that didn't count, the best as it stands, read and left alone).
   */
  best: { counted: boolean; beaten: boolean; previous: EndlessBest | null };
}

/**
 * The summary's score, part by part (SPEC §3.2), each as a label and its value in metres: the
 * distance, the salvage at a point's worth, and the blast kills at a kill's worth (each worth shown
 * in metres by `SCALE`, as the parts are).
 */
export function endlessScoreRows(e: EndlessSummary): [label: string, value: string][] {
  const sc = e.score;
  const worth = (units: number) => units / SCALE.unitsPerMetre;
  return [
    ['Distance', `${grouped(sc.distance)} m`],
    [`Salvage ${grouped(e.salvage)} x ${worth(ENDLESS.salvage)}`, `${grouped(sc.salvage)} m`],
    [`Blast kills ${grouped(e.blast.kills)} x ${worth(ENDLESS.blastKill)}`, `${grouped(sc.blast)} m`],
  ];
}

/**
 * An endless run's end at the detonation: summed up from the world, and, if it `counts`, offered to
 * the endless best (once: the caller keeps what this returns). Nothing else is written: no run save,
 * no top runs, which an endless run never touches.
 */
export function endEndless(run: { seed: number; callsign: string }, w: World, counts: boolean, storage?: StorageLike | null, date = new Date().toISOString().slice(0, 10)): EndlessSummary {
  const e = w.endless;
  const distance = endlessDistance(w);
  const score = endlessScore({ distance, salvage: w.stats.salvage, blastKills: w.stats.blastKills });
  const hull = w.behemoth.chassis.id;
  const best = counts
    ? { counted: true, ...offerEndlessBest({ score: score.total, distance, callsign: run.callsign, hull, seed: run.seed, date }, storage) }
    : { counted: false, beaten: false, previous: loadEndlessBest(storage) };
  const ls = w.lastStand;
  return {
    callsign: run.callsign,
    hull,
    biome: w.terrain.recipe.biome,
    condition: w.condition?.id ?? null,
    seed: run.seed,
    distance,
    startLine: e?.startLine ?? 0,
    lines: e ? e.line - e.startLine : 0,
    kills: w.stats.kills,
    salvage: w.stats.salvage,
    time: w.time,
    blast: { kills: w.stats.blastKills, best: w.stats.blastBest, stand: ls ? { time: ls.time, waves: ls.wave } : null },
    score,
    best,
  };
}
