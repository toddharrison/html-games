// A hull's survey sheet (SPEC 8.10, 8.11, 18.6): her outline from above, who built her and when, how she came to
// the lender as a bill of sale says it, the surveyor's word on each part, her numbers beside the captain's own
// hull's, and the asking price. Only what a buyer is told: no quirks, nothing left aboard.

import { say } from '../../content/text/text.ts';
import { CONDITION_POINT } from '../../content/tuning.ts';
import { shapeOf } from '../../render/berth.ts';
import { shipClass } from '../../sim/course.ts';
import type { Survey } from '../../sim/lots.ts';
import { nameAt } from '../../sim/sector/tell.ts';
import { band } from '../../sim/ship.ts';
import type { GameState } from '../../sim/state.ts';
import { sayIn } from '../words.ts';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
}

const marks = (n: number) => Math.round(n).toLocaleString('en-GB');

/** The outline's box on the sheet, in CSS pixels. */
const OUTLINE_W = 340;
const OUTLINE_H = 150;

/** Her class's shape from above (render/berth.ts), in pencil: every square any deck shows, the top deck's darker, and her outline inked. */
function outline(parent: HTMLElement, cls: string): void {
  const shape = shapeOf(cls);
  if (!shape) return;
  const w = Math.max(...shape.cells.map((c) => c.x)) + 1;
  const h = Math.max(...shape.cells.map((c) => c.y)) + 1;
  const S = Math.min(OUTLINE_W / w, OUTLINE_H / h);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const canvas = el('canvas', 'outline', parent);
  canvas.width = Math.round(w * S * dpr);
  canvas.height = Math.round(h * S * dpr);
  canvas.style.width = `${Math.round(w * S)}px`;
  canvas.style.height = `${Math.round(h * S)}px`;
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  for (const c of shape.cells) {
    ctx.fillStyle = c.top ? 'rgba(58, 47, 26, 0.24)' : 'rgba(58, 47, 26, 0.1)';
    ctx.fillRect(c.x * S, c.y * S, S, S);
  }
  ctx.strokeStyle = '#3a2f1a';
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'square';
  ctx.beginPath();
  for (const [x0, y0, x1, y1] of shape.edges) {
    ctx.moveTo(x0 * S, y0 * S);
    ctx.lineTo(x1 * S, y1 * S);
  }
  ctx.stroke();
}

/** How she came to her lender, as the logbook's bill of sale says it: the owner before the lender. */
function howLine(s: GameState, v: Survey): string | null {
  const sec = s.sector;
  const prev = sec.ships[v.ship]!.owners.filter((o) => !o.ref.startsWith('#o') || sec.orgs[Number(o.ref.slice(2))]!.kind !== 'lender');
  const before = prev[prev.length - 1];
  return before ? say(`lb.how.${v.how}`, { owner: nameAt(sec, before.ref, sec.chronicle[before.entry]!.year) }) : null;
}

/** The survey sheet drawn on `paper`; `bill` draws up her bill of sale, `away` puts the sheet back. */
export function drawSurvey(paper: HTMLElement, s: GameState, v: Survey, on: { bill(): void; away(): void }): void {
  const head = el('div', 'sheet-head', paper);
  el('h1', '', head, say('broker.survey.title'));
  el('p', 'to', head, sayIn(s, 'broker.survey.sub', { ship: v.name, cls: `@class.${v.cls}`, place: `#l${v.at}`, lender: `#o${v.lender}` }));
  outline(el('div', 'outline-box', paper), v.cls);
  el('p', '', paper, sayIn(s, 'broker.survey.built', { built: v.built, yard: v.yard >= 0 ? `#l${v.yard}` : '@alm.yardBeyond', years: v.years }));
  const how = howLine(s, v);
  if (how) el('p', '', paper, how);

  el('h2', '', paper, say('broker.survey.parts'));
  const parts = el('ul', 'parts', paper);
  for (const p of v.parts) el('li', '', parts, say('lb.part', { part: say(`component.${p.id}`), band: say(`band.${band(p.condition * CONDITION_POINT)}`) }));

  el('h2', '', paper, sayIn(s, 'broker.survey.numbers', { ship: `#s${s.ship.note}` }));
  const mine = shipClass(s);
  const hidden = s.ship.compartments.reduce((n, c) => n + c.tons, 0);
  const table = el('table', 'numbers', paper);
  const top = el('tr', 'head', table);
  el('td', '', top);
  el('td', 'num', top, say('broker.n.her'));
  el('td', 'num', top, sayIn(s, 'broker.n.yours', { ship: `#s${s.ship.note}` }));
  const rows: [string, number, number][] = [
    ['hold', v.stats.hold, mine.hold],
    ['berths', v.stats.berths, mine.berths],
    ['speed', v.stats.speed, mine.speed],
    ['tank', v.stats.tank, mine.tank],
    ['fuel', v.stats.fuelPerDay, mine.fuelPerDay],
    ['upkeep', v.stats.upkeep, mine.upkeep],
    ['hidden', v.hidden, hidden],
  ];
  for (const [k, her, yours] of rows) {
    const tr = el('tr', '', table);
    el('td', '', tr, say(`broker.n.${k}`));
    el('td', 'num', tr, String(her));
    el('td', 'num', tr, String(yours));
  }

  el('p', 'price', paper, say('broker.survey.price', { price: marks(v.price) }));
  el('p', 'note', paper, say(`broker.survey.priced.${v.priced}`, { book: marks(v.book) }));

  const foot = el('div', 'sheet-foot', paper);
  el('button', 'small', foot, say('broker.survey.bill')).addEventListener('click', on.bill);
  el('button', 'small', foot, say('broker.survey.away')).addEventListener('click', on.away);
  el('p', 'note', foot, say('broker.survey.foot'));
}
