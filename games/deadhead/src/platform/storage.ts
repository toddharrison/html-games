// The one save slot (SPEC 4.7, 17.5): `deadhead/run` in localStorage; beside it the last form
// (`deadhead/settings`, its Help line too: skip the shipper's slip) and the deck view's camera
// (`deadhead/view`). A save that fails is reported, never
// swallowed. The store is passed in, so tests can use a stand-in.

import type { Camera } from '../render/camera.ts';
import { DESK_ITEMS, THINGS, WHERES, type Thing } from '../ui/desk.ts';
import { LOG_KEEP } from '../content/tuning.ts';
import { LOG_SIZE, type Layout } from '../ui/hud.ts';
import { decodeSave, encodeSave, type Loaded } from '../sim/save.ts';
import { withHelp, type Setup } from '../sim/setup.ts';
import type { GameState, Recorded } from '../sim/state.ts';
import { emptyLegacy, type Legacy } from '../sim/legacy.ts';

export const RUN_KEY = 'deadhead/run';

export type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** The page's localStorage, or null where the browser has none for this page. */
export function pageStore(): Store | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Save the run. Returns null on success, or a text key saying why it failed. */
export function saveRun(store: Store | null, s: GameState, recorded: readonly Recorded[], version: string): string | null {
  if (!store) return 'save.storage';
  try {
    store.setItem(RUN_KEY, encodeSave(s, recorded, version));
    return null;
  } catch {
    return 'save.storage';
  }
}

/** The saved run, a refusal saying why it can't be used, or null when there is none. */
export function loadRun(store: Store | null): Loaded | null {
  if (!store) return null;
  let text: string | null = null;
  try {
    text = store.getItem(RUN_KEY);
  } catch {
    return null;
  }
  return text === null ? null : decodeSave(text);
}

export function deleteRun(store: Store | null): void {
  try {
    store?.removeItem(RUN_KEY);
  } catch {
    // Nothing to do: the slot is gone or never was.
  }
}

export const SETTINGS_KEY = 'deadhead/settings';

/** The last form used (SPEC 4.5), or null. A broken or foreign record is ignored. */
export function loadLastSetup(store: Store | null): Setup | null {
  try {
    const text = store?.getItem(SETTINGS_KEY);
    if (!text) return null;
    const r = JSON.parse(text) as { lastSetup?: Setup };
    const s = r.lastSetup;
    return s && typeof s.seed === 'string' && s.applicant && s.sector ? withHelp(s) : null;
  } catch {
    return null;
  }
}

export function saveLastSetup(store: Store | null, setup: Setup): void {
  try {
    store?.setItem(SETTINGS_KEY, JSON.stringify({ lastSetup: setup }));
  } catch {
    // Settings are a convenience: a failure to keep them costs only the form's defaults next time.
  }
}

export const VIEW_KEY = 'deadhead/view';

/** The deck view's camera for this run (SPEC 18.2): UI state, kept apart from the save. Null if none or another run's. */
export function loadView(store: Store | null, run: string): Camera | null {
  try {
    const text = store?.getItem(VIEW_KEY);
    if (!text) return null;
    const r = JSON.parse(text) as { run?: string; camera?: Camera };
    const c = r.camera;
    if (r.run !== run || !c || typeof c.fit !== 'boolean' || ![c.z, c.cx, c.cy].every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
    return { fit: c.fit, z: c.z, cx: c.cx, cy: c.cy };
  } catch {
    return null;
  }
}

export function saveView(store: Store | null, run: string, camera: Camera): void {
  try {
    store?.setItem(VIEW_KEY, JSON.stringify({ run, camera }));
  } catch {
    // The view is a convenience: losing it costs only a zoom.
  }
}

/**
 * The run screen's layout (SPEC 18.2, 18.6), the player's: `deadhead/layout`. For the page: which panels are
 * folded to a spine, whether the crew's drawer is out, and where each paper was left loose. For the run (`desk.run`; another run's desk is laid
 * fresh): whether the shipper's slip and the postmaster's note are picked up, where each thing lies (the shelf, the desk top, the drawer,
 * the bin), and whether the drawer is out.
 */
export const LAYOUT_KEY = 'deadhead/layout';

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** The layout kept, or the default: a narrow window starts with both panels folded; a new run, the desk laid fresh. */
export function loadLayout(store: Store | null, narrow: boolean, run: string): Layout {
  const l: Layout = { left: narrow, right: narrow, log: false, logLines: LOG_SIZE.usual, crew: false, slip: false, postNote: false, contracts: false, letter: -1, papers: {}, desk: { run, things: {}, drawer: false } };
  try {
    const text = store?.getItem(LAYOUT_KEY);
    if (!text) return l;
    const r = JSON.parse(text) as Partial<Layout>;
    for (const k of ['left', 'right', 'log', 'crew'] as const) if (typeof r[k] === 'boolean') l[k] = r[k];
    if (Number.isInteger(r.logLines) && r.logLines! >= 1 && r.logLines! <= LOG_KEEP) l.logLines = r.logLines!;
    for (const item of [...DESK_ITEMS, 'letter'] as const) {
      const p = r.papers?.[item];
      if (p && num(p.x) && num(p.y)) l.papers[item] = { x: p.x, y: p.y };
    }
    const d = r.desk;
    if (d && d.run === run) {
      if (typeof r.slip === 'boolean') l.slip = r.slip;
      if (typeof r.postNote === 'boolean') l.postNote = r.postNote;
      if (typeof r.contracts === 'boolean') l.contracts = r.contracts;
      if (typeof d.drawer === 'boolean') l.desk.drawer = d.drawer;
      for (const id of THINGS) {
        const t = d.things?.[id];
        if (!t || !WHERES.includes(t.where) || !num(t.x) || !num(t.y) || !num(t.z)) continue;
        l.desk.things[id] = { where: t.where, x: t.x, y: t.y, z: t.z };
        if (t.sealed === true) l.desk.things[id].sealed = true;
        if (num(t.binned)) l.desk.things[id].binned = t.binned;
      }
      // Her post (ui/desk.ts): where each letter lies by its number, or that it has gone out with the bin.
      if (num(r.letter) && Number.isInteger(r.letter) && r.letter >= 0) l.letter = r.letter;
      if (d.letters && typeof d.letters === 'object') {
        l.desk.letters = {};
        for (const [n, t] of Object.entries(d.letters)) {
          if (!/^\d+$/.test(n)) continue;
          if (t === 'gone') l.desk.letters[n] = 'gone';
          if (!t || typeof t !== 'object' || !WHERES.includes(t.where) || !num(t.x) || !num(t.y) || !num(t.z)) continue;
          const kept: Thing = { where: t.where, x: t.x, y: t.y, z: t.z };
          if (t.sealed === true) kept.sealed = true;
          if (num(t.binned)) kept.binned = t.binned;
          l.desk.letters[n] = kept;
        }
      }
    }
  } catch {
    // A broken layout is the default one.
  }
  return l;
}

export function saveLayout(store: Store | null, l: Layout): void {
  try {
    store?.setItem(LAYOUT_KEY, JSON.stringify(l));
  } catch {
    // The layout is a convenience: losing it costs only a fold.
  }
}

/** Sound on or off (SPEC 18.5), the player's choice for the page: `deadhead/sound`, on unless set off. */
export const SOUND_KEY = 'deadhead/sound';
export function loadSound(store: Store | null): boolean {
  try {
    return store?.getItem(SOUND_KEY) !== 'off';
  } catch {
    return true;
  }
}
export function setSound(store: Store | null, on: boolean): void {
  try {
    store?.setItem(SOUND_KEY, on ? 'on' : 'off');
  } catch {
    // Nowhere to keep it: it holds for the page.
  }
}

/** The band on or off (SPEC 18.5), apart from the rest of the sound: `deadhead/music`, on unless set off. */
export const MUSIC_KEY = 'deadhead/music';
export function loadMusic(store: Store | null): boolean {
  try {
    return store?.getItem(MUSIC_KEY) !== 'off';
  } catch {
    return true;
  }
}
export function setMusic(store: Store | null, on: boolean): void {
  try {
    store?.setItem(MUSIC_KEY, on ? 'on' : 'off');
  } catch {
    // Nowhere to keep it: it holds for the page.
  }
}

/**
 * The deck held still (SPEC 18.1): `deadhead/still` set, the ship's motion is drawn at one moment. The tour sets
 * it so its shots compare; the system's reduced-motion setting does the same (platform/app.ts).
 */
const STILL_KEY = 'deadhead/still';
export function loadStill(store: Store | null): boolean {
  try {
    return store?.getItem(STILL_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * The register of captains (SPEC 16.1, M5b): `deadhead/legacy`, a run's record kept when its save goes. A broken
 * record is read as empty; a failure to keep it is reported (a text key), never swallowed.
 */
const LEGACY_KEY = 'deadhead/legacy';

export function loadLegacy(store: Store | null): Legacy {
  try {
    const text = store?.getItem(LEGACY_KEY);
    if (!text) return emptyLegacy();
    const r = JSON.parse(text) as Partial<Legacy>;
    return Array.isArray(r.runs) && Array.isArray(r.unlocks) ? { runs: r.runs, unlocks: r.unlocks, sector: r.sector ?? null, carry: r.carry ?? null } : emptyLegacy();
  } catch {
    return emptyLegacy();
  }
}

export function saveLegacy(store: Store | null, l: Legacy): string | null {
  if (!store) return 'save.storage';
  try {
    store.setItem(LEGACY_KEY, JSON.stringify(l));
    return null;
  } catch {
    // Too big for the store with the sector in it: keep the register without the sector (the same sector can't be rolled on).
    try {
      store.setItem(LEGACY_KEY, JSON.stringify({ ...l, sector: null, carry: null }));
      return 'legacy.noSector';
    } catch {
      return 'save.storage';
    }
  }
}

/** Clearing the register (SPEC 16.4): offered with a confirmation. */
export function clearLegacy(store: Store | null): void {
  try {
    store?.removeItem(LEGACY_KEY);
  } catch {
    // Nothing kept, nothing to clear.
  }
}
