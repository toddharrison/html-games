// M2: the survival core on hand-built worlds and hand-built deals (SPEC 11.4: a test that depends on a
// dealt rule builds its own deal).

import { describe, expect, it } from 'vitest';
import { F, T, WATER } from '../src/content/terrain.ts';
import { availableActions, itemActions } from '../src/sim/actions.ts';
import { count, give, take } from '../src/sim/inventory.ts';
import { fact } from '../src/sim/knowledge.ts';
import { SCHEMA, newGame } from '../src/sim/newGame.ts';
import { candidate, type Protagonist } from '../src/sim/protagonist.ts';
import { dealRules, type Rules } from '../src/sim/rules.ts';
import { decodeRun, encodeRun } from '../src/sim/runCode.ts';
import type { Command, GameState, SimEvent } from '../src/sim/state.ts';
import { step } from '../src/sim/step.ts';
import { coldMinute, lastingFrost } from '../src/sim/cold.ts';
import { clumsyFactor } from '../src/sim/body.ts';
import { ALL, weatherNow } from '../src/sim/weather.ts';
import { idx, type World } from '../src/sim/world.ts';
import { migrate, restore, toRecord } from '../src/platform/saves.ts';
import { runTo, stateHash } from '../src/tools/runner.ts';
import { calm, flatWorld } from './sample.ts';
import { DAY, MIN, START_MINUTE } from '../src/content/balance.ts';


function who(over: Partial<Protagonist> = {}): Protagonist {
  return { ...candidate('flat', 0), background: 'city', trait: 'restless', tool: 'knife', pockets: [], ...over };
}

function setup(edit?: (w: World) => void, rulesEdit?: (r: Rules) => void, p: Partial<Protagonist> = {}) {
  const world = flatWorld();
  edit?.(world);
  const rules = dealRules('flat');
  rulesEdit?.(rules);
  const state = newGame('flat', who(p), world, rules);
  calm(state);
  return { state, world };
}

function run(state: GameState, world: World, ticks: number, commands: Command[] = []): SimEvent[] {
  const out: SimEvent[] = [];
  runTo(state, world, commands, state.tick + ticks, (e) => out.push(...e));
  return out;
}

/** Do an action on a tile and wait for it to finish. */
function act(state: GameState, world: World, action: string, tile: number): SimEvent[] {
  const ev: SimEvent[] = [];
  ev.push(...step(state, world, [{ t: state.tick, c: 'act', action, tile }]));
  expect(state.task, `${action} started`).not.toBeNull();
  for (let k = 0; state.task && !state.over && k < 100000; k++) ev.push(...step(state, world, []));
  return ev;
}

function use(state: GameState, world: World, action: string, slot: number): SimEvent[] {
  const ev: SimEvent[] = [];
  ev.push(...step(state, world, [{ t: state.tick, c: 'use', action, slot }]));
  for (let k = 0; state.task && !state.over && k < 100000; k++) ev.push(...step(state, world, []));
  return ev;
}

const FRONT = idx(128, 129); // the survivor starts at (128,128) facing south

describe('the body', () => {
  it('starts the run carrying the tool and pockets', () => {
    const { state } = setup(undefined, undefined, { tool: 'hatchet', pockets: ['candy-bar', 'watch'] });
    expect(count(state, 'hatchet')).toBe(1);
    expect(count(state, 'candy-bar')).toBe(1);
    expect(count(state, 'watch')).toBe(1);
  });

  it('with no water, thirst kills in about three days', () => {
    const { state, world } = setup();
    state.vitals.nutrition = 100;
    run(state, world, 2 * DAY);
    expect(state.vitals.hydration).toBe(0);
    expect(state.over).toBeNull();
    run(state, world, 2 * DAY);
    expect(state.over?.cause).toBe('thirst');
    expect(state.over!.tick).toBeLessThan(3.6 * DAY);
  });

  it('nutrition lasts about five days, and rest drains in a day awake', () => {
    const { state, world } = setup();
    state.vitals.nutrition = 100;
    state.vitals.rest = 100;
    run(state, world, DAY / 2);
    expect(state.vitals.nutrition).toBeGreaterThan(88);
    expect(state.vitals.rest).toBeLessThan(65);
  });

  it('collapses into sleep when rest runs out, and sleep restores it', () => {
    const { state, world } = setup();
    state.vitals.rest = 0.5;
    run(state, world, 20 * MIN);
    expect(state.sleep).not.toBeNull();
    run(state, world, 240 * MIN);
    expect(state.sleep).toBeNull();
    expect(state.vitals.rest).toBeGreaterThan(30);
  });

  it('sleeps until asked, then wakes', () => {
    const { state, world } = setup();
    step(state, world, [{ t: 0, c: 'sleep', minutes: 60, awake: false }]);
    expect(state.sleep).not.toBeNull();
    run(state, world, 61 * MIN);
    expect(state.sleep).toBeNull();
  });

  it('is colder at night and higher up, and a fire warms', () => {
    const { state, world } = setup((w) => w.band.fill(0));
    run(state, world, 10 * 60 * MIN); // to half past midnight
    state.vitals.warmth = 50;
    run(state, world, 4 * 60 * MIN); // the small hours
    const cold = state.vitals.warmth;
    expect(cold).toBeLessThan(50);
    step(state, world, [{ t: state.tick, c: 'debug-fire' }]);
    run(state, world, 60 * MIN);
    expect(state.vitals.warmth).toBeGreaterThan(cold);
  });
});

describe('water', () => {
  const lake = (w: World) => {
    w.terrain[FRONT] = T.shallows;
    w.water[FRONT] = WATER.lake;
  };

  it('drinking raises hydration and notes the source', () => {
    const { state, world } = setup(lake);
    state.vitals.hydration = 40;
    act(state, world, 'drink', FRONT);
    expect(state.vitals.hydration).toBeGreaterThan(55);
    expect(state.known.seen).toContain('water:0');
  });

  it('the foul source makes the survivor ill days later, and they suspect it', () => {
    const { state, world } = setup(lake, (r) => {
      r.water = ['foul', 'usual', 'usual'];
    });
    for (let k = 0; k < 40 && !state.pending.some((p) => p.kind === 'water-ill'); k++) {
      state.vitals.hydration = 10;
      act(state, world, 'drink', FRONT);
    }
    const ill = state.pending.find((p) => p.kind === 'water-ill');
    expect(ill, 'foul water made them ill within 40 drinks').toBeDefined();
    expect(ill!.t - state.tick).toBeGreaterThanOrEqual(2 * DAY - 400 * MIN);
    state.vitals.hydration = 100;
    state.vitals.nutrition = 100;
    run(state, world, ill!.t - state.tick + MIN);
    expect(state.conditions.some((c) => c.id === 'waterborne')).toBe(true);
    expect(fact(state, 'water', 0)).toMatchObject({ level: 'suspected', value: 'foul' });
  });

  it('a beaver dam on the map tells which source is foul', () => {
    const { state, world } = setup((w) => {
      w.feature[FRONT] = F.beaverDam;
      w.waterCauseSites = [{ x: 0, y: 0 }, { x: 128, y: 129 }, { x: 1, y: 1 }];
    });
    act(state, world, 'examine-cause', FRONT);
    expect(fact(state, 'water', 1)).toMatchObject({ level: 'known', value: 'foul' });
  });
});

describe('dealt plants (SPEC 6.6)', () => {
  const patch = (d: number) => (w: World) => {
    w.feature[FRONT] = F.plant;
    w.data[FRONT] = d;
  };
  const deal = (outcome: 'nourishing' | 'poor' | 'sickening' | 'deadly') => (r: Rules) => {
    r.plants[0] = outcome;
  };

  const pickOption = (state: GameState, world: World) => availableActions(state, world).find((o) => o.action === 'pick' && o.tile === FRONT);

  it('picking gives handfuls, then the patch is bare for days, and the menu says so', () => {
    const { state, world } = setup(patch(0), deal('nourishing'));
    expect(pickOption(state, world)?.spent).toBeUndefined();
    act(state, world, 'pick', FRONT);
    const got = count(state, 'plant', 0);
    expect(got).toBeGreaterThanOrEqual(2);
    expect(state.known.seen).toContain('plant:0');
    expect(pickOption(state, world)?.spent).toBe('picked over for now');
    step(state, world, [{ t: state.tick, c: 'act', action: 'pick', tile: FRONT }]);
    expect(state.task, 'a picked-over patch takes no time').toBeNull();
    expect(count(state, 'plant', 0)).toBe(got);
    state.tick += 10 * DAY;
    expect(pickOption(state, world)?.spent).toBeUndefined();
  });

  it('berries go out of season after the first month', () => {
    const { state, world } = setup(patch(0), deal('nourishing'));
    state.tick = 31 * DAY;
    expect(pickOption(state, world)?.spent).toBe('out of season');
    step(state, world, [{ t: state.tick, c: 'act', action: 'pick', tile: FRONT }]);
    expect(state.task).toBeNull();
    expect(count(state, 'plant', 0)).toBe(0);
  });

  it('what does not fit is set down at the survivor\'s feet', () => {
    const { state, world } = setup(patch(0), deal('nourishing'));
    while (state.inventory.length < 8) give(state, 'stone', 1, state.inventory.length);
    give(state, 'stone', 99, 0);
    const before = state.inventory.map((i) => ({ ...i }));
    const ev = act(state, world, 'pick', FRONT);
    expect(state.inventory).toEqual(before);
    const st = state.stashes.find((t) => t.x === state.player.x && t.y === state.player.y);
    expect(st?.items).toEqual([expect.objectContaining({ k: 'plant', d: 0 })]);
    expect(st!.items[0]!.n).toBeGreaterThanOrEqual(2);
    expect(ev.some((e) => e.type === 'say' && /set them down at/.test(e.text))).toBe(true);
  });

  for (const o of ['nourishing', 'poor', 'sickening', 'deadly'] as const) {
    it(`a taste of a ${o} plant is survivable and tells something`, () => {
      const { state, world } = setup(undefined, deal(o));
      give(state, 'plant', 1, 0, 0);
      use(state, world, 'taste', state.inventory.findIndex((i) => i.k === 'plant'));
      run(state, world, 4 * 60 * MIN);
      expect(state.over).toBeNull();
      const f = fact(state, 'plant', 0)!;
      if (o === 'nourishing' || o === 'poor') expect(f).toMatchObject({ level: 'suspected', value: 'safe' });
      else expect(f).toMatchObject({ level: 'known', value: o });
    });
  }

  it('a full portion of the deadly plant kills', () => {
    const { state, world } = setup(undefined, deal('deadly'));
    state.vitals.hydration = 100;
    give(state, 'plant', 1, 0, 0);
    use(state, world, 'eat', state.inventory.findIndex((i) => i.k === 'plant'));
    run(state, world, 2 * DAY);
    expect(state.over?.cause).toBe('deadly-poisoning');
  });

  it('eating a nourishing plant feeds and makes it known', () => {
    const { state, world } = setup(undefined, deal('nourishing'));
    state.vitals.nutrition = 30;
    give(state, 'plant', 2, 0, 0);
    use(state, world, 'eat', state.inventory.findIndex((i) => i.k === 'plant'));
    expect(state.vitals.nutrition).toBeGreaterThan(36);
    run(state, world, 40 * MIN);
    expect(fact(state, 'plant', 0)).toMatchObject({ level: 'known', value: 'nourishing' });
  });

  it('watching a patch in daylight: jays eat the safe ones', () => {
    const safe = setup(patch(0), deal('poor'));
    act(safe.state, safe.world, 'watch', FRONT);
    expect(fact(safe.state, 'plant', 0)).toMatchObject({ level: 'suspected', value: 'safe' });
    const bad = setup(patch(0), deal('sickening'));
    act(bad.state, bad.world, 'watch', FRONT);
    expect(fact(bad.state, 'plant', 0)).toMatchObject({ level: 'suspected', value: 'unsafe' });
  });

  it('a known fact is never downgraded by a later suspicion', () => {
    const { state, world } = setup(patch(0), deal('nourishing'));
    give(state, 'plant', 1, 0, 0);
    use(state, world, 'eat', state.inventory.findIndex((i) => i.k === 'plant'));
    run(state, world, 40 * MIN);
    act(state, world, 'watch', FRONT);
    expect(fact(state, 'plant', 0)!.level).toBe('known');
  });
});

describe('floor foods (SPEC 6.6: always the same)', () => {
  it('cattail roots from reeds, shellfish from the shallows', () => {
    const { state, world } = setup((w) => {
      w.terrain[FRONT] = T.reeds;
      w.terrain[idx(128, 128)] = T.shallows;
    });
    act(state, world, 'dig-cattail', FRONT);
    expect(count(state, 'cattail-root')).toBeGreaterThan(0);
    act(state, world, 'feel-shallows', idx(128, 128));
    expect(count(state, 'crayfish') + count(state, 'mussels')).toBeGreaterThan(0);
    expect(state.player.wet).toBeGreaterThan(80);
  });

  it('nothing to forage in the dark', () => {
    const { state, world } = setup((w) => (w.terrain[FRONT] = T.reeds));
    state.tick = (24 * 60 - START_MINUTE) * MIN; // midnight
    step(state, world, [{ t: state.tick, c: 'act', action: 'dig-cattail', tile: FRONT }]);
    expect(state.task).toBeNull();
  });

  it('food spoils', () => {
    const { state, world } = setup();
    give(state, 'crayfish', 2, undefined, 0);
    run(state, world, 2 * DAY);
    expect(count(state, 'crayfish')).toBe(0);
  });
});

describe('inventory', () => {
  it('stacks, and stops at the slot and weight limits', () => {
    const { state } = setup();
    state.inventory = [];
    expect(give(state, 'pine-nuts', 20)).toBe(20);
    expect(state.inventory.length).toBe(3);
    expect(give(state, 'firewood', 100)).toBeLessThan(100);
    expect(take(state, 'pine-nuts', 5)).toBe(true);
    expect(count(state, 'pine-nuts')).toBe(15);
  });

  it('drops to the ground and picks back up', () => {
    const { state, world } = setup();
    give(state, 'stick', 3);
    const slot = state.inventory.findIndex((i) => i.k === 'stick');
    use(state, world, 'drop', slot);
    expect(count(state, 'stick')).toBe(0);
    expect(state.stashes).toHaveLength(1);
    expect(availableActions(state, world).some((a) => a.action === 'pick-up')).toBe(true);
    act(state, world, 'pick-up', idx(128, 128));
    expect(count(state, 'stick')).toBe(3);
    expect(state.stashes).toHaveLength(0);
  });

  it("the kid's own tool is never set down (2026-11-29)", () => {
    const { state, world } = setup();
    const HERE = idx(128, 128);
    const tool = state.protagonist.tool;
    const slot = state.inventory.findIndex((i) => i.k === tool);
    expect(slot).toBeGreaterThanOrEqual(0);
    expect(itemActions(state, world, slot).some((a) => a.action === 'drop')).toBe(false);
    step(state, world, [{ t: state.tick, c: 'stow', store: 'ground', tile: HERE, slot, n: 1 }]);
    expect(count(state, tool)).toBe(1);
    // A second one found can go.
    give(state, tool, 1);
    use(state, world, 'drop', state.inventory.findIndex((i) => i.k === tool));
    expect(count(state, tool)).toBe(1);
  });

  it('a pile is gone through a kind at a time, as many as asked, and some of a stack put down (2026-11-28)', () => {
    const { state, world } = setup();
    const HERE = idx(128, 128);
    give(state, 'stick', 5);
    give(state, 'pine-nuts', 4);
    const sticks = state.inventory.findIndex((i) => i.k === 'stick');
    // Two of the sticks down, then all the nuts.
    step(state, world, [{ t: state.tick, c: 'stow', store: 'ground', tile: HERE, slot: sticks, n: 2 }]);
    expect(count(state, 'stick')).toBe(3);
    step(state, world, [{ t: state.tick, c: 'stow', store: 'ground', tile: HERE, slot: state.inventory.findIndex((i) => i.k === 'pine-nuts'), n: 4 }]);
    expect(state.stashes[0]!.items).toEqual([
      { k: 'stick', n: 2 },
      { k: 'pine-nuts', n: 4 },
    ]);
    // A right-click on the pile goes through it rather than taking it all.
    expect(availableActions(state, world).find((a) => a.action === 'sort-pile' && a.tile === HERE)).toBeTruthy();
    expect(act(state, world, 'sort-pile', HERE)).toContainEqual({ type: 'sort', store: 'ground', tile: HERE });
    expect(count(state, 'pine-nuts')).toBe(0);
    // One nut back, then the rest; the pile keeps the sticks.
    step(state, world, [{ t: state.tick, c: 'fetch', store: 'ground', tile: HERE, k: 'pine-nuts', n: 1 }]);
    expect(count(state, 'pine-nuts')).toBe(1);
    step(state, world, [{ t: state.tick, c: 'fetch', store: 'ground', tile: HERE, k: 'pine-nuts', n: 99 }]);
    expect(count(state, 'pine-nuts')).toBe(4);
    expect(state.stashes[0]!.items).toEqual([{ k: 'stick', n: 2 }]);
    // Not from a pile out of reach.
    state.stashes.push({ x: 140, y: 140, items: [{ k: 'stone', n: 1, d: 0 }] });
    step(state, world, [{ t: state.tick, c: 'fetch', store: 'ground', tile: idx(140, 140), k: 'stone', d: 0, n: 1 }]);
    expect(count(state, 'stone')).toBe(0);
  });

  it('the woodpile takes only firewood, up to what it holds; the cache only food (2026-11-28)', () => {
    const { state, world } = setup();
    state.builds.push({ kind: 'woodpile', x: 128, y: 129, items: [{ k: 'firewood', n: 20, d: 1 }] });
    give(state, 'firewood', 6, 1);
    give(state, 'stick', 2);
    const wood = state.inventory.findIndex((i) => i.k === 'firewood');
    step(state, world, [{ t: state.tick, c: 'stow', store: 'woodpile', tile: FRONT, slot: state.inventory.findIndex((i) => i.k === 'stick'), n: 2 }]);
    expect(count(state, 'stick')).toBe(2);
    step(state, world, [{ t: state.tick, c: 'stow', store: 'woodpile', tile: FRONT, slot: wood, n: 6 }]);
    expect(count(state, 'firewood')).toBe(2);
    expect(state.builds[0]!.items).toEqual([{ k: 'firewood', n: 24, d: 1 }]);
    step(state, world, [{ t: state.tick, c: 'fetch', store: 'woodpile', tile: FRONT, k: 'firewood', d: 1, n: 3 }]);
    expect(count(state, 'firewood')).toBe(5);
    expect(state.builds[0]!.items).toEqual([{ k: 'firewood', n: 21, d: 1 }]);
    // No woodpile there: nothing.
    state.builds = [{ kind: 'cache', x: 128, y: 129, items: [] }];
    step(state, world, [{ t: state.tick, c: 'stow', store: 'woodpile', tile: FRONT, slot: 0, n: 1 }]);
    give(state, 'pine-nuts', 3);
    step(state, world, [{ t: state.tick, c: 'stow', store: 'cache', tile: FRONT, slot: state.inventory.findIndex((i) => i.k === 'firewood'), n: 1 }]);
    step(state, world, [{ t: state.tick, c: 'stow', store: 'cache', tile: FRONT, slot: state.inventory.findIndex((i) => i.k === 'pine-nuts'), n: 2 }]);
    expect(state.builds[0]!.items).toEqual([{ k: 'pine-nuts', n: 2 }]);
    expect(count(state, 'firewood')).toBe(5);
  });

  it('offers eating and tasting for the right things', () => {
    const { state, world } = setup();
    give(state, 'plant', 1, 2, 0);
    give(state, 'stick', 1);
    const plant = itemActions(state, world, state.inventory.findIndex((i) => i.k === 'plant')).map((a) => a.action);
    const stick = itemActions(state, world, state.inventory.findIndex((i) => i.k === 'stick')).map((a) => a.action);
    expect(plant).toEqual(expect.arrayContaining(['eat', 'taste', 'drop']));
    expect(stick).not.toContain('eat');
  });
});

describe('starting facts (SPEC 6.6)', () => {
  it('every background but City kid starts with one valley fact', () => {
    for (const bg of ['scout', 'angler', 'hunter', 'farm', 'runner', 'reader']) {
      const { state } = setup(undefined, undefined, { background: bg });
      expect(state.known.facts.filter((f) => f.level === 'known'), bg).toHaveLength(1);
    }
    expect(setup(undefined, undefined, { background: 'city' }).state.known.facts).toHaveLength(0);
  });

  it('the angler knows the foul water', () => {
    const { state } = setup(undefined, (r) => (r.water = ['usual', 'usual', 'foul']), { background: 'angler' });
    expect(fact(state, 'water', 2)).toMatchObject({ level: 'known', value: 'foul' });
  });
});

describe('saves and run codes', () => {
  it('a saved run carries on exactly as if it had never stopped', () => {
    const a = setup();
    const b = setup();
    const cmds: Command[] = [
      { t: 3, c: 'move', dir: 1 },
      { t: 200, c: 'halt' },
      { t: 400, c: 'sleep', minutes: 30, awake: true },
    ];
    runTo(a.state, a.world, cmds, 300);
    const saved = JSON.parse(JSON.stringify(toRecord(a.state)));
    const back = restore(saved, dealRules('flat'));
    back.rules = a.state.rules;
    runTo(back, a.world, cmds, 1200);
    runTo(b.state, b.world, cmds, 1200);
    expect(stateHash(back)).toBe(stateHash(b.state));
  });

  it('a save from before the valleys changed is refused, not loaded into a different valley', () => {
    const { state } = setup();
    const rec = JSON.parse(JSON.stringify(toRecord(state)));
    expect(() => migrate({ ...rec, schema: SCHEMA - 1 })).toThrow(/older version/);
    expect(migrate(rec).schema).toBe(SCHEMA);
  });

  it('a run code holds the seed and the protagonist', () => {
    const p = candidate('some seed', 4);
    expect(decodeRun(encodeRun('some seed', p))).toEqual({ seed: 'some seed', protagonist: p });
    expect(decodeRun(encodeRun('Ünïcødé ✓', p))?.seed).toBe('Ünïcødé ✓');
    expect(decodeRun('first-light')).toBeNull();
    expect(decodeRun('SL1.%%%')).toBeNull();
  });
});

describe('the cold: hypothermia and frostbite (2026-11-28)', () => {
  const freezing = { feel: -12, fire: 0, wind: 0.6, shelterWind: 0, asleep: false };
  const byFire = { feel: 20, fire: 1, wind: 0, shelterWind: 0, asleep: false };
  const minutes = (state: GameState, world: World, ctx: typeof freezing, n: number) => {
    const ev: SimEvent[] = [];
    let harm = 0;
    for (let k = 0; k < n; k++) harm += coldMinute(state, world, ctx, ev);
    return { ev, harm };
  };

  it('hypothermia follows the warmth down, makes work clumsy, and eases only slowly once warm', () => {
    const { state, world } = setup();
    const before = clumsyFactor(state);
    state.vitals.warmth = 5;
    minutes(state, world, freezing, 1);
    const hypo = state.conditions.find((c) => c.id === 'hypothermia')!;
    expect(hypo.sev).toBeGreaterThan(60);
    expect(clumsyFactor(state)).toBeGreaterThan(before * 1.6);
    expect(state.memory['cold-pend:hypothermia']).toBe(1);
    state.vitals.warmth = 60;
    minutes(state, world, byFire, 30);
    expect(state.conditions.some((c) => c.id === 'hypothermia'), 'not gone in half an hour').toBe(true);
    const { ev } = minutes(state, world, byFire, 120);
    expect(state.conditions.some((c) => c.id === 'hypothermia')).toBe(false);
    expect(state.log.some((l) => /deep cold/.test(l.text))).toBe(true);
    void ev;
  });

  it('at its worst, sleeping out in it without a fire harms on top of the cold', () => {
    const { state, world } = setup();
    state.vitals.warmth = 1;
    expect(minutes(state, world, { ...freezing, asleep: true }, 10).harm).toBeGreaterThan(0.5);
    expect(minutes(state, world, { ...freezing, asleep: true, fire: 1 }, 10).harm).toBe(0);
    expect(state.memory['cold-pend:hypothermia-severe']).toBe(1);
  });

  it('frostbite goes cold, numb, then frostbitten; warms away as frostnip but heals only slowly once bitten', () => {
    const { state, world } = setup();
    minutes(state, world, freezing, 240);
    const hands = state.conditions.find((c) => c.id === 'frostbite-hands')!;
    expect(hands.sev).toBeGreaterThan(35);
    expect(state.memory['cold-pend:numb-hands']).toBe(1);
    // Frostnip, caught in time: an hour by a fire and it's gone.
    hands.sev = 40;
    minutes(state, world, byFire, 90);
    expect(state.conditions.some((c) => c.id === 'frostbite-hands')).toBe(false);
    // Bitten: a night by the fire barely touches it.
    minutes(state, world, freezing, 600);
    expect(state.memory['frost-bitten-hands']).toBe(1);
    const bitten = state.conditions.find((c) => c.id === 'frostbite-hands')!.sev;
    minutes(state, world, byFire, 600);
    expect(state.conditions.find((c) => c.id === 'frostbite-hands')!.sev).toBeGreaterThan(bitten - 10);
  });

  it('wet hands and feet freeze faster; warm layers slow it; the feet freeze wading in icy water', () => {
    const dry = setup();
    minutes(dry.state, dry.world, freezing, 120);
    const wet = setup();
    wet.state.player.wet = 100;
    minutes(wet.state, wet.world, freezing, 120);
    const sev = (s: GameState, id: string) => s.conditions.find((c) => c.id === id)?.sev ?? 0;
    expect(sev(wet.state, 'frostbite-feet')).toBeGreaterThan(sev(dry.state, 'frostbite-feet') * 1.5);
    const layered = setup();
    give(layered.state, 'warm-layers', 1);
    minutes(layered.state, layered.world, freezing, 120);
    expect(sev(layered.state, 'frostbite-hands')).toBeLessThan(sev(dry.state, 'frostbite-hands') * 0.6);
    const wading = setup((w) => (w.terrain[idx(128, 128)] = T.stream));
    minutes(wading.state, wading.world, { ...freezing, feel: 1 }, 120);
    expect(sev(wading.state, 'frostbite-feet')).toBeGreaterThan(10);
  });

  it('bad frostbite leaves the hands clumsy for good, and freezing again after a thaw makes it worse', () => {
    const { state, world } = setup();
    minutes(state, world, { ...freezing, feel: -25, wind: 1 }, 600);
    expect(lastingFrost(state, 'hands')).toBeGreaterThan(0);
    const hands = state.conditions.find((c) => c.id === 'frostbite-hands')!;
    hands.sev = 70;
    minutes(state, world, byFire, 10);
    expect(state.memory['frost-thawed-hands']).toBe(1);
    const thawed = hands.sev;
    minutes(state, world, freezing, 1);
    expect(hands.sev).toBeGreaterThan(thawed + 9);
    // However it heals, some stays.
    state.conditions = state.conditions.filter((c) => c !== hands);
    expect(clumsyFactor(state)).toBeGreaterThan(1);
  });

  it('what falls is snow wherever it is freezing, not only below the snowline', () => {
    const { state, world } = setup((w) => w.band.fill(3));
    state.weather.f = state.weather.f.map(() => ALL.indexOf('rain'));
    // Day 2, the small hours, on the peaks: well below freezing, long before the snowline comes down.
    state.tick = DAY + 15 * 60 * MIN;
    expect(weatherNow(state, world).snow).toBe(true);
    const low = setup((w) => w.band.fill(0));
    low.state.weather.f = state.weather.f;
    low.state.tick = DAY + 3 * 60 * MIN;
    expect(weatherNow(low.state, low.world).snow, 'a summer afternoon on the valley floor').toBe(false);
  });
});
