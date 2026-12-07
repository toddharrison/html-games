// The playtest kit's page side (SPEC 17.6), dev server only: app.ts imports this module behind
// `import.meta.env.DEV`, so none of it is in `npm run build`'s output. It gives
// - jump-to scenes: `/?scene=<name>&seed=<seed>` plays tools/scenes.ts's commands from the seed and opens the run;
// - the dev panel (the backquote key): the scenes as links, extra speeds, Skip to arrival, Pass 1 / 7 days,
//   the cheats (marked: the run is dev-touched), the state hash, and Copy replay (`npm run replay`);
// - `window.deadhead`, the tour's handle on the page.
// Its words are here, not in the text table: the table ships with the game, and none of this does.

import { lawWaiting } from '../sim/inspection.ts';
import { encodeWav, toBase64 } from '@html-games/sound';
import { hear } from '../sim/hearing.ts';
import { renderShip, renderTune } from './sound.ts';
import type { ComponentId } from '../content/ships/format.ts';
import { EVENTS } from '../content/events/index.ts';
import { DAY, HOUR, STEPS_PER_SECOND } from '../content/tuning.ts';
import { applyCommand } from '../sim/commands.ts';
import { hashValue } from '../sim/hash.ts';
import { presetSetup } from '../sim/setup.ts';
import { nameAt } from '../sim/sector/tell.ts';
import type { Command, GameState, RefitChange } from '../sim/state.ts';
import { stationSpot } from '../sim/tasks.ts';
import { applyCheat, replayFile, type Cheat, type CheatAt, type ReplayFile } from '../tools/cheats.ts';
import { playScene, SCENES, sceneSeed, type SceneUi } from '../tools/scenes.ts';
import type { Plan } from '../sim/deck.ts';
import type { Camera } from '../render/camera.ts';
import type { DeckLayout } from '../render/layout.ts';
import type { PortTab } from '../ui/port.ts';
import type { BrokerPaper } from '../ui/broker/broker.ts';
import { pageStore, type Store } from './storage.ts';
import type { Session } from './app.ts';

/** The cheats made on this run, kept beside the save (SPEC 17.6): `{ run: seed, cheats }`. */
const DEV_KEY = 'deadhead/dev';

/** What the run screen lends the panel. */
export interface DevHooks {
  session: Session;
  plan: Plan;
  version: string;
  /** A new run (signed, or a scene) rather than one resumed. */
  fresh: boolean;
  /** The scene it was started from, and what to open once it is up. */
  scene: string | null;
  ui: SceneUi;
  host: HTMLElement;
  /** Apply the UI's queued commands now (as the frame loop does), recording the ones taken. */
  flush(): void;
  /** One sim step, as the frame loop takes it (autosaves at the sim's marks). */
  step(): void;
  save(): void;
  notice(text: string, warn?: boolean): void;
  openPort(tab: PortTab): void;
  /** Go up to the yard's drawing table with a list of changes pencilled. */
  openTable(changes: readonly RefitChange[]): void;
  /** Take up one of the broker's papers (a hull's survey, the bill for her, the bill selling up) over the port's. */
  openBroker(paper: BrokerPaper): void;
  /** M5a: open the notebook or the gazetteer. */
  panel(what: 'notebook' | 'almanac'): void;
  course(place: number): void;
  camera(): Camera;
  layout(): DeckLayout;
  canvas: HTMLCanvasElement;
  /** Set the frame loop's rate: steps a second, or null for the clock's own. */
  rate(f: () => number | null): void;
}

const W = {
  title: 'Dev',
  clean: 'clean',
  touched: (n: number) => `DEV-TOUCHED: ${n} cheat${n === 1 ? '' : 's'}`,
  scenes: 'Scenes',
  seed: 'seed',
  time: 'Time',
  off: 'clock',
  lapse6: 'lapse 6 h/s',
  skip: 'Skip to arrival',
  day1: 'Pass 1 day',
  day7: 'Pass 7 days',
  cheats: 'Cheats (mark the run)',
  money: '+5,000 marks',
  fire: 'Fire',
  fault: 'Drive fault',
  hand: 'Add a hand',
  dryTank: 'Dry tank',
  copy: 'Copy replay',
  copied: (n: number) => `Replay copied (${n.toLocaleString('en-GB')} chars). Paste it into a file: npm run replay -w deadhead -- <file.json>`,
  copyFailed: 'The clipboard said no: the replay is in the box below, selected.',
  refused: (what: string) => `Not now: ${what}.`,
  stopped: (why: string) => `Stopped: ${why}.`,
  scene: (name: string, seed: string) => `Scene "${name}" on seed ${seed} (dev).`,
  sceneFailed: (name: string, seed: string, why: string) => `The scene "${name}" can't be reached on seed ${seed}: ${why}.`,
  tryDefault: 'Try its own seed',
  playing: (name: string) => `Playing the scene "${name}"…`,
  keyHint: 'backquote toggles',
};

// ---- Jump-to scenes ----

/** Start the page on a scene: play its commands from the seed, then open the run (the save is replaced). */
export function openScene(root: HTMLElement, name: string, seed: string | null, open: (session: Session, notice: string, ui: SceneUi, scene: string) => void): void {
  const use = seed || sceneSeed(name);
  const note = document.createElement('div');
  note.className = 'dev-scene-note';
  note.textContent = W.playing(name);
  root.appendChild(note);
  // Off the URL once it is played, so a reload resumes the run (the panel's links jump again).
  history.replaceState(null, '', location.pathname);
  setTimeout(() => {
    let r;
    try {
      r = playScene(name, presetSetup(use));
    } catch (e) {
      note.textContent = W.sceneFailed(name, use, (e as Error).message);
      const a = document.createElement('a');
      a.href = `?scene=${encodeURIComponent(name)}`;
      a.textContent = W.tryDefault;
      note.append(' ', a);
      console.warn(note.textContent);
      return;
    }
    note.remove();
    open({ state: r.state, recorded: r.recorded }, W.scene(name, use), r.ui, name);
  }, 20);
}

// ---- The dev log of cheats ----

function loadCheats(store: Store | null, s: GameState): CheatAt[] {
  try {
    const r = JSON.parse(store?.getItem(DEV_KEY) ?? 'null') as { run?: string; cheats?: CheatAt[] } | null;
    if (!r || r.run !== s.seed || !Array.isArray(r.cheats)) return [];
    return r.cheats.filter((c) => c.at <= s.tick);
  } catch {
    return [];
  }
}

function saveCheats(store: Store | null, s: GameState, cheats: CheatAt[]): void {
  try {
    if (cheats.length) store?.setItem(DEV_KEY, JSON.stringify({ run: s.seed, cheats }));
    else store?.removeItem(DEV_KEY);
  } catch {
    // A dev convenience: the replay still says what it was.
  }
}

// ---- The panel ----

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  parent.appendChild(e);
  return e;
}

const CSS = `
.dev-panel { position: fixed; right: 8px; bottom: 8px; z-index: 100; width: 330px; max-height: 80vh; overflow: auto;
  background: #101418ee; color: #d8e0e4; border: 1px solid #5a6a74; border-radius: 4px; padding: 6px 8px;
  font: 11px/1.4 ui-monospace, Menlo, monospace; box-shadow: 0 2px 10px #0008; }
.dev-panel[hidden] { display: none; }
.dev-panel h3 { margin: 4px 0 2px; font-size: 11px; color: #9fb3bf; font-weight: normal; text-transform: uppercase; letter-spacing: 0.05em; }
.dev-panel .dev-head { display: flex; justify-content: space-between; gap: 6px; }
.dev-panel .dev-touched { color: #ff8a70; font-weight: bold; }
.dev-panel .dev-clean { color: #8fd18f; }
.dev-panel .dev-links { display: flex; flex-wrap: wrap; gap: 0 8px; }
.dev-panel a { color: #9cd0ff; }
.dev-panel button, .dev-panel select { font: inherit; margin: 1px 2px 1px 0; padding: 1px 5px; background: #26313a; color: #e8eef0;
  border: 1px solid #5a6a74; border-radius: 3px; cursor: pointer; }
.dev-panel button.on { background: #6a5420; border-color: #c9a040; }
.dev-panel .dev-status { margin-top: 4px; color: #f0d890; min-height: 1.4em; }
.dev-panel textarea { width: 100%; height: 60px; font: 10px ui-monospace, monospace; }
.dev-scene-note { position: fixed; inset: 40% 0 auto; text-align: center; font: 16px ui-monospace, monospace; color: #d8e0e4; }
.dev-scene-note a { color: #9cd0ff; }
`;

/** Attach the panel and `window.deadhead` to a run screen. Returns a function that takes them down. */
export function attachDev(h: DevHooks): () => void {
  const store = pageStore();
  const s = h.session.state;
  const cheats: CheatAt[] = h.fresh ? [] : loadCheats(store, s);
  saveCheats(store, s, cheats);
  // Extra speeds: steps a second at action pace (16x, 32x) and lapse (6 h a second), or the clock's own.
  let actionBoost = 0;
  let lapseBoost = false;
  h.rate(() => {
    if (s.clock.pace === 'action' && actionBoost) return STEPS_PER_SECOND.action[0] * actionBoost;
    if (s.clock.pace === 'lapse' && lapseBoost) return STEPS_PER_SECOND.lapse[2] * 6;
    return null;
  });

  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const panel = el('div', 'dev-panel', h.host);
  panel.hidden = true;
  const head = el('div', 'dev-head', panel);
  el('b', '', head, W.title);
  const touched = el('span', '', head);
  const hashLine = el('div', '', panel);

  el('h3', '', panel, W.scenes);
  const links = el('div', 'dev-links', panel);
  for (const sc of SCENES) {
    const a = el('a', '', links, sc.name);
    a.href = `?scene=${sc.name}&seed=${encodeURIComponent(s.seed)}`;
    a.title = sc.about;
  }

  el('h3', '', panel, W.time);
  const speedRow = el('div', '', panel);
  const speedButtons: [HTMLButtonElement, () => boolean][] = [];
  const speed = (label: string, on: () => boolean, set: () => void) => {
    const b = el('button', '', speedRow, label);
    b.addEventListener('click', () => {
      set();
      refresh();
    });
    speedButtons.push([b, on]);
  };
  speed(W.off, () => actionBoost === 0, () => (actionBoost = 0));
  speed('16×', () => actionBoost === 16, () => (actionBoost = 16));
  speed('32×', () => actionBoost === 32, () => (actionBoost = 32));
  speed(W.lapse6, () => lapseBoost, () => (lapseBoost = !lapseBoost));
  const timeRow = el('div', '', panel);
  el('button', '', timeRow, W.skip).addEventListener('click', () => status(skip()));
  el('button', '', timeRow, W.day1).addEventListener('click', () => status(passDays(1)));
  el('button', '', timeRow, W.day7).addEventListener('click', () => status(passDays(7)));

  el('h3', '', panel, W.cheats);
  const cheatRow = el('div', '', panel);
  el('button', '', cheatRow, W.money).addEventListener('click', () => status(cheat({ k: 'money', amount: 5000 }, 'money')));
  el('button', '', cheatRow, W.fault).addEventListener('click', () => status(cheat({ k: 'fault', part: 'drive' as ComponentId }, 'the drive is already at fault')));
  el('button', '', cheatRow, W.hand).addEventListener('click', () => status(cheat({ k: 'hand' }, 'no berth free')));
  el('button', '', cheatRow, W.dryTank).addEventListener('click', () => status(cheat({ k: 'dryTank' }, 'only under way')));
  const eventRow = el('div', '', panel);
  const pick = el('select', '', eventRow);
  for (const e of EVENTS) {
    const o = el('option', '', pick, `${e.id} (${e.where})`);
    o.value = e.id;
  }
  el('button', '', eventRow, W.fire).addEventListener('click', () => status(cheat({ k: 'event', id: pick.value }, 'an event is already up')));

  const copyRow = el('div', '', panel);
  el('button', '', copyRow, W.copy).addEventListener('click', () => void copyReplay());
  el('span', '', copyRow, ` ${W.keyHint}`);
  const statusLine = el('div', 'dev-status', panel);
  let box: HTMLTextAreaElement | null = null;

  const state = () => h.session.state;
  const status = (text: string | null) => {
    statusLine.textContent = text ?? '';
    hashAt = -1;
    refresh();
  };
  let hashAt = -1;
  const refresh = () => {
    touched.textContent = cheats.length ? W.touched(cheats.length) : W.clean;
    touched.className = cheats.length ? 'dev-touched' : 'dev-clean';
    for (const [b, on] of speedButtons) b.classList.toggle('on', on());
    if (!panel.hidden && hashAt !== state().tick) {
      hashAt = state().tick;
      hashLine.textContent = `tick ${state().tick} · hash ${hashValue(state())} · ${h.session.recorded.length} commands`;
    }
  };
  const timer = window.setInterval(refresh, 500);

  /** Issue a command now (after anything queued), recording it as the loop would. */
  const issue = (cmd: Command): boolean => {
    h.flush();
    const ok = applyCommand(state(), cmd);
    if (ok) h.session.recorded.push({ at: state().tick, cmd });
    return ok;
  };
  const cheat = (c: Cheat, why: string): string | null => {
    h.flush();
    if (!applyCheat(state(), c)) return W.refused(why);
    cheats.push({ at: state().tick, after: h.session.recorded.length, cheat: c });
    saveCheats(store, state(), cheats);
    h.save();
    return null;
  };
  /** Step until `stop` says why (it may issue commands on the way). */
  const runUntil = (stop: () => string | null, max = 5_000_000): string => {
    h.flush();
    for (let i = 0; i < max; i++) {
      const why = stop();
      if (why) return why;
      h.step();
    }
    return 'it went on too long';
  };
  const trouble = (x: GameState): string | null =>
    x.event ? 'an event' : lawWaiting(x) ? 'the customs paper' : x.alerts.length ? 'an incident' : x.ending && !x.ending.flyOn ? 'the run is over' : null;
  /** Lapse on to the next docking, incident, or event, whichever comes first: real steps, recorded commands. */
  const skip = (): string => {
    const x = state();
    if (!x.flight) return W.refused('she is not under way');
    const first = trouble(x);
    if (first) return W.refused(`${first} needs you first`);
    if (x.clock.pace !== 'lapse' && !issue({ c: 'pace', pace: 'lapse' })) return W.refused('lapse is refused');
    return W.stopped(runUntil(() => (x.flight === null ? `docked at ${nameAt(x.sector, `#l${x.ship.docked}`)}` : trouble(x))));
  };
  /** Pass days: time passed at the dock office in port, lapse under way; stops for whatever comes. */
  const passDays = (n: number): string => {
    const x = state();
    const until = x.time + n * DAY;
    const first = trouble(x);
    if (first) return W.refused(`${first} needs you first`);
    return W.stopped(runUntil(() => {
      const t = trouble(x);
      if (t) return t;
      if (x.time >= until && x.wait === null) return `${n} day${n === 1 ? '' : 's'} passed`;
      if (x.flight === null && x.wait === null && x.time < until) {
        if (!issue({ c: 'wait', hours: Math.min(24 * 7, Math.max(1, Math.ceil((until - x.time) / HOUR))) })) return 'time can\'t be passed here';
      } else if (x.flight && x.clock.pace !== 'lapse' && !issue({ c: 'pace', pace: 'lapse' })) return 'lapse is refused';
      return null;
    }));
  };
  const replay = (): ReplayFile => {
    h.flush();
    return replayFile(state(), h.session.recorded, cheats, h.version, h.scene ?? undefined);
  };
  const copyReplay = async () => {
    const text = JSON.stringify(replay());
    (window as unknown as { deadheadReplay: string }).deadheadReplay = text;
    try {
      await navigator.clipboard.writeText(text);
      status(W.copied(text.length));
    } catch {
      box ??= el('textarea', '', panel);
      box.value = text;
      box.select();
      status(W.copyFailed);
    }
  };
  const toggle = (e: KeyboardEvent) => {
    if (e.key !== '`' && e.code !== 'Backquote') return;
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    panel.hidden = !panel.hidden;
    refresh();
  };
  window.addEventListener('keydown', toggle);
  refresh();
  if (h.scene) h.save();
  if (h.ui && 'port' in h.ui) h.openPort(h.ui.port);
  else if (h.ui && 'panel' in h.ui) h.panel(h.ui.panel);
  else if (h.ui && 'table' in h.ui) {
    // The yard's sheet under it, so putting the pencil down lands there.
    h.openPort('yard');
    h.openTable(h.ui.table);
  } else if (h.ui && 'broker' in h.ui) {
    // The board under it, as when the paper is taken up from there.
    h.openPort('yard');
    h.openBroker(h.ui.broker);
  }

  // For scripts (npm run tour): read the run, find a tile's centre on the canvas to click, and the kit's
  // controls. `fireEvent` and `customs` are cheats (recorded, the run marked); the tour's other shortcuts write
  // `state()` directly, and play never uses them.
  (window as unknown as { deadhead: unknown }).deadhead = {
    state,
    spot: (id: string) => stationSpot(h.plan, id),
    course: h.course,
    fireEvent: (id: string) => cheat({ k: 'event', id }, 'event') === null,
    customs: (tons = 6) => cheat({ k: 'customs', tons }, 'customs') === null,
    cheat: (c: Cheat) => cheat(c, c.k) === null,
    cheats: () => cheats,
    recorded: () => h.session.recorded,
    camera: h.camera,
    tile: (deck: number, x: number, y: number) => {
      const layout = h.layout();
      const o = layout.origins[deck]!;
      const r = h.canvas.getBoundingClientRect();
      return { x: r.left + o.x + (x + 0.5) * layout.scale, y: r.top + o.y + (y + 0.5) * layout.scale };
    },
    boost: (action: number, lapse: boolean) => {
      actionBoost = action;
      lapseBoost = lapse;
      refresh();
    },
    skip,
    passDays,
    replay,
    panel: (show: boolean) => {
      panel.hidden = !show;
      refresh();
    },
    /** A seeded offline render of what is heard now (SPEC 18.5): a WAV as base64, the same for the same seed. */
    renderSound: async (seconds = 4, seed = 1) => {
      const b = await renderShip(hear(state(), h.plan), seconds, seed);
      const ch = Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i));
      return toBase64(encodeWav(ch, b.sampleRate));
    },
    /** A seeded offline render of one tune (SPEC 18.5): a WAV as base64, or null for no such tune. */
    renderMusic: async (id: string, seed = 1) => {
      const b = await renderTune(id, seed);
      if (!b) return null;
      const ch = Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i));
      return toBase64(encodeWav(ch, b.sampleRate));
    },
  };

  return () => {
    window.clearInterval(timer);
    window.removeEventListener('keydown', toggle);
    panel.remove();
    style.remove();
  };
}
