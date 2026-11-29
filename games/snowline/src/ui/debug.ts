// The debug overlay, the dev panel (`?debug=1`, SPEC 11.5). The backquote key hides and shows it.
// For walking the valley with none of the game's cares (to look, and to listen): free roam (the survivor
// can't be hurt, and no thought stops the game), free builds (anything made or built from nothing), the real map to jump anywhere on, a list of places to jump
// to, the clock, and the weather. Under those: tick, time, position, the tile under the survivor and under
// the mouse, what the survivor can hear, stream counters, speed, reveal-rules, a test fire, a small console,
// and replay export and import.

import { BAND_NAMES, FEATURES, FLAG, TERRAIN } from '../content/terrain.ts';
import { abroad } from '../sim/animals.ts';
import { describeRules } from '../sim/rules.ts';
import { STREAMS } from '../sim/rng.ts';
import { clock, formatClock } from '../sim/time.ts';
import { lightNow, moonlight, moonPhase, sightOf } from '../sim/sight.ts';
import type { Hearing } from '../sim/hearing.ts';
import { ALL, skyNow, snowBand } from '../sim/weather.ts';
import { idx, inBounds, type World } from '../sim/world.ts';
import type { Session } from '../platform/session.ts';
import type { SkySet, Vitals } from '../sim/state.ts';
import { VERSION } from '../platform/version.ts';
import { h } from './dom.ts';

export const SPEEDS = [0, 1, 4, 16, 64, 120];

export interface DebugActions {
  setSpeed(speed: number): void;
  fire(): void;
  exportReplay(): void;
  importReplay(file: File): void;
  toggleMap(): void;
  give(k: string, d: number, n: number): void;
  vital(vital: keyof Vitals, value: number): void;
  /** Free roam on or off. */
  safe(on: boolean): void;
  /** Free builds on or off: make and build anything, from nothing. */
  free(on: boolean): void;
  /** Lightning strikes a tree near the survivor. */
  strike(): void;
  /** Open the real map, everything shown, to jump anywhere on. */
  jumpMap(): void;
  jump(x: number, y: number): void;
  /** This valley's places worth jumping to. */
  places(): { name: string; x: number; y: number }[];
  /** The weather from now on (an index into ALL), or from `ahead` three-hour periods on. */
  weather(w: number, ahead: number): void;
  /** Each part of the weather set by hand over the forecast (a part left out follows it), or null for the forecast. */
  sky(set: SkySet | null): void;
  skip(minutes: number): void;
}

/** Times of day to jump the clock to, in minutes after midnight. */
const TIMES: [string, number][] = [
  ['dawn', 5 * 60 + 30],
  ['noon', 12 * 60],
  ['dusk', 19 * 60 + 30],
  ['night', 23 * 60],
];
const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

/** The parts of the weather that can be set by hand: each a choice of values (with a word where one fits), or the forecast. */
type Part = 'wind' | 'rain' | 'snow' | 'thunder' | 'cloud' | 'fog';
const PARTS: [Part, [number | boolean, string][]][] = [
  ['wind', [[0, 'calm'], [0.1, ''], [0.2, 'light'], [0.3, ''], [0.4, 'breezy'], [0.5, ''], [0.6, 'windy'], [0.7, ''], [0.8, ''], [0.9, 'gale'], [1, 'storm']]],
  ['rain', [[0, 'none'], [0.1, ''], [0.2, 'light drizzle'], [0.35, 'drizzle'], [0.5, ''], [0.6, ''], [0.7, 'rain'], [0.8, ''], [0.9, 'heavy'], [1, 'downpour']]],
  ['snow', [[false, 'rain'], [true, 'snow']]],
  ['thunder', [[0, 'none'], [1, 'far off'], [2, 'overhead']]],
  ['cloud', [[0, 'clear'], [0.15, 'some'], [0.25, 'overcast'], [0.5, 'dark'], [0.8, 'black']]],
  ['fog', [[0, 'none'], [0.15, 'mist'], [0.3, 'fog'], [0.6, 'thick']]],
];
/** What each part is called in its list. */
const PART_LABEL: Record<Part, string> = { wind: 'wind', rain: 'rain', snow: 'falls as', thunder: 'thunder', cloud: 'cloud', fog: 'fog' };

export class DebugPanel {
  readonly el = h('div', { class: 'debug' });
  revealMap = false;
  revealRules = false;
  private readonly info = h('pre', {});
  private readonly rules = h('div', { class: 'rules' });
  private readonly speedRow = h('div', { class: 'row' });
  private speed = 1;
  private lastUpdate = 0;
  private readonly safeBtn = h('button', { onclick: () => this.actions.safe(!this.safe) }, 'free roam: off');
  private safe = false;
  private readonly freeBtn = h('button', { onclick: () => this.actions.free(!this.free) }, 'free builds: off');
  private free = false;
  /** One list per part of the weather; the first choice in each is the forecast. */
  private readonly parts = new Map<Part, HTMLSelectElement>();
  /** Minutes after midnight now, for the clock buttons. */
  private minuteNow = 0;

  private readonly actions: DebugActions;

  constructor(actions: DebugActions) {
    this.actions = actions;
    for (const s of SPEEDS) {
      this.speedRow.append(
        h('button', { 'data-speed': s, onclick: () => this.setSpeed(s) }, s === 0 ? 'pause' : `${s}×`),
      );
    }
    const file = h('input', { type: 'file', accept: '.json,application/json' });
    file.addEventListener('change', () => {
      if (file.files?.[0]) actions.importReplay(file.files[0]);
      file.value = '';
    });
    // Places to jump to: worked out the first time the list is opened (it scans the valley).
    const places = h('select', {}, h('option', { value: '' }, 'jump to a place…'));
    const fill = () => {
      if (places.childElementCount > 1) return;
      for (const p of actions.places()) places.append(h('option', { value: `${p.x},${p.y}` }, `${p.name} (${p.x},${p.y})`));
    };
    places.addEventListener('pointerdown', fill);
    places.addEventListener('focus', fill);
    places.addEventListener('change', () => {
      const [x, y] = places.value.split(',').map(Number);
      if (places.value) actions.jump(x!, y!);
      places.value = '';
      places.blur();
    });
    // A whole kind of weather: the forecast from now on becomes it, and anything set by hand is let go.
    const weather = h('select', {}, h('option', { value: '' }, 'forecast…'), ...ALL.map((id, k) => h('option', { value: String(k) }, id)), h('option', { value: 'coming' }, 'storm coming (in 6 hours)'));
    weather.addEventListener('change', () => {
      if (weather.value) actions.sky(null);
      if (weather.value === 'coming') {
        actions.weather(ALL.indexOf('cloudy'), 0);
        actions.weather(ALL.indexOf('thunderstorm'), 2);
      } else if (weather.value) actions.weather(Number(weather.value), 0);
      weather.value = '';
      weather.blur();
    });
    this.el.append(
      h('div', { class: 'head' }, `dev panel · ${VERSION} · \` hides it`),
      h('div', { class: 'row' }, this.safeBtn, this.freeBtn, h('button', { onclick: () => actions.jumpMap() }, 'map: jump anywhere'), places),
      h(
        'div',
        { class: 'row' },
        h('span', {}, 'clock'),
        h('button', { onclick: () => actions.skip(60) }, '+1 h'),
        ...TIMES.map(([name, at]) => h('button', { onclick: () => actions.skip(((at - this.minuteNow + 1440 - 1) % 1440) + 1) }, name)),
        h('button', { onclick: () => actions.skip(10 * 1440) }, '+10 days'),
      ),
      h('div', { class: 'row' }, h('span', {}, 'weather'), weather, ...this.partLists(), h('button', { onclick: () => actions.sky(null) }, 'all forecast'), h('button', { onclick: () => actions.strike() }, 'lightning strike')),
      this.info,
      this.speedRow,
      h(
        'div',
        { class: 'row' },
        h('button', { onclick: () => this.toggle('map') }, 'reveal map'),
        h('button', { onclick: () => this.toggle('rules') }, 'reveal rules'),
        h('button', { onclick: () => actions.toggleMap() }, 'map'),
      ),
      h(
        'div',
        { class: 'row' },
        h('button', { onclick: () => actions.fire() }, 'test fire here'),
        h('button', { onclick: () => actions.exportReplay() }, 'export replay'),
        h('label', { class: 'file' }, 'import replay', file),
      ),
      this.console(),
      this.rules,
    );
    this.markSpeed();
  }

  /** A list for each part of the weather; changing any sends them all (what's on "forecast" is left out). */
  private partLists(): HTMLSelectElement[] {
    const send = () => {
      const set: SkySet = {};
      for (const [part, list] of this.parts) {
        if (!list.value) continue;
        if (part === 'snow') set.snow = list.value === 'true';
        else set[part] = Number(list.value);
      }
      this.actions.sky(Object.keys(set).length ? set : null);
    };
    return PARTS.map(([part, values]) => {
      const list = h(
        'select',
        { title: PART_LABEL[part] },
        h('option', { value: '' }, `${PART_LABEL[part]}: forecast`),
        ...values.map(([v, word]) => h('option', { value: String(v) }, `${PART_LABEL[part]} ${typeof v === 'number' && part !== 'thunder' ? v : ''}${word ? ` ${word}` : ''}`.replace(/  +/g, ' '))),
      );
      list.addEventListener('change', () => {
        send();
        list.blur();
      });
      this.parts.set(part, list);
      return list;
    });
  }

  /** A tiny console: `give <item> [data] [count]`, `set <vital> <value>`. */
  private console(): HTMLElement {
    const box = h('input', { type: 'text', placeholder: 'give stick 0 4 · set hydration 20', spellcheck: 'false' });
    const out = h('span', { class: 'out' });
    box.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const [cmd, a, b, c] = box.value.trim().split(/\s+/);
      if (cmd === 'give' && a) {
        this.actions.give(a, b === undefined ? -1 : Number(b), c === undefined ? 1 : Number(c));
        out.textContent = `gave ${a}`;
      } else if (cmd === 'set' && a && b) {
        this.actions.vital(a as keyof Vitals, Number(b));
        out.textContent = `set ${a}`;
      } else out.textContent = 'give <item> [data] [n] · set <vital> <value>';
      box.value = '';
    });
    return h('div', { class: 'row console' }, box, out);
  }

  setSpeed(s: number): void {
    this.speed = s;
    this.actions.setSpeed(s);
    this.markSpeed();
  }

  private markSpeed(): void {
    for (const b of this.speedRow.querySelectorAll('button')) b.classList.toggle('on', Number(b.dataset.speed) === this.speed);
  }

  private toggle(what: 'map' | 'rules'): void {
    if (what === 'map') this.revealMap = !this.revealMap;
    else this.revealRules = !this.revealRules;
    this.rules.hidden = !this.revealRules;
    this.lastUpdate = 0;
  }

  update(s: Session, hover: { x: number; y: number } | null, now: number, heard: Hearing | null = null): void {
    if (now - this.lastUpdate < 200 || this.el.hidden) return;
    this.lastUpdate = now;
    const st = s.state;
    const w = s.world;
    const c = clock(st.tick);
    this.minuteNow = c.minute;
    this.safe = !!st.dev?.safe;
    this.safeBtn.textContent = `free roam: ${this.safe ? 'ON (can\u2019t be hurt)' : 'off'}`;
    this.safeBtn.classList.toggle('on', this.safe);
    this.free = !!st.dev?.free;
    this.freeBtn.textContent = `free builds: ${this.free ? 'ON (no materials)' : 'off'}`;
    this.freeBtn.classList.toggle('on', this.free);
    // The lists show what's set by hand now (a replay, or "all forecast", can change it from outside).
    const set = st.dev?.sky;
    for (const [part, list] of this.parts) {
      if (document.activeElement === list) continue;
      const v = set?.[part];
      list.value = v === undefined ? '' : String(v);
      list.classList.toggle('on', v !== undefined);
    }
    const p = st.player;
    const lines = [
      `seed ${s.seed}${w.genSeed !== s.seed ? ` (valley from ${w.genSeed}, ${w.attempts} tries)` : ''}`,
      `tick ${st.tick} · day ${c.day} ${formatClock(c)} · light ${lightNow(st)} (moon ${moonPhase(st.tick).lit.toFixed(2)} lit, ${moonlight(st).toFixed(2)} now) · sight ${sightOf(st)}`,
      `at ${p.x},${p.y} facing ${'NESW'[p.facing]} · step ${p.stepLeft}/${p.stepTotal}`,
      `here: ${tileInfo(w, p.x, p.y)}`,
      hover ? `mouse ${hover.x},${hover.y}: ${tileInfo(w, hover.x, hover.y)}` : 'mouse: off the view',
      `viewpoints ${st.viewpoints.filter(Boolean).length}/${st.viewpoints.length} · fires ${st.fires.length} · weather ${skyLine(st)} · severe storm day ${st.weather.severeDay} · snowline band ${snowBand(st, st.tick)}`,
      `animals near: ${st.animals
        .filter((a) => abroad(a) && Math.max(Math.abs(a.x - p.x), Math.abs(a.y - p.y)) <= 14)
        .map((a) => `${a.kind}@${a.x},${a.y} ${a.mode}`)
        .join(', ') || 'none'}`,
      // What the sim says can be heard here (sim/hearing.ts): a `?` marks what's too faint to stand out.
      heard
        ? `hears: ${heard.sources.slice(0, 6).map((x) => `${x.kind}${x.dir < 0 ? ' here' : ` ${COMPASS[x.dir]}`} ${x.level.toFixed(2)}${x.clear ? '' : '?'}`).join(', ') || 'nothing placed'}`
        : 'hears: (not worked out yet)',
      heard
        ? `all round: ${Object.entries(heard.beds)
            .filter(([, v]) => typeof v === 'number' && v > 0.01)
            .map(([k, v]) => `${k} ${(v as number).toFixed(2)}`)
            .join(', ')}${heard.beds.rain > 0 ? ` on ${heard.beds.surface}` : ''}${heard.beds.hushed ? ' · birds hushed' : ''}`
        : '',
      `streams: ${STREAMS.filter((n) => n in st.rng)
        .map((n) => `${n} ${st.rng[n].n}`)
        .join(', ')}`,
      `commands logged ${s.log.length}`,
    ];
    this.info.textContent = lines.join('\n');
    if (this.revealRules && !this.rules.childElementCount) {
      const rows = describeRules(st.rules);
      this.rules.append(
        h('div', { class: 'head' }, `the deal (plant deck reshuffled ${st.rules.reshuffles}×)`),
        h('table', {}, ...rows.map((r) => h('tr', {}, h('td', {}, r.row), h('td', {}, r.thing), h('td', {}, r.outcome)))),
      );
    }
  }
}

/** The weather for the readout: the forecast's kind, and each part as it is now (* where set by hand). */
function skyLine(st: Session['state']): string {
  const k = skyNow(st);
  const o = st.dev?.sky ?? {};
  const mark = (part: Part) => (o[part] !== undefined ? '*' : '');
  const thunder = k.thunder === 2 ? 'overhead' : k.thunder === 1 ? 'far' : k.thunder === 0 ? 'none' : 'by forecast';
  return `${k.id}: wind ${k.wind}${mark('wind')} rain ${k.rain}${mark('rain')}${o.snow !== undefined ? ` as ${o.snow ? 'snow' : 'rain'}*` : ''} thunder ${thunder}${mark('thunder')} cloud ${k.gloom}${mark('cloud')} fog ${k.fog}${mark('fog')}`;
}

function tileInfo(w: World, x: number, y: number): string {
  if (!inBounds(x, y)) return 'off the map';
  const i = idx(x, y);
  const f = w.feature[i]!;
  const flags = Object.entries(FLAG)
    .filter(([, bit]) => w.flags[i]! & bit)
    .map(([k]) => k);
  return [
    TERRAIN[w.terrain[i]!]!.name,
    BAND_NAMES[w.band[i]!],
    `elev ${w.elev[i]}`,
    f ? `${FEATURES[f]!.name}#${w.data[i]}` : '',
    w.water[i] ? `water ${w.water[i]}` : '',
    flags.join('+'),
  ]
    .filter(Boolean)
    .join(', ');
}
