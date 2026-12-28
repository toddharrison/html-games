// The picture desk's page: a game's pictures, one large in its colours, its heights, the old picture, and lit, or a
// whole family at once at the game's scale, lit; by a sun the user swings round and raises and lowers (or sets to
// the game's times of day), and a lamp he drags across them, in the game's look or another. The lit view is the open
// layer's own picture of the scene lit (its `colors` given), so what is seen is what the game draws.

import { createOpenLayer, type OpenFrame, type OpenLook } from '../webgl/open-layer.ts';
import type { OpenLight } from '../webgl/open.ts';
import { type DeskContent, type DeskEntry, type DeskFamily, type DeskPicture, type FamilyPage, handsOld, layFamily, levelOf, type Placed, sceneOf, sunOf } from './scene.ts';

/** What the desk shows, all of it settable (`PictureDesk.set`). */
export interface DeskState {
  /** The family open, by name, and the picture in it, by name. */
  family: string;
  picture: string;
  /** One picture large, or the whole family at the game's scale. */
  view: 'picture' | 'family';
  /** The family's page, from 0. */
  page: number;
  /** The time of day the sun's colour, strength, and sky are from, by the game's name for it. */
  time: string;
  /** The sun's bearing (clockwise from up the picture) and elevation, in degrees. Set with `time` alone, the time's own. */
  bearing: number;
  elevation: number;
  /**
   * Where the lamp stands, in whole pixels of the view: of the picture (its top-left corner 0, 0; less than 0 or past
   * its size on the ground round it) in the picture view, of the page in the family view. Null, no lamp.
   */
  lamp: { x: number; y: number } | null;
  /** The lamp's height over the ground, in the game's pixels. */
  lampZ: number;
  look: OpenLook;
}

/** The desk once open: what it shows, and how a script drives it. */
export interface PictureDesk {
  /** Whether it has WebGL2 (without it, nothing is lit: the colours, heights, and old pictures still show). */
  readonly ready: boolean;
  readonly state: Readonly<DeskState>;
  /** Change what it shows (as the controls would) and draw it. */
  set(p: Partial<DeskState>): void;
  /** Where on the screen (client pixels) the middle of the view's pixel (x, y) is: for a script to drag the lamp there. */
  where(x: number, y: number): [number, number];
}

/** Game pixels of ground round and between a family's pictures, for their shadows. */
const GAP = 16;
/** In the picture view, the ground round the picture: this share of its longer side, and at least `PAD_LEAST`. */
const PAD = 0.6;
const PAD_LEAST = 16;
/** The picture view's lit stretch is shown at most this many screen pixels a game pixel. */
const MOST = 16;
const LOOKS: readonly OpenLook[] = ['stepped', 'soft', 'smooth'];

const STYLE = `
.ld { color: #bba; font: 13px/1.4 ui-monospace, Menlo, monospace; padding: 8px 12px; }
.ld h1 { font-size: 14px; margin: 0 0 6px; color: #dda; }
.ld-bar { display: flex; flex-wrap: wrap; gap: 6px 14px; align-items: center; margin-bottom: 6px; }
.ld-bar label { display: inline-flex; gap: 4px; align-items: center; }
.ld button, .ld select { font: inherit; background: #222; color: #ccb; border: 1px solid #554; border-radius: 2px; padding: 1px 6px; }
.ld button.on { background: #554; color: #fff; }
.ld input[type=range] { width: 130px; }
.ld-note { color: #f96; }
.ld-stage { display: flex; flex-wrap: wrap; gap: 12px; align-items: flex-start; }
.ld figure { margin: 0; }
.ld figcaption { color: #887; margin-bottom: 2px; }
.ld canvas { image-rendering: pixelated; display: block; }
.ld-small { display: flex; flex-direction: column; gap: 8px; align-items: flex-start; }
.ld-small canvas { background: repeating-conic-gradient(#2a2a2a 0 25%, #1c1c1c 0 50%) 0 0 / 16px 16px; }
.ld-lit { position: relative; cursor: crosshair; touch-action: none; }
.ld-lamp { position: absolute; width: 14px; height: 14px; margin: -9px 0 0 -9px; border: 2px solid rgba(255,255,255,0.85); border-radius: 50%; pointer-events: none; }
.ld-help { color: #776; margin-top: 6px; }
`;

/**
 * Open the picture desk in `parent` on a game's pictures (`DeskContent`). A game's page is a few lines: build its
 * content and call this; put what it returns on `window` (as `lightDesk`) for scripts.
 */
export function openPictureDesk(parent: HTMLElement, content: DeskContent): PictureDesk {
  const times = Object.keys(content.times);
  const entries = new Map<DeskFamily, readonly DeskEntry[]>();
  const familyOf = (name: string) => content.families.find((f) => f.name === name) ?? content.families[0];
  const entriesOf = (f: DeskFamily | undefined): readonly DeskEntry[] => {
    if (!f) return [];
    let e = entries.get(f);
    if (!e) entries.set(f, (e = typeof f.pictures === 'function' ? f.pictures() : f.pictures));
    return e;
  };
  const deg = (r: number) => (r * 180) / Math.PI;
  const first = content.times[times[0]!]!;
  const state: DeskState = {
    family: content.families[0]?.name ?? '',
    picture: entriesOf(content.families[0])[0]?.name ?? '',
    view: 'picture',
    page: 0,
    time: times[0]!,
    bearing: deg(first.bearing),
    elevation: deg(first.elevation),
    lamp: null,
    lampZ: content.lamp.z,
    look: content.look,
  };

  // ---- The page ----
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, string> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] => {
    const e = Object.assign(document.createElement(tag), props);
    e.append(...kids);
    return e;
  };
  const style = el('style', { textContent: STYLE });
  const familySel = el('select');
  const pictureSel = el('select');
  const viewBtns = (['picture', 'family'] as const).map((v) => el('button', { textContent: v === 'picture' ? 'one picture' : 'the whole family' }));
  const prevBtn = el('button', { textContent: '◀' });
  const nextBtn = el('button', { textContent: '▶' });
  const timeBtns = times.map((t) => el('button', { textContent: t }));
  const bearingIn = el('input', { type: 'range', min: '0', max: '359', step: '1' });
  const elevationIn = el('input', { type: 'range', min: '1', max: '90', step: '1' });
  const bearingOut = el('span');
  const elevationOut = el('span');
  const lampBtn = el('button', { textContent: 'lamp' });
  const lampIn = el('input', { type: 'range', min: '1', max: String(Math.round(content.top * 1.5)), step: '1' });
  const lampOut = el('span');
  const lookBtns = LOOKS.map((l) => el('button', { textContent: l }));
  const note = el('div', { className: 'ld-note' });
  const status = el('div');
  const lit = el('canvas');
  const lampMark = el('div', { className: 'ld-lamp' });
  const litWrap = el('div', { className: 'ld-lit' }, lit, lampMark);
  const litFig = el('figure', {}, el('figcaption', { textContent: 'lit' }), litWrap);
  const colorsCv = el('canvas');
  const heightsCv = el('canvas');
  const oldCv = el('canvas');
  const oldCap = el('figcaption');
  const oldFig = el('figure', {}, oldCap, oldCv);
  const small = el(
    'div',
    { className: 'ld-small' },
    el('figure', {}, el('figcaption', { textContent: 'colours' }), colorsCv),
    el('figure', {}, el('figcaption', { textContent: `heights (black the ground, white ${content.top}; blue: open air under)` }), heightsCv),
    oldFig,
  );
  const stage = el('div', { className: 'ld-stage' }, litFig, small);
  const root = el(
    'div',
    { className: 'ld' },
    el('h1', { textContent: `${content.title}: the picture desk` }),
    el('div', { className: 'ld-bar' }, el('label', {}, 'family', familySel), el('label', {}, 'picture', pictureSel), ...viewBtns, prevBtn, nextBtn),
    el(
      'div',
      { className: 'ld-bar' },
      el('span', {}, 'sun', ...timeBtns),
      el('label', {}, 'round', bearingIn, bearingOut),
      el('label', {}, 'up', elevationIn, elevationOut),
      el('span', {}, lampBtn),
      el('label', {}, 'lamp height', lampIn, lampOut),
      el('span', {}, 'look', ...lookBtns),
    ),
    note,
    status,
    stage,
    el(
      'div',
      { className: 'ld-help' },
      'Drag on the lit view to move the lamp (double-click a picture of a family to open it) · 1–9 the times of day · ←/→ picture (or page) · ↑/↓ family · F one picture or the family · L lamp · V look',
    ),
  );
  parent.append(style, root);
  for (const f of content.families) familySel.append(el('option', { value: f.name, textContent: f.name }));

  const layer = createOpenLayer(lit);
  if (!layer) {
    const what = handsOld(entries.values()) ? 'the colours, the heights, and the old pictures are' : 'the colours and the heights are';
    note.textContent = `This browser has no WebGL2, so nothing can be lit here: ${what} shown, and the lit view shows the colours unlit.`;
  }

  // ---- What is shown: the stretch of ground and the pictures on it, worked out when the view changes ----
  interface Shown {
    key: string;
    w: number;
    h: number;
    /** Where the view's own pixel (0, 0) is on the stretch. */
    off: number;
    /** Screen pixels a pixel of the stretch. */
    scale: number;
    /** In the picture view, screen pixels a pixel of its colours, heights, and old picture, beside the lit view. */
    small: number;
    placed: Placed[];
    names: string[];
    heights: ImageData;
    colors: ImageData;
    pages: number;
  }
  let shown: Shown | null = null;
  const available = () => {
    const top = stage.getBoundingClientRect().top + window.scrollY;
    return { w: Math.max(200, window.innerWidth - 40), h: Math.max(160, window.innerHeight - top - 48) };
  };
  const entry = (): DeskEntry | undefined => {
    const list = entriesOf(familyOf(state.family));
    return list.find((e) => e.name === state.picture) ?? list[0];
  };
  let pagesOf: { key: string; pages: FamilyPage[] } | null = null;
  function work(): Shown {
    const room = available();
    const key = JSON.stringify([state.view, state.family, state.picture, state.page, room.w, room.h]);
    if (shown?.key === key) return shown;
    let placed: Placed[] = [];
    let names: string[] = [];
    let w: number;
    let h: number;
    let off = 0;
    let scale: number;
    let small = 1;
    let pages = 1;
    if (state.view === 'picture') {
      const e = entry();
      const p = e?.picture ?? { w: 1, h: 1, rgba: [0, 0, 0, 0], height: [0] };
      off = Math.max(PAD_LEAST, Math.round(PAD * Math.max(p.w, p.h)));
      w = p.w + 2 * off;
      h = p.h + 2 * off;
      placed = e ? [{ picture: p, x: off, y: off }] : [];
      names = e ? [e.name] : [];
      scale = Math.max(1, Math.min(MOST, Math.floor(Math.min((room.w * 0.6) / w, room.h / h))));
      // The three small views stacked in the room left beside it, each with its caption.
      small = Math.max(1, Math.min(scale, Math.floor(Math.min((room.w - w * scale - 24) / p.w, (room.h - 3 * 28) / (3 * p.h)))));
    } else {
      const list = entriesOf(familyOf(state.family));
      scale = Math.max(1, Math.round(content.scale));
      const pk = JSON.stringify([state.family, room.w, room.h, scale]);
      if (pagesOf?.key !== pk) pagesOf = { key: pk, pages: layFamily(list.map((e) => e.picture), Math.floor(room.w / scale), Math.floor(room.h / scale), GAP) };
      pages = Math.max(1, pagesOf.pages.length);
      state.page = Math.min(Math.max(0, state.page), pages - 1);
      const page = pagesOf.pages[state.page] ?? { at: [], w: Math.floor(room.w / scale), h: Math.floor(room.h / scale) };
      placed = page.at.map((a) => ({ picture: list[a.i]!.picture, x: a.x, y: a.y }));
      names = page.at.map((a) => list[a.i]!.name);
      w = page.w;
      h = page.h;
    }
    const s = sceneOf(placed, w, h, content.top, content.ground);
    shown = { key, w, h, off, scale, small, placed, names, heights: new ImageData(s.heights, w, h), colors: new ImageData(s.colors, w, h), pages };
    if (state.view === 'picture') drawSmall(entry());
    return shown;
  }

  /** The picture view's colours, heights, and old picture, at the lit view's scale. */
  function drawSmall(e: DeskEntry | undefined): void {
    const s = shown!.small;
    const put = (cv: HTMLCanvasElement, w: number, h: number, rgba: ArrayLike<number>, k: number) => {
      cv.width = w;
      cv.height = h;
      cv.style.width = `${w * k}px`;
      cv.style.height = `${h * k}px`;
      cv.getContext('2d')!.putImageData(new ImageData(Uint8ClampedArray.from(rgba), w, h), 0, 0);
    };
    if (!e) return;
    const p: DeskPicture = e.picture;
    put(colorsCv, p.w, p.h, p.rgba, s);
    const grey = new Uint8ClampedArray(p.w * p.h * 4);
    for (let i = 0; i < p.w * p.h; i++) {
      const t = levelOf(p.height[i]!, content.top);
      const open = p.under && levelOf(p.under[i]!, content.top) > 0 && levelOf(p.under[i]!, content.top) < t;
      grey.set(open ? [t * 0.55, t * 0.7, Math.min(255, t + 60), 255] : [t, t, t, p.rgba[i * 4 + 3]! > 0 || t > 0 ? 255 : 0], i * 4);
    }
    put(heightsCv, p.w, p.h, grey, s);
    oldFig.style.display = handsOld(entries.values()) ? '' : 'none';
    if (e.old) {
      const o = e.old;
      const k = Math.max(1, Math.floor(Math.min((p.w * s) / o.w, (p.h * s) / o.h)));
      put(oldCv, o.w, o.h, o.rgba, k);
      oldCv.style.display = '';
      oldCap.textContent = `the old picture (${o.w} × ${o.h}, ×${k})`;
    } else {
      oldCv.style.display = 'none';
      oldCap.textContent = 'no old picture';
    }
  }

  function draw(): void {
    const v = work();
    const sun = sunOf(content.times[state.time]!, state.bearing, state.elevation);
    const lights: OpenLight[] = state.lamp ? [{ ...content.lamp, z: state.lampZ, x: state.lamp.x + v.off + 0.5, y: state.lamp.y + v.off + 0.5 }] : [];
    if (layer) {
      const frame: OpenFrame = {
        heights: v.heights,
        colors: v.colors,
        look: state.look,
        area: { x: 0, y: 0, w: v.w, h: v.h },
        top: content.top,
        margin: 0,
        sun,
        lights,
        lines: [],
        casters: 1,
        least: content.least,
        steps: content.steps,
        shadow: content.shadow,
      };
      layer.render(frame);
    } else {
      lit.width = v.w;
      lit.height = v.h;
      lit.getContext('2d')?.putImageData(v.colors, 0, 0);
    }
    lit.style.width = `${v.w * v.scale}px`;
    lit.style.height = `${v.h * v.scale}px`;
    lampMark.style.display = state.lamp ? '' : 'none';
    if (state.lamp) {
      lampMark.style.left = `${(state.lamp.x + v.off + 0.5) * v.scale}px`;
      lampMark.style.top = `${(state.lamp.y + v.off + 0.5) * v.scale}px`;
    }
    // The controls follow the state.
    const list = entriesOf(familyOf(state.family));
    familySel.value = state.family;
    pictureSel.replaceChildren(...list.map((e) => el('option', { value: e.name, textContent: e.name })));
    pictureSel.value = entry()?.name ?? '';
    pictureSel.disabled = state.view === 'family';
    viewBtns.forEach((b, i) => b.classList.toggle('on', (i === 0) === (state.view === 'picture')));
    small.style.display = state.view === 'picture' ? '' : 'none';
    const said = layer ? 'lit' : 'unlit (no WebGL2)';
    litFig.firstElementChild!.textContent = state.view === 'picture' ? `${said} (×${v.scale})` : `${said}, at the game's scale (×${v.scale}); page ${state.page + 1} of ${v.pages}`;
    for (const b of [prevBtn, nextBtn]) b.style.display = state.view === 'family' ? '' : 'none';
    const own = content.times[state.time]!;
    const byHand = Math.abs(state.bearing - deg(own.bearing)) > 0.5 || Math.abs(state.elevation - deg(own.elevation)) > 0.5;
    timeBtns.forEach((b, i) => b.classList.toggle('on', times[i] === state.time && !byHand));
    bearingIn.value = String(Math.round(state.bearing));
    elevationIn.value = String(Math.round(state.elevation));
    bearingOut.textContent = `${Math.round(state.bearing)}°`;
    elevationOut.textContent = `${Math.round(state.elevation)}°`;
    lampBtn.classList.toggle('on', !!state.lamp);
    lampIn.value = String(state.lampZ);
    lampOut.textContent = String(state.lampZ);
    lookBtns.forEach((b, i) => b.classList.toggle('on', LOOKS[i] === state.look));
    const at = state.view === 'picture' ? `${entry()?.name ?? 'no pictures'} (${list.indexOf(entry()!) + 1} of ${list.length})` : `${list.length} pictures`;
    const lamp = state.lamp ? `the lamp at ${state.lamp.x}, ${state.lamp.y}, ${state.lampZ} up` : 'no lamp';
    status.textContent = `${state.family}: ${at} · the ${state.time} sun${byHand ? ' moved by hand' : ''}, ${Math.round(state.bearing)}° round, ${Math.round(state.elevation)}° up · ${lamp} · ${state.look}${hover ? ` · ${hover}` : ''}`;
  }

  function set(p: Partial<DeskState>): void {
    if (p.family !== undefined && p.family !== state.family) {
      state.family = familyOf(p.family)?.name ?? state.family;
      state.picture = entriesOf(familyOf(state.family))[0]?.name ?? '';
      state.page = 0;
    }
    if (p.time !== undefined && content.times[p.time]) {
      state.time = p.time;
      state.bearing = deg(content.times[p.time]!.bearing);
      state.elevation = deg(content.times[p.time]!.elevation);
    }
    const { family: _f, time: _t, ...rest } = p;
    Object.assign(state, rest);
    draw();
  }

  // ---- The controls ----
  const step = <T>(list: readonly T[], now: T, by: number): T => list[(list.indexOf(now) + by + list.length) % list.length]!;
  familySel.onchange = () => set({ family: familySel.value });
  pictureSel.onchange = () => set({ picture: pictureSel.value });
  viewBtns.forEach((b, i) => (b.onclick = () => set({ view: i === 0 ? 'picture' : 'family' })));
  prevBtn.onclick = () => set({ page: state.page - 1 });
  nextBtn.onclick = () => set({ page: state.page + 1 });
  timeBtns.forEach((b, i) => (b.onclick = () => set({ time: times[i]! })));
  bearingIn.oninput = () => set({ bearing: Number(bearingIn.value) });
  elevationIn.oninput = () => set({ elevation: Number(elevationIn.value) });
  const lampMiddle = () => {
    const v = work();
    return { x: Math.floor(v.w / 2) - v.off, y: Math.floor(v.h / 2) - v.off };
  };
  lampBtn.onclick = () => set({ lamp: state.lamp ? null : lampMiddle() });
  lampIn.oninput = () => set({ lampZ: Number(lampIn.value) });
  lookBtns.forEach((b, i) => (b.onclick = () => set({ look: LOOKS[i]! })));

  /** The view's pixel under a pointer. */
  const pixelAt = (e: MouseEvent) => {
    const v = work();
    const r = litWrap.getBoundingClientRect();
    return { x: Math.floor((e.clientX - r.left) / v.scale) - v.off, y: Math.floor((e.clientY - r.top) / v.scale) - v.off };
  };
  /** The family's picture under a pointer, if any. */
  const pictureAt = (e: MouseEvent): string | undefined => {
    if (state.view !== 'family') return undefined;
    const { x, y } = pixelAt(e);
    const v = work();
    const i = v.placed.findIndex((p) => x >= p.x && y >= p.y && x < p.x + p.picture.w && y < p.y + p.picture.h);
    return v.names[i];
  };
  let hover = '';
  litWrap.onpointerdown = (e) => {
    litWrap.setPointerCapture(e.pointerId);
    set({ lamp: pixelAt(e) });
  };
  litWrap.onpointermove = (e) => {
    if (e.buttons) return set({ lamp: pixelAt(e) });
    const name = pictureAt(e) ?? '';
    if (name !== hover) {
      hover = name;
      draw();
    }
  };
  litWrap.ondblclick = (e) => {
    const name = pictureAt(e);
    if (name) set({ view: 'picture', picture: name });
  };
  addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement) return;
    const n = /^Digit([1-9])$/.exec(e.code);
    const list = entriesOf(familyOf(state.family)).map((x) => x.name);
    const families = content.families.map((f) => f.name);
    if (n && times[Number(n[1]) - 1]) set({ time: times[Number(n[1]) - 1]! });
    else if (e.code === 'KeyV') set({ look: step(LOOKS, state.look, 1) });
    else if (e.code === 'KeyL') set({ lamp: state.lamp ? null : lampMiddle() });
    else if (e.code === 'KeyF') set({ view: state.view === 'picture' ? 'family' : 'picture' });
    else if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
      const by = e.code === 'ArrowLeft' ? -1 : 1;
      set(state.view === 'family' ? { page: state.page + by } : { picture: step(list, entry()?.name ?? '', by) });
    } else if (e.code === 'ArrowUp' || e.code === 'ArrowDown') set({ family: step(families, state.family, e.code === 'ArrowUp' ? -1 : 1) });
    else return;
    e.preventDefault();
  });
  addEventListener('resize', () => draw());
  draw();

  return {
    ready: !!layer,
    state,
    set,
    where(x, y) {
      const v = work();
      const r = litWrap.getBoundingClientRect();
      return [r.left + (x + v.off + 0.5) * v.scale, r.top + (y + v.off + 0.5) * v.scale];
    },
  };
}
