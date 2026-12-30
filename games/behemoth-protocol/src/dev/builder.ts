import { ADDONS } from '../content/addons';
import { fireKeysOf } from '../sim/behemoth';
import { fittedChassis } from '../sim/depot';
import { practiceBehemoth } from '../sim/practice';
import { CORE_COMPONENTS } from '../sim/upgrades';
import { MAP_EVENTS } from '../content/mapEvents';
import { MODES, type BattleModeId } from '../content/modes';
import { TRAILER_MODULES } from '../content/trailer';
import { TRAIN_CAR_IDS, TRAIN_CARS } from '../content/trainCars';
import { ARMOR_KINDS, armorKindWord } from '../content/upgrades';
import { gensOf } from '../content/weaponGens';
import { isFireKey, SHELL_TYPES, WEAPONS, type Binding, type ShellType } from '../content/weapons';
import { ENDLESS_START_MAX, PARAM_DEFS, PARAM_GROUPS, PASSTHROUGH_KEYS, paramDef, paramValue, type ParamDef, type ParamGroup, type WidgetId } from '../params';
import { gameStore } from '../save/store';
import { button, h, select } from './dom';
import {
  addonsFor,
  ALL_UNITS,
  BOLT_ONS,
  deckOf,
  encodePairs,
  loadoutOf,
  loadReadout,
  MIX_UNITS,
  MODULE_IDS,
  partRows,
  put,
  selectOptions,
  slotRows,
  toQuery,
  TRAILERS,
  trailerOf,
  unitLabel,
  wearPartsFor,
  writeLoadout,
} from './scenario';

/**
 * The mission builder: a full-screen form over every URL param (`params.ts`), opened from the dev
 * console (its button, or Shift+\). Set up a run, a battle, a Behemoth, the music, and the dev
 * switches; see the URL it makes; launch it (the page reloads with it), open it in a new tab, copy
 * it, or keep it as a preset. It starts from the page's own URL, so it shows what's running.
 *
 * A plain param gets its control from its `ParamInput`; a compound one is drawn by its entry in
 * `WIDGETS`, which the typecheck holds to every `WidgetId`.
 */

/** In the game's store: `behemoth-protocol/dev-scenarios`. */
const PRESETS_KEY = 'dev-scenarios';

const CSS = `
#dev-builder { position: fixed; inset: 0; z-index: 30; display: flex; flex-direction: column; font: 12px/1.35 ui-monospace, Menlo, monospace; color: #d8dccf; background: #0c0e0a; }
#dev-builder[hidden] { display: none; }
#dev-builder header { padding: 8px 12px; border-bottom: 1px solid #3c4134; display: flex; flex-direction: column; gap: 6px; }
#dev-builder h1 { font-size: 14px; margin: 0; color: #e8b04a; display: flex; gap: 10px; align-items: center; }
#dev-builder h1 .grow { flex: 1; }
#dev-builder .url { width: 100%; box-sizing: border-box; color: #e8b04a; }
#dev-builder .body { flex: 1; overflow-y: auto; padding: 10px 12px 60px; display: grid; grid-template-columns: repeat(auto-fill, minmax(380px, 1fr)); gap: 10px; align-items: start; }
#dev-builder .card { border: 1px solid #3c4134; border-radius: 3px; padding: 6px 8px; background: #15170f; }
#dev-builder .card.wide { grid-column: 1 / -1; }
#dev-builder .card h2 { font-size: 12px; margin: 0 0 4px; color: #e8b04a; }
#dev-builder .param { display: grid; grid-template-columns: 120px 1fr 18px; gap: 4px; align-items: center; margin: 3px 0; }
#dev-builder .param > span { color: #9aa08e; }
#dev-builder .param.set > span { color: #e8b04a; }
#dev-builder .x { padding: 0 4px; visibility: hidden; }
#dev-builder .param.set .x { visibility: visible; }
#dev-builder button, #dev-builder select, #dev-builder input { font: inherit; color: #e6e9de; background: #23261f; border: 1px solid #4a5040; border-radius: 2px; padding: 2px 5px; }
#dev-builder button { cursor: pointer; }
#dev-builder button:hover { border-color: #e8b04a; }
#dev-builder button.go { background: #e8b04a; color: #15170f; border-color: #e8b04a; font-weight: bold; }
#dev-builder .param select, #dev-builder .param input:not([type=checkbox]) { width: 100%; box-sizing: border-box; }
#dev-builder .row { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; margin: 4px 0; }
#dev-builder .hint { color: #7d8473; font-size: 11px; }
#dev-builder .warn { color: #e07a4a; font-size: 11px; }
#dev-builder table { border-collapse: collapse; }
#dev-builder .card.wide .param { max-width: 560px; }
#dev-builder td { padding: 2px 4px 2px 0; vertical-align: middle; }
#dev-builder td.k { color: #9aa08e; white-space: nowrap; }
#dev-builder .units { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 2px 10px; max-height: 260px; overflow-y: auto; }
#dev-builder .units label { display: grid; grid-template-columns: 1fr 52px; gap: 4px; align-items: center; }
#dev-builder .units label.set { color: #e8b04a; }
#dev-builder .units input { width: 100%; box-sizing: border-box; }
#dev-builder input[type=number].n { width: 52px; }
#dev-builder .sub { color: #e8b04a; margin: 6px 0 2px; }
#dev-builder details summary { cursor: pointer; color: #9aa08e; }
`;

/** What a widget gets: the scenario and ways to change it. */
interface Ctx {
  readonly p: URLSearchParams;
  /** Sets a param (null or '' removes it) and refreshes the URL line. */
  set(key: string, value: string | null): void;
  /** Sets a param as given, '' included (a flag, `?event` alone), and refreshes the URL line. */
  setExactly(key: string, value: string): void;
  /** Redraws the whole form (a change that changes what can be picked). */
  rebuild(): void;
  /** Called on every change: readouts that follow the scenario. */
  onRefresh(fn: () => void): void;
}

type Widget = (c: Ctx) => HTMLElement;

const START_KEYS = ['objective', 'map', 'depot', 'event', 'summary', 'endless'] as const;

const WIDGETS: Record<WidgetId, Widget> = {
  start: startWidget,
  loadout: loadoutWidget,
  mix: (c) => unitWeights(c, 'mix', MIX_UNITS, 'weight', 'Odds of each unit, replacing the doctrine\'s mix (blank = none of it).'),
  spawn: (c) => unitWeights(c, 'spawn', ALL_UNITS, 'count', 'Put on screen ahead at the start, on top of what the battle brings.'),
  train: trainWidget,
  wear: wearWidget,
};

export class MissionBuilder {
  private readonly root: HTMLDivElement;
  private readonly body: HTMLDivElement;
  private readonly url: HTMLInputElement;
  private readonly presets: HTMLSelectElement;
  private state = new URLSearchParams(window.location.search);
  private refreshers: (() => void)[] = [];

  constructor() {
    document.head.append(h('style', {}, CSS));
    this.url = h('input', { type: 'text', class: 'url', readonly: true, title: 'The URL this launches: it works typed or pasted too' });
    this.presets = h('select');
    this.body = h('div', { class: 'body' });
    this.root = h(
      'div',
      { id: 'dev-builder', hidden: true },
      h(
        'header',
        {},
        h('h1', {}, 'Mission builder', h('span', { class: 'hint grow' }, 'Every URL param. Set what you want to test, then Launch.'), button('×', () => this.toggle(false), 'Close (Esc)')),
        this.url,
        h(
          'div',
          { class: 'row' },
          Object.assign(button('Launch', () => this.launch(), 'Reload the game with this scenario'), { className: 'go' }),
          button('New tab', () => window.open(this.href(), '_blank'), 'Open this scenario in a new tab'),
          button('Copy URL', () => void navigator.clipboard?.writeText(new URL(this.href(), window.location.href).href)),
          button('From page', () => ((this.state = new URLSearchParams(window.location.search)), this.rebuild()), "Back to the running page's params"),
          button('Clear', () => ((this.state = new URLSearchParams()), this.rebuild()), 'Nothing set: Launch goes to the title'),
          h('span', { class: 'hint' }, ' Presets'),
          this.presets,
          button('Load', () => this.loadPreset()),
          button('Save as…', () => this.savePreset()),
          button('Delete', () => this.deletePreset()),
        ),
      ),
      this.body,
    );
    // Keys typed here stay out of the game (Phaser listens on the window).
    for (const type of ['keydown', 'keyup', 'keypress']) {
      this.root.addEventListener(type, (e) => {
        e.stopPropagation();
        if (type === 'keydown' && (e as KeyboardEvent).key === 'Escape') this.toggle(false);
      });
    }
    document.body.append(this.root);
  }

  get open(): boolean {
    return !this.root.hidden;
  }

  toggle(open = !this.open): void {
    if (open && this.root.hidden) {
      this.state = new URLSearchParams(window.location.search);
      this.rebuild();
    }
    this.root.hidden = !open;
  }

  /** The scenario's URL (relative), keeping `?dev` and the other passthrough params of the page. */
  private href(): string {
    const p = new URLSearchParams(this.state);
    const page = new URLSearchParams(window.location.search);
    for (const k of PASSTHROUGH_KEYS) if (page.has(k) && !p.has(k)) p.set(k, page.get(k)!);
    return `${window.location.pathname}${toQuery(p)}`;
  }

  private launch(): void {
    window.location.href = this.href();
  }

  private refresh(): void {
    this.url.value = this.href();
    for (const fn of this.refreshers) fn();
  }

  private rebuild(): void {
    const scroll = this.body.scrollTop;
    this.refreshers = [];
    const ctx: Ctx = {
      p: this.state,
      set: (key, value) => {
        put(this.state, key, value);
        this.refresh();
      },
      setExactly: (key, value) => {
        this.state.set(key, value);
        this.refresh();
      },
      rebuild: () => this.rebuild(),
      onRefresh: (fn) => this.refreshers.push(fn),
    };
    const cards: HTMLElement[] = [];
    for (const group of Object.keys(PARAM_GROUPS) as ParamGroup[]) {
      const drawn = new Set<WidgetId>();
      const kids: HTMLElement[] = [];
      for (const def of PARAM_DEFS.filter((d) => d.group === group)) {
        // The page's own (`?dev`, `?terrain`): no control; the launch carries them over (`href`).
        if (def.input.kind === 'none') continue;
        if (def.input.kind === 'widget') {
          if (drawn.has(def.input.widget)) continue;
          drawn.add(def.input.widget);
          kids.push(WIDGETS[def.input.widget](ctx));
        } else {
          kids.push(paramRow(ctx, def));
        }
      }
      cards.push(h('div', { class: group === 'behemoth' ? 'card wide' : 'card' }, h('h2', {}, PARAM_GROUPS[group]), ...kids));
    }
    this.body.replaceChildren(...cards);
    this.body.scrollTop = scroll;
    this.fillPresets();
    this.refresh();
  }

  // ── Presets (localStorage) ──────────────────────────────────────────────────────────────────

  private readPresets(): Record<string, string> {
    return gameStore().get<Record<string, string>>(PRESETS_KEY, {});
  }

  private writePresets(all: Record<string, string>): void {
    // Private mode: presets just don't keep.
    gameStore().set(PRESETS_KEY, all);
    this.fillPresets();
  }

  private fillPresets(): void {
    const was = this.presets.value;
    const names = Object.keys(this.readPresets()).sort();
    this.presets.replaceChildren(...(names.length ? names : ['(none saved)']).map((n) => h('option', { value: n }, n)));
    if (names.includes(was)) this.presets.value = was;
  }

  private loadPreset(): void {
    const q = this.readPresets()[this.presets.value];
    if (q === undefined) return;
    this.state = new URLSearchParams(q);
    this.rebuild();
  }

  private savePreset(): void {
    const name = window.prompt('Save this scenario as:', this.presets.value === '(none saved)' ? '' : this.presets.value)?.trim();
    if (!name) return;
    this.writePresets({ ...this.readPresets(), [name]: toQuery(this.state) });
    this.presets.value = name;
  }

  private deletePreset(): void {
    const all = this.readPresets();
    if (!(this.presets.value in all)) return;
    delete all[this.presets.value];
    this.writePresets(all);
  }
}

// ── Plain params ───────────────────────────────────────────────────────────────────────────────

function paramRow(c: Ctx, def: ParamDef): HTMLElement {
  const el = h('div', { class: 'param', title: `?${def.key}: ${def.help}` });
  const mark = () => el.classList.toggle('set', c.p.has(def.key));
  let control: HTMLElement;
  const input = def.input;
  switch (input.kind) {
    case 'select':
    case 'selectFrom': {
      const s = select(selectOptions(input), c.p.get(def.key) ?? '');
      s.addEventListener('change', () => (c.set(def.key, s.value), mark(), c.rebuild()));
      control = s;
      break;
    }
    case 'number':
    case 'text': {
      const attrs = input.kind === 'number' ? { type: 'number', ...(input.min !== undefined ? { min: input.min } : {}), ...(input.max !== undefined ? { max: input.max } : {}), ...(input.step !== undefined ? { step: input.step } : {}) } : { type: 'text' };
      const i = h('input', { ...attrs, value: c.p.get(def.key) ?? '', placeholder: input.placeholder ?? 'default' });
      i.addEventListener('input', () => (c.set(def.key, i.value.trim()), mark()));
      control = i;
      break;
    }
    case 'flag': {
      const box = h('input', { type: 'checkbox', checked: c.p.has(def.key) });
      box.addEventListener('change', () => {
        if (box.checked) c.setExactly(def.key, '');
        else c.set(def.key, null);
        mark();
      });
      control = h('label', {}, box, h('span', { class: 'hint' }, def.help));
      break;
    }
    case 'widget':
      throw new Error(`?${def.key} is drawn by its widget`);
    case 'none':
      throw new Error(`?${def.key} has no control`);
  }
  const clear = button('×', () => (c.set(def.key, null), c.rebuild()), 'Back to the default');
  clear.className = 'x';
  el.append(h('span', {}, def.label), control, clear);
  mark();
  return el;
}

// ── Widgets ────────────────────────────────────────────────────────────────────────────────────

/** Where the run opens: the opening battle, or one of the start params (only one at a time). */
function startWidget(c: Ctx): HTMLElement {
  const current = START_KEYS.find((k) => c.p.has(k)) ?? '';
  const pick = (key: string, value: string) => {
    for (const k of START_KEYS) c.p.delete(k);
    if (key) c.p.set(key, value);
    c.rebuild();
  };
  const radio = (key: string, label: string, value: string, extra: HTMLElement | null = null) => {
    const r = h('input', { type: 'radio', name: 'dev-start', checked: current === key });
    r.addEventListener('change', () => pick(key, value));
    return h('div', { class: 'row', title: key ? paramDef(key)!.help : 'The run\'s opening battle (the map comes after it).' }, h('label', {}, r, label), extra);
  };
  const numberFor = (key: string, fallback: string) => {
    const i = h('input', { type: 'number', class: 'n', min: 1, step: 1, value: c.p.get(key) || fallback });
    i.disabled = current !== key;
    i.addEventListener('input', () => c.set(key, i.value || fallback));
    return i;
  };
  const event = select([['', 'drawn from the seed'], ...Object.keys(MAP_EVENTS).map((id): [string, string] => [id, id])], c.p.get('event') ?? '');
  event.disabled = current !== 'event';
  event.addEventListener('change', () => c.setExactly('event', event.value));
  const summary = select(['won', 'failed', 'destroyed', 'endless'], c.p.get('summary') ?? 'won');
  summary.disabled = current !== 'summary';
  summary.addEventListener('change', () => c.set('summary', summary.value));
  // No extraction from a later supply line: blank is the start (`?endless` alone).
  const line = h('input', { type: 'number', class: 'n', min: 0, max: ENDLESS_START_MAX, step: 1, value: c.p.get('endless') ?? '', placeholder: 'start' });
  line.disabled = current !== 'endless';
  line.addEventListener('input', () => c.setExactly('endless', line.value.trim()));
  return h(
    'div',
    {},
    radio('', 'Opening battle', ''),
    radio('objective', 'Objective battle, sector', '1', numberFor('objective', '1')),
    radio('map', 'Sector map, sector', '1', numberFor('map', '1')),
    radio('depot', 'Depot, after battles won', '1', numberFor('depot', '1')),
    radio('event', 'Event', '', event),
    radio('summary', 'Run summary', 'won', summary),
    radio('endless', 'No extraction, from supply line', '', line),
    h('div', { class: 'hint' }, 'Without any practice param, Launch opens the title (a real run, saved).'),
  );
}

/** A binding as the builder names it. */
const BINDING_LABEL: Record<Binding, string> = { lmb: 'LMB', rmb: 'RMB', space: 'Space', key1: 'Key 1', key2: 'Key 2', key3: 'Key 3', auto: 'Auto' };

/** Add-ons, trailer and bays, a weapon, shell, and binding per slot, grades, mods, and the load they come to. */
function loadoutWidget(c: Ctx): HTMLElement {
  const rows = slotRows(c.p);
  const trailer = trailerOf(c.p);
  // Only what the hull takes, and not what it's built with.
  const offered = addonsFor(c.p);
  const boltOns = BOLT_ONS.filter((id) => offered.includes(id));
  const trailers = TRAILERS.filter((t) => offered.includes(t.id));
  const addons = new Set(c.p.get('addons') === 'all' ? boltOns : (c.p.get('addons') ?? '').split(',').filter((id) => boltOns.includes(id as never)));
  const current = () => ({
    addons: [...addons],
    trailer,
    weapons: Object.fromEntries(rows.filter((r) => !r.pod).map((r) => [r.id, r.weapon ?? '-'])),
    shells: Object.fromEntries(rows.flatMap((r) => (r.shell ? [[r.id, r.shell]] : []))),
    // The URL's own, in its order: a new one goes last, so it's the one the channels refuse.
    bindings: paramValue('bindings', c.p),
  });
  const write = (change: Partial<ReturnType<typeof current>> & { deck?: (string | null)[] }) => {
    writeLoadout(c.p, { ...current(), ...change });
    c.rebuild();
  };

  // Add-ons
  const addonBoxes = boltOns.map((id) => {
    const box = h('input', { type: 'checkbox', checked: addons.has(id) });
    box.addEventListener('change', () => {
      if (box.checked) addons.add(id);
      else addons.delete(id);
      write({ addons: [...addons] });
    });
    return h('label', { title: ADDONS[id].blurb }, box, ADDONS[id].name);
  });

  // Trailer
  const trailerPick = select([['', 'none'], ...trailers.map((t): [string, string] => [t.id, `${t.name} (${t.bays} bays)`])], trailer?.id ?? '');
  trailerPick.addEventListener('change', () => {
    const t = trailers.find((x) => x.id === trailerPick.value);
    write({ trailer: t ? { id: t.id, bays: Array.from({ length: t.bays }, (_, i) => trailer?.bays[i] ?? null) } : null });
  });
  const modulePick = (m: string | null) => select([['', 'empty'], ...MODULE_IDS.map((id): [string, string] => [id, TRAILER_MODULES[id as keyof typeof TRAILER_MODULES].name])], m ?? '');
  const bays = (trailer?.bays ?? []).map((m, i) => {
    const s = modulePick(m);
    s.addEventListener('change', () => write({ trailer: { id: trailer!.id, bays: trailer!.bays.map((x, j) => (j === i ? s.value || null : x)) } }));
    return s;
  });

  // Deck bays (only a hull with some)
  const deck = deckOf(c.p);
  const deckPicks = deck.map((m, i) => {
    const s = modulePick(m);
    s.addEventListener('change', () => write({ deck: deck.map((x, j) => (j === i ? s.value || null : x)) }));
    return h('label', {}, `${i + 1} `, s);
  });

  // What fires each weapon: the bindings it allows here, the one it has with none asked marked; a
  // binding asked for but refused for want of a channel stays picked, saying what fires instead, and a
  // fire key the fitted fire control doesn't offer says it falls back.
  const keys = fireKeysOf(fittedChassis(practiceBehemoth(loadoutOf(c.p))));
  const bindingCell = (r: (typeof rows)[number]) => {
    if (r.bindings.length === 0) return h('td', {});
    const s = select(
      r.bindings.map((b): [string, string] => [b, `${BINDING_LABEL[b]}${b === r.stockBinding ? '  (stock)' : ''}`]),
      r.asked ?? r.binding ?? '',
    );
    s.disabled = r.bindings.length === 1;
    s.addEventListener('change', () => write({ bindings: { ...current().bindings, [r.id]: s.value } }));
    const refused =
      r.asked && r.asked !== r.binding
        ? h('span', { class: 'hint' }, ` no channel: on ${BINDING_LABEL[r.binding!]}`)
        : r.binding && isFireKey(r.binding) && !keys.includes(r.binding)
          ? h('span', { class: 'hint' }, ' not on this fire control: fires on its default')
          : null;
    return h('td', {}, s, refused);
  };

  // A slot's weapon generation in `?gens` (null: its first, dropped from the address).
  const setGen = (slot: string, gen: string | null) => {
    const next = { ...paramValue('gens', c.p) };
    if (gen === null) delete next[slot];
    else next[slot] = gen;
    c.set('gens', encodePairs(next));
  };

  // Weapons, their generations, shells, and bindings by slot
  const slotTable = h(
    'table',
    {},
    ...rows.map((r) => {
      if (r.pod) return h('tr', {}, h('td', { class: 'k' }, `${r.name} (${r.size})`), h('td', {}, `${r.weapon ? WEAPONS[r.weapon].name : '—'} (built into the pod)`), h('td', {}), bindingCell(r));
      const weapon = select(
        [['-', '— empty'], ...r.options.map((id): [string, string] => [id, `${WEAPONS[id].name}${id === r.stock ? '  (stock)' : ''}`])],
        r.weapon ?? '-',
      );
      // A weapon fitted comes in on its default, as at the depot, and at its first generation.
      weapon.addEventListener('change', () => {
        const bindings = current().bindings;
        delete bindings[r.id];
        setGen(r.id, null);
        write({ weapons: { ...current().weapons, [r.id]: weapon.value }, bindings });
      });
      // Its generation (SPEC §8.2a): only the ones it comes in, its first plainly.
      const gens = r.weapon ? gensOf(r.weapon) : [];
      const gen =
        gens.length > 1
          ? (() => {
              const s = select(gens.map((g): [string, string] => [String(g), `Gen ${g}`]), paramValue('gens', c.p)[r.id] ?? String(gens[0]));
              s.addEventListener('change', () => (setGen(r.id, s.value === String(gens[0]) ? null : s.value), c.rebuild()));
              return s;
            })()
          : h('span', { class: 'hint' }, '');
      const shell =
        r.shells.length > 1
          ? (() => {
              const s = select(r.shells.map((id): [string, string] => [id, SHELL_TYPES[id as ShellType].name]), r.shell ?? r.shells[0]!);
              s.addEventListener('change', () => write({ shells: { ...current().shells, [r.id]: s.value } }));
              return s;
            })()
          : h('span', { class: 'hint' }, '');
      return h('tr', {}, h('td', { class: 'k', title: r.id }, `${r.name} (${r.size})`), h('td', {}, weapon, gen), h('td', {}, shell), bindingCell(r));
    }),
  );

  // Grades
  const grades = paramValue('grades', c.p);
  // The armor's grade beside the core parts' (SPEC §8.2a): the same row, key `armor`.
  const gradePicks = [...CORE_COMPONENTS, 'armor'].map((comp) => {
    const s = select([['1', 'Gen 1'], ['2', 'Gen 2'], ['3', 'Gen 3']], grades[comp] ?? '1');
    s.addEventListener('change', () => {
      const next = { ...paramValue('grades', c.p), [comp]: s.value };
      if (s.value === '1') delete next[comp];
      c.set('grades', encodePairs(next));
      c.rebuild();
    });
    return h('label', {}, `${comp} `, s);
  });
  // The armor's kind (SPEC §5.7) after its grade: composite, the plain armor, is no param.
  const armorKind = select([['composite', 'composite'], ...ARMOR_KINDS.map((k): [string, string] => [k, armorKindWord(k)])], paramValue('armor', c.p) ?? 'composite');
  armorKind.addEventListener('change', () => (c.set('armor', armorKind.value === 'composite' ? null : armorKind.value), c.rebuild()));

  // Mods
  const modRows = partRows(c.p).map((part) =>
    h(
      'tr',
      {},
      h('td', { class: 'k' }, part.id),
      h(
        'td',
        {},
        ...part.tracks.map((t) => {
          const i = h('input', { type: 'number', class: 'n', min: 0, max: t.max, step: 1, value: t.level, title: `${part.id}.${t.id}: 0 to ${t.max}` });
          i.addEventListener('input', () => {
            const next: Record<string, string> = { ...paramValue('mods', c.p) };
            const n = Math.min(t.max, Math.max(0, Math.floor(Number(i.value) || 0)));
            if (n > 0) next[`${part.id}.${t.id}`] = String(n);
            else delete next[`${part.id}.${t.id}`];
            c.set('mods', encodePairs(next));
          });
          return h('label', {}, ` ${t.name} `, i);
        }),
      ),
    ),
  );

  const readout = h('div', { class: 'hint' });
  c.onRefresh(() => (readout.textContent = `Load ${loadReadout(c.p)}`));
  return h(
    'div',
    {},
    readout,
    h('div', { class: 'sub' }, 'Add-ons'),
    h('div', { class: 'row' }, ...addonBoxes),
    h('div', { class: 'sub' }, 'Trailer'),
    h('div', { class: 'row' }, trailerPick, ...bays),
    ...(deck.length > 0 ? [h('div', { class: 'sub' }, 'Deck bays'), h('div', { class: 'row' }, ...deckPicks)] : []),
    h('div', { class: 'sub' }, 'Weapons (by slot), their generations, shells, and what fires them'),
    slotTable,
    h('div', { class: 'sub' }, 'Grades'),
    h('div', { class: 'row' }, ...gradePicks, h('label', {}, 'armor kind ', armorKind)),
    h('details', {}, h('summary', {}, `Mods (${Object.keys(paramValue('mods', c.p)).length} set)`), h('table', {}, ...modRows)),
  );
}

/** A number per unit (mix weights or spawn counts), as `unit:n` pairs. */
function unitWeights(c: Ctx, key: 'mix' | 'spawn', units: readonly string[], what: string, hint: string): HTMLElement {
  const read = (): Record<string, string> => {
    const s = c.p.get(key);
    return s ? Object.fromEntries(s.split(',').map((x) => x.split(':') as [string, string]).filter(([u, n]) => u && n)) : {};
  };
  const values = read();
  const count = h('span', {});
  const labels = units.map((id) => {
    const i = h('input', { type: 'number', min: 0, step: 1, value: values[id] ?? '', placeholder: '0', title: `${id} ${what}` });
    const label = h('label', { class: values[id] ? 'set' : '' }, h('span', {}, unitLabel(id as never)), i);
    i.addEventListener('input', () => {
      const next = read();
      const n = Number(i.value);
      if (n > 0) next[id] = String(n);
      else delete next[id];
      label.classList.toggle('set', n > 0);
      c.set(key, encodePairs(next));
    });
    return label;
  });
  c.onRefresh(() => (count.textContent = `${Object.keys(read()).length} set`));
  return h(
    'div',
    {},
    h('div', { class: 'row' }, h('span', { class: 'sub' }, key === 'mix' ? 'Mix' : 'Spawn at start'), count, button('Clear', () => (c.set(key, null), c.rebuild()))),
    h('div', { class: 'hint' }, hint),
    h('details', Object.keys(values).length > 0 ? { open: true } : {}, h('summary', {}, 'units'), h('div', { class: 'units' }, ...labels)),
  );
}

/** An Intercept's train, front to back. */
function trainWidget(c: Ctx): HTMLElement {
  const text = h('input', { type: 'text', value: c.p.get('train') ?? '', placeholder: 'blank: built from strength, threat, doctrine', style: 'width:100%;box-sizing:border-box' });
  text.addEventListener('input', () => c.set('train', text.value.trim()));
  const add = (short: string) => {
    text.value = text.value === 'all' ? short : [text.value.trim(), short].filter(Boolean).join(',');
    c.set('train', text.value);
  };
  const mode = c.p.get('mode') as BattleModeId | null;
  const trains = mode && MODES[mode]?.train;
  return h(
    'div',
    {},
    h('div', { class: 'sub' }, 'Train (front to back)'),
    text,
    h('div', { class: 'row' }, ...TRAIN_CAR_IDS.map((id) => button(TRAIN_CARS[id].short, () => add(TRAIN_CARS[id].short), TRAIN_CARS[id].name)), button('all', () => ((text.value = 'all'), c.set('train', 'all')), 'One of every car'), button('clear', () => ((text.value = ''), c.set('train', null)))),
    trains ? h('span', {}) : h('div', { class: 'warn' }, 'Only an Intercept fields this train: set Mode to Intercept.'),
  );
}

/** Integrity left at the start, by part, in percent. */
function wearWidget(c: Ctx): HTMLElement {
  const wear = paramValue('wear', c.p);
  return h(
    'div',
    { title: '?wear: integrity left at the start, in percent' },
    h('div', { class: 'sub' }, 'Integrity left (%)'),
    h(
      'div',
      { class: 'row' },
      ...wearPartsFor(c.p).map((part) => {
        const i = h('input', { type: 'number', class: 'n', min: 0, max: 100, step: 5, value: wear[part] ?? '', placeholder: '100' });
        i.addEventListener('input', () => {
          const next: Record<string, string | number> = { ...paramValue('wear', c.p) };
          if (i.value.trim() === '' || Number(i.value) >= 100) delete next[part];
          else next[part] = Math.max(0, Number(i.value));
          c.set('wear', encodePairs(next));
        });
        return h('label', {}, `${part} `, i);
      }),
    ),
  );
}

