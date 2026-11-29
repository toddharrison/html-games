// Settings (SPEC 12.4): text size, fewer lightning flashes, sound and the volume of each of its layers, captions, and remappable keys. Kept in
// localStorage under `snowline/...` (SPEC 11.6): small conveniences, per browser.

import type { Part } from '../platform/audio.ts';
import { DEFAULT_KEYS } from '../platform/input.ts';
import { h, settings } from './dom.ts';

export interface Prefs {
  textSize: number;
  reduceFlashes: boolean;
  /** Show how to act on a thought, under it (the tutorial's how-to lines). */
  hints: boolean;
  /** Sound captions: a few words at the screen's edge toward each thing heard (docs/spec/12-sound.md). */
  captions: boolean;
}

export function loadPrefs(): Prefs {
  return { textSize: 1, reduceFlashes: false, hints: true, captions: true, ...settings.get<Partial<Prefs>>('settings', {}) };
}

const ACTION_NAMES: [string, string][] = [
  ['up', 'Walk north'],
  ['down', 'Walk south'],
  ['left', 'Walk west'],
  ['right', 'Walk east'],
  ['act', 'Act on what you face'],
  ['inventory', 'What you carry'],
  ['craft', 'Make something'],
  ['journal', 'Journal'],
  ['rest', 'Rest or sleep'],
  ['map', 'Map'],
  ['listen', 'Listen'],
  ['pause', 'Pause, or stop what you\'re doing'],
  ['togglePause', 'Pause and unpause; close what\'s open'],
];

/** The layers of the mix, as the settings name them. */
const PART_NAMES: [Part, string][] = [
  ['bed', 'Background: wind, water, rain'],
  ['life', 'Wildlife: birds, insects, animals'],
  ['acts', 'Your own sounds: steps, work'],
  ['music', 'Music at the moments that matter (off for now)'],
];

export interface SettingsHooks {
  prefs: Prefs;
  volume: number;
  muted: boolean;
  /** The layers of the mix (platform/audio.ts), each 0–1. */
  levels: Record<Part, number>;
  apply(p: Prefs): void;
  setVolume(v: number): void;
  setMuted(m: boolean): void;
  setLevel(part: Part, v: number): void;
  rebind(keys: Record<string, string[]>): void;
  back(): void;
}

const keyLabel = (code: string) => code.replace(/^Key|^Digit/, '').replace('Arrow', '').replace('Escape', 'Esc');

export function settingsScreen(hooks: SettingsHooks): HTMLElement {
  const prefs = { ...hooks.prefs };
  const root = h('div', { class: 'screen panel settings' });
  let keys: Record<string, string[]> = { ...DEFAULT_KEYS, ...settings.get<Record<string, string[]>>('keys', {}) };
  let waiting: string | null = null;

  const save = () => {
    settings.set('settings', prefs);
    hooks.apply(prefs);
  };

  const draw = () => {
    const sizes = [0.9, 1, 1.2, 1.4];
    root.replaceChildren(
      h('h2', {}, 'Settings'),
      h(
        'div',
        { class: 'row' },
        h('span', {}, 'Text size'),
        ...sizes.map((z) =>
          h('button', { class: prefs.textSize === z ? 'on' : '', onclick: () => ((prefs.textSize = z), save(), draw()) }, `${Math.round(z * 100)}%`),
        ),
      ),
      h(
        'label',
        { class: 'row' },
        h('input', { type: 'checkbox', ...(prefs.reduceFlashes ? { checked: true } : {}), onchange: (e: Event) => ((prefs.reduceFlashes = (e.target as HTMLInputElement).checked), save()) }),
        'Fewer, softer lightning flashes',
      ),
      h(
        'label',
        { class: 'row' },
        h('input', { type: 'checkbox', ...(prefs.hints ? { checked: true } : {}), onchange: (e: Event) => ((prefs.hints = (e.target as HTMLInputElement).checked), save()) }),
        'How-to lines under the survivor\'s thoughts',
      ),
      h(
        'label',
        { class: 'row' },
        'Volume',
        h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: hooks.volume, oninput: (e: Event) => hooks.setVolume(Number((e.target as HTMLInputElement).value)) }),
      ),
      h(
        'label',
        { class: 'row' },
        h('input', { type: 'checkbox', ...(!hooks.muted ? { checked: true } : {}), onchange: (e: Event) => hooks.setMuted(!(e.target as HTMLInputElement).checked) }),
        'Sound',
      ),
      h(
        'label',
        { class: 'row' },
        h('input', { type: 'checkbox', ...(prefs.captions ? { checked: true } : {}), onchange: (e: Event) => ((prefs.captions = (e.target as HTMLInputElement).checked), save()) }),
        'Sound captions (what can be heard, and which way)',
      ),
      ...PART_NAMES.map(([part, name]) =>
        h(
          'label',
          { class: 'row sub' },
          name,
          h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: hooks.levels[part], oninput: (e: Event) => hooks.setLevel(part, Number((e.target as HTMLInputElement).value)) }),
        ),
      ),
      h('h3', {}, 'Keys'),
      h(
        'table',
        { class: 'keys-table' },
        ...ACTION_NAMES.map(([a, name]) =>
          h(
            'tr',
            {},
            h('td', {}, name),
            h('td', {}, (keys[a] ?? []).map(keyLabel).join(', ')),
            h('td', {}, h('button', { onclick: () => listen(a) }, waiting === a ? 'Press a key…' : 'Change')),
          ),
        ),
      ),
      h(
        'div',
        { class: 'row' },
        h('button', { onclick: () => ((keys = { ...DEFAULT_KEYS }), settings.set('keys', {}), hooks.rebind(keys), draw()) }, 'Default keys'),
        h('button', { onclick: hooks.back, autofocus: true }, 'Done'),
      ),
      h('p', { class: 'keys' }, 'Hold Shift to walk slowly and quietly. Alt and a direction turns on the spot. 1–9 use what you carry.'),
    );
  };

  // Listen at the window, before the game's own keys, for the one key press that rebinds.
  const onKey = (e: KeyboardEvent) => {
    removeEventListener('keydown', onKey, true);
    if (!waiting) return;
    e.preventDefault();
    e.stopPropagation();
    const code = e.code;
    if (code !== 'Escape') {
      // A key does one thing: take it from wherever else it was.
      for (const k of Object.keys(keys)) keys[k] = (keys[k] ?? []).filter((c) => c !== code);
      keys[waiting] = [code, ...(keys[waiting] ?? []).slice(1)];
      const changed: Record<string, string[]> = {};
      for (const [k, v] of Object.entries(keys)) if (JSON.stringify(v) !== JSON.stringify(DEFAULT_KEYS[k])) changed[k] = v;
      settings.set('keys', changed);
      hooks.rebind(keys);
    }
    waiting = null;
    draw();
  };
  const listen = (a: string) => {
    waiting = a;
    removeEventListener('keydown', onKey, true);
    addEventListener('keydown', onKey, true);
    draw();
  };
  draw();
  return root;
}
