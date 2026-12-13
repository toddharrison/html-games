// The thing in hand (SPEC 7.4, 10.6, 11.6): picking up and setting down, swapping where it lies, the dial, firing
// the ray from the hand at a body, a cell, a door, or the scientist, the beam and its targets, a use from the hand
// as a trial by eye that counts toward ink, and a small body carried to the console. On the hand-built state; time
// runs through `tickHook` alone, so nothing walks or wanders unless a test moves it.

import { cloneRng, makeRng } from '@html-games/core';
import { describe, expect, it } from 'vitest';
import { OUTSIDE } from '../src/content/bench.ts';
import { HOOK } from '../src/content/hook.ts';
import type { PrincipleId } from '../src/content/principles.ts';
import { applyCommand, type Command } from '../src/sim/commands.ts';
import { land, rollSpread } from '../src/sim/hook/effect.ts';
import { tickHook } from '../src/sim/hook/index.ts';
import { pageOf, sayLine } from '../src/sim/hook/notebook.ts';
import type { GameState } from '../src/sim/state.ts';
import { hashState } from '../src/sim/step.ts';
import { fixtureBy } from '../src/sim/world.ts';
import { IDS, LOWER, testState, madeDevice, handDeal } from './helpers.ts';

const F = IDS.fixture;

/**
 * `handDeal`, with the plain ray's one fed inlet (galvanic current) raising the reach: nothing these tests look at
 * shows it, so their numbers are the core's and its modifiers' own. What a feed does is tests/effect.test.ts's.
 */
const deal: typeof handDeal = (s, cores, mods) => {
  handDeal(s, cores, mods);
  for (const f of s.laws.feeds) if (f.energy === 'galvanic') f.raises = 'reach';
};

const core = (s: GameState, p: PrincipleId) => s.laws.cores.find((c) => c.principle === p)!.look;

function advance(s: GameState, ticks: number): void {
  for (let i = 0; i < ticks; i++) {
    tickHook(s);
    s.tick++;
  }
}

/** The next use rolls this spread. */
function spreadNext(s: GameState, want = 0): void {
  for (let i = 0; ; i++) {
    const r = makeRng(`spread-${i}`, 'trials');
    if (rollSpread(cloneRng(r)) === want) {
      s.rng.trials = r;
      return;
    }
  }
}

/** Device n of this core (and modifiers) in the scientist's hand, its flaw never showing. */
function holding(s: GameState, coreKind: string, mods: string[] = []): number {
  const n = s.hook.devices.length + 1;
  madeDevice(s, { n, core: coreKind, mods, where: 'hand', at: null, dial: 1 })
  s.known.devices.push({ n, parts: [coreKind, ...mods], trials: [], flaws: [] });
  s.laws.flaws.push({ device: n, flaw: 'misfire', odds: 1_000_000_000 });
  s.scientist.hand = { kind: 'device', n };
  return n;
}

/** The battery pack feeding Device n (`rayBuild`'s one source). */
const packOf = (s: GameState, n: number) => s.hook.sources[s.hook.devices.find((d) => d.n === n)!.build.fitted.find((f) => f.thing === 'pack')!.source! - 1]!;

/** The scientist standing with feet in cell (x, row), facing `facing`. */
function stand(s: GameState, x: number, facing: -1 | 1 = 1, row = LOWER): void {
  const me = s.bodies[0]!;
  me.x = x * 1000 + 500;
  me.y = (row + 1) * 1000;
  me.facing = facing;
  s.scientist.at = null;
}

/** A body put loose on the floor with its feet in cell (x, row). */
function put(s: GameState, id: number, x: number, row = LOWER): void {
  const b = s.bodies[id]!;
  b.place = 'loose';
  b.x = x * 1000 + 500;
  b.y = (row + 1) * 1000;
}

function send(s: GameState, cmd: Command): boolean {
  return applyCommand(s, cmd);
}

/** A command of the hands, taken and waited out. */
function hand(s: GameState, cmd: Command): void {
  expect(send(s, cmd), JSON.stringify(cmd)).toBe(true);
  advance(s, s.hook.hand!.need);
  expect(s.hook.hand).toBeNull();
}

/** Fire, with this spread, and wait it out; the line it wrote. */
function fire(s: GameState, at?: { x: number; y: number } | 'self', spread = 0): string {
  spreadNext(s, spread);
  const lines = s.known.lines.length;
  hand(s, at === undefined ? { c: 'fire' } : { c: 'fire', at });
  return sayLine(s.known.lines[lines]!);
}

function refused(s: GameState, cmd: Command): void {
  const before = hashState(s);
  expect(send(s, cmd), JSON.stringify(cmd)).toBe(false);
  expect(hashState(s), JSON.stringify(cmd)).toBe(before);
}

describe('a device lying on the floor (SPEC 7.4)', () => {
  it('is set down at the feet in a second, taken up again, and swapped for another where it lies in two', () => {
    const s = testState();
    deal(s, ['growth', 'heat']);
    stand(s, 6);
    const a = holding(s, core(s, 'growth'));
    expect(send(s, { c: 'drop' })).toBe(true);
    refused(s, { c: 'drop' }); // the hands are busy
    advance(s, HOOK.handTicks - 1);
    expect(s.scientist.hand).toEqual({ kind: 'device', n: a });
    advance(s, 1);
    expect(s.scientist.hand).toBeNull();
    expect(s.hook.devices[0]).toMatchObject({ where: 'floor', at: { x: 6, y: LOWER } });
    // G at the feet takes it up again.
    hand(s, { c: 'take' });
    expect(s.hook.devices[0]).toMatchObject({ where: 'hand', at: null });
    // A second device lying in front; the first set down beside it. Swapped: the one in hand where the other lay.
    const b = holding(s, core(s, 'heat'));
    s.scientist.hand = { kind: 'device', n: a };
    s.hook.devices[1]!.where = 'floor';
    s.hook.devices[1]!.at = { x: 7, y: LOWER };
    expect(send(s, { c: 'exchange', device: b })).toBe(true);
    expect(s.hook.hand!.need).toBe(HOOK.exchangeTicks);
    advance(s, HOOK.exchangeTicks);
    expect(s.scientist.hand).toEqual({ kind: 'device', n: b });
    expect(s.hook.devices[0]).toMatchObject({ where: 'floor', at: { x: 7, y: LOWER } });
    // Out of reach (two cells off): refused.
    stand(s, 4);
    refused(s, { c: 'exchange', device: a });
    stand(s, 8, -1);
    expect(send(s, { c: 'exchange', device: a })).toBe(true);
  });

  it('a job of the hands is dropped, nothing done, if the scientist moves', () => {
    const s = testState();
    deal(s, ['growth']);
    stand(s, 6);
    holding(s, core(s, 'growth'));
    expect(send(s, { c: 'drop' })).toBe(true);
    advance(s, 5);
    s.bodies[0]!.x += 100;
    advance(s, HOOK.handTicks);
    expect(s.hook.hand).toBeNull();
    expect(s.hook.devices[0]!.where).toBe('hand');
  });

  it('the dial turns one on (R) or to a number, in a second', () => {
    const s = testState();
    deal(s, ['growth']);
    stand(s, 6);
    holding(s, core(s, 'growth'));
    hand(s, { c: 'dial' });
    expect(s.hook.devices[0]!.dial).toBe(2);
    hand(s, { c: 'dial', n: 1 });
    expect(s.hook.devices[0]!.dial).toBe(1);
    refused(s, { c: 'dial', n: 1 });
    hand(s, { c: 'dial', n: 3 });
    hand(s, { c: 'dial' });
    expect(s.hook.devices[0]!.dial).toBe(1);
  });
});

describe('firing from the hand (SPEC 7.4, 10.6)', () => {
  it('at the nearest body in front on the floor: a rat, by eye; the dial drawn from the pack, the beam kept, the sound made', () => {
    const s = testState();
    deal(s, ['growth']);
    stand(s, 5);
    const n = holding(s, core(s, 'growth'));
    put(s, IDS.rats[0]!, 8);
    put(s, IDS.rats[1]!, 11);
    expect(fire(s)).toBe('Trial 1. Rat 1. Device 1, dose 1, from the hand. It grew larger.');
    expect(s.bodies[IDS.rats[0]!]!.mass).toBe(450);
    expect(s.bodies[IDS.rats[1]!]!.mass).toBe(300);
    expect(packOf(s, n).level).toBe(OUTSIDE.pack.holds - 1);
    expect(s.hook.trials[0]).toMatchObject({ from: 'hand', subject: IDS.rats[0], species: 'rat', dose: 1, device: n });
    expect(s.hook.beam).toEqual({ device: n, from: { x: 5, y: LOWER - 1 }, to: { x: 8, y: LOWER }, tick: s.tick - 1 });
    expect(s.noises).toContainEqual({ kind: 'fire', x: 5500, y: LOWER * 1000, device: n, dose: 1 });
  });

  it('no scale outside the chamber: lighten is "no effect seen", never the scale\'s number', () => {
    const s = testState();
    deal(s, ['lighten']);
    stand(s, 5);
    holding(s, core(s, 'lighten'));
    put(s, IDS.rats[0]!, 7);
    expect(fire(s)).toBe('Trial 1. Rat 1. Device 1, dose 1, from the hand. No effect seen.');
    expect(pageOf(s.known, core(s, 'lighten'))!.tallies).toEqual([{ sign: null, species: 'rat', n: 1 }]);
  });

  it('the beam stops at the first body on its line, at rock, and 8 cells along; a cell may be pointed at as far as a use is seen', () => {
    const s = testState();
    // The fed inlet here holds a passing effect longer, which growth never shows: the reach is a ray's own 8.
    handDeal(s, ['growth']);
    for (const f of s.laws.feeds) if (f.energy === 'galvanic') f.raises = 'holds';
    stand(s, 5);
    holding(s, core(s, 'growth'));
    put(s, IDS.rats[0]!, 8);
    put(s, IDS.rats[1]!, 9);
    // Pointed at the farther rat: the nearer one on the line takes it (the line from the hand comes down to the
    // floor's row at the eighth column).
    expect(fire(s, { x: 9, y: LOWER })).toContain('Rat 1.');
    // Pointed 11 cells off, past the rats' heads: the beam goes toward it and stops where its reach ends, 8 along.
    expect(fire(s, { x: 16, y: LOWER - 1 })).toBe('Trial 2. Device 1, dose 1, from the hand, at the open air. Nothing was seen to change.');
    expect(s.hook.beam!.to).toEqual({ x: 13, y: LOWER - 1 });
    // 13 cells off: farther than a use is seen.
    refused(s, { c: 'fire', at: { x: 18, y: LOWER - 1 } });
    refused(s, { c: 'fire', at: { x: 5, y: LOWER - 1 } }); // the hand's own cell
    // Pointed past the level's west wall: the beam stops at the rock, which grows a cell back toward the hand.
    stand(s, 5, -1);
    expect(fire(s, { x: 0, y: LOWER - 1 })).toBe('Trial 3. Device 1, dose 1, from the hand, at the basalt. The basalt grew out into the open. Cells filled: 1.');
    expect(s.hook.beam!.to).toEqual({ x: 1, y: LOWER - 1 });
  });

  it('with no body in front, at the cell in front at head height', () => {
    const s = testState();
    deal(s, ['set']);
    stand(s, 5, -1);
    holding(s, core(s, 'set'));
    expect(fire(s)).toBe('Trial 1. Device 1, dose 1, from the hand, at the open air. The open air there set solid.');
    expect(s.hook.beam!.to).toEqual({ x: 4, y: LOWER - 1 });
    expect(s.hook.changed).toEqual([{ x: 4, y: LOWER - 1, tick: s.tick - 1 }]);
  });

  it('at a door jammed shut: it stops the beam, and takes the effect', () => {
    const s = testState();
    deal(s, ['wither']);
    stand(s, 24, -1);
    holding(s, core(s, 'wither'));
    fixtureBy(s, F.door)!.stuck = true;
    // Pointed into the chamber past the door: the jammed door takes it.
    expect(fire(s, { x: 19, y: LOWER - 1 })).toBe('Trial 1. Device 1, dose 1, from the hand, at the door. The door rotted and fell open.');
    expect(fixtureBy(s, F.door)!.stuck).toBeUndefined();
    expect(s.hook.beam!.to).toEqual({ x: 21, y: LOWER - 1 });
  });

  it('a click on the scientist turns it on themself: a person is a kind of subject', () => {
    const s = testState();
    deal(s, ['growth']);
    stand(s, 5);
    holding(s, core(s, 'growth'));
    expect(fire(s, 'self')).toBe('Trial 1. The applicant. Device 1, dose 1, from the hand. It grew larger.');
    expect(s.bodies[0]!.mass).toBe(105_000);
    expect(s.hook.trials[0]).toMatchObject({ subject: 0, species: 'human' });
    expect(pageOf(s.known, core(s, 'growth'))!.tallies).toEqual([{ sign: 'larger', species: 'human', n: 1 }]);
  });

  it('three sightings by eye on a rat and the scientist ink a bare core, by the notebook\'s rule', () => {
    const s = testState();
    deal(s, ['growth']);
    stand(s, 5);
    const g = core(s, 'growth');
    holding(s, g);
    put(s, IDS.rats[0]!, 7);
    fire(s);
    fire(s);
    expect(pageOf(s.known, g)!.ink).toBeNull(); // one kind of subject
    fire(s, 'self');
    expect(pageOf(s.known, g)!.ink).toMatchObject({ as: 'growth', sign: 'larger' });
    expect(pageOf(s.known, g)!.tallies).toEqual([
      { sign: 'larger', species: 'rat', n: 2 },
      { sign: 'larger', species: 'human', n: 1 },
    ]);
  });

  it('a use on a cell is a note, tallied on no page', () => {
    const s = testState();
    deal(s, ['shrink']);
    stand(s, 5, -1);
    holding(s, core(s, 'shrink'));
    expect(fire(s, { x: 1, y: LOWER - 1 }, 1)).toBe('Trial 1. Device 1, dose 1, from the hand, at the basalt. The basalt was taken away, leaving no spoil. Cells opened: 2.');
    expect(pageOf(s.known, core(s, 'shrink'))!.tallies).toEqual([]);
    expect(s.hook.trials[0]).toMatchObject({ subject: null, species: null, shots: [{ subject: null, lone: null }] });
  });

  it('what lands later is written if the scientist sees it, within 12 cells on a clear line', () => {
    for (const away of [false, true]) {
      const s = testState();
      deal(s, ['growth'], ['delay']);
      stand(s, 5);
      holding(s, core(s, 'growth'), [s.laws.mods[0]!.look]);
      put(s, IDS.rats[0]!, 7);
      expect(fire(s)).toBe('Trial 1. Rat 1. Device 1, dose 1, from the hand. No effect seen.');
      // Gone up the ladder to the upper level: the rat is out of sight behind the rock.
      if (away) stand(s, 10, 1, 4);
      advance(s, HOOK.delayTicks);
      expect(s.bodies[IDS.rats[0]!]!.mass).toBe(450);
      expect(s.known.lines.map(sayLine).slice(1)).toEqual(away ? [] : ['Trial 1, later. Rat 1. It grew larger.']);
    }
  });

  it('is refused with nothing in hand, with its pack empty, asleep, down, without hands, or once the run has ended', () => {
    const s = testState();
    deal(s, ['growth']);
    stand(s, 5);
    refused(s, { c: 'fire' });
    const n = holding(s, core(s, 'growth'));
    packOf(s, n).level = 0;
    refused(s, { c: 'fire' });
    packOf(s, n).level = 1;
    s.clock.asleep = true;
    refused(s, { c: 'fire' });
    s.clock.asleep = false;
    s.bodies[0]!.harm = 90;
    refused(s, { c: 'fire' });
    refused(s, { c: 'dial' });
    s.bodies[0]!.harm = 0;
    s.ending = { kind: 'killed', tick: 0 };
    refused(s, { c: 'fire' });
    refused(s, { c: 'goto', x: 3, y: LOWER });
    s.ending = null;
    // Driving a rat (swapped): no hands.
    s.scientist.body = IDS.rats[0]!;
    refused(s, { c: 'fire' });
    refused(s, { c: 'drop' });
    refused(s, { c: 'take' });
    s.scientist.body = 0;
    expect(send(s, { c: 'fire' })).toBe(true);
  });
});

describe('a body in hand (SPEC 7.4)', () => {
  it('a rat taken from the rack in five seconds, carried, loaded at the console from the hand, and released to the rack', () => {
    const s = testState();
    deal(s, ['growth']);
    const rat = s.bodies[IDS.rats[2]!]!;
    stand(s, 12);
    refused(s, { c: 'take', body: IDS.boar }); // far too heavy, and out of reach
    expect(send(s, { c: 'take', body: rat.id })).toBe(true);
    advance(s, HOOK.bodyTicks - 1);
    expect(rat.place).toBe('rack');
    advance(s, 1);
    expect(rat.place).toBe('carried');
    expect(s.scientist.hand).toEqual({ kind: 'body', id: rat.id });
    // Carried at the hand as the scientist goes.
    s.bodies[0]!.x = 16_500;
    advance(s, 1);
    expect(rat).toMatchObject({ x: 16_500, y: LOWER * 1000 });
    refused(s, { c: 'take', body: IDS.rats[3]! }); // one thing in hand
    s.scientist.at = F.console;
    expect(send(s, { c: 'load', body: rat.id })).toBe(true);
    advance(s, HOOK.loadTicks);
    expect(rat.place).toBe('chamber');
    expect(s.hook.chamber.subject).toBe(rat.id);
    expect(s.scientist.hand).toBeNull();
    expect(send(s, { c: 'release' })).toBe(true);
    expect(rat).toMatchObject({ place: 'rack', x: 13_500, y: (LOWER + 1) * 1000 });
  });

  it('set down in the rack in reach, else loose on the floor', () => {
    const s = testState();
    deal(s, ['growth']);
    const rat = s.bodies[IDS.rats[0]!]!;
    stand(s, 12);
    hand(s, { c: 'take', body: rat.id });
    stand(s, 6);
    hand(s, { c: 'drop' });
    expect(rat).toMatchObject({ place: 'loose', x: 6500, y: (LOWER + 1) * 1000 });
    // Loose and awake: not taken up.
    refused(s, { c: 'take', body: rat.id });
    rat.asleep = true;
    hand(s, { c: 'take' });
    rat.asleep = false;
    stand(s, 14, -1);
    hand(s, { c: 'drop' });
    expect(rat).toMatchObject({ place: 'rack', x: 13_500 });
  });

  it('a loose escapee shrunk to 10 kg or less, asleep or held fast, is picked up and brought back to the console', () => {
    const s = testState();
    deal(s, ['growth']);
    const boar = s.bodies[IDS.boar]!;
    put(s, boar.id, 8);
    stand(s, 7);
    const shrink = (steps: number) => land(s, { at: 0, trial: 1, body: boar.id, principle: 'shrink', steps, lasting: true, echo: false });
    shrink(6);
    refused(s, { c: 'take', body: boar.id }); // 25 kg
    shrink(6);
    expect(boar.mass).toBe(6250);
    refused(s, { c: 'take', body: boar.id }); // awake, and loose
    land(s, { at: 0, trial: 1, body: boar.id, principle: 'set', steps: 3, lasting: false, echo: false });
    expect(boar.heldFast).toBe(true);
    hand(s, { c: 'take', body: boar.id });
    expect(boar.place).toBe('carried');
    stand(s, 16);
    s.scientist.at = F.console;
    expect(send(s, { c: 'load', body: boar.id })).toBe(true);
    advance(s, HOOK.loadTicks);
    expect(s.hook.chamber.subject).toBe(boar.id);
    // It doesn't share a cell: it goes back to the pen.
    expect(s.hook.chamber.home!.place).toBe('pen');
  });
});
