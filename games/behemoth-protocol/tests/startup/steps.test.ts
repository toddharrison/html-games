import { describe, expect, it } from 'vitest';
import type { FirstScreen } from '../../src/config';
import { advance, FAILURES, lineOf, planOf, START, STEPS, type Bar, type StepId } from '../../src/startup/steps';
import page from '../../index.html?raw';
import fontSource from '../../src/render/text/pixelFont.ts?raw';

const FIRSTS: readonly FirstScreen[] = ['title', 'battle', 'screen'];
const total = (plan: readonly StepId[]) => plan.reduce((n, s) => n + STEPS[s].weight, 0);
/** The bar's share once `plan`'s first `k` steps are done. */
const share = (plan: readonly StepId[], k: number) => total(plan.slice(0, k)) / total(plan);
const through = (plan: readonly StepId[], k: number): Bar => plan.slice(0, k).reduce((b, s) => advance(plan, b, s), START);

describe("the start-up bar's arithmetic", () => {
  it('starts empty, on the first step', () => {
    for (const f of FIRSTS) expect(lineOf(planOf(f), START)).toBe(STEPS.code.line);
    expect(START.value).toBe(0);
  });

  it("ends on the first screen it is for, after the same steps every time; each step's weight is a time measured, over nothing", () => {
    for (const f of FIRSTS) {
      const plan = planOf(f);
      expect(plan[plan.length - 1]).toBe(f);
      expect(plan.slice(0, -1)).toEqual(planOf('title').slice(0, -1));
      expect(new Set(plan).size).toBe(plan.length);
    }
    for (const s of Object.values(STEPS)) expect(s.weight).toBeGreaterThan(0);
  });

  it("moves each step's finish to its share, the weights summed to the whole: full, exactly, at the last", () => {
    for (const f of FIRSTS) {
      const plan = planOf(f);
      let bar = START;
      for (const [i, s] of plan.entries()) {
        bar = advance(plan, bar, s);
        expect(bar.value).toBeCloseTo(share(plan, i + 1), 12);
        expect(bar.at).toBe(i + 1);
      }
      expect(bar.value).toBe(1);
    }
  });

  it('is never full until the last step, the first frame drawn, however far the others go', () => {
    for (const f of FIRSTS) {
      const plan = planOf(f);
      const last = plan[plan.length - 1]!;
      const nearly = advance(plan, through(plan, plan.length - 1), last, 0.999);
      expect(nearly.value).toBeLessThan(1);
      expect(advance(plan, nearly, last).value).toBe(1);
    }
  });

  it('moves a part of a step within its share, and never to its end', () => {
    const plan = planOf('title');
    const i = plan.indexOf('art');
    const before = through(plan, i);
    const half = advance(plan, before, 'art', 0.5);
    expect(half.value).toBeCloseTo(share(plan, i) + (0.5 * STEPS.art.weight) / total(plan), 12);
    expect(lineOf(plan, half)).toBe(STEPS.art.line);
    const most = advance(plan, before, 'art', 0.9999);
    expect(most.value).toBeLessThan(share(plan, i + 1));
    expect(lineOf(plan, advance(plan, most, 'art'))).toBe(STEPS[plan[i + 1]!].line);
  });

  it('never goes back: a step twice, a step after a later one, a smaller part after a larger, a part after the step', () => {
    const plan = planOf('title');
    const bar = through(plan, 6);
    expect(advance(plan, bar, plan[5]!)).toEqual(bar);
    expect(advance(plan, bar, 'code')).toEqual(bar);
    expect(advance(plan, bar, 'code', 0.2)).toEqual(bar);
    const part = advance(plan, bar, 'lit', 0.6);
    expect(advance(plan, part, 'lit', 0.3)).toEqual(part);
    expect(advance(plan, part, 'lit', -1)).toEqual(part);
    const done = advance(plan, part, 'lit');
    expect(advance(plan, done, 'lit', 0.5)).toEqual(done);
  });

  it('counts the steps before one done as passed (one skipped, or reported out of order), and the bar follows the furthest', () => {
    const plan = planOf('title');
    const jumped = advance(plan, START, 'engine');
    expect(jumped.value).toBeCloseTo(share(plan, plan.indexOf('engine') + 1), 12);
    expect(lineOf(plan, jumped)).toBe(STEPS.warm.line);
    const late = advance(plan, jumped, 'sound');
    expect(late).toEqual(jumped);
  });

  it("leaves alone a step the plan has not got: the title on a practice link's battle, its battle on a title", () => {
    const battle = planOf('battle');
    const bar = through(battle, 4);
    expect(advance(battle, bar, 'title')).toEqual(bar);
    expect(advance(planOf('title'), START, 'battle')).toEqual(START);
    expect(advance(battle, through(battle, battle.length - 1), 'battle').value).toBe(1);
  });
});

describe("the start-up screen's words", () => {
  const CODE_WORDS = /webgl|chunk|module|shader|phaser|gpu|canvas|script|javascript|texture|context|probe|boot|scene/i;
  const lines = [...Object.values(STEPS).map((s) => s.line), ...Object.values(FAILURES)];

  it('has a line for every step and for each failure, none empty, none naming code', () => {
    for (const id of [...planOf('title'), 'battle', 'screen'] as StepId[]) expect(STEPS[id].line.trim()).not.toBe('');
    for (const l of lines) {
      expect(l.trim().length).toBeGreaterThan(5);
      expect(l, l).not.toMatch(CODE_WORDS);
    }
    expect(Object.keys(FAILURES).sort()).toEqual(['browser', 'code', 'error']);
  });

  it("the page says the failures in the table's own words, and opens on the first step's line", () => {
    for (const l of Object.values(FAILURES)) expect(page, l).toContain(l);
    expect(page).toContain(`<div id="startup-line">${STEPS.code.line}</div>`);
  });

  it("the page's name is drawn in the pixel font's own letters", () => {
    const glyphs = Object.fromEntries([...fontSource.matchAll(/^\s*'?([A-Z0-9])'?: '([01]{15})',$/gm)].map((m) => [m[1]!, m[2]!]));
    const path = (text: string) => {
      let d = '';
      for (let y = 0; y < 5; y++) {
        const on: number[] = [];
        [...text].forEach((ch, i) => {
          for (let c = 0; c < 3; c++) if (glyphs[ch]![y * 3 + c] === '1') on.push(i * 4 + c);
        });
        for (let k = 0; k < on.length; ) {
          let n = 1;
          while (on[k + n] === on[k]! + n) n++;
          d += `M${on[k]} ${y}h${n}v1h-${n}z`;
          k += n;
        }
      }
      return d;
    };
    expect(page).toContain(`<path d="${path('BEHEMOTH')}"/>`);
    expect(page).toContain(`<path d="${path('PROTOCOL')}"/>`);
  });
});
