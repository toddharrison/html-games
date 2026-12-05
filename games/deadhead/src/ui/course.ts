// The course slip (SPEC 10.1, 10.2, 7.1): what a course to a port means, by burn: the way, the time at the
// helm and on the autopilot, fuel and rations against what is aboard, whose space it crosses, the deadlines
// of jobs aboard, and whether the run is a deadhead. "Plot this course" sets it for the helm.

import { BURN_ORDER, type Burn } from '../content/economy.ts';
import { say } from '../content/text/text.ts';
import { HOUR } from '../content/tuning.ts';
import { courseRefused, estimate, shipClass } from '../sim/course.ts';
import { wayLanes, wayPrice } from '../sim/way.ts';
import { FLEET } from '../content/fleet.ts';
import { nearest } from '../sim/orbits.ts';
import { nameAt } from '../sim/sector/tell.ts';
import type { Command, GameState } from '../sim/state.ts';
import { dateText } from './port.ts';
import { sayIn } from './words.ts';
import { legSky } from './sky.ts';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
}

function hoursText(ds: number): string {
  const h = Math.ceil(ds / HOUR);
  return h >= 24 ? say('time.days', { d: Math.floor(h / 24), h: h % 24 }) : say('time.hours', { h });
}

export interface CourseSlip {
  root: HTMLElement;
  open(s: GameState, to: number): void;
  close(): void;
  isOpen(): boolean;
}

/** `hinted`: does the shipper's slip point at plotting a course for this port (SPEC 18.6)? */
export function createCourseSlip(host: HTMLElement, command: (cmd: Command) => void, gazetteer: (place: number) => void, hinted: (to: number) => boolean = () => false): CourseSlip {
  const root = el('div', 'course-slip sheet', host);
  root.hidden = true;
  let burn: Burn = 'cruise';
  /** Calling at the way stations (SPEC 10.10): as she last set it for this port, else whenever she can't cross without. */
  let calling: boolean | null = null;
  let to = -1;
  let state: GameState | null = null;

  const draw = () => {
    const s = state!;
    root.replaceChildren();
    const head = el('div', 'book-head', root);
    el('h2', '', head, sayIn(s, 'course.title', { place: `#l${to}` }));
    const x = el('button', 'small close', head, say('map.close'));
    x.addEventListener('click', () => (root.hidden = true));
    const from = s.ship.docked;
    if (from === to) {
      el('p', '', root, say('course.here'));
      return;
    }
    if (from === null) {
      el('p', 'note', root, say('course.inFlight'));
      return;
    }
    const burns = el('div', 'button-row', root);
    for (const b of BURN_ORDER) {
      const btn = el('button', `small${b === burn ? ' on' : ''}`, burns, say(`burn.${b}`));
      btn.title = say(`burnNote.${b}`);
      btn.addEventListener('click', () => {
        burn = b;
        draw();
      });
    }
    const plain = estimate(s, from, to, burn);
    if (!plain) {
      el('p', '', root, say('course.noWay'));
      return;
    }
    // The way stations on it (SPEC 10.10): she calls if she ticked it, or if she can't cross without and can with.
    const stations = wayLanes(plain.route).length;
    const call = stations > 0 && (calling ?? (plain.fuel > plain.fuelAboard && courseRefused(s, to, burn, true) !== 'why.tankShort'));
    const e = call ? estimate(s, from, to, burn, undefined, true)! : plain;
    el('h3', '', root, say('course.legs'));
    const ul = el('ul', '', root);
    for (const leg of e.route.legs) {
      const sys = s.sector.systems[leg.kind === 'lane' ? (s.sector.lanes[leg.lane]!.a === leg.system ? s.sector.lanes[leg.lane]!.b : s.sector.lanes[leg.lane]!.a) : leg.system]!;
      const what = legSky(s.sector, leg);
      el('li', '', ul, (leg.kind === 'lane' ? say('course.legLane', { system: sys.name, days: Math.round(leg.hours / 24) }) : say('course.legSystem', { system: sys.name, hours: leg.hours })) + (what ? ` (${what})` : ''));
    }
    el('p', '', root, say('course.time', { helm: hoursText(e.helmDs), auto: hoursText(e.autoDs) }));
    // Two ports of one system go round their star (SPEC 5.11.1): when they are next nearest, if it is worth waiting for.
    const near = nearest(s, from, to);
    if (near && near.hours * 10 <= near.now * 9) el('p', 'note', root, say('course.nearest', { days: near.days, hours: near.hours, now: near.now }));
    if (stations) {
      const label = el('label', 'way-call', root);
      const box = el('input', '', label);
      box.type = 'checkbox';
      box.checked = call;
      box.addEventListener('change', () => {
        calling = box.checked;
        draw();
      });
      el('span', '', label, ' ' + say('course.way', { n: stations, price: wayPrice(), hours: FLEET.bunkerStop }));
    }
    if (call) {
      const tank = shipClass(s).tank;
      const most = Math.max(...e.stretches);
      const short = e.stretches[0]! > e.fuelAboard;
      el('p', short || most > tank ? 'warn' : '', root, say('course.wayFuel', { first: e.stretches[0]!, have: e.fuelAboard, most, tank, fuel: e.fuel }));
      if (most > tank) el('p', 'warn', root, say('course.tankShort'));
      else if (short) el('p', 'warn', root, say('course.fuelShort'));
      const buy = Math.max(0, e.fuel - e.fuelAboard);
      el('p', 'note', root, buy ? say('course.wayBuy', { n: buy, sum: (buy * wayPrice()).toLocaleString('en-GB') }) : say('course.wayBuyNone'));
      if (buy * wayPrice() > s.money) el('p', 'warn', root, say('course.wayCash'));
    } else {
      el('p', e.fuel > e.fuelAboard ? 'warn' : '', root, say('course.fuel', { need: e.fuel, have: e.fuelAboard }));
      if (e.fuel > e.fuelAboard) el('p', 'warn', root, say(stations ? 'course.fuelShortWay' : 'course.fuelShort'));
    }
    el('p', e.rations > e.rationsAboard ? 'warn' : '', root, say('course.rations', { need: e.rations, have: e.rationsAboard }));
    el('p', '', root, e.authorities.length ? say('course.authorities', { names: e.authorities.map((g) => nameAt(s.sector, `#g${g}`)).join(', ') }) : say('course.noAuthorities'));
    el('p', 'note', root, say('course.patrols'));
    if (s.contracts.length) {
      el('p', '', root, say('course.deadlines', { lines: s.contracts.map((j) => sayIn(s, 'course.deadlineRow', { place: `#l${j.to}`, date: dateText(s, j.deadline) })).join('; ') }));
    }
    if (e.deadhead) el('p', 'deadhead', root, say('course.deadhead'));
    const row = el('div', 'button-row', root);
    const plotted = s.course?.to === to && s.course.burn === burn && !!s.course.stops === call;
    const plot = el('button', 'sign small', row, plotted ? say('course.plotted') : say('course.plot'));
    plot.disabled = plotted;
    plot.classList.toggle('hinted', !plotted && hinted(to));
    plot.addEventListener('click', () => {
      command(call ? { c: 'plot', to, burn, stops: true } : { c: 'plot', to, burn });
      window.setTimeout(draw, 50);
    });
    if (s.course) {
      const un = el('button', 'small', row, say('course.unplot'));
      un.addEventListener('click', () => {
        command({ c: 'unplot' });
        window.setTimeout(draw, 50);
      });
    }
    const gz = el('button', 'small', row, say('course.gazetteer'));
    gz.addEventListener('click', () => gazetteer(to));
  };

  return {
    root,
    open(s, place) {
      state = s;
      to = place;
      burn = s.course?.to === place ? s.course.burn : 'cruise';
      calling = s.course?.to === place ? !!s.course.stops : null;
      root.hidden = false;
      draw();
    },
    close: () => (root.hidden = true),
    isOpen: () => !root.hidden,
  };
}
