// The party on the page (SPEC 7.9, 12.2, 12.6; M0's stand-in for item 12's party strip): what they say shown over the
// speaker, an order with its two answers as buttons (Enter does it, N refuses), a voice from the dark shown at the
// view's top with nothing of where it came from, and a foot line of what each of the three thinks of the hireling in
// a few plain words, or, when it is the news, how they are (down, out cold, bound, up again, dead, gone up). F follows
// them; its button is at the end of the foot line. Every word is in the text table.

import { say } from '../content/text/index.ts';
import { type Command, refusal } from '../sim/commands.ts';
import { creatureOf } from '../sim/creatures.ts';
import { partyNow } from '../sim/party.ts';
import type { Event, GameState } from '../sim/state.ts';

/** What each party key asks of the sim. */
export const PARTY_KEYS = {
  KeyF: { c: 'followParty' },
  Enter: { c: 'obey' },
  KeyN: { c: 'refuse' },
} as const satisfies Record<string, Command>;
export type PartyKey = keyof typeof PARTY_KEYS;

/** A spoken line, unless it is the order standing, stays this long: both a few turns and a few seconds (tuning). */
export const STAY = { turns: 4, ms: 3500 } as const;

/** Lines shown over one speaker at most. */
const MOST = 3;

/** An answer to the order standing: its key, its label's text key, the command, and why the sim won't take it now (or null). */
export interface Answer {
  key: PartyKey;
  label: string;
  cmd: Command;
  why: string | null;
}

/** The answers to the order standing: Enter, named for what it does, and N. None when no order stands. */
export function answersOf(s: GameState): Answer[] {
  const o = s.party.order;
  if (!o) return [];
  const answer = (key: 'Enter' | 'KeyN', label: string): Answer => ({ key, label, cmd: PARTY_KEYS[key], why: refusal(s, PARTY_KEYS[key]) });
  return [answer('Enter', `party.answer.${o.kind}`), answer('KeyN', 'party.answer.refuse')];
}

/** A line heard: who said it (a body), its text key, and the turn and the time (ms) it was heard. */
export interface Heard {
  body: number;
  why: string;
  turn: number;
  at: number;
}

/** What shows over one speaker: their lines (text keys, oldest first), the order standing last if it is theirs, with its answers. */
export interface Bubble {
  body: number;
  lines: string[];
  answers: Answer[];
}

/**
 * What shows over each speaker now: the lines heard within `STAY` (turns and time both), and the order standing,
 * which stays while it stands. Speakers in the order they last spoke.
 */
export function bubblesOf(s: GameState, heard: readonly Heard[], now: number): Bubble[] {
  const o = s.party.order;
  const out: Bubble[] = [];
  const of = (body: number) => {
    let b = out.find((x) => x.body === body);
    if (!b) out.push((b = { body, lines: [], answers: [] }));
    return b;
  };
  for (const h of heard) {
    if (o && h.body === o.by && h.why === o.line) continue;
    if (s.turn - h.turn < STAY.turns || now - h.at < STAY.ms) of(h.body).lines.push(h.why);
  }
  if (o) {
    const b = of(o.by);
    b.lines.push(o.line);
    b.answers = answersOf(s);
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
 * The foot line, a phrase for each of the three: what they think of the hireling, and that they can't see, if so; or
 * how they are, when that is the news: gone up, dead, down (out cold, or bound and waiting to come round), or up
 * again after it.
 */
export function footOf(s: GameState): string[] {
  return partyNow(s).map((m) => {
    const name = nameOf(s, m.body);
    const b = s.bodies[m.body]!;
    const words = say(`party.foot.${m.tone}`);
    if (s.party.members.find((x) => x.body === m.body)!.up) return say('hands.party.up', { name });
    if (m.dead) return say('hands.party.dead', { name });
    if (m.down) return say(b.cold ? 'hands.party.cold' : b.boundAt >= 0 ? 'hands.party.bound' : 'party.foot.down', { name });
    if (b.cameRound) return say('hands.party.round', { name, words });
    return say(m.seeing === 'none' ? 'party.foot.blind' : 'party.foot.member', { name, words });
  });
}

// ---- On the page ----

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  e.textContent = text;
  return e;
}

/** A button for a key that doesn't take the keyboard's focus (so Enter stays the page's), dimmed if the sim won't take it now. */
export function button(label: string, dim: boolean, press: () => void): HTMLButtonElement {
  const e = el('button', dim ? 'answer dim' : 'answer', label);
  e.type = 'button';
  e.tabIndex = -1;
  e.addEventListener('mousedown', (ev) => ev.preventDefault());
  e.addEventListener('click', press);
  return e;
}

/** Write the foot line into its element: each of the three, then F's button when F would be taken. */
export function showParty(box: HTMLElement, s: GameState, press: (key: PartyKey) => void): void {
  const line = footOf(s).map((t) => el('span', 'slot', t));
  if (refusal(s, PARTY_KEYS.KeyF) === null) line.push(button(say('party.answer.followParty'), false, () => press('KeyF')));
  box.replaceChildren(...line);
}

/**
 * The speech on the page, over `layer` (the element the view's canvas sits in): `heard` takes a turn's events, `show`
 * puts each speaker's lines over where they are drawn (`placeOf`: over their head, page pixels from the canvas's
 * corner; or null where they aren't drawn: then at the view's top, named, and nothing more), every frame. `now` is
 * the page's time in ms.
 */
export function createSpeech(
  layer: HTMLElement,
  canvas: HTMLCanvasElement,
  press: (key: PartyKey) => void,
): {
  heard(s: GameState, events: readonly Event[], now: number): void;
  show(s: GameState, placeOf: (body: number) => { x: number; y: number } | null, now: number): void;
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
    show(s, placeOf, now) {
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
        const was = JSON.stringify([b.lines, b.answers.map((a) => a.why === null), at === null]);
        let x = shown.get(b.body);
        if (!x || x.was !== was) {
          const e = el('div', at ? 'said' : 'said dark');
          if (!at) e.append(el('div', 'who', say('party.page.dark', { name: nameOf(s, b.body) })));
          // The order standing, last of its speaker's lines, reads brightest of all.
          b.lines.forEach((l, i) => e.append(el('div', b.answers.length && i === b.lines.length - 1 ? 'line order' : 'line', say(l))));
          if (b.answers.length) {
            const row = el('div', 'answers');
            for (const a of b.answers) row.append(button(say(a.label), a.why !== null, () => press(a.key)));
            e.append(row);
          }
          x?.e.remove();
          (at ? layer : dark).append(e);
          x = { e, was };
          shown.set(b.body, x);
        }
        // The order's own first, so it keeps its place over its speaker.
        if (at) over[b.answers.length ? 'unshift' : 'push']({ e: x.e, ...at });
      }
      // Over each figure's head, kept inside the view; one that would cover another already placed goes up above it.
      const placed: { left: number; right: number; top: number; bottom: number }[] = [];
      for (const o of over) {
        const w = o.e.offsetWidth;
        const h = o.e.offsetHeight;
        const mid = Math.max(4 + w / 2, Math.min(canvas.clientWidth - 4 - w / 2, o.x));
        let bottom = o.y;
        for (let hit = true; hit; ) {
          hit = false;
          for (const p of placed) {
            if (mid - w / 2 < p.right && mid + w / 2 > p.left && bottom - h < p.bottom && bottom > p.top) {
              bottom = p.top - 3;
              hit = true;
            }
          }
        }
        bottom = Math.max(h + 4, bottom);
        placed.push({ left: mid - w / 2, right: mid + w / 2, top: bottom - h, bottom });
        o.e.style.left = `${mid}px`;
        o.e.style.top = `${bottom + canvas.offsetTop}px`;
      }
    },
  };
}
