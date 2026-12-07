// Commands (SPEC 17.4): the only way the UI changes anything. Each is checked and applied at a step
// boundary; one that can't be carried out is refused (false) and changes nothing.

import { answerRaid, deal, getUp, lookOver, play, readSeat, sitDown, throwIn } from './cards.ts';
import { wayFuel } from './way.ts';
import { tendRefused, tendStation, tendWork } from './beasts.ts';
import { drink } from './rumours.ts';
import { ask, chat, sit, stand } from './trust.ts';
import { goOut } from './salvage.ts';
import { contactLoan } from './credit.ts';
import { gearBonus } from './gear.ts';
import { BURN_ORDER } from '../content/economy.ts';
import { GOODS } from '../content/goods.ts';
import { canStand, fixture } from './deck.ts';
import { courseRefused, routeBetween } from './course.ts';
import { payAhead, payDebt } from './debt.ts';
import { choose } from './events.ts';
import { manned } from './flight.ts';
import { takeJob } from './jobs.ts';
import { putPostNote, putSlip, readBoard, readPost } from './firstJob.ts';
import { fence, findBackRoom, noted, payFines } from './law.ts';
import { signDelivery, unsorted } from './delivery.ts';
import { setPlan } from './planner.ts';
import { planOf } from './plans.ts';
import { buySupply, startWait, waitRefused } from './port.ts';
import { part } from './ship.ts';
import type { Command, GameState, Node, Person, Task } from './state.ts';
import { assign, fixable, giveTask, partChoices, partSpot, stationSpot, suitLockers, withSpare } from './tasks.ts';
import { COMPONENTS } from '../content/ships/components.ts';
import type { ComponentId } from '../content/ships/format.ts';
import { ACCOUNTS, EVA, GRADES, MAKE } from '../content/upkeep.ts';
import { HOUR, MINUTE } from '../content/tuning.ts';
import { index, inside, isOutside, tileAt, type Plan } from './deck.ts';
import { douseSpot, fireAt } from './hazards.ts';
import { workFixture } from './upkeep.ts';
import { refit } from './refit.ts';
import { buyShip, sellUp } from './shipTrade.ts';
import { buyMedical, buySpares, yardWork } from './yard.ts';
import { endContract, sack, signContract, takeMail } from './mail.ts';
import { addLog } from './log.ts';
import { findPath, pathCost } from './path.ts';
import { WALK_MM_PER_DS } from '../content/tuning.ts';
import { buyGoods, sellGoods } from './trade.ts';
import { halt, sendTo } from './walk.ts';
import { freeNear } from './standing.ts';
import { FATIGUE, PAY } from '../content/crew.ts';
import { HARM, WOUNDS } from '../content/upkeep.ts';
import { banter } from './banter.ts';
import { fatigueOf, learnFromCheck, skillOf } from './body.ts';
import { discharge, haggle, hire } from './crew.ts';
import { CAPTAIN } from './newGame.ts';
import { refusal, takesOrder } from './orders.ts';
import { nextInt } from './rng.ts';
import { startTalk } from './talk.ts';
import { payCrew } from './wages.ts';
import { clamp } from './math.ts';
import { askAtDesk, borrow, declineLoan, payLoan } from './credit.ts';
import { declare } from './inspection.ts';
import { buyPermit, fitCompartment, forge, stowHours, stowRefused, stowWork, tieDowns } from './papers.ts';
import { answerCollector } from './collectors.ts';
import { callDoctor, treatRefused, treatSpot } from './wounds.ts';
import { answerContact, setOverburn } from './contacts.ts';
import { answerBoarding } from './boarding.ts';
import { chooseSides, fightOver, fightRound } from './fights.ts';
import { buyGear, handGear, sellGear } from './gear.ts';
import { cargoHatch, dumpRefused, dumpWork } from './papers.ts';

/** SPEC 12.5: the chance a haggle comes off, a Talking check by the captain. */
export function haggleChance(s: GameState): number {
  const me = s.people.find((p) => p.id === CAPTAIN)!;
  return clamp(50 + 20 * (skillOf(me, 'talking') - PAY.haggleDifficulty) + gearBonus(me, 'talking'), 5, 95);
}

/**
 * The person an order is for (SPEC 9.4): the captain unless dropped asleep (SPEC 10.6), or a crew member who
 * takes it (a refusal is said aloud and logged, and the command is spent). Null if nobody will do it.
 */
function person(s: GameState, id: number): Person | null {
  const p = s.people.find((q) => q.id === id) ?? null;
  if (!p) return null;
  if (p.role === 'captain') {
    if (p.dozing && (fatigueOf(p) >= FATIGUE.outUntil || p.hurt >= HARM.wake)) return null;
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
  // A contact report waits to be answered (SPEC 10.7); someone alongside, a fight (SPEC 15.1).
  if (s.scope.slip >= 0) return 'why.contactSlip';
  if (s.boarding || s.fight || s.law.inspection) return 'why.lapseAlert';
  return null;
}

/** Is the captain ashore: standing at the airlock, in port (SPEC 4.2)? The port's papers are dealt with there. */
export function ashore(s: GameState): boolean {
  if (s.ship.docked === null) return false;
  const plan = planOf(s);
  const doors = landed(s) ? holdDoors(plan) : null;
  return s.people.some((p) => p.task?.kind === 'man' && p.task.doing && (fixture(plan, p.task.station)?.kind === 'lock' || p.task.station === doors));
}

/** She is down on a world's surface (SPEC 4.2): a port reached by entry or a powered landing, not a station's dock. */
export function landed(s: GameState): boolean {
  if (s.ship.docked === null) return false;
  const port = s.sector.ports.find((p) => p.place === s.ship.docked);
  return !!port && port.approach !== 'dock';
}

/** The station at the hold's cargo doors (their controls, SPEC 8.2): landed, the way ashore through the hold. */
export function holdDoors(plan: Plan): string | null {
  return plan.fixtures.find((f) => f.kind === 'tiedown' && !f.external)?.id ?? plan.fixtures.find((f) => f.kind === 'cargoHatch')?.id ?? null;
}

/** Port business needs the captain ashore and the run not over. */
function inPort(s: GameState): boolean {
  return ashore(s) && !(s.ending && !s.ending.flyOn);
}

const isBurn = (b: unknown): b is (typeof BURN_ORDER)[number] => BURN_ORDER.includes(b as (typeof BURN_ORDER)[number]);
const isGood = (g: unknown): g is (typeof GOODS)[number] => GOODS.includes(g as (typeof GOODS)[number]);
const isPart = (c: unknown): c is ComponentId => COMPONENTS.includes(c as ComponentId);

/** The walk to a long job in port is on top of its hours (they are the hours of work). */
function walkAllowance(plan: Plan, p: Person, to: Node): number {
  const path = findPath(plan, p.at, to, true);
  return path ? Math.ceil(pathCost(p.at, path) / WALK_MM_PER_DS) : 0;
}

/**
 * Apply a command. One refused only because the application for an advance came (SPEC 7.3: she was short, and
 * the form is on the counter or come by comms) is taken: it changed the state, so it is recorded.
 */
export function applyCommand(s: GameState, cmd: Command): boolean {
  const form = s.credit.form;
  return apply(s, cmd) || (s.credit.form !== null && s.credit.form !== form);
}

function apply(s: GameState, cmd: Command): boolean {
  const plan = planOf(s);
  if (s.event && cmd.c !== 'choose' && cmd.c !== 'pause' && cmd.c !== 'speed') return false;
  // The application for an advance waits to be signed or put away (SPEC 7.3, 18.6).
  if (s.credit.form && cmd.c !== 'borrow' && cmd.c !== 'declineLoan' && cmd.c !== 'pause' && cmd.c !== 'speed') return false;
  // The customs paper waits to be read before anything else (SPEC 13.6); the declaration to be signed, and the
  // inspectors aboard to be done (SPEC 13.4); the collectors to be answered (SPEC 7.3.1).
  // An event at the berth is answered first (it came with the arrival).
  const answering = !!s.event && cmd.c === 'choose';
  if (s.law.notice && !answering && cmd.c !== 'noted' && cmd.c !== 'pause' && cmd.c !== 'speed') return false;
  if (s.law.inspection && !answering && cmd.c !== 'declare' && cmd.c !== 'pause' && cmd.c !== 'speed') return false;
  // A delivery receipt on the counter waits to be signed (SPEC 7.1, 18.6), after the law's papers.
  if (s.deliveries.length && !s.law.notice && !s.law.inspection && !answering && cmd.c !== 'signDelivery' && cmd.c !== 'pause' && cmd.c !== 'speed') return false;
  if (s.law.collector && !s.law.notice && !s.deliveries.length && !answering && cmd.c !== 'collector' && cmd.c !== 'pause' && cmd.c !== 'speed') return false;
  // Someone alongside waits for an answer (SPEC 10.7); a fight for its sides, its rounds, and its end read (SPEC 15.1).
  if (s.fight && !answering && cmd.c !== 'fight' && cmd.c !== 'round' && cmd.c !== 'fightOver' && cmd.c !== 'pause' && cmd.c !== 'speed') return false;
  if (s.boarding && !s.fight && !answering && cmd.c !== 'board' && cmd.c !== 'pause' && cmd.c !== 'speed') return false;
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
      // Outside only in a suit under way, or from the gantry in port (SPEC 8.6).
      const out = !!p && isOutside(plan, cmd.to) && (p.suit || s.flight === null);
      // Onto a tile somebody else has, they stop beside it instead (SPEC 9.1).
      if (!p || !(canStand(plan, cmd.to) || out) || !sendTo(plan, p, out ? cmd.to : freeNear(s, plan, cmd.to, p), out)) return false;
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
      // Calling at the way stations (SPEC 10.10): as asked, else as plotted.
      const stops = cmd.stops ?? (s.course?.to === cmd.to && !!s.course.stops);
      if (!p || !isBurn(burn) || courseRefused(s, cmd.to, burn, stops)) return false;
      return ordered(p, giveTask(plan, p, { kind: 'depart', station: 'helm', to: cmd.to, burn, doing: false, ...(stops ? { stops: true } : {}) }));
    }
    case 'plot':
      if (s.ship.docked === null || !isBurn(cmd.burn) || !routeBetween(s.sector, s.ship.docked, cmd.to)) return false;
      s.course = cmd.stops ? { to: cmd.to, burn: cmd.burn, stops: true } : { to: cmd.to, burn: cmd.burn };
      return true;
    case 'unplot':
      s.course = null;
      return true;
    case 'wayFuel':
      return wayFuel(s, cmd.units);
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
      return putSlip(s, cmd.away, cmd.gone === true);
    case 'readPost':
      return inPort(s) && readPost(s);
    case 'postNote':
      return putPostNote(s, cmd.away, cmd.gone === true);
    case 'pay':
      return inPort(s) && Number.isInteger(cmd.amount) && payDebt(s, cmd.amount);
    case 'payAhead':
      return inPort(s) && payAhead(s);
    case 'apply':
      return inPort(s) && askAtDesk(s, cmd.sum);
    case 'borrow':
      return borrow(s, cmd.offer);
    case 'declineLoan':
      return declineLoan(s);
    case 'payLoan':
      return inPort(s) && Number.isInteger(cmd.loan) && payLoan(s, cmd.loan, cmd.amount);
    case 'backRoom':
      return inPort(s) && findBackRoom(s);
    case 'fence':
      return inPort(s) && (cmd.side === 'buy' || cmd.side === 'sell') && isGood(cmd.good) && fence(s, cmd.side, cmd.good, cmd.tons);
    case 'payFines':
      return inPort(s) && payFines(s);
    case 'noted':
      return noted(s);
    case 'signDelivery':
      return signDelivery(s);
    // M5a (SPEC 7.2, 14.2, 7.1): the bar, a contact's table, a wreck.
    case 'drink':
      return inPort(s) && !s.wait && drink(s);
    case 'stand':
      return inPort(s) && Number.isInteger(cmd.who) && stand(s, cmd.who, cmd.table === true);
    case 'chat':
      return inPort(s) && !s.wait && Number.isInteger(cmd.who) && chat(s, cmd.who);
    case 'sit':
      return inPort(s) && !s.wait && Number.isInteger(cmd.who) && sit(s, cmd.who);
    // The card table (SPEC 7.7).
    case 'table':
      return inPort(s) && !s.wait && Number.isInteger(cmd.stake) && sitDown(s, cmd.stake);
    case 'deal':
      return inPort(s) && deal(s);
    case 'throwIn':
      return inPort(s) && Array.isArray(cmd.cards) && throwIn(s, cmd.cards);
    case 'read':
      return inPort(s) && readSeat(s);
    case 'play':
      return inPort(s) && (cmd.answer === 'fold' || cmd.answer === 'stay' || cmd.answer === 'bet') && play(s, cmd.answer);
    case 'getUp':
      return getUp(s);
    case 'lookOver':
      return inPort(s) && lookOver(s);
    case 'raid':
      return inPort(s) && (cmd.answer === 'quiet' || cmd.answer === 'bribe') && answerRaid(s, cmd.answer);
    case 'ask':
      if (!inPort(s) || !Number.isInteger(cmd.who)) return false;
      if (cmd.what === 'credit') return Number.isInteger(cmd.sum) && contactLoan(s, cmd.who, cmd.sum!);
      return (cmd.what === 'report' || cmd.what === 'intro' || cmd.what === 'word' || cmd.what === 'wreck') && ask(s, cmd.who, cmd.what, cmd.place);
    case 'salvage':
      return inPort(s) && !s.wait && Number.isInteger(cmd.ship) && Number.isInteger(cmd.system) && goOut(s, cmd.ship, cmd.system);
    case 'declare':
      return Array.isArray(cmd.goods) && declare(s, cmd.goods, cmd.answer);
    case 'permit':
      return inPort(s) && isGood(cmd.good) && buyPermit(s, cmd.good);
    case 'forge':
      return inPort(s) && (cmd.what === 'permit' || cmd.what === 'registry') && (cmd.good === undefined || isGood(cmd.good)) && forge(s, cmd.what, cmd.good);
    case 'compartment':
      return inPort(s) && Number.isInteger(cmd.grade) && fitCompartment(s, cmd.grade);
    case 'stow': {
      // SPEC 13.4: cargo into a compartment or out, at the tie-downs; in port its time is charged.
      if (!isGood(cmd.good) || stowRefused(s, plan, cmd.good, cmd.tons, cmd.into)) return false;
      const port = s.flight === null;
      if (port && waitRefused(s, stowHours(s, cmd.tons))) return false;
      if (refusedBy(s, cmd.who)) return person(s, cmd.who) === null;
      const p = person(s, cmd.who);
      if (!p || !giveTask(plan, p, { kind: 'stow', station: tieDowns(plan)!, good: cmd.good, tons: cmd.tons, into: cmd.into, left: stowWork(s, cmd.tons), doing: false })) return false;
      if (port) startWait(s, stowHours(s, cmd.tons));
      return ordered(p, true);
    }
    case 'collector':
      return answerCollector(s, cmd.answer);
    case 'contact':
      return answerContact(s, cmd.answer);
    case 'overburn':
      return typeof cmd.on === 'boolean' && setOverburn(s, cmd.on);
    case 'dump': {
      // SPEC 10.7, 13.4: cargo put out of the cargo hatch under way, minutes a ton, by someone standing there.
      const hatch = cargoHatch(plan);
      if (!isGood(cmd.good) || !hatch || dumpRefused(s, cmd.good, cmd.tons)) return false;
      if (refusedBy(s, cmd.who)) return person(s, cmd.who) === null;
      const p = person(s, cmd.who);
      if (!p) return false;
      return ordered(p, giveTask(plan, p, { kind: 'dump', station: hatch, good: cmd.good, tons: cmd.tons, left: dumpWork(s, cmd.tons), doing: false }));
    }
    case 'board':
      return answerBoarding(s, cmd.answer);
    case 'fight':
      return chooseSides(s, cmd.side);
    case 'round':
      return fightRound(s, cmd.choice);
    case 'fightOver':
      return fightOver(s);
    case 'gear':
      return inPort(s) && Number.isInteger(cmd.who) && Number.isInteger(cmd.quality) && buyGear(s, cmd.who, cmd.kind, cmd.quality);
    case 'hand':
      return Number.isInteger(cmd.from) && Number.isInteger(cmd.to) && Number.isInteger(cmd.quality) && handGear(s, cmd.from, cmd.to, cmd.kind, cmd.quality);
    case 'sellGear':
      return inPort(s) && Number.isInteger(cmd.from) && Number.isInteger(cmd.quality) && sellGear(s, cmd.from, cmd.kind, cmd.quality);
    case 'treat': {
      // SPEC 11.5: beside the patient (their own wound at the cot), a Medicine check when the work is done.
      if (!Number.isInteger(cmd.patient) || treatRefused(s, plan, cmd.who, cmd.patient)) return false;
      if (refusedBy(s, cmd.who)) return person(s, cmd.who) === null;
      const p = person(s, cmd.who);
      const patient = s.people.find((q) => q.id === cmd.patient);
      const spot = p && patient ? treatSpot(s, plan, p, patient) : null;
      if (!p || !spot) return false;
      return ordered(p, giveTask(plan, p, { kind: 'treat', who: cmd.patient, at: spot, left: WOUNDS.treatMinutes * MINUTE, doing: false }));
    }
    case 'doctor':
      return Number.isInteger(cmd.patient) && callDoctor(s, cmd.patient);
    case 'choose':
      return choose(s, cmd.choice);
    case 'flyOn':
      if (!s.ending || s.ending.kind !== 'free' || s.ending.flyOn) return false;
      s.ending.flyOn = true;
      return true;
    case 'repair': {
      // SPEC 8.6: a fault repaired with a spare (a grade, else the best aboard) or jury-rigged; a caught tell; a jury-rig made good.
      if (!isPart(cmd.component) || (cmd.grade !== undefined && !GRADES.includes(cmd.grade))) return false;
      const what = fixable(part(s, cmd.component));
      if (!what || (cmd.jury && what !== 'fault')) return false;
      const act = cmd.jury ? 'jury' : what === 'tell' ? 'fixTell' : what === 'jury' ? 'makeGood' : 'repair';
      const ch = partChoices(s, plan, cmd.component).find((c) => c.act === act && (cmd.grade === undefined || c.grade === cmd.grade) && c.ok);
      if (!ch) return false;
      const spot = partSpot(s, plan, cmd.component, workFixture(s, plan, cmd.component));
      if (!spot) return false;
      if (refusedBy(s, cmd.who)) return person(s, cmd.who) === null;
      const p = person(s, cmd.who);
      if (!p) return false;
      const task: Task & { kind: 'repair' } = { kind: 'repair', component: cmd.component, at: spot.at, out: spot.out, doing: false, ...(cmd.grade ? { grade: cmd.grade } : {}), ...(cmd.jury ? { jury: true } : {}) };
      return ordered(p, assign(s, plan, p, withSpare(s, plan, p, task)));
    }
    case 'maintain': {
      // SPEC 8.6: a long job. In port the hours are charged (time passes while it is done); under way it is an order that holds.
      if (!isPart(cmd.component)) return false;
      const fx = cmd.fixture ?? workFixture(s, plan, cmd.component);
      if (fixture(plan, fx)?.component !== cmd.component) return false;
      if (!partChoices(s, plan, cmd.component, fx).some((c) => c.act === 'maintain' && c.ok)) return false;
      const port = s.flight === null;
      if (port && (cmd.hours === undefined || !Number.isInteger(cmd.hours) || waitRefused(s, cmd.hours))) return false;
      const spot = partSpot(s, plan, cmd.component, fx)!;
      if (refusedBy(s, cmd.who)) return person(s, cmd.who) === null;
      const p = person(s, cmd.who);
      if (!p) return false;
      const until = port ? s.time + cmd.hours! * HOUR + walkAllowance(plan, p, spot.at) : -1;
      if (!assign(s, plan, p, { kind: 'maintain', component: cmd.component, fixture: fx, at: spot.at, out: spot.out, until, doing: false })) return false;
      if (port) startWait(s, cmd.hours!);
      return ordered(p, true);
    }
    case 'limp': {
      // SPEC 9.5: shut the part down and limp, from the helm, the engine board, or a breaker panel.
      if (!isPart(cmd.component)) return false;
      const c = part(s, cmd.component);
      if (!c.fault || c.fault.shut || cmd.component === 'hull') return false;
      if (!s.people.some((p) => p.task?.kind === 'man' && p.task.doing && !p.dozing && ['helm', 'board', 'breakers'].includes(fixture(plan, p.task.station)?.kind ?? ''))) return false;
      c.fault.shut = true;
      s.alerts = s.alerts.filter((a) => a.component !== cmd.component);
      addLog(s, 'log.limp', { part: `@part.${cmd.component}` });
      return true;
    }
    case 'tend': {
      // SPEC 8.2: the beasts fed and watered at the tie-downs.
      if (tendRefused(s, plan)) return false;
      if (refusedBy(s, cmd.who)) return person(s, cmd.who) === null;
      const p = person(s, cmd.who);
      return !!p && ordered(p, giveTask(plan, p, { kind: 'tend', station: tendStation(plan)!, left: tendWork(s), doing: false }));
    }
    case 'accounts': {
      // SPEC 10.3, 18.6: the captain sits at her desk and sorts the shoebox into the ledger; in port the hour passes.
      const desk = plan.fixtures.find((f) => f.kind === 'desk' && stationSpot(plan, f.id));
      if (!desk || cmd.who !== CAPTAIN || unsorted(s) === 0) return false;
      if (s.flight === null && waitRefused(s, ACCOUNTS.hours)) return false;
      const p = person(s, cmd.who);
      if (!p || !giveTask(plan, p, { kind: 'accounts', station: desk.id, left: ACCOUNTS.hours * HOUR, doing: false })) return false;
      if (s.flight === null) startWait(s, ACCOUNTS.hours + 1);
      return ordered(p, true);
    }
    case 'make': {
      const bench = plan.fixtures.find((f) => f.kind === 'bench' && stationSpot(plan, f.id));
      if (!bench || s.ship.spares.salvaged < MAKE.takes) return false;
      if (s.flight === null && waitRefused(s, MAKE.hours)) return false;
      if (refusedBy(s, cmd.who)) return person(s, cmd.who) === null;
      const p = person(s, cmd.who);
      if (!p || !giveTask(plan, p, { kind: 'make', station: bench.id, done: 0, doing: false })) return false;
      if (s.flight === null) startWait(s, MAKE.hours + 1);
      return ordered(p, true);
    }
    case 'suit': {
      const lockers = suitLockers(plan);
      if (!lockers || typeof cmd.on !== 'boolean') return false;
      if (refusedBy(s, cmd.who)) return person(s, cmd.who) === null;
      const p = person(s, cmd.who);
      if (!p || p.suit === cmd.on) return false;
      return ordered(p, giveTask(plan, p, { kind: 'suit', station: lockers, on: cmd.on, left: EVA.suit * 10, doing: false }));
    }
    case 'door': {
      if (tileAt(plan, cmd.at) !== 'door' || typeof cmd.shut !== 'boolean') return false;
      const i = index(plan, cmd.at);
      if (s.doors.includes(i) === cmd.shut) return false;
      if (refusedBy(s, cmd.who)) return person(s, cmd.who) === null;
      const p = person(s, cmd.who);
      if (!p || !sendTo(plan, p, cmd.at)) return false;
      const back = p.path.length >= 2 ? p.path[p.path.length - 2]! : { ...p.at };
      p.task = { kind: 'door', at: { ...cmd.at }, shut: cmd.shut, back, doing: false };
      return ordered(p, true);
    }
    case 'douse': {
      if (!inside(plan, cmd.at) || fireAt(s, index(plan, cmd.at)) <= 0) return false;
      if (refusedBy(s, cmd.who)) return person(s, cmd.who) === null;
      const p = person(s, cmd.who);
      const spot = p ? douseSpot(s, plan, index(plan, cmd.at), p.at) : null;
      if (!p || !spot) return false;
      return ordered(p, giveTask(plan, p, { kind: 'douse', at: spot, doing: false }));
    }
    case 'vent': {
      // SPEC 8.8: a room opened to space (or shut again) from the engine board or a breaker panel, in flight.
      if (!s.flight || !Number.isInteger(cmd.room) || cmd.room < 0 || cmd.room >= plan.rooms.length || typeof cmd.open !== 'boolean') return false;
      if (s.vents.includes(cmd.room) === cmd.open) return false;
      const station = plan.fixtures.find((f) => (f.kind === 'board' || f.kind === 'breakers') && stationSpot(plan, f.id));
      if (!station) return false;
      if (refusedBy(s, cmd.who)) return person(s, cmd.who) === null;
      const p = person(s, cmd.who);
      if (!p) return false;
      // Whoever is already at a vent control does it there.
      const here = p.task?.kind === 'man' && p.task.doing && ['board', 'breakers'].includes(fixture(plan, p.task.station)?.kind ?? '') ? p.task.station : station.id;
      return ordered(p, giveTask(plan, p, { kind: 'vent', station: here, room: cmd.room, open: cmd.open, doing: false }));
    }
    case 'spares':
      return inPort(s) && GRADES.includes(cmd.grade) && Number.isInteger(cmd.n) && buySpares(s, cmd.grade, cmd.n);
    case 'medical':
      return inPort(s) && Number.isInteger(cmd.n) && buyMedical(s, cmd.n);
    case 'mail':
      return inPort(s) && Number.isInteger(cmd.to) && takeMail(s, cmd.to, cmd.n);
    case 'mailContract':
      return inPort(s) && Number.isInteger(cmd.to) && signContract(s, cmd.to);
    case 'endMailContract':
      return inPort(s) && Number.isInteger(cmd.id) && endContract(s, cmd.id);
    case 'sack':
      return inPort(s) && isGood(cmd.good) && sack(s, cmd.good, cmd.tons);
    case 'yard':
      return inPort(s) && isPart(cmd.component) && (cmd.job === 'repair' || cmd.job === 'bringUp' || cmd.job === 'overhaul') && yardWork(s, cmd.job, cmd.component);
    case 'refit':
      return inPort(s) && refit(s, cmd.changes);
    case 'buyShip':
      return inPort(s) && Number.isInteger(cmd.ship) && Number.isInteger(cmd.more) && cmd.more >= 0 && buyShip(s, cmd.ship, cmd.more);
    case 'sellUp':
      return inPort(s) && sellUp(s);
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
