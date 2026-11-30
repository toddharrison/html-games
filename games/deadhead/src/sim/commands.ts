// Commands (SPEC 17.4): the only way the UI changes anything. Each is checked and applied at a step
// boundary; one that can't be carried out is refused (false) and changes nothing.

import { BURN_ORDER } from '../content/economy.ts';
import { GOODS } from '../content/goods.ts';
import { canStand, fixture, workSpot } from './deck.ts';
import { courseRefused, routeBetween } from './course.ts';
import { payDebt } from './debt.ts';
import { choose } from './events.ts';
import { manned } from './flight.ts';
import { takeJob } from './jobs.ts';
import { putSlip, readBoard } from './firstJob.ts';
import { fence, findBackRoom, noted, payFines } from './law.ts';
import { setPlan } from './planner.ts';
import { getPlan } from './plans.ts';
import { buySupply, startWait, waitRefused } from './port.ts';
import { part } from './ship.ts';
import type { Command, GameState, Person } from './state.ts';
import { giveTask, stationSpot } from './tasks.ts';
import { buyGoods, sellGoods } from './trade.ts';
import { halt, sendTo } from './walk.ts';
import { FATIGUE, PAY } from '../content/crew.ts';
import { banter } from './banter.ts';
import { fatigueOf, learnFromCheck, skillOf } from './body.ts';
import { discharge, haggle, hire } from './crew.ts';
import { CAPTAIN } from './newGame.ts';
import { refusal, takesOrder } from './orders.ts';
import { nextInt } from './rng.ts';
import { startTalk } from './talk.ts';
import { payCrew } from './wages.ts';
import { clamp } from './math.ts';

/** SPEC 12.5: the chance a haggle comes off, a Talking check by the captain. */
export function haggleChance(s: GameState): number {
  const me = s.people.find((p) => p.id === CAPTAIN)!;
  return clamp(50 + 20 * (skillOf(me, 'talking') - PAY.haggleDifficulty), 5, 95);
}

/**
 * The person an order is for (SPEC 9.4): the captain unless dropped asleep (SPEC 10.6), or a crew member who
 * takes it (a refusal is said aloud and logged, and the command is spent). Null if nobody will do it.
 */
function person(s: GameState, id: number): Person | null {
  const p = s.people.find((q) => q.id === id) ?? null;
  if (!p) return null;
  if (p.role === 'captain') {
    if (p.dozing && fatigueOf(p) >= FATIGUE.outUntil) return null;
    p.dozing = false;
    return p;
  }
  return takesOrder(s, p) ? p : null;
}

/** An order to a crew member holds over the watch bill (SPEC 9.4). */
function ordered(p: Person, ok: boolean): boolean {
  if (ok && p.role === 'crew' && p.task) p.task.ordered = true;
  return ok;
}

/** Was this an order to a crew member who refused it (logged; the command stands, refused in the world)? */
function refusedBy(s: GameState, id: number): boolean {
  const p = s.people.find((q) => q.id === id);
  return !!p && p.role === 'crew' && refusal(p) !== null;
}

/** Can the clock go to lapse pace? SPEC 4.3: only under way, with nothing urgent. A text key if not. */
export function lapseRefused(s: GameState): string | null {
  if (!s.flight) return 'why.lapseDocked';
  if (s.alerts.length > 0 || s.event) return 'why.lapseAlert';
  return null;
}

/** Is the captain ashore: standing at the airlock, in port (SPEC 4.2)? The port's papers are dealt with there. */
export function ashore(s: GameState): boolean {
  if (s.ship.docked === null) return false;
  const plan = getPlan(s.ship.plan);
  return s.people.some((p) => p.task?.kind === 'man' && p.task.doing && fixture(plan, p.task.station)?.kind === 'lock');
}

/** Port business needs the captain ashore and the run not over. */
function inPort(s: GameState): boolean {
  return ashore(s) && !(s.ending && !s.ending.flyOn);
}

const isBurn = (b: unknown): b is (typeof BURN_ORDER)[number] => BURN_ORDER.includes(b as (typeof BURN_ORDER)[number]);
const isGood = (g: unknown): g is (typeof GOODS)[number] => GOODS.includes(g as (typeof GOODS)[number]);

export function applyCommand(s: GameState, cmd: Command): boolean {
  const plan = getPlan(s.ship.plan);
  if (s.event && cmd.c !== 'choose' && cmd.c !== 'pause' && cmd.c !== 'speed') return false;
  // The customs paper waits to be read before anything else (SPEC 13.6).
  if (s.law.notice && cmd.c !== 'noted' && cmd.c !== 'pause' && cmd.c !== 'speed') return false;
  // A run that has ended takes no more orders, unless the win's "fly on" (SPEC 4.4).
  if (s.ending && !s.ending.flyOn && cmd.c !== 'flyOn' && cmd.c !== 'pause' && cmd.c !== 'speed') return false;
  switch (cmd.c) {
    case 'pause':
      s.clock.paused = cmd.on;
      return true;
    case 'speed':
      if (cmd.speed !== 0 && cmd.speed !== 1 && cmd.speed !== 2) return false;
      s.clock.speed = cmd.speed;
      return true;
    case 'pace':
      if (cmd.pace === 'lapse') {
        if (lapseRefused(s)) return false;
        // Going back to the plan after an incident carries it on (SPEC 10.4).
        if (s.plan?.broken) {
          s.plan.broken = false;
          for (const r of s.plan.rows) r.at = -1;
        }
      } else if (s.wait !== null) s.wait = null;
      s.clock.pace = cmd.pace;
      return true;
    case 'walk': {
      if (refusedBy(s, cmd.who)) return person(s, cmd.who) === null;
      const p = person(s, cmd.who);
      if (!p || !canStand(plan, cmd.to) || !sendTo(plan, p, cmd.to)) return false;
      // Walked somewhere by order, a hand stays there (an order to stand by).
      p.task = null;
      if (p.role === 'crew') p.crew!.initiative = -2;
      return true;
    }
    case 'man': {
      if (refusedBy(s, cmd.who)) return person(s, cmd.who) === null;
      const p = person(s, cmd.who);
      if (!p || !stationSpot(plan, cmd.station, cmd.spot)) return false;
      return ordered(p, giveTask(plan, p, cmd.spot === undefined ? { kind: 'man', station: cmd.station, doing: false } : { kind: 'man', station: cmd.station, spot: cmd.spot, doing: false }));
    }
    case 'depart': {
      if (refusedBy(s, cmd.who)) return person(s, cmd.who) === null;
      const p = person(s, cmd.who);
      const burn = cmd.burn ?? (s.course?.to === cmd.to ? s.course.burn : 'cruise');
      if (!p || !isBurn(burn) || courseRefused(s, cmd.to, burn)) return false;
      return ordered(p, giveTask(plan, p, { kind: 'depart', station: 'helm', to: cmd.to, burn, doing: false }));
    }
    case 'plot':
      if (s.ship.docked === null || !isBurn(cmd.burn) || !routeBetween(s.sector, s.ship.docked, cmd.to)) return false;
      s.course = { to: cmd.to, burn: cmd.burn };
      return true;
    case 'unplot':
      s.course = null;
      return true;
    case 'burn':
      if (!s.flight || !isBurn(cmd.burn) || !manned(s, 'helm')) return false;
      s.flight.burn = cmd.burn;
      return true;
    case 'plan':
      return Array.isArray(cmd.blocks) && (cmd.rows === undefined || Array.isArray(cmd.rows)) && setPlan(s, cmd.blocks, cmd.rows);
    case 'haggle': {
      const h = s.hall.find((x) => x.id === cmd.hand);
      if (!inPort(s) || !h || h.haggled) return false;
      const me = s.people.find((p) => p.id === CAPTAIN)!;
      const chance = haggleChance(s);
      const pass = nextInt(s.rng.crew, 100) < chance;
      learnFromCheck(s, me, 'talking', PAY.haggleDifficulty, pass);
      return haggle(s, cmd.hand, pass);
    }
    case 'hire': {
      if (!inPort(s) || !hire(s, cmd.hand, cmd.terms)) return false;
      banter(s, plan, 'hired', {}, s.people[s.people.length - 1]!.id);
      return true;
    }
    case 'discharge':
      return inPort(s) && discharge(s, cmd.who, cmd.letter);
    case 'payCrew': {
      if (!Number.isInteger(cmd.who) || !payCrew(s, cmd.who)) return false;
      banter(s, plan, 'payday', {}, cmd.who);
      return true;
    }
    case 'talk':
      return !(s.ending && !s.ending.flyOn) && startTalk(s, plan, cmd.who);
    case 'wait':
      if (waitRefused(s, cmd.hours) || !Number.isInteger(cmd.hours)) return false;
      startWait(s, cmd.hours);
      return true;
    case 'buy':
      return inPort(s) && isGood(cmd.good) && buyGoods(s, cmd.good, cmd.tons);
    case 'sell':
      return inPort(s) && isGood(cmd.good) && sellGoods(s, cmd.good, cmd.tons);
    case 'supply':
      return inPort(s) && (cmd.what === 'fuel' || cmd.what === 'rations') && Number.isInteger(cmd.units) && buySupply(s, cmd.what, cmd.units);
    case 'take':
      return inPort(s) && takeJob(s, cmd.job);
    case 'readBoard':
      return inPort(s) && readBoard(s);
    case 'slip':
      return putSlip(s, cmd.away);
    case 'pay':
      return inPort(s) && Number.isInteger(cmd.amount) && payDebt(s, cmd.amount);
    case 'backRoom':
      return inPort(s) && findBackRoom(s);
    case 'fence':
      return inPort(s) && (cmd.side === 'buy' || cmd.side === 'sell') && isGood(cmd.good) && fence(s, cmd.side, cmd.good, cmd.tons);
    case 'payFines':
      return inPort(s) && payFines(s);
    case 'noted':
      return noted(s);
    case 'choose':
      return choose(s, cmd.choice);
    case 'flyOn':
      if (!s.ending || s.ending.kind !== 'free' || s.ending.flyOn) return false;
      s.ending.flyOn = true;
      return true;
    case 'repair': {
      if (!workSpot(plan, cmd.component) || !part(s, cmd.component).fault || s.ship.spares <= 0) return false;
      if (refusedBy(s, cmd.who)) return person(s, cmd.who) === null;
      const p = person(s, cmd.who);
      if (!p) return false;
      return ordered(p, giveTask(plan, p, { kind: 'repair', component: cmd.component, doing: false }));
    }
    case 'standDown': {
      // Standing a hand down ends their order: back to the watch bill, or their post (SPEC 9.4).
      const p = s.people.find((q) => q.id === cmd.who);
      if (!p) return false;
      halt(p);
      p.task = null;
      if (p.crew) p.crew.initiative = -1;
      if (s.talking?.who === p.id) s.talking = null;
      return true;
    }
  }
}
