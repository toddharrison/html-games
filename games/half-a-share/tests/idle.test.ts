// Nobody stands stock still (SPEC 12.1): a body on its feet and not stepping breathes, and now and then sways, looks
// about, or does its habit, each in its own time; breath follows the sim's winded and fear. Down, it only breathes
// (shallow out cold); the dead are still; so is everyone mid-step, for someone who asks for less motion, and in a
// held picture (the view passes those as `calm`). Drawing only: it reads the state and changes nothing.

import { describe, expect, it } from 'vitest';
import { FEAR } from '../src/content/body.ts';
import { type Body } from '../src/sim/body.ts';
import { addCreature } from '../src/sim/creatures.ts';
import { newGame } from '../src/sim/newGame.ts';
import type { GameState } from '../src/sim/state.ts';
import { breathOf, idleOf, STILL } from '../src/render/bodies.ts';

function start(): GameState {
  const s = newGame({ seed: '42', creatures: false });
  s.party.stage = 'start';
  s.party.halt = 100000;
  for (const b of s.bodies) Object.assign(b, { px: b.x, py: b.y, moved: -1, stride: 1 });
  return s;
}

/** A minute of frames, 50 ms apart. */
const MINUTE = Array.from({ length: 1200 }, (_, k) => 1000 + k * 50);
const idles = (s: GameState, b: Body, calm = false) => MINUTE.map((t) => idleOf(s, b, 1, t, calm));

describe('idling', () => {
  it('standing, a body breathes all the time and sways, looks about, and does its habit now and then', () => {
    const s = start();
    for (const b of s.bodies) {
      const all = idles(s, b);
      const breaths = all.map((i) => i.breath);
      expect(Math.max(...breaths) - Math.min(...breaths)).toBeGreaterThan(0.9);
      expect(all.some((i) => i.sway !== 0)).toBe(true);
      expect(all.some((i) => i.turn !== 0)).toBe(true);
      expect(all.some((i) => i.habit !== 0)).toBe(true);
      // Rare: most of the minute it only breathes.
      expect(all.filter((i) => i.sway !== 0 || i.turn !== 0 || i.habit !== 0).length).toBeLessThan(all.length * 0.4);
    }
  });

  it('still for someone who asks for less motion and in a held picture, and the dead always', () => {
    const s = start();
    const me = s.bodies[0]!;
    for (const i of idles(s, me, true)) expect(i).toEqual(STILL);
    me.dead = true;
    me.down = true;
    for (const i of idles(s, me)) expect(i).toEqual(STILL);
  });

  it('none mid-step', () => {
    const s = start();
    const me = s.bodies[0]!;
    Object.assign(me, { px: me.x - 1, moved: s.turn, stride: 2 });
    for (const t of MINUTE) expect(idleOf(s, me, 0.5, t, false)).toEqual(STILL);
  });

  it('down, only breath, and shallower out cold; a moth as its wings have it; a tapper breathes', () => {
    const s = start();
    const me = s.bodies[0]!;
    me.down = true;
    const awake = idles(s, me);
    for (const i of awake) expect([i.sway, i.turn, i.habit]).toEqual([0, 0, 0]);
    me.cold = true;
    const cold = idles(s, me);
    expect(Math.max(...cold.map((i) => i.breath))).toBeLessThan(Math.max(...awake.map((i) => i.breath)) * 0.6);
    const moth = addCreature(s, 'moth', me.x, me.y);
    for (const i of idles(s, moth)) expect(i).toEqual(STILL);
    const tapper = addCreature(s, 'tapper', me.x, me.y);
    expect(idles(s, tapper).some((i) => i.breath > 0.5)).toBe(true);
  });

  it("breath's pace follows the sim: quicker and shallower winded, and afraid", () => {
    const s = start();
    const me = s.bodies[0]!;
    const calm = breathOf(me);
    me.winded = true;
    const winded = breathOf(me);
    expect(winded.every).toBeLessThan(calm.every);
    expect(winded.deep).toBeLessThan(calm.deep);
    me.winded = false;
    me.fear = FEAR.shaking;
    const afraid = breathOf(me);
    expect(afraid.every).toBeLessThan(calm.every);
    expect(afraid.deep).toBeLessThan(calm.deep);
    // And so the drawn breath: more breaths in the minute.
    const peaks = (b: Body) => idles(s, b).filter((i, k, all) => k > 0 && k < all.length - 1 && i.breath > all[k - 1]!.breath && i.breath >= all[k + 1]!.breath).length;
    const quick = peaks(me);
    me.fear = 0;
    expect(quick).toBeGreaterThan(peaks(me));
  });

  it('two bodies are out of step with each other', () => {
    const s = start();
    const [a, b] = [idles(s, s.bodies[0]!), idles(s, s.bodies[1]!)];
    const apart = a.filter((i, k) => Math.abs(i.breath - b[k]!.breath) > 0.2).length;
    expect(apart).toBeGreaterThan(a.length * 0.2);
    const shifting = (all: ReturnType<typeof idles>) => all.map((i) => i.sway !== 0 || i.turn !== 0 || i.habit !== 0);
    const [sa, sb] = [shifting(a), shifting(b)];
    expect(sa.filter((on, k) => on !== sb[k]).length).toBeGreaterThan(0);
  });
});
