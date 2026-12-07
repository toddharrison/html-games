// A player for the tools (SPEC 17.4, 17.6): issues commands as the UI would, records the ones the sim accepts,
// and steps the sim until something is so. The jump-to scenes (tools/scenes.ts) are played with it, so what
// a scene shows is a real run: its seed, its form, and this record replay to the same state.

import type { Burn } from '../content/economy.ts';
import { DAY, DAYS_PER_MONTH, HOUR } from '../content/tuning.ts';
import { applyCommand, ashore } from '../sim/commands.ts';
import { choiceRefused, eventById } from '../sim/events.ts';
import { timeToRun } from '../sim/flight.ts';
import { CAPTAIN } from '../sim/newGame.ts';
import { fillWatchBill } from '../sim/planner.ts';
import { supplyOffer } from '../sim/port.ts';
import type { Command, GameState, Recorded } from '../sim/state.ts';
import { step } from '../sim/step.ts';
import { answerChit, answerForm, answerLaw, answerReport, troubleshoot } from './trouble.ts';
import { lawWaiting } from '../sim/inspection.ts';

export interface Player {
  s: GameState;
  recorded: Recorded[];
  /** Issue a command; true if the sim took it (only then is it recorded). */
  issue(cmd: Command): boolean;
  /** Issue a command that must be taken, or throw. */
  must(cmd: Command): void;
  /** Step until `done`, doing nothing else; throws after `max` steps. */
  until(done: () => boolean, max?: number): void;
  /** Step until `done`, answering whatever comes on the way: events, faults, the customs paper. */
  carryOn(done: () => boolean, max?: number): void;
  /** Walk the captain to the airlock: ashore. */
  goAshore(): void;
  /** At the helm, plot a course (`stops`: calling at the way stations), cast off, chalk up the watch bill ("fill it for me"), and go to lapse. */
  castOff(to: number, burn?: Burn, stops?: boolean): void;
  /** Cast off for `to` and carry on until she is docked there, the captain awake. */
  sail(to: number): void;
  /** In port: pass time (the dock office) until game time `t`, answering what comes. */
  waitUntil(t: number): void;
  /** In port, ashore: fill the tank, as far as the cash allows, keeping `keep` marks. */
  bunker(keep?: number): void;
}

const MAX = 3_000_000;

export function player(s: GameState, recorded: Recorded[] = []): Player {
  const p: Player = {
    s,
    recorded,
    issue(cmd) {
      if (!applyCommand(s, cmd)) return false;
      recorded.push({ at: s.tick, cmd });
      return true;
    },
    must(cmd) {
      if (!p.issue(cmd)) throw new Error(`refused: ${JSON.stringify(cmd)} at tick ${s.tick}`);
    },
    until(done, max = MAX) {
      const end = s.tick + max;
      while (!done()) {
        if (s.tick >= end) throw new Error(`gave up at tick ${s.tick}`);
        step(s);
      }
    },
    carryOn(done, max = MAX) {
      const end = s.tick + max;
      while (!done()) {
        if (s.tick >= end) throw new Error(`gave up at tick ${s.tick}`);
        if (s.ending && !s.ending.flyOn) throw new Error(`the run ended (${s.ending.kind}) at tick ${s.tick}`);
        if (s.event) answer();
        else if (s.credit.form) answerForm(p);
        else if (s.scope.slip >= 0) {
          answerReport({ s, issue: p.issue, tick: () => step(s) });
          if (s.flight && !s.event && s.alerts.length === 0 && s.scope.slip < 0) p.issue({ c: 'pace', pace: 'lapse' });
        }
        else if (lawWaiting(s)) {
          if (!answerLaw({ s, issue: p.issue, tick: () => step(s) })) step(s);
          else if (s.flight && !lawWaiting(s) && !s.event && s.alerts.length === 0 && s.scope.slip < 0) p.issue({ c: 'pace', pace: 'lapse' });
        }
        else if (s.flight?.along?.chit) {
          // Alongside a way station (SPEC 10.10): the chit signed, then on with the plan.
          answerChit(p);
          if (!s.event && s.alerts.length === 0) p.issue({ c: 'pace', pace: 'lapse' });
        }
        else if (s.alerts.length > 0) fix();
        else step(s);
      }
    },
    goAshore() {
      if (ashore(s)) return;
      p.carryOn(() => !lawWaiting(s) && !s.event);
      p.must({ c: 'man', who: CAPTAIN, station: 'lock' });
      p.carryOn(() => ashore(s), 50000);
      // A delivery made ashore (the first job, SPEC 4.5.1): its receipt signed.
      p.carryOn(() => !lawWaiting(s) && !s.event);
    },
    castOff(to, burn = 'cruise', stops = false) {
      const atHelm = () => s.people[0]!.task?.kind === 'man' && s.people[0]!.task.station === 'helm' && s.people[0]!.task.doing;
      p.must({ c: 'man', who: CAPTAIN, station: 'helm' });
      p.until(atHelm, 50000);
      p.must(stops ? { c: 'plot', to, burn, stops } : { c: 'plot', to, burn });
      p.must({ c: 'depart', who: CAPTAIN, to });
      p.until(() => s.flight !== null, 50000);
      // The watch bill as the planner's "fill it for me" chalks it: the trip on the autopilot, a row each.
      const hours = Math.max(1, Math.ceil((timeToRun(s) ?? 0) / HOUR));
      const rows = fillWatchBill(s, hours);
      const crew = rows.filter((r) => r.who !== CAPTAIN && r.blocks.length > 0).map((r) => ({ who: r.who, blocks: r.blocks }));
      const mine = rows.find((r) => r.who === CAPTAIN)!.blocks;
      p.must(crew.length ? { c: 'plan', blocks: mine, rows: crew } : { c: 'plan', blocks: mine });
      p.must({ c: 'pace', pace: 'lapse' });
    },
    sail(to) {
      p.castOff(to);
      p.carryOn(() => s.flight === null && s.wait === null && s.ship.docked === to);
    },
    waitUntil(t) {
      p.carryOn(() => {
        if (s.time >= t) return true;
        // A wait an event broke into is taken up again (the event left the clock at action pace).
        if ((s.wait === null || s.clock.pace === 'action') && !s.event && !lawWaiting(s) && !s.credit.form && s.alerts.length === 0) {
          p.must({ c: 'wait', hours: Math.min(24 * 7, Math.max(1, Math.ceil((t - s.time) / HOUR))) });
        }
        return false;
      });
      // A wait that runs past `t` by part of an hour is let run out.
      p.carryOn(() => s.wait === null);
    },
    bunker(keep = 500) {
      const o = supplyOffer(s, 'fuel');
      if (!o) return;
      const units = Math.min(o.room, o.stock, Math.floor((s.money - keep) / Math.max(1, o.price)));
      if (units > 0) p.issue({ c: 'supply', what: 'fuel', units });
    },
  };
  /** A careful answer: a sure thing if there is one, else the first choice the sim will take. */
  const answer = () => {
    const e = eventById(s.event!.id)!;
    let pick = e.choices.findIndex((c, i) => !c.check && !choiceRefused(s, i));
    if (pick < 0) pick = e.choices.findIndex((_, i) => !choiceRefused(s, i));
    // A call for help (SPEC 6.9.10): a scripted trip carries on; the scene that is about one answers it itself.
    if (e.id === 'distress.call') pick = 1;
    p.must({ c: 'choose', choice: Math.max(0, pick) });
    if (s.flight && !s.event && s.alerts.length === 0) p.issue({ c: 'pace', pace: 'lapse' });
  };
  /** A fault: the captain repairs it (or a hand already has it in hand), then back to the plan. */
  const fix = () => {
    // Nothing to be done (asleep, nothing to fix it with): wait it out a step.
    if (!troubleshoot({ s, issue: p.issue, tick: () => step(s) })) {
      if (s.clock.paused) p.issue({ c: 'pause', on: false });
      for (let i = 0; i < 600 && !s.event && s.alerts.length > 0; i++) step(s);
      return;
    }
    if (s.flight && !s.event && s.alerts.length === 0) p.issue({ c: 'pace', pace: 'lapse' });
  };
  return p;
}

/** Game time of `day` (1-DAYS_PER_MONTH) of the month she is in, at `hour`, or of the next month's if that has gone. */
export function nextDayOfMonth(s: GameState, day: number, hour: number): number {
  const month = DAYS_PER_MONTH * DAY;
  let t = Math.floor(s.time / month) * month + (day - 1) * DAY + hour * HOUR;
  if (t <= s.time) t += month;
  return t;
}
