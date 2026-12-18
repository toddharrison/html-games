// The party on the page (SPEC 7.9, 12.2, 12.6, 12.7): what they say shown over the speaker, an order brightest of
// their lines and standing while it stands, with nothing to press under it (the player acts it out: SPEC 7.4), a voice
// from the dark shown at the view's top with nothing of where it came from; and under each face of the party's strip
// (ui/screen.ts), their name, what each thinks of the hireling in a few plain words or, when it is the news, how they
// are (down, out cold, bound, up again, dead, gone up), and the order's words under whoever's order stands. F follows
// them; its button is on the party's strip. Every word is in the text table.

import { say } from '../content/text/index.ts';
import type { Command } from '../sim/commands.ts';
import { creatureOf } from '../sim/creatures.ts';
import { partyNow } from '../sim/party.ts';
import type { Event, GameState } from '../sim/state.ts';

/** What the party's one key asks of the sim: F follows them. No key answers an order. */
export const PARTY_KEYS = {
  KeyF: { c: 'followParty' },
} as const satisfies Record<string, Command>;
export type PartyKey = keyof typeof PARTY_KEYS;

/** A spoken line, unless it is the order standing, stays this long: both a few turns and a few seconds (tuning). */
export const STAY = { turns: 4, ms: 3500 } as const;

/** Lines shown over one speaker at most. */
const MOST = 3;

/** A line heard: who said it (a body), its text key, and the turn and the time (ms) it was heard. */
export interface Heard {
  body: number;
  why: string;
  turn: number;
  at: number;
}

/** What shows over one speaker: their lines (text keys, oldest first), the order standing last if it is theirs (`order`). */
export interface Bubble {
  body: number;
  lines: string[];
  order: boolean;
}

/**
 * What shows over each speaker now: the lines heard within `STAY` (turns and time both), and the order standing,
 * which stays while it stands. Speakers in the order they last spoke. Once the expedition has ended, none.
 */
export function bubblesOf(s: GameState, heard: readonly Heard[], now: number): Bubble[] {
  // Ended, nothing more is said, nor any order answered.
  if (s.end) return [];
  const o = s.party.order;
  const out: Bubble[] = [];
  const of = (body: number) => {
    let b = out.find((x) => x.body === body);
    if (!b) out.push((b = { body, lines: [], order: false }));
    return b;
  };
  for (const h of heard) {
    if (o && h.body === o.by && h.why === o.line) continue;
    if (s.turn - h.turn < STAY.turns || now - h.at < STAY.ms) of(h.body).lines.push(h.why);
  }
  if (o) {
    const b = of(o.by);
    b.lines.push(o.line);
    b.order = true;
  }
  for (const b of out) b.lines = b.lines.slice(-MOST);
  return out;
}

/** A body as the log names it: one of the party by name, a creature by the hirelings' name for its kind ("a tapper"). */
export function nameOf(s: GameState, body: number): string {
  const m = s.party.members.find((x) => x.body === body);
  if (m) return say(`party.name.${m.who}`);
  const c = creatureOf(s, body);
  return c ? say(`creatures.name.${c.kind}`) : '';
}

/**
 * The captions under each face (SPEC 12.7), in `s.party.members` order: the name; the old foot line's words for them
 * without it: what they think of the hireling, and that they can't see, if so ("thinks well of you, and can't see"), or
 * how they are, when that is the news: gone up, dead, down (out cold, or bound and waiting to come round), or up again
 * after it; and, under the name of whoever's order stands, the order's words. Never a number.
 */
export function faceWordsOf(s: GameState): { name: string; words: string; order: string | null }[] {
  const o = s.party.order;
  return partyNow(s).map((m) => {
    const name = nameOf(s, m.body);
    const b = s.bodies[m.body]!;
    const words = say(`party.foot.${m.tone}`);
    // Each line is the old foot line's, "{name} ...", said here without the name.
    const key = m.up ? 'hands.party.up'
      : m.dead ? 'hands.party.dead'
      : m.down ? (b.cold ? 'hands.party.cold' : b.boundAt >= 0 ? 'hands.party.bound' : 'party.foot.down')
      : b.cameRound ? 'hands.party.round'
      : m.seeing === 'none' ? 'party.foot.blind' : 'party.foot.member';
    return { name, words: say(key, { name: '', words }).trim(), order: o && o.by === m.body ? say(o.line) : null };
  });
}

// ---- On the page ----

/** A box on the page, CSS pixels. */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  e.textContent = text;
  return e;
}

/** A button for a key that doesn't take the keyboard's focus (so Space and the keys stay the page's). */
export function button(label: string, press: () => void): HTMLButtonElement {
  const e = el('button', 'answer', label);
  e.type = 'button';
  e.tabIndex = -1;
  e.addEventListener('mousedown', (ev) => ev.preventDefault());
  e.addEventListener('click', press);
  return e;
}

/**
 * The speech on the page, over `layer` (the element the view's canvas sits in): `heard` takes a turn's events, `show`
 * puts each speaker's lines over where they are drawn (`placeOf`: over their head, page pixels from the canvas's
 * corner; or null where they aren't drawn: then at the view's top, named, and nothing more), every frame. `now` is
 * the page's time in ms. `avoid` are the strips (CSS pixels from the canvas's corner): a speaker's lines that would be
 * under one go up above it, or, with no room above, beside it.
 */
export function createSpeech(
  layer: HTMLElement,
  canvas: HTMLCanvasElement,
): {
  heard(s: GameState, events: readonly Event[], now: number): void;
  show(s: GameState, placeOf: (body: number) => { x: number; y: number } | null, now: number, avoid?: readonly Box[]): void;
} {
  let heard: Heard[] = [];
  const dark = el('div', 'voices');
  layer.append(dark);
  /** Each speaker's element, and what it shows (to build it again only when that changes). */
  const shown = new Map<number, { e: HTMLElement; was: string }>();
  return {
    heard(s, events, now) {
      for (const e of events) if (e.kind === 'said') heard.push({ body: e.body, why: e.why, turn: s.turn, at: now });
    },
    show(s, placeOf, now, avoid = []) {
      const bubbles = bubblesOf(s, heard, now);
      heard = heard.filter((h) => bubbles.some((b) => b.body === h.body && b.lines.includes(h.why)));
      for (const [body, x] of shown) {
        if (!bubbles.some((b) => b.body === body)) {
          x.e.remove();
          shown.delete(body);
        }
      }
      const over: { e: HTMLElement; x: number; y: number }[] = [];
      for (const b of bubbles) {
        const at = placeOf(b.body);
        const was = JSON.stringify([b.lines, b.order, at === null]);
        let x = shown.get(b.body);
        if (!x || x.was !== was) {
          const e = el('div', at ? 'said' : 'said dark');
          if (!at) e.append(el('div', 'who', say('party.page.dark', { name: nameOf(s, b.body) })));
          // The order standing, last of its speaker's lines, reads brightest of all.
          b.lines.forEach((l, i) => e.append(el('div', b.order && i === b.lines.length - 1 ? 'line order' : 'line', say(l))));
          x?.e.remove();
          (at ? layer : dark).append(e);
          x = { e, was };
          shown.set(b.body, x);
        }
        // The order's own first, so it keeps its place over its speaker.
        if (at) over[b.order ? 'unshift' : 'push']({ e: x.e, ...at });
      }
      // Over each figure's head, kept inside the view; one that would cover another already placed, or a strip, goes up
      // above it.
      const placed: Box[] = [];
      for (const o of over) {
        const w = o.e.offsetWidth;
        const h = o.e.offsetHeight;
        let mid = Math.max(4 + w / 2, Math.min(canvas.clientWidth - 4 - w / 2, o.x));
        let bottom = o.y;
        for (let hit = true, n = 0; hit && n < 20; n++) {
          hit = false;
          for (const p of [...placed, ...avoid]) {
            if (mid - w / 2 < p.right && mid + w / 2 > p.left && bottom - h < p.bottom && bottom > p.top) {
              // Up above what it would cover; with no room there (a strip reaching the view's top), beside it.
              if (p.top - 3 - h >= 4) bottom = p.top - 3;
              else mid = p.right + 3 + w / 2;
              hit = true;
            }
          }
          bottom = Math.max(h + 4, bottom);
        }
        placed.push({ left: mid - w / 2, right: mid + w / 2, top: bottom - h, bottom });
        o.e.style.left = `${mid}px`;
        o.e.style.top = `${bottom + canvas.offsetTop}px`;
      }
    },
  };
}
