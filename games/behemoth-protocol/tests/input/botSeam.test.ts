import { describe, expect, it } from 'vitest';
import { BOT_STYLE_IDS, BOT_STYLES, DEFAULT_BOT_STYLE } from '../../src/content/botStyles';
import { botEventChoice, botRoute } from '../../src/input/botRun';
import { botCommand, demoCommand } from '../../src/input/demoBot';
import { battleWorldOptions } from '../../src/sim/battleSetup';
import { canChoose, eventOptions } from '../../src/sim/mapEvents';
import { battleCondition, battleEnemy, battleLength, battleObjective, battleRecipe, battleSeed, enterMapNode, newRun, type RunState } from '../../src/sim/run';
import { nodeAt, reachable, samePos } from '../../src/sim/sectorMap';
import { createWorld, stepWorld } from '../../src/sim/world';
import { hashSeed } from '../../src/sim/rng';

const OPTS = { seed: 2, frameWidth: 324, fieldRows: 36 };

/** A run standing at an event node just past the opening battle (as tests/sim/mapEvents.test.ts sets one up). */
function atEvent(seed = 3): RunState {
  let run = newRun(seed);
  const start = reachable(run.map, null)[0]!;
  run = { ...run, at: start, path: [start] };
  const pos = reachable(run.map, start)[0]!;
  const node = nodeAt(run.map, pos)!;
  node.kind = 'event';
  node.battle = null;
  node.event = { id: 'hulk', seed: hashSeed(seed, 0xe7e8, pos.sector, pos.node), fog: false };
  return enterMapNode(run, pos);
}

describe('bot styles', () => {
  it('lists cautious, standard, and aggressive in that order, each named and described in a short line', () => {
    expect(BOT_STYLE_IDS).toEqual(['cautious', 'standard', 'aggressive']);
    expect(Object.keys(BOT_STYLES).sort()).toEqual([...BOT_STYLE_IDS].sort());
    expect(DEFAULT_BOT_STYLE).toBe('standard');
    for (const id of BOT_STYLE_IDS) {
      expect(BOT_STYLES[id].name.length).toBeGreaterThan(0);
      expect(BOT_STYLES[id].line.length).toBeGreaterThan(0);
      expect(BOT_STYLES[id].line.length).toBeLessThan(60);
    }
  });
});

describe('the bot entry', () => {
  it('the standard style commands what demoCommand does', () => {
    const a = createWorld(OPTS);
    const b = createWorld(OPTS);
    for (let i = 0; i < 600; i++) {
      const cmd = demoCommand(a);
      expect(botCommand(b, 'standard')).toEqual(cmd);
      stepWorld(a, cmd);
      stepWorld(b, cmd);
    }
  }, 10_000);
});

describe('the run bot', () => {
  it('routes to a reachable node on a fresh run', () => {
    const run = newRun(5);
    const r = botRoute(run, 'standard')!;
    expect(reachable(run.map, run.at).some((p) => samePos(p, r.pos))).toBe(true);
    expect(r.why.length).toBeLessThan(40);
  });

  it('takes an option the event offers and the run can choose; nothing away from an event', () => {
    const run = atEvent();
    const c = botEventChoice(run, 'standard')!;
    expect(eventOptions(run)).toContain(c.option);
    expect(canChoose(run, c.option)).toBe(true);
    expect(c.why.length).toBeLessThan(40);
    expect(botEventChoice(newRun(5), 'standard')).toBeNull();
  });
});

describe('battleWorldOptions', () => {
  it('with no overrides, builds the battle the run gives', () => {
    const run = newRun(7);
    const opts = battleWorldOptions(run, 324, 36);
    expect(opts.seed).toBe(battleSeed(run));
    expect(opts.recipe).toEqual(battleRecipe(run));
    expect(opts.threat).toBe(battleEnemy(run).threat);
    expect(opts.battleLength).toBe(battleLength(run));
    expect(opts.objective).toEqual(battleObjective(run));
    expect(opts.condition).toBe(battleCondition(run));
    const w = createWorld(opts);
    expect(w.seed).toBe(battleSeed(run));
    expect(w.terrain.recipe).toEqual(battleRecipe(run));
  });
});
