// The hook's commands (SPEC 10.1, 11.1, 18.5) and the test gone wrong (SPEC 11.8), on the hand-built state. Each test
// that needs a particular deal builds its own. Time runs through `tickHook` alone, so the scientist's and the
// animals' own movement (other systems) doesn't enter these tests; "at a station" is set as the scientist sets it.

import { cloneRng, makeRng } from '@html-games/core';
import { describe, expect, it } from 'vitest';
import { BENCH, FORMS, mountsOf } from '../src/content/bench.ts';
import { CELL } from '../src/content/cells.ts';
import { HOOK } from '../src/content/hook.ts';
import { FLAW_IDS } from '../src/content/flaws.ts';
import { CORE_LOOKS, CORE_SMELLS, HUMS, MOD_LOOKS, MOD_SMELLS } from '../src/content/looks.ts';
import { MODIFIER_IDS, type ModifierId } from '../src/content/modifiers.ts';
import { PRINCIPLE_IDS, type PrincipleId } from '../src/content/principles.ts';
import { SIGN_IDS } from '../src/content/signs.ts';
import { TEXT } from '../src/content/text/index.ts';
import { boxOf } from '../src/sim/body.ts';
import { applyCommand, type Command } from '../src/sim/commands.ts';
import { rollSpread } from '../src/sim/hook/effect.ts';
import { tickHook } from '../src/sim/hook/index.ts';
import { sayLine } from '../src/sim/hook/notebook.ts';
import { deviceInHand } from '../src/sim/scientist.ts';
import type { GameState } from '../src/sim/state.ts';
import { hashState, step } from '../src/sim/step.ts';
import { feedKey } from '../src/sim/hook/notebook.ts';
import { heldCount } from '../src/sim/hook/pieces.ts';
import type { Build } from '../src/sim/hook/types.ts';
import { fixtureBy, kindAt } from '../src/sim/world.ts';
import { IDS, testState, handDeal, rayBuild } from './helpers.ts';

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
const mod = (s: GameState, m: ModifierId) => s.laws.mods.find((x) => x.modifier === m)!.look;

/** Stand the scientist at a station's use cell, working it. */
function standAt(s: GameState, fixture: number | null): void {
  s.scientist.at = fixture;
  const use = fixtureBy(s, fixture)?.use;
  if (use) {
    s.bodies[0]!.x = use.x * 1000 + 500;
    s.bodies[0]!.y = (use.y + 1) * 1000;
  }
}

function advance(s: GameState, ticks: number): void {
  for (let i = 0; i < ticks; i++) {
    tickHook(s);
    s.tick++;
  }
}

function send(s: GameState, cmd: Command): boolean {
  return applyCommand(s, cmd);
}

/** The next use rolls no spread; and the device's flaw never shows. */
function steady(s: GameState): void {
  for (let i = 0; ; i++) {
    const r = makeRng(`steady-${i}`, 'trials');
    if (rollSpread(cloneRng(r)) === 0) {
      s.rng.trials = r;
      break;
    }
  }
  for (const f of s.laws.flaws) f.odds = 1_000_000_000;
}

/** The fever's length for a build: so long for each piece, length of conduit, and thing. */
const feverOf = (b: Build) => (b.placed.length + b.laid.length + b.fitted.length) * BENCH.thingTicks;

/** Build the plainest ray of these kinds at the bench (`rayBuild`), through its fever. */
function build(s: GameState, coreKind: string, mods: string[] = [], tick: (n: number) => void = (n) => advance(s, n)): boolean {
  const b = rayBuild(s, coreKind, mods);
  if (!send(s, { c: 'build', build: b })) return false;
  tick(feverOf(b));
  return true;
}

/** Build a device at the bench and take it up. */
function buildDevice(s: GameState, coreKind: string, mods: string[] = []): number {
  standAt(s, F.workbench);
  expect(build(s, coreKind, mods)).toBe(true);
  const d = s.hook.devices.find((x) => x.where === 'bench')!;
  expect(send(s, { c: 'pickup', device: d.n })).toBe(true);
  for (const f of s.laws.flaws) f.odds = 1_000_000_000;
  return d.n;
}

/** Mount the device in hand, load a subject, set the dose, and run a trial to its end. */
function runTrial(s: GameState, body: number, dose: 1 | 2 | 3, mount = true): void {
  standAt(s, F.console);
  if (mount) {
    expect(send(s, { c: 'mount' })).toBe(true);
    advance(s, HOOK.mountTicks);
  }
  if (s.hook.chamber.subject !== body) {
    expect(send(s, { c: 'load', body })).toBe(true);
    advance(s, HOOK.loadTicks);
  }
  send(s, { c: 'dose', n: dose });
  steady(s);
  expect(send(s, { c: 'trial' })).toBe(true);
  advance(s, HOOK.trialTicks);
}

/** A refused command changes nothing. */
function refused(s: GameState, cmd: Command): void {
  const before = hashState(s);
  expect(send(s, cmd), JSON.stringify(cmd)).toBe(false);
  expect(hashState(s), JSON.stringify(cmd)).toBe(before);
}

describe('the workbench (SPEC 10.1, 7.3)', () => {
  it('refuses a build away from the bench, of pieces not held, that does not close, or with no parts', () => {
    const s = testState();
    deal(s, ['growth', 'heat', 'enrage'], ['amplify', 'damp']);
    const g = core(s, 'growth');
    const ok = rayBuild(s, g, [mod(s, 'amplify')]);
    const m = mountsOf('ray');
    const at = (side: string, x: number, y: number) => m.findIndex((q) => q.side === side && q.x === x && q.y === y);
    const but = (change: (b: Build) => void): Build => {
      const b: Build = JSON.parse(JSON.stringify(ok));
      change(b);
      return b;
    };
    standAt(s, null);
    refused(s, { c: 'build', build: ok });
    standAt(s, F.console);
    refused(s, { c: 'build', build: ok });
    standAt(s, F.workbench);
    refused(s, { c: 'build', build: 'a ray' as unknown as Build }); // not a build at all
    refused(s, { c: 'build', build: but((b) => (b.placed[1]!.piece = 999)) }); // no such piece
    refused(s, { c: 'build', build: but((b) => (b.placed[1]!.piece = b.placed[0]!.piece)) }); // the same piece twice
    refused(s, { c: 'build', build: but((b) => (b.placed[1]!.x = 0)) }); // two pieces in one cell
    refused(s, { c: 'build', build: but((b) => (b.placed[1]!.x = 7)) }); // outside the case
    refused(s, { c: 'build', build: but((b) => (b.fitted[2]!.mount = at('E', 6, 0))) }); // a grip on the front wall
    refused(s, { c: 'build', build: but((b) => (b.fitted = b.fitted.filter((f) => f.thing !== 'trigger'))) }); // no trigger
    refused(s, { c: 'build', build: but((b) => (b.fitted = b.fitted.filter((f) => f.thing !== 'grip'))) }); // a barrel and no grip
    refused(s, { c: 'build', build: but((b) => (b.fitted = b.fitted.filter((f) => f.thing !== 'pack'))) }); // nothing feeds the core
    refused(s, { c: 'build', build: but((b) => (b.laid = [])) }); // the charge reaches no end
    // Three cores: two more in the top row.
    const more = [core(s, 'heat'), core(s, 'enrage')].map((k, i) => ({ piece: s.hook.pieces.find((p) => p.kind === k)!.id, x: 2 + i, y: 0, r: 0 as const }));
    refused(s, { c: 'build', build: but((b) => b.placed.push(...more)) });
    // A piece already in a device is not in the stores.
    const used = s.hook.pieces.find((p) => p.id === ok.placed[0]!.piece)!;
    used.device = 9;
    refused(s, { c: 'build', build: ok });
    used.device = null;
    s.hook.parts = FORMS.ray.parts - 1;
    refused(s, { c: 'build', build: ok });
    s.hook.parts = FORMS.ray.parts;
    expect(send(s, { c: 'build', build: ok })).toBe(true);
  });

  it('takes the pieces and parts, runs the fever only while the scientist is there, and lays Device 1 on the bench with its build', () => {
    const s = testState();
    deal(s, ['growth', 'heat'], ['amplify', 'damp']);
    const g = core(s, 'growth');
    const a = mod(s, 'amplify');
    const b = rayBuild(s, g, [a]);
    const need = feverOf(b);
    expect(need).toBe(11 * BENCH.thingTicks);
    standAt(s, F.workbench);
    expect(send(s, { c: 'build', build: b })).toBe(true);
    expect(heldCount(s, g)).toBe(1);
    expect(heldCount(s, a)).toBe(1);
    expect(s.hook.pieces.filter((p) => p.device === 1).map((p) => p.id)).toEqual(b.placed.map((p) => p.piece));
    expect(s.hook.parts).toBe(HOOK.startParts - FORMS.ray.parts);
    refused(s, { c: 'build', build: rayBuild(s, g) }); // the bench is busy
    advance(s, 200);
    expect(s.hook.bench).toMatchObject({ job: 'fever', done: 200, need });
    standAt(s, null); // walked away: broken off
    advance(s, 500);
    expect(s.hook.bench).toMatchObject({ job: 'fever', done: 200 });
    expect(s.hook.devices).toEqual([]);
    standAt(s, F.workbench); // back: resumed, the work kept
    advance(s, need - 201);
    expect(s.hook.devices).toEqual([]);
    advance(s, 1);
    expect(s.hook.bench).toBeNull();
    const d = s.hook.devices[0]!;
    expect(d).toMatchObject({ n: 1, core: g, mods: [a], build: b, on: false, charges: HOOK.charges, where: 'bench', at: null, dial: 1 });
    // One end, the barrel on the front wall, carrying the one core's charge through the amplifier, fed galvanic current.
    expect(d.ends).toHaveLength(1);
    expect(d.ends[0]).toMatchObject({ mount: b.fitted[1]!.mount, thing: 'barrel' });
    expect(d.ends[0]!.charges).toMatchObject([{ piece: b.placed[0]!.piece, kind: g, mods: [a], by: null }]);
    expect(d.ends[0]!.charges[0]!.feeds.map((f) => f.energy)).toEqual(['galvanic']);
    // Broken off once: one flaw more (SPEC 10.8), of another kind.
    expect(s.laws.flaws).toHaveLength(2);
    for (const f of s.laws.flaws) {
      expect(['kickback', 'misfire', 'bang', 'echo', 'burnout', 'scald']).toContain(f.flaw);
      expect([4, 6, 10]).toContain(f.odds);
    }
    expect(s.laws.flaws[0]!.flaw).not.toBe(s.laws.flaws[1]!.flaw);
    // Its page names the core, the modifier, and the feed it takes, once each; the feed's page is open.
    const feed = feedKey(g, 'galvanic');
    expect(s.known.devices).toEqual([{ n: 1, parts: [g, a, feed], trials: [], flaws: [] }]);
    expect(s.known.kinds.some((k) => k.kind === feed && k.role === 'feed')).toBe(true);
  });

  it('holds any number of finished devices, takes up any into an empty hand, and sets the one in hand down', () => {
    const s = testState();
    deal(s, ['growth', 'heat', 'enrage'], ['amplify', 'damp']);
    standAt(s, F.workbench);
    build(s, core(s, 'growth'));
    // A build doesn't need the bench cleared.
    expect(build(s, core(s, 'heat'))).toBe(true);
    expect(s.hook.devices.map((d) => d.where)).toEqual(['bench', 'bench']);
    refused(s, { c: 'pickup', device: 3 }); // no such device
    refused(s, { c: 'putdown' }); // nothing in hand
    standAt(s, F.console);
    refused(s, { c: 'pickup', device: 2 }); // not at the bench
    standAt(s, F.workbench);
    expect(send(s, { c: 'pickup', device: 2 })).toBe(true);
    expect(s.scientist.hand).toEqual({ kind: 'device', n: 2 });
    refused(s, { c: 'pickup', device: 1 }); // the hand is full
    standAt(s, F.console);
    refused(s, { c: 'putdown' }); // not at the bench
    standAt(s, F.workbench);
    expect(send(s, { c: 'putdown' })).toBe(true);
    expect(s.scientist.hand).toBeNull();
    expect(s.hook.devices[1]!.where).toBe('bench');
    // Not while it is being recharged there.
    send(s, { c: 'pickup', device: 1 });
    s.hook.devices[0]!.charges = 2;
    expect(send(s, { c: 'recharge' })).toBe(true);
    refused(s, { c: 'putdown' });
  });

  it('swaps one device for another by real commands: down from the mount, set on the bench, the other taken up and mounted', () => {
    const s = testState();
    deal(s, ['growth', 'heat'], ['amplify', 'damp']);
    /** Walk to a station by a click, and use it on arrival, as the page does. */
    const go = (fixture: number) => {
      const f = fixtureBy(s, fixture)!;
      expect(send(s, { c: 'goto', x: f.use!.x, y: f.use!.y, use: fixture })).toBe(true);
      for (let i = 0; i < 400 && s.scientist.at !== fixture; i++) step(s);
      expect(s.scientist.at).toBe(fixture);
    };
    const steps = (n: number) => {
      for (let i = 0; i < n; i++) step(s);
    };
    go(F.workbench);
    build(s, core(s, 'growth'), [], steps);
    expect(send(s, { c: 'pickup', device: 1 })).toBe(true);
    go(F.console);
    expect(send(s, { c: 'mount' })).toBe(true);
    steps(HOOK.mountTicks);
    // A second device, built while the first is mounted.
    go(F.workbench);
    expect(build(s, core(s, 'heat'), [], steps)).toBe(true);
    expect(s.hook.devices.map((d) => [d.n, d.where])).toEqual([
      [1, 'mount'],
      [2, 'bench'],
    ]);
    // Take Device 1 down, set it on the bench, take Device 2 up, mount it.
    go(F.console);
    expect(send(s, { c: 'unmount' })).toBe(true);
    go(F.workbench);
    expect(send(s, { c: 'putdown' })).toBe(true);
    expect(send(s, { c: 'pickup', device: 2 })).toBe(true);
    go(F.console);
    expect(send(s, { c: 'mount' })).toBe(true);
    steps(HOOK.mountTicks);
    expect(s.hook.chamber.device).toBe(2);
    expect(s.scientist.hand).toBeNull();
    expect(s.hook.devices.map((d) => [d.n, d.where])).toEqual([
      [1, 'bench'],
      [2, 'mount'],
    ]);
  });

  it('numbers devices in order, never reusing a number', () => {
    const s = testState();
    deal(s, ['growth', 'heat', 'enrage'], ['amplify', 'damp']);
    const made: number[] = [];
    for (const p of ['growth', 'heat', 'enrage', 'growth'] as const) {
      made.push(buildDevice(s, core(s, p)));
      standAt(s, F.console);
      send(s, { c: 'mount' });
      advance(s, HOOK.mountTicks);
      // Out of the way: put it back in the hand and mark it broken, as a burnout would.
      send(s, { c: 'unmount' });
      s.hook.devices.find((d) => d.n === deviceInHand(s.scientist))!.where = 'broken';
      s.scientist.hand = null;
    }
    expect(made).toEqual([1, 2, 3, 4]);
    expect(s.hook.devices.map((d) => d.n)).toEqual([1, 2, 3, 4]);
  });

  it('spends charges equal to the dose, refuses a trial short of charges, and recharges in an hour at the bench', () => {
    const s = testState();
    deal(s, ['growth', 'heat'], ['amplify', 'damp']);
    buildDevice(s, core(s, 'heat'));
    standAt(s, F.workbench);
    refused(s, { c: 'recharge' }); // already full
    runTrial(s, IDS.rats[0]!, 3);
    expect(s.hook.devices[0]!.charges).toBe(3);
    runTrial(s, IDS.rats[0]!, 2, false);
    expect(s.hook.devices[0]!.charges).toBe(1);
    send(s, { c: 'dose', n: 3 });
    refused(s, { c: 'trial' });
    expect(send(s, { c: 'dose', n: 1 })).toBe(true);
    send(s, { c: 'release' });
    expect(send(s, { c: 'unmount' })).toBe(true);
    standAt(s, F.console);
    refused(s, { c: 'recharge' }); // not at the bench
    standAt(s, F.workbench);
    expect(send(s, { c: 'recharge' })).toBe(true);
    refused(s, { c: 'recharge' }); // already under way
    advance(s, HOOK.rechargeTicks - 1);
    expect(s.hook.devices[0]!.charges).toBe(1);
    advance(s, 1);
    expect(s.hook.devices[0]!.charges).toBe(HOOK.charges);
    expect(s.hook.bench).toBeNull();
    s.scientist.hand = null;
    s.hook.devices[0]!.where = 'broken';
    refused(s, { c: 'recharge' }); // nothing in hand
  });
});

describe('the console (SPEC 11.1)', () => {
  it('refuses each command away from the console, with nothing in hand, with no subject, or with the chamber busy', () => {
    const s = testState();
    deal(s, ['growth', 'heat'], ['amplify', 'damp']);
    buildDevice(s, core(s, 'growth'));
    const rat = IDS.rats[0]!;
    standAt(s, F.workbench);
    for (const cmd of [{ c: 'mount' }, { c: 'load', body: rat }, { c: 'dose', n: 2 }, { c: 'trial' }, { c: 'release' }, { c: 'unmount' }] as Command[]) refused(s, cmd);
    standAt(s, F.console);
    refused(s, { c: 'trial' }); // nothing mounted, nobody in
    refused(s, { c: 'unmount' });
    refused(s, { c: 'release' });
    refused(s, { c: 'dose', n: 1 }); // already 1
    refused(s, { c: 'load', body: IDS.scientist });
    refused(s, { c: 'load', body: 99 });
    expect(send(s, { c: 'mount' })).toBe(true);
    refused(s, { c: 'load', body: rat }); // busy mounting
    refused(s, { c: 'trial' });
    advance(s, HOOK.mountTicks);
    refused(s, { c: 'mount' }); // nothing in hand, and the mount is full
    refused(s, { c: 'trial' }); // no subject
    expect(send(s, { c: 'load', body: rat })).toBe(true);
    refused(s, { c: 'load', body: IDS.rats[1]! }); // one subject at a time
    advance(s, HOOK.loadTicks - 1);
    expect(s.bodies[rat]!.place).toBe('rack');
    advance(s, 1);
    expect(s.bodies[rat]!.place).toBe('chamber');
    expect(s.hook.chamber.subject).toBe(rat);
    refused(s, { c: 'load', body: IDS.boar });
    expect(send(s, { c: 'trial' })).toBe(true);
    refused(s, { c: 'dose', n: 2 }); // the dial is locked while it runs
    refused(s, { c: 'release' });
    refused(s, { c: 'unmount' });
    refused(s, { c: 'trial' });
    standAt(s, null);
    advance(s, 50); // walked away: the trial waits
    expect(s.hook.trials).toEqual([]);
    standAt(s, F.console);
    advance(s, HOOK.trialTicks);
    expect(s.hook.trials).toHaveLength(1);
    expect(send(s, { c: 'release' })).toBe(true);
    expect(s.bodies[rat]!.place).toBe('rack');
    expect(s.hook.chamber.subject).toBeNull();
    // A loose body, or one that no longer fits, can't be loaded.
    s.bodies[IDS.boar]!.place = 'loose';
    refused(s, { c: 'load', body: IDS.boar });
    s.bodies[IDS.boar]!.place = 'pen';
    s.bodies[IDS.boar]!.mass = 400_000;
    refused(s, { c: 'load', body: IDS.boar });
  });

  it('writes the trial line in the lab-report voice, and sends the subject back after four hours kept in', () => {
    const s = testState();
    deal(s, ['growth', 'heat'], ['amplify', 'damp']);
    buildDevice(s, core(s, 'growth'));
    const rat = IDS.rats[2]!;
    runTrial(s, rat, 2);
    expect(sayLine(s.known.lines[0]!)).toBe('Trial 1. Rat 3. Device 1, dose 2. Mass 300 g → 600 g; larger.');
    expect(s.known.devices[0]!.trials).toEqual([1]);
    advance(s, HOOK.keepTicks - 1);
    expect(s.hook.chamber.subject).toBe(rat);
    advance(s, 1);
    expect(s.hook.chamber.subject).toBeNull();
    expect(s.bodies[rat]!.place).toBe('rack');
    expect(sayLine(s.known.lines[1]!)).toBe('Rat 3 was returned to the rack. Four hours had passed.');
  });
});

describe('a test gone wrong (SPEC 11.8)', () => {
  function grownBoar(amplified: boolean) {
    const s = testState();
    deal(s, ['growth', 'heat'], ['amplify', 'damp']);
    buildDevice(s, core(s, 'growth'), amplified ? [mod(s, 'amplify')] : []);
    s.clock.speed = 4;
    s.tick = 3000;
    return s;
  }

  it('an amplified dose-3 growth takes the 100 kg boar to 350 kg and out through the weaker wall', () => {
    const s = grownBoar(true);
    expect(kindAt(s.world, 17, 10)).toBe(CELL.wall);
    runTrial(s, IDS.boar, 3);
    const boar = s.bodies[IDS.boar]!;
    expect(boar.mass).toBe(350_000);
    expect(boxOf('boar', boar.mass)).toMatchObject({ w: 4, h: 2 });
    expect(boar.place).toBe('loose');
    // The west wall (the door is in the east one) opened, its foot left as rubble.
    expect(kindAt(s.world, 17, 10)).toBe(CELL.air);
    expect(kindAt(s.world, 17, 11)).toBe(CELL.rubble);
    expect(kindAt(s.world, 21, 10)).toBe(CELL.air);
    expect(s.world.rev).toBe(2);
    // The viewing window stood in that wall: it went with it. The console stays, and every fixture left keeps its id.
    expect(fixtureBy(s, F.window)).toBeNull();
    expect(s.fixtures.map((f) => f.kind)).toEqual(['workbench', 'ratRack', 'console', 'door', 'scale', 'ladder', 'bed', 'cabinet']);
    expect(s.fixtures.map((f) => f.id)).toEqual([F.workbench, F.ratRack, F.console, F.door, F.scale, F.ladder, F.bed, F.cabinet]);
    expect(s.scientist.at).toBe(F.console);
    // A fixture past the gap is still named by its own id; the window's id names nothing.
    const bed = fixtureBy(s, F.bed)!;
    expect(bed.kind).toBe('bed');
    expect(send(s, { c: 'goto', x: bed.use!.x, y: bed.use!.y, use: F.window })).toBe(false);
    expect(send(s, { c: 'goto', x: bed.use!.x, y: bed.use!.y, use: F.bed })).toBe(true);
    // Outside the chamber, standing in the lab.
    expect(boar.x).toBeLessThan(17_000);
    expect(boar.y).toBe(12_000);
    expect(s.clock.speed).toBe(1);
    // It broke out on the trial's last tick, the one just stepped.
    expect(s.clock.alarmAt).toBe(s.tick - 1);
    expect(s.incidentAt).toBe(s.tick - 1);
    expect(s.hook.chamber.subject).toBeNull();
    const lines = s.known.lines.map(sayLine);
    expect(lines[0]).toBe('Trial 1. Subject 1 (boar). Device 1, dose 3. Mass 100 kg → 350 kg; larger.');
    expect(lines[1]).toBe(
      'Subject 1 (boar) exhibited sudden enlargement (est. 350%) and left through the west wall of the test chamber. The wall had been built to a lighter standard. Subject 1 (boar) is at large in the base. The chamber is open on one side.',
    );
  });

  it('one plain dose-3 growth stays in; a second on the same boar takes it out (lasting effects stack)', () => {
    const s = grownBoar(false);
    runTrial(s, IDS.boar, 3);
    const boar = s.bodies[IDS.boar]!;
    expect(boar.mass).toBe(250_000);
    expect(boxOf('boar', boar.mass)).toMatchObject({ w: 3, h: 2 });
    expect(boar.place).toBe('chamber');
    expect(s.incidentAt).toBe(0);
    runTrial(s, IDS.boar, 3, false);
    // Now over 100 kg, it reads one step less: 2 steps, 500 kg.
    expect(boar.mass).toBe(500_000);
    expect(boar.place).toBe('loose');
    expect(s.incidentAt).toBe(s.tick - 1);
    expect(kindAt(s.world, 17, 11)).toBe(CELL.rubble);
  });
});

describe("the hook's text (SPEC 19.4)", () => {
  it('names every look, hum, smell, principle, modifier, sign, and flaw', () => {
    const keys = [
      'hook.device',
      ...[...CORE_LOOKS, ...MOD_LOOKS].map((l) => `hook.look.${l.id}`),
      ...HUMS.map((h) => `hook.hum.${h}`),
      ...[...Object.values(CORE_SMELLS).flat(), ...MOD_SMELLS].map((m) => `hook.smell.${m}`),
      ...PRINCIPLE_IDS.flatMap((p) => [`hook.principle.${p}`, `hook.principle.${p}.effect`]),
      ...MODIFIER_IDS.flatMap((m) => [`hook.modifier.${m}`, `hook.modifier.${m}.effect`]),
      ...SIGN_IDS.map((x) => `hook.sign.${x}`),
      ...FLAW_IDS.map((f) => `hook.flaw.${f}`),
    ];
    expect(PRINCIPLE_IDS).toHaveLength(25);
    expect(MODIFIER_IDS).toHaveLength(9);
    for (const k of keys) expect(TEXT[k], k).toBeTruthy();
  });
});
