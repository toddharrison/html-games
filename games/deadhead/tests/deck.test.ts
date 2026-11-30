// The deck plan format and the Dray (SPEC 8.1-8.3, 8.9): the plan compiles, every room tile and station
// is where it should be, ladders meet, and every station and component can be reached from the start.

import { describe, expect, it } from 'vitest';
import { DRAY } from '../src/content/ships/dray.ts';
import type { DeckPlanData } from '../src/content/ships/format.ts';
import { newGame } from '../src/sim/newGame.ts';
import { canStand, compilePlan, getPlan, index, roomAt, stationAt, tileAt } from '../src/sim/deck.ts';
import { reachable } from '../src/sim/path.ts';

const plan = getPlan('dray');

describe('the Dray (SPEC 8.9)', () => {
  it('has two decks of one size', () => {
    expect(plan.decks).toBe(2);
    expect(plan.deckIds).toEqual(['upper', 'lower']);
  });

  it('is 38 m long', () => {
    expect(plan.h).toBe(38);
  });

  it('has six berths, and every station of SPEC 8.2 a hauler needs', () => {
    expect(plan.stations.filter((s) => s.kind === 'berth')).toHaveLength(6);
    for (const k of ['helm', 'console', 'engine', 'tiedown', 'hatch', 'stove', 'desk', 'cot', 'bench', 'lock']) {
      expect(plan.stations.some((s) => s.kind === k), k).toBe(true);
    }
  });

  it('puts every floor tile in exactly one room', () => {
    for (let i = 0; i < plan.tiles.length; i++) {
      const t = plan.tiles[i];
      if (t === 'floor' || t === 'ladder') expect(plan.roomOf[i], `tile ${i}`).toBeGreaterThanOrEqual(0);
    }
  });

  it('stands every station on a floor tile in a room, facing something solid', () => {
    for (const st of plan.stations) {
      expect(canStand(plan, st), st.id).toBe(true);
      expect(roomAt(plan, st), st.id).not.toBeNull();
      const [dx, dy] = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] }[st.facing];
      const faced = { deck: st.deck, x: st.x + dx!, y: st.y + dy! };
      expect(canStand(plan, faced), `${st.id} faces open floor`).toBe(false);
    }
  });

  it('gives every component but the hull a footprint and a place to work, facing it', () => {
    for (const c of plan.components) {
      if (c.id === 'hull') continue;
      expect(c.at && c.work, c.id).toBeTruthy();
      const w = c.work!;
      expect(canStand(plan, w), c.id).toBe(true);
      const [dx, dy] = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] }[w.facing];
      expect(plan.componentOn[index(plan, { deck: w.deck, x: w.x + dx!, y: w.y + dy! })], c.id).toBe(c.id);
    }
    expect(plan.components.map((c) => c.id).sort()).toEqual(newGame('deck').ship.components.map((c) => c.id).sort());
  });

  it('joins its ladders tile to tile between the decks', () => {
    let ladders = 0;
    for (let i = 0; i < plan.tiles.length; i++) {
      if (plan.tiles[i] !== 'ladder') continue;
      ladders++;
      const deck = Math.floor(i / (plan.w * plan.h));
      const r = i - deck * plan.w * plan.h;
      const n = { deck, x: r % plan.w, y: Math.floor(r / plan.w) };
      const other = tileAt(plan, { ...n, deck: deck === 0 ? 1 : 0 });
      expect(other, `ladder at deck ${deck} ${n.x},${n.y}`).toBe('ladder');
    }
    expect(ladders).toBe(4);
  });

  it('can reach every station and every component from where the captain starts', () => {
    const can = reachable(plan, plan.start);
    for (const st of plan.stations) expect(can[index(plan, st)], st.id).toBe(true);
    for (const c of plan.components) if (c.work) expect(can[index(plan, c.work)], c.id).toBe(true);
    for (let i = 0; i < plan.tiles.length; i++) if (plan.walkable[i]) expect(can[i], `tile ${i}`).toBe(true);
  });

  it('starts the captain in the cabin', () => {
    expect(roomAt(plan, plan.start)?.kind).toBe('cabin');
    expect(stationAt(plan, plan.start)).toBeNull();
  });

  it('seals the hull: no walkable tile touches the outside', () => {
    for (let i = 0; i < plan.tiles.length; i++) {
      if (!plan.walkable[i]) continue;
      const deck = Math.floor(i / (plan.w * plan.h));
      const r = i - deck * plan.w * plan.h;
      const x = r % plan.w;
      const y = Math.floor(r / plan.w);
      for (const [dx, dy] of [[0, 1], [1, 0], [0, -1], [-1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        expect(tileAt(plan, { deck, x: x + dx!, y: y + dy! }), `deck ${deck} ${x},${y}`).not.toBe('void');
      }
    }
  });
});

describe('the plan format (SPEC 8.1)', () => {
  const tiny = (rows: string[][], extra: Partial<DeckPlanData> = {}): DeckPlanData => ({
    id: 'tiny',
    decks: rows.map((r, i) => ({ id: `d${i}`, rows: r })),
    rooms: [],
    stations: [],
    components: [],
    start: { deck: 0, x: 1, y: 1 },
    ...extra,
  });

  it('refuses ragged rows, unknown tiles, and overlapping rooms', () => {
    expect(() => compilePlan(tiny([['###', '#.', '###']]))).toThrow(/wide/);
    expect(() => compilePlan(tiny([['###', '#?#', '###']]))).toThrow(/unknown/);
    const r = { kind: 'hold' as const, deck: 0, x: 1, y: 1, w: 1, h: 1 };
    expect(() => compilePlan(tiny([['###', '#.#', '###']], { rooms: [{ id: 'a', ...r }, { id: 'b', ...r }] }))).toThrow(/overlap/);
  });

  it('supports three decks and lifts', () => {
    const p = compilePlan(tiny([['###', '#L#', '###'], ['###', '#L#', '###'], ['###', '#L#', '###']]));
    expect(p.decks).toBe(3);
    const can = reachable(p, { deck: 0, x: 1, y: 1 });
    expect(can[index(p, { deck: 2, x: 1, y: 1 })]).toBe(true);
  });

  it('compiles the Dray from its data', () => {
    expect(compilePlan(DRAY).tiles.length).toBe(2 * 15 * 38);
  });
});
