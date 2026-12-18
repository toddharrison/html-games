// The one rule, wounds, and endings (M0 item 11, SPEC 10.2, 10.5, 4.3): the anchors of a blow measured over many
// rolls; fighting by seeing; where blows land; the pale and a blow's own power; the creatures' places; an arm wound
// dropping the light; down, out cold, and down but awake; binding and coming round; death and its cause; a fall's
// fear; the hireling's strike, binding, crawl, and leaving with their refusals; the four endings; replay.

import { describe, expect, it } from 'vitest';
import { BODY, COST, FEAR, GRADE, type Place } from '../src/content/body.ts';
import { CREATURES } from '../src/content/creatures.ts';
import { BIND, FIGHT } from '../src/content/fight.ts';
import { SEE } from '../src/content/light.ts';
import { MEMBERS } from '../src/content/party.ts';
import { TEXT } from '../src/content/text/index.ts';
import { type Body, canWalk, hurt, type Item, slowness } from '../src/sim/body.ts';
import { applyCommand, canAct, canStir, type Command, hirelingBusy, refusal } from '../src/sim/commands.ts';
import { addCreature, creatureOf, seenCreatures } from '../src/sim/creatures.ts';
import { walkable } from '../src/sim/deep/level.ts';
import { bind, bindTarget, type Blow, canStrike, stabTarget, strike } from '../src/sim/fight.ts';
import { hirelingBody } from '../src/sim/hireling.ts';
import { fieldOf, seeingFrom } from '../src/sim/light.ts';
import { newGame } from '../src/sim/newGame.ts';
import type { Event, GameState, Recorded } from '../src/sim/state.ts';
import { hashState, run, step } from '../src/sim/step.ts';

const ALDITH = 1;
const BRAM = 2;
const IVAINE = 3;
/** Rolls a measure is taken over. */
const N = 4000;

function moveTo(b: Body, x: number, y: number): void {
  b.x = b.px = x;
  b.y = b.py = y;
}

/**
 * A game for a fight set by hand: no creatures placed, the hireling a middling townsperson with no skills, the three
 * at their callings' attributes where they stood at the mouth. The gallery (rows 22 and 23, x 8 to 22) is past the
 * daylight: dark but for the hireling's torch.
 */
function arena(): { s: GameState; h: Body; torch: Item } {
  const s = newGame({ seed: 'fight', creatures: false });
  const h = hirelingBody(s);
  h.attrs = { strength: 4, endurance: 4, agility: 4, wits: 4, nerve: 5 };
  for (const k of Object.keys(s.hireling.skills) as (keyof typeof s.hireling.skills)[]) s.hireling.skills[k] = 0;
  for (const m of s.party.members) s.bodies[m.body]!.attrs = { ...MEMBERS[m.who].attrs };
  for (let x = 6; x <= 22; x++) for (const y of [22, 23]) expect(walkable(s.level, y * s.level.w + x), `gallery at ${x},${y}`).toBe(true);
  return { s, h, torch: s.items[0]! };
}

/** Take the party out of play, for a test that passes turns: dead but those named, who stay where they are put (home: no march, no orders). */
function partyAside(s: GameState, ...but: number[]): void {
  for (const m of s.party.members) if (!but.includes(m.body)) s.bodies[m.body]!.dead = true;
  s.party.stage = 'home';
}

/** Set the torch down, burning, at a tile; or put it out. */
function torchAt(torch: Item, x: number, y: number): void {
  torch.at = { on: 'floor', x, y };
}

/** The knife into the hireling's right hand. */
function knife(s: GameState): Item {
  const it = s.items.find((i) => i.kind === 'knife')!;
  it.at = { on: 'hand', body: 0, hand: 1 };
  return it;
}

interface Tally {
  landed: number;
  grades: number[];
  places: Record<string, number>;
  turned: number;
}

/** Strike `n` times from the same state (every body and item put back as it was each time; the rolls go on), and count. */
function tally(s: GameState, a: number, t: number, blow?: Blow, n = N, field = fieldOf(s)): Tally {
  const keep = structuredClone({ bodies: s.bodies, items: s.items });
  // Put back in place, so a test's own references to a body or an item stay good.
  const restore = () => {
    for (const [i, b] of s.bodies.entries()) Object.assign(b, structuredClone(keep.bodies[i]));
    for (const [i, it] of s.items.entries()) Object.assign(it, structuredClone(keep.items[i]));
    s.events = [];
  };
  const out: Tally = { landed: 0, grades: [0, 0, 0, 0], places: {}, turned: 0 };
  for (let i = 0; i < n; i++) {
    restore();
    const hit = strike(s, field, s.bodies[a]!, s.bodies[t]!, blow);
    if (s.events.some((e) => e.kind === 'missed' && e.turned)) out.turned++;
    if (!hit) continue;
    out.landed++;
    out.grades[hit.grade]!++;
    out.places[hit.place] = (out.places[hit.place] ?? 0) + 1;
  }
  restore();
  return out;
}

/** Percent, to one place. */
const pct = (a: number, of: number) => Math.round((a * 1000) / Math.max(1, of)) / 10;

function expectNear(got: number, want: number, by = 4): void {
  expect(got).toBeGreaterThanOrEqual(want - by);
  expect(got).toBeLessThanOrEqual(want + by);
}

const eventsOf = <K extends Event['kind']>(s: GameState, kind: K) => s.events.filter((e): e is Extract<Event, { kind: K }> => e.kind === kind);

describe('the one rule: the anchors, over many rolls (SPEC 10.5)', () => {
  it('Aldith in good light lands most of her blows on a tapper, and downs it in two or three exchanges', { timeout: 20000 }, () => {
    const { s, torch } = arena();
    moveTo(s.bodies[ALDITH]!, 12, 22);
    const t = addCreature(s, 'tapper', 13, 22).id;
    torchAt(torch, 11, 22);
    const field = fieldOf(s);
    expect(seeingFrom(s, field, 12, 22, 1, 0)).toBe('well');
    const r = tally(s, ALDITH, t);
    expectNear(pct(r.landed, N), 75);
    // Mostly a wound or worse when it lands.
    expect(pct(r.grades[GRADE.wound]! + r.grades[GRADE.grave]!, r.landed)).toBeGreaterThan(75);
    // Whole exchanges, a fresh tapper each time: blows until it is down.
    const keep = structuredClone(s.bodies[t]!);
    const blows: number[] = [];
    for (let i = 0; i < 1500; i++) {
      Object.assign(s.bodies[t]!, structuredClone(keep));
      s.events = [];
      let n = 0;
      while (!s.bodies[t]!.down && n < 40) {
        strike(s, field, s.bodies[ALDITH]!, s.bodies[t]!);
        n++;
      }
      blows.push(n);
    }
    blows.sort((a, b) => a - b);
    expect(blows[Math.floor(blows.length / 2)]).toBeLessThanOrEqual(3);
    expect(blows[Math.floor(blows.length / 2)]).toBeGreaterThanOrEqual(2);
    expect(pct(blows.filter((n) => n <= 3).length, blows.length)).toBeGreaterThan(65);
  });

  it('a tapper lands about half its blows on a body without armour, a wound more often than a graze', () => {
    const { s, h, torch } = arena();
    moveTo(h, 12, 22);
    const t = addCreature(s, 'tapper', 13, 22).id;
    torch.lit = false;
    expect(fieldOf(s).total[22 * s.level.w + 12]!).toBeLessThan(SEE);
    const r = tally(s, t, 0);
    expectNear(pct(r.landed, N), 55);
    expect(r.grades[GRADE.wound]! + r.grades[GRADE.grave]!).toBeGreaterThan(r.grades[GRADE.graze]! * 1.5);
    expect(r.grades[GRADE.grave]!).toBeGreaterThan(0);
  });

  it('on Bram behind his shield it seldom does more than graze', () => {
    const { s, torch } = arena();
    moveTo(s.bodies[BRAM]!, 12, 22);
    const t = addCreature(s, 'tapper', 13, 22).id;
    torch.lit = false;
    const r = tally(s, t, BRAM);
    expect(r.landed).toBeGreaterThan(N / 3);
    expect(pct(r.grades[GRADE.wound]! + r.grades[GRADE.grave]!, r.landed)).toBeLessThan(20);
    // Without the shield arm, his armour alone: a wound is no longer rare.
    hurt(s, s.bodies[BRAM]!, 'leftArm', GRADE.wound);
    s.bodies[BRAM]!.down = false;
    const bare = tally(s, t, BRAM);
    expect(pct(bare.grades[GRADE.wound]! + bare.grades[GRADE.grave]!, bare.landed)).toBeGreaterThan(35);
  });

  it("the hireling's knife seldom lands on a tapper that faces them, and usually on one busy with someone else", () => {
    const { s, h } = arena();
    moveTo(h, 12, 22);
    knife(s);
    const t = addCreature(s, 'tapper', 13, 22).id;
    expect(seeingFrom(s, fieldOf(s), 12, 22, 1, 0)).toBe('well');
    const facing = tally(s, 0, t);
    expectNear(pct(facing.landed, N), 20);
    // It has just struck at Aldith.
    s.bodies[t]!.foe = ALDITH;
    s.bodies[t]!.foeAt = s.turn;
    const busy = tally(s, 0, t);
    expectNear(pct(busy.landed, N), 70);
    // Busy with the hireling themselves is facing them; and it passes.
    s.bodies[t]!.foe = 0;
    expectNear(pct(tally(s, 0, t).landed, N), 20);
    s.bodies[t]!.foe = ALDITH;
    s.bodies[t]!.foeAt = s.turn - FIGHT.busy - 1;
    expectNear(pct(tally(s, 0, t).landed, N), 20);
    // The knife is a small thing: a graze more often than not, never a grave wound.
    expect(busy.grades[GRADE.graze]!).toBeGreaterThan(busy.grades[GRADE.wound]!);
    expect(busy.grades[GRADE.grave]).toBe(0);
  });

  it('a snuff-moth is hard to hit on the wing and easy while it feeds', () => {
    const { s, h, torch } = arena();
    moveTo(h, 12, 22);
    knife(s);
    const m = addCreature(s, 'moth', 12, 23).id;
    expect(pct(tally(s, 0, m).landed, N)).toBeLessThan(10);
    creatureOf(s, m)!.on = torch.id;
    expect(pct(tally(s, 0, m).landed, N)).toBeGreaterThan(50);
  });
});

describe('a body fights as well as it sees (SPEC 10.5)', () => {
  it('poorly, about half as often; not at all, about a quarter, and only at what has just struck it', () => {
    const { s, torch } = arena();
    moveTo(s.bodies[ALDITH]!, 12, 22);
    const t = addCreature(s, 'tapper', 13, 22).id;
    torchAt(torch, 11, 22);
    const well = pct(tally(s, ALDITH, t).landed, N);
    torchAt(torch, 8, 22);
    expect(seeingFrom(s, fieldOf(s), 12, 22, 1, 0)).toBe('poorly');
    const poorly = pct(tally(s, ALDITH, t).landed, N);
    expectNear(poorly, well / 2);
    // In the dark she doesn't strike at all, and nothing is rolled or told.
    torch.lit = false;
    const field = fieldOf(s);
    const a = s.bodies[ALDITH]!;
    expect(canStrike(s, field, a, s.bodies[t]!)).toBe(false);
    const rng = JSON.stringify(s.rng);
    expect(strike(s, field, a, s.bodies[t]!)).toBeNull();
    expect(JSON.stringify(s.rng)).toBe(rng);
    expect(s.events).toEqual([]);
    // Struck, she strikes back blind, a quarter as well; and only for a few turns.
    a.struckBy = t;
    a.struckAt = s.turn;
    expectNear(pct(tally(s, ALDITH, t).landed, N), well / 4);
    a.struckAt = s.turn - FIGHT.just - 1;
    expect(canStrike(s, field, a, s.bodies[t]!)).toBe(false);
    // Not at something else in the dark.
    a.struckAt = s.turn;
    const other = addCreature(s, 'tapper', 12, 23);
    expect(canStrike(s, fieldOf(s), a, other)).toBe(false);
  });

  it('the tapper is the other way about: at its best in the dark, dazzled in good light', () => {
    const { s, h, torch } = arena();
    moveTo(h, 12, 22);
    const t = addCreature(s, 'tapper', 13, 22).id;
    torch.lit = false;
    const dark = pct(tally(s, t, 0).landed, N);
    torch.lit = true;
    torchAt(torch, 7, 22);
    expect(seeingFrom(s, fieldOf(s), 13, 22, -1, 0)).toBe('poorly');
    expectNear(pct(tally(s, t, 0).landed, N), dark / 2);
    torchAt(torch, 11, 22);
    expect(seeingFrom(s, fieldOf(s), 13, 22, -1, 0)).toBe('well');
    expectNear(pct(tally(s, t, 0).landed, N), dark / 4);
  });
});

describe('where a blow lands (SPEC 10.2, 10.5)', () => {
  const share = (r: Tally, ...places: Place[]) => pct(places.reduce((n, p) => n + (r.places[p] ?? 0), 0), r.landed);

  it('a tapper strikes low, at legs; an ordinary blow goes anywhere', () => {
    const { s, h, torch } = arena();
    moveTo(h, 12, 22);
    torch.lit = false;
    const t = addCreature(s, 'tapper', 13, 22).id;
    const low = tally(s, t, 0);
    expectNear(share(low, 'leftLeg', 'rightLeg'), 70);
    expect(low.places.head).toBeUndefined();
    const m = addCreature(s, 'moth', 12, 22).id;
    torch.lit = true;
    const level = tally(s, m, 0);
    expectNear(share(level, 'leftLeg', 'rightLeg'), 30);
    expectNear(share(level, 'body'), 30);
    expect(level.places.head).toBeGreaterThan(0);
  });

  it('a flame held high draws blows to the arm that holds it; an aimed blow goes mostly where it is aimed', () => {
    const { s, h, torch } = arena();
    moveTo(h, 12, 22);
    const m = addCreature(s, 'moth', 12, 22).id;
    const carried = share(tally(s, m, 0), 'leftArm');
    expectNear(carried, 15);
    torch.trim!.height = 'high';
    const high = tally(s, m, 0);
    expect(share(high, 'leftArm')).toBeGreaterThan(carried * 2);
    expectNear(share(high, 'rightArm'), 11);
    // In the other hand, it is the other arm.
    torch.at = { on: 'hand', body: 0, hand: 1 };
    expect(share(tally(s, m, 0), 'rightArm')).toBeGreaterThan(carried * 2);
    // A moth goes for the arm that holds the flame.
    torch.trim!.height = 'carried';
    expect(share(tally(s, m, 0, { aim: 'rightArm' }), 'rightArm')).toBeGreaterThan(60);
  });

  it("on a creature, the places of its own body, and what a wound there costs", () => {
    const { s, h, torch } = arena();
    moveTo(s.bodies[ALDITH]!, 12, 22);
    torchAt(torch, 11, 22);
    const t = addCreature(s, 'tapper', 13, 22);
    const on = tally(s, ALDITH, t.id);
    expect(Object.keys(on.places).sort()).toEqual(['body', 'feelers', 'legs']);
    expectNear(share(on, 'feelers'), 20);
    const m = addCreature(s, 'moth', 12, 23);
    creatureOf(s, m.id)!.on = torch.id;
    expect(Object.keys(tally(s, ALDITH, m.id).places).sort()).toEqual(['body', 'wings']);
    // A tapper's feeler wounded, it strikes worse.
    moveTo(h, 14, 22);
    torch.lit = false;
    const whole = pct(tally(s, t.id, 0).landed, N);
    hurt(s, t, 'feelers', GRADE.wound);
    expect(t.down).toBe(false);
    expectNear(pct(tally(s, t.id, 0).landed, N), whole - CREATURES.tapper.places.feelers!.strikes!);
    // A leg wounded, it is slow; two wounds bring it down.
    expect(slowness(t)).toBe(0);
    hurt(s, t, 'legs', GRADE.wound);
    expect(t.down).toBe(true);
    const u = addCreature(s, 'tapper', 15, 22);
    hurt(s, u, 'legs', GRADE.graze);
    hurt(s, u, 'legs', GRADE.wound);
    expect(u.down).toBe(false);
    expect(slowness(u)).toBe(COST.slow);
    expect(canWalk(u)).toBe(true);
    hurt(s, u, 'body', GRADE.graze);
    expect(u.down).toBe(false);
    // A grave wound to its body downs it at once.
    const v = addCreature(s, 'tapper', 16, 22);
    hurt(s, v, 'body', GRADE.grave);
    expect(v.down).toBe(true);
  });

  it('any wound brings a moth down, and it does not get up', () => {
    const { s } = arena();
    partyAside(s);
    const m = addCreature(s, 'moth', 12, 23);
    hurt(s, m, 'wings', GRADE.graze);
    expect(m.down).toBe(true);
    expect(eventsOf(s, 'down')).toEqual([{ kind: 'down', body: m.id, cold: false, why: 'fight.down.them' }]);
    for (let i = 0; i < 5 && !m.dead; i++) step(s);
    expect(m.dead).toBe(true);
  });
});

describe('the pale, and a blow with a power of its own (SPEC 9.7)', () => {
  it('a blow at anyone standing in a pale lands a grade lighter or not at all, by its power', () => {
    const { s, h, torch } = arena();
    moveTo(h, 12, 22);
    torch.lit = false;
    const t = addCreature(s, 'tapper', 13, 22).id;
    // The pale's rule by itself, in the same light throughout: its own weak light (sim/cast.ts) would dazzle the
    // tapper, which hunts blind, as well.
    const dark = fieldOf(s);
    const open = tally(s, t, 0, undefined, N, dark);
    s.cast.pale = { by: IVAINE, x: 12, y: 23, until: s.turn + 3, power: 5 };
    const strong = tally(s, t, 0, undefined, N, dark);
    // Half turned outright at power 5; of the rest a graze is nothing, a wound a graze, a grave wound a wound.
    expect(strong.grades[GRADE.grave]).toBe(0);
    expect(strong.turned).toBeGreaterThan(0);
    const through = pct(open.grades[GRADE.wound]! + open.grades[GRADE.grave]!, N);
    expectNear(pct(strong.landed, N), through / 2);
    expectNear(pct(strong.grades[GRADE.wound]!, strong.landed), pct(open.grades[GRADE.grave]!, open.grades[GRADE.wound]! + open.grades[GRADE.grave]!));
    // A weaker pale turns fewer.
    s.cast.pale.power = 2;
    const weak = tally(s, t, 0, undefined, N, dark);
    expect(weak.landed).toBeGreaterThan(strong.landed);
    expectNear(pct(weak.landed, N), (through * 8) / 10);
    // Told as the pale's doing.
    s.cast.pale.power = 9;
    let told: Event | undefined;
    for (let i = 0; i < 50 && !told; i++) {
      s.events = [];
      strike(s, dark, s.bodies[t]!, h);
      told = s.events.find((e) => e.kind === 'missed' && e.turned === 'pale');
    }
    expect(told).toEqual({ kind: 'missed', body: t, target: 0, turned: 'pale', why: 'fight.paled.you' });
    h.wounds = [];
    h.down = false;
    // More than a step from its centre, or once it has stood its turns, it does nothing.
    s.cast.pale = { by: IVAINE, x: 12, y: 20, until: s.turn + 3, power: 5 };
    expectNear(pct(tally(s, t, 0, undefined, N, dark).landed, N), pct(open.landed, N));
    s.cast.pale = { by: IVAINE, x: 12, y: 22, until: s.turn, power: 5 };
    expectNear(pct(tally(s, t, 0, undefined, N, dark).landed, N), pct(open.landed, N));
  });

  it("a blow's own power stands in for strength: a strong spill wounds, a weak one grazes", () => {
    const { s, torch } = arena();
    moveTo(s.bodies[IVAINE]!, 12, 22);
    torchAt(torch, 13, 22);
    // Five tiles off: the caller says what is in reach.
    const t = addCreature(s, 'tapper', 17, 22).id;
    const heavy = tally(s, IVAINE, t, { power: 10 });
    const light = tally(s, IVAINE, t, { power: 2 });
    // Her training in the draw decides whether it lands, not its power.
    expectNear(pct(heavy.landed, N), 60);
    expectNear(pct(light.landed, N), 60);
    expect(pct(heavy.grades[GRADE.wound]! + heavy.grades[GRADE.grave]!, heavy.landed)).toBeGreaterThan(75);
    expect(heavy.grades[GRADE.grave]!).toBeGreaterThan(0);
    expect(pct(light.grades[GRADE.graze]!, light.landed)).toBeGreaterThan(90);
    // Her own arm and staff are far less than a spill of power 10.
    moveTo(s.bodies[t]!, 13, 23);
    const staff = tally(s, IVAINE, t);
    expect(pct(staff.grades[GRADE.wound]! + staff.grades[GRADE.grave]!, staff.landed)).toBeLessThan(35);
    expect(staff.landed).toBeLessThan(heavy.landed);
  });

  it("Bram's shield takes some of the blows meant for whoever stands beside him", () => {
    const { s, h, torch } = arena();
    moveTo(h, 12, 22);
    torch.lit = false;
    const t = addCreature(s, 'tapper', 13, 22).id;
    const alone = tally(s, t, 0);
    expect(alone.turned).toBe(0);
    moveTo(s.bodies[BRAM]!, 12, 23);
    const covered = tally(s, t, 0);
    expectNear(pct(covered.landed, N), (pct(alone.landed, N) * (100 - FIGHT.shield)) / 100);
    expectNear(pct(covered.turned, N), (pct(alone.landed, N) * FIGHT.shield) / 100);
    const field = fieldOf(s);
    let told: Event | undefined;
    for (let i = 0; i < 50 && !told; i++) {
      s.events = [];
      strike(s, field, s.bodies[t]!, h);
      told = s.events.find((e) => e.kind === 'missed' && e.turned === 'shield');
    }
    expect(told).toEqual({ kind: 'missed', body: t, target: 0, turned: 'shield', why: 'fight.shield.you' });
    h.wounds = [];
    h.down = false;
    // Not from two steps off, not once he is down, and not a blow at a creature.
    moveTo(s.bodies[BRAM]!, 10, 23);
    expect(tally(s, t, 0).turned).toBe(0);
    moveTo(s.bodies[BRAM]!, 12, 23);
    s.bodies[BRAM]!.down = true;
    expect(tally(s, t, 0).turned).toBe(0);
  });
});

describe('a strike is told and remembered', () => {
  it('struck and missed events, with who and where; the wound is by the striker; the target is frightened', () => {
    const { s, h, torch } = arena();
    moveTo(h, 12, 22);
    torch.lit = false;
    const t = addCreature(s, 'tapper', 13, 22);
    const field = fieldOf(s);
    let hit = null;
    let missed = false;
    for (let i = 0; i < 60 && !(hit && missed); i++) {
      s.events = [];
      h.wounds = [];
      h.down = false;
      h.fear = 0;
      const got = strike(s, field, t, h);
      if (got) {
        hit = got;
        expect(s.events[0]).toEqual({ kind: 'struck', body: t.id, target: 0, place: got.place, grade: got.grade, why: `fight.struck.${got.grade}.you` });
        expect(s.events).toContainEqual({ kind: 'hurt', body: 0 });
        expect(h.wounds).toEqual([{ place: got.place, grade: got.grade, bound: false, age: 0, by: t.id }]);
        expect(h.fear).toBe(FEAR.wound[got.grade]);
        expect(h.struckBy).toBe(t.id);
      } else {
        missed = true;
        expect(s.events).toEqual([{ kind: 'missed', body: t.id, target: 0, why: 'fight.missed.you' }]);
      }
    }
    expect(hit && missed).toBeTruthy();
    // It turned to face them, and is busy with them now.
    expect([t.fx, t.fy]).toEqual([-1, 0]);
    expect([t.foe, t.foeAt]).toEqual([0, s.turn]);
  });

  it('every line a strike, a wound, a binding, or an ending can tell is in the text table', () => {
    for (const who of ['you', 'yours', 'them']) {
      for (const g of [1, 2, 3]) expect(TEXT[`fight.struck.${g}.${who}`]).toBeDefined();
      expect(TEXT[`fight.missed.${who}`]).toBeDefined();
      expect(TEXT[`fight.paled.${who}`]).toBeDefined();
    }
    for (const who of ['you', 'them']) for (const k of ['shield', 'dropped', 'down', 'down.cold', 'round', 'died']) expect(TEXT[`fight.${k}.${who}`], `${k}.${who}`).toBeDefined();
    for (const k of ['self', 'own', 'yours', 'you', 'them']) for (const at of ['binding', 'bound']) expect(TEXT[`fight.${at}.${k}`]).toBeDefined();
    for (const k of ['withParty', 'alone', 'ran', 'dead']) expect(TEXT[`fight.end.${k}`]).toBeDefined();
    for (const p of ['head', 'leftArm', 'rightArm', 'body', 'leftLeg', 'rightLeg', 'feelers', 'legs', 'wings']) expect(TEXT[`fight.place.${p}`]).toBeDefined();
    expect(TEXT['creatures.name.tapper']).toBe('a tapper');
    expect(TEXT['creatures.name.moth']).toBe('a snuff-moth');
    expect(TEXT['draw.spell.spill']).toBeDefined();
    expect(TEXT['draw.spell.pale']).toBeDefined();
  });

  it('creatures are seen only lit and in sight, and not once down', () => {
    const { s, h } = arena();
    moveTo(h, 12, 22);
    const near = addCreature(s, 'tapper', 14, 22);
    const far = addCreature(s, 'tapper', 40, 30);
    const hidden = addCreature(s, 'moth', 20, 19);
    const field = fieldOf(s);
    expect(seenCreatures(s, field, 0)).toEqual([near]);
    expect(creatureOf(s, far.id)).toMatchObject({ body: far.id, kind: 'tapper', awake: false, on: -1, glow: 0 });
    expect(creatureOf(s, 0)).toBeNull();
    expect(hidden.id).toBe(far.id + 1);
    near.down = true;
    expect(seenCreatures(s, field, 0)).toEqual([]);
  });
});

describe('wounds, down, and out cold (SPEC 10.2, 10.5)', () => {
  it('an arm wound in the light hand drops the light, still burning; a graze does not', () => {
    const { s, h, torch } = arena();
    hurt(s, h, 'leftArm', GRADE.graze);
    expect(torch.at).toMatchObject({ on: 'hand', hand: 0 });
    const k = knife(s);
    hurt(s, h, 'leftArm', GRADE.wound);
    expect(torch.at).toEqual({ on: 'floor', x: h.x, y: h.y });
    expect(torch.lit).toBe(true);
    expect(s.events).toContainEqual({ kind: 'dropped', body: 0, item: torch.id, why: 'fight.dropped.you' });
    expect(k.at).toMatchObject({ on: 'hand', hand: 1 });
    expect(h.down).toBe(false);
    // A weak hand can take a light thing up again.
    expect(applyCommand(s, { c: 'take', item: torch.id })).toBe(true);
    expect(torch.at).toMatchObject({ on: 'hand', hand: 0 });
  });

  it('a wound to the other arm drops what that hand held; a useless hand takes nothing up', () => {
    const { s, h, torch } = arena();
    h.attrs.endurance = 8;
    const k = knife(s);
    hurt(s, h, 'rightArm', GRADE.wound);
    expect(k.at).toEqual({ on: 'floor', x: h.x, y: h.y });
    expect(torch.at).toMatchObject({ on: 'hand', hand: 0 });
    hurt(s, h, 'rightArm', GRADE.grave);
    expect(h.down).toBe(false);
    expect(refusal(s, { c: 'take', item: k.id })).toBe('flames.refuse.noFreeHand');
  });

  it('a grave wound to the body is down but awake; to the head, out cold', () => {
    const awake = arena();
    hurt(awake.s, awake.h, 'body', GRADE.grave);
    expect([awake.h.down, awake.h.cold]).toEqual([true, false]);
    expect(eventsOf(awake.s, 'down')).toEqual([{ kind: 'down', body: 0, cold: false, why: 'fight.down.you' }]);
    expect(awake.torch.at.on).toBe('floor');
    expect(canAct(awake.s)).toBe(false);
    expect(canStir(awake.s)).toBe(true);
    // Knocked cold where they lay: told again.
    awake.s.events = [];
    hurt(awake.s, awake.h, 'head', GRADE.grave);
    expect(eventsOf(awake.s, 'down')).toEqual([{ kind: 'down', body: 0, cold: true, why: 'fight.down.cold.you' }]);

    const cold = arena();
    hurt(cold.s, cold.s.bodies[BRAM]!, 'head', GRADE.grave);
    expect(cold.s.bodies[BRAM]).toMatchObject({ down: true, cold: true });
    expect(eventsOf(cold.s, 'down')).toEqual([{ kind: 'down', body: BRAM, cold: true, why: 'fight.down.cold.them' }]);
  });

  it('out cold, the turns pass: nothing is taken but saying no, and the hireling counts as busy', () => {
    const { s, h } = arena();
    partyAside(s);
    hurt(s, h, 'head', GRADE.grave);
    expect(hirelingBusy(s)).toBe(true);
    expect(canStir(s)).toBe(false);
    for (const cmd of [{ c: 'bind' }, { c: 'crawl', dx: 1, dy: 0 }, { c: 'leave' }] as Command[]) expect(refusal(s, cmd)).toBe('fight.refuse.cold');
    expect(refusal(s, { c: 'wait' })).toBe('flames.refuse.down');
    expect(TEXT['fight.refuse.cold']).toBeDefined();
  });

  it('someone falling frightens the people near, by their nerve; not those far off, and not creatures', () => {
    const { s, h } = arena();
    moveTo(h, 12, 22);
    moveTo(s.bodies[BRAM]!, 13, 22);
    moveTo(s.bodies[IVAINE]!, 12 + BODY.near, 23);
    const tapper = addCreature(s, 'tapper', 13, 23);
    const aldith = s.bodies[ALDITH]!;
    hurt(s, s.bodies[BRAM]!, 'body', GRADE.grave);
    expect(h.fear).toBe(FEAR.fall);
    // Ivaine's nerve is 3: it hits her harder.
    expect(s.bodies[IVAINE]!.fear).toBe(Math.floor((FEAR.fall * (12 - 3)) / 7));
    expect(aldith.fear).toBe(0);
    expect(tapper.fear).toBe(0);
    // A creature falling frightens no one.
    const before = h.fear;
    hurt(s, tapper, 'body', GRADE.grave);
    expect(tapper.down).toBe(true);
    expect(h.fear).toBe(before);
    // Nor a wound to one already down.
    hurt(s, s.bodies[BRAM]!, 'leftLeg', GRADE.wound);
    expect(h.fear).toBe(before);
  });

  it('creatures have no fear of the dark', () => {
    const { s, h, torch } = arena();
    partyAside(s);
    moveTo(h, 12, 22);
    torch.lit = false;
    const t = addCreature(s, 'tapper', 13, 22);
    for (let i = 0; i < 5; i++) step(s);
    expect(t.fear).toBe(0);
    expect(hirelingBody(s).fear).toBeGreaterThan(0);
  });
});

describe('binding and coming round (SPEC 5.1, 10.5)', () => {
  /** Pass turns until the hireling's action is done; how many. */
  const settle = (s: GameState, max = 40) => {
    let n = 0;
    while (hirelingBody(s).rest > 0 && n < max) {
      step(s);
      n++;
    }
    return n;
  };

  it("their own wound: six turns, both hands, the light set down still burning", () => {
    const { s, h, torch } = arena();
    partyAside(s);
    moveTo(h, 12, 22);
    const k = knife(s);
    hurt(s, h, 'leftLeg', GRADE.wound);
    hurt(s, h, 'rightLeg', GRADE.graze);
    h.fear = 0;
    s.events = [];
    expect(bindTarget(s, h)).toBe(h);
    expect(applyCommand(s, { c: 'bind' })).toBe(true);
    expect(s.events).toEqual([{ kind: 'binding', body: 0, target: 0, place: 'leftLeg', why: 'fight.binding.self' }]);
    expect(torch.at).toEqual({ on: 'floor', x: 12, y: 22 });
    expect(torch.lit).toBe(true);
    expect(k.at).toEqual({ on: 'floor', x: 12, y: 22 });
    expect(hirelingBusy(s)).toBe(true);
    expect(refusal(s, { c: 'wait' })).toBe('flames.refuse.busy');
    const blood = h.blood;
    expect(settle(s)).toBe(BIND.turns);
    expect(h.wounds[0]).toMatchObject({ place: 'leftLeg', bound: true });
    expect(s.events).toContainEqual({ kind: 'bound', body: 0, target: 0, place: 'leftLeg', why: 'fight.bound.self' });
    // It bled while it was being bound, and not after.
    expect(h.blood).toBeLessThan(blood);
    const after = h.blood;
    for (let i = 0; i < 5; i++) step(s);
    expect(h.blood).toBe(after);
    // A graze isn't bound; with nothing left to bind, it is refused.
    expect(refusal(s, { c: 'bind' })).toBe('fight.refuse.noWound');
    // Standing all along: there is no coming round to do.
    expect([h.down, h.cameRound, h.boundAt]).toEqual([false, false, -1]);
  });

  it('a lantern in hand goes on the hook; the binding skill is quicker; the worst wound first', () => {
    const { s, h, torch } = arena();
    partyAside(s);
    torch.lit = false;
    torch.at = { on: 'pack', body: 0 };
    const lantern = s.items.find((i) => i.kind === 'lantern')!;
    lantern.at = { on: 'hand', body: 0, hand: 0 };
    lantern.lit = true;
    s.hireling.skills.binding = 2;
    h.attrs.endurance = 8;
    hurt(s, h, 'leftLeg', GRADE.wound);
    hurt(s, h, 'rightLeg', GRADE.grave);
    h.fear = 0;
    expect(applyCommand(s, { c: 'bind' })).toBe(true);
    expect(lantern.at).toEqual({ on: 'hook', body: 0 });
    expect(lantern.lit).toBe(true);
    expect(settle(s)).toBe(BIND.turns - 2 * BIND.skill);
    expect(h.wounds.map((w) => w.bound)).toEqual([false, true]);
  });

  it("someone down beside them: their worst wound, and who came back is remembered", () => {
    const { s, h } = arena();
    partyAside(s, BRAM);
    const bram = s.bodies[BRAM]!;
    moveTo(h, 12, 22);
    moveTo(bram, 13, 23);
    hurt(s, h, 'leftLeg', GRADE.wound);
    hurt(s, bram, 'rightLeg', GRADE.wound);
    hurt(s, bram, 'body', GRADE.grave);
    h.fear = 0;
    // Someone down within a step comes before their own.
    expect(bindTarget(s, h)).toBe(bram);
    s.events = [];
    expect(applyCommand(s, { c: 'bind' })).toBe(true);
    expect(s.events).toEqual([{ kind: 'binding', body: 0, target: BRAM, place: 'body', why: 'fight.binding.yours' }]);
    settle(s);
    expect(bram.wounds.map((w) => w.bound)).toEqual([false, true]);
    expect(s.events).toContainEqual({ kind: 'bound', body: 0, target: BRAM, place: 'body', why: 'fight.bound.yours' });
    expect(bram.tendedBy).toEqual([0]);
    // One wound still bleeds: he doesn't come round yet.
    expect(bram.boundAt).toBe(-1);
    expect(applyCommand(s, { c: 'bind', body: BRAM })).toBe(true);
    settle(s);
    const at = s.turn - 1;
    expect(bram.boundAt).toBe(at);
    expect(bram.tendedBy).toEqual([0]);
    // Then their own, by name or by default.
    expect(bindTarget(s, h)).toBe(h);
    // About twenty turns on he comes round: up, slow, and done with fighting.
    let round = -1;
    for (let i = 0; i < 30 && round < 0; i++) {
      step(s);
      if (eventsOf(s, 'cameRound').length) round = s.turn - 1;
    }
    expect(round - at).toBe(BODY.comesRound);
    expect(s.events).toContainEqual({ kind: 'cameRound', body: BRAM, why: 'fight.round.them' });
    expect(bram).toMatchObject({ down: false, cold: false, cameRound: true, boundAt: -1 });
    expect(slowness(bram)).toBeGreaterThanOrEqual(COST.slow);
    // He doesn't strike again, and holds no shield up for anyone.
    const t = addCreature(s, 'tapper', bram.x + 1, bram.y);
    const field = fieldOf(s);
    expect(canStrike(s, field, bram, t)).toBe(false);
    const rng = JSON.stringify(s.rng);
    expect(strike(s, field, bram, t)).toBeNull();
    expect(JSON.stringify(s.rng)).toBe(rng);
  });

  it('the hireling out cold, bound by one of the party, comes round and can walk and carry a light, not strike', () => {
    const { s, h, torch } = arena();
    partyAside(s, BRAM);
    const bram = s.bodies[BRAM]!;
    moveTo(h, 12, 22);
    moveTo(bram, 13, 22);
    hurt(s, h, 'head', GRADE.grave);
    expect(bind(s, bram, 0, false)).toBeNull();
    expect(bind(s, bram, 0, true)).toBeNull();
    expect(s.events).toContainEqual({ kind: 'binding', body: BRAM, target: 0, place: 'head', why: 'fight.binding.you' });
    let round = false;
    for (let i = 0; i < 40 && !round; i++) {
      step(s);
      if (s.events.some((e) => e.kind === 'bound')) expect(s.events).toContainEqual({ kind: 'bound', body: BRAM, target: 0, place: 'head', why: 'fight.bound.you' });
      round = s.events.some((e) => e.kind === 'cameRound' && e.body === 0 && e.why === 'fight.round.you');
    }
    expect(round).toBe(true);
    expect(h.tendedBy).toEqual([BRAM]);
    expect(h).toMatchObject({ down: false, cold: false, cameRound: true });
    expect(hirelingBusy(s)).toBe(false);
    // Up: the light can be taken up and carried, slowly (dazed by the head wound, and come round).
    expect(applyCommand(s, { c: 'take', item: torch.id })).toBe(true);
    settle(s);
    h.fear = 0;
    expect(applyCommand(s, { c: 'step', dx: 0, dy: 1 })).toBe(true);
    expect(h.rest).toBeGreaterThanOrEqual(COST.step + 2 * COST.slow);
    settle(s);
    // No strike again this expedition.
    knife(s);
    addCreature(s, 'tapper', h.x + 1, h.y);
    expect(refusal(s, { c: 'stab' })).toBe('fight.refuse.spent');
  });

  it('a wound breaks a binding off, and so does Escape; a graze does not', () => {
    const { s, h } = arena();
    partyAside(s);
    h.attrs.endurance = 8;
    hurt(s, h, 'leftLeg', GRADE.wound);
    applyCommand(s, { c: 'bind' });
    step(s);
    hurt(s, h, 'rightArm', GRADE.graze);
    expect(h.task).toEqual({ t: 'bind', body: 0 });
    hurt(s, h, 'rightArm', GRADE.wound);
    expect(h.task).toBeNull();
    expect(h.rest).toBe(0);
    applyCommand(s, { c: 'bind' });
    step(s);
    expect(applyCommand(s, { c: 'stop' })).toBe(true);
    expect(h.task).toBeNull();
    for (let i = 0; i < 8; i++) step(s);
    expect(h.wounds.some((w) => w.bound)).toBe(false);
  });

  it('a new wound to one bound and down starts the wait again', () => {
    const { s, h } = arena();
    partyAside(s, BRAM);
    const bram = s.bodies[BRAM]!;
    moveTo(h, 12, 22);
    moveTo(bram, 13, 22);
    hurt(s, bram, 'body', GRADE.grave);
    applyCommand(s, { c: 'bind' });
    settle(s);
    expect(bram.boundAt).toBeGreaterThanOrEqual(0);
    hurt(s, bram, 'leftLeg', GRADE.wound);
    expect(bram.boundAt).toBe(-1);
    for (let i = 0; i < BODY.comesRound + 5; i++) step(s);
    expect(bram.down).toBe(true);
  });
});

describe('death (SPEC 10.4)', () => {
  it('bled out: when, where, the wound that did it and who gave it, and who was near', () => {
    const { s, h } = arena();
    partyAside(s, BRAM);
    moveTo(h, 12, 22);
    // Bram near, out of the tapper's reach, and with no mind to come back for the hireling (sour), so it bleeds out.
    moveTo(s.bodies[BRAM]!, 15, 23);
    s.party.members[1]!.opinion = 0;
    const t = addCreature(s, 'tapper', 13, 22);
    const far = addCreature(s, 'moth', 30, 22);
    hurt(s, h, 'leftArm', GRADE.graze, far.id);
    hurt(s, h, 'leftLeg', GRADE.wound, t.id);
    hurt(s, h, 'body', GRADE.grave, t.id);
    let died: Event | undefined;
    for (let i = 0; i < 40 && !died; i++) {
      step(s);
      died = s.events.find((e) => e.kind === 'died');
    }
    expect(died).toEqual({ kind: 'died', body: 0, by: t.id, place: 'body', why: 'fight.died.you' });
    expect(h.dead).toBe(true);
    expect(h.death).toEqual({ turn: s.turn - 1, x: 12, y: 22, by: t.id, place: 'body', grade: GRADE.grave, near: [BRAM, t.id] });
    // Another's death is told in the third person, and a wound nobody gave has no striker.
    const other = arena();
    // Nobody left standing to bind her.
    partyAside(other.s, IVAINE);
    hurt(other.s, other.s.bodies[IVAINE]!, 'body', GRADE.grave);
    let told: Event | undefined;
    for (let i = 0; i < 40 && !told; i++) {
      step(other.s);
      told = other.s.events.find((e) => e.kind === 'died');
    }
    expect(told).toEqual({ kind: 'died', body: IVAINE, by: -1, place: 'body', why: 'fight.died.them' });
    expect(other.s.end).toBeNull();
  });
});

describe("the hireling's strike, binding, crawl, and leaving", () => {
  /** A refused command: the reason, its line, nothing changed, nothing recorded as done. */
  function refused(s: GameState, cmd: Command, why: string): void {
    const before = hashState(s);
    expect(refusal(s, cmd), JSON.stringify(cmd)).toBe(why);
    expect(TEXT[why], why).toBeDefined();
    expect(applyCommand(s, cmd)).toBe(false);
    expect(hashState(s)).toBe(before);
  }

  it('stab: a knife in hand, at a creature a step away; the blow is struck at once and takes a turn', () => {
    const { s, h } = arena();
    partyAside(s);
    moveTo(h, 12, 22);
    refused(s, { c: 'stab' }, 'fight.refuse.noKnife');
    knife(s);
    refused(s, { c: 'stab' }, 'fight.refuse.noOne');
    const far = addCreature(s, 'tapper', 14, 22);
    refused(s, { c: 'stab' }, 'fight.refuse.noOne');
    refused(s, { c: 'stab', body: far.id }, 'fight.refuse.noOne');
    // Not at one of the party, nor at nothing.
    refused(s, { c: 'stab', body: BRAM }, 'fight.refuse.noOne');
    refused(s, { c: 'stab', body: 99 }, 'fight.refuse.noOne');
    const t = addCreature(s, 'tapper', 13, 23);
    const rng = JSON.stringify(s.rng.fights);
    expect(applyCommand(s, { c: 'stab' })).toBe(true);
    expect(JSON.stringify(s.rng.fights)).not.toBe(rng);
    expect(s.events.some((e) => (e.kind === 'struck' || e.kind === 'missed') && e.body === 0 && e.target === t.id)).toBe(true);
    expect(s.events.every((e) => !('why' in e) || e.why === undefined || TEXT[e.why] !== undefined)).toBe(true);
    expect(h.rest).toBe(FIGHT.stab);
    expect([h.fx, h.fy]).toEqual([1, 1]);
    refused(s, { c: 'stab' }, 'flames.refuse.busy');
    step(s);
    expect(canAct(s)).toBe(true);
    // One that is down is left alone.
    t.down = true;
    refused(s, { c: 'stab' }, 'fight.refuse.noOne');
  });

  it('stab: what it picks with several in reach, a weak arm, and the dark', () => {
    const { s, h, torch } = arena();
    partyAside(s);
    moveTo(h, 12, 22);
    const k = knife(s);
    const a = addCreature(s, 'tapper', 13, 22);
    const b = addCreature(s, 'moth', 12, 22);
    const field = fieldOf(s);
    // The first in id order; the one that last struck them, if it is in reach; or the one named.
    expect(stabTarget(s, field, h)).toBe(a);
    h.struckBy = b.id;
    h.struckAt = s.turn;
    expect(stabTarget(s, field, h)).toBe(b);
    expect(applyCommand(s, { c: 'stab', body: a.id })).toBe(true);
    expect(s.events.some((e) => (e.kind === 'struck' || e.kind === 'missed') && e.target === a.id)).toBe(true);
    step(s);
    // In the dark, only at what has just struck them.
    torch.lit = false;
    h.struckBy = -1;
    refused(s, { c: 'stab' }, 'fight.refuse.noOne');
    h.struckBy = a.id;
    h.struckAt = s.turn;
    expect(stabTarget(s, fieldOf(s), h)).toBe(a);
    refused(s, { c: 'stab', body: b.id }, 'fight.refuse.noOne');
    expect(refusal(s, { c: 'stab' })).toBeNull();
    // A weak arm doesn't strike; the knife in the other hand does.
    torch.lit = true;
    h.attrs.endurance = 8;
    hurt(s, h, 'rightArm', GRADE.wound);
    h.rest = 0;
    k.at = { on: 'hand', body: 0, hand: 1 };
    refused(s, { c: 'stab' }, 'fight.refuse.weakArm');
    torch.at = { on: 'floor', x: h.x, y: h.y };
    k.at = { on: 'hand', body: 0, hand: 0 };
    expect(refusal(s, { c: 'stab' })).toBeNull();
  });

  it('bind: its refusals', () => {
    const { s, h } = arena();
    partyAside(s, BRAM);
    const bram = s.bodies[BRAM]!;
    moveTo(h, 12, 22);
    moveTo(bram, 13, 22);
    refused(s, { c: 'bind' }, 'fight.refuse.noWound');
    hurt(s, h, 'leftArm', GRADE.graze);
    refused(s, { c: 'bind' }, 'fight.refuse.noWound');
    // Someone on their feet sees to themselves; someone out of reach; someone with nothing to bind; no such body.
    hurt(s, bram, 'leftLeg', GRADE.wound);
    refused(s, { c: 'bind', body: BRAM }, 'fight.refuse.standing');
    bram.down = true;
    moveTo(bram, 14, 22);
    refused(s, { c: 'bind', body: BRAM }, 'flames.refuse.outOfReach');
    refused(s, { c: 'bind' }, 'fight.refuse.noWound');
    refused(s, { c: 'bind', body: 99 }, 'fight.refuse.noWound');
    refused(s, { c: 'bind', body: ALDITH }, 'fight.refuse.noWound');
    // A creature's wounds are its own affair.
    const t = addCreature(s, 'tapper', 12, 23);
    hurt(s, t, 'body', GRADE.grave);
    refused(s, { c: 'bind', body: t.id }, 'fight.refuse.noWound');
    refused(s, { c: 'bind' }, 'fight.refuse.noWound');
    // Neither hand will do it.
    h.attrs.endurance = 8;
    moveTo(bram, 13, 22);
    hurt(s, h, 'leftArm', GRADE.grave);
    h.wounds.push({ place: 'rightArm', grade: GRADE.grave, bound: true, age: 0, by: -1 });
    refused(s, { c: 'bind' }, 'fight.refuse.noHands');
    // Down, only their own.
    h.wounds.pop();
    h.down = true;
    refused(s, { c: 'bind', body: BRAM }, 'flames.refuse.outOfReach');
    expect(bindTarget(s, h)).toBe(h);
    expect(refusal(s, { c: 'bind' })).toBeNull();
  });

  it('down but awake: they can bind their own wound and crawl, and nothing else', () => {
    const { s, h, torch } = arena();
    partyAside(s);
    moveTo(h, 12, 22);
    refused(s, { c: 'crawl', dx: 1, dy: 0 }, 'fight.refuse.notDown');
    hurt(s, h, 'body', GRADE.grave);
    h.fear = 0;
    expect(torch.at.on).toBe('floor');
    for (const cmd of [{ c: 'wait' }, { c: 'step', dx: 1, dy: 0 }, { c: 'take', item: torch.id }, { c: 'stab' }, { c: 'light' }, { c: 'followParty' }] as Command[]) refused(s, cmd, 'flames.refuse.down');
    refused(s, { c: 'crawl', dx: 0, dy: -1 }, 'flames.refuse.blocked');
    refused(s, { c: 'crawl', dx: 2, dy: 0 }, 'flames.refuse.blocked');
    refused(s, { c: 'leave' }, 'fight.refuse.notMouth');
    expect(applyCommand(s, { c: 'crawl', dx: 1, dy: 0 })).toBe(true);
    expect([h.x, h.y, h.px, h.py, h.moved, h.stride]).toEqual([13, 22, 12, 22, s.turn, COST.crawl]);
    expect(hirelingBusy(s)).toBe(true);
    refused(s, { c: 'crawl', dx: 1, dy: 0 }, 'flames.refuse.busy');
    let n = 0;
    while (hirelingBusy(s)) {
      step(s);
      n++;
    }
    expect(n).toBe(COST.crawl);
    expect(h.down).toBe(true);
    // Their own wound, lying there: six turns; then, bound, about twenty more and they come round.
    expect(applyCommand(s, { c: 'bind' })).toBe(true);
    n = 0;
    while (hirelingBusy(s)) {
      step(s);
      n++;
    }
    expect(n).toBe(BIND.turns);
    expect(h.wounds[0]!.bound).toBe(true);
    expect(h.tendedBy).toEqual([]);
    const at = h.boundAt;
    expect(at).toBe(s.turn - 1);
    while (h.down && s.turn < at + 40) step(s);
    expect(s.turn - 1 - at).toBe(BODY.comesRound);
    expect(h).toMatchObject({ down: false, cameRound: true, dead: false });
    refused(s, { c: 'crawl', dx: 1, dy: 0 }, 'fight.refuse.notDown');
  });

  it('leave: only on the mouth, and then the expedition is over', () => {
    const { s, h } = arena();
    refused(s, { c: 'leave' }, 'fight.refuse.notMouth');
    moveTo(h, s.level.mouth.x, s.level.mouth.y);
    expect(refusal(s, { c: 'leave' })).toBeNull();
    expect(applyCommand(s, { c: 'leave' })).toBe(true);
    expect(s.end).not.toBeNull();
    expect(s.events.at(-1)).toMatchObject({ kind: 'ended' });
  });
});

describe('how it ends (SPEC 4.3, 10.5)', () => {
  /** The hireling on the mouth's tile, the party as given, on turn 200. */
  function atMouth(): { s: GameState; h: Body } {
    const { s, h } = arena();
    s.turn = 200;
    moveTo(h, s.level.mouth.x, s.level.mouth.y);
    return { s, h };
  }
  const home = (s: GameState) => {
    s.party.stage = 'home';
    for (const m of s.party.members) moveTo(s.bodies[m.body]!, s.level.mouth.x + m.body, s.level.mouth.y + 1);
  };
  const fates = (s: GameState) => s.end!.party.map((p) => p.fate);

  it('up with the party: those who live are there at the mouth, home', () => {
    const { s } = atMouth();
    home(s);
    // One of them died below on the way; the two who live are there.
    const bram = s.bodies[BRAM]!;
    moveTo(bram, 30, 22);
    hurt(s, bram, 'body', GRADE.grave, 7);
    bram.dead = true;
    bram.death = { turn: 150, x: 30, y: 22, by: 7, place: 'body', grade: GRADE.grave, near: [ALDITH] };
    s.events = [];
    expect(applyCommand(s, { c: 'leave' })).toBe(true);
    expect(s.end).toEqual({
      kind: 'withParty',
      turns: 200,
      death: null,
      cameBack: [],
      party: [
        { body: ALDITH, who: 'aldith', fate: 'there', death: null },
        { body: BRAM, who: 'bram', fate: 'dead', death: bram.death },
        { body: IVAINE, who: 'ivaine', fate: 'there', death: null },
      ],
    });
    expect(s.events).toEqual([{ kind: 'ended', ending: 'withParty', why: 'fight.end.withParty' }]);
  });

  it('up alone: none of the party alive below, dead or gone up without them', () => {
    const dead = atMouth();
    for (const m of dead.s.party.members) dead.s.bodies[m.body]!.dead = true;
    applyCommand(dead.s, { c: 'leave' });
    expect(dead.s.end!.kind).toBe('alone');
    expect(fates(dead.s)).toEqual(['dead', 'dead', 'dead']);

    const gone = atMouth();
    home(gone.s);
    gone.s.party.members[0]!.up = true;
    gone.s.party.members[1]!.up = true;
    gone.s.bodies[IVAINE]!.dead = true;
    // Who came back for them, when they were down, is kept.
    gone.h.tendedBy = [ALDITH];
    applyCommand(gone.s, { c: 'leave' });
    expect(gone.s.end).toMatchObject({ kind: 'alone', cameBack: [ALDITH] });
    expect(fates(gone.s)).toEqual(['up', 'up', 'dead']);
    expect(gone.s.events.at(-1)).toEqual({ kind: 'ended', ending: 'alone', why: 'fight.end.alone' });
  });

  it('ran: any of the party alive below', () => {
    // At the very start they stand a few steps in, not yet anywhere: leaving is running.
    const start = atMouth();
    applyCommand(start.s, { c: 'leave' });
    expect(start.s.end!.kind).toBe('ran');
    expect(fates(start.s)).toEqual(['below', 'below', 'below']);
    // Home, but one of them still lies down in the Deep, alive.
    const left = atMouth();
    home(left.s);
    moveTo(left.s.bodies[IVAINE]!, 30, 22);
    left.s.bodies[IVAINE]!.down = true;
    applyCommand(left.s, { c: 'leave' });
    expect(left.s.end!.kind).toBe('ran');
    expect(fates(left.s)).toEqual(['there', 'there', 'down']);
    expect(left.s.events.at(-1)).toEqual({ kind: 'ended', ending: 'ran', why: 'fight.end.ran' });
    // Two dead, one on their feet below.
    const one = atMouth();
    one.s.party.stage = 'out';
    one.s.bodies[ALDITH]!.dead = true;
    one.s.bodies[BRAM]!.dead = true;
    moveTo(one.s.bodies[IVAINE]!, 20, 22);
    applyCommand(one.s, { c: 'leave' });
    expect(one.s.end!.kind).toBe('ran');
    expect(fates(one.s)).toEqual(['dead', 'dead', 'below']);
  });

  it('dead: the hireling dies, and the record says what did it, where, who was near, and who came back', () => {
    const { s, h } = arena();
    partyAside(s, ALDITH);
    s.party.members[1]!.up = true;
    moveTo(h, 12, 22);
    const aldith = s.bodies[ALDITH]!;
    moveTo(aldith, 13, 22);
    aldith.down = true;
    const t = addCreature(s, 'tapper', 12, 23);
    h.tendedBy = [ALDITH];
    hurt(s, h, 'body', GRADE.grave, t.id);
    while (!s.end && s.turn < 60) step(s);
    expect(s.end).toEqual({
      kind: 'dead',
      turns: s.turn,
      death: { turn: s.turn - 1, x: 12, y: 22, by: t.id, place: 'body', grade: GRADE.grave, near: [ALDITH, t.id] },
      cameBack: [ALDITH],
      party: [
        { body: ALDITH, who: 'aldith', fate: 'down', death: null },
        { body: BRAM, who: 'bram', fate: 'dead', death: null },
        { body: IVAINE, who: 'ivaine', fate: 'dead', death: null },
      ],
    });
    expect(s.events.at(-1)).toEqual({ kind: 'ended', ending: 'dead', why: 'fight.end.dead' });
    expect(s.events).toContainEqual({ kind: 'died', body: 0, by: t.id, place: 'body', why: 'fight.died.you' });
  });

  it('nothing more happens once ended: the turn stands still and every command is refused', () => {
    const { s } = atMouth();
    applyCommand(s, { c: 'leave' });
    const before = hashState(s);
    for (let i = 0; i < 5; i++) step(s);
    expect(hashState(s)).toBe(before);
    expect(s.turn).toBe(200);
    for (const cmd of [{ c: 'wait' }, { c: 'step', dx: 1, dy: 0 }, { c: 'stop' }, { c: 'refuse' }, { c: 'leave' }, { c: 'stab' }, { c: 'bind' }, { c: 'crawl', dx: 1, dy: 0 }, { c: 'light' }, { c: 'followParty' }] as Command[]) {
      expect(refusal(s, cmd), cmd.c).toBe('fight.refuse.ended');
      expect(applyCommand(s, cmd)).toBe(false);
    }
    expect(TEXT['fight.refuse.ended']).toBeDefined();
    expect(hashState(s)).toBe(before);
    expect([canAct(s), canStir(s), hirelingBusy(s)]).toEqual([false, false, false]);
    // A run asked to go on past the end stops there.
    expect(run(s, [{ at: 200, cmd: { c: 'wait' } }], 400).turn).toBe(200);
  });
});

describe('replay with the new commands', () => {
  /** A fight set by hand, the same every time: a tapper beside the hireling in the gallery, a leg wound to bind. */
  function build(down: boolean): GameState {
    const { s, h } = arena();
    partyAside(s);
    moveTo(h, 3, 22);
    // It stands still (busy for good) and has been seen already (no first sight's fear to slow the binding), so the
    // commands meet the fight as set and not a hunting tapper's.
    const t = addCreature(s, 'tapper', 4, 23);
    t.rest = 100000;
    creatureOf(s, t.id)!.seenBy.push(h.id);
    hurt(s, h, 'leftLeg', GRADE.wound);
    if (down) hurt(s, h, 'rightLeg', GRADE.wound);
    return s;
  }

  it('the same commands on the same turns give the same hash, standing and down', () => {
    const knifeId = build(false).items.find((i) => i.kind === 'knife')!.id;
    const standing: Recorded[] = [
      { at: 0, cmd: { c: 'draw', item: knifeId } },
      { at: 1, cmd: { c: 'stab' } },
      { at: 2, cmd: { c: 'stab', body: 4 } },
      { at: 3, cmd: { c: 'stab' } },
      { at: 4, cmd: { c: 'bind' } },
      { at: 12, cmd: { c: 'take', item: 0 } },
      { at: 14, cmd: { c: 'step', dx: -1, dy: 0 } },
      { at: 17, cmd: { c: 'step', dx: -1, dy: 0 } },
      { at: 20, cmd: { c: 'step', dx: -1, dy: 0 } },
      { at: 23, cmd: { c: 'leave' } },
    ];
    const a = run(build(false), standing, 40);
    const b = run(build(false), standing, 40);
    expect(hashState(a)).toBe(hashState(b));
    // Every one of them was taken: struck at three times, bound, and out by the mouth.
    expect(a.bodies[0]!.wounds[0]!.bound).toBe(true);
    expect(a.end).toMatchObject({ kind: 'alone', turns: 23 });
    expect(a.turn).toBe(23);
    expect(hashState(a)).not.toBe(hashState(run(build(false), standing.slice(0, 3), 40)));

    const lying: Recorded[] = [
      { at: 0, cmd: { c: 'crawl', dx: -1, dy: 0 } },
      { at: 4, cmd: { c: 'bind' } },
      { at: 10, cmd: { c: 'bind' } },
      { at: 16, cmd: { c: 'crawl', dx: -1, dy: 0 } },
      { at: 20, cmd: { c: 'crawl', dx: -1, dy: 0 } },
      { at: 24, cmd: { c: 'leave' } },
    ];
    const c = run(build(true), lying, 60);
    const d = run(build(true), lying, 60);
    expect(hashState(c)).toBe(hashState(d));
    expect(c.bodies[0]!.wounds.map((w) => w.bound)).toEqual([true, true]);
    expect(c.end).toMatchObject({ kind: 'alone', turns: 24 });
  });
});
