// War on the lanes (SPEC 6.9.8): blockades meet real hulls, convoys sail for a front, navies take up ships.

import { afterEach, describe, expect, it } from 'vitest';
import { FLEET, WAR } from '../src/content/fleet.ts';
import { DAY } from '../src/content/tuning.ts';
import { convoyed, fleetDay, fleetMonth, harbourBoard, requisitioned } from '../src/sim/fleet.ts';
import { hashValue } from '../src/sim/hash.ts';
import { cut, market, marketDay } from '../src/sim/market.ts';
import { newGame } from '../src/sim/newGame.ts';
import { blockades, warDay, warMonth } from '../src/sim/war.ts';
import type { GameState } from '../src/sim/state.ts';

const SEED = 'bot-5';
let made: string | null = null;
/** The sector at peace: its own wars are over, so each test's war is the only one. */
const game = (): GameState => {
  made ??= JSON.stringify(newGame(SEED));
  const s = JSON.parse(made) as GameState;
  for (const w of s.sector.wars) if (w.ended < 0) w.ended = s.sector.year;
  return s;
};

const WAS = { ...WAR, runs: { ...WAR.runs } };
afterEach(() => {
  Object.assign(WAR, WAS, { runs: { ...WAS.runs } });
});

/** The system (not `by`'s own) with the most hulls bound into it from outside, and the government that holds most of it. */
function busiest(s: GameState): { system: number; other: number } {
  const sec = s.sector;
  const n: Record<number, number> = {};
  for (const h of s.fleet) {
    if (h.to < 0) continue;
    const to = sec.places[h.to]!;
    if (to.owner >= 0 && sec.places[h.at]!.system !== to.system) n[to.system] = (n[to.system] ?? 0) + 1;
  }
  const system = Number(Object.keys(n).sort((a, b) => n[Number(b)]! - n[Number(a)]! || Number(a) - Number(b))[0]);
  const owners = sec.places.filter((p) => p.system === system && p.owner >= 0 && p.abandoned < 0).map((p) => p.owner);
  const other = [...owners].sort((a, b) => owners.filter((x) => x === b).length - owners.filter((x) => x === a).length || a - b)[0]!;
  return { system, other };
}

/** A war between two governments, by hand: `by` blockading `system`, which `other` holds. */
function war(s: GameState, system: number, other: number): number {
  const sec = s.sector;
  const by = sec.polities.find((g) => g.fell < 0 && g.id !== other && sec.places.some((p) => p.owner === g.id && p.abandoned < 0))!.id;
  const goal = sec.places.find((p) => p.system === system && p.owner === other)!.id;
  sec.wars.push({ ...(sec.wars[0] ?? {}), id: sec.wars.length, a: by, b: other, started: sec.year, entry: sec.polities[by]!.entry ?? 0, goal, ended: -1, endEntry: -1, score: 0, battles: [], navyA: 5, navyB: 5, blockade: system } as GameState['sector']['wars'][number]);
  return by;
}

function days(s: GameState, n: number): void {
  for (let d = 1; d <= n; d++) {
    s.time += DAY;
    marketDay(s);
    fleetDay(s);
    warDay(s);
    if (Math.floor(s.time / DAY) % 30 === 0) fleetMonth(s);
  }
}

describe('a blockade (SPEC 6.9.8)', () => {
  it('is kept by the side that does not hold the system, and shuts its ports to masters who are not runners', () => {
    const s = game();
    const { system, other } = busiest(s);
    const by = war(s, system, other);
    expect(blockades(s)).toEqual([{ war: s.sector.wars.length - 1, system, by, other }]);
    const inside = s.sector.places.find((p) => p.system === system && p.owner === other)!.id;
    const outside = s.sector.places.find((p) => p.system !== system && market(s, p.id))!.id;
    expect(cut(s, outside, inside, 0)).toBe(true);
  });

  it('turns back the hulls it catches: home again with their cargo, no freight, and the board says so', { timeout: 30_000 }, () => {
    const s = game();
    const { system, other } = busiest(s);
    war(s, system, other);
    WAR.runs = { whippet: 0, dray: 0, bullock: 0, sumpter: 0, hackney: 0, tun: 0, mule: 0 };
    WAR.prizeOneIn = 1_000_000;
    days(s, 30);
    const met = s.raids.filter((r) => r.band < 0);
    expect(met.length).toBeGreaterThan(0);
    let seen = 0;
    for (const r of met) {
      expect(r.what).toBe('turned');
      // Once a voyage, and she comes home to where she sailed from.
      const h = s.fleet.find((x) => x.id === r.hull)!;
      expect(h).toBeDefined();
      // (The boards keep only the last few hundred movements: look at those of the last days.)
      if (r.due <= s.time && r.due > s.time - 3 * DAY) {
        const back = s.shipping.find((m) => m.hull === r.hull && m.kind === 'in' && m.t >= r.due && m.t < r.due + DAY);
        expect(back?.place).toBe(r.from);
        expect(back?.blockade).toBe('turned');
        seen++;
      }
    }
    expect(seen).toBeGreaterThan(0);
    // Nothing from outside came in to the other side's ports while it stood.
    const start = s.time - 30 * DAY;
    const ins = s.shipping.filter((m) => m.kind === 'in' && m.t > start && s.sector.places[m.place]!.system === system && s.sector.places[m.place]!.owner === other && s.sector.places[m.other]!.system !== system && !m.blockade);
    expect(ins.filter((m) => !met.some((r) => r.hull === m.hull))).toEqual([]);
  });

  it('makes a prize of some: sold at the capital of the blockader, in the chronicle and the news, overdue where she was bound', { timeout: 30_000 }, () => {
    const s = game();
    const { system, other } = busiest(s);
    const by = war(s, system, other);
    WAR.runs = { whippet: 0, dray: 0, bullock: 0, sumpter: 0, hackney: 0, tun: 0, mule: 0 };
    WAR.prizeOneIn = 1;
    const entries = s.sector.chronicle.length;
    for (let d = 0; d < 30 && !s.raids.some((r) => r.band < 0); d++) days(s, 1);
    const r = s.raids.find((x) => x.band < 0)!;
    expect(r.what).toBe('prize');
    expect(r.polity).toBe(by);
    // Condemned and sold at the blockader's capital: she lies there, empty, hers no more.
    const h = s.fleet.find((x) => x.id === r.hull)!;
    const capital = s.sector.polities[by]!.capital;
    expect([h.home, h.at, h.to, h.lots.length]).toEqual([capital, capital, -1, 0]);
    expect(h.due).toBeGreaterThan(s.time);
    const e = s.sector.chronicle.slice(entries).find((x) => x.kind.startsWith('prize.'))!;
    expect(e.refs).toContain(`#g${by}`);
    expect(s.news.some((n) => n.entry === e.id && n.system === system)).toBe(true);
    s.time = r.due + 3 * DAY;
    expect(harbourBoard(s, r.to).overdue.some((x) => x.name === r.name && x.days === 3)).toBe(true);
  });

  it('lets a runner through by her class, the same every time', { timeout: 30_000 }, () => {
    const a = game();
    const b = game();
    for (const s of [a, b]) {
      const { system, other } = busiest(s);
      war(s, system, other);
      WAR.runs = { whippet: 100, dray: 100, bullock: 100, sumpter: 100, hackney: 100, tun: 100, mule: 100 };
      days(s, 30);
    }
    const ran = a.raids.filter((r) => r.band < 0);
    expect(ran.length).toBeGreaterThan(0);
    expect(ran.every((r) => r.what === 'ran')).toBe(true);
    expect(a.shipping.some((m) => m.blockade === 'ran')).toBe(true);
    expect(hashValue(a.raids)).toBe(hashValue(b.raids));
  });
});

describe('convoys and requisitions (SPEC 6.9.8)', () => {
  it('a laden hull for a belligerent\'s port at the front is in convoy', () => {
    const s = game();
    const { system, other } = busiest(s);
    const h = s.fleet.find((x) => x.to >= 0 && x.lots.length && s.sector.places[x.to]!.system === system && s.sector.places[x.to]!.owner === other)!;
    expect(h).toBeDefined();
    expect(convoyed(s, h)).toBe(false);
    war(s, system, other);
    expect(convoyed(s, h)).toBe(true);
    expect(convoyed(s, { ...h, lots: [] })).toBe(false);
  });

  it('a government at war takes up a ship of note lying in its own port, for a season', { timeout: 30_000 }, () => {
    const s = game();
    const sec = s.sector;
    WAR.requisitionOneIn = 1;
    // A ship of note lying in a port of the government that owns her home.
    let h = null as GameState['fleet'][number] | null;
    for (let d = 0; d < 60 && !h; d++) {
      days(s, 1);
      h = s.fleet.find((x) => x.note >= 0 && x.cls !== FLEET.tender && !x.laid && x.to < 0 && sec.places[x.at]!.owner >= 0 && sec.places[x.at]!.owner === sec.places[x.home]!.owner) ?? null;
    }
    expect(h).not.toBeNull();
    const g = sec.places[h!.at]!.owner;
    const foe = sec.polities.find((x) => x.fell < 0 && x.id !== g)!.id;
    const goal = sec.places.find((p) => p.owner === foe)?.id ?? sec.places.find((p) => p.owner === g)!.id;
    sec.wars.push({ ...(sec.wars[0] ?? {}), id: sec.wars.length, a: g, b: foe, started: sec.year, entry: sec.polities[g]!.entry ?? 0, goal, ended: -1, endEntry: -1, score: 0, battles: [], navyA: 5, navyB: 5, blockade: -1 } as GameState['sector']['wars'][number]);
    const entries = sec.chronicle.length;
    warMonth(s);
    const taken = s.fleet.filter((x) => x.req?.polity === g);
    expect(taken.length).toBe(1);
    const t = taken[0]!;
    expect(sec.chronicle.slice(entries).some((e) => e.kind === 'requisition' && e.refs.includes(`#s${t.note}`))).toBe(true);
    // She lies there while they have her, at no cost to her books.
    const at = t.at;
    const month = t.month;
    days(s, 20);
    expect(t.to).toBe(-1);
    expect(t.at).toBe(at);
    expect(t.month).toBe(month);
    // Peace gives her back.
    sec.wars[sec.wars.length - 1]!.ended = sec.year;
    expect(requisitioned(s, t)).toBe(false);
    expect(t.req).toBeUndefined();
  });
});
