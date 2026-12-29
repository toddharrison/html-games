import Phaser from 'phaser';
import { applySavedMute } from '../audio/mute';
import type { BiomeId } from '../content/biomes';
import { CHASSIS } from '../content/chassis';
import { hullArt } from '../render/hulls';
import { generatePlaceholderArt } from '../render/oldPictures/placeholder';
import { generatePixelFont } from '../render/text/pixelFont';
import { keepOutside, lightPilot } from '../render/light/lightSwitch';
import { openDepot } from '../sim/depot';
import { applyWear, practiceRun, practiceTrial } from '../sim/practice';
import { enterMapNode, summarizeRun, type RunState } from '../sim/run';
import { survivorRun } from '../sim/survivors';
import { pageSurvivors } from './recordHooks';
import { objectiveNode, reachable } from '../sim/sectorMap';
import { hashSeed } from '../sim/rng';
import { MAP_EVENT_IDS } from '../content/mapEvents';
import { endlessScore } from '../sim/endless';
import type { EndlessSummary } from './endless';
import { enterNode, randomSeed, showSummary, type RunContext } from './flow';
import type { DepotContext } from './DepotScene';
import { page } from './page';
import { drawn, step } from '../startup/screen';
import { warmShaders } from '../startup/warm';

/**
 * Makes every texture: the few still painted in code (the map's icons, the boats, the effects:
 * render/oldPictures/placeholder.ts, and a hull's own), and the rest, which the light pilot fills
 * with the lit pictures; then opens the title screen (or, for a URL-parameter
 * playtest, goes straight into a throwaway run's opening battle, or its depot with `?depot`), as the
 * page's setup says (`page()`, read once here). Its
 * parts are steps of the start-up screen (startup/), each reported as it is done and a frame let
 * through between them where one is due; the first screen's first frame drawn takes the screen off.
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('boot');
  }

  create(): void {
    // A throw in it reaches the page as a rejection, which the start-up screen tells.
    void this.prepare();
  }

  private async prepare(): Promise<void> {
    await step('engine');
    // Every shader program the game can draw with, linked now rather than in play (startup/warm.ts).
    await warmShaders(this, (part) => step('warm', part));
    generatePlaceholderArt(this);
    // Each hull's own textures, where it paints any.
    const hulls = Object.values(CHASSIS);
    for (const [i, c] of hulls.entries()) {
      await step('art', (i + 1) / (hulls.length + 1));
      hullArt(c.id).textures?.(this);
    }
    await step('art');
    // The lit pictures' textures, then the lit pictures in them: as they are where the light is worked (full, low), lit
    // once at off; the screens outside the battle are given copies first, which hold them lit once at every quality.
    const pilot = lightPilot()!;
    pilot.unmade(this.textures);
    keepOutside(this.textures, pilot.bootKeys());
    await step('lit', 0.5);
    pilot.swap(this.textures);
    generatePixelFont(this);
    await step('lit');
    applySavedMute(this.sound);
    this.handOver();
    const { values: v, practice, loadout, recipe, trial } = page();
    if (v.terrain) {
      this.scene.start('terrainPreview');
      return;
    }
    if (practice) {
      const seed = v.seed ?? randomSeed();
      let run: RunState = practiceRun(
        seed,
        loadout,
        { directive: v.directive, difficulty: v.difficulty, sectors: v.sectors, rivers: v.maprivers },
      );
      const salvage = v.salvage;
      if (salvage !== undefined) run = { ...run, salvage };
      applyWear(run.behemoth, v.wear);
      // A depot with nothing counted offers it; anywhere else it is on loan already.
      if (trial) run = practiceTrial(run, trial.weapon, trial.have ?? (v.depot !== null ? null : 0));
      const summary = v.summary;
      if (summary === 'endless') {
        showSummary(this, { endless: previewEndless(run, recipe.biome), shot: null, earned: v.commend.grant });
        return;
      }
      if (summary) {
        // It lists the commendations `?commend=` grants, as the ones the run earned.
        showSummary(this, { ...previewSummary(run, summary), earned: v.commend.grant });
        return;
      }
      const survivor = v.survivor;
      if (v.endless !== null || survivor !== null) {
        // An endless run (SPEC §3.2): the battle reads its start line, ground, and weather from the page's setup.
        // `?survivor=K`: as the K-th survivor on the page's list, if there is one; else on the URL's hull.
        const machine = survivor !== null ? pageSurvivors().list[survivor - 1] : undefined;
        if (machine) run = survivorRun(machine, seed);
        this.scene.start('battle', { run: enterMapNode(run, reachable(run.map, null)[0]!), persist: false, endless: { real: false } } satisfies RunContext);
        return;
      }
      const objective = v.objective;
      if (objective !== null) {
        // Straight into sector N's objective battle (the Directive's battle).
        const s = Math.min(objective, run.map.sectors.length) - 1;
        const biome = recipe.biome;
        if (biome) run.map.sectors[s]!.biome = biome;
        const at = { sector: s, node: objectiveNode(run.map, s)!.id };
        run = { ...run, at, path: [at], next: 'battle', objectives: Array<boolean>(s).fill(true) };
        enterNode(this, { run, persist: false });
        return;
      }
      const event = v.event;
      if (event !== null) {
        // An event node of the first sector, turned into the one asked for, entered from the opening
        // battle. The Behemoth comes worn, so the repairs and the rearm show what they do (unless `?wear` says how).
        const b = structuredClone(run.behemoth);
        if (Object.keys(v.wear).length === 0) applyWear(b, PRACTICE_EVENT_WEAR);
        run = { ...run, salvage: salvage ?? PRACTICE_EVENT_SALVAGE, behemoth: b };
        const start = reachable(run.map, null)[0]!;
        run = { ...run, at: start, path: [start] };
        const pos = reachable(run.map, start)[0]!;
        const node = run.map.sectors[pos.sector]!.nodes[pos.node]!;
        const id = event === 'random' ? MAP_EVENT_IDS[run.seed % MAP_EVENT_IDS.length]! : event;
        node.kind = 'event';
        node.battle = null;
        node.event = { id, seed: hashSeed(run.seed, 0xe7e8, pos.sector, pos.node), fog: false };
        enterNode(this, { run: enterMapNode(run, pos), persist: false });
        return;
      }
      const map = v.map;
      if (map !== null) {
        // The map, at the start of sector N (just past the objective before it).
        const s = Math.min(map, run.map.sectors.length) - 1;
        const biome = recipe.biome;
        if (biome) run.map.sectors[s]!.biome = biome;
        if (s > 0) {
          const prev = run.map.sectors[s - 1]!;
          const at = { sector: s - 1, node: prev.nodes.length - 1 };
          run = { ...run, at, path: [at] };
        }
        enterNode(this, { run, persist: false });
        return;
      }
      // Straight into the run's opening battle (the map comes after it).
      run = enterMapNode(run, reachable(run.map, null)[0]!);
      const depot = v.depot;
      // Two battles to a sector, for what the depot stocks (generations rise with the sector), unless `?sector` names the one the odds are read from; its header names that sector after the one the run stands in (sector 1).
      let sector: number | undefined;
      if (depot !== null) {
        sector = v.sector !== null ? v.sector - 1 : Math.floor((depot - 1) / 2);
        run = { ...run, battle: depot, next: 'depot', salvage: salvage ?? PRACTICE_DEPOT_SALVAGE, depot: openDepot({ ...run, battle: depot }, run.behemoth, depot, sector) };
      }
      const ctx: DepotContext = { run, persist: false, sector };
      enterNode(this, ctx);
    } else {
      this.scene.start('title');
    }
  }

  /** The start-up screen comes off in the first frame drawn with the first screen up (the title with its attract battle under it). */
  private handOver(): void {
    const game = this.game;
    const up = () => {
      const on = game.scene.getScenes(true).map((s) => s.sys.settings.key);
      if (!on.some((k) => k !== 'boot') || (on.includes('title') && !on.includes('demo'))) return;
      game.events.off(Phaser.Core.Events.POST_RENDER, up);
      drawn();
    };
    game.events.on(Phaser.Core.Events.POST_RENDER, up);
  }
}

/** A made-up run summary for `?summary` (practice): a run that got to the last sector. */
function previewSummary(run: RunState, outcome: 'won' | 'failed' | 'destroyed') {
  const last = run.map.sectors.length - 1;
  const at = { sector: outcome === 'destroyed' ? 1 : last, node: 0 };
  const objectives = outcome === 'won' ? [true, false, true] : outcome === 'failed' ? [true, true, false] : [true];
  const played: RunState = { ...run, at, battle: 9, kills: 212, earned: 1480, time: 1534, objectives, next: outcome === 'destroyed' ? 'map' : outcome };
  const final =
    outcome === 'destroyed'
      ? { stats: { kills: 17, blastKills: 9, salvage: 64, blastBest: 'heavyTank' as const }, time: 141, stand: { time: 23, wave: 2 } }
      : null;
  return { summary: summarizeRun(played, final), shot: null };
}

/** A made-up endless summary for `?summary=endless` (practice): a run that beat the best before it, on the biome asked for (`?biome=`). */
function previewEndless(run: RunState, biome: BiomeId | undefined): EndlessSummary {
  const [distance, kills, salvage, blastKills] = [29090, 330, 2310, 14];
  return {
    callsign: run.callsign,
    hull: run.behemoth.chassis,
    biome: biome ?? 'temperate',
    condition: null,
    seed: run.seed,
    distance,
    startLine: 0,
    lines: 11,
    kills,
    salvage,
    time: 1534,
    blast: { kills: blastKills, best: 'heavyTank', stand: { time: 23, waves: 2 } },
    score: endlessScore({ distance, salvage, blastKills }),
    best: { counted: true, beaten: true, previous: { score: 31075, distance: 19350, callsign: 'Marchosias', hull: 'dreadnought', seed: 11, date: '2026-12-15' } },
  };
}

/** Salvage a `?depot` practice run starts with. */
const PRACTICE_DEPOT_SALVAGE = 1000;
/** How worn an `?event` practice run's Behemoth comes, without a `?wear` (percent left). */
const PRACTICE_EVENT_WEAR = { treads: 60, sensors: 80, armor: 50, ammo: 50 };
/** Salvage an `?event` practice run starts with (enough to buy from the scavengers). */
const PRACTICE_EVENT_SALVAGE = 120;
