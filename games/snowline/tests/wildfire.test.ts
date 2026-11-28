// Lightning and wildfire (sim/wildfire.ts, 2026-11-28): a strike sets a tree near the survivor burning; in a
// dry spell with no rain the fire spreads to the trees beside it; it burns out, leaving the tree burnt; and
// it gives light, warmth, embers, and smoke for a search aircraft.

import { describe, expect, it } from 'vitest';
import { MIN } from '../src/content/balance.ts';
import { F } from '../src/content/terrain.ts';
import { newGame } from '../src/sim/newGame.ts';
import { candidate } from '../src/sim/protagonist.ts';
import { dealRules } from '../src/sim/rules.ts';
import type { GameState, SimEvent } from '../src/sim/state.ts';
import { canEnter } from '../src/sim/step.ts';
import { lightsOf, warmthNear } from '../src/sim/surroundings.ts';
import { ALL } from '../src/sim/weather.ts';
import { burningAt, burntAt, lightningTree, WILD_ACTIONS, wildMinute } from '../src/sim/wildfire.ts';
import { idx, type World } from '../src/sim/world.ts';
import { flatWorld } from './sample.ts';

/** A flat valley with a stand of conifers east of the survivor (columns 134–160, rows 120–136), dry weather, day 20. */
function setup(weather = 'clear'): { s: GameState; w: World } {
  const w = flatWorld();
  for (let y = 120; y <= 136; y++) for (let x = 134; x <= 160; x++) w.feature[idx(x, y)] = F.conifer;
  const s = newGame('flat', candidate('flat', 0), w, dealRules('flat'));
  s.animals = [];
  s.weather.f = s.weather.f.map(() => ALL.indexOf(weather as (typeof ALL)[number]));
  s.tick += 19 * 24 * 60 * MIN;
  return { s, w };
}

/** Strike until lightning hits a tree (each flash has only a chance). */
function strike(s: GameState, w: World): SimEvent[] {
  const ev: SimEvent[] = [];
  for (let k = 0; k < 500 && !s.wild?.burning.length; k++) lightningTree(s, w, ev);
  return ev;
}

function minutes(s: GameState, w: World, n: number): SimEvent[] {
  const ev: SimEvent[] = [];
  for (let k = 0; k < n; k++) {
    s.tick += MIN;
    wildMinute(s, w, ev);
  }
  return ev;
}

describe('lightning and wildfire', () => {
  it('a strike sets a tree near the survivor burning, not right beside them, and says so', () => {
    const { s, w } = setup();
    const ev = strike(s, w);
    const f = s.wild!.burning[0]!;
    expect(w.feature[idx(f.x, f.y)]).toBe(F.conifer);
    expect(Math.max(Math.abs(f.x - s.player.x), Math.abs(f.y - s.player.y))).toBeGreaterThanOrEqual(3);
    expect(ev.some((e) => e.type === 'say')).toBe(true);
  });

  it('in a dry spell the fire spreads through the stand; then the trees burn out', () => {
    const { s, w } = setup('clear');
    strike(s, w);
    minutes(s, w, 6 * 60);
    const after6h = s.wild!.burning.length + Object.keys(s.wild!.burnt).length;
    expect(after6h).toBeGreaterThan(3);
    // Every tree burns out in the end, and stays burnt.
    s.weather.f = s.weather.f.map(() => ALL.indexOf('rain'));
    minutes(s, w, 24 * 60);
    expect(s.wild!.burning.length).toBe(0);
    const first = Number(Object.keys(s.wild!.burnt)[0]);
    expect(burntAt(s, first)).toBe(true);
  });

  it('in the rain it doesn’t spread, and burns out sooner', () => {
    const { s, w } = setup('rain');
    strike(s, w);
    const until0 = s.wild!.burning[0]!.until;
    minutes(s, w, 60);
    expect(s.wild!.burning.length + Object.keys(s.wild!.burnt).length).toBe(1);
    // An hour of steady rain takes half an hour more off its time.
    expect(s.wild!.burning[0]!.until).toBe(until0 - 30 * MIN);
  });

  it('a burning tree lights, warms, blocks the way, and gives embers to someone with bark', () => {
    const { s, w } = setup();
    strike(s, w);
    const f = s.wild!.burning[0]!;
    expect(lightsOf(s).some((l) => l.x === f.x && l.y === f.y)).toBe(true);
    expect(warmthNear(s, f.x - 1, f.y)).toBeGreaterThan(0.5);
    expect(canEnter(s, w, f.x, f.y)).toBe(false);
    const embers = WILD_ACTIONS.find((a) => a.id === 'tree-embers')!;
    const t = idx(f.x, f.y);
    s.inventory = [];
    expect(embers.offer(s, w, t, true)).toBeNull();
    s.inventory.push({ k: 'bark', n: 1 });
    expect(embers.offer(s, w, t, true)).toBeTruthy();
    embers.done(s, w, t, []);
    expect(s.inventory.some((i) => i.k === 'ember-pouch')).toBe(true);
    expect(burningAt(s, t)).toBeTruthy();
  });
});
