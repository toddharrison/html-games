// The screen's areas (SPEC 18.2) around the deck: the top bar (date, pace and speed, payday, where she is
// bound, her cash and what she owes), the desk on the left, the ship's status and alerts on the right with the
// crew's drawer (and the supplies) off its edge, the log below.
// Every control is a click; keys are shortcuts (SPEC 18.3).

import type { DeskItem, DeskLayout } from './desk.ts';
import type { PaperPlace } from './loose.ts';
import { owedOnLoans } from '../sim/credit.ts';
import { COMPONENT_GROUPS } from '../content/ships/components.ts';
import { contactRefused, trouble as troubleContact } from '../sim/contacts.ts';
import { say } from '../content/text/text.ts';
import { HOUR, LOG_KEEP } from '../content/tuning.ts';
import { calendar, daysToPayday } from '../sim/clock.ts';
import { lapseRefused } from '../sim/commands.ts';
import { fixture, roomAt, type Plan } from '../sim/deck.ts';
import { SPEED } from '../content/trouble.ts';
import { closingText } from './trouble.ts';
import { alertNode, AIR_POINT } from '../sim/hazards.ts';
import { faultKind } from '../sim/upkeep.ts';
import type { Alert, Contact } from '../sim/state.ts';
import { timeToRun } from '../sim/flight.ts';
import { band, part, points } from '../sim/ship.ts';
import type { Command, GameState, Speed } from '../sim/state.ts';
import { BAND_STYLE } from '../render/palette.ts';
import { exactKnown, taskText } from './targets.ts';
import { logLine, sayIn } from './words.ts';
import { CLASSES } from '../content/ships/classes.ts';
import { FUEL_UNIT, RATION_UNIT } from '../content/economy.ts';
import { MEDICAL } from '../content/upkeep.ts';
import { moodWord } from '../sim/mood.ts';
import { fatigueWord } from './crew.ts';
import { manifest } from './manifest.ts';

export interface Hud {
  root: HTMLElement;
  canvasHost: HTMLElement;
  /** The desk (the left panel): the things on it are laid by ui/desk.ts. The deck view's area, where its drawer slides out. */
  deskHost: HTMLElement;
  /** The deck view's box in the screen, for the note to lie over. */
  deckBox(): { x: number; y: number; w: number; h: number };
  /** Fold a panel to its spine, or open it again (SPEC 18.2). */
  fold(side: Fold): void;
  /** Pull the crew's drawer out from the ship's board, or push it back (SPEC 18.2). */
  crew(): void;
  /** `hint`: the control the shipper's slip points at (SPEC 18.6), if it is one of the top bar's. */
  update(s: GameState, plan: Plan, hint?: string | null): void;
  /** A line across the top for something the player must know (a failed save); null clears it. */
  notice(text: string | null, warn?: boolean): void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  parent?.appendChild(e);
  return e;
}

/** What an alert says (SPEC 9.5): the incident, where it is, and how long there is. */
function alertText(s: GameState, plan: Plan, a: Alert): string {
  const at = alertNode(s, plan, a);
  // The alert's tile may be a doorway, in no room: then the room it was raised for.
  const room = (at ? roomAt(plan, at) : null) ?? (a.room >= 0 ? plan.rooms[a.room]! : null);
  if (a.kind === 'fault' && a.component) {
    const c = part(s, a.component);
    const left = c.fault && !c.fault.shut ? faultKind(c.fault.kind, a.component).shutdown * 600 - c.fault.age : 0;
    const secs = Math.max(0, Math.ceil(left / 10));
    const clock = left > 0 ? say('alert.clockShutdown', { mm: Math.floor(secs / 60), ss: pad2(secs % 60) }) : say('alert.clockStopped');
    return say('alert.fault', { component: `@component.${a.component}`, fault: c.fault ? `@fault.${c.fault.kind}` : '', room: room ? `@room.${room.kind}` : '', clock });
  }
  if (a.kind === 'dying') {
    const p = s.people.find((q) => q.id === a.who);
    const left = Math.max(0, Math.ceil(((p?.dying ?? s.time) - s.time) / 600));
    return sayIn(s, 'alert.dying', { person: `#p${p?.note ?? -1}`, clock: say('alert.dyingClock', { hh: Math.floor(left / 60), mm: pad2(left % 60) }) });
  }
  if (a.kind === 'contact') {
    const c = s.scope.contacts.find((x) => x.id === a.who);
    return c ? sayIn(s, 'alert.contact', { who: c.known ? `@contact.kind.${c.kind}` : '@contact.unknown', km: (c.range / 1000).toFixed(1), closing: closingText(s, c) }) : say('alert.contactGone');
  }
  if (a.kind === 'fire') return say('alert.fire', { room: room ? `@room.${room.kind}` : '', clock: say('alert.burning', { n: s.fires.length }) });
  if (a.kind === 'vacuum') return say('alert.vacuum', { room: room ? `@room.${room.kind}` : '', clock: say('alert.air', { air: Math.floor((s.air[a.room] ?? 0) / AIR_POINT) }) });
  return say('alert.adrift', { clock: say(s.adrift?.tow !== undefined && s.adrift.tow >= 0 ? 'alert.towComing' : 'alert.waiting') });
}

function esc(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/** Set an element's HTML only when it changes, so the DOM is touched rarely. */
function setter() {
  const last = new WeakMap<HTMLElement, string>();
  return (e: HTMLElement, html: string) => {
    if (last.get(e) === html) return;
    last.set(e, html);
    e.innerHTML = html;
  };
}

export interface HudActions {
  command(cmd: Command): void;
  newRun(): void;
  /** Ashore (SPEC 11): the one paper-less way in left on the top bar; the rest are on the desk. */
  ashore(): void;
  /** Who takes orders from deck clicks (SPEC 9.4): the roster selects. */
  selected(): number;
  select(who: number): void;
  /** An alert was clicked: centre the view on it (SPEC 18.2). */
  focus(alert: number): void;
  /** Sound on or off (SPEC 18.5): returns whether it is now on. */
  sound(): boolean;
  soundOn(): boolean;
  /** The band on or off (SPEC 18.5), apart from the rest of the sound: returns whether it is now on. */
  music(): boolean;
  musicOn(): boolean;
  /** The screen's layout (SPEC 18.2), changed in place; `keepLayout` when it changes. */
  layout: Layout;
  keepLayout(): void;
}

/**
 * The screen's layout, the player's: which panels are folded to a spine, whether the slip or the postmaster's note is picked up,
 * where each paper was left loose (for the page), and what lies where on the desk (for the run).
 */
export interface Layout {
  left: boolean;
  right: boolean;
  log: boolean;
  /** How many lines the log shows while it is open (SPEC 18.2): hers to drag or step. */
  logLines: number;
  /** The crew's drawer is out from the ship's board. */
  crew: boolean;
  slip: boolean;
  /** The postmaster's note is picked up. */
  postNote: boolean;
  /** The clip of contracts picked up (ui/contracts.ts). */
  contracts: boolean;
  /** The letter of her post picked up (ui/letter.ts): its number, or -1. */
  letter: number;
  papers: Partial<Record<DeskItem | 'letter', PaperPlace>>;
  desk: DeskLayout;
}

export type Fold = 'left' | 'right' | 'log';

/**
 * The log's size (SPEC 18.2): a line's height and the panel's height round the lines (px), the lines it opens
 * to, how many a click of its arrows adds or takes, and how much of the window it may take.
 */
export const LOG_SIZE = { line: 18.2, frame: 69.4, usual: 3, step: 4, most: 0.5 } as const;

/** The log panel's height for a number of lines. */
export const logHeight = (lines: number): number => Math.round(LOG_SIZE.frame + lines * LOG_SIZE.line);

/** The most lines a window this tall gives the log: never more than are kept, never fewer than it opens to. */
export const logMost = (windowHeight: number): number => Math.max(LOG_SIZE.usual, Math.min(LOG_KEEP, Math.floor((windowHeight * LOG_SIZE.most - LOG_SIZE.frame) / LOG_SIZE.line)));

/** The lines a panel dragged to `height` shows: 0 says fold it (dragged under half a line). */
export function logLinesAt(height: number, most: number): number {
  const lines = Math.round((height - LOG_SIZE.frame) / LOG_SIZE.line);
  return lines < 1 ? 0 : Math.min(most, lines);
}

/** A click of the log's arrows from `lines` (0: folded): up to the next size, or down to the one before; 0 folds it. */
export function logStep(lines: number, up: boolean, most: number): number {
  const { usual, step } = LOG_SIZE;
  if (up) return lines < usual ? usual : Math.min(most, lines + step);
  return lines > usual ? Math.max(usual, lines - step) : 0;
}

/** The scope's face (SPEC 10.7): range rings to the eye's limit, each contact a blip at its range, bearing by its id. */
function drawScope(c: HTMLCanvasElement, live: Contact[]): void {
  const g = c.getContext('2d');
  if (!g) return;
  const w = c.width;
  const r = w / 2 - 4;
  g.fillStyle = '#0d1a14';
  g.fillRect(0, 0, w, w);
  g.strokeStyle = 'rgba(120, 200, 150, 0.35)';
  g.lineWidth = 1;
  for (const k of [1, 2, 3]) {
    g.beginPath();
    g.arc(w / 2, w / 2, (r * k) / 3, 0, Math.PI * 2);
    g.stroke();
  }
  g.fillStyle = '#c8e6c0';
  g.fillRect(w / 2 - 2, w / 2 - 2, 4, 4);
  for (const x of live) {
    const d = Math.min(1, x.range / (SPEED.eye * 1000));
    const a = ((x.id * 137) % 360) * (Math.PI / 180);
    const px = w / 2 + Math.cos(a) * d * r;
    const py = w / 2 + Math.sin(a) * d * r;
    g.fillStyle = x.kind === 'trader' || !x.known ? '#9fd8a8' : x.kind === 'patrol' ? '#8fb8ff' : '#ff9a6a';
    g.beginPath();
    g.arc(px, py, x.stage === 'chase' || x.stage === 'alongside' ? 4 : 3, 0, Math.PI * 2);
    g.fill();
  }
}

/** Under the scope: who is on the sensors, and whether they are weak (SPEC 9.3, 8.3). */
function scopeNote(s: GameState, plan: Plan): string {
  const watch = s.people.find((p) => p.task?.kind === 'man' && p.task.doing && !p.dozing && fixture(plan, p.task.station)?.kind === 'console');
  const b = band(part(s, 'sensors').condition);
  const weak = b === 'rough' || b === 'failing' || b === 'dead' ? ` ${say('scope.weak', { band: `@band.${b}` })}` : '';
  return (watch ? sayIn(s, 'scope.watch', { person: watch.role === 'captain' ? '@roster.captain' : `#p${watch.note}` }) : say('scope.noWatch')) + weak;
}

export function createHud(host: HTMLElement, on: HudActions, version: string): Hud {
  const set = setter();
  const root = el('div', 'screen', host);

  const top = el('header', 'top', root);
  const clock = el('div', 'clock', top);
  const controls = el('div', 'controls', top);
  const pause = el('button', 'pause', controls);
  const speeds = [0, 1, 2].map((i) => {
    const b = el('button', 'speed', controls);
    b.addEventListener('click', () => on.command({ c: 'speed', speed: i as Speed }));
    return b;
  });
  const pace = el('button', 'pace', controls);
  const voyage = el('div', 'voyage', top);
  const stamp = el('div', 'stamp', top);
  stamp.textContent = say('game.title');
  stamp.title = say('game.notice');
  const notice = el('div', 'notice', top);
  notice.textContent = say('game.noticeShort');
  notice.title = say('game.notice');
  // The bar's first row ends with the notice (the voyage line gives way first); Ashore and Start over are the second.
  el('div', 'row-break', top);
  const flash = el('div', 'flash', top);
  flash.hidden = true;
  // The papers are on the desk (SPEC 18.6); going ashore is the bar's.
  const portButton = el('button', 'panel-button port', top);
  portButton.textContent = say('button.port');
  portButton.addEventListener('click', () => on.ashore());
  const newRun = el('button', 'newrun', top);
  newRun.textContent = say('button.newRun');
  newRun.addEventListener('click', () => on.newRun());
  // Her cash and all she owes (SPEC 18.2), at the second row's end under the notice; what is owed where on hover.
  const purse = el('div', 'purse num', top);

  // The panels fold to a spine at the window's edge (SPEC 18.2), and the deck view takes the room.
  const folds = {} as Record<'left' | 'right', HTMLElement>;
  const fold = (side: Fold) => {
    on.layout[side] = !on.layout[side];
    on.keepLayout();
    folded();
  };
  const folded = () => {
    for (const side of ['left', 'right', 'log'] as const) {
      root.classList.toggle(`fold-${side}`, on.layout[side]);
      if (side !== 'log') folds[side].title = say(on.layout[side] ? `unfold.${side}` : `fold.${side}`);
    }
    logSized();
  };
  /** The log at her size (SPEC 18.2): its height from its lines (folded, the stylesheet's), and what its arrows would do. */
  const logSized = () => {
    const most = logMost(window.innerHeight);
    const lines = Math.min(most, on.layout.logLines);
    if (on.layout.log) root.style.removeProperty('--log-h');
    else root.style.setProperty('--log-h', `${logHeight(lines)}px`);
    logUp.title = say(on.layout.log ? 'unfold.log' : 'log.taller');
    logUp.disabled = !on.layout.log && lines >= most;
    logDown.title = say(lines <= LOG_SIZE.usual ? 'fold.log' : 'log.shorter');
    logDown.disabled = on.layout.log;
  };
  /** Set the log to `lines` (0: folded; her last size is kept for when it opens). */
  const logTo = (lines: number, keep = true) => {
    on.layout.log = lines < 1;
    if (lines >= 1) on.layout.logLines = lines;
    if (keep) on.keepLayout();
    folded();
  };
  const spine = (panel: HTMLElement, side: 'left' | 'right', label: string) => {
    const b = el('button', 'spine', panel);
    b.textContent = label;
    b.title = say(`unfold.${side}`);
    b.addEventListener('click', () => fold(side));
    return b;
  };
  const folder = (parent: HTMLElement, side: 'left' | 'right') => {
    const b = el('button', `fold fold-btn-${side}`, parent);
    b.addEventListener('click', () => fold(side));
    folds[side] = b;
  };

  // The desk (SPEC 18.6): what she keeps, laid by ui/desk.ts.
  const left = el('aside', 'left panel desk', root);
  spine(left, 'left', say('panel.desk'));
  folder(left, 'left');

  const centre = el('main', 'centre', root);

  // The crew's drawer (SPEC 18.2): a bar down the ship board's edge, the desk drawer's twin; pulled (`c`, or `]`
  // held), it slides out over the deck with the supplies, then everyone aboard and what each is doing, then the
  // cargo's manifest. A click on someone gives them the orders.
  const crewBox = el('div', 'crew-box', centre);
  el('h2', '', crewBox).textContent = say('panel.supplies');
  const supplies = el('div', 'supplies', crewBox);
  el('h2', '', crewBox).textContent = say('panel.crew');
  const roster = el('div', 'roster', crewBox);
  roster.addEventListener('click', (e) => {
    const r = (e.target as HTMLElement).closest<HTMLElement>('[data-who]');
    if (r) on.select(Number(r.dataset.who));
  });
  el('h2', '', crewBox).textContent = say('panel.cargo');
  const cargo = el('div', 'manifest', crewBox);
  const crewBar = el('button', 'crew-bar', centre);
  crewBar.title = say('panel.crewBar');
  el('span', 'drawer-handle', crewBar);
  el('span', 'drawer-name', crewBar).textContent = say('panel.roster');
  const crewOut = () => centre.classList.toggle('crew-out', on.layout.crew);
  const crew = () => {
    on.layout.crew = !on.layout.crew;
    on.keepLayout();
    crewOut();
  };
  crewBar.addEventListener('click', crew);
  crewOut();

  // The ship's board: her builder's plate at the top, then the scope, the ship, and trouble at the foot.
  const right = el('aside', 'right panel', root);
  const rightSpine = spine(right, 'right', say('panel.ship'));
  folder(right, 'right');
  const plate = el('div', 'plate', right);
  // Under the plate, her master's name: only the name (SPEC 18.2).
  const master = el('div', 'master', right);
  // The scope (SPEC 10.7, 18.2): range and closing to each contact, at the top while there are contacts.
  const scopeHead = el('h2', 'scope-head', right);
  scopeHead.textContent = say('panel.scope');
  const scope = el('div', 'scope', right);
  const scopeCanvas = el('canvas', 'scope-face', scope);
  scopeCanvas.width = 120;
  scopeCanvas.height = 120;
  const scopeRows = el('div', 'scope-rows', scope);
  // Answering whoever is out there, any time (SPEC 10.7): heave to and wait, or make way again.
  const scopeActs = el('div', 'scope-acts', scope);
  scopeActs.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-answer]');
    if (b && !b.disabled) on.command({ c: 'contact', answer: b.dataset.answer as 'heaveTo' | 'carryOn' });
  });
  const shipHead = el('h2', '', right);
  const status = el('div', 'status', right);
  // Trouble (SPEC 9.5): the alerts, held at the foot of the board while the ship's status scrolls under them.
  const trouble = el('div', 'trouble', right);
  el('h2', '', trouble).textContent = say('panel.alerts');
  const alerts = el('div', 'alerts', trouble);
  alerts.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest<HTMLElement>('[data-alert]');
    if (a) on.focus(Number(a.dataset.alert));
  });

  const bottom = el('footer', 'bottom', root);
  const logHead = el('h2', '', bottom);
  logHead.textContent = say('panel.log');
  // Sound on or off (SPEC 18.5): beside the log, where the captions of what is heard are.
  const soundButton = el('button', 'small sound', logHead);
  const soundLabel = () => (soundButton.textContent = say(on.soundOn() ? 'button.soundOn' : 'button.soundOff'));
  soundLabel();
  soundButton.addEventListener('click', () => {
    on.sound();
    soundLabel();
  });
  // The band has its own switch: some want the ship without it.
  const musicButton = el('button', 'small sound', logHead);
  const musicLabel = () => (musicButton.textContent = say(on.musicOn() ? 'button.musicOn' : 'button.musicOff'));
  musicLabel();
  musicButton.addEventListener('click', () => {
    on.music();
    musicLabel();
  });
  // The log's size (SPEC 18.2): the arrows step it (down from its usual size folds it to its head), and the grip
  // along its top edge drags it to any number of lines.
  const logLines = () => (on.layout.log ? 0 : Math.min(logMost(window.innerHeight), on.layout.logLines));
  const logUp = el('button', 'fold log-up', logHead);
  const logDown = el('button', 'fold log-down', logHead);
  logUp.addEventListener('click', () => logTo(on.layout.log ? on.layout.logLines : logStep(logLines(), true, logMost(window.innerHeight))));
  logDown.addEventListener('click', () => logTo(logStep(logLines(), false, logMost(window.innerHeight))));
  const grip = el('div', 'log-grip', bottom);
  grip.title = say('log.grip');
  grip.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    grip.setPointerCapture(e.pointerId);
    root.classList.add('log-dragging');
    const drag = (m: PointerEvent) => logTo(logLinesAt(root.getBoundingClientRect().bottom - m.clientY, logMost(window.innerHeight)), false);
    const drop = () => {
      grip.removeEventListener('pointermove', drag);
      root.classList.remove('log-dragging');
      on.keepLayout();
    };
    grip.addEventListener('pointermove', drag);
    grip.addEventListener('pointerup', drop, { once: true });
    grip.addEventListener('pointercancel', drop, { once: true });
  });
  // A shorter window gives the log less room than she set.
  window.addEventListener('resize', logSized);
  const log = el('div', 'log', bottom);
  // The log scrolls back (SPEC 18.2): it follows the newest line unless she has scrolled up to read, and takes
  // it up again when she comes back to the foot.
  let logAtFoot = true;
  const logToFoot = () => {
    log.scrollTop = log.scrollHeight;
    logAtFoot = true;
  };
  log.addEventListener('scroll', () => (logAtFoot = log.scrollHeight - log.scrollTop - log.clientHeight < 8));
  new ResizeObserver(() => logAtFoot && logToFoot()).observe(log);
  folded();

  let state: GameState | null = null;
  let flashTimer = 0;
  pause.addEventListener('click', () => state && on.command({ c: 'pause', on: !state.clock.paused }));
  pace.addEventListener('click', () => state && on.command({ c: 'pace', pace: state.clock.pace === 'lapse' ? 'action' : 'lapse' }));

  return {
    root,
    canvasHost: centre,
    deskHost: left,
    deckBox() {
      const r = root.getBoundingClientRect();
      const c = centre.getBoundingClientRect();
      return { x: c.left - r.left, y: c.top - r.top, w: c.width, h: c.height };
    },
    fold,
    crew,
    notice(text, warn = false) {
      flash.hidden = text === null;
      flash.textContent = text ?? '';
      flash.title = text ?? '';
      flash.classList.toggle('warn', warn);
      // A warning stays until cleared; anything else fades after a few seconds.
      window.clearTimeout(flashTimer);
      if (text !== null && !warn) flashTimer = window.setTimeout(() => (flash.hidden = true), 6000);
    },
    update(s, plan, hint = null) {
      state = s;
      const cal = calendar(s.time, s.year);
      const days = daysToPayday(s.time);
      // What falls due on the 1st: the mortgage's and new debts' (SPEC 7.3).
      const dueAll = s.debt.due + s.credit.loans.reduce((n, l) => n + (l.closed ? 0 : l.due), 0);
      const due = dueAll.toLocaleString('en-GB');
      const pay = s.debt.principal <= 0 && dueAll <= 0 ? '' : days === 0 ? say('top.paymentToday', { due }) : dueAll > 0 ? say('top.paymentDue', { due, days }) : say('top.paymentNone', { days });
      set(
        clock,
        `<span class="date">${esc(say('top.date', { ...cal }))}</span> <span class="time num">${esc(say('top.time', { hh: pad2(cal.hour), mm: pad2(cal.minute) }))}</span>` +
          `<span class="payday${s.debt.missed ? ' late' : ''}">${esc(pay)}</span>`,
      );
      portButton.disabled = s.ship.docked === null;
      set(pause, esc(say(s.clock.paused ? 'button.resume' : 'button.pause')));
      pause.classList.toggle('on', s.clock.paused);
      speeds.forEach((b, i) => {
        set(b, esc(say(`speed.${s.clock.pace}.${i}`)));
        b.classList.toggle('on', s.clock.speed === i);
      });
      const refused = s.clock.pace === 'action' ? lapseRefused(s) : null;
      set(pace, esc(say(s.clock.pace === 'lapse' ? 'button.action' : 'button.lapse')));
      if (pace.disabled !== (refused !== null)) pace.disabled = refused !== null;
      // Written only when it changes: a title set again every frame never lets its tooltip stand.
      const paceTitle = refused ? say(refused) : '';
      if (pace.title !== paceTitle) pace.title = paceTitle;
      pace.classList.toggle('on', s.clock.pace === 'lapse');
      pace.classList.toggle('hinted', hint === 'lapse' && refused === null);
      const run = timeToRun(s);
      const f = s.flight;
      const place = f
        ? f.stage === 'undock'
          ? sayIn(s, 'top.leaving', { place: `#l${f.from}` })
          : f.stage === 'dock'
            ? sayIn(s, 'top.coming', { place: `#l${f.to}` })
            : f.along
              ? sayIn(s, 'top.alongside', { place: `#l${f.to}` })
              : run === null
                ? sayIn(s, 'top.flyingStopped', { place: `#l${f.to}` })
              : sayIn(s, 'top.flying', { place: `#l${f.to}`, hours: (Math.ceil((run * 10) / HOUR) / 10).toFixed(1) })
        : sayIn(s, s.wait !== null ? 'top.waiting' : 'top.docked', { place: `#l${s.ship.docked}` });
      // A talk asked for (SPEC 12.3): said here from the asking until they get up.
      const talk = s.talking && !s.talking.quiet ? s.people.find((p) => p.id === s.talking!.who) : undefined;
      // It leads, since the bar cuts a long line short at its end.
      const where = talk ? `${sayIn(s, s.talking!.since >= 0 ? 'top.talking' : 'top.toTalk', { person: `#p${talk.note}` })} · ${place}` : place;
      set(voyage, `<span class="pace-word">${esc(say(s.clock.paused ? 'pace.paused' : `pace.${s.clock.pace}`))}</span> ${esc(where)}`);
      if (voyage.title !== where) voyage.title = where;

      // Everyone aboard, the one taking orders marked (SPEC 9.4, 18.2): their task, and how they are, in words.
      const chosen = on.selected();
      set(
        roster,
        s.people
          .map((p) => {
            const name = p.role === 'captain' ? say('roster.captain') : sayIn(s, 'roster.crew', { name: `#p${p.note}` });
            const how = p.crew ? `${say(`fatigue.${fatigueWord(p)}`)}, ${say(`mood.${moodWord(p.crew.mood)}`)}${p.crew.leaving ? ' ✕' : ''}` : say(`fatigue.${fatigueWord(p)}`);
            const title = p.id === chosen ? say('roster.selected') : sayIn(s, 'roster.give', { name: p.role === 'captain' ? '@plan.who' : `#p${p.note}` });
            return `<div class="row person${p.id === chosen ? ' chosen' : ''}" data-who="${p.id}" title="${esc(title)}"><div class="name">${esc(name)}</div><div class="task">${esc(taskText(s, plan, p))}</div><div class="how">${esc(how)}</div></div>`;
          })
          .join(''),
      );

      set(shipHead, esc(`${say('panel.ship')}: ${s.ship.name}`));
      const hull = s.sector.ships[s.ship.note]!;
      set(plate, esc(sayIn(s, 'plate.line', { yard: hull.yard >= 0 ? `#l${hull.yard}` : '@plate.beyond', year: hull.built, version })));
      const captain = s.people.find((p) => p.role === 'captain');
      set(master, captain ? esc(sayIn(s, 'plate.master', { name: `#p${captain.note}` })) : '');
      const exact = exactKnown(s);
      // The ship's components in their groups (SPEC 8.3), a band word and shape for each.
      set(
        status,
        COMPONENT_GROUPS.map((g) => {
          const rows = g.components
            .map((id) => s.ship.components.find((c) => c.id === id))
            .filter((c) => c !== undefined)
            .map((c) => {
              const b = band(c.condition);
              const st = BAND_STYLE[b];
              const word = exact ? say('status.exact', { band: `@band.${b}`, condition: points(c.condition) }) : say(`band.${b}`);
              // A fault, a caught tell (going), a jury-rig; the quirks and grade on hover (SPEC 8.4-8.6, 8.11).
              const fault = c.fault
                ? ` <span class="fault">▲ ${esc(say('status.fault'))}</span>`
                : c.tell?.seen
                  ? ` <span class="fault">? ${esc(say('status.tell'))}</span>`
                  : c.jury >= 0
                    ? ` <span class="fault">≈ ${esc(say('status.jury'))}</span>`
                    : '';
              const tip = [say('status.grade', { grade: `@grade.${c.grade}` }), ...(c.quirks.length ? [say('status.quirks', { list: c.quirks.map((q) => say(`quirk.${q.id}`)).join('; ') })] : [])].join('. ');
              return `<div class="row" title="${esc(tip)}"><span class="name">${esc(say(`component.${c.id}`))}</span><span class="band" style="color:${st.colour}">${st.mark} ${esc(word)}</span>${fault}</div>`;
            });
          return rows.length ? `<div class="group">${esc(say(`group.${g.id}`))}</div>${rows.join('')}` : '';
        }).join(''),
      );
      const cls = CLASSES[s.setup.applicant.shipClass];
      const rows = [
        `<div class="row num">${esc(say('supply.fuel', { n: Math.floor(s.ship.fuel / FUEL_UNIT), of: cls.tank }))}</div>`,
        `<div class="row num">${esc(say('supply.rations', { n: Math.floor(s.ship.rations / RATION_UNIT) }))}</div>`,
        `<div class="row num">${esc(say('supply.sparesGrades', { ...s.ship.spares }))}</div>`,
        `<div class="row num${s.ship.medical === 0 ? ' warn' : ''}">${esc(say('supply.medical', { n: s.ship.medical, of: MEDICAL.room[s.setup.applicant.shipClass] }))}</div>`,
      ];
      if (s.law.held >= 0) rows.push(`<div class="row warn">${esc(say('supply.held'))}</div>`);
      set(supplies, rows.join(''));
      set(cargo, manifest(s).map((r) => `<div class="row ${r.kind}${r.hidden ? ' hid' : ''}">${esc(r.text)}</div>`).join(''));
      const elsewhere = owedOnLoans(s);
      set(purse, esc(say('top.purse', { cash: s.money.toLocaleString('en-GB'), owed: (s.debt.principal + elsewhere).toLocaleString('en-GB') })));
      const purseTitle = [
        say('supply.owed', { n: s.debt.principal.toLocaleString('en-GB') }),
        ...(elsewhere > 0 ? [say('supply.owedElsewhere', { n: elsewhere.toLocaleString('en-GB') })] : []),
        ...(s.debt.missed ? [say('supply.missed', { n: s.debt.missed })] : []),
        ...(s.debt.lien ? [say('supply.lien')] : []),
      ].join('\n');
      if (purse.title !== purseTitle) purse.title = purseTitle;
      purse.classList.toggle('warn', s.money < 0 || s.debt.missed > 0 || s.debt.lien);
      const live = s.scope.contacts.filter((c) => c.seen && c.stage !== 'gone');
      scopeHead.hidden = scope.hidden = live.length === 0;
      if (live.length) {
        drawScope(scopeCanvas, live);
        set(
          scopeRows,
          live
            .map((c) => {
              const who = c.known ? sayIn(s, `contact.kind.${c.kind}`) : say('contact.unknown');
              return `<div class="row num">${esc(say('scope.row', { who, km: Math.floor(c.range / 1000), closing: closingText(s, c) }))}</div>`;
            })
            .join('') + `<div class="row note">${esc(scopeNote(s, plan))}</div>`,
        );
      }
      // Heave to (or make way again) while trouble is on the scope and not yet alongside.
      const t = troubleContact(s);
      const hove = !!s.flight?.hove;
      const answer = hove ? 'carryOn' : 'heaveTo';
      const why = t && t.stage !== 'alongside' ? contactRefused(s, answer) : null;
      set(
        scopeActs,
        t && t.stage !== 'alongside' && t.seen
          ? `<button class="small" data-answer="${answer}"${why ? ` disabled title="${esc(say(why))}"` : ''}>${esc(say(hove ? 'scope.makeWay' : 'scope.heaveTo'))}</button>` +
              (why ? `<div class="row note">${esc(say(why))}</div>` : hove ? `<div class="row note">${esc(say('scope.hove'))}</div>` : '')
          : '',
      );
      rightSpine.classList.toggle('alarm', s.alerts.length > 0);
      set(
        alerts,
        s.alerts.length === 0
          ? `<div class="quiet">${esc(say('panel.noAlerts'))}</div>`
          : s.alerts
              .map((a) => {
                const text = alertText(s, plan, a);
                return `<div class="alert" data-alert="${a.id}" title="${esc(say('alert.focus'))}">▲ ${esc(text)}</div>`;
              })
              .join(''),
      );
      // Every line kept (SPEC 18.2): the newest at the foot, the rest scrolled back to.
      const wasAtFoot = logAtFoot;
      set(
        log,
        s.log
          .map((l) => {
            const c = calendar(l.t, s.year);
            return `<div class="line"><span class="num">${pad2(c.hour)}:${pad2(c.minute)}</span> ${esc(logLine(s, l))}</div>`;
          })
          .join(''),
      );
      if (wasAtFoot) logToFoot();
    },
  };
}
