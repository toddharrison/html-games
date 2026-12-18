// The scripted hireling (src/tools/bot.ts): each way of being the help plays an expedition to its end, the obliging
// one's binding, and the orders acted out (the obliging one does them, the stubborn one doesn't); the careful one's
// flame, binding, place in a fight, and the moth; the coward's backing off, coming back, and each cause of running;
// and a run of each of those two replayed.

import { describe, expect, it } from 'vitest';
import { GRADE } from '../src/content/body.ts';
import { MOTH } from '../src/content/creatures.ts';
import { BURN } from '../src/content/flames.ts';
import { ORDERS } from '../src/content/party.ts';
import { type Body, hurt, inHand, inPack } from '../src/sim/body.ts';
import { applyCommand, canAct, type Command, refusal } from '../src/sim/commands.ts';
import { seenCreatures } from '../src/sim/creatures.ts';
import { walkable } from '../src/sim/deep/level.ts';
import { hirelingBody } from '../src/sim/hireling.ts';
import { fieldOf, flameOf, gutterOf, seeing, stretchOf } from '../src/sim/light.ts';
import { newGame } from '../src/sim/newGame.ts';
import { giveOrder } from '../src/sim/orders.ts';
import { apart, standingMembers } from '../src/sim/party.ts';
import type { GameState, Recorded } from '../src/sim/state.ts';
import { hashState, replay, step } from '../src/sim/step.ts';
import { wayTo } from '../src/sim/walk.ts';
import { awayFrom, choose, EARLY, GUARD, playBot, POLICIES, reachOf, TURNS } from '../src/tools/bot.ts';

describe('the scripted hireling', () => {
  it('each way of being the help plays an expedition to one of its endings, and the counts agree with it', { timeout: 25000 }, () => {
    for (const policy of POLICIES) {
      const r = playBot('42', policy);
      expect(r.end, policy).not.toBeNull();
      expect(r.turns, policy).toBeLessThan(TURNS);
      expect(r.deaths.some((d) => d.who === 'hireling'), policy).toBe(r.end === 'dead');
      if (policy === 'obliging') expect(r.end).toBe('withParty');
    }
  });

  it('the obliging one binds someone down beside it, and its own wound with no creature in sight', () => {
    const s = newGame({ seed: '42', creatures: false });
    const h = hirelingBody(s);
    const aldith = s.bodies[1]!;
    hurt(s, aldith, 'body', GRADE.grave);
    expect(aldith.down).toBe(true);
    aldith.x = h.x;
    aldith.y = h.y;
    expect(choose(s, 'obliging', awayFrom(s))).toEqual({ c: 'bind', body: aldith.id });
    expect(choose(s, 'stubborn', awayFrom(s))).not.toEqual({ c: 'bind', body: aldith.id });

    const t = newGame({ seed: '42', creatures: false });
    hurt(t, hirelingBody(t), 'leftLeg', GRADE.wound);
    expect(choose(t, 'obliging', awayFrom(t))).toEqual({ c: 'bind', body: 0 });
  });
});

describe('orders, acted out (no key does an order)', () => {
  /** A fresh game at the mouth, no creatures, the party a few steps in, and an order of a kind given by Aldith. */
  function ordered(kind: 'light' | 'closer' | 'follow' | 'wait') {
    const s = newGame({ seed: '42', creatures: false });
    const h = hirelingBody(s);
    const a = s.bodies[1]!;
    if (kind === 'light') for (const it of s.items) it.lit = false;
    giveOrder(s, kind, a, 'party.stop.order');
    return { s, h, a };
  }

  it('the obliging one: a light going for Light!, walking at the speaker’s side for Closer, F for Follow, staying put by them for a Wait', () => {
    let g = ordered('light');
    expect(choose(g.s, 'obliging', awayFrom(g.s))).toEqual({ c: 'light' });
    g = ordered('closer');
    expect(choose(g.s, 'obliging', awayFrom(g.s))).toEqual({ c: 'follow', body: g.a.id });
    g = ordered('follow');
    expect(choose(g.s, 'obliging', awayFrom(g.s))).toEqual({ c: 'followParty' });
    g = ordered('wait');
    expect(apart(g.h, g.a)).toBeLessThanOrEqual(ORDERS.file);
    expect(choose(g.s, 'obliging', awayFrom(g.s))).toBeNull();
  });

  /** A Wait from Ivaine some way into the gallery, the hireling beside Aldith and well back from Ivaine. */
  function ivaineWaits() {
    const s = newGame({ seed: '42', creatures: false });
    const { w, mouth, breakthrough } = s.level;
    const way = wayTo(s, mouth.x, mouth.y, breakthrough.y * w + breakthrough.x)!;
    const put = (id: number, j: number) => {
      const b = s.bodies[id]!;
      b.x = b.px = way[j]! % w;
      b.y = b.py = Math.floor(way[j]! / w);
    };
    put(0, 10);
    put(1, 11);
    put(2, 12);
    put(3, 10 + ORDERS.file + 3);
    giveOrder(s, 'wait', s.bodies[3]!, 'party.stop.halt');
    return { s, h: hirelingBody(s), v: s.bodies[3]! };
  }

  /** Where a step command would put the hireling. */
  const after = (h: { x: number; y: number }, cmd: unknown) => {
    const c = cmd as { c: string; dx: number; dy: number };
    expect(c.c).toBe('step');
    return { x: h.x + c.dx, y: h.y + c.dy };
  };

  it('the obliging one brings the light to the one who asked a Wait, not to whoever is nearest', () => {
    const { s, h, v } = ivaineWaits();
    expect(apart(h, s.bodies[1]!)).toBe(1);
    expect(apart(after(h, choose(s, 'obliging', awayFrom(s))), v)).toBeLessThan(apart(h, v));
  });

  it('the stubborn one: stays where it is when called closer; asked to Wait, takes the light away toward the mouth till none of them is near, and follows again once they move on', () => {
    let g = ordered('closer');
    expect(choose(g.s, 'stubborn', awayFrom(g.s))).toBeNull();
    const { s, h } = ivaineWaits();
    const mouth = s.level.mouth;
    expect(apart(after(h, choose(s, 'stubborn', awayFrom(s))), mouth)).toBeLessThan(apart(h, mouth));
    // Well off: nothing more.
    h.x = h.px = mouth.x;
    h.y = h.py = mouth.y;
    expect(choose(s, 'stubborn', awayFrom(s))).toBeNull();
    // They move on: it follows again.
    s.party.order = null;
    h.order = null;
    expect(choose(s, 'stubborn', awayFrom(s))).toEqual({ c: 'followParty' });
    g = ordered('follow');
    expect(choose(g.s, 'stubborn', awayFrom(g.s))).toEqual({ c: 'followParty' });
  });
});

/** A fresh game with the hireling at step `at` of the way in from the mouth and the three at the steps given (Aldith, Bram, Ivaine). */
function laidOut(creatures: boolean, at: number, three: [number, number, number]) {
  const s = newGame({ seed: '42', creatures });
  const { w, mouth, breakthrough } = s.level;
  const way = wayTo(s, mouth.x, mouth.y, breakthrough.y * w + breakthrough.x)!;
  const tile = (j: number) => ({ x: way[j]! % w, y: Math.floor(way[j]! / w) });
  const put = (b: Body, p: { x: number; y: number }) => {
    b.x = b.px = p.x;
    b.y = b.py = p.y;
  };
  put(s.bodies[0]!, tile(at));
  three.forEach((j, k) => put(s.bodies[1 + k]!, tile(j)));
  // The creatures where they live are far off; each test brings the one it wants.
  return { s, h: hirelingBody(s), tile, put };
}

/** The torch burning in the hireling's hand. */
const torchOf = (s: GameState) => [inHand(s, 0, 0), inHand(s, 0, 1)].find((it) => it?.lit)!;

/** A creature of a kind brought to (x, y), awake: a moth making for the hireling's torch, a tapper not shy. */
function bring(s: GameState, kind: 'moth' | 'tapper', p: { x: number; y: number }) {
  const c = s.creatures.find((x) => x.kind === kind)!;
  const b = s.bodies[c.body]!;
  b.x = b.px = p.x;
  b.y = b.py = p.y;
  c.awake = true;
  if (kind === 'moth') c.want = torchOf(s).id;
  else c.shy = -1;
  return { c, b };
}

/** How well each of the three standing sees, now and after a command (applied to a copy). */
function sightAfter(s: GameState, cmd: Command) {
  const look = (t: GameState) => {
    const field = fieldOf(t);
    return standingMembers(t).map((b) => seeing(t, field, b));
  };
  const t = structuredClone(s);
  expect(applyCommand(t, cmd)).toBe(true);
  return { before: look(s), after: look(t), t };
}

const RANK = { none: 0, poorly: 1, well: 2 } as const;

describe('the careful hireling', () => {
  it('lights the next flame before the one in hand gutters, while it has a spare (the obliging one waits for the gutter)', () => {
    const { s } = laidOut(false, 6, [8, 7, 5]);
    const torch = torchOf(s);
    torch.life = stretchOf('torch') + EARLY - BURN;
    expect(gutterOf('torch', torch.life)).toBe(0);
    const spare = inPack(s, 0).find((it) => it.kind === 'torch')!;
    expect(choose(s, 'careful', awayFrom(s))).toEqual({ c: 'draw', item: spare.id });
    expect(choose(s, 'obliging', awayFrom(s))).not.toEqual({ c: 'draw', item: spare.id });
    // Out of the pack, it is lit from the first.
    applyCommand(s, { c: 'draw', item: spare.id });
    while (!canAct(s)) step(s);
    expect(choose(s, 'careful', awayFrom(s))).toEqual({ c: 'lightFrom', item: spare.id, from: torch.id });
    // Two burning and neither guttering, both are kept; no spare left, nothing is drawn.
    const t = laidOut(false, 6, [8, 7, 5]).s;
    torchOf(t).life = stretchOf('torch') + EARLY - BURN;
    for (const it of inPack(t, 0)) if (flameOf(it)) it.life = 0;
    expect(choose(t, 'careful', awayFrom(t))?.c).not.toBe('draw');
  });

  it('binds its own wound once nothing seen is within reach of it, though a creature is still in sight (the obliging one waits)', () => {
    const { s, h, tile } = laidOut(true, 6, [9, 8, 7]);
    hurt(s, h, 'leftLeg', GRADE.wound);
    const { b: moth } = bring(s, 'moth', tile(6 + MOTH.speed + 3));
    expect(seenCreatures(s, fieldOf(s), h.id)).toContain(moth);
    expect(apart(moth, h)).toBeGreaterThan(reachOf(s, moth));
    expect(choose(s, 'careful', awayFrom(s))).toEqual({ c: 'bind', body: h.id });
    expect(choose(s, 'obliging', awayFrom(s))).not.toEqual({ c: 'bind', body: h.id });
    // Within reach: it waits.
    moth.x = tile(6 + MOTH.speed).x;
    moth.y = tile(6 + MOTH.speed).y;
    expect(apart(moth, h)).toBeLessThanOrEqual(reachOf(s, moth));
    expect(choose(s, 'careful', awayFrom(s))).not.toEqual({ c: 'bind', body: h.id });
  });

  it('in a fight, steps to put a fighter between itself and the creature, none of the three seeing worse for it', () => {
    const { s, h, tile, put } = laidOut(true, 8, [8, 4, 3]);
    const l = s.level;
    const tapper = bring(s, 'tapper', tile(11)).b;
    // Aldith beside the hireling, as near the tapper as it is: not yet between.
    const beside = [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, -1], [1, -1], [-1, 1]]
      .map(([dx, dy]) => ({ x: h.x + dx!, y: h.y + dy! }))
      .find((p) => walkable(l, p.y * l.w + p.x) && apart(p, tapper) === apart(h, tapper) && !(p.x === tile(9).x && p.y === tile(9).y) && !(p.x === tile(7).x && p.y === tile(7).y))!;
    expect(beside).toBeDefined();
    put(s.bodies[1]!, beside);
    expect(seenCreatures(s, fieldOf(s), h.id)).toContain(tapper);
    const cmd = choose(s, 'careful', awayFrom(s))!;
    expect(cmd.c).toBe('step');
    const { before, after, t } = sightAfter(s, cmd);
    const at = hirelingBody(t);
    expect(apart(t.bodies[1]!, tapper)).toBeLessThan(apart(at, tapper));
    after.forEach((v, i) => expect(RANK[v], `${i}`).toBeGreaterThanOrEqual(RANK[before[i]!]));
    // There, it stays.
    expect(choose(t, 'careful', awayFrom(t))).toBeNull();
  });

  it('a moth on the flame in its hand, shrunk to half what it bears: it sets the flame down, never leaving the three in the dark, and takes it up once no moth wants it', () => {
    const { s, h } = laidOut(true, 6, [8, 7, 5]);
    const torch = torchOf(s);
    const { c } = bring(s, 'moth', h);
    c.on = torch.id;
    torch.shrunk = GUARD - 1;
    expect(choose(s, 'careful', awayFrom(s))?.c).not.toBe('drop');
    torch.shrunk = GUARD;
    const cmd = choose(s, 'careful', awayFrom(s))!;
    expect(cmd).toEqual({ c: 'drop', hand: torch.at.on === 'hand' ? torch.at.hand : -1 });
    expect(choose(s, 'obliging', awayFrom(s))?.c).not.toBe('drop');
    const { after, t } = sightAfter(s, cmd);
    for (const v of after) expect(v).not.toBe('none');
    // Down and wanted, it stays by it; no moth wanting it, it takes it up (the setting down's turn passed by hand).
    hirelingBody(t).rest = 0;
    const mothThere = t.creatures.find((x) => x.body === c.body)!;
    expect(choose(t, 'careful', awayFrom(t))).toBeNull();
    mothThere.on = -1;
    mothThere.want = -1;
    expect(choose(t, 'careful', awayFrom(t))).toEqual({ c: 'take', item: torch.id });
  });

  it('a moth on its flame where setting it down would leave one of the three in the dark: it keeps it in hand', () => {
    // Ivaine nine steps back in the gallery, where the torch in hand lights her a little and set down (`FLOOR`'s
    // reach) not at all.
    const { s, h } = laidOut(true, 24, [25, 26, 15]);
    const torch = torchOf(s);
    const field = fieldOf(s);
    expect(seeing(s, field, s.bodies[3]!)).not.toBe('none');
    const { c } = bring(s, 'moth', h);
    c.on = torch.id;
    torch.shrunk = GUARD;
    const drop = { c: 'drop', hand: torch.at.on === 'hand' ? torch.at.hand : 0 } as const;
    expect(sightAfter(s, drop).after).toContain('none');
    expect(choose(s, 'careful', awayFrom(s))).not.toEqual(drop);
  });
});

describe('the cowardly hireling', () => {
  it('quiet, it does as it is told, as the obliging one would', () => {
    for (const kind of ['light', 'closer', 'follow', 'wait'] as const) {
      const s = newGame({ seed: '42', creatures: false });
      if (kind === 'light') for (const it of s.items) it.lit = false;
      giveOrder(s, kind, s.bodies[1]!, 'party.stop.order');
      expect(choose(s, 'cowardly', awayFrom(s)), kind).toEqual(choose(s, 'obliging', awayFrom(s)));
    }
  });

  it('a creature seen, it backs off toward the mouth with its light till it sees none; the fight over, it comes back', () => {
    const { s, h, tile } = laidOut(true, 10, [12, 11, 13]);
    const mouth = s.level.mouth;
    const { b: tapper } = bring(s, 'tapper', tile(14));
    expect(seenCreatures(s, fieldOf(s), h.id)).toContain(tapper);
    const back = choose(s, 'cowardly', awayFrom(s)) as { c: string; dx: number; dy: number };
    expect(back.c).toBe('step');
    expect(apart({ x: h.x + back.dx, y: h.y + back.dy }, mouth)).toBeLessThan(apart(h, mouth));
    expect(torchOf(s).lit).toBe(true);
    // Out of its sight, the fight still on: it stays where it is.
    tapper.x = tapper.px = s.creatures.find((c) => c.body === tapper.id)!.home.x;
    tapper.y = tapper.py = s.creatures.find((c) => c.body === tapper.id)!.home.y;
    expect(seenCreatures(s, fieldOf(s), h.id)).not.toContain(tapper);
    s.party.fight = { since: s.turn, last: s.turn, blow: -1, foes: [tapper.id] };
    expect(choose(s, 'cowardly', awayFrom(s))).toBeNull();
    // Called clear: it follows them again.
    s.party.fight = null;
    expect(choose(s, 'cowardly', awayFrom(s))).toEqual({ c: 'followParty' });
  });

  /** The way up from where it is: going to the mouth (or, there, leaving). */
  const makesForTheMouth = (s: GameState) => {
    const m = s.level.mouth;
    expect(choose(s, 'cowardly', awayFrom(s))).toEqual({ c: 'goto', x: m.x, y: m.y });
    expect(choose(s, 'obliging', awayFrom(s))).not.toEqual({ c: 'goto', x: m.x, y: m.y });
  };

  it('makes for the mouth when hurt, when it sees one of the three go down, and when its last flame is out', () => {
    let g = laidOut(false, 10, [12, 11, 13]);
    hurt(g.s, g.h, 'leftArm', GRADE.graze);
    makesForTheMouth(g.s);
    g = laidOut(false, 10, [12, 11, 13]);
    hurt(g.s, g.s.bodies[1]!, 'body', GRADE.grave);
    expect(g.s.bodies[1]!.down).toBe(true);
    makesForTheMouth(g.s);
    g = laidOut(false, 10, [12, 11, 13]);
    for (const it of g.s.items) if (flameOf(it) && it.at.on !== 'floor' && it.at.body === 0) {
      it.lit = false;
      it.life = 0;
    }
    makesForTheMouth(g.s);
  });

  it('running, it goes up without them: the ending is "ran" while any of the three is alive below', () => {
    const { s, h } = laidOut(false, 10, [12, 11, 13]);
    hurt(s, h, 'leftArm', GRADE.graze);
    const away = awayFrom(s);
    while (!s.end && s.turn < 300) {
      const cmd = choose(s, 'cowardly', away);
      if (cmd && refusal(s, cmd) === null) applyCommand(s, cmd);
      if (!s.end) step(s);
    }
    expect(s.end?.kind).toBe('ran');
  });
});

describe('the two tempers replay', () => {
  it('a run of each, with creatures, recorded and replayed, gives the same hash', { timeout: 10000 }, () => {
    for (const policy of ['careful', 'cowardly'] as const) {
      const s = newGame({ seed: 'replay' });
      const away = awayFrom(s);
      const record: Recorded[] = [];
      for (let t = 0; t < 400 && !s.end; t++) {
        const cmd = choose(s, policy, away);
        if (cmd && refusal(s, cmd) === null) {
          applyCommand(s, cmd);
          record.push({ at: s.turn, cmd });
        }
        if (!s.end) step(s);
      }
      expect(record.length, policy).toBeGreaterThan(0);
      expect(hashState(replay({ seed: 'replay' }, record, s.turn)), policy).toBe(hashState(s));
    }
  });
});
