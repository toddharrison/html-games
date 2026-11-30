// Jump-to scenes (SPEC 17.6, the playtest kit): a run already in a given state, reached by playing real
// commands from the seed (tools/play.ts), never by writing state, so a scene is a real run: its form and its
// record replay to the same hash, and its "Copy replay" is as good as any other run's. The dev server opens
// one at `/?scene=<name>&seed=<seed>` (platform/dev.ts); `npm run tour -- <section>` starts its sections
// from them. A scene that can't be reached on a seed throws, saying why.

import { DAY, HOUR } from '../content/tuning.ts';
import { GOODS, type Good } from '../content/goods.ts';
import { FUEL_UNIT, STOCK_PER_TON } from '../content/economy.ts';
import { ashore } from '../sim/commands.ts';
import { estimate, shipClass } from '../sim/course.ts';
import { fencePrice, fenceRefused } from '../sim/law.ts';
import { lawAt, market } from '../sim/market.ts';
import { newGame } from '../sim/newGame.ts';
import { portOf, supplyOffer } from '../sim/port.ts';
import { presetSetup, type Setup } from '../sim/setup.ts';
import type { GameState, Recorded } from '../sim/state.ts';
import { destinations } from '../sim/tasks.ts';
import { playBot } from './bot.ts';
import { nextDayOfMonth, player, type Player } from './play.ts';

/** The seed a scene is played on when the URL names none: the tour's. */
export const SCENE_SEED = 'tour-1';

/** What the page opens over the deck once the scene is reached: one of the port's papers' tabs. */
export type SceneUi = { port: 'dock' | 'market' | 'jobs' | 'lender' | 'hall' | 'back' } | null;

export interface Scene {
  name: string;
  /** For the dev panel and the docs. */
  about: string;
  ui: SceneUi;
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
  p.carryOn(() => p.s.flight === null && p.s.wait === null && p.s.ship.docked === to);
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

/** Is there a back room at this place: a port under a government that bans something it has a market for (sim/law.ts `backRoomHere`)? */
function backRoomAt(s: GameState, place: number): boolean {
  const owner = s.sector.places[place]!.owner;
  return owner >= 0 && portOf(s, place)?.authority === 'government' && !!market(s, place) && GOODS.some((g) => lawAt(s, place, g) === 'banned');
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
    about: 'Docked at the first job\'s port after the fault and the repair, still aboard: the cargo not yet handed over.',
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
    about: 'The bot\'s careful hauler (v2, alone) played to the start of month 3 (day 60).',
    ui: null,
    play: (p) => {
      const r = playBot(p.s.setup, { maxDays: 60 });
      // The bot plays its own copy of the run: take it over, record and all.
      Object.assign(p.s, r.state);
      p.recorded.push(...r.recorded);
      if (p.s.flight) pauseThere(p);
    },
  },
];

function sceneByName(name: string): Scene | undefined {
  return SCENES.find((x) => x.name === name);
}

/** Play a scene from a form (or a seed, on the preset). Throws if the scene can't be reached there. */
export function playScene(name: string, from: Setup | string = SCENE_SEED): SceneRun {
  const scene = sceneByName(name);
  if (!scene) throw new Error(`no scene "${name}" (${SCENES.map((x) => x.name).join(', ')})`);
  const setup = typeof from === 'string' ? presetSetup(from) : from;
  const s = newGame(setup);
  const p = player(s);
  scene.play(p);
  return { state: s, recorded: p.recorded, ui: scene.ui };
}

/** Is the run where the scene says it is? For the tests; a text saying what is wrong, or null. */
export function sceneCheck(name: string, r: SceneRun): string | null {
  const s = r.state;
  const crew = s.people.filter((q) => q.role === 'crew').length;
  const ok = (c: boolean, why: string) => (c ? null : why);
  switch (name) {
    case 'start':
      return ok(s.tick === 0 && s.ship.docked !== null && r.recorded.length === 0, 'not a fresh run');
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
  }
  return `no check for "${name}"`;
}
