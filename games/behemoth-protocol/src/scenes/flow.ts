import type Phaser from 'phaser';
import type { ChassisId } from '../content/chassis';
import type { CommendationId } from '../content/commendations';
import type { WeaponId } from '../content/weapons';
import { clearRun, saveRun } from '../save/runSave';
import { recordScore } from '../save/scores';
import { enterMapNode, newRun, summarizeRun, type RunState, type RunSummary } from '../sim/run';
import { reachable } from '../sim/sectorMap';
import { survivorRun, type Survivor } from '../sim/survivors';
import type { EndlessSummary } from './endless';
import { noteSectorReached, runAuthorized, runEarned } from './recordHooks';

/**
 * Scene-to-scene hand-off for a run: title → sector map → battle or depot → map … (SPEC §3).
 * `persist` is false for URL-parameter playtest runs, which never touch the run save.
 */
export interface RunContext {
  run: RunState;
  persist: boolean;
  /**
   * An endless run (No extraction, SPEC §3.2): one battle without end, never saved, so `persist` is
   * always false and the run save is never touched. `real`: started from the title, so the endless
   * best and the service record count it (`realFor`); false for a practice run.
   */
  endless?: { real: boolean };
}

/** A fresh run seed (render side, so Math.random is fine here). */
export function randomSeed(): number {
  return (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
}

/** Saves the run (when it's a real one) at a node boundary. */
export function checkpoint(ctx: RunContext): void {
  if (ctx.persist) saveRun(ctx.run);
}

/**
 * Rolls out into an endless run from the title (SPEC §3.2), straight into its battle: a hull on its
 * stock loadout, or a survivor as it was fitted, repaired and rearmed, under its own callsign
 * (`survivorRun`; the survivor stays on its list as it was). It is never saved: nothing here writes
 * or clears the run save, so a Directive run saved under way is left as it was. `real`: false for a
 * dev switch's sample survivor, whose run counts for nothing.
 */
export function startEndless(scene: Phaser.Scene, machine: ChassisId | Survivor, seed: number, real = true): void {
  const run = typeof machine === 'string' ? newRun(seed, machine) : survivorRun(machine, seed);
  const ctx: RunContext = { run: enterMapNode(run, reachable(run.map, null)[0]!), persist: false, endless: { real } };
  scene.scene.start('battle', ctx);
}

/** Permadeath: the run save goes with the reactor (SPEC §9). */
export function endRun(ctx: RunContext): void {
  if (ctx.persist) clearRun();
}

/** What the run summary scene shows (SPEC §5.1, §10). */
export interface SummaryData {
  summary: RunSummary;
  /** Texture key of the still frame of the blast (a destroyed run), if one was taken. */
  shot: string | null;
  /** The run's place on the score list (1-based); null or missing if it didn't make it, or it was a practice run. */
  rank?: number | null;
  /** What the run earned for the service record, in the order it did (`runEarned`); missing: nothing. */
  earned?: readonly CommendationId[];
  /** Weapons the run had authorized by field trial (`runAuthorized`); missing: none. */
  authorized?: readonly WeaponId[];
  endless?: undefined;
}

/** What the summary scene shows for an endless run (SPEC §3.2): its own layout, beside the Directive's. */
export interface EndlessSummaryData {
  endless: EndlessSummary;
  shot: string | null;
  earned?: readonly CommendationId[];
  /** Never: an endless run has no depots. */
  authorized?: undefined;
}

/** Puts a finished real run on the score list (practice runs never count). Returns its place, if it made the list. */
export function recordRun(ctx: RunContext, summary: RunSummary): number | null {
  return ctx.persist ? recordScore(summary) : null;
}

/**
 * Opens wherever the run picks up: the map, a battle, a depot, or an event; or, for a run over without a
 * death (the Directive complete or failed), the run summary, which ends the run. The node's sector is
 * reached, for the service record (the run's end was told to it at the extraction line).
 */
export function enterNode(scene: Phaser.Scene, ctx: RunContext): void {
  const next = ctx.run.next;
  if (next === 'won' || next === 'failed') {
    endRun(ctx);
    const summary = summarizeRun(ctx.run);
    showSummary(scene, { summary, shot: null, rank: recordRun(ctx, summary), earned: runEarned(ctx), authorized: runAuthorized(ctx) });
    return;
  }
  noteSectorReached(ctx);
  scene.scene.start(next === 'battle' || next === 'depot' || next === 'event' ? next : 'map', ctx);
}

export function showSummary(scene: Phaser.Scene, data: SummaryData | EndlessSummaryData): void {
  scene.scene.start('summary', data);
}
