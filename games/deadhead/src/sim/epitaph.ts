// The epitaph (SPEC 14.4), M4: a short, dry obituary of the captain built from the run's notable moments and
// its tally (what she hauled, whom she owed, how it ended), a line for each hand who ever served (what became of
// them: how they left, their want, their money), and a line for the ship. Plain data, text keys and slots, for
// the file closed (ui/ending.ts) and, later, the legacy.

import { DAY } from '../content/tuning.ts';
import { calendar } from './clock.ts';
import { owedOnLoans } from './credit.ts';
import type { GameState, LogLine, Want } from './state.ts';

/** The moments the obituary tells, at most this many, the last of each kind. */
const TOLD = ['moment.firstHire', 'moment.best', 'moment.adrift', 'moment.arrested', 'moment.bribed', 'moment.handTaken', 'moment.impounded', 'moment.collectors', 'moment.charge'];
const MOST = 5;

function yearOf(s: GameState, t: number): number {
  return calendar(t, s.year).year;
}

/** A want in a word or two, and whether it was met (saved enough, or the place reached). */
function wantSlots(w: Want | undefined, saved: number): Record<string, string | number> {
  if (!w) return { want: '@epitaph.want.none', met: '' };
  const money = w.sum > 0;
  const met = money ? saved >= w.sum : false;
  return { want: `@epitaph.want.${w.id}`, saved, sum: w.sum, met: met ? '@epitaph.met' : money ? '@epitaph.short' : '' };
}

/** The days of her command by game time `t`, counting the first (the file and the register say the same, M5b). */
export function commandDays(t: number): number {
  return Math.floor(t / DAY) + 1;
}

export function epitaph(s: GameState): LogLine[] {
  const e = s.ending!;
  const me = s.people.find((p) => p.role === 'captain') ?? null;
  const note = me?.note ?? s.deaths.find((d) => d.role === 'captain')?.note ?? -1;
  const out: LogLine[] = [];
  const line = (key: string, slots: Record<string, string | number> = {}) => out.push({ t: e.t, key, slots });
  const days = commandDays(e.t);
  // Who they were and how long they kept her: the file's line above says how it ended, so this doesn't (M4b).
  line(`epitaph.obit.${e.kind}`, { captain: `#p${note}`, ship: `#s${s.ship.note}`, from: s.year, days, bg: `@epitaph.bg.${s.setup.applicant.background}` });
  const t = s.tally;
  const earned = Object.values(t.earned).reduce((a, b) => a + b, 0);
  line('epitaph.hauled', { trips: t.trips, deadheads: t.deadheads, jobs: t.jobs, earned });
  const loans = owedOnLoans(s);
  if (s.debt.principal > 0 || loans > 0) line(loans > 0 ? 'epitaph.owedLoans' : 'epitaph.owed', { lender: `#o${s.debt.lender}`, principal: s.debt.principal, loans });
  else line('epitaph.owedNothing');
  // The moments: the last of each kind told, in the order they happened.
  const picked: LogLine[] = [];
  for (const k of TOLD) {
    const m = [...s.moments].reverse().find((x) => x.key === k);
    if (m && picked.length < MOST) picked.push(m);
  }
  picked.sort((a, b) => a.t - b.t);
  for (const m of picked) out.push(m);
  // Every hand who ever served: died aboard, still aboard, or gone ashore.
  for (const d of s.deaths) if (d.role === 'crew') line('epitaph.crew.dead', { person: `#p${d.note}`, cause: `@cause.${d.cause}`, year: yearOf(s, d.t), ...wantSlots(d.crew?.want, d.crew?.saved ?? 0) });
  for (const p of s.people) if (p.crew) line(p.crew.want.sum > 0 ? 'epitaph.crew.saving' : 'epitaph.crew.stayed', { person: `#p${p.note}`, ...wantSlots(p.crew.want, p.crew.saved) });
  for (const f of s.former) line(`epitaph.crew.${f.how ?? 'quit'}`, { person: `#p${f.hand.note}`, place: `#l${f.place}`, grudge: f.grudge ? '@epitaph.grudge' : '', ...wantSlots(f.want, f.saved ?? 0) });
  // Sold up: who took her, a lender or the yard where she was sold.
  const by: Record<string, string> = e.kind === 'sold' && e.by ? { by: e.by.startsWith('#l') ? '@broker.yardAt' : e.by, place: e.by } : {};
  line(`epitaph.ship.${e.kind}`, { ship: `#s${s.ship.note}`, lender: `#o${s.debt.lender}`, ...by });
  return out;
}
