// Jump-to scenes (SPEC 17.6, the playtest kit): a run already in a given state, reached by playing real
// commands from the seed (tools/play.ts), never by writing state, so a scene is a real run: its form and its
// record replay to the same hash, and its "Copy replay" is as good as any other run's. The dev server opens
// one at `/?scene=<name>&seed=<seed>` (platform/dev.ts); `npm run tour -- <section>` starts its sections
// from them. A scene that can't be reached on a seed throws, saying why.

import { CARDS } from '../content/cards.ts';
import { isGov } from '../content/ships/classes.ts';
import { informerHere, tablesHere } from '../sim/cards.ts';
import { wayOffer } from '../sim/way.ts';
import { contractOffers, counter, sackRoom } from '../sim/mail.ts';
import { lawWaiting } from '../sim/inspection.ts';
import { DAY, HOUR } from '../content/tuning.ts';
import { GOODS, type Good } from '../content/goods.ts';
import { FUEL_UNIT, STOCK_PER_TON } from '../content/economy.ts';
import { ashore } from '../sim/commands.ts';
import { courseRefused, estimate, routeBetween, shipClass } from '../sim/course.ts';
import { inRegion } from '../sim/sector/sky.ts';
import { fencePrice, fenceRefused, gamingBanned } from '../sim/law.ts';
import { buyPrice, lawAt, market } from '../sim/market.ts';
import { newGame } from '../sim/newGame.ts';
import { portOf, supplyOffer } from '../sim/port.ts';
import { presetSetup, type Setup } from '../sim/setup.ts';
import type { GameState, PlanBlock, Recorded, RefitChange } from '../sim/state.ts';
import { timeToRun } from '../sim/flight.ts';
import { destinations } from '../sim/tasks.ts';
import { playBot } from './bot.ts';
import { CAPTAIN } from '../sim/newGame.ts';
import { ownPlan, planOf } from '../sim/plans.ts';
import { planRefit } from '../sim/refit.ts';
import { boardHere, lotsInReach, surveyOf, type ForSale } from '../sim/lots.ts';
import { billFor, sellUpRefused } from '../sim/shipTrade.ts';
import { canStand, isOutside, nodeAt } from '../sim/deck.ts';
import { RAIDS } from '../content/fleet.ts';
import { raided } from '../sim/fleet.ts';
import { bands } from '../sim/raids.ts';
import { nextDayOfMonth, player, type Player } from './play.ts';
import { PINS, type Pin } from './pins.ts';
import { answerForm } from './trouble.ts';
import { trouble } from '../sim/contacts.ts';
import { manned } from '../sim/flight.ts';
import { AIR_POINT, nearestFire } from '../sim/hazards.ts';
import { outfitter } from '../sim/gear.ts';
import { wrecksKnown } from '../sim/salvage.ts';
import { peopleHere } from '../sim/trust.ts';

const RAID_WEEKS = 40;

/** The refit scene's changes: the Dray's quarters stripped and made a second hold, and the cabin's bulkhead cut through. */
const QUARTERS_TO_HOLD: RefitChange[] = [
  { k: 'remove', id: 'bunkPort' },
  { k: 'remove', id: 'bunkStar' },
  { k: 'remove', id: 'lockerPort' },
  { k: 'remove', id: 'lockerStar' },
  { k: 'room', id: 'quarters', kind: 'hold', deck: 0, x: 13, y: 6, w: 6, h: 3 },
  { k: 'tile', deck: 0, x: 10, y: 6, to: 'floor' },
];

/** The drawing scene's pencil: the refit's, and both beds taken out. */
const NO_BED: RefitChange[] = [...QUARTERS_TO_HOLD, { k: 'remove', id: 'captainBed' }, { k: 'remove', id: 'berthBed' }];

/** One of the broker's papers over the port's (ui/broker): a hull's survey, the bill for her, or the bill selling up. */
export type SceneBroker = { k: 'survey'; ship: number } | { k: 'bill'; ship: number } | { k: 'sellUp' };

/** What the page opens over the deck once the scene is reached: one of the port's papers' tabs, a panel, the drawing table with a list pencilled, or a broker's paper. */
export type SceneUi = { port: 'dock' | 'market' | 'jobs' | 'post' | 'lender' | 'hall' | 'bar' | 'back' | 'yard' | 'outfitter' } | { panel: 'notebook' | 'almanac' } | { table: RefitChange[] } | { broker: SceneBroker } | null;

export interface Scene {
  name: string;
  /** For the dev panel and the docs. */
  about: string;
  /** Or worked out from where the scene ends (the hull lying there that a broker's paper is for). */
  ui: SceneUi | ((s: GameState) => SceneUi);
  /** A change to the preset form before the run starts (the ship class), or none. */
  form?(setup: Setup): void;
  /** The pin it is played on when no seed is named (tools/pins.ts): its situation is there. The scenes' own if none. */
  pin?: Pin;
  /** What it says on a seed whose sector lacks its situation: there it may fail so, and nowhere otherwise. */
  mayFail?: RegExp;
  play(p: Player): void;
}

export interface SceneRun {
  state: GameState;
  recorded: Recorded[];
  ui: SceneUi;
}

/** The first job's port (SPEC 4.5), or the nearest if the sector gave none. */
function firstPort(s: GameState): number {
  return s.first?.job.to ?? destinations(s)[0]!;
}

/** Under way at lapse, stop and pause: the scene is to be looked at. */
function pauseThere(p: Player): void {
  p.issue({ c: 'pause', on: true });
}

/** Cast off on the first job and lapse to the drive's fault (the first trip's own trouble, SPEC 9.5). */
function toFault(p: Player): void {
  p.issue({ c: 'speed', speed: 2 });
  p.castOff(firstPort(p.s));
  p.until(() => p.s.alerts.length > 0 || p.s.flight === null);
  if (p.s.alerts.length === 0) throw new Error('the first trip ended with no fault');
}

/** On to the first job's port: repair, back to the watch bill, docked there, the captain awake. */
function toArrival(p: Player): void {
  toFault(p);
  const to = p.s.flight!.to;
  // Customs seen through (SPEC 13.4): the first cargo's declaration signed and the inspectors let aboard.
  p.carryOn(() => p.s.flight === null && p.s.wait === null && p.s.ship.docked === to && !lawWaiting(p.s) && !p.s.event);
}

/** Ashore at the first job's port with the cargo signed for (SPEC 4.5.1). */
function toHandedOver(p: Player): void {
  toArrival(p);
  p.goAshore();
  p.carryOn(() => p.s.first === null || p.s.first.handed, 50000);
}

/**
 * Sign on `n` hands at the hall here, the best piloting and mechanics first (the bot's choice), passing a
 * day at a time until the hall has them (it turns over every few days).
 */
function signOn(p: Player, n: number): void {
  const s = p.s;
  const hands = () => s.people.filter((q) => q.role === 'crew').length;
  for (let days = 0; hands() < n; days++) {
    if (days > 30) throw new Error(`no hands at the hall in 30 days (${hands()} of ${n})`);
    p.goAshore();
    const best = [...s.hall].sort((a, b) => b.skills.piloting + b.skills.mechanics - a.skills.piloting - a.skills.mechanics || a.id - b.id);
    for (const h of best) if (hands() < n) p.issue({ c: 'hire', hand: h.id, terms: 'wage' });
    if (hands() < n) p.waitUntil(s.time + DAY);
  }
}

/** Is there a back room at this place: a port with a market under a government that bans something, a good or the card table (sim/law.ts `backRoomHere`)? */
function backRoomAt(s: GameState, place: number): boolean {
  const owner = s.sector.places[place]!.owner;
  return owner >= 0 && portOf(s, place)?.authority === 'government' && !!market(s, place) && (gamingBanned(s, place) || GOODS.some((g) => lawAt(s, place, g) === 'banned'));
}

/** The ports she can reach on the fuel aboard, nearest first. */
function reachable(s: GameState): number[] {
  return destinations(s).filter((to) => {
    const e = estimate(s, s.ship.docked!, to, 'cruise');
    return !!e && e.fuel <= e.fuelAboard;
  });
}

/** Ashore at a port with a back room, found: here if there is one, else the nearest in reach. */
function toBackRoom(p: Player, want: (place: number) => boolean = () => true): void {
  const s = p.s;
  p.issue({ c: 'speed', speed: 2 });
  const here = s.ship.docked!;
  if (!(backRoomAt(s, here) && want(here))) {
    // A full tank first, for the reach.
    p.goAshore();
    p.bunker(1500);
    const to = reachable(s).find((x) => backRoomAt(s, x) && want(x));
    if (to === undefined) throw new Error('no port with a back room in reach');
    p.sail(to);
  }
  p.goAshore();
  p.must({ c: 'backRoom' });
}

/** Goods the fence here sells that are banned at `to` too, under a government there (so customs would look). */
function contraband(s: GameState, from: number, to: number): Good[] {
  if (portOf(s, to)?.authority !== 'government' || s.sector.places[to]!.owner < 0) return [];
  const m = market(s, from);
  return GOODS.filter((g, i) => lawAt(s, from, g) === 'banned' && lawAt(s, to, g) === 'banned' && !!m && m.stock[i]! >= STOCK_PER_TON && m.target[i]! > 0);
}

/** Where to carry banned goods from a back room at `from`: the nearest port on a full tank where they are banned too. */
function smugglingRun(s: GameState, from: number): { to: number; goods: Good[] } | null {
  const tank = shipClass(s).tank - 5;
  const near = s.sector.distances
    .filter((d) => d.a === from || d.b === from)
    .sort((a, b) => a.hours - b.hours || Math.min(a.a, a.b) - Math.min(b.a, b.b))
    .map((d) => (d.a === from ? d.b : d.a));
  for (const to of near) {
    const goods = contraband(s, from, to);
    const e = estimate(s, from, to, 'cruise');
    if (goods.length && e && e.fuel <= tank) return { to, goods };
  }
  return null;
}

/** What `tons` of a good cost in the back room here, ton by ton as the stock falls (sim/law.ts `fenceDeal`); the stock is put back. */
function dealCost(s: GameState, good: Good, tons: number): number {
  const m = market(s, s.ship.docked!)!;
  const i = GOODS.indexOf(good);
  const was = m.stock[i]!;
  let sum = 0;
  for (let t = 0; t < tons; t++) {
    sum += fencePrice(s, m, i, 'buy');
    m.stock[i]! -= STOCK_PER_TON;
  }
  m.stock[i] = was;
  return sum;
}

/** Under way in another class (the form's Applicant line), on the seed where a lender holds one of each. */
const CLASS_NAMES = { whippet: 'Whippet', bullock: 'Bullock', sumpter: 'Sumpter', hackney: 'Hackney', tun: 'Tun', mule: 'Mule', cutter: 'Cutter', mastiff: 'Mastiff', palfrey: 'Palfrey' } as const;
const classScene = (cls: keyof typeof CLASS_NAMES): Scene => ({
  name: cls,
  // A government's kind is on a lot only as surplus (SPEC 8.9.1): a seed of its own.
  pin: isGov(cls) ? 'surplus' : 'everyClass',
  mayFail: /lender/,
  about: `A ${CLASS_NAMES[cls]} (the form's Applicant line), under way on the first job a few hours out. Paused. On a seed with a ${CLASS_NAMES[cls]} in a lender's hands.`,
  ui: null,
  form: (setup) => (setup.applicant.shipClass = cls),
  play: (p) => {
    if (p.s.ship.plan !== cls) throw new Error(`no ${CLASS_NAMES[cls]} in a lender's hands on this seed`);
    outward(p);
    pauseThere(p);
  },
});
const CLASS_SCENES: Scene[] = (Object.keys(CLASS_NAMES) as (keyof typeof CLASS_NAMES)[]).map(classScene);

export const SCENES: Scene[] = [
  {
    name: 'start',
    about: 'A new run on the preset form, docked at the lender\'s port.',
    ui: null,
    play: () => {},
  },
  {
    name: 'underway',
    about: 'Cast off on the first job with the watch bill filled, part way there, before the fault. Paused.',
    ui: null,
    play: (p) => {
      p.issue({ c: 'speed', speed: 2 });
      p.castOff(firstPort(p.s));
      const f = () => p.s.flight!;
      // Mid-trip, or a little short of the fault if it comes first.
      p.until(() => f().stage === 'way' && f().done >= Math.min(Math.floor(f().need / 2), f().faultAt >= 0 ? f().faultAt - Math.floor(f().need / 20) : f().need));
      pauseThere(p);
    },
  },
  {
    name: 'fault',
    about: 'The first job under way: the drive\'s fault just raised (the sim pauses).',
    ui: null,
    play: toFault,
  },
  {
    name: 'arrived',
    about: 'Docked at the first job\'s port after the fault and the repair, customs seen through, still aboard: the cargo not yet handed over.',
    ui: null,
    play: toArrival,
  },
  {
    name: 'docked',
    about: 'Ashore at the first job\'s port, the cargo handed over; the dock office open.',
    ui: { port: 'dock' },
    play: toHandedOver,
  },
  {
    name: 'market',
    about: 'Ashore at the start port, the market board open.',
    ui: { port: 'market' },
    play: (p) => {
      p.issue({ c: 'speed', speed: 2 });
      p.goAshore();
    },
  },
  {
    name: 'post',
    about: 'Ashore at the start port, the port\'s papers open at the post office: a pigeonhole\'s sacks taken and the postmaster\'s first run signed (SPEC 7.6).',
    ui: { port: 'post' },
    play: (p) => {
      p.issue({ c: 'speed', speed: 2 });
      p.goAshore();
      const s = p.s;
      const offer = contractOffers(s)[0];
      if (offer) p.issue({ c: 'mailContract', to: offer.to });
      const row = counter(s).sort((a, b) => b.hand - a.hand || a.to - b.to)[0];
      if (row) p.issue({ c: 'mail', to: row.to, n: Math.min(row.hand, sackRoom(s)) });
    },
  },
  {
    name: 'mailbag',
    about: 'The first job under way with the mail for its port aboard, part way there: the sacks on the hold\'s bays (SPEC 7.6). Paused.',
    ui: null,
    play: (p) => {
      const s = p.s;
      p.issue({ c: 'speed', speed: 2 });
      p.goAshore();
      const to = firstPort(s);
      const row = counter(s).find((r) => r.to === to);
      if (row) p.issue({ c: 'mail', to, n: Math.min(row.hand, sackRoom(s)) });
      p.castOff(to);
      const f = () => p.s.flight!;
      p.until(() => f().stage === 'way' && f().done >= Math.min(Math.floor(f().need / 3), f().faultAt >= 0 ? f().faultAt - Math.floor(f().need / 20) : f().need));
      pauseThere(p);
    },
  },
  {
    name: 'hall',
    about: 'Ashore at the start port, the hiring hall open.',
    ui: { port: 'hall' },
    play: (p) => {
      p.issue({ c: 'speed', speed: 2 });
      p.goAshore();
    },
  },
  {
    name: 'crew',
    about: 'Two hands signed on at the start port, then under way on the first job with the watch bill filled (a row each). Paused.',
    ui: null,
    play: (p) => {
      p.issue({ c: 'speed', speed: 2 });
      signOn(p, 2);
      p.castOff(firstPort(p.s));
      // A few hours out, past casting off, so the rota is running.
      const left = p.s.time;
      p.until(() => p.s.alerts.length > 0 || (p.s.flight!.stage === 'way' && p.s.time - left >= 6 * HOUR));
      pauseThere(p);
    },
  },
  {
    name: 'payday',
    about: 'Two hands aboard, the first job delivered, time passed in port to the day before the 1st: wages and the bill fall due tomorrow.',
    ui: null,
    play: (p) => {
      p.issue({ c: 'speed', speed: 2 });
      signOn(p, 2);
      const to = firstPort(p.s);
      p.sail(to);
      p.goAshore();
      p.carryOn(() => p.s.first === null || p.s.first.handed, 50000);
      // The last day of the month, mid-morning.
      p.waitUntil(nextDayOfMonth(p.s, 30, 9));
    },
  },
  {
    name: 'backroom',
    about: 'Ashore at a port with a back room (the start port\'s, or the nearest in reach), found; its tab open.',
    ui: { port: 'back' },
    play: (p) => toBackRoom(p),
  },
  {
    name: 'customs',
    about: 'The first job delivered (for the cash), banned goods bought in a back room (there or the nearest in reach), carried to the nearest port where they are banned too, and coming in to dock there: customs at the berth. Paused in lapse.',
    ui: null,
    play: (p) => {
      const s = p.s;
      toHandedOver(p);
      toBackRoom(p, (place) => smugglingRun(s, place) !== null);
      const run = smugglingRun(s, s.ship.docked!)!;
      // Keep the cash for the fuel the run needs, and a little.
      const e = estimate(s, s.ship.docked!, run.to, 'cruise')!;
      const keep = Math.max(0, e.fuel + 10 - Math.floor(s.ship.fuel / FUEL_UNIT)) * (supplyOffer(s, 'fuel')?.price ?? 0) + 300;
      let bought = 0;
      for (const good of run.goods) {
        for (let tons = 8 - bought; tons >= 1; tons--) {
          if (fenceRefused(s, 'buy', good, tons) || s.money - dealCost(s, good, tons) < keep) continue;
          p.must({ c: 'fence', side: 'buy', good, tons });
          bought += tons;
          break;
        }
        if (bought >= 8 || s.law.held >= 0 || s.law.notice) break;
      }
      if (!bought) throw new Error('the fence sold nothing she could afford');
      if (s.law.notice || s.law.held >= 0) throw new Error('arrested in the back room (an informer)');
      p.bunker(200);
      p.castOff(run.to);
      p.carryOn(() => s.flight?.stage === 'dock' || s.flight === null);
      if (s.flight === null) throw new Error('docked before the scene could stop short');
      pauseThere(p);
    },
  },
  {
    name: 'month3',
    mayFail: /before month 3/,
    about: 'The bot\'s careful hauler (v2, alone) played to the start of month 3 (day 60).',
    ui: null,
    play: (p) => {
      const r = playBot(p.s.setup, { maxDays: 60 });
      // The careful hauler keeps no spares: on some seeds she doesn't live to see it.
      if (r.state.ending) throw new Error('her run ended before month 3; try another seed');
      // The bot plays its own copy of the run: take it over, record and all.
      Object.assign(p.s, r.state);
      p.recorded.push(...r.recorded);
      if (p.s.flight) pauseThere(p);
    },
  },
];

/** The nearest port with a yard: here, or in reach on a full tank. */
function toYard(p: Player): void {
  const s = p.s;
  p.issue({ c: 'speed', speed: 2 });
  if (!portOf(s, s.ship.docked!)?.yard) {
    p.goAshore();
    p.bunker(800);
    const to = reachable(s).find((x) => portOf(s, x)?.yard);
    if (to === undefined) throw new Error('no yard in reach');
    p.sail(to);
  }
  p.goAshore();
}

/** Under way on the first job, the watch bill filled, a few hours out. */
function outward(p: Player): void {
  p.issue({ c: 'speed', speed: 2 });
  p.castOff(firstPort(p.s));
  const left = p.s.time;
  p.until(() => p.s.alerts.length > 0 || (p.s.flight!.stage === 'way' && p.s.time - left >= 3 * HOUR));
}

/** M3's scenes (SPEC 8.4-8.11): each reached by real commands from the seed. */
const UPKEEP_SCENES: Scene[] = [
  {
    name: 'tell',
    about: 'Under way after the first job, the captain at the engine board until a tell is caught (seen, heard, or smelled at its fixture). Paused.',
    ui: null,
    play: (p) => {
      toHandedOver(p);
      const s = p.s;
      const caught = () => s.ship.components.some((c) => c.tell?.seen);
      for (let k = 0; k < 8 && !caught(); k++) {
        p.carryOn(() => !s.event && !lawWaiting(s) && s.wait === null);
        p.goAshore();
        p.bunker(800);
        const to = reachable(s).sort((a, b) => (estimate(s, s.ship.docked!, b, 'cruise')?.totalDs ?? 0) - (estimate(s, s.ship.docked!, a, 'cruise')?.totalDs ?? 0))[0];
        if (to === undefined) throw new Error('nowhere in reach');
        p.castOff(to);
        // The watch bill chalked for the engine board and sleep: a mechanic's watch catches tells (SPEC 9.3).
        const hours = Math.max(8, Math.ceil((timeToRun(s) ?? HOUR) / HOUR));
        const blocks: PlanBlock[] = [];
        for (let h = 0; h < hours; h += 24) blocks.push({ act: 'engine', hours: 16 }, { act: 'sleep', hours: 8 });
        p.must({ c: 'plan', blocks });
        p.issue({ c: 'pace', pace: 'lapse' });
        p.carryOn(() => caught() || s.flight === null);
      }
      if (!caught()) throw new Error('no tell caught in eight trips');
      pauseThere(p);
    },
  },
  {
    name: 'fire',
    about: 'The first trip\'s drive fault left alone: it shuts the drive down and the engine room catches fire; the adrift slip answered (wait), so the flames show. Paused.',
    ui: null,
    play: (p) => {
      toFault(p);
      p.issue({ c: 'pause', on: false });
      p.until(() => p.s.fires.length > 0, 20000);
      // Adrift with the drive down: the slip answered (wait), so it doesn't cover the deck.
      if (p.s.event?.id === 'adrift') p.must({ c: 'choose', choice: 1 });
      p.until(() => p.s.fires.length >= 6, 40000);
      pauseThere(p);
    },
  },
  {
    name: 'vacuum',
    about: 'The fire scene, then the engine room vented to space from the bridge\'s breakers: the air going. Paused.',
    ui: null,
    play: (p) => {
      toFault(p);
      p.issue({ c: 'pause', on: false });
      p.until(() => p.s.fires.length > 0, 20000);
      // Adrift with the drive down: the slip first (wait), then the vent.
      if (p.s.event?.id === 'adrift') p.must({ c: 'choose', choice: 1 });
      const room = planOf(p.s).rooms.findIndex((r) => r.kind === 'engine');
      p.must({ c: 'man', who: CAPTAIN, station: 'breakers' });
      p.until(() => p.s.people[0]!.task?.kind === 'man' && p.s.people[0]!.task.doing, 20000);
      p.must({ c: 'vent', who: CAPTAIN, room, open: true });
      p.issue({ c: 'pause', on: false });
      p.until(() => p.s.alerts.some((a) => a.kind === 'vacuum'), 20000);
      pauseThere(p);
    },
  },
  {
    name: 'eva',
    about: 'Under way on the first job, the captain ordered to maintain a radiator: suited, out through the lock, on the roof. Paused.',
    ui: null,
    play: (p) => {
      outward(p);
      const plan = planOf(p.s);
      const rad = plan.fixtures.find((f) => f.kind === 'radiator')!;
      p.issue({ c: 'pace', pace: 'action' });
      p.must({ c: 'maintain', who: CAPTAIN, component: 'cooling', fixture: rad.id });
      p.issue({ c: 'pause', on: false });
      p.until(() => isOutside(plan, p.s.people[0]!.at) && p.s.people[0]!.path.length === 0, 40000);
      pauseThere(p);
    },
  },
  {
    name: 'yard',
    about: 'Ashore at the nearest port with a yard (the start port, or the nearest in reach on a full tank): the yard\'s work sheet open.',
    ui: { port: 'yard' },
    play: toYard,
  },
  {
    name: 'refit',
    about: 'At the nearest yard, a refit signed for and its hours passed (SPEC 8.12): the Dray\'s quarters stripped and made a second hold (four berths for eighteen squares of cargo floor), and the bulkhead between the cabin and the corridor cut through, which leaves its seam in the deck.',
    ui: null,
    play: (p) => {
      toYard(p);
      p.must({ c: 'refit', changes: QUARTERS_TO_HOLD });
      p.carryOn(() => p.s.wait === null);
    },
  },
  {
    name: 'drawing',
    about: 'Ashore at the nearest yard, up at the drawing table (SPEC 8.12): the refit scene\'s changes pencilled and not signed, and both beds taken out, so two lines stand in red pencil (no berth for her, no bed).',
    ui: { table: NO_BED },
    play: toYard,
  },
  {
    name: 'adrift',
    about: 'The first trip\'s drive fault, shut down from the helm ("shut it down and limp"): no thrust, she is adrift, and the slip asks what to do.',
    ui: null,
    play: (p) => {
      toFault(p);
      p.must({ c: 'man', who: CAPTAIN, station: 'helm' });
      p.issue({ c: 'pause', on: false });
      p.until(() => p.s.people[0]!.task?.kind === 'man' && p.s.people[0]!.task.station === 'helm' && p.s.people[0]!.task.doing, 20000);
      p.must({ c: 'limp', component: 'drive' });
      p.until(() => p.s.event?.id === 'adrift', 20000);
    },
  },
  ...CLASS_SCENES,
];
SCENES.push(...UPKEEP_SCENES);

/**
 * Adrift with too little cash (SPEC 7.3): most of the cash paid off the mortgage at the start port's desk, the first
 * job's fault shut down from the helm, and the tow called: its fee is more than she has, so the application for
 * an advance comes by comms.
 */
function toLoanForm(p: Player): void {
  const s = p.s;
  p.issue({ c: 'speed', speed: 2 });
  p.goAshore();
  p.must({ c: 'pay', amount: s.money - 300 });
  toFault(p);
  p.must({ c: 'man', who: CAPTAIN, station: 'helm' });
  p.issue({ c: 'pause', on: false });
  p.until(() => s.people[0]!.task?.kind === 'man' && s.people[0]!.task.station === 'helm' && s.people[0]!.task.doing, 20000);
  p.must({ c: 'limp', component: 'drive' });
  p.until(() => s.event?.id === 'adrift', 20000);
  p.must({ c: 'choose', choice: 0 });
  if (!s.credit.form) throw new Error('no application came by comms');
}

/** New debt's scenes (SPEC 7.3): the application, and a creditor's letter after a missed payment. */
SCENES.push(
  {
    name: 'loan',
    about: 'Adrift with 300 marks (the rest paid off the mortgage at the start): the tow called, and the application for an advance read out over comms.',
    ui: null,
    play: toLoanForm,
  },
  {
    name: 'letter',
    about: 'The loan scene signed with the cheapest offer, towed in, then time passed in port past two 1sts without paying: the creditor\'s letter about the missed payment in its envelope on the desk, and the creditors on the lender\'s page.',
    ui: { port: 'lender' },
    play: (p) => {
      const s = p.s;
      toLoanForm(p);
      answerForm(p);
      if (!s.credit.loans.length) throw new Error('nobody lent');
      p.issue({ c: 'pace', pace: 'lapse' });
      p.carryOn(() => s.flight === null && s.ship.docked !== null && s.wait === null);
      p.goAshore();
      const l = s.credit.loans[0]!;
      p.waitUntil((l.first + 1) * 30 * DAY + 9 * HOUR);
    },
  },
);

/** A few tons of the cheapest legal good the market here sells, so the declaration has something on it. */
function buySome(p: Player): void {
  const s = p.s;
  const m = market(s, s.ship.docked!);
  if (!m) return;
  const cheap = GOODS.filter((g, i) => g !== 'fuel' && g !== 'rations' && lawAt(s, s.ship.docked!, g) === 'legal' && buyPrice(s, m, i) > 0)
    .sort((a, b) => buyPrice(s, m, GOODS.indexOf(a)) - buyPrice(s, m, GOODS.indexOf(b)))[0];
  if (cheap && buyPrice(s, m, GOODS.indexOf(cheap)) * 3 < s.money - 1500) p.issue({ c: 'buy', good: cheap, tons: 3 });
}

/** Ports in reach under a government (where customs look), nearest first. */
function lawPorts(s: GameState): number[] {
  return reachable(s).filter((x) => portOf(s, x)?.authority === 'government' && s.sector.places[x]!.owner >= 0);
}

/**
 * The first job handed over, then trips to the nearest port under a government and back, a few tons of a legal
 * good aboard, until a check comes at a berth (the seed's own roll): the declaration on the counter, and customs
 * meaning to look once it is signed. Declarations they'd wave through are signed on the way.
 */
function toInspection(p: Player): void {
  const s = p.s;
  toHandedOver(p);
  for (let k = 0; k < 12 && !s.law.inspection?.check; k++) {
    p.carryOn(() => !s.event && !lawWaiting(s) && s.wait === null);
    p.goAshore();
    p.bunker(1200);
    buySome(p);
    const to = lawPorts(s)[0];
    if (to === undefined) throw new Error('no port under a government in reach');
    p.castOff(to);
    p.carryOn(() => !!s.law.inspection || (s.flight === null && s.ship.docked === to && s.wait === null));
  }
  if (!s.law.inspection?.check) throw new Error('no check at a berth in twelve trips');
  // An arrival event at the same berth is answered first.
  p.carryOn(() => !s.event);
}

/** Every good aboard, for a declaration ticked in full. */
function aboard(s: GameState): Good[] {
  return GOODS.filter((g) => s.ship.cargo.some((l) => l.good === g));
}

/** The law's scenes (M4a: SPEC 13.4-13.7, 7.3, 11.5, 14.4), each reached by real commands from the seed. */
SCENES.push(
  {
    name: 'inspection',
    about: 'Trips from the first job\'s port to the nearest port under a government with a few tons of a legal good, until a check comes at a berth: the customs declaration on the counter (signed, they will look).',
    ui: null,
    play: toInspection,
  },
  {
    name: 'search',
    about: 'The inspection scene, everything declared, the inspectors let aboard: two figures in grey walking to the hold. Paused.',
    ui: null,
    play: (p) => {
      toInspection(p);
      p.must({ c: 'declare', goods: aboard(p.s), answer: 'comply' });
      const i = p.s.law.inspection!;
      p.until(() => !p.s.law.inspection || i.stage !== 'search' || i.look > 0, 20000);
      pauseThere(p);
    },
  },
  {
    name: 'bribe',
    about: 'The inspection scene, signed with an envelope: taken (waved through, the log says so) or refused (a charge, and the inspectors aboard). Paused.',
    ui: null,
    play: (p) => {
      toInspection(p);
      p.must({ c: 'declare', goods: aboard(p.s), answer: 'bribe' });
      if (p.s.law.inspection) p.until(() => !p.s.law.inspection || p.s.law.inspection.look > 0, 20000);
      pauseThere(p);
    },
  },
  {
    name: 'compartment',
    about: 'At the nearest yard: a grade 2 hidden compartment fitted (its hours passed), a few tons of a legal good bought, and stowed behind the panel at the tie-downs.',
    ui: null,
    play: (p) => {
      const s = p.s;
      toYard(p);
      p.must({ c: 'compartment', grade: 2 });
      p.carryOn(() => s.wait === null);
      p.goAshore();
      buySome(p);
      const lot = s.ship.cargo.find((l) => l.job < 0 && l.hidden === undefined);
      if (!lot) throw new Error('nothing bought to stow');
      p.must({ c: 'stow', who: CAPTAIN, good: lot.good, tons: Math.min(lot.tons, 6), into: 0 });
      p.carryOn(() => s.wait === null && s.people[0]!.task?.kind !== 'stow');
    },
  },
  {
    name: 'impound',
    about: 'Nothing paid on the mortgage: past two 1sts in port (a lien), then cast off for the nearest port of the lender\'s government: impounded at the berth, the notice on the counter.',
    ui: null,
    play: (p) => {
      const s = p.s;
      p.issue({ c: 'speed', speed: 2 });
      p.goAshore();
      p.waitUntil(nextDayOfMonth(s, 1, 9) + 3 * 30 * DAY);
      if (!s.debt.lien) throw new Error('no lien');
      const owner = s.sector.places[s.sector.orgs[s.debt.lender]!.base]!.owner;
      const to = reachable(s).find((x) => s.sector.places[x]!.owner === owner && portOf(s, x)?.authority === 'government');
      if (to === undefined) throw new Error('no port of the lender\'s government in reach');
      p.castOff(to);
      p.carryOn(() => s.law.notice?.kind === 'impound' || (s.flight === null && s.ship.docked === to && s.wait === null && !lawWaiting(s)));
      if (s.law.notice?.kind !== 'impound') throw new Error('not impounded');
    },
  },
  {
    name: 'death',
    about: 'The vacuum scene, then the captain walked into the vented engine room and left there: down, dying, dead. The file closed, with the epitaph.',
    ui: null,
    play: (p) => {
      const s = p.s;
      toFault(p);
      p.issue({ c: 'pause', on: false });
      p.until(() => s.fires.length > 0, 20000);
      if (s.event?.id === 'adrift') p.must({ c: 'choose', choice: 1 });
      const plan = planOf(s);
      const room = plan.rooms.findIndex((r) => r.kind === 'engine');
      p.must({ c: 'man', who: CAPTAIN, station: 'breakers' });
      p.until(() => s.people[0]!.task?.kind === 'man' && s.people[0]!.task.doing, 20000);
      p.must({ c: 'vent', who: CAPTAIN, room, open: true });
      p.issue({ c: 'pause', on: false });
      p.until(() => s.alerts.some((a) => a.kind === 'vacuum'), 20000);
      const r = plan.rooms[room]!;
      let to: { deck: number; x: number; y: number } | null = null;
      for (let y = r.y; y < r.y + r.h && !to; y++) for (let x = r.x; x < r.x + r.w && !to; x++) if (canStand(plan, { deck: r.deck, x, y })) to = { deck: r.deck, x, y };
      if (!to) throw new Error('nowhere to stand in the engine room');
      p.must({ c: 'walk', who: CAPTAIN, to });
      p.until(() => !!s.ending, 600000);
    },
  },
);

/** Rations for a trip of `days` for everyone aboard, if the cash runs to it. */
function victual(p: Player, days: number): void {
  const s = p.s;
  const o = supplyOffer(s, 'rations');
  const want = days * s.people.length - Math.floor(s.ship.rations / DAY);
  if (o && want > 0) p.issue({ c: 'supply', what: 'rations', units: Math.min(want, o.room, o.stock, Math.max(0, Math.floor((s.money - 600) / Math.max(1, o.price)))) });
}

/** Systems with a living pirate band's haven, and those a lane off (sim/contacts.ts: where pirates come). */
function pirateWaters(s: GameState): number[] {
  const out: number[] = [];
  for (const o of s.sector.orgs) {
    if (o.kind !== 'band' || o.ended >= 0) continue;
    const sys = s.sector.places[o.base]?.system;
    if (sys === undefined) continue;
    if (!out.includes(sys)) out.push(sys);
    for (const l of s.sector.lanes) if (l.charted >= 0 && (l.a === sys || l.b === sys)) for (const x of [l.a, l.b]) if (!out.includes(x)) out.push(x);
  }
  return out;
}

/**
 * After the first job, trip after trip to ports in reach (in `toward`'s systems first, never straight back),
 * carrying a few tons of something, until `found` holds as the sim steps; throws after `trips`.
 */
function sailUntil(p: Player, found: () => boolean, toward: number[] = [], trips = 16): void {
  const s = p.s;
  toHandedOver(p);
  let came = -1;
  for (let k = 0; k < trips; k++) {
    p.carryOn(() => !s.event && !lawWaiting(s) && s.wait === null);
    p.goAshore();
    p.bunker(900);
    victual(p, 12);
    if (!s.ship.cargo.length) buySome(p);
    if (s.law.held >= 0) p.issue({ c: 'payFines' });
    const here = s.ship.docked!;
    const options = reachable(s).filter((x) => x !== here && x !== came && !courseRefused(s, x, 'cruise'));
    const to = options.find((x) => toward.includes(s.sector.places[x]!.system)) ?? options[k % Math.max(1, options.length)];
    if (to === undefined) throw new Error('nowhere in reach');
    came = here;
    p.castOff(to);
    p.carryOn(() => found() || (s.flight === null && s.wait === null && !s.event && !lawWaiting(s)));
    if (found()) return;
  }
  throw new Error(`not met in ${trips} trips`);
}

/** A contact report out for trouble of a kind (or any). */
const reportFor = (s: GameState, kind?: string) => {
  const c = s.scope.contacts.find((x) => x.id === s.scope.slip);
  return !!c && c.kind !== 'trader' && (!kind || c.kind === kind);
};

/** Pirates on the scope, answered with carry on, then hove to when they hail: their demand at the lock. */
function toPirates(p: Player): void {
  const s = p.s;
  p.issue({ c: 'speed', speed: 2 });
  const waters = pirateWaters(s);
  // Bands keep their havens out of the way (SPEC 5.2.2): most starts are far from any; the scene needs one near.
  if (!waters.includes(s.sector.places[s.ship.docked!]!.system)) throw new Error('no pirate waters within a lane of the start (this scene has a seed of its own: leave the seed off)');
  sailUntil(p, () => reportFor(s, 'pirate') || trouble(s)?.kind === 'pirate', waters, 24);
  if (s.scope.slip >= 0) p.must({ c: 'contact', answer: 'carryOn' });
  p.issue({ c: 'pace', pace: 'lapse' });
  p.until(() => s.alerts.some((a) => a.kind === 'contact') || !!s.boarding || !trouble(s), 400000);
  if (!s.boarding && trouble(s)) {
    // To the helm to heave to; a captain asleep on their feet can't, and they catch her as she is.
    if (!manned(s, 'helm') && p.issue({ c: 'man', who: CAPTAIN, station: 'helm' })) p.until(() => manned(s, 'helm') || !!s.boarding, 20000);
    if (!s.boarding && manned(s, 'helm')) p.issue({ c: 'contact', answer: 'heaveTo' });
    p.until(() => !!s.boarding || !trouble(s), 400000);
  }
  if (s.boarding?.kind !== 'pirate') throw new Error('the pirates never came alongside');
}

/** M4b's scenes (SPEC 10.7, 15.1, 11.6, 9.4), each reached by real commands from the seed. */
SCENES.push(
  {
    name: 'contact',
    about: 'After the first job, trips to ports in reach until something that isn\'t a ship passing by shows on the scope hours out: the contact report on the counter, the scope in the right-hand panel. Paused.',
    ui: null,
    play: (p) => {
      p.issue({ c: 'speed', speed: 2 });
      sailUntil(p, () => reportFor(p.s));
      pauseThere(p);
    },
  },
  {
    name: 'chase',
    about: 'The contact scene, answered with carry on, run on until they come within the chase\'s range and hail: the last minutes, in action pace. Paused.',
    ui: null,
    play: (p) => {
      const s = p.s;
      p.issue({ c: 'speed', speed: 2 });
      sailUntil(p, () => (reportFor(s) && trouble(s)!.wants !== 'pass') || trouble(s)?.stage === 'chase', [], 24);
      if (s.scope.slip >= 0) p.must({ c: 'contact', answer: 'carryOn' });
      p.issue({ c: 'pace', pace: 'lapse' });
      p.until(() => trouble(s)?.stage === 'chase' || !trouble(s), 400000);
      if (trouble(s)?.stage !== 'chase') throw new Error('no chase');
      pauseThere(p);
    },
  },
  {
    name: 'pirates',
    pin: 'pirates',
    mayFail: /pirate waters/,
    about: 'Trips into pirate waters (a band\'s haven system or a lane off) until pirates show on the scope; carried on, hove to when they hail: their demand at the lock, and why they took to it.',
    ui: null,
    play: toPirates,
  },
  {
    name: 'fight',
    pin: 'pirates',
    mayFail: /pirate waters/,
    about: 'The pirates scene with an ex-soldier for captain (Fighting 3), answered with a fight, the captain standing: the fight\'s paper at its first round, the odds of each choice on its button.',
    ui: null,
    form: (setup) => {
      setup.applicant.background = 'exSoldier';
    },
    play: (p) => {
      const s = p.s;
      toPirates(p);
      p.must({ c: 'board', answer: 'fight' });
      p.must({ c: 'fight', side: s.fight!.side });
    },
  },
  {
    name: 'gear',
    about: 'Ashore at the first job\'s port (or the nearest port with an outfitter): a padded vest bought for the captain at the outfitter\'s.',
    ui: { port: 'outfitter' },
    play: (p) => {
      const s = p.s;
      p.issue({ c: 'speed', speed: 2 });
      toHandedOver(p);
      if (!outfitter(s).length) {
        p.bunker(800);
        const to = reachable(s).find((x) => (portOf(s, x)?.size ?? 0) >= 2);
        if (to === undefined) throw new Error('no outfitter in reach');
        p.sail(to);
        p.goAshore();
      }
      p.must({ c: 'gear', who: CAPTAIN, kind: 'vest', quality: 1 });
    },
  },
  {
    name: 'flee',
    about: 'Two hands who are no mechanics signed on, the first trip\'s drive fault left alone until the engine room burns: the hands go to it with extinguishers, the captain vents the engine room from the breakers, and the hands get out of the thin air, the last out shutting the door. Paused.',
    ui: null,
    play: (p) => {
      const s = p.s;
      p.issue({ c: 'speed', speed: 2 });
      // No mechanics among them, or they would see to the fault before it burns (SPEC 9.4's initiative).
      for (let days = 0; s.people.length < 3; days++) {
        if (days > 40) throw new Error('no hands but mechanics at the hall');
        p.goAshore();
        for (const h of [...s.hall].sort((a, b) => a.id - b.id)) if (s.people.length < 3 && h.skills.mechanics < 2 && h.wage * 2 < s.money) p.issue({ c: 'hire', hand: h.id, terms: 'wage' });
        if (s.people.length < 3) p.waitUntil(s.time + DAY);
      }
      toFault(p);
      p.issue({ c: 'pause', on: false });
      p.until(() => s.fires.length > 0, 60000);
      if (s.event?.id === 'adrift') p.must({ c: 'choose', choice: 1 });
      // The hands told to keep to the mess while it takes hold and eats the engine room's air, then sent in with
      // extinguishers: they get out of the smoke and thin air, the last one out shutting the door on it.
      const plan = planOf(s);
      const mess = plan.rooms.find((r) => r.kind === 'mess')!;
      const room = plan.rooms.findIndex((r) => r.kind === 'engine');
      const spots: { deck: number; x: number; y: number }[] = [];
      for (let y = mess.y; y < mess.y + mess.h; y++) for (let x = mess.x; x < mess.x + mess.w; x++) if (canStand(plan, { deck: mess.deck, x, y })) spots.push({ deck: mess.deck, x, y });
      const hands = s.people.filter((q) => q.role === 'crew');
      hands.forEach((h, i) => p.must({ c: 'walk', who: h.id, to: spots[i]! }));
      p.issue({ c: 'pause', on: false });
      p.until(() => s.air[room]! < 30 * AIR_POINT || s.fires.length === 0, 60000);
      if (!s.fires.length) throw new Error('the fire went out by itself');
      for (const h of hands) p.issue({ c: 'douse', who: h.id, at: nodeAt(plan, nearestFire(s, plan, h.at)) });
      p.until(() => s.log.some((l) => l.key === 'log.fleeFire' || l.key === 'log.fleeAir'), 200000);
      // The last one out shuts the door if nobody is left inside: a little while for it.
      let k = 0;
      p.until(() => k++ >= 6000 || (s.log.some((l) => l.key === 'log.shutBehind') && s.doors.length > 0), 7000);
      pauseThere(p);
    },
  },
);

/** M5a: stand drinks at the bar here until `done`, at most `most`; true if it came. */
function drinkUntil(p: Player, done: () => boolean, most: number): boolean {
  for (let i = 0; i < most && !done(); i++) {
    p.goAshore();
    p.must({ c: 'drink' });
    p.carryOn(() => p.s.wait === null);
  }
  return done();
}

/** M5a: an hour at someone's table here. */
function sitWith(p: Player, note: number): void {
  p.goAshore();
  p.must({ c: 'sit', who: note });
  p.carryOn(() => p.s.wait === null);
}

/** M5a: ashore at a port, sailing there if it is elsewhere (again, if a breakdown has her towed in somewhere else). */
function toPlace(p: Player, place: number): void {
  const s = p.s;
  for (let tries = 0; s.ship.docked !== place; tries++) {
    if (tries > 3) throw new Error(`never got to ${place}`);
    p.goAshore();
    p.bunker(300);
    const why = courseRefused(s, place, 'cruise');
    if (why) throw new Error(`can't sail for ${place}: ${why}, ${s.money} marks`);
    p.castOff(place);
    p.carryOn(() => s.flight === null && s.wait === null && s.ship.docked !== null);
  }
  p.goAshore();
}

/** M5a: the fence's load on the table here, a tank's reach away, taken, stowed in the compartment, and run there until the declaration comes or it is delivered. */
function runLoad(p: Player, fence: number): void {
  const s = p.s;
  p.issue({ c: 'speed', speed: 2 });
  const j = s.board.find((x) => x.contact === fence && x.smuggle && (estimate(s, s.ship.docked!, x.to, 'cruise')?.fuel ?? 1e9) <= shipClass(s).tank - 5);
  if (!j) throw new Error('no load a tank reaches on the fence\'s table');
  p.must({ c: 'take', job: j.id });
  const lot = s.ship.cargo.find((l) => l.job === j.id)!;
  p.must({ c: 'stow', who: CAPTAIN, good: lot.good, tons: Math.min(lot.tons, s.ship.compartments[0]!.tons), into: 0 });
  p.carryOn(() => s.wait === null && s.people[0]!.task?.kind !== 'stow');
  p.goAshore();
  p.bunker(300);
  p.castOff(j.to);
  p.carryOn(() => s.law.inspection?.stage === 'declare' || !s.contracts.some((x) => x.id === j.id) || (s.flight === null && s.ship.docked !== null && s.wait === null && !lawWaiting(s)));
}

/** M5a's scenes (SPEC 7.1, 7.2, 14.2, 14.3, 5.8), each reached by real commands from the seed. */
SCENES.push(
  {
    name: 'bar',
    about: 'Ashore at the start, a drink stood at the bar: the Bar tab, who sits here, the first contact in the notebook.',
    ui: { port: 'bar' },
    play: (p) => {
      p.issue({ c: 'speed', speed: 2 });
      drinkUntil(p, () => p.s.tally.spent.favours > 0, 1);
    },
  },
  {
    name: 'cards',
    about: 'Sat in at the bar\'s card table with a hand dealt (the back room\'s, where gaming is against the law): Short Haul against whoever is in port and the house\'s dealer. Throw cards in, answer the bet, look them in the eye.',
    ui: { port: 'bar' },
    play: (p) => {
      p.issue({ c: 'speed', speed: 2 });
      p.goAshore();
      // A start port whose government doesn't allow gaming: the game is in its back room.
      if (gamingBanned(p.s)) p.must({ c: 'backRoom' });
      const stake = tablesHere(p.s)[0]?.stake;
      if (stake === undefined) throw new Error('no card table at the start port');
      p.must({ c: 'table', stake });
      p.must({ c: 'deal' });
    },
  },
  {
    name: 'backgame',
    pin: 'banned',
    mayFail: /gaming is against the law/,
    about: 'Ashore in the back room of a port whose government doesn\'t allow gaming (the start port\'s, or the nearest in reach): the game is here, not in the bar, and the watch may come through the door.',
    ui: { port: 'back' },
    play: (p) => {
      try {
        toBackRoom(p, (place) => gamingBanned(p.s, place));
      } catch {
        throw new Error('no port in reach where gaming is against the law (this scene has a seed of its own: leave the seed off)');
      }
      if (!tablesHere(p.s).length) throw new Error('no game in the back room');
    },
  },
  {
    name: 'raid',
    pin: 'banned',
    mayFail: /gaming is against the law/,
    about: 'The back room of a port that bans gaming on a day one of the chairs is the harbour office\'s, sat in and played until the watch comes through the door: go quietly, or a word with the sergeant. Paused with the answer hers.',
    ui: { port: 'back' },
    play: (p) => {
      const s = p.s;
      try {
        toBackRoom(p, (place) => gamingBanned(s, place));
      } catch {
        throw new Error('no port in reach where gaming is against the law (this scene has a seed of its own: leave the seed off)');
      }
      // A day with an informer at the table, waited for in port.
      for (let day = 0; day < 40 && !informerHere(s); day++) p.waitUntil((Math.floor(s.time / DAY) + 1) * DAY + 9 * HOUR);
      if (!informerHere(s)) throw new Error('no informer at this port\'s game in forty days');
      p.goAshore();
      const stake = tablesHere(s)[0]?.stake;
      if (stake === undefined) throw new Error('no game in the back room');
      p.must({ c: 'table', stake });
      // Hands played the cheapest way until the watch comes.
      for (let hands = 0; hands < CARDS.evening + 1 && s.table?.stage !== 'raid'; hands++) {
        p.must({ c: 'deal' });
        if (s.table?.stage !== 'draw') break;
        p.must({ c: 'throwIn', cards: [] });
        p.must({ c: 'play', answer: s.table.toCall > 0 ? 'fold' : 'stay' });
      }
      if (s.table?.stage !== 'raid') throw new Error('the watch never came');
    },
  },
  {
    name: 'offer',
    about: 'An ex-smuggler: to the port of the fence she knew from before, and an hour at their table: their offers by trust (40), a load that mustn\'t be looked at if one is to be had, papers made to order.',
    ui: { port: 'bar' },
    form: (setup) => {
      setup.applicant.background = 'exSmuggler';
    },
    play: (p) => {
      p.issue({ c: 'speed', speed: 2 });
      const a = p.s.contacts[0]!;
      toPlace(p, a.place);
      sitWith(p, a.note);
    },
  },
  {
    name: 'rumour',
    about: 'Drinks at the start\'s bar until someone says a port in reach is paying for something; there, ashore, the notebook says how it turned out.',
    ui: { panel: 'notebook' },
    play: (p) => {
      const s = p.s;
      p.issue({ c: 'speed', speed: 2 });
      const said = () => s.rumours.find((r) => r.claim.k === 'price' && r.claim.place !== s.ship.docked && reachable(s).includes(r.claim.place));
      p.goAshore();
      p.bunker(1500);
      if (!drinkUntil(p, () => !!said(), 20)) throw new Error('nobody spoke of prices in reach');
      const r = said()!;
      if (r.claim.k === 'price') toPlace(p, r.claim.place);
    },
  },
  {
    name: 'salvage',
    about: 'Word of a wreck (the gazetteer, or drinks until someone speaks of one), in the start\'s system or one a tank reaches; ashore there, out to her from the dock office: the outing\'s end, the wreck on the slip.',
    ui: null,
    play: (p) => {
      const s = p.s;
      p.issue({ c: 'speed', speed: 2 });
      p.goAshore();
      p.bunker(1500);
      // A port in her system, else one in reach, beside a wreck she has word of.
      const near = () => {
        const ports = [s.ship.docked!, ...reachable(s)];
        for (const w of wrecksKnown(s)) {
          const at = ports.find((x) => s.sector.places[x]!.system === w.system);
          if (at !== undefined) return { w, at };
        }
        return null;
      };
      if (!drinkUntil(p, () => !!near(), 25)) throw new Error('no word of a wreck in reach');
      const { w, at } = near()!;
      toPlace(p, at);
      p.bunker(300);
      p.must({ c: 'salvage', ship: w.ship, system: w.system });
      p.until(() => s.event !== null, 600000);
    },
  },
  {
    name: 'smuggle',
    about: 'The offer scene, and the fence\'s load taken, stowed in the compartment at the tie-downs, and run to where it is banned: coming in, the declaration on the counter (the load left off it), or delivered.',
    ui: null,
    form: (setup) => {
      setup.applicant.background = 'exSmuggler';
    },
    play: (p) => {
      const a = p.s.contacts[0]!;
      toPlace(p, a.place);
      sitWith(p, a.note);
      runLoad(p, a.note);
    },
  },
  {
    name: 'almanac',
    about: 'The bar scene, and an hour with two of the people there: the gazetteer, learned entries marked in pencil, her notes on the government.',
    ui: { panel: 'almanac' },
    play: (p) => {
      const s = p.s;
      p.issue({ c: 'speed', speed: 2 });
      drinkUntil(p, () => s.tally.spent.favours > 0, 1);
      for (const n of peopleHere(s, s.ship.docked!).slice(0, 2)) sitWith(p, n);
    },
  },
);

/** M5b's scene (SPEC 4.4): Open Sky's terms at the lender's desk. */
SCENES.push({
  name: 'opensky',
  about: 'An Open Sky start (half the price at 0.5%, never repossessed, no win): ashore at the start, the Lender tab.',
  ui: { port: 'lender' },
  form: (setup) => {
    setup.mode = 'openSky';
  },
  play: (p) => {
    p.issue({ c: 'speed', speed: 2 });
    p.goAshore();
  },
});

/** M5s's scene (SPEC 5.10.5-5.10.6): under way inside a region between the systems, paused there. */
SCENES.push({
  name: 'sky',
  pin: 'sky',
  mayFail: /region|no sky/,
  about: 'After the first job, trips on the economy burn toward a lane that crosses a region (a glow first), until she is in one. Paused there: the log says so, the stars behind her are tinted.',
  ui: null,
  play: (p) => {
    const s = p.s;
    const sky = s.sector.sky;
    if (!sky) throw new Error('no sky in this sector');
    const found = () => (s.flight?.sky?.length ?? 0) > 0;
    // A port whose way there crosses a region (a glow first), else the nearest by charted lanes to a lane that does.
    const glow = (id: number) => (['emission', 'reflection', 'shell', 'planetary'].includes(sky.regions[id]!.kind) ? 0 : 1);
    // The regions a system lies in (its in-system runs are in them too).
    const within = (y: number) => sky.regions.filter((g) => g.kind !== 'rogue' && inRegion(g, s.sector.systems[y]!.x, s.sector.systems[y]!.y)).map((g) => g.id);
    const crossing = (to: number) => {
      const r = routeBetween(s.sector, s.ship.docked!, to);
      const ids = (r?.legs ?? []).flatMap((l) => (l.kind === 'lane' ? (s.sector.lanes[l.lane]!.stretches ?? []).map((x) => x.region) : within(l.system)));
      return ids.length ? Math.min(...ids.map(glow)) : 2;
    };
    const ends = [
      ...s.sector.lanes.filter((l) => l.charted >= 0 && l.stretches?.length).flatMap((l) => [l.a, l.b]),
      ...s.sector.systems.filter((y) => y.charted >= 0 && within(y.id).length).map((y) => y.id),
    ];
    if (!ends.length) throw new Error('no charted way crosses a region (this scene has a seed of its own: leave the seed off)');
    const hops: number[] = s.sector.systems.map((y) => (ends.includes(y.id) ? 0 : -1));
    for (let d = 0, grew = true; grew; d++) {
      grew = false;
      for (const l of s.sector.lanes) {
        if (l.charted < 0) continue;
        for (const [x, y] of [[l.a, l.b], [l.b, l.a]] as const) {
          if (hops[x] === d && hops[y] === -1) {
            hops[y] = d + 1;
            grew = true;
          }
        }
      }
    }
    const far = (to: number) => (hops[s.sector.places[to]!.system]! < 0 ? 99 : hops[s.sector.places[to]!.system]!);
    toHandedOver(p);
    for (let k = 0; k < 10; k++) {
      p.carryOn(() => !s.event && !lawWaiting(s) && s.wait === null);
      p.goAshore();
      p.bunker(300);
      victual(p, 30);
      if (s.law.held >= 0) p.issue({ c: 'payFines' });
      const here = s.ship.docked!;
      // Anywhere in the sector the economy burn reaches on what is aboard, not back the way she came.
      const options = s.sector.ports.map((x) => x.place).filter((x) => x !== here && !courseRefused(s, x, 'economy'));
      const to = [...options].sort((a, b) => crossing(a) - crossing(b) || far(a) - far(b) || a - b)[0];
      if (to === undefined) throw new Error('no region in reach (this scene has a seed of its own: leave the seed off)');
      p.castOff(to, 'economy');
      p.carryOn(() => found() || (s.flight === null && s.wait === null && !s.event && !lawWaiting(s)));
      if (found()) {
        pauseThere(p);
        return;
      }
    }
    throw new Error('no region in reach in 10 trips (this scene has a seed of its own: leave the seed off)');
  },
});

/** The way station's scene (SPEC 10.10): alongside one, half way over a lane, the keeper's chit unsigned. */
SCENES.push({
  name: 'waystation',
  about: 'After the first job, a full tank and a course over a lane, plotted to call at its way station. Paused alongside: the bunkering chit to sign.',
  ui: null,
  play: (p) => {
    const s = p.s;
    toHandedOver(p);
    p.carryOn(() => !s.event && !lawWaiting(s) && s.wait === null);
    p.goAshore();
    p.bunker(300);
    victual(p, 40);
    if (s.law.held >= 0) p.issue({ c: 'payFines' });
    const here = s.ship.docked!;
    const sys = s.sector.places[here]!.system;
    // The nearest port in another system she can reach calling at the way stations, at cruise then on economy.
    for (const burn of ['cruise', 'economy'] as const) {
      const over = s.sector.ports
        .map((x) => x.place)
        .filter((x) => s.sector.places[x]!.system !== sys && !courseRefused(s, x, burn, true))
        // One she couldn't cross to without the call first: the chit matters there.
        .sort((a, b) => (courseRefused(s, a, burn) ? 0 : 1) - (courseRefused(s, b, burn) ? 0 : 1) || estimate(s, here, a, burn)!.totalDs - estimate(s, here, b, burn)!.totalDs || a - b)[0];
      if (over === undefined) continue;
      p.castOff(over, burn, true);
      p.carryOn(() => !!s.flight?.along?.chit || s.flight === null);
      if (!s.flight?.along?.chit) throw new Error('she came in without calling at a way station');
      return;
    }
    throw new Error('no port over a lane in reach, even by the way stations');
  },
});

/** M5L's scene (SPEC 6.9.7): a sector whose band has been at the lanes, some weeks in. */
SCENES.push({
  name: 'raids',
  pin: 'raids',
  mayFail: /no band|no water shunned/,
  about: 'An Open Sky start in a sector with a band, time passed in port until its raiders have made masters shun some water: red on the chart, hulls robbed and overdue on the harbours\' boards.',
  ui: null,
  form: (setup) => {
    setup.mode = 'openSky';
  },
  play: (p) => {
    const s = p.s;
    if (!bands(s).length) throw new Error('no band in this sector (this scene has a seed of its own: leave the seed off)');
    p.issue({ c: 'speed', speed: 2 });
    p.goAshore();
    const shunned = () => Object.values(raided(s)).some((n) => n >= RAIDS.shunAt);
    for (let week = 0; week < RAID_WEEKS && !shunned(); week++) p.waitUntil(s.time + 7 * DAY);
    if (!shunned()) throw new Error(`no water shunned in ${RAID_WEEKS} weeks (this scene has a seed of its own: leave the seed off)`);
    // A wait can end on an event at the bar or the berth: answered, so the chart is what she looks at.
    p.carryOn(() => !s.event && !lawWaiting(s));
  },
});

function sceneByName(name: string): Scene | undefined {
  return SCENES.find((x) => x.name === name);
}

/** Play a scene from a form (or a seed, on the preset). Throws if the scene can't be reached there. */
export function playScene(name: string, from?: Setup | string): SceneRun {
  const scene = sceneByName(name);
  if (!scene) throw new Error(`no scene "${name}" (${SCENES.map((x) => x.name).join(', ')})`);
  from ??= sceneSeed(name);
  const setup = typeof from === 'string' ? presetSetup(from) : (JSON.parse(JSON.stringify(from)) as Setup);
  scene.form?.(setup);
  const s = newGame(setup);
  const p = player(s);
  scene.play(p);
  return { state: s, recorded: p.recorded, ui: typeof scene.ui === 'function' ? scene.ui(s) : scene.ui };
}

/** The seed a scene is played on when none is named: its pin's, or the scenes' own. */
export function sceneSeed(name: string): string {
  return PINS[sceneByName(name)?.pin ?? 'scene'];
}

/** Is the run where the scene says it is? For the tests; a text saying what is wrong, or null. */
export function sceneCheck(name: string, r: SceneRun): string | null {
  const s = r.state;
  const crew = s.people.filter((q) => q.role === 'crew').length;
  const ok = (c: boolean, why: string) => (c ? null : why);
  switch (name) {
    case 'start':
      return ok(s.tick === 0 && s.ship.docked !== null && r.recorded.length === 0, 'not a fresh run');
    case 'raids':
      return ok(Object.values(raided(s)).some((n) => n >= RAIDS.shunAt) && ashore(s) && !s.event, 'no shunned water, not ashore, or an event left unanswered');
    case 'waystation':
      return ok(!!wayOffer(s) && s.clock.paused && s.log.some((l) => l.key === 'log.way.alongside'), 'not alongside a way station with the chit unsigned');
    case 'sky':
      return ok(!!s.flight && (s.flight.sky?.length ?? 0) > 0 && s.log.some((l) => l.key.startsWith('log.sky.enter')) && s.clock.paused, 'not under way in a region');
    case 'underway':
      return ok(!!s.flight && s.flight.stage === 'way' && s.alerts.length === 0 && s.clock.paused && !!s.plan && s.flight.to === s.first?.job.to, 'not under way on the first job');
    case 'fault':
      return ok(!!s.flight && s.alerts.some((a) => a.component === 'drive') && s.clock.paused, 'no drive fault under way');
    case 'arrived':
      return ok(s.flight === null && s.ship.docked === s.first?.job.to && !s.first.handed && !ashore(s), 'not docked at the first job\'s port, aboard');
    case 'docked':
      return ok(s.ship.docked === s.first?.job.to && s.first.handed && ashore(s), 'not ashore with the cargo handed over');
    case 'market':
    case 'hall':
      return ok(ashore(s) && s.ship.docked === s.sector.start!.port, 'not ashore at the start port');
    case 'crew':
      return ok(crew === 2 && !!s.flight && !!s.plan && s.plan.rows.length === 3 && s.plan.rows.every((x) => x.blocks.length > 0), 'not under way with two hands on the bill');
    case 'payday': {
      const day = Math.floor(s.time / DAY) % 30;
      return ok(crew === 2 && s.ship.docked !== null && day === 29 && s.time >= 29 * DAY, 'not the day before the 1st with two hands');
    }
    case 'backroom':
      return ok(ashore(s) && s.law.rooms.includes(s.ship.docked!), 'no back room found here');
    case 'customs': {
      const f = s.flight;
      const aboard = s.ship.cargo.filter((l) => l.job < 0 && f && lawAt(s, f.to, l.good) === 'banned');
      return ok(!!f && f.stage === 'dock' && aboard.length > 0 && portOf(s, f.to)?.authority === 'government', 'not coming in with banned goods');
    }
    case 'month3':
      return ok(Math.floor(s.time / DAY) === 60 && s.tally.trips > 0, 'not the start of month 3');
    case 'tell':
      return ok(!!s.flight && s.ship.components.some((c) => c.tell?.seen), 'no tell caught under way');
    case 'fire':
      return ok(s.fires.length > 0 && s.alerts.some((a) => a.kind === 'fire'), 'nothing burning');
    case 'vacuum':
      return ok(s.vents.length > 0 && s.alerts.some((a) => a.kind === 'vacuum'), 'no room losing its air');
    case 'eva':
      return ok(!!s.flight && s.people[0]!.suit && isOutside(planOf(s), s.people[0]!.at), 'the captain not out on the hull');
    case 'yard':
      return ok(ashore(s) && !!portOf(s, s.ship.docked!)?.yard, 'not ashore at a yard');
    case 'refit':
      return ok(s.ship.decksKey !== ownPlan(s.ship.plan).decksKey && (s.ship.seams?.length ?? 0) > 0 && shipClass(s).berths === 2 && s.yardUntil <= s.time, 'not out of the yard refitted');
    case 'drawing':
      return ok(ashore(s) && !!portOf(s, s.ship.docked!)?.yard && s.ship.decksKey === ownPlan(s.ship.plan).decksKey && planRefit(s, NO_BED).problems.some((x) => x.rule === 'refit.noBed'), 'not ashore at a yard with her plan as drawn and no bed in red pencil');
    case 'adrift':
      return ok(!!s.adrift && s.event?.id === 'adrift', 'not adrift');
    case 'lots': {
      const rows = lotsInReach(s);
      return ok(ashore(s) && boardHere(s) && rows.some((x) => x.here) && rows.some((x) => !x.here), 'not ashore at the board with hulls lying here and in reach');
    }
    case 'survey':
    case 'bill': {
      const u = brokerUi(r);
      const v = u && u.k !== 'sellUp' ? surveyOf(s, u.ship) : null;
      return ok(ashore(s) && u?.k === name && v?.at === s.ship.docked && v.cls !== s.ship.plan && billFor(s, v.ship, 0).red.length === 0, `not ashore at the ${name} of a hull of another class she can trade into`);
    }
    case 'redbill': {
      const u = brokerUi(r);
      return ok(ashore(s) && u?.k === 'bill' && billFor(s, u.ship, 0).red.length >= 2, 'not ashore at a bill with two lines in red');
    }
    case 'traded':
      return ok(s.ship.plan !== 'dray' && !!s.sector.start?.gave && s.wait === null && s.yardUntil <= s.time && s.log.some((l) => l.key.startsWith('log.trade')), 'not aboard the other hull, handed over');
    case 'sellup':
      return ok(ashore(s) && brokerUi(r)?.k === 'sellUp' && sellUpRefused(s) === null, 'not ashore at a selling-up bill she can sign');
    case 'sold':
      return ok(s.ending?.kind === 'sold', 'the run has not ended sold up');
    case 'loan':
      return ok(!!s.adrift && s.credit.form?.by === 'comms' && s.credit.form.reason === 'tow', 'no application by comms, adrift');
    case 'post':
      return ok(ashore(s) && s.mailContracts.length > 0 && s.ship.mail.length > 0, 'no run signed or no sacks taken');
    case 'mailbag':
      return ok(!!s.flight && s.ship.mail.length > 0, 'not under way with mail aboard');
    case 'letter':
      return ok(ashore(s) && s.post.some((l) => l.read && l.key === 'letter.credit.late'), 'no creditor\'s letter about a missed payment');
    case 'inspection':
      return ok(s.law.inspection?.stage === 'declare' && s.law.inspection.check, 'no declaration on the counter that customs will look behind');
    case 'search':
      return ok(s.law.inspection?.stage === 'search' && s.law.inspection.party.length > 0, 'no inspectors aboard');
    case 'bribe':
      return ok(s.tally.bribes > 0 || s.law.inspection?.answer === 'bribe' || s.log.some((l) => l.key === 'log.bribeRefused'), 'no envelope offered');
    case 'compartment':
      return ok(s.ship.compartments.length > 0 && s.ship.cargo.some((l) => l.hidden === 0), 'nothing stowed in a compartment');
    case 'impound':
      return ok(s.law.impounded === s.ship.docked && s.law.notice?.kind === 'impound', 'not impounded');
    case 'death':
      return ok(s.ending?.kind === 'dead', 'the captain is not dead');
    case 'contact':
      return ok(s.scope.slip >= 0 && !!s.flight, 'no contact report out');
    case 'chase':
      return ok(trouble(s)?.stage === 'chase' && s.alerts.some((a) => a.kind === 'contact'), 'no chase');
    case 'pirates':
      return ok(s.boarding?.kind === 'pirate', 'no pirates alongside');
    case 'distress':
      return ok(s.event?.id === 'distress.call' && s.event.call !== undefined && s.clock.paused, 'no call off the printer');
    case 'alongside':
      return ok(!!s.event && ['distress.spares', 'distress.fuel', 'distress.off'].includes(s.event.id) && !!s.flight, 'not alongside a hull in trouble');
    case 'lure':
      return ok(s.tally.lured === 1 && s.scope.contacts.some((c) => c.kind === 'pirate' && c.seen), 'no raiders sprung from a false call and seen');
    case 'fight':
      return ok(s.fight?.stage === 'rounds', 'no fight under way');
    case 'gear':
      return ok(ashore(s) && s.people[0]!.gear.some((g) => g.kind === 'vest'), 'no vest bought');
    case 'flee':
      return ok(s.log.some((l) => l.key === 'log.fleeAir' || l.key === 'log.fleeFire'), 'nobody got out of the fire');
    case 'bar':
      return ok(ashore(s) && s.tally.spent.favours > 0, 'no drink stood');
    case 'backgame':
      return ok(ashore(s) && gamingBanned(s) && s.law.rooms.includes(s.ship.docked!) && tablesHere(s).length > 0, 'no game in a back room here');
    case 'raid':
      return ok(ashore(s) && s.table?.stage === 'raid' && !!s.table.raid, 'the watch is not in the door');
    case 'cards':
      return ok(ashore(s) && s.table?.stage === 'draw' && s.table.hand.length === 3, 'no hand dealt');
    case 'offer':
      return ok(ashore(s) && s.contacts[0]!.kind === 'fence' && s.contacts[0]!.offered >= 0, 'not at the fence\'s table');
    case 'rumour':
      return ok(ashore(s) && s.rumours.some((x) => x.claim.k === 'price' && x.checked !== ''), 'no rumour settled');
    case 'salvage':
      return ok(s.event?.id === 'salvage.wreck' || s.event?.id === 'salvage.nothing', 'not at a wreck');
    case 'smuggle':
      return ok(s.tally.smuggled > 0 || (s.law.inspection?.stage === 'declare' && s.contracts.some((j) => j.smuggle)), 'no smuggled load run');
    case 'almanac':
      return ok(ashore(s) && s.contacts.length >= 2, 'nobody met');
    case 'opensky':
      return ok(ashore(s) && s.setup.mode === 'openSky', 'not ashore on Open Sky');
    case 'whippet':
    case 'bullock':
    case 'sumpter':
    case 'hackney':
    case 'tun':
    case 'mule':
    case 'cutter':
    case 'mastiff':
    case 'palfrey':
      return ok(s.ship.plan === name && !!s.flight, `not under way in a ${name}`);
  }
  return `no check for "${name}"`;
}

/** Trips until a hull of the fleet in trouble calls within her hearing (SPEC 6.9.10): the strip is on the counter. */
function toCall(p: Player): void {
  const s = p.s;
  p.issue({ c: 'speed', speed: 2 });
  sailUntil(p, () => s.event?.id === 'distress.call' && s.event.call !== undefined, [], 20);
  pauseThere(p);
}

/** Why a scene that waits on the lanes for something to happen may not get it on a seed that isn't its own. */
const NOT_MET = /not met in|nowhere in reach|gave up at|the run ended|no pirate waters/;

/** Distress calls (SPEC 6.9.10): a true call, alongside her, and a band's false one. */
SCENES.push(
  {
    name: 'distress',
    pin: 'distress',
    mayFail: NOT_MET,
    about: 'Trips to ports in reach until a hull of the fleet in trouble calls within her hearing: the strip off the comms\' printer, who she is, what is wrong, how far off her course, and what the board said of her when she left. Paused.',
    ui: null,
    play: toCall,
  },
  {
    name: 'alongside',
    pin: 'distress',
    mayFail: NOT_MET,
    about: 'The distress scene, stood to: alongside the hull, what she needs, and what the captain has to give.',
    ui: null,
    play: (p) => {
      toCall(p);
      p.must({ c: 'choose', choice: 0 });
    },
  },
  {
    name: 'lure',
    pin: 'lure',
    mayFail: NOT_MET,
    about: 'Trips into pirate waters until a band\'s false call comes off the printer; stood to, and its raiders are close on the scope where the hull should lie.',
    ui: null,
    play: (p) => {
      const s = p.s;
      p.issue({ c: 'speed', speed: 2 });
      const waters = pirateWaters(s);
      if (!waters.includes(s.sector.places[s.ship.docked!]!.system)) throw new Error('no pirate waters within a lane of the start (this scene has a seed of its own: leave the seed off)');
      sailUntil(p, () => s.event?.id === 'distress.call' && s.event.lure !== undefined, waters, 24);
      p.must({ c: 'choose', choice: 0 });
      // On until the watch has them on the scope.
      p.issue({ c: 'pause', on: false });
      p.until(() => s.scope.contacts.some((c) => c.kind === 'pirate' && c.seen) || !s.scope.contacts.length, 40000);
      pauseThere(p);
    },
  },
);

/** The ship trade's scenes (SPEC 8.10) are on Open Sky's form: her mortgage is half her price, so her hull fetches more than she owes and there is something to trade on. On the usual terms a Dray at the start owes more than she fetches, and no bill can be signed. */
const OPEN_SKY = (setup: Setup) => {
  setup.mode = 'openSky';
};

/** A hull of another class lying here whose bill she can sign with nothing more down: the first on the board. */
function tradeHull(s: GameState): ForSale | undefined {
  return lotsInReach(s).find((r) => r.here && r.cls !== s.ship.plan && billFor(s, r.ship, 0).red.length === 0);
}

/** A hull lying here whose bill stands in red on two lines or more: the first with the most. */
function redHull(s: GameState): ForSale | undefined {
  let best: ForSale | undefined;
  let most = 1;
  for (const r of lotsInReach(s)) {
    const n = r.here ? billFor(s, r.ship, 0).red.length : 0;
    if (n <= most) continue;
    best = r;
    most = n;
  }
  return best;
}

/** Ashore at the start, the board there with hulls lying here and others in reach, and one of another class she can trade into. */
function atLots(p: Player): void {
  p.issue({ c: 'speed', speed: 2 });
  p.goAshore();
  const rows = lotsInReach(p.s);
  if (!rows.some((r) => r.here)) throw new Error('no hull lying on a lot at the start');
  if (!rows.some((r) => !r.here)) throw new Error('no hull on a lot within reach of the start');
  if (!tradeHull(p.s)) throw new Error('no hull of another class lying at the start whose bill she can sign');
}

/** The first job handed over, then ashore where the board is read and she can be sold up: there, or the nearest port in reach with a yard or a lot. */
function toSellUp(p: Player): void {
  const s = p.s;
  toHandedOver(p);
  if (sellUpRefused(s)) {
    const lots = lotsInReach(s);
    const to = reachable(s).find((x) => portOf(s, x)?.yard || lots.some((r) => r.at === x));
    if (to === undefined) throw new Error('no hull she can sell up in reach');
    p.sail(to);
    p.goAshore();
  }
  const why = sellUpRefused(s);
  if (why) throw new Error(`no hull she can sell up: ${why}`);
}

/** What the trade's scenes say on a sector without their situation. */
const NO_TRADE = /^no hull/;

/** The broker's paper a scene opens. */
const brokerUi = (r: SceneRun): SceneBroker | null => (r.ui && 'broker' in r.ui ? r.ui.broker : null);

/** The ship trade (SPEC 8.10): the board, a survey, a bill that can be signed, one in red, the trade signed, and selling up. */
SCENES.push(
  {
    name: 'lots',
    pin: 'trade',
    mayFail: NO_TRADE,
    about: 'An Open Sky start (her mortgage half her price), ashore at the start port: the Yard tab, with the broker\'s list of hulls lying on lots here and within two lanes, and selling up at its foot.',
    ui: { port: 'yard' },
    form: OPEN_SKY,
    play: atLots,
  },
  {
    name: 'survey',
    pin: 'trade',
    mayFail: NO_TRADE,
    about: 'The lots scene, and the survey sheet of the first hull of another class lying here whose bill she can sign.',
    ui: (s) => ({ broker: { k: 'survey', ship: tradeHull(s)!.ship } }),
    form: OPEN_SKY,
    play: atLots,
  },
  {
    name: 'bill',
    pin: 'trade',
    mayFail: NO_TRADE,
    about: 'The lots scene, and the bill of sale for the survey scene\'s hull, nothing in red: her Dray given, the other taken, the reckoning, ready to sign.',
    ui: (s) => ({ broker: { k: 'bill', ship: tradeHull(s)!.ship } }),
    form: OPEN_SKY,
    play: atLots,
  },
  {
    name: 'redbill',
    pin: 'tradeRed',
    mayFail: NO_TRADE,
    about: 'A new run on the preset form, ashore at the start port: the bill of sale for the hull lying here with the most lines in red (she owes more than her Dray fetches, so the cash is short, and the first job\'s cargo, her people, or the kind of goods stop it too).',
    ui: (s) => ({ broker: { k: 'bill', ship: redHull(s)!.ship } }),
    play: (p) => {
      p.issue({ c: 'speed', speed: 2 });
      p.goAshore();
      if (!redHull(p.s)) throw new Error('no hull lying at the start whose bill stands in red on two lines');
    },
  },
  {
    name: 'traded',
    pin: 'trade',
    mayFail: NO_TRADE,
    about: 'The bill scene signed and the twelve hours\' handover passed: aboard the other hull, her people at their berths, the first job\'s cargo in her hold, the deck her plan.',
    ui: null,
    form: OPEN_SKY,
    play: (p) => {
      atLots(p);
      p.must({ c: 'buyShip', ship: tradeHull(p.s)!.ship, more: 0 });
      p.carryOn(() => p.s.wait === null);
    },
  },
  {
    name: 'sellup',
    pin: 'sellUp',
    mayFail: NO_TRADE,
    about: 'An Open Sky start, the first job handed over, ashore where the board is read and a buyer takes her (there, or the nearest port in reach with a yard or a lot): the bill for selling her up, nothing in red.',
    ui: { broker: { k: 'sellUp' } },
    form: OPEN_SKY,
    play: toSellUp,
  },
  {
    name: 'sold',
    pin: 'sellUp',
    mayFail: NO_TRADE,
    about: 'The sellup scene signed: her hull sold, her debts paid out of it, the run ended, the file closed.',
    ui: null,
    form: OPEN_SKY,
    play: (p) => {
      toSellUp(p);
      p.must({ c: 'sellUp' });
    },
  },
);
