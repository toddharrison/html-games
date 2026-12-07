// The deck plan format and its checks (SPEC 8.1, 8.2, 8.12), and the ships (SPEC 8.9): every class
// compiles and passes every check; decks of their own sizes share one frame; the roof is derived; use
// spots inside a fixture are walked to, never through; and each check catches what it is for.

import { describe, expect, it } from 'vitest';
import type { DeckPlanData, FixtureData } from '../src/content/ships/format.ts';
import { compilePlan, fixtureAt, index, roomAt, spots, tileAt } from '../src/sim/deck.ts';
import { checkPlan } from '../src/sim/plan.ts';
import { CARRIED, getPlan, PLANS } from '../src/sim/plans.ts';
import { findPath } from '../src/sim/path.ts';
import { newGame } from '../src/sim/newGame.ts';

const plan = getPlan('dray');

describe('the ships (SPEC 8.9)', () => {
  for (const id of Object.keys(PLANS)) {
    it(`${id} passes every check`, () => {
      expect(checkPlan(compilePlan(PLANS[id]!), CARRIED)).toEqual([]);
    });
  }

  it('each class has its decks and berths, in a squat footprint (SPEC 8.9)', () => {
    const berths = (id: string) => getPlan(id).fixtures.filter((f) => f.kind === 'bed' || f.kind === 'bunk').reduce((n, f) => n + f.use.length, 0);
    const want: Record<string, [number, number, number, number]> = { whippet: [1, 3, 23, 23], dray: [2, 6, 25, 27], bullock: [3, 9, 27, 29], sumpter: [2, 7, 25, 31], hackney: [2, 14, 24, 27], tun: [2, 5, 25, 31], mule: [1, 4, 27, 21], cutter: [1, 8, 25, 26], mastiff: [2, 12, 25, 28], palfrey: [1, 6, 21, 29] };
    for (const [id, [decks, beds, w, h]] of Object.entries(want)) {
      const p = getPlan(id);
      expect(p.decks, id).toBe(decks);
      expect(berths(id), id).toBe(beds);
      expect(p.w, id).toBeLessThanOrEqual(w);
      expect(p.h, id).toBeLessThanOrEqual(h);
      // Squat, not long: never more than two fifths longer than it is wide (a fifth, until 2026-12-06).
      expect(p.h / p.w, id).toBeLessThanOrEqual(1.4);
    }
  });

  it('the Dray has two decks, six berths, and every station a hauler needs', () => {
    expect(plan.decks).toBe(2);
    expect(plan.deckIds).toEqual(['upper', 'lower']);
    const berths = plan.fixtures.filter((f) => f.kind === 'bed' || f.kind === 'bunk').reduce((n, f) => n + f.use.length, 0);
    expect(berths).toBe(6);
    for (const k of ['helm', 'console', 'board', 'stove', 'desk', 'cot', 'bench', 'lock']) {
      expect(plan.fixtures.some((f) => f.kind === k), k).toBe(true);
    }
  });

  it('puts every floor tile of the Dray in exactly one room', () => {
    for (let i = 0; i < plan.tiles.length; i++) {
      const t = plan.tiles[i];
      if (t === 'floor' || t === 'ladder' || t === 'catwalk') expect(plan.roomOf[i], `tile ${i}`).toBeGreaterThanOrEqual(0);
    }
  });

  it('starts the captain in the cabin, on a tile of nothing', () => {
    expect(roomAt(plan, plan.start)?.kind).toBe('cabin');
    expect(fixtureAt(plan, plan.start)).toBeNull();
  });

  it('carries every component the run has', () => {
    const ids = newGame('deck').ship.components.map((c) => c.id).filter((c) => c !== 'hull');
    for (const c of ids) expect(plan.fixtures.some((f) => f.component === c), c).toBe(true);
  });
});

describe("the hold's bays (SPEC 8.2)", () => {
  for (const id of Object.keys(PLANS)) {
    it(`${id}: lanes reach every doorway, hatch, and station in the hold; the rest is cargo floor, never walked`, () => {
      const p = getPlan(id);
      const holds = p.rooms.flatMap((r, i) => (r.kind === 'hold' ? [i] : []));
      // A tanker's hold is her casks (SPEC 8.9.1): no hold to walk, and so no bays.
      const casks = p.fixtures.some((f) => f.kind === 'cargoTank');
      expect(holds.length > 0, id).toBe(!casks);
      if (casks) expect(p.bay.some(Boolean), id).toBe(false);
      for (const ri of holds) {
        const room = p.rooms[ri]!;
        let floor = 0;
        let bays = 0;
        for (let y = room.y - 1; y <= room.y + room.h; y++) for (let x = room.x - 1; x <= room.x + room.w; x++) {
          const n = { deck: room.deck, x, y };
          const i = index(p, n);
          if (p.bay[i]) {
            bays++;
            expect(p.roomOf[i]).toBe(ri);
            expect(tileAt(p, n)).toBe('floor');
            expect(p.walkable[i]).toBe(false);
          }
          if (p.roomOf[i] === ri && tileAt(p, n) === 'floor') floor++;
          if (tileAt(p, n) === 'door') expect(findPath(p, p.start, n), `${id} ${x},${y}`).not.toBeNull();
        }
        expect(bays).toBeGreaterThan(floor / 3);
        for (const f of p.fixtures) {
          if (f.external || roomAt(p, f)?.id !== room.id) continue;
          for (const sp of spots(f)) expect(findPath(p, p.start, sp), `${id} ${f.id}`).not.toBeNull();
        }
      }
    });
  }

  it('no room but a hold has bays', () => {
    for (const id of Object.keys(PLANS)) {
      const p = getPlan(id);
      p.bay.forEach((b, i) => {
        if (b) expect(p.rooms[p.roomOf[i]!]!.kind).toBe('hold');
      });
    }
  });
});

/** A small plan for the format's own tests. */
function tiny(decks: { rows: string[]; x?: number; y?: number }[], extra: Partial<DeckPlanData> = {}): DeckPlanData {
  return {
    id: 'tiny',
    decks: decks.map((d, i) => ({ id: `d${i}`, x: d.x ?? 0, y: d.y ?? 0, rows: d.rows })),
    rooms: [],
    fixtures: [],
    start: { deck: 0, x: 1, y: 1 },
    ...extra,
  };
}

const rules = (data: DeckPlanData) => checkPlan(compilePlan(data), []).map((p) => p.rule);

describe('the plan format (SPEC 8.1)', () => {
  it('places decks of different sizes in one frame, so ladders meet', () => {
    const p = compilePlan(tiny([{ rows: ['#####', '#.H.#', '#####'] }, { x: 1, y: 0, rows: ['###', '#H#', '#.#', '###'] }]));
    expect(p.w).toBe(5);
    expect(p.h).toBe(4);
    expect(tileAt(p, { deck: 1, x: 2, y: 1 })).toBe('ladder');
    expect(tileAt(p, { deck: 1, x: 0, y: 1 })).toBe('void');
    expect(findPath(p, { deck: 0, x: 1, y: 1 }, { deck: 1, x: 2, y: 2 })).not.toBeNull();
  });

  it('pads short rows with outside', () => {
    const p = compilePlan(tiny([{ rows: ['###', '#.#', '##'] }]));
    expect(tileAt(p, { deck: 0, x: 2, y: 2 })).toBe('void');
  });

  it('derives the roof where a deck has nothing over the next deck down', () => {
    const p = compilePlan(tiny([{ rows: ['###', '#.#', '###'] }, { rows: ['######', '#....#', '######'] }]));
    expect(p.roof[index(p, { deck: 0, x: 4, y: 1 })]).toBe(true);
    expect(p.roof[index(p, { deck: 0, x: 1, y: 1 })]).toBe(false);
    // The bottom deck has nothing below it, and its outside is just outside.
    expect(p.roof.slice(p.w * p.h).every((r) => !r)).toBe(true);
  });

  it('never walks the roof, superstructure, or an open tile', () => {
    const p = compilePlan(tiny([{ rows: ['#####', '#.~.#', '#####', ' %   '] }, { rows: ['#####', '#...#', '#####'] }]));
    expect(p.walkable[index(p, { deck: 0, x: 2, y: 1 })]).toBe(false);
    expect(p.walkable[index(p, { deck: 0, x: 1, y: 3 })]).toBe(false);
    expect(findPath(p, { deck: 0, x: 1, y: 1 }, { deck: 0, x: 3, y: 1 })).toBeNull();
  });

  it('walks to a use spot inside a fixture, never through it', () => {
    const bunk: FixtureData = { id: 'bunk', kind: 'bunk', deck: 0, x: 2, y: 1, shape: ['X'], use: [{ x: 0, y: 0, facing: 'w' }] };
    const p = compilePlan(tiny([{ rows: ['#####', '#...#', '#####'] }], { fixtures: [bunk] }));
    const spot = spots(bunk)[0]!;
    expect(p.useOnly[index(p, spot)]).toBe(true);
    expect(findPath(p, { deck: 0, x: 1, y: 1 }, spot)).toEqual([{ deck: 0, x: 2, y: 1 }]);
    // Blocked between the two ends of the room.
    expect(findPath(p, { deck: 0, x: 1, y: 1 }, { deck: 0, x: 3, y: 1 })).toBeNull();
    // And out again.
    expect(findPath(p, spot, { deck: 0, x: 1, y: 1 })).toEqual([{ deck: 0, x: 1, y: 1 }]);
  });
});

describe('the plan checks (SPEC 8.12)', () => {
  const box = ['#####', '#...#', '#...#', '#####'];

  it('passes a small sound plan', () => {
    expect(rules(tiny([{ rows: box }]))).toEqual([]);
  });

  it('finds unknown tiles, a hull open to the outside, and unreachable floor', () => {
    expect(rules(tiny([{ rows: ['###', '#?#', '###'] }]))).toContain('tile');
    expect(rules(tiny([{ rows: ['#####', '#....', '#####'] }]))).toContain('unsealed');
    expect(rules(tiny([{ rows: ['#####', '#.#.#', '#####'] }]))).toContain('unreachable');
    expect(rules(tiny([{ rows: box }], { start: { deck: 0, x: 0, y: 0 } }))).toContain('startBad');
  });

  it('finds a ladder that meets nothing', () => {
    expect(rules(tiny([{ rows: ['#####', '#.H.#', '#####'] }]))).toContain('ladderUnmet');
  });

  it('finds fixtures on walls, overlapping, outside the hull, or loose', () => {
    const f = (over: Partial<FixtureData>): FixtureData => ({ id: 'a', kind: 'locker', deck: 0, x: 1, y: 1, shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }], ...over });
    expect(rules(tiny([{ rows: box }], { fixtures: [f({ x: 0 })] }))).toContain('fixtureOnWall');
    expect(rules(tiny([{ rows: box }], { fixtures: [f({}), f({ id: 'b' })] }))).toContain('overlap');
    expect(rules(tiny([{ rows: box }], { fixtures: [f({ kind: 'thruster', external: true, use: [] })] }))).toContain('externalInside');
    const far = ['#####   ', '#...#   ', '#...#   ', '#####   ', '        ', '        '];
    expect(rules(tiny([{ rows: far }], { fixtures: [f({ kind: 'thruster', external: true, x: 7, y: 5, use: [] })] }))).toContain('externalLoose');
    expect(rules(tiny([{ rows: far }], { fixtures: [f({ kind: 'thruster', external: true, x: 5, y: 1, use: [] })] }))).toEqual([]);
    expect(rules(tiny([{ rows: box }], { fixtures: [f({}), f({ x: 2 })] }))).toContain('idTwice');
  });

  it('finds use spots nobody can reach', () => {
    const walled = ['#######', '#..#..#', '#######'];
    const desk: FixtureData = { id: 'desk', kind: 'desk', deck: 0, x: 4, y: 1, shape: ['X'], use: [{ x: 1, y: 0, facing: 'w' }] };
    const r = rules(tiny([{ rows: walled }], { fixtures: [desk] }));
    expect(r).toContain('useUnreached');
    const bad: FixtureData = { ...desk, x: 2, y: 2, use: [{ x: 0, y: 1, facing: 'n' }] };
    expect(rules(tiny([{ rows: box }], { fixtures: [bad] }))).toContain('useBlocked');
  });

  it('finds loose superstructure, and joined superstructure passes', () => {
    expect(rules(tiny([{ rows: [...box, '      ', '   %  '] }]))).toContain('superLoose');
    expect(rules(tiny([{ rows: [...box, '  %   '] }]))).toEqual([]);
  });

  it('finds a component with no fixtures', () => {
    expect(checkPlan(compilePlan(tiny([{ rows: box }])), ['drive']).map((p) => p.rule)).toEqual(['componentMissing']);
  });
});
