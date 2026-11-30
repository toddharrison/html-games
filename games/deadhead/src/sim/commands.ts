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
import { fence, findBackRoom, noted, payFines } from './law.ts';
import { setPlan } from './planner.ts';
import { getPlan } from './plans.ts';
import { buySupply, startWait, waitRefused } from './port.ts';
import { part } from './ship.ts';
import type { Command, GameState, Person } from './state.ts';
import { giveTask, stationSpot } from './tasks.ts';
import { buyGoods, sellGoods } from './trade.ts';
import { halt, sendTo } from './walk.ts';

function person(s: GameState, id: number): Person | null {
  return s.people.find((p) => p.id === id) ?? null;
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
          s.plan.at = -1;
        }
      } else if (s.wait !== null) s.wait = null;
      s.clock.pace = cmd.pace;
      return true;
    case 'walk': {
      const p = person(s, cmd.who);
      if (!p || !canStand(plan, cmd.to) || !sendTo(plan, p, cmd.to)) return false;
      p.task = null;
      return true;
    }
    case 'man': {
      const p = person(s, cmd.who);
      if (!p || !stationSpot(plan, cmd.station, cmd.spot)) return false;
      return giveTask(plan, p, cmd.spot === undefined ? { kind: 'man', station: cmd.station, doing: false } : { kind: 'man', station: cmd.station, spot: cmd.spot, doing: false });
    }
    case 'depart': {
      const p = person(s, cmd.who);
      const burn = cmd.burn ?? (s.course?.to === cmd.to ? s.course.burn : 'cruise');
      if (!p || !isBurn(burn) || courseRefused(s, cmd.to, burn)) return false;
      return giveTask(plan, p, { kind: 'depart', station: 'helm', to: cmd.to, burn, doing: false });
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
      return Array.isArray(cmd.blocks) && setPlan(s, cmd.blocks);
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
      const p = person(s, cmd.who);
      if (!p || !workSpot(plan, cmd.component)) return false;
      if (!part(s, cmd.component).fault || s.ship.spares <= 0) return false;
      return giveTask(plan, p, { kind: 'repair', component: cmd.component, doing: false });
    }
    case 'standDown': {
      const p = person(s, cmd.who);
      if (!p) return false;
      halt(p);
      p.task = null;
      return true;
    }
  }
}
