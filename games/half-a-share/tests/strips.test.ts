// The strips' pictures (M0 item 12, SPEC 12.7), as data: what the bearer's picture shows of the hireling's hands,
// hook, belt, pack, and body, and what each of the party's faces shows, worked out from the state (ui/strips.ts); what
// is remembered of a member's wounds when the hireling can't see them; and the pictures themselves and a face's shape
// for the light, on a stand-in for a canvas (render/bearer.ts, render/faces.ts).

import { describe, expect, it } from 'vitest';
import { BODY, FEAR, GRADE, type Grade, PLACES } from '../src/content/body.ts';
import { BURN, FUEL } from '../src/content/flames.ts';
import { FLAME_LOOK, SEE, STRIP_LOOK } from '../src/content/light.ts';
import { KINDS } from '../src/content/deep.ts';
import { BEARER_ART, BEARER_PARTS, type Bearer, drawBearer } from '../src/render/bearer.ts';
import { LOOKS } from '../src/render/bodies.ts';
import { drawFace, type Face, FACE_ART, facePixels, faceRelief } from '../src/render/faces.ts';
import { type Body, hurt, inHand, type Item } from '../src/sim/body.ts';
import { applyCommand, type Command, hirelingBusy, refusal } from '../src/sim/commands.ts';
import { addCreature } from '../src/sim/creatures.ts';
import { hirelingBody } from '../src/sim/hireling.ts';
import { fieldOf, gutterOf, seen, sightOf, stretchOf } from '../src/sim/light.ts';
import { newGame } from '../src/sim/newGame.ts';
import { giveOrder } from '../src/sim/orders.ts';
import { partyNow } from '../src/sim/party.ts';
import type { GameState } from '../src/sim/state.ts';
import { hashState, step } from '../src/sim/step.ts';
import { bearerOf, createFaces } from '../src/ui/strips.ts';

/** A run with the party standing where it starts and no creatures; the hireling strong enough not to be heavy. */
function start(): { s: GameState; me: Body; torch: Item } {
  const s = newGame({ seed: 'strips', creatures: false });
  s.party.halt = 100000;
  const me = hirelingBody(s);
  me.attrs.strength = 8;
  return { s, me, torch: inHand(s, me.id, 0)! };
}

/** Apply a command and play its turns out. */
function act(s: GameState, cmd: Command): void {
  expect(applyCommand(s, cmd), `${JSON.stringify(cmd)}: ${refusal(s, cmd)}`).toBe(true);
  for (let n = 0; hirelingBusy(s) && n < 50; n++) step(s);
}

/** Take a thing from the belt or pack into the free hand. */
function drawn(s: GameState, kind: Item['kind']): Item {
  const it = s.items.find((x) => x.kind === kind && (x.at.on === 'pack' || x.at.on === 'belt'))!;
  act(s, { c: 'draw', item: it.id });
  return it;
}

/** Put a body on a tile, standing there since before this turn. */
function put(b: Body, at: { x: number; y: number }): void {
  Object.assign(b, { x: at.x, y: at.y, px: at.x, py: at.y, moved: -1, stride: 1 });
}

/** A walkable tile no light reaches, far from the hireling. */
function darkTile(s: GameState): { x: number; y: number } {
  const field = fieldOf(s);
  const l = s.level;
  for (let i = l.kind.length - 1; i >= 0; i--) if (KINDS[l.kind[i]!]!.walk && field.total[i] === 0) return { x: i % l.w, y: Math.floor(i / l.w) };
  throw new Error('no dark tile');
}

/** A stand-in for a canvas's context: it keeps what is put on it. */
function canvas(): { g: CanvasRenderingContext2D; rgba(): Uint8ClampedArray } {
  let got = new Uint8ClampedArray(0);
  const g = {
    createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: (img: { data: Uint8ClampedArray }) => {
      got = img.data.slice();
    },
  };
  return { g: g as unknown as CanvasRenderingContext2D, rgba: () => got };
}

describe("the bearer's hands", () => {
  it('at the start: a torch burning in the left hand, carried, whole; the right hand empty; nothing on the hook', () => {
    const { s, torch } = start();
    const b = bearerOf(s);
    expect(b.hands[0]).toEqual({ thing: { id: torch.id, kind: 'torch', left: 1, flame: { lit: true, step: 'full', height: 'carried', hood: 'open', wick: 'ordinary', gutter: 0, shrunk: 0 } }, weak: false });
    expect(b.hands[1]).toEqual({ thing: null, weak: false });
    expect(b.hook).toBeNull();
  });

  it('held high, carried, and low', () => {
    const { s, torch } = start();
    act(s, { c: 'raise', item: torch.id });
    expect(bearerOf(s).hands[0].thing!.flame!.height).toBe('high');
    act(s, { c: 'lower', item: torch.id });
    expect(bearerOf(s).hands[0].thing!.flame!.height).toBe('carried');
    act(s, { c: 'lower', item: torch.id });
    expect(bearerOf(s).hands[0].thing!.flame!.height).toBe('low');
  });

  it('a candle in the other hand, unlit and then lit: two flames in hand', () => {
    const { s, torch } = start();
    const candle = drawn(s, 'candle');
    expect(bearerOf(s).hands[1].thing).toMatchObject({ id: candle.id, kind: 'candle', left: 1, flame: { lit: false, step: 'full' } });
    act(s, { c: 'lightFrom', item: candle.id, from: torch.id });
    const b = bearerOf(s);
    expect(b.hands.map((h) => [h.thing!.kind, h.thing!.flame!.lit])).toEqual([['torch', true], ['candle', true]]);
  });

  it('a lantern: lit, its hood open, at a slit, and shut, its wick down, ordinary, and up; on the hook', () => {
    const { s, torch } = start();
    const lantern = drawn(s, 'lantern');
    const shown = () => bearerOf(s).hands[1].thing!.flame!;
    expect(shown()).toMatchObject({ lit: false, hood: 'open', wick: 'ordinary' });
    act(s, { c: 'lightFrom', item: lantern.id, from: torch.id });
    expect(shown().lit).toBe(true);
    for (const hood of ['slit', 'dark', 'open'] as const) {
      act(s, { c: 'hood', item: lantern.id, hood });
      expect(shown().hood).toBe(hood);
    }
    for (const wick of ['down', 'up', 'ordinary'] as const) {
      act(s, { c: 'wick', item: lantern.id, wick });
      expect(shown().wick).toBe(wick);
    }
    act(s, { c: 'raise', item: lantern.id });
    act(s, { c: 'hang', item: lantern.id });
    const b = bearerOf(s);
    expect(b.hands[1].thing).toBeNull();
    // On the hook it isn't held at any height.
    expect(b.hook).toMatchObject({ id: lantern.id, kind: 'lantern', flame: { lit: true, height: 'carried' } });
  });

  it("the life's step for each, and what is left as a share", () => {
    const { s, torch } = start();
    const full = FUEL.torch * BURN;
    const shown = () => bearerOf(s).hands[0].thing!;
    for (const [life, step] of [[full, 'full'], [full * 0.7, 'most'], [full * 0.4, 'half'], [full * 0.2, 'low'], [stretchOf('torch') / 2, 'guttering']] as const) {
      torch.life = life;
      expect(shown().flame!.step).toBe(step);
      expect(shown().left).toBeCloseTo(life / full);
    }
    // Guttering as the sim has it.
    expect(shown().flame!.gutter).toBe(gutterOf('torch', torch.life!));
    expect(shown().flame!.gutter).toBeGreaterThan(0);
    torch.lit = false;
    expect(shown().flame).toMatchObject({ lit: false, step: 'end', gutter: 0 });
    torch.life = 0;
    expect(shown()).toMatchObject({ left: 0, flame: { step: 'spent' } });
    // A lantern out of oil.
    const lantern = drawn(s, 'lantern');
    lantern.life = 0;
    expect(bearerOf(s).hands[1].thing).toMatchObject({ kind: 'lantern', left: 0, flame: { lit: false, step: 'empty' } });
  });

  it('a flame drawn on is shrunk, and one in shaking hands gutters, as the Deep draws them', () => {
    const { s, me, torch } = start();
    torch.shrunk = 40;
    expect(bearerOf(s).hands[0].thing!.flame!.shrunk).toBe(40);
    me.fear = FEAR.shaking;
    expect(bearerOf(s).hands[0].thing!.flame!.gutter).toBe(FLAME_LOOK.shaking.gutter);
  });

  it('a wound to the arm drops the torch: that hand is empty and weak', () => {
    const { s, me, torch } = start();
    hurt(s, me, 'leftArm', GRADE.wound);
    expect(torch.at.on).toBe('floor');
    const b = bearerOf(s);
    expect(b.hands[0]).toEqual({ thing: null, weak: true });
    expect(b.hands[1]).toEqual({ thing: null, weak: false });
    expect(b.marks.leftArm).toEqual({ open: GRADE.wound, bound: 0, bleeds: true });
  });

  it('anything else in a hand is shown as what it is', () => {
    const { s } = start();
    const knife = drawn(s, 'knife');
    expect(bearerOf(s).hands[1].thing).toEqual({ id: knife.id, kind: 'knife', left: null, flame: null });
  });
});

describe('the belt and the spare light', () => {
  it("the belt's things and the pack's lights, each once", () => {
    const { s } = start();
    const b = bearerOf(s);
    expect(b.belt.map((t) => t.kind)).toEqual(['knife', 'chalk', 'flint', 'oil']);
    expect(b.belt[3]).toMatchObject({ left: 1, flame: null });
    // Not the rope, the bread, the water, or the party's sack.
    expect(b.spare.map((t) => [t.kind, t.flame!.lit, t.left])).toEqual([['torch', false, 1], ['candle', false, 1], ['lantern', false, 1]]);
    const all = [...b.hands.map((h) => h.thing), b.hook, ...b.belt, ...b.spare].filter((t) => t !== null).map((t) => t.id);
    expect(new Set(all).size).toBe(all.length);
  });

  it('a thing taken in hand leaves the pack, and comes back when stowed', () => {
    const { s } = start();
    const lantern = drawn(s, 'lantern');
    let b = bearerOf(s);
    expect(b.spare.map((t) => t.kind)).toEqual(['torch', 'candle']);
    expect(b.hands[1].thing!.id).toBe(lantern.id);
    act(s, { c: 'stow', hand: 1 });
    b = bearerOf(s);
    expect(b.spare.map((t) => t.kind)).toEqual(['torch', 'candle', 'lantern']);
    expect(b.hands[1].thing).toBeNull();
    // A flask poured out is still on the belt, empty.
    s.items.find((it) => it.kind === 'oil')!.life = 0;
    expect(bearerOf(s).belt[3]).toMatchObject({ kind: 'oil', left: 0 });
  });
});

describe("the figure's marks", () => {
  it('each wound at its place, by its grade', { timeout: 20000 }, () => {
    for (const place of PLACES) {
      for (const grade of [GRADE.graze, GRADE.wound, GRADE.grave]) {
        const { s, me } = start();
        hurt(s, me, place, grade);
        const marks = bearerOf(s).marks;
        for (const p of PLACES) expect(marks[p], `${grade} to ${place}: ${p}`).toEqual(p === place ? { open: grade, bound: 0, bleeds: true } : { open: 0, bound: 0, bleeds: false });
      }
    }
  });

  it('a bound wound is bound, and no longer bleeds; the worst of each in a place; an old graze has stopped', () => {
    const { s, me } = start();
    me.attrs.endurance = 9;
    hurt(s, me, 'leftLeg', GRADE.wound);
    hurt(s, me, 'leftLeg', GRADE.graze);
    expect(bearerOf(s).marks.leftLeg).toEqual({ open: GRADE.wound, bound: 0, bleeds: true });
    me.wounds[0]!.bound = true;
    expect(bearerOf(s).marks.leftLeg).toEqual({ open: GRADE.graze, bound: GRADE.wound, bleeds: true });
    me.wounds[1]!.age = BODY.grazeBleeds;
    expect(bearerOf(s).marks.leftLeg).toEqual({ open: GRADE.graze, bound: GRADE.wound, bleeds: false });
  });

  it('winded, afraid, bled, and loaded, as the sim has them', () => {
    const { s, me } = start();
    const calm = bearerOf(s);
    expect(calm).toMatchObject({ id: me.id, winded: false, fear: 0, blood: 1, heavy: false, down: false, cold: false, dead: false });
    me.winded = true;
    const winded = bearerOf(s);
    expect(winded.winded).toBe(true);
    expect(winded.breath.every).toBeLessThan(calm.breath.every);
    me.winded = false;
    for (const [fear, shown] of [[1, 1], [FEAR.shaking, 2], [FEAR.terrified, 3]] as const) {
      me.fear = fear;
      expect(bearerOf(s).fear).toBe(shown);
    }
    me.blood = BODY.blood * 0.4;
    expect(bearerOf(s).blood).toBeCloseTo(0.4);
    // The kit is heavy for the weak.
    me.attrs.strength = 3;
    expect(bearerOf(s).heavy).toBe(true);
  });

  it('down, out cold, and dead, with both hands empty', () => {
    let { s, me } = start();
    hurt(s, me, 'body', GRADE.grave);
    expect(bearerOf(s)).toMatchObject({ down: true, cold: false, dead: false, hands: [{ thing: null }, { thing: null }] });
    ({ s, me } = start());
    hurt(s, me, 'head', GRADE.grave);
    expect(bearerOf(s)).toMatchObject({ down: true, cold: true, dead: false });
    // Bled out.
    me.blood = 1;
    step(s);
    expect(bearerOf(s)).toMatchObject({ down: true, dead: true, blood: 0 });
  });
});

describe("the party's faces", () => {
  it('one each, in their order, who they are, with what they think of the hireling', () => {
    const { s } = start();
    s.party.members[0]!.opinion = 70;
    s.party.members[1]!.opinion = 50;
    s.party.members[2]!.opinion = 30;
    const faces = createFaces(s).faces();
    expect(faces.map((f) => [f.id, f.who, f.mood])).toEqual([[1, 'aldith', 'well'], [2, 'bram', 'plain'], [3, 'ivaine', 'sour']]);
    for (const f of faces) expect(f).toMatchObject({ up: false, pain: 0, fight: false, struck: 0, down: false, cold: false, dead: false, speaks: false });
  });

  it('how well each sees is as the sim has it now, seen by the hireling or not', () => {
    const { s } = start();
    const strip = createFaces(s);
    const look = () => strip.turned(fieldOf(s), sightOf(s, 0));
    expect(strip.faces().map((f) => f.seeing)).toEqual(partyNow(s).map((m) => m.seeing));
    put(s.bodies[2]!, darkTile(s));
    look();
    expect(strip.faces().map((f) => f.seeing)).toEqual(partyNow(s).map((m) => m.seeing));
    expect(strip.faces()[1]!.seeing).toBe('none');
  });

  it('hurt by the worst wound, with each place marked; bound; out cold; dead; gone up', () => {
    const { s } = start();
    const strip = createFaces(s);
    const look = () => strip.turned(fieldOf(s), sightOf(s, 0));
    const [aldith, bram, ivaine] = [s.bodies[1]!, s.bodies[2]!, s.bodies[3]!];
    hurt(s, aldith, 'leftLeg', GRADE.graze);
    hurt(s, aldith, 'rightArm', GRADE.wound);
    look();
    expect(strip.faces()[0]).toMatchObject({ pain: GRADE.wound, marks: { leftLeg: { open: GRADE.graze }, rightArm: { open: GRADE.wound, bound: 0, bleeds: true } } });
    aldith.wounds[1]!.bound = true;
    look();
    expect(strip.faces()[0]).toMatchObject({ pain: GRADE.wound, marks: { rightArm: { open: 0, bound: GRADE.wound, bleeds: false } } });
    hurt(s, bram, 'head', GRADE.grave);
    look();
    expect(strip.faces()[1]).toMatchObject({ pain: GRADE.grave, down: true, cold: true, dead: false });
    bram.blood = 1;
    step(s);
    look();
    expect(strip.faces()[1]).toMatchObject({ down: true, dead: true });
    expect(ivaine.wounds).toEqual([]);
    s.party.members[2]!.up = true;
    look();
    expect(strip.faces()[2]!.up).toBe(true);
  });

  it("whoever's order stands is the one marked", () => {
    const { s } = start();
    const strip = createFaces(s);
    giveOrder(s, 'light', s.bodies[2]!, 'party.stop.order');
    strip.turned(fieldOf(s), sightOf(s, 0));
    expect(strip.faces().map((f) => f.speaks)).toEqual([false, true, false]);
    s.party.order = null;
    strip.turned(fieldOf(s), sightOf(s, 0));
    expect(strip.faces().map((f) => f.speaks)).toEqual([false, false, false]);
  });

  it("a wound given out of the hireling's sight isn't on the face until they are seen again; nor a binding", () => {
    const { s } = start();
    const strip = createFaces(s);
    const look = () => strip.turned(fieldOf(s), sightOf(s, 0));
    const bram = s.bodies[2]!;
    const home = { x: bram.x, y: bram.y };
    const seenNow = () => seen(fieldOf(s), sightOf(s, 0), bram.y * s.level.w + bram.x);
    expect(seenNow()).toBe(true);
    put(bram, darkTile(s));
    expect(seenNow()).toBe(false);
    hurt(s, bram, 'body', GRADE.wound);
    look();
    // Unhurt, for all the hireling knows; that he can't see is told as it is.
    expect(strip.faces()[1]).toMatchObject({ pain: 0, seeing: 'none', marks: { body: { open: 0, bound: 0 } } });
    put(bram, home);
    look();
    expect(strip.faces()[1]).toMatchObject({ pain: GRADE.wound, marks: { body: { open: GRADE.wound, bleeds: true } } });
    // Bound out of sight: still open on the face, till seen.
    put(bram, darkTile(s));
    bram.wounds[0]!.bound = true;
    look();
    expect(strip.faces()[1]!.marks.body).toMatchObject({ open: GRADE.wound, bound: 0 });
    put(bram, home);
    look();
    expect(strip.faces()[1]!.marks.body).toMatchObject({ open: 0, bound: GRADE.wound });
  });

  it('seen to take a wound, they are counted struck once for it; a wound taken out of sight is never counted', () => {
    const { s } = start();
    const strip = createFaces(s);
    const look = () => strip.turned(fieldOf(s), sightOf(s, 0));
    const [aldith, bram] = [s.bodies[1]!, s.bodies[2]!];
    hurt(s, aldith, 'leftArm', GRADE.graze);
    look();
    expect(strip.faces().map((f) => f.struck)).toEqual([1, 0, 0]);
    // Looked at again in the same turn, and in later ones: still the one.
    look();
    step(s);
    look();
    expect(strip.faces()[0]!.struck).toBe(1);
    hurt(s, aldith, 'body', GRADE.graze);
    look();
    expect(strip.faces()[0]!.struck).toBe(2);
    // Out of sight: the wound shows when he is seen again, with no flinch for it.
    const home = { x: bram.x, y: bram.y };
    put(bram, darkTile(s));
    hurt(s, bram, 'body', GRADE.wound);
    look();
    put(bram, home);
    look();
    expect(strip.faces()[1]).toMatchObject({ struck: 0, pain: GRADE.wound });
    // Already hurt when the strip is made: nothing to flinch at.
    expect(createFaces(s).faces().map((f) => f.struck)).toEqual([0, 0, 0]);
  });

  it('a face is set for a fight while a creature they see is near them, and they are on their feet in the hireling\'s sight', () => {
    const { s } = start();
    const strip = createFaces(s);
    const look = () => strip.turned(fieldOf(s), sightOf(s, 0));
    const aldith = s.bodies[1]!;
    expect(strip.faces().map((f) => f.fight)).toEqual([false, false, false]);
    // A tapper on a lit tile beside her that she sees.
    const field = fieldOf(s);
    const sight = sightOf(s, aldith.id);
    const l = s.level;
    let at: { x: number; y: number } | null = null;
    for (let dy = -2; dy <= 2 && !at; dy++) {
      for (let dx = -2; dx <= 2 && !at; dx++) {
        const [x, y] = [aldith.x + dx, aldith.y + dy];
        const i = y * l.w + x;
        if (KINDS[l.kind[i]!]!.walk && seen(field, sight, i) && !s.bodies.some((b) => b.x === x && b.y === y)) at = { x, y };
      }
    }
    const tapper = addCreature(s, 'tapper', at!.x, at!.y);
    look();
    expect(strip.faces()[0]!.fight).toBe(true);
    // Down, she isn't; nor with the creature gone off into the dark.
    aldith.down = true;
    look();
    expect(strip.faces()[0]!.fight).toBe(false);
    aldith.down = false;
    put(tapper, darkTile(s));
    look();
    expect(strip.faces().map((f) => f.fight)).toEqual([false, false, false]);
    // In the dark herself, with it beside her: nothing of it on her face.
    put(aldith, darkTile(s));
    look();
    expect(strip.faces()[0]).toMatchObject({ fight: false, seeing: 'none' });
  });

  it('a fresh strip has already looked: someone hurt in plain sight is hurt on it at once', () => {
    const { s } = start();
    hurt(s, s.bodies[1]!, 'head', GRADE.graze);
    expect(createFaces(s).faces()[0]).toMatchObject({ pain: GRADE.graze, marks: { head: { open: GRADE.graze } } });
  });

  it("the light the hireling's sight is judged by is the field's: nobody is seen with every flame out, away from the day", () => {
    const { s, me, torch } = start();
    const strip = createFaces(s);
    // Deep in, with the torch out: the three beside the hireling, in the dark.
    const deep = darkTile(s);
    put(me, deep);
    for (const id of [1, 2, 3]) put(s.bodies[id]!, deep);
    torch.lit = false;
    expect(fieldOf(s).total[deep.y * s.level.w + deep.x]!).toBeLessThan(SEE);
    hurt(s, s.bodies[1]!, 'head', GRADE.wound);
    strip.turned(fieldOf(s), sightOf(s, 0));
    expect(strip.faces()[0]).toMatchObject({ pain: 0, seeing: 'none' });
  });
});

describe('reading the state changes nothing', () => {
  it("the hash is the same after the strips' data, last seen, and the pictures", () => {
    const { s, me } = start();
    hurt(s, me, 'leftLeg', GRADE.graze);
    hurt(s, s.bodies[1]!, 'body', GRADE.wound);
    const before = hashState(s);
    const strip = createFaces(s);
    strip.turned(fieldOf(s), sightOf(s, 0));
    const { g } = canvas();
    drawBearer(g, bearerOf(s), 1234, false);
    for (const f of strip.faces()) {
      drawFace(g, f, 1234, false);
      faceRelief(f);
    }
    expect(hashState(s)).toBe(before);
  });
});

// ---- The pictures ----

const NONE = { open: 0, bound: 0, bleeds: false } as const;
const face = (who: Face['who'], over: Partial<Face> = {}): Face => ({
  id: 1,
  who,
  up: false,
  mood: 'plain',
  seeing: 'well',
  marks: { head: NONE, leftArm: NONE, rightArm: NONE, body: NONE, leftLeg: NONE, rightLeg: NONE },
  pain: 0,
  fight: false,
  struck: 0,
  down: false,
  cold: false,
  dead: false,
  speaks: false,
  ...over,
});
const WHO = ['aldith', 'bram', 'ivaine'] as const;
/** Marks for one wound to the body of that grade, open or bound. */
const bodyHurt = (g: Grade, bound = false): Face['marks'] => ({ ...face('bram').marks, body: bound ? { open: 0, bound: g, bleeds: false } : { open: g, bound: 0, bleeds: true } });
const opaque = (rgba: Uint8ClampedArray) => Array.from({ length: rgba.length / 4 }, (_, i) => rgba[i * 4 + 3]!);

describe("the bearer's picture", () => {
  /** The picture's rows that have anything in them, within these columns. */
  const rowsIn = (rgba: Uint8ClampedArray, [x0, x1]: readonly [number, number]) => {
    const rows: number[] = [];
    for (let y = 0; y < BEARER_ART.h; y++) for (let x = x0; x <= x1; x++) if (rgba[(y * BEARER_ART.w + x) * 4 + 3]! > 0 && !rows.includes(y)) rows.push(y);
    return rows;
  };
  const drawnOf = (b: Bearer, t = 0, calm = true) => {
    const c = canvas();
    drawBearer(c.g, b, t, calm);
    return c.rgba();
  };

  it('is its own size, every pixel clear or solid', () => {
    const rgba = drawnOf(bearerOf(start().s));
    expect(rgba.length).toBe(BEARER_ART.w * BEARER_ART.h * 4);
    expect(new Set(opaque(rgba))).toEqual(new Set([0, 255]));
  });

  it("a torch's length is its life: whole, at half, and a stub are each plainly shorter than the last", () => {
    const { s, torch } = start();
    const full = FUEL.torch * BURN;
    const top = (life: number) => {
      torch.life = life;
      torch.lit = false;
      return Math.min(...rowsIn(drawnOf(bearerOf(s)), [BEARER_PARTS.left[0], 20]));
    };
    const [whole, half, stub, spent] = [top(full), top(full / 2), top(stretchOf('torch') / 2), top(0)];
    expect(half - whole).toBeGreaterThanOrEqual(4);
    expect(stub - half).toBeGreaterThanOrEqual(4);
    expect(spent).toBeGreaterThan(stub);
  });

  it('held high the flame is over the head, held low it is under the shoulders', () => {
    const { s, torch } = start();
    const top = () => Math.min(...rowsIn(drawnOf(bearerOf(s)), [BEARER_PARTS.left[0], 20]));
    const carried = top();
    act(s, { c: 'raise', item: torch.id });
    const high = top();
    act(s, { c: 'lower', item: torch.id });
    act(s, { c: 'lower', item: torch.id });
    const low = top();
    expect(carried - high).toBeGreaterThanOrEqual(4);
    expect(low - carried).toBeGreaterThanOrEqual(4);
    expect(high).toBeGreaterThanOrEqual(0);
  });

  it('the hook, the belt, and the spare light keep to their own columns: emptied, nothing left of the hook changes', () => {
    const { s } = start();
    const lantern = drawn(s, 'lantern');
    act(s, { c: 'hang', item: lantern.id });
    drawn(s, 'candle');
    const full = drawnOf(bearerOf(s));
    // With the belt and the pack emptied and the hook bare, their parts change and no other does.
    for (const it of s.items) if (it.at.on === 'belt' || it.at.on === 'pack' || it.at.on === 'hook') it.at = { on: 'floor', x: 0, y: 0 };
    const bare = drawnOf(bearerOf(s));
    for (let i = 0; i < full.length; i++) if (full[i] !== bare[i]) expect((i >> 2) % BEARER_ART.w, 'a column that changed').toBeGreaterThanOrEqual(70);
    // A clear column at the picture's left edge and between the hook and the belt.
    for (const x of [0, BEARER_PARTS.belt[0] - 1]) expect(rowsIn(full, [x, x]), `column ${x}`).toEqual([]);
  });

  it("each part's thing keeps to its part, however held and however many: only the arm crosses from the figure to a hand", () => {
    const { s } = start();
    const base: Bearer = { ...bearerOf(s), hands: [{ thing: null, weak: false }, { thing: null, weak: false }], hook: null, belt: [], spare: [] };
    const bare = drawnOf(base);
    /** The first and last columns where the picture differs from the bare figure's. */
    const span = (b: Bearer) => {
      const rgba = drawnOf(b);
      const xs: number[] = [];
      for (let i = 0; i < rgba.length; i++) if (rgba[i] !== bare[i]) xs.push((i >> 2) % BEARER_ART.w);
      return [Math.min(...xs), Math.max(...xs)];
    };
    let id = 100;
    const flame = (kind: 'torch' | 'candle' | 'lantern', height: 'high' | 'carried' | 'low' = 'carried', lit = true): NonNullable<Bearer['hook']> => ({ id: id++, kind, left: 1, flame: { lit, step: 'full', height, hood: 'open', wick: 'up', gutter: 0, shrunk: 0 } });
    const thing = (kind: Item['kind']): NonNullable<Bearer['hook']> => ({ id: id++, kind, left: kind === 'oil' ? 1 : null, flame: null });
    const { left, figure, right, belt, spare } = BEARER_PARTS;
    for (const kind of ['torch', 'candle', 'lantern'] as const) {
      for (const height of ['high', 'carried', 'low'] as const) {
        const [l0, l1] = span({ ...base, hands: [{ thing: flame(kind, height), weak: false }, base.hands[1]] });
        expect(l0, `${kind} ${height}, left`).toBeGreaterThan(left[0]);
        expect(l1, `${kind} ${height}, left`).toBeLessThanOrEqual(figure[1]);
        const [r0, r1] = span({ ...base, hands: [base.hands[0], { thing: flame(kind, height), weak: false }] });
        expect(r0, `${kind} ${height}, right`).toBeGreaterThanOrEqual(figure[0]);
        // Clear of the hook.
        expect(r1, `${kind} ${height}, right`).toBeLessThan(70);
      }
    }
    for (const kind of ['knife', 'chalk', 'flint', 'rope', 'bread', 'water', 'sack', 'oil'] as const) {
      expect(span({ ...base, hands: [{ thing: thing(kind), weak: false }, base.hands[1]] })[0], kind).toBeGreaterThan(left[0]);
      expect(span({ ...base, hands: [base.hands[0], { thing: thing(kind), weak: false }] })[1], kind).toBeLessThan(70);
    }
    const hooked = span({ ...base, hook: flame('lantern') });
    expect(hooked[0]).toBeGreaterThanOrEqual(70);
    expect(hooked[1]).toBeLessThanOrEqual(right[1]);
    const crowded = span({ ...base, belt: [thing('knife'), thing('chalk'), thing('flint'), thing('oil'), thing('oil'), flame('candle', 'carried', false), thing('water'), thing('rope')] });
    expect(crowded[0]).toBeGreaterThanOrEqual(belt[0]);
    expect(crowded[1]).toBeLessThanOrEqual(belt[1]);
    const stuffed = span({ ...base, spare: [flame('torch'), flame('torch'), flame('torch'), flame('candle'), flame('candle'), flame('lantern'), flame('lantern'), thing('oil'), thing('oil')].map((t) => ({ ...t, flame: t.flame && { ...t.flame, lit: false } })) });
    expect(stuffed[0]).toBeGreaterThanOrEqual(spare[0]);
    expect(stuffed[1]).toBeLessThanOrEqual(spare[1]);
  });

  it('lying, down or dead, it is low and its hands are gone', () => {
    const { s, me } = start();
    hurt(s, me, 'body', GRADE.grave);
    const rgba = drawnOf(bearerOf(s));
    expect(Math.min(...rowsIn(rgba, [BEARER_PARTS.left[0], BEARER_PARTS.right[0] + 13]))).toBeGreaterThan(BEARER_ART.h / 2);
  });

  it('calm, it is the same picture every frame; otherwise the flame moves, and a shaking figure with it', () => {
    const { s, me } = start();
    const b = bearerOf(s);
    const frames = (x: Bearer, calm: boolean) => new Set([0, 130, 260, 390, 520, 650, 780, 2600].map((t) => drawnOf(x, t, calm).join()));
    expect(frames(b, true).size).toBe(1);
    expect(frames(b, false).size).toBeGreaterThan(1);
    me.fear = FEAR.terrified;
    me.winded = true;
    expect(frames(bearerOf(s), true).size).toBe(1);
    // Unlit and calm in body, only breath moves it: not at every frame.
    me.fear = 0;
    me.winded = false;
    inHand(s, me.id, 0)!.lit = false;
    const quiet = frames(bearerOf(s), false).size;
    expect(quiet).toBeGreaterThan(1);
    expect(quiet).toBeLessThan(4);
    // The dead are still.
    me.dead = true;
    me.down = true;
    expect(frames(bearerOf(s), false).size).toBe(1);
  });

  it('every state it shows changes its pixels', () => {
    const { s, me, torch } = start();
    const seenSoFar = new Set<string>();
    const fresh = (what: string) => {
      const k = drawnOf(bearerOf(s)).join();
      expect(seenSoFar.has(k), what).toBe(false);
      seenSoFar.add(k);
    };
    fresh('the start');
    torch.life = FUEL.torch * BURN * 0.5;
    fresh('half a torch');
    torch.shrunk = 80;
    fresh('shrunk');
    torch.shrunk = 0;
    torch.life = stretchOf('torch') / 4;
    fresh('guttering');
    me.blood = 30;
    fresh('bled');
    me.attrs.strength = 3;
    fresh('heavy');
    const lantern = drawn(s, 'lantern');
    fresh('a lantern in hand');
    for (const hood of ['slit', 'dark'] as const) {
      lantern.trim!.hood = hood;
      fresh(`hood ${hood}`);
    }
    for (const wick of ['down', 'up'] as const) {
      lantern.trim!.wick = wick;
      fresh(`wick ${wick}`);
    }
    lantern.life = lantern.life! / 2;
    fresh('half its oil');
    for (const place of PLACES) {
      for (const grade of [GRADE.graze, GRADE.wound, GRADE.grave]) {
        me.wounds = [{ place, grade, bound: false, age: 99, by: -1 }];
        fresh(`${grade} to ${place}`);
        me.wounds[0]!.bound = true;
        fresh(`${grade} to ${place}, bound`);
      }
    }
  });
});

describe('a face', () => {
  it('is its own size, every pixel clear or solid; gone up, all clear', () => {
    for (const who of WHO) {
      const rgba = facePixels(face(who), 0, true);
      expect(rgba.length).toBe(FACE_ART.w * FACE_ART.h * 4);
      expect(new Set(opaque(rgba))).toEqual(new Set([0, 255]));
      expect(new Set(opaque(facePixels(face(who, { up: true }), 0, true)))).toEqual(new Set([0]));
      const c = canvas();
      drawFace(c.g, face(who), 0, true);
      expect([...c.rgba()]).toEqual([...rgba]);
    }
  });

  it("is in the colours of its figure in the Deep: the hair or the cap, and the coat", () => {
    const has = (rgba: Uint8ClampedArray, c: readonly number[]) => opaque(rgba).some((a, i) => a > 0 && rgba[i * 4] === c[0] && rgba[i * 4 + 1] === c[1] && rgba[i * 4 + 2] === c[2]);
    for (const who of WHO) {
      const rgba = facePixels(face(who), 0, true);
      expect(has(rgba, LOOKS[who].coat), `${who}'s coat`).toBe(true);
      expect(has(rgba, LOOKS[who].head(0.04, 0)!), `${who}'s crown`).toBe(true);
    }
  });

  it('how well they see changes no pixel: the light is not drawn here', () => {
    for (const who of WHO) {
      const well = facePixels(face(who), 0, true).join();
      for (const seeing of ['poorly', 'none'] as const) expect(facePixels(face(who, { seeing }), 0, true).join()).toBe(well);
    }
  });

  /** A face hurt somewhere (not the head): its worst wound of that grade, open or bound. */
  const hurtAt = (g: Grade, bound = false): Partial<Face> => ({ pain: g, marks: bodyHurt(g, bound) });

  it('each mood, a fight, the order, each hurt, a binding, sleep, and death are each a different face, in the same outline', () => {
    const states: Partial<Face>[] = [{ mood: 'well' }, { mood: 'plain' }, { mood: 'sour' }, { fight: true }, { speaks: true }, { fight: true, speaks: true }, hurtAt(1), hurtAt(2), hurtAt(3), hurtAt(1, true), hurtAt(2, true), hurtAt(3, true), { ...hurtAt(3), mood: 'sour' }, { cold: true }, { dead: true }];
    for (const who of WHO) {
      const pictures = states.map((st) => facePixels(face(who, st), 0, true));
      expect(new Set(pictures.map((p) => p.join())).size, who).toBe(states.length);
      // Everything is set into the head or lies on it: its outline is the same (the dead sit lower).
      for (const p of pictures.slice(0, -1)) expect(opaque(p), who).toEqual(opaque(pictures[0]!));
    }
  });

  it('a fight is over the mood, and sleep over both', () => {
    for (const who of WHO) {
      const shown = (st: Partial<Face>) => facePixels(face(who, st), 0, true).join();
      expect(shown({ fight: true, mood: 'well' })).toBe(shown({ fight: true, mood: 'sour' }));
      expect(shown({ cold: true, fight: true, mood: 'well', speaks: true })).toBe(shown({ cold: true, mood: 'sour' }));
    }
  });

  it('down, the face sits lower in its square', () => {
    for (const who of WHO) {
      const top = (st: Partial<Face>) => Math.floor(opaque(facePixels(face(who, st), 0, true)).findIndex((a) => a > 0) / FACE_ART.w);
      expect(top({ down: true }) - top({})).toBe(STRIP_LOOK.sunk);
    }
  });

  it('the three are told apart by their outlines alone', () => {
    const [a, b, i] = WHO.map((who) => opaque(facePixels(face(who), 0, true)));
    const apart = (x: number[], y: number[]) => x.filter((v, k) => v !== y[k]).length;
    for (const [x, y] of [[a, b], [a, i], [b, i]] as const) expect(apart(x!, y!)).toBeGreaterThan(120);
  });

  it('the face fills its square: the head from its top row to its bottom, and most of its width', () => {
    for (const who of WHO) {
      const solid = opaque(facePixels(face(who), 0, true));
      const rows = solid.map((a, i) => (a > 0 ? Math.floor(i / FACE_ART.w) : -1)).filter((y) => y >= 0);
      const cols = solid.map((a, i) => (a > 0 ? i % FACE_ART.w : -1)).filter((x) => x >= 0);
      expect([Math.min(...rows), Math.max(...rows)]).toEqual([0, FACE_ART.h - 1]);
      expect(Math.max(...cols) - Math.min(...cols)).toBeGreaterThanOrEqual(FACE_ART.w - 2);
    }
  });

  it('calm, it is the same picture every frame; otherwise it blinks and glances aside, the speaker speaks looking ahead, and the dead are still', { timeout: 20000 }, () => {
    // Over a minute and more, in steps shorter than a blink.
    const times = Array.from({ length: 700 }, (_, k) => k * 100);
    const frames = (f: Face, calm: boolean) => new Set(times.map((t) => facePixels(f, t, calm).join())).size;
    for (const who of WHO) {
      expect(frames(face(who), true)).toBe(1);
      // Ahead, a blink, to the left, to the right.
      expect(frames(face(who), false)).toBe(4);
      // In a fight the eyes stay ahead: only the blink.
      expect(frames(face(who, { fight: true }), false)).toBe(2);
      expect(frames(face(who, { speaks: true }), true)).toBe(1);
      // The mouth open and half shut, each with a blink.
      expect(frames(face(who, { speaks: true }), false)).toBe(4);
      expect(frames(face(who, { dead: true, down: true }), false)).toBe(1);
    }
  });

  it('seen struck, it flinches for a moment, the head knocked a pixel aside, and comes back; not when calm, out cold, or dead', () => {
    let id = 500;
    for (const who of WHO) {
      const rest = opaque(facePixels(face(who), 0, true));
      const outline = (f: Face, t: number, calm = false) => opaque(facePixels(f, t, calm));
      const f = face(who, { id: id++ });
      expect(outline(f, 1000)).toEqual(rest);
      const hit = { ...f, struck: 1 };
      const knocked = outline(hit, 1016);
      expect(knocked.filter((a, i) => a !== rest[i]).length).toBeGreaterThan(20);
      expect(outline(hit, 1016 + STRIP_LOOK.flinch - 1)).toEqual(knocked);
      expect(outline(hit, 1016 + STRIP_LOOK.flinch)).toEqual(rest);
      // The flinching face is its own: teeth and screwed eyes, not the resting face moved.
      const shifted = (rgba: Uint8ClampedArray) => new Set(Array.from({ length: rgba.length / 4 }, (_, i) => `${rgba[i * 4]},${rgba[i * 4 + 1]},${rgba[i * 4 + 2]},${rgba[i * 4 + 3]}`));
      const teeth = [...shifted(facePixels({ ...hit, struck: 2 }, 5000, false))].filter((c) => !shifted(facePixels(face(who, { id: id++ }), 0, true)).has(c));
      expect(teeth.length).toBeGreaterThan(0);
      // Again at the next wound; never when calm, out cold, or dead.
      expect(outline({ ...f, struck: 3 }, 9000)).toEqual(knocked);
      expect(outline({ ...f, struck: 4 }, 20000, true)).toEqual(rest);
      for (const st of [{ cold: true }, { dead: true }]) {
        const g = face(who, { id: id++, ...st });
        const lying = outline(g, 0);
        expect(outline({ ...g, struck: 1 }, 16)).toEqual(lying);
      }
      // A new run on the same page starts from nothing: no flinch for a count gone back.
      expect(outline({ ...f, struck: 0 }, 30000)).toEqual(rest);
    }
  });
});

describe("a face's shape for the light", () => {
  const states: Partial<Face>[] = [{}, { mood: 'sour' }, { fight: true }, { speaks: true }, { down: true }, { cold: true, down: true }, { dead: true, down: true }, { marks: bodyHurt(3), pain: 3 }, { marks: bodyHurt(2, true), pain: 2 }];

  it('is the size of the face, with a height wherever the face has a pixel and none anywhere else', () => {
    for (const who of WHO) {
      for (const st of states) {
        const f = face(who, st);
        const r = faceRelief(f);
        const solid = opaque(facePixels(f, 0, true));
        for (const a of [r.height, r.gloss, r.glint]) expect(a.length).toBe(FACE_ART.w * FACE_ART.h);
        solid.forEach((a, i) => {
          if (a === 0) expect([r.height[i], r.gloss[i], r.glint[i]], `${who} ${JSON.stringify(st)} at ${i}`).toEqual([0, 0, 0]);
          else expect(r.height[i], `${who} ${JSON.stringify(st)} at ${i}`).toBeGreaterThan(0);
        });
      }
      const gone = faceRelief(face(who, { up: true }));
      expect(Math.max(...gone.height, ...gone.gloss, ...gone.glint)).toBe(0);
    }
  });

  it('each open eye catches the light at one pixel: both awake, one with the other swollen shut, none out cold or dead', () => {
    for (const who of WHO) {
      const lit = (st: Partial<Face>) => [...faceRelief(face(who, st)).glint].map((v, i) => (v ? i % FACE_ART.w : -1)).filter((x) => x >= 0);
      for (const st of [{}, { mood: 'well' }, { mood: 'sour' }, { fight: true }, { speaks: true }, { pain: 1 }, { pain: 2 }, { down: true }] as Partial<Face>[]) {
        const xs = lit(st);
        expect(xs.length, `${who} ${JSON.stringify(st)}`).toBe(2);
        expect(xs.some((x) => x < FACE_ART.w / 2) && xs.some((x) => x >= FACE_ART.w / 2)).toBe(true);
      }
      expect(lit({ pain: 3 }).length, who).toBe(1);
      for (const st of [{ cold: true, down: true }, { dead: true, down: true }] as Partial<Face>[]) expect(lit(st), `${who} ${JSON.stringify(st)}`).toEqual([]);
    }
  });

  it('the head rounds away to its edge, the nose stands off it and the sockets lie under the brow; the eyes are wettest, steel bright, cloth and hair dry', () => {
    for (const who of WHO) {
      const f = face(who);
      const r = faceRelief(f);
      const rgba = facePixels(f, 0, true);
      const at = (x: number, y: number) => r.height[y * FACE_ART.w + x]!;
      const eye = [...r.glint].indexOf(1);
      const [ex, ey] = [eye % FACE_ART.w, Math.floor(eye / FACE_ART.w)];
      // Across the face three rows under the eyes: the nose over the cheek beside it, the cheek over the head's edge.
      const row = Array.from({ length: FACE_ART.w }, (_, x) => at(x, ey + 3));
      const first = row.findIndex((v) => v > 1);
      const nose = Math.max(...row);
      const cheek = at(ex + 1, ey + 3);
      expect(row.indexOf(nose)).toBeGreaterThan(12);
      expect(row.indexOf(nose)).toBeLessThan(19);
      expect(nose - cheek, who).toBeGreaterThan(1.5);
      expect(cheek - row[first]!, who).toBeGreaterThan(2);
      // The eye lies under the brow over it and behind the nose beside it.
      expect(at(ex, ey - 3) - at(ex, ey), who).toBeGreaterThan(1);
      // The eyes are the wettest thing on it.
      expect(r.gloss[eye]).toBe(Math.max(...r.gloss));
      // The coat's own colour is dry.
      const coat = LOOKS[who].coat;
      opaque(rgba).forEach((a, i) => {
        if (a > 0 && rgba[i * 4] === coat[0] && rgba[i * 4 + 1] === coat[1] && rgba[i * 4 + 2] === coat[2]) expect(r.gloss[i]).toBe(0);
      });
    }
    // Bram's cap is bright.
    const bram = faceRelief(face('bram'));
    expect(bram.gloss[3 * FACE_ART.w + 16]).toBeGreaterThanOrEqual(0.7);
  });
});
