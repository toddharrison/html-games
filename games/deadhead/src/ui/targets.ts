// What is under the mouse, what hovering it says, and what clicking it offers (SPEC 18.3). Pure over state,
// so tests can check every hover line and menu without a browser.

import type { ComponentId } from '../content/ships/format.ts';
import { say } from '../content/text/text.ts';
import { sayIn } from './words.ts';
import { FAULT, MINUTE } from '../content/tuning.ts';
import { componentAt, component, roomAt, stationAt, station, tileAt, type Plan } from '../sim/deck.ts';
import { manned, route } from '../sim/flight.ts';
import { CAPTAIN } from '../sim/newGame.ts';
import { band, part, points } from '../sim/ship.ts';
import type { Command, GameState, Node, Person } from '../sim/state.ts';
import { componentChoices, stationChoices } from '../sim/tasks.ts';

export type Target =
  | { kind: 'person'; id: number; at: Node }
  | { kind: 'station'; id: string; at: Node }
  | { kind: 'component'; id: ComponentId; at: Node }
  | { kind: 'floor'; at: Node }
  | { kind: 'wall'; at: Node }
  | { kind: 'hatch'; at: Node };

export function targetAt(s: GameState, plan: Plan, n: Node): Target | null {
  const t = tileAt(plan, n);
  if (t === 'void') return null;
  const p = s.people.find((q) => q.at.deck === n.deck && q.at.x === n.x && q.at.y === n.y && q.path.length === 0);
  if (p) return { kind: 'person', id: p.id, at: n };
  const st = stationAt(plan, n);
  if (st) return { kind: 'station', id: st.id, at: n };
  const c = componentAt(plan, n);
  if (c) return { kind: 'component', id: c, at: n };
  if (t === 'wall') return { kind: 'wall', at: n };
  if (t === 'hatch') return { kind: 'hatch', at: n };
  return { kind: 'floor', at: n };
}

/** What a person is doing, in words. */
export function taskText(s: GameState, plan: Plan, p: Person): string {
  const t = p.task;
  if (!t) return say(p.path.length > 0 ? 'task.walking' : 'task.none');
  if (t.kind === 'repair') return say(t.doing ? 'task.repair' : 'task.repairGoing', { part: `@part.${t.component}` });
  if (t.kind === 'depart') return sayIn(s, 'task.depart', { place: `#l${t.to}` });
  const name = lower(say(`station.${station(plan, t.station)?.kind}`));
  return say(t.doing ? 'task.man' : 'task.going', { station: name });
}

function lower(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/** The exact condition shows only with someone on the engine console (SPEC 8.4, 9.3). */
export function exactKnown(s: GameState): boolean {
  return manned(s, 'engine');
}

export function hoverText(s: GameState, plan: Plan, t: Target): string {
  switch (t.kind) {
    case 'person':
      return say('hover.captain', { task: taskText(s, plan, s.people.find((p) => p.id === t.id)!) });
    case 'station':
      return say('hover.station', { station: `@station.${station(plan, t.id)!.kind}` });
    case 'component': {
      const c = part(s, t.id);
      const slots = { component: `@component.${t.id}`, band: `@band.${band(c.condition)}` };
      if (c.fault) return say('hover.componentFault', { ...slots, fault: `@fault.${c.fault.kind}` });
      if (exactKnown(s)) return say('hover.componentExact', { ...slots, condition: points(c.condition), ceiling: points(c.ceiling) });
      return say('hover.component', slots);
    }
    case 'wall':
      return say('hover.wall');
    case 'hatch':
      return say('hover.hatch');
    case 'floor': {
      const tile = tileAt(plan, t.at);
      if (tile === 'ladder') return say('hover.ladder', { deck: lower(say(`deck.${plan.deckIds[t.at.deck === 0 ? 1 : 0]}`)) });
      if (tile === 'door') return say('hover.door');
      const room = roomAt(plan, t.at);
      return room ? say('hover.floor', { room: `@room.${room.kind}` }) : say('hover.floorNoRoom');
    }
  }
}

export interface MenuItem {
  label: string;
  cmd: Command | null;
  /** Why it can't be done, when cmd is null. */
  why?: string;
  /** A panel to open once the command is done (the logbook, once the captain is at the desk). */
  open?: 'logbook';
}

/** What a click on a target does: a command straight away, or a menu to pick from. */
export function clickFor(s: GameState, plan: Plan, t: Target): { cmd: Command } | { menu: MenuItem[] } | null {
  const who = CAPTAIN;
  switch (t.kind) {
    case 'floor':
      return { cmd: { c: 'walk', who, to: t.at } };
    case 'wall':
    case 'hatch':
      return null;
    case 'person': {
      const p = s.people.find((q) => q.id === t.id)!;
      const items: MenuItem[] = [];
      if (p.task) items.push({ label: say('menu.standDown'), cmd: { c: 'standDown', who } });
      return items.length > 0 ? { menu: items } : null;
    }
    case 'station': {
      const st = station(plan, t.id)!;
      const items: MenuItem[] = [];
      for (const ch of stationChoices(s, plan, t.id)) {
        if (ch.act === 'man') {
          const label =
            st.kind === 'helm' ? say('menu.manHelm') : st.kind === 'engine' ? say('menu.manEngine') : say('menu.man', { station: lower(say(`station.${st.kind}`)) });
          items.push({ label, cmd: { c: 'man', who, station: t.id }, ...(ch.why ? { why: ch.why } : {}) });
        } else if (ch.act === 'read') {
          items.push({ label: say('menu.logbook'), cmd: { c: 'man', who, station: t.id }, open: 'logbook' });
        } else if (ch.act === 'depart') {
          if (ch.ok && ch.to !== undefined) {
            const hours = route(s, s.ship.docked!, ch.to)!.hours;
            items.push({ label: sayIn(s, 'menu.depart', { place: `#l${ch.to}`, hours }), cmd: { c: 'depart', who, to: ch.to } });
          } else {
            items.push({ label: say('menu.castOff'), cmd: null, why: ch.why ?? '' });
          }
        }
      }
      items.push({ label: say('menu.walk'), cmd: { c: 'walk', who, to: t.at } });
      return { menu: items };
    }
    case 'component': {
      const items: MenuItem[] = [];
      for (const ch of componentChoices(s, plan, t.id)) {
        const label = say('menu.repair', { minutes: Math.ceil(FAULT.repairDs / MINUTE) });
        items.push(ch.ok ? { label, cmd: { c: 'repair', who, component: t.id } } : { label, cmd: null, why: ch.why ?? '' });
      }
      const w = component(plan, t.id)?.work;
      if (w) items.push({ label: say('menu.walk'), cmd: { c: 'walk', who, to: { deck: w.deck, x: w.x, y: w.y } } });
      return { menu: items };
    }
  }
}
