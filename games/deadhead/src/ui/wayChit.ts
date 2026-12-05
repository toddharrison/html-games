// The bunkering chit (SPEC 10.10, 18.6): alongside a way station the keeper passes a chit across, and it lies
// over the deck until she signs for some fuel or none. What it says comes from sim/way.ts; every button is a command.

import { FLEET } from '../content/fleet.ts';
import { say } from '../content/text/text.ts';
import { HOUR } from '../content/tuning.ts';
import { fuelToRun } from '../sim/course.ts';
import { hullMaster, hullName, hullsAtWay } from '../sim/fleet.ts';
import type { Command, GameState } from '../sim/state.ts';
import { laneSlots, wayOffer } from '../sim/way.ts';
import { sayIn } from './words.ts';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
}

const marks = (n: number) => Math.round(n).toLocaleString('en-GB');

export interface WayChit {
  root: HTMLElement;
  update(s: GameState): void;
}

export function createWayChit(host: HTMLElement, command: (cmd: Command) => void): WayChit {
  const root = el('div', 'overlay event-overlay way-overlay', host);
  root.hidden = true;
  const paper = el('div', 'sheet way-chit', root);
  let shown = '';

  const draw = (s: GameState) => {
    const o = wayOffer(s)!;
    const f = s.flight!;
    const need = fuelToRun(s)!;
    el('div', 'stamp-mark big way', paper, say('way.title'));
    el('p', '', paper, sayIn(s, 'way.head', laneSlots(s, o.lane)));
    el('p', '', paper, say('way.price', { price: o.price }) + ' ' + say('way.tank', { aboard: o.aboard, tank: o.tank }));
    el('p', need.next > o.aboard ? 'warn' : '', paper, sayIn(s, need.next < need.rest ? 'way.needNext' : 'way.need', { place: `#l${f.to}`, need: need.rest, next: need.next }));
    if (need.next > o.aboard + o.afford) el('p', 'warn', paper, say('way.short'));
    // Who else lies here (SPEC 6.9.5): the hulls on this lane now.
    const near = hullsAtWay(s, o.lane).slice(0, 3);
    if (near.length) el('p', 'note', paper, say('way.hulls', { list: near.map((h) => `${hullName(s, h)} (${hullMaster(s, h)})`).join('; ') }));
    const row = el('div', 'button-row', paper);
    const take = (label: string, n: number, cls = 'small') => {
      const b = el('button', cls, row, say(label, { n, sum: marks(n * o.price) }));
      b.addEventListener('click', () => command({ c: 'wayFuel', units: n }));
    };
    // What the rest of the trip needs over what is aboard (to the tank's room), the tank filled, or what the cash runs to.
    const want = Math.min(o.room, Math.max(0, Math.min(need.rest, o.tank) - o.aboard));
    if (want > 0 && want <= o.afford) take('way.takeNeed', want, 'sign');
    if (o.room > 0 && o.room <= o.afford && o.room !== want) take('way.takeFill', o.room, want > 0 && want <= o.afford ? 'small' : 'sign');
    if (o.afford > 0 && o.afford < want) take('way.takeAfford', o.afford, 'sign');
    take('way.takeNone', 0);
    el('p', 'note', paper, say('way.note', { hours: FLEET.bunkerStop }));
  };

  return {
    root,
    update(s) {
      const o = wayOffer(s);
      const key = o ? `${o.lane}|${s.time}|${s.money}|${o.aboard}|${Math.floor(s.time / HOUR)}` : '';
      if (key === shown) return;
      shown = key;
      root.hidden = !o;
      paper.replaceChildren();
      if (o) draw(s);
    },
  };
}
