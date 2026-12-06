// The desk (SPEC 18.2, 18.6): the left panel is the captain's desk. Along its top, a shelf of the ship's books and
// papers (the logbook, the chart, the gazetteer, the notebook, the articles, the watch bill); a click picks one up
// as a loose paper (ui/loose.ts) or puts it down. Below, the desk top, where notes lie wherever they were dropped,
// one over another, a click bringing one to the top and picking it up. A note comes sealed in an envelope: a click
// opens it, the note comes out, and the empty envelope is left lying for the bin. A bar on the desk's right edge is
// the drawer: clicked (or `[` held) it slides out over the deck, and anything dragged into it lies where it falls, a
// click bringing it to the top. On the floor below the desk, the bin: a note or an envelope dropped in is crumpled
// and shows in it, a click on the crumple smoothing it back onto the desk; the bin goes ashore when she next docks,
// and a note in it then is gone for good. Where things lie is the player's, kept with the screen's layout for this
// run. The slip's place follows the sim's: in the drawer or the bin it is put away (no hints), and taken out at the
// captain's desk on the deck it is back on the desk top.
//
// Her post lies here too (SPEC 18.6): every letter picked up at a port (the lender's bills, a creditor's, a
// postmaster's, a postcard) is its own envelope on the desk top, sealed, with who sent it written on it. A click
// opens it and the letter is picked up to read (ui/letter.ts); after that it lies as a letter, to be kept in the
// drawer or dropped in the bin like any note. A letter is `letter-<n>`, its number in the run's post.

import { say } from '../content/text/text.ts';
import { accountsDue, unsorted } from '../sim/delivery.ts';
import { CAPTAIN } from '../sim/newGame.ts';
import type { Command, GameState } from '../sim/state.ts';
import { dropAt, SLOP } from './loose.ts';

/** The papers a thing on the desk opens. */
export const DESK_ITEMS = ['slip', 'postnote', 'contracts', 'logbook', 'ledger', 'chart', 'gazetteer', 'notebook', 'articles', 'bill'] as const;
export type DeskItem = (typeof DESK_ITEMS)[number];
/** The ship's books and papers: they stand on the shelf, go in the drawer, never in the bin. */
export const BOOKS: DeskItem[] = ['logbook', 'ledger', 'chart', 'gazetteer', 'notebook', 'articles', 'bill'];
/** Everything that lies about: the papers, and the envelopes notes came in. */
export const THINGS = [...DESK_ITEMS, 'envelope-slip'] as const;
export type ThingId = (typeof THINGS)[number];
/** A letter of her post: its number in `GameState.post`, which only ever grows. */
export type LetterId = `letter-${number}`;
type AnyId = ThingId | LetterId;
const isLetter = (id: string): id is LetterId => id.startsWith('letter-');
const letterNo = (id: LetterId): number => Number(id.slice(7));
/** A desk laid fresh on a run already going (an older layout, a scene): only the newest few letters still lie on it. */
export const LETTERS_KEPT = 3;

/**
 * The notes that came with the first job (SPEC 18.6): the shipper's slip and the postmaster's note, both in the
 * shipper's envelope; opened, they come out side by side. Each one's place in the sim (put away, gone) is told by its
 * command.
 */
type Note = 'slip' | 'postnote';
const NOTES: Record<Note, { x: number; y: number; there(s: GameState): boolean; away(s: GameState): boolean | null; command(away: boolean, gone?: boolean): Command }> = {
  slip: {
    x: 12, y: 14,
    there: (s) => !!s.first?.slip,
    away: (s) => (s.first?.slip ? s.first.slip.away : null),
    command: (away, gone) => ({ c: 'slip', away, ...(gone ? { gone } : {}) }),
  },
  postnote: {
    x: 36, y: 189,
    there: (s) => !!s.first?.post,
    away: (s) => (s.first?.post ? s.first.post.away : null),
    command: (away, gone) => ({ c: 'postNote', away, ...(gone ? { gone } : {}) }),
  },
};
const isNote = (id: string): id is Note => id === 'slip' || id === 'postnote';
/** The contracts in their clip (ui/contracts.ts): on the desk while any are held; never binned (they are owed). */
const CONTRACTS = { x: 24, y: 370 };
export type Where = 'shelf' | 'desk' | 'drawer' | 'bin';
export const WHERES: readonly Where[] = ['shelf', 'desk', 'drawer', 'bin'];

/** Where one thing lies: on the desk top or in the drawer at (x, y), stacked by z; in the bin since a time. */
export interface Thing {
  where: Where;
  x: number;
  y: number;
  z: number;
  /** A note still in its envelope. */
  sealed?: boolean;
  /** When it went in the bin, in game time. */
  binned?: number;
}

/** The desk's state, kept with the screen's layout. */
export interface DeskLayout {
  /** The run it is for: another run's desk is laid fresh. */
  run: string;
  things: Partial<Record<ThingId, Thing>>;
  /** Her post, by a letter's number: where it lies, or `gone` (binned, and the bin emptied). Not yet laid: undefined. */
  letters?: Record<string, Thing | 'gone'>;
  drawer: boolean;
}

export interface DeskDeps {
  /** The left panel, and the deck view's area beside it, where the drawer slides out. */
  panel: HTMLElement;
  beside: HTMLElement;
  layout: DeskLayout;
  keep(): void;
  /** Pick a paper up (open it), or whether it can be just now (the watch bill only under way). */
  open(item: DeskItem): void;
  canOpen(item: DeskItem, s: GameState): boolean;
  isOpen(item: DeskItem): boolean;
  close(item: DeskItem): void;
  command(cmd: Command): void;
  /** Her post (ui/letter.ts): pick a letter up by its number, put down the one that is up, and which is up (-1 none). */
  openLetter(n: number): void;
  closeLetter(): void;
  letterUp(): number;
  /** What a letter's envelope and face show: who it is from, its date, what it says, and whether it is a notice. */
  letterFace(s: GameState, n: number): { from: string; date: string; text: string; notice: boolean };
}

export interface Desk {
  /** Where the shipper's slip's face is drawn (ui/slip.ts) while it lies out of its envelope. */
  slipFace: HTMLElement;
  /** Where the postmaster's note's face is drawn (ui/postNote.ts). */
  postFace: HTMLElement;
  /** Where the clip of contracts' face is drawn (ui/contracts.ts). */
  contractsFace: HTMLElement;
  update(s: GameState, hint: string | null): void;
  /** Put a paper in the drawer or the bin (an open paper dropped there): false if it can't go. */
  put(item: DeskItem, where: 'drawer' | 'bin'): boolean;
  /** The same for the letter that is up. */
  putLetter(where: 'drawer' | 'bin'): boolean;
  toggleDrawer(): void;
  /** The slip still sealed in its envelope: its hints wait until it is opened. */
  sealed(): boolean;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
}

const isBook = (id: string) => (BOOKS as string[]).includes(id);
const isPaper = (id: string): id is DeskItem => (DESK_ITEMS as readonly string[]).includes(id);

/**
 * The numbers of the letters that lie about (on the desk, in the drawer, in the bin): every one of her post she
 * has picked up that hasn't gone out with the bin. The first time a desk sees a run (`letters` not yet laid), all
 * but the newest few she already had are gone.
 */
export function lettersOut(post: readonly { read: boolean }[], L: DeskLayout): number[] {
  const got: number[] = [];
  post.forEach((l, n) => {
    if (l.read) got.push(n);
  });
  if (!L.letters) {
    L.letters = {};
    for (const n of got.slice(0, Math.max(0, got.length - LETTERS_KEPT))) L.letters[n] = 'gone';
  }
  return got.filter((n) => L.letters![n] !== 'gone');
}

/** The bin goes ashore when she docks (`dockedAt`, or null under way): a letter binned before that is gone. True if any went. */
export function emptyLetters(L: DeskLayout, dockedAt: number | null): boolean {
  let any = false;
  for (const [n, t] of Object.entries(L.letters ?? {})) {
    if (t === 'gone' || t.where !== 'bin' || t.binned === undefined || dockedAt === null || dockedAt <= t.binned) continue;
    L.letters![n] = 'gone';
    any = true;
  }
  return any;
}

export function createDesk(d: DeskDeps): Desk {
  const L = d.layout;
  const shelf = el('div', 'desk-shelf', d.panel);
  shelf.dataset.drop = 'shelf';
  const top = el('div', 'desk-spread', d.panel);
  top.dataset.drop = 'desk';
  const floor = el('div', 'desk-floor', d.panel);
  const bin = el('div', 'bin', floor);
  bin.dataset.drop = 'bin';
  bin.title = say('desk.bin');
  const crumples = el('div', 'crumples', bin);
  el('span', 'bin-front', bin);
  // The shoebox beside the bin (SPEC 10.3, 18.6): the papers waiting for the accounts, a pencilled tag when they
  // are due; a click sends the captain to her desk on the deck to do them.
  const shoebox = el('button', 'shoebox', floor);
  const shoeCount = el('span', 'shoebox-count', shoebox);
  const shoeDue = el('span', 'shoebox-due', shoebox, say('desk.accountsDue'));
  shoebox.addEventListener('click', () => {
    if (last && unsorted(last) > 0) d.command({ c: 'accounts', who: CAPTAIN });
  });
  const drawer = el('div', 'drawer-box', d.beside);
  drawer.dataset.drop = 'drawer';
  const bar = el('button', 'drawer-bar', d.beside);
  bar.dataset.drop = 'drawer';
  bar.title = say('desk.drawer');
  el('span', 'drawer-handle', bar);
  el('span', 'drawer-name', bar, say('desk.drawerName'));
  const slipFace = el('div', 'slip-face');
  const postFace = el('div', 'slip-face post-face');
  const contractsFace = el('div', 'slip-face contracts-face');
  /** The contracts seen so far: a new one brings the clip to the top of the desk. */
  let heldIds = '';
  const faces: Record<Note, HTMLElement> = { slip: slipFace, postnote: postFace };
  let last: GameState | null = null;
  const lastAway: Record<Note, boolean | null> = { slip: null, postnote: null };
  let hinted: string | null = null;
  let key = '';

  const topZ = () => Math.max(0, ...THINGS.map((t) => L.things[t]?.z ?? 0), ...Object.values(L.letters ?? {}).map((t) => (t === 'gone' ? 0 : t.z))) + 1;
  /**
   * The letters lying about: every one she has picked up that hasn't gone out with the bin. The first time a
   * desk sees a run, all but the newest few she already had are gone.
   */
  const letters = (s: GameState): LetterId[] => {
    const laid = !!L.letters;
    const out = lettersOut(s.post, L);
    if (!laid) d.keep();
    return out.map((n): LetterId => `letter-${n}`);
  };
  const all = (s: GameState): AnyId[] => [...THINGS, ...letters(s)];
  /** The slip still in the shipper's envelope: the postmaster's note is in there with it. */
  const inEnvelope = (s: GameState) => NOTES.slip.there(s) && L.things.slip?.sealed === true;
  const present = (id: AnyId, s: GameState) =>
    isLetter(id)
      ? true
      : id === 'postnote'
      ? NOTES.postnote.there(s) && !inEnvelope(s)
      : isNote(id)
        ? NOTES[id].there(s)
        : id === 'contracts'
          ? s.contracts.length > 0
          : id === 'envelope-slip'
            ? !!L.things[id]
            : true;
  /** A thing's state, laid fresh if it has none: the books on the shelf, a new note sealed on the desk. */
  const thing = (id: AnyId): Thing => {
    if (isLetter(id)) {
      const n = letterNo(id);
      const had = (L.letters ??= {})[n];
      if (had && had !== 'gone') return had;
      // A new letter: sealed, on top, somewhere in the middle of the desk, no two quite in the same place.
      const fresh: Thing = { where: 'desk', x: 10 + ((n * 37) % 50), y: 150 + ((n * 53) % 160), z: topZ(), sealed: true };
      L.letters[n] = fresh;
      return fresh;
    }
    let t = L.things[id];
    if (!t) {
      const n = isNote(id) ? NOTES[id] : null;
      // Only the slip is sealed: the postmaster's note comes out of its envelope with it.
      const at = id === 'contracts' ? CONTRACTS : { x: n?.x ?? 12, y: n?.y ?? 14 };
      t = isBook(id) ? { where: 'shelf', x: 0, y: 0, z: 0 } : { where: 'desk', ...at, z: topZ(), sealed: id === 'slip' && !last?.first?.slip?.done.some(Boolean) };
      L.things[id] = t;
    }
    return t;
  };
  const redraw = () => {
    key = '';
    if (last) draw(last);
  };

  /** Move a thing: false if it can't go there (a book in the bin). */
  const move = (id: AnyId, to: Where, x?: number, y?: number): boolean => {
    if (to === 'bin' && (isBook(id) || id === 'contracts')) return false;
    // A book dropped on the desk top goes back on the shelf; a note on the shelf lies on the desk top.
    let where = to;
    if (where === 'desk' && isBook(id)) where = 'shelf';
    else if (where === 'shelf' && !isBook(id)) where = 'desk';
    const t = thing(id);
    const was = t.where;
    t.where = where;
    t.z = topZ();
    if (x !== undefined && y !== undefined) {
      t.x = Math.round(x);
      t.y = Math.round(y);
    } else if (where === 'drawer' || where === 'desk') {
      // Somewhere near the top, a little askew: wherever it lands.
      t.x = 6 + ((t.z * 37) % 40);
      t.y = 8 + ((t.z * 23) % 60);
    }
    if (where === 'bin') t.binned = last?.time ?? 0;
    else delete t.binned;
    if (isPaper(id) && where !== 'shelf' && where !== 'desk' && d.isOpen(id)) d.close(id);
    if (isLetter(id) && where !== 'desk' && d.letterUp() === letterNo(id)) d.closeLetter();
    if (isNote(id) && (was === 'desk') !== (where === 'desk')) {
      lastAway[id] = where !== 'desk';
      d.command(NOTES[id].command(where !== 'desk'));
    }
    d.keep();
    redraw();
    return true;
  };

  /** A thing's look: a book's face and name, a note's face, an envelope (sealed or not), or a crumple. */
  const face = (id: AnyId, parent: HTMLElement, s: GameState) => {
    const t = thing(id);
    const b = el('div', 'desk-thing', parent);
    b.dataset.thing = id;
    if (t.where === 'bin') {
      b.className = 'crumple';
      b.title = say('desk.crumple');
      return;
    }
    if (isLetter(id)) {
      const f = d.letterFace(s, letterNo(id));
      b.classList.toggle('notice', f.notice);
      if (t.sealed) {
        // The back of an envelope: the flap, the seal, and the sender's name along the bottom.
        b.classList.add('thing-envelope', 'sealed', 'thing-letter');
        el('span', 'envelope-flap', b);
        el('span', 'envelope-seal', b);
        el('span', 'envelope-from', b, f.from);
        b.title = say('desk.letterSealed', { from: f.from });
      } else {
        b.classList.add('note', 'note-letter');
        b.classList.toggle('up', d.letterUp() === letterNo(id));
        const page = el('div', 'slip-face letter-face', b);
        el('div', 'slip-head', page, f.from);
        el('div', 'slip-progress', page, f.date);
        el('div', 'letter-start', page, f.text);
        b.title = say('desk.letter', { from: f.from });
      }
    } else if (isNote(id) && !t.sealed) {
      b.classList.add('note', `note-${id}`);
      b.appendChild(faces[id]);
      b.title = say('slip.read');
    } else if (id === 'contracts') {
      b.classList.add('note', 'note-contracts');
      el('span', 'clip', b);
      b.appendChild(contractsFace);
    } else if (isNote(id) || id === 'envelope-slip') {
      b.classList.add('thing-envelope');
      b.classList.toggle('sealed', !!t.sealed);
      el('span', 'envelope-flap', b);
      if (t.sealed) el('span', 'envelope-seal', b);
      b.title = say(t.sealed ? 'desk.sealed' : 'desk.envelope');
    } else {
      b.classList.add(`thing-${id}`);
      el('span', 'thing-face', b);
      el('span', 'thing-name', b, say(`desk.thing.${id}`));
      b.title = say(`desk.thing.${id}`);
    }
    if (isPaper(id)) {
      b.classList.toggle('up', d.isOpen(id));
      b.classList.toggle('idle', !d.canOpen(id, s));
    }
    b.classList.toggle('hinted', id === 'bill' && hinted === 'bill');
    if (t.where === 'desk' || t.where === 'drawer') Object.assign(b.style, { left: `${t.x}px`, top: `${t.y}px`, zIndex: String(t.z) });
  };

  const draw = (s: GameState) => {
    shelf.replaceChildren();
    top.replaceChildren();
    drawer.replaceChildren();
    crumples.replaceChildren();
    for (const id of all(s)) {
      if (!present(id, s)) continue;
      const w = thing(id).where;
      face(id, w === 'shelf' ? shelf : w === 'desk' ? top : w === 'drawer' ? drawer : crumples, s);
    }
    d.beside.classList.toggle('drawer-out', L.drawer);
    bin.classList.toggle('full', crumples.childElementCount > 0);
  };

  // Presses on things: a click opens, brings to the top, or smooths a crumple back; a drag moves it anywhere.
  let press: { id: AnyId; pid: number; x: number; y: number; dx: number; dy: number; ghost: HTMLElement | null; from: HTMLElement } | null = null;
  let swallow = false;
  const onDown = (e: PointerEvent) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-thing]');
    if (!t || e.button !== 0) return;
    const r = t.getBoundingClientRect();
    press = { id: t.dataset.thing as AnyId, pid: e.pointerId, x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, ghost: null, from: t };
  };
  d.panel.addEventListener('pointerdown', onDown);
  d.beside.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', (e) => {
    if (!press || e.pointerId !== press.pid) return;
    if (!press.ghost) {
      if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < SLOP) return;
      const r = press.from.getBoundingClientRect();
      press.ghost = press.from.cloneNode(true) as HTMLElement;
      press.ghost.classList.add('desk-ghost');
      Object.assign(press.ghost.style, { width: `${r.width}px`, height: `${r.height}px`, margin: '0' });
      document.body.appendChild(press.ghost);
      press.from.classList.add('lifted');
    }
    press.ghost.style.left = `${e.clientX - press.dx}px`;
    press.ghost.style.top = `${e.clientY - press.dy}px`;
    const over = dropAt(e);
    for (const t of document.querySelectorAll('.drop-over')) if (t !== over) t.classList.remove('drop-over');
    over?.classList.add('drop-over');
  });
  window.addEventListener('pointerup', (e) => {
    if (!press || e.pointerId !== press.pid) return;
    const p = press;
    press = null;
    for (const t of document.querySelectorAll('.drop-over')) t.classList.remove('drop-over');
    if (!p.ghost) return;
    p.ghost.remove();
    p.from.classList.remove('lifted');
    // The click the browser sends after the drag's release isn't one; it comes before anything queued now.
    swallow = true;
    window.setTimeout(() => (swallow = false), 0);
    const t = dropAt(e);
    if (!t) return;
    const where = t.dataset.drop as Where;
    // Where it lands on the desk top or in the open drawer: under the pointer, as it was held.
    const lands = where === 'desk' || (where === 'drawer' && t === drawer);
    const box = (where === 'drawer' ? drawer : top).getBoundingClientRect();
    const x = Math.max(0, Math.min(box.width - 40, e.clientX - p.dx - box.left));
    const y = Math.max(0, Math.min(box.height - 30, e.clientY - p.dy - box.top));
    move(p.id, where, lands ? x : undefined, lands ? y : undefined);
  });
  const onClick = (e: MouseEvent) => {
    const at = (e.target as HTMLElement).closest<HTMLElement>('[data-thing]');
    if (swallow) {
      swallow = false;
      if (at) {
        e.stopPropagation();
        e.preventDefault();
      }
      return;
    }
    if (!at || !last) return;
    e.stopPropagation();
    const id = at.dataset.thing as AnyId;
    const t = thing(id);
    if (t.where === 'bin') {
      move(id, 'desk');
      return;
    }
    t.z = topZ();
    if (isLetter(id)) {
      // On the desk top a click opens the envelope and picks the letter up, or puts it down; in the drawer it
      // only comes to the top, as any paper there does.
      const n = letterNo(id);
      if (t.where === 'desk') {
        if (t.sealed) {
          delete t.sealed;
          d.openLetter(n);
        } else if (d.letterUp() === n) d.closeLetter();
        else d.openLetter(n);
      }
    } else if (t.sealed && id === 'slip') {
      // Opened: the slip comes out a little below, the postmaster's note (if any) under it to one side, and the
      // empty envelope is left where it lay.
      t.sealed = false;
      L.things['envelope-slip'] = { where: 'desk', x: t.x, y: t.y, z: t.z };
      if (NOTES.postnote.there(last)) L.things.postnote = { where: 'desk', x: Math.min(t.x + 24, 60), y: t.y + 175, z: topZ() };
      t.x = Math.min(t.x + 8, 40);
      t.y += 30;
      t.z = topZ();
      d.open('slip');
    } else if (t.where !== 'drawer' && isPaper(id)) {
      if (d.isOpen(id)) d.close(id);
      else if (d.canOpen(id, last)) d.open(id);
    }
    d.keep();
    redraw();
  };
  d.panel.addEventListener('click', onClick, true);
  d.beside.addEventListener('click', onClick, true);

  const toggleDrawer = () => {
    L.drawer = !L.drawer;
    d.keep();
    redraw();
  };
  bar.addEventListener('click', toggleDrawer);

  return {
    slipFace,
    postFace,
    contractsFace,
    toggleDrawer,
    sealed: () => !!last?.first?.slip && thing('slip').sealed === true,
    put: (item, where) => move(item, where),
    putLetter: (where) => {
      const n = d.letterUp();
      return n >= 0 && L.letters?.[n] !== 'gone' && move(`letter-${n}`, where);
    },
    update(s, hint) {
      last = s;
      hinted = hint;
      // A note follows the sim: taken out at the desk on the deck, it is back on the desk top; put away some
      // other way (an old save's pocket), it is in the drawer.
      for (const id of ['slip', 'postnote'] as const) {
        const away = NOTES[id].away(s);
        if (away === null || away === lastAway[id]) continue;
        const t = thing(id);
        if (!away && t.where !== 'desk') {
          t.where = 'desk';
          t.z = topZ();
          delete t.binned;
        }
        if (away && t.where === 'desk') {
          t.where = 'drawer';
          t.z = topZ();
        }
        lastAway[id] = away;
        d.keep();
      }
      // A contract taken: the clip comes to the top of the desk, wherever it was.
      const ids = s.contracts.map((j) => j.id).join(',');
      if (ids !== heldIds) {
        const fresh = s.contracts.some((j) => !heldIds.split(',').includes(String(j.id)));
        if (fresh && heldIds !== '' && s.contracts.length) {
          const t = thing('contracts');
          t.where = 'desk';
          t.z = topZ();
          d.keep();
        }
        heldIds = ids || '-';
      }
      // The bin goes ashore when she next docks after something went in: gone for good.
      for (const id of THINGS) {
        const t = L.things[id];
        if (!t || t.where !== 'bin' || t.binned === undefined || s.ship.docked === null || s.ship.dockedAt <= t.binned) continue;
        delete L.things[id];
        if (isNote(id) && NOTES[id].there(s)) d.command(NOTES[id].command(true, true));
        d.keep();
      }
      if (emptyLetters(L, s.ship.docked === null ? null : s.ship.dockedAt)) d.keep();
      // A letter picked up since the desk was last looked at: laid on top, and kept.
      for (const id of letters(s)) {
        if (L.letters![letterNo(id)]) continue;
        thing(id);
        d.keep();
      }
      const up = d.letterUp();
      const k = [
        all(s).map((id) => {
          if (!present(id, s)) return '-';
          const t = thing(id);
          const open = isPaper(id) ? `${d.isOpen(id) ? '^' : ''}${d.canOpen(id, s) ? '' : '!'}` : isLetter(id) ? `${id}${up === letterNo(id) ? '^' : ''}` : '';
          return `${t.where}${t.x},${t.y},${t.z}${t.sealed ? 's' : ''}${open}`;
        }).join(';'),
        L.drawer,
        hint === 'bill',
      ].join('|');
      const n = unsorted(s);
      const due = accountsDue(s);
      // Written only when they change: this runs every frame.
      if (shoeCount.textContent !== String(n)) shoeCount.textContent = String(n);
      shoebox.classList.toggle('due', due);
      shoebox.classList.toggle('empty', n === 0);
      if (shoeDue.hidden === due) shoeDue.hidden = !due;
      const shoeTitle = n ? say('desk.shoebox', { n }) : say('desk.shoeboxEmpty');
      if (shoebox.title !== shoeTitle) shoebox.title = shoeTitle;
      if (k === key) return;
      key = k;
      draw(s);
    },
  };
}
