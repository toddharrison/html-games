// The deck grown and the bench (SPEC 10.1, 10.4, 10.8, 11.3, 7.3, 7.7): mend, wither, spark, and swap on a body and
// their signs; heat and freeze harming past a body's range; kickback and scald, and the extra flaw for a fever broken
// off or worked hurt or unrested; station work slowed when hurt; taking a device apart. On the hand-built state;
// time through `tickHook` alone.

import { cloneRng, makeRng } from '@html-games/core';
import { describe, expect, it } from 'vitest';
import { BENCH, FORMS } from '../src/content/bench.ts';
import { HOOK } from '../src/content/hook.ts';
import type { FlawId } from '../src/content/flaws.ts';
import { PRINCIPLES, type PrincipleId } from '../src/content/principles.ts';
import { TEXT } from '../src/content/text/index.ts';
import { TICKS_PER_DAY, tickClock } from '../src/sim/clock.ts';
import { applyCommand, type Command } from '../src/sim/commands.ts';
import { land, rollSpread } from '../src/sim/hook/effect.ts';
import { tickHook } from '../src/sim/hook/index.ts';
import { pageOf, sayLine } from '../src/sim/hook/notebook.ts';
import type { Landing } from '../src/sim/hook/types.ts';
import { heldCount } from '../src/sim/hook/pieces.ts';
import type { GameState } from '../src/sim/state.ts';
import { hashState } from '../src/sim/step.ts';
import { fixtureBy } from '../src/sim/world.ts';
import { IDS, LOWER, testState, madeDevice, handDeal, rayBuild } from './helpers.ts';

const F = IDS.fixture;

/**
 * `handDeal`, with the plain ray's one fed inlet (galvanic current) raising the reach: nothing these tests look at
 * shows it, so their numbers are the core's and its modifiers' own. What a feed does is tests/effect.test.ts's.
 */
const deal: typeof handDeal = (s, cores, mods) => {
  handDeal(s, cores, mods);
  for (const f of s.laws.feeds) if (f.energy === 'galvanic') f.raises = 'reach';
};

function advance(s: GameState, ticks: number): void {
  for (let i = 0; i < ticks; i++) {
    tickHook(s);
    s.tick++;
  }
}

function noSpread(s: GameState): void {
  for (let i = 0; ; i++) {
    const r = makeRng(`deck-${i}`, 'trials');
    if (rollSpread(cloneRng(r)) === 0) {
      s.rng.trials = r;
      return;
    }
  }
}

/** A ray of principle `p` in hand at this dial, with this flaw always showing (or never). */
function holding(s: GameState, p: PrincipleId, dial: 1 | 2 | 3, flaw: FlawId | null = null): void {
  deal(s, [p]);
  const kind = s.laws.cores[0]!.look;
  madeDevice(s, { n: 1, core: kind, mods: [], where: 'hand', at: null, dial })
  s.known.devices.push({ n: 1, parts: [kind], trials: [], flaws: [] });
  s.laws.flaws.push({ device: 1, flaw: flaw ?? 'misfire', odds: flaw ? 1 : 1_000_000_000 });
  s.scientist.hand = { kind: 'device', n: 1 };
}

/** The scientist at (5, LOWER) facing east, a rat loose in front at x. */
function scene(s: GameState, ratX = 7): void {
  const me = s.bodies[0]!;
  me.x = 5500;
  me.y = (LOWER + 1) * 1000;
  me.facing = 1;
  const rat = s.bodies[IDS.rats[0]!]!;
  rat.place = 'loose';
  rat.x = ratX * 1000 + 500;
  rat.y = (LOWER + 1) * 1000;
}

function fire(s: GameState, at?: 'self'): string {
  noSpread(s);
  const lines = s.known.lines.length;
  expect(applyCommand(s, at ? { c: 'fire', at } : { c: 'fire' })).toBe(true);
  advance(s, HOOK.fireTicks);
  return sayLine(s.known.lines[lines]!);
}

const landing = (body: number, principle: PrincipleId, steps: number): Landing => ({ at: 0, trial: 1, body, principle, steps, lasting: PRINCIPLES[principle].lasting, echo: false });

describe('the new principles on a body, and their signs (SPEC 10.4, 11.3)', () => {
  it('mend: harm − 15 a step; seen as wounds closed, with the body\'s state in words; nothing seen on one unhurt', () => {
    const s = testState();
    holding(s, 'mend', 2);
    scene(s);
    const rat = s.bodies[IDS.rats[0]!]!;
    expect(fire(s)).toBe('Trial 1. Rat 1. Device 1, dose 2, from the hand. No effect seen.');
    rat.harm = 40;
    expect(fire(s)).toBe('Trial 2. Rat 1. Device 1, dose 2, from the hand. Its wounds closed. It was unhurt.');
    expect(rat.harm).toBe(10);
    expect(pageOf(s.known, s.laws.cores[0]!.look)!.tallies).toContainEqual({ sign: 'healed', species: 'rat', n: 1 });
  });

  it('wither: harm + 15 a step; seen as wounds opened', () => {
    const s = testState();
    holding(s, 'wither', 2);
    scene(s);
    expect(fire(s)).toBe('Trial 1. Rat 1. Device 1, dose 2, from the hand. Wounds opened on it. It was hurt.');
    expect(s.bodies[IDS.rats[0]!]!.harm).toBe(30);
  });

  it('a faded wither gives its harm back when it passes', () => {
    const s = testState();
    const rat = s.bodies[IDS.rats[0]!]!;
    land(s, { ...landing(rat.id, 'wither', 2), lasting: false });
    expect(rat.harm).toBe(30);
    advance(s, 2 * HOOK.fadeStepTicks + 1);
    expect(rat.harm).toBe(0);
  });

  it('spark: 5 harm a step, always seen; on the scientist, what is in hand drops', () => {
    const s = testState();
    holding(s, 'spark', 3);
    scene(s);
    expect(fire(s)).toBe('Trial 1. Rat 1. Device 1, dose 3, from the hand. Sparks ran over it.');
    expect(s.bodies[IDS.rats[0]!]!.harm).toBe(15);
    expect(s.hook.effects).toEqual([]);
    expect(fire(s, 'self')).toBe('Trial 2. The applicant. Device 1, dose 3, from the hand. Sparks ran over it.');
    expect(s.bodies[0]!.harm).toBe(15);
    expect(s.scientist.hand).toBeNull();
    expect(s.hook.devices[0]).toMatchObject({ where: 'floor', at: { x: 5, y: LOWER } });
  });

  it('swap: the rat and the nearest mind, the scientist, change places; seen (wits 1 and 8); changed back when it passes', () => {
    const s = testState();
    holding(s, 'swap', 2);
    scene(s, 6);
    const rat = s.bodies[IDS.rats[0]!]!;
    const me = s.bodies[0]!;
    // Wits 2 or under: a step less. At dose 2 the rat takes one.
    expect(fire(s)).toBe('Trial 1. Rat 1. Device 1, dose 2, from the hand. The applicant and it seemed to have exchanged minds.');
    expect(s.scientist.body).toBe(rat.id);
    expect({ mind: rat.mind, wits: rat.wits, nerve: rat.nerve, temper: rat.temper }).toEqual({ mind: 0, wits: 8, nerve: 5, temper: 3 });
    expect({ mind: me.mind, wits: me.wits, nerve: me.nerve, temper: me.temper }).toEqual({ mind: rat.id, wits: 1, nerve: 2, temper: 2 });
    // Nothing else of either changed: no place, no position.
    expect(rat).toMatchObject({ place: 'loose', x: 6500, species: 'rat', mass: 300 });
    advance(s, PRINCIPLES.swap.stepTicks);
    expect(s.scientist.body).toBe(0);
    expect({ mind: me.mind, wits: me.wits, nerve: me.nerve, temper: me.temper }).toEqual({ mind: 0, wits: 8, nerve: 5, temper: 3 });
    expect({ mind: rat.mind, wits: rat.wits, nerve: rat.nerve, temper: rat.temper }).toEqual({ mind: rat.id, wits: 1, nerve: 2, temper: 2 });
  });

  it('swap between two minds alike in wits is not seen; with no other body within 3 cells nothing lands', () => {
    const s = testState();
    const [a, b] = [s.bodies[IDS.rats[0]!]!, s.bodies[IDS.rats[1]!]!];
    const seen = land(s, landing(a.id, 'swap', 1))!;
    expect(seen.other).toBe(b.id); // the rack's rats share a cell
    expect(seen.eye).toBe(false);
    a.place = 'loose';
    a.x = 30_500;
    expect(land(s, landing(a.id, 'swap', 1))).toBeNull();
  });

  it('a swap keeps an enraged temper with the body that was enraged', () => {
    const s = testState();
    const rat = s.bodies[IDS.rats[0]!]!;
    const me = s.bodies[0]!;
    me.x = 13_500;
    land(s, { ...landing(rat.id, 'enrage', 2), trial: 1 }); // 2 + 4
    expect(rat.temper).toBe(6);
    rat.place = 'loose';
    rat.x = 14_500;
    land(s, { ...landing(rat.id, 'swap', 1), trial: 2 });
    expect(rat.temper).toBe(3 + 4); // the scientist's own 3, and the enraging on the rat's body
    expect(me.temper).toBe(2);
  });
});

describe('heat and freeze harm at landing (SPEC 10.4)', () => {
  it('10 harm for each 10 °C past the body\'s range, once, as it lands', () => {
    const s = testState();
    const rat = s.bodies[IDS.rats[0]!]!;
    land(s, { ...landing(rat.id, 'heat', 1), trial: 1 }); // 47.5 °C: 7.5 past
    expect(rat.harm).toBe(0);
    land(s, { ...landing(rat.id, 'heat', 2), trial: 2 }); // 67.5 °C: 27.5 past
    expect(rat.harm).toBe(20);
    advance(s, 2 * PRINCIPLES.heat.stepTicks);
    expect(rat.harm).toBe(20);
    const boar = s.bodies[IDS.boar]!; // -5 to 35 °C, at 39 °C already 4 past
    land(s, { ...landing(boar.id, 'freeze', 6), trial: 3 }); // -21 °C: 16 past
    expect(boar.harm).toBe(10);
  });
});

describe('the new flaws (SPEC 10.8)', () => {
  it('kickback: the console\'s operator takes it too, at one step; a flaw on the device\'s page, never a sign', () => {
    const s = testState();
    deal(s, ['growth']);
    const kind = s.laws.cores[0]!.look;
    madeDevice(s, { n: 1, core: kind, mods: [], where: 'mount', at: null, dial: 1 })
    s.known.devices.push({ n: 1, parts: [kind], trials: [], flaws: [] });
    s.laws.flaws.push({ device: 1, flaw: 'kickback', odds: 1 });
    s.hook.chamber.device = 1;
    s.scientist.at = F.console;
    expect(applyCommand(s, { c: 'load', body: IDS.rats[0]! })).toBe(true);
    advance(s, HOOK.loadTicks);
    noSpread(s);
    expect(applyCommand(s, { c: 'trial' })).toBe(true);
    advance(s, HOOK.trialTicks);
    expect(sayLine(s.known.lines[0]!)).toBe('Trial 1. Rat 1. Device 1, dose 1. Mass 300 g → 450 g; larger. The applicant was struck too: larger.');
    expect(s.bodies[0]!.mass).toBe(105_000);
    expect(s.known.devices[0]!.flaws).toEqual([{ flaw: 'kickback', n: 1 }]);
    expect(pageOf(s.known, kind)!.tallies).toEqual([{ sign: 'larger', species: 'rat', n: 1 }]);
  });

  it('scald: 10 harm to the hand that holds it; none in the mount', () => {
    const s = testState();
    holding(s, 'haste', 1, 'scald');
    scene(s);
    expect(fire(s)).toBe('Trial 1. Rat 1. Device 1, dose 1, from the hand. No effect seen. The device grew hot as it fired and scalded the hand that held it.');
    expect(s.bodies[0]!.harm).toBe(HOOK.scaldHarm);
    expect(s.known.devices[0]!.flaws).toEqual([{ flaw: 'scald', n: 1 }]);
  });

  /** A build at the bench run to the end, the scientist as set; the flaws dealt to the device. */
  function built(prep: (s: GameState) => void): GameState {
    const s = testState();
    deal(s, ['growth']);
    s.scientist.at = F.workbench;
    prep(s);
    expect(applyCommand(s, { c: 'build', build: rayBuild(s, s.laws.cores[0]!.look) })).toBe(true);
    for (let i = 0; i < 4000 && s.hook.bench; i++) advance(s, 1);
    expect(s.hook.devices).toHaveLength(1);
    return s;
  }

  it('one flaw for a fever in one sitting, whole and rested; one more worked hurt; one more unrested', () => {
    expect(built(() => {}).laws.flaws).toHaveLength(1);
    expect(
      built((s) => {
        s.bodies[0]!.harm = 30;
      }).laws.flaws,
    ).toHaveLength(2);
    const t = built((s) => {
      s.clock.unrested = true;
    });
    expect(t.laws.flaws).toHaveLength(2);
    expect(t.laws.flaws[0]!.flaw).not.toBe(t.laws.flaws[1]!.flaw);
  });

  it('a day begun awake is unrested; one begun in bed is not', () => {
    const s = testState();
    s.tick = TICKS_PER_DAY - 1;
    tickClock(s);
    expect(s.clock.unrested).toBe(true);
    s.clock.asleep = true;
    tickClock(s);
    expect(s.clock.unrested).toBe(false);
    expect(s.clock.asleep).toBe(false);
  });
});

describe('station work and the scientist\'s state (SPEC 7.3)', () => {
  it('hurt, the fever takes half as long again; badly hurt, it goes no further', () => {
    const fever = (harm: number, ticks: number) => {
      const s = testState();
      deal(s, ['growth']);
      s.scientist.at = F.workbench;
      s.bodies[0]!.harm = harm;
      applyCommand(s, { c: 'build', build: rayBuild(s, s.laws.cores[0]!.look) });
      advance(s, ticks);
      return s.hook.bench?.done ?? 'done';
    };
    const need = 11 * BENCH.thingTicks; // a bare ray: a core, six lengths of conduit, a pack, a barrel, a grip, a trigger
    expect(fever(0, 300)).toBe(300);
    expect(fever(30, 300)).toBe(200);
    expect(fever(30, (need * 3) / 2 - 3)).toBe(need - 2);
    expect(fever(30, (need * 3) / 2)).toBe('done');
    expect(fever(60, 300)).toBe(0);
  });

  it('a trial at the console is slowed the same way', () => {
    const s = testState();
    deal(s, ['growth']);
    const kind = s.laws.cores[0]!.look;
    madeDevice(s, { n: 1, core: kind, mods: [], where: 'mount', at: null, dial: 1 })
    s.known.devices.push({ n: 1, parts: [kind], trials: [], flaws: [] });
    s.laws.flaws.push({ device: 1, flaw: 'misfire', odds: 1_000_000_000 });
    s.hook.chamber.device = 1;
    s.scientist.at = F.console;
    s.bodies[0]!.harm = 45;
    applyCommand(s, { c: 'load', body: IDS.rats[0]! });
    advance(s, HOOK.loadTicks);
    expect(s.hook.chamber.subject).toBeNull();
    advance(s, HOOK.loadTicks);
    expect(s.hook.chamber.subject).toBe(IDS.rats[0]);
  });
});

describe('taking a device apart (SPEC 10.1)', () => {
  it('an hour at the bench: the same pieces back in the stores, unchanged; its parts and flaws not', () => {
    const s = testState();
    deal(s, ['growth'], ['amplify']);
    const [g, a] = [s.laws.cores[0]!.look, s.laws.mods[0]!.look];
    s.scientist.at = F.workbench;
    const b = rayBuild(s, g, [a]);
    const pieces = JSON.parse(JSON.stringify(s.hook.pieces.filter((p) => b.placed.some((x) => x.piece === p.id))));
    applyCommand(s, { c: 'build', build: b });
    advance(s, 11 * BENCH.thingTicks);
    expect([heldCount(s, g), heldCount(s, a)]).toEqual([1, 1]);
    const parts = s.hook.parts;
    expect(parts).toBe(HOOK.startParts - FORMS.ray.parts);
    expect(applyCommand(s, { c: 'dismantle', device: 1 })).toBe(true);
    const before = hashState(s);
    expect(applyCommand(s, { c: 'pickup', device: 1 })).toBe(false); // being taken apart
    expect(applyCommand(s, { c: 'dismantle', device: 1 })).toBe(false);
    expect(hashState(s)).toBe(before);
    advance(s, HOOK.dismantleTicks - 1);
    expect(s.hook.devices[0]!.where).toBe('bench');
    advance(s, 1);
    expect(s.hook.devices[0]!.where).toBe('apart');
    expect([heldCount(s, g), heldCount(s, a)]).toEqual([2, 2]);
    // The same pieces: their ids, shapes, and fittings as they went in.
    expect(s.hook.pieces.filter((p) => b.placed.some((x) => x.piece === p.id))).toEqual(pieces);
    expect(s.hook.parts).toBe(parts);
    // Built again from the same pieces, it is a new device with a flaw of its own.
    expect(applyCommand(s, { c: 'build', build: b })).toBe(true);
    advance(s, 11 * BENCH.thingTicks);
    expect(s.hook.devices.map((d) => d.n)).toEqual([1, 2]);
    expect(s.laws.flaws.filter((f) => f.device === 2)).toHaveLength(1);
  });

  it('burnout ruins one piece, the first modifier placed, and gives the rest back to the stores', () => {
    const s = testState();
    deal(s, ['haste'], ['amplify', 'damp']);
    const [h, a, d] = [s.laws.cores[0]!.look, s.laws.mods[0]!.look, s.laws.mods[1]!.look];
    const dev = madeDevice(s, { n: 1, core: h, mods: [a, d], where: 'hand', at: null, dial: 1 });
    const pack = s.hook.sources[dev.build.fitted.find((f) => f.thing === 'pack')!.source! - 1]!;
    s.known.devices.push({ n: 1, parts: [h, a, d], trials: [], flaws: [] });
    s.laws.flaws.push({ device: 1, flaw: 'burnout', odds: 1 });
    s.scientist.hand = { kind: 'device', n: 1 };
    scene(s);
    expect(fire(s)).toBe(`Trial 1. Rat 1. Device 1, dose 1, from the hand. No effect seen. Device 1 burned out after use, ruining ${TEXT[`hook.look.${a}`]}. The rest went back to the cabinet.`);
    const [core, amp, damp] = dev.build.placed.map((p) => s.hook.pieces.find((x) => x.id === p.piece)!);
    expect(amp).toMatchObject({ ruined: true });
    expect(core).toMatchObject({ ruined: false, device: null });
    expect(damp).toMatchObject({ ruined: false, device: null });
    expect([heldCount(s, h), heldCount(s, a), heldCount(s, d)]).toEqual([2, 1, 2]);
    expect(s.hook.devices[0]!.where).toBe('broken');
    expect(s.scientist.hand).toBeNull();
    // Its battery pack back in the stores too, what it had left kept.
    expect(pack.device).toBeNull();
    expect(pack.level).toBeGreaterThan(0);
  });

  it('refused away from the bench, with the bench busy, or for a device not lying on it', () => {
    const s = testState();
    deal(s, ['growth']);
    madeDevice(s, { n: 1, core: s.laws.cores[0]!.look, mods: [], where: 'hand', at: null, dial: 1 })
    s.scientist.hand = { kind: 'device', n: 1 };
    const refused = (cmd: Command) => {
      const before = hashState(s);
      expect(applyCommand(s, cmd)).toBe(false);
      expect(hashState(s)).toBe(before);
    };
    s.scientist.at = F.workbench;
    refused({ c: 'dismantle', device: 1 }); // in hand
    refused({ c: 'dismantle', device: 2 });
    s.hook.devices[0]!.where = 'bench';
    s.scientist.hand = null;
    s.scientist.at = F.console;
    refused({ c: 'dismantle', device: 1 });
    s.scientist.at = F.workbench;
    s.hook.bench = { job: 'dismantle', device: 9, done: 0, need: 300 };
    refused({ c: 'dismantle', device: 1 });
    expect(fixtureBy(s, F.workbench)).not.toBeNull();
  });
});
