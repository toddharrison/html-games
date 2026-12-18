// The scripted hireling (src/tools/bot.ts): each way of being the help plays an expedition to its end, and the
// obliging one's binding.

import { describe, expect, it } from 'vitest';
import { GRADE } from '../src/content/body.ts';
import { hurt } from '../src/sim/body.ts';
import { hirelingBody } from '../src/sim/hireling.ts';
import { newGame } from '../src/sim/newGame.ts';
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
    expect(choose(s, 'refuser', awayFrom(s))).not.toEqual({ c: 'bind', body: aldith.id });

    const t = newGame({ seed: '42', creatures: false });
    hurt(t, hirelingBody(t), 'leftLeg', GRADE.wound);
    expect(choose(t, 'obliging', awayFrom(t))).toEqual({ c: 'bind', body: 0 });
  });
});
