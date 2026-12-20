// The wick's spells (M0 item 10, SPEC 9.7): the spill's weight by how far and how bright the flame on her is (the three
// anchors, and a torch held high beside her), measured over many rolls; the spill's light along its way for its turn;
// the pale's ring and its lightening of blows while it stands; casting two turns and the rest after; a strong draw
// twice running putting the flame out; nothing to draw; when she casts; and her call for the flame, the Closer order
// in her words, with its four outcomes. Creatures are placed by hand and held still: their own turn is never played.

import { describe, expect, it } from 'vitest';
import { GRADE } from '../src/content/body.ts';
import { CAST, PALE, SPILL, TAKES } from '../src/content/draw.ts';
import { SEE } from '../src/content/light.ts';
import { LINES, MEMBERS, OPINION, ORDERS } from '../src/content/party.ts';
import { TEXT } from '../src/content/text/index.ts';
import { addItem, type Body, type Item, tickBody } from '../src/sim/body.ts';
import { castLights, finishCast, palePower, spillPower, wayOf, wickTurn } from '../src/sim/cast.ts';
import { addCreature, creatureOf, seenCreatures } from '../src/sim/creatures.ts';
import { drawable, takeFrom } from '../src/sim/draw.ts';
import { finishBinding, strike } from '../src/sim/fight.ts';
import { finishTask, tickFlames, tickLight } from '../src/sim/flames.ts';
import { hirelingBody } from '../src/sim/hireling.ts';
import { fieldOf } from '../src/sim/light.ts';
import { newGame } from '../src/sim/newGame.ts';
import { tickOrders } from '../src/sim/orders.ts';
import { tickParty } from '../src/sim/party.ts';
import type { Event, GameState } from '../src/sim/state.ts';

const ALDITH = 1;
const BRAM = 2;
const IVAINE = 3;

function moveTo(b: Body, x: number, y: number, fx = b.fx, fy = b.fy): void {
  b.x = b.px = x;
  b.y = b.py = y;
  b.fx = fx;
  b.fy = fy;
}

/**
 * The gallery on seed `fight` (rows 22 and 23, x 7 to 23, dark but for the hireling's torch), no creatures placed, the
 * three at their callings' attributes, the party held (no march, no route): Ivaine at (14, 22) facing on into it, the
 * hireling `d` steps behind her on the same row with the torch carried, Aldith and Bram back by the mouth in the day.
 */
function gallery(d = 1): { s: GameState; h: Body; torch: Item; v: Body } {
  const s = newGame({ seed: 'fight', creatures: false });
  for (const k of Object.keys(s.hireling.skills) as (keyof typeof s.hireling.skills)[]) s.hireling.skills[k] = 0;
  for (const m of s.party.members) s.bodies[m.body]!.attrs = { ...MEMBERS[m.who].attrs };
  s.party.stage = 'start';
  s.party.halt = 100000;
  const h = hirelingBody(s);
  const v = s.bodies[IVAINE]!;
  moveTo(v, 14, 22, 1, 0);
  moveTo(h, 14 - d, 22, 1, 0);
  moveTo(s.bodies[ALDITH]!, 2, 22);
  moveTo(s.bodies[BRAM]!, 2, 23);
  return { s, h, torch: s.items[0]!, v };
}

/** The torch out and in the pack, and a lit flame of this kind in the hireling's left hand instead. */
function swapFor(s: GameState, kind: 'candle' | 'lantern'): Item {
  const t = s.items[0]!;
  t.lit = false;
  t.at = { on: 'pack', body: 0 };
  return addItem(s, kind, { on: 'hand', body: 0, hand: 0 }, false, true);
}

/** A tapper placed by hand, awake and hunting (a danger to them): it never moves, since its turn isn't played. */
function tapper(s: GameState, x: number, y: number): Body {
  const b = addCreature(s, 'tapper', x, y);
  creatureOf(s, b.id)!.awake = true;
  return b;
}

/** A turn with the creatures held: everything `step` does but the creatures' own turn. */
function heldTurn(s: GameState): void {
  s.events = [];
  tickFlames(s);
  const field = tickLight(s);
  tickParty(s, field);
  for (const b of s.bodies) {
    tickBody(s, b);
    finishBinding(s, b);
    finishTask(s, b);
  }
  s.turn++;
}

const eventsOf = <K extends Event['kind']>(s: GameState, kind: K) => s.events.filter((e): e is Extract<Event, { kind: K }> => e.kind === kind);
const said = (s: GameState) => eventsOf(s, 'said');

/** The light drawn by a hard take where Ivaine stands, and the spill it makes. */
function spillOf(s: GameState, v: Body): { light: number; took: number; power: number } {
  const light = drawable(s, v.x, v.y);
  const took = takeFrom(s, v.x, v.y, TAKES.hard, v.id).took;
  return { light, took, power: spillPower(took) };
}

/** Throw a spill of this power at a tapper two steps from Ivaine `n` times (everything put back each time): the grades landed. */
function grades(s: GameState, v: Body, power: number, n = 3000): { landed: number; wounds: number; grazes: number } {
  const t = tapper(s, v.x + 2, v.y);
  const keep = structuredClone(s.bodies);
  const field = fieldOf(s);
  const out = { landed: 0, wounds: 0, grazes: 0 };
  for (let i = 0; i < n; i++) {
    for (const [k, b] of s.bodies.entries()) Object.assign(b, structuredClone(keep[k]));
    const hit = strike(s, field, v, t, { power });
    if (!hit) continue;
    out.landed++;
    if (hit.grade >= GRADE.wound) out.wounds++;
    else out.grazes++;
  }
  return out;
}

describe('the spill by what falls on her (SPEC 9.7)', () => {
  it('a torch carried at her shoulder gives a good sword-blow; five or six tiles off, a graze at best; a candle or a flame held low, a spark; held high beside her, the most', { timeout: 20000 }, () => {
    const at = (d: number, how?: (s: GameState, torch: Item) => void) => {
      const { s, torch, v } = gallery(d);
      how?.(s, torch);
      return { ...spillOf(s, v), s, v };
    };
    const shoulder = at(1);
    const three = at(3);
    const five = at(5);
    const six = at(6);
    const eight = at(8);
    const high = at(1, (_s, t) => (t.trim!.height = 'high'));
    const low = at(1, (_s, t) => (t.trim!.height = 'low'));
    const candle = at(1, (s) => swapFor(s, 'candle'));
    // Aldith's sword-blow is strength 7 and a sword's 3: 10.
    expect(shoulder.power).toBe(10);
    expect(three.power).toBeLessThan(shoulder.power);
    expect(three.power).toBeGreaterThan(five.power);
    expect(five.power).toBeLessThanOrEqual(2);
    expect(six.power).toBeLessThanOrEqual(2);
    for (const spark of [eight, low, candle]) expect(spark.power).toBe(SPILL.least);
    expect(high.power).toBeGreaterThan(shoulder.power);
    // Brighter and nearer is more light, and more drawn.
    expect([shoulder.light, three.light, five.light, six.light, eight.light]).toEqual([...[shoulder.light, three.light, five.light, six.light, eight.light]].sort((a, b) => b - a));

    // What each lands, over many rolls: wounds from the shoulder, grazes from five tiles, nothing worse than a graze from a spark.
    const g = (x: { s: GameState; v: Body; power: number }) => grades(gallery(1).s, gallery(1).v, x.power);
    const blow = g(shoulder);
    expect(blow.wounds / blow.landed).toBeGreaterThan(0.75);
    const graze = g(five);
    expect(graze.wounds / graze.landed).toBeLessThan(0.1);
    expect(g(candle).wounds).toBe(0);
  });

  it('the pale is lighter, by what falls on her too', () => {
    const { s, v } = gallery(1);
    const took = takeFrom(s, v.x, v.y, TAKES.light, v.id).took;
    expect(palePower(took)).toBe(5);
    expect(palePower(0)).toBe(0);
    expect(spillPower(0)).toBe(0);
  });
});

describe('the spill and the pale in the sim', () => {
  /** Ivaine casts at a tapper she sees: the draw this turn, the spell the next. */
  function castAt(s: GameState, v: Body, t: Body, foes: Body[] = [t]): void {
    expect(wickTurn(s, fieldOf(s), v, foes)).toBe(true);
    s.turn++;
    expect(finishCast(s, fieldOf(s))).toBe(true);
  }

  it('a spill is light along its way for the turn after it is thrown (the rock beside it too), and gone the turn after', () => {
    const { s, v } = gallery(1);
    const t = tapper(s, 18, 22);
    castAt(s, v, t);
    const sp = s.cast.spill!;
    expect([sp.x0, sp.y0, sp.x1, sp.y1, sp.by, sp.target]).toEqual([14, 22, 18, 22, IVAINE, t.id]);
    // Not yet in this turn's field: next turn's.
    expect(castLights(s)).toEqual([]);
    s.turn++;
    const way = wayOf(14, 22, 18, 22);
    expect(castLights(s).map((p) => [p.x, p.y])).toEqual(way.map((p) => [p.x, p.y]));
    const lit = fieldOf(s);
    const keep = s.cast.spill;
    s.cast.spill = null;
    const unlit = fieldOf(s);
    s.cast.spill = keep;
    const w = s.level.w;
    for (const p of way) expect(lit.total[p.y * w + p.x]!, `${p.x},${p.y}`).toBeGreaterThan(unlit.total[p.y * w + p.x]!);
    // The rock of the gallery's wall above it.
    expect(lit.total[21 * w + 16]!).toBeGreaterThan(unlit.total[21 * w + 16]!);
    s.turn++;
    expect(castLights(s)).toEqual([]);
  });

  it('a spill strikes its mark by the one rule, with the light drawn as its power, and frightens it', () => {
    const { s, v } = gallery(1);
    const t = tapper(s, 17, 22);
    castAt(s, v, t);
    expect(eventsOf(s, 'cast')).toEqual([expect.objectContaining({ body: IVAINE, spell: 'spill', target: t.id, items: [0], why: 'draw.cast.spill' })]);
    expect(said(s).map((e) => e.why)).toContain(LINES.spill![0]);
    const blow = s.events.find((e) => (e.kind === 'struck' || e.kind === 'missed') && e.body === IVAINE);
    expect(blow).toBeDefined();
    expect(t.fear).toBeGreaterThan(0);
  });

  it('a pale is a ring of weak light about her, lightens the blows at anyone in it while it stands, and is gone after', { timeout: 20000 }, () => {
    const { s, v } = gallery(1);
    const t = tapper(s, 15, 23);
    castAt(s, v, t);
    const pale = s.cast.pale!;
    expect(pale).toEqual({ by: IVAINE, x: 14, y: 22, until: s.turn + 1 + PALE.turns, power: 5 });
    expect(eventsOf(s, 'cast')).toEqual([expect.objectContaining({ spell: 'pale', target: -1, why: 'draw.cast.pale' })]);
    expect(castLights(s)).toEqual([{ x: 14, y: 22, ...PALE.light }]);
    // A tapper's blows at her, in it and not.
    const field = fieldOf(s);
    const keep = structuredClone(s.bodies);
    const tally = () => {
      let n = 0;
      for (let i = 0; i < 3000; i++) {
        for (const [k, b] of s.bodies.entries()) Object.assign(b, structuredClone(keep[k]));
        if (strike(s, field, t, v)) n++;
      }
      return n;
    };
    const paled = tally();
    s.cast.pale = null;
    const bare = tally();
    s.cast.pale = pale;
    expect(paled).toBeLessThan(bare * 0.6);
    s.turn = pale.until;
    expect(castLights(s)).toEqual([]);
  });

  it('casting takes two turns, and she rests after', () => {
    const { s, v } = gallery(1);
    tapper(s, 17, 22);
    const draws: number[] = [];
    const casts: number[] = [];
    for (let n = 0; n < 14; n++) {
      const turn = s.turn;
      heldTurn(s);
      if (eventsOf(s, 'drawing').length) draws.push(turn);
      if (eventsOf(s, 'cast').length) casts.push(turn);
      // While she draws, nothing else of hers: no blow.
      if (s.cast.drawing) expect(s.events.some((e) => (e.kind === 'struck' || e.kind === 'missed') && e.body === v.id)).toBe(false);
    }
    expect(draws[0]).toBe(0);
    expect(casts[0]).toBe(1);
    // Cast on turn 1, she rests `CAST.rest` turns, and may draw again from the turn after.
    expect(draws[1]).toBe(1 + 1 + CAST.rest);
    expect(casts.every((c, i) => c === draws[i]! + CAST.turns - 1)).toBe(true);
  });

  it('a strong draw twice running puts the flame out: a torch held high beside her goes, one carried at her shoulder bears it; then the party calls for light', () => {
    for (const height of ['high', 'carried'] as const) {
      const { s, torch } = gallery(1);
      torch.trim!.height = height;
      tapper(s, 17, 22);
      // Held at a halt rather than at the start, where no order is given.
      s.party.stage = 'look';
      let outAt = -1;
      let lightOrder = -1;
      for (let n = 0; n < 16; n++) {
        heldTurn(s);
        const out = eventsOf(s, 'out')[0];
        if (out && outAt < 0) {
          outAt = s.turn - 1;
          expect(out).toEqual(expect.objectContaining({ item: 0, cause: 'drawn', why: 'flames.out.drawn.torch' }));
          expect(torch.life).toBeGreaterThan(0);
        }
        if (said(s).some((e) => e.order === 'light')) lightOrder = s.turn - 1;
      }
      if (height === 'high') {
        // The second draw, the first turn she may after the first.
        expect(outAt).toBe(1 + 1 + CAST.rest);
        expect(lightOrder).toBeGreaterThan(outAt);
        expect(lightOrder).toBeLessThanOrEqual(outAt + ORDERS.notice.light + 1);
      } else {
        expect(outAt, height).toBe(-1);
        expect(torch.lit).toBe(true);
      }
    }
  });
});

describe('nothing to draw', () => {
  /** A tapper two steps from her (any of them sees it: she wants a pale), and the flame's light kept off her. */
  const cases: [string, (s: GameState, h: Body, torch: Item) => void][] = [
    ['hooded', (s) => (swapFor(s, 'lantern').trim!.hood = 'dark')],
    ['out', (_s, _h, torch) => (torch.lit = false)],
    ['behind rock', (_s, h) => moveTo(h, 21, 19)],
    ['too far', (_s, h) => moveTo(h, 3, 23)],
  ];
  for (const [name, keepOff] of cases) {
    it(`${name}: she tries, nothing comes, she says so, the turn is lost; and not again for a while`, () => {
      const { s, h, torch, v } = gallery(1);
      keepOff(s, h, torch);
      expect(drawable(s, v.x, v.y)).toBe(0);
      const t = tapper(s, 16, 22);
      const before = structuredClone(s.items);
      expect(wickTurn(s, fieldOf(s), v, [t])).toBe(true);
      expect(eventsOf(s, 'nothing')).toEqual([{ kind: 'nothing', body: IVAINE, why: 'draw.nothing' }]);
      expect(said(s).map((e) => e.why)).toEqual([LINES.nothing![0]]);
      expect(s.cast.drawing).toBeNull();
      expect(s.items).toEqual(before);
      s.events = [];
      s.turn += CAST.retry - 1;
      wickTurn(s, fieldOf(s), v, [t]);
      expect(eventsOf(s, 'nothing')).toEqual([]);
      s.turn++;
      expect(wickTurn(s, fieldOf(s), v, [t])).toBe(true);
      expect(eventsOf(s, 'nothing').length).toBe(1);
    });
  }
});

describe('when she casts (SPEC 9.7)', () => {
  it('a spill at the nearest creature she sees, when the light on her is worth more than a spark', () => {
    const { s, v } = gallery(1);
    const far = tapper(s, 20, 22);
    const near = tapper(s, 18, 23);
    expect(wickTurn(s, fieldOf(s), v, [far, near])).toBe(true);
    expect(s.cast.drawing).toEqual(expect.objectContaining({ by: IVAINE, spell: 'spill', target: near.id, items: [0], power: 10 }));
    expect(eventsOf(s, 'drawing')).toEqual([{ kind: 'drawing', body: IVAINE, spell: 'spill', items: [0], why: 'draw.drawing.yours' }]);
    // The take is made as she begins: the flame shrinks now.
    expect(s.items[0]!.shrunk).toBeGreaterThan(0);
  });

  it('a pale when a creature is within two steps of her, or someone beside her has just been struck by one, and none stands', () => {
    {
      const { s, v } = gallery(1);
      const t = tapper(s, 16, 23);
      wickTurn(s, fieldOf(s), v, [t]);
      expect(s.cast.drawing?.spell).toBe('pale');
    }
    {
      const { s, v } = gallery(1);
      const t = tapper(s, 19, 22);
      const b = s.bodies[BRAM]!;
      moveTo(b, 15, 23);
      b.struckBy = t.id;
      b.struckAt = s.turn;
      wickTurn(s, fieldOf(s), v, [t]);
      expect(s.cast.drawing?.spell).toBe('pale');
    }
    {
      // One stands: a spill instead.
      const { s, v } = gallery(1);
      const t = tapper(s, 16, 23);
      s.cast.pale = { by: IVAINE, x: 14, y: 22, until: s.turn + 3, power: 5 };
      wickTurn(s, fieldOf(s), v, [t]);
      expect(s.cast.drawing?.spell).toBe('spill');
    }
  });

  it('never at what she cannot see; not while she rests; and with only a spark on her, no draw', () => {
    {
      // Beyond the torch's light: nobody sees it.
      const { s, v } = gallery(1);
      const t = tapper(s, 23, 23);
      expect(fieldOf(s).total[23 * s.level.w + 23]!).toBeLessThan(SEE);
      expect(seenCreatures(s, fieldOf(s), v.id)).toEqual([]);
      expect(wickTurn(s, fieldOf(s), v, [])).toBe(false);
      expect(s.cast.drawing).toBeNull();
      expect(s.party.order).toBeNull();
      expect(t.fear).toBe(0);
    }
    {
      const { s, v } = gallery(1);
      const t = tapper(s, 19, 22);
      s.cast.ready = s.turn + 1;
      expect(wickTurn(s, fieldOf(s), v, [t])).toBe(false);
      expect(s.cast.drawing).toBeNull();
    }
    {
      const { s, v } = gallery(7);
      const t = tapper(s, 18, 22);
      expect(wickTurn(s, fieldOf(s), v, [t])).toBe(false);
      expect(s.cast.drawing).toBeNull();
    }
  });
});

describe('her call for the flame (the Closer order, in her words)', () => {
  /** Ivaine at (10, 22) sees a tapper lit by the hireling's torch, which is seven steps off her: a spark. */
  function called(): { s: GameState; h: Body; v: Body } {
    const { s, h, v } = gallery(1);
    moveTo(v, 10, 22, 1, 0);
    moveTo(h, 17, 22, -1, 0);
    // The other two near her, within earshot.
    moveTo(s.bodies[ALDITH]!, 9, 22);
    moveTo(s.bodies[BRAM]!, 9, 23);
    const t = tapper(s, 14, 23);
    expect(spillPower(Math.floor((drawable(s, v.x, v.y) * TAKES.hard) / 100))).toBeLessThan(SPILL.worth);
    expect(wickTurn(s, fieldOf(s), v, [t])).toBe(false);
    return { s, h, v };
  }

  it('is given when a creature is in sight and too little light is on her: a Closer, in her own words', () => {
    const { s } = called();
    const o = s.party.order!;
    expect(o).toEqual(expect.objectContaining({ kind: 'closer', by: IVAINE, call: true }));
    expect(o.line).toMatch(/^party\.call\.(well|plain|sour)\./);
    expect(said(s)).toEqual([expect.objectContaining({ body: IVAINE, order: 'closer', why: o.line })]);
  });

  it('is done by bringing an open flame within a step of her; its three outcomes move opinion as any order does', () => {
    const outcomes = ['prompt', 'slow', 'letPass'] as const;
    for (const outcome of outcomes) {
      const { s, h, v } = called();
      const before = s.party.members.map((m) => m.opinion);
      const bring = () => {
        moveTo(h, 11, 22);
        tickOrders(s, fieldOf(s));
      };
      if (outcome === 'prompt') bring();
      if (outcome === 'slow') {
        s.turn += ORDERS.prompt.closer + 1;
        bring();
      }
      if (outcome === 'letPass') {
        s.turn += ORDERS.lapse.closer + 1;
        tickOrders(s, fieldOf(s));
      }
      expect(s.party.order, outcome).toBeNull();
      // Done promptly gets no word; slowly, or let pass, she says so.
      if (outcome === 'prompt') expect(said(s).filter((e) => e.reply)).toEqual([]);
      else expect(said(s).at(-1)).toEqual(expect.objectContaining({ body: IVAINE, reply: outcome }));
      const step = OPINION.step[outcome];
      expect(s.party.members.map((m, i) => m.opinion - before[i]!), outcome).toEqual([Math.trunc(step / 2), Math.trunc(step / 2), step]);
      expect(v.id).toBe(IVAINE);
    }
  });

  it('is not given when the flame is beside her already (shrunk by her own draw, it must come back, and she says nothing of it)', () => {
    const { s, v } = gallery(1);
    const t = tapper(s, 18, 22);
    s.items[0]!.shrunk = 70;
    expect(wickTurn(s, fieldOf(s), v, [t])).toBe(false);
    expect(s.party.order).toBeNull();
    expect(said(s)).toEqual([]);
  });
});

describe('only a spark beside her', () => {
  const sparks: [string, (s: GameState, torch: Item) => void][] = [
    ['a torch held low', (_s, t) => (t.trim!.height = 'low')],
    ['a candle', (s) => swapFor(s, 'candle')],
    ['an open lantern', (s) => swapFor(s, 'lantern')],
  ];
  for (const [name, how] of sparks) {
    it(`${name}: with a creature in sight she says the flame gives her too little and what would serve, now and then; nothing to answer, no opinion moved`, () => {
      const { s, torch, v } = gallery(1);
      how(s, torch);
      const t = tapper(s, 16, 23);
      expect(seenCreatures(s, fieldOf(s), v.id)).toContain(t);
      expect(spillPower(Math.floor((drawable(s, v.x, v.y) * TAKES.hard) / 100))).toBeLessThan(SPILL.worth);
      const before = s.party.members.map((m) => m.opinion);
      expect(wickTurn(s, fieldOf(s), v, [t])).toBe(false);
      expect(s.cast.drawing).toBeNull();
      expect(s.party.order).toBeNull();
      expect(said(s)).toEqual([expect.objectContaining({ body: IVAINE, why: expect.stringMatching(/^party\.say\.spark\./) })]);
      expect(said(s)[0]!.order).toBeUndefined();
      // Not every turn: not again until an order would be given again.
      const lines = () => said(s).filter((e) => e.why.startsWith('party.say.spark.')).length;
      for (let n = 1; n < ORDERS.quiet; n++) {
        s.turn++;
        s.events = [];
        wickTurn(s, fieldOf(s), v, [t]);
        expect(lines(), `turn ${n}`).toBe(0);
      }
      s.turn++;
      wickTurn(s, fieldOf(s), v, [t]);
      expect(lines()).toBe(1);
      expect(s.party.members.map((m) => m.opinion)).toEqual(before);
      expect(s.party.order).toBeNull();
    });
  }
});

describe('the words', () => {
  it('every line of the draw and of her casting is in the text table', () => {
    for (const k of ['draw.spell.spill', 'draw.spell.pale', 'draw.drawing.yours', 'draw.drawing.set', 'draw.cast.spill', 'draw.cast.pale', 'draw.nothing']) expect(TEXT[k], k).toBeDefined();
    for (const g of ['call.well', 'call.plain', 'call.sour', 'spill', 'pale', 'nothing', 'lost', 'spark']) for (const k of LINES[g]!) expect(TEXT[k], k).toBeDefined();
  });
});
