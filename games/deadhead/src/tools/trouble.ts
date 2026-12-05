// Dealing with trouble headless (SPEC 9.5, 17.6, 17.7, 13.4, 11.5): what the tools' careful captain does about an alert,
// through commands as a player would. The scenes' player (play.ts) and the bot (bot.ts) both use it. A fault: a
// repair with the best spare, else a jury-rig, else shut it down and limp. A fire: an extinguisher. Thin air: a
// suit, then the breach, and any vent shut. Adrift is an event (answered by the caller). The application for an
// advance (SPEC 7.3): signed with the cheapest offer, else put away.

import { CAPTAIN } from '../sim/newGame.ts';
import { refusal } from '../sim/orders.ts';
import { getPlan } from '../sim/plans.ts';
import type { Alert, Command, Contact, GameState } from '../sim/state.ts';
import { GOODS } from '../content/goods.ts';
import { doctorRefused, treatRefused } from '../sim/wounds.ts';
import { nearestFire } from '../sim/hazards.ts';
import { nodeAt } from '../sim/deck.ts';
import { partChoices, repairOf } from '../sim/tasks.ts';
import { part } from '../sim/ship.ts';
import { cargoValue, ourSpeed, trouble } from '../sim/contacts.ts';
import { boardRefused } from '../sim/boarding.ts';
import { fightOdds } from '../sim/fights.ts';
import { manned } from '../sim/flight.ts';
import { FUEL_UNIT } from '../content/economy.ts';
import { fuelToRun } from '../sim/course.ts';
import { wayOffer } from '../sim/way.ts';

export interface Hands {
  s: GameState;
  issue(cmd: Command): boolean;
  tick(): void;
  /** The smuggler (SPEC 17.7, M5a): the declaration lists only what is in the open hold. */
  smuggler?: boolean;
}

/** The application for an advance (SPEC 7.3): sign with the lowest rate (the first, on a tie), or put it away if nobody lends. */
export function answerForm(h: Pick<Hands, 's' | 'issue'>): void {
  const f = h.s.credit.form;
  if (!f) return;
  let best = -1;
  f.offers.forEach((o, i) => {
    if (best < 0 || o.rateBp < f.offers[best]!.rateBp) best = i;
  });
  if (best < 0 || !h.issue({ c: 'borrow', offer: best })) h.issue({ c: 'declineLoan' });
}

/**
 * The law's papers (SPEC 13.4-13.6, 7.3.1), as the careful captain answers them: the declaration ticks everything
 * aboard and lets them aboard; the inspectors are waited out; a notice is read; collectors are paid if the cash
 * runs to it, else handed her cargo if she has any, else turned away. True if something was done.
 */
export function answerLaw(h: Hands): boolean {
  const s = h.s;
  if (s.law.notice) return h.issue({ c: 'noted' });
  if (s.fight) return answerFight(h);
  if (s.boarding) return answerBoarding(h);
  const i = s.law.inspection;
  if (i?.stage === 'declare' || i?.stage === 'called') return h.issue({ c: 'declare', goods: GOODS.filter((g) => s.ship.cargo.some((l) => l.good === g && (!h.smuggler || l.hidden === undefined))), answer: 'comply' });
  if (i) {
    wait(h, () => !s.law.inspection, 200000);
    return true;
  }
  // A delivery receipt (SPEC 7.1, 18.6): signed.
  if (s.deliveries.length) return h.issue({ c: 'signDelivery' });
  const c = s.law.collector;
  if (!c) return false;
  if (c.due + c.fee <= s.money) return h.issue({ c: 'collector', answer: 'pay' });
  return h.issue({ c: 'collector', answer: s.ship.cargo.some((l) => l.job < 0) ? 'cargo' : 'refuse' });
}

/** Step until `done` or `max` steps, unpaused. */
function wait(h: Hands, done: () => boolean, max: number): void {
  const t0 = h.s.tick;
  if (h.s.clock.paused) h.issue({ c: 'pause', on: false });
  while (!done() && h.s.tick - t0 < max && !h.s.event) h.tick();
}

/** Deal with the first alert that can be dealt with. True if something was done; false if nothing could be (the caller waits a step). */
export function troubleshoot(h: Hands): boolean {
  for (const a of [...h.s.alerts]) if (h.s.alerts.includes(a) && troubleOne(h, a)) return true;
  return false;
}

/**
 * Someone dying (SPEC 11.5): a doctor if she is in port and can pay, else the best medic aboard who is up treats
 * them, again until it takes or they die.
 */
function treat(h: Hands, who: number): boolean {
  const s = h.s;
  const plan = getPlan(s.ship.plan);
  if (s.ship.docked !== null && !doctorRefused(s, who)) return h.issue({ c: 'doctor', patient: who });
  // A hand who would refuse the order (SPEC 9.4) isn't asked: the refusal is spent and nothing else moves (M5a: found as a loop).
  const medics = s.people.filter((q) => q.id !== who && !treatRefused(s, plan, q.id, who) && !(q.role === 'crew' && refusal(q))).sort((a, b) => b.skills.medicine - a.skills.medicine || a.id - b.id);
  for (const m of medics) {
    if (!h.issue({ c: 'treat', who: m.id, patient: who })) continue;
    const dying = () => s.people.find((q) => q.id === who)?.dying ?? -1;
    wait(h, () => dying() < 0 || s.people.find((q) => q.id === m.id)?.task?.kind !== 'treat', 200000);
    return true;
  }
  return false;
}

function troubleOne(h: Hands, a: Alert): boolean {
  const s = h.s;
  if (a.kind === 'dying') return a.who !== undefined && treat(h, a.who);
  if (a.kind === 'contact') return chase(h);
  const plan = getPlan(s.ship.plan);
  if (a.kind === 'fire') {
    const i = nearestFire(s, plan, s.people[0]!.at);
    if (i < 0 || !h.issue({ c: 'douse', who: CAPTAIN, at: nodeAt(plan, i) })) return false;
    wait(h, () => s.fires.length === 0 || s.people[0]!.task?.kind !== 'douse', 30000);
    return true;
  }
  if (a.kind === 'vacuum') {
    let did = false;
    // A suit first (M4: thin air kills, SPEC 11.5), then the vents, then the breach.
    if (!s.people[0]!.suit && h.issue({ c: 'suit', who: CAPTAIN, on: true })) {
      wait(h, () => s.people[0]!.suit, 20000);
      did = true;
    }
    for (const room of [...s.vents]) did = h.issue({ c: 'vent', who: CAPTAIN, room, open: false }) || did;
    if (did) wait(h, () => s.vents.length === 0, 20000);
    const hull = part(s, 'hull');
    if (hull.fault) {
      if (!s.people[0]!.suit && h.issue({ c: 'suit', who: CAPTAIN, on: true })) wait(h, () => s.people[0]!.suit, 20000);
      if (fix(h, 'hull')) return true;
    }
    wait(h, () => !s.alerts.some((x) => x.kind === 'vacuum'), 3000);
    return did;
  }
  if (a.kind === 'adrift') return false;
  return a.component ? fix(h, a.component) : false;
}

/** A fault on a part: repair, else jury-rig, else limp (from the helm). */
function fix(h: Hands, id: Parameters<typeof part>[1]): boolean {
  const s = h.s;
  const plan = getPlan(s.ship.plan);
  const busy = s.people.some((q) => repairOf(q.task)?.component === id);
  const chs = partChoices(s, plan, id);
  const ok = (act: string) => chs.find((c) => c.act === act && c.ok);
  let started = busy;
  if (!started && ok('repair')) started = h.issue({ c: 'repair', who: CAPTAIN, component: id });
  if (!started && ok('jury')) started = h.issue({ c: 'repair', who: CAPTAIN, component: id, jury: true });
  if (started) {
    wait(h, () => !part(s, id).fault, 200000);
    return true;
  }
  if (ok('limp')) {
    if (!h.issue({ c: 'limp', component: id })) {
      h.issue({ c: 'man', who: CAPTAIN, station: 'helm' });
      wait(h, () => s.people[0]!.task?.kind === 'man' && s.people[0]!.task.doing, 20000);
      if (!h.issue({ c: 'limp', component: id })) return false;
    }
    return true;
  }
  return false;
}

/** Can she outrun them burning hard (SPEC 10.7): her speed at a hard burn against theirs, fuel enough to try. */
function outruns(s: GameState, c: Contact): boolean {
  const f = s.flight;
  if (!f) return false;
  const was = f.burn;
  f.burn = 'hard';
  const hard = ourSpeed(s);
  f.burn = was;
  return hard > c.speed && s.ship.fuel > 40 * FUEL_UNIT;
}

/** The captain to the helm (SPEC 9.3), if they can get there. */
function toHelm(h: Hands): boolean {
  const s = h.s;
  if (manned(s, 'helm')) return true;
  if (!h.issue({ c: 'man', who: CAPTAIN, station: 'helm' })) return false;
  wait(h, () => manned(s, 'helm') || !trouble(s) || !!s.boarding || !!s.law.inspection, 20000);
  return manned(s, 'helm');
}

/**
 * The contact report (SPEC 10.7), as the careful captain answers it: from pirates, collectors, or hunters she
 * can outrun at a hard burn, she runs; else, and from a patrol, she carries on (an honest hold heaves to when hailed).
 */
export function answerReport(h: Hands): boolean {
  const s = h.s;
  const c = trouble(s) ?? s.scope.contacts.find((x) => x.id === s.scope.slip);
  if (!c) return false;
  if (c.kind !== 'patrol' && c.wants !== 'pass' && outruns(s, c) && toHelm(h) && h.issue({ c: 'contact', answer: 'run' })) return true;
  return h.issue({ c: 'contact', answer: 'carryOn' }) || (s.scope.slip < 0);
}

/** The chase (SPEC 10.7): a patrol, collectors, hunters: heave to; pirates: run if she can outrun them, else heave to and deal. */
function chase(h: Hands): boolean {
  const s = h.s;
  const c = trouble(s);
  if (!c) return false;
  if (c.kind === 'pirate' && outruns(s, c)) {
    if (toHelm(h) && (s.flight!.burn === 'hard' || h.issue({ c: 'contact', answer: 'run' }))) {
      wait(h, () => !s.alerts.some((a) => a.kind === 'contact'), 60000);
      return true;
    }
  }
  if (toHelm(h) && h.issue({ c: 'contact', answer: 'heaveTo' })) {
    wait(h, () => !trouble(s) || trouble(s)!.stage === 'alongside' || !!s.boarding || !!s.law.inspection, 60000);
    return true;
  }
  // Nobody can get to the helm: they catch her as she is.
  wait(h, () => !s.alerts.some((a) => a.kind === 'contact'), 6000);
  return true;
}

/**
 * Someone alongside (SPEC 10.7): pirates are paid if the cash runs to it and the hold is worth more, else handed
 * cargo; collectors paid, else cargo, else talked to; hunters and the law, she goes quietly. Fights only when the
 * odds are hers.
 */
function answerBoarding(h: Hands): boolean {
  const s = h.s;
  const b = s.boarding!;
  const ok = (a: 'pay' | 'cargo' | 'bluff' | 'surrender' | 'fight') => !boardRefused(s, a);
  if (b.kind === 'hunter' || b.kind === 'arrest') return h.issue({ c: 'board', answer: 'surrender' });
  if (b.kind === 'pirate' && ok('pay') && (cargoValue(s) >= b.sum || !ok('cargo'))) return h.issue({ c: 'board', answer: 'pay' });
  if (b.kind === 'collector' && ok('pay')) return h.issue({ c: 'board', answer: 'pay' });
  if (ok('cargo')) return h.issue({ c: 'board', answer: 'cargo' });
  if (b.bluffOdds >= 50) return h.issue({ c: 'board', answer: 'bluff' });
  return h.issue({ c: 'board', answer: ok('pay') ? 'pay' : 'fight' });
}

/** A text fight (SPEC 15.1): everyone willing stands; each round, talk when it is likely, press when the odds are ours, else hold. */
function answerFight(h: Hands): boolean {
  const s = h.s;
  const f = s.fight!;
  if (f.stage === 'sides') return h.issue({ c: 'fight', side: f.side });
  if (f.stage === 'over') return h.issue({ c: 'fightOver' });
  const o = fightOdds(s, f);
  const choice = o.talk >= 60 ? 'talk' : o.hit > o.hurt ? 'press' : o.run >= 50 ? 'run' : o.talk >= o.hit ? 'talk' : 'hold';
  return h.issue({ c: 'round', choice });
}

/** Units over the reckoning the careful captain takes at a way station: the reckoning is the autopilot's, on a sound drive. */
const WAY_MARGIN = 8;

/**
 * The keeper's chit at a way station (SPEC 10.10), as the careful captain signs it: what the rest of the trip
 * needs over what is aboard and a margin, as far as the tank and the cash go.
 */
export function answerChit(h: Pick<Hands, 's' | 'issue'>): boolean {
  const o = wayOffer(h.s);
  const need = fuelToRun(h.s);
  if (!o || !need) return false;
  const want = Math.max(0, Math.min(need.rest + WAY_MARGIN, o.tank) - o.aboard);
  return h.issue({ c: 'wayFuel', units: Math.min(want, o.afford) });
}
