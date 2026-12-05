// Boom and bust over ten years, in a file of its own (the longest of them; tests/years.test.ts has the rest).
// Boom and bust (SPEC 6.9.9): the history's yearly rules go on in play, and the present keeps up with them.

import { describe, expect, it } from 'vitest';
import { MONTHLY } from '../src/content/sector.ts';
import { DAY } from '../src/content/tuning.ts';
import { market } from '../src/sim/market.ts';
import { newGame } from '../src/sim/newGame.ts';
import { routeBetween } from '../src/sim/course.ts';
import { turnCalendar } from '../src/sim/step.ts';
import type { GameState } from '../src/sim/state.ts';

const made: Record<string, string> = {};
const game = (seed: string): GameState => {
  made[seed] ??= JSON.stringify(newGame(seed));
  return JSON.parse(made[seed]!) as GameState;
};

/** The calendar alone, the captain lying where she is. */
function years(s: GameState, n: number): void {
  for (let d = 1; d <= n * 360; d++) {
    const was = s.time;
    s.time += DAY;
    turnCalendar(s, was);
  }
}

describe('the yearly rules in play, ten years (SPEC 6.9.9)', () => {
  it('ten years on: the sector has changed, the present has kept up, and what is hers is whole', { timeout: 120_000 }, () => {
    const s = game('bot-1');
    const sec = s.sector;
    const entries = sec.chronicle.length;
    const places = sec.places.length;
    const hands = s.people.map((p) => p.note).filter((id) => id >= 0).map((id) => [id, sec.people[id]!.home]);
    // A place founded in play can be sailed to while it lives (one may be founded and fail inside the ten years).
    let sailedTo = 0;
    for (let y = 0; y < 10; y++) {
      years(s, 1);
      for (const p of sec.places.slice(places)) {
        if (p.abandoned >= 0) continue;
        expect(routeBetween(sec, sec.start!.port, p.id), `a way to ${p.id}`).not.toBeNull();
        sailedTo++;
      }
    }
    expect(sailedTo).toBeGreaterThan(0);
    const kinds = sec.chronicle.slice(entries).map((e) => e.kind.split('.')[0]!);
    // Rules that only the yearly sets have.
    for (const k of ['built', 'refit']) expect(kinds).toContain(k);
    expect(sec.places.length).toBeGreaterThan(places);
    // Every living place has a port, every port a market, in order; every hull lies or goes where there is one.
    for (const p of sec.places) if (p.abandoned < 0) expect(sec.ports.some((x) => x.place === p.id), `port for ${p.id}`).toBe(true);
    expect(sec.ports.map((x) => x.place)).toEqual([...sec.ports.map((x) => x.place)].sort((a, b) => a - b));
    expect(s.markets.map((m) => m.place)).toEqual(sec.ports.map((x) => x.place));
    for (const h of s.fleet) {
      expect(market(s, h.at)).not.toBeNull();
      if (h.to >= 0) expect(market(s, h.to)).not.toBeNull();
      if (h.note >= 0) expect(sec.ships[h.note]!.owner.startsWith('#o') && sec.orgs[Number(sec.ships[h.note]!.owner.slice(2))]!.kind === 'band').toBe(false);
    }
    // Hers: her ship isn't the chronicle's to lose, her hands aren't the plague's, and nobody bans what a place can't do without.
    expect(sec.ships[s.ship.note]!.lost).toBe(-1);
    for (const [id, home] of hands) expect(sec.people[id!]!.home).toBe(home);
    for (const g of sec.polities) for (const l of g.laws) if (MONTHLY.necessities.includes(l.subject)) expect(l.status).not.toBe('banned');
  });
});
