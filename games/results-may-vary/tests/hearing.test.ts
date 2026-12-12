// The hearing rule (SPEC 19.6, Q60) and the captions: what reaches the ear of the body holding the scientist's mind,
// on the hand-built lab (tests/helpers.ts). The noises are made by hand here; the packets that make them in play
// are checked against the real thing by the scenes' test.

import { describe, expect, it } from 'vitest';
import { HUMS, isCoreLook } from '../src/content/looks.ts';
import { MODIFIER_IDS } from '../src/content/modifiers.ts';
import { PRINCIPLE_IDS } from '../src/content/principles.ts';
import { FIRE, HEARING } from '../src/content/sound.ts';
import { say } from '../src/content/text/index.ts';
import { SOUND_TEXT } from '../src/content/text/sound.ts';
import { hearHeld, hearNoises, type Heard } from '../src/sim/hearing.ts';
import type { Noise } from '../src/sim/noise.ts';
import type { GameState } from '../src/sim/state.ts';
import { captionSpot, captionText } from '../src/ui/captions.ts';
import { IDS, LOWER, testState, UPPER, madeDevice } from './helpers.ts';
import { storeKinds } from '../src/sim/hook/pieces.ts';

/** Stand the scientist with their feet in cell (x, y). */
function standAt(s: GameState, x: number, y: number): void {
  const b = s.bodies[s.scientist.body]!;
  b.x = x * 1000 + 500;
  b.y = (y + 1) * 1000;
}

/** A core kind in the cabinet. */
const stockedCore = (s: GameState) => storeKinds(s).find(isCoreLook)!;
const humOf = (s: GameState, kind: string) => s.known.kinds.find((k) => k.kind === kind)!.hum;

/** Device 1, of a stocked core, put in the scientist's hand (or somewhere else). */
function device(s: GameState, where: 'hand' | 'bench' | 'floor' = 'hand', at: { x: number; y: number } | null = null): string {
  const core = stockedCore(s);
  madeDevice(s, { n: 1, core, mods: [], charges: 6, where, at, dial: 1 })
  if (where === 'hand') s.scientist.hand = { kind: 'device', n: 1 };
  return core;
}

/** What this tick's noises reach the ear as. */
function heardOf(s: GameState, ...noises: Noise[]): Heard[] {
  s.noises = noises;
  return hearNoises(s);
}

const cell = (x: number, y: number) => ({ x: x * 1000 + 500, y: y * 1000 + 500 });

describe('the hums (SPEC 10.2, 19.6)', () => {
  it('each core kind in the cabinet hums near it, and none is heard far off', () => {
    const s = testState();
    const cores = storeKinds(s).filter(isCoreLook);
    expect(cores.length).toBeGreaterThan(1);
    standAt(s, 15, UPPER); // the stores, beside the cabinet
    const near = hearHeld(s).filter((h) => h.kind === 'hum');
    expect(near.map((h) => h.hum).sort()).toEqual(cores.map((c) => humOf(s, c)).sort());
    for (const h of near) expect(h.level).toBeGreaterThanOrEqual(HEARING.faint);
    standAt(s, 3, UPPER); // the far end of the quarters, 11 cells off
    expect(hearHeld(s).filter((h) => h.kind === 'hum')).toEqual([]);
    standAt(s, 5, LOWER); // the lab, below through rock
    expect(hearHeld(s).filter((h) => h.kind === 'hum')).toEqual([]);
  });

  it('modifiers are silent, and a kind used up hums no more', () => {
    const s = testState();
    standAt(s, 15, UPPER);
    for (const p of s.hook.pieces) p.ruined = true;
    expect(hearHeld(s)).toEqual([]);
  });

  it('the hum in hand is at the ear and follows the scientist', () => {
    const s = testState();
    const core = device(s);
    standAt(s, 5, LOWER);
    const a = hearHeld(s).find((h) => h.key === 'hum:device:1')!;
    expect(a.hum).toBe(humOf(s, core));
    expect(a.pan).toBe(0);
    expect(a.muffle).toBe(0);
    standAt(s, 25, LOWER);
    const b = hearHeld(s).find((h) => h.key === 'hum:device:1')!;
    expect(b.x - a.x).toBe(20_000);
    expect(b.level).toBe(a.level);
  });

  it('a device on the bench hums at the bench, one on the floor where it lies', () => {
    const s = testState();
    device(s, 'bench');
    standAt(s, 5, LOWER);
    const h = hearHeld(s).find((x) => x.key === 'hum:device:1')!;
    expect(h.x).toBe(4000); // the workbench's middle: x 3, 2 wide
    expect(h.pan).toBeLessThan(0);
    s.hook.devices[0]!.where = 'floor';
    s.hook.devices[0]!.at = { x: 8, y: LOWER };
    expect(hearHeld(s).find((x) => x.key === 'hum:device:1')!.x).toBe(8500);
    s.hook.devices[0]!.where = 'broken';
    s.hook.devices[0]!.at = null;
    expect(hearHeld(s).find((x) => x.key === 'hum:device:1')).toBeUndefined();
  });
});

describe('a device in use (SPEC 19.6)', () => {
  it('a fire is its core’s hum, louder with the dose', () => {
    const s = testState();
    const core = device(s);
    standAt(s, 5, LOWER);
    const at = cell(9, LOWER);
    const levels = ([1, 2, 3] as const).map((dose) => {
      const [h] = heardOf(s, { kind: 'fire', ...at, device: 1, dose });
      expect(h!.hum).toBe(humOf(s, core));
      expect(h!.dose).toBe(dose);
      return h!.level;
    });
    expect(levels[0]!).toBeLessThan(levels[1]!);
    expect(levels[1]!).toBeLessThan(levels[2]!);
    // From the hand, at the ear: the dose's own power.
    const [own] = heardOf(s, { kind: 'fire', ...cell(5, LOWER - 1), device: 1, dose: 3 });
    expect(own!.level).toBe(FIRE[2]!.power);
  });

  it('a bang is heard through the base', () => {
    const s = testState();
    standAt(s, 3, UPPER); // the quarters, upstairs at the far end
    const [h] = heardOf(s, { kind: 'bang', ...cell(19, LOWER) });
    expect(h).toBeDefined();
    expect(h!.level).toBeGreaterThan(HEARING.faint * 2);
    expect(h!.muffle).toBeGreaterThan(0);
  });

  it('the console’s relays are heard only while a trial runs', () => {
    const s = testState();
    standAt(s, 16, LOWER);
    expect(hearHeld(s).some((h) => h.kind === 'relays')).toBe(false);
    s.hook.chamber.job = { job: 'load', body: 1, start: 0, done: 0, need: 25 };
    expect(hearHeld(s).some((h) => h.kind === 'relays')).toBe(false);
    s.hook.chamber.job = { job: 'trial', body: null, start: 0, done: 0, need: 100 };
    const r = hearHeld(s).find((h) => h.kind === 'relays')!;
    expect(r.x).toBe(16_500);
    expect(r.level).toBeGreaterThan(200);
    standAt(s, 3, UPPER);
    expect(hearHeld(s).some((h) => h.kind === 'relays')).toBe(false);
  });

  it('the breakout is heard, loud, from the chamber', () => {
    const s = testState();
    standAt(s, 5, LOWER);
    const [h] = heardOf(s, { kind: 'breakout', ...cell(19, LOWER) });
    expect(h!.level).toBeGreaterThan(300);
    expect(h!.pan).toBeGreaterThan(0);
  });
});

describe('where a sound is (SPEC 19.6, Q60)', () => {
  it('a blow from the left pans left, from the right right, and here in the middle', () => {
    const s = testState();
    standAt(s, 12, LOWER);
    const [left] = heardOf(s, { kind: 'blow', ...cell(8, LOWER), body: IDS.rats[0] });
    const [right] = heardOf(s, { kind: 'blow', ...cell(16, LOWER), body: IDS.rats[0] });
    const [here] = heardOf(s, { kind: 'blow', x: 12_500, y: cell(12, LOWER).y, body: IDS.rats[0] });
    expect(left!.pan).toBeLessThan(0);
    expect(right!.pan).toBeGreaterThan(0);
    expect(right!.pan).toBe(-left!.pan);
    expect(here!.pan).toBe(0);
  });

  it('falls with distance', () => {
    const s = testState();
    standAt(s, 3, LOWER);
    const levels = [5, 8, 12].map((x) => heardOf(s, { kind: 'blow', ...cell(x, LOWER) })[0]!.level);
    expect(levels[0]!).toBeGreaterThan(levels[1]!);
    expect(levels[1]!).toBeGreaterThan(levels[2]!);
  });

  it('rock between muffles: quieter and duller than the same distance in the open', () => {
    const s = testState();
    standAt(s, 5, LOWER); // the ear in row 10
    const [open] = heardOf(s, { kind: 'blow', ...cell(13, LOWER - 1) }); // 8 cells along the lab
    const [rock] = heardOf(s, { kind: 'blow', ...cell(5, 2) }); // 8 cells up, through rows 5 to 8
    expect(open!.muffle).toBe(0);
    expect(rock!.muffle).toBeGreaterThan(0);
    expect(rock!.level).toBeLessThan(open!.level);
  });

  it('the ear is the body holding the scientist’s mind', () => {
    const s = testState();
    standAt(s, 5, LOWER);
    const rat = s.bodies[IDS.rats[0]!]!;
    rat.x = 25_500;
    rat.y = (LOWER + 1) * 1000;
    s.scientist.body = rat.id;
    const [h] = heardOf(s, { kind: 'blow', ...cell(23, LOWER) });
    expect(h!.pan).toBeLessThan(0);
  });

  it('is plain data and changes nothing', () => {
    const s = testState();
    device(s);
    s.noises = [{ kind: 'bang', ...cell(19, LOWER) }];
    const before = JSON.stringify(s);
    const heard = [...hearHeld(s), ...hearNoises(s)];
    expect(JSON.stringify(s)).toBe(before);
    expect(JSON.parse(JSON.stringify(heard))).toEqual(heard);
    for (const h of heard) for (const n of [h.level, h.pan, h.muffle, h.x, h.y]) expect(Number.isInteger(n)).toBe(true);
  });
});

describe('captions (SPEC 19.6)', () => {
  const base: Heard = { kind: 'hum', key: 'k', held: true, hum: 'low', dose: 0, x: 0, y: 0, level: 100, pan: 0, muffle: 0 };

  it('a hum’s caption is its hum', () => {
    expect(captionText(base)).toBe('a low hum');
    for (const hum of HUMS) {
      const text = captionText({ ...base, hum });
      expect(text).toBe(say(`sound.hum.${hum}`));
      expect(text).not.toBe(`sound.hum.${hum}`);
    }
  });

  it('a fire is its hum, swelling by the dose; every other kind has its own few words', () => {
    const fires = ([1, 2, 3] as const).map((dose) => captionText({ ...base, kind: 'fire', dose }));
    for (const f of fires) expect(f.startsWith('a low hum')).toBe(true);
    expect(new Set(fires).size).toBe(3);
    for (const kind of ['relays', 'bang', 'breakout', 'blow'] as const) {
      const text = captionText({ ...base, kind, hum: null });
      expect(text.length).toBeGreaterThan(0);
      expect(text.startsWith('sound.'), kind).toBe(false);
      expect(text.split(' ').length, text).toBeLessThanOrEqual(5);
    }
  });

  it('no caption names a principle or a modifier', () => {
    const names = [...PRINCIPLE_IDS, ...MODIFIER_IDS].flatMap((id) => [id, say(`hook.principle.${id}`), say(`hook.modifier.${id}`)]);
    const words = names.filter((n) => !n.startsWith('hook.')).map((n) => n.toLowerCase());
    for (const [key, line] of Object.entries(SOUND_TEXT)) {
      for (const w of words) expect(new RegExp(`\\b${w}\\b`, 'i').test(line), `${key}: "${line}" names ${w}`).toBe(false);
    }
  });

  it('sits at the source on screen, else at the edge toward it', () => {
    const view = { cx: 20, cy: 8, ppc: 10 };
    const screen = { w: 400, h: 326, top: 26 };
    expect(captionSpot(view, screen, 20_000, 8_000)).toEqual({ x: 200, y: 176, edge: null });
    expect(captionSpot(view, screen, 60_000, 8_000).edge).toBe('right');
    expect(captionSpot(view, screen, -20_000, 8_000).edge).toBe('left');
    expect(captionSpot(view, screen, 20_000, -20_000).edge).toBe('up');
    expect(captionSpot(view, screen, 20_000, 40_000).edge).toBe('down');
    expect(captionText({ ...base, kind: 'bang', hum: null }, 'right')).toBe(say('sound.edge.right', { what: captionText({ ...base, kind: 'bang', hum: null }) }));
  });
});
