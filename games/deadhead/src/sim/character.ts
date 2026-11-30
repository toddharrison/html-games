// The ship's character (SPEC 8.11): quirks from what happened to her parts, and things left aboard by the people
// who had her before, found during maintenance at the part they were left by. Both come from her record in the
// chronicle (every quirk and find cites its entry or person), never from a table alone.

import type { ComponentId } from '../content/ships/format.ts';
import { FINDS, OLD_AGE, QUIRKS } from '../content/upkeep.ts';
import { fixture, fixturesOf, spots, type Plan } from './deck.ts';
import { addLog } from './log.ts';
import { earn } from './money.ts';
import { nextInt, nextRange, pick } from './rng.ts';
import type { GameState, Person } from './state.ts';
import { say } from './banter.ts';

/** Quirks from her past (SPEC 8.11): each mark on a part (damage, a refit, a salvaged part) and her age. */
export function giveQuirks(s: GameState): void {
  const sh = s.sector.ships[s.ship.note];
  if (!sh) return;
  for (const m of sh.marks) {
    const q = QUIRKS.find((x) => x.from === m.kind && x.components.includes(m.part as ComponentId));
    const c = s.ship.components.find((x) => x.id === m.part);
    if (!q || !c || c.quirks.some((x) => x.id === q.id)) continue;
    c.quirks.push({ id: q.id, entry: m.entry });
  }
  if (s.sector.year - sh.built > OLD_AGE) {
    for (const q of QUIRKS.filter((x) => x.from === 'age')) {
      for (const id of q.components) {
        const c = s.ship.components.find((x) => x.id === id);
        if (c && !c.quirks.some((x) => x.id === q.id)) c.quirks.push({ id: q.id, entry: sh.entry });
      }
    }
  }
}

/**
 * Things left aboard (SPEC 8.11): two to four, each by a part with an inside fixture, from someone who had her
 * (a captain on her record, else an owner): a stash of marks, pages of their log, their name scratched by it,
 * a salvaged spare wrapped in rags.
 */
export function leaveFinds(s: GameState, plan: Plan): void {
  const sh = s.sector.ships[s.ship.note];
  if (!sh) return;
  // Her past's own stream: what was left aboard is history, drawn as she is handed over.
  const r = s.rng.history;
  const who = sh.captains.filter((c) => c.who >= 0 && c.who !== s.people[0]?.note).map((c) => ({ person: c.who, year: c.from }));
  if (!who.length) return;
  const places = plan.fixtures.filter((f) => f.component && !f.external && spots(f).length > 0);
  if (!places.length) return;
  const n = nextRange(r, FINDS.count[0], FINDS.count[1]);
  for (let i = 0; i < n; i++) {
    const kind = FINDS.kinds[nextInt(r, FINDS.kinds.length)]!;
    const f = pick(r, places);
    const w = pick(r, who);
    const slots: Record<string, string | number> = { person: `#p${w.person}`, year: w.year, ship: `#s${sh.id}` };
    if (kind === 'stash') slots.marks = nextRange(r, FINDS.stash[0], FINDS.stash[1]);
    s.ship.finds.push({ kind, fixture: f.id, slots, found: -1 });
  }
}

/** Maintaining a part, someone may find what was left by it (SPEC 8.11). */
export function findAt(s: GameState, plan: Plan, fixtureId: string, p: Person): void {
  const comp = fixture(plan, fixtureId)?.component;
  if (!comp) return;
  const here = fixturesOf(plan, comp).map((f) => f.id);
  const f = s.ship.finds.find((x) => x.found < 0 && here.includes(x.fixture));
  if (!f) return;
  f.found = s.time;
  const at = fixture(plan, f.fixture)!;
  const slots = { ...f.slots, finder: `#p${p.note}`, fixture: `@fixture.${at.kind}`, part: `@part.${comp}` };
  if (f.kind === 'stash') earn(s, 'event', Number(f.slots.marks));
  if (f.kind === 'spare') s.ship.spares.salvaged++;
  addLog(s, `log.find.${f.kind}`, slots);
  if (p.crew) say(s, p, 'say.find', slots);
  s.saveMarks++;
}
