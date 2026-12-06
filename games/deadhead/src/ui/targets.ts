// What is under the mouse, what hovering it says, and what clicking it offers (SPEC 18.3). Pure over state,
// so tests can check every hover line and menu without a browser.

import { beastTons, tendRefused, tendStation, tendWork } from '../sim/beasts.ts';
import { unsorted } from '../sim/delivery.ts';
import { say } from '../content/text/text.ts';
import { sayIn } from './words.ts';
import { MINUTE } from '../content/tuning.ts';
import { BURN_ORDER, RATION_UNIT } from '../content/economy.ts';
import { fittings } from '../render/supplies.ts';
import { canStand, fixture, fixtureAt, index, inside, roomAt, tileAt, type Plan } from '../sim/deck.ts';
import { manned, route } from '../sim/flight.ts';
import { CAPTAIN } from '../sim/newGame.ts';
import { band, part, points } from '../sim/ship.ts';
import type { Command, GameState, Node, Person } from '../sim/state.ts';
import { partChoices, repairChance, repairOf, stationChoices, stationSpot, workNeed, type PartChoice } from '../sim/tasks.ts';
import { fireAt } from '../sim/hazards.ts';
import { isOutside } from '../sim/deck.ts';
import type { ComponentId } from '../content/ships/format.ts';
import { STATION_KINDS } from '../content/ships/format.ts';
import { talkRefused } from '../sim/talk.ts';
import { GOODS } from '../content/goods.ts';
import { WOUNDS } from '../content/upkeep.ts';
import { dumpRefused, hiddenTons, stowRefused } from '../sim/papers.ts';
import { overburnRefused } from '../sim/contacts.ts';
import { doctorRefused, treatChance, treatRefused } from '../sim/wounds.ts';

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
  if (t === 'void') return plan.roof[index(plan, n)] ? { kind: 'roof', at: n } : plan.outside[index(plan, n)] ? { kind: 'super', at: n } : null;
  if (t === 'super') return { kind: 'super', at: n };
  if (t === 'wall') return { kind: 'wall', at: n };
  if (t === 'hatch') return { kind: 'hatch', at: n };
  return { kind: 'floor', at: n };
}

/** What a person is doing, in words. */
export function taskText(s: GameState, plan: Plan, p: Person): string {
  const t = p.task;
  if (p.dozing) return say('task.dozing');
  if (s.talking && (s.talking.who === p.id || p.id === CAPTAIN) && t?.kind === 'man') return say(t.doing ? 'task.talking' : 'task.toTalk');
  if (t?.kind === 'man' && t.doing && ['bed', 'bunk'].includes(fixture(plan, t.station)?.kind ?? '')) return say('task.sleeping');
  if (!t) return say(p.path.length > 0 ? 'task.walking' : 'task.none');
  if (p.hurt >= 80 && p.dozing) return say('task.down');
  if (t.kind === 'repair') return say(t.jury && t.doing ? 'task.jury' : t.doing ? 'task.repair' : 'task.repairGoing', { part: `@part.${t.component}` });
  if (t.kind === 'tend') return say(t.doing ? 'task.tend' : 'task.tendGoing');
  if (t.kind === 'fetch') return say('task.fetch', { grade: `@grade.${t.grade}`, part: `@part.${repairOf(t)?.component ?? 'drive'}` });
  if (t.kind === 'maintain') return say(t.doing ? 'task.maintain' : 'task.maintainGoing', { part: `@part.${t.component}` });
  if (t.kind === 'suit') return say(t.on ? 'task.suit' : 'task.unsuit');
  if (t.kind === 'door') return say('task.door');
  if (t.kind === 'douse') return say('task.douse');
  if (t.kind === 'vent') return say('task.vent');
  if (t.kind === 'make') return say('task.make');
  if (t.kind === 'stow') return say('task.stow');
  if (t.kind === 'dump') return say('task.dump');
  if (t.kind === 'treat') return sayIn(s, 'task.treat', { person: `#p${s.people.find((q) => q.id === t.who)?.note ?? -1}` });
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
    case 'person': {
      const p = s.people.find((q) => q.id === t.id)!;
      return p.role === 'captain' ? say('hover.captain', { task: taskText(s, plan, p) }) : sayIn(s, 'hover.crew', { name: `#p${p.note}`, task: taskText(s, plan, p) });
    }
    case 'fixture': {
      const f = fixture(plan, t.id)!;
      const name = `@fixture.${f.kind}`;
      // A fitting that holds rations or spares says what is aboard (SPEC 8.7): the drawing is only a share of it.
      const holds = fittings(plan).find((x) => plan.fixtures[x.f] === f)?.holds;
      if (holds === 'rations') return say('hover.larder', { fixture: name, n: Math.floor(s.ship.rations / RATION_UNIT) });
      if (holds === 'spares') return say('hover.sparesRack', { fixture: name, ...s.ship.spares });
      if (holds === 'medical') return say('hover.medical', { fixture: name, n: s.ship.medical, none: s.ship.medical ? '' : '@hover.medicalNone' });
      if (!f.component) return say(f.external ? 'hover.fixtureOutside' : 'hover.fixture', { fixture: name });
      const c = part(s, f.component);
      const slots = { fixture: name, component: `@component.${f.component}`, band: `@band.${band(c.condition)}` };
      if (c.fault && (c.fault.fixture === f.id || !c.fault.fixture)) return say('hover.partFault', { ...slots, fault: `@fault.${c.fault.kind}` });
      if (c.tell?.seen && c.tell.fixture === f.id) return say('hover.tell', { ...slots, tell: `@tell.${c.tell.kind}` });
      if (c.jury >= 0) return say('hover.jury', slots);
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
      return say(tileAt(plan, t.at) === 'super' ? 'hover.super' : 'hover.outside');
    case 'floor': {
      const tile = tileAt(plan, t.at);
      if (tile === 'ladder') {
        const other = [t.at.deck - 1, t.at.deck + 1].find((d) => tileAt(plan, { ...t.at, deck: d }) === 'ladder') ?? t.at.deck;
        return say('hover.ladder', { deck: lower(say(`deck.${plan.deckIds[other]}`)) });
      }
      if (fireAt(s, index(plan, t.at)) > 0) return say('hover.fire');
      if (tile === 'door') return say(s.doors.includes(index(plan, t.at)) ? 'hover.doorShut' : 'hover.door');
      const room = roomAt(plan, t.at);
      if (!room) return say('hover.floorNoRoom');
      // The hold says what is in it (SPEC 8.2, 7.6): her cargo in the open hold and the mail.
      if (room.kind === 'hold') {
        const tons = s.ship.cargo.filter((l) => l.hidden === undefined).reduce((n, l) => n + l.tons, 0);
        const sacks = s.ship.mail.reduce((n, b) => n + b.n, 0);
        if (tons || sacks) return say('hover.holdStowed', { tons, mail: sacks ? say('hover.holdMail', { n: sacks }) : '' });
      }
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
  /** A panel to open once the command is done (the logbook at the desk, the port's papers at the lock, the pay packets at the table), or now (the chart). */
  open?: 'logbook' | 'port' | 'map' | 'packets' | 'slip';
  /** Give orders to this person (the selection is the UI's, not the sim's). */
  select?: number;
}

/** Orders for a crew member (SPEC 9.4): stand at a station, repair a fault there, walk there. */
function crewOrders(s: GameState, plan: Plan, t: Target & { kind: 'fixture' }, p: Person): MenuItem[] {
  const f = fixture(plan, t.id)!;
  const name = `#p${p.note}`;
  const items: MenuItem[] = [];
  if (stationChoices(s, plan, t.id).length && STATION_KINDS.includes(f.kind)) {
    items.push({ label: sayIn(s, 'menu.orderMan', { name, station: lower(say(`fixture.${f.kind}`)) }), cmd: { c: 'man', who: p.id, station: t.id } });
  }
  if (f.component) items.push(...partItems(s, plan, f.component, f.id, p, name));
  if (f.kind === 'hatch' && !f.external && s.flight) items.push(...dumpItems(s, p.id));
  if (t.id === tendStation(plan) && beastTons(s) > 0) {
    const why = tendRefused(s, plan);
    const label = sayIn(s, 'menu.orderTend', { name });
    items.push(why ? { label, cmd: null, why } : { label, cmd: { c: 'tend', who: p.id } });
  }
  const spot = stationSpot(plan, t.id);
  if (spot && canStand(plan, spot)) items.push({ label: sayIn(s, 'menu.order', { name }), cmd: { c: 'walk', who: p.id, to: spot } });
  return items;
}

/** The work a part offers (SPEC 8.6) as menu items, for the captain (`name` null) or as orders to a hand. Only at the fixture the work is at. */
function partItems(s: GameState, plan: Plan, id: ComponentId, fixtureId: string, p: Person, name: string | null): MenuItem[] {
  const c = part(s, id);
  const at = c.fault ? c.fault.fixture : c.tell?.seen ? c.tell.fixture : fixtureId;
  const out: MenuItem[] = [];
  const chance = repairChance(s, p, id);
  for (const ch of partChoices(s, plan, id, fixtureId)) {
    if (ch.act !== 'maintain' && at && at !== fixtureId) continue;
    const label = partLabel(s, ch, id, chance, name);
    const cmd: Command | null = !ch.ok ? null
      : ch.act === 'maintain' ? (s.flight ? { c: 'maintain', who: p.id, component: id, fixture: fixtureId } : { c: 'maintain', who: p.id, component: id, fixture: fixtureId, hours: 4 })
        : ch.act === 'limp' ? { c: 'limp', component: id }
          : { c: 'repair', who: p.id, component: id, ...(ch.grade ? { grade: ch.grade } : {}), ...(ch.act === 'jury' ? { jury: true } : {}) };
    if (name && ch.act === 'limp') continue;
    out.push(cmd ? { label, cmd } : { label, cmd: null, why: ch.why ?? '' });
  }
  return out;
}

function partLabel(s: GameState, ch: PartChoice, id: ComponentId, chance: number, name: string | null): string {
  const c = part(s, id);
  const minutes = Math.max(1, Math.ceil(workNeed(c, ch.act === 'jury') / 10 / MINUTE));
  if (name) {
    if (ch.act === 'repair' || ch.act === 'makeGood') return sayIn(s, 'menu.orderRepair', { name, chance });
    if (ch.act === 'jury') return sayIn(s, 'menu.orderJury', { name, chance });
    if (ch.act === 'fixTell') return sayIn(s, 'menu.orderFix', { name, chance });
    return sayIn(s, 'menu.orderMaintain', { name });
  }
  if (ch.act === 'repair') return say('menu.repairGrade', { grade: `@grade.${ch.grade ?? 'used'}`, minutes, chance });
  if (ch.act === 'makeGood') return say('menu.makeGood', { grade: `@grade.${ch.grade ?? 'used'}`, chance });
  if (ch.act === 'jury') return say('menu.jury', { minutes, chance });
  if (ch.act === 'fixTell') return say('menu.fixTell', { minutes, chance });
  if (ch.act === 'limp') return say('menu.limp');
  return say(s.flight ? 'menu.maintainFlight' : 'menu.maintainPort', { hours: 4 });
}

/** A door to shut or open, a fire to fight (SPEC 8.1, 8.8), on a floor tile. */
function floorItems(s: GameState, plan: Plan, n: Node, p: Person): MenuItem[] {
  const out: MenuItem[] = [];
  const i = index(plan, n);
  const name = p.role === 'crew' ? `#p${p.note}` : null;
  if (fireAt(s, i) > 0) out.push({ label: name ? sayIn(s, 'menu.orderDouse', { name }) : say('menu.douse'), cmd: { c: 'douse', who: p.id, at: n } });
  if (tileAt(plan, n) === 'door') {
    const shut = s.doors.includes(i);
    out.push({ label: name && !shut ? sayIn(s, 'menu.orderDoor', { name }) : say(shut ? 'menu.open' : 'menu.shut'), cmd: { c: 'door', who: p.id, at: n, shut: !shut } });
  }
  return out;
}

/** Treating a wound (SPEC 11.5): the captain beside them (her own at the cot), or a doctor in port. */
function woundItems(s: GameState, plan: Plan, patient: Person): MenuItem[] {
  if (patient.hurt < WOUNDS.wounded || patient.treated) return [];
  const out: MenuItem[] = [];
  const me = s.people.find((q) => q.id === CAPTAIN)!;
  const why = treatRefused(s, plan, CAPTAIN, patient.id);
  const label = patient.id === CAPTAIN ? say('menu.treatSelf', { chance: treatChance(s, me, me) }) : sayIn(s, 'menu.treat', { person: `#p${patient.note}`, chance: treatChance(s, me, patient) });
  out.push(why ? { label, cmd: null, why } : { label, cmd: { c: 'treat', who: CAPTAIN, patient: patient.id } });
  if (s.ship.docked !== null) {
    const d = doctorRefused(s, patient.id);
    const dl = say('menu.doctor', { fee: WOUNDS.doctor });
    out.push(d ? { label: dl, cmd: null, why: d } : { label: dl, cmd: { c: 'doctor', patient: patient.id } });
  }
  return out;
}

/** The hold's tie-downs (SPEC 13.4): her cargo stowed out of sight behind the panels, or brought out. */
function stowItems(s: GameState, plan: Plan, who: number): MenuItem[] {
  const out: MenuItem[] = [];
  const open = s.ship.cargo.filter((l) => l.hidden === undefined).reduce((n, l) => n + l.tons, 0);
  const hid = s.ship.cargo.filter((l) => l.hidden !== undefined).reduce((n, l) => n + l.tons, 0);
  out.push({ label: say('menu.hold', { open, hidden: hid }), cmd: null, ok: true });
  const room = s.ship.compartments.findIndex((c, i) => hiddenTons(s, i) < c.tons);
  for (const good of GOODS) {
    const inOpen = s.ship.cargo.filter((l) => l.good === good && l.hidden === undefined).reduce((n, l) => n + l.tons, 0);
    if (inOpen && room >= 0) {
      const tons = Math.min(inOpen, s.ship.compartments[room]!.tons - hiddenTons(s, room));
      const cmd: Command = { c: 'stow', who, good, tons, into: room };
      const why = stowRefused(s, plan, good, tons, room);
      out.push(why ? { label: say('menu.stowIn', { tons, good: `@good.${good}` }), cmd: null, why } : { label: say('menu.stowIn', { tons, good: `@good.${good}` }), cmd });
    }
    const inHid = s.ship.cargo.filter((l) => l.good === good && l.hidden !== undefined).reduce((n, l) => n + l.tons, 0);
    if (inHid) out.push({ label: say('menu.stowOut', { tons: inHid, good: `@good.${good}` }), cmd: { c: 'stow', who, good, tons: inHid, into: -1 } });
  }
  return out;
}

/** The cargo hatch under way (SPEC 10.7): put the open hold's cargo out, a good at a time. */
function dumpItems(s: GameState, who: number): MenuItem[] {
  const out: MenuItem[] = [];
  for (const good of GOODS) {
    const tons = s.ship.cargo.filter((l) => l.good === good && l.hidden === undefined).reduce((n, l) => n + l.tons, 0);
    if (!tons) continue;
    const label = say('menu.dump', { tons, good: `@good.${good}` });
    const why = dumpRefused(s, good, tons);
    out.push(why ? { label, cmd: null, why } : { label, cmd: { c: 'dump', who, good, tons } });
  }
  return out;
}

/** The engine board's overburn (SPEC 10.7, 9.3): set there, by whoever is standing at it. */
function overburnItems(s: GameState): MenuItem[] {
  const f = s.flight;
  if (!f || f.stage !== 'way') return [];
  const on = !f.overburn;
  const label = say(on ? 'menu.overburn' : 'menu.overburnOff');
  const why = overburnRefused(s, on);
  return [why ? { label, cmd: null, why } : { label, cmd: { c: 'overburn', on } }];
}

/** Venting (SPEC 8.8): the rooms on fire or thin of air to vent, the vented ones to shut. */
function ventItems(s: GameState, plan: Plan, who: number): MenuItem[] {
  const out: MenuItem[] = [];
  plan.rooms.forEach((r, i) => {
    const burning = s.fires.some((f) => plan.roomOf[f.i] === i);
    if (s.vents.includes(i)) out.push({ label: say('menu.ventShut', { room: `@room.${r.kind}` }), cmd: { c: 'vent', who, room: i, open: false } });
    else if (burning) out.push({ label: say('menu.vent', { room: `@room.${r.kind}` }), cmd: { c: 'vent', who, room: i, open: true } });
  });
  return out;
}

/** A walk outside (SPEC 8.6): in a suit under way, or from the gantry in port. */
function outsideWalk(s: GameState, plan: Plan, n: Node, who: number): { cmd: Command } | null {
  const p = s.people.find((q) => q.id === who);
  if (!p || !isOutside(plan, n) || (s.flight && !p.suit)) return null;
  return { cmd: { c: 'walk', who, to: n } };
}

/** What a click on a target does: a command straight away, or a menu to pick from. `who` is the person taking orders. */
export function clickFor(s: GameState, plan: Plan, t: Target, selected: number = CAPTAIN): { cmd: Command } | { menu: MenuItem[] } | null {
  const who = CAPTAIN;
  const giving = s.people.find((p) => p.id === selected && p.role === 'crew');
  if (giving && t.kind === 'floor') {
    const extra = floorItems(s, plan, t.at, giving);
    return extra.length ? { menu: [...extra, { label: sayIn(s, 'menu.order', { name: `#p${giving.note}` }), cmd: { c: 'walk', who: giving.id, to: t.at } }] } : { cmd: { c: 'walk', who: giving.id, to: t.at } };
  }
  if (giving && t.kind === 'super') return outsideWalk(s, plan, t.at, giving.id);
  if (giving && t.kind === 'fixture') {
    const items = crewOrders(s, plan, t, giving);
    return items.length ? { menu: items } : null;
  }
  switch (t.kind) {
    case 'floor': {
      const extra = floorItems(s, plan, t.at, s.people.find((p) => p.id === CAPTAIN)!);
      return extra.length ? { menu: [...extra, { label: say('menu.walk'), cmd: { c: 'walk', who, to: t.at } }] } : { cmd: { c: 'walk', who, to: t.at } };
    }
    case 'roof':
    case 'super':
      return outsideWalk(s, plan, t.at, who);
    case 'wall':
    case 'hatch':
      return null;
    case 'person': {
      const p = s.people.find((q) => q.id === t.id)!;
      const items: MenuItem[] = [];
      if (p.role === 'captain') {
        if (selected !== CAPTAIN) items.push({ label: say('roster.select'), cmd: null, ok: true, select: CAPTAIN });
        if (p.task) items.push({ label: say('menu.standDown'), cmd: { c: 'standDown', who } });
        items.push(...woundItems(s, plan, p));
        return items.length > 0 ? { menu: items } : null;
      }
      const name = `#p${p.note}`;
      items.push(...woundItems(s, plan, p));
      items.push({ label: sayIn(s, 'roster.give', { name }), cmd: null, ok: true, select: p.id });
      const why = talkRefused(s, p.id);
      items.push(why ? { label: sayIn(s, 'menu.talk', { name }), cmd: null, why } : { label: sayIn(s, 'menu.talk', { name }), cmd: { c: 'talk', who: p.id } });
      if (p.task) items.push({ label: sayIn(s, 'menu.standDownCrew', { name }), cmd: { c: 'standDown', who: p.id } });
      return { menu: items };
    }
    case 'fixture': {
      const f = fixture(plan, t.id)!;
      const items: MenuItem[] = [];
      for (const ch of stationChoices(s, plan, t.id)) {
        if (ch.act === 'man') {
          const label =
            f.kind === 'helm' ? say('menu.manHelm') : f.kind === 'board' ? say('menu.manEngine') : say('menu.man', { station: lower(say(`fixture.${f.kind}`)) });
          items.push({ label, cmd: { c: 'man', who, station: t.id }, ...(ch.why ? { why: ch.why } : {}) });
        } else if (ch.act === 'accounts') {
          items.push(ch.ok ? { label: say('menu.accounts', { n: unsorted(s) }), cmd: { c: 'accounts', who: CAPTAIN } } : { label: say('menu.accountsNone'), cmd: null, why: ch.why ?? '' });
        } else if (ch.act === 'tend') {
          const label = say('menu.tend', { minutes: Math.ceil(tendWork(s) / MINUTE) });
          items.unshift(ch.ok ? { label, cmd: { c: 'tend', who } } : { label, cmd: null, why: ch.why ?? '' });
        } else if (ch.act === 'read') {
          items.push({ label: say('menu.logbook'), cmd: { c: 'man', who, station: t.id }, open: 'logbook' });
          // The shipper's slip, put away in the desk's drawer, comes out there too (SPEC 18.6).
          if (s.first?.slip?.away) items.push({ label: say('menu.slip'), cmd: { c: 'man', who, station: t.id }, open: 'slip' });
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
      // The pay packets are made up at the mess table (SPEC 12.4, 18.6).
      if (f.kind === 'table' && s.people.some((p) => p.role === 'crew')) items.push({ label: say('menu.packets'), cmd: { c: 'man', who, station: t.id }, open: 'packets' });
      // The work a part offers (SPEC 8.6): each kind of fixing with its time and the check's chance (SPEC 11.2).
      if (f.component) items.push(...partItems(s, plan, f.component, f.id, s.people.find((p) => p.id === CAPTAIN)!, null));
      if (f.kind === 'bench') {
        const ch = stationChoices(s, plan, t.id).find((c) => c.act === 'make')!;
        items.unshift(ch.ok ? { label: say('menu.make'), cmd: { c: 'make', who } } : { label: say('menu.make'), cmd: null, why: ch.why ?? '' });
      }
      if (f.kind === 'suits') {
        const me = s.people.find((p) => p.id === CAPTAIN)!;
        items.push({ label: say(me.suit ? 'menu.suitOff' : 'menu.suitOn'), cmd: { c: 'suit', who, on: !me.suit } });
      }
      if ((f.kind === 'board' || f.kind === 'breakers') && s.flight) items.push(...ventItems(s, plan, who));
      if (f.kind === 'board' && s.flight) items.push(...overburnItems(s));
      if (f.kind === 'hatch' && !f.external && s.flight) items.push(...dumpItems(s, who));
      if (f.kind === 'tiedown' && s.ship.compartments.length) items.push(...stowItems(s, plan, who));
      const spot = stationSpot(plan, t.id);
      if (spot && canStand(plan, spot)) items.push({ label: say('menu.walk'), cmd: { c: 'walk', who, to: spot } });
      return items.length > 0 ? { menu: items } : null;
    }
  }
}
