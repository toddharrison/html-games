// Zooming and panning the deck view (SPEC 18.2, 18.3): the wheel zooms at the cursor (a trackpad pinch
// comes as a wheel with ctrl), two fingers pinch, + and - zoom at the centre; a middle or right drag pans,
// as does a left drag that starts on empty space, and the arrow keys; Home or a double-click on empty space
// fits every deck again. The camera is UI state: the maths is in render/camera.ts.

import { centreOn, FIT, panBy, zoomAt, type Camera, type Viewport } from '../render/camera.ts';

export interface CameraDeps {
  canvas: HTMLCanvasElement;
  viewport(): Viewport;
  camera(): Camera;
  set(c: Camera): void;
  /** Nothing of the ship under this canvas point: a left drag here pans, a double-click fits. */
  empty(px: number, py: number): boolean;
}

export interface CameraControl {
  /** True once, for the click that ends a drag, so it isn't taken as a click on the deck. */
  swallowClick(): boolean;
  /** Keys: true if the camera took it. */
  key(e: KeyboardEvent): boolean;
  centre(deck: number, x: number, y: number): void;
  dispose(): void;
}

/** Pixels a left press may wander before it is a drag. */
const DRAG_SLOP = 5;
/** Screen pixels an arrow key pans. */
const KEY_PAN = 96;
const KEY_ZOOM = 1.25;

export function bindCamera(d: CameraDeps): CameraControl {
  const c = d.canvas;
  const local = (e: { clientX: number; clientY: number }) => {
    const r = c.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const update = (f: (v: Viewport, cam: Camera) => Camera) => d.set(f(d.viewport(), d.camera()));

  let drag: { id: number; x: number; y: number; moved: boolean; pans: boolean } | null = null;
  let swallow = false;
  const touches: Record<number, { x: number; y: number }> = {};
  let pinch: { dist: number } | null = null;

  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const p = local(e);
    // Lines and pages come from mice with notches; pixels from trackpads. A pinch is a wheel with ctrl.
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
    const k = e.ctrlKey ? 0.01 : 0.0015;
    update((v, cam) => zoomAt(v, cam, Math.exp(-e.deltaY * unit * k), p.x, p.y));
  };

  const onDown = (e: PointerEvent) => {
    if (e.pointerType === 'touch') {
      touches[e.pointerId] = local(e);
      const ids = Object.keys(touches);
      if (ids.length === 2) {
        const [a, b] = ids.map((i) => touches[Number(i)]!);
        pinch = { dist: Math.hypot(a!.x - b!.x, a!.y - b!.y) };
        drag = null;
        return;
      }
    }
    const p = local(e);
    const pans = e.button === 1 || e.button === 2;
    if (e.button !== 0 && !pans) return;
    if (e.button === 0 && !d.empty(p.x, p.y)) return;
    drag = { id: e.pointerId, x: p.x, y: p.y, moved: false, pans };
    if (pans) e.preventDefault();
    c.setPointerCapture(e.pointerId);
  };

  const onMove = (e: PointerEvent) => {
    if (e.pointerType === 'touch' && touches[e.pointerId]) {
      touches[e.pointerId] = local(e);
      const ids = Object.keys(touches);
      if (pinch && ids.length === 2) {
        const [a, b] = ids.map((i) => touches[Number(i)]!);
        const dist = Math.hypot(a!.x - b!.x, a!.y - b!.y);
        if (pinch.dist > 0 && dist > 0) update((v, cam) => zoomAt(v, cam, dist / pinch!.dist, (a!.x + b!.x) / 2, (a!.y + b!.y) / 2));
        pinch.dist = dist;
        return;
      }
    }
    if (!drag || drag.id !== e.pointerId) return;
    const p = local(e);
    const dx = p.x - drag.x;
    const dy = p.y - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < DRAG_SLOP) return;
    drag.moved = true;
    drag.x = p.x;
    drag.y = p.y;
    update((v, cam) => panBy(v, cam, dx, dy));
  };

  const onUp = (e: PointerEvent) => {
    if (e.pointerType === 'touch') {
      delete touches[e.pointerId];
      if (Object.keys(touches).length < 2) pinch = null;
    }
    if (drag && drag.id === e.pointerId) {
      if (drag.moved && !drag.pans) swallow = true;
      drag = null;
    }
  };

  const onDouble = (e: MouseEvent) => {
    const p = local(e);
    if (d.empty(p.x, p.y)) d.set(FIT);
  };
  const onContext = (e: MouseEvent) => e.preventDefault();
  // A middle press would start the browser's autoscroll.
  const onMouseDown = (e: MouseEvent) => {
    if (e.button === 1) e.preventDefault();
  };

  c.addEventListener('wheel', onWheel, { passive: false });
  c.addEventListener('pointerdown', onDown);
  c.addEventListener('pointermove', onMove);
  c.addEventListener('pointerup', onUp);
  c.addEventListener('pointercancel', onUp);
  c.addEventListener('dblclick', onDouble);
  c.addEventListener('contextmenu', onContext);
  c.addEventListener('mousedown', onMouseDown);

  return {
    swallowClick() {
      const s = swallow;
      swallow = false;
      return s;
    },
    key(e) {
      const v = d.viewport();
      const mid = { x: v.width / 2, y: v.height / 2 };
      switch (e.key) {
        case '+':
        case '=':
          update((vp, cam) => zoomAt(vp, cam, KEY_ZOOM, mid.x, mid.y));
          return true;
        case '-':
        case '_':
          update((vp, cam) => zoomAt(vp, cam, 1 / KEY_ZOOM, mid.x, mid.y));
          return true;
        case 'Home':
          d.set(FIT);
          return true;
        case 'ArrowLeft':
          update((vp, cam) => panBy(vp, cam, KEY_PAN, 0));
          return true;
        case 'ArrowRight':
          update((vp, cam) => panBy(vp, cam, -KEY_PAN, 0));
          return true;
        case 'ArrowUp':
          update((vp, cam) => panBy(vp, cam, 0, KEY_PAN));
          return true;
        case 'ArrowDown':
          update((vp, cam) => panBy(vp, cam, 0, -KEY_PAN));
          return true;
      }
      return false;
    },
    centre(deck, x, y) {
      update((v, cam) => centreOn(v, cam, deck, x, y));
    },
    dispose() {
      c.removeEventListener('wheel', onWheel);
      c.removeEventListener('pointerdown', onDown);
      c.removeEventListener('pointermove', onMove);
      c.removeEventListener('pointerup', onUp);
      c.removeEventListener('pointercancel', onUp);
      c.removeEventListener('dblclick', onDouble);
      c.removeEventListener('contextmenu', onContext);
      c.removeEventListener('mousedown', onMouseDown);
    },
  };
}
