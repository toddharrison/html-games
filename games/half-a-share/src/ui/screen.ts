// M0's screen (SPEC 12.7, 12.2): the strips laid on the dark at the window's edges, over a darkening only, with no
// panel, frame, or bar behind anything. Bottom left, the bearer: one picture of the hireling from behind (left hand,
// figure, right hand and hook, belt, spare light), with a caption under each hand and, when there is something to say,
// under the figure, and each key's button beside what it acts on (ui/keys.ts); the log above it. Bottom right, the
// party: F, then a face each, their name and the old foot words under it, the order's words under its speaker's name.
// Top right, the clock: the turn, its buttons, and settings beside them. In a narrow window the party sits above the
// bearer, under the log. The pictures are small canvases at their art size, shown at a whole number of screen pixels
// to an art pixel (`layoutOf`), painted each frame by `Pictures`; the words and buttons are elements, built again only
// when what they say changes. The view keeps the hireling in the clear between the strips (`layoutOf` `keep`).

import { say } from '../content/text/index.ts';
import type { GameState } from '../sim/state.ts';
import { captionsOf } from './hands.ts';
import { type ClockNow, keysShown, type Shown, type Spot } from './keys.ts';
import { type Box, button, el, faceWordsOf } from './party.ts';

/**
 * What paints the strips' pictures (the seam for render/bearer.ts and render/faces.ts): `changed` after every change
 * of state; each frame, the bearer into its canvas, and each face (by member, in `s.party.members` order) into its
 * own, at `now` (the frame's time, ms), still when `calm` (less motion).
 */
export interface Pictures {
  changed(): void;
  bearer(g: CanvasRenderingContext2D, now: number, calm: boolean): void;
  face(g: CanvasRenderingContext2D, member: number, now: number, calm: boolean): void;
}

/** Pictures that draw nothing: the strips' places, until the real ones are wired in. */
export const STAND_IN: Pictures = { changed() {}, bearer() {}, face() {} };

/** The pictures' sizes in art pixels: the bearer's (the figure from art pixel 24 to 56, the left hand before it), a face's. */
export const BEARER = { w: 128, h: 40, figure: 24, right: 56 } as const;
export const FACE = { w: 24, h: 24 } as const;

/** Page pixels: the window's margin, the gap between things, the least width for a hand's caption and a face's, the figure's words. */
const SPACE = { margin: 10, gap: 10, hand: 120, face: 120, figureWords: 260 } as const;
/** The least width of clear view kept between the strips for the hireling, before the party goes above the bearer. */
const CLEAR = 160;

/** Where everything goes in a window: page pixels, but `scale` (page pixels an art pixel, whole). */
export interface Layout {
  scale: number;
  /** The party above the bearer, at the left, rather than at the right. */
  narrow: boolean;
  /** Before the bearer's picture, so the left hand's caption has room. */
  pad: number;
  bearer: number;
  party: number;
  face: number;
  /** The clear view between the strips, left to right, and the point the hireling is kept at (window pixels). */
  clear: { left: number; right: number };
  keep: { x: number; y: number };
}

/**
 * The layout of a window `w` × `h` with the view starting `top` pixels down. The pictures' scale is whole: 3 at
 * 1280 × 800 and below, 4 at 1920 × 1080, at most 5. The hireling is kept in the middle of the clear view between the
 * strips, at the view's middle height, which no strip reaches: so they are never under one.
 */
export function layoutOf(w: number, h: number, top: number): Layout {
  const scale = Math.max(3, Math.min(5, Math.floor(Math.min(w / 420, h / 260))));
  const pad = Math.max(0, SPACE.hand - BEARER.figure * scale);
  const bearer = pad + BEARER.w * scale;
  const face = Math.max(SPACE.face, FACE.w * scale + 16);
  const party = 3 * face + 2 * SPACE.gap;
  const narrow = SPACE.margin * 2 + bearer + party + CLEAR > w;
  const left = SPACE.margin + (narrow ? Math.max(bearer, party) : bearer) + SPACE.gap;
  const right = narrow ? w : w - SPACE.margin - party - SPACE.gap;
  return { scale, narrow, pad, bearer, party, face, clear: { left, right }, keep: { x: Math.round((left + right) / 2), y: Math.round(top + (h - top) / 2) } };
}

/** A small canvas for a picture at its art size, shown pixelated; it takes clicks, so one on a picture does nothing. */
function picture(cls: string, w: number, h: number): CanvasRenderingContext2D {
  const c = el('canvas', cls);
  c.width = w;
  c.height = h;
  return c.getContext('2d')!;
}

export interface Screen {
  /** Lay it all out for the window as it is now; returns where the view should keep the hireling (CSS pixels from the canvas's corner). */
  fit(): { x: number; y: number };
  /** Show what the state and the clock say now: built again only where it changed. */
  show(s: GameState, clock: ClockNow): void;
  /** Each frame: the turn and the clock's words, and the pictures painted. */
  draw(s: GameState, clock: ClockNow, now: number, calm: boolean): void;
  /** The strips and the log, CSS pixels from the canvas's corner: what speech keeps clear of. */
  boxes(): Box[];
}

/**
 * The screen in `root` (the page's elements: `.top .clock`, `.stack.left` with `.log`, `.stack.right`, `.dusk`), over
 * `canvas`. `press` is a key's press and let go, for its button; `settings` toggles the settings box.
 */
export function createScreen(root: HTMLElement, canvas: HTMLCanvasElement, s: GameState, pictures: Pictures, press: (code: string) => void, settings: () => void): Screen {
  const clockBox = root.querySelector<HTMLElement>('.clock')!;
  const left = root.querySelector<HTMLElement>('.stack.left')!;
  const right = root.querySelector<HTMLElement>('.stack.right')!;
  const log = root.querySelector<HTMLElement>('.log')!;
  const dusk = root.querySelector<HTMLElement>('.dusk')!;
  const voices = root.querySelector<HTMLElement>('.voices');

  const turn = el('span', 'turn');
  const clockKeys = el('span', 'keys');
  const gear = button(say('screen.settings'), settings);
  clockBox.replaceChildren(turn, clockKeys, gear);

  const bearer = el('section', 'bearer');
  const bearerArt = picture('picture', BEARER.w, BEARER.h);
  const bearerWords = el('div', 'words');
  bearer.append(bearerArt.canvas, bearerWords);
  left.append(bearer);

  const party = el('section', 'party');
  const follow = el('div', 'follow');
  const row = el('div', 'faces');
  const faces = s.party.members.map(() => {
    const box = el('div', 'member');
    const art = picture('picture', FACE.w, FACE.h);
    const words = el('div', 'words');
    box.append(art.canvas, words);
    return { box, art, words };
  });
  row.append(...faces.map((f) => f.box));
  party.append(follow, row);

  let layout = layoutOf(window.innerWidth, window.innerHeight, canvas.offsetTop);
  /** What each part last showed, to build it again only when that changes. */
  const was = { bearer: '', party: '', clock: '' };

  const keyButton = (k: Shown) => {
    const b = button(k.label, () => press(k.code));
    b.dataset.key = k.code;
    if (k.dim) b.classList.add('dim');
    if (k.on) b.classList.add('on');
    return b;
  };
  const keysAt = (keys: readonly Shown[], at: Spot) => {
    const row = el('div', 'keys');
    row.append(...keys.filter((k) => k.at === at).map(keyButton));
    return row;
  };
  const lines = (cls: string, words: readonly string[]) => words.map((w) => el('div', cls, w));

  const buildBearer = (s: GameState, keys: readonly Shown[]) => {
    const c = captionsOf(s);
    const sig = JSON.stringify([c, keys.filter((k) => k.at !== 'party' && k.at !== 'clock'), layout.scale]);
    if (sig === was.bearer) return;
    was.bearer = sig;
    const k = layout.scale;
    const col = (cls: string, width: number) => {
      const e = el('div', `col ${cls}`);
      e.style.width = `${width}px`;
      return e;
    };
    const l = col('left', layout.pad + (BEARER.figure * k));
    l.append(...lines('cap', c.left), keysAt(keys, 'left'));
    const f = col('figure', (BEARER.right - BEARER.figure) * k);
    f.append(keysAt(keys, 'figure'), ...lines('cap', c.crawl ? [c.crawl] : []));
    const r = col('right', (BEARER.w - BEARER.right) * k);
    r.append(...lines('cap', c.right), keysAt(keys, 'right'), ...lines('cap', c.hook), keysAt(keys, 'hook'));
    const row = el('div', 'cols');
    row.append(l, f, r);
    const parts: HTMLElement[] = [row];
    if (c.figure) {
      // Under the figure, centred on it as far as the strip allows.
      const wide = Math.min(layout.bearer, SPACE.figureWords);
      const mid = layout.pad + ((BEARER.figure + BEARER.right) / 2) * k;
      const words = el('div', 'cap you', c.figure);
      words.style.width = `${wide}px`;
      words.style.marginLeft = `${Math.max(0, Math.min(layout.bearer - wide, mid - wide / 2))}px`;
      parts.push(words);
    }
    bearerWords.replaceChildren(...parts);
  };

  const buildParty = (s: GameState, keys: readonly Shown[]) => {
    const words = faceWordsOf(s);
    const sig = JSON.stringify([words, keys.filter((k) => k.at === 'party'), layout.scale]);
    if (sig === was.party) return;
    was.party = sig;
    follow.replaceChildren(keysAt(keys, 'party'));
    words.forEach((w, i) => {
      const f = faces[i]!;
      f.box.classList.toggle('speaker', w.order !== null);
      f.words.replaceChildren(el('div', 'name', w.name), el('div', 'cap', w.words), ...(w.order ? [el('div', 'order', w.order)] : []));
    });
  };

  const buildClock = (keys: readonly Shown[]) => {
    const sig = JSON.stringify(keys.filter((k) => k.at === 'clock'));
    if (sig === was.clock) return;
    was.clock = sig;
    clockKeys.replaceChildren(...keys.filter((k) => k.at === 'clock').map(keyButton));
  };

  const place = () => {
    const k = layout.scale;
    bearer.style.width = `${layout.bearer}px`;
    const art = bearerArt.canvas.style;
    art.width = `${BEARER.w * k}px`;
    art.height = `${BEARER.h * k}px`;
    art.marginLeft = `${layout.pad}px`;
    party.style.width = `${layout.party}px`;
    for (const f of faces) {
      f.box.style.width = `${layout.face}px`;
      f.art.canvas.style.width = f.art.canvas.style.height = `${FACE.w * k}px`;
    }
    // Narrow, the party goes above the bearer, under the log.
    if (layout.narrow) left.insertBefore(party, bearer);
    else right.append(party);
    left.style.width = `${layout.narrow ? Math.max(layout.bearer, layout.party) : layout.bearer}px`;
    if (voices) {
      voices.style.left = `${layout.clear.left}px`;
      voices.style.right = `${window.innerWidth - layout.clear.right}px`;
    }
    was.bearer = was.party = '';
  };

  return {
    fit() {
      layout = layoutOf(window.innerWidth, window.innerHeight, canvas.offsetTop);
      place();
      return { x: layout.keep.x - canvas.offsetLeft, y: layout.keep.y - canvas.offsetTop };
    },
    show(s, clock) {
      const ended = s.end !== null;
      bearer.hidden = party.hidden = dusk.hidden = gear.hidden = ended;
      const keys = keysShown(s, clock);
      buildBearer(s, keys);
      buildParty(s, keys);
      buildClock(keys);
      dusk.style.height = `${Math.max(left.offsetHeight, right.offsetHeight) + 40}px`;
    },
    draw(s, clock, now, calm) {
      const key = clock.held ? 'core.clock.paused' : clock.mode === 'turns' ? 'core.clock.turns' : clock.pace === 2 ? 'core.clock.running2' : 'core.clock.running';
      const t = say(key, { n: s.turn });
      if (turn.textContent !== t) turn.textContent = t;
      if (s.end) return;
      pictures.bearer(bearerArt, now, calm);
      faces.forEach((f, i) => pictures.face(f.art, i, now, calm));
    },
    boxes() {
      const c = canvas.getBoundingClientRect();
      return [log, bearer, party].filter((e) => !e.hidden && e.offsetHeight > 0).map((e) => {
        const r = e.getBoundingClientRect();
        return { left: r.left - c.left, top: r.top - c.top, right: r.right - c.left, bottom: r.bottom - c.top };
      });
    },
  };
}
