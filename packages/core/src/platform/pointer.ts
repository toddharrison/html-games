// The pointer on a game's canvas: a press that wanders less than a small slop is a click, one that wanders
// further is a drag that pans (and is no click); the wheel zooms at the pointer (a trackpad pinch arrives as a
// wheel with Ctrl). Positions are in the element's CSS pixels. Deadhead's `ui/camera.ts` gestures, without its
// camera: what a pan or a zoom does is the game's.

/** CSS pixels a press may wander before it is a drag. */
export const DRAG_SLOP = 5;

/** Has a press moved far enough from where it started to be a drag? */
export function movedPast(dx: number, dy: number, slop = DRAG_SLOP): boolean {
  return dx * dx + dy * dy >= slop * slop;
}

/** The zoom factor for one wheel event: over 1 zooms in. Lines and pages come from notched wheels. */
export function wheelFactor(deltaY: number, deltaMode: number, ctrlKey: boolean): number {
  const unit = deltaMode === 1 ? 16 : deltaMode === 2 ? 400 : 1;
  const k = ctrlKey ? 0.01 : 0.0015;
  return Math.exp(-deltaY * unit * k);
}

export interface PointerHandlers {
  /** A left press and release that stayed within the slop. */
  click?(x: number, y: number, e: PointerEvent): void;
  /** A drag (any button) moved by (dx, dy) since the last call. */
  pan?(dx: number, dy: number): void;
  /** The wheel: zoom by `factor` keeping (x, y) where it is. */
  zoom?(factor: number, x: number, y: number): void;
  /** The pointer moved with no button down (for what is under it). */
  move?(x: number, y: number): void;
  /** The pointer left the element. */
  leave?(): void;
}

/** Listen on `el`; returns a function that stops listening. */
export function bindPointer(el: HTMLElement, on: PointerHandlers): () => void {
  const local = (e: { clientX: number; clientY: number }) => {
    const r = el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  let press: { id: number; button: number; x: number; y: number; dragging: boolean } | null = null;

  const onDown = (e: PointerEvent) => {
    if (press || e.button > 2) return;
    const p = local(e);
    press = { id: e.pointerId, button: e.button, x: p.x, y: p.y, dragging: false };
    if (e.button !== 0) e.preventDefault();
    el.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    const p = local(e);
    if (!press) {
      on.move?.(p.x, p.y);
      return;
    }
    if (press.id !== e.pointerId) return;
    const dx = p.x - press.x;
    const dy = p.y - press.y;
    if (!press.dragging && !movedPast(dx, dy)) return;
    press.dragging = true;
    press.x = p.x;
    press.y = p.y;
    on.pan?.(dx, dy);
  };
  const onUp = (e: PointerEvent) => {
    if (!press || press.id !== e.pointerId) return;
    const was = press;
    press = null;
    if (!was.dragging && was.button === 0) {
      const p = local(e);
      on.click?.(p.x, p.y, e);
    }
  };
  const onCancel = (e: PointerEvent) => {
    if (press && press.id === e.pointerId) press = null;
  };
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const p = local(e);
    on.zoom?.(wheelFactor(e.deltaY, e.deltaMode, e.ctrlKey), p.x, p.y);
  };
  const onLeave = () => {
    if (!press) on.leave?.();
  };
  const onContext = (e: Event) => e.preventDefault();

  el.addEventListener('pointerdown', onDown);
  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerup', onUp);
  el.addEventListener('pointercancel', onCancel);
  el.addEventListener('pointerleave', onLeave);
  el.addEventListener('wheel', onWheel, { passive: false });
  el.addEventListener('contextmenu', onContext);
  return () => {
    el.removeEventListener('pointerdown', onDown);
    el.removeEventListener('pointermove', onMove);
    el.removeEventListener('pointerup', onUp);
    el.removeEventListener('pointercancel', onCancel);
    el.removeEventListener('pointerleave', onLeave);
    el.removeEventListener('wheel', onWheel);
    el.removeEventListener('contextmenu', onContext);
  };
}
