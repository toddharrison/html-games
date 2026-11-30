// What is under the mouse, what hovering it says, and what clicking it offers (SPEC 18.3). Pure over state,
// so tests can check every hover line and menu without a browser.

import { say } from '../content/text/text.ts';
import { sayIn } from './words.ts';
import { FAULT, MINUTE } from '../content/tuning.ts';
import { BURN_ORDER } from '../content/economy.ts';
import { canStand, fixture, fixtureAt, index, inside, roomAt, tileAt, type Plan } from '../sim/deck.ts';
import { manned, route } from '../sim/flight.ts';
import { CAPTAIN } from '../sim/newGame.ts';
import { band, part, points } from '../sim/ship.ts';
import type { Command, GameState, Node, Person } from '../sim/state.ts';
import { componentChoices, stationChoices, stationSpot } from '../sim/tasks.ts';

export type Target =
  | { kind: 'person'; id: number; at: Node }
  | { kind: 'fixture'; id: string; at: Node }
  | { kind: 'floor'; at: Node }
  | { kind: 'wall'; at: Node }
  | { kind: 'hatch'; at: Node }
  | { kind: 'roof'; at: Node }
  | { kind: 'super'; at: Node };

export function targetAt(s: GameState, plan: Plan, n: Node): Target | null {
  if (!inside(plan, n)) return null;
  const t = tileAt(plan, n);
  // An open tile looks down into the deck below: a click there is a click on what is below.
  if (t === 'open') return n.deck + 1 < plan.decks ? targetAt(s, plan, { ...n, deck: n.deck + 1 }) : null;
  const p = s.people.find((q) => q.at.deck === n.deck && q.at.x === n.x && q.at.y === n.y && q.path.length === 0);
  if (p) return { kind: 'person', id: p.id, at: n };
  const f = fixtureAt(plan, n);
  if (f) return { kind: 'fixture', id: f.id, at: n };
  if (t === 'void') return plan.roof[index(plan, n)] ? { kind: 'roof', at: n } : null;
  if (t === 'super') return { kind: 'super', at: n };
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
  const name = lower(say(`fixture.${fixture(plan, t.station)?.kind}`));
  return say(t.doing ? 'task.man' : 'task.going', { station: name });
}

function lower(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/** The exact condition shows only with someone on the engine board (SPEC 8.4, 9.3). */
export function exactKnown(s: GameState): boolean {
  return manned(s, 'engine');
}

export function hoverText(s: GameState, plan: Plan, t: Target): string {
  switch (t.kind) {
    case 'person':
      return say('hover.captain', { task: taskText(s, plan, s.people.find((p) => p.id === t.id)!) });
    case 'fixture': {
      const f = fixture(plan, t.id)!;
      const name = `@fixture.${f.kind}`;
      if (!f.component) return say(f.external ? 'hover.fixtureOutside' : 'hover.fixture', { fixture: name });
      const c = part(s, f.component);
      const slots = { fixture: name, component: `@component.${f.component}`, band: `@band.${band(c.condition)}` };
      if (c.fault) return say('hover.partFault', { ...slots, fault: `@fault.${c.fault.kind}` });
      if (exactKnown(s)) return say('hover.partExact', { ...slots, condition: points(c.condition), ceiling: points(c.ceiling) });
      return say('hover.part', slots);
    }
    case 'wall':
      return say('hover.wall');
    case 'hatch':
      return say('hover.hatch');
    case 'roof':
      return say('hover.roof', { deck: lower(say(`deck.${plan.deckIds[t.at.deck + 1]}`)) });
    case 'super':
      return say('hover.super');
    case 'floor': {
      const tile = tileAt(plan, t.at);
      if (tile === 'ladder') {
        const other = [t.at.deck - 1, t.at.deck + 1].find((d) => tileAt(plan, { ...t.at, deck: d }) === 'ladder') ?? t.at.deck;
        return say('hover.ladder', { deck: lower(say(`deck.${plan.deckIds[other]}`)) });
      }
      if (tile === 'door') return say('hover.door');
      const room = roomAt(plan, t.at);
      if (!room) return say('hover.floorNoRoom');
      return say(tile === 'catwalk' ? 'hover.catwalk' : 'hover.floor', { room: `@room.${room.kind}` });
    }
  }
}

export interface MenuItem {
  label: string;
  cmd: Command | null;
  /** Why it can't be done, when cmd is null. */
  why?: string;
  /** Enabled although it issues no command (it only opens something). */
  ok?: boolean;
  /** A panel to open once the command is done (the logbook at the desk, the port's papers at the lock), or now (the chart). */
  open?: 'logbook' | 'port' | 'map';
}

/** What a click on a target does: a command straight away, or a menu to pick from. */
export function clickFor(s: GameState, plan: Plan, t: Target): { cmd: Command } | { menu: MenuItem[] } | null {
  const who = CAPTAIN;
  switch (t.kind) {
    case 'floor':
      return { cmd: { c: 'walk', who, to: t.at } };
    case 'wall':
    case 'hatch':
    case 'roof':
    case 'super':
      return null;
    case 'person': {
      const p = s.people.find((q) => q.id === t.id)!;
      const items: MenuItem[] = [];
      if (p.task) items.push({ label: say('menu.standDown'), cmd: { c: 'standDown', who } });
      return items.length > 0 ? { menu: items } : null;
    }
    case 'fixture': {
      const f = fixture(plan, t.id)!;
      const items: MenuItem[] = [];
      for (const ch of stationChoices(s, plan, t.id)) {
        if (ch.act === 'man') {
          const label =
            f.kind === 'helm' ? say('menu.manHelm') : f.kind === 'board' ? say('menu.manEngine') : say('menu.man', { station: lower(say(`fixture.${f.kind}`)) });
          items.push({ label, cmd: { c: 'man', who, station: t.id }, ...(ch.why ? { why: ch.why } : {}) });
        } else if (ch.act === 'read') {
          items.push({ label: say('menu.logbook'), cmd: { c: 'man', who, station: t.id }, open: 'logbook' });
        } else if (ch.act === 'depart') {
          if (ch.to !== undefined && s.ship.docked !== null) {
            const label = ch.plotted
              ? sayIn(s, 'menu.departPlotted', { place: `#l${ch.to}`, burn: `@burn.${s.course!.burn}` })
              : sayIn(s, 'menu.depart', { place: `#l${ch.to}`, hours: route(s, s.ship.docked, ch.to)!.hours });
            items.push(ch.ok ? { label, cmd: { c: 'depart', who, to: ch.to } } : { label, cmd: null, why: ch.why ?? '' });
          } else {
            items.push({ label: say('menu.castOff'), cmd: null, why: ch.why ?? '' });
          }
        } else if (ch.act === 'plot') {
          items.push({ label: say('menu.plot'), cmd: null, open: 'map', ok: true });
        } else if (ch.act === 'burn' && s.flight) {
          const atHelm = manned(s, 'helm');
          for (const b of BURN_ORDER) {
            if (b === s.flight.burn) continue;
            const label = say('menu.burn', { burn: `@burn.${b}` });
            items.push(atHelm ? { label, cmd: { c: 'burn', burn: b } } : { label, cmd: null, why: 'why.notAtHelm' });
          }
        } else if (ch.act === 'ashore') {
          items.push(ch.ok ? { label: say('menu.ashore'), cmd: { c: 'man', who, station: t.id }, open: 'port' } : { label: say('menu.ashore'), cmd: null, why: ch.why ?? '' });
        }
      }
      // Repair is offered when there is something to repair (the hover line gives the band otherwise).
      if (f.component && part(s, f.component).fault) {
        const label = say('menu.repair', { minutes: Math.ceil(FAULT.repairDs / MINUTE) });
        if (f.external) items.push({ label, cmd: null, why: 'why.outside' });
        else
          for (const ch of componentChoices(s, plan, f.component)) {
            items.push(ch.ok ? { label, cmd: { c: 'repair', who, component: f.component } } : { label, cmd: null, why: ch.why ?? '' });
          }
      }
      const spot = stationSpot(plan, t.id);
      if (spot && canStand(plan, spot)) items.push({ label: say('menu.walk'), cmd: { c: 'walk', who, to: spot } });
      return items.length > 0 ? { menu: items } : null;
    }
  }
}
