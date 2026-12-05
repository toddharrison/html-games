// The watch bill (SPEC 10.3, 10.4, 18.6): a chalkboard in the galley. Names down the side, the trip's hours
// across at a steady width, each choice chalked in as a block; a long trip's board scrolls on its own. The crew's
// rows come chalked up from the rota; click a name to change that row. Click an hour to chalk over it (as many
// hours as chosen), double-click a block for all of it. "Fill it for me" is a fair rota for everyone, or the row
// being chalked at one thing: the helm, keeping up the ship, training, resting. It opens when she casts off, and again when an
// incident breaks the plan, with what is left of it chalked up.

import { CAPTAIN_ONLY, PLAN_ACTS, PLAN_FILLS } from '../content/plan.ts';
import { SKILLS } from '../content/start.ts';
import { say } from '../content/text/text.ts';
import { HOUR } from '../content/tuning.ts';
import { CAPTAIN } from '../sim/newGame.ts';
import { bridgeEmpty, fillRow, fillWatchBill, planHours, replaceHours, rowsLeft, shortOfSleep } from '../sim/planner.ts';
import type { Command, GameState, PlanAct, PlanBlock, Skill } from '../sim/state.ts';
import { timeToRun } from '../sim/flight.ts';
import { beastTons } from '../sim/beasts.ts';
import { sayIn } from './words.ts';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
}

const PLAN_COLOUR: Record<PlanAct, string> = {
  helm: '#f2e7b8', engine: '#e8b48a', sensors: '#a9d3c9', sleep: '#8fa6d8', rest: '#c9c2a8', cook: '#e6c27a', train: '#c6a8e0', maintain: '#a8b8a0', make: '#b0a090', talk: '#f0a0a0', accounts: '#d9a3c7', charts: '#b8d39a', tend: '#d8b070',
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

/** The board's width for an hour, px: a long trip scrolls rather than crushing its blocks (style.css .bill-grid). */
const HOUR_PX = 14;

interface Row {
  who: number;
  blocks: PlanBlock[];
}

/** `hinted`: does the shipper's slip point at the watch bill (SPEC 18.6)? Then Fill it for me, or Go, is marked. */
export function createPlanner(host: HTMLElement, command: (cmd: Command) => void, hinted: () => boolean = () => false): Planner {
  const root = el('div', 'overlay planner', host);
  root.hidden = true;
  const board = el('div', 'chalkboard', root);
  let rows: Row[] = [];
  let editing = CAPTAIN;
  let total = 1;
  let hours = 4;
  let skill: Skill = 'mechanics';
  let note = '';
  let state: GameState | null = null;

  const row = () => rows.find((r) => r.who === editing) ?? rows[0]!;
  const nameOf = (s: GameState, who: number) => {
    const p = s.people.find((q) => q.id === who);
    return p?.role === 'crew' ? sayIn(s, 'roster.crew', { name: `#p${p.note}` }) : say('plan.who');
  };
  /** The hours picked on the board to chalk over, in the row being chalked; null to add at the end. */
  let sel: { from: number; n: number } | null = null;
  let scrollLeft = 0;
  const chalk = (b: PlanBlock) => {
    const r = row();
    if (sel) {
      r.blocks = replaceHours(r.blocks, sel.from, sel.n, b);
      sel = null;
    } else {
      const last = r.blocks[r.blocks.length - 1];
      if (last && last.act === b.act && last.with === b.with && last.skill === b.skill) last.hours += b.hours;
      else r.blocks.push(b);
    }
    draw();
  };
  /** The hour under the pointer on a row's line. */
  const hourAt = (line: HTMLElement, e: MouseEvent) => {
    const r = line.getBoundingClientRect();
    return Math.max(0, Math.min(total - 1, Math.floor(((e.clientX - r.left) / Math.max(1, r.width)) * total)));
  };

  const draw = () => {
    const s = state!;
    const old = board.querySelector<HTMLElement>('.bill-scroll');
    if (old) scrollLeft = old.scrollLeft;
    board.replaceChildren();
    const head = el('div', 'book-head', board);
    el('h1', '', head, say('plan.title'));
    el('span', 'chalk-note', head, say('plan.hours', { left: Math.min(total, planHours(row().blocks)), total }));
    const later = el('button', 'small close', head, say('plan.later'));
    later.addEventListener('click', () => (root.hidden = true));
    if (note) el('p', 'chalk-note', board, note);
    // Names down the side, hours across at a steady width, the board scrolling on its own (SPEC 10.3); the
    // row being chalked is underlined, and the hours picked to change are ringed.
    const scroll = el('div', 'bill-scroll', board);
    const grid = el('div', 'bill-grid', scroll);
    grid.style.setProperty('--bill-hours', String(total));
    for (const r of rows) {
      const line = el('div', `bill-row${r.who === editing ? ' editing' : ''}`, grid);
      const name = el('button', 'bill-name', line, nameOf(s, r.who));
      name.title = say('plan.editRow');
      name.addEventListener('click', () => {
        editing = r.who;
        sel = null;
        draw();
      });
      const bar = el('div', 'bill-line', line);
      bar.title = say('plan.pick');
      let used = 0;
      for (const b of r.blocks) {
        const w = Math.max(0, Math.min(b.hours, total - used));
        if (w > 0) {
          const cell = el('div', 'bill-block', bar, w * HOUR_PX >= 44 ? say(`plan.short.${b.act}`) : '');
          cell.style.left = `${(used / total) * 100}%`;
          cell.style.width = `${(w / total) * 100}%`;
          cell.style.borderColor = PLAN_COLOUR[b.act];
          cell.style.color = PLAN_COLOUR[b.act];
          cell.title = `${say(`plan.act.${b.act}`)}: ${b.hours} h`;
        }
        used += b.hours;
      }
      if (sel && r.who === editing) {
        const ring = el('div', 'bill-sel', bar);
        ring.style.left = `${(sel.from / total) * 100}%`;
        ring.style.width = `${(sel.n / total) * 100}%`;
      }
      // A click picks the hours from there, as many as the hours chosen; a double click the whole block.
      bar.addEventListener('click', (e) => {
        const h = hourAt(bar, e);
        if (r.who === editing && sel?.from === h) sel = null;
        else sel = { from: h, n: Math.min(hours, total - h) };
        editing = r.who;
        draw();
      });
      bar.addEventListener('dblclick', (e) => {
        const h = hourAt(bar, e);
        let start = 0;
        for (const b of r.blocks) {
          if (h < start + b.hours) {
            editing = r.who;
            sel = { from: start, n: Math.min(b.hours, total - start) };
            draw();
            return;
          }
          start += b.hours;
        }
      });
    }
    const scale = el('div', 'bill-scale', grid);
    const step = total <= 24 ? 4 : 24;
    for (let h = 0; h < total; h += step) {
      const mark = el('span', '', scale, step === 24 ? say('plan.day', { n: h / 24 + 1 }) : `${h}h`);
      mark.style.left = `${(h / total) * 100}%`;
    }
    scroll.scrollLeft = scrollLeft;
    // Warnings (SPEC 10.3): too little sleep, hours with nobody on the bridge.
    const warn = el('div', 'chalk-warn', board);
    for (const r of rows) for (const d of shortOfSleep(r.blocks).slice(0, 2)) el('div', '', warn, `${nameOf(s, r.who)}: ${say('plan.warnSleep', { days: d })}`);
    const off = bridgeEmpty(rows, total);
    if (off > 0) el('div', '', warn, say('plan.warnBridge', { hours: off }));
    // The menu for the row being chalked: during this transit I want to... or, with hours picked, instead...
    const ask = el('div', 'button-row', board);
    el('h2', '', ask, sel ? say('plan.change', { n: sel.n, from: sel.from }) : editing === CAPTAIN ? say('plan.add') : sayIn(s, 'plan.addFor', { name: nameOf(s, editing) }));
    if (sel) {
      const leave = el('button', 'small', ask, say('plan.unpick'));
      leave.addEventListener('click', () => {
        sel = null;
        draw();
      });
    }
    const hrs = el('div', 'button-row', board);
    for (const h of [1, 2, 4, 8, 16]) {
      const b = el('button', `small${h === (sel ? sel.n : hours) ? ' on' : ''}`, hrs, `${h} h`);
      b.addEventListener('click', () => {
        hours = h;
        if (sel) sel.n = Math.min(h, total - sel.from);
        draw();
      });
    }
    const menu = el('div', 'plan-menu', board);
    const crew = s.people.filter((p) => p.role === 'crew');
    const n = sel ? sel.n : hours;
    for (const act of PLAN_ACTS) {
      if (editing !== CAPTAIN && (CAPTAIN_ONLY as readonly string[]).includes(act)) continue;
      // Feeding the beasts only with beasts aboard (SPEC 8.2).
      if (act === 'tend' && !beastTons(s)) continue;
      if (act === 'talk') {
        for (const p of crew) {
          const b = el('button', 'plan-choice', menu);
          el('span', 'swatch', b).style.background = PLAN_COLOUR.talk;
          b.append(sayIn(s, 'plan.talkWith', { name: `#p${p.note}` }));
          b.addEventListener('click', () => chalk({ act: 'talk', hours: n, with: p.id }));
        }
        continue;
      }
      const b = el('button', 'plan-choice', menu);
      el('span', 'swatch', b).style.background = PLAN_COLOUR[act];
      b.append(act === 'train' ? say('plan.trainIn', { skill: `@skill.${skill}` }) : say(`plan.act.${act}`));
      el('span', 'note', b, say(`plan.note.${act}`));
      b.addEventListener('click', () => chalk(act === 'train' ? { act, hours: n, skill } : { act, hours: n }));
    }
    const skills = el('div', 'button-row', board);
    el('span', 'chalk-note', skills, say('plan.trainWhat'));
    for (const k of SKILLS) {
      const b = el('button', `small${k === skill ? ' on' : ''}`, skills, say(`skill.${k}`));
      b.addEventListener('click', () => {
        skill = k;
        draw();
      });
    }
    // Fill it for me (SPEC 10.3): a fair rota for everyone, or the row being chalked at one thing.
    const fills = el('div', 'button-row bill-fills', board);
    const fill = el('button', 'small', fills, say('plan.fill'));
    fill.addEventListener('click', () => {
      rows = fillWatchBill(s, total).map((r) => ({ who: r.who, blocks: r.blocks }));
      sel = null;
      draw();
    });
    el('span', 'chalk-note', fills, editing === CAPTAIN ? say('plan.fillMine') : sayIn(s, 'plan.fillTheirs', { name: nameOf(s, editing) }));
    for (const f of PLAN_FILLS) {
      if (f === 'rota') continue;
      const b = el('button', 'small', fills, say(`plan.fillAs.${f}`, { skill: `@skill.${skill}` }));
      b.title = say('plan.fillNote');
      b.addEventListener('click', () => {
        row().blocks = fillRow(s, total, editing, f, skill);
        sel = null;
        draw();
      });
    }
    const foot = el('div', 'button-row', board);
    const undo = el('button', 'small', foot, say('plan.undo'));
    undo.disabled = row().blocks.length === 0;
    undo.addEventListener('click', () => {
      row().blocks.pop();
      sel = null;
      draw();
    });
    const wipe = el('button', 'small', foot, say('plan.clear'));
    wipe.addEventListener('click', () => {
      row().blocks = [];
      sel = null;
      draw();
    });
    const go = el('button', 'sign', foot, say('plan.go'));
    const mine = rows.find((r) => r.who === CAPTAIN)!;
    go.disabled = mine.blocks.length === 0;
    if (hinted()) (mine.blocks.length ? go : fill).classList.add('hinted');
    go.addEventListener('click', () => {
      const crewRows = rows.filter((r) => r.who !== CAPTAIN && r.blocks.length > 0).map((r) => ({ who: r.who, blocks: r.blocks }));
      command(crewRows.length ? { c: 'plan', blocks: mine.blocks, rows: crewRows } : { c: 'plan', blocks: mine.blocks });
      command({ c: 'pace', pace: 'lapse' });
      root.hidden = true;
    });
  };

  return {
    root,
    open(s) {
      state = s;
      total = tripHours(s);
      editing = CAPTAIN;
      sel = null;
      scrollLeft = 0;
      const left = s.plan?.broken ? rowsLeft(s) : [];
      note = left.length ? say('plan.replan') : '';
      // The crew's rows come chalked up from the rota; the captain's is the player's to fill (or carried over).
      const auto = fillWatchBill(s, total);
      rows = s.people.map((p) => {
        const carried = left.find((r) => r.who === p.id);
        if (carried && carried.blocks.length) return { who: p.id, blocks: carried.blocks };
        return { who: p.id, blocks: p.id === CAPTAIN ? [] : auto.find((r) => r.who === p.id)?.blocks ?? [] };
      });
      root.hidden = false;
      draw();
    },
    close: () => (root.hidden = true),
    isOpen: () => !root.hidden,
  };
}
