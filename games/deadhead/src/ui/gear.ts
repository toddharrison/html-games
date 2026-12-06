// Gear aboard (SPEC 11.6, 18.6): who carries what, and what lies in the locker. A row a piece, with a name for
// each place it could be: the one it is in is marked, and a click on another hands it there (a command). At an
// outfitter's the same list says what each would fetch.

import { OUTFITTER } from '../content/trouble.ts';
import { say } from '../content/text/text.ts';
import { gearBid, gearOf, handRefused, LOCKER, sellGearRefused } from '../sim/gear.ts';
import type { Command, GameState } from '../sim/state.ts';
import { sayIn } from './words.ts';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
}

const marks = (n: number) => Math.round(n).toLocaleString('en-GB');

/** Everyone who can hold gear, the locker last. */
function holders(s: GameState): { id: number; name: string }[] {
  return [...s.people.map((p) => ({ id: p.id, name: p.role === 'captain' ? say('gear.holder.you') : sayIn(s, 'roster.crew', { name: `#p${p.note}` }) })), { id: LOCKER, name: say('gear.holder.locker') }];
}

/** A key for a page that shows gear: redraw when it changes hands. */
export function gearKey(s: GameState): string {
  return holders(s).map((h) => `${h.id}:${gearOf(s, h.id).map((g) => `${g.kind}${g.quality}`).join(',')}`).join('|');
}

/**
 * The gear list. `sell`: at an outfitter's, a last column with what each piece would fetch here.
 */
export function gearSection(s: GameState, parent: HTMLElement, command: (cmd: Command) => void, sell = false): void {
  const all = holders(s);
  el('h2', '', parent, say(sell ? 'outfitter.sell' : 'gear.head'));
  const rows = all.flatMap((h) => gearOf(s, h.id).map((g) => ({ h, g })));
  if (!rows.length) {
    el('p', 'note', parent, say('gear.none'));
    return;
  }
  el('p', 'note', parent, say(sell ? 'outfitter.sellNote' : 'gear.note'));
  const table = el('table', 'board-table gear-table', parent);
  for (const { h, g } of rows) {
    const tr = el('tr', '', table);
    const name = say(`gear.${g.kind}.${g.quality}`);
    el('td', '', tr, name.charAt(0).toUpperCase() + name.slice(1));
    el('td', 'note', tr, say(`gear.does.${g.kind}`, { n: OUTFITTER.bonus[g.quality] ?? 0 }));
    const who = el('td', 'gear-who', tr);
    for (const to of all) {
      const b = el('button', `small${to.id === h.id ? ' on' : ''}`, who, to.name);
      if (to.id === h.id) continue;
      const why = handRefused(s, h.id, to.id, g.kind, g.quality);
      b.disabled = why !== null;
      if (why) b.title = say(why);
      else b.addEventListener('click', () => command({ c: 'hand', from: h.id, to: to.id, kind: g.kind, quality: g.quality }));
    }
    if (!sell) continue;
    const td = el('td', '', tr);
    const bid = gearBid(s, g.kind, g.quality);
    const why = sellGearRefused(s, h.id, g.kind, g.quality);
    const b = el('button', 'small', td, bid === null ? say('outfitter.notWanted') : say('outfitter.sellBid', { price: marks(bid) }));
    b.disabled = why !== null;
    if (why) b.title = say(why);
    else b.addEventListener('click', () => command({ c: 'sellGear', from: h.id, kind: g.kind, quality: g.quality }));
  }
}
