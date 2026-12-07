// Government hulls (SPEC 8.9.1, item 11): cutters, Mastiffs, and Palfreys built by governments for causes, struck
// off as surplus to a lender's lot, hers from the form, remembered by the navy that sold her; and the scope's
// contacts by class: a patrol in a hull of her navy's, a band in what it took, a capital's Palfrey passing.

import { describe, expect, it } from 'vitest';
import { SHIPS } from '../src/content/sector.ts';
import { GOV_CLASSES, isGov, type GovClass } from '../src/content/ships/classes.ts';
import { say } from '../src/content/text/text.ts';
import { PATROL, SEEN, SPEED } from '../src/content/trouble.ts';
import { HOUR } from '../src/content/tuning.ts';
import { oldNavy, patrolHull, raiderHull } from '../src/sim/contacts.ts';
import { newGame, sectorFor } from '../src/sim/newGame.ts';
import { planOf } from '../src/sim/plans.ts';
import { startFor } from '../src/sim/sector/present.ts';
import type { Sector, ShipOfNote } from '../src/sim/sector/types.ts';
import { presetSetup } from '../src/sim/setup.ts';
import type { Contact, GameState } from '../src/sim/state.ts';
import { step } from '../src/sim/step.ts';
import { PINS } from '../src/tools/pins.ts';

const SEEDS = [PINS.surplus, PINS.everyClass, PINS.scene, PINS.bands];
const sectors = (): Sector[] => SEEDS.map((seed) => sectorFor(presetSetup(seed)));
const lender = (sec: Sector, sh: ShipOfNote) => sh.owner.startsWith('#o') && sec.orgs[Number(sh.owner.slice(2))]!.kind === 'lender';

function inA(cls: GovClass): GameState {
  const setup = presetSetup(PINS.surplus);
  setup.applicant.shipClass = cls;
  return newGame(setup);
}

/** Under way on a long run past the first trips, nothing rolled for. */
function underWay(s: GameState): GameState {
  const from = s.ship.docked!;
  s.ship.docked = null;
  s.flights = 5;
  s.flight = { from, to: s.first!.job.to, done: 1000, need: 1e15, faultAt: -1, burn: 'cruise', stage: 'way', stageLeft: 0, left: 0, deadhead: false, hove: false, overburn: false };
  s.clock = { pace: 'action', speed: 0, paused: false };
  s.scope.next = 1e15;
  s.nextEvent = 1e15;
  for (const c of s.ship.components) {
    c.jury = s.time + 1e12;
    c.juryKind = 'event';
  }
  return s;
}

function contact(s: GameState, more: Partial<Contact>): Contact {
  const c: Contact = {
    id: s.nextId++, kind: 'patrol', who: '#g0', head: -1, reason: -1, polity: 0, loan: -1, cls: 'cutter', range: 30_000, speed: 100, wants: 'pass', seen: false, known: false,
    stage: 'closing', t: s.time, until: s.time + 6 * HOUR, hailed: -1, ran: false, crew: 4, quality: 2, ...more,
  };
  s.scope.contacts.push(c);
  return c;
}

/** A hull of note added to a sector for a test: a copy of one that is there, another class and owner. */
function hull(sec: Sector, cls: ShipOfNote['cls'], owner: string, name: string): ShipOfNote {
  const sh: ShipOfNote = { ...(JSON.parse(JSON.stringify(sec.ships[0])) as ShipOfNote), id: sec.ships.length, cls, owner, names: [{ name, from: 0 }], lost: -1, lostEntry: -1, wreck: null, loan: null, captain: -1 };
  sec.ships.push(sh);
  return sh;
}

describe('governments build for themselves, each hull for a cause (SPEC 8.9.1, 5.2.2)', { timeout: 60_000 }, () => {
  it('a cutter, a Mastiff, and a Palfrey are launched for a government, citing why and the yard', () => {
    const seen: Record<string, number> = {};
    for (const sec of sectors()) {
      for (const sh of sec.ships.filter((x) => isGov(x.cls))) {
        const e = sec.chronicle[sh.entry]!;
        expect(e.kind).toBe(`built.${sh.cls}`);
        expect(sh.owners[0]!.ref.startsWith('#g')).toBe(true);
        expect(e.causes.length).toBe(2);
        seen[sh.cls] = (seen[sh.cls] ?? 0) + 1;
        const why = sec.chronicle[e.causes[0]!]!;
        // The cause is something that had happened by then (a relation's old causes are not all kept, so no more is asked).
        expect(why.year).toBeLessThanOrEqual(e.year);
      }
    }
    for (const cls of GOV_CLASSES) expect(seen[cls] ?? 0, cls).toBeGreaterThan(0);
  });

  it('a government keeps one Palfrey and no more Mastiffs than its limit', () => {
    for (const sec of sectors()) {
      for (const g of sec.polities) {
        const mine = (cls: string) => sec.ships.filter((sh) => sh.lost < 0 && sh.cls === cls && sh.owner === `#g${g.id}`).length;
        expect(mine('palfrey')).toBeLessThanOrEqual(1);
        expect(mine('mastiff')).toBeLessThanOrEqual(SHIPS.navy.mastiffs);
      }
    }
  });

  it('a hull is struck off for a peace, a debt, or her years, cites it, and a lender buys her for its lot', () => {
    let struck = 0;
    for (const sec of sectors()) {
      for (const e of sec.chronicle.filter((x) => x.kind.startsWith('surplus.'))) {
        struck++;
        expect(e.causes.length).toBe(2);
        const why = sec.chronicle[e.causes[0]!]!;
        if (e.kind === 'surplus.peace') expect(sec.wars.some((w) => w.endEntry === why.id)).toBe(true);
        // The sale is the next thing that happens to her, and it cites the striking off.
        const sale = sec.chronicle.find((x) => x.kind === 'bought' && x.causes.includes(e.id));
        expect(sale, `entry ${e.id}`).toBeDefined();
        expect(sale!.slots.ship).toBe(e.slots.ship);
        // Not in a war of that government's.
        const g = Number(String(e.slots.polity).slice(2));
        expect(sec.wars.some((w) => (w.a === g || w.b === g) && w.started < e.year && (w.ended < 0 || w.ended > e.year))).toBe(false);
      }
    }
    expect(struck).toBeGreaterThan(0);
  });

  it('a lender holds one of a government\'s kind at most, and a master has one only from a government that fell or a lender that failed', () => {
    for (const sec of sectors()) {
      for (const o of sec.orgs.filter((x) => x.kind === 'lender')) expect(sec.ships.filter((sh) => sh.lost < 0 && sh.owner === `#o${o.id}` && isGov(sh.cls)).length).toBeLessThanOrEqual(1);
      for (const sh of sec.ships.filter((x) => x.lost < 0 && isGov(x.cls) && x.owner.startsWith('#p'))) {
        const fell = sh.owners.some((o) => o.ref.startsWith('#g') && sec.polities[Number(o.ref.slice(2))]!.fell >= 0);
        const failed = sh.owners.some((o) => o.ref.startsWith('#o') && sec.orgs[Number(o.ref.slice(2))]!.ended >= 0);
        expect(fell || failed, `ship ${sh.id}`).toBe(true);
      }
    }
  });

  it('a navy\'s kind of hull carries nothing: she is no merchant and no hull of the fleet', () => {
    const s = newGame(PINS.surplus);
    const names = s.sector.ships.filter((sh) => isGov(sh.cls)).map((sh) => sh.id);
    expect(s.fleet.some((h) => names.includes(h.note))).toBe(false);
  });
});

describe('surplus on a lender\'s lot, and hers from the form (SPEC 8.9.1, 4.5)', { timeout: 60_000 }, () => {
  it('each of the three is offered where a lender holds one, as surplus, and the run starts in her', () => {
    const sec = sectorFor(presetSetup(PINS.surplus));
    for (const cls of GOV_CLASSES) {
      const st = startFor(sec, cls)!;
      expect(st.how, cls).toBe('surplus');
      expect(lender(sec, sec.ships[st.ship]!)).toBe(true);
      const s = inA(cls);
      expect(s.ship.plan).toBe(cls);
      expect(planOf(s).id.startsWith(cls)).toBe(true);
      expect(s.sector.start!.ship).toBe(st.ship);
      expect(say(`lb.how.${st.how}`, { owner: 'X' })).toContain('surplus');
      expect(say(`class.${cls}.note`)).toContain('lender');
    }
  });

  it('with no lender holding one the lender offers the Dray', () => {
    const seed = [PINS.everyClass, PINS.scene, PINS.bands, PINS.sky, PINS.customs].find((x) => !startFor(sectorFor(presetSetup(x)), 'mastiff'))!;
    const setup = presetSetup(seed);
    setup.applicant.shipClass = 'mastiff';
    expect(newGame(setup).ship.plan).toBe('dray');
  });
});

describe('remembered by the navy that sold her (SPEC 8.9.1, 8.11)', { timeout: 60_000 }, () => {
  it('a surplus hull knows whose she was, under what name, and until when; a Dray was nobody\'s', () => {
    const s = inA('cutter');
    const old = oldNavy(s)!;
    const sh = s.sector.ships[s.sector.start!.ship]!;
    expect(sh.owners.some((o) => o.ref === `#g${old.polity}`)).toBe(true);
    expect(sh.names.map((n) => n.name)).toContain(old.was);
    expect(old.year).toBeLessThanOrEqual(s.sector.year);
    expect(oldNavy(newGame(PINS.surplus))).toBeNull();
  });

  it('her old navy\'s patrol says so when it makes her out; another government\'s does not', () => {
    const s = underWay(inA('cutter'));
    const old = oldNavy(s)!;
    contact(s, { who: `#g${old.polity}`, polity: old.polity, name: 'Stern Resolve' });
    for (let i = 0; i < 20 && !s.scope.contacts[0]?.known; i++) step(s);
    const lines = s.log.map((l) => l.key);
    expect(lines).toContain('log.contact.known.patrol.named');
    expect(lines).toContain('log.contact.remembered');
    const t = underWay(inA('cutter'));
    const other = t.sector.polities.find((g) => g.id !== old.polity)!.id;
    contact(t, { who: `#g${other}`, polity: other });
    for (let i = 0; i < 20 && !t.scope.contacts[0]?.known; i++) step(t);
    expect(t.log.map((l) => l.key)).toContain('log.contact.known.patrol');
    expect(t.log.map((l) => l.key)).not.toContain('log.contact.remembered');
  });

  it('a fallen government remembers nothing', () => {
    const s = inA('palfrey');
    s.sector.polities[oldNavy(s)!.polity]!.fell = s.sector.year;
    expect(oldNavy(s)).toBeNull();
  });
});

describe('contacts by class (SPEC 8.9.1, 10.7)', { timeout: 60_000 }, () => {
  it('every class that may come on the scope has a range, a speed, and a word', () => {
    for (const cls of Object.keys(SPEED.of)) {
      expect(SEEN.at[cls as keyof typeof SEEN.at], cls).toBeGreaterThan(0);
      expect(say(`contact.cls.${cls}`)).not.toContain('contact.cls');
    }
  });

  it('a patrol comes in a cutter of her navy by name, and in a Mastiff where its war is fought', () => {
    const s = newGame(PINS.surplus);
    const sec = s.sector;
    const g = sec.polities.find((x) => x.fell < 0)!;
    for (const sh of sec.ships) if (sh.owner === `#g${g.id}`) sh.lost = sec.year;
    const system = sec.places[g.capital]!.system;
    // No hull of note: a cutter the chronicle never named.
    expect(patrolHull(s, g.id, system)).toEqual({ cls: 'cutter' });
    hull(sec, 'cutter', `#g${g.id}`, 'Long Watch');
    expect(patrolHull(s, g.id, system)).toEqual({ cls: 'cutter', name: 'Long Watch' });
    // A Mastiff stays at home until there is a war, and then keeps the system it is fought over.
    hull(sec, 'mastiff', `#g${g.id}`, 'Iron Verdict');
    expect(patrolHull(s, g.id, system).cls).toBe('cutter');
    const foe = sec.polities.find((x) => x.id !== g.id)!;
    sec.wars.push({ ...(JSON.parse(JSON.stringify(sec.wars[0] ?? { id: 0, a: 0, b: 0, started: 0, entry: 0, goal: 0, ended: -1, endEntry: -1, score: 0, battles: [], navyA: 0, navyB: 0, blockade: -1 })) as Sector['wars'][number]), id: sec.wars.length, a: g.id, b: foe.id, ended: -1, endEntry: -1, blockade: system, goal: g.capital });
    expect(patrolHull(s, g.id, system)).toEqual({ cls: 'mastiff', name: 'Iron Verdict' });
    const elsewhere = sec.systems.find((y) => y.id !== system)!.id;
    expect(patrolHull(s, g.id, elsewhere).cls).toBe('cutter');
    expect(PATROL.mastiff.crew).toBeGreaterThan(PATROL.cutter.crew);
  });

  it('a band flies the fastest hull it took that can run a freighter down, else a boat of its own', () => {
    const s = newGame(PINS.bands);
    const sec = s.sector;
    const o = sec.orgs.find((x) => x.kind === 'band' && x.ended < 0)!;
    for (const sh of sec.ships) if (sh.owner === `#o${o.id}`) sh.lost = sec.year;
    expect(raiderHull(s, o)).toEqual({ cls: 'whippet' });
    hull(sec, 'bullock', `#o${o.id}`, 'Broad Annie');
    expect(raiderHull(s, o)).toEqual({ cls: 'whippet' });
    hull(sec, 'hackney', `#o${o.id}`, 'Glad Tidings');
    expect(raiderHull(s, o)).toEqual({ cls: 'hackney', name: 'Glad Tidings' });
    // A tramp it took in play counts too.
    s.raids.push({ t: s.time, band: o.id, hull: 999, name: 'Quick Penny', master: '', cls: 'whippet', lane: -1, system: 0, what: 'taken', polity: -1, tons: 0, good: null, from: 0, to: 0, due: 0 });
    expect(raiderHull(s, o)).toEqual({ cls: 'whippet', name: 'Quick Penny' });
  });

  it('a band\'s named raider is told when she is made out', () => {
    const s = underWay(newGame(PINS.bands));
    const o = s.sector.orgs.find((x) => x.kind === 'band' && x.ended < 0)!;
    contact(s, { kind: 'pirate', who: `#o${o.id}`, polity: -1, cls: 'hackney', name: 'Glad Tidings', wants: 'pass' });
    for (let i = 0; i < 20 && !s.scope.contacts[0]?.known; i++) step(s);
    const line = s.log.find((l) => l.key === 'log.contact.known.pirate.named')!;
    expect(line.slots?.ship).toBe('Glad Tidings');
  });
});
