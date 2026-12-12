// What the papers show (SPEC 11.4, 10.1), from a hand-built notebook: tallies as pencil strokes, ink only once
// inked, a wrong guess struck through and a right one left, a blueprint line with no words until its part is
// inked, and the workbench's prediction from inked parts alone.

import { describe, expect, it } from 'vitest';
import { say } from '../src/content/text/index.ts';
import type { KindPage, Known } from '../src/sim/hook/types.ts';
import { deviceView, guessOf, kindView, pageNames, pencil, predict, tallyMarks, theory, timeLeft, willLines } from '../src/ui/papers/pages.ts';

function page(kind: string, role: 'core' | 'modifier', over: Partial<KindPage> = {}): KindPage {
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
    const v = kindView(notebook(), [{ kind: 'violetCrystal', n: 2 }], 'violetCrystal', null)!;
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
    const v = kindView(notebook(), [], 'violetCrystal', 'shrink')!;
    expect(v.guess).toEqual({ id: 'shrink', word: 'Shrink', struck: false });
    expect(v.held).toBe(0);
  });

  it('once inked: its name and per-step effect in ink; a wrong guess struck through and left, a right one not', () => {
    const k = notebook();
    inkAs(k, 'violetCrystal', 'growth', 'larger');
    const wrong = kindView(k, [], 'violetCrystal', 'shrink')!;
    expect(wrong.ink).toEqual({ id: 'growth', word: 'Growth', effect: say('hook.principle.growth.effect') });
    expect(wrong.guess).toEqual({ id: 'shrink', word: 'Shrink', struck: true });
    expect(kindView(k, [], 'violetCrystal', 'growth')!.guess!.struck).toBe(false);
  });

  it("a modifier's page says nothing seen in a modifier's words", () => {
    const k = notebook();
    k.kinds[1]!.tallies.push({ sign: null, species: 'rat', n: 1 });
    expect(kindView(k, [], 'copperCoil', null)!.rows[0]!.label).toBe(say('hook.sign.none.modifier'));
    expect(kindView(k, [], 'copperCoil', null)!.describe).toBe('a copper coil; silent; smells of tar');
  });
});

describe("a device's page (SPEC 11.4, 10.1)", () => {
  it('a blueprint line has no words until its part is inked, then says the part and what it is', () => {
    const k = notebook();
    const before = deviceView(k, 'run', 1)!;
    expect(before.lines.every((l) => !l.legible)).toBe(true);
    expect(JSON.stringify(before.lines)).not.toMatch(/violet|copper|Growth|Invert/i);
    expect(before.will).toBeNull();

    inkAs(k, 'violetCrystal', 'growth', 'larger');
    const part = deviceView(k, 'run', 1)!;
    expect(part.lines[0]).toEqual({ legible: true, text: say('papers.book.line.core', { look: 'a violet crystal', word: 'Growth' }) });
    expect(part.lines[1]!.legible).toBe(false);
    expect(JSON.stringify(part.lines[1])).not.toMatch(/copper|Invert/i);
    expect(part.will).toBeNull();

    inkAs(k, 'copperCoil', 'invert', 'opposite');
    const whole = deviceView(k, 'run', 1)!;
    expect(whole.lines.every((l) => l.legible)).toBe(true);
    expect(whole.will!.principle).toBe('shrink');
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
  it('predicts nothing while any part is uninked, and names the uninked parts once each', () => {
    const k = notebook();
    inkAs(k, 'violetCrystal', 'growth', 'larger');
    expect(predict(k, 'violetCrystal', ['greySponge', 'greySponge'])).toEqual({ unknown: ['greySponge'], will: null });
  });

  it('with every part inked: the principle, steps at each dose, lasting or passing, by SPEC 10.7', () => {
    const k = notebook();
    inkAs(k, 'violetCrystal', 'growth', 'larger');
    inkAs(k, 'greySponge', 'amplify', 'stronger');
    inkAs(k, 'copperCoil', 'fade', 'woreOff');
    expect(predict(k, 'violetCrystal', []).will).toEqual({ principle: 'growth', steps: [1, 2, 3], lasting: true, delays: 0, kin: false });
    expect(predict(k, 'violetCrystal', ['greySponge']).will!.steps).toEqual([3, 4, 5]);
    expect(predict(k, 'violetCrystal', ['greySponge', 'greySponge']).will!.steps).toEqual([5, 6, 6]);
    expect(predict(k, 'violetCrystal', ['copperCoil']).will!.lasting).toBe(false);
    expect(willLines(predict(k, 'violetCrystal', []).will!)[0]).toContain('Growth');
  });
});

describe('the notebook', () => {
  it('pages: the inside cover, Method, a page a kind met, a page a device', () => {
    expect(pageNames(notebook())).toEqual(['cover', 'method', 'kind:violetCrystal', 'kind:copperCoil', 'kind:greySponge', 'device:1']);
  });

  it("Method's theory lists all 25 principles and 10 modifiers, ticked only when inked here", () => {
    const k = notebook();
    inkAs(k, 'violetCrystal', 'growth', 'larger');
    const t = theory(k);
    expect(t.principles.flatMap((g) => g.items)).toHaveLength(25);
    expect(t.modifiers).toHaveLength(10);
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
