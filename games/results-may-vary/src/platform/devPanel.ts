// The dev panel (SPEC 18.10), dev server only: backquote shows and hides it over whatever is on the page. It drives
// the run only through `window.rmv` and tools/cheats.ts:
// - the state now: the day and time, the tick, the commands recorded, the hash; clean or DEV-TOUCHED;
// - the pace, times the clock's own (`rmv.rate`), and skips to evening (18:00) or dawn (06:00) by running the ticks
//   (`rmv.advance`), never by writing the time; a skip stops where the run ends;
// - Copy replay (tools/cheats.ts `replayFile`, to the clipboard and the box under it: `npm run replay`), and a reset
//   that clears the save and opens a fresh form;
// - the cheats, each made at the tick boundary after what is queued and kept in the run's list, which marks it:
//   components of any kind dealt here into the cabinet, ink a page met, set a body's numbers (harm through `hurt` and
//   `heal`), and reveal the laws. The reveal is the one place a screen reads the deal (SPEC 18.6), and it is here.

import { inField } from '@html-games/core/platform';
import { say } from '../content/text/index.ts';
import { TICKS_PER_DAY, TICKS_PER_HOUR, timeOf } from '../sim/clock.ts';
import { named } from '../sim/harm.ts';
import { sayPhrase } from '../sim/hook/notebook.ts';
import type { GameState } from '../sim/state.ts';
import { cheat, devTouched, replayFile, STATS, type Cheat, type Stat } from '../tools/cheats.ts';
import css from './devPanel.css?inline';
import { clearRun } from './saves.ts';
import { VERSION } from './version.ts';

/** The panel's paces, times the clock's ticks a second. */
const PACES = [1, 4, 16, 64];
/** Ticks from the day's turn (06:00) to evening, 18:00. */
const EVENING = 12 * TICKS_PER_HOUR;
/** Components one press of the cheat puts in the cabinet: the cabinet's own two of a kind. */
const COMPONENTS = 2;
const REFRESH_MS = 250;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, parent: HTMLElement, text = '', dev = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  if (dev) e.dataset.dev = dev;
  // A button never keeps the keyboard's focus: Space is the pause, not a second press.
  if (tag === 'button') e.addEventListener('mousedown', (ev) => ev.preventDefault());
  parent.appendChild(e);
  return e;
}

/** A select's options, kept as they are unless the list changed (the choice is kept if it is still there). */
function options(sel: HTMLSelectElement, list: { value: string; label: string }[]): void {
  const sig = list.map((o) => `${o.value}=${o.label}`).join('|');
  if (sel.dataset.sig === sig) return;
  const was = sel.value;
  sel.replaceChildren(...list.map((o) => Object.assign(document.createElement('option'), { value: o.value, textContent: o.label })));
  if (list.some((o) => o.value === was)) sel.value = was;
  sel.dataset.sig = sig;
}

const clock = (tick: number) => {
  const t = timeOf(tick);
  return { day: t.day, time: `${String(t.hour).padStart(2, '0')}:${String(t.minute).padStart(2, '0')}` };
};

const look = (id: string) => say(`hook.look.${id}`);

/** The deal, in words: what the reveal shows. */
function lawLines(s: GameState): { head: string; lines: string[] }[] {
  return [
    { head: say('dev.laws.cores'), lines: s.laws.cores.map((c) => say('dev.laws.core', { look: look(c.look), principle: say(`hook.principle.${c.principle}`), hum: say(`hook.hum.${c.hum}`), smell: say(`hook.smell.${c.smell}`) })) },
    { head: say('dev.laws.mods'), lines: s.laws.mods.map((m) => say('dev.laws.mod', { look: look(m.look), modifier: say(`hook.modifier.${m.modifier}`), smell: say(`hook.smell.${m.smell}`) })) },
    { head: say('dev.laws.flaws'), lines: s.laws.flaws.length ? s.laws.flaws.map((f) => say('dev.laws.flaw', { n: String(f.device), flaw: say(`hook.flaw.${f.flaw}`), odds: String(f.odds) })) : [say('dev.laws.noFlaws')] },
  ];
}

/** Listen for backquote; the panel is made the first time it is shown. */
export function installDevPanel(): void {
  let panel: { root: HTMLElement; refresh(): void } | null = null;
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Backquote' || e.repeat || inField(e.target)) return;
    e.preventDefault();
    panel ??= makePanel();
    panel.root.hidden = !panel.root.hidden;
    panel.refresh();
  });
}

function makePanel(): { root: HTMLElement; refresh(): void } {
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);
  const root = el('div', document.body);
  root.dataset.devPanel = '';
  root.hidden = true;

  const head = el('div', root);
  head.className = 'dev-head';
  el('b', head, say('dev.title'));
  const touched = el('span', head, '', 'touched');
  const status = el('div', root, '', 'status');
  status.className = 'dev-status';
  const noRun = el('div', root, say('dev.noRun'));
  const run = el('div', root);
  const now = el('div', run, '', 'now');
  const hashLine = el('div', run, '', 'hash');

  el('h3', run, say('dev.pace'));
  const paceRow = el('div', run);
  paceRow.className = 'dev-row';
  let pace = 1;
  const paceButtons = PACES.map((n) => {
    const b = el('button', paceRow, `×${n}`, `pace-${n}`);
    b.addEventListener('click', () => {
      pace = n;
      window.rmv?.rate(n);
      refresh();
    });
    return { b, n };
  });

  el('h3', run, say('dev.time'));
  const timeRow = el('div', run);
  timeRow.className = 'dev-row';
  el('button', timeRow, say('dev.evening'), 'evening').addEventListener('click', () => skip(EVENING));
  el('button', timeRow, say('dev.dawn'), 'dawn').addEventListener('click', () => skip(0));

  // The reset works with no run on the page too (a save that won't start, say).
  el('h3', root, say('dev.run'));
  const runRow = el('div', root);
  runRow.className = 'dev-row';
  const copy = el('button', runRow, say('dev.copy'), 'copy');
  copy.addEventListener('click', () => void copyReplay());
  el('button', runRow, say('dev.reset'), 'reset').addEventListener('click', () => {
    if (window.rmv) window.rmv.reset();
    else void clearRun().then(() => location.assign(location.pathname));
  });
  const box = el('textarea', root, '', 'replay');
  box.readOnly = true;
  box.hidden = true;

  const cheats = el('div', root);
  el('h3', cheats, say('dev.cheats'));
  const kindRow = el('div', cheats);
  kindRow.className = 'dev-row';
  el('span', kindRow, say('dev.components'));
  const kind = el('select', kindRow, '', 'kind');
  el('button', kindRow, say('dev.add'), 'add').addEventListener('click', () => made({ k: 'components', kind: kind.value, n: COMPONENTS }));
  const pageRow = el('div', cheats);
  pageRow.className = 'dev-row';
  el('span', pageRow, say('dev.page'));
  const page = el('select', pageRow, '', 'page');
  el('button', pageRow, say('dev.ink'), 'ink').addEventListener('click', () => made({ k: 'ink', kind: page.value }));
  el('div', cheats, say('dev.stats'));
  const statRow = el('div', cheats);
  statRow.className = 'dev-row';
  const body = el('select', statRow, '', 'body');
  const stat = el('select', statRow, '', 'stat');
  options(stat, Object.keys(STATS).map((k) => ({ value: k, label: say(`dev.stat.${k}`) })));
  const value = el('input', statRow, '', 'value');
  value.type = 'number';
  el('button', statRow, say('dev.set'), 'set').addEventListener('click', () => made({ k: 'stat', body: Number(body.value), stat: stat.value as Stat, value: Number(value.value) }));
  /** The chosen body's number into the box, when the choice changes. */
  const fillValue = () => {
    const b = window.rmv?.state().bodies.find((x) => x.id === Number(body.value));
    if (b) value.value = String(b[stat.value as Stat]);
  };
  body.addEventListener('change', fillValue);
  stat.addEventListener('change', fillValue);
  const revealRow = el('div', cheats);
  revealRow.className = 'dev-row';
  const reveal = el('button', revealRow, say('dev.reveal'), 'reveal');
  reveal.addEventListener('click', () => made({ k: 'reveal' }));
  const laws = el('div', cheats, '', 'laws');

  const tell = (text: string) => {
    status.textContent = text;
    refresh();
  };
  /** Make a cheat at the tick boundary, after what is queued (as the loop would apply it), and keep it. */
  const made = (c: Cheat) => {
    const r = window.rmv;
    if (!r) return;
    r.advance(0);
    tell(cheat(r.state(), c, r.record().length) ? say('dev.done') : say('dev.refused'));
    fillValue();
  };
  /** Run the ticks to the next time `at` ticks past 06:00, or to the run's end. */
  const skip = (at: number) => {
    const r = window.rmv;
    if (!r) return;
    const from = r.state().tick;
    const into = from % TICKS_PER_DAY;
    const to = from - into + at + (into < at ? 0 : TICKS_PER_DAY);
    r.advance(to - from);
    const s = r.state();
    const t = clock(s.ending?.tick ?? s.tick);
    const when = { day: String(t.day), time: t.time };
    tell(s.ending ? say('dev.ended', { kind: s.ending.kind, ...when }) : say('dev.skipped', { ticks: String(s.tick - from), ...when }));
  };
  const copyReplay = async () => {
    const r = window.rmv;
    if (!r) return;
    r.advance(0);
    const text = JSON.stringify(replayFile(r.state(), r.record(), VERSION));
    box.value = text;
    box.hidden = false;
    try {
      await navigator.clipboard.writeText(text);
      tell(say('dev.copied', { n: String(text.length) }));
    } catch {
      box.select();
      tell(say('dev.copyFailed'));
    }
  };

  let rmv: typeof window.rmv = undefined;
  let hashed = '';
  let lawsSig = '';
  function refresh(): void {
    if (root.hidden) return;
    const r = window.rmv;
    noRun.hidden = !!r;
    run.hidden = cheats.hidden = copy.hidden = !r;
    if (!r) {
      touched.textContent = '';
      return;
    }
    if (r !== rmv) {
      // A new run on the page: the clock's own pace, and its choices.
      rmv = r;
      pace = 1;
      hashed = '';
      lawsSig = 'new';
      box.hidden = true;
    }
    const s = r.state();
    const n = s.cheats?.length ?? 0;
    touched.textContent = devTouched(s) ? say('dev.touched', { n: String(n) }) : say('dev.clean');
    touched.className = devTouched(s) ? 'dev-touched' : 'dev-clean';
    const t = clock(s.tick);
    now.textContent = say('dev.now', { day: String(t.day), time: t.time, tick: String(s.tick), commands: String(r.record().length) });
    const sig = `${s.tick}/${n}/${r.record().length}`;
    if (sig !== hashed) {
      hashed = sig;
      hashLine.textContent = say('dev.hash', { hash: r.hash() });
    }
    for (const { b, n: p } of paceButtons) b.classList.toggle('on', p === pace);
    options(kind, [...s.laws.cores, ...s.laws.mods].map((c) => ({ value: c.look, label: look(c.look) })));
    const open = s.known.kinds.filter((p) => !p.ink);
    options(page, open.length ? open.map((p) => ({ value: p.kind, label: look(p.kind) })) : [{ value: '', label: say('dev.noPage') }]);
    const hadBody = body.dataset.sig;
    options(body, s.bodies.map((b) => ({ value: String(b.id), label: say('dev.body', { id: String(b.id), name: sayPhrase(named(s, b)) }) })));
    if (body.dataset.sig !== hadBody) fillValue();
    const revealed = s.cheats?.some((c) => c.cheat.k === 'reveal') ?? false;
    reveal.disabled = revealed;
    const sigLaws = revealed ? `${s.laws.flaws.length}` : '';
    if (sigLaws !== lawsSig) {
      lawsSig = sigLaws;
      laws.replaceChildren();
      if (revealed) {
        for (const part of lawLines(s)) {
          el('h3', laws, part.head);
          const list = el('div', laws);
          list.className = 'dev-laws';
          for (const line of part.lines) el('div', list, line);
        }
      }
    }
  }
  window.setInterval(refresh, REFRESH_MS);
  return { root, refresh };
}
