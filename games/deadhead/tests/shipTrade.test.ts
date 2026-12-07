// The ship trade (SPEC 8.10): the bill reckoned to the mark, every refusal changing nothing, the trade signed in
// one act (money, mortgage, hulls), everyone aboard the other hull, and her old hull on the lot as she was sold.

import { describe, expect, it } from 'vitest';
import { SHIP_TRADE } from '../src/content/shipTrade.ts';
import { OWN_CLASSES, type OwnClass } from '../src/content/ships/classes.ts';
import { TEXT, say } from '../src/content/text/text.ts';
import { FUEL_UNIT, RATION_UNIT } from '../src/content/economy.ts';
import { DAY, HOUR } from '../src/content/tuning.ts';
import { MEDICAL, RACKS, GRADES } from '../src/content/upkeep.ts';
import { applyCommand, ashore } from '../src/sim/commands.ts';
import { oldNavy } from '../src/sim/contacts.ts';
import { cargoTons, shipClass } from '../src/sim/course.ts';
import { berthSpots, captainBed, crewOf } from '../src/sim/crew.ts';
import { principalFor } from '../src/sim/debt.ts';
import { index } from '../src/sim/deck.ts';
import { hashValue } from '../src/sim/hash.ts';
import { unlocksOf } from '../src/sim/legacy.ts';
import { surveyOf, worthOf } from '../src/sim/lots.ts';
import { newGame } from '../src/sim/newGame.ts';
import { checkPlan } from '../src/sim/plan.ts';
import { CARRIED, ownPlan, planOf } from '../src/sim/plans.ts';
import { planRefit } from '../src/sim/refit.ts';
import { decodeSave, encodeSave } from '../src/sim/save.ts';
import { bookPrice, heldForHer } from '../src/sim/sector/present.ts';
import { billFor, buyShip, tradeRefused } from '../src/sim/shipTrade.ts';
import type { Alert, GameState, Loan, RefitChange } from '../src/sim/state.ts';
import { step } from '../src/sim/step.ts';
import { stationSpot } from '../src/sim/tasks.ts';
import { presetSetup } from '../src/sim/setup.ts';
import { PINS } from '../src/tools/pins.ts';
import { crewed, goAshore, quietShip } from './helpers.ts';

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** A Dray ashore at her start on the pin with a hull of each trade class on lots, `hands` signed on, an empty hold. */
function base(hands = 0, pin = PINS.everyClass): GameState {
  const s = hands > 0 ? crewed(pin, hands) : newGame(pin);
  if (hands === 0) goAshore(s);
  s.ship.cargo = [];
  s.ship.mail = [];
  s.money = 100000;
  return quietShip(s);
}

/** The id of a hull of `cls` lying on a lot, and her docked where it lies. */
function dockBy(s: GameState, cls: OwnClass, pick: (ids: number[]) => number = (ids) => ids[0]!): number {
  const ids = s.sector.ships.filter((sh) => sh.cls === cls && surveyOf(s, sh.id)).map((sh) => sh.id);
  expect(ids.length, cls).toBeGreaterThan(0);
  const id = pick(ids);
  s.ship.docked = s.sector.ships[id]!.at;
  return id;
}

/** Set every part of her hull to `points` of condition (and the ceiling with it, if above). */
function partsAt(s: GameState, points: number): void {
  for (const c of s.ship.components) {
    c.condition = points * 360000;
    c.ceiling = Math.max(c.ceiling, c.condition);
  }
}

describe('the bill: what hers fetches (SPEC 8.10)', () => {
  it('a share of the lower of her survey and her book, never more than was paid for her; the own account at its rate', () => {
    const s = base();
    const id = dockBy(s, 'sumpter');
    const book = bookPrice('dray');
    // Worn: her survey is under the book, and sets it.
    partsAt(s, 60);
    let b = billFor(s, id, 0);
    expect(worthOf(s)).toBeLessThan(book);
    expect(b.gives).toMatchObject({ worth: worthOf(s), set: 'survey', own: false, by: `#o${surveyOf(s, id)!.lender}` });
    expect(b.gives.fetches).toBe(Math.floor((worthOf(s) * SHIP_TRADE.dealerPercent) / 100));
    // Kept up past a usual hull: her book sets it, whatever the work on her.
    partsAt(s, 95);
    b = billFor(s, id, 0);
    expect(worthOf(s)).toBeGreaterThan(book);
    expect(b.gives).toMatchObject({ set: 'book', fetches: Math.floor((book * SHIP_TRADE.dealerPercent) / 100) });
    // Bought cheap: what was paid for her caps it.
    s.sector.start!.price = 50000;
    b = billFor(s, id, 0);
    expect(b.gives).toMatchObject({ set: 'paid', fetches: 50000 });
    // Over the years a lot keeps: the lender won't keep her, and takes her on its own account (or the yard here).
    s.sector.start!.price = 100000;
    const mine = s.sector.ships[s.ship.note]!;
    mine.built = s.sector.year - 60;
    b = billFor(s, id, 0);
    expect(b.gives.own).toBe(true);
    expect(b.gives.fetches).toBe(Math.floor((book * SHIP_TRADE.ownPercent) / 100));
    s.sector.start!.price = 30000;
    expect(billFor(s, id, 0).gives).toMatchObject({ own: true, set: 'paid', fetches: 30000 });
  });

  it('a government\'s hull to a lot that holds one already goes on its own account, counting the slot she frees', () => {
    const setup = presetSetup(PINS.surplus);
    setup.applicant.shipClass = 'cutter';
    const s = newGame(setup);
    goAshore(s);
    s.ship.cargo = [];
    s.ship.mail = [];
    s.money = 300000;
    quietShip(s);
    const sec = s.sector;
    sec.ships[s.ship.note]!.built = sec.year - 10;
    // A lot holding a government's hull: taking that one frees the slot; taking another of its hulls doesn't.
    const lots = sec.ships.filter((sh) => surveyOf(s, sh.id));
    const gov = lots.find((sh) => ['cutter', 'mastiff', 'palfrey'].includes(sh.cls))!;
    s.ship.docked = gov.at;
    expect(billFor(s, gov.id, 0).gives.own).toBe(false);
    const other = lots.find((sh) => sh.owner === gov.owner && sh.id !== gov.id);
    expect(other).toBeDefined();
    s.ship.docked = other!.at;
    expect(billFor(s, other!.id, 0).gives.own).toBe(true);
  });
});

describe('the bill: the money to the mark (SPEC 8.10)', () => {
  it('a trade up: what she owes and owes over hers is cash down; the lender carries the new hull\'s price', () => {
    const s = base();
    const id = dockBy(s, 'bullock');
    const sv = surveyOf(s, id)!;
    const b = billFor(s, id, 0);
    expect(b.red).toEqual([]);
    expect(b.owed).toBe(s.debt.principal);
    expect(b.most).toBe(principalFor(s.setup, sv.price));
    expect(b.required).toBe(Math.max(0, b.owed + sv.price - b.gives.fetches - b.most));
    expect(b.required).toBeGreaterThan(0);
    expect(b.principal).toBe(b.owed + sv.price - b.gives.fetches - b.required);
    expect(b.fee).toBe(SHIP_TRADE.papers);
    expect(b.cashAfter).toBe(s.money - b.required - b.fee);
    const cash = s.money;
    expect(applyCommand(s, { c: 'buyShip', ship: id, more: 0 })).toBe(true);
    expect(s.money).toBe(cash - b.required - b.fee);
    expect(s.money).toBe(b.cashAfter);
    expect(s.debt.principal).toBe(b.principal);
    expect(s.ship.note).toBe(id);
    expect(s.ship.plan).toBe('bullock');
    expect(s.sector.ships[id]!.loan).toMatchObject({ lender: s.debt.lender, owed: b.principal });
    expect(s.post.some((l) => l.key === 'letter.trade')).toBe(true);
    expect(TEXT['letter.trade']).toBeDefined();
    const line = s.log.find((l) => l.key === 'log.trade')!;
    expect(say(line.key, line.slots)).toContain(`held ${SHIP_TRADE.handoverHours} hours for the handover`);
  });

  it('more put down comes off the mortgage, never past paying it off', () => {
    const s = base();
    const id = dockBy(s, 'bullock');
    const b0 = billFor(s, id, 0);
    const b = billFor(s, id, 5000);
    expect(b.more).toBe(5000);
    expect(b.principal).toBe(b0.principal - 5000);
    expect(b.cashAfter).toBe(b0.cashAfter - 5000);
    s.money = 10_000_000;
    expect(billFor(s, id, 9_000_000)).toMatchObject({ more: b0.principal, principal: 0 });
    s.money = 100000;
    expect(applyCommand(s, { c: 'buyShip', ship: id, more: 5000 })).toBe(true);
    expect(s.debt.principal).toBe(b.principal);
    expect(s.money).toBe(b.cashAfter);
  });

  it('owing more than hers fetches on a cheaper hull: the difference is cash down, required', () => {
    const s = base();
    const id = dockBy(s, 'whippet');
    const sv = surveyOf(s, id)!;
    const b = billFor(s, id, 0);
    expect(b.owed).toBeGreaterThan(b.gives.fetches);
    expect(b.principal).toBe(b.most);
    expect(b.required).toBe(b.owed + sv.price - b.gives.fetches - b.most);
    s.money = b.required + b.fee - 1;
    expect(billFor(s, id, 0).red.map((r) => r.key)).toEqual(['why.trade.short']);
    s.money = b.required + b.fee;
    expect(applyCommand(s, { c: 'buyShip', ship: id, more: 0 })).toBe(true);
    expect(s.money).toBe(0);
    expect(s.debt.principal).toBe(sv.price);
  });

  it('a trade down with equity pays the mortgage off: the rest to her, the letter, the ending, the unlocks\' reading', () => {
    const s = base();
    const id = dockBy(s, 'whippet');
    s.debt.principal = 10000;
    const sv = surveyOf(s, id)!;
    const b = billFor(s, id, 0);
    expect(b.principal).toBe(0);
    expect(b.required).toBe(0);
    expect(b.back).toBe(b.gives.fetches - 10000 - sv.price);
    expect(b.back).toBeGreaterThan(0);
    const cash = s.money;
    expect(applyCommand(s, { c: 'buyShip', ship: id, more: 0 })).toBe(true);
    expect(s.money).toBe(cash + b.back - b.fee);
    expect(s.money).toBe(b.cashAfter);
    expect(s.debt.principal).toBe(0);
    expect(s.ending).toMatchObject({ kind: 'free', flyOn: false });
    expect(s.post.some((l) => l.key === 'letter.paidInFull')).toBe(true);
    expect(s.sector.ships[id]!.loan).toBeNull();
    expect(unlocksOf(s)).toContain('class.bullock');
    // The log: the trade's own line and the last payment's, not a payment's.
    const keys = s.log.map((l) => l.key);
    expect(keys).toContain('log.trade.cash');
    expect(keys).toContain('log.free');
    expect(keys).not.toContain('log.paid');
  });

  it('with nothing owed, the trade is cash: no lending, no papers, and no second win', () => {
    const s = base();
    const id = dockBy(s, 'whippet');
    s.debt.principal = 10000;
    expect(applyCommand(s, { c: 'buyShip', ship: id, more: 0 })).toBe(true);
    const won = copy(s.ending);
    expect(applyCommand(s, { c: 'flyOn' })).toBe(true);
    s.yardUntil = -1;
    s.wait = null;
    const up = dockBy(s, 'bullock');
    const sv = surveyOf(s, up)!;
    const b = billFor(s, up, 0);
    expect(b).toMatchObject({ owed: 0, most: 0, fee: 0, principal: 0, required: sv.price - b.gives.fetches });
    const letters = s.post.length;
    s.money = 1_000_000;
    expect(applyCommand(s, { c: 'buyShip', ship: up, more: 0 })).toBe(true);
    expect(s.debt.principal).toBe(0);
    expect(s.money).toBe(1_000_000 - b.required);
    expect(s.ending).toEqual({ ...won, flyOn: true });
    expect(s.post.slice(letters).some((l) => l.key === 'letter.paidInFull' || l.key === 'letter.trade')).toBe(false);
    expect(s.sector.ships[up]!.loan).toBeNull();
    expect(s.sector.chronicle.some((e) => e.kind === 'sold' && e.slots.ship === `#s${up}`)).toBe(true);
  });
});

describe('the bill refused: nothing changes (SPEC 8.10)', () => {
  it('each reason a red line, the command refused, the state as it was', { timeout: 60_000 }, () => {
    const s0 = base();
    const id = dockBy(s0, 'whippet');
    const tun = s0.sector.ships.find((sh) => sh.cls === 'tun' && surveyOf(s0, sh.id))!;
    const refused = (s: GameState, ship: number, key: string, more = 0) => {
      const before = hashValue(s);
      expect(tradeRefused(s, ship, more)).toBe(key);
      expect(billFor(s, ship, more).red.map((r) => r.key)).toContain(key);
      expect(applyCommand(s, { c: 'buyShip', ship, more })).toBe(false);
      expect(buyShip(s, ship, more)).toBe(false);
      expect(hashValue(s)).toBe(before);
    };
    const t = () => copy(s0);
    // Not a hull lying on a lot here: nonsense, her own, one lying elsewhere.
    for (const bad of [-1, 99999, 1.5, NaN, s0.ship.note]) refused(t(), bad, 'why.trade.notHere');
    const away = s0.sector.ships.find((sh) => surveyOf(s0, sh.id) && sh.at !== s0.ship.docked)!;
    refused(t(), away.id, 'why.trade.notHere');
    let s = t();
    expect(buyShip(s, id, -5)).toBe(false);
    refused(s, id, 'why.badSum', 2.5);
    s = t();
    s.alerts.push({ id: 1, kind: 'fault', component: 'drive', room: -1 } as Alert);
    refused(s, id, 'why.lapseAlert');
    s = t();
    s.yardUntil = s.time + HOUR;
    refused(s, id, 'why.inYard');
    s = t();
    s.debt.missed = 1;
    refused(s, id, 'why.trade.missed');
    s = t();
    s.debt.lien = true;
    refused(s, id, 'why.trade.lien');
    s = t();
    s.law.impounded = s.ship.docked!;
    refused(s, id, 'why.trade.impounded');
    s = t();
    s.credit.loans.push({ creditor: '#o0', pledge: 'ship', collect: true, closed: '', owed: 100 } as unknown as Loan);
    refused(s, id, 'why.trade.pledged');
    s = t();
    s.contracts.push(...[1, 2, 3].map(() => ({ ...({} as GameState['contracts'][number]), kind: 'fare' as const })));
    refused(s, id, 'why.trade.berths');
    s = t();
    s.ship.cargo = [{ good: 'ore', tons: 40, job: -1, cost: 0 }];
    refused(s, id, 'why.trade.hold');
    s = t();
    s.ship.docked = tun.at;
    s.ship.cargo = [{ good: 'ore', tons: 4, job: -1, cost: 0 }];
    refused(s, tun.id, 'why.trade.carries');
    const carries = billFor(s, tun.id, 0).red.find((r) => r.key === 'why.trade.carries')!;
    expect(say(carries.key, carries.slots)).toBe(`A ${say('class.tun')}'s tanks take fuel and ice, and nothing else: not ore.`);
    s = t();
    s.ship.docked = tun.at;
    s.ship.mail = [{ ...copy(s0.ship.mail[0] ?? ({} as GameState['ship']['mail'][number])), n: 2 }];
    refused(s, tun.id, 'why.trade.sacks');
    s = t();
    s.money = 0;
    refused(s, id, 'why.trade.short');
    for (const k of ['why.trade.notHere', 'why.trade.missed', 'why.trade.lien', 'why.trade.impounded', 'why.trade.pledged', 'why.trade.berths', 'why.trade.hold', 'why.trade.carries', 'why.trade.sacks', 'why.trade.short']) expect(TEXT[k], k).toBeDefined();
  });

  it('the run over, the command refuses', () => {
    const s = base();
    const id = dockBy(s, 'whippet');
    s.ending = { kind: 'repossessed', t: s.time, flyOn: false };
    const before = hashValue(s);
    expect(applyCommand(s, { c: 'buyShip', ship: id, more: 0 })).toBe(false);
    expect(hashValue(s)).toBe(before);
  });
});

/** Step a day after the trade: the handover waited out, then the rest of the day passed in port. */
function aDay(s: GameState): void {
  const until = s.time + DAY;
  for (let n = 0; n < 20000 && s.time < until; n++) {
    if (s.event) applyCommand(s, { c: 'choose', choice: 0 });
    else if ((s.wait === null || s.clock.pace !== 'lapse') && s.alerts.length === 0) applyCommand(s, { c: 'wait', hours: Math.max(1, Math.ceil((until - s.time) / HOUR)) });
    step(s);
  }
}

describe('aboard the other hull (SPEC 8.10)', () => {
  it('every class traded into from a Dray: everyone berthed and at a post, her plan checked, what she carries within her numbers, and a day after', { timeout: 240_000 }, () => {
    const done: string[] = [];
    for (const pin of [PINS.everyClass, PINS.surplus]) {
    const s0 = base(2, pin);
    s0.ship.spares = { new: 2, used: 6, salvaged: 3 };
    s0.ship.medical = 10;
    s0.money = 400000;
    for (const cls of OWN_CLASSES) {
      if (done.includes(cls) || !s0.sector.ships.some((sh) => sh.cls === cls && surveyOf(s0, sh.id))) continue;
      done.push(cls);
      const s = copy(s0);
      const id = dockBy(s, cls);
      const b = billFor(s, id, 0);
      expect(b.red, cls).toEqual([]);
      const cash = s.money;
      expect(applyCommand(s, { c: 'buyShip', ship: id, more: 0 }), cls).toBe(true);
      expect(s.money, cls).toBe(cash - b.required - b.fee + b.over.reduce((n, o) => n + o.marks, 0));
      const plan = planOf(s);
      expect(s.ship.plan).toBe(cls);
      expect(checkPlan(plan, CARRIED), cls).toEqual([]);
      const berths = crewOf(s).map((p) => p.crew!.berth);
      for (const x of berths) expect(berthSpots(plan), cls).toContainEqual(x);
      expect(new Set(berths.map((x) => `${x.station}:${x.spot}`)).size).toBe(berths.length);
      expect(berths.every((x) => x.station !== captainBed(plan))).toBe(true);
      for (const p of crewOf(s)) expect(p.crew!.post === 'lock' || stationSpot(plan, p.crew!.post), `${cls} post`).toBeTruthy();
      for (const p of s.people) expect(plan.walkable[index(plan, p.at)] || plan.useOnly[index(plan, p.at)], `${cls} person ${p.id}`).toBe(true);
      expect(ashore(s), cls).toBe(true);
      const c = shipClass(s);
      expect(s.people.length).toBeLessThanOrEqual(c.berths);
      expect(cargoTons(s)).toBeLessThanOrEqual(c.hold);
      expect(Math.ceil(s.ship.fuel / FUEL_UNIT)).toBeLessThanOrEqual(c.tank);
      expect(Math.ceil(s.ship.rations / RATION_UNIT)).toBeLessThanOrEqual(c.stores);
      expect(GRADES.reduce((n, g) => n + s.ship.spares[g], 0)).toBeLessThanOrEqual(RACKS[cls]);
      expect(s.ship.medical).toBeLessThanOrEqual(MEDICAL.room[cls]);
      expect(s.air.length).toBe(plan.rooms.length);
      expect(s.yardUntil).toBe(s.time + SHIP_TRADE.handoverHours * HOUR);
      expect(s.sector.start).toMatchObject({ ship: id, port: s.ship.docked, price: b.takes!.price, t: s.time, gave: { ship: s0.ship.note, fetched: b.gives.fetches, by: b.gives.by } });
      expect(heldForHer(s.sector)).toContain(id);
      expect(heldForHer(s.sector)).not.toContain(s0.ship.note);
      quietShip(s);
      const t0 = s.time;
      expect(() => aDay(s), cls).not.toThrow();
      expect(s.time, `${cls} ${JSON.stringify({ w: s.wait, a: s.alerts, e: s.event?.id, c: s.clock, i: !!s.law.inspection, n: s.law.notice?.kind, col: !!s.law.collector })}`).toBeGreaterThanOrEqual(t0 + DAY);
      expect(s.ship.note, cls).toBe(id);
      expect(s.ending, cls).toBeNull();
    }
    }
    expect(done.sort()).toEqual([...OWN_CLASSES].sort());
  });

  it('a government\'s hull struck off is known to her old navy', () => {
    const s = base(0, PINS.surplus);
    s.money = 400000;
    const id = dockBy(s, 'cutter');
    expect(oldNavy(s)).toBeNull();
    expect(applyCommand(s, { c: 'buyShip', ship: id, more: 0 })).toBe(true);
    expect(oldNavy(s)).not.toBeNull();
  });

  it('the cargo behind the panels comes out into the open hold; the compartments stay with her old hull', () => {
    const s = base();
    s.ship.compartments = [{ tons: 2, grade: 2 }];
    s.ship.cargo = [{ good: 'narcotics', tons: 2, job: -1, cost: 0, hidden: 0 }];
    const old = s.ship.note;
    const id = dockBy(s, 'bullock');
    expect(applyCommand(s, { c: 'buyShip', ship: id, more: 0 })).toBe(true);
    expect(s.ship.cargo).toEqual([{ good: 'narcotics', tons: 2, job: -1, cost: 0 }]);
    expect(s.ship.compartments).toEqual([]);
    expect(s.sector.ships[old]!.kept!.compartments).toEqual([{ tons: 2, grade: 2 }]);
  });
});

/** The quarters stripped and made a hold (as tests/refit.test.ts draws it). */
const QUARTERS_TO_HOLD: RefitChange[] = [
  { k: 'remove', id: 'bunkPort' },
  { k: 'remove', id: 'bunkStar' },
  { k: 'remove', id: 'lockerPort' },
  { k: 'remove', id: 'lockerStar' },
  { k: 'room', id: 'quarters', kind: 'hold', deck: 0, x: 13, y: 6, w: 6, h: 3 },
];

describe('her old hull on the lot (SPEC 8.10, 8.11)', () => {
  it('lies there as she was sold, refit and all, and is bought back the same', { timeout: 30_000 }, () => {
    const s = base();
    s.money = 400000;
    s.ship.docked = s.sector.ports.find((p) => p.yard)!.place;
    expect(planRefit(s, QUARTERS_TO_HOLD).problems).toEqual([]);
    expect(applyCommand(s, { c: 'refit', changes: QUARTERS_TO_HOLD })).toBe(true);
    s.yardUntil = -1;
    s.wait = null;
    s.ship.finds = [{ kind: 'stash', fixture: 'breakers', slots: { person: '#p0', year: 1, ship: `#s${s.ship.note}`, marks: 250 }, found: -1 }];
    const old = s.ship.note;
    const was = copy({ decks: s.ship.decks, key: s.ship.decksKey, seams: s.ship.seams, components: s.ship.components, finds: s.ship.finds, hold: shipClass(s).hold, worth: worthOf(s) });
    const id = dockBy(s, 'whippet');
    const lender = surveyOf(s, id)!.lender;
    const entries = s.sector.chronicle.length;
    expect(applyCommand(s, { c: 'buyShip', ship: id, more: 0 })).toBe(true);
    const sh = s.sector.ships[old]!;
    expect(sh).toMatchObject({ owner: `#o${lender}`, at: s.ship.docked, captain: -1, loan: null });
    expect(sh.kept).toEqual({ decks: was.decks, seams: was.seams, components: was.components, finds: was.finds });
    // The chronicle: hers bought on the mortgage, her old hull bought for the lot citing it.
    const [bought, sale] = [s.sector.chronicle[entries]!, s.sector.chronicle[entries + 1]!];
    expect(bought).toMatchObject({ kind: 'signed', slots: { ship: `#s${id}`, org: `#o${s.debt.lender}` } });
    expect(sale).toMatchObject({ kind: 'bought', causes: [entries], slots: { ship: `#s${old}`, org: `#o${lender}` } });
    const people = s.sector.people[s.people[0]!.note]!;
    expect(people.offices.find((o) => o.of === `#s${old}`)!.to).toBeGreaterThanOrEqual(0);
    expect(people.offices.find((o) => o.of === `#s${id}`)!.to).toBe(-1);
    // Her survey reads her as she was sold.
    const sv = surveyOf(s, old)!;
    expect(sv.kept).toBe(true);
    expect(sv.stats.hold).toBe(was.hold);
    expect(sv.how).toBe('bought');
    // Bought back by the same rules: her plan, her parts, what was left aboard.
    s.yardUntil = -1;
    s.wait = null;
    expect(applyCommand(s, { c: 'buyShip', ship: old, more: 0 })).toBe(true);
    expect(s.ship.note).toBe(old);
    expect(s.ship.decks).toEqual(was.decks);
    expect(s.ship.decksKey).toBe(was.key);
    expect(s.ship.seams).toEqual(was.seams);
    expect(s.ship.components).toEqual(was.components);
    expect(s.ship.finds).toEqual(was.finds);
    expect(shipClass(s).hold).toBe(was.hold);
    expect(worthOf(s)).toBe(was.worth);
    expect(s.sector.ships[old]!.kept).toBeUndefined();
    expect(s.sector.ships[id]!.kept).toBeDefined();
    // A Whippet as drawn keeps no plan.
    expect(s.sector.ships[id]!.kept!.decks).toBeUndefined();
    expect(ownPlan('whippet').decksKey).toBeTruthy();
  });

  it('a hull a lot may not keep goes the way the history sends her, with its entry', () => {
    const s = base();
    const old = s.ship.note;
    s.sector.ships[old]!.built = s.sector.year - 60;
    const id = dockBy(s, 'bullock');
    const entries = s.sector.chronicle.length;
    const b = billFor(s, id, 0);
    expect(b.gives.own).toBe(true);
    expect(applyCommand(s, { c: 'buyShip', ship: id, more: 0 })).toBe(true);
    const sh = s.sector.ships[old]!;
    const after = s.sector.chronicle.slice(entries).map((e) => e.kind);
    // Too old for any lot: sold on to a master and into the fleet.
    expect(after).toContain('signed');
    expect(after.some((k) => k === 'sold' || k === 'sold.loan')).toBe(true);
    expect(sh.owner.startsWith('#p')).toBe(true);
    expect(s.fleet.some((h) => h.note === old)).toBe(true);
    expect(surveyOf(s, old)).toBeNull();
  });
});

describe('a save in the second hull (SPEC 4.7, 8.10)', () => {
  it('loads and steps the same as the run it came from', { timeout: 60_000 }, () => {
    const s = base(1);
    const id = dockBy(s, 'sumpter');
    expect(applyCommand(s, { c: 'buyShip', ship: id, more: 0 })).toBe(true);
    for (let i = 0; i < 300; i++) step(s);
    const back = decodeSave(encodeSave(s, [], 'v'));
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(hashValue(back.state)).toBe(hashValue(s));
    expect(planOf(back.state)).toBe(planOf(s));
    for (let i = 0; i < 3000; i++) {
      step(back.state);
      step(s);
    }
    expect(hashValue(back.state)).toBe(hashValue(s));
  });
});
