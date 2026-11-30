// Commands (SPEC 17.4): the only way the UI changes anything. Each is checked and applied at a step
// boundary; one that can't be carried out is refused (false) and changes nothing.

import { canStand, workSpot } from './deck.ts';
import { getPlan } from './plans.ts';
import { route } from './flight.ts';
import { part } from './ship.ts';
import type { Command, GameState, Person, Task } from './state.ts';
import { stationSpot, taskPlace } from './tasks.ts';
import { halt, sendTo } from './walk.ts';

function person(s: GameState, id: number): Person | null {
  return s.people.find((p) => p.id === id) ?? null;
}

/** Give a person a task and send them to its place. */
function assign(s: GameState, p: Person, task: Task): boolean {
  const plan = getPlan(s.ship.plan);
  const at = taskPlace(plan, task);
  if (!at || !sendTo(plan, p, at)) return false;
  p.task = task;
  return true;
}

/** Can the clock go to lapse pace? SPEC 4.3: only under way, with nothing urgent. A text key if not. */
export function lapseRefused(s: GameState): string | null {
  if (!s.flight) return 'why.lapseDocked';
  if (s.alerts.length > 0) return 'why.lapseAlert';
  return null;
}

export function applyCommand(s: GameState, cmd: Command): boolean {
  const plan = getPlan(s.ship.plan);
  switch (cmd.c) {
    case 'pause':
      s.clock.paused = cmd.on;
      return true;
    case 'speed':
      if (cmd.speed !== 0 && cmd.speed !== 1 && cmd.speed !== 2) return false;
      s.clock.speed = cmd.speed;
      return true;
    case 'pace':
      if (cmd.pace === 'lapse' && lapseRefused(s)) return false;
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
      return assign(s, p, cmd.spot === undefined ? { kind: 'man', station: cmd.station, doing: false } : { kind: 'man', station: cmd.station, spot: cmd.spot, doing: false });
    }
    case 'depart': {
      const p = person(s, cmd.who);
      if (!p || s.ship.docked === null || !route(s, s.ship.docked, cmd.to)) return false;
      return assign(s, p, { kind: 'depart', station: 'helm', to: cmd.to, doing: false });
    }
    case 'repair': {
      const p = person(s, cmd.who);
      if (!p || !workSpot(plan, cmd.component)) return false;
      if (!part(s, cmd.component).fault || s.ship.spares <= 0) return false;
      return assign(s, p, { kind: 'repair', component: cmd.component, doing: false });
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
