// Taking from a flame (M0 item 10, SPEC 9.7): what of a flame's light can be taken where a taker stands; a take
// shrinking the flame at once and spending its life; coming back when left alone; a hard take, or a second too soon,
// putting it out (drawn out by a person, eaten by a creature) with its life kept; and what can't be taken: through
// rock, from a shut lantern, off a slit's beam, from glow-worms, the day, or the crystal.

import { visibleFrom } from '@html-games/light';
import { describe, expect, it } from 'vitest';
import { BURN, FUEL } from '../src/content/flames.ts';
import { DRAW, REACH, TAKES } from '../src/content/draw.ts';
import { FLAMES, GLOWS, SEE } from '../src/content/light.ts';
import { TEXT } from '../src/content/text/index.ts';
import { type Body, type Item } from '../src/sim/body.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { addCreature } from '../src/sim/creatures.ts';
import { walkable } from '../src/sim/deep/level.ts';
import { lightGrid } from '../src/sim/deep/light.ts';
import { drawable, takeFrom } from '../src/sim/draw.ts';
import { hirelingBody } from '../src/sim/hireling.ts';
import { fieldOf, flames } from '../src/sim/light.ts';
import { newGame } from '../src/sim/newGame.ts';
import type { GameState } from '../src/sim/state.ts';
import { step } from '../src/sim/step.ts';

/** Ivaine's body: a person, for the taker. */
const WICK = 3;
/** The hireling's place for these: in the gallery, past the daylight, in still dark but for their torch. */
const AT = { x: 12, y: 22 };

function moveTo(b: Body, x: number, y: number): void {
  b.x = b.px = x;
  b.y = b.py = y;
}

/** A game with the party out of play and the hireling in the gallery, the torch carried in the left hand, facing in. */
function game(): { s: GameState; h: Body; torch: Item } {
  const s = newGame({ seed: 'fight', creatures: false });
  for (const m of s.party.members) s.bodies[m.body]!.dead = true;
  const h = hirelingBody(s);
  moveTo(h, AT.x, AT.y);
  for (let x = AT.x - 4; x <= AT.x + 9; x++) expect(walkable(s.level, AT.y * s.level.w + x), `gallery at ${x}`).toBe(true);
  return { s, h, torch: s.items[0]! };
}

/** One of the hireling's carried things, into a hand. */
function inHandNow(s: GameState, kind: string, hand: 0 | 1, lit = false): Item {
  const it = s.items.find((i) => i.kind === kind && i.at.on !== 'hand')!;
  it.at = { on: 'hand', body: 0, hand };
  it.lit = lit;
  return it;
}

describe('what can be taken (SPEC 9.7)', () => {
  it("is the flame's own light where the taker stands: brighter and nearer is more", () => {
    const { s } = game();
    // A torch carried, a step away: its direct light there, all of it in reach.
    expect(drawable(s, AT.x + 1, AT.y)).toBe(Math.floor((FLAMES.torch.power * (81 - 1)) / 81));
    const by = [1, 2, 3, 4, 5, 6, 7, 8].map((d) => drawable(s, AT.x + d, AT.y));
    for (let i = 1; i < by.length; i++) expect(by[i]!).toBeLessThan(by[i - 1]!);
    // Past its reach, nothing.
    expect(drawable(s, AT.x + 9, AT.y)).toBe(0);
  });

  it('follows how the flame is held: high gives most, low or set down a little', () => {
    const { s, torch } = game();
    const carried = drawable(s, AT.x + 1, AT.y);
    torch.trim!.height = 'high';
    expect(drawable(s, AT.x + 1, AT.y)).toBeGreaterThan(carried);
    torch.trim!.height = 'low';
    expect(drawable(s, AT.x + 1, AT.y)).toBeLessThan(carried / 2);
    torch.trim!.height = 'carried';
    torch.at = { on: 'floor', x: AT.x, y: AT.y };
    expect(drawable(s, AT.x + 1, AT.y)).toBe(Math.floor((Math.floor((1000 * 48) / 49) * REACH.floor) / 100));
  });

  it('a candle at the shoulder gives far less than a torch', () => {
    const { s, torch } = game();
    const byTorch = drawable(s, AT.x + 1, AT.y);
    torch.lit = false;
    inHandNow(s, 'candle', 1, true);
    expect(drawable(s, AT.x + 1, AT.y)).toBe(Math.floor((FLAMES.candle.power * 15) / 16));
    expect(drawable(s, AT.x + 1, AT.y) * 2).toBeLessThan(byTorch);
  });

  it('nothing through rock, though the glow comes round the corner', () => {
    const { s, h } = game();
    const l = s.level;
    // Up the side working off the gallery: a tile the torch's glow reaches round the corner, with rock between.
    moveTo(h, 20, 19);
    const sight = visibleFrom(lightGrid(l), h.x, h.y, 9);
    const field = fieldOf(s);
    let hidden = -1;
    const within = (i: number) => ((i % l.w) - h.x) * ((i % l.w) - h.x) + (Math.floor(i / l.w) - h.y) * (Math.floor(i / l.w) - h.y) < 81;
    for (let i = 0; i < l.w * l.h && hidden < 0; i++) if (walkable(l, i) && within(i) && sight[i] === 0 && field.total[i]! >= SEE) hidden = i;
    expect(hidden).toBeGreaterThanOrEqual(0);
    const x = hidden % l.w;
    const y = Math.floor(hidden / l.w);
    expect(drawable(s, x, y)).toBe(0);
    const before = JSON.stringify(s.items);
    expect(takeFrom(s, x, y, TAKES.hard, WICK)).toEqual({ took: 0, from: [] });
    expect(JSON.stringify(s.items)).toBe(before);
  });

  it('nothing from a lantern shut dark; from a slit only in its beam', () => {
    const { s, h, torch } = game();
    torch.lit = false;
    const lantern = inHandNow(s, 'lantern', 1, true);
    expect(drawable(s, AT.x + 1, AT.y)).toBeGreaterThan(0);
    lantern.trim!.hood = 'dark';
    expect(drawable(s, AT.x + 1, AT.y)).toBe(0);
    expect(takeFrom(s, AT.x + 1, AT.y, TAKES.hard, WICK).took).toBe(0);
    expect(lantern.shrunk).toBeUndefined();
    // A slit: the beam goes the way its holder faces.
    lantern.trim!.hood = 'slit';
    h.fx = 1;
    h.fy = 0;
    expect(drawable(s, AT.x + 3, AT.y)).toBeGreaterThan(0);
    expect(drawable(s, AT.x - 3, AT.y)).toBe(0);
    expect(drawable(s, AT.x + 1, AT.y + 1)).toBe(0);
    expect(takeFrom(s, AT.x - 3, AT.y, TAKES.hard, WICK).took).toBe(0);
    expect(takeFrom(s, AT.x + 3, AT.y, TAKES.light, WICK).from).toEqual([{ item: lantern.id, took: expect.any(Number), out: false }]);
  });

  it('nothing from the day, glow-worms, or the light the crystal holds', () => {
    const { s, torch } = game();
    const l = s.level;
    torch.lit = false;
    s.crystal = GLOWS.held.power;
    const field = fieldOf(s);
    const worms = l.glow.findIndex((g) => g > 0);
    for (const [x, y] of [
      [l.mouth.x, l.mouth.y],
      [worms % l.w, Math.floor(worms / l.w)],
      [l.crystalFront.x, l.crystalFront.y],
    ] as const) {
      expect(field.total[y * l.w + x]!).toBeGreaterThan(0);
      expect(drawable(s, x, y)).toBe(0);
      expect(takeFrom(s, x, y, 100, WICK)).toEqual({ took: 0, from: [] });
    }
    expect(s.crystal).toBe(GLOWS.held.power);
  });
});

describe('a take (SPEC 9.7)', () => {
  it('shrinks the flame by what is taken, and it gives less light at once', () => {
    const { s, torch } = game();
    const l = s.level;
    const at = (AT.y + 1) * l.w + AT.x + 3;
    const before = fieldOf(s).total[at]!;
    const can = drawable(s, AT.x + 1, AT.y);
    const got = takeFrom(s, AT.x + 1, AT.y, TAKES.hard, WICK);
    expect(got.took).toBe(Math.floor((can * TAKES.hard) / 100));
    expect(got.from).toEqual([{ item: torch.id, took: got.took, out: false }]);
    // By what was taken, as a share of what it gives at full.
    expect(torch.shrunk).toBe(Math.round((got.took * 100) / FLAMES.torch.power));
    const f = flames(s)[0]!;
    expect(f.shrunk).toBe(torch.shrunk);
    expect(f.power).toBe(FLAMES.torch.power - Math.floor((FLAMES.torch.power * torch.shrunk!) / 100));
    expect(f.radius).toBeLessThan(FLAMES.torch.radius);
    expect(fieldOf(s).total[at]!).toBeLessThan(before);
    // And there is less to take.
    expect(drawable(s, AT.x + 1, AT.y)).toBeLessThan(can / 2);
    expect(torch.lit).toBe(true);
  });

  it('costs it turns of burning: more for a harder take', () => {
    const cost = (share: number) => {
      const { s, torch } = game();
      takeFrom(s, AT.x + 1, AT.y, share, WICK);
      return FUEL.torch * BURN - torch.life!;
    };
    expect(cost(TAKES.light)).toBe(30 * DRAW.life);
    expect(cost(TAKES.hard)).toBe(59 * DRAW.life);
    expect(cost(TAKES.hard)).toBeGreaterThan(cost(TAKES.light));
    // The same take from further off takes less, and costs less.
    const { s, torch } = game();
    takeFrom(s, AT.x + 6, AT.y, TAKES.hard, WICK);
    expect(FUEL.torch * BURN - torch.life!).toBeLessThan(cost(TAKES.hard));
  });

  it('nothing is taken without the flame showing it', () => {
    const { s, torch } = game();
    const got = takeFrom(s, AT.x + 8, AT.y, 1, WICK);
    expect(got.took).toBeGreaterThan(0);
    expect(torch.shrunk).toBe(1);
  });

  it('comes back over a few turns left alone, and not while it is fed on', () => {
    const { s, torch } = game();
    takeFrom(s, AT.x + 1, AT.y, TAKES.hard, WICK);
    const shrunk: number[] = [];
    for (let i = 0; i < 8; i++) {
      step(s);
      shrunk.push(torch.shrunk ?? 0);
    }
    // Nothing the turn after the take (one made between turns is the coming turn's), then `DRAW.back` a turn.
    expect(shrunk).toEqual([59, 59, 47, 35, 23, 11, 0, 0]);
    expect(flames(s)[0]!.power).toBe(FLAMES.torch.power);
    // Taken from every turn, it never comes back.
    const fed = game();
    for (let i = 0; i < 6; i++) {
      takeFrom(fed.s, AT.x, AT.y, 4, WICK);
      step(fed.s);
    }
    expect(fed.torch.shrunk).toBe(4 + 4 + 4 + 4 + 3 + 3);
  });

  it('with several flames in reach, each gives in its share', () => {
    const { s, torch } = game();
    const candle = inHandNow(s, 'candle', 1, true);
    candle.at = { on: 'floor', x: AT.x + 2, y: AT.y };
    const fromTorch = Math.floor((1000 * 80) / 81);
    const fromCandle = Math.floor((Math.floor((360 * (9 - 1)) / 9) * REACH.floor) / 100);
    expect(drawable(s, AT.x + 1, AT.y)).toBe(fromTorch + fromCandle);
    const got = takeFrom(s, AT.x + 1, AT.y, 50, WICK);
    expect(got.from).toEqual([
      { item: torch.id, took: Math.floor(fromTorch / 2), out: false },
      { item: candle.id, took: Math.floor(fromCandle / 2), out: false },
    ]);
    expect(got.took).toBe(Math.floor(fromTorch / 2) + Math.floor(fromCandle / 2));
    expect(torch.shrunk).toBeGreaterThan(candle.shrunk!);
    expect(candle.shrunk).toBeGreaterThan(0);
  });
});

describe('a hard take (SPEC 9.7)', () => {
  it('one is safe; a second before the flame has come back puts it out, drawn, keeping its life', () => {
    const { s, h, torch } = game();
    expect(takeFrom(s, AT.x + 1, AT.y, TAKES.hard, WICK).from[0]!.out).toBe(false);
    expect(torch.shrunk).toBeLessThanOrEqual(DRAW.bears);
    step(s);
    h.order = { o: 'goto', x: 3, y: 22 };
    const life = torch.life!;
    const again = takeFrom(s, AT.x + 1, AT.y, TAKES.hard, WICK);
    expect(again.from).toEqual([{ item: torch.id, took: again.took, out: true }]);
    expect(torch.lit).toBe(false);
    expect(s.events).toContainEqual({ kind: 'out', item: torch.id, body: 0, cause: 'drawn', why: 'flames.out.drawn.torch' });
    // It stops what its holder was doing, as any flame going out does.
    expect(h.order).toBeNull();
    // It keeps the life it has left (less what the take cost), and is whole when lit again.
    expect(torch.life).toBeGreaterThan(life - 30 * DRAW.life);
    expect(torch.life).toBeGreaterThan(250 * BURN);
    expect(torch.shrunk).toBeUndefined();
    expect(flames(s)).toEqual([]);
    expect(applyCommand(s, { c: 'strike', item: torch.id })).toBe(true);
    for (let i = 0; i < 12 && !torch.lit; i++) step(s);
    expect(torch.lit).toBe(true);
    expect(flames(s)[0]!.power).toBe(FLAMES.torch.power);
  });

  it('once it has come back, a second is safe too', () => {
    const { s, torch } = game();
    takeFrom(s, AT.x + 1, AT.y, TAKES.hard, WICK);
    for (let i = 0; i < 7; i++) step(s);
    expect(torch.shrunk).toBeUndefined();
    expect(takeFrom(s, AT.x + 1, AT.y, TAKES.hard, WICK).from[0]!.out).toBe(false);
    expect(torch.lit).toBe(true);
  });

  it('a creature that feeds it out has eaten it', () => {
    const { s, torch } = game();
    const moth = addCreature(s, 'moth', AT.x, AT.y);
    let fed = 0;
    while (torch.lit && fed < 100) {
      takeFrom(s, AT.x, AT.y, 10, moth.id);
      fed++;
    }
    expect(torch.lit).toBe(false);
    expect(fed).toBeGreaterThan(5);
    expect(s.events).toContainEqual({ kind: 'out', item: torch.id, body: 0, cause: 'eaten', why: 'flames.out.eaten.torch' });
  });

  it('every flame has its line for being drawn out and eaten', () => {
    for (const cause of ['drawn', 'eaten']) for (const kind of ['torch', 'lantern', 'candle']) expect(TEXT[`flames.out.${cause}.${kind}`], `${cause} ${kind}`).toBeDefined();
  });
});
