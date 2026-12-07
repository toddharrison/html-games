// The commercial four (SPEC 8.9.1, item 7): a Sumpter, a Hackney, a Tun, and a Mule built by the history for a
// cause, working in the fleet by their class, on lenders' lots, and hers from the form.

import { describe, expect, it } from 'vitest';
import { FLEET } from '../src/content/fleet.ts';
import { TRADE_CLASSES } from '../src/content/ships/classes.ts';
import { DAY } from '../src/content/tuning.ts';
import { callTow } from '../src/sim/adrift.ts';
import { cargoTons, holdTakes, shipClass } from '../src/sim/course.ts';
import { fleetDay, fleetMonth, harbourBoard, hullName, tugFor } from '../src/sim/fleet.ts';
import { takeRefused } from '../src/sim/jobs.ts';
import { sackRoom } from '../src/sim/mail.ts';
import { marketDay } from '../src/sim/market.ts';
import { newGame, sectorFor } from '../src/sim/newGame.ts';
import { heldForHer, startFor } from '../src/sim/sector/present.ts';
import { presetSetup, withHelp } from '../src/sim/setup.ts';
import type { GameState } from '../src/sim/state.ts';
import { buyRefused } from '../src/sim/trade.ts';
import { PINS } from '../src/tools/pins.ts';
import { playScene } from '../src/tools/scenes.ts';
import { goAshore } from './helpers.ts';

function days(s: GameState, n: number): void {
  for (let d = 1; d <= n; d++) {
    s.time += DAY;
    marketDay(s);
    fleetDay(s);
    if (Math.floor(s.time / DAY) % 30 === 0) fleetMonth(s);
  }
}

function inA(cls: (typeof TRADE_CLASSES)[number]): GameState {
  const setup = presetSetup(PINS.everyClass);
  setup.applicant.shipClass = cls;
  return newGame(setup);
}

describe('the history builds them for causes (SPEC 8.9.1, 5.2.2)', () => {
  const sec = sectorFor(presetSetup(PINS.everyClass));
  const built = (cls: string) => sec.ships.filter((sh) => sh.cls === cls && sh.entry >= 0);
  const causes = (entry: number) => sec.chronicle[entry]!.causes.map((c) => sec.chronicle[c]!);

  it('every class a yard builds for trade is in the chronicle, and each hull\'s launch names her class', () => {
    for (const cls of TRADE_CLASSES) {
      expect(built(cls).length, cls).toBeGreaterThan(0);
      for (const sh of built(cls)) expect(sec.chronicle[sh.entry]!.slots.cls).toBe(`@class.${cls}`);
    }
  });

  it('a Sumpter is built where a long lane leaves the system, a Mule for a hull lost near her yard', () => {
    for (const sh of built('sumpter')) expect(causes(sh.entry).some((e) => e.kind === 'charted' || e.kind === 'chartedLane'), `sumpter ${sh.id}`).toBe(true);
    for (const sh of built('mule')) {
      expect(causes(sh.entry).some((e) => e.kind === 'lost.accident'), `mule ${sh.id}`).toBe(true);
      // She lies at her yard.
      const yard = sec.places[sh.yard]!;
      expect(yard.industries.some((i) => i.kind === 'shipyard') || yard.abandoned >= 0).toBe(true);
    }
  });

  it('a Tun is built for fuel or ice or a depot, a Hackney where people are moving', () => {
    // The works may have closed since: the launch still cites the entry that opened them.
    const liquid = (e: { kind: string; slots: Record<string, string | number> }) => e.kind === 'industry' && (e.slots.industry === '@industry.refinery' || e.slots.industry === '@industry.iceWorks');
    const depots = sec.places.filter((p) => p.role === 'depot').map((p) => p.entry);
    for (const sh of built('tun')) expect(causes(sh.entry).some((e) => liquid(e) || depots.includes(e.id)), `tun ${sh.id}`).toBe(true);
    const seats = sec.polities.map((g) => g.entry);
    for (const sh of built('hackney')) expect(causes(sh.entry).some((e) => e.kind === 'crowded' || seats.includes(e.id)), `hackney ${sh.id}`).toBe(true);
  });

  it('a lender holds one of each on this seed, each her own hull', () => {
    const held = heldForHer(sec);
    expect(new Set(TRADE_CLASSES.map((cls) => startFor(sec, cls)!.ship)).size).toBe(TRADE_CLASSES.length);
    for (const cls of TRADE_CLASSES) expect(held).toContain(startFor(sec, cls)!.ship);
    for (const cls of TRADE_CLASSES) expect(sec.ships[startFor(sec, cls)!.ship]!.cls).toBe(cls);
  });
});

describe('the fleet carries by class (SPEC 6.9.1)', () => {
  it('a port with a yard keeps a tug, who lies there and keeps no books', { timeout: 30_000 }, () => {
    const s = newGame(PINS.everyClass);
    const yards = s.sector.ports.filter((p) => p.yard && s.markets.some((m) => m.place === p.place));
    expect(yards.length).toBeGreaterThan(0);
    for (const p of yards) expect(s.fleet.some((h) => h.cls === 'mule' && h.home === p.place), `yard ${p.place}`).toBe(true);
    days(s, 40);
    for (const h of s.fleet.filter((x) => x.cls === 'mule')) {
      expect(h.to).toBe(-1);
      expect(h.at).toBe(h.home);
      expect(h.month).toBe(0);
      expect(h.laid).toBe(0);
    }
    expect(FLEET.tramps).not.toContain('mule');
  });

  it('a Tun carries fuel and ice and nothing else; a Hackney sails with fares', { timeout: 60_000 }, () => {
    const s = newGame(PINS.fleetByClass);
    let tuns = 0;
    let fares = 0;
    for (let d = 0; d < 90; d++) {
      days(s, 1);
      for (const h of s.fleet) {
        if (h.cls === 'tun') for (const l of h.lots) {
          tuns++;
          expect(['fuel', 'ice']).toContain(l.good);
        }
        if (h.fares) {
          expect(h.cls).toBe('hackney');
          expect(h.to).toBeGreaterThanOrEqual(0);
          expect(h.fares).toBeLessThanOrEqual(14 - FLEET.packetCrew);
          fares++;
        }
      }
    }
    expect(s.fleet.some((h) => h.cls === 'sumpter')).toBe(true);
    expect(tuns).toBeGreaterThan(0);
    expect(fares).toBeGreaterThan(0);
  });
});

describe('the Mule is the tow (SPEC 8.8, 8.9.1)', () => {
  it('a tow called is the nearest tug in her berth, out of it until she is back', { timeout: 30_000 }, () => {
    const s = playScene('adrift').state;
    expect(s.event?.id).toBe('adrift');
    const to = s.flight!.done * 2 < s.flight!.need ? s.flight!.from : s.flight!.to;
    const tug = tugFor(s, to)!;
    expect(tug.cls).toBe('mule');
    callTow(s, 100);
    expect(s.adrift!.tug).toBe(tug.id);
    expect(tug.out).toBeGreaterThan(s.time);
    expect(s.log.some((l) => l.key === 'log.towCalledTug' && l.slots?.ship === hullName(s, tug))).toBe(true);
    expect(harbourBoard(s, tug.at).inPort.some((x) => x.hull === tug)).toBe(false);
    // Another call goes to another tug, or to none.
    expect(tugFor(s, to)).not.toBe(tug);
  });
});

describe('hers from the form (SPEC 4.5, 8.9.1)', () => {
  it('the form keeps a class she may own and no other', () => {
    for (const cls of TRADE_CLASSES) {
      const setup = presetSetup('x');
      setup.applicant.shipClass = cls;
      expect(withHelp(setup).applicant.shipClass).toBe(cls);
    }
    const setup = presetSetup('x');
    (setup.applicant as { shipClass: string }).shipClass = 'colony';
    expect(withHelp(setup).applicant.shipClass).toBe('dray');
  });

  it('a Tun\'s casks take fuel and ice and nothing else: no crates, no sacks', { timeout: 30_000 }, () => {
    const s = inA('tun');
    expect(s.ship.plan).toBe('tun');
    expect(shipClass(s).hold).toBe(120);
    goAshore(s);
    expect(holdTakes(s, 'ice')).toBe(true);
    expect(holdTakes(s, 'fuel')).toBe(true);
    expect(holdTakes(s, 'grain')).toBe(false);
    expect(buyRefused(s, 'grain', 1)).toBe('why.tanksOnly');
    expect(buyRefused(s, 'ice', 1)).not.toBe('why.tanksOnly');
    expect(sackRoom(s)).toBe(0);
    // Her first job is a load she can carry, or a packet.
    for (const l of s.ship.cargo) expect(['fuel', 'ice']).toContain(l.good);
    for (const j of s.board) if (j.kind === 'haul' && j.good && !['fuel', 'ice'].includes(j.good)) expect(takeRefused(s, j.id)).toBe('why.tanksOnly');
    // No first job is more than her hold: a Mule's is 8 t.
    const mule = inA('mule');
    expect(mule.ship.plan).toBe('mule');
    expect(cargoTons(mule)).toBeLessThanOrEqual(shipClass(mule).hold);
    // Another hull's hold takes anything.
    const dray = inA('dray');
    expect(holdTakes(dray, 'grain')).toBe(true);
    expect(holdTakes(dray, 'mail')).toBe(true);
  });
});
