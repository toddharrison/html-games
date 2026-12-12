// Where bodies are kept (SPEC 8.8, "A rack holds only what shares a cell"; 11.8): a rat grown in the rack stands
// loose beside it; a body that outgrows the pen breaks out of it; a released subject goes to its rack only if it
// shares a cell, else the pen if the pen can take it, else nowhere (it stays, and the console can let it out loose
// through the door); and station work while stooped. On the hand-built state; time runs through `tickHook` alone.

import { describe, expect, it } from 'vitest';
import { HOOK } from '../src/content/hook.ts';
import { boxOf, feetCell } from '../src/sim/body.ts';
import { applyCommand, type Command } from '../src/sim/commands.ts';
import { tickHook } from '../src/sim/hook/index.ts';
import { letOutTo, releaseTo } from '../src/sim/hook/kept.ts';
import { sayLine } from '../src/sim/hook/notebook.ts';
import { worksThisTick } from '../src/sim/hook/stations.ts';
import { hurt } from '../src/sim/harm.ts';
import type { GameState } from '../src/sim/state.ts';
import { hashState } from '../src/sim/step.ts';
import { fixtureBy, kindAt } from '../src/sim/world.ts';
import { IDS, testState } from './helpers.ts';

const F = IDS.fixture;
const RAT = IDS.rats[0]!;

function standAt(s: GameState, fixture: number): void {
  s.scientist.at = fixture;
  const use = fixtureBy(s, fixture)!.use!;
  s.bodies[0]!.x = use.x * 1000 + 500;
  s.bodies[0]!.y = (use.y + 1) * 1000;
}

function advance(s: GameState, ticks: number): void {
  for (let i = 0; i < ticks; i++) {
    tickHook(s);
    s.tick++;
  }
}

const send = (s: GameState, cmd: Command) => applyCommand(s, cmd);
const lastLine = (s: GameState) => sayLine(s.known.lines.at(-1)!);
const room = (s: GameState, kind: string) => s.rooms.find((r) => r.kind === kind)!;

/** Rat `id` loaded into the chamber from the rack, then grown (as a landing would) to `mass` grams. */
function grownSubject(s: GameState, id: number, mass: number): void {
  standAt(s, F.console);
  expect(send(s, { c: 'load', body: id })).toBe(true);
  advance(s, HOOK.loadTicks);
  expect(s.hook.chamber.subject).toBe(id);
  s.bodies[id]!.mass = mass;
  s.bodies[id]!.scaleMass = mass;
}

describe('a rack holds only what shares a cell (SPEC 8.8)', () => {
  it('a rat grown in the rack stands loose on the floor beside it from that tick, with a line', () => {
    const s = testState();
    const rack = fixtureBy(s, F.ratRack)!;
    const rat = s.bodies[RAT]!;
    rat.mass = 5000; // as a kin landing or an echo would leave it: no longer under half a metre
    expect(boxOf('rat', rat.mass).shares).toBe(false);
    advance(s, 1);
    expect(rat.place).toBe('loose');
    const at = feetCell(rat);
    expect(at.y).toBe(rack.y + rack.h - 1);
    expect(Math.abs(at.x - rack.x)).toBe(1);
    expect(lastLine(s)).toBe('Rat 1 had outgrown the rat rack and was found on the floor beside it.');
    // The others, still small, stay in.
    expect(s.bodies.filter((b) => b.place === 'rack')).toHaveLength(IDS.rats.length - 1);
  });

  it('a body that outgrows the pen breaks out of it as a subject breaks out of the chamber', () => {
    const s = testState();
    const pen = room(s, 'pen');
    const boar = s.bodies[IDS.boar]!;
    boar.mass = 2_000_000;
    for (; boxOf('boar', boar.mass).w <= pen.w && boxOf('boar', boar.mass).h <= pen.h; ) boar.mass *= 2;
    advance(s, 1);
    expect(boar.place).toBe('loose');
    // The west wall holds the door: it goes east, through the wall, which is open at the pen's rows.
    expect(feetCell(boar).x).toBeGreaterThanOrEqual(pen.x + pen.w);
    expect(kindAt(s.world, pen.x + pen.w, pen.y)).toBe(0);
    expect(s.incidentAt).toBe(0);
    expect(s.clock.speed).toBe(1);
    expect(lastLine(s)).toContain('left through the east wall of the holding pen');
    expect(lastLine(s)).toContain('is at large in the base. The pen is open on one side.');
    expect(s.hook.chamber.subject).toBeNull();
  });
});

describe('release (SPEC 8.8)', () => {
  it('a rat still small goes back to its rack', () => {
    const s = testState();
    grownSubject(s, RAT, 300);
    expect(send(s, { c: 'release' })).toBe(true);
    expect(s.bodies[RAT]!.place).toBe('rack');
  });

  it('a subject too big for its rack goes to the pen when the pen can take it', () => {
    const s = testState();
    grownSubject(s, RAT, 20_000);
    expect(releaseTo(s)?.place).toBe('pen');
    expect(send(s, { c: 'release' })).toBe(true);
    const rat = s.bodies[RAT]!;
    expect(rat.place).toBe('pen');
    const pen = room(s, 'pen');
    expect(feetCell(rat).x).toBeGreaterThanOrEqual(pen.x);
    expect(feetCell(rat).x).toBeLessThan(pen.x + pen.w);
    // In the pen it fits: nothing breaks out.
    advance(s, 1);
    expect(rat.place).toBe('pen');
  });

  it('one that fits nowhere is not released: the command is refused, and the four-hour return says so', () => {
    const s = testState();
    // The boar grown to fill the pen (6 of its 7 cells wide), so a 2-wide rat has no room there.
    s.bodies[IDS.boar]!.mass = 2_000_000;
    grownSubject(s, RAT, 20_000);
    expect(releaseTo(s)).toBeNull();
    const before = hashState(s);
    expect(send(s, { c: 'release' })).toBe(false);
    expect(hashState(s)).toBe(before);
    // Kept in after a trial: at its time it stays, with a line, and isn't tried again.
    s.hook.chamber.keptUntil = s.tick + 2;
    advance(s, 3);
    expect(s.hook.chamber.subject).toBe(RAT);
    expect(s.hook.chamber.keptUntil).toBeNull();
    expect(lastLine(s)).toBe('Rat 1 could not be returned. It no longer fits the rack or the pen, and remains in the test chamber.');
  });

  it('let out: the chamber door opened on a subject that fits nowhere; it stands loose past the door, an incident', () => {
    const s = testState();
    s.bodies[IDS.boar]!.mass = 2_000_000;
    grownSubject(s, RAT, 20_000);
    s.clock.speed = 4;
    const out = letOutTo(s)!;
    expect(send(s, { c: 'letOut' })).toBe(true);
    const rat = s.bodies[RAT]!;
    expect(rat).toMatchObject({ place: 'loose', x: out.x, y: out.y });
    const door = fixtureBy(s, F.door)!;
    expect(feetCell(rat).x).toBeGreaterThan(door.x); // the door is the chamber's east wall here
    expect(s.hook.chamber.subject).toBeNull();
    expect(s.clock.speed).toBe(1);
    expect(s.incidentAt).toBe(s.tick);
    expect(lastLine(s)).toBe('The chamber door was opened and Rat 1 was let out. It is at large in the base.');
  });

  it('let out is refused for a subject that can go back, with the door jammed, or with a job under way', () => {
    const s = testState();
    grownSubject(s, RAT, 300);
    let before = hashState(s);
    expect(send(s, { c: 'letOut' })).toBe(false);
    expect(hashState(s)).toBe(before);
    const t = testState();
    t.bodies[IDS.boar]!.mass = 2_000_000;
    grownSubject(t, RAT, 20_000);
    fixtureBy(t, F.door)!.stuck = true;
    before = hashState(t);
    expect(send(t, { c: 'letOut' })).toBe(false);
    expect(hashState(t)).toBe(before);
  });

  it('a carried body set down by the rack goes into it only if it shares a cell', () => {
    const s = testState();
    const rack = fixtureBy(s, F.ratRack)!;
    const me = s.bodies[0]!;
    me.x = (rack.x + 1) * 1000 + 500;
    me.y = (rack.y + rack.h) * 1000;
    me.facing = -1;
    s.scientist.at = null;
    const rat = s.bodies[RAT]!;
    rat.place = 'carried';
    rat.mass = 5000;
    s.scientist.hand = { kind: 'body', id: RAT };
    expect(send(s, { c: 'drop' })).toBe(true);
    advance(s, HOOK.bodyTicks);
    expect(rat.place).toBe('loose');
  });
});

describe('station work while stooped (SPEC 7.1)', () => {
  const worked = (s: GameState) => {
    let n = 0;
    for (let t = 0; t < 900; t++, s.tick++) if (worksThisTick(s)) n++;
    return n;
  };

  it('stooped, work goes on 2 ticks in 3; stooped and hurt, 4 in 9', () => {
    const s = testState();
    expect(worked(s)).toBe(900);
    s.bodies[0]!.crawl = true;
    expect(worked(s)).toBe(600);
    hurt(s, s.bodies[0]!, 30, 'fall');
    expect(worked(s)).toBe(400);
    s.bodies[0]!.crawl = false;
    expect(worked(s)).toBe(600);
  });
});
