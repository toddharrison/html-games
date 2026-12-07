// New debt (SPEC 7.3, every bot): when the application for an advance comes it signs the lowest rate
// (tools/trouble.ts `answerForm`); it asks for one only when stuck: fuel or rations it can't pay for to leave,
// a part she can't make way or land without that only the yard can see to. It pays what new debts want on the
// 1st before the mortgage's extra, and pays them down (dearest first) with cash above its reserve.
//
// Bot v4 (SPEC 17.7, M3): v3 that keeps the ship. Under way its watch bill has maintenance blocks (the part most
// below its ceiling, from inside); in port it buys spares (used, at a yard or the chandler) to keep a few in the
// racks, sees to faults, caught tells, and jury-rigs before casting off, has a yard bring up a rough part or
// overhaul one whose ceiling has fallen, and calls a tow when adrift. Every bot handles trouble as the tools'
// careful captain does (tools/trouble.ts): repair, else jury-rig, else limp; fires and breaches; and each makes
// her fit to fly before casting off (a fault seen to, a dead part brought back) so a refused course isn't the end.
//
// The first job (SPEC 4.5): both bots carry the contract signed with the papers to its port first, and sign it
// over ashore there, before they look for work of their own.
//
// Bot v3 (SPEC 17.7, M2): v2 with a small crew. It signs on `crew` hands at a hiring hall (the best value in
// piloting and mechanics for what they ask, on wage or share terms), pays their packets at the mess table
// when wages fall due, sets the watch bill from the rota, and signs on again when someone leaves. With `crew`
// 0 it is v2, a careful hauler alone.
//
// Bot v2 (SPEC 17.7, Q21): plays Free and Clear headless through commands, as a careful hauler alone. In port
// it goes ashore, pays what is due (a wire from any dock office), sells its own load, and picks the trip that
// pays best a day: the jobs to one port, plus a load of legal goods of its own where a remembered spread pays,
// less the fuel. It refuels for the trip and to leave the next port (the bunkering reserve, Q22, means there
// is always fuel at a price), and casts off with the planner's "fill it for me". Under way it fixes faults and
// makes the safest choice an event offers, never parting with fuel under way. It stays honest: no back room,
// legal goods only; if customs hold her anyway it reads the paper and pays the fine. It records its commands,
// so any run can be replayed from its seed.

import { driveThrust } from '../sim/upkeep.ts';
import { BASE_PRICE, BUNKER_PRICE_PERCENT, FUEL_UNIT, FUEL_UNITS_PER_TON, RATION_UNIT, STOCK_PER_TON, type Burn } from '../content/economy.ts';
import { GOODS, type Good } from '../content/goods.ts';
import { MORTGAGE } from '../content/terms.ts';
import { daysToPayday } from '../sim/clock.ts';
import { buyPrice, GOOD_INDEX, lawAt, market, sellPrice, worthSelling } from '../sim/market.ts';
import { HOUR, DAY, DAYS_PER_MONTH } from '../content/tuning.ts';
import { MOTION } from '../content/sky.ts';
import { applyCommand, ashore } from '../sim/commands.ts';
import { cargoTons, estimate, holdTakes, mailTons, shipClass, type Estimate } from '../sim/course.ts';
import { mortgageTerms, payingHere, wireFee } from '../sim/debt.ts';
import { choiceRefused, eventById } from '../sim/events.ts';
import { berthsFree, takeRefused } from '../sim/jobs.ts';
import { CAPTAIN, newGame } from '../sim/newGame.ts';
import { fillPlan, fillWatchBill } from '../sim/planner.ts';
import { timeToRun } from '../sim/flight.ts';
import { DISTRESS } from '../content/distress.ts';
import { supplyOffer } from '../sim/port.ts';
import { openSkySetup, presetSetup, type Setup } from '../sim/setup.ts';
import type { Command, Ending, GameState, Job, Recorded } from '../sim/state.ts';
import { step } from '../sim/step.ts';
import { ownTons, sellRefused } from '../sim/trade.ts';
import { answerChit, answerForm, answerLaw, answerReport, troubleshoot } from './trouble.ts';
import { wayPrice } from '../sim/way.ts';
import { lawWaiting } from '../sim/inspection.ts';
import { planOf } from '../sim/plans.ts';
import { fixture } from '../sim/deck.ts';
import { fatigueOf } from '../sim/body.ts';
import { FATIGUE } from '../content/crew.ts';
import { partChoices, partSpot, repairOf, sparesAboard } from '../sim/tasks.ts';
import { cabinetRoom, sparePrice, yardHere, yardQuote } from '../sim/yard.ts';
import { contractOffers, counter, sackRoom } from '../sim/mail.ts';
import { MAIL } from '../content/mail.ts';
import { courseRefused } from '../sim/course.ts';
import { CONDITION_POINT } from '../content/tuning.ts';
import type { PlanBlock } from '../sim/state.ts';
import { TRUST } from '../content/living.ts';
import { contactKindOf, contactOf, peopleHere } from '../sim/trust.ts';
import { outing, wrecksKnown, yields } from '../sim/salvage.ts';
import { MEDICAL, SPARE_PRICE } from '../content/upkeep.ts';
import { hiddenTons, stowRefused } from '../sim/papers.ts';
import type { ContactKind } from '../content/living.ts';
import type { OwnClass } from '../content/ships/classes.ts';
import { yardHabits, yardReport, type YardLog } from './botYard.ts';

/** M5a: the kinds of contact a careful hauler sits down with: those with honest work. */
const HONEST: readonly ContactKind[] = ['broker', 'clerk', 'captain', 'quartermaster', 'preacher', 'doctor', 'shipwright'];

/** Bot v4 (tuning of the bot, not the game): spares kept in the racks; yard work under these points; cash kept over a yard bill. */
const SPARES_KEPT = 4;
/** Packs of medical stores every bot keeps in the cabinet when the money allows (SPEC 8.7, 11.5). */
const MEDICAL_KEPT = 4;
const OVERHAUL_UNDER = 65;
const BRING_UP_UNDER = 45;
const YARD_SPARE = 3000;
/** What she can't do without: making way, and coming in (SPEC 8.3). */
const MAKES_WAY = ['drive', 'reactor', 'power', 'cooling', 'fuel', 'heatShield', 'landingGear', 'liftEngines', 'dockingCollar', 'lifeSupport'];
/** Bot v4 in port: up to this many 4 h maintenance jobs on parts this many points below their ceiling. */
const PORT_JOBS = 2;
const MAINTAIN_GAP = 15;

export interface BotRun {
  seed: string;
  state: GameState;
  recorded: Recorded[];
  /** Cash at the start of each month. */
  cash: number[];
  /** Principal at the start of each month. */
  owed: number[];
  ended: Ending['kind'] | 'timeUp' | 'stuck';
  days: number;
  /** Days spent in port waiting for work, and days with nowhere to go. */
  idle: number;
  /** Of them, days it waited for a better board while the board had a job she could sign for. */
  passed: number;
  /** M5+ (SPEC 7.6): sacks of mail taken, and mail contracts signed. */
  sacks: number;
  signed: number;
  /** Her class when the run began: the one asked for, or a Dray where no lender held one (the form's fallback). */
  flew: OwnClass;
  /** What the yard habits did (src/tools/botYard.ts). */
  yard: YardLog;
}

export interface BotOptions {
  /** Stop after this many game days. */
  maxDays?: number;
  /** Keep this much cash back when paying down the principal. */
  reserve?: number;
  /** Bot v3: hands to keep signed on (0 is v2, alone), and on what terms. */
  crew?: number;
  terms?: 'wage' | 'share';
  /** Bot v4: keep the ship (maintenance, spares, yards). */
  upkeep?: boolean;
  /** The smuggler (SPEC 17.7, M5a): runs a fence's loads, stowed in a compartment and left off the declaration. */
  smuggle?: boolean;
  /** Open Sky (SPEC 4.4, M5b): the mode's preset; no win, no repossession. */
  openSky?: boolean;
  /** The class asked for on the form (SPEC 4.5, 8.9.1); a Dray where no lender holds one. */
  shipClass?: OwnClass;
  /** The keeper's habits at a yard (src/tools/botYard.ts), each asked for, never the default. */
  tradeUp?: boolean;
  tradeDown?: boolean;
  sellUp?: boolean;
  refit?: boolean;
}

/** What a habit did on a pass of the port loop: a port to make for (-1 none), and whether it issued anything. */
export interface HabitStep {
  goal: number;
  acted: boolean;
}

/** The bot's own hands, lent to a habit in port (src/tools/botYard.ts). */
export interface BotCtx {
  s: GameState;
  o: BotOptions;
  /** Apply and record a command; true if taken. */
  issue(cmd: Command): boolean;
  /** Step until `done`, answering events, forms, the law, and alerts on the way; false if it took too long. */
  until(done: () => boolean, maxTicks?: number): boolean;
  goAshore(): boolean;
  /** Cash she must keep before she is next in port, `days` from now. */
  keep(days: number): number;
  /** What the keeper keeps back before it pays extra. */
  reserve: number;
  /** Hands she keeps signed on. */
  want: number;
  /** Days at cruise from where she lies; Infinity if there is no way. */
  tripDays(to: number): number;
  /** The game day. */
  day(): number;
}

const BURNS: Burn[] = ['cruise', 'economy'];
/** Fuel units kept for leaving the next port, and what they might cost there (the reserve's price). */
const LEAVE_MARGIN = 40;
const BUNKER_UNIT_PRICE = Math.ceil((BASE_PRICE.fuel * BUNKER_PRICE_PERCENT) / (100 * FUEL_UNITS_PER_TON)) + 1;
/** A load of its own is bought where the remembered sale is this many times the buy (the spread, the fall). */
const TRADE_MARGIN = 1.15;
/** Tons of one good at most; a hold that takes only a few goods (a Tun's casks), her hold's share for each. */
const TRADE_MOST = 15;
/** A trip under this many marks a day: wait a day for a better board. */
const WORTH_A_DAY = 60;
/** Fuel units left unplanned in a full tank, and the time a stop to bunker on the way costs, days. */
const TANK_SPARE = 5;
const STOPOVER_DAYS = 0.3;
/** A call for help is answered if standing to her costs no more than this many hours. */
const BOT_STANDS_TO = 6;

/** `from`: a seed (on the preset form) or a whole form. */
export function playBot(from: string | Setup, o: BotOptions = {}): BotRun {
  // The smuggler starts as an ex-smuggler (SPEC 11.4): a compartment, and a fence for a first contact.
  // A class asked for is put on the form as a player puts it (the lender offers a Dray where it holds none).
  const form = typeof from === 'string' ? (o.openSky ? openSkySetup(from) : presetSetup(from)) : from;
  const base = o.shipClass ? { ...form, applicant: { ...form.applicant, shipClass: o.shipClass } } : form;
  const s = newGame(o.smuggle ? { ...base, applicant: { ...base.applicant, background: 'exSmuggler' } } : base);
  const flew = s.ship.plan as OwnClass;
  const yard = yardHabits(o);
  const seed = s.seed;
  const recorded: Recorded[] = [];
  const maxDays = o.maxDays ?? 1800;
  const reserve = o.reserve ?? 8000;
  const want = o.crew ?? 0;
  const terms = o.terms ?? 'wage';
  const hands = () => s.people.filter((p) => p.role === 'crew');
  const wages = () => hands().reduce((n, p) => n + (p.crew!.terms === 'wage' ? p.crew!.wage : 0), 0);
  const owedNow = () => hands().reduce((n, p) => n + p.crew!.owed, 0);
  const cash: number[] = [];
  const owed: number[] = [];
  let idle = 0;
  let passed = 0;
  let sacks = 0;
  let signed = 0;
  let month = -1;
  const issue = (cmd: Command): boolean => {
    const ok = applyCommand(s, cmd);
    if (ok) recorded.push({ at: s.tick, cmd });
    return ok;
  };
  const day = () => Math.floor(s.time / DAY);
  const over = () => (s.ending !== null && !s.ending.flyOn) || day() >= maxDays;
  const tick = () => {
    step(s);
    const m = Math.floor(s.time / (DAY * DAYS_PER_MONTH));
    if (m !== month) {
      month = m;
      cash.push(s.money);
      owed.push(s.debt.principal);
    }
  };
  /** Step until `done`, answering faults and events on the way; false if it took too long. */
  const until = (done: () => boolean, maxTicks = 3000000): boolean => {
    const end = s.tick + maxTicks;
    while (!done() && !over()) {
      if (s.tick > end) return false;
      if (s.event) answer();
      else if (s.credit.form) answerForm({ s, issue });
      else if (s.scope.slip >= 0) {
        answerReport({ s, issue, tick });
        if (s.flight && !s.event && s.alerts.length === 0 && s.scope.slip < 0) issue({ c: 'pace', pace: 'lapse' });
      } else if (lawWaiting(s)) {
        if (!answerLaw({ s, issue, tick, smuggler: o.smuggle })) tick();
        else if (s.flight && !lawWaiting(s) && !s.event && s.alerts.length === 0) issue({ c: 'pace', pace: 'lapse' });
      }
      else if (s.flight?.along?.chit) {
        // Alongside a way station (SPEC 10.10): fuel for the rest of the trip, then on with the plan.
        answerChit({ s, issue });
        if (!s.event && s.alerts.length === 0) issue({ c: 'pace', pace: 'lapse' });
      }
      else if (s.alerts.length > 0) fix();
      else if (keepShip && s.flight && s.tick % 60 === 0 && seeToTells()) tick();
      else tick();
    }
    return true;
  };
  const answer = () => {
    const e = eventById(s.event!.id)!;
    // Out at a wreck (M5a): strip her, carefully.
    if (e.id === 'salvage.wreck') {
      issue({ c: 'choose', choice: 0 });
      return;
    }
    // A call for help (SPEC 6.9.10): she stands to a hull that is on her way if her stores will see everyone
    // aboard in with a day over after the hours it costs, and carries on past one that isn't. Alongside: her hands
    // on a drive if the odds are fair, people off a fire if she can feed them; never her own fuel or rations.
    if (e.id.startsWith('distress.')) {
      const can = (label: string) => {
        const i = e.choices.findIndex((c) => c.label === label);
        return i >= 0 && !choiceRefused(s, i) ? i : -1;
      };
      const mouths = s.people.length + s.contracts.filter((j) => j.kind === 'fare').length;
      const fed = (hours: number, more = 0) => Math.floor(s.ship.rations / RATION_UNIT) >= (Math.ceil(((timeToRun(s) ?? 0) + hours * HOUR) / DAY) + 1) * (mouths + more);
      const fixing = can('ev.distress.fix');
      const taking = can('ev.distress.off.take');
      // In a Mule the tow is her work (SPEC 8.9.1): its fee is more than a hand's on the fault, so she takes her in
      // tow first where the stores see everyone in on the tow's hours and the contracts aboard are in by their day.
      const towHours = Number(s.event!.slots.towHours ?? 0);
      const towing = can('ev.distress.tow');
      const tows = towing >= 0 && fed(Math.max(0, towHours - (timeToRun(s) ?? 0) / HOUR)) && s.contracts.every((j) => j.deadline >= s.time + towHours * HOUR) ? towing : -1;
      const picks = e.id === 'distress.call' ? [Number(s.event!.slots.hours) <= BOT_STANDS_TO && fed(Number(s.event!.slots.hours) + DISTRESS.repairHours) ? 0 : 1]
        : [tows, fixing >= 0 && s.event!.odds[fixing]! >= 50 ? fixing : -1, taking >= 0 && fed(0, Number(s.event!.slots.berths ?? 0)) ? taking : -1, towing, can('ev.distress.leave')];
      issue({ c: 'choose', choice: picks.find((i) => i >= 0)! });
      if (s.flight && !s.event && s.alerts.length === 0) issue({ c: 'pace', pace: 'lapse' });
      return;
    }
    // Careful: never part with fuel under way (the tank was filled for the trip).
    const ok = e.choices.map((c, i) => !choiceRefused(s, i) && !(s.flight && c.pass.some((f) => f.k === 'fuel' && f.units < 0)));
    if (!ok.includes(true)) ok.forEach((_, i) => (ok[i] = !choiceRefused(s, i)));
    // Careful: a sure thing if there is one, else the best odds.
    let pick = e.choices.findIndex((c, i) => ok[i] && !c.check);
    let best = -1;
    e.choices.forEach((c, i) => {
      if (ok[i] && c.check && (best < 0 || s.event!.odds[i]! > s.event!.odds[best]!)) best = i;
    });
    if (best >= 0 && s.event!.odds[best]! >= 70) pick = best;
    if (pick < 0) pick = best >= 0 ? best : ok.indexOf(true);
    issue({ c: 'choose', choice: pick });
    if (s.flight && !s.event && s.alerts.length === 0) issue({ c: 'pace', pace: 'lapse' });
  };
  const fix = () => {
    // Nothing to be done (asleep, nothing to fix it with): wait it out a step.
    if (!troubleshoot({ s, issue, tick })) {
      if (s.clock.paused) issue({ c: 'pause', on: false });
      // Nothing to be done: let a minute pass (in lapse if the sim allows it, else a minute of action).
      for (let i = 0; i < 600 && !s.event && s.alerts.length > 0; i++) tick();
      return;
    }
    if (s.flight && !s.event && s.alerts.length === 0) issue({ c: 'pace', pace: 'lapse' });
  };
  const keepShip = !!o.upkeep;
  /** Bot v4 under way: a caught tell seen to before it goes (SPEC 8.4), by the best mechanic aboard, inside work only. */
  const seeToTells = (): boolean => {
    const plan = planOf(s);
    for (const c of s.ship.components) {
      if (!c.tell?.seen || c.fault || s.people.some((q) => repairOf(q.task)?.component === c.id)) continue;
      const spot = partSpot(s, plan, c.id);
      if (!spot || spot.out || !partChoices(s, plan, c.id).some((x) => x.act === 'fixTell' && x.ok)) continue;
      const who = [...s.people].filter((q) => !q.dozing && !repairOf(q.task)).sort((a, b) => b.skills.mechanics - a.skills.mechanics || a.id - b.id)[0];
      if (who && issue({ c: 'repair', who: who.id, component: c.id })) return true;
    }
    return false;
  };
  /** What a part still needs in port: a fault, a caught tell, a jury-rig, or dead with nothing wrong. */
  const needs = (c: GameState['ship']['components'][number]) => !!c.fault || !!c.tell?.seen || c.jury >= 0 || c.condition <= 0;
  /**
   * Fit to fly (every bot): each fault, caught tell, or jury-rig seen to with a spare (or jury-rigged), a dead part
   * maintained back to life; v4 buys spares first and lets a yard do what she can't.
   */
  const fitOut = () => {
    const plan = planOf(s);
    if (keepShip) {
      const g = sparePrice(s, 'used') ? 'used' : 'salvaged';
      const price = sparePrice(s, g);
      while (price && sparesAboard(s) < SPARES_KEPT && s.money - price > keep(2) + 500 && issue({ c: 'spares', grade: g, n: 1 }));
    }
    while (s.ship.medical < MEDICAL_KEPT && cabinetRoom(s) > 0 && s.money - MEDICAL.price > keep(2) + 500 && issue({ c: 'medical', n: 1 }));
    for (const c of s.ship.components) {
      if (!needs(c)) continue;
      // v3 sees in port only to what would keep her from making way or landing; v4 to everything.
      if (!keepShip && !MAKES_WAY.includes(c.id)) continue;
      if (keepShip && yardHere(s)) {
        const q = yardQuote(s, 'repair', c.id);
        if (q && s.money - q.cost > keep(2) && issue({ c: 'yard', job: 'repair', component: c.id })) {
          until(() => s.wait === null);
          continue;
        }
      }
      const chs = partChoices(s, plan, c.id);
      const act = chs.find((x) => (x.act === 'repair' || x.act === 'fixTell' || x.act === 'makeGood') && x.ok) ?? chs.find((x) => x.act === 'jury' && x.ok);
      // Stuck (SPEC 7.3): a part she can't make way or land without, nothing aboard to fix it, and a yard short of cash: an advance.
      const bill = !act && MAKES_WAY.includes(c.id) && yardHere(s) ? yardQuote(s, 'repair', c.id) : null;
      if (bill && bill.cost > s.money && s.setup.terms.credit && issue({ c: 'yard', job: 'repair', component: c.id })) {
        if (s.credit.form) answerForm({ s, issue });
        until(() => s.wait === null);
        goAshore();
        continue;
      }
      if (act) {
        const cmd: Command = { c: 'repair', who: CAPTAIN, component: c.id, ...(act.act === 'jury' ? { jury: true } : {}) };
        if (issue(cmd)) {
          until(() => !s.people[0]!.task || s.people[0]!.task.kind !== 'repair', 200000);
          goAshore();
        }
      }
      if (c.condition <= 0 && chs.some((x) => x.act === 'maintain' && x.ok) && issue({ c: 'maintain', who: CAPTAIN, component: c.id, hours: 8 })) {
        until(() => s.wait === null);
        goAshore();
      }
    }
    if (!keepShip) return;
    // In port, from the gantry or the ground: the parts worked from outside, which can't be maintained under way.
    let jobs = 0;
    for (const c of [...s.ship.components].sort((a, b) => b.ceiling - b.condition - (a.ceiling - a.condition))) {
      if (jobs >= PORT_JOBS || c.ceiling - c.condition < MAINTAIN_GAP * CONDITION_POINT || c.id === 'hull') continue;
      if (!partChoices(s, plan, c.id).some((x) => x.act === 'maintain' && x.ok)) continue;
      if (issue({ c: 'maintain', who: CAPTAIN, component: c.id, hours: 4 })) {
        jobs++;
        until(() => s.wait === null);
        goAshore();
      }
    }
    if (!yardHere(s)) return;
    // The yard: a rough part brought up; a part whose ceiling has fallen overhauled, when there's money to spare.
    for (const c of s.ship.components) {
      const pts = Math.floor(c.condition / CONDITION_POINT);
      const ceil = Math.floor(c.ceiling / CONDITION_POINT);
      const job = ceil < OVERHAUL_UNDER ? 'overhaul' : pts < BRING_UP_UNDER ? 'bringUp' : null;
      const q = job ? yardQuote(s, job, c.id) : null;
      if (job && q && s.money - q.cost > keep(3) + YARD_SPARE && issue({ c: 'yard', job, component: c.id })) {
        until(() => s.wait === null);
        goAshore();
      }
    }
  };
  /** Bot v4's watch bill: the sensors' hours (and, alone, a few of the helm's) given to maintenance. */
  const withUpkeep = (blocks: PlanBlock[], alone: boolean): PlanBlock[] => {
    if (!keepShip) return blocks;
    const out: PlanBlock[] = [];
    for (const b of blocks) {
      if (b.act === 'sensors') out.push({ ...b, act: 'maintain' });
      else if (alone && b.act === 'helm' && b.hours >= 6) {
        out.push({ act: 'maintain', hours: 2 }, { ...b, hours: b.hours - 2 });
      } else out.push(b);
    }
    return out;
  };
  /** The captain herself at a lock. */
  const atLock = () => {
    const t = s.people[0]!.task;
    return t?.kind === 'man' && t.doing && fixture(planOf(s), t.station)?.kind === 'lock';
  };
  /** The first cargo is hers to hand over here: the captain's at the lock, not a hand's (SPEC 4.5.1). */
  const handing = () => !!s.first && !s.first.handed && s.ship.docked === s.first.job.to;
  const goAshore = () => {
    // An event at the berth (it ends a wait, with her still at a job outside) wants its answer before she can move.
    if (s.event || s.credit.form) until(() => !s.event && !s.credit.form, 20000);
    if (!ashore(s) && (!issue({ c: 'man', who: CAPTAIN, station: 'lock' }) || !until(() => ashore(s), 20000))) return false;
    // A hand whose trade has no station in her plan (no hatch, no cot) stands at the lock: that is ashore for port
    // business, but the first cargo is handed over by the captain, so she goes herself.
    if (handing() && !atLock() && issue({ c: 'man', who: CAPTAIN, station: 'lock' })) until(() => atLock() || !handing(), 20000);
    // A delivery made ashore (the first job, SPEC 4.5.1): its receipt signed into the shoebox.
    while (s.deliveries.length && issue({ c: 'signDelivery' }));
    return true;
  };
  /** Estimates, remembered while the chart stands (the bot's own cache, not the sim's). */
  const memo: Record<string, Estimate | null> = {};
  const est = (from: number, to: number, burn: Burn, tons = cargoTons(s)): Estimate | null => {
    // (The hours between ports change as the sky goes round, SPEC 5.11.1: an estimate is good for the days they stand.)
    // Her plan's key too: her numbers change with a refit or another hull.
    const k = `${s.ship.decksKey}|${from}|${to}|${burn}|${tons}|${s.contracts.filter((j) => j.kind === 'fare').length}|${Math.floor(s.time / (DAY * MOTION.every))}`;
    if (!(k in memo)) memo[k] = estimate(s, from, to, burn, tons);
    return memo[k]!;
  };
  /** The same, calling at the way stations (SPEC 10.10): null if the way has none. */
  const wayEst = (from: number, to: number, burn: Burn, tons = cargoTons(s)): Estimate | null => {
    const k = `w|${s.ship.decksKey}|${from}|${to}|${burn}|${tons}|${s.contracts.filter((j) => j.kind === 'fare').length}|${Math.floor(s.time / (DAY * MOTION.every))}`;
    if (!(k in memo)) memo[k] = estimate(s, from, to, burn, tons, true);
    return memo[k]!.stops > 0 ? memo[k]! : null;
  };
  /** How she can go there on a burn with what is aboard: straight, calling at the way stations, or not at all. */
  const goes = (to: number, burn: Burn): 'straight' | 'calling' | null => {
    const aboard = Math.floor(s.ship.fuel / FUEL_UNIT);
    const e = est(s.ship.docked!, to, burn);
    if (e && e.fuel <= aboard) return 'straight';
    const w = wayEst(s.ship.docked!, to, burn);
    return w && w.stretches[0]! <= aboard && Math.max(...w.stretches) <= shipClass(s).tank ? 'calling' : null;
  };
  const tripDays = (to: number, burn: Burn) => {
    const e = est(s.ship.docked!, to, burn);
    return e ? e.totalDs / DAY : Infinity;
  };
  const fuelFor = (to: number, burn: Burn) => goes(to, burn) !== null;
  /** The burn to go on: cruise if the fuel will do, else economy, else none. */
  const burnFor = (to: number): Burn | null => {
    for (const b of BURNS) if (goes(to, b)) return b;
    return null;
  };
  /** The fuel price here a unit (the market's, or the bunkering reserve's, Q22). */
  const fuelPrice = () => supplyOffer(s, 'fuel')?.price ?? BUNKER_UNIT_PRICE;
  const tankUse = () => shipClass(s).tank - TANK_SPARE;
  /**
   * How to get there with `tons` aboard on a burn (Q21: refuel on the way): straight there if a tank will do,
   * else (only when `via`) by a stop to bunker at the port on the way that makes it quickest. Null if neither.
   */
  const legs = (to: number, tons: number, via: boolean, burn: Burn): { next: number; days: number; fuel: number; first?: number } | null => {
    const here = s.ship.docked!;
    const e = est(here, to, burn, tons);
    if (!e) return null;
    if (e.fuel <= tankUse()) return { next: to, days: e.totalDs / DAY, fuel: e.fuel };
    // By the way stations (SPEC 10.10): three hours each and dear fuel, but no port out of her way.
    const w = wayEst(here, to, burn, tons);
    if (w && Math.max(...w.stretches) <= tankUse()) return { next: to, days: w.totalDs / DAY, fuel: w.fuel, first: w.stretches[0]! };
    if (!via) return null;
    let best: { next: number; days: number; fuel: number } | null = null;
    for (const p of s.sector.ports) {
      if (p.place === here || p.place === to) continue;
      const a = est(here, p.place, burn, tons);
      const b2 = a && a.fuel <= tankUse() ? est(p.place, to, burn, tons) : null;
      if (!a || !b2 || b2.fuel > tankUse()) continue;
      const days = (a.totalDs + b2.totalDs) / DAY + STOPOVER_DAYS;
      if (!best || days < best.days) best = { next: p.place, days, fuel: a.fuel + b2.fuel };
    }
    return best;
  };
  // (A Tun's casks take only fuel and ice: a haul of anything else is refused, *tanks only*.)
  const fits = (j: Job, tons: number, berths: number) => (j.kind !== 'haul' || (tons + j.tons <= shipClass(s).hold && (!j.good || holdTakes(s, j.good)))) && (j.kind !== 'fare' || berths > 0);
  /** Tons the compartments can still take, less a fence's loads aboard and not yet stowed. */
  const hideRoom = (): number => {
    const room = s.ship.compartments.reduce((n, c, i) => n + c.tons - hiddenTons(s, i), 0);
    const waiting = s.ship.cargo.filter((l) => l.hidden === undefined && s.contracts.some((j) => j.id === l.job && j.smuggle)).reduce((n, l) => n + l.tons, 0);
    return room - waiting;
  };
  /** The jobs on the board to one port that fit together, best pay first, and make the deadline on this burn. */
  const jobsTo = (to: number, burn: Burn): { jobs: Job[]; tons: number } => {
    let tons = cargoTons(s);
    let berths = berthsFree(s);
    let hide = hideRoom();
    const jobs: Job[] = [];
    for (const j of [...s.board].sort((a, b) => b.pay - a.pay || a.id - b.id)) {
      if (j.to !== to || !fits(j, tons, berths)) continue;
      // M5a: a contact's work, if it is honest (the smuggler runs a fence's loads too); never a bad idea.
      if (j.idea || (j.smuggle && !o.smuggle)) continue;
      // A fence's load only if all of it goes behind the panels: what doesn't is declared, banned where it goes.
      if (j.smuggle && j.kind === 'haul' && j.tons > hide) continue;
      const l = legs(to, tons + (j.kind === 'haul' ? j.tons : 0), true, burn);
      if (!l || l.days * DAY + s.time > j.deadline) continue;
      jobs.push(j);
      if (j.smuggle && j.kind === 'haul') hide -= j.tons;
      if (j.kind === 'haul') tons += j.tons;
      if (j.kind === 'fare') berths--;
    }
    return { jobs, tons };
  };
  /** Cash she must keep: the bill if it falls due before she is back in port, fuel to leave the next port, a floor. */
  const keep = (days: number) => {
    const billSoon = s.debt.due > 0 || (daysToPayday(s.time) || DAYS_PER_MONTH) <= days + 1 ? Math.max(s.debt.due, mortgageTerms(s).minimum) : 0;
    return billSoon + LEAVE_MARGIN * BUNKER_UNIT_PRICE + 500 + owedNow() + (daysToPayday(s.time) <= days + 1 ? wages() : 0);
  };
  /**
   * Bot v3: sign on hands at the hall while short, the best value first: piloting and mechanics (the watch bill's
   * helm and engine board) for what they ask. Then pay any packets due, at the mess table.
   */
  const signOn = () => {
    while (hands().length < want && s.hall.length) {
      const have = hands();
      const needPilot = !have.some((p) => p.skills.piloting >= 2);
      const value = (h: (typeof s.hall)[number]) =>
        ((needPilot ? h.skills.piloting : h.skills.mechanics) * 3 + h.skills.piloting + h.skills.mechanics) * 1000 / Math.max(1, terms === 'wage' ? h.wage : h.share * 100);
      const h = [...s.hall].sort((a, b) => value(b) - value(a) || a.id - b.id)[0]!;
      if (terms === 'wage' && h.wage * 2 > s.money) break;
      if (!issue({ c: 'hire', hand: h.id, terms })) break;
    }
  };
  const payPackets = () => {
    if (owedNow() <= 0 || owedNow() > s.money - 200) return;
    if (!issue({ c: 'man', who: CAPTAIN, station: 'table' })) return;
    until(() => s.people[0]!.task?.kind === 'man' && s.people[0]!.task.doing === true, 20000);
    issue({ c: 'payCrew', who: -1 });
  };
  /**
   * Speculation (SPEC 7.1): legal goods bought here and sold where she is going, on the prices she remembers
   * from there. Ton by ton while the buy here (rising) is under the sale there (assumed to fall 3% a ton),
   * by a margin. Returns the tons per good and the gain expected. A careful hauler: legal at both ends only.
   */
  const tradeFor = (to: number, room: number, cash: number): { buys: { good: Good; tons: number }[]; gain: number } => {
    const here = s.ship.docked!;
    const m = market(s, here);
    const k = s.known.find((x) => x.place === to);
    const buys: { good: Good; tons: number }[] = [];
    let gain = 0;
    if (!m || !k || room <= 0) return { buys, gain };
    const offers: { g: number; per: number }[] = [];
    GOODS.forEach((g, i) => {
      // Fuel and rations are bought for the tank and the stores, not traded; but a Tun's casks are for fuel (bought as
      // cargo, `buy`, never into her tank), and nothing her hold doesn't take is a load of her own.
      if (!holdTakes(s, g) || ((g === 'fuel' || g === 'rations') && !shipClass(s).carries?.includes(g))) return;
      if (lawAt(s, here, g) !== 'legal' || lawAt(s, to, g) !== 'legal') return;
      const buy = buyPrice(s, m, i);
      const sell = k.sell[i]!;
      if (buy && sell > buy * TRADE_MARGIN) offers.push({ g: i, per: sell - buy });
    });
    offers.sort((a, b) => b.per - a.per || a.g - b.g);
    const only = shipClass(s).carries;
    const most = only ? Math.floor(shipClass(s).hold / only.length) : TRADE_MOST;
    for (const o of offers) {
      const was = m.stock[o.g]!;
      let tons = 0;
      let sell = k.sell[o.g]!;
      while (room > 0 && tons < most) {
        const buy = buyPrice(s, m, o.g);
        if (!buy || sell <= buy * TRADE_MARGIN || buy > cash) break;
        gain += sell - buy;
        cash -= buy;
        tons++;
        room--;
        m.stock[o.g]! -= STOCK_PER_TON;
        sell = Math.floor((sell * 97) / 100);
      }
      m.stock[o.g] = was;
      if (tons > 0) buys.push({ good: GOODS[o.g]!, tons });
    }
    return { buys, gain };
  };
  /**
   * The mail for a port (SPEC 7.6, M5+): the post office here's sacks for it, as many as the hold's room past
   * `tons` takes, if they would get there by their deadline on `days`; and what they pay.
   */
  const mailTo = (to: number, tons: number, days: number): { n: number; pay: number } => {
    const r = counter(s).find((x) => x.to === to);
    if (!r || days * 24 > r.days * 24 * (MAIL.deadlinePercent / 100) + MAIL.slackDays * 24) return { n: 0, pay: 0 };
    const n = Math.min(r.hand, Math.max(0, (shipClass(s).hold - tons) * MAIL.perTon), sackRoom(s));
    return { n, pay: n * r.perSack };
  };
  /** v4 (M5+): a mail contract's retainer, shared over the runs a month takes, for a way between here and `to` not yet carried. */
  const contractBonus = (to: number): number => {
    if (!keepShip) return 0;
    const here = s.ship.docked!;
    const c = s.mailContracts.find((x) => (x.from === here && x.to === to && !x.out) || (x.to === here && x.from === to && !x.back));
    return c ? Math.floor(c.retainer / 2) : 0;
  };
  interface Trip {
    to: number;
    next: number;
    burn: Burn;
    /** Sacks of mail for `to` (SPEC 7.6). */
    mail: number;
    jobs: Job[];
    buys: { good: Good; tons: number }[];
    score: number;
  }
  /**
   * A trip to one port: the jobs there, a load of her own if she knows the prices there, less the fuel, a day.
   * On whichever burn pays better: economy when fuel is dear and the deadlines allow.
   */
  const tripTo = (to: number): Trip | null => {
    let best: Trip | null = null;
    for (const burn of BURNS) {
      const { jobs, tons: jobTons } = jobsTo(to, burn);
      const jobPay = jobs.reduce((n, j) => n + j.pay, 0);
      // Only jobs justify a stopover; her own load goes where one tank reaches.
      const first = legs(to, jobTons, jobPay > 0 || to === goal, burn);
      if (!first) continue;
      // The mail for there goes with her (SPEC 7.6, M5+), in the room the jobs leave.
      const m = mailTo(to, jobTons, first.days);
      const tons = jobTons + mailTons(m.n);
      const pay = jobPay + m.pay + contractBonus(to);
      const l = m.n ? legs(to, tons, true, burn) ?? first : first;
      const trade = l.next === to ? tradeFor(to, shipClass(s).hold - tons, s.money - keep(l.days)) : { buys: [], gain: 0 };
      // Only a trip she can fuel: what the first leg needs beyond what is aboard, out of the cash.
      // (Calling at way stations, a tank from here and the rest at their price, in cash.)
      const leg = l.first !== undefined ? Math.min(l.fuel, tankUse()) : l.next === to ? l.fuel : est(s.ship.docked!, l.next, burn, tons)!.fuel;
      const short = Math.max(0, leg - Math.floor(s.ship.fuel / FUEL_UNIT));
      const onWay = l.first !== undefined ? (l.fuel - leg) * wayPrice() : 0;
      if (short * fuelPrice() + onWay > s.money - 100) continue;
      const score = (pay + trade.gain - leg * fuelPrice() - onWay - (l.first !== undefined ? 0 : (l.fuel - leg) * fuelPrice())) / Math.max(0.5, l.days);
      if (!best || score > best.score) best = { to, next: l.next, burn, mail: m.n, jobs, buys: trade.buys, score };
    }
    return best;
  };
  /** The best trip from here that pays: jobs and a load of her own, less fuel, over the days it takes. */
  const bestTrip = (): Trip | null => {
    let best: Trip | null = null;
    for (const p of s.sector.ports) {
      if (p.place === s.ship.docked) continue;
      const t2 = tripTo(p.place);
      if (t2 && t2.score > 0 && (t2.jobs.length || t2.buys.length || t2.mail) && (!best || t2.score > best.score)) best = t2;
    }
    return best;
  };
  /**
   * Pay what is due, but not the cash she needs to work, unless the 1st would come before she is back in port.
   * Then principal above the reserve: at a desk, or by wire once well ahead (a wire costs a fee).
   */
  /**
   * New debt (SPEC 7.3): what each loan wants is paid if it leaves her the cash to work (or a third miss would be
   * default); then cash above the reserve goes to the dearest loan first, before the mortgage's principal.
   */
  const payLoans = () => {
    const how = payingHere(s);
    if (!how) return;
    const fee = (n: number) => (how === 'wire' ? wireFee(n) : 0);
    const working = LEAVE_MARGIN * BUNKER_UNIT_PRICE + 500;
    const open = s.credit.loans.filter((l) => !l.closed).sort((a, b) => b.rateBp - a.rateBp || a.id - b.id);
    for (const l of open) {
      if (l.due <= 0) continue;
      const left = s.money - l.due - fee(l.due);
      if (left >= working || (left >= 0 && l.missed >= 2)) issue({ c: 'payLoan', loan: l.id, amount: l.due });
    }
    for (const l of open) {
      if (l.closed) continue;
      let amount = Math.min(l.owed, s.money - reserve);
      while (amount > 0 && amount + fee(amount) > s.money - reserve) amount -= 50;
      if (amount > 0) issue({ c: 'payLoan', loan: l.id, amount });
    }
  };
  const payMortgage = (nextTripDays: number) => {
    payLoans();
    const how = payingHere(s);
    if (!how || s.debt.principal <= 0) return;
    const fee = (n: number) => (how === 'wire' ? wireFee(n) : 0);
    const working = LEAVE_MARGIN * BUNKER_UNIT_PRICE + 500;
    // On the 1st itself the bill has just come: a month to pay it.
    const toFirst = daysToPayday(s.time) || DAYS_PER_MONTH;
    const lastChance = toFirst <= nextTripDays + 2 || s.debt.missed >= MORTGAGE.repossessAt - 1;
    let amount = Math.max(0, s.money - reserve);
    if (how === 'wire') amount = Math.max(0, s.money - 2 * reserve);
    // Never pay what would strand her (a missed payment costs a fee; no fuel costs the run), unless a third
    // miss would be repossession.
    const leaves = s.money - s.debt.due - fee(s.debt.due);
    if (s.debt.due > 0 && (leaves >= working || (lastChance && (leaves >= 0 && s.debt.missed >= MORTGAGE.repossessAt - 1)))) amount = Math.max(amount, s.debt.due);
    amount = Math.min(amount, s.debt.principal);
    while (amount > 0 && amount + fee(amount) > s.money) amount -= 50;
    if (amount > 0) issue({ c: 'pay', amount });
  };
  const stock = (what: 'fuel' | 'rations', want: number) => {
    const o2 = supplyOffer(s, what);
    if (!o2) return;
    const units = Math.min(want, o2.room, o2.stock, Math.floor((s.money - 200) / Math.max(1, o2.price)));
    if (units > 0) issue({ c: 'supply', what, units });
  };
  /** Sell her own goods: here if it was bought for here, or if it sells at a profit. */
  const sellOwn = () => {
    const m = market(s, s.ship.docked!);
    for (const l of [...s.ship.cargo]) {
      if (l.job >= 0 || !m) continue;
      const tons = ownTons(s, l.good);
      if (tons <= 0 || sellRefused(s, l.good, tons)) continue;
      const got = worthSelling(s, m, GOOD_INDEX[l.good], tons);
      if (s.ship.docked === bound || got >= l.cost * tons) issue({ c: 'sell', good: l.good, tons });
    }
  };
  /**
   * With nothing worth carrying: the nearest port with a board (bigger counts for more), not the one she just
   * left; by a stop to bunker if it is beyond a tank. Where to steer first, and on what burn.
   */
  const somewhere = (): { next: number; to: number; burn: Burn } | null => {
    const here = s.ship.docked!;
    let best: { next: number; to: number; burn: Burn; d: number } | null = null;
    for (const p of s.sector.ports) {
      if (p.place === here || p.place === came || p.size < 2) continue;
      for (const burn of BURNS) {
        const l = legs(p.place, cargoTons(s), true, burn);
        if (!l) continue;
        const d = l.days - p.size * 0.5;
        if (!best || d < best.d) best = { next: l.next, to: p.place, burn, d };
      }
    }
    return best;
  };
  /**
   * M5a (SPEC 7.2): at the bar once a visit: sit with her contacts here whose tables are due (two at most), and
   * meet one new face in a trade with honest work when she knows fewer than three here.
   */
  let satAt = -1;
  const seeContacts = () => {
    if (satAt === s.ship.dockedAt) return;
    satAt = s.ship.dockedAt;
    const here = s.ship.docked!;
    const mine = s.contacts.filter((a) => a.place === here && !a.burned);
    const due = mine.filter((a) => a.offered < 0 || s.time - a.offered >= TRUST.offerEveryDays * DAY).sort((a, b) => b.trust - a.trust || a.note - b.note).slice(0, 2).map((a) => a.note);
    const kinds: readonly ContactKind[] = o.smuggle ? [...HONEST, 'fence'] : HONEST;
    const fresh = mine.length < 3 ? peopleHere(s, here).find((n) => !contactOf(s, n) && kinds.includes(contactKindOf(s.sector.people[n]!.trade)!)) : undefined;
    for (const n of fresh === undefined ? due : [...due, fresh]) {
      if (issue({ c: 'sit', who: n })) until(() => s.wait === null);
      if (s.event) answer();
    }
  };
  /**
   * v4 (SPEC 7.1): out to a wreck she has word of in this system, when what she might strip (half of it, a check
   * may fail) is worth twice the fuel and the days, and the fuel will stand it.
   */
  const salvageHere = () => {
    if (!o.upkeep) return;
    const sys = s.sector.places[s.ship.docked!]!.system;
    const m = market(s, s.ship.docked!);
    for (const w of wrecksKnown(s).filter((x) => x.system === sys)) {
      const out = outing(s, w.ship, w.system);
      const y = yields(s, w.ship);
      const worth = (y.spares * SPARE_PRICE.salvaged + (y.good && m ? y.tons * sellPrice(s, m, GOOD_INDEX[y.good]) : 0)) / 2;
      if (worth < 2 * (out.fuel * fuelPrice() + (out.hours / 24) * WORTH_A_DAY)) continue;
      if (Math.floor(s.ship.fuel / FUEL_UNIT) - out.fuel < LEAVE_MARGIN + 20) continue;
      if (!issue({ c: 'salvage', ship: w.ship, system: w.system })) continue;
      until(() => (s.wait === null && s.salvage.out === null) || s.event !== null);
      while (s.event) answer();
      return;
    }
  };
  /** The smuggler: a fence's load stowed in the compartments before she casts off. */
  const stowLoads = () => {
    if (!o.smuggle) return;
    const plan = planOf(s);
    const loads = s.ship.cargo.filter((x) => x.hidden === undefined && s.contracts.some((j) => j.id === x.job && j.smuggle)).map((l) => ({ good: l.good, tons: l.tons }));
    for (const l of loads) {
      // A load goes behind as many panels as it needs.
      let left = l.tons;
      for (let i = 0; i < s.ship.compartments.length && left > 0; i++) {
        const room = s.ship.compartments[i]!.tons - hiddenTons(s, i);
        const tons = Math.min(room, left);
        if (tons <= 0 || stowRefused(s, plan, l.good, tons, i)) continue;
        if (!issue({ c: 'stow', who: CAPTAIN, good: l.good, tons, into: i })) continue;
        until(() => s.wait === null && s.people[0]!.task?.kind !== 'stow');
        left -= tons;
      }
    }
  };
  /** Where her own load was bought for, and where the jobs aboard go when she has stopped on the way. */
  let bound = -1;
  // The first job goes first (SPEC 4.5): its port is where she is bound from the start.
  let goal = s.first && !s.first.handed ? s.first.job.to : -1;
  /** The port she last left, so a deadhead in search of work doesn't go straight back. */
  let came = -1;
  /** The goal the yard habits last set (it is theirs while `goal` is still it), or -1. */
  let yardGoal = -1;
  const ctx: BotCtx = { s, o, issue, until, goAshore, keep, reserve, want, tripDays: (to) => tripDays(to, 'cruise'), day };

  issue({ c: 'speed', speed: 2 });
  let refusedTries = 0;
  let waited = 0;
  let stuck = false;
  /** The call (its docking time) she has already slept off her watch at. */
  let rested = -1;
  while (!over()) {
    if (s.event) {
      answer();
      continue;
    }
    if (s.credit.form) {
      answerForm({ s, issue });
      continue;
    }
    // The law at the berth (SPEC 13.4): declare, let them aboard, read the notice, answer the collectors.
    if (lawWaiting(s)) {
      if (!answerLaw({ s, issue, tick, smuggler: o.smuggle })) tick();
      continue;
    }
    if (s.alerts.length > 0) {
      fix();
      continue;
    }
    if (s.flight) {
      until(() => s.flight === null);
      continue;
    }
    // In port. Coming in woke her (SPEC 10.6): a captain worn out sleeps it off before anything, once a call.
    const tired = fatigueOf(s.people[0]!);
    if (s.ship.docked !== null && rested !== s.ship.dockedAt && tired >= FATIGUE.exhausted && !s.event && !lawWaiting(s)) {
      rested = s.ship.dockedAt;
      if (issue({ c: 'wait', hours: Math.max(1, Math.ceil((tired - 55) / 8)) })) {
        until(() => s.wait === null);
        continue;
      }
    }
    // A captain who is down (hurt, or asleep on their feet) rests up first (SPEC 8.8, 10.6).
    if (!goAshore()) {
      if (s.people[0]!.dozing && s.ship.docked !== null && issue({ c: 'wait', hours: 24 })) {
        until(() => s.wait === null);
        continue;
      }
      stuck = true;
      break;
    }
    if (s.ship.docked === goal) goal = -1;
    // The first job's slip asks for the board to be read once the cargo is signed for (a no-op otherwise).
    issue({ c: 'readBoard' });
    if (want > 0) {
      payPackets();
      if (!goAshore()) {
        stuck = true;
        break;
      }
      signOn();
    }
    sellOwn();
    fitOut();
    if (!goAshore()) {
      stuck = true;
      break;
    }
    seeContacts();
    salvageHere();
    if (!goAshore()) {
      stuck = true;
      break;
    }
    // Held for a fine: pay it, or wait for the cash (there is none coming in, so this is the end of her).
    if (s.law.held >= 0 && !issue({ c: 'payFines' })) {
      idle++;
      issue({ c: 'wait', hours: 24 });
      until(() => s.wait === null);
      continue;
    }
    payMortgage(0);
    // Impounded for the lien (SPEC 7.3): what is due, if the cash runs to it (else the next 1st decides).
    if (s.law.impounded >= 0 && s.debt.due > 0) {
      const how = payingHere(s);
      const amount = Math.min(s.debt.due, s.debt.principal);
      if (how && amount + (how === 'wire' ? wireFee(amount) : 0) <= s.money) issue({ c: 'pay', amount });
    }
    // The yard habits (src/tools/botYard.ts): what they did starts the pass again; where they want to go steers her,
    // unless the first job's port or a stop on the way already does.
    const habit = yard.inPort(ctx);
    if (habit.acted) continue;
    if (habit.goal >= 0 && (goal < 0 || goal === yardGoal)) goal = yardGoal = habit.goal;
    else if (habit.goal < 0 && yardGoal >= 0 && goal === yardGoal) goal = yardGoal = -1;
    // Stopped on the way: carry on to where the jobs aboard go (and take what else goes there).
    const trip = goal >= 0 ? tripTo(goal) : bestTrip();
    if (goal < 0 && (!trip || trip.score < WORTH_A_DAY) && waited < 1) {
      waited++;
      idle++;
      if (s.board.some((j) => !j.idea && (!j.smuggle || o.smuggle) && !takeRefused(s, j.id))) passed++;
      issue({ c: 'wait', hours: 24 });
      until(() => s.wait === null);
      continue;
    }
    const away = trip ? null : somewhere();
    let to = trip ? trip.next : away ? away.next : null;
    if (trip) {
      for (const j of trip.jobs) issue({ c: 'take', job: j.id });
      // The mail for there (SPEC 7.6); v4 signs the postmaster's run when it is where she is going.
      if (trip.mail && issue({ c: 'mail', to: trip.to, n: Math.min(trip.mail, sackRoom(s)) })) sacks += s.ship.mail[s.ship.mail.length - 1]!.n;
      // (Not in a hull that takes no sacks: a Tun's casks; the postmaster offers her one all the same.)
      if (keepShip && !s.mailContracts.length && holdTakes(s, 'mail') && contractOffers(s).some((x) => x.to === trip.to) && issue({ c: 'mailContract', to: trip.to })) signed++;
      for (const b2 of trip.buys) issue({ c: 'buy', good: b2.good, tons: b2.tons });
      stowLoads();
      if (!goAshore()) {
        stuck = true;
        break;
      }
      if (trip.buys.length) bound = trip.to;
      goal = trip.next !== trip.to ? trip.to : -1;
      yardGoal = -1;
    } else if (away) {
      goal = away.next !== away.to ? away.to : -1;
      yardGoal = -1;
    }
    const plannedBurn = trip?.burn ?? away?.burn ?? 'cruise';
    if (to !== null) payMortgage(tripDays(to, 'cruise'));
    // Refuel on the way (Q21): enough for this leg and to leave the next port; a full tank when cash allows.
    // (A way that needs the way stations: all the tank holds from here, where it is cheaper.)
    const e = to === null ? null : (est(s.ship.docked!, to, plannedBurn)?.fuel ?? Infinity) > tankUse() ? wayEst(s.ship.docked!, to, plannedBurn) ?? est(s.ship.docked!, to, plannedBurn) : est(s.ship.docked!, to, plannedBurn);
    const aboard = Math.floor(s.ship.fuel / FUEL_UNIT);
    const spare = to === null ? 0 : s.money - keep(tripDays(to, 'cruise'));
    stock('fuel', spare > 4000 ? 999 : Math.max(0, (e?.fuel ?? 0) + LEAVE_MARGIN - aboard));
    // Rations for everyone aboard (out of them, hunger harms them since M3, SPEC 8.7).
    const need = to === null ? 10 : Math.ceil(tripDays(to, 'economy') * (s.people.length + s.contracts.filter((j) => j.kind === 'fare').length)) + 5;
    if (Math.floor(s.ship.rations / RATION_UNIT) < need) stock('rations', need - Math.floor(s.ship.rations / RATION_UNIT));
    let burn = to === null ? null : fuelFor(to, plannedBurn) ? plannedBurn : burnFor(to);
    // Stuck (SPEC 7.3): somewhere to go but not the fuel or the rations to get there, and no cash for them: an advance.
    if (to !== null && (burn === null || Math.floor(s.ship.rations / RATION_UNIT) < need) && s.setup.terms.credit) {
      // Only what the cash can't buy (what it can, `stock` has bought), so a run that never borrows plays as before.
      const onCredit = (what: 'fuel' | 'rations', want: number) => {
        const o2 = supplyOffer(s, what);
        const units = o2 ? Math.min(want, o2.room, o2.stock) : 0;
        if (o2 && units > 0 && units * o2.price > s.money && issue({ c: 'supply', what, units }) && s.credit.form) answerForm({ s, issue });
      };
      if (burn === null) onCredit('fuel', Math.max(0, (e?.fuel ?? 0) + LEAVE_MARGIN - Math.floor(s.ship.fuel / FUEL_UNIT)));
      onCredit('rations', need - Math.floor(s.ship.rations / RATION_UNIT));
      burn = fuelFor(to, plannedBurn) ? plannedBurn : burnFor(to);
    }
    if (to === null || burn === null) {
      // Nowhere to go on what is aboard, and no cash for more: wait (the lender may not).
      to = null;
      idle++;
      waited++;
      issue({ c: 'wait', hours: 24 });
      until(() => s.wait === null);
      continue;
    }
    waited = 0;
    came = s.ship.docked!;
    // She makes no way as she is (a drive, reactor, or power fault she couldn't see to): casting off is a tow back.
    // Wait a day for the cash or the yard (the lender may not wait as long).
    if (driveThrust(s) <= 0) {
      idle++;
      until(() => !s.event && !s.credit.form && !lawWaiting(s) && s.scope.slip < 0, 20000);
      issue({ c: 'wait', hours: 24 });
      until(() => s.wait === null);
      continue;
    }
    const calling = goes(to, burn) === 'calling';
    issue(calling ? { c: 'plot', to, burn, stops: true } : { c: 'plot', to, burn });
    if (!issue({ c: 'depart', who: CAPTAIN, to, burn, stops: calling })) {
      // A course refused for her state (a part she can't land without, the yard still at her): wait a day and see to it.
      // Impounded for a lien, the lender decides at the next 1st: wait (it isn't being stuck).
      if (courseRefused(s, to, burn, calling) && (courseRefused(s, to, burn, calling) === 'why.impounded' || refusedTries++ < 30)) {
        idle++;
        // Something at the berth wants her answer first (an event, a form, the law): a wait is refused until it has it.
        until(() => !s.event && !s.credit.form && !lawWaiting(s) && s.scope.slip < 0, 20000);
        issue({ c: 'wait', hours: 24 });
        until(() => s.wait === null);
        continue;
      }
      stuck = true;
      break;
    }
    refusedTries = 0;
    until(() => s.flight !== null, 50000);
    const f = s.flight as GameState['flight'];
    // The trip on the autopilot, with a margin: a plan that runs out leaves the captain awake at the helm.
    const hours = f ? Math.ceil(((timeToRun(s) ?? DAY) * 115) / 100 / HOUR) + 6 : 0;
    if (hands().length) {
      const rows = fillWatchBill(s, Math.max(1, hours));
      issue({ c: 'plan', blocks: withUpkeep(rows[0]!.blocks, false), rows: rows.slice(1).map((r) => ({ who: r.who, blocks: withUpkeep(r.blocks, false) })) });
    } else issue({ c: 'plan', blocks: withUpkeep(fillPlan(Math.max(1, hours)), true) });
    issue({ c: 'pace', pace: 'lapse' });
  }
  const ended = s.ending ? s.ending.kind : stuck ? 'stuck' : 'timeUp';
  return { seed, state: s, recorded, cash, owed, ended, days: day(), idle, passed, sacks, signed, flew, yard: yard.log };
}

function money(n: number): string {
  return Math.round(n).toLocaleString('en-GB');
}

function median(xs: number[]): number {
  if (!xs.length) return 0;
  const a = [...xs].sort((x, y) => x - y);
  return a[Math.floor(a.length / 2)]!;
}

/** The report (SPEC 17.7): how runs ended, days to clear or to repossession, cash over time, trips, earnings. */
export function botReport(all: BotRun[], o: BotOptions = {}): string {
  const out: string[] = [];
  // A class asked for: the runs that got a Dray instead are counted out, and the rest is over those that flew her.
  const cls = o.shipClass;
  const runs = cls ? all.filter((r) => r.flew === cls) : all;
  if (cls) {
    const dray = all.filter((r) => r.flew !== cls);
    out.push(`Class asked for: ${cls}; of ${all.length} seeds, ${runs.length} flew her${dray.length ? `; ${dray.length} got a Dray, no lender holding a ${cls}: ${dray.map((r) => r.seed).join(', ')}` : ''}.`);
    out.push(runs.length ? `Everything below is over the ${runs.length} that flew her.` : 'No seed flew her: nothing more to report.');
    if (!runs.length) return out.join('\n') + '\n';
  }
  const crew = o.crew ?? 0;
  const v = o.upkeep ? 'v4 (keeps the ship)' : crew ? 'v3' : 'v2';
  if (o.smuggle) out.push('The smuggler (SPEC 17.7, M5a): the ex-smuggler\'s background, a fence\'s loads stowed and left off the declaration.');
  if (o.openSky) out.push(`Open Sky (SPEC 4.4, M5b): half the mortgage at 0.5%, never repossessed, no win; mortgage cleared in ${runs.filter((r) => r.state.debt.principal <= 0).length} of ${runs.length} runs, collectors met in ${runs.filter((r) => r.state.tally.collectors > 0).length}.`);
  const hull = cls ? `in a ${cls}, ` : '';
  out.push(crew ? `Deadhead bot ${v}: careful hauler with ${crew} hand(s) on ${o.terms ?? 'wage'} terms, ${hull}${o.openSky ? 'Open Sky' : 'Free and Clear'} preset, ${runs.length} seeds, up to ${o.maxDays ?? 1800} days each.`
    : `Deadhead bot ${o.upkeep ? v : 'v2'}: careful hauler alone, ${hull}${o.openSky ? 'Open Sky' : 'Free and Clear'} preset, ${runs.length} seeds, up to ${o.maxDays ?? 1800} days each.`);
  const by = (k: BotRun['ended']) => runs.filter((r) => r.ended === k);
  out.push(`Endings: free and clear ${by('free').length}, repossessed ${by('repossessed').length}, sentenced ${by('sentenced').length}, dead ${by('dead').length}, still paying at the end ${by('timeUp').length}, stuck ${by('stuck').length}.`);
  const free = by('free').map((r) => r.days);
  const repo = by('repossessed').map((r) => r.days);
  if (free.length) out.push(`Days to free and clear: median ${median(free)} (${Math.min(...free)}-${Math.max(...free)}), about ${(median(free) / 30).toFixed(1)} months.`);
  if (repo.length) out.push(`Days to repossession: median ${median(repo)} (${Math.min(...repo)}-${Math.max(...repo)}).`);
  out.push(...yardReport(runs, o));
  // Breakdowns (SPEC 8.5-8.7): runs that were ever adrift, and runs lost (repossessed or stuck) with a breakdown
  // behind them (adrift at some time, a part dead at the end, or stuck in port unable to fly).
  const dead = (r: BotRun) => r.state.ship.components.some((c) => c.condition <= 0);
  const lost = runs.filter((r) => (r.ended === 'repossessed' || r.ended === 'stuck') && (r.state.tally.adrift > 0 || dead(r) || r.ended === 'stuck'));
  out.push(`Breakdowns: runs ever adrift ${runs.filter((r) => r.state.tally.adrift > 0).length} of ${runs.length}; runs lost with a breakdown behind them ${lost.length} of ${runs.length} (${Math.round((lost.length * 100) / Math.max(1, runs.length))}%).`);
  // New debt (SPEC 7.3): runs that borrowed, and how they ended.
  const owing = runs.filter((r) => r.state.tally.loans > 0);
  const end = (k: BotRun['ended']) => owing.filter((r) => r.ended === k).length;
  out.push(`New debt: runs that borrowed ${owing.length} of ${runs.length} (loans ${owing.reduce((n, r) => n + r.state.tally.loans, 0)}, ${money(owing.reduce((n, r) => n + r.state.tally.borrowed, 0))} marks); of them free and clear ${end('free')}, repossessed ${end('repossessed')}, stuck ${end('stuck')}, still paying ${end('timeUp')}; defaulted on ${owing.filter((r) => r.state.credit.loans.some((l) => l.collect)).length}.`);
  // The law and trouble (M4): runs that met each, and how those ended.
  const met = (name: string, f: (r: BotRun) => number) => {
    const rs = runs.filter((r) => f(r) > 0);
    const ends = (['free', 'repossessed', 'sentenced', 'dead', 'stuck', 'timeUp'] as const).map((k) => `${k} ${rs.filter((r) => r.ended === k).length}`).join(', ');
    return `  ${name}: ${rs.length} of ${runs.length} runs (${rs.reduce((n, r) => n + f(r), 0)} in all); of them ${ends}`;
  };
  out.push('Law and trouble:');
  out.push(met('inspected at a berth', (r) => r.state.tally.inspections));
  out.push(met('arrested', (r) => r.state.tally.arrests));
  out.push(met('impounded for a lien', (r) => r.state.tally.impounds));
  out.push(met('met collectors', (r) => r.state.tally.collectors));
  out.push(met('a death aboard', (r) => r.state.tally.deaths));
  out.push(met('fined', (r) => (r.state.tally.spent.fines > 0 ? 1 : 0)));
  // M4b (SPEC 10.7, 15.1): other ships on the scope, and what came of them.
  out.push(met('contacts on the scope (not ships passing)', (r) => r.state.tally.contacts));
  out.push(met('met a patrol', (r) => r.state.tally.patrols));
  out.push(met('met pirates', (r) => r.state.tally.pirates));
  out.push(met('in a chase', (r) => r.state.tally.chases));
  out.push(met('got away', (r) => r.state.tally.escapes));
  out.push(met('boarded (pirates, collectors, hunters, the law)', (r) => r.state.tally.boarded));
  out.push(met('in a fight', (r) => r.state.tally.fights));
  out.push(met('taken in by the law', (r) => r.state.tally.escorted));
  // M5a (SPEC 7.1, 7.2, 14.2): the sector's people and its talk, and what came of them.
  out.push('A living sector:');
  out.push(met('met contacts (beyond the first)', (r) => r.state.tally.met - 1));
  out.push(met('did a contact\'s job', (r) => r.state.tally.contactJobs));
  out.push(met('ran a smuggled load', (r) => r.state.tally.smuggled));
  out.push(met('saw a bad idea through', (r) => r.state.tally.ideas));
  out.push(met('stripped a wreck', (r) => r.state.tally.salvaged));
  out.push(met('burned a contact', (r) => r.state.contacts.filter((c) => c.burned).length));
  out.push(met('heard a rumour', (r) => r.state.tally.heard));
  const causes: Record<string, number> = {};
  for (const r of runs) for (const d of r.state.deaths) causes[`${d.role} of ${d.cause}`] = (causes[`${d.role} of ${d.cause}`] ?? 0) + 1;
  out.push(`  deaths by cause: ${Object.keys(causes).sort().map((k) => `${k} ${causes[k]}`).join(', ') || 'none'}`);
  const sum = (f: (r: BotRun) => number) => runs.reduce((n, r) => n + f(r), 0);
  const per = (f: (r: BotRun) => number) => money(sum(f) / Math.max(1, runs.length));
  out.push('');
  out.push('Per run, on average:');
  out.push(`  crew: signed on ${per((r) => r.state.tally.hired)}, signed off ${per((r) => r.state.tally.fired)}, quit ${per((r) => r.state.tally.quit)}; aboard at the end ${per((r) => r.state.people.length - 1)}`);
  out.push(`  trouble: contacts ${per((r) => r.state.tally.contacts)} (patrols ${per((r) => r.state.tally.patrols)}, pirates ${per((r) => r.state.tally.pirates)}), chases ${per((r) => r.state.tally.chases)}, boarded ${per((r) => r.state.tally.boarded)}, fights ${per((r) => r.state.tally.fights)} (won ${per((r) => r.state.tally.won)}, lost ${per((r) => r.state.tally.lost)}); paid to pirates ${per((r) => r.state.tally.spent.pirates)}`);
  out.push(`  calls for help: stood by ${per((r) => r.state.tally.stoodBy ?? 0)}, passed by ${per((r) => r.state.tally.passedBy ?? 0)}, lured ${per((r) => r.state.tally.lured ?? 0)}`);
  out.push(`  upkeep: faults ${per((r) => r.state.tally.faults)}, adrift ${per((r) => r.state.tally.adrift)}, tows ${per((r) => r.state.tally.tows)}, fires ${per((r) => r.state.tally.fires)}; spent on upkeep ${per((r) => r.state.tally.spent.upkeep)}; parts dead at the end ${per((r) => r.state.ship.components.filter((c) => c.condition <= 0).length)}`);
  out.push(`  trips ${per((r) => r.state.tally.trips)}, of them deadhead ${per((r) => r.state.tally.deadheads)}; jobs ${per((r) => r.state.tally.jobs)} (late ${per((r) => r.state.tally.late)}, failed ${per((r) => r.state.tally.failed)}); events ${per((r) => r.state.tally.events)}; days idle in port ${per((r) => r.idle)}`);
  // A class asked for (ships item 15): how much of her idling was the bot's own choice, with work she could take.
  if (cls) out.push(`  of the days idle, waiting for a better board with a job on it she could sign for ${per((r) => r.passed)}`);
  // M5+ (SPEC 7.6): the mail.
  out.push(`  way stations: called at in ${runs.filter((r) => (r.state.tally.wayStops ?? 0) > 0).length} of ${runs.length} runs; calls ${per((r) => r.state.tally.wayStops ?? 0)}`);
  out.push(`  mail: carried in ${runs.filter((r) => r.sacks > 0).length} of ${runs.length} runs; sacks ${per((r) => r.sacks)}, earned ${per((r) => r.state.tally.earned.mail)}; runs signed ${per((r) => r.signed)}, ended for want of carrying ${per((r) => r.state.post.filter((l) => l.key === 'letter.contractEnded').length)}; sacks opened ${per((r) => r.state.ship.mail.filter((b) => b.opened).length)}`);
  const e = runs[0]?.state.tally.earned ?? {};
  out.push(`  earned: ${Object.keys(e).map((k) => `${k} ${per((r) => r.state.tally.earned[k as keyof typeof e])}`).join(', ')}`);
  const sp = runs[0]?.state.tally.spent ?? {};
  out.push(`  spent: ${Object.keys(sp).map((k) => `${k} ${per((r) => r.state.tally.spent[k as keyof typeof sp])}`).join(', ')}`);
  const months = Math.max(...runs.map((r) => r.cash.length));
  out.push('');
  out.push('Cash and principal at the 1st of each month (median over runs still going):');
  for (let m = 0; m < months; m += m < 12 ? 1 : 6) {
    const c = runs.filter((r) => r.cash.length > m).map((r) => r.cash[m]!);
    const p = runs.filter((r) => r.owed.length > m).map((r) => r.owed[m]!);
    out.push(`  month ${String(m + 1).padStart(3)}: cash ${money(median(c)).padStart(8)}, owed ${money(median(p)).padStart(8)}  (${c.length} runs)`);
  }
  out.push('');
  out.push('Each run:');
  for (const r of runs) {
    const t = r.state.tally;
    const earned = Object.values(t.earned).reduce((a, b) => a + b, 0);
    out.push(`  ${r.seed.padEnd(10)} ${r.ended.padEnd(11)} day ${String(r.days).padStart(4)}  trips ${String(t.trips).padStart(3)} (deadhead ${t.deadheads})  earned ${money(earned).padStart(8)}  owed ${money(r.state.debt.principal).padStart(7)}  cash ${money(r.state.money).padStart(7)}  missed now ${r.state.debt.missed}  loans ${t.loans}`);
  }
  return out.join('\n') + '\n';
}
