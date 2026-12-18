// Settings (SPEC 12.7, 5.2, 12.1): a button by the clock opens a quiet box (no key opens it; Escape shuts it). In it:
// each of running's three drops to turns (something new seen, an order given, being hurt) on or off, on by default;
// how solid what hangs overhead is over someone beneath it (the same value the page's `?overhead=` sets, so the URL
// still works and the control shows what it set); and less motion (as the machine asks, on, or off). Each is kept for
// the next visit under its own `half-a-share/` key (`drops`, `overhead`, `motion`) the moment it changes, and applied at
// once. A flame of theirs going out and anyone falling always drop running: they are not settings.

import type { Store } from '@html-games/core/platform';
import { say } from '../content/text/index.ts';
import { overheadSolid } from '../render/overhead.ts';
import type { Drop } from './messages.ts';
import { button } from './party.ts';

/** The drops to turns the player may switch off: something new seen, an order given, the hireling hurt. */
export const CAUSES = ['seen', 'order', 'hurt'] as const;
export type Cause = (typeof CAUSES)[number];

/** Less motion: as the machine asks (the default), on, or off. */
export const MOTIONS = ['system', 'less', 'full'] as const;
export type Motion = (typeof MOTIONS)[number];

export interface Settings {
  drops: Record<Cause, boolean>;
  /** How solid what hangs overhead is over someone beneath it, 0 to 1. */
  overhead: number;
  motion: Motion;
}

/**
 * The settings kept in `store`, each its default where nothing (or nothing believable) is kept; `asked` is the page's
 * `?overhead=` (null with none), which sets the overhead's and is kept as it always was (`overheadSolid`).
 */
export function readSettings(store: Store, asked: string | null): Settings {
  const kept = store.get<unknown>('drops', null);
  const drops = { seen: true, order: true, hurt: true };
  if (kept && typeof kept === 'object') {
    for (const c of CAUSES) {
      const v = (kept as Record<string, unknown>)[c];
      if (typeof v === 'boolean') drops[c] = v;
    }
  }
  const motion = store.get<unknown>('motion', 'system');
  return { drops, overhead: overheadSolid(asked, store), motion: MOTIONS.includes(motion as Motion) ? (motion as Motion) : 'system' };
}

/** Keep one setting for the next visit, as it is now. The overhead's is kept as a whole percent, as `?overhead=` keeps it. */
export function keepSetting(store: Store, set: Settings, which: 'drops' | 'overhead' | 'motion'): void {
  store.set(which, which === 'overhead' ? Math.round(set.overhead * 100) : set[which]);
}

/** Whether less motion is on: as the machine asks (`system`, its `prefers-reduced-motion`), or as the player chose. */
export function lessMotion(set: Settings, system: boolean): boolean {
  return set.motion === 'system' ? system : set.motion === 'less';
}

/** Whether a turn with these causes drops running to turns: any cause not switched off; a flame out or a fall always. */
export function dropsFor(set: Settings, causes: readonly (Drop | 'hurt')[]): boolean {
  return causes.some((c) => c === 'out' || c === 'fall' || set.drops[c]);
}

/**
 * The settings box under the clock, in `root`: built once, shown by `toggle` (the settings button) and hidden by
 * `shut` (Escape, or its own button). Every change is kept and handed to `apply` at once (the page applies the
 * settings read at the start itself).
 */
export function createSettings(root: HTMLElement, store: Store, set: Settings, apply: () => void): { toggle(): void; shut(): void; open(): boolean } {
  const box = document.createElement('section');
  box.className = 'settings';
  box.hidden = true;
  const line = (cls: string, text = '') => {
    const e = document.createElement('div');
    e.className = cls;
    e.textContent = text;
    return e;
  };
  /** A choice's button: the one chosen is marked; a click chooses it. */
  const choice = (label: string, chosen: () => boolean, choose: () => void) => {
    const b = button(label, () => {
      choose();
      build();
      apply();
    });
    b.classList.toggle('on', chosen());
    return b;
  };
  const range = document.createElement('input');
  range.type = 'range';
  range.min = '0';
  range.max = '100';
  range.tabIndex = -1;
  range.addEventListener('input', () => {
    set.overhead = Number(range.value) / 100;
    keepSetting(store, set, 'overhead');
    apply();
  });
  // Let go, the keys are the page's again.
  range.addEventListener('change', () => range.blur());
  const build = () => {
    const drops = line('group', say('screen.settings.drops'));
    for (const c of CAUSES) {
      const row = line('row');
      row.append(line('label', say(`screen.settings.drop.${c}`)));
      for (const on of [true, false]) {
        row.append(choice(say(on ? 'screen.settings.yes' : 'screen.settings.no'), () => set.drops[c] === on, () => {
          set.drops[c] = on;
          keepSetting(store, set, 'drops');
        }));
      }
      drops.append(row);
    }
    range.value = String(Math.round(set.overhead * 100));
    const overhead = line('group', say('screen.settings.overhead'));
    const slide = line('row');
    slide.append(line('end', say('screen.settings.overhead.thin')), range, line('end', say('screen.settings.overhead.solid')));
    overhead.append(slide);
    const motion = line('group');
    const row = line('row');
    row.append(line('label', say('screen.settings.motion')));
    for (const m of MOTIONS) {
      row.append(choice(say(`screen.settings.motion.${m}`), () => set.motion === m, () => {
        set.motion = m;
        keepSetting(store, set, 'motion');
      }));
    }
    motion.append(row);
    const shut = line('row shut');
    shut.append(button(say('screen.settings.shut'), () => (box.hidden = true)));
    box.replaceChildren(drops, overhead, motion, shut);
  };
  build();
  root.append(box);
  return {
    toggle() {
      box.hidden = !box.hidden;
    },
    shut() {
      box.hidden = true;
    },
    open: () => !box.hidden,
  };
}
