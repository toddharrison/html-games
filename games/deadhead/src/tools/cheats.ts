// The dev panel's cheats and the replay file (SPEC 17.6, the playtest kit). A cheat writes state directly,
// which no command may (SPEC 17.4), so it is never part of a run's command record: the panel keeps a list of
// its own, each cheat with the tick and the number of commands recorded before it, and a run with any is
// dev-touched. Both go into "Copy replay", so a cheated run still replays exactly (`npm run replay`), and says
// it was cheated. Dev server only; nothing here is in the built game.

import type { ComponentId } from '../content/ships/format.ts';
import { GOODS } from '../content/goods.ts';
import { hire, makeHand } from '../sim/crew.ts';
import { applyCommand } from '../sim/commands.ts';
import { eventById, fire } from '../sim/events.ts';
import { hashValue } from '../sim/hash.ts';
import { authorityHere } from '../sim/law.ts';
import { inspectAtBerth } from '../sim/inspection.ts';
import { addLog } from '../sim/log.ts';
import { lawAt } from '../sim/market.ts';
import { newGame, SCHEMA } from '../sim/newGame.ts';
import type { Setup } from '../sim/setup.ts';
import { part } from '../sim/ship.ts';
import { getPlan } from '../sim/plans.ts';
import { fixturesOf } from '../sim/deck.ts';
import { hullSkin, raiseFault } from '../sim/upkeep.ts';
import type { GameState, Recorded } from '../sim/state.ts';
import { step } from '../sim/step.ts';

export type Cheat =
  | { k: 'money'; amount: number }
  | { k: 'event'; id: string }
  | { k: 'fault'; part: ComponentId }
  | { k: 'hand' }
  /** The adrift scene's shortcut (SPEC 8.7): the tank run dry under way. */
  | { k: 'dryTank' }
  /** The tour's customs shortcut: a load of something banned here put in the hold, and a check that comes. */
  | { k: 'customs'; tons: number };

/** A cheat as the panel keeps it: the tick, and how many commands were recorded before it. */
export interface CheatAt {
  at: number;
  after: number;
  cheat: Cheat;
}

/** Apply a cheat. False (and nothing changed) if it can't be done now. */
export function applyCheat(s: GameState, c: Cheat): boolean {
  switch (c.k) {
    case 'money':
      if (!Number.isInteger(c.amount)) return false;
      s.money += c.amount;
      return true;
    case 'dryTank':
      if (!s.flight) return false;
      s.ship.fuel = 0;
      addLog(s, 'log.noFuel');
      return true;
    case 'event': {
      const e = eventById(c.id);
      if (!e || s.event) return false;
      fire(s, e);
      return true;
    }
    case 'fault': {
      // As the first trip's scripted fault comes (sim/flight.ts), on any part.
      const p = part(s, c.part);
      if (p.fault) return false;
      const plan = getPlan(s.ship.plan);
      const fx = fixturesOf(plan, c.part).find((f) => !f.external && f.use.length > 0) ?? fixturesOf(plan, c.part)[0];
      raiseFault(s, plan, p, c.part === 'drive' ? 'coolantLine' : 'event', fx?.id ?? '', c.part === 'hull' ? (hullSkin(plan)[0] ?? -1) : -1);
      // In port too the cheat raises the alarm, as the dev panel always has.
      if (!s.alerts.some((a) => a.component === c.part)) {
        s.alerts.push({ id: s.nextId++, kind: 'fault', component: c.part, room: -1 });
        s.clock.pace = 'action';
        s.clock.paused = true;
      }
      return true;
    }
    case 'hand': {
      // A hand drawn at the port she is at (or bound for), signed on for a wage as if at the hall.
      const was = s.ship.docked;
      const place = was ?? s.flight?.to ?? s.sector.start!.port;
      s.ship.docked = place;
      const h = makeHand(s, place);
      s.hall.push(h);
      const ok = hire(s, h.id, 'wage');
      if (!ok) s.hall = s.hall.filter((x) => x.id !== h.id);
      s.ship.docked = was;
      return ok;
    }
    case 'customs': {
      if (s.ship.docked === null || !authorityHere(s)) return false;
      const good = GOODS.find((g) => lawAt(s, s.ship.docked!, g) === 'banned');
      if (!good) return false;
      s.ship.cargo.push({ good, tons: c.tons, job: -1, cost: 0 });
      inspectAtBerth(s, true);
      return s.law.inspection !== null || s.law.notice !== null;
    }
  }
}

/** What "Copy replay" gives: the run's form, its command record, the cheats, and where it got to. */
export interface ReplayFile {
  game: 'deadhead';
  kind: 'replay';
  schema: number;
  version: string;
  setup: Setup;
  recorded: Recorded[];
  cheats: CheatAt[];
  devTouched: boolean;
  /** The tick it was copied at, and the state hash there. */
  ticks: number;
  hash: string;
  /** The scene it was started from, if any (for the reader; the record has everything). */
  scene?: string;
}

export function replayFile(s: GameState, recorded: readonly Recorded[], cheats: readonly CheatAt[], version: string, scene?: string): ReplayFile {
  const r: ReplayFile = {
    game: 'deadhead', kind: 'replay', schema: SCHEMA, version, setup: s.setup, recorded: [...recorded], cheats: [...cheats],
    devTouched: cheats.length > 0, ticks: s.tick, hash: hashValue(s),
  };
  if (scene) r.scene = scene;
  return r;
}

/** Read a replay file; a reason if it isn't one. */
export function readReplay(text: string): ReplayFile | string {
  let r: Partial<ReplayFile>;
  try {
    r = JSON.parse(text) as Partial<ReplayFile>;
  } catch {
    return 'not JSON';
  }
  if (!r || r.game !== 'deadhead' || r.kind !== 'replay' || !r.setup || !Array.isArray(r.recorded) || typeof r.ticks !== 'number') return 'not a Deadhead replay';
  if (r.schema !== SCHEMA) return `schema ${r.schema}, this build is ${SCHEMA}`;
  return { ...r, cheats: r.cheats ?? [] } as ReplayFile;
}

/**
 * Replay a file: the form's new run, then each recorded command and cheat in the order they were applied
 * (a command recorded at tick t goes before step t+1, as `sim/step.ts` `run` does; a cheat goes after the
 * `after`th command), stepping to `ticks`.
 */
export function runReplay(r: ReplayFile): GameState {
  const s = newGame(r.setup);
  let next = 0;
  let cheat = 0;
  const due = () => {
    for (;;) {
      const c = r.cheats[cheat];
      if (c && c.at === s.tick && c.after === next) {
        applyCheat(s, c.cheat);
        cheat++;
      } else if (next < r.recorded.length && r.recorded[next]!.at === s.tick) {
        applyCommand(s, r.recorded[next++]!.cmd);
      } else return;
    }
  };
  while (s.tick < r.ticks) {
    due();
    step(s);
  }
  due();
  return s;
}
