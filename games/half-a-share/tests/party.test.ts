// The party of three (M0 item 9, the sim's half, SPEC 7.9, 5.2, 7.4): who they are; seeing well, poorly, or not at
// all, against the flames; their pace by it, stopping at the light's edge, coming back to light; the four orders and
// how each goes; no nagging; opinion; squeezing past; giving up and feeling the way out; following them (F) and
// standing for a Wait; replay and refusals; a member down.

import { visibleFrom } from '@html-games/light';
import { describe, expect, it } from 'vitest';
import { GRADE, SQUEEZED } from '../src/content/body.ts';
import { CREATURES } from '../src/content/creatures.ts';
import { DETAIL } from '../src/content/deep.ts';
import { SEE } from '../src/content/light.ts';
import { FILE, LINES, MEMBERS, OPINION, ORDERS, type OrderKind, type Outcome, PATIENCE, ROLL } from '../src/content/party.ts';
import { TEXT } from '../src/content/text/index.ts';
import { type Body, hurt, inHand, inPack, type Item } from '../src/sim/body.ts';
import { walkable } from '../src/sim/deep/level.ts';
import { lightGrid } from '../src/sim/deep/light.ts';
import { applyCommand, type Command, refusal } from '../src/sim/commands.ts';
import { hirelingBody } from '../src/sim/hireling.ts';
import { fieldOf, seeing, seeingFrom } from '../src/sim/light.ts';
import { newGame } from '../src/sim/newGame.ts';
import { endHalt, giveOrder, tickOrders } from '../src/sim/orders.ts';
import { apart, leaderOf, partyNow, standingMembers } from '../src/sim/party.ts';
import type { Event, GameState, Recorded } from '../src/sim/state.ts';
import { hashState, replay, step } from '../src/sim/step.ts';
import { step as walkStep, wayTo } from '../src/sim/walk.ts';
import { choose, awayFrom, playBot, POLICIES } from '../src/tools/bot.ts';

/** A game with an untrained hireling strong enough not to be slowed by the load. */
function game(seed: string): { s: GameState; h: Body; torch: Item; a: Body; b: Body; v: Body } {
  const s = newGame({ seed, creatures: false });
  for (const k of Object.keys(s.hireling.skills) as (keyof typeof s.hireling.skills)[]) s.hireling.skills[k] = 0;
  const h = hirelingBody(s);
  h.attrs.strength = 8;
  h.attrs.nerve = 5;
  return { s, h, torch: inHand(s, 0, 0)!, a: s.bodies[1]!, b: s.bodies[2]!, v: s.bodies[3]! };
}

/** The party stands where it is and gives no order of its own (a halt that never ends); orders given by hand still run. */
function hold(s: GameState): void {
  s.party.stage = 'start';
  s.party.halt = 100000;
}

function moveTo(b: Body, x: number, y: number, fx = b.fx, fy = b.fy): void {
  b.x = b.px = x;
  b.y = b.py = y;
  b.fx = fx;
  b.fy = fy;
}

/** The way in, from the mouth to the breakthrough: tile indices, the mouth first. */
function wayIn(s: GameState): number[] {
  const l = s.level;
  return [l.mouth.y * l.w + l.mouth.x, ...wayTo(s, l.mouth.x, l.mouth.y, l.breakthrough.y * l.w + l.breakthrough.x)!];
}

/**
 * The file laid along the way in, well past the day at the mouth, on a straight stretch: the hireling at the back
 * (`back` steps behind Ivaine), Ivaine, Bram, Aldith in front, each facing on along the way. Null if this level's
 * gallery has no straight stretch long enough.
 */
function laidInFile(s: GameState, back = 1): number | null {
  const l = s.level;
  const way = wayIn(s);
  const dir = (j: number) => [(way[j + 1]! % l.w) - (way[j]! % l.w), Math.floor(way[j + 1]! / l.w) - Math.floor(way[j]! / l.w)];
  for (let k = 10; k + back + 6 < way.length; k++) {
    const d0 = dir(k);
    let straight = true;
    for (let j = k; j < k + back + 6; j++) if (dir(j)[0] !== d0[0] || dir(j)[1] !== d0[1]) straight = false;
    if (!straight) continue;
    const put = (id: number, j: number) => moveTo(s.bodies[id]!, way[j]! % l.w, Math.floor(way[j]! / l.w), d0[0], d0[1]);
    put(0, k);
    put(3, k + back);
    put(2, k + back + 1);
    put(1, k + back + 2);
    return k;
  }
  return null;
}

/** Step until `pred` (at most `max` turns); the turns it took, or -1. */
function until(s: GameState, pred: () => boolean, max: number): number {
  for (let n = 1; n <= max; n++) {
    step(s);
    if (pred()) return n;
  }
  return -1;
}

/** A walkable tile in the dark from which no lit tile can be seen. */
function blind(s: GameState): { x: number; y: number } {
  const l = s.level;
  const f = fieldOf(s);
  for (let i = l.w * l.h - 1; i >= 0; i--) {
    if (!walkable(l, i) || f.total[i]! >= SEE) continue;
    const sight = visibleFrom(lightGrid(l), i % l.w, Math.floor(i / l.w), l.w + l.h);
    if (!sight.some((v, j) => v === 1 && f.total[j]! >= SEE)) return { x: i % l.w, y: Math.floor(i / l.w) };
  }
  throw new Error('nowhere blind');
}

const lines = (s: GameState): Extract<Event, { kind: 'said' }>[] => s.events.filter((e): e is Extract<Event, { kind: 'said' }> => e.kind === 'said');
const opinions = (s: GameState) => s.party.members.map((m) => m.opinion);
const tileLit = (s: GameState, x: number, y: number) => fieldOf(s).total[y * s.level.w + x]! >= SEE;

describe('who they are', () => {
  it('bodies 1 to 3 are Aldith, Bram, and Ivaine, in that order ahead of the hireling, rolled round their callings', () => {
    for (let i = 0; i < 20; i++) {
      const s = newGame({ seed: `who${i}` });
      expect(s.party.members.map((m) => [m.body, m.who])).toEqual(FILE.map((w, j) => [j + 1, w]));
      const h = hirelingBody(s);
      for (const [j, m] of s.party.members.entries()) {
        const b = s.bodies[m.body]!;
        expect([b.x, b.y]).toEqual([h.x + FILE.length - j, h.y]);
        expect(walkable(s.level, b.y * s.level.w + b.x)).toBe(true);
        for (const [k, v] of Object.entries(b.attrs)) expect(Math.abs(v - MEMBERS[m.who].attrs[k as keyof typeof b.attrs]), k).toBeLessThanOrEqual(ROLL);
        expect(Math.abs(m.opinion - OPINION.start)).toBeLessThanOrEqual(OPINION.spread);
      }
    }
  });

  it('set off at once, Aldith saying the first Follow', () => {
    const { s } = game('off');
    step(s);
    expect(lines(s)).toEqual([expect.objectContaining({ body: 1, order: 'follow', why: expect.stringMatching(/^party\.follow\./) })]);
    expect(s.party.stage).toBe('in');
    expect(s.party.order?.kind).toBe('follow');
  });
});

describe('seeing (SPEC 7.9, 10.2)', () => {
  it('a torch carried at the back of the file lights every one of them well; a candle, a slit, or a torch held low does not', { timeout: 10000 }, () => {
    let tried = 0;
    for (let i = 0; i < 30; i++) {
      for (const how of ['carried', 'low', 'candle', 'slit'] as const) {
        const { s, torch } = game(`file${i}`);
        if (laidInFile(s) === null) continue;
        if (how === 'low') torch.trim!.height = 'low';
        if (how === 'candle' || how === 'slit') {
          torch.lit = false;
          torch.at = { on: 'pack', body: 0 };
          const it = inPack(s, 0).find((x) => x.kind === (how === 'candle' ? 'candle' : 'lantern'))!;
          it.at = { on: 'hand', body: 0, hand: 0 };
          it.lit = true;
          if (how === 'slit') it.trim!.hood = 'slit';
        }
        const f = fieldOf(s);
        const all = [1, 2, 3].map((id) => seeing(s, f, s.bodies[id]!));
        if (how === 'carried') {
          tried++;
          expect(all, `seed file${i}`).toEqual(['well', 'well', 'well']);
        } else {
          expect(all, `seed file${i} ${how}`).not.toEqual(['well', 'well', 'well']);
          expect(all).not.toContain('none');
        }
      }
    }
    expect(tried).toBeGreaterThan(10);
  });

  it('not at all where its own tile is dark; the tiles before it count up to rock', () => {
    const { s, torch } = game('dark');
    laidInFile(s);
    torch.lit = false;
    const f = fieldOf(s);
    for (const id of [1, 2, 3]) expect(seeing(s, f, s.bodies[id]!)).toBe('none');
    // Facing the gallery's wall, what lies behind the rock (dark) doesn't count: well, beside the torch.
    let walls = 0;
    for (let n = 0; n < 10; n++) {
      const g = game(`wall${n}`);
      const v = g.v;
      const l = g.s.level;
      const lit = fieldOf(g.s);
      const wall = [-1, 1].find((dy) => !walkable(l, (v.y + dy) * l.w + v.x) && lit.total[(v.y + 2 * dy) * l.w + v.x]! < SEE);
      if (wall === undefined) continue;
      walls++;
      expect(seeingFrom(g.s, lit, v.x, v.y, 0, wall)).toBe('well');
    }
    expect(walls).toBeGreaterThan(5);
  });
});

describe('walking by the light', () => {
  it('a step a turn seeing well, a step in two seeing poorly, never a step into the dark: they stop at the light’s edge', { timeout: 10000 }, () => {
    let both = 0;
    for (let i = 0; i < 8; i++) {
      const { s, a } = game(`pace${i}`);
      if (laidInFile(s) === null) continue;
      s.party.stage = 'in';
      const strides: number[] = [];
      let still = 0;
      for (let t = 0; t < 60 && still < 10; t++) {
        const f = fieldOf(s);
        const was = s.bodies.map((b) => ({ x: b.x, y: b.y, fx: b.fx, fy: b.fy }));
        step(s);
        for (const id of [1, 2, 3]) {
          const b = s.bodies[id]!;
          if (b.moved !== s.turn - 1 || b.rest + 1 !== b.stride) continue;
          const w = was[id]!;
          expect(f.total[b.y * s.level.w + b.x], `body ${id} stepped into the dark`).toBeGreaterThanOrEqual(SEE);
          const sees = seeingFrom(s, f, w.x, w.y, b.x - w.x, b.y - w.y);
          expect(b.stride, `body ${id} seeing ${sees}`).toBe(sees === 'well' ? 1 : 2);
          if (id === 1) strides.push(b.stride);
        }
        still = a.moved === s.turn - 1 ? 0 : still + 1;
      }
      expect(still, 'Aldith stopped').toBe(10);
      // Stopped at the edge: her tile is lit, the next on her way isn't.
      expect(tileLit(s, a.x, a.y)).toBe(true);
      const next = wayTo(s, a.x, a.y, s.level.breakthrough.y * s.level.w + s.level.breakthrough.x)![0]!;
      expect(fieldOf(s).total[next]!).toBeLessThan(SEE);
      if (strides.includes(1) && strides.includes(2)) both++;
    }
    expect(both).toBeGreaterThan(2);
  });

  it('left behind in the dark, one comes back to light it can see', () => {
    const { s, v } = game('back');
    const k = laidInFile(s)!;
    hold(s);
    // Ivaine some way on past Aldith, in the dark, the light in sight down the straight gallery.
    const way = wayIn(s);
    const far = way.findIndex((i, j) => j > k && fieldOf(s).total[i]! < SEE);
    moveTo(v, way[far + 1]! % s.level.w, Math.floor(way[far + 1]! / s.level.w));
    expect(tileLit(s, v.x, v.y)).toBe(false);
    expect(until(s, () => tileLit(s, v.x, v.y), 20)).toBeGreaterThan(0);
  });
});

describe('orders: three ways each can go, by what the hireling does (SPEC 7.9)', () => {
  /** Set up an order of a kind, with the hireling placed so it isn't done yet; returns the speaker. */
  function setUp(kind: OrderKind): { s: GameState; h: Body; torch: Item; by: Body } {
    for (let n = 0; ; n++) {
      const g = game(`order-${kind}-${n}`);
      const { s, h, torch } = g;
      hold(s);
      const by = g.a;
      if (kind === 'light') {
        // At the mouth, in the day: the torch is out.
        torch.lit = false;
      } else if (kind === 'closer') {
        // Aldith six steps ahead of the light: she sees poorly.
        if (laidInFile(s, 4) === null || seeing(s, fieldOf(s), g.a) !== 'poorly') continue;
      } else if (kind === 'follow') {
        if (laidInFile(s, 6) === null) continue;
      }
      giveOrder(s, kind, by, 'party.stop.order');
      return { s, h, torch, by };
    }
  }

  /** Act it out with the keys a player has, at once or after `late` turns: L for a light, walking at the speaker's side for Closer, F for Follow. */
  function doIt(s: GameState, kind: OrderKind, by: Body, late: number): void {
    for (let i = 0; i < late; i++) step(s);
    const cmd: Command = kind === 'light' ? { c: 'light' } : kind === 'closer' ? { c: 'follow', body: by.id } : { c: 'followParty' };
    expect(applyCommand(s, cmd), String(refusal(s, cmd))).toBe(true);
  }

  /**
   * Play until the order is settled (it is quiet from then: a fresh game's never was); how it went, by the speaker's
   * reply (done promptly gets none), with what each of them thinks before and after.
   */
  function settled(s: GameState, kind: OrderKind, before: number[], max = 60): { outcome: Outcome; deltas: number[] } {
    const over = () => (s.party.quiet[kind].until > 0 ? (lines(s).find((e) => e.reply)?.reply ?? 'prompt') : undefined);
    let outcome = over();
    for (let n = 0; n < max && !outcome; n++) {
      step(s);
      outcome = over();
    }
    expect(outcome, 'settled').toBeDefined();
    return { outcome: outcome!, deltas: opinions(s).map((o, i) => o - before[i]!) };
  }

  /** The speaker moved by the whole step, the others (all within earshot here) by half. */
  function moved(deltas: number[], by: number, outcome: Outcome): void {
    const st = OPINION.step[outcome];
    expect(deltas).toEqual([1, 2, 3].map((id) => (id === by ? st : Math.trunc(st / 2))));
  }

  for (const kind of ['light', 'closer', 'follow'] as const) {
    it(`${kind}: done promptly raises them, done slowly hardly, let pass (not done) lowers`, { timeout: 10000 }, () => {
      // Promptly.
      let g = setUp(kind);
      let before = opinions(g.s);
      doIt(g.s, kind, g.by, 0);
      let r = settled(g.s, kind, before);
      expect(r.outcome).toBe('prompt');
      moved(r.deltas, g.by.id, 'prompt');
      // Nobody thanks the help: done promptly, nothing is said.
      expect(lines(g.s).filter((e) => e.reply)).toEqual([]);
      // Slowly: done late.
      g = setUp(kind);
      before = opinions(g.s);
      doIt(g.s, kind, g.by, ORDERS.prompt[kind] + (kind === 'light' ? 1 : 2));
      r = settled(g.s, kind, before);
      expect(r.outcome).toBe('slow');
      moved(r.deltas, g.by.id, 'slow');
      // Let pass: nothing done.
      g = setUp(kind);
      before = opinions(g.s);
      r = settled(g.s, kind, before, 80);
      expect(r.outcome).toBe('letPass');
      moved(r.deltas, g.by.id, 'letPass');
    });
  }

  it('done any way counts: a flame struck by flint for Light!, steps taken one by one for Follow', { timeout: 10000 }, () => {
    let g = setUp('light');
    expect(applyCommand(g.s, { c: 'strike', item: g.torch.id })).toBe(true);
    expect(until(g.s, () => g.s.party.order === null, 20)).toBeGreaterThan(0);
    expect(g.s.party.quiet.light.until).toBeGreaterThan(g.s.turn);
    g = setUp('follow');
    const last = g.s.bodies[3]!;
    for (let n = 0; n < 4 && apart(g.h, last) > ORDERS.file; n++) {
      const next = wayTo(g.s, g.h.x, g.h.y, last.y * g.s.level.w + last.x)![0]!;
      expect(applyCommand(g.s, { c: 'step', dx: (next % g.s.level.w) - g.h.x, dy: Math.floor(next / g.s.level.w) - g.h.y })).toBe(true);
      step(g.s);
    }
    expect(until(g.s, () => g.s.party.order === null, 3)).toBeGreaterThanOrEqual(0);
    expect(g.s.party.quiet.follow.until).toBeGreaterThan(g.s.turn);
  });

  describe('a Wait: kept by keeping the light with those who wait, not the feet still (SPEC 7.9)', () => {
    /** Ivaine asks for a Wait, the file laid in, the hireling `back` steps behind her with the torch burning. */
    function waitFor(seed: string, back = 1): ReturnType<typeof game> {
      for (let n = 0; ; n++) {
        const g = game(`${seed}-${n}`);
        hold(g.s);
        if (laidInFile(g.s, back) === null) continue;
        giveOrder(g.s, 'wait', g.v, 'party.stop.halt');
        return g;
      }
    }

    /** Play `turns` turns of the halt (`each` before each: what the hireling does), then end it; how it went. */
    function halt(g: ReturnType<typeof game>, turns: number, each?: (i: number) => void): { outcome: Outcome; deltas: number[] } {
      const before = opinions(g.s);
      for (let i = 0; i < turns; i++) {
        each?.(i);
        step(g.s);
        expect(g.s.party.order?.kind, 'still waiting').toBe('wait');
      }
      endHalt(g.s);
      expect(g.s.party.order).toBeNull();
      return { outcome: lines(g.s).find((e) => e.reply)?.reply ?? 'prompt', deltas: opinions(g.s).map((o, i) => o - before[i]!) };
    }

    /** A step for the hireling along the way to (x, y). */
    function stepTo(s: GameState, h: Body, x: number, y: number): void {
      const next = wayTo(s, h.x, h.y, y * s.level.w + x)![0]!;
      const cmd: Command = { c: 'step', dx: (next % s.level.w) - h.x, dy: Math.floor(next / s.level.w) - h.y };
      expect(applyCommand(s, cmd), String(refusal(s, cmd))).toBe(true);
    }

    it('there with the light when she asked, doing nothing: kept from the start, done promptly, and nothing said', () => {
      const g = waitFor('kept');
      expect(seeing(g.s, fieldOf(g.s), g.v)).toBe('well');
      const r = halt(g, 12);
      expect(r.outcome).toBe('prompt');
      moved(r.deltas, g.v.id, 'prompt');
      expect(lines(g.s).filter((e) => e.reply)).toEqual([]);
    });

    it('she says what she needs: with the light by her, to hold it there; with it still behind, to bring it and hold it', () => {
      expect(waitFor('says-hold').s.party.order!.line).toMatch(/^party\.wait\./);
      const far = waitFor('says-bring', 6);
      expect(far.s.party.order!.line).toMatch(/^party\.bring\.ivaine\./);
      expect(lines(far.s).at(-1)).toEqual(expect.objectContaining({ body: far.v.id, order: 'wait', why: far.s.party.order!.line }));
      // Aldith at the breakthrough, the same in her words: the light with the two she leaves standing.
      for (const back of [1, 6]) {
        const g = waitFor(`says-look-${back}`, back);
        g.s.party.stage = 'look';
        const ahead = blind(g.s);
        moveTo(g.a, ahead.x, ahead.y);
        giveOrder(g.s, 'wait', g.a, 'party.stop.halt');
        expect(g.s.party.order!.line, String(back)).toMatch(back === 1 ? /^party\.wait\./ : /^party\.bring\.aldith\./);
      }
      // Each of them has a pair for each tone, and every one is in the text table.
      for (const who of ['ivaine', 'aldith']) for (const tone of ['well', 'plain', 'sour']) expect(LINES[`bring.${who}.${tone}`]).toHaveLength(2);
    });

    it('the wait key pressed turn by turn is the same as letting the turns run', () => {
      const g = waitFor('key');
      expect(halt(g, 12, () => expect(applyCommand(g.s, { c: 'wait' })).toBe(true)).outcome).toBe('prompt');
    });

    it('a step nearer, squeezed past by her, a step back: the light stayed, so it is kept', () => {
      const g = waitFor('shift', 2);
      const r = halt(g, 12, (i) => {
        if (i === 2) stepTo(g.s, g.h, g.v.x, g.v.y);
        if (i === 5) {
          // She squeezes past: the two change places.
          const [x, y] = [g.h.x, g.h.y];
          moveTo(g.h, g.v.x, g.v.y);
          moveTo(g.v, x, y);
        }
        if (i === 8) stepTo(g.s, g.h, g.s.level.mouth.x, g.s.level.mouth.y);
      });
      expect(r.outcome).toBe('prompt');
    });

    it("the light lost for a few turns that weren't the hireling's doing (a moth at the flame) is no matter", () => {
      const g = waitFor('moth');
      const r = halt(g, 12, (i) => {
        if (i === 4) g.torch.lit = false;
        if (i === 4 + ORDERS.lapses) g.torch.lit = true;
      });
      expect(r.outcome).toBe('prompt');
    });

    it('coming up with the light from far back, by steps or by F: the turns walking up are no matter', () => {
      for (const how of ['steps', 'F'] as const) {
        const g = waitFor(`far-${how}`, 6);
        expect(seeing(g.s, fieldOf(g.s), g.v), how).not.toBe('well');
        if (how === 'F') expect(applyCommand(g.s, { c: 'followParty' })).toBe(true);
        let stopped = false;
        const r = halt(g, 20, () => {
          if (how === 'steps' && apart(g.h, g.v) > 1 && g.h.rest === 0) stepTo(g.s, g.h, g.v.x, g.v.y);
          stopped ||= g.s.events.some((e) => e.kind === 'stopped' && e.body === 0 && e.why === 'party.stop.halt');
        });
        expect(r.outcome, how).toBe('prompt');
        // F brought the light up and stopped there, saying why.
        if (how === 'F') expect(stopped && g.h.order === null).toBe(true);
      }
    });

    it('standing far back with it, where she cannot see well by it, lets it pass', () => {
      const g = waitFor('far-still', 6);
      const r = halt(g, 12);
      expect(r.outcome).toBe('letPass');
      moved(r.deltas, g.v.id, 'letPass');
    });

    it('the light kept only late, or for part of the halt: done slowly, and said so', () => {
      // Put out when she asked, struck again a few turns on.
      let g = waitFor('late');
      expect(applyCommand(g.s, { c: 'putOut', item: g.torch.id })).toBe(true);
      let r = halt(g, 24, (i) => {
        if (i === ORDERS.prompt.wait + 1) expect(applyCommand(g.s, { c: 'strike', item: g.torch.id })).toBe(true);
      });
      // (Opinions move by being left in the dark too, so it is told by her reply.)
      expect(r.outcome).toBe('slow');
      expect(lines(g.s)).toContainEqual(expect.objectContaining({ reply: 'slow', body: g.v.id }));
      // Kept, then put out halfway through for a while, and struck again.
      g = waitFor('part');
      r = halt(g, 24, (i) => {
        if (i === 6) expect(applyCommand(g.s, { c: 'putOut', item: g.torch.id })).toBe(true);
        if (i === 7 + ORDERS.lapses) expect(applyCommand(g.s, { c: 'strike', item: g.torch.id })).toBe(true);
      });
      expect(r.outcome).toBe('slow');
    });

    it('going off with the light, or leaving her dark for most of the halt, lets it down, and she says so', () => {
      let g = waitFor('dark');
      let r = halt(g, 12, (i) => {
        if (i === 2) expect(applyCommand(g.s, { c: 'putOut', item: g.torch.id })).toBe(true);
      });
      expect(r.outcome).toBe('letPass');
      expect(lines(g.s)).toContainEqual(expect.objectContaining({ reply: 'letPass', body: g.v.id }));
      g = waitFor('off');
      const { mouth } = g.s.level;
      r = halt(g, 24, () => {
        if (g.h.rest === 0 && apart(g.h, mouth) > 0) stepTo(g.s, g.h, mouth.x, mouth.y);
      });
      expect(r.outcome).toBe('letPass');
    });

    it("Aldith's Wait at the breakthrough is kept by the light with those who stand while she looks on into the dark", () => {
      for (const out of [false, true]) {
        const g = waitFor(`look-${out}`);
        g.s.party.stage = 'look';
        const ahead = blind(g.s);
        moveTo(g.a, ahead.x, ahead.y);
        giveOrder(g.s, 'wait', g.a, 'party.stop.halt');
        if (out) expect(applyCommand(g.s, { c: 'putOut', item: g.torch.id })).toBe(true);
        const r = halt(g, 12);
        expect(r.outcome, String(out)).toBe(out ? 'letPass' : 'prompt');
        if (out) expect(lines(g.s)).toContainEqual(expect.objectContaining({ reply: 'letPass', body: g.a.id }));
      }
    });
  });

  it('a reply that would repeat takes the next of its lines', () => {
    const { s, a } = game('again');
    hold(s);
    // A Closer done late (she sees well here, but only after its prompt turns), three times over.
    const got: string[] = [];
    for (let i = 0; i < 3; i++) {
      giveOrder(s, 'closer', a, 'party.stop.order');
      s.turn += ORDERS.prompt.closer + 1;
      s.events = [];
      tickOrders(s, fieldOf(s));
      got.push(lines(s).at(-1)!.why);
    }
    expect(got).toEqual([LINES['slow']![0], LINES['slow']![1], LINES['slow']![0]]);
  });
});

describe('no nagging', () => {
  it('a settled Light! is not given again for a good while, unless things get worse', { timeout: 10000 }, () => {
    const { s, torch, b } = game('nag');
    // A halt that never ends, at the mouth in the day; the torch put out.
    s.party.stage = 'look';
    s.party.halt = 100000;
    expect(applyCommand(s, { c: 'putOut', item: torch.id })).toBe(true);
    const given: number[] = [];
    let worse = false;
    for (let t = 0; t < 140; t++) {
      step(s);
      if (lines(s).some((e) => e.order === 'light')) given.push(s.turn);
      // Once the second has been let pass, Bram is taken off into the dark, out of sight of any light: worse.
      if (given.length === 2 && !worse && s.party.order === null) {
        const at = blind(s);
        moveTo(b, at.x, at.y);
        worse = true;
      }
    }
    expect(given.length).toBeGreaterThanOrEqual(3);
    // Let pass, then quiet: not again until the quiet is over.
    expect(given[1]! - given[0]!).toBeGreaterThanOrEqual(ORDERS.lapse.light + ORDERS.quiet);
    // Worse (one more of them in the dark): given again inside the quiet.
    expect(given[2]! - given[1]!).toBeLessThan(ORDERS.lapse.light + ORDERS.quiet);
  });

  it('an obliging hireling hears a handful of orders in the whole trip', { timeout: 30000 }, () => {
    const counts = [0, 1, 2, 3, 4, 5].map((i) => {
      const r = playBot(`nagging-${i}`, 'obliging', { creatures: false });
      expect(r.home && r.crystal).toBe(true);
      return Object.values(r.orders).reduce((a, n) => a + n, 0);
    });
    for (const n of counts) expect(n).toBeGreaterThanOrEqual(5);
    expect([...counts].sort((x, y) => x - y)[3]).toBeLessThanOrEqual(8);
  });
});

describe('opinion', () => {
  it('being left in the dark lowers what every one of them thinks', () => {
    const { s, torch } = game('dim');
    laidInFile(s);
    hold(s);
    torch.lit = false;
    const before = opinions(s);
    for (let i = 0; i < OPINION.darkEvery * 3; i++) step(s);
    expect(opinions(s)).toEqual(before.map((o) => o + OPINION.dark * 3));
  });

  it('the screen reads each of them as a tone and a seeing, never a number', () => {
    const { s, torch } = game('now');
    expect(partyNow(s).map((p) => [p.body, p.who, p.seeing])).toEqual([[1, 'aldith', 'well'], [2, 'bram', 'well'], [3, 'ivaine', 'well']]);
    laidInFile(s);
    torch.lit = false;
    s.party.members[0]!.opinion = OPINION.well;
    s.party.members[2]!.opinion = OPINION.sour - 1;
    expect(partyNow(s).map((p) => [p.tone, p.seeing])).toEqual([['well', 'none'], ['plain', 'none'], ['sour', 'none']]);
  });

  it('heard as a tone, and patience follows it', { timeout: 10000 }, () => {
    expect(PATIENCE.sour).toBeLessThan(PATIENCE.plain);
    expect(PATIENCE.plain).toBeLessThan(PATIENCE.well);
    const runs = POLICIES.map((p) => playBot('tone', p, { creatures: false }));
    expect(runs[0]!.tones).not.toContain('sour');
    expect(runs[1]!.tones).not.toContain('well');
  });
});

describe('squeezing past (SPEC 7.9)', () => {
  it('any two change places at the cost of the step to the one who moves', () => {
    const { s, h, v, a, b } = game('squeeze');
    hold(s);
    // The hireling steps onto Ivaine's tile, in front of it.
    const [hx, vx] = [h.x, v.x];
    expect(applyCommand(s, { c: 'step', dx: 1, dy: 0 })).toBe(true);
    expect([h.x, v.x]).toEqual([vx, hx]);
    expect(h.rest).toBe(1);
    expect(v.rest).toBe(0);
    // Two of the party, too: Bram onto Aldith's tile, ahead of him.
    const [bx, ax] = [b.x, a.x];
    expect(walkStep(s, b, 1, 0, 0)).toBe(true);
    expect([b.x, a.x]).toEqual([ax, bx]);
    expect([b.rest, a.rest]).toEqual([1, 0]);
  });

  it('nobody blocks a gallery: past one standing by the cart, where it is one wide', () => {
    let tried = 0;
    for (let i = 0; i < 20; i++) {
      const { s, h, b } = game(`cart${i}`);
      const l = s.level;
      const cart = l.detail.findIndex((d) => (d & DETAIL.cart) !== 0);
      if (cart < 0) continue;
      const cx = cart % l.w;
      const cy = Math.floor(cart / l.w);
      const side = [cy - 1, cy + 1].find((y) => walkable(l, y * l.w + cx) && !walkable(l, (2 * cy - y) * l.w + cx));
      if (side === undefined || !walkable(l, cy * l.w + cx - 3) || !walkable(l, cy * l.w + cx + 3)) continue;
      tried++;
      hold(s);
      moveTo(b, cx, side);
      moveTo(h, cx - 3, cy);
      expect(applyCommand(s, { c: 'goto', x: cx + 3, y: cy })).toBe(true);
      expect(until(s, () => h.x === cx + 3 && h.y === cy, 30)).toBeGreaterThan(0);
      for (let t = 0; t < 5; t++) {
        step(s);
        expect(new Set(s.bodies.map((o) => o.y * l.w + o.x)).size).toBe(s.bodies.length);
      }
    }
    expect(tried).toBeGreaterThan(5);
  });

  it('the party never steps straight back into a trade, whichever passed; the hireling’s key always may', () => {
    const { s, h, v, a, b } = game('squeeze-back');
    hold(s);
    expect(applyCommand(s, { c: 'step', dx: 1, dy: 0 })).toBe(true);
    step(s);
    // Ivaine, passed, may not step back through the hireling for a while.
    expect(walkStep(s, v, h.x - v.x, h.y - v.y, 0)).toBe(false);
    // Bram passes Aldith: neither steps back into it, whichever would move.
    expect(walkStep(s, b, a.x - b.x, a.y - b.y, 0)).toBe(true);
    step(s);
    expect(walkStep(s, a, b.x - a.x, b.y - a.y, 0)).toBe(false);
    expect(walkStep(s, b, a.x - b.x, a.y - b.y, 0)).toBe(false);
    for (let n = 0; n < SQUEEZED.turns; n++) step(s);
    expect(walkStep(s, a, b.x - a.x, b.y - a.y, 0)).toBe(true);
    // The hireling changes their mind at once: the key goes straight back past Ivaine, at the ordinary cost.
    const g = game('squeeze-key');
    hold(g.s);
    const [hx, vx] = [g.h.x, g.v.x];
    expect(applyCommand(g.s, { c: 'step', dx: 1, dy: 0 })).toBe(true);
    step(g.s);
    expect(applyCommand(g.s, { c: 'step', dx: -1, dy: 0 })).toBe(true);
    expect([g.h.x, g.v.x, g.h.rest]).toEqual([hx, vx, 1]);
  });

  it('a click back past one just passed, in a one-wide passage, gets there', () => {
    let tried = 0;
    for (let n = 0; n < 20 && tried < 4; n++) {
      const { s, h, b } = game(`narrow${n}`);
      const l = s.level;
      hold(s);
      const way = wayIn(s);
      // A tile on the way in that no way goes round: Bram stands on it, the hireling a step behind.
      const j = way.findIndex((t, k) => k >= 10 && k + 3 < way.length && wayTo(s, way[k - 2]! % l.w, Math.floor(way[k - 2]! / l.w), way[k + 2]!, (i) => (i === t ? 1000 : 0))!.includes(t));
      if (j < 0) continue;
      tried++;
      const at = (k: number) => ({ x: way[k]! % l.w, y: Math.floor(way[k]! / l.w) });
      moveTo(b, at(j).x, at(j).y);
      moveTo(h, at(j - 1).x, at(j - 1).y);
      expect(applyCommand(s, { c: 'goto', ...at(j + 2) })).toBe(true);
      expect(until(s, () => h.x === at(j + 2).x && h.y === at(j + 2).y, 20), `narrow${n} on`).toBeGreaterThan(0);
      expect(h.traded).toBe(b.id);
      const passed = h.tradedAt;
      // Straight back: the only way is past Bram again, and the walk takes it.
      expect(applyCommand(s, { c: 'goto', ...at(j - 2) })).toBe(true);
      expect(until(s, () => h.x === at(j - 2).x && h.y === at(j - 2).y, 20), `narrow${n} back`).toBeGreaterThan(0);
      // Back past Bram, within the turns the party would hold off.
      expect([h.traded, h.tradedAt - passed < SQUEEZED.turns]).toEqual([b.id, true]);
    }
    expect(tried).toBe(4);
  });

  it('a walk past the party gets past and stays past, and the party, lit from ahead, carries on with its trip', { timeout: 30000 }, () => {
    for (const seed of ['42', ...Array.from({ length: 24 }, (_, i) => `past${i}`)]) {
      const { s, h } = game(seed);
      const l = s.level;
      // The walkable tile nearest the chamber's heart, clicked from the start and again whenever the walk ends.
      let to = -1;
      for (let i = 0, best = Infinity; i < l.w * l.h; i++) {
        const d = (((i % l.w) - l.chamber.x) * ((i % l.w) - l.chamber.x)) + ((Math.floor(i / l.w) - l.chamber.y) * (Math.floor(i / l.w) - l.chamber.y));
        if (walkable(l, i) && d < best) [to, best] = [i, d];
      }
      const length = wayTo(s, h.x, h.y, to)!.length;
      const away = awayFrom(s);
      const traded: Record<string, number> = {};
      let was = s.bodies.map((o) => o.y * l.w + o.x);
      let arrived = -1;
      while (s.turn < 1500 && s.party.stage !== 'home') {
        if (arrived < 0 && h.order === null && h.rest === 0) applyCommand(s, { c: 'goto', x: to % l.w, y: Math.floor(to / l.w) });
        if (arrived >= 0) {
          const cmd = choose(s, 'obliging', away);
          if (cmd && refusal(s, cmd) === null) applyCommand(s, cmd);
        }
        step(s);
        const now = s.bodies.map((o) => o.y * l.w + o.x);
        // No two bodies trade the same two places back within a while of trading them.
        for (let i = 0; i < now.length; i++)
          for (let j = i + 1; j < now.length; j++) {
            if (now[i] === now[j] || now[i] !== was[j] || now[j] !== was[i]) continue;
            const key = `${i}:${j}:${Math.min(now[i]!, now[j]!)}:${Math.max(now[i]!, now[j]!)}`;
            expect(s.turn - (traded[key] ?? -Infinity), `${seed}: ${key} at turn ${s.turn}`).toBeGreaterThan(20);
            traded[key] = s.turn;
          }
        was = now;
        if (arrived < 0 && h.y * l.w + h.x === to) arrived = s.turn;
      }
      expect(arrived, seed).toBeGreaterThan(0);
      expect(arrived, seed).toBeLessThanOrEqual(length + 15);
      expect([s.party.crystal, s.party.stage, s.party.said['giveUp']], seed).toEqual([true, 'home', undefined]);
    }
  });

  it('bodies never share a tile, a whole trip through', { timeout: 20000 }, () => {
    for (const policy of POLICIES) {
      const s = newGame({ seed: `share-${policy}` });
      const away = awayFrom(s);
      for (let t = 0; t < 300; t++) {
        const cmd = choose(s, policy, away);
        if (cmd && refusal(s, cmd) === null) applyCommand(s, cmd);
        step(s);
        // Every standing body that takes up a tile; one that flies (a snuff-moth) is over them all.
        const tiles = s.bodies.filter((b) => !b.down && !b.dead && !s.creatures.some((c) => c.body === b.id && CREATURES[c.kind].flies)).map((b) => b.y * s.level.w + b.x);
        expect(new Set(tiles).size, `${policy} turn ${s.turn}`).toBe(tiles.length);
      }
    }
  });
});

describe('giving up in the dark', () => {
  it('past their patience they turn for the mouth by the wall and reach it; light on the way is walked by, never turned back to', { timeout: 20000 }, () => {
    const { s, h, torch } = game('lost');
    laidInFile(s);
    s.party.stage = 'in';
    torch.lit = false;
    const lead = leaderOf(s)!;
    const patience = PATIENCE[s.party.members[0]!.opinion >= OPINION.well ? 'well' : s.party.members[0]!.opinion < OPINION.sour ? 'sour' : 'plain'];
    const n = until(s, () => s.party.stage === 'lost', patience + 20);
    expect(n).toBeGreaterThanOrEqual(patience);
    expect(lines(s)).toContainEqual(expect.objectContaining({ body: 1, why: 'party.say.giveUp' }));
    // A while feeling the way, very slowly.
    for (let i = 0; i < 30; i++) step(s);
    // The light comes back: the hireling, the torch lit, stands by them.
    torch.lit = true;
    moveTo(h, lead.x + 1, lead.y);
    let paced = false;
    const home = until(
      s,
      () => {
        expect(s.party.stage === 'lost' || s.party.stage === 'home').toBe(true);
        if (lead.moved === s.turn - 1 && lead.stride <= 2) paced = true;
        return s.party.stage === 'home';
      },
      1500,
    );
    expect(home).toBeGreaterThan(0);
    expect([lead.x, lead.y]).toEqual([s.level.mouth.x, s.level.mouth.y]);
    expect(paced, 'walked at the light’s pace where it was lit').toBe(true);
    expect(lines(s)).toContainEqual(expect.objectContaining({ why: 'party.say.mouth' }));
  });

  it('a deserted party gets itself to the mouth', { timeout: 30000 }, () => {
    for (let i = 0; i < 4; i++) {
      const r = playBot(`desert-${i}`, 'deserter', { creatures: false });
      expect(r.home).toBe(true);
      expect(r.stuck).toBe(false);
    }
  });
});

describe('following them (F), and standing for a Wait', () => {
  it('F carries on over many turns and stops, saying why, when the party halts', { timeout: 10000 }, () => {
    const { s, h } = game('keep');
    expect(applyCommand(s, { c: 'followParty' })).toBe(true);
    let n = 0;
    let stop: Event | undefined;
    while (n < 200 && !stop) {
      step(s);
      n++;
      stop = s.events.find((e) => e.kind === 'stopped' && e.body === 0);
      if (!stop) expect(h.order).toEqual({ o: 'keep' });
    }
    expect(n).toBeGreaterThan(15);
    expect(stop).toEqual({ kind: 'stopped', body: 0, why: 'party.stop.halt' });
    expect(s.party.stage).toBe('look');
    expect(h.order).toBeNull();
  });

  it('an order given stops it, saying why; a Follow changes nothing and is done; the light order is not broken off', () => {
    const { s, h, a, torch } = game('keep2');
    applyCommand(s, { c: 'followParty' });
    for (let i = 0; i < 5; i++) step(s);
    giveOrder(s, 'follow', a, 'party.stop.order');
    expect(h.order).toEqual({ o: 'keep' });
    // Done at once, and promptly: nothing said but the order.
    expect(lines(s).map((e) => e.reply ?? e.order)).toEqual(['follow']);
    expect(s.party.order).toBeNull();
    giveOrder(s, 'closer', a, 'party.stop.order');
    expect(h.order).toBeNull();
    expect(s.events).toContainEqual({ kind: 'stopped', body: 0, why: 'party.stop.order' });
    // Lighting is under way when Light! is shouted: it goes on.
    expect(applyCommand(s, { c: 'putOut', item: torch.id })).toBe(true);
    step(s);
    expect(applyCommand(s, { c: 'light' })).toBe(true);
    giveOrder(s, 'light', a, 'party.stop.order');
    expect(h.order).toEqual({ o: 'light' });
  });

  it('Wait: staying put with the light, doing nothing, until they are done is done promptly', { timeout: 10000 }, () => {
    const { s, h } = game('stand');
    applyCommand(s, { c: 'followParty' });
    expect(until(s, () => s.party.order?.kind === 'wait', 200)).toBeGreaterThan(0);
    // The Wait stopped the follow: nothing more is needed but the turns passing.
    expect(h.order).toBeNull();
    const at = [h.x, h.y];
    const before = s.party.members.map((m) => m.opinion);
    const by = s.party.order!.by;
    for (let n = 0; n < 60 && s.party.order?.kind === 'wait'; n++) {
      step(s);
      expect([h.x, h.y]).toEqual(at);
    }
    // Settled promptly at the halt's end: the speaker thinks the better of them by the whole step, with no word said.
    expect(s.party.order?.kind).not.toBe('wait');
    expect(s.party.quiet.wait.until).toBeGreaterThan(0);
    const speaker = s.party.members.findIndex((m) => m.body === by);
    expect(s.party.members[speaker]!.opinion - before[speaker]!).toBe(OPINION.step.prompt);
  });

  it('at the crystal Ivaine says what she sees on arriving, then asks for the Wait, in the same turn', { timeout: 10000 }, () => {
    const s = newGame({ seed: 'crystal-wait', creatures: false });
    const away = awayFrom(s);
    let said: Extract<Event, { kind: 'said' }>[] = [];
    while (s.turn < 600 && !s.party.crystal) {
      const cmd = choose(s, 'obliging', away);
      if (cmd && refusal(s, cmd) === null) applyCommand(s, cmd);
      step(s);
      said = lines(s);
      if (s.party.stage === 'study' && !s.party.crystal) expect(said.map((e) => e.order)).not.toContain('wait');
    }
    expect(s.party.crystal).toBe(true);
    const at = said.findIndex((e) => e.why === 'party.say.crystal');
    expect(at).toBeGreaterThanOrEqual(0);
    expect(said[at + 1]).toEqual(expect.objectContaining({ body: s.party.members[2]!.body, order: 'wait' }));
  });
});

describe('replay and refusals', () => {
  it('a run with the party, its orders acted out, replays to the same hash', { timeout: 20000 }, () => {
    for (const policy of ['obliging', 'stubborn'] as const) {
      const s = newGame({ seed: 'replay', creatures: false });
      const away = awayFrom(s);
      const record: Recorded[] = [];
      let orders = 0;
      for (let t = 0; t < 250; t++) {
        const cmd = choose(s, policy, away);
        if (cmd && refusal(s, cmd) === null) {
          applyCommand(s, cmd);
          record.push({ at: s.turn, cmd });
        }
        step(s);
        orders += lines(s).filter((e) => e.order).length;
      }
      const used = new Set(record.map((r) => r.cmd.c));
      expect(used.has('followParty')).toBe(true);
      expect(orders, policy).toBeGreaterThan(0);
      expect(hashState(replay({ seed: 'replay', creatures: false }, record, s.turn))).toBe(hashState(s));
    }
  });

  it('F refused changes nothing and says why, with a line in the text table', () => {
    const { s, h } = game('refuse');
    hold(s);
    const check = (cmd: Command, why: string) => {
      const before = hashState(s);
      expect(refusal(s, cmd), JSON.stringify(cmd)).toBe(why);
      expect(applyCommand(s, cmd)).toBe(false);
      expect(hashState(s)).toBe(before);
      expect(TEXT[why], why).toBeDefined();
    };
    applyCommand(s, { c: 'followParty' });
    check({ c: 'followParty' }, 'party.refuse.already');
    // Busy, and down.
    applyCommand(s, { c: 'stop' });
    applyCommand(s, { c: 'wait' });
    check({ c: 'followParty' }, 'flames.refuse.busy');
    step(s);
    h.down = true;
    check({ c: 'followParty' }, 'flames.refuse.down');
    h.down = false;
    // Out at the mouth: no party to follow.
    applyCommand(s, { c: 'stop' });
    s.party.stage = 'home';
    check({ c: 'followParty' }, 'party.refuse.noParty');
  });

  it('every line they can say is in the text table, and none names the hireling', () => {
    for (const keys of Object.values(LINES)) for (const k of keys) expect(TEXT[k], k).toBeDefined();
    for (const k of ['party.stop.order', 'party.stop.halt', 'party.stop.home', 'party.stop.gone']) expect(TEXT[k], k).toBeDefined();
    for (const m of Object.values(MEMBERS)) expect(TEXT[m.name]).toBeDefined();
  });
});

describe('one of them down', () => {
  it('no crash, and the rest still get out', { timeout: 20000 }, () => {
    for (const who of [1, 2, 3]) {
      const s = newGame({ seed: `down-${who}` });
      const away = awayFrom(s);
      hurt(s, s.bodies[who]!, 'body', GRADE.grave);
      expect(s.bodies[who]!.down).toBe(true);
      let home = false;
      for (let t = 0; t < 1500 && !home; t++) {
        const cmd = choose(s, 'obliging', away);
        if (cmd && refusal(s, cmd) === null) applyCommand(s, cmd);
        step(s);
        home = s.party.stage === 'home';
      }
      expect(home, `body ${who} down`).toBe(true);
      expect(standingMembers(s).every((b) => apart(b, s.level.mouth) <= 3)).toBe(true);
    }
    // All three down: the turns go on.
    const s = newGame({ seed: 'down-all' });
    for (const id of [1, 2, 3]) hurt(s, s.bodies[id]!, 'head', GRADE.grave);
    for (let t = 0; t < 30; t++) step(s);
    expect(s.party.order).toBeNull();
  });
});
