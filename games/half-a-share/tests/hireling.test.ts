// The hireling (M0 item 7, SPEC 5.1, 5.2, 6.2–6.5, 10.2): who they are, what they carry, how they walk, and what a
// wound in each place costs.

import { describe, expect, it } from 'vitest';
import { BODY, COST, GRADE } from '../src/content/body.ts';
import { BACKGROUNDS } from '../src/content/hireling.ts';
import { KIT } from '../src/content/items.ts';
import { capacity, fearShown, heavy, hurt, inHand, inPack, load, makeBody, maxBreath, onBelt, evenAttrs, strideDone } from '../src/sim/body.ts';
import { applyCommand, canAct, hirelingBusy } from '../src/sim/commands.ts';
import { walkable } from '../src/sim/deep/level.ts';
import { hirelingBody } from '../src/sim/hireling.ts';
import { flames } from '../src/sim/light.ts';
import { newGame } from '../src/sim/newGame.ts';
import type { GameState, Recorded } from '../src/sim/state.ts';
import { hashState, replay, step } from '../src/sim/step.ts';
import { canStep, wayTo } from '../src/sim/walk.ts';

/** Step until the hireling can act again (at most `max` turns); the turns it took. */
function settle(s: GameState, max = 50): number {
  let n = 0;
  while (hirelingBusy(s) && n < max) {
    step(s);
    n++;
  }
  return n;
}

/** Take the party (bodies 1 to 3) out of play, for a test of the hireling alone: they walk and give orders that stop a walk. */
function partyAside(s: GameState): void {
  for (const m of s.party.members) s.bodies[m.body]!.dead = true;
}

/** Apply a command and play its turns out. */
function act(s: GameState, cmd: Parameters<typeof applyCommand>[1]): number {
  expect(applyCommand(s, cmd), JSON.stringify(cmd)).toBe(true);
  return settle(s);
}

describe('the hireling', () => {
  it('is rolled from the seed: townsfolk attributes, a background tilting one, its trade skill practised', () => {
    for (let i = 0; i < 40; i++) {
      const s = newGame({ seed: `h${i}` });
      const b = hirelingBody(s);
      const bg = BACKGROUNDS[s.hireling.background]!;
      for (const [k, v] of Object.entries(b.attrs)) expect(v, k).toBeGreaterThanOrEqual(3);
      expect(b.attrs[bg.tilts]).toBeGreaterThanOrEqual(5);
      expect(s.hireling.skills[bg.skill]).toBe(1);
      expect(Object.values(s.hireling.skills).reduce((a, v) => a + v, 0)).toBe(1);
    }
  });

  it('goes down with a lit torch in the left hand, the belt and the pack full, the party\'s sack among it', () => {
    const s = newGame({ seed: 'kit' });
    const b = hirelingBody(s);
    expect(b.id).toBe(0);
    const torch = inHand(s, 0, 0)!;
    expect(torch.kind).toBe('torch');
    expect(torch.lit).toBe(true);
    expect(inHand(s, 0, 1)).toBeNull();
    expect(onBelt(s, 0).map((i) => i.kind)).toEqual([...KIT.belt]);
    expect(inPack(s, 0).map((i) => i.kind)).toEqual([...KIT.pack]);
    expect(inPack(s, 0).find((i) => i.kind === 'sack')!.party).toBe(true);
    expect(walkable(s.level, b.y * s.level.w + b.x)).toBe(true);
    expect(flames(s)).toEqual([expect.objectContaining({ x: b.x, y: b.y, kind: 'torch' })]);
  });
});

describe('walking', () => {
  it('a step moves now and takes its turns; nothing else is taken while it goes on', () => {
    const s = newGame({ seed: 'walk' });
    const b = hirelingBody(s);
    b.attrs.strength = 8; // not heavy
    const x = b.x;
    expect(applyCommand(s, { c: 'step', dx: 1, dy: 0 })).toBe(true);
    expect(b.x).toBe(x + 1);
    expect(canAct(s)).toBe(false);
    expect(applyCommand(s, { c: 'step', dx: 1, dy: 0 })).toBe(false);
    expect(settle(s)).toBe(COST.step);
    expect(canAct(s)).toBe(true);
  });

  it('never into rock, and never round a corner of it', () => {
    const s = newGame({ seed: 'walk' });
    const b = hirelingBody(s);
    // The mouth's gallery is two wide with rock above: up is refused, and so is a diagonal up.
    const upOpen = canStep(s, b.x, b.y, 0, -1);
    expect(applyCommand(s, { c: 'step', dx: 0, dy: -1 })).toBe(upOpen);
    if (!upOpen) expect(canStep(s, b.x, b.y, 1, -1)).toBe(false);
  });

  it('a step refused changes nothing: a standing order goes on', () => {
    const s = newGame({ seed: 'goto' });
    const b = hirelingBody(s);
    const to = s.level.breakthrough;
    expect(applyCommand(s, { c: 'goto', x: to.x, y: to.y })).toBe(true);
    const blocked = [[0, -1], [0, 1], [-1, 0]].find(([dx, dy]) => !canStep(s, b.x, b.y, dx!, dy!))!;
    const before = hashState(s);
    expect(applyCommand(s, { c: 'step', dx: blocked[0]!, dy: blocked[1]! })).toBe(false);
    expect(hashState(s)).toBe(before);
  });

  it('a step given by hand is drawn being taken, over all the turns it takes', () => {
    const s = newGame({ seed: 'walk' });
    const b = hirelingBody(s);
    b.attrs.strength = 2; // heavy: two turns
    const x = b.x;
    expect(applyCommand(s, { c: 'step', dx: 1, dy: 0 })).toBe(true);
    step(s);
    expect([b.px, b.x]).toEqual([x, x + 1]);
    expect(strideDone(s, b, 0)).toBe(0);
    expect(strideDone(s, b, 1)).toBe(0.5);
    step(s);
    expect(strideDone(s, b, 1)).toBe(1);
    step(s);
    expect(strideDone(s, b, 0)).toBe(1);
  });

  it('heavily loaded, a step takes two turns and costs breath', () => {
    const s = newGame({ seed: 'walk' });
    const b = hirelingBody(s);
    b.attrs.strength = 2;
    expect(heavy(s, b, 0)).toBe(true);
    const before = b.breath;
    expect(act(s, { c: 'step', dx: 1, dy: 0 })).toBe(COST.stepHeavy);
    expect(b.breath).toBeLessThan(before);
  });

  it('goes to a clicked tile a step a turn, and stops there', () => {
    const s = newGame({ seed: 'goto' });
    partyAside(s);
    const b = hirelingBody(s);
    b.attrs.strength = 8;
    const to = s.level.breakthrough;
    const way = wayTo(s, b.x, b.y, to.y * s.level.w + to.x)!;
    const turns = act(s, { c: 'goto', x: to.x, y: to.y });
    expect([b.x, b.y]).toEqual([to.x, to.y]);
    expect(b.order).toBeNull();
    expect(turns).toBe(way.length);
  });

  it('a goto with no way there stops, saying so', () => {
    const s = newGame({ seed: 'goto' });
    // A rock tile in the corner: no way.
    expect(applyCommand(s, { c: 'goto', x: 0, y: 0 })).toBe(true);
    step(s);
    expect(hirelingBody(s).order).toBeNull();
    expect(s.events).toContainEqual({ kind: 'stopped', body: 0 });
  });

  it('follows a body, keeping a step behind', () => {
    const s = newGame({ seed: 'follow', creatures: false });
    partyAside(s);
    const h = hirelingBody(s);
    h.attrs.strength = 8;
    const t = s.level.breakthrough;
    const id = s.bodies.length;
    s.bodies.push(makeBody(id, t.x, t.y, evenAttrs(5)));
    expect(applyCommand(s, { c: 'follow', body: id })).toBe(true);
    for (let i = 0; i < 80; i++) step(s);
    expect(Math.abs(h.x - t.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(h.y - t.y)).toBeLessThanOrEqual(1);
    expect(h.order).toEqual({ o: 'follow', body: id });
  });
});

describe('hands and load', () => {
  it('load counts the pack less with packing training, and capacity is strength', () => {
    const s = newGame({ seed: 'load' });
    const b = hirelingBody(s);
    expect(load(s, 0, 2)).toBeLessThan(load(s, 0, 0));
    expect(capacity(b)).toBe(BODY.loadBase + b.attrs.strength * BODY.loadPer);
  });

  it('swaps hands, refuses to stow a lit flame, draws from the belt in a turn and the pack slower', () => {
    const s = newGame({ seed: 'hands' });
    const b = hirelingBody(s);
    b.attrs.strength = 8;
    act(s, { c: 'swap' });
    expect(inHand(s, 0, 1)!.kind).toBe('torch');
    expect(applyCommand(s, { c: 'stow', hand: 1 })).toBe(false);
    const knife = onBelt(s, 0).find((i) => i.kind === 'knife')!;
    expect(act(s, { c: 'draw', item: knife.id })).toBe(COST.drawBelt);
    expect(inHand(s, 0, 0)!.kind).toBe('knife');
    // Both hands full: nothing more drawn.
    const rope = inPack(s, 0).find((i) => i.kind === 'rope')!;
    expect(applyCommand(s, { c: 'draw', item: rope.id })).toBe(false);
    act(s, { c: 'stow', hand: 0 });
    expect(onBelt(s, 0).some((i) => i.id === knife.id)).toBe(true);
    expect(act(s, { c: 'draw', item: rope.id })).toBe(COST.drawPack - s.hireling.skills.packing);
  });

  it('sets a thing down and takes it up again', () => {
    const s = newGame({ seed: 'hands' });
    const b = hirelingBody(s);
    const torch = inHand(s, 0, 0)!;
    act(s, { c: 'drop', hand: 0 });
    expect(torch.at).toEqual({ on: 'floor', x: b.x, y: b.y });
    expect(flames(s)[0]).toMatchObject({ x: b.x, y: b.y });
    act(s, { c: 'take', item: torch.id });
    expect(torch.at.on).toBe('hand');
  });
});

describe('wounds by place (SPEC 10.2)', () => {
  it('a grave wound to the light arm drops the light, still burning, where the hireling stands', () => {
    const s = newGame({ seed: 'arm' });
    const b = hirelingBody(s);
    hurt(s, b, 'leftArm', GRADE.grave);
    const torch = s.items.find((i) => i.kind === 'torch' && i.lit)!;
    expect(torch.at).toEqual({ on: 'floor', x: b.x, y: b.y });
    expect(b.down).toBe(false);
    // That hand can hold nothing now.
    expect(applyCommand(s, { c: 'take', item: torch.id })).toBe(true);
    expect(torch.at).toMatchObject({ on: 'hand', hand: 1 });
  });

  it('a grave wound to the head knocks them out cold, both hands empty', () => {
    const s = newGame({ seed: 'head' });
    const b = hirelingBody(s);
    hurt(s, b, 'head', GRADE.grave);
    expect(b.down).toBe(true);
    expect(inHand(s, 0, 0)).toBeNull();
    expect(canAct(s)).toBe(false);
  });

  it('two wounds down a hireling; three a hardy one', () => {
    const s = newGame({ seed: 'two' });
    const b = hirelingBody(s);
    b.attrs.endurance = 4;
    hurt(s, b, 'leftLeg', GRADE.wound);
    expect(b.down).toBe(false);
    hurt(s, b, 'rightArm', GRADE.wound);
    expect(b.down).toBe(true);
    const t = newGame({ seed: 'two' });
    const c = hirelingBody(t);
    c.attrs.endurance = 8;
    hurt(t, c, 'leftLeg', GRADE.wound);
    hurt(t, c, 'rightArm', GRADE.wound);
    expect(c.down).toBe(false);
  });

  it('a leg wound slows a step; a grave one makes it a crawl', () => {
    const s = newGame({ seed: 'leg' });
    const b = hirelingBody(s);
    b.attrs.strength = 8;
    b.attrs.endurance = 8;
    hurt(s, b, 'leftLeg', GRADE.wound);
    b.fear = 0;
    expect(act(s, { c: 'step', dx: 1, dy: 0 })).toBe(COST.step + COST.slow);
    hurt(s, b, 'rightLeg', GRADE.grave);
    b.fear = 0;
    b.down = false; // standing it up, to see the crawl alone
    expect(act(s, { c: 'step', dx: 1, dy: 0 })).toBe(COST.crawl);
  });

  it('bleeds: a graze stops by itself, a grave wound to the body bleeds out', () => {
    const s = newGame({ seed: 'bleed' });
    partyAside(s);
    const b = hirelingBody(s);
    hurt(s, b, 'rightArm', GRADE.graze);
    for (let i = 0; i < 20; i++) step(s);
    expect(b.blood).toBe(BODY.blood - BODY.grazeBleeds);
    hurt(s, b, 'body', GRADE.grave);
    let died = false;
    for (let i = 0; i < 40 && !died; i++) {
      step(s);
      died = s.events.some((e) => e.kind === 'died');
    }
    expect(died).toBe(true);
    expect(b.dead).toBe(true);
  });

  it('a wound stops an order and is an event; fear shows and passes', () => {
    const s = newGame({ seed: 'fear' });
    const b = hirelingBody(s);
    applyCommand(s, { c: 'goto', x: s.level.breakthrough.x, y: s.level.breakthrough.y });
    step(s);
    hurt(s, b, 'rightArm', GRADE.graze);
    expect(b.order).toBeNull();
    expect(s.events).toContainEqual({ kind: 'hurt', body: 0 });
    expect(fearShown(b)).toBeGreaterThan(0);
    for (let i = 0; i < 30; i++) step(s);
    expect(b.fear).toBe(0);
  });

  it('terrified, every action takes a turn longer; winded too', () => {
    const s = newGame({ seed: 'slow' });
    const b = hirelingBody(s);
    b.attrs.strength = 8;
    b.fear = 90;
    b.feared = 1000;
    expect(act(s, { c: 'wait' })).toBe(COST.wait + COST.slow);
    b.fear = 0;
    b.winded = true;
    b.breath = 0;
    expect(act(s, { c: 'wait' })).toBe(COST.wait + COST.slow);
    expect(maxBreath(b.attrs)).toBe(BODY.breathBase + b.attrs.endurance * BODY.breathPer);
  });
});

describe('replay', () => {
  it('the same commands on the same turns give the same hash', () => {
    const s = newGame({ seed: 'rp' });
    const to = s.level.breakthrough;
    const record: Recorded[] = [
      { at: 0, cmd: { c: 'step', dx: 1, dy: 0 } },
      { at: 3, cmd: { c: 'goto', x: to.x, y: to.y } },
      { at: 40, cmd: { c: 'swap' } },
    ];
    expect(hashState(replay({ seed: 'rp' }, record, 60))).toBe(hashState(replay({ seed: 'rp' }, record, 60)));
    expect(hashState(replay({ seed: 'rp' }, record, 60))).not.toBe(hashState(replay({ seed: 'rp' }, [], 60)));
  });
});
