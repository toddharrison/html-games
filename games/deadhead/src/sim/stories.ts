// Stories (SPEC 14.3, M5a): tales told at the bar and by crew, from the chronicle's well-known entries
// (battles, losses, landings, blockade runs, ports taken, deserters). A tale grows in the telling: a step for
// every STORY.yearsPerStep years since and every lane from where it happened, at most three; the number it turns
// on grows with it. Mostly flavour, sometimes a clue: a tale of a lost ship names where she went down, true up
// to STORY.trueUpTo steps and the system next door past it.

import { STORY } from '../content/living.ts';
import { addLog } from './log.ts';
import { learn } from './learned.ts';
import { chance, nextInt } from './rng.ts';
import { hops, type World } from './sector/world.ts';
import type { GameState, Heard } from './state.ts';

/** The system an entry happened in: its place's, else a system it names, else -1. */
function systemOfEntry(s: GameState, id: number): number {
  const e = s.sector.chronicle[id]!;
  for (const r of e.refs) if (r.startsWith('#l')) return s.sector.places[Number(r.slice(2))]!.system;
  for (const r of e.refs) if (r.startsWith('#y')) return Number(r.slice(2));
  return -1;
}

/** How far a tale has grown by the time it is told here (0-3). */
export function stepOf(s: GameState, entry: number, place: number): number {
  const sec = s.sector;
  const w: World = { s: sec, geo: s.rng.stories, h: s.rng.stories, n: s.rng.stories, year: sec.year, used: {} };
  const from = systemOfEntry(s, entry);
  const away = from < 0 ? 1 : Math.max(0, hops(w, from, sec.places[place]!.system));
  return Math.min(3, Math.floor((sec.year - sec.chronicle[entry]!.year) / STORY.yearsPerStep) + away);
}

/**
 * Someone tells a story (SPEC 14.3): a well-known entry she hasn't heard told, the famous and the old more often.
 * `teller` is '' for the bar or a person of note's reference. Null if there is none left to tell.
 */
export function tellStory(s: GameState, teller: string, place: number): Heard | null {
  const sec = s.sector;
  const heard = s.stories.map((h) => h.entry);
  // A tale of a captain from another sector (SPEC 16.3): the register's, on the form; its "entry" is -1 - its index.
  const tales = (s.setup.tales ?? []).map((_, i) => -1 - i).filter((id) => !heard.includes(id));
  if (tales.length && chance(s.rng.stories, STORY.talePercent, 100)) {
    const h: Heard = { t: s.time, place, entry: tales[0]!, teller, step: 3, wreck: null };
    s.stories.push(h);
    if (s.stories.length > STORY.kept) s.stories.splice(0, s.stories.length - STORY.kept);
    addLog(s, 'log.story', { teller: teller || '@story.stranger' });
    return h;
  }
  const cands = sec.chronicle.filter((e) => e.fame >= 2 && STORY.kinds[e.kind] && !heard.includes(e.id) && e.year < sec.year);
  if (!cands.length) return null;
  // A headline counts three times, a well-known entry once.
  const weights = cands.map((e) => (e.fame >= 3 ? 3 : 1));
  let roll = nextInt(s.rng.stories, weights.reduce((a, b) => a + b, 0));
  const e = cands[weights.findIndex((x) => (roll -= x) < 0)]!;
  const step = stepOf(s, e.id, place);
  let wreck: Heard['wreck'] = null;
  if (STORY.kinds[e.kind] === 'lost') {
    const ship = Number(String(e.slots.ship).slice(2));
    const sys = sec.ships[ship]?.wreck?.system ?? -1;
    if (sys >= 0) {
      const lane = sec.lanes.find((l) => l.a === sys || l.b === sys);
      wreck = { ship, system: step <= STORY.trueUpTo || !lane ? sys : lane.a === sys ? lane.b : lane.a };
    }
  }
  const h: Heard = { t: s.time, place, entry: e.id, teller, step, wreck };
  s.stories.push(h);
  if (s.stories.length > STORY.kept) s.stories.splice(0, s.stories.length - STORY.kept);
  learn(s, e.id);
  addLog(s, 'log.story', { teller: teller || '@story.stranger' });
  return h;
}

/** A tale's words (the UI and the notebook): its text key and slots, the entry's own and the number grown with it. */
export function storyText(s: GameState, h: Heard): { key: string; slots: Record<string, string | number> } {
  if (h.entry < 0) {
    const t = s.setup.tales![-1 - h.entry]!;
    return { key: `story.captain.${h.step}`, slots: { person: t.captain, ship: t.ship, n: STORY.numbers.captain![h.step]!, years: t.years, how: `@story.how.${t.ending}` } };
  }
  const e = s.sector.chronicle[h.entry]!;
  const kind = STORY.kinds[e.kind]!;
  const how: Record<string, string> = kind === 'captain' ? { how: `@story.how.${e.kind.split('.')[1]}` } : {};
  return { key: `story.${kind}.${h.step}`, slots: { ...e.slots, n: STORY.numbers[kind]![h.step]!, years: s.sector.year - e.year, where: h.wreck ? `#y${h.wreck.system}` : e.slots.system ?? '', ...how } };
}
