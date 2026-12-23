import { battleLengthFromUrl, DEV_ENABLED, devSwitchesFromUrl, monolithFromUrl, survivorsFromUrl, trainFromUrl } from '../config';
import type { CommendationId } from '../content/commendations';
import type { DifficultyId } from '../content/difficulties';
import type { BattleModeId } from '../content/modes';
import type { RecordKind } from '../content/recognition';
import type { WeaponId } from '../content/weapons';
import { botDriving } from '../input/botSwitch';
import { applyDeed, authorizedInRun, earnedInRun, IDENTIFY_THREAT, type Deed } from '../sim/record';
import type { RunOutcome, RunState } from '../sim/run';
import { sampleSurvivors, survivorOf, type Survivor } from '../sim/survivors';
import type { TrialState } from '../sim/trials';
import { keepSurvivor, loadSurvivors } from '../save/survivors';
import type { World } from '../sim/world';
import type { RunContext } from './flow';
import { noteDeed, pageRecord } from './record';

/**
 * How a run tells the service record what happened (SPEC §9.1 "What counts"). Every deed goes through
 * `noteDeed` as it is made: nothing here keeps a copy of the record. No Phaser, so tests can drive it.
 *
 * A sighting counts in any battle but the title's preview (which makes no `BattleRecord`), at Normal
 * or harder (`IDENTIFIES`); in an endless run, once the ramp is at Normal's strength (`IDENTIFY_THREAT`).
 * Everything else counts only in a real run (`countsAsReal`, with `realFor` for the run's part in it).
 */

/** What a deed is done under, for whether it counts. */
export interface DeedSetting {
  /** The run is kept in the run save: false for a practice run, and for the title's preview. */
  persist: boolean;
  /** A playtest bot has the controls (`botDriving`). */
  bot: boolean;
  /** The dev switches: god mode, enemies frozen, nothing new arriving. */
  god: boolean;
  freeze: boolean;
  noSpawns: boolean;
  /** The URL changes what a battle asks of the player (`shapedByUrl`). */
  shaped: boolean;
}

/**
 * Whether the run itself is a real one, for `DeedSetting.persist`: a real endless run (from the
 * title, though never saved), or else a run kept in the run save.
 */
export function realFor(ctx: RunContext): boolean {
  return ctx.endless ? ctx.endless.real : ctx.persist;
}

/** A real run: one from the title, the player at the controls, no dev switch on and no battle reshaped by the URL. */
export function countsAsReal(s: DeedSetting): boolean {
  return s.persist && !s.bot && !s.god && !s.freeze && !s.noSpawns && !s.shaped;
}

/**
 * The page's URL changes what a battle asks without making a practice run: the extraction line's
 * distance (`?exit`), an Intercept's train (`?train`), or a Pursuit's Monolith (`?lead`, `?monolith`,
 * `?battery`, `?bays`, `?rocket`). A 10 m battle is a free win. `?speed` and the rest only change how a
 * battle runs, looks, or sounds, and count.
 */
const SHAPED_BY_URL = battleLengthFromUrl() !== null || trainFromUrl() !== undefined || monolithFromUrl() !== undefined;
/** The dev switches the URL turns on (they act only with the dev console on). */
const URL_SWITCHES = DEV_ENABLED ? devSwitchesFromUrl() : null;

/** Off the battle: the dev switches as the URL sets them. */
export function pageSetting(persist: boolean): DeedSetting {
  return { persist, bot: botDriving() !== null, god: !!URL_SWITCHES?.god, freeze: !!URL_SWITCHES?.freeze, noSpawns: !!URL_SWITCHES?.nospawns, shaped: SHAPED_BY_URL };
}

/** In battle: the dev switches as the world has them, set from the URL or the dev console. */
export function battleSetting(persist: boolean, w: World): DeedSetting {
  return { ...pageSetting(persist), god: !!w.behemoth.invulnerable, freeze: w.dev.frozen, noSpawns: w.encounter.off };
}

/** `?survivors=N`: the page's survivors are that many samples; null without it. */
const SAMPLE_SURVIVORS = survivorsFromUrl();

/**
 * The survivors this page offers for No extraction (SPEC §3.2 "Survivors"), the newest first: the
 * ones kept in the browser, or, with `?survivors=N`, that many samples in their place (`samples`),
 * with nothing stored read or written.
 */
export function pageSurvivors(): { list: Survivor[]; samples: boolean } {
  return SAMPLE_SURVIVORS === null ? { list: loadSurvivors(), samples: false } : { list: sampleSurvivors(SAMPLE_SURVIVORS), samples: true };
}

/** The run's end, for the record. */
function runEnded(run: RunState, outcome: RunOutcome): Deed {
  return { kind: 'runEnded', outcome, directive: run.directive, sectors: run.map.sectors.length, difficulty: run.difficulty };
}

/**
 * One battle's part in the record. Sightings are noted the moment they come. The battle's kills, its
 * win, and the run's end are noted once, when it ends (`extracted`, `detonated`), and only if every
 * moment of it counted: a bot's hand or a dev switch at any point, and none of them count. A battle
 * retried with R or left by closing the tab never ends, so it notes nothing but its sightings.
 *
 * An endless run's battle (`{ endless: true }`, SPEC §3.2) has no difficulty: a sighting identifies
 * only while the ramp (`World.threat`) is at Normal's opening strength or above (`IDENTIFY_THREAT`).
 * A kind seen only before that is identified the next time one comes into view after it. Its end is
 * the detonation: its kills, the blast, and a run finished; never a battle won or a Directive.
 */
export class BattleRecord {
  private readonly seed: number;
  /** The run's: what a sighting identifies at. */
  private readonly difficulty: DifficultyId;
  private readonly endless: boolean;
  /** Endless: how much of `World.sighted` has been looked at, and the kinds in it seen while the ramp was short. */
  private sightedRead = 0;
  private readonly seenShort = new Set<RecordKind>();
  /** Endless: the units already in view when the ramp reached Normal's strength (null until then); a unit not among them coming into view is a new sighting. */
  private before: Set<number> | null = null;
  /** Enemies destroyed this battle, by kind (the Monolith by its own event). */
  private readonly kills: Partial<Record<RecordKind, number>> = {};
  /** The battle's field trial (SPEC §9.2), as the world counts it; null without one. */
  private trial: TrialState | null = null;
  /** Kinds already told to the record; the trains met (by `TrainVehicle.train`). */
  private readonly told = new Set<RecordKind>();
  private readonly trains = new Set<number>();
  /** Commendations already called this battle. */
  private readonly called = new Set<CommendationId>();
  /** Every moment so far has counted. */
  private counts = true;
  private over = false;

  /** `seed` and `difficulty`: the run's (a real run's deeds are stamped with its seed). */
  constructor(seed: number, difficulty: DifficultyId, opts: { endless: true } | null = null) {
    this.seed = seed;
    this.difficulty = difficulty;
    this.endless = !!opts?.endless;
  }

  /**
   * Once a frame, before its events are cleared. `real`: this moment counts (`countsAsReal`);
   * `monolith`: a Pursuit's Monolith is in view. Notes the kinds come into view, tallies the kills
   * until the battle ends, and returns the commendations to call: earned by a sighting, or that the
   * battle's kills so far will earn when it ends.
   */
  frame(w: World, real: boolean, monolith: boolean): CommendationId[] {
    this.counts &&= real;
    this.trial = w.trial;
    const run = this.counts ? { run: this.seed } : null;
    const fresh: RecordKind[] = [];
    // An endless battle below Normal's strength identifies nothing, whatever comes into view.
    const short = this.endless && w.threat < IDENTIFY_THREAT;
    const tell = (kind: RecordKind) => {
      if (short || this.told.has(kind)) return;
      this.told.add(kind);
      fresh.push(kind);
    };
    if (this.endless) this.sightEndless(w, short, tell);
    else for (const kind of w.sighted) tell(kind);
    // A train met: every car it carries, in view or not.
    const train = w.train;
    if (train?.vehicles.some((v) => !this.trains.has(v.train))) {
      const inView = new Set(w.enemies.filter((e) => e.ai.sighted).map((e) => e.id));
      for (const v of train.vehicles) {
        if (this.trains.has(v.train) || !inView.has(v.enemyId)) continue;
        this.trains.add(v.train);
        for (const car of train.vehicles) if (car.train === v.train) tell(car.car.enemy);
      }
    }
    if (monolith) tell('monolith');
    // An endless battle tells a kind only at Normal's strength, so it is identified as at Normal.
    const earned = fresh.length > 0 ? noteDeed({ kind: 'sighted', kinds: fresh, difficulty: this.endless ? 'normal' : this.difficulty }, run) : [];
    if (this.over) return this.uncalled(earned);
    let killed = false;
    for (const ev of w.events) {
      const kind = ev.type === 'enemyDestroyed' ? ev.enemy : ev.type === 'monolithDestroyed' ? 'monolith' : null;
      if (!kind) continue;
      this.kills[kind] = (this.kills[kind] ?? 0) + 1;
      killed = true;
    }
    if (killed && run) earned.push(...applyDeed(pageRecord(), { kind: 'kills', byKind: this.kills }, run).earned);
    return this.uncalled(earned);
  }

  /**
   * The battle won (`run`: the run with it folded in). Returns the commendations it earned not yet
   * called. An endless battle is never won: nothing. A run it ends leaves its machine among the
   * survivors (once: a run resumed at its end has no battle to extract from).
   */
  extracted(mode: BattleModeId, run: RunState): CommendationId[] {
    if (this.endless) return [];
    const ended = run.next === 'won' || run.next === 'failed' ? runEnded(run, run.next) : null;
    // The run is over with its machine alive: kept as a survivor (SPEC §3.2), if the battle counted, as its end is told to the record.
    const survivor = !this.over && this.counts && SAMPLE_SURVIVORS === null ? survivorOf(run, new Date().toISOString().slice(0, 10)) : null;
    if (survivor) keepSurvivor(survivor);
    return this.uncalled(this.end([{ kind: 'battleWon', mode, taken: run.lastBattle?.taken === true }, ...(ended ? [ended] : [])]));
  }

  /** The reactor went, taking `kills` with it, and the run (`run`: as it stood before this battle). */
  detonated(kills: number, run: RunState): void {
    this.end([{ kind: 'detonation', kills }, this.endless ? { kind: 'endlessEnded' } : runEnded(run, 'destroyed')]);
  }

  /**
   * An endless battle's sightings this frame: below `IDENTIFY_THREAT`, none (the kinds first seen are
   * kept aside); at or above it, every kind first seen since, and each kept aside once a unit of it
   * comes into view that wasn't in view when the ramp got there.
   */
  private sightEndless(w: World, short: boolean, tell: (kind: RecordKind) => void): void {
    const fresh = w.sighted.slice(this.sightedRead);
    this.sightedRead = w.sighted.length;
    if (short) {
      for (const kind of fresh) this.seenShort.add(kind);
      return;
    }
    this.before ??= new Set(w.enemies.filter((e) => e.ai.sighted).map((e) => e.id));
    for (const kind of fresh) tell(kind);
    if (this.seenShort.size === 0) return;
    for (const e of w.enemies) if (e.ai.sighted && !this.before.has(e.id) && this.seenShort.delete(e.def.id)) tell(e.def.id);
  }

  /** The battle's kills and `deeds`, once, if the battle counted; what they earned. */
  private end(deeds: Deed[]): CommendationId[] {
    if (this.over) return [];
    this.over = true;
    if (!this.counts) return [];
    const t = this.trial;
    const all: Deed[] = [{ kind: 'kills', byKind: this.kills }, ...(t ? [{ kind: 'trial' as const, weapon: t.weapon, count: t.have - t.from }] : []), ...deeds];
    return all.flatMap((d) => noteDeed(d, { run: this.seed }));
  }

  /** Those of `ids` not called yet this battle, called from now on. */
  private uncalled(ids: CommendationId[]): CommendationId[] {
    const out: CommendationId[] = [];
    for (const id of ids) {
      if (this.called.has(id)) continue;
      this.called.add(id);
      out.push(id);
    }
    return out;
  }
}

/** The run entered a node (`flow.enterNode`): the sector it is in is reached. */
export function noteSectorReached(ctx: RunContext): void {
  const at = ctx.run.at;
  if (!at || !countsAsReal(pageSetting(ctx.persist))) return;
  noteDeed({ kind: 'sectorReached', sector: at.sector + 1 }, { run: ctx.run.seed });
}

/** What the run earned for the record, in the order it did, for its summary; nothing for a practice run. */
export function runEarned(ctx: RunContext): CommendationId[] {
  return realFor(ctx) ? earnedInRun(pageRecord(), ctx.run.seed) : [];
}

/** The weapons the run had authorized by field trial, in the order it did, for its summary; none for a practice run. */
export function runAuthorized(ctx: RunContext): WeaponId[] {
  return realFor(ctx) ? authorizedInRun(pageRecord(), ctx.run.seed) : [];
}
