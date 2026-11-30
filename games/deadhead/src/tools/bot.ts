// Bot v1 (SPEC 17.7): plays Free and Clear headless through commands, as a careful hauler alone: in port it
// goes ashore, pays the mortgage when it can, takes the best-paying jobs to one destination, fills the tank
// and the stores, and casts off with the planner's own "fill it for me"; under way it fixes faults and makes
// the safest choice an event offers. It records its commands, so any run can be replayed from its seed.

import { FUEL_UNIT, RATION_UNIT, type Burn } from '../content/economy.ts';
import { HOUR, DAY, DAYS_PER_MONTH } from '../content/tuning.ts';
import { applyCommand, ashore } from '../sim/commands.ts';
import { cargoTons, estimate, shipClass } from '../sim/course.ts';
import { payingHere, wireFee } from '../sim/debt.ts';
import { choiceRefused, eventById } from '../sim/events.ts';
import { berthsFree } from '../sim/jobs.ts';
import { CAPTAIN, newGame } from '../sim/newGame.ts';
import { fillPlan } from '../sim/planner.ts';
import { supplyOffer } from '../sim/port.ts';
import type { Command, GameState, Job, Recorded } from '../sim/state.ts';
import { step } from '../sim/step.ts';
import { ownTons, sellRefused } from '../sim/trade.ts';

export interface BotRun {
  seed: string;
  state: GameState;
  recorded: Recorded[];
  /** Cash at the start of each month. */
  cash: number[];
  /** Principal at the start of each month. */
  owed: number[];
  ended: 'free' | 'repossessed' | 'timeUp' | 'stuck';
  days: number;
  /** Days spent in port waiting for work, and days with nowhere to go. */
  idle: number;
}

export interface BotOptions {
  /** Stop after this many game days. */
  maxDays?: number;
  /** Keep this much cash back when paying down the principal. */
  reserve?: number;
}

const BURNS: Burn[] = ['cruise', 'economy'];

export function playBot(seed: string, o: BotOptions = {}): BotRun {
  const s = newGame(seed);
  const recorded: Recorded[] = [];
  const maxDays = o.maxDays ?? 1800;
  const reserve = o.reserve ?? 8000;
  const cash: number[] = [];
  const owed: number[] = [];
  let idle = 0;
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
      else if (s.alerts.length > 0) fix();
      else tick();
    }
    return true;
  };
  const answer = () => {
    const e = eventById(s.event!.id)!;
    const ok = e.choices.map((_, i) => !choiceRefused(s, i));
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
    const a = s.alerts[0]!;
    if (!issue({ c: 'repair', who: CAPTAIN, component: a.component })) {
      // No spares: nothing to be done but wait it out.
      tick();
      return;
    }
    issue({ c: 'pause', on: false });
    const t0 = s.tick;
    while (s.alerts.length > 0 && s.tick - t0 < 200000) tick();
    if (s.flight) issue({ c: 'pace', pace: 'lapse' });
  };
  const goAshore = () => {
    if (ashore(s)) return true;
    if (!issue({ c: 'man', who: CAPTAIN, station: 'lock' })) return false;
    return until(() => ashore(s), 20000);
  };
  const tripDays = (to: number, burn: Burn) => {
    const e = estimate(s, s.ship.docked!, to, burn);
    return e ? e.totalDs / DAY : Infinity;
  };
  /** The burn to go on: cruise if the fuel will do, else economy, else none. */
  const burnFor = (to: number): Burn | null => {
    for (const b of BURNS) {
      const e = estimate(s, s.ship.docked!, to, b);
      if (e && e.fuel <= Math.floor(s.ship.fuel / FUEL_UNIT)) return b;
    }
    return null;
  };
  /** Can she get there on what she'll have aboard, and not be stranded: fuel to spare, or fuel sold there? */
  const canReach = (to: number) => {
    const e = estimate(s, s.ship.docked!, to, 'economy');
    if (!e) return false;
    const offer = supplyOffer(s, 'fuel');
    const aboard = Math.floor(s.ship.fuel / FUEL_UNIT) + Math.min(offer?.room ?? 0, offer?.stock ?? 0);
    if (e.fuel > aboard) return false;
    const known = s.known.find((k) => k.place === to);
    const fuelThere = known ? known.buy[5]! > 0 : (s.sector.ports.find((p) => p.place === to)?.size ?? 0) >= 3;
    return fuelThere || aboard - e.fuel >= 40;
  };
  /** Choose jobs: the best pay a day of trip, and everything else on the board going the same way. */
  const takeJobs = (): number | null => {
    const fits = (j: Job) => (j.kind !== 'haul' || cargoTons(s) + j.tons <= shipClass(s).hold) && (j.kind !== 'fare' || berthsFree(s) > 0);
    const worth = (j: Job) => j.pay / Math.max(0.5, tripDays(j.to, 'cruise'));
    // Owing, or the bill near, with no way to pay here: only jobs to a port where it can be paid.
    const soon = DAYS_PER_MONTH - ((day() % DAYS_PER_MONTH) + 1) < 12;
    const mustPay = (s.debt.due > 0 || soon) && payingHere(s) === null;
    const payable = (to: number) => {
      const p = s.sector.ports.find((x) => x.place === to);
      return !!p && (p.lender >= 0 || p.size >= 3);
    };
    const cands = s.board.filter((j) => fits(j) && canReach(j.to) && tripDays(j.to, 'economy') * DAY + s.time <= j.deadline && (!mustPay || payable(j.to)));
    if (!cands.length) return null;
    cands.sort((a, b) => worth(b) - worth(a) || a.id - b.id);
    const to = cands[0]!.to;
    for (const j of [...s.board].sort((a, b) => b.pay - a.pay || a.id - b.id)) {
      if (j.to === to && fits(j) && tripDays(j.to, 'economy') * DAY + s.time <= j.deadline) issue({ c: 'take', job: j.id });
    }
    return to;
  };
  const payMortgage = () => {
    const how = payingHere(s);
    if (!how || s.debt.principal <= 0) return;
    const fee = (n: number) => (how === 'wire' ? wireFee(n) : 0);
    let amount = Math.min(s.debt.principal, Math.max(s.debt.due, s.money - reserve));
    while (amount > 0 && amount + fee(amount) > s.money) amount -= 50;
    // A wire costs a fee: only wire what is due.
    if (how === 'wire') {
      if (s.debt.due === 0) return;
      amount = Math.min(amount, s.debt.due);
    }
    if (amount > 0) issue({ c: 'pay', amount });
  };
  const stock = (what: 'fuel' | 'rations', want: number) => {
    const o2 = supplyOffer(s, what);
    if (!o2) return;
    const units = Math.min(want, o2.room, o2.stock, Math.floor((s.money - 200) / Math.max(1, o2.price)));
    if (units > 0) issue({ c: 'supply', what, units });
  };
  const sellOwn = () => {
    for (const l of [...s.ship.cargo]) {
      if (l.job >= 0) continue;
      const tons = ownTons(s, l.good);
      if (tons > 0 && !sellRefused(s, l.good, tons)) issue({ c: 'sell', good: l.good, tons });
    }
  };
  /** With nothing to carry: the nearest bigger port (somewhere a wire can be sent, and more on the board). */
  const somewhere = (): number | null => {
    const here = s.ship.docked!;
    const sec = s.sector;
    const owing = s.debt.due > 0 && payingHere(s) === null;
    const cands = sec.ports
      .filter((p) => p.place !== here && canReach(p.place) && p.size >= (owing ? 3 : 2))
      .map((p) => ({ p: p.place, d: tripDays(p.place, 'cruise') - p.size * 0.5 }))
      .sort((a, b) => a.d - b.d || a.p - b.p);
    return cands[0]?.p ?? null;
  };

  issue({ c: 'speed', speed: 2 });
  let waited = 0;
  let stuck = false;
  while (!over()) {
    if (s.event) {
      answer();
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
    // In port.
    if (!goAshore()) {
      stuck = true;
      break;
    }
    payMortgage();
    sellOwn();
    let to = takeJobs();
    if (to === null && waited < 2) {
      waited++;
      idle++;
      issue({ c: 'wait', hours: 24 });
      until(() => s.wait === null);
      continue;
    }
    if (to === null) to = somewhere();
    // Fuel for the trip and a margin; a full tank only when there is cash to spare.
    const trip = to === null ? null : estimate(s, s.ship.docked!, to, 'cruise');
    const aboard = Math.floor(s.ship.fuel / FUEL_UNIT);
    stock('fuel', s.money > 8000 ? 999 : Math.max(0, (trip?.fuel ?? 0) + 40 - aboard));
    const need = to === null ? 10 : Math.ceil(tripDays(to, 'economy') * (1 + s.contracts.filter((j) => j.kind === 'fare').length)) + 5;
    if (Math.floor(s.ship.rations / RATION_UNIT) < need) stock('rations', need - Math.floor(s.ship.rations / RATION_UNIT));
    const burn = to === null ? null : burnFor(to);
    if (to === null || burn === null) {
      // Nowhere to go on what is aboard: wait for fuel to come in, or for the board to change.
      // Broke or dry: wait it out (the lender may not).
      idle++;
      waited++;
      issue({ c: 'wait', hours: 24 });
      until(() => s.wait === null);
      continue;
    }
    waited = 0;
    issue({ c: 'plot', to, burn });
    if (!issue({ c: 'depart', who: CAPTAIN, to, burn })) {
      stuck = true;
      break;
    }
    until(() => s.flight !== null, 50000);
    const f = s.flight as GameState['flight'];
    const e = f ? Math.ceil((f.stageLeft + (f.need - f.done) / 1000000 + 2 * HOUR) / HOUR) : 0;
    issue({ c: 'plan', blocks: fillPlan(Math.max(1, e)) });
    issue({ c: 'pace', pace: 'lapse' });
  }
  const ended = s.ending?.kind === 'free' ? 'free' : s.ending?.kind === 'repossessed' ? 'repossessed' : stuck ? 'stuck' : 'timeUp';
  return { seed, state: s, recorded, cash, owed, ended, days: day(), idle };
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
export function botReport(runs: BotRun[], o: BotOptions = {}): string {
  const out: string[] = [];
  out.push(`Deadhead bot v1: careful hauler alone, Free and Clear preset, ${runs.length} seeds, up to ${o.maxDays ?? 1800} days each.`);
  const by = (k: BotRun['ended']) => runs.filter((r) => r.ended === k);
  out.push(`Endings: free and clear ${by('free').length}, repossessed ${by('repossessed').length}, still paying at the end ${by('timeUp').length}, stuck ${by('stuck').length}.`);
  const free = by('free').map((r) => r.days);
  const repo = by('repossessed').map((r) => r.days);
  if (free.length) out.push(`Days to free and clear: median ${median(free)} (${Math.min(...free)}-${Math.max(...free)}), about ${(median(free) / 30).toFixed(1)} months.`);
  if (repo.length) out.push(`Days to repossession: median ${median(repo)} (${Math.min(...repo)}-${Math.max(...repo)}).`);
  const sum = (f: (r: BotRun) => number) => runs.reduce((n, r) => n + f(r), 0);
  const per = (f: (r: BotRun) => number) => money(sum(f) / Math.max(1, runs.length));
  out.push('');
  out.push('Per run, on average:');
  out.push(`  trips ${per((r) => r.state.tally.trips)}, of them deadhead ${per((r) => r.state.tally.deadheads)}; jobs ${per((r) => r.state.tally.jobs)} (late ${per((r) => r.state.tally.late)}, failed ${per((r) => r.state.tally.failed)}); events ${per((r) => r.state.tally.events)}; days idle in port ${per((r) => r.idle)}`);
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
    out.push(`  ${r.seed.padEnd(10)} ${r.ended.padEnd(11)} day ${String(r.days).padStart(4)}  trips ${String(t.trips).padStart(3)} (deadhead ${t.deadheads})  earned ${money(earned).padStart(8)}  owed ${money(r.state.debt.principal).padStart(7)}  cash ${money(r.state.money).padStart(7)}  missed now ${r.state.debt.missed}`);
  }
  return out.join('\n') + '\n';
}
