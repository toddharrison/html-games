// Dealing with trouble headless (SPEC 9.5, 17.6, 17.7): what the tools' careful captain does about an alert,
// through commands as a player would. The scenes' player (play.ts) and the bot (bot.ts) both use it. A fault: a
// repair with the best spare, else a jury-rig, else shut it down and limp. A fire: an extinguisher. Thin air: a
// suit, then the breach, and any vent shut. Adrift is an event (answered by the caller). The application for an
// advance (SPEC 7.3): signed with the cheapest offer, else put away.

import { CAPTAIN } from '../sim/newGame.ts';
import { getPlan } from '../sim/plans.ts';
import type { Command, GameState } from '../sim/state.ts';
import { nearestFire } from '../sim/hazards.ts';
import { nodeAt } from '../sim/deck.ts';
import { partChoices } from '../sim/tasks.ts';
import { part } from '../sim/ship.ts';

export interface Hands {
  s: GameState;
  issue(cmd: Command): boolean;
  tick(): void;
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

/** Step until `done` or `max` steps, unpaused. */
function wait(h: Hands, done: () => boolean, max: number): void {
  const t0 = h.s.tick;
  if (h.s.clock.paused) h.issue({ c: 'pause', on: false });
  while (!done() && h.s.tick - t0 < max && !h.s.event) h.tick();
}

/** Deal with the first alert. True if something was done; false if nothing could be (the caller waits a step). */
export function troubleshoot(h: Hands): boolean {
  const s = h.s;
  const a = s.alerts[0];
  if (!a) return false;
  const plan = getPlan(s.ship.plan);
  if (a.kind === 'fire') {
    const i = nearestFire(s, plan, s.people[0]!.at);
    if (i < 0 || !h.issue({ c: 'douse', who: CAPTAIN, at: nodeAt(plan, i) })) return false;
    wait(h, () => s.fires.length === 0 || s.people[0]!.task?.kind !== 'douse', 30000);
    return true;
  }
  if (a.kind === 'vacuum') {
    let did = false;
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
  const busy = s.people.some((q) => q.task?.kind === 'repair' && q.task.component === id);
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
