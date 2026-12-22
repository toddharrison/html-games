import { describe, expect, it } from 'vitest';
import { BOT_POLICY } from '../../src/content/botPolicy';
import { BOT_STYLE_IDS, type BotStyleId } from '../../src/content/botStyles';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import type { MapEventId } from '../../src/content/mapEvents';
import { MAP_EVENT_IDS, MAP_EVENTS } from '../../src/content/mapEvents';
import { DEPOT } from '../../src/content/tuning';
import { WEAPONS } from '../../src/content/weapons';
import { botDepotStep, botEventChoice, botRoute } from '../../src/input/botRun';
import { allowedBindings, defaultBindingFor } from '../../src/sim/behemoth';
import { applyAction, bindingOf, channelsOf, quote, slotsOf, type DepotAction } from '../../src/sim/depot';
import { canChoose, chooseEventOption, eventOptions, partShare } from '../../src/sim/mapEvents';
import { applyWear } from '../../src/sim/practice';
import { hashSeed } from '../../src/sim/rng';
import { enterMapNode, leaveDepot, newRun, type RunState } from '../../src/sim/run';
import { isFinalNode, nodeAt, reachable, samePos, type MapPos } from '../../src/sim/sectorMap';

const HULLS = Object.keys(CHASSIS) as ChassisId[];

/** Wears every part of the hull to `share` percent (drive, armor, core, guns, ammo, add-ons, bays). */
function wear(run: RunState, share: number): void {
  applyWear(run.behemoth, { treads: share, armor: share, sensors: share, fireControl: share, magazine: share, reactor: share, ammo: share, weapons: share, addons: share, outerTreads: share, trailer: share, modules: share, stores: share });
}

/**
 * A run opened at a depot through `enterMapNode`, with the hull worn to `worn` percent and
 * `salvage` to spend. Sector 0: the node past the opening battle, made a depot; a later sector: its
 * forward depot, entered from the sector before's objective.
 */
function atDepot(seed: number, hull: ChassisId, worn: number, salvage: number, sector = 0): RunState {
  let run = newRun(seed, hull);
  let from: MapPos;
  if (sector === 0) {
    from = reachable(run.map, null)[0]!;
    const pos = reachable(run.map, from)[0]!;
    const node = nodeAt(run.map, pos)!;
    node.kind = 'depot';
    node.battle = null;
    node.event = null;
  } else {
    const before = run.map.sectors[sector - 1]!;
    from = { sector: sector - 1, node: before.nodes.find((n) => n.layer === before.layers - 1)!.id };
  }
  run = { ...run, at: from, path: [from], battle: 1, next: 'map' };
  wear(run, worn);
  const pos = reachable(run.map, from)[0]!;
  expect(nodeAt(run.map, pos)!.kind).toBe('depot');
  return { ...enterMapNode(run, pos), salvage };
}

interface Step {
  action: DepotAction;
  why: string;
  salvage: number;
  /** The run before the step. */
  before: RunState;
}

/** Steps the bot through a depot until it leaves, holding it to the depot's rules on every step. */
function spend(run: RunState, style: BotStyleId): { run: RunState; steps: Step[] } {
  const steps: Step[] = [];
  for (;;) {
    const step = botDepotStep(run, style);
    if (!step) return { run, steps };
    const q = quote(run, step.action);
    expect(q.ok, `${style}: ${JSON.stringify(step.action)} ${q.ok ? '' : q.reason}`).toBe(true);
    expect(step.why.length).toBeLessThan(40);
    const next = applyAction(run, step.action);
    expect(next).not.toBe(run);
    expect(next.salvage).toBeGreaterThanOrEqual(0);
    expect(next.depot!.actions).toBeGreaterThanOrEqual(0);
    steps.push({ ...step, salvage: q.ok ? q.salvage : 0, before: run });
    run = next;
    if (steps.length > 60) throw new Error(`${style}: the depot loop didn't end`);
  }
}

const BUYS: DepotAction['kind'][] = ['install', 'installAddon', 'installModule', 'installGrade', 'mod'];
const REPAIRS: DepotAction['kind'][] = ['repair', 'repairArmor'];

describe('the run bot at the depot', () => {
  it('spends only what the depot allows, and always leaves: every style, hull, wear, and purse', () => {
    for (const style of BOT_STYLE_IDS)
      for (const hull of HULLS)
        for (const seed of [1, 2, 3])
          for (const [worn, sector] of [
            [100, 0],
            [55, 1],
            [20, 2],
          ] as const)
            for (const salvage of [0, 160, 450, 2000]) {
              const { run } = spend(atDepot(seed, hull, worn, salvage, sector), style);
              expect(botDepotStep(run, style)).toBeNull();
              const out = leaveDepot(run);
              expect(out.next).toBe('map');
              expect(botDepotStep(out, style)).toBeNull();
            }
  }, 120_000);

  it('cautious repairs before it buys, and no buy takes it under its reserve', () => {
    const reserve = BOT_POLICY.cautious.depot.reserve;
    for (const seed of [1, 2, 3, 4]) {
      const { steps } = spend(atDepot(seed, 'class2', 50, 500), 'cautious');
      const firstBuy = steps.findIndex((s) => BUYS.includes(s.action.kind));
      const lastRepair = steps.map((s) => REPAIRS.includes(s.action.kind)).lastIndexOf(true);
      expect(steps[0]!.action.kind === 'repair' || steps[0]!.action.kind === 'repairArmor').toBe(true);
      if (firstBuy >= 0) expect(lastRepair).toBeLessThan(firstBuy);
      for (const s of steps) if (BUYS.includes(s.action.kind)) expect(s.before.salvage - s.salvage).toBeGreaterThanOrEqual(reserve);
    }
  }, 20_000);

  it('aggressive buys a gun or an upgrade before it repairs anything past its floor', () => {
    const floor = (BOT_POLICY.aggressive.depot.steps[0] as { below: number }).below;
    for (const seed of [1, 2, 3, 4]) {
      const { steps } = spend(atDepot(seed, 'class2', 60, 500), 'aggressive');
      const firstBuy = steps.findIndex((s) => BUYS.includes(s.action.kind));
      expect(firstBuy).toBeGreaterThanOrEqual(0);
      // Nothing is under the floor at 60%, so nothing is repaired before the first buy.
      for (const s of steps.slice(0, firstBuy)) expect(REPAIRS.includes(s.action.kind)).toBe(false);
      expect(partShare(steps[0]!.before.behemoth, 'treads')).toBeGreaterThan(floor);
    }
  }, 20_000);

  it('the same worn hull and purse: cautious ends whole-er, aggressive ends better armed', () => {
    let cautious = 0;
    let aggressive = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const c = spend(atDepot(seed, 'class2', 50, 500), 'cautious');
      const a = spend(atDepot(seed, 'class2', 50, 500), 'aggressive');
      expect(partShare(c.run.behemoth, 'treads')).toBeGreaterThanOrEqual(partShare(a.run.behemoth, 'treads'));
      cautious += c.steps.filter((s) => BUYS.includes(s.action.kind)).length;
      aggressive += a.steps.filter((s) => BUYS.includes(s.action.kind)).length;
    }
    expect(aggressive).toBeGreaterThan(cautious);
  }, 20_000);

  // The user's playtest (Dec 12, 2026): "the bot doesn't buy hardening and other upgrades and accumulates a
  // lot of extra salvage". A hull is built at about its rated load, and the load limit refused every upgrade.
  it('a whole hull with salvage to spare makes room on its drive and spends its actions on upgrades, under every style', () => {
    let depots = 0;
    let hardened = 0;
    for (const style of BOT_STYLE_IDS)
      for (const hull of HULLS)
        for (const seed of [1, 2, 3]) {
          const { run, steps } = spend(atDepot(seed, hull, 100, 3000), style);
          const mods = steps.filter((s) => s.action.kind === 'mod').map((s) => (s.action as { track: string }).track);
          const label = `${style} ${hull} ${seed}: ${steps.map((s) => s.action.kind).join(' ')}`;
          // Every action is spent, none on a trade, and what it bought is gear: guns, grades, and upgrades.
          expect(run.depot!.actions, label).toBe(0);
          expect(steps.some((s) => s.action.kind === 'trade'), label).toBe(false);
          depots++;
          if (mods.some((t) => t !== 'load')) hardened++;
        }
    // A depot's actions can all go on guns and grades first; most have one left for Harden or Plate.
    expect(hardened / depots).toBeGreaterThan(0.6);
  }, 60_000);

  it("makes no room it can't then use: with the salvage for one mod and not two, it buys no Load", () => {
    const { reserve } = BOT_POLICY.standard.depot;
    const { steps } = spend(atDepot(1, 'class2', 100, reserve + 60), 'standard');
    expect(steps.some((s) => s.action.kind === 'mod' && s.action.track === 'load')).toBe(false);
  });

  it('a gun it fits is on its own trigger, which the battle bot pulls, or on Auto where the slot allows and the channels hold', () => {
    let fitted = 0;
    for (const style of BOT_STYLE_IDS)
      for (const hull of HULLS)
        for (const seed of [1, 2, 3, 4, 5]) {
          const start = atDepot(seed, hull, 70, 3000, 2);
          const { run, steps } = spend(start, style);
          const s = run.behemoth;
          for (const def of slotsOf(s)) {
            const h = s.hardpoints.find((x) => x.slot === def.id);
            if (!h?.weapon) continue;
            const binding = bindingOf(s, def.id)!;
            const w = WEAPONS[h.weapon];
            expect(allowedBindings(w, def)).toContain(binding);
            expect(binding === defaultBindingFor(w, def) || binding === 'auto', `${hull} ${def.id} ${h.weapon} on ${binding}`).toBe(true);
            // What the hull came with on Auto stays there while the gun does.
            const was = start.behemoth.hardpoints.find((x) => x.slot === def.id);
            if (was?.weapon === h.weapon && bindingOf(start.behemoth, def.id) === 'auto') expect(binding).toBe('auto');
          }
          expect(channelsOf(s).used).toBeLessThanOrEqual(channelsOf(s).max);
          fitted += steps.filter((x) => x.action.kind === 'install').length;
        }
    expect(fitted).toBeGreaterThan(0);
  }, 60_000);
});

/**
 * A run at the start node of sector 0, every choice from there made a plain battle (normal, an
 * assault, clear, nothing fogged), but the second, made a `kind`.
 */
function atFork(seed: number, kind: 'battle' | 'depot' | 'event'): { run: RunState; options: MapPos[] } {
  for (let s = seed; s < seed + 200; s++) {
    let run = newRun(s);
    const start = reachable(run.map, null)[0]!;
    const options = reachable(run.map, start);
    if (options.length < 2) continue;
    run = { ...run, at: start, path: [start], battle: 1, next: 'map' };
    const nodes = options.map((p) => nodeAt(run.map, p)!);
    for (const n of nodes) {
      n.kind = 'battle';
      n.event = null;
      n.battle = { ...nodeAt(run.map, start)!.battle!, strength: 'normal', mode: 'assault', salvage: 25, fog: [], deep: [], condition: null, cache: false };
    }
    const b = nodes[1]!;
    if (kind !== 'battle') {
      b.kind = kind;
      b.battle = null;
    }
    if (kind === 'event') b.event = { id: 'convoy', seed: hashSeed(s, 0xe7e8), fog: true };
    return { run, options };
  }
  throw new Error('no fork');
}

/** The run with the depot's actions all gone, and its free steps (binds) taken, so the next step is the first that wants an action. */
function outOfActions(run: RunState, style: BotStyleId): RunState {
  let r: RunState = { ...run, depot: { ...run.depot!, actions: 0 } };
  for (let step = botDepotStep(r, style); step && step.action.kind !== 'buyAction'; step = botDepotStep(r, style)) r = applyAction(r, step.action);
  return r;
}

describe('the run bot buys an action (user request, Dec 22, 2026)', () => {
  const buy: DepotAction = { kind: 'buyAction' };

  it('only out of actions, and always for a use at once: never a trade, never leaving, salvage and actions never below zero', () => {
    let bought = 0;
    for (const style of BOT_STYLE_IDS)
      for (const hull of HULLS)
        for (const [worn, salvage] of [
          [50, 900],
          [20, 2000],
          [100, 3000],
        ] as const) {
          const { steps } = spend(atDepot(2, hull, worn, salvage, 1), style);
          steps.forEach((s, i) => {
            if (s.action.kind !== 'buyAction') return;
            bought++;
            const label = `${style} ${hull} ${worn}: ${steps.map((t) => t.action.kind).join(' ')}`;
            expect(s.before.depot!.actions, label).toBe(0);
            const use = steps[i + 1];
            expect(use, label).toBeDefined();
            expect(use!.action.kind, label).not.toBe('trade');
            expect(use!.action.kind, label).not.toBe('buyAction');
            expect(quote(use!.before, use!.action), label).toMatchObject({ ok: true, actions: 1 });
          });
        }
    expect(bought).toBeGreaterThan(0);
  }, 60_000);

  it('out of actions, with the salvage for the action, its first want, and the reserve, it buys, and then does that', () => {
    for (const [style, worn] of [
      ['cautious', 50],
      ['standard', 50],
      ['aggressive', 30],
    ] as const) {
      const { reserve } = BOT_POLICY[style].depot;
      const base = outOfActions(atDepot(1, 'class2', worn, 5000), style);
      // What it would do first with one action and the salvage for anything: a repair, priced in full.
      const want = botDepotStep({ ...base, depot: { ...base.depot!, actions: 1 } }, style)!;
      expect(REPAIRS, style).toContain(want.action.kind);
      const price = (quote({ ...base, depot: { ...base.depot!, actions: 1 } }, want.action) as { salvage: number }).salvage;
      const run = { ...base, salvage: DEPOT.actionPrice + price + reserve };
      expect(botDepotStep(run, style), style).toEqual({ action: buy, why: 'Buys an action for salvage' });
      const after = applyAction(run, buy);
      expect(botDepotStep(after, style), style).toEqual(want);
      expect(applyAction(after, want.action).salvage, style).toBe(reserve);
    }
  });

  it('out of actions, short of the action and its want together (the reserve counted), it leaves', () => {
    for (const [style, worn] of [
      ['cautious', 50],
      ['standard', 50],
      ['aggressive', 30],
    ] as const) {
      const { reserve } = BOT_POLICY[style].depot;
      const base = outOfActions(atDepot(1, 'class2', worn, 5000), style);
      const want = botDepotStep({ ...base, depot: { ...base.depot!, actions: 1 } }, style)!;
      const price = (quote({ ...base, depot: { ...base.depot!, actions: 1 } }, want.action) as { salvage: number }).salvage;
      // The salvage for the action alone: nothing to buy it for.
      expect(botDepotStep({ ...base, salvage: DEPOT.actionPrice }, style), style).toBeNull();
      // One short of the reserve over both (cautious 120, standard 40).
      if (reserve > 0) expect(botDepotStep({ ...base, salvage: DEPOT.actionPrice + price + reserve - 1 }, style), style).toBeNull();
      // Short of the price itself.
      expect(botDepotStep({ ...base, salvage: DEPOT.actionPrice - 1 }, style), style).toBeNull();
    }
  });

  it('the same choices twice where it buys', () => {
    let bought = 0;
    for (const style of BOT_STYLE_IDS) {
      const run = atDepot(2, 'dreadnought', 20, 2000, 1);
      const a = spend(run, style).steps.map((s) => [s.action, s.why]);
      expect(spend(structuredClone(run), style).steps.map((s) => [s.action, s.why])).toEqual(a);
      bought += a.filter(([action]) => (action as DepotAction).kind === 'buyAction').length;
    }
    expect(bought).toBeGreaterThan(0);
  });
});

describe('the run bot at the map', () => {
  it('a field the map hides does not change the choice, though shown it would', () => {
    for (const style of BOT_STYLE_IDS) {
      const { run, options } = atFork(1, 'battle');
      const [a, b] = options.map((p) => nodeAt(run.map, p)!.battle!);
      a!.salvage = b!.salvage = 25;
      a!.fog = a!.deep = ['approach', 'doctrine', 'strength', 'reward'];
      const choices = new Set<string>();
      for (const strength of ['normal', 'strong'] as const)
        for (const salvage of [25, 900])
          for (const cache of [false, true])
            for (const threat of [5, 50]) {
              Object.assign(a!, { strength, salvage, cache, threat, shift: strength === 'strong' ? 3 : undefined });
              choices.add(JSON.stringify(botRoute(run, style)));
            }
      expect(choices.size, style).toBe(1);
      // Shown, a rich reward takes the bot there.
      a!.fog = a!.deep = [];
      Object.assign(a!, { strength: 'normal', salvage: 900, cache: false, shift: undefined });
      expect(samePos(botRoute(run, style)!.pos, options[0]!)).toBe(true);
    }
  });

  it('every choice is reachable, with a short line', () => {
    for (const style of BOT_STYLE_IDS)
      for (let seed = 1; seed <= 20; seed++) {
        const run = newRun(seed);
        const r = botRoute(run, style)!;
        expect(reachable(run.map, run.at).some((p) => samePos(p, r.pos))).toBe(true);
        expect(r.why.length).toBeLessThan(40);
      }
  });

  it('cautious takes the depot when hurt, and a battle when whole', () => {
    const { run, options } = atFork(1, 'depot');
    expect(samePos(botRoute(run, 'cautious')!.pos, options[0]!)).toBe(true);
    const hurt = structuredClone(run);
    wear(hurt, 60);
    const r = botRoute(hurt, 'cautious')!;
    expect(samePos(r.pos, options[1]!)).toBe(true);
    expect(r.why).toBe('Depot: hull at 60%');
    // Aggressive, at the same wear, still fights.
    expect(samePos(botRoute(hurt, 'aggressive')!.pos, options[0]!)).toBe(true);
  });

  it('an event fogged from afar is named once it is one step away', () => {
    const { run, options } = atFork(1, 'event');
    const r = botRoute(run, 'cautious')!;
    expect(samePos(r.pos, options[1]!)).toBe(true);
    expect(r.why).toBe(`Event: ${MAP_EVENTS.convoy.title}`);
  });
});

/** A run standing at an event node just past the opening battle (as tests/sim/mapEvents.test.ts sets one up). */
function atEvent(id: MapEventId, seed = 3, salvage = 200, hull: ChassisId = 'class2'): RunState {
  let run: RunState = { ...newRun(seed, hull), salvage };
  const start = reachable(run.map, null)[0]!;
  run = { ...run, at: start, path: [start] };
  const pos = reachable(run.map, start)[0]!;
  const node = nodeAt(run.map, pos)!;
  node.kind = 'event';
  node.battle = null;
  node.event = { id, seed: hashSeed(seed, 0xe7e8, pos.sector, pos.node), fog: false };
  return enterMapNode(run, pos);
}

describe('the run bot at events', () => {
  it('takes an option on offer that the run can choose, at every event, worn or whole, rich or broke', () => {
    for (const style of BOT_STYLE_IDS)
      for (const id of MAP_EVENT_IDS)
        for (const worn of [100, 40])
          for (const salvage of [0, 300]) {
            const run = atEvent(id, 3, salvage);
            wear(run, worn);
            const c = botEventChoice(run, style)!;
            expect(eventOptions(run)).toContain(c.option);
            expect(canChoose(run, c.option)).toBe(true);
            expect(c.why.length).toBeLessThan(40);
          }
    expect(botEventChoice(newRun(5), 'standard')).toBeNull();
  });

  it('judges an option by its worst outcome (cautious), their average (standard), or its best (aggressive)', () => {
    // The convoy: strip it (85, or 55 and the treads hurt), shell it (55), or drive on (30).
    const run = atEvent('convoy');
    expect(botEventChoice(run, 'cautious')).toEqual({ option: 1, why: 'Shell it, then pick it over' });
    expect(botEventChoice(run, 'standard')).toEqual({ option: 0, why: 'Strip it' });
    expect(botEventChoice(run, 'aggressive')).toEqual({ option: 0, why: 'Strip it' });
  });

  it('drives on when it can pay for nothing better', () => {
    // The scavengers sell; a broke hull can buy none of it.
    const run = atEvent('scavengers', 3, 0);
    for (const style of BOT_STYLE_IDS) expect(botEventChoice(run, style)).toEqual({ option: MAP_EVENTS.scavengers.options.length - 1, why: 'Drives on' });
  });

  it('takes a repair the hull needs (worn treads at the derelict), unless its style weighs an upgrade more', () => {
    const run = atEvent('hulk');
    applyWear(run.behemoth, { treads: 30 });
    expect(botEventChoice(run, 'cautious')!.why).toBe('Cannibalize its treads');
    expect(botEventChoice(run, 'standard')!.why).toBe('Cannibalize its treads');
    // Aggressive weighs an upgrade over a repair: heavier links.
    expect(botEventChoice(run, 'aggressive')!.why).toBe('Take its running gear');
  });
});

/**
 * A whole run's choices without its battles: each battle is "won" with the hull worn by a fixed
 * share and a fixed purse, so the map, depots, and events can be played end to end.
 */
function chain(seed: number, hull: ChassisId, style: BotStyleId): string[] {
  let run = newRun(seed, hull);
  const log: string[] = [];
  for (let guard = 0; guard < 60; guard++) {
    if (run.next === 'map') {
      const r = botRoute(run, style);
      if (!r) break;
      expect(reachable(run.map, run.at).some((p) => samePos(p, r.pos))).toBe(true);
      log.push(`route ${r.pos.sector}:${r.pos.node} ${r.why}`);
      run = enterMapNode(run, r.pos);
    } else if (run.next === 'battle') {
      const final = isFinalNode(run.map, run.at!);
      wear(run, 80);
      run = { ...run, battle: run.battle + 1, salvage: run.salvage + 220, next: final ? 'won' : 'map' };
    } else if (run.next === 'depot') {
      const { run: after, steps } = spend(run, style);
      log.push(...steps.map((s) => `depot ${JSON.stringify(s.action)} ${s.why}`));
      run = leaveDepot(after);
    } else if (run.next === 'event') {
      const c = botEventChoice(run, style)!;
      log.push(`event ${c.option} ${c.why}`);
      run = chooseEventOption(run, c.option);
    } else break;
  }
  expect(run.next).toBe('won');
  return log;
}

describe('the run bot is deterministic', () => {
  it('the same run state and style give the same choices twice', () => {
    for (const style of BOT_STYLE_IDS) {
      const run = atDepot(4, 'dreadnought', 50, 600, 1);
      expect(botDepotStep(run, style)).toEqual(botDepotStep(structuredClone(run), style));
      expect(botRoute(run, style)).toEqual(botRoute(structuredClone(run), style));
      const ev = atEvent('workshop');
      expect(botEventChoice(ev, style)).toEqual(botEventChoice(structuredClone(ev), style));
    }
  });

  it('a whole chain of map, depot, and event choices from one seed repeats', () => {
    for (const style of BOT_STYLE_IDS)
      for (const [seed, hull] of [
        [7, 'class2'],
        [8, 'strider'],
        [9, 'carrier'],
      ] as const) {
        const a = chain(seed, hull, style);
        expect(a.some((l) => l.startsWith('depot'))).toBe(true);
        expect(chain(seed, hull, style)).toEqual(a);
      }
  }, 60_000);
});
