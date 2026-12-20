// What the player is told (SPEC 5.2, 9.2, 7.9, 9.7, 10.5): a flame of theirs, or one they can see, starting to gutter
// (once), going out and why (drawn out or eaten too), being lit; the light order's end; why an order was refused; every
// line the party says, with who said it (by name only when the speaker can't be seen: a voice from the dark); and the
// fight: blows landed or not, a thing dropped, down, binding and bound, coming round, death, the end; a creature first
// seen, heard tapping (with no direction), feeding, fleeing; the wick beginning to draw, casting, or drawing nothing. A
// few quiet lines above the bearer's strip, the newest last, the older ones fading. A flame going out (not by hand),
// an order given that still stands, a creature first seen, and anyone falling drop running to turns: each told as
// its cause, so the page can leave out those the player has switched off (ui/settings.ts).
//
// What the hireling isn't in and can't see isn't told: a blow, a binding, a draw are told when the hireling gives or
// takes them or sees either end of them (or a flame of theirs is drawn on); one of the party going down, coming round,
// or dying is heard wherever they are. The line is the sim's (`why`); the page fills only its slots: {name} the
// event's body and {target} its target, as the log names a body (ui/party.ts `nameOf`), {place} a wound's place,
// {flame} the item's kind as the hands readout words it, {spell} the wick's word.
import { say } from '../content/text/index.ts';
import { creatureOf } from '../sim/creatures.ts';
import type { Event, GameState } from '../sim/state.ts';
import { nameOf } from './party.ts';

/** Lines kept on the page: a blow, its wound, and a fall can come in one turn. */
const KEEP = 5;

/** A line told: a text key, or one with its slots. */
export type Told = string | { key: string; slots: Record<string, string> };

/**
 * The party's stops that a line said in the same breath tells for itself: an order given stopped the hireling's walk
 * or follow, or a Wait's answer ended their standing.
 */
const SAID_BY = { order: ['party.stop.order', 'party.stop.halt'], reply: ['party.stop.done'] } as const;

/**
 * Why running drops to turns: something new seen (a creature first seen), an order given, a flame going out (not by
 * hand), anyone falling. The first two are settings; the hireling hurt, the third, is the page's (ui/settings.ts).
 */
export type Drop = 'seen' | 'order' | 'out' | 'fall';

/** What these events tell the player, and why running should drop to turns for them (none: it shouldn't). */
export function toldOf(s: GameState, events: readonly Event[], seen: (x: number, y: number) => boolean): { lines: Told[]; drop: Drop[] } {
  const me = s.hireling.body;
  const lines: Told[] = [];
  const drop: Drop[] = [];
  const why = (d: Drop) => {
    if (!drop.includes(d)) drop.push(d);
  };
  const told: string[] = [];
  for (const e of events) if (e.kind === 'said') told.push(...(e.order ? SAID_BY.order : e.reply ? SAID_BY.reply : []));
  for (const e of events) {
    if (e.kind === 'stopped') {
      if (e.body === me && e.why && !told.includes(e.why)) lines.push(e.why);
      continue;
    }
    if (e.kind === 'said') {
      const b = s.bodies[e.body]!;
      lines.push({ key: seen(b.x, b.y) ? 'party.page.said' : 'party.page.heard', slots: { name: nameOf(s, e.body), line: say(e.why) } });
      // Newly given and still standing: one done in the same breath (a Follow while following) asks nothing.
      const o = s.party.order;
      if (e.order && o?.by === e.body && o.line === e.why) why('order');
      continue;
    }
    if (e.kind !== 'gutter' && e.kind !== 'out' && e.kind !== 'lit') {
      const fight = toldFight(s, e, seen);
      if (fight) {
        lines.push(fight.line);
        if (fight.drop) why(fight.drop);
      }
      continue;
    }
    // Theirs, or one they can see.
    const at = s.items[e.item]!.at;
    const holder = e.body === null ? null : s.bodies[e.body]!;
    const visible = e.body === me || (at.on === 'floor' ? seen(at.x, at.y) : holder !== null && seen(holder.x, holder.y));
    if (!visible) continue;
    lines.push(e.why);
    if (e.kind === 'out' && e.cause !== 'hand') why('out');
  }
  return { lines, drop };
}

/**
 * Whether an event stops a held wait key, as it would stop a walk: an order said or a reply to one, a creature first
 * seen, the hireling hurt, or a flame of theirs guttering or going out. What drops running to turns (`toldOf`), and
 * the order standing changing (given, or settled: one done promptly is settled without a word), stop it too (the page).
 */
export function endsAWait(s: GameState, e: Event): boolean {
  const me = s.hireling.body;
  if (e.kind === 'said') return e.order !== undefined || e.reply !== undefined;
  if (e.kind === 'gutter' || e.kind === 'out' || e.kind === 'hurt') return e.body === me;
  return e.kind === 'sighted';
}

/** A body's tile is seen. */
const sees = (s: GameState, seen: (x: number, y: number) => boolean, body: number) => {
  const b = s.bodies[body];
  return b !== undefined && seen(b.x, b.y);
};

/** A flame item's kind as the hands readout words it. */
const flameWord = (s: GameState, item: number) => say(`hands.item.${s.items[item]!.kind}`);

/**
 * A fight's, a creature's, or the draw's event: its line with the slots filled, and why it drops running to turns, if
 * it does; or null where the hireling neither is in it nor sees it (nor, for one of the party, hears it).
 */
function toldFight(s: GameState, e: Event, seen: (x: number, y: number) => boolean): { line: Told; drop: Drop | null } | null {
  const me = s.hireling.body;
  const person = (body: number) => creatureOf(s, body) === null;
  const member = (body: number) => s.party.members.some((m) => m.body === body);
  const line = (key: string, slots: Record<string, string>, drop: Drop | null = null) => ({ line: { key, slots }, drop });
  const names = (body: number, target?: number) => ({ name: nameOf(s, body), ...(target !== undefined && target >= 0 ? { target: nameOf(s, target) } : {}) });
  const mine = (items: readonly number[]) => items.some((i) => {
    const at = s.items[i]!.at;
    return at.on !== 'floor' && at.body === me;
  });
  switch (e.kind) {
    case 'struck':
    case 'missed':
    case 'binding':
    case 'bound': {
      if (e.body !== me && e.target !== me && !sees(s, seen, e.body) && !sees(s, seen, e.target)) return null;
      return line(e.why, { ...names(e.body, e.target), ...('place' in e ? { place: say(`fight.place.${e.place}`) } : {}) });
    }
    case 'dropped':
      if (e.body !== me && !sees(s, seen, e.body)) return null;
      return line(e.why, { ...names(e.body), flame: flameWord(s, e.item) });
    case 'down':
    case 'died':
    case 'cameRound':
      if (e.body !== me && !member(e.body) && !sees(s, seen, e.body)) return null;
      // Anyone falling drops running to turns: a person going down, or dying where they stood.
      return line(e.why, { ...names(e.body), ...(e.kind === 'died' ? { place: say(`fight.place.${e.place}`) } : {}) }, e.kind !== 'cameRound' && person(e.body) ? 'fall' : null);
    case 'ended':
      return line(e.why, {});
    case 'sighted':
      return line(e.why, names(e.body), 'seen');
    case 'tapping':
      // Heard, not seen: the name of what it is, and nothing of where.
      return line(e.why, names(e.body));
    case 'feeding':
      if (!sees(s, seen, e.body) && !mine([e.item])) return null;
      return line(e.why, { ...names(e.body), flame: flameWord(s, e.item) });
    case 'fled':
      if (!sees(s, seen, e.body)) return null;
      return line(e.why, names(e.body));
    case 'drawing':
    case 'cast':
      if (!sees(s, seen, e.body) && !mine(e.items) && !(e.kind === 'cast' && e.target >= 0 && sees(s, seen, e.target))) return null;
      return line(e.why, {
        ...names(e.body, e.kind === 'cast' ? e.target : undefined),
        spell: say(`draw.spell.${e.spell}`),
        ...(e.items.length ? { flame: flameWord(s, e.items[0]!) } : {}),
      });
    case 'nothing':
      if (!sees(s, seen, e.body)) return null;
      return line(e.why, names(e.body));
    default:
      return null;
  }
}

/** The lines on the page: `tell` adds one, and only the last few stay. */
export function createLog(el: HTMLElement): { tell(line: Told): void; lines(): string[] } {
  return {
    tell(line) {
      const p = document.createElement('p');
      p.textContent = typeof line === 'string' ? say(line) : say(line.key, line.slots);
      el.append(p);
      while (el.children.length > KEEP) el.firstElementChild!.remove();
    },
    lines: () => [...el.children].map((p) => p.textContent ?? ''),
  };
}
