// What the papers show (SPEC 11.4, 10.1, 10.7), from a hand-built notebook and from devices built at the bench:
// tallies as pencil strokes, ink only once inked, a wrong guess struck through and a right one left, a pairing's page
// and a core's feeds, a blueprint line with no words until its page is inked, and what each end will do from inked
// pages alone.

import { describe, expect, it } from 'vitest';
import { HOOK } from '../src/content/hook.ts';
import { say } from '../src/content/text/index.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { tickHook } from '../src/sim/hook/index.ts';
import { feedKey, pairingKey } from '../src/sim/hook/notebook.ts';
import { flowOf } from '../src/sim/hook/flow.ts';
import { heldPieces } from '../src/sim/hook/pieces.ts';
import { arrange, type Want } from '../src/sim/hook/router.ts';
import type { Charge, End, KindPage, Known } from '../src/sim/hook/types.ts';
import type { GameState } from '../src/sim/state.ts';
import { deviceView, feedsOf, guessOf, kindView, pageNames, pencil, predictEnds, tallyMarks, theory, timeLeft, willLines } from '../src/ui/papers/pages.ts';
import { handDeal, IDS, testState } from './helpers.ts';

function page(kind: string, role: KindPage['role'], over: Partial<KindPage> = {}): KindPage {
  return { kind, role, hum: role === 'core' ? 'low' : null, smell: role === 'core' ? 'pennies' : 'tar', met: 0, tallies: [], ink: null, ...over };
}

function notebook(): Known {
  return {
    kinds: [
      page('violetCrystal', 'core', {
        tallies: [
          { sign: 'larger', species: 'rat', n: 4 },
          { sign: null, species: 'boar', n: 1 },
          { sign: 'larger', species: 'boar', n: 1 },
        ],
      }),
      page('copperCoil', 'modifier'),
      page('greySponge', 'modifier'),
    ],
    devices: [{ n: 1, parts: ['violetCrystal', 'copperCoil'], trials: [1], flaws: [{ flaw: 'misfire', n: 2 }] }],
    lines: [{ tick: 700, trial: 1, phrases: [{ key: 'hook.line.head', slots: { n: 1, who: { key: 'core.body.rat', slots: { n: 3 } }, device: 1, dose: 2 } }, { key: 'hook.obs.none' }] }],
  };
}

const inkAs = (k: Known, kind: string, as: string, sign: string) => {
  k.kinds.find((p) => p.kind === kind)!.ink = { as, sign, tick: 900 } as KindPage['ink'];
};

describe('tallies as pencil strokes', () => {
  it('in gates of five, never a number or a fraction', () => {
    expect(tallyMarks(0)).toEqual([]);
    expect(tallyMarks(4)).toEqual([4]);
    expect(tallyMarks(5)).toEqual([5]);
    expect(tallyMarks(12)).toEqual([5, 5, 2]);
  });
});

describe("a component's page (SPEC 11.4)", () => {
  it('shows look, hum, smell, role, how many held, and its tallies by sign and kind of subject; no ink yet', () => {
    const v = kindView(notebook(), 2, 'violetCrystal', null)!;
    expect(v.describe).toBe('a violet crystal; hums low; smells of pennies');
    expect(v.roleWord).toBe('Core');
    expect(v.held).toBe(2);
    expect(v.rows.map((r) => r.label)).toEqual(['Larger', 'No effect seen']);
    expect(v.rows[0]!.marks).toEqual([
      { species: 'rat', label: 'rat', groups: [4] },
      { species: 'boar', label: 'boar', groups: [1] },
    ]);
    expect(v.rows[1]!.marks).toEqual([{ species: 'boar', label: 'boar', groups: [1] }]);
    expect(v.ink).toBeNull();
    for (const r of v.rows) expect(r.label).not.toMatch(/[0-9%/]/);
  });

  it('a pencilled guess stands as it is until the page inks', () => {
    const v = kindView(notebook(), 0, 'violetCrystal', 'shrink')!;
    expect(v.guess).toEqual({ id: 'shrink', word: 'Shrink', struck: false });
    expect(v.held).toBe(0);
  });

  it('once inked: its name and per-step effect in ink; a wrong guess struck through and left, a right one not', () => {
    const k = notebook();
    inkAs(k, 'violetCrystal', 'growth', 'larger');
    const wrong = kindView(k, 0, 'violetCrystal', 'shrink')!;
    expect(wrong.ink).toEqual({ id: 'growth', word: 'Growth', effect: say('hook.principle.growth.effect') });
    expect(wrong.guess).toEqual({ id: 'shrink', word: 'Shrink', struck: true });
    expect(kindView(k, 0, 'violetCrystal', 'growth')!.guess!.struck).toBe(false);
  });

  it("a modifier's page says nothing seen in a modifier's words", () => {
    const k = notebook();
    k.kinds[1]!.tallies.push({ sign: null, species: 'rat', n: 1 });
    expect(kindView(k, 0, 'copperCoil', null)!.rows[0]!.label).toBe(say('hook.sign.none.modifier'));
    expect(kindView(k, 0, 'copperCoil', null)!.describe).toBe('a copper coil; silent; smells of tar');
  });
});

describe("a device's page (SPEC 11.4, 10.1)", () => {
  it('a blueprint line has no words until its part is inked, then says the part and what it is', () => {
    const k = notebook();
    const before = deviceView(k, 'run', 1)!;
    expect(before.lines.every((l) => !l.legible)).toBe(true);
    expect(JSON.stringify(before.lines)).not.toMatch(/violet|copper|Growth|Amplify/i);
    expect(before.will).toBeNull();

    inkAs(k, 'violetCrystal', 'growth', 'larger');
    const part = deviceView(k, 'run', 1)!;
    expect(part.lines[0]).toEqual({ legible: true, text: say('papers.book.line.core', { look: 'a violet crystal', word: 'Growth' }) });
    expect(part.lines[1]!.legible).toBe(false);
    expect(JSON.stringify(part.lines[1])).not.toMatch(/copper|Amplify/i);
    expect(part.will).toBeNull();

    inkAs(k, 'copperCoil', 'amplify', 'stronger');
    const whole = deviceView(k, 'run', 1, [{ mount: 0, thing: 'barrel', charges: [{ piece: 1, kind: 'violetCrystal', feeds: [], by: null, mods: ['copperCoil'] }] }])!;
    expect(whole.lines.every((l) => l.legible)).toBe(true);
    expect(whole.will).toMatchObject([{ end: null, will: { principle: 'growth', steps: [3, 4, 5] } }]);
  });

  it('the same line always gets the same scribble seed, different lines different ones', () => {
    const a = deviceView(notebook(), 'run', 1)!.lines;
    const b = deviceView(notebook(), 'run', 1)!.lines;
    expect(a).toEqual(b);
    expect(a[0]).not.toEqual(a[1]);
  });

  it('lists its parts by look, its trials with their time, and flaws seen as tallies', () => {
    const v = deviceView(notebook(), 'run', 1)!;
    expect(v.parts).toEqual(['a violet crystal', 'a copper coil']);
    expect(v.trials).toEqual(['Day 1, 08:20. Trial 1. Rat 3. Device 1, dose 2. No effect seen.']);
    expect(v.flaws).toEqual([{ label: say('hook.flaw.misfire'), groups: [2] }]);
  });
});

describe("the workbench's prediction (SPEC 10.1)", () => {
  /** What the notebook predicts of a ray whose one end carries this core's charge through these modifiers. */
  const ray = (k: Known, core: string, mods: string[]) => predictEnds(k, [{ mount: 0, thing: 'barrel', charges: [{ piece: 1, kind: core, feeds: [], by: null, mods }] }])[0]!;

  it('predicts nothing while any part is uninked, and names the uninked parts once each', () => {
    const k = notebook();
    inkAs(k, 'violetCrystal', 'growth', 'larger');
    expect(ray(k, 'violetCrystal', ['greySponge', 'greySponge'])).toEqual({ mount: 0, thing: 'barrel', unknown: ['greySponge'], will: null });
  });

  it('with every part inked: the principle, steps at each dose, lasting or passing, by SPEC 10.7', () => {
    const k = notebook();
    inkAs(k, 'violetCrystal', 'growth', 'larger');
    inkAs(k, 'greySponge', 'amplify', 'stronger');
    inkAs(k, 'copperCoil', 'fade', 'woreOff');
    expect(ray(k, 'violetCrystal', []).will).toEqual({ principle: 'growth', form: 'ray', steps: [1, 2, 3], lasting: true, holds: null, reach: [8, 8, 8], delays: 0, kin: false });
    expect(ray(k, 'violetCrystal', ['greySponge']).will!.steps).toEqual([3, 4, 5]);
    expect(ray(k, 'violetCrystal', ['greySponge', 'greySponge']).will!.steps).toEqual([5, 6, 6]);
    expect(ray(k, 'violetCrystal', ['copperCoil']).will).toMatchObject({ lasting: false, holds: [HOOK.fadeStepTicks, HOOK.fadeStepTicks, HOOK.fadeStepTicks] });
    expect(willLines(ray(k, 'violetCrystal', []).will!)[0]).toContain('Growth');
  });
});

describe("the workbench's prediction of each end", () => {
  const charge = (kind: string, mods: string[] = [], by: Charge | null = null): Charge => ({ piece: by ? by.piece + 1 : 1, kind, feeds: [{ energy: 'galvanic', n: 1, volumes: [1] }], by, mods });

  it('an end of one charge: its core, modifiers, and feeds, until every one is inked', () => {
    const k = notebook();
    const feed = feedKey('violetCrystal', 'galvanic');
    k.kinds.push(page(feed, 'feed'));
    const ends = [{ mount: 4, thing: 'barrel' as const, charges: [charge('violetCrystal', ['greySponge'])] }];
    expect(predictEnds(k, ends)).toEqual([{ mount: 4, thing: 'barrel', unknown: ['violetCrystal', 'greySponge', feed], will: null }]);
    inkAs(k, 'violetCrystal', 'growth', 'larger');
    inkAs(k, 'greySponge', 'amplify', 'stronger');
    expect(predictEnds(k, ends)[0]).toMatchObject({ unknown: [feed], will: null });
    inkAs(k, feed, 'amount', 'stronger');
    expect(predictEnds(k, ends)[0]).toMatchObject({ unknown: [], will: { principle: 'growth', steps: [5, 6, 6] } });
  });

  it('a driven charge and a join are the pairing\'s principle, waiting on the pairing\'s page', () => {
    const k = notebook();
    k.kinds.push(page('blueGlass', 'core'));
    inkAs(k, 'violetCrystal', 'growth', 'larger');
    inkAs(k, 'blueGlass', 'heat', 'warmer');
    const drive = pairingKey('drive', 'violetCrystal', 'blueGlass');
    const join = pairingKey('join', 'violetCrystal', 'blueGlass');
    k.kinds.push(page(drive, 'pairing'), page(join, 'pairing'));
    const driven = [{ mount: 4, thing: 'barrel' as const, charges: [charge('blueGlass', [], charge('violetCrystal'))] }];
    const joined = [{ mount: 4, thing: 'barrel' as const, charges: [charge('violetCrystal'), charge('blueGlass')] }];
    const feeds = [feedKey('violetCrystal', 'galvanic'), feedKey('blueGlass', 'galvanic')];
    k.kinds.push(...feeds.map((f) => page(f, 'feed')));
    for (const f of feeds) inkAs(k, f, 'holds', 'woreOffLate');
    expect(predictEnds(k, driven)[0]).toMatchObject({ unknown: [drive], will: null });
    expect(predictEnds(k, joined)[0]).toMatchObject({ unknown: [join], will: null });
    inkAs(k, drive, 'freeze', 'colder');
    inkAs(k, join, 'shrink', 'smaller');
    expect(predictEnds(k, driven)[0]!.will!.principle).toBe('freeze');
    expect(predictEnds(k, joined)[0]!.will!.principle).toBe('shrink');
  });

  it("a device's page says nothing it will do while its feed's line is unwritten", () => {
    const k = notebook();
    const feed = feedKey('violetCrystal', 'galvanic');
    k.kinds.push(page(feed, 'feed'));
    k.devices[0]!.parts.push(feed);
    inkAs(k, 'violetCrystal', 'growth', 'larger');
    inkAs(k, 'copperCoil', 'amplify', 'stronger');
    const ends: End[] = [{ mount: 4, thing: 'barrel', charges: [charge('violetCrystal', ['copperCoil'])] }];
    const v = deviceView(k, 'run', 1, ends)!;
    expect(v.lines.map((l) => l.legible)).toEqual([true, true, false]);
    expect(v.parts).toEqual(['a violet crystal', 'a copper coil']);
    expect(v.will).toBeNull();
    inkAs(k, feed, 'amount', 'stronger');
    expect(deviceView(k, 'run', 1, ends)!.will).toMatchObject([{ end: null, will: { principle: 'growth', steps: [5, 6, 6] } }]);
  });

  it('feeds count on every core in the charge: the one driving it too', () => {
    const k = notebook();
    k.kinds.push(page('amberValve', 'core'));
    const drive = pairingKey('drive', 'violetCrystal', 'amberValve');
    const [fa, fb] = [feedKey('violetCrystal', 'galvanic'), feedKey('amberValve', 'galvanic')];
    k.kinds.push(page(drive, 'pairing'), page(fa, 'feed'), page(fb, 'feed'));
    for (const [key, as, sign] of [['violetCrystal', 'growth', 'larger'], ['amberValve', 'heat', 'warmer'], [drive, 'haste', 'faster'], [fa, 'amount', 'stronger']] as const) inkAs(k, key, as, sign);
    const driven: End[] = [{ mount: 4, thing: 'barrel', charges: [charge('amberValve', [], charge('violetCrystal'))] }];
    expect(predictEnds(k, driven)[0]).toMatchObject({ unknown: [fb], will: null });
    inkAs(k, fb, 'reach', 'beyondReach');
    expect(predictEnds(k, driven)[0]!.will).toMatchObject({ principle: 'haste', steps: [3, 4, 5], reach: [10, 10, 10] });
  });

  it("how long it holds, how far it reaches, and whether it lasts, from inked feeds (SPEC 10.7's steps 6 and 7)", () => {
    const k = notebook();
    const [g, p, c] = [feedKey('violetCrystal', 'galvanic'), feedKey('violetCrystal', 'pneuma'), feedKey('violetCrystal', 'caloric')];
    k.kinds.push(page(g, 'feed'), page(p, 'feed'), page(c, 'feed'));
    inkAs(k, 'violetCrystal', 'haste', 'faster');
    inkAs(k, 'greySponge', 'amplify', 'stronger');
    inkAs(k, 'copperCoil', 'fade', 'woreOff');
    inkAs(k, g, 'reach', 'beyondReach');
    inkAs(k, p, 'holds', 'woreOffLate');
    inkAs(k, c, 'lasts', 'stayed');
    const fed = (feeds: Charge['feeds'], mods: string[] = []): End[] => [{ mount: 4, thing: 'barrel', charges: [{ piece: 1, kind: 'violetCrystal', feeds, by: null, mods }] }];
    const will = (feeds: Charge['feeds'], mods?: string[]) => predictEnds(k, fed(feeds, mods))[0]!.will!;
    // Haste is passing: two game hours a step, and its volume in hours more a step for each holds inlet, three at most.
    expect(will([]).holds).toEqual([600, 600, 600]);
    expect(will([{ energy: 'pneuma', n: 1, volumes: [1] }]).holds).toEqual([900, 900, 900]);
    expect(will([{ energy: 'pneuma', n: 1, volumes: [2] }]).holds).toEqual([1200, 1200, 1200]);
    expect(will([{ energy: 'pneuma', n: 2, volumes: [1, 1] }]).holds).toEqual([1200, 1200, 1200]);
    expect(will([{ energy: 'pneuma', n: 2, volumes: [3, 1] }]).holds).toEqual([1500, 1500, 1500]);
    expect(willLines(will([{ energy: 'pneuma', n: 1, volumes: [1] }]))).toContain(say('papers.will.passing', { time: say('papers.left.h', { h: 3 }) }));
    // A ray's 8 cells, two more an inlet.
    expect(will([{ energy: 'galvanic', n: 2, volumes: [1, 1] }]).reach).toEqual([12, 12, 12]);
    expect(willLines(will([{ energy: 'galvanic', n: 2, volumes: [1, 1] }]))).toContain(say('papers.will.ray', { n: 12 }));
    // A lasting feed makes it lasting, as a fix would; a fade weighs against it.
    expect(will([{ energy: 'caloric', n: 1, volumes: [1] }])).toMatchObject({ lasting: true, holds: null });
    expect(will([{ energy: 'caloric', n: 1, volumes: [1] }], ['copperCoil'])).toMatchObject({ lasting: false, holds: [600, 600, 600] });
    // Amplified past 6, held at 6.
    expect(will([], ['greySponge', 'greySponge', 'greySponge']).steps).toEqual([6, 6, 6]);
  });

  it('an emitter end predicts a step less and a field of 2 cells, one more for each reach inlet', () => {
    const k = notebook();
    const g = feedKey('violetCrystal', 'galvanic');
    k.kinds.push(page(g, 'feed'));
    inkAs(k, 'violetCrystal', 'growth', 'larger');
    inkAs(k, g, 'reach', 'beyondReach');
    const dish = (n: number): End[] => [{ mount: 4, thing: 'dish', charges: [{ piece: 1, kind: 'violetCrystal', feeds: n ? [{ energy: 'galvanic', n, volumes: Array.from({ length: n }, () => 1) }] : [], by: null, mods: [] }] }];
    expect(predictEnds(k, dish(0))[0]!.will).toMatchObject({ form: 'emitter', steps: [0, 1, 2], reach: [2, 2, 2] });
    expect(predictEnds(k, dish(1))[0]!.will!.reach).toEqual([3, 3, 3]);
    expect(willLines(predictEnds(k, dish(0))[0]!.will!)).toContain(say('papers.will.emitter', { n: 2 }));
  });

  it('told the ends at each dial, it follows the volume: the steps, the hold, and the reach dose by dose, said once where they are the same', () => {
    const k = notebook();
    const g = feedKey('violetCrystal', 'galvanic');
    k.kinds.push(page(g, 'feed'));
    inkAs(k, 'violetCrystal', 'haste', 'faster');
    /** One end of this form, its one inlet given the dial's dose as its volume (a full pack's). */
    const at = (thing: End['thing']) => (dose: number): End[] => [{ mount: 4, thing, charges: [{ piece: 1, kind: 'violetCrystal', feeds: [{ energy: 'galvanic', n: 1, volumes: [dose] }], by: null, mods: [] }] }];
    const will = (thing: End['thing'] = 'barrel') => predictEnds(k, at(thing)(1), at(thing))[0]!.will!;
    inkAs(k, g, 'amount', 'stronger');
    expect(will()).toMatchObject({ steps: [3, 5, 6], holds: [600, 600, 600], reach: [8, 8, 8] });
    expect(willLines(will())).toContain(say('papers.will.passing', { time: say('papers.left.h', { h: 2 }) }));
    expect(willLines(will())).toContain(say('papers.will.ray', { n: 8 }));
    inkAs(k, g, 'holds', 'woreOffLate');
    expect(will()).toMatchObject({ steps: [1, 2, 3], holds: [900, 1200, 1500] });
    expect(willLines(will())).toContain(say('papers.will.passingBy', { a: say('papers.left.h', { h: 3 }), b: say('papers.left.h', { h: 4 }), c: say('papers.left.h', { h: 5 }) }));
    inkAs(k, g, 'reach', 'beyondReach');
    expect(will().reach).toEqual([10, 11, 12]);
    expect(willLines(will())).toContain(say('papers.will.rayBy', { a: 10, b: 11, c: 12 }));
    expect(will('dish').reach).toEqual([3, 3, 4]);
    expect(willLines(will('dish'))).toContain(say('papers.will.emitterBy', { a: 3, b: 3, c: 4 }));
    inkAs(k, g, 'lasts', 'didNotWearOff');
    expect(will()).toMatchObject({ lasting: true, holds: null });
    // A phial's inlet is given 1 at every dial: said once, as at volume 1.
    inkAs(k, g, 'reach', 'beyondReach');
    const one = at('barrel')(1);
    expect(willLines(predictEnds(k, one, () => one)[0]!.will!)).toContain(say('papers.will.ray', { n: 10 }));
  });

  it('an end its sources feed nothing is left out, and an inlet given nothing is no part of what it will do', () => {
    const k = notebook();
    const [g, p] = [feedKey('violetCrystal', 'galvanic'), feedKey('violetCrystal', 'pneuma')];
    k.kinds.push(page(g, 'feed'), page(p, 'feed'));
    inkAs(k, 'violetCrystal', 'growth', 'larger');
    inkAs(k, g, 'amount', 'stronger');
    const built: End[] = [{ mount: 4, thing: 'barrel', charges: [{ piece: 1, kind: 'violetCrystal', feeds: [{ energy: 'galvanic', n: 1, volumes: [1] }, { energy: 'pneuma', n: 1, volumes: [1] }], by: null, mods: [] }] }];
    // As built, pneuma into it is unknown. Its vial empty, the inlet is not fed: the page predicts without it.
    expect(predictEnds(k, built)[0]).toMatchObject({ unknown: [p], will: null });
    const dry = (dose: number): End[] => [{ ...built[0]!, charges: [{ ...built[0]!.charges[0]!, feeds: [{ energy: 'galvanic', n: 1, volumes: [dose] }] }] }];
    expect(predictEnds(k, built, dry)[0]).toMatchObject({ unknown: [], will: { steps: [3, 5, 6] } });
    // Every source empty: nothing fires, and the page says nothing it will do.
    expect(predictEnds(k, built, () => [])).toEqual([]);
    k.devices[0]!.parts = ['violetCrystal', g];
    expect(deviceView(k, 'run', 1, built, dry)!.will).toMatchObject([{ end: null, will: { steps: [3, 5, 6] } }]);
    expect(deviceView(k, 'run', 1, built, () => [])!.will).toBeNull();
  });

  it("a device with two ends: what each will do, each named", () => {
    const k = notebook();
    inkAs(k, 'violetCrystal', 'growth', 'larger');
    inkAs(k, 'copperCoil', 'amplify', 'stronger');
    const one = (mods: string[]): Charge => ({ piece: 1, kind: 'violetCrystal', feeds: [], by: null, mods });
    const ends: End[] = [
      { mount: 0, thing: 'barrel', charges: [one(['copperCoil'])] },
      { mount: 9, thing: 'dish', charges: [one([])] },
    ];
    const v = deviceView(k, 'run', 1, ends)!;
    expect(v.will!.map((w) => [w.end, w.will.form, w.will.steps])).toEqual([
      [say('papers.book.fromBarrel', { n: 1 }), 'ray', [3, 4, 5]],
      [say('papers.book.fromDish'), 'emitter', [0, 1, 2]],
    ]);
  });
});

describe('a pairing and a feed (SPEC 10.1, 11.4)', () => {
  const drive = pairingKey('drive', 'violetCrystal', 'amberValve');
  const feed = feedKey('violetCrystal', 'pneuma');
  const book = (): Known => {
    const k = notebook();
    k.kinds.push(page('amberValve', 'core'), page(drive, 'pairing', { tallies: [{ sign: 'colder', species: 'rat', n: 2 }, { sign: null, species: 'boar', n: 1 }] }), page(feed, 'feed', { tallies: [{ sign: null, species: 'rat', n: 1 }] }));
    return k;
  };

  it("a pairing's page: what it is by look, its tallies, a principle pencilled as a guess, and its ink", () => {
    const k = book();
    const v = kindView(k, 0, drive, 'freeze')!;
    expect(v.look).toBe(say('bench.pairing.drive', { a: 'a violet crystal', b: 'an amber valve' }));
    expect(v.roleWord).toBe(say('hook.role.pairing'));
    expect(v.rows.map((r) => r.label)).toEqual([say('hook.sign.colder'), say('hook.sign.none.pairing')]);
    expect(v.rows[0]!.marks).toEqual([{ species: 'rat', label: 'rat', groups: [2] }]);
    expect(v.guess).toEqual({ id: 'freeze', word: 'Freeze', struck: false });
    expect(v.ink).toBeNull();
    inkAs(k, drive, 'shrink', 'smaller');
    const inked = kindView(k, 0, drive, 'freeze')!;
    expect(inked.ink).toEqual({ id: 'shrink', word: 'Shrink', effect: say('hook.principle.shrink.effect') });
    expect(inked.guess!.struck).toBe(true);
    // Joined is another page, either way round.
    expect(pairingKey('join', 'violetCrystal', 'amberValve')).toBe(pairingKey('join', 'amberValve', 'violetCrystal'));
    expect(pairingKey('join', 'violetCrystal', 'amberValve')).not.toBe(drive);
  });

  it("a feed's tallies, guess, and ink are on its core kind's page: its guess one of the four things a feed may raise", () => {
    const k = book();
    expect(feedsOf(k, 'violetCrystal')).toEqual([feed]);
    expect(feedsOf(k, 'amberValve')).toEqual([]);
    const v = kindView(k, 0, feed, 'holds')!;
    expect(v.look).toBe(say('bench.feed', { energy: say('bench.energy.pneuma'), look: 'a violet crystal' }));
    expect(v.rows.map((r) => r.label)).toEqual([say('hook.sign.none.feed')]);
    expect(v.guess).toEqual({ id: 'holds', word: say('hook.quality.holds'), struck: false });
    inkAs(k, feed, 'lasts', 'stayed');
    expect(kindView(k, 0, feed, 'holds')!).toMatchObject({ ink: { id: 'lasts', word: say('hook.quality.lasts'), effect: say('hook.quality.lasts.effect') }, guess: { struck: true } });
  });

  it('pages: the components met, then the pairings, then the devices; a feed has no page of its own', () => {
    expect(pageNames(book())).toEqual(['cover', 'method', 'kind:violetCrystal', 'kind:copperCoil', 'kind:greySponge', 'kind:amberValve', `kind:${drive}`, 'device:1']);
  });
});

describe('a device built at the bench (SPEC 10.1, 10.7, 11.4)', () => {
  /** Work at the bench until it is done. */
  function work(s: GameState): void {
    while (s.hook.bench) {
      tickHook(s);
      s.tick++;
    }
  }

  /** Arrange these pieces as the router would, close the case at the bench, and work the fever through. */
  function built(s: GameState, want: Want): { n: number; ends: End[] } {
    const a = arrange(heldPieces(s), want, s.hook.sources);
    if (!a) throw new Error(`no arrangement for ${JSON.stringify(want)}`);
    s.scientist.at = IDS.fixture.workbench;
    expect(applyCommand(s, { c: 'build', build: a.build, fills: a.fills })).toBe(true);
    work(s);
    const d = s.hook.devices.at(-1)!;
    expect(d.ends).toEqual(flowOf(d.build, s.hook.pieces, s.hook.sources).ends);
    return { n: d.n, ends: d.ends };
  }

  /** The violet crystal, a growth core, with a piece that takes pneuma as well as galvanic current; and a modifier, amplify. */
  function bench(): { s: GameState; core: string; sponge: string } {
    const s = testState();
    handDeal(s, ['growth'], ['amplify']);
    const core = s.laws.cores[0]!.look;
    s.hook.pieces.push({
      id: s.hook.pieces.length + 1,
      kind: core,
      shape: 'one',
      fittings: [
        { x: 0, y: 0, side: 'E', type: 'charge', dir: 'out' },
        { x: 0, y: 0, side: 'W', type: 'galvanic', dir: 'in' },
        { x: 0, y: 0, side: 'S', type: 'pneuma', dir: 'in' },
      ],
      device: null,
      ruined: false,
    });
    return { s, core, sponge: s.laws.mods[0]!.look };
  }

  it('the blueprint has a line for each core, modifier, and feed, each legible exactly when its page is inked', () => {
    const { s, core, sponge } = bench();
    const { n, ends } = built(s, { cores: [{ kind: core, feeds: ['galvanic'] }], mods: [sponge] });
    const feed = feedKey(core, 'galvanic');
    expect(s.known.devices.find((d) => d.n === n)!.parts).toEqual([core, sponge, feed]);
    const view = () => deviceView(s.known, s.setup.seed, n, ends)!;
    expect(view().lines.map((l) => l.legible)).toEqual([false, false, false]);
    expect(JSON.stringify(view().lines)).not.toMatch(/violet|sponge|galvanic|Growth|Amplify|amount/i);
    const order: [string, string, string][] = [
      [feed, 'amount', 'stronger'],
      [core, 'growth', 'larger'],
      [sponge, 'amplify', 'stronger'],
    ];
    for (const [i, [key, as, sign]] of order.entries()) {
      expect(view().will).toBeNull();
      inkAs(s.known, key, as, sign);
      expect(view().lines.map((l) => l.legible)).toEqual([core, sponge, feed].map((k) => order.slice(0, i + 1).some(([x]) => x === k)));
    }
    expect(view().lines[2]).toEqual({ legible: true, text: say('bench.line.feed', { feed: say('bench.feed', { energy: say('bench.energy.galvanic'), look: 'a violet crystal' }), word: say('hook.quality.amount') }) });
    expect(view().will).toMatchObject([{ end: null, will: { principle: 'growth', form: 'ray', steps: [5, 6, 6] } }]);
  });

  it("SPEC 10.7's worked example: Device 12 at dose 2 is 2 steps; Device 13 at dose 1 is 5", () => {
    const { s, core, sponge } = bench();
    const [g, p] = [feedKey(core, 'galvanic'), feedKey(core, 'pneuma')];
    // Device 12: fed pneuma alone. Taken apart, its pieces make Device 13: the same with a galvanic inlet fed and its
    // charge through the amplify.
    const d12 = built(s, { cores: [{ kind: core, feeds: ['pneuma'] }] });
    expect(applyCommand(s, { c: 'dismantle', device: d12.n })).toBe(true);
    work(s);
    const d13 = built(s, { cores: [{ kind: core, feeds: ['pneuma', 'galvanic'] }], mods: [sponge] }).ends;
    const sorted = (e: End[]) => [...predictEnds(s.known, e)[0]!.unknown].sort();
    expect(sorted(d12.ends)).toEqual([core, p].sort());
    expect(sorted(d13)).toEqual([core, sponge, p, g].sort());
    inkAs(s.known, core, 'growth', 'larger');
    inkAs(s.known, g, 'amount', 'stronger');
    inkAs(s.known, sponge, 'amplify', 'stronger');
    // Still nothing while pneuma into it is uninked.
    expect(predictEnds(s.known, d12.ends)[0]!.will).toBeNull();
    inkAs(s.known, p, 'holds', 'woreOffLate');
    const w12 = predictEnds(s.known, d12.ends)[0]!.will!;
    const w13 = predictEnds(s.known, d13)[0]!.will!;
    expect([w12.principle, w12.steps[1]]).toEqual(['growth', 2]);
    expect([w13.principle, w13.steps[0]]).toEqual(['growth', 5]);
    // Growth is lasting: what holds it longer changes nothing.
    expect(w12).toMatchObject({ lasting: true, holds: null, reach: [8, 8, 8] });
  });
});

describe('the notebook', () => {
  it('pages: the inside cover, Method, a page a component met, a page a device', () => {
    expect(pageNames(notebook())).toEqual(['cover', 'method', 'kind:violetCrystal', 'kind:copperCoil', 'kind:greySponge', 'device:1']);
  });

  it("Method's theory lists all 25 principles and 9 modifiers, ticked only when inked here, and names the energies and what a feed may raise", () => {
    const k = notebook();
    inkAs(k, 'violetCrystal', 'growth', 'larger');
    const t = theory(k);
    expect(t.principles.flatMap((g) => g.items)).toHaveLength(25);
    expect(t.modifiers).toHaveLength(9);
    expect(t.modifiers.map((m) => m.id)).not.toContain('invert');
    expect(t.energies).toEqual(['galvanic', 'pneuma', 'caloric', 'od'].map((e) => say(`bench.energy.${e}`)));
    expect(t.qualities).toEqual(['amount', 'holds', 'reach', 'lasts'].map((q) => say(`hook.quality.${q}`)));
    expect(t.principles.flatMap((g) => g.items).filter((i) => i.found).map((i) => i.id)).toEqual(['growth']);
  });

  it('guesses are kept by run and kind, and rubbed out', () => {
    pencil('run-a', 'violetCrystal', 'growth');
    expect(guessOf('run-a', 'violetCrystal')).toBe('growth');
    expect(guessOf('run-b', 'violetCrystal')).toBeNull();
    pencil('run-a', 'violetCrystal', null);
    expect(guessOf('run-a', 'violetCrystal')).toBeNull();
  });

  it('work left in game time', () => {
    expect(timeLeft(600)).toBe(say('papers.left.hm', { h: 2, m: 0 }));
    expect(timeLeft(25)).toBe(say('papers.left.m', { m: 5 }));
  });
});
