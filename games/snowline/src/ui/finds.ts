// Finds (the notebook's *Finds* tab, SPEC 6.6, 12.4): the valley notes and what the kid has found, as one
// page (2026-11-29, the user: "combine valley notes with finds tab, make it more like what the finds tab
// shows now (don't remove valley notes for now, show me the combined view in finds)"). For each kind of
// dealt thing, what it can turn out to be in this valley, then each one come across, sketched in pencil
// with what's known of it in the kid's words and how they learned it. The animals are every kind seen, the
// three with a temper with what's been learned of it. Built from GameState.known, never the deal.

import { BOLDNESS_DECK, DANGER_ANIMALS, DETERRENT_DECK, PLANT_DECK, REMEDY_DECK, SIGN_DECK, SIGNS, STONE_DECK, TINDER_DECK, WATER_DECK, WATER_SOURCES, WOOD_DECK, type Deck } from '../content/decks.ts';
import { ANIMALS, KINDS } from '../content/animals.ts';
import { ANIMAL_NOTES } from '../content/animalText.ts';
import { sawAnimal } from '../sim/animals.ts';
import { fact, lookName, ROWS, type Row } from '../sim/knowledge.ts';
import type { Fact, GameState } from '../sim/state.ts';
import { sketchCopy, type SketchOf } from '../render/sketch.ts';
import { h } from './dom.ts';
import { hedged, knownLine, rowOf, sketchOf } from './pack.ts';

const DECKS: Record<Row, Deck<string>[]> = {
  plant: [PLANT_DECK],
  remedy: [REMEDY_DECK],
  stone: [STONE_DECK],
  wood: [WOOD_DECK],
  tinder: [TINDER_DECK],
  water: [WATER_DECK],
  temper: [BOLDNESS_DECK, DETERRENT_DECK],
  sign: [SIGN_DECK],
};

/** What turned out badly, written in red; anything else known is written in green. */
export const BAD = new Set(['deadly', 'sickening', 'foul', 'irritant', 'crumbles', 'fails', 'inert', 'nothing', 'bold']);

/** What a row's deck can hold: each outcome with its possible count, and how many are pinned. */
export function deckLine(row: Row, size: number, s: GameState): HTMLElement {
  const parts: HTMLElement[] = [];
  for (const deck of DECKS[row]) {
    const outcomes = [...new Set([...deck.core, ...deck.spares])];
    for (const o of outcomes) {
      const core = deck.core.filter((x) => x === o).length;
      const spare = deck.spares.filter((x) => x === o).length;
      const max = Math.min(core + spare, size - (deck.core.length - core));
      const pinned = s.known.facts.filter((f) => f.key.startsWith(`${row}:`) && f.level === 'known' && f.value.startsWith(o)).length;
      const range = core === max ? `${core}` : `${core}–${max}`;
      const done = pinned >= max;
      parts.push(h('span', { class: `outcome${done ? ' done' : pinned ? ' some' : ''}` }, `${o} ${range}`, pinned ? ` (${pinned} found)` : ''));
    }
  }
  return h('div', { class: 'deck' }, ...parts);
}

/** The look of a known fact: known or suspected, and good or bad. */
function verdict(f: Fact | null): string {
  if (!f) return '';
  return f.level + (f.level === 'known' ? (BAD.has(f.value.split(' ')[0]!) ? ' bad' : ' good') : '');
}

/** One thing found: its sketch, its name, the kid's note (or notes), and how they learned it. */
function entry(of: SketchOf, name: string, notes: string[], f: Fact | null, cls: string): HTMLElement {
  return h(
    'div',
    { class: `thing found ${verdict(f)}${cls}`.trim() },
    sketchCopy(of, 'sketch'),
    h('span', { class: 'what' }, h('b', {}, name), ...notes.map((n) => h('span', { class: 'note' }, n)), f ? h('span', { class: 'how' }, `(${f.how})`) : null),
  );
}

/** What's known of a water source or a sign, in the kid's words. */
function waterLine(f: Fact | null): string {
  if (!f) return "I don't know if it's safe to drink yet.";
  return hedged(f, f.value === 'foul' ? 'It made me sick. Boil it first!' : 'It seems fine to drink.');
}

function signLine(f: Fact | null): string {
  if (!f) return "Does it mean a storm's coming? I'll watch.";
  return hedged(f, f.value === 'foretells' ? 'A storm comes after it.' : "It doesn't mean anything.");
}

/**
 * The page. `blot` is the water damage on what was written at a tick (ui/journal.ts), as on the valley notes:
 * a fact written before the notebook was soaked may be smudged.
 */
export function findsPage(s: GameState, blot: (t: number, salt: number) => string): HTMLElement[] {
  const out: HTMLElement[] = [h('p', { class: 'keys' }, "Everything I've found here, and what I know about it. Under each kind, what it can turn out to be in this valley.")];
  for (const r of ROWS) {
    const items: HTMLElement[] = [];
    let count = '';
    if (r.row === 'temper') {
      // Every kind of animal seen (or met), not only the three with a temper.
      for (const kind of KINDS) {
        const i = ANIMALS[kind].danger;
        if (!sawAnimal(s, kind) && !(i !== undefined && s.known.seen.includes(`temper:${i}`))) continue;
        const f = i === undefined ? null : fact(s, 'temper', i);
        const notes = [ANIMAL_NOTES[kind] ?? ''];
        if (i !== undefined) notes.push(f ? `${f.value}${f.level === 'known' ? '' : '?'}` : "I don't know what it does if I get close.");
        items.push(entry({ k: `animal:${kind}` }, ANIMALS[kind].name, notes.filter(Boolean), f, blot(f?.tick ?? 0, kind.length * 7 + 6)));
      }
      count = items.length ? ` ${items.length} seen so far` : '';
    } else {
      // Seen somewhere, or in the pockets now.
      const carried = (i: number) => s.inventory.some((it) => rowOf(it.k) === r.row && it.d === i);
      const seen = r.things.map((_, i) => i).filter((i) => s.known.seen.includes(`${r.row}:${i}`) || carried(i));
      for (const i of seen) {
        const f = fact(s, r.row, i);
        const line = r.row === 'water' ? waterLine(f) : r.row === 'sign' ? signLine(f) : knownLine(f);
        const of: SketchOf = r.row === 'water' ? { k: WATER_SOURCES[i]!.id === 'lake' ? 'water:lake' : 'water:stream' } : r.row === 'sign' ? { k: `sign:${SIGNS[i]!.id}` } : sketchOf(r.row, i);
        items.push(entry(of, lookName(r.row, i), [line], f, blot(f?.tick ?? 0, i * 7 + r.row.length)));
      }
      count = ` ${seen.length} of ${r.things.length} found`;
    }
    out.push(
      h('h3', {}, r.title, h('span', { class: 'count' }, count)),
      deckLine(r.row, r.row === 'temper' ? DANGER_ANIMALS.length : r.things.length, s),
      ...(items.length ? items : [h('p', { class: 'empty' }, r.row === 'temper' ? 'None seen yet.' : 'None found yet.')]),
    );
  }
  return out;
}

