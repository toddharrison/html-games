// The debug overlay, the dev panel (`?debug=1`, SPEC 11.5). The backquote key hides and shows it.
// For walking the valley with none of the game's cares (to look, and to listen): free roam (the survivor
// can't be hurt, and no thought stops the game), the real map to jump anywhere on, a list of places to jump
// to, the clock, and the weather. Under those: tick, time, position, the tile under the survivor and under
// the mouse, what the survivor can hear, stream counters, speed, reveal-rules, a test fire, a small console,
// and replay export and import.

import { BAND_NAMES, FEATURES, FLAG, TERRAIN } from '../content/terrain.ts';
import { describeRules } from '../sim/rules.ts';
import { STREAMS } from '../sim/rng.ts';
import { clock, daylight, formatClock, sightRadius } from '../sim/time.ts';
import type { Hearing } from '../sim/hearing.ts';
import { ALL, snowBand, weatherAt } from '../sim/weather.ts';
import { idx, inBounds, type World } from '../sim/world.ts';
import type { Session } from '../platform/session.ts';
import type { Vitals } from '../sim/state.ts';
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
  /** Open the real map, everything shown, to jump anywhere on. */
  jumpMap(): void;
  jump(x: number, y: number): void;
  /** This valley's places worth jumping to. */
  places(): { name: string; x: number; y: number }[];
  /** The weather from now on (an index into ALL), or from `ahead` three-hour periods on. */
  weather(w: number, ahead: number): void;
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
    const weather = h('select', {}, h('option', { value: '' }, 'weather…'), ...ALL.map((id, k) => h('option', { value: String(k) }, id)), h('option', { value: 'coming' }, 'storm coming (in 6 hours)'));
    weather.addEventListener('change', () => {
      if (weather.value === 'coming') {
        actions.weather(ALL.indexOf('cloudy'), 0);
        actions.weather(ALL.indexOf('thunderstorm'), 2);
      } else if (weather.value) actions.weather(Number(weather.value), 0);
      weather.value = '';
      weather.blur();
    });
    this.el.append(
      h('div', { class: 'head' }, `dev panel · ${VERSION} · \` hides it`),
      h('div', { class: 'row' }, this.safeBtn, h('button', { onclick: () => actions.jumpMap() }, 'map: jump anywhere'), places),
      h(
        'div',
        { class: 'row' },
        h('span', {}, 'clock'),
        h('button', { onclick: () => actions.skip(60) }, '+1 h'),
        ...TIMES.map(([name, at]) => h('button', { onclick: () => actions.skip(((at - this.minuteNow + 1440 - 1) % 1440) + 1) }, name)),
        h('button', { onclick: () => actions.skip(10 * 1440) }, '+10 days'),
        weather,
      ),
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
    const p = st.player;
    const lines = [
      `seed ${s.seed}${w.genSeed !== s.seed ? ` (valley from ${w.genSeed}, ${w.attempts} tries)` : ''}`,
      `tick ${st.tick} · day ${c.day} ${formatClock(c)} · light ${daylight(st.tick)} · sight ${sightRadius(st.tick)}`,
      `at ${p.x},${p.y} facing ${'NESW'[p.facing]} · step ${p.stepLeft}/${p.stepTotal}`,
      `here: ${tileInfo(w, p.x, p.y)}`,
      hover ? `mouse ${hover.x},${hover.y}: ${tileInfo(w, hover.x, hover.y)}` : 'mouse: off the view',
      `viewpoints ${st.viewpoints.filter(Boolean).length}/${st.viewpoints.length} · fires ${st.fires.length} · weather ${weatherAt(st)} · severe storm day ${st.weather.severeDay} · snowline band ${snowBand(st.tick)}`,
      `animals near: ${st.animals
        .filter((a) => a.mode !== 'gone' && Math.max(Math.abs(a.x - p.x), Math.abs(a.y - p.y)) <= 14)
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
