// The watch bill (SPEC 10.3, 10.4, 18.6): a chalkboard in the galley. Your name down the side, the trip's
// hours across, each choice chalked in as a block. "Fill it for me" uses the bot's own routine. It opens
// when she casts off, and again when an incident breaks the plan, with what is left of it chalked up.

import { PLAN_ACTS } from '../content/plan.ts';
import { say } from '../content/text/text.ts';
import { HOUR } from '../content/tuning.ts';
import { fillPlan, planHours, planLeft, shortOfSleep } from '../sim/planner.ts';
import type { Command, GameState, PlanAct, PlanBlock } from '../sim/state.ts';
import { timeToRun } from '../sim/flight.ts';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
}

const PLAN_COLOUR: Record<PlanAct, string> = {
  helm: '#f2e7b8', engine: '#e8b48a', sensors: '#a9d3c9', sleep: '#8fa6d8', rest: '#c9c2a8', accounts: '#d9a3c7', charts: '#b8d39a',
};

export interface Planner {
  root: HTMLElement;
  open(s: GameState): void;
  close(): void;
  isOpen(): boolean;
}

/** The hours the plan should cover: what is left of the trip, docking included. */
function tripHours(s: GameState): number {
  const left = timeToRun(s);
  return Math.max(1, Math.ceil((left ?? 0) / HOUR));
}

export function createPlanner(host: HTMLElement, command: (cmd: Command) => void): Planner {
  const root = el('div', 'overlay planner', host);
  root.hidden = true;
  const board = el('div', 'chalkboard', root);
  let blocks: PlanBlock[] = [];
  let total = 1;
  let hours = 4;
  let note = '';

  const draw = () => {
    board.replaceChildren();
    const head = el('div', 'book-head', board);
    el('h1', '', head, say('plan.title'));
    el('span', 'chalk-note', head, say('plan.hours', { left: Math.min(total, planHours(blocks)), total }));
    const later = el('button', 'small close', head, say('plan.later'));
    later.addEventListener('click', () => (root.hidden = true));
    if (note) el('p', 'chalk-note', board, note);
    // Names down the side, hours across.
    const row = el('div', 'bill-row', board);
    el('div', 'bill-name', row, say('plan.who'));
    const line = el('div', 'bill-line', row);
    let used = 0;
    for (const b of blocks) {
      const w = Math.max(0, Math.min(b.hours, total - used));
      used += b.hours;
      if (w <= 0) continue;
      const cell = el('div', 'bill-block', line, b.hours >= 3 ? say(`plan.short.${b.act}`) : '');
      cell.style.flexGrow = String(w);
      cell.style.borderColor = PLAN_COLOUR[b.act];
      cell.style.color = PLAN_COLOUR[b.act];
      cell.title = `${say(`plan.act.${b.act}`)}: ${b.hours} h`;
    }
    if (used < total) el('div', 'bill-empty', line).style.flexGrow = String(total - used);
    const scale = el('div', 'bill-scale', board);
    for (let d = 0; d * 24 < total; d++) el('span', '', scale, `${d * 24}h`);
    // Warnings (SPEC 10.3): too little sleep, hours with nobody on the bridge.
    const warn = el('div', 'chalk-warn', board);
    for (const d of shortOfSleep(blocks).slice(0, 3)) el('div', '', warn, say('plan.warnSleep', { days: d }));
    const off = blocks.filter((b) => b.act !== 'helm').reduce((n, b) => n + b.hours, 0) + Math.max(0, total - planHours(blocks));
    if (off > 0) el('div', '', warn, say('plan.warnBridge', { hours: Math.min(off, total) }));
    // The menu: during this transit I want to...
    el('h2', '', board, say('plan.add'));
    const hrs = el('div', 'button-row', board);
    for (const h of [1, 2, 4, 8, 16]) {
      const b = el('button', `small${h === hours ? ' on' : ''}`, hrs, `${h} h`);
      b.addEventListener('click', () => {
        hours = h;
        draw();
      });
    }
    const menu = el('div', 'plan-menu', board);
    for (const act of PLAN_ACTS) {
      const b = el('button', 'plan-choice', menu);
      el('span', 'swatch', b).style.background = PLAN_COLOUR[act];
      b.append(say(`plan.act.${act}`));
      el('span', 'note', b, say(`plan.note.${act}`));
      b.addEventListener('click', () => {
        const last = blocks[blocks.length - 1];
        if (last && last.act === act) last.hours += hours;
        else blocks.push({ act, hours });
        draw();
      });
    }
    const foot = el('div', 'button-row', board);
    const fill = el('button', 'small', foot, say('plan.fill'));
    fill.addEventListener('click', () => {
      blocks = fillPlan(total);
      draw();
    });
    const undo = el('button', 'small', foot, say('plan.undo'));
    undo.disabled = blocks.length === 0;
    undo.addEventListener('click', () => {
      blocks.pop();
      draw();
    });
    const wipe = el('button', 'small', foot, say('plan.clear'));
    wipe.addEventListener('click', () => {
      blocks = [];
      draw();
    });
    const go = el('button', 'sign', foot, say('plan.go'));
    go.disabled = blocks.length === 0;
    go.addEventListener('click', () => {
      command({ c: 'plan', blocks });
      command({ c: 'pace', pace: 'lapse' });
      root.hidden = true;
    });
  };

  return {
    root,
    open(s) {
      total = tripHours(s);
      const left = s.plan?.broken ? planLeft(s) : [];
      note = left.length ? say('plan.replan') : '';
      blocks = left.length ? left : [];
      root.hidden = false;
      draw();
    },
    close: () => (root.hidden = true),
    isOpen: () => !root.hidden,
  };
}
