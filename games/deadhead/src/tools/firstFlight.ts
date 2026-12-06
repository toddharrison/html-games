// Plays the first flight, the first job (SPEC 4.5, 17.4, 17.7), through commands as a player would: plot the
// course for the contract's port, cast off from the helm, go to lapse, answer the drive's fault with a repair,
// take the helm again, lapse to the dock, and walk to the airlock, where the cargo is signed for. It records
// what it issued, so its run can be replayed from the seed. The golden replays' command lists came from here.

import { answerLaw } from './trouble.ts';
import { applyCommand } from '../sim/commands.ts';
import { CAPTAIN, newGame } from '../sim/newGame.ts';
import type { Command, GameState, Recorded } from '../sim/state.ts';
import { step } from '../sim/step.ts';
import { destinations } from '../sim/tasks.ts';

export interface FlightPlay {
  state: GameState;
  recorded: Recorded[];
}

export interface FlightOptions {
  /** Stay at the helm (full speed) or leave her to the autopilot (10% slower). */
  helm: boolean;
  /** Repair the fault, or leave it until the drive shuts down. */
  repair: boolean;
  /** Go ashore at the far end to hand the cargo over (the default), or stop once docked. */
  ashore?: boolean;
  /** Give up after this many steps. */
  maxSteps?: number;
}

export function playFirstFlight(seed: string, o: FlightOptions): FlightPlay {
  const s = newGame(seed);
  const recorded: Recorded[] = [];
  const max = o.maxSteps ?? 200000;
  const issue = (cmd: Command) => {
    if (!applyCommand(s, cmd)) throw new Error(`refused: ${JSON.stringify(cmd)} at tick ${s.tick}`);
    recorded.push({ at: s.tick, cmd });
  };
  const until = (done: () => boolean) => {
    while (!done()) {
      if (s.tick >= max) throw new Error(`gave up at tick ${s.tick}`);
      step(s);
    }
  };
  const captain = () => s.people.find((p) => p.id === CAPTAIN)!;
  const atHelm = () => captain().task?.kind === 'man' && captain().task?.doing === true;

  issue({ c: 'speed', speed: 2 });
  // The first job's port (SPEC 4.5), plotted on the chart; the nearest port if there were none.
  const to = s.first?.job.to ?? destinations(s)[0]!;
  issue({ c: 'plot', to, burn: 'cruise' });
  issue({ c: 'depart', who: CAPTAIN, to });
  until(() => s.flight !== null);
  if (!o.helm) issue({ c: 'walk', who: CAPTAIN, to: { deck: 0, x: 10, y: 14 } });
  issue({ c: 'pace', pace: 'lapse' });
  until(() => s.alerts.length > 0 || s.flight === null);
  if (s.flight === null) return { state: s, recorded };
  issue({ c: 'pause', on: false });
  if (!o.repair) return { state: s, recorded };
  issue({ c: 'repair', who: CAPTAIN, component: 'drive' });
  until(() => s.alerts.length === 0);
  if (o.helm) {
    issue({ c: 'man', who: CAPTAIN, station: 'helm' });
    until(atHelm);
  }
  issue({ c: 'pace', pace: 'lapse' });
  until(() => s.flight === null);
  if (o.ashore === false) return { state: s, recorded };
  // Customs at the berth (SPEC 13.4): everything aboard declared, let aboard, waited out, any paper read.
  answerLaw({ s, issue: (cmd) => (issue(cmd), true), tick: () => step(s) });
  until(() => !s.law.inspection);
  if (s.law.notice) issue({ c: 'noted' });
  // Coming in woke her if she had dropped asleep (SPEC 10.6); one down with a wound is waited for.
  until(() => !captain().dozing);
  issue({ c: 'man', who: CAPTAIN, station: 'lock' });
  until(() => s.first === null || s.first.handed);
  // The consignee's receipt, signed into the shoebox (SPEC 7.1, 18.6).
  while (s.deliveries.length) issue({ c: 'signDelivery' });
  return { state: s, recorded };
}
