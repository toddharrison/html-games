// The hand's tag and the cage tags (SPEC 19.3, 8.1, 8.5, 19.5 row 5), and what a click does with the hand (SPEC
// 19.3, 7.4): pure views of the hand-built state. The hand's tag says what is held and nothing of what it does; a
// cage tag says only what was measured or seen.

import { describe, expect, it } from 'vitest';
import { mountsOf } from '../src/content/bench.ts';
import { MODIFIER_IDS } from '../src/content/modifiers.ts';
import { PRINCIPLE_IDS } from '../src/content/principles.ts';
import { say } from '../src/content/text/index.ts';
import { caged, cageOf, pointing, thingAt } from '../src/render/overlay.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { tickHook } from '../src/sim/hook/index.ts';
import type { Device, Phrase, Source, Trial } from '../src/sim/hook/types.ts';
import { giveSource } from '../src/sim/hook/stores.ts';
import type { GameState } from '../src/sim/state.ts';
import { cageTag, tagEntry } from '../src/ui/cageTag.ts';
import { handTag } from '../src/ui/handTag.ts';
import { health } from '../src/ui/strip.ts';
import { hoverName } from '../src/ui/hover.ts';
import { lawWord } from '../src/ui/papers/pages.ts';
import { IDS, LOWER, testState, madeDevice, handDeal, rayBuild } from './helpers.ts';

/**
 * Device 1, of this core, in the scientist's hand: `rayBuild`'s, its pack full (8) on the back wall feeding its core, its
 * grip's cell flat (4) underneath.
 */
function holding(s: GameState, core = 'violetCrystal'): Device {
  const d = madeDevice(s, { n: 1, core, mods: ['copperCoil'], where: 'hand', at: null, dial: 2 } as Parameters<typeof madeDevice>[1]);
  s.scientist.hand = { kind: 'device', n: 1 };
  return d;
}

/** The battery pack fitted on a device. */
function packOf(s: GameState, d: Device): Source {
  return s.hook.sources.find((x) => x.id === d.build.fitted.find((f) => f.thing === 'pack')!.source)!;
}

/** A trial on a body, and its line (the head, then what was seen). */
function tried(s: GameState, body: number, from: 'chamber' | 'hand', tick: number, seen: Phrase[]): void {
  const n = s.hook.trials.length + 1;
  const b = s.bodies[body]!;
  const t: Trial = { n, device: 1, from, subject: body, species: b.species, dose: 1, firedAt: tick, ends: [], shots: [{ end: 0, subject: body, species: b.species, lone: null, expect: null, beyond: [], signed: false }], signed: false };
  s.hook.trials.push(t);
  const head: Phrase = { key: from === 'hand' ? 'hook.line.hand' : 'hook.line.head', slots: { n, who: { key: 'core.body.rat', slots: { n: b.num } }, device: 1, dose: 1 } };
  s.known.lines.push({ tick, trial: n, phrases: [head, ...seen] });
}

/** Every principle's and modifier's id and name: none may be on the hand's tag. */
const LAWS = [...PRINCIPLE_IDS, ...MODIFIER_IDS].flatMap((id) => [id, lawWord(id)]);

describe("the hand's tag (SPEC 19.3)", () => {
  it("a device: its number, its core's look, each source's level as pips in mount order, its dial", () => {
    const s = testState();
    holding(s);
    expect(handTag(s)).toEqual({
      kind: 'device',
      n: 1,
      core: 'violetCrystal',
      look: 'a violet crystal',
      sources: [
        { energy: null, pips: [false, false, false, false] },
        { energy: 'galvanic', pips: Array(8).fill(true) },
      ],
      refused: null,
      dial: 2,
      job: null,
    });
  });

  it('shows a source drawn down at its level, and a vial by what it holds', () => {
    const s = testState();
    const d = holding(s);
    packOf(s, d).level = 3;
    const grip = d.build.fitted.find((f) => f.thing === 'grip')!;
    grip.level = 2;
    const tag = handTag(s);
    expect(tag?.kind === 'device' && tag.sources).toEqual([
      { energy: 'galvanic', pips: [true, true, false, false] },
      { energy: 'galvanic', pips: [true, true, true, false, false, false, false, false] },
    ]);
    const vial = giveSource(s, 'vial', 'bulb');
    Object.assign(vial, { energy: 'od', level: 5, device: 1 });
    d.build.fitted.push({ mount: mountsOf('ray').findIndex((m) => m.side === 'N' && m.x === 1), thing: 'vial', source: vial.id });
    const more = handTag(s);
    // On the first mount of all, it comes first.
    expect(more?.kind === 'device' && more.sources[0]).toEqual({ energy: 'od', pips: [true, true, true, true, true, false, false, false, false] });
  });

  it('says why a use at its dial would be refused: its sources are empty', () => {
    const s = testState();
    const d = holding(s);
    packOf(s, d).level = 0;
    const tag = handTag(s);
    expect(tag?.kind === 'device' && tag.refused).toBe('empty');
    expect(say('papers.hand.empty')).toMatch(/empty/);
  });

  it('says why a use at its dial would be refused: no core is fed at this dial', () => {
    const s = testState();
    const d = holding(s);
    // A vial of pneuma where the pack was: it holds something, but nothing it reaches takes it.
    const pack = d.build.fitted.find((f) => f.thing === 'pack')!;
    const vial = giveSource(s, 'vial', 'vial');
    Object.assign(vial, { energy: 'pneuma', level: 6, device: 1 });
    Object.assign(pack, { thing: 'vial', source: vial.id });
    const tag = handTag(s);
    expect(tag?.kind === 'device' && tag.refused).toBe('unfed');
    expect(tag?.kind === 'device' && tag.sources[1]).toEqual({ energy: 'pneuma', pips: Array(6).fill(true) });
  });

  it('shows no pips for a device with no sources fitted, and says it would be refused', () => {
    const s = testState();
    const d = holding(s);
    d.build.fitted = d.build.fitted.filter((f) => f.thing !== 'pack' && f.thing !== 'grip');
    const tag = handTag(s);
    expect(tag?.kind === 'device' && tag.sources).toEqual([]);
    expect(tag?.kind === 'device' && tag.refused).toBe('unfed');
  });

  it('says nothing of what the device does, even once the notebook has inked its parts', () => {
    const s = testState();
    holding(s);
    s.known.kinds = [
      { kind: 'violetCrystal', role: 'core', hum: 'low', smell: 'pennies', met: 0, tallies: [], ink: { as: 'growth', sign: 'larger', tick: 1 } },
      { kind: 'copperCoil', role: 'modifier', hum: null, smell: 'tar', met: 0, tallies: [], ink: { as: 'amplify', sign: 'stronger', tick: 1 } },
    ];
    const text = JSON.stringify(handTag(s));
    for (const word of LAWS) expect(text, word).not.toMatch(new RegExp(`\\b${word}\\b`, 'i'));
    expect(text).not.toMatch(/copper|coil|Growth|Amplify/i);
  });

  it("a body: its name; and while the hands work, what they are doing", () => {
    const s = testState();
    s.scientist.hand = { kind: 'body', id: 3 };
    s.bodies[3]!.place = 'carried';
    expect(handTag(s)).toEqual({ kind: 'body', name: 'Rat 3', job: null });
    s.hook.hand = { job: 'drop', done: 5, need: 100, x: 0, y: 0, driven: 0 };
    expect(handTag(s)).toEqual({ kind: 'body', name: 'Rat 3', job: say('papers.hand.job.drop') });
  });

  it('nothing in hand: no tag, unless a take is under way', () => {
    const s = testState();
    expect(handTag(s)).toBeNull();
    s.hook.hand = { job: 'take', device: null, body: 2, done: 0, need: 100, x: 0, y: 0, driven: 0 };
    expect(handTag(s)).toEqual({ kind: 'empty', job: say('papers.hand.job.take') });
  });
});

describe('swapped into another body (SPEC 7.7)', () => {
  /** The scientist's mind in Rat 3, loose, with Device 1 still in `scientist.hand`. */
  const swapped = (s: GameState) => {
    holding(s);
    s.applicant = 'E. Varga';
    s.bodies[3]!.place = 'loose';
    s.bodies[3]!.mind = 0;
    s.bodies[0]!.mind = 3;
    s.scientist.body = 3;
  };

  it("the strip says whose mind is in which body, and how that body is, with no other number", () => {
    const s = testState();
    swapped(s);
    const lines = new Set<string>();
    for (const [harm, state] of [[0, 'well'], [30, 'hurt'], [60, 'badly'], [90, 'down'], [100, 'dead']] as const) {
      s.bodies[3]!.harm = harm;
      const h = health(s);
      expect(h.state).toBe(state);
      expect(h.line).toBe(say(`papers.strip.swapped.${state}`, { name: 'E. Varga', body: 'Rat 3' }));
      expect(h.line.startsWith("E. Varga's mind is in Rat 3, which ")).toBe(true);
      expect(h.line.replace('Rat 3', '')).not.toMatch(/\d/);
      lines.add(h.line);
    }
    expect(lines.size).toBe(5);
    // Back in their own body: the line as before.
    s.scientist.body = 0;
    expect(health(s).line).toBe(say('scientist.strip.health.well', { name: 'E. Varga' }));
  });

  it("a body with no hands holds nothing: the hand's tag is put away, and back once in hands again", () => {
    const s = testState();
    swapped(s);
    expect(handTag(s)).toBeNull();
    s.hook.hand = { job: 'take', device: null, body: 2, done: 0, need: 100, x: 0, y: 0, driven: 3 };
    expect(handTag(s)).toBeNull();
    s.hook.hand = null;
    s.scientist.body = 0;
    expect(handTag(s)?.kind).toBe('device');
  });
});

describe('cage tags (SPEC 8.1, 8.5)', () => {
  it('the rack holds its rats, the pen its animal, the chamber its subject', () => {
    const s = testState();
    const rack = cageOf(s, { fixture: s.fixtures[IDS.fixture.ratRack]! })!;
    expect(rack).toEqual({ kind: 'rack', fixture: IDS.fixture.ratRack });
    expect(caged(s, rack).map((b) => b.id)).toEqual([...IDS.rats]);
    expect(caged(s, { kind: 'pen' }).map((b) => b.id)).toEqual([IDS.boar]);
    expect(cageTag(s, { kind: 'chamber' })).toEqual([]);
    s.bodies[2]!.place = 'chamber';
    s.hook.chamber.subject = 2;
    expect(cageTag(s, { kind: 'chamber' }).map((e) => e.id)).toEqual([2]);
    expect(cageOf(s, { body: s.bodies[2]! })).toEqual({ kind: 'chamber' });
    expect(cageOf(s, { body: s.bodies[4]! })).toEqual(rack);
  });

  it('printed: number, base, the day it came; temper, nerve, and harm in words', () => {
    const s = testState();
    const rat = tagEntry(s, s.bodies[1]!);
    expect(rat.printed).toBe('Rat 1. Base: lab rat. In: day 1.');
    expect(rat.temper).toBe(`${say('papers.tag.temper.placid')} ${say('papers.tag.nerve.bolts')}`);
    expect(rat.harm).toBe('Unhurt.');
    const boar = s.bodies[IDS.boar]!;
    boar.temper = 7;
    boar.nerve = 5;
    boar.harm = 45;
    const e = tagEntry(s, boar);
    expect(e.printed).toBe('Boar 1. Base: feral boar. In: day 1.');
    expect(e.temper).toBe('Savage. Wary.');
    expect(e.harm).toBe('Hurt.');
    expect(e.dead).toBe(false);
  });

  it('a dead body is named dead', () => {
    const s = testState();
    s.bodies[2]!.harm = 100;
    const e = tagEntry(s, s.bodies[2]!);
    expect(e.dead).toBe(true);
    expect(e.harm).toBe('Dead.');
  });

  it('a mass only after a trial weighed it: on the scale now, or as the notebook wrote it', () => {
    const s = testState();
    const rat = s.bodies[2]!;
    expect(tagEntry(s, rat).mass).toBeNull();
    // Loaded, not yet tried: the scale has read it, but no trial has.
    rat.place = 'chamber';
    s.hook.chamber.subject = 2;
    expect(tagEntry(s, rat).mass).toBeNull();
    // Tried: it grew, and the line wrote what the scale read.
    tried(s, 2, 'chamber', 700, [{ key: 'hook.obs.mass.larger', slots: { a: { key: 'hook.g', slots: { n: 300 } }, b: { key: 'hook.g', slots: { n: 600 } } } }]);
    s.hook.chamber.trial = 1;
    rat.mass = rat.scaleMass = 600;
    expect(tagEntry(s, rat).mass).toBe('Weighed 600 g.');
    // Back in the rack: the last reading written, not what it weighs now.
    rat.place = 'rack';
    s.hook.chamber.subject = null;
    s.hook.chamber.trial = null;
    rat.mass = rat.scaleMass = 1200;
    const e = tagEntry(s, rat);
    expect(e.mass).toBe('Weighed 600 g.');
    expect(e.seen).toEqual(['Day 1, 08:20. Trial 1: Mass 300 g → 600 g; larger.']);
  });

  it('never a number nobody measured: what the eye saw from the hand is in words', () => {
    const s = testState();
    const rat = s.bodies[2]!;
    rat.place = 'loose';
    tried(s, 2, 'hand', 900, [{ key: 'hook.eye.larger' }]);
    rat.mass = rat.scaleMass = 2400;
    const e = tagEntry(s, rat);
    expect(e.mass).toBeNull();
    expect(e.seen).toEqual([`Day 1, 09:00. Trial 1: ${say('hook.eye.larger')}`]);
    // Past its time and trial number, no figure at all.
    const words = [e.temper, e.harm, ...e.seen.map((l) => l.replace(/^Day \d+, \d\d:\d\d\. Trial \d+: /, ''))].join(' ');
    expect(words).not.toMatch(/\d/);
    expect(JSON.stringify(e)).not.toContain('2400');
    expect(JSON.stringify(e)).not.toContain('2,400');
  });

  it('only what was seen of the subject: not the device, nor others of its kind', () => {
    const s = testState();
    tried(s, 2, 'chamber', 700, [{ key: 'hook.obs.none' }, { key: 'hook.flaw.bang.line' }, { key: 'hook.obs.kin', slots: { count: 2, sign: { key: 'hook.word.larger' } } }]);
    expect(tagEntry(s, s.bodies[2]!).seen).toEqual([`Day 1, 08:20. Trial 1: ${say('hook.obs.none')}`]);
    expect(tagEntry(s, s.bodies[3]!).seen).toEqual([]);
  });
});

describe('a body takes the pointer only within its drawn figure (SPEC 19.3)', () => {
  it('a rat grown past its cells is found on its drawn figure, and not in the rest of its box', () => {
    const s = testState();
    // Rat 2 loose on the lab floor at cell 8, grown to 2.4 kg: the sim gives it a box of whole cells.
    const rat = s.bodies[2]!;
    rat.place = 'loose';
    rat.x = 8_500;
    rat.mass = 2_400;
    expect('body' in thingAt(s, 8.5, LOWER + 0.9)).toBe(true);
    // In its own cell but above its back: the lab, not the rat.
    expect(thingAt(s, 8.5, LOWER + 0.05)).toEqual({ room: s.rooms.find((r) => r.kind === 'lab') });
    expect(hoverName(s, 8.5, LOWER + 0.05)).not.toBe('Rat 2');
    expect(hoverName(s, 8.5, LOWER + 0.9)).toBe('Rat 2');
  });

  it('a grown subject in the chamber leaves the rack beside it to be clicked', () => {
    const s = testState();
    const rat = s.bodies[2]!;
    rat.place = 'chamber';
    s.hook.chamber.subject = 2;
    rat.x = 14_000;
    rat.mass = 9_000;
    // Over the rack's corner: the rack, though the grown rat's cells reach it.
    expect(thingAt(s, 13.05, 10.05)).toEqual({ fixture: s.fixtures[IDS.fixture.ratRack] });
    expect(pointing(s, 13.05, 10.05)).toEqual({ act: 'tag', cage: { kind: 'rack', fixture: IDS.fixture.ratRack } });
  });

  it('a person standing: a fifth of the height each side; lying: along the floor', () => {
    const s = testState();
    const me = s.bodies[0]!;
    expect(thingAt(s, 5.5, LOWER - 0.5)).toEqual({ body: me });
    expect('body' in thingAt(s, 5.05, LOWER + 0.5)).toBe(false);
    me.motion = 'down';
    expect(thingAt(s, 6.5, LOWER + 0.9)).toEqual({ body: me });
    expect('body' in thingAt(s, 5.5, LOWER - 0.5)).toBe(false);
  });
});

describe('what a click does with the hand (SPEC 19.3)', () => {
  /** The scientist standing at the rat rack's column's neighbour, facing it. */
  const atRack = (s: GameState) => {
    s.bodies[0]!.x = 12_500;
    s.bodies[0]!.facing = 1;
  };

  it('a device in hand: the scientist turns it on themself; a body or rock within reach is fired at', () => {
    const s = testState();
    holding(s);
    expect(pointing(s, 5.5, LOWER + 0.5)).toEqual({ act: 'fire', at: 'self' });
    expect(pointing(s, 5.5, LOWER - 0.5)).toEqual({ act: 'fire', at: 'self' });
    // Rock under the floor, 2 cells off; as far off as a use is seen (12 cells: the beam goes as far as it reaches);
    // and too far.
    expect(pointing(s, 7.5, LOWER + 1.5)).toEqual({ act: 'fire', at: { x: 7, y: LOWER + 1 } });
    expect(pointing(s, 17.5, LOWER + 1.5)).toEqual({ act: 'fire', at: { x: 17, y: LOWER + 1 } });
    expect(pointing(s, 18.5, LOWER + 1.5)).toBeNull();
    // Open air in the lab is walked to, not fired at.
    expect(pointing(s, 7.5, LOWER + 0.5)).toBeNull();
  });

  it('an emitter in hand (a dish and no barrel) is never fired: not at the scientist, a body, or rock', () => {
    const s = testState();
    handDeal(s, ['growth']);
    // The plain ray's arrangement with a dish for its barrel, built by the command and taken up.
    const build = rayBuild(s, s.laws.cores[0]!.look);
    build.fitted = build.fitted.map((f) => (f.thing === 'barrel' ? { ...f, thing: 'dish' } : f));
    s.scientist.at = IDS.fixture.workbench;
    expect(applyCommand(s, { c: 'build', build })).toBe(true);
    while (s.hook.bench) {
      tickHook(s);
      s.tick++;
    }
    expect(applyCommand(s, { c: 'pickup', device: 1 })).toBe(true);
    expect(s.hook.devices[0]!.ends.map((e) => e.thing)).toEqual(['dish']);
    expect(pointing(s, 5.5, LOWER + 0.5)).toBeNull();
    expect(pointing(s, 7.5, LOWER + 1.5)).toBeNull();
    expect(pointing(s, 13.5, 10.5)).toEqual({ act: 'tag', cage: { kind: 'rack', fixture: IDS.fixture.ratRack } });
  });

  it('the hand empty: a rat taken from the rack in reach, else the tag shown', () => {
    const s = testState();
    expect(pointing(s, 13.5, 10.5)).toEqual({ act: 'tag', cage: { kind: 'rack', fixture: IDS.fixture.ratRack } });
    atRack(s);
    expect(pointing(s, 13.5, 10.5)).toEqual({ act: 'take', body: 1 });
  });

  it('a device lying in reach is taken up, or exchanged for the one in hand; a body in hand is set down', () => {
    const s = testState();
    madeDevice(s, { n: 2, core: 'violetCrystal', mods: [], where: 'floor', at: { x: 6, y: LOWER }, dial: 1 })
    expect(pointing(s, 6.5, LOWER + 0.5)).toEqual({ act: 'take', device: 2 });
    holding(s);
    expect(pointing(s, 6.5, LOWER + 0.5)).toEqual({ act: 'exchange', device: 2 });
    s.hook.devices.shift();
    s.scientist.hand = { kind: 'body', id: 3 };
    s.bodies[3]!.place = 'carried';
    expect(pointing(s, 5.5, LOWER + 0.5)).toEqual({ act: 'drop' });
  });

  it('the pen\'s animal shows its tag, or is fired at from within reach', () => {
    const s = testState();
    expect(pointing(s, 22.5, LOWER + 0.5)).toEqual({ act: 'tag', cage: { kind: 'pen' } });
    holding(s);
    s.bodies[0]!.x = 16_500;
    expect(pointing(s, 22.5, LOWER + 0.5)).toEqual({ act: 'fire', at: { x: 22, y: LOWER } });
  });
});
