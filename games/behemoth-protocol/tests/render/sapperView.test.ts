import { describe, expect, it } from 'vitest';
import type { SapperState } from '../../src/sim/entities';
import { BOARDER_DEPTH, BOARDING, boarderRide, chargeRing, fuseTrail, sapperLook } from '../../src/render/views/sapperView';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import { behemoth } from '../../src/render/lit/heights/behemoth';
import { carrier } from '../../src/render/lit/heights/carrier';
import { dreadnought } from '../../src/render/lit/heights/dreadnought';
import { lance } from '../../src/render/lit/heights/lance';
import { skimmer } from '../../src/render/lit/heights/skimmer';
import { strider } from '../../src/render/lit/heights/strider';
import { MINE_RING } from '../../src/render/views/mineView';

const state = (over: Partial<SapperState>): SapperState => ({ phase: 'wait', charge: true, t: 0, hx: 0, hy: 0, target: null, ...over });

describe('a sapper team as drawn (sapperLook)', () => {
  it('carries its charge on the ground, and is a plain team once it has set or laid it', () => {
    expect(sapperLook(undefined, 3, 0, 1.5)).toMatchObject({ key: 'sap_3', depth: 3, originX: 0.5, turn: 0 });
    expect(sapperLook(state({ phase: 'board' }), 2, 0, 1.5).key).toBe('sap_2');
    expect(sapperLook(state({ phase: 'stand', charge: false }), 3, 0, 1.5).key).toBe('sapx_3');
    expect(sapperLook(state({ phase: 'spent', charge: false }), 1, 0, 1.5).key).toBe('sapx_1');
  });

  it('climbs at the side facing in, from the ground up over the edge as the climb runs down, over the hull', () => {
    const start = sapperLook(state({ phase: 'climb', t: 1.5, hy: 20 }), 3, 0, 1.5);
    const end = sapperLook(state({ phase: 'climb', t: 0, hy: 20 }), 3, 0, 1.5);
    expect(start.depth).toBe(BOARDER_DEPTH);
    expect(start.key).toMatch(/^sap_climb_3_[ab]$/);
    // On the right-hand side (+y) it faces the hull's left; on the left-hand side, its right.
    expect(start.turn).toBeCloseTo(-Math.PI / 2);
    expect(sapperLook(state({ phase: 'climb', t: 1, hy: -20 }), 3, 0, 1.5).turn).toBeCloseTo(Math.PI / 2);
    // Its origin sits on the hull's edge: all of it outside at first, most of it over the deck at the end.
    expect(start.originX).toBe(1);
    expect(end.originX).toBeLessThan(0.5);
    expect(sapperLook(state({ phase: 'climb', t: 0.75, hy: 20 }), 3, 0, 1.5).originX).toBeGreaterThan(end.originX);
    // The figures scramble: two frames in turn.
    const frames = new Set([0, 0.1, 0.2, 0.3, 0.4].map((c) => sapperLook(state({ phase: 'climb', t: 1, hy: 20 }), 3, c, 1.5).key));
    expect(frames.size).toBe(2);
  });

  it('crosses the deck with its charge and works at the component, over the hull', () => {
    expect(sapperLook(state({ phase: 'deck', target: 'turret' }), 3, 0, 1.5)).toMatchObject({ key: 'sap_3', depth: BOARDER_DEPTH, originX: 0.5 });
    expect(sapperLook(state({ phase: 'set', target: 'turret', t: 2 }), 2, 0, 1.5)).toMatchObject({ key: 'sap_set_2', depth: BOARDER_DEPTH });
  });

  it('is drawn under the night veil (5.8), over the hull (5) and its drone shadows (5.2), under the drones (7)', () => {
    expect(BOARDER_DEPTH).toBeGreaterThan(5.2);
    expect(BOARDER_DEPTH).toBeLessThan(5.8);
  });
});

describe("a laid charge's warning ring (chargeRing)", () => {
  it("is the swept mine's pulse, swelling out to the charge's blast", () => {
    const radius = 24;
    const k = radius / MINE_RING.r1;
    expect(chargeRing(0, 0, radius).r).toBeCloseTo(MINE_RING.r0 * k);
    let last = chargeRing(0, 0, radius);
    for (let i = 1; i < 20; i++) {
      const at = chargeRing((i / 20) * MINE_RING.period, 0, radius);
      expect(at.r).toBeGreaterThan(last.r);
      expect(at.r).toBeLessThanOrEqual(radius);
      expect(at.alpha).toBeLessThan(last.alpha);
      last = at;
    }
    const again = chargeRing(3 + MINE_RING.period, 7, radius);
    expect(again.r).toBeCloseTo(chargeRing(3, 7, radius).r, 5);
  });
});

describe("the schematic's fuse (fuseTrail)", () => {
  const box = { x: 10, y: 20, w: 6, h: 4 };
  const perimeter = 2 * (box.w + box.h) - 4;
  const onRim = (p: { x: number; y: number }) =>
    (p.x === box.x || p.x === box.x + box.w - 1 || p.y === box.y || p.y === box.y + box.h - 1) && p.x >= box.x && p.x < box.x + box.w && p.y >= box.y && p.y < box.y + box.h;

  it('runs all the way round the part with the whole fuse left, and is gone when it is out', () => {
    const full = fuseTrail(box, 1);
    expect(full.length).toBe(perimeter);
    expect(new Set(full.map((p) => `${p.x},${p.y}`)).size).toBe(perimeter);
    expect(full.every(onRim)).toBe(true);
    expect(fuseTrail(box, 0)).toEqual([]);
  });

  it('burns down from its end: each step is a pixel beside the last, and a shorter fuse is the start of a longer one', () => {
    const full = fuseTrail(box, 1);
    for (let i = 1; i < full.length; i++) expect(Math.abs(full[i]!.x - full[i - 1]!.x) + Math.abs(full[i]!.y - full[i - 1]!.y)).toBe(1);
    const half = fuseTrail(box, 0.5);
    expect(half.length).toBe(Math.round(perimeter / 2));
    expect(half).toEqual(full.slice(0, half.length));
  });
});

describe('boarders under the light ride the hull they are on (boarderRide, BOARDING)', () => {
  // Each hull's own heights: its deck (where its guns sit), and the side a team climbs against.
  const own: Record<ChassisId, { deck: number; side: number }> = {
    class2: { deck: behemoth.deck, side: behemoth.track },
    lance: { deck: lance.deck, side: lance.edge },
    strider: { deck: strider.deck, side: strider.belly },
    skimmer: { deck: skimmer.deck, side: skimmer.hang },
    dreadnought: { deck: dreadnought.deck, side: dreadnought.track },
    carrier: { deck: carrier.deck, side: behemoth.track },
  };

  it.each(Object.keys(CHASSIS) as ChassisId[])("on the %s: on its deck and at a part at its deck's height, climbing at its side's, a set charge at its deck's", (id) => {
    expect(boarderRide(state({ phase: 'deck' }), id)).toBe(own[id].deck);
    expect(boarderRide(state({ phase: 'set' }), id)).toBe(own[id].deck);
    expect(boarderRide(state({ phase: 'climb', t: 1 }), id)).toBe(own[id].side);
    expect(BOARDING[id].deck).toBe(own[id].deck);
  });

  it('is not on any hull off it: on the ground, running, or spent', () => {
    for (const phase of ['wait', 'board', 'stand', 'spent'] as const) expect(boarderRide(state({ phase }), 'dreadnought')).toBeUndefined();
    expect(boarderRide(undefined, 'lance')).toBeUndefined();
  });
});
