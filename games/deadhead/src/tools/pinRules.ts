// What each pinned seed (tools/pins.ts) must offer, as a rule that can be asked of any seed (SPEC 17.6):
// `npm run repin` keeps a pin whose rule still holds and finds another where it doesn't. A rule says why it
// fails, or null. The scenes' own tests (tests/scenesSuite.ts) ask the same things of the pins.

import { COMPARTMENT } from '../content/law.ts';
import { authorityHere, gamingBanned } from '../sim/law.ts';
import { counter, postReach } from '../sim/mail.ts';
import { HOUR, DAY } from '../content/tuning.ts';
import { estimate } from '../sim/course.ts';
import { fleetDay, fleetMonth } from '../sim/fleet.ts';
import { marketDay } from '../sim/market.ts';
import { playFirstFlight } from './firstFlight.ts';
import { bands } from '../sim/raids.ts';
import { hashValue } from '../sim/hash.ts';
import { newGame, sectorFor } from '../sim/newGame.ts';
import { GOV_CLASSES, TRADE_CLASSES } from '../content/ships/classes.ts';
import { startFor } from '../sim/sector/present.ts';
import { presetSetup } from '../sim/setup.ts';
import type { GameState } from '../sim/state.ts';
import { replay } from '../sim/step.ts';
import { contactKindOf, meet, peopleHere } from '../sim/trust.ts';
import { contactJobs } from '../sim/work.ts';
import { playBot, type BotRun } from './bot.ts';
import { player } from './play.ts';
import type { Pin } from './pins.ts';
import { playScene, sceneCheck, SCENES } from './scenes.ts';

/** A scene played on a seed: null if it gets where it says and its record replays to the same state, else why. */
export function scenePlays(name: string, seed: string): string | null {
  let r;
  try {
    r = playScene(name, seed);
  } catch (e) {
    return (e as Error).message;
  }
  const wrong = sceneCheck(name, r);
  if (wrong) return wrong;
  return hashValue(replay(r.state.setup, r.recorded, r.state.tick)) === hashValue(r.state) ? null : 'its record replays to another state';
}

/** Every scene on a seed: each plays, or fails as it says it may where the sector lacks its situation. */
export function scenesHold(seed: string): string | null {
  for (const scene of SCENES) {
    const why = scenePlays(scene.name, seed);
    if (why && !scene.mayFail?.test(why)) return `${scene.name}: ${why}`;
  }
  return null;
}

/** Ashore at the start, as the tests' `ashoreAt`. */
function ashoreAt(seed: string): GameState {
  const s = newGame(seed);
  player(s).goAshore();
  return s;
}

/** The first flight's log with nothing in it but the flight (tests/flight.test.ts): what else may come is left out. */
const FLIGHT_ASIDE = ['log.dropped', 'log.noddedOff', 'log.slipTick', 'log.customsClean', 'log.wait', 'log.beastsDue', 'log.beastsHungry', 'log.beastsDocked'];
export const FLIGHT_LOG = ['log.start', 'log.firstJob', 'log.contact.met', 'log.depart', 'log.faultAt', 'log.fetchedSpare', 'log.repaired', 'log.approach', 'log.arrive', 'log.declaration', 'log.complied', 'log.deliver', 'log.deliverySigned'];
export const flightLog = (s: GameState): string[] => s.log.map((l) => l.key).filter((k) => !FLIGHT_ASIDE.includes(k));

/** The first flight on a seed, at the helm and on the autopilot: nothing but the flight, in the route's hours. */
function quietFirstFlight(seed: string): string | null {
  const helm = playFirstFlight(seed, { helm: true, repair: true }).state;
  if (flightLog(helm).join() !== FLIGHT_LOG.join()) return 'something else happens on the first flight';
  const fresh = newGame(seed);
  const hours = (s: GameState) => (s.log.find((l) => l.key === 'log.arrive')!.t - fresh.time) / HOUR;
  const planned = estimate(fresh, fresh.ship.docked!, helm.first!.job.to, 'cruise')!.helmDs / HOUR + 4;
  const manned = hours(helm);
  if (manned <= planned || manned >= planned * 1.04) return 'the first flight is not in the route\'s hours';
  const auto = hours(playFirstFlight(seed, { helm: false, repair: true }).state) / manned;
  return auto > 1.07 && auto < 1.12 ? null : 'the autopilot is not a tenth slower';
}

/** Ninety days of the fleet on a seed: a Tun loads, a Hackney sails with fares, a Sumpter works. */
function fleetShowsClasses(seed: string): string | null {
  const s = newGame(seed);
  let tuns = false;
  let fares = false;
  for (let d = 1; d <= 90; d++) {
    s.time += DAY;
    marketDay(s);
    fleetDay(s);
    if (Math.floor(s.time / DAY) % 30 === 0) fleetMonth(s);
    tuns ||= s.fleet.some((h) => h.cls === 'tun' && h.lots.length > 0);
    fares ||= s.fleet.some((h) => !!h.fares);
  }
  const lacks = [tuns ? '' : 'no Tun loads', fares ? '' : 'no Hackney sails with fares', s.fleet.some((h) => h.cls === 'sumpter') ? '' : 'no Sumpter in the fleet'].filter(Boolean);
  return lacks.length ? lacks.join(', ') : null;
}

export interface PinRule {
  /** The seeds tried, in order: `<from>-1`, `<from>-2`, ... */
  from: string;
  /** Another pin's seed to try first (the raids on the pirates' seed). */
  first?: Pin;
  holds(seed: string): string | null;
}

export const PIN_RULES: Record<Pin, PinRule> = {
  scene: {
    from: 'tour',
    holds: (seed) => {
      const s = newGame(seed);
      if (gamingBanned(s, s.ship.docked!)) return 'gaming is against the law at the start';
      return scenesHold(seed);
    },
  },
  banned: {
    from: 'tour',
    holds: (seed) => {
      const s = newGame(seed);
      if (!gamingBanned(s, s.ship.docked!)) return 'gaming is lawful at the start';
      // The tables let back for the house's share (tests/gamingLaw.test.ts): never by a congregation.
      if (!s.sector.places.some((p) => gamingBanned(s, p.id) && s.sector.polities[p.owner]!.kind !== 'congregation')) return 'only congregations ban gaming';
      return scenePlays('backgame', seed) ?? scenePlays('raid', seed) ?? scenesHold(seed);
    },
  },
  pirates: { from: 'pirate', holds: (seed) => scenePlays('pirates', seed) ?? scenePlays('fight', seed) },
  raids: { from: 'pirate', first: 'pirates', holds: (seed) => scenePlays('raids', seed) },
  distress: { from: 'tour', first: 'scene', holds: (seed) => scenePlays('distress', seed) ?? scenePlays('alongside', seed) },
  lure: { from: 'pirate', first: 'pirates', holds: (seed) => scenePlays('lure', seed) },
  sky: { from: 'sky', holds: (seed) => scenePlays('sky', seed) },
  firstFlight: { from: 'flight', holds: quietFirstFlight },
  post: {
    from: 'tour',
    first: 'scene',
    holds: (seed) => {
      const s = ashoreAt(seed);
      const here = s.ship.docked!;
      const rows = counter(s);
      const pile = rows.find((r) => r.n >= 6);
      if (!pile || pile.hand < 6) return 'the clerk hands a stranger fewer than 6 sacks of the first pile';
      const big = rows.find((r) => r.n >= 20);
      if (!big || big.hand >= big.n) return 'no pile of 20 sacks the clerk holds some of back';
      const sys = s.sector.places[here]!.system;
      return postReach(s.sector).find((r) => r.from === here)?.list.some((r) => s.sector.places[r.to]!.system !== sys) ? null : 'no post office in another system in reach';
    },
  },
  wayCall: {
    from: 'tour',
    first: 'scene',
    holds: (seed) => {
      let r;
      try {
        r = playScene('waystation', seed);
      } catch (e) {
        return (e as Error).message;
      }
      const s = r.state;
      const to = s.flight!.to;
      const p = player(s);
      p.carryOn(() => !s.flight?.along);
      p.carryOn(() => s.flight === null && s.wait === null);
      return s.ship.docked === to && s.tally.adrift === 0 ? null : 'she does not come in from the way station without going adrift';
    },
  },
  fleetByClass: { from: 'tour', first: 'everyClass', holds: fleetShowsClasses },
  lift: {
    from: 'live',
    holds: (seed) => {
      const s = ashoreAt(seed);
      for (const n of peopleHere(s, s.ship.docked!)) {
        const kind = contactKindOf(s.sector.people[n]!.trade);
        if (kind !== 'fixer' && kind !== 'fence') continue;
        const a = meet(s, n, 'bar')!;
        a.trust = 65;
        if (contactJobs(s, a).some((j) => j.idea?.id === 'lift')) return null;
      }
      return 'no fixer or fence at the start offers the lift';
    },
  },
  living: {
    from: 'tour',
    holds: (seed) => {
      const s = ashoreAt(seed);
      const kinds = peopleHere(s, s.ship.docked!).map((n) => contactKindOf(s.sector.people[n]!.trade));
      const lacks = ['fixer', 'broker', 'lender'].filter((k) => !kinds.includes(k as never));
      return lacks.length ? `no ${lacks.join(' or ')} at the start` : null;
    },
  },
  everyClass: {
    from: 'tour',
    holds: (seed) => {
      const sec = sectorFor(presetSetup(seed));
      const lacks = TRADE_CLASSES.filter((cls) => !startFor(sec, cls));
      return lacks.length ? `no ${lacks.join(', ')} in a lender's hands` : null;
    },
  },
  surplus: {
    from: 'tour',
    first: 'everyClass',
    holds: (seed) => {
      const sec = sectorFor(presetSetup(seed));
      const lacks = GOV_CLASSES.filter((cls) => !startFor(sec, cls) || startFor(sec, cls)!.how !== 'surplus');
      return lacks.length ? `no surplus ${lacks.join(', ')} in a lender's hands` : null;
    },
  },
  noBullock: {
    from: 'pirate',
    holds: (seed) => (sectorFor(presetSetup(seed)).others.bullock ? 'a lender holds a Bullock' : null),
  },
  bands: {
    from: 'pirate',
    first: 'pirates',
    holds: (seed) => {
      const s = newGame(seed);
      const sec = s.sector;
      const live = bands(s);
      if (live.length < 2) return 'fewer than two bands';
      const governed = (system: number) => sec.places.some((p) => p.system === system && p.owner >= 0 && p.abandoned < 0 && sec.ports.find((x) => x.place === p.id)?.authority === 'government');
      const waters = (haven: number) => [haven, ...sec.lanes.filter((l) => l.charted >= 0 && (l.a === haven || l.b === haven)).map((l) => (l.a === haven ? l.b : l.a))];
      return live.some((o) => waters(sec.places[o.base]!.system).some(governed)) ? null : 'no government\'s port in a band\'s waters';
    },
  },
  border: {
    from: 'tour',
    first: 'everyClass',
    holds: (seed) => {
      const sec = sectorFor(presetSetup(seed));
      const owner = (place: number) => sec.places[place]!.owner;
      const across = postReach(sec).some(({ from, list }) => owner(from) >= 0 && list.some((r) => owner(r.to) >= 0 && owner(r.to) !== owner(from)));
      return across ? null : 'no two post offices in reach under different governments';
    },
  },
  trade: { from: 'tour', first: 'scene', holds: (seed) => scenePlays('lots', seed) ?? scenePlays('survey', seed) ?? scenePlays('bill', seed) ?? scenePlays('traded', seed) },
  tradeRed: { from: 'tour', first: 'trade', holds: (seed) => scenePlays('redbill', seed) },
  sellUp: { from: 'tour', first: 'trade', holds: (seed) => scenePlays('sellup', seed) ?? scenePlays('sold', seed) },
  customs: { from: 'stand', holds: (seed) => (authorityHere(newGame(seed)) ? null : 'no government\'s authority at the start') },
  smugglerLeaves: {
    from: 'bot',
    holds: (seed) => {
      // What the fence at the start has for her: a load that won't all go behind the panels.
      const base = presetSetup(seed);
      const s = newGame({ ...base, applicant: { ...base.applicant, background: 'exSmuggler' } });
      player(s).goAshore();
      const fence = s.contacts.find((a) => a.kind === 'fence' && a.place === s.ship.docked);
      if (!fence || !contactJobs(s, fence).some((j) => j.smuggle && j.kind === 'haul' && j.tons > COMPARTMENT.tons)) return 'no fence at the start with a load too big for her compartments';
      const r = smuggler(seed);
      return r.state.tally.smuggled > 0 || stowed(r) ? 'she ran a load' : charged(r) ? 'she was charged' : null;
    },
  },
  yardBot: {
    from: 'bot',
    holds: (seed) => {
      const r = playBot(seed, YARD_BOT);
      return r.flew !== 'mastiff' ? 'no Mastiff in a lender\'s hands' : !r.yard.trades.some((t) => t.cleared) ? 'she clears nothing by a trade' : !r.yard.refit ? 'she refits nothing' : null;
    },
  },
  smugglerRuns: {
    from: 'bot',
    holds: (seed) => {
      const r = smuggler(seed);
      return r.state.tally.smuggled === 0 || !stowed(r) ? 'she ran no load' : charged(r) ? 'she was charged' : null;
    },
  },
};

/** The smuggler bot's 60 days on a seed (tests/bot.upkeep.test.ts plays the same). */
export const SMUGGLER = { maxDays: 60, upkeep: true, smuggle: true } as const;
const smuggler = (seed: string): BotRun => playBot(seed, SMUGGLER);
const stowed = (r: BotRun) => r.recorded.some((x) => x.cmd.c === 'stow');
const charged = (r: BotRun) => r.state.sheets.some((sh) => sh.charges.length > 0);

/** The keeper on Open Sky in a Mastiff, trading down to be clear and refitting, 8 days (tests/bot.yard.test.ts plays the same). */
export const YARD_BOT = { maxDays: 8, upkeep: true, openSky: true, shipClass: 'mastiff', tradeDown: true, refit: true } as const;
