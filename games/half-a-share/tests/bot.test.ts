// The scripted hireling (src/tools/bot.ts): each way of being the help plays an expedition to its end, the obliging
// one's binding, and the orders acted out (the obliging one does them, the stubborn one doesn't).

import { describe, expect, it } from 'vitest';
import { GRADE } from '../src/content/body.ts';
import { ORDERS } from '../src/content/party.ts';
import { hurt } from '../src/sim/body.ts';
import { hirelingBody } from '../src/sim/hireling.ts';
import { newGame } from '../src/sim/newGame.ts';
import { giveOrder } from '../src/sim/orders.ts';
import { apart } from '../src/sim/party.ts';
import { wayTo } from '../src/sim/walk.ts';
import { awayFrom, choose, playBot, POLICIES, TURNS } from '../src/tools/bot.ts';

describe('the scripted hireling', () => {
  it('each way of being the help plays an expedition to one of its endings, and the counts agree with it', { timeout: 20000 }, () => {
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
