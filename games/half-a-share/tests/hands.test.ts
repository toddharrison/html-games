// The flame keys and the bearer's captions (M0 item 8's page, SPEC 12.2, 12.6; item 12's screen, 12.7): what each key
// acts on, the flame keys' buttons shown as doing something now, the words for how much is left of a flame, the
// captions under each hand, and what the player is told.

import { describe, expect, it } from 'vitest';
import { BURN, FUEL } from '../src/content/flames.ts';
import { say } from '../src/content/text/index.ts';
import { inHand, type Item } from '../src/sim/body.ts';
import { applyCommand, type Command, hirelingBusy, refusal } from '../src/sim/commands.ts';
import { hirelingBody } from '../src/sim/hireling.ts';
import { stretchOf } from '../src/sim/light.ts';
import { newGame } from '../src/sim/newGame.ts';
import type { GameState } from '../src/sim/state.ts';
import { step } from '../src/sim/step.ts';
import { captionsOf, commandFor, FLAME_KEYS, lifeOf } from '../src/ui/hands.ts';
import { keysShown } from '../src/ui/keys.ts';
import { toldOf } from '../src/ui/messages.ts';

/** The flame keys' buttons shown now, by their labels (in turns). */
const keysNow = (s: GameState) => keysShown(s, { mode: 'turns', held: false, pace: 1 }).filter((k) => (FLAME_KEYS as readonly string[]).includes(k.code)).map((k) => k.label);

/** Apply a command and play its turns out. */
function act(s: GameState, cmd: Command | string): void {
  expect(typeof cmd, JSON.stringify(cmd)).not.toBe('string');
  expect(applyCommand(s, cmd as Command), `${JSON.stringify(cmd)}: ${refusal(s, cmd as Command)}`).toBe(true);
  for (let n = 0; hirelingBusy(s) && n < 50; n++) step(s);
}

function start(): { s: GameState; torch: Item } {
  const s = newGame({ seed: 'hands' });
  hirelingBody(s).attrs.strength = 8;
  return { s, torch: inHand(s, 0, 0)! };
}

/** Get the lantern from the pack into the right hand. */
function lanternInHand(s: GameState): Item {
  const lantern = s.items.find((it) => it.kind === 'lantern')!;
  act(s, { c: 'draw', item: lantern.id });
  return lantern;
}

describe('the flame keys', () => {
  it('at the start: R, V, G, and O act on the torch in hand; L gets the next light going; the lantern keys have none', () => {
    const { s, torch } = start();
    expect(commandFor(s, 'KeyR')).toEqual({ c: 'raise', item: torch.id });
    expect(commandFor(s, 'KeyV')).toEqual({ c: 'lower', item: torch.id });
    expect(commandFor(s, 'KeyG')).toEqual({ c: 'drop', hand: 0 });
    expect(commandFor(s, 'KeyO')).toEqual({ c: 'putOut', item: torch.id });
    expect(commandFor(s, 'KeyL')).toEqual({ c: 'light' });
    for (const k of ['KeyH', 'KeyT', 'KeyP', 'KeyK'] as const) expect(commandFor(s, k)).toBe('hands.none.lantern');
    expect(keysNow(s)).toEqual(['L light', 'R raise', 'V lower', 'G set down', 'O put out']);
  });

  it('G sets a flame down and takes it up again; with nothing in reach it says so', () => {
    const { s, torch } = start();
    act(s, commandFor(s, 'KeyG'));
    expect(torch.at.on).toBe('floor');
    expect(commandFor(s, 'KeyG')).toEqual({ c: 'take', item: torch.id });
    expect(keysNow(s)).toContain('G take up');
    act(s, commandFor(s, 'KeyG'));
    expect(torch.at).toMatchObject({ on: 'hand' });
    act(s, commandFor(s, 'KeyG'));
    const b = hirelingBody(s);
    b.x += 5;
    expect(commandFor(s, 'KeyG')).toBe('hands.none.floor');
    expect(commandFor(s, 'KeyR')).toBe('hands.none.flame');
  });

  it('with two flames in hand, R raises the main one and G and O take the lesser', () => {
    const { s, torch } = start();
    const candle = s.items.find((it) => it.kind === 'candle')!;
    act(s, { c: 'draw', item: candle.id });
    // Unlit, the candle is the one G would set down; R still raises the burning torch.
    expect(commandFor(s, 'KeyG')).toEqual({ c: 'drop', hand: 1 });
    act(s, { c: 'lightFrom', item: candle.id, from: torch.id });
    expect(candle.lit).toBe(true);
    expect(commandFor(s, 'KeyR')).toEqual({ c: 'raise', item: torch.id });
    expect(commandFor(s, 'KeyG')).toEqual({ c: 'drop', hand: 1 });
    expect(commandFor(s, 'KeyO')).toEqual({ c: 'putOut', item: candle.id });
  });

  it('the lantern: H goes open, slit, shut, open; T turns the wick; K hangs it and takes it off; P fills it once out', () => {
    const { s, torch } = start();
    const lantern = lanternInHand(s);
    act(s, { c: 'lightFrom', item: lantern.id, from: torch.id });
    for (const hood of ['slit', 'dark', 'open']) {
      expect(commandFor(s, 'KeyH')).toMatchObject({ c: 'hood', item: lantern.id, hood });
      act(s, commandFor(s, 'KeyH'));
    }
    expect(commandFor(s, 'KeyT')).toMatchObject({ c: 'wick', wick: 'up' });
    act(s, commandFor(s, 'KeyT'));
    expect(commandFor(s, 'KeyT')).toMatchObject({ c: 'wick', wick: 'down' });
    expect(keysNow(s)).toContain('K hang on the hook');
    act(s, commandFor(s, 'KeyK'));
    expect(lantern.at.on).toBe('hook');
    // On the hook, H and T still reach it, and K takes it off.
    expect(commandFor(s, 'KeyH')).toMatchObject({ item: lantern.id, hood: 'slit' });
    expect(commandFor(s, 'KeyK')).toEqual({ c: 'unhang' });
    // Burning, it can't be filled: the sim says why.
    expect(refusal(s, commandFor(s, 'KeyP') as Command)).toBe('flames.refuse.putOutFirst');
    expect(keysNow(s)).not.toContain('P fill');
    lantern.life = 100;
    act(s, { c: 'putOut', item: lantern.id });
    expect(keysNow(s)).toContain('P fill');
  });

  it('lists nothing while an action is under way', () => {
    const { s } = start();
    applyCommand(s, { c: 'light' });
    expect(hirelingBody(s).rest).toBeGreaterThan(0);
    expect(keysNow(s)).toEqual([]);
  });
});

describe('how much is left', () => {
  const torch = (life: number, lit = true): Item => ({ id: 0, kind: 'torch', at: { on: 'floor', x: 0, y: 0 }, lit, party: false, life });
  const full = FUEL.torch * BURN;

  it('in words, never in turns', () => {
    expect(lifeOf(torch(full)).words).toBe('hands.life.full');
    expect(lifeOf(torch(full * 0.7)).words).toBe('hands.life.most');
    expect(lifeOf(torch(full * 0.4)).words).toBe('hands.life.half');
    expect(lifeOf(torch(full * 0.2)).words).toBe('hands.life.low');
    expect(lifeOf(torch(stretchOf('torch') / 2)).words).toBe('hands.life.guttering');
    expect(lifeOf(torch(stretchOf('torch') / 2, false)).words).toBe('hands.life.end');
    expect(lifeOf(torch(0, false))).toEqual({ share: 0, words: 'hands.life.spent' });
    expect(lifeOf({ ...torch(0, false), kind: 'lantern' }).words).toBe('hands.life.empty');
    expect(lifeOf(torch(full / 2)).share).toBeCloseTo(0.5);
    for (const it of [torch(full), torch(1)]) expect(say(lifeOf(it).words)).not.toMatch(/\d/);
  });
});

describe("the captions under the bearer's hands", () => {
  it('say what each hand holds and what is left of it; an empty hand, empty; nothing on the hook, nothing', () => {
    const { s } = start();
    expect(captionsOf(s)).toMatchObject({ left: ['torch', 'whole'], right: ['empty'], hook: [] });
  });

  it('say how a flame is held and trimmed, and what hangs on the hook', () => {
    const { s, torch } = start();
    act(s, { c: 'raise', item: torch.id });
    const lantern = lanternInHand(s);
    act(s, { c: 'hood', item: lantern.id, hood: 'slit' });
    act(s, { c: 'wick', item: lantern.id, wick: 'down' });
    expect(captionsOf(s)).toMatchObject({ left: ['torch, held high', 'whole'], right: ['lantern, unlit, shut to a slit, wick down', 'whole'], hook: [] });
    act(s, { c: 'hang', item: lantern.id });
    expect(captionsOf(s)).toMatchObject({ right: ['empty'], hook: ['on the hook: lantern, unlit, shut to a slit, wick down', 'whole'] });
  });
});

describe('what the player is told', () => {
  it("their own flame's lines, a seen one's, and not an unseen one's; running drops when one goes out", () => {
    const { s, torch } = start();
    const candle = s.items.find((it) => it.kind === 'candle')!;
    const all = () => true;
    const none = () => false;
    expect(toldOf(s, [{ kind: 'gutter', item: torch.id, body: 0, why: 'flames.gutter.torch' }], none)).toEqual({ lines: ['flames.gutter.torch'], drop: [] });
    expect(toldOf(s, [{ kind: 'out', item: torch.id, body: 0, cause: 'spent', why: 'flames.out.spent.torch' }], none).drop).toEqual(['out']);
    expect(toldOf(s, [{ kind: 'out', item: torch.id, body: 0, cause: 'hand', why: 'flames.out.hand.torch' }], none).drop).toEqual([]);
    candle.at = { on: 'floor', x: 3, y: 3 };
    const far = [{ kind: 'out', item: candle.id, body: null, cause: 'blown', why: 'flames.out.blown.candle' }] as const;
    expect(toldOf(s, far, none)).toEqual({ lines: [], drop: [] });
    expect(toldOf(s, far, all)).toEqual({ lines: ['flames.out.blown.candle'], drop: ['out'] });
    expect(toldOf(s, [{ kind: 'stopped', body: 0, why: 'flames.stop.lit' }, { kind: 'stopped', body: 0 }], none).lines).toEqual(['flames.stop.lit']);
  });
});
