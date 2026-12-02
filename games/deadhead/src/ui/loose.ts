// Loose papers (SPEC 18.2, 18.6): what is picked up off the desk (the chart, the books, the articles, the watch
// bill, the shipper's slip) lies over the screen as a loose paper. It opens in the middle of the deck view the
// first time and where it was left after; it drags by any part that isn't a control (a press that moves a few
// pixels; a press that doesn't is a click); the one touched last lies on top; dropped on the desk's drawer or bin,
// it is put away there; double-clicked, or clicked again on the desk, it is put back down. The game goes on while
// papers are out.

/** Where a paper was left, in the screen's pixels (x below 0: not yet, so the middle of the deck view). */
export interface PaperPlace {
  x: number;
  y: number;
}

export interface LooseDeps {
  /** What the paper lies over, its top-left the origin. */
  screen: HTMLElement;
  /** The deck view's box in the screen. */
  deck(): { x: number; y: number; w: number; h: number };
  place: PaperPlace;
  keep(): void;
  /** Dropped on the drawer or the bin: true if it went in (the paper is then put down by the caller). */
  dropOn(where: 'drawer' | 'bin'): boolean;
  /** Double-clicked: put back down where it was picked up from (the desk or the shelf). */
  putDown(): void;
}

/** Pixels of a paper that stay in the window however far it is dragged, and how far a press moves to be a drag. */
const KEEP = 60;
export const SLOP = 4;
/** What a press on starts no drag: the paper's controls and the chart's face. */
const CONTROLS = 'button, a, input, select, textarea, canvas, label, [data-click]';

/** The loose papers, in the order they were touched: the last lies on top (z 11 up, under the port's papers). */
const stack: HTMLElement[] = [];
function raise(root: HTMLElement): void {
  const i = stack.indexOf(root);
  if (i >= 0) stack.splice(i, 1);
  stack.push(root);
  stack.forEach((r, k) => (r.style.zIndex = String(11 + k)));
}

/** Make an overlay's paper loose. `root` is the overlay (shown and hidden by its own code), `paper` the sheet in it. */
export function makeLoose(root: HTMLElement, paper: HTMLElement, d: LooseDeps): void {
  root.classList.add('loose-overlay');
  paper.classList.add('loose-paper');

  const place = () => {
    const sw = d.screen.clientWidth;
    const sh = d.screen.clientHeight;
    const w = paper.offsetWidth;
    const h = paper.offsetHeight;
    if (d.place.x < 0) {
      const b = d.deck();
      d.place.x = Math.max(8, Math.min(sw - w - 8, b.x + (b.w - w) / 2));
      // Below the top bar, in the middle of the deck view if it fits.
      d.place.y = Math.max(8, Math.min(sh - h - 8, b.y + Math.max(8, (b.h - h) / 2)));
    }
    d.place.x = Math.round(Math.max(KEEP - w, Math.min(sw - KEEP, d.place.x)));
    d.place.y = Math.round(Math.max(0, Math.min(sh - KEEP, d.place.y)));
    paper.style.left = `${d.place.x}px`;
    paper.style.top = `${d.place.y}px`;
  };

  // Shown: placed and on top.
  new MutationObserver(() => {
    if (root.hidden) return;
    raise(root);
    place();
  }).observe(root, { attributes: true, attributeFilter: ['hidden'] });
  new ResizeObserver(() => !root.hidden && place()).observe(d.screen);

  let press: { id: number; x: number; y: number; dx: number; dy: number; moving: boolean } | null = null;
  paper.addEventListener('pointerdown', (e) => {
    raise(root);
    if (e.button !== 0 || (e.target as HTMLElement).closest(CONTROLS)) return;
    press = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: e.clientX - d.place.x, dy: e.clientY - d.place.y, moving: false };
  });
  paper.addEventListener('pointermove', (e) => {
    if (!press || e.pointerId !== press.id) return;
    if (!press.moving) {
      if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < SLOP) return;
      press.moving = true;
      try {
        paper.setPointerCapture(e.pointerId);
      } catch {
        // A pointer the page can't hold (a synthetic one): the drag still follows it while it is over the paper.
      }
      paper.classList.add('held');
    }
    d.place.x = e.clientX - press.dx;
    d.place.y = e.clientY - press.dy;
    place();
    const over = dropAt(e);
    for (const t of document.querySelectorAll('.drop-over')) if (t !== over) t.classList.remove('drop-over');
    over?.classList.add('drop-over');
  });
  const end = (e: PointerEvent) => {
    if (!press || e.pointerId !== press.id) return;
    const moved = press.moving;
    press = null;
    paper.classList.remove('held');
    for (const t of document.querySelectorAll('.drop-over')) t.classList.remove('drop-over');
    if (!moved) return;
    const t = dropAt(e);
    if (t && d.dropOn(t.dataset.drop as 'drawer' | 'bin')) return;
    d.keep();
  };
  paper.addEventListener('pointerup', end);
  paper.addEventListener('pointercancel', end);
  // A double-click on the paper (not on a control) puts it back down; the word it selected is let go.
  paper.addEventListener('dblclick', (e) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest(CONTROLS)) return;
    window.getSelection()?.removeAllRanges();
    d.putDown();
  });
}

/** Somewhere a thing can be put under the pointer (`data-drop`: the shelf, the desk top, the drawer, the bin), if any. */
export function dropAt(e: PointerEvent): HTMLElement | null {
  for (const el of document.elementsFromPoint(e.clientX, e.clientY)) {
    const t = (el as HTMLElement).closest<HTMLElement>('[data-drop]');
    if (t) return t;
  }
  return null;
}
