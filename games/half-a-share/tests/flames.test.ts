// Flames (M0 item 8, SPEC 9.1, 9.2, 5.1, 6.3, 6.5, 8.7): torch, lantern, and candle burning down wherever they are;
// heights, the hood, the wick, the hook; lighting, striking, putting out, filling, setting down; the draught and
// water; the crystal that holds light; the dark's fear; the light order (L); refusals; replay.

import { gridFromRows, lightField, type LightGrid } from '@html-games/light';
import { describe, expect, it } from 'vitest';
import { FEAR, GRADE } from '../src/content/body.ts';
import { KIND, KINDS, LEVEL } from '../src/content/deep.ts';
import { BURN, CRYSTAL, DRAUGHT, FLAME_COST, FUEL, STRIKE, type Height, type Hood } from '../src/content/flames.ts';
import { FLAMES, SEE } from '../src/content/light.ts';
import { TEXT } from '../src/content/text/index.ts';
import { type Body, hurt, inHand, inPack, type Item, onBelt } from '../src/sim/body.ts';
import { applyCommand, type Command, hirelingBusy, refusal } from '../src/sim/commands.ts';
import { distances, walkable } from '../src/sim/deep/level.ts';
import { glowSources, lightGrid } from '../src/sim/deep/light.ts';
import { draughtAt } from '../src/sim/draught.ts';
import { blowChance, burnPerTurn, fuelOf } from '../src/sim/flames.ts';
import { hirelingBody } from '../src/sim/hireling.ts';
import { fieldOf, flameGives, flames, stretchOf } from '../src/sim/light.ts';
import { newGame } from '../src/sim/newGame.ts';
import type { Event, GameState, Recorded } from '../src/sim/state.ts';
import { hashState, replay, step } from '../src/sim/step.ts';

/** Step until the hireling can act again (at most `max` turns); the turns it took. */
function settle(s: GameState, max = 50): number {
  let n = 0;
  while (hirelingBusy(s) && n < max) {
    step(s);
    n++;
  }
  return n;
}

/** Apply a command and play its turns out. */
function act(s: GameState, cmd: Command): number {
  expect(applyCommand(s, cmd), `${JSON.stringify(cmd)}: ${refusal(s, cmd)}`).toBe(true);
  return settle(s);
}

/** A game with an untrained, steady hireling (no skill, fear, or load to slow anything). */
function game(seed: string): { s: GameState; b: Body; torch: Item } {
  const s = newGame({ seed, creatures: false });
  for (const k of Object.keys(s.hireling.skills) as (keyof typeof s.hireling.skills)[]) s.hireling.skills[k] = 0;
  const b = hirelingBody(s);
  b.attrs.strength = 8;
  b.attrs.nerve = 5;
  return { s, b, torch: inHand(s, 0, 0)! };
}

/** Take the party (bodies 1 to 3) out of play, for a test of the hireling alone: they squeeze past and give orders. */
function partyAside(s: GameState): void {
  for (const m of s.party.members) s.bodies[m.body]!.dead = true;
}

function moveTo(b: Body, x: number, y: number): void {
  b.x = b.px = x;
  b.y = b.py = y;
}

/** A walkable tile in still air and, with no flame burning, in the dark. */
function darkStill(s: GameState): { x: number; y: number } {
  const l = s.level;
  const glow = lightField(lightGrid(l), glowSources(l)).total;
  for (let i = l.w * l.h - 1; i >= 0; i--) if (walkable(l, i) && s.draught.strength[i] === 0 && glow[i]! < SEE) return { x: i % l.w, y: Math.floor(i / l.w) };
  throw new Error('no dark still tile');
}

/** A walkable tile with the draught at least this strong. */
function windy(s: GameState, least: number): { x: number; y: number } {
  const l = s.level;
  for (let i = 0; i < l.w * l.h; i++) if (walkable(l, i) && s.draught.strength[i]! >= least) return { x: i % l.w, y: Math.floor(i / l.w) };
  throw new Error('no windy tile');
}

/** The first item of a kind the hireling carries in belt or pack. */
function carried(s: GameState, kind: string): Item {
  return [...onBelt(s, 0), ...inPack(s, 0)].find((i) => i.kind === kind)!;
}

/** Turns until an item's flame goes out, and the event that said so. */
function burnOut(s: GameState, item: number, max = 3000): { turns: number; e: Event } {
  for (let n = 1; n <= max; n++) {
    step(s);
    const e = s.events.find((v) => v.kind === 'out' && v.item === item);
    if (e) return { turns: n, e };
  }
  throw new Error('never went out');
}

/** Lit tiles (at or over `SEE`) a source lights on a wide open floor. */
const OPEN: LightGrid = gridFromRows(Array.from({ length: 41 }, () => '.'.repeat(41)));
function litTiles(src: { power: number; radius: number; beam?: { dx: number; dy: number; num: number; den: number } }): number {
  const f = lightField(OPEN, [{ x: 20, y: 20, ...src }]);
  let n = 0;
  for (const v of f.total) if (v >= SEE) n++;
  return n;
}
const trim = (over: Partial<{ height: Height; hood: Hood; wick: 'down' | 'ordinary' | 'up' }> = {}) => ({ height: 'carried' as Height, hood: 'open' as Hood, wick: 'ordinary' as const, fx: 1, fy: 0, told: false, ...over });

describe('lives and burning (SPEC 9.1, 9.2)', () => {
  it('a torch lasts 300 turns, a lantern 600 a fill (1000 wick down, 400 up), a candle 900, in still air', { timeout: 20000 }, () => {
    const { s, b, torch } = game('lives');
    const at = darkStill(s);
    moveTo(b, at.x, at.y);
    expect(burnOut(s, torch.id)).toMatchObject({ turns: FUEL.torch, e: { cause: 'spent', why: 'flames.out.spent.torch' } });
    expect(torch.life).toBe(0);
    for (const [wick, turns] of [['ordinary', 600], ['down', 1000], ['up', 400]] as const) {
      const t = game('lives');
      moveTo(t.b, at.x, at.y);
      t.torch.lit = false;
      const lantern = carried(t.s, 'lantern');
      act(t.s, { c: 'draw', item: lantern.id });
      lantern.trim!.wick = wick;
      lantern.lit = true;
      expect(burnOut(t.s, lantern.id).turns, wick).toBe(turns);
    }
    const t = game('lives');
    moveTo(t.b, at.x, at.y);
    t.torch.lit = false;
    const candle = carried(t.s, 'candle');
    act(t.s, { c: 'draw', item: candle.id });
    candle.lit = true;
    expect(burnOut(t.s, candle.id).turns).toBe(FUEL.candle);
  });

  it('a torch burns faster in the draught, by its strength; a trained hand makes a flame last longer', () => {
    expect(burnPerTurn('torch', 'ordinary', 0, 0)).toBe(BURN);
    expect(burnPerTurn('torch', 'ordinary', 60, 0)).toBe(BURN + 60);
    expect(burnPerTurn('candle', 'ordinary', 60, 0)).toBe(BURN);
    expect(burnPerTurn('lantern', 'ordinary', 100, 0)).toBe(BURN);
    expect(burnPerTurn('torch', 'ordinary', 60, 2)).toBeLessThan(burnPerTurn('torch', 'ordinary', 60, 0));
    expect(burnPerTurn('candle', 'ordinary', 0, 3)).toBeLessThan(BURN);
    const { s, b, torch } = game('draught');
    partyAside(s);
    const at = windy(s, 50);
    moveTo(b, at.x, at.y);
    const d = draughtAt(s, at.x, at.y).strength;
    expect(burnOut(s, torch.id).turns).toBe(Math.ceil((FUEL.torch * BURN) / (BURN + d)));
  });
});

describe('the last stretch, and going out', () => {
  it('a flame gutters over its last stretch: smaller, told once, and a standing order stops', () => {
    const { s, b, torch } = game('gutter');
    const full = flames(s)[0]!;
    torch.life = stretchOf('torch') + 50;
    applyCommand(s, { c: 'goto', x: s.level.breakthrough.x, y: s.level.breakthrough.y });
    step(s);
    expect(s.events.filter((e) => e.kind === 'gutter')).toEqual([{ kind: 'gutter', item: torch.id, body: 0, why: 'flames.gutter.torch' }]);
    expect(b.order).toBeNull();
    let told = 0;
    let last = flames(s)[0]!;
    expect(last.power).toBeLessThan(full.power);
    for (let i = 0; i < 8; i++) {
      step(s);
      told += s.events.filter((e) => e.kind === 'gutter').length;
      const now = flames(s)[0]!;
      expect(now.power).toBeLessThanOrEqual(last.power);
      expect(now.gutter).toBeGreaterThanOrEqual(last.gutter);
      last = now;
    }
    expect(told).toBe(0);
    expect(last.radius).toBeLessThan(full.radius);
  });

  it('going out stops an order, with its cause', () => {
    const { s, b, torch } = game('out');
    torch.life = 150;
    torch.trim!.told = true;
    applyCommand(s, { c: 'goto', x: s.level.breakthrough.x, y: s.level.breakthrough.y });
    expect(burnOut(s, torch.id).e).toEqual({ kind: 'out', item: torch.id, body: 0, cause: 'spent', why: 'flames.out.spent.torch' });
    expect(b.order).toBeNull();
    expect(torch.lit).toBe(false);
    expect(flames(s)).toEqual([]);
  });
});

describe('lighting, striking, putting out, filling', () => {
  it('lights one from the other hand in 2 turns', () => {
    const { s } = game('light');
    const spare = carried(s, 'torch');
    act(s, { c: 'draw', item: spare.id });
    expect(applyCommand(s, { c: 'lightFrom', item: spare.id, from: 0 })).toBe(true);
    expect(spare.lit).toBe(false);
    expect(settle(s)).toBe(FLAME_COST.lightFrom);
    expect(spare.lit).toBe(true);
    expect(s.events).toContainEqual({ kind: 'lit', item: spare.id, body: 0, why: 'flames.lit.torch' });
  });

  it('lights one from a burning one on the floor within reach, not from further', () => {
    const { s, b, torch } = game('floor');
    b.attrs.strength = 8;
    act(s, { c: 'drop', hand: 0 });
    act(s, { c: 'step', dx: 1, dy: 0 });
    const candle = carried(s, 'candle');
    act(s, { c: 'draw', item: candle.id });
    expect(act(s, { c: 'lightFrom', item: candle.id, from: torch.id })).toBe(2);
    expect(candle.lit).toBe(true);
    act(s, { c: 'putOut', item: candle.id });
    act(s, { c: 'step', dx: 1, dy: 0 });
    expect(refusal(s, { c: 'lightFrom', item: candle.id, from: torch.id })).toBe('flames.refuse.noFlame');
  });

  it('strikes flint in 3 to 8 turns, in the dark too; slower shaking, quicker trained', () => {
    const seen: number[] = [];
    for (let i = 0; i < 60; i++) {
      const { s, b, torch } = game(`strike${i}`);
      const at = darkStill(s);
      moveTo(b, at.x, at.y);
      act(s, { c: 'putOut', item: torch.id });
      expect(fieldOf(s).total[at.y * s.level.w + at.x]).toBeLessThan(SEE);
      const n = act(s, { c: 'strike', item: torch.id });
      expect(torch.lit).toBe(true);
      seen.push(n);
    }
    expect(Math.min(...seen)).toBe(STRIKE.least);
    expect(Math.max(...seen)).toBe(STRIKE.least + STRIKE.spread - 1);
    const turns = (fear: number, skill: number) => {
      const { s, b, torch } = game('strikeby');
      torch.lit = false;
      b.fear = fear;
      b.feared = 10000;
      s.hireling.skills.flame = skill;
      return act(s, { c: 'strike', item: torch.id });
    };
    expect(turns(FEAR.shaking, 0)).toBe(turns(0, 0) + STRIKE.shaking);
    expect(turns(0, 2)).toBe(Math.max(STRIKE.fastest, turns(0, 0) - 2));
    expect(turns(0, 2)).toBeLessThan(turns(0, 0));
  });

  it('a strike is refused with no flint, or no free hand', () => {
    const { s, torch } = game('noflint');
    act(s, { c: 'putOut', item: torch.id });
    const knife = carried(s, 'knife');
    act(s, { c: 'draw', item: knife.id });
    expect(refusal(s, { c: 'strike', item: torch.id })).toBe('flames.refuse.noFreeHand');
    act(s, { c: 'stow', hand: 1 });
    carried(s, 'flint').at = { on: 'floor', x: 0, y: 0 };
    expect(refusal(s, { c: 'strike', item: torch.id })).toBe('flames.refuse.noFlint');
  });

  it('put out keeps what is left, and it lights again from there', () => {
    const { s, torch } = game('relight');
    for (let i = 0; i < 40; i++) step(s);
    expect(applyCommand(s, { c: 'putOut', item: torch.id })).toBe(true);
    expect(s.events).toContainEqual({ kind: 'out', item: torch.id, body: 0, cause: 'hand', why: 'flames.out.hand.torch' });
    expect(settle(s)).toBe(FLAME_COST.putOut);
    const left = torch.life!;
    expect(left).toBeLessThan(FUEL.torch * BURN);
    for (let i = 0; i < 20; i++) step(s);
    expect(torch.life).toBe(left);
    act(s, { c: 'strike', item: torch.id });
    expect(torch.lit).toBe(true);
    expect(torch.life).toBe(left);
  });

  it('a lantern is filled only when out, and a flask is one fill', () => {
    const { s } = game('fill');
    const lantern = carried(s, 'lantern');
    const flask = carried(s, 'oil');
    act(s, { c: 'draw', item: lantern.id });
    expect(refusal(s, { c: 'fill', item: lantern.id })).toBe('flames.refuse.full');
    act(s, { c: 'lightFrom', item: lantern.id, from: 0 });
    lantern.life = 0;
    step(s);
    expect(lantern.lit).toBe(false);
    lantern.life = 0;
    lantern.lit = true;
    expect(refusal(s, { c: 'fill', item: lantern.id })).toBe('flames.refuse.putOutFirst');
    lantern.lit = false;
    expect(act(s, { c: 'fill', item: lantern.id })).toBe(FLAME_COST.fill);
    expect(lantern.life).toBe(FUEL.lantern * BURN);
    expect(flask.life).toBe(0);
    expect(fuelOf(s, 0).flasks).toBe(0);
    lantern.life = 100;
    expect(refusal(s, { c: 'fill', item: lantern.id })).toBe('flames.refuse.noOil');
  });
});

describe('how a flame is held', () => {
  it('heights order the reach: high over carried over low', () => {
    for (const kind of ['torch', 'lantern', 'candle'] as const) {
      const at = (h: Height) => litTiles(flameGives(kind, 'hand', trim({ height: h }), 0, 1, 0));
      expect(at('high'), kind).toBeGreaterThan(at('carried'));
      expect(at('carried'), kind).toBeGreaterThan(at('low'));
    }
    const { s, torch } = game('height');
    act(s, { c: 'raise', item: torch.id });
    expect(flames(s)[0]!.radius).toBeGreaterThan(FLAMES.torch.radius);
    expect(refusal(s, { c: 'raise', item: torch.id })).toBe('flames.refuse.highest');
    act(s, { c: 'lower', item: torch.id });
    act(s, { c: 'lower', item: torch.id });
    expect(flames(s)[0]!.radius).toBeLessThan(FLAMES.torch.radius);
    expect(refusal(s, { c: 'lower', item: torch.id })).toBe('flames.refuse.lowest');
  });

  it('the carried torch gives the field what it always has', () => {
    const { s, b } = game('today');
    const today = lightField(lightGrid(s.level), [{ x: b.x, y: b.y, power: 1000, radius: 9 }, ...glowSources(s.level)]);
    expect(Array.from(fieldOf(s).total)).toEqual(Array.from(today.total));
    expect(flames(s)[0]).toMatchObject({ power: FLAMES.torch.power, radius: FLAMES.torch.radius });
    expect(flames(s)[0]!.beam).toBeUndefined();
  });

  it('a lantern open, a slit the way its holder faces, or dark (nothing, and still burning); the wick trades light for oil', () => {
    const open = litTiles(flameGives('lantern', 'hand', trim(), 0, 1, 0));
    const slit = flameGives('lantern', 'hand', trim({ hood: 'slit' }), 0, 1, 0);
    expect(slit.beam).toMatchObject({ dx: 1, dy: 0 });
    const f = lightField(OPEN, [{ x: 20, y: 20, ...slit }]);
    for (let i = 0; i < f.total.length; i++) if (f.direct[i]! >= SEE && i !== 20 * 41 + 20) expect(i % 41, 'ahead only').toBeGreaterThan(20);
    expect(litTiles(slit)).toBeLessThan(open);
    expect(flameGives('lantern', 'hand', trim({ hood: 'dark' }), 0, 1, 0).power).toBe(0);
    const down = litTiles(flameGives('lantern', 'hand', trim({ wick: 'down' }), 0, 1, 0));
    const up = litTiles(flameGives('lantern', 'hand', trim({ wick: 'up' }), 0, 1, 0));
    expect(down).toBeLessThan(open);
    expect(up).toBeGreaterThan(open);

    const { s, torch } = game('hood');
    const lantern = carried(s, 'lantern');
    act(s, { c: 'draw', item: lantern.id });
    act(s, { c: 'lightFrom', item: lantern.id, from: torch.id });
    act(s, { c: 'putOut', item: torch.id });
    act(s, { c: 'hood', item: lantern.id, hood: 'dark' });
    expect(refusal(s, { c: 'hood', item: lantern.id, hood: 'dark' })).toBe('flames.refuse.already');
    const before = lantern.life!;
    const glows = lightField(lightGrid(s.level), glowSources(s.level));
    expect(Array.from(fieldOf(s).total)).toEqual(Array.from(glows.total));
    step(s);
    expect(lantern.lit).toBe(true);
    expect(lantern.life).toBeLessThan(before);
  });

  it('the hook takes only a lantern, lit, dimmer, and leaves both hands free', () => {
    const { s, torch } = game('hook');
    expect(refusal(s, { c: 'hang', item: torch.id })).toBe('flames.refuse.notLantern');
    const lantern = carried(s, 'lantern');
    act(s, { c: 'draw', item: lantern.id });
    act(s, { c: 'lightFrom', item: lantern.id, from: torch.id });
    const inHandPower = flames(s).find((f) => f.item === lantern.id)!.power;
    act(s, { c: 'hang', item: lantern.id });
    expect(lantern.at).toEqual({ on: 'hook', body: 0 });
    expect(inHand(s, 0, 1)).toBeNull();
    const hooked = flames(s).find((f) => f.item === lantern.id)!;
    expect(hooked.power).toBeLessThan(inHandPower);
    act(s, { c: 'drop', hand: 0 });
    expect([inHand(s, 0, 0), inHand(s, 0, 1)]).toEqual([null, null]);
    expect(refusal(s, { c: 'hang', item: lantern.id })).toBe('flames.refuse.notHeld');
    act(s, { c: 'unhang' });
    expect(lantern.at).toMatchObject({ on: 'hand' });
    expect(refusal(s, { c: 'unhang' })).toBe('flames.refuse.hookEmpty');
  });

  it('a flame set down and left burns on, lights its place, and is spent', () => {
    const { s, b } = game('left');
    const at = darkStill(s);
    moveTo(b, at.x, at.y);
    const candle = carried(s, 'candle');
    act(s, { c: 'draw', item: candle.id });
    act(s, { c: 'lightFrom', item: candle.id, from: 0 });
    act(s, { c: 'drop', hand: 1 });
    moveTo(b, s.level.mouth.x + 1, s.level.mouth.y);
    expect(flames(s).find((f) => f.item === candle.id)).toMatchObject({ x: at.x, y: at.y, sheltered: true });
    expect(fieldOf(s).total[at.y * s.level.w + at.x]).toBeGreaterThanOrEqual(SEE);
    const { e } = burnOut(s, candle.id);
    expect(e).toEqual({ kind: 'out', item: candle.id, body: null, cause: 'spent', why: 'flames.out.spent.candle' });
  });

  it('a torch or candle set down in water goes out; a lantern does not', () => {
    const { s, b, torch } = game('water');
    const l = s.level;
    const rim = l.kind.findIndex((k, i) => k === KIND.rimstone && walkable(l, i));
    expect(rim).toBeGreaterThanOrEqual(0);
    moveTo(b, rim % l.w, Math.floor(rim / l.w));
    act(s, { c: 'drop', hand: 0 });
    expect(torch.lit).toBe(false);
    const lantern = carried(s, 'lantern');
    act(s, { c: 'draw', item: lantern.id });
    lantern.lit = true;
    act(s, { c: 'drop', hand: 1 });
    for (let i = 0; i < 5; i++) step(s);
    expect(lantern.lit).toBe(true);
    const t = game('water');
    moveTo(t.b, rim % l.w, Math.floor(rim / l.w));
    applyCommand(t.s, { c: 'drop', hand: 0 });
    step(t.s);
    expect(t.s.events).toContainEqual({ kind: 'out', item: t.torch.id, body: null, cause: 'drowned', why: 'flames.out.drowned.torch' });
  });

  it('two flames light more than one, and both burn', () => {
    const { s, torch } = game('two');
    const one = fieldOf(s).total.filter((v) => v >= SEE).length;
    const spare = carried(s, 'torch');
    act(s, { c: 'draw', item: spare.id });
    act(s, { c: 'lightFrom', item: spare.id, from: torch.id });
    act(s, { c: 'step', dx: 1, dy: 0 });
    act(s, { c: 'drop', hand: 1 });
    act(s, { c: 'step', dx: 1, dy: 0 });
    act(s, { c: 'step', dx: 1, dy: 0 });
    const two = fieldOf(s).total.filter((v) => v >= SEE).length;
    expect(two).toBeGreaterThan(one);
    const a = torch.life!;
    const b = spare.life!;
    step(s);
    expect([torch.life! < a, spare.life! < b]).toEqual([true, true]);
  });
});

describe('the draught', () => {
  it('runs between the mouth and the breakthrough, still wherever glow-worms live or could, on 60 seeds; the level unchanged', () => {
    for (let k = 0; k < 60; k++) {
      const s = newGame({ seed: `air${k}` });
      const l = s.level;
      const fromBreak = distances(l, [l.breakthrough], (i) => !KINDS[l.kind[i]!]!.opaque);
      expect(draughtAt(s, l.mouth.x + 1, l.mouth.y).strength).toBeGreaterThan(0);
      expect(draughtAt(s, l.breakthrough.x, l.breakthrough.y).strength).toBeGreaterThan(0);
      for (let i = 0; i < l.glow.length; i++) {
        if (l.glow[i]! > 0) expect(s.draught.strength[i], `worms at ${i}`).toBe(0);
        if (fromBreak[i]! >= LEVEL.wormStill && l.kind[i] === KIND.floor) expect(s.draught.strength[i]).toBe(0);
      }
      // Toward the way out: from a step in, the way points to the mouth.
      expect(draughtAt(s, l.mouth.x + 1, l.mouth.y)).toMatchObject({ dx: -1, dy: 0 });
    }
  });

  it('a held candle can go out in a strong draught; set down less often; a lantern never', () => {
    expect(blowChance(DRAUGHT.strong - 1, false, 0)).toBe(0);
    expect(blowChance(80, true, 0)).toBeLessThan(blowChance(80, false, 0));
    expect(blowChance(80, false, 3)).toBeLessThan(blowChance(80, false, 0));
    let blown = 0;
    for (let k = 0; k < 10; k++) {
      const { s, b, torch } = game(`blow${k}`);
      const at = windy(s, 80);
      moveTo(b, at.x, at.y);
      torch.lit = false;
      act(s, { c: 'drop', hand: 0 });
      const candle = carried(s, 'candle');
      act(s, { c: 'draw', item: candle.id });
      candle.lit = true;
      const lantern = carried(s, 'lantern');
      act(s, { c: 'draw', item: lantern.id });
      lantern.lit = true;
      for (let i = 0; i < 200 && candle.lit; i++) step(s);
      if (!candle.lit) blown++;
      expect(s.events.some((e) => e.kind === 'out' && e.item === lantern.id)).toBe(false);
      expect(lantern.lit).toBe(true);
    }
    expect(blown).toBeGreaterThan(5);
  });
});

describe('the crystal (SPEC 8.7)', () => {
  it('fills beside a flame, gives light, and fades after it is gone', () => {
    const { s, b, torch } = game('crystal');
    const f = s.level.crystalFront;
    moveTo(b, f.x, f.y);
    const turns = settleUntil(s, () => s.crystal === CRYSTAL.most, 60);
    expect(turns).toBeGreaterThan(3);
    act(s, { c: 'putOut', item: torch.id });
    const front = f.y * s.level.w + f.x;
    expect(fieldOf(s).total[front]).toBeGreaterThanOrEqual(CRYSTAL.most - CRYSTAL.fade * 3);
    const gone = settleUntil(s, () => s.crystal === 0, 100);
    expect(gone).toBeGreaterThan(20);
    expect(gone).toBeLessThan(40);
  });
});

function settleUntil(s: GameState, done: () => boolean, max: number): number {
  for (let n = 0; n < max; n++) {
    if (done()) return n;
    step(s);
  }
  throw new Error('never');
}

describe('the dark (SPEC 9.2)', () => {
  it('frightens: fear rises, stops at shaking, does not pass there, and passes in the light', () => {
    const { s, b, torch } = game('dark');
    const at = darkStill(s);
    moveTo(b, at.x, at.y);
    act(s, { c: 'putOut', item: torch.id });
    expect(b.fear).toBeGreaterThan(0);
    const first = b.fear;
    for (let i = 0; i < 5; i++) step(s);
    expect(b.fear).toBeGreaterThan(first);
    for (let i = 0; i < 60; i++) step(s);
    expect(b.fear).toBe(FEAR.shaking);
    // More from a wound, and the dark keeps it.
    hurt(s, b, 'rightArm', GRADE.graze);
    const after = b.fear;
    for (let i = 0; i < 10; i++) step(s);
    expect(b.fear).toBe(after);
    act(s, { c: 'strike', item: torch.id });
    for (let i = 0; i < 40; i++) step(s);
    expect(b.fear).toBe(0);
  });
});

describe('the light order (L)', () => {
  const stops = (s: GameState) => s.events.filter((e) => e.kind === 'stopped');

  it('with a lit flame and a free hand: gets one out and lights it from the first', () => {
    const { s } = game('L1');
    expect(applyCommand(s, { c: 'light' })).toBe(true);
    let why: string | undefined;
    for (let i = 0; i < 20 && hirelingBusy(s); i++) {
      step(s);
      why ??= stops(s)[0]?.why;
    }
    expect(why).toBe('flames.stop.lit');
    expect(inHand(s, 0, 1)).toMatchObject({ kind: 'torch', lit: true });
    expect(hirelingBody(s).order).toBeNull();
  });

  it('with no flame burning: drops the spent one, gets one out, and strikes', () => {
    const { s, b, torch } = game('L2');
    const at = darkStill(s);
    moveTo(b, at.x, at.y);
    torch.life = 0;
    torch.lit = false;
    expect(applyCommand(s, { c: 'light' })).toBe(true);
    for (let i = 0; i < 40 && hirelingBusy(s); i++) step(s);
    expect(torch.at.on).toBe('floor');
    const lit = s.items.filter((i) => i.lit);
    expect(lit.map((i) => i.kind)).toEqual(['torch']);
    expect(lit[0]!.at.on).toBe('hand');
  });

  it('with both hands full: puts the other thing away first', () => {
    const { s } = game('L3');
    act(s, { c: 'draw', item: carried(s, 'knife').id });
    applyCommand(s, { c: 'light' });
    for (let i = 0; i < 20 && hirelingBusy(s); i++) step(s);
    expect(onBelt(s, 0).some((i) => i.kind === 'knife')).toBe(true);
    expect(s.items.filter((i) => i.lit).length).toBe(2);
  });

  it('with nothing left to light, or both hands burning, refuses, saying why', () => {
    const { s } = game('L4');
    for (const it of s.items) if (it.trim && !it.lit) it.life = 0;
    expect(refusal(s, { c: 'light' })).toBe('flames.refuse.nothingToLight');
    const t = game('L4');
    const spare = carried(t.s, 'torch');
    act(t.s, { c: 'draw', item: spare.id });
    act(t.s, { c: 'lightFrom', item: spare.id, from: t.torch.id });
    expect(refusal(t.s, { c: 'light' })).toBe('flames.refuse.noFreeHand');
  });

  it('stops for Escape, a wound, a refusal on the way, and a flame guttering', () => {
    const begun = (seed: string) => {
      const g = game(seed);
      const at = darkStill(g.s);
      moveTo(g.b, at.x, at.y);
      g.torch.lit = false;
      g.torch.life = 0;
      expect(applyCommand(g.s, { c: 'light' })).toBe(true);
      return g;
    };
    // Escape: in the middle of the strike, the strike is broken off too.
    let g = begun('Ls1');
    for (let i = 0; i < 5; i++) step(g.s);
    expect(applyCommand(g.s, { c: 'stop' })).toBe(true);
    expect(g.b.order).toBeNull();
    for (let i = 0; i < 12; i++) step(g.s);
    expect(g.s.items.some((i) => i.lit)).toBe(false);
    // A wound.
    g = begun('Ls2');
    step(g.s);
    hurt(g.s, g.b, 'leftLeg', GRADE.graze);
    expect(g.b.order).toBeNull();
    // A refusal: the flint is gone before the strike.
    g = begun('Ls3');
    carried(g.s, 'flint').at = { on: 'floor', x: 0, y: 0 };
    let why: string | undefined;
    for (let i = 0; i < 12 && g.b.order; i++) {
      step(g.s);
      why ??= stops(g.s)[0]?.why;
    }
    expect(why).toBe('flames.refuse.noFlint');
    // A flame guttering: a lit candle in the other hand, near its end, while the order gets a torch out.
    g = game('Ls4');
    const candle = carried(g.s, 'candle');
    act(g.s, { c: 'draw', item: candle.id });
    act(g.s, { c: 'lightFrom', item: candle.id, from: g.torch.id });
    act(g.s, { c: 'swap' });
    act(g.s, { c: 'drop', hand: 1 });
    act(g.s, { c: 'take', item: g.torch.id });
    act(g.s, { c: 'putOut', item: g.torch.id });
    act(g.s, { c: 'stow', hand: 1 });
    // Now: the candle lit in the left, the right free. L gets a torch out; the candle starts to gutter meanwhile.
    candle.life = stretchOf('candle') + 50;
    expect(applyCommand(g.s, { c: 'light' })).toBe(true);
    step(g.s);
    expect(g.s.events.some((e) => e.kind === 'gutter')).toBe(true);
    expect(g.b.order).toBeNull();
  });
});

describe('refusals', () => {
  it('every refused command changes nothing and says why, with a line in the text table', () => {
    const { s, torch } = game('refuse');
    const lantern = carried(s, 'lantern');
    const cases: [Command, string][] = [
      [{ c: 'stop' }, 'flames.refuse.noOrder'],
      [{ c: 'step', dx: 0, dy: -1 }, 'flames.refuse.blocked'],
      [{ c: 'goto', x: -1, y: 0 }, 'flames.refuse.nowhere'],
      [{ c: 'follow', body: 0 }, 'flames.refuse.nobody'],
      [{ c: 'drop', hand: 1 }, 'flames.refuse.emptyHand'],
      [{ c: 'take', item: lantern.id }, 'flames.refuse.outOfReach'],
      [{ c: 'stow', hand: 0 }, 'flames.refuse.stowLit'],
      [{ c: 'draw', item: torch.id }, 'flames.refuse.notCarried'],
      [{ c: 'raise', item: lantern.id }, 'flames.refuse.notHeld'],
      [{ c: 'raise', item: carried(s, 'knife').id }, 'flames.refuse.noFlameThere'],
      [{ c: 'hood', item: torch.id, hood: 'slit' }, 'flames.refuse.notLantern'],
      [{ c: 'wick', item: torch.id, wick: 'up' }, 'flames.refuse.notLantern'],
      [{ c: 'lightFrom', item: torch.id, from: lantern.id }, 'flames.refuse.alreadyLit'],
      [{ c: 'strike', item: torch.id }, 'flames.refuse.alreadyLit'],
      [{ c: 'putOut', item: lantern.id }, 'flames.refuse.notLit'],
      [{ c: 'fill', item: torch.id }, 'flames.refuse.notLantern'],
      [{ c: 'hang', item: torch.id }, 'flames.refuse.notLantern'],
      [{ c: 'unhang' }, 'flames.refuse.hookEmpty'],
    ];
    // Facing rock above, a step up is blocked on this seed's start; if not, skip that one.
    for (const [cmd, why] of cases) {
      if (cmd.c === 'step' && refusal(s, cmd) === null) continue;
      const before = hashState(s);
      expect(refusal(s, cmd), JSON.stringify(cmd)).toBe(why);
      expect(applyCommand(s, cmd)).toBe(false);
      expect(hashState(s)).toBe(before);
      expect(TEXT[why], why).toBeDefined();
    }
    // Busy: anything but stop waits.
    applyCommand(s, { c: 'wait' });
    expect(refusal(s, { c: 'putOut', item: torch.id })).toBe('flames.refuse.busy');
    // Every line the flames can say is in the table.
    for (const key of ['flames.stop.lit', 'flames.refuse.spent', 'flames.refuse.empty', 'flames.refuse.noFlame', 'flames.refuse.noFlint', 'flames.refuse.putOutFirst', 'flames.refuse.full', 'flames.refuse.noOil', 'flames.refuse.hookFull', 'flames.refuse.nothingToLight', 'flames.refuse.highest', 'flames.refuse.lowest', 'flames.refuse.already', 'flames.refuse.down', 'flames.refuse.emptyHands', 'flames.refuse.noFreeHand']) expect(TEXT[key], key).toBeDefined();
    for (const kind of ['torch', 'lantern', 'candle']) {
      for (const k of [`flames.lit.${kind}`, `flames.gutter.${kind}`, `flames.out.spent.${kind}`, `flames.out.hand.${kind}`]) expect(TEXT[k], k).toBeDefined();
    }
    for (const k of ['flames.out.blown.candle', 'flames.out.drowned.torch', 'flames.out.drowned.candle']) expect(TEXT[k], k).toBeDefined();
  });
});

describe('the kit', () => {
  it('a lit torch, the belt SPEC 6.3 names, and in the pack a spare torch, a candle, and a lantern with oil', () => {
    const { s } = game('kit');
    expect(onBelt(s, 0).map((i) => i.kind)).toEqual(['knife', 'chalk', 'flint', 'oil']);
    const lantern = carried(s, 'lantern');
    expect(lantern).toMatchObject({ lit: false, life: FUEL.lantern * BURN });
    expect(fuelOf(s, 0)).toEqual({ torches: 1, candles: 1, flasks: 1 });
  });
});

describe('replay', () => {
  it('a run that uses every command replays to the same hash', { timeout: 20000 }, () => {
    const { live, record } = everyCommand();
    const a = replay({ seed: 'every' }, record, live.turn);
    const b = replay({ seed: 'every' }, record, live.turn);
    expect(hashState(a)).toBe(hashState(b));
    expect(hashState(a)).toBe(hashState(live));
    expect(new Set(record.map((r) => r.cmd.c)).size).toBeGreaterThanOrEqual(20);
  });
});

/** Play a run that gives every command the hireling has (but `follow`: there is no one to follow yet), recorded. */
function everyCommand(): { live: GameState; record: Recorded[] } {
  const s = newGame({ seed: 'every' });
  const record: Recorded[] = [];
  const go = (cmd: Command) => {
    expect(applyCommand(s, cmd), `${JSON.stringify(cmd)}: ${refusal(s, cmd)}`).toBe(true);
    record.push({ at: s.turn, cmd });
    settle(s, 80);
  };
  const torch = inHand(s, 0, 0)!;
  const lantern = inPack(s, 0).find((i) => i.kind === 'lantern')!;
  const knife = onBelt(s, 0).find((i) => i.kind === 'knife')!;
  go({ c: 'wait' });
  go({ c: 'step', dx: 1, dy: 0 });
  go({ c: 'raise', item: torch.id });
  go({ c: 'lower', item: torch.id });
  go({ c: 'draw', item: lantern.id });
  go({ c: 'lightFrom', item: lantern.id, from: torch.id });
  go({ c: 'hood', item: lantern.id, hood: 'slit' });
  go({ c: 'wick', item: lantern.id, wick: 'down' });
  go({ c: 'hood', item: lantern.id, hood: 'open' });
  go({ c: 'hang', item: lantern.id });
  go({ c: 'unhang' });
  go({ c: 'hang', item: lantern.id });
  go({ c: 'putOut', item: lantern.id });
  go({ c: 'fill', item: lantern.id });
  go({ c: 'drop', hand: 0 });
  go({ c: 'take', item: torch.id });
  go({ c: 'swap' });
  go({ c: 'draw', item: knife.id });
  go({ c: 'stow', hand: knife.at.on === 'hand' ? knife.at.hand : 0 });
  go({ c: 'putOut', item: torch.id });
  go({ c: 'strike', item: torch.id });
  go({ c: 'light' });
  const to = s.level.breakthrough;
  expect(applyCommand(s, { c: 'goto', x: to.x, y: to.y })).toBe(true);
  record.push({ at: s.turn, cmd: { c: 'goto', x: to.x, y: to.y } });
  step(s);
  step(s);
  go({ c: 'stop' });
  for (let i = 0; i < 10; i++) step(s);
  return { live: s, record };
}
