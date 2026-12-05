// Tasks and stations (SPEC 9.2, 9.3, 18.3): one task at a time, work rate by skill, manning a station,
// work on a repair kept when dropped, the station menu, and hover text for everything.

import { describe, expect, it } from 'vitest';
import { FAULT } from '../src/content/tuning.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { fixture, workSpot } from '../src/sim/deck.ts';
import { getPlan } from '../src/sim/plans.ts';
import { manned, route } from '../src/sim/flight.ts';
import { nameAt } from '../src/sim/sector/tell.ts';
import { CAPTAIN, newGame } from '../src/sim/newGame.ts';
import { band, part, points } from '../src/sim/ship.ts';
import type { GameState, Node } from '../src/sim/state.ts';
import { step } from '../src/sim/step.ts';
import { destinations, rateTenths, stationSpot } from '../src/sim/tasks.ts';
import { clickFor, hoverText, targetAt } from '../src/ui/targets.ts';

const plan = getPlan('dray');

function steps(s: GameState, n: number): GameState {
  for (let i = 0; i < n; i++) step(s);
  return s;
}

function withFault(seed: string): GameState {
  const s = newGame(seed);
  s.ship.docked = null;
  s.flight = { from: 0, to: 1, done: 0, need: 1e12, faultAt: -1, burn: 'cruise', stage: 'way', stageLeft: 0, left: 0, deadhead: true, hove: false, overburn: false };
  part(s, 'drive').fault = { kind: 'coolantLine', fixture: 'drive', at: -1, age: 0, done: 0, need: FAULT.repairDs * 10, shut: false, back: false };
  s.alerts.push({ id: 1, kind: 'fault', component: 'drive', room: -1 });
  return s;
}

describe('tasks', () => {
  it('work at 0.6x at skill 0 up to 1.6x at skill 5', () => {
    expect([0, 1, 2, 3, 4, 5].map(rateTenths)).toEqual([6, 8, 10, 12, 14, 16]);
  });

  it('manning a station: walk there, then stand at it with no end', () => {
    const s = newGame('man');
    expect(applyCommand(s, { c: 'man', who: CAPTAIN, station: 'helm' })).toBe(true);
    expect(manned(s, 'helm')).toBe(false);
    steps(s, 400);
    expect(manned(s, 'helm')).toBe(true);
    expect(s.people[0]!.at).toEqual(stationSpot(plan, 'helm'));
    steps(s, 4000);
    expect(manned(s, 'helm')).toBe(true);
  });

  it('one at a time: a new task drops the old', () => {
    const s = newGame('one');
    applyCommand(s, { c: 'man', who: CAPTAIN, station: 'helm' });
    steps(s, 400);
    applyCommand(s, { c: 'man', who: CAPTAIN, station: 'engine' });
    expect(manned(s, 'helm')).toBe(false);
    steps(s, 800);
    expect(manned(s, 'engine')).toBe(true);
    applyCommand(s, { c: 'standDown', who: CAPTAIN });
    expect(s.people[0]!.task).toBeNull();
  });

  it('repair work done stays on the fault when the task is dropped', () => {
    const s = withFault('keep');
    applyCommand(s, { c: 'repair', who: CAPTAIN, component: 'drive' });
    // By the racks for the spare first (SPEC 8.6), then some of the work.
    for (let i = 0; i < 5000 && part(s, 'drive').fault!.done === 0; i++) step(s);
    steps(s, 100);
    const f = part(s, 'drive').fault!;
    expect(f.done).toBeGreaterThan(0);
    expect(f.done).toBeLessThan(f.need);
    const done = f.done;
    applyCommand(s, { c: 'walk', who: CAPTAIN, to: { deck: 1, x: 8, y: 16 } });
    steps(s, 100);
    expect(part(s, 'drive').fault!.done).toBe(done);
    applyCommand(s, { c: 'repair', who: CAPTAIN, component: 'drive' });
    steps(s, 2000);
    expect(part(s, 'drive').fault).toBeNull();
  });

  it('a repair takes its work at the captain rate (skill 2: 1.0x), uses a spare, and leaves a patch', () => {
    const s = withFault('rate');
    s.people[0]!.skills.mechanics = 2;
    const ws = workSpot(plan, 'drive')!;
    const w = { deck: ws.deck, x: ws.x, y: ws.y };
    s.people[0]!.at = w;
    // The spare already in hand, so the work starts where she stands (SPEC 8.6).
    s.people[0]!.carry = 'used';
    applyCommand(s, { c: 'repair', who: CAPTAIN, component: 'drive' });
    steps(s, FAULT.repairDs - 1);
    expect(part(s, 'drive').fault).not.toBeNull();
    steps(s, 1);
    expect(part(s, 'drive').fault).toBeNull();
    expect(s.ship.spares.used).toBe(1);
    expect(part(s, 'drive').patches).toBe(1);
    expect(s.alerts).toEqual([]);
  });

  it('refuses a repair with nothing to repair or no spares', () => {
    const s = newGame('refuse');
    expect(applyCommand(s, { c: 'repair', who: CAPTAIN, component: 'drive' })).toBe(false);
    const t = withFault('refuse2');
    t.ship.spares = { new: 0, used: 0, salvaged: 0 };
    expect(applyCommand(t, { c: 'repair', who: CAPTAIN, component: 'drive' })).toBe(false);
    expect(applyCommand(t, { c: 'repair', who: CAPTAIN, component: 'hull' })).toBe(false);
  });
});

describe('the station menu and hover text (SPEC 18.3)', () => {
  const s = newGame('menu');

  it('the helm offers the helm, casting off, plotting a course, maintaining it, and walking there', () => {
    const t = targetAt(s, plan, stationSpot(plan, 'helm')!)!;
    expect(t.kind).toBe('fixture');
    const what = clickFor(s, plan, t) as { menu: { label: string; cmd: unknown }[] };
    const ports = destinations(s).map((to) => `Cast off for ${nameAt(s.sector, `#l${to}`)}, ${route(s, s.ship.docked!, to)!.hours} hours out`);
    expect(ports.length).toBeGreaterThan(0);
    expect(what.menu.map((m) => m.label)).toEqual(['Take the helm', ...ports, 'Plot a course on the chart', 'Maintain it for 4 hours', 'Walk here']);
  });

  it('casting off is refused under way, with the reason', () => {
    const f = newGame('underway');
    f.ship.docked = null;
    f.flight = { from: 0, to: 1, done: 0, need: 100, faultAt: -1, burn: 'cruise', stage: 'way', stageLeft: 0, left: 0, deadhead: true, hove: false, overburn: false };
    const what = clickFor(f, plan, targetAt(f, plan, stationSpot(plan, 'helm')!)!) as { menu: { cmd: unknown; why?: string }[] };
    expect(what.menu.find((m) => m.cmd === null && m.why === 'why.notDocked')).toBeDefined();
    // Under way the burn can be changed, but only by whoever has the helm (SPEC 10.2).
    expect(what.menu.filter((m) => m.why === 'why.notAtHelm').length).toBe(2);
  });

  it('every station and component has a menu, and every tile a hover line with its slots filled', () => {
    const lines: string[] = [];
    for (let i = 0; i < plan.tiles.length; i++) {
      const deck = Math.floor(i / (plan.w * plan.h));
      const r = i - deck * plan.w * plan.h;
      const n: Node = { deck, x: r % plan.w, y: Math.floor(r / plan.w) };
      const t = targetAt(s, plan, n);
      if (!t) continue;
      lines.push(hoverText(s, plan, t));
      const what = clickFor(s, plan, t);
      if (t.kind === 'fixture' && fixture(plan, t.id)!.use.length > 0 && !fixture(plan, t.id)!.external) expect(what && 'menu' in what, `${t.kind} ${n.x},${n.y}`).toBe(true);
      if (what && 'menu' in what) for (const m of what.menu) lines.push(m.label);
    }
    for (const l of lines) {
      expect(l, l).not.toMatch(/[{}]|^\w+\.\w+$|@/);
    }
  });

  it('shows exact condition only with the engine console manned', () => {
    const t = newGame('exact');
    const f = fixture(plan, 'drive')!;
    const drive = { kind: 'fixture' as const, id: 'drive', at: { deck: f.deck, x: f.x, y: f.y } };
    const d = part(t, 'drive');
    expect(hoverText(t, plan, drive)).toBe(`The drive. Drive: ${band(d.condition)}. Click for what you can do here.`);
    applyCommand(t, { c: 'man', who: CAPTAIN, station: 'engine' });
    steps(t, 900);
    expect(hoverText(t, plan, drive)).toBe(`The drive. Drive: ${band(d.condition)}, ${points(d.condition)} of ${points(d.ceiling)}. Click for what you can do here.`);
  });
});
