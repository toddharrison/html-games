// The user's playtest notes of 2026-11-29 that reached the simulation: making things from what lies at the
// feet, choosing the wood that goes on the fire, work that's never undone at a click, waiting out the rain
// under cover, what's eaten said once, every animal seen in the notes, and the slip agreeing with a thought.

import { describe, expect, it } from 'vitest';
import { HOUR, MIN } from '../src/content/balance.ts';
import { FEELINGS, feltBelow } from '../src/content/feelings.ts';
import { availableActions } from '../src/sim/actions.ts';
import { sawAnimal } from '../src/sim/animals.ts';
import { craftOptions, makeBook, siteAt } from '../src/sim/craft.ts';
import { count, drop, give, stashAt, toHand } from '../src/sim/inventory.ts';
import { fact } from '../src/sim/knowledge.ts';
import { newGame } from '../src/sim/newGame.ts';
import { candidate } from '../src/sim/protagonist.ts';
import { dealRules, type Rules } from '../src/sim/rules.ts';
import type { Animal, GameState, SimEvent } from '../src/sim/state.ts';
import { step } from '../src/sim/step.ts';
import { idx, type World } from '../src/sim/world.ts';
import { lookAt, lookHint } from '../src/ui/look.ts';
import { calm, flatWorld } from './sample.ts';

const FRONT = idx(128, 129);

function setup(rules?: (r: Rules) => void): { s: GameState; w: World } {
  const w = flatWorld();
  const r = dealRules('flat');
  rules?.(r);
  const s = newGame('flat', { ...candidate('flat', 0), background: 'city', trait: 'restless', tool: 'hatchet', pockets: [] }, w, r);
  s.vitals = { health: 100, hydration: 100, nutrition: 100, rest: 100, warmth: 100, morale: 60 };
  s.animals = [];
  calm(s);
  return { s, w };
}

function run(s: GameState, w: World, ticks: number): SimEvent[] {
  const all: SimEvent[] = [];
  for (let k = 0; k < ticks && !s.over; k++) all.push(...step(s, w, []));
  return all;
}

/** Do an action to the tile in front and see it through. */
function act(s: GameState, w: World, action: string, tile = FRONT): SimEvent[] {
  const ev = step(s, w, [{ t: s.tick, c: 'act', action, tile }]);
  if (!s.task) throw new Error(`${action} did not start: ${availableActions(s, w).map((a) => a.action).join(', ')}`);
  for (let k = 0; s.task && k < 100000; k++) ev.push(...step(s, w, []));
  return ev;
}

const said = (ev: SimEvent[], part: string) => ev.some((e) => e.type === 'say' && e.text.includes(part));

describe("making things from what's on the ground at the feet", () => {
  it('a thing made in the hands uses what lies there, before what is carried', () => {
    const { s, w } = setup();
    s.known.techniques.push('snare');
    const { x, y } = s.player;
    drop(s, x, y, { k: 'cord', n: 1 });
    give(s, 'stick', 2);
    drop(s, x, y, { k: 'stick', n: 1 });
    expect(count(s, 'cord')).toBe(0);
    expect(toHand(s, 'cord')).toBe(1);
    expect(craftOptions(s, w).find((o) => o.recipe === 'snare')!.missing).toBe('');
    step(s, w, [{ t: s.tick, c: 'craft', recipe: 'snare' }]);
    expect(s.task?.action).toBe('craft:snare');
    run(s, w, HOUR);
    expect(count(s, 'snare')).toBe(2);
    // The cord and the stick on the ground went into it; the carried sticks are still carried.
    expect(stashAt(s, x, y)).toBeNull();
    expect(count(s, 'stick')).toBe(2);
  });

  it("the Make page ticks off a build's parts that lie at the feet, and a site in front takes them", () => {
    const { s, w } = setup();
    const { x, y } = s.player;
    drop(s, x, y, { k: 'stick', n: 8 });
    give(s, 'boughs', 4);
    const leanTo = makeBook(s, w).find((e) => e.id === 'build:lean-to')!;
    expect(leanTo.parts.map((p) => p.have)).toEqual([8, 4]);
    act(s, w, 'place:lean-to');
    expect(siteAt(s, FRONT)).toBeNull();
    expect(s.builds.some((b) => b.kind === 'lean-to')).toBe(true);
    expect(stashAt(s, x, y)).toBeNull();
    expect(count(s, 'boughs')).toBe(0);
  });

  it("what's two tiles off is not to hand", () => {
    const { s, w } = setup();
    s.known.techniques.push('snare');
    drop(s, s.player.x + 2, s.player.y, { k: 'cord', n: 1 });
    give(s, 'stick', 1);
    expect(craftOptions(s, w).find((o) => o.recipe === 'snare')!.missing).toBe('1 cord');
  });
});

describe('the fire takes the wood chosen', () => {
  function lit() {
    const { s, w } = setup((r) => {
      r.woods[0] = 'quick';
      r.woods[2] = 'long-burning';
    });
    s.fires.push({ x: 128, y: 129, fuel: 30, coals: 0, banked: false, smoke: 0, signal: false });
    return { s, w };
  }
  const rows = (s: GameState, w: World) => availableActions(s, w).filter((o) => o.action.startsWith('feed-'));

  it('with nothing to burn, sticks and wood are on the list greyed out', () => {
    const { s, w } = lit();
    expect(rows(s, w).map((o) => [o.action, o.spent])).toEqual([
      ['feed-stick', 'no sticks'],
      ['feed-firewood', 'no firewood'],
    ]);
  });

  it('each kind of firewood carried has its own row, and the one chosen is the one burned', () => {
    const { s, w } = lit();
    give(s, 'firewood', 2, 0);
    give(s, 'firewood', 2, 2);
    give(s, 'stick', 1);
    expect(rows(s, w).map((o) => o.action)).toEqual(['feed-stick', 'feed-wood:0', 'feed-wood:2']);
    expect(rows(s, w).every((o) => !o.spent)).toBe(true);
    act(s, w, 'feed-wood:2');
    expect(count(s, 'firewood', 2)).toBe(1);
    expect(count(s, 'firewood', 0)).toBe(2);
  });

  it('a wood the kid knows says how it burns on its row', () => {
    const { s, w } = lit();
    give(s, 'firewood', 1, 2);
    s.known.facts.push({ key: 'wood:2', level: 'known', value: 'long-burning', how: 'burned', tick: 0 });
    expect(rows(s, w).find((o) => o.action === 'feed-wood:2')!.label).toMatch(/\(burns long\)$/);
  });
});

describe('a right click asks', () => {
  it("taking up the fire's ring is never the thing done at a click, even alone", () => {
    const { s, w } = setup();
    s.builds.push({ kind: 'fire-lay', x: 128, y: 129, items: [] });
    const l = lookAt(s, w, 128, 129)!;
    // An empty ring: lay it or light it (nothing carried for either, so greyed out), or take the stones up.
    expect(l.options.map((o) => [o.action, !!o.spent])).toEqual([
      ['lay-fire', true],
      ['take-ring', false],
      ['fire-light', true],
    ]);
    expect(l.only).toBeNull();
    expect(lookHint(l)).toBe('right-click to choose');
    expect(l.options.find((o) => o.action === 'take-ring')!.careful).toBe(true);
  });

  it('one thing to do, and nothing else that could be, is done at the click', () => {
    const { s, w } = setup();
    s.builds.push({ kind: 'lean-to', x: 130, y: 128 });
    const l = lookAt(s, w, 130, 128)!;
    expect(l.only?.action).toBe('lie-in');
    expect(lookHint(l)).toBe('right-click: Rest or sleep in the lean-to…');
  });
});

describe('waiting out the weather under cover', () => {
  it('the kid sits until it stops, then gets up', () => {
    const { s, w } = setup();
    s.dev = { safe: false, sky: { rain: 0.8 } };
    const ev = step(s, w, [{ t: s.tick, c: 'sleep', minutes: 6 * 60, awake: true, dry: true }]);
    expect(said(ev, 'wait out the weather')).toBe(true);
    expect(s.sleep).toMatchObject({ awake: true, dry: true });
    run(s, w, 40 * MIN);
    expect(s.sleep).not.toBeNull();
    s.dev = { safe: false, sky: { rain: 0 } };
    const after = run(s, w, 2 * MIN);
    expect(s.sleep).toBeNull();
    expect(said(after, 'It had stopped')).toBe(true);
  });

  it('an ordinary rest carries on though the rain stops', () => {
    const { s, w } = setup();
    s.dev = { safe: false, sky: { rain: 0 } };
    step(s, w, [{ t: s.tick, c: 'sleep', minutes: 60, awake: true }]);
    run(s, w, 10 * MIN);
    expect(s.sleep).not.toBeNull();
  });
});

describe('what eating a plant does is said once', () => {
  it('the first handful says so and is learned; the next says nothing more', () => {
    const { s, w } = setup((r) => (r.plants[0] = 'nourishing'));
    give(s, 'plant', 4, 0);
    const eat = () => {
      const ev = step(s, w, [{ t: s.tick, c: 'use', action: 'eat', slot: s.inventory.findIndex((i) => i.k === 'plant') }]);
      ev.push(...run(s, w, 40 * MIN));
      return ev;
    };
    expect(said(eat(), 'good food')).toBe(true);
    expect(fact(s, 'plant', 0)).toMatchObject({ level: 'known', value: 'nourishing' });
    const again = eat();
    expect(count(s, 'plant', 0)).toBe(2);
    expect(said(again, 'good food')).toBe(false);
  });
});

describe('every animal seen goes in the notes', () => {
  const animal = (kind: Animal['kind'], x: number, y: number, id: number): Animal => ({ id, kind, x, y, hx: x, hy: y, mode: 'wander', t: 500, timer: 0, gone: 0, tx: -1, ty: -1, mark: 0, bull: false });

  it('a jay in plain view is noted within a minute; a hare far out of sight is not', () => {
    const { s, w } = setup();
    s.animals = [animal('jay', 131, 128, 1), animal('hare', 200, 200, 2)];
    expect(sawAnimal(s, 'jay')).toBe(false);
    run(s, w, 2 * MIN);
    expect(sawAnimal(s, 'jay')).toBe(true);
    expect(sawAnimal(s, 'hare')).toBe(false);
  });

  it('a grouse sitting tight a few tiles off is not seen', () => {
    const { s, w } = setup();
    s.animals = [animal('grouse', 133, 128, 1)];
    run(s, w, 2 * MIN);
    expect(sawAnimal(s, 'grouse')).toBe(false);
  });
});

describe('the slip in the corner agrees with a thought', () => {
  it('a body thought comes only once the slip has a word for it', () => {
    // The level where the kid first thinks "I'm hungry" (or thirsty) is where the slip first says so.
    for (const key of ['nutrition', 'hydration'] as const) {
      const words = FEELINGS.find((f) => f.key === key)!.words;
      const word = (v: number) => words.find(([below]) => v < below)?.[1] ?? null;
      expect(word(feltBelow(key) - 1)).not.toBeNull();
      expect(word(feltBelow(key))).toBeNull();
    }
  });

  it('hungry: the thought, and the slip saying so', () => {
    const { s, w } = setup();
    s.vitals.nutrition = feltBelow('nutrition') - 2;
    s.tick = 1000;
    const ev = run(s, w, 2 * HOUR);
    expect(ev.some((e) => e.type === 'thought' && /stomach/.test(e.text))).toBe(true);
  });
});
