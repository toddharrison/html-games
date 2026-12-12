// The dev panel's cheats and its replay file (SPEC 18.10). A cheat changes state as no command may (SPEC 18.5), so
// it is never in the command record: it is kept in the state's own list (`GameState.cheats`, with the tick and the
// number of commands recorded before it), and a run with any is dev-touched. The save carries the list as it carries
// every field, and Copy replay writes it beside the record, so a cheated run replays exactly (`npm run replay`) and
// says it was cheated. Dev server only; nothing in the game calls this. Tools may read the laws: the cheats may
// reveal (SPEC 18.6's one exception is the panel, platform/devPanel.ts).

import { HARM } from '../content/harm.ts';
import { MODIFIER_SIGNS, PRINCIPLE_SIGNS } from '../content/signs.ts';
import { applyCommand } from '../sim/commands.ts';
import { heal, hurt } from '../sim/harm.ts';
import { meet } from '../sim/hook/index.ts';
import { pageOf } from '../sim/hook/notebook.ts';
import { coreOf, modOf } from '../sim/laws.ts';
import { newGame } from '../sim/newGame.ts';
import { SCHEMA } from '../sim/save.ts';
import type { Cheated, GameState, Recorded, Setup } from '../sim/state.ts';
import { hashState, step } from '../sim/step.ts';

/** The body's numbers the stat cheat sets, with the range each may take. Harm goes through `hurt` and `heal`. */
export const STATS = {
  harm: [0, HARM.dead],
  mass: [1, Number.MAX_SAFE_INTEGER],
  strength: [0, Number.MAX_SAFE_INTEGER],
  speed: [0, 10],
  sight: [0, 10],
  hearing: [0, 10],
  smell: [0, 10],
  wits: [0, 10],
  nerve: [0, 10],
  temper: [0, 10],
  heat: [-Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER],
  weapon: [0, Number.MAX_SAFE_INTEGER],
  armour: [0, Number.MAX_SAFE_INTEGER],
} as const;
export type Stat = keyof typeof STATS;

export type Cheat =
  /** `n` more components of a kind dealt on this island (a core's look or a modifier's) into the cabinet; met if new. */
  | { k: 'components'; kind: string; n: number }
  /** The panel shows the deal. Changes nothing but the mark. */
  | { k: 'reveal' }
  /** A page met and not inked, inked as what its kind is dealt, with that one's sign. */
  | { k: 'ink'; kind: string }
  /** A body's number set (harm by hurt or heal, a fall's harm if it rises: what follows from harm follows). */
  | { k: 'stat'; body: number; stat: Stat; value: number };

/** A cheat as made: at the tick, after this many recorded commands. */
export type CheatAt = Cheated & { cheat: Cheat };

/** Change the state as the cheat says. False, and nothing changed, if it can't be done. */
function applyCheat(s: GameState, c: Cheat): boolean {
  switch (c.k) {
    case 'components': {
      if (!Number.isInteger(c.n) || c.n < 1 || (!coreOf(s.laws, c.kind) && !modOf(s.laws, c.kind))) return false;
      const st = s.hook.stock.find((x) => x.kind === c.kind);
      if (st) st.n += c.n;
      else s.hook.stock.push({ kind: c.kind, n: c.n });
      meet(s, c.kind);
      return true;
    }
    case 'reveal':
      return true;
    case 'ink': {
      const page = pageOf(s.known, c.kind);
      if (!page || page.ink) return false;
      const core = coreOf(s.laws, c.kind);
      const mod = modOf(s.laws, c.kind);
      if (core) page.ink = { as: core.principle, sign: PRINCIPLE_SIGNS[core.principle].sign, tick: s.tick };
      else if (mod) page.ink = { as: mod.modifier, sign: MODIFIER_SIGNS[mod.modifier], tick: s.tick };
      return page.ink !== null;
    }
    case 'stat': {
      const b = s.bodies.find((x) => x.id === c.body);
      const range = STATS[c.stat];
      if (!b || !range || !Number.isInteger(c.value) || c.value < range[0] || c.value > range[1] || b[c.stat] === c.value) return false;
      if (c.stat === 'harm') {
        const was = b.harm;
        if (c.value > was) hurt(s, b, c.value - was, 'fall');
        else heal(s, b, was - c.value);
        return b.harm !== was;
      }
      // What a scale reads follows the mass, in the same proportion (a lighten in force keeps its share).
      if (c.stat === 'mass') b.scaleMass = Math.round((b.scaleMass * c.value) / b.mass);
      b[c.stat] = c.value;
      return true;
    }
  }
}

/** Make a cheat now, after `after` recorded commands, and keep it in the run's list. False if it was refused. */
export function cheat(s: GameState, c: Cheat, after: number): boolean {
  if (!applyCheat(s, c)) return false;
  (s.cheats ??= []).push({ at: s.tick, after, cheat: c });
  return true;
}

/** Has any cheat been made on this run? */
export function devTouched(s: GameState): boolean {
  return (s.cheats?.length ?? 0) > 0;
}

/** What Copy replay gives: the run's form, its command record, its cheats, and where it got to. */
export interface ReplayFile {
  game: 'results-may-vary';
  kind: 'replay';
  schema: number;
  version: string;
  setup: Setup;
  record: Recorded[];
  cheats: CheatAt[];
  devTouched: boolean;
  /** The tick it was copied at, and the state's hash there. */
  ticks: number;
  hash: string;
}

export function replayFile(s: GameState, record: readonly Recorded[], version: string): ReplayFile {
  return {
    game: 'results-may-vary',
    kind: 'replay',
    schema: SCHEMA,
    version,
    setup: s.setup,
    record: [...record],
    cheats: [...((s.cheats ?? []) as CheatAt[])],
    devTouched: devTouched(s),
    ticks: s.tick,
    hash: hashState(s),
  };
}

/** Read a replay file; a reason if it isn't one this build can play. */
export function readReplay(text: string): ReplayFile | string {
  let r: Partial<ReplayFile>;
  try {
    r = JSON.parse(text) as Partial<ReplayFile>;
  } catch {
    return 'not JSON';
  }
  if (!r || r.game !== 'results-may-vary' || r.kind !== 'replay' || !r.setup || !Array.isArray(r.record) || typeof r.ticks !== 'number') return 'not a Results May Vary replay';
  if (r.schema !== SCHEMA) return `schema ${r.schema}, this build is ${SCHEMA}`;
  return { ...r, cheats: r.cheats ?? [] } as ReplayFile;
}

/**
 * Play a replay file in one leg from a new game: each recorded command and cheat in the order they were made (a
 * command recorded at tick t before step t + 1, as sim/step.ts `run`; a cheat after its `after`th command), stepping
 * to `ticks`, and those made at `ticks` too.
 */
export function runReplay(r: ReplayFile): GameState {
  const s = newGame(r.setup);
  let next = 0;
  let made = 0;
  const due = () => {
    for (;;) {
      const c = r.cheats[made];
      if (c && c.at === s.tick && c.after === next) {
        cheat(s, c.cheat, c.after);
        made++;
      } else if (next < r.record.length && r.record[next]!.at === s.tick) {
        applyCommand(s, r.record[next++]!.cmd);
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
